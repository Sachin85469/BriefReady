import { expect, test } from "vitest"
import { rankQuestions } from "./rankQuestions.ts"
import type { QuestionDecision, QuestionField } from "./rankQuestions.ts"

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
  expect(questions.map(q => q.field)).toStrictEqual(["purpose", "launch", "images", "budget", "style"])
  expect(questions.slice(0, 3).map(q => q.wording)).toStrictEqual([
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
  expect(questions.slice(0, 3).map(q => q.field)).toStrictEqual(["accessTiming", "orderScope", "purpose"])
  expect(questions[0]!.wording).toBe("Does sign-in belong in the launch version or a later release?")
  expect(questions[1]!.wording).toBe("Should the site link to an existing order service or include a new order-history page?")
  expect(questions[0]!.affectedDecisions[0]!.affectedFindings).toStrictEqual([a3, r4])
  expect(questions.some(q => q.field === "licences")).toBeTruthy()
  expect(questions.every(q => q.field !== "imageSupply")).toBeTruthy()
})

test("All seven ordinary groups follow bank order even when the sources occur in reverse", () => {
  const fields: QuestionField[] = ["style", "signOff", "hostingAndCopy", "budgetAndRevisions", "images", "launch", "purpose"]
  const questions = rankQuestions(fields.map((field, sourceOrder) => decision(field, { sourceOrder })))
  expect(questions.map(q => q.field)).toStrictEqual([...fields].reverse())
})

test("Threats and conflicts share first priority, followed only by fee-sensitive new reply choices", () => {
  const questions = rankQuestions([
    decision("featureScope", { newInReply: true, release: "later" }),
    decision("users", { possibleFeeChange: true }),
    decision("hosting", { possibleFeeChange: true, newInReply: true }),
    decision("style", { conflict: true, sourceOrder: 2 }),
    decision("revisions", { threatenedCommitment: true, sourceOrder: 1 }),
  ])
  expect(questions.map(q => [q.field, q.priorityGroup])).toStrictEqual([
    ["revisions", "conflict"], ["style", "conflict"], ["hosting", "replyFee"],
    ["users", "purpose"], ["featureScope", "launch"],
  ])
  expect(questions[0]!.reason).toMatch(/commitment/i)
  expect(questions[1]!.reason).toMatch(/conflict/i)
  expect(questions[2]!.reason).toMatch(/fee/i)
  expect(questions[2]!.wording).toBe("Who will arrange hosting?")
  expect(questions[3]!.quoteImpact).toStrictEqual(["price"])
})

test("A reply marker and fee flag on different duplicate records do not manufacture a fee choice", () => {
  const questions = rankQuestions([
    decision("style", { decisionId: "original", possibleFeeChange: true }),
    decision("style", { decisionId: "reply", newInReply: true }),
    decision("style", { decisionId: "settled", conflict: true, status: "answered" }),
  ])
  expect(questions.length).toBe(1)
  expect(questions[0]!.priorityGroup).toBe("style")
  expect(questions[0]!.quoteImpact).toStrictEqual(["price"])
  expect(questions[0]!.affectedDecisions.map(d => d.decisionId)).toStrictEqual(["original", "reply"])
})

test("Exact tuple duplicates retain their open revision links, strongest priority and earliest known source", () => {
  const terms = { findingId: "licence terms", findingRevision: 3 }
  const owner = { findingId: "asset owner", findingRevision: 2 }
  const first = decision("licences", { decisionId: "A", decisionRevision: 3, sourceOrder: 9, affectedFindings: [terms] })
  const second = decision("licences", { decisionId: "B", sourceOrder: 4, affectedFindings: [owner] })
  const warning = decision("licences", { decisionId: "C", decisionRevision: 2, threatenedCommitment: true })
  const resolved = decision("licences", { decisionId: "D", status: "answered", sourceOrder: 0 })
  const questions = rankQuestions([warning, second, resolved, first])
  expect(questions.length).toBe(1)
  expect(questions[0]!.priorityGroup).toBe("conflict")
  expect(questions[0]!.sourceOrder).toBe(4)
  expect(questions[0]!.affectedDecisions).toStrictEqual([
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
  expect(questions.length).toBe(records.length)
  expect(new Set(questions.map(q => q.questionId)).size).toBe(records.length)
})

test("Repeated records for one decision revision retain each distinct finding revision once", () => {
  const prior = { findingId: "count", findingRevision: 1 }
  const current = { findingId: "count", findingRevision: 2 }
  const count = decision("imageCount", { affectedFindings: [current, prior] })
  const inputs = [count, { ...count, affectedFindings: [current] }]
  const questions = rankQuestions(inputs)
  expect(questions.length).toBe(1)
  expect(questions[0]!.affectedDecisions).toStrictEqual([
    { decisionId: count.decisionId, decisionRevision: count.decisionRevision, affectedFindings: [prior, current] },
  ])
  expect(rankQuestions([...inputs].reverse())).toStrictEqual(questions)
})

test("Tuple IDs survive input reordering, replacement IDs and revision changes without delimiter collisions", () => {
  const a = decision("copy", { subject: "shop|mobile", release: "later" })
  const b = decision("copy", { decisionId: "B", subject: "shop", release: "mobile|later" })
  const before = rankQuestions([a, b])
  const after = rankQuestions([
    { ...b, sourceOrder: 1 },
    { ...a, decisionId: "replacement", decisionRevision: 8, conflict: true },
  ])
  expect(new Set(before.map(q => q.questionId)).size).toBe(2)
  for (const question of before) {
    expect(after.find(q => q.subject === question.subject)!.questionId).toBe(question.questionId)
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
  expect(questions.map(q => [q.field, q.subject])).toStrictEqual([
    ["style", "website"], ["images", "a"], ["images", "z"], ["hosting", "website"],
    ["purpose", "website"], ["signOff", "website"],
  ])
  expect(rankQuestions([...records].reverse())).toStrictEqual(questions)
})

test("AT18 at the ranking boundary gives zero questions for complete or empty decision sets", () => {
  const specified: QuestionField[] = ["purpose", "launch", "images", "budgetAndRevisions", "hostingAndCopy", "signOff"]
  const complete = [
    ...specified.map(field => decision(field, { status: "answered" })),
    decision("style", { status: "irrelevant", newInReply: true, possibleFeeChange: true }),
  ]
  expect(rankQuestions(complete)).toStrictEqual([])
  expect(rankQuestions([])).toStrictEqual([])
})

test("A partially resolved topic asks only for the outstanding field", () => {
  const questions = rankQuestions([
    decision("budget", { status: "answered" }), decision("revisions"),
    decision("launchScope", { status: "answered" }), decision("launchDate"),
    decision("imageSupply", { status: "answered" }), decision("licences"),
  ])
  expect(questions.map(q => q.wording)).toStrictEqual([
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
  expect(questions[0]!.wording).toBe("How many images should we include?")
  for (const question of questions) {
    expect(question.reason.length > 0).toBeTruthy()
    expect(!question.wording.includes(question.reason)).toBeTruthy()
    expect(question.wording).not.toMatch(/PRIVATE-47|INTERNAL-82|\d|₹|\$|Friday|modern/i)
  }
  expect(questions.find(q => q.field === "launchDate")!.quoteImpact).toStrictEqual(["timing"])
  expect(questions.find(q => q.field === "style")!.quoteImpact).toStrictEqual([])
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
  expect(inputs.map(d => d.field)).toStrictEqual(["style", "launch"])
  expect(links).toStrictEqual([first, second])
  expect(questions[0]!.affectedDecisions[0]!.affectedFindings).toStrictEqual([second, first])
})
