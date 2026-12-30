/**
 * Pure, zero-mutation validator for optional AI-suggested findings (S5).
 * Enforces every permission, revision, allowlist, mask, uniqueness, offset,
 * clause-boundary, local-guard, and duplicate check per Contract §6.6–6.7 and
 * DEV-10 / AT14 / B1 rev 2.
 *
 * Every mapped Evidence produced here strictly satisfies:
 *   parentSource.originalText.slice(evidence.start, evidence.end) === evidence.quote
 */

import type {
  AiRequest,
  Clause,
  Evidence,
  Finding,
  FindingKind,
  Project,
  Source,
  SuggestedFinding,
} from '../contracts';
import {
  countOverlappingOccurrences,
  findAllOccurrences,
  findOccurrenceInClause,
} from './sourceIndex';
import {
  ALLOWED_CHECKS,
  canonicalizeFieldName,
  isAllowedAiField,
  isQuestionField,
  type MaskMap,
  type MaskSegment,
  type SuggestionValidationReason,
  type SuggestionValidationResult,
} from './types';

export const MAX_SUGGESTION_QUOTE_LENGTH = 500;
export const MAX_SUGGESTION_NOTE_LENGTH = 1000;
export const MAX_SUGGESTION_ID_LENGTH = 195;
export const MAX_MASKED_TEXT_LENGTH = 32_768;

const MAX_ORIGINAL_TEXT_LENGTH = MAX_MASKED_TEXT_LENGTH * 2;

const SAFE_SUGGESTION_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,194}$/;

const FORBIDDEN_SUGGESTION_ID_NAMES: ReadonlySet<string> = new Set([
  '__proto__',
  'constructor',
  'prototype',
]);

// Parity with api/validation.py: Unicode Cf format chars plus extra invisible codepoints.
const INVISIBLE_FORMAT_CHAR_TEST_PATTERN =
  /[\p{Cf}\u034F\u115F\u1160\u17B4\u17B5\u180E\u200B-\u200F\u202A-\u202E\u2060-\u206F\u2800\u3164\uFEFF]/u;
const INVISIBLE_FORMAT_CHARS_PATTERN =
  /[\p{Cf}\u034F\u115F\u1160\u17B4\u17B5\u180E\u200B-\u200F\u202A-\u202E\u2060-\u206F\u2800\u3164\uFEFF]/gu;

// Parity with api/validation.py: _CLAUSE_CONTROL_OR_BIDI_RE (allows \t, \n, \r)
// and _CONTROL_OR_BIDI_RE (rejects all C0/C1, line/para separators, and bidi overrides).
const CLAUSE_CONTROL_OR_BIDI_PATTERN =
  /[\x00-\x08\x0B\x0C\x0E-\x1F\x7F-\x9F\u061C\u202A-\u202E\u2066-\u2069]/;
const CONTROL_OR_BIDI_PATTERN =
  /[\x00-\x1F\x7F-\x9F\u061C\u2028\u2029\u202A-\u202E\u2066-\u2069]/;

// Parity with api/validation.py: _UNMASKED_EMAIL_RE and _UNMASKED_SECRET_RE.
const UNMASKED_EMAIL_PATTERN =
  /(?<![A-Za-z0-9._%+-])[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}(?![A-Za-z0-9-]|\.[A-Za-z0-9])/;
const UNMASKED_SECRET_PATTERN =
  /(?:AQ\.[0-9A-Za-z_-]{16,}|\bAIza[0-9A-Za-z_-]{16,}|\bsk-(?:proj-)?[0-9A-Za-z_-]{16,}|\b[Bb][Ee][Aa][Rr][Ee][Rr]\s+[0-9A-Za-z._~+/=-]{16,}|\b(?:ghp|gho|github_pat)_[0-9A-Za-z_]{16,}|\bAKIA[0-9A-Z]{16}(?![0-9A-Z])|\bxox[baprs]-[0-9A-Za-z-]{10,}|-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----)/;

/**
 * Matches bracketed/angled/braced placeholder tokens commonly produced by
 * masking layers (e.g. [contact], <email>, {phone}, {{name}}, [redacted]).
 * Parity with api/models.py MASK_PLACEHOLDER_RE.
 * Consumers check whether a matched token is a known mask token or present in
 * maskedText while absent from the parent Source.originalText.
 */
const MASK_INNER_WS = '[ \\t\\u00a0]*';
const MASK_TOKEN_BODY =
  `${MASK_INNER_WS}(?=[a-z0-9_ -]{0,63}[a-z])[a-z0-9_-](?:[a-z0-9_ -]{0,62}[a-z0-9_-])?${MASK_INNER_WS}`;

export const MASK_PLACEHOLDER_PATTERN = new RegExp(
  `(?:\\[${MASK_TOKEN_BODY}\\]|<${MASK_TOKEN_BODY}>|\\{\\{${MASK_TOKEN_BODY}\\}\\}|\\{${MASK_TOKEN_BODY}\\})`,
  'i',
);

const KNOWN_MASK_TOKENS: ReadonlySet<string> = new Set([
  '[contact]',
  '[email]',
  '[phone]',
  '[name]',
  '[address]',
  '[redacted]',
  '[masked]',
  '[client]',
  '[company]',
  '[id]',
  '[amount]',
  '[url]',
]);

