"""AI suggested replies and the monthly budget (F16 slice 1, D-227..D-233).

Every query is keyed by `ctx.business_id`. The suggestion flow follows docs/features/F16.md's check
order; each step stops the flow. Prompts and replies are never logged or stored (D-230): logs carry
ids, the error kind and token counts only.
"""

import datetime as dt
import logging
import uuid
from typing import Any, Literal

from sqlalchemy import select, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import Settings
from app.core.timeutil import now_ms
from app.db.models import AiUsage, Business, WhatsAppDirection, WhatsAppMessage
from app.deps import TenantContext
from app.errors import AppError
from app.integrations.llm import (
    AskRequest,
    AskTurn,
    LlmClient,
    LlmError,
    SuggestRequest,
    ThreadMessage,
    TokenUsage,
)
from app.modules.ai import schemas as s
from app.modules.ai.snapshot import SnapshotBuilder
from app.modules.audit import record_audit_safe
from app.modules.knowledge.service import KnowledgeService
from app.modules.knowledge.service import _stored as stored_knowledge
from app.modules.leads.service import LeadService
from app.modules.whatsapp.service import thread_conditions
from app.shared.lead_fields import js_len

log = logging.getLogger("simplecatch")

# D-229 (4): at most the last 20 messages of the thread go to the model.
THREAD_LIMIT = 20
# D-229 (5): suggestions per user per window (failed and refused requests count too).
RATE_LIMIT_MAX = 10
RATE_LIMIT_WINDOW_S = 60
# Slice 2: questions per user per window.
ASK_RATE_LIMIT_MAX = 10


def month_start(now: dt.datetime | None = None) -> dt.date:
    """The first day of the current UTC month (D-232 (1))."""
    today = (now or dt.datetime.now(dt.UTC)).astimezone(dt.UTC).date()
    return today.replace(day=1)


def period_label(period: dt.date) -> str:
    return f"{period.year:04d}-{period.month:02d}"


# JavaScript's `\s` (as `trim()` uses it): ASCII whitespace, NBSP, the Unicode spaces and the BOM.
_WS = (
    " \t\n\v\f\r"
    + "\u00a0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200a"
    + "\u2028\u2029\u202f\u205f\u3000\ufeff"
)


def _utf16_prefix(value: str, limit: int) -> str:
    """The longest prefix of `value` that is at most `limit` UTF-16 units."""
    units = 0
    for i, ch in enumerate(value):
        units += 2 if ord(ch) > 0xFFFF else 1
        if units > limit:
            return value[:i]
    return value


def cut_reply(reply: str, limit: int = s.AI_REPLY_MAX) -> str:
    """At most `limit` UTF-16 units (the composer's measure, like `js_len`), cut at the last
    whitespace before the limit, never mid-word (D-232 (3)). A single over-long word is cut hard."""
    reply = reply.strip(_WS)
    if js_len(reply) <= limit:
        return reply
    head = _utf16_prefix(reply, limit)
    if reply[len(head)] in _WS:  # the limit falls between words
        return head.rstrip(_WS)
    cut = max(head.rfind(c) for c in _WS)
    return (head[:cut] if cut > 0 else head).rstrip(_WS)


# The reservation (D-229 (3)): a row exists only when the business is still under its cap.
_RESERVE = text(
    """
    INSERT INTO ai_usage (business_id, period, suggestions) VALUES (:b, :p, 1)
    ON CONFLICT (business_id, period) DO UPDATE SET suggestions = ai_usage.suggestions + 1
    WHERE ai_usage.suggestions < :cap
    RETURNING suggestions
    """
)

# A failed call gives its unit back (never below 0) and still counts the tokens it used.
_RELEASE = text(
    """
    UPDATE ai_usage SET
        suggestions = GREATEST(suggestions - 1, 0),
        input_tokens = input_tokens + :i,
        output_tokens = output_tokens + :o
    WHERE business_id = :b AND period = :p
    """
)

_RECORD = text(
    """
    UPDATE ai_usage SET
        input_tokens = input_tokens + :i,
        output_tokens = output_tokens + :o
    WHERE business_id = :b AND period = :p
    """
)


# Slice 2 (D-235): the same reservation and release, on the questions counter.
_RESERVE_QUESTION = text(
    """
    INSERT INTO ai_usage (business_id, period, questions) VALUES (:b, :p, 1)
    ON CONFLICT (business_id, period) DO UPDATE SET questions = ai_usage.questions + 1
    WHERE ai_usage.questions < :cap
    RETURNING questions
    """
)

_RELEASE_QUESTION = text(
    """
    UPDATE ai_usage SET
        questions = GREATEST(questions - 1, 0),
        input_tokens = input_tokens + :i,
        output_tokens = output_tokens + :o
    WHERE business_id = :b AND period = :p
    """
)


