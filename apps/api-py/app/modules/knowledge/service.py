"""Business knowledge (D-225): read and replace `businesses.knowledge`, plus the read-only context.

Every query is keyed by `ctx.business_id`.
"""

from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.timeutil import now_ms
from app.db.models import Business, Service
from app.deps import TenantContext
from app.modules.audit import record_audit_safe
from app.modules.knowledge.schemas import BusinessKnowledge
from app.shared.business import OpeningHours


def _stored(raw: Any) -> dict[str, Any]:
    """The stored knowledge as the API shape; anything unreadable reads as empty."""
    try:
        return BusinessKnowledge.model_validate(raw or {}).model_dump()
    except Exception:
        return BusinessKnowledge().model_dump()


class KnowledgeService:
    def __init__(self, db: AsyncSession) -> None:
        self.db = db

    async def _business(self, ctx: TenantContext) -> Business:
        return (await self.db.execute(select(Business).where(Business.id == ctx.business_id))).scalar_one()

    async def _context(self, business: Business, ctx: TenantContext) -> dict[str, Any]:
        rows = await self.db.execute(
            select(Service.name, Service.duration_min, Service.price)
            .where(Service.business_id == ctx.business_id, Service.active.is_(True))
            .order_by(Service.name.asc())
        )
        try:
            hours = OpeningHours.model_validate(business.opening_hours).model_dump(by_alias=True)
        except Exception:
            hours = None
        return {
            "name": business.name,
            "phone": business.phone,
            "address": business.address,
            "serviceAreas": list(business.service_areas or []),
            "openingHours": hours,
            "services": [{"name": n, "durationMin": d, "price": p} for n, d, p in rows],
        }

    async def get(self, ctx: TenantContext) -> dict[str, Any]:
        business = await self._business(ctx)
        return {"knowledge": _stored(business.knowledge), "context": await self._context(business, ctx)}

    async def replace(self, ctx: TenantContext, data: BusinessKnowledge) -> dict[str, Any]:
        business = await self._business(ctx)
        before = _stored(business.knowledge)
        after = data.model_dump()
        changed = [k for k in ("description", "faq", "policies") if before[k] != after[k]]
        if changed:
            business.knowledge = after
            business.updated_at = now_ms()
            await self.db.commit()
            # Which parts changed and how many pairs; never the texts.
            await record_audit_safe(
                self.db,
                "business.knowledge_updated",
                business_id=ctx.business_id,
                actor_user_id=ctx.user_id,
                entity_type="business",
                entity_id=ctx.business_id,
                metadata={"fields": changed, "faqCount": len(after["faq"])},
            )
        return {"knowledge": after, "context": await self._context(business, ctx)}
