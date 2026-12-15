# Deploying Otenga AI

- **Backend** (FastAPI, this folder) → **Render**, with a Render Postgres database and a disk for uploads.
- **Frontend** (`frontend/`) → **Vercel**.

Deploy the backend first: the frontend needs its URL.

## 1. Backend on Render

`render.yaml` is a Render Blueprint: it creates the web service, the Postgres database and the disk.

1. In Render: **New → Blueprint** → connect GitHub → pick `otenga-ai-backend` and the branch
   (`feat/frontend`, or `main` after merging).
2. Render reads `render.yaml` and asks for the secrets marked `sync: false`:

   | Variable | Value |
   |---|---|
   | `ANTHROPIC_API_KEY` | your Claude API key |
   | `AT_USERNAME`, `AT_API_KEY` | Africa's Talking credentials |
   | `CORS_ORIGINS` | your Vercel URL, e.g. `https://otenga-ai.vercel.app` (put a placeholder now, fix it after step 2) |

   Set automatically: `ENVIRONMENT=production`, `DATABASE_URL` (from the database),
   `JWT_SECRET` (random), `STORAGE_DIR=/data/storage`, and `CORS_ORIGIN_REGEX` for Vercel preview URLs.
   Optional extras: `AT_SENDER_ID` once approved, `ALERTS_RUN_TOKEN` for `POST /api/alerts/run`.
3. **Apply.** When the deploy is live, open `https://otenga-api.onrender.com/health` (your URL is
   on the service page): it should return `{"status":"ok"}`. `/docs` shows the API.

Plans and costs:
- The web service is on **Starter** (paid) because a disk needs a paid plan, and the server must not
  sleep: the daily 7 am SMS alerts run inside it. To try it free, set `plan: free` and delete the
  `disk:` block in `render.yaml`; uploads are then lost on each redeploy and the service sleeps
  after 15 idle minutes (first request then takes about a minute).
- The database is on **free**, which Render deletes after 30 days. Change it to a paid plan
  (e.g. `basic-256mb`) to keep the data.
- Both are in Frankfurt, the closest Render region to Kenya.

Notes:
- `.python-version` pins Python 3.14, the version the tests run on.
- Keep **one instance**: the daily alerts run inside the server.
- Tables are created automatically on first start. The local SQLite data (`otenga.db`) is not
  copied; register again on the live site.
- Run the test suite against Postgres with `TEST_DATABASE_URL=postgresql://... pytest`.

## 2. Frontend on Vercel

1. In Vercel: **Add New → Project → Import** `otenga-ai-backend`.
2. **Root Directory:** `frontend`. Framework preset: **Other** (the build writes Vercel's own
   output format). Build command `npm run build` or `bun run build`, install command left default.
3. **Environment variable:** `VITE_API_URL` = your Render URL, e.g. `https://otenga-api.onrender.com`
   (no trailing slash). It is baked in at build time, so redeploy after changing it.
4. Deploy. `vite.config.ts` switches the build to the Vercel target when `VERCEL=1` (set by Vercel).
5. Copy the Vercel URL into the backend's `CORS_ORIGINS` on Render (service → Environment); Render redeploys.

## 3. Check it works

- Open the Vercel URL, register, add a farm: weather and the outlook should load.
- Run **Check my crop** once: it calls Claude and sends a paid SMS.
- Field view opens https://otenga.lovable.app (a separate site).
