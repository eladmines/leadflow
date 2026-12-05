"""Lead discovery (F36): registered inside the tenant scope."""

from typing import Annotated

from fastapi import Query, Request

from app.deps import Db, Tenant, require_permission, tenant_router
from app.modules.discovery import schemas as s
from app.modules.discovery.service import DiscoveryService

tenant = tenant_router()
VIEW = [require_permission("discovery.view")]
MANAGE = [require_permission("discovery.manage")]


def _service(request: Request, db: Db) -> DiscoveryService:
    return DiscoveryService(db, request.app.state.settings)


@tenant.get("/discovery", response_model=s.DiscoveryOverviewResponse, dependencies=VIEW)
async def overview(ctx: Tenant, request: Request, db: Db):
    return await _service(request, db).overview(ctx)


@tenant.put("/discovery/settings", response_model=s.DiscoveryOverviewResponse, dependencies=MANAGE)
async def update_settings(body: s.UpdateDiscoverySettingsRequest, ctx: Tenant, request: Request, db: Db):
    return await _service(request, db).update_settings(ctx, body)


@tenant.get("/discovery/leads", response_model=s.DiscoveryLeadListResponse, dependencies=VIEW)
async def list_leads(ctx: Tenant, request: Request, db: Db, status: s.Status = "new"):
    return await _service(request, db).list_leads(ctx, status)


@tenant.patch("/discovery/leads/{lead_id}", response_model=s.DiscoveryLeadOut, dependencies=MANAGE)
async def set_status(lead_id: str, body: s.UpdateDiscoveryLeadRequest, ctx: Tenant, request: Request, db: Db):
    return await _service(request, db).set_status(ctx, lead_id, body.status)


@tenant.get("/discovery/outreach", response_model=s.OutreachListResponse, dependencies=VIEW)
async def outreach(
    ctx: Tenant,
    request: Request,
    db: Db,
    town: str | None = None,
    km: Annotated[int, Query(ge=0, le=20)] = 0,
    kind: s.InstitutionKind | None = None,
    q: Annotated[str, Query(max_length=80)] = "",
    offset: Annotated[int, Query(ge=0, le=100_000)] = 0,
):
    return await _service(request, db).outreach(ctx, town, km, kind, q, offset)


@tenant.put(
    "/discovery/outreach/{institution_id}", response_model=s.OutreachInstitutionOut, dependencies=MANAGE
)
async def mark_outreach(
    institution_id: str, body: s.UpdateOutreachRequest, ctx: Tenant, request: Request, db: Db
):
    return await _service(request, db).mark(ctx, institution_id, body)


@tenant.get("/discovery/groups", response_model=s.DiscoveryGroupListResponse, dependencies=VIEW)
async def groups(ctx: Tenant, request: Request, db: Db):
    return await _service(request, db).groups(ctx)


@tenant.put("/discovery/groups/{group_id}", response_model=s.DiscoveryGroupOut, dependencies=MANAGE)
async def mark_group(
    group_id: str, body: s.UpdateDiscoveryGroupRequest, ctx: Tenant, request: Request, db: Db
):
    return await _service(request, db).mark_group(ctx, group_id, body)
