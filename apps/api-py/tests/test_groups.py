"""D-259: the Facebook groups a business may post in, with its own marks."""

import uuid
from datetime import UTC, datetime

from app.db import models
from tests.conftest import business_url, owner_with_business, req


async def group(db, name: str, **values) -> str:
    source = models.DiscoverySource(
        id=uuid.uuid4(),
        adapter="facebook_groups",
        name=name,
        config={"url": f"https://www.facebook.com/groups/{name}"},
        authorization_note="test",
        interval_s=3600,
        min_interval_s=3600,
        max_interval_s=3600,
        **values,
    )
    db.add(source)
    await db.commit()
    return str(source.id)


async def test_groups_count_recent_requests_and_marks_stay_with_their_business(client, db):
    busy, quiet = await group(db, "busy"), await group(db, "quiet", enabled=False)
    db.add(
        models.DiscoveryPost(
            source_id=uuid.UUID(busy),
            external_id="1",
            content_hash="a" * 64,
            url="https://www.facebook.com/groups/busy/posts/1",
            text="מחפשים צלם",
            posted_at=datetime.now(UTC),
            is_request=True,
        )
    )
    await db.commit()
    a = await owner_with_business(client, "grp-a")
    b = await owner_with_business(client, "grp-b")
    url = business_url(a["business"]["id"], "/discovery/groups")

    res = await req(client, "PUT", f"{url}/{quiet}", a["token"], {"joined": True, "note": "ימי חמישי"})
    assert res.status_code == 200, res.text

    mine = (await req(client, "GET", url, a["token"])).json()["groups"]
    assert [(g["name"], g["recentRequests"], g["joined"]) for g in mine] == [
        ("quiet", 0, True),
        ("busy", 1, False),
    ]
    other = business_url(b["business"]["id"], "/discovery/groups")
    theirs = (await req(client, "GET", other, b["token"])).json()["groups"]
    assert [(g["joined"], g["note"]) for g in theirs] == [(False, ""), (False, "")]
    posted = {"joined": True, "note": "", "lastPostedAt": datetime.now(UTC).isoformat()}
    res = await req(client, "PUT", f"{url}/{busy}", a["token"], posted)
    assert res.json()["lastPostedAt"]
    # Joined and not posted in yet comes before the one just posted in.
    after = (await req(client, "GET", url, a["token"])).json()["groups"]
    assert [g["name"] for g in after] == ["quiet", "busy"]
    missing = await req(client, "PUT", f"{url}/{uuid.uuid4()}", a["token"], {"joined": True, "note": ""})
    assert missing.status_code == 404
