import { canonicalizeFieldName, isQuestionField } from "../analysis/types"
import type { QuestionsAdapter } from "../app/integration/adapters"
import type { OpenDecision, Question } from "../contracts/project"
import { getQuestionChoices, reconcileRankedQuestions, reduceQuestionSelection } from "./questionSelection"
import type { QuestionOption, QuestionState, WordingEdit } from "./questionSelection"
import { rankQuestions } from "./rankQuestions"
import type { DecisionRef, QuestionDecisionInput } from "./rankQuestions"

/** Producers can supply these facts individually as they become available. */
export type QuestionOpenDecision = OpenDecision & Partial<
  Pick<QuestionDecisionInput, "decisionRevision" | "threatenedCommitment" | "newInReply">
>

/** Call at the reply boundary, where the cause of a newly opened decision is known. */
export function markReplyDecisions(
  previous: readonly QuestionOpenDecision[],
  current: readonly QuestionOpenDecision[],
): QuestionOpenDecision[] {
  const priorById = new Map(previous.map(decision => [decision.decisionId, decision]))
  return current.map(decision => {
    const prior = priorById.get(decision.decisionId)
    return { ...decision, newInReply: decision.newInReply ?? (prior ? prior.newInReply ?? null : true) }
  })
}

/** Membership in this complete snapshot means open. Removed decisions disappear on reconciliation. */
export function toQuestionDecisions(openDecisions: readonly QuestionOpenDecision[]): QuestionDecisionInput[] {
  return openDecisions.map(decision => {
    const canonical = canonicalizeFieldName(decision.field)
    return {
      decisionId: decision.decisionId,
      ...(decision.suggestedQuestion ? {suggestedQuestion: decision.suggestedQuestion} : {}),
      decisionRevision: decision.decisionRevision ?? null,
      field: isQuestionField(canonical) ? canonical : decision.field,
      subject: decision.subject,
      release: decision.release,
      status: "open",
      conflict: decision.hasConflict,
      threatenedCommitment: decision.threatenedCommitment ?? null,
      newInReply: decision.newInReply ?? null,
      possibleFeeChange: decision.possibleFeeChange,
      ...(decision.sourceOrder === null ? {} : { sourceOrder: decision.sourceOrder }),
      affectedFindings: decision.affectedFindingIds.flatMap(findingId => {
        const findingRevision = decision.affectedFindingRevisions[findingId]
        // An unversioned link cannot identify an actionable finding in the panel.
        return typeof findingRevision === "number" ? [{ findingId, findingRevision }] : []
      }),
    }
  })
}

/** Local reconciliation history. A shared Question alone cannot encode this information. */
export interface AdaptedQuestion extends Question {
  readonly selectionMode: QuestionState["mode"]
  readonly selectedSlot: number | null
  readonly affectedDecisions: readonly DecisionRef[]
  readonly wordingEdit: WordingEdit | null
}

type PreviousQuestion = Question & Partial<AdaptedQuestion>

type ReconcileParams = {
  readonly openDecisions: readonly QuestionOpenDecision[]
  readonly draftRevision: number
} & (
  | { readonly existingQuestions: readonly PreviousQuestion[] }
  | { readonly previousState: QuestionState }
)

export function reconcileProjectQuestionState(params: ReconcileParams): QuestionState {
  const { openDecisions, draftRevision } = params
  const decisions = toQuestionDecisions(openDecisions)
  // Prefer the owner's state during live updates. An empty array cannot encode manual mode.
  if ("previousState" in params) {
    return reduceQuestionSelection(params.previousState, { type: "decisionsChanged", decisions, draftRevision })
  }
  const { existingQuestions } = params
  const ranked = rankQuestions(decisions)
  const previousById = new Map(existingQuestions.map(q => [q.questionId, q]))
  // Plain imported records have no mode. Preserve their explicit choices, including zero.
  const manual = existingQuestions.some(q =>
    q.selectionMode !== "default" || q.selected !== (typeof q.selectedSlot === "number"))
  const selected = existingQuestions.filter(q => q.selected)
  selected.sort((left, right) =>
    (left.selectedSlot ?? Number.MAX_SAFE_INTEGER) - (right.selectedSlot ?? Number.MAX_SAFE_INTEGER))
  const edits: Record<string, WordingEdit> = {}

  for (const question of ranked) {
    const previous = previousById.get(question.questionId)
    if (!previous) continue
    const edit = previous.wordingEdit
    if (edit && edit.wording === previous.wording && edit.reviewedRevision === previous.reviewedRevision) {
      edits[question.questionId] = edit
    } else if (edit || previous.wording !== question.wording) {
      // A caller may have edited the flat record directly. Use its last known evidence,
      // or retain the text for review when the caller only has the shared contract.
      edits[question.questionId] = {
        wording: previous.wording,
        reviewedRevision: previous.reviewedRevision,
        reviewedDecisions: previous.affectedDecisions ?? [],
        needsReview: previous.affectedDecisions === undefined,
      }
    }
  }

  return reconcileRankedQuestions({
    mode: manual ? "manual" : "default",
    selectedIds: selected.map(q => q.questionId),
    edits,
  }, ranked, draftRevision)
}

function projectQuestion(question: QuestionOption, draftRevision: number): Question {
  const { release } = question
  if (release !== "launch" && release !== "later" && release !== "unknown") {
    throw new RangeError("Unsupported project question release: " + release)
  }
  return {
    questionId: question.questionId,
    affectedDecisionIds: [...new Set(question.affectedDecisions.map(d => d.decisionId))],
    release,
    priorityGroup: question.priorityGroup,
    wording: question.wording,
    selected: question.selected,
    reviewedRevision: question.reviewedRevision ?? draftRevision,
  }
}

/** null blocks preview/copy until review. An empty list is a valid deliberate selection. */
export function getReviewedSelection(state: QuestionState, draftRevision: number): Question[] | null {
  if (state.draftRevision !== draftRevision) return null
  const { selected } = getQuestionChoices(state)
  if (selected.some(question => question.needsReview || !question.wording.trim())) return null
  return selected.map(question => projectQuestion(question, draftRevision))
}

/** Project the controlled panel state into selected-slot order followed by all other open questions. */
export function toProjectQuestions(state: QuestionState): AdaptedQuestion[] {
  const { selected, remaining } = getQuestionChoices(state)
  return [...selected, ...remaining].map(question => ({
    ...projectQuestion(question, state.draftRevision),
    selectionMode: state.mode,
    selectedSlot: question.selected ? state.selectedIds.indexOf(question.questionId) : null,
    affectedDecisions: question.affectedDecisions,
    wordingEdit: state.edits[question.questionId] ?? null,
  }))
}

export const questionsAdapter = {
  available: true,
  reconcileQuestions(params: ReconcileParams): readonly AdaptedQuestion[] {
    return toProjectQuestions(reconcileProjectQuestionState(params))
  },
} satisfies QuestionsAdapter
