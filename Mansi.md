# Mansi Sharad Bhise | Client outputs, backend, delivery and recovery

**Round 2 assignment · Work unstarted.** Build the brief, checklist and question text that a freelancer can copy with the backend off. Own local file validation, static delivery, API validation, privacy controls, recovery tests and release identity. No installation, service activation, spending, deployment, scheduling, access change or publication is authorised by this document.

**Your [tasks](03%20Roadmap%20and%20integration.md#task-board) are M1–M6.** Own `web/src/outputs/`, `web/src/recovery/`, `api/` and their tests. M1–4 work against public records and simulated provider responses. M5 needs the real static build. M6 needs approval and the live consent and validation controls. You own G3 and G5.

**[Private team handoff](00%20Start%20here.md).** Use [Mansi's setup block in 05](05%20Teammate%20prompts.md) in your own checkout. No staging, commit or push is authorised here. For any authorised commit or push, always use a new branch named strictly after the work or feature (never include any member's name in a branch name)—never commit or push directly to `main`—then open a pull request and merge into `main`. Do not commit or push frequently for small edits; because several tasks depend on teammate handoffs, commit and push only at clear, verified milestones (a completed module, required handoff, or tested integration checkpoint). Identify any required manifest, lockfile, workflow or hosting setting by path and explain the effect on reproducibility. Those files need a separate user decision. See the [exception list and leader-only submission instructions](01%20Updated%20Round%202%20plan.md).

Use the [contracts](02%20Architecture%20and%20contracts.md), [checkpoints](03%20Roadmap%20and%20integration.md) and [tests](04%20Tests%20and%20demo.md). The submitted proposal's pp. 7–13 describe the intended network boundary and fallback.

## Start independently after approval

Start M1 and M2 before any Gemini work. Use F01 accepted, F03 excluded, F04 missing and one reviewed question about launch. Supply the private markers in DEV-09 only to the isolation test. No backend, editor or real clipboard is required to check the formatter.

| Output | Check the actual words |
|---|---|
| Brief | Website requested, login excluded at launch, budget still open. No invented amount or private reason. |
| Accepted checklist | Website alone. Switching it to pending yields no accepted work. Client inputs and exclusions never become tasks. |
| Client message | The reviewed launch question only. Changing the selection changes the message in that order. With no questions, return an empty result. |

Next use F05. Pending banners stay out. Accept two and then change the public count to ten without support. Reject stale approval, drop the affected checklist item and flag the count as open in the brief. The site remains. Return the draft revision and three strings to Khushi, who owns the actual clipboard and success state.

### Optional service exercise

Use B1 revision 2, “Let buyers review past purchases.” A simulated valid response selects check_scope, field order history and the exact phrase “review past purchases”. Prepare separate simulation cases for an invalid tool, a different clause, an invented quote, a delayed result, an unavailable server and a refused request.

Give Khushi and Sachin the expected outcome for each before a model or account is available. A valid suggestion requires human review. Every failure preserves the working draft. Label simulations in tests and evidence. Never return a fabricated success from a normal product action.

## Priorities

| Priority | Deliverable | Pass condition |
|---|---|---|
| P0 · M1 | Brief formatter | Include permitted fields only. No private flags, stale amounts or fabricated evidence. |
| P0 · M2 | Checklist and question message | Format current eligible approvals and reviewed selections only. Never rerank questions. |
| P0 · M5 | Independent static delivery, release identity and recovery route | Open signed out with API blocked. Record deployed version, dependencies, public routes and last verified release. No silent upload or frontend secret. |
| P1 · M3 | Local save and reopen | Implement the file rules in 02. Round-trip both snapshots, reject tampering and old permissions. Give Khushi a candidate or an error without mutating state. |
| P1 conditional · M4 | GET /healthz and POST /review | Text-free readiness invokes no model. Reject bad shapes, excessive size, unknown IDs, invalid declarations and unsupported tools. |
| P1 conditional · M6 | One approved masked request and monitored recovery | Keep AI off if blocked, ineligible or unfunded. Test failures and record live behaviour separately. Never turn a mock into a success claim. |

## Live AI go/no-go

Target the initial decision by 29 December at 10 pm. Leave AI off until every necessary check is supported by evidence. Review the [Gemini terms](https://ai.google.dev/gemini-api/terms), [supported regions](https://ai.google.dev/gemini-api/docs/available-regions), [model capabilities](https://ai.google.dev/gemini-api/docs/models/gemini-3.5-flash-lite) and [storage behaviour](https://ai.google.dev/gemini-api/docs/interactions) before enabling the service.

- Establish whether the intended professional audience, age restrictions and supported regions fit a public hackathon demonstration. A checkbox cannot resolve a service likely to attract minors. If uncertain, keep the public model path disabled.
- Verify actual account access, an approved paid project, available funds and an agreed cost limit. Do not assume event sponsor credits cover Gemini. Check the January billing changeover. No purchase or account change without permission.
- Define input and output limits, rate limits per IP and project, bounded waits and an operational off switch. Record real configured values later. A client-side attempt counter is insufficient to control spend.
- Keep bodies, client text and sensitive fields out of server logs, error reports and analytics. Confirm logging and sharing settings. Request store=false on the proposed Interactions route. Report applicable provider safety retention accurately.
- Require an approved masked preview and eligibility declarations. Forward only approved clauses, opaque clause references and tool instructions. Reject unsupported tools, altered quotes, ambiguous matches and irrelevant IDs. The browser alone can check the unmasked original and current local revision.
- Test an authorised fictional excerpt before considering any permitted live use. The scored trial permits one approved call per message with no retry or refinement. Outside it, a retry needs fresh permission and counts toward the two-attempt ceiling per message. Never retry automatically after reconnecting.

## Recovery is three separate problems

| Failure | Action and expected evidence |
|---|---|
| Backend outage or cold start | Open a new signed-out session with API blocked. Check all three outputs and manual changes. If the API returns, no old permission or result is automatically applied |
| Broken deployment | Identify the failing release and previous verified release. When authorised, isolate the failing feature or restore a known good deployment. Run the same reproduction again and record actual version |
| Tab closure or bad import | Work with Khushi on AT21–22. The API stores no draft. Only validated local JSON can provide the proposed restoration. Without it, disclose that unsaved work can be lost |

**Monitoring decision.** Only if an API ships and monitoring is separately approved, use a ten-minute external GET /healthz check for diagnosis and alerts. No credentials, user text or Gemini calls. [Render's free-service documentation](https://render.com/docs/free) describes a 15-minute inactivity threshold. Missing one check leaves a 20-minute gap. A monitor cannot guarantee uptime. The proposal's 90-second startup allowance and 15-second model wait are planned limits to assess, not measurements. Keep local controls available throughout.

## Checkpoints and handoffs

- **First hour to 29 Dec, 5 pm.** Give Khushi the public output examples and agree on revision checks. Confirm Kalpak's question order survives formatting. Get static build settings. Verify a real link only after deployment is authorised.
- **29 Dec, 10 pm to 30 Dec, 10 am.** Deliver M1–2 for G2. Check actual pasted text with Khushi. Present account readiness or explicit AI-off reasons. Block the API and have Kalpak try AT13 steps 1–3 in a fresh session. Record partial coverage.
- **30 Dec, 2–6 pm.** Complete AT13 steps 1–7 with Kalpak. Separately pair on AT14–15. Show that changed masks, unknown IDs, wrong revisions, quota errors and delayed results leave the editor intact. Resolve AT21–22 with Khushi or explicitly defer save/reopen. If the API is late, remove its dependency from release.
- **30 Dec, 10 pm.** Give Kalpak actual release identity, access status, technical choices, failures and untested controls. Check that the repository contains no secrets, private fixtures or materials beyond the authorised files. Do not bundle the planning pack into the public web application. A private repository remains a judge-access blocker until the owner authorises a solution.
- **31 Dec if permitted.** Complete the assigned comparison slots before AT23. If a service is available, observe the missed-check sequence. Recheck AT13 and AT20 after final fixes on another device or network.

If Sachin is late, use the public evidence and acceptance records. If Khushi is late, compare formatter results with expected plain text and test local import errors. If Kalpak is late, use the public selected questions in 04. Keep private answers out. **Done** means three accurate outputs through the real editor, a tested failure path and a truthful release record, even if live model integration is deferred.

Use [Team agent prompt](Team%20agent%20prompt.md) for a local personal guide in your own checkout.
