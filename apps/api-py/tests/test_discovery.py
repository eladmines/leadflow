"""F36: lead discovery — adapters, dedup, scheduling, classification, matching, cost limits, API."""

import uuid
from datetime import UTC, datetime, timedelta
from types import SimpleNamespace

import httpx
import pytest
from sqlalchemy import func, select, update

from app.db import models
from app.integrations.discovery import FetchResult, RawPost, SourceError, create_adapters
from app.integrations.discovery.redact import redact
from app.integrations.discovery.rss import RssAdapter, parse_feed
from app.integrations.llm import Classification, ClassifyRequest, LlmError, MemoryLlmClient
from app.integrations.llm.anthropic_classifier import AnthropicClassifier
from app.integrations.llm.rules import classify_by_rules
from app.modules.discovery import pipeline
from app.modules.discovery.pipeline import Deps
from app.modules.discovery.service import set_enabled
from app.workers import discovery as worker
from scripts.discovery_data import export_data, import_data
from tests.conftest import add_member, business_url, make_settings, new_user, owner_with_business, req

PLUMBER = {"categories": ["plumber"], "areas": [], "keywords": [], "excludeKeywords": []}


def make_deps(app, **overrides) -> Deps:
    return Deps(
        settings=make_settings(**{"DISCOVERY_AI": True, **overrides}),
        sessionmaker=app.state.sessionmaker,
        adapters=create_adapters(make_settings()),
        llm=MemoryLlmClient(),
    )


async def make_source(db, **values) -> uuid.UUID:
    source = models.DiscoverySource(
        id=uuid.uuid4(),
        **{
            "adapter": "demo",
            "name": "דמו",
            "config": {},
            "authorization_note": "made-up data",
            "interval_s": 600,
            "min_interval_s": 300,
            "max_interval_s": 3600,
            **values,
        },
    )
    db.add(source)
    await db.commit()
    return source.id


async def count(db, model) -> int:
    return (await db.execute(select(func.count()).select_from(model))).scalar_one()


async def activate(db, owner) -> None:
    business_id = uuid.UUID(owner["business"]["id"])
    assert await set_enabled(db, make_settings(), business_id, True)


async def watch(client, db, owner, **patch) -> None:
    await activate(db, owner)
    url = business_url(owner["business"]["id"], "/discovery/settings")
    res = await req(client, "PUT", url, owner["token"], {**PLUMBER, **patch})
    assert res.status_code == 200, res.text


async def leads(client, owner, status="new") -> list[dict]:
    url = business_url(owner["business"]["id"], f"/discovery/leads?status={status}")
    res = await req(client, "GET", url, owner["token"])
    assert res.status_code == 200, res.text
    return res.json()["leads"]


def test_rules_tell_requests_from_adverts():
    found = classify_by_rules("מחפשים אינסטלטור בתל אביב")
    assert (found.is_request, found.category, found.city) == (True, "plumber", "tel_aviv")
    assert not classify_by_rules("אנחנו מציעים שירותי אינסטלציה, מי יכול לסרב").is_request
    assert not classify_by_rules("בוקר טוב לכולם").is_request


def test_contact_details_are_removed():
    text = redact("צריך חשמלאי, 052-123 4567 או dana@example.com @dana.cohen תקציב 500")
    assert "4567" not in text and "dana" not in text
    assert "500" in text


async def test_collect_then_classify_matches_and_notifies_only_the_right_business(app, client, db):
    plumber = await owner_with_business(client, "plumber")
    other = await owner_with_business(client, "other")
    await watch(client, db, plumber)
    await watch(client, db, other, categories=["law"])
    await make_source(db)

    deps = make_deps(app)
    await worker.tick(deps, None)

    found = await leads(client, plumber)
    assert [(x["category"], x["city"]) for x in found] == [("plumber", "tel_aviv")]
    assert found[0]["url"].startswith("https://example.com/")
    assert await leads(client, other) == []
    # The advert never reached the model.
    assert all("למכירה" not in c.text for c in deps.llm.classified)

    notes = (await db.execute(select(models.Notification))).scalars().all()
    assert [(str(n.business_id), n.type) for n in notes] == [(plumber["business"]["id"], "discovery.lead")]


