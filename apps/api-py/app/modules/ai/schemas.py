"""AI settings and suggested replies (packages/shared/src/aiSettings.ts, F16 / D-227..D-232).

Values and Hebrew messages are identical to the shared Zod schemas.
"""

from typing import Annotated, Any, Literal

from pydantic import BaseModel, BeforeValidator, ConfigDict, Field

AI_TONES = ("friendly", "formal")
# A suggestion never exceeds what the composer can send (shared `AI_REPLY_MAX` = `WHATSAPP_TEXT_MAX`).
AI_REPLY_MAX = 1000

M = {
    "enabledInvalid": "יש לבחור אם העוזר פעיל",
    "toneInvalid": "יש לבחור סגנון כתיבה",
    # D-232 (7): a lead with no thread messages and no form message.
    "nothingToAnswer": "אין עדיין הודעה מהלקוח לענות עליה",
}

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


class AiUsageOut(BaseModel):
    used: int = Field(ge=0)
    limit: int = Field(ge=0)
    period: str  # YYYY-MM (UTC)


class AiOverviewResponse(BaseModel):
    settings: AiSettingsOut
    usage: AiUsageOut
    available: bool


class AiSettingsResponse(BaseModel):
    settings: AiSettingsOut


class SuggestReplyResponse(BaseModel):
    reply: str = Field(max_length=AI_REPLY_MAX)
    needsHuman: bool
