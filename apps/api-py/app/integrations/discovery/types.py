"""F36: the one interface every post source implements."""

from dataclasses import dataclass, field
from datetime import datetime
from typing import Any, Protocol


@dataclass(frozen=True)
class RawPost:
    """What an adapter may return. Deliberately no author, profile or contact fields."""

    external_id: str
    url: str
    text: str
    posted_at: datetime


@dataclass(frozen=True)
class FetchResult:
    posts: list[RawPost] = field(default_factory=list)
    cursor: str | None = None  # given back on the next fetch; None keeps the previous one


class SourceError(Exception):
    """A failed collection. `kind` is a short code that is safe to store and log."""

    def __init__(self, kind: str) -> None:
        self.kind = kind
        super().__init__(kind)


class SourceAdapter(Protocol):
    key: str

    def validate(self, config: dict[str, Any]) -> None:
        """Raises `SourceError` when a source with this config could never be collected."""
        ...

    async def fetch(self, config: dict[str, Any], cursor: str | None) -> FetchResult: ...