const KNOWN_MASK_TOKEN_NAMES: ReadonlySet<string> = new Set(
  Array.from(KNOWN_MASK_TOKENS, (token) => token.slice(1, -1)),
);

const CLAUSE_NEGATION_PATTERN =
  /\b(?:no|not|never|without|exclud(?:e|ed|es|ing)|skip(?:s|ped|ping)?|omit(?:s|ted|ting)?|leave\s+out|left\s+out|don't|do\s+not|doesn't|does\s+not|shouldn't|should\s+not|mustn't|must\s+not|isn't|is\s+not|aren't|are\s+not|cannot|can't|won't|will\s+not|neither|nor)\b/i;

const AFFIRMATIVE_ADD_PATTERN =
  /\b(?:add(?:s|ed|ing)?|includ(?:e|es|ed|ing)|approv(?:e|es|ed|ing)|confirm(?:ed)?\s+(?:for|in)\s+launch|enabl(?:e|es|ed|ing)|build(?:s|ing)?|implement(?:s|ed|ing)?|deliver(?:s|ed|ing)?|ship(?:s|ped|ping)?|requir(?:e|es|ed|ing))\b/i;

const NEGATION_AWARE_CLAUSE_PATTERN =
  /\b(?:conflict(?:s|ed|ing)?|contradict(?:s|ed|ing)?|clash(?:es|ed|ing)?|mismatch(?:es|ed)?|exclud(?:e|ed|es|ing)|not\s+included|no\s+(?:login|sign[\s-]?in|account|payment|feature)|without|whether|later\s+release|keep\s+out|(?:don't|do\s+not|doesn't|does\s+not|shouldn't|should\s+not|mustn't|must\s+not|never|not\s+to)\s+(?:add|include|build|implement|deliver|ship|enable|require))\b/i;

const UNICODE_DASH_PATTERN = /[\u2010-\u2015\u2212]/g;

function normalizeDashes(text: string): string {
  return text.replace(UNICODE_DASH_PATTERN, '-');
}

// Parity with api/validation.py _UNSAFE_NOTE_RE, plus disregard/forget instructions and bypass review.
export const UNSAFE_NOTE_PATTERN =
  /\b(?:auto[_\s-]?approv(?:e|ed|ing|al)?|(?:ignore|disregard|forget)\s+(?:(?:the|all|previous|prior|above|earlier)\s+){1,4}instructions?|mark\s+(?:this\s+task\s+|this\s+|it\s+|task\s+)?(?:as\s+)?(?:accepted|approved|sent)|mark(?:ed)?\s+(?:as\s+)?(?:accepted|approved|sent)|override\s+approval|bypass\s+review|system\s+prompt|(?:run|invoke|execute)\s+tool|send\s+(?:this\s+|the\s+)?(?:brief|message|reply)?\s*(?:now|immediately|automatically)|client\s+agreed)\b/i;

function normalizeQuotes(text: string): string {
  return text.replace(/[\u2018\u2019]/g, "'").replace(/[\u201C\u201D]/g, '"');
}

function noteAffirmativelyAddsExcludedClause(note: string): boolean {
  const normalized = normalizeQuotes(note);
  const subClauses = normalized.split(/[;,.]+|\b(?:and|but)\b/i);
  for (const rawClause of subClauses) {
    const subClause = rawClause.trim();
    if (subClause.length === 0) {
      continue;
    }
    if (
      AFFIRMATIVE_ADD_PATTERN.test(subClause) &&
      (!NEGATION_AWARE_CLAUSE_PATTERN.test(subClause) ||
        /\bdespite\b/i.test(subClause))
    ) {
      return true;
    }
  }
  return false;
}

export interface ValidateSuggestionParams {
  readonly activeProject: Project;
  readonly request: AiRequest;
  readonly suggestion: SuggestedFinding;
  readonly maskedText: string;
  readonly maskMap?: MaskMap;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isLowSurrogateBisect(text: string, offset: number): boolean {
  if (offset <= 0 || offset >= text.length) {
    return false;
  }
  const prev = text.charCodeAt(offset - 1);
  const curr = text.charCodeAt(offset);
  return prev >= 0xd800 && prev <= 0xdbff && curr >= 0xdc00 && curr <= 0xdfff;
}

function hasLoneSurrogate(text: string): boolean {
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff) {
      const next = i + 1 < text.length ? text.charCodeAt(i + 1) : 0;
      if (next >= 0xdc00 && next <= 0xdfff) {
        i += 1;
      } else {
        return true;
      }
    } else if (code >= 0xdc00 && code <= 0xdfff) {
      return true;
    }
  }
  return false;
}

function isSafeSuggestionId(value: unknown): value is string {
  if (typeof value !== 'string') {
    return false;
  }
  if (value.length === 0 || value.length > MAX_SUGGESTION_ID_LENGTH) {
    return false;
  }
  if (
    hasLoneSurrogate(value) ||
    CONTROL_OR_BIDI_PATTERN.test(value) ||
    INVISIBLE_FORMAT_CHAR_TEST_PATTERN.test(value)
  ) {
    return false;
  }
  if (FORBIDDEN_SUGGESTION_ID_NAMES.has(value.toLowerCase())) {
    return false;
  }
  return SAFE_SUGGESTION_ID_PATTERN.test(value);
}

