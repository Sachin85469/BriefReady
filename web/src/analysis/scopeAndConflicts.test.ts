import { describe, expect, it } from 'vitest';
import {
  isAcceptanceEligible,
  type Evidence,
  type Finding,
  type Project,
  type ReviewDecision,
  type Source,
} from '../contracts';
import { fieldOrder } from '../questions/questionBank';
import {
  checkConditionalGuard,
  evaluateMaterialEdit,
  extractNumericQuantity,
  hasQuantityChange,
  isMaterialFindingChange,
  mapFindingFieldToQuestionField,
  recheckFindingsAfterSourceEdit,
  validateEvidenceIntegrity,
} from './scopeAndConflicts';
import { indexSource } from './sourceIndex';

function deepFreeze<T>(value: T): T {
  if (value !== null && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const key of Object.keys(value as Record<string, unknown>)) {
      deepFreeze((value as Record<string, unknown>)[key]);
    }
  }
  return value;
}

function makeEvidence(source: Source, phrase: string, clauseIndex = 0): Evidence {
  const { clauses } = indexSource(source);
  const clause = clauses[clauseIndex];
  if (clause === undefined) {
    throw new Error(`Clause index ${clauseIndex} out of range for ${source.sourceId}`);
  }
  const offset = clause.text.indexOf(phrase);
  if (offset === -1) {
    throw new Error(`Phrase "${phrase}" not found in clause "${clause.text}"`);
  }
  const start = clause.start + offset;
  const end = start + phrase.length;
  return {
    sourceId: source.sourceId,
    sourceRevision: source.sourceRevision,
    clauseId: clause.clauseId,
    start,
    end,
    quote: source.originalText.slice(start, end),
  };
}

function createBaseScenario() {
  const reqSource: Source = {
    sourceId: 'src-req-1',
    kind: 'request',
    sourceRevision: 1,
    originalText:
      'We need a modern website quickly. No login for launch. Maybe add payments later.',
  };
  const replySource: Source = {
    sourceId: 'src-rep-1',
    kind: 'reply',
    sourceRevision: 1,
    originalText:
      'Please include 2 banner images for the homepage. Also update the gallery for 10 banner images if approved.',
  };

  const websiteFinding: Finding = {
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
    evidence: [makeEvidence(reqSource, 'We need a modern website quickly.', 0)],
    priorSupportedValue: null,
  };

  const bannerFinding: Finding = {
    findingId: 'F05',
    findingRevision: 1,
    field: 'images',
    subject: 'Banner images',
    kind: 'deliverable',
    value: '2 banner images',
    unit: 'banners',
    owner: 'freelancer',
    release: 'launch',
    condition: null,
    evidenceStatus: 'Confirmed',
    evidence: [makeEvidence(replySource, '2 banner images', 0)],
    priorSupportedValue: null,
  };

  const decisions: Record<string, ReviewDecision> = {
    F01: {
      findingId: 'F01',
      reviewedRevision: 1,
      acceptState: 'Accepted',
      agreementState: 'Agreed',
      conflictEvidence: [],
      dependencyIds: [],
    },
    F05: {
      findingId: 'F05',
      reviewedRevision: 1,
      acceptState: 'Accepted',
      agreementState: 'Agreed',
      conflictEvidence: [],
      dependencyIds: [],
    },
  };

  const project: Project = {
    projectId: 'proj-s3-test',
    draftRevision: 1,
    activeRequest: reqSource,
    clauses: [...indexSource(reqSource).clauses, ...indexSource(replySource).clauses],
    reply: replySource,
    findings: [websiteFinding, bannerFinding],
    openDecisions: [],
    decisions,
    questions: [],
    lastCopy: null,
    sentCopy: null,
  };

  return { reqSource, replySource, websiteFinding, bannerFinding, project };
}

