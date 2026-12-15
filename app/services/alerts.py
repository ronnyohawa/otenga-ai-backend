"""Daily farm alerts: high disease/pest risk and weather extremes, texted once per event.

Thresholds (approximate, adjust here):
- heavy rain: 30 mm or more in a day, next 3 days
- heat: maximum temperature 35 C or more, next 3 days
- frost: minimum temperature 2 C or less, next 3 days
- dry spell: under 5 mm of rain over 7 days, for rain-fed farms with a growing crop
- disease/pest: "high" risk from the disease model
"""

import logging
import uuid
from dataclasses import asdict, dataclass
from datetime import date, datetime, timedelta, timezone
from typing import Any

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.config import get_settings
from app.models import AlertRun, Crop, Farm, FarmAlert, SmsMessage, User
from app.services import crops as crop_model
from app.services import disease, sms, weather

log = logging.getLogger("otenga.alerts")

HEAVY_RAIN_MM = 30
HEAT_C = 35
FROST_C = 2
DRY_SPELL_MM = 5
REPEAT_AFTER_DAYS = 7  # the same alert is not repeated within this many days


@dataclass
class Candidate:
    kind: str
    key: str
    severity: str
    title: str
    message: str  # full text for the app
    sms_line: str  # short version for SMS
    starts_on: date | None = None
    ends_on: date | None = None


def _d(s: str) -> date:
    return date.fromisoformat(s[:10])


def _fmt(d: date) -> str:
    return f"{d.day} {d.strftime('%b')}"


def _span(days: list[date]) -> str:
    a, b = days[0], days[-1]
    if a == b:
        return _fmt(a)
    if (a.year, a.month) == (b.year, b.month):
        return f"{a.day}-{b.day} {a.strftime('%b')}"
    return f"{_fmt(a)}-{_fmt(b)}"


async def candidates(db: Session, farm: Farm) -> list[Candidate]:
    """Everything worth warning this farm about in the coming days."""
    out: list[Candidate] = []
    fc = await weather.forecast(farm.latitude, farm.longitude, 7)
    days = fc["days"]
    soon = days[:3]

    wet = [(d, x["precipitation_mm"]) for x in soon if (d := _d(x["date"])) and (x["precipitation_mm"] or 0) >= HEAVY_RAIN_MM]
    if wet:
        top = max(mm for _, mm in wet)
        dates = [d for d, _ in wet]
        out.append(Candidate(
            "heavy_rain", f"heavy_rain:{dates[0]}", "high" if top >= 50 else "medium",
            f"Heavy rain {_span(dates)}",
            f"Up to {top:.0f} mm of rain is forecast on {_span(dates)}. Clear drains and furrows, avoid spraying or "
            "applying fertiliser just before the rain, and protect harvested produce.",
            f"Heavy rain up to {top:.0f} mm {_span(dates)}: clear drains, don't spray or top-dress before it.",
            dates[0], dates[-1]))

    hot = [(d, x["temp_max_c"]) for x in soon if (d := _d(x["date"])) and (x["temp_max_c"] or -99) >= HEAT_C]
    if hot:
        top = max(t for _, t in hot)
        dates = [d for d, _ in hot]
        out.append(Candidate(
            "heat", f"heat:{dates[0]}", "high" if top >= 38 else "medium", f"Very hot {_span(dates)}",
            f"Temperatures up to {top:.0f} °C are forecast on {_span(dates)}. Water early in the morning or "
            "evening, mulch to keep soil moist, and give animals shade and water.",
            f"Heat up to {top:.0f} C {_span(dates)}: water morning/evening, mulch, shade animals.",
            dates[0], dates[-1]))

    cold = [(d, x["temp_min_c"]) for x in soon if (d := _d(x["date"])) and (x["temp_min_c"] if x["temp_min_c"] is not None else 99) <= FROST_C]
    if cold:
        low = min(t for _, t in cold)
        dates = [d for d, _ in cold]
        out.append(Candidate(
            "frost", f"frost:{dates[0]}", "high", f"Frost risk {_span(dates)}",
            f"Night temperatures down to {low:.0f} °C are forecast on {_span(dates)}, so frost is possible. "
            "Cover seedlings and tender crops overnight and irrigate the evening before if you can.",
            f"Frost risk, down to {low:.0f} C {_span(dates)}: cover seedlings overnight.",
            dates[0], dates[-1]))

    growing = db.scalars(select(Crop).where(Crop.farm_id == farm.id, Crop.status.in_(["planned", "growing"]))).all()
    rainfed = (farm.irrigation or "none") not in crop_model.IRRIGATED
    week_rain = sum(x["precipitation_mm"] or 0 for x in days)
    if rainfed and any(c.status == "growing" for c in growing) and len(days) >= 7 and week_rain < DRY_SPELL_MM:
        out.append(Candidate(
            "dry_spell", "dry_spell", "medium", "Dry week ahead",
            f"Only {week_rain:.0f} mm of rain is forecast over the next 7 days. Mulch to keep moisture in, weed to "
            "cut competition for water, and water young or flowering crops if you can.",
            f"Dry week: only {week_rain:.0f} mm rain forecast. Mulch, weed, water young crops if possible.",
            _d(days[0]["date"]), _d(days[-1]["date"])))

    if growing:
        risk = await disease.risks(farm.latitude, farm.longitude, [c.crop for c in growing])
        for r in risk["risks"]:
            if r["risk"] != "high":
                continue
            dates = [_d(x) for x in r["favourable_days"]]
            crops = ", ".join(r["crops"])
            when = _span(dates) if dates else "this week"
            out.append(Candidate(
                r["type"], f"{r['type']}:{r['id']}", "high",
                f"{r['name']} risk high on {crops}",
                f"The weather {when} strongly favours {r['name'].lower()} on your {crops}. {r['advice']}",
                f"{r['name']} risk HIGH on {crops} {when}: {first_step(r['advice'])}.",
                dates[0] if dates else None, dates[-1] if dates else None))
    order = {"high": 0, "medium": 1}
    out.sort(key=lambda c: order.get(c.severity, 2))
    return out


