"""Writes institutions' public contact details into the database (D-258).

    uv run python scripts/institution_contacts.py scripts/data/yokneam_contacts.json

The file is a list of {id, source, phone?, email?, website?}. Only the institution's own details,
never a person's mobile number. The database is `DATABASE_URL`; running it again changes nothing.
"""

import asyncio
import json
import os
import sys
from pathlib import Path
from typing import Any

sys.path.insert(0, os.getcwd())

from sqlalchemy import update  # noqa: E402
from sqlalchemy.ext.asyncio import AsyncSession  # noqa: E402

from app.config import get_settings  # noqa: E402
from app.db.models import EduInstitution  # noqa: E402
from app.db.session import make_engine, make_sessionmaker  # noqa: E402


async def save(db: AsyncSession, rows: list[dict[str, Any]]) -> int:
    saved = 0
    for row in rows:
        values = {
            "phone": row.get("phone"),
            "email": row.get("email"),
            "website": row.get("website"),
            "contact_source": row["source"],
        }
        statement = update(EduInstitution).where(EduInstitution.id == row["id"]).values(values)
        saved += (await db.execute(statement)).rowcount
    await db.commit()
    return saved


async def run(path: Path) -> int:
    rows = json.loads(path.read_text("utf-8"))
    engine = make_engine(get_settings().DATABASE_URL)
    try:
        async with make_sessionmaker(engine)() as db:
            print(f"Saved the details of {await save(db, rows)} of {len(rows)} institutions")
    finally:
        await engine.dispose()
    return 0


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    sys.exit(asyncio.run(run(Path(sys.argv[1]))))