class AiService:
    def __init__(self, db: AsyncSession, settings: Settings, llm: LlmClient | None = None) -> None:
        self.db = db
        self.settings = settings
        self.llm = llm

    async def _business(self, ctx: TenantContext) -> Business:
        return (await self.db.execute(select(Business).where(Business.id == ctx.business_id))).scalar_one()

    async def _used(self, ctx: TenantContext, period: dt.date) -> tuple[int, int]:
        """(suggestions, questions) reserved this month."""
        row = (
            await self.db.execute(
                select(AiUsage.suggestions, AiUsage.questions).where(
                    AiUsage.business_id == ctx.business_id, AiUsage.period == period
                )
            )
        ).one_or_none()
        return (row[0], row[1]) if row else (0, 0)

    # -- settings ---------------------------------------------------------------------------------

    async def overview(self, ctx: TenantContext) -> s.AiOverviewResponse:
        business = await self._business(ctx)
        period = month_start()
        suggestions, questions = await self._used(ctx, period)
        return s.AiOverviewResponse(
            settings=s.stored_settings(business.ai_settings),
            usage=s.AiUsageOut(
                used=suggestions,
                limit=self.settings.AI_MONTHLY_SUGGESTIONS,
                period=period_label(period),
                questions=s.AiQuestionsUsageOut(used=questions, limit=self.settings.AI_MONTHLY_QUESTIONS),
            ),
            available=self.settings.AI_PROVIDER != "off",
        )

    async def update_settings(
        self, ctx: TenantContext, data: s.UpdateAiSettingsRequest
    ) -> s.AiSettingsResponse:
        business = await self._business(ctx)
        before = s.stored_settings(business.ai_settings).model_dump()
        after = {"enabled": data.enabled, "tone": data.tone}
        changed = [k for k in ("enabled", "tone") if before[k] != after[k]]
        if changed or business.ai_settings != after:
            business.ai_settings = after
            business.updated_at = now_ms()
            await self.db.commit()
        if changed:
            # The changed field names only (D-232 (6)).
            await record_audit_safe(
                self.db,
                "ai.settings_updated",
                business_id=ctx.business_id,
                actor_user_id=ctx.user_id,
                entity_type="business",
                entity_id=ctx.business_id,
                metadata={"fields": changed},
            )
        return s.AiSettingsResponse(settings=s.AiSettingsOut(enabled=data.enabled, tone=data.tone))

    # -- suggested reply --------------------------------------------------------------------------

    async def _thread(self, ctx: TenantContext, contact_id: uuid.UUID) -> list[ThreadMessage]:
        """The last ≤ 20 messages of the lead's conversation, oldest first (the thread view's query)."""
        rows = (
            await self.db.execute(
                select(WhatsAppMessage.direction, WhatsAppMessage.body)
                .where(*thread_conditions(ctx.business_id, contact_id))
                .order_by(WhatsAppMessage.created_at.desc(), WhatsAppMessage.id.desc())
                .limit(THREAD_LIMIT)
            )
        ).all()
        return [
            ThreadMessage(role="customer" if d == WhatsAppDirection.IN else "business", text=b)
            for d, b in reversed(rows)
            if b and b.strip()
        ]

    async def _settle(self, sql: Any, ctx: TenantContext, period: dt.date, usage: TokenUsage) -> None:
        await self.db.execute(
            sql,
            {"b": ctx.business_id, "p": period, "i": usage.input_tokens, "o": usage.output_tokens},
        )
        await self.db.commit()

    async def suggest_reply(self, ctx: TenantContext, lead_id: str) -> s.SuggestReplyResponse:
        # Steps 1 (permission, rate limit) run in the route.
        # 2. The lead, through the business and the member's visibility: else 404.
        lead = await LeadService(self.db).find_visible(ctx, lead_id)
        business = await self._business(ctx)
        ai = s.stored_settings(business.ai_settings)
        # 3. Off for this business.
        if not ai.enabled:
            raise AppError("AI_DISABLED")
        # 4. Off for the platform.
        if self.settings.AI_PROVIDER == "off" or self.llm is None:
            raise AppError("AI_UNAVAILABLE")
        # 5. Nothing to answer.
        thread = await self._thread(ctx, lead.contact_id)
        form_message = (lead.message or "").strip() or None
        if not thread and not form_message:
            raise AppError("CONFLICT", s.M["nothingToAnswer"])
        # The month is computed once per request (a month boundary mid-request can't split it).
        period = month_start()
        # The request, built before reserving so nothing can fail between the reservation and the call.
        req = SuggestRequest(
            language="en" if business.language == "en" else "he",
            tone=ai.tone,
            business={
                **await KnowledgeService(self.db)._context(business, ctx),
                "knowledge": stored_knowledge(business.knowledge),
            },
            form_message=form_message,
            thread=thread,
        )
        lead_uuid = str(lead.id)
        # 6. Reserve one unit atomically and commit it before the call.
        cap = self.settings.AI_MONTHLY_SUGGESTIONS
        reserved = None
        if cap > 0:
            reserved = (
                await self.db.execute(_RESERVE, {"b": ctx.business_id, "p": period, "cap": cap})
            ).scalar_one_or_none()
        await self.db.commit()
        if reserved is None:
            log.info("ai quota reached", extra={"businessId": str(ctx.business_id)})
            raise AppError("AI_QUOTA_EXCEEDED")
        # 7. The call.
        try:
            result = await self.llm.suggest_reply(req)
        except Exception as err:
            usage = err.usage if isinstance(err, LlmError) else TokenUsage()
            await self._settle(_RELEASE, ctx, period, usage)
            log.warning(
                "ai suggestion failed",
                extra={
                    "businessId": str(ctx.business_id),
                    "leadId": lead_uuid,
                    "kind": err.kind if isinstance(err, LlmError) else "unexpected",
                    "errName": type(err).__name__,
                    "providerStatus": err.status if isinstance(err, LlmError) else None,
                    "inputTokens": usage.input_tokens,
                    "outputTokens": usage.output_tokens,
                },
            )
            raise AppError("AI_UNAVAILABLE") from None
        await self._settle(_RECORD, ctx, period, result.usage)
        log.info(
            "ai suggestion",
            extra={
                "businessId": str(ctx.business_id),
                "leadId": lead_uuid,
                "needsHuman": result.needs_human,
                "inputTokens": result.usage.input_tokens,
                "outputTokens": result.usage.output_tokens,
            },
        )
        # With needsHuman the model's text is discarded: the person answers (F16 contract).
        reply = "" if result.needs_human else cut_reply(result.reply)
        return s.SuggestReplyResponse(reply=reply, needsHuman=result.needs_human)

    # -- ask your business (slice 2) --------------------------------------------------------------

    async def _knowledge(self, ctx: TenantContext, business: Business) -> dict[str, Any]:
        """The business's knowledge and context (D-225), as for suggestions."""
        return {
            **await KnowledgeService(self.db)._context(business, ctx),
            "knowledge": stored_knowledge(business.knowledge),
        }

    async def ask(self, ctx: TenantContext, data: s.AiAskRequest) -> s.AiAskResponse:
        # Step 1 (permission, body, rate limit) runs in the route.
        business = await self._business(ctx)
        # 2. Off for this business (one switch for both slices).
        if not s.stored_settings(business.ai_settings).enabled:
            raise AppError("AI_DISABLED")
        # 3. Off for the platform.
        if self.settings.AI_PROVIDER == "off" or self.llm is None:
            raise AppError("AI_UNAVAILABLE")
        language: Literal["he", "en"] = "en" if business.language == "en" else "he"
        # 4. Reserve one question atomically and commit it before anything else.
        period = month_start()
        cap = self.settings.AI_MONTHLY_QUESTIONS
        reserved = None
        if cap > 0:
            reserved = (
                await self.db.execute(_RESERVE_QUESTION, {"b": ctx.business_id, "p": period, "cap": cap})
            ).scalar_one_or_none()
        await self.db.commit()
        if reserved is None:
            log.info("ai questions quota reached", extra={"businessId": str(ctx.business_id)})
            raise AppError("AI_QUOTA_EXCEEDED")
        # 5. The snapshot and the knowledge: on any failure, give the unit back, then the normal 500.
        try:
            req = AskRequest(
                language=language,
                business=await self._knowledge(ctx, business),
                snapshot=await SnapshotBuilder(self.db).build(ctx),
                question=data.question,
                history=[AskTurn(role=t.role, text=t.text) for t in data.history],
            )
        except Exception:
            await self.db.rollback()
            await self._settle(_RELEASE_QUESTION, ctx, period, TokenUsage())
            raise
        # 6. The call.
        try:
            result = await self.llm.ask(req)
        except Exception as err:
            usage = err.usage if isinstance(err, LlmError) else TokenUsage()
            await self._settle(_RELEASE_QUESTION, ctx, period, usage)
            log.warning(
                "ai question failed",
                extra={
                    "businessId": str(ctx.business_id),
                    "userId": str(ctx.user_id),
                    "kind": err.kind if isinstance(err, LlmError) else "unexpected",
                    "errName": type(err).__name__,
                    "providerStatus": err.status if isinstance(err, LlmError) else None,
                    "inputTokens": usage.input_tokens,
                    "outputTokens": usage.output_tokens,
                },
            )
            raise AppError("AI_UNAVAILABLE") from None
        await self._settle(_RECORD, ctx, period, result.usage)
        log.info(
            "ai question",
            extra={
                "businessId": str(ctx.business_id),
                "userId": str(ctx.user_id),
                "inputTokens": result.usage.input_tokens,
                "outputTokens": result.usage.output_tokens,
            },
        )
        return s.AiAskResponse(answer=cut_reply(result.answer, s.AI_ANSWER_MAX))
