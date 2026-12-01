"""F16 slice 2: "ask your business" (docs/features/F16.md, Slice 2; D-233..D-235)."""

import asyncio
import json
import logging
import re
import uuid
from datetime import UTC, datetime, timedelta

import httpx
import pytest
from sqlalchemy import select, text

from app.db import models
from app.deps import TenantContext
from app.integrations.llm import AskRequest, AskTurn, LlmError, MemoryLlmClient, OllamaLlmClient, TokenUsage
from app.integrations.llm.adapters import ollama_ask_body
from app.integrations.llm.prompt import ASK_OUTPUT_SCHEMA, ask_messages, ask_system_prompt
from app.main import create_app
from app.modules.ai.service import month_start
from app.modules.ai.snapshot import SnapshotBuilder
from app.modules.leads.service import ensure_stages
from app.modules.reports.service import ReportService
from tests.conftest import (
    add_member,
    business_url,
    make_quote,
    make_settings,
    make_task,
    new_user,
    owner_with_business,
    req,
)

DISABLED = 'העוזר החכם כבוי בעסק הזה. אפשר להפעיל אותו בעמוד "עוזר AI"'
QUOTA = "נוצלו כל הצעות התשובה של החודש. אפשר להמשיך לענות בעצמכם"
UNAVAILABLE = "העוזר החכם לא זמין כרגע. נסו שוב מאוחר יותר או ענו בעצמכם"
UUID_RE = re.compile(r"[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}", re.I)


def ask_url(bid: str) -> str:
    return business_url(bid, "/ai/ask")


def ctx_of(owner) -> TenantContext:
    return TenantContext(
        business_id=uuid.UUID(owner["business"]["id"]), user_id=uuid.UUID(owner["user_id"]), role="OWNER"
    )


async def enable(client, owner) -> None:
    res = await req(
        client,
        "PUT",
        business_url(owner["business"]["id"], "/ai/settings"),
        owner["token"],
        {"enabled": True, "tone": "friendly"},
    )
    assert res.status_code == 200, res.text


async def ask(client, owner, question="כמה לידים היו החודש?", history=None, token=None):
    body = {"question": question, **({"history": history} if history is not None else {})}
    return await req(client, "POST", ask_url(owner["business"]["id"]), token or owner["token"], body)


async def ready(client, label="ask"):
    owner = await owner_with_business(client, label)
    await enable(client, owner)
    return owner


async def stages_of(db, bid: str) -> dict[str, models.PipelineStage]:
    stages = await ensure_stages(db, uuid.UUID(bid))
    await db.commit()
    return {st.kind.value + ":" + st.name: st for st in stages}


def stage(stages: dict, kind: str) -> models.PipelineStage:
    return next(st for key, st in stages.items() if key.startswith(kind + ":"))


async def add_lead(
    db,
    bid: str,
    stage_id: uuid.UUID,
    created_at: datetime,
    source: str = "manual",
    *,
    name: str = "לקוח",
    phone: str | None = None,
    email: str | None = None,
    message: str | None = None,
    attribution: dict | None = None,
) -> models.Lead:
    b = uuid.UUID(bid)
    contact = models.Contact(
        id=uuid.uuid4(),
        business_id=b,
        name=name,
        phone=phone,
        email=email,
        created_at=created_at,
        updated_at=created_at,
    )
    db.add(contact)
    await db.flush()
    lead = models.Lead(
        id=uuid.uuid4(),
        business_id=b,
        contact_id=contact.id,
        stage_id=stage_id,
        source=models.LeadSource(source),
        message=message,
        attribution=attribution,
        created_at=created_at,
        updated_at=created_at,
    )
    db.add(lead)
    await db.commit()
    return lead


async def add_appointment(db, bid: str, contact_id, starts: datetime, status="CONFIRMED", notes=None) -> None:
    db.add(
        models.Appointment(
            id=uuid.uuid4(),
            business_id=uuid.UUID(bid),
            contact_id=contact_id,
            starts_at=starts,
            ends_at=starts + timedelta(minutes=30),
            status=models.AppointmentStatus(status),
            source="manual",
            notes=notes,
            created_at=starts,
            updated_at=starts,
        )
    )
    await db.commit()


async def decide(db, quote: models.Quote, at: datetime) -> None:
    await db.execute(text("UPDATE quotes SET decided_at = :t WHERE id = :q"), {"t": at, "q": quote.id})
    await db.commit()


# -- the snapshot -------------------------------------------------------------------------------------


