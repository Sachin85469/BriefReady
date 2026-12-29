import { expect, test } from "vitest"
import { analyzeRequest } from "../analysis/extractors"
import { compareReply } from "../analysis/replyCompare"
import { evaluateMaterialEdit } from "../analysis/scopeAndConflicts"
import type { QuestionsAdapter } from "../app/integration/adapters"
import { SAMPLE_SOURCE } from "../contracts/fixtures"
import type { Project, Question } from "../contracts/project"
import {
  getReviewedSelection, markReplyDecisions, questionsAdapter,
  reconcileProjectQuestionState, toProjectQuestions, toQuestionDecisions,
} from "./adapter"
import type { QuestionOpenDecision } from "./adapter"
import { questionBank } from "./questionBank"
import { reduceQuestionSelection } from "./questionSelection"

function open(field: string, changes: Partial<QuestionOpenDecision> = {}): QuestionOpenDecision {
  return {
    decisionId: "issue-" + field, field, subject: "website", release: "unknown",
    hasConflict: false, possibleFeeChange: false, sourceOrder: null,
    affectedFindingIds: [], affectedFindingRevisions: {}, ...changes,
  }
}

const request = ["style", "budget", "images", "launch", "purpose"].map(field => open(field))

function questionFor<Q extends Question>(questions: readonly Q[], decisionId: string): Q {
  const question = questions.find(q => q.affectedDecisionIds.includes(decisionId))
  if (!question) throw new Error("Expected question for " + decisionId)
  return question
}

function selectedWording(questions: readonly Question[]) {
  return questions.filter(q => q.selected).map(q => q.wording)
}

test("the shared adapter returns all five open questions and selects purpose, launch and images in order", () => {
  const adapter: QuestionsAdapter = questionsAdapter
  const questions = adapter.reconcileQuestions({ openDecisions: request, existingQuestions: [], draftRevision: 1 })
  expect(adapter.available).toBe(true)
  expect(selectedWording(questions)).toEqual([
    questionBank.purpose.wording, questionBank.launch.wording, questionBank.images.wording,
  ])
  expect(questions.flatMap(q => q.affectedDecisionIds)).toEqual([
    "issue-purpose", "issue-launch", "issue-images", "issue-budget", "issue-style",
  ])
  expect(adapter.reconcileQuestions({ openDecisions: [], existingQuestions: questions, draftRevision: 2 })).toEqual([])
})

test("real analysis of the public request and reply selects sign-in timing, order-history scope and purpose", () => {
  const { clauses, findings, openDecisions } = analyzeRequest(SAMPLE_SOURCE)
  const questions = questionsAdapter.reconcileQuestions({ openDecisions, existingQuestions: [], draftRevision: 1 })
  expect(selectedWording(questions)).toEqual([
    questionBank.purpose.wording, questionBank.launchDate.wording, questionBank.images.wording,
  ])
  const currentProject: Project = {
    projectId: "public-walkthrough", draftRevision: 1, activeRequest: SAMPLE_SOURCE, reply: null,
    clauses, findings, openDecisions, decisions: {}, questions, lastCopy: null, sentCopy: null,
  }
  const reply = compareReply({
    sentSnapshot: null, currentProject,
    reply: {
      sourceId: "client-reply", sourceRevision: 1, kind: "reply",
      originalText: "We’ll send the product shots. Please find two banner images. Customers should sign in to see their orders.",
    },
  })
  const after = questionsAdapter.reconcileQuestions({
    openDecisions: markReplyDecisions(openDecisions, reply.openDecisions), existingQuestions: [...questions].reverse(), draftRevision: 2,
  })
  expect(selectedWording(after)).toEqual([
    questionBank.accessTiming.wording, questionBank.orderScope.wording, questionBank.purpose.wording,
  ])
  expect(after.filter(q => q.selected).map(q => q.priorityGroup)).toEqual(["conflict", "replyFee", "purpose"])
  expect(new Set(after.flatMap(q => q.affectedDecisionIds))).toEqual(new Set(reply.openDecisions.map(d => d.decisionId)))
})

