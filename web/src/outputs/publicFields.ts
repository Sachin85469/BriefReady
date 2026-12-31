import type {
  AcceptState,
  AgreementState,
  Evidence,
  EvidenceStatus,
  Finding,
  FindingKind,
  OpenDecision,
  OwnerParty,
  Project,
  Question,
  ReleaseScope,
  ReviewDecision,
} from '../contracts';

/**
 * Pure allowlist projections and sanitation helpers for Mansi's output
 * formatters (web/src/outputs/). Reads ONLY explicitly permitted public
 * contract fields — never spreads unknown runtime properties and never
 * reads private notes, ranking explanations, mask maps, secrets, or copy
 * snapshots to infer client agreement.
 */

export type OutputCheckResult<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly reason: string };

export interface FormatBriefOptions {
  readonly expectedDraftRevision?: number;
}

export interface PublicFindingProjection {
  readonly findingId: string;
  readonly findingRevision: number;
  readonly field: string;
  readonly subject: string;
  readonly kind: FindingKind;
  readonly value: string;
  readonly unit: string | null;
  readonly owner: OwnerParty;
  readonly release: ReleaseScope;
  readonly condition: string | null;
  readonly evidenceStatus: EvidenceStatus;
  readonly evidence: readonly Evidence[];
  readonly priorSupportedValue: string | null;
}

export interface PublicOpenDecisionProjection {
  readonly decisionId: string;
  readonly affectedFindingIds: readonly string[];
  readonly affectedFindingRevisions: Readonly<Record<string, number>>;
  readonly field: string;
  readonly subject: string;
  readonly release: ReleaseScope;
  readonly hasConflict: boolean;
  readonly possibleFeeChange: boolean;
  readonly sourceOrder: number | null;
}

export interface PublicQuestionProjection {
  readonly questionId: string;
  readonly affectedDecisionIds: readonly string[];
  readonly release: ReleaseScope;
  readonly priorityGroup: string;
  readonly wording: string;
  readonly selected: boolean;
  readonly reviewedRevision: number;
}

const SINGLE_LINE_SEPARATOR_RE = /[\r\n\t\v\f\u0085\u2028\u2029]+/g;
const SINGLE_LINE_CONTROL_RE = /[\u0000-\u0008\u000E-\u001F\u007F-\u009F]/g;
const SINGLE_LINE_INVISIBLE_RE =
  /[\u034F\u061C\u115F\u1160\u17B4\u17B5\u180E\u200B\u200E\u200F\u202A-\u202E\u2060\u2066-\u2069\u2800\u3164\uFEFF]/g;
const MULTI_LINE_CONTROL_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F]/g;
const MULTI_LINE_INVISIBLE_RE =
  /[\u034F\u061C\u115F\u1160\u17B4\u17B5\u180E\u200B\u200E\u200F\u202A-\u202E\u2060\u2066-\u2069\u2800\u3164\uFEFF]/g;
const SURROGATE_PAIR_OR_LONE_RE = /[\uD800-\uDBFF][\uDC00-\uDFFF]|[\uD800-\uDFFF]/g;
const REPEATED_SPACES_RE = / {2,}/g;

function stripLoneSurrogates(text: string): string {
  return text.replace(SURROGATE_PAIR_OR_LONE_RE, (match) =>
    match.length === 2 ? match : ''
  );
}

export interface RawFindingValidation {
  readonly hasMalformedCondition: boolean;
  readonly hasMalformedPriorSupportedValue: boolean;
  readonly hasMalformedEvidence: boolean;
}

export interface RawDecisionValidation {
  readonly hasMalformedConflictEvidence: boolean;
  readonly hasMalformedDependencyIds: boolean;
}

export interface FindingLookupEntry {
  readonly hasOpenConflict: boolean;
  readonly finding: PublicFindingProjection;
  readonly decision: ReviewDecision | undefined;
  readonly rawValidation: RawFindingValidation;
  readonly decisionValidation: RawDecisionValidation;
}

