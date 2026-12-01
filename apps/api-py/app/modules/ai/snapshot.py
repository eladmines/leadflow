"""The "ask your business" snapshot (F16 slice 2, D-233): aggregates only, built per question.

Every query is keyed by `ctx.business_id`, and everything is computed at one `now`. The 7/30/90-day
windows reuse `ReportService.summary` (rolling windows, as on the Reports page), copying only the
listed fields. **Never** put names, phones, emails, addresses, message/note text, quote titles or
items, task titles, member names, attribution names (UTM, referrer, campaign, ad headline) or ids
here; stage names (the business's own labels) are allowed.
"""

import datetime as dt
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.timezone import add_days_to, date_in_zone, zoned_time_to_utc
from app.db.models import (
    Appointment,
    AppointmentStatus,
    Business,
    Lead,
    PipelineStage,
    Quote,
    QuoteStatus,
    Task,
    TaskStatus,
)
from app.deps import TenantContext
from app.modules.quotes.value import agorot_to_shekels, quote_total
from app.modules.reports.service import REPORT_RANGES, ReportService, _tz

SNAPSHOT_VERSION = 1
_WINDOW_KEYS = {7: "last7Days", 30: "last30Days", 90: "last90Days"}
_DAY = dt.timedelta(days=1)


def _weekday(ymd: str) -> str:
    """English weekday name of a `YYYY-MM-DD` (the model translates)."""
    return dt.date.fromisoformat(ymd).strftime("%A")


def window_from_summary(summary: dict[str, Any], days: int, frm: str, to: str) -> dict[str, Any]:
    """The listed fields of `ReportService.summary`, nothing else (no ids, no attribution)."""
    stages = summary["byStage"]
    return {
        "days": days,
        "from": frm,
        "to": to,
        "leads": {"count": summary["leads"]["current"], "previousPeriodCount": summary["leads"]["previous"]},
        "bySource": {row["source"]: row["count"] for row in summary["bySource"]},
        "byStage": [{"stage": st["name"], "kind": st["kind"], "leads": st["count"]} for st in stages],
        "won": {
            "leads": sum(st["count"] for st in stages if st["kind"] == "WON"),
            "value": summary["wonValue"],
        },
        "lost": sum(st["count"] for st in stages if st["kind"] == "LOST"),
        "closeRate": summary["closeRate"],
        "openValue": summary["openValue"],
    }


class SnapshotBuilder:
    def __init__(self, db: AsyncSession) -> None:
        self.db = db

    async def _quotes(self, ctx: TenantContext, *conds: Any) -> list[tuple[QuoteStatus, int]]:
        rows = await self.db.execute(
            select(Quote.status, Quote.items, Quote.discount, Quote.vat_rate).where(
                Quote.business_id == ctx.business_id, *conds
            )
        )
        return [(status, quote_total(items, discount, vat)) for status, items, discount, vat in rows]

    async def build(self, ctx: TenantContext, now: dt.datetime | None = None) -> dict[str, Any]:
        now = now or dt.datetime.now(dt.UTC)
        timezone = (
            await self.db.execute(select(Business.timezone).where(Business.id == ctx.business_id))
        ).scalar_one()
        tz = _tz(timezone)
        tz_name = str(tz.key)
        today = date_in_zone(now, tz_name)

        # The rolling windows: the Reports summary for the same `now`, plus the quotes accepted in them.
        windows: dict[str, Any] = {}
        reports = ReportService(self.db)
        for days in REPORT_RANGES:
            summary = await reports.summary(ctx, days, now)
            frm = now - days * _DAY
            window = window_from_summary(summary, days, date_in_zone(frm, tz_name), today)
            accepted = await self._quotes(
                ctx,
                Quote.status == QuoteStatus.ACCEPTED,
                Quote.decided_at >= frm,
                Quote.decided_at < now,
            )
            window["acceptedQuotes"] = {
                "count": len(accepted),
                "total": agorot_to_shekels(sum(t for _, t in accepted)),
            }
            windows[_WINDOW_KEYS[days]] = window

        # The pipeline now: every lead by its current stage, in stage order (stages exist: the
        # summary above made sure of it).
        stages = (
            await self.db.execute(
                select(PipelineStage.id, PipelineStage.name, PipelineStage.kind)
                .where(PipelineStage.business_id == ctx.business_id)
                .order_by(PipelineStage.position.asc())
            )
        ).all()
        per_stage = dict(
            (
                await self.db.execute(
                    select(Lead.stage_id, func.count())
                    .where(Lead.business_id == ctx.business_id)
                    .group_by(Lead.stage_id)
                )
            ).all()
        )
        pipeline = [
            {"stage": name, "kind": kind.value, "leads": per_stage.get(sid, 0)} for sid, name, kind in stages
        ]

        # Every quote now, by status (whole shekels, rounded once per status).
        by_status: dict[str, dict[str, int]] = {}
        all_quotes = await self._quotes(ctx)
        for status in QuoteStatus:
            totals = [t for st, t in all_quotes if st == status]
            by_status[status.value] = {"count": len(totals), "total": agorot_to_shekels(sum(totals))}

        # Requested or confirmed appointments on the 7 local days from today, zeros included.
        days7 = [add_days_to(today, i) for i in range(7)]
        starts = (
            (
                await self.db.execute(
                    select(Appointment.starts_at).where(
                        Appointment.business_id == ctx.business_id,
                        Appointment.status.in_([AppointmentStatus.REQUESTED, AppointmentStatus.CONFIRMED]),
                        Appointment.starts_at >= zoned_time_to_utc(today, "00:00", tz_name),
                        Appointment.starts_at < zoned_time_to_utc(add_days_to(today, 7), "00:00", tz_name),
                    )
                )
            )
            .scalars()
            .all()
        )
        per_day = dict.fromkeys(days7, 0)
        for at in starts:
            d = date_in_zone(at, tz_name)
            if d in per_day:
                per_day[d] += 1

        open_tasks, overdue = (
            await self.db.execute(
                select(
                    func.count(),
                    func.count().filter(Task.due_at < now),
                ).where(Task.business_id == ctx.business_id, Task.status == TaskStatus.OPEN)
            )
        ).one()

        local_now = now.astimezone(tz)
        return {
            "version": SNAPSHOT_VERSION,
            "currency": "ILS",
            "today": {
                "date": today,
                "weekday": _weekday(today),
                "time": local_now.strftime("%H:%M"),
                "timezone": tz_name,
            },
            "windows": windows,
            "pipeline": pipeline,
            "quotes": {"byStatus": by_status},
            "appointments": {
                "next7Days": {
                    "total": sum(per_day.values()),
                    "byDay": [{"date": d, "weekday": _weekday(d), "count": c} for d, c in per_day.items()],
                }
            },
            "tasks": {"open": open_tasks, "overdue": overdue},
        }
