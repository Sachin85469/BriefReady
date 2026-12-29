import { rankQuestions } from "./rankQuestions.ts"
import type { DecisionRef, QuestionDecision, RankedQuestion } from "./rankQuestions.ts"

const selectionLimit = 3

export interface WordingEdit {
  readonly wording: string
  readonly reviewedRevision: number
  readonly reviewedDecisions: readonly DecisionRef[]
  readonly needsReview: boolean
}

export interface QuestionState {
  readonly draftRevision: number
  readonly mode: "default" | "manual"
  readonly rankedQuestions: readonly RankedQuestion[]
  readonly selectedIds: readonly string[]
  readonly edits: Readonly<Partial<Record<string, WordingEdit>>>
}

export type QuestionSelectionEvent = { readonly draftRevision: number } & (
  | { readonly type: "edit"; readonly questionId: string; readonly wording: string }
  | { readonly type: "select" | "remove"; readonly questionId: string }
  | { readonly type: "swap"; readonly outId: string; readonly inId: string }
  | { readonly type: "reset" }
)

/** Khushi supplies this snapshot when the authoritative draft changes. */
export interface QuestionDecisionUpdate {
  readonly type: "decisionsChanged"
  readonly draftRevision: number
  readonly decisions: readonly QuestionDecision[]
}

export interface QuestionOption extends RankedQuestion {
  readonly selected: boolean
  readonly edited: boolean
  readonly needsReview: boolean
  readonly reviewedRevision: number | undefined
}

function defaultIds(ranked: readonly RankedQuestion[]): string[] {
  return ranked.slice(0, selectionLimit).map(question => question.questionId)
}

export function createQuestionState(decisions: readonly QuestionDecision[], draftRevision: number): QuestionState {
  const rankedQuestions = rankQuestions(decisions)
  return { draftRevision, mode: "default", rankedQuestions, selectedIds: defaultIds(rankedQuestions), edits: {} }
}

// Q2 already orders and deduplicates both levels by ID and revision. Compare
// just those links so a change in rank or in the wider draft cannot stale an edit.
function versionKey(decisions: readonly DecisionRef[]): string {
  return JSON.stringify(decisions.map(({ decisionId, decisionRevision, affectedFindings }) => [
    decisionId, decisionRevision, affectedFindings.map(f => [f.findingId, f.findingRevision]),
  ]))
}

function reconcileDecisions(state: QuestionState, update: QuestionDecisionUpdate): QuestionState {
  if (update.draftRevision < state.draftRevision) return state
  const rankedQuestions = rankQuestions(update.decisions)
  const openIds = new Set(rankedQuestions.map(q => q.questionId))
  const edits: Record<string, WordingEdit> = {}

  for (const question of rankedQuestions) {
    const edit = state.edits[question.questionId]
    if (!edit) continue
    const changed = !edit.needsReview && versionKey(edit.reviewedDecisions) !== versionKey(question.affectedDecisions)
    edits[question.questionId] = changed ? { ...edit, needsReview: true } : edit
  }

  const selectedIds = state.mode === "default"
    ? defaultIds(rankedQuestions)
    : state.selectedIds.filter(id => openIds.has(id))
  return { draftRevision: update.draftRevision, mode: state.mode, rankedQuestions, selectedIds, edits }
}

export function reduceQuestionSelection(
  state: QuestionState,
  action: QuestionSelectionEvent | QuestionDecisionUpdate,
): QuestionState {
  if (action.type === "decisionsChanged") return reconcileDecisions(state, action)
  if (action.draftRevision !== state.draftRevision) return state
  if (action.type === "reset") {
    return { ...state, mode: "default", selectedIds: defaultIds(state.rankedQuestions), edits: {} }
  }

  const id = action.type === "swap" ? action.inId : action.questionId
  const question = state.rankedQuestions.find(q => q.questionId === id)
  if (!question) return state
  const selected = state.selectedIds

  switch (action.type) {
    case "edit": {
      const edit: WordingEdit = {
        wording: action.wording, reviewedRevision: state.draftRevision,
        reviewedDecisions: question.affectedDecisions, needsReview: false,
      }
      return { ...state, edits: { ...state.edits, [id]: edit } }
    }
    case "select":
      if (selected.length >= selectionLimit || selected.includes(id)) return state
      return { ...state, mode: "manual", selectedIds: [...selected, id] }
    case "remove":
      if (!selected.includes(id)) return state
      return { ...state, mode: "manual", selectedIds: selected.filter(current => current !== id) }
    case "swap":
      if (!selected.includes(action.outId) || selected.includes(id)) return state
      return { ...state, mode: "manual", selectedIds: selected.map(current => current === action.outId ? id : current) }
  }
}

/** Selected questions follow the user's order. Every other open question keeps its rank. */
export function getQuestionChoices(state: QuestionState): {
  selected: readonly QuestionOption[]
  remaining: readonly QuestionOption[]
} {
  const options = new Map<string, QuestionOption>()
  for (const question of state.rankedQuestions) {
    const id = question.questionId
    const edit = state.edits[id]
    options.set(id, {
      ...question, wording: edit?.wording ?? question.wording,
      selected: state.selectedIds.includes(id), edited: edit !== undefined,
      needsReview: edit?.needsReview ?? false, reviewedRevision: edit?.reviewedRevision,
    })
  }
  return {
    selected: state.selectedIds.map(id => options.get(id)!),
    remaining: Array.from(options.values()).filter(question => !question.selected),
  }
}
