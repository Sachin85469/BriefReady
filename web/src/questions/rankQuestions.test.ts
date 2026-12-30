import { expect, test } from "vitest"
import { questionBank } from "./questionBank.ts"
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

function hasUnpairedSurrogate(text: string): boolean {
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i)
    if (code >= 0xd800 && code <= 0xdbff) {
      if (i + 1 >= text.length || text.charCodeAt(i + 1) < 0xdc00 || text.charCodeAt(i + 1) > 0xdfff) {
        return true
      }
      i += 1
    } else if (code >= 0xdc00 && code <= 0xdfff) {
      return true
    }
  }
  return false
}

test("Normal questionIds stay byte-for-byte identical up to 1024 UTF-16 code units", () => {
  const exactSubject = "s".repeat(1024 - JSON.stringify(["copy", "", "unknown"]).length)
  const records = [
    decision("purpose"),
    decision("copy", { subject: "shop|mobile\"\\test", release: "later" }),
    decision("copy", { decisionId: "exact-1024", subject: exactSubject, release: "unknown" }),
  ]
  const questions = rankQuestions(records)
  for (const record of records) {
    const expectedId = JSON.stringify([record.field, record.subject, record.release])
    expect(questions.some(q => q.questionId === expectedId)).toBe(true)
  }
  const exactId = JSON.stringify(["copy", exactSubject, "unknown"])
  expect(exactId.length).toBe(1024)
  expect(questions.find(q => q.questionId === exactId)?.questionId).toBe(exactId)
})

test("Control, bidi, line-separator, BOM, and invisible characters are stripped from questionId", () => {
  const forbiddenChars = [
    "\u0000", "\u0007", "\t", "\n", "\r", "\u001b", "\u001f",
    "\u007f", "\u0080", "\u0085", "\u009f",
    "\u034f", "\u061c", "\u115f", "\u1160", "\u17b4", "\u17b5", "\u180e",
    "\u200b", "\u200e", "\u200f", "\u2028", "\u2029",
    "\u202a", "\u202b", "\u202c", "\u202d", "\u202e",
    "\u2060", "\u2061", "\u2062", "\u2063", "\u2064",
    "\u2066", "\u2067", "\u2068", "\u2069",
    "\u2800", "\u3164", "\ufeff",
  ]
  for (const ch of forbiddenChars) {
    const [question] = rankQuestions([
      decision("copy", {
        field: `co${ch}py` as QuestionField,
        subject: `ban${ch}ners`,
        release: `lau${ch}nch`,
      }),
    ])
    expect(question!.questionId, `U+${ch.charCodeAt(0).toString(16)}`).toBe(JSON.stringify(["copy", "banners", "launch"]))
    expect(question!.questionId).not.toContain(ch)
  }
  const [invisibleOnly] = rankQuestions([decision("copy", { subject: "\u200b\u202e\ufeff" })])
  expect(invisibleOnly!.questionId).toBe(JSON.stringify(["copy", "", "unknown"]))
})

test("Lone UTF-16 surrogates are stripped from questionId while valid surrogate pairs stay intact", () => {
  const cases = [
    { subject: "a\ud83db", expected: "ab" },
    { subject: "a\ude80b", expected: "ab" },
    { subject: "a\ude80\ud83db", expected: "ab" },
    { subject: "a\ud83d\ud83d\ude80b", expected: "a🚀b" },
    { subject: "a\ud83d\ude80\ude80b", expected: "a🚀b" },
    // Stripping ZWSP must not fuse two previously separated lone surrogates into a pair.
    { subject: "a\ud83d\u200b\ude80b", expected: "ab" },
  ]
  for (const { subject, expected } of cases) {
    const [question] = rankQuestions([decision("copy", { subject })])
    expect(question!.questionId).toBe(JSON.stringify(["copy", expected, "unknown"]))
    expect(hasUnpairedSurrogate(question!.questionId)).toBe(false)
  }
  const [dirtyField] = rankQuestions([
    decision("copy", { field: "co\ud83dpy" as QuestionField, release: "lau\ude80nch" }),
  ])
  expect(dirtyField!.questionId).toBe(JSON.stringify(["copy", "website", "launch"]))
  expect(hasUnpairedSurrogate(dirtyField!.questionId)).toBe(false)
})

