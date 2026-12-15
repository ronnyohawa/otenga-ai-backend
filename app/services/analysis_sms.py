"""Turn an analysis report into a short SMS and send it to the farmer."""

from sqlalchemy.orm import Session

from app.models import Analysis, Farm, SmsMessage, User
from app.services import sms


def compose(farm: Farm, report: dict) -> str:
    """A 1-3 segment SMS: farm name, the model's SMS summary (or headline + top actions), app hint."""
    head = f"Otenga AI - {farm.name}:\n"
    tail = "\nFull report in the Otenga app."
    body = (report.get("sms_text") or "").strip()
    if not body:
        parts = [report.get("headline", "").strip()]
        top = [a for a in report.get("actions", []) if a.get("priority") == "high"][:2] or report.get("actions", [])[:1]
        for i, a in enumerate(top, start=1):
            parts.append(f"{i}) {a['action']} ({a['when']})")
        body = "\n".join(p for p in parts if p)
    room = sms.MAX_CHARS - len(head) - len(tail)
    return sms.to_gsm(head + sms.fit(sms.to_gsm(body), room) + tail)


async def send_for_analysis(db: Session, analysis: Analysis, to: str | None = None) -> SmsMessage:
    """Text the analysis to `to` (default: the farm owner's phone). Records the attempt either way."""
    farm = db.get(Farm, analysis.farm_id)
    owner = db.get(User, farm.owner_id)
    number = to or owner.phone_number
    if not number:
        raise sms.SmsError("No phone number: add one to the account first")
    text = compose(farm, analysis.report or {})
    msg = SmsMessage(user_id=owner.id, farm_id=farm.id, analysis_id=analysis.id, to=number, topic="analysis", body=text,
                     segments=sms.segments(text), status="queued")
    db.add(msg)
    db.commit()
    result = await sms.send(number, text)
    msg.status = "sent" if result.ok else "failed"
    msg.provider_status, msg.provider_message_id = result.status, result.message_id
    msg.cost, msg.error = result.cost, result.error
    db.commit()
    return msg
