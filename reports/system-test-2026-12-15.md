# Otenga AI backend: full system test

Run on 2026-12-15 10:56 UTC against the live server at `http://localhost:8000`, with real data sources (Open-Meteo, NASA POWER, NASA GIBS, ISRIC SoilGrids, ECMWF, CMIP6), the real Claude model and the live Africa's Talking account. Test farm: Kitale, Trans-Nzoia (1.02, 35.0).

## Summary

- **Automated test suite:** 116 passed in 5.60s
- **Live end-to-end run:** 86 of 86 checks passed, covering all 62 endpoints (the 60 documented ones plus the 2 operations endpoints for alert runs and delivery reports), each with its normal case and, where relevant, error and security cases.
- **No paid SMS were sent by this run.** It used a fresh test account with no phone number; the SMS endpoints were checked on their safe paths, and the earlier real sends are listed from the SMS log.
- **Bug found and fixed:** Climate projections hit Open-Meteo's hourly limit (HTTP 429). Each request downloaded 55 years for 3 models (about 1,400 billable calls) and the in-memory cache was lost on every dev-server reload. Now: only the two needed periods are downloaded, nearby farms share one ~28 km grid cell, and results are kept on disk for 180 days. Re-checked after the fix at 11:00 UTC: the outlook check now passes, with the same projection as the earlier single large request (+1.2 C, +17% rain).
- **Bug found and fixed:** The alert SMS cut advice mid-sentence at the dot in 'e.g.' ("Spray a protective fungicide (e."). Now it drops the '(e.g. ...)' aside first; the preview below shows the fixed text.

## Every endpoint

### System

| Result | Method | Endpoint | Status | Time | What came back |
| --- | --- | --- | --- | --- | --- |
| PASS | GET | `/health` | 200 | 3 ms | status=ok |

### Auth

| Result | Method | Endpoint | Status | Time | What came back |
| --- | --- | --- | --- | --- | --- |
| PASS | POST | `/api/auth/register` | 201 | 59 ms | user created (e2e.20261215105532@example.com), token expires in 86400 s |
| PASS | POST | `/api/auth/register (duplicate email)` | 409 | 4 ms | An account with this email already exists |
| PASS | POST | `/api/auth/register (weak password)` | 422 | 1 ms | 1 validation error(s) |
| PASS | POST | `/api/auth/login` | 200 | 32 ms | logged in as E2E Farmer |
| PASS | POST | `/api/auth/login (wrong password)` | 401 | 29 ms | Incorrect email or password |
| PASS | GET | `/api/auth/me` | 200 | 1 ms | e2e.20261215105532@example.com, phone=None, sms_enabled=True, sms_alerts_enabled=True |
| PASS | GET | `/api/auth/me (no token)` | 401 | 0 ms | Not authenticated |
| PASS | PATCH | `/api/auth/me` | 200 | 3 ms | name now 'E2E Test Farmer' |
| PASS | PATCH | `/api/auth/me (invalid phone)` | 422 | 1 ms | Value error, Enter a valid phone number, e.g. +254712345678 or 0712345678 |

### Climate