test("mapping preserves real links and source order and leaves unsupported facts unknown", () => {
  const input = open("launch date", {
    hasConflict: true, sourceOrder: 0, affectedFindingIds: ["date", "scope"],
    affectedFindingRevisions: { date: 2, scope: 7 },
  })
  expect(toQuestionDecisions([input])).toEqual([{
    decisionId: input.decisionId, field: "launchDate", subject: "website", release: "unknown",
    decisionRevision: null, status: "open", conflict: true, threatenedCommitment: null,
    newInReply: null, possibleFeeChange: false, sourceOrder: 0,
    affectedFindings: [{ findingId: "date", findingRevision: 2 }, { findingId: "scope", findingRevision: 7 }],
  }])
  const explicit = open("style", { threatenedCommitment: true, newInReply: false, decisionRevision: 4 })
  expect(toQuestionDecisions([explicit])[0]).toMatchObject({
    field: "style", decisionRevision: 4, threatenedCommitment: true, newInReply: false,
    conflict: false, affectedFindings: [],
  })
  expect(toQuestionDecisions([explicit])[0]).not.toHaveProperty("sourceOrder")
  expect(toQuestionDecisions([open("copy", { affectedFindingIds: ["unversioned"] })])[0]?.affectedFindings).toEqual([])
})

test("reply origin follows the actual reply delta and survives later replies without promoting ordinary fee choices", () => {
  const budget = open("budget", { possibleFeeChange: true })
  const copy = open("copy", { possibleFeeChange: true })
  const reply = markReplyDecisions([budget], [budget, copy])
  const later = markReplyDecisions(reply, [budget, copy, open("users", { newInReply: false })])
  expect(later.map(d => d.newInReply)).toEqual([null, true, false])
  const ranked = questionsAdapter.reconcileQuestions({ openDecisions: later, existingQuestions: [], draftRevision: 3 })
  expect(questionFor(ranked, budget.decisionId).priorityGroup).toBe("budget")
  expect(questionFor(ranked, copy.decisionId).priorityGroup).toBe("replyFee")
  expect(copy).not.toHaveProperty("newInReply")
})

test("known aliases merge with their canonical field and distinct unknown fields stay visible and editable", () => {
  const inputs = [
    open("order history"), open("orderScope"), open("Editorial queue"),
    open("editorial queue"), open("__proto__", { hasConflict: true }),
  ]
  const result = questionsAdapter.reconcileQuestions({ openDecisions: inputs, existingQuestions: [], draftRevision: 1 })
  expect(result).toHaveLength(4)
  expect(questionFor(result, "issue-order history").affectedDecisionIds).toEqual(["issue-order history", "issue-orderScope"])
  expect(questionFor(result, "issue-orderScope").wording).toBe(questionBank.orderScope.wording)
  expect(questionFor(result, "issue-__proto__").priorityGroup).toBe("conflict")
  const unknown = questionFor(result, "issue-Editorial queue")
  expect(unknown.priorityGroup).toBe("other")
  expect(unknown.wording).not.toContain("Editorial queue")
  expect(unknown.questionId).not.toBe(questionFor(result, "issue-editorial queue").questionId)
  const state = reconcileProjectQuestionState({ openDecisions: inputs, existingQuestions: result, draftRevision: 2 })
  const edit = reduceQuestionSelection(state, {
    type: "edit", questionId: unknown.questionId, draftRevision: 2, wording: "Who reviews submitted articles?",
  })
  expect(questionFor(toProjectQuestions(edit), "issue-Editorial queue").wording).toBe("Who reviews submitted articles?")
})

test("controlled manual slot order and wording survive unrelated changes; resolved choices leave vacancies", () => {
  const original = reconcileProjectQuestionState({ openDecisions: request, existingQuestions: [], draftRevision: 1 })
  const options = toProjectQuestions(original)
  const budget = questionFor(options, "issue-budget")
  const swapped = reduceQuestionSelection(original, {
    type: "swap", inId: budget.questionId, outId: questionFor(options, "issue-launch").questionId, draftRevision: 1,
  })
  const wording = "What budget have you set aside?"
  const edited = reduceQuestionSelection(swapped, { type: "edit", questionId: budget.questionId, wording, draftRevision: 1 })
  const unrelated = [...request].reverse().map(d => d.field === "style" ? { ...d, decisionRevision: 3 } : d)
  const after = questionsAdapter.reconcileQuestions({
    openDecisions: unrelated, existingQuestions: toProjectQuestions(edited).reverse(), draftRevision: 2,
  })
  expect(selectedWording(after)).toEqual([questionBank.purpose.wording, wording, questionBank.images.wording])
  expect(questionFor(after, "issue-budget").wordingEdit).toMatchObject({ needsReview: false, reviewedRevision: 1 })
  const changed = questionsAdapter.reconcileQuestions({
    openDecisions: [...unrelated.filter(d => d.field !== "images"), open("accessTiming", { hasConflict: true })],
    existingQuestions: after, draftRevision: 3,
  })
  expect(selectedWording(changed)).toEqual([questionBank.purpose.wording, wording])
  expect(questionFor(changed, "issue-accessTiming")).toMatchObject({ selected: false, priorityGroup: "conflict" })
})

