import { describe, expect, it } from 'vitest';
import type { Evidence, Source } from '../contracts';
import {
  createEvidenceFromRange,
  findAllOccurrences,
  findOccurrenceInClause,
  indexSource,
  normalizeWithOffsetMap,
  recheckEvidenceAfterSourceEdit,
  verifyEvidenceOnSource,
} from './sourceIndex';
import {
  ALLOWED_AI_FIELDS,
  ALLOWED_CHECKS,
  canonicalizeFieldName,
  isAllowedAiField,
  isQuestionField,
} from './types';

function makeSource(
  originalText: string,
  kind: 'request' | 'reply' = 'reply',
  sourceRevision = 1,
  sourceId = 'src-test',
): Source {
  return { sourceId, kind, sourceRevision, originalText };
}

function assertClauseInvariant(source: Source): ReturnType<typeof indexSource> {
  const indexed = indexSource(source);
  expect(indexed.source).toBe(source);
  expect(indexed.source.originalText).toBe(source.originalText);
  const seenIds = new Set<string>();
  for (const clause of indexed.clauses) {
    expect(clause.sourceId).toBe(source.sourceId);
    expect(clause.sourceRevision).toBe(source.sourceRevision);
    expect(seenIds.has(clause.clauseId)).toBe(false);
    seenIds.add(clause.clauseId);
    expect(source.originalText.slice(clause.start, clause.end)).toBe(
      clause.text,
    );
    expect(clause.text).toBe(clause.text.trim());
    expect(clause.text.length).toBeGreaterThan(0);
  }
  return indexed;
}

describe('types & field allowlists', () => {
  it('exposes the four allowed checks', () => {
    expect(ALLOWED_CHECKS).toEqual([
      'check_domain',
      'check_ownership',
      'check_conflict',
      'check_scope',
    ]);
  });

  it('includes QuestionField keys and documented aliases like "order history"', () => {
    expect(ALLOWED_AI_FIELDS).toContain('orderScope');
    expect(ALLOWED_AI_FIELDS).toContain('order history');
    expect(ALLOWED_AI_FIELDS).toContain('website');
    expect(ALLOWED_AI_FIELDS).toContain('access');
    expect(ALLOWED_AI_FIELDS).toContain('payments');
    expect(isAllowedAiField('order history')).toBe(true);
    expect(isAllowedAiField('unknownField')).toBe(false);
    expect(isQuestionField('orderScope')).toBe(true);
    expect(isQuestionField('order history')).toBe(false);
    expect(canonicalizeFieldName('order history')).toBe('orderScope');
    expect(canonicalizeFieldName('orderHistory')).toBe('orderScope');
    expect(canonicalizeFieldName('  ORDER   HISTORY ')).toBe('orderScope');
    expect(canonicalizeFieldName('website')).toBe('launchScope');
    expect(canonicalizeFieldName('access')).toBe('accessTiming');
    expect(canonicalizeFieldName('payments')).toBe('featureScope');
    expect(canonicalizeFieldName('launchDate')).toBe('launchDate');
    expect(canonicalizeFieldName('budget_and_revisions')).toBe('budgetAndRevisions');
    expect(canonicalizeFieldName('hosting_and_copy')).toBe('hostingAndCopy');
    // Guard against prototype lookup (e.g. "constructor" must not return Object)
    expect(canonicalizeFieldName('constructor')).toBe('constructor');
    expect(canonicalizeFieldName('toString')).toBe('tostring');
    // isAllowedAiField is strictly case-sensitive
    expect(isAllowedAiField('ORDER HISTORY')).toBe(false);
  });
});

