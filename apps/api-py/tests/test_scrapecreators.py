"""D-257: the ScrapeCreators adapter for public Facebook groups."""

from datetime import UTC, datetime

import httpx
import pytest

from app.integrations.discovery import SourceError
from app.integrations.discovery.scrapecreators import ScrapeCreatorsFacebookAdapter

GROUP = {"url": "https://www.facebook.com/groups/123"}
SINCE = "2026-12-01T00:00:00+00:00"


def item(number: int, day: int) -> dict:
    return {
        "id": str(number),
        "url": f"https://www.facebook.com/groups/123/permalink/{number}/",
        "text": "מחפש צלם",
        "publishTime": int(datetime(2026, 12, day, 12, tzinfo=UTC).timestamp()),
        "author": {"name": "Someone"},
    }


def adapter(pages: list[httpx.Response], seen: list[httpx.Request], max_posts: int = 30):
    def handler(request: httpx.Request) -> httpx.Response:
        seen.append(request)
        return pages[len(seen) - 1]

    return ScrapeCreatorsFacebookAdapter(
        "secret", max_posts=max_posts, transport=httpx.MockTransport(handler)
    )


def page(*items: dict) -> httpx.Response:
    return httpx.Response(200, json={"posts": list(items), "cursor": "next"})


async def test_pages_until_seen_posts_and_reads_only_post_fields() -> None:
    seen: list[httpx.Request] = []
    old = datetime(2026, 11, 1, tzinfo=UTC).timestamp()
    pages = [page(item(3, 5), item(2, 4)), page({**item(1, 1), "publishTime": old})]

    result = await adapter(pages, seen).fetch(GROUP, SINCE)

    assert [p.external_id for p in result.posts] == ["3", "2"]
    assert "Someone" not in repr(result)
    assert result.cursor == "2026-12-05T12:00:00+00:00"
    assert len(seen) == 2
    assert seen[1].url.params["cursor"] == "next"
    assert seen[0].headers["x-api-key"] == "secret"
    assert "secret" not in str(seen[0].url)


async def test_the_post_limit_bounds_the_requests() -> None:
    seen: list[httpx.Request] = []
    pages = [page(item(n, 5)) for n in range(5)]
    await adapter(pages, seen, max_posts=6).fetch(GROUP, SINCE)
    assert len(seen) == 2


async def test_a_later_failure_keeps_the_posts_and_the_cursor() -> None:
    result = await adapter([page(item(3, 5)), httpx.Response(500)], []).fetch(GROUP, SINCE)
    assert len(result.posts) == 1
    assert result.cursor is None


async def test_a_first_failure_is_a_short_code() -> None:
    with pytest.raises(SourceError) as err:
        await adapter([httpx.Response(402)], []).fetch(GROUP, SINCE)
    assert err.value.kind == "http_402"
