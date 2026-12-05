"""D-256: an inbound lead gets a task due now; manual leads don't."""

from sqlalchemy import select

from app.db import models
from tests.conftest import business_url, owner_with_business, req
from tests.test_public_site import live_site, submit, valid


async def _tasks(db) -> list[models.Task]:
    rows = await db.execute(select(models.Task).execution_options(populate_existing=True))
    return list(rows.scalars().all())


async def test_a_website_lead_gets_a_task_for_the_owner_that_closes_on_a_stage_change(
    client, public, settings, db
):
    o = await live_site(client)
    await submit(public, settings, "salon", valid(settings, o["contact_id"]))
    [task] = await _tasks(db)
    assert task.auto_kind == "new_lead" and task.status == models.TaskStatus.OPEN
    assert task.title.startswith("לטפל בליד חדש: ") and task.due_at == task.created_at
    assert str(task.assignee_id) == o["user_id"] and task.remind is False

    stages = (
        (await db.execute(select(models.PipelineStage).order_by(models.PipelineStage.position)))
        .scalars()
        .all()
    )
    res = await req(
        client,
        "PATCH",
        business_url(o["id"], f"/leads/{task.lead_id}"),
        o["token"],
        {"stageId": str(stages[1].id)},
    )
    assert res.status_code == 200, res.text
    [task] = await _tasks(db)
    assert task.status == models.TaskStatus.DONE


async def test_no_task_when_switched_off(client, public, settings, db):
    o = await live_site(client)
    res = await req(
        client,
        "PUT",
        business_url(o["id"], "/automations/tasks"),
        o["token"],
        {"quoteFollowUp": True, "appointmentConfirm": True, "newLead": False},
    )
    assert res.status_code == 200, res.text
    await submit(public, settings, "salon", valid(settings, o["contact_id"]))
    assert await _tasks(db) == []


async def test_a_manual_lead_gets_no_task(client, db):
    o = await owner_with_business(client)
    res = await req(
        client,
        "POST",
        business_url(o["business"]["id"], "/leads"),
        o["token"],
        {"name": "דנה", "phone": "0501234567"},
    )
    assert res.status_code == 201, res.text
    assert await _tasks(db) == []
