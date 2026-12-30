/**
 * Shared contract v2 types grounded in 02 Architecture and contracts.md.
 * Owned by Khushi (web/src/contracts/). Propose contract changes with a
 * failing public example before renaming or removing fields.
 */

export const MAX_REQUEST_LENGTH = 20_000;

export type SourceKind = 'request' | 'reply';

export type EvidenceStatus = 'Confirmed' | 'Unclear' | 'Missing';

export type FindingKind =
  | 'deliverable'
  | 'exclusion'
  | 'fact'
  | 'asset'
  | 'constraint'
  | 'budget'
  | 'date';

export type OwnerParty = 'freelancer' | 'client' | 'unknown';

export type ReleaseScope = 'launch' | 'later' | 'unknown';

export type AcceptState = 'Pending' | 'Accepted' | 'Declined' | 'Deferred';

export type AgreementState = 'Unverified' | 'Agreed';

export type AnalysisMode = 'empty' | 'sample_fixture' | 'unanalysed_live_input';

export type OutputTab = 'brief' | 'checklist' | 'questions';

export type ApiStatus =
  | 'unavailable'
  | 'idle'
  | 'pending'
  | 'timeout'
  | 'rate_limited'
  | 'refused'
  | 'error';

export interface SuggestedFinding {
  readonly suggestionId: string;
  readonly requestId: string;
  readonly projectId: string;
  readonly draftRevision: number;
  readonly sourceId: string;
  readonly sourceRevision: number;
  readonly maskRevision: number;
  readonly clauseId: string;
  readonly toolName: 'check_domain' | 'check_ownership' | 'check_conflict' | 'check_scope';
  readonly field: string;
  readonly quote: string;
  readonly start: number;
  readonly end: number;
  readonly note: string;
}

export interface ReplyChangeItem {
  readonly changeId: string;
  readonly field: string;
  readonly subject: string;
  readonly kind: 'added' | 'changed' | 'removed' | 'conflict' | 'unresolved';
  readonly sentValue: string | null;
  readonly currentDraftValue: string | null;
  readonly replyQuote: string | null;
  readonly evidence: Evidence | null;
  readonly linkedFindingId: string | null;
  readonly resolution: 'open' | 'resolved' | 'deferred';
  readonly choice?: 'original' | 'reply';
}

export interface OutputBundle {
  readonly draftRevision: number;
  readonly sourceLabel: 'supplied_preview' | 'mansi_formatter';
  readonly brief: string;
  readonly checklist: string;
  readonly questions: string;
}

export interface Source {
  readonly sourceId: string;
  readonly kind: SourceKind;
  readonly sourceRevision: number;
  readonly originalText: string;
}

export interface Clause {
  readonly sourceId: string;
  readonly sourceRevision: number;
  readonly clauseId: string;
  readonly displayLabel: string;
  /** Zero-based inclusive UTF-16 offset into parent Source.originalText */
  readonly start: number;
  /** Zero-based exclusive UTF-16 offset into parent Source.originalText */
  readonly end: number;
  readonly text: string;
}

export interface Evidence {
  readonly sourceId: string;
  readonly sourceRevision: number;
  readonly clauseId: string;
  readonly start: number;
  readonly end: number;
  readonly quote: string;
}

export interface Finding {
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
  /** Empty array when evidenceStatus is 'Missing' — never invent quotes. */
  readonly evidence: readonly Evidence[];
  readonly priorSupportedValue: string | null;
}

export interface OpenDecision {
  /** Specific wording approved with a full-request analysis, before any user edits. */
  readonly suggestedQuestion?: string;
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

export interface ReviewDecision {
  readonly findingId: string;
  readonly reviewedRevision: number;
  readonly acceptState: AcceptState;
  readonly agreementState: AgreementState;
  readonly conflictEvidence: readonly Evidence[];
  readonly dependencyIds: readonly string[];
}

export interface Question {
  readonly questionId: string;
  readonly affectedDecisionIds: readonly string[];
  readonly release: ReleaseScope;
  readonly priorityGroup: string;
  readonly wording: string;
  readonly selected: boolean;
  readonly reviewedRevision: number;
}

export interface Snapshot {
  readonly snapshotId: string;
  readonly projectId: string;
  readonly draftRevision: number;
  readonly sourceRevisions: Readonly<Record<string, number>>;
  readonly exactClientText: string;
  readonly reviewedFieldValues: Readonly<Record<string, string>>;
  readonly decisions: readonly ReviewDecision[];
  readonly copyMethod: 'clipboard' | 'manual_confirmed';
  readonly createdAtIso: string;
}

export interface AiRequest {
  readonly requestId: string;
  readonly projectId: string;
  readonly draftRevision: number;
  readonly sourceRevisions: Readonly<Record<string, number>>;
  readonly maskRevision: number;
  readonly permittedClauseIds: readonly string[];
  readonly targetFindingRevisions: Readonly<Record<string, number>>;
  readonly permissionState: 'ungranted' | 'granted' | 'revoked';
}

export interface Project {
  readonly projectId: string;
  readonly draftRevision: number;
  readonly activeRequest: Source | null;
  readonly clauses: readonly Clause[];
  readonly reply: Source | null;
  readonly findings: readonly Finding[];
  readonly openDecisions: readonly OpenDecision[];
  readonly decisions: Readonly<Record<string, ReviewDecision>>;
  readonly questions: readonly Question[];
  readonly lastCopy: Snapshot | null;
  readonly sentCopy: Snapshot | null;
  /** Optional in v1 recovery files written before comparisons were saved. */
  readonly replyChanges?: readonly ReplyChangeItem[];
}

/**
 * Only supported, current, freelancer-owned deliverables (never exclusions,
 * facts, client-supplied assets, or missing items) are eligible for task acceptance.
 */
export function isAcceptanceEligible(finding: Finding): boolean {
  return (
    finding.kind === 'deliverable' &&
    finding.owner === 'freelancer' &&
    finding.evidenceStatus !== 'Missing'
  );
}
