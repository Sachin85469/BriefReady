/**
 * Pure, zero-mutation source indexing, UTF-16 offset mapping, and evidence
 * verification helpers. Every Evidence produced here strictly satisfies:
 *   source.originalText.slice(evidence.start, evidence.end) === evidence.quote
 */

import type { Clause, Evidence, Source } from '../contracts';
import type {
  EvidenceVerificationResult,
  NormalizedTextMap,
  SourceIndex,
  SourceRecheckResult,
  TextOccurrence,
} from './types';

interface Span {
  readonly start: number;
  readonly end: number;
}

const URL_PATTERN = /\b(?:https?:\/\/|www\.)[^\s<>"{}|\\^`]+/gi;
const TRAILING_URL_PUNCTUATION = /[.,;:!?)'"\u2019\u201D\]]$/;

const ALWAYS_ABBREVIATIONS: ReadonlySet<string> = new Set([
  'e.g',
  'i.e',
  'vs',
  'mr',
  'mrs',
  'ms',
  'dr',
  'prof',
  'sr',
  'jr',
  'approx',
  'incl',
  'excl',
  'fig',
  'dept',
  'est',
  'ref',
]);

const SENTENCE_ENDABLE_ABBREVIATIONS: ReadonlySet<string> = new Set([
  'etc',
  'a.m',
  'p.m',
  'u.s',
  'u.k',
  'min',
  'max',
]);

const HTML_ENTITY_BEFORE_SEMI = /&(?:#[0-9]+|#x[0-9a-fA-F]+|[A-Za-z][A-Za-z0-9]*)$/;

const CLOSING_WRAPPERS = new Set(['"', "'", '\u201D', '\u2019', ')', ']']);

function findUrlSpans(text: string): Span[] {
  const spans: Span[] = [];
  URL_PATTERN.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = URL_PATTERN.exec(text)) !== null) {
    const start = match.index;
    let end = start + match[0].length;
    while (end > start) {
      const lastChar = text[end - 1];
      if (lastChar !== undefined && TRAILING_URL_PUNCTUATION.test(lastChar)) {
        end -= 1;
      } else {
        break;
      }
    }
    if (end > start) {
      spans.push({ start, end });
    }
  }
  return spans;
}

function isInsideSpans(index: number, spans: readonly Span[]): boolean {
  for (const span of spans) {
    if (index >= span.start && index < span.end) {
      return true;
    }
  }
  return false;
}

function isAsciiDigit(ch: string | undefined): boolean {
  return ch !== undefined && ch >= '0' && ch <= '9';
}

function isWhitespaceChar(ch: string | undefined): boolean {
  return ch !== undefined && /\s/u.test(ch);
}

function isWordChar(ch: string | undefined): boolean {
  return ch !== undefined && /[\p{L}\p{N}_]/u.test(ch);
}

function getPreviousCodePointChar(text: string, index: number): string | undefined {
  if (index <= 0) {
    return undefined;
  }
  const prevUnit = text.charCodeAt(index - 1);
  if (prevUnit >= 0xdc00 && prevUnit <= 0xdfff && index >= 2) {
    const highUnit = text.charCodeAt(index - 2);
    if (highUnit >= 0xd800 && highUnit <= 0xdbff) {
      return text.slice(index - 2, index);
    }
  }
  return text[index - 1];
}

function getNextCodePointChar(text: string, index: number): string | undefined {
  if (index >= text.length) {
    return undefined;
  }
  const unit = text.charCodeAt(index);
  if (unit >= 0xd800 && unit <= 0xdbff && index + 1 < text.length) {
    const lowUnit = text.charCodeAt(index + 1);
    if (lowUnit >= 0xdc00 && lowUnit <= 0xdfff) {
      return text.slice(index, index + 2);
    }
  }
  return text[index];
}

function passesWordBoundary(
  text: string,
  start: number,
  end: number,
): boolean {
  const firstChar = getNextCodePointChar(text, start);
  const lastChar = getPreviousCodePointChar(text, end);

  if (isWordChar(firstChar)) {
    const prevChar = getPreviousCodePointChar(text, start);
    if (isWordChar(prevChar)) {
      return false;
    }
  }

  if (isWordChar(lastChar)) {
    const nextChar = getNextCodePointChar(text, end);
    if (isWordChar(nextChar)) {
      return false;
    }
  }

  return true;
}

