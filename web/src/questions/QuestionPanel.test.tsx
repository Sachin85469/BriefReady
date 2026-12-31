// @vitest-environment jsdom
import { afterEach, expect, test } from "vitest"
import { cleanup, render, screen, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { QuestionPanel } from "./QuestionPanel.tsx"
import type { QuestionPanelEvent } from "./QuestionPanel.tsx"
import { createQuestionState, reduceQuestionSelection } from "./questionSelection.ts"
import type { QuestionDecision, QuestionField } from "./rankQuestions.ts"

afterEach(cleanup)

function decision(field: QuestionField, findingIds: string[], changes: Partial<QuestionDecision> = {}): QuestionDecision {
  return {
    decisionId: "D-" + field, decisionRevision: 1, field, subject: "website", release: "unknown",
    affectedFindings: findingIds.map(findingId => ({ findingId, findingRevision: 1 })),
    status: "open", conflict: false, threatenedCommitment: false, newInReply: false, possibleFeeChange: false,
    ...changes,
  }
}

function request() {
  return [decision("style", ["F-style"]), decision("budget", ["F04"]), decision("images", ["F-images"]),
    decision("launch", ["F02"]), decision("purpose", ["F-purpose"])]
}

function reply(records: readonly QuestionDecision[]) {
  return [
    ...records.filter(d => d.field !== "images"),
    decision("imageSupply", ["F-shots"], { status: "answered", subject: "product shots" }),
    decision("licences", ["F05"], { subject: "banner images" }),
    decision("orderScope", ["F-orders"], { sourceOrder: 7, newInReply: true, possibleFeeChange: true }),
    decision("accessTiming", ["F03", "F-access"], { sourceOrder: 7, newInReply: true, conflict: true }),
  ]
}

// This owner applies events through Q3 and moves focus to an external finding.
// The component under test never owns these records or the selected IDs.
function mountOwner(initial: readonly QuestionDecision[]) {
  let decisions = initial
  let state = createQuestionState(decisions, 1)
  const events: QuestionPanelEvent[] = []
  const handle = (event: QuestionPanelEvent) => {
    events.push(event)
    if (event.type === "focusFinding") {
      screen.getByRole("group", { name: "Editor finding " + event.findingId + " rev " + event.findingRevision }).focus()
      return
    }
    const next = reduceQuestionSelection(state, event)
    if (next !== state) {
      state = next
      update(decisions)
    }
  }
  function content() {
    const targets = new Set(decisions.flatMap(d => d.affectedFindings.map(f => "Editor finding " + f.findingId + " rev " + f.findingRevision)))
    return <><QuestionPanel decisions={decisions} state={state} draftRevision={state.draftRevision} onEvent={handle} />
      {Array.from(targets, name => <div key={name} role="group" aria-label={name} tabIndex={-1} />)}
    </>
  }
  const view = render(content())
  function update(next: readonly QuestionDecision[]) {
    decisions = next
    state = reduceQuestionSelection(state, { type: "decisionsChanged", draftRevision: state.draftRevision + 1, decisions })
    view.rerender(content())
  }
  return { events, update, get state() { return state } }
}

async function tabTo(user: ReturnType<typeof userEvent.setup>, target: HTMLElement) {
  const maxTabs = document.querySelectorAll("button, textarea, [tabindex]").length + 2
  for (let i = 0; i < maxTabs && document.activeElement !== target; i++) await user.tab()
  expect(document.activeElement).toBe(target)
}

async function press(user: ReturnType<typeof userEvent.setup>, button: HTMLElement) {
  await tabTo(user, button)
  await user.keyboard("{Enter}")
}

const button = (name: string) => screen.getByRole("button", { name })
const wording = (title: string) => screen.getByRole<HTMLTextAreaElement>("textbox", { name: "Client wording for " + title })
const section = (name: string) => within(screen.getByRole("region", { name }))
const sectionTitles = (name: string) => section(name).queryAllByRole("heading", { level: 4 }).map(h => h.textContent)

test("AT18 panel — a complete request has zero questions and an empty pre-quote list", () => {
  const records = [...request(), decision("hostingAndCopy", []), decision("signOff", [])]
    .map((d): QuestionDecision => ({ ...d, status: d.field === "style" ? "irrelevant" : "answered" }))
  mountOwner(records)
  expect(screen.getByRole("status").textContent).toContain("0 of 3 selected")
  expect(screen.getByText("No open questions.")).toBeTruthy()
  const quote = within(screen.getByRole("complementary", { name: "Before you quote" }))
  expect(quote.getByText("No open items affecting price or timing.")).toBeTruthy()
  expect(screen.queryAllByRole("textbox")).toHaveLength(0)
  expect(screen.queryAllByRole("button")).toHaveLength(0)
})

test("AT24 panel — keyboard swap, unrelated edit, reply, evidence focus, wording review and reset", async () => {
  const user = userEvent.setup({ delay: null })
  const owner = mountOwner(request())
  expect(sectionTitles("Selected questions")).toEqual(["Purpose and users", "Launch", "Images"])
  const initialImages = owner.state.rankedQuestions.find(q => q.field === "images")!
  const initialBudget = owner.state.rankedQuestions.find(q => q.field === "budget")!
  await press(user, button("Swap in Budget"))
  await press(user, button("Replace Images with Budget"))
  expect(owner.events.at(-1)).toEqual({ type: "swap", outId: initialImages.questionId, inId: initialBudget.questionId, draftRevision: 1 })
  expect(document.activeElement).toBe(wording("Budget"))
  expect(sectionTitles("Selected questions")).toEqual(["Purpose and users", "Launch", "Budget"])
  expect(screen.getByRole("status").textContent).toContain("Manual selection")

  const custom = "What budget should guide this work?"
  await user.keyboard("{Control>}a{/Control}")
  await user.paste(custom)
  const unrelated = request().map(d => d.field === "style" ? { ...d, decisionRevision: 2 } : d)
  owner.update(unrelated.reverse())
  expect(wording("Budget").value).toBe(custom)
  expect(sectionTitles("Selected questions")).toEqual(["Purpose and users", "Launch", "Budget"])
  expect(screen.queryByText(/Wording needs review/)).toBeNull()

  const afterReply = reply(unrelated)
  owner.update(afterReply)
  expect(sectionTitles("Other open questions")).toEqual(["Access timing", "Order scope", "Image licences · banner images", "Style"])
  const risk = within(screen.getByRole("complementary", { name: "Before you quote" }))
  const access = section("Other open questions").getByRole("article", { name: "Access timing" })
  expect(within(access).getByText("Conflict", { exact: true })).toBeTruthy()
  expect(within(access).getByText(/linked terms conflict/)).toBeTruthy()
  const accessId = owner.state.rankedQuestions.find(q => q.field === "accessTiming")!.questionId
  const revision = owner.state.draftRevision
  await press(user, risk.getAllByRole("button", {name:/View finding \d+, for Access timing/}).find(b => b.dataset.findingId === "F03")!)
  expect(owner.events.at(-1)).toEqual({ type: "focusFinding", questionId: accessId, findingId: "F03", findingRevision: 1, draftRevision: revision })
  expect(document.activeElement).toBe(screen.getByRole("group", { name: "Editor finding F03 rev 1" }))
  await press(user, within(access).getAllByRole("button", {name:/View finding \d+, for Access timing/}).find(b => b.dataset.findingId === "F-access")!)
  expect(document.activeElement).toBe(screen.getByRole("group", { name: "Editor finding F-access rev 1" }))

  owner.update(afterReply.map(d => d.field === "budget" ? {
    ...d, affectedFindings: [{ findingId: "F04", findingRevision: 2 }], proposedValue: "₹999 by Friday", privateNote: "INTERNAL-82",
  } : d))
  expect(wording("Budget").value).toBe(custom)
  expect(screen.getByRole("status").textContent).toContain("1 question needs wording review")
  expect(screen.getByText(/Wording needs review/)).toBeTruthy()
  const reasons = owner.state.rankedQuestions.map(q => q.reason)
  const inputs = screen.getAllByRole<HTMLTextAreaElement>("textbox")
  expect(inputs).toHaveLength(owner.state.rankedQuestions.length)
  for (const input of inputs) {
    expect(input.value).not.toMatch(/INTERNAL-82|999|Friday/)
    for (const reason of reasons) expect(input.value).not.toContain(reason)
  }
  await press(user, button("Mark wording reviewed for Budget"))
  expect(owner.events.at(-1)).toMatchObject({ type: "edit", questionId: initialBudget.questionId, wording: custom })
  expect(screen.queryByText(/Wording needs review/)).toBeNull()
  expect(document.activeElement).toBe(wording("Budget"))
  await press(user, button("Reset selection and wording"))
  expect(sectionTitles("Selected questions")).toEqual(["Access timing", "Order scope", "Purpose and users"])
  expect(wording("Budget").value).toBe(initialBudget.wording)
  expect(screen.getByRole("status").textContent).toContain("Default selection")
}, 20000)

test("The warning above the selected list focuses each unselected conflict without changing selection", async () => {
  const user = userEvent.setup({ delay: null })
  const owner = mountOwner(request())
  await press(user, button("Swap in Budget"))
  await press(user, button("Replace Images with Budget"))
  const selectedIds = [...owner.state.selectedIds]
  const selected = section("Selected questions")
  expect(selected.queryByRole("alert")).toBeNull()

  const afterReply = [...reply(request()), decision("imageCount", [], { threatenedCommitment: true })]
  owner.update([...afterReply, decision("launchDate", [], { conflict: true, release: "later" })])
  const warning = selected.getByRole("alert")
  expect(warning.textContent).toContain("2 open conflicts")
  expect(warning.compareDocumentPosition(selected.getByRole("list")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  expect(selected.getAllByRole("button", { name: /^Go to / })).toHaveLength(2)
  const eventsBeforeFocus = owner.events.length
  for (const title of ["Access timing", "Launch date · later"]) {
    await press(user, selected.getByRole("button", { name: "Go to " + title }))
    expect(document.activeElement).toBe(wording(title))
  }
  expect(owner.events).toHaveLength(eventsBeforeFocus)
  expect(owner.state.selectedIds).toEqual(selectedIds)

  owner.update(afterReply)
  expect(selected.getByRole("alert").textContent).toContain("One open conflict")
  expect(selected.queryByRole("button", { name: "Go to Launch date · later" })).toBeNull()
  await press(user, button("Reset selection and wording"))
  expect(selected.getByRole("article", { name: "Access timing" })).toBeTruthy()
  expect(selected.queryByRole("alert")).toBeNull()
})

test("an empty selected question explains how to restore it without changing the selection", async () => {
  const user = userEvent.setup({ delay: null })
  const owner = mountOwner(request())
  const ids = owner.state.selectedIds
  const editor = wording("Images")
  await user.clear(editor)
  expect(editor.getAttribute("aria-invalid")).toBe("true")
  const warning = screen.getByText(/Enter client wording or remove this question/)
  expect(editor.getAttribute("aria-describedby")).toBe(warning.id)
  await user.paste("Who provides the photos?")
  expect(editor.hasAttribute("aria-invalid")).toBe(false)
  expect(warning.isConnected).toBe(false)
  expect(owner.state.selectedIds).toEqual(ids)
})

test("Keyboard removal focuses the open question, and keyboard selection focuses it in the chosen list", async () => {
  const user = userEvent.setup({ delay: null })
  const owner = mountOwner(request())
  const launchId = owner.state.rankedQuestions.find(q => q.field === "launch")!.questionId
  await press(user, button("Remove Launch"))
  expect(owner.events.at(-1)).toEqual({ type: "remove", questionId: launchId, draftRevision: 1 })
  expect(sectionTitles("Selected questions")).toEqual(["Purpose and users", "Images"])
  expect(document.activeElement).toBe(section("Other open questions").getByRole("textbox", { name: "Client wording for Launch" }))
  await press(user, button("Select Launch"))
  expect(owner.events.at(-1)).toEqual({ type: "select", questionId: launchId, draftRevision: 2 })
  expect(sectionTitles("Selected questions")).toEqual(["Purpose and users", "Images", "Launch"])
  expect(document.activeElement).toBe(section("Selected questions").getByRole("textbox", { name: "Client wording for Launch" }))
})

test("Events alone cannot change controlled wording or selection or move focus to an unaccepted swap", async () => {
  const user = userEvent.setup({ delay: null })
  const decisions = request()
  const state = createQuestionState(decisions, 9)
  const events: QuestionPanelEvent[] = []
  render(<QuestionPanel decisions={decisions} draftRevision={9} state={state} onEvent={e => events.push(e)} />)
  const original = wording("Purpose and users").value
  await tabTo(user, wording("Purpose and users"))
  await user.keyboard("{End}!")
  expect(events.at(-1)).toMatchObject({ type: "edit", draftRevision: 9, wording: original + "!" })
  expect(wording("Purpose and users").value).toBe(original)
  await press(user, button("Swap in Budget"))
  const replace = button("Replace Images with Budget")
  await press(user, replace)
  expect(events.at(-1)?.type).toBe("swap")
  expect(sectionTitles("Selected questions")).toEqual(["Purpose and users", "Launch", "Images"])
  expect(document.activeElement).toBe(replace)
})

test("A manual zero selection leaves all open questions and their reasons reachable", async () => {
  const user = userEvent.setup({ delay: null })
  const owner = mountOwner([decision("budget", []), decision("style", [])])
  await press(user, button("Remove Budget"))
  await press(user, button("Remove Style"))
  expect(screen.getByText("No questions selected.")).toBeTruthy()
  expect(sectionTitles("Other open questions")).toEqual(["Budget", "Style"])
  for (const q of owner.state.rankedQuestions) expect(section("Other open questions").getByText(q.reason, { exact: false })).toBeTruthy()
  expect(screen.getAllByRole("textbox")).toHaveLength(2)
  expect(section("Other open questions").getByRole("button", { name: "Select Budget" })).toBeTruthy()
  expect(screen.queryByText("No open questions.")).toBeNull()
})

test("Before you quote includes every priced or timed item, deduplicates versioned links and handles missing findings", () => {
  const count = decision("imageCount", ["banner-a", "banner-b"], {
    subject: "banners", release: "launch", threatenedCommitment: true,
  })
  const records = [
    count, { ...count, decisionId: "another-count", affectedFindings: [count.affectedFindings[0]!] },
    decision("budget", []), decision("launchDate", ["F02"]), decision("style", []),
  ]
  mountOwner(records)
  const quote = within(screen.getByRole("complementary", { name: "Before you quote" }))
  expect(quote.getAllByRole("listitem")).toHaveLength(3)
  expect(quote.getByText("Could change price and timing")).toBeTruthy()
  expect(quote.getByText("Could change timing")).toBeTruthy()
  expect(quote.getByText("Could change price")).toBeTruthy()
  expect(quote.getByText("No linked finding")).toBeTruthy()
  expect(quote.queryByText("Style")).toBeNull()
  expect(quote.getAllByRole("button").filter(el => el.dataset.findingId === "banner-a")).toHaveLength(1)
  expect(quote.getAllByRole("button").find(el => el.dataset.findingId === "banner-b")).toBeTruthy()
  expect(within(screen.getByRole("article", { name: "Image count · banners · launch" })).getByText("Commitment at risk")).toBeTruthy()
  expect(wording("Image count · banners · launch").value).toBe("How many images should we include?")
})

test("Stale draft props withhold actions and outdated finding revisions cannot emit focus events", () => {
  const decisions = [decision("budget", ["F04"])]
  const state = createQuestionState(decisions, 2)
  const events: QuestionPanelEvent[] = []
  const props = { decisions, state, onEvent: (event: QuestionPanelEvent) => { events.push(event) } }
  const view = render(<QuestionPanel {...props} draftRevision={3} />)
  expect(screen.getByRole("status").textContent).toMatch(/Updating questions/)
  expect(screen.queryAllByRole("button")).toHaveLength(0)
  view.rerender(<QuestionPanel {...props} draftRevision={2}
    decisions={[decision("budget", [], { affectedFindings: [{ findingId: "F04", findingRevision: 2 }] })]} />)
  expect(document.querySelector('[data-finding-id="F04"]')).toBeNull()
  expect(events).toHaveLength(0)
})
