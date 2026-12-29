# Architecture and contracts

**Proposed shared contract v2 · 29 December 2026 · No implementation or validated performance yet**

**[Private team handoff](00%20Start%20here.md).** This contract includes fictional development examples. Keep real client records, exported JSON, credentials and the evaluation key outside Git. No staging, commit or push during setup.

Use these meanings across the four workstreams. The examples and constraints come from pp. 3–11 of the locally retained Round 1 proposal. This shared specification includes the necessary behaviour and adds provisional field names so work can proceed without the PDF.

## 1. One authoritative draft

    Paste an English website request or one client reply
                         ↓
    Browser preserves the source and indexes clauses
                         ↓
    Sachin → domain, ownership, conflict and scope checks
                         ↓
    Editable findings and unresolved decisions ← validated suggestions only
                         ↓                                 ↑
    Khushi → reviewed draft and acceptance           Mansi → optional API
                         ↓
    Kalpak → open issues, ranked questions and user choices
                         ↓
    Mansi → public brief | accepted checklist | selected questions
                         ↓
    Khushi → previews and copy controls
                         ↓
    Exact copied version → explicitly marked sent → one reply comparison

**Browser.** Khushi owns one React/TypeScript editor state and the final wiring. Sachin's local analysis consumes immutable sources and returns candidates. Kalpak ranks the open decisions and builds the questions interface. Mansi formats three texts on the device. The editor applies review decisions. Never maintain three independently editable copies of the same facts.

**Optional network.** Mansi owns a separate FastAPI/Pydantic service. Neither startup nor local review depends on it. A single Gemini tool-selection pass may suggest an interpretation the rules missed. The model cannot save, send, approve, execute arbitrary tools or write directly to the draft.

**Product policy.** Kalpak owns vocabulary, ranking and evaluation coordination. Keep his private scoring work away from his implementation and disclose the dual role as described in [04](04%20Tests%20and%20demo.md).

### Module boundaries for parallel work

