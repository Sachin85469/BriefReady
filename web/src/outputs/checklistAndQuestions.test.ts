import { describe, expect, it } from 'vitest';
import { analyzeRequest } from '../analysis/extractors';
import {
  SAMPLE_CLAUSES,
  SAMPLE_SOURCE,
  UI1_SAMPLE_FINDINGS,
  createInitialSampleDecisions,
  type Evidence,
  type Finding,
  type Project,
  type Question,
  type ReviewDecision,
} from '../contracts';
import {
  formatAllChecked,
  formatBrief,
  formatChecklist,
  formatChecklistChecked,
  formatQuestions,
  formatQuestionsChecked,
  outputsAdapter,
} from './index';

function deepFreeze<T>(value: T): T {
  if (value === null || typeof value !== 'object') {
    return value;
  }
  if (Object.isFrozen(value)) {
    return value;
  }
  Object.freeze(value);
  for (const key of Object.keys(value as Record<string, unknown>)) {
    const child = (value as Record<string, unknown>)[key];
    if (child !== null && typeof child === 'object') {
      deepFreeze(child);
    }
  }
  return value;
}

const SAMPLE_EVIDENCE: Evidence = {
  sourceId: 'src-reply-sample',
  sourceRevision: 1,
  clauseId: 'cl-a2-1',
  start: 30,
  end: 60,
  quote: 'Please find two banner images.',
};

function makeProject(overrides: Partial<Project> = {}): Project {
  return {
    projectId: 'proj-m2-01',
    draftRevision: 1,
    activeRequest: SAMPLE_SOURCE,
    clauses: SAMPLE_CLAUSES,
    reply: null,
    findings: UI1_SAMPLE_FINDINGS,
    openDecisions: [],
    decisions: createInitialSampleDecisions(),
    questions: [],
    lastCopy: null,
    sentCopy: null,
    ...overrides,
  };
}

function makeDecision(
  findingId: string,
  reviewedRevision = 1,
  overrides: Partial<ReviewDecision> = {}
): ReviewDecision {
  return {
    findingId,
    reviewedRevision,
    acceptState: 'Accepted',
    agreementState: 'Unverified',
    conflictEvidence: [],
    dependencyIds: [],
    ...overrides,
  };
}

function makeDeliverable(
  findingId: string,
  subject: string,
  overrides: Partial<Finding> = {}
): Finding {
  return {
    findingId,
    findingRevision: 1,
    field: 'images',
    subject,
    kind: 'deliverable',
    value: `${subject} requested`,
    unit: null,
    owner: 'freelancer',
    release: 'launch',
    condition: null,
    evidenceStatus: 'Confirmed',
    evidence: [SAMPLE_EVIDENCE],
    priorSupportedValue: null,
    ...overrides,
  };
}

function makeQuestion(
  questionId: string,
  wording: string,
  overrides: Partial<Question> = {}
): Question {
  return {
    questionId,
    affectedDecisionIds: ['od-1'],
    release: 'launch',
    priorityGroup: 'scope',
    wording,
    selected: true,
    reviewedRevision: 1,
    ...overrides,
  };
}

