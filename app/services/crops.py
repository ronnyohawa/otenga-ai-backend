"""Crop suitability from soil and climate, using FAO EcoCrop crop requirements.

For each crop: score temperature and rainfall over its growing season, and soil pH, from 0
(outside the crop's absolute limits) to 100 (within its optimal range), with straight-line
steps between. The overall score is the lowest of the three (as in the EcoCrop model), reduced
when soil texture or altitude are outside what the crop tolerates.
"""

import json
from dataclasses import dataclass
from datetime import date
from functools import lru_cache
from pathlib import Path
from typing import Any

DATA = Path(__file__).resolve().parent.parent / "data" / "ecocrop_crops.json"
SOURCE = {
    "name": "FAO EcoCrop",
    "url": "https://gaez.fao.org/pages/ecocrop",
    "license": "FAO EcoCrop data via OpenCLIM (Open Government Licence v3)",
    "attribution": "Crop requirements: FAO EcoCrop database",
}
IRRIGATED = {"drip", "sprinkler", "furrow", "flood"}


@lru_cache
def crop_table() -> list[dict[str, Any]]:
    return json.loads(DATA.read_text())["crops"]


def band(v: float | None, amin, omin, omax, amax) -> float:
    """1 inside the optimal range, 0 outside the absolute range, linear in between. Unknown -> 1."""
    if v is None or None in (amin, omin, omax, amax):
        return 1.0
    if omin <= v <= omax:
        return 1.0
    if v <= amin or v >= amax:
        return 0.0
    if v < omin:
        return (v - amin) / (omin - amin) if omin > amin else 0.0
    return (amax - v) / (amax - omax) if amax > omax else 0.0


def texture_group(texture: str | None) -> str | None:
    if not texture:
        return None
    t = texture.lower()
    if t in ("sand", "loamy sand"):
        return "light"
    if t in ("clay", "silty clay", "sandy clay"):
        return "heavy"
    return "medium"  # loams, silt, clay loams


def is_perennial(c: dict) -> bool:
    """Tree, plantation and multi-year crops. A short cycle wins over a 'perennial' label (e.g. green gram)."""
    life, gmin, gmax = c.get("lispa") or "", c.get("gmin") or 0, c.get("gmax") or 0
    if life.startswith("perennial"):
        return gmax == 0 or gmax >= 300
    if not life:
        return gmin >= 180 and gmax >= 365  # e.g. sugarcane
    return False


SEASONAL_CAP_DAYS = 180
LIMED_PH = 6.5  # target pH after liming, used for "score_if_limed"


def cycle_days(c: dict) -> int:
    """Typical days from planting to harvest: the middle of EcoCrop's range.

    Some seasonal crops (e.g. maize, 65-365 days) list a year as the maximum, which would stretch
    one season over the whole year, so seasonal crops are capped at 180 days.
    """
    if is_perennial(c):
        return 365
    lo, hi = c.get("gmin") or 0, c.get("gmax") or 0
    days = int((lo + hi) / 2) if lo and hi else 120
    return min(days, SEASONAL_CAP_DAYS)


@dataclass
class SiteClimate:
    """Expected monthly temperature (deg C) and rainfall (mm) for the next 12 months, by month 1-12."""
    temp_c: dict[int, float]
    rain_mm: dict[int, float]
    forecast_months: set[int]  # months where the seasonal forecast adjusted the long-term average


def season(climate: SiteClimate, start_month: int, days: int) -> tuple[float, float]:
    """Mean temperature and total rain over `days` starting at the beginning of start_month."""
    temps, rain, left, m = [], 0.0, days, start_month
    while left > 0:
        frac = min(left, 30.4) / 30.4
        temps.append((climate.temp_c[m], frac))
        rain += climate.rain_mm[m] * frac
        left -= 30.4
        m = m % 12 + 1
    t = sum(v * w for v, w in temps) / sum(w for _, w in temps)
    return t, rain


