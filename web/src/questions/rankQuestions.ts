import { fieldOrder, fieldReasons, isBankField, otherFieldPrompt, priorityOrder, questionBank } from "./questionBank.ts"
import type { FieldGroup, PriorityGroup, QuoteImpact } from "./questionBank.ts"

export type { PriorityGroup, QuestionField, QuoteImpact } from "./questionBank.ts"

export interface FindingRef {
  readonly findingId: string
  readonly findingRevision: number
}

export interface DecisionRef {
  readonly decisionId: string
  /** Null when the source supplies only finding revisions. */
  readonly decisionRevision: number | null
  readonly affectedFindings: readonly FindingRef[]
}

/** The current decision record, including missing fields with no linked quote. */
export interface QuestionDecision<Revision extends number | null = number> extends DecisionRef {
  readonly decisionRevision: Revision
  readonly field: string
  readonly subject: string
  readonly release: string
  readonly conflict: boolean
  readonly possibleFeeChange: boolean
  readonly sourceOrder?: number
  readonly status: "open" | "answered" | "irrelevant"
  readonly threatenedCommitment: boolean | null
  readonly newInReply: boolean | null
}

/** The shared OpenDecision producer may omit its own revision. Local versioned callers keep a numeric revision. */
export type QuestionDecisionInput = QuestionDecision<number | null>

export interface RankedQuestion {
  readonly questionId: string
  readonly field: string
  readonly subject: string
  readonly release: string
  readonly affectedDecisions: readonly DecisionRef[]
  readonly priorityGroup: PriorityGroup
  readonly sourceOrder: number | undefined
  readonly wording: string
  readonly reason: string
  readonly quoteImpact: readonly QuoteImpact[]
}

type DecisionGroup = [QuestionDecisionInput, ...QuestionDecisionInput[]]
const fieldPositions = new Map<string, number>(fieldOrder.map((field, index) => [field, index]))

function compareText(left: string, right: string): number {
  if (left === right) return 0
  return left < right ? -1 : 1
}

function priorityFor(
  group: FieldGroup,
  decisions: readonly QuestionDecisionInput[],
): Pick<RankedQuestion, "priorityGroup" | "reason"> {
  if (decisions.some(decision => decision.conflict)) {
    return { priorityGroup: "conflict", reason: "The linked terms conflict and need clarification." }
  }
  if (decisions.some(decision => decision.threatenedCommitment)) {
    return { priorityGroup: "conflict", reason: "An existing commitment depends on this decision." }
  }
  if (decisions.some(decision => decision.newInReply && decision.possibleFeeChange)) {
    return { priorityGroup: "replyFee", reason: "The reply introduces a choice that could change the fee." }
  }
  return { priorityGroup: group, reason: fieldReasons[group] }
}

function linkedDecisions(members: readonly QuestionDecisionInput[]): DecisionRef[] {
  const byVersion = new Map<string, { decision: QuestionDecisionInput; findings: Map<string, FindingRef> }>()
  for (const decision of members) {
    const key = JSON.stringify([decision.decisionId, decision.decisionRevision])
    let links = byVersion.get(key)
    if (!links) {
      links = { decision, findings: new Map() }
      byVersion.set(key, links)
    }
    for (const { findingId, findingRevision } of decision.affectedFindings) {
      links.findings.set(JSON.stringify([findingId, findingRevision]), { findingId, findingRevision })
    }
  }
  const refs = Array.from(byVersion.values(), ({ decision, findings }) => ({
    decisionId: decision.decisionId,
    decisionRevision: decision.decisionRevision,
    affectedFindings: Array.from(findings.values()).sort((a, b) =>
      compareText(a.findingId, b.findingId) || a.findingRevision - b.findingRevision),
  }))
  return refs.sort((a, b) => compareText(a.decisionId, b.decisionId) || (a.decisionRevision ?? -1) - (b.decisionRevision ?? -1))
}

function rankGroup(questionId: string, members: Readonly<DecisionGroup>): RankedQuestion {
  const { field, subject, release } = members[0]
  const entry = isBankField(field) ? questionBank[field] : otherFieldPrompt
  const quoteImpact = [...entry.quoteImpact]
  if (members.some(decision => decision.possibleFeeChange) && !quoteImpact.includes("price")) {
    quoteImpact.unshift("price")
  }

  let sourceOrder: number | undefined
  for (const member of members) {
    const order = member.sourceOrder
    if (order !== undefined && Number.isFinite(order) && (sourceOrder === undefined || order < sourceOrder)) {
      sourceOrder = order
    }
  }

  return {
    questionId, field, subject, release, sourceOrder,
    affectedDecisions: linkedDecisions(members),
    ...priorityFor(entry.group, members),
    wording: entry.wording,
    quoteImpact,
  }
}

function compareQuestions(left: RankedQuestion, right: RankedQuestion): number {
  const priority = priorityOrder.indexOf(left.priorityGroup) - priorityOrder.indexOf(right.priorityGroup)
  if (priority !== 0) return priority
  const leftOrder = left.sourceOrder ?? Infinity
  const rightOrder = right.sourceOrder ?? Infinity
  if (leftOrder !== rightOrder) return leftOrder - rightOrder
  const leftField = fieldPositions.get(left.field) ?? fieldOrder.length
  const rightField = fieldPositions.get(right.field) ?? fieldOrder.length
  return leftField - rightField || compareText(left.questionId, right.questionId)
}

/** Rank all open questions from one current decision snapshot, before selection. */
export function rankQuestions(decisions: readonly QuestionDecisionInput[]): RankedQuestion[] {
  const groups = new Map<string, DecisionGroup>()
  for (const decision of decisions) {
    if (decision.status !== "open") continue
    // Tuple encoding keeps boundaries even when a subject or release contains punctuation.
    const questionId = JSON.stringify([decision.field, decision.subject, decision.release])
    const members = groups.get(questionId)
    if (members) members.push(decision)
    else groups.set(questionId, [decision])
  }

  return Array.from(groups, ([id, members]) => rankGroup(id, members)).sort(compareQuestions)
}
