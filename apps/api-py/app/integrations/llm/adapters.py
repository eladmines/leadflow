"""LLM adapters (F16, D-233, D-260): local (canned) for dev and tests, and disabled. The model that
classifies discovered posts is `AnthropicClassifier` (D-251). No model writes replies or answers yet.

Nothing here logs a prompt, a reply or provider error text (D-230).
"""

import json

from app.config import Settings
from app.integrations.llm.anthropic_classifier import AnthropicClassifier
from app.integrations.llm.rules import classify_by_rules
from app.integrations.llm.types import (
    AskRequest,
    AskResult,
    Classification,
    ClassifyRequest,
    LlmClient,
    LlmError,
    SuggestRequest,
    SuggestResult,
    TokenUsage,
)

# What the local adapter drafts, in the business's language (D-142).
LOCAL_REPLY = {
    "he": "תודה על הפנייה! נשמח לעזור. נחזור אליכם בהקדם עם כל הפרטים.",
    "en": "Thanks for reaching out! We'd be happy to help and will get back to you shortly with the details.",
}
# What the local adapter answers to a question about the business (slice 2).
LOCAL_ANSWER = {
    "he": (
        "זו תשובה לדוגמה של העוזר המקומי. "
        "עם מודל אמיתי התשובה תתבסס על נתוני העסק מ-7, 30 ו-90 הימים האחרונים."
    ),
    "en": (
        "This is a sample answer from the local assistant. "
        "With a real model it is based on the business's figures for the last 7, 30 and 90 days."
    ),
}


class MemoryLlmClient:
    """Records every request so tests can inspect the prompt data; answers with a canned draft.

    `reply=None` answers in the request's language. `fail_with` makes the calls raise it.
    """

    def __init__(
        self, reply: str | None = None, needs_human: bool = False, usage: TokenUsage | None = None
    ) -> None:
        # Suggestions and questions alike, in order (tests assert "no model call" on this list).
        self.calls: list[SuggestRequest | AskRequest] = []
        self.fail_with: Exception | None = None
        self.answer: str | None = None  # `None` answers in the request's language
        self.reply = reply
        self.needs_human = needs_human
        self.usage = usage or TokenUsage(input_tokens=200, output_tokens=40)
        # F36: posts sent for classification, and what to answer (None = the keyword rules).
        self.classified: list[ClassifyRequest] = []
        self.classification: Classification | None = None

    async def classify_post(self, req: ClassifyRequest) -> Classification:
        self.classified.append(req)
        if self.fail_with:
            raise self.fail_with
        return self.classification or classify_by_rules(req.text)

    async def suggest_reply(self, req: SuggestRequest) -> SuggestResult:
        self.calls.append(req)
        if self.fail_with:
            raise self.fail_with
        reply = self.reply if self.reply is not None else LOCAL_REPLY[req.language]
        return SuggestResult(reply=reply, needs_human=self.needs_human, usage=self.usage)

    async def ask(self, req: AskRequest) -> AskResult:
        self.calls.append(req)
        if self.fail_with:
            raise self.fail_with
        answer = self.answer if self.answer is not None else LOCAL_ANSWER[req.language]
        return AskResult(answer=answer, usage=self.usage)

    @property
    def asks(self) -> list[AskRequest]:
        return [c for c in self.calls if isinstance(c, AskRequest)]

    def clear(self) -> None:
        self.calls.clear()
        self.fail_with = None

    async def close(self) -> None:
        return None


class DisabledLlmClient:
    """AI_PROVIDER=off: the service refuses before getting here; a call is a failure."""

    async def suggest_reply(self, req: SuggestRequest) -> SuggestResult:
        raise LlmError("disabled")

    async def ask(self, req: AskRequest) -> AskResult:
        raise LlmError("disabled")

    async def classify_post(self, req: ClassifyRequest) -> Classification:
        raise LlmError("disabled")

    async def close(self) -> None:
        return None


MAX_CATEGORIES = 5


def parse_classification(content: str, req: ClassifyRequest, usage: TokenUsage) -> Classification:
    try:
        data = json.loads(content)
        is_request = data["is_request"]
        confidence = float(data["confidence"])
        city = data.get("city")
        # A list (D-252), or one code from a model asked for one.
        asked = data["categories"] if "categories" in data else [data.get("category")]
        found = tuple(dict.fromkeys(c for c in asked if c in req.categories))[:MAX_CATEGORIES]
    except (ValueError, KeyError, TypeError, AttributeError):
        raise LlmError("bad_output", usage) from None
    if not isinstance(is_request, bool):
        raise LlmError("bad_output", usage)
    return Classification(
        is_request=is_request,
        category=found[0] if found else None,
        categories=found,
        city=city if city in req.cities else None,
        confidence=min(1.0, max(0.0, confidence)),
    )


def create_llm(settings: Settings) -> LlmClient:
    """Picks the adapter from AI_PROVIDER."""
    if settings.AI_PROVIDER == "local":
        return MemoryLlmClient(usage=TokenUsage())
    return DisabledLlmClient()


def create_discovery_llm(settings: Settings) -> LlmClient:
    """The model that classifies discovered posts (D-251)."""
    if settings.DISCOVERY_AI_PROVIDER == "anthropic":
        assert settings.ANTHROPIC_API_KEY, "ANTHROPIC_API_KEY is required"
        return AnthropicClassifier(settings.ANTHROPIC_API_KEY.get_secret_value(), settings.DISCOVERY_AI_MODEL)
    return create_llm(settings)
