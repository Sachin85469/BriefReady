import { describe, expect, it } from 'vitest';
import {
  MAX_REQUEST_LENGTH,
  SAMPLE_CLAUSES,
  SAMPLE_SOURCE,
  SAMPLE_SOURCE_ID,
  type Clause,
  type Finding,
  type OpenDecision,
  type Project,
  type Question,
  type ReviewDecision,
  type Snapshot,
  type Source,
} from '../contracts';
import {
  MAX_RECOVERY_FILE_BYTES,
  MAX_RECOVERY_ID_LENGTH,
  MAX_RECOVERY_QUESTION_ID_LENGTH,
  RECOVERY_SCHEMA_VERSION,
  createRecoveryAdapter,
  recoveryAdapter,
  serializePublicProject,
  validateAndParseImport,
  validateAndParseImportDetailed,
  type SavedProjectEnvelope,
} from './index';

function deepFreeze<T>(value: T): T {
  if (value !== null && typeof value === 'object') {
    Object.freeze(value);
    for (const key of Object.getOwnPropertyNames(value)) {
      const desc = Object.getOwnPropertyDescriptor(value, key);
      if (desc && 'value' in desc) {
        deepFreeze(desc.value);
      }
    }
  }
  return value;
}

const REPLY_SOURCE: Source = {
  sourceId: 'src-reply-1',
  kind: 'reply',
  sourceRevision: 1,
  originalText: 'Please add banner images for launch.',
};

const REPLY_CLAUSE: Clause = {
  sourceId: REPLY_SOURCE.sourceId,
  sourceRevision: 1,
  clauseId: 'cl-rep-1',
  displayLabel: 'Reply 1',
  start: 0,
  end: REPLY_SOURCE.originalText.length,
  text: REPLY_SOURCE.originalText,
};

function createCleanFullProject(): Project {
  const findings: readonly Finding[] = [
    {
      findingId: 'F01',
      findingRevision: 2,
      field: 'website',
      subject: 'Website build',
      kind: 'deliverable',
      value: 'Modern website requested',
      unit: 'website',
      owner: 'freelancer',
      release: 'launch',
      condition: null,
      evidenceStatus: 'Confirmed',
      evidence: [
        {
          sourceId: SAMPLE_SOURCE_ID,
          sourceRevision: 1,
          clauseId: 'cl-r1-1',
          start: 0,
          end: 30,
          quote: 'We need a modern site quickly.',
        },
      ],
      priorSupportedValue: 'Basic landing page',
    },
    {
      findingId: 'F03',
      findingRevision: 1,
      field: 'access',
      subject: 'Launch login',
      kind: 'exclusion',
      value: 'No login for launch',
      unit: null,
      owner: 'unknown',
      release: 'launch',
      condition: null,
      evidenceStatus: 'Confirmed',
      evidence: [
        {
          sourceId: SAMPLE_SOURCE_ID,
          sourceRevision: 1,
          clauseId: 'cl-r4-1',
          start: 101,
          end: 121,
          quote: 'No login for launch.',
        },
      ],
      priorSupportedValue: null,
    },
    {
      findingId: 'F04',
      findingRevision: 1,
      field: 'budget',
      subject: 'Project budget',
      kind: 'budget',
      value: 'Not provided',
      unit: null,
      owner: 'unknown',
      release: 'unknown',
      condition: null,
      evidenceStatus: 'Missing',
      evidence: [],
      priorSupportedValue: null,
    },
    {
      findingId: 'F05',
      findingRevision: 1,
      field: 'images',
      subject: 'Banner images',
      kind: 'deliverable',
      value: 'Add banner images for launch',
      unit: 'set',
      owner: 'freelancer',
      release: 'launch',
      condition: null,
      evidenceStatus: 'Unclear',
      evidence: [
        {
          sourceId: REPLY_SOURCE.sourceId,
          sourceRevision: 1,
          clauseId: 'cl-rep-1',
          start: 11,
          end: 24,
          quote: 'banner images',
        },
      ],
      priorSupportedValue: null,
    },
  ];

  const openDecisions: readonly OpenDecision[] = [
    {
      decisionId: 'OD-01',
      affectedFindingIds: ['F01', 'F05'],
      affectedFindingRevisions: { F01: 2, F05: 1 },
      field: 'images',
      subject: 'Banner image scope',
      release: 'launch',
      hasConflict: true,
      possibleFeeChange: true,
      sourceOrder: 0,
    },
    {
      decisionId: 'OD-02',
      affectedFindingIds: ['F04'],
      affectedFindingRevisions: { F04: 1 },
      field: 'budget',
      subject: 'Project budget',
      release: 'unknown',
      hasConflict: false,
      possibleFeeChange: false,
      sourceOrder: 1,
    },
  ];

  const decisions: Readonly<Record<string, ReviewDecision>> = {
    F01: {
      findingId: 'F01',
      reviewedRevision: 2,
      acceptState: 'Accepted',
      agreementState: 'Unverified',
      conflictEvidence: [
        {
          sourceId: REPLY_SOURCE.sourceId,
          sourceRevision: 1,
          clauseId: 'cl-rep-1',
          start: 0,
          end: 36,
          quote: 'Please add banner images for launch.',
        },
      ],
      dependencyIds: ['F03'],
    },
    F03: {
      findingId: 'F03',
      reviewedRevision: 1,
      acceptState: 'Pending',
      agreementState: 'Agreed',
      conflictEvidence: [],
      dependencyIds: [],
    },
    F04: {
      findingId: 'F04',
      reviewedRevision: 1,
      acceptState: 'Deferred',
      agreementState: 'Unverified',
      conflictEvidence: [],
      dependencyIds: [],
    },
    F05: {
      findingId: 'F05',
      reviewedRevision: 1,
      acceptState: 'Pending',
      agreementState: 'Unverified',
      conflictEvidence: [],
      dependencyIds: ['F01'],
    },
  };

  // Deliberately non-alphabetical order to assert custom ordering is preserved.
  const questions: readonly Question[] = [
    {
      questionId: 'Q-zeta',
      affectedDecisionIds: ['OD-01'],
      release: 'launch',
      priorityGroup: 'conflict',
      wording: 'Are banner images included in the launch fee?',
      selected: true,
      reviewedRevision: 3,
    },
    {
      questionId: 'Q-alpha',
      affectedDecisionIds: ['OD-02'],
      release: 'unknown',
      priorityGroup: 'missing',
      wording: 'What budget range do you have in mind?',
      selected: false,
      reviewedRevision: 2,
    },
    {
      questionId: 'Q-mid',
      affectedDecisionIds: ['OD-01', 'OD-02'],
      release: 'later',
      priorityGroup: 'scope',
      wording: 'Should payments wait until after launch?',
      selected: true,
      reviewedRevision: 3,
    },
  ];

  const sentCopy: Snapshot = {
    snapshotId: 'snap-sent-1',
    projectId: 'proj-at21',
    draftRevision: 1,
    sourceRevisions: { [SAMPLE_SOURCE_ID]: 1 },
    exactClientText: 'Draft 1 sent message: Confirm website scope.',
    reviewedFieldValues: { website: 'Modern website requested' },
    decisions: [
      {
        findingId: 'F01',
        reviewedRevision: 1,
        acceptState: 'Accepted',
        agreementState: 'Unverified',
        conflictEvidence: [],
        dependencyIds: [],
      },
    ],
    copyMethod: 'manual_confirmed',
    createdAtIso: '2026-12-28T10:00:00.000Z',
  };

  const lastCopy: Snapshot = {
    snapshotId: 'snap-last-3',
    projectId: 'proj-at21',
    draftRevision: 3,
    sourceRevisions: {
      [SAMPLE_SOURCE_ID]: 1,
      [REPLY_SOURCE.sourceId]: 1,
    },
    exactClientText: 'Draft 3 copied message: Confirm banner images and budget.',
    reviewedFieldValues: {
      website: 'Modern website requested',
      images: 'Add banner images for launch',
    },
    decisions: [
      {
        findingId: 'F01',
        reviewedRevision: 2,
        acceptState: 'Accepted',
        agreementState: 'Unverified',
        conflictEvidence: [],
        dependencyIds: ['F03'],
      },
      {
        findingId: 'F05',
        reviewedRevision: 1,
        acceptState: 'Pending',
        agreementState: 'Unverified',
        conflictEvidence: [],
        dependencyIds: ['F01'],
      },
    ],
    copyMethod: 'clipboard',
    createdAtIso: '2026-12-29T18:30:00.000Z',
  };

  return {
    projectId: 'proj-at21',
    draftRevision: 3,
    activeRequest: SAMPLE_SOURCE,
    clauses: [...SAMPLE_CLAUSES, REPLY_CLAUSE],
    reply: REPLY_SOURCE,
    findings,
    openDecisions,
    decisions,
    questions,
    lastCopy,
    sentCopy,
  };
}

function createValidEnvelope(project = createCleanFullProject()): SavedProjectEnvelope {
  return JSON.parse(
    serializePublicProject(project, {
      exportedAtIso: '2026-12-29T19:00:00.000Z',
      callCounts: { localReviews: 4, aiAttempts: 2 },
    })
  ) as SavedProjectEnvelope;
}

describe('recovery module — AT21 round-trip and strict privacy allowlist', () => {
  it('round-trips full public state, distinct snapshots, history, and custom question order while stripping private runtime markers', () => {
    const cleanProject = createCleanFullProject();
    const pollutedProject = JSON.parse(JSON.stringify(cleanProject)) as Record<
      string,
      unknown
    >;

    // Inject forbidden/private runtime markers across every nesting level.
    pollutedProject['privateNotes'] = 'PRIVATE-47';
    pollutedProject['maskMap'] = { '[contact]': 'alice@example.com' };
    pollutedProject['apiConsentGranted'] = true;
    pollutedProject['activeAiRequest'] = { requestId: 'req-live-1' };
    pollutedProject['apiKey'] = 'secret-123';
    pollutedProject['pendingSuggestions'] = [{ suggestionId: 's-1' }];

    const findings = pollutedProject['findings'] as Array<Record<string, unknown>>;
    findings[0]!['rankingReason'] = 'INTERNAL-82';
    findings[0]!['privateNotes'] = 'PRIVATE-47';

    const decisions = pollutedProject['decisions'] as Record<string, unknown>;
    (decisions['F01'] as Record<string, unknown>)['rankingReason'] = 'INTERNAL-82';
    (decisions['F01'] as Record<string, unknown>)['privateNotes'] = 'PRIVATE-47';
    decisions['privateNotes'] = { leaked: 'PRIVATE-47' };
    Object.defineProperty(decisions, '__proto__', {
      value: { polluted: true },
      enumerable: true,
      configurable: true,
    });

    const openDecisions = pollutedProject['openDecisions'] as Array<
      Record<string, unknown>
    >;
    (openDecisions[0]!['affectedFindingRevisions'] as Record<string, number>)[
      'apiKey'
    ] = 99;

    const questions = pollutedProject['questions'] as Array<Record<string, unknown>>;
    questions[0]!['rankingExplanation'] = 'INTERNAL-82';

    const lastCopy = pollutedProject['lastCopy'] as Record<string, unknown>;
    lastCopy['internalNotes'] = 'PRIVATE-47';
    (lastCopy['reviewedFieldValues'] as Record<string, string>)['secret'] =
      'top-secret';
    (lastCopy['sourceRevisions'] as Record<string, number>)['maskMap'] = 1;

    deepFreeze(pollutedProject);

    const serialized = serializePublicProject(
      pollutedProject as unknown as Project,
      {
        exportedAtIso: '2026-12-29T19:00:00.000Z',
        callCounts: { localReviews: 4, aiAttempts: 2 },
      }
    );

    const forbiddenFragments = [
      'PRIVATE-47',
      'INTERNAL-82',
      'privateNotes',
      'rankingReason',
      'rankingExplanation',
      'internalNotes',
      'maskMap',
      'alice@example.com',
      'apiConsentGranted',
      'activeAiRequest',
      'pendingSuggestions',
      'apiKey',
      'secret-123',
      'top-secret',
      '"__proto__"',
    ];
    for (const fragment of forbiddenFragments) {
      expect(serialized).not.toContain(fragment);
    }

    const result = validateAndParseImportDetailed(serialized);
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.issues).toEqual([]);
    expect(result.project).toEqual(cleanProject);

    // Distinct snapshots preserved separately.
    expect(result.project.lastCopy).not.toEqual(result.project.sentCopy);
    expect(result.project.lastCopy?.snapshotId).toBe('snap-last-3');
    expect(result.project.lastCopy?.draftRevision).toBe(3);
    expect(result.project.lastCopy?.copyMethod).toBe('clipboard');
    expect(result.project.sentCopy?.snapshotId).toBe('snap-sent-1');
    expect(result.project.sentCopy?.draftRevision).toBe(1);
    expect(result.project.sentCopy?.copyMethod).toBe('manual_confirmed');

    // Accepted + Unverified and Missing + empty evidence preserved.
    expect(result.project.decisions['F01']?.acceptState).toBe('Accepted');
    expect(result.project.decisions['F01']?.agreementState).toBe('Unverified');
    const missingFinding = result.project.findings.find(
      (f) => f.findingId === 'F04'
    );
    expect(missingFinding?.evidenceStatus).toBe('Missing');
    expect(missingFinding?.evidence).toEqual([]);

    // Custom question ordering preserved verbatim.
    expect(result.project.questions.map((q) => q.questionId)).toEqual([
      'Q-zeta',
      'Q-alpha',
      'Q-mid',
    ]);
    expect(result.project.questions.map((q) => q.selected)).toEqual([
      true,
      false,
      true,
    ]);

    // Metadata invariants.
    expect(result.metadata).toEqual({
      formatVersion: RECOVERY_SCHEMA_VERSION,
      exportedAtIso: '2026-12-29T19:00:00.000Z',
      requiresFreshReview: true,
      requiresFreshPermission: true,
      callCounts: {
        localReviews: 4,
        aiAttempts: 2,
        trustedForCostLimit: false,
      },
      history: [
        {
          findingId: 'F01',
          findingRevision: 2,
          priorSupportedValue: 'Basic landing page',
          currentValue: 'Modern website requested',
        },
      ],
    });
  });

  it('always forces trustedForCostLimit to false and sanitizes bad serialize callCounts', () => {
    const project = deepFreeze(createCleanFullProject());
    const serialized = serializePublicProject(project, {
      exportedAtIso: '2026-12-29T19:00:00.000Z',
      callCounts: { localReviews: -3, aiAttempts: 1.5 },
    });
    const parsed = JSON.parse(serialized) as Record<string, unknown>;
    const counts = parsed['callCounts'] as Record<string, unknown>;
    expect(counts).toEqual({
      localReviews: 0,
      aiAttempts: 0,
      trustedForCostLimit: false,
    });

    // Tamper trustedForCostLimit to true in raw JSON and verify import forces false.
    counts['trustedForCostLimit'] = true;
    const imported = validateAndParseImportDetailed(JSON.stringify(parsed));
    expect(imported.ok).toBe(true);
    if (!imported.ok) return;
    expect(imported.metadata.callCounts.trustedForCostLimit).toBe(false);
  });

  it('works cleanly through recoveryAdapter and createRecoveryAdapter()', () => {
    expect(recoveryAdapter.available).toBe(true);
    const custom = createRecoveryAdapter();
    expect(custom.available).toBe(true);

    const project = deepFreeze(createCleanFullProject());
    const raw = recoveryAdapter.serializePublicProject(project);
    const okResult = recoveryAdapter.validateAndParseImport(raw);
    expect(okResult.ok).toBe(true);
    expect(okResult.project).toEqual(project);

    const badResult = recoveryAdapter.validateAndParseImport('{"bad":true}');
    expect(badResult.ok).toBe(false);
    expect(badResult.error).toBeTruthy();
  });
});