def first_step(advice: str) -> str:
    """The first instruction of a piece of advice, for SMS: drops '(e.g. ...)' asides before cutting at ';' or '.'."""
    import re

    text = re.sub(r"\s*\((?:e\.g\.|i\.e\.)[^)]*\)", "", advice)
    return re.split(r"[;.]", text, maxsplit=1)[0].strip()


def already_alerted(db: Session, farm_id: str, key: str) -> bool:
    since = datetime.now(timezone.utc) - timedelta(days=REPEAT_AFTER_DAYS)
    return db.scalars(select(FarmAlert.id).where(
        FarmAlert.farm_id == farm_id, FarmAlert.key == key, FarmAlert.created_at >= since)).first() is not None


def compose_sms(farm: Farm, items: list[Candidate]) -> str:
    head = f"Otenga AI alert - {farm.name}:\n"
    tail = "\nStop alerts: Otenga app"
    lines = [f"{i}) {c.sms_line}" for i, c in enumerate(items, start=1)]
    body = "\n".join(lines)
    room = sms.MAX_CHARS - len(head) - len(tail)
    while len(sms.to_gsm(body)) > room and len(lines) > 1:  # drop the least urgent items first
        lines.pop()
        body = "\n".join(lines)
    return sms.to_gsm(head + sms.fit(sms.to_gsm(body), room) + tail)


def can_text(owner: User | None) -> bool:
    return bool(owner and owner.phone_number and owner.sms_enabled and owner.sms_alerts_enabled and sms.is_configured())


async def check_farm(db: Session, farm: Farm, send_sms: bool = True) -> dict[str, Any]:
    """Raise new alerts for one farm, store them, and text them in one SMS. Returns what happened."""
    found = await candidates(db, farm)
    new = [c for c in found if not already_alerted(db, farm.id, c.key)]
    owner = db.get(User, farm.owner_id)
    msg = None
    if new and send_sms and can_text(owner):
        text = compose_sms(farm, new)
        msg = SmsMessage(user_id=owner.id, farm_id=farm.id, to=owner.phone_number, topic="alerts",
                         body=text, segments=sms.segments(text), status="queued")
        db.add(msg)
        db.flush()
    for c in new:
        db.add(FarmAlert(farm_id=farm.id, user_id=farm.owner_id, kind=c.kind, key=c.key, severity=c.severity,
                         title=c.title, message=c.message, starts_on=c.starts_on, ends_on=c.ends_on,
                         sms_message_id=msg.id if msg else None))
    db.commit()
    if msg is not None:
        result = await sms.send(msg.to, msg.body)
        msg.status = "sent" if result.ok else "failed"
        msg.provider_status, msg.provider_message_id = result.status, result.message_id
        msg.cost, msg.error = result.cost, result.error
        db.commit()
    return {"farm_id": farm.id, "found": len(found), "new": len(new),
            "sms": None if msg is None else {"id": msg.id, "status": msg.status, "error": msg.error}}


async def preview(db: Session, farm: Farm) -> dict[str, Any]:
    """What the daily check would raise for this farm today, without storing or sending anything."""
    found = await candidates(db, farm)
    owner = db.get(User, farm.owner_id)
    items = [asdict(c) | {"already_alerted": already_alerted(db, farm.id, c.key)} for c in found]
    new = [c for c in found if not already_alerted(db, farm.id, c.key)]
    return {
        "farm_id": farm.id,
        "alerts": items,
        "sms_preview": compose_sms(farm, new) if new else None,
        "would_text": bool(new) and can_text(owner),
        "thresholds": {"heavy_rain_mm_per_day": HEAVY_RAIN_MM, "heat_max_c": HEAT_C, "frost_min_c": FROST_C,
                       "dry_week_rain_mm": DRY_SPELL_MM, "repeat_after_days": REPEAT_AFTER_DAYS},
    }


def _local_today() -> date:
    from zoneinfo import ZoneInfo

    return datetime.now(ZoneInfo(get_settings().alerts_timezone)).date()


async def run_all(db: Session, force: bool = False) -> dict[str, Any]:
    """Check every farm once. Without force, only the first run of the (local) day does anything."""
    today = _local_today()
    run = AlertRun(run_date=today.isoformat() if not force else f"{today}/forced-{uuid.uuid4().hex[:8]}")
    db.add(run)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        return {"skipped": True, "reason": f"Alerts already ran for {today}"}

    cap = get_settings().alerts_max_sms_per_run
    farms = db.scalars(select(Farm).order_by(Farm.created_at)).all()
    for farm in farms:
        try:
            result = await check_farm(db, farm, send_sms=run.sms_sent + run.sms_failed < cap)
        except Exception as err:  # one farm's problem must not stop the others
            db.rollback()
            log.warning("Alert check failed for farm %s: %s", farm.id, err)
            continue
        run.farms_checked += 1
        run.alerts_created += result["new"]
        if result["sms"]:
            if result["sms"]["status"] == "sent":
                run.sms_sent += 1
            else:
                run.sms_failed += 1
        db.commit()
    run.finished_at = datetime.now(timezone.utc)
    db.commit()
    summary = {"skipped": False, "run_date": run.run_date, "farms": len(farms), "farms_checked": run.farms_checked,
               "alerts_created": run.alerts_created, "sms_sent": run.sms_sent, "sms_failed": run.sms_failed}
    log.info("Alert run finished: %s", summary)
    return summary