describe('extractNumericQuantity & hasQuantityChange', () => {
  it('extracts digit quantities including commas and decimals', () => {
    expect(extractNumericQuantity('2 banner images')).toBe(2);
    expect(extractNumericQuantity('Include 1,200 photos')).toBe(1200);
    expect(extractNumericQuantity('₹10,00,000')).toBe(1000000);
    expect(extractNumericQuantity('2.5 hours of work')).toBe(2.5);
    expect(extractNumericQuantity('0 revisions')).toBe(0);
  });

  it('extracts English cardinal number words and compound numbers', () => {
    expect(extractNumericQuantity('ten banners')).toBe(10);
    expect(extractNumericQuantity('two banner images')).toBe(2);
    expect(extractNumericQuantity('twenty-five images')).toBe(25);
    expect(extractNumericQuantity('twenty\u2013five images')).toBe(25);
    expect(extractNumericQuantity('twenty\u2014five images')).toBe(25);
    expect(extractNumericQuantity('one hundred and twenty pages')).toBe(120);
    expect(extractNumericQuantity('zero logins')).toBe(0);
  });

  it('returns null when no standalone quantity exists and avoids substring false positives', () => {
    expect(extractNumericQuantity('Modern website requested')).toBeNull();
    expect(extractNumericQuantity('Someone should review content')).toBeNull();
    expect(extractNumericQuantity('')).toBeNull();
  });

  it('detects numeric and presence/absence quantity changes', () => {
    expect(hasQuantityChange('2 banner images', '10 banner images')).toBe(true);
    expect(hasQuantityChange('2 banner images', 'two banners')).toBe(false);
    expect(hasQuantityChange('banner images', '10 banner images')).toBe(true);
    expect(hasQuantityChange('modern site', 'updated modern site')).toBe(false);
  });

  it('does not greedily sum unrelated adjacent number words', () => {
    expect(extractNumericQuantity('two three')).toBe(2);
    expect(extractNumericQuantity('twenty thirty')).toBe(20);
    expect(extractNumericQuantity('two sets of 5 banners')).toBe(2);
    expect(extractNumericQuantity('five hundred two hundred')).toBe(500);
    expect(hasQuantityChange('two three', '5')).toBe(true);
    expect(hasQuantityChange('twenty thirty', '50')).toBe(true);
    expect(hasQuantityChange('₹10,00,000', '1000000')).toBe(false);
    expect(hasQuantityChange('2.5 hours', '2 hours')).toBe(true);
    expect(hasQuantityChange('twenty\u2014five images', '25 images')).toBe(false);
  });
});

describe('isMaterialFindingChange', () => {
  it('treats identical or whitespace-padded values as non-material', () => {
    const { bannerFinding } = createBaseScenario();
    expect(isMaterialFindingChange(bannerFinding, {})).toBe(false);
    expect(
      isMaterialFindingChange(bannerFinding, {
        value: '  2 banner images  ',
        unit: ' banners ',
        subject: ' Banner images ',
      }),
    ).toBe(false);
  });

  it('flags owner, unit, release, condition, kind, subject, field, value, and evidenceStatus changes', () => {
    const { bannerFinding } = createBaseScenario();
    expect(isMaterialFindingChange(bannerFinding, { value: '10 banner images' })).toBe(true);
    expect(isMaterialFindingChange(bannerFinding, { unit: 'images' })).toBe(true);
    expect(isMaterialFindingChange(bannerFinding, { unit: null })).toBe(true);
    expect(isMaterialFindingChange(bannerFinding, { owner: 'client' })).toBe(true);
    expect(isMaterialFindingChange(bannerFinding, { release: 'later' })).toBe(true);
    expect(isMaterialFindingChange(bannerFinding, { condition: 'only if approved' })).toBe(true);
    expect(isMaterialFindingChange(bannerFinding, { kind: 'asset' })).toBe(true);
    expect(isMaterialFindingChange(bannerFinding, { subject: 'Hero banners' })).toBe(true);
    expect(isMaterialFindingChange(bannerFinding, { field: 'imageCount' })).toBe(true);
    expect(isMaterialFindingChange(bannerFinding, { evidenceStatus: 'Unclear' })).toBe(true);
    expect(isMaterialFindingChange(bannerFinding, { evidenceStatus: 'Missing' })).toBe(true);
  });

  it('treats null vs empty string strictly as different', () => {
    const { bannerFinding } = createBaseScenario();
    expect(isMaterialFindingChange(bannerFinding, { condition: '' })).toBe(true);
  });
});

