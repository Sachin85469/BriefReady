import { describe, expect, it } from 'vitest';
import {
  MAX_REQUEST_LENGTH,
  type Clause,
  type Finding,
  type OpenDecision,
  type Project,
  type ReviewDecision,
  type Snapshot,
  type Source,
} from '../contracts';
import { rankQuestions, type QuestionDecision } from '../questions/rankQuestions.ts';
import { type QuestionField } from '../questions/questionBank';
import { findOccurrenceInClause } from './sourceIndex';
import {
  compareReply,
  isBareAcknowledgement,
  parseReplyQuantity,
} from './replyCompare';
import { ALLOWED_CHECKS, type ReplyComparisonResult } from './types';

function makeSource(
  sourceId: string,
  kind: Source['kind'],
  sourceRevision: number,
  originalText: string,
): Source {
  return { sourceId, kind, sourceRevision, originalText };
}

function makeSnapshot(overrides: Partial<Snapshot> = {}): Snapshot {
  return {
    snapshotId: 'snap-1',
    projectId: 'proj-1',
    draftRevision: 1,
    sourceRevisions: { 'req-1': 1 },
    exactClientText: 'Sent brief text',
    reviewedFieldValues: {
      accessTiming: 'No login for launch',
      website: 'Website build',
    },
    decisions: [],
    copyMethod: 'manual_confirmed',
    createdAtIso: '2026-12-29T10:00:00.000Z',
    ...overrides,
  };
}

function makeFinding(overrides: Partial<Finding> & { findingId: string }): Finding {
  return {
    findingRevision: 1,
    field: 'launchScope',
    subject: 'Website build',
    kind: 'deliverable',
    value: 'website',
    unit: null,
    owner: 'freelancer',
    release: 'launch',
    condition: null,
    evidenceStatus: 'Confirmed',
    evidence: [],
    priorSupportedValue: null,
    ...overrides,
  };
}

function makeDecision(
  findingId: string,
  overrides: Partial<ReviewDecision> = {},
): ReviewDecision {
  return {
    findingId,
    reviewedRevision: 1,
    acceptState: 'Accepted',
    agreementState: 'Agreed',
    conflictEvidence: [],
    dependencyIds: [],
    ...overrides,
  };
}

function makeOpenDecision(
  decisionId: string,
  field: QuestionField,
  subject: string,
  overrides: Partial<OpenDecision> = {},
): OpenDecision {
  return {
    decisionId,
    affectedFindingIds: [],
    affectedFindingRevisions: {},
    field,
    subject,
    release: 'launch',
    hasConflict: false,
    possibleFeeChange: false,
    sourceOrder: null,
    ...overrides,
  };
}

function makeBaseProject(overrides: Partial<Project> = {}): Project {
  const reqSource = makeSource(
    'req-1',
    'request',
    1,
    'Need a website. No login for launch.',
  );
  const exclClause: Clause = {
    sourceId: 'req-1',
    sourceRevision: 1,
    clauseId: 'req-1:cl-r2-rev1',
    displayLabel: 'R2',
    start: 16,
    end: 36,
    text: 'No login for launch.',
  };
  const webClause: Clause = {
    sourceId: 'req-1',
    sourceRevision: 1,
    clauseId: 'req-1:cl-r1-rev1',
    displayLabel: 'R1',
    start: 0,
    end: 15,
    text: 'Need a website.',
  };

  const fWebsite = makeFinding({
    findingId: 'F-web-1',
    field: 'website',
    subject: 'Website build',
    kind: 'deliverable',
    value: 'website',
    evidenceStatus: 'Confirmed',
    evidence: [
      {
        sourceId: 'req-1',
        sourceRevision: 1,
        clauseId: webClause.clauseId,
        start: 7,
        end: 14,
        quote: 'website',
      },
    ],
  });

  const fExcl = makeFinding({
    findingId: 'F-excl-1',
    field: 'accessTiming',
    subject: 'Login / user accounts',
    kind: 'exclusion',
    value: 'No login for launch',
    owner: 'unknown',
    release: 'launch',
    evidenceStatus: 'Confirmed',
    evidence: [
      {
        sourceId: 'req-1',
        sourceRevision: 1,
        clauseId: exclClause.clauseId,
        start: 16,
        end: 36,
        quote: 'No login for launch.',
      },
    ],
  });

  return {
    projectId: 'proj-1',
    draftRevision: 1,
    activeRequest: reqSource,
    clauses: [webClause, exclClause],
    reply: null,
    findings: [fWebsite, fExcl],
    openDecisions: [],
    decisions: {
      'F-web-1': makeDecision('F-web-1', { acceptState: 'Accepted' }),
      'F-excl-1': makeDecision('F-excl-1', {
        acceptState: 'Pending',
        agreementState: 'Agreed',
      }),
    },
    questions: [],
    lastCopy: null,
    sentCopy: null,
    ...overrides,
  };
}

function assertEvidenceSlicesExact(
  result: ReplyComparisonResult,
  reply: Source,
): void {
  for (const clause of result.clauses) {
    expect(clause.sourceId).toBe(reply.sourceId);
    expect(clause.sourceRevision).toBe(reply.sourceRevision);
    expect(reply.originalText.slice(clause.start, clause.end)).toBe(clause.text);
  }
  for (const finding of result.findings) {
    if (finding.evidenceStatus === 'Missing') {
      expect(finding.evidence).toEqual([]);
      continue;
    }
    for (const ev of finding.evidence) {
      expect(ev.sourceId).toBe(reply.sourceId);
      expect(ev.sourceRevision).toBe(reply.sourceRevision);
      expect(reply.originalText.slice(ev.start, ev.end)).toBe(ev.quote);
    }
  }
  for (const change of result.changes) {
    if (change.evidence !== null) {
      expect(change.evidence.sourceId).toBe(reply.sourceId);
      expect(change.evidence.sourceRevision).toBe(reply.sourceRevision);
      expect(
        reply.originalText.slice(change.evidence.start, change.evidence.end),
      ).toBe(change.evidence.quote);
    }
  }
}

function deepFreeze<T>(obj: T): T {
  if (obj === null || typeof obj !== 'object') {
    return obj;
  }
  Object.freeze(obj);
  for (const value of Object.values(obj as Record<string, unknown>)) {
    if (value !== null && typeof value === 'object' && !Object.isFrozen(value)) {
      deepFreeze(value);
    }
  }
  return obj;
}

describe('isBareAcknowledgement', () => {
  it.each([
    'OK',
    'ok.',
    'Okay',
    'Sure',
    'Yes',
    'Sounds good!',
    'Thanks',
    'Thank you.',
    'Agreed',
    'Got it!',
    'Fine.',
    'Alright',
    'Great!',
    '  sounds good  ',
  ])('returns true for bare acknowledgement %j', (text) => {
    expect(isBareAcknowledgement(text)).toBe(true);
  });

  it.each([
    '',
    '   ',
    "OK, let's add login",
    "Thanks, we'll send the product shots.",
    'Yes please find two banner images.',
    'OK?',
    'Actually ten by Friday.',
    'Our office moved to Pune last week.',
  ])('returns false for non-bare text %j', (text) => {
    expect(isBareAcknowledgement(text)).toBe(false);
  });
});

