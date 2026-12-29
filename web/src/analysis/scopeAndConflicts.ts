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

const NUMBER_WORDS: Readonly<Record<string, number>> = {
  zero: 0,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  thirteen: 13,
  fourteen: 14,
  fifteen: 15,
  sixteen: 16,
  seventeen: 17,
  eighteen: 18,
  nineteen: 19,
  twenty: 20,
  thirty: 30,
  forty: 40,
  fifty: 50,
  sixty: 60,
  seventy: 70,
  eighty: 80,
  ninety: 90,
};

const SCALE_WORDS: Readonly<Record<string, number>> = {
  hundred: 100,
  thousand: 1000,
};

const DIGIT_QUANTITY_PATTERN = /\b(\d+(?:,\d{2,3})+|\d+)(?:\.(\d+))?\b/;
const WORD_TOKEN_PATTERN = /[a-z]+/gi;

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
  { label: 'later', regex: /\blater\b/i },
];

/**
 * Extracts a numeric quantity from digits (e.g., "2 banner images" -> 2,
 * "1,200 images" -> 1200) or English cardinal words (e.g., "ten banners" -> 10,
 * "twenty-five images" -> 25). Returns null when no quantity is present.
 */
export function extractNumericQuantity(value: string): number | null {
  const digitMatch = DIGIT_QUANTITY_PATTERN.exec(value);
  if (digitMatch !== null && digitMatch[1] !== undefined) {
    const integerPart = digitMatch[1].replace(/,/g, '');
    const raw =
      digitMatch[2] !== undefined ? `${integerPart}.${digitMatch[2]}` : integerPart;
    const parsed = Number(raw);
    if (Number.isFinite(parsed)) {
      return parsed;
    }
  }

  // Scan contiguous English number-word tokens (supporting hyphens and "and").
  const matches = [...value.matchAll(WORD_TOKEN_PATTERN)];
  let i = 0;
  while (i < matches.length) {
    const rawToken = matches[i]?.[0];
    const token = rawToken?.toLowerCase();
    if (token === undefined) {
      i += 1;
      continue;
    }

    const startValue = NUMBER_WORDS[token];
    const startScale = SCALE_WORDS[token];
    if (startValue === undefined && startScale === undefined) {
      i += 1;
      continue;
    }

    let total = 0;
    let current = 0;
    let j = i;
    while (j < matches.length) {
      const m = matches[j];
      const w = m?.[0]?.toLowerCase();
      if (w === undefined) {
        break;
      }

      if (j > i) {
        const prev = matches[j - 1];
        const prevEnd = (prev?.index ?? 0) + (prev?.[0]?.length ?? 0);
        const gap = value.slice(prevEnd, m?.index ?? prevEnd);
        if (!/^[\s\-\u2013\u2014]+$/.test(gap)) {
          break;
        }
      }

      if (w === 'and' && j > i && (total > 0 || current > 0)) {
        const nextWord = matches[j + 1]?.[0]?.toLowerCase();
        if (nextWord !== undefined && NUMBER_WORDS[nextWord] !== undefined) {
          j += 1;
          continue;
        }
        break;
      }

      const num = NUMBER_WORDS[w];
      if (num !== undefined) {
        current += num;
        j += 1;
        continue;
      }

      const scale = SCALE_WORDS[w];
      if (scale !== undefined) {
        if (scale === 100) {
          current = (current === 0 ? 1 : current) * 100;
        } else {
          total += (current === 0 ? 1 : current) * scale;
          current = 0;
        }
        j += 1;
        continue;
      }

      break;
    }

    return total + current;
  }

  return null;
}

/**
 * Returns true when the extracted numeric quantity differs between two strings,
 * including transitions between an unspecified quantity (null) and an explicit one.
 */
export function hasQuantityChange(a: string, b: string): boolean {
  const qa = extractNumericQuantity(a);
  const qb = extractNumericQuantity(b);
  return qa !== qb;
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

  const reopenedDecision: OpenDecision = {
    decisionId: `dec-edit-${current.findingId}-rev${nextRevision}`,
    affectedFindingIds: invalidatedFindingIds,
    affectedFindingRevisions,
    field: mapFindingFieldToQuestionField(updatedFinding),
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

  const mustBeIneligible =
    finding.kind === 'exclusion' ||
    finding.kind === 'fact' ||
    finding.kind === 'asset' ||
    finding.owner === 'client' ||
    finding.evidenceStatus === 'Missing';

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