async def test_the_same_post_is_stored_once_across_sources(app, db):
    first, second = await make_source(db), await make_source(db)
    deps = make_deps(app)
    new = await pipeline.collect(db, deps.settings, deps.adapters, first)
    again = await pipeline.collect(db, deps.settings, deps.adapters, second)
    assert len(new) == 4
    assert again == []
    assert await count(db, models.DiscoveryPost) == 4
    # Short texts are often different people asking the same thing: kept per source.
    short = "מחפש אינסטלטור"
    assert pipeline.content_hash(short, first, "1") != pipeline.content_hash(short, second, "1")


async def test_scheduler_leases_caps_and_adapts(app, db):
    await make_source(db)
    await make_source(db)
    deps = make_deps(app, DISCOVERY_MAX_INFLIGHT=1)
    claimed = await pipeline.claim_due_sources(db, deps.settings)
    assert len(claimed) == 1
    assert await pipeline.claim_due_sources(db, deps.settings) == []  # the cap is taken

    await pipeline.collect(db, deps.settings, deps.adapters, claimed[0])
    source = await db.get(models.DiscoverySource, claimed[0], populate_existing=True)
    assert source.interval_s == 300  # new posts: read more often, down to the minimum
    assert source.lease_until is None and source.next_run_at > datetime.now(UTC)


async def test_paid_sources_are_never_scheduled(app, db):
    await make_source(db, adapter="facebook_groups")
    free = await make_source(db)
    assert await pipeline.claim_due_sources(db, make_deps(app).settings) == [free]


async def test_a_failing_source_backs_off(app, db):
    source_id = await make_source(db, adapter="facebook_groups")
    deps = make_deps(app)
    assert await pipeline.collect(db, deps.settings, deps.adapters, source_id) == []
    source = await db.get(models.DiscoverySource, source_id, populate_existing=True)
    assert (source.failures, source.last_error) == (1, "not_authorized")
    assert source.next_run_at > datetime.now(UTC) + timedelta(minutes=15)


async def test_ai_budget_then_rules(app, db):
    source_id = await make_source(db)
    deps = make_deps(app, DISCOVERY_AI_DAILY_CALLS=1)
    for post_id in await pipeline.collect(db, deps.settings, deps.adapters, source_id):
        await pipeline.classify(db, deps.settings, deps.llm, post_id)
    assert len(deps.llm.classified) == 1
    rows = (await db.execute(select(models.DiscoveryPost.classified_by))).scalars().all()
    assert sorted(rows) == ["ai", "rules", "rules", "rules"]


async def test_a_failing_model_is_retried_then_replaced_by_rules(app, db):
    source_id = await make_source(db)
    deps = make_deps(app)
    deps.llm.fail_with = LlmError("timeout")
    post_id = (await pipeline.collect(db, deps.settings, deps.adapters, source_id))[0]
    for expected in (None, None, "rules"):
        await pipeline.classify(db, deps.settings, deps.llm, post_id)
        post = await db.get(models.DiscoveryPost, post_id, populate_existing=True)
        assert post.classified_by == expected


async def test_with_ai_off_only_the_rules_run(app, db):
    source_id = await make_source(db)
    deps = make_deps(app, DISCOVERY_AI=False)
    for post_id in await pipeline.collect(db, deps.settings, deps.adapters, source_id):
        await pipeline.classify(db, deps.settings, deps.llm, post_id)
    assert deps.llm.classified == []
    rows = (await db.execute(select(models.DiscoveryPost.classified_by))).scalars().all()
    assert set(rows) == {"rules"}


