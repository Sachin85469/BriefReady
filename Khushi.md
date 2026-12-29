# Khushi Mahesh Bhasme | Frontend and review experience

**Round 2 assignment · Work unstarted.** Begin implementation only after separate approval. Build the editor, review controls and clipboard interaction. Own the authoritative state and final app wiring. A first-time judge should finish without a tutorial.

**Your [tasks](03%20Roadmap%20and%20integration.md#task-board) are UI1–UI6.** Own `web/src/app/`, `web/src/contracts/`, browser entry and integration tests. Start with UI1. Exercise UI1–UI5 independently with labelled records and simulated events. Start UI6 when Sachin has one real finding. You own G0 and G2.

**[Private team handoff](00%20Start%20here.md).** Use [Khushi's setup block in 05](05%20Teammate%20prompts.md) in your own checkout. Keep your personal guide, standalone mock files, screenshots and saved projects outside Git. Setup grants no staging, commit or push permission. For any authorised commit or push, always use a new branch named strictly after the work or feature (never include any member's name in a branch name)—never commit or push directly to `main`—then open a pull request and merge into `main`. See the [leader-only submission instructions](01%20Updated%20Round%202%20plan.md).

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
