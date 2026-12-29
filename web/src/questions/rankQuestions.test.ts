import assert from "node:assert/strict"
import { rankQuestions } from "./rankQuestions.ts"
import type { QuestionDecision, QuestionField } from "./rankQuestions.ts"

// Run the same cases with the project's Vitest runner or directly with Node 24.
const runner = process.env.VITEST ? await import("vitest") : await import("node:test")
const test: (name: string, run: () => void) => void = runner.test

function decision(field: QuestionField, changes: Partial<QuestionDecision> = {}): QuestionDecision {
  return {
    decisionId: "decision-" + field, decisionRevision: 1, affectedFindings: [],
    field, subject: "website", release: "unknown", status: "open",
    conflict: false, threatenedCommitment: false, newInReply: false, possibleFeeChange: false,
    ...changes,
  }
}

function initialDecisions() {
  return [decision("style"), decision("images"), decision("budget"), decision("launch"), decision("purpose")]
}

test("The public request ranks purpose, launch and images first and keeps all five gaps", () => {
  const questions = rankQuestions(initialDecisions())
  assert.deepEqual(questions.map(q => q.field), ["purpose", "launch", "images", "budget", "style"])
  assert.deepEqual(questions.slice(0, 3).map(q => q.wording), [
    "Who will use the site and what should they be able to do?",
    "Which pages and features need to go live, and on what date?",
    "Which photos will you send, which should we find and who covers licences?",
  ])
})

test("The reviewed public reply ranks access timing, order scope and purpose", () => {
  // Both decisions arise from A3. The access conflict also links back to R4.
  const a3 = { findingId: "access-in-reply", findingRevision: 1 }
  const r4 = { findingId: "launch-exclusion", findingRevision: 1 }
  const questions = rankQuestions([
    ...initialDecisions().filter(d => d.field !== "images"),
    decision("imageSupply", { subject: "product shots", status: "answered" }),
    decision("licences", { subject: "banner images" }),
    decision("orderScope", { sourceOrder: 7, newInReply: true, possibleFeeChange: true }),
    decision("accessTiming", { sourceOrder: 7, newInReply: true, conflict: true, affectedFindings: [r4, a3] }),
  ])
  assert.deepEqual(questions.slice(0, 3).map(q => q.field), ["accessTiming", "orderScope", "purpose"])
  assert.equal(questions[0]!.wording, "Does sign-in belong in the launch version or a later release?")
  assert.equal(questions[1]!.wording, "Should the site link to an existing order service or include a new order-history page?")
  assert.deepEqual(questions[0]!.affectedDecisions[0]!.affectedFindings, [a3, r4])
  assert.ok(questions.some(q => q.field === "licences"))
  assert.ok(questions.every(q => q.field !== "imageSupply"))
})

test("All seven ordinary groups follow bank order even when the sources occur in reverse", () => {
  const fields: QuestionField[] = ["style", "signOff", "hostingAndCopy", "budgetAndRevisions", "images", "launch", "purpose"]
  const questions = rankQuestions(fields.map((field, sourceOrder) => decision(field, { sourceOrder })))
  assert.deepEqual(questions.map(q => q.field), [...fields].reverse())
})

test("Threats and conflicts share first priority, followed only by fee-sensitive new reply choices", () => {
  const questions = rankQuestions([
    decision("featureScope", { newInReply: true, release: "later" }),
    decision("users", { possibleFeeChange: true }),
    decision("hosting", { possibleFeeChange: true, newInReply: true }),
    decision("style", { conflict: true, sourceOrder: 2 }),
    decision("revisions", { threatenedCommitment: true, sourceOrder: 1 }),
  ])
  assert.deepEqual(questions.map(q => [q.field, q.priorityGroup]), [
    ["revisions", "conflict"], ["style", "conflict"], ["hosting", "replyFee"],
    ["users", "purpose"], ["featureScope", "launch"],
  ])
  assert.match(questions[0]!.reason, /commitment/i)
  assert.match(questions[1]!.reason, /conflict/i)
  assert.match(questions[2]!.reason, /fee/i)
  assert.equal(questions[2]!.wording, "Who will arrange hosting?")
  assert.deepEqual(questions[3]!.quoteImpact, ["price"])
})

test("A reply marker and fee flag on different duplicate records do not manufacture a fee choice", () => {
  const questions = rankQuestions([
    decision("style", { decisionId: "original", possibleFeeChange: true }),
    decision("style", { decisionId: "reply", newInReply: true }),
    decision("style", { decisionId: "settled", conflict: true, status: "answered" }),
  ])
  assert.equal(questions.length, 1)
  assert.equal(questions[0]!.priorityGroup, "style")
  assert.deepEqual(questions[0]!.quoteImpact, ["price"])
  assert.deepEqual(questions[0]!.affectedDecisions.map(d => d.decisionId), ["original", "reply"])
})

test("Exact tuple duplicates retain their open revision links, strongest priority and earliest known source", () => {
  const terms = { findingId: "licence terms", findingRevision: 3 }
  const owner = { findingId: "asset owner", findingRevision: 2 }
  const first = decision("licences", { decisionId: "A", decisionRevision: 3, sourceOrder: 9, affectedFindings: [terms] })
  const second = decision("licences", { decisionId: "B", sourceOrder: 4, affectedFindings: [owner] })
  const warning = decision("licences", { decisionId: "C", decisionRevision: 2, threatenedCommitment: true })
  const resolved = decision("licences", { decisionId: "D", status: "answered", sourceOrder: 0 })
  const questions = rankQuestions([warning, second, resolved, first])
  assert.equal(questions.length, 1)
  assert.equal(questions[0]!.priorityGroup, "conflict")
  assert.equal(questions[0]!.sourceOrder, 4)
  assert.deepEqual(questions[0]!.affectedDecisions, [
    { decisionId: "A", decisionRevision: 3, affectedFindings: [terms] },
    { decisionId: "B", decisionRevision: 1, affectedFindings: [owner] },
    { decisionId: "C", decisionRevision: 2, affectedFindings: [] },
  ])
})

