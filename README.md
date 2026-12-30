# BriefReady

**TechBloom · CodeOfDuty Hackathon — Round 2 (The Build)**

BriefReady is a privacy-first pre-quote brief-review web app for freelance web developers and small studios. Paste a vague client website request and get an editable scope brief that separates **Confirmed**, **Unclear**, **Missing**, and **Excluded** items — backed by exact source quotations, an accepted deliverables checklist, prioritised editable client questions, and single-reply change/conflict comparison.

No account, login, or server call is required.

---

## Live Deployment

- **Primary URL (no sign-in required):** https://briefready-techbloom.arrivaa.tech/
- **Default Firebase Hosting mirror:** https://briefready-techbloom.web.app/

---

## 60-Second Judge Walkthrough

1. Open https://briefready-techbloom.arrivaa.tech/ and click **Create a brief**.
2. Paste any unfamiliar website request (or open a labelled fictional example) and click **Review request**.
   - Example: `We need a website with a menu, table booking, and a map. It should have a WhatsApp button and a product gallery. We will supply photos but please source the photos. No login. Our volunteers usually work on Sundays.`
3. In **Review**, click any finding to highlight its exact UTF-16 phrase inside the verbatim client message. Confirmed launch exclusions (e.g., `No login`) and `Missing` items (which never carry invented quotes) cannot be accepted as deliverable tasks.
4. Edit or add findings manually (including unmatched sentences), accept only the deliverables you want to commit to, and review the prioritised **Client questions** / **Before you quote** panel (up to 3 selected, keyboard-swappable, editable, with focus links back to findings).
5. Open **Outputs** to preview and copy the plain-text **Client Brief**, **Deliverables Checklist** (accepted tasks only, client agreement explicitly marked `Unverified`), and **Clarification Questions**. If clipboard access is denied, BriefReady provides selectable text and explicit manual confirmation without false success messages.
6. Click **Mark brief as sent**, optionally add a **Private note** (never copied, exported, or sent anywhere), then open **Reply** and paste a follow-up client reply (e.g., `Actually, please include login at launch so customers can sign in to view their orders.`) to inspect side-by-side conflicts, newly requested items, and preserved unaffected approvals.
7. Open **Privacy** to export or reopen a validated plain-text JSON project snapshot (preserving separate `Last copied` vs `Marked sent` snapshots while stripping private notes, consent, and pending AI state).

---

## Architecture & Repository Layout

The core workflow runs in the browser as a React and TypeScript app. The optional Python service checks selected excerpts. The ordinary request, review, edit, reply, export and copy steps require no API. Tab recovery is opt-in for reviewed work. It excludes private notes, permissions and typing that has not yet been reviewed.

> **Optional Gemini review** The Firebase app connects to a separate FastAPI service on Vercel. Open **Privacy → Check availability** after reviewing a request. Choose one passage, check the masked preview and grant permission for that review. Suggestions require human approval. If the service is unavailable, the rest of the app still works locally.

```text
web/src/
  contracts/   Shared TypeScript record schemas, sample fixtures & eligibility rules
  analysis/    Clause indexer (UTF-16 offsets), domain/ownership extractor,
               material-edit & conflict evaluator, reply baseline comparator,
               and suggestion validator (DEV-10 stale/mask/quote guards)
  questions/   Priority question generator, revision-locked selection reducer,
               and keyboard-accessible "Before you quote" panel
  outputs/     Allowlist plain-text formatters for Brief, Accepted Checklist,
               and Clarification Questions
  recovery/    RFC 8259 duplicate-key/depth-guarded JSON serializer & importer
  app/         Single-reducer React 19 workspace, EN/HI/MR UI localization
               (client text stays verbatim), clipboard fallback & privacy panel

api/           FastAPI /healthz and /review, request and evidence validation,
               optional Gemini transport, simulated and offline HTTP tests
web/e2e/       Local browser checks with desktop and mobile layouts
```

---

## Local Setup & Verification

### Frontend (`Node.js >= 20`)

```bash
cd web
npm ci
npm run dev        # local dev server (http://localhost:5173)
npm run typecheck  # tsc --noEmit
npm test           # Vitest suite
npm run build      # production bundle in web/dist/
```

### Optional review server and browser checks

Use Python 3.12 from the repository root. In a clean virtual environment, install the dependencies declared in `pyproject.toml`. The HTTP tests intercept the provider transport locally.

```bash
python -m pip install "fastapi>=0.115,<1" "httpx>=0.28,<1" "uvicorn>=0.32,<1"
python -m unittest discover -s api/tests -t . -v
python -m uvicorn api.server:app --host 127.0.0.1 --port 8000 --no-access-log
```

