import { describe, expect, it, vi } from 'vitest';
import {
  isAcceptanceEligible,
  type Clause,
  type Evidence,
  type Finding,
  type OpenDecision,
  type Project,
  type Question,
  type ReviewDecision,
  type Snapshot,
  type Source,
} from '../contracts';
import {
  analyzeRequest,
  compareReply,
  evaluateMaterialEdit,
  type ReplyComparisonResult,
} from '../analysis';
import {
  getReviewedSelection,
  markReplyDecisions,
  questionsAdapter,
  reconcileProjectQuestionState,
  toProjectQuestions,
} from '../questions/adapter';
import { questionBank } from '../questions/questionBank';
import { reduceQuestionSelection } from '../questions/questionSelection';
import {
  formatAllChecked,
  formatBrief,
  formatChecklist,
  formatQuestions,
  outputsAdapter,
} from './index';
import {
  RECOVERY_SCHEMA_VERSION,
  recoveryAdapter,
  serializePublicProject,
  validateAndParseImportDetailed,
} from '../recovery';

const WALKTHROUGH_REQUEST =
  'We need a modern site quickly. Maybe add payments later. We have some photos. Can you handle images? No login for launch.';

const WALKTHROUGH_REPLY =
  'We\u2019ll send the product shots. Please find two banner images. Customers should sign in to see their orders.';

const DEV02_BASE_REQUEST = 'Build five pages. No login at launch.';
const DEV02_MUTATED_REQUEST = 'No login at launch. Build seven pages.';
const DEV03_REQUEST =
  'No payments at launch. Add payments only if finance approves.';
const DEV04_REQUEST = 'We have some photos. Can you handle images?';
const DEV05_REQUEST =
  "We'll send product shots. Please find two banner images.";
const DEV11_REQUEST =
  'Budget is ₹40,000. We may raise it to ₹50,000 if approved.';
const AT01_BAKERY_REQUEST =
  'Create a minimalist bakery storefront with 8 pages by 15 January 2027. Clients will supply recipes.';
const AT03_UNICODE_REQUEST =
  '🚀🎉 Launch “v2” budget: ₹40,000; don’t miss Friday!';
const AT05_AMBIGUOUS_NEGATIONS = [
  "Don't build search or analytics unless we confirm both.",
  'No login and no payments unless finance approves.',
  'Exclude blog or forum if delayed.',
] as const;
const AT18_COMPLETE_REQUEST =
  'Build a 5-page website for local bakery customers to browse menus and place enquiry requests, launching on 15 January 2027. Design should be clean, using https://example-bakery.test as our reference. We will supply 10 product photos and cover royalty-free licences. Our budget is ₹50,000 with 2 rounds of revisions. We will arrange hosting on Netlify and provide the final copy. Priya Nair will approve the site once all enquiry forms work on mobile. No login at launch.';

const FIXED_EXPORT_ISO = '2026-12-29T12:00:00.000Z';
const FIXED_COPY_ISO = '2026-12-29T10:00:00.000Z';
const FIXED_SENT_ISO = '2026-12-29T11:00:00.000Z';

function makeSource(
  sourceId: string,
  kind: Source['kind'],
  sourceRevision: number,
  originalText: string,
): Source {
  return { sourceId, kind, sourceRevision, originalText };
}

function acceptFinding(
  decisions: Readonly<Record<string, ReviewDecision>>,
  finding: Finding,
): Record<string, ReviewDecision> {
  return {
    ...decisions,
    [finding.findingId]: {
      findingId: finding.findingId,
      reviewedRevision: finding.findingRevision,
      acceptState: 'Accepted',
      agreementState: 'Unverified',
      conflictEvidence: [],
      dependencyIds: [],
    },
  };
}

function buildReviewedFieldValues(
  project: Project,
): Record<string, string> {
  const values: Record<string, string> = {};
  for (const finding of project.findings) {
    if (finding.evidenceStatus !== 'Missing') {
      values[finding.findingId] = finding.value;
      if (finding.field && !(finding.field in values)) {
        values[finding.field] = finding.value;
      }
    }
  }
  return values;
}

function makeSnapshot(params: {
  snapshotId: string;
  project: Project;
  exactClientText: string;
  copyMethod: Snapshot['copyMethod'];
  createdAtIso: string;
  reviewedFieldValues?: Readonly<Record<string, string>>;
}): Snapshot {
  const { project } = params;
  const sourceRevisions: Record<string, number> = {};
  if (project.activeRequest) {
    sourceRevisions[project.activeRequest.sourceId] =
      project.activeRequest.sourceRevision;
  }
  if (project.reply) {
    sourceRevisions[project.reply.sourceId] = project.reply.sourceRevision;
  }
  return {
    snapshotId: params.snapshotId,
    projectId: project.projectId,
    draftRevision: project.draftRevision,
    sourceRevisions,
    exactClientText: params.exactClientText,
    reviewedFieldValues:
      params.reviewedFieldValues ?? buildReviewedFieldValues(project),
    decisions: Object.values(project.decisions),
    copyMethod: params.copyMethod,
    createdAtIso: params.createdAtIso,
  };
}

function mergeReplyIntoProject(
  project: Project,
  replySource: Source,
  diff: ReplyComparisonResult,
  nextDraftRevision: number,
  nextQuestions: readonly Question[],
): Project {
  const updatedById = new Map(
    diff.updatedFindings.map((finding) => [finding.findingId, finding]),
  );
  const existingIds = new Set(project.findings.map((f) => f.findingId));
  const mergedFindings: Finding[] = [
    ...project.findings.map((f) => updatedById.get(f.findingId) ?? f),
    ...diff.findings.filter((f) => !existingIds.has(f.findingId)),
  ];

  const invalidatedSet = new Set(diff.invalidatedFindingIds);
  const mergedDecisions: Record<string, ReviewDecision> = {
    ...project.decisions,
  };
  for (const id of invalidatedSet) {
    const prev = mergedDecisions[id];
    const updated = updatedById.get(id);
    if (prev && updated) {
      mergedDecisions[id] = {
        ...prev,
        reviewedRevision: updated.findingRevision,
        acceptState: 'Pending',
        agreementState: 'Unverified',
      };
    } else if (prev) {
      mergedDecisions[id] = {
        ...prev,
        acceptState: 'Pending',
        agreementState: 'Unverified',
      };
    }
  }

  return {
    ...project,
    draftRevision: nextDraftRevision,
    reply: replySource,
    clauses: [...project.clauses, ...diff.clauses],
    findings: mergedFindings,
    openDecisions: diff.openDecisions,
    decisions: mergedDecisions,
    questions: nextQuestions,
  };
}