test("ZWNJ (U+200C) and ZWJ (U+200D) remain intact in questionId for Devanagari and emoji sequences", () => {
  const devanagariZwnj = "राज\u200cधानी"
  const devanagariZwj = "र्\u200dय"
  const emojiZwj = "👨‍👩‍👧 👩‍💻"
  const [q1, q2, q3] = rankQuestions([
    decision("copy", { decisionId: "zwnj", subject: `\u200b${devanagariZwnj}\u202e`, sourceOrder: 1 }),
    decision("copy", { decisionId: "zwj-dev", subject: `${devanagariZwj}\ufeff`, sourceOrder: 2 }),
    decision("copy", { decisionId: "zwj-emoji", subject: `\u2060${emojiZwj}\u0000`, sourceOrder: 3 }),
  ])
  expect(q1!.questionId).toBe(JSON.stringify(["copy", devanagariZwnj, "unknown"]))
  expect(q2!.questionId).toBe(JSON.stringify(["copy", devanagariZwj, "unknown"]))
  expect(q3!.questionId).toBe(JSON.stringify(["copy", emojiZwj, "unknown"]))
  expect(q1!.questionId).toContain("\u200c")
  expect(q2!.questionId).toContain("\u200d")
  expect(q3!.questionId).toContain("\u200d")
})

