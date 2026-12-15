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

| Method | Path | Description |
|---|---|---|
| GET | `/health` | Health check |
| POST | `/api/chat` | Chat, returns full JSON reply |
| POST | `/api/chat/stream` | Chat, streams reply as Server-Sent Events (`delta`, `done`, `error`) |

Request body for both chat endpoints:

```json
{
  "messages": [{ "role": "user", "content": "Hello Otenga!" }],
  "system": "optional custom system prompt"
}
```

If `OTENGA_API_KEY` is set, clients must send `Authorization: Bearer <key>`.

## Configuration

See `.env.example`. Defaults: model `claude-opus-5-5`, effort `medium`, adaptive thinking, and server-side refusal fallbacks enabled.

## Project layout

```
app/
  main.py         FastAPI app, CORS, health check
  config.py       Settings loaded from .env
  claude.py       Anthropic client + shared request params
  security.py     Optional API-key check
  routes/chat.py  Chat endpoints (JSON + streaming)
tests/            pytest tests
```

## Tests

```bash
pytest
```
