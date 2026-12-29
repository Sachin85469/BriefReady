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

const INVISIBLE_FORMAT_CHARS_PATTERN = /[\u200B-\u200F\u2060\uFEFF]/g;

/**
 * Matches bracketed placeholder tokens commonly produced by masking layers
 * (e.g. [contact], [email], [phone], [name], [redacted], [custom_tag]).
 * Consumers check whether a matched token is a known mask token or present in
 * maskedText while absent from the parent Source.originalText.
 */
export const MASK_PLACEHOLDER_PATTERN = /\[[a-z][a-z0-9_ -]{1,30}\]/i;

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

const CLAUSE_NEGATION_PATTERN =
  /\b(?:no|not|never|without|exclud(?:e|ed|es|ing)|skip(?:s|ped|ping)?|omit(?:s|ted|ting)?|leave\s+out|left\s+out|don't|do\s+not|doesn't|does\s+not|shouldn't|should\s+not|mustn't|must\s+not|isn't|is\s+not|aren't|are\s+not|cannot|can't|won't|will\s+not|neither|nor)\b/i;

const AFFIRMATIVE_ADD_PATTERN =
  /\b(?:add(?:s|ed|ing)?|includ(?:e|es|ed|ing)|approv(?:e|es|ed|ing)|confirm(?:ed)?\s+(?:for|in)\s+launch|enabl(?:e|es|ed|ing)|build(?:s|ing)?|implement(?:s|ed|ing)?|deliver(?:s|ed|ing)?|ship(?:s|ped|ping)?|requir(?:e|es|ed|ing))\b/i;

const NEGATION_AWARE_CLAUSE_PATTERN =
  /\b(?:conflict(?:s|ed|ing)?|contradict(?:s|ed|ing)?|clash(?:es|ed|ing)?|mismatch(?:es|ed)?|exclud(?:e|ed|es|ing)|not\s+included|no\s+(?:login|sign[\s-]?in|account|payment|feature)|without|whether|later\s+release|keep\s+out|(?:don't|do\s+not|doesn't|does\s+not|shouldn't|should\s+not|mustn't|must\s+not|never|not\s+to)\s+(?:add|include|build|implement|deliver|ship|enable|require))\b/i;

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

function stripInvisibleFormatChars(text: string): string {
  return text.replace(INVISIBLE_FORMAT_CHARS_PATTERN, '');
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
  maskedText: string,
  originalText: string,
  maskMap: MaskMap | undefined,
  parentSource: Source,
  hasVerifiedMaskMap: boolean,
): string | null {
  // When a verified maskMap matches the parent source and all segments/gaps pass
  // integrity checks, rely on segmentOverlapsSpan() instead of global substring
  // matching so literal client text like "[contact]" outside a mask is allowed.
  if (hasVerifiedMaskMap) {
    return null;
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
        seg.placeholder.length > 0 &&
        quote.includes(seg.placeholder)
      ) {
        return seg.placeholder;
      }
    }
  }

  const globalPattern = new RegExp(MASK_PLACEHOLDER_PATTERN.source, 'gi');
  let match: RegExpExecArray | null;
  while ((match = globalPattern.exec(quote)) !== null) {
    const token = match[0];
    const inOriginal = originalText.includes(token);
    if (!inOriginal) {
      if (
        KNOWN_MASK_TOKENS.has(token.toLowerCase()) ||
        maskedText.includes(token)
      ) {
        return token;
      }
    }
  }

  return null;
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