describe('mapFindingFieldToQuestionField', () => {
  it('maps findings strictly to valid QuestionField keys from questionBank.ts', () => {
    const validSet = new Set<string>(fieldOrder);
    const { bannerFinding, websiteFinding } = createBaseScenario();

    expect(mapFindingFieldToQuestionField(bannerFinding)).toBe('imageCount');
    expect(mapFindingFieldToQuestionField(websiteFinding)).toBe('launchScope');
    expect(
      mapFindingFieldToQuestionField({ ...websiteFinding, field: 'access' }),
    ).toBe('accessTiming');
    expect(
      mapFindingFieldToQuestionField({ ...websiteFinding, field: 'payments' }),
    ).toBe('featureScope');
    expect(
      mapFindingFieldToQuestionField({ ...websiteFinding, field: 'budget' }),
    ).toBe('budget');
    expect(
      mapFindingFieldToQuestionField({ ...websiteFinding, field: 'date' }),
    ).toBe('launchDate');
    expect(
      mapFindingFieldToQuestionField({ ...websiteFinding, field: 'order history' }),
    ).toBe('orderScope');

    const fallback = mapFindingFieldToQuestionField({
      ...websiteFinding,
      field: 'customUnknownField',
      subject: 'Mystery item',
      kind: 'deliverable',
      unit: null,
    });
    expect(validSet.has(fallback)).toBe(true);
  });
});

