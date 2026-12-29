/**
 * Clearly labelled Day-1 simulated handoff fixtures per `Sachin.md` and
 * `04 Tests and demo.md`.
 *
 * Every exported handoff pack carries `simulated: true` so it can NEVER
 * masquerade as live analysis or real model output.
 */

import type {
  AiRequest,
  Clause,
  Evidence,
  Finding,
  OpenDecision,
  Project,
  Source,
  SuggestedFinding,
} from '../contracts';
import type { QuestionField } from '../questions/questionBank';
import {
  ALLOWED_CHECKS,
  isQuestionField,
  type AllowedCheckName,
  type MaskMap,
  type SimulatedHandoffPack,
  type SuggestionValidationReason,
} from './types';

function assertVerifiedEvidence(
  source: Source,
  clause: Clause,
  start: number,
  end: number,
  expectedQuote: string,
): Evidence {
  const actualSlice = source.originalText.slice(start, end);
  if (actualSlice !== expectedQuote) {
    throw new Error(
      `Simulated fixture evidence mismatch on ${source.sourceId}: ` +
        `slice(${start}, ${end})="${actualSlice}" !== "${expectedQuote}"`,
    );
  }
  if (start < clause.start || end > clause.end) {
    throw new Error(
      `Simulated fixture evidence out of clause bounds on ${clause.clauseId}: ` +
        `[${start}, ${end}) not inside [${clause.start}, ${clause.end})`,
    );
  }
  return {
    sourceId: source.sourceId,
    sourceRevision: source.sourceRevision,
    clauseId: clause.clauseId,
    start,
    end,
    quote: actualSlice,
  };
}

function assertQuestionField(field: string): QuestionField {
  if (!isQuestionField(field)) {
    throw new Error(
      `Simulated fixture field "${field}" is not a valid QuestionField key.`,
    );
  }
  return field;
}

/**
 * The four deterministic check names shared with Mansi.
 */
export const HANDOFF_ALLOWED_CHECKS: SimulatedHandoffPack<
  readonly AllowedCheckName[]
> = {
  simulated: true,
  label: 'Simulated Day-1 handoff: 4 allowed check names for Mansi',
  items: [...ALLOWED_CHECKS],
};

/**
 * Fictional DEV-02 source from `Sachin.md` and `04 Tests and demo.md`.
 * Explicitly tagged with `simulated: true`.
 */
export const HANDOFF_DEV02_SOURCE: Source & { readonly simulated: true } = {
  simulated: true,
  sourceId: 'src-sim-dev02',
  kind: 'request',
  sourceRevision: 1,
  originalText: 'Build five pages. No login at launch.',
};

const DEV02_CLAUSES: readonly Clause[] = [
  {
    sourceId: HANDOFF_DEV02_SOURCE.sourceId,
    sourceRevision: HANDOFF_DEV02_SOURCE.sourceRevision,
    clauseId: 'src-sim-dev02:cl-r1-rev1',
    displayLabel: 'R1',
    start: 0,
    end: 17,
    text: 'Build five pages.',
  },
  {
    sourceId: HANDOFF_DEV02_SOURCE.sourceId,
    sourceRevision: HANDOFF_DEV02_SOURCE.sourceRevision,
    clauseId: 'src-sim-dev02:cl-r2-rev1',
    displayLabel: 'R2',
    start: 18,
    end: 37,
    text: 'No login at launch.',
  },
];

// Verify clause slices match HANDOFF_DEV02_SOURCE strictly at module load.
for (const clause of DEV02_CLAUSES) {
  const actual = HANDOFF_DEV02_SOURCE.originalText.slice(
    clause.start,
    clause.end,
  );
  if (actual !== clause.text) {
    throw new Error(
      `Simulated DEV-02 clause mismatch on ${clause.clauseId}: "${actual}" !== "${clause.text}"`,
    );
  }
}

const DEV02_PAGES_EVIDENCE = assertVerifiedEvidence(
  HANDOFF_DEV02_SOURCE,
  DEV02_CLAUSES[0]!,
  0,
  17,
  'Build five pages.',
);

const DEV02_LOGIN_EXCLUSION_EVIDENCE = assertVerifiedEvidence(
  HANDOFF_DEV02_SOURCE,
  DEV02_CLAUSES[1]!,
  18,
  37,
  'No login at launch.',
);

