"""AI settings and suggested replies (packages/shared/src/aiSettings.ts, F16 / D-227..D-232).

Values and Hebrew messages are identical to the shared Zod schemas.
"""

from typing import Annotated, Any, Literal

from pydantic import BaseModel, BeforeValidator, ConfigDict, Field, model_validator

from app.shared.lead_fields import has_unstorable_chars, js_len, js_trim

AI_TONES = ("friendly", "formal")
# A suggestion never exceeds what the composer can send (shared `AI_REPLY_MAX` = `WHATSAPP_TEXT_MAX`).
AI_REPLY_MAX = 1000

M = {
    "enabledInvalid": "יש לבחור אם העוזר פעיל",
    "toneInvalid": "יש לבחור סגנון כתיבה",
    # D-232 (7): a lead with no thread messages and no form message.
    "nothingToAnswer": "אין עדיין הודעה מהלקוח לענות עליה",
    # Slice 2: ask your business.
    "questionRequired": "יש להזין שאלה",
    "questionTooLong": "השאלה יכולה להכיל עד 500 תווים",
    "historyInvalid": "היסטוריית השיחה אינה תקינה",
    "historyTooLong": "אפשר לשלוח עד 6 הודעות קודמות",
    "historyTextRequired": "הודעה קודמת ריקה",
    "historyTextTooLong": "הודעה קודמת יכולה להכיל עד 1,000 תווים",
    "invalidCharacters": "הטקסט מכיל תווים לא תקינים. מחקו אותם ונסו שוב",
}

# Slice 2 limits (shared `AI_QUESTION_MAX`, `AI_HISTORY_MAX_TURNS`, `AI_HISTORY_TEXT_MAX`, `AI_ANSWER_MAX`).
AI_QUESTION_MAX = 500
AI_HISTORY_MAX_TURNS = 6
AI_HISTORY_TEXT_MAX = 1000
AI_ANSWER_MAX = 1500
AI_ASK_ROLES = ("user", "assistant")

AiTone = Literal["friendly", "formal"]


def _enabled(v: Any) -> bool:
    # `z.boolean()`: no coercion of "true" / 1.
    if not isinstance(v, bool):
        raise ValueError(M["enabledInvalid"])
    return v


def _tone(v: Any) -> str:
    if v not in AI_TONES:
        raise ValueError(M["toneInvalid"])
    return v


class UpdateAiSettingsRequest(BaseModel):
    """PUT body: both keys required (a missing key is a 400, never "off"); unknown keys dropped."""

    model_config = ConfigDict(validate_default=True)

    enabled: Annotated[bool, BeforeValidator(_enabled)] = None  # type: ignore[assignment]
    tone: Annotated[AiTone, BeforeValidator(_tone)] = None  # type: ignore[assignment]


class AiSettingsOut(BaseModel):
    enabled: bool
    tone: AiTone


def stored_settings(raw: Any) -> AiSettingsOut:
    """`businesses.ai_settings` with the defaults (`{}` = off, friendly); unreadable keys default too."""
    data = raw if isinstance(raw, dict) else {}
    enabled = data.get("enabled")
    tone = data.get("tone")
    return AiSettingsOut(
        enabled=enabled if isinstance(enabled, bool) else False,
        tone=tone if tone in AI_TONES else "friendly",
    )


class AiQuestionsUsageOut(BaseModel):
    used: int = Field(ge=0)
    limit: int = Field(ge=0)


class AiUsageOut(BaseModel):
    used: int = Field(ge=0)
    limit: int = Field(ge=0)
    period: str  # YYYY-MM (UTC)
    # Slice 2 (D-235): always sent (optional in the shared type only for older fixtures).
    questions: AiQuestionsUsageOut


class AiOverviewResponse(BaseModel):
    settings: AiSettingsOut
    usage: AiUsageOut
    available: bool


class AiSettingsResponse(BaseModel):
    settings: AiSettingsOut


class SuggestReplyResponse(BaseModel):
    reply: str = Field(max_length=AI_REPLY_MAX)
    needsHuman: bool


# ---------------------------------------------------------------------- slice 2: ask your business


def _text(max_len: int, required: str, too_long: str):  # type: ignore[no-untyped-def]
    """`z.string().trim().min(1).max(n)` plus the unstorable-characters refinement."""

    def check(v: Any) -> str:
        if not isinstance(v, str):
            raise ValueError(required)
        s = js_trim(v)
        if not s:
            raise ValueError(required)
        if js_len(s) > max_len:
            raise ValueError(too_long)
        if has_unstorable_chars(s):
            raise ValueError(M["invalidCharacters"])
        return s

    return BeforeValidator(check)


def _role(v: Any) -> str:
    if v not in AI_ASK_ROLES:
        raise ValueError(M["historyInvalid"])
    return v


class AiAskTurn(BaseModel):
    model_config = ConfigDict(validate_default=True)

    @model_validator(mode="before")
    @classmethod
    def _object(cls, v: Any) -> Any:
        if not isinstance(v, dict):
            raise ValueError(M["historyInvalid"])
        return v

    role: Annotated[Literal["user", "assistant"], BeforeValidator(_role)] = None  # type: ignore[assignment]
    text: Annotated[str, _text(AI_HISTORY_TEXT_MAX, M["historyTextRequired"], M["historyTextTooLong"])] = None  # type: ignore[assignment]


def _history(v: Any) -> Any:
    if v is None:
        return []
    if not isinstance(v, list):
        raise ValueError(M["historyInvalid"])
    if len(v) > AI_HISTORY_MAX_TURNS:
        raise ValueError(M["historyTooLong"])
    return v


class AiAskRequest(BaseModel):
    """POST /ai/ask body: the question and the last ≤ 6 turns before it, oldest first."""

    model_config = ConfigDict(validate_default=True)

    question: Annotated[str, _text(AI_QUESTION_MAX, M["questionRequired"], M["questionTooLong"])] = None  # type: ignore[assignment]
    history: Annotated[list[AiAskTurn], BeforeValidator(_history)] = []


class AiAskResponse(BaseModel):
    answer: str = Field(max_length=AI_ANSWER_MAX)