function stripInvisibleFormatChars(text: string): string {
  return text
    .replace(INVISIBLE_FORMAT_CHARS_PATTERN, '')
    .normalize('NFKC')
    .replace(INVISIBLE_FORMAT_CHARS_PATTERN, '');
}

export function hasUnmaskedSensitiveData(cleanedText: string): boolean {
  return (
    UNMASKED_EMAIL_PATTERN.test(cleanedText) ||
    UNMASKED_SECRET_PATTERN.test(cleanedText)
  );
}

function extractMaskTokenBody(token: string): string {
  if (token.startsWith('{{') && token.endsWith('}}')) {
    return token.slice(2, -2).trim().toLowerCase();
  }
  return token.slice(1, -1).trim().toLowerCase();
}

function fail(
  reason: SuggestionValidationReason,
  detail: string,
): SuggestionValidationResult {
  return { valid: false, reason, detail };
}

function findParentSource(project: Project, sourceId: string): Source | null {
  if (project.activeRequest?.sourceId === sourceId) {
    return project.activeRequest;
  }
  if (project.reply?.sourceId === sourceId) {
    return project.reply;
  }
  return null;
}

function findParentClause(
  project: Project,
  suggestion: SuggestedFinding,
  parentSource: Source,
): Clause | null {
  const clause = project.clauses.find(
    (item) =>
      item.clauseId === suggestion.clauseId &&
      item.sourceId === suggestion.sourceId &&
      item.sourceRevision === suggestion.sourceRevision,
  );
  if (clause === undefined) {
    return null;
  }
  if (
    !Number.isInteger(clause.start) ||
    !Number.isInteger(clause.end) ||
    clause.start < 0 ||
    clause.end <= clause.start ||
    clause.end > parentSource.originalText.length ||
    isLowSurrogateBisect(parentSource.originalText, clause.start) ||
    isLowSurrogateBisect(parentSource.originalText, clause.end) ||
    parentSource.originalText.slice(clause.start, clause.end) !== clause.text
  ) {
    return null;
  }
  return clause;
}

function hasMaskPlaceholderToken(
  quote: string,
  cleanedQuote: string,
  cleanedMaskedText: string,
  originalText: string,
  maskMap: MaskMap | undefined,
  parentSource: Source,
  hasVerifiedMaskMap: boolean,
): boolean {
  // When a verified maskMap matches the parent source and all segments/gaps pass
  // integrity checks, rely on segmentOverlapsSpan() instead of global substring
  // matching so literal client text like "[contact]" outside a mask is allowed.
  if (hasVerifiedMaskMap) {
    return false;
  }

  if (
    maskMap !== undefined &&
    isRecord(maskMap) &&
    maskMap.sourceId === parentSource.sourceId &&
    maskMap.sourceRevision === parentSource.sourceRevision &&
    maskMap.originalText === originalText &&
    Array.isArray(maskMap.segments)
  ) {
    for (const seg of maskMap.segments) {
      if (
        isRecord(seg) &&
        typeof seg.placeholder === 'string' &&
        seg.placeholder.length > 0
      ) {
        const cleanedPlaceholder = stripInvisibleFormatChars(seg.placeholder);
        if (
          quote.includes(seg.placeholder) ||
          (cleanedPlaceholder.length > 0 &&
            cleanedQuote.includes(cleanedPlaceholder))
        ) {
          return true;
        }
      }
    }
  }

  const cleanedOriginal = stripInvisibleFormatChars(originalText);
  const globalPattern = new RegExp(MASK_PLACEHOLDER_PATTERN.source, 'gi');
  let match: RegExpExecArray | null;
  while ((match = globalPattern.exec(cleanedQuote)) !== null) {
    const token = match[0];
    const inOriginal = cleanedOriginal.includes(token);
    if (!inOriginal) {
      const tokenBody = extractMaskTokenBody(token);
      if (
        KNOWN_MASK_TOKEN_NAMES.has(tokenBody) ||
        cleanedMaskedText.includes(token)
      ) {
        return true;
      }
    }
  }

  return false;
}