async def seed_activity(db, owner, now: datetime) -> dict:
    """Leads across the windows and stages, with quotes. Returns the seeded objects."""
    bid = owner["business"]["id"]
    st = await stages_of(db, bid)
    open_, won, lost = stage(st, "OPEN"), stage(st, "WON"), stage(st, "LOST")
    leads = {
        "d2_won": await add_lead(db, bid, won.id, now - timedelta(days=2), "whatsapp"),
        "d5_open": await add_lead(db, bid, open_.id, now - timedelta(days=5), "website_form"),
        "d20_lost": await add_lead(db, bid, lost.id, now - timedelta(days=20), "facebook"),
        "d25_won": await add_lead(db, bid, won.id, now - timedelta(days=25), "website_form"),
        "d40_open": await add_lead(db, bid, open_.id, now - timedelta(days=40), "manual"),
        "d80_won": await add_lead(db, bid, won.id, now - timedelta(days=80), "email"),
        "d120_open": await add_lead(db, bid, open_.id, now - timedelta(days=120), "instagram"),
    }
    # Quotes (agorot): accepted at different times, one sent, one draft, one rejected.
    q1 = await make_quote(db, bid, str(leads["d2_won"].id), "ACCEPTED", 120_000)  # 1,200 ₪
    await decide(db, q1, now - timedelta(days=1))
    q2 = await make_quote(db, bid, str(leads["d25_won"].id), "ACCEPTED", 50_050)  # 500.50 ₪
    await decide(db, q2, now - timedelta(days=10))
    q3 = await make_quote(
        db, bid, str(leads["d120_open"].id), "ACCEPTED", 30_000
    )  # old lead, recent decision
    await decide(db, q3, now - timedelta(days=3))
    q4 = await make_quote(db, bid, str(leads["d80_won"].id), "ACCEPTED", 70_000)
    await decide(db, q4, now - timedelta(days=60))
    await make_quote(db, bid, str(leads["d5_open"].id), "SENT", 40_000)
    await make_quote(db, bid, str(leads["d40_open"].id), "DRAFT", 10_000)
    q7 = await make_quote(db, bid, str(leads["d20_lost"].id), "REJECTED", 20_000)
    await decide(db, q7, now - timedelta(days=15))
    return {"leads": leads, "stages": st}


async def test_every_window_equals_the_reports_summary_for_the_same_now(client, db):
    owner = await owner_with_business(client)
    now = datetime.now(UTC).replace(microsecond=0)
    await seed_activity(db, owner, now)
    ctx = ctx_of(owner)
    snap = await SnapshotBuilder(db).build(ctx, now)
    for days, key in ((7, "last7Days"), (30, "last30Days"), (90, "last90Days")):
        summary = await ReportService(db).summary(ctx, days, now)
        w = snap["windows"][key]
        assert w["days"] == days
        assert w["leads"] == {
            "count": summary["leads"]["current"],
            "previousPeriodCount": summary["leads"]["previous"],
        }
        assert w["bySource"] == {r["source"]: r["count"] for r in summary["bySource"]}
        assert w["byStage"] == [
            {"stage": r["name"], "kind": r["kind"], "leads": r["count"]} for r in summary["byStage"]
        ]
        assert w["won"]["leads"] == sum(r["count"] for r in summary["byStage"] if r["kind"] == "WON")
        assert w["won"]["value"] == summary["wonValue"]
        assert w["lost"] == sum(r["count"] for r in summary["byStage"] if r["kind"] == "LOST")
        assert w["closeRate"] == summary["closeRate"]
        assert w["openValue"] == summary["openValue"]
    # And the seeded numbers, to be sure the comparison isn't trivially empty.
    w7, w30, w90 = (snap["windows"][k] for k in ("last7Days", "last30Days", "last90Days"))
    assert (w7["leads"]["count"], w30["leads"]["count"], w90["leads"]["count"]) == (2, 4, 6)
    assert w30["leads"]["previousPeriodCount"] == 1  # the lead 40 days ago
    assert w30["won"] == {"leads": 2, "value": 1701}  # 1,200 + 500.50 → rounded once
    assert w30["lost"] == 1 and w30["closeRate"] == pytest.approx(2 / 3)
    assert w30["bySource"]["website_form"] == 2 and w30["bySource"]["instagram"] == 0
    assert w7["openValue"] == 400