describe('indexSource', () => {
  it('indexes standalone "Please find two banner images." with "two" at [12, 15)', () => {
    const source = makeSource('Please find two banner images.', 'reply');
    const { clauses } = assertClauseInvariant(source);
    expect(clauses).toHaveLength(1);
    const clause = clauses[0]!;
    expect(clause.displayLabel).toBe('A1');
    const ev = findOccurrenceInClause(source, clause, 'two', undefined, {
      wordBoundary: true,
    });
    expect(ev).not.toBeNull();
    expect(ev?.start).toBe(12);
    expect(ev?.end).toBe(15);
    expect(ev?.quote).toBe('two');
    expect(source.originalText.slice(ev!.start, ev!.end)).toBe('two');
  });

  it('indexes full reply into A1, A2, A3 with "two" in A2 at [42, 45)', () => {
    const reply =
      'We’ll send the product shots. Please find two banner images. Customers should sign in to see their orders.';
    const source = makeSource(reply, 'reply', 1, 'src-reply-1');
    const { clauses } = assertClauseInvariant(source);
    expect(clauses.map((c) => c.displayLabel)).toEqual(['A1', 'A2', 'A3']);
    expect(clauses[0]?.text).toBe('We’ll send the product shots.');
    expect(clauses[1]?.text).toBe('Please find two banner images.');
    expect(clauses[2]?.text).toBe(
      'Customers should sign in to see their orders.',
    );

    const ev = findOccurrenceInClause(source, clauses[1]!, 'two', undefined, {
      wordBoundary: true,
    });
    expect(ev).not.toBeNull();
    expect(ev?.start).toBe(42);
    expect(ev?.end).toBe(45);
    expect(ev?.quote).toBe('two');
    expect(reply.slice(42, 45)).toBe('two');
    expect(verifyEvidenceOnSource(ev!, source).valid).toBe(true);
  });

  it('uses R1..Rn labels and revision-scoped unique IDs across revisions and distinct sources', () => {
    const rev1 = indexSource(makeSource('One. Two.', 'request', 1, 'src-req'));
    const rev2 = indexSource(makeSource('One. Two.', 'request', 2, 'src-req'));
    expect(rev1.clauses.map((c) => c.displayLabel)).toEqual(['R1', 'R2']);
    expect(rev2.clauses.map((c) => c.displayLabel)).toEqual(['R1', 'R2']);
    expect(rev1.clauses[0]?.clauseId).toBe('src-req:cl-r1-rev1');
    expect(rev2.clauses[0]?.clauseId).toBe('src-req:cl-r1-rev2');
    expect(rev1.clauses[0]?.clauseId).not.toBe(rev2.clauses[0]?.clauseId);

    // Distinct kind:'reply' rev-1 sources must not collide on clauseId
    const replyA = indexSource(makeSource('First reply.', 'reply', 1, 'src-reply-a'));
    const replyB = indexSource(makeSource('Second reply.', 'reply', 1, 'src-reply-b'));
    expect(replyA.clauses[0]?.displayLabel).toBe('A1');
    expect(replyB.clauses[0]?.displayLabel).toBe('A1');
    expect(replyA.clauses[0]?.clauseId).toBe('src-reply-a:cl-a1-rev1');
    expect(replyB.clauses[0]?.clauseId).toBe('src-reply-b:cl-a1-rev1');
    expect(replyA.clauses[0]?.clauseId).not.toBe(replyB.clauses[0]?.clauseId);
  });

  it('splits sentence-final abbreviations while keeping "No. 5" and lowercase continuations unsplit', () => {
    const cases: Array<{ text: string; expected: string[] }> = [
      {
        text: 'Is login needed? No. We only need five pages.',
        expected: ['Is login needed?', 'No.', 'We only need five pages.'],
      },
      {
        text: 'Call takes 5 min. Send photos.',
        expected: ['Call takes 5 min.', 'Send photos.'],
      },
      {
        text: 'Meet at 5 p.m. Customers sign in.',
        expected: ['Meet at 5 p.m.', 'Customers sign in.'],
      },
      {
        text: 'We accept Visa, etc. We launch next month.',
        expected: ['We accept Visa, etc.', 'We launch next month.'],
      },
      {
        text: 'Based in the U.S. Can you handle images?',
        expected: ['Based in the U.S.', 'Can you handle images?'],
      },
      {
        text: 'See clause No. 5 for details.',
        expected: ['See clause No. 5 for details.'],
      },
      {
        text: 'Call takes 5 min. and then wraps up.',
        expected: ['Call takes 5 min. and then wraps up.'],
      },
    ];
    for (const { text, expected } of cases) {
      const { clauses } = assertClauseInvariant(makeSource(text, 'request'));
      expect(clauses.map((c) => c.text)).toEqual(expected);
    }
  });

  it('does not split on HTML entity semicolons or inline non-whitespace semicolons', () => {
    const text = 'R&amp;D team uses foo;bar specs; deliver Friday.';
    const { clauses } = assertClauseInvariant(makeSource(text, 'request'));
    expect(clauses.map((c) => c.text)).toEqual([
      'R&amp;D team uses foo;bar specs;',
      'deliver Friday.',
    ]);
  });

  it('handles CRLF line breaks, semicolons, blank lines, and trailing spaces', () => {
    const text =
      '  First line; second part.\r\n\r\nThird line!   \r\n  Fourth?\n   ';
    const source = makeSource(text, 'request');
    const { clauses } = assertClauseInvariant(source);
    expect(clauses.map((c) => c.text)).toEqual([
      'First line;',
      'second part.',
      'Third line!',
      'Fourth?',
    ]);
  });

  it('keeps abbreviations, decimals, and URLs intact within their clauses', () => {
    const text =
      'Budget is ₹40,000.50 for approx. 2.5 days, e.g. Dr. Rao’s review vs. Mr. Shah’s (incl. copy, etc.). See https://example.com/ref.html?a=1;b=2 for i.e. layout ideas.';
    const source = makeSource(text, 'request');
    const { clauses } = assertClauseInvariant(source);
    expect(clauses).toHaveLength(2);
    expect(clauses[0]?.text).toBe(
      'Budget is ₹40,000.50 for approx. 2.5 days, e.g. Dr. Rao’s review vs. Mr. Shah’s (incl. copy, etc.).',
    );
    expect(clauses[1]?.text).toBe(
      'See https://example.com/ref.html?a=1;b=2 for i.e. layout ideas.',
    );
  });

  it('keeps qualifying phrases attached to their clauses', () => {
    const text =
      'Add payments only if approved by Friday. Unless we change scope, maybe add chat later at launch.';
    const source = makeSource(text, 'request');
    const { clauses } = assertClauseInvariant(source);
    expect(clauses).toHaveLength(2);
    expect(clauses[0]?.text).toContain('only if approved by Friday');
    expect(clauses[1]?.text).toContain('Unless we change scope, maybe add chat later at launch');
  });

  it('preserves exact UTF-16 offsets with AT03 Unicode symbols, smart quotes, and surrogate-pair emojis', () => {
    const text = '🚀🎉 Launch “v2” budget: ₹40,000; don’t miss Friday!';
    const source = makeSource(text, 'request');
    const { clauses } = assertClauseInvariant(source);
    expect(clauses).toHaveLength(2);

    const budgetEv = findOccurrenceInClause(source, clauses[0]!, '₹40,000');
    expect(budgetEv).not.toBeNull();
    expect(text.slice(budgetEv!.start, budgetEv!.end)).toBe('₹40,000');

    const fridayEv = findOccurrenceInClause(
      source,
      clauses[1]!,
      "don't miss Friday",
      undefined,
      { normalized: true },
    );
    expect(fridayEv).not.toBeNull();
    expect(fridayEv?.quote).toBe('don’t miss Friday');
    expect(text.slice(fridayEv!.start, fridayEv!.end)).toBe('don’t miss Friday');
  });

  it('returns no clauses for whitespace-only input without mutating source', () => {
    const source = makeSource('   \r\n\t  ', 'request');
    const { clauses } = assertClauseInvariant(source);
    expect(clauses).toEqual([]);
  });
});

