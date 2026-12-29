# Round 2 task board and integration roadmap

**Planning only · All dates in IST · 29 December 2026 to 1 January 2027**

**[Private team handoff](00%20Start%20here.md).** The exchanges below describe what each teammate will need. They do not authorise staging, committing, pushing, deployment, sending records or changing access. Keep actual working data and private results outside this pack.

**Only the team leader submits one Round 2 entry by 1 January 2027.** The selection email's **10 am IST** is the planning cutoff. The team confirmed the date and filing rule only. Protect the 30 December, 10 pm package and target 31 December, 10 pm for submission if authorised. See [01](01%20Updated%20Round%202%20plan.md) for filing rules and [02](02%20Architecture%20and%20contracts.md) for the provisional contract.

## Task board

**24 planned tasks. All unstarted at handoff.** Each person owns six tasks and tests their own work. Start the first four rows in parallel after development approval. The numbers identify work, not a queue. Begin integration as soon as the listed inputs are ready. Do not wait for optional features.

| Owner | First hour | First thing to show |
|---|---|---|
| [Sachin](Sachin.md) | S1 with DEV-02 and DEV-12 | Change five to seven. The count and exact text positions follow the input. |
| [Khushi](Khushi.md) | UI1 with F01, F03 and F04 | Accept the website by keyboard. Login stays excluded and missing budget has no quote. |
| [Mansi](Mansi.md) | M1 with the same records and DEV-09 | Produce a plain-text brief with open budget, exclusion and no private marker. |
| [Kalpak](Kalpak.md) | Q1 and a public Q2 example | Rank three questions from public decisions, then show what moves up after the reply. Keep the private key separate. |

### 18 tasks that can be built or prepared independently

Independent means no other member's implementation is needed for the module check. Use the [contract and example records](02%20Architecture%20and%20contracts.md) and [public development cases](04%20Tests%20and%20demo.md). Individual tasks can reuse that person's earlier work. Q1 gates tuning, not basic implementation of the written rules. Live services, installations, spending and deployment still need approval.

| ID | Owner | Target | Deliverable and self-check |
|---|---|---|---|
| S1 | Sachin | G1 | Index original clauses, revisions and ranges. Select the correct occurrence in DEV-12, including punctuation and Unicode. |
| S2 | Sachin | G1–2 | Extract website fields, owners, gaps and exclusions. DEV-02 has a page count, no login task and no invented budget. DEV-04 leaves responsibility open. |
| S3 | Sachin | G2 | Check conditions, scope and evidence support. DEV-03 stays conditional. Changing an accepted count invalidates only that term and its dependants. |
| S4 | Sachin | G4 | Compare sent, current and reply records. DEV-06–08 preserve both sources and unrelated decisions. Return conflict and fee-impact flags, never ranked prose. |
| S5 | Sachin | G5 | Validate simulated candidate evidence against the active session, revisions and mask. Reject late DEV-10, duplicate or unsupported quotes. |
| UI1 | Khushi | G1 | Own app entry, shared record definitions and editor state. Paste, clear and load a labelled example. Blank or invalid input cannot silently replace work. |
| UI2 | Khushi | G2 | Build source navigation, manual corrections, evidence relinking, accept/decline and private notes. A changed term cannot inherit approval. |
| UI3 | Khushi | G2 | Show three selectable previews, copy exactly the displayed revision, retain a brief snapshot on success and offer manual selection on denial. Test with supplied strings. |
| UI4 | Khushi | G4 | Build Mark sent and the reply comparison. Use simulated changes to resolve or defer one item without replacing other decisions. |
| UI5 | Khushi | G5 | Build unsaved-work warnings, file controls and optional masked preview with consent off by default. Use simulated import errors and timeouts. Hide unavailable actions. |
| M1 | Mansi | G1–2 | Build the browser's public brief formatter. Allow only reviewed client fields. Show missing items, exclusions and open changes. DEV-09 stays out. |
| M2 | Mansi | G2 | Format the accepted checklist and selected client message. Reject stale approvals and unsupported quantities. Zero chosen questions yields no invented text. |
| M3 | Mansi | G5 | Build local file export and import validation. Round-trip separate copied and sent versions. Reject broken references, quotes and unsafe fields before replacing any draft. |
| M4 | Mansi | G5 | Develop the optional service boundary with simulated provider responses. Reject malformed requests, enforce limits, return safe errors and keep health checks text-free. |
| Q1 | Kalpak | G0 onward | Fix the public priority rules, field names and expected public examples. Separately freeze the private comparison key before tuning. Report freeze status only. |
| Q2 | Kalpak | G1–2 | Turn open decisions into questions. Rank conflicts, fee changes and then website fields. Remove answered duplicates. The complete case yields zero. |
| Q3 | Kalpak | G2 | Build selection, swap, wording and revision checks. Keep zero to three selected and remaining gaps visible. A changed decision flags an edited question for review. |
| Q4 | Kalpak | G2–4 | Build the keyboard-operable questions panel and the “Before you quote” list. Show the reason locally, focus the linked field and rerank after DEV-06. |

