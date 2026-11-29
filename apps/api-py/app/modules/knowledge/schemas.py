"""Business knowledge contract (packages/shared/src/businessKnowledge.ts, D-225).

Limits and Hebrew messages are identical to the shared Zod schema: texts are trimmed (JavaScript
`trim()`), measured in UTF-16 units, and refused when they hold characters Postgres can't store.
"""

from typing import Annotated, Any

from pydantic import BaseModel, BeforeValidator, ConfigDict, model_validator

from app.shared.business import OpeningHours
from app.shared.lead_fields import has_unstorable_chars, js_len, js_trim

KNOWLEDGE_DESCRIPTION_MAX = 1000
KNOWLEDGE_FAQ_MAX = 50
KNOWLEDGE_QUESTION_MAX = 200
KNOWLEDGE_ANSWER_MAX = 1000
KNOWLEDGE_POLICIES_MAX = 3000

M = {
    "textInvalid": "יש להזין טקסט",
    "descriptionTooLong": "התיאור יכול להכיל עד 1,000 תווים",
    "faqInvalid": "רשימת השאלות אינה תקינה",
    "faqTooMany": "אפשר עד 50 שאלות ותשובות",
    "questionRequired": "יש להזין שאלה",
    "questionTooLong": "השאלה יכולה להכיל עד 200 תווים",
    "answerRequired": "יש להזין תשובה",
    "answerTooLong": "התשובה יכולה להכיל עד 1,000 תווים",
    "policiesTooLong": "המדיניות יכולה להכיל עד 3,000 תווים",
    "invalidCharacters": "הטקסט מכיל תווים לא תקינים. מחקו אותם ונסו שוב",
}


def _text(max_len: int, too_long: str, required: str | None = None):  # type: ignore[no-untyped-def]
    def check(v: Any) -> str:
        if not isinstance(v, str):
            raise ValueError(required or M["textInvalid"])
        s = js_trim(v)
        if required and not s:
            raise ValueError(required)
        if js_len(s) > max_len:
            raise ValueError(too_long)
        if has_unstorable_chars(s):
            raise ValueError(M["invalidCharacters"])
        return s

    return BeforeValidator(check)


def _faq_list(v: Any) -> Any:
    if not isinstance(v, list):
        raise ValueError(M["faqInvalid"])
    if len(v) > KNOWLEDGE_FAQ_MAX:
        raise ValueError(M["faqTooMany"])
    return v


class _Request(BaseModel):
    # Unknown keys are ignored, never applied; missing ones are validated as missing.
    model_config = ConfigDict(validate_default=True)


class KnowledgeFaqItem(_Request):
    @model_validator(mode="before")
    @classmethod
    def _object(cls, v: Any) -> Any:
        if not isinstance(v, dict):
            raise ValueError(M["faqInvalid"])
        return v

    question: Annotated[str, _text(KNOWLEDGE_QUESTION_MAX, M["questionTooLong"], M["questionRequired"])] = (
        None  # type: ignore[assignment]
    )
    answer: Annotated[str, _text(KNOWLEDGE_ANSWER_MAX, M["answerTooLong"], M["answerRequired"])] = None  # type: ignore[assignment]


class BusinessKnowledge(_Request):
    """PUT body (the whole knowledge, replaced) and the stored shape. Missing keys are empty."""

    description: Annotated[str, _text(KNOWLEDGE_DESCRIPTION_MAX, M["descriptionTooLong"])] = ""
    faq: Annotated[list[KnowledgeFaqItem], BeforeValidator(_faq_list)] = []
    policies: Annotated[str, _text(KNOWLEDGE_POLICIES_MAX, M["policiesTooLong"])] = ""


# ---------------------------------------------------------------------------- responses


class KnowledgeFaqOut(BaseModel):
    question: str
    answer: str


class KnowledgeOut(BaseModel):
    description: str
    faq: list[KnowledgeFaqOut]
    policies: str


class KnowledgeServiceOut(BaseModel):
    name: str
    durationMin: int
    price: int | None


class KnowledgeContextOut(BaseModel):
    """Read-only: what already exists about the business, for the "what the AI will know" preview."""

    name: str
    phone: str | None
    address: str | None
    serviceAreas: list[str]
    openingHours: OpeningHours | None
    services: list[KnowledgeServiceOut]


class KnowledgeResponse(BaseModel):
    knowledge: KnowledgeOut
    context: KnowledgeContextOut
