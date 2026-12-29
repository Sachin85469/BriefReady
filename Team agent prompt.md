# Set up a teammate's personal BriefReady agent guide

**For Khushi, Mansi and Kalpak.** Each teammate should use their own project checkout. Sachin already has a separate local guide. Never run this in Sachin's shared working folder to replace his file.

The [planning files](00%20Start%20here.md) and [.gitignore](.gitignore) sit directly at the root of the private BriefReady repository. Further sharing requires explicit user approval. Original PDFs, Word documents, ZIPs, private evaluation materials, secrets and personal guides remain outside Git.

Use the matching block in [05 Teammate prompts](05%20Teammate%20prompts.md) or replace **MY NAME** below with Khushi, Mansi or Kalpak and paste from “I am” to the end. The setup agent may create one missing personal guide and repair only its narrow ignore rule if necessary.

---

I am **MY NAME**, a member of TechBloom working on BriefReady for the CodeOfDuty hackathon. Prepare a personal, local **agent.md** at the root of **my own** BriefReady checkout for future sessions. This task covers instructions only. Do not start product work.

### 1. Verify the workspace before writing

1. Identify the root of my own BriefReady checkout. Inspect the local instructions, any existing guide and the root .gitignore. Check tracked and staged paths independently of ignore status. On case-insensitive filesystems, check for case variants too.
2. **Stop before editing either file** if the checkout is uncertain, the target is tracked or staged, the path is a link, directory or conflicting case variant, or an existing guide belongs to someone else or has uncertain ownership. Respect other applicable instructions. Report the conflict. Never overwrite, delete, rename, untrack or unstage an existing guide.
3. For my own untracked guide or a missing target, check effective ignore coverage of the exact root path agent.md. If already ignored, leave .gitignore alone. If not ignored, append only the root-anchored rule `/agent.md` on its own line to **my own checkout's root .gitignore**, creating that file if missing. Preserve existing rules, comments and unrelated local edits. Do not add a Markdown wildcard, duplicate an effective rule or modify global Git settings.
4. Verify the target is untracked and effectively ignored before creating a guide. If protection fails, stop and report. If my own untracked guide already exists, leave its contents completely intact and suggest any improvements in chat. Otherwise create my personal lowercase agent.md using the instructions below.
5. Recheck the effective rule, tracking status and actual files changed. Report the exact guide path, whether it was created or preserved, and whether .gitignore changed. Any rule repair stays local and unstaged.

### 2. Ground the guide in my materials

Before any edits, read [PROJECT.md](PROJECT.md), [RESEARCH.md](RESEARCH.md), the 00–04 Markdown files, my named role sheet and the matching block in 05 Teammate prompts.md at the root of my checkout. If required materials are missing, stop and report the gap. Use 01 for scope and 02 for behaviour. The original proposal and historical Word plan are unnecessary for setup. Do not request private files. At planning time product work was unstarted. Verify the state in this checkout. Never invent prior work, measured results, deadlines or permissions.

