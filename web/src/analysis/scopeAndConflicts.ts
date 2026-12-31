/**
 * Pure, zero-mutation S3 scope, material edit, targeted dependency
 * invalidation, source-edit recheck, evidence integrity, and conditional
 * wording guard utilities.
 *
 * Every function preserves input immutability and enforces the project's
 * AT04, AT05, and AT08 invariants.
 */

import {
  isAcceptanceEligible,
  type Evidence,
  type Finding,
  type OpenDecision,
  type Project,
  type ReviewDecision,
  type Source,
} from '../contracts';
import type { QuestionField } from '../questions/questionBank';
import {
  hasQuantityDifference,
  parseQuantityNumber,
} from './quantity';
import {
  recheckEvidenceAfterSourceEdit,
  verifyEvidenceOnSource,
} from './sourceIndex';
import {
  canonicalizeFieldName,
  isQuestionField,
  type MaterialEditInput,
  type MaterialEditResult,
  type SourceRecheckResult,
} from './types';

export type MaterialFindingPatch = Partial<
  Pick<
    Finding,
    | 'subject'
    | 'field'
    | 'kind'
    | 'value'
    | 'unit'
    | 'owner'
    | 'release'
    | 'condition'
    | 'evidenceStatus'
  >
>;

export interface FindingSourceRecheck {
  readonly findingId: string;
  readonly recheck: SourceRecheckResult;
}

export interface FindingsSourceRecheckResult {
  readonly results: readonly FindingSourceRecheck[];
  readonly affectedFindingIds: readonly string[];
  readonly preservedFindingIds: readonly string[];
}

export interface EvidenceIntegrityResult {
  readonly valid: boolean;
  readonly issues: readonly string[];
}

export interface ConditionalGuardResult {
  readonly isConditional: boolean;
  readonly blocksAcceptance: boolean;
  readonly reason: string | null;
}

const IMAGE_UNIT_SET: ReadonlySet<string> = new Set([
  'banner',
  'banners',
  'image',
  'images',
  'photo',
  'photos',
]);

const FIELD_TO_QUESTION_MAP: Readonly<Record<string, QuestionField>> = {
  date: 'launchDate',
  deadline: 'launchDate',
  'launch date': 'launchDate',
  budget: 'budget',
  fee: 'budget',
  cost: 'budget',
  price: 'budget',
  revision: 'revisions',
  revisions: 'revisions',
  rounds: 'revisions',
  licence: 'licences',
  license: 'licences',
  licences: 'licences',
  licenses: 'licences',
  login: 'accessTiming',
  'sign-in': 'accessTiming',
  'sign in': 'accessTiming',
  signin: 'accessTiming',
  auth: 'accessTiming',
  accounts: 'accessTiming',
  order: 'orderScope',
  orders: 'orderScope',
  hosting: 'hosting',
  domain: 'hosting',
  deployment: 'hosting',
  copy: 'copy',
  text: 'copy',
  content: 'copy',
  approver: 'approver',
  approval: 'approver',
  acceptance: 'acceptanceCriteria',
  criteria: 'acceptanceCriteria',
  design: 'style',
  style: 'style',
  reference: 'style',
  users: 'users',
  audience: 'users',
  goal: 'goal',
  objective: 'goal',
  purpose: 'purpose',
  scope: 'launchScope',
  pages: 'launchScope',
  site: 'launchScope',
  feature: 'featureScope',
  features: 'featureScope',
  checkout: 'featureScope',
};

const CONDITIONAL_PATTERNS: readonly { readonly label: string; readonly regex: RegExp }[] = [
  { label: 'only if', regex: /\bonly\s+if\b/i },
  { label: 'unless', regex: /\bunless\b/i },
  { label: 'if approved', regex: /\bif\s+approved\b/i },
  { label: 'if time', regex: /\bif\s+time\b/i },
  { label: 'depending on', regex: /\bdepending\s+on\b/i },
  { label: 'subject to', regex: /\bsubject\s+to\b/i },
  { label: 'maybe', regex: /\bmaybe\b/i },
  { label: 'might', regex: /\bmight\b/i },
  { label: 'perhaps', regex: /\bperhaps\b/i },
  { label: 'later', regex: /\blater\b(?!\s+than\b)/i },
];

