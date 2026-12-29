import { expect, test } from "vitest"
import { createQuestionState, getQuestionChoices, reduceQuestionSelection } from "./questionSelection.ts"
import type { QuestionSelectionEvent, QuestionState } from "./questionSelection.ts"
import type { QuestionDecision, QuestionField } from "./rankQuestions.ts"

function decision(field: QuestionField, changes: Partial<QuestionDecision> = {}): QuestionDecision {
  return {
    decisionId: "D-" + field, decisionRevision: 1,
    affectedFindings: [{ findingId: "F-" + field, findingRevision: 1 }],
    field, subject: "website", release: "unknown", status: "open",
    conflict: false, threatenedCommitment: false, newInReply: false, possibleFeeChange: false,
    ...changes,
  }
}

function request() {
  return [decision("style"), decision("images"), decision("budget"), decision("launch"), decision("purpose")]
}

// Reviewed decision inputs from the public walkthrough. The panel never parses the reply.
function publicReply() {
  return [
    ...request().filter(d => d.field !== "images"),
    decision("imageSupply", { subject: "product shots", status: "answered" }),
    decision("licences", { subject: "banner images" }),
    decision("orderScope", { newInReply: true, possibleFeeChange: true, sourceOrder: 7 }),
    decision("accessTiming", { newInReply: true, conflict: true, sourceOrder: 7 }),
  ]
}

function option(state: QuestionState, field: QuestionField) {
  const { selected, remaining } = getQuestionChoices(state)
  const question = [...selected, ...remaining].find(q => q.field === field)
  if (!question) throw new Error("Expected an open question for " + field)
  return question
}

function selectedFields(state: QuestionState) {
  return getQuestionChoices(state).selected.map(q => q.field)
}

function edit(state: QuestionState, field: QuestionField, wording: string) {
  return reduceQuestionSelection(state, {
    type: "edit", draftRevision: state.draftRevision, questionId: option(state, field).questionId, wording,
  })
}

function swapImagesForBudget(state: QuestionState) {
  return reduceQuestionSelection(state, {
    type: "swap", draftRevision: state.draftRevision,
    outId: option(state, "images").questionId, inId: option(state, "budget").questionId,
  })
}

function refresh(state: QuestionState, decisions: readonly QuestionDecision[]) {
  return reduceQuestionSelection(state, { type: "decisionsChanged", draftRevision: state.draftRevision + 1, decisions })
}

test("Untouched selection follows the latest top three even after a wording edit", () => {
  const initial = createQuestionState(request(), 1)
  expect(selectedFields(initial)).toStrictEqual(["purpose", "launch", "images"])
  expect(getQuestionChoices(initial).remaining.map(q => q.field)).toStrictEqual(["budget", "style"])
  const edited = edit(initial, "purpose", "Who will use this site most?")
  const after = refresh(edited, publicReply())
  expect(after.mode).toBe("default")
  expect(selectedFields(after)).toStrictEqual(["accessTiming", "orderScope", "purpose"])
  expect(option(after, "purpose").wording).toBe("Who will use this site most?")
  expect(option(after, "purpose").needsReview).toBe(false)
})

test("Swapping images for budget survives an unrelated style edit and reordered inputs", () => {
  const initial = createQuestionState(request(), 1)
  const manual = swapImagesForBudget(initial)
  const reordered = request().reverse().map(d => d.field === "style" ? { ...d, decisionRevision: 2 } : d)
  const after = refresh(manual, reordered)
  expect(after.mode).toBe("manual")
  expect(after.selectedIds).toStrictEqual(manual.selectedIds)
  expect(selectedFields(after)).toStrictEqual(["purpose", "launch", "budget"])
  expect(getQuestionChoices(after).remaining.map(q => q.field)).toStrictEqual(["images", "style"])
  expect(selectedFields(initial)).toStrictEqual(["purpose", "launch", "images"])
})