test("an edit to a project record retains its wording and detects either a decision or a linked finding revision change", () => {
  const images = open("images", {
    decisionRevision: 3, affectedFindingIds: ["licence", "owner"], affectedFindingRevisions: { licence: 1, owner: 7 },
  })
  const initial = questionsAdapter.reconcileQuestions({ openDecisions: [images], existingQuestions: [], draftRevision: 5 })
  const wording = "Who clears the photo licences?"
  const edited = initial.map(q => ({ ...q, wording }))
  const unrelated = questionsAdapter.reconcileQuestions({
    openDecisions: [images, open("style")], existingQuestions: edited, draftRevision: 6,
  })
  expect(questionFor(unrelated, images.decisionId).wordingEdit).toMatchObject({ wording, needsReview: false, reviewedRevision: 5 })
  for (const changed of [
    { ...images, decisionRevision: 4 },
    { ...images, affectedFindingRevisions: { licence: 2, owner: 7 } },
  ]) {
    const after = questionsAdapter.reconcileQuestions({ openDecisions: [changed], existingQuestions: unrelated, draftRevision: 7 })
    expect(questionFor(after, images.decisionId)).toMatchObject({
      wording, reviewedRevision: 5, wordingEdit: { wording, reviewedRevision: 5, needsReview: true },
    })
  }
})

test("plain shared records preserve explicit choices and keep custom text for review when its evidence history is missing", () => {
  const initial = questionsAdapter.reconcileQuestions({ openDecisions: request, existingQuestions: [], draftRevision: 1 })
  const plain: Question[] = initial.map(q => ({
    questionId: q.questionId, affectedDecisionIds: q.affectedDecisionIds, release: q.release,
    priorityGroup: q.priorityGroup, selected: false, reviewedRevision: q.reviewedRevision,
    wording: q.affectedDecisionIds.includes("issue-images") ? "Can we use your photographs?" : q.wording,
  }))
  const next = questionsAdapter.reconcileQuestions({ openDecisions: request, existingQuestions: plain, draftRevision: 2 })
  expect(selectedWording(next)).toEqual([])
  expect(questionFor(next, "issue-images")).toMatchObject({
    wording: "Can we use your photographs?", wordingEdit: { needsReview: true },
  })
  const overSelected = plain.map(q => ({ ...q, selected: true }))
  expect(selectedWording(questionsAdapter.reconcileQuestions({
    openDecisions: request, existingQuestions: overSelected, draftRevision: 2,
  }))).toHaveLength(3)
})

test("a manual zero survives an empty analysis and a new conflict until reset", () => {
  let state = reconcileProjectQuestionState({ openDecisions: request, existingQuestions: [], draftRevision: 1 })
  for (const questionId of state.selectedIds) {
    state = reduceQuestionSelection(state, { type: "remove", questionId, draftRevision: 1 })
  }
  const empty = reconcileProjectQuestionState({ previousState: state, openDecisions: [], draftRevision: 2 })
  expect(toProjectQuestions(empty)).toEqual([])
  const openDecisions = markReplyDecisions([], [open("accessTiming", { hasConflict: true }), ...request])
  const after = reconcileProjectQuestionState({ previousState: empty, openDecisions, draftRevision: 3 })
  expect(getReviewedSelection(after, 3)).toEqual([])
  expect(toProjectQuestions(after)[0]).toMatchObject({ priorityGroup: "conflict", selected: false })
  expect(toProjectQuestions(after)).toHaveLength(openDecisions.length)
  const reset = reduceQuestionSelection(after, { type: "reset", draftRevision: 3 })
  expect(getReviewedSelection(reset, 3)?.map(q => q.wording)).toEqual([
    questionBank.accessTiming.wording, questionBank.purpose.wording, questionBank.launch.wording,
  ])
})