async def test_the_models_answer_drives_matching(app, client, db):
    owner = await owner_with_business(client)
    await watch(client, db, owner, categories=["law"], areas=["haifa"])
    source_id = await make_source(db)
    deps = make_deps(app)
    deps.llm.classification = Classification(True, "law", "eilat", 0.9)
    ids = await pipeline.collect(db, deps.settings, deps.adapters, source_id)
    assert await pipeline.classify(db, deps.settings, deps.llm, ids[0]) == 0  # wrong city
    deps.llm.classification = Classification(True, "law", None, 0.9)
    assert await pipeline.classify(db, deps.settings, deps.llm, ids[1]) == 1  # no city stated


async def test_saving_settings_backfills_quietly_and_excluded_words_win(app, client, db):
    await make_source(db)
    await worker.tick(make_deps(app), None)
    owner = await owner_with_business(client)
    await watch(client, db, owner, excludeKeywords=["כיור"])
    assert await leads(client, owner) == []
    await watch(client, db, owner)
    assert len(await leads(client, owner)) == 1
    assert await count(db, models.Notification) == 0


async def test_daily_limit_per_business(app, client, db):
    owner = await owner_with_business(client)
    await watch(client, db, owner, categories=["plumber", "electrician", "photo"])
    await make_source(db)
    await worker.tick(make_deps(app, DISCOVERY_DAILY_LEADS_PER_BUSINESS=2), None)
    assert len(await leads(client, owner)) == 2


async def test_status_changes_stay_inside_the_business(app, client, db):
    owner = await owner_with_business(client, "a")
    stranger = await owner_with_business(client, "b")
    await watch(client, db, owner)
    await activate(db, stranger)  # on too, so the refusal below is about whose match it is
    await make_source(db)
    await worker.tick(make_deps(app), None)
    lead_id = (await leads(client, owner))[0]["id"]

    theirs = business_url(stranger["business"]["id"], f"/discovery/leads/{lead_id}")
    res = await req(client, "PATCH", theirs, stranger["token"], {"status": "dismissed"})
    assert res.status_code == 404

    mine = business_url(owner["business"]["id"], f"/discovery/leads/{lead_id}")
    res = await req(client, "PATCH", mine, owner["token"], {"status": "saved"})
    assert res.status_code == 200, res.text
    assert await leads(client, owner) == []
    assert [x["id"] for x in await leads(client, owner, "saved")] == [lead_id]


async def test_employees_are_refused_and_bad_settings_rejected(client, db):
    owner = await owner_with_business(client)
    await activate(db, owner)
    token, user_id = await new_user(client, "employee")
    await add_member(db, owner["business"]["id"], user_id, "EMPLOYEE")
    base = business_url(owner["business"]["id"], "/discovery")
    assert (await req(client, "GET", base, token)).status_code == 403
    assert (await req(client, "GET", f"{base}/leads", token)).status_code == 403
    assert (await req(client, "PUT", f"{base}/settings", token, PLUMBER)).status_code == 403

    for bad in (
        {**PLUMBER, "categories": ["nope"]},
        {**PLUMBER, "categories": []},
        {**PLUMBER, "keywords": ["x"]},
    ):
        res = await req(client, "PUT", f"{base}/settings", owner["token"], bad)
        assert res.status_code == 400, bad

    overview = (await req(client, "GET", base, owner["token"])).json()
    assert overview["settings"]["categories"] == ["beauty"]
    assert (overview["settings"]["enabled"], overview["activeSources"]) == (True, 0)


