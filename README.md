# BriefReady

**TechBloom · CodeOfDuty Hackathon — Round 2 (The Build)**

BriefReady helps freelancers and small studios scope a job before quoting. Paste a client request to create an editable brief with **Confirmed**, **Unclear**, **Missing**, and **Excluded** items. Check the source wording, approve deliverables, edit the questions and compare a follow-up reply. The local rules have the most coverage for web projects. Optional Gemini review considers the full request across different kinds of work.

No account, login, or server call is required.

---

## Live Deployment

- **Primary URL (no sign-in required):** https://briefready-techbloom.arrivaa.tech/
- **Default Firebase Hosting mirror:** https://briefready-techbloom.web.app/

---

## 60-Second Judge Walkthrough

1. Open https://briefready-techbloom.arrivaa.tech/ and click **Create a brief**.
2. Paste a client request (or open a labelled fictional example) and click **Review request**.
   - Example: `We need a website with a menu, table booking, and a map. It should have a WhatsApp button and a product gallery. We will supply photos but please source the photos. No login. Our volunteers usually work on Sundays.`
3. In **Review**, click any finding to highlight its exact UTF-16 phrase inside the verbatim client message. Confirmed launch exclusions (e.g., `No login`) and `Missing` items (which never carry invented quotes) cannot be accepted as deliverable tasks.
4. Edit or add findings manually (including unmatched sentences), accept only the deliverables you want to commit to, and review the prioritised **Client questions** / **Before you quote** panel (up to 3 selected, keyboard-swappable, editable, with focus links back to findings).
5. Open **Outputs** to preview and copy the plain-text **Client Brief**, **Deliverables Checklist** (accepted tasks only, client agreement explicitly marked `Unverified`), and **Clarification Questions**. If clipboard access is denied, BriefReady provides selectable text and explicit manual confirmation without false success messages.
6. Click **Mark brief as sent**, optionally add a **Private note** (never copied, exported, or sent anywhere), then open **Reply** and paste a follow-up client reply (e.g., `Actually, please include login at launch so customers can sign in to view their orders.`) to inspect side-by-side conflicts, newly requested items, and preserved unaffected approvals.
7. Open **Privacy** to export or reopen a validated plain-text JSON project snapshot (preserving separate `Last copied` vs `Marked sent` snapshots while stripping private notes, consent, and pending AI state).

---

## Architecture & Repository Layout

The core workflow runs in the browser as a React and TypeScript app. The optional Python service checks a masked request or an individual passage. The ordinary request, review, edit, reply, export and copy steps require no API. Tab recovery is opt-in for reviewed work. It excludes private notes, permissions and typing that has not yet been reviewed.

> **Optional Gemini review** Start with **Review request** for an immediate local draft. In **Review**, choose **Review full request with Gemini** to preview the masked request. Hide any remaining personal or confidential details, confirm permission and select **Analyze masked request**. Check the proposed items and questions alongside the local items to keep. Applying the selection leaves new tasks pending. After adding a client reply, use **Privacy → Check availability** to review an individual request or reply passage. Both paths require separate consent. The editor works without the API.

Full-request analysis uses the same server-side `POST /review` with `mode: "brief"`. Only the approved request passages and review metadata go to the API. No replies, private notes, original project names or previous drafts are included. Keep the frontend and backend on matching versions, including `api/brief.py`. A review accepts at most 120 passages within the 20,000-character editor limit and 32 KiB wire limit. The app offers individual review when the request cannot fit. Up to 16 verified proposals are shown, so check the original text for omissions. A quote proves where words appear, not what the client intended. Approval of a task is always separate.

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
- Set `VITE_REVIEW_API_URL` to the service origin when building the frontend. Development uses http://127.0.0.1:8000 by default. A production build with no URL keeps review disabled.
- Client links are separate and opt-in. For a local test, launch `python -B -m api.local_sharing` from the root in the project environment and put `VITE_SHARE_API_URL=http://127.0.0.1:8019` in the ignored `web/.env.development.local`. Restart Vite on 127.0.0.1:5173 and run `node e2e/sharing.mjs` from web. The service stores encrypted snapshots on local disk outside the checkout. These links are only for this machine.
- On Vercel, use a dedicated persistent Redis REST database with Lua support. Set `BRIEFREADY_SHARE_REDIS_URL` and `BRIEFREADY_SHARE_REDIS_TOKEN` on the backend only. Leave `BRIEFREADY_SHARE_STORE` unset. Set `VITE_SHARE_API_URL` to the HTTPS backend origin for the frontend build only after the API is operational. Keep provider tokens out of Vite. Use exact allowed origins and rate-limit POST /exchange. No sharing credentials are required to edit a brief.
- Keep the private management code separately. My briefs lets an owner retrieve one answer or revoke access. Deleting a local draft does not revoke a link. Access lasts one or seven days, and anyone with a viewer link can use it. Publishing a link, copying it, and receiving a reply do not establish agreement.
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