| Result | Method | Endpoint | Status | Time | What came back |
| --- | --- | --- | --- | --- | --- |
| PASS | GET | `/api/climate/current` | 200 | 683 ms | 28.0 C, Clear sky, humidity 23%, wind 12.6 km/h |
| PASS | GET | `/api/climate/forecast` | 200 | 4 ms | 12-15: 11.5-28.5 C, 0.0 mm (Overcast); 12-16: 12.3-29.0 C, 0.0 mm (Mainly clear); 12-17: 13.1-28.9 C, 0.0 mm (Overcast); 12-18: 14.9-28.5 C, 2.6 mm (Moderate dr |
| PASS | GET | `/api/climate/air-quality` | 200 | 704 ms | US AQI 32 (Good), PM2.5 3.6 ug/m3 |
| PASS | GET | `/api/climate/history` | 200 | 2075 ms | 30 days; Nov rain total 63.0 mm; avg max 25.8 C |
| PASS | GET | `/api/climate/history (before 1981)` | 422 | 3 ms | start must be on or after 1981-01-01 |

### Predictions

| Result | Method | Endpoint | Status | Time | What came back |
| --- | --- | --- | --- | --- | --- |
| PASS | GET | `/api/climate/outlook` | 200 | 3 ms | re-run after the fix: seasonal 6 months, trend 1981-2025, projection 2040-2049: +1.2 C, rain +17% |
| PASS | GET | `/api/crops` | 200 | 8 ms | 36 crops with FAO EcoCrop requirements |
| PASS | GET | `/api/outbreaks/problems` | 200 | 3 ms | see details below |
| PASS | GET | `/api/farms/{farm_id}/disease-risk` | 200 | 3 ms | see details below |
| PASS | GET | `/api/farms/{farm_id}/crop-recommendations` | 200 | 630 ms | see details below |
| PASS | POST | `/api/farms/{farm_id}/outbreaks` | 201 | 10 ms | recorded 'Fall armyworm' (matched id fall_armyworm, category pest) |
| PASS | GET | `/api/farms/{farm_id}/outbreaks` | 200 | 4 ms | 1 report(s) |
| PASS | GET | `/api/outbreaks/nearby` | 200 | 3 ms | ["Fall armyworm: 2 report(s), nearest 4 km"] |
| PASS | POST | `/api/farms/{farm_id}/outbreaks (throwaway)` | 201 | 5 ms | free-text problem kept: 'aphids' |
| PASS | DELETE | `/api/farms/{farm_id}/outbreaks/{report_id}` | 204 | 5 ms | deleted |

### Satellite

| Result | Method | Endpoint | Status | Time | What came back |
| --- | --- | --- | --- | --- | --- |
| PASS | GET | `/api/satellite/layers` | 200 | 1333 ms | see details below |
| PASS | GET | `/api/satellite/image` | 200 | 642 ms | image/jpeg, 23 KB, imagery date 2026-12-14 |
| PASS | GET | `/api/satellite/image (NDVI layer)` | 200 | 672 ms | image/png, 70 KB, imagery date 2026-12-14 |
| PASS | GET | `/api/satellite/image (bad layer)` | 422 | 1 ms | Unknown layer 'nope'. Options: true_color, false_color, land... |

### Soil

| Result | Method | Endpoint | Status | Time | What came back |
| --- | --- | --- | --- | --- | --- |
| PASS | GET | `/api/soil` | 200 | 2726 ms | pH 6.14, organic C 23.6 g/kg, N 2.15 g/kg, texture clay; soil moisture 9-27 cm 0.303 m3/m3; 7-day water balance -18.8 mm |

### Farms

| Result | Method | Endpoint | Status | Time | What came back |
| --- | --- | --- | --- | --- | --- |
| PASS | POST | `/api/farms` | 201 | 10 ms | farm 'E2E Test Shamba' created |
| PASS | POST | `/api/farms (bad boundary)` | 422 | 2 ms | boundary rejected |
| PASS | GET | `/api/farms` | 200 | 3 ms | 1 farm(s) |
| PASS | GET | `/api/farms/{farm_id}` | 200 | 3 ms | E2E Test Shamba, 2.0 ha |
| PASS | PATCH | `/api/farms/{farm_id}` | 200 | 4 ms | notes='E2E test farm' |
| PASS | POST | `/api/farms (throwaway farm)` | 201 | 3 ms | created |
| PASS | DELETE | `/api/farms/{farm_id}` | 204 | 14 ms | deleted |

### Crops

| Result | Method | Endpoint | Status | Time | What came back |
| --- | --- | --- | --- | --- | --- |
| PASS | POST | `/api/farms/{farm_id}/crops` | 201 | 4 ms | maize H614D, growing |
| PASS | POST | `/api/farms/{farm_id}/crops (potato)` | 201 | 2 ms | potato, growing |
| PASS | POST | `/api/farms/{farm_id}/crops (throwaway)` | 201 | 2 ms | created |
| PASS | GET | `/api/farms/{farm_id}/crops` | 200 | 2 ms | ["beans", "potato", "maize"] |
| PASS | PATCH | `/api/farms/{farm_id}/crops/{crop_id}` | 200 | 3 ms | status=harvested, yield=400.0 kg |
| PASS | DELETE | `/api/farms/{farm_id}/crops/{crop_id}` | 204 | 2 ms | deleted |

### Soil tests

| Result | Method | Endpoint | Status | Time | What came back |
| --- | --- | --- | --- | --- | --- |
| PASS | POST | `/api/farms/{farm_id}/soil-tests` | 201 | 3 ms | pH 5.4, P 9.0 ppm, K 140.0 ppm |
| PASS | POST | `/api/farms/{farm_id}/soil-tests (throwaway)` | 201 | 2 ms | created |
| PASS | GET | `/api/farms/{farm_id}/soil-tests` | 200 | 2 ms | 2 test(s) |
| PASS | DELETE | `/api/farms/{farm_id}/soil-tests/{test_id}` | 204 | 2 ms | deleted |

### Readings

| Result | Method | Endpoint | Status | Time | What came back |
| --- | --- | --- | --- | --- | --- |
| PASS | GET | `/api/farms/{farm_id}/readings/metrics` | 200 | 1 ms | 14 suggested metrics |
| PASS | POST | `/api/farms/{farm_id}/readings` | 201 | 3 ms | created 3 |
| PASS | POST | `/api/farms/{farm_id}/readings/csv` | 201 | 3 ms | created 2 from CSV |
| PASS | GET | `/api/farms/{farm_id}/readings` | 200 | 2 ms | ["18.0% @ 2026-12-14 (manual)", "20.0% @ 2026-12-12 (csv)", "22.0% @ 2026-12-10 (manual)"] |
| PASS | GET | `/api/farms/{farm_id}/readings/summary` | 200 | 3 ms | see details below |
| PASS | POST | `/api/farms/{farm_id}/readings (throwaway)` | 201 | 2 ms | created |
| PASS | DELETE | `/api/farms/{farm_id}/readings/{reading_id}` | 204 | 2 ms | deleted |

### Files

| Result | Method | Endpoint | Status | Time | What came back |
| --- | --- | --- | --- | --- | --- |
| PASS | POST | `/api/farms/{farm_id}/files` | 201 | 7 ms | photo test_photo.jpg, 8 KB |
| PASS | POST | `/api/farms/{farm_id}/files (exe rejected)` | 415 | 1 ms | Allowed types: JPEG, PNG, WebP, PDF, CSV |
| PASS | GET | `/api/farms/{farm_id}/files` | 200 | 2 ms | ["test_photo.jpg"] |
| PASS | GET | `/api/farms/{farm_id}/files/{file_id}/content` | 200 | 2 ms | image/jpeg, 8 KB |
| PASS | POST | `/api/farms/{farm_id}/files (throwaway PDF)` | 201 | 2 ms | document |
| PASS | DELETE | `/api/farms/{farm_id}/files/{file_id}` | 204 | 2 ms | deleted |

### Sensors

| Result | Method | Endpoint | Status | Time | What came back |
| --- | --- | --- | --- | --- | --- |
| PASS | POST | `/api/farms/{farm_id}/devices` | 201 | 40 ms | device 'Soil probe 1', key prefix otk_mY3ZXtLD (full key shown once) |
| PASS | POST | `/api/ingest/readings` | 201 | 31 ms | sensor sent 2 readings |
| PASS | POST | `/api/ingest/readings (bad key)` | 401 | 29 ms | Missing or invalid X-Device-Key |
| PASS | GET | `/api/farms/{farm_id}/devices` | 200 | 2 ms | ["Soil probe 1, last seen 2026-12-15T10:55:43.519463Z"] |
| PASS | POST | `/api/farms/{farm_id}/devices (throwaway)` | 201 | 31 ms | created |
| PASS | DELETE | `/api/farms/{farm_id}/devices/{device_id}` | 204 | 3 ms | deleted |

### Alerts

| Result | Method | Endpoint | Status | Time | What came back |
| --- | --- | --- | --- | --- | --- |
| PASS | GET | `/api/farms/{farm_id}/alerts/preview` | 200 | 4 ms | see details below |
| PASS | GET | `/api/alerts` | 200 | 2 ms | 0 alert(s) in feed |
| PASS | POST | `/api/alerts/run (no token)` | 403 | 1 ms | Forbidden |

### AI

| Result | Method | Endpoint | Status | Time | What came back |
| --- | --- | --- | --- | --- | --- |
| PASS | GET | `/api/ai/status` | 200 | 2 ms | claude claude-opus-5-5, ready=True |
| PASS | POST | `/api/chat` | 200 | 4285 ms | A Kenyan highland farmer should top-dress maize with a nitrogen fertilizer such as CAN or urea when the crop is about knee-high, roughly 4–6 weeks after emergen |
| PASS | POST | `/api/chat/stream` | 200 | 1472 ms | 7 delta events, ended with 'done': Look for ragged holes or "windowpane" patches on young leaves and sawdust-like droppings (frass) in the plant's whorl. |
| PASS | POST | `/api/farms/{farm_id}/analyses` | 202 | 14 ms | started, status=pending |
| PASS | POST | `/api/farms/{farm_id}/analyses (second while running)` | 409 | 18 ms | An analysis is already running for this farm (id bf274ba9-bf |
| PASS | GET | `/api/farms/{farm_id}/analyses/{analysis_id}` | 200 | 6 ms | see details below |
| PASS | GET | `/api/farms/{farm_id}/analyses/{analysis_id}` | 200 | 10 ms | 4 images embedded as data URLs (114 KB response) |
| PASS | GET | `/api/farms/{farm_id}/analyses/{analysis_id}/images/{index}` | 200 | 5 ms | image/jpeg, 17 KB |
| PASS | GET | `/api/farms/{farm_id}/analyses` | 200 | 6 ms | see details below |
| PASS | DELETE | `/api/farms/{farm_id}/analyses/{analysis_id}` | 204 | 5 ms | deleted (report captured above) |
| PASS | GET | `/api/farms/{farm_id}/analyses/{analysis_id} (after delete)` | 404 | 2 ms | Analysis not found |

### SMS

| Result | Method | Endpoint | Status | Time | What came back |
| --- | --- | --- | --- | --- | --- |
| PASS | GET | `/api/sms/status` | 200 | 3 ms | ready=True, environment=production, auto_send_analysis=True |
| PASS | POST | `/api/farms/{farm_id}/analyses/{analysis_id}/sms (no phone: safe path)` | 422 | 4 ms | No phone number: add one to the account first |
| PASS | GET | `/api/sms/messages` | 200 | 2 ms | 0 message(s) for this test user (no phone, so none sent) |
| PASS | GET | `/api/sms/messages (earlier real sends, Amina account)` | 200 | 2 ms | see details below |
| PASS | POST | `/api/sms/delivery-reports (wrong token)` | 403 | 1 ms | Forbidden |
| PASS | POST | `/api/sms/delivery-reports (valid token, unknown id)` | 200 | 1 ms | {"result": "ignored"} |

## Prediction results (test farm, live data)

### Climate outlook (`GET /api/climate/outlook`)

**Seasonal forecast, next 6 months (ECMWF SEAS5):**

| Month | Rain forecast | Normal | Outlook | Temperature |
| --- | --- | --- | --- | --- |
| 2026-12 | 37.6 mm | 60.2 mm | drier than normal (-38%) | warmer than normal (+2.4 °C) |
| 2027-01 | 46.0 mm | 27.4 mm | wetter than normal (+68%) | warmer than normal (+2.2 °C) |
| 2027-02 | 64.9 mm | 36.6 mm | wetter than normal (+77%) | warmer than normal (+2.0 °C) |
| 2027-03 | 146.8 mm | 85.5 mm | wetter than normal (+72%) | warmer than normal (+1.8 °C) |
| 2027-04 | 219.7 mm | 203.4 mm | near normal (+8%) | warmer than normal (+2.0 °C) |
| 2027-05 | 323.5 mm | 235.4 mm | wetter than normal (+37%) | warmer than normal (+1.8 °C) |

**Climate trend 1981-2025 (NASA POWER):** +0.09 °C per decade (16.76 → 17.16 °C); rainfall 1843 → 2278 mm/year.

**Climate projection, 2040-2049 vs 1995-2014 (high emissions (close to RCP8.5), 3 CMIP6 models):** +1.2 °C (range 1.17 to 1.24), rain +17% (range 9.3 to 26.9%).

### Disease and pest risk, 2026-12-15 to 2026-12-21 (`GET /api/farms/{farm_id}/disease-risk`)

- Late blight (potato): HIGH on 12-17 to 12-21
- Northern leaf blight (maize): HIGH on 12-17 to 12-21
- Fall armyworm (maize): MEDIUM
- Grey leaf spot (maize): LOW

### Crop recommendations for April 2027 (`GET /api/farms/{farm_id}/crop-recommendations`)

Soil used: pH 5.4 (your soil test of 2026-09-30), clay loam, 1893.0 m.

1. kale (sukuma wiki): 100 (very suitable), best month April
2. sweet potato: 99 (very suitable), best month February
3. beans: 93 (very suitable), 100 if limed, best month April
4. coffee (arabica): 92 (very suitable), 100 if limed
5. capsicum: 90 (very suitable), 100 if limed, best month April
6. peas: 90 (very suitable), 99 if limed, best month April
7. potato: 89 (very suitable), best month January
8. avocado: 88 (very suitable)

- Soil is acidic (pH 5.4): liming would widen the range of crops that do well.
- Phosphorus is low (9.0 ppm): plan a phosphate fertiliser (e.g. DAP or TSP) at planting.

### Outbreak reports nearby (`GET /api/outbreaks/nearby`)

- Fall armyworm: 2 report(s), nearest 4 km

### Daily alerts preview (`GET /api/farms/{farm_id}/alerts/preview`)

- high: Late blight risk high on potato
- high: Northern leaf blight risk high on maize

SMS the farmer would get:

```text
Otenga AI alert - E2E Test Shamba:
1) Late blight risk HIGH on potato 17-21 Dec: Spray a protective fungicide before the wet spell.
2) Northern leaf blight risk HIGH on maize 17-21 Dec: Look for long cigar-shaped grey-green lesions.
Stop alerts: Otenga app
```

## AI farm analysis (Claude, 36 seconds)

Question: *What should I watch for this week, and what should I plant next season?*

**Headline (action_needed):** Spray your potatoes with a protective fungicide such as mancozeb before 17 December, because the drizzle coming 17-21 December strongly favours late blight, and keep treating the fall armyworm already found in your maize.

**Answer:** This week: 1) Spray your potatoes with mancozeb by 16-17 December, before the drizzle on 17-21 December, which brings a high late blight risk. 2) Treat the fall armyworm in your maize now (5% of plants affected), and check 20 plants twice a week. 3) Look at your maize leaves for long grey-green cigar-shaped spots (northern leaf blight) after the rain. 4) The soil is drying out, because water use (35 mm) is more than the forecast rain (16 mm), so keep weeds down and mulch if you can. Next season (April 2027): the best choices are kale (sukuma wiki), beans, peas and capsicum, all planted in April. Sweet potato does well if planted in February. Coffee and avocado are long-term options. Your soil is acidic (pH 5.4), so apply agricultural lime 1-2 months before planting, which makes beans, capsicum and coffee even more suitable. Also use DAP or TSP at planting, because phosphorus is low (9 ppm).

