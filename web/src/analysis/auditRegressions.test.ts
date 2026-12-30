import { describe, expect, it } from 'vitest';
import {
  type Clause,
  type Finding,
  type Project,
  type Snapshot,
  type Source,
} from '../contracts';
import {
  NEGATION_TRIGGER_PATTERN,
  analyzeRequest,
  buildExclusionItems,
} from './extractors';
import { compareReply } from './replyCompare';
import { requestPhrases } from './requestPhrases';
import { indexSource } from './sourceIndex';

function makeSource(
  sourceId: string,
  kind: Source['kind'],
  sourceRevision: number,
  originalText: string,
): Source {
  return { sourceId, kind, sourceRevision, originalText };
}

function makeBaseProject(overrides: Partial<Project> = {}): Project {
  const reqSource = makeSource(
    'req-audit',
    'request',
    1,
    'Need a website. No login for launch.',
  );
  const webClause: Clause = {
    sourceId: 'req-audit',
    sourceRevision: 1,
    clauseId: 'req-audit:cl-r1-rev1',
    displayLabel: 'R1',
    start: 0,
    end: 15,
    text: 'Need a website.',
  };
  const exclClause: Clause = {
    sourceId: 'req-audit',
    sourceRevision: 1,
    clauseId: 'req-audit:cl-r2-rev1',
    displayLabel: 'R2',
    start: 16,
    end: 36,
    text: 'No login for launch.',
  };
  const fWebsite: Finding = {
    findingId: 'F-web-1',
    findingRevision: 1,
    field: 'website',
    subject: 'Website build',
    kind: 'deliverable',
    value: 'website',
    unit: null,
    owner: 'freelancer',
    release: 'launch',
    condition: null,
    evidenceStatus: 'Confirmed',
    evidence: [
      {
        sourceId: 'req-audit',
        sourceRevision: 1,
        clauseId: webClause.clauseId,
        start: 7,
        end: 14,
        quote: 'website',
      },
    ],
    priorSupportedValue: null,
  };
  const fExcl: Finding = {
    findingId: 'F-excl-1',
    findingRevision: 1,
    field: 'accessTiming',
    subject: 'Login / user accounts',
    kind: 'exclusion',
    value: 'No login for launch',
    unit: null,
    owner: 'unknown',
    release: 'launch',
    condition: null,
    evidenceStatus: 'Confirmed',
    evidence: [
      {
        sourceId: 'req-audit',
        sourceRevision: 1,
        clauseId: exclClause.clauseId,
        start: 16,
        end: 36,
        quote: 'No login for launch.',
      },
    ],
    priorSupportedValue: null,
  };
  return {
    projectId: 'proj-audit',
    draftRevision: 1,
    activeRequest: reqSource,
    clauses: [webClause, exclClause],
    reply: null,
    findings: [fWebsite, fExcl],
    openDecisions: [],
    decisions: {},
    questions: [],
    lastCopy: null,
    sentCopy: null,
    ...overrides,
  };
}

function makeSnapshot(): Snapshot {
  return {
    snapshotId: 'snap-audit',
    projectId: 'proj-audit',
    draftRevision: 1,
    sourceRevisions: { 'req-audit': 1 },
    exactClientText: 'Need a website. No login for launch.',
    reviewedFieldValues: {
      website: 'Website build',
      accessTiming: 'No login for launch',
    },
    decisions: [],
    copyMethod: 'manual_confirmed',
    createdAtIso: '2026-12-30T10:00:00.000Z',
  };
}

function analyze(text: string) {
  const source = makeSource('req-test', 'request', 1, text);
  const result = analyzeRequest(source);
  for (const f of result.findings) {
    if (f.evidenceStatus === 'Missing') {
      expect(f.evidence).toEqual([]);
    } else {
      for (const ev of f.evidence) {
        expect(text.slice(ev.start, ev.end)).toBe(ev.quote);
      }
    }
  }
  return result;
}

