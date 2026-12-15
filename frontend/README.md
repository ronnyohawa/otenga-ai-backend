# Otenga AI — web app

The farmer-facing web app for Otenga AI. It started as the [Screenshot Perfect](https://github.com/HermanMusyoki/screenshot-perfect)
Lovable project (commit `ccd976b`) and is now connected to the Otenga FastAPI backend in this repository.

## Run it with the backend

```sh
# 1. Backend (repository root)
.venv/bin/uvicorn app.main:app --reload --port 8000

# 2. Frontend
cd frontend
npm install
echo "VITE_API_URL=http://localhost:8000" > .env.local
npm run dev -- --port 5173
```

Open http://localhost:5173 and create an account. The backend allows `localhost:3000` and `localhost:5173` by default;
set `CORS_ORIGINS` in the backend `.env` for other addresses.

## What talks to the backend

| Screen | Route | Backend endpoints |
|---|---|---|
| Sign in / Create account | `/login` | `POST /api/auth/login`, `POST /api/auth/register` |
| Account | `/account` | `GET/PATCH /api/auth/me`, `GET /api/alerts`, `GET /api/sms/messages`, `GET /api/sms/status`, `GET /api/ai/status`, `GET /health` |
| My farms | `/farms` | `GET/POST /api/farms` |
| Farm dashboard: Overview | `/farms/$farmId?tab=overview` | climate current / forecast / air quality, alerts preview + feed, disease risk, satellite layers + image |
| Farm dashboard: AI report | `?tab=analysis` | `POST/GET /api/farms/{id}/analyses`, `GET /api/ai/status` |
| Farm dashboard: Crops & soil | `?tab=crops` | crops CRUD, soil tests, `GET /api/soil`, crop recommendations |
| Farm dashboard: Records | `?tab=records` | readings (add, CSV import, list, summary, delete, metrics), files (upload, list, download, delete), sensors (register, list, delete) |
| Farm dashboard: Outlook | `?tab=outlook` | `GET /api/climate/outlook`, climate history, outbreaks (report, list, nearby, problems, delete) |
| Farm settings | gear button | `PATCH/DELETE /api/farms/{id}` |
| Farm report | `/analysis/$farmId/$analysisId` | `GET` (with embedded images), `DELETE`, `POST .../sms` |
| Ask Otenga | `/chat` | `POST /api/chat/stream` (falls back to `POST /api/chat`) |
| Check crop (Diagnose) | `/diagnose` | Signed in with a farm: uploads the photo (`POST .../files`), runs the farm analysis and shows it in the Diagnose design. Otherwise demo data. |
| Weather strip | Diagnose result, farm overview | `GET /api/climate/forecast` |
| Field view (drone) | `/drone` | Demo data only for now: the backend has no field-image endpoint yet. |

Not called from the browser by design: `POST /api/ingest/readings` (sensors, with a device key; the Sensors card shows how),
`POST /api/alerts/run` (cron job) and `POST /api/sms/delivery-reports` (Africa's Talking).

The whole client is typed in `src/lib/backend.ts`; `src/lib/api.ts` keeps the demo-safe `{ data, demo }` functions the
pitch screens use. New UI text is in `src/i18n/` (English and Kiswahili; Dholuo lines are English marked `TODO`).

---

## Original Lovable project: Screenshot Perfect

Implement exactly the screenshot and nothing else

This project was built with [Lovable](https://lovable.dev).

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/881783b1-f769-4489-af77-6a76a35dd0fc).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```
