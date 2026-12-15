"""Weather-driven disease and pest risk for the next 7 days.

Each rule checks whether the forecast weather favours a disease or pest, using published
weather criteria. "Wet hours" (relative humidity >= 90%) stand in for leaf wetness. These are
warnings that conditions favour a problem, not a diagnosis: farmers should scout to confirm.
"""

from collections import defaultdict
from dataclasses import dataclass
from typing import Any, Callable

from app.http import TTLCache, fetch
from app.services.weather import SOURCE as WEATHER_SOURCE

_cache = TTLCache(ttl=3 * 3600, max_items=500)


@dataclass
class Day:
    date: str
    tmin: float
    tmax: float
    tmean: float
    wet_hours: int  # hours with relative humidity >= 90%
    rain_mm: float


@dataclass
class Rule:
    id: str
    name: str
    kind: str  # disease | pest
    crops: tuple[str, ...]
    favourable: Callable[[Day], bool]
    criteria: str
    basis: str
    advice: str
    consecutive: bool = False  # True: high risk needs 2 favourable days in a row (Hutton criteria)


RULES = [
    Rule("late_blight", "Late blight", "disease", ("potato", "tomato"),
         lambda d: d.tmin >= 10 and d.wet_hours >= 6,
         "Minimum temperature 10 °C or more and at least 6 hours of humidity 90% or more, on 2 days in a row",
         "Hutton criteria (AHDB, UK, 2017)",
         "Spray a protective fungicide (e.g. mancozeb) before the wet spell; remove infected leaves; avoid overhead watering.",
         consecutive=True),
    Rule("grey_leaf_spot", "Grey leaf spot", "disease", ("maize",),
         lambda d: 22 <= d.tmean <= 30 and d.wet_hours >= 11,
         "Average temperature 22-30 °C with at least 11 hours of high humidity",
         "Published conditions for Cercospora zeae-maydis infection (approximate)",
         "Scout lower leaves for grey rectangular spots; rotate away from maize; use tolerant varieties next season."),
    Rule("northern_leaf_blight", "Northern leaf blight", "disease", ("maize",),
         lambda d: 18 <= d.tmean <= 27 and d.wet_hours >= 6,
         "Average temperature 18-27 °C with at least 6 hours of high humidity",
         "Published conditions for Exserohilum turcicum infection (approximate)",
         "Look for long cigar-shaped grey-green lesions; remove crop residue after harvest; use resistant varieties."),
    Rule("fall_armyworm", "Fall armyworm", "pest", ("maize", "sorghum"),
         lambda d: d.tmean >= 22 and d.rain_mm < 2,
         "Warm (average 22 °C or more) and dry (under 2 mm rain) days",
         "Fall armyworm develops fastest in warm weather and heavy rain washes out young larvae (approximate)",
         "Check 20 plants in a W pattern twice a week for leaf holes and sawdust-like droppings in the funnel."),
    Rule("coffee_leaf_rust", "Coffee leaf rust", "disease", ("coffee",),
         lambda d: d.rain_mm >= 1 and 21 <= d.tmean <= 25,
         "Rain (wet leaves) with average temperature 21-25 °C",
         "Hemileia vastatrix needs free water on leaves and warm temperatures (approximate)",
         "Check leaf undersides for orange powder; apply a copper fungicide before the rains; prune for air flow."),
    Rule("yellow_rust", "Yellow (stripe) rust", "disease", ("wheat", "barley"),
         lambda d: 7 <= d.tmean <= 16 and d.wet_hours >= 4,
         "Cool weather (average 7-16 °C) with at least 4 hours of high humidity",
         "Puccinia striiformis favours cool, humid conditions (approximate)",
         "Look for yellow stripes of powder on leaves; spray a recommended fungicide early if found."),
    Rule("bean_anthracnose", "Bean anthracnose", "disease", ("beans",),
         lambda d: 17 <= d.tmean <= 24 and (d.wet_hours >= 10 or d.rain_mm >= 5),
         "Average temperature 17-24 °C with long wet periods or rain splash",
         "Colletotrichum lindemuthianum favours cool, wet weather (approximate)",
         "Use clean certified seed; avoid working in the field when leaves are wet; remove infected plants."),
]

