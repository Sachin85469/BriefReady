/**
 * Strict allowlist serializer and untrusted JSON recovery validator.
 * Owned by Mansi Sharad Bhise (web/src/recovery/).
 */
import {
  MAX_REQUEST_LENGTH,
  isAcceptanceEligible,
  type AcceptState,
  type AgreementState,
  type Clause,
  type Evidence,
  type EvidenceStatus,
  type Finding,
  type FindingKind,
  type OpenDecision,
  type OwnerParty,
  type Project,
  type ReplyChangeItem,
  type Question,
  type ReleaseScope,
  type ReviewDecision,
  type Snapshot,
  type Source,
  type SourceKind,
} from '../contracts';
import type { RecoveryImportResult } from '../app/integration/adapters';
import {
  FORBIDDEN_RECOVERY_KEYS,
  MAX_RECOVERY_FILE_BYTES,
  MAX_RECOVERY_ID_LENGTH,
  MAX_RECOVERY_QUESTION_ID_LENGTH,
  MAX_SNAPSHOT_TEXT_LENGTH,
  PROTOTYPE_POLLUTION_KEYS,
  RECOVERY_SCHEMA_VERSION,
  type RecoveryCallCounts,
  type RecoveryHistoryEntry,
  type RecoveryImportDetailedResult,
  type RecoveryMetadata,
  type RecoveryValidationIssue,
  type SavedProjectEnvelope,
  type SerializeRecoveryOptions,
} from './schema';

const MAX_SCAN_DEPTH = 64;
const MAX_ISSUES = 50;
const MAX_ERROR_KEY_LENGTH = 64;

const PROTOTYPE_KEY_SET: ReadonlySet<string> = new Set(PROTOTYPE_POLLUTION_KEYS);

const RESERVED_ID_VALUES: ReadonlySet<string> = new Set([
  ...PROTOTYPE_POLLUTION_KEYS,
  'toString',
  'valueOf',
  'hasOwnProperty',
  'isPrototypeOf',
  'propertyIsEnumerable',
  'toLocaleString',
]);

const EXTRA_INVISIBLE_CHARS_SOURCE =
  '\\u034F\\u115F\\u1160\\u17B4\\u17B5\\u180E\\u200B\\u2060\\u2800\\u3164\\uFEFF';

const CONTROL_OR_BIDI_CHARS_SOURCE =
  '\\u0000-\\u001F\\u007F-\\u009F\\u061C\\u200E\\u200F\\u2028\\u2029\\u202A-\\u202E\\u2066-\\u2069';

const INVISIBLE_FORMAT_AND_SEPARATOR_RE = new RegExp(
  `[\\s._\\-\\p{Cf}${CONTROL_OR_BIDI_CHARS_SOURCE}${EXTRA_INVISIBLE_CHARS_SOURCE}]+`,
  'gu'
);

const CONTROL_OR_BIDI_RE = new RegExp(
  `[${CONTROL_OR_BIDI_CHARS_SOURCE}${EXTRA_INVISIBLE_CHARS_SOURCE}]`
);

const CONTROL_OR_BIDI_GLOBAL_RE = new RegExp(
  `[${CONTROL_OR_BIDI_CHARS_SOURCE}${EXTRA_INVISIBLE_CHARS_SOURCE}]+`,
  'g'
);

const WINDOWS_RESERVED_NAME_RE =
  /^(?:CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:\..*)?$/i;

const WINDOWS_INVALID_FILENAME_CHARS_RE = /[:*?"<>|]/;

const NORMALIZED_FORBIDDEN_KEY_SET: ReadonlySet<string> = new Set(
  FORBIDDEN_RECOVERY_KEYS.map(normalizeKeyName)
);

const FINDING_KIND_SET: ReadonlySet<FindingKind> = new Set<FindingKind>([
  'deliverable',
  'exclusion',
  'fact',
  'asset',
  'constraint',
  'budget',
  'date',
]);

const OWNER_PARTY_SET: ReadonlySet<OwnerParty> = new Set<OwnerParty>([
  'freelancer',
  'client',
  'unknown',
]);

const RELEASE_SCOPE_SET: ReadonlySet<ReleaseScope> = new Set<ReleaseScope>([
  'launch',
  'later',
  'unknown',
]);

const EVIDENCE_STATUS_SET: ReadonlySet<EvidenceStatus> = new Set<EvidenceStatus>([
  'Confirmed',
  'Unclear',
  'Missing',
]);

const ACCEPT_STATE_SET: ReadonlySet<AcceptState> = new Set<AcceptState>([
  'Pending',
  'Accepted',
  'Declined',
  'Deferred',
]);

const AGREEMENT_STATE_SET: ReadonlySet<AgreementState> = new Set<AgreementState>([
  'Unverified',
  'Agreed',
]);

const COPY_METHOD_SET: ReadonlySet<Snapshot['copyMethod']> = new Set<
  Snapshot['copyMethod']
>(['clipboard', 'manual_confirmed']);

const ISO_TIMESTAMP_PATTERN =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d{1,9})?(?:Z|([+-])(\d{2}):(\d{2}))$/;

const textEncoder = new TextEncoder();

function normalizeKeyName(key: string): string {
  return key.toLowerCase().replace(INVISIBLE_FORMAT_AND_SEPARATOR_RE, '');
}

function sanitizeForMessage(raw: string): string {
  return raw.replace(CONTROL_OR_BIDI_GLOBAL_RE, '');
}

