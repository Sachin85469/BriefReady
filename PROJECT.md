# BriefReady by TechBloom

**CodeOfDuty · Round 2 · Proposed design. Development had not started at handoff.**

A freelancer is about to quote a website. The client wants it “quickly” and asks for help with images. What work can the freelancer confidently include, and what should they ask before naming a price?

The organiser expects a judge to paste an unfamiliar request, inspect the client's wording, edit a draft brief and copy the result without assistance. **Test that whole journey with the optional API blocked.** The [Round 2 plan](01%20Updated%20Round%202%20plan.md) holds the scoring criteria, milestones and cut order.

## The decision to protect

Consider a variation on the [fictional walkthrough](04%20Tests%20and%20demo.md). The freelancer has accepted the website. The client then asks for two banner images.

| What happens | What the reviewer should see |
|---|---|
| The reply explicitly requests two banners | Show the exact words. The task is pending until the freelancer accepts it. |
| The freelancer accepts two and privately estimates ten | The checklist still says two. The note stays private. |
| The freelancer edits the public quantity to ten without new evidence | Keep the prior two in history. Reopen the quantity and show it as unresolved. Neither value is a current promise. The accepted website remains. |
| A suggestion for the earlier draft arrives | Discard it. Preserve the edit and the other decisions. |

Keep three questions separate. **What did the client say? What will the freelancer deliver? What did the client explicitly agree to?** A correct quotation answers only the first. A copy action answers none of them.

## Scope decisions

- Start with one English website request and one reply. Keep the source visible. Separate confirmed, unclear and missing details. Never invent a quotation for a gap or turn an exclusion into work.
- Derive the brief, accepted checklist and client questions from one reviewed draft. Select up to three questions, with conflicts first. Keep every other gap accessible. Compare a reply against the exact brief marked sent and the current draft.
- Make manual correction, keyboard access, mobile review and selectable previews work without the network service. Check the actual pasted text. Account creation, automatic sending, price generation and multiple agents are out of scope.

## First integration after approval

Use the [contracts](02%20Architecture%20and%20contracts.md) and the public fixtures in [04](04%20Tests%20and%20demo.md). The first joint check is whether “Build five pages. No login at launch.” produces a traceable quantity, an exclusion and a missing budget without guessing.

| Feature | Builder | What the next person receives |
|---|---|---|
| Understand the request | [Sachin](Sachin.md) | Findings, exact ranges, open decisions and change flags |
| Review the work | [Khushi](Khushi.md) | A single editable draft, evidence navigation, acceptance controls and snapshots |
| Ask the client | [Kalpak](Kalpak.md) | Ranked questions, reasons, a keyboard-accessible panel and selection events |
| Prepare the three outputs | [Mansi](Mansi.md) | Reviewed brief, accepted checklist and selected questions as plain text, all generated locally |

These modules can start in parallel. Khushi connects them and owns the clipboard interaction. Mansi also handles file validation, deployment and optional API work. Kalpak coordinates the evaluation and submission package. Use the [task board](03%20Roadmap%20and%20integration.md#task-board) for each person's first independent check and actual handoff. Replace labelled examples with fresh input before claiming a working flow.

## Round 2 submission

**Only the team leader submits one entry for TechBloom by 1 January 2027.** Kalpak prepares the package. Other members do not submit separately. Use the selection email's **10 am IST** for planning. The team did not separately confirm the time.

## What still needs a decision

| Question | Default while open |
|---|---|
| Can Gemini safely add useful suggestions? | Keep it off pending permission, eligibility, billing, logging and validation checks. Only approved masked excerpts may be sent. |
| Can a saved project reopen safely? | AT21 checks a fresh session. AT22 checks that invalid files leave the current draft intact. If deferred, warn about unsaved work and disclose the gap. |
| How can judges access the private repository? | Get an owner decision on access. Do not publish the repository or change permissions without approval. |

Read the [research rationale](RESEARCH.md) before choosing features. Use the [roadmap](03%20Roadmap%20and%20integration.md) when a dependency slips and [00 Start here](00%20Start%20here.md) for setup and permissions. This guide authorises no implementation or Git actions.
