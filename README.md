# Otenga AI — Backend

Node.js + TypeScript + Express API for Otenga AI, powered by Claude (Anthropic).

## Quick start

```bash
cp .env.example .env      # then add your ANTHROPIC_API_KEY
npm install
npm run dev               # http://localhost:4000
```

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

## Scripts

- `npm run dev` — run with hot reload
- `npm run build` — compile to `dist/`
- `npm start` — run compiled build
- `npm run typecheck` — type-check only