describe('compareReply — baseline determination (never infers sent status)', () => {
  it('uses sent_snapshot with null warning when sentSnapshot is provided', () => {
    const sentSnapshot = makeSnapshot();
    const project = makeBaseProject({ sentCopy: sentSnapshot, lastCopy: makeSnapshot({ snapshotId: 'snap-last' }) });
    const reply = makeSource('rep-1', 'reply', 1, 'Our office moved to Pune last week.');

    const result = compareReply({ sentSnapshot, currentProject: project, reply });

    expect(result.baselineKind).toBe('sent_snapshot');
    expect(result.baselineWarning).toBeNull();
    expect(result.checksExecuted).toEqual(ALLOWED_CHECKS);
  });

  it('uses last_copy with warning when sentSnapshot is null and lastCopy exists', () => {
    const lastCopy = makeSnapshot({ snapshotId: 'snap-last', copyMethod: 'clipboard' });
    const project = makeBaseProject({ lastCopy, sentCopy: null });
    const reply = makeSource('rep-1', 'reply', 1, 'Our office moved to Pune last week.');

    const result = compareReply({ sentSnapshot: null, currentProject: project, reply });

    expect(result.baselineKind).toBe('last_copy');
    expect(result.baselineWarning).toBe(
      'No brief has been marked sent yet. Comparing against your last copied brief — confirm which version the client actually received.',
    );
  });

  it('uses no_previous_copy with warning when neither sentSnapshot nor lastCopy exists', () => {
    const project = makeBaseProject({ lastCopy: null, sentCopy: null });
    const reply = makeSource('rep-1', 'reply', 1, 'Our office moved to Pune last week.');

    const result = compareReply({ sentSnapshot: null, currentProject: project, reply });

    expect(result.baselineKind).toBe('no_previous_copy');
    expect(result.baselineWarning).toBe(
      'No previous copy or sent brief exists. Comparing against the current draft only — confirm the baseline before resolving changes.',
    );
  });

  it('never lets an unsent draft edit overwrite sentSnapshot values', () => {
    const sentSnapshot = makeSnapshot({
      reviewedFieldValues: {
        accessTiming: 'No login for launch (sent v1)',
      },
    });
    const project = makeBaseProject({
      sentCopy: sentSnapshot,
      findings: [
        makeFinding({
          findingId: 'F-web-1',
          field: 'website',
          subject: 'Website build',
          kind: 'deliverable',
          value: 'website',
        }),
        makeFinding({
          findingId: 'F-excl-1',
          field: 'accessTiming',
          subject: 'Login / user accounts',
          kind: 'exclusion',
          value: 'No login for v1 (UNSENT EDIT)',
          owner: 'unknown',
          release: 'launch',
        }),
      ],
    });
    const reply = makeSource(
      'rep-1',
      'reply',
      1,
      'Customers should sign in to see their orders.',
    );

    const result = compareReply({ sentSnapshot, currentProject: project, reply });
    const conflictChange = result.changes.find((c) => c.kind === 'conflict');

    expect(conflictChange).toBeDefined();
    expect(conflictChange?.sentValue).toBe('No login for launch (sent v1)');
    expect(conflictChange?.currentDraftValue).toBe('No login for v1 (UNSENT EDIT)');
    expect(sentSnapshot.reviewedFieldValues['accessTiming']).toBe(
      'No login for launch (sent v1)',
    );
  });
});

describe('compareReply — empty, oversized, and bare acknowledgement guards', () => {
  it('returns safe empty comparison for empty/whitespace replies', () => {
    const project = makeBaseProject({ lastCopy: makeSnapshot() });
    const reply = makeSource('rep-1', 'reply', 1, '   \n\t  ');

    const result = compareReply({ sentSnapshot: null, currentProject: project, reply });

    expect(result.baselineKind).toBe('last_copy');
    expect(result.baselineWarning).not.toBeNull();
    expect(result.clauses).toEqual([]);
    expect(result.changes).toEqual([]);
    expect(result.findings).toEqual([]);
    expect(result.updatedFindings).toEqual([]);
    expect(result.invalidatedFindingIds).toEqual([]);
    expect(result.preservedFindingIds).toEqual(['F-web-1', 'F-excl-1']);
    expect(result.checksExecuted).toEqual(ALLOWED_CHECKS);
    expect(result.isBareAcknowledgement).toBe(false);
  });

  it('returns safe empty comparison for oversized replies', () => {
    const sentSnapshot = makeSnapshot();
    const project = makeBaseProject({ sentCopy: sentSnapshot });
    const reply = makeSource(
      'rep-1',
      'reply',
      1,
      'a'.repeat(MAX_REQUEST_LENGTH + 1),
    );

    const result = compareReply({ sentSnapshot, currentProject: project, reply });

    expect(result.baselineKind).toBe('sent_snapshot');
    expect(result.baselineWarning).toBeNull();
    expect(result.clauses).toEqual([]);
    expect(result.changes).toEqual([]);
    expect(result.findings).toEqual([]);
    expect(result.preservedFindingIds).toEqual(['F-web-1', 'F-excl-1']);
    expect(result.checksExecuted).toEqual(ALLOWED_CHECKS);
    expect(result.isBareAcknowledgement).toBe(false);
  });

  it.each(['OK', 'ok.', 'Sounds good!', 'Thanks', 'Sure'])(
    'DEV-08 / AT10: treats %j as bare acknowledgement with zero resolutions',
    (ackText) => {
      const priorPurpose = makeOpenDecision(
        'd-purpose',
        'purpose',
        'Site purpose and users',
      );
      const sentSnapshot = makeSnapshot();
      const project = makeBaseProject({
        sentCopy: sentSnapshot,
        openDecisions: [priorPurpose],
      });
      const reply = makeSource('rep-1', 'reply', 1, ackText);

      const result = compareReply({ sentSnapshot, currentProject: project, reply });

      expect(result.isBareAcknowledgement).toBe(true);
      expect(result.findings).toEqual([]);
      expect(result.updatedFindings).toEqual([]);
      expect(result.invalidatedFindingIds).toEqual([]);
      expect(result.preservedFindingIds).toEqual(['F-web-1', 'F-excl-1']);
      expect(result.openDecisions).toEqual([priorPurpose]);
      expect(result.changes).toHaveLength(1);
      expect(result.changes[0]).toMatchObject({
        kind: 'unresolved',
        field: 'scope',
        subject: 'Client acknowledgement',
        sentValue: null,
        currentDraftValue: 'Open decisions remain pending',
        replyQuote: ackText.trim(),
        linkedFindingId: null,
        resolution: 'open',
      });
      assertEvidenceSlicesExact(result, reply);
    },
  );
});

