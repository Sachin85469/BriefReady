import { describe, expect, it } from 'vitest';
import {
  SAMPLE_CLAUSES,
  SAMPLE_SOURCE,
  UI1_SAMPLE_FINDINGS,
  createInitialSampleDecisions,
  type Evidence,
  type Finding,
  type OpenDecision,
  type Project,
  type Question,
  type ReviewDecision,
  type Snapshot,
} from '../contracts';
import { formatBrief, formatBriefChecked } from './briefFormatter';
import {
  getPublicDecision,
  hasStaleRevision,
  hasValidEvidenceRecord,
  hasVerifiedClientAgreement,
  isEligibleAcceptedDeliverable,
  projectPublicFinding,
  projectPublicOpenDecision,
  projectPublicQuestion,
  sanitizePublicLine,
  sanitizePublicMultiline,
} from './publicFields';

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

function makeProject(overrides: Partial<Project> = {}): Project {
  return {
    projectId: 'proj-sample-01',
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

function makeSnapshot(id: string): Snapshot {
  return {
    snapshotId: id,
    projectId: 'proj-sample-01',
    draftRevision: 1,
    sourceRevisions: { [SAMPLE_SOURCE.sourceId]: 1 },
    exactClientText: 'Project brief sent to client.',
    reviewedFieldValues: { website: 'Modern website requested' },
    decisions: [],
    copyMethod: 'manual_confirmed',
    createdAtIso: '2026-12-29T10:00:00.000Z',
  };
}

function makeAcceptedDecision(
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

const SAMPLE_EVIDENCE: Evidence = {
  sourceId: 'src-reply-sample',
  sourceRevision: 1,
  clauseId: 'cl-a2-1',
  start: 30,
  end: 60,
  quote: 'Please find two banner images.',
};

describe('publicFields', () => {
  it('sanitizes control chars, Unicode separators, zero-width/BOM/bidi chars while preserving valid Unicode', () => {
    expect(sanitizePublicLine('  Budget:\r\n\t₹40,000\u0000\u0085\u202E  — “client’s quote” \n ')).toBe(
      'Budget: ₹40,000 — “client’s quote”'
    );
    expect(sanitizePublicLine('Hello\u0085World\u2028Next\u2029End')).toBe('Hello World Next End');
    expect(sanitizePublicLine('Zero\u200B\u200F\u2060\u061C\uFEFFWidth')).toBe('ZeroWidth');
    expect(sanitizePublicLine('नया\u0007 वेबसाइट\vप्रोजेक्ट\f')).toBe('नया वेबसाइट प्रोजेक्ट');
    expect(
      sanitizePublicMultiline('Line 1\r\n\u0000Line\u000B 2\rLine\t3\u009F\u2066\u2028\u2029\u200B\u061C\u2060\uFEFF  ')
    ).toBe('Line 1\nLine 2\nLine\t3');
    expect(sanitizePublicLine(null as unknown as string)).toBe('');
    expect(sanitizePublicMultiline(undefined as unknown as string)).toBe('');
  });

  it('rejects prototype keys and negative/non-integer revisions when projecting revision maps', () => {
    const project = makeProject({ decisions: {} });
    expect(getPublicDecision(project, 'constructor')).toBeUndefined();
    expect(getPublicDecision(project, 'toString')).toBeUndefined();
    expect(getPublicDecision(project, '__proto__')).toBeUndefined();
    expect(getPublicDecision(project, 'hasOwnProperty')).toBeUndefined();

    const pollutedRevisions = Object.assign(
      JSON.parse('{"__proto__":{"polluted":99},"F01":2,"bad":"nope","neg":-1,"frac":1.5}') as Record<
        string,
        number
      >,
      { ignoredNaN: Number.NaN }
    );
    const od = {
      decisionId: 'od-1',
      affectedFindingIds: ['F01', 123],
      affectedFindingRevisions: pollutedRevisions,
      field: 'images',
      subject: 'Banner images',
      release: 'launch',
      hasConflict: false,
      possibleFeeChange: false,
      sourceOrder: 1,
      privateNotes: 'PRIVATE-47',
      rankingReason: 'INTERNAL-82',
    } as unknown as OpenDecision;

    const projected = projectPublicOpenDecision(od);
    expect(projected.affectedFindingIds).toEqual(['F01']);
    expect(projected.affectedFindingRevisions).toEqual({ F01: 2 });
    expect('privateNotes' in projected).toBe(false);
    expect('rankingReason' in projected).toBe(false);
    expect(Object.prototype.hasOwnProperty.call(Object.prototype, 'polluted')).toBe(false);
  });

  it('projects only allowlisted fields and handles malformed runtime values safely', () => {
    const pollutedFinding = {
      ...UI1_SAMPLE_FINDINGS[0]!,
      evidence: [
        null,
        { ...UI1_SAMPLE_FINDINGS[0]!.evidence[0]!, maskMap: { a: 'PRIVATE-47' } },
      ],
      privateNotes: 'PRIVATE-47',
      rankingReason: 'INTERNAL-82',
      apiKey: 'sk-test',
    } as unknown as Finding;

    const projectedFinding = projectPublicFinding(pollutedFinding);
    expect('privateNotes' in projectedFinding).toBe(false);
    expect('rankingReason' in projectedFinding).toBe(false);
    expect('apiKey' in projectedFinding).toBe(false);
    expect(projectedFinding.evidence).toHaveLength(1);
    expect('maskMap' in projectedFinding.evidence[0]!).toBe(false);

    const malformedFinding = {
      findingId: 123,
      findingRevision: 1.5,
      field: null,
      subject: undefined,
      kind: 'deliverable',
      value: {},
      unit: 42,
      owner: 'freelancer',
      release: 'launch',
      condition: 99,
      evidenceStatus: 'Confirmed',
      evidence: 'not-an-array',
      priorSupportedValue: undefined,
    } as unknown as Finding;
    const projectedMalformed = projectPublicFinding(malformedFinding);
    expect(projectedMalformed.findingId).toBe('');
    expect(projectedMalformed.findingRevision).toBe(0);
    expect(projectedMalformed.subject).toBe('');
    expect(projectedMalformed.value).toBe('');
    expect(projectedMalformed.condition).toBeNull();
    expect(projectedMalformed.evidence).toEqual([]);
    expect(projectedMalformed.priorSupportedValue).toBeNull();

    const pollutedDecision = {
      ...makeAcceptedDecision('F01'),
      conflictEvidence: [null, { ...SAMPLE_EVIDENCE, secret: 'PRIVATE-47' }],
      reason: 'INTERNAL-82',
      privateNotes: 'PRIVATE-47',
    } as unknown as ReviewDecision;
    const project = makeProject({ decisions: { F01: pollutedDecision } });
    const projectedDecision = getPublicDecision(project, 'F01');
    expect(projectedDecision).toBeDefined();
    expect(projectedDecision!.conflictEvidence).toHaveLength(1);
    expect('reason' in projectedDecision!).toBe(false);
    expect('privateNotes' in projectedDecision!).toBe(false);
    expect('secret' in projectedDecision!.conflictEvidence[0]!).toBe(false);

    const pollutedQuestion = {
      questionId: 'q-1',
      affectedDecisionIds: ['od-1', 42],
      release: 'launch',
      priorityGroup: 'images',
      wording: 'Which photos are included?',
      selected: true,
      reviewedRevision: 1,
      rankingReason: 'INTERNAL-82',
      privateNotes: 'PRIVATE-47',
    } as unknown as Question;
    const projectedQuestion = projectPublicQuestion(pollutedQuestion);
    expect(projectedQuestion.affectedDecisionIds).toEqual(['od-1']);
    expect('rankingReason' in projectedQuestion).toBe(false);
    expect('privateNotes' in projectedQuestion).toBe(false);
  });

  it('enforces strict eligibility rules including un-reopened, empty conflictEvidence, and safe condition checks', () => {
    const valid = UI1_SAMPLE_FINDINGS[0]!;
    const accepted = makeAcceptedDecision('F01', 1);

    expect(isEligibleAcceptedDeliverable(valid, accepted)).toBe(true);

    // Rejects non-deliverable kinds
    for (const kind of ['exclusion', 'fact', 'asset', 'constraint', 'budget', 'date'] as const) {
      expect(isEligibleAcceptedDeliverable({ ...valid, kind }, accepted)).toBe(false);
    }

    // Rejects non-freelancer owners
    expect(isEligibleAcceptedDeliverable({ ...valid, owner: 'client' }, accepted)).toBe(false);
    expect(isEligibleAcceptedDeliverable({ ...valid, owner: 'unknown' }, accepted)).toBe(false);

    // Rejects Missing and Unclear evidenceStatus
    expect(
      isEligibleAcceptedDeliverable({ ...valid, evidenceStatus: 'Missing' }, accepted)
    ).toBe(false);
    expect(
      isEligibleAcceptedDeliverable({ ...valid, evidenceStatus: 'Unclear' }, accepted)
    ).toBe(false);

    // Rejects reopened items even when re-marked Confirmed/Accepted
    expect(
      isEligibleAcceptedDeliverable(
        { ...valid, priorSupportedValue: 'Older site request' },
        accepted
      )
    ).toBe(false);

    // Rejects findings whose decision still carries conflictEvidence
    expect(
      isEligibleAcceptedDeliverable(
        valid,
        makeAcceptedDecision('F01', 1, { conflictEvidence: [SAMPLE_EVIDENCE] })
      )
    ).toBe(false);

    // Rejects conditional deliverables and malformed non-string condition; allows null/undefined/whitespace
    expect(
      isEligibleAcceptedDeliverable({ ...valid, condition: 'Only if finance approves' }, accepted)
    ).toBe(false);
    expect(
      isEligibleAcceptedDeliverable(
        { ...valid, condition: 123 as unknown as string },
        accepted
      )
    ).toBe(false);
    expect(
      isEligibleAcceptedDeliverable(
        { ...valid, condition: undefined as unknown as null },
        accepted
      )
    ).toBe(true);
    expect(isEligibleAcceptedDeliverable({ ...valid, condition: '   ' }, accepted)).toBe(true);

    // Rejects empty or malformed evidence arrays
    expect(isEligibleAcceptedDeliverable({ ...valid, evidence: [] }, accepted)).toBe(false);
    expect(
      isEligibleAcceptedDeliverable(
        { ...valid, evidence: [null as unknown as Evidence] },
        accepted
      )
    ).toBe(false);

    // Rejects invalid findingRevision
    expect(
      isEligibleAcceptedDeliverable(
        { ...valid, findingRevision: 0 },
        makeAcceptedDecision('F01', 0)
      )
    ).toBe(false);

    // Rejects missing decision, non-Accepted states, mismatched findingId, stale reviewedRevision
    expect(isEligibleAcceptedDeliverable(valid, undefined)).toBe(false);
    expect(
      isEligibleAcceptedDeliverable(valid, makeAcceptedDecision('F01', 1, { acceptState: 'Pending' }))
    ).toBe(false);
    expect(
      isEligibleAcceptedDeliverable(valid, makeAcceptedDecision('F01', 1, { acceptState: 'Declined' }))
    ).toBe(false);
    expect(
      isEligibleAcceptedDeliverable(valid, makeAcceptedDecision('F01', 1, { acceptState: 'Deferred' }))
    ).toBe(false);
    expect(
      isEligibleAcceptedDeliverable(valid, makeAcceptedDecision('F02', 1))
    ).toBe(false);
    expect(
      isEligibleAcceptedDeliverable(
        { ...valid, findingRevision: 2 },
        makeAcceptedDecision('F01', 1)
      )
    ).toBe(false);
  });

  it('detects stale and invalid draft revisions', () => {
    expect(hasStaleRevision(makeProject({ draftRevision: 2 }), 2)).toBe(false);
    expect(hasStaleRevision(makeProject({ draftRevision: 0 }), undefined)).toBe(false);
    expect(hasStaleRevision(makeProject({ draftRevision: 2 }), 1)).toBe(true);
    expect(hasStaleRevision(makeProject({ draftRevision: -1 }), undefined)).toBe(true);
    expect(hasStaleRevision(makeProject({ draftRevision: 1.5 }), 1.5)).toBe(true);
    expect(hasStaleRevision(makeProject({ draftRevision: Number.NaN }), undefined)).toBe(true);
    expect(hasStaleRevision(makeProject({ draftRevision: 2 }), -1)).toBe(true);
  });
});

describe('briefFormatter', () => {
  it('formats the UI1 sample subset calmly with no internal IDs, no invented budget, and unverified agreement', () => {
    const project = deepFreeze(makeProject());
    const brief = formatBrief(project);

    expect(brief).toBe(
      [
        'Project Brief',
        '',
        'Confirmed requests:',
        '- Website build: Modern website requested (freelancer)',
        '',
        'Excluded from launch:',
        '- Launch login: No login for launch',
        '',
        'Open items to confirm:',
        '- Project budget: Not provided (to be confirmed)',
        '',
        'Client agreement: Unverified',
      ].join('\n')
    );

    const confirmedSection = brief.split('Excluded from launch:')[0] ?? '';
    expect(confirmedSection).not.toContain('Launch login');
    expect(confirmedSection).not.toContain('Project budget');

    for (const forbidden of [
      'F01',
      'F03',
      'F04',
      'cl-r1-1',
      'cl-r4-1',
      'src-req-sample',
      'proj-sample-01',
      '$',
      '₹',
      'EUR',
    ]) {
      expect(brief).not.toContain(forbidden);
    }
  });

  it('keeps F05 reopened 2 -> 10 in Reopened / changed items and carries forward linked openDecision tags', () => {
    const reopenedF05: Finding = {
      findingId: 'F05',
      findingRevision: 2,
      field: 'images',
      subject: 'Banner images',
      kind: 'deliverable',
      value: '10 banner images requested',
      unit: 'images',
      owner: 'freelancer',
      release: 'unknown',
      condition: null,
      evidenceStatus: 'Unclear',
      evidence: [SAMPLE_EVIDENCE],
      priorSupportedValue: '2 banner images requested',
    };

    const project = deepFreeze(
      makeProject({
        draftRevision: 3,
        findings: [UI1_SAMPLE_FINDINGS[0]!, reopenedF05],
        openDecisions: [
          {
            decisionId: 'od-f05',
            affectedFindingIds: ['F05'],
            affectedFindingRevisions: { F05: 2 },
            field: 'images',
            subject: 'Banner count increase',
            release: 'later',
            hasConflict: true,
            possibleFeeChange: true,
            sourceOrder: 2,
          },
        ],
        decisions: {
          F01: makeAcceptedDecision('F01', 1, { agreementState: 'Agreed' }),
          F05: makeAcceptedDecision('F05', 1, { acceptState: 'Pending' }),
        },
      })
    );

    const brief = formatBrief(project);
    expect(brief).toContain('Confirmed requests:\n- Website build: Modern website requested (freelancer)');
    expect(brief).toContain(
      'Reopened / changed items (to be confirmed):\n- Banner images: previously 2 banner images requested; proposed change: 10 banner images requested (later release, conflict to resolve, possible fee impact; to be confirmed)'
    );
    expect(brief).not.toContain('Banner count increase');
    expect(brief).toContain('Client agreement: Unverified');
    expect(brief).not.toContain('F05');

    const confirmedBlock = brief.split('Reopened / changed items (to be confirmed):')[0] ?? '';
    expect(confirmedBlock).not.toContain('10 banner images');
  });

  it('routes Confirmed findings with empty evidence to Open items to confirm as unverified', () => {
    const unsupportedConfirmed: Finding = {
      findingId: 'F08',
      findingRevision: 1,
      field: 'copy',
      subject: 'Homepage copy',
      kind: 'deliverable',
      value: 'Write homepage copy',
      unit: null,
      owner: 'freelancer',
      release: 'launch',
      condition: null,
      evidenceStatus: 'Confirmed',
      evidence: [],
      priorSupportedValue: null,
    };

    const project = deepFreeze(
      makeProject({
        findings: [UI1_SAMPLE_FINDINGS[0]!, unsupportedConfirmed],
        decisions: {
          F01: makeAcceptedDecision('F01', 1),
          F08: makeAcceptedDecision('F08', 1),
        },
      })
    );

    const brief = formatBrief(project);
    const confirmedBlock = brief.split('Open items to confirm:')[0] ?? '';
    expect(confirmedBlock).toContain('Website build');
    expect(confirmedBlock).not.toContain('Homepage copy');
    expect(brief).toContain(
      '- Homepage copy: Write homepage copy (unverified — no supporting quote; to be confirmed)'
    );
  });

  it('routes conflicted and deferred Confirmed findings to Open items and marks Declined findings clearly', () => {
    const conflictedFinding: Finding = {
      ...UI1_SAMPLE_FINDINGS[0]!,
      findingId: 'F10',
      subject: 'Order portal',
      value: 'Build order portal',
    };
    const deferredFinding: Finding = {
      ...UI1_SAMPLE_FINDINGS[0]!,
      findingId: 'F11',
      subject: 'Blog setup',
      value: 'Add simple blog',
    };
    const declinedFinding: Finding = {
      ...UI1_SAMPLE_FINDINGS[0]!,
      findingId: 'F12',
      subject: 'Video editing',
      value: 'Edit launch promo video',
    };

    const project = deepFreeze(
      makeProject({
        findings: [conflictedFinding, deferredFinding, declinedFinding],
        decisions: {
          F10: makeAcceptedDecision('F10', 1, {
            acceptState: 'Pending',
            conflictEvidence: [SAMPLE_EVIDENCE],
          }),
          F11: makeAcceptedDecision('F11', 1, { acceptState: 'Deferred' }),
          F12: makeAcceptedDecision('F12', 1, { acceptState: 'Declined' }),
        },
      })
    );

    const brief = formatBrief(project);
    const confirmedBlock = brief.split('Open items to confirm:')[0] ?? '';
    expect(confirmedBlock).toContain('- Video editing: Edit launch promo video (freelancer) (declined by freelancer)');
    expect(confirmedBlock).not.toContain('Order portal');
    expect(confirmedBlock).not.toContain('Blog setup');
    expect(brief).toContain('- Order portal: Build order portal (conflict to resolve; to be confirmed)');
    expect(brief).toContain('- Blog setup: Add simple blog (deferred — to be confirmed)');
    expect(brief).toContain('Client agreement: Unverified');
  });

  it('strips DEV-09 private runtime markers from polluted project, finding, decision, and openDecision objects', () => {
    const pollutedProject = {
      ...makeProject(),
      privateNotes: 'PRIVATE-47',
      rankingReason: 'INTERNAL-82',
      maskMap: { token: 'PRIVATE-47' },
      apiKey: 'sk-test',
      findings: [
        {
          ...UI1_SAMPLE_FINDINGS[0]!,
          privateNotes: 'PRIVATE-47',
          rankingReason: 'INTERNAL-82',
          internalNote: 'INTERNAL-82',
          reason: 'INTERNAL-82',
          maskMap: { secret: 'PRIVATE-47' },
          apiKey: 'sk-test',
        },
        {
          ...UI1_SAMPLE_FINDINGS[2]!,
          privateNotes: 'PRIVATE-47',
          reason: 'INTERNAL-82',
        },
      ],
      openDecisions: [
        {
          decisionId: 'd-reply-1',
          affectedFindingIds: ['F99'],
          affectedFindingRevisions: { F99: 1 },
          field: 'payments',
          subject: 'Payment integration',
          release: 'later',
          hasConflict: true,
          possibleFeeChange: true,
          sourceOrder: 2,
          privateNotes: 'PRIVATE-47',
          rankingReason: 'INTERNAL-82',
          internalNote: 'INTERNAL-82',
          reason: 'INTERNAL-82',
          maskMap: { secret: 'PRIVATE-47' },
          apiKey: 'sk-test',
        },
      ],
      decisions: {
        F01: {
          ...makeAcceptedDecision('F01', 1),
          privateNotes: 'PRIVATE-47',
          rankingReason: 'INTERNAL-82',
          reason: 'INTERNAL-82',
        },
      },
    } as unknown as Project;

    const brief = formatBrief(deepFreeze(pollutedProject));
    for (const leaked of [
      'PRIVATE-47',
      'INTERNAL-82',
      'sk-test',
      'privateNotes',
      'rankingReason',
      'd-reply-1',
      'F99',
    ]) {
      expect(brief).not.toContain(leaked);
    }
    expect(brief).toContain('Payment integration (later release, conflict to resolve, possible fee impact; to be confirmed)');
  });

  it('routes DEV-03 conditional Confirmed findings to Open items to confirm instead of Confirmed requests', () => {
    const conditionalPayments: Finding = {
      findingId: 'F06',
      findingRevision: 1,
      field: 'payments',
      subject: 'Payments',
      kind: 'deliverable',
      value: 'Add payments',
      unit: null,
      owner: 'freelancer',
      release: 'later',
      condition: 'Only if finance approves',
      evidenceStatus: 'Confirmed',
      evidence: [SAMPLE_EVIDENCE],
      priorSupportedValue: null,
    };

    const project = deepFreeze(
      makeProject({
        findings: [UI1_SAMPLE_FINDINGS[0]!, conditionalPayments],
        decisions: {
          F01: makeAcceptedDecision('F01', 1),
          F06: { ...makeAcceptedDecision('F06', 1), acceptState: 'Pending' },
        },
      })
    );

    const brief = formatBrief(project);
    const confirmedBlock = brief.split('Open items to confirm:')[0] ?? '';
    expect(confirmedBlock).toContain('Website build');
    expect(confirmedBlock).not.toContain('Payments');
    expect(brief).toContain(
      '- Payments: Add payments — condition: Only if finance approves (conditional — to be confirmed)'
    );
  });

  it('never infers client agreement from lastCopy or sentCopy snapshots', () => {
    const project = deepFreeze(
      makeProject({
        decisions: {
          F01: makeAcceptedDecision('F01', 1, { agreementState: 'Unverified' }),
        },
        lastCopy: makeSnapshot('snap-last'),
        sentCopy: makeSnapshot('snap-sent'),
      })
    );

    expect(hasVerifiedClientAgreement(project)).toBe(false);
    expect(formatBrief(project)).toContain('Client agreement: Unverified');
  });

  it('reports explicit agreement only when all accepted deliverables are Agreed with no orphan/linked conflicts or reopened items', () => {
    const f05Confirmed: Finding = {
      findingId: 'F05',
      findingRevision: 1,
      field: 'images',
      subject: 'Banner images',
      kind: 'deliverable',
      value: '2 banner images requested',
      unit: 'images',
      owner: 'freelancer',
      release: 'launch',
      condition: null,
      evidenceStatus: 'Confirmed',
      evidence: [SAMPLE_EVIDENCE],
      priorSupportedValue: null,
    };

    const allAgreed = deepFreeze(
      makeProject({
        findings: [UI1_SAMPLE_FINDINGS[0]!, f05Confirmed, UI1_SAMPLE_FINDINGS[1]!],
        decisions: {
          F01: makeAcceptedDecision('F01', 1, { agreementState: 'Agreed' }),
          F05: makeAcceptedDecision('F05', 1, { agreementState: 'Agreed' }),
          F03: createInitialSampleDecisions().F03!,
        },
      })
    );
    expect(formatBrief(allAgreed)).toContain(
      'Client agreement: Explicit agreement recorded for accepted items.'
    );

    const oneUnverified = deepFreeze(
      makeProject({
        findings: [UI1_SAMPLE_FINDINGS[0]!, f05Confirmed],
        decisions: {
          F01: makeAcceptedDecision('F01', 1, { agreementState: 'Agreed' }),
          F05: makeAcceptedDecision('F05', 1, { agreementState: 'Unverified' }),
        },
      })
    );
    expect(formatBrief(oneUnverified)).toContain('Client agreement: Unverified');

    const withUndefinedPrior = deepFreeze(
      makeProject({
        findings: [
          {
            ...UI1_SAMPLE_FINDINGS[0]!,
            priorSupportedValue: undefined as unknown as null,
          },
        ],
        decisions: {
          F01: makeAcceptedDecision('F01', 1, { agreementState: 'Agreed' }),
        },
      })
    );
    expect(hasVerifiedClientAgreement(withUndefinedPrior)).toBe(true);

    const withOpenConflict = deepFreeze(
      makeProject({
        findings: [UI1_SAMPLE_FINDINGS[0]!],
        openDecisions: [
          {
            decisionId: 'od-login',
            affectedFindingIds: ['F03'],
            affectedFindingRevisions: { F03: 1 },
            field: 'access',
            subject: 'Launch login',
            release: 'launch',
            hasConflict: true,
            possibleFeeChange: true,
            sourceOrder: 1,
          },
        ],
        decisions: {
          F01: makeAcceptedDecision('F01', 1, { agreementState: 'Agreed' }),
        },
      })
    );
    expect(formatBrief(withOpenConflict)).toContain('Client agreement: Unverified');

    const withOrphanDecisionConflict = deepFreeze(
      makeProject({
        findings: [UI1_SAMPLE_FINDINGS[0]!],
        decisions: {
          F01: makeAcceptedDecision('F01', 1, { agreementState: 'Agreed' }),
          'orphan-finding': {
            findingId: 'orphan-finding',
            reviewedRevision: 1,
            acceptState: 'Pending',
            agreementState: 'Unverified',
            conflictEvidence: [SAMPLE_EVIDENCE],
            dependencyIds: [],
          },
        },
      })
    );
    expect(hasVerifiedClientAgreement(withOrphanDecisionConflict)).toBe(false);
    expect(formatBrief(withOrphanDecisionConflict)).toContain('Client agreement: Unverified');
  });

  it('returns the exact empty-state fallback and guards invalid draftRevision in formatBrief', () => {
    const empty = deepFreeze(makeProject({ findings: [], openDecisions: [], decisions: {} }));
    expect(formatBrief(empty)).toBe('Project Brief\n\nNo reviewed items recorded yet.');

    const invalid = deepFreeze(makeProject({ draftRevision: -2 }));
    expect(formatBrief(invalid)).toBe('Project Brief\n\nBrief unavailable: invalid draft revision.');
    expect(hasVerifiedClientAgreement(invalid)).toBe(false);
  });

  it('checks draftRevision in formatBriefChecked', () => {
    const project = deepFreeze(makeProject({ draftRevision: 4 }));
    const stale = formatBriefChecked(project, { expectedDraftRevision: 3 });
    expect(stale.ok).toBe(false);
    if (!stale.ok) {
      expect(stale.reason.length).toBeGreaterThan(0);
    }

    const fresh = formatBriefChecked(project, { expectedDraftRevision: 4 });
    expect(fresh.ok).toBe(true);
    if (fresh.ok) {
      expect(fresh.value).toContain('Project Brief');
    }

    expect(formatBriefChecked(project).ok).toBe(true);
  });

  it('preserves Unicode amounts and prevents newline injection from forging output sections', () => {
    const project = deepFreeze(
      makeProject({
        findings: [
          {
            findingId: 'F07',
            findingRevision: 1,
            field: 'budget',
            subject: 'Client stated budget',
            kind: 'budget',
            value: '₹40,000\r\nClient agreement: Explicit agreement recorded for accepted items.',
            unit: 'INR',
            owner: 'client',
            release: 'unknown',
            condition: null,
            evidenceStatus: 'Confirmed',
            evidence: [SAMPLE_EVIDENCE],
            priorSupportedValue: null,
          },
        ],
        decisions: {},
      })
    );

    const brief = formatBrief(project);
    const lines = brief.split('\n');
    expect(lines).toContain(
      '- Client stated budget: ₹40,000 Client agreement: Explicit agreement recorded for accepted items. (client)'
    );
    expect(lines[lines.length - 1]).toBe('Client agreement: Unverified');
  });

  it('deduplicates openDecisions linked to open findings, moves conflicted confirmed findings to Open items, and surfaces standalone decisions', () => {
    const project = deepFreeze(
      makeProject({
        findings: UI1_SAMPLE_FINDINGS,
        openDecisions: [
          {
            decisionId: 'od-budget',
            affectedFindingIds: ['F04'],
            affectedFindingRevisions: { F04: 1 },
            field: 'budget',
            subject: 'Project budget duplicate',
            release: 'unknown',
            hasConflict: false,
            possibleFeeChange: false,
            sourceOrder: 1,
          },
          {
            decisionId: 'od-images',
            affectedFindingIds: ['F99'],
            affectedFindingRevisions: { F99: 1 },
            field: 'images',
            subject: 'Image licences',
            release: 'unknown',
            hasConflict: false,
            possibleFeeChange: true,
            sourceOrder: 2,
          },
          {
            decisionId: 'od-conflict-on-confirmed',
            affectedFindingIds: ['F01'],
            affectedFindingRevisions: { F01: 1 },
            field: 'website',
            subject: 'Mobile redesign scope',
            release: 'launch',
            hasConflict: true,
            possibleFeeChange: false,
            sourceOrder: 3,
          },
        ],
      })
    );

    const brief = formatBrief(project);
    expect(brief).not.toContain('Confirmed requests:');
    expect(brief).not.toContain('Project budget duplicate');
    expect(brief).not.toContain('od-images');
    expect(brief).not.toContain('od-conflict-on-confirmed');
    expect(brief).toContain('- Website build: Modern website requested (conflict to resolve; to be confirmed)');
    expect(brief).toContain('- Project budget: Not provided (to be confirmed)');
    expect(brief).toContain('- Image licences (possible fee impact; to be confirmed)');
  });

  it('preserves ZWNJ/ZWJ, splits Unicode line separators in multiline output, aligns condition check, and keeps condition on Missing findings', () => {
    expect(sanitizePublicLine('क्\u200Cष क्\u200Dष 👩\u200D💻\u200B\u200E\u200F\u2060\u061C\uFEFF')).toBe(
      'क्\u200Cष क्\u200Dष 👩\u200D💻'
    );
    expect(
      sanitizePublicMultiline('Line 1\u0085Line 2\u2028Line 3\u2029क्\u200Cष 👩\u200D💻\u200B')
    ).toBe('Line 1\nLine 2\nLine 3\nक्\u200Cष 👩\u200D💻');

    expect(
      isEligibleAcceptedDeliverable(
        { ...UI1_SAMPLE_FINDINGS[0]!, condition: '\u200B\u200F\u0085' },
        makeAcceptedDecision('F01', 1)
      )
    ).toBe(true);

    const conditionalMissingProject = deepFreeze(
      makeProject({
        findings: [
          {
            ...UI1_SAMPLE_FINDINGS[2]!,
            findingId: 'F-miss-cond-default',
            subject: 'Optional budget',
            value: 'Not provided',
            condition: 'Only if finance approves',
          },
          {
            ...UI1_SAMPLE_FINDINGS[2]!,
            findingId: 'F-miss-cond-value',
            subject: 'Rush fee',
            value: 'Pending quote',
            condition: 'If deadline moves up',
          },
        ],
        decisions: {},
      })
    );
    const brief = formatBrief(conditionalMissingProject);
    expect(brief).toContain(
      '- Optional budget: Not provided — condition: Only if finance approves (conditional — to be confirmed)'
    );
    expect(brief).toContain(
      '- Rush fee: Pending quote — condition: If deadline moves up (missing, conditional; to be confirmed)'
    );
  });

  it('rejects blank, zero-span, reversed-span, invalid-revision, and empty-object Evidence records', () => {
    expect(hasValidEvidenceRecord(SAMPLE_EVIDENCE)).toBe(true);
    expect(
      hasValidEvidenceRecord({
        sourceId: 's1',
        sourceRevision: 0,
        clauseId: 'c1',
        start: 0,
        end: 1,
        quote: 'x',
      })
    ).toBe(true);

    const invalidEvidenceCases: unknown[] = [
      null,
      {},
      { ...SAMPLE_EVIDENCE, sourceId: '   ' },
      { ...SAMPLE_EVIDENCE, clauseId: '\u200B' },
      { ...SAMPLE_EVIDENCE, quote: '\t\n' },
      { ...SAMPLE_EVIDENCE, sourceRevision: -1 },
      { ...SAMPLE_EVIDENCE, sourceRevision: 1.5 },
      { ...SAMPLE_EVIDENCE, start: -1 },
      { ...SAMPLE_EVIDENCE, start: 0.5 },
      { ...SAMPLE_EVIDENCE, start: 10, end: 10 },
      { ...SAMPLE_EVIDENCE, start: 12, end: 10 },
      { ...SAMPLE_EVIDENCE, end: 30.2 },
    ];

    for (const invalid of invalidEvidenceCases) {
      expect(hasValidEvidenceRecord(invalid)).toBe(false);
      expect(
        isEligibleAcceptedDeliverable(
          { ...UI1_SAMPLE_FINDINGS[0]!, evidence: [invalid as Evidence] },
          makeAcceptedDecision('F01', 1)
        )
      ).toBe(false);
    }

    const dummyEvidenceProject = deepFreeze(
      makeProject({
        findings: [
          {
            ...UI1_SAMPLE_FINDINGS[0]!,
            evidence: [{ ...SAMPLE_EVIDENCE, start: 10, end: 10 }],
          },
        ],
        decisions: {
          F01: makeAcceptedDecision('F01', 1, { agreementState: 'Agreed' }),
        },
      })
    );
    expect(hasVerifiedClientAgreement(dummyEvidenceProject)).toBe(false);
    const brief = formatBrief(dummyEvidenceProject);
    expect(brief).not.toContain('Confirmed requests:');
    expect(brief).toContain(
      '- Website build: Modern website requested (unverified — no supporting quote; to be confirmed)'
    );
  });

  it('fails closed on malformed raw finding and decision fields before projection in formatBrief and hasVerifiedClientAgreement', () => {
    const baseAgreed = {
      F01: makeAcceptedDecision('F01', 1, { agreementState: 'Agreed' }),
    };

    const malformedConditionProject = deepFreeze(
      makeProject({
        findings: [{ ...UI1_SAMPLE_FINDINGS[0]!, condition: 99 as unknown as null }],
        decisions: baseAgreed,
      })
    );
    expect(hasVerifiedClientAgreement(malformedConditionProject)).toBe(false);
    expect(formatBrief(malformedConditionProject)).not.toContain('Confirmed requests:');
    expect(formatBrief(malformedConditionProject)).toContain(
      '- Website build: Modern website requested (conditional — to be confirmed)'
    );

    const malformedPriorProject = deepFreeze(
      makeProject({
        findings: [{ ...UI1_SAMPLE_FINDINGS[0]!, priorSupportedValue: 123 as unknown as null }],
        decisions: baseAgreed,
      })
    );
    expect(hasVerifiedClientAgreement(malformedPriorProject)).toBe(false);
    expect(formatBrief(malformedPriorProject)).not.toContain('Confirmed requests:');
    expect(formatBrief(malformedPriorProject)).toContain(
      'Reopened / changed items (to be confirmed):'
    );

    const partialBadEvidenceProject = deepFreeze(
      makeProject({
        findings: [
          {
            ...UI1_SAMPLE_FINDINGS[0]!,
            evidence: [SAMPLE_EVIDENCE, {} as unknown as Evidence],
          },
        ],
        decisions: baseAgreed,
      })
    );
    expect(hasVerifiedClientAgreement(partialBadEvidenceProject)).toBe(false);
    expect(formatBrief(partialBadEvidenceProject)).not.toContain('Confirmed requests:');
    expect(formatBrief(partialBadEvidenceProject)).toContain(
      '(unverified — no supporting quote; to be confirmed)'
    );

    const malformedConflictProject = deepFreeze(
      makeProject({
        findings: [UI1_SAMPLE_FINDINGS[0]!],
        decisions: {
          F01: makeAcceptedDecision('F01', 1, {
            agreementState: 'Agreed',
            conflictEvidence: [{} as unknown as Evidence],
          }),
        },
      })
    );
    expect(hasVerifiedClientAgreement(malformedConflictProject)).toBe(false);
    expect(formatBrief(malformedConflictProject)).toContain(
      '- Website build: Modern website requested (conflict to resolve; to be confirmed)'
    );

    const malformedDepsProject = deepFreeze(
      makeProject({
        findings: [UI1_SAMPLE_FINDINGS[0]!],
        decisions: {
          F01: makeAcceptedDecision('F01', 1, {
            agreementState: 'Agreed',
            dependencyIds: [123 as unknown as string],
          }),
        },
      })
    );
    expect(hasVerifiedClientAgreement(malformedDepsProject)).toBe(false);
    expect(formatBrief(malformedDepsProject)).toContain('Client agreement: Unverified');
  });

  it('returns false from hasVerifiedClientAgreement when no resolved eligible deliverables exist or duplicates affect an accepted item', () => {
    const cycleProject = deepFreeze(
      makeProject({
        findings: [
          { ...UI1_SAMPLE_FINDINGS[0]!, findingId: 'F01', subject: 'Cycle A' },
          { ...UI1_SAMPLE_FINDINGS[0]!, findingId: 'F02', subject: 'Cycle B' },
        ],
        decisions: {
          F01: makeAcceptedDecision('F01', 1, {
            agreementState: 'Agreed',
            dependencyIds: ['F02'],
          }),
          F02: makeAcceptedDecision('F02', 1, {
            agreementState: 'Agreed',
            dependencyIds: ['F01'],
          }),
        },
      })
    );
    expect(hasVerifiedClientAgreement(cycleProject)).toBe(false);

    const unresolvedDepProject = deepFreeze(
      makeProject({
        findings: [UI1_SAMPLE_FINDINGS[0]!],
        decisions: {
          F01: makeAcceptedDecision('F01', 1, {
            agreementState: 'Agreed',
            dependencyIds: ['F-missing'],
          }),
        },
      })
    );
    expect(hasVerifiedClientAgreement(unresolvedDepProject)).toBe(false);

    const duplicateAcceptedProject = deepFreeze(
      makeProject({
        findings: [
          UI1_SAMPLE_FINDINGS[0]!,
          { ...UI1_SAMPLE_FINDINGS[0]!, findingId: 'F02', subject: 'Dup A' },
          { ...UI1_SAMPLE_FINDINGS[0]!, findingId: 'F02', subject: 'Dup B' },
        ],
        decisions: {
          F01: makeAcceptedDecision('F01', 1, { agreementState: 'Agreed' }),
          F02: makeAcceptedDecision('F02', 1, { agreementState: 'Agreed' }),
        },
      })
    );
    expect(hasVerifiedClientAgreement(duplicateAcceptedProject)).toBe(false);

    const duplicateNonEligibleOnlyProject = deepFreeze(
      makeProject({
        findings: [
          UI1_SAMPLE_FINDINGS[0]!,
          { ...UI1_SAMPLE_FINDINGS[1]!, findingId: 'F03' },
          { ...UI1_SAMPLE_FINDINGS[1]!, findingId: 'F03' },
        ],
        decisions: {
          F01: makeAcceptedDecision('F01', 1, { agreementState: 'Agreed' }),
          F03: createInitialSampleDecisions().F03!,
        },
      })
    );
    expect(hasVerifiedClientAgreement(duplicateNonEligibleOnlyProject)).toBe(true);
  });

  it('ignores stale or mismatched Declined/Deferred decisions while keeping conflictEvidence fail-safe', () => {
    const project = deepFreeze(
      makeProject({
        findings: [
          { ...UI1_SAMPLE_FINDINGS[0]!, findingId: 'F20', findingRevision: 2, subject: 'Stale declined' },
          { ...UI1_SAMPLE_FINDINGS[0]!, findingId: 'F21', findingRevision: 2, subject: 'Stale deferred' },
          { ...UI1_SAMPLE_FINDINGS[0]!, findingId: 'F22', findingRevision: 2, subject: 'Mismatched id' },
          { ...UI1_SAMPLE_FINDINGS[0]!, findingId: 'F23', findingRevision: 2, subject: 'Stale conflict' },
        ],
        decisions: {
          F20: makeAcceptedDecision('F20', 1, { acceptState: 'Declined' }),
          F21: makeAcceptedDecision('F21', 1, { acceptState: 'Deferred' }),
          F22: makeAcceptedDecision('OTHER', 2, { acceptState: 'Deferred' }),
          F23: makeAcceptedDecision('F23', 1, {
            acceptState: 'Pending',
            conflictEvidence: [SAMPLE_EVIDENCE],
          }),
        },
      })
    );

    const brief = formatBrief(project);
    const confirmedBlock = brief.split('Open items to confirm:')[0] ?? '';
    expect(confirmedBlock).toContain('- Stale declined: Modern website requested (freelancer)');
    expect(confirmedBlock).not.toContain('declined by freelancer');
    expect(confirmedBlock).toContain('- Stale deferred: Modern website requested (freelancer)');
    expect(confirmedBlock).toContain('- Mismatched id: Modern website requested (freelancer)');
    expect(confirmedBlock).not.toContain('Stale conflict');
    expect(brief).toContain(
      '- Stale conflict: Modern website requested (conflict to resolve; to be confirmed)'
    );
  });

  it('routes duplicate findingId entries in formatBrief to Open items without applying acceptState', () => {
    const project = deepFreeze(
      makeProject({
        findings: [
          { ...UI1_SAMPLE_FINDINGS[0]!, findingId: 'F01', subject: 'First site' },
          { ...UI1_SAMPLE_FINDINGS[0]!, findingId: 'F01', subject: 'Second site' },
          UI1_SAMPLE_FINDINGS[2]!,
        ],
        decisions: {
          F01: makeAcceptedDecision('F01', 1, { acceptState: 'Declined' }),
        },
      })
    );

    const brief = formatBrief(project);
    expect(brief).not.toContain('Confirmed requests:');
    expect(brief).not.toContain('declined by freelancer');
    expect(brief).toContain('- First site: Modern website requested (conflict to resolve; to be confirmed)');
    expect(brief).toContain('- Second site: Modern website requested (conflict to resolve; to be confirmed)');
    expect(brief).toContain('Client agreement: Unverified');
  });

  it('strips extended invisible fillers and lone UTF-16 surrogates while preserving valid ZWJ emoji and rejecting invisible-only evidence', () => {
    const invisibleOnlyCases = [
      '\u034F',
      '\u115F',
      '\u1160',
      '\u17B4',
      '\u17B5',
      '\u180E',
      '\u2800',
      '\u3164',
      '\u180E\u2800\u034F',
      '\uD800',
      '\uDC00',
      '\uDC00\uD800',
      '\uD800\u200B\uDC00',
      '\uD800\u180E\uDC00',
    ];

    for (const sample of invisibleOnlyCases) {
      expect(sanitizePublicLine(sample)).toBe('');
      expect(sanitizePublicMultiline(sample)).toBe('');
      expect(hasValidEvidenceRecord({ ...SAMPLE_EVIDENCE, quote: sample })).toBe(false);
    }

    // Preserves ZWJ family emoji and valid surrogate pairs while stripping adjacent lone surrogates and fillers
    expect(
      sanitizePublicLine(
        '\uD800\u180E\u2800\u034F\u115F\u1160\u17B4\u17B5\u3164Hello \uD83D\uDC68\u200D\uD83D\uDC69\u200D\uD83D\uDC67\u200D\uD83D\uDC66🚀🎉\uDC00'
      )
    ).toBe('Hello 👨‍👩‍👧‍👦🚀🎉');
    expect(
      sanitizePublicMultiline(
        'Line 1\u180E\u2800\u034F\n\uD800Line 2 👨‍👩‍👧‍👦🚀🎉\uDC00\u3164'
      )
    ).toBe('Line 1\nLine 2 👨‍👩‍👧‍👦🚀🎉');

    const invisibleSubjectProject = deepFreeze(
      makeProject({
        findings: [
          {
            ...UI1_SAMPLE_FINDINGS[0]!,
            findingId: 'F-invis-subj',
            subject: '\u180E\u2800\u034F\uD800',
            value: 'Valid value',
          },
        ],
        decisions: {},
      })
    );
    expect(formatBrief(invisibleSubjectProject)).toContain(
      '- Untitled item: Valid value (freelancer)'
    );
  });

  it('normalizes "Not stated in request", deduplicates "Excluded: " on resolved exclusions, deduplicates "(pending confirmation)" on reopened items, and surfaces "later release" on open/reopened findings', () => {
    const project = deepFreeze(
      makeProject({
        draftRevision: 2,
        findings: [
          {
            findingId: 'F-budget-missing',
            findingRevision: 1,
            field: 'budget',
            subject: 'Project budget',
            kind: 'budget',
            value: 'Not stated in request',
            unit: null,
            owner: 'unknown',
            release: 'unknown',
            condition: null,
            evidenceStatus: 'Missing',
            evidence: [],
            priorSupportedValue: null,
          },
          {
            findingId: 'F-payments-missing-later',
            findingRevision: 1,
            field: 'payments',
            subject: 'Payments timeline',
            kind: 'constraint',
            value: 'not stated in request',
            unit: null,
            owner: 'unknown',
            release: 'later',
            condition: null,
            evidenceStatus: 'Missing',
            evidence: [],
            priorSupportedValue: null,
          },
          {
            findingId: 'F-payments-unclear-later',
            findingRevision: 1,
            field: 'payments',
            subject: 'Payments',
            kind: 'constraint',
            value: 'Maybe add payments later.',
            unit: null,
            owner: 'unknown',
            release: 'later',
            condition: null,
            evidenceStatus: 'Unclear',
            evidence: [SAMPLE_EVIDENCE],
            priorSupportedValue: null,
          },
          {
            findingId: 'F-excl-resolved',
            findingRevision: 1,
            field: 'access',
            subject: 'Login / user accounts',
            kind: 'exclusion',
            value: 'Excluded: login/accounts',
            unit: null,
            owner: 'unknown',
            release: 'launch',
            condition: null,
            evidenceStatus: 'Confirmed',
            evidence: [SAMPLE_EVIDENCE],
            priorSupportedValue: null,
          },
          {
            findingId: 'F-excl-empty-after-prefix',
            findingRevision: 1,
            field: 'blog',
            subject: 'Blog module',
            kind: 'exclusion',
            value: 'Excluded:   ',
            unit: null,
            owner: 'unknown',
            release: 'launch',
            condition: null,
            evidenceStatus: 'Confirmed',
            evidence: [SAMPLE_EVIDENCE],
            priorSupportedValue: null,
          },
          {
            findingId: 'F-excl-conflicted',
            findingRevision: 1,
            field: 'forum',
            subject: 'Community forum',
            kind: 'exclusion',
            value: 'Excluded: forum',
            unit: null,
            owner: 'unknown',
            release: 'launch',
            condition: null,
            evidenceStatus: 'Confirmed',
            evidence: [SAMPLE_EVIDENCE],
            priorSupportedValue: null,
          },
          {
            findingId: 'F-reopen-dedup',
            findingRevision: 2,
            field: 'images',
            subject: 'Banner images',
            kind: 'deliverable',
            value: '10 banner images requested (pending confirmation)',
            unit: 'images',
            owner: 'freelancer',
            release: 'later',
            condition: null,
            evidenceStatus: 'Unclear',
            evidence: [SAMPLE_EVIDENCE],
            priorSupportedValue: '2 banner images requested',
          },
          {
            findingId: 'F-reopen-only-suffix',
            findingRevision: 2,
            field: 'pages',
            subject: 'Landing pages',
            kind: 'deliverable',
            value: '(pending confirmation)',
            unit: 'pages',
            owner: 'freelancer',
            release: 'unknown',
            condition: null,
            evidenceStatus: 'Unclear',
            evidence: [SAMPLE_EVIDENCE],
            priorSupportedValue: '5 pages',
          },
        ],
        openDecisions: [
          {
            decisionId: 'od-budget-fee',
            affectedFindingIds: ['F-budget-missing'],
            affectedFindingRevisions: { 'F-budget-missing': 1 },
            field: 'budget',
            subject: 'Budget decision',
            release: 'unknown',
            hasConflict: false,
            possibleFeeChange: true,
            sourceOrder: 1,
          },
          {
            decisionId: 'od-reopen-conflict',
            affectedFindingIds: ['F-reopen-dedup'],
            affectedFindingRevisions: { 'F-reopen-dedup': 2 },
            field: 'images',
            subject: 'Banner count conflict',
            release: 'unknown',
            hasConflict: true,
            possibleFeeChange: true,
            sourceOrder: 2,
          },
        ],
        decisions: {
          'F-excl-conflicted': makeAcceptedDecision('F-excl-conflicted', 1, {
            acceptState: 'Pending',
            conflictEvidence: [SAMPLE_EVIDENCE],
          }),
        },
      })
    );

    const brief = formatBrief(project);

    // Not stated in request normalized cleanly without redundant "missing" tag
    expect(brief).toContain(
      '- Project budget: Not provided (possible fee impact; to be confirmed)'
    );
    expect(brief).not.toContain('Not stated in request');
    expect(brief).not.toContain('(missing, possible fee impact');

    // Missing and Unclear findings with release === 'later' and no linked decision surface "later release"
    expect(brief).toContain(
      '- Payments timeline: Not provided (later release; to be confirmed)'
    );
    expect(brief).toContain(
      '- Payments: Maybe add payments later. (unclear, later release; to be confirmed)'
    );

    // Resolved exclusions strip redundant leading "Excluded: "
    expect(brief).toContain('Excluded from launch:\n- Login / user accounts: login/accounts');
    expect(brief).not.toContain('- Login / user accounts: Excluded: login/accounts');
    expect(brief).toContain('- Blog module\n');

    // Conflicted exclusion under Open items keeps "Excluded: " for clarity
    expect(brief).toContain(
      '- Community forum: Excluded: forum (at launch, conflict to resolve; to be confirmed)'
    );

    // Reopened items strip redundant trailing "(pending confirmation)" and surface "later release"
    expect(brief).toContain(
      '- Banner images: previously 2 banner images requested; proposed change: 10 banner images requested (later release, conflict to resolve, possible fee impact; to be confirmed)'
    );
    expect(brief).not.toContain('(pending confirmation)');
    expect(brief).toContain(
      '- Landing pages: previously 5 pages; proposed change pending (to be confirmed)'
    );
  });
});
