# BriefReady research notes

**Can a freelancer revise one disputed line without losing other accepted work or promising something unsupported?** The [project example](PROJECT.md) illustrates the risk. These notes summarise the team's earlier research. We have no measured BriefReady results yet.

## Why focus on the moment before a quote?

| Earlier evidence | Decision it informed |
|---|---|
| [Gussek, Grabbe and Wiesche](https://doi.org/10.1007/s12525-023-00675-y) describe a forum contributor struggling to propose fixed-price milestones from sparse detail. Forum posts cannot establish how often this happens. | Ask about the missing decision that changes the estimate. “Quickly” supports urgency. An exact launch date still needs an answer. |
| [Wilkins et al., §4.2.1](https://pure.au.dk/ws/files/260150241/Knowledge_gaps_Wilkins.pdf#page=12) report scope expansion for 19 of 21 interviewed freelancers. All had worked for a particular multinational. That fraction describes this sample and says nothing about how many went unpaid. | Preserve the version marked sent and show changes for human review. A request for extra work can be accepted, declined or deferred. |
| [A public web-design discussion](https://www.reddit.com/r/web_design/comments/i2w2bt/my_company_hired_an_agency_to_build_a_website_who/) describes disagreement over who sources images. It is one unverified account. | Ask “Which images will you provide, and which should I find?” Owning photos, supplying them and paying for licences are different decisions. |

The team's 15 simulated freelancer profiles generated hypotheses. The feedback log recorded **zero eligible direct responses** at planning time. Keep fictional examples, published interviews and any future tests with real people separate.

Our interface sketches drew on [Microsoft HAX](https://www.microsoft.com/en-us/haxtoolkit/library/) and [GOV.UK’s check answers pattern](https://design-system.service.gov.uk/patterns/check-answers/). Let the reviewer correct one field and return to the exact preview before copying. Test that journey with a keyboard and on a phone (AT16–17).

## Where existing tools overlap

The team compared ten published product descriptions. [Agensi's auditor](https://www.agensi.io/skills/client-request-to-verified-project-brief-auditor) describes quotations, exclusions and priority questions. [Granotic Brief](https://granotic.com/marketplace/client-brief) describes scope revisions and versioning. These descriptions establish overlap. We did not benchmark their clipboard behaviour. Avoid claiming that a familiar feature is unique or that an undocumented behaviour is absent.

The earlier CodeAstra review tried three fictional requests on each public demo. On the website case, [Oasis](https://briefready-five-jade.vercel.app) put the image question ninth, [SoloByte](https://briefready-beta.vercel.app) dropped the website from the checklist, and [ALT F4](https://briefready-mgo2.onrender.com/) assigned sourcing in a draft before the split was clear. These were observations of particular runs. The judged versions may differ. The review saw copy acknowledgements without checking the actual clipboard.

## How those observations change our tests

| Risk | Check in [04 Tests and demo](04%20Tests%20and%20demo.md) | Owners |
|---|---|---|
| One ambiguous clause hides the main job | Start with the accepted website in the walkthrough. Use the photo clauses in DEV-04 and DEV-05. Preserve the site and review each owner's work separately. | [Sachin](Sachin.md) and [Khushi](Khushi.md) |
| A correct screen still produces a wrong promise | AT08 and AT11–12. Change a quantity and immediately copy. Paste each output into a blank note. Check for unsupported amounts, missing work and private text. | [Sachin](Sachin.md) for AT08, [Mansi](Mansi.md) for AT11 and [Khushi](Khushi.md) for AT12 |
| A generic question list wastes a client's time | AT18 and AT24. Try a complete request and a conflicting reply. Zero questions can be correct. The three-question cap is a design choice to test. | [Kalpak](Kalpak.md) |
| Optional AI stalls review or reverses a correction | AT13–14. Block the API for a full walkthrough. Separately simulate a stale response after an edit. A readiness ping cannot prove editor availability. | [Mansi](Mansi.md) for AT13 with [Kalpak](Kalpak.md) testing, [Sachin](Sachin.md) for AT14 |

**Open question.** Can local rules reduce missed decisions compared with manual review without increasing false alarms or slowing correct revisions? Use the same private website pairs for both methods. Include live AI only if approved and available. Report unsupported commitments, privacy failures and incomplete attempts alongside time to a correct revision. Follow the [evaluation protocol](04%20Tests%20and%20demo.md) and the [current plan](01%20Updated%20Round%202%20plan.md). Earlier mixed-domain examples are practice material only.