describe('evaluateMaterialEdit (AT08 & targeted invalidation)', () => {
  it('throws a clear Error when findingId does not exist', () => {
    const { project } = createBaseScenario();
    expect(() =>
      evaluateMaterialEdit({
        project,
        findingId: 'F999',
        proposed: { value: 'anything' },
      }),
    ).toThrow(/F999/);
  });

  it('AT08: editing accepted 2 banners to 10 without evidence preserves prior quote and Website acceptance', () => {
    const { project, bannerFinding } = createBaseScenario();
    const originalQuote = bannerFinding.evidence[0];
    const snapshot = structuredClone(project);
    deepFreeze(project);

    const result = evaluateMaterialEdit({
      project,
      findingId: 'F05',
      proposed: { value: '10 banner images' },
    });

    expect(result.isMaterial).toBe(true);
    expect(result.updatedFinding.findingRevision).toBe(2);
    expect(result.updatedFinding.value).toBe('10 banner images');
    expect(result.updatedFinding.priorSupportedValue).toBe('2 banner images');
    expect(result.updatedFinding.evidence).toEqual([originalQuote]);
    expect(result.updatedFinding.evidenceStatus).toBe('Unclear');

    expect(result.updatedDecision.findingId).toBe('F05');
    expect(result.updatedDecision.reviewedRevision).toBe(2);
    expect(result.updatedDecision.acceptState).toBe('Pending');
    expect(result.updatedDecision.agreementState).toBe('Unverified');

    expect(result.invalidatedFindingIds).toEqual(['F05']);
    expect(result.preservedFindingIds).toEqual(['F01']);

    expect(result.reopenedDecisions).toHaveLength(1);
    const reopened = result.reopenedDecisions[0]!;
    expect(reopened.field).toBe('imageCount');
    expect(reopened.hasConflict).toBe(true);
    expect(reopened.possibleFeeChange).toBe(true);
    expect(reopened.sourceOrder).toBeNull();
    expect(reopened.affectedFindingIds).toEqual(['F05']);
    expect(reopened.affectedFindingRevisions).toEqual({ F05: 2 });

    // Strict immutability
    expect(project).toEqual(snapshot);
  });

  it('double unsupported edit (2 -> 10 -> 15) keeps original supported "2 banner images"', () => {
    const { project, bannerFinding } = createBaseScenario();
    const originalQuote = bannerFinding.evidence[0];

    const first = evaluateMaterialEdit({
      project,
      findingId: 'F05',
      proposed: { value: '10 banner images' },
    });

    const afterFirst: Project = {
      ...project,
      draftRevision: 2,
      findings: project.findings.map((f) =>
        f.findingId === 'F05' ? first.updatedFinding : f,
      ),
      decisions: {
        ...project.decisions,
        F05: first.updatedDecision,
      },
    };
    deepFreeze(afterFirst);

    const second = evaluateMaterialEdit({
      project: afterFirst,
      findingId: 'F05',
      proposed: { value: '15 banner images' },
    });

    expect(second.updatedFinding.findingRevision).toBe(3);
    expect(second.updatedFinding.value).toBe('15 banner images');
    expect(second.updatedFinding.priorSupportedValue).toBe('2 banner images');
    expect(second.updatedFinding.evidence).toEqual([originalQuote]);
    expect(second.updatedFinding.evidenceStatus).toBe('Unclear');
    expect(first.reopenedDecisions[0]?.decisionId).toBe(
      second.reopenedDecisions[0]?.decisionId,
    );
    expect(first.reopenedDecisions[0]?.decisionId).not.toMatch(/-rev\d+/);
  });

  it('confirmed -> confirmed -> unsupported edit (2 -> 5 -> 10) keeps "5 banner images" matching preserved ev2', () => {
    const replySource: Source = {
      sourceId: 'src-rep-chain',
      kind: 'reply',
      sourceRevision: 1,
      originalText:
        'Start with 2 banner images. Actually make it 5 banner images for launch.',
    };
    const ev1 = makeEvidence(replySource, '2 banner images', 0);
    const ev2 = makeEvidence(replySource, '5 banner images', 1);

    const initial: Finding = {
      findingId: 'F05',
      findingRevision: 1,
      field: 'images',
      subject: 'Banner images',
      kind: 'deliverable',
      value: '2 banner images',
      unit: 'banners',
      owner: 'freelancer',
      release: 'launch',
      condition: null,
      evidenceStatus: 'Confirmed',
      evidence: [ev1],
      priorSupportedValue: null,
    };

    const project1: Project = {
      projectId: 'proj-chain',
      draftRevision: 1,
      activeRequest: null,
      clauses: indexSource(replySource).clauses,
      reply: replySource,
      findings: [initial],
      openDecisions: [],
      decisions: {
        F05: {
          findingId: 'F05',
          reviewedRevision: 1,
          acceptState: 'Accepted',
          agreementState: 'Agreed',
          conflictEvidence: [],
          dependencyIds: [],
        },
      },
      questions: [],
      lastCopy: null,
      sentCopy: null,
    };
    deepFreeze(project1);

    const confirmedEdit = evaluateMaterialEdit({
      project: project1,
      findingId: 'F05',
      proposed: { value: '5 banner images' },
      newEvidence: [ev2],
    });
    expect(confirmedEdit.updatedFinding.findingRevision).toBe(2);
    expect(confirmedEdit.updatedFinding.evidenceStatus).toBe('Confirmed');
    expect(confirmedEdit.updatedFinding.evidence).toEqual([ev2]);
    expect(confirmedEdit.updatedFinding.priorSupportedValue).toBe('2 banner images');

    const project2: Project = {
      ...project1,
      draftRevision: 2,
      findings: [confirmedEdit.updatedFinding],
      decisions: { F05: confirmedEdit.updatedDecision },
    };
    deepFreeze(project2);

    const unsupportedEdit = evaluateMaterialEdit({
      project: project2,
      findingId: 'F05',
      proposed: { value: '10 banner images' },
    });
    expect(unsupportedEdit.updatedFinding.findingRevision).toBe(3);
    expect(unsupportedEdit.updatedFinding.value).toBe('10 banner images');
    expect(unsupportedEdit.updatedFinding.evidenceStatus).toBe('Unclear');
    expect(unsupportedEdit.updatedFinding.evidence).toEqual([ev2]);
    expect(unsupportedEdit.updatedFinding.priorSupportedValue).toBe('5 banner images');
  });

  it('accepts valid new evidence on material edit while preserving priorSupportedValue', () => {
    const { project, replySource } = createBaseScenario();
    const newEv = makeEvidence(replySource, '10 banner images', 1);

    const result = evaluateMaterialEdit({
      project,
      findingId: 'F05',
      proposed: { value: '10 banner images' },
      newEvidence: [newEv],
    });

    expect(result.isMaterial).toBe(true);
    expect(result.updatedFinding.evidence).toEqual([newEv]);
    expect(result.updatedFinding.evidenceStatus).toBe('Confirmed');
    expect(result.updatedFinding.priorSupportedValue).toBe('2 banner images');
    expect(result.updatedDecision.acceptState).toBe('Pending');
    expect(result.reopenedDecisions[0]?.hasConflict).toBe(true); // previously Accepted
  });

  it('rejects tampered newEvidence and treats the material edit as unsupported', () => {
    const { project, replySource, bannerFinding } = createBaseScenario();
    const badEv: Evidence = {
      ...makeEvidence(replySource, '10 banner images', 1),
      quote: '99 banner images',
    };

    const result = evaluateMaterialEdit({
      project,
      findingId: 'F05',
      proposed: { value: '99 banner images' },
      newEvidence: [badEv],
    });

    expect(result.updatedFinding.evidence).toEqual(bannerFinding.evidence);
    expect(result.updatedFinding.evidenceStatus).toBe('Unclear');
    expect(result.updatedFinding.priorSupportedValue).toBe('2 banner images');
  });

  it('handles non-material edits with zero invalidations and unchanged revision', () => {
    const { project } = createBaseScenario();
    const snapshot = structuredClone(project);
    deepFreeze(project);

    const result = evaluateMaterialEdit({
      project,
      findingId: 'F05',
      proposed: { value: ' 2 banner images ', unit: 'banners' },
    });

    expect(result.isMaterial).toBe(false);
    expect(result.updatedFinding.findingRevision).toBe(1);
    expect(result.updatedDecision.acceptState).toBe('Accepted');
    expect(result.invalidatedFindingIds).toEqual([]);
    expect(result.reopenedDecisions).toEqual([]);
    expect(result.preservedFindingIds).toEqual(['F01']);
    expect(project).toEqual(snapshot);
  });

  it('sets possibleFeeChange to false when only evidenceStatus changes', () => {
    const { project } = createBaseScenario();
    const result = evaluateMaterialEdit({
      project,
      findingId: 'F05',
      proposed: { evidenceStatus: 'Unclear' },
    });

    expect(result.isMaterial).toBe(true);
    expect(result.reopenedDecisions[0]?.possibleFeeChange).toBe(false);
  });

  it('performs transitive dependency invalidation (A -> B -> C) without touching unrelated W', () => {
    const { reqSource } = createBaseScenario();
    const mkFinding = (id: string, subject: string): Finding => ({
      findingId: id,
      findingRevision: 1,
      field: 'website',
      subject,
      kind: 'deliverable',
      value: `${subject} deliverable`,
      unit: null,
      owner: 'freelancer',
      release: 'launch',
      condition: null,
      evidenceStatus: 'Confirmed',
      evidence: [makeEvidence(reqSource, 'We need a modern website quickly.', 0)],
      priorSupportedValue: null,
    });

    const project: Project = {
      projectId: 'proj-dep-graph',
      draftRevision: 1,
      activeRequest: reqSource,
      clauses: indexSource(reqSource).clauses,
      reply: null,
      findings: [mkFinding('A', 'Base'), mkFinding('B', 'Mid'), mkFinding('C', 'Top'), mkFinding('W', 'Website')],
      openDecisions: [],
      decisions: {
        A: { findingId: 'A', reviewedRevision: 1, acceptState: 'Accepted', agreementState: 'Agreed', conflictEvidence: [], dependencyIds: [] },
        B: { findingId: 'B', reviewedRevision: 1, acceptState: 'Accepted', agreementState: 'Agreed', conflictEvidence: [], dependencyIds: ['A'] },
        C: { findingId: 'C', reviewedRevision: 1, acceptState: 'Accepted', agreementState: 'Agreed', conflictEvidence: [], dependencyIds: ['B'] },
        W: { findingId: 'W', reviewedRevision: 1, acceptState: 'Accepted', agreementState: 'Agreed', conflictEvidence: [], dependencyIds: [] },
      },
      questions: [],
      lastCopy: null,
      sentCopy: null,
    };
    deepFreeze(project);

    const result = evaluateMaterialEdit({
      project,
      findingId: 'A',
      proposed: { value: 'Updated base deliverable' },
    });

    expect(result.invalidatedFindingIds).toEqual(['A', 'B', 'C']);
    expect(result.preservedFindingIds).toEqual(['W']);
    expect(result.reopenedDecisions[0]?.affectedFindingRevisions).toEqual({
      A: 2,
      B: 1,
      C: 1,
    });
  });

  it('terminates safely on circular dependency graphs', () => {
    const { reqSource } = createBaseScenario();
    const mkFinding = (id: string): Finding => ({
      findingId: id,
      findingRevision: 1,
      field: 'website',
      subject: id,
      kind: 'deliverable',
      value: `item ${id}`,
      unit: null,
      owner: 'freelancer',
      release: 'launch',
      condition: null,
      evidenceStatus: 'Confirmed',
      evidence: [makeEvidence(reqSource, 'We need a modern website quickly.', 0)],
      priorSupportedValue: null,
    });

    const project: Project = {
      projectId: 'proj-cycle',
      draftRevision: 1,
      activeRequest: reqSource,
      clauses: indexSource(reqSource).clauses,
      reply: null,
      findings: [mkFinding('A'), mkFinding('B')],
      openDecisions: [],
      decisions: {
        A: { findingId: 'A', reviewedRevision: 1, acceptState: 'Accepted', agreementState: 'Agreed', conflictEvidence: [], dependencyIds: ['B'] },
        B: { findingId: 'B', reviewedRevision: 1, acceptState: 'Accepted', agreementState: 'Agreed', conflictEvidence: [], dependencyIds: ['A'] },
      },
      questions: [],
      lastCopy: null,
      sentCopy: null,
    };

    const result = evaluateMaterialEdit({
      project,
      findingId: 'A',
      proposed: { value: 'changed A' },
    });

    expect(result.invalidatedFindingIds).toEqual(['A', 'B']);
    expect(result.preservedFindingIds).toEqual([]);
  });

  it('deduplicates reopenedDecision.decisionId against existing project.openDecisions only on collision', () => {
    const { project } = createBaseScenario();

    const first = evaluateMaterialEdit({
      project,
      findingId: 'F05',
      proposed: { value: '10 banner images' },
    });
    const baseId = first.reopenedDecisions[0]!.decisionId;
    expect(baseId).not.toMatch(/-\d+$/);

    const projectWithBase: Project = {
      ...project,
      openDecisions: [first.reopenedDecisions[0]!],
    };
    const second = evaluateMaterialEdit({
      project: projectWithBase,
      findingId: 'F05',
      proposed: { value: '10 banner images' },
    });
    expect(second.reopenedDecisions[0]?.decisionId).toBe(`${baseId}-2`);

    const projectWithBaseAnd2: Project = {
      ...project,
      openDecisions: [
        first.reopenedDecisions[0]!,
        second.reopenedDecisions[0]!,
      ],
    };
    const third = evaluateMaterialEdit({
      project: projectWithBaseAnd2,
      findingId: 'F05',
      proposed: { value: '10 banner images' },
    });
    expect(third.reopenedDecisions[0]?.decisionId).toBe(`${baseId}-3`);
  });
});