test("client output blocks a stale draft, blank wording or an unreviewed selected edit", () => {
  const initial = reconcileProjectQuestionState({ openDecisions: request, existingQuestions: [], draftRevision: 1 })
  const { questionId } = questionFor(toProjectQuestions(initial), "issue-images")
  expect(getReviewedSelection(initial, 2)).toBeNull()
  const blank = reduceQuestionSelection(initial, { type: "edit", questionId, wording: "  ", draftRevision: 1 })
  expect(getReviewedSelection(blank, 1)).toBeNull()
  const wording = "Who clears the licences?"
  const edited = reduceQuestionSelection(blank, { type: "edit", questionId, wording, draftRevision: 1 })
  const openDecisions = request.map(d => d.field === "images" ? { ...d, decisionRevision: 2 } : d)
  const updated = reconcileProjectQuestionState({ previousState: edited, openDecisions, draftRevision: 2 })
  expect(getReviewedSelection(updated, 2)).toBeNull()
  const removed = reduceQuestionSelection(updated, { type: "remove", questionId, draftRevision: 2 })
  expect(getReviewedSelection(removed, 2)?.map(q => q.wording)).toEqual([
    questionBank.purpose.wording, questionBank.launch.wording,
  ])
  const reviewed = reduceQuestionSelection(updated, { type: "edit", questionId, wording, draftRevision: 2 })
  const output = getReviewedSelection(reviewed, 2)
  expect(output?.map(q => q.wording)).toEqual([questionBank.purpose.wording, questionBank.launch.wording, wording])
  expect(output?.[2]).not.toHaveProperty("wordingEdit")
  expect(output?.[2]).not.toHaveProperty("reason")
})

test("actual source reanalysis preserves the image edit and requires review when evidence IDs are replaced", () => {
  const before = analyzeRequest(SAMPLE_SOURCE)
  const state = reconcileProjectQuestionState({
    openDecisions: before.openDecisions, existingQuestions: [], draftRevision: 1,
  })
  const images = state.rankedQuestions.find(q => q.field === "images")
  if (!images) throw new Error("Expected the public image question")
  const wording = "Which photos should we source?"
  const edited = reduceQuestionSelection(state, {
    type: "edit", questionId: images.questionId, wording, draftRevision: 1,
  })
  const revised = analyzeRequest({
    ...SAMPLE_SOURCE, sourceRevision: 2, originalText: SAMPLE_SOURCE.originalText.replace("modern", "clean"),
  })
  const after = reconcileProjectQuestionState({
    previousState: edited, openDecisions: revised.openDecisions, draftRevision: 2,
  })
  const current = toProjectQuestions(after).find(q => q.questionId === images.questionId)
  expect(current?.wording).toBe(wording)
  expect(current?.affectedDecisionIds).toEqual(revised.openDecisions.filter(d => d.field === "images").map(d => d.decisionId))
  expect(current?.wordingEdit?.needsReview).toBe(true)
  expect(getReviewedSelection(after, 2)).toBeNull()
})

test("AT08 an unsupported change from two banners to ten reopens the count without suggesting a quantity", () => {
  const { clauses, findings, openDecisions } = analyzeRequest(SAMPLE_SOURCE)
  const project: Project = {
    projectId: "banner-review", draftRevision: 1, activeRequest: SAMPLE_SOURCE, reply: null,
    clauses, findings, openDecisions, decisions: {}, questions: [], lastCopy: null, sentCopy: null,
  }
  const reply = {
    sourceId: "client-reply", kind: "reply" as const, sourceRevision: 1,
    originalText: "We'll supply product shots. Please find two banners.",
  }
  const diff = compareReply({ currentProject: project, sentSnapshot: null, reply })
  const banner = diff.findings.find(f => f.kind === "deliverable" && f.unit === "banners")
  if (!banner) throw new Error("Expected the public banner deliverable")
  const edit = evaluateMaterialEdit({
    project: {
      ...project, reply, draftRevision: 2, clauses: [...clauses, ...diff.clauses],
      findings: [...findings, ...diff.findings], openDecisions: diff.openDecisions,
      decisions: {
        [banner.findingId]: {
          findingId: banner.findingId, reviewedRevision: banner.findingRevision, acceptState: "Accepted",
          agreementState: "Unverified", conflictEvidence: [], dependencyIds: [],
        },
      },
    },
    findingId: banner.findingId, proposed: { value: "10 banners" },
  })
  const questions = questionsAdapter.reconcileQuestions({
    openDecisions: [...diff.openDecisions, ...edit.reopenedDecisions], existingQuestions: [], draftRevision: 3,
  })
  expect(questions[0]).toMatchObject({ priorityGroup: "conflict", selected: true, wording: questionBank.imageCount.wording })
  expect(questions[0]?.wording).not.toMatch(/two|ten|\d/i)
  expect(questions[0]?.affectedDecisions[0]?.affectedFindings).toContainEqual({
    findingId: banner.findingId, findingRevision: edit.updatedFinding.findingRevision,
  })
})