describe('checklistFormatter (M1–M2 isolated checks)', () => {
  it('returns only Website build when F01 accepted, F03 excluded, F04 missing; returns empty string when F01 returns to Pending', () => {
    const acceptedProject = deepFreeze(
      makeProject({
        decisions: {
          ...createInitialSampleDecisions(),
          F01: makeDecision('F01', 1),
        },
      })
    );

    const brief = formatBrief(acceptedProject);
    const checklist = formatChecklist(acceptedProject);

    expect(brief).toContain('Website build');
    expect(brief).toContain('Excluded from launch:\n- Launch login: No login for launch');
    expect(brief).toContain('Open items to confirm:\n- Project budget: Not provided (to be confirmed)');
    expect(brief).not.toContain('$');
    expect(brief).not.toContain('₹');

    expect(checklist).toBe(
      ['Accepted Deliverables Checklist', '- [x] Website build (Client agreement: unverified)'].join(
        '\n'
      )
    );
    expect(checklist).not.toContain('F01');
    expect(checklist).not.toContain('Launch login');
    expect(checklist).not.toContain('Project budget');

    const pendingProject = deepFreeze(
      makeProject({
        decisions: {
          ...createInitialSampleDecisions(),
          F01: makeDecision('F01', 1, { acceptState: 'Pending' }),
        },
      })
    );
    expect(formatChecklist(pendingProject)).toBe('');
  });

  it('excludes client assets, facts, exclusions, Missing, Unclear, conditional (DEV-03), stale, reopened, conflicted, cyclic, duplicate, and unresolved-dependency items', () => {
    const fBase = makeDeliverable('F-base', 'Base accepted deliverable');
    const fClientAsset = makeDeliverable('F-asset', 'Client product shots', {
      kind: 'asset',
      owner: 'client',
    });
    const fFact = makeDeliverable('F-fact', 'Existing store fact', { kind: 'fact' });
    const fExclusion = makeDeliverable('F-excl', 'Launch login exclusion', {
      kind: 'exclusion',
      owner: 'unknown',
    });
    const fMissing = makeDeliverable('F-miss', 'Missing logo', {
      evidenceStatus: 'Missing',
      evidence: [],
    });
    const fUnclear = makeDeliverable('F-unclear', 'Unclear banner count', {
      evidenceStatus: 'Unclear',
    });
    const fConditional = makeDeliverable('F-cond', 'Conditional payments', {
      condition: 'Only if finance approves',
    });
    const fStale = makeDeliverable('F-stale', 'Stale revision item', {
      findingRevision: 2,
    });
    const fReopened = makeDeliverable('F-reopen', 'Reopened banners', {
      priorSupportedValue: '2 banner images requested',
    });
    const fConflict = makeDeliverable('F-conflict', 'Conflicted item');
    const fDepMissing = makeDeliverable('F-dep-miss', 'Depends on missing id');
    const fDepPending = makeDeliverable('F-dep-pend', 'Depends on pending item');
    const fDepUnacceptedTarget = makeDeliverable('F-target-pend', 'Unaccepted target');
    const fDepStale = makeDeliverable('F-dep-stale', 'Depends on stale item');
    const fDepReopened = makeDeliverable('F-dep-reopen', 'Depends on reopened item');
    const fDepResolved = makeDeliverable('F-dep-ok', 'Depends on resolved base');
    const fCycleA = makeDeliverable('F-cyc-a', 'Cycle A');
    const fCycleB = makeDeliverable('F-cyc-b', 'Cycle B');
    const fDup1 = makeDeliverable('F-dup', 'Duplicate deliverable one');
    const fDup2 = makeDeliverable('F-dup', 'Duplicate deliverable two', {
      priorSupportedValue: 'old value',
    });
    const fDepDup = makeDeliverable('F-dep-dup', 'Depends on duplicate');
    const fNoEvidence = makeDeliverable('F-no-ev', 'No evidence deliverable', {
      evidence: [],
    });

    const project = deepFreeze(
      makeProject({
        findings: [
          fBase,
          fClientAsset,
          fFact,
          fExclusion,
          fMissing,
          fUnclear,
          fConditional,
          fStale,
          fReopened,
          fConflict,
          fDepMissing,
          fDepPending,
          fDepUnacceptedTarget,
          fDepStale,
          fDepReopened,
          fDepResolved,
          fCycleA,
          fCycleB,
          fDup1,
          fDup2,
          fDepDup,
          fNoEvidence,
        ],
        decisions: {
          'F-base': makeDecision('F-base', 1),
          'F-asset': makeDecision('F-asset', 1),
          'F-fact': makeDecision('F-fact', 1),
          'F-excl': makeDecision('F-excl', 1),
          'F-miss': makeDecision('F-miss', 1),
          'F-unclear': makeDecision('F-unclear', 1),
          'F-cond': makeDecision('F-cond', 1),
          'F-stale': makeDecision('F-stale', 1),
          'F-reopen': makeDecision('F-reopen', 1),
          'F-conflict': makeDecision('F-conflict', 1, {
            conflictEvidence: [SAMPLE_EVIDENCE],
          }),
          'F-dep-miss': makeDecision('F-dep-miss', 1, {
            dependencyIds: ['F-does-not-exist'],
          }),
          'F-dep-pend': makeDecision('F-dep-pend', 1, {
            dependencyIds: ['F-target-pend'],
          }),
          'F-target-pend': makeDecision('F-target-pend', 1, {
            acceptState: 'Pending',
          }),
          'F-dep-stale': makeDecision('F-dep-stale', 1, {
            dependencyIds: ['F-stale'],
          }),
          'F-dep-reopen': makeDecision('F-dep-reopen', 1, {
            dependencyIds: ['F-reopen'],
          }),
          'F-dep-ok': makeDecision('F-dep-ok', 1, {
            dependencyIds: ['F-base'],
          }),
          'F-cyc-a': makeDecision('F-cyc-a', 1, {
            dependencyIds: ['F-cyc-b'],
          }),
          'F-cyc-b': makeDecision('F-cyc-b', 1, {
            dependencyIds: ['F-cyc-a'],
          }),
          'F-dup': makeDecision('F-dup', 1),
          'F-dep-dup': makeDecision('F-dep-dup', 1, {
            dependencyIds: ['F-dup'],
          }),
          'F-no-ev': makeDecision('F-no-ev', 1),
        },
      })
    );

    const checklist = formatChecklist(project);
    expect(checklist).toBe(
      [
        'Accepted Deliverables Checklist',
        '- [x] Base accepted deliverable (Client agreement: unverified)',
        '- [x] Depends on resolved base (Client agreement: unverified)',
      ].join('\n')
    );
  });

  it('tracks F05 pending -> accepted -> reopened (2 -> 10) while keeping Website build in checklist', () => {
    const f01 = UI1_SAMPLE_FINDINGS[0]!;
    const f05Pending: Finding = {
      findingId: 'F05',
      findingRevision: 1,
      field: 'images',
      subject: 'Banner images',
      kind: 'deliverable',
      value: '2 banner images requested',
      unit: 'images',
      owner: 'freelancer',
      release: 'unknown',
      condition: null,
      evidenceStatus: 'Confirmed',
      evidence: [SAMPLE_EVIDENCE],
      priorSupportedValue: null,
    };

    const pendingProject = deepFreeze(
      makeProject({
        findings: [f01, f05Pending],
        decisions: {
          F01: makeDecision('F01', 1),
          F05: makeDecision('F05', 1, { acceptState: 'Pending' }),
        },
      })
    );
    expect(formatChecklist(pendingProject)).toContain('Website build');
    expect(formatChecklist(pendingProject)).not.toContain('Banner images');

    const acceptedProject = deepFreeze(
      makeProject({
        draftRevision: 2,
        findings: [f01, f05Pending],
        decisions: {
          F01: makeDecision('F01', 1),
          F05: makeDecision('F05', 1, { acceptState: 'Accepted' }),
        },
      })
    );
    expect(formatChecklist(acceptedProject)).toContain('Website build');
    expect(formatChecklist(acceptedProject)).toContain('Banner images');

    const reopenedF05: Finding = {
      ...f05Pending,
      findingRevision: 2,
      value: '10 banner images requested',
      evidenceStatus: 'Unclear',
      priorSupportedValue: '2 banner images requested',
    };
    const reopenedProject = deepFreeze(
      makeProject({
        draftRevision: 3,
        findings: [f01, reopenedF05],
        decisions: {
          F01: makeDecision('F01', 1),
          F05: makeDecision('F05', 1, { acceptState: 'Accepted' }),
        },
      })
    );

    const reopenedChecklist = formatChecklist(reopenedProject);
    expect(reopenedChecklist).toBe(
      ['Accepted Deliverables Checklist', '- [x] Website build (Client agreement: unverified)'].join(
        '\n'
      )
    );
    expect(reopenedChecklist).not.toContain('Banner images');
    expect(reopenedChecklist).not.toContain('10');

    const reopenedBrief = formatBrief(reopenedProject);
    expect(reopenedBrief).toContain('previously 2 banner images requested');
    expect(reopenedBrief).toContain('proposed change: 10 banner images requested');
    expect(reopenedBrief).toContain('(to be confirmed)');
  });

  it.each([
    ['No login, but customers must sign in to track orders.', 'Login / user accounts'],
    ['No payments but support Stripe.', 'Payments'],
  ])('shows both sides of %s in the open brief and neither as accepted work', (originalText, subject) => {
    const activeRequest = { ...SAMPLE_SOURCE, originalText };
    const { findings, clauses, openDecisions } = analyzeRequest(activeRequest);
    const candidate = findings.find(f => f.subject === subject && f.kind === 'deliverable')!;
    const project = makeProject({
      activeRequest, clauses, findings, openDecisions,
      decisions: { [candidate.findingId]: makeDecision(candidate.findingId, candidate.findingRevision,
        { agreementState: 'Agreed' }) },
    });
    const brief = formatBrief(project);
    const [settled, open] = brief.split('Open items to confirm:');
    expect(settled).not.toContain(subject);
    expect(open?.split('\n').filter(line => line.includes(subject) && line.includes('conflict to resolve')))
      .toHaveLength(2);
    expect(formatChecklist(project)).toBe('');
  });

  it('uses "Client agreement: agreed" only when agreementState === Agreed and no conflicts affect that deliverable', () => {
    const f01 = UI1_SAMPLE_FINDINGS[0]!;
    const f02 = makeDeliverable('F02', 'Landing copy');
    const f03 = UI1_SAMPLE_FINDINGS[1]!;

    const agreedProject = deepFreeze(
      makeProject({
        findings: [f01, f02, f03],
        openDecisions: [
          {
            decisionId: 'od-login-conflict',
            affectedFindingIds: ['F03'],
            affectedFindingRevisions: { F03: 1 },
            field: 'access',
            subject: 'Launch login',
            release: 'launch',
            hasConflict: true,
            possibleFeeChange: true,
            sourceOrder: 1,
          },
          {
            decisionId: 'od-copy-conflict',
            affectedFindingIds: ['F02'],
            affectedFindingRevisions: { F02: 1 },
            field: 'copy',
            subject: 'Landing copy conflict',
            release: 'launch',
            hasConflict: true,
            possibleFeeChange: false,
            sourceOrder: 2,
          },
        ],
        decisions: {
          F01: makeDecision('F01', 1, { agreementState: 'Agreed' }),
          F02: makeDecision('F02', 1, { agreementState: 'Agreed' }),
          F03: createInitialSampleDecisions().F03!,
        },
      })
    );

    expect(formatChecklist(agreedProject)).toBe(
      [
        'Accepted Deliverables Checklist',
        '- [x] Website build (Client agreement: agreed)',
      ].join('\n')
    );
  });

  it('rejects stale or invalid revisions in formatChecklistChecked and formatChecklist', () => {
    const project = deepFreeze(
      makeProject({
        draftRevision: 3,
        decisions: { F01: makeDecision('F01', 1) },
      })
    );

    const stale = formatChecklistChecked(project, { expectedDraftRevision: 2 });
    expect(stale.ok).toBe(false);
    if (!stale.ok) {
      expect(stale.reason.length).toBeGreaterThan(0);
    }

    const fresh = formatChecklistChecked(project, { expectedDraftRevision: 3 });
    expect(fresh.ok).toBe(true);
    if (fresh.ok) {
      expect(fresh.value).toContain('- [x] Website build');
    }

    const invalidProject = deepFreeze(makeProject({ draftRevision: -1 }));
    expect(formatChecklist(invalidProject)).toBe('');
    expect(formatChecklistChecked(invalidProject).ok).toBe(false);
  });

  it('excludes deliverables with malformed raw fields or invalid evidence records and their dependents', () => {
    const fGood = makeDeliverable('F-good', 'Valid deliverable');
    const fBadCond = makeDeliverable('F-bad-cond', 'Bad condition', {
      condition: 99 as unknown as null,
    });
    const fBadPrior = makeDeliverable('F-bad-prior', 'Bad prior', {
      priorSupportedValue: 42 as unknown as null,
    });
    const fPartialEv = makeDeliverable('F-part-ev', 'Partial bad evidence', {
      evidence: [SAMPLE_EVIDENCE, {} as unknown as Evidence],
    });
    const fZeroSpan = makeDeliverable('F-zero-span', 'Zero span evidence', {
      evidence: [{ ...SAMPLE_EVIDENCE, start: 5, end: 5 }],
    });
    const fBadConflict = makeDeliverable('F-bad-conflict', 'Bad conflictEvidence');
    const fBadDep = makeDeliverable('F-bad-dep', 'Bad dependencyIds');
    const fDepOnBad = makeDeliverable('F-dep-bad', 'Depends on bad condition');

    const project = deepFreeze(
      makeProject({
        findings: [
          fGood,
          fBadCond,
          fBadPrior,
          fPartialEv,
          fZeroSpan,
          fBadConflict,
          fBadDep,
          fDepOnBad,
        ],
        decisions: {
          'F-good': makeDecision('F-good', 1),
          'F-bad-cond': makeDecision('F-bad-cond', 1),
          'F-bad-prior': makeDecision('F-bad-prior', 1),
          'F-part-ev': makeDecision('F-part-ev', 1),
          'F-zero-span': makeDecision('F-zero-span', 1),
          'F-bad-conflict': makeDecision('F-bad-conflict', 1, {
            conflictEvidence: 'not-an-array' as unknown as readonly Evidence[],
          }),
          'F-bad-dep': makeDecision('F-bad-dep', 1, {
            dependencyIds: [123 as unknown as string],
          }),
          'F-dep-bad': makeDecision('F-dep-bad', 1, {
            dependencyIds: ['F-bad-cond'],
          }),
        },
      })
    );

    expect(formatChecklist(project)).toBe(
      [
        'Accepted Deliverables Checklist',
        '- [x] Valid deliverable (Client agreement: unverified)',
      ].join('\n')
    );
  });

  it('withholds accepted work that depends transitively on an open conflict', () => {
    const f01 = UI1_SAMPLE_FINDINGS[0]!;
    const f02 = makeDeliverable('F02', 'Landing copy');
    const f03 = makeDeliverable('F03', 'Hero design');
    const f04 = makeDeliverable('F04', 'Final QA');

    const project = deepFreeze(
      makeProject({
        findings: [f01, f02, f03, f04],
        openDecisions: [
          {
            decisionId: 'od-copy-conflict',
            affectedFindingIds: ['F02'],
            affectedFindingRevisions: { F02: 1 },
            field: 'copy',
            subject: 'Landing copy conflict',
            release: 'launch',
            hasConflict: true,
            possibleFeeChange: false,
            sourceOrder: 1,
          },
        ],
        decisions: {
          F01: makeDecision('F01', 1, { agreementState: 'Agreed' }),
          F02: makeDecision('F02', 1, { agreementState: 'Agreed' }),
          F03: makeDecision('F03', 1, {
            agreementState: 'Agreed',
            dependencyIds: ['F02'],
          }),
          F04: makeDecision('F04', 1, {
            agreementState: 'Agreed',
            dependencyIds: ['F03'],
          }),
        },
      })
    );

    expect(formatChecklist(project)).toBe(
      [
        'Accepted Deliverables Checklist',
        '- [x] Website build (Client agreement: agreed)',
      ].join('\n')
    );
  });

  it('guards non-array findings and openDecisions and skips non-record entries', () => {
    expect(
      formatChecklist(
        deepFreeze(
          makeProject({
            findings: 'bad' as unknown as readonly Finding[],
            openDecisions: 'bad' as unknown as Project['openDecisions'],
          })
        )
      )
    ).toBe('');

    expect(
      formatChecklist(
        deepFreeze(
          makeProject({
            findings: [null as unknown as Finding, UI1_SAMPLE_FINDINGS[0]!],
            openDecisions: [null as unknown as Project['openDecisions'][number]],
            decisions: { F01: makeDecision('F01', 1) },
          })
        )
      )
    ).toBe(
      [
        'Accepted Deliverables Checklist',
        '- [x] Website build (Client agreement: unverified)',
      ].join('\n')
    );
  });

  it('surfaces "(later release)" on accepted later-release deliverables without changing launch lines, and sanitizes invisible-only subjects', () => {
    const fLaunch = makeDeliverable('F-launch', 'Website build', { release: 'launch' });
    const fLater = makeDeliverable('F-later', 'Payment integration', { release: 'later' });
    const fInvisible = makeDeliverable('F-invis', '\u180E\u2800\u034F\uD800', {
      release: 'launch',
    });

    const project = deepFreeze(
      makeProject({
        findings: [fLaunch, fLater, fInvisible],
        decisions: {
          'F-launch': makeDecision('F-launch', 1),
          'F-later': makeDecision('F-later', 1, { agreementState: 'Agreed' }),
          'F-invis': makeDecision('F-invis', 1),
        },
      })
    );

    expect(formatChecklist(project)).toBe(
      [
        'Accepted Deliverables Checklist',
        '- [x] Website build (Client agreement: unverified)',
        '- [x] Payment integration (later release) (Client agreement: agreed)',
        '- [x] Untitled item (Client agreement: unverified)',
      ].join('\n')
    );
  });
});