describe('recheckFindingsAfterSourceEdit', () => {
  it('classifies preserved, broken, ambiguous, and unrelated-source findings accurately', () => {
    const reqSource: Source = {
      sourceId: 'src-req',
      kind: 'request',
      sourceRevision: 1,
      originalText: 'Build the site. Add footer links. Include banner now.',
    };
    const otherSource: Source = {
      sourceId: 'src-other',
      kind: 'reply',
      sourceRevision: 1,
      originalText: 'Separate reply text.',
    };

    const findings: Finding[] = [
      {
        findingId: 'F-preserved',
        findingRevision: 1,
        field: 'website',
        subject: 'Site',
        kind: 'deliverable',
        value: 'Build the site',
        unit: null,
        owner: 'freelancer',
        release: 'launch',
        condition: null,
        evidenceStatus: 'Confirmed',
        evidence: [makeEvidence(reqSource, 'Build the site.', 0)],
        priorSupportedValue: null,
      },
      {
        findingId: 'F-broken',
        findingRevision: 1,
        field: 'website',
        subject: 'Footer',
        kind: 'deliverable',
        value: 'Footer links',
        unit: null,
        owner: 'freelancer',
        release: 'launch',
        condition: null,
        evidenceStatus: 'Confirmed',
        evidence: [makeEvidence(reqSource, 'Add footer links.', 1)],
        priorSupportedValue: null,
      },
      {
        findingId: 'F-ambiguous',
        findingRevision: 1,
        field: 'images',
        subject: 'Banner',
        kind: 'deliverable',
        value: 'Banner',
        unit: 'banners',
        owner: 'freelancer',
        release: 'launch',
        condition: null,
        evidenceStatus: 'Confirmed',
        evidence: [makeEvidence(reqSource, 'banner', 2)],
        priorSupportedValue: null,
      },
      {
        findingId: 'F-other',
        findingRevision: 1,
        field: 'copy',
        subject: 'Reply note',
        kind: 'fact',
        value: 'Separate reply text',
        unit: null,
        owner: 'unknown',
        release: 'unknown',
        condition: null,
        evidenceStatus: 'Confirmed',
        evidence: [makeEvidence(otherSource, 'Separate reply text.', 0)],
        priorSupportedValue: null,
      },
    ];

    const updatedSource: Source = {
      sourceId: 'src-req',
      kind: 'request',
      sourceRevision: 2,
      originalText: 'Build the site. Intro banner and outro banner.',
    };

    const outcome = recheckFindingsAfterSourceEdit(findings, updatedSource);
    expect(outcome.affectedFindingIds).toEqual(['F-broken', 'F-ambiguous']);
    expect(outcome.preservedFindingIds).toEqual(['F-preserved', 'F-other']);
    expect(outcome.results.find((r) => r.findingId === 'F-preserved')?.recheck.status).toBe('preserved');
    expect(outcome.results.find((r) => r.findingId === 'F-broken')?.recheck.status).toBe('broken');
    expect(outcome.results.find((r) => r.findingId === 'F-ambiguous')?.recheck.status).toBe('ambiguous');
  });
});