function isLowSurrogateBisect(text: string, index: number): boolean {
  if (index <= 0 || index >= text.length) {
    return false;
  }
  const code = text.charCodeAt(index);
  if (code < 0xdc00 || code > 0xdfff) {
    return false;
  }
  const prev = text.charCodeAt(index - 1);
  return prev >= 0xd800 && prev <= 0xdbff;
}

function getNextNonWhitespaceChar(text: string, startIndex: number): string | undefined {
  let idx = startIndex;
  while (idx < text.length && isWhitespaceChar(text[idx])) {
    idx += 1;
  }
  return getNextCodePointChar(text, idx);
}

function isUppercaseLetter(ch: string | undefined): boolean {
  return ch !== undefined && /\p{Lu}/u.test(ch);
}

function isHtmlEntityEndingAt(text: string, semiIndex: number): boolean {
  const windowStart = Math.max(0, semiIndex - 16);
  return HTML_ENTITY_BEFORE_SEMI.test(text.slice(windowStart, semiIndex));
}

function isAbbreviationBeforeDot(text: string, dotIndex: number): boolean {
  // Scan backwards over ASCII letters and internal dots (e.g., e.g, i.e, a.m, Dr).
  let tokenStart = dotIndex;
  while (tokenStart > 0) {
    const ch = text[tokenStart - 1];
    if (ch !== undefined && /[A-Za-z.]/.test(ch)) {
      tokenStart -= 1;
    } else {
      break;
    }
  }
  const rawToken = text.slice(tokenStart, dotIndex).replace(/^\.+/, '').toLowerCase();
  if (rawToken.length === 0) {
    return false;
  }
  if (ALWAYS_ABBREVIATIONS.has(rawToken)) {
    return true;
  }
  // 'no' is only an abbreviation when followed by whitespace + digit (e.g. "No. 5")
  if (rawToken === 'no') {
    const afterDot = text[dotIndex + 1];
    const nextNonWs = getNextNonWhitespaceChar(text, dotIndex + 1);
    return isWhitespaceChar(afterDot) && isAsciiDigit(nextNonWs);
  }
  // Tokens like etc., a.m., p.m., U.S., U.K., min., max. may end a sentence
  // when followed by end-of-text or whitespace + uppercase sentence starter.
  if (SENTENCE_ENDABLE_ABBREVIATIONS.has(rawToken)) {
    const nextNonWs = getNextNonWhitespaceChar(text, dotIndex + 1);
    if (nextNonWs === undefined || isUppercaseLetter(nextNonWs)) {
      return false;
    }
    return true;
  }
  // Multi-dot initialisms in progress, e.g., the first dot in "e.g." or "U.S."
  const nextChar = text[dotIndex + 1];
  const afterNext = text[dotIndex + 2];
  if (
    rawToken.length === 1 &&
    nextChar !== undefined &&
    /[A-Za-z]/.test(nextChar) &&
    afterNext === '.'
  ) {
    return true;
  }
  return false;
}

function findSentenceBreakEnd(
  text: string,
  punctIndex: number,
  urlSpans: readonly Span[],
): number | null {
  if (isInsideSpans(punctIndex, urlSpans)) {
    return null;
  }

  const ch = text[punctIndex];
  if (ch === ';') {
    if (isHtmlEntityEndingAt(text, punctIndex)) {
      return null;
    }
    let end = punctIndex + 1;
    while (end < text.length) {
      const nextCh = text[end];
      if (nextCh !== undefined && CLOSING_WRAPPERS.has(nextCh)) {
        end += 1;
      } else {
        break;
      }
    }
    if (end < text.length && !isWhitespaceChar(text[end])) {
      return null;
    }
    return end;
  }

  if (ch === '।' || ch === '॥') return punctIndex + 1;
  if (ch !== '.' && ch !== '!' && ch !== '?') {
    return null;
  }

  if (ch === '.') {
    const prev = text[punctIndex - 1];
    const next = text[punctIndex + 1];
    // Decimal or version number (e.g., 2.5, ₹40,000.50, 1.2.3)
    if (isAsciiDigit(prev) && isAsciiDigit(next)) {
      return null;
    }
    // Common abbreviations and initialisms (e.g., i.e., vs., Dr., etc.)
    if (isAbbreviationBeforeDot(text, punctIndex)) {
      return null;
    }
    // Keep ellipsis/consecutive dots together until the final punctuation mark
    if (next === '.') {
      return null;
    }
  }

  // Advance through consecutive sentence-ending punctuation (e.g., "?!", "!!")
  let end = punctIndex + 1;
  while (end < text.length) {
    const nextCh = text[end];
    if (nextCh === '.' || nextCh === '!' || nextCh === '?') {
      end += 1;
    } else {
      break;
    }
  }

  // Include immediately following closing quotes/parens (e.g., `"Done." Next.`)
  while (end < text.length) {
    const nextCh = text[end];
    if (nextCh !== undefined && CLOSING_WRAPPERS.has(nextCh)) {
      end += 1;
    } else {
      break;
    }
  }

  // Only treat as a clause break at end-of-text or before whitespace
  if (end < text.length && !isWhitespaceChar(text[end])) {
    return null;
  }

  return end;
}

