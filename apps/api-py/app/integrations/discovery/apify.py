"""Posts of public Facebook groups, through Apify's `apify/facebook-groups-scraper` (D-244).

A paid service: every run is bounded by a post limit and a charge cap. Only public groups; no
login or cookies are ever sent. Of each item only the id, link, text and time are read: authors,
profiles and comments are ignored.
"""

import hashlib
import re
from datetime import UTC, datetime
from typing import Any

import httpx

from app.integrations.discovery.types import FetchResult, RawPost, SourceError

ENDPOINT = "https://api.apify.com/v2/actors/apify~facebook-groups-scraper/run-sync-get-dataset-items"
RUN_TIMEOUT_S = 240  # under the collector's 5-minute lease
FIRST_RUN_WINDOW = "7 days"
_POST_NUMBER = re.compile(r"/(?:permalink|posts)/(\d+)")
_GROUP = re.compile(r"https://(www\.)?facebook\.com/groups/[A-Za-z0-9._-]+/?")


def _post(item: Any) -> RawPost | None:
    if not isinstance(item, dict):
        return None
    post_id, url, text, time = (item.get(k) for k in ("id", "url", "text", "time"))
    if not all(isinstance(v, str) and v for v in (post_id, url, text, time)):
        return None
    try:
        posted = datetime.fromisoformat(time)
    except ValueError:
        return None
    if posted.tzinfo is None:
        posted = posted.replace(tzinfo=UTC)
    # Apify's id encodes the writer's id, which is never kept (D-239): use the post number instead.
    number = _POST_NUMBER.search(url)
    post_id = number[1] if number else hashlib.sha256(post_id.encode()).hexdigest()
    return RawPost(external_id=post_id, url=url, text=text, posted_at=posted)


class ApifyFacebookAdapter:
    key = "facebook_groups"

    def __init__(
        self,
        token: str,
        *,
        max_posts: int,
        max_charge_usd: float,
        transport: httpx.AsyncBaseTransport | None = None,
    ) -> None:
        self.token = token
        self.max_posts = max_posts
        self.max_charge_usd = max_charge_usd
        self.transport = transport

    def validate(self, config: dict[str, Any]) -> None:
        if not _GROUP.fullmatch(str(config.get("url", ""))):
            raise SourceError("bad_url")

    async def fetch(self, config: dict[str, Any], cursor: str | None) -> FetchResult:
        self.validate(config)
        body = {
            "startUrls": [{"url": config["url"]}],
            "resultsLimit": self.max_posts,
            "viewOption": "CHRONOLOGICAL",
            "onlyPostsNewerThan": cursor or FIRST_RUN_WINDOW,
        }
        try:
            async with httpx.AsyncClient(timeout=RUN_TIMEOUT_S + 20, transport=self.transport) as client:
                res = await client.post(
                    ENDPOINT,
                    json=body,
                    # The token goes in a header so that it never appears in a logged address.
                    headers={"Authorization": f"Bearer {self.token}"},
                    params={"timeout": RUN_TIMEOUT_S, "maxTotalChargeUsd": self.max_charge_usd},
                )
        except httpx.TimeoutException:
            raise SourceError("timeout") from None
        except httpx.HTTPError:
            raise SourceError("connection") from None
        if res.status_code not in (200, 201):
            raise SourceError(f"http_{res.status_code}")
        try:
            items = res.json()
        except ValueError:
            raise SourceError("bad_response") from None
        if not isinstance(items, list):
            raise SourceError("bad_response")
        posts = [post for item in items if (post := _post(item))]
        # A private or missing group comes back as an error item rather than a failed run.
        if not posts and any(isinstance(item, dict) and item.get("error") for item in items):
            raise SourceError("no_access")
        newest = max((p.posted_at for p in posts), default=None)
        return FetchResult(posts=posts, cursor=newest.astimezone(UTC).isoformat() if newest else None)