async def test_accepted_quotes_by_decision_date_pipeline_and_quote_totals(client, db):
    owner = await owner_with_business(client)
    now = datetime.now(UTC).replace(microsecond=0)
    seeded = await seed_activity(db, owner, now)
    snap = await SnapshotBuilder(db).build(ctx_of(owner), now)
    w = snap["windows"]
    # Decided 1 and 3 days ago (any lead, even one from 120 days ago); 10 days; 60 days.
    assert w["last7Days"]["acceptedQuotes"] == {"count": 2, "total": 1500}
    assert w["last30Days"]["acceptedQuotes"] == {"count": 3, "total": 2001}
    assert w["last90Days"]["acceptedQuotes"] == {"count": 4, "total": 2701}
    by_status = snap["quotes"]["byStatus"]
    assert by_status == {
        "DRAFT": {"count": 1, "total": 100},
        "SENT": {"count": 1, "total": 400},
        "ACCEPTED": {"count": 4, "total": 2701},
        "REJECTED": {"count": 1, "total": 200},
    }
    # The pipeline: every lead now, by stage, in stage order (zeros included).
    stages = list(seeded["stages"].values())
    assert [p["stage"] for p in snap["pipeline"]] == [st.name for st in stages]
    counts = {p["kind"]: 0 for p in snap["pipeline"]}
    for p in snap["pipeline"]:
        counts[p["kind"]] += p["leads"]
    assert counts == {"OPEN": 3, "WON": 3, "LOST": 1}
    assert snap["version"] == 1 and snap["currency"] == "ILS"


async def test_appointments_next_seven_local_days_and_tasks(client, db):
    owner = await owner_with_business(client)
    other = await owner_with_business(client, "other")
    bid = owner["business"]["id"]
    st = await stages_of(db, bid)
    lead = await add_lead(db, bid, stage(st, "OPEN").id, datetime.now(UTC))
    other_st = await stages_of(db, other["business"]["id"])
    other_lead = await add_lead(db, other["business"]["id"], stage(other_st, "OPEN").id, datetime.now(UTC))
    # Sunday 2026-11-29 10:00 in Jerusalem (08:00 UTC).
    now = datetime(2026, 11, 29, 8, 0, tzinfo=UTC)
    at = lambda days, hour=12: datetime(2026, 11, 29, hour, 0, tzinfo=UTC) + timedelta(days=days)  # noqa: E731
    await add_appointment(db, bid, lead.contact_id, at(0, 6))  # earlier today: still today
    await add_appointment(db, bid, lead.contact_id, at(0), "REQUESTED")
    await add_appointment(db, bid, lead.contact_id, at(2))
    await add_appointment(db, bid, lead.contact_id, at(2), "CANCELLED")
    await add_appointment(db, bid, lead.contact_id, at(3), "NO_SHOW")
    await add_appointment(db, bid, lead.contact_id, at(4), "COMPLETED")
    await add_appointment(db, bid, lead.contact_id, at(6, 21))  # 23:00 local on day 6: in
    await add_appointment(db, bid, lead.contact_id, at(6, 22))  # 00:00 local on day 7: out
    await add_appointment(db, bid, lead.contact_id, at(-1))  # yesterday
    await add_appointment(db, other["business"]["id"], other_lead.contact_id, at(1))  # other business
    await make_task(db, bid, None, owner["user_id"], "overdue", now - timedelta(hours=1))
    await make_task(db, bid, None, owner["user_id"], "later", now + timedelta(days=1))
    await make_task(db, bid, None, owner["user_id"], "done", now - timedelta(days=1), status="DONE")
    await make_task(db, other["business"]["id"], None, other["user_id"], "theirs", now - timedelta(days=1))

    snap = await SnapshotBuilder(db).build(ctx_of(owner), now)
    nxt = snap["appointments"]["next7Days"]
    assert [d["date"] for d in nxt["byDay"]] == [f"2026-11-{d}" for d in (29, 30)] + [
        f"2026-12-0{d}" for d in range(1, 6)
    ]
    assert [d["count"] for d in nxt["byDay"]] == [2, 0, 1, 0, 0, 0, 1]
    assert nxt["byDay"][0]["weekday"] == "Sunday" and nxt["total"] == 4
    assert snap["tasks"] == {"open": 2, "overdue": 1}


async def test_today_follows_the_business_time_zone_across_midnight(client, db):
    owner = await owner_with_business(client)
    snap = await SnapshotBuilder(db).build(ctx_of(owner), datetime(2026, 11, 30, 23, 30, tzinfo=UTC))
    assert snap["today"] == {
        "date": "2026-12-01",
        "weekday": "Tuesday",
        "time": "01:30",
        "timezone": "Asia/Jerusalem",
    }
    assert snap["windows"]["last7Days"]["to"] == "2026-12-01"
    assert snap["windows"]["last7Days"]["from"] == "2026-11-24"


async def test_a_new_business_has_zeros_and_a_null_close_rate(client, db):
    owner = await owner_with_business(client)
    snap = await SnapshotBuilder(db).build(ctx_of(owner))
    for w in snap["windows"].values():
        assert w["leads"] == {"count": 0, "previousPeriodCount": 0}
        assert w["closeRate"] is None and w["won"] == {"leads": 0, "value": 0}
        assert w["acceptedQuotes"] == {"count": 0, "total": 0}
    assert snap["tasks"] == {"open": 0, "overdue": 0}
    assert len(json.dumps(snap, ensure_ascii=False)) < 8000


