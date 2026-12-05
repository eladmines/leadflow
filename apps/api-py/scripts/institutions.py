"""Loads the educational institutions of chosen towns from data.gov.il (D-258).

    uv run python scripts/institutions.py "יקנעם עילית"      # exact town names, as the ministry writes them
    uv run python scripts/institutions.py "יקנעם עילית" --km 20   # and everything that close to it

The database is `DATABASE_URL`. Running it again updates what is there and adds what is new.
Only the number, name, town, kind and grid location are read.
"""

import argparse
import asyncio
import json
import os
import sys
from math import hypot
from statistics import median
from typing import Any

sys.path.insert(0, os.getcwd())

import httpx  # noqa: E402
from sqlalchemy.dialects.postgresql import insert  # noqa: E402
from sqlalchemy.ext.asyncio import AsyncSession  # noqa: E402

from app.config import get_settings  # noqa: E402
from app.db.models import EduInstitution  # noqa: E402
from app.db.session import make_engine, make_sessionmaker  # noqa: E402

ENDPOINT = "https://data.gov.il/api/3/action/datastore_search"
RESOURCE = "2055063b-93e8-4d6a-b2c5-c253d18c0cf6"  # mosdot_edu
SECONDARY = ("עליונה בלבד", 'חט"ב בלבד', 'חט"ב + עליונה')


def kind_of(record: dict[str, Any]) -> str | None:
    """None for what is not a daycare, kindergarten or school (support centres, courses and so on)."""
    frame, stage = record.get("TEUR_TAT_SUG_MISGERET"), record.get("TEUR_SHLAV_HINUH")
    if frame == "מעון יום":
        return "daycare"
    if frame in ("גן ילדים", "אשכול גנים"):
        return "kindergarten"
    if frame in ("ישיבה תיכונית", "אולפנה"):
        return "secondary"
    if frame != "בית ספר":
        return None
    if stage == "יסודי בלבד":
        return "elementary"
    return "secondary" if stage in SECONDARY else "school"


def location(record: dict[str, Any]) -> tuple[int, int] | None:
    """Israeli grid metres; None when the ministry has none."""
    try:
        x, y = round(float(record["X"])), round(float(record["Y"]))
    except (KeyError, TypeError, ValueError):
        return None
    return (x, y) if x > 0 and y > 0 else None


def within(records: list[dict[str, Any]], town: str, km: float) -> list[dict[str, Any]]:
    """The records no further than `km` from the middle of `town`."""
    own = [at for r in records if r.get("ISV_SHEM_ISHUV") == town and (at := location(r))]
    if not own:
        return []
    cx, cy = median(x for x, _ in own), median(y for _, y in own)
    limit = km * 1000
    return [r for r in records if (at := location(r)) and hypot(at[0] - cx, at[1] - cy) <= limit]


async def save(db: AsyncSession, records: list[dict[str, Any]]) -> int:
    saved = 0
    for record in records:
        kind = kind_of(record)
        if kind is None or record.get("TEUR_STATUS") != "פעיל":
            continue
        values = {
            "name": str(record["SHEM_MOSAD"]).strip()[:200],
            "town": str(record["ISV_SHEM_ISHUV"]).strip()[:80],
            "kind": kind,
        }
        values["x"], values["y"] = location(record) or (None, None)
        statement = insert(EduInstitution).values(id=str(record["SEMEL_MOSAD"]), **values)
        await db.execute(statement.on_conflict_do_update(index_elements=["id"], set_=values))
        saved += 1
    await db.commit()
    return saved


async def fetch(town: str | None) -> list[dict[str, Any]]:
    """One town's records, or all of them."""
    params: dict[str, Any] = {"resource_id": RESOURCE, "limit": 10000}
    if town:
        params["filters"] = json.dumps({"ISV_SHEM_ISHUV": town})
    records: list[dict[str, Any]] = []
    async with httpx.AsyncClient(timeout=60, headers={"User-Agent": "api-client"}) as client:
        while True:
            res = await client.get(ENDPOINT, params={**params, "offset": len(records)})
            res.raise_for_status()
            result = res.json()["result"]
            records += result["records"]
            if not result["records"] or len(records) >= result["total"]:
                return records


async def run(towns: list[str], km: float | None) -> int:
    engine = make_engine(get_settings().DATABASE_URL)
    try:
        async with make_sessionmaker(engine)() as db:
            everything = await fetch(None) if km else []
            for town in towns:
                records = within(everything, town, km) if km else await fetch(town)
                print(f"{town}: {len(records)} in the dataset, saved {await save(db, records)}")
    finally:
        await engine.dispose()
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawTextHelpFormatter)
    parser.add_argument("towns", nargs="+")
    parser.add_argument("--km", type=float, help="also load what is this close to each town")
    args = parser.parse_args()
    return asyncio.run(run(args.towns, args.km))


if __name__ == "__main__":
    sys.exit(main())