/**
 * Extracts a numeric quantity from digits (e.g., "2 banner images" -> 2,
 * "1,200 images" -> 1200, "₹10,00,000" -> 1000000, "2.5 hours" -> 2.5) or
 * English cardinal words (e.g., "ten banners" -> 10, "twenty-five images" -> 25).
 * Delegates to the canonical `./quantity` parser so unrelated adjacent words
 * like "two three" are never greedily summed. Returns null when no quantity is present.
 */
export function extractNumericQuantity(value: string): number | null {
  return parseQuantityNumber(value);
}

/**
 * Returns true when the extracted numeric quantity differs between two strings,
 * including transitions between an unspecified quantity (null) and an explicit one.
 */
export function hasQuantityChange(a: string, b: string): boolean {
  return hasQuantityDifference(a, b);
}

function slugifyDecisionPart(value: string): string {
  const slug = value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug.length > 0 ? slug : 'item';
}

function nullableStringsDiffer(a: string | null, b: string | null): boolean {
  if (a === null || b === null) {
    return a !== b;
  }
  return a.trim() !== b.trim();
}

/**
 * Returns true if any material field differs between `current` and `proposed`
 * (trimmed comparison for strings, exact for enums and null).
 */
export function isMaterialFindingChange(
  current: Finding,
  proposed: MaterialFindingPatch,
): boolean {
  if (
    proposed.subject !== undefined &&
    proposed.subject.trim() !== current.subject.trim()
  ) {
    return true;
  }
  if (
    proposed.field !== undefined &&
    proposed.field.trim() !== current.field.trim()
  ) {
    return true;
  }
  if (proposed.kind !== undefined && proposed.kind !== current.kind) {
    return true;
  }
  if (
    proposed.value !== undefined &&
    proposed.value.trim() !== current.value.trim()
  ) {
    return true;
  }
  if (
    proposed.unit !== undefined &&
    nullableStringsDiffer(current.unit, proposed.unit)
  ) {
    return true;
  }
  if (proposed.owner !== undefined && proposed.owner !== current.owner) {
    return true;
  }
  if (proposed.release !== undefined && proposed.release !== current.release) {
    return true;
  }
  if (
    proposed.condition !== undefined &&
    nullableStringsDiffer(current.condition, proposed.condition)
  ) {
    return true;
  }
  if (
    proposed.evidenceStatus !== undefined &&
    proposed.evidenceStatus !== current.evidenceStatus
  ) {
    return true;
  }
  return false;
}

/**
 * Maps a Finding's field/kind/unit strictly to one of the 23 valid QuestionField
 * keys defined in questionBank.ts.
 */
export function mapFindingFieldToQuestionField(finding: Finding): QuestionField {
  const unitLower = finding.unit?.trim().toLowerCase() ?? '';
  const fieldLower = finding.field.trim().toLowerCase();
  const hasQty = extractNumericQuantity(finding.value) !== null;

  if (IMAGE_UNIT_SET.has(unitLower) && hasQty) {
    return 'imageCount';
  }

  if (IMAGE_UNIT_SET.has(fieldLower)) {
    if (hasQty) {
      return 'imageCount';
    }
    if (finding.kind === 'asset' || finding.owner === 'client') {
      return 'imageSupply';
    }
    return 'images';
  }

  const canonical = canonicalizeFieldName(finding.field);
  if (isQuestionField(canonical)) {
    if (canonical === 'images' && hasQty) {
      return 'imageCount';
    }
    return canonical;
  }

  const mapped = FIELD_TO_QUESTION_MAP[fieldLower];
  if (mapped !== undefined) {
    return mapped;
  }

  if (finding.kind === 'date') {
    return 'launchDate';
  }
  if (finding.kind === 'budget') {
    return 'budget';
  }

  const subjectLower = finding.subject.trim().toLowerCase();
  if (/\b(?:banner|banners|image|images|photo|photos)\b/.test(subjectLower)) {
    if (hasQty) {
      return 'imageCount';
    }
    if (finding.kind === 'asset' || finding.owner === 'client') {
      return 'imageSupply';
    }
    return 'images';
  }

  return 'launchScope';
}

function getAvailableProjectSources(project: Project): readonly Source[] {
  const sources: Source[] = [];
  if (project.activeRequest !== null) {
    sources.push(project.activeRequest);
  }
  if (project.reply !== null) {
    sources.push(project.reply);
  }
  return sources;
}

