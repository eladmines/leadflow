"""Copy the collected discovery sources and posts from one database to another (F36).

    uv run python scripts/discovery_data.py reclassify      # after the keyword rules changed
    uv run python scripts/discovery_data.py reclassify --ai # the model reads what only the rules read
    uv run python scripts/discovery_data.py export ~/Downloads/discovery.json
    DATABASE_URL='postgresql://…' uv run python scripts/discovery_data.py import <file>

The database is `DATABASE_URL`. Importing twice adds nothing. Matching is quiet: no notifications.
The file holds people's posts: keep it out of the repository and delete it afterwards.
"""

import argparse
import asyncio
import json
import os
import sys
import uuid
from datetime import datetime
from pathlib import Path
from typing import Any

sys.path.insert(0, os.getcwd())

from sqlalchemy import DateTime, Uuid, select  # noqa: E402
from sqlalchemy.dialects.postgresql import insert  # noqa: E402
from sqlalchemy.ext.asyncio import AsyncSession  # noqa: E402

from app.config import Settings, get_settings  # noqa: E402
from app.db.models import (  # noqa: E402
    Business,
    BusinessStatus,
    DiscoveryPost,
    DiscoverySource,
    DiscoveryWatch,
)
from app.db.session import make_engine, make_sessionmaker  # noqa: E402
from app.integrations.llm import create_discovery_llm  # noqa: E402
from app.modules.discovery.pipeline import (  # noqa: E402
    backfill,
    default_watch,
    reclassify,
    reclassify_with_model,
)

TABLES = (("sources", DiscoverySource), ("posts", DiscoveryPost))  # in this order: posts need sources


def _plain(value: Any) -> Any:
    if isinstance(value, datetime):
        return value.isoformat()
    return str(value) if isinstance(value, uuid.UUID) else value


def _typed(model: type, row: dict[str, Any]) -> dict[str, Any]:
    out = dict(row)
    for column in model.__table__.columns:
        value = out.get(column.name)
        if value is not None and isinstance(column.type, DateTime):
            out[column.name] = datetime.fromisoformat(value)
        elif value is not None and isinstance(column.type, Uuid):
            out[column.name] = uuid.UUID(value)
    return out


async def export_data(db: AsyncSession) -> dict[str, list[dict[str, Any]]]:
    """Only sources that have posts."""
    with_posts = select(DiscoveryPost.source_id)
    data = {}
    for name, model in TABLES:
        query = select(model.__table__)
        if model is DiscoverySource:
            query = query.where(DiscoverySource.id.in_(with_posts))
        rows = (await db.execute(query)).mappings()
        data[name] = [{k: _plain(v) for k, v in row.items() if k != "lease_until"} for row in rows]
    return data


async def import_data(db: AsyncSession, settings: Settings, data: dict[str, Any]) -> tuple[int, int]:
    """(new sources, new posts). Matches every business that has discovery on."""
    added = []
    for name, model in TABLES:
        new = 0
        for row in data[name]:
            statement = insert(model).values(**_typed(model, row)).on_conflict_do_nothing()
            new += (await db.execute(statement.returning(model.id))).first() is not None
        added.append(new)
    await match_all(db, settings)
    return added[0], added[1]


async def match_all(db: AsyncSession, settings: Settings) -> None:
    """Recent posts for every business that has discovery on, without notifications."""
    rows = await db.execute(
        select(Business, DiscoveryWatch)
        .outerjoin(DiscoveryWatch, DiscoveryWatch.business_id == Business.id)
        .where(Business.status != BusinessStatus.SUSPENDED)
    )
    for business, watch in rows.all():
        watch = watch or default_watch(business)
        if watch.enabled:
            await backfill(db, settings, watch)
    await db.commit()


async def run(command: str, path: Path | None, ai: bool = False) -> None:
    settings = get_settings()
    engine = make_engine(settings.DATABASE_URL)
    try:
        async with make_sessionmaker(engine)() as db:
            if command == "reclassify" and ai:
                if not settings.DISCOVERY_AI:
                    raise SystemExit("Set DISCOVERY_AI=true first")
                llm = create_discovery_llm(settings)
                try:
                    read, failed = await reclassify_with_model(db, settings, llm)
                finally:
                    await llm.close()
                await match_all(db, settings)
                print(f"The model read {read} posts, {failed} failed")
            elif command == "reclassify":
                changed = await reclassify(db)
                await match_all(db, settings)
                print(f"Reclassified {changed} posts")
            elif command == "export":
                data = await export_data(db)
                path.touch(mode=0o600)
                path.write_text(json.dumps(data, ensure_ascii=False), "utf-8")
                print(f"Exported {len(data['sources'])} sources, {len(data['posts'])} posts to {path}")
            else:
                sources, posts = await import_data(db, settings, json.loads(path.read_text("utf-8")))
                print(f"Added {sources} sources, {posts} posts")
    finally:
        await engine.dispose()


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawTextHelpFormatter)
    parser.add_argument("command", choices=("export", "import", "reclassify"))
    parser.add_argument("file", type=Path, nargs="?")
    parser.add_argument("--ai", action="store_true", help="reclassify with the model (DISCOVERY_AI)")
    args = parser.parse_args()
    if args.command != "reclassify" and args.file is None:
        parser.error("export and import need a file")
    asyncio.run(run(args.command, args.file.expanduser() if args.file else None, args.ai))


if __name__ == "__main__":
    main()
