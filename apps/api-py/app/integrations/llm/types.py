"""The LLM behind AI suggested replies (F16, D-227, D-233). Implementations never log prompts or
replies (D-230) and never put provider text in an error."""

from dataclasses import dataclass, field
from typing import Any, Literal, Protocol

ThreadRole = Literal["customer", "business"]

LlmErrorKind = Literal[
    "timeout",
    "connection",
    "status",  # the provider answered with an HTTP error
    "max_tokens",  # the reply didn't fit in the output bound
    "bad_output",  # the reply wasn't the JSON we asked for
    "disabled",  # AI_PROVIDER=off
]


@dataclass(frozen=True)
class ThreadMessage:
    role: ThreadRole
    text: str


@dataclass(frozen=True)
class SuggestRequest:
    """Everything the model sees, and only this business's data (D-230).

    `business` is the business's knowledge and context (D-225: name, phone, address, hours,
    services, description, FAQ, policies). `thread` is the last ≤ 20 messages, oldest first.
    """

    language: Literal["he", "en"]
    tone: Literal["friendly", "formal"]
    business: dict[str, Any]
    form_message: str | None
    thread: list[ThreadMessage] = field(default_factory=list)


AskRole = Literal["user", "assistant"]


@dataclass(frozen=True)
class AskTurn:
    role: AskRole
    text: str


@dataclass(frozen=True)
class AskRequest:
    """Slice 2 (D-233): a question about the business. `snapshot` holds aggregates only (no PII);
    `business` is the knowledge and context, as for suggestions. Only this business's data."""

    language: Literal["he", "en"]
    business: dict[str, Any]
    snapshot: dict[str, Any]
    question: str
    history: list[AskTurn] = field(default_factory=list)


@dataclass(frozen=True)
class TokenUsage:
    input_tokens: int = 0
    output_tokens: int = 0


@dataclass(frozen=True)
class SuggestResult:
    reply: str
    needs_human: bool
    usage: TokenUsage = field(default_factory=TokenUsage)


@dataclass(frozen=True)
class AskResult:
    answer: str
    usage: TokenUsage = field(default_factory=TokenUsage)


@dataclass(frozen=True)
class ClassifyRequest:
    """F36: one public post, already redacted, and the codes the answer must come from."""

    text: str
    categories: tuple[str, ...]
    cities: tuple[str, ...]


@dataclass(frozen=True)
class Classification:
    is_request: bool  # someone is looking to buy or hire a service
    category: str | None
    city: str | None
    confidence: float  # 0..1
    # Every service asked for, the main one first (D-252); `category` is that first one.
    categories: tuple[str, ...] = ()

    def __post_init__(self) -> None:
        if not self.categories and self.category:
            object.__setattr__(self, "categories", (self.category,))


class LlmError(Exception):
    """A failed suggestion. Carries a kind (and the tokens used, if any), never provider text."""

    def __init__(
        self, kind: LlmErrorKind, usage: TokenUsage | None = None, status: int | None = None
    ) -> None:
        self.kind = kind
        self.usage = usage or TokenUsage()
        self.status = status
        super().__init__(kind)


class LlmClient(Protocol):
    async def suggest_reply(self, req: SuggestRequest) -> SuggestResult: ...

    async def ask(self, req: AskRequest) -> AskResult: ...

    async def classify_post(self, req: ClassifyRequest) -> Classification: ...

    async def close(self) -> None: ...
