"""Wish text rules for the Christmas wish tree (Play Zone).

check_wish() returns (clean_text, clean_name, error_code).
error_code is None when the wish is fine, otherwise one of:
  empty, long, contact, language, spam
The page turns these codes into a message in the visitor's language.
"""
import re
import unicodedata

MAX_TEXT = 140
MAX_NAME = 16

# Links, emails and phone numbers: blocked so nobody posts ads or personal contacts.
URL_RE = re.compile(r"(https?://|www\.|\b[a-z0-9-]+\.(com|net|org|io|kr|co|me|gg|ly|xyz|shop|link)\b)", re.I)
EMAIL_RE = re.compile(r"[\w.+-]+@[\w-]+\.[\w.]+")
# 010-1234-5678, +82 10 1234 5678, or 10+ digits in a row. Dates such as 2026.12.25 pass.
PHONE_RE = re.compile(r"\d{2,4}[\s\-.]\d{3,4}[\s\-.]\d{4}|\d{10,}")
REPEAT_RE = re.compile(r"(.)\1{7,}")

# Words checked inside a squashed copy of the text (spaces and symbols removed).
# Add more here; keep them lower case.
SQUASHED_WORDS = [
    "시발", "씨발", "씨빨", "ㅅㅂ", "ㅆㅂ", "병신", "ㅂㅅ", "개새끼", "개세끼", "좆", "존나", "졸라",
    "니애미", "느금마", "미친놈", "미친년", "썅", "꺼져", "섹스", "야동",
    "fuck", "fuk", "shit", "bitch", "cunt", "nigger", "nigga", "faggot", "porn", "asshole", "motherfucker",
    "죽어버려", "자살",
]
# Short English words checked as whole words only (so "class" or "Sussex" pass).
WHOLE_WORDS = ["ass", "sex", "dick", "cock", "pussy", "slut", "whore", "kys"]
WHOLE_RE = re.compile(r"\b(" + "|".join(WHOLE_WORDS) + r")\b", re.I)


def _clean(value, limit):
    if not isinstance(value, str):
        return ""
    value = unicodedata.normalize("NFC", value)
    # Drop control characters and invisible format characters, keep line breaks as spaces.
    value = "".join(ch for ch in value if unicodedata.category(ch)[0] != "C" or ch == "\n")
    value = re.sub(r"[ \t]+", " ", value)
    value = re.sub(r"\n{3,}", "\n\n", value).strip()
    return value if len(value) <= limit else value[: limit + 1]


def _squash(text):
    return re.sub(r"[\W_]+", "", text.lower())


def _bad_words(text):
    squashed = _squash(text)
    if any(word in squashed for word in SQUASHED_WORDS):
        return True
    return bool(WHOLE_RE.search(text))


def check_wish(text, name):
    text = _clean(text, MAX_TEXT)
    name = _clean(name, MAX_NAME).replace("\n", " ")
    if not text:
        return text, name, "empty"
    if len(text) > MAX_TEXT or len(name) > MAX_NAME:
        return text, name, "long"
    joined = text + " " + name
    if URL_RE.search(joined) or EMAIL_RE.search(joined) or PHONE_RE.search(joined):
        return text, name, "contact"
    if _bad_words(joined):
        return text, name, "language"
    if REPEAT_RE.search(joined):
        return text, name, "spam"
    return text, name, None