describe('findAllOccurrences & findOccurrenceInClause (DEV-12)', () => {
  it('finds both occurrences of "two banners" at exact offsets and distinguishes occurrenceIndex 0 vs 1', () => {
    const text =
      'Launch has two banners. Later we may try two banners on mobile.';
    const source = makeSource(text, 'request', 1, 'src-dev12');
    const { clauses } = assertClauseInvariant(source);
    expect(clauses).toHaveLength(2);

    const occs = findAllOccurrences(text, 'two banners');
    expect(occs).toHaveLength(2);
    expect(occs[0]).toEqual({ start: 11, end: 22, quote: 'two banners' });
    expect(occs[1]).toEqual({ start: 41, end: 52, quote: 'two banners' });
    expect(text.slice(occs[0]!.start, occs[0]!.end)).toBe('two banners');
    expect(text.slice(occs[1]!.start, occs[1]!.end)).toBe('two banners');

    // Inside clause 1 and clause 2
    const ev1 = findOccurrenceInClause(source, clauses[0]!, 'two banners');
    const ev2 = findOccurrenceInClause(source, clauses[1]!, 'two banners');
    expect(ev1?.start).toBe(11);
    expect(ev2?.start).toBe(41);

    // Repeated inside the SAME clause
    const sameClauseText = 'Use two banners at launch and two banners on mobile.';
    const sameClauseSource = makeSource(sameClauseText, 'request', 1, 'src-dup');
    const sameClause = indexSource(sameClauseSource).clauses[0]!;

    expect(
      findOccurrenceInClause(sameClauseSource, sameClause, 'two banners'),
    ).toBeNull();
    const pick0 = findOccurrenceInClause(
      sameClauseSource,
      sameClause,
      'two banners',
      0,
    );
    const pick1 = findOccurrenceInClause(
      sameClauseSource,
      sameClause,
      'two banners',
      1,
    );
    const outOfRange = findOccurrenceInClause(
      sameClauseSource,
      sameClause,
      'two banners',
      2,
    );
    expect(pick0?.start).toBe(4);
    expect(pick1?.start).toBe(30);
    expect(outOfRange).toBeNull();
  });

  it('respects wordBoundary so "two" does not match "twofold" or "network"', () => {
    const text = 'A twofold network needs two banners.';
    expect(findAllOccurrences(text, 'two', { wordBoundary: true })).toEqual([
      { start: 24, end: 27, quote: 'two' },
    ]);
    expect(findAllOccurrences(text, 'two')).toHaveLength(3);
  });

  it('supports combined { normalized: true, wordBoundary: true } and rejects mismatched clause metadata', () => {
    const text = 'We’ll need TWOfold focus, not “two” banners.';
    const source = makeSource(text, 'request', 1, 'src-combo');
    const clause = indexSource(source).clauses[0]!;

    const ev = findOccurrenceInClause(source, clause, 'TWO', undefined, {
      normalized: true,
      wordBoundary: true,
    });
    expect(ev).not.toBeNull();
    expect(ev?.quote).toBe('two');
    expect(text.slice(ev!.start, ev!.end)).toBe('two');

    // Mismatched sourceId, sourceRevision, or stale clause.text must return null
    expect(
      findOccurrenceInClause(source, { ...clause, sourceId: 'other' }, 'two'),
    ).toBeNull();
    expect(
      findOccurrenceInClause(source, { ...clause, sourceRevision: 9 }, 'two'),
    ).toBeNull();
    expect(
      findOccurrenceInClause(source, { ...clause, text: 'stale text' }, 'two'),
    ).toBeNull();
  });
});