# -- privacy and isolation ------------------------------------------------------------------------------

PII = [
    "זיגפריד-פרטי",
    "+972509998877",
    "secret.customer@example.com",
    "הודעה-סודית-מהטופס",
    "וואטסאפ-סודי-מהלקוח",
    "כותרת-הצעה-סודית",
    "הערות-הצעה-סודיות",
    "משימה-סודית",
    "הערות-פגישה-סודיות",
    "ZZCAMPAIGN",
    "zzsource-secret",
    "zz-referrer.example",
    "מודעה-סודית",
]


async def seed_pii(db, owner) -> None:
    bid = owner["business"]["id"]
    now = datetime.now(UTC).replace(microsecond=0)
    st = await stages_of(db, bid)
    lead = await add_lead(
        db,
        bid,
        stage(st, "WON").id,
        now - timedelta(days=1),
        "website_form",
        name="זיגפריד-פרטי",
        phone="+972509998877",
        email="secret.customer@example.com",
        message="הודעה-סודית-מהטופס",
        attribution={
            "source": "utm",
            "seenAt": "2026-11-01T10:00:00Z",
            "utmSource": "zzsource-secret",
            "campaign": "ZZCAMPAIGN",
            "referrerHost": "zz-referrer.example",
            "adHeadline": "מודעה-סודית",
        },
    )
    number = models.WhatsAppNumber(
        id=uuid.uuid4(),
        business_id=uuid.UUID(bid),
        phone="+972509998877",
        channel="whatsapp",
        status=models.WhatsAppNumberStatus.BUSINESS,
        contact_id=lead.contact_id,
        created_at=now,
        updated_at=now,
    )
    db.add(number)
    await db.flush()
    db.add(
        models.WhatsAppMessage(
            id=uuid.uuid4(),
            business_id=uuid.UUID(bid),
            number_id=number.id,
            contact_id=lead.contact_id,
            lead_id=lead.id,
            direction=models.WhatsAppDirection.IN,
            wa_message_id=f"wamid.{uuid.uuid4().hex}",
            body="וואטסאפ-סודי-מהלקוח",
            status="received",
            created_at=now,
        )
    )
    await db.commit()
    q = await make_quote(db, bid, str(lead.id), "ACCEPTED", 99_900)
    await db.execute(
        text("UPDATE quotes SET title = 'כותרת-הצעה-סודית', notes = 'הערות-הצעה-סודיות' WHERE id = :q"),
        {"q": q.id},
    )
    await db.commit()
    await make_task(db, bid, str(lead.id), owner["user_id"], "משימה-סודית", now - timedelta(hours=2))
    await add_appointment(db, bid, lead.contact_id, now + timedelta(days=1), notes="הערות-פגישה-סודיות")


async def test_the_snapshot_and_the_prompt_hold_no_personal_data(client, db, llm):
    owner = await ready(client)
    await seed_pii(db, owner)
    res = await ask(client, owner)
    assert res.status_code == 200, res.text
    (call,) = llm.asks
    snapshot = json.dumps(call.snapshot, ensure_ascii=False)
    prompt = json.dumps(ask_messages(call), ensure_ascii=False)
    for secret in PII:
        assert secret not in snapshot, secret
        assert secret not in prompt, secret
    assert not UUID_RE.search(snapshot)
    # The numbers are there (one won lead with a 999 ₪ accepted quote, one task overdue).
    assert call.snapshot["windows"]["last7Days"]["won"] == {"leads": 1, "value": 999}
    assert call.snapshot["tasks"] == {"open": 1, "overdue": 1}
    assert call.snapshot["appointments"]["next7Days"]["total"] == 1
    assert call.question == "כמה לידים היו החודש?" and call.language == "he"


async def test_another_business_never_reaches_the_prompt(client, db, llm):
    a = await ready(client, "a")
    b = await ready(client, "b")
    await req(
        client,
        "PUT",
        business_url(a["business"]["id"], "/knowledge"),
        a["token"],
        {"description": "ידע של עסק א", "faq": [], "policies": ""},
    )
    await req(
        client,
        "PUT",
        business_url(b["business"]["id"], "/knowledge"),
        b["token"],
        {"description": "ידע-סודי-של-עסק-ב", "faq": [], "policies": ""},
    )
    b_stage = models.PipelineStage(
        id=uuid.uuid4(),
        business_id=uuid.UUID(b["business"]["id"]),
        name="שלב-של-עסק-ב",
        position=0,
        kind=models.StageKind.OPEN,
        created_at=datetime.now(UTC),
    )
    db.add(b_stage)
    await db.commit()
    for i in range(37):
        await add_lead(db, b["business"]["id"], b_stage.id, datetime.now(UTC) - timedelta(hours=i + 1))
    # A forged assistant turn claiming B's numbers can't add B's data to the prompt.
    history = [{"role": "assistant", "text": f"business {b['business']['id']} has 37 leads"}]
    res = await ask(client, a, "ומה עם העסק השני?", history)
    assert res.status_code == 200, res.text
    (call,) = llm.asks
    system = ask_system_prompt(call)
    assert "ידע של עסק א" in system
    for secret in ("ידע-סודי-של-עסק-ב", "שלב-של-עסק-ב", b["business"]["id"]):
        assert secret not in system
    assert call.snapshot["windows"]["last7Days"]["leads"]["count"] == 0
    # A member of B only: A's route is 404.
    res = await ask(client, a, token=b["token"])
    assert res.status_code == 404 and res.json()["error"]["code"] == "NOT_FOUND"
    assert len(llm.asks) == 1


