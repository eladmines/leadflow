"""F36: schedule → collect → deduplicate → classify → match → notify.

The database is the source of truth; a queue message is only a nudge carrying an id. Sources and
posts are leased (`lease_until`, `classify_after`), so several workers never take the same one and a
lost message is picked up again when the lease runs out. Nothing here logs post text (D-230).
"""

import hashlib
import logging
import re
import uuid
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from urllib.parse import urlsplit

from sqlalchemy import delete, exists, func, or_, select, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import Settings
from app.db.models import (
    Business,
    BusinessStatus,
    DiscoveryLead,
    DiscoveryPost,
    DiscoverySource,
    DiscoveryUsage,
    DiscoveryWatch,
)
from app.integrations.discovery import SourceAdapter, SourceError
from app.integrations.discovery.redact import redact
from app.integrations.llm import Classification, ClassifyRequest, LlmClient, LlmError
from app.integrations.llm.rules import CITY_WORDS, classify_by_rules, has_intent, normalize
from app.modules.notifications.service import MANAGERS, notify
from app.shared.industries import INDUSTRIES

log = logging.getLogger("simplecatch")

COLLECT_LEASE = timedelta(minutes=5)
CLASSIFY_LEASE = timedelta(minutes=5)
CLASSIFY_BATCH = 50
AI_MAX_ATTEMPTS = 3
DEDUP_MIN_CHARS = 40  # shorter texts ("מחפש אינסטלטור") are often different people
MAX_BACKOFF_S = 24 * 3600
BACKFILL_DAYS = 7


def content_hash(text: str, source_id: uuid.UUID, external_id: str) -> str:
    """The same long text cross-posted to several sources hashes the same."""
    normal = " ".join(re.sub(r"[^\w\s]", " ", text.lower()).split())
    key = normal if len(normal) >= DEDUP_MIN_CHARS else f"{source_id}:{external_id}"
    return hashlib.sha256(key.encode()).hexdigest()


async def _has_facebook_post(db: AsyncSession, url: str) -> bool:
    """Providers give one post different ids (D-257); the post number in its link is the same."""
    found = re.search(r"facebook\.com/groups/[^/]+/(?:permalink|posts)/(\d+)", url)
    if not found:
        return False
    pattern = rf"facebook\.com/groups/[^/]+/(permalink|posts)/{found[1]}(/|\?|$)"
    same = DiscoveryPost.url.regexp_match(pattern)
    return (await db.execute(select(exists().where(same)))).scalar_one()


# -- schedule ------------------------------------------------------------------------------------


# Sources that cost money per read are never scheduled: the operator asks for each one (D-249).
ON_DEMAND_ADAPTERS = ("facebook_groups",)


async def claim_due_sources(db: AsyncSession, settings: Settings) -> list[uuid.UUID]:
    """Leases the due sources, never more than `DISCOVERY_MAX_INFLIGHT` running at once."""
    now = datetime.now(UTC)
    # One scheduler at a time counts and claims, so the cap holds with several of them.
    await db.execute(select(func.pg_advisory_xact_lock(func.hashtext("discovery.schedule"))))
    running = (
        await db.execute(
            select(func.count()).select_from(DiscoverySource).where(DiscoverySource.lease_until > now)
        )
    ).scalar_one()
    free = settings.DISCOVERY_MAX_INFLIGHT - running
    if free <= 0:
        await db.rollback()
        return []
    rows = (
        (
            await db.execute(
                select(DiscoverySource)
                .where(
                    DiscoverySource.enabled,
                    DiscoverySource.adapter.not_in(ON_DEMAND_ADAPTERS),
                    DiscoverySource.next_run_at <= now,
                    or_(DiscoverySource.lease_until.is_(None), DiscoverySource.lease_until <= now),
                )
                .order_by(DiscoverySource.next_run_at)
                .limit(free)
                .with_for_update(skip_locked=True)
            )
        )
        .scalars()
        .all()
    )
    for source in rows:
        source.lease_until = now + COLLECT_LEASE
    ids = [s.id for s in rows]
    await db.commit()
    return ids


async def claim_pending_posts(db: AsyncSession) -> list[uuid.UUID]:
    """Posts whose classification is due: new ones nobody took, and failed ones to retry."""
    now = datetime.now(UTC)
    ids = list(
        (
            await db.execute(
                select(DiscoveryPost.id)
                .where(DiscoveryPost.classified_at.is_(None), DiscoveryPost.classify_after <= now)
                .order_by(DiscoveryPost.classify_after)
                .limit(CLASSIFY_BATCH)
                .with_for_update(skip_locked=True)
            )
        ).scalars()
    )
    if ids:
        await db.execute(
            update(DiscoveryPost).where(DiscoveryPost.id.in_(ids)).values(classify_after=now + CLASSIFY_LEASE)
        )
    await db.commit()
    return ids


