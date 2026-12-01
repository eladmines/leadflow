"""AI settings and suggested replies (F16 slice 1): registered inside the tenant scope."""

from fastapi import Request

from app.core.ratelimit import RateLimiter
from app.deps import Db, Tenant, require_permission, tenant_router
from app.modules.ai import schemas as s
from app.modules.ai.service import ASK_RATE_LIMIT_MAX, RATE_LIMIT_MAX, RATE_LIMIT_WINDOW_S, AiService

tenant = tenant_router()


def _service(request: Request, db: Db) -> AiService:
    st = request.app.state
    return AiService(db, st.settings, st.llm)


@tenant.get("/ai", response_model=s.AiOverviewResponse, dependencies=[require_permission("business.view")])
async def overview(ctx: Tenant, request: Request, db: Db):
    return await _service(request, db).overview(ctx)


@tenant.put(
    "/ai/settings", response_model=s.AiSettingsResponse, dependencies=[require_permission("business.update")]
)
async def update_settings(body: s.UpdateAiSettingsRequest, ctx: Tenant, request: Request, db: Db):
    return await _service(request, db).update_settings(ctx, body)


@tenant.post(
    "/leads/{lead_id}/ai/suggest-reply",
    response_model=s.SuggestReplyResponse,
    dependencies=[require_permission("ai.suggest")],
)
async def suggest_reply(lead_id: str, ctx: Tenant, request: Request, db: Db):
    # Per user, after the permission check and before anything else (F16 check order, step 1).
    limiter: RateLimiter = request.app.state.rate_limiter
    limiter.hit("ai.suggest-reply", f"user:{ctx.user_id}", RATE_LIMIT_MAX, RATE_LIMIT_WINDOW_S)
    return await _service(request, db).suggest_reply(ctx, lead_id)


@tenant.post("/ai/ask", response_model=s.AiAskResponse, dependencies=[require_permission("ai.ask")])
async def ask(body: s.AiAskRequest, ctx: Tenant, request: Request, db: Db):
    # Per user, after the permission and the body (F16 slice 2 check order, step 1).
    limiter: RateLimiter = request.app.state.rate_limiter
    limiter.hit("ai.ask", f"user:{ctx.user_id}", ASK_RATE_LIMIT_MAX, RATE_LIMIT_WINDOW_S)
    return await _service(request, db).ask(ctx, body)