/**
 * Three exact Day-1 simulated example records for Khushi:
 * 1. Quoted website task (`"Build five pages."`, `[0, 17)`, Confirmed deliverable)
 * 2. Explicit exclusion (`"No login at launch."`, `[18, 37)`, Confirmed exclusion)
 * 3. Missing budget (`evidenceStatus: 'Missing'`, `evidence: []`)
 */
export const HANDOFF_KHUSHI_RECORDS: SimulatedHandoffPack<readonly Finding[]> =
  {
    simulated: true,
    label:
      'Simulated Day-1 handoff: 3 DEV-02 example records for Khushi (not live parser output)',
    items: [
      {
        findingId: 'f-sim-dev02-1',
        findingRevision: 1,
        field: 'launchScope',
        subject: 'Website pages',
        kind: 'deliverable',
        value: 'Build five pages',
        unit: 'pages',
        owner: 'freelancer',
        release: 'launch',
        condition: null,
        evidenceStatus: 'Confirmed',
        evidence: [DEV02_PAGES_EVIDENCE],
        priorSupportedValue: null,
      },
      {
        findingId: 'f-sim-dev02-2',
        findingRevision: 1,
        field: 'accessTiming',
        subject: 'Login / user accounts',
        kind: 'exclusion',
        value: 'No login at launch',
        unit: null,
        owner: 'unknown',
        release: 'launch',
        condition: null,
        evidenceStatus: 'Confirmed',
        evidence: [DEV02_LOGIN_EXCLUSION_EVIDENCE],
        priorSupportedValue: null,
      },
      {
        findingId: 'f-sim-dev02-3',
        findingRevision: 1,
        field: 'budget',
        subject: 'Project budget',
        kind: 'budget',
        value: 'Not stated in request',
        unit: null,
        owner: 'unknown',
        release: 'launch',
        condition: null,
        evidenceStatus: 'Missing',
        evidence: [],
        priorSupportedValue: null,
      },
    ],
  };

/**
 * Public policy OpenDecision handoff records for Kalpak.
 * Uses only canonical QuestionField keys with zero private answers or scoring notes.
 */
export const HANDOFF_KALPAK_DECISIONS: SimulatedHandoffPack<
  readonly OpenDecision[]
> = {
  simulated: true,
  label:
    'Simulated Day-1 handoff: public policy open decisions for Kalpak (zero private notes)',
  items: [
    {
      decisionId: 'd-sim-dev02-launch-date',
      affectedFindingIds: [],
      affectedFindingRevisions: {},
      field: assertQuestionField('launchDate'),
      subject: 'Launch date',
      release: 'launch',
      hasConflict: false,
      possibleFeeChange: false,
      sourceOrder: null,
    },
    {
      decisionId: 'd-sim-dev02-budget',
      affectedFindingIds: ['f-sim-dev02-3'],
      affectedFindingRevisions: { 'f-sim-dev02-3': 1 },
      field: assertQuestionField('budget'),
      subject: 'Project budget',
      release: 'launch',
      hasConflict: false,
      possibleFeeChange: true,
      sourceOrder: null,
    },
    {
      decisionId: 'd-sim-dev02-purpose',
      affectedFindingIds: [],
      affectedFindingRevisions: {},
      field: assertQuestionField('purpose'),
      subject: 'Project purpose',
      release: 'launch',
      hasConflict: false,
      possibleFeeChange: false,
      sourceOrder: null,
    },
    {
      decisionId: 'd-sim-dev02-approver',
      affectedFindingIds: [],
      affectedFindingRevisions: {},
      field: assertQuestionField('approver'),
      subject: 'Approver / sign-off',
      release: 'launch',
      hasConflict: false,
      possibleFeeChange: false,
      sourceOrder: null,
    },
  ],
};

export interface HandoffFailureVariant {
  readonly id:
    | 'disallowed_tool'
    | 'invented_quote'
    | 'duplicate_ambiguous_match'
    | 'wrong_revision'
    | 'quote_overlapping_mask';
  readonly label: string;
  readonly expectedReason: SuggestionValidationReason;
  readonly activeProject: Project;
  readonly request: AiRequest;
  readonly suggestion: SuggestedFinding;
  readonly maskedText: string;
  readonly maskMap?: MaskMap;
}

export interface HandoffB1Rev2Scenario {
  readonly source: Source & { readonly simulated: true };
  readonly clause: Clause;
  readonly activeProject: Project;
  readonly request: AiRequest;
  readonly maskedText: string;
  readonly validSuggestion: SuggestedFinding;
  readonly failureVariants: readonly HandoffFailureVariant[];
}