describe('validateEvidenceIntegrity (AT04)', () => {
  it('validates clean Confirmed finding and catches Missing/Confirmed/tampered/unknown issues', () => {
    const { reqSource, websiteFinding } = createBaseScenario();

    expect(validateEvidenceIntegrity(websiteFinding, [reqSource])).toEqual({
      valid: true,
      issues: [],
    });

    const missingWithQuote: Finding = {
      ...websiteFinding,
      findingId: 'F-miss-bad',
      evidenceStatus: 'Missing',
    };
    expect(validateEvidenceIntegrity(missingWithQuote, [reqSource])).toEqual({
      valid: false,
      issues: ['missing_finding_has_evidence'],
    });
    expect(isAcceptanceEligible(missingWithQuote)).toBe(false);

    const confirmedNoQuote: Finding = {
      ...websiteFinding,
      findingId: 'F-conf-bad',
      evidence: [],
    };
    expect(validateEvidenceIntegrity(confirmedNoQuote, [reqSource])).toEqual({
      valid: false,
      issues: ['confirmed_finding_missing_evidence'],
    });

    const tamperedQuote: Finding = {
      ...websiteFinding,
      evidence: [
        {
          ...websiteFinding.evidence[0]!,
          quote: 'Tampered text here.',
        },
      ],
    };
    const tamperedResult = validateEvidenceIntegrity(tamperedQuote, [reqSource]);
    expect(tamperedResult.valid).toBe(false);
    expect(tamperedResult.issues).toContain('evidence_0_quote_mismatch');

    const unknownSourceResult = validateEvidenceIntegrity(websiteFinding, []);
    expect(unknownSourceResult.valid).toBe(false);
    expect(unknownSourceResult.issues).toContain('unknown_source:src-req-1');

    // Confirm AT04 eligibility invariants for non-deliverable types
    const exclusion: Finding = { ...websiteFinding, kind: 'exclusion' };
    const clientAsset: Finding = { ...websiteFinding, kind: 'asset', owner: 'client' };
    const fact: Finding = { ...websiteFinding, kind: 'fact', owner: 'unknown' };
    expect(isAcceptanceEligible(exclusion)).toBe(false);
    expect(isAcceptanceEligible(clientAsset)).toBe(false);
    expect(isAcceptanceEligible(fact)).toBe(false);
  });

  it('flags Unclear, conditional, and non-Confirmed empty-evidence deliverables as ineligible for acceptance', () => {
    const { reqSource, websiteFinding } = createBaseScenario();

    const unclearDeliverable: Finding = {
      ...websiteFinding,
      findingId: 'F-unclear-deliv',
      evidenceStatus: 'Unclear',
    };
    const unclearRes = validateEvidenceIntegrity(unclearDeliverable, [reqSource]);
    expect(unclearRes.valid).toBe(false);
    expect(unclearRes.issues).toContain('ineligible_finding_marked_acceptable');

    const conditionalDeliverable: Finding = {
      ...websiteFinding,
      findingId: 'F-cond-deliv',
      condition: 'only if approved',
    };
    const condRes = validateEvidenceIntegrity(conditionalDeliverable, [reqSource]);
    expect(condRes.valid).toBe(false);
    expect(condRes.issues).toContain('ineligible_finding_marked_acceptable');

    const emptyUnclearDeliverable: Finding = {
      ...websiteFinding,
      findingId: 'F-empty-unclear-deliv',
      evidenceStatus: 'Unclear',
      evidence: [],
    };
    const emptyUnclearRes = validateEvidenceIntegrity(emptyUnclearDeliverable, [reqSource]);
    expect(emptyUnclearRes.valid).toBe(false);
    expect(emptyUnclearRes.issues).toContain('ineligible_finding_marked_acceptable');
  });
});