def next_interval(source: DiscoverySource, new_posts: int, floor_s: int) -> int:
    """Busy sources are read more often, quiet ones less, within the source's bounds."""
    wanted = source.interval_s // 2 if new_posts else source.interval_s * 3 // 2
    low = max(source.min_interval_s, floor_s)
    return max(low, min(wanted, max(source.max_interval_s, low)))


# -- collect -------------------------------------------------------------------------------------


async def collect(
    db: AsyncSession, settings: Settings, adapters: dict[str, SourceAdapter], source_id: uuid.UUID
) -> list[uuid.UUID]:
    """Reads one source and stores what is new; returns the new posts' ids."""
    source = await db.get(DiscoverySource, source_id)
    if source is None or not source.enabled:
        return []
    adapter_key, config, cursor = source.adapter, dict(source.config), source.cursor
    await db.commit()  # no transaction held open while the source is read

    error: str | None = None
    result = None
    adapter = adapters.get(adapter_key)
    try:
        if adapter is None:
            raise SourceError("unknown_adapter")
        result = await adapter.fetch(config, cursor)
    except SourceError as err:
        error = err.kind
    except Exception as err:  # an adapter bug must not stop the worker
        error = "adapter_crash"
        log.error("discovery adapter crashed", extra={"errName": type(err).__name__})

    source = await db.get(DiscoverySource, source_id, with_for_update=True)
    if source is None:
        return []
    now = datetime.now(UTC)
    source.lease_until = None
    source.last_error = error
    if result is None:
        source.failures += 1
        backoff = source.interval_s * 2 ** min(source.failures, 8)
        source.next_run_at = now + timedelta(seconds=min(backoff, MAX_BACKOFF_S))
        await db.commit()
        log.warning("discovery collection failed", extra={"sourceId": str(source_id), "kind": error})
        return []

    oldest = now - timedelta(days=settings.DISCOVERY_RETENTION_DAYS)
    new_ids: list[uuid.UUID] = []
    for post in result.posts:
        text = redact(post.text)
        parts = urlsplit(post.url)
        if not text or parts.scheme not in ("http", "https") or not parts.netloc or len(post.url) > 2000:
            continue
        if post.posted_at < oldest:
            continue
        external = post.external_id
        if len(external) > 200:
            external = hashlib.sha256(external.encode()).hexdigest()
        if adapter_key == "facebook_groups" and await _has_facebook_post(db, post.url):
            continue
        inserted = (
            await db.execute(
                insert(DiscoveryPost)
                .values(
                    id=uuid.uuid4(),
                    source_id=source_id,
                    external_id=external,
                    content_hash=content_hash(text, source_id, external),
                    url=post.url,
                    text=text,
                    posted_at=min(post.posted_at, now),
                    # Leased to the collector's own publish; the scheduler retries if that is lost.
                    classify_after=now + CLASSIFY_LEASE,
                )
                .on_conflict_do_nothing()
                .returning(DiscoveryPost.id)
            )
        ).scalar_one_or_none()
        if inserted:
            new_ids.append(inserted)

    source.failures = 0
    source.cursor = result.cursor or source.cursor
    source.last_collected_at = now
    source.interval_s = next_interval(source, len(new_ids), settings.DISCOVERY_MIN_INTERVAL_S)
    source.next_run_at = now + timedelta(seconds=source.interval_s)
    await db.commit()
    return new_ids


# -- classify ------------------------------------------------------------------------------------


async def _reserve_ai_call(db: AsyncSession, cap: int) -> bool:
    """Atomically takes one call from today's budget."""
    if cap <= 0:
        return False
    row = await db.execute(
        insert(DiscoveryUsage)
        .values(day=datetime.now(UTC).date(), ai_calls=1)
        .on_conflict_do_update(
            index_elements=["day"],
            set_={"ai_calls": DiscoveryUsage.ai_calls + 1},
            where=DiscoveryUsage.ai_calls < cap,
        )
        .returning(DiscoveryUsage.ai_calls)
    )
    taken = row.scalar_one_or_none() is not None
    await db.commit()
    return taken


