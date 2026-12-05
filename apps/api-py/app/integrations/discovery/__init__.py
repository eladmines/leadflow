"""Post sources for lead discovery (F36).

To add one, implement `SourceAdapter` and register it in `create_adapters`. Only add a source that
has an authorised way to read it: no scraping behind a login, no evading blocks or rate limits.

Facebook groups are the one exception, by the owner's decision (D-244): public groups only, read by
ScrapeCreators (D-257) or Apify. Without a key for either the platform is `UnavailableAdapter`.
"""

from typing import Any

from app.config import Settings
from app.integrations.discovery.apify import ApifyFacebookAdapter
from app.integrations.discovery.demo import DemoAdapter
from app.integrations.discovery.html import HtmlAdapter
from app.integrations.discovery.rss import RssAdapter
from app.integrations.discovery.scrapecreators import ScrapeCreatorsFacebookAdapter
from app.integrations.discovery.types import FetchResult, RawPost, SourceAdapter, SourceError


class UnavailableAdapter:
    """A known platform with no authorised access yet: it can't be added or collected."""

    def __init__(self, key: str) -> None:
        self.key = key

    def validate(self, config: dict[str, Any]) -> None:
        raise SourceError("not_authorized")

    async def fetch(self, config: dict[str, Any], cursor: str | None) -> FetchResult:
        raise SourceError("not_authorized")


def create_adapters(settings: Settings) -> dict[str, SourceAdapter]:
    facebook: SourceAdapter = UnavailableAdapter("facebook_groups")
    if settings.SCRAPECREATORS_API_KEY:  # preferred over Apify (D-257)
        facebook = ScrapeCreatorsFacebookAdapter(
            settings.SCRAPECREATORS_API_KEY.get_secret_value(), max_posts=settings.APIFY_MAX_POSTS
        )
    elif settings.APIFY_TOKEN:
        facebook = ApifyFacebookAdapter(
            settings.APIFY_TOKEN.get_secret_value(),
            max_posts=settings.APIFY_MAX_POSTS,
            max_charge_usd=settings.APIFY_MAX_CHARGE_USD,
        )
    adapters: list[SourceAdapter] = [RssAdapter(), HtmlAdapter(), facebook]
    if settings.NODE_ENV != "production":
        adapters.append(DemoAdapter())
    return {a.key: a for a in adapters}


__all__ = [
    "FetchResult",
    "RawPost",
    "SourceAdapter",
    "SourceError",
    "UnavailableAdapter",
    "create_adapters",
]
