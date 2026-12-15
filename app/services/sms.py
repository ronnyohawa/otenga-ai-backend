"""SMS through Africa's Talking (https://africastalking.com).

API details follow the official SDK (github.com/AfricasTalkingLtd/africastalking-python):
POST {base}/version1/messaging, form fields username/to/message/bulkSMSMode/from,
headers apiKey + Accept: application/json; base is api.sandbox.africastalking.com
when the username is "sandbox".
"""

import logging
import math
import re
import unicodedata
from dataclasses import dataclass

import httpx

from app.config import get_settings
from app.http import get_client

log = logging.getLogger("otenga.sms")

PHONE_RE = re.compile(r"^\+\d{1,3}\d{3,}$")  # same rule as the official SDK
MAX_CHARS = 459  # 3 SMS segments of GSM-7 text


class SmsError(Exception):
    pass


def is_configured() -> bool:
    s = get_settings()
    return bool(s.at_username and s.at_api_key)


def base_url() -> str:
    domain = "sandbox.africastalking.com" if get_settings().at_username == "sandbox" else "africastalking.com"
    return f"https://api.{domain}/version1/messaging"


def normalize_phone(raw: str) -> str:
    """Return an E.164 number (+254712345678) or raise ValueError.

    Accepts +254712345678, 254712345678, 00254712345678 and local 0712345678
    (local numbers get SMS_DEFAULT_COUNTRY_CODE).
    """
    s = re.sub(r"[\s\-().]", "", raw or "")
    cc = get_settings().sms_default_country_code
    if s.startswith("00"):
        s = "+" + s[2:]
    elif s.startswith("0"):
        s = f"+{cc}{s[1:]}"
    elif s.isdigit() and s.startswith(cc):
        s = "+" + s
    digits = s[1:]
    if not PHONE_RE.match(s) or not 8 <= len(digits) <= 15:
        raise ValueError("Enter a valid phone number, e.g. +254712345678 or 0712345678")
    return s


# Characters that would force the whole SMS into UCS-2 (70 chars per segment instead of 160)
_REPLACE = {
    "–": "-", "—": "-", "−": "-", "‘": "'", "’": "'", "“": '"', "”": '"',
    "…": "...", "°": " deg ", "³": "3", "²": "2", "×": "x", "•": "-",
    "µ": "u", "≤": "<=", "≥": ">=", "→": "->", " ": " ",
    # GSM-7 extension characters count as two; avoid them
    "[": "(", "]": ")", "{": "(", "}": ")", "~": "-", "^": "", "|": "/", "\\": "/", "€": "EUR",
}
_GSM_BASIC = set(
    "@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞ"
    "ÆæßÉ !\"#¤%&'()*+,-./0123456789:;<=>?¡ABCDEFGHIJKLMNOPQRSTUVWXYZ"
    "ÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà"
)


def to_gsm(text: str) -> str:
    """Make text safe for cheap GSM-7 SMS: swap fancy punctuation, drop emoji, tidy spaces."""
    out = []
    for ch in text:
        ch = _REPLACE.get(ch, ch)
        if all(c in _GSM_BASIC for c in ch):
            out.append(ch)
            continue
        plain = unicodedata.normalize("NFKD", ch).encode("ascii", "ignore").decode()
        out.append("".join(c for c in plain if c in _GSM_BASIC))
    text = re.sub(r"[ \t]+", " ", "".join(out))
    text = re.sub(r" +([.,;:!?])", r"\1", text)  # e.g. a space left before a full stop by a removed emoji
    return text.replace(" \n", "\n").strip()


def segments(text: str) -> int:
    n = len(text)
    return 1 if n <= 160 else math.ceil(n / 153)


def fit(text: str, limit: int = MAX_CHARS) -> str:
    if len(text) <= limit:
        return text
    cut = text[: limit - 3].rsplit(" ", 1)[0].rstrip(",.;:-")
    return cut + "..."


@dataclass
class SendResult:
    ok: bool
    status: str  # Africa's Talking's recipient status, e.g. "Success"
    message_id: str | None
    cost: str | None
    error: str | None


async def send(to: str, message: str) -> SendResult:
    """Send one SMS. Never raises for delivery problems; returns ok=False with the reason."""
    s = get_settings()
    if not is_configured():
        raise SmsError("SMS is not configured: set AT_USERNAME and AT_API_KEY")
    data = {"username": s.at_username, "to": to, "message": message, "bulkSMSMode": 1}
    if s.at_sender_id:
        data["from"] = s.at_sender_id
    try:
        res = await get_client().post(
            base_url(), data=data, headers={"apiKey": s.at_api_key, "Accept": "application/json"}
        )
    except httpx.HTTPError as err:
        return SendResult(False, "NetworkError", None, None, f"Could not reach Africa's Talking: {err}")

    if res.status_code >= 400:
        # e.g. 401 "The supplied authentication is invalid"
        return SendResult(False, f"HTTP {res.status_code}", None, None, res.text[:300] or f"HTTP {res.status_code}")
    try:
        recipients = res.json()["SMSMessageData"]["Recipients"]
        summary = res.json()["SMSMessageData"].get("Message")
    except (ValueError, KeyError, TypeError):
        return SendResult(False, "BadResponse", None, None, f"Unexpected response: {res.text[:300]}")
    if not recipients:
        # Africa's Talking explains in Message, e.g. "InvalidSenderId"
        return SendResult(False, "Rejected", None, None, summary or "No recipients accepted")
    r = recipients[0]
    code = r.get("statusCode")
    accepted = code in (100, 101, 102)  # processed, sent, queued
    return SendResult(
        ok=accepted, status=str(r.get("status")), message_id=r.get("messageId"), cost=r.get("cost"),
        error=None if accepted else f"{r.get('status')} (code {code})",
    )


# Delivery report statuses -> our status
DELIVERY_STATUS = {
    "Success": "delivered",
    "Sent": "sent", "Submitted": "sent", "Buffered": "sent",
    "Failed": "failed", "Rejected": "failed",
}