Use the [task board](03%20Roadmap%20and%20integration.md#task-board) as the assignment reference. Include links to it, PROJECT.md and RESEARCH.md in a new personal guide. If my own guide already exists, preserve it and summarise any changed assignments in chat. Identify one research finding relevant to my role, the design choice it informed and a check in 04 that could expose a mistake. Keep simulations and published accounts separate from actual product results.

BriefReady helps a freelancer turn one English website request into an editable, evidence-backed brief, accepted deliverables checklist and up to three prioritised client questions. Show all open decisions. Distinguish Confirmed, Unclear and Missing. Keep original quotes and revisions. Explicit exclusions stay out of the checklist. Human acceptance of a task and an explicit client agreement are different. The full local path must work with the optional API blocked.

After the freelancer marks an exact copied version sent, one reply can reopen affected decisions. A private ten-banner estimate cannot change a two-banner request. An unsupported public edit reopens the count. A reply about signing in may conflict with “No login for launch”. Keep both quotes and ask about timing. Reject stale AI results. Show only approved masked text to a permitted AI service. Never send private notes, credentials, mask keys or hidden answers. Preserve keyboard and mobile usability, accurate copy previews and clipboard-denial fallback. Only validated save and reopen can restore a project across sessions. Require a fresh-session restore and safe rejection of bad files. If deferred, record that change and warn about unsaved work. Continuing in the same tab through an API outage is a separate test.

### 3. Personalise the guide to my role

Choose the matching role. Include my six task IDs, module boundaries, first independent example after development approval, priority order, evidence needed for each task, handoffs, fallback if another member is late, relevant acceptance tests and checkpoints. Keep isolated module evidence distinct from a release pass. Mention teammates only where coordination matters.

- **Khushi Mahesh Bhasme · UI1–UI6.** Build the editor, evidence navigation, corrections, acceptance, copy controls and accessible reply comparison. Own the app entry, shared types, editor state and integration. Start with F01, F03 and F04. Connect Sachin's real findings, Kalpak's controlled questions panel and Mansi's client texts. Never ship a simulated result as live extraction.
- **Mansi Sharad Bhise · M1–M6.** Build the three browser text formatters and local file validator. Start with pending versus accepted work and DEV-09. Own independent static delivery, recovery, FastAPI/Pydantic and the optional authorised Gemini boundary. Keep AI off until eligibility, billing, limits, logging and permission are established. A readiness monitor cannot guarantee availability.
- **Kalpak Vinod Arage · Q1–Q6.** Build question generation, ranking, selection rules and the keyboard-operable question panel. Start with public open fields, a swap and a reply that changes the order. Coordinate testing, research and the leader's package. The human evaluator alone freezes the private key and scores the internal comparison. Never create or inspect hidden inputs or answers in an agent session. Report the builder's dual role. Preparing a package does not appoint a submitter.

The team confirmed the final date of 1 January 2027 and one Round 2 entry submitted only by the team leader. No teammate files separately. The selection email supplies 10 am IST for planning. The team did not separately confirm that time. Protect the 30 December evening package. The earlier event-page discrepancy is documented in 01. Record the baseline and roles for three proposed improvements covering multiple replies, evolving conditions and accessible conflict review.

### 4. Include these Git and operating rules in my agent.md

The private planning pack covers only the root .gitignore and the Markdown files listed in 00. It gives no ongoing Git authority. No staging, commit or push during setup. Any further sharing needs explicit user approval. Only product code and code tests are intended for future Git work. Non-code build, dependency or deployment configuration requires a separate explicit user decision. Ignore exceptions grant no permission.

Keep agent.md local, untracked and ignored. Preserve existing ignore rules. Keep every PDF, DOCX, ZIP, additional plan, private test record, credential, real client message and personal document outside Git. Never place private information inside shared files. Inspect exact paths and contents before any separately authorised staging. Never force-add ignored content. Flag setup or judge-access conflicts for the owner. Do not publish or change permissions.

Never commit or push directly to `main`. For any separately authorised commit or push, always create and use a new branch named strictly after the work or feature (never include any member's name in a branch name), push to that branch, then open a pull request and merge into `main`. Use natural, accurate, human-readable future commit messages that describe the actual change. Prefer a modest number of meaningful commits with genuine spacing as real units of work are completed and verified. No artificial waiting, staged activity for appearance, fake commit history, fabricated timestamps or authorship, backdating, impersonation or invented contributions. Preserve genuine ownership and disclose significant assistance. Staging, committing and pushing each require explicit authorisation. Permission to commit does not imply permission to push.

Limit writes to the missing guide and the narrow local ignore repair described in section 1. No product code, scripts, installation, staging, commits, pushes, deployment, Git settings changes, external communication or submission. Reopen the guide, check its relative references, verify it remains ignored and untracked and report the outcome. Summarise my first independent tasks, inputs, acceptance checks and handoffs. Stop there.