function collectTransitivelyInvalidatedIds(
  rootFindingId: string,
  project: Project,
): readonly string[] {
  const validFindingIds = new Set(project.findings.map((f) => f.findingId));
  const dependentsByUpstream = new Map<string, string[]>();

  for (const [decisionFindingId, decision] of Object.entries(project.decisions)) {
    if (!validFindingIds.has(decisionFindingId)) {
      continue;
    }
    for (const upstreamId of decision.dependencyIds) {
      const list = dependentsByUpstream.get(upstreamId);
      if (list !== undefined) {
        list.push(decisionFindingId);
      } else {
        dependentsByUpstream.set(upstreamId, [decisionFindingId]);
      }
    }
  }

  const visited = new Set<string>([rootFindingId]);
  const invalidated: string[] = [rootFindingId];
  const queue: string[] = [rootFindingId];

  while (queue.length > 0) {
    const currentId = queue.shift();
    if (currentId === undefined) {
      continue;
    }
    const dependents = dependentsByUpstream.get(currentId);
    if (dependents === undefined) {
      continue;
    }
    for (const depId of dependents) {
      if (!visited.has(depId)) {
        visited.add(depId);
        invalidated.push(depId);
        queue.push(depId);
      }
    }
  }

  return invalidated;
}

function defaultPendingDecision(findingId: string, reviewedRevision: number): ReviewDecision {
  return {
    findingId,
    reviewedRevision,
    acceptState: 'Pending',
    agreementState: 'Unverified',
    conflictEvidence: [],
    dependencyIds: [],
  };
}

/**
 * Evaluates a proposed edit to a Finding against AT08 and targeted dependency
 * invalidation rules. Pure: never mutates the input Project, Finding,
 * ReviewDecision, or Source objects.
 */