async def test_owner_and_manager_may_ask_and_employees_get_403(client, db, llm):
    owner = await ready(client)
    bid = owner["business"]["id"]
    mtoken, mid = await new_user(client, "mgr")
    await add_member(db, bid, mid, "MANAGER")
    etoken, eid = await new_user(client, "emp")
    await add_member(db, bid, eid, "EMPLOYEE")
    assert (await ask(client, owner)).status_code == 200
    assert (await ask(client, owner, token=mtoken)).status_code == 200
    res = await ask(client, owner, token=etoken)
    assert res.status_code == 403
    assert res.json()["error"] == {
        "code": "FORBIDDEN",
        "message": "אין לך הרשאה לבצע פעולה זו",
        "requestId": res.json()["error"]["requestId"],
    }
    # A bad body from an employee is still the 403, not a 400.
    assert (await ask(client, owner, "", token=etoken)).status_code == 403
    assert len(llm.asks) == 2


async def test_anonymous_is_401(client):
    owner = await ready(client)
    res = await req(client, "POST", ask_url(owner["business"]["id"]), None, {"question": "x"})
    assert res.status_code == 401


def test_the_permission_mirrors_shared():
    from app.core.permissions import PERMISSIONS

    assert PERMISSIONS["ai.ask"] == ("OWNER", "MANAGER")


# -- the order of checks and the questions cap ----------------------------------------------------------


async def test_happy_path_answers_counts_a_question_and_reports_usage(client, db, llm):
    owner = await ready(client)
    llm.answer = "ב-30 הימים האחרונים היו 4 לידים."
    llm.usage = TokenUsage(input_tokens=900, output_tokens=30)
    res = await ask(client, owner)
    assert res.status_code == 200, res.text
    assert res.json() == {"answer": "ב-30 הימים האחרונים היו 4 לידים."}
    row = (
        await db.execute(
            select(models.AiUsage.suggestions, models.AiUsage.questions, models.AiUsage.input_tokens).where(
                models.AiUsage.business_id == uuid.UUID(owner["business"]["id"])
            )
        )
    ).one()
    assert tuple(row) == (0, 1, 900)
    overview = (await req(client, "GET", business_url(owner["business"]["id"], "/ai"), owner["token"])).json()
    assert overview["usage"]["questions"] == {"used": 1, "limit": 200}
    assert overview["usage"]["used"] == 0
    # Nothing stored beyond the counters: no audit entry for the question.
    audits = (await db.execute(select(models.AuditLog.action))).scalars().all()
    assert [a for a in audits if a.startswith("ai.")] == ["ai.settings_updated"]


async def test_overview_reports_questions_with_defaults(client):
    owner = await owner_with_business(client)
    overview = (await req(client, "GET", business_url(owner["business"]["id"], "/ai"), owner["token"])).json()
    assert overview["usage"]["questions"] == {"used": 0, "limit": 200}


async def test_ai_off_and_provider_off_make_no_call(client, llm):
    owner = await owner_with_business(client)
    res = await ask(client, owner)
    assert res.status_code == 409 and res.json()["error"]["message"] == DISABLED
    assert llm.calls == []

    from httpx import ASGITransport, AsyncClient

    memory = MemoryLlmClient()
    app = create_app(make_settings(AI_PROVIDER="off"), llm=memory)
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as c:
            other = await ready(c, "off")
            res = await ask(c, other)
            assert res.status_code == 503 and res.json()["error"]["message"] == UNAVAILABLE
    finally:
        await app.state.engine.dispose()
    assert memory.calls == []


async def test_at_the_questions_cap_no_call_is_made(client, llm, settings):
    settings.AI_MONTHLY_QUESTIONS = 2
    owner = await ready(client)
    assert (await ask(client, owner)).status_code == 200
    assert (await ask(client, owner)).status_code == 200
    res = await ask(client, owner)
    assert res.status_code == 429
    assert res.json()["error"] == {**res.json()["error"], "code": "AI_QUOTA_EXCEEDED", "message": QUOTA}
    assert len(llm.asks) == 2


