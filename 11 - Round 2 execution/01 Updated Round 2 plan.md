# BriefReady | Updated Round 2 execution plan

**TechBloom · CodeOfDuty · 29 December 2026 · Planning revision 1**

This is the current working plan. It supersedes the scheduling and implementation assumptions in the original nine-section Round 2 Word plan for team coordination. That historical source and the 14-page Round 1 submission remain unchanged in the owner's local archive of project materials. Page references below provide traceability. Teammates can work from the [shared index](00%20Start%20here.md) without those originals.

## 1. Starting position

**Confirmed from the team and materials.** TechBloom qualified. The team has four assigned roles. The official BriefReady problem statement requires a working review website and says integrations are optional. The selection email expects a usable project link, a source repository and an updated PDF. Judges should be able to complete the workflow unaided. At planning time product development had not started. There are no product measurements or verified user outcomes.

**Planning choices.** Focus on one English website request, one subsequent reply, a browser-owned draft and a small optional AI review. Ship the complete local workflow first. Treat the single-reply comparison and changed-quantity protection as important commitments even though the basic assignment centres on one request.

**Open decisions.** The team has confirmed the 1 January deadline. The filing method remains unresolved. API eligibility, funding, model access and actual behaviour are unverified. The repository is private. No public release, new access permission or submission is authorised by this plan.

## 2. Time and filing

