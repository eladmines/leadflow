"""F36: one business's discovery settings and matches. Every query filters by `ctx.business_id`."""

import uuid

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import Settings
from app.core.timeutil import iso, now_ms
from app.db.models import Business, DiscoveryLead, DiscoveryPost, DiscoverySource, DiscoveryWatch
from app.deps import TenantContext
from app.errors import AppError
from app.modules.discovery import schemas as s
from app.modules.discovery.pipeline import backfill, default_watch, match_kind

LIST_SIZE = 100


class DiscoveryService:
    def __init__(self, db: AsyncSession, settings: Settings) -> None:
        self.db = db
        self.settings = settings

    async def overview(self, ctx: TenantContext) -> s.DiscoveryOverviewResponse:
        settings = _settings_out(await self._watch(ctx.business_id))
        count, last = (
            await self.db.execute(
                select(func.count(), func.max(DiscoverySource.last_collected_at)).where(
                    DiscoverySource.enabled
                )
            )
        ).one()
        return s.DiscoveryOverviewResponse(
            settings=settings, activeSources=count, lastCollectedAt=iso(last) if last else None
        )

    async def update_settings(
        self, ctx: TenantContext, body: s.UpdateDiscoverySettingsRequest
    ) -> s.DiscoveryOverviewResponse:
        watch = await self._active_watch(ctx)
        self.db.add(watch)  # a no-op for a saved one
        watch.categories = body.categories
        watch.areas = body.areas
        watch.keywords = body.keywords
        watch.exclude_keywords = body.excludeKeywords
        watch.include_related = body.includeRelated
        watch.updated_at = now_ms()
        await self.db.flush()
        await backfill(self.db, self.settings, watch)
        await self.db.commit()
        return await self.overview(ctx)

    async def _watch(self, business_id: uuid.UUID) -> DiscoveryWatch:
        """The saved settings, or the defaults (not added to the session)."""
        watch = await self.db.get(DiscoveryWatch, business_id)
        return watch or default_watch(await self.db.get(Business, business_id))

    async def _active_watch(self, ctx: TenantContext) -> DiscoveryWatch:
        """403 when the operator has turned discovery off for this business (D-245)."""
        watch = await self._watch(ctx.business_id)
        if not watch.enabled:
            raise AppError("FORBIDDEN")
        return watch

    def _select(self, ctx: TenantContext):
        return (
            select(DiscoveryLead, DiscoveryPost, DiscoverySource)
            .join(DiscoveryPost, DiscoveryPost.id == DiscoveryLead.post_id)
            .join(DiscoverySource, DiscoverySource.id == DiscoveryPost.source_id)
            .where(DiscoveryLead.business_id == ctx.business_id)
        )

    async def list_leads(self, ctx: TenantContext, status: s.Status) -> s.DiscoveryLeadListResponse:
        watch = await self._active_watch(ctx)
        rows = await self.db.execute(
            self._select(ctx)
            .where(DiscoveryLead.status == status)
            .order_by(DiscoveryPost.posted_at.desc(), DiscoveryLead.id)
            .limit(LIST_SIZE)
        )
        # New matches are shown by today's rules and settings (D-253): a tighter rule applies at once,
        # and nothing is deleted. What the business saved or dismissed stays as it was.
        shown = [row for row in rows if status != "new" or match_kind(watch, row[1])]
        return s.DiscoveryLeadListResponse(leads=[_lead_out(watch, *row) for row in shown])

    async def set_status(self, ctx: TenantContext, lead_id: str, status: s.Status) -> s.DiscoveryLeadOut:
        watch = await self._active_watch(ctx)
        try:
            wanted = uuid.UUID(lead_id)
        except ValueError:
            raise AppError("NOT_FOUND") from None
        row = (await self.db.execute(self._select(ctx).where(DiscoveryLead.id == wanted))).first()
        if row is None:
            raise AppError("NOT_FOUND")
        row[0].status = status
        out = _lead_out(watch, *row)
        await self.db.commit()
        return out


async def set_enabled(db: AsyncSession, settings: Settings, business_id: uuid.UUID, enabled: bool) -> bool:
    """Operator only (D-245): no route calls this. False when there is no such business."""
    business = await db.get(Business, business_id)
    if business is None:
        return False
    watch = await db.get(DiscoveryWatch, business_id) or default_watch(business)
    db.add(watch)
    watch.enabled = enabled
    watch.updated_at = now_ms()
    await db.flush()
    if enabled:
        await backfill(db, settings, watch)
    await db.commit()
    return True


def _settings_out(watch: DiscoveryWatch) -> s.DiscoverySettings:
    return s.DiscoverySettings(
        enabled=watch.enabled,
        categories=watch.categories,
        areas=watch.areas,
        keywords=watch.keywords,
        excludeKeywords=watch.exclude_keywords,
        includeRelated=watch.include_related is not False,
    )


def _lead_out(
    watch: DiscoveryWatch, lead: DiscoveryLead, post: DiscoveryPost, source: DiscoverySource
) -> s.DiscoveryLeadOut:
    return s.DiscoveryLeadOut(
        id=str(lead.id),
        related=match_kind(watch, post) == "related",
        status=lead.status,
        text=post.text,
        url=post.url,
        sourceName=source.name,
        # Only a group has an address meant for people; a feed's is not.
        sourceUrl=source.config.get("url") if source.adapter == "facebook_groups" else None,
        category=post.category,
        categories=post.categories,
        city=post.city,
        confidence=round(post.confidence or 0, 2),
        postedAt=iso(post.posted_at),
        matchedAt=iso(lead.created_at),
    )
