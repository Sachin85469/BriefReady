import assert from "node:assert/strict"
import { createQuestionState, getQuestionChoices, reduceQuestionSelection } from "./questionSelection.ts"
import type { QuestionSelectionEvent, QuestionState } from "./questionSelection.ts"
import type { QuestionDecision, QuestionField } from "./rankQuestions.ts"

const runner = process.env.VITEST ? await import("vitest") : await import("node:test")
const test: (name: string, run: () => void) => void = runner.test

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
  assert.ok(question, "Expected an open question for " + field)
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
  assert.deepEqual(selectedFields(initial), ["purpose", "launch", "images"])
  assert.deepEqual(getQuestionChoices(initial).remaining.map(q => q.field), ["budget", "style"])
  const edited = edit(initial, "purpose", "Who will use this site most?")
  const after = refresh(edited, publicReply())
  assert.equal(after.mode, "default")
  assert.deepEqual(selectedFields(after), ["accessTiming", "orderScope", "purpose"])
  assert.equal(option(after, "purpose").wording, "Who will use this site most?")
  assert.equal(option(after, "purpose").needsReview, false)
})

test("Swapping images for budget survives an unrelated style edit and reordered inputs", () => {
  const initial = createQuestionState(request(), 1)
  const manual = swapImagesForBudget(initial)
  const reordered = request().reverse().map(d => d.field === "style" ? { ...d, decisionRevision: 2 } : d)
  const after = refresh(manual, reordered)
  assert.equal(after.mode, "manual")
  assert.deepEqual(after.selectedIds, manual.selectedIds)
  assert.deepEqual(selectedFields(after), ["purpose", "launch", "budget"])
  assert.deepEqual(getQuestionChoices(after).remaining.map(q => q.field), ["images", "style"])
  assert.deepEqual(selectedFields(initial), ["purpose", "launch", "images"])
})

test("Reset after the public reply restores access timing, order scope and purpose and clears every edit", () => {
  const manual = swapImagesForBudget(createQuestionState(request(), 1))
  const edited = edit(edit(manual, "budget", "What can you spend?"), "style", "Which designs do you prefer?")
  const after = refresh(edited, publicReply())
  assert.deepEqual(selectedFields(after), ["purpose", "launch", "budget"])
  const [conflict] = getQuestionChoices(after).remaining
  assert.equal(conflict!.field, "accessTiming")
  assert.equal(conflict!.selected, false)
  assert.equal(conflict!.priorityGroup, "conflict")

  const reset = reduceQuestionSelection(after, { type: "reset", draftRevision: after.draftRevision })
  assert.equal(reset.mode, "default")
  assert.deepEqual(selectedFields(reset), ["accessTiming", "orderScope", "purpose"])
  assert.deepEqual(reset.edits, {})
  assert.equal(option(reset, "budget").edited, false)
  assert.equal(option(reset, "style").wording, option(manual, "style").wording)
})

test("Selecting a fourth question returns the identical state in default and manual mode", () => {
  const untouched = createQuestionState(request(), 1)
  const manual = edit(swapImagesForBudget(untouched), "style", "What style do you prefer?")
  for (const state of [untouched, manual]) {
    assert.strictEqual(reduceQuestionSelection(state, {
      type: "select", draftRevision: 1, questionId: option(state, "style").questionId,
    }), state)
  }
})

test("Swap replaces its named slot, remove preserves open wording, and select appends in user order", () => {
  const initial = edit(createQuestionState(request(), 1), "launch", "What should be in the first release?")
  const launch = option(initial, "launch")
  const swapped = reduceQuestionSelection(initial, {
    type: "swap", draftRevision: 1, outId: option(initial, "purpose").questionId, inId: option(initial, "style").questionId,
  })
  assert.deepEqual(selectedFields(swapped), ["style", "launch", "images"])
  const removed = reduceQuestionSelection(swapped, { type: "remove", draftRevision: 1, questionId: launch.questionId })
  assert.deepEqual(selectedFields(removed), ["style", "images"])
  assert.equal(option(removed, "launch").wording, launch.wording)
  const added = reduceQuestionSelection(removed, {
    type: "select", draftRevision: 1, questionId: option(removed, "budget").questionId,
  })
  assert.deepEqual(selectedFields(added), ["style", "images", "budget"])
})