export interface FindingLookup {
  readonly entries: readonly FindingLookupEntry[];
  readonly byId: ReadonlyMap<string, FindingLookupEntry>;
  readonly duplicateIds: ReadonlySet<string>;
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function hasOwnKey(record: object, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(record, key);
}

function isPrototypeKey(key: string): boolean {
  return key === '__proto__' || key === 'constructor' || key === 'prototype';
}

function copyPublicRevisionMap(
  revisions: Readonly<Record<string, number>>
): Readonly<Record<string, number>> {
  const copy: Record<string, number> = {};
  if (!isRecord(revisions)) {
    return copy;
  }
  for (const key of Object.keys(revisions)) {
    if (isPrototypeKey(key) || !hasOwnKey(revisions, key)) {
      continue;
    }
    const value = revisions[key];
    if (typeof value === 'number' && Number.isInteger(value) && value >= 0) {
      Object.defineProperty(copy, key, {
        value,
        enumerable: true,
        writable: false,
        configurable: true,
      });
    }
  }
  return copy;
}

function projectPublicEvidenceList(value: unknown): Evidence[] {
  if (!Array.isArray(value)) {
    return [];
  }
  const projected: Evidence[] = [];
  for (const entry of value) {
    if (isRecord(entry)) {
      projected.push(projectPublicEvidence(entry as unknown as Evidence));
    }
  }
  return projected;
}

/**
 * Normalizes text for single-line plain-text output. Preserves normal Unicode
 * (e.g. currency symbols like ₹, Devanagari, curly quotes, em-dashes, ZWNJ/ZWJ,
 * and valid emoji surrogate pairs) while turning line/paragraph/tab separators
 * (including \u0085, \u2028, \u2029) into single spaces and stripping control,
 * zero-width/invisible filler, BOM, bidi chars, and lone UTF-16 surrogates.
 */
export function sanitizePublicLine(text: string): string {
  if (typeof text !== 'string') {
    return '';
  }
  return stripLoneSurrogates(text)
    .replace(SINGLE_LINE_SEPARATOR_RE, ' ')
    .replace(SINGLE_LINE_CONTROL_RE, '')
    .replace(SINGLE_LINE_INVISIBLE_RE, '')
    .replace(REPEATED_SPACES_RE, ' ')
    .trim();
}

/**
 * Normalizes text for multi-line plain-text output (such as custom question
 * wording). Normalizes CRLF/CR to LF and strips non-newline control, line/para
 * separator (\u2028/\u2029), zero-width/invisible filler, BOM, bidi chars,
 * and lone UTF-16 surrogates while preserving valid Unicode (including
 * ZWNJ/ZWJ and valid emoji surrogate pairs) and intentional line breaks.
 */
export function sanitizePublicMultiline(text: string): string {
  if (typeof text !== 'string') {
    return '';
  }
  return stripLoneSurrogates(text)
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/[\u0085\u2028\u2029]/g, '\n')
    .replace(MULTI_LINE_CONTROL_RE, '')
    .replace(MULTI_LINE_INVISIBLE_RE, '')
    .trim();
}

/**
 * Returns true when the project's draftRevision is invalid (non-integer or
 * negative) or does not match an explicitly supplied expectedDraftRevision.
 */
export function hasStaleRevision(
  project: Project,
  expectedDraftRevision?: number
): boolean {
  if (!isRecord(project)) {
    return true;
  }
  if (!Number.isInteger(project.draftRevision) || project.draftRevision < 0) {
    return true;
  }
  if (
    expectedDraftRevision !== undefined &&
    (!Number.isInteger(expectedDraftRevision) ||
      expectedDraftRevision < 0 ||
      expectedDraftRevision !== project.draftRevision)
  ) {
    return true;
  }
  return false;
}

export function hasValidEvidenceRecord(entry: unknown): entry is Evidence {
  if (!isRecord(entry)) {
    return false;
  }
  return (
    typeof entry.sourceId === 'string' &&
    sanitizePublicLine(entry.sourceId).length > 0 &&
    typeof entry.clauseId === 'string' &&
    sanitizePublicLine(entry.clauseId).length > 0 &&
    typeof entry.quote === 'string' &&
    sanitizePublicLine(entry.quote).length > 0 &&
    typeof entry.sourceRevision === 'number' &&
    Number.isInteger(entry.sourceRevision) &&
    entry.sourceRevision >= 0 &&
    typeof entry.start === 'number' &&
    Number.isInteger(entry.start) &&
    entry.start >= 0 &&
    typeof entry.end === 'number' &&
    Number.isInteger(entry.end) &&
    entry.end > entry.start
  );
}

export function getRawDecision(
  project: Project,
  findingId: string
): Record<string, unknown> | undefined {
  if (typeof findingId !== 'string' || isPrototypeKey(findingId) || !isRecord(project)) {
    return undefined;
  }
  const decisions = project.decisions;
  if (!isRecord(decisions) || !hasOwnKey(decisions, findingId)) {
    return undefined;
  }
  const raw = decisions[findingId];
  return isRecord(raw) ? raw : undefined;
}

