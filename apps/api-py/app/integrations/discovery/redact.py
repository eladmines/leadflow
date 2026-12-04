"""Removes contact details before a post is stored or exported."""

import re

TEXT_MAX = 4000

_EMAIL = re.compile(r"[\w.+-]+@[\w-]+(\.[\w-]+)+")
_PHONE = re.compile(r"(?<!\d)(\+?\d[\d\-\s().]{7,}\d)(?!\d)")
_HANDLE = re.compile(r"(?<!\w)@[\w.]{2,}")


def redact(text: str) -> str:
    """Removes contact details before anything is stored: we only need what is being asked."""
    text = _EMAIL.sub("[…]", text)
    text = _PHONE.sub("[…]", text)
    text = _HANDLE.sub("[…]", text)
    return " ".join(text.replace("\x00", "").split())[:TEXT_MAX]