test("Oversized subjects clamp questionId deterministically to <= 1024 without losing tail differences or splitting surrogate pairs", () => {
  const tailA = "x".repeat(1200) + "tail-ab"
  const tailB = "x".repeat(1200) + "tail-ba"
  const longer = "x".repeat(1200) + "tail-ab1"
  const firstRun = rankQuestions([
    decision("copy", { decisionId: "A", subject: tailA }),
    decision("copy", { decisionId: "B", subject: tailB }),
    decision("copy", { decisionId: "C", subject: longer }),
  ])
  const secondRun = rankQuestions([
    decision("copy", { decisionId: "C", subject: longer }),
    decision("copy", { decisionId: "A", subject: tailA }),
    decision("copy", { decisionId: "B", subject: tailB }),
  ])
  expect(firstRun.map(q => q.questionId)).toStrictEqual(secondRun.map(q => q.questionId))
  expect(new Set(firstRun.map(q => q.questionId)).size).toBe(3)
  for (const question of firstRun) {
    expect(question.questionId.length).toBeLessThanOrEqual(1024)
    expect(hasUnpairedSurrogate(question.questionId)).toBe(false)
    expect(question.questionId).toMatch(/#h:[0-9a-f]+:[0-9a-f]{16}$/)
  }

  // Place 🚀 (U+D83D U+DE80) across the exact prefix cut (serialized indices 1000..1001 for 3-hex-digit length 0x45a).
  const boundarySubject = "a".repeat(991) + "🚀" + "b".repeat(100)
  const rawBoundary = JSON.stringify(["copy", boundarySubject, "unknown"])
  expect(rawBoundary.length).toBe(0x45a)
  expect(rawBoundary.charCodeAt(1000)).toBe(0xd83d)
  expect(rawBoundary.charCodeAt(1001)).toBe(0xde80)
  const [boundaryQuestion] = rankQuestions([decision("copy", { subject: boundarySubject })])
  expect(boundaryQuestion!.questionId.length).toBe(1023)
  expect(hasUnpairedSurrogate(boundaryQuestion!.questionId)).toBe(false)
  expect(boundaryQuestion!.questionId.startsWith('["copy","' + "a".repeat(991) + "#h:45a:")).toBe(true)

  // Identical oversized subjects after stripping invisible/bidi characters collapse into one question.
  const collapsed = rankQuestions([
    decision("copy", { decisionId: "clean", subject: tailA }),
    decision("copy", { decisionId: "dirty", subject: `\u200b${tailA}\u202e` }),
  ])
  expect(collapsed).toHaveLength(1)
  expect(collapsed[0]!.affectedDecisions.map(d => d.decisionId)).toStrictEqual(["clean", "dirty"])
})

test("Duplicate collapsing merges decisions whose subjects become identical after sanitization", () => {
  const questions = rankQuestions([
    decision("copy", { decisionId: "plain", subject: "banners", sourceOrder: 5, possibleFeeChange: true }),
    decision("copy", { decisionId: "zwsp", subject: "banners\u200b", sourceOrder: 2, newInReply: true }),
    decision("copy", { decisionId: "bidi", subject: "ban\u202eners\u0000" }),
    decision("copy", { decisionId: "lone", subject: "banners\ud83d", conflict: true }),
  ])
  expect(questions).toHaveLength(1)
  expect(questions[0]!.questionId).toBe(JSON.stringify(["copy", "banners", "unknown"]))
  expect(questions[0]!.priorityGroup).toBe("conflict")
  expect(questions[0]!.sourceOrder).toBe(2)
  expect(questions[0]!.affectedDecisions.map(d => d.decisionId)).toStrictEqual(["bidi", "lone", "plain", "zwsp"])
})

test("Dirty and clean bank fields collapse identically regardless of input order and preserve field tie-breaking", () => {
  const dirtyCopy = decision("copy", { decisionId: "dirty-copy", field: "copy\u200B" as QuestionField })
  const cleanCopy = decision("copy", { decisionId: "clean-copy", field: "copy" })
  const dirtyFirst = rankQuestions([dirtyCopy, cleanCopy])
  const cleanFirst = rankQuestions([cleanCopy, dirtyCopy])

  expect(dirtyFirst).toStrictEqual(cleanFirst)
  expect(dirtyFirst).toHaveLength(1)
  expect(dirtyFirst[0]).toMatchObject({
    questionId: JSON.stringify(["copy", "website", "unknown"]),
    field: "copy",
    subject: "website",
    release: "unknown",
    priorityGroup: "hostingAndCopy",
    wording: questionBank.copy.wording,
    quoteImpact: [...questionBank.copy.quoteImpact],
  })
  expect(dirtyFirst[0]!.affectedDecisions.map(d => d.decisionId)).toStrictEqual(["clean-copy", "dirty-copy"])

  const tied = rankQuestions([
    decision("copy", { decisionId: "copy-id", conflict: true, sourceOrder: 2 }),
    decision("hosting", { decisionId: "hosting-id", field: "hosting\u200B" as QuestionField, conflict: true, sourceOrder: 2 }),
  ])
  expect(tied.map(q => q.field)).toStrictEqual(["hosting", "copy"])

  const [unknownField] = rankQuestions([
    decision("copy", { decisionId: "custom", field: "custom\u200BField" as QuestionField }),
  ])
  expect(unknownField!.field).toBe("customField")
  expect(unknownField!.priorityGroup).toBe("other")
})

test("Sanitizing release removes invisible and bidi characters from the returned RankedQuestion", () => {
  const questions = rankQuestions([
    decision("copy", { decisionId: "r-launch", release: "launch\u200B", sourceOrder: 1 }),
    decision("copy", { decisionId: "r-later", release: "later\u202E", sourceOrder: 2 }),
    decision("copy", { decisionId: "r-unknown", release: "\uFEFFunknown", sourceOrder: 3 }),
  ])
  expect(questions.map(q => q.release)).toStrictEqual(["launch", "later", "unknown"])
  expect(questions.map(q => q.questionId)).toStrictEqual([
    JSON.stringify(["copy", "website", "launch"]),
    JSON.stringify(["copy", "website", "later"]),
    JSON.stringify(["copy", "website", "unknown"]),
  ])
})

test("Returned field, subject, and release strip forbidden chars and lone surrogates while keeping valid pairs, ZWJ, and ZWNJ", () => {
  const forbiddenChars = [
    "\u0000", "\u0007", "\t", "\n", "\r", "\u001b", "\u001f",
    "\u007f", "\u0080", "\u0085", "\u009f",
    "\u034f", "\u061c", "\u115f", "\u1160", "\u17b4", "\u17b5", "\u180e",
    "\u200b", "\u200e", "\u200f", "\u2028", "\u2029",
    "\u202a", "\u202b", "\u202c", "\u202d", "\u202e",
    "\u2060", "\u2061", "\u2062", "\u2063", "\u2064",
    "\u2066", "\u2067", "\u2068", "\u2069",
    "\u2800", "\u3164", "\ufeff",
  ]
  for (const ch of forbiddenChars) {
    const [question] = rankQuestions([
      decision("copy", {
        field: `co${ch}py` as QuestionField,
        subject: `ban${ch}ners`,
        release: `lau${ch}nch`,
      }),
    ])
    const label = `U+${ch.charCodeAt(0).toString(16)}`
    expect(question!.field, label).toBe("copy")
    expect(question!.subject, label).toBe("banners")
    expect(question!.release, label).toBe("launch")
    expect(question!.priorityGroup, label).toBe("hostingAndCopy")
    expect(question!.wording, label).toBe(questionBank.copy.wording)
  }

  const surrogateCases = [
    { raw: "a\ud83db", expected: "ab" },
    { raw: "a\ude80b", expected: "ab" },
    { raw: "a\ude80\ud83db", expected: "ab" },
    { raw: "a\ud83d\ud83d\ude80b", expected: "a🚀b" },
    { raw: "a\ud83d\ude80\ude80b", expected: "a🚀b" },
    { raw: "a\ud83d\u200b\ude80b", expected: "ab" },
    { raw: "\u200b\u202e\ufeff", expected: "" },
  ]
  for (const { raw, expected } of surrogateCases) {
    const [question] = rankQuestions([
      decision("copy", {
        field: `co\ud83d\u200b\ude80py` as QuestionField,
        subject: raw,
        release: `lau\ud83d\u200b\ude80nch`,
      }),
    ])
    expect(question!.field).toBe("copy")
    expect(question!.subject).toBe(expected)
    expect(question!.release).toBe("launch")
    expect(hasUnpairedSurrogate(question!.field)).toBe(false)
    expect(hasUnpairedSurrogate(question!.subject)).toBe(false)
    expect(hasUnpairedSurrogate(question!.release)).toBe(false)
  }

  const devanagariZwnj = "राज\u200cधानी"
  const devanagariZwj = "र्\u200dय"
  const emojiZwj = "👨‍👩‍👧 👩‍💻"
  const [q1, q2, q3] = rankQuestions([
    decision("copy", { decisionId: "zwnj", subject: `\u200b${devanagariZwnj}\u202e`, sourceOrder: 1 }),
    decision("copy", { decisionId: "zwj-dev", subject: `${devanagariZwj}\ufeff`, sourceOrder: 2 }),
    decision("copy", { decisionId: "zwj-emoji", subject: `\u2060${emojiZwj}\u0000`, sourceOrder: 3 }),
  ])
  expect(q1!.subject).toBe(devanagariZwnj)
  expect(q2!.subject).toBe(devanagariZwj)
  expect(q3!.subject).toBe(emojiZwj)
})

test("Normal ranked question fields remain byte-for-byte identical", () => {
  const input = decision("copy", {
    decisionId: "normal-copy",
    subject: "shop|mobile\"\\test 🚀",
    release: "later",
  })
  const [question] = rankQuestions([input])
  expect(question).toMatchObject({
    questionId: JSON.stringify(["copy", "shop|mobile\"\\test 🚀", "later"]),
    field: "copy",
    subject: "shop|mobile\"\\test 🚀",
    release: "later",
    priorityGroup: "hostingAndCopy",
    wording: questionBank.copy.wording,
    quoteImpact: [...questionBank.copy.quoteImpact],
  })
})

test("Frozen dirty input objects are neither mutated nor rejected and keep decisionId and findingId untouched", () => {
  const dirtyFinding = Object.freeze({ findingId: "find\u200B-1", findingRevision: 2 })
  const findings = Object.freeze([dirtyFinding])
  const dirtyDecision = Object.freeze(
    decision("copy", {
      decisionId: "dec\u200B-1",
      field: "copy\u200B" as QuestionField,
      subject: "ban\u202eners\ud83d",
      release: "launch\u200B",
      affectedFindings: findings,
    }),
  )
  const inputs = Object.freeze([dirtyDecision])
  const [question] = rankQuestions(inputs)

  expect(dirtyDecision.field).toBe("copy\u200B")
  expect(dirtyDecision.subject).toBe("ban\u202eners\ud83d")
  expect(dirtyDecision.release).toBe("launch\u200B")
  expect(dirtyDecision.decisionId).toBe("dec\u200B-1")
  expect(dirtyFinding.findingId).toBe("find\u200B-1")

  expect(question!.field).toBe("copy")
  expect(question!.subject).toBe("banners")
  expect(question!.release).toBe("launch")
  expect(question!.priorityGroup).toBe("hostingAndCopy")
  expect(question!.wording).toBe(questionBank.copy.wording)
  expect(question!.questionId).toBe(JSON.stringify(["copy", "banners", "launch"]))
  expect(question!.affectedDecisions).toStrictEqual([
    {
      decisionId: "dec\u200B-1",
      decisionRevision: 1,
      affectedFindings: [{ findingId: "find\u200B-1", findingRevision: 2 }],
    },
  ])
})

test("Standard launchScope and launchDate decisions merge into one joint launch question with both decision refs", () => {
  const scopeFinding = { findingId: "f-scope", findingRevision: 1 }
  const dateFinding = { findingId: "f-date", findingRevision: 2 }
  const scope = decision("launchScope", {
    decisionId: "d-scope",
    subject: "Launch scope",
    release: "launch",
    possibleFeeChange: true,
    affectedFindings: [scopeFinding],
  })
  const date = decision("launchDate", {
    decisionId: "d-date",
    subject: "Launch date",
    release: "launch",
    affectedFindings: [dateFinding],
  })

  const questions = rankQuestions([scope, date])
  expect(questions).toHaveLength(1)
  expect(questions[0]).toMatchObject({
    questionId: JSON.stringify(["launch", "Launch scope and date", "launch"]),
    field: "launch",
    subject: "Launch scope and date",
    release: "launch",
    priorityGroup: "launch",
    wording: questionBank.launch.wording,
    quoteImpact: ["price", "timing"],
    affectedDecisions: [
      { decisionId: "d-date", decisionRevision: 1, affectedFindings: [dateFinding] },
      { decisionId: "d-scope", decisionRevision: 1, affectedFindings: [scopeFinding] },
    ],
  })
  expect(rankQuestions([date, scope])).toStrictEqual(questions)
})

test("Excluded conflict, threatenedCommitment, and replyFee launch decisions matching the merged ID stay strictly separate", () => {
  const scope = decision("launchScope", { decisionId: "d-scope", subject: "Launch scope", release: "launch" })
  const date = decision("launchDate", { decisionId: "d-date", subject: "Launch date", release: "launch" })

  const excludedVariants: Array<{ label: string; override: Partial<QuestionDecision>; expectedPriority: string }> = [
    { label: "conflict", override: { conflict: true }, expectedPriority: "conflict" },
    { label: "threatenedCommitment", override: { threatenedCommitment: true }, expectedPriority: "conflict" },
    { label: "replyFee", override: { newInReply: true, possibleFeeChange: true }, expectedPriority: "replyFee" },
  ]

  for (const { label, override, expectedPriority } of excludedVariants) {
    const colliding = decision("launch", {
      decisionId: `d-${label}`,
      subject: "Launch scope and date",
      release: "launch",
      ...override,
    })

    const forward = rankQuestions([scope, date, colliding])
    const reversed = rankQuestions([colliding, date, scope])
    expect(forward, label).toStrictEqual(reversed)
    expect(forward, label).toHaveLength(3)

    const excludedGroup = forward.find(q => q.field === "launch")!
    expect(excludedGroup.priorityGroup, label).toBe(expectedPriority)
    expect(excludedGroup.affectedDecisions.map(d => d.decisionId), label).toStrictEqual([`d-${label}`])

    expect(forward.find(q => q.field === "launchScope")?.affectedDecisions.map(d => d.decisionId), label).toStrictEqual(["d-scope"])
    expect(forward.find(q => q.field === "launchDate")?.affectedDecisions.map(d => d.decisionId), label).toStrictEqual(["d-date"])
  }
})

test("Two distinct explicit launch subjects remain separate", () => {
  const blog = decision("launch", { decisionId: "d-blog", subject: "blog", release: "unknown" })
  const shop = decision("launch", { decisionId: "d-shop", subject: "shop", release: "unknown" })

  const questions = rankQuestions([blog, shop])
  expect(questions).toHaveLength(2)
  expect(questions.map(q => q.subject)).toStrictEqual(["blog", "shop"])
  expect(questions.map(q => q.questionId)).toStrictEqual([
    JSON.stringify(["launch", "blog", "unknown"]),
    JSON.stringify(["launch", "shop", "unknown"]),
  ])
})

test("launchDate with release later stays separate and never merges", () => {
  const scope = decision("launchScope", { decisionId: "d-scope", subject: "Launch scope", release: "launch" })
  const dateLater = decision("launchDate", { decisionId: "d-date-later", subject: "Launch date", release: "later" })

  const questions = rankQuestions([scope, dateLater])
  expect(questions).toHaveLength(2)
  expect(questions.map(q => [q.field, q.release])).toStrictEqual([
    ["launchScope", "launch"],
    ["launchDate", "later"],
  ])
})

test("Distinct custom subjects and mismatched releases do not merge, while matching custom subjects merge", () => {
  const mismatchedRelease = rankQuestions([
    decision("launchScope", { decisionId: "d-scope-launch", subject: "Launch scope", release: "launch" }),
    decision("launchDate", { decisionId: "d-date-unknown", subject: "Launch date", release: "unknown" }),
  ])
  expect(mismatchedRelease).toHaveLength(2)
  expect(mismatchedRelease.map(q => [q.field, q.release])).toStrictEqual([
    ["launchScope", "launch"],
    ["launchDate", "unknown"],
  ])

  const mismatchedSubjects = rankQuestions([
    decision("launchScope", { decisionId: "d-blog-scope", subject: "blog", release: "launch" }),
    decision("launchDate", { decisionId: "d-shop-date", subject: "shop", release: "launch" }),
  ])
  expect(mismatchedSubjects).toHaveLength(2)
  expect(mismatchedSubjects.map(q => [q.field, q.subject])).toStrictEqual([
    ["launchScope", "blog"],
    ["launchDate", "shop"],
  ])

  const matchedCustom = rankQuestions([
    decision("launchScope", { decisionId: "d-blog-scope", subject: "blog", release: "launch" }),
    decision("launchDate", { decisionId: "d-blog-date", subject: "blog", release: "launch" }),
  ])
  expect(matchedCustom).toHaveLength(1)
  expect(matchedCustom[0]).toMatchObject({
    field: "launch",
    subject: "blog",
    release: "launch",
    wording: questionBank.launch.wording,
  })
  expect(matchedCustom[0]!.affectedDecisions.map(d => d.decisionId)).toStrictEqual(["d-blog-date", "d-blog-scope"])
})

test("Exact-tuple conflict on launchScope stays grouped with its duplicate without absorbing launchDate", () => {
  const scopeOrdinary = decision("launchScope", { decisionId: "d-scope-ord", subject: "Launch scope", release: "launch" })
  const scopeConflict = decision("launchScope", { decisionId: "d-scope-conflict", subject: "Launch scope", release: "launch", conflict: true })
  const date = decision("launchDate", { decisionId: "d-date", subject: "Launch date", release: "launch" })

  const questions = rankQuestions([scopeOrdinary, date, scopeConflict])
  expect(questions).toHaveLength(2)
  expect(questions[0]).toMatchObject({
    field: "launchScope",
    priorityGroup: "conflict",
  })
  expect(questions[0]!.affectedDecisions.map(d => d.decisionId)).toStrictEqual(["d-scope-conflict", "d-scope-ord"])
  expect(questions[1]).toMatchObject({
    field: "launchDate",
    priorityGroup: "launch",
  })
  expect(questions[1]!.affectedDecisions.map(d => d.decisionId)).toStrictEqual(["d-date"])
})