describe('recovery module — AT22 untrusted import rejection vectors', () => {
  it('rejects non-string, empty, and whitespace-only inputs', () => {
    expect(validateAndParseImportDetailed(null as unknown as string).ok).toBe(
      false
    );
    expect(validateAndParseImportDetailed('').ok).toBe(false);
    expect(validateAndParseImportDetailed('   \n\t  ').ok).toBe(false);
  });

  it('rejects oversized ASCII and multi-byte UTF-8 payloads (> 1,000,000 bytes)', () => {
    const asciiTooBig = 'a'.repeat(MAX_RECOVERY_FILE_BYTES + 1);
    const asciiRes = validateAndParseImportDetailed(asciiTooBig);
    expect(asciiRes.ok).toBe(false);
    if (!asciiRes.ok) {
      expect(asciiRes.issues[0]?.code).toBe('file_too_large');
    }

    // '₹' is 1 UTF-16 code unit / JS char, but 3 UTF-8 bytes.
    const rupeeCount = 350_000;
    const multiByte = '₹'.repeat(rupeeCount);
    expect(multiByte.length).toBeLessThan(MAX_RECOVERY_FILE_BYTES);
    expect(new TextEncoder().encode(multiByte).byteLength).toBeGreaterThan(
      MAX_RECOVERY_FILE_BYTES
    );

    const multiByteRes = validateAndParseImportDetailed(multiByte);
    expect(multiByteRes.ok).toBe(false);
    if (!multiByteRes.ok) {
      expect(multiByteRes.issues[0]?.code).toBe('file_too_large');
    }
  });

  it('rejects corrupt JSON, array roots, and primitive roots', () => {
    for (const raw of ['{broken', '[]', '"text"', '42', 'null', 'true']) {
      const res = validateAndParseImportDetailed(raw);
      expect(res.ok).toBe(false);
    }
  });

  it('rejects wrong formatVersion and missing/false fresh review or permission flags', () => {
    const badVersion = createValidEnvelope() as unknown as Record<string, unknown>;
    badVersion['formatVersion'] = 'briefready.project.v99';
    expect(validateAndParseImportDetailed(JSON.stringify(badVersion)).ok).toBe(
      false
    );

    for (const flag of ['requiresFreshReview', 'requiresFreshPermission']) {
      const missingFlag = createValidEnvelope() as unknown as Record<
        string,
        unknown
      >;
      delete missingFlag[flag];
      expect(validateAndParseImportDetailed(JSON.stringify(missingFlag)).ok).toBe(
        false
      );

      const falseFlag = createValidEnvelope() as unknown as Record<
        string,
        unknown
      >;
      falseFlag[flag] = false;
      expect(validateAndParseImportDetailed(JSON.stringify(falseFlag)).ok).toBe(
        false
      );
    }
  });

  it('rejects prototype pollution keys (__proto__, constructor, prototype) without polluting Object.prototype', () => {
    const topLevelProto =
      '{"__proto__":{"polluted":true},"formatVersion":"briefready.project.v1"}';
    const res1 = validateAndParseImportDetailed(topLevelProto);
    expect(res1.ok).toBe(false);
    if (!res1.ok) {
      expect(res1.issues[0]?.code).toBe('prototype_pollution_key');
    }
    expect(({} as Record<string, unknown>)['polluted']).toBeUndefined();

    const env = createValidEnvelope();
    const baseJson = JSON.stringify(env);

    const nestedProto = baseJson.replace(
      '"decisions":{',
      '"decisions":{"__proto__":{"polluted":true},'
    );
    expect(nestedProto).not.toBe(baseJson);
    const res2 = validateAndParseImportDetailed(nestedProto);
    expect(res2.ok).toBe(false);
    if (!res2.ok) {
      expect(res2.issues[0]?.code).toBe('prototype_pollution_key');
    }
    expect(({} as Record<string, unknown>)['polluted']).toBeUndefined();

    const constructorPayload = baseJson.replace(
      '"F01":{',
      '"constructor":{"prototype":{"polluted":true}},"F01":{'
    );
    expect(constructorPayload).not.toBe(baseJson);
    const res3 = validateAndParseImportDetailed(constructorPayload);
    expect(res3.ok).toBe(false);
    if (!res3.ok) {
      expect(res3.issues[0]?.code).toBe('prototype_pollution_key');
    }
    expect(({} as Record<string, unknown>)['polluted']).toBeUndefined();

    const prototypeKey = baseJson.replace(
      '"reviewedFieldValues":{',
      '"reviewedFieldValues":{"prototype":"bad",'
    );
    expect(prototypeKey).not.toBe(baseJson);
    const res4 = validateAndParseImportDetailed(prototypeKey);
    expect(res4.ok).toBe(false);
    if (!res4.ok) {
      expect(res4.issues[0]?.code).toBe('prototype_pollution_key');
    }
  });

  it('rejects forbidden private/sensitive keys anywhere and never echoes their values', () => {
    const forbiddenKeys = [
      'privateNotes',
      'PRIVATE_NOTES',
      'rankingReason',
      'rankingExplanation',
      'internalNotes',
      'maskMap',
      'maskedPreviewText',
      'apiConsentGranted',
      'permissionState',
      'activeAiRequest',
      'pendingSuggestions',
      'apiKey',
      'api_key',
      'secret',
      'token',
      'password',
      'credentials',
    ];
    const secretValue = 'DO-NOT-ECHO-VALUE-999';

    for (const key of forbiddenKeys) {
      const env = createValidEnvelope() as unknown as Record<string, unknown>;
      const project = env['project'] as Record<string, unknown>;
      project[key] = secretValue;
      const res = validateAndParseImportDetailed(JSON.stringify(env));
      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.issues[0]?.code).toBe('forbidden_key');
        expect(res.error).not.toContain(secretValue);
        for (const issue of res.issues) {
          expect(issue.message).not.toContain(secretValue);
        }
      }
    }
  });

  it('rejects broken clauseId, tampered evidence quote, tampered clause text, and evidence outside clause', () => {
    const brokenClause = createValidEnvelope();
    const mut1 = JSON.parse(JSON.stringify(brokenClause)) as Record<
      string,
      unknown
    >;
    const f1 = ((mut1['project'] as Record<string, unknown>)['findings'] as Array<
      Record<string, unknown>
    >)[0]!;
    (f1['evidence'] as Array<Record<string, unknown>>)[0]!['clauseId'] =
      'cl-missing';
    expect(validateAndParseImportDetailed(JSON.stringify(mut1)).ok).toBe(false);

    const mut2 = JSON.parse(JSON.stringify(brokenClause)) as Record<
      string,
      unknown
    >;
    const f2 = ((mut2['project'] as Record<string, unknown>)['findings'] as Array<
      Record<string, unknown>
    >)[0]!;
    (f2['evidence'] as Array<Record<string, unknown>>)[0]!['quote'] =
      'Tampered quote text';
    expect(validateAndParseImportDetailed(JSON.stringify(mut2)).ok).toBe(false);

    const mut3 = JSON.parse(JSON.stringify(brokenClause)) as Record<
      string,
      unknown
    >;
    ((mut3['project'] as Record<string, unknown>)['clauses'] as Array<
      Record<string, unknown>
    >)[0]!['text'] = 'Tampered clause text';
    expect(validateAndParseImportDetailed(JSON.stringify(mut3)).ok).toBe(false);

    // Evidence range spans beyond parent clause cl-r1-1 [0, 30).
    const mut4 = JSON.parse(JSON.stringify(brokenClause)) as Record<
      string,
      unknown
    >;
    const ev4 = (((mut4['project'] as Record<string, unknown>)['findings'] as Array<
      Record<string, unknown>
    >)[0]!['evidence'] as Array<Record<string, unknown>>)[0]!;
    ev4['start'] = 0;
    ev4['end'] = 40;
    ev4['quote'] = SAMPLE_SOURCE.originalText.slice(0, 40);
    const res4 = validateAndParseImportDetailed(JSON.stringify(mut4));
    expect(res4.ok).toBe(false);
    if (!res4.ok) {
      expect(res4.issues.some((i) => i.code === 'evidence_outside_clause')).toBe(
        true
      );
    }
  });

  it('rejects UTF-16 surrogate pair bisection in clause and evidence offsets', () => {
    const emojiText = 'Launch 🚀 site';
    // '🚀' spans UTF-16 indices [7, 9). Index 8 splits the surrogate pair.
    const emojiSource: Source = {
      sourceId: 'src-emoji',
      kind: 'request',
      sourceRevision: 1,
      originalText: emojiText,
    };
    const validEmojiProject: Project = {
      projectId: 'proj-emoji',
      draftRevision: 1,
      activeRequest: emojiSource,
      clauses: [
        {
          sourceId: emojiSource.sourceId,
          sourceRevision: 1,
          clauseId: 'cl-emoji',
          displayLabel: 'R1',
          start: 0,
          end: emojiText.length,
          text: emojiText,
        },
      ],
      reply: null,
      findings: [
        {
          findingId: 'F-emoji',
          findingRevision: 1,
          field: 'launch',
          subject: 'Launch',
          kind: 'deliverable',
          value: 'Launch site',
          unit: null,
          owner: 'freelancer',
          release: 'launch',
          condition: null,
          evidenceStatus: 'Confirmed',
          evidence: [
            {
              sourceId: emojiSource.sourceId,
              sourceRevision: 1,
              clauseId: 'cl-emoji',
              start: 7,
              end: 9,
              quote: '🚀',
            },
          ],
          priorSupportedValue: null,
        },
      ],
      openDecisions: [],
      decisions: {},
      questions: [],
      lastCopy: null,
      sentCopy: null,
    };

    const validRaw = serializePublicProject(validEmojiProject);
    expect(validateAndParseImportDetailed(validRaw).ok).toBe(true);

    // Bisect evidence end at index 8.
    const badEv = JSON.parse(validRaw) as Record<string, unknown>;
    const ev = (((badEv['project'] as Record<string, unknown>)['findings'] as Array<
      Record<string, unknown>
    >)[0]!['evidence'] as Array<Record<string, unknown>>)[0]!;
    ev['start'] = 7;
    ev['end'] = 8;
    ev['quote'] = emojiText.slice(7, 8);
    const badEvRes = validateAndParseImportDetailed(JSON.stringify(badEv));
    expect(badEvRes.ok).toBe(false);
    if (!badEvRes.ok) {
      expect(
        badEvRes.issues.some((i) => i.code === 'surrogate_pair_bisection')
      ).toBe(true);
    }

    // Bisect clause start at index 8.
    const badClause = JSON.parse(validRaw) as Record<string, unknown>;
    const cl = ((badClause['project'] as Record<string, unknown>)['clauses'] as Array<
      Record<string, unknown>
    >)[0]!;
    cl['start'] = 8;
    cl['end'] = emojiText.length;
    cl['text'] = emojiText.slice(8);
    const badClauseRes = validateAndParseImportDetailed(
      JSON.stringify(badClause)
    );
    expect(badClauseRes.ok).toBe(false);
    if (!badClauseRes.ok) {
      expect(
        badClauseRes.issues.some((i) => i.code === 'surrogate_pair_bisection')
      ).toBe(true);
    }
  });

  it('rejects Missing findings with invented evidence (AT04 invariant)', () => {
    const env = createValidEnvelope() as unknown as Record<string, unknown>;
    const findings = (env['project'] as Record<string, unknown>)['findings'] as Array<
      Record<string, unknown>
    >;
    const f04 = findings.find((f) => f['findingId'] === 'F04')!;
    f04['evidence'] = [
      {
        sourceId: SAMPLE_SOURCE_ID,
        sourceRevision: 1,
        clauseId: 'cl-r1-1',
        start: 0,
        end: 30,
        quote: 'We need a modern site quickly.',
      },
    ];
    const res = validateAndParseImportDetailed(JSON.stringify(env));
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(
        res.issues.some((i) => i.code === 'missing_finding_has_evidence')
      ).toBe(true);
    }
  });

  it('rejects broken findingId, key mismatch, broken dependencyIds, and broken affectedDecisionIds', () => {
    const base = createValidEnvelope();

    // Unknown findingId in decisions map
    const m1 = JSON.parse(JSON.stringify(base)) as Record<string, unknown>;
    ((m1['project'] as Record<string, unknown>)['decisions'] as Record<
      string,
      unknown
    >)['F-GHOST'] = {
      findingId: 'F-GHOST',
      reviewedRevision: 1,
      acceptState: 'Pending',
      agreementState: 'Unverified',
      conflictEvidence: [],
      dependencyIds: [],
    };
    expect(validateAndParseImportDetailed(JSON.stringify(m1)).ok).toBe(false);

    // Mismatched decision.findingId !== key
    const m2 = JSON.parse(JSON.stringify(base)) as Record<string, unknown>;
    (
      ((m2['project'] as Record<string, unknown>)['decisions'] as Record<
        string,
        Record<string, unknown>
      >)['F01']!
    )['findingId'] = 'F03';
    expect(validateAndParseImportDetailed(JSON.stringify(m2)).ok).toBe(false);

    // Broken dependencyIds
    const m3 = JSON.parse(JSON.stringify(base)) as Record<string, unknown>;
    (
      ((m3['project'] as Record<string, unknown>)['decisions'] as Record<
        string,
        Record<string, unknown>
      >)['F01']!
    )['dependencyIds'] = ['F-UNKNOWN'];
    expect(validateAndParseImportDetailed(JSON.stringify(m3)).ok).toBe(false);

    // Broken affectedDecisionIds on question
    const m4 = JSON.parse(JSON.stringify(base)) as Record<string, unknown>;
    ((m4['project'] as Record<string, unknown>)['questions'] as Array<
      Record<string, unknown>
    >)[0]!['affectedDecisionIds'] = ['OD-MISSING'];
    expect(validateAndParseImportDetailed(JSON.stringify(m4)).ok).toBe(false);
  });

  it('rejects invalid enum values across findings, decisions, and snapshots', () => {
    const cases: Array<(project: Record<string, unknown>) => void> = [
      (p) => {
        ((p['decisions'] as Record<string, Record<string, unknown>>)['F01']!)[
          'acceptState'
        ] = 'AutoApproved';
      },
      (p) => {
        ((p['decisions'] as Record<string, Record<string, unknown>>)['F01']!)[
          'agreementState'
        ] = 'Implied';
      },
      (p) => {
        (p['findings'] as Array<Record<string, unknown>>)[0]!['kind'] = 'magic';
      },
      (p) => {
        (p['findings'] as Array<Record<string, unknown>>)[0]!['owner'] = 'ai';
      },
      (p) => {
        (p['findings'] as Array<Record<string, unknown>>)[0]!['release'] =
          'someday';
      },
      (p) => {
        (p['findings'] as Array<Record<string, unknown>>)[0]![
          'evidenceStatus'
        ] = 'Assumed';
      },
      (p) => {
        (p['lastCopy'] as Record<string, unknown>)['copyMethod'] = 'guessed';
      },
    ];

    for (const mutate of cases) {
      const env = createValidEnvelope() as unknown as Record<string, unknown>;
      mutate(env['project'] as Record<string, unknown>);
      expect(validateAndParseImportDetailed(JSON.stringify(env)).ok).toBe(false);
    }
  });

  it('rejects invalid snapshots (projectId mismatch, future revision, empty text, future source revision, unsafe decision findingId)', () => {
    const cases: Array<(project: Record<string, unknown>) => void> = [
      (p) => {
        (p['lastCopy'] as Record<string, unknown>)['projectId'] = 'other-proj';
      },
      (p) => {
        (p['lastCopy'] as Record<string, unknown>)['draftRevision'] = 99;
      },
      (p) => {
        (p['lastCopy'] as Record<string, unknown>)['exactClientText'] = '   ';
      },
      (p) => {
        ((p['lastCopy'] as Record<string, unknown>)['sourceRevisions'] as Record<
          string,
          number
        >)[SAMPLE_SOURCE_ID] = 5;
      },
      (p) => {
        ((p['lastCopy'] as Record<string, unknown>)['decisions'] as Array<
          Record<string, unknown>
        >)[0]!['findingId'] = 'toString';
      },
    ];

    for (const mutate of cases) {
      const env = createValidEnvelope() as unknown as Record<string, unknown>;
      mutate(env['project'] as Record<string, unknown>);
      expect(validateAndParseImportDetailed(JSON.stringify(env)).ok).toBe(false);
    }
  });

  it('rejects negative, float, and string callCounts', () => {
    for (const bad of [-1, 1.5, '2', null]) {
      const env = createValidEnvelope() as unknown as Record<string, unknown>;
      (env['callCounts'] as Record<string, unknown>)['localReviews'] = bad;
      expect(validateAndParseImportDetailed(JSON.stringify(env)).ok).toBe(false);
    }
    for (const bad of [-5, 0.1, 'zero', null]) {
      const env = createValidEnvelope() as unknown as Record<string, unknown>;
      (env['callCounts'] as Record<string, unknown>)['aiAttempts'] = bad;
      expect(validateAndParseImportDetailed(JSON.stringify(env)).ok).toBe(false);
    }
  });

  it('rejects oversized activeRequest.originalText (> MAX_REQUEST_LENGTH)', () => {
    const env = createValidEnvelope() as unknown as Record<string, unknown>;
    ((env['project'] as Record<string, unknown>)['activeRequest'] as Record<
      string,
      unknown
    >)['originalText'] = 'x'.repeat(MAX_REQUEST_LENGTH + 1);
    const res = validateAndParseImportDetailed(JSON.stringify(env));
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.issues.some((i) => i.code === 'source_text_too_long')).toBe(
        true
      );
    }
  });

  it('rejects duplicate IDs across sources, findings, openDecisions, and questions', () => {
    const dupSource = createValidEnvelope() as unknown as Record<string, unknown>;
    ((dupSource['project'] as Record<string, unknown>)['reply'] as Record<
      string,
      unknown
    >)['sourceId'] = SAMPLE_SOURCE_ID;
    expect(validateAndParseImportDetailed(JSON.stringify(dupSource)).ok).toBe(
      false
    );

    const dupFinding = createValidEnvelope() as unknown as Record<string, unknown>;
    const findings = (dupFinding['project'] as Record<string, unknown>)[
      'findings'
    ] as Array<Record<string, unknown>>;
    findings.push(JSON.parse(JSON.stringify(findings[0])) as Record<string, unknown>);
    expect(validateAndParseImportDetailed(JSON.stringify(dupFinding)).ok).toBe(
      false
    );

    const dupDecision = createValidEnvelope() as unknown as Record<string, unknown>;
    const openDecisions = (dupDecision['project'] as Record<string, unknown>)[
      'openDecisions'
    ] as Array<Record<string, unknown>>;
    openDecisions.push(
      JSON.parse(JSON.stringify(openDecisions[0])) as Record<string, unknown>
    );
    expect(validateAndParseImportDetailed(JSON.stringify(dupDecision)).ok).toBe(
      false
    );

    const dupQuestion = createValidEnvelope() as unknown as Record<string, unknown>;
    const questions = (dupQuestion['project'] as Record<string, unknown>)[
      'questions'
    ] as Array<Record<string, unknown>>;
    questions.push(
      JSON.parse(JSON.stringify(questions[0])) as Record<string, unknown>
    );
    expect(validateAndParseImportDetailed(JSON.stringify(dupQuestion)).ok).toBe(
      false
    );
  });

  it('strips harmless extra unknown keys from returned project and nested objects', () => {
    const env = createValidEnvelope() as unknown as Record<string, unknown>;
    const project = env['project'] as Record<string, unknown>;
    project['extraHarmlessField'] = 'drop-me';
    ((project['findings'] as Array<Record<string, unknown>>)[0]!)[
      'harmlessMeta'
    ] = 123;

    const res = validateAndParseImportDetailed(JSON.stringify(env));
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    expect(
      Object.prototype.hasOwnProperty.call(res.project, 'extraHarmlessField')
    ).toBe(false);
    expect(
      Object.prototype.hasOwnProperty.call(
        res.project.findings[0],
        'harmlessMeta'
      )
    ).toBe(false);
  });

  it('rejects excessively nested JSON payloads without throwing', () => {
    const nested = '{"a":'.repeat(80) + '1' + '}'.repeat(80);
    const res = validateAndParseImportDetailed(nested);
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.issues[0]?.code).toBe('max_depth_exceeded');
    }
    expect(validateAndParseImport(nested).ok).toBe(false);
  });
});