def _ask_model(settings: Settings, text: str) -> bool:
    if not settings.DISCOVERY_AI:
        return False
    # Claude is cheap enough to read every post, including requests the keywords would miss (D-251).
    if settings.DISCOVERY_AI_PROVIDER == "anthropic":
        return True
    # Otherwise only text that reads like a request is worth a model call.
    return settings.AI_PROVIDER != "off" and has_intent(text)


async def classify(db: AsyncSession, settings: Settings, llm: LlmClient, post_id: uuid.UUID) -> int:
    """Classifies one post (once, for everyone) and matches it; returns the matches made."""
    post = await db.get(DiscoveryPost, post_id)
    if post is None or post.classified_at is not None:
        return 0
    text, attempts = post.text, post.attempts
    await db.commit()  # no transaction held open while the model answers

    by = "rules"
    result: Classification = classify_by_rules(text)
    if _ask_model(settings, text):
        if await _reserve_ai_call(db, settings.DISCOVERY_AI_DAILY_CALLS):
            try:
                result = await llm.classify_post(
                    ClassifyRequest(text=text, categories=INDUSTRIES, cities=tuple(CITY_WORDS))
                )
                by = "ai"
            except LlmError as err:
                log.warning("discovery classification failed", extra={"kind": err.kind})
                if attempts + 1 < AI_MAX_ATTEMPTS:
                    await db.execute(
                        update(DiscoveryPost).where(DiscoveryPost.id == post_id).values(attempts=attempts + 1)
                    )
                    await db.commit()
                    return 0  # the scheduler retries when the lease runs out

    post = await db.get(DiscoveryPost, post_id, with_for_update=True, populate_existing=True)
    if post is None or post.classified_at is not None:
        await db.rollback()
        return 0
    post.classified_at = datetime.now(UTC)
    post.classified_by = by
    post.is_request = result.is_request
    post.category = result.category
    post.categories = list(result.categories)
    post.city = result.city
    post.confidence = result.confidence
    matched = await match_post(db, settings, post)
    await db.commit()
    return matched


async def reclassify_with_model(db: AsyncSession, settings: Settings, llm: LlmClient) -> tuple[int, int]:
    """Asks the model about posts only the keywords have read. Returns (read, failed). Within the
    daily cap. Untouched (`new`) matches of posts that turn out not to be requests are removed.
    The caller matches."""
    rows = await db.execute(
        select(DiscoveryPost.id, DiscoveryPost.text).where(DiscoveryPost.classified_by == "rules")
    )
    read = failed = 0
    for post_id, text in rows.all():
        if not await _reserve_ai_call(db, settings.DISCOVERY_AI_DAILY_CALLS):
            break
        try:
            result = await llm.classify_post(
                ClassifyRequest(text=text, categories=INDUSTRIES, cities=tuple(CITY_WORDS))
            )
        except LlmError as err:
            log.warning("discovery classification failed", extra={"kind": err.kind})
            failed += 1
            continue
        await db.execute(
            update(DiscoveryPost)
            .where(DiscoveryPost.id == post_id)
            .values(
                classified_by="ai",
                is_request=result.is_request,
                category=result.category,
                categories=list(result.categories),
                city=result.city,
                confidence=result.confidence,
            )
        )
        if not result.is_request:
            await db.execute(
                delete(DiscoveryLead).where(DiscoveryLead.post_id == post_id, DiscoveryLead.status == "new")
            )
        await db.commit()
        read += 1
    return read, failed


async def reclassify(db: AsyncSession) -> int:
    """Runs today's keyword rules over posts they classified before; returns how many changed.
    The caller matches and commits."""
    posts = (await db.execute(select(DiscoveryPost).where(DiscoveryPost.classified_by == "rules"))).scalars()
    changed = 0
    for post in posts:
        result = classify_by_rules(post.text)
        new = (result.is_request, result.category, result.city, list(result.categories))
        # Confidence follows from these (and is stored too coarsely to compare).
        if new != (post.is_request, post.category, post.city, post.categories):
            post.is_request, post.category, post.city, post.categories = new
            post.confidence = result.confidence
            changed += 1
    return changed


# -- match ---------------------------------------------------------------------------------------


def default_watch(business: Business) -> DiscoveryWatch:
    """A business without a row: discovery is on, looking for its own industry (D-245)."""
    return DiscoveryWatch(
        business_id=business.id,
        enabled=True,
        categories=[business.industry] if business.industry != "other" else [],
        areas=[],
        keywords=[],
        exclude_keywords=[],
    )


