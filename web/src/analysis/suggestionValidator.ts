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
): string | null {
  if (
    maskMap !== undefined &&
    maskMap.sourceId === parentSource.sourceId &&
    maskMap.sourceRevision === parentSource.sourceRevision &&
    maskMap.originalText === originalText
  ) {
    for (const seg of maskMap.segments) {
      if (seg.placeholder.length > 0 && quote.includes(seg.placeholder)) {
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
): MaskSegment[] | null {
  const sorted = [...segments].sort((a, b) => a.maskedStart - b.maskedStart);
  let prevMaskedEnd = 0;
  let prevOriginalEnd = 0;

  for (const seg of sorted) {
    if (
      !Number.isInteger(seg.maskedStart) ||
      !Number.isInteger(seg.maskedEnd) ||
      !Number.isInteger(seg.originalStart) ||
      !Number.isInteger(seg.originalEnd)
    ) {
      return null;
    }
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
  const { activeProject, request, suggestion, maskedText, maskMap } = params;

  // 1. Permission must be actively granted
  if (request.permissionState !== 'granted') {
    return fail(
      'permission_not_granted',
      `AI request permission state is "${request.permissionState}"; expected "granted".`,
    );
  }

  // 2. Project ID must match across suggestion, request, and active project
  if (
    suggestion.projectId !== request.projectId ||
    request.projectId !== activeProject.projectId
  ) {
    return fail(
      'project_mismatch',
      `Project ID mismatch (suggestion="${suggestion.projectId}", request="${request.projectId}", active="${activeProject.projectId}").`,
    );
  }

  // 3. Request ID must match
  if (suggestion.requestId !== request.requestId) {
    return fail(
      'request_mismatch',
      `Suggestion requestId "${suggestion.requestId}" does not match active request "${request.requestId}".`,
    );
  }

  // 4. Draft revision must match across suggestion, request, and active project
  if (
    suggestion.draftRevision !== request.draftRevision ||
    request.draftRevision !== activeProject.draftRevision
  ) {
    return fail(
      'draft_revision_stale',
      `Draft revision mismatch (suggestion=${suggestion.draftRevision}, request=${request.draftRevision}, active=${activeProject.draftRevision}).`,
    );
  }

  // 5. Mask revision (and maskedText when maskMap is provided) must match
  if (
    suggestion.maskRevision !== request.maskRevision ||
    (maskMap !== undefined &&
      (maskMap.maskRevision !== request.maskRevision ||
        maskMap.maskedText !== maskedText))
  ) {
    return fail(
      'mask_revision_stale',
      'Suggestion mask revision or masked text no longer matches the consented request.',
    );
  }

  // 6. Tool name must be one of the four allowed deterministic checks
  if (!(ALLOWED_CHECKS as readonly string[]).includes(suggestion.toolName)) {
    return fail(
      'disallowed_tool',
      `Tool "${suggestion.toolName}" is not in the allowed check list.`,
    );
  }

  // 7. Field must be in the allowed AI field list or resolve to a QuestionField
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
  const parentSource = findParentSource(activeProject, suggestion.sourceId);
  const requestSourceRev = Object.prototype.hasOwnProperty.call(
    request.sourceRevisions,
    suggestion.sourceId,
  )
    ? request.sourceRevisions[suggestion.sourceId]
    : undefined;

  if (
    parentSource === null ||
    parentSource.sourceRevision !== suggestion.sourceRevision ||
    requestSourceRev !== suggestion.sourceRevision
  ) {
    return fail(
      'source_revision_stale',
      `Source "${suggestion.sourceId}" revision ${suggestion.sourceRevision} does not match active project and request snapshots.`,
    );
  }

  // 9. Target finding revisions recorded at dispatch time must remain unchanged
  for (const [findingId, expectedRevision] of Object.entries(
    request.targetFindingRevisions,
  )) {
    const current = activeProject.findings.find(
      (finding) => finding.findingId === findingId,
    );
    if (current === undefined || current.findingRevision !== expectedRevision) {
      return fail(
        'target_finding_revision_stale',
        `Target finding "${findingId}" changed since dispatch (expected revision ${expectedRevision}, got ${current?.findingRevision ?? 'missing'}).`,
      );
    }
  }

  // 10. Clause must be explicitly permitted on the request
  if (!request.permittedClauseIds.includes(suggestion.clauseId)) {
    return fail(
      'clause_not_permitted',
      `Clause "${suggestion.clauseId}" was not permitted for AI review on request "${request.requestId}".`,
    );
  }

  // 11. Clause must exist in active project matching sourceId and sourceRevision
  const parentClause = findParentClause(activeProject, suggestion, parentSource);
  if (parentClause === null) {
    return fail(
      'clause_not_found',
      `Clause "${suggestion.clauseId}" was not found for source "${suggestion.sourceId}" rev ${suggestion.sourceRevision}.`,
    );
  }

  // 12. Quote must not be empty or whitespace-only
  if (suggestion.quote.trim().length === 0) {
    return fail('empty_quote', 'Suggestion quote is empty or whitespace-only.');
  }

  // 13. Quote length limit
  if (suggestion.quote.length > MAX_SUGGESTION_QUOTE_LENGTH) {
    return fail(
      'quote_too_long',
      `Suggestion quote length ${suggestion.quote.length} exceeds limit of ${MAX_SUGGESTION_QUOTE_LENGTH}.`,
    );
  }

  // 14. Quote must not contain mask placeholders
  const maskToken = hasMaskPlaceholderToken(
    suggestion.quote,
    maskedText,
    parentSource.originalText,
    maskMap,
    parentSource,
  );
  if (maskToken !== null) {
    return fail(
      'quote_overlaps_mask',
      `Suggestion quote contains mask placeholder "${maskToken}".`,
    );
  }

  // 15. Quote must match uniquely inside maskedText (including overlapping occurrences)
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

    const sortedSegments = validateAndSortSegments(
      maskMap.segments,
      maskedText.length,
      parentSource.originalText.length,
      maskedText,
    );
    if (sortedSegments === null) {
      return fail(
        'original_mapping_failed',
        'Provided maskMap contains invalid, overlapping, or out-of-bounds segments.',
      );
    }

    if (!verifyUnmaskedGaps(sortedSegments, maskedText, parentSource.originalText)) {
      return fail(
        'original_mapping_failed',
        'Provided maskMap unmasked text gaps do not match the parent source originalText.',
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
      origEnd > parentSource.originalText.length
    ) {
      return fail(
        'original_mapping_failed',
        `Mapped original range [${origStart}, ${origEnd}) is out of bounds for source length ${parentSource.originalText.length}.`,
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
    (existing) =>
      canonicalizeFieldName(existing.field) === canonicalField &&
      existing.evidence.some(
        (ev) =>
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