function formatKeyForMessage(raw: string): string {
  const clean = sanitizeForMessage(raw);
  return clean.length > MAX_ERROR_KEY_LENGTH
    ? clean.slice(0, MAX_ERROR_KEY_LENGTH)
    : clean;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function normalizeZero(value: number): number {
  return value === 0 ? 0 : value;
}

function isForbiddenKey(key: string): boolean {
  return NORMALIZED_FORBIDDEN_KEY_SET.has(normalizeKeyName(key));
}

function isUnsafeKey(key: string): boolean {
  return RESERVED_ID_VALUES.has(key) || isForbiddenKey(key);
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return false;
  }
  const proto: unknown = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function setSafeProperty<T>(
  target: Record<string, T>,
  key: string,
  value: T
): void {
  if (PROTOTYPE_KEY_SET.has(key)) return;
  Object.defineProperty(target, key, {
    value,
    enumerable: true,
    writable: true,
    configurable: true,
  });
}

function isValidIsoTimestamp(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const match = ISO_TIMESTAMP_PATTERN.exec(value);
  if (!match) return false;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const second = Number(match[6]);
  const offsetSign = match[7];
  const offsetHour = match[8] ? Number(match[8]) : 0;
  const offsetMinute = match[9] ? Number(match[9]) : 0;

  if (month < 1 || month > 12) return false;
  if (hour > 23 || minute > 59 || second > 59) return false;
  if (offsetSign !== undefined && (offsetHour > 23 || offsetMinute > 59)) {
    return false;
  }

  const checkUtc = new Date(0);
  checkUtc.setUTCFullYear(year, month - 1, day);
  checkUtc.setUTCHours(hour, minute, second, 0);
  if (
    checkUtc.getUTCFullYear() !== year ||
    checkUtc.getUTCMonth() !== month - 1 ||
    checkUtc.getUTCDate() !== day
  ) {
    return false;
  }

  return !Number.isNaN(Date.parse(value));
}

function isNonNegativeSafeInt(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

function isPositiveSafeInt(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 1;
}

function isBoundedNonEmptyString(
  value: unknown,
  maxLength = MAX_RECOVERY_ID_LENGTH
): value is string {
  return (
    typeof value === 'string' &&
    value.replace(CONTROL_OR_BIDI_GLOBAL_RE, '').trim().length > 0 &&
    value.length <= maxLength &&
    !hasUnpairedSurrogate(value)
  );
}

function isSafeIdString(
  value: unknown,
  maxLength = MAX_RECOVERY_ID_LENGTH
): value is string {
  return (
    isBoundedNonEmptyString(value, maxLength) &&
    value === value.trim() &&
    !CONTROL_OR_BIDI_RE.test(value) &&
    !RESERVED_ID_VALUES.has(value)
  );
}

function isSafeProjectId(value: unknown): value is string {
  if (!isSafeIdString(value)) return false;
  if (value.includes('/') || value.includes('\\') || value.includes('..')) {
    return false;
  }
  if (WINDOWS_INVALID_FILENAME_CHARS_RE.test(value)) {
    return false;
  }
  if (value.endsWith('.') || value.endsWith(' ')) {
    return false;
  }
  return !WINDOWS_RESERVED_NAME_RE.test(value);
}

function isHighSurrogate(codeUnit: number): boolean {
  return codeUnit >= 0xd800 && codeUnit <= 0xdbff;
}

function isLowSurrogate(codeUnit: number): boolean {
  return codeUnit >= 0xdc00 && codeUnit <= 0xdfff;
}

function bisectsSurrogatePair(text: string, offset: number): boolean {
  return (
    offset > 0 &&
    offset < text.length &&
    isHighSurrogate(text.charCodeAt(offset - 1)) &&
    isLowSurrogate(text.charCodeAt(offset))
  );
}

function bisectsCrlfPair(text: string, offset: number): boolean {
  return (
    offset > 0 &&
    offset < text.length &&
    text.charCodeAt(offset - 1) === 0x0d &&
    text.charCodeAt(offset) === 0x0a
  );
}

function hasUnpairedSurrogate(text: string): boolean {
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    if (isHighSurrogate(code)) {
      if (i + 1 >= text.length || !isLowSurrogate(text.charCodeAt(i + 1))) {
        return true;
      }
      i += 1;
    } else if (isLowSurrogate(code)) {
      return true;
    }
  }
  return false;
}

function makeClauseKey(
  sourceId: string,
  sourceRevision: number,
  clauseId: string
): string {
  return JSON.stringify([sourceId, sourceRevision, clauseId]);
}

function sanitizeCount(value: unknown): number {
  return isNonNegativeSafeInt(value) ? normalizeZero(value) : 0;
}

function addIssue(
  issues: RecoveryValidationIssue[],
  path: string,
  code: string,
  message: string
): void {
  if (issues.length >= MAX_ISSUES) return;
  issues.push({
    path: sanitizeForMessage(path),
    code,
    message: sanitizeForMessage(message),
  });
}

function scanUnsafeKeys(
  value: unknown,
  path: string,
  depth: number,
  issues: RecoveryValidationIssue[]
): void {
  if (issues.length >= MAX_ISSUES) return;
  if (depth > MAX_SCAN_DEPTH) {
    addIssue(
      issues,
      path,
      'max_depth_exceeded',
      'Saved project file nesting exceeds maximum allowed depth.'
    );
    return;
  }

  if (Array.isArray(value)) {
    for (const key of Object.getOwnPropertyNames(value)) {
      if (issues.length >= MAX_ISSUES) return;
      const safeKey = formatKeyForMessage(key);
      if (PROTOTYPE_KEY_SET.has(key)) {
        addIssue(
          issues,
          `${path}.${safeKey}`,
          'prototype_pollution_key',
          `Disallowed key "${safeKey}" detected.`
        );
        return;
      }
      if (isForbiddenKey(key)) {
        addIssue(
          issues,
          `${path}.${safeKey}`,
          'forbidden_key',
          `Forbidden private or sensitive key "${safeKey}" is not allowed in saved project files.`
        );
      }
    }
    for (let i = 0; i < value.length; i += 1) {
      if (issues.length >= MAX_ISSUES) return;
      scanUnsafeKeys(value[i], `${path}[${i}]`, depth + 1, issues);
    }
    return;
  }

  if (!isPlainObject(value)) return;

  for (const key of Object.getOwnPropertyNames(value)) {
    if (issues.length >= MAX_ISSUES) return;
    const safeKey = formatKeyForMessage(key);
    const childPath = `${path}.${safeKey}`;
    if (PROTOTYPE_KEY_SET.has(key)) {
      addIssue(
        issues,
        childPath,
        'prototype_pollution_key',
        `Disallowed key "${safeKey}" detected.`
      );
      continue;
    }
    if (isForbiddenKey(key)) {
      addIssue(
        issues,
        childPath,
        'forbidden_key',
        `Forbidden private or sensitive key "${safeKey}" is not allowed in saved project files.`
      );
      continue;
    }
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    if (descriptor && Object.prototype.hasOwnProperty.call(descriptor, 'value')) {
      scanUnsafeKeys(descriptor.value, childPath, depth + 1, issues);
    }
  }
}

/* -------------------------------------------------------------------------
 * Strict allowlist serializer (never spreads unknown properties)
 * ------------------------------------------------------------------------- */

function cloneSourcePublic(source: Source): Source {
  return {
    sourceId: source.sourceId,
    kind: source.kind,
    sourceRevision: source.sourceRevision,
    originalText: source.originalText,
  };
}

function cloneClausePublic(clause: Clause): Clause {
  return {
    sourceId: clause.sourceId,
    sourceRevision: clause.sourceRevision,
    clauseId: clause.clauseId,
    displayLabel: clause.displayLabel,
    start: normalizeZero(clause.start),
    end: normalizeZero(clause.end),
    text: clause.text,
  };
}

function cloneEvidencePublic(evidence: Evidence): Evidence {
  return {
    sourceId: evidence.sourceId,
    sourceRevision: evidence.sourceRevision,
    clauseId: evidence.clauseId,
    start: normalizeZero(evidence.start),
    end: normalizeZero(evidence.end),
    quote: evidence.quote,
  };
}

function cloneFindingPublic(finding: Finding): Finding {
  return {
    findingId: finding.findingId,
    findingRevision: finding.findingRevision,
    field: finding.field,
    subject: finding.subject,
    kind: finding.kind,
    value: finding.value,
    unit: finding.unit,
    owner: finding.owner,
    release: finding.release,
    condition: finding.condition,
    evidenceStatus: finding.evidenceStatus,
    evidence: finding.evidence.map(cloneEvidencePublic),
    priorSupportedValue: finding.priorSupportedValue,
  };
}

function cloneNumberRecordPublic(
  record: Readonly<Record<string, number>>
): Readonly<Record<string, number>> {
  const out: Record<string, number> = {};
  for (const key of Object.getOwnPropertyNames(record)) {
    if (isUnsafeKey(key)) continue;
    const value = record[key];
    if (typeof value === 'number' && Number.isFinite(value)) {
      setSafeProperty(out, key, normalizeZero(value));
    }
  }
  return out;
}

function cloneStringRecordPublic(
  record: Readonly<Record<string, string>>
): Readonly<Record<string, string>> {
  const out: Record<string, string> = {};
  for (const key of Object.getOwnPropertyNames(record)) {
    if (isUnsafeKey(key)) continue;
    const value = record[key];
    if (typeof value === 'string') {
      setSafeProperty(out, key, value);
    }
  }
  return out;
}

function cloneOpenDecisionPublic(decision: OpenDecision): OpenDecision {
  return {
    decisionId: decision.decisionId,
    affectedFindingIds: decision.affectedFindingIds.slice(),
    affectedFindingRevisions: cloneNumberRecordPublic(
      decision.affectedFindingRevisions
    ),
    field: decision.field,
    subject: decision.subject,
    release: decision.release,
    hasConflict: decision.hasConflict,
    possibleFeeChange: decision.possibleFeeChange,
    ...(decision.suggestedQuestion ? {suggestedQuestion: decision.suggestedQuestion} : {}),
    sourceOrder:
      decision.sourceOrder === null ? null : normalizeZero(decision.sourceOrder),
  };
}

function cloneReviewDecisionPublic(decision: ReviewDecision): ReviewDecision {
  return {
    findingId: decision.findingId,
    reviewedRevision: decision.reviewedRevision,
    acceptState: decision.acceptState,
    agreementState: decision.agreementState,
    conflictEvidence: decision.conflictEvidence.map(cloneEvidencePublic),
    dependencyIds: decision.dependencyIds.slice(),
  };
}

function cloneDecisionsMapPublic(
  decisions: Readonly<Record<string, ReviewDecision>>
): Readonly<Record<string, ReviewDecision>> {
  const out: Record<string, ReviewDecision> = {};
  for (const key of Object.getOwnPropertyNames(decisions)) {
    if (isUnsafeKey(key)) continue;
    const decision = decisions[key];
    if (isPlainObject(decision)) {
      setSafeProperty(out, key, cloneReviewDecisionPublic(decision as unknown as ReviewDecision));
    }
  }
  return out;
}

function cloneQuestionPublic(question: Question): Question {
  return {
    questionId: question.questionId,
    affectedDecisionIds: question.affectedDecisionIds.slice(),
    release: question.release,
    priorityGroup: question.priorityGroup,
    wording: question.wording,
    selected: question.selected,
    reviewedRevision: normalizeZero(question.reviewedRevision),
  };
}

function cloneSnapshotPublic(snapshot: Snapshot): Snapshot {
  return {
    snapshotId: snapshot.snapshotId,
    projectId: snapshot.projectId,
    draftRevision: normalizeZero(snapshot.draftRevision),
    sourceRevisions: cloneNumberRecordPublic(snapshot.sourceRevisions),
    exactClientText: snapshot.exactClientText,
    reviewedFieldValues: cloneStringRecordPublic(snapshot.reviewedFieldValues),
    decisions: snapshot.decisions.map(cloneReviewDecisionPublic),
    copyMethod: snapshot.copyMethod,
    createdAtIso: snapshot.createdAtIso,
  };
}

/**
 * Serializes ONLY allowlisted public project fields into a SavedProjectEnvelope JSON string.
 * Never mutates input and never serializes private notes, ranking reasons, mask maps,
 * secrets, consent flags, or pending AI requests.
 */
export function serializePublicProject(
  project: Project,
  options?: SerializeRecoveryOptions
): string {
  const cleanFindings = project.findings.map(cloneFindingPublic);

  const cleanProject: Project = {
    projectId: project.projectId,
    draftRevision: normalizeZero(project.draftRevision),
    activeRequest: project.activeRequest
      ? cloneSourcePublic(project.activeRequest)
      : null,
    clauses: project.clauses.map(cloneClausePublic),
    reply: project.reply ? cloneSourcePublic(project.reply) : null,
    findings: cleanFindings,
    openDecisions: project.openDecisions.map(cloneOpenDecisionPublic),
    decisions: cloneDecisionsMapPublic(project.decisions),
    questions: project.questions.map(cloneQuestionPublic),
    lastCopy: project.lastCopy ? cloneSnapshotPublic(project.lastCopy) : null,
    sentCopy: project.sentCopy ? cloneSnapshotPublic(project.sentCopy) : null,
    ...(project.replyChanges?.length ? { replyChanges: project.replyChanges.map(row => ({
      changeId: row.changeId, field: row.field, subject: row.subject, kind: row.kind,
      sentValue: row.sentValue, currentDraftValue: row.currentDraftValue, replyQuote: row.replyQuote,
      evidence: row.evidence ? cloneEvidencePublic(row.evidence) : null,
      linkedFindingId: row.linkedFindingId, resolution: row.resolution,
      ...(row.choice ? { choice: row.choice } : {}),
    })) } : {}),
  };

  const history: RecoveryHistoryEntry[] = [];
  for (const finding of cleanFindings) {
    if (
      typeof finding.priorSupportedValue === 'string' &&
      finding.priorSupportedValue.length > 0
    ) {
      history.push({
        findingId: finding.findingId,
        findingRevision: finding.findingRevision,
        priorSupportedValue: finding.priorSupportedValue,
        currentValue: finding.value,
      });
    }
  }

  const callCounts: RecoveryCallCounts = {
    localReviews: sanitizeCount(options?.callCounts?.localReviews),
    aiAttempts: sanitizeCount(options?.callCounts?.aiAttempts),
    trustedForCostLimit: false,
  };

  const exportedAtIso = isValidIsoTimestamp(options?.exportedAtIso)
    ? options.exportedAtIso
    : new Date().toISOString();

  const envelope: SavedProjectEnvelope = {
    formatVersion: RECOVERY_SCHEMA_VERSION,
    exportedAtIso,
    requiresFreshReview: true,
    requiresFreshPermission: true,
    project: cleanProject,
    history,
    callCounts,
  };

  return JSON.stringify(envelope, null, 2);
}

type JsonScanFrame =
  | {
      readonly kind: 'object';
      state: 'key_or_end' | 'key' | 'colon' | 'value' | 'comma_or_end';
      readonly keys: Set<string>;
    }
  | {
      readonly kind: 'array';
      state: 'value_or_end' | 'value' | 'comma_or_end';
    };

type JsonPreScanResult =
  | { readonly status: 'ok' }
  | { readonly status: 'malformed' }
  | { readonly status: 'max_depth_exceeded' }
  | { readonly status: 'duplicate_json_key'; readonly key: string };

function skipJsonWs(src: string, pos: number): number {
  let i = pos;
  while (i < src.length) {
    const ch = src.charCodeAt(i);
    if (ch === 0x20 || ch === 0x09 || ch === 0x0a || ch === 0x0d) {
      i += 1;
    } else {
      break;
    }
  }
  return i;
}

function isHexDigitCode(code: number): boolean {
  return (
    (code >= 0x30 && code <= 0x39) ||
    (code >= 0x41 && code <= 0x46) ||
    (code >= 0x61 && code <= 0x66)
  );
}

function scanJsonStringEnd(src: string, start: number): number {
  let i = start + 1;
  while (i < src.length) {
    const ch = src.charCodeAt(i);
    if (ch < 0x20) return -1;
    if (ch === 0x22 /* " */) return i + 1;
    if (ch === 0x5c /* \ */) {
      i += 1;
      if (i >= src.length) return -1;
      const esc = src.charCodeAt(i);
      if (
        esc === 0x22 ||
        esc === 0x5c ||
        esc === 0x2f ||
        esc === 0x62 ||
        esc === 0x66 ||
        esc === 0x6e ||
        esc === 0x72 ||
        esc === 0x74
      ) {
        i += 1;
        continue;
      }
      if (esc === 0x75 /* u */) {
        if (
          i + 4 >= src.length ||
          !isHexDigitCode(src.charCodeAt(i + 1)) ||
          !isHexDigitCode(src.charCodeAt(i + 2)) ||
          !isHexDigitCode(src.charCodeAt(i + 3)) ||
          !isHexDigitCode(src.charCodeAt(i + 4))
        ) {
          return -1;
        }
        i += 5;
        continue;
      }
      return -1;
    }
    i += 1;
  }
  return -1;
}

function scanJsonNumberEnd(src: string, start: number): number {
  let i = start;
  if (src.charCodeAt(i) === 0x2d /* - */) {
    i += 1;
    if (i >= src.length) return -1;
  }
  const firstDigit = src.charCodeAt(i);
  if (firstDigit === 0x30 /* 0 */) {
    i += 1;
  } else if (firstDigit >= 0x31 && firstDigit <= 0x39) {
    i += 1;
    while (i < src.length) {
      const ch = src.charCodeAt(i);
      if (ch >= 0x30 && ch <= 0x39) {
        i += 1;
      } else {
        break;
      }
    }
  } else {
    return -1;
  }

  if (i < src.length && src.charCodeAt(i) === 0x2e /* . */) {
    i += 1;
    if (i >= src.length) return -1;
    const fracFirst = src.charCodeAt(i);
    if (fracFirst < 0x30 || fracFirst > 0x39) return -1;
    i += 1;
    while (i < src.length) {
      const ch = src.charCodeAt(i);
      if (ch >= 0x30 && ch <= 0x39) {
        i += 1;
      } else {
        break;
      }
    }
  }

  if (
    i < src.length &&
    (src.charCodeAt(i) === 0x65 /* e */ || src.charCodeAt(i) === 0x45 /* E */)
  ) {
    i += 1;
    if (
      i < src.length &&
      (src.charCodeAt(i) === 0x2b /* + */ || src.charCodeAt(i) === 0x2d /* - */)
    ) {
      i += 1;
    }
    if (i >= src.length) return -1;
    const expFirst = src.charCodeAt(i);
    if (expFirst < 0x30 || expFirst > 0x39) return -1;
    i += 1;
    while (i < src.length) {
      const ch = src.charCodeAt(i);
      if (ch >= 0x30 && ch <= 0x39) {
        i += 1;
      } else {
        break;
      }
    }
  }

  return i;
}

function scanJsonLiteralEnd(src: string, start: number, literal: string): number {
  return src.startsWith(literal, start) ? start + literal.length : -1;
}

/**
 * Iterative (non-recursive) RFC 8259 pre-parse scanner.
 * Rejects excessive nesting depth before JSON.parse can throw RangeError and
 * detects duplicate object keys after canonicalizing \uXXXX / surrogate escapes.
 * Syntactically malformed inputs return 'malformed' so JSON.parse emits invalid_json.
 */
function preScanJson(src: string): JsonPreScanResult {
  const stack: JsonScanFrame[] = [];
  let pos = 0;
  let rootDone = false;
  let firstDuplicate: JsonPreScanResult | null = null;

  const completeValue = (): void => {
    if (stack.length === 0) {
      rootDone = true;
    } else {
      stack[stack.length - 1]!.state = 'comma_or_end';
    }
  };

  while (pos < src.length) {
    pos = skipJsonWs(src, pos);
    if (pos >= src.length) break;

    if (stack.length === 0) {
      if (rootDone) return { status: 'malformed' };
    } else {
      const top = stack[stack.length - 1]!;
      const ch = src.charCodeAt(pos);
      if (top.kind === 'object') {
        if (top.state === 'key_or_end' || top.state === 'key') {
          if (top.state === 'key_or_end' && ch === 0x7d /* } */) {
            stack.pop();
            pos += 1;
            completeValue();
            continue;
          }
          if (ch !== 0x22 /* " */) return { status: 'malformed' };
          const end = scanJsonStringEnd(src, pos);
          if (end < 0) return { status: 'malformed' };
          let decodedKey: string;
          try {
            decodedKey = JSON.parse(src.slice(pos, end)) as string;
          } catch {
            return { status: 'malformed' };
          }
          if (top.keys.has(decodedKey)) {
            if (firstDuplicate === null) {
              firstDuplicate = {
                status: 'duplicate_json_key',
                key: decodedKey,
              };
            }
          } else {
            top.keys.add(decodedKey);
          }
          pos = end;
          top.state = 'colon';
          continue;
        }
        if (top.state === 'colon') {
          if (ch !== 0x3a /* : */) return { status: 'malformed' };
          pos += 1;
          top.state = 'value';
          continue;
        }
        if (top.state === 'comma_or_end') {
          if (ch === 0x7d /* } */) {
            stack.pop();
            pos += 1;
            completeValue();
            continue;
          }
          if (ch !== 0x2c /* , */) return { status: 'malformed' };
          pos += 1;
          top.state = 'key';
          continue;
        }
      } else {
        if (top.state === 'value_or_end' && ch === 0x5d /* ] */) {
          stack.pop();
          pos += 1;
          completeValue();
          continue;
        }
        if (top.state === 'comma_or_end') {
          if (ch === 0x5d /* ] */) {
            stack.pop();
            pos += 1;
            completeValue();
            continue;
          }
          if (ch !== 0x2c /* , */) return { status: 'malformed' };
          pos += 1;
          top.state = 'value';
          continue;
        }
      }
    }

    const ch = src.charCodeAt(pos);
    if (ch === 0x7b /* { */) {
      if (stack.length >= MAX_SCAN_DEPTH) {
        return { status: 'max_depth_exceeded' };
      }
      stack.push({
        kind: 'object',
        state: 'key_or_end',
        keys: new Set<string>(),
      });
      pos += 1;
    } else if (ch === 0x5b /* [ */) {
      if (stack.length >= MAX_SCAN_DEPTH) {
        return { status: 'max_depth_exceeded' };
      }
      stack.push({
        kind: 'array',
        state: 'value_or_end',
      });
      pos += 1;
    } else if (ch === 0x22 /* " */) {
      const end = scanJsonStringEnd(src, pos);
      if (end < 0) return { status: 'malformed' };
      pos = end;
      completeValue();
    } else if (ch === 0x74 /* t */) {
      const end = scanJsonLiteralEnd(src, pos, 'true');
      if (end < 0) return { status: 'malformed' };
      pos = end;
      completeValue();
    } else if (ch === 0x66 /* f */) {
      const end = scanJsonLiteralEnd(src, pos, 'false');
      if (end < 0) return { status: 'malformed' };
      pos = end;
      completeValue();
    } else if (ch === 0x6e /* n */) {
      const end = scanJsonLiteralEnd(src, pos, 'null');
      if (end < 0) return { status: 'malformed' };
      pos = end;
      completeValue();
    } else if (ch === 0x2d /* - */ || (ch >= 0x30 && ch <= 0x39)) {
      const end = scanJsonNumberEnd(src, pos);
      if (end < 0) return { status: 'malformed' };
      pos = end;
      completeValue();
    } else {
      return { status: 'malformed' };
    }
  }

  if (stack.length !== 0 || !rootDone) {
    return { status: 'malformed' };
  }
  return firstDuplicate ?? { status: 'ok' };
}

/* -------------------------------------------------------------------------
 * Strict untrusted JSON validator and deserializer
 * ------------------------------------------------------------------------- */

function validateSource(
  raw: unknown,
  expectedKind: SourceKind,
  path: string,
  issues: RecoveryValidationIssue[]
): Source | null {
  if (raw === null) return null;
  if (!isPlainObject(raw)) {
    addIssue(issues, path, 'invalid_source', `${path} must be a source object or null.`);
    return null;
  }

  const sourceId = raw['sourceId'];
  const kind = raw['kind'];
  const sourceRevision = raw['sourceRevision'];
  const originalText = raw['originalText'];

  let valid = true;
  if (!isSafeIdString(sourceId)) {
    addIssue(issues, `${path}.sourceId`, 'invalid_source_id', 'Source ID must be a safe non-empty string.');
    valid = false;
  }
  if (kind !== expectedKind) {
    addIssue(
      issues,
      `${path}.kind`,
      'invalid_source_kind',
      `Source kind must be "${expectedKind}".`
    );
    valid = false;
  }
  if (!isPositiveSafeInt(sourceRevision)) {
    addIssue(
      issues,
      `${path}.sourceRevision`,
      'invalid_source_revision',
      'Source revision must be an integer >= 1.'
    );
    valid = false;
  }
  if (typeof originalText !== 'string') {
    addIssue(
      issues,
      `${path}.originalText`,
      'invalid_source_text',
      'Source originalText must be a string.'
    );
    valid = false;
  } else if (originalText.length > MAX_REQUEST_LENGTH) {
    addIssue(
      issues,
      `${path}.originalText`,
      'source_text_too_long',
      `Source originalText exceeds maximum length of ${MAX_REQUEST_LENGTH} characters.`
    );
    valid = false;
  } else if (hasUnpairedSurrogate(originalText)) {
    addIssue(
      issues,
      `${path}.originalText`,
      'invalid_source_text',
      'Source originalText must not contain unpaired UTF-16 surrogates.'
    );
    valid = false;
  }

  if (!valid) return null;
  return {
    sourceId: sourceId as string,
    kind: expectedKind,
    sourceRevision: sourceRevision as number,
    originalText: originalText as string,
  };
}

function validateEvidence(
  raw: unknown,
  path: string,
  sourceMap: ReadonlyMap<string, Source>,
  clauseMap: ReadonlyMap<string, Clause>,
  issues: RecoveryValidationIssue[]
): Evidence | null {
  if (!isPlainObject(raw)) {
    addIssue(issues, path, 'invalid_evidence', 'Evidence entry must be an object.');
    return null;
  }

  const sourceId = raw['sourceId'];
  const sourceRevision = raw['sourceRevision'];
  const clauseId = raw['clauseId'];
  const start = raw['start'];
  const end = raw['end'];
  const quote = raw['quote'];

  if (!isSafeIdString(sourceId)) {
    addIssue(issues, `${path}.sourceId`, 'invalid_source_id', 'Evidence sourceId must be a safe non-empty string.');
    return null;
  }
  const source = sourceMap.get(sourceId);
  if (!source) {
    addIssue(
      issues,
      `${path}.sourceId`,
      'unknown_source_reference',
      `Evidence references unknown source "${formatKeyForMessage(sourceId)}".`
    );
    return null;
  }

  if (!isPositiveSafeInt(sourceRevision) || sourceRevision !== source.sourceRevision) {
    addIssue(
      issues,
      `${path}.sourceRevision`,
      'source_revision_mismatch',
      `Evidence sourceRevision does not match source "${formatKeyForMessage(sourceId)}".`
    );
    return null;
  }

  if (!isSafeIdString(clauseId)) {
    addIssue(issues, `${path}.clauseId`, 'invalid_clause_id', 'Evidence clauseId must be a safe non-empty string.');
    return null;
  }
  const clause = clauseMap.get(makeClauseKey(sourceId, sourceRevision, clauseId));
  if (!clause) {
    addIssue(
      issues,
      `${path}.clauseId`,
      'unknown_clause_reference',
      `Evidence references unknown clause "${formatKeyForMessage(clauseId)}" in source "${formatKeyForMessage(sourceId)}".`
    );
    return null;
  }

  if (
    !isNonNegativeSafeInt(start) ||
    !isNonNegativeSafeInt(end) ||
    start >= end ||
    end > source.originalText.length
  ) {
    addIssue(
      issues,
      path,
      'invalid_evidence_range',
      'Evidence start/end offsets must be valid UTF-16 ranges within the source text.'
    );
    return null;
  }

  if (
    bisectsSurrogatePair(source.originalText, start) ||
    bisectsSurrogatePair(source.originalText, end)
  ) {
    addIssue(
      issues,
      path,
      'surrogate_pair_bisection',
      'Evidence offsets must not split a UTF-16 surrogate pair.'
    );
    return null;
  }

  if (
    bisectsCrlfPair(source.originalText, start) ||
    bisectsCrlfPair(source.originalText, end)
  ) {
    addIssue(
      issues,
      path,
      'crlf_pair_bisection',
      'Evidence offsets must not split a CRLF line ending.'
    );
    return null;
  }

  if (start < clause.start || end > clause.end) {
    addIssue(
      issues,
      path,
      'evidence_outside_clause',
      `Evidence range [${start}, ${end}) lies outside clause "${formatKeyForMessage(clauseId)}" [${clause.start}, ${clause.end}).`
    );
    return null;
  }

  const expectedQuote = source.originalText.slice(start, end);
  if (typeof quote !== 'string' || quote !== expectedQuote) {
    addIssue(
      issues,
      `${path}.quote`,
      'evidence_quote_mismatch',
      'Evidence quote does not match the referenced source text range.'
    );
    return null;
  }

  return {
    sourceId,
    sourceRevision,
    clauseId,
    start: normalizeZero(start),
    end: normalizeZero(end),
    quote,
  };
}

function validateHistoricalEvidence(
  raw: unknown,
  path: string,
  sourceMap: ReadonlyMap<string, Source>,
  clauseMap: ReadonlyMap<string, Clause>,
  issues: RecoveryValidationIssue[]
): Evidence | null {
  if (!isPlainObject(raw)) {
    addIssue(issues, path, 'invalid_evidence', 'Evidence entry must be an object.');
    return null;
  }

  const sourceId = raw['sourceId'];
  const sourceRevision = raw['sourceRevision'];
  const clauseId = raw['clauseId'];
  const start = raw['start'];
  const end = raw['end'];
  const quote = raw['quote'];

  if (isSafeIdString(sourceId) && isPositiveSafeInt(sourceRevision)) {
    const loadedSource = sourceMap.get(sourceId);
    if (loadedSource) {
      if (sourceRevision === loadedSource.sourceRevision) {
        return validateEvidence(raw, path, sourceMap, clauseMap, issues);
      }
      if (sourceRevision > loadedSource.sourceRevision) {
        addIssue(
          issues,
          `${path}.sourceRevision`,
          'snapshot_source_revision_ahead',
          `Historical evidence sourceRevision for "${formatKeyForMessage(sourceId)}" exceeds the current source revision.`
        );
        return null;
      }
    }
  }

  if (!isSafeIdString(sourceId)) {
    addIssue(issues, `${path}.sourceId`, 'invalid_source_id', 'Historical evidence sourceId must be a safe non-empty string.');
    return null;
  }
  if (!isPositiveSafeInt(sourceRevision)) {
    addIssue(issues, `${path}.sourceRevision`, 'invalid_source_revision', 'Historical evidence sourceRevision must be an integer >= 1.');
    return null;
  }
  if (!isSafeIdString(clauseId)) {
    addIssue(issues, `${path}.clauseId`, 'invalid_clause_id', 'Historical evidence clauseId must be a safe non-empty string.');
    return null;
  }
  if (!isNonNegativeSafeInt(start) || !isNonNegativeSafeInt(end) || start >= end) {
    addIssue(
      issues,
      path,
      'invalid_evidence_range',
      'Historical evidence start/end offsets must satisfy 0 <= start < end.'
    );
    return null;
  }
  if (
    typeof quote !== 'string' ||
    quote.length === 0 ||
    quote.length > MAX_REQUEST_LENGTH ||
    hasUnpairedSurrogate(quote)
  ) {
    addIssue(
      issues,
      `${path}.quote`,
      'invalid_evidence_quote',
      'Historical evidence quote must be a non-empty valid UTF-16 string.'
    );
    return null;
  }
  if (end - start !== quote.length) {
    addIssue(
      issues,
      path,
      'invalid_evidence_range',
      'Historical evidence range length must equal quote length.'
    );
    return null;
  }

  return {
    sourceId,
    sourceRevision,
    clauseId,
    start: normalizeZero(start),
    end: normalizeZero(end),
    quote,
  };
}

function validateReviewDecision(
  raw: unknown,
  expectedKey: string | null,
  path: string,
  findingIdSet: ReadonlySet<string>,
  sourceMap: ReadonlyMap<string, Source>,
  clauseMap: ReadonlyMap<string, Clause>,
  issues: RecoveryValidationIssue[],
  options?: { readonly allowHistoricalRefs?: boolean }
): ReviewDecision | null {
  const allowHistoricalRefs = options?.allowHistoricalRefs === true;
  if (!isPlainObject(raw)) {
    addIssue(issues, path, 'invalid_decision', 'Review decision must be an object.');
    return null;
  }

  const findingId = raw['findingId'];
  const reviewedRevision = raw['reviewedRevision'];
  const acceptState = raw['acceptState'];
  const agreementState = raw['agreementState'];
  const rawConflictEvidence = raw['conflictEvidence'];
  const rawDependencyIds = raw['dependencyIds'];

  let valid = true;

  if (!isSafeIdString(findingId)) {
    addIssue(issues, `${path}.findingId`, 'invalid_finding_id', 'Decision findingId must be a safe non-empty string.');
    valid = false;
  } else {
    if (expectedKey !== null && findingId !== expectedKey) {
      addIssue(
        issues,
        `${path}.findingId`,
        'decision_key_mismatch',
        `Decision findingId "${formatKeyForMessage(findingId)}" does not match map key "${formatKeyForMessage(expectedKey)}".`
      );
      valid = false;
    }
    if (!allowHistoricalRefs && !findingIdSet.has(findingId)) {
      addIssue(
        issues,
        `${path}.findingId`,
        'unknown_finding_reference',
        `Decision references unknown finding "${formatKeyForMessage(findingId)}".`
      );
      valid = false;
    }
  }

  if (!isPositiveSafeInt(reviewedRevision)) {
    addIssue(
      issues,
      `${path}.reviewedRevision`,
      'invalid_reviewed_revision',
      'Decision reviewedRevision must be an integer >= 1.'
    );
    valid = false;
  }

  if (typeof acceptState !== 'string' || !ACCEPT_STATE_SET.has(acceptState as AcceptState)) {
    addIssue(
      issues,
      `${path}.acceptState`,
      'invalid_accept_state',
      'Decision acceptState is invalid.'
    );
    valid = false;
  }

  if (
    typeof agreementState !== 'string' ||
    !AGREEMENT_STATE_SET.has(agreementState as AgreementState)
  ) {
    addIssue(
      issues,
      `${path}.agreementState`,
      'invalid_agreement_state',
      'Decision agreementState is invalid.'
    );
    valid = false;
  }

  const conflictEvidence: Evidence[] = [];
  if (!Array.isArray(rawConflictEvidence)) {
    addIssue(
      issues,
      `${path}.conflictEvidence`,
      'invalid_conflict_evidence',
      'Decision conflictEvidence must be an array.'
    );
    valid = false;
  } else {
    for (let i = 0; i < rawConflictEvidence.length; i += 1) {
      const ev = allowHistoricalRefs
        ? validateHistoricalEvidence(
            rawConflictEvidence[i],
            `${path}.conflictEvidence[${i}]`,
            sourceMap,
            clauseMap,
            issues
          )
        : validateEvidence(
            rawConflictEvidence[i],
            `${path}.conflictEvidence[${i}]`,
            sourceMap,
            clauseMap,
            issues
          );
      if (ev) {
        conflictEvidence.push(ev);
      } else {
        valid = false;
      }
    }
  }

  const dependencyIds: string[] = [];
  const seenDependencyIds = new Set<string>();
  if (!Array.isArray(rawDependencyIds)) {
    addIssue(
      issues,
      `${path}.dependencyIds`,
      'invalid_dependency_ids',
      'Decision dependencyIds must be an array.'
    );
    valid = false;
  } else {
    for (let i = 0; i < rawDependencyIds.length; i += 1) {
      const depId = rawDependencyIds[i];
      if (!isSafeIdString(depId)) {
        addIssue(
          issues,
          `${path}.dependencyIds[${i}]`,
          'invalid_dependency_id',
          'Dependency ID must be a safe non-empty string.'
        );
        valid = false;
      } else if (!allowHistoricalRefs && !findingIdSet.has(depId)) {
        addIssue(
          issues,
          `${path}.dependencyIds[${i}]`,
          'unknown_finding_reference',
          `Decision dependency references unknown finding "${formatKeyForMessage(depId)}".`
        );
        valid = false;
      } else if (seenDependencyIds.has(depId)) {
        addIssue(
          issues,
          `${path}.dependencyIds[${i}]`,
          'duplicate_dependency_id',
          `Duplicate dependencyId "${formatKeyForMessage(depId)}".`
        );
        valid = false;
      } else {
        seenDependencyIds.add(depId);
        dependencyIds.push(depId);
      }
    }
  }

  if (!valid) return null;
  return {
    findingId: findingId as string,
    reviewedRevision: reviewedRevision as number,
    acceptState: acceptState as AcceptState,
    agreementState: agreementState as AgreementState,
    conflictEvidence,
    dependencyIds,
  };
}

function validateSnapshot(
  raw: unknown,
  path: string,
  expectedProjectId: string,
  currentDraftRevision: number,
  findingIdSet: ReadonlySet<string>,
  sourceMap: ReadonlyMap<string, Source>,
  clauseMap: ReadonlyMap<string, Clause>,
  issues: RecoveryValidationIssue[]
): Snapshot | null {
  if (raw === null) return null;
  if (!isPlainObject(raw)) {
    addIssue(issues, path, 'invalid_snapshot', `${path} must be a snapshot object or null.`);
    return null;
  }

  const snapshotId = raw['snapshotId'];
  const projectId = raw['projectId'];
  const draftRevision = raw['draftRevision'];
  const rawSourceRevisions = raw['sourceRevisions'];
  const exactClientText = raw['exactClientText'];
  const rawReviewedFieldValues = raw['reviewedFieldValues'];
  const rawDecisions = raw['decisions'];
  const copyMethod = raw['copyMethod'];
  const createdAtIso = raw['createdAtIso'];

  let valid = true;

  if (!isSafeIdString(snapshotId)) {
    addIssue(issues, `${path}.snapshotId`, 'invalid_snapshot_id', 'Snapshot ID must be a safe non-empty string.');
    valid = false;
  }

  if (typeof projectId !== 'string' || projectId !== expectedProjectId) {
    addIssue(
      issues,
      `${path}.projectId`,
      'snapshot_project_mismatch',
      'Snapshot projectId does not match the saved project.'
    );
    valid = false;
  }

  if (!isNonNegativeSafeInt(draftRevision)) {
    addIssue(
      issues,
      `${path}.draftRevision`,
      'invalid_snapshot_revision',
      'Snapshot draftRevision must be an integer >= 0.'
    );
    valid = false;
  } else if (draftRevision > currentDraftRevision) {
    addIssue(
      issues,
      `${path}.draftRevision`,
      'snapshot_revision_ahead',
      'Snapshot draftRevision cannot exceed the project draftRevision.'
    );
    valid = false;
  }

  const sourceRevisions: Record<string, number> = {};
  if (!isPlainObject(rawSourceRevisions)) {
    addIssue(
      issues,
      `${path}.sourceRevisions`,
      'invalid_source_revisions',
      'Snapshot sourceRevisions must be an object.'
    );
    valid = false;
  } else {
    for (const key of Object.getOwnPropertyNames(rawSourceRevisions)) {
      const value = rawSourceRevisions[key];
      if (!isSafeIdString(key)) {
        addIssue(
          issues,
          `${path}.sourceRevisions`,
          'invalid_source_id',
          'Snapshot sourceRevisions keys must be safe non-empty strings.'
        );
        valid = false;
        continue;
      }
      const safeKey = formatKeyForMessage(key);
      if (!isPositiveSafeInt(value)) {
        addIssue(
          issues,
          `${path}.sourceRevisions.${safeKey}`,
          'invalid_source_revision',
          'Snapshot source revision must be an integer >= 1.'
        );
        valid = false;
        continue;
      }
      const activeSource = sourceMap.get(key);
      if (activeSource && value > activeSource.sourceRevision) {
        addIssue(
          issues,
          `${path}.sourceRevisions.${safeKey}`,
          'snapshot_source_revision_ahead',
          `Snapshot source revision for "${safeKey}" exceeds the current source revision.`
        );
        valid = false;
        continue;
      }
      setSafeProperty(sourceRevisions, key, value);
    }
  }

  if (
    typeof exactClientText !== 'string' ||
    exactClientText.trim().length === 0 ||
    exactClientText.length > MAX_SNAPSHOT_TEXT_LENGTH ||
    hasUnpairedSurrogate(exactClientText)
  ) {
    addIssue(
      issues,
      `${path}.exactClientText`,
      'invalid_snapshot_text',
      'Snapshot exactClientText must be a non-empty bounded valid UTF-16 string.'
    );
    valid = false;
  }

  const reviewedFieldValues: Record<string, string> = {};
  if (!isPlainObject(rawReviewedFieldValues)) {
    addIssue(
      issues,
      `${path}.reviewedFieldValues`,
      'invalid_reviewed_field_values',
      'Snapshot reviewedFieldValues must be an object.'
    );
    valid = false;
  } else {
    for (const key of Object.getOwnPropertyNames(rawReviewedFieldValues)) {
      if (!isSafeIdString(key)) {
        addIssue(
          issues,
          `${path}.reviewedFieldValues`,
          'invalid_reviewed_field_key',
          'Snapshot reviewedFieldValues keys must be safe non-empty strings.'
        );
        valid = false;
        continue;
      }
      const value = rawReviewedFieldValues[key];
      if (typeof value !== 'string' || hasUnpairedSurrogate(value)) {
        addIssue(
          issues,
          `${path}.reviewedFieldValues.${formatKeyForMessage(key)}`,
          'invalid_reviewed_field_value',
          'Snapshot reviewedFieldValues entries must be valid UTF-16 strings.'
        );
        valid = false;
        continue;
      }
      setSafeProperty(reviewedFieldValues, key, value);
    }
  }

  const decisions: ReviewDecision[] = [];
  const seenSnapshotFindingIds = new Set<string>();
  if (!Array.isArray(rawDecisions)) {
    addIssue(
      issues,
      `${path}.decisions`,
      'invalid_snapshot_decisions',
      'Snapshot decisions must be an array.'
    );
    valid = false;
  } else {
    for (let i = 0; i < rawDecisions.length; i += 1) {
      const decision = validateReviewDecision(
        rawDecisions[i],
        null,
        `${path}.decisions[${i}]`,
        findingIdSet,
        sourceMap,
        clauseMap,
        issues,
        { allowHistoricalRefs: true }
      );
      if (decision) {
        if (seenSnapshotFindingIds.has(decision.findingId)) {
          addIssue(
            issues,
            `${path}.decisions[${i}].findingId`,
            'duplicate_snapshot_decision',
            `Duplicate snapshot decision for findingId "${formatKeyForMessage(decision.findingId)}".`
          );
          valid = false;
        } else {
          seenSnapshotFindingIds.add(decision.findingId);
          decisions.push(decision);
        }
      } else {
        valid = false;
      }
    }
  }

  if (
    typeof copyMethod !== 'string' ||
    !COPY_METHOD_SET.has(copyMethod as Snapshot['copyMethod'])
  ) {
    addIssue(
      issues,
      `${path}.copyMethod`,
      'invalid_copy_method',
      'Snapshot copyMethod must be "clipboard" or "manual_confirmed".'
    );
    valid = false;
  }

  if (!isValidIsoTimestamp(createdAtIso)) {
    addIssue(
      issues,
      `${path}.createdAtIso`,
      'invalid_timestamp',
      'Snapshot createdAtIso must be a valid ISO timestamp.'
    );
    valid = false;
  }

  if (!valid) return null;
  return {
    snapshotId: snapshotId as string,
    projectId: projectId as string,
    draftRevision: normalizeZero(draftRevision as number),
    sourceRevisions,
    exactClientText: exactClientText as string,
    reviewedFieldValues,
    decisions,
    copyMethod: copyMethod as Snapshot['copyMethod'],
    createdAtIso: createdAtIso as string,
  };
}

function fail(
  issues: RecoveryValidationIssue[],
  fallbackMessage = 'Invalid saved project file.'
): RecoveryImportDetailedResult {
  const first = issues[0];
  return {
    ok: false,
    error: first ? first.message : fallbackMessage,
    issues,
  };
}

/**
 * Strictly validates an untrusted JSON string and returns a freshly rebuilt
 * Project plus RecoveryMetadata, or structured validation issues without throwing.
 */
export function validateAndParseImportDetailed(
  rawJson: string
): RecoveryImportDetailedResult {
  const issues: RecoveryValidationIssue[] = [];

  if (typeof rawJson !== 'string') {
    addIssue(issues, '$', 'invalid_type', 'Saved project input must be a JSON string.');
    return fail(issues);
  }

  if (rawJson.length > MAX_RECOVERY_FILE_BYTES) {
    addIssue(
      issues,
      '$',
      'file_too_large',
      `Saved project file exceeds maximum size of ${MAX_RECOVERY_FILE_BYTES} UTF-8 bytes.`
    );
    return fail(issues);
  }

  if (rawJson.trim().length === 0) {
    addIssue(issues, '$', 'empty_input', 'Saved project file is empty.');
    return fail(issues);
  }

  const byteLength = textEncoder.encode(rawJson).byteLength;
  if (byteLength > MAX_RECOVERY_FILE_BYTES) {
    addIssue(
      issues,
      '$',
      'file_too_large',
      `Saved project file exceeds maximum size of ${MAX_RECOVERY_FILE_BYTES} UTF-8 bytes.`
    );
    return fail(issues);
  }

  const preScan = preScanJson(rawJson);
  if (preScan.status === 'max_depth_exceeded') {
    addIssue(
      issues,
      '$',
      'max_depth_exceeded',
      'Saved project file nesting exceeds maximum allowed depth.'
    );
    return fail(issues);
  }
  if (preScan.status === 'duplicate_json_key') {
    addIssue(
      issues,
      '$',
      'duplicate_json_key',
      `Duplicate JSON object key "${formatKeyForMessage(preScan.key)}" is not allowed.`
    );
    return fail(issues);
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    addIssue(issues, '$', 'invalid_json', 'Saved project file is not valid JSON.');
    return fail(issues);
  }

  if (!isPlainObject(parsed)) {
    addIssue(issues, '$', 'invalid_root', 'Saved project file root must be a JSON object.');
    return fail(issues);
  }

  // Recursive check for prototype pollution and forbidden private/sensitive keys.
  scanUnsafeKeys(parsed, '$', 0, issues);
  if (issues.length > 0) {
    return fail(issues);
  }

  // Envelope validation
  if (parsed['formatVersion'] !== RECOVERY_SCHEMA_VERSION) {
    addIssue(
      issues,
      '$.formatVersion',
      'invalid_format_version',
      `Unsupported saved project formatVersion. Expected "${RECOVERY_SCHEMA_VERSION}".`
    );
  }

  const exportedAtIso = parsed['exportedAtIso'];
  if (!isValidIsoTimestamp(exportedAtIso)) {
    addIssue(
      issues,
      '$.exportedAtIso',
      'invalid_timestamp',
      'Envelope exportedAtIso must be a valid ISO timestamp.'
    );
  }

  if (parsed['requiresFreshReview'] !== true) {
    addIssue(
      issues,
      '$.requiresFreshReview',
      'fresh_review_required',
      'Saved project file must explicitly require fresh review.'
    );
  }

  if (parsed['requiresFreshPermission'] !== true) {
    addIssue(
      issues,
      '$.requiresFreshPermission',
      'fresh_permission_required',
      'Saved project file must explicitly require fresh permission.'
    );
  }

  let callCounts: RecoveryCallCounts = {
    localReviews: 0,
    aiAttempts: 0,
    trustedForCostLimit: false,
  };
  const rawCallCounts = parsed['callCounts'];
  if (!isPlainObject(rawCallCounts)) {
    addIssue(
      issues,
      '$.callCounts',
      'invalid_call_counts',
      'Envelope callCounts must be an object.'
    );
  } else {
    const localReviews = rawCallCounts['localReviews'];
    const aiAttempts = rawCallCounts['aiAttempts'];
    if (!isNonNegativeSafeInt(localReviews)) {
      addIssue(
        issues,
        '$.callCounts.localReviews',
        'invalid_call_count',
        'callCounts.localReviews must be a non-negative integer.'
      );
    }
    if (!isNonNegativeSafeInt(aiAttempts)) {
      addIssue(
        issues,
        '$.callCounts.aiAttempts',
        'invalid_call_count',
        'callCounts.aiAttempts must be a non-negative integer.'
      );
    }
    if (isNonNegativeSafeInt(localReviews) && isNonNegativeSafeInt(aiAttempts)) {
      callCounts = {
        localReviews: normalizeZero(localReviews),
        aiAttempts: normalizeZero(aiAttempts),
        trustedForCostLimit: false,
      };
    }
  }

  const history: RecoveryHistoryEntry[] = [];
  const rawHistory = parsed['history'];
  if (!Array.isArray(rawHistory)) {
    addIssue(
      issues,
      '$.history',
      'invalid_history',
      'Envelope history must be an array.'
    );
  } else {
    for (let i = 0; i < rawHistory.length; i += 1) {
      const entry = rawHistory[i];
      const entryPath = `$.history[${i}]`;
      if (!isPlainObject(entry)) {
        addIssue(issues, entryPath, 'invalid_history_entry', 'History entry must be an object.');
        continue;
      }
      const findingId = entry['findingId'];
      const findingRevision = entry['findingRevision'];
      const priorSupportedValue = entry['priorSupportedValue'];
      const currentValue = entry['currentValue'];
      if (
        !isSafeIdString(findingId) ||
        !isPositiveSafeInt(findingRevision) ||
        typeof priorSupportedValue !== 'string' ||
        priorSupportedValue.length === 0 ||
        hasUnpairedSurrogate(priorSupportedValue) ||
        typeof currentValue !== 'string' ||
        hasUnpairedSurrogate(currentValue)
      ) {
        addIssue(
          issues,
          entryPath,
          'invalid_history_entry',
          'History entry must contain safe findingId, findingRevision >= 1, non-empty priorSupportedValue, and currentValue.'
        );
        continue;
      }
      history.push({
        findingId,
        findingRevision,
        priorSupportedValue,
        currentValue,
      });
    }
  }

  const rawProject = parsed['project'];
  if (!isPlainObject(rawProject)) {
    addIssue(
      issues,
      '$.project',
      'invalid_project',
      'Envelope project must be an object.'
    );
    return fail(issues);
  }

  // Project scalar fields
  const projectId = rawProject['projectId'];
  if (!isSafeProjectId(projectId)) {
    addIssue(
      issues,
      '$.project.projectId',
      'invalid_project_id',
      'Project projectId must be a safe filename-friendly non-empty string.'
    );
  }

  const draftRevision = rawProject['draftRevision'];
  if (!isNonNegativeSafeInt(draftRevision)) {
    addIssue(
      issues,
      '$.project.draftRevision',
      'invalid_draft_revision',
      'Project draftRevision must be an integer >= 0.'
    );
  }

  // Sources
  const hasActiveRequest = Object.prototype.hasOwnProperty.call(
    rawProject,
    'activeRequest'
  );
  const hasReply = Object.prototype.hasOwnProperty.call(rawProject, 'reply');
  if (!hasActiveRequest) {
    addIssue(
      issues,
      '$.project.activeRequest',
      'missing_field',
      'Project activeRequest must be a source object or null.'
    );
  }
  if (!hasReply) {
    addIssue(
      issues,
      '$.project.reply',
      'missing_field',
      'Project reply must be a source object or null.'
    );
  }
  const activeRequest = hasActiveRequest
    ? validateSource(
        rawProject['activeRequest'],
        'request',
        '$.project.activeRequest',
        issues
      )
    : null;
  const reply = hasReply
    ? validateSource(rawProject['reply'], 'reply', '$.project.reply', issues)
    : null;

  // Accept replyCompare change/slug IDs scoped to the active reply plus manual
  // reply-change IDs (d-reply-manual-rc-<positive-int>); isSafeIdString caps length.
  const syntheticReplyDecisionIdPattern =
    reply !== null
      ? new RegExp(
          `^(?:d-reply-chg-${escapeRegExp(reply.sourceId)}-rev${reply.sourceRevision}-(?:ack-1|[1-9]\\d*)|d-reply-${escapeRegExp(reply.sourceId)}-[a-z0-9]+(?:-[a-z0-9]+)+-(?:launch|later|unknown)(?:-(?:[2-9]|[1-9]\\d+))?|d-reply-manual-rc-[1-9]\\d*)$`
        )
      : null;

  const sourceMap = new Map<string, Source>();
  if (activeRequest) {
    sourceMap.set(activeRequest.sourceId, activeRequest);
  }
  if (reply) {
    if (sourceMap.has(reply.sourceId)) {
      addIssue(
        issues,
        '$.project.reply.sourceId',
        'duplicate_source_id',
        `Reply sourceId "${formatKeyForMessage(reply.sourceId)}" duplicates activeRequest sourceId.`
      );
    } else {
      sourceMap.set(reply.sourceId, reply);
    }
  }

  // Clauses
  const clauses: Clause[] = [];
  const clauseMap = new Map<string, Clause>();
  const rawClauses = rawProject['clauses'];
  if (!Array.isArray(rawClauses)) {
    addIssue(issues, '$.project.clauses', 'invalid_clauses', 'Project clauses must be an array.');
  } else {
    for (let i = 0; i < rawClauses.length; i += 1) {
      const rawClause = rawClauses[i];
      const path = `$.project.clauses[${i}]`;
      if (!isPlainObject(rawClause)) {
        addIssue(issues, path, 'invalid_clause', 'Clause entry must be an object.');
        continue;
      }
      const sourceId = rawClause['sourceId'];
      const sourceRevision = rawClause['sourceRevision'];
      const clauseId = rawClause['clauseId'];
      const displayLabel = rawClause['displayLabel'];
      const start = rawClause['start'];
      const end = rawClause['end'];
      const text = rawClause['text'];

      if (!isSafeIdString(sourceId)) {
        addIssue(issues, `${path}.sourceId`, 'invalid_source_id', 'Clause sourceId must be a safe non-empty string.');
        continue;
      }
      const source = sourceMap.get(sourceId);
      if (!source) {
        addIssue(
          issues,
          `${path}.sourceId`,
          'unknown_source_reference',
          `Clause references unknown source "${formatKeyForMessage(sourceId)}".`
        );
        continue;
      }
      if (!isPositiveSafeInt(sourceRevision) || sourceRevision !== source.sourceRevision) {
        addIssue(
          issues,
          `${path}.sourceRevision`,
          'source_revision_mismatch',
          `Clause sourceRevision does not match source "${formatKeyForMessage(sourceId)}".`
        );
        continue;
      }
      if (!isSafeIdString(clauseId)) {
        addIssue(issues, `${path}.clauseId`, 'invalid_clause_id', 'Clause clauseId must be a safe non-empty string.');
        continue;
      }
      if (!isBoundedNonEmptyString(displayLabel)) {
        addIssue(
          issues,
          `${path}.displayLabel`,
          'invalid_display_label',
          'Clause displayLabel must be a non-empty string.'
        );
        continue;
      }
      if (
        !isNonNegativeSafeInt(start) ||
        !isNonNegativeSafeInt(end) ||
        start >= end ||
        end > source.originalText.length
      ) {
        addIssue(
          issues,
          path,
          'invalid_clause_range',
          'Clause start/end offsets must be valid UTF-16 ranges within the source text.'
        );
        continue;
      }
      if (
        bisectsSurrogatePair(source.originalText, start) ||
        bisectsSurrogatePair(source.originalText, end)
      ) {
        addIssue(
          issues,
          path,
          'surrogate_pair_bisection',
          'Clause offsets must not split a UTF-16 surrogate pair.'
        );
        continue;
      }
      const expectedText = source.originalText.slice(start, end);
      if (typeof text !== 'string' || text !== expectedText) {
        addIssue(
          issues,
          `${path}.text`,
          'clause_text_mismatch',
          'Clause text does not match the referenced source text range.'
        );
        continue;
      }
      const compositeKey = makeClauseKey(sourceId, sourceRevision, clauseId);
      if (clauseMap.has(compositeKey)) {
        addIssue(
          issues,
          `${path}.clauseId`,
          'duplicate_clause_id',
          `Duplicate clauseId "${formatKeyForMessage(clauseId)}" for source "${formatKeyForMessage(sourceId)}".`
        );
        continue;
      }
      const cleanClause: Clause = {
        sourceId,
        sourceRevision,
        clauseId,
        displayLabel,
        start: normalizeZero(start),
        end: normalizeZero(end),
        text,
      };
      clauseMap.set(compositeKey, cleanClause);
      clauses.push(cleanClause);
    }
  }

  // Findings
  const findings: Finding[] = [];
  const findingIdSet = new Set<string>();
  const findingMap = new Map<string, Finding>();
  const rawFindings = rawProject['findings'];
  if (!Array.isArray(rawFindings)) {
    addIssue(issues, '$.project.findings', 'invalid_findings', 'Project findings must be an array.');
  } else {
    for (let i = 0; i < rawFindings.length; i += 1) {
      const rawFinding = rawFindings[i];
      const path = `$.project.findings[${i}]`;
      if (!isPlainObject(rawFinding)) {
        addIssue(issues, path, 'invalid_finding', 'Finding entry must be an object.');
        continue;
      }
      const findingId = rawFinding['findingId'];
      const findingRevision = rawFinding['findingRevision'];
      const field = rawFinding['field'];
      const subject = rawFinding['subject'];
      const kind = rawFinding['kind'];
      const value = rawFinding['value'];
      const unit = rawFinding['unit'];
      const owner = rawFinding['owner'];
      const release = rawFinding['release'];
      const condition = rawFinding['condition'];
      const evidenceStatus = rawFinding['evidenceStatus'];
      const rawEvidence = rawFinding['evidence'];
      const priorSupportedValue = rawFinding['priorSupportedValue'];

      let valid = true;
      if (!isSafeIdString(findingId)) {
        addIssue(issues, `${path}.findingId`, 'invalid_finding_id', 'Finding ID must be a safe non-empty string.');
        valid = false;
      } else if (findingIdSet.has(findingId)) {
        addIssue(
          issues,
          `${path}.findingId`,
          'duplicate_finding_id',
          `Duplicate findingId "${formatKeyForMessage(findingId)}".`
        );
        valid = false;
      }
      if (!isPositiveSafeInt(findingRevision)) {
        addIssue(
          issues,
          `${path}.findingRevision`,
          'invalid_finding_revision',
          'Finding revision must be an integer >= 1.'
        );
        valid = false;
      }
      if (!isBoundedNonEmptyString(field)) {
        addIssue(issues, `${path}.field`, 'invalid_finding_field', 'Finding field must be a non-empty string.');
        valid = false;
      }
      if (typeof subject !== 'string' || hasUnpairedSurrogate(subject)) {
        addIssue(issues, `${path}.subject`, 'invalid_finding_subject', 'Finding subject must be a valid UTF-16 string.');
        valid = false;
      }
      if (typeof kind !== 'string' || !FINDING_KIND_SET.has(kind as FindingKind)) {
        addIssue(issues, `${path}.kind`, 'invalid_finding_kind', 'Finding kind is invalid.');
        valid = false;
      }
      if (typeof value !== 'string' || hasUnpairedSurrogate(value)) {
        addIssue(issues, `${path}.value`, 'invalid_finding_value', 'Finding value must be a valid UTF-16 string.');
        valid = false;
      }
      if (unit !== null && (typeof unit !== 'string' || hasUnpairedSurrogate(unit))) {
        addIssue(issues, `${path}.unit`, 'invalid_finding_unit', 'Finding unit must be a valid UTF-16 string or null.');
        valid = false;
      }
      if (typeof owner !== 'string' || !OWNER_PARTY_SET.has(owner as OwnerParty)) {
        addIssue(issues, `${path}.owner`, 'invalid_finding_owner', 'Finding owner is invalid.');
        valid = false;
      }
      if (typeof release !== 'string' || !RELEASE_SCOPE_SET.has(release as ReleaseScope)) {
        addIssue(issues, `${path}.release`, 'invalid_release_scope', 'Finding release scope is invalid.');
        valid = false;
      }
      if (
        condition !== null &&
        (typeof condition !== 'string' || hasUnpairedSurrogate(condition))
      ) {
        addIssue(
          issues,
          `${path}.condition`,
          'invalid_finding_condition',
          'Finding condition must be a valid UTF-16 string or null.'
        );
        valid = false;
      }
      if (
        typeof evidenceStatus !== 'string' ||
        !EVIDENCE_STATUS_SET.has(evidenceStatus as EvidenceStatus)
      ) {
        addIssue(
          issues,
          `${path}.evidenceStatus`,
          'invalid_evidence_status',
          'Finding evidenceStatus is invalid.'
        );
        valid = false;
      }
      if (
        priorSupportedValue !== null &&
        (typeof priorSupportedValue !== 'string' ||
          hasUnpairedSurrogate(priorSupportedValue))
      ) {
        addIssue(
          issues,
          `${path}.priorSupportedValue`,
          'invalid_prior_value',
          'Finding priorSupportedValue must be a valid UTF-16 string or null.'
        );
        valid = false;
      }

      const evidence: Evidence[] = [];
      if (!Array.isArray(rawEvidence)) {
        addIssue(issues, `${path}.evidence`, 'invalid_evidence_list', 'Finding evidence must be an array.');
        valid = false;
      } else if (evidenceStatus === 'Missing' && rawEvidence.length > 0) {
        addIssue(
          issues,
          `${path}.evidence`,
          'missing_finding_has_evidence',
          'Findings with evidenceStatus "Missing" must not contain evidence quotes.'
        );
        valid = false;
      } else if (evidenceStatus === 'Confirmed' && rawEvidence.length === 0) {
        addIssue(
          issues,
          `${path}.evidence`,
          'confirmed_without_evidence',
          'Findings with evidenceStatus "Confirmed" must include supporting evidence.'
        );
        valid = false;
      } else {
        for (let j = 0; j < rawEvidence.length; j += 1) {
          const ev = validateEvidence(
            rawEvidence[j],
            `${path}.evidence[${j}]`,
            sourceMap,
            clauseMap,
            issues
          );
          if (ev) {
            evidence.push(ev);
          } else {
            valid = false;
          }
        }
      }

      if (isSafeIdString(findingId) && !findingIdSet.has(findingId)) {
        findingIdSet.add(findingId);
      }
      if (!valid) continue;

      const cleanFinding: Finding = {
        findingId: findingId as string,
        findingRevision: findingRevision as number,
        field: field as string,
        subject: subject as string,
        kind: kind as FindingKind,
        value: value as string,
        unit: unit as string | null,
        owner: owner as OwnerParty,
        release: release as ReleaseScope,
        condition: condition as string | null,
        evidenceStatus: evidenceStatus as EvidenceStatus,
        evidence,
        priorSupportedValue: priorSupportedValue as string | null,
      };
      findingMap.set(cleanFinding.findingId, cleanFinding);
      findings.push(cleanFinding);
    }
  }

  // Cross-check history entries against live findings.
  const seenHistoryFindingIds = new Set<string>();
  for (let i = 0; i < history.length; i += 1) {
    const entry = history[i]!;
    const safeFindingId = formatKeyForMessage(entry.findingId);
    if (seenHistoryFindingIds.has(entry.findingId)) {
      addIssue(
        issues,
        `$.history[${i}].findingId`,
        'duplicate_history_entry',
        `Duplicate history entry for finding "${safeFindingId}".`
      );
      continue;
    }
    seenHistoryFindingIds.add(entry.findingId);
    const finding = findingMap.get(entry.findingId);
    if (!finding) {
      if (!findingIdSet.has(entry.findingId)) {
        addIssue(
          issues,
          `$.history[${i}].findingId`,
          'history_mismatch',
          `History entry references unknown finding "${safeFindingId}".`
        );
      }
      continue;
    }
    if (finding.priorSupportedValue !== entry.priorSupportedValue) {
      addIssue(
        issues,
        `$.history[${i}].priorSupportedValue`,
        'history_mismatch',
        `History entry priorSupportedValue does not match finding "${safeFindingId}".`
      );
    }
    if (entry.findingRevision !== finding.findingRevision) {
      addIssue(
        issues,
        `$.history[${i}].findingRevision`,
        'history_mismatch',
        `History entry findingRevision does not match finding "${safeFindingId}".`
      );
    }
    if (entry.currentValue !== finding.value) {
      addIssue(
        issues,
        `$.history[${i}].currentValue`,
        'history_mismatch',
        `History entry currentValue does not match finding "${safeFindingId}".`
      );
    }
  }

  // Open decisions
  const openDecisions: OpenDecision[] = [];
  const openDecisionIdSet = new Set<string>();
  const rawOpenDecisions = rawProject['openDecisions'];
  if (!Array.isArray(rawOpenDecisions)) {
    addIssue(
      issues,
      '$.project.openDecisions',
      'invalid_open_decisions',
      'Project openDecisions must be an array.'
    );
  } else {
    for (let i = 0; i < rawOpenDecisions.length; i += 1) {
      const rawDecision = rawOpenDecisions[i];
      const path = `$.project.openDecisions[${i}]`;
      if (!isPlainObject(rawDecision)) {
        addIssue(issues, path, 'invalid_open_decision', 'OpenDecision entry must be an object.');
        continue;
      }
      const decisionId = rawDecision['decisionId'];
      const rawAffectedIds = rawDecision['affectedFindingIds'];
      const rawAffectedRevs = rawDecision['affectedFindingRevisions'];
      const field = rawDecision['field'];
      const subject = rawDecision['subject'];
      const release = rawDecision['release'];
      const hasConflict = rawDecision['hasConflict'];
      const possibleFeeChange = rawDecision['possibleFeeChange'];
      const suggested = rawDecision['suggestedQuestion'];
      if (suggested !== undefined && (typeof suggested !== 'string' || !suggested.trim() ||
          suggested.length > 240 || hasUnpairedSurrogate(suggested) ||
          /[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/u.test(suggested))) {
        addIssue(issues, path, 'invalid_open_decision', 'Invalid proposed question.');
        continue;
      }
      const sourceOrder = rawDecision['sourceOrder'];

      let valid = true;
      if (!isSafeIdString(decisionId)) {
        addIssue(
          issues,
          `${path}.decisionId`,
          'invalid_decision_id',
          'OpenDecision decisionId must be a safe non-empty string.'
        );
        valid = false;
      } else if (openDecisionIdSet.has(decisionId)) {
        addIssue(
          issues,
          `${path}.decisionId`,
          'duplicate_decision_id',
          `Duplicate open decisionId "${formatKeyForMessage(decisionId)}".`
        );
        valid = false;
      }

      const affectedFindingIds: string[] = [];
      const seenAffectedIds = new Set<string>();
      if (!Array.isArray(rawAffectedIds)) {
        addIssue(
          issues,
          `${path}.affectedFindingIds`,
          'invalid_affected_finding_ids',
          'OpenDecision affectedFindingIds must be an array.'
        );
        valid = false;
      } else {
        for (let j = 0; j < rawAffectedIds.length; j += 1) {
          const id = rawAffectedIds[j];
          if (!isSafeIdString(id)) {
            addIssue(
              issues,
              `${path}.affectedFindingIds[${j}]`,
              'invalid_finding_id',
              'Affected finding ID must be a safe non-empty string.'
            );
            valid = false;
          } else if (!findingIdSet.has(id)) {
            addIssue(
              issues,
              `${path}.affectedFindingIds[${j}]`,
              'unknown_finding_reference',
              `OpenDecision references unknown finding "${formatKeyForMessage(id)}".`
            );
            valid = false;
          } else if (seenAffectedIds.has(id)) {
            addIssue(
              issues,
              `${path}.affectedFindingIds[${j}]`,
              'duplicate_finding_reference',
              `Duplicate affected finding "${formatKeyForMessage(id)}".`
            );
            valid = false;
          } else {
            seenAffectedIds.add(id);
            affectedFindingIds.push(id);
          }
        }
      }

      const affectedFindingRevisions: Record<string, number> = {};
      if (!isPlainObject(rawAffectedRevs)) {
        addIssue(
          issues,
          `${path}.affectedFindingRevisions`,
          'invalid_affected_finding_revisions',
          'OpenDecision affectedFindingRevisions must be an object.'
        );
        valid = false;
      } else {
        for (const key of Object.getOwnPropertyNames(rawAffectedRevs)) {
          const safeKey = formatKeyForMessage(key);
          const rev = rawAffectedRevs[key];
          if (!findingIdSet.has(key)) {
            addIssue(
              issues,
              `${path}.affectedFindingRevisions.${safeKey}`,
              'unknown_finding_reference',
              `OpenDecision revision map references unknown finding "${safeKey}".`
            );
            valid = false;
            continue;
          }
          if (!isPositiveSafeInt(rev)) {
            addIssue(
              issues,
              `${path}.affectedFindingRevisions.${safeKey}`,
              'invalid_finding_revision',
              'OpenDecision affected finding revision must be an integer >= 1.'
            );
            valid = false;
            continue;
          }
          if (Array.isArray(rawAffectedIds) && !seenAffectedIds.has(key)) {
            addIssue(
              issues,
              `${path}.affectedFindingRevisions.${safeKey}`,
              'affected_finding_revision_mismatch',
              `OpenDecision affectedFindingRevisions key "${safeKey}" is missing from affectedFindingIds.`
            );
            valid = false;
            continue;
          }
          const liveFinding = findingMap.get(key);
          if (liveFinding && rev > liveFinding.findingRevision) {
            addIssue(
              issues,
              `${path}.affectedFindingRevisions.${safeKey}`,
              'affected_finding_revision_ahead',
              `OpenDecision revision for finding "${safeKey}" cannot exceed its current revision.`
            );
            valid = false;
            continue;
          }
          setSafeProperty(affectedFindingRevisions, key, rev);
        }
        if (Array.isArray(rawAffectedIds)) {
          for (const id of affectedFindingIds) {
            if (!Object.prototype.hasOwnProperty.call(rawAffectedRevs, id)) {
              const safeId = formatKeyForMessage(id);
              addIssue(
                issues,
                `${path}.affectedFindingRevisions.${safeId}`,
                'affected_finding_revision_mismatch',
                `OpenDecision affectedFindingRevisions is missing entry for affected finding "${safeId}".`
              );
              valid = false;
            }
          }
        }
      }

      if (!isBoundedNonEmptyString(field)) {
        addIssue(issues, `${path}.field`, 'invalid_field', 'OpenDecision field must be a non-empty string.');
        valid = false;
      }
      if (
        typeof subject !== 'string' ||
        subject.length > MAX_RECOVERY_QUESTION_ID_LENGTH ||
        hasUnpairedSurrogate(subject)
      ) {
        addIssue(
          issues,
          `${path}.subject`,
          'invalid_subject',
          `OpenDecision subject must be a valid UTF-16 string of at most ${MAX_RECOVERY_QUESTION_ID_LENGTH} characters.`
        );
        valid = false;
      }
      if (typeof release !== 'string' || !RELEASE_SCOPE_SET.has(release as ReleaseScope)) {
        addIssue(issues, `${path}.release`, 'invalid_release_scope', 'OpenDecision release scope is invalid.');
        valid = false;
      }
      if (typeof hasConflict !== 'boolean') {
        addIssue(issues, `${path}.hasConflict`, 'invalid_boolean', 'OpenDecision hasConflict must be a boolean.');
        valid = false;
      }
      if (typeof possibleFeeChange !== 'boolean') {
        addIssue(
          issues,
          `${path}.possibleFeeChange`,
          'invalid_boolean',
          'OpenDecision possibleFeeChange must be a boolean.'
        );
        valid = false;
      }
      if (sourceOrder !== null && !isNonNegativeSafeInt(sourceOrder)) {
        addIssue(
          issues,
          `${path}.sourceOrder`,
          'invalid_source_order',
          'OpenDecision sourceOrder must be null or an integer >= 0.'
        );
        valid = false;
      }

      if (isSafeIdString(decisionId) && !openDecisionIdSet.has(decisionId)) {
        openDecisionIdSet.add(decisionId);
      }
      if (!valid) continue;

      openDecisions.push({
        decisionId: decisionId as string,
        affectedFindingIds,
        affectedFindingRevisions,
        field: field as string,
        subject: subject as string,
        release: release as ReleaseScope,
        hasConflict: hasConflict as boolean,
        possibleFeeChange: possibleFeeChange as boolean,
        ...(typeof suggested === 'string' ? {suggestedQuestion: suggested} : {}),
        sourceOrder:
          sourceOrder === null ? null : normalizeZero(sourceOrder as number),
      });
    }
  }

  // Review decisions map
  const decisions: Record<string, ReviewDecision> = {};
  const rawDecisionsMap = rawProject['decisions'];
  if (!isPlainObject(rawDecisionsMap)) {
    addIssue(
      issues,
      '$.project.decisions',
      'invalid_decisions_map',
      'Project decisions must be an object.'
    );
  } else {
    for (const key of Object.getOwnPropertyNames(rawDecisionsMap)) {
      const safeKey = formatKeyForMessage(key);
      const path = `$.project.decisions.${safeKey}`;
      if (!findingIdSet.has(key)) {
        addIssue(
          issues,
          path,
          'unknown_finding_reference',
          `Decisions map key "${safeKey}" does not reference an existing finding.`
        );
        continue;
      }
      const cleanDecision = validateReviewDecision(
        rawDecisionsMap[key],
        key,
        path,
        findingIdSet,
        sourceMap,
        clauseMap,
        issues
      );
      if (cleanDecision) {
        const liveFinding = findingMap.get(key);
        if (liveFinding && cleanDecision.reviewedRevision > liveFinding.findingRevision) {
          addIssue(
            issues,
            `${path}.reviewedRevision`,
            'reviewed_revision_ahead',
            `Decision reviewedRevision cannot exceed finding "${safeKey}" revision.`
          );
          continue;
        }
        if (
          liveFinding &&
          cleanDecision.acceptState === 'Accepted' &&
          !isAcceptanceEligible(liveFinding)
        ) {
          addIssue(
            issues,
            `${path}.acceptState`,
            'ineligible_acceptance',
            `Finding "${safeKey}" is not eligible to be Accepted.`
          );
          continue;
        }
        setSafeProperty(decisions, key, cleanDecision);
      }
    }

    // Reject self-dependencies and cycles among live decisions via iterative Kahn's check.
    const decisionKeys = Object.getOwnPropertyNames(decisions);
    const inDegree = new Map<string, number>();
    const dependents = new Map<string, string[]>();
    const selfDependentKeys = new Set<string>();
    for (const nodeId of decisionKeys) {
      inDegree.set(nodeId, 0);
      dependents.set(nodeId, []);
    }
    for (const nodeId of decisionKeys) {
      const decision = decisions[nodeId]!;
      for (const depId of decision.dependencyIds) {
        if (depId === nodeId) {
          selfDependentKeys.add(nodeId);
          const safeNodeId = formatKeyForMessage(nodeId);
          addIssue(
            issues,
            `$.project.decisions.${safeNodeId}.dependencyIds`,
            'decision_dependency_cycle',
            `Decision "${safeNodeId}" cannot depend on itself.`
          );
          continue;
        }
        if (inDegree.has(depId)) {
          dependents.get(depId)!.push(nodeId);
          inDegree.set(nodeId, inDegree.get(nodeId)! + 1);
        }
      }
    }
    const queue: string[] = [];
    for (const [nodeId, deg] of inDegree) {
      if (deg === 0) {
        queue.push(nodeId);
      }
    }
    let visitedCount = 0;
    for (let head = 0; head < queue.length; head += 1) {
      const current = queue[head]!;
      visitedCount += 1;
      for (const next of dependents.get(current)!) {
        const nextDeg = inDegree.get(next)! - 1;
        inDegree.set(next, nextDeg);
        if (nextDeg === 0) {
          queue.push(next);
        }
      }
    }
    if (visitedCount < inDegree.size) {
      for (const [nodeId, deg] of inDegree) {
        if (deg > 0 && !selfDependentKeys.has(nodeId)) {
          const safeNodeId = formatKeyForMessage(nodeId);
          addIssue(
            issues,
            `$.project.decisions.${safeNodeId}.dependencyIds`,
            'decision_dependency_cycle',
            `Decision dependency cycle detected involving "${safeNodeId}".`
          );
          break;
        }
      }
    }
  }

  // Questions
  const questions: Question[] = [];
  const questionIdSet = new Set<string>();
  const rawQuestions = rawProject['questions'];
  if (!Array.isArray(rawQuestions)) {
    addIssue(
      issues,
      '$.project.questions',
      'invalid_questions',
      'Project questions must be an array.'
    );
  } else {
    for (let i = 0; i < rawQuestions.length; i += 1) {
      const rawQuestion = rawQuestions[i];
      const path = `$.project.questions[${i}]`;
      if (!isPlainObject(rawQuestion)) {
        addIssue(issues, path, 'invalid_question', 'Question entry must be an object.');
        continue;
      }
      const questionId = rawQuestion['questionId'];
      const rawAffectedDecisionIds = rawQuestion['affectedDecisionIds'];
      const release = rawQuestion['release'];
      const priorityGroup = rawQuestion['priorityGroup'];
      const wording = rawQuestion['wording'];
      const selected = rawQuestion['selected'];
      const reviewedRevision = rawQuestion['reviewedRevision'];

      let valid = true;
      if (!isSafeIdString(questionId, MAX_RECOVERY_QUESTION_ID_LENGTH)) {
        addIssue(
          issues,
          `${path}.questionId`,
          'invalid_question_id',
          'Question questionId must be a safe non-empty string.'
        );
        valid = false;
      } else if (questionIdSet.has(questionId)) {
        addIssue(
          issues,
          `${path}.questionId`,
          'duplicate_question_id',
          `Duplicate questionId "${formatKeyForMessage(questionId)}".`
        );
        valid = false;
      }

      const affectedDecisionIds: string[] = [];
      const seenAffectedDecisionIds = new Set<string>();
      if (!Array.isArray(rawAffectedDecisionIds)) {
        addIssue(
          issues,
          `${path}.affectedDecisionIds`,
          'invalid_affected_decision_ids',
          'Question affectedDecisionIds must be an array.'
        );
        valid = false;
      } else {
        for (let j = 0; j < rawAffectedDecisionIds.length; j += 1) {
          const id = rawAffectedDecisionIds[j];
          if (!isSafeIdString(id)) {
            addIssue(
              issues,
              `${path}.affectedDecisionIds[${j}]`,
              'invalid_decision_id',
              'Affected decision ID must be a safe non-empty string.'
            );
            valid = false;
          } else if (
            !openDecisionIdSet.has(id) &&
            !(
              syntheticReplyDecisionIdPattern !== null &&
              syntheticReplyDecisionIdPattern.test(id)
            )
          ) {
            addIssue(
              issues,
              `${path}.affectedDecisionIds[${j}]`,
              'unknown_decision_reference',
              `Question references unknown open decision "${formatKeyForMessage(id)}".`
            );
            valid = false;
          } else if (seenAffectedDecisionIds.has(id)) {
            addIssue(
              issues,
              `${path}.affectedDecisionIds[${j}]`,
              'duplicate_decision_reference',
              `Duplicate affected decision "${formatKeyForMessage(id)}".`
            );
            valid = false;
          } else {
            seenAffectedDecisionIds.add(id);
            affectedDecisionIds.push(id);
          }
        }
      }

      if (typeof release !== 'string' || !RELEASE_SCOPE_SET.has(release as ReleaseScope)) {
        addIssue(issues, `${path}.release`, 'invalid_release_scope', 'Question release scope is invalid.');
        valid = false;
      }
      if (!isBoundedNonEmptyString(priorityGroup)) {
        addIssue(
          issues,
          `${path}.priorityGroup`,
          'invalid_priority_group',
          'Question priorityGroup must be a non-empty string.'
        );
        valid = false;
      }
      if (typeof wording !== 'string' || hasUnpairedSurrogate(wording)) {
        addIssue(issues, `${path}.wording`, 'invalid_wording', 'Question wording must be a valid UTF-16 string.');
        valid = false;
      }
      if (typeof selected !== 'boolean') {
        addIssue(issues, `${path}.selected`, 'invalid_boolean', 'Question selected must be a boolean.');
        valid = false;
      }
      if (!isNonNegativeSafeInt(reviewedRevision)) {
        addIssue(
          issues,
          `${path}.reviewedRevision`,
          'invalid_reviewed_revision',
          'Question reviewedRevision must be an integer >= 0.'
        );
        valid = false;
      } else if (
        isNonNegativeSafeInt(draftRevision) &&
        reviewedRevision > draftRevision
      ) {
        addIssue(
          issues,
          `${path}.reviewedRevision`,
          'reviewed_revision_ahead',
          'Question reviewedRevision cannot exceed the project draftRevision.'
        );
        valid = false;
      }

      if (
        isSafeIdString(questionId, MAX_RECOVERY_QUESTION_ID_LENGTH) &&
        !questionIdSet.has(questionId)
      ) {
        questionIdSet.add(questionId);
      }
      if (!valid) continue;

      questions.push({
        questionId: questionId as string,
        affectedDecisionIds,
        release: release as ReleaseScope,
        priorityGroup: priorityGroup as string,
        wording: wording as string,
        selected: selected as boolean,
        reviewedRevision: normalizeZero(reviewedRevision as number),
      });
    }
  }

  // Snapshots (lastCopy and sentCopy may differ and are preserved distinctly)
  const hasLastCopy = Object.prototype.hasOwnProperty.call(
    rawProject,
    'lastCopy'
  );
  const hasSentCopy = Object.prototype.hasOwnProperty.call(
    rawProject,
    'sentCopy'
  );
  if (!hasLastCopy) {
    addIssue(
      issues,
      '$.project.lastCopy',
      'missing_field',
      'Project lastCopy must be a snapshot object or null.'
    );
  }
  if (!hasSentCopy) {
    addIssue(
      issues,
      '$.project.sentCopy',
      'missing_field',
      'Project sentCopy must be a snapshot object or null.'
    );
  }

  const validProjectId = isSafeProjectId(projectId) ? projectId : '';
  const validDraftRevision = isNonNegativeSafeInt(draftRevision)
    ? normalizeZero(draftRevision)
    : 0;

  const lastCopy =
    hasLastCopy && isSafeProjectId(projectId) && isNonNegativeSafeInt(draftRevision)
      ? validateSnapshot(
          rawProject['lastCopy'],
          '$.project.lastCopy',
          validProjectId,
          validDraftRevision,
          findingIdSet,
          sourceMap,
          clauseMap,
          issues
        )
      : null;

  const sentCopy =
    hasSentCopy && isSafeProjectId(projectId) && isNonNegativeSafeInt(draftRevision)
      ? validateSnapshot(
          rawProject['sentCopy'],
          '$.project.sentCopy',
          validProjectId,
          validDraftRevision,
          findingIdSet,
          sourceMap,
          clauseMap,
          issues
        )
      : null;

  // Older v1 saves have no rows. Never trust imported quotes, links or private fields.
  const replyChanges: ReplyChangeItem[] = [];
  const changeIds = new Set<string>();
  const rawRows = rawProject['replyChanges'] ?? [];
  if (!Array.isArray(rawRows) || rawRows.length > MAX_REQUEST_LENGTH) {
    addIssue(issues, '$.project.replyChanges', 'invalid_project', 'Invalid comparison rows.');
  } else {
    for (const [i, row] of rawRows.entries()) {
      const path = '$.project.replyChanges[' + i + ']';
      const keys = ['changeId', 'field', 'subject', 'kind', 'sentValue', 'currentDraftValue',
        'replyQuote', 'evidence', 'linkedFindingId', 'resolution', 'choice'];
      if (!isPlainObject(row) || Object.keys(row).some(k => !keys.includes(k)) ||
          !isSafeIdString(row.changeId) || changeIds.has(row.changeId) ||
          !isBoundedNonEmptyString(row.field, 512) || !isBoundedNonEmptyString(row.subject, MAX_REQUEST_LENGTH) ||
          typeof row.kind !== 'string' || typeof row.resolution !== 'string' ||
          !['added','changed','removed','conflict','unresolved'].includes(row.kind) ||
          !['open','deferred','resolved'].includes(row.resolution) ||
          (row.choice !== undefined && (row.resolution !== 'resolved' ||
            (row.choice !== 'original' && row.choice !== 'reply'))) ||
          (row.linkedFindingId !== null && (!isSafeIdString(row.linkedFindingId) || !findingIdSet.has(row.linkedFindingId))) ||
          [row.sentValue, row.currentDraftValue, row.replyQuote].some(v =>
            v !== null && !isBoundedNonEmptyString(v, MAX_REQUEST_LENGTH))) {
        addIssue(issues, path, 'invalid_project', 'Invalid comparison item.');
        break;
      }
      const evidence = row.evidence === null ? null :
        validateEvidence(row.evidence, path + '.evidence', sourceMap, clauseMap, issues);
      if ((evidence && (evidence.sourceId !== reply?.sourceId || evidence.quote !== row.replyQuote)) ||
          (!evidence && !row.changeId.startsWith('manual-rc-') && row.replyQuote !== null)) {
        addIssue(issues, path, 'invalid_evidence', 'Comparison must reference the saved reply.');
        break;
      }
      changeIds.add(row.changeId);
      replyChanges.push({ ...row, evidence } as ReplyChangeItem);
    }
  }

  if (issues.length > 0) {
    return fail(issues);
  }

  const project: Project = {
    projectId: validProjectId,
    draftRevision: validDraftRevision,
    activeRequest,
    clauses,
    reply,
    findings,
    openDecisions,
    decisions,
    questions,
    ...(replyChanges.length ? { replyChanges } : {}),
    lastCopy,
    sentCopy,
  };

  const metadata: RecoveryMetadata = {
    formatVersion: RECOVERY_SCHEMA_VERSION,
    exportedAtIso: exportedAtIso as string,
    requiresFreshReview: true,
    requiresFreshPermission: true,
    callCounts,
    history,
  };

  return {
    ok: true,
    project,
    metadata,
    issues: [],
  };
}

/**
 * Adapter-compatible wrapper returning `{ ok: true, project }` or `{ ok: false, error }`.
 */
export function validateAndParseImport(rawJson: string): RecoveryImportResult {
  const detailed = validateAndParseImportDetailed(rawJson);
  if (detailed.ok) {
    return { ok: true, project: detailed.project };
  }
  return { ok: false, error: detailed.error };
}
