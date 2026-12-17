# Resume to Portfolio

Upload a PDF resume and get a polished, responsive, self-contained portfolio website. The app reads the resume, organises it into a fixed JSON schema, previews the generated site in the browser, and lets the user download it as one HTML file with inline CSS, a small inline script, and no external JavaScript or network requests.

It works end to end **without an API key**: Groq or Gemini is used when its key is set (`GROQ_API_KEY` or `GEMINI_API_KEY`), and a deterministic local parser takes over when no key is set or the LLM call fails.

## Overview

- **Input:** one text-based PDF resume (up to 5 MB), through drag-and-drop or a file picker.
- **Output:** structured resume data, a live iframe preview, and a downloadable standalone portfolio HTML file.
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
| Storage | In-memory `Map` | UUID IDs, 1-hour TTL, max 200 entries |
| Dev tooling | `concurrently`, `pdfkit` (sample generation only) | `npm run dev`, `npm run generate:sample` |

Out of scope by design: database, authentication, Redis, multiple templates, and CSS frameworks.

## Features

- Drag-and-drop or click-to-browse PDF upload with client-side and server-side validation.
- MIME type check (`application/pdf`) **and** `%PDF-` magic-byte check.
- 5 MB upload limit enforced in both the browser and multer.
- PDF text extraction plus hyperlink extraction from PDF link annotations and URL regex scan.
- Groq or Gemini extraction with a JSON-only prompt, code-fence stripping, zod validation, and a single retry for invalid JSON or schema failures. Pick the provider with `LLM_PROVIDER`.
- 30-second LLM timeout, configurable with `LLM_TIMEOUT_MS`.
- Deterministic fallback parser that extracts contact details, sections, education, experience, skills, projects, certifications, and achievements.
- A single server-rendered portfolio template with a light white-and-green theme that matches the app: white surfaces, soft green-tinted panels, near-black ink, spring-green accents, deep green highlights, condensed display headings, and monospace labels. It has sticky navigation with a CSS-only light/dark theme switch, a compact hero with a draggable liquid-glass lens and an auto-generated initials monogram, a summary-driven about section, a sticky skill-card stack, numbered experience rows, a swipeable project deck whose cards can be reordered by drag or arrow keys (with GitHub and live link buttons), numbered education rows, certification cards, an achievement list, and a dark green contact footer.
- Conditional sections only: no empty headings, no placeholder text, and no invented content.
- All user-derived text is HTML-escaped; links are restricted to `http(s)`, `mailto:`, and `tel:` schemes.
- Responsive layout with a CSS-only collapsing mobile menu and CSS-only theme switch. The generated portfolio has no external scripts or network requests; one small inline script renders the hero lens effect and handles drag-to-reorder for project cards.
- Result view with a sandboxed iframe preview, **Download HTML**, **View resume** (opens the uploaded PDF in a new tab), **View full screen**, and **Upload another** actions.
- Clear, specific error messages for invalid files, size limits, corrupt PDFs, password-protected PDFs, and scanned/image-only PDFs, with a **Try another resume** action.
- Real upload progress via `XMLHttpRequest`, then an eased progress bar while the server extracts and renders.

## Architecture and implementation approach

```text
React client (Vite, 127.0.0.1:5173)
  |  POST /api/upload  (multipart/form-data, field "resume")
  v
Express API (127.0.0.1:5000)
  |
  |-- multer memory storage -> MIME check + 5 MB limit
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
  |-- services/portfolioStore.js -> in-memory Map (UUID, TTL); keeps cleaned data, HTML, and PDF buffer
  |-- 201 JSON { id, previewUrl, downloadUrl, resumeUrl, data, meta }
  v
Client: iframe /api/portfolio/:id  +  Download HTML -> /api/portfolio/:id/download  +  View resume -> /api/portfolio/:id/resume
```

### 1. Upload and PDF extraction