const B1_REV2_TEXT = 'Let buyers review past purchases.';
const B1_REV2_QUOTE = 'review past purchases';
const B1_REV2_QUOTE_START = 11;
const B1_REV2_QUOTE_END = 32;

const B1_REV2_SOURCE: Source & { readonly simulated: true } = {
  simulated: true,
  sourceId: 'src-sim-b1',
  kind: 'request',
  sourceRevision: 2,
  originalText: B1_REV2_TEXT,
};

const B1_REV2_CLAUSE: Clause = {
  sourceId: B1_REV2_SOURCE.sourceId,
  sourceRevision: B1_REV2_SOURCE.sourceRevision,
  clauseId: 'src-sim-b1:cl-b1-rev2',
  displayLabel: 'B1',
  start: 0,
  end: B1_REV2_TEXT.length,
  text: B1_REV2_TEXT,
};

// Verify the valid suggestion quote matches B1_REV2_SOURCE strictly.
assertVerifiedEvidence(
  B1_REV2_SOURCE,
  B1_REV2_CLAUSE,
  B1_REV2_QUOTE_START,
  B1_REV2_QUOTE_END,
  B1_REV2_QUOTE,
);

const B1_REV2_PROJECT: Project = {
  projectId: 'proj-sim-b1-rev2',
  draftRevision: 2,
  activeRequest: B1_REV2_SOURCE,
  clauses: [B1_REV2_CLAUSE],
  reply: null,
  findings: [],
  openDecisions: [],
  decisions: {},
  questions: [],
  lastCopy: null,
  sentCopy: null,
};

const B1_REV2_REQUEST: AiRequest = {
  requestId: 'ai-req-sim-b1-rev2',
  projectId: B1_REV2_PROJECT.projectId,
  draftRevision: B1_REV2_PROJECT.draftRevision,
  sourceRevisions: { [B1_REV2_SOURCE.sourceId]: B1_REV2_SOURCE.sourceRevision },
  maskRevision: 1,
  permittedClauseIds: [B1_REV2_CLAUSE.clauseId],
  targetFindingRevisions: {},
  permissionState: 'granted',
};

const B1_REV2_VALID_SUGGESTION: SuggestedFinding = {
  suggestionId: 'sug-sim-b1-rev2-valid',
  requestId: B1_REV2_REQUEST.requestId,
  projectId: B1_REV2_PROJECT.projectId,
  draftRevision: B1_REV2_PROJECT.draftRevision,
  sourceId: B1_REV2_SOURCE.sourceId,
  sourceRevision: B1_REV2_SOURCE.sourceRevision,
  maskRevision: B1_REV2_REQUEST.maskRevision,
  clauseId: B1_REV2_CLAUSE.clauseId,
  toolName: 'check_scope',
  field: 'order history',
  quote: B1_REV2_QUOTE,
  start: B1_REV2_QUOTE_START,
  end: B1_REV2_QUOTE_END,
  note: 'Clarify whether buyers should link to an existing order service or use a new order-history page.',
};

// Duplicate ambiguous match setup (quote appears twice in clause/masked text)
const B1_DUP_TEXT =
  'Let buyers review past purchases. Guests can review past purchases.';
const B1_DUP_SOURCE: Source = {
  sourceId: 'src-sim-b1-dup',
  kind: 'request',
  sourceRevision: 2,
  originalText: B1_DUP_TEXT,
};
const B1_DUP_CLAUSE: Clause = {
  sourceId: B1_DUP_SOURCE.sourceId,
  sourceRevision: B1_DUP_SOURCE.sourceRevision,
  clauseId: 'src-sim-b1-dup:cl-b1-rev2',
  displayLabel: 'B1',
  start: 0,
  end: B1_DUP_TEXT.length,
  text: B1_DUP_TEXT,
};
const B1_DUP_PROJECT: Project = {
  ...B1_REV2_PROJECT,
  activeRequest: B1_DUP_SOURCE,
  clauses: [B1_DUP_CLAUSE],
};
const B1_DUP_REQUEST: AiRequest = {
  ...B1_REV2_REQUEST,
  requestId: 'ai-req-sim-b1-dup',
  sourceRevisions: { [B1_DUP_SOURCE.sourceId]: B1_DUP_SOURCE.sourceRevision },
  permittedClauseIds: [B1_DUP_CLAUSE.clauseId],
};

