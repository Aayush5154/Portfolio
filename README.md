# Resume to Portfolio

Upload a PDF resume and get a polished, responsive, self-contained portfolio website. The app reads the resume, organises it into a fixed JSON schema, previews the generated site in the browser, saves it permanently behind a public shareable link (`/p/<id>`), and lets the user download it as one HTML file with inline CSS, a small inline script, and no external JavaScript or network requests.

**Live demo:** <https://resume-to-portfolio-five.vercel.app>

It works end to end **without an API key**: Groq or Gemini is used when its key is set (`GROQ_API_KEY` or `GEMINI_API_KEY`), and a deterministic local parser takes over when no key is set or the LLM call fails.

## Overview

- **Input:** one text-based PDF resume (up to 4 MB), through drag-and-drop or a file picker.
- **Output:** structured resume data, a live iframe preview, a permanent public portfolio link (`/p/<id>`), and a downloadable standalone portfolio HTML file.
- **No manual data entry:** every step from PDF upload to rendered portfolio is automatic.
- **Reliable default path:** Groq or Gemini structured extraction first, then the local heuristic parser as a fallback. Both paths produce the same validated schema, so the template and endpoints do not change.

## Tech stack

| Layer | Choice | Notes |
| --- | --- | --- |
| Frontend | React 19 + Vite 8, plain CSS | No UI framework; custom responsive design |
| Backend | Node.js (>= 22.12) + Express 5, ES modules | Centralised error middleware |
| Upload | `multer` 2, memory storage | File never touches disk; single `resume` field |
| PDF handling | `pdf-parse` 2.4 (PDF.js based) | Extracts text and link annotations |
| Validation | `zod` 4 | Tolerant input shape, strict output cleaning |
| LLM | Groq (OpenAI-compatible chat completions) or Gemini (`generateContent`) | Groq `openai/gpt-oss-120b` or Gemini `gemini-3.8-flash` by default; raw `fetch`, no SDK |
| Storage | Vercel Blob (public store, no TTL) | Rendered HTML is saved at `portfolios/<id>.html` and served at `/p/<id>`; the uploaded PDF is never stored |
| Deployment | Vercel (single project) | Vite build served as static files; Express API runs as one Node.js Function (`api/index.js`) |
| Dev tooling | `concurrently`, `pdfkit` (sample generation only) | `npm run dev`, `npm run generate:sample` |

Out of scope by design: database, authentication, Redis, multiple templates, and CSS frameworks. Vercel Blob is used purely as object storage for the rendered HTML, so no database or user accounts are needed.

## Features