async def test_on_by_default_and_only_the_operator_turns_it_off(app, client, db):
    owner = await owner_with_business(client)
    base = business_url(owner["business"]["id"], "/discovery")
    token = owner["token"]
    assert (await req(client, "GET", base, token)).json()["settings"]["enabled"] is True

    business_id = uuid.UUID(owner["business"]["id"])
    await set_enabled(db, make_settings(), business_id, False)
    res = await req(client, "PUT", f"{base}/settings", token, {**PLUMBER, "enabled": True})
    assert res.status_code == 403
    assert (await req(client, "GET", f"{base}/leads", token)).status_code == 403

    await set_enabled(db, make_settings(), business_id, True)
    res = await req(client, "PUT", f"{base}/settings", token, {**PLUMBER, "enabled": False})
    assert res.json()["settings"]["enabled"] is True  # the owner cannot turn it off either


async def test_a_business_with_no_saved_settings_gets_matches(app, client, db):
    owner = await owner_with_business(client)
    await db.execute(models.Business.__table__.update().values(industry="plumber"))
    await db.commit()
    await make_source(db)
    await worker.tick(make_deps(app), None)
    assert len(await leads(client, owner)) == 1


@pytest.mark.parametrize("spelling", ["די-ג'יי", "די־ג׳יי", "די ג’יי", "דיג'יי", "דיגיי", "DJ!"])
def test_spellings_of_the_same_word(spelling):
    assert classify_by_rules(f"מחפשים {spelling}").category == "events"


async def test_reclassify_updates_posts_the_old_rules_missed(app, client, db):
    await make_source(db)
    await worker.tick(make_deps(app, DISCOVERY_AI=False), None)
    await db.execute(models.DiscoveryPost.__table__.update().values(category=None))
    await db.commit()
    assert await pipeline.reclassify(db) > 0
    assert await pipeline.reclassify(db) == 0


async def test_collected_posts_move_to_another_database(app, client, db):
    await make_source(db)
    await worker.tick(make_deps(app), None)
    data = await export_data(db)
    await db.execute(models.DiscoverySource.__table__.delete())  # posts go with it
    await db.commit()
    owner = await owner_with_business(client)
    await db.execute(models.Business.__table__.update().values(industry="plumber"))
    await db.commit()

    assert await import_data(db, make_settings(), data) == (1, 4)
    assert await import_data(db, make_settings(), data) == (0, 0)
    assert len(await leads(client, owner)) == 1
    assert await count(db, models.Notification) == 0


def test_event_planning_is_related_for_event_trades_only():
    def post(text):
        found = classify_by_rules(text)
        return models.DiscoveryPost(
            text=text,
            is_request=found.is_request,
            category=found.category,
            categories=list(found.categories),
            city=found.city,
        )

    def dj(**extra):
        return models.DiscoveryWatch(
            categories=["events"], areas=[], keywords=[], exclude_keywords=[], **extra
        )

    manager = post("מחפשת המלצות למנהל אירוע עד 2500")
    assert pipeline.match_kind(dj(), manager) == "related"
    # D-253: another service in the same post, or only a place, is not a lead for a DJ.
    for other in (("weddings", "tailor"), ("weddings", "photo"), ("venue",), ("venue", "catering")):
        asked = models.DiscoveryPost(
            text="x", is_request=True, category=other[0], categories=list(other), city=None
        )
        assert pipeline.match_kind(dj(), asked) is None, other
    assert pipeline.match_kind(dj(include_related=False), manager) is None
    assert pipeline.match_kind(dj(), post("מחפשת די ג'יי לבר מצווה")) == "direct"
    assert pipeline.match_kind(dj(), post("מחפשת שמלה לחתונה")) is None
    plumber = models.DiscoveryWatch(categories=["plumber"], areas=[], keywords=[], exclude_keywords=[])
    assert pipeline.match_kind(plumber, manager) is None
    assert pipeline.match_kind(dj(), post("(לא רלוונטי) מחפשת די ג'יי")) is None
    # One post, several services (D-252): each trade sees it as its own.
    both = post("מחפשים די ג'יי וצלם לחתונה")
    assert set(both.categories) == {"events", "photo"}
    photographer = models.DiscoveryWatch(categories=["photo"], areas=[], keywords=[], exclude_keywords=[])
    assert pipeline.match_kind(dj(), both) == pipeline.match_kind(photographer, both) == "direct"