function trimSpanOffsets(text: string, rawStart: number, rawEnd: number): Span | null {
  let start = rawStart;
  let end = rawEnd;
  while (start < end && isWhitespaceChar(text[start])) {
    start += 1;
  }
  while (end > start && isWhitespaceChar(text[end - 1])) {
    end -= 1;
  }
  if (start >= end) {
    return null;
  }
  return { start, end };
}

/**
 * Splits a Source into ordered Clause records with exact UTF-16 [start, end)
 * offsets into source.originalText. Never mutates or trims source.originalText.
 */
export function indexSource(source: Source): SourceIndex {
  const text = source.originalText;
  const urlSpans = findUrlSpans(text);
  const rawSpans: Span[] = [];

  let segmentStart = 0;
  let i = 0;

  while (i < text.length) {
    const ch = text[i];

    // Line breaks always end the current clause
    if (ch === '\r' || ch === '\n') {
      const trimmed = trimSpanOffsets(text, segmentStart, i);
      if (trimmed !== null) {
        rawSpans.push(trimmed);
      }
      if (ch === '\r' && text[i + 1] === '\n') {
        i += 2;
      } else {
        i += 1;
      }
      segmentStart = i;
      continue;
    }

    const breakEnd = findSentenceBreakEnd(text, i, urlSpans);
    if (breakEnd !== null) {
      const trimmed = trimSpanOffsets(text, segmentStart, breakEnd);
      if (trimmed !== null) {
        rawSpans.push(trimmed);
      }
      i = breakEnd;
      segmentStart = i;
      continue;
    }

    i += 1;
  }

  const trailing = trimSpanOffsets(text, segmentStart, text.length);
  if (trailing !== null) {
    rawSpans.push(trailing);
  }

  const labelPrefix = source.kind === 'reply' ? 'A' : 'R';
  const idPrefix = source.kind === 'reply' ? 'a' : 'r';

  const SHARED_GROUP_TOPIC_PATTERNS: readonly RegExp[] = [
    /\b(?:photos?|images?|pictures?|photography|shots?)\b/i,
    /\bcopy\b/i,
    /\bhosting\b/i,
  ];

  const FOLLOW_UP_OWNERSHIP_QUESTION_PATTERN =
    /\b(?:(?:can|could|will|would|should)\s+you\s+(?:handle|provide|supply|source|find|shoot|write|manage|arrange|take\s+care\s+of|sort\s+out|cover)|what\s+about)\b/i;

  let groupNum = 0;
  const clauses: Clause[] = rawSpans.map((span, index) => {
    const clauseText = text.slice(span.start, span.end);
    let joinsPreviousGroup = false;
    if (index > 0) {
      const prevSpan = rawSpans[index - 1]!;
      const between = text.slice(prevSpan.end, span.start);
      const prevText = text.slice(prevSpan.start, prevSpan.end);
      if (
        !/[\r\n]/.test(between) &&
        !prevText.trimEnd().endsWith('?') &&
        clauseText.trimEnd().endsWith('?') &&
        FOLLOW_UP_OWNERSHIP_QUESTION_PATTERN.test(clauseText) &&
        SHARED_GROUP_TOPIC_PATTERNS.some(
          (pattern) => pattern.test(prevText) && pattern.test(clauseText),
        )
      ) {
        joinsPreviousGroup = true;
      }
    }
    if (!joinsPreviousGroup) {
      groupNum += 1;
    }

    return {
      sourceId: source.sourceId,
      sourceRevision: source.sourceRevision,
      clauseId: `${source.sourceId}:cl-${idPrefix}${index + 1}-rev${source.sourceRevision}`,
      displayLabel: `${labelPrefix}${groupNum}`,
      start: span.start,
      end: span.end,
      text: clauseText,
    };
  });

  return { source, clauses };
}