- `POST /api/upload` accepts one PDF in the `resume` field using multer memory storage (`server/middleware/upload.js`).
- multer checks the MIME type and enforces the 5 MB limit; `server/routes/upload.js` then checks the first five bytes for `%PDF-`. A renamed text file with a fake `application/pdf` MIME type is rejected with `INVALID_PDF`.
- `server/services/pdfParser.js` uses `pdf-parse` (v2) to extract raw text, page count, and link annotations (`getInfo({ parsePageInfo: true })`). URLs in the visible text are also scanned with a regex, then merged and deduplicated. A failed annotation lookup does not discard readable text.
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
- The server-rendered HTML is stored once per generated ID, so preview and download return the exact same bytes. Preview responses add an HTTP CSP with `frame-ancestors`, and download responses set `Content-Disposition: attachment`.

### 4. Storage and endpoints

- `server/services/portfolioStore.js` keeps `{ data, html, meta, resume, createdAt }` in a `Map` keyed by a UUID. Entries expire after one hour and the store is capped at 200 entries, evicting the oldest first.
- `resume` holds the uploaded PDF buffer and original filename so **View resume** can serve the file inline during the same one-hour TTL. Nothing is written to disk, and raw extracted resume text is never stored. Restarting the server clears all generated portfolios and uploaded files; that is acceptable for this scope because there is no database by design.
- The client uses `POST /api/upload` for creation and the three returned URLs for preview, download, and viewing the original resume. Portfolio IDs are non-guessable UUIDs, and unknown or expired IDs return a clear `404`.

### 5. Frontend

- `client/src/App.jsx` is a small state machine: `idle -> processing -> success | error`.
- Client-side validation gives instant feedback for wrong file type, empty files, and files over 5 MB. The server repeats every check for safety.
- Upload progress comes from `XMLHttpRequest.upload.onprogress`; after the upload completes, the progress bar eases toward 92% while the server works, and completes at 100% when the response arrives. It does not claim an exact server-side percentage.
- The result view renders the preview in a sandboxed iframe (`sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox"`, deliberately without `allow-same-origin`, so the portfolio cannot read or modify the app page). The sandbox allows the inline lens/reorder script and external project links. Alongside it are **Download HTML** (a `download` link plus server `Content-Disposition`), **View resume** (opens the uploaded PDF from `/api/portfolio/:id/resume` in a new tab), **View full screen** (opens `/api/portfolio/:id` in a new tab so the portfolio runs on its own URL without the app around it), and **Upload another**.
- Errors show a clear message and a **Try another resume** button. Network failures and timeouts on the client are also handled.
- The app UI uses a clean white-and-green developer theme: off-white paper, near-black ink, spring-green accents, dark terminal-style panels, condensed display type and mono labels. It uses Google Fonts (Anton and IBM Plex Mono) with system fallbacks; the generated portfolio itself does not load external fonts.
- The uploaded PDF is kept in the same in-memory store entry (within the one-hour TTL) and served inline at `/api/portfolio/:id/resume`, so **View resume** can open the original file during that time.
- A clean white sticky nav sits above every view. The nav's step pills (`01 Upload`, `02 Build`, `03 Preview`) highlight the current stage, and the right-hand pill opens the file picker on the landing page or starts over from the other stages.
- The landing page pairs an oversized `Resume in. / Portfolio out.` hero (second line in deep green) with a light, dashed-border upload card and a three-step "How it works" list. The privacy notes sit in a dark green-black band below.

### 6. CORS, headers, and configuration

- CORS is restricted to an origin allowlist from `CLIENT_ORIGIN`, defaulting to `http://localhost:5173` and `http://127.0.0.1:5173`. There is no wildcard. Requests without an `Origin` header (curl, same-origin, server-to-server) are allowed.
- In development, Vite proxies `/api` to `http://127.0.0.1:${PORT || 5000}`, so the browser sees same-origin requests and the iframe preview works without CORS issues.
- Preview, download, and resume responses set `Cache-Control: no-store`, `X-Content-Type-Options: nosniff`, and `Referrer-Policy: no-referrer`. Express disables `X-Powered-By`.
- All configuration is environment-based (`server/config.js`, `client/vite.config.js`). No secrets are hard-coded. The server loads the project-root `.env` first, then an optional `server/.env` override.
- LLM failures log only the error class; resume text and API keys are never logged.