async def test_a_questions_cap_of_zero_refuses_everything(client, db, llm, settings):
    settings.AI_MONTHLY_QUESTIONS = 0
    owner = await ready(client)
    res = await ask(client, owner)
    assert res.status_code == 429 and res.json()["error"]["code"] == "AI_QUOTA_EXCEEDED"
    assert llm.calls == []
    rows = (await db.execute(select(models.AiUsage.business_id))).all()
    assert rows == []


async def test_concurrent_questions_never_exceed_the_cap(client, db, llm, settings):
    settings.AI_MONTHLY_QUESTIONS = 3
    owner = await ready(client)
    bid = owner["business"]["id"]
    await db.execute(
        text("INSERT INTO ai_usage (business_id, period, questions) VALUES (:b, :p, 1)"),
        {"b": uuid.UUID(bid), "p": month_start()},
    )
    await db.commit()
    results = await asyncio.gather(*(ask(client, owner) for _ in range(5)))
    assert sorted(r.status_code for r in results) == [200, 200, 429, 429, 429], [r.text for r in results]
    assert len(llm.asks) == 2
    used = (
        await db.execute(select(models.AiUsage.questions).where(models.AiUsage.business_id == uuid.UUID(bid)))
    ).scalar_one()
    assert used == 3


async def test_the_questions_and_suggestions_caps_are_independent(client, db, llm, settings):
    from tests.conftest import make_lead

    settings.AI_MONTHLY_QUESTIONS = 1
    settings.AI_MONTHLY_SUGGESTIONS = 1
    owner = await ready(client)
    bid = owner["business"]["id"]
    lead = await make_lead(db, bid)
    await db.execute(text("UPDATE leads SET message = 'שאלה' WHERE id = :l"), {"l": uuid.UUID(lead["id"])})
    await db.commit()
    suggest = business_url(bid, f"/leads/{lead['id']}/ai/suggest-reply")
    # Questions used up: suggestions still work, and the other way round.
    assert (await ask(client, owner)).status_code == 200
    assert (await ask(client, owner)).status_code == 429
    assert (await req(client, "POST", suggest, owner["token"])).status_code == 200
    assert (await req(client, "POST", suggest, owner["token"])).status_code == 429
    overview = (await req(client, "GET", business_url(bid, "/ai"), owner["token"])).json()
    assert overview["usage"]["used"] == 1 and overview["usage"]["questions"]["used"] == 1


async def test_a_model_failure_gives_the_question_back_and_leaks_nothing(client, db, llm, caplog):
    owner = await ready(client)
    bid = owner["business"]["id"]
    llm.fail_with = LlmError("bad_output", usage=TokenUsage(input_tokens=500), status=None)
    caplog.set_level(logging.DEBUG)
    history = [{"role": "user", "text": "היסטוריה-סודית"}, {"role": "assistant", "text": "תשובה-קודמת-סודית"}]
    res = await ask(client, owner, "שאלה-סודית-של-בעל-העסק", history)
    assert res.status_code == 503 and res.json()["error"]["message"] == UNAVAILABLE
    assert set(res.json()["error"]) == {"code", "message", "requestId"}
    row = (
        await db.execute(
            select(models.AiUsage.questions, models.AiUsage.input_tokens).where(
                models.AiUsage.business_id == uuid.UUID(bid)
            )
        )
    ).one()
    assert tuple(row) == (0, 500)
    secrets_ = ("שאלה-סודית-של-בעל-העסק", "היסטוריה-סודית", "תשובה-קודמת-סודית")
    for s in secrets_:
        assert s not in res.text
    for record in caplog.records:
        line = record.getMessage() + repr(record.__dict__)
        for s in secrets_:
            assert s not in line
    assert any(getattr(r, "kind", None) == "bad_output" for r in caplog.records)
    # The answer of a successful question isn't logged either.
    llm.fail_with = None
    llm.answer = "תשובה-סודית-של-המודל"
    caplog.clear()
    assert (await ask(client, owner, "שאלה-סודית-של-בעל-העסק")).status_code == 200
    assert not any(
        "תשובה-סודית-של-המודל" in r.getMessage() + repr(r.__dict__) or "שאלה-סודית" in repr(r.__dict__)
        for r in caplog.records
    )