def score_crop(c: dict, climate: SiteClimate, start_month: int, ph: float | None, texture: str | None,
               elevation_m: float | None, irrigated: bool) -> dict[str, Any]:
    days = cycle_days(c)
    if is_perennial(c):
        t = sum(climate.temp_c.values()) / 12
        r = sum(climate.rain_mm.values())
    else:
        t, r = season(climate, start_month, days)
    s_temp = band(t, c["tmin"], c["topmn"], c["topmx"], c["tmax"])
    s_rain = band(r, c["rmin"], c["ropmn"], c["ropmx"], c["rmax"])
    if irrigated and c["ropmn"] and r < c["ropmn"]:
        s_rain = 1.0  # irrigation can make up a shortfall
    s_ph = band(ph, c["phmin"], c["phopmn"], c["phopmx"], c["phmax"])
    factors = {"temperature": s_temp, "rainfall": s_rain, "soil_ph": s_ph}
    score = min(factors.values())
    notes = []
    group = texture_group(texture)
    allowed = (c.get("textr") or "")
    if group and allowed and "wide" not in allowed and group not in allowed:
        score *= 0.7
        notes.append(f"prefers {allowed} soils; yours is {texture}")
    if elevation_m is not None and c.get("altmx") and elevation_m > c["altmx"]:
        score *= 0.5
        notes.append(f"usually grown below {c['altmx']:.0f} m; your farm is at about {elevation_m:.0f} m")
    limiting = min(factors, key=factors.get)
    if factors[limiting] < 1:
        detail = {
            "temperature": f"season average {t:.1f} °C vs ideal {c['topmn']:.0f}-{c['topmx']:.0f} °C",
            "rainfall": f"about {r:.0f} mm over the season vs ideal {c['ropmn']:.0f}-{c['ropmx']:.0f} mm",
            "soil_ph": f"soil pH {ph} vs ideal {c['phopmn']}-{c['phopmx']}",
        }[limiting]
        notes.insert(0, f"main limit: {limiting.replace('_', ' ')} ({detail})")
    return {
        "score": round(score * 100),
        "factors": {k: round(v * 100) for k, v in factors.items()},
        "season_temp_c": round(t, 1),
        "season_rain_mm": round(r),
        "notes": notes,
    }


def rating(score: int) -> str:
    return "very suitable" if score >= 80 else "suitable" if score >= 60 else "marginal" if score >= 40 else "not suitable"


def soil_notes(test: dict | None, ph: float | None) -> list[str]:
    """General fertility notes from a soil test (approximate thresholds; confirm with a local agronomist)."""
    notes = []
    if ph is not None and ph < 5.5:
        notes.append(f"Soil is acidic (pH {ph}): liming would widen the range of crops that do well.")
    if ph is not None and ph > 7.8:
        notes.append(f"Soil is alkaline (pH {ph}): some nutrients like iron and zinc may be less available.")
    if not test:
        return notes
    if test.get("phosphorus_ppm") is not None and test["phosphorus_ppm"] < 15:
        notes.append(f"Phosphorus is low ({test['phosphorus_ppm']} ppm): plan a phosphate fertiliser (e.g. DAP or TSP) at planting.")
    if test.get("potassium_ppm") is not None and test["potassium_ppm"] < 100:
        notes.append(f"Potassium is low ({test['potassium_ppm']} ppm): root crops and bananas will need potassium.")
    if test.get("organic_carbon_pct") is not None and test["organic_carbon_pct"] < 1:
        notes.append(f"Organic carbon is low ({test['organic_carbon_pct']}%): add manure or compost.")
    if test.get("nitrogen_pct") is not None and test["nitrogen_pct"] < 0.1:
        notes.append(f"Nitrogen is low ({test['nitrogen_pct']}%): legumes (beans, groundnut, soybean) can help build it up.")
    return notes


def recommend(climate: SiteClimate, start_month: int, ph: float | None, texture: str | None,
              elevation_m: float | None, irrigated: bool, limit: int = 10) -> list[dict[str, Any]]:
    results = []
    for c in crop_table():
        s = score_crop(c, climate, start_month, ph, texture, elevation_m, irrigated)
        best_month, best_score = start_month, s["score"]
        if not is_perennial(c):
            for m in range(1, 13):
                sc = score_crop(c, climate, m, ph, texture, elevation_m, irrigated)["score"]
                if sc > best_score:
                    best_month, best_score = m, sc
        if_limed = None
        if ph is not None and ph < LIMED_PH and s["factors"]["soil_ph"] < 100:
            limed = score_crop(c, climate, best_month, LIMED_PH, texture, elevation_m, irrigated)["score"]
            if limed > s["score"]:
                if_limed = limed
        results.append({
            "crop": c["crop"], "type": "perennial" if is_perennial(c) else "seasonal",
            "score_if_limed": if_limed,
            "score": s["score"], "rating": rating(s["score"]), "factors": s["factors"],
            "growing_days": cycle_days(c), "season_temp_c": s["season_temp_c"], "season_rain_mm": s["season_rain_mm"],
            "best_planting_month": None if is_perennial(c) else date(2001, best_month, 1).strftime("%B"),
            "best_month_score": None if is_perennial(c) else best_score,
            "notes": s["notes"],
        })
    results.sort(key=lambda r: (-r["score"], r["crop"]))
    return results[:limit]
