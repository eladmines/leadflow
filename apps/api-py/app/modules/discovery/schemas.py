"""Contract: packages/shared/src/discovery.ts."""

from typing import Annotated, Literal

from pydantic import AwareDatetime, BaseModel, Field, field_validator, model_validator

from app.integrations.llm.rules import CITY_WORDS
from app.shared.industries import INDUSTRIES

KEYWORD_LENGTH = "כל מילה או ביטוי: 2 עד 40 תווים"

Status = Literal["new", "saved", "handled", "dismissed"]
Keywords = Annotated[list[str], Field(max_length=20)]


class DiscoverySettings(BaseModel):
    enabled: bool
    categories: Annotated[list[str], Field(max_length=len(INDUSTRIES))]
    areas: Annotated[list[str], Field(max_length=25)]
    keywords: Keywords
    excludeKeywords: Keywords
    includeRelated: bool


class UpdateDiscoverySettingsRequest(BaseModel):
    """What to look for. Whether discovery is on at all is the operator's decision (D-245)."""

    categories: Annotated[list[str], Field(max_length=len(INDUSTRIES))]
    areas: Annotated[list[str], Field(max_length=25)]
    keywords: Keywords
    excludeKeywords: Keywords
    includeRelated: bool = True

    @field_validator("categories")
    @classmethod
    def _categories(cls, v: list[str]) -> list[str]:
        if any(c not in INDUSTRIES for c in v):
            raise ValueError("תחום לא מוכר")
        return list(dict.fromkeys(v))

    @field_validator("areas")
    @classmethod
    def _areas(cls, v: list[str]) -> list[str]:
        if any(a not in CITY_WORDS for a in v):
            raise ValueError("עיר לא מוכרת")
        return list(dict.fromkeys(v))

    @field_validator("keywords", "excludeKeywords")
    @classmethod
    def _keywords(cls, v: list[str]) -> list[str]:
        words = [w.strip() for w in v]
        if any(not 2 <= len(w) <= 40 or "\x00" in w for w in words):
            raise ValueError(KEYWORD_LENGTH)
        return list(dict.fromkeys(words))

    @model_validator(mode="after")
    def _target(self) -> "UpdateDiscoverySettingsRequest":
        if not (self.categories or self.keywords):
            raise ValueError("בחרו תחום אחד לפחות או הוסיפו מילת חיפוש")
        return self


class DiscoveryOverviewResponse(BaseModel):
    settings: DiscoverySettings
    activeSources: int
    lastCollectedAt: str | None


class DiscoveryLeadOut(BaseModel):
    id: str
    status: Status
    related: bool
    text: str
    url: str
    sourceName: str
    sourceUrl: str | None
    category: str | None
    categories: list[str]
    city: str | None
    confidence: float
    postedAt: str
    matchedAt: str


class DiscoveryLeadListResponse(BaseModel):
    leads: list[DiscoveryLeadOut]


class UpdateDiscoveryLeadRequest(BaseModel):
    status: Status


InstitutionKind = Literal["daycare", "kindergarten", "elementary", "secondary", "school"]


class OutreachInstitutionOut(BaseModel):
    id: str
    name: str
    town: str
    kind: InstitutionKind
    # From the middle of the chosen town, straight line; null when unknown.
    distanceKm: float | None
    phone: str | None
    email: str | None
    website: str | None
    contactSource: str | None
    contactedAt: str | None
    note: str


class OutreachListResponse(BaseModel):
    towns: list[str]
    town: str | None
    # One page, those with contact details first, then nearest; `total` counts everything that matches.
    institutions: list[OutreachInstitutionOut]
    total: int


class UpdateOutreachRequest(BaseModel):
    contacted: bool
    note: Annotated[str, Field(max_length=500)]

    @field_validator("note")
    @classmethod
    def _note(cls, v: str) -> str:
        if "\x00" in v:
            raise ValueError("ההערה מכילה תווים לא תקינים")
        return v.strip()


class DiscoveryGroupOut(BaseModel):
    id: str
    name: str
    url: str
    recentRequests: int
    joined: bool
    note: str
    lastPostedAt: str | None


class DiscoveryGroupListResponse(BaseModel):
    groups: list[DiscoveryGroupOut]


class UpdateDiscoveryGroupRequest(BaseModel):
    joined: bool
    note: Annotated[str, Field(max_length=500)]
    # The whole mark is sent, so undoing puts the previous date back.
    lastPostedAt: AwareDatetime | None = None

    @field_validator("note")
    @classmethod
    def _note(cls, v: str) -> str:
        if "\x00" in v:
            raise ValueError("ההערה מכילה תווים לא תקינים")
        return v.strip()