test("Different fields, subjects and releases remain separate even at the same source position", () => {
  const sameSource = { sourceOrder: 2, subject: "banners", release: "launch" }
  const records = [
    decision("imageCount", sameSource),
    decision("licences", sameSource),
    decision("imageCount", { ...sameSource, decisionId: "future", release: "later" }),
    decision("imageCount", { ...sameSource, decisionId: "other asset", subject: "product shots" }),
  ]
  const questions = rankQuestions(records)
  assert.equal(questions.length, records.length)
  assert.equal(new Set(questions.map(q => q.questionId)).size, records.length)
})

test("Repeated records for one decision revision retain each distinct finding revision once", () => {
  const prior = { findingId: "count", findingRevision: 1 }
  const current = { findingId: "count", findingRevision: 2 }
  const count = decision("imageCount", { affectedFindings: [current, prior] })
  const inputs = [count, { ...count, affectedFindings: [current] }]
  const questions = rankQuestions(inputs)
  assert.equal(questions.length, 1)
  assert.deepEqual(questions[0]!.affectedDecisions, [
    { decisionId: count.decisionId, decisionRevision: count.decisionRevision, affectedFindings: [prior, current] },
  ])
  assert.deepEqual(rankQuestions([...inputs].reverse()), questions)
})

test("Tuple IDs survive input reordering, replacement IDs and revision changes without delimiter collisions", () => {
  const a = decision("copy", { subject: "shop|mobile", release: "later" })
  const b = decision("copy", { decisionId: "B", subject: "shop", release: "mobile|later" })
  const before = rankQuestions([a, b])
  const after = rankQuestions([
    { ...b, sourceOrder: 1 },
    { ...a, decisionId: "replacement", decisionRevision: 8, conflict: true },
  ])
  assert.equal(new Set(before.map(q => q.questionId)).size, 2)
  for (const question of before) {
    assert.equal(after.find(q => q.subject === question.subject)!.questionId, question.questionId)
  }
})

test("Ties use known source order, then field order, then stable ID, including when positions are absent", () => {
  const records = [
    decision("signOff", { conflict: true }),
    decision("style", { conflict: true, sourceOrder: 0 }),
    decision("purpose", { conflict: true }),
    decision("hosting", { conflict: true, sourceOrder: 3 }),
    decision("images", { conflict: true, sourceOrder: 3, subject: "z" }),
    decision("images", { conflict: true, sourceOrder: 3, subject: "a", decisionId: "images-a" }),
  ]
  const questions = rankQuestions(records)
  assert.deepEqual(questions.map(q => [q.field, q.subject]), [
    ["style", "website"], ["images", "a"], ["images", "z"], ["hosting", "website"],
    ["purpose", "website"], ["signOff", "website"],
  ])
  assert.deepEqual(rankQuestions([...records].reverse()), questions)
})

test("AT18 at the ranking boundary gives zero questions for complete or empty decision sets", () => {
  const specified: QuestionField[] = ["purpose", "launch", "images", "budgetAndRevisions", "hostingAndCopy", "signOff"]
  const complete = [
    ...specified.map(field => decision(field, { status: "answered" })),
    decision("style", { status: "irrelevant", newInReply: true, possibleFeeChange: true }),
  ]
  assert.deepEqual(rankQuestions(complete), [])
  assert.deepEqual(rankQuestions([]), [])
})

test("A partially resolved topic asks only for the outstanding field", () => {
  const questions = rankQuestions([
    decision("budget", { status: "answered" }), decision("revisions"),
    decision("launchScope", { status: "answered" }), decision("launchDate"),
    decision("imageSupply", { status: "answered" }), decision("licences"),
  ])
  assert.deepEqual(questions.map(q => q.wording), [
    "On what date does the site need to go live?",
    "Who will arrange and pay for the image licences?",
    "How many rounds of changes should we include?",
  ])
})

test("Client wording contains no internal reason, proposed quantity, invented amount or date", () => {
  const count = {
    ...decision("imageCount", { subject: "banners", threatenedCommitment: true }),
    proposedValue: 10, privateNote: "PRIVATE-47", rankingNote: "INTERNAL-82",
  }
  const questions = rankQuestions([count, decision("budget"), decision("launchDate"), decision("style")])
  assert.equal(questions[0]!.wording, "How many images should we include?")
  for (const question of questions) {
    assert.ok(question.reason.length > 0)
    assert.ok(!question.wording.includes(question.reason))
    assert.doesNotMatch(question.wording, /PRIVATE-47|INTERNAL-82|\d|₹|\$|Friday|modern/i)
  }
  assert.deepEqual(questions.find(q => q.field === "launchDate")!.quoteImpact, ["timing"])
  assert.deepEqual(questions.find(q => q.field === "style")!.quoteImpact, [])
})

test("Ranking frozen records preserves input order and canonicalises the returned finding links", () => {
  const first = Object.freeze({ findingId: "z", findingRevision: 4 })
  const second = Object.freeze({ findingId: "a", findingRevision: 2 })
  const links = Object.freeze([first, second])
  const inputs = Object.freeze([
    Object.freeze(decision("style")),
    Object.freeze(decision("launch", { affectedFindings: links })),
  ])
  const questions = rankQuestions(inputs)
  assert.deepEqual(inputs.map(d => d.field), ["style", "launch"])
  assert.deepEqual(links, [first, second])
  assert.deepEqual(questions[0]!.affectedDecisions[0]!.affectedFindings, [second, first])
})