| Source | Stated close in IST | Who files |
|---|---|---|
| Latest team instruction | 1 January 2027. Use the email's 10 am IST cutoff for planning | Unresolved |
| Selection email supplied by the team | 1 January 2027 at 10 am. The email calls this Thursday, although the date is Friday | Leader only, one entry |
| [CodeOfDuty event page](https://wecodecoders.in/events/codeofduty), timeline and rules 17–18 as reviewed | Saturday 2 January 2027 at 10 am | Each participant files once |

The opening is 29 December at 10 am IST. Around 12:37 pm on the 29th, roughly 69 hours remained to the earlier stated date, including rest. Recalculate from the real start. Do not restart the 72-hour clock or rely on a fourth day.

- Plan to **1 January at 10 am IST**. Aim for a usable submission package on **30 December by 10 pm**. The email's weekday mismatch warrants a check of the live form when authorised. Do not rely on 2 January.
- Kalpak should reconcile the latest written organiser guidance and live form when authorised. Keep a record of date, time zone, contributor fields and number of entries. No outreach in this planning phase.
- Prepare one release, one set of links and four accurate individual contribution statements. If the leader-only instruction is confirmed, use a single authorised submitter. If individual filings are confirmed, each person files their own entry. Escalate unresolved contradictions to the team before filing. Never send speculative duplicates.
- With the earlier date still in force for planning, target **31 December by 10 pm** for submission if permitted. Keep 1 January morning for contingency. An earlier confirmed close overrides all later blocks.

## 3. What earns the points

| Official criterion | Weight | Evidence to collect later | Failure that matters |
|---|---:|---|---|
| Core workflow runs end to end | 30 | A fresh paste, exact evidence, correction, acceptance and actual text pasted from three outputs | Canned sample, missing copy action or blocked editor |
| Technical depth and reliability | 25 | Deterministic checks, per-field revisions, stale result rejection, conflict review and a blocked-API run | True quote attached to the wrong obligation |
| Progress against the proposal | 20 | Page-by-page promise register with status, build reference, proof and honest changes | Claiming untested AI, saving or recovery |
| Three named improvements | 15 | Baseline, owner, user outcome and observable verification for each | Cosmetic or already delivered commitments |
| Usability so far | 10 | Unassisted laptop and phone walkthrough, keyboard route and clipboard-denial fallback | A teammate has to explain the controls |

These are scoring weights, not predicted marks. No keyword-matching assumption is needed.

## 4. Decide what the product does

### P0 · Essential user journey

1. Start with a large request field, a labelled fictional example, clear/reset and **Review on this device**. No sign-in or API wait. A fresh paste must determine the result.
2. Keep the source visible. Show **Confirmed**, **Unclear** and **Missing**. Selecting a supported finding highlights the exact phrase. Missing items have no quote. Unmatched relevant wording stays visible for manual review.
3. Let the freelancer add missed findings, correct fields and re-link evidence. Keep exclusions, facts, materials supplied by the client and tentative features out of the deliverables checklist.
4. Accept work per task. Keep confirmed requests distinct from accepted work and explicit client agreement. Never infer consent from sending or copying.
5. Show an editable question list. Rank contradictions, then cost-changing reply decisions, then the fixed website order. Offer up to three selected questions, permit swaps and show the rest. A sufficiently complete request can yield zero.
6. Derive a brief, an accepted checklist and a client message from the same reviewed fields. Provide separately selectable previews and copy actions. Invalidate outdated previews on edits. If copying fails, preserve text for manual selection.
7. Support phones, labelled controls, keyboard operation, visible focus, understandable errors and statuses that work without colour. Verify these throughout the build.

### P1 · Protect the proposal's distinctive behaviour

Keep an exact copy snapshot. The freelancer marks which version was sent. Compare one pasted reply with that sent version and the current edits. Display old and new source phrases, affected decisions and unchanged approvals. Defer unsupported terms, preserve the accepted history and prevent an unapproved quantity entering client copy.

Use a short **Before you quote** list of unresolved decisions that could change price or timing. Link each warning to the affected field. Present **What changed?** after a reply. Run the final safety checks in the preview itself. These are proposed views of existing information. Omit decorative summaries before cutting the underlying checks.

### P1 conditional · Account for each promised capability

| Round 1 promise | Baseline to aim for | Decision if unsafe or late |
|---|---|---|
| pp. 3, 7–9, 11 · Gemini review | A single consented masked call suggests a local check for unfamiliar wording. Freelancer reviews it | Ship local analysis and manual correction. Explicitly record that live AI was disabled and why. A simulated response proves only interface behaviour |
| pp. 3, 10, 12 · Local save and reopen | Plain-text JSON transfers source, sent copy, decision history and call counts to a fresh tab after validation | Record save/reopen as deferred. Warn that closing or refreshing loses unsaved work. A copied brief cannot restore a project |
| pp. 11–13 · Optional refinement | Only investigate a second request on separate fictional examples after the first passes | Drop refinement first. Do not mix it into the comparison |
| pp. 11, 13 · Service monitoring | If an API ships, monitor a text-free readiness endpoint and measure missed-check recovery | If no API is deployed, mark monitoring inapplicable to this release. Document the fully local failure path |

### Out of scope

No account system, cloud database, price calculator, automatic sending, shared client links, multi-agent orchestration or new domains. Keep voice, multilingual input and video or general checklists for later consideration.

## 5. Architecture decision

| Route | Benefit | Cost or constraint | Provisional decision |
|---|---|---|---|
| Browser rules alone | Fast feedback and local processing | Can miss unfamiliar expressions | Required foundation and independent fallback |
| AI-first server | Flexible interpretation | Network, privacy, funding and availability affect the first result | Reject for the primary path |
| Browser plus bounded tool suggestions | Keeps deterministic approvals while testing added language coverage | Requires strict consent, validation and version checks | Preferred if the controls pass |
| Several agents | Separate specialisms | More coordination and calls without a demonstrated need | Defer |

Use React, TypeScript and Vite with one reducer-owned state. Prefer familiar styling tools. Local checks cover missing decisions, ownership, conflicts and scope. A separate FastAPI/Pydantic service may validate a permitted Gemini 3.5 Flash-Lite request. No model can accept work. See [02 Architecture and contracts](02%20Architecture%20and%20contracts.md) for the decisions that must remain consistent across modules.

## 6. Delivery timeline and accountability

| Target IST | Required outcome | Owner of the decision |
|---|---|---|
| First working hour after authorisation | Confirm finding and preview examples, roles and failure responses | All four use the shared contract. Kalpak owns the private evaluation answer key |
| 29 Dec, 5 pm | A fresh input changes a real browser result | Sachin and Khushi integrate. Mansi verifies static delivery |
| 29 Dec, 10 pm | Complete local review and three copy actions | Khushi demonstrates. Kalpak records gaps |
| 30 Dec, 10 am | Core passes with API blocked | Kalpak runs the walkthrough. Mansi decides whether optional AI remains viable |
| 30 Dec, 2–6 pm | Sent baseline, one reply, preserved approvals and quantity protection | Sachin and Khushi. Mansi checks delayed responses |
| 30 Dec, 10 pm | Early release package and documented gaps | Kalpak reconciles all owners' evidence |
| 31 Dec, subject to cutoff | Check form, freeze trial build, evaluate, repair, retest and verify links | All four. Kalpak separates initial and retest evidence |

Use [03 Roadmap and integration](03%20Roadmap%20and%20integration.md) for fallback routes. Use [04 Tests and demo](04%20Tests%20and%20demo.md) to decide whether a feature is genuine and safe to show.

## 7. What gets cut

Cut in this order when a checkpoint slips. Skip anything already excluded.

1. Decorative motion, themes, multiple tones, extra export formats and analytics.
2. Second Gemini refinement and any extra domains. Keep one website workflow.
3. Optional summary decoration and automatic interpretation of uncommon phrases. Keep manual evidence linking and visible unresolved decisions.
4. Manual JSON transfer if validated restoration cannot be delivered. Record the loss of cross-session continuity.
5. Live Gemini if it threatens the local release. Disable immediately at any time if privacy, eligibility or funding is uncertain.
6. Simplify automatic reply matching to explicitly selected fields and manual comparison. Retain the sent copy, both sources, one reply and affected-field review. State the reduced automation.

Never trade away actual paste-to-copy behaviour, accurate quotation, corrections, approvals, privacy, essential accessibility or honest reporting. If a protected feature still fails, record a blocker and prioritise repair over optional work.

## 8. Round 3 commitments

| Owner | Round 2 starting point | Meaningful next delivery and test |
|---|---|---|
| Khushi and Mansi | One reply in the open project | Track multiple replies. Add two more and inspect each sent revision, its changes and preserved decisions |
| Sachin and Kalpak | Flag a condition and leave it open | Track a condition across messages. Partial evidence keeps it open. Explicit approval or reversal presents the supporting sources for review |
| Khushi and Kalpak | Labelled controls, keyboard access and visible conflict text | Announce a new conflict, navigate both quotations, resolve or defer it and preserve screen-reader focus through the update |

State the actual shipped baseline. Replace a commitment if already delivered in full. Keep the next round realistic.

## 9. What the hand-in package must prove

- **Working link.** Open without assistance, paste an unfamiliar request and check actual copied text. Repeat on a phone and another network.
- **Repository.** Verify judge access without sign-in, exact release identity, required dependencies and reproducible setup. The private repository and the requested public access currently conflict. Only the owner can authorise exposure. Review the full history and secrets before any later publication decision.
- **Updated Round 2 PDF.** Keep separate from Round 1. Show completed features, deployed architecture, actual technologies and external services, reasoned changes, tests and limitations, individual contributions, licences, reused material, significant AI assistance and three Round 3 improvements.
- **Evidence.** Keep a local register with proposal page, promise, implementation status, test ID, observed outcome, release identifier, owner and explanation of any change. Keep untested work explicitly marked. Distinguish team trials, simulations and genuine feedback.
- **Git policy.** The owner will handle one private BriefReady handoff covering the 11 Markdown files in [00](00%20Start%20here.md) and root `.gitignore`. The handoff gives agents and teammates no standing authority to stage, commit, push or share files. Future Git work is limited to separately authorised product code and code tests. Other non-code configuration needs an explicit user decision.
- **Setup documentation.** A clone containing the handoff includes the working instructions. Original Word sources, submission PDFs, ZIPs, personal `agent.md`, credentials and private records stay outside Git. Keep README files, example environment files and standalone JSON fixtures outside this handoff. If judges need more setup material, propose a separate PDF or approved channel. Flag an in-repository requirement for the owner before changing scope.
- **Filing.** Confirm the actual form, deadline and submitter count, then test the app, source and PDF links signed out. Only authorised humans file when ready. Retain evidence of each required filing.

### Existing ignore rules and remaining decisions

The root `.gitignore` excludes personal `agent.md` and all numbered materials except the 11 named handoff files. The following pre-existing non-code or mixed-purpose exceptions are outside this handoff. Visibility grants no permission to include them.

| Purpose | Existing exceptions outside protected folders |
|---|---|
| Python dependencies and test settings | `pyproject.toml`, `requirements.txt`, `requirements-dev.txt`, `uv.lock`, `poetry.lock`, `pytest.ini` |
| Frontend dependencies and project settings | `package.json`, `package-lock.json`, `pnpm-lock.yaml`, `pnpm-workspace.yaml`, `yarn.lock`, `tsconfig*.json`, `jsconfig.json` |
| Build and deployment | `Dockerfile`, `.dockerignore`, `Makefile`, `render.yaml`, `vercel.json`, `/.github/workflows/*.yml`, `/.github/workflows/*.yaml` |

If a reproducible build needs a non-code file, Mansi should identify its exact path, purpose and consequence of omission for a later explicit user decision. Until then keep it out of Git and record the constraint. Test code is in scope for future consideration. Test data, answer keys, snapshots, reports and mock outputs are separate materials. A code extension does not turn a private record into product code.
