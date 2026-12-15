# Otenga AI — Backend

Python + FastAPI API for Otenga AI, powered by Claude (Anthropic).

## Quick start

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements-dev.txt
cp .env.example .env            # then add your ANTHROPIC_API_KEY
uvicorn app.main:app --reload   # http://localhost:8000
```

Interactive API docs: http://localhost:8000/docs

## Endpoints

| Method | Path | Description | Login |
|---|---|---|---|
| GET | `/health` | Health check | — |
| POST | `/api/auth/register` | Create an account, returns a token | — |
| POST | `/api/auth/login` | Log in, returns a token | — |
| GET | `/api/auth/me` | The logged-in user | ✅ |
| POST | `/api/chat` | Chat, returns full JSON reply | ✅ |
| POST | `/api/chat/stream` | Chat, streams reply as Server-Sent Events (`delta`, `done`, `error`) | ✅ |
| GET | `/api/climate/current` | Current weather | ✅ |
| GET | `/api/climate/forecast` | Daily forecast (1–16 days) | ✅ |
| GET | `/api/climate/air-quality` | Current air quality (AQI, pollutants) | ✅ |
| GET | `/api/climate/history` | Daily climate history since 1981 | ✅ |
| GET | `/api/satellite/layers` | Satellite layers + map tile URLs | ✅ |
| GET | `/api/satellite/image` | Satellite image of an area (JPEG/PNG) | ✅ |

✅ = send `Authorization: Bearer <access_token>`.

### Auth

```http
POST /api/auth/register
{ "email": "amina@example.com", "full_name": "Amina", "password": "secret123" }

POST /api/auth/login
{ "email": "amina@example.com", "password": "secret123" }
```

Both return:

```json
{
  "access_token": "eyJ...",
  "token_type": "bearer",
  "expires_in": 86400,
  "user": { "id": "...", "email": "amina@example.com", "full_name": "Amina", "created_at": "..." }
}
```

Passwords need 8+ characters with at least one letter and one number, and are stored as Argon2id hashes. Emails are stored lower-case.

### Data sources

All free, no API key needed:

| Data | Provider | Terms |
|---|---|---|
| Live weather, forecast, air quality | [Open-Meteo](https://open-meteo.com) | CC BY 4.0; free tier is **non-commercial only** (<10,000 calls/day). Set `OPEN_METEO_API_KEY` to use the paid API. |
| Historical climate (1981→) | [NASA POWER](https://power.larc.nasa.gov) | Open data; attribution requested |
| Satellite imagery | [NASA GIBS](https://earthdata.nasa.gov/gibs) | Open data; attribution requested |

Responses are cached in memory (weather 10–30 min, history 24 h, imagery 6 h) to stay within provider limits.

### Chat

Request body:

```json
{
  "messages": [{ "role": "user", "content": "Hello Otenga!" }],
  "system": "optional custom system prompt"
}
```

## Configuration

See `.env.example`. Set `JWT_SECRET` before deploying (the app refuses to start in production without one). Tables are created automatically on startup. Defaults: model `claude-opus-5-5`, effort `medium`, adaptive thinking, and server-side refusal fallbacks enabled.

## Project layout

```
app/
  main.py         FastAPI app, CORS, health check
  config.py       Settings loaded from .env
  claude.py       Anthropic client + shared request params
  database.py     SQLAlchemy engine/session
  models.py       Database models (User)
  security.py     Password hashing, JWT tokens, current-user dependency
  routes/auth.py  Register / login / me
  routes/chat.py  Chat endpoints (JSON + streaming)
  routes/climate.py    Weather, forecast, air quality, history
  routes/satellite.py  Satellite layers and images
  services/       Clients for Open-Meteo, NASA POWER, NASA GIBS
  http.py         Shared HTTP client, cache, upstream errors
tests/            pytest tests
```

## Tests

```bash
pytest
```