describe('questionsFormatter', () => {
  it('returns empty string when zero selected questions remain', () => {
    expect(formatQuestions([])).toBe('');
    expect(
      formatQuestions(
        deepFreeze([
          makeQuestion('q-1', 'Unselected?', { selected: false }),
          makeQuestion('q-2', '   \r\n\t\u0000  ', { selected: true }),
          makeQuestion('q-3', 'Negative rev?', { reviewedRevision: -1 }),
          makeQuestion('q-4', 'Float rev?', { reviewedRevision: 1.5 }),
        ])
      )
    ).toBe('');
  });

  it('preserves exact swapped/custom order without reranking and retains untouched older reviewedRevision entries', () => {
    const questions = deepFreeze([
      makeQuestion('q-custom-last', 'Which budget range works best?', {
        priorityGroup: 'pg-budget-group',
        reviewedRevision: 1,
      }),
      makeQuestion('q-unselected', 'Skip this question?', {
        priorityGroup: 'pg-conflict-group',
        selected: false,
      }),
      makeQuestion('q-custom-first', 'Should login wait until phase 2?', {
        priorityGroup: 'pg-launch-group',
        reviewedRevision: 2,
      }),
      makeQuestion('q-multiline', 'Budget note:\r\n₹40,000\u0000\u202E max?\nConfirm GST.', {
        priorityGroup: 'pg-fee-group',
        reviewedRevision: 1,
      }),
    ]);

    const formatted = formatQuestions(questions, 5);
    expect(formatted).toBe(
      [
        'Questions before quoting:',
        '1. Which budget range works best?',
        '2. Should login wait until phase 2?',
        '3. Budget note:\n₹40,000 max?\nConfirm GST.',
      ].join('\n')
    );

    for (const forbidden of [
      'q-custom-last',
      'q-unselected',
      'q-custom-first',
      'q-multiline',
      'priorityGroup',
      'pg-budget-group',
      'pg-conflict-group',
      'pg-launch-group',
      'pg-fee-group',
      'Skip this question?',
      '\u0000',
      '\u202E',
    ]) {
      expect(formatted).not.toContain(forbidden);
    }
  });

  it('validates expectedDraftRevision in formatQuestionsChecked', () => {
    const qs = deepFreeze([makeQuestion('q-1', 'When is launch?')]);
    expect(formatQuestionsChecked(qs, { expectedDraftRevision: -1 }).ok).toBe(false);
    expect(formatQuestionsChecked(qs, { expectedDraftRevision: 2.2 }).ok).toBe(false);
    expect(formatQuestions(qs, -1)).toBe('');

    const ok = formatQuestionsChecked(qs, { expectedDraftRevision: 4 });
    expect(ok.ok).toBe(true);
    if (ok.ok) {
      expect(ok.value).toBe('Questions before quoting:\n1. When is launch?');
    }
  });

  it('deduplicates identical questionIds, drops all conflicting wording entries, rejects future revisions, and guards non-array inputs', () => {
    expect(formatQuestions(null as unknown as readonly Question[])).toBe('');
    expect(
      formatQuestions(
        deepFreeze([
          null as unknown as Question,
          [] as unknown as Question,
          makeQuestion('q-dup', 'Which photos are included?\r\n', { reviewedRevision: 1 }),
          makeQuestion('q-keep', 'What is the launch date?', { reviewedRevision: 2 }),
          makeQuestion('q-dup', 'Which photos are included?\u200B', { reviewedRevision: 2 }),
          makeQuestion('q-conflict', 'Is GST included?', { reviewedRevision: 1 }),
          makeQuestion('q-future', 'Future revision question?', { reviewedRevision: 5 }),
          makeQuestion('q-conflict', 'Are domain fees included?', { reviewedRevision: 1 }),
          makeQuestion('q-dup', 'Unselected alternate ignored?', {
            selected: false,
            reviewedRevision: 1,
          }),
          makeQuestion('', 'First unkeyed note?', { reviewedRevision: 1 }),
          makeQuestion('', 'Second unkeyed note?', { reviewedRevision: 1 }),
        ]),
        3
      )
    ).toBe(
      [
        'Questions before quoting:',
        '1. Which photos are included?',
        '2. What is the launch date?',
        '3. First unkeyed note?',
        '4. Second unkeyed note?',
      ].join('\n')
    );
  });

  it('drops invisible-only and lone-surrogate-only question wording while preserving valid ZWJ emoji', () => {
    const questions = deepFreeze([
      makeQuestion('q-180e', '\u180E'),
      makeQuestion('q-2800', '\u2800'),
      makeQuestion('q-034f', '\u034F'),
      makeQuestion('q-fillers', '\u115F\u1160\u17B4\u17B5\u3164'),
      makeQuestion('q-high', '\uD800'),
      makeQuestion('q-low', '\uDC00'),
      makeQuestion('q-separated', '\uD800\u200B\uDC00'),
      makeQuestion('q-emoji', 'Confirm launch copy? 👨‍👩‍👧‍👦🚀🎉\u180E\u2800\uD800'),
    ]);

    expect(formatQuestions(questions)).toBe(
      'Questions before quoting:\n1. Confirm launch copy? 👨‍👩‍👧‍👦🚀🎉'
    );
  });
});

