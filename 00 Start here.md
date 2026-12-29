# TechBloom | BriefReady Round 2

**Current planning set · 29 December 2026 · IST · Product work unstarted**

The first release should let a freelancer paste an unfamiliar website request, inspect the client's words, correct the draft, choose the work they accept and copy a usable result. The judge should be able to do this alone with the optional API switched off.

These files capture the team's two design discussions for a one-time handoff through the private BriefReady repository. The owner handles Git changes. This pack grants no ongoing Git authority or permission to implement, install, deploy, publish or submit. All checkpoints and tests are targets until someone records real evidence.

## Choose your starting point

| Read | Use it for |
|---|---|
| [PROJECT.md](PROJECT.md) | Start here for the freelancer's problem, one worked decision, boundaries and open questions |
| [RESEARCH.md](RESEARCH.md) | Read next for the sources behind the choices, competitor overlap and risks to test |
| [01 Updated Round 2 plan](01%20Updated%20Round%202%20plan.md) | Current scope, scoring, changes from Round 1, trade-offs, cuts and submission requirements |
| [02 Architecture and contracts](02%20Architecture%20and%20contracts.md) | Shared meanings, source identity, state transitions, client output and API boundaries |
| [03 Roadmap and integration](03%20Roadmap%20and%20integration.md) | Parallel starts, dependencies, deadlines and integration failures |
| [04 Tests and demo](04%20Tests%20and%20demo.md) | Fictional public examples, acceptance tests, evaluation method and judge walkthrough. No holdout answers |
| [05 Teammate prompts](05%20Teammate%20prompts.md) | Three copy-ready setup prompts, one each for Khushi, Mansi and Kalpak |
| [Team agent prompt](Team%20agent%20prompt.md) | Shared instructions for preparing a personal ignored guide in each teammate's own checkout |

For local setup, open 05 and use the block with your name. The shared instructions in Team agent prompt.md apply to all three blocks. Check your own checkout before creating a personal guide. No product work starts during setup.

## Start independently after build approval

| Owner | First useful output | First integration partner |
|---|---|---|
| [Sachin](Sachin.md) | One finding with exact source positions, one exclusion and one missing decision | Khushi displays them without guessing their meaning |
| [Khushi](Khushi.md) | Editable review and three copy previews using the public example | Sachin replaces the example data with a real browser result |
| [Mansi](Mansi.md) | Static delivery path and simulated API success, refusal, timeout and late response | Khushi checks editing with the API blocked |
| [Kalpak](Kalpak.md) | Decision policy and a separate locked evaluation key | Sachin receives the policy only. Khushi receives screen labels |

Open your own file and the shared contracts. Use the **public** examples in 04 immediately. Never give the builders, their agents or the model the private evaluation key. Real extraction tuning follows the key freeze. If that slips, follow the fallback in 03.

## Which material governs?

1. **Only the team leader submits one Round 2 entry for TechBloom by 1 January 2027.** Other members do not submit separately. Use **10 am IST** from the selection email for planning. The team confirmed the date and filing rule, without separately confirming the time. Prepare an early package by **30 December, 10 pm IST**. See the [plan](01%20Updated%20Round%202%20plan.md) for the earlier event-page discrepancy.
2. The official problem statement defines the expected product and scoring. The submitted 14-page PDF records the team's promises. The original Round 2 Word plan is the historical baseline. These source documents stay on the owner's machine. The local files 01–04 contain the working decisions needed to start without the originals.
3. References such as “proposal p. 10” identify the local source, not a file expected in a clone. Use 01 for scope, 02 for behaviour, 03 for coordination and 04 for tests. If a decision needs the exact original wording, flag it for the owner. Treat older handoffs and mixed-domain cases as rehearsal material.

## One-time private handoff

The private handoff contains 13 Markdown files and [.gitignore](.gitignore) at the repository root. The Markdown files are this index, PROJECT.md, RESEARCH.md, 01–05, the four named role sheets and Team agent prompt.md. If any files are missing from the root, check the checkout before setup.

Personal `agent.md` files, original PDFs and DOCX files, ZIPs, older material, screenshots, exports, credentials, client messages, private cases, answers and scoring records stay outside Git. The development examples in 04 are fictional. Keep sensitive records out of any synced or shared folder.

After this handoff, only product code and code tests are intended for future Git work. Any further sharing, staging, commit or push needs explicit approval. Essential non-code build, dependency or deployment configuration needs a separate explicit user decision. An ignore exception grants no permission. See 01 for release and access decisions.