export function validateRawFinding(rawFinding: unknown): RawFindingValidation {
  if (!isRecord(rawFinding)) {
    return {
      hasMalformedCondition: true,
      hasMalformedPriorSupportedValue: true,
      hasMalformedEvidence: true,
    };
  }
  return {
    hasMalformedCondition:
      rawFinding.condition !== null &&
      rawFinding.condition !== undefined &&
      typeof rawFinding.condition !== 'string',
    hasMalformedPriorSupportedValue:
      rawFinding.priorSupportedValue !== null &&
      rawFinding.priorSupportedValue !== undefined &&
      typeof rawFinding.priorSupportedValue !== 'string',
    hasMalformedEvidence:
      !Array.isArray(rawFinding.evidence) ||
      !rawFinding.evidence.every(hasValidEvidenceRecord),
  };
}

export function validateRawDecision(
  rawDecision: Record<string, unknown> | undefined
): RawDecisionValidation {
  if (rawDecision === undefined) {
    return {
      hasMalformedConflictEvidence: false,
      hasMalformedDependencyIds: false,
    };
  }
  return {
    hasMalformedConflictEvidence:
      !Array.isArray(rawDecision.conflictEvidence) ||
      !rawDecision.conflictEvidence.every(hasValidEvidenceRecord),
    hasMalformedDependencyIds:
      !Array.isArray(rawDecision.dependencyIds) ||
      !rawDecision.dependencyIds.every(
        (id) => typeof id === 'string' && !isPrototypeKey(id) && id.trim().length > 0
      ),
  };
}

export function projectPublicEvidence(evidence: Evidence): Evidence {
  return {
    sourceId: typeof evidence.sourceId === 'string' ? evidence.sourceId : '',
    sourceRevision:
      typeof evidence.sourceRevision === 'number' &&
      Number.isInteger(evidence.sourceRevision) &&
      evidence.sourceRevision >= 0
        ? evidence.sourceRevision
        : 0,
    clauseId: typeof evidence.clauseId === 'string' ? evidence.clauseId : '',
    start:
      typeof evidence.start === 'number' &&
      Number.isInteger(evidence.start) &&
      evidence.start >= 0
        ? evidence.start
        : 0,
    end:
      typeof evidence.end === 'number' &&
      Number.isInteger(evidence.end) &&
      evidence.end >= 0
        ? evidence.end
        : 0,
    quote: typeof evidence.quote === 'string' ? evidence.quote : '',
  };
}

/**
 * Own-property lookup for a finding's ReviewDecision. Blocks prototype keys
 * such as 'constructor', 'toString', and '__proto__' and copies only the
 * allowlisted public ReviewDecision fields.
 */
export function getPublicDecision(
  project: Project,
  findingId: string
): ReviewDecision | undefined {
  const raw = getRawDecision(project, findingId);
  if (raw === undefined) {
    return undefined;
  }
  return {
    findingId: typeof raw.findingId === 'string' ? raw.findingId : '',
    reviewedRevision:
      typeof raw.reviewedRevision === 'number' && Number.isInteger(raw.reviewedRevision)
        ? raw.reviewedRevision
        : -1,
    acceptState: raw.acceptState as AcceptState,
    agreementState: raw.agreementState as AgreementState,
    conflictEvidence: projectPublicEvidenceList(raw.conflictEvidence),
    dependencyIds: Array.isArray(raw.dependencyIds)
      ? raw.dependencyIds.filter((id): id is string => typeof id === 'string')
      : [],
  };
}

export function projectPublicFinding(finding: Finding): PublicFindingProjection {
  return {
    findingId: typeof finding.findingId === 'string' ? finding.findingId : '',
    findingRevision:
      typeof finding.findingRevision === 'number' && Number.isInteger(finding.findingRevision)
        ? finding.findingRevision
        : 0,
    field: typeof finding.field === 'string' ? finding.field : '',
    subject: typeof finding.subject === 'string' ? finding.subject : '',
    kind: finding.kind,
    value: typeof finding.value === 'string' ? finding.value : '',
    unit: typeof finding.unit === 'string' ? finding.unit : null,
    owner: finding.owner,
    release: finding.release,
    condition: typeof finding.condition === 'string' ? finding.condition : null,
    evidenceStatus: finding.evidenceStatus,
    evidence: projectPublicEvidenceList(finding.evidence),
    priorSupportedValue:
      typeof finding.priorSupportedValue === 'string' ? finding.priorSupportedValue : null,
  };
}