In another terminal start Vite from `web` with `npm run dev -- --host 127.0.0.1 --strictPort`. With both servers running, use `npm run test:browser` in `web` in a third terminal. This opens headless Chrome, uses synthetic cases, exercises the system clipboard and intercepts the Gemini success and stale-response scenarios. It does not send requests to Google. Use a test desktop session if clipboard contents matter.

### Server configuration

- FastAPI entry point for Vercel at the repository root is `api.server:app` in `pyproject.toml`. Configure `BRIEFREADY_ALLOWED_ORIGINS` with exact comma-separated HTTPS origins. Local development defaults to localhost and 127.0.0.1 on port 5173.
- Supply `GEMINI_API_KEY` or `GEMINI_API_KEYS` **in the backend environment only**. The latter is an ordered JSON array of 1–6 keys for the same authorised Google project. It takes precedence. A malformed array disables review. Never use a Vite variable, frontend configuration or repository file for secrets.
- `BRIEFREADY_AI_ENABLED=1` is a separate switch. `GEMINI_MODEL` defaults to `gemini-3.5-flash-lite`. Do not enable public calls until the provider plan, data terms, spending limits and deployment-level rate limits have been checked. Origin filtering and per-process limits alone cannot enforce a global spending cap.
- The backend advances to a backup only on an explicit invalid or expired key response. Timeouts, permission errors and ambiguous failures do not replay the passage. A 429 pauses all credentials on that process for the provider's retry interval, or 60 seconds if unavailable. The user can continue locally and request a fresh review later. [Gemini quotas apply per project](https://ai.google.dev/gemini-api/docs/rate-limits). Restart the service after replacing keys.
- A review makes one browser request. Only an explicit Gemini 503 triggers automatic retries of the same masked passage, at most twice. The backend waits about one then two seconds with jitter, respects longer provider delays and shares the 15-second budget across attempts. A reported disconnect stops pending retries. If Gemini remains unavailable, the service returns 503 and leaves the local draft editable. Any further review needs fresh permission.
- Set only `VITE_REVIEW_API_URL` to the service origin when building the frontend. Development uses http://127.0.0.1:8000 by default. A production build with no URL keeps review disabled.
- Check `GET /healthz` for configuration status. This sends no prompt and does not verify credentials. In **Privacy**, check availability, select one passage, hide remaining sensitive details, verify permission and request a review. Only a human can add an evidence-checked suggestion as unclear. The service requests `store: false`. Users should still follow the applicable provider data policies.
- Local extraction is strongest for English requests. A missing signal, unusual wording or a multi-message condition needs human review. Only the current reply is compared. Save a project file before replacing it.

---

## Team TechBloom

**Vishwakarma Institute of Technology, Pune**

| Member | Role | Round 2 Contributions |
|---|---|---|
| **Sachin Nagesh Bableshwar** | AI / ML | Browser clause indexing, requirement/ownership extraction, quantity parsing, material-edit & scope conflict checks, reply comparator, and suggestion validator (`web/src/analysis/`) |
| **Mansi Sharad Bhise** | Backend & Delivery | Client brief/checklist/question formatters (`web/src/outputs/`), RFC 8259 local JSON recovery validator (`web/src/recovery/`), optional Python `/healthz` + `/review` boundary (`api/`), and Firebase Hosting configuration |
| **Khushi Mahesh Bhasme** | Frontend | React workspace, single-reducer state, shared contracts (`web/src/contracts/`), exact evidence highlighting, clipboard-denial fallback, accessibility, and EN/HI/MR UI (`web/src/app/`, `web/src/styles/`) |
| **Kalpak Vinod Arage** | Product / Research | Priority policy, question bank, ranking & selection engine, keyboard-accessible review panel (`web/src/questions/`), evaluation planning, and submission documentation |

---

## Disclosures

- **Open-source libraries:** React, React DOM, TypeScript, Vite, Vitest, Testing Library (`@testing-library/react`, `@testing-library/user-event`, `@testing-library/jest-dom`), `jsdom`, and `lucide-react` (MIT / Apache-2.0 licences). Google Fonts (`Caveat`, `DM Sans`, `IBM Plex Mono`, `IBM Plex Sans`, `Noto Sans Devanagari`, `Plus Jakarta Sans`, `Source Serif 4`) are loaded in `web/index.html`.
- **Hosting and services** The frontend uses Firebase Hosting. The optional API uses FastAPI and httpx on Vercel, with Uvicorn for local development. Its automated integration tests use simulated Gemini responses. Browser tests use Playwright.
- **AI tool assistance:** In accordance with CodeOfDuty General Rules 5–7, AI assistants (including ChatGPT/Codex, Claude, and Antigravity) were used during planning, drafting, code generation/refactoring, review, and test authoring. Local test results apply to the tested working copy. Hosting and provider access require separate verification.