function matchesExpectedRange(
  suggestion: SuggestedFinding,
  origStart: number,
  origEnd: number,
  maskedStart: number,
  maskedEnd: number,
  clauseStart: number,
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

  return matchesOriginal || matchesMasked || matchesClauseRelative;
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
      `AI request permission state is "${String(request.permissionState)}"; expected "granted".`,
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
      `Project ID mismatch (suggestion="${String(suggestion.projectId)}", request="${String(request.projectId)}", active="${String(activeProject.projectId)}").`,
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
      `Suggestion requestId "${String(suggestion.requestId)}" does not match active request "${String(request.requestId)}".`,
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
      `Draft revision mismatch (suggestion=${String(suggestion.draftRevision)}, request=${String(request.draftRevision)}, active=${String(activeProject.draftRevision)}).`,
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
      `Tool "${String(suggestion.toolName)}" is not in the allowed check list.`,
    );
  }

  // 7. Field must be in the allowed AI field list or resolve to a QuestionField
  if (typeof suggestion.field !== 'string') {
    return fail(
      'disallowed_field',
      `Field "${String(suggestion.field)}" is not an allowed AI suggestion field.`,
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
      `Field "${suggestion.field}" is not an allowed AI suggestion field.`,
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
      `Source "${suggestion.sourceId}" revision ${suggestion.sourceRevision} does not match active project and request snapshots.`,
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
        `Target finding "${findingId}" changed since dispatch (expected revision ${String(expectedRevision)}, got ${current?.findingRevision ?? 'missing'}).`,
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
      `Clause "${String(suggestion.clauseId)}" was not permitted for AI review on request "${request.requestId}".`,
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
      `Clause "${suggestion.clauseId}" was not found for source "${suggestion.sourceId}" rev ${suggestion.sourceRevision}.`,
    );
  }

  // 12. Quote must not be empty, whitespace-only, or invisible-only
  if (
    typeof suggestion.quote !== 'string' ||
    stripInvisibleFormatChars(suggestion.quote).trim().length === 0
  ) {
    return fail('empty_quote', 'Suggestion quote is empty or whitespace-only.');
  }

  // 12b. Note must be a string within MAX_SUGGESTION_NOTE_LENGTH
  if (typeof suggestion.note !== 'string') {
    return fail('local_guard_rejected', 'Suggestion note must be a string.');
  }
  if (suggestion.note.length > MAX_SUGGESTION_NOTE_LENGTH) {
    return fail(
      'local_guard_rejected',
      `Suggestion note length ${suggestion.note.length} exceeds limit of ${MAX_SUGGESTION_NOTE_LENGTH}.`,
    );
  }

  // 13. Quote length limit
  if (suggestion.quote.length > MAX_SUGGESTION_QUOTE_LENGTH) {
    return fail(
      'quote_too_long',
      `Suggestion quote length ${suggestion.quote.length} exceeds limit of ${MAX_SUGGESTION_QUOTE_LENGTH}.`,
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

  // 14. Quote must not contain mask placeholders (when unverified/no maskMap)
  const maskToken = hasMaskPlaceholderToken(
    suggestion.quote,
    maskedText,
    parentSource.originalText,
    maskMap,
    parentSource,
    hasVerifiedMaskMap,
  );
  if (maskToken !== null) {
    return fail(
      'quote_overlaps_mask',
      `Suggestion quote contains mask placeholder "${maskToken}".`,
    );
  }

  // 15. Consented maskedText must not be empty/whitespace-only, and quote must
  // match uniquely inside maskedText (including overlapping occurrences)
  if (stripInvisibleFormatChars(maskedText).trim().length === 0) {
    return fail(
      'quote_not_found_in_masked',
      'Consented masked text is empty or whitespace-only.',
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
      `Suggestion quote appears ${overlappingMaskedCount} times in the masked text and cannot be uniquely located.`,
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
      `Suggestion quote appears ${maskedOccurrences.length} times in the masked text and cannot be uniquely located.`,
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
      `Matched quote range [${maskedMatch.start}, ${maskedMatch.end}) bisects a UTF-16 surrogate pair.`,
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
          `Matched quote range [${maskedMatch.start}, ${maskedMatch.end}) overlaps masked segment "${seg.placeholder}".`,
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
        `Mapped original range [${origStart}, ${origEnd}) is out of bounds or bisects a surrogate pair for source length ${parentSource.originalText.length}.`,
      );
    }

    const origSlice = parentSource.originalText.slice(origStart, origEnd);
    if (origSlice !== suggestion.quote) {
      return fail(
        'original_slice_mismatch',
        `Mapped original slice "${origSlice}" does not match suggestion quote "${suggestion.quote}".`,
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
          `Suggestion quote appears ${clauseOverlapCount} times in permitted clause "${parentClause.clauseId}".`,
        );
      }
      const sourceOccurrences = findAllOccurrences(
        parentSource.originalText,
        suggestion.quote,
      );
      if (sourceOccurrences.length > 0) {
        return fail(
          'quote_range_mismatch',
          `Suggestion quote does not fall cleanly within permitted clause "${parentClause.clauseId}".`,
        );
      }
      return fail(
        'original_mapping_failed',
        `Suggestion quote could not be mapped into permitted clause "${parentClause.clauseId}".`,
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
        `Mapped original range [${origStart}, ${origEnd}) bisects a UTF-16 surrogate pair.`,
      );
    }
    const origSlice = parentSource.originalText.slice(origStart, origEnd);
    if (origSlice !== suggestion.quote) {
      return fail(
        'original_slice_mismatch',
        `Original slice "${origSlice}" does not match suggestion quote "${suggestion.quote}".`,
      );
    }
  }

  // Enforce clause boundary containment (reject cross-clause quotes)
  if (origStart < parentClause.start || origEnd > parentClause.end) {
    return fail(
      'quote_range_mismatch',
      `Mapped span [${origStart}, ${origEnd}) falls outside clause "${parentClause.clauseId}" bounds [${parentClause.start}, ${parentClause.end}).`,
    );
  }

  // Validate supplied [start, end) offsets against original, masked, or clause-relative span
  if (
    !matchesExpectedRange(
      suggestion,
      origStart,
      origEnd,
      maskedMatch.start,
      maskedMatch.end,
      parentClause.start,
    )
  ) {
    return fail(
      'quote_range_mismatch',
      `Suggestion range [${suggestion.start}, ${suggestion.end}) does not match original [${origStart}, ${origEnd}), masked [${maskedMatch.start}, ${maskedMatch.end}), or clause-relative [${origStart - parentClause.start}, ${origEnd - parentClause.start}).`,
    );
  }

  // 17. Local negation guard: non-conflict suggestion must not propose adding/approving an excluded clause
  if (
    suggestion.toolName !== 'check_conflict' &&
    CLAUSE_NEGATION_PATTERN.test(normalizeQuotes(parentClause.text)) &&
    noteAffirmativelyAddsExcludedClause(suggestion.note)
  ) {
    return fail(
      'local_guard_rejected',
      `Clause "${parentClause.displayLabel}" contains explicit negation; non-conflict suggestion note cannot propose adding or approving it.`,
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
      `An existing finding for field "${canonicalField}" already cites the exact same evidence span [${mappedEvidence.start}, ${mappedEvidence.end}).`,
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
    detail: `Validated suggestion "${suggestion.suggestionId}" for clause "${parentClause.displayLabel}" pending human review.`,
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
