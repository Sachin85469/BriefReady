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
  readonly suggestedQuestion?: string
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

interface SanitizedQuestionKey {
  readonly field: string
  readonly subject: string
  readonly release: string
}

interface DecisionGroup {
  readonly key: SanitizedQuestionKey
  readonly members: [QuestionDecisionInput, ...QuestionDecisionInput[]]
}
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

function rankGroup(questionId: string, group: Readonly<DecisionGroup>): RankedQuestion {
  const { field, subject, release } = group.key
  const { members } = group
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
    wording: members[0].suggestedQuestion || (field === "launchDate" && subject === "Delivery deadline" ? "When should the finished work be delivered?"
      : field === "approver" && subject === "Project approval" ? "Who will approve the final work?"
      : field === "featureScope" && subject === "Running time" ? "How long should the final cut be?"
      : field === "featureScope" && subject === "Service area" ? "Which locations should be covered, and are there any limits?"
      : entry.wording),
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

const MAX_QUESTION_ID_LENGTH = 1024

// Strips C0/C1 controls, bidi marks/overrides/isolates, line/paragraph separators, BOM,
// and invisible filler/operator characters while preserving U+200C (ZWNJ) and U+200D (ZWJ).
const FORBIDDEN_QUESTION_ID_CHARS_RE =
  /[\u0000-\u001F\u007F-\u009F\u034F\u061C\u115F\u1160\u17B4\u17B5\u180E\u200B\u200E\u200F\u2028\u2029\u202A-\u202E\u2060-\u2064\u2066-\u2069\u2800\u3164\uFEFF]+/g

function isHighSurrogate(codeUnit: number): boolean {
  return codeUnit >= 0xd800 && codeUnit <= 0xdbff
}

function isLowSurrogate(codeUnit: number): boolean {
  return codeUnit >= 0xdc00 && codeUnit <= 0xdfff
}

function stripLoneSurrogates(value: string): string {
  let result = ""
  let segmentStart = 0
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i)
    if (isHighSurrogate(code)) {
      if (i + 1 < value.length && isLowSurrogate(value.charCodeAt(i + 1))) {
        i += 1
        continue
      }
      result += value.slice(segmentStart, i)
      segmentStart = i + 1
    } else if (isLowSurrogate(code)) {
      result += value.slice(segmentStart, i)
      segmentStart = i + 1
    }
  }
  return segmentStart === 0 ? value : result + value.slice(segmentStart)
}

function sanitizeQuestionIdPart(value: string): string {
  // Strip lone surrogates first so removing an invisible char between two lone surrogates cannot fuse them.
  return stripLoneSurrogates(value).replace(FORBIDDEN_QUESTION_ID_CHARS_RE, "")
}

function fnv1a32(value: string, seed: number, reverse = false): string {
  let hash = seed >>> 0
  const start = reverse ? value.length - 1 : 0
  const end = reverse ? -1 : value.length
  const step = reverse ? -1 : 1
  for (let i = start; i !== end; i += step) {
    const code = value.charCodeAt(i)
    hash ^= code & 0xff
    hash = Math.imul(hash, 0x01000193)
    hash ^= code >>> 8
    hash = Math.imul(hash, 0x01000193)
  }
  return (hash >>> 0).toString(16).padStart(8, "0")
}

function clampQuestionId(serialized: string): string {
  if (serialized.length <= MAX_QUESTION_ID_LENGTH) return serialized
  const hash1 = fnv1a32(serialized, 0x811c9dc5)
  const hash2 = fnv1a32(serialized, 0x9e3779b9, true)
  const suffix = `#h:${serialized.length.toString(16)}:${hash1}${hash2}`
  let prefixEnd = Math.max(0, MAX_QUESTION_ID_LENGTH - suffix.length)
  if (
    prefixEnd > 0 &&
    prefixEnd < serialized.length &&
    isHighSurrogate(serialized.charCodeAt(prefixEnd - 1)) &&
    isLowSurrogate(serialized.charCodeAt(prefixEnd))
  ) {
    prefixEnd -= 1
  }
  return serialized.slice(0, prefixEnd) + suffix
}

function sanitizeQuestionKey(decision: QuestionDecisionInput): SanitizedQuestionKey {
  return {
    field: sanitizeQuestionIdPart(decision.field),
    subject: sanitizeQuestionIdPart(decision.subject),
    release: sanitizeQuestionIdPart(decision.release),
  }
}