## Setup and run

**Prerequisites:** Node.js `>= 22.12.0` and npm. This project uses npm workspaces (`client`, `server`).

```bash
# 1. Install all workspace dependencies from the project root
npm install

# 2. Optional: create a local env file. Leave both API keys empty to use the fallback parser.
#    (Windows PowerShell: Copy-Item .env.example .env)
cp .env.example .env

# 3. Start the API and the Vite client together
npm run dev
```

Open **http://127.0.0.1:5173** and upload `samples/sample-resume.pdf`.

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
2. Upload `samples/sample-resume.pdf`. You should see the processing view, then a result page headed "Your portfolio is ready, Aarav." with a live iframe preview and "Built with the local parser" when no key is configured.
3. Click **Download HTML** and open the downloaded `portfolio-aarav-mehta.html` directly from disk. It should render completely offline with working nav links and no console errors.
4. Click **Upload another** and upload a non-PDF file (for example a `.txt`). The error view should explain that the file is not a PDF and offer **Try another resume**.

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
| `CLIENT_ORIGIN` | `http://localhost:5173,http://127.0.0.1:5173` | Comma-separated allowed browser origins for CORS and iframe `frame-ancestors` |
| `LLM_TIMEOUT_MS` | `30000` | Per-attempt LLM request timeout in milliseconds |
| `VITE_API_BASE_URL` | empty | Optional client override. Empty means "same origin, use the Vite `/api` proxy in dev". Set to the API origin for separate deployments |