test("Reset after the public reply restores access timing, order scope and purpose and clears every edit", () => {
  const manual = swapImagesForBudget(createQuestionState(request(), 1))
  const edited = edit(edit(manual, "budget", "What can you spend?"), "style", "Which designs do you prefer?")
  const after = refresh(edited, publicReply())
  expect(selectedFields(after)).toStrictEqual(["purpose", "launch", "budget"])
  const [conflict] = getQuestionChoices(after).remaining
  expect(conflict!.field).toBe("accessTiming")
  expect(conflict!.selected).toBe(false)
  expect(conflict!.priorityGroup).toBe("conflict")

  const reset = reduceQuestionSelection(after, { type: "reset", draftRevision: after.draftRevision })
  expect(reset.mode).toBe("default")
  expect(selectedFields(reset)).toStrictEqual(["accessTiming", "orderScope", "purpose"])
  expect(reset.edits).toStrictEqual({})
  expect(option(reset, "budget").edited).toBe(false)
  expect(option(reset, "style").wording).toBe(option(manual, "style").wording)
})

test("Selecting a fourth question returns the identical state in default and manual mode", () => {
  const untouched = createQuestionState(request(), 1)
  const manual = edit(swapImagesForBudget(untouched), "style", "What style do you prefer?")
  for (const state of [untouched, manual]) {
    expect(reduceQuestionSelection(state, {
      type: "select", draftRevision: 1, questionId: option(state, "style").questionId,
    })).toBe(state)
  }
})

test("Swap replaces its named slot, remove preserves open wording, and select appends in user order", () => {
  const initial = edit(createQuestionState(request(), 1), "launch", "What should be in the first release?")
  const launch = option(initial, "launch")
  const swapped = reduceQuestionSelection(initial, {
    type: "swap", draftRevision: 1, outId: option(initial, "purpose").questionId, inId: option(initial, "style").questionId,
  })
  expect(selectedFields(swapped)).toStrictEqual(["style", "launch", "images"])
  const removed = reduceQuestionSelection(swapped, { type: "remove", draftRevision: 1, questionId: launch.questionId })
  expect(selectedFields(removed)).toStrictEqual(["style", "images"])
  expect(option(removed, "launch").wording).toBe(launch.wording)
  const added = reduceQuestionSelection(removed, {
    type: "select", draftRevision: 1, questionId: option(removed, "budget").questionId,
  })
  expect(selectedFields(added)).toStrictEqual(["style", "images", "budget"])
})

test("A resolved manual choice leaves an empty slot, and reopening it does not revive its edit or selection", () => {
  const manual = edit(swapImagesForBudget(createQuestionState(request(), 1)), "launch", "Which pages go first?")
  const launchId = option(manual, "launch").questionId
  const updated = request().map((d): QuestionDecision => d.field === "launch" ? { ...d, status: "answered" } : d)
  const conflict = decision("accessTiming", { conflict: true, newInReply: true })
  const after = refresh(manual, [...updated, conflict])
  expect(selectedFields(after)).toStrictEqual(["purpose", "budget"])
  expect(after.edits[launchId]).toBe(undefined)
  expect(!after.rankedQuestions.some(q => q.questionId === launchId)).toBeTruthy()
  expect(getQuestionChoices(after).remaining[0]!.questionId).toBe(option(after, "accessTiming").questionId)
  expect(option(after, "accessTiming").selected).toBe(false)

  const reopened = refresh(after, [...request(), conflict])
  expect(reopened.selectedIds).toStrictEqual(after.selectedIds)
  expect(option(reopened, "launch").selected).toBe(false)
  expect(option(reopened, "launch").edited).toBe(false)
})