class _FakeAnthropic:
    def __init__(self, text: str, stop: str = "end_turn") -> None:
        self.sent: list[dict] = []
        reply = SimpleNamespace(
            stop_reason=stop,
            content=[SimpleNamespace(type="text", text=text)],
            usage=SimpleNamespace(input_tokens=10, output_tokens=5),
        )

        async def create(**body):
            self.sent.append(body)
            return reply

        self.messages = SimpleNamespace(create=create)


async def test_claude_reads_every_post_when_chosen(app, db):
    fake = _FakeAnthropic(
        '{"is_request": true, "categories": ["events", "x", "photo"], "city": null, "confidence": 0.9}'
    )
    deps = make_deps(app, DISCOVERY_AI_PROVIDER="anthropic", ANTHROPIC_API_KEY="test-key")
    llm = AnthropicClassifier("test-key", "claude-haiku-5-5", client=fake)
    result = await llm.classify_post(
        ClassifyRequest(text="מי שם מוזיקה בחתונות?", categories=("events", "photo"), cities=("haifa",))
    )
    assert (result.is_request, result.category, result.city) == (True, "events", None)
    assert result.categories == ("events", "photo")  # unknown codes are dropped
    assert fake.sent[0]["model"] == "claude-haiku-5-5"
    # No request wording at all, and the model is still asked.
    assert pipeline._ask_model(deps.settings, "מוזיקה לחתונה") is True
    assert pipeline._ask_model(make_deps(app, DISCOVERY_AI=False).settings, "מחפשת די ג'יי") is False

    cut = AnthropicClassifier("test-key", "m", client=_FakeAnthropic("{", stop="max_tokens"))
    with pytest.raises(LlmError):
        await cut.classify_post(ClassifyRequest(text="x", categories=(), cities=()))


async def test_the_model_rereads_what_only_the_rules_read(app, db):
    source_id = await make_source(db)
    deps = make_deps(app, DISCOVERY_AI=False)
    new = await pipeline.collect(db, deps.settings, deps.adapters, source_id)
    for post_id in new:
        await pipeline.classify(db, deps.settings, deps.llm, post_id)
    llm = MemoryLlmClient()
    llm.classification = Classification(is_request=False, category=None, city=None, confidence=0.9)
    read, failed = await pipeline.reclassify_with_model(db, make_deps(app).settings, llm)
    assert (read, failed) == (len(new), 0)
    asked = await db.execute(select(models.DiscoveryPost.classified_by).distinct())
    assert asked.scalars().all() == ["ai"]
    # Read once: nothing is left for a second run.
    assert await pipeline.reclassify_with_model(db, make_deps(app).settings, llm) == (0, 0)


async def test_import_carries_the_models_verdict_to_posts_already_there(app, db):
    source_id = await make_source(db)
    deps = make_deps(app, DISCOVERY_AI=False)
    for post_id in await pipeline.collect(db, deps.settings, deps.adapters, source_id):
        await pipeline.classify(db, deps.settings, deps.llm, post_id)
    data = await export_data(db)
    for row in data["posts"]:  # as if the model had read them in the other database
        row.update(classified_by="ai", is_request=False, category=None, categories=[])
    assert await import_data(db, deps.settings, data) == (0, 0)
    rows = await db.execute(select(models.DiscoveryPost.classified_by, models.DiscoveryPost.is_request))
    assert set(rows.all()) == {("ai", False)}


async def test_new_matches_follow_todays_rules_without_being_deleted(app, client, db):
    owner = await owner_with_business(client)
    await watch(client, db, owner)
    deps = make_deps(app)
    source_id = await make_source(db)
    for post_id in await pipeline.collect(db, deps.settings, deps.adapters, source_id):
        await pipeline.classify(db, deps.settings, deps.llm, post_id)
    assert await leads(client, owner)
    kept = await count(db, models.DiscoveryLead)
    # The post no longer counts (a stricter reading of it): hidden, not removed.
    await db.execute(update(models.DiscoveryPost).values(is_request=False))
    await db.commit()
    assert await leads(client, owner) == []
    assert await count(db, models.DiscoveryLead) == kept