function assertExactUtf16Slices(
  project: Project,
  replyChanges?: readonly {
    readonly evidence: Evidence | null;
    readonly replyQuote: string | null;
  }[],
): void {
  const sourceById = new Map<string, Source>();
  if (project.activeRequest) {
    sourceById.set(project.activeRequest.sourceId, project.activeRequest);
  }
  if (project.reply) {
    sourceById.set(project.reply.sourceId, project.reply);
  }

  const clauseById = new Map<string, Clause>();
  for (const clause of project.clauses) {
    const src = sourceById.get(clause.sourceId);
    expect(src, `Clause ${clause.clauseId} source missing`).toBeDefined();
    expect(clause.sourceRevision).toBe(src!.sourceRevision);
    expect(src!.originalText.slice(clause.start, clause.end)).toBe(clause.text);
    const startCode = src!.originalText.charCodeAt(clause.start);
    expect(startCode >= 0xdc00 && startCode <= 0xdfff).toBe(false);
    clauseById.set(clause.clauseId, clause);
  }

  for (const finding of project.findings) {
    if (finding.evidenceStatus === 'Missing') {
      expect(finding.evidence).toEqual([]);
      continue;
    }
    for (const ev of finding.evidence) {
      const src = sourceById.get(ev.sourceId);
      expect(src, `Finding ${finding.findingId} evidence source missing`).toBeDefined();
      expect(ev.sourceRevision).toBe(src!.sourceRevision);
      expect(src!.originalText.slice(ev.start, ev.end)).toBe(ev.quote);
      const startCode = src!.originalText.charCodeAt(ev.start);
      expect(startCode >= 0xdc00 && startCode <= 0xdfff).toBe(false);
      const clause = clauseById.get(ev.clauseId);
      expect(clause, `Evidence clause ${ev.clauseId} missing`).toBeDefined();
      expect(ev.start).toBeGreaterThanOrEqual(clause!.start);
      expect(ev.end).toBeLessThanOrEqual(clause!.end);
    }
  }

  if (replyChanges) {
    for (const change of replyChanges) {
      if (change.evidence !== null) {
        const src = sourceById.get(change.evidence.sourceId);
        expect(src, 'Reply change evidence source missing').toBeDefined();
        expect(change.evidence.sourceRevision).toBe(src!.sourceRevision);
        expect(
          src!.originalText.slice(change.evidence.start, change.evidence.end),
        ).toBe(change.evidence.quote);
        if (change.replyQuote !== null) {
          expect(change.evidence.quote).toBe(change.replyQuote);
        }
      }
    }
  }
}

function roundTripAndAssertByteIdentical(
  project: Project,
  selectedQuestions: readonly Question[],
) {
  const before = outputsAdapter.formatAll({ project, selectedQuestions });
  expect(before).not.toBeNull();
  expect(before!.sourceLabel).toBe('mansi_formatter');

  const checkedBefore = formatAllChecked({
    project,
    selectedQuestions,
    expectedDraftRevision: project.draftRevision,
  });
  expect(checkedBefore).toEqual(before);

  const json = serializePublicProject(project, {
    exportedAtIso: FIXED_EXPORT_ISO,
    callCounts: { localReviews: 1, aiAttempts: 0 },
  });
  const imported = validateAndParseImportDetailed(json);
  expect(
    imported.ok,
    imported.ok ? '' : `Import failed: ${imported.error} | ${JSON.stringify(imported.issues)}`,
  ).toBe(true);
  if (!imported.ok) {
    throw new Error(`Round-trip import failed: ${imported.error}`);
  }

  expect(imported.metadata.formatVersion).toBe(RECOVERY_SCHEMA_VERSION);
  expect(imported.metadata.requiresFreshReview).toBe(true);
  expect(imported.metadata.requiresFreshPermission).toBe(true);
  expect(imported.metadata.callCounts.trustedForCostLimit).toBe(false);

  assertExactUtf16Slices(imported.project);

  const importedSelected = imported.project.questions.filter((q) => q.selected);
  const after = outputsAdapter.formatAll({
    project: imported.project,
    selectedQuestions: importedSelected,
  });
  expect(after).not.toBeNull();
  expect(after!.sourceLabel).toBe('mansi_formatter');
  expect(after!.draftRevision).toBe(before!.draftRevision);
  expect(after!.brief).toBe(before!.brief);
  expect(after!.checklist).toBe(before!.checklist);
  expect(after!.questions).toBe(before!.questions);

  return { before: before!, after: after!, json, imported };
}

function buildAnalyzedProject(
  projectId: string,
  requestText: string,
  options?: {
    sourceId?: string;
    draftRevision?: number;
    acceptPredicate?: (finding: Finding) => boolean;
  },
) {
  const source = makeSource(
    options?.sourceId ?? `src-${projectId}-req`,
    'request',
    1,
    requestText,
  );
  const analysis = analyzeRequest(source);
  const draftRevision = options?.draftRevision ?? 1;

  let decisions: Record<string, ReviewDecision> = {};
  if (options?.acceptPredicate) {
    for (const finding of analysis.findings) {
      if (isAcceptanceEligible(finding) && options.acceptPredicate(finding)) {
        decisions = acceptFinding(decisions, finding);
      }
    }
  }

  const questionState = reconcileProjectQuestionState({
    openDecisions: analysis.openDecisions,
    existingQuestions: [],
    draftRevision,
  });
  const selectedQuestions = getReviewedSelection(questionState, draftRevision);
  expect(selectedQuestions).not.toBeNull();

  const project: Project = {
    projectId,
    draftRevision,
    activeRequest: source,
    clauses: analysis.clauses,
    reply: null,
    findings: analysis.findings,
    openDecisions: analysis.openDecisions,
    decisions,
    questions: toProjectQuestions(questionState),
    lastCopy: null,
    sentCopy: null,
  };

  assertExactUtf16Slices(project);
  return {
    source,
    analysis,
    questionState,
    selectedQuestions: selectedQuestions!,
    project,
  };
}

function stripJsonKeyDuplicates(validJson: string): string {
  const marker = '"draftRevision": ';
  const idx = validJson.indexOf(marker);
  if (idx === -1) {
    throw new Error('Could not find draftRevision key to duplicate');
  }
  const lineEnd = validJson.indexOf('\n', idx);
  const line = validJson.slice(idx, lineEnd);
  return `${validJson.slice(0, lineEnd + 1)}    ${line}\n${validJson.slice(lineEnd + 1)}`;
}

