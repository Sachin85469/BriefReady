/**
 * Shared internal types and allowlists for Sachin's browser-side analysis module.
 * All public project contracts come from '../contracts'.
 */

import type {
  Clause,
  Evidence,
  Finding,
  OpenDecision,
  Project,
  ReplyChangeItem,
  ReviewDecision,
  Source,
} from '../contracts';
import { fieldOrder, type QuestionField } from '../questions/questionBank';

/**
 * Only these four deterministic check names may be executed or accepted
 * from AI suggestion payloads.
 */
export const ALLOWED_CHECKS = [
  'check_domain',
  'check_ownership',
  'check_conflict',
  'check_scope',
] as const;

export type AllowedCheckName = (typeof ALLOWED_CHECKS)[number];

/**
 * Allowlist of field names permitted on AI suggestions.
 * Includes every QuestionField key from Kalpak's questionBank.ts plus the
 * documented shorthand/space-separated field aliases used by fixtures and
 * contract examples (e.g., B1 rev 2 "order history").
 */
export const ALLOWED_AI_FIELDS = [
  ...fieldOrder,
  'website',
  'access',
  'payments',
  'orderHistory',
  'order history',
] as const;

export type AllowedAiField = (typeof ALLOWED_AI_FIELDS)[number];

const QUESTION_FIELD_SET: ReadonlySet<string> = new Set<string>(fieldOrder);
const QUESTION_FIELD_LOWER_MAP: ReadonlyMap<string, QuestionField> = new Map(
  fieldOrder.map((key) => [key.toLowerCase(), key]),
);
const ALLOWED_AI_FIELD_SET: ReadonlySet<string> = new Set<string>(ALLOWED_AI_FIELDS);

const FIELD_ALIAS_MAP: Readonly<Record<string, QuestionField>> = {
  'order history': 'orderScope',
  orderhistory: 'orderScope',
  order_history: 'orderScope',
  'order-history': 'orderScope',
  website: 'launchScope',
  access: 'accessTiming',
  payments: 'featureScope',
  licenses: 'licences',
  'launch date': 'launchDate',
  launch_date: 'launchDate',
  'launch scope': 'launchScope',
  launch_scope: 'launchScope',
  'feature scope': 'featureScope',
  feature_scope: 'featureScope',
  'access timing': 'accessTiming',
  access_timing: 'accessTiming',
  'order scope': 'orderScope',
  order_scope: 'orderScope',
  'image count': 'imageCount',
  image_count: 'imageCount',
  'image supply': 'imageSupply',
  image_supply: 'imageSupply',
  'budget and revisions': 'budgetAndRevisions',
  budget_and_revisions: 'budgetAndRevisions',
  'hosting and copy': 'hostingAndCopy',
  hosting_and_copy: 'hostingAndCopy',
  'sign off': 'signOff',
  'sign-off': 'signOff',
  sign_off: 'signOff',
  'acceptance criteria': 'acceptanceCriteria',
  acceptance_criteria: 'acceptanceCriteria',
};

export function isQuestionField(field: string): field is QuestionField {
  return QUESTION_FIELD_SET.has(field);
}

/**
 * Strict, case-sensitive membership check against ALLOWED_AI_FIELDS (exact
 * QuestionField keys plus documented aliases like "order history").
 * Use canonicalizeFieldName to normalize casing/whitespace/aliases.
 */
export function isAllowedAiField(field: string): field is AllowedAiField {
  return ALLOWED_AI_FIELD_SET.has(field);
}

/**
 * Normalizes a field label or AI alias to a canonical QuestionField key when
 * recognized (e.g. "order history" -> "orderScope", "website" -> "launchScope").
 * Unrecognized values are returned trimmed and lowercased so callers never throw.
 * OpenDecision.field should always use canonical QuestionField keys.
 */
export function canonicalizeFieldName(field: string): string {
  const collapsed = field.trim().replace(/\s+/g, ' ');
  if (QUESTION_FIELD_SET.has(collapsed)) {
    return collapsed;
  }
  const lower = collapsed.toLowerCase();
  const alias = Object.prototype.hasOwnProperty.call(FIELD_ALIAS_MAP, lower)
    ? FIELD_ALIAS_MAP[lower]
    : undefined;
  if (alias !== undefined) {
    return alias;
  }
  const exactInsensitive = QUESTION_FIELD_LOWER_MAP.get(lower);
  if (exactInsensitive !== undefined) {
    return exactInsensitive;
  }
  return lower;
}