describe('compareReply — all 6 rows of Contract §5', () => {
  it('Row 1 (DEV-06 / AT09): launch exclusion + sign in to see orders emits conflict AND separate orderScope', () => {
    const sentSnapshot = makeSnapshot();
    const project = makeBaseProject({ sentCopy: sentSnapshot });
    const reply = makeSource(
      'rep-1',
      'reply',
      1,
      'Customers should sign in to see their orders.',
    );

    const result = compareReply({ sentSnapshot, currentProject: project, reply });

    expect(result.isBareAcknowledgement).toBe(false);
    expect(result.invalidatedFindingIds).toEqual([]);
    expect(result.preservedFindingIds).toContain('F-web-1');
    expect(result.preservedFindingIds).toContain('F-excl-1');

    const conflictChange = result.changes.find(
      (c) => c.kind === 'conflict' && c.field === 'accessTiming',
    );
    expect(conflictChange).toBeDefined();
    expect(conflictChange?.subject).toBe('Launch login');
    expect(conflictChange?.sentValue).toBe('No login for launch');
    expect(conflictChange?.currentDraftValue).toBe('No login for launch');
    expect(conflictChange?.replyQuote).toBe(
      'Customers should sign in to see their orders.',
    );
    expect(conflictChange?.linkedFindingId).toBe('F-excl-1');
    expect(conflictChange?.resolution).toBe('open');

    const accessDecision = result.openDecisions.find(
      (d) => d.field === 'accessTiming',
    );
    expect(accessDecision).toMatchObject({
      field: 'accessTiming',
      subject: 'Launch login',
      release: 'launch',
      hasConflict: true,
      possibleFeeChange: true,
      sourceOrder: 1,
    });
    expect(accessDecision?.affectedFindingIds[0]).toBe('F-excl-1');
    expect(accessDecision?.affectedFindingIds).toHaveLength(2);

    const orderChange = result.changes.find(
      (c) => c.kind === 'added' && c.field === 'orderScope',
    );
    expect(orderChange).toBeDefined();
    expect(orderChange?.subject).toBe('Order history');
    expect(orderChange?.resolution).toBe('open');

    const orderDecision = result.openDecisions.find(
      (d) => d.field === 'orderScope',
    );
    expect(orderDecision).toMatchObject({
      field: 'orderScope',
      subject: 'Order history',
      release: 'unknown',
      hasConflict: false,
      possibleFeeChange: true,
      sourceOrder: 1,
    });

    assertEvidenceSlicesExact(result, reply);
  });

  it('Row 2 (AT06): "Still no login" preserves exclusion with zero conflicts or duplicate exclusions', () => {
    const sentSnapshot = makeSnapshot();
    const project = makeBaseProject({ sentCopy: sentSnapshot });
    const reply = makeSource('rep-1', 'reply', 1, 'Still no login');

    const result = compareReply({ sentSnapshot, currentProject: project, reply });

    expect(result.findings).toEqual([]);
    expect(result.changes).toEqual([]);
    expect(result.openDecisions).toEqual([]);
    expect(result.invalidatedFindingIds).toEqual([]);
    expect(result.preservedFindingIds).toEqual(['F-web-1', 'F-excl-1']);
    assertEvidenceSlicesExact(result, reply);
  });

  it('Row 3: "Add login at launch" emits conflict without erasing prior exclusion', () => {
    const sentSnapshot = makeSnapshot();
    const project = makeBaseProject({ sentCopy: sentSnapshot });
    const reply = makeSource('rep-1', 'reply', 1, 'Add login at launch.');

    const result = compareReply({ sentSnapshot, currentProject: project, reply });

    expect(result.preservedFindingIds).toContain('F-excl-1');
    expect(result.preservedFindingIds).toContain('F-web-1');
    expect(result.invalidatedFindingIds).toEqual([]);

    const conflictChange = result.changes.find(
      (c) => c.kind === 'conflict' && c.field === 'accessTiming',
    );
    expect(conflictChange).toBeDefined();
    expect(conflictChange?.linkedFindingId).toBe('F-excl-1');
    expect(conflictChange?.sentValue).toBe('No login for launch');
    expect(conflictChange?.replyQuote).toBe('Add login at launch.');

    const accessDecision = result.openDecisions.find(
      (d) => d.field === 'accessTiming',
    );
    expect(accessDecision).toMatchObject({
      hasConflict: true,
      possibleFeeChange: true,
      release: 'launch',
    });

    assertEvidenceSlicesExact(result, reply);
  });

  it('Row 4 (AT10): "Maybe accounts later" does NOT conflict with launch exclusion', () => {
    const sentSnapshot = makeSnapshot();
    const project = makeBaseProject({ sentCopy: sentSnapshot });
    const reply = makeSource('rep-1', 'reply', 1, 'Maybe accounts later.');

    const result = compareReply({ sentSnapshot, currentProject: project, reply });

    expect(result.invalidatedFindingIds).toEqual([]);
    expect(result.preservedFindingIds).toContain('F-excl-1');
    expect(result.openDecisions.filter((d) => d.hasConflict)).toEqual([]);
    expect(result.changes.filter((c) => c.kind === 'conflict')).toEqual([]);

    const tentative = result.findings.find((f) => f.release === 'later');
    expect(tentative).toMatchObject({
      kind: 'constraint',
      release: 'later',
      evidenceStatus: 'Unclear',
    });
    expect(tentative?.condition).toBeTruthy();

    const unresolvedChange = result.changes.find(
      (c) => c.kind === 'unresolved' && c.field === 'featureScope',
    );
    expect(unresolvedChange).toBeDefined();
    expect(unresolvedChange?.resolution).toBe('open');
    expect(unresolvedChange?.linkedFindingId).toBe(tentative?.findingId);

    assertEvidenceSlicesExact(result, reply);
  });

  it('Row 4 variant (AT10): "Possibly add login in phase 2" keeps launch exclusion intact', () => {
    const sentSnapshot = makeSnapshot();
    const project = makeBaseProject({ sentCopy: sentSnapshot });
    const reply = makeSource('rep-1', 'reply', 1, 'Possibly add login in phase 2.');

    const result = compareReply({ sentSnapshot, currentProject: project, reply });

    expect(result.openDecisions.filter((d) => d.hasConflict)).toEqual([]);
    expect(result.changes.filter((c) => c.kind === 'conflict')).toEqual([]);
    expect(result.findings[0]).toMatchObject({
      kind: 'constraint',
      release: 'later',
      evidenceStatus: 'Unclear',
    });
    assertEvidenceSlicesExact(result, reply);
  });

  it('Row 5 (DEV-07): "Actually ten by Friday." reopens 2 banners, preserves historical 2, cascades dependents, and leaves "by Friday" ambiguous', () => {
    const fWebsite = makeFinding({
      findingId: 'F-web-1',
      field: 'website',
      subject: 'Website build',
      kind: 'deliverable',
      value: 'website',
    });
    const fBanners = makeFinding({
      findingId: 'F-ban-1',
      findingRevision: 1,
      field: 'imageCount',
      subject: 'Banner images',
      kind: 'deliverable',
      value: '2 banners',
      unit: 'banners',
      owner: 'freelancer',
      release: 'launch',
      evidenceStatus: 'Confirmed',
    });
    const fDownstream = makeFinding({
      findingId: 'F-layout-1',
      findingRevision: 1,
      field: 'launchScope',
      subject: 'Homepage banner carousel',
      kind: 'deliverable',
      value: 'Carousel for 2 banners',
      owner: 'freelancer',
      release: 'launch',
    });

    const sentSnapshot = makeSnapshot({
      reviewedFieldValues: {
        'F-ban-1': '2 banners',
        website: 'website',
      },
    });
    const project = makeBaseProject({
      sentCopy: sentSnapshot,
      findings: [fWebsite, fBanners, fDownstream],
      decisions: {
        'F-web-1': makeDecision('F-web-1', { acceptState: 'Accepted' }),
        'F-ban-1': makeDecision('F-ban-1', { acceptState: 'Accepted' }),
        'F-layout-1': makeDecision('F-layout-1', {
          acceptState: 'Accepted',
          dependencyIds: ['F-ban-1'],
        }),
      },
    });

    const reply = makeSource('rep-1', 'reply', 1, 'Actually ten by Friday.');
    const result = compareReply({ sentSnapshot, currentProject: project, reply });

    expect(result.invalidatedFindingIds).toContain('F-ban-1');
    expect(result.invalidatedFindingIds).toContain('F-layout-1');
    expect(result.invalidatedFindingIds).not.toContain('F-web-1');
    expect(result.preservedFindingIds).toContain('F-web-1');

    // Updated banner finding lives in updatedFindings (not colliding inside result.findings!)
    expect(result.findings.some((f) => f.findingId === 'F-ban-1')).toBe(false);
    const updatedBanner = result.updatedFindings.find(
      (f) => f.findingId === 'F-ban-1',
    );
    expect(updatedBanner).toBeDefined();
    expect(updatedBanner?.findingRevision).toBe(2);
    expect(updatedBanner?.evidenceStatus).toBe('Unclear');
    expect(updatedBanner?.priorSupportedValue).toBe('2 banners');
    expect(updatedBanner?.value).toContain('10');

    const bannerChange = result.changes.find(
      (c) => c.field === 'imageCount' && c.kind === 'changed',
    );
    expect(bannerChange).toMatchObject({
      linkedFindingId: 'F-ban-1',
      sentValue: '2 banners',
      currentDraftValue: '2 banners',
      resolution: 'open',
    });

    const bannerDecision = result.openDecisions.find(
      (d) => d.field === 'imageCount',
    );
    expect(bannerDecision).toMatchObject({
      field: 'imageCount',
      hasConflict: true,
      possibleFeeChange: true,
    });
    expect(bannerDecision?.affectedFindingIds).toContain('F-ban-1');
    expect(bannerDecision?.affectedFindingIds).toContain('F-layout-1');

    // Ambiguous date "by Friday" never invents an exact calendar date
    const dateFinding = result.findings.find((f) => f.field === 'launchDate');
    expect(dateFinding).toBeDefined();
    expect(dateFinding?.kind).toBe('date');
    expect(dateFinding?.evidenceStatus).toBe('Unclear');
    expect(dateFinding?.value).not.toMatch(/\d{4}-\d{2}-\d{2}/);
    expect(dateFinding?.evidence[0]?.quote).toBe('by Friday');

    const dateDecision = result.openDecisions.find(
      (d) => d.field === 'launchDate',
    );
    expect(dateDecision).toMatchObject({
      field: 'launchDate',
      hasConflict: false,
      possibleFeeChange: false,
    });

    assertEvidenceSlicesExact(result, reply);
  });

  it('Row 5 variant: "Make it 8 banners by Monday" detects quantity change and ambiguous date', () => {
    const fBanners = makeFinding({
      findingId: 'F-ban-1',
      field: 'imageCount',
      subject: 'Banner images',
      kind: 'deliverable',
      value: '2 banners',
      unit: 'banners',
      owner: 'freelancer',
    });
    const sentSnapshot = makeSnapshot({
      reviewedFieldValues: { 'F-ban-1': '2 banners' },
    });
    const project = makeBaseProject({
      sentCopy: sentSnapshot,
      findings: [fBanners],
      decisions: { 'F-ban-1': makeDecision('F-ban-1') },
    });

    const reply = makeSource(
      'rep-1',
      'reply',
      1,
      'Make it 8 banners by Monday.',
    );
    const result = compareReply({ sentSnapshot, currentProject: project, reply });

    expect(result.updatedFindings[0]?.value).toContain('8');
    expect(result.updatedFindings[0]?.priorSupportedValue).toBe('2 banners');
    expect(result.invalidatedFindingIds).toEqual(['F-ban-1']);
    expect(result.findings.find((f) => f.field === 'launchDate')?.evidence[0]?.quote).toBe(
      'by Monday',
    );
    assertEvidenceSlicesExact(result, reply);
  });

  it('Row 6 (DEV-05) & full walkthrough reply: exact UTF-16 offsets, distinct A1/A2 findings, and top-3 Kalpak ranking', () => {
    const walkthroughReplyText =
      'We\u2019ll send the product shots. Please find two banner images. Customers should sign in to see their orders.';
    const reply = makeSource('rep-walk', 'reply', 1, walkthroughReplyText);

    const priorDecisions: OpenDecision[] = [
      makeOpenDecision('d-purpose', 'purpose', 'Site purpose and users'),
      makeOpenDecision('d-date', 'launchDate', 'Launch date'),
      makeOpenDecision('d-images', 'images', 'Images sourcing and licences'),
      makeOpenDecision('d-budget', 'budget', 'Project budget'),
      makeOpenDecision('d-hosting', 'hosting', 'Hosting'),
      makeOpenDecision('d-copy', 'copy', 'Final copy'),
      makeOpenDecision('d-approver', 'approver', 'Approver / sign-off'),
    ];

    const sentSnapshot = makeSnapshot();
    const project = makeBaseProject({
      sentCopy: sentSnapshot,
      openDecisions: priorDecisions,
    });

    const result = compareReply({ sentSnapshot, currentProject: project, reply });

    // Exact clause UTF-16 offsets
    expect(result.clauses).toHaveLength(3);
    expect(result.clauses[0]).toMatchObject({
      displayLabel: 'A1',
      start: 0,
      end: 29,
      text: 'We\u2019ll send the product shots.',
    });
    expect(result.clauses[1]).toMatchObject({
      displayLabel: 'A2',
      start: 30,
      end: 60,
      text: 'Please find two banner images.',
    });
    expect(result.clauses[2]).toMatchObject({
      displayLabel: 'A3',
      start: 61,
      end: 106,
      text: 'Customers should sign in to see their orders.',
    });

    // Exact "two" offset [42, 45) inside A2
    const twoEv = findOccurrenceInClause(reply, result.clauses[1]!, 'two');
    expect(twoEv).toMatchObject({ start: 42, end: 45, quote: 'two' });

    // A1 client supply finding
    const productShots = result.findings.find(
      (f) => f.subject === 'Product shots',
    );
    expect(productShots).toMatchObject({
      kind: 'asset',
      owner: 'client',
      field: 'imageSupply',
      evidenceStatus: 'Confirmed',
    });
    expect(productShots?.evidence[0]).toMatchObject({ start: 0, end: 29 });

    // A2 freelancer banner deliverable finding (distinct from Product shots!)
    const banners = result.findings.find((f) => f.subject === 'Banner images');
    expect(banners).toMatchObject({
      kind: 'deliverable',
      owner: 'freelancer',
      field: 'imageCount',
      unit: 'banners',
      value: '2 banner images requested',
      evidenceStatus: 'Confirmed',
      release: 'unknown',
    });
    expect(banners?.evidence[0]).toMatchObject({ start: 30, end: 60 });
    expect(productShots?.findingId).not.toBe(banners?.findingId);

    // Website build preserved
    expect(result.preservedFindingIds).toContain('F-web-1');
    expect(result.invalidatedFindingIds).toEqual([]);

    // Top 3 from Kalpak's rankQuestions(): accessTiming (conflict), orderScope (replyFee), purpose (purpose)
    const questionDecisions: QuestionDecision[] = result.openDecisions.map(
      (d) => ({
        decisionId: d.decisionId,
        decisionRevision: 1,
        affectedFindings: d.affectedFindingIds.map((id) => ({
          findingId: id,
          findingRevision: d.affectedFindingRevisions[id] ?? 1,
        })),
        field: d.field as QuestionField,
        subject: d.subject,
        release: d.release,
        conflict: d.hasConflict,
        possibleFeeChange: d.possibleFeeChange,
        sourceOrder: d.sourceOrder ?? undefined,
        status: 'open',
        threatenedCommitment: false,
        newInReply: d.decisionId.startsWith('d-reply-'),
      }),
    );

    const ranked = rankQuestions(questionDecisions);
    expect(ranked.slice(0, 3).map((q) => [q.field, q.priorityGroup])).toEqual([
      ['accessTiming', 'conflict'],
      ['orderScope', 'replyFee'],
      ['purpose', 'purpose'],
    ]);

    assertEvidenceSlicesExact(result, reply);
  });
});