describe('DEV-09 pollution defense & outputsAdapter', () => {
  it('strips PRIVATE-47, INTERNAL-82, rankingReason, privateNotes, apiKey, and maskMap across brief, checklist, and questions', () => {
    const pollutedProject = {
      ...makeProject(),
      privateNotes: 'PRIVATE-47',
      rankingReason: 'INTERNAL-82',
      apiKey: 'sk-test-secret',
      maskMap: { a: 'PRIVATE-47' },
      findings: [
        {
          ...UI1_SAMPLE_FINDINGS[0]!,
          privateNotes: 'PRIVATE-47',
          rankingReason: 'INTERNAL-82',
          apiKey: 'sk-test-secret',
        },
        UI1_SAMPLE_FINDINGS[1]!,
        UI1_SAMPLE_FINDINGS[2]!,
      ],
      decisions: {
        F01: {
          ...makeDecision('F01', 1),
          privateNotes: 'PRIVATE-47',
          rankingReason: 'INTERNAL-82',
          reason: 'INTERNAL-82',
          apiKey: 'sk-test-secret',
        },
      },
    } as unknown as Project;

    const pollutedQuestions = [
      {
        ...makeQuestion('q-polluted', 'Can you confirm the banner count?'),
        rankingReason: 'INTERNAL-82',
        reason: 'INTERNAL-82',
        privateNotes: 'PRIVATE-47',
        apiKey: 'sk-test-secret',
      },
    ] as unknown as readonly Question[];

    const bundle = outputsAdapter.formatAll({
      project: deepFreeze(pollutedProject),
      selectedQuestions: deepFreeze(pollutedQuestions),
    });

    expect(outputsAdapter.available).toBe(true);
    expect(bundle).not.toBeNull();
    expect(bundle!.sourceLabel).toBe('mansi_formatter');
    expect(bundle!.draftRevision).toBe(1);

    const combined = [bundle!.brief, bundle!.checklist, bundle!.questions].join('\n');
    for (const marker of [
      'PRIVATE-47',
      'INTERNAL-82',
      'rankingReason',
      'privateNotes',
      'sk-test-secret',
      'maskMap',
      'q-polluted',
    ]) {
      expect(combined).not.toContain(marker);
    }
    expect(combined).toContain('Website build');
    expect(combined).toContain('Can you confirm the banner count?');
  });

  it('returns null from formatAllChecked on stale revision and bundle on exact match; adapter rejects invalid revision', () => {
    const project = deepFreeze(
      makeProject({
        draftRevision: 4,
        decisions: { F01: makeDecision('F01', 1) },
      })
    );
    const questions = deepFreeze([makeQuestion('q-1', 'Confirm budget?')]);

    expect(
      formatAllChecked({
        project,
        selectedQuestions: questions,
        expectedDraftRevision: 3,
      })
    ).toBeNull();

    const matched = formatAllChecked({
      project,
      selectedQuestions: questions,
      expectedDraftRevision: 4,
    });
    expect(matched).not.toBeNull();
    expect(matched!.sourceLabel).toBe('mansi_formatter');
    expect(matched!.draftRevision).toBe(4);
    expect(matched!.brief).toContain('Project Brief');
    expect(matched!.checklist).toContain('- [x] Website build');
    expect(matched!.questions).toContain('1. Confirm budget?');

    expect(
      outputsAdapter.formatAll({
        project: deepFreeze(makeProject({ draftRevision: -2 })),
        selectedQuestions: questions,
      })
    ).toBeNull();
  });
});
