"""Runs a farm analysis in the background and stores the result."""

import json
import logging
from datetime import datetime, timezone

from app.ai import context
from app.ai.providers import AnalysisModelError, dumps, run_model
from app.database import SessionLocal
from app.models import Analysis, Farm
from app.services import storage

log = logging.getLogger("otenga.analysis")

SYSTEM_PROMPT = """You are Otenga AI, an experienced agronomist advising a smallholder farmer.
You receive data about one farm: weather now and forecast, recent climate, soil (regional soil maps,
modelled soil moisture and the farmer's own soil tests), the farmer's sensor and manual measurements,
crops, satellite images of the area and photos taken by the farmer.

Rules:
- Base every statement on the data given. Quote the key numbers (e.g. "only 12 mm of rain in 30 days").
- If something important is missing or uncertain, say so plainly instead of guessing.
- Satellite pixels are 250 m to 1 km wide: they show the area around the farm, not individual plants.
  Farmer photos show the crops up close; use them for pests, diseases and nutrient deficiencies.
- Refer to images by their number, e.g. "image 2", and list those numbers in image_refs.
- Give practical, affordable advice suited to smallholder farming, with clear timing.
- Write simply, as if speaking to a farmer with no technical training. Use metric units.
- "predictions" were computed by models: a seasonal forecast (ECMWF), local climate trend (NASA),
  climate projections (CMIP6), weather-based disease and pest risk, and crop suitability (FAO EcoCrop).
  Use their numbers as given, explain them simply, and say how certain they are: seasonal forecasts show
  tendencies, projections are long-term, and disease risk means the weather favours the problem, not that it is present.
- A problem the farmer reported on this farm is confirmed, not just a risk: treat it as present and give
  control advice. Fill disease_alerts from it, the medium/high risks and nearby farmer reports, and crop_recommendations from
  crop_suitability_next_season (mention liming when score_if_limed is much higher).
- Put the most urgent actions first. Respond only with the requested JSON."""


def build_prompt(facts: dict, images: list[context.FarmImage], gaps: list[str], question: str | None) -> str:
    lines = ["# Images"]
    if images:
        lines += [f"Image {i}: {img.title} ({img.date or 'date unknown'}). {img.caption}"
                  for i, img in enumerate(images, start=1)]
    else:
        lines.append("No images available.")
    lines += ["", "# Farm data (JSON)", dumps(facts), "", "# Known data gaps"]
    lines += [f"- {g}" for g in gaps] or ["- none"]
    lines += ["", "# Task"]
    if question:
        lines.append(f"The farmer asks: \"{question}\". Answer it directly in `answer`, then give the full report.")
    else:
        lines.append("Give the farmer a full report on their farm's current situation and what to do next.")
    return "\n".join(lines)


async def _maybe_text_farmer(db, analysis: Analysis, farm: Farm) -> None:
    """Send the result by SMS if the farmer has a phone number and SMS on. Never fails the analysis."""
    from app.config import get_settings
    from app.models import User
    from app.services import sms
    from app.services.analysis_sms import send_for_analysis

    owner = db.get(User, farm.owner_id)
    if not (get_settings().sms_send_analysis and sms.is_configured() and owner.phone_number and owner.sms_enabled):
        return
    try:
        msg = await send_for_analysis(db, analysis, None)
        log.info("Analysis %s SMS to %s: %s", analysis.id, msg.to, msg.status)
    except Exception:
        db.rollback()
        log.exception("Could not send SMS for analysis %s", analysis.id)


async def run_analysis(analysis_id: str) -> None:
    db = SessionLocal()
    analysis = None
    try:
        analysis = db.get(Analysis, analysis_id)
        if analysis is None:
            return
        farm = db.get(Farm, analysis.farm_id)
        analysis.status = "running"
        db.commit()

        facts, images, gaps = await context.gather(db, farm)
        facts = json.loads(dumps(facts))  # dates -> strings, so it can be stored and sent as JSON
        saved = []
        for i, img in enumerate(images, start=1):
            rel = storage.save(farm.id, img.jpeg, ".jpg", folder=f"analyses/{analysis.id}")
            saved.append({"index": i, "kind": img.kind, "title": img.title, "caption": img.caption,
                          "layer": img.layer, "date": img.date.isoformat() if img.date else None,
                          "path": rel, "content_type": "image/jpeg"})
        analysis.images = saved
        analysis.inputs = {"facts": facts, "data_gaps": gaps}
        db.commit()

        report, provider, model = await run_model(
            SYSTEM_PROMPT, build_prompt(facts, images, gaps, analysis.question), [img.jpeg for img in images]
        )
        # drop references to images that don't exist
        valid = {img["index"] for img in saved}
        for section in report.sections:
            section.image_refs = [r for r in section.image_refs if r in valid]

        analysis.report = report.model_dump()
        analysis.provider, analysis.model = provider, model
        analysis.status = "completed"
        analysis.completed_at = datetime.now(timezone.utc)
        db.commit()
        await _maybe_text_farmer(db, analysis, farm)
    except AnalysisModelError as err:
        log.warning("Analysis %s failed: %s", analysis_id, err)
        db.rollback()
        if analysis is not None:
            analysis.status, analysis.error = "failed", str(err)
    except Exception as err:
        log.exception("Analysis %s crashed", analysis_id)
        db.rollback()
        if analysis is not None:
            analysis.status, analysis.error = "failed", f"Unexpected error: {err}"
    finally:
        if analysis is not None and analysis.completed_at is None:
            analysis.completed_at = datetime.now(timezone.utc)
            db.commit()
        db.close()
