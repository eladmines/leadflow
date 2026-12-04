"""D-244: the Apify adapter for public Facebook groups."""

import json

import httpx
import pytest

from app.integrations.discovery import SourceError
from app.integrations.discovery.apify import ApifyFacebookAdapter

GROUP = {"url": "https://www.facebook.com/groups/123"}
ITEM = {
    "id": "p1",
    "url": "https://www.facebook.com/groups/123/permalink/1/",
    "text": "מחפש אינסטלטור",
    "time": "2026-12-01T10:00:00.000Z",
    "user": {"id": "u1", "name": "Someone"},
    "topComments": [{"text": "comment"}],
}


def adapter(handler) -> ApifyFacebookAdapter:
    return ApifyFacebookAdapter(
        "secret", max_posts=5, max_charge_usd=0.1, transport=httpx.MockTransport(handler)
    )


async def test_reads_only_post_fields_with_a_bounded_run() -> None:
    seen: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append(request)
        return httpx.Response(201, json=[ITEM, {"id": "no-text"}])

    result = await adapter(handler).fetch(GROUP, None)

    assert [(p.external_id, p.text) for p in result.posts] == [("p1", "מחפש אינסטלטור")]
    assert "Someone" not in repr(result)
    assert result.cursor == "2026-12-01T10:00:00+00:00"
    assert json.loads(seen[0].content)["resultsLimit"] == 5
    assert seen[0].url.params["maxTotalChargeUsd"] == "0.1"
    assert seen[0].headers["Authorization"] == "Bearer secret"
    assert "secret" not in str(seen[0].url)


@pytest.mark.parametrize(
    ("response", "kind"),
    [
        (httpx.Response(402, json={}), "http_402"),
        (httpx.Response(201, json=[{"error": "private"}]), "no_access"),
        (httpx.Response(201, text="nope"), "bad_response"),
    ],
)
async def test_failures_are_short_codes(response: httpx.Response, kind: str) -> None:
    with pytest.raises(SourceError) as err:
        await adapter(lambda _: response).fetch(GROUP, None)
    assert err.value.kind == kind


def test_only_group_addresses() -> None:
    with pytest.raises(SourceError):
        adapter(None).validate({"url": "https://evil.example/groups/123"})