describe('compareReply — unrelated reply, ID safety & immutability', () => {
  it('AT10: unrelated reply preserves all approvals with zero conflicts or fake tasks', () => {
    const priorPurpose = makeOpenDecision(
      'd-purpose',
      'purpose',
      'Site purpose and users',
    );
    const sentSnapshot = makeSnapshot();
    const project = makeBaseProject({
      sentCopy: sentSnapshot,
      openDecisions: [priorPurpose],
    });
    const reply = makeSource(
      'rep-1',
      'reply',
      1,
      'Our office moved to Pune last week.',
    );

    const result = compareReply({ sentSnapshot, currentProject: project, reply });

    expect(result.isBareAcknowledgement).toBe(false);
    expect(result.findings).toEqual([]);
    expect(result.updatedFindings).toEqual([]);
    expect(result.changes).toEqual([]);
    expect(result.invalidatedFindingIds).toEqual([]);
    expect(result.preservedFindingIds).toEqual(['F-web-1', 'F-excl-1']);
    expect(result.openDecisions).toEqual([priorPurpose]);
    assertEvidenceSlicesExact(result, reply);
  });

  it('generates globally unique findingIds and clauseIds safe for SUBMIT_REPLY reducer', () => {
    const collidingFinding = makeFinding({
      findingId: 'F-reply-rev1-1',
      field: 'website',
      subject: 'Existing colliding ID',
      kind: 'deliverable',
      value: 'existing',
    });
    const project = makeBaseProject({
      findings: [...makeBaseProject().findings, collidingFinding],
    });
    const reply = makeSource(
      'rep-2',
      'reply',
      1,
      'We\u2019ll send the product shots. Please find two banner images. Customers should sign in to see their orders.',
    );

    const result = compareReply({
      sentSnapshot: null,
      currentProject: project,
      reply,
    });

    const existingFindingIds = new Set(project.findings.map((f) => f.findingId));
    const existingClauseIds = new Set(project.clauses.map((c) => c.clauseId));

    for (const f of result.findings) {
      expect(existingFindingIds.has(f.findingId)).toBe(false);
    }
    expect(new Set(result.findings.map((f) => f.findingId)).size).toBe(
      result.findings.length,
    );

    for (const c of result.clauses) {
      expect(existingClauseIds.has(c.clauseId)).toBe(false);
      expect(c.sourceId).toBe(reply.sourceId);
    }
  });

  it('never mutates frozen sentSnapshot, currentProject, or reply objects', () => {
    const sentSnapshot = deepFreeze(makeSnapshot());
    const project = deepFreeze(
      makeBaseProject({
        sentCopy: sentSnapshot,
        openDecisions: [
          makeOpenDecision('d-purpose', 'purpose', 'Site purpose and users'),
        ],
      }),
    );
    const reply = deepFreeze(
      makeSource(
        'rep-1',
        'reply',
        1,
        'We\u2019ll send the product shots. Please find two banner images. Customers should sign in to see their orders.',
      ),
    );

    const result = compareReply({
      sentSnapshot,
      currentProject: project,
      reply,
    });

    expect(result.findings.length).toBeGreaterThan(0);
    assertEvidenceSlicesExact(result, reply);
  });
});