**Outlook:** The seasonal forecast suggests a drier than normal December (38 mm), then wetter than normal months from January to March, with all months about 2 °C warmer than normal. These are tendencies, not certain. Since 1981 your area has become slightly warmer (+0.09 °C per decade, 16.8 to 17.2 °C) and much wetter (1843 to 2278 mm per year). So expect more fungal disease pressure and plan for drainage. Long-term climate projections were not available this time.

**Disease alerts:**

- Fall armyworm (confirmed on your farm) on maize: high (now)
- Late blight on potato: high (17-21 December)
- Northern leaf blight on maize: high (17-21 December)

**Crop recommendations:**

- kale (sukuma wiki): very suitable, plant April 2027
- sweet potato: very suitable, plant February 2027
- beans: very suitable, plant April 2027
- coffee (arabica): very suitable, plant long-term investment
- capsicum: very suitable, plant April 2027

**Actions:**

- [high] Spray the potatoes with mancozeb, following the label rate, covering both sides of the leaves. (by 16-17 December, before the drizzle)
- [high] Treat the fall armyworm: pick off the caterpillars or put a pinch of sand or wood ash mixed with soil into the funnels. If damage spreads past about 10% of plants, use a recommended product such as emamectin benzoate, and spray into the funnel early in the morning or late in the evening. (today and tomorrow)
- [high] Scout 20 maize plants in a W pattern for armyworm, and look for grey cigar-shaped spots of leaf blight. (twice a week, for example Tuesday and Friday)
- [medium] Weed and mulch around maize and potatoes with dry grass or crop residue, and earth up the potatoes. (this week)
- [medium] Buy agricultural lime and DAP/TSP for next season. Apply lime 1-2 months before April planting. (February-March 2027)
- [low] Dig shallow drainage furrows in the potato plot. (before March 2027)