function normalizeChar(rawChar: string): string {
  switch (rawChar) {
    case '\u2018':
    case '\u2019':
      return "'";
    case '\u201C':
    case '\u201D':
      return '"';
    case '\u2013':
    case '\u2014':
      return '-';
    default:
      return rawChar.toLowerCase();
  }
}

/**
 * Produces a normalized string (lowercased, curly quotes/dashes normalized,
 * whitespace runs collapsed and trimmed) with exact UTF-16 offset maps back
 * into the original string so:
 *   text.slice(toOriginalStart[i], toOriginalEnd[j])
 * always yields the exact original substring.
 */
export function normalizeWithOffsetMap(text: string): NormalizedTextMap {
  let normalized = '';
  const toOriginalStart: number[] = [];
  const toOriginalEnd: number[] = [];

  let pendingWsStart: number | null = null;
  let pendingWsEnd: number | null = null;

  let i = 0;
  while (i < text.length) {
    const codePoint = text.codePointAt(i);
    if (codePoint === undefined) {
      break;
    }
    const rawChar = String.fromCodePoint(codePoint);
    const origStart = i;
    const origEnd = i + rawChar.length;

    if (isWhitespaceChar(rawChar)) {
      if (normalized.length > 0) {
        if (pendingWsStart === null) {
          pendingWsStart = origStart;
        }
        pendingWsEnd = origEnd;
      }
      i = origEnd;
      continue;
    }

    if (pendingWsStart !== null && pendingWsEnd !== null) {
      normalized += ' ';
      toOriginalStart.push(pendingWsStart);
      toOriginalEnd.push(pendingWsEnd);
      pendingWsStart = null;
      pendingWsEnd = null;
    }

    const mapped = normalizeChar(rawChar);
    for (let u = 0; u < mapped.length; u += 1) {
      normalized += mapped[u];
      toOriginalStart.push(origStart);
      toOriginalEnd.push(origEnd);
    }

    i = origEnd;
  }

  return { normalized, toOriginalStart, toOriginalEnd };
}

/**
 * Finds all non-overlapping occurrences of `phrase` in `text`.
 * When `normalized: true`, matches case-, smart-quote-, dash-, and
 * whitespace-insensitively while returning exact original UTF-16 ranges and
 * exact original substrings.
 */
export function findAllOccurrences(
  text: string,
  phrase: string,
  options?: { normalized?: boolean; wordBoundary?: boolean },
): TextOccurrence[] {
  if (phrase.length === 0 || text.length === 0) {
    return [];
  }

  const useNormalized = options?.normalized ?? false;
  const useWordBoundary = options?.wordBoundary ?? false;
  const results: TextOccurrence[] = [];

  if (!useNormalized) {
    let searchFrom = 0;
    while (searchFrom <= text.length - phrase.length) {
      const idx = text.indexOf(phrase, searchFrom);
      if (idx === -1) {
        break;
      }
      const end = idx + phrase.length;
      if (!useWordBoundary || passesWordBoundary(text, idx, end)) {
        results.push({
          start: idx,
          end,
          quote: text.slice(idx, end),
        });
        searchFrom = idx + Math.max(1, phrase.length);
      } else {
        searchFrom = idx + 1;
      }
    }
    return results;
  }

  const hayMap = normalizeWithOffsetMap(text);
  const needle = normalizeWithOffsetMap(phrase).normalized;
  if (needle.length === 0 || hayMap.normalized.length < needle.length) {
    return [];
  }

  let searchFrom = 0;
  while (searchFrom <= hayMap.normalized.length - needle.length) {
    const idx = hayMap.normalized.indexOf(needle, searchFrom);
    if (idx === -1) {
      break;
    }
    const origStart = hayMap.toOriginalStart[idx];
    const origEnd = hayMap.toOriginalEnd[idx + needle.length - 1];
    if (origStart === undefined || origEnd === undefined || origStart >= origEnd) {
      searchFrom = idx + 1;
      continue;
    }
    if (!useWordBoundary || passesWordBoundary(text, origStart, origEnd)) {
      results.push({
        start: origStart,
        end: origEnd,
        quote: text.slice(origStart, origEnd),
      });
      searchFrom = idx + Math.max(1, needle.length);
    } else {
      searchFrom = idx + 1;
    }
  }

  return results;
}

