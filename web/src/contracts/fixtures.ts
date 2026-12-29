import type {
  Clause,
  Finding,
  ReviewDecision,
  Source,
} from './project';

/**
 * Fictional public walkthrough request from 04 Tests and demo.md.
 * Labelled sample data only — never pass off as live analysis.
 */
export const SAMPLE_REQUEST_TEXT =
  'We need a modern site quickly. Maybe add payments later. We have some photos. Can you handle images? No login for launch.';

export const SAMPLE_SOURCE_ID = 'src-req-sample';

export const SAMPLE_SOURCE: Source = {
  sourceId: SAMPLE_SOURCE_ID,
  kind: 'request',
  sourceRevision: 1,
  originalText: SAMPLE_REQUEST_TEXT,
};

/**
 * Exact zero-based UTF-16 ranges inside SAMPLE_REQUEST_TEXT.
 * R3 groups two separate sentences, stored as distinct clauses per 02.
 */
export const SAMPLE_CLAUSES: readonly Clause[] = [
  {
    sourceId: SAMPLE_SOURCE_ID,
    sourceRevision: 1,
    clauseId: 'cl-r1-1',
    displayLabel: 'R1',
    start: 0,
    end: 30,
    text: 'We need a modern site quickly.',
  },
  {
    sourceId: SAMPLE_SOURCE_ID,
    sourceRevision: 1,
    clauseId: 'cl-r2-1',
    displayLabel: 'R2',
    start: 31,
    end: 56,
    text: 'Maybe add payments later.',
  },
  {
    sourceId: SAMPLE_SOURCE_ID,
    sourceRevision: 1,
    clauseId: 'cl-r3-1',
    displayLabel: 'R3',
    start: 57,
    end: 77,
    text: 'We have some photos.',
  },
  {
    sourceId: SAMPLE_SOURCE_ID,
    sourceRevision: 1,
    clauseId: 'cl-r3-2',
    displayLabel: 'R3',
    start: 78,
    end: 100,
    text: 'Can you handle images?',
  },
  {
    sourceId: SAMPLE_SOURCE_ID,
    sourceRevision: 1,
    clauseId: 'cl-r4-1',
    displayLabel: 'R4',
    start: 101,
    end: 121,
    text: 'No login for launch.',
  },
];

/**
 * Documented UI1 subset from 02 Architecture and contracts.md:
 * - F01: Website requested, Confirmed, Pending (eligible freelancer deliverable)
 * - F03: Launch login exclusion, Confirmed (never enters checklist)
 * - F04: Budget, Missing (no supporting quote — never invent evidence)
 *
 * F02 (launch date 'quickly') and F05 (reply banner images) are intentionally
 * excluded from UI1's initial subset per 03 / Khushi.md. F05 is reserved for
 * the reply workflow in UI4.
 */
export const UI1_SAMPLE_FINDINGS: readonly Finding[] = [
  {
    findingId: 'F01',
    findingRevision: 1,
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
    priorSupportedValue: null,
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
];

export function createInitialSampleDecisions(): Readonly<Record<string, ReviewDecision>> {
  return {
    F01: {
      findingId: 'F01',
      reviewedRevision: 1,
      acceptState: 'Pending',
      agreementState: 'Unverified',
      conflictEvidence: [],
      dependencyIds: [],
    },
    F03: {
      findingId: 'F03',
      reviewedRevision: 1,
      acceptState: 'Pending',
      agreementState: 'Unverified',
      conflictEvidence: [],
      dependencyIds: [],
    },
    F04: {
      findingId: 'F04',
      reviewedRevision: 1,
      acceptState: 'Pending',
      agreementState: 'Unverified',
      conflictEvidence: [],
      dependencyIds: [],
    },
  };
}