function buildQuestionId(key: SanitizedQuestionKey): string {
  // Tuple encoding keeps boundaries even when a subject or release contains punctuation.
  const serialized = JSON.stringify([key.field, key.subject, key.release])
  return clampQuestionId(serialized)
}

const STANDARD_LAUNCH_SUBJECTS = new Set(["Launch scope", "Launch date", "website"])

function isExcludedFromLaunchMerge(decision: QuestionDecisionInput): boolean {
  return (
    decision.conflict ||
    Boolean(decision.threatenedCommitment) ||
    Boolean(decision.newInReply && decision.possibleFeeChange)
  )
}

function addToGroup(
  groups: Map<string, DecisionGroup>,
  questionId: string,
  key: SanitizedQuestionKey,
  decision: QuestionDecisionInput,
): void {
  const group = groups.get(questionId)
  if (group) group.members.push(decision)
  else groups.set(questionId, { key, members: [decision] })
}

/** Rank all open questions from one current decision snapshot, before selection. */
export function rankQuestions(decisions: readonly QuestionDecisionInput[]): RankedQuestion[] {
  const groups = new Map<string, DecisionGroup>()
  const sanitizedOpen = decisions
    .filter(decision => decision.status === "open")
    .map(decision => ({ decision, key: sanitizeQuestionKey(decision) }))

  const potentialLaunchPairs: Array<{
    decision: QuestionDecisionInput
    key: SanitizedQuestionKey
    questionId: string
  }> = []

  // Group all non-mergeable decisions first so an excluded (conflict/threat/replyFee),
  // "later", or explicit launch group can never be absorbed into a synthesized launch question.
  for (const { decision, key } of sanitizedOpen) {
    const questionId = buildQuestionId(key)
    const isPairCandidate =
      !decision.suggestedQuestion &&
      (key.field === "launchScope" || key.field === "launchDate") &&
      (key.release === "launch" || key.release === "unknown") &&
      !isExcludedFromLaunchMerge(decision)
    if (isPairCandidate) {
      potentialLaunchPairs.push({ decision, key, questionId })
    } else {
      addToGroup(groups, questionId, key, decision)
    }
  }

  // Bucket ordinary launchScope/launchDate candidates by release and subject class.
  // Exact-tuple duplicates of an already-grouped (excluded) decision stay with that group.
  const launchBuckets = new Map<string, Array<{ decision: QuestionDecisionInput; key: SanitizedQuestionKey; questionId: string }>>()
  const deferredToNormal: Array<{ decision: QuestionDecisionInput; key: SanitizedQuestionKey; questionId: string }> = []

  for (const item of potentialLaunchPairs) {
    if (groups.has(item.questionId)) {
      deferredToNormal.push(item)
      continue
    }
    const isStandardSubject = STANDARD_LAUNCH_SUBJECTS.has(item.key.subject)
    const bucketKey = JSON.stringify([item.key.release, isStandardSubject ? "standard" : "custom", isStandardSubject ? "" : item.key.subject])
    const bucket = launchBuckets.get(bucketKey)
    if (bucket) bucket.push(item)
    else launchBuckets.set(bucketKey, [item])
  }

  for (const bucket of launchBuckets.values()) {
    const hasScope = bucket.some(item => item.key.field === "launchScope")
    const hasDate = bucket.some(item => item.key.field === "launchDate")
    if (hasScope && hasDate) {
      const distinctSubjects = new Set(bucket.map(item => item.key.subject))
      const mergedKey: SanitizedQuestionKey = {
        field: "launch",
        subject: distinctSubjects.size === 1 ? bucket[0]!.key.subject : "Launch scope and date",
        release: bucket[0]!.key.release,
      }
      const mergedId = buildQuestionId(mergedKey)
      // Do not merge into a questionId already occupied by an excluded or explicit launch group.
      if (!groups.has(mergedId)) {
        const [first, ...rest] = bucket.map(item => item.decision)
        if (first) {
          groups.set(mergedId, { key: mergedKey, members: [first, ...rest] })
          continue
        }
      }
    }
    for (const item of bucket) {
      deferredToNormal.push(item)
    }
  }

  for (const item of deferredToNormal) {
    addToGroup(groups, item.questionId, item.key, item.decision)
  }

  return Array.from(groups, ([id, group]) => rankGroup(id, group)).sort(compareQuestions)
}
