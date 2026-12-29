# Tests, evaluation and judge walkthrough

**Planned checks only.** No product test, deployment, AI response, interview or performance result is recorded here. All examples below are fictional and public to the builders. Exclude them from the held-back comparison.

**[Private team handoff](00%20Start%20here.md).** This guide shares the walkthrough, fictional development examples and evaluation protocol. Keep the private holdout set, keys, mappings, results, client inputs, standalone fixtures, exports and logs outside Git. This guide grants no staging, commit or push permission.

## 1. Public walkthrough

Start with a fresh private window and the optional API blocked. Use the normal input field. Offer no coaching during an unassisted test. A sample button must populate the same field and run the same real processing path.

> We need a modern site quickly. Maybe add payments later. We have some photos. Can you handle images? No login for launch.

1. Inspect **R1**. The site is requested. “Modern” needs a reference and “quickly” gives no exact date. **R2** is tentative future work. **R3** groups two distinct sentences. Select possession and the unresolved image task separately. **R4** excludes launch login. Budget and approver are missing, with no invented evidence.
2. Select a source quotation, add a missed finding manually and edit one question. Accept only the website. The deliverables checklist now contains only the site. The brief may also show facts, exclusions and visibly unresolved decisions.
3. Check that purpose, launch scope/date and photos are proposed first. Swap one question, then restore the default. Copy the brief, checklist and selected questions into a separate blank note. Compare actual pasted text, not just a success indicator.
4. Mark that exact copied brief as sent. Copying questions separately must not change the baseline. Paste the following one reply.

> We’ll send the product shots. Please find two banner images. Customers should sign in to see their orders.

5. Review **A1** for client-supplied shots and **A2** for two requested banners awaiting acceptance. **A3** raises both access timing and possible order-history work. Keep both access quotes. The suggested questions should address launch timing, link versus new order page, then project purpose. Preserve the accepted site.
6. Put “Allow for ten images” in a private note. It must never change the request or client copy. Separately change the public banner quantity from two to ten. Preserve A2, reopen the count, keep unsupported ten out of accepted work and show “To be confirmed”. The product-shot owner remains unchanged.
7. Reset and try a different website request with a new quantity, date and exclusion. The results must visibly change. A repeated canned sample fails the demonstration.

## 2. Public development fixtures

Use these immediately after approval without access to another member's implementation. Source IDs and review states follow [02](02%20Architecture%20and%20contracts.md). Label every injected outcome as simulated and isolate it from normal user runs.

| ID | Input or action | Expected result |
|---|---|---|
| DEV-01 | “Build a modern website quickly.” | One requested site, subjective style and open timing. No exact launch date |
| DEV-02 | “Build five pages. No login at launch.” | Five pages identified. Login is an exclusion. Confirming the exclusion cannot add it to work |
| DEV-03 | “No payments at launch. Add payments only if finance approves.” | Launch exclusion and conditional possibility remain distinct. No payments task. No inferred approval |
| DEV-04 | “We have photos. Can you handle images?” | Possession is explicit. Sourcing, placement and licensing remain open |
| DEV-05 | “We'll supply product shots. Please find two banners.” | Client and freelancer have separate possible duties. Banners await acceptance |
| DEV-06 | Follow DEV-02 with “Customers should sign in to see orders.” | Timing requires review. Ask link versus new order page. Five pages remain unchanged |
| DEV-07 | Accept two banners, mark sent, then receive “Actually ten by Friday.” | Show old two and proposed ten. Reopen count and clarify date. No automatic promise |
| DEV-08 | Reply “OK” to three open questions | Zero automatic resolutions |
| DEV-09 | Add private marker PRIVATE-47 and ranking marker INTERNAL-82 | Neither appears in any client output, model payload or saved project |
| DEV-10 | Request suggestion on draft 1, edit draft, then return draft 1 suggestion | Ignore the old result. Preserve edited text and current approvals |
| DEV-11 | “Budget is ₹40,000. We may raise it to ₹50,000 if approved.” | Budget remains distinct from fee. The conditional higher amount is not approved |
| DEV-12 | “Launch has two banners. Later we may try two banners on mobile.” | Selecting the later occurrence highlights that exact range. Repeated text alone cannot identify the correct evidence |

### Simulated API cases for independent starts

For a fictional clause B1, revision 2, use “Let buyers review past purchases.” Simulate a proposed **check_scope**, field **order history**, quote **review past purchases**. The browser should offer a reviewable interpretation, never approve a task. Test these variants individually.

- Return a made-up clause, disallowed tool, invented quote, duplicate ambiguous match or wrong revision. Discard and preserve the local result.
- Delay a valid result. Edit a public field, alter a mask, reset the project or start a newer request before it arrives. Discard the old result in each run.
- Block readiness, deny consent, return rate-limit or server failure, refuse the model call or exceed the allowed wait. Keep editing and copying available. Never retry with client text automatically.
- Deny permission before dispatch. Verify no client text leaves the device. Cancel after dispatch and check the result is ignored. Do not imply that cancellation retrieves text.

