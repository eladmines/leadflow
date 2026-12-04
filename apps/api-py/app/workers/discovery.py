"""The lead discovery worker (F36): its own process, on a VPS or a local machine.

    uv run python -m app.workers.discovery [--role all|scheduler|collector|classifier]

It needs DATABASE_URL and, with `MESSAGE_BUS=rabbitmq`, RABBITMQ_URL. Without a broker only
`--role all` works: the scheduler runs the work itself, one item at a time. With a broker, run as
many collectors and classifiers as needed; leases keep them from taking the same work.
"""

import argparse
import asyncio
import contextlib
import logging
import signal
import time
import uuid
from typing import Any

from app.config import Settings, get_settings
from app.core.log_privacy import install_log_privacy
from app.db.session import make_engine, make_sessionmaker
from app.integrations.discovery import create_adapters
from app.integrations.llm import create_discovery_llm
from app.integrations.queue import ACK, DEAD, MessageBus, Outcome, RabbitMessageBus
from app.modules.discovery import pipeline
from app.modules.discovery.pipeline import Deps

log = logging.getLogger("simplecatch")

COLLECT = "discovery.collect"
CLASSIFY = "discovery.classify"
STREAMS = (COLLECT, CLASSIFY)
ROLES = ("all", "scheduler", "collector", "classifier")
PURGE_EVERY_S = 3600


def _id(body: dict[str, Any], key: str) -> uuid.UUID | None:
    try:
        return uuid.UUID(str(body.get(key)))
    except ValueError:
        return None


async def handle_collect(deps: Deps, bus: MessageBus, body: dict[str, Any]) -> Outcome:
    source_id = _id(body, "sourceId")
    if source_id is None:
        return DEAD
    async with deps.sessionmaker() as db:
        new = await pipeline.collect(db, deps.settings, deps.adapters, source_id)
    for post_id in new:
        await bus.publish({"postId": str(post_id)}, CLASSIFY)
    return ACK


async def handle_classify(deps: Deps, body: dict[str, Any]) -> Outcome:
    post_id = _id(body, "postId")
    if post_id is None:
        return DEAD
    async with deps.sessionmaker() as db:
        await pipeline.classify(db, deps.settings, deps.llm, post_id)
    return ACK


async def tick(deps: Deps, bus: MessageBus | None) -> None:
    """One scheduler round: publish the due work, or without a broker do it here."""
    async with deps.sessionmaker() as db:
        sources = await pipeline.claim_due_sources(db, deps.settings)
    for source_id in sources:
        if bus is not None:
            await bus.publish({"sourceId": str(source_id)}, COLLECT)
            continue
        async with deps.sessionmaker() as db:
            new = await pipeline.collect(db, deps.settings, deps.adapters, source_id)
        for post_id in new:
            await handle_classify(deps, {"postId": str(post_id)})
    async with deps.sessionmaker() as db:
        posts = await pipeline.claim_pending_posts(db)
    for post_id in posts:
        if bus is not None:
            await bus.publish({"postId": str(post_id)}, CLASSIFY)
        else:
            await handle_classify(deps, {"postId": str(post_id)})


async def _schedule(deps: Deps, bus: MessageBus | None, stop: asyncio.Event) -> None:
    purged_at = 0.0
    while not stop.is_set():
        try:
            await tick(deps, bus)
            if time.monotonic() - purged_at > PURGE_EVERY_S:
                async with deps.sessionmaker() as db:
                    await pipeline.purge(db, deps.settings)
                purged_at = time.monotonic()
        except Exception as err:
            log.error("discovery scheduler round failed", extra={"errName": type(err).__name__})
        with contextlib.suppress(TimeoutError):
            await asyncio.wait_for(stop.wait(), deps.settings.DISCOVERY_TICK_S)


async def run(role: str, settings: Settings, stop: asyncio.Event) -> None:
    brokered = settings.MESSAGE_BUS == "rabbitmq"
    if not brokered and role != "all":
        raise SystemExit("Without MESSAGE_BUS=rabbitmq only --role all can run")
    engine = make_engine(settings.DATABASE_URL)
    deps = Deps(
        settings=settings,
        sessionmaker=make_sessionmaker(engine),
        adapters=create_adapters(settings),
        llm=create_discovery_llm(settings),
    )
    buses: list[RabbitMessageBus] = []

    def new_bus() -> RabbitMessageBus:
        # One channel per consumer, so each has its own prefetch (its concurrency limit).
        buses.append(RabbitMessageBus(settings.RABBITMQ_URL, STREAMS))
        return buses[-1]

    try:
        if brokered and role in ("all", "collector"):
            bus = new_bus()
            await bus.consume(
                lambda body: handle_collect(deps, bus, body),
                COLLECT,
                prefetch=settings.DISCOVERY_COLLECT_CONCURRENCY,
            )
        if brokered and role in ("all", "classifier"):
            await new_bus().consume(
                lambda body: handle_classify(deps, body),
                CLASSIFY,
                prefetch=settings.DISCOVERY_CLASSIFY_CONCURRENCY,
            )
        log.info("discovery worker started", extra={"role": role, "brokered": brokered})
        if role in ("all", "scheduler"):
            await _schedule(deps, new_bus() if brokered else None, stop)
        else:
            await stop.wait()
    finally:
        for bus in buses:
            await bus.close()
        await deps.llm.close()
        await engine.dispose()
    log.info("discovery worker stopped")


async def main(role: str) -> None:
    stop = asyncio.Event()
    loop = asyncio.get_running_loop()
    for sig in (signal.SIGINT, signal.SIGTERM):
        loop.add_signal_handler(sig, stop.set)
    await run(role, get_settings(), stop)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--role", choices=ROLES, default="all")
    args = parser.parse_args()
    logging.basicConfig(level=logging.INFO)
    install_log_privacy()
    asyncio.run(main(args.role))