describe('recovery module — QA monitor regression fixes', () => {
  it('allows synthetic d-reply-* question references only for exact reply sourceId/sourceRevision, rejecting forged d-reply-* and replyless d-reply-*', () => {
    const withReply = createCleanFullProject();
    const withSynthetic: Project = {
      ...withReply,
      questions: [
        ...withReply.questions,
        {
          questionId: 'Q-reply-change',
          affectedDecisionIds: ['d-reply-chg-src-reply-1-rev1-1'],
          release: 'unknown',
          priorityGroup: 'reply',
          wording: 'Should the new banner request change the fee?',
          selected: true,
          reviewedRevision: 3,
        },
        {
          questionId: 'Q-reply-ack',
          affectedDecisionIds: ['d-reply-chg-src-reply-1-rev1-ack-1'],
          release: 'unknown',
          priorityGroup: 'reply',
          wording: 'Can you confirm the open decisions remain pending?',
          selected: false,
          reviewedRevision: 3,
        },
      ],
    };

    const okRes = validateAndParseImportDetailed(
      serializePublicProject(withSynthetic)
    );
    expect(okRes.ok).toBe(true);

    // Forged / mismatched d-reply-* IDs rejected even when reply is present.
    for (const forgedId of [
      'd-reply-chg-1:banner.scope',
      'd-reply-forged-999',
      'd-reply-chg-src-reply-1-rev2-1',
      'd-reply-chg-src-reply-1-rev1-0',
    ]) {
      const forgedEnv = JSON.parse(
        serializePublicProject(withSynthetic)
      ) as Record<string, unknown>;
      (
        ((forgedEnv['project'] as Record<string, unknown>)['questions'] as Array<
          Record<string, unknown>
        >)[3]!
      )['affectedDecisionIds'] = [forgedId];
      const forgedRes = validateAndParseImportDetailed(
        JSON.stringify(forgedEnv)
      );
      expect(forgedRes.ok).toBe(false);
      if (!forgedRes.ok) {
        expect(
          forgedRes.issues.some((i) => i.code === 'unknown_decision_reference')
        ).toBe(true);
      }
    }

    // Space, Unicode, and regex metacharacters in reply.sourceId match literally.
    const specialSourceId = 'reply-proj alpha-café.(v1)+[a]';
    const specialReply: Source = {
      sourceId: specialSourceId,
      kind: 'reply',
      sourceRevision: 2,
      originalText: 'Confirm cafe scope.',
    };
    const specialProject: Project = {
      projectId: 'proj alpha-café',
      draftRevision: 2,
      activeRequest: SAMPLE_SOURCE,
      clauses: [
        ...SAMPLE_CLAUSES,
        {
          sourceId: specialSourceId,
          sourceRevision: 2,
          clauseId: 'cl-special-1',
          displayLabel: 'Reply 2',
          start: 0,
          end: specialReply.originalText.length,
          text: specialReply.originalText,
        },
      ],
      reply: specialReply,
      findings: [],
      openDecisions: [],
      decisions: {},
      questions: [
        {
          questionId: 'Q-special-reply',
          affectedDecisionIds: [`d-reply-chg-${specialSourceId}-rev2-3`],
          release: 'unknown',
          priorityGroup: 'reply',
          wording: 'Confirm cafe scope?',
          selected: true,
          reviewedRevision: 2,
        },
      ],
      lastCopy: null,
      sentCopy: null,
    };
    expect(
      validateAndParseImportDetailed(serializePublicProject(specialProject)).ok
    ).toBe(true);

    // Regex wildcard lookalike must be rejected (proves sourceId is regex-escaped).
    const regexTrickProject: Project = {
      ...specialProject,
      questions: [
        {
          ...specialProject.questions[0]!,
          affectedDecisionIds: ['d-reply-chg-reply-proj alpha-caféX(v1)+[a]-rev2-3'],
        },
      ],
    };
    const regexTrickRes = validateAndParseImportDetailed(
      serializePublicProject(regexTrickProject)
    );
    expect(regexTrickRes.ok).toBe(false);
    if (!regexTrickRes.ok) {
      expect(
        regexTrickRes.issues.some((i) => i.code === 'unknown_decision_reference')
      ).toBe(true);
    }

    // Same synthetic ID rejected when reply is null.
    const noReplyEnv = JSON.parse(
      serializePublicProject(withSynthetic)
    ) as Record<string, unknown>;
    const noReplyProj = noReplyEnv['project'] as Record<string, unknown>;
    noReplyProj['reply'] = null;
    noReplyProj['clauses'] = (noReplyProj['clauses'] as Array<
      Record<string, unknown>
    >).filter((c) => c['sourceId'] === SAMPLE_SOURCE_ID);
    noReplyProj['findings'] = (noReplyProj['findings'] as Array<
      Record<string, unknown>
    >).filter((f) => f['findingId'] !== 'F05');
    delete (noReplyProj['decisions'] as Record<string, unknown>)['F05'];
    (
      (noReplyProj['decisions'] as Record<string, Record<string, unknown>>)[
        'F01'
      ]!
    )['conflictEvidence'] = [];
    (noReplyProj['openDecisions'] as Array<Record<string, unknown>>)[0]![
      'affectedFindingIds'
    ] = ['F01'];
    delete (
      (noReplyProj['openDecisions'] as Array<Record<string, unknown>>)[0]![
        'affectedFindingRevisions'
      ] as Record<string, unknown>
    )['F05'];

    const noReplyRes = validateAndParseImportDetailed(
      JSON.stringify(noReplyEnv)
    );
    expect(noReplyRes.ok).toBe(false);
    if (!noReplyRes.ok) {
      expect(
        noReplyRes.issues.some((i) => i.code === 'unknown_decision_reference')
      ).toBe(true);
    }

    // Bogus decision ID rejected even when reply is present.
    const bogusEnv = JSON.parse(
      serializePublicProject(withSynthetic)
    ) as Record<string, unknown>;
    (
      ((bogusEnv['project'] as Record<string, unknown>)['questions'] as Array<
        Record<string, unknown>
      >)[0]!
    )['affectedDecisionIds'] = ['d-bogus'];
    const bogusRes = validateAndParseImportDetailed(JSON.stringify(bogusEnv));
    expect(bogusRes.ok).toBe(false);
    if (!bogusRes.ok) {
      expect(
        bogusRes.issues.some((i) => i.code === 'unknown_decision_reference')
      ).toBe(true);
    }
  });

  it('round-trips legitimate historical lastCopy/sentCopy snapshots after re-review replaced finding IDs and bumped sourceRevision', () => {
    const rev2Text = 'We need a modern site quickly with updated scope.';
    const rev2Source: Source = {
      sourceId: SAMPLE_SOURCE_ID,
      kind: 'request',
      sourceRevision: 2,
      originalText: rev2Text,
    };
    const rev2Clause: Clause = {
      sourceId: SAMPLE_SOURCE_ID,
      sourceRevision: 2,
      clauseId: 'cl-r1-v2',
      displayLabel: 'R1',
      start: 0,
      end: rev2Text.length,
      text: rev2Text,
    };
    const reReviewedProject: Project = {
      projectId: 'proj-rereview',
      draftRevision: 4,
      activeRequest: rev2Source,
      clauses: [rev2Clause],
      reply: null,
      findings: [
        {
          findingId: 'f-proj-2-req-r1-1',
          findingRevision: 1,
          field: 'website',
          subject: 'Website build',
          kind: 'deliverable',
          value: 'Modern site with updated scope',
          unit: null,
          owner: 'freelancer',
          release: 'launch',
          condition: null,
          evidenceStatus: 'Confirmed',
          evidence: [
            {
              sourceId: SAMPLE_SOURCE_ID,
              sourceRevision: 2,
              clauseId: 'cl-r1-v2',
              start: 0,
              end: rev2Text.length,
              quote: rev2Text,
            },
          ],
          priorSupportedValue: 'Modern website requested',
        },
      ],
      openDecisions: [],
      decisions: {
        'f-proj-2-req-r1-1': {
          findingId: 'f-proj-2-req-r1-1',
          reviewedRevision: 1,
          acceptState: 'Pending',
          agreementState: 'Unverified',
          conflictEvidence: [],
          dependencyIds: [],
        },
      },
      questions: [],
      sentCopy: {
        snapshotId: 'snap-old-sent',
        projectId: 'proj-rereview',
        draftRevision: 1,
        sourceRevisions: { [SAMPLE_SOURCE_ID]: 1 },
        exactClientText: 'Original draft 1 sent scope.',
        reviewedFieldValues: { website: 'Modern website requested' },
        decisions: [
          {
            findingId: 'F01',
            reviewedRevision: 1,
            acceptState: 'Accepted',
            agreementState: 'Unverified',
            conflictEvidence: [
              {
                sourceId: SAMPLE_SOURCE_ID,
                sourceRevision: 1,
                clauseId: 'cl-r1-1',
                start: 0,
                end: 30,
                quote: 'We need a modern site quickly.',
              },
            ],
            dependencyIds: ['F-old-dep'],
          },
        ],
        copyMethod: 'manual_confirmed',
        createdAtIso: '2026-12-27T12:00:00.000Z',
      },
      lastCopy: {
        snapshotId: 'snap-old-last',
        projectId: 'proj-rereview',
        draftRevision: 2,
        sourceRevisions: { 'src-removed': 1 },
        exactClientText: 'Draft 2 copied text.',
        reviewedFieldValues: { website: 'Updated site' },
        decisions: [
          {
            findingId: 'F01-old',
            reviewedRevision: 2,
            acceptState: 'Accepted',
            agreementState: 'Agreed',
            conflictEvidence: [
              {
                sourceId: 'src-removed',
                sourceRevision: 1,
                clauseId: 'cl-old-1',
                start: 0,
                end: 12,
                quote: 'Old quote ok',
              },
            ],
            dependencyIds: [],
          },
        ],
        copyMethod: 'clipboard',
        createdAtIso: '2026-12-28T12:00:00.000Z',
      },
    };

    const raw = serializePublicProject(deepFreeze(reReviewedProject));
    const res = validateAndParseImportDetailed(raw);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.project).toEqual(reReviewedProject);

    // Duplicate snapshot decision findingId is still rejected.
    const dupSnapEnv = JSON.parse(raw) as Record<string, unknown>;
    const sentDecisions = (
      (dupSnapEnv['project'] as Record<string, unknown>)['sentCopy'] as Record<
        string,
        unknown
      >
    )['decisions'] as Array<Record<string, unknown>>;
    sentDecisions.push(
      JSON.parse(JSON.stringify(sentDecisions[0])) as Record<string, unknown>
    );
    expect(validateAndParseImportDetailed(JSON.stringify(dupSnapEnv)).ok).toBe(
      false
    );

    // Lone surrogate in historical evidence quote is rejected.
    const badSurrogateEnv = JSON.parse(raw) as Record<string, unknown>;
    const ev = (
      (
        (badSurrogateEnv['project'] as Record<string, unknown>)[
          'sentCopy'
        ] as Record<string, unknown>
      )['decisions'] as Array<Record<string, unknown>>
    )[0]!['conflictEvidence'] as Array<Record<string, unknown>>;
    ev[0]!['quote'] = '\uD83D';
    expect(
      validateAndParseImportDetailed(JSON.stringify(badSurrogateEnv)).ok
    ).toBe(false);

    // Future sourceRevision in historical evidence is rejected.
    const futureEvEnv = JSON.parse(raw) as Record<string, unknown>;
    const futureEv = (
      (
        (futureEvEnv['project'] as Record<string, unknown>)[
          'sentCopy'
        ] as Record<string, unknown>
      )['decisions'] as Array<Record<string, unknown>>
    )[0]!['conflictEvidence'] as Array<Record<string, unknown>>;
    futureEv[0]!['sourceRevision'] = 9;
    expect(validateAndParseImportDetailed(JSON.stringify(futureEvEnv)).ok).toBe(
      false
    );
  });

  it('rejects Confirmed findings with empty evidence', () => {
    const env = createValidEnvelope() as unknown as Record<string, unknown>;
    const f01 = (
      (env['project'] as Record<string, unknown>)['findings'] as Array<
        Record<string, unknown>
      >
    )[0]!;
    expect(f01['evidenceStatus']).toBe('Confirmed');
    f01['evidence'] = [];
    const res = validateAndParseImportDetailed(JSON.stringify(env));
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(
        res.issues.some((i) => i.code === 'confirmed_without_evidence')
      ).toBe(true);
    }
  });

  it('rejects obfuscated forbidden keys without echoing their values', () => {
    const obfuscatedKeys = [
      'api key',
      'api.key',
      'private\u200bNotes',
      'geminiApiKey',
      'openaiApiKey',
      'clientSecret',
      'refreshToken',
      'cookie',
      'encryption_key',
    ];
    const secretValue = 'TOP-SECRET-OBFUSCATED-777';

    for (const key of obfuscatedKeys) {
      const env = createValidEnvelope() as unknown as Record<string, unknown>;
      (env['project'] as Record<string, unknown>)[key] = secretValue;
      const res = validateAndParseImportDetailed(JSON.stringify(env));
      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.issues[0]?.code).toBe('forbidden_key');
        expect(res.error).not.toContain(secretValue);
        for (const issue of res.issues) {
          expect(issue.message).not.toContain(secretValue);
        }
      }
    }
  });

  it('rejects forged history entries that do not match live findings', () => {
    const unknownFindingHist = createValidEnvelope() as unknown as Record<
      string,
      unknown
    >;
    (unknownFindingHist['history'] as Array<Record<string, unknown>>).push({
      findingId: 'F-GHOST',
      findingRevision: 1,
      priorSupportedValue: 'Invented old value',
      currentValue: 'Now',
    });
    const res1 = validateAndParseImportDetailed(
      JSON.stringify(unknownFindingHist)
    );
    expect(res1.ok).toBe(false);
    if (!res1.ok) {
      expect(res1.issues.some((i) => i.code === 'history_mismatch')).toBe(true);
    }

    const mismatchedPriorHist = createValidEnvelope() as unknown as Record<
      string,
      unknown
    >;
    (mismatchedPriorHist['history'] as Array<Record<string, unknown>>)[0]![
      'priorSupportedValue'
    ] = 'Forged prior value';
    const res2 = validateAndParseImportDetailed(
      JSON.stringify(mismatchedPriorHist)
    );
    expect(res2.ok).toBe(false);
    if (!res2.ok) {
      expect(res2.issues.some((i) => i.code === 'history_mismatch')).toBe(true);
    }
  });

  it('rejects prototype-named ID values and unsafe path-traversal projectId values', () => {
    const reservedIdEnv = createValidEnvelope() as unknown as Record<
      string,
      unknown
    >;
    const findings = (reservedIdEnv['project'] as Record<string, unknown>)[
      'findings'
    ] as Array<Record<string, unknown>>;
    findings[0]!['findingId'] = 'toString';
    expect(
      validateAndParseImportDetailed(JSON.stringify(reservedIdEnv)).ok
    ).toBe(false);

    for (const badProjectId of ['../evil', 'dir/file', 'dir\\file', 'a\nb', 'toString']) {
      const env = createValidEnvelope() as unknown as Record<string, unknown>;
      (env['project'] as Record<string, unknown>)['projectId'] = badProjectId;
      expect(validateAndParseImportDetailed(JSON.stringify(env)).ok).toBe(false);
    }
  });

  it('rejects calendar-invalid ISO timestamps such as 2026-02-30T10:00:00Z', () => {
    for (const badIso of [
      '2026-02-30T10:00:00Z',
      '2026-02-29T10:00:00Z',
      '2026-13-01T00:00:00Z',
      '2026-12-29T25:00:00Z',
      '2026-12-29T10:00:00+25:00',
    ]) {
      const env = createValidEnvelope() as unknown as Record<string, unknown>;
      env['exportedAtIso'] = badIso;
      const res = validateAndParseImportDetailed(JSON.stringify(env));
      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.issues.some((i) => i.code === 'invalid_timestamp')).toBe(
          true
        );
      }
    }
  });

  it('rejects live decisions whose reviewedRevision exceeds finding.findingRevision', () => {
    const env = createValidEnvelope() as unknown as Record<string, unknown>;
    (
      ((env['project'] as Record<string, unknown>)['decisions'] as Record<
        string,
        Record<string, unknown>
      >)['F01']!
    )['reviewedRevision'] = 3; // F01 is at findingRevision 2
    const res = validateAndParseImportDetailed(JSON.stringify(env));
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(
        res.issues.some((i) => i.code === 'reviewed_revision_ahead')
      ).toBe(true);
    }
  });

  it('sanitizes CR/LF/bidi/control characters from error messages and issue paths', () => {
    const env = createValidEnvelope() as unknown as Record<string, unknown>;
    const dirtyId = 'bad\r\n\u202E\u0007id';
    (
      (env['project'] as Record<string, unknown>)['decisions'] as Record<
        string,
        unknown
      >
    )[dirtyId] = {
      findingId: dirtyId,
      reviewedRevision: 1,
      acceptState: 'Pending',
      agreementState: 'Unverified',
      conflictEvidence: [],
      dependencyIds: [],
    };

    const res = validateAndParseImportDetailed(JSON.stringify(env));
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error).not.toMatch(/[\r\n\u0007\u202E]/);
      for (const issue of res.issues) {
        expect(issue.message).not.toMatch(/[\r\n\u0007\u202E]/);
        expect(issue.path).not.toMatch(/[\r\n\u0007\u202E]/);
      }
    }
  });
});