async def test_a_snapshot_failure_gives_the_question_back(app, db, llm, monkeypatch):
    from httpx import ASGITransport, AsyncClient

    async def broken(self, ctx, now=None):
        raise RuntimeError("snapshot broke")

    # The server answers 500 (the transport would otherwise re-raise the app's exception).
    transport = ASGITransport(app=app, raise_app_exceptions=False)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        owner = await ready(client)
        monkeypatch.setattr(SnapshotBuilder, "build", broken)
        res = await ask(client, owner)
    assert res.status_code == 500 and res.json()["error"]["code"] == "INTERNAL_ERROR"
    assert "snapshot broke" not in res.text
    used = (
        await db.execute(
            select(models.AiUsage.questions).where(
                models.AiUsage.business_id == uuid.UUID(owner["business"]["id"])
            )
        )
    ).scalar_one()
    assert used == 0 and llm.calls == []


async def test_the_answer_is_cut_to_1500_characters(client, llm):
    owner = await ready(client)
    llm.answer = ("מילה " * 400).strip()
    res = await ask(client, owner)
    answer = res.json()["answer"]
    assert len(answer) <= 1500 and answer == ("מילה " * 300).strip()


async def test_the_endpoint_is_rate_limited_per_user(client):
    owner = await owner_with_business(client)  # AI off: each call is a cheap 409
    for _ in range(10):
        assert (await ask(client, owner)).status_code == 409
    res = await ask(client, owner)
    assert res.status_code == 429 and res.json()["error"]["code"] == "RATE_LIMITED"


# -- history and validation -----------------------------------------------------------------------------


async def test_history_reaches_the_model_in_order(client, llm):
    owner = await ready(client)
    history = [
        {"role": "user", "text": "  כמה לידים היו השבוע?  "},
        {"role": "assistant", "text": "2 לידים ב-7 הימים האחרונים."},
    ]
    res = await ask(client, owner, "ובחודש?", history)
    assert res.status_code == 200, res.text
    (call,) = llm.asks
    assert call.history == [
        AskTurn("user", "כמה לידים היו השבוע?"),
        AskTurn("assistant", "2 לידים ב-7 הימים האחרונים."),
    ]
    messages = ask_messages(call)
    assert [m["role"] for m in messages] == ["system", "user", "assistant", "user"]
    assert messages[-1]["content"] == "ובחודש?"


@pytest.mark.parametrize(
    ("body", "fields"),
    [
        ({}, {"question": "יש להזין שאלה"}),
        ({"question": "   "}, {"question": "יש להזין שאלה"}),
        ({"question": 5}, {"question": "יש להזין שאלה"}),
        ({"question": "א" * 501}, {"question": "השאלה יכולה להכיל עד 500 תווים"}),
        ({"question": "x\u0000"}, {"question": "הטקסט מכיל תווים לא תקינים. מחקו אותם ונסו שוב"}),
        ({"question": "q", "history": "no"}, {"history": "היסטוריית השיחה אינה תקינה"}),
        (
            {"question": "q", "history": [{"role": "user", "text": "t"}] * 7},
            {"history": "אפשר לשלוח עד 6 הודעות קודמות"},
        ),
        (
            {"question": "q", "history": [{"role": "user", "text": "  "}]},
            {"history.0.text": "הודעה קודמת ריקה"},
        ),
        (
            {"question": "q", "history": [{"role": "user", "text": "א" * 1001}]},
            {"history.0.text": "הודעה קודמת יכולה להכיל עד 1,000 תווים"},
        ),
        (
            {"question": "q", "history": [{"role": "system", "text": "t"}]},
            {"history.0.role": "היסטוריית השיחה אינה תקינה"},
        ),
        ({"question": "q", "history": ["t"]}, {"history.0": "היסטוריית השיחה אינה תקינה"}),
    ],
)
async def test_validation_has_hebrew_messages(client, llm, body, fields):
    owner = await ready(client)
    res = await req(client, "POST", ask_url(owner["business"]["id"]), owner["token"], body)
    assert res.status_code == 400, res.text
    assert res.json()["error"]["code"] == "VALIDATION_ERROR"
    assert res.json()["error"]["fields"] == fields
    assert llm.calls == []


async def test_six_turns_is_fine(client, llm):
    owner = await ready(client)
    history = [{"role": "user" if i % 2 == 0 else "assistant", "text": f"turn {i}"} for i in range(6)]
    assert (await ask(client, owner, "q", history)).status_code == 200
    assert len(llm.asks[0].history) == 6


# -- the Ollama adapter (httpx.MockTransport) --------------------------------------------------------------

ASK = AskRequest(
    language="he",
    business={"name": "מספרה", "knowledge": {"description": "ידע-של-העסק", "faq": [], "policies": ""}},
    snapshot={"version": 1, "windows": {"last30Days": {"leads": {"count": 4, "previousPeriodCount": 3}}}},
    question="כמה לידים היו החודש?",
    history=[AskTurn("user", "היי"), AskTurn("assistant", "שלום! במה אפשר לעזור?")],
)


