# Deploying Otenga AI

- **Backend** (FastAPI, this folder) → **Railway**, with a Railway Postgres database and a volume for uploads.
- **Frontend** (`frontend/`) → **Vercel**.

Deploy the backend first: the frontend needs its URL.

## 1. Backend on Railway

1. In Railway: **New Project → Deploy from GitHub repo** → `otenga-ai-backend`.
   Leave the root directory empty (the repo root). `railway.json` sets the start command
   and the `/health` check; `.python-version` pins Python 3.14.
2. **Add a database:** in the project, **New → Database → PostgreSQL**.
3. **Add a volume** to the backend service, mounted at `/data` (keeps uploaded photos).
4. **Variables** on the backend service (Settings → Variables):

   | Variable | Value |
   |---|---|
   | `ENVIRONMENT` | `production` |
   | `DATABASE_URL` | `${{Postgres.DATABASE_URL}}` (reference to the Postgres service) |
   | `JWT_SECRET` | a random string of 32+ characters (`python -c "import secrets; print(secrets.token_urlsafe(48))"`) |
   | `STORAGE_DIR` | `/data/storage` |
   | `ANTHROPIC_API_KEY` | your Claude API key |
   | `AT_USERNAME`, `AT_API_KEY` | Africa's Talking credentials (and `AT_SENDER_ID` once approved) |
   | `CORS_ORIGINS` | your Vercel URL, e.g. `https://otenga-ai.vercel.app` (fill in after step 2) |
   | `CORS_ORIGIN_REGEX` | optional, for Vercel preview URLs: `^https://otenga-[a-z0-9-]+\.vercel\.app$` |
   | `ALERTS_RUN_TOKEN` | optional secret for triggering `POST /api/alerts/run` from a cron |

5. **Settings → Networking → Generate Domain.** Check `https://<your-app>.up.railway.app/health`
   returns `{"status":"ok"}`, and `/docs` shows the API.

Notes:
- Keep the service at **one replica**: the daily 7 am SMS alerts run inside the server, and a
  second replica would run them twice (the `alert_runs` table guards against double sends, but
  one replica is simpler).
- Tables are created automatically on first start. The local SQLite data (`otenga.db`) is not
  copied; register again on the live site.
- Run the test suite against Postgres with `TEST_DATABASE_URL=postgresql://... pytest`.

## 2. Frontend on Vercel

1. In Vercel: **Add New → Project → Import** `otenga-ai-backend`.
2. **Root Directory:** `frontend`. Framework preset: **Other** (the build writes Vercel's own
   output format). Build command `npm run build` or `bun run build`, install command left default.
3. **Environment variable:** `VITE_API_URL` = your Railway URL, e.g. `https://<your-app>.up.railway.app`
   (no trailing slash). It is baked in at build time, so redeploy after changing it.
4. Deploy. `vite.config.ts` switches the build to the Vercel target when `VERCEL=1` (set by Vercel).
5. Copy the Vercel URL into the backend's `CORS_ORIGINS` on Railway; Railway redeploys automatically.

## 3. Check it works

- Open the Vercel URL, register, add a farm: weather and the outlook should load.
- Run **Check my crop** once: it calls Claude and sends a paid SMS.
- Field view opens https://otenga.lovable.app (a separate site).