describe('compareReply — auditor regression fixes (#4, #5, #9)', () => {
  it.each([
    ['We need to provide 2 banner images.', 'Banner images', '2 banner images supplied by client'],
    ['We want to supply 2 banners.', 'Banner images', '2 banners supplied by client'],
    ['Client should supply 2 photos.', 'Client photos', '2 photos supplied by client'],
    ['We supply 2 photos.', 'Client photos', '2 photos supplied by client'],
    ['Our photographer supplies 2 stock photos.', 'Stock images', '2 stock photos supplied by client'],
    ['We will provide 2 product images.', 'Product shots', '2 product images supplied by client'],
  ])('#4: classifies %j as client asset, NOT freelancer deliverable', (text, expectedSubject, expectedValue) => {
    const project = makeBaseProject({ sentCopy: makeSnapshot() });
    const reply = makeSource('rep-reg4', 'reply', 1, text);

    const result = compareReply({
      sentSnapshot: project.sentCopy,
      currentProject: project,
      reply,
    });

    expect(result.findings.filter((f) => f.kind === 'deliverable')).toEqual([]);
    expect(result.findings).toHaveLength(1);
    expect(result.findings[0]).toMatchObject({
      kind: 'asset',
      owner: 'client',
      field: 'imageSupply',
      subject: expectedSubject,
      value: expectedValue,
      evidenceStatus: 'Confirmed',
    });
    assertEvidenceSlicesExact(result, reply);
  });

  it('#4: client-governed "We need to include 2 banner images." does not create freelancer deliverable or reopen existing banners', () => {
    const fBanners = makeFinding({
      findingId: 'F-ban-1',
      field: 'imageCount',
      subject: 'Banner images',
      kind: 'deliverable',
      value: '5 banners',
      unit: 'banners',
      owner: 'freelancer',
    });
    const project = makeBaseProject({
      sentCopy: makeSnapshot(),
      findings: [fBanners],
      decisions: { 'F-ban-1': makeDecision('F-ban-1') },
    });
    const reply = makeSource(
      'rep-reg4-gov',
      'reply',
      1,
      'We need to include 2 banner images.',
    );

    const result = compareReply({
      sentSnapshot: project.sentCopy,
      currentProject: project,
      reply,
    });

    expect(result.findings.filter((f) => f.kind === 'deliverable')).toEqual([]);
    expect(result.updatedFindings).toEqual([]);
    expect(result.invalidatedFindingIds).toEqual([]);
    assertEvidenceSlicesExact(result, reply);
  });

  it('#4: single-clause mixed reply emits BOTH client Product shots asset AND freelancer Banner images deliverable', () => {
    const project = makeBaseProject({ sentCopy: makeSnapshot() });
    const reply = makeSource(
      'rep-reg4-mixed',
      'reply',
      1,
      'We\u2019ll send the product shots and please find two banner images.',
    );

    const result = compareReply({
      sentSnapshot: project.sentCopy,
      currentProject: project,
      reply,
    });

    const productShots = result.findings.find(
      (f) => f.subject === 'Product shots' && f.owner === 'client',
    );
    const banners = result.findings.find(
      (f) => f.subject === 'Banner images' && f.owner === 'freelancer',
    );

    expect(productShots).toMatchObject({
      kind: 'asset',
      owner: 'client',
      field: 'imageSupply',
      evidenceStatus: 'Confirmed',
    });
    expect(banners).toMatchObject({
      kind: 'deliverable',
      owner: 'freelancer',
      field: 'imageCount',
      unit: 'banners',
      value: '2 banner images requested',
      evidenceStatus: 'Confirmed',
    });
    expect(productShots?.findingId).not.toBe(banners?.findingId);
    assertEvidenceSlicesExact(result, reply);
  });

  it('#5: "No problem, customers should sign in to see orders." emits AT09 conflict + orderScope', () => {
    const project = makeBaseProject({ sentCopy: makeSnapshot() });
    const reply = makeSource(
      'rep-reg5-a',
      'reply',
      1,
      'No problem, customers should sign in to see orders.',
    );

    const result = compareReply({
      sentSnapshot: project.sentCopy,
      currentProject: project,
      reply,
    });

    expect(
      result.openDecisions.find((d) => d.field === 'accessTiming' && d.hasConflict),
    ).toBeDefined();
    expect(
      result.openDecisions.find((d) => d.field === 'orderScope' && !d.hasConflict && d.possibleFeeChange),
    ).toBeDefined();
    expect(
      result.changes.find((c) => c.kind === 'conflict' && c.field === 'accessTiming'),
    ).toBeDefined();
    assertEvidenceSlicesExact(result, reply);
  });

  it('#5: "No rush, we\u2019ll send the product shots." emits client Product shots asset', () => {
    const project = makeBaseProject({ sentCopy: makeSnapshot() });
    const reply = makeSource(
      'rep-reg5-b',
      'reply',
      1,
      'No rush, we\u2019ll send the product shots.',
    );

    const result = compareReply({
      sentSnapshot: project.sentCopy,
      currentProject: project,
      reply,
    });

    expect(result.findings).toHaveLength(1);
    expect(result.findings[0]).toMatchObject({
      kind: 'asset',
      owner: 'client',
      field: 'imageSupply',
      subject: 'Product shots',
    });
    assertEvidenceSlicesExact(result, reply);
  });

  it('#5: "No worries, please find two banner images." emits freelancer Banner images deliverable', () => {
    const project = makeBaseProject({ sentCopy: makeSnapshot() });
    const reply = makeSource(
      'rep-reg5-c',
      'reply',
      1,
      'No worries, please find two banner images.',
    );

    const result = compareReply({
      sentSnapshot: project.sentCopy,
      currentProject: project,
      reply,
    });

    expect(result.findings).toHaveLength(1);
    expect(result.findings[0]).toMatchObject({
      kind: 'deliverable',
      owner: 'freelancer',
      field: 'imageCount',
      unit: 'banners',
      subject: 'Banner images',
      value: '2 banner images requested',
    });
    assertEvidenceSlicesExact(result, reply);
  });

  it('#5: "No doubt, customers should sign in to see their orders." emits AT09 conflict + orderScope', () => {
    const project = makeBaseProject({ sentCopy: makeSnapshot() });
    const reply = makeSource(
      'rep-reg5-d',
      'reply',
      1,
      'No doubt, customers should sign in to see their orders.',
    );

    const result = compareReply({
      sentSnapshot: project.sentCopy,
      currentProject: project,
      reply,
    });

    expect(
      result.openDecisions.find((d) => d.field === 'accessTiming' && d.hasConflict),
    ).toBeDefined();
    expect(
      result.openDecisions.find((d) => d.field === 'orderScope' && !d.hasConflict),
    ).toBeDefined();
    assertEvidenceSlicesExact(result, reply);
  });

  it('#5: "Maybe add login later, not at launch." preserves launch exclusion and emits tentative later constraint', () => {
    const project = makeBaseProject({ sentCopy: makeSnapshot() });
    const reply = makeSource(
      'rep-reg5-e',
      'reply',
      1,
      'Maybe add login later, not at launch.',
    );

    const result = compareReply({
      sentSnapshot: project.sentCopy,
      currentProject: project,
      reply,
    });

    expect(result.preservedFindingIds).toContain('F-excl-1');
    expect(result.invalidatedFindingIds).toEqual([]);
    expect(result.openDecisions.filter((d) => d.hasConflict)).toEqual([]);
    expect(result.changes.filter((c) => c.kind === 'conflict')).toEqual([]);

    const tentative = result.findings.find(
      (f) => f.field === 'featureScope' && f.release === 'later',
    );
    expect(tentative).toMatchObject({
      kind: 'constraint',
      release: 'later',
      evidenceStatus: 'Unclear',
    });
    expect(
      result.changes.find(
        (c) => c.kind === 'unresolved' && c.field === 'featureScope',
      ),
    ).toBeDefined();
    assertEvidenceSlicesExact(result, reply);
  });

  it('#9: parses Indian lakh/crore comma grouping without truncating to 10', () => {
    const project = makeBaseProject({ sentCopy: makeSnapshot() });
    const reply = makeSource(
      'rep-reg9-a',
      'reply',
      1,
      'We will provide 1,00,000 product images.',
    );

    const result = compareReply({
      sentSnapshot: project.sentCopy,
      currentProject: project,
      reply,
    });

    expect(result.findings).toHaveLength(1);
    expect(result.findings[0]).toMatchObject({
      kind: 'asset',
      owner: 'client',
      subject: 'Product shots',
      value: '100000 product images supplied by client',
    });
    assertEvidenceSlicesExact(result, reply);
  });

  it('#9: Indian currency amount ₹10,00,000 does not trigger banner quantity change, and "Actually 10,00,000 banners" parses 1000000', () => {
    const fBanners = makeFinding({
      findingId: 'F-ban-1',
      field: 'imageCount',
      subject: 'Banner images',
      kind: 'deliverable',
      value: '2 banners',
      unit: 'banners',
      owner: 'freelancer',
    });
    const sentSnapshot = makeSnapshot({
      reviewedFieldValues: { 'F-ban-1': '2 banners' },
    });
    const project = makeBaseProject({
      sentCopy: sentSnapshot,
      findings: [fBanners],
      decisions: { 'F-ban-1': makeDecision('F-ban-1') },
    });

    const currencyReply = makeSource(
      'rep-reg9-b',
      'reply',
      1,
      'Our budget is \u20B910,00,000 for this site.',
    );
    const currencyResult = compareReply({
      sentSnapshot,
      currentProject: project,
      reply: currencyReply,
    });
    expect(currencyResult.updatedFindings).toEqual([]);
    expect(currencyResult.invalidatedFindingIds).toEqual([]);

    const qtyReply = makeSource(
      'rep-reg9-c',
      'reply',
      1,
      'Actually 10,00,000 banners.',
    );
    const qtyResult = compareReply({
      sentSnapshot,
      currentProject: project,
      reply: qtyReply,
    });
    expect(qtyResult.updatedFindings[0]?.value).toContain('1000000');
    expect(qtyResult.updatedFindings[0]?.priorSupportedValue).toBe('2 banners');
    assertEvidenceSlicesExact(qtyResult, qtyReply);
  });
});

