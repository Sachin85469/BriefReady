# Khushi Mahesh Bhasme | Frontend and review experience

**Round 2 assignment · Work unstarted.** Begin implementation only after separate approval. Build the editor, review controls and clipboard interaction. Own the authoritative state and final app wiring. A first-time judge should finish without a tutorial.

**Your [tasks](03%20Roadmap%20and%20integration.md#task-board) are UI1–UI6.** Own `web/src/app/`, `web/src/contracts/`, browser entry and integration tests. Start with UI1. Exercise UI1–UI5 independently with labelled records and simulated events. Start UI6 when Sachin has one real finding. You own G0 and G2.

**[Private team handoff](00%20Start%20here.md).** Use [Khushi's setup block in 05](05%20Teammate%20prompts.md) in your own checkout. Keep your personal guide, standalone mock files, screenshots and saved projects outside Git. Setup grants no staging, commit or push permission. For any authorised commit or push, always use a new branch named strictly after the work or feature (never include any member's name in a branch name)—never commit or push directly to `main`—then open a pull request and merge into `main`. Do not commit or push frequently for small edits; because several tasks depend on teammate handoffs, commit and push only at clear, verified milestones (a completed module, required handoff, or tested integration checkpoint). See the [leader-only submission instructions](01%20Updated%20Round%202%20plan.md).

> **Agent trigger:** Whenever Khushi starts a new chat with `"I am Khushi, start my work."` (or asks to start/continue her frontend work), **do not edit code yet**. Immediately give her the copy-ready **Google Stitch** prompt from [UI/UX theme and Google Stitch workflow](#uiux-theme-and-google-stitch-workflow) below, and tell her step-by-step to: (1) run that prompt in Google Stitch to generate the Editorial Studio Paper UI, (2) connect/import the Stitch design into Antigravity (or bring it back to Antigravity/ChatGPT), and (3) tell you when ready so you can apply the theme onto her existing `web/src/styles/` and `web/src/app/components/` (keeping UI1–UI5 state, contracts, i18n, and tests intact) and finish **UI6** wiring on a new work-based branch (no member name) merged via PR.

Use [02 Architecture and contracts](02%20Architecture%20and%20contracts.md), [03 Roadmap](03%20Roadmap%20and%20integration.md) and [04 Tests](04%20Tests%20and%20demo.md). The submitted proposal's pp. 3–6 and 9–10 show the intended actions. Reproduce the behaviour in a usable web layout.

## Start without the parser or API

Use the public first request from 04 and the F01–F05 records from 02. In a development-only fixture, the website is pending, login is excluded, the date is unclear and budget has no quotation. Keep F05 for the reply. Test selecting one source, accepting the site, swapping a question and copying three different outputs. Mark the example clearly and never pass fixture output off as live analysis.

### Proposed workspace

    Request and labelled example → Review on this device
    Original wording             | Findings and corrections
    Decisions that affect price or timing
    Brief | Accepted checklist | Questions
    Preview → Copy → Mark the exact brief sent
    One incoming reply → Compare the affected decisions

Stack the panels on a phone. Keep a way back to the selected phrase and the originating finding. Avoid an account gate, dashboard or floating control that hides the active field.

## Work in priority order

| Priority | Output to deliver | Acceptance condition |
|---|---|---|
| P0 · UI1 | App entry, shared record definitions, reset and example | Blank input gets helpful feedback. The example fills the ordinary input. Replacing a draft requires intentional action. |
| P0 · UI2 | Source navigation, corrections and acceptance | Highlight exact phrases. Support adding, editing, relinking and deferral. Missing has no quote. Changed material terms reopen review. |
| P0 · UI3 | Preview panels, clipboard and accessibility | Display Mansi's strings without rewriting them. Preserve focus and manual selection on denial. Actual pasted text matches the current preview. |
| P0 · UI6 | Wire the four modules | Apply Sachin's findings, handle Kalpak's question events and pass current public fields to Mansi. Rerun on a fresh paste. Keyboard and mobile controls work. |
| P1 · UI4 | Mark sent, private notes and one reply | Copying questions leaves the sent baseline alone. Show pending changes. Preserve unrelated decisions. DEV-09 remains private. |
| Conditional · UI5 | Mask preview, unsaved-work warnings and file controls | Warn about data loss even without save. Use Mansi's validator before replacing state. Never restore consent. Hide unsupported actions. |

### State and copy rules

- Make structured fields editable. Regenerate previews on changes. If the reviewed revision changes while a preview is open, require the fresh preview before copying. Never label the latest draft copied when an older clipboard action completes.
- Mount Kalpak's controlled panel. Keep selected IDs and user edits in your reducer. Apply his reconciliation result when a decision changes. Return focus to a linked finding on request. Do not maintain a separate ranking or text formatter.
- Keep **last copied brief**, **marked sent** and **current draft** separate. Preserve the snapshot the user actually selected. Clipboard success does not establish agreement. For manual copying, offer an explicit confirmation of which preview the freelancer sent.
- Reuse the ordinary editor when Gemini is unavailable. An optional suggestion remains dismissible. Never block input behind a network spinner or let a response update accepted tasks automatically.
- Keep unsaved-work warnings honest. An open draft can survive API failure. Refreshing or closing the tab can lose it. If offering save/reopen, warn that the JSON contains readable source text. Exclude private notes, internal ranking reasons, mask maps, secrets, pending requests and consent. Restore neither permission nor active calls. Test the two distinct copy snapshots in a fresh session. If unavailable, disclose the deferral and loss risk.

## UI/UX theme and Google Stitch workflow

### Current frontend status

UI1–UI5, shared contracts (`web/src/contracts/`), multilingual English/Hindi/Marathi i18n, and 26 passing Vitest tests are already merged on `main` (`ed3ed25`), alongside Sachin's browser analysis engine (`web/src/analysis/`, `52a1925`) and Kalpak's question engine/panel (`web/src/questions/`, `70c1258`). **Preserve all working reducer logic, contracts, keyboard/mobile accessibility, i18n, and tests.** Refine only the visual theme (`web/src/styles/tokens.css`, `base.css`, `app.css`, `workspace.css`, `web/index.html`, and presentation in `web/src/app/components/`, including replacing the cursive SVG logo in `BrandMark.tsx`) and wire **UI6** (`analysisAdapter`, Kalpak's controlled panel + `rankQuestions()`, and Mansi's upcoming `web/src/outputs/`).

The initial merged theme uses a generic SaaS white/cool-slate/royal-blue (`#3048D8`) palette with `Plus Jakarta Sans`, `DM Sans`, and a cursive `Caveat` wordmark. Replace that look with the theme below so BriefReady feels like a calm, purposeful freelancer scope-review desk—never an AI-generated wrapper.

### Selected theme: Editorial Studio Paper

Grounded in BriefReady's actual job (reading a client's exact words before quoting a website, inspired by GOV.UK check-answers clarity and Microsoft HAX review discipline):

| Token | Value | Purpose |
|---|---|---|
| Canvas | `#FAF9F6` | Warm Alabaster Paper background |
| Sheet / inputs | `#FFFFFF` | Active client message, findings sheet, preview box |
| Recessed surface | `#F2EFE9` | Warm Stone tabs, metadata strips, side rails |
| Hairline border | `#E4DFD5` | `1px` dividers between findings (avoid nested card boxes) |
| Strong border | `#CFC8BC` | Input outlines, secondary buttons, focused separators |
| Primary ink | `#1C1B18` | Charcoal Ink headings and primary body |
| Secondary ink | `#57534E` | Warm Slate labels, helper text, metadata |
| Primary accent | `#1B4D3E` | Studio Forest Pine primary CTA, active nav, `3px` focus ring |
| Primary hover | `#143B2F` | Darker pine hover state |
| Primary soft / border | `#EAF2EE` / `#B8D4C9` | Selected state, subtle active highlights |
| Evidence highlight | `#FEF3C7` fill + `2px` `#B45309` underline | Exact quoted phrase inside the client message |
| Exclusion highlight | `#EFECE6` fill + `2px` `#78716C` underline | Confirmed launch exclusions (never tasks) |
| Confirmed / Accepted | `#1B4D3E` on `#EAF2EE` | Always paired with icon + text label (≥ 4.5:1 contrast) |
| Unclear / Review | `#92400E` on `#FEF3C7` | Always paired with icon + text label |
| Missing / Conflict | `#9F2D20` on `#FDECE9` | Always paired with icon + text label |
| Excluded | `#44403C` on `#EFECE6` | Always paired with icon + text label |

- **Typography:** `Source Serif 4` (headings and crisp typographic `BriefReady` wordmark—no cursive flourish), `IBM Plex Sans` + `Noto Sans Devanagari` (UI, body, Hindi/Marathi support), `IBM Plex Mono` (clause labels `R1`/`A1`, revision badges, plain-text copy previews).
- **Geometry & elevation:** `4px` (`--radius-sm`) on inputs/buttons/tags, `8px` (`--radius-md`) on major panels. Use `1px` hairlines and tonal shifts instead of blurry drop shadows.
- **Anti-AI-slop rules:** Zero purple/indigo/royal-blue SaaS palettes, zero gradients, zero glassmorphism, zero neon/glows, zero sparkle (`✨`) icons, zero chatbot/typing gimmicks, zero bloated marketing hero or feature-card grids ahead of the review desk.

### Agent-first rule

Whenever Khushi starts a new chat with **`"I am Khushi, start my work."`** (or asks to begin/continue frontend or UI work), **her agent must NOT edit code yet.** First, it must immediately give her the copy-ready **Google Stitch** prompt below and tell her clearly what to do next:

1. Paste that prompt into **Google Stitch** to generate and refine the Editorial Studio Paper UI/UX screens.
2. Connect/import the Stitch output into **Antigravity** (or bring the chosen design back to Antigravity/ChatGPT).
3. Tell her agent when ready so it applies the refined theme cleanly onto `web/src/styles/` and `web/src/app/components/` (preserving all existing UI1–UI5 state, contracts, i18n, and tests) and completes **UI6** wiring on a new work-based branch (never using a member's name) merged via pull request.

### Copy-ready Google Stitch prompt

````text
Design a clean, practical, non-AI-looking web app UI for BriefReady — a pre-quote scope-review desk where freelance web developers paste a client's English website request, verify exact quotes, mark what they accept or exclude, resolve one incoming reply, and copy a plain-text brief, accepted checklist, and up to 3 client questions. It requires no login and works completely offline in the browser.

Visual Direction — "Editorial Studio Paper":
- Must look like a calm, crisp editorial proofreading / studio proposal tool inspired by GOV.UK check-answers and Microsoft HAX — NOT a generic SaaS template or AI wrapper.
- Colors:
  - Page canvas: #FAF9F6 (Warm Alabaster Paper)
  - Working sheet & inputs: #FFFFFF
  - Recessed surfaces / tab strips / metadata: #F2EFE9 (Warm Stone)
  - Borders: 1px solid #E4DFD5 (hairline) and #CFC8BC (strong)
  - Primary ink: #1C1B18 (Charcoal Ink); Secondary ink: #57534E (Warm Slate)
  - Primary accent: #1B4D3E (Studio Forest Pine); Hover: #143B2F; Soft tint: #EAF2EE; Border: #B8D4C9
  - Source quote highlight: #FEF3C7 fill with 2px solid #B45309 bottom underline
  - Exclusion quote highlight: #EFECE6 fill with 2px solid #78716C bottom underline
  - Semantic status pills (ALWAYS icon + text label, >=4.5:1 contrast):
    - Confirmed / Accepted: #1B4D3E text on #EAF2EE
    - Unclear / Needs review: #92400E text on #FEF3C7
    - Missing / Conflict: #9F2D20 text on #FDECE9
    - Excluded: #44403C text on #EFECE6
- Typography:
  - Headings & simple typographic "BriefReady" wordmark: Source Serif 4 (no cursive script logo)
  - Body & UI controls: IBM Plex Sans (with Noto Sans Devanagari fallback for Hindi/Marathi)
  - Clause IDs (R1, R2, A1), revision labels, and copyable plain-text previews: IBM Plex Mono
- Geometry: 4px border radius on buttons/inputs/badges, 8px on panels. Flat 1px hairlines and tonal surface shifts — NO heavy drop shadows, NO nested cards-inside-cards.
- Strict exclusions (DO NOT include): NO purple/indigo/royal-blue palettes, NO gradients, NO glassmorphism, NO neon glows, NO sparkle icons, NO chatbot bubbles or typing animations, NO marketing fluff hero or 3-column feature-card grids.

Design these 4 responsive views (desktop 1280px + mobile 375px/320px vertical stack):
1. Workspace Entry & Review Desk (primary screen):
   - Compact single-row header (typographic "BriefReady" wordmark, compact step nav: Request / Review / Outputs / Reply, language selector EN/HI/MR, "Reset" action — no big marketing banner).
   - 2-column desktop split (stacks cleanly on mobile):
     - Left column: Original Client Request panel showing verbatim text with inline archival ochre highlights for the selected finding, clickable clause tags in IBM Plex Mono (R1, R2, R3, R4), and a subtle link back to the active finding.
     - Right column: GOV.UK check-answers hairline list of structured findings (Website build, Launch date, Images, Launch login exclusion, Missing budget with "No quote" notice). Clear Accept / Decline / Defer buttons ONLY on eligible freelancer deliverables (never on exclusions or Missing fields). Separate Private Notes box explicitly tagged "Private — never copied to client outputs". Below findings: "Before you quote" panel showing max 3 selected priority questions with Edit wording, Swap, Remove, and "Why this matters" focus link.
2. Client Outputs & Copy Panel:
   - Segmented tabs: "Client Brief" | "Accepted Checklist" | "Client Questions".
   - Plain-text preview box in IBM Plex Mono inside a crisp #FFFFFF bordered sheet showing exact revision number.
   - Primary "Copy exact preview" button (#1B4D3E), separate "Mark this exact brief sent" confirmation action, and an explicit clipboard-denied inline state showing selectable text with "I copied this brief manually" (no false success toast). Empty checklist/questions clearly state why nothing is listed and disable Copy.
3. One-Reply Comparison View:
   - Clear 3-reference comparison rows separated by 1px hairlines: "Marked sent baseline" vs "Current draft" vs "Client reply quote" (preserving both quotes side-by-side on conflicts like launch login vs sign in for orders).
   - Brick Terracotta (#9F2D20 on #FDECE9) conflict notice with Resolve / Defer buttons per row, plus separate pending row for new requested work (e.g. "Two banner images — pending acceptance") and notice that unrelated accepted work ("Website build") remains unchanged.
4. Mobile Review Layout (375px):
   - Vertical stack with zero horizontal scrolling, 44px minimum touch targets, sticky or easy jump links between original quote and finding, and full-width readable preview/copy controls.

Accessibility:
- WCAG 2.1 AA contrast throughout.
- Visible 3px solid #1B4D3E focus ring on all interactive controls.
- Clear text labels paired with icons for every status (never color-only).
- Clean, calm, trustworthy aesthetic — feels like a craft tool built by a real design engineer.
````

## Checkpoints and handoffs

| Target IST | What to show |
|---|---|
| First working hour | Verify the examples in 02 with all three owners. Give Mansi planned static build settings without secrets. Confirm question event names with Kalpak. |
| 29 Dec, 5 pm | Switch one fixture to real browser analysis. Prove a changed phrase changes both the finding and the highlight |
| 29 Dec, 10 pm | Demonstrate edits, acceptance and the three copy actions. Paste into a blank note, including the denied-clipboard route |
| 30 Dec, 10 am | Have Kalpak attempt the workflow unaided. Check phone layout and keyboard-only navigation with the API blocked |
| 30 Dec, 2–6 pm | Review one reply. Show the access conflict and private versus public quantity changes. Reproduce a delayed suggestion after an edit. Decide save/reopen with Mansi using AT21–22 by G5 |
| 30 Dec, 10 pm | Give Kalpak actual screens using public fictional data, observed limitations and the G5 save/reopen decision. Keep holdout material out of screenshots |
| 31 Dec if permitted | Join the trial in 04. Retest AT02–03, AT07–08, AT11–12, AT15–17 and AT19 after fixes. Verify the final signed-out journey |

## If a teammate is late

Keep the sample editor moving without Sachin's parser. Use public question events without Kalpak. Test copy with supplied strings and simulate failure or delay without Mansi. Keep mock behaviour out of normal user runs. UI6 requires actual modules. With limited time, drop decoration, additional controls and file transfer before keyboard access or accurate copy. Use manual field selection for uncertain reply matches.

**Done when** a new user can identify the evidence, fix a finding, copy all outputs and inspect a later change without coaching. Provide Kalpak the observed outcomes and limitations. The personal guide for your own checkout can be prepared using [Team agent prompt](Team%20agent%20prompt.md).
