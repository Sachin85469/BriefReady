# Kalpak Vinod Arage | Question engine, review panel, evaluation and submission preparation

**Round 2 status · Q2–Q4 merged on `main` (`70c1258`); code wrap-up + Q1 freeze + Q5–Q6 remaining.** Build the feature that turns open decisions into editable, prioritised client questions. Own the “Before you quote” panel, product policy, evaluation and package preparation. No outreach, filing or publication is authorised now.

**Your [tasks](03%20Roadmap%20and%20integration.md#task-board) are Q1–Q6.** Own `web/src/questions/`, including ranking, wording, panel styles, component events and module tests. Q1–4 start from public decisions without a parser, editor or API. Q5 needs the integrated candidate. Q6 needs evidence from each owner. You coordinate G6–9.

**[Private team handoff](00%20Start%20here.md).** Use [Kalpak's setup block in 05](05%20Teammate%20prompts.md) in your own checkout. Keep private research, evaluation records, evidence, original documents and personal guides outside Git. No staging, commit or push is authorised here. For any authorised commit or push, always use a new branch named strictly after the work or feature (never include any member's name in a branch name)—never commit or push directly to `main`—then open a pull request and merge into `main`. Do not commit or push frequently for small edits; because several tasks depend on teammate handoffs, commit and push only at clear, verified milestones (a completed module, required handoff, or tested integration checkpoint).

Use [01 Updated plan](01%20Updated%20Round%202%20plan.md), [02 Contracts](02%20Architecture%20and%20contracts.md), [03 Roadmap](03%20Roadmap%20and%20integration.md) and [04 Tests](04%20Tests%20and%20demo.md). The proposal's pp. 4–6 govern behaviour and pp. 12–14 govern delivery, evaluation and names.

## Current status and remaining work

**Already merged on `main` (`70c1258`):** `questionBank.ts`, `rankQuestions.ts`, `questionSelection.ts`, `QuestionPanel.tsx`, `QuestionPanel.css`, and 38 passing Vitest tests (`rankQuestions.test.ts` 14, `questionSelection.test.ts` 16, `QuestionPanel.test.tsx` 8). Khushi's UI1–UI5 (`ed3ed25`) and Sachin's S1–S6 (`web/src/analysis/`, `52a1925`, verified compatible with `questionBank.ts` `QuestionField` keys) are also merged on `main`.

### Remaining code wrap-up in `web/src/questions/` (push on a new work-based branch—never a member name—and merge via PR)

1. **Fix 54 `tsc --noEmit` errors breaking `npm run build`:** `web/src/questions/rankQuestions.test.ts` (3 errors) and `web/src/questions/questionSelection.test.ts` (51 errors) use `node:assert/strict`, `node:test`, and `process.env.VITEST` without `@types/node` plus unchecked index accesses. Convert both to standard Vitest `import { expect, test } from "vitest"` (matching `QuestionPanel.test.tsx`, which has 0 TS errors) and satisfy `noUncheckedIndexedAccess` so `npm run typecheck` and `npm run build` pass with 0 errors.
2. **Add `QuestionsAdapter` bridge + barrel export for Khushi's UI6:** Add `web/src/questions/adapter.ts` implementing `QuestionsAdapter` from `web/src/app/integration/adapters.ts` (mapping `OpenDecision` from `web/src/contracts/` and `web/src/analysis/` to `QuestionDecision` and `Question[]`) plus `web/src/questions/index.ts`, so UI6 can wire Kalpak's real engine and `QuestionPanel` without touching ranking internals.
3. **Align `QuestionPanel.css` with the Editorial Studio Paper theme:** Update tokens in `web/src/questions/QuestionPanel.css` to harmonize with the team's Editorial Studio Paper palette (`#1B4D3E` Studio Forest Pine accent & `3px` focus ring, `#FAF9F6` / `#F2EFE9` / `#E4DFD5` warm paper/stone surfaces, `#1C1B18` / `#57534E` charcoal/slate ink, `Source Serif 4` headings, `IBM Plex Sans` body) while preserving container queries and `forced-colors` accessibility.

### Remaining human / coordination tasks (Q1, Q5, Q6)

1. **Q1 (human-only, strictly offline — never in Git, OneDrive, or agent sessions):** Confirm private evaluation key freeze status (12 fictional website request–reply pairs, 3 unseen paraphrases) and report freeze status, version, and timestamp **only** so Sachin knows whether empirical tuning is unblocked.
2. **Q5 (Gates G3, G5, G7, G8):** Run AT13 steps 1–3 unaided on Mansi's deployed blocked-API build (G3, 30 Dec 10 am), full AT13 steps 1–7 + AT10/AT18/AT24 (G5, 30 Dec 6 pm), then lock the candidate and run/score the 3-reviewer comparison trial offline (G7–G8, 31 Dec 8 am–4 pm), disclosing the dual builder/scorer role.
3. **Q6 (Gates G6 & G9):** Assemble the early PDF draft, feature/promise register, and AT20 check (G6, 30 Dec 10 pm), then finalize the updated Round 2 PDF, verify signed-out links with Mansi, collect 4 factual contribution statements, and hand one verified package to the team leader for the 1 January 2027 (10 am IST planning cutoff) submission (G9, 31 Dec 4–10 pm).

## Work independently first

Start with the public examples in 02 and 04. Use open decisions for purpose, launch, images, budget and style. Trigger selection changes locally with a development-only test harness. The panel must work without AI. The private scoring key has no place in this harness.

| Task | Deliverable | Acceptance check |
|---|---|---|
| Q1 | Fix public policy and separately freeze the private evaluation materials | Publish the field order and status only. No private input, answer or paraphrase enters development. |
| Q2 | Browser question generator and stable ordering | Use the bank below. Prioritise conflicts and fee changes. Collapse true duplicates. Missing budget never creates a number. A complete case permits zero. |
| Q3 | Selection, editing and update rules | Select up to three. Preserve a valid manual swap across an unrelated edit. On changed evidence flag stale wording, remove resolved questions and keep remaining issues visible. |
| Q4 | Controlled question panel and pre-quote list | Edit, swap, remove and inspect a reason by keyboard. Selecting an issue emits its finding ID for focus. Keep internal reasons out of client wording. |
| Q5 | Integrated review and measured comparison | Run AT10, AT18 and AT24 and the assigned walkthrough. Test a new input after wiring. Score actual attempts as specified in 04. |
| Q6 | Updated PDF and verified package for the leader | Include actual features, links, stack, changes, limitations, contribution records and three measurable improvements. |

Send Khushi a controlled panel that receives decision records, selected IDs, wording and revision, then emits user actions. She stores state and moves focus. Sachin supplies facts and flags. Mansi formats already selected wording. Never regenerate the whole brief or create another editor store.

Separate two outputs from the start.

| Public to builders | Private to the evaluator |
|---|---|
| Website field list, priority policy, screen labels, DEV examples, definition of a correct result | Unseen request–reply pairs, expected decisions, allowed alternatives, scoring key, anonymous mapping and actual observations |

This Desktop may sync to OneDrive. Keep the hidden cases, answer key, mappings and scoring records outside the shared folder, Git, agent context and model inputs. Use only fictional test data. Reveal each assigned input to its reviewer at the proper stage. Only the approved AI arm may use a consented, masked excerpt of that revealed input. No reviewer or model receives the answer key.

## Q1 · Separate the public policy from the private evaluation

1. Deliver the public field order immediately. Conflicts take precedence, then possible fee changes in a reply. Next use the website question bank below. Remove answered or duplicate decisions by subject and release.
2. Privately write twelve distinct fictional website request–reply pairs. Reserve three unseen paraphrases within the twelve. Include negative, uncertain and fully specified cases. Exclude public DEV examples, the sample walkthrough and old domain exercises.
3. For each stage identify exact evidence, required decisions, acceptable alternatives, expected exclusions, unanswered issues and what must remain unchanged. Score outcomes by meaning, allowing reasonable variations in wording. A budget is not a price promise.
4. Record the real freeze time and key version before extraction or ranking tuning. Tell teammates only the status. If running late, reserve a truly unseen subset and record which cases or rules predated the freeze. Do not backdate anything or claim full blinding.

**Dual role.** You build Q2–4 and also manage scoring. Lock the public ranking rules before writing the private key. Keep private cases out of every coding session, including your own. Use only public fixtures for implementation. Report this as an internal team comparison with a scorer who helped build the product. Keep the other three reviewers unaware of the key. Record contamination and separate any affected results.

### Public question bank

| Decision | Example client-facing wording |
|---|---|
| Conflict | Does sign-in belong in the launch version or a later release? |
| Additional scope | Should the site link to an existing order service or include a new order-history page? |
| Purpose | Who will use the site and what should they be able to do? |
| Launch | Which pages and features need to go live, and on what date? |
| Images | Which photos will you send, which should we find and who covers licences? |
| Budget and revisions | What is the budget and how many rounds of changes should we include? |
| Hosting and copy | Who will arrange hosting and provide the final text? |
| Sign-off | Who approves the site and what must work before they accept it? |
| Style | Can you share an example of the design you mean by “modern”? |

Select only questions that the actual request leaves open. Keep other unresolved items visible. A complete job can require none. For the public sample, the initial three are purpose, launch and photos. After the reply, use sign-in timing, order-history scope and purpose.

## P0 · Observe the product

| Target IST | Output and acceptance |
|---|---|
| First working hour | Lock public labels and ranking, begin the separate private freeze and prepare a public Q2 example. No hidden cases in agent sessions. |
| 29 Dec, 5 pm | Show the first ranked list using public records. Check Sachin's real findings against a fresh non-holdout message when available. |
| 29 Dec, 10 pm | Hand Q2–4 to Khushi. Verify selection, swaps and actual client text with Mansi. Record any missing connection and open the promise register locally when authorised. |
| 30 Dec, 10 am | Run the first-request walkthrough without narration and with API blocked. Have the tester identify promised work, inspect a quote and copy a question |
| 30 Dec, 2–6 pm | Complete AT13 steps 1–7 with Mansi. Check AT08–10, AT18, AT19 and AT24. Verify separate asset duties, unchanged acceptance and the two-to-ten warning |
| 30 Dec, 10 pm | Prepare a candidate package using actual features, screens, contributions and limitations. Record AT20 access status and AT21–22 or an explicit save/reopen deferral. API outage survival alone never proves restoration. List any filing or evidence blocker |
| 31 Dec | Freeze the candidate, run and score the comparison, separate retests, verify final links with Mansi and hand the single package to the team leader for the 10 pm IST submission target |

If an independent tester becomes available and participation is authorised, use a fictional request and consented anonymous notes. Record unassisted, assisted or incomplete, hesitation and concrete wrong turns. Do not count team trials, AI personas or public online reports as direct freelancer validation.

## P1 · Evaluate and report

Follow the exact rotation in 04. Keep the method mapping separate until anonymised outputs are scored. Reveal each reply after the initial brief is captured. Allow six minutes per case and include waiting. Record planned, started, completed, correct, failed and untested attempts separately. Score misses, false alarms, unsupported promises, privacy and time to a correct update. Count a failed AI run in its original method. If AI is unavailable from the start, skip that arm. Results do not yet exist.

If the build arrives late, shorten the trial transparently. If a feature is unavailable, label the gap. Avoid using accuracy percentages without clear denominators. Freeze first results before retesting. Do not give the public release or agents access to the hidden scoring key.

## Submission decisions

- **Only the team leader submits one entry by 1 January 2027.** Use the selection email's **10 am IST** as the planning cutoff. The team did not separately confirm the time. See the [submission plan](01%20Updated%20Round%202%20plan.md) for the historical discrepancy. When authorised, check the form fields and any displayed closing time.
- Prepare one set of links and four factual contribution statements for the same entry. Use TechBloom and the full names in the four shared role headings. The owner can cross-check them against p. 14 of the locally retained proposal. Each member verifies their own statement without filing separately.
- Preserve Round 1. The separate updated PDF should cover the shipped workflow, technology and data flow, actual AI use, changes from the proposal, user evidence, limitations, licences, contributions and three verifiable Round 3 improvements. Link each assertion to a release and test ID.
- Verify the app, repository and PDF signed out when authorised. Flag a private link, ignored README or requested source documentation for an owner decision. The private team handoff does not authorise making the repository public. Submission PDFs and actual assessment records stay outside Git. No access changes or uploads by default.

**Fallbacks.** If the editor is late, exercise the panel with local action capture. If findings are late, inject public decision records only in isolated tests. If the API is late, protect the manual and local comparison. Keep ranking, editing, zero questions and keyboard use ahead of extra decorations. Prefer a valid package over a larger study.

Use [Team agent prompt](Team%20agent%20prompt.md) for a local personal guide in your own checkout.
