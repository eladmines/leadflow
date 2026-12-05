"""Posts of public Facebook groups, through ScrapeCreators (D-257).

A paid service, one credit per request of about 3 posts, so every run is bounded by a post limit
(which also bounds the requests). No login or cookies are sent. Of each post only the id, link, text
and time are read: authors and comments are ignored.
"""

import math
import time
from datetime import UTC, datetime, timedelta
from typing import Any

import httpx

from app.integrations.discovery.apify import ApifyFacebookAdapter
from app.integrations.discovery.types import FetchResult, RawPost, SourceError

ENDPOINT = "https://api.scrapecreators.com/v1/facebook/group/posts"
RUN_TIMEOUT_S = 240  # under the collector's 5-minute lease
FIRST_RUN_WINDOW = timedelta(days=7)
PAGE_SIZE = 3


def _post(item: Any) -> RawPost | None:
    if not isinstance(item, dict):
        return None
    post_id, url, text, published = (item.get(k) for k in ("id", "url", "text", "publishTime"))
    if not all(isinstance(v, str) and v for v in (post_id, url, text)):
        return None
    if not isinstance(published, int | float):
        return None
    return RawPost(external_id=post_id, url=url, text=text, posted_at=datetime.fromtimestamp(published, UTC))


class ScrapeCreatorsFacebookAdapter:
    key = "facebook_groups"

    def __init__(self, api_key: str, *, max_posts: int, transport: httpx.AsyncBaseTransport | None = None):
        self.api_key = api_key
        self.max_posts = max_posts
        self.transport = transport

    validate = ApifyFacebookAdapter.validate  # the same group addresses

    async def _page(self, client: httpx.AsyncClient, params: dict[str, str]) -> dict[str, Any]:
        try:
            res = await client.get(ENDPOINT, params=params, headers={"x-api-key": self.api_key})
        except httpx.TimeoutException:
            raise SourceError("timeout") from None
        except httpx.HTTPError:
            raise SourceError("connection") from None
        if res.status_code != 200:
            raise SourceError(f"http_{res.status_code}")
        try:
            data = res.json()
        except ValueError:
            raise SourceError("bad_response") from None
        if not isinstance(data, dict) or not isinstance(data.get("posts"), list):
            raise SourceError("bad_response")
        return data

    async def fetch(self, config: dict[str, Any], cursor: str | None) -> FetchResult:
        """Reads from the newest back to the last run. `cursor` is the newest time seen, as Apify's."""
        self.validate(config)
        since = datetime.fromisoformat(cursor) if cursor else datetime.now(UTC) - FIRST_RUN_WINDOW
        params = {"url": config["url"], "sort_by": "CHRONOLOGICAL"}
        deadline = time.monotonic() + RUN_TIMEOUT_S
        posts: dict[str, RawPost] = {}
        failed = False
        async with httpx.AsyncClient(timeout=60, transport=self.transport) as client:
            for _ in range(math.ceil(self.max_posts / PAGE_SIZE)):
                try:
                    data = await self._page(client, params)
                except SourceError:
                    if not posts:
                        raise
                    failed = True  # keep what was paid for
                    break
                page = [post for item in data["posts"] if (post := _post(item))]
                posts.update({p.external_id: p for p in page if p.posted_at > since})
                # A whole page of seen posts, not one: a pinned post can be old and come first.
                reached = bool(page) and all(p.posted_at <= since for p in page)
                if reached or not data.get("cursor") or len(posts) >= self.max_posts:
                    break
                if time.monotonic() > deadline:
                    break
                params["cursor"] = str(data["cursor"])
        found = list(posts.values())[: self.max_posts]
        newest = max((p.posted_at for p in found), default=None)
        # After a failure the cursor stays, so the next run reads the missed pages.
        return FetchResult(posts=found, cursor=newest.isoformat() if newest and not failed else None)