CROP_ALIASES = {
    "maize": ("maize", "corn"), "potato": ("potato", "irish potato"), "tomato": ("tomato",),
    "coffee": ("coffee",), "wheat": ("wheat",), "barley": ("barley",), "sorghum": ("sorghum",),
    "beans": ("bean", "beans"),
}


def crop_key(name: str) -> str | None:
    n = name.lower().strip()
    if "sweet potato" in n:
        return None
    for key, aliases in CROP_ALIASES.items():
        if any(a in n for a in aliases):
            return key
    return None


async def forecast_days(lat: float, lon: float) -> list[Day]:
    key = (round(lat, 2), round(lon, 2))
    if (hit := _cache.get(key)) is not None:
        return hit
    res = await fetch("Open-Meteo", "https://api.open-meteo.com/v1/forecast", {
        "latitude": lat, "longitude": lon, "forecast_days": 7, "timezone": "auto",
        "hourly": "temperature_2m,relative_humidity_2m,precipitation",
    })
    h = res.json()["hourly"]
    by_day: dict[str, list[int]] = defaultdict(list)
    for i, t in enumerate(h["time"]):
        by_day[t[:10]].append(i)
    days = []
    for d, idx in sorted(by_day.items()):
        temps = [h["temperature_2m"][i] for i in idx if h["temperature_2m"][i] is not None]
        if len(temps) < 20:  # incomplete day
            continue
        days.append(Day(
            date=d, tmin=min(temps), tmax=max(temps), tmean=round(sum(temps) / len(temps), 1),
            wet_hours=sum(1 for i in idx if (h["relative_humidity_2m"][i] or 0) >= 90),
            rain_mm=round(sum(h["precipitation"][i] or 0 for i in idx), 1),
        ))
    _cache.set(key, days)
    return days


def matches(rule: Rule, report: dict) -> bool:
    """Whether a farmer's outbreak report is about this rule's problem."""
    if report.get("problem_id"):
        return report["problem_id"] == rule.id
    text = report.get("problem", "").lower()
    return rule.name.lower().split(" (")[0] in text or rule.id.replace("_", " ") in text


def find_rule(problem: str) -> "Rule | None":
    text = problem.strip().lower().replace("-", " ")
    for rule in RULES:
        if text in (rule.id, rule.id.replace("_", " "), rule.name.lower()) or rule.name.lower().split(" (")[0] in text:
            return rule
    return None


def evaluate(rule: Rule, days: list[Day]) -> dict[str, Any]:
    fav = [d.date for d in days if rule.favourable(d)]
    if rule.consecutive:
        flags = [rule.favourable(d) for d in days]
        run = any(a and b for a, b in zip(flags, flags[1:]))
        risk = "high" if run else "medium" if fav else "low"
    else:
        risk = "high" if len(fav) >= 3 else "medium" if fav else "low"
    return {"risk": risk, "favourable_days": fav}


async def risks(lat: float, lon: float, crops: list[str], nearby_reports: list[dict] | None = None) -> dict[str, Any]:
    """Risk per disease/pest for the given crops over the next 7 days."""
    days = await forecast_days(lat, lon)
    keys = {k for c in crops if (k := crop_key(c))}
    out = []
    for rule in RULES:
        matched = [c for c in rule.crops if c in keys]
        if not matched:
            continue
        r = evaluate(rule, days)
        reports = [x for x in (nearby_reports or []) if matches(rule, x)]
        if reports and r["risk"] != "high":
            r["risk"] = "high" if r["risk"] == "medium" else "medium"
        out.append({
            "id": rule.id, "name": rule.name, "type": rule.kind, "crops": matched, **r,
            "nearby_reports": len(reports), "criteria": rule.criteria, "basis": rule.basis, "advice": rule.advice,
        })
    order = {"high": 0, "medium": 1, "low": 2}
    out.sort(key=lambda x: (order[x["risk"]], x["name"]))
    return {
        "period": f"{days[0].date} to {days[-1].date}" if days else None,
        "crops_checked": sorted(keys),
        "crops_without_rules": sorted({c for c in crops if not crop_key(c)}),
        "risks": out,
        "daily_weather": [d.__dict__ for d in days],
        "note": "Shows when the weather favours each problem. It is not a diagnosis: scout the field to confirm.",
        "source": WEATHER_SOURCE,
    }