describe('normalizeWithOffsetMap', () => {
  it('maps case, smart quotes, dashes, and collapsed whitespace back to exact original substrings', () => {
    const original = '  “We’ll   send”  —  two\t\nBANNERS!  ';
    const map = normalizeWithOffsetMap(original);
    expect(map.normalized).toBe('"we\'ll send" - two banners!');
    expect(map.normalized.length).toBe(map.toOriginalStart.length);
    expect(map.normalized.length).toBe(map.toOriginalEnd.length);

    const occs = findAllOccurrences(original, "we'll send", {
      normalized: true,
    });
    expect(occs).toHaveLength(1);
    expect(occs[0]?.quote).toBe('We’ll   send');
    expect(original.slice(occs[0]!.start, occs[0]!.end)).toBe('We’ll   send');

    const bannerOccs = findAllOccurrences(original, 'two banners', {
      normalized: true,
    });
    expect(bannerOccs).toHaveLength(1);
    expect(bannerOccs[0]?.quote).toBe('two\t\nBANNERS');

    // Length-changing lowercase fold: Turkish capital dotted I ('İ', 1 UTF-16 unit -> 'i\u0307', 2 units)
    const dotted = 'Launch İstanbul site.';
    const dottedMap = normalizeWithOffsetMap(dotted);
    expect(dottedMap.normalized.length).toBe(dottedMap.toOriginalStart.length);
    expect(dottedMap.normalized.length).toBe(dottedMap.toOriginalEnd.length);
    const istOccs = findAllOccurrences(dotted, 'İstanbul', { normalized: true });
    expect(istOccs).toHaveLength(1);
    expect(istOccs[0]?.quote).toBe('İstanbul');
    expect(dotted.slice(istOccs[0]!.start, istOccs[0]!.end)).toBe('İstanbul');
  });
});