export function evaluateMaterialEdit(input: MaterialEditInput): MaterialEditResult {
  const { project, findingId, proposed, newEvidence } = input;
  const current = project.findings.find((f) => f.findingId === findingId);
  if (current === undefined) {
    throw new Error(`Finding "${findingId}" not found in project "${project.projectId}".`);
  }

  const prevDecision = project.decisions[current.findingId];
  const isMaterial = isMaterialFindingChange(current, proposed);

  if (!isMaterial) {
    const preservedFindingIds = project.findings
      .filter((f) => f.findingId !== current.findingId)
      .map((f) => f.findingId);

    return {
      isMaterial: false,
      updatedFinding: current,
      updatedDecision:
        prevDecision ?? defaultPendingDecision(current.findingId, current.findingRevision),
      invalidatedFindingIds: [],
      preservedFindingIds,
      reopenedDecisions: [],
    };
  }

  const availableSources = getAvailableProjectSources(project);
  const hasValidNewEvidence =
    newEvidence !== undefined &&
    newEvidence.length > 0 &&
    proposed.evidenceStatus !== 'Missing' &&
    newEvidence.every((ev) =>
      availableSources.some((src) => verifyEvidenceOnSource(ev, src).valid),
    );

  const nextRevision = current.findingRevision + 1;
  const nextSubject =
    proposed.subject !== undefined ? proposed.subject.trim() : current.subject;
  const nextField =
    proposed.field !== undefined ? proposed.field.trim() : current.field;
  const nextKind = proposed.kind !== undefined ? proposed.kind : current.kind;
  const nextValue =
    proposed.value !== undefined ? proposed.value.trim() : current.value;
  const nextUnit =
    proposed.unit !== undefined
      ? proposed.unit === null
        ? null
        : proposed.unit.trim()
      : current.unit;
  const nextOwner = proposed.owner !== undefined ? proposed.owner : current.owner;
  const nextRelease =
    proposed.release !== undefined ? proposed.release : current.release;
  const nextCondition =
    proposed.condition !== undefined
      ? proposed.condition === null
        ? null
        : proposed.condition.trim()
      : current.condition;

  let nextEvidenceStatus: Finding['evidenceStatus'];
  let nextEvidence: readonly Evidence[];
  let nextPriorSupportedValue: string | null;

  if (hasValidNewEvidence) {
    nextEvidence = [...newEvidence];
    nextEvidenceStatus = proposed.evidenceStatus ?? 'Confirmed';
    nextPriorSupportedValue = current.priorSupportedValue ?? current.value;
  } else {
    nextEvidence = current.evidence.length > 0 ? [...current.evidence] : [];
    nextPriorSupportedValue =
      current.evidenceStatus === 'Confirmed'
        ? current.value
        : (current.priorSupportedValue ?? null);
    if (current.evidence.length === 0 && proposed.evidenceStatus === 'Missing') {
      nextEvidenceStatus = 'Missing';
    } else {
      nextEvidenceStatus = 'Unclear';
    }
  }

  const updatedFinding: Finding = {
    findingId: current.findingId,
    findingRevision: nextRevision,
    field: nextField,
    subject: nextSubject,
    kind: nextKind,
    value: nextValue,
    unit: nextUnit,
    owner: nextOwner,
    release: nextRelease,
    condition: nextCondition,
    evidenceStatus: nextEvidenceStatus,
    evidence: nextEvidence,
    priorSupportedValue: nextPriorSupportedValue,
  };

  const invalidatedFindingIds = collectTransitivelyInvalidatedIds(
    current.findingId,
    project,
  );
  const invalidatedSet = new Set(invalidatedFindingIds);

  const preservedFindingIds = project.findings
    .filter((f) => !invalidatedSet.has(f.findingId))
    .map((f) => f.findingId);

  const affectedFindingRevisions: Record<string, number> = {};
  for (const id of invalidatedFindingIds) {
    if (id === current.findingId) {
      affectedFindingRevisions[id] = nextRevision;
    } else {
      const depFinding = project.findings.find((f) => f.findingId === id);
      if (depFinding !== undefined) {
        affectedFindingRevisions[id] = depFinding.findingRevision;
      }
    }
  }

  const possibleFeeChange =
    nextValue !== current.value.trim() ||
    hasQuantityChange(current.value, nextValue) ||
    nullableStringsDiffer(current.unit, nextUnit) ||
    nextOwner !== current.owner ||
    nextRelease !== current.release ||
    nullableStringsDiffer(current.condition, nextCondition) ||
    nextKind !== current.kind ||
    nextField !== current.field.trim();

  const hasConflict =
    Boolean(prevDecision && prevDecision.acceptState === 'Accepted') ||
    !hasValidNewEvidence;

  const updatedDecision: ReviewDecision = {
    findingId: current.findingId,
    reviewedRevision: nextRevision,
    acceptState: 'Pending',
    agreementState: 'Unverified',
    conflictEvidence: prevDecision ? [...prevDecision.conflictEvidence] : [],
    dependencyIds: prevDecision ? [...prevDecision.dependencyIds] : [],
  };

  const reopenedField = mapFindingFieldToQuestionField(updatedFinding);
  const decisionSourceId =
    updatedFinding.evidence[0]?.sourceId ??
    current.evidence[0]?.sourceId ??
    project.activeRequest?.sourceId ??
    project.projectId;

  const baseDecisionId = `d-${slugifyDecisionPart(decisionSourceId)}-${slugifyDecisionPart(reopenedField)}-${slugifyDecisionPart(updatedFinding.subject)}-${slugifyDecisionPart(updatedFinding.release)}`;
  const existingDecisionIds = new Set(
    project.openDecisions.map((d) => d.decisionId),
  );
  let decisionId = baseDecisionId;
  let suffix = 2;
  while (existingDecisionIds.has(decisionId)) {
    decisionId = `${baseDecisionId}-${suffix}`;
    suffix += 1;
  }

  const reopenedDecision: OpenDecision = {
    decisionId,
    affectedFindingIds: invalidatedFindingIds,
    affectedFindingRevisions,
    field: reopenedField,
    subject: updatedFinding.subject,
    release: updatedFinding.release,
    hasConflict,
    possibleFeeChange,
    sourceOrder: null,
  };

  return {
    isMaterial: true,
    updatedFinding,
    updatedDecision,
    invalidatedFindingIds,
    preservedFindingIds,
    reopenedDecisions: [reopenedDecision],
  };
}

/**
 * Rechecks all findings referencing `updatedSource.sourceId` after the source
 * text is edited. Findings with broken or ambiguous evidence are placed in
 * `affectedFindingIds`; unaffected findings stay in `preservedFindingIds`.
 */