These are proposed paths for the [task board](03%20Roadmap%20and%20integration.md#task-board). No directories or interfaces have been implemented yet. Each owner keeps module tests and styles with their own work. Khushi alone wires the shared entry point, state and shared types. Propose a contract change to her with one failing example before changing a shared field.

| Owner and proposed area | Input | Output and boundary |
|---|---|---|
| Sachin · `web/src/analysis/` | Original source, prior decisions and optional sent snapshot or reply | Findings with evidence, affected IDs and open decisions. Mark conflict and potential fee change separately. No client prose, ranking or acceptance writes. |
| Kalpak · `web/src/questions/` | Open decisions, current selections and draft revision | Ranked options, reasons and a controlled panel. Emit edit, select, swap and focus actions by ID. Khushi applies changes to state. No raw text parsing or clipboard calls. |
| Mansi · `web/src/outputs/` | Current public fields, supported versions, acceptance and selected reviewed question text | Three plain strings tied to one draft revision, or a reason to block stale output. No private state, browser clipboard calls or network dependency. |
| Mansi · `web/src/recovery/` and `api/` | Explicit local file action or a separate consented masked request | Local file validation returns a candidate or error. The optional FastAPI service handles masked review only. Never upload saved projects. |
| Khushi · `web/src/app/`, `web/src/contracts/` and browser entry | Findings, selection events, formatted texts and validated import candidates | One authoritative state, focus and navigation, current preview, clipboard result and snapshots. Refuse a stale revision before any state change or copy. |

**Start without another branch.** Use the field names below with small public records in isolated development checks. If shared types or build setup are late, use the same shapes in an isolated test harness. Never create competing app entry points or commit temporary substitutes. Khushi identifies the web setup requirements and Mansi identifies the API and deployment requirements. Any non-code dependency or build files need a separate owner decision before inclusion in Git.

## 2. Shared records

The field names below describe a handoff. They do not require a database. The example identifiers are fictional and scoped to one project.

| Record | Required information | Invariant |
|---|---|---|
| Project | projectId, draftRevision, active request, optional reply, findings, decisions, question selections, lastCopy and sentCopy | New project gets a fresh identity. Never reuse a previous project's pending response |
| Source | sourceId, kind, sourceRevision, originalText | Preserve original punctuation, spaces and line breaks. An edited source creates a new revision. Keep referenced older versions |
| Clause | sourceId, sourceRevision, clauseId, start, end, exact text | Clause IDs are local to that source revision. Two identical phrases can occupy different ranges |
| Evidence | sourceId, sourceRevision, clauseId, start, end, quote | Exact original substring. Multiple sources can support or dispute one decision. Missing has no supporting quote |
| Finding | findingId, findingRevision, field, subject, kind, value, unit, owner, release, condition, evidenceStatus, evidence references | Preserve stable identity through edits. Separate a proposed value from its last supported value |
| Open decision | decisionId, affected finding IDs and revisions, field, subject, release, conflict flag, possible fee change, source order if present | Carry uncertainty forward. A missing field can have an ID without a quote. Keep different assets distinct |
| Decision | findingId, reviewed revision, accept state, agreement state, any conflict evidence, dependency IDs | Task acceptance applies only to the reviewed version. Explicit client agreement needs its own source |
| Question | questionId, affected decisions, release, priority group, wording, selected, reviewed revision | Recompute after meaningful changes. Preserve a manual edit for review instead of silently overwriting it |
| Snapshot | snapshotId, projectId, draftRevision, source revisions, exact client text, reviewed field values and decisions, copy method | Frozen history. The last copied brief and the brief actually marked sent may differ |
| AI request | requestId, projectId, draftRevision, source revisions, maskRevision, permitted clause IDs, target finding revisions, permission state | Browser retains the full identity. Send only the minimum identifiers needed across each boundary |

### Evidence positions and matching

Use zero-based UTF-16 offsets from the beginning of the complete original source. Start is inclusive and end is exclusive. In the standalone source **Please find two banner images.**, [12, 15) is **two**. In the longer reply, add the clause's original starting position to those offsets. Keep full supporting wording plus the narrower highlight when useful.

Normalise case and aliases only for searching. Map matches back to original positions. An exact quotation proves wording, not the interpretation. If an edited source breaks the link, preserve the historical quote, mark the affected current item for review and require a new link. Never use the first identical phrase elsewhere as a silent replacement.

### Small shared fixture

| Finding | Source and meaning | State | What the reviewer sees |
|---|---|---|---|
| F01 | R1 rev 1, “We need a modern site quickly.” | Website requested, Confirmed, Pending | Accepting this adds one website task |
| F02 | R1 rev 1, “quickly” | Date, Unclear | Ask for a launch date. No invented deadline |
| F03 | R4 rev 1, “No login for launch.” | Access, exclusion, launch, Confirmed | Visible in brief, never a checklist task |
| F04 | No quote | Budget, Missing | Ask for budget without guessing |
| F05 | A2 rev 1, “Please find two banner images.” | Banner count 2, freelancer, release unknown, Confirmed, Pending | No extra deliverable until accepted |

R1–R4 and A1–A3 are display labels in the [walkthrough](04%20Tests%20and%20demo.md). R3 groups two sentences. Keep “We have some photos.” and “Can you handle images?” as separate evidence ranges under R3 so the launch exclusion remains R4. A display label alone never identifies evidence. Use the parent source, its revision, the internal clause ID and the original range. F05 appears only after the reply.

### One example that each module can check alone

Use the full fictional request in 04. F01–F05 above are a subset, so supply the additional open decisions explicitly when testing the question module.

| Development input | Expected handoff |
|---|---|
| F01 accepted, F03 excluded, F04 missing. Open decisions are purpose, launch, images, budget and style. | Kalpak proposes purpose, launch and images. Mansi's checklist contains the website alone. Missing budget stays visible. |
| Freelancer selects budget instead of images | Khushi stores the chosen question IDs and wording. Mansi formats only those selected questions in the chosen order. Images remains open. |
| Fresh default selection, then the reply in 04 | Sachin reports an access timing conflict and possible additional order-history work. Kalpak proposes timing, order scope and purpose. F05 is pending. Product shots belong to the client. |
| Two banners accepted, then publicly edited to ten without evidence | Sachin invalidates the changed term. Khushi updates the draft revision. Kalpak reopens the count. Mansi keeps the website, reports the count as unresolved in the brief and excludes the affected task from the checklist. |

**State changes.** Recompute eligibility and ranking on a public edit. Reconcile by stable IDs, retain still-valid deliberate choices, remove resolved items and flag affected custom wording for review. Use the default order only for untouched selections or an explicit reset. A new unselected conflict must stay visible. Never use a list position as identity. Before preview and copy, Khushi checks the displayed revision and Mansi's formatter rejects inconsistent approval references. A late clipboard completion may identify the older copied text but cannot mark the current draft copied or sent.

## 3. Review and approval rules

Keep these questions independent.

1. **What did the client say?** Confirmed means explicit for that field. Unclear covers ambiguity, conditional wording or unsettled contradictions. Missing means there is no answer. A confirmed exclusion remains an exclusion.
2. **Will the freelancer deliver it?** Pending, Accepted or Declined applies to eligible work. Facts, exclusions and client-supplied assets have no task acceptance. Accepting a model suggestion only adds a candidate for review.
3. **Did the client agree to the reviewed version?** Default to unverified. An explicit, linked statement about the same terms is required before the human can mark agreement. Copying, sending and a bare “OK” after several questions settle nothing by themselves.

**Checklist rule.** Include only supported, current, explicitly accepted freelancer deliverables with no unresolved material dependency. Keep paid extras pending until accepted. A client request can remain confirmed even when the freelancer declines the task. In the example, accepting the website means only the website. It does not approve a page count, payment feature, imagery, price or launch date.

| Event | Required transition |
|---|---|
| Correct a label or add a missed finding | Retain evidence and allow manual classification. A personal guess cannot become a client fact without support |
| Change count, unit, amount, owner, date, release, condition or meaning | Increase the affected revision. Keep prior supported value and proposal separate. Clear effective approval for the changed term and block dependent commitments |
| Unsure whether a rewrite changes meaning | Ask for review. Do not silently inherit approval |
| Change the source | Advance source and draft revisions. Recheck affected evidence. Preserve unrelated decisions only where their evidence still matches |
| Accept, decline or defer a change | Record that specific decision. Deferring leaves the current issue open. Declining a proposal does not create client agreement |
| Edit a private note | Change private material only. No change to questions, quantities, approval, public snapshots or AI payload |
| Edit the client draft while analysis is pending | Advance the public draft revision and invalidate the pending result, even if a different field changed |
| Reset, reopen or replace a project | Discard pending permissions and results. Issue a fresh active session identity |

## 4. Local analysis and ranking

Split on sentence endings, line breaks and semicolons while keeping qualifying phrases with their actions. Preserve words such as “no”, “unless”, “maybe”, “only if” and “later”. Do not infer a release, exact date or currency where none exists. Parse quantities only with their matching subject and unit. A budget is not a fee.

| Allowed check | Input and useful result | Guard |
|---|---|---|
| check_domain | Website decisions such as goal, audience, pages, features, date, copy, hosting and approval | Missing fields have no invented evidence. Suppress irrelevant or already answered prompts |
| check_ownership | Asset, task and responsible party | “We have photos” establishes possession. “We'll send” establishes a supply commitment. Product shots and banners can have different owners |
| check_conflict | Feature aliases, previous decision, release and new evidence | “Login” and “sign in” can refer to the same capability. Unknown timing needs clarification. Newer wording never wins automatically |
| check_scope | Potential extra work, responsibility or changed amount | “See their orders” may mean linking or building. Ask which, without inventing a new page or price |

Run the four checks on every local review. Keep unmatched relevant clauses visible. Let a human link a missed phrase, choose a meaning or leave it unresolved.

**Question order.** Sachin flags open issues. Kalpak alone implements ranking. Contradictions and threatened commitments come first. Next come new reply choices that may change the fee. Then use purpose and users, launch scope and date, photographs and licence costs, budget and revisions, hosting and copy, sign-off and definition of done, then style. Break ties consistently by source order and stable field order.

Remove answered decisions and combine genuine duplicates by field, subject and release. Do not merge different assets or two decisions from one sentence. Allow zero to three selected questions, with swaps and edits. Keep other open issues visible. An edited question that presumes an unsupported term needs review. Arbitrary human wording cannot be guaranteed safe by simple rules.

## 5. A reply has three reference points

Compare the **sent snapshot**, **current draft** and **new reply**. A newer unsent edit cannot replace the historical sent baseline. With no sent snapshot, label the comparison “Last copy” or “No previous copy” and ask the reviewer which version is relevant. Never infer sent status.

| Earlier evidence | New evidence | Expected behaviour |
|---|---|---|
| No login for launch | Customers should sign in to see orders | Show both. Resolve timing first. Ask link versus new page second. Preserve the unrelated website acceptance |
| No login for launch | Still no login | Keep exclusion and avoid a duplicate warning |
| No login for launch | Add login at launch | Show explicit reversal. Require review before replacing the exclusion |
| No login for launch | Maybe accounts later | Preserve launch exclusion and leave future scope open |
| Two accepted banners | Actually ten by Friday | Retain the historical two. Open the new count and date separately. Ask for the exact date if ambiguous. No automatic promise of ten |
| Product photos unresolved | We will send product shots. Find two banners | Resolve supplier after review. Treat sourcing banners as separate pending work |

## 6. What crosses the Gemini boundary

1. Review locally first. If AI is offered, let the user select excerpts. Suggest masks for contact details. Ask the user to inspect names, identifiers and commercially sensitive wording. Restrict or omit unsafe excerpts.
2. Show the complete outbound text. For example, “Ask Ari at ari@example.com for photos” may become “Ask [contact] for photos”. Keep the mapping on the device. Permission starts unchecked and binds to one exact masked revision.
3. A text-free readiness check may precede sending. Recheck age and professional-use eligibility, supported country, permission, funding and the current preview immediately before dispatch. Keep AI off if these controls or suitable audience cannot be established. A self-declaration alone does not resolve a likely underage audience.
4. **Browser to FastAPI.** POST /review carries approved masked clauses, opaque request and clause references, revision information, and minimum declarations required for checks. No complete automatic request history, private notes, raw originals, mask map or previous brief. GET /healthz carries no client data.
5. **FastAPI to model.** Send fixed instructions, allowed tool descriptions, opaque clause labels and approved masked text. Do not forward user eligibility details, internal notes, local history or secrets as model content. Keep the API key server-side. For the proposed Interactions route request stateless processing with store=false. Safety logging can still apply.
6. **Return path.** Accept only a known check, permitted field, approved clause reference and supporting quote. Validate shape, bounds, allowed IDs, revision and a unique quote within the approved masked clause. Treat instructions inside messages as untrusted text. A missing match, ambiguous duplicate or unsupported output is rejected.
7. **Browser recheck.** Compare active session, request token, source, draft, target finding and mask revisions. Map evidence back to the exact original range. A quote spanning an obscured value cannot confirm that value. Recheck negation, owner, numbers, conditions and timing locally. Offer a dismissible suggestion only. Never apply a late response to a newer draft.

An unfamiliar phrase such as “review past purchases” may trigger an order-history scope check. This is the intended incremental value of Gemini. Test it against local rules before claiming any improvement.

**Operational limits.** Mansi owns server request limits, rate and cost controls, secret storage, body-log suppression and the off switch. Outside the scored comparison, use the proposed two-attempt ceiling per message including retries or a refinement. Require fresh approval each time. During the scored AI trial allow one approved call per message, with no retries or refinements. Cancelling ignores incoming results but cannot retrieve already transmitted text.

Reference checks for the later go/no-go decision include [Gemini terms](https://ai.google.dev/gemini-api/terms), [Interactions storage](https://ai.google.dev/gemini-api/docs/interactions), [data handling](https://ai.google.dev/gemini-api/docs/zdr) and [Render free service limits](https://render.com/docs/free). Actual account settings, model availability, costs and response times remain unverified.

## 7. Output, persistence and recovery

Mansi owns the browser formatters and local save/import validation. Khushi owns buttons, permission prompts, manual copy fallback and applying a validated import. A formatter receives only explicitly permitted fields. Never derive client text by copying all screen content and removing private lines afterwards. A valid empty checklist or question list has a clear empty state. Disable that copy action without replacing the clipboard or a snapshot.

| Situation | Required behaviour |
|---|---|
| Preview or copy | Build from approved public fields only. Recheck current versions. Exclude private notes, ranking reasons and raw suggestions. Use the displayed text for copy. Keep unresolved terms visibly open |
| Successful brief copy | Save that exact brief snapshot as lastCopy, including the relevant evidence and status. Copying questions or checklist never changes it |
| Clipboard denied | Show the same selectable text, retain the draft and report failure. Do not record automatic success. A separate human action can identify the exact preview they manually sent |
| Mark sent | Show the exact version and allow explicit confirmation. Do not mark a changed draft sent by accident. No external delivery or client agreement is inferred |
| API slow, blocked, refused or malformed | Preserve live edits, enable all local controls and indicate optional review is unavailable. Returning connectivity never triggers an automatic send |
| Refresh, crash or closed tab | Unsaved in-memory work can be lost. Warn before reset and on leaving where supported. A copied text document does not restore evidence or approvals |
| Manual save if shipped | Explain that JSON is readable and can include identifiable client text. Save source and reply revisions, evidence links, reviewed decisions, open questions, distinct last-copy and sent snapshots, history, format version and call counts. Exclude private notes, ranking explanations, permissions, secrets, mask map and pending requests |
| Reopen if shipped | Validate size, schema, version, reference integrity, quotes, positions and decisions into a temporary candidate. Refuse invalid imports without replacing the draft. Flag uncertainty, require renewed review and consent, and never trust imported call counts as the server's cost limit |

The only planned cross-session restoration is a validated saved file. Service recovery, clipboard fallback and retaining edits in an open tab solve different problems. Test them independently.