describe('createEvidenceFromRange & verifyEvidenceOnSource', () => {
  it('validates ranges and rejects invalid inputs', () => {
    const source = makeSource('Hello world. Second part.', 'request', 2, 'src-1');
    const { clauses } = indexSource(source);
    const clause = clauses[0]!;

    const ev = createEvidenceFromRange(source, clause, 6, 11);
    expect(ev).toEqual({
      sourceId: 'src-1',
      sourceRevision: 2,
      clauseId: clause.clauseId,
      start: 6,
      end: 11,
      quote: 'world',
    });
    expect(verifyEvidenceOnSource(ev!, source)).toEqual({
      valid: true,
      reason: 'ok',
      expectedSlice: 'world',
    });

    // Cross-clause range rejected
    expect(createEvidenceFromRange(source, clause, 6, 20)).toBeNull();
    // Empty range rejected
    expect(createEvidenceFromRange(source, clause, 6, 6)).toBeNull();
    // Stale clause.text rejected
    expect(
      createEvidenceFromRange(source, { ...clause, text: 'Different.' }, 6, 11),
    ).toBeNull();

    // Reject start/end bisecting a UTF-16 surrogate pair
    const emojiSource = makeSource('🚀 launch', 'request', 1, 'src-emoji');
    const emojiClause = indexSource(emojiSource).clauses[0]!;
    expect(createEvidenceFromRange(emojiSource, emojiClause, 0, 1)).toBeNull();
    expect(createEvidenceFromRange(emojiSource, emojiClause, 1, 4)).toBeNull();
    expect(createEvidenceFromRange(emojiSource, emojiClause, 0, 2)?.quote).toBe('🚀');

    // Verification failures
    expect(
      verifyEvidenceOnSource({ ...ev!, sourceId: 'other' }, source).reason,
    ).toBe('source_id_mismatch');
    expect(
      verifyEvidenceOnSource({ ...ev!, sourceRevision: 1 }, source).reason,
    ).toBe('source_revision_mismatch');
    expect(
      verifyEvidenceOnSource({ ...ev!, quote: '' }, source).reason,
    ).toBe('empty_quote');
    expect(
      verifyEvidenceOnSource({ ...ev!, end: 999 }, source).reason,
    ).toBe('out_of_bounds');
    expect(
      verifyEvidenceOnSource({ ...ev!, quote: 'WORLD' }, source),
    ).toEqual({
      valid: false,
      reason: 'quote_mismatch',
      expectedSlice: 'world',
    });
  });
});