async def test_a_match_can_be_marked_handled_and_back(app, client, db):
    owner = await owner_with_business(client)
    await watch(client, db, owner)
    deps = make_deps(app)
    source_id = await make_source(db)
    for post_id in await pipeline.collect(db, deps.settings, deps.adapters, source_id):
        await pipeline.classify(db, deps.settings, deps.llm, post_id)
    first = (await leads(client, owner))[0]
    url = business_url(owner["business"]["id"], f"/discovery/leads/{first['id']}")
    res = await req(client, "PATCH", url, owner["token"], {"status": "handled"})
    assert res.status_code == 200, res.text
    assert [x["id"] for x in await leads(client, owner, "handled")] == [first["id"]]
    assert first["id"] not in [x["id"] for x in await leads(client, owner)]


async def test_old_posts_are_purged_unless_saved(app, client, db):
    owner = await owner_with_business(client)
    await watch(client, db, owner)
    await make_source(db)
    deps = make_deps(app)
    await worker.tick(deps, None)
    lead = (await leads(client, owner))[0]
    url = business_url(owner["business"]["id"], f"/discovery/leads/{lead['id']}")
    await req(client, "PATCH", url, owner["token"], {"status": "saved"})
    old = datetime.now(UTC) - timedelta(days=40)
    await db.execute(models.DiscoveryPost.__table__.update().values(collected_at=old))
    await db.commit()
    assert await pipeline.purge(db, deps.settings) == 3
    assert await count(db, models.DiscoveryPost) == 1


RSS = """<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel>
<item><guid>a1</guid><link>https://forum.example/p/1</link><title>מחפש גנן</title>
<description>&lt;p&gt;בכפר סבא&lt;/p&gt;</description><pubDate>Thu, 03 Dec 2026 10:00:00 +0200</pubDate></item>
</channel></rss>""".encode()


def test_feed_parsing_and_dtd_refused():
    [post] = parse_feed(RSS)
    assert (post.external_id, post.text) == ("a1", "מחפש גנן בכפר סבא")
    assert post.posted_at.year == 2026
    with pytest.raises(SourceError):
        parse_feed(b'<!DOCTYPE x [<!ENTITY a "aaaa">]><rss>&a;</rss>')


async def test_rss_fetch_does_not_follow_redirects():
    def handler(request):
        return httpx.Response(302, headers={"location": "http://127.0.0.1/"})

    adapter = RssAdapter(transport=httpx.MockTransport(handler))
    with pytest.raises(SourceError) as err:
        await adapter.fetch({"url": "https://forum.example/feed"}, None)
    assert err.value.kind == "http_302"


def test_demo_data_is_not_available_in_production():
    assert "demo" not in create_adapters(make_settings().model_copy(update={"NODE_ENV": "production"}))


async def test_one_facebook_post_from_two_providers_is_stored_once(app, db):
    source = await make_source(
        db, adapter="facebook_groups", config={"url": "https://www.facebook.com/groups/g"}
    )
    batches = [("apify-id", "permalink/77/", "מחפשים צלם"), ("77", "posts/77", "מחפשים צלם לחתונה")]
    deps = make_deps(app)
    for external_id, path, text in batches:
        url = f"https://www.facebook.com/groups/g/{path}"
        post = RawPost(external_id=external_id, url=url, text=text, posted_at=datetime.now(UTC))

        class Fixed:
            async def fetch(self, config, cursor, post=post):
                return FetchResult(posts=[post])

        await pipeline.collect(db, deps.settings, {"facebook_groups": Fixed()}, source)
    assert await count(db, models.DiscoveryPost) == 1
