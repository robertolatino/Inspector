# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

@AGENTS.md

## What this is

Inspector is Edelvives' internal tool for editorial review of digital content. It reads activities from
the **publisher** backoffice (Edelvives Digital Plus or ByME Digital) through the backoffice's own REST
API, using the logged-in user's own credentials, and produces editable Word documents (one per parent book
code, downloadable one by one or as a ZIP) with each activity's type, metadata, preview converted to text,
solution and images. A headless Playwright browser is only used to render the preview images, with the
platform's own activity renderer loaded from its public page (no backoffice session involved).
Comments, identifiers, and commit messages in this repo are in Spanish; match that convention when editing
existing files.

## Commands

```bash
npm install
npx playwright install chromium   # one-time, needed for the preview images
PLAYWRIGHT_HEADFUL=1 npm run dev  # same, but showing the Chromium window (local debugging only)
npm run dev                       # dev server, http://localhost:3000
npm run build                     # production build (output: 'standalone')
npm run lint                      # ESLint
npm test                          # tests/**/*.test.ts via `node --test`
node --test tests/vista.test.ts   # run a single test file
```

Requires Node ≥ 20.9 to run the app; tests require Node ≥ 22.18 because they run TypeScript directly via
`node --test` with no transpiler step (see `tsconfig.json`'s `allowImportingTsExtensions`). Modules that
tests import (everything in `lib/actividad/`, the pure parts of `lib/ia/` — `preparar.ts`, `prompt.ts`,
`precios.ts`, `esquema.ts` —, `lib/sello.ts`, `lib/lectorLineas.ts`) must use explicit
`.ts` extensions in their *relative runtime* imports and only erasable TypeScript syntax (no enums, no
constructor parameter properties). `tests/package.json` sets `"type": "module"` for that directory.

`xlsx` is installed from `cdn.sheetjs.com`, not npm — the npm-published 0.18.5 has unfixed
vulnerabilities. `npm install` needs network access to that host.

A required `.env.local` (copy from `.env.example`) needs `SESSION_SECRET` (≥32 chars, e.g. `openssl rand
-base64 48`) or the app throws rather than silently degrading.

## Architecture

**Request flow:** `app/page.tsx` is a Server Component that calls `leerSesion()` and renders either
`LoginForm` or `Dashboard` — the panel never reaches the browser without a valid session cookie. API
routes are thin: they validate input, read the session, and delegate to `lib/extraccion.ts` /
`lib/publisher/`. `proxy.ts` (Next 16 renamed `middleware` → `proxy`) only does a cheap check for cookie
*presence* to redirect early — it is explicitly **not** the security boundary; real verification happens
in each route via `leerSesion()`, which returns `null` on a tampered, expired or old-format cookie.

**Publisher API, not scraping.** The backoffice is a React SPA (OneClick's "Lemonade/Tangerine") over a
REST API at `https://<domain>/api/` (derived like the SPA does: drop the `publisher.` subdomain; see
`urlApi` in `lib/plataformas.ts`). Auth is `Authorization: <jwt>` with **no** "Bearer" prefix.
`lib/publisher/api/cliente.ts` is GET-only on purpose: Inspector never writes to the publisher. Any 401/403
becomes `SesionCaducadaError` (the SPA treats every 403 as a dead session too). Key endpoints:
`cms/contents?search=…&type[]=CTTY_14&pageSize=…&offset=…` (list — **already includes each activity's
full question JSON in `data`**, solution included), `cms/contents/{guid}` (detail, for Excel input by
GUID). The list's `total` is unreliable: paginate until a short page. `search` is a substring match, so
results are filtered by prefix of `erp_id` **or** `name` (`lib/actividad/codigos.ts`): some books keep the
code in `name`, others keep a title there and the code in `erp_id`.

**One session per account.** The platform allows a single active session per user. Login
(`lib/publisher/api/auth.ts`) fails with `ACTIVE_SESSION_EXISTS` if the user has the backoffice open; the
login form then asks and retries with `force_login`, which closes the other session. Logout calls the
platform's `logout` so the user can go back to the backoffice cleanly. A login elsewhere revokes
Inspector's token (`SESSION_REVOKED`).

**Session, not password.** Login validates credentials against the API once, then discards the password.
What's persisted is the JWT (~0.5 KB) plus its expiry, sealed into an `httpOnly` cookie (AES-256-GCM in
`lib/sello.ts`, deliberately Next-independent and unit-tested; `lib/session.ts` layers the Next
`cookies()` API and cookie-chunking on top; the cookie never outlives the token).

**Activity model and conversion (`lib/actividad/`, pure and unit-tested).** `normalizar.ts` turns an API
item into an `Actividad`: the question JSON comes in three shapes (flat; nested under `data` with
`editorType`/`editorSubtype`; nested without a top-level `type`), and some activities are empty
(`data: null`) — they're kept and marked, never dropped. The type comes from
`editorType.editorSubtype`, which matches the `name` in `catalogo.ts` (a copy of
`cms/questions-types`, 28 `QT_n` types). `vista.ts` converts each question type into the preview "as the
student sees it, as text" plus a separate solution, via an intermediate node tree (`nodos.ts`) that is
rendered both to Word (`lib/docx/documento.ts`) and to plain text (`texto.ts`, used by tests). Each piece
is rendered once from the JSON — that's what removed the duplicated words the old DOM scraping produced.
Unknown types fall back to dumping their text with a warning. Accepted answers beyond the main one come
in two shapes (verified in the Lemonade engine, which builds `solutionList = [valid_response,
...alt_responses]`): `validation.alt_responses` are whole alternative solutions with the same shape as
`valid_response` in every type (rendered with the same function as the main one, into
`Vista.alternativas`), and `grouped_responses[i]` are extra answers accepted in gap `i` (cloze text /
label image text, shown inline as «a / b»). `normalization` (`accents`/`lower`/`spaces`, `true` = strict,
the default) is how typed answers are compared and is surfaced as `Vista.correccion`. `html.ts` replaces the old
`sanear`/`parseEnunciado` pair: it never produces HTML, only nodes, and handles images, tables,
audio/video markers and `{{response}}` gaps.

**Preview images: the platform's own renderer, not the backoffice.** `lib/publisher/capturas.ts` opens
the *public* publisher login page (no session needed) in headless Chromium, which loads the whole SPA
bundle; it then grabs webpack's `require` via `webpackChunktangerine_backoffice.push(...)`, finds the
"Lemonade" activity renderer by the text `useLemonadeQuestion:()=>` (module ids change per build, export
names don't), plus React/react-dom, and renders each activity from the JSON we already have —
`useLemonadeQuestion({ data })` → `<Lemonade><Question/></Lemonade>`, wrapping old-format questions like
the backoffice's own `Z1` does. Batches of 10 per tab, 4 tabs, wait for "rendered + images loaded + height
stable", then scroll-and-clip JPEG screenshots (measured fastest; `locator.screenshot` and `fullPage` were
slower). ~30 s for a 736-activity book. Do **not** go back to navigating the backoffice: the platform
allows one session per account and the SPA requires a full `user` object, not just the token. The in-page
code is a string (`SCRIPT_MOTOR`) so Next's compiler can't inject helpers into it. `MotorVistaPrevia` is
created once per request (`conMotorVistaPrevia`) and shared by every book in a batch; if it can't start,
"Toda la información" still produces the Word without preview images. `lib/publisher/selectores.ts` holds
the few platform details this depends on.

**Activity images.** In "Toda la información" mode, `lib/docx/imagenes.ts` also downloads the activity's
own images (public S3; host allow-list; retries), resizes them to JPEG with `sharp`, and for "Completar
imagen" / "Selecciona para descubrir" draws the numbered gaps/zones on top so the text solution ("[1]
els") can be matched to the picture. Previews and images run in parallel.

**AI editorial review (`lib/ia/`, `app/api/analisis`, `components/AnalistaView.tsx`).** Each activity is
sent to Claude as the same text the Word gets (`preparar.ts`: preview, solution with answers wrapped in
⟦⟧ — not «», which are real quotes in Spanish/Catalan — alternatives, correction rules, metadata), in
consecutive tandas of ≤15 activities / 40k chars, 4 requests at a time. `prompt.ts` keeps the fixed
instructions byte-identical across requests (prompt caching) and puts the per-book criteria (course,
editor's style rules) in a second system block. `claude.ts` uses `beta.messages.create` with structured
output (Zod schema in `esquema.ts`) and server-side fallbacks; it uses `create`, not `parse`, so a
`max_tokens` cut keeps its usage and `revision.ts` can split the tanda in two. Account errors
(401/403/404/400, e.g. no credit) are `IAFatalError` and stop the whole run; other per-tanda errors are
logged and skipped. Findings reference activities by an id (position in the book), mapped back to
code/guid server-side. Without `ANTHROPIC_API_KEY` the route only accepts `soloEstimar` (estimate tokens
and cost with `precios.ts`, and return the text that would be sent); `app/page.tsx` passes only a boolean
`iaDisponible` to the client.

**Streaming progress (NDJSON).** Long extractions stream progress as newline-delimited JSON.
`lib/ndjson.ts`'s `respuestaNdjson()` wraps a route handler's work in a `CanalNdjson` (log/parcial/exito/
error/cancelado) and centralizes stream lifecycle (closing on `finally`, swallowing post-abort enqueues,
turning thrown exceptions into an `error` message). Only `ErrorVisible` messages (`lib/errores.ts`) reach
the user verbatim; any other exception becomes a generic message and is logged server-side, because
Node/Playwright/sharp errors carry server paths and internal URLs. Throw an `ErrorVisible` (or a subclass:
the publisher errors, `MotorVistaPreviaError`, `IAFatalError`...) for anything the user should read.
Batches (`app/api/lote`) send each finished book as a
`parcial` message with its Word in base64, so lines can be several MB: `lib/lectorLineas.ts` only scans
the new chunk for `\n` (re-splitting the whole buffer was quadratic). `hooks/useNdjsonStream.ts` is the
single client-side reader — use it for any new streaming view rather than writing another reader.

**Batches have no user-facing limit.** `components/LotesView.tsx` splits the codes into tandas of
`CODIGOS_POR_TANDA` (50, `lib/types.ts`) and sends one request per tanda, to keep each request bounded
(about an hour). The server also stops starting new books after a time
budget (`PRESUPUESTO_MS` in `app/api/lote/route.ts`) and returns the rest as `pendientes`, which the client
puts at the front of the next tanda (`lib/tandas.ts`, unit-tested). Interrupted batches keep their Words
and offer to resume the pending codes. The preview engine recycles its tabs every `RECICLAR_CADA`
activities so long batches don't grow Chromium's memory.

**Cancellation** is just `AbortController.abort()` client-side; the server sees the aborted
`request.signal` (passed to API fetches) and stops; `conMotorVistaPrevia()` (`lib/publisher/capturas.ts`)
guarantees Chromium closes in a `finally` (an orphaned Chromium eats ~200-300 MB until the container
OOMs). Any failure to start it (launch, page load, engine not found) becomes `MotorVistaPreviaError`.

**Client-side persistence.** Small state goes to `sessionStorage` via `hooks/useEstadoPersistido.ts`.
Generated Word files go to IndexedDB via `hooks/useLibrosGuardados.ts` (they're too big for
`sessionStorage`), one record per book (key `[list, order]`) so adding a book never rewrites the others.
Both use `useSyncExternalStore`, not effects, to avoid hydration mismatches. The ZIP is built client-side
and streamed one book at a time (`lib/cliente/archivos.ts`, `fflate` `Zip` + `ZipPassThrough`, no
recompression since `.docx` is already compressed); above ~400 MB it is written straight to disk with
`showSaveFilePicker` when available, which must be the first `await` after the click. Logging out clears
both (`borrarLibrosGuardados()`), so a shared computer doesn't keep the previous user's documents.

**UI: Edelvives design system.** The interface follows the organization's «Sistema de diseño Edelvives»
(section *Interfaces*: internal tool, light theme only, WCAG 2.1 AA). `styles/edelvives/` holds local
copies of its `tokens.css` (without `@font-face`) and `components/bundle.css` (as `componentes.css`),
plus Titillium Web; `styles/edelvives/LEEME.md` says where each file comes from and how to re-sync.
`app/globals.css` imports tokens into `@layer base` and components into `@layer components`, so Tailwind
utilities can still adjust layout, and **resets Tailwind's palette to the system's colors only**
(`naranja-*`, `neutro-*`, `verde-*`, `amarillo-*`, `rojo-*`): `slate`, `red`, hex values… don't exist.
Titillium is self-hosted with `next/font/local` in `app/layout.tsx` (never Google's CDN). Build UI from
the system's `ev-*`/`hi-*` markup through the React wrappers in `components/ui/` (Boton, CampoTexto,
AreaTexto, Opcion, Segmentado, Selector, Aviso, Vacio, Modal, Panel, Progreso, Kpi, Estado, Icono with
Feather paths); the system's `bundle.js` is not used (it mutates the DOM), so behavior is reimplemented
there. Rules that matter: one primary button per view; the page title is `ev-titular-seccion` (the
orange rule underneath is mandatory); at most one brand highlight (`Kpi marca`) per screen; status colors
only for status; logo and isotipo are the official PNGs in `public/marca/`, never text or inline SVG.
Dashboard figures use `cifra()` (dot thousands from four digits); form text follows the house style
(thin space from five digits).

**Platform catalog** (`lib/plataformas.ts`): the client only ever sends a `PlataformaId` (`'EPD' |
'BYME'`); the server resolves every URL. Never let the client supply a URL directly — that previously
turned the container into an arbitrary navigation proxy. ByME's API URL follows the same scheme but is
unverified.

**Data contracts** live in `lib/types.ts` (`ActividadRef`, `OpcionesExtraccion`, `ResultadoLibro`,
`MensajeStream`), shared between client and server so a shape change is a type error, not a runtime
surprise. `esActividadRef` is the runtime guard used both client-side (reading the uploaded Excel) and
server-side — extra columns from a Tangerine export (`Position`, `Type`, `Page`, etc.) are filtered out.
Excel input keeps the Excel's order; code input is sorted naturally by code.

**Outbound requests from the server** are restricted because it runs inside the company network:
`lib/docx/imagenes.ts` only downloads from the platform's hosts and S3 endpoints (not any
`*.amazonaws.com`) and follows redirects manually, checking every hop.

## Deployment

Runs as a Docker container (`compose.yaml`) on an internal company server, reached at
`http://<IP>:8080` with no domain or certificate; see `DEPLOY.md`. **Every push to `main` deploys
itself**: on the server, cron runs `scripts/autodespliegue.sh` every minute, which `git reset --hard`s
to `origin/main` and runs `docker compose up -d --build` when it has moved (the server pulls with a
read-only deploy key; GitLab can't reach the server). So `main` must always build; a failed build keeps
the previous container running and is logged in `~/autodespliegue.log`. Things that matter for code changes:

- The session cookie is `Secure` in production unless `COOKIE_SECURE=false` (`lib/session.ts`), which
  `compose.yaml` sets because the server is plain HTTP. Without it the browser drops the cookie.
- `next.config.ts` force-includes `@img/*` (sharp's native libvips) and `playwright`/`playwright-core` in
  the standalone trace of `/api/lote` and `/api/extractor`: the tracer misses them and those routes then
  fail to load. A new route that uses sharp or Playwright needs the same entry. Verify with
  `npm run build` and `node .next/standalone/server.js`, not just `npm run dev`.
- `output: 'standalone'` copies neither `public/` nor `.next/static`: the `Dockerfile` copies both into
  the runner image (without `public/` the logo and isotipo 404 in production).
- `maxDuration` has no effect when self-hosting, so routes don't declare it.
- `lib/publisher/navegador.ts` launches Chromium headless unless `PLAYWRIGHT_HEADFUL` is set — use the env
  var for local debugging instead of editing the code (the server has no display).