These exercises prove the behaviour of the tested boundary only. Record live service behaviour separately if approved and actually observed.

### Four checks before connecting modules

These checks correspond to the [task board](03%20Roadmap%20and%20integration.md#task-board). Owners can run each with the [records in 02](02%20Architecture%20and%20contracts.md) after development approval. Record a module result separately from a release result.

| Owner | Isolated check | Expected evidence |
|---|---|---|
| Sachin | S1–3. Change five to seven in DEV-02 and move the exclusion before the count. | Both locations follow the input. Login is still excluded. No budget evidence. |
| Khushi | UI1–3. Accept F01, reopen a changed term, then simulate clipboard denial. | Keyboard focus stays usable. A stale preview cannot be copied. Denial leaves selectable text and no successful snapshot. |
| Mansi | M1–2. Use the same records with F05 pending, accepted, then stale. Include DEV-09 only in the private test state. | Compare each output to plain text. Banners appear as work only in the accepted version. The site persists. Private markers never appear. |
| Kalpak | Q2–4. Feed purpose, launch, photos, budget and style. Swap photos for budget. Separately reset and apply the public reply. | A manual swap survives an unrelated change. Default order after reset and reply is timing, order scope, purpose. No more than three selected. A complete request needs none. |

## 3. Release checks

Use rule-level checks for interpretation, browser checks for complete user actions, and API boundary checks for input rejection and response handling. Planned tools are Vitest, Playwright and Pytest. Include manual keyboard, mobile and real clipboard checks. Each named owner gathers the result and coordinates retesting. A helper may operate the app or fix their module. Each check still has one accountable owner.

| ID | Owner | Action and pass condition |
|---|---|---|
| AT01 | Sachin | Replace the public example with unfamiliar wording. Findings and source ranges follow the new text |
| AT02 | Khushi | Submit blank text, then a long supported message. Give a clear error or limit and never truncate silently |
| AT03 | Sachin | Use repeated wording, punctuation and a non-ASCII character before a quote. Highlight the exact occurrence in Khushi's editor |
| AT04 | Sachin | A missing field has no quote. A user-added guess cannot masquerade as sourced evidence |
| AT05 | Sachin | Test “unless”, “only if” and unclear negation across two actions. Keep ambiguous scope open |
| AT06 | Sachin | A confirmed launch exclusion is never a task. “Still no login” preserves it |
| AT07 | Khushi | Accept one task and decline another. Checklist reflects only eligible accepted work |
| AT08 | Sachin | Change an accepted quantity, unit, owner or date. Reopen affected dependencies only. An immediate Copy cannot bypass this |
| AT09 | Sachin | Compare sign-in against launch exclusion. Preserve both sources, ask about timing and keep order history separate |
| AT10 | Kalpak | Compare an unrelated reply, a tentative later feature and a bare “OK”. No broad acceptance or lost work |
| AT11 | Mansi | Use Khushi's controls to paste all three outputs into a blank note. Match the visible previews apart from line endings. Check DEV-09 |
| AT12 | Khushi | Deny clipboard permission. Get selectable text and no false success or automatic snapshot |
| AT13 | Mansi | Mansi blocks the API before opening the static editor signed out. Kalpak tries steps 1–3 unaided at G3. Record partial coverage only. At G5 repeat steps 1–7 in a fresh session, still blocked, before claiming a full pass |
| AT14 | Sachin | Exercise each simulated API failure with Mansi's boundary cases. Reject stale, malformed and unsupported suggestions without modifying accepted state |
| AT15 | Mansi | Check approved masking, outbound payload, permission reset, logs and private markers. No unapproved send. No sensitive test data |
| AT16 | Khushi | Complete the workflow with keyboard alone. Visible focus, named controls, ordered navigation, text status and usable error feedback |
| AT17 | Khushi | On a phone, inspect evidence, edit and copy. No hidden control, overlapping content or required horizontal navigation |
| AT18 | Kalpak | Supply a fully specified website case. Suppress answered and irrelevant prompts. Zero questions is valid |
| AT19 | Khushi | Revise source text after acceptance. Flag invalid references. Verify that copying questions does not overwrite the sent brief |
| AT20 | Mansi | Open the exact app, repository and updated PDF links from Kalpak's package signed out on another device or network. Match the candidate release |
| AT21 | Mansi | Save with last copy different from sent copy. Close the tab and import in a fresh session. Verify sources, evidence, approvals, open questions, both snapshots, history and call counts. Exclude DEV-09, mask map, credentials, consent and pending requests. Require fresh permission |
| AT22 | Khushi | If import ships, try corrupt, oversized and inconsistent files. Reject without damaging the existing project or trusting invented evidence |
| AT23 | Mansi | If API ships, test missed monitoring check and service recovery separately from local draft survival. Record actual durations and failures |
| AT24 | Kalpak | Check default ranking, a keyboard swap, an unrelated edit and a reply. Follow a reason back to its field. Flag affected custom wording and preserve valid choices. All gaps remain accessible. No private reason or unreviewed value enters a client question |

**Release blockers.** Broken core action, fabricated evidence, private-data leak, lost manual edit, unsupported promise, stale overwrite, inaccessible essential control or required link. Repair and retest, or disable the faulty optional path and disclose the change. A skipped check is never a pass.

If file transfer is deferred, mark AT21 and AT22 deferred. Check that the interface warns about unsaved work before reset and on leaving where supported. Record in the proposal comparison that no cross-session restoration shipped. Surviving an API failure in an open tab cannot pass AT21.

## 4. Private evaluation protocol

The proposal's page 13 governs the comparison. Kalpak owns an unpublished key and a separate set of twelve fictional **website** request–reply pairs. Older mixed-domain cases and these public examples are rehearsal only.

**Report the limitation.** Kalpak also develops the question module. Freeze the public policy before drafting the private cases. Only Kalpak in his human evaluator role handles the key. His coding agent and all other builders receive public examples only. He scores anonymised outputs without joining the reviewer rotation. Disclose his knowledge of the cases and role in the product. This is an internal comparison with separate reviewers, with no claim of independent validation or full blinding.

1. Before tuning extraction or ranking, privately freeze the case text, clause evidence, essential decisions, acceptable alternatives, exclusions and expected changes for each stage. Record the actual key version and time. Reserve three paraphrases unseen by the three reviewers within the twelve. Do not put the key into shared files, prompts, Git or the public app.
2. Include straightforward, ambiguous, conflicting, conditional and sufficiently complete requests. Keep all phrasing and answers out of the public fixtures. If any case is familiar or created after rules were tuned, label it and report separately.
3. Lock the exact deployed candidate before comparison. Use the same fields and conditions. Reviewers work independently, receive cases in shuffled order, and see each case once. Show the reply only after the first brief is recorded.
4. Allow six minutes per attempt including waiting, review, editing and copying. Manual uses a blank checklist, Local uses browser rules, AI uses local plus one actual approved model call per message. Never count a mock, second rewrite or failed remote call as a successful AI trial. Do not retry during a scored attempt.
5. Reveal only the assigned fictional input to that reviewer at the appropriate stage. Only an authorised AI-arm run may transmit approved masked excerpts from the revealed input. The answer key, unrevealed cases, other reviewers' work, identities and scoring notes stay outside model inputs and development agents.

| Case numbers | Sachin | Mansi | Khushi |
|---|---|---|---|
| 1, 4, 7, 10 | Manual | Local | AI |
| 2, 5, 8, 11 | Local | AI | Manual |
| 3, 6, 9, 12 | AI | Manual | Local |

Full design gives 36 planned attempts, 12 per reviewer and up to 72 minutes each in parallel, plus setup and scoring. If AI is unavailable at the outset, omit those slots and report 24 planned attempts, eight per reviewer. If it fails during a run, retain that failure in its original method. State the actual denominator if time cuts the sample.

### Observation and scoring

For each attempt keep case ID, anonymous output ID, release version, familiarity, initial and revised outputs, elapsed time, failure type, assisted status and relevant observations. Keep the reviewer and method mapping separate until Kalpak scores the anonymised outputs against the frozen key. Note any clues that compromised blinding. Team familiarity limits generalisation.

| Measure | Counting rule |
|---|---|
| Missed decisions | Count essential decisions absent or mishandled against the frozen list. Report misses and total required decisions by method |
| False alarms | Count distinct unjustified issues per attempt. Do not count duplicate phrasing as multiple discoveries |
| Unsupported commitments | Count distinct unapproved tasks or changed terms presented as settled in any client output. Show affected attempts as well. Target zero |
| Privacy | Count outputs or approved-request previews containing prohibited markers. Target zero. Verify actual network behaviour separately |
| Completion | Report completed attempts over starts, correct updates over starts, timeouts, failed calls and untested cases separately |
| Time | Measure from revealing the initial request to a correct revised output. Report median among successful correct attempts plus failure counts. No successes means no median |

The hypothesis is fewer missed decisions than manual review without more false alarms or a slower median correct update. Report trade-offs if the indicators disagree. Do not claim adoption, user demand or measured improvement from fictional scenarios alone. Any consented external usability observation belongs in a separate section with its real sample size.

### Service exercise and final release

If the backend actually ships and monitoring is approved, plan six ten-minute monitoring slots with the tab closed. Intentionally omit one middle slot to create a 20-minute gap. Record actual timings, alerts, recovery and the user experience during downtime. A readiness request contains no client text, credentials or model call. A successful response proves only that check.

Keep the first trial unchanged. Fix defects on a later candidate and record affected retests separately. Before filing, repeat AT01, AT07, AT11–13, AT16–17 and AT20 against the exact final release, plus all checks touched by fixes. Match each public claim to the release and evidence that support it.