describe('compareReply — Wave A S4 hardening regressions', () => {
  it('unifies quantity parsing via ./quantity (document order, decimals, Indian grouping, em-dash, non-summing, date stripping)', () => {
    expect(parseReplyQuantity('two sets of 1,000 banners')).toBe(2);
    expect(parseReplyQuantity('2.5 banners')).toBe(2.5);
    expect(parseReplyQuantity('10,00,000 banners')).toBe(1000000);
    expect(parseReplyQuantity('twenty\u2014five banners')).toBe(25);
    expect(parseReplyQuantity('two three')).toBe(2);
    expect(parseReplyQuantity('2026-04-01 launch with 3 banners')).toBe(3);
    expect(parseReplyQuantity('no numbers here')).toBeNull();
    expect(parseReplyQuantity('   ')).toBeNull();
  });

  it.each([
    'Customers need accounts.',
    'Users will need logins.',
  ])('indirect access clue %j preserves both quotes and flags accessTiming conflict', (replyText) => {
    const sentSnapshot = makeSnapshot();
    const project = makeBaseProject({ sentCopy: sentSnapshot });
    const reply = makeSource('rep-indirect', 'reply', 1, replyText);

    const result = compareReply({ sentSnapshot, currentProject: project, reply });

    expect(result.preservedFindingIds).toContain('F-excl-1');
    expect(result.invalidatedFindingIds).toEqual([]);

    const conflictChange = result.changes.find(
      (c) => c.kind === 'conflict' && c.field === 'accessTiming',
    );
    expect(conflictChange).toMatchObject({
      linkedFindingId: 'F-excl-1',
      sentValue: 'No login for launch',
      currentDraftValue: 'No login for launch',
      replyQuote: replyText,
      resolution: 'open',
    });

    const accessDecision = result.openDecisions.find(
      (d) => d.field === 'accessTiming' && d.hasConflict,
    );
    expect(accessDecision).toBeDefined();
    expect(accessDecision?.affectedFindingIds).toContain('F-excl-1');
    expect(accessDecision?.affectedFindingIds).toHaveLength(2);
    expect(accessDecision?.possibleFeeChange).toBe(true);
    assertEvidenceSlicesExact(result, reply);
  });

  it('compound multi-access clause "No accounts for guests, but buyers need login at launch." catches the launch conflict', () => {
    const sentSnapshot = makeSnapshot();
    const project = makeBaseProject({ sentCopy: sentSnapshot });
    const reply = makeSource(
      'rep-compound-access',
      'reply',
      1,
      'No accounts for guests, but buyers need login at launch.',
    );

    const result = compareReply({ sentSnapshot, currentProject: project, reply });

    expect(result.preservedFindingIds).toContain('F-excl-1');
    expect(result.invalidatedFindingIds).toEqual([]);

    const conflictChange = result.changes.find(
      (c) => c.kind === 'conflict' && c.field === 'accessTiming',
    );
    expect(conflictChange).toBeDefined();
    expect(conflictChange?.linkedFindingId).toBe('F-excl-1');
    expect(conflictChange?.replyQuote).toContain('buyers need login at launch');

    const accessDecision = result.openDecisions.find(
      (d) => d.field === 'accessTiming' && d.hasConflict,
    );
    expect(accessDecision).toMatchObject({
      field: 'accessTiming',
      release: 'launch',
      hasConflict: true,
      possibleFeeChange: true,
    });
    assertEvidenceSlicesExact(result, reply);
  });

  it('flags ambiguous implicit quantity when 2+ distinct countable deliverables exist (Banner images + Website pages)', () => {
    const fBanners = makeFinding({
      findingId: 'F-ban-1',
      field: 'imageCount',
      subject: 'Banner images',
      kind: 'deliverable',
      value: '2 banners',
      unit: 'banners',
      owner: 'freelancer',
    });
    const fPages = makeFinding({
      findingId: 'F-pages-1',
      field: 'launchScope',
      subject: 'Website pages',
      kind: 'deliverable',
      value: '5 pages',
      unit: 'pages',
      owner: 'freelancer',
    });
    const project = makeBaseProject({
      sentCopy: makeSnapshot(),
      findings: [fBanners, fPages],
      decisions: {
        'F-ban-1': makeDecision('F-ban-1', { acceptState: 'Accepted' }),
        'F-pages-1': makeDecision('F-pages-1', { acceptState: 'Accepted' }),
      },
    });

    const reply = makeSource('rep-ambig-1', 'reply', 1, 'Actually ten by Friday.');
    const result = compareReply({
      sentSnapshot: project.sentCopy,
      currentProject: project,
      reply,
    });

    expect(result.updatedFindings).toEqual([]);
    expect(result.invalidatedFindingIds).toEqual([]);
    expect(result.preservedFindingIds).toContain('F-ban-1');
    expect(result.preservedFindingIds).toContain('F-pages-1');

    const ambigChange = result.changes.find(
      (c) => c.kind === 'unresolved' && c.subject === 'Ambiguous quantity revision',
    );
    expect(ambigChange).toBeDefined();
    expect(ambigChange?.linkedFindingId).toBeNull();

    const ambigDecision = result.openDecisions.find(
      (d) => d.subject === 'Ambiguous quantity revision',
    );
    expect(ambigDecision).toMatchObject({
      hasConflict: true,
      possibleFeeChange: true,
    });
    expect(ambigDecision?.affectedFindingIds).toContain('F-ban-1');
    expect(ambigDecision?.affectedFindingIds).toContain('F-pages-1');
    assertEvidenceSlicesExact(result, reply);
  });

  it('flags ambiguous implicit quantity when 2+ countable image deliverables exist', () => {
    const fHero = makeFinding({
      findingId: 'F-hero-1',
      field: 'imageCount',
      subject: 'Homepage banners',
      kind: 'deliverable',
      value: '2 banners',
      unit: 'banners',
      owner: 'freelancer',
    });
    const fPromo = makeFinding({
      findingId: 'F-promo-1',
      field: 'imageCount',
      subject: 'Promo banners',
      kind: 'deliverable',
      value: '4 banners',
      unit: 'banners',
      owner: 'freelancer',
    });
    const project = makeBaseProject({
      sentCopy: makeSnapshot(),
      findings: [fHero, fPromo],
      decisions: {
        'F-hero-1': makeDecision('F-hero-1'),
        'F-promo-1': makeDecision('F-promo-1'),
      },
    });

    const reply = makeSource('rep-ambig-2', 'reply', 1, 'Actually ten by Friday.');
    const result = compareReply({
      sentSnapshot: project.sentCopy,
      currentProject: project,
      reply,
    });

    expect(result.updatedFindings).toEqual([]);
    expect(result.invalidatedFindingIds).toEqual([]);
    const ambigDecision = result.openDecisions.find(
      (d) => d.subject === 'Ambiguous quantity revision' && d.field === 'imageCount',
    );
    expect(ambigDecision?.affectedFindingIds).toEqual(['F-hero-1', 'F-promo-1']);
    assertEvidenceSlicesExact(result, reply);
  });

  it('scopes implicit quantity revision to the revision-cue sub-clause (reversed order & mixed non-image unit)', () => {
    const fBanners = makeFinding({
      findingId: 'F-ban-1',
      field: 'imageCount',
      subject: 'Banner images',
      kind: 'deliverable',
      value: '2 banners',
      unit: 'banners',
      owner: 'freelancer',
    });
    const project = makeBaseProject({
      sentCopy: makeSnapshot({ reviewedFieldValues: { 'F-ban-1': '2 banners' } }),
      findings: [fBanners],
      decisions: { 'F-ban-1': makeDecision('F-ban-1') },
    });

    const reversedReply = makeSource(
      'rep-rev-order',
      'reply',
      1,
      'We have 2 ideas, actually make it 10.',
    );
    const reversedResult = compareReply({
      sentSnapshot: project.sentCopy,
      currentProject: project,
      reply: reversedReply,
    });
    expect(reversedResult.updatedFindings[0]?.value).toContain('10');
    expect(reversedResult.updatedFindings[0]?.findingId).toBe('F-ban-1');
    assertEvidenceSlicesExact(reversedResult, reversedReply);

    const mixedUnitReply = makeSource(
      'rep-mixed-unit',
      'reply',
      1,
      'Make it 10 instead, and we only need 5 pages.',
    );
    const mixedResult = compareReply({
      sentSnapshot: project.sentCopy,
      currentProject: project,
      reply: mixedUnitReply,
    });
    expect(mixedResult.updatedFindings[0]?.value).toContain('10');
    expect(mixedResult.updatedFindings[0]?.findingId).toBe('F-ban-1');
    assertEvidenceSlicesExact(mixedResult, mixedUnitReply);
  });

  it.each([
    'Actually 50,000 budget.',
    'Actually make it 50k budget.',
    'Actually make it 50k.',
  ])('does not misparse budget/k-suffix reply %j as an image quantity revision', (replyText) => {
    const fBanners = makeFinding({
      findingId: 'F-ban-1',
      field: 'imageCount',
      subject: 'Banner images',
      kind: 'deliverable',
      value: '2 banners',
      unit: 'banners',
      owner: 'freelancer',
    });
    const project = makeBaseProject({
      sentCopy: makeSnapshot({ reviewedFieldValues: { 'F-ban-1': '2 banners' } }),
      findings: [fBanners],
      decisions: { 'F-ban-1': makeDecision('F-ban-1') },
    });
    const reply = makeSource('rep-budget', 'reply', 1, replyText);

    const result = compareReply({
      sentSnapshot: project.sentCopy,
      currentProject: project,
      reply,
    });

    expect(result.updatedFindings).toEqual([]);
    expect(result.invalidatedFindingIds).toEqual([]);
    assertEvidenceSlicesExact(result, reply);
  });

  it('confirmed client supply supersedes prior Missing copy and images decisions while keeping licences open', () => {
    const fMissingCopy = makeFinding({
      findingId: 'F-copy-miss',
      field: 'copy',
      subject: 'Final copy',
      kind: 'asset',
      value: 'Missing copy',
      evidenceStatus: 'Missing',
    });
    const fMissingImages = makeFinding({
      findingId: 'F-img-miss',
      field: 'imageSupply',
      subject: 'Images',
      kind: 'asset',
      value: 'Missing images',
      evidenceStatus: 'Missing',
    });
    const project = makeBaseProject({
      sentCopy: makeSnapshot(),
      findings: [fMissingCopy, fMissingImages],
      openDecisions: [
        makeOpenDecision('d-copy-miss', 'copy', 'Final copy', {
          affectedFindingIds: ['F-copy-miss'],
          affectedFindingRevisions: { 'F-copy-miss': 1 },
        }),
        makeOpenDecision('d-images-miss', 'images', 'Images sourcing and licences', {
          affectedFindingIds: ['F-img-miss'],
          affectedFindingRevisions: { 'F-img-miss': 1 },
        }),
      ],
    });

    const reply = makeSource(
      'rep-supply-supersede',
      'reply',
      1,
      'We will send the copy. We will send the product shots.',
    );
    const result = compareReply({
      sentSnapshot: project.sentCopy,
      currentProject: project,
      reply,
    });

    expect(result.openDecisions.some((d) => d.decisionId === 'd-copy-miss')).toBe(false);
    expect(result.openDecisions.some((d) => d.decisionId === 'd-images-miss')).toBe(false);
    expect(result.openDecisions.some((d) => d.field === 'licences')).toBe(true);
    assertEvidenceSlicesExact(result, reply);

    // Conditional supply must NOT supersede prior Missing decisions
    const conditionalReply = makeSource(
      'rep-supply-cond',
      'reply',
      1,
      'We will send the copy if finance approves.',
    );
    const condResult = compareReply({
      sentSnapshot: project.sentCopy,
      currentProject: project,
      reply: conditionalReply,
    });
    expect(condResult.openDecisions.some((d) => d.decisionId === 'd-copy-miss')).toBe(true);
    assertEvidenceSlicesExact(condResult, conditionalReply);
  });

  it('keeps separate prior licences decision open when confirmed imageSupply supersedes Missing imageSupply', () => {
    const fMissingSupply = makeFinding({
      findingId: 'F-img-sup-miss',
      field: 'imageSupply',
      subject: 'Images',
      kind: 'asset',
      value: 'Missing images',
      evidenceStatus: 'Missing',
    });
    const project = makeBaseProject({
      sentCopy: makeSnapshot(),
      findings: [fMissingSupply],
      openDecisions: [
        makeOpenDecision('d-img-supply', 'imageSupply', 'Image supply', {
          affectedFindingIds: ['F-img-sup-miss'],
          affectedFindingRevisions: { 'F-img-sup-miss': 1 },
        }),
        makeOpenDecision('d-licences', 'licences', 'Image licences'),
      ],
    });
    const reply = makeSource('rep-img-only', 'reply', 1, 'We will provide 2 photos.');
    const result = compareReply({
      sentSnapshot: project.sentCopy,
      currentProject: project,
      reply,
    });

    expect(result.openDecisions.some((d) => d.decisionId === 'd-img-supply')).toBe(false);
    expect(result.openDecisions.some((d) => d.decisionId === 'd-licences')).toBe(true);
    assertEvidenceSlicesExact(result, reply);
  });

  it('stabilizes decisionId semantically across revisions and prepended clauses, and includes sourceId in findingId', () => {
    const project = makeBaseProject({ sentCopy: makeSnapshot() });
    const replyRev1 = makeSource(
      'rep-stable',
      'reply',
      1,
      'Customers should sign in to see their orders.',
    );
    const replyRev2 = makeSource(
      'rep-stable',
      'reply',
      2,
      'Maybe add login later. Customers should sign in to see their orders.',
    );

    const res1 = compareReply({
      sentSnapshot: project.sentCopy,
      currentProject: project,
      reply: replyRev1,
    });
    const res2 = compareReply({
      sentSnapshot: project.sentCopy,
      currentProject: project,
      reply: replyRev2,
    });

    const d1 = res1.openDecisions.find((d) => d.field === 'accessTiming');
    const d2 = res2.openDecisions.find((d) => d.field === 'accessTiming');
    expect(d1?.decisionId).toBeDefined();
    expect(d1?.decisionId.startsWith('d-reply-rep-stable-')).toBe(true);
    expect(d1?.decisionId).not.toContain('rev1');
    expect(d2?.decisionId).toBe(d1?.decisionId);

    for (const f of res1.findings) {
      expect(f.findingId).toContain('rep-stable');
    }

    // Re-comparing with prior decisionId in currentProject preserves the prior decisionId
    const priorAccessDecision = makeOpenDecision(
      'd-prior-access',
      'accessTiming',
      'Launch login',
      {
        release: 'launch',
        hasConflict: true,
        affectedFindingIds: ['F-excl-1'],
        affectedFindingRevisions: { 'F-excl-1': 1 },
      },
    );
    const projectWithPrior = makeBaseProject({
      sentCopy: makeSnapshot(),
      openDecisions: [priorAccessDecision],
    });
    const res3 = compareReply({
      sentSnapshot: projectWithPrior.sentCopy,
      currentProject: projectWithPrior,
      reply: replyRev1,
    });
    expect(res3.openDecisions.find((d) => d.field === 'accessTiming')?.decisionId).toBe(
      'd-prior-access',
    );
  });

  it('clamps oversized d-licences fallback decisionId to <= 200 chars deterministically while keeping normal IDs exact', () => {
    const makeMissingImageScenario = (decisionId: string) => {
      const fMissingImages = makeFinding({
        findingId: 'F-img-miss-long',
        field: 'imageSupply',
        subject: 'Images',
        kind: 'asset',
        value: 'Missing images',
        evidenceStatus: 'Missing',
      });
      const project = makeBaseProject({
        sentCopy: makeSnapshot(),
        findings: [fMissingImages],
        openDecisions: [
          makeOpenDecision(decisionId, 'images', 'Images sourcing and licences', {
            affectedFindingIds: ['F-img-miss-long'],
            affectedFindingRevisions: { 'F-img-miss-long': 1 },
          }),
        ],
      });
      const reply = makeSource(
        'rep-img-long-id',
        'reply',
        1,
        'We will send the product shots.',
      );
      return compareReply({
        sentSnapshot: project.sentCopy,
        currentProject: project,
        reply,
      });
    };

    const maxNormalId = 'x'.repeat(189);
    const normalRes = makeMissingImageScenario(maxNormalId);
    const normalLic = normalRes.openDecisions.find((d) => d.field === 'licences');
    expect(normalLic?.decisionId).toBe(`d-licences-${maxNormalId}`);
    expect(normalLic?.decisionId.length).toBe(200);

    const longIdA = 'a'.repeat(190) + '-one';
    const longIdB = 'a'.repeat(190) + '-two';
    const resA1 = makeMissingImageScenario(longIdA);
    const resA2 = makeMissingImageScenario(longIdA);
    const resB = makeMissingImageScenario(longIdB);

    const idA1 = resA1.openDecisions.find((d) => d.field === 'licences')?.decisionId;
    const idA2 = resA2.openDecisions.find((d) => d.field === 'licences')?.decisionId;
    const idB = resB.openDecisions.find((d) => d.field === 'licences')?.decisionId;

    expect(idA1).toBeDefined();
    expect(idA1!.startsWith('d-licences-')).toBe(true);
    expect(idA1!.length).toBeLessThanOrEqual(200);
    expect(idA1).toBe(idA2);
    expect(idB).toBeDefined();
    expect(idB!.length).toBeLessThanOrEqual(200);
    expect(idA1).not.toBe(idB);
  });
});

