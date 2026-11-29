"""Business knowledge for the coming AI (D-225): registered inside the tenant scope."""

from app.deps import Db, Tenant, require_permission, tenant_router
from app.modules.knowledge import schemas as s
from app.modules.knowledge.service import KnowledgeService

tenant = tenant_router()


@tenant.get(
    "/knowledge", response_model=s.KnowledgeResponse, dependencies=[require_permission("business.view")]
)
async def get_knowledge(ctx: Tenant, db: Db):
    return await KnowledgeService(db).get(ctx)


@tenant.put(
    "/knowledge", response_model=s.KnowledgeResponse, dependencies=[require_permission("business.update")]
)
async def put_knowledge(body: s.BusinessKnowledge, ctx: Tenant, db: Db):
    return await KnowledgeService(db).replace(ctx, body)