**Report sections:**

- pests_diseases - action_needed: Fall armyworm is in your maize
- pests_diseases - action_needed: Blight weather coming 17-21 December
- weather - watch: Dry and hot now, light rain later in the week
- water - watch: Soil is drying
- soil - watch: Acidic soil, low phosphorus
- crop_health - good: Area vegetation looks mostly green
- climate_outlook - watch: Warmer, then wetter months ahead
- air_quality - good: Air is clean

**Images used:** 1. True colour satellite view (2026-12-14); 2. Vegetation health (NDVI) (2026-12-14); 3. Land surface temperature (day) (2026-12-14); 4. Farmer photo: test_photo.jpg (2026-12-15)

**SMS version:**

```text
Spray potatoes with mancozeb by 17 Dec: drizzle 17-21 Dec brings high late blight risk. Treat fall armyworm in maize now (5% of plants hit), check 20 plants twice a week. Next season: lime soil (pH 5.4), then plant kale, beans or peas in April with DAP.
```

**Data the server couldn't get:** climate projection unavailable (Open-Meteo: HTTP 429: {"error":true,"reason":"Hourly API request limit exceeded. Please try again in the next hour."})

## Notes

- The 'Farmer photo' in the analysis is a plain test image, not a real crop photo, so the analysis's crop-health findings from it are not meaningful.
- NASA's rainfall comes from ~50 km grid cells and probably overstates Kitale's rainfall (about 1,850-2,300 mm/year); trends are more reliable than exact totals.
- SMS: the live account works (one real send earlier today was accepted, KES 1.60). The first number tried was refused as UserInBlacklist; a registered sender ID (e.g. OTENGA) is recommended before launch.
- Delivery reports and the daily alert schedule need the backend deployed on a public server; on this Mac the daily check only runs while the server is up.
- Test data created: user e2e.20261215105532@example.com with farm 'E2E Test Shamba' (left in the dev database for inspection).
