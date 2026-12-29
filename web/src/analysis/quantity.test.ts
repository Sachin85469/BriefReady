import { describe, expect, it } from 'vitest';
import {
  QUANTITY_TOKEN_PATTERN_STR,
  extractQuantityTokens,
  hasQuantityDifference,
  parseQuantityNumber,
  type QuantityToken,
} from './quantity';

function assertExactOffsets(
  text: string,
  tokens: readonly QuantityToken[],
): void {
  for (const token of tokens) {
    expect(Number.isInteger(token.start)).toBe(true);
    expect(Number.isInteger(token.end)).toBe(true);
    expect(token.start).toBeGreaterThanOrEqual(0);
    expect(token.end).toBeGreaterThan(token.start);
    expect(token.end).toBeLessThanOrEqual(text.length);
    expect(text.slice(token.start, token.end)).toBe(token.raw);
  }
}

describe('QUANTITY_TOKEN_PATTERN_STR', () => {
  it('embeds safely in consumer regexes without shifting capture groups or requiring the u flag', () => {
    const pagePattern = new RegExp(
      `(?<![a-zA-Z0-9])(${QUANTITY_TOKEN_PATTERN_STR})[\\s-]+pages?\\b`,
      'i',
    );
    const revPattern = new RegExp(
      `\\b(${QUANTITY_TOKEN_PATTERN_STR})[\\s-]+(?:rounds?\\s+of\\s+)?(?:revisions?|changes|edits)(?:\\s+rounds?)?\\b`,
      'i',
    );
    const supplyPattern = new RegExp(
      `\\b(?:we)\\s+(?:will\\s+)?(?:provide|supply)\\s+(?:(${QUANTITY_TOKEN_PATTERN_STR})\\s+)?(product\\s+images?|banners?)\\b`,
      'i',
    );

    expect(pagePattern.exec('7-page website')?.[1]).toBe('7');
    expect(pagePattern.exec('twenty-five pages')?.[1]).toBe('twenty-five');
    expect(pagePattern.exec('one hundred and twenty pages')?.[1]).toBe(
      'one hundred and twenty',
    );
    expect(pagePattern.exec('two thousand five hundred pages')?.[1]).toBe(
      'two thousand five hundred',
    );
    expect(revPattern.exec('2.5 rounds of revisions')?.[1]).toBe('2.5');
    expect(revPattern.exec('zero revisions')?.[1]).toBe('zero');

    const supplyMatch = supplyPattern.exec(
      'We will provide 1,00,000 product images.',
    );
    expect(supplyMatch?.[1]).toBe('1,00,000');
    expect(supplyMatch?.[2]).toBe('product images');

    const noQtySupply = supplyPattern.exec('We will supply banners.');
    expect(noQtySupply?.[1]).toBeUndefined();
    expect(noQtySupply?.[2]).toBe('banners');
  });

  it('does not contain Unicode property escapes or capturing groups', () => {
    expect(QUANTITY_TOKEN_PATTERN_STR).not.toMatch(/\\p\{/);
    const probe = new RegExp(QUANTITY_TOKEN_PATTERN_STR, 'i');
    const match = probe.exec('two thousand five hundred');
    expect(match).not.toBeNull();
    // Index 0 is the full match; no extra capture groups should exist.
    expect(match?.length).toBe(1);
  });
});

describe('extractQuantityTokens', () => {
  it('returns empty array for empty or non-numeric strings', () => {
    expect(extractQuantityTokens('')).toEqual([]);
    expect(extractQuantityTokens('   ')).toEqual([]);
    expect(extractQuantityTokens('no banners')).toEqual([]);
    expect(extractQuantityTokens('several pages and some photos')).toEqual([]);
    expect(extractQuantityTokens('a banner and a website')).toEqual([]);
  });

  it('parses Arabic integers and decimals with exact UTF-16 offsets', () => {
    const cases: Array<[string, Array<{ value: number; raw: string }>]> = [
      ['0 revisions', [{ value: 0, raw: '0' }]],
      ['5', [{ value: 5, raw: '5' }]],
      ['Build 12 pages', [{ value: 12, raw: '12' }]],
      ['7-page website', [{ value: 7, raw: '7' }]],
      ['2.5 hours', [{ value: 2.5, raw: '2.5' }]],
      ['0.5 days', [{ value: 0.5, raw: '0.5' }]],
      ['12.75 points', [{ value: 12.75, raw: '12.75' }]],
      ['Need 2.', [{ value: 2, raw: '2' }]],
    ];

    for (const [text, expected] of cases) {
      const tokens = extractQuantityTokens(text);
      assertExactOffsets(text, tokens);
      expect(tokens.map(({ value, raw }) => ({ value, raw }))).toEqual(expected);
    }
  });

  it('parses international and Indian lakh/crore comma-grouped numbers', () => {
    const cases: Array<[string, number, string]> = [
      ['40,000', 40000, '40,000'],
      ['1,200 photos', 1200, '1,200'],
      ['1,234,567 items', 1234567, '1,234,567'],
      ['1,234.56 total', 1234.56, '1,234.56'],
      ['10,00,000', 1000000, '10,00,000'],
      ['1,50,000', 150000, '1,50,000'],
      ['1,00,000', 100000, '1,00,000'],
      ['2,34,56,789', 23456789, '2,34,56,789'],
      ['1,00,00,000', 10000000, '1,00,00,000'],
      ['10,00,000.50', 1000000.5, '10,00,000.50'],
    ];

    for (const [text, expectedValue, expectedRaw] of cases) {
      const tokens = extractQuantityTokens(text);
      assertExactOffsets(text, tokens);
      expect(tokens).toHaveLength(1);
      expect(tokens[0]?.value).toBe(expectedValue);
      expect(tokens[0]?.raw).toBe(expectedRaw);
    }
  });

  it('does not collapse comma-separated short lists into grouped numbers', () => {
    const text1 = 'Options 1,2,3 are fine.';
    const tokens1 = extractQuantityTokens(text1);
    assertExactOffsets(text1, tokens1);
    expect(tokens1.map((t) => t.value)).toEqual([1, 2, 3]);

    const text2 = 'Values 10,20 only.';
    const tokens2 = extractQuantityTokens(text2);
    assertExactOffsets(text2, tokens2);
    expect(tokens2.map((t) => t.value)).toEqual([10, 20]);
  });

  it('handles currency symbols cleanly without losing the number', () => {
    const text = 'Budgets: ₹10,00,000, $40,000, €500, and £1,200.';
    const tokens = extractQuantityTokens(text);
    assertExactOffsets(text, tokens);
    expect(tokens.map(({ value, raw }) => ({ value, raw }))).toEqual([
      { value: 1000000, raw: '10,00,000' },
      { value: 40000, raw: '40,000' },
      { value: 500, raw: '500' },
      { value: 1200, raw: '1,200' },
    ]);
  });

  it('avoids matching digits embedded in identifiers, units, or dotted version numbers', () => {
    expect(extractQuantityTokens('AT08')).toEqual([]);
    expect(extractQuantityTokens('v2')).toEqual([]);
    expect(extractQuantityTokens('item3')).toEqual([]);
    expect(extractQuantityTokens('foo2bar')).toEqual([]);
    expect(extractQuantityTokens('2px border')).toEqual([]);
    expect(extractQuantityTokens('version 1.2.3 release')).toEqual([]);
    expect(extractQuantityTokens('accountant and someone')).toEqual([]);
  });

  it('parses English number words zero..twenty and thirty..ninety', () => {
    const words: Array<[string, number]> = [
      ['zero', 0],
      ['one', 1],
      ['two', 2],
      ['three', 3],
      ['four', 4],
      ['five', 5],
      ['six', 6],
      ['seven', 7],
      ['eight', 8],
      ['nine', 9],
      ['ten', 10],
      ['eleven', 11],
      ['twelve', 12],
      ['thirteen', 13],
      ['fourteen', 14],
      ['fifteen', 15],
      ['sixteen', 16],
      ['seventeen', 17],
      ['eighteen', 18],
      ['nineteen', 19],
      ['twenty', 20],
      ['thirty', 30],
      ['forty', 40],
      ['fifty', 50],
      ['sixty', 60],
      ['seventy', 70],
      ['eighty', 80],
      ['ninety', 90],
      ['hundred', 100],
      ['thousand', 1000],
    ];

    for (const [word, expected] of words) {
      const tokens = extractQuantityTokens(`Need ${word} items`);
      assertExactOffsets(`Need ${word} items`, tokens);
      expect(tokens).toEqual([
        { value: expected, start: 5, end: 5 + word.length, raw: word },
      ]);
    }
  });

  it('parses hyphen, en-dash, em-dash, and space compound tens', () => {
    const cases: Array<[string, number, string]> = [
      ['twenty-five banners', 25, 'twenty-five'],
      ['twenty\u2013five banners', 25, 'twenty\u2013five'],
      ['twenty\u2014five banners', 25, 'twenty\u2014five'],
      ['twenty five banners', 25, 'twenty five'],
      ['forty-two pages', 42, 'forty-two'],
      ['Ninety-Nine Photos', 99, 'Ninety-Nine'],
    ];

    for (const [text, expectedValue, expectedRaw] of cases) {
      const tokens = extractQuantityTokens(text);
      assertExactOffsets(text, tokens);
      expect(tokens).toEqual([
        { value: expectedValue, start: 0, end: expectedRaw.length, raw: expectedRaw },
      ]);
    }
  });

  it('parses compound hundreds and thousands with and without "and"', () => {
    const cases: Array<[string, number, string]> = [
      ['one hundred', 100, 'one hundred'],
      ['a hundred', 100, 'a hundred'],
      ['one hundred and twenty', 120, 'one hundred and twenty'],
      ['a hundred and twenty', 120, 'a hundred and twenty'],
      ['two hundred and five', 205, 'two hundred and five'],
      ['three hundred and forty-five', 345, 'three hundred and forty-five'],
      ['two thousand', 2000, 'two thousand'],
      ['a thousand', 1000, 'a thousand'],
      ['two thousand five hundred', 2500, 'two thousand five hundred'],
      ['two thousand and five hundred', 2500, 'two thousand and five hundred'],
      ['two thousand and five', 2005, 'two thousand and five'],
      [
        'one thousand two hundred and thirty-four',
        1234,
        'one thousand two hundred and thirty-four',
      ],
      ['ten thousand', 10000, 'ten thousand'],
      ['twenty-five thousand', 25000, 'twenty-five thousand'],
      ['one hundred thousand', 100000, 'one hundred thousand'],
      [
        'one hundred and twenty thousand five hundred and forty-two',
        120542,
        'one hundred and twenty thousand five hundred and forty-two',
      ],
    ];

    for (const [text, expectedValue, expectedRaw] of cases) {
      const wrapped = `Deliver ${text} items.`;
      const tokens = extractQuantityTokens(wrapped);
      assertExactOffsets(wrapped, tokens);
      expect(tokens).toEqual([
        {
          value: expectedValue,
          start: 8,
          end: 8 + expectedRaw.length,
          raw: expectedRaw,
        },
      ]);
    }
  });

  it('does not consume trailing "and" after hundreds or thousands', () => {
    const text1 = 'one hundred and banners';
    const tokens1 = extractQuantityTokens(text1);
    assertExactOffsets(text1, tokens1);
    expect(tokens1).toEqual([
      { value: 100, start: 0, end: 11, raw: 'one hundred' },
    ]);

    const text2 = 'two thousand and photos';
    const tokens2 = extractQuantityTokens(text2);
    assertExactOffsets(text2, tokens2);
    expect(tokens2).toEqual([
      { value: 2000, start: 0, end: 12, raw: 'two thousand' },
    ]);
  });

  it('never greedily sums unrelated adjacent number words', () => {
    const cases: Array<[string, number[], string[]]> = [
      ['two three', [2, 3], ['two', 'three']],
      ['twenty thirty', [20, 30], ['twenty', 'thirty']],
      ['twenty eleven', [20, 11], ['twenty', 'eleven']],
      ['twenty zero', [20, 0], ['twenty', 'zero']],
      ['five hundred two hundred', [500, 200], ['five hundred', 'two hundred']],
      ['two thousand two thousand', [2000, 2000], ['two thousand', 'two thousand']],
      [
        'one hundred and twenty-five hundred',
        [100, 25, 100],
        ['one hundred', 'twenty-five', 'hundred'],
      ],
      ['twenty \u2014 five', [20, 5], ['twenty', 'five']],
    ];

    for (const [text, expectedValues, expectedRaws] of cases) {
      const tokens = extractQuantityTokens(text);
      assertExactOffsets(text, tokens);
      expect(tokens.map((t) => t.value)).toEqual(expectedValues);
      expect(tokens.map((t) => t.raw)).toEqual(expectedRaws);
    }
  });

  it('preserves exact UTF-16 offsets after surrogate-pair emoji', () => {
    const text = '🚀 5 banners and 🎨 twenty\u2013five icons';
    const tokens = extractQuantityTokens(text);
    assertExactOffsets(text, tokens);
    expect(tokens).toEqual([
      { value: 5, start: 3, end: 4, raw: '5' },
      { value: 25, start: 20, end: 31, raw: 'twenty\u2013five' },
    ]);
    expect(text.slice(tokens[0]!.start, tokens[0]!.end)).toBe('5');
    expect(text.slice(tokens[1]!.start, tokens[1]!.end)).toBe('twenty\u2013five');
  });

  it('preserves exact offsets for repeated identical quantities', () => {
    const text = 'Find two banners for home and two banners for pricing.';
    const tokens = extractQuantityTokens(text);
    assertExactOffsets(text, tokens);
    expect(tokens).toEqual([
      { value: 2, start: 5, end: 8, raw: 'two' },
      { value: 2, start: 30, end: 33, raw: 'two' },
    ]);
  });
});

describe('parseQuantityNumber', () => {
  it('always returns the first quantity token in document order (fixes 3-way drift)', () => {
    expect(parseQuantityNumber('two sets of 5 banners')).toBe(2);
    // Regression: replyCompare.ts previously scanned globally for comma-grouped digits first
    expect(parseQuantityNumber('two sets of 1,000 banners')).toBe(2);
    expect(parseQuantityNumber('2.5 hours')).toBe(2.5);
    expect(parseQuantityNumber('₹10,00,000')).toBe(1000000);
    expect(parseQuantityNumber('₹1,00,00,000')).toBe(10000000);
    expect(parseQuantityNumber('₹40,000')).toBe(40000);
    expect(parseQuantityNumber('twenty\u2013five')).toBe(25);
    expect(parseQuantityNumber('twenty\u2014five')).toBe(25);
    expect(parseQuantityNumber('two three')).toBe(2);
    expect(parseQuantityNumber('no banners')).toBeNull();
    expect(parseQuantityNumber('')).toBeNull();
    expect(parseQuantityNumber('Modern website requested')).toBeNull();
    expect(parseQuantityNumber('AT08 v2 item3')).toBeNull();
  });

  it('handles zero cleanly as a valid numeric value', () => {
    expect(parseQuantityNumber('0 revisions')).toBe(0);
    expect(parseQuantityNumber('zero logins')).toBe(0);
  });
});

describe('hasQuantityDifference', () => {
  it('covers the full comparison matrix', () => {
    expect(hasQuantityDifference('no banners', 'modern site')).toBe(false);
    expect(hasQuantityDifference('', '   ')).toBe(false);
    expect(hasQuantityDifference('banner images', '10 banner images')).toBe(true);
    expect(hasQuantityDifference('10 banner images', 'banner images')).toBe(true);
    expect(hasQuantityDifference('0 revisions', 'no revisions')).toBe(true);
    expect(hasQuantityDifference('0 revisions', 'zero revisions')).toBe(false);
    expect(hasQuantityDifference('2 banner images', 'two banners')).toBe(false);
    expect(hasQuantityDifference('2 banner images', '10 banner images')).toBe(true);
    expect(hasQuantityDifference('2.5 hours', '2 hours')).toBe(true);
    expect(hasQuantityDifference('2.5 hours', '2.5 days')).toBe(false);
    expect(hasQuantityDifference('₹10,00,000', '1000000')).toBe(false);
    expect(hasQuantityDifference('₹10,00,000', '₹1,50,000')).toBe(true);
    expect(hasQuantityDifference('two sets of 1,000', '2 sets')).toBe(false);
  });
});
