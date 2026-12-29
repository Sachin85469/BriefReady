import type {
  Clause,
  Finding,
  OutputBundle,
  Project,
  Question,
  ReplyChangeItem,
  Source,
} from '../../contracts';

/**
 * Isolated public development records from 02 Architecture and contracts.md
 * and 04 Tests and demo.md. NEVER presented as live analysis or production
 * formatters — used only for labelled demo/isolated component checks.
 */

export const WALKTHROUGH_REPLY_TEXT =
  'We’ll send the product shots. Please find two banner images. Customers should sign in to see their orders.';

export const WALKTHROUGH_REPLY_SOURCE: Source = {
  sourceId: 'src-reply-sample',
  kind: 'reply',
  sourceRevision: 1,
  originalText: WALKTHROUGH_REPLY_TEXT,
};

export const WALKTHROUGH_REPLY_CLAUSES: readonly Clause[] = [
  {
    sourceId: 'src-reply-sample',
    sourceRevision: 1,
    clauseId: 'cl-a1-1',
    displayLabel: 'A1',
    start: 0,
    end: 29,
    text: 'We’ll send the product shots.',
  },
  {
    sourceId: 'src-reply-sample',
    sourceRevision: 1,
    clauseId: 'cl-a2-1',
    displayLabel: 'A2',
    start: 30,
    end: 60,
    text: 'Please find two banner images.',
  },
  {
    sourceId: 'src-reply-sample',
    sourceRevision: 1,
    clauseId: 'cl-a3-1',
    displayLabel: 'A3',
    start: 61,
    end: 105,
    text: 'Customers should sign in to see their orders.',
  },
];

/** F05 from 02 Architecture and contracts.md — reply banner images, pending acceptance. */
export const F05_BANNER_FINDING: Finding = {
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
  evidence: [
    {
      sourceId: 'src-reply-sample',
      sourceRevision: 1,
      clauseId: 'cl-a2-1',
      start: 30,
      end: 60,
      quote: 'Please find two banner images.',
    },
  ],
  priorSupportedValue: null,
};

/** Public DEV-12 repeated phrase sample for exact UTF-16 occurrence testing. */
export const DEV12_REPEATED_PHRASE_TEXT =
  'Launch has two banners. Later we may try two banners on mobile.';

/** Public sample questions (for controlled question slot demonstration only — NOT ranked here). */
export const SAMPLE_SUPPLIED_QUESTIONS: readonly Question[] = [
  {
    questionId: 'q-purpose',
    affectedDecisionIds: [],
    release: 'unknown',
    priorityGroup: 'purpose',
    wording: 'Who will use the website, and what should they be able to do?',
    selected: true,
    reviewedRevision: 1,
  },
  {
    questionId: 'q-launch',
    affectedDecisionIds: [],
    release: 'launch',
    priorityGroup: 'launch',
    wording: 'Which pages and features need to go live, and on what date?',
    selected: true,
    reviewedRevision: 1,
  },
  {
    questionId: 'q-images',
    affectedDecisionIds: [],
    release: 'unknown',
    priorityGroup: 'images',
    wording: 'Which photos will you send, which should we find, and who covers licences?',
    selected: true,
    reviewedRevision: 1,
  },
];

