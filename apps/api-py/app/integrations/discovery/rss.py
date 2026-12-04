"""RSS 2.0 and Atom feeds: content a site publishes for automated reading.

The operator adds the feed URL (never a tenant) after checking the site's terms allow this use.
Redirects are not followed, and the body is size-capped and refused when it declares a DTD.
"""

import re
import xml.etree.ElementTree as ET
from datetime import UTC, datetime
from email.utils import parsedate_to_datetime
from html import unescape
from typing import Any
from urllib.parse import urlsplit

import httpx

from app.integrations.discovery.types import FetchResult, RawPost, SourceError

MAX_BYTES = 2 * 1024 * 1024
TIMEOUT_S = 20.0
MAX_ITEMS = 100
USER_AGENT = "SimpleCatch-FeedReader/1.0"
ATOM = "{http://www.w3.org/2005/Atom}"
_TAGS = re.compile(r"<[^>]+>")


def _plain(html: str | None) -> str:
    return " ".join(unescape(_TAGS.sub(" ", html or "")).split())


def _date(value: str | None) -> datetime:
    parsed = None
    if value:
        try:
            parsed = datetime.fromisoformat(value.strip())
        except ValueError:
            try:
                parsed = parsedate_to_datetime(value)
            except (TypeError, ValueError):
                parsed = None
    if parsed is None:
        return datetime.now(UTC)
    return parsed if parsed.tzinfo else parsed.replace(tzinfo=UTC)


def parse_feed(body: bytes) -> list[RawPost]:
    # Entity expansion needs a DTD; feeds don't need one. (UTF-16 would slip past the byte check.)
    if b"<!DOCTYPE" in body or b"<!ENTITY" in body or body[:2] in (b"\xff\xfe", b"\xfe\xff"):
        raise SourceError("bad_feed")
    try:
        root = ET.fromstring(body)
    except ET.ParseError:
        raise SourceError("bad_feed") from None
    posts: list[RawPost] = []
    for item in [*root.iter("item"), *root.iter(f"{ATOM}entry")][:MAX_ITEMS]:
        atom = item.tag == f"{ATOM}entry"
        ns = ATOM if atom else ""
        if atom:
            links = item.findall(f"{ATOM}link")
            link = next((x.get("href") for x in links if x.get("rel", "alternate") == "alternate"), None)
        else:
            link = item.findtext("link")
        link = (link or "").strip()
        body_text = item.findtext(f"{ns}content" if atom else "description") or item.findtext(
            f"{ns}summary" if atom else "description"
        )
        title, summary = _plain(item.findtext(f"{ns}title")), _plain(body_text)
        text = summary if summary.startswith(title) else f"{title} {summary}".strip()
        if not link or not text:
            continue
        external = (item.findtext(f"{ns}id" if atom else "guid") or link).strip()
        when = item.findtext(f"{ns}published" if atom else "pubDate") or item.findtext(f"{ns}updated")
        posts.append(RawPost(external_id=external, url=link, text=text, posted_at=_date(when)))
    return posts


def new_client(transport: httpx.AsyncBaseTransport | None) -> httpx.AsyncClient:
    return httpx.AsyncClient(timeout=TIMEOUT_S, transport=transport, headers={"User-Agent": USER_AGENT})


async def download(client: httpx.AsyncClient, url: str) -> tuple[int, bytes]:
    """(status, body). Redirects aren't followed; a body over `MAX_BYTES` is refused."""
    body = bytearray()
    try:
        async with client.stream("GET", url) as res:
            if res.status_code == 200:
                async for chunk in res.aiter_bytes():
                    body.extend(chunk)
                    if len(body) > MAX_BYTES:
                        raise SourceError("too_large")
            return res.status_code, bytes(body)
    except httpx.TimeoutException:
        raise SourceError("timeout") from None
    except httpx.HTTPError:
        raise SourceError("connection") from None


def check_url(url: str) -> None:
    parts = urlsplit(url)
    if parts.scheme not in ("http", "https") or not parts.netloc or parts.username:
        raise SourceError("bad_url")


class RssAdapter:
    key = "rss"

    def __init__(self, transport: httpx.AsyncBaseTransport | None = None) -> None:
        self.transport = transport

    def validate(self, config: dict[str, Any]) -> None:
        check_url(str(config.get("url", "")))

    async def fetch(self, config: dict[str, Any], cursor: str | None) -> FetchResult:
        self.validate(config)
        async with new_client(self.transport) as client:
            status, body = await download(client, config["url"])
        if status != 200:
            raise SourceError(f"http_{status}")
        return FetchResult(posts=parse_feed(body))