test("A resolved manual choice leaves an empty slot, and reopening it does not revive its edit or selection", () => {
  const manual = edit(swapImagesForBudget(createQuestionState(request(), 1)), "launch", "Which pages go first?")
  const launchId = option(manual, "launch").questionId
  const updated = request().map((d): QuestionDecision => d.field === "launch" ? { ...d, status: "answered" } : d)
  const conflict = decision("accessTiming", { conflict: true, newInReply: true })
  const after = refresh(manual, [...updated, conflict])
  assert.deepEqual(selectedFields(after), ["purpose", "budget"])
  assert.equal(after.edits[launchId], undefined)
  assert.ok(!after.rankedQuestions.some(q => q.questionId === launchId))
  assert.equal(getQuestionChoices(after).remaining[0]!.questionId, option(after, "accessTiming").questionId)
  assert.equal(option(after, "accessTiming").selected, false)

  const reopened = refresh(after, [...request(), conflict])
  assert.deepEqual(reopened.selectedIds, after.selectedIds)
  assert.equal(option(reopened, "launch").selected, false)
  assert.equal(option(reopened, "launch").edited, false)
})

test("A complete draft has no options, and a deliberate zero selection survives new open decisions", () => {
  const answered = request().map((d): QuestionDecision => ({ ...d, status: "answered" }))
  assert.deepEqual(getQuestionChoices(createQuestionState(answered, 1)), { selected: [], remaining: [] })
  let state = createQuestionState(request(), 1)
  for (const questionId of state.selectedIds) {
    state = reduceQuestionSelection(state, { type: "remove", draftRevision: 1, questionId })
  }
  assert.equal(state.mode, "manual")
  assert.deepEqual(state.selectedIds, [])
  const after = refresh(refresh(state, answered), publicReply())
  assert.deepEqual(getQuestionChoices(after).selected, [])
  assert.equal(getQuestionChoices(after).remaining.length, after.rankedQuestions.length)
  assert.equal(option(after, "accessTiming").selected, false)
})

test("Manually restoring the original three IDs does not re-enable default selection", () => {
  const initial = createQuestionState(request(), 1)
  const imagesId = option(initial, "images").questionId
  const removed = reduceQuestionSelection(initial, { type: "remove", draftRevision: 1, questionId: imagesId })
  const restored = reduceQuestionSelection(removed, { type: "select", draftRevision: 1, questionId: imagesId })
  assert.deepEqual(restored.selectedIds, initial.selectedIds)
  assert.equal(restored.mode, "manual")
  assert.deepEqual(selectedFields(refresh(restored, publicReply())), ["purpose", "launch"])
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
  for (const event of stale) assert.strictEqual(reduceQuestionSelection(current, event), current)
  assert.strictEqual(reduceQuestionSelection(current, { type: "decisionsChanged", draftRevision: 7, decisions: [] }), current)
})

test("A changed decision revision keeps the exact wording and its review revision until a current edit", () => {
  const wording = "Which photos will you supply?\nWhich should we source?"
  const edited = edit(createQuestionState(request(), 1), "images", wording)
  const changed = request().map(d => d.field === "images" ? { ...d, decisionRevision: 2 } : d)
  const after = refresh(edited, changed)
  const images = option(after, "images")
  assert.equal(images.wording, wording)
  assert.equal(images.needsReview, true)
  assert.equal(images.reviewedRevision, 1)
  assert.equal(after.edits[images.questionId]!.reviewedDecisions[0]!.decisionRevision, 1)
  assert.equal(option(edited, "images").needsReview, false)
  const later = refresh(after, changed)
  assert.equal(option(later, "images").needsReview, true)
  const reviewed = edit(later, "images", wording)
  assert.equal(option(reviewed, "images").needsReview, false)
  assert.equal(option(reviewed, "images").reviewedRevision, later.draftRevision)
  assert.equal(reviewed.edits[images.questionId]!.reviewedDecisions[0]!.decisionRevision, 2)
})

