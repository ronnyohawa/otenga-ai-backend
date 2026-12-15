<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `get_connector_setup_url` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

## Project rules

- Routing is TanStack Router file routes in `src/routes/` (the brief asked for React Router; this stack does not support it).
- Every backend call goes through `src/lib/backend.ts` (typed client for every endpoint, adds the login token, turns errors into `ApiError` with a readable message), with the base URL from `VITE_API_URL`. Why: one place talks to the FastAPI service.
- The pitch screens (Diagnose, Field view, weather strip) call `src/lib/api.ts`, whose functions return `{ data, demo }` and fall back to `src/lib/mockData.ts` when the visitor is signed out, the URL is unset or the request fails; pages show `DemoBadge` when `demo` is true. Why: the pitch demo must never break. Signed-in screens (farms, reports, account) show the real error instead of demo data.
- Screens that need a login wrap their content in `RequireAuth`; the session lives in `src/lib/auth.tsx`.
- UI text lives in `src/i18n/` as flat keys: `en.ts` defines the keys, `sw.ts` and `luo.ts` must have every key. Read it with `useLanguage().t`. New Dholuo lines are the English text plus `// TODO: translate to Dholuo`.
- Images are compressed with `compressImage` (`src/lib/image.ts`) before any upload. Why: saves farmers' mobile data.
- Team-editable values (WhatsApp number, impact stats, team list) are constants marked `TODO(team)`.
- Brand colours are tokens in `src/styles.css` (`gold`, `sky`, `status-*`, `chat-*`); components never hard-code colours.