- Create a Groq key at <https://console.groq.com/keys> and set `GROQ_API_KEY=...`, or create a free Gemini key at <https://aistudio.google.com/apikey> and set `GEMINI_API_KEY=...`. Restart the API server after a change. Never commit `.env`; `.gitignore` ignores `.env` and `.env.*` except `.env.example`.
- With both keys set, `LLM_PROVIDER=auto` uses Groq. Set `LLM_PROVIDER=gemini` to use Gemini instead. The API server log line shows which provider is active.
- `server/config.js` reads the project-root `.env` and then an optional `server/.env` (which overrides it). Vite reads the same root `.env`.
- For a separate frontend/backend deployment, build the client with `VITE_API_BASE_URL=https://your-api-host` and add the client origin to `CLIENT_ORIGIN` (so both CORS and the preview iframe's `frame-ancestors` allow it).

## Behaviour when no key is provided

- No active key is configured (for example `GROQ_API_KEY` and `GEMINI_API_KEY` are blank or unset, or `LLM_PROVIDER` names a provider with no key): the server skips the LLM call and runs `fallbackParser.js` directly.
- The full pipeline still runs: extraction, validation, cleaning, template rendering, in-memory storage, preview, download, resume viewing, and error handling all work the same way.
- The API response has `meta.extractor: "fallback"` and `meta.fallbackReason: "MISSING_API_KEY"`. The result view shows the badge **Built with the local parser** and the note "No Groq or Gemini API key is configured. The built-in parser structured this portfolio."
- When a key is configured but the LLM call fails, the app continues with the fallback parser and reports why in the UI:
  - `TIMEOUT` (30-second timeout), `RATE_LIMIT` (HTTP 429), `AUTH_ERROR` (invalid key), `INVALID_OUTPUT` (invalid JSON/schema after the one retry), `BLOCKED` (safety/recitation block), `NETWORK_ERROR`, or `API_ERROR`.
- If a key is set and the LLM call succeeds, `meta.extractor` is `"groq"` or `"gemini"`, `meta.model` is the model name, and the UI shows **Structured with Groq** or **Structured with Gemini**.

## API reference

### `POST /api/upload`

- Content type: `multipart/form-data`
- Field: `resume` (single PDF file, max 5 MB)
- Success: `201 Created`

```json
{
  "id": "6f0617aa-556b-45ba-9025-4e5f2dd7e682",
  "previewUrl": "/api/portfolio/6f0617aa-556b-45ba-9025-4e5f2dd7e682",
  "downloadUrl": "/api/portfolio/6f0617aa-556b-45ba-9025-4e5f2dd7e682/download",
  "resumeUrl": "/api/portfolio/6f0617aa-556b-45ba-9025-4e5f2dd7e682/resume",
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

### `GET /api/portfolio/:id`

Returns the rendered portfolio HTML (`text/html; charset=utf-8`) for the iframe preview or direct viewing. Includes CSP and security headers.

### `GET /api/portfolio/:id/download`

Returns the same HTML as an attachment. The filename is derived from the extracted name, for example `portfolio-aarav-mehta.html`, or `portfolio.html` if no name is available.

### `GET /api/portfolio/:id/resume`

Returns the original uploaded PDF (`application/pdf`, `Content-Disposition: inline`) so the result page can offer **View resume** without a separate upload. It uses the same in-memory entry and therefore the same one-hour TTL; an unknown/expired ID returns `404 PORTFOLIO_NOT_FOUND`, and an entry without the PDF returns `404 RESUME_NOT_FOUND`. The filename is sanitised before it is placed in the header.

### Error response shape

```json
{
  "error": {
    "code": "PDF_NO_TEXT",
    "message": "No selectable text was found in this PDF. It looks like a scanned or image-only file. Upload a text-based PDF exported from your resume editor."
  }
}
```

Portfolios live in memory for one hour (or until the server restarts). After that, preview/download/resume calls return `404 PORTFOLIO_NOT_FOUND`; the UI message asks the user to upload the resume again.

## Error handling summary

All server errors leave through `server/middleware/errorHandler.js`. Every error the user can act on is shown in the UI with a specific message and a **Try another resume** action.

| Condition | Where it is caught | HTTP | Code | What the user sees |
| --- | --- | --- | --- | --- |
| No file in `resume` field | `routes/upload.js` | 400 | `NO_FILE` | "No file was uploaded. Choose a PDF resume and try again." |
| Wrong field name / multiple files | multer + error handler | 400 | `INVALID_UPLOAD` | "Upload one PDF file in the \"resume\" field." |
| Non-PDF MIME type | client pre-check, multer `fileFilter` | 415 | `UNSUPPORTED_FILE_TYPE` | "That file is not a PDF. Upload a PDF resume and try again." |
| Fake `.pdf` (missing `%PDF-`) | client/server check | 415 | `INVALID_PDF` | "That file is not a valid PDF. Check that it is a real PDF..." |
| File over 5 MB | client pre-check, multer limit | 413 | `FILE_TOO_LARGE` | "Your file is larger than 5 MB. Upload a smaller PDF and try again." |
| Corrupt/unreadable PDF | `pdfParser.js` | 422 | `PDF_CORRUPT` | "This PDF could not be read. It may be damaged or corrupt. Export it again and retry." |
| Password-protected PDF | `pdfParser.js` | 422 | `PDF_PASSWORD_PROTECTED` | "This PDF is password-protected. Remove the password, save a new copy, and upload it again." |
| Scanned/image-only PDF (no selectable text) | `pdfParser.js` | 422 | `PDF_NO_TEXT` | Explains that no selectable text was found and asks for a text-based PDF |
| Expired/unknown portfolio ID | `routes/portfolio.js` | 404 | `PORTFOLIO_NOT_FOUND` | "This portfolio link is invalid or has expired. Upload your resume again..." |
| Original PDF missing from a stored entry | `routes/portfolio.js` | 404 | `RESUME_NOT_FOUND` | "The original resume is not available for this portfolio anymore. Upload the resume again." |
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
│   │   ├── upload.js            # POST /api/upload
│   │   └── portfolio.js         # GET /api/portfolio/:id, /download, /resume
│   ├── services/
│   │   ├── pdfParser.js         # Text, links, page count, PDF error mapping
│   │   ├── llm.js               # Groq and Gemini calls, prompt, retry, fence stripping
│   │   ├── fallbackParser.js    # No-key / failure heuristic parser
│   │   ├── validator.js         # zod schema + cleaning + URL safety
│   │   ├── resumeService.js     # LLM-then-fallback orchestration
│   │   └── portfolioStore.js    # In-memory TTL store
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
5. **Security in depth for a user-content-to-HTML pipeline.** Text and attributes are escaped in the template, URLs are limited to safe schemes before rendering, the iframe is sandboxed without same-origin access, the generated document has a restrictive CSP (it cannot fetch anything over the network) and only one small self-contained inline script, and the preview response adds `frame-ancestors`. Uploaded files and raw resume text never touch disk; the PDF buffer lives only in the in-memory entry for the one-hour TTL.
6. **Render once, serve twice.** The portfolio HTML is generated once after validation, stored under a UUID, and returned byte-for-byte for preview and download. This avoids drift between what the user sees and what they save, and makes both GET endpoints simple and fast.
7. **In-memory storage is deliberate for this scope.** A database is explicitly out of scope. A `Map` with UUID keys, a one-hour TTL, and a 200-entry cap is enough for a single-process demo and shows awareness of leaks and enumeration. I would replace it with object storage plus a database record (or signed URLs) if portfolios needed to survive restarts or be shared later.
8. **Static output, not a mini-site.** The generated portfolio is one HTML file with inline CSS, system fonts, one small inline script, no external JS, and a CSS-only mobile menu and theme switch. It can be emailed, committed, or opened from disk, and it doesn't depend on the Node server or any third-party CDN.
9. **No fake precision in progress reporting.** Real upload progress comes from XHR events; server processing time is unknown, so the bar eases toward 92% instead of jumping to arbitrary milestones. That is honest and still gives continuous feedback.
10. **PDF link extraction is best-effort.** Link annotations are read with pdf-parse's page info where available, and visible URLs in text are also scanned. Annotation failure does not fail the request; regex fallback still finds URLs. The redirect/LinkedIn shortener limitation is inherent to resume PDFs and is acceptable for this scope.

## Scope decisions and limitations

**Included, as specified:** single PDF upload flow, Groq or Gemini structured extraction with strict JSON prompt, local fallback parser, zod validation and cleaning, one server-rendered portfolio template (with a CSS-only light/dark switch, draggable hero lens, and reorderable project deck), in-memory storage, preview iframe, HTML download, original-resume viewing, clear error states, responsive frontend, README, env example, sample PDF, screenshots.

**Explicitly out of scope (not built):** authentication/user accounts, database, Redis/cache, multiple portfolio templates or app-level theme switching (the generated portfolio has its own light/dark switch), manual data editing in the UI, OCR for scanned PDFs, PDF output, deployment/CI configuration, analytics, and third-party integrations. The app is a single-user local tool; there is no admin panel, no user dashboard, and no share-link management.

**Tradeoffs to know about:**

- **No OCR:** scanned or image-only PDFs are rejected with an explanation. Supporting them would require an OCR service or local OCR engine, which adds weight and privacy considerations.
- **Heuristic fallback quality varies:** unusual multi-column layouts, tables, or creative headings may be parsed imperfectly. The fallback covers common single-column resume formats; the LLM path handles more variation when a key is configured.
- **No persistence:** generated portfolios disappear on server restart or after the one-hour TTL. The downloaded HTML file is permanent and self-contained.
- **Single process memory:** the store is per-process, so a multi-instance deployment would need shared storage.
- **LLM availability:** success depends on a valid key, model access, quota, and network access for the selected provider. Any failure degrades to the fallback rather than failing the request.
- **CORS is allowlist-based:** for local development the defaults cover `localhost:5173` and `127.0.0.1:5173`. Other origins must be added to `CLIENT_ORIGIN`.
- **No per-user rate limiting:** the assessment does not require it; provider 429 responses are handled by falling back.

## Verification notes

During development the following checks were run; the temporary test scripts were removed before handoff.

- **API smoke and error tests:** sample upload returned `201` in fallback mode (`meta.extractor: "fallback"`, `fallbackReason: "MISSING_API_KEY"`); preview, download, and resume returned `200`; preview and download were byte-identical, the download had `Content-Disposition: attachment; filename="portfolio-aarav-mehta.html"`, and `/resume` returned `application/pdf` (`inline; filename="sample-resume.pdf"`) byte-identical to the uploaded PDF; CSP (`default-src 'none'`, `script-src 'unsafe-inline'`, `style-src 'unsafe-inline'`, `img-src data: blob:`, `frame-ancestors`), `Cache-Control: no-store`, `X-Content-Type-Options: nosniff`, and `Referrer-Policy: no-referrer` were present. Error cases returned the expected codes for non-PDF MIME/spoofed magic bytes (`INVALID_PDF`), corrupt PDF (`PDF_CORRUPT`), missing file (`NO_FILE`), wrong field (`INVALID_UPLOAD`), unknown portfolio ID on preview and resume (`PORTFOLIO_NOT_FOUND`), and disallowed CORS origin (`CORS_NOT_ALLOWED`); earlier rounds also covered over-5 MB, password-protected PDF, and blank/no-text PDF.
- **LLM service (mocked Groq and Gemini transports):** fenced JSON was stripped and cleaned; invalid JSON was retried once; a schema failure was retried once and then returned `INVALID_OUTPUT`; HTTP 429 did not retry and fell back as `RATE_LIMIT`; a timeout fell back as `TIMEOUT`; Groq 401 and Gemini 400 `API_KEY_INVALID` mapped to `AUTH_ERROR`; blocked Gemini responses mapped to `BLOCKED`; provider selection picked Groq first in `auto` mode and Gemini when forced or when only `GEMINI_API_KEY` is set; successful output set `meta.extractor` to `groq` or `gemini`. Live Groq output was checked once with a valid key. **No live Gemini request was made**, because no Gemini key was available in this environment; live Gemini behaviour should be verified after setting `GEMINI_API_KEY` and `LLM_PROVIDER=gemini`.
- **Parser and template:** synthetic layouts for creative and sparse resumes parsed correctly; letter-spaced headings were detected; section rendering stayed conditional (empty data renders no sections, no nav, and no script; name-only renders just the hero and footer bar; a single project has no drag grip and no script without a hero); hostile HTML/JS payloads were escaped, invalid email/phone were dropped, and `javascript:`/`data:`/`vbscript:` links were rejected; the rendered document contained no external scripts, stylesheets, or fonts (only inline CSS and one inline script) and its CSP blocks all network access.
- **Browser end-to-end (headless Chromium, desktop 1440 px and mobile 390 px):** header and hero upload buttons open the file picker; a non-PDF file shows the error view and recovers via **Try again**; a valid PDF shows the processing view and then the result view; **Upload another** and the nav **01 Upload** step return to the landing page; all error states recover with **Try another resume**; the sandboxed iframe renders the portfolio and blocks parent-page access; **Download HTML** saves a file identical to the preview; **View resume** points at the `/resume` endpoint (verified to return the original PDF). On the generated portfolio directly: the CSS-only theme switch changes the body background from white to `rgb(8, 18, 14)`; the hero lens builds its displacement filter (`data-refract="true"`) and moves when dragged; a project card reorders with the ArrowRight/ArrowLeft keys and keeps focus; the only network requests are the document itself and a `blob:` filter map, with no failed requests and no console errors or warnings. The mobile CSS-only nav toggles open and closed; no horizontal overflow appeared on landing, result, or portfolio at either width.
- **Build:** `npm run build` succeeds for the client; server modules pass syntax checks.

**Not verified:** a real Gemini API call, and real-world resumes beyond the synthetic samples. Both are documented above as expected behaviour and depend on the environment/key and the variety of input documents.