/**
 * Finds an occurrence of `phrase` inside a specific Clause and returns an
 * Evidence pointing into parent `source.originalText`.
 * - If `occurrenceIndex` is provided, selects that exact 0-based match or
 *   returns `null` if out of range (never falls back to 0).
 * - If `occurrenceIndex` is omitted, returns a match ONLY when unique
 *   (count === 1), otherwise `null` to prevent silent ambiguity.
 */
export function findOccurrenceInClause(
  source: Source,
  clause: Clause,
  phrase: string,
  occurrenceIndex?: number,
  options?: { normalized?: boolean; wordBoundary?: boolean },
): Evidence | null {
  if (
    clause.sourceId !== source.sourceId ||
    clause.sourceRevision !== source.sourceRevision
  ) {
    return null;
  }

  if (
    !Number.isInteger(clause.start) ||
    !Number.isInteger(clause.end) ||
    clause.start < 0 ||
    clause.end < clause.start ||
    clause.end > source.originalText.length
  ) {
    return null;
  }

  if (source.originalText.slice(clause.start, clause.end) !== clause.text) {
    return null;
  }

  const occurrences = findAllOccurrences(clause.text, phrase, options);
  let chosen: TextOccurrence | undefined;

  if (occurrenceIndex !== undefined) {
    if (
      !Number.isInteger(occurrenceIndex) ||
      occurrenceIndex < 0 ||
      occurrenceIndex >= occurrences.length
    ) {
      return null;
    }
    chosen = occurrences[occurrenceIndex];
  } else {
    if (occurrences.length !== 1) {
      return null;
    }
    chosen = occurrences[0];
  }

  if (chosen === undefined) {
    return null;
  }

  const start = clause.start + chosen.start;
  const end = clause.start + chosen.end;
  const quote = source.originalText.slice(start, end);

  if (quote.length === 0 || quote !== chosen.quote) {
    return null;
  }

  return {
    sourceId: source.sourceId,
    sourceRevision: source.sourceRevision,
    clauseId: clause.clauseId,
    start,
    end,
    quote,
  };
}

/**
 * Creates a verified Evidence from explicit [start, end) UTF-16 offsets
 * constrained to the given Source and Clause bounds.
 */
export function createEvidenceFromRange(
  source: Source,
  clause: Clause,
  start: number,
  end: number,
): Evidence | null {
  if (
    clause.sourceId !== source.sourceId ||
    clause.sourceRevision !== source.sourceRevision
  ) {
    return null;
  }

  if (
    !Number.isInteger(start) ||
    !Number.isInteger(end) ||
    !Number.isInteger(clause.start) ||
    !Number.isInteger(clause.end)
  ) {
    return null;
  }

  if (
    clause.start < 0 ||
    clause.end > source.originalText.length ||
    source.originalText.slice(clause.start, clause.end) !== clause.text ||
    start < clause.start ||
    end > clause.end ||
    start >= end ||
    isLowSurrogateBisect(source.originalText, start) ||
    isLowSurrogateBisect(source.originalText, end)
  ) {
    return null;
  }

  const quote = source.originalText.slice(start, end);
  if (quote.length === 0) {
    return null;
  }

  return {
    sourceId: source.sourceId,
    sourceRevision: source.sourceRevision,
    clauseId: clause.clauseId,
    start,
    end,
    quote,
  };
}

/**
 * Verifies that an Evidence matches the Source ID, revision, UTF-16 bounds,
 * and exact slice verbatim.
 */
export function verifyEvidenceOnSource(
  evidence: Evidence,
  source: Source,
): EvidenceVerificationResult {
  if (evidence.sourceId !== source.sourceId) {
    return { valid: false, reason: 'source_id_mismatch' };
  }

  if (evidence.sourceRevision !== source.sourceRevision) {
    return { valid: false, reason: 'source_revision_mismatch' };
  }

  if (evidence.quote.length === 0) {
    return { valid: false, reason: 'empty_quote' };
  }

  if (
    !Number.isInteger(evidence.start) ||
    !Number.isInteger(evidence.end) ||
    evidence.start < 0 ||
    evidence.end <= evidence.start ||
    evidence.end > source.originalText.length
  ) {
    return { valid: false, reason: 'out_of_bounds' };
  }

  const expectedSlice = source.originalText.slice(evidence.start, evidence.end);
  if (expectedSlice !== evidence.quote) {
    return { valid: false, reason: 'quote_mismatch', expectedSlice };
  }

  return { valid: true, reason: 'ok', expectedSlice };
}