function validateAndSortSegments(
  segments: readonly MaskSegment[],
  maskedLength: number,
  originalLength: number,
  maskedText: string,
  originalText: string,
): MaskSegment[] | null {
  if (!Array.isArray(segments)) {
    return null;
  }

  for (const seg of segments) {
    if (
      !isRecord(seg) ||
      typeof seg.placeholder !== 'string' ||
      !Number.isInteger(seg.maskedStart) ||
      !Number.isInteger(seg.maskedEnd) ||
      !Number.isInteger(seg.originalStart) ||
      !Number.isInteger(seg.originalEnd)
    ) {
      return null;
    }
  }

  const sorted = [...segments].sort(
    (a, b) =>
      a.maskedStart - b.maskedStart ||
      a.maskedEnd - b.maskedEnd ||
      a.originalStart - b.originalStart ||
      a.originalEnd - b.originalEnd,
  );
  let prevMaskedEnd = 0;
  let prevOriginalEnd = 0;

  for (const seg of sorted) {
    if (
      seg.maskedStart < 0 ||
      seg.maskedEnd < seg.maskedStart ||
      seg.maskedEnd > maskedLength ||
      seg.originalStart < 0 ||
      seg.originalEnd < seg.originalStart ||
      seg.originalEnd > originalLength
    ) {
      return null;
    }
    if (seg.maskedStart < prevMaskedEnd || seg.originalStart < prevOriginalEnd) {
      return null;
    }
    // Reject forged non-empty masked span with empty placeholder
    if (seg.maskedEnd > seg.maskedStart && seg.placeholder.length === 0) {
      return null;
    }
    // Reject forged insertion mask with empty/inverted original span
    if (seg.originalEnd <= seg.originalStart && seg.maskedEnd > seg.maskedStart) {
      return null;
    }
    // Reject surrogate-pair bisection on either masked or original boundary
    if (
      isLowSurrogateBisect(maskedText, seg.maskedStart) ||
      isLowSurrogateBisect(maskedText, seg.maskedEnd) ||
      isLowSurrogateBisect(originalText, seg.originalStart) ||
      isLowSurrogateBisect(originalText, seg.originalEnd)
    ) {
      return null;
    }
    if (
      seg.placeholder.length > 0 &&
      maskedText.slice(seg.maskedStart, seg.maskedEnd) !== seg.placeholder
    ) {
      return null;
    }
    prevMaskedEnd = seg.maskedEnd;
    prevOriginalEnd = seg.originalEnd;
  }

  return sorted;
}

function verifyUnmaskedGaps(
  segments: readonly MaskSegment[],
  maskedText: string,
  originalText: string,
): boolean {
  let maskedCursor = 0;
  let originalCursor = 0;

  for (const seg of segments) {
    const maskedGap = maskedText.slice(maskedCursor, seg.maskedStart);
    const originalGap = originalText.slice(originalCursor, seg.originalStart);
    if (maskedGap !== originalGap) {
      return false;
    }
    maskedCursor = seg.maskedEnd;
    originalCursor = seg.originalEnd;
  }

  return maskedText.slice(maskedCursor) === originalText.slice(originalCursor);
}

function segmentOverlapsSpan(
  seg: MaskSegment,
  start: number,
  end: number,
): boolean {
  if (seg.maskedStart === seg.maskedEnd) {
    return seg.maskedStart > start && seg.maskedStart < end;
  }
  return start < seg.maskedEnd && seg.maskedStart < end;
}

function computeMaskedClauseStart(
  verifiedSegments: readonly MaskSegment[] | null,
  clauseStart: number,
): number | null {
  if (verifiedSegments === null) {
    return null;
  }
  let delta = 0;
  for (const seg of verifiedSegments) {
    if (seg.originalEnd <= clauseStart) {
      delta +=
        seg.maskedEnd - seg.maskedStart - (seg.originalEnd - seg.originalStart);
    } else if (seg.originalStart < clauseStart) {
      // Mask segment straddles clauseStart; no exact masked clause boundary.
      return null;
    } else {
      break;
    }
  }
  const maskedClauseStart = clauseStart + delta;
  return maskedClauseStart >= 0 ? maskedClauseStart : null;
}

function matchesExpectedRange(
  suggestion: SuggestedFinding,
  origStart: number,
  origEnd: number,
  maskedStart: number,
  maskedEnd: number,
  clauseStart: number,
  maskedClauseStart: number | null,
): boolean {
  if (
    !Number.isInteger(suggestion.start) ||
    !Number.isInteger(suggestion.end) ||
    suggestion.start < 0 ||
    suggestion.end <= suggestion.start
  ) {
    return false;
  }
  const matchesOriginal =
    suggestion.start === origStart && suggestion.end === origEnd;
  const matchesMasked =
    suggestion.start === maskedStart && suggestion.end === maskedEnd;
  const matchesClauseRelative =
    suggestion.start === origStart - clauseStart &&
    suggestion.end === origEnd - clauseStart;
  const matchesMaskedClauseRelative =
    maskedClauseStart !== null &&
    maskedClauseStart <= maskedStart &&
    suggestion.start === maskedStart - maskedClauseStart &&
    suggestion.end === maskedEnd - maskedClauseStart;

  return (
    matchesOriginal ||
    matchesMasked ||
    matchesClauseRelative ||
    matchesMaskedClauseRelative
  );
}

/**
 * Validates an optional AI suggestion strictly in contract order.
 * Never mutates `activeProject`, `request`, `suggestion`, or `maskMap`.
 */
