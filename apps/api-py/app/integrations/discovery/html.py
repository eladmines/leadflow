"""Server-rendered listing pages the operator is authorized to read, described by CSS selectors.

Config: `url`, `item` (one post), and optionally `text`, `link`, `date` inside it. The site's
terms must allow this use. No login, cookies, JavaScript or redirects.
"""

from typing import Any
from urllib.parse import urljoin

import httpx
import soupsieve
from bs4 import BeautifulSoup, Tag

from app.integrations.discovery.rss import MAX_ITEMS, _date, check_url, download, new_client
from app.integrations.discovery.types import FetchResult, RawPost, SourceError

SELECTORS = ("item", "text", "link", "date")


def parse_page(body: bytes, config: dict[str, Any]) -> list[RawPost]:
    soup = BeautifulSoup(body, "html.parser")
    posts: list[RawPost] = []
    for item in soup.select(config["item"])[:MAX_ITEMS]:

        def part(key: str, default: str | None = None, item: Tag = item) -> Tag | None:
            selector = config.get(key) or default
            return item.select_one(selector) if selector else None

        anchor = part("link", "a[href]")
        if anchor is None and item.name == "a":
            anchor = item
        href = anchor.get("href") if anchor else None
        content = part("text") if config.get("text") else item
        text = " ".join(content.get_text(" ").split()) if content else ""
        if not href or not text:
            continue
        url = urljoin(config["url"], href)
        when = part("date", "time[datetime]")
        stated = (when.get("datetime") or when.get_text(strip=True)) if when else None
        posts.append(RawPost(external_id=url, url=url, text=text, posted_at=_date(stated)))
    return posts


class HtmlAdapter:
    key = "html"

    def __init__(self, transport: httpx.AsyncBaseTransport | None = None) -> None:
        self.transport = transport

    def validate(self, config: dict[str, Any]) -> None:
        check_url(str(config.get("url", "")))
        if not config.get("item"):
            raise SourceError("missing_item_selector")
        try:
            for key in SELECTORS:
                if config.get(key):
                    soupsieve.compile(config[key])
        except soupsieve.SelectorSyntaxError:
            raise SourceError("bad_selector") from None

    async def fetch(self, config: dict[str, Any], cursor: str | None) -> FetchResult:
        self.validate(config)
        async with new_client(self.transport) as client:
            status, body = await download(client, config["url"])
        if status != 200:
            raise SourceError(f"http_{status}")
        posts = parse_page(body, config)
        if not posts:
            raise SourceError("no_items")  # a changed layout shows up instead of passing as quiet
        return FetchResult(posts=posts)