test("A complete draft has no options, and a deliberate zero selection survives new open decisions", () => {
  const answered = request().map((d): QuestionDecision => ({ ...d, status: "answered" }))
  expect(getQuestionChoices(createQuestionState(answered, 1))).toStrictEqual({ selected: [], remaining: [] })
  let state = createQuestionState(request(), 1)
  for (const questionId of state.selectedIds) {
    state = reduceQuestionSelection(state, { type: "remove", draftRevision: 1, questionId })
  }
  expect(state.mode).toBe("manual")
  expect(state.selectedIds).toStrictEqual([])
  const after = refresh(refresh(state, answered), publicReply())
  expect(getQuestionChoices(after).selected).toStrictEqual([])
  expect(getQuestionChoices(after).remaining.length).toBe(after.rankedQuestions.length)
  expect(option(after, "accessTiming").selected).toBe(false)
})

test("Manually restoring the original three IDs does not re-enable default selection", () => {
  const initial = createQuestionState(request(), 1)
  const imagesId = option(initial, "images").questionId
  const removed = reduceQuestionSelection(initial, { type: "remove", draftRevision: 1, questionId: imagesId })
  const restored = reduceQuestionSelection(removed, { type: "select", draftRevision: 1, questionId: imagesId })
  expect(restored.selectedIds).toStrictEqual(initial.selectedIds)
  expect(restored.mode).toBe("manual")
  expect(selectedFields(refresh(restored, publicReply()))).toStrictEqual(["purpose", "launch"])
})

test("All five stale user events and an older decision snapshot return the current state unchanged", () => {
  const initial = edit(createQuestionState(request(), 7), "purpose", "Who is the audience?")
  const images = option(initial, "images").questionId
  const purpose = option(initial, "purpose").questionId
  const current = refresh(reduceQuestionSelection(initial, { type: "remove", draftRevision: 7, questionId: images }), request())
  const stale: QuestionSelectionEvent[] = [
    { type: "select", draftRevision: 7, questionId: images },
    { type: "remove", draftRevision: 7, questionId: purpose },
    { type: "swap", draftRevision: 7, outId: purpose, inId: images },
    { type: "edit", draftRevision: 7, questionId: purpose, wording: "Older wording" },
    { type: "reset", draftRevision: 7 },
  ]
  for (const event of stale) expect(reduceQuestionSelection(current, event)).toBe(current)
  expect(reduceQuestionSelection(current, { type: "decisionsChanged", draftRevision: 7, decisions: [] })).toBe(current)
})

test("A changed decision revision keeps the exact wording and its review revision until a current edit", () => {
  const wording = "Which photos will you supply?\nWhich should we source?"
  const edited = edit(createQuestionState(request(), 1), "images", wording)
  const changed = request().map(d => d.field === "images" ? { ...d, decisionRevision: 2 } : d)
  const after = refresh(edited, changed)
  const images = option(after, "images")
  expect(images.wording).toBe(wording)
  expect(images.needsReview).toBe(true)
  expect(images.reviewedRevision).toBe(1)
  expect(after.edits[images.questionId]!.reviewedDecisions[0]!.decisionRevision).toBe(1)
  expect(option(edited, "images").needsReview).toBe(false)
  const later = refresh(after, changed)
  expect(option(later, "images").needsReview).toBe(true)
  const reviewed = edit(later, "images", wording)
  expect(option(reviewed, "images").needsReview).toBe(false)
  expect(option(reviewed, "images").reviewedRevision).toBe(later.draftRevision)
  expect(reviewed.edits[images.questionId]!.reviewedDecisions[0]!.decisionRevision).toBe(2)
})

test("An independently changed finding revision in a merged question flags only its linked edit", () => {
  const licence = { findingId: "licence terms", findingRevision: 1 }
  const owner = { findingId: "image owner", findingRevision: 3 }
  const extra = decision("images", { decisionId: "additional-image-issue", affectedFindings: [licence, owner] })
  const initial = createQuestionState([...request(), extra], 3)
  const edited = edit(edit(initial, "purpose", "Who are the users?"), "images", "Who handles licensing?")
  const reordered = refresh(edited, [{ ...extra, affectedFindings: [owner, licence] }, ...request().reverse()])
  expect(option(reordered, "images").needsReview).toBe(false)
  const changed = refresh(reordered, [...request(), { ...extra, affectedFindings: [owner, { ...licence, findingRevision: 2 }] }])
  expect(option(changed, "images").wording).toBe("Who handles licensing?")
  expect(option(changed, "images").needsReview).toBe(true)
  expect(option(changed, "purpose").needsReview).toBe(false)
})