describe('Wave 2 Audit Regressions', () => {
  describe('1. Affirmative is/are clauses do not trigger negation', () => {
    it.each([
      'Login is required for checkout.',
      'Booking is needed for login.',
      'Accounts are included in scope.',
    ])('does not match NEGATION_TRIGGER_PATTERN or emit exclusions for %s', (text) => {
      expect(NEGATION_TRIGGER_PATTERN.test(text)).toBe(false);
      expect(buildExclusionItems(text)).toEqual([]);
      const res = analyze(text);
      expect(res.findings.filter((f) => f.kind === 'exclusion')).toEqual([]);
    });

    it('still matches passive negated forms', () => {
      expect(NEGATION_TRIGGER_PATTERN.test('Dark mode is not needed.')).toBe(true);
      expect(NEGATION_TRIGGER_PATTERN.test("Chat isn't required.")).toBe(true);
      expect(NEGATION_TRIGGER_PATTERN.test("Filters aren't included.")).toBe(true);
      expect(NEGATION_TRIGGER_PATTERN.test('Blog are not in scope.')).toBe(true);
    });
  });

  describe('2. Purpose extraction guards and stop patterns', () => {
    it.each([
      'What is the goal?',
      'Is the purpose clear?',
      "We don't know the goal yet.",
      'Our purpose is unknown.',
      'The objective is TBD.',
      'The goal is not clear yet.',
      'Hosting for our server.',
      'We need setup for online payments.',
      'Ready for our invoice.',
      'Planning for launch.',
    ])('does not extract Confirmed purpose for %s', (text) => {
      const res = analyze(text);
      expect(
        res.findings.filter((f) => f.field === 'purpose' && f.evidenceStatus === 'Confirmed'),
      ).toEqual([]);
    });

    it('stops before ", with" and ignores abbreviation/decimal periods', () => {
      const r1 = analyze('The site is for local bakeries, with online booking.');
      const p1 = r1.findings.find((f) => f.field === 'purpose' && f.evidenceStatus === 'Confirmed');
      expect(p1?.value).toBe('for local bakeries');

      const r2 = analyze('The goal is to serve e.g. 2.5k users daily.');
      const p2 = r2.findings.find((f) => f.field === 'purpose' && f.evidenceStatus === 'Confirmed');
      expect(p2?.value).toBe('The goal is to serve e.g. 2.5k users daily');

      const r3 = analyze('The purpose is clear, i.e. fast booking for parents.');
      const p3 = r3.findings.find((f) => f.field === 'purpose' && f.evidenceStatus === 'Confirmed');
      expect(p3?.value).toBe('The purpose is clear, i.e. fast booking for parents');
    });
  });

  describe('3. Bare budget amount years, modifiers, and ranges', () => {
    it.each([
      'Budget 2025 is ready.',
      '2025 budget approval pending.',
      'Budget 2030 plan.',
      'We will spend 2 hours reviewing.',
      'We will spend 5 days testing.',
      '10 budget friendly templates.',
      '10 budget-friendly templates.',
      '3 budget options.',
    ])('does not emit Confirmed budget for %s', (text) => {
      const res = analyze(text);
      expect(
        res.findings.filter((f) => f.field === 'budget' && f.evidenceStatus === 'Confirmed'),
      ).toEqual([]);
    });

    it('captures full hyphenated and en-dash budget ranges', () => {
      const r1 = analyze('Budget is 20-30k.');
      expect(r1.findings.find((f) => f.field === 'budget')?.value).toBe('20-30k');

      const r2 = analyze('Budget 20,000-30,000.');
      expect(r2.findings.find((f) => f.field === 'budget')?.value).toBe('20,000-30,000');

      const r3 = analyze('Budget 20,000\u201330,000.');
      expect(r3.findings.find((f) => f.field === 'budget')?.value).toBe('20,000\u201330,000');
    });
  });

  describe('4. Website noun store/shop context and matchAll', () => {
    it.each([
      'We run a pet store.',
      'Please store invoices.',
      'We already have a retail store.',
      'Do not store files on the server.',
    ])('does not emit Website build for %s', (text) => {
      const res = analyze(text);
      expect(res.findings.filter((f) => f.field === 'website')).toEqual([]);
    });

    it('still matches "website" in "Coffee shop website" and app store badge sentences', () => {
      const r1 = analyze('Coffee shop website');
      expect(r1.findings.find((f) => f.field === 'website')?.value).toBe('website');

      const r2 = analyze('We need an app store badge and a website.');
      expect(r2.findings.find((f) => f.field === 'website')?.value).toBe('website');
    });

    it('keeps "store locator" and "App Store link" as featureScope findings', () => {
      const r1 = analyze('Please add a store locator.');
      expect(r1.findings.some((f) => f.field === 'featureScope' && /store locator/i.test(f.subject))).toBe(true);

      const r2 = analyze('We need a website with an App Store link.');
      expect(r2.findings.some((f) => f.field === 'featureScope' && /app store link/i.test(f.subject))).toBe(true);
    });
  });

  describe('5. Passive negation prefixes and non-feature subjects', () => {
    it('strips discourse/phase prefixes from passive negations', () => {
      expect(buildExclusionItems('For phase 1 dark mode is not needed.').map((i) => i.subject)).toEqual(['Dark mode']);
      expect(buildExclusionItems('At launch blog is not included.').map((i) => i.subject)).toEqual(['Blog']);
      expect(buildExclusionItems('Please note chat is not required.').map((i) => i.subject)).toEqual(['Chat']);
      expect(buildExclusionItems('Also search is not in scope.').map((i) => i.subject)).toEqual(['Search']);
      expect(buildExclusionItems('And dark mode is not needed.').map((i) => i.subject)).toEqual(['Dark mode']);
    });

    it.each([
      'Our meeting is not needed.',
      'My call is not required.',
      'Approval is not needed.',
      'Deposit is not required.',
      "Your team isn't included.",
      'Invoice is not in scope.',
    ])('rejects possessive/non-feature subject in %s', (text) => {
      expect(buildExclusionItems(text)).toEqual([]);
    });
  });

  describe('6. Reply Section 6 conditional non-existing exclusion', () => {
    it('preserves condition, sets Unclear, and emits OpenDecision for conditional non-existing exclusion', () => {
      const reply = makeSource(
        'rep-6',
        'reply',
        2,
        'Skip dark mode only if the budget stays tight.',
      );
      const res = compareReply({
        sentSnapshot: makeSnapshot(),
        currentProject: makeBaseProject(),
        reply,
      });
      const excl = res.findings.find(
        (f) => f.kind === 'exclusion' && /dark mode/i.test(f.subject),
      );
      expect(excl).toBeDefined();
      expect(excl?.condition).toBe('only if the budget stays tight');
      expect(excl?.evidenceStatus).toBe('Unclear');
      expect(
        res.openDecisions.some((d) => d.affectedFindingIds.includes(excl!.findingId)),
      ).toBe(true);
    });
  });

  describe('7. Request phrase filler, leadingWith guard, style words, tentative fallback', () => {
    it('does not extract "your help" from "With your help, we will launch soon."', () => {
      expect(requestPhrases('With your help, we will launch soon.', false)).toEqual([]);
    });

    it('filters conversational verbs from requestPhrases filler', () => {
      for (const verb of ['call', 'talk', 'check', 'reply', 'email', 'meet', 'schedule', 'review', 'share', 'postpone']) {
        expect(requestPhrases(`Please ${verb}.`, false)).toEqual([]);
      }
      expect(requestPhrases('Please add an email newsletter.', false).map((p) => p.text)).toEqual([
        'email newsletter',
      ]);
    });

    it('filters bare style words in replyCompare', () => {
      const reply = makeSource('rep-style', 'reply', 2, 'Please make it modern.');
      const res = compareReply({
        sentSnapshot: makeSnapshot(),
        currentProject: makeBaseProject(),
        reply,
      });
      expect(
        res.findings.filter((f) => f.field === 'featureScope' && /^modern$/i.test(f.subject)),
      ).toEqual([]);
    });

    it.each([
      'Maybe have a quick call.',
      'Perhaps have a meeting.',
      'Possibly have a delay.',
      'Might have a question.',
      'Could we have a chat tomorrow?',
      'Maybe have an issue.',
      'Maybe have a problem.',
      'Maybe have an update.',
      'Maybe have a quote.',
      'Maybe have an invoice.',
      'Maybe have time.',
    ])('rejects non-feature tentative fallback in %s', (text) => {
      const reply = makeSource('rep-tent-reject', 'reply', 2, text);
      const res = compareReply({
        sentSnapshot: makeSnapshot(),
        currentProject: makeBaseProject(),
        reply,
      });
      expect(res.findings.filter((f) => f.field === 'featureScope')).toEqual([]);
    });
  });

  describe('8. Reply Section 6 ignore patterns and compound clauses', () => {
    it('keeps "pricing page" instead of dropping on bare page', () => {
      const reply = makeSource('rep-page', 'reply', 2, 'Please add a pricing page.');
      const res = compareReply({
        sentSnapshot: makeSnapshot(),
        currentProject: makeBaseProject(),
        reply,
      });
      expect(res.findings.some((f) => f.field === 'featureScope' && /pricing page/i.test(f.subject))).toBe(true);
    });

    it('keeps "feature that may notify users" instead of dropping on bare "may"', () => {
      const reply = makeSource(
        'rep-may',
        'reply',
        2,
        'Add a feature that may notify users.',
      );
      const res = compareReply({
        sentSnapshot: makeSnapshot(),
        currentProject: makeBaseProject(),
        reply,
      });
      expect(
        res.findings.some(
          (f) => f.field === 'featureScope' && /notify users/i.test(f.subject),
        ),
      ).toBe(true);
    });

    it('does not drop unrelated features in compound clauses containing access terms', () => {
      const reply = makeSource(
        'rep-compound',
        'reply',
        2,
        'Login is for launch and please add a blog.',
      );
      const res = compareReply({
        sentSnapshot: makeSnapshot(),
        currentProject: makeBaseProject(),
        reply,
      });
      expect(res.findings.some((f) => f.field === 'accessTiming')).toBe(true);
      expect(
        res.findings.some((f) => f.field === 'featureScope' && /blog/i.test(f.subject)),
      ).toBe(true);
    });
  });

  describe('9. sourceIndex displayLabel grouping', () => {
    it('groups ownership follow-up questions on photos/images under the same label', () => {
      const WALKTHROUGH_REQUEST =
        'We need a modern site quickly. Maybe add payments later. We have some photos. Can you handle images? No login for launch.';
      const { clauses } = indexSource(
        makeSource('src-wt', 'request', 1, WALKTHROUGH_REQUEST),
      );
      expect(clauses.map((c) => c.displayLabel)).toEqual([
        'R1',
        'R2',
        'R3',
        'R3',
        'R4',
      ]);
    });

    it('does not group non-ownership questions or ambiguous text/content/banner topics', () => {
      const r1 = indexSource(
        makeSource('src-q1', 'request', 1, 'We have some photos. Are those photos sharp?'),
      );
      expect(r1.clauses.map((c) => c.displayLabel)).toEqual(['R1', 'R2']);

      const r2 = indexSource(
        makeSource('src-q2', 'request', 1, 'We have text. Can you handle text?'),
      );
      expect(r2.clauses.map((c) => c.displayLabel)).toEqual(['R1', 'R2']);

      const r3 = indexSource(
        makeSource('src-q3', 'request', 1, 'We have content. What about content?'),
      );
      expect(r3.clauses.map((c) => c.displayLabel)).toEqual(['R1', 'R2']);

      const r4 = indexSource(
        makeSource('src-q4', 'request', 1, 'We have a banner. Can you handle banners?'),
      );
      expect(r4.clauses.map((c) => c.displayLabel)).toEqual(['R1', 'R2']);
    });
  });

  describe('Positive preservation checks', () => {
    it('still extracts store website, booking, contact form, and budget 20000', () => {
      const res = analyze('We need a store with booking and a contact form. Budget 20000.');
      expect(res.findings.some((f) => f.field === 'website' && f.value === 'store')).toBe(true);
      expect(res.findings.some((f) => f.field === 'featureScope' && /booking/i.test(f.subject))).toBe(true);
      expect(res.findings.some((f) => f.field === 'featureScope' && /contact form/i.test(f.subject))).toBe(true);
      expect(
        res.findings.some(
          (f) => f.field === 'budget' && f.value === '20000' && f.evidenceStatus === 'Confirmed',
        ),
      ).toBe(true);
    });

    it('still extracts "Maybe add a blog later." in reply comparison', () => {
      const reply = makeSource('rep-blog-later', 'reply', 2, 'Maybe add a blog later.');
      const res = compareReply({
        sentSnapshot: makeSnapshot(),
        currentProject: makeBaseProject(),
        reply,
      });
      const blog = res.findings.find(
        (f) => f.field === 'featureScope' && /blog/i.test(f.subject),
      );
      expect(blog).toBeDefined();
      expect(blog?.release).toBe('later');
      expect(blog?.evidenceStatus).toBe('Unclear');
    });
  });
});
