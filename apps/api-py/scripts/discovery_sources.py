"""Operator tool for lead discovery sources (F36). Sources are shared by all businesses.

uv run python scripts/discovery_sources.py list
uv run python scripts/discovery_sources.py add rss "Name" --url https://… --authorized "why we may"
uv run python scripts/discovery_sources.py add facebook_groups "Name" \\
    --url https://www.facebook.com/groups/… --authorized "why we may"   # needs APIFY_TOKEN
uv run python scripts/discovery_sources.py add demo "Demo" --authorized "made-up data"
uv run python scripts/discovery_sources.py add html "Name" --url https://… --item ".post" \\
    --text ".body" --authorized "why we may"
uv run python scripts/discovery_sources.py enable|disable <source id>
uv run python scripts/discovery_sources.py businesses
uv run python scripts/discovery_sources.py activate|deactivate <business id>   # on for everyone unless deactivated
"""

import argparse
import asyncio
import os
import sys
import uuid

sys.path.insert(0, os.getcwd())

from sqlalchemy import select  # noqa: E402

from app.config import get_settings  # noqa: E402
from app.db.models import Business, DiscoverySource, DiscoveryWatch  # noqa: E402
from app.db.session import make_engine, make_sessionmaker  # noqa: E402
from app.integrations.discovery import SourceError, create_adapters  # noqa: E402
from app.modules.discovery.service import set_enabled  # noqa: E402


async def run(args: argparse.Namespace) -> int:
    settings = get_settings()
    engine = make_engine(settings.DATABASE_URL)
    try:
        async with make_sessionmaker(engine)() as db:
            if args.command == "list":
                for s in (await db.execute(select(DiscoverySource).order_by(DiscoverySource.name))).scalars():
                    state = "on " if s.enabled else "off"
                    print(
                        f"{s.id}  {state}  {s.adapter:<6} every {s.interval_s}s  "
                        f"error={s.last_error or '-'}  {s.name}"
                    )
            elif args.command == "businesses":
                query = (
                    select(Business.id, Business.name, DiscoveryWatch.enabled)
                    .outerjoin(DiscoveryWatch, DiscoveryWatch.business_id == Business.id)
                    .order_by(Business.name)
                )
                for business_id, name, enabled in await db.execute(query):
                    print(f"{business_id}  {'off' if enabled is False else 'on '}  {name}")
            elif args.command in ("activate", "deactivate"):
                on = args.command == "activate"
                if not await set_enabled(db, settings, uuid.UUID(args.id), on):
                    print("No such business")
                    return 1
                print("Done")
            elif args.command == "add":
                adapters = create_adapters(settings)
                options = {k: getattr(args, k) for k in ("url", "item", "text", "link", "date")}
                config = {k: v for k, v in options.items() if v}
                if args.adapter not in adapters:
                    print(f"Unknown adapter. Available: {', '.join(adapters)}")
                    return 1
                try:
                    adapters[args.adapter].validate(config)
                except SourceError as err:
                    print(f"Can't add this source: {err.kind}")
                    return 1
                floor = max(args.min_interval, settings.DISCOVERY_MIN_INTERVAL_S)
                if args.adapter == "facebook_groups":
                    floor = max(floor, settings.APIFY_MIN_INTERVAL_S)  # each run costs money
                source = DiscoverySource(
                    id=uuid.uuid4(),
                    adapter=args.adapter,
                    name=args.name[:120],
                    config=config,
                    authorization_note=args.authorized[:500],
                    interval_s=floor,
                    min_interval_s=floor,
                    max_interval_s=max(args.max_interval, floor),
                )
                db.add(source)
                await db.commit()
                print(f"Added {source.id}")
            else:
                source = await db.get(DiscoverySource, uuid.UUID(args.id))
                if source is None:
                    print("No such source")
                    return 1
                source.enabled = args.command == "enable"
                await db.commit()
    finally:
        await engine.dispose()
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawTextHelpFormatter)
    sub = parser.add_subparsers(dest="command", required=True)
    sub.add_parser("list")
    add = sub.add_parser("add")
    add.add_argument("adapter")
    add.add_argument("name")
    add.add_argument("--url")
    add.add_argument("--item", help="html: CSS selector of one post")
    add.add_argument("--text", help="html: selector of the text inside it (default: all of it)")
    add.add_argument("--link", help="html: selector of its link (default: the first)")
    add.add_argument("--date", help="html: selector of its date (default: time[datetime])")
    add.add_argument("--authorized", required=True, help="why automated reading is allowed")
    add.add_argument("--min-interval", type=int, default=300)
    add.add_argument("--max-interval", type=int, default=6 * 3600)
    sub.add_parser("businesses")
    for name in ("enable", "disable", "activate", "deactivate"):
        sub.add_parser(name).add_argument("id")
    return asyncio.run(run(parser.parse_args()))


if __name__ == "__main__":
    sys.exit(main())