describe('recheckEvidenceAfterSourceEdit', () => {
  const baseEvidence: Evidence = {
    sourceId: 'src-edit',
    sourceRevision: 1,
    clauseId: 'src-edit:cl-r1-rev1',
    start: 11,
    end: 22,
    quote: 'two banners',
  };

  it('preserves evidence when the exact quote remains at the exact [start, end)', () => {
    const updated = makeSource(
      'Launch has two banners and a footer.',
      'request',
      2,
      'src-edit',
    );
    const result = recheckEvidenceAfterSourceEdit(baseEvidence, updated);
    expect(result.status).toBe('preserved');
    expect(result.originalEvidence).toEqual(baseEvidence);
    expect(result.candidateEvidence?.sourceRevision).toBe(2);
    expect(result.candidateEvidence?.start).toBe(11);
    expect(result.candidateEvidence?.end).toBe(22);
    expect(result.candidateEvidence?.quote).toBe('two banners');
    expect(result.candidateCount).toBe(1);
  });

  it('returns broken with candidateCount 0 when quote is removed', () => {
    const updated = makeSource(
      'Launch has three banners.',
      'request',
      2,
      'src-edit',
    );
    const result = recheckEvidenceAfterSourceEdit(baseEvidence, updated);
    expect(result.status).toBe('broken');
    expect(result.originalEvidence).toEqual(baseEvidence);
    expect(result.candidateEvidence).toBeUndefined();
    expect(result.candidateCount).toBe(0);
  });

  it('returns ambiguous without candidateEvidence when shifted phrase appears multiple times', () => {
    const updated = makeSource(
      'Update: two banners at launch, plus two banners on mobile.',
      'request',
      2,
      'src-edit',
    );
    const result = recheckEvidenceAfterSourceEdit(baseEvidence, updated);
    expect(result.status).toBe('ambiguous');
    expect(result.originalEvidence).toEqual(baseEvidence);
    expect(result.candidateEvidence).toBeUndefined();
    expect(result.candidateCount).toBe(2);
  });

  it('returns broken (requiring human relink) when quote shifted to a new single offset', () => {
    const updated = makeSource(
      'Updated note: launch has two banners.',
      'request',
      2,
      'src-edit',
    );
    const result = recheckEvidenceAfterSourceEdit(baseEvidence, updated);
    expect(result.status).toBe('broken');
    expect(result.originalEvidence).toEqual(baseEvidence);
    expect(result.candidateCount).toBe(1);
    expect(result.candidateEvidence?.start).toBe(25);
    expect(result.candidateEvidence?.end).toBe(36);
    expect(
      updated.originalText.slice(
        result.candidateEvidence!.start,
        result.candidateEvidence!.end,
      ),
    ).toBe('two banners');
  });

  it('returns broken on sourceId mismatch', () => {
    const updated = makeSource(
      'Launch has two banners.',
      'request',
      2,
      'different-src',
    );
    const result = recheckEvidenceAfterSourceEdit(baseEvidence, updated);
    expect(result.status).toBe('broken');
    expect(result.originalEvidence).toEqual(baseEvidence);
    expect(result.candidateCount).toBe(0);
  });

  it('uses an updated rev-2 clauseId (never stale rev-1 clauseId) when preserved quote spans clauses', () => {
    const crossClauseEv: Evidence = {
      sourceId: 'src-edit',
      sourceRevision: 1,
      clauseId: 'src-edit:cl-r1-rev1',
      start: 0,
      end: 14,
      quote: 'Alpha. Beta ok',
    };
    const updated = makeSource('Alpha. Beta ok now.', 'request', 2, 'src-edit');
    const result = recheckEvidenceAfterSourceEdit(crossClauseEv, updated);
    expect(result.status).toBe('preserved');
    expect(result.originalEvidence).toEqual(crossClauseEv);
    expect(result.candidateEvidence?.sourceRevision).toBe(2);
    expect(result.candidateEvidence?.clauseId).toBe('src-edit:cl-r1-rev2');
    expect(result.candidateEvidence?.clauseId).not.toBe(crossClauseEv.clauseId);
  });

  it('detects overlapping duplicate occurrences as ambiguous', () => {
    const ev: Evidence = {
      sourceId: 'src-edit',
      sourceRevision: 1,
      clauseId: 'src-edit:cl-r1-rev1',
      start: 0,
      end: 2,
      quote: 'aa',
    };
    const updated = makeSource('Note: aaa.', 'request', 2, 'src-edit');
    const result = recheckEvidenceAfterSourceEdit(ev, updated);
    expect(result.status).toBe('ambiguous');
    expect(result.candidateCount).toBe(2);
    expect(result.candidateEvidence).toBeUndefined();
  });
});
