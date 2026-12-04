"""F36: keyword classification, Hebrew and English. It is the local adapter, the cheap filter in
front of a real model, and the fallback when the model is off, failing or over its daily budget."""

import re

from app.integrations.llm.types import Classification

# Wording of someone looking for a provider.
_INTENT = re.compile(
    r"(מחפש|מחפשת|מחפשים|צריך|צריכה|צריכים|דרוש|דרושה|מישהו מכיר|מישהי מכירה|מכירים|ממליצים על"
    r"|המלצה ל|המלצות ל|המלצה על|המלצות על|אשמח להמלצ|מחפשות"
    r"|מי יכול|מי מכיר|הצעת מחיר|looking for|need an?\b|can anyone recommend"
    r"|any recommendations?|recommendations? for|who can)",
    re.IGNORECASE,
)
# Adverts and job or second-hand posts, which use some of the same words.
_NOT_A_REQUEST = re.compile(
    r"(לא רלוונטי|למכירה|מוסרים|אנחנו מציעים|אני מציע|מבצע|לפרטים התקשרו|דרושים עובדים|for sale|we offer)",
    re.IGNORECASE,
)

# Industry code → words that name the trade. Industries without words here need the model.
CATEGORY_WORDS: dict[str, tuple[str, ...]] = {
    "plumber": ("אינסטלטור", "אינסטלציה", "נזילה", "סתימה", "דוד שמש", "plumber"),
    "electrician": ("חשמלאי", "קצר בבית", "לוח חשמל", "electrician"),
    "renovation": (
        "שיפוצניק",
        "שיפוץ",
        "קבלן",
        "ריצוף",
        "renovation",
        "contractor",
        "צבעי",
        "צביעת",
        "painter",
    ),
    "hvac": ("מזגן", "מיזוג", "air condition"),
    "locksmith": ("מנעולן", "פורץ מנעולים", "locksmith"),
    "carpentry": ("נגר", "ארון מטבח", "carpenter"),
    "cleaning": ("ניקיון", "מנקה", "cleaner", "cleaning"),
    "moving": ("הובלה", "הובלות", "מובילים", "movers", "moving company"),
    "gardening": ("גנן", "גינון", "gardener"),
    "pestcontrol": ("מדביר", "הדברה", "ג׳וקים", "pest control"),
    "handyman": ("הנדימן", "handyman"),
    "security": ("מצלמות אבטחה", "אזעקה", "security camera"),
    "solar": ("סולארי", "פאנלים", "solar"),
    "photo": ("צלם", "צלמת", "photographer", "צלם וידאו", "videographer"),
    "events": ("די ג'יי", "די-ג'יי", "דיג'יי", "דיגיי", "תקליטן", " dj "),
    "catering": ("קייטרינג", "catering"),
    "weddings": (
        "מנהל אירוע",
        "מנהלת אירוע",
        "מפיק אירוע",
        "מפיקת אירוע",
        "הפקת אירוע",
        "הפקת חינה",
        "מפיק חינה",
        "מסיבת רווקות",
        "event planner",
        "wedding planner",
    ),
    "venue": ("אולם אירועים", "גן אירועים", "אולם לאירוע", "מקום לאירוע", "מקום לחינה", "event venue"),
    "florist": ("זר כלה", "עיצוב פרחים", "פרחים לאירוע", "florist"),
    "rentals": ("השכרת ציוד", "השכרת כסאות", "השכרת שולחנות"),
    "bartender": ("ברמן", "בר נייד", "bartender"),
    "nails": ("קוסמטיקאית", "לק ג׳ל", "מניקוריסטית", "nail tech", "מאפרת", "איפור כלה", "makeup artist"),
    "beauty": ("ספרית", "תספורת", "hairdresser", "ברבר", "ספר לגברים", "barber"),
    "tutoring": ("מורה פרטי", "מורה פרטית", "שיעורים פרטיים", "tutor"),
    "driving": ("מורה נהיגה", "מורה לנהיגה", "driving instructor"),
    "garage": ("מוסך", "מכונאי", "mechanic"),
    "accounting": ("רואה חשבון", "הנהלת חשבונות", "accountant"),
    "law": ("עורך דין", "עורכת דין", "lawyer"),
    "realestate": ("מתווך", "תיווך", "real estate agent"),
    "graphic": ("מעצב גרפי", "מעצבת גרפית", "לוגו", "graphic designer"),
    "marketing": ("קידום ממומן", "משווק דיגיטלי", "marketing agency"),
    "it": ("טכנאי מחשבים", "מחשב לא נדלק", "computer technician"),
    "pets": ("דוגווקר", "מאלף כלבים", "dog walker"),
    "studio": (
        "מאמן כושר",
        "מאמנת כושר",
        "personal trainer",
    ),
    "kids": (
        "בייביסיטר",
        "מטפלת לתינוק",
        "babysitter",
    ),
}