export interface SourceIndex {
  readonly source: Source;
  readonly clauses: readonly Clause[];
}

export interface NormalizedTextMap {
  readonly normalized: string;
  readonly toOriginalStart: readonly number[];
  readonly toOriginalEnd: readonly number[];
}

export interface TextOccurrence {
  readonly start: number;
  readonly end: number;
  readonly quote: string;
}

export interface EvidenceVerificationResult {
  readonly valid: boolean;
  readonly reason:
    | 'ok'
    | 'source_id_mismatch'
    | 'source_revision_mismatch'
    | 'out_of_bounds'
    | 'quote_mismatch'
    | 'empty_quote';
  readonly expectedSlice?: string;
}

export interface SourceRecheckResult {
  readonly status: 'preserved' | 'broken' | 'ambiguous';
  readonly originalEvidence: Evidence;
  readonly candidateEvidence?: Evidence;
  readonly candidateCount: number;
}

export interface MaterialEditInput {
  readonly project: Project;
  readonly findingId: string;
  readonly proposed: Partial<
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
  readonly newEvidence?: readonly Evidence[];
}

export interface MaterialEditResult {
  readonly isMaterial: boolean;
  readonly updatedFinding: Finding;
  readonly updatedDecision: ReviewDecision;
  readonly invalidatedFindingIds: readonly string[];
  readonly preservedFindingIds: readonly string[];
  readonly reopenedDecisions: readonly OpenDecision[];
}

export interface RequestAnalysisResult {
  readonly clauses: readonly Clause[];
  readonly findings: readonly Finding[];
  readonly openDecisions: readonly OpenDecision[];
  readonly checksExecuted: readonly AllowedCheckName[];
  readonly unmatchedClauseIds: readonly string[];
}

export type BaselineKind = 'sent_snapshot' | 'last_copy' | 'no_previous_copy';

export interface ReplyComparisonResult {
  readonly baselineKind: BaselineKind;
  readonly baselineWarning: string | null;
  readonly clauses: readonly Clause[];
  readonly changes: readonly ReplyChangeItem[];
  readonly findings: readonly Finding[];
  readonly updatedFindings: readonly Finding[];
  readonly openDecisions: readonly OpenDecision[];
  readonly invalidatedFindingIds: readonly string[];
  readonly preservedFindingIds: readonly string[];
  readonly checksExecuted: readonly AllowedCheckName[];
  readonly isBareAcknowledgement: boolean;
}

export interface MaskSegment {
  readonly maskedStart: number;
  readonly maskedEnd: number;
  readonly originalStart: number;
  readonly originalEnd: number;
  readonly placeholder: string;
}

export interface MaskMap {
  readonly sourceId: string;
  readonly sourceRevision: number;
  readonly maskRevision: number;
  readonly originalText: string;
  readonly maskedText: string;
  readonly segments: readonly MaskSegment[];
}

export type SuggestionValidationReason =
  | 'ok'
  | 'project_mismatch'
  | 'request_mismatch'
  | 'permission_not_granted'
  | 'draft_revision_stale'
  | 'source_revision_stale'
  | 'mask_revision_stale'
  | 'target_finding_revision_stale'
  | 'disallowed_tool'
  | 'disallowed_field'
  | 'clause_not_permitted'
  | 'clause_not_found'
  | 'empty_quote'
  | 'quote_too_long'
  | 'quote_not_found_in_masked'
  | 'quote_ambiguous_in_masked'
  | 'quote_range_mismatch'
  | 'quote_overlaps_mask'
  | 'original_mapping_failed'
  | 'original_slice_mismatch'
  | 'duplicate_finding'
  | 'local_guard_rejected';

export interface SuggestionValidationResult {
  readonly valid: boolean;
  readonly reason: SuggestionValidationReason;
  readonly detail: string;
  readonly mappedEvidence?: Evidence;
  readonly candidateFinding?: Finding;
}

export interface SimulatedHandoffPack<T> {
  readonly simulated: true;
  readonly label: string;
  readonly items: T;
}