describe('checkConditionalGuard (AT05)', () => {
  it('flags explicit conditions and conditional/hedging wording', () => {
    const { websiteFinding } = createBaseScenario();

    expect(
      checkConditionalGuard({ ...websiteFinding, condition: 'if approved by team' }),
    ).toMatchObject({ isConditional: true, blocksAcceptance: true });

    expect(
      checkConditionalGuard({ ...websiteFinding, value: 'Add payments only if needed' }),
    ).toMatchObject({ isConditional: true, blocksAcceptance: true });

    expect(
      checkConditionalGuard({ ...websiteFinding, value: 'Ship gallery unless delayed' }),
    ).toMatchObject({ isConditional: true, blocksAcceptance: true });

    expect(
      checkConditionalGuard({ ...websiteFinding, value: 'Maybe add payments later' }),
    ).toMatchObject({ isConditional: true, blocksAcceptance: true });

    expect(
      checkConditionalGuard({ ...websiteFinding, value: 'We might need analytics' }),
    ).toMatchObject({ isConditional: true, blocksAcceptance: true });

    expect(
      checkConditionalGuard({ ...websiteFinding, value: 'Deliver feature if approved' }),
    ).toMatchObject({ isConditional: true, blocksAcceptance: true });
  });

  it('flags Unclear status even without conditional keywords and leaves clean Confirmed items unblocked', () => {
    const { websiteFinding } = createBaseScenario();

    expect(checkConditionalGuard(websiteFinding)).toEqual({
      isConditional: false,
      blocksAcceptance: false,
      reason: null,
    });

    expect(
      checkConditionalGuard({ ...websiteFinding, value: 'Lateral navigation bar' }),
    ).toEqual({
      isConditional: false,
      blocksAcceptance: false,
      reason: null,
    });

    const unclear = checkConditionalGuard({ ...websiteFinding, evidenceStatus: 'Unclear' });
    expect(unclear.isConditional).toBe(false);
    expect(unclear.blocksAcceptance).toBe(true);
    expect(unclear.reason).not.toBeNull();
  });
});