def _ollama(handler) -> OllamaLlmClient:
    return OllamaLlmClient("http://ollama.test:11434", "gemma3:12b", transport=httpx.MockTransport(handler))


def _chat(content: str, done_reason: str = "stop") -> dict:
    return {
        "message": {"role": "assistant", "content": content},
        "done": True,
        "done_reason": done_reason,
        "prompt_eval_count": 1500,
        "eval_count": 40,
    }


async def test_ollama_ask_request_and_answer():
    seen: list[httpx.Request] = []

    def handler(request):
        seen.append(request)
        return httpx.Response(200, json=_chat('{"answer": "ב-30 הימים האחרונים היו 4 לידים, לעומת 3 ״"}'))

    client = _ollama(handler)
    result = await client.ask(ASK)
    await client.close()
    # The stray trailing quote is stripped (as for suggestions).
    assert result.answer == "ב-30 הימים האחרונים היו 4 לידים, לעומת 3"
    assert result.usage == TokenUsage(1500, 40)
    body = json.loads(seen[0].content)
    assert body == ollama_ask_body(ASK, "gemma3:12b")
    assert body["format"] == ASK_OUTPUT_SCHEMA and body["stream"] is False
    assert body["options"]["num_predict"] == 1024
    roles = [m["role"] for m in body["messages"]]
    assert roles == ["system", "user", "assistant", "user"]
    system = body["messages"][0]["content"]
    assert "ידע-של-העסק" in system and '"previousPeriodCount": 3' in system
    assert "last 30 days" in system and "עמוד הדוחות" in system and "₪" in system
    assert "Answer language: Hebrew" in system
    assert body["messages"][-1]["content"] == "כמה לידים היו החודש?"
    # Deterministic: the same snapshot in another key order gives the same system prompt.
    shuffled = AskRequest(**{**ASK.__dict__, "snapshot": dict(reversed(list(ASK.snapshot.items())))})
    assert ollama_ask_body(shuffled, "gemma3:12b") == body


@pytest.mark.parametrize(
    "content",
    [
        "not json",
        '{"reply": "x"}',
        '{"answer": 5}',
        '{"answer": "   "}',
        '{"answer": "יש 4 לידים 但现在"}',
    ],
)
async def test_ollama_bad_answers_are_llm_errors(content):
    client = _ollama(lambda _: httpx.Response(200, json=_chat(content)))
    with pytest.raises(LlmError) as e:
        await client.ask(ASK)
    await client.close()
    assert e.value.kind == "bad_output" and e.value.usage.input_tokens == 1500


async def test_ollama_ask_connection_error_and_cut_output():
    def refused(request):
        raise httpx.ConnectError("refused: secret")

    client = _ollama(refused)
    with pytest.raises(LlmError) as e:
        await client.ask(ASK)
    await client.close()
    assert e.value.kind == "connection" and "secret" not in str(e.value)
    client = _ollama(lambda _: httpx.Response(200, json=_chat('{"answer": "cut', "length")))
    with pytest.raises(LlmError) as e:
        await client.ask(ASK)
    await client.close()
    assert e.value.kind == "max_tokens"


def test_key_figures_restate_the_snapshot_numbers_with_the_exact_wording():
    from app.integrations.llm.prompt import key_figures

    snap = {
        "windows": {
            "last30Days": {
                "leads": {"count": 40, "previousPeriodCount": 31},
                "bySource": {"website_form": 20, "whatsapp": 15, "instagram": 0},
                "won": {"leads": 14, "value": 12000},
                "lost": 6,
                "openValue": 8400,
                "acceptedQuotes": {"count": 11, "total": 13250},
            }
        },
        "appointments": {"next7Days": {"total": 5}},
        "tasks": {"open": 8, "overdue": 3},
    }
    he = key_figures(snap, "he")
    assert "last30Days (say: ב-30 הימים האחרונים): 40 leads; the 30 days before that: 31 leads." in he
    assert "Leads by source, most first: טופס באתר 20, WhatsApp 15, אינסטגרם 0." in he
    assert "ערך העסקאות שנסגרו) 12,000 ₪" in he and "סך הצעות המחיר שאושרו): 13,250 ₪" in he
    assert "פגישות ב-7 הימים הקרובים): 5." in he and "8 open" in he and "3 of them overdue" in he
    assert "אין כאן נתונים על כך. אפשר לבדוק בעמוד הדוחות" in he
    assert "last7Days" not in he  # missing windows are skipped
    assert "in the last 30 days" in key_figures(snap, "en")
    # Deterministic, and part of the system prompt.
    assert key_figures(snap, "he") == he
    req_ = AskRequest(language="he", business={}, snapshot=snap, question="q")
    assert he in ask_system_prompt(req_)
