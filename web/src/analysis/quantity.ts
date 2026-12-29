/**
 * Canonical, zero-drift quantity parser shared across request analysis,
 * material-edit checks, and reply comparison.
 *
 * Design notes & intentional trade-offs:
 * - `QUANTITY_TOKEN_PATTERN_STR` uses only non-capturing groups and standard
 *   ECMAScript regex syntax (no `\p{...}` property escapes) so downstream
 *   consumers can safely embed it in `new RegExp(...)` with or without the
 *   `u` flag and without shifting capture group indices.
 * - `extractQuantityTokens` applies Unicode letter/digit boundaries
 *   (`(?<![\p{L}\p{N}])` / `(?![\p{L}\p{N}])`) so currency symbols (`₹`, `$`,
 *   `€`, `£`) and hyphenated units (`7-page`) match cleanly, while embedded
 *   identifiers (`AT08`, `v2`, `item3`, `foo2bar`, `2px`) do not.
 * - Because hyphens are valid boundaries (needed for `7-page` and
 *   `twenty-five`), callers scanning free-form prose that contains ISO dates
 *   such as `2026-04-01` should strip dates before extracting quantities (as
 *   `replyCompare.ts` does).
 * - Multi-word compounds are parsed strictly by English grammar (e.g.
 *   `"twenty-five"` -> 25, `"one hundred and twenty"` -> 120,
 *   `"two thousand five hundred"` -> 2500) so unrelated adjacent words like
 *   `"two three"`, `"twenty thirty"`, or `"five hundred two hundred"` remain
 *   separate tokens instead of being greedily summed.
 */

const ONE_TO_NINE_STR =
  '(?:nine|eight|seven|six|five|four|three|two|one)';

const ONE_TO_NINETEEN_STR =
  '(?:nineteen|eighteen|seventeen|sixteen|fifteen|fourteen|thirteen|twelve|eleven|ten|nine|eight|seven|six|five|four|three|two|one)';

const SUB_TWENTY_STR =
  '(?:nineteen|eighteen|seventeen|sixteen|fifteen|fourteen|thirteen|twelve|eleven|ten|nine|eight|seven|six|five|four|three|two|one|zero)';

const TENS_STR =
  '(?:ninety|eighty|seventy|sixty|fifty|forty|thirty|twenty)';

// Hyphen, en-dash, em-dash, or whitespace. Disallows spaced dashes such as
// "twenty — five" so clause breaks do not fuse unrelated numbers.
const COMPOUND_SEP_STR = '(?:[\\-\u2013\u2014]|\\s+)';

// 0..99 (e.g. "zero", "five", "nineteen", "twenty", "twenty-five", "twenty five")
const SUB_HUNDRED_STR = `(?:${TENS_STR}(?:${COMPOUND_SEP_STR}${ONE_TO_NINE_STR})?|${SUB_TWENTY_STR})`;

// Prevents a trailing sub-hundred from stealing the multiplier of an immediately
// following "hundred" or "thousand" (e.g. "five hundred two hundred" -> [500, 200]).
const NOT_FOLLOWED_BY_SCALE_STR = `(?!(?:${COMPOUND_SEP_STR})(?:hundred|thousand)\\b)`;
const SUB_HUNDRED_SAFE_STR = `(?:${TENS_STR}(?:${COMPOUND_SEP_STR}${ONE_TO_NINE_STR}${NOT_FOLLOWED_BY_SCALE_STR}|(?!(?:${COMPOUND_SEP_STR})${ONE_TO_NINE_STR}(?:${COMPOUND_SEP_STR})(?:hundred|thousand)\\b)${NOT_FOLLOWED_BY_SCALE_STR})|${SUB_TWENTY_STR}${NOT_FOLLOWED_BY_SCALE_STR})`;

const HUNDRED_MULTIPLIER_STR = `(?:a|${ONE_TO_NINETEEN_STR})`;
const HUNDRED_CORE_STR = `(?:(?:${HUNDRED_MULTIPLIER_STR}\\s+)?hundred)`;
const HUNDRED_STR = `(?:${HUNDRED_CORE_STR}(?:(?:\\s+and\\s+|${COMPOUND_SEP_STR})${SUB_HUNDRED_SAFE_STR})?)`;

const HUNDRED_FOR_THOUSAND_STR = `(?:${HUNDRED_CORE_STR}(?:(?:\\s+and\\s+|${COMPOUND_SEP_STR})${SUB_HUNDRED_STR})?)`;
const THOUSAND_MULTIPLIER_STR = `(?:${HUNDRED_FOR_THOUSAND_STR}|${TENS_STR}(?:${COMPOUND_SEP_STR}${ONE_TO_NINE_STR})?|${ONE_TO_NINETEEN_STR}|a)`;
const THOUSAND_CORE_STR = `(?:(?:${THOUSAND_MULTIPLIER_STR}\\s+)?thousand)`;
const THOUSAND_TAIL_STR = `(?:(?:\\s+and\\s+|${COMPOUND_SEP_STR})(?:${HUNDRED_STR}|${SUB_HUNDRED_SAFE_STR}))`;
const THOUSAND_STR = `(?:${THOUSAND_CORE_STR}${THOUSAND_TAIL_STR}?)`;