### Six tasks that need real handoffs

| ID | Owner | Needs | Integration and proof |
|---|---|---|---|
| S6 | Sachin | G1 needs S1, one S2 finding, UI1 and the highlight from UI2. Add S3 at G2 and S4 with UI4 at G4. | At G1 verify fresh analysis and highlights in the real editor. At G2 check edited terms lose approval. At G4 verify changed terms, preserved approvals and both sources. |
| UI6 | Khushi | G2 needs UI1–3, S1–3, Q2–3, the first Q4 panel and M1–2. Add S4 and UI4 at G4, UI5 and tested options at G5. | Connect one highlight for G1. At G2 paste all three outputs into a blank note. At G4–5 connect reply review, tested import and any permitted suggestions. Verify keyboard and phone paths throughout. |
| M5 | Mansi | A runnable UI build, build settings and explicit delivery permission | Prepare static hosting independently of the API. Verify signed-out access at G3, recovery at G5 and actual release links at G6 and G9. Record missing permissions as blockers. |
| M6 | Mansi | UI5, S5, M4 and verified provider controls | Decide AI availability by G5. Only if authorised, connect one masked call and test failure, timeout and privacy. Otherwise verify disabled mode and record why. If deployed and authorised, test monitoring at G8. |
| Q5 | Kalpak | For G3 use the G2 editor from UI6 and the M5 preview. For G7–8 add Q1, a fixed build ID and three reviewers. | Check question behaviour and the blocked-API walkthrough at G3/G5. At G7–8 lock the candidate, run the comparison in 04 and report real outcomes and limitations. |
| Q6 | Kalpak | G6 needs feature evidence from each owner, links from Mansi and walkthrough status. Add Q5 trial results or documented gaps at G9. | Prepare the early PDF and feature register at G6. Update results, changes, technology, credits, contributions and three Round 3 commitments at G9. Hand one checked package to the team leader. |

**How to record progress.** In a local work log record task ID, state, input, observed output, test ID, build or fixture, blocker and next owner. Use “ready for integration” after the isolated check. Only count a feature as delivered after the relevant integrated test passes. Each owner fixes defects in their module and supplies one accurate contribution summary. No ticket grants Git or service permissions.

## Target integration checks

The named owner checks the integrated result and records any blocker. Keep the original clock if the team starts late. Protect G2, G3 and the one-reply flow before optional services or polish.

| Gate · owner | When | Demonstration required | If it fails |
|---|---|---|---|
| G0 · Khushi | First hour after approval | Check the first four examples above against 02. Confirm module boundaries and the minimal build setup. | Use the written defaults. Flag non-code setup needs for approval. Continue isolated work. |
| G1 · Sachin | 29 Dec, 5 pm | A fresh input changes a real highlight. Kalpak and Mansi show independent question and output examples. | Integrate one real finding before expanding coverage. A supplied answer cannot pass. |
| G2 · Khushi | 29 Dec, 10 pm | In a fresh session paste, inspect, correct, accept, swap and copy all three outputs. Try denial. | Stop polish and remote work. Keep manual correction. Record incomplete steps. |
| G3 · Mansi | 30 Dec, 10 am | Block the API before opening the deployed editor. Kalpak follows steps 1–3 of 04 without coaching. Check keyboard and phone. | Record partial AT13 only. Remove startup dependencies before enabling AI. |
| G4 · Sachin | 30 Dec, 2 pm | Mark sent, edit the draft, copy questions and add a reply. Verify both access phrases, new ranking and unaffected acceptance. | Use explicit field selection and manual comparison. Preserve history. |
| G5 · Mansi | 30 Dec, 6 pm | Complete AT13 with Kalpak. Test delayed and invalid suggestions separately. Decide AI and save/reopen independently. | Disable unsafe options. If AT21–22 fail, warn about unsaved work and disclose deferred restoration. |
| G6 · Kalpak | 30 Dec, 10 pm | Prepare Q6 using candidate evidence, known gaps and AT20. Check form fields and displayed closing time if authorised. | Flag draft, link, access or timing problems to the leader before G7. |
| G7 · Kalpak | 31 Dec, 8–10 am | Lock comparison build, review timings with the leader and assign the three reviewers per 04. | Shorten the trial honestly if needed. Do not count missing runs. |
| G8 · Kalpak | 31 Dec, 10 am–4 pm | Run on the locked candidate. Score anonymous outputs. Mansi tests recovery after her trial. Repair and retest separately. | Pause for a release blocker. Preserve first results and affected build IDs. |
| G9 · Kalpak | 31 Dec, 4–10 pm | Freeze by 6 pm. Verify PDF and links by 8 pm. Hand off one package. Only the leader submits and keeps confirmation, targeting 10 pm. | A private link, unavailable form or broken core path remains a blocker. |
| Buffer · Team leader | 1 Jan, 8 am to the email's planning cutoff | If confirmation is missing, check entry status and aim to resolve by 9 am. | No duplicate or separate teammate entries. Do not assume an extra day. |