# City code → how it is written in posts.
CITY_WORDS: dict[str, tuple[str, ...]] = {
    "jerusalem": ("ירושלים", "jerusalem"),
    "tel_aviv": ("תל אביב", "תל־אביב", 'ת"א', "tel aviv"),
    "haifa": ("חיפה", "haifa"),
    "rishon": ("ראשון לציון", 'ראשל"צ', "rishon"),
    "petah_tikva": ("פתח תקווה", "פתח תקוה", 'פ"ת', "petah tikva"),
    "ashdod": ("אשדוד", "ashdod"),
    "netanya": ("נתניה", "netanya"),
    "beer_sheva": ("באר שבע", 'ב"ש', "beer sheva"),
    "bnei_brak": ("בני ברק", "bnei brak"),
    "holon": ("חולון", "holon"),
    "ramat_gan": ("רמת גן", 'ר"ג', "ramat gan"),
    "ashkelon": ("אשקלון", "ashkelon"),
    "rehovot": ("רחובות", "rehovot"),
    "bat_yam": ("בת ים", "bat yam"),
    "herzliya": ("הרצליה", "herzliya"),
    "kfar_saba": ("כפר סבא", "kfar saba"),
    "hadera": ("חדרה", "hadera"),
    "modiin": ("מודיעין", "modiin"),
    "raanana": ("רעננה", "raanana"),
    "givatayim": ("גבעתיים", "givatayim"),
    "hod_hasharon": ("הוד השרון", "hod hasharon"),
    "nahariya": ("נהריה", "nahariya"),
    "afula": ("עפולה", "afula"),
    "tiberias": ("טבריה", "tiberias"),
    "eilat": ("אילת", "eilat"),
}


# People type the same Hebrew word with different dashes and apostrophes.
_SAME = str.maketrans(
    {**dict.fromkeys("־‐‑–—", "-"), **dict.fromkeys("׳’‘`´", "'"), **dict.fromkeys("״“”", '"')}
    | dict.fromkeys(".,!?:;()\n", " ")
)


def normalize(text: str) -> str:
    """For comparing only: lower case, one kind of dash and quote, punctuation as spaces."""
    return text.lower().translate(_SAME)


def has_intent(text: str) -> bool:
    """Worth classifying at all: the wording of a request, and not an obvious advert."""
    return bool(_INTENT.search(text)) and not _NOT_A_REQUEST.search(text)


def _first(text: str, table: dict[str, tuple[str, ...]]) -> str | None:
    """The code whose longest word appears (so "צלם וידאו" beats "צלם")."""
    plain = f" {normalize(text)} "
    found = [(len(w), code) for code, words in table.items() for w in words if normalize(w) in plain]
    return max(found)[1] if found else None


def classify_by_rules(text: str) -> Classification:
    is_request = has_intent(text)
    category = _first(text, CATEGORY_WORDS)
    plain = f" {normalize(text)} "
    named = [c for c, words in CATEGORY_WORDS.items() if any(normalize(w) in plain for w in words)]
    # The longest word's trade first (so it is the one shown as the main one).
    categories = tuple(sorted(named, key=lambda c: c != category))
    return Classification(
        is_request=is_request,
        category=category,
        categories=categories,
        city=_first(text, CITY_WORDS),
        confidence=0.7 if is_request and category else 0.3,
    )
