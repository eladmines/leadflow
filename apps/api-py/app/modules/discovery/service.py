"""F36: one business's discovery settings and matches. Every query filters by `ctx.business_id`."""

import uuid
from datetime import UTC, datetime, timedelta

from sqlalchemy import and_, case, func, null, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import Settings
from app.core.timeutil import iso, now_ms
from app.db.models import (
    Business,
    DiscoveryLead,
    DiscoveryPost,
    DiscoverySource,
    DiscoveryWatch,
    EduInstitution,
    GroupMark,
    OutreachMark,
)
from app.deps import TenantContext
from app.errors import AppError
from app.modules.discovery import schemas as s
from app.modules.discovery.pipeline import backfill, default_watch, match_kind

LIST_SIZE = 100
OUTREACH_PAGE = 50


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

    async def outreach(
        self, ctx: TenantContext, town: str | None, km: int, kind: str | None, q: str, offset: int
    ) -> s.OutreachListResponse:
        """Institutions of a town and, with `km`, around it (D-258). Without a town: one the
        business serves, else the one with the most contact details."""
        await self._active_watch(ctx)
        query = select(EduInstitution.town).distinct().order_by(EduInstitution.town)
        towns = list((await self.db.execute(query)).scalars())
        if town not in towns:
            served = (await self.db.get(Business, ctx.business_id)).service_areas or []
            # Otherwise where there is the most to act on: contact details, then the most institutions.
            busiest = (
                select(EduInstitution.town)
                .group_by(EduInstitution.town)
                .order_by(func.count(EduInstitution.phone).desc(), func.count().desc(), EduInstitution.town)
                .limit(1)
            )
            town = next((t for t in served if t in towns), None)
            town = town or (await self.db.execute(busiest)).scalar_one_or_none()
        where = EduInstitution.town == town
        distance = None
        centre = (
            await self.db.execute(
                select(
                    func.percentile_cont(0.5).within_group(EduInstitution.x),
                    func.percentile_cont(0.5).within_group(EduInstitution.y),
                ).where(EduInstitution.town == town)
            )
        ).one()
        if centre[0] is not None:
            dx, dy = EduInstitution.x - centre[0], EduInstitution.y - centre[1]
            distance = func.sqrt(dx * dx + dy * dy) / 1000
            if km:
                where = or_(where, distance <= km)
        if kind:
            where = and_(where, EduInstitution.kind == kind)
        if needle := q.strip().replace("\x00", ""):
            where = and_(where, EduInstitution.name.icontains(needle, autoescape=True))
        total = (
            await self.db.execute(select(func.count()).select_from(EduInstitution).where(where))
        ).scalar_one()
        rows = await self.db.execute(
            self._institutions(ctx)
            .add_columns((null() if distance is None else distance).label("km"))
            .where(where)
            .order_by(
                # Those with contact details first: they can be approached now.
                func.coalesce(EduInstitution.phone, EduInstitution.email, EduInstitution.website).is_(None),
                *([] if distance is None else [distance]),
                EduInstitution.name,
                EduInstitution.id,
            )
            .offset(offset)
            .limit(OUTREACH_PAGE)
        )
        return s.OutreachListResponse(
            towns=towns, town=town, institutions=[_institution_out(*row) for row in rows], total=total
        )

    async def mark(
        self, ctx: TenantContext, institution_id: str, body: s.UpdateOutreachRequest
    ) -> s.OutreachInstitutionOut:
        await self._active_watch(ctx)
        wanted = self._institutions(ctx).where(EduInstitution.id == institution_id[:12])
        row = (await self.db.execute(wanted)).first()
        if row is None:
            raise AppError("NOT_FOUND")
        mark = row[1] or OutreachMark(business_id=ctx.business_id, institution_id=row[0].id)
        self.db.add(mark)
        # The first time stays: editing the note later is not a new approach.
        mark.contacted_at = (mark.contacted_at or now_ms()) if body.contacted else None
        mark.note = body.note
        await self.db.flush()
        out = _institution_out(row[0], mark)
        await self.db.commit()
        return out

    async def groups(self, ctx: TenantContext) -> s.DiscoveryGroupListResponse:
        """Every known Facebook group (D-259): the joined ones not posted in for longest first, then by
        this week's requests."""
        await self._active_watch(ctx)
        return s.DiscoveryGroupListResponse(groups=await self._groups(ctx))

    async def mark_group(
        self, ctx: TenantContext, group_id: str, body: s.UpdateDiscoveryGroupRequest
    ) -> s.DiscoveryGroupOut:
        await self._active_watch(ctx)
        found = next((g for g in await self._groups(ctx) if g.id == group_id), None)
        if found is None:
            raise AppError("NOT_FOUND")
        key = (ctx.business_id, uuid.UUID(found.id))
        mark = await self.db.get(GroupMark, key) or GroupMark(business_id=key[0], source_id=key[1])
        self.db.add(mark)
        mark.joined, mark.note, mark.last_posted_at = body.joined, body.note, body.lastPostedAt
        await self.db.commit()
        posted = iso(body.lastPostedAt) if body.lastPostedAt else None
        return found.model_copy(update={"joined": body.joined, "note": body.note, "lastPostedAt": posted})

    async def _groups(self, ctx: TenantContext) -> list[s.DiscoveryGroupOut]:
        week_ago = datetime.now(UTC) - timedelta(days=7)
        requests = (
            select(func.count())
            .where(
                DiscoveryPost.source_id == DiscoverySource.id,
                DiscoveryPost.is_request.is_(True),
                DiscoveryPost.posted_at > week_ago,
            )
            .scalar_subquery()
        )
        # A group that is no longer collected is still a place to post in.
        rows = await self.db.execute(
            select(DiscoverySource, GroupMark, requests.label("requests"))
            .outerjoin(
                GroupMark,
                and_(GroupMark.source_id == DiscoverySource.id, GroupMark.business_id == ctx.business_id),
            )
            .where(DiscoverySource.adapter == "facebook_groups")
            .order_by(
                func.coalesce(GroupMark.joined, False).desc(),
                case((GroupMark.joined, GroupMark.last_posted_at)).asc().nulls_first(),
                requests.desc(),
                DiscoverySource.name,
                DiscoverySource.id,
            )
        )
        return [
            s.DiscoveryGroupOut(
                id=str(source.id),
                name=source.name,
                url=source.config["url"],
                recentRequests=count,
                joined=bool(mark and mark.joined),
                note=mark.note if mark else "",
                lastPostedAt=iso(mark.last_posted_at) if mark and mark.last_posted_at else None,
            )
            for source, mark, count in rows
        ]

    def _institutions(self, ctx: TenantContext):
        """Every institution with this business's mark, if it has one."""
        return select(EduInstitution, OutreachMark).outerjoin(
            OutreachMark,
            and_(
                OutreachMark.institution_id == EduInstitution.id,
                OutreachMark.business_id == ctx.business_id,
            ),
        )


def _institution_out(
    institution: EduInstitution, mark: OutreachMark | None, km: float | None = None
) -> s.OutreachInstitutionOut:
    return s.OutreachInstitutionOut(
        id=institution.id,
        name=institution.name,
        town=institution.town,
        kind=institution.kind,
        phone=institution.phone,
        email=institution.email,
        website=institution.website,
        contactSource=institution.contact_source,
        distanceKm=None if km is None else round(float(km), 1),
        contactedAt=iso(mark.contacted_at) if mark and mark.contacted_at else None,
        note=mark.note if mark else "",
    )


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
