"""Made-up posts for development and tests. Refused in production."""

from datetime import UTC, datetime
from typing import Any

from app.integrations.discovery.types import FetchResult, RawPost

DEMO_POSTS = (
    "היי, מחפשים אינסטלטור דחוף בתל אביב, יש נזילה מתחת לכיור. תודה!",
    "מישהו מכיר חשמלאי אמין בחיפה? צריך להחליף לוח חשמל בדירה",
    "מוכרים ספה במצב מצוין בנתניה, למכירה במחיר סמלי",
    "מחפשת צלמת לבר מצווה ברחובות בתחילת מרץ, אשמח להמלצות",
    "צריך הובלה קטנה מרמת גן לגבעתיים ביום שישי, מי יכול?",
    "בוקר טוב לכולם, איזה יום יפה היום",
    "Looking for a house cleaner in Herzliya, once a week. Any recommendations?",
    "ממליצים על קייטרינג לברית בפתח תקווה? כ-60 אורחים",
)

BATCH = 4


class DemoAdapter:
    key = "demo"

    def validate(self, config: dict[str, Any]) -> None:
        return None

    async def fetch(self, config: dict[str, Any], cursor: str | None) -> FetchResult:
        start = int(cursor or 0)
        now = datetime.now(UTC)
        posts = [
            RawPost(
                external_id=f"demo-{i}",
                url=f"https://example.com/demo/posts/{i}",
                text=DEMO_POSTS[i],
                posted_at=now,
            )
            for i in range(start, min(start + BATCH, len(DEMO_POSTS)))
        ]
        return FetchResult(posts=posts, cursor=str(start + len(posts)))