export function countOverlappingOccurrences(text: string, phrase: string): number {
  if (phrase.length === 0 || text.length < phrase.length) {
    return 0;
  }
  let count = 0;
  let searchFrom = 0;
  while (searchFrom <= text.length - phrase.length) {
    const idx = text.indexOf(phrase, searchFrom);
    if (idx === -1) {
      break;
    }
    count += 1;
    searchFrom = idx + 1;
  }
  return count;
}

function resolveClauseIdForRange(
  updatedSource: Source,
  start: number,
  end: number,
  originalEvidence: Evidence,
): string {
  const { clauses } = indexSource(updatedSource);
  const containing = clauses.find(
    (clause) => clause.start <= start && end <= clause.end,
  );
  if (containing !== undefined) {
    return containing.clauseId;
  }
  const overlapping = clauses.find(
    (clause) => clause.start < end && start < clause.end,
  );
  if (overlapping !== undefined) {
    return overlapping.clauseId;
  }
  if (updatedSource.sourceRevision === originalEvidence.sourceRevision) {
    return originalEvidence.clauseId;
  }
  const idPrefix = updatedSource.kind === 'reply' ? 'a' : 'r';
  return (
    clauses[0]?.clauseId ??
    `${updatedSource.sourceId}:cl-${idPrefix}1-rev${updatedSource.sourceRevision}`
  );
}

/**
 * Rechecks an existing Evidence after its Source is edited.
 * - Preserves `originalEvidence` verbatim in every outcome.
 * - Counts overlapping exact occurrences so repeated phrases like "aa" in
 *   "aaa" are detected as ambiguous instead of silently snapping.
 * - Exact same [start, end) slice match -> `'preserved'`.
 * - 0 matches -> `'broken'`.
 * - >= 2 matches -> `'ambiguous'` with NO `candidateEvidence`.
 * - 1 shifted match -> `'broken'` requiring human relink (with
 *   `candidateEvidence` populated strictly for review, never auto-applied).
 * - Resolved `candidateEvidence.clauseId` always belongs to `updatedSource`
 *   when `updatedSource.sourceRevision !== evidence.sourceRevision`.
 */
export function recheckEvidenceAfterSourceEdit(
  evidence: Evidence,
  updatedSource: Source,
): SourceRecheckResult {
  if (
    evidence.sourceId !== updatedSource.sourceId ||
    evidence.quote.length === 0
  ) {
    return {
      status: 'broken',
      originalEvidence: evidence,
      candidateCount: 0,
    };
  }

  const occurrences = findAllOccurrences(
    updatedSource.originalText,
    evidence.quote,
  );
  const overlappingCount = countOverlappingOccurrences(
    updatedSource.originalText,
    evidence.quote,
  );

  const exactRangeMatches =
    Number.isInteger(evidence.start) &&
    Number.isInteger(evidence.end) &&
    evidence.start >= 0 &&
    evidence.end <= updatedSource.originalText.length &&
    evidence.end - evidence.start === evidence.quote.length &&
    updatedSource.originalText.slice(evidence.start, evidence.end) ===
      evidence.quote;

  if (exactRangeMatches) {
    return {
      status: 'preserved',
      originalEvidence: evidence,
      candidateEvidence: {
        sourceId: updatedSource.sourceId,
        sourceRevision: updatedSource.sourceRevision,
        clauseId: resolveClauseIdForRange(
          updatedSource,
          evidence.start,
          evidence.end,
          evidence,
        ),
        start: evidence.start,
        end: evidence.end,
        quote: evidence.quote,
      },
      candidateCount: Math.max(1, overlappingCount),
    };
  }

  if (overlappingCount === 0) {
    return {
      status: 'broken',
      originalEvidence: evidence,
      candidateCount: 0,
    };
  }

  if (overlappingCount >= 2) {
    return {
      status: 'ambiguous',
      originalEvidence: evidence,
      candidateCount: overlappingCount,
    };
  }

  const single = occurrences[0];
  if (single === undefined) {
    return {
      status: 'broken',
      originalEvidence: evidence,
      candidateCount: 0,
    };
  }

  return {
    status: 'broken',
    originalEvidence: evidence,
    candidateEvidence: {
      sourceId: updatedSource.sourceId,
      sourceRevision: updatedSource.sourceRevision,
      clauseId: resolveClauseIdForRange(
        updatedSource,
        single.start,
        single.end,
        evidence,
      ),
      start: single.start,
      end: single.end,
      quote: single.quote,
    },
    candidateCount: 1,
  };
}
