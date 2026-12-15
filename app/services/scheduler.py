"""Runs the daily alert check at ALERTS_HOUR local time while the server is up."""

import asyncio
import logging
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

from app.config import get_settings
from app.database import SessionLocal
from app.services import alerts

log = logging.getLogger("otenga.scheduler")


def seconds_until_next_run(now: datetime, hour: int) -> float:
    target = now.replace(hour=hour, minute=0, second=0, microsecond=0)
    if target <= now:
        target += timedelta(days=1)
    return (target - now).total_seconds()


async def daily_alerts_loop() -> None:
    s = get_settings()
    tz = ZoneInfo(s.alerts_timezone)
    while True:
        wait = seconds_until_next_run(datetime.now(tz), s.alerts_hour)
        log.info("Next daily alert check in %.1f hours", wait / 3600)
        await asyncio.sleep(wait)
        try:
            with SessionLocal() as db:
                await alerts.run_all(db)
        except Exception:
            log.exception("Daily alert check failed")
        await asyncio.sleep(60)  # never run twice in the same minute