# D-250, D-253: someone looking for an event manager or producer, and nothing else, has likely not
# booked the other event trades yet.
EVENT_TRADES = frozenset(
    ("events", "photo", "catering", "weddings", "venue", "florist", "rentals", "bartender", "bakery", "nails")
)
EVENT_PLANNING = {"weddings"}


def match_kind(watch: DiscoveryWatch, post: DiscoveryPost) -> str | None:
    """`direct`: asks for what the business offers. `related`: plans an event (D-250). Else None."""
    if not post.is_request:
        return None
    plain = normalize(post.text)
    if any(normalize(k) in plain for k in watch.exclude_keywords):
        return None
    # A post that names no city is shown (and says so) rather than lost.
    if watch.areas and post.city and post.city not in watch.areas:
        return None
    asked = set(post.categories or ([post.category] if post.category else []))
    if asked.intersection(watch.categories) or any(normalize(k) in plain for k in watch.keywords):
        return "direct"
    # None is a watch not saved yet: the column's default is on.
    if (
        watch.include_related is not False
        and asked == EVENT_PLANNING
        and EVENT_TRADES.intersection(watch.categories)
    ):
        return "related"
    return None


async def _add_lead(db: AsyncSession, business_id: uuid.UUID, post_id: uuid.UUID) -> uuid.UUID | None:
    return (
        await db.execute(
            insert(DiscoveryLead)
            .values(id=uuid.uuid4(), business_id=business_id, post_id=post_id)
            .on_conflict_do_nothing()
            .returning(DiscoveryLead.id)
        )
    ).scalar_one_or_none()


async def match_post(db: AsyncSession, settings: Settings, post: DiscoveryPost) -> int:
    """One discovery lead and one notification per matching business. The caller commits."""
    if not post.is_request:
        return 0
    rows = await db.execute(
        select(Business, DiscoveryWatch)
        .outerjoin(DiscoveryWatch, DiscoveryWatch.business_id == Business.id)
        .where(
            or_(DiscoveryWatch.business_id.is_(None), DiscoveryWatch.enabled),
            Business.status != BusinessStatus.SUSPENDED,
        )
    )
    watches = [watch or default_watch(business) for business, watch in rows]
    day_ago = datetime.now(UTC) - timedelta(days=1)
    made = 0
    for watch in watches:
        kind = match_kind(watch, post)
        if kind is None:
            continue
        today = (
            await db.execute(
                select(func.count())
                .select_from(DiscoveryLead)
                .where(DiscoveryLead.business_id == watch.business_id, DiscoveryLead.created_at > day_ago)
            )
        ).scalar_one()
        if today >= settings.DISCOVERY_DAILY_LEADS_PER_BUSINESS:
            continue
        if not await _add_lead(db, watch.business_id, post.id):
            continue
        made += 1
        if kind == "related":
            continue  # shown on the page, no alert (D-250)
        await notify(
            db,
            business_id=watch.business_id,
            type="discovery.lead",
            data={"preview": post.text[:80]},
            roles=MANAGERS,
        )
    return made


async def backfill(db: AsyncSession, settings: Settings, watch: DiscoveryWatch) -> None:
    """After the settings change: recent matching posts appear at once, without notifications."""
    since = datetime.now(UTC) - timedelta(days=BACKFILL_DAYS)
    posts = (
        await db.execute(
            select(DiscoveryPost)
            .where(DiscoveryPost.is_request.is_(True), DiscoveryPost.posted_at > since)
            .order_by(DiscoveryPost.posted_at.desc())
            .limit(500)
        )
    ).scalars()
    left = settings.DISCOVERY_DAILY_LEADS_PER_BUSINESS
    for post in posts:
        if left <= 0:
            break
        if match_kind(watch, post) and await _add_lead(db, watch.business_id, post.id):
            left -= 1


# -- retention -----------------------------------------------------------------------------------


async def purge(db: AsyncSession, settings: Settings) -> int:
    """Old posts go, with their matches, unless a business saved one."""
    cutoff = datetime.now(UTC) - timedelta(days=settings.DISCOVERY_RETENTION_DAYS)
    result = await db.execute(
        delete(DiscoveryPost).where(
            DiscoveryPost.collected_at < cutoff,
            ~exists().where(DiscoveryLead.post_id == DiscoveryPost.id, DiscoveryLead.status == "saved"),
        )
    )
    await db.commit()
    return result.rowcount


@dataclass
class Deps:
    """What a discovery worker needs; no web application."""

    settings: Settings
    sessionmaker: object
    adapters: dict[str, SourceAdapter]
    llm: LlmClient