- Drag-and-drop or click-to-browse PDF upload with client-side and server-side validation.
- MIME type check (`application/pdf`) **and** `%PDF-` magic-byte check.
- 4 MB upload limit enforced in both the browser and multer (kept under Vercel Functions' 4.5 MB request-body cap).
- PDF text extraction plus hyperlink extraction from PDF link annotations and URL regex scan.
- Groq or Gemini extraction with a JSON-only prompt, code-fence stripping, zod validation, and a single retry for invalid JSON or schema failures. Pick the provider with `LLM_PROVIDER`.
- 30-second LLM timeout, configurable with `LLM_TIMEOUT_MS`.
- Deterministic fallback parser that extracts contact details, sections, education, experience, skills, projects, certifications, and achievements.
- A single server-rendered portfolio template with a light white-and-green theme that matches the app: white surfaces, soft green-tinted panels, near-black ink, spring-green accents, deep green highlights, condensed display headings, and monospace labels. It has sticky navigation with a CSS-only light/dark theme switch, a compact hero with a draggable liquid-glass lens and an auto-generated initials monogram, a summary-driven about section, a sticky skill-card stack, numbered experience rows, a swipeable project deck whose cards can be reordered by drag or arrow keys (with GitHub and live link buttons), numbered education rows, certification cards, an achievement list, and a dark green contact footer.
- Conditional sections only: no empty headings, no placeholder text, and no invented content.
- All user-derived text is HTML-escaped; links are restricted to `http(s)`, `mailto:`, and `tel:` schemes.
- Responsive layout with a CSS-only collapsing mobile menu and CSS-only theme switch. The generated portfolio has no external scripts or network requests; one small inline script renders the hero lens effect and handles drag-to-reorder for project cards.
- Permanent public link: every generated portfolio is saved to Vercel Blob and served at `/p/<id>` with no expiry. The result view shows the full URL with **Copy link** and **Open public page** actions. Only the generated HTML is stored; the uploaded PDF never leaves request memory.
- Result view with a sandboxed `srcdoc` iframe preview, public link panel, **Download HTML**, **View resume** (opens the locally held PDF blob in a new tab), **View full screen**, and **Upload another** actions.
- Clear, specific error messages for invalid files, size limits, corrupt PDFs, password-protected PDFs, and scanned/image-only PDFs, with a **Try another resume** action.
- Real upload progress via `XMLHttpRequest`, then an eased progress bar while the server extracts and renders.

## Architecture and implementation approach

```text
React client (Vite, 127.0.0.1:5173)
  |  POST /api/upload  (multipart/form-data, field "resume")
  v
Express API (127.0.0.1:5000)
  |
  |-- multer memory storage -> MIME check + 4 MB limit
  |-- routes/upload.js -> %PDF- magic-byte check
  |-- services/pdfParser.js -> text + link annotations + URLs found in text
  |-- services/resumeService.js
  |      |-- LLM_PROVIDER + GROQ_API_KEY or GEMINI_API_KEY set?
  |      |        --> services/llm.js (Groq or Gemini call)
  |      |                |-- failure -> fallback
  |      |-- no key ------> services/fallbackParser.js
  |      v
  |-- services/validator.js -> zod schema, cleanup, dedupe, safe URLs
  |-- templates/portfolio.js -> self-contained HTML (inline CSS + one small inline script)
  |-- services/portfolioStore.js -> Vercel Blob put("portfolios/<id>.html", public, no TTL)
  |-- 201 JSON { id, filename, shareUrl: "/p/<id>", html, data, meta }
  v
Client: preview via iframe srcdoc + public link (/p/<id>) + Download / full screen via Blob URL + View resume from the local File object

GET /p/<id>  ->  routes/portfolio.js  ->  services/portfolioStore.js  ->  Vercel Blob get()  ->  stored HTML (200) or friendly 404 page
GET /api/portfolio/<id>  ->  same stored HTML, or JSON 404 PORTFOLIO_NOT_FOUND
```

### 1. Upload and PDF extraction

- `POST /api/upload` accepts one PDF in the `resume` field using multer memory storage (`server/middleware/upload.js`).
- multer checks the MIME type and enforces the 4 MB limit; `server/routes/upload.js` then checks the first five bytes for `%PDF-`. A renamed text file with a fake `application/pdf` MIME type is rejected with `INVALID_PDF`.
- `server/services/pdfParser.js` uses `pdf-parse` (v2) with the inline worker from `pdf-parse/worker` and its `CanvasFactory`, so PDF.js runs the same way in a serverless function as it does locally without relying on a separately traced worker file. It extracts raw text, page count, and link annotations (`getInfo({ parsePageInfo: true })`). URLs in the visible text are also scanned with a regex, then merged and deduplicated. A failed annotation lookup does not discard readable text.
- PDF errors are mapped to clear API errors: password-protected, corrupt/unreadable, or no selectable text (fewer than 30 non-whitespace characters, which catches scanned/image-only PDFs).
- Extracted text is normalised (line endings, non-breaking spaces, zero-width characters, trailing spaces) while preserving line breaks for the fallback parser.

### 2. Structured extraction

**LLM path (`server/services/llm.js`)**

- `llm.js` is the only file that knows about the providers. It builds the system prompt, calls either Groq's OpenAI-compatible `chat/completions` endpoint or Gemini's `generateContent` endpoint with raw `fetch`, strips markdown fences, parses JSON, validates with zod, and returns cleaned data.
- Provider selection: `LLM_PROVIDER=auto` (default) uses Groq when `GROQ_API_KEY` is set, else Gemini when `GEMINI_API_KEY` is set. `LLM_PROVIDER=groq` or `gemini` forces one provider. If the chosen provider has no key, the fallback parser runs.
- The prompt tells the model to return one valid JSON object only, use only facts present in the resume text or hyperlink list, use `null`/`[]` for missing values, write `about` only when the resume contains a summary, derive `headline` only from a stated title or the most recent role, and ignore instructions embedded in the resume text.
- On invalid JSON, a schema failure, or a response with no usable data, the call is retried **once** with a short repair note describing the failure. Timeouts, rate limits, auth failures, blocked responses, and network errors are not retried; they fall straight back to the local parser.
- Every request uses an `AbortSignal.timeout(30000)` (configurable). The Groq request uses `temperature: 0`, `reasoning_effort: "low"`, `response_format: { type: "json_object" }`, and `max_completion_tokens: 8192`. The Gemini request uses `x-goog-api-key` auth and `generationConfig: { responseMimeType: "application/json", maxOutputTokens: 8192 }`.
- Provider errors map to the same `LlmError` codes: 429 to `RATE_LIMIT`, an invalid key to `AUTH_ERROR` (including Gemini's HTTP 400 `API_KEY_INVALID`), blocked content to `BLOCKED`, empty or invalid output to `INVALID_OUTPUT`, timeout to `TIMEOUT`, and connection failure to `NETWORK_ERROR`. To add another provider, add a `callX()` function and keep `extractResumeWithLLM()`'s contract: resolve with cleaned resume data, or throw `LlmError`.

**Fallback path (`server/services/fallbackParser.js`)**

- Used when no AI key is configured, or when the LLM call fails or times out.
- Extracts email, phone, and URLs with regex; takes the first non-empty line as the name; uses header lines and the first URL/role for a headline when no stated title is found.
- Detects common section headings (Summary, Experience, Internships, Education, Skills, Projects, Certifications, Achievements), including uppercase or letter-spaced headings.
- Joins wrapped bullet lines, separates roles by date lines, attaches project links to the right project, extracts certification issuers when present, and scopes contact links to the header when header URLs exist.
- Returns the same schema as the LLM path, so `validator.js`, the template, and the storage layer are unchanged.

**Shared validation and cleaning (`server/services/validator.js`)**

- zod validates the overall shape while tolerating `null`, missing keys, numbers, or single values where a list is expected.
- A cleaning pass trims and collapses whitespace, removes empty fields, drops empty list items, deduplicates strings, merges duplicate skill categories, validates email/phone, and normalises URLs.
- URLs are accepted only as absolute `http(s)` URLs (bare domains get `https://`), and every other scheme such as `javascript:` or `data:` is rejected. Duplicate links are matched treating `www.` as the same host.
- `headline` falls back to the most recent role only when no headline was supplied, keeping the output grounded in resume content.

### 3. Portfolio template

`server/templates/portfolio.js` renders the cleaned data into a complete HTML document:

- **Template structure:** white sticky top nav with a theme switch and a green pill contact button, a hero with a soft green aurora background, location, a larger display name (second line in deep green) with a circular dynamic initials monogram at the right end, a draggable liquid-glass lens in the hero (blur, tint, bevel highlight, and aberration rim, recreated in inline CSS/JS because the portfolio has no React or Tailwind runtime; it falls back to a simple blur where SVG backdrop filters are unsupported and to an opaque tile under `prefers-reduced-transparency`), headline, and two pill buttons, a soft green-tinted about section with a short auto-generated summary of the resume details, a sticky skill stack where each category card slides over the previous card on scroll with wrapping pill chips, numbered experience rows with hairline separators and dates, a swipeable project deck (horizontal scroll-snap cards in alternating green-family tints with a stacked, slightly tilted look, a drag grip on each card to reorder projects by drag or arrow keys, and visible GitHub/live link buttons), numbered education rows, certification cards, an achievement list, and a dark green contact footer. A CSS-only theme switch in the nav (no JavaScript, using `:has()`) toggles the whole portfolio between light and dark green themes. Hover effects stay light: soft green tint, border color changes, and a small shadow lift. Layouts adapt down to 320 px with breakpoints at 820, 640, and 420 px.
- **Conditional rendering:** every section, nav link, hero action, and footer block is included only when it has data. If there is no contact data, there is no contact call-to-action. There are no empty headings or placeholder strings.
- **Nav composition:** the top nav contains About, Skills, Experience, Projects, and Contact, each shown only when its section exists. Education, Certifications, and Achievements are rendered as sections with their own headings, but are not added to the primary nav.
- **Security:** all resume-derived text and attribute values pass through `escapeHtml()`. Links are validated before reaching the template. The document includes a restrictive CSP meta tag (`default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:`), which allows only inline code and local `data:`/`blob:` images, so the page cannot fetch anything from the network. The only script is a small inline helper that moves the hero glass lens (and builds its displacement-map filter where supported) and reorders project cards on drag or arrow keys. It is omitted entirely when there is no hero and fewer than two projects.
- **Self-contained:** all CSS is inline; the portfolio uses display and monospace font stacks with system fallbacks, so it makes zero network requests. It opens cleanly from a downloaded file with no server.
- **Responsive and accessible:** semantic landmarks, skip link, focus-visible styles, labelled navigation and sections, `aria-hidden` decoration, sufficient contrast, and a CSS-only mobile nav (hidden checkbox plus label) at widths up to 820 px.
- The same server-rendered HTML is returned in the upload response (for instant preview and download) and saved to Vercel Blob (for the permanent public link), so the preview, download, and public page are byte-identical.

### 4. Persistent public links and endpoints

- `POST /api/upload` renders the HTML, generates a random UUID, and saves the HTML to Vercel Blob at `portfolios/<id>.html` with `access: 'public'`, `addRandomSuffix: false`, and no TTL, so the portfolio does not expire. It returns `{ id, filename, shareUrl, html, data, meta }` where `shareUrl` is `/p/<id>`.
- `GET /p/:id` looks up the stored HTML and serves it as `text/html; charset=utf-8` with the same restrictive CSP as a response header, plus `X-Content-Type-Options`, `Referrer-Policy`, and long-lived immutable caching. Anyone can open the link without authentication. Unknown or malformed ids return a styled 404 page; storage failures return a friendly 503 page.
- `GET /api/portfolio/:id` serves the same stored HTML for API clients; an unknown id returns the JSON error `404 PORTFOLIO_NOT_FOUND`.
- Only the rendered HTML is stored, not the uploaded PDF or the raw resume text. The PDF buffer and extracted text live only in request memory and are released after the response; **View resume** still uses the local `File` object.
- Portfolio URLs use unguessable UUIDv4 ids, so links are shareable without being enumerable or listed anywhere. The Blob store itself is public (required for direct CDN reads), and the app serves every portfolio through its own `/p/<id>` URL on the app's domain.
- This design keeps the single-project Vercel deployment reliable: Vercel Functions can cold-start or run on different instances, so an in-memory `Map` would lose portfolios. Vercel Blob provides durable shared storage without running a database.
- The client derives the download filename from `filename` (for example `portfolio-aarav-mehta.html`), previews the HTML in a sandboxed iframe, builds the full public URL from `shareUrl`, opens full screen from a Blob URL, and opens the original PDF from the local `File` object. Blob URLs are revoked when the result view unmounts.

### 5. Frontend

- `client/src/App.jsx` is a small state machine: `idle -> processing -> success | error`.
- Client-side validation gives instant feedback for wrong file type, empty files, and files over 4 MB. The server repeats every check for safety.
- Upload progress comes from `XMLHttpRequest.upload.onprogress`; after the upload completes, the progress bar eases toward 92% while the server works, and completes at 100% when the response arrives. It does not claim an exact server-side percentage.
- The result view renders the preview in a sandboxed iframe (`sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox"`, deliberately without `allow-same-origin`, so the portfolio cannot read or modify the app page) using `srcdoc={html}`. The sandbox allows the inline lens/reorder script and external project links. Alongside it are a public link panel (read-only full URL, **Copy link** with clipboard fallback and "Link copied" feedback, **Open public page** in a new tab), **Download HTML** (a `download` link backed by a Blob URL of the returned HTML), **View resume** (opens a Blob URL of the locally held PDF in a new tab), **View full screen** (opens the HTML Blob URL in a new tab so the portfolio runs without the app around it), and **Upload another**. The preview bar shows the public `/p/<id>` address.
- Errors show a clear message and a **Try another resume** button. Network failures and timeouts on the client are also handled.
- The app UI uses a clean white-and-green developer theme: off-white paper, near-black ink, spring-green accents, dark terminal-style panels, condensed display type and mono labels. It uses Google Fonts (Anton and IBM Plex Mono) with system fallbacks; the generated portfolio itself does not load external fonts.
- A clean white sticky nav sits above every view. The nav's step pills (`01 Upload`, `02 Build`, `03 Preview`) highlight the current stage, and the right-hand pill opens the file picker on the landing page or starts over from the other stages.
- The landing page pairs an oversized `Resume in. / Portfolio out.` hero (second line in deep green) with a light, dashed-border upload card and a three-step "How it works" list. The privacy notes sit in a dark green-black band below.

### 6. CORS, headers, and configuration

- CORS is restricted to an origin allowlist from `CLIENT_ORIGIN`, defaulting to `http://localhost:5173` and `http://127.0.0.1:5173`. There is no wildcard. Requests without an `Origin` header (curl, same-origin, server-to-server) are allowed.
- On Vercel the deployment's own URLs are added automatically from `VERCEL_PROJECT_PRODUCTION_URL`, `VERCEL_BRANCH_URL`, and `VERCEL_URL`, so same-origin browser uploads work without extra configuration. Add a custom domain to `CLIENT_ORIGIN` if you attach one.
- In development, Vite proxies `/api` and `/p` to `http://127.0.0.1:${PORT || 5000}`, so the browser sees same-origin requests and both the iframe preview and public links work without CORS issues.
- Public portfolio pages (`GET /p/:id`) are mounted before the CORS middleware so a shared link opens from any browser or origin. API responses are not cached and Express disables `X-Powered-By`; stored portfolio pages are immutable and cached for a year.
- All configuration is environment-based (`server/config.js`, `client/vite.config.js`). No secrets are hard-coded. The server loads the project-root `.env` first, then `.env.local` (matching Vite's precedence), then an optional `server/.env` override.
- LLM failures log only the error class; resume text and API keys are never logged.

## Setup and run

**Prerequisites:** Node.js `>= 22.12.0` and npm. This project uses npm workspaces (`client`, `server`).

```bash
# 1. Install all workspace dependencies from the project root
npm install

# 2. Optional: create a local env file. Leave both API keys empty to use the fallback parser.
#    (Windows PowerShell: Copy-Item .env.example .env)
cp .env.example .env

# 3. Add BLOB_READ_WRITE_TOKEN so uploads can be saved for public links.
#    If the project is linked to Vercel with a connected Blob store, pull it:
vercel env pull .env.local --environment development

# 4. Start the API and the Vite client together
npm run dev
```

Open **http://127.0.0.1:5173** and upload `samples/sample-resume.pdf`.

`BLOB_READ_WRITE_TOKEN` is required: generated portfolios are saved permanently to Vercel Blob, and `/p/<id>` reads them back. In the Vercel dashboard, create a public Blob store (or use `vercel storage create <name> --type blob --access public`) and connect it to the project; Vercel adds the token to the project's environments automatically.

You can also start the apps separately in two terminals:

```bash
# Terminal 1 — Express API on http://127.0.0.1:5000
npm run dev:server

# Terminal 2 — Vite client on http://127.0.0.1:5173
npm run dev:client
```

| Root script | What it does |
| --- | --- |
| `npm run dev` | Starts API and client together with `concurrently` |
| `npm run dev:server` | Starts the Express API with `node --watch` (port 5000 by default) |
| `npm run dev:client` | Starts the Vite dev server on `127.0.0.1:5173` with `/api` proxying |
| `npm run build` | Builds the production client into `client/dist` |
| `npm run start` | Starts the API with plain `node` (no watcher) |
| `npm run generate:sample` | Regenerates `samples/sample-resume.pdf` |

**Quick manual test**

1. Start both apps with `npm run dev`.
2. Upload `samples/sample-resume.pdf`. You should see the processing view, then a result page headed "Your portfolio is ready, Aarav." with a live iframe preview, a **Public link is live** panel, and "Built with the local parser" when no key is configured.
3. Click **Copy link** (feedback changes to **Link copied**) and **Open public page**; the portfolio should open at `/p/<id>` without any login, and the URL should still work in a new browser or private window.
4. Click **Download HTML** and open the downloaded `portfolio-aarav-mehta.html` directly from disk. It should render completely offline with working nav links and no console errors.
5. Click **Upload another** and upload a non-PDF file (for example a `.txt`). The error view should explain that the file is not a PDF and offer **Try another resume**.

## Deploy on Vercel

The frontend and API deploy together as one Vercel project. `vercel.json` runs `npm ci` and `npm run build`, serves `client/dist` as static files, rewrites `/api/*` and `/p/*` to the single Node.js Function in `api/index.js`, and gives the function a 90-second `maxDuration` (enough for the 30-second LLM timeout, one retry, PDF parsing, and the Blob write).

Live demo: <https://resume-to-portfolio-five.vercel.app>

**Steps**

1. Import the repository at <https://vercel.com/new> (or link it with the CLI: `vercel link --yes --project resume-to-portfolio`).
2. Create a **public** Vercel Blob store and connect it to the project so `BLOB_READ_WRITE_TOKEN` is added to production, preview, and development:
   ```bash
   vercel storage create resume-portfolios --type blob --access public
   vercel storage connect resume-portfolios --auth token --add-rw-token --yes
   ```
   You can also create/connect the store from **Project → Storage** in the dashboard. Do not set a TTL/expiration on the store; portfolios are meant to stay accessible permanently.
3. Add the environment variables in **Project → Settings → Environment Variables** (or with `vercel env add <NAME> --environment production --value <value>`):
   - `BLOB_READ_WRITE_TOKEN` (added automatically when the Blob store is connected)
   - `GROQ_API_KEY` (recommended), or `GEMINI_API_KEY`
   - `GROQ_MODEL`, `GEMINI_MODEL`, `LLM_PROVIDER`, `LLM_TIMEOUT_MS` (optional; sensible defaults exist)
   You can leave both API keys empty to use the local fallback parser.
4. Deploy with `vercel deploy --prod` (or connect Git with `vercel git connect` so every push to `main` deploys).
5. Open the production URL and upload `samples/sample-resume.pdf`. The result view previews, shows a public link, and downloads in the browser; opening `/p/<id>` in any browser serves the saved portfolio without authentication.

**Notes**

- `CLIENT_ORIGIN` does not need to include the `.vercel.app` URL: the API automatically allows `VERCEL_PROJECT_PRODUCTION_URL`, `VERCEL_BRANCH_URL`, and `VERCEL_URL`. Add any custom domain to `CLIENT_ORIGIN` in the Vercel dashboard (for example `CLIENT_ORIGIN=https://portfolio.example.com`).
- Uploads are capped at **4 MB** so the multipart request stays under the Vercel Functions **4.5 MB** request-body limit.
- `server/services/pdfParser.js` imports `pdf-parse/worker` and sets the inline PDF.js worker with `getData()`, which avoids missing native canvas/worker files in serverless bundles. `vercel.json` also includes `node_modules/@napi-rs/**` for the canvas bindings.
- Public links use unguessable UUIDs, and only the generated HTML is stored. The uploaded PDF is never saved to Blob. Anyone who has a portfolio link can view it; portfolios are not listed or indexed by the app.
- Keep `.env`/`.env.local` local only; none of the secrets are committed. `api/package.json` marks `api/index.js` as ESM so the root non-module `package.json` does not break the import of `server/app.js`.
- For local development, run `vercel env pull .env.local --environment development` (ignored by git) to get `BLOB_READ_WRITE_TOKEN`; `server/config.js` loads `.env.local` after `.env`.

## API key configuration

Copy `.env.example` to `.env` and set values as needed. Set `GROQ_API_KEY` or `GEMINI_API_KEY` (or both, with `LLM_PROVIDER`) for AI extraction.

| Variable | Default | Purpose |
| --- | --- | --- |
| `LLM_PROVIDER` | `auto` | `auto`, `groq`, or `gemini`. `auto` uses Groq if `GROQ_API_KEY` is set, else Gemini |
| `GROQ_API_KEY` | empty | Groq API key. Empty skips Groq |
| `GROQ_MODEL` | `openai/gpt-oss-120b` | Groq model used by the chat completions call |
| `GEMINI_API_KEY` | empty | Gemini API key (free tier supported). Empty skips Gemini |
| `GEMINI_MODEL` | `gemini-3.8-flash` | Gemini model used by the generateContent call |
| `PORT` | `5000` | Express API port; also drives the Vite `/api` proxy target |
| `HOST` | `127.0.0.1` | API bind address |
| `CLIENT_ORIGIN` | `http://localhost:5173,http://127.0.0.1:5173` | Comma-separated allowed browser origins for CORS; Vercel deployment URLs are added automatically |
| `LLM_TIMEOUT_MS` | `30000` | Per-attempt LLM request timeout in milliseconds |
| `BLOB_READ_WRITE_TOKEN` | empty | Vercel Blob read-write token for the public portfolio store. Required for uploads and `/p/<id>` links; added automatically by connecting a Blob store on Vercel |
| `VITE_API_BASE_URL` | empty | Optional client override. Empty means "same origin, use the Vite `/api` proxy in dev". Set to the API origin for separate deployments |

- Create a Groq key at <https://console.groq.com/keys> and set `GROQ_API_KEY=...`, or create a free Gemini key at <https://aistudio.google.com/apikey> and set `GEMINI_API_KEY=...`. Restart the API server after a change. Never commit `.env`; `.gitignore` ignores `.env` and `.env.*` except `.env.example`.
- With both keys set, `LLM_PROVIDER=auto` uses Groq. Set `LLM_PROVIDER=gemini` to use Gemini instead. The API server log line shows which provider is active.
- `server/config.js` reads the project-root `.env`, then `.env.local` (created by `vercel env pull`), then an optional `server/.env` override. Vite reads the same root env files.
- For a separate frontend/backend deployment, build the client with `VITE_API_BASE_URL=https://your-api-host` and add the client origin to `CLIENT_ORIGIN` (for CORS).

## Behaviour when no key is provided

- No active key is configured (for example `GROQ_API_KEY` and `GEMINI_API_KEY` are blank or unset, or `LLM_PROVIDER` names a provider with no key): the server skips the LLM call and runs `fallbackParser.js` directly.
- The full pipeline still runs: extraction, validation, cleaning, template rendering, permanent Blob save, public link serving, browser preview, download, resume viewing, and error handling all work the same way.
- The API response has `meta.extractor: "fallback"` and `meta.fallbackReason: "MISSING_API_KEY"`. The result view shows the badge **Built with the local parser** and the note "No Groq or Gemini API key is configured. The built-in parser structured this portfolio."
- When a key is configured but the LLM call fails, the app continues with the fallback parser and reports why in the UI:
  - `TIMEOUT` (30-second timeout), `RATE_LIMIT` (HTTP 429), `AUTH_ERROR` (invalid key), `INVALID_OUTPUT` (invalid JSON/schema after the one retry), `BLOCKED` (safety/recitation block), `NETWORK_ERROR`, or `API_ERROR`.
- If a key is set and the LLM call succeeds, `meta.extractor` is `"groq"` or `"gemini"`, `meta.model` is the model name, and the UI shows **Structured with Groq** or **Structured with Gemini**.

## API reference

### `POST /api/upload`

- Content type: `multipart/form-data`
- Field: `resume` (single PDF file, max 4 MB)
- Success: `201 Created`

```json
{
  "id": "6f0617aa-556b-45ba-9025-4e5f2dd7e682",
  "filename": "portfolio-aarav-mehta.html",
  "shareUrl": "/p/6f0617aa-556b-45ba-9025-4e5f2dd7e682",
  "html": "<!doctype html> ... (self-contained portfolio document)",
  "data": {
    "name": "Aarav Mehta",
    "headline": "Senior Software Engineer",
    "about": "Software engineer with 7 years of experience...",
    "contact": {
      "email": "aarav.mehta@example.com",
      "phone": "+1 (415) 555-0137",
      "location": "San Francisco, CA",
      "links": [{ "label": "LinkedIn", "url": "https://www.linkedin.com/in/aarav-mehta-demo" }]
    },
    "education": [],
    "experience": [],
    "skills": {},
    "projects": [],
    "certifications": [],
    "achievements": []
  },
  "meta": {
    "extractor": "fallback",
    "fallbackReason": "MISSING_API_KEY",
    "fallbackMessage": "No Groq or Gemini API key is configured. The built-in parser structured this portfolio.",
    "pages": 2,
    "linksFound": 6
  }
}
```

`html` is the complete self-contained portfolio document. The exact same HTML is saved to Vercel Blob at `portfolios/<id>.html` and served permanently at `shareUrl` (`/p/<id>`). The client previews it in an iframe and downloads it as `filename` (derived from the extracted name, for example `portfolio-aarav-mehta.html`, or `portfolio.html` if no name is available). The original PDF is never stored; **View resume** uses the `File` the user selected.

### `GET /p/:id`

- Public, permanent portfolio page (also works as `/p/<id>` on the deployment).
- Success: `200 OK`, `Content-Type: text/html; charset=utf-8`, the exact stored HTML, the portfolio CSP header, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, and `Cache-Control: public, max-age=31536000, immutable`.
- Unknown or malformed id: `404 Not Found` with a styled HTML "Portfolio not found" page.
- Blob/network failure: `503 Service Unavailable` with a styled HTML "temporarily unavailable" page.

### `GET /api/portfolio/:id`

- Same stored HTML and headers as `GET /p/:id`, under the API namespace.
- Unknown or malformed id: `404` JSON `{ "error": { "code": "PORTFOLIO_NOT_FOUND", "message": "Portfolio not found." } }`.
- Blob/network failure: `502` JSON `{ "error": { "code": "PORTFOLIO_LOAD_FAILED", ... } }`.

Any other unknown API route returns `404 NOT_FOUND`. Portfolios have no expiry, so a valid link remains available permanently as long as the Blob store and deployment exist.

### Error response shape

```json
{
  "error": {
    "code": "PDF_NO_TEXT",
    "message": "No selectable text was found in this PDF. It looks like a scanned or image-only file. Upload a text-based PDF exported from your resume editor."
  }
}
```

Each generated portfolio is stored permanently in Vercel Blob and can be opened later through its `/p/<id>` link from any browser. Closing the tab does not remove it; the only copy of the original PDF is the one still open in the user's browser tab (and any local download).

## Error handling summary

All server errors leave through `server/middleware/errorHandler.js`. Every error the user can act on is shown in the UI with a specific message and a **Try another resume** action.

| Condition | Where it is caught | HTTP | Code | What the user sees |
| --- | --- | --- | --- | --- |
| No file in `resume` field | `routes/upload.js` | 400 | `NO_FILE` | "No file was uploaded. Choose a PDF resume and try again." |
| Wrong field name / multiple files | multer + error handler | 400 | `INVALID_UPLOAD` | "Upload one PDF file in the \"resume\" field." |
| Non-PDF MIME type | client pre-check, multer `fileFilter` | 415 | `UNSUPPORTED_FILE_TYPE` | "That file is not a PDF. Upload a PDF resume and try again." |
| Fake `.pdf` (missing `%PDF-`) | client/server check | 415 | `INVALID_PDF` | "That file is not a valid PDF. Check that it is a real PDF..." |
| File over 4 MB | client pre-check, multer limit | 413 | `FILE_TOO_LARGE` | "Your file is larger than 4 MB. Upload a smaller PDF and try again." |
| Corrupt/unreadable PDF | `pdfParser.js` | 422 | `PDF_CORRUPT` | "This PDF could not be read. It may be damaged or corrupt. Export it again and retry." |
| Password-protected PDF | `pdfParser.js` | 422 | `PDF_PASSWORD_PROTECTED` | "This PDF is password-protected. Remove the password, save a new copy, and upload it again." |
| Scanned/image-only PDF (no selectable text) | `pdfParser.js` | 422 | `PDF_NO_TEXT` | Explains that no selectable text was found and asks for a text-based PDF |
| Portfolio saved to Blob failed | `services/portfolioStore.js` | 502 | `PORTFOLIO_SAVE_FAILED` | "Your portfolio was generated but could not be saved for sharing. Please try again." |
| Unknown portfolio link (`/p/:id`) | `routes/portfolio.js` | 404 | — | Styled HTML "Portfolio not found" page |
| Unknown portfolio id (`/api/portfolio/:id`) | `routes/portfolio.js` | 404 | `PORTFOLIO_NOT_FOUND` | "Portfolio not found." |
| Blob read failed (`/p/:id`) | `services/portfolioStore.js` | 502 (HTML 503 page) | `PORTFOLIO_LOAD_FAILED` | "Portfolio temporarily unavailable" page |
| Disallowed browser origin | CORS middleware | 403 | `CORS_NOT_ALLOWED` | Request is refused by the API |
| Unknown API route | `app.js` | 404 | `NOT_FOUND` | "API route not found." |
| LLM failure (no key, timeout, 429, auth, invalid output, blocked, network) | `resumeService.js` | 201 | — | Not shown as an error: the fallback parser continues, and the result view explains which fallback path was used |
| Network error / timeout from the API / server 5xx | `client/src/api.js` | — | `NETWORK_ERROR`, `CLIENT_TIMEOUT`, `SERVER_UNAVAILABLE`, `REQUEST_FAILED` | Error view with a clear message and **Try another resume** |

Client-side ordering: MIME/extension check, empty file check, size check, then upload. The client only pre-checks the easy cases; the server is the authority for magic bytes, PDF parsing, and content extraction. Unexpected exceptions return a generic `500 INTERNAL_ERROR` without leaking internals.

## Project structure

```text
.
├── .env.example                 # Safe env template (API keys left empty)
├── .gitignore                   # node_modules, .env*, dist, uploads, logs
├── package.json                 # npm workspaces + root dev/build/start scripts
├── package-lock.json
├── vercel.json                  # Vercel build, static output, /api and /p rewrites, function settings
├── api/
│   ├── index.js                 # Vercel Node.js Function entry point
│   └── package.json             # Marks the function folder as ESM
├── README.md
├── client/                      # React + Vite frontend
│   ├── index.html
│   ├── package.json
│   ├── vite.config.js           # 127.0.0.1:5173, /api proxy, root envDir
│   ├── public/favicon.svg
│   └── src/
│       ├── main.jsx
│       ├── App.jsx              # idle -> processing -> success | error state machine
│       ├── api.js               # XHR upload with progress + API URL helpers
│       ├── styles.css           # App UI styles and responsive rules
│       └── components/
│           ├── AppHeader.jsx
│           ├── UploadView.jsx
│           ├── ProcessingView.jsx
│           ├── ResultView.jsx
│           ├── ErrorView.jsx
│           └── Icons.jsx
├── server/                      # Express API
│   ├── index.js                 # Starts the HTTP server
│   ├── app.js                   # CORS, routes, 404, error middleware
│   ├── config.js                # Env loading and validated config
│   ├── package.json
│   ├── middleware/
│   │   ├── upload.js            # multer memory storage, MIME + size checks
│   │   └── errorHandler.js      # Central API error formatting
│   ├── routes/
│   │   ├── upload.js            # POST /api/upload (render, save to Blob, return html + shareUrl)
│   │   └── portfolio.js         # GET /p/:id and GET /api/portfolio/:id public HTML serving
│   ├── services/
│   │   ├── portfolioStore.js    # Vercel Blob put/get for permanent portfolio HTML
│   │   ├── pdfParser.js         # Text, links, page count, PDF error mapping, inline PDF.js worker
│   │   ├── llm.js               # Groq and Gemini calls, prompt, retry, fence stripping
│   │   ├── fallbackParser.js    # No-key / failure heuristic parser
│   │   ├── validator.js         # zod schema + cleaning + URL safety
│   │   └── resumeService.js     # LLM-then-fallback orchestration
│   ├── templates/
│   │   └── portfolio.js         # Self-contained HTML template + inline CSS and lens/reorder script
│   ├── utils/
│   │   ├── AppError.js          # Error class with HTTP status and code
│   │   └── links.js             # URL regex extraction and dedupe
│   └── scripts/
│       └── generateSampleResume.js  # Builds the synthetic sample PDF
├── samples/
│   ├── sample-resume.pdf        # Fictional two-page resume for demos
│   └── README.md                # What is in the sample and how to regenerate it
└── screenshots/
    ├── 01-landing.png
    ├── 02-processing.png
    ├── 03-result.png
    ├── 04-portfolio.png
    ├── 05-error.png
    ├── 06-mobile-landing.png
    ├── 07-mobile-portfolio.png
    └── 08-mobile-result.png
```

## Screenshots

All screenshots were captured from the running app using `samples/sample-resume.pdf` in local fallback mode (no API key), except the error state, which uses a small invalid PDF.

### Landing page

![Resume to Portfolio landing page with drag-and-drop upload panel](screenshots/01-landing.png)

### Processing state

![Processing view showing the uploaded PDF, upload progress bar, and build steps](screenshots/02-processing.png)

### Result view with live portfolio preview

![Result view with iframe preview and Download HTML, View resume, View full screen, and Upload another buttons](screenshots/03-result.png)

### Generated portfolio (full page)

![Full-page generated portfolio with hero and draggable lens, about, skills, experience, projects, education, certifications, achievements, and contact footer](screenshots/04-portfolio.png)

### Error state

![Error view for a corrupt PDF with a Try another resume button](screenshots/05-error.png)

### Mobile views

| Landing | Result | Generated portfolio |
| --- | --- | --- |
| ![Mobile landing page](screenshots/06-mobile-landing.png) | ![Mobile result view](screenshots/08-mobile-result.png) | ![Full-page mobile portfolio with the CSS-only nav collapsed behind the menu button](screenshots/07-mobile-portfolio.png) |

## Design decisions (for interview discussion)

1. **LLM-first with a real deterministic fallback.** The assessment asks for reliability over extras. Groq or Gemini gives better structure on varied resumes, while the heuristic parser keeps the product fully usable without a key, during rate limits, or after a timeout. Both paths share the same schema and validation, so fallback does not complicate the template or frontend.
2. **One provider boundary file.** All Groq- and Gemini-specific code lives in `server/services/llm.js`; `resumeService.js` only picks the active provider, calls `extractResumeWithLLM()`, and catches `LlmError`. Adding or swapping a provider means adding one HTTP call and keeping the shared prompt, not rewriting routes or validation. Using raw `fetch` avoids adding SDK dependencies and makes both request shapes visible. Gemini support is opt-in through `GEMINI_API_KEY` and `LLM_PROVIDER`, so it adds no cost to the Groq path.
3. **Retry only when retrying can help.** Invalid JSON, schema mismatches, and empty output are model-output problems, so the code retries once with a short repair note. Timeouts, 429s, auth failures, and network errors are not retried with the same request; they go straight to the fallback to avoid making users wait twice for a failing service.
4. **Validate at both boundaries.** The browser gives immediate feedback for wrong type and oversize files. The server repeats those checks and adds the real `%PDF-` signature check, PDF parsing, and zod validation because client checks are only a convenience. zod's input is tolerant of nulls and loose lists (common LLM output), while the cleaning pass produces a strict canonical object for the template.
5. **Security in depth for a user-content-to-HTML pipeline.** Text and attributes are escaped in the template, URLs are limited to safe schemes before rendering, the iframe is sandboxed without same-origin access, and the generated document has a restrictive CSP served both as a meta tag and as a response header (it cannot fetch anything over the network) and only one small self-contained inline script. Uploaded PDFs and raw resume text never touch disk, a database, or Blob; the PDF buffer and extracted text live only in request memory and are released after the response. Only the final rendered HTML is stored, and only under an unguessable UUID path.
6. **Render once, deliver from one source of truth.** The portfolio HTML is generated once after validation, saved to Blob, and returned in the upload response. The client uses those exact bytes for the iframe preview (`srcdoc`) and the Blob download, while `/p/<id>` streams the same saved bytes, so preview, download, and public page never drift apart.
7. **Permanent public links with Vercel Blob, not a database.** Vercel Functions may cold-start or run on different instances, so an in-memory `Map` would lose portfolios unpredictably. The product requires that a generated portfolio stays publicly accessible forever, so each upload writes one self-contained HTML object to a public Vercel Blob store at a deterministic `portfolios/<uuid>.html` path with no TTL. The app serves it through its own `/p/<id>` URL on the same domain, avoiding raw storage URLs in the UI while keeping the deployment to one project with no database, accounts, or Redis. UUIDv4 ids make links unguessable without needing auth; the tradeoff is that anyone with a link can view the portfolio, and there is no UI to list, edit, or revoke portfolios.
8. **Static output, not a mini-site.** The generated portfolio is one HTML file with inline CSS, system fonts, one small inline script, no external JS, and a CSS-only mobile menu and theme switch. It can be emailed, committed, or opened from disk, and it doesn't depend on the Node server or any third-party CDN.
9. **No fake precision in progress reporting.** Real upload progress comes from XHR events; server processing time is unknown, so the bar eases toward 92% instead of jumping to arbitrary milestones. That is honest and still gives continuous feedback.
10. **PDF link extraction is best-effort.** Link annotations are read with pdf-parse's page info where available, and visible URLs in text are also scanned. Annotation failure does not fail the request; regex fallback still finds URLs. The redirect/LinkedIn shortener limitation is inherent to resume PDFs and is acceptable for this scope.

## Scope decisions and limitations

**Included, as specified:** single PDF upload flow, Groq or Gemini structured extraction with strict JSON prompt, local fallback parser, zod validation and cleaning, one server-rendered portfolio template (with a CSS-only light/dark switch, draggable hero lens, and reorderable project deck), permanent Blob-backed public portfolio links at `/p/<id>`, browser preview and HTML download, original-resume viewing from the local file, clear error states, responsive frontend, Vercel single-project configuration, README, env example, sample PDF, screenshots.

**Explicitly out of scope (not built):** authentication/user accounts, database, Redis, multiple portfolio templates or app-level theme switching (the generated portfolio has its own light/dark switch), manual data editing in the UI, OCR for scanned PDFs, PDF output, CI pipelines beyond Vercel's own Git integration, analytics, and third-party integrations. The app is a single-user tool; there is no admin panel, no user dashboard, no portfolio listing, and no share-link edit/delete management.

**Tradeoffs to know about:**

- **No OCR:** scanned or image-only PDFs are rejected with an explanation. Supporting them would require an OCR service or local OCR engine, which adds weight and privacy considerations.
- **Heuristic fallback quality varies:** unusual multi-column layouts, tables, or creative headings may be parsed imperfectly. The fallback covers common single-column resume formats; the LLM path handles more variation when a key is configured.
- **Public links are permanent and view-only:** each generated portfolio is stored indefinitely in Vercel Blob and served at `/p/<id>`. There is no expiry, edit, or revoke flow in the UI, and anyone who has the unguessable link can view it. The uploaded PDF is never stored. Deleting the Blob store or objects would break existing links; the downloaded HTML remains a self-contained permanent copy.
- **LLM availability:** success depends on a valid key, model access, quota, and network access for the selected provider. Any failure degrades to the fallback rather than failing the request.
- **CORS is allowlist-based:** for local development the defaults cover `localhost:5173` and `127.0.0.1:5173`; Vercel deployment URLs are added automatically. Custom domains must be added to `CLIENT_ORIGIN`.
- **No per-user rate limiting:** the assessment does not require it; provider 429 responses are handled by falling back.

## Verification notes

During development the following checks were run; the temporary test scripts were removed before handoff.

- **API smoke and error tests (local and production):** sample upload returned `201` with `{ id, filename, shareUrl, html, data, meta }`; `shareUrl` was `/p/<uuid>` matching `id`; the returned HTML starts with `<!doctype html>`, contains the restrictive CSP meta tag, and includes the inline lens/reorder script; `filename` is `portfolio-aarav-mehta.html`. `GET /p/<id>` returned `200 text/html; charset=utf-8` with byte-identical HTML, CSP and immutable cache headers, no auth redirect, and also worked from a fresh app instance and with a foreign `Origin`; `GET /api/portfolio/<id>` returned the same HTML. Unknown/malformed ids returned a styled `404` HTML page on `/p/<id>` and `404 PORTFOLIO_NOT_FOUND` on the API route. Error cases returned the expected codes for non-PDF MIME (`UNSUPPORTED_FILE_TYPE`), fake PDF/spoofed magic bytes (`INVALID_PDF`), missing file (`NO_FILE`), over-4 MB (`FILE_TOO_LARGE`), and disallowed CORS origin (`CORS_NOT_ALLOWED`); earlier rounds also covered wrong field (`INVALID_UPLOAD`), corrupt PDF (`PDF_CORRUPT`), password-protected PDF, and blank/no-text PDF.
- **Vercel production checks (Blob-backed public links):** `GET /` and the hashed JS/CSS assets returned `200`; `POST /api/upload` with `samples/sample-resume.pdf` returned `201` in about 3.5 s with `meta.extractor: "groq"`, 2 pages, 6 links, and the same-origin `Access-Control-Allow-Origin`; the returned `/p/<id>` link opened without authentication and returned byte-identical HTML on repeat requests (including with a foreign `Origin`), and `/api/portfolio/<id>` matched it; `/p/<unknown>` returned `404` HTML and `/api/portfolio/<unknown>` returned `404 PORTFOLIO_NOT_FOUND`; a 4 MB + 10 byte PDF returned `413 FILE_TOO_LARGE`; a disallowed origin returned `403 CORS_NOT_ALLOWED`; wrong MIME, bad magic bytes, and missing file returned `415`, `415`, and `400`. The serverless PDF.js setup uses `pdf-parse/worker` + `CanvasFactory` + `getData()` after an earlier deploy without it failed with a missing canvas/worker error.
- **LLM service (mocked Groq and Gemini transports):** fenced JSON was stripped and cleaned; invalid JSON was retried once; a schema failure was retried once and then returned `INVALID_OUTPUT`; HTTP 429 did not retry and fell back as `RATE_LIMIT`; a timeout fell back as `TIMEOUT`; Groq 401 and Gemini 400 `API_KEY_INVALID` mapped to `AUTH_ERROR`; blocked Gemini responses mapped to `BLOCKED`; provider selection picked Groq first in `auto` mode and Gemini when forced or when only `GEMINI_API_KEY` is set; successful output set `meta.extractor` to `groq` or `gemini`. Live Groq output was checked once with a valid key. **No live Gemini request was made**, because no Gemini key was available in this environment; live Gemini behaviour should be verified after setting `GEMINI_API_KEY` and `LLM_PROVIDER=gemini`.
- **Parser and template:** synthetic layouts for creative and sparse resumes parsed correctly; letter-spaced headings were detected; section rendering stayed conditional (empty data renders no sections, no nav, and no script; name-only renders just the hero and footer bar; a single project has no drag grip and no script without a hero); hostile HTML/JS payloads were escaped, invalid email/phone were dropped, and `javascript:`/`data:`/`vbscript:` links were rejected; the rendered document contained no external scripts, stylesheets, or fonts (only inline CSS and one inline script) and its CSP blocks all network access.
- **Browser end-to-end (headless Chromium, desktop 1440 px and mobile 390 px):** header and hero upload buttons open the file picker; a non-PDF file shows the error view and recovers via **Try again**; a valid PDF shows the processing view and then the result view; **Upload another** and the nav **01 Upload** step return to the landing page; all error states recover with **Try another resume**; the sandboxed `srcdoc` iframe renders the portfolio and blocks parent-page access; **Download HTML** saves a Blob copy identical to the preview HTML; **View resume** opens a Blob URL of the local PDF; **View full screen** opens the HTML Blob URL. On the generated portfolio directly: the CSS-only theme switch changes the body background from white to `rgb(8, 18, 14)`; the hero lens builds its displacement filter (`data-refract="true"`) and moves when dragged; a project card reorders with the ArrowRight/ArrowLeft keys and keeps focus; the only network requests are the document itself and a `blob:` filter map, with no failed requests and no console errors or warnings. The mobile CSS-only nav toggles open and closed; no horizontal overflow appeared on landing, result, or portfolio at either width. These browser checks predate the Blob-backed public-link result view; the new public link panel (Copy link feedback, Open public page) should be click-through verified once in a browser.
- **Build:** `npm run build` succeeds for the client; server modules pass syntax checks; Vercel production build and function bundling succeed with `@vercel/blob`.

**Not verified:** a live Gemini API call (Groq was verified live both locally and on Vercel), a real browser click-through of the final result view including the **Copy link** / **Open public page** controls on the production URL, and real-world resumes beyond the synthetic samples. These are documented above as expected behaviour and depend on the environment/key and the variety of input documents.