describe('compareReply — AT10 launchDate context gating', () => {
  it.each([
    'Thanks, I had lunch with the accountant and our office Wi-Fi is being repaired tomorrow.',
    "I'm meeting my accountant next week.",
    'The office printer will be fixed soon.',
    "I'll reply quickly after lunch.",
    'The invoice from our accountant is due tomorrow.',
    'We moved offices this week.',
    'Our laptop is being repaired tomorrow.',
    'I had lunch on 2026-01-15.',
    'Our lease expires on 15 January 2027.',
    'My sister is visiting next month.',
    "We're renovating the warehouse this weekend.",
    "Thanks for the proposal, I'll read it over this weekend.",
    "I'll get back to you soon.",
    'Talk soon.',
    'See you tomorrow.',
    'My fridge broke, I need it fixed ASAP.',
    'Our office Wi-Fi is down and we need it fixed tomorrow.',
    "The site looks good and I'll be on vacation next week.",
    "I'm meeting the accountant tomorrow and need it quickly.",
    'Can we do lunch next week?',
    "Let's do a call tomorrow.",
    'I live nearby and will drop by tomorrow.',
    'My rent payment is due tomorrow.',
    'The furniture delivery is tomorrow.',
    'Our contract renews on 01/04/2027.',
  ])('suppresses spurious launchDate for unrelated non-launch reply %j', (replyText) => {
    const priorPurpose = makeOpenDecision(
      'd-purpose',
      'purpose',
      'Site purpose and users',
    );
    const sentSnapshot = makeSnapshot();
    const project = makeBaseProject({
      sentCopy: sentSnapshot,
      openDecisions: [priorPurpose],
    });
    const reply = makeSource('rep-at10-neg', 'reply', 1, replyText);

    const result = compareReply({ sentSnapshot, currentProject: project, reply });

    expect(result.findings.filter((f) => f.field === 'launchDate')).toEqual([]);
    expect(result.changes.filter((c) => c.field === 'launchDate')).toEqual([]);
    expect(result.openDecisions.filter((d) => d.field === 'launchDate')).toEqual([]);
    expect(result.findings).toEqual([]);
    expect(result.updatedFindings).toEqual([]);
    expect(result.changes).toEqual([]);
    expect(result.invalidatedFindingIds).toEqual([]);
    expect(result.preservedFindingIds).toEqual(['F-web-1', 'F-excl-1']);
    expect(result.openDecisions).toEqual([priorPurpose]);
    assertEvidenceSlicesExact(result, reply);
  });

  it.each([
    ['Actually ten by Friday.', 'by Friday'],
    ['Launch next week.', 'next week'],
    ['Can we go live tomorrow?', 'tomorrow'],
    ['Deadline is end of month.', 'end of month'],
    ['Need it live ASAP.', 'ASAP'],
    ['Due Friday.', 'Due Friday'],
    ['Ship this Monday.', 'this Monday'],
    ['By Friday.', 'By Friday'],
    ['Next week.', 'Next week'],
    ['Can we do next week?', 'next week'],
    ['Wait, tomorrow.', 'tomorrow'],
    ['Please make it ASAP.', 'ASAP'],
    ['Finish it by next month.', 'by next month'],
    ['Publish this week.', 'this week'],
    ['Ready by Monday.', 'by Monday'],
    ['Deliver this weekend.', 'this weekend'],
    ["Let's target end of the week.", 'end of the week'],
    ['We need it quickly.', 'quickly'],
    ['Go live soon.', 'soon'],
    ['Need the banners tomorrow.', 'tomorrow'],
    ['We need the site quickly.', 'quickly'],
    ['Thanks, can we go live tomorrow?', 'tomorrow'],
  ])('preserves real relative/urgency deadline reply %j -> %j', (replyText, expectedQuote) => {
    const sentSnapshot = makeSnapshot();
    const project = makeBaseProject({ sentCopy: sentSnapshot });
    const reply = makeSource('rep-at10-pos', 'reply', 1, replyText);

    const result = compareReply({ sentSnapshot, currentProject: project, reply });

    const dateFinding = result.findings.find((f) => f.field === 'launchDate');
    expect(dateFinding).toBeDefined();
    expect(dateFinding?.kind).toBe('date');
    expect(dateFinding?.evidenceStatus).toBe('Unclear');
    expect(dateFinding?.evidence[0]?.quote).toBe(expectedQuote);

    const dateChange = result.changes.find((c) => c.field === 'launchDate');
    expect(dateChange).toBeDefined();
    expect(dateChange?.replyQuote).toBe(expectedQuote);

    const dateDecision = result.openDecisions.find((d) => d.field === 'launchDate');
    expect(dateDecision).toMatchObject({
      field: 'launchDate',
      release: 'launch',
      hasConflict: false,
      possibleFeeChange: false,
    });
    assertEvidenceSlicesExact(result, reply);
  });

  it.each([
    ['Launch on May 15, 2026.', 'May 15, 2026'],
    ['May 15, 2026 works for us.', 'May 15, 2026'],
    ['2026-05-01.', '2026-05-01'],
  ])('preserves real explicit launch date reply %j -> %j', (replyText, expectedQuote) => {
    const sentSnapshot = makeSnapshot();
    const project = makeBaseProject({ sentCopy: sentSnapshot });
    const reply = makeSource('rep-at10-exp', 'reply', 1, replyText);

    const result = compareReply({ sentSnapshot, currentProject: project, reply });

    const dateFinding = result.findings.find((f) => f.field === 'launchDate');
    expect(dateFinding).toBeDefined();
    expect(dateFinding?.kind).toBe('date');
    expect(dateFinding?.evidenceStatus).toBe('Confirmed');
    expect(dateFinding?.value).toBe(expectedQuote);
    expect(dateFinding?.evidence[0]?.quote).toBe(expectedQuote);

    const dateChange = result.changes.find((c) => c.field === 'launchDate');
    expect(dateChange).toBeDefined();
    expect(dateChange?.replyQuote).toBe(expectedQuote);
    assertEvidenceSlicesExact(result, reply);
  });

  it.each([
    ['Launch next week; office Wi-Fi is out tomorrow.', 'next week'],
    ['Our office Wi-Fi is out tomorrow, but can we launch next week?', 'next week'],
    ['Our office Wi-Fi is out tomorrow, and launch is next week.', 'next week'],
    ['Our accountant approved the budget, and we need the site live tomorrow.', 'tomorrow'],
    ['I had lunch on 2026-01-15, launch is 2026-05-01.', '2026-05-01'],
    ['We have an office party tomorrow — please make it ASAP for the site.', 'ASAP'],
  ])('selects only the real launch date in mixed reply %j -> %j', (replyText, expectedQuote) => {
    const sentSnapshot = makeSnapshot();
    const project = makeBaseProject({ sentCopy: sentSnapshot });
    const reply = makeSource('rep-at10-mix', 'reply', 1, replyText);

    const result = compareReply({ sentSnapshot, currentProject: project, reply });

    const dateFindings = result.findings.filter((f) => f.field === 'launchDate');
    expect(dateFindings).toHaveLength(1);
    expect(dateFindings[0]?.evidence[0]?.quote).toBe(expectedQuote);

    const dateChanges = result.changes.filter((c) => c.field === 'launchDate');
    expect(dateChanges).toHaveLength(1);
    expect(dateChanges[0]?.replyQuote).toBe(expectedQuote);
    assertEvidenceSlicesExact(result, reply);
  });
});