export function projectPublicOpenDecision(
  decision: OpenDecision
): PublicOpenDecisionProjection {
  return {
    decisionId: typeof decision.decisionId === 'string' ? decision.decisionId : '',
    affectedFindingIds: Array.isArray(decision.affectedFindingIds)
      ? decision.affectedFindingIds.filter((id): id is string => typeof id === 'string')
      : [],
    affectedFindingRevisions: copyPublicRevisionMap(decision.affectedFindingRevisions),
    field: typeof decision.field === 'string' ? decision.field : '',
    subject: typeof decision.subject === 'string' ? decision.subject : '',
    release: decision.release,
    hasConflict: decision.hasConflict === true,
    possibleFeeChange: decision.possibleFeeChange === true,
    sourceOrder:
      typeof decision.sourceOrder === 'number' && Number.isFinite(decision.sourceOrder)
        ? decision.sourceOrder
        : null,
  };
}

export function projectPublicQuestion(question: Question): PublicQuestionProjection {
  return {
    questionId: typeof question.questionId === 'string' ? question.questionId : '',
    affectedDecisionIds: Array.isArray(question.affectedDecisionIds)
      ? question.affectedDecisionIds.filter((id): id is string => typeof id === 'string')
      : [],
    release: question.release,
    priorityGroup: typeof question.priorityGroup === 'string' ? question.priorityGroup : '',
    wording: typeof question.wording === 'string' ? question.wording : '',
    selected: question.selected === true,
    reviewedRevision:
      typeof question.reviewedRevision === 'number' &&
      Number.isInteger(question.reviewedRevision)
        ? question.reviewedRevision
        : -1,
  };
}

/**
 * Stricter output eligibility check than contracts.isAcceptanceEligible:
 * requires a Confirmed, unconditional, un-reopened, freelancer-owned
 * deliverable with non-empty supporting evidence and a matching Accepted
 * ReviewDecision at the current findingRevision with no conflictEvidence.
 */
export function isEligibleAcceptedDeliverable(
  finding: Finding,
  decision: ReviewDecision | undefined
): boolean {
  if (!isRecord(finding)) {
    return false;
  }
  const hasNoCondition =
    finding.condition === null ||
    finding.condition === undefined ||
    (typeof finding.condition === 'string' && sanitizePublicLine(finding.condition).length === 0);

  return (
    finding.kind === 'deliverable' &&
    finding.owner === 'freelancer' &&
    finding.evidenceStatus === 'Confirmed' &&
    finding.priorSupportedValue === null &&
    hasNoCondition &&
    Array.isArray(finding.evidence) &&
    finding.evidence.length > 0 &&
    finding.evidence.every(hasValidEvidenceRecord) &&
    Number.isInteger(finding.findingRevision) &&
    finding.findingRevision >= 1 &&
    decision !== undefined &&
    isRecord(decision) &&
    decision.findingId === finding.findingId &&
    decision.acceptState === 'Accepted' &&
    decision.reviewedRevision === finding.findingRevision &&
    Array.isArray(decision.conflictEvidence) &&
    decision.conflictEvidence.length === 0
  );
}

/**
 * Builds an index of projected findings, their raw validation results, their
 * public ReviewDecisions, and any duplicate findingIds. Shared by
 * formatBrief, formatChecklist, and hasVerifiedClientAgreement.
 */
export function buildFindingLookup(project: Project): FindingLookup {
  const entries: FindingLookupEntry[] = [];
  const byId = new Map<string, FindingLookupEntry>();
  const duplicateIds = new Set<string>();

  if (!isRecord(project) || !Array.isArray(project.findings)) {
    return { entries, byId, duplicateIds };
  }

  // A saved acceptance can predate an open source conflict. Affected work
  // remains visible for review in the brief, never as a checked commitment.
  const conflicted = new Set<string>();
  if (Array.isArray(project.openDecisions)) {
    for (const raw of project.openDecisions) {
      if (!isRecord(raw)) continue;
      const open = projectPublicOpenDecision(raw as unknown as OpenDecision);
      if (open.hasConflict) for (const id of open.affectedFindingIds) conflicted.add(id);
    }
  }

  for (const rawFinding of project.findings) {
    if (!isRecord(rawFinding)) {
      continue;
    }
    const rawValidation = validateRawFinding(rawFinding);
    const finding = projectPublicFinding(rawFinding as unknown as Finding);
    const rawDecision = getRawDecision(project, finding.findingId);
    const decisionValidation = validateRawDecision(rawDecision);
    const decision = getPublicDecision(project, finding.findingId);
    const entry: FindingLookupEntry = {
      hasOpenConflict: conflicted.has(finding.findingId),
      finding,
      decision,
      rawValidation,
      decisionValidation,
    };
    entries.push(entry);

    if (byId.has(finding.findingId)) {
      duplicateIds.add(finding.findingId);
    } else {
      byId.set(finding.findingId, entry);
    }
  }

  return { entries, byId, duplicateIds };
}

