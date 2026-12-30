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

BriefReady runs 100% locally in the browser as a static React + TypeScript SPA hosted on Firebase Hosting (`firebase.json` excludes `**/*.map` source maps and enforces security headers). An optional Python boundary (`api/`) is implemented and unit-tested with a 12-mode simulated provider.

> **AI status:** Live Gemini API calls are **disabled** in the Round 2 deployment (`reviewApi.available = false`). All extraction, conflict checks, question ranking, output formatting, and JSON recovery run deterministically in the browser with zero network requests.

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

api/           Optional Python stdlib validation & zero-body-logging boundary
               (/healthz, /review) with 12-mode simulated provider tests
```

---

## Local Setup & Verification

### Frontend (`Node.js >= 20`)

```bash
cd web
npm ci
npm run dev        # local dev server (http://localhost:5173)
npm run typecheck  # tsc --noEmit
npm test           # Vitest suite (679 tests across 30 files)
npm run build      # production bundle in web/dist/
```

### Optional Python API Boundary Tests (`Python >= 3.11`, stdlib only)

```bash
python -m unittest discover -s api/tests -t . -v   # 44 tests (simulated provider)
```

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
- **Hosting & services:** Static frontend deployed on Firebase Hosting. No user accounts, analytics trackers, or cloud databases are used. Live Gemini API integration is disabled in this Round 2 release; backend tests use simulated provider responses only.
- **AI tool assistance:** In accordance with CodeOfDuty General Rules 5–7, AI assistants (including ChatGPT/Codex, Claude, and Antigravity) were used during planning, drafting, code generation/refactoring, review, and test authoring. All code and tests were verified locally and against the deployed production build.