// Masked contact placeholder setup ("buyers" -> "[contact]")
const B1_MASKED_TEXT = 'Let [contact] review past purchases.';
const B1_MASK_MAP: MaskMap = {
  sourceId: B1_REV2_SOURCE.sourceId,
  sourceRevision: B1_REV2_SOURCE.sourceRevision,
  maskRevision: 1,
  originalText: B1_REV2_SOURCE.originalText,
  maskedText: B1_MASKED_TEXT,
  segments: [
    {
      maskedStart: 4,
      maskedEnd: 13,
      originalStart: 4,
      originalEnd: 10,
      placeholder: '[contact]',
    },
  ],
};
if (B1_MASKED_TEXT.slice(4, 13) !== '[contact]') {
  throw new Error('Simulated B1 mask segment mismatch.');
}
if (B1_REV2_SOURCE.originalText.slice(4, 10) !== 'buyers') {
  throw new Error('Simulated B1 mask original segment mismatch.');
}

/**
 * Fictional B1 rev 2 suggestion scenario and labelled simulated failure
 * variants matching `04 Tests and demo.md`.
 */
export const HANDOFF_B1_REV2_SCENARIO: SimulatedHandoffPack<HandoffB1Rev2Scenario> =
  {
    simulated: true,
    label:
      'Simulated API boundary scenario: fictional clause B1 rev 2 and failure variants (no remote model call)',
    items: {
      source: B1_REV2_SOURCE,
      clause: B1_REV2_CLAUSE,
      activeProject: B1_REV2_PROJECT,
      request: B1_REV2_REQUEST,
      maskedText: B1_REV2_TEXT,
      validSuggestion: B1_REV2_VALID_SUGGESTION,
      failureVariants: [
        {
          id: 'disallowed_tool',
          label: 'Simulated failure: disallowed tool name',
          expectedReason: 'disallowed_tool',
          activeProject: B1_REV2_PROJECT,
          request: B1_REV2_REQUEST,
          maskedText: B1_REV2_TEXT,
          suggestion: {
            ...B1_REV2_VALID_SUGGESTION,
            suggestionId: 'sug-sim-b1-rev2-disallowed-tool',
            toolName: 'approve_all' as unknown as SuggestedFinding['toolName'],
          },
        },
        {
          id: 'invented_quote',
          label: 'Simulated failure: invented quote not present in source',
          expectedReason: 'quote_not_found_in_masked',
          activeProject: B1_REV2_PROJECT,
          request: B1_REV2_REQUEST,
          maskedText: B1_REV2_TEXT,
          suggestion: {
            ...B1_REV2_VALID_SUGGESTION,
            suggestionId: 'sug-sim-b1-rev2-invented-quote',
            quote: 'download PDF invoices',
          },
        },
        {
          id: 'duplicate_ambiguous_match',
          label: 'Simulated failure: duplicate ambiguous quote match',
          expectedReason: 'quote_ambiguous_in_masked',
          activeProject: B1_DUP_PROJECT,
          request: B1_DUP_REQUEST,
          maskedText: B1_DUP_TEXT,
          suggestion: {
            ...B1_REV2_VALID_SUGGESTION,
            suggestionId: 'sug-sim-b1-rev2-duplicate-match',
            requestId: B1_DUP_REQUEST.requestId,
            sourceId: B1_DUP_SOURCE.sourceId,
            clauseId: B1_DUP_CLAUSE.clauseId,
          },
        },
        {
          id: 'wrong_revision',
          label: 'Simulated failure: stale source revision (rev 1 vs active rev 2)',
          expectedReason: 'source_revision_stale',
          activeProject: B1_REV2_PROJECT,
          request: B1_REV2_REQUEST,
          maskedText: B1_REV2_TEXT,
          suggestion: {
            ...B1_REV2_VALID_SUGGESTION,
            suggestionId: 'sug-sim-b1-rev2-wrong-revision',
            sourceRevision: 1,
          },
        },
        {
          id: 'quote_overlapping_mask',
          label: 'Simulated failure: quote spanning [contact] mask placeholder',
          expectedReason: 'quote_overlaps_mask',
          activeProject: B1_REV2_PROJECT,
          request: B1_REV2_REQUEST,
          maskedText: B1_MASKED_TEXT,
          maskMap: B1_MASK_MAP,
          suggestion: {
            ...B1_REV2_VALID_SUGGESTION,
            suggestionId: 'sug-sim-b1-rev2-mask-overlap',
            quote: '[contact] review past purchases',
            start: 4,
            end: 35,
          },
        },
      ],
    },
  };