/**
 * Cycle-safe check confirming that a finding is an eligible accepted
 * deliverable with valid raw fields/decision and every dependency resolves
 * transitively to an eligible accepted deliverable without duplicates.
 */
export function isEligibleWithResolvedDependencies(
  entry: FindingLookupEntry,
  byId: ReadonlyMap<string, FindingLookupEntry>,
  duplicateIds: ReadonlySet<string>,
  visiting: Set<string>,
  memo: Map<string, boolean>
): boolean {
  const { finding, decision, rawValidation, decisionValidation } = entry;
  const id = finding.findingId;

  if (duplicateIds.has(id)) {
    return false;
  }

  const cached = memo.get(id);
  if (cached !== undefined) {
    return cached;
  }

  if (visiting.has(id)) {
    return false;
  }

  if (
    entry.hasOpenConflict ||
    rawValidation.hasMalformedCondition ||
    rawValidation.hasMalformedPriorSupportedValue ||
    rawValidation.hasMalformedEvidence ||
    decisionValidation.hasMalformedConflictEvidence ||
    decisionValidation.hasMalformedDependencyIds ||
    !isEligibleAcceptedDeliverable(finding, decision) ||
    finding.priorSupportedValue !== null ||
    decision === undefined ||
    decision.conflictEvidence.length > 0
  ) {
    memo.set(id, false);
    return false;
  }

  visiting.add(id);
  let resolved = true;
  for (const dependencyId of decision.dependencyIds) {
    if (duplicateIds.has(dependencyId)) {
      resolved = false;
      break;
    }
    const dependencyEntry = byId.get(dependencyId);
    if (
      dependencyEntry === undefined ||
      !isEligibleWithResolvedDependencies(
        dependencyEntry,
        byId,
        duplicateIds,
        visiting,
        memo
      )
    ) {
      resolved = false;
      break;
    }
  }
  visiting.delete(id);

  memo.set(id, resolved);
  return resolved;
}

/**
 * Returns true ONLY when draftRevision is valid, at least one eligible
 * accepted deliverable with resolved dependencies exists, no duplicate
 * findingId affects an accepted/eligible item, every resolved eligible
 * accepted deliverable carries explicit agreementState === 'Agreed' with no
 * conflict evidence, and the project has no malformed raw fields/decisions,
 * reopened items, orphan/linked conflict evidence, or open conflicts.
 * Never infers client agreement from copy or sent snapshots.
 */
export function hasVerifiedClientAgreement(project: Project): boolean {
  if (hasStaleRevision(project)) {
    return false;
  }

  const openDecisions = Array.isArray(project.openDecisions)
    ? project.openDecisions.filter(isRecord).map((od) =>
        projectPublicOpenDecision(od as unknown as OpenDecision)
      )
    : [];

  if (isRecord(project.decisions)) {
    for (const key of Object.keys(project.decisions)) {
      if (isPrototypeKey(key)) {
        continue;
      }
      const rawDecision = getRawDecision(project, key);
      const decisionValidation = validateRawDecision(rawDecision);
      if (
        decisionValidation.hasMalformedConflictEvidence ||
        decisionValidation.hasMalformedDependencyIds
      ) {
        return false;
      }
      const decision = getPublicDecision(project, key);
      if (decision !== undefined && decision.conflictEvidence.length > 0) {
        return false;
      }
    }
  }

  const { entries, byId, duplicateIds } = buildFindingLookup(project);
  const visiting = new Set<string>();
  const memo = new Map<string, boolean>();
  let acceptedCount = 0;

  for (const entry of entries) {
    if (
      entry.rawValidation.hasMalformedCondition ||
      entry.rawValidation.hasMalformedPriorSupportedValue ||
      entry.rawValidation.hasMalformedEvidence ||
      entry.decisionValidation.hasMalformedConflictEvidence ||
      entry.decisionValidation.hasMalformedDependencyIds ||
      entry.finding.priorSupportedValue !== null
    ) {
      return false;
    }

    if (
      duplicateIds.has(entry.finding.findingId) &&
      isEligibleAcceptedDeliverable(entry.finding, entry.decision)
    ) {
      return false;
    }

    if (
      isEligibleWithResolvedDependencies(entry, byId, duplicateIds, visiting, memo)
    ) {
      acceptedCount += 1;
      if (entry.decision?.agreementState !== 'Agreed') {
        return false;
      }
    }
  }

  if (acceptedCount === 0) {
    return false;
  }

  return !openDecisions.some((openDecision) => openDecision.hasConflict);
}