test("An independently changed finding revision in a merged question flags only its linked edit", () => {
  const licence = { findingId: "licence terms", findingRevision: 1 }
  const owner = { findingId: "image owner", findingRevision: 3 }
  const extra = decision("images", { decisionId: "additional-image-issue", affectedFindings: [licence, owner] })
  const initial = createQuestionState([...request(), extra], 3)
  const edited = edit(edit(initial, "purpose", "Who are the users?"), "images", "Who handles licensing?")
  const reordered = refresh(edited, [{ ...extra, affectedFindings: [owner, licence] }, ...request().reverse()])
  assert.equal(option(reordered, "images").needsReview, false)
  const changed = refresh(reordered, [...request(), { ...extra, affectedFindings: [owner, { ...licence, findingRevision: 2 }] }])
  assert.equal(option(changed, "images").wording, "Who handles licensing?")
  assert.equal(option(changed, "images").needsReview, true)
  assert.equal(option(changed, "purpose").needsReview, false)
})

test("An unselected edit stays flagged after linked evidence changes until it is reviewed or reset", () => {
  const initial = createQuestionState(request(), 1)
  const edited = edit(initial, "style", "")
  const extra = decision("style", { decisionId: "second-style-decision", affectedFindings: [] })
  const changed = refresh(edited, [...request(), extra])
  const after = refresh(changed, request())
  assert.equal(option(after, "style").selected, false)
  assert.equal(option(after, "style").wording, "")
  assert.equal(option(after, "style").needsReview, true)
  const reset = reduceQuestionSelection(after, { type: "reset", draftRevision: after.draftRevision })
  assert.equal(option(reset, "style").needsReview, false)
  assert.equal(option(reset, "style").wording, option(initial, "style").wording)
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
  for (const event of invalid) assert.strictEqual(reduceQuestionSelection(state, event), state)
})

test("AT10 selection — an unrelated reply preserves deliberate choices and their wording", () => {
  const manual = edit(swapImagesForBudget(createQuestionState(request(), 1)), "budget", "What budget is available?")
  const after = refresh(manual, [...request(), decision("copy", { newInReply: true })])
  assert.deepEqual(after.selectedIds, manual.selectedIds)
  assert.deepEqual(option(after, "budget"), option(manual, "budget"))
  assert.equal(option(after, "copy").selected, false)
})

test("AT10 selection — tentative later accounts remain open alongside an answered launch exclusion", () => {
  const launch = decision("featureScope", { subject: "accounts", release: "launch", status: "answered" })
  const records = [...request(), launch]
  const manual = swapImagesForBudget(createQuestionState(records, 1))
  const later = decision("featureScope", { decisionId: "later-accounts", subject: "accounts", release: "later", newInReply: true })
  const after = refresh(manual, [...records, later])
  assert.deepEqual(after.selectedIds, manual.selectedIds)
  const features = getQuestionChoices(after).remaining.filter(q => q.field === "featureScope")
  assert.deepEqual(features.map(q => [q.release, q.selected]), [["later", false]])
})

test("AT10 selection — a bare OK with no resolved decisions keeps all three questions open", () => {
  const three = [decision("purpose"), decision("launch"), decision("images")]
  const initial = edit(createQuestionState(three, 1), "launch", "When should the site go live?")
  // DEV-08 supplies no specific answer. The next snapshot carries the same open decisions.
  const after = refresh(initial, [...three].reverse())
  assert.deepEqual(getQuestionChoices(after), getQuestionChoices(initial))
  assert.equal(after.selectedIds.length, 3)
  assert.equal(after.draftRevision, 2)
})
