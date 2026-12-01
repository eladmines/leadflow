"""LLM adapters (F16, D-227, D-233): local (canned) for dev and tests, disabled, and Ollama.

Nothing here logs a prompt, a reply or provider error text (D-230).
"""

from typing import Any

import httpx

from app.config import Settings
from app.integrations.llm.prompt import (
    MAX_TOKENS,
    OUTPUT_SCHEMA,
    conversation_message,
    parse_output,
    system_prompt,
)
from app.integrations.llm.types import LlmClient, LlmError, SuggestRequest, SuggestResult, TokenUsage

# What the local adapter drafts, in the business's language (D-142).
LOCAL_REPLY = {
    "he": "תודה על הפנייה! נשמח לעזור. נחזור אליכם בהקדם עם כל הפרטים.",
    "en": "Thanks for reaching out! We'd be happy to help and will get back to you shortly with the details.",
}


class MemoryLlmClient:
    """Records every request so tests can inspect the prompt data; answers with a canned draft.

    `reply=None` answers in the request's language. `fail_with` makes the calls raise it.
    """

    def __init__(
        self, reply: str | None = None, needs_human: bool = False, usage: TokenUsage | None = None
    ) -> None:
        self.calls: list[SuggestRequest] = []
        self.fail_with: Exception | None = None
        self.reply = reply
        self.needs_human = needs_human
        self.usage = usage or TokenUsage(input_tokens=200, output_tokens=40)

    async def suggest_reply(self, req: SuggestRequest) -> SuggestResult:
        self.calls.append(req)
        if self.fail_with:
            raise self.fail_with
        reply = self.reply if self.reply is not None else LOCAL_REPLY[req.language]
        return SuggestResult(reply=reply, needs_human=self.needs_human, usage=self.usage)

    def clear(self) -> None:
        self.calls.clear()
        self.fail_with = None

    async def close(self) -> None:
        return None


class DisabledLlmClient:
    """AI_PROVIDER=off: the service refuses before getting here; a call is a failure."""

    async def suggest_reply(self, req: SuggestRequest) -> SuggestResult:
        raise LlmError("disabled")

    async def close(self) -> None:
        return None


# ------------------------------------------------------------------------------------------- Ollama

OLLAMA_TIMEOUT_S = 60.0


def ollama_body(req: SuggestRequest, model: str) -> dict[str, Any]:
    """The JSON body of `POST /api/chat` (also used by the tests)."""
    return {
        "model": model,
        "stream": False,
        "format": OUTPUT_SCHEMA,
        "messages": [
            {"role": "system", "content": system_prompt(req)},
            {"role": "user", "content": conversation_message(req)},
        ],
        "options": {"num_predict": MAX_TOKENS},
    }


def _count(value: Any) -> int:
    return value if isinstance(value, int) and value >= 0 else 0


class OllamaLlmClient:
    """A self-hosted open model through Ollama's HTTP API (D-233). Nothing leaves our servers."""

    def __init__(self, base_url: str, model: str, transport: httpx.AsyncBaseTransport | None = None) -> None:
        self.model = model
        self.client = httpx.AsyncClient(
            base_url=base_url.rstrip("/"), timeout=OLLAMA_TIMEOUT_S, transport=transport
        )

    async def suggest_reply(self, req: SuggestRequest) -> SuggestResult:
        try:
            res = await self.client.post("/api/chat", json=ollama_body(req, self.model))
        # `from None`: no provider text in any traceback we might log.
        except httpx.TimeoutException:
            raise LlmError("timeout") from None
        except httpx.HTTPError:
            raise LlmError("connection") from None
        if res.status_code >= 400:
            raise LlmError("status", status=res.status_code)
        try:
            data = res.json()
        except ValueError:
            raise LlmError("bad_output") from None
        if not isinstance(data, dict):
            raise LlmError("bad_output")
        usage = TokenUsage(
            input_tokens=_count(data.get("prompt_eval_count")),
            output_tokens=_count(data.get("eval_count")),
        )
        done_reason = data.get("done_reason")
        if done_reason == "length":
            raise LlmError("max_tokens", usage)
        if done_reason != "stop":  # unloaded, aborted or unknown: never return a partial answer
            raise LlmError("bad_output", usage)
        message = data.get("message")
        content = message.get("content") if isinstance(message, dict) else None
        if not isinstance(content, str):
            raise LlmError("bad_output", usage)
        return parse_output(content, usage)

    async def close(self) -> None:
        await self.client.aclose()


def create_llm(settings: Settings) -> LlmClient:
    """Picks the adapter from AI_PROVIDER."""
    if settings.AI_PROVIDER == "ollama":
        assert settings.OLLAMA_URL, "OLLAMA_URL is required when AI_PROVIDER is ollama"
        return OllamaLlmClient(settings.OLLAMA_URL, settings.OLLAMA_MODEL)
    if settings.AI_PROVIDER == "local":
        return MemoryLlmClient(usage=TokenUsage())
    return DisabledLlmClient()