describe('recovery module — hardened security and integrity regressions', () => {
  it('rejects duplicate JSON object keys (including \\uXXXX and surrogate escapes) and handles deep nesting and pre-trim length limits', () => {
    // Pre-trim oversized whitespace rejects with file_too_large (not empty_input).
    const hugeWhitespace = ' '.repeat(MAX_RECOVERY_FILE_BYTES + 1);
    const hugeWsRes = validateAndParseImportDetailed(hugeWhitespace);
    expect(hugeWsRes.ok).toBe(false);
    if (!hugeWsRes.ok) {
      expect(hugeWsRes.issues[0]?.code).toBe('file_too_large');
    }

    // Duplicate top-level, nested, escaped, surrogate-pair, and __proto__ keys.
    const dupPayloads = [
      '{"a":1,"a":2}',
      '{"a":1,"\\u0061":2}',
      '{"\\uD83D\\uDE80":1,"🚀":2}',
      '{"outer":{"k":1,"\\u006b":2}}',
      '{"__proto__":{},"__\\u0070roto__":{}}',
    ];
    for (const payload of dupPayloads) {
      const res = validateAndParseImportDetailed(payload);
      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.issues[0]?.code).toBe('duplicate_json_key');
      }
    }

    // Same key in separate objects is allowed by pre-scanner (fails later on schema, not duplicate_json_key).
    const validSiblingRes = validateAndParseImportDetailed(
      '{"x":{"a":1},"y":{"a":2}}'
    );
    expect(validSiblingRes.ok).toBe(false);
    if (!validSiblingRes.ok) {
      expect(validSiblingRes.issues[0]?.code).not.toBe('duplicate_json_key');
    }

    // Syntactically malformed inputs fall through cleanly to invalid_json.
    for (const malformed of [
      '{"a":1,"a":',
      '{"a":1,"a":2,}',
      '{"a":1,"a":2',
      '{"a":01}',
      '[1,]',
      '{"a":"\\x41"}',
    ]) {
      const res = validateAndParseImportDetailed(malformed);
      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.issues[0]?.code).toBe('invalid_json');
      }
    }

    // Extremely deep nesting hits iterative MAX_SCAN_DEPTH -> max_depth_exceeded (no RangeError).
    const veryDeep = '{"a":'.repeat(2000) + '1' + '}'.repeat(2000);
    const deepRes = validateAndParseImportDetailed(veryDeep);
    expect(deepRes.ok).toBe(false);
    if (!deepRes.ok) {
      expect(deepRes.issues[0]?.code).toBe('max_depth_exceeded');
    }
  });

  it('rejects Accepted decisions on ineligible findings', () => {
    const cases: Array<{ id: string; desc: string }> = [
      { id: 'F03', desc: 'exclusion' },
      { id: 'F04', desc: 'Missing evidence' },
    ];
    for (const c of cases) {
      const env = createValidEnvelope() as unknown as Record<string, unknown>;
      (
        ((env['project'] as Record<string, unknown>)['decisions'] as Record<
          string,
          Record<string, unknown>
        >)[c.id]!
      )['acceptState'] = 'Accepted';
      const res = validateAndParseImportDetailed(JSON.stringify(env));
      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(
          res.issues.some((i) => i.code === 'ineligible_acceptance'),
          c.desc
        ).toBe(true);
      }
    }

    // Client-owned Confirmed deliverable is also ineligible.
    const clientOwnedEnv = createValidEnvelope() as unknown as Record<
      string,
      unknown
    >;
    const f01 = (
      (clientOwnedEnv['project'] as Record<string, unknown>)['findings'] as Array<
        Record<string, unknown>
      >
    )[0]!;
    f01['owner'] = 'client';
    const clientRes = validateAndParseImportDetailed(
      JSON.stringify(clientOwnedEnv)
    );
    expect(clientRes.ok).toBe(false);
    if (!clientRes.ok) {
      expect(
        clientRes.issues.some((i) => i.code === 'ineligible_acceptance')
      ).toBe(true);
    }
  });

  it('rejects unsafe Snapshot.reviewedFieldValues keys without echoing them', () => {
    for (const badKey of [
      '',
      'hasOwnProperty',
      'toString',
      'bad\u0007key',
      'bad\u202Ekey',
      ' leading',
      'k'.repeat(MAX_RECOVERY_ID_LENGTH + 1),
    ]) {
      const env = createValidEnvelope() as unknown as Record<string, unknown>;
      const reviewed = (
        (env['project'] as Record<string, unknown>)['lastCopy'] as Record<
          string,
          unknown
        >
      )['reviewedFieldValues'] as Record<string, string>;
      reviewed[badKey] = 'value';
      const res = validateAndParseImportDetailed(JSON.stringify(env));
      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(
          res.issues.some((i) => i.code === 'invalid_reviewed_field_key')
        ).toBe(true);
        if (badKey.length >= 8) {
          expect(res.error).not.toContain(badKey);
          for (const issue of res.issues) {
            expect(issue.path).not.toContain(badKey);
            expect(issue.message).not.toContain(badKey);
          }
        }
      }
    }
  });

  it('rejects duplicate history entries and mismatched findingRevision/currentValue', () => {
    const dupEnv = createValidEnvelope() as unknown as Record<string, unknown>;
    const hist = dupEnv['history'] as Array<Record<string, unknown>>;
    hist.push(JSON.parse(JSON.stringify(hist[0])) as Record<string, unknown>);
    const dupRes = validateAndParseImportDetailed(JSON.stringify(dupEnv));
    expect(dupRes.ok).toBe(false);
    if (!dupRes.ok) {
      expect(
        dupRes.issues.some((i) => i.code === 'duplicate_history_entry')
      ).toBe(true);
    }

    const revEnv = createValidEnvelope() as unknown as Record<string, unknown>;
    (revEnv['history'] as Array<Record<string, unknown>>)[0]![
      'findingRevision'
    ] = 9;
    const revRes = validateAndParseImportDetailed(JSON.stringify(revEnv));
    expect(revRes.ok).toBe(false);
    if (!revRes.ok) {
      expect(revRes.issues.some((i) => i.code === 'history_mismatch')).toBe(
        true
      );
    }

    const valEnv = createValidEnvelope() as unknown as Record<string, unknown>;
    (valEnv['history'] as Array<Record<string, unknown>>)[0]!['currentValue'] =
      'Tampered current value';
    const valRes = validateAndParseImportDetailed(JSON.stringify(valEnv));
    expect(valRes.ok).toBe(false);
    if (!valRes.ok) {
      expect(valRes.issues.some((i) => i.code === 'history_mismatch')).toBe(
        true
      );
    }
  });

  it('rejects historical evidence where end - start !== quote.length', () => {
    const env = createValidEnvelope() as unknown as Record<string, unknown>;
    const sentDecisions = (
      (env['project'] as Record<string, unknown>)['sentCopy'] as Record<
        string,
        unknown
      >
    )['decisions'] as Array<Record<string, unknown>>;
    sentDecisions[0]!['conflictEvidence'] = [
      {
        sourceId: 'src-old-removed',
        sourceRevision: 1,
        clauseId: 'cl-old-1',
        start: 0,
        end: 50,
        quote: 'Too short',
      },
    ];
    const res = validateAndParseImportDetailed(JSON.stringify(env));
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.issues.some((i) => i.code === 'invalid_evidence_range')).toBe(
        true
      );
    }
  });

  it('rejects duplicate refs, dependency self/multi-node cycles, openDecision rev mismatches/ceilings, and future question reviewedRevision', () => {
    // Duplicate dependencyIds
    const dupDep = createValidEnvelope() as unknown as Record<string, unknown>;
    (
      ((dupDep['project'] as Record<string, unknown>)['decisions'] as Record<
        string,
        Record<string, unknown>
      >)['F01']!
    )['dependencyIds'] = ['F03', 'F03'];
    const dupDepRes = validateAndParseImportDetailed(JSON.stringify(dupDep));
    expect(dupDepRes.ok).toBe(false);
    if (!dupDepRes.ok) {
      expect(
        dupDepRes.issues.some((i) => i.code === 'duplicate_dependency_id')
      ).toBe(true);
    }

    // Duplicate openDecisions affectedFindingIds
    const dupAffFinding = createValidEnvelope() as unknown as Record<
      string,
      unknown
    >;
    (
      (dupAffFinding['project'] as Record<string, unknown>)[
        'openDecisions'
      ] as Array<Record<string, unknown>>
    )[0]!['affectedFindingIds'] = ['F01', 'F01', 'F05'];
    const dupAffFindingRes = validateAndParseImportDetailed(
      JSON.stringify(dupAffFinding)
    );
    expect(dupAffFindingRes.ok).toBe(false);
    if (!dupAffFindingRes.ok) {
      expect(
        dupAffFindingRes.issues.some(
          (i) => i.code === 'duplicate_finding_reference'
        )
      ).toBe(true);
    }

    // Duplicate questions affectedDecisionIds
    const dupAffDec = createValidEnvelope() as unknown as Record<
      string,
      unknown
    >;
    (
      (dupAffDec['project'] as Record<string, unknown>)['questions'] as Array<
        Record<string, unknown>
      >
    )[0]!['affectedDecisionIds'] = ['OD-01', 'OD-01'];
    const dupAffDecRes = validateAndParseImportDetailed(
      JSON.stringify(dupAffDec)
    );
    expect(dupAffDecRes.ok).toBe(false);
    if (!dupAffDecRes.ok) {
      expect(
        dupAffDecRes.issues.some(
          (i) => i.code === 'duplicate_decision_reference'
        )
      ).toBe(true);
    }

    // Self-dependency
    const selfCycle = createValidEnvelope() as unknown as Record<
      string,
      unknown
    >;
    (
      ((selfCycle['project'] as Record<string, unknown>)['decisions'] as Record<
        string,
        Record<string, unknown>
      >)['F03']!
    )['dependencyIds'] = ['F03'];
    const selfCycleRes = validateAndParseImportDetailed(
      JSON.stringify(selfCycle)
    );
    expect(selfCycleRes.ok).toBe(false);
    if (!selfCycleRes.ok) {
      expect(
        selfCycleRes.issues.some((i) => i.code === 'decision_dependency_cycle')
      ).toBe(true);
    }

    // Multi-node cycle: F05 -> F01 -> F03 -> F05
    const multiCycle = createValidEnvelope() as unknown as Record<
      string,
      unknown
    >;
    (
      ((multiCycle['project'] as Record<string, unknown>)['decisions'] as Record<
        string,
        Record<string, unknown>
      >)['F03']!
    )['dependencyIds'] = ['F05'];
    const multiCycleRes = validateAndParseImportDetailed(
      JSON.stringify(multiCycle)
    );
    expect(multiCycleRes.ok).toBe(false);
    if (!multiCycleRes.ok) {
      expect(
        multiCycleRes.issues.some((i) => i.code === 'decision_dependency_cycle')
      ).toBe(true);
    }

    // openDecisions affectedFindingRevisions extra/missing keys
    const missingRevKey = createValidEnvelope() as unknown as Record<
      string,
      unknown
    >;
    delete (
      (
        (missingRevKey['project'] as Record<string, unknown>)[
          'openDecisions'
        ] as Array<Record<string, unknown>>
      )[0]!['affectedFindingRevisions'] as Record<string, number>
    )['F05'];
    const missingRevKeyRes = validateAndParseImportDetailed(
      JSON.stringify(missingRevKey)
    );
    expect(missingRevKeyRes.ok).toBe(false);
    if (!missingRevKeyRes.ok) {
      expect(
        missingRevKeyRes.issues.some(
          (i) => i.code === 'affected_finding_revision_mismatch'
        )
      ).toBe(true);
    }

    const extraRevKey = createValidEnvelope() as unknown as Record<
      string,
      unknown
    >;
    (
      (
        (extraRevKey['project'] as Record<string, unknown>)[
          'openDecisions'
        ] as Array<Record<string, unknown>>
      )[1]!['affectedFindingRevisions'] as Record<string, number>
    )['F01'] = 1;
    const extraRevKeyRes = validateAndParseImportDetailed(
      JSON.stringify(extraRevKey)
    );
    expect(extraRevKeyRes.ok).toBe(false);
    if (!extraRevKeyRes.ok) {
      expect(
        extraRevKeyRes.issues.some(
          (i) => i.code === 'affected_finding_revision_mismatch'
        )
      ).toBe(true);
    }

    // openDecisions affectedFindingRevisions > liveFinding.findingRevision
    const aheadRev = createValidEnvelope() as unknown as Record<
      string,
      unknown
    >;
    (
      (
        (aheadRev['project'] as Record<string, unknown>)[
          'openDecisions'
        ] as Array<Record<string, unknown>>
      )[0]!['affectedFindingRevisions'] as Record<string, number>
    )['F01'] = 5;
    const aheadRevRes = validateAndParseImportDetailed(
      JSON.stringify(aheadRev)
    );
    expect(aheadRevRes.ok).toBe(false);
    if (!aheadRevRes.ok) {
      expect(
        aheadRevRes.issues.some(
          (i) => i.code === 'affected_finding_revision_ahead'
        )
      ).toBe(true);
    }

    // questions reviewedRevision > draftRevision
    const futureQ = createValidEnvelope() as unknown as Record<string, unknown>;
    (
      (futureQ['project'] as Record<string, unknown>)['questions'] as Array<
        Record<string, unknown>
      >
    )[0]!['reviewedRevision'] = 4; // draftRevision is 3
    const futureQRes = validateAndParseImportDetailed(JSON.stringify(futureQ));
    expect(futureQRes.ok).toBe(false);
    if (!futureQRes.ok) {
      expect(
        futureQRes.issues.some((i) => i.code === 'reviewed_revision_ahead')
      ).toBe(true);
    }
  });

  it('supports questionId up to 1024 chars while rejecting > 1024, duplicate long questionIds, and > 200 for other IDs', () => {
    const longQId = `Q-${'s'.repeat(MAX_RECOVERY_QUESTION_ID_LENGTH - 2)}`;
    expect(longQId.length).toBe(MAX_RECOVERY_QUESTION_ID_LENGTH);
    const project = createCleanFullProject();
    const withLongQ: Project = {
      ...project,
      questions: [
        ...project.questions,
        {
          questionId: longQId,
          affectedDecisionIds: ['OD-01'],
          release: 'launch',
          priorityGroup: 'scope',
          wording: 'Long subject question?',
          selected: false,
          reviewedRevision: 3,
        },
      ],
    };
    const okRes = validateAndParseImportDetailed(
      serializePublicProject(withLongQ)
    );
    expect(okRes.ok).toBe(true);

    // Duplicate 1024-char questionId rejected
    const dupLongEnv = JSON.parse(
      serializePublicProject(withLongQ)
    ) as Record<string, unknown>;
    const qs = (dupLongEnv['project'] as Record<string, unknown>)[
      'questions'
    ] as Array<Record<string, unknown>>;
    qs.push(JSON.parse(JSON.stringify(qs[qs.length - 1])) as Record<string, unknown>);
    const dupLongRes = validateAndParseImportDetailed(
      JSON.stringify(dupLongEnv)
    );
    expect(dupLongRes.ok).toBe(false);
    if (!dupLongRes.ok) {
      expect(
        dupLongRes.issues.some((i) => i.code === 'duplicate_question_id')
      ).toBe(true);
    }

    // 1025-char questionId rejected
    const tooLongQEnv = JSON.parse(
      serializePublicProject(withLongQ)
    ) as Record<string, unknown>;
    (
      (tooLongQEnv['project'] as Record<string, unknown>)['questions'] as Array<
        Record<string, unknown>
      >
    )[3]!['questionId'] = `Q-${'s'.repeat(MAX_RECOVERY_QUESTION_ID_LENGTH - 1)}`;
    expect(
      validateAndParseImportDetailed(JSON.stringify(tooLongQEnv)).ok
    ).toBe(false);

    // Other IDs remain capped at 200 chars
    const longFindingEnv = createValidEnvelope() as unknown as Record<
      string,
      unknown
    >;
    (
      (longFindingEnv['project'] as Record<string, unknown>)[
        'findings'
      ] as Array<Record<string, unknown>>
    )[0]!['findingId'] = 'F'.repeat(MAX_RECOVERY_ID_LENGTH + 1);
    expect(
      validateAndParseImportDetailed(JSON.stringify(longFindingEnv)).ok
    ).toBe(false);
  });

  it('truncates unbounded keys in error messages and rejects control/bidi/untrimmed IDs', () => {
    const hugeKey = 'K'.repeat(300);
    const env = createValidEnvelope() as unknown as Record<string, unknown>;
    (
      (env['project'] as Record<string, unknown>)['decisions'] as Record<
        string,
        unknown
      >
    )[hugeKey] = {
      findingId: hugeKey,
      reviewedRevision: 1,
      acceptState: 'Pending',
      agreementState: 'Unverified',
      conflictEvidence: [],
      dependencyIds: [],
    };
    const res = validateAndParseImportDetailed(JSON.stringify(env));
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error).not.toContain('K'.repeat(65));
      for (const issue of res.issues) {
        expect(issue.path).not.toContain('K'.repeat(65));
        expect(issue.message).not.toContain('K'.repeat(65));
      }
    }

    for (const badId of [' F01', 'F01 ', 'F\u000701', 'F\u202E01']) {
      const idEnv = createValidEnvelope() as unknown as Record<string, unknown>;
      (
        (idEnv['project'] as Record<string, unknown>)['findings'] as Array<
          Record<string, unknown>
        >
      )[0]!['findingId'] = badId;
      expect(validateAndParseImportDetailed(JSON.stringify(idEnv)).ok).toBe(
        false
      );
    }
  });

  it('rejects new forbidden keys and Unicode format-char obfuscations', () => {
    const keys = [
      'maskRevision',
      'apiStatus',
      'lastCopyToken',
      'api\u034FKey',
      'private\u180ENotes',
      'last\u00ADCopyToken',
    ];
    for (const key of keys) {
      const env = createValidEnvelope() as unknown as Record<string, unknown>;
      (env['project'] as Record<string, unknown>)[key] = 'sensitive-val';
      const res = validateAndParseImportDetailed(JSON.stringify(env));
      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.issues[0]?.code).toBe('forbidden_key');
        expect(res.error).not.toContain('sensitive-val');
      }
    }

    // Serializer strips the newly added forbidden keys as well.
    const raw = JSON.parse(
      JSON.stringify(createCleanFullProject())
    ) as Record<string, unknown>;
    raw['maskRevision'] = 7;
    raw['apiStatus'] = 'pending';
    raw['lastCopyToken'] = 'tok-1';
    const serialized = serializePublicProject(raw as unknown as Project);
    expect(serialized).not.toContain('maskRevision');
    expect(serialized).not.toContain('apiStatus');
    expect(serialized).not.toContain('lastCopyToken');
  });

  it('handles -0 normalization, unpaired surrogates, CRLF bisection, non-finite/reserved serializer keys, and Windows-unsafe projectIds', () => {
    // -0 normalized to +0 in serializer and validator
    const negZeroProject = createCleanFullProject();
    const negZeroSerialized = serializePublicProject(
      {
        ...negZeroProject,
        draftRevision: 3,
        openDecisions: [
          {
            ...negZeroProject.openDecisions[0]!,
            sourceOrder: -0,
          },
          negZeroProject.openDecisions[1]!,
        ],
        lastCopy: {
          ...negZeroProject.lastCopy!,
          sourceRevisions: {
            [SAMPLE_SOURCE_ID]: 1,
            badNaN: Number.NaN,
            badInf: Number.POSITIVE_INFINITY,
            toString: 2,
          },
        },
      } as unknown as Project,
      { callCounts: { localReviews: -0, aiAttempts: -0 } }
    );
    expect(negZeroSerialized).not.toContain('badNaN');
    expect(negZeroSerialized).not.toContain('badInf');
    expect(negZeroSerialized).not.toContain('"toString"');
    const negZeroRaw = negZeroSerialized
      .replace('"sourceOrder": 0,', '"sourceOrder": -0,')
      .replace('"localReviews": 0,', '"localReviews": -0,')
      .replace('"aiAttempts": 0,', '"aiAttempts": -0,');
    const negZeroRes = validateAndParseImportDetailed(negZeroRaw);
    expect(negZeroRes.ok).toBe(true);
    if (negZeroRes.ok) {
      expect(Object.is(negZeroRes.project.openDecisions[0]?.sourceOrder, 0)).toBe(
        true
      );
      expect(Object.is(negZeroRes.metadata.callCounts.localReviews, 0)).toBe(
        true
      );
      expect(Object.is(negZeroRes.metadata.callCounts.aiAttempts, 0)).toBe(true);
    }

    const zeroDraftProject: Project = {
      projectId: 'proj-zero',
      draftRevision: -0,
      activeRequest: null,
      clauses: [],
      reply: null,
      findings: [],
      openDecisions: [],
      decisions: {},
      questions: [],
      lastCopy: null,
      sentCopy: null,
    };
    const zeroDraftRaw = serializePublicProject(zeroDraftProject).replace(
      '"draftRevision": 0,',
      '"draftRevision": -0,'
    );
    const zeroDraftRes = validateAndParseImportDetailed(zeroDraftRaw);
    expect(zeroDraftRes.ok).toBe(true);
    if (zeroDraftRes.ok) {
      expect(Object.is(zeroDraftRes.project.draftRevision, 0)).toBe(true);
    }

    // Unpaired surrogates rejected in activeRequest.originalText and exactClientText
    const badSrcEnv = createValidEnvelope() as unknown as Record<
      string,
      unknown
    >;
    (
      (badSrcEnv['project'] as Record<string, unknown>)[
        'activeRequest'
      ] as Record<string, unknown>
    )['originalText'] = 'Bad\uD83Dtext';
    expect(validateAndParseImportDetailed(JSON.stringify(badSrcEnv)).ok).toBe(
      false
    );

    const badSnapEnv = createValidEnvelope() as unknown as Record<
      string,
      unknown
    >;
    (
      (badSnapEnv['project'] as Record<string, unknown>)['lastCopy'] as Record<
        string,
        unknown
      >
    )['exactClientText'] = 'Bad\uDE80text';
    expect(validateAndParseImportDetailed(JSON.stringify(badSnapEnv)).ok).toBe(
      false
    );

    // Live evidence splitting a CRLF (\r\n) pair rejected
    const crlfText = 'Line 1\r\nLine 2';
    const crlfSource: Source = {
      sourceId: 'src-crlf',
      kind: 'request',
      sourceRevision: 1,
      originalText: crlfText,
    };
    const crlfProject: Project = {
      projectId: 'proj-crlf',
      draftRevision: 1,
      activeRequest: crlfSource,
      clauses: [
        {
          sourceId: crlfSource.sourceId,
          sourceRevision: 1,
          clauseId: 'cl-crlf',
          displayLabel: 'R1',
          start: 0,
          end: crlfText.length,
          text: crlfText,
        },
      ],
      reply: null,
      findings: [
        {
          findingId: 'F-crlf',
          findingRevision: 1,
          field: 'scope',
          subject: 'Line',
          kind: 'deliverable',
          value: 'Line 1',
          unit: null,
          owner: 'freelancer',
          release: 'launch',
          condition: null,
          evidenceStatus: 'Confirmed',
          evidence: [
            {
              sourceId: crlfSource.sourceId,
              sourceRevision: 1,
              clauseId: 'cl-crlf',
              start: 0,
              end: 7, // directly between \r (6) and \n (7)
              quote: crlfText.slice(0, 7),
            },
          ],
          priorSupportedValue: null,
        },
      ],
      openDecisions: [],
      decisions: {},
      questions: [],
      lastCopy: null,
      sentCopy: null,
    };
    const crlfRes = validateAndParseImportDetailed(
      serializePublicProject(crlfProject)
    );
    expect(crlfRes.ok).toBe(false);
    if (!crlfRes.ok) {
      expect(
        crlfRes.issues.some((i) => i.code === 'crlf_pair_bisection')
      ).toBe(true);
    }

    // Windows reserved device names, invalid chars, and trailing dot/space rejected
    for (const badProjectId of [
      'CON',
      'con',
      'CON.json',
      'PRN',
      'AUX.txt',
      'nul.backup',
      'COM1',
      'com9.foo',
      'LPT1',
      'lpt9.bar',
      'proj:1',
      'proj*1',
      'proj?1',
      'proj"1',
      'proj<1',
      'proj>1',
      'proj|1',
      'proj.',
      'proj ',
    ]) {
      const pidEnv = createValidEnvelope() as unknown as Record<
        string,
        unknown
      >;
      (pidEnv['project'] as Record<string, unknown>)['projectId'] =
        badProjectId;
      (
        (pidEnv['project'] as Record<string, unknown>)['lastCopy'] as Record<
          string,
          unknown
        >
      )['projectId'] = badProjectId;
      (
        (pidEnv['project'] as Record<string, unknown>)['sentCopy'] as Record<
          string,
          unknown
        >
      )['projectId'] = badProjectId;
      expect(validateAndParseImportDetailed(JSON.stringify(pidEnv)).ok).toBe(
        false
      );
    }

    // Safe lookalikes remain allowed
    for (const okProjectId of ['COM0', 'COM10', 'console', 'proj alpha-café-1']) {
      const pidEnv = createValidEnvelope() as unknown as Record<
        string,
        unknown
      >;
      (pidEnv['project'] as Record<string, unknown>)['projectId'] = okProjectId;
      (
        (pidEnv['project'] as Record<string, unknown>)['lastCopy'] as Record<
          string,
          unknown
        >
      )['projectId'] = okProjectId;
      (
        (pidEnv['project'] as Record<string, unknown>)['sentCopy'] as Record<
          string,
          unknown
        >
      )['projectId'] = okProjectId;
      expect(validateAndParseImportDetailed(JSON.stringify(pidEnv)).ok).toBe(
        true
      );
    }
  });

  it('exposes backwards-compatible additive adapter helpers for AT21 callCounts/metadata', () => {
    const project = deepFreeze(createCleanFullProject());
    const opts = {
      exportedAtIso: '2026-12-29T19:00:00.000Z',
      callCounts: { localReviews: 5, aiAttempts: 1 },
    };

    const raw1 = recoveryAdapter.serializePublicProject(project, opts);
    const raw2 = recoveryAdapter.serializePublicProjectWithOptions(
      project,
      opts
    );
    expect(raw1).toBe(raw2);

    const detailed = recoveryAdapter.validateAndParseImportDetailed(raw1);
    expect(detailed.ok).toBe(true);
    if (!detailed.ok) return;
    expect(detailed.metadata.callCounts).toEqual({
      localReviews: 5,
      aiAttempts: 1,
      trustedForCostLimit: false,
    });
    expect(detailed.metadata.exportedAtIso).toBe('2026-12-29T19:00:00.000Z');
  });
});