test("An unselected edit stays flagged after linked evidence changes until it is reviewed or reset", () => {
  const initial = createQuestionState(request(), 1)
  const edited = edit(initial, "style", "")
  const extra = decision("style", { decisionId: "second-style-decision", affectedFindings: [] })
  const changed = refresh(edited, [...request(), extra])
  const after = refresh(changed, request())
  expect(option(after, "style").selected).toBe(false)
  expect(option(after, "style").wording).toBe("")
  expect(option(after, "style").needsReview).toBe(true)
  const reset = reduceQuestionSelection(after, { type: "reset", draftRevision: after.draftRevision })
  expect(option(reset, "style").needsReview).toBe(false)
  expect(option(reset, "style").wording).toBe(option(initial, "style").wording)
})

test("Unknown IDs, duplicate selections and invalid swaps are no-ops", () => {
  const initial = createQuestionState(request(), 1)
  const purpose = option(initial, "purpose").questionId
  const images = option(initial, "images").questionId
  const budget = option(initial, "budget").questionId
  const state = reduceQuestionSelection(initial, { type: "remove", draftRevision: 1, questionId: images })
  const invalid: QuestionSelectionEvent[] = [
    { type: "edit", draftRevision: 1, questionId: "absent", wording: "unlinked" },
    { type: "select", draftRevision: 1, questionId: "absent" },
    { type: "select", draftRevision: 1, questionId: purpose },
    { type: "remove", draftRevision: 1, questionId: images },
    { type: "swap", draftRevision: 1, outId: images, inId: budget },
    { type: "swap", draftRevision: 1, outId: purpose, inId: "absent" },
    { type: "swap", draftRevision: 1, outId: purpose, inId: option(state, "launch").questionId },
  ]
  for (const event of invalid) expect(reduceQuestionSelection(state, event)).toBe(state)
})

test("AT10 selection — an unrelated reply preserves deliberate choices and their wording", () => {
  const manual = edit(swapImagesForBudget(createQuestionState(request(), 1)), "budget", "What budget is available?")
  const after = refresh(manual, [...request(), decision("copy", { newInReply: true })])
  expect(after.selectedIds).toStrictEqual(manual.selectedIds)
  expect(option(after, "budget")).toStrictEqual(option(manual, "budget"))
  expect(option(after, "copy").selected).toBe(false)
})

test("AT10 selection — tentative later accounts remain open alongside an answered launch exclusion", () => {
  const launch = decision("featureScope", { subject: "accounts", release: "launch", status: "answered" })
  const records = [...request(), launch]
  const manual = swapImagesForBudget(createQuestionState(records, 1))
  const later = decision("featureScope", { decisionId: "later-accounts", subject: "accounts", release: "later", newInReply: true })
  const after = refresh(manual, [...records, later])
  expect(after.selectedIds).toStrictEqual(manual.selectedIds)
  const features = getQuestionChoices(after).remaining.filter(q => q.field === "featureScope")
  expect(features.map(q => [q.release, q.selected])).toStrictEqual([["later", false]])
})

test("AT10 selection — a bare OK with no resolved decisions keeps all three questions open", () => {
  const three = [decision("purpose"), decision("launch"), decision("images")]
  const initial = edit(createQuestionState(three, 1), "launch", "When should the site go live?")
  // DEV-08 supplies no specific answer. The next snapshot carries the same open decisions.
  const after = refresh(initial, [...three].reverse())
  expect(getQuestionChoices(after)).toStrictEqual(getQuestionChoices(initial))
  expect(after.selectedIds.length).toBe(3)
  expect(after.draftRevision).toBe(2)
})