describe('Full Pipeline End-to-End Integration (ZERO mocks: analysis -> questions -> outputs -> recovery -> outputs)', () => {
  it('1. Walkthrough end-to-end (AT21): accept Website build only, copy/mark sent, paste curly-apostrophe reply, verify top 3, checklist, distinctions, UTF-16 slices, and byte-for-byte round-trip', () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');

    // Step 1: Analyze initial walkthrough request
    const reqSource = makeSource('src-at21-req', 'request', 1, WALKTHROUGH_REQUEST);
    const initialAnalysis = analyzeRequest(reqSource);
    const websiteFinding = initialAnalysis.findings.find(
      (f) => f.subject === 'Website build' && isAcceptanceEligible(f),
    );
    expect(websiteFinding).toBeDefined();

    // Accept Website build ONLY
    const initialQuestionState = reconcileProjectQuestionState({
      openDecisions: initialAnalysis.openDecisions,
      existingQuestions: [],
      draftRevision: 2,
    });
    expect(
      initialQuestionState.rankedQuestions.slice(0, 3).map((q) => q.field),
    ).toEqual(['purpose', 'launch', 'images']);

    const initialDraft: Project = {
      projectId: 'proj-at21-walkthrough',
      draftRevision: 2,
      activeRequest: reqSource,
      clauses: initialAnalysis.clauses,
      reply: null,
      findings: initialAnalysis.findings,
      openDecisions: initialAnalysis.openDecisions,
      decisions: acceptFinding({}, websiteFinding!),
      questions: toProjectQuestions(initialQuestionState),
      lastCopy: null,
      sentCopy: null,
    };
    assertExactUtf16Slices(initialDraft);

    // Step 2: Copy brief (lastCopy) and mark sent (sentCopy)
    const initialBrief = formatBrief(initialDraft);
    expect(initialBrief).toContain('Excluded from launch:');
    expect(initialBrief).toContain('- Login / user accounts: login/accounts');
    expect(initialBrief).not.toContain('Excluded: login/accounts');
    expect(formatChecklist(initialDraft)).toBe(
      [
        'Accepted Deliverables Checklist',
        '- [x] Website build (Client agreement: unverified)',
      ].join('\n'),
    );
    const lastCopy = makeSnapshot({
      snapshotId: 'snap-at21-copy-1',
      project: initialDraft,
      exactClientText: initialBrief,
      copyMethod: 'clipboard',
      createdAtIso: FIXED_COPY_ISO,
    });
    const sentCopy = makeSnapshot({
      snapshotId: 'snap-at21-sent-1',
      project: { ...initialDraft, lastCopy },
      exactClientText: initialBrief,
      copyMethod: 'manual_confirmed',
      createdAtIso: FIXED_SENT_ISO,
    });
    const sentProject: Project = { ...initialDraft, lastCopy, sentCopy };

    // Step 3: Paste reply containing curly apostrophe U+2019 in "We’ll"
    expect(WALKTHROUGH_REPLY).toContain('We\u2019ll');
    const replySource = makeSource('src-at21-reply', 'reply', 1, WALKTHROUGH_REPLY);
    const replyDiff = compareReply({
      sentSnapshot: sentCopy,
      currentProject: sentProject,
      reply: replySource,
    });
    expect(replyDiff.baselineKind).toBe('sent_snapshot');
    expect(replyDiff.baselineWarning).toBeNull();
    expect(replyDiff.clauses[0]?.text).toBe('We\u2019ll send the product shots.');

    // Step 4: Reconcile and rank questions via Kalpak's adapter
    const markedDecisions = markReplyDecisions(
      initialAnalysis.openDecisions,
      replyDiff.openDecisions,
    );
    const afterReplyQuestionState = reconcileProjectQuestionState({
      openDecisions: markedDecisions,
      existingQuestions: [],
      draftRevision: 3,
    });
    expect(
      afterReplyQuestionState.rankedQuestions.slice(0, 3).map((q) => q.field),
    ).toEqual(['accessTiming', 'orderScope', 'purpose']);
    expect(
      afterReplyQuestionState.rankedQuestions
        .slice(0, 3)
        .map((q) => q.priorityGroup),
    ).toEqual(['conflict', 'replyFee', 'purpose']);

    const selectedQuestions = getReviewedSelection(afterReplyQuestionState, 3);
    expect(selectedQuestions).not.toBeNull();
    expect(selectedQuestions!.map((q) => q.wording)).toEqual([
      questionBank.accessTiming.wording,
      questionBank.orderScope.wording,
      questionBank.purpose.wording,
    ]);

    const finalProject = mergeReplyIntoProject(
      sentProject,
      replySource,
      replyDiff,
      3,
      toProjectQuestions(afterReplyQuestionState),
    );
    assertExactUtf16Slices(finalProject, replyDiff.changes);

    // Verify Product shots (client asset) vs Banner images (freelancer deliverable) distinct
    const productShots = finalProject.findings.find(
      (f) => f.subject === 'Product shots',
    );
    const bannerImages = finalProject.findings.find(
      (f) => f.subject === 'Banner images',
    );
    expect(productShots).toBeDefined();
    expect(bannerImages).toBeDefined();
    expect(productShots!.owner).toBe('client');
    expect(productShots!.kind).toBe('asset');
    expect(isAcceptanceEligible(productShots!)).toBe(false);
    expect(bannerImages!.owner).toBe('freelancer');
    expect(bannerImages!.kind).toBe('deliverable');
    expect(isAcceptanceEligible(bannerImages!)).toBe(true);
    expect(productShots!.findingId).not.toBe(bannerImages!.findingId);

    // Step 5: Format, serialize, fresh import, and assert byte-for-byte identical outputs
    const { before } = roundTripAndAssertByteIdentical(
      finalProject,
      selectedQuestions!,
    );

    // Website build ALONE in checklist; exclusions & unaccepted items absent
    expect(before.checklist).toBe(
      [
        'Accepted Deliverables Checklist',
        '- [x] Website build (Client agreement: unverified)',
      ].join('\n'),
    );
    expect(before.checklist).not.toMatch(/login/i);
    expect(before.checklist).not.toMatch(/banner/i);
    expect(before.checklist).not.toMatch(/product shots/i);
    expect(before.checklist).not.toMatch(/payment/i);

    // Brief keeps the conflicted login exclusion out of resolved exclusions and flags it for confirmation
    expect(before.brief).not.toContain('Excluded from launch:');
    expect(before.brief).toContain('Open items to confirm:');
    expect(before.brief).toContain(
      '- Login / user accounts: Excluded: login/accounts (at launch, conflict to resolve, possible fee impact; to be confirmed)',
    );
    expect(before.brief).toContain(
      '- Login / sign-in: Customers should sign in to see their orders. (unclear, conflict to resolve, possible fee impact; to be confirmed)',
    );
    expect(before.brief).toContain('Client agreement: Unverified');

    // Questions match top-3 exact wording in order
    expect(before.questions).toBe(
      [
        'Questions before quoting:',
        `1. ${questionBank.accessTiming.wording}`,
        `2. ${questionBank.orderScope.wording}`,
        `3. ${questionBank.purpose.wording}`,
      ].join('\n'),
    );

    // Verify exact UTF-16 slice on the curly-apostrophe reply quote survived round-trip
    const reimported = validateAndParseImportDetailed(
      serializePublicProject(finalProject, { exportedAtIso: FIXED_EXPORT_ISO }),
    );
    expect(reimported.ok).toBe(true);
    if (reimported.ok) {
      expect(reimported.project.reply?.originalText).toBe(WALKTHROUGH_REPLY);
      const reimportedShots = reimported.project.findings.find(
        (f) => f.subject === 'Product shots',
      );
      const shotEv = reimportedShots?.evidence[0];
      expect(shotEv).toBeDefined();
      expect(
        reimported.project.reply!.originalText.slice(shotEv!.start, shotEv!.end),
      ).toBe(shotEv!.quote);
      expect(shotEv!.quote).toContain('We\u2019ll');
    }

    expect(fetchSpy).not.toHaveBeenCalled();
    vi.restoreAllMocks();
  });

  it('2. Reopened 2 -> 10 edit + DEV-09 isolation: drops Banner images from checklist, retains prior 2 in brief, blocks PRIVATE-47/INTERNAL-82 everywhere, preserves priorSupportedValue & accepted revisions on round-trip', () => {
    const reqSource = makeSource(
      'src-dev09-reopen',
      'request',
      1,
      'Build a website. Please find two banner images.',
    );
    const analysis = analyzeRequest(reqSource);

    const websiteFinding = analysis.findings.find(
      (f) => f.subject === 'Website build' && isAcceptanceEligible(f),
    );
    const bannerFinding = analysis.findings.find(
      (f) => f.subject === 'Banner images' && isAcceptanceEligible(f),
    );
    expect(websiteFinding).toBeDefined();
    expect(bannerFinding).toBeDefined();
    expect(bannerFinding!.value).toContain('2');

    let decisions = acceptFinding({}, websiteFinding!);
    decisions = acceptFinding(decisions, bannerFinding!);

    const initialQuestionState = reconcileProjectQuestionState({
      openDecisions: analysis.openDecisions,
      existingQuestions: [],
      draftRevision: 2,
    });

    // Inject private runtime fields (DEV-09) without weakening TypeScript checks
    type WithPrivateLeakFields<T> = T & {
      readonly privateNotes: string;
      readonly rankingReason: string;
    };
    const leakyProject: WithPrivateLeakFields<Project> = {
      projectId: 'proj-dev09-reopen',
      draftRevision: 2,
      activeRequest: reqSource,
      clauses: analysis.clauses,
      reply: null,
      findings: analysis.findings.map(
        (f): WithPrivateLeakFields<Finding> => ({
          ...f,
          privateNotes: 'PRIVATE-47',
          rankingReason: 'INTERNAL-82',
        }),
      ),
      openDecisions: analysis.openDecisions,
      decisions,
      questions: toProjectQuestions(initialQuestionState).map(
        (q): WithPrivateLeakFields<Question> => ({
          ...q,
          privateNotes: 'PRIVATE-47',
          rankingReason: 'INTERNAL-82',
        }),
      ),
      lastCopy: null,
      sentCopy: null,
      privateNotes: 'PRIVATE-47',
      rankingReason: 'INTERNAL-82',
    };

    // Edit Banner images 2 -> 10 WITHOUT supporting newEvidence
    const editResult = evaluateMaterialEdit({
      project: leakyProject,
      findingId: bannerFinding!.findingId,
      proposed: { value: '10 banner images requested' },
    });
    expect(editResult.isMaterial).toBe(true);
    expect(editResult.updatedFinding.findingRevision).toBe(
      bannerFinding!.findingRevision + 1,
    );
    expect(editResult.updatedFinding.evidenceStatus).toBe('Unclear');
    expect(editResult.updatedFinding.priorSupportedValue).toBe(
      bannerFinding!.value,
    );
    expect(editResult.updatedDecision.acceptState).toBe('Pending');
    expect(editResult.invalidatedFindingIds).toContain(bannerFinding!.findingId);
    expect(editResult.preservedFindingIds).toContain(websiteFinding!.findingId);

    const reopenedOpenDecisions: OpenDecision[] = [
      ...leakyProject.openDecisions,
      ...editResult.reopenedDecisions,
    ];
    const reopenedQuestionState = reconcileProjectQuestionState({
      openDecisions: reopenedOpenDecisions,
      existingQuestions: [],
      draftRevision: 3,
    });
    const selectedAfterReopen = getReviewedSelection(reopenedQuestionState, 3);
    expect(selectedAfterReopen).not.toBeNull();

    const reopenedProject: WithPrivateLeakFields<Project> = {
      ...leakyProject,
      draftRevision: 3,
      findings: leakyProject.findings.map((f) =>
        f.findingId === bannerFinding!.findingId
          ? {
              ...editResult.updatedFinding,
              privateNotes: 'PRIVATE-47',
              rankingReason: 'INTERNAL-82',
            }
          : f,
      ),
      openDecisions: reopenedOpenDecisions,
      decisions: {
        ...leakyProject.decisions,
        [bannerFinding!.findingId]: editResult.updatedDecision,
      },
      questions: toProjectQuestions(reopenedQuestionState).map((q) => ({
        ...q,
        privateNotes: 'PRIVATE-47',
        rankingReason: 'INTERNAL-82',
      })),
      privateNotes: 'PRIVATE-47',
      rankingReason: 'INTERNAL-82',
    };

    const { before, json, imported } = roundTripAndAssertByteIdentical(
      reopenedProject,
      selectedAfterReopen!,
    );

    // Checklist keeps Website build and drops Banner images
    expect(before.checklist).toBe(
      [
        'Accepted Deliverables Checklist',
        '- [x] Website build (Client agreement: unverified)',
      ].join('\n'),
    );
    expect(before.checklist).not.toMatch(/banner/i);

    // Brief keeps prior supported value containing 2 and flags 10 as unresolved/to be confirmed
    expect(before.brief).toContain('Reopened / changed items (to be confirmed):');
    expect(before.brief).toMatch(/previously.*2.*proposed change:.*10/i);
    expect(before.brief).toMatch(/to be confirmed/i);

    // DEV-09: ZERO private leakage anywhere in outputs or exported JSON
    for (const surface of [
      before.brief,
      before.checklist,
      before.questions,
      json,
    ]) {
      expect(surface).not.toContain('PRIVATE-47');
      expect(surface).not.toContain('INTERNAL-82');
      expect(surface).not.toContain('privateNotes');
      expect(surface).not.toContain('rankingReason');
    }

    // Round-trip preserves priorSupportedValue, history, and accepted Website revision
    const importedBanner = imported.project.findings.find(
      (f) => f.findingId === bannerFinding!.findingId,
    );
    expect(importedBanner?.priorSupportedValue).toBe(bannerFinding!.value);
    expect(importedBanner?.findingRevision).toBe(
      bannerFinding!.findingRevision + 1,
    );
    expect(importedBanner?.evidenceStatus).toBe('Unclear');
    expect(imported.project.decisions[websiteFinding!.findingId]).toMatchObject({
      findingId: websiteFinding!.findingId,
      reviewedRevision: websiteFinding!.findingRevision,
      acceptState: 'Accepted',
    });
    expect(imported.project.decisions[bannerFinding!.findingId]).toMatchObject({
      findingId: bannerFinding!.findingId,
      reviewedRevision: bannerFinding!.findingRevision + 1,
      acceptState: 'Pending',
    });
    expect(imported.metadata.history).toEqual([
      {
        findingId: bannerFinding!.findingId,
        findingRevision: bannerFinding!.findingRevision + 1,
        priorSupportedValue: bannerFinding!.value,
        currentValue: '10 banner images requested',
      },
    ]);
  });

  it('3. lastCopy !== sentCopy (clipboard vs manual_confirmed) + Unicode/₹/Devanagari/emoji (DEV-11, DEV-12, AT03): preserves exact UTF-16 slices and matches byte-for-byte after import', () => {
    const unicodeRequestText =
      'नमस्ते! 👨‍👩‍👧‍👦🚀🎉\r\n' +
      '“Our budget is ₹40,000.”\r\n' +
      'Build six pages quickly.\r\n' +
      'We’ll send some photos — no login for launch!\r\n' +
      'Please find two banners for the homepage. Please also add two banners for the pricing page.';

    const unicodeReplyText =
      '🙏👨‍👩‍👧‍👦🚀\r\n' +
      '“We’ll send the product shots.”\r\n' +
      'We may raise the budget to ₹50,000 if approved.\r\n' +
      'Customers should sign in to see their orders.';

    const reqSource = makeSource(
      'src-unicode-at03',
      'request',
      1,
      unicodeRequestText,
    );
    const analysis = analyzeRequest(reqSource);

    // Confirm DEV-12 repeated "two banners" clauses are distinct
    const bannerFindings = analysis.findings.filter(
      (f) => /banner/i.test(f.subject) && f.unit === 'banners',
    );
    expect(bannerFindings).toHaveLength(2);
    expect(bannerFindings[0]!.evidence[0]!.clauseId).not.toBe(
      bannerFindings[1]!.evidence[0]!.clauseId,
    );
    expect(bannerFindings[0]!.evidence[0]!.start).not.toBe(
      bannerFindings[1]!.evidence[0]!.start,
    );

    const eligiblePages = analysis.findings.find(
      (f) => f.unit === 'pages' && isAcceptanceEligible(f),
    );
    expect(eligiblePages).toBeDefined();

    const baseProject: Project = {
      projectId: 'proj-unicode-snapshots',
      draftRevision: 2,
      activeRequest: reqSource,
      clauses: analysis.clauses,
      reply: null,
      findings: analysis.findings,
      openDecisions: analysis.openDecisions,
      decisions: acceptFinding({}, eligiblePages!),
      questions: [],
      lastCopy: null,
      sentCopy: null,
    };

    const lastCopy = makeSnapshot({
      snapshotId: 'snap-clipboard-v2',
      project: baseProject,
      exactClientText: `${formatBrief(baseProject)}\n(clipboard draft नमस्ते ₹40,000 🚀)`,
      copyMethod: 'clipboard',
      createdAtIso: FIXED_COPY_ISO,
    });
    const sentCopy = makeSnapshot({
      snapshotId: 'snap-sent-v1',
      project: { ...baseProject, draftRevision: 1 },
      exactClientText: 'Sent earlier brief — ₹40,000 “v1”',
      copyMethod: 'manual_confirmed',
      createdAtIso: FIXED_SENT_ISO,
      reviewedFieldValues: {
        accessTiming: 'No login for launch',
        budget: '₹40,000',
      },
    });
    expect(lastCopy.copyMethod).toBe('clipboard');
    expect(sentCopy.copyMethod).toBe('manual_confirmed');
    expect(lastCopy.exactClientText).not.toBe(sentCopy.exactClientText);

    const projectWithSnapshots: Project = {
      ...baseProject,
      lastCopy,
      sentCopy,
    };

    const replySource = makeSource(
      'src-unicode-reply',
      'reply',
      1,
      unicodeReplyText,
    );
    const diff = compareReply({
      sentSnapshot: sentCopy,
      currentProject: projectWithSnapshots,
      reply: replySource,
    });

    const marked = markReplyDecisions(analysis.openDecisions, diff.openDecisions);
    const qState = reconcileProjectQuestionState({
      openDecisions: marked,
      existingQuestions: [],
      draftRevision: 3,
    });
    const selected = getReviewedSelection(qState, 3);
    expect(selected).not.toBeNull();

    const finalProject = mergeReplyIntoProject(
      projectWithSnapshots,
      replySource,
      diff,
      3,
      toProjectQuestions(qState),
    );
    assertExactUtf16Slices(finalProject, diff.changes);

    const { imported, before } = roundTripAndAssertByteIdentical(
      finalProject,
      selected!,
    );

    // Confirm distinct lastCopy and sentCopy survived import intact
    expect(imported.project.lastCopy).not.toBeNull();
    expect(imported.project.sentCopy).not.toBeNull();
    expect(imported.project.lastCopy!.copyMethod).toBe('clipboard');
    expect(imported.project.sentCopy!.copyMethod).toBe('manual_confirmed');
    expect(imported.project.lastCopy!.snapshotId).not.toBe(
      imported.project.sentCopy!.snapshotId,
    );
    expect(imported.project.lastCopy!.exactClientText).toBe(
      lastCopy.exactClientText,
    );
    expect(imported.project.sentCopy!.exactClientText).toBe(
      sentCopy.exactClientText,
    );
    expect(imported.project.lastCopy!.exactClientText).not.toBe(
      imported.project.sentCopy!.exactClientText,
    );

    // Confirm Unicode symbols (₹40,000) survived into the brief intact
    expect(before.brief).toContain('₹40,000');

    // Confirm AT03 standalone Unicode request also round-trips with exact slices
    const at03Built = buildAnalyzedProject('proj-at03-only', AT03_UNICODE_REQUEST);
    const at03Result = roundTripAndAssertByteIdentical(
      at03Built.project,
      at03Built.selectedQuestions,
    );
    expect(at03Result.before.brief).toContain('₹40,000');
  });

  describe('4. Unmatched & conditional cases round-trip end-to-end', () => {
    it('preserves independently accepted features and a disputed asset across a file round trip', () => {
      const built = buildAnalyzedProject(
        'proj-novel-features',
        'Build a site with a mural finder and a studio directory. We will supply photos but please source the photos.',
        { acceptPredicate: (f) => f.subject === 'Mural finder' },
      );
      const { before, imported } = roundTripAndAssertByteIdentical(
        built.project, built.selectedQuestions,
      );
      expect(before.checklist).toContain('Mural finder');
      expect(before.checklist).not.toMatch(/Studio directory|photos/i);
      expect(before.brief).toContain('Studio directory');
      expect(before.brief).not.toMatch(/studio directory: studio directory/i);
      expect(imported.project.openDecisions.find((d) => d.hasConflict)?.affectedFindingIds).toHaveLength(2);
      expect(built.selectedQuestions[0]?.wording).toMatch(/photos|images/i);
    });

    it('DEV-02 (+ mutated five -> seven): preserves page counts, excludes login from checklist, keeps Missing budget empty', () => {
      const base = buildAnalyzedProject('proj-dev02-five', DEV02_BASE_REQUEST, {
        acceptPredicate: (f) => f.unit === 'pages',
      });
      const pagesFive = base.analysis.findings.find((f) => f.unit === 'pages');
      expect(pagesFive?.value).toBe('5 pages');
      expect(pagesFive?.evidence[0]?.quote).toBe('five pages');
      const budgetMissing = base.analysis.findings.find(
        (f) => f.field === 'budget' && f.evidenceStatus === 'Missing',
      );
      expect(budgetMissing?.evidence).toEqual([]);

      const baseRt = roundTripAndAssertByteIdentical(
        base.project,
        base.selectedQuestions,
      );
      expect(baseRt.before.checklist).toContain('Website pages');
      expect(baseRt.before.checklist).not.toMatch(/login/i);
      expect(baseRt.before.brief).toContain('5 pages');
      expect(baseRt.before.brief).toContain('Excluded from launch:');

      const mutated = buildAnalyzedProject(
        'proj-dev02-seven',
        DEV02_MUTATED_REQUEST,
        { acceptPredicate: (f) => f.unit === 'pages' },
      );
      const pagesSeven = mutated.analysis.findings.find((f) => f.unit === 'pages');
      expect(pagesSeven?.value).toBe('7 pages');
      expect(pagesSeven?.evidence[0]?.quote).toBe('seven pages');

      const mutRt = roundTripAndAssertByteIdentical(
        mutated.project,
        mutated.selectedQuestions,
      );
      expect(mutRt.before.brief).toContain('7 pages');
      expect(mutRt.before.checklist).not.toMatch(/login/i);
    });

    it('DEV-03: payments exclusion + conditional "only if finance approves" emit zero payments deliverables', () => {
      const built = buildAnalyzedProject('proj-dev03', DEV03_REQUEST, {
        acceptPredicate: () => true,
      });
      const paymentExcl = built.analysis.findings.find(
        (f) => f.kind === 'exclusion' && /payments/i.test(f.subject),
      );
      const paymentCond = built.analysis.findings.find(
        (f) => f.kind === 'constraint' && /payments/i.test(f.subject),
      );
      expect(paymentExcl).toBeDefined();
      expect(paymentCond?.condition).toBe('only if finance approves');
      expect(
        built.analysis.findings.filter(
          (f) => f.kind === 'deliverable' && /payments/i.test(f.subject),
        ),
      ).toHaveLength(0);

      const rt = roundTripAndAssertByteIdentical(
        built.project,
        built.selectedQuestions,
      );
      expect(rt.before.checklist).toBe('');
      expect(rt.before.brief).toContain('only if finance approves');
      expect(rt.before.brief).toContain('Excluded from launch:');
    });

    it('DEV-04: separates client photo possession fact from unresolved image handling', () => {
      const built = buildAnalyzedProject('proj-dev04', DEV04_REQUEST, {
        acceptPredicate: () => true,
      });
      expect(
        built.analysis.findings.some(
          (f) => f.kind === 'fact' && f.owner === 'client',
        ),
      ).toBe(true);
      expect(
        built.analysis.findings.some(
          (f) => f.kind === 'asset' && f.owner === 'unknown' && f.field === 'images',
        ),
      ).toBe(true);

      const rt = roundTripAndAssertByteIdentical(
        built.project,
        built.selectedQuestions,
      );
      expect(rt.before.checklist).toBe('');
      expect(rt.before.brief).toContain('Open items to confirm:');
    });

    it('DEV-05: keeps Product shots (client) and Banner images (freelancer) distinct and accepts Banner images only', () => {
      const built = buildAnalyzedProject('proj-dev05', DEV05_REQUEST, {
        acceptPredicate: () => true,
      });
      const productShots = built.analysis.findings.find(
        (f) => f.subject === 'Product shots',
      );
      const banners = built.analysis.findings.find(
        (f) => f.subject === 'Banner images',
      );
      expect(productShots?.owner).toBe('client');
      expect(banners?.owner).toBe('freelancer');
      expect(productShots?.findingId).not.toBe(banners?.findingId);

      const rt = roundTripAndAssertByteIdentical(
        built.project,
        built.selectedQuestions,
      );
      expect(rt.before.checklist).toBe(
        [
          'Accepted Deliverables Checklist',
          '- [x] Banner images (Client agreement: unverified)',
        ].join('\n'),
      );
      expect(rt.before.checklist).not.toMatch(/product shots/i);
    });

    it('DEV-08: bare "OK" reply causes zero auto-resolutions and round-trips byte-for-byte identically', () => {
      const initial = buildAnalyzedProject('proj-dev08', WALKTHROUGH_REQUEST, {
        acceptPredicate: (f) => f.subject === 'Website build',
      });
      const sentCopy = makeSnapshot({
        snapshotId: 'snap-dev08-sent',
        project: initial.project,
        exactClientText: formatBrief(initial.project),
        copyMethod: 'manual_confirmed',
        createdAtIso: FIXED_SENT_ISO,
      });
      const withSent: Project = { ...initial.project, sentCopy };
      const okReply = makeSource('src-dev08-ok', 'reply', 1, 'OK');
      const diff = compareReply({
        sentSnapshot: sentCopy,
        currentProject: withSent,
        reply: okReply,
      });

      expect(diff.isBareAcknowledgement).toBe(true);
      expect(diff.findings).toEqual([]);
      expect(diff.updatedFindings).toEqual([]);
      expect(diff.invalidatedFindingIds).toEqual([]);
      expect(diff.openDecisions).toEqual(initial.analysis.openDecisions);

      const qState = reconcileProjectQuestionState({
        openDecisions: diff.openDecisions,
        existingQuestions: [],
        draftRevision: 2,
      });
      const selected = getReviewedSelection(qState, 2)!;
      const afterOk = mergeReplyIntoProject(
        withSent,
        okReply,
        diff,
        2,
        toProjectQuestions(qState),
      );
      assertExactUtf16Slices(afterOk, diff.changes);

      const rt = roundTripAndAssertByteIdentical(afterOk, selected);
      expect(rt.before.checklist).toBe(formatChecklist(initial.project));
      expect(rt.before.questions).toBe(
        formatQuestions(initial.selectedQuestions, initial.project.draftRevision),
      );
      expect(rt.before.brief).toContain('Client agreement: Unverified');
    });

    it('DEV-11: ₹40,000 confirmed budget vs conditional ₹50,000 ("if approved") stay distinct and out of checklist', () => {
      const built = buildAnalyzedProject('proj-dev11', DEV11_REQUEST, {
        acceptPredicate: () => true,
      });
      const confirmedBudget = built.analysis.findings.find(
        (f) => f.kind === 'budget' && f.evidenceStatus === 'Confirmed',
      );
      const conditionalIncrease = built.analysis.findings.find(
        (f) => f.kind === 'constraint' && f.value === '₹50,000',
      );
      expect(confirmedBudget?.value).toBe('₹40,000');
      expect(conditionalIncrease?.condition).toBe('if approved');

      const rt = roundTripAndAssertByteIdentical(
        built.project,
        built.selectedQuestions,
      );
      expect(rt.before.checklist).toBe('');
      expect(rt.before.brief).toContain('₹40,000');
      expect(rt.before.brief).toContain('₹50,000');
      expect(rt.before.brief).toContain('if approved');
    });

    it('AT01: unfamiliar bakery storefront request extracts dynamic fields cleanly and round-trips byte-for-byte', () => {
      const built = buildAnalyzedProject('proj-at01-bakery', AT01_BAKERY_REQUEST, {
        acceptPredicate: (f) => f.unit === 'pages',
      });
      const pages = built.analysis.findings.find((f) => f.unit === 'pages');
      const launchDate = built.analysis.findings.find(
        (f) => f.field === 'launchDate',
      );
      const recipes = built.analysis.findings.find(
        (f) => f.kind === 'asset' && /recipes/i.test(f.subject),
      );
      expect(pages?.value).toBe('8 pages');
      expect(launchDate?.value).toBe('by 15 January 2027');
      expect(recipes?.owner).toBe('client');

      const rt = roundTripAndAssertByteIdentical(
        built.project,
        built.selectedQuestions,
      );
      expect(rt.before.brief).toContain('8 pages');
      expect(rt.before.brief).toContain('15 January 2027');
      expect(rt.before.brief).not.toMatch(/Maybe add payments later/i);
      expect(rt.before.checklist).toContain('Website pages');
      expect(rt.before.checklist).not.toMatch(/recipes/i);
    });

    it('AT05: ambiguous negations keep every constraint open/conditional with zero accepted deliverables', () => {
      AT05_AMBIGUOUS_NEGATIONS.forEach((text, index) => {
        const built = buildAnalyzedProject(`proj-at05-${index}`, text, {
          acceptPredicate: () => true,
        });
        expect(
          built.analysis.findings.filter((f) => f.kind === 'deliverable'),
        ).toHaveLength(0);
        expect(
          built.analysis.findings.filter((f) => f.kind === 'exclusion'),
        ).toHaveLength(0);

        const rt = roundTripAndAssertByteIdentical(
          built.project,
          built.selectedQuestions,
        );
        expect(rt.before.checklist).toBe('');
        expect(rt.before.brief).toContain('Open items to confirm:');
      });
    });

    it('AT18: complete request emits 0 questions (questions === "") with a valid accepted checklist', () => {
      const built = buildAnalyzedProject('proj-at18-complete', AT18_COMPLETE_REQUEST, {
        acceptPredicate: () => true,
      });
      expect(built.analysis.openDecisions).toEqual([]);
      expect(built.selectedQuestions).toEqual([]);
      expect(
        questionsAdapter.reconcileQuestions({
          openDecisions: built.analysis.openDecisions,
          existingQuestions: [],
          draftRevision: built.project.draftRevision,
        }),
      ).toEqual([]);

      const rt = roundTripAndAssertByteIdentical(
        built.project,
        built.selectedQuestions,
      );
      expect(rt.before.questions).toBe('');
      expect(rt.after.questions).toBe('');
      expect(rt.before.checklist).toContain('Accepted Deliverables Checklist');
      expect(rt.before.checklist).toMatch(/- \[x\] /);
      expect(rt.before.checklist).not.toMatch(/login/i);
    });
  });

  it('5. Manual question swap survives unrelated edit, formatAllChecked refuses stale draftRevision, and getReviewedSelection returns null on unreviewed edited question', () => {
    const reqSource = makeSource('src-swap-check', 'request', 1, WALKTHROUGH_REQUEST);
    const analysis = analyzeRequest(reqSource);

    const initialQState = reconcileProjectQuestionState({
      openDecisions: analysis.openDecisions,
      existingQuestions: [],
      draftRevision: 1,
    });
    const imagesQ = initialQState.rankedQuestions.find((q) => q.field === 'images');
    const budgetQ = initialQState.rankedQuestions.find((q) => q.field === 'budget');
    expect(imagesQ).toBeDefined();
    expect(budgetQ).toBeDefined();

    // Swap images out for budget
    const swappedState = reduceQuestionSelection(initialQState, {
      type: 'swap',
      outId: imagesQ!.questionId,
      inId: budgetQ!.questionId,
      draftRevision: 1,
    });
    expect(swappedState.mode).toBe('manual');

    // Unrelated decision revision bump + reverse ordering
    const unrelatedDecisions = [...analysis.openDecisions]
      .reverse()
      .map((d) => (d.field === 'style' ? { ...d, decisionRevision: 2 } : d));
    const afterUnrelated = reconcileProjectQuestionState({
      previousState: swappedState,
      openDecisions: unrelatedDecisions,
      draftRevision: 2,
    });
    expect(afterUnrelated.mode).toBe('manual');
    const selectedAfterSwap = getReviewedSelection(afterUnrelated, 2);
    expect(selectedAfterSwap).not.toBeNull();
    expect(selectedAfterSwap!.map((q) => q.wording)).toEqual([
      questionBank.purpose.wording,
      questionBank.launch.wording,
      questionBank.budget.wording,
    ]);

    const websiteFinding = analysis.findings.find(
      (f) => f.subject === 'Website build' && isAcceptanceEligible(f),
    );
    const swappedProject: Project = {
      projectId: 'proj-manual-swap',
      draftRevision: 2,
      activeRequest: reqSource,
      clauses: analysis.clauses,
      reply: null,
      findings: analysis.findings,
      openDecisions: analysis.openDecisions,
      decisions: websiteFinding ? acceptFinding({}, websiteFinding) : {},
      questions: toProjectQuestions(afterUnrelated),
      lastCopy: null,
      sentCopy: null,
    };

    // Round-trip manual swap cleanly
    const rt = roundTripAndAssertByteIdentical(
      swappedProject,
      selectedAfterSwap!,
    );
    expect(rt.before.questions).toBe(
      [
        'Questions before quoting:',
        `1. ${questionBank.purpose.wording}`,
        `2. ${questionBank.launch.wording}`,
        `3. ${questionBank.budget.wording}`,
      ].join('\n'),
    );

    // formatAllChecked returns null when expectedDraftRevision !== project.draftRevision
    expect(
      formatAllChecked({
        project: swappedProject,
        selectedQuestions: selectedAfterSwap!,
        expectedDraftRevision: 1,
      }),
    ).toBeNull();
    expect(
      formatAllChecked({
        project: swappedProject,
        selectedQuestions: selectedAfterSwap!,
        expectedDraftRevision: 3,
      }),
    ).toBeNull();
    expect(
      formatAllChecked({
        project: swappedProject,
        selectedQuestions: selectedAfterSwap!,
        expectedDraftRevision: -1,
      }),
    ).toBeNull();

    // Edit selected budget question, then mutate linked budget decision -> needsReview: true -> getReviewedSelection returns null
    const customWording = 'What total budget should we plan around for launch?';
    const editedState = reduceQuestionSelection(afterUnrelated, {
      type: 'edit',
      questionId: budgetQ!.questionId,
      wording: customWording,
      draftRevision: 2,
    });
    expect(getReviewedSelection(editedState, 2)?.[2]?.wording).toBe(
      customWording,
    );

    const changedBudgetDecisions = unrelatedDecisions.map((d) =>
      d.field === 'budget' ? { ...d, decisionRevision: 2 } : d,
    );
    const flaggedState = reconcileProjectQuestionState({
      previousState: editedState,
      openDecisions: changedBudgetDecisions,
      draftRevision: 3,
    });
    expect(getReviewedSelection(flaggedState, 3)).toBeNull();
    expect(getReviewedSelection(flaggedState, 2)).toBeNull();

    // Confirm re-confirming wording via QuestionSelectionEvent ('edit') unlocks selection again
    const reviewedState = reduceQuestionSelection(flaggedState, {
      type: 'edit',
      questionId: budgetQ!.questionId,
      wording: customWording,
      draftRevision: 3,
    });
    expect(getReviewedSelection(reviewedState, 3)?.[2]?.wording).toBe(
      customWording,
    );
  });

  it('6. AT22 bad-import rejection: rejects tampered quote, Missing with invented evidence, duplicate JSON key, injected privateNotes, and wrong formatVersion without throwing', () => {
    const built = buildAnalyzedProject('proj-at22-valid', WALKTHROUGH_REQUEST, {
      acceptPredicate: (f) => f.subject === 'Website build',
    });
    const validJson = serializePublicProject(built.project, {
      exportedAtIso: FIXED_EXPORT_ISO,
    });
    expect(validateAndParseImportDetailed(validJson).ok).toBe(true);

    // 6a. Tampered evidence quote
    const tamperedQuoteObj = JSON.parse(validJson) as {
      project: { findings: Array<{ evidence: Array<{ quote: string }> }> };
    };
    const findingWithEvidence = tamperedQuoteObj.project.findings.find(
      (f) => f.evidence.length > 0,
    );
    expect(findingWithEvidence).toBeDefined();
    findingWithEvidence!.evidence[0]!.quote = 'invented client quote';
    const tamperedQuoteRes = validateAndParseImportDetailed(
      JSON.stringify(tamperedQuoteObj),
    );
    expect(tamperedQuoteRes.ok).toBe(false);
    if (!tamperedQuoteRes.ok) {
      expect(
        tamperedQuoteRes.issues.some(
          (i) => i.code === 'evidence_quote_mismatch',
        ),
      ).toBe(true);
    }
    expect(
      recoveryAdapter.validateAndParseImport(JSON.stringify(tamperedQuoteObj))
        .ok,
    ).toBe(false);

    // 6b. Missing finding with invented evidence
    const missingWithEvObj = JSON.parse(validJson) as {
      project: {
        clauses: Clause[];
        findings: Array<{ evidenceStatus: string; evidence: Evidence[] }>;
      };
    };
    const missingFinding = missingWithEvObj.project.findings.find(
      (f) => f.evidenceStatus === 'Missing',
    );
    expect(missingFinding).toBeDefined();
    const firstClause = missingWithEvObj.project.clauses[0]!;
    missingFinding!.evidence = [
      {
        sourceId: firstClause.sourceId,
        sourceRevision: firstClause.sourceRevision,
        clauseId: firstClause.clauseId,
        start: firstClause.start,
        end: firstClause.end,
        quote: firstClause.text,
      },
    ];
    const missingWithEvRes = validateAndParseImportDetailed(
      JSON.stringify(missingWithEvObj),
    );
    expect(missingWithEvRes.ok).toBe(false);
    if (!missingWithEvRes.ok) {
      expect(
        missingWithEvRes.issues.some(
          (i) => i.code === 'missing_finding_has_evidence',
        ),
      ).toBe(true);
    }
    expect(
      recoveryAdapter.validateAndParseImport(JSON.stringify(missingWithEvObj))
        .ok,
    ).toBe(false);

    // 6c. Duplicate JSON key
    const duplicateKeyJson = stripJsonKeyDuplicates(validJson);
    const dupKeyRes = validateAndParseImportDetailed(duplicateKeyJson);
    expect(dupKeyRes.ok).toBe(false);
    if (!dupKeyRes.ok) {
      expect(
        dupKeyRes.issues.some((i) => i.code === 'duplicate_json_key'),
      ).toBe(true);
    }
    expect(recoveryAdapter.validateAndParseImport(duplicateKeyJson).ok).toBe(
      false,
    );

    // 6d. privateNotes injected
    const privateInjectedObj = JSON.parse(validJson) as {
      project: Record<string, unknown>;
    };
    privateInjectedObj.project['privateNotes'] = 'PRIVATE-47';
    const privateRes = validateAndParseImportDetailed(
      JSON.stringify(privateInjectedObj),
    );
    expect(privateRes.ok).toBe(false);
    if (!privateRes.ok) {
      expect(
        privateRes.issues.some((i) => i.code === 'forbidden_key'),
      ).toBe(true);
    }
    expect(
      recoveryAdapter.validateAndParseImport(JSON.stringify(privateInjectedObj))
        .ok,
    ).toBe(false);

    // 6e. Wrong formatVersion
    const wrongVersionObj = JSON.parse(validJson) as { formatVersion: string };
    wrongVersionObj.formatVersion = 'briefready.project.v999';
    const wrongVersionRes = validateAndParseImportDetailed(
      JSON.stringify(wrongVersionObj),
    );
    expect(wrongVersionRes.ok).toBe(false);
    if (!wrongVersionRes.ok) {
      expect(
        wrongVersionRes.issues.some(
          (i) => i.code === 'invalid_format_version',
        ),
      ).toBe(true);
    }
    expect(
      recoveryAdapter.validateAndParseImport(JSON.stringify(wrongVersionObj))
        .ok,
    ).toBe(false);
  });
});