/** Sample reply change entries reflecting the documented walkthrough reply (used ONLY in isolated UI4 tests/demo). */
export const WALKTHROUGH_REPLY_CHANGES: readonly ReplyChangeItem[] = [
  {
    changeId: 'rc-a1',
    field: 'images',
    subject: 'Product shots',
    kind: 'added',
    sentValue: null,
    currentDraftValue: 'Open',
    replyQuote: 'We’ll send the product shots.',
    evidence: {
      sourceId: 'src-reply-sample',
      sourceRevision: 1,
      clauseId: 'cl-a1-1',
      start: 0,
      end: 29,
      quote: 'We’ll send the product shots.',
    },
    linkedFindingId: null,
    resolution: 'open',
  },
  {
    changeId: 'rc-a2',
    field: 'images',
    subject: 'Banner images',
    kind: 'added',
    sentValue: null,
    currentDraftValue: 'Not yet added',
    replyQuote: 'Please find two banner images.',
    evidence: F05_BANNER_FINDING.evidence[0] ?? null,
    linkedFindingId: 'F05',
    resolution: 'open',
  },
  {
    changeId: 'rc-a3',
    field: 'access',
    subject: 'Launch login',
    kind: 'conflict',
    sentValue: 'No login for launch',
    currentDraftValue: 'No login for launch',
    replyQuote: 'Customers should sign in to see their orders.',
    evidence: {
      sourceId: 'src-reply-sample',
      sourceRevision: 1,
      clauseId: 'cl-a3-1',
      start: 61,
      end: 105,
      quote: 'Customers should sign in to see their orders.',
    },
    linkedFindingId: 'F03',
    resolution: 'open',
  },
];

/**
 * Isolated development-only supplied preview strings for UI3 testing
 * when Mansi's production formatter module (web/src/outputs/) is unavailable.
 * Deliberately reads public Project fields only — NEVER reads privateNotes!
 */
export function buildSuppliedPreviewBundle(
  project: Project,
  selectedQuestions: readonly Question[]
): OutputBundle {
  const briefLines: string[] = [
    'Project Brief (Supplied preview — example only)',
    '',
  ];

  const confirmed = project.findings.filter(
    (f) => f.kind !== 'exclusion' && f.evidenceStatus === 'Confirmed'
  );
  const exclusions = project.findings.filter((f) => f.kind === 'exclusion');
  const openGaps = project.findings.filter(
    (f) => f.evidenceStatus === 'Missing' || f.evidenceStatus === 'Unclear'
  );

  if (confirmed.length > 0) {
    briefLines.push('Confirmed requests:');
    for (const f of confirmed) {
      const priorNote = f.priorSupportedValue
        ? ` (previously: ${f.priorSupportedValue} — reopened for review)`
        : '';
      briefLines.push(`- ${f.subject}: ${f.value}${priorNote}`);
    }
    briefLines.push('');
  }

  if (exclusions.length > 0) {
    briefLines.push('Excluded from launch:');
    for (const f of exclusions) {
      briefLines.push(`- ${f.subject}: ${f.value}`);
    }
    briefLines.push('');
  }

  if (openGaps.length > 0) {
    briefLines.push('Open items to confirm:');
    for (const f of openGaps) {
      briefLines.push(`- ${f.subject}: ${f.evidenceStatus} (to be confirmed)`);
    }
    briefLines.push('');
  }

  if (project.findings.length === 0) {
    briefLines.push('No reviewed items recorded yet.');
  }

  const acceptedTasks = project.findings.filter((f) => {
    if (
      f.kind !== 'deliverable' ||
      f.owner !== 'freelancer' ||
      f.evidenceStatus === 'Missing'
    ) {
      return false;
    }
    const decision = project.decisions[f.findingId];
    return (
      decision?.acceptState === 'Accepted' &&
      decision.reviewedRevision === f.findingRevision
    );
  });

  const checklist =
    acceptedTasks.length === 0
      ? ''
      : [
          'Accepted Deliverables Checklist',
          ...acceptedTasks.map(
            (t) => `- [x] ${t.subject} (Client agreement: unverified)`
          ),
        ].join('\n');

  const chosen = selectedQuestions.filter((q) => q.selected);
  const questions =
    chosen.length === 0
      ? ''
      : [
          'Questions before quoting:',
          ...chosen.map((q, idx) => `${idx + 1}. ${q.wording}`),
        ].join('\n');

  return {
    draftRevision: project.draftRevision,
    sourceLabel: 'supplied_preview',
    brief: briefLines.join('\n').trim(),
    checklist,
    questions,
  };
}