export function recheckFindingsAfterSourceEdit(
  findings: readonly Finding[],
  updatedSource: Source,
): FindingsSourceRecheckResult {
  const results: FindingSourceRecheck[] = [];
  const affectedFindingIds: string[] = [];
  const preservedFindingIds: string[] = [];

  for (const finding of findings) {
    let affected = false;
    for (const ev of finding.evidence) {
      if (ev.sourceId !== updatedSource.sourceId) {
        continue;
      }
      const recheck = recheckEvidenceAfterSourceEdit(ev, updatedSource);
      results.push({ findingId: finding.findingId, recheck });
      if (recheck.status === 'broken' || recheck.status === 'ambiguous') {
        affected = true;
      }
    }

    if (affected) {
      affectedFindingIds.push(finding.findingId);
    } else {
      preservedFindingIds.push(finding.findingId);
    }
  }

  return { results, affectedFindingIds, preservedFindingIds };
}

/**
 * Validates AT04 evidence integrity for a Finding against the supplied Sources.
 */
export function validateEvidenceIntegrity(
  finding: Finding,
  sources: readonly Source[],
): EvidenceIntegrityResult {
  const issues: string[] = [];

  if (finding.evidenceStatus === 'Missing' && finding.evidence.length > 0) {
    issues.push('missing_finding_has_evidence');
  }

  if (finding.evidenceStatus === 'Confirmed' && finding.evidence.length === 0) {
    issues.push('confirmed_finding_missing_evidence');
  }

  const sourceById = new Map(sources.map((src) => [src.sourceId, src]));
  for (let i = 0; i < finding.evidence.length; i += 1) {
    const ev = finding.evidence[i];
    if (ev === undefined) {
      continue;
    }
    const source = sourceById.get(ev.sourceId);
    if (source === undefined) {
      issues.push(`unknown_source:${ev.sourceId}`);
      continue;
    }
    const verification = verifyEvidenceOnSource(ev, source);
    if (!verification.valid) {
      issues.push(`evidence_${i}_${verification.reason}`);
    }
  }

  const hasExplicitCondition =
    finding.condition !== null && finding.condition.trim().length > 0;
  const mustBeIneligible =
    finding.kind === 'exclusion' ||
    finding.kind === 'fact' ||
    finding.kind === 'asset' ||
    finding.owner === 'client' ||
    finding.evidenceStatus === 'Missing' ||
    finding.evidenceStatus === 'Unclear' ||
    hasExplicitCondition ||
    (finding.evidence.length === 0 && finding.evidenceStatus !== 'Confirmed');

  if (mustBeIneligible && isAcceptanceEligible(finding)) {
    issues.push('ineligible_finding_marked_acceptable');
  }

  return {
    valid: issues.length === 0,
    issues,
  };
}

/**
 * AT05 conditional wording guard: flags findings with an explicit condition,
 * hedging/conditional phrasing (unless, only if, if approved, maybe, might,
 * later, etc.), or Unclear evidence status so they cannot silently convert
 * into confirmed promises.
 */
export function checkConditionalGuard(finding: Finding): ConditionalGuardResult {
  const reasons: string[] = [];
  let isConditional = false;

  if (finding.condition !== null && finding.condition.trim().length > 0) {
    isConditional = true;
    reasons.push(`Explicit condition: "${finding.condition.trim()}"`);
  }

  const textsToScan = [
    finding.value,
    ...finding.evidence.map((ev) => ev.quote),
  ];
  const matchedLabels = new Set<string>();
  for (const text of textsToScan) {
    for (const pattern of CONDITIONAL_PATTERNS) {
      if (pattern.regex.test(text)) {
        matchedLabels.add(pattern.label);
      }
    }
  }

  if (matchedLabels.size > 0) {
    isConditional = true;
    reasons.push(`Conditional wording detected: ${[...matchedLabels].join(', ')}`);
  }

  const unclearStatus = finding.evidenceStatus === 'Unclear';
  if (unclearStatus && !isConditional) {
    reasons.push('Evidence status is Unclear; cannot be accepted as a confirmed promise.');
  }

  const blocksAcceptance = isConditional || unclearStatus;
  return {
    isConditional,
    blocksAcceptance,
    reason: reasons.length > 0 ? reasons.join(' ') : null,
  };
}
