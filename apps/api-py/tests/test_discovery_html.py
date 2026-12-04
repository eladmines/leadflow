"""The HTML page adapter (F36), against a mocked site."""

import httpx
import pytest

from app.integrations.discovery import SourceError
from app.integrations.discovery.html import HtmlAdapter

CONFIG = {"url": "https://forum.example/board", "item": ".post", "text": ".body"}
PAGE = """<div class="post"><b>שם</b><p class="body">מחפש  גנן <br>בכפר סבא</p>
<a href="/p/1">קישור</a><time datetime="2026-12-03T10:00:00+02:00">אתמול</time></div>
<div class="post"><p class="body">בלי קישור</p></div>"""


def adapter(seen: list[str] | None = None) -> HtmlAdapter:
    def handler(request):
        if seen is not None:
            seen.append(request.url.path)
        if request.url.path == "/robots.txt":
            return httpx.Response(200, text="User-agent: *\nDisallow: /")
        return httpx.Response(200, text=PAGE)

    return HtmlAdapter(transport=httpx.MockTransport(handler))


async def test_posts_are_read_by_the_selectors():
    seen: list[str] = []
    [post] = (await adapter(seen).fetch(CONFIG, None)).posts
    assert post.text == "מחפש גנן בכפר סבא"
    assert post.url == "https://forum.example/p/1"
    assert post.posted_at.day == 3
    assert seen == ["/board"]


def test_bad_config_is_refused():
    for config in ({"url": CONFIG["url"]}, {**CONFIG, "item": "[["}, {**CONFIG, "url": "file:///etc"}):
        with pytest.raises(SourceError):
            HtmlAdapter().validate(config)
