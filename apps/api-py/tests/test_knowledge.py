"""Business knowledge for the coming AI (D-225): permissions, validation, tenancy, preview."""

import uuid
from datetime import UTC, datetime

from sqlalchemy import select

from app.db import models
from app.modules.knowledge.schemas import M
from tests.conftest import add_member, business_url, new_user, owner_with_business, req

FULL = {
    "description": "  מספרה משפחתית בתל אביב  ",
    "faq": [{"question": " יש חניה? ", "answer": "כן, בחינם מאחורי הבניין"}],
    "policies": "ביטול עד 24 שעות מראש",
}


def url(bid: str) -> str:
    return business_url(bid, "/knowledge")


async def _audits(db) -> list:
    rows = await db.execute(
        select(models.AuditLog.metadata_).where(models.AuditLog.action == "business.knowledge_updated")
    )
    return list(rows.scalars())


async def test_empty_by_default_and_owner_saves(client, db):
    o = await owner_with_business(client)
    bid = o["business"]["id"]
    res = await req(client, "GET", url(bid), o["token"])
    assert res.status_code == 200, res.text
    assert res.json()["knowledge"] == {"description": "", "faq": [], "policies": ""}

    res = await req(client, "PUT", url(bid), o["token"], FULL)
    assert res.status_code == 200, res.text
    saved = {
        "description": "מספרה משפחתית בתל אביב",
        "faq": [{"question": "יש חניה?", "answer": "כן, בחינם מאחורי הבניין"}],
        "policies": "ביטול עד 24 שעות מראש",
    }
    assert res.json()["knowledge"] == saved
    assert (await req(client, "GET", url(bid), o["token"])).json()["knowledge"] == saved

    # Audit: which parts changed and how many pairs, never the texts.
    audits = await _audits(db)
    assert audits == [{"fields": ["description", "faq", "policies"], "faqCount": 1}]
    # The same body again changes nothing and writes no audit.
    await req(client, "PUT", url(bid), o["token"], FULL)
    assert len(await _audits(db)) == 1
    await req(client, "PUT", url(bid), o["token"], {**FULL, "faq": []})
    assert (await _audits(db))[-1] == {"fields": ["faq"], "faqCount": 0}


async def test_members_read_only_owner_writes(client, db):
    o = await owner_with_business(client)
    bid = o["business"]["id"]
    await req(client, "PUT", url(bid), o["token"], FULL)
    for role in ("MANAGER", "EMPLOYEE"):
        token, uid = await new_user(client, role.lower())
        await add_member(db, bid, uid, role)
        res = await req(client, "GET", url(bid), token)
        assert res.status_code == 200
        assert res.json()["knowledge"]["policies"] == FULL["policies"]
        res = await req(client, "PUT", url(bid), token, {"description": "x"})
        assert res.status_code == 403, (role, res.status_code)
    assert (await req(client, "GET", url(bid), o["token"])).json()["knowledge"]["description"]


async def test_other_business_gets_404_and_nothing_changes(client):
    a = await owner_with_business(client, "a")
    b = await owner_with_business(client, "b")
    aid = a["business"]["id"]
    assert (await req(client, "GET", url(aid), b["token"])).status_code == 404
    assert (await req(client, "PUT", url(aid), b["token"], FULL)).status_code == 404
    assert (await req(client, "GET", url(aid), a["token"])).json()["knowledge"]["faq"] == []
    assert (await req(client, "GET", url(str(uuid.uuid4())), a["token"])).status_code == 404
    assert (await req(client, "GET", url(aid))).status_code == 401


async def test_validation_matches_shared_messages(client):
    o = await owner_with_business(client)
    bid = o["business"]["id"]

    async def fields(body) -> dict:
        res = await req(client, "PUT", url(bid), o["token"], body)
        assert res.status_code == 400, res.text
        assert res.json()["error"]["code"] == "VALIDATION_ERROR"
        return res.json()["error"]["fields"]

    assert await fields({"description": "א" * 1001}) == {"description": M["descriptionTooLong"]}
    assert await fields({"policies": "א" * 3001}) == {"policies": M["policiesTooLong"]}
    assert await fields({"policies": 5}) == {"policies": M["textInvalid"]}
    assert await fields({"description": "a\u0000b"}) == {"description": M["invalidCharacters"]}
    pair = {"question": "ש", "answer": "ת"}
    assert await fields({"faq": [pair] * 51}) == {"faq": M["faqTooMany"]}
    assert await fields({"faq": "x"}) == {"faq": M["faqInvalid"]}
    assert await fields({"faq": ["x"]}) == {"faq.0": M["faqInvalid"]}
    assert await fields(
        {"faq": [{"question": "  ", "answer": "ת"}, {"question": "ש" * 201, "answer": "ת" * 1001}, {}]}
    ) == {
        "faq.0.question": M["questionRequired"],
        "faq.1.question": M["questionTooLong"],
        "faq.1.answer": M["answerTooLong"],
        "faq.2.question": M["questionRequired"],
        "faq.2.answer": M["answerRequired"],
    }
    # The limits themselves pass (an emoji counts as two, as in JavaScript).
    ok = {"description": "א" * 1000, "faq": [pair] * 50, "policies": "😀" * 1500}
    assert (await req(client, "PUT", url(bid), o["token"], ok)).status_code == 200
    assert (await req(client, "PUT", url(bid), o["token"], {"policies": "😀" * 1501})).status_code == 400


async def test_context_preview_from_existing_data(client, db):
    o = await owner_with_business(client)
    bid = o["business"]["id"]
    hours = {
        d: {"open": d != "sat", "from": "09:00", "to": "18:00"}
        for d in ("sun", "mon", "tue", "wed", "thu", "fri", "sat")
    }
    res = await req(
        client,
        "PATCH",
        business_url(bid),
        o["token"],
        {
            "phone": "0501234567",
            "address": "דיזנגוף 1, תל אביב",
            "serviceAreas": ["תל אביב", "רמת גן"],
            "openingHours": hours,
        },
    )
    assert res.status_code == 200, res.text
    now = datetime.now(UTC)
    other = await owner_with_business(client, "other")
    for business_id, name, active in (
        (bid, "תספורת", True),
        (bid, "צבע", True),
        (bid, "ישן", False),
        (other["business"]["id"], "של עסק אחר", True),
    ):
        db.add(
            models.Service(
                id=uuid.uuid4(),
                business_id=uuid.UUID(business_id),
                name=name,
                duration_min=45,
                price=120 if name == "צבע" else None,
                active=active,
                created_at=now,
                updated_at=now,
            )
        )
    await db.commit()

    ctx = (await req(client, "GET", url(bid), o["token"])).json()["context"]
    assert ctx["name"] == o["business"]["name"]
    assert ctx["phone"] == res.json()["business"]["phone"]
    assert ctx["address"] == "דיזנגוף 1, תל אביב"
    assert ctx["serviceAreas"] == ["תל אביב", "רמת גן"]
    assert ctx["openingHours"]["sat"]["open"] is False
    assert ctx["openingHours"]["sun"] == {"open": True, "from": "09:00", "to": "18:00"}
    # Active services of this business only.
    assert ctx["services"] == [
        {"name": "צבע", "durationMin": 45, "price": 120},
        {"name": "תספורת", "durationMin": 45, "price": None},
    ]
    # The PUT answers with the same context.
    put = await req(client, "PUT", url(bid), o["token"], FULL)
    assert put.json()["context"] == ctx