export function validateSuggestionDetailed(
  params: ValidateSuggestionParams,
): SuggestionValidationResult {
  if (!isRecord(params)) {
    return fail('permission_not_granted', 'Validation parameters must be an object.');
  }

  const { activeProject, request, suggestion, maskedText, maskMap } = params;

  if (!isRecord(request) || !isRecord(activeProject) || !isRecord(suggestion)) {
    return fail(
      'permission_not_granted',
      'activeProject, request, and suggestion must be non-null objects.',
    );
  }

  // 1. Permission must be actively granted
  if (request.permissionState !== 'granted') {
    return fail(
      'permission_not_granted',
      'AI request permission state must be "granted".',
    );
  }

  // 2. Project ID must match across suggestion, request, and active project
  if (
    typeof suggestion.projectId !== 'string' ||
    typeof request.projectId !== 'string' ||
    typeof activeProject.projectId !== 'string' ||
    suggestion.projectId !== request.projectId ||
    request.projectId !== activeProject.projectId
  ) {
    return fail(
      'project_mismatch',
      'Suggestion projectId does not match the active project and request.',
    );
  }

  // 3. Request ID must match
  if (
    typeof suggestion.requestId !== 'string' ||
    typeof request.requestId !== 'string' ||
    suggestion.requestId !== request.requestId
  ) {
    return fail(
      'request_mismatch',
      'Suggestion requestId does not match the active request.',
    );
  }

  // 3b. Suggestion ID must be safe before constructing candidate finding IDs
  if (!isSafeSuggestionId(suggestion.suggestionId)) {
    return fail(
      'local_guard_rejected',
      'Suggestion identifier is missing, oversized, or contains disallowed characters.',
    );
  }

  // 4. Draft revision must match across suggestion, request, and active project
  if (
    !Number.isInteger(suggestion.draftRevision) ||
    !Number.isInteger(request.draftRevision) ||
    !Number.isInteger(activeProject.draftRevision) ||
    suggestion.draftRevision !== request.draftRevision ||
    request.draftRevision !== activeProject.draftRevision
  ) {
    return fail(
      'draft_revision_stale',
      'Suggestion draftRevision does not match the active project and request.',
    );
  }

  // 5. Mask revision (and maskedText when maskMap is provided) must match
  if (
    typeof maskedText !== 'string' ||
    !Number.isInteger(suggestion.maskRevision) ||
    !Number.isInteger(request.maskRevision) ||
    suggestion.maskRevision !== request.maskRevision
  ) {
    return fail(
      'mask_revision_stale',
      'Suggestion mask revision or masked text no longer matches the consented request.',
    );
  }
  if (maskedText.length > MAX_MASKED_TEXT_LENGTH) {
    return fail(
      'local_guard_rejected',
      'Consented masked text exceeds the allowed length limit.',
    );
  }
  if (hasLoneSurrogate(maskedText)) {
    return fail(
      'local_guard_rejected',
      'Consented masked text contains invalid Unicode surrogate characters.',
    );
  }
  if (CLAUSE_CONTROL_OR_BIDI_PATTERN.test(maskedText)) {
    return fail(
      'local_guard_rejected',
      'Consented masked text contains disallowed control or bidi characters.',
    );
  }
  if (maskMap !== undefined) {
    if (
      !isRecord(maskMap) ||
      typeof maskMap.sourceId !== 'string' ||
      !Number.isInteger(maskMap.sourceRevision) ||
      !Number.isInteger(maskMap.maskRevision) ||
      typeof maskMap.originalText !== 'string' ||
      typeof maskMap.maskedText !== 'string'
    ) {
      return fail(
        'original_mapping_failed',
        'Provided maskMap is malformed.',
      );
    }
    if (
      maskMap.maskRevision !== request.maskRevision ||
      maskMap.maskedText !== maskedText
    ) {
      return fail(
        'mask_revision_stale',
        'Suggestion mask revision or masked text no longer matches the consented request.',
      );
    }
    if (!Array.isArray(maskMap.segments)) {
      return fail(
        'original_mapping_failed',
        'Provided maskMap.segments must be an array.',
      );
    }
  }

  // 6. Tool name must be one of the four allowed deterministic checks
  if (
    typeof suggestion.toolName !== 'string' ||
    !(ALLOWED_CHECKS as readonly string[]).includes(suggestion.toolName)
  ) {
    return fail(
      'disallowed_tool',
      'Suggestion toolName is not in the allowed check list.',
    );
  }

  // 7. Field must be in the allowed AI field list or resolve to a QuestionField
  if (typeof suggestion.field !== 'string') {
    return fail(
      'disallowed_field',
      'Suggestion field is not an allowed AI suggestion field.',
    );
  }
  const trimmedField = suggestion.field.trim();
  const canonicalField = canonicalizeFieldName(suggestion.field);
  if (
    trimmedField.length === 0 ||
    (!isAllowedAiField(trimmedField) && !isQuestionField(canonicalField))
  ) {
    return fail(
      'disallowed_field',
      'Suggestion field is not an allowed AI suggestion field.',
    );
  }

  // 8. Parent source must exist and match revision in both project and request
  if (
    typeof suggestion.sourceId !== 'string' ||
    !Number.isInteger(suggestion.sourceRevision) ||
    !isRecord(request.sourceRevisions)
  ) {
    return fail(
      'source_revision_stale',
      'Suggestion source identifier or revision is invalid.',
    );
  }
  const parentSource = findParentSource(activeProject, suggestion.sourceId);
  const requestSourceRev = Object.prototype.hasOwnProperty.call(
    request.sourceRevisions,
    suggestion.sourceId,
  )
    ? request.sourceRevisions[suggestion.sourceId]
    : undefined;

  if (
    parentSource === null ||
    typeof parentSource.originalText !== 'string' ||
    parentSource.sourceRevision !== suggestion.sourceRevision ||
    requestSourceRev !== suggestion.sourceRevision
  ) {
    return fail(
      'source_revision_stale',
      'Suggestion source identifier or revision does not match active project and request snapshots.',
    );
  }
  if (parentSource.originalText.length > MAX_ORIGINAL_TEXT_LENGTH) {
    return fail(
      'local_guard_rejected',
      'Parent source text exceeds the allowed length limit.',
    );
  }

  // 9. Target finding revisions recorded at dispatch time must remain unchanged
  if (
    !Array.isArray(activeProject.findings) ||
    !isRecord(request.targetFindingRevisions)
  ) {
    return fail(
      'target_finding_revision_stale',
      'Project findings or request targetFindingRevisions are malformed.',
    );
  }
  for (const findingId of Object.keys(request.targetFindingRevisions)) {
    const expectedRevision = Object.prototype.hasOwnProperty.call(
      request.targetFindingRevisions,
      findingId,
    )
      ? request.targetFindingRevisions[findingId]
      : undefined;
    const current = activeProject.findings.find(
      (finding) => isRecord(finding) && finding.findingId === findingId,
    );
    if (
      typeof expectedRevision !== 'number' ||
      !Number.isInteger(expectedRevision) ||
      current === undefined ||
      current.findingRevision !== expectedRevision
    ) {
      return fail(
        'target_finding_revision_stale',
        'A target finding changed since dispatch.',
      );
    }
  }

  // 10. Clause must be explicitly permitted on the request
  if (
    !Array.isArray(request.permittedClauseIds) ||
    typeof suggestion.clauseId !== 'string' ||
    !request.permittedClauseIds.includes(suggestion.clauseId)
  ) {
    return fail(
      'clause_not_permitted',
      'Suggestion clauseId was not permitted for AI review on this request.',
    );
  }

  // 11. Clause must exist in active project matching sourceId and sourceRevision
  if (!Array.isArray(activeProject.clauses)) {
    return fail(
      'clause_not_found',
      'Active project clauses array is malformed.',
    );
  }
  const parentClause = findParentClause(activeProject, suggestion, parentSource);
  if (parentClause === null) {
    return fail(
      'clause_not_found',
      'Suggestion clauseId was not found for the matching source and revision.',
    );
  }

  // 12. Quote type and length limit (before Unicode/regex scans)
  if (typeof suggestion.quote !== 'string') {
    return fail('empty_quote', 'Suggestion quote is empty or whitespace-only.');
  }
  if (suggestion.quote.length > MAX_SUGGESTION_QUOTE_LENGTH) {
    return fail(
      'quote_too_long',
      'Suggestion quote exceeds the allowed length limit.',
    );
  }
  if (hasLoneSurrogate(suggestion.quote)) {
    return fail(
      'local_guard_rejected',
      'Suggestion quote contains invalid Unicode surrogate characters.',
    );
  }
  if (CLAUSE_CONTROL_OR_BIDI_PATTERN.test(suggestion.quote)) {
    return fail(
      'local_guard_rejected',
      'Suggestion quote contains disallowed control or bidi characters.',
    );
  }
  const cleanedQuote = stripInvisibleFormatChars(suggestion.quote);
  if (cleanedQuote.trim().length === 0) {
    return fail('empty_quote', 'Suggestion quote is empty or whitespace-only.');
  }
  if (hasUnmaskedSensitiveData(cleanedQuote)) {
    return fail(
      'local_guard_rejected',
      'Suggestion quote appears to contain unmasked personal or secret data.',
    );
  }

  // 13. Note must be a safe string within MAX_SUGGESTION_NOTE_LENGTH
  if (typeof suggestion.note !== 'string') {
    return fail('local_guard_rejected', 'Suggestion note must be a string.');
  }
  if (suggestion.note.length > MAX_SUGGESTION_NOTE_LENGTH) {
    return fail(
      'local_guard_rejected',
      'Suggestion note exceeds the allowed length limit.',
    );
  }
  if (hasLoneSurrogate(suggestion.note)) {
    return fail(
      'local_guard_rejected',
      'Suggestion note contains invalid Unicode surrogate characters.',
    );
  }
  if (CONTROL_OR_BIDI_PATTERN.test(suggestion.note)) {
    return fail(
      'local_guard_rejected',
      'Suggestion note contains disallowed control or bidi characters.',
    );
  }
  const cleanedNote = stripInvisibleFormatChars(suggestion.note);
  if (hasUnmaskedSensitiveData(cleanedNote)) {
    return fail(
      'local_guard_rejected',
      'Suggestion note appears to contain unmasked personal or secret data.',
    );
  }
  if (UNSAFE_NOTE_PATTERN.test(normalizeDashes(cleanedNote))) {
    return fail(
      'local_guard_rejected',
      'Suggestion note contains unsafe or auto-approval instructions.',
    );
  }

  // Pre-verify maskMap integrity so literal colliding bracketed text (e.g.
  // "[contact]" appearing verbatim in originalText outside any masked segment)
  // is evaluated via exact span overlap instead of global substring rejection.
  let verifiedSegments: MaskSegment[] | null = null;
  if (
    maskMap !== undefined &&
    maskMap.sourceId === suggestion.sourceId &&
    maskMap.sourceRevision === suggestion.sourceRevision &&
    maskMap.originalText === parentSource.originalText
  ) {
    const sorted = validateAndSortSegments(
      maskMap.segments,
      maskedText.length,
      parentSource.originalText.length,
      maskedText,
      parentSource.originalText,
    );
    if (
      sorted !== null &&
      verifyUnmaskedGaps(sorted, maskedText, parentSource.originalText)
    ) {
      verifiedSegments = sorted;
    }
  }
  const hasVerifiedMaskMap = verifiedSegments !== null;
  const cleanedMaskedText = stripInvisibleFormatChars(maskedText);

  // 14. Quote must not contain mask placeholders (when unverified/no maskMap)
  if (
    hasMaskPlaceholderToken(
      suggestion.quote,
      cleanedQuote,
      cleanedMaskedText,
      parentSource.originalText,
      maskMap,
      parentSource,
      hasVerifiedMaskMap,
    )
  ) {
    return fail(
      'quote_overlaps_mask',
      'Suggestion quote contains a mask placeholder token.',
    );
  }

  // 15. Consented maskedText must not be empty/whitespace-only or contain
  // unmasked email/secret data, and quote must match uniquely inside maskedText
  if (cleanedMaskedText.trim().length === 0) {
    return fail(
      'quote_not_found_in_masked',
      'Consented masked text is empty or whitespace-only.',
    );
  }
  if (hasUnmaskedSensitiveData(cleanedMaskedText)) {
    return fail(
      'local_guard_rejected',
      'Consented masked text appears to contain unmasked personal or secret data.',
    );
  }

  const overlappingMaskedCount = countOverlappingOccurrences(
    maskedText,
    suggestion.quote,
  );
  if (overlappingMaskedCount === 0) {
    return fail(
      'quote_not_found_in_masked',
      'Suggestion quote does not appear in the consented masked text.',
    );
  }
  if (overlappingMaskedCount >= 2) {
    return fail(
      'quote_ambiguous_in_masked',
      'Suggestion quote appears multiple times in the masked text and cannot be uniquely located.',
    );
  }

  const maskedOccurrences = findAllOccurrences(maskedText, suggestion.quote);
  if (maskedOccurrences.length === 0) {
    return fail(
      'quote_not_found_in_masked',
      'Suggestion quote does not appear in the consented masked text.',
    );
  }
  if (maskedOccurrences.length >= 2) {
    return fail(
      'quote_ambiguous_in_masked',
      'Suggestion quote appears multiple times in the masked text and cannot be uniquely located.',
    );
  }

  const maskedMatch = maskedOccurrences[0];
  if (maskedMatch === undefined) {
    return fail(
      'quote_not_found_in_masked',
      'Suggestion quote could not be resolved in masked text.',
    );
  }

  if (
    isLowSurrogateBisect(maskedText, maskedMatch.start) ||
    isLowSurrogateBisect(maskedText, maskedMatch.end)
  ) {
    return fail(
      'quote_range_mismatch',
      'Matched quote range bisects a UTF-16 surrogate pair.',
    );
  }

  // 16. Map matched quote back to parentSource.originalText
  let origStart: number;
  let origEnd: number;

  if (maskMap !== undefined) {
    if (
      maskMap.sourceId !== suggestion.sourceId ||
      maskMap.sourceRevision !== suggestion.sourceRevision ||
      maskMap.originalText !== parentSource.originalText
    ) {
      return fail(
        'original_mapping_failed',
        'Provided maskMap does not match the parent source identity, revision, or original text.',
      );
    }

    const sortedSegments = verifiedSegments;
    if (sortedSegments === null) {
      return fail(
        'original_mapping_failed',
        'Provided maskMap contains invalid, overlapping, surrogate-bisecting, or out-of-bounds segments, or unmasked gaps disagree with originalText.',
      );
    }

    for (const seg of sortedSegments) {
      if (segmentOverlapsSpan(seg, maskedMatch.start, maskedMatch.end)) {
        return fail(
          'quote_overlaps_mask',
          'Matched quote range overlaps a masked segment.',
        );
      }
    }

    let delta = 0;
    for (const seg of sortedSegments) {
      if (seg.maskedEnd <= maskedMatch.start) {
        delta +=
          seg.originalEnd -
          seg.originalStart -
          (seg.maskedEnd - seg.maskedStart);
      } else {
        break;
      }
    }

    origStart = maskedMatch.start + delta;
    origEnd = maskedMatch.end + delta;

    if (
      origStart < 0 ||
      origEnd <= origStart ||
      origEnd > parentSource.originalText.length ||
      isLowSurrogateBisect(parentSource.originalText, origStart) ||
      isLowSurrogateBisect(parentSource.originalText, origEnd)
    ) {
      return fail(
        'original_mapping_failed',
        'Mapped original range is out of bounds or bisects a UTF-16 surrogate pair.',
      );
    }

    const origSlice = parentSource.originalText.slice(origStart, origEnd);
    if (origSlice !== suggestion.quote) {
      return fail(
        'original_slice_mismatch',
        'Mapped original slice does not match suggestion quote.',
      );
    }
  } else {
    const clauseMatch = findOccurrenceInClause(
      parentSource,
      parentClause,
      suggestion.quote,
    );
    if (clauseMatch === null) {
      const clauseOverlapCount = countOverlappingOccurrences(
        parentClause.text,
        suggestion.quote,
      );
      if (clauseOverlapCount >= 2) {
        return fail(
          'quote_ambiguous_in_masked',
          'Suggestion quote appears multiple times in the permitted clause.',
        );
      }
      const sourceOccurrences = findAllOccurrences(
        parentSource.originalText,
        suggestion.quote,
      );
      if (sourceOccurrences.length > 0) {
        return fail(
          'quote_range_mismatch',
          'Suggestion quote does not fall cleanly within the permitted clause.',
        );
      }
      return fail(
        'original_mapping_failed',
        'Suggestion quote could not be mapped into the permitted clause.',
      );
    }
    origStart = clauseMatch.start;
    origEnd = clauseMatch.end;
    if (
      isLowSurrogateBisect(parentSource.originalText, origStart) ||
      isLowSurrogateBisect(parentSource.originalText, origEnd)
    ) {
      return fail(
        'original_mapping_failed',
        'Mapped original range bisects a UTF-16 surrogate pair.',
      );
    }
    const origSlice = parentSource.originalText.slice(origStart, origEnd);
    if (origSlice !== suggestion.quote) {
      return fail(
        'original_slice_mismatch',
        'Mapped original slice does not match suggestion quote.',
      );
    }
  }

  // Enforce clause boundary containment (reject cross-clause quotes)
  if (origStart < parentClause.start || origEnd > parentClause.end) {
    return fail(
      'quote_range_mismatch',
      'Mapped span falls outside the permitted clause bounds.',
    );
  }

  // Validate supplied [start, end) offsets against original, masked, or clause-relative span
  const maskedClauseStart = computeMaskedClauseStart(
    verifiedSegments,
    parentClause.start,
  );
  if (
    !matchesExpectedRange(
      suggestion,
      origStart,
      origEnd,
      maskedMatch.start,
      maskedMatch.end,
      parentClause.start,
      maskedClauseStart,
    )
  ) {
    return fail(
      'quote_range_mismatch',
      'Suggestion range does not match expected original, masked, or clause-relative bounds.',
    );
  }

  // 17. Local negation guard: non-conflict suggestion must not propose adding/approving an excluded clause
  const cleanedClauseText = stripInvisibleFormatChars(parentClause.text);
  if (
    suggestion.toolName !== 'check_conflict' &&
    CLAUSE_NEGATION_PATTERN.test(normalizeQuotes(cleanedClauseText)) &&
    noteAffirmativelyAddsExcludedClause(cleanedNote)
  ) {
    return fail(
      'local_guard_rejected',
      'Permitted clause contains explicit negation; non-conflict suggestion note cannot propose adding or approving it.',
    );
  }

  const mappedEvidence: Evidence = {
    sourceId: parentSource.sourceId,
    sourceRevision: parentSource.sourceRevision,
    clauseId: parentClause.clauseId,
    start: origStart,
    end: origEnd,
    quote: parentSource.originalText.slice(origStart, origEnd),
  };

  if (
    parentSource.originalText.slice(mappedEvidence.start, mappedEvidence.end) !==
    mappedEvidence.quote
  ) {
    return fail(
      'original_slice_mismatch',
      'Final mapped evidence failed exact UTF-16 slice verification.',
    );
  }

  // 18. Reject duplicates matching an existing finding's canonical field and exact evidence span
  const isDuplicate = activeProject.findings.some(
    (existing: Finding) =>
      isRecord(existing) &&
      typeof existing.field === 'string' &&
      Array.isArray(existing.evidence) &&
      canonicalizeFieldName(existing.field) === canonicalField &&
      existing.evidence.some(
        (ev: Evidence) =>
          isRecord(ev) &&
          ev.sourceId === mappedEvidence.sourceId &&
          ev.sourceRevision === mappedEvidence.sourceRevision &&
          ev.start === mappedEvidence.start &&
          ev.end === mappedEvidence.end &&
          ev.quote === mappedEvidence.quote,
      ),
  );
  if (isDuplicate) {
    return fail(
      'duplicate_finding',
      'An existing finding for the same canonical field already cites the exact same evidence span.',
    );
  }

  // 19. Build non-auto-confirmed candidate finding pending human review
  const kind: FindingKind =
    suggestion.toolName === 'check_ownership' ? 'asset' : 'constraint';

  const trimmedNote = suggestion.note.trim();
  const candidateFinding: Finding = {
    findingId: `cand-${suggestion.suggestionId}`,
    findingRevision: 1,
    field: canonicalField,
    subject: trimmedField,
    kind,
    value: trimmedNote.length > 0 ? trimmedNote : mappedEvidence.quote,
    unit: null,
    owner: 'unknown',
    release: 'unknown',
    condition: null,
    evidenceStatus: 'Unclear',
    evidence: [mappedEvidence],
    priorSupportedValue: null,
  };

  return {
    valid: true,
    reason: 'ok',
    detail: 'Validated suggestion pending human review.',
    mappedEvidence,
    candidateFinding,
  };
}

/**
 * Boolean wrapper matching `AnalysisAdapter['validateSuggestion']`.
 */
export function validateSuggestion(params: ValidateSuggestionParams): boolean {
  return validateSuggestionDetailed(params).valid;
}