describe('recovery module — replyCompare IDs, invisible/bidi hardening, surrogates, and subject cap', () => {
  it('accepts replyCompare slug d-reply-* IDs for matching reply.sourceId and open d-licences-* decisions, while rejecting malformed, oversized, cross-source, forged d-licences-*, and replyless IDs', () => {
    const base = createCleanFullProject();
    const withReplyCompareIds: Project = {
      ...base,
      openDecisions: [
        ...base.openDecisions,
        {
          decisionId: 'd-licences-OD-01',
          affectedFindingIds: [],
          affectedFindingRevisions: {},
          field: 'licences',
          subject: 'Image licences',
          release: 'launch',
          hasConflict: false,
          possibleFeeChange: true,
          sourceOrder: 2,
        },
      ],
      questions: [
        ...base.questions,
        {
          questionId: 'Q-rc-basic',
          affectedDecisionIds: ['d-reply-src-reply-1-featurescope-banner-images-launch'],
          release: 'launch',
          priorityGroup: 'reply',
          wording: 'Are banner images in launch scope?',
          selected: true,
          reviewedRevision: 3,
        },
        {
          questionId: 'Q-rc-suffix-2',
          affectedDecisionIds: ['d-reply-src-reply-1-featurescope-banner-images-later-2'],
          release: 'later',
          priorityGroup: 'reply',
          wording: 'Should the second banner set wait until later?',
          selected: false,
          reviewedRevision: 3,
        },
        {
          questionId: 'Q-rc-suffix-10',
          affectedDecisionIds: ['d-reply-src-reply-1-date-launch-launch-10'],
          release: 'launch',
          priorityGroup: 'reply',
          wording: 'Which launch date applies?',
          selected: false,
          reviewedRevision: 3,
        },
        {
          questionId: 'Q-rc-item-fallback',
          affectedDecisionIds: ['d-reply-src-reply-1-item-item-unknown'],
          release: 'unknown',
          priorityGroup: 'reply',
          wording: 'Can you clarify this reply item?',
          selected: false,
          reviewedRevision: 3,
        },
        {
          questionId: 'Q-rc-licences-open',
          affectedDecisionIds: ['d-licences-OD-01'],
          release: 'launch',
          priorityGroup: 'reply',
          wording: 'Who covers image licences?',
          selected: false,
          reviewedRevision: 3,
        },
      ],
    };

    expect(
      validateAndParseImportDetailed(serializePublicProject(withReplyCompareIds))
        .ok
    ).toBe(true);

    // Malformed, cross-source, invalid-suffix, uppercase, and forged d-licences-* IDs rejected.
    for (const badId of [
      'd-reply-src-reply-1-featurescope-banner-images-launch-1',
      'd-reply-src-reply-1-featurescope-banner-images-launch-0',
      'd-reply-src-reply-1-featurescope-banner-images-launch-02',
      'd-reply-src-reply-1-onlyone-launch',
      'd-reply-src-reply-1-a--b-launch',
      'd-reply-src-reply-1-FeatureScope-banner-launch',
      'd-reply-src-reply-1-featurescope-banner-someday',
      'd-reply-src-reply-1-featurescope-banner-launch-extra',
      'd-reply-src-other-featurescope-banner-images-launch',
      'd-licences-OD-999',
    ]) {
      const env = JSON.parse(
        serializePublicProject(withReplyCompareIds)
      ) as Record<string, unknown>;
      (
        ((env['project'] as Record<string, unknown>)['questions'] as Array<
          Record<string, unknown>
        >)[3]!
      )['affectedDecisionIds'] = [badId];
      const res = validateAndParseImportDetailed(JSON.stringify(env));
      expect(res.ok, badId).toBe(false);
      if (!res.ok) {
        expect(
          res.issues.some((i) => i.code === 'unknown_decision_reference'),
          badId
        ).toBe(true);
      }
    }

    // Oversized d-reply-* ID (> MAX_RECOVERY_ID_LENGTH) rejected as invalid_decision_id.
    const oversizedEnv = JSON.parse(
      serializePublicProject(withReplyCompareIds)
    ) as Record<string, unknown>;
    const oversizedId = `d-reply-src-reply-1-featurescope-${'a'.repeat(MAX_RECOVERY_ID_LENGTH)}-launch`;
    expect(oversizedId.length).toBeGreaterThan(MAX_RECOVERY_ID_LENGTH);
    (
      ((oversizedEnv['project'] as Record<string, unknown>)['questions'] as Array<
        Record<string, unknown>
      >)[3]!
    )['affectedDecisionIds'] = [oversizedId];
    const oversizedRes = validateAndParseImportDetailed(
      JSON.stringify(oversizedEnv)
    );
    expect(oversizedRes.ok).toBe(false);
    if (!oversizedRes.ok) {
      expect(
        oversizedRes.issues.some((i) => i.code === 'invalid_decision_id')
      ).toBe(true);
    }

    // Regex metacharacters in reply.sourceId match literally for slug IDs too.
    const specialSourceId = 'reply-proj alpha-café.(v1)+[a]';
    const specialReply: Source = {
      sourceId: specialSourceId,
      kind: 'reply',
      sourceRevision: 2,
      originalText: 'Confirm cafe scope.',
    };
    const specialProject: Project = {
      projectId: 'proj alpha-café',
      draftRevision: 2,
      activeRequest: SAMPLE_SOURCE,
      clauses: [
        ...SAMPLE_CLAUSES,
        {
          sourceId: specialSourceId,
          sourceRevision: 2,
          clauseId: 'cl-special-slug-1',
          displayLabel: 'Reply 2',
          start: 0,
          end: specialReply.originalText.length,
          text: specialReply.originalText,
        },
      ],
      reply: specialReply,
      findings: [],
      openDecisions: [],
      decisions: {},
      questions: [
        {
          questionId: 'Q-special-slug',
          affectedDecisionIds: [
            `d-reply-${specialSourceId}-featurescope-cafe-scope-unknown`,
          ],
          release: 'unknown',
          priorityGroup: 'reply',
          wording: 'Confirm cafe scope?',
          selected: true,
          reviewedRevision: 2,
        },
      ],
      lastCopy: null,
      sentCopy: null,
    };
    expect(
      validateAndParseImportDetailed(serializePublicProject(specialProject)).ok
    ).toBe(true);

    const wildcardProject: Project = {
      ...specialProject,
      questions: [
        {
          ...specialProject.questions[0]!,
          affectedDecisionIds: [
            'd-reply-reply-proj alpha-caféX(v1)+[a]-featurescope-cafe-scope-unknown',
          ],
        },
      ],
    };
    const wildcardRes = validateAndParseImportDetailed(
      serializePublicProject(wildcardProject)
    );
    expect(wildcardRes.ok).toBe(false);
    if (!wildcardRes.ok) {
      expect(
        wildcardRes.issues.some((i) => i.code === 'unknown_decision_reference')
      ).toBe(true);
    }

    // Slug d-reply-* rejected when reply is null.
    const noReplyProject: Project = {
      projectId: 'proj-no-reply',
      draftRevision: 1,
      activeRequest: SAMPLE_SOURCE,
      clauses: [...SAMPLE_CLAUSES],
      reply: null,
      findings: [],
      openDecisions: [],
      decisions: {},
      questions: [
        {
          questionId: 'Q-no-reply-slug',
          affectedDecisionIds: ['d-reply-src-reply-1-featurescope-banner-launch'],
          release: 'launch',
          priorityGroup: 'reply',
          wording: 'Orphan reply decision?',
          selected: false,
          reviewedRevision: 1,
        },
      ],
      lastCopy: null,
      sentCopy: null,
    };
    const noReplyRes = validateAndParseImportDetailed(
      serializePublicProject(noReplyProject)
    );
    expect(noReplyRes.ok).toBe(false);
    if (!noReplyRes.ok) {
      expect(
        noReplyRes.issues.some((i) => i.code === 'unknown_decision_reference')
      ).toBe(true);
    }
  });

  it('accepts manual reply change d-reply-manual-rc-<positive-int> IDs only when reply is present, rejecting malformed, forged, oversized, and replyless variants', () => {
    const base = createCleanFullProject();
    expect(
      base.openDecisions.some((d) =>
        d.decisionId.startsWith('d-reply-manual-rc-')
      )
    ).toBe(false);

    const withManualIds: Project = {
      ...base,
      questions: [
        ...base.questions,
        {
          questionId: 'Q-manual-rc-seq',
          affectedDecisionIds: ['d-reply-manual-rc-1'],
          release: 'unknown',
          priorityGroup: 'reply',
          wording: 'Should this manual reply change be confirmed?',
          selected: true,
          reviewedRevision: 3,
        },
        {
          questionId: 'Q-manual-rc-legacy',
          affectedDecisionIds: ['d-reply-manual-rc-1735500000000'],
          release: 'unknown',
          priorityGroup: 'reply',
          wording: 'Should this legacy manual reply change be confirmed?',
          selected: false,
          reviewedRevision: 3,
        },
      ],
    };

    const okRes = validateAndParseImportDetailed(
      serializePublicProject(withManualIds)
    );
    expect(okRes.ok).toBe(true);
    if (okRes.ok) {
      const qIds = okRes.project.questions.flatMap(
        (q) => q.affectedDecisionIds
      );
      expect(qIds).toContain('d-reply-manual-rc-1');
      expect(qIds).toContain('d-reply-manual-rc-1735500000000');
    }

    // Malformed / forged variants rejected even when reply is present.
    for (const badId of [
      'd-reply-manual-rc-0',
      'd-reply-manual-rc-01',
      'd-reply-manual-rc-abc',
      'd-reply-manual-rc-',
      'd-reply-manual-rc-1;evil',
      'd-reply-manual-rc-1-extra',
    ]) {
      const env = JSON.parse(
        serializePublicProject(withManualIds)
      ) as Record<string, unknown>;
      (
        ((env['project'] as Record<string, unknown>)['questions'] as Array<
          Record<string, unknown>
        >)[3]!
      )['affectedDecisionIds'] = [badId];
      const res = validateAndParseImportDetailed(JSON.stringify(env));
      expect(res.ok, badId).toBe(false);
      if (!res.ok) {
        expect(
          res.issues.some((i) => i.code === 'unknown_decision_reference'),
          badId
        ).toBe(true);
      }
    }

    // Oversized manual ID (> MAX_RECOVERY_ID_LENGTH) rejected as invalid_decision_id.
    const oversizedId = `d-reply-manual-rc-${'1'.repeat(200)}`;
    expect(oversizedId.length).toBeGreaterThan(MAX_RECOVERY_ID_LENGTH);
    const oversizedEnv = JSON.parse(
      serializePublicProject(withManualIds)
    ) as Record<string, unknown>;
    (
      ((oversizedEnv['project'] as Record<string, unknown>)['questions'] as Array<
        Record<string, unknown>
      >)[3]!
    )['affectedDecisionIds'] = [oversizedId];
    const oversizedRes = validateAndParseImportDetailed(
      JSON.stringify(oversizedEnv)
    );
    expect(oversizedRes.ok).toBe(false);
    if (!oversizedRes.ok) {
      expect(
        oversizedRes.issues.some((i) => i.code === 'invalid_decision_id')
      ).toBe(true);
    }

    // Manual d-reply-manual-rc-* rejected when reply is null.
    const noReplyProject: Project = {
      projectId: 'proj-no-reply-manual',
      draftRevision: 1,
      activeRequest: SAMPLE_SOURCE,
      clauses: [...SAMPLE_CLAUSES],
      reply: null,
      findings: [],
      openDecisions: [],
      decisions: {},
      questions: [
        {
          questionId: 'Q-no-reply-manual',
          affectedDecisionIds: ['d-reply-manual-rc-1'],
          release: 'unknown',
          priorityGroup: 'reply',
          wording: 'Orphan manual reply decision?',
          selected: false,
          reviewedRevision: 1,
        },
      ],
      lastCopy: null,
      sentCopy: null,
    };
    const noReplyRes = validateAndParseImportDetailed(
      serializePublicProject(noReplyProject)
    );
    expect(noReplyRes.ok).toBe(false);
    if (!noReplyRes.ok) {
      expect(
        noReplyRes.issues.some((i) => i.code === 'unknown_decision_reference')
      ).toBe(true);
    }
  });

  it('rejects invisible/bidi/line-separator characters in IDs, invisible-only structural strings, and obfuscated keys while preserving ZWJ emoji sequences', () => {
    const invisibleChars = [
      '\u034F',
      '\u115F',
      '\u1160',
      '\u17B4',
      '\u17B5',
      '\u180E',
      '\u200B',
      '\u2028',
      '\u2029',
      '\u2060',
      '\u2800',
      '\u3164',
      '\uFEFF',
      '\u061C',
      '\u202A',
      '\u202E',
      '\u2066',
      '\u2069',
    ];

    for (const ch of invisibleChars) {
      const env = createValidEnvelope() as unknown as Record<string, unknown>;
      const dirtyId = `F${ch}01`;
      (
        (env['project'] as Record<string, unknown>)['findings'] as Array<
          Record<string, unknown>
        >
      )[0]!['findingId'] = dirtyId;
      const res = validateAndParseImportDetailed(JSON.stringify(env));
      expect(res.ok, `codepoint U+${ch.charCodeAt(0).toString(16)}`).toBe(false);
      if (!res.ok) {
        expect(
          res.issues.some((i) => i.code === 'invalid_finding_id'),
          `codepoint U+${ch.charCodeAt(0).toString(16)}`
        ).toBe(true);
        expect(res.error).not.toContain(ch);
        for (const issue of res.issues) {
          expect(issue.path).not.toContain(ch);
          expect(issue.message).not.toContain(ch);
        }
      }

      // Also inject as an unknown decisions map key to prove sanitizeForMessage strips ch.
      const mapEnv = createValidEnvelope() as unknown as Record<string, unknown>;
      (
        (mapEnv['project'] as Record<string, unknown>)['decisions'] as Record<
          string,
          unknown
        >
      )[dirtyId] = {
        findingId: dirtyId,
        reviewedRevision: 1,
        acceptState: 'Pending',
        agreementState: 'Unverified',
        conflictEvidence: [],
        dependencyIds: [],
      };
      const mapRes = validateAndParseImportDetailed(JSON.stringify(mapEnv));
      expect(mapRes.ok, `map U+${ch.charCodeAt(0).toString(16)}`).toBe(false);
      if (!mapRes.ok) {
        expect(mapRes.error).not.toContain(ch);
        expect(mapRes.error).toContain('F01');
        for (const issue of mapRes.issues) {
          expect(issue.path).not.toContain(ch);
          expect(issue.message).not.toContain(ch);
        }
      }
    }

    // Invisible-only structural fields rejected.
    for (const [label, mutate] of [
      [
        'clause.displayLabel',
        (p: Record<string, unknown>) => {
          (p['clauses'] as Array<Record<string, unknown>>)[0]!['displayLabel'] =
            '\u200B\u2800';
        },
      ],
      [
        'finding.field',
        (p: Record<string, unknown>) => {
          (p['findings'] as Array<Record<string, unknown>>)[0]!['field'] =
            '\u3164';
        },
      ],
      [
        'openDecision.field',
        (p: Record<string, unknown>) => {
          (p['openDecisions'] as Array<Record<string, unknown>>)[0]!['field'] =
            '\uFEFF';
        },
      ],
      [
        'question.priorityGroup',
        (p: Record<string, unknown>) => {
          (p['questions'] as Array<Record<string, unknown>>)[0]![
            'priorityGroup'
          ] = '\u115F\u1160';
        },
      ],
    ] as const) {
      const env = createValidEnvelope() as unknown as Record<string, unknown>;
      mutate(env['project'] as Record<string, unknown>);
      expect(validateAndParseImportDetailed(JSON.stringify(env)).ok, label).toBe(
        false
      );
    }

    // Newly added extra invisible chars cannot obfuscate forbidden keys.
    for (const key of [
      'api\u115FKey',
      'private\u1160Notes',
      'mask\u17B4Map',
      'mask\u17B5Map',
      'api\u2060Key',
      'api\u2800Key',
      'private\u3164Notes',
      'private\uFEFFNotes',
    ]) {
      const env = createValidEnvelope() as unknown as Record<string, unknown>;
      (env['project'] as Record<string, unknown>)[key] = 'hidden-secret-42';
      const res = validateAndParseImportDetailed(JSON.stringify(env));
      expect(res.ok, key).toBe(false);
      if (!res.ok) {
        expect(res.issues[0]?.code).toBe('forbidden_key');
        expect(res.error).not.toContain('hidden-secret-42');
      }
    }

    // Valid ZWJ emoji sequences (\u200D) must be preserved in client text, quotes, values, wording, and derived questionId.
    const zwjText = 'Team 👨‍👩‍👧 and engineer 👩‍💻 launch site 🚀';
    const zwjSource: Source = {
      sourceId: 'src-zwj',
      kind: 'request',
      sourceRevision: 1,
      originalText: zwjText,
    };
    const zwjProject: Project = {
      projectId: 'proj-zwj',
      draftRevision: 1,
      activeRequest: zwjSource,
      clauses: [
        {
          sourceId: zwjSource.sourceId,
          sourceRevision: 1,
          clauseId: 'cl-zwj-1',
          displayLabel: 'R1 👨‍👩‍👧',
          start: 0,
          end: zwjText.length,
          text: zwjText,
        },
      ],
      reply: null,
      findings: [
        {
          findingId: 'F-zwj-1',
          findingRevision: 1,
          field: 'audience',
          subject: 'Families 👨‍👩‍👧 & devs 👩‍💻',
          kind: 'fact',
          value: zwjText,
          unit: null,
          owner: 'client',
          release: 'launch',
          condition: 'If 👩‍💻 confirms',
          evidenceStatus: 'Confirmed',
          evidence: [
            {
              sourceId: zwjSource.sourceId,
              sourceRevision: 1,
              clauseId: 'cl-zwj-1',
              start: 0,
              end: zwjText.length,
              quote: zwjText,
            },
          ],
          priorSupportedValue: 'Old 👨‍👩‍👧 copy',
        },
      ],
      openDecisions: [
        {
          decisionId: 'OD-zwj-1',
          affectedFindingIds: ['F-zwj-1'],
          affectedFindingRevisions: { 'F-zwj-1': 1 },
          field: 'audience',
          subject: 'Families 👨‍👩‍👧 & devs 👩‍💻',
          release: 'launch',
          hasConflict: false,
          possibleFeeChange: false,
          sourceOrder: 0,
        },
      ],
      decisions: {},
      questions: [
        {
          questionId: JSON.stringify([
            'audience',
            'Families 👨‍👩‍👧 & devs 👩‍💻',
            'launch',
          ]),
          affectedDecisionIds: ['OD-zwj-1'],
          release: 'launch',
          priorityGroup: 'clarity',
          wording: 'Confirm content for 👨‍👩‍👧 and 👩‍💻?',
          selected: true,
          reviewedRevision: 1,
        },
      ],
      lastCopy: null,
      sentCopy: null,
    };
    const zwjRes = validateAndParseImportDetailed(
      serializePublicProject(zwjProject)
    );
    expect(zwjRes.ok).toBe(true);
    if (zwjRes.ok) {
      expect(zwjRes.project).toEqual(zwjProject);
    }
  });

  it('rejects lone UTF-16 surrogates across IDs, findings, history, openDecisions, and questions', () => {
    const cases: Array<{
      label: string;
      code: string;
      mutate: (env: Record<string, unknown>) => void;
    }> = [
      {
        label: 'finding.findingId',
        code: 'invalid_finding_id',
        mutate: (env) => {
          (
            (env['project'] as Record<string, unknown>)['findings'] as Array<
              Record<string, unknown>
            >
          )[0]!['findingId'] = 'F-\uD83D-1';
        },
      },
      {
        label: 'finding.subject',
        code: 'invalid_finding_subject',
        mutate: (env) => {
          (
            (env['project'] as Record<string, unknown>)['findings'] as Array<
              Record<string, unknown>
            >
          )[0]!['subject'] = 'Website \uD83D';
        },
      },
      {
        label: 'finding.value',
        code: 'invalid_finding_value',
        mutate: (env) => {
          (
            (env['project'] as Record<string, unknown>)['findings'] as Array<
              Record<string, unknown>
            >
          )[0]!['value'] = 'Modern \uDE80 site';
        },
      },
      {
        label: 'finding.unit',
        code: 'invalid_finding_unit',
        mutate: (env) => {
          (
            (env['project'] as Record<string, unknown>)['findings'] as Array<
              Record<string, unknown>
            >
          )[0]!['unit'] = 'page\uD83D';
        },
      },
      {
        label: 'finding.condition',
        code: 'invalid_finding_condition',
        mutate: (env) => {
          (
            (env['project'] as Record<string, unknown>)['findings'] as Array<
              Record<string, unknown>
            >
          )[0]!['condition'] = 'if \uDE80 approved';
        },
      },
      {
        label: 'finding.priorSupportedValue',
        code: 'invalid_prior_value',
        mutate: (env) => {
          (
            (env['project'] as Record<string, unknown>)['findings'] as Array<
              Record<string, unknown>
            >
          )[0]!['priorSupportedValue'] = 'Basic \uD83D';
        },
      },
      {
        label: 'history[].priorSupportedValue',
        code: 'invalid_history_entry',
        mutate: (env) => {
          (env['history'] as Array<Record<string, unknown>>)[0]![
            'priorSupportedValue'
          ] = 'Basic \uD83D';
        },
      },
      {
        label: 'history[].currentValue',
        code: 'invalid_history_entry',
        mutate: (env) => {
          (env['history'] as Array<Record<string, unknown>>)[0]![
            'currentValue'
          ] = 'Modern \uDE80';
        },
      },
      {
        label: 'openDecision.subject',
        code: 'invalid_subject',
        mutate: (env) => {
          (
            (env['project'] as Record<string, unknown>)[
              'openDecisions'
            ] as Array<Record<string, unknown>>
          )[0]!['subject'] = 'Banner \uD83D';
        },
      },
      {
        label: 'question.questionId',
        code: 'invalid_question_id',
        mutate: (env) => {
          (
            (env['project'] as Record<string, unknown>)['questions'] as Array<
              Record<string, unknown>
            >
          )[0]!['questionId'] = 'Q-\uDE80';
        },
      },
      {
        label: 'question.wording',
        code: 'invalid_wording',
        mutate: (env) => {
          (
            (env['project'] as Record<string, unknown>)['questions'] as Array<
              Record<string, unknown>
            >
          )[0]!['wording'] = 'Confirm \uD83D scope?';
        },
      },
      {
        label: 'lastCopy.reviewedFieldValues value',
        code: 'invalid_reviewed_field_value',
        mutate: (env) => {
          (
            (
              (env['project'] as Record<string, unknown>)['lastCopy'] as Record<
                string,
                unknown
              >
            )['reviewedFieldValues'] as Record<string, unknown>
          )['website'] = '\uD800';
        },
      },
      {
        label: 'sentCopy.reviewedFieldValues value',
        code: 'invalid_reviewed_field_value',
        mutate: (env) => {
          (
            (
              (env['project'] as Record<string, unknown>)['sentCopy'] as Record<
                string,
                unknown
              >
            )['reviewedFieldValues'] as Record<string, unknown>
          )['website'] = '\uD800';
        },
      },
    ];

    for (const c of cases) {
      const env = createValidEnvelope() as unknown as Record<string, unknown>;
      c.mutate(env);
      const res = validateAndParseImportDetailed(JSON.stringify(env));
      expect(res.ok, c.label).toBe(false);
      if (!res.ok) {
        expect(
          res.issues.some((i) => i.code === c.code),
          `${c.label}: ${JSON.stringify(res.issues)}`
        ).toBe(true);
      }
    }
  });

  it('caps openDecision.subject at MAX_RECOVERY_QUESTION_ID_LENGTH (1024)', () => {
    const okEnv = createValidEnvelope() as unknown as Record<string, unknown>;
    (
      (okEnv['project'] as Record<string, unknown>)['openDecisions'] as Array<
        Record<string, unknown>
      >
    )[0]!['subject'] = 's'.repeat(MAX_RECOVERY_QUESTION_ID_LENGTH);
    expect(validateAndParseImportDetailed(JSON.stringify(okEnv)).ok).toBe(true);

    const badEnv = createValidEnvelope() as unknown as Record<string, unknown>;
    (
      (badEnv['project'] as Record<string, unknown>)['openDecisions'] as Array<
        Record<string, unknown>
      >
    )[0]!['subject'] = 's'.repeat(MAX_RECOVERY_QUESTION_ID_LENGTH + 1);
    const badRes = validateAndParseImportDetailed(JSON.stringify(badEnv));
    expect(badRes.ok).toBe(false);
    if (!badRes.ok) {
      expect(badRes.issues.some((i) => i.code === 'invalid_subject')).toBe(
        true
      );
    }
  });

  it('rejects bare consent keys with boolean true values using forbidden_key', () => {
    for (const key of ['consent', 'consentGranted', 'userConsent']) {
      const env = createValidEnvelope() as unknown as Record<string, unknown>;
      const project = env['project'] as Record<string, unknown>;
      project[key] = true;
      const res = validateAndParseImportDetailed(JSON.stringify(env));
      expect(res.ok, key).toBe(false);
      if (!res.ok) {
        expect(
          res.issues.some((i) => i.code === 'forbidden_key'),
          `${key}: ${JSON.stringify(res.issues)}`
        ).toBe(true);
      }
    }
  });
});
