"""D-258: educational institutions by town, and each business's own marks."""

from app.db import models
from app.modules.discovery.service import set_enabled
from scripts.institution_contacts import save as save_contacts
from scripts.institutions import save, within
from tests.conftest import add_member, business_url, make_settings, new_user, owner_with_business, req


def record(number: int, **values) -> dict:
    return {
        "SEMEL_MOSAD": number,
        "SHEM_MOSAD": f"גן {number}",
        "ISV_SHEM_ISHUV": "יקנעם עילית",
        "TEUR_STATUS": "פעיל",
        "TEUR_TAT_SUG_MISGERET": "גן ילדים",
        "TEUR_SHLAV_HINUH": "גן ילדים בלבד",
        **values,
    }


async def test_only_daycares_kindergartens_and_schools_are_loaded(db):
    records = [
        record(1),
        record(2, TEUR_TAT_SUG_MISGERET="בית ספר", TEUR_SHLAV_HINUH="יסודי בלבד"),
        record(3, TEUR_TAT_SUG_MISGERET='מתי"א'),
    ]
    assert await save(db, records) == 2
    assert await save(db, records) == 2  # again: updates, no duplicates
    assert (await db.get(models.EduInstitution, "2")).kind == "elementary"


async def test_a_mark_belongs_to_its_business_only(client, db):
    await save(db, [record(1)])
    a = await owner_with_business(client, "out-a")
    b = await owner_with_business(client, "out-b")
    url = business_url(a["business"]["id"], "/discovery/outreach")

    res = await req(client, "PUT", f"{url}/1", a["token"], {"contacted": True, "note": " דיברנו "})
    assert res.status_code == 200, res.text
    first = res.json()["contactedAt"]
    res = await req(client, "PUT", f"{url}/1", a["token"], {"contacted": True, "note": "שוב"})
    assert res.json()["contactedAt"] == first

    mine = (await req(client, "GET", url, a["token"])).json()
    assert mine["town"] == "יקנעם עילית"
    assert mine["institutions"][0]["note"] == "שוב"
    theirs = (
        await req(client, "GET", business_url(b["business"]["id"], "/discovery/outreach"), b["token"])
    ).json()
    assert (theirs["institutions"][0]["note"], theirs["institutions"][0]["contactedAt"]) == ("", None)

    missing = await req(client, "PUT", f"{url}/999", a["token"], {"contacted": True, "note": ""})
    assert missing.status_code == 404


async def test_employees_and_turned_off_businesses_are_refused(client, db):
    owner = await owner_with_business(client, "out-c")
    token, user_id = await new_user(client, "out-emp")
    await add_member(db, owner["business"]["id"], user_id, "EMPLOYEE")
    url = business_url(owner["business"]["id"], "/discovery/outreach")
    assert (await req(client, "GET", url, token)).status_code == 403

    await set_enabled(db, make_settings(), owner["business"]["id"], False)
    assert (await req(client, "GET", url, owner["token"])).status_code == 403


async def test_a_radius_adds_nearby_towns_nearest_first(client, db):
    records = [
        record(1, X=200000, Y=700000),
        record(2, ISV_SHEM_ISHUV="קרובה", X=203000, Y=700000),
        record(3, ISV_SHEM_ISHUV="רחוקה", X=212000, Y=700000),
    ]
    await save(db, records)
    assert [r["SEMEL_MOSAD"] for r in within(records, "יקנעם עילית", 5)] == [1, 2]
    owner = await owner_with_business(client, "out-km")
    url = business_url(owner["business"]["id"], "/discovery/outreach?town=יקנעם עילית")

    async def found(km: int) -> list:
        body = (await req(client, "GET", f"{url}&km={km}", owner["token"])).json()
        return [(i["id"], i["distanceKm"]) for i in body["institutions"]]

    assert await found(0) == [("1", 0.0)]
    assert await found(5) == [("1", 0.0), ("2", 3.0)]
    assert await found(20) == [("1", 0.0), ("2", 3.0), ("3", 12.0)]
    assert await found(3) == [("1", 0.0), ("2", 3.0)]


async def test_pages_and_filters_on_the_server(client, db):
    await save(db, [record(n) for n in range(100, 160)])
    owner = await owner_with_business(client, "out-page")
    url = business_url(owner["business"]["id"], "/discovery/outreach")

    async def page(query: str) -> tuple[int, int]:
        body = (await req(client, "GET", f"{url}?{query}", owner["token"])).json()
        return body["total"], len(body["institutions"])

    assert await page("offset=0") == (60, 50)
    assert await page("offset=50") == (60, 10)
    assert await page("q=גן 15") == (10, 10)
    assert await page("q=%25") == (0, 0)  # a wildcard is searched for, not obeyed
    assert await page("kind=daycare") == (0, 0)


async def test_those_with_contact_details_come_first(client, db):
    await save(db, [record(1), record(2)])
    await save_contacts(db, [{"id": "2", "phone": "04-9000000", "source": "https://example.com"}])
    owner = await owner_with_business(client, "out-contacts")
    url = business_url(owner["business"]["id"], "/discovery/outreach")
    body = (await req(client, "GET", url, owner["token"])).json()
    assert [(i["id"], i["phone"]) for i in body["institutions"]] == [("2", "04-9000000"), ("1", None)]