Keep the overnight periods after 10 pm for rest wherever the confirmed schedule permits. One teammate should be able to take over a check using the recorded build and reproduction steps.

## Only exchange what another person needs

| From → to | Handoff | Receiver verifies |
|---|---|---|
| Kalpak → Khushi | Ranked options, controlled question panel and selection events. Give Sachin public field names and freeze status. | Same top three for the sample. No private answers, paraphrases or scoring notes |
| Mansi → Khushi | Browser formatters, validation outcomes and optional file import result | Exactly three client previews from the same reviewed revision. A refused import does not replace the draft. |
| Sachin → Khushi | Real local findings with exact spans, evidence status, release and revision | Clicking a finding highlights the right occurrence. Missing budget has no quote |
| Khushi → Mansi | Describe frontend build settings, output location, public route and optional API settings without secrets. Flag any required non-code files for the user's later decision | Direct page load and editor work without backend availability |
| Mansi → Sachin and Khushi | Success and failure meanings, request limits, version echo, expiry and AI availability | Malformed, mismatched and delayed responses leave the draft unchanged |
| Khushi and Sachin → Kalpak | Real first-request, changed-scope and denied-copy demonstrations | Judge can reproduce actual output without narration |
| Mansi → Kalpak | Exact candidate release, approved links, actual deployment diagram and test status | All evidence belongs to the same release or is labelled with its earlier version |
| Everyone → Kalpak | One accurate contribution account each, proof, limitations, significant tools and dependencies | Four people describe actual work. No planned item is described as completed |

## Fallback routes

- **If Sachin is late**, Khushi uses public fixture records. Mansi checks pending versus accepted outputs. Kalpak ranks open fields. Integrate one real finding before expanding grammar coverage.
- **If Khushi is late**, Sachin tests extraction independently. Mansi checks text and static delivery prerequisites. Kalpak tests the panel using controlled sample inputs. A screenshot cannot pass G2.
- **If Mansi is late**, Khushi tests copy controls with labelled strings, never shown as live output. Mansi delivers M1–2 and static access before file recovery or the API. Unverified previews or missing public links block release.
- **If Kalpak is late**, use sample question records in development and editable manual questions for an interim run. Keep Q2–3 ahead of extra panel features. If tuning predates the key freeze, preserve a fresh subset, record actual timing and disclose the overlap.
- **If two people disagree**, reproduce one failing public example, identify which contract statement differs and pick the safer reversible behaviour. A user should see uncertainty rather than an unsupported promise. After 30 minutes on a blocked handoff, pair the two owners.
- **If a candidate regresses**, record the affected version and symptom, isolate the optional feature or restore an already verified build when authorised. Rerun the failing case, the ordinary paste-to-copy path and signed-out access. A rollback cannot recover an unsaved browser draft.

## Evidence at every checkpoint

Record locally the gate, actual time, owner, release or fixture identity, expected outcome, observed behaviour, result, next action and next owner. Use **planned**, **mock only**, **observed pass**, **observed failure**, **blocked** or **deferred**. Do not turn a partial demonstration into an overall pass.

**Example decision for a future test.** If the editor works through a simulated 429 response, mark simulated recovery tested only after observing it. Keep real quota handling unverified until there is matching evidence. Keep raw evaluation material, results and any additional planning documents outside Git.