// Supports:
// - Indian lakh/crore grouping: 10,00,000 | 1,50,000 | 2,34,56,789
// - International grouping: 40,000 | 1,234,567
// - Plain integers and decimals: 0 | 2.5 | 0.5 | 12.75 | 1,234.56
// Rejects list-like comma fragments such as "1,2,3" or "10,20".
const DIGIT_TOKEN_STR =
  '(?:\\d{1,3}(?:,\\d{2})+,\\d{3}|\\d{1,3}(?:,\\d{3})+|\\d+)(?:\\.\\d+)?';

/**
 * Non-capturing regex source string matching a single canonical quantity token:
 * Arabic digits, decimals, international/Indian comma-grouped numbers, and
 * grammatically valid English cardinal phrases up to the thousands range.
 */
export const QUANTITY_TOKEN_PATTERN_STR = `(?:${DIGIT_TOKEN_STR}|${THOUSAND_STR}|${HUNDRED_STR}|${SUB_HUNDRED_STR})`;

const QUANTITY_TOKEN_REGEX = new RegExp(
  `(?<![\\p{L}\\p{N}])(?<!\\d\\.)(${QUANTITY_TOKEN_PATTERN_STR})(?!\\.\\d)(?![\\p{L}\\p{N}])`,
  'giu',
);

const SUB_TWENTY_WORDS: Readonly<Record<string, number>> = {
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
};

const TENS_WORDS: Readonly<Record<string, number>> = {
  twenty: 20,
  thirty: 30,
  forty: 40,
  fifty: 50,
  sixty: 60,
  seventy: 70,
  eighty: 80,
  ninety: 90,
};

export interface QuantityToken {
  readonly value: number;
  readonly start: number;
  readonly end: number;
  readonly raw: string;
}

function parseDigitToken(raw: string): number | null {
  const parsed = Number(raw.replace(/,/g, ''));
  return Number.isFinite(parsed) ? parsed : null;
}

function parseWordToken(raw: string): number | null {
  const parts = raw
    .toLowerCase()
    .split(/[\s\-\u2013\u2014]+/)
    .filter((token) => token.length > 0 && token !== 'and');
  if (parts.length === 0) {
    return null;
  }

  let total = 0;
  let current = 0;
  let matchedAny = false;

  for (const token of parts) {
    if (token === 'a') {
      // Only reaches here immediately before "hundred" or "thousand".
      current = 1;
      matchedAny = true;
      continue;
    }
    const unit = SUB_TWENTY_WORDS[token];
    if (unit !== undefined) {
      current += unit;
      matchedAny = true;
      continue;
    }
    const tens = TENS_WORDS[token];
    if (tens !== undefined) {
      current += tens;
      matchedAny = true;
      continue;
    }
    if (token === 'hundred') {
      current = (current === 0 ? 1 : current) * 100;
      matchedAny = true;
      continue;
    }
    if (token === 'thousand') {
      total += (current === 0 ? 1 : current) * 1000;
      current = 0;
      matchedAny = true;
      continue;
    }
    return null;
  }

  return matchedAny ? total + current : null;
}

function parseMatchedToken(raw: string): number | null {
  const firstCode = raw.charCodeAt(0);
  if (firstCode >= 48 && firstCode <= 57) {
    return parseDigitToken(raw);
  }
  return parseWordToken(raw);
}

/**
 * Extracts all standalone quantity tokens in document order with exact UTF-16
 * `[start, end)` offsets satisfying `text.slice(token.start, token.end) === token.raw`.
 */
export function extractQuantityTokens(text: string): readonly QuantityToken[] {
  if (text.length === 0) {
    return [];
  }

  const tokens: QuantityToken[] = [];
  QUANTITY_TOKEN_REGEX.lastIndex = 0;

  let match: RegExpExecArray | null;
  while ((match = QUANTITY_TOKEN_REGEX.exec(text)) !== null) {
    const raw = match[1];
    if (raw === undefined) {
      continue;
    }
    const value = parseMatchedToken(raw);
    if (value === null) {
      continue;
    }
    const start = match.index;
    const end = start + raw.length;
    tokens.push({ value, start, end, raw });
  }

  return tokens;
}

/**
 * Returns the numeric value of the first quantity token in document order, or
 * `null` when no quantity is present.
 */
export function parseQuantityNumber(text: string): number | null {
  const tokens = extractQuantityTokens(text);
  return tokens[0]?.value ?? null;
}

/**
 * Returns `true` when the first-occurrence quantity differs between `a` and `b`,
 * including transitions between `null` (unspecified) and an explicit number.
 */
export function hasQuantityDifference(a: string, b: string): boolean {
  return parseQuantityNumber(a) !== parseQuantityNumber(b);
}
