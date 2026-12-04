"""D-239 retention where no discovery worker runs: the API's background jobs delete old posts."""

import asyncio
import logging
from typing import Any

from app.modules.discovery.pipeline import purge

log = logging.getLogger("simplecatch")

EVERY_S = 3600


def start_discovery_cleanup(app: Any) -> "asyncio.Task[None]":
    async def loop() -> None:
        while True:
            try:
                async with app.state.sessionmaker() as db:
                    await purge(db, app.state.settings)
            except Exception as err:
                log.error("discovery cleanup failed", extra={"errName": type(err).__name__})
            await asyncio.sleep(EVERY_S)

    return asyncio.create_task(loop())
