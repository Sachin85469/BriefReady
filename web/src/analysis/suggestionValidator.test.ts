import { describe, expect, it } from 'vitest';
import {
  isAcceptanceEligible,
  type AiRequest,
  type Clause,
  type Finding,
  type Project,
  type Source,
  type SuggestedFinding,
} from '../contracts';
import type { AnalysisAdapter } from '../app/integration/adapters';
import { indexSource } from './sourceIndex';
import {
  MASK_PLACEHOLDER_PATTERN,
  MAX_SUGGESTION_QUOTE_LENGTH,
  validateSuggestion,
  validateSuggestionDetailed,
  type ValidateSuggestionParams,
} from './suggestionValidator';
import type { MaskMap } from './types';

function deepFreeze<T>(value: T): T {
  if (value !== null && typeof value === 'object') {
    Object.freeze(value);
    for (const key of Object.keys(value as Record<string, unknown>)) {
      deepFreeze((value as Record<string, unknown>)[key]);
    }
  }
  return value;
}

function makeB1Context(): {
  project: Project;
  source: Source;
  clause: Clause;
  request: AiRequest;
  suggestion: SuggestedFinding;
  maskedText: string;
} {
  const source: Source = {
    sourceId: 'src-b1',
    kind: 'reply',
    sourceRevision: 2,
    originalText: 'Let buyers review past purchases.',
  };
  const clause: Clause = {
    sourceId: 'src-b1',
    sourceRevision: 2,
    clauseId: 'B1',
    displayLabel: 'B1',
    start: 0,
    end: source.originalText.length,
    text: source.originalText,
  };
  const quote = 'review past purchases';
  const start = source.originalText.indexOf(quote);
  const end = start + quote.length;

  const existingFinding: Finding = {
    findingId: 'f-existing',
    findingRevision: 3,
    field: 'launchScope',
    subject: 'storefront',
    kind: 'deliverable',
    value: 'Launch basic catalog',
    unit: null,
    owner: 'freelancer',
    release: 'launch',
    condition: null,
    evidenceStatus: 'Confirmed',
    evidence: [
      {
        sourceId: 'src-b1',
        sourceRevision: 2,
        clauseId: 'B1',
        start: 0,
        end: 10,
        quote: 'Let buyers',
      },
    ],
    priorSupportedValue: null,
  };

  const project: Project = {
    projectId: 'proj-b1',
    draftRevision: 4,
    activeRequest: null,
    clauses: [clause],
    reply: source,
    findings: [existingFinding],
    openDecisions: [],
    decisions: {},
    questions: [],
    lastCopy: null,
    sentCopy: null,
  };

  const request: AiRequest = {
    requestId: 'req-1',
    projectId: 'proj-b1',
    draftRevision: 4,
    sourceRevisions: { 'src-b1': 2 },
    maskRevision: 1,
    permittedClauseIds: ['B1'],
    targetFindingRevisions: { 'f-existing': 3 },
    permissionState: 'granted',
  };

  const suggestion: SuggestedFinding = {
    suggestionId: 'sug-b1-1',
    requestId: 'req-1',
    projectId: 'proj-b1',
    draftRevision: 4,
    sourceId: 'src-b1',
    sourceRevision: 2,
    maskRevision: 1,
    clauseId: 'B1',
    toolName: 'check_scope',
    field: 'order history',
    quote,
    start,
    end,
    note: 'Possible order-history scope to confirm.',
  };

  return {
    project,
    source,
    clause,
    request,
    suggestion,
    maskedText: source.originalText,
  };
}

function assertMatchesWrapper(params: ValidateSuggestionParams) {
  const detailed = validateSuggestionDetailed(params);
  const boolResult = validateSuggestion(params);
  expect(boolResult).toBe(detailed.valid);
  return detailed;
}

describe('suggestionValidator (S5)', () => {
  it('exports constants and matches AnalysisAdapter.validateSuggestion signature', () => {
    expect(MAX_SUGGESTION_QUOTE_LENGTH).toBe(500);
    expect(MASK_PLACEHOLDER_PATTERN.test('[contact]')).toBe(true);
    expect(MASK_PLACEHOLDER_PATTERN.test('[email]')).toBe(true);
    expect(MASK_PLACEHOLDER_PATTERN.test('[redacted]')).toBe(true);
    expect(MASK_PLACEHOLDER_PATTERN.test('plain text')).toBe(false);

    const adapterFn: AnalysisAdapter['validateSuggestion'] = validateSuggestion;
    expect(typeof adapterFn).toBe('function');
  });

  it('accepts valid B1 rev 2 suggestion as a non-auto-confirmed review candidate', () => {
    const { project, source, request, suggestion, maskedText } = makeB1Context();
    const params: ValidateSuggestionParams = {
      activeProject: deepFreeze(project),
      request: deepFreeze(request),
      suggestion: deepFreeze(suggestion),
      maskedText,
    };

    const result = assertMatchesWrapper(params);
    expect(result.valid).toBe(true);
    expect(result.reason).toBe('ok');
    expect(result.mappedEvidence).toBeDefined();
    expect(result.candidateFinding).toBeDefined();

    const ev = result.mappedEvidence!;
    expect(ev.sourceId).toBe(source.sourceId);
    expect(ev.sourceRevision).toBe(2);
    expect(ev.clauseId).toBe('B1');
    expect(source.originalText.slice(ev.start, ev.end)).toBe(ev.quote);
    expect(ev.quote).toBe('review past purchases');

    const candidate = result.candidateFinding!;
    expect(candidate.findingId).toBe('cand-sug-b1-1');
    expect(candidate.findingRevision).toBe(1);
    expect(candidate.field).toBe('orderScope');
    expect(candidate.kind).toBe('constraint');
    expect(candidate.owner).toBe('unknown');
    expect(candidate.evidenceStatus).toBe('Unclear');
    expect(candidate.priorSupportedValue).toBeNull();
    expect(candidate.evidence).toEqual([ev]);
    expect(isAcceptanceEligible(candidate)).toBe(false);
  });

  it('maps check_ownership suggestions to asset kind, still Unclear and owner unknown', () => {
    const { project, request, suggestion, maskedText } = makeB1Context();
    const result = assertMatchesWrapper({
      activeProject: project,
      request,
      suggestion: {
        ...suggestion,
        toolName: 'check_ownership',
        field: 'imageSupply',
      },
      maskedText,
    });
    expect(result.valid).toBe(true);
    expect(result.candidateFinding?.kind).toBe('asset');
    expect(result.candidateFinding?.owner).toBe('unknown');
    expect(result.candidateFinding?.evidenceStatus).toBe('Unclear');
    expect(isAcceptanceEligible(result.candidateFinding!)).toBe(false);
  });

  it('accepts clause-relative start/end offsets as well as masked and original offsets', () => {
    const originalText = 'First sentence. Let buyers review past purchases.';
    const source: Source = {
      sourceId: 'src-multi',
      kind: 'reply',
      sourceRevision: 2,
      originalText,
    };
    const { clauses } = indexSource(source);
    const second = clauses[1]!;
    const quote = 'review past purchases';
    const relStart = second.text.indexOf(quote);
    const relEnd = relStart + quote.length;

    const project: Project = {
      projectId: 'proj-rel',
      draftRevision: 1,
      activeRequest: null,
      clauses,
      reply: source,
      findings: [],
      openDecisions: [],
      decisions: {},
      questions: [],
      lastCopy: null,
      sentCopy: null,
    };
    const request: AiRequest = {
      requestId: 'req-rel',
      projectId: 'proj-rel',
      draftRevision: 1,
      sourceRevisions: { 'src-multi': 2 },
      maskRevision: 1,
      permittedClauseIds: [second.clauseId],
      targetFindingRevisions: {},
      permissionState: 'granted',
    };
    const suggestion: SuggestedFinding = {
      suggestionId: 'sug-rel',
      requestId: 'req-rel',
      projectId: 'proj-rel',
      draftRevision: 1,
      sourceId: 'src-multi',
      sourceRevision: 2,
      maskRevision: 1,
      clauseId: second.clauseId,
      toolName: 'check_scope',
      field: 'order history',
      quote,
      start: relStart,
      end: relEnd,
      note: 'Order history mentioned.',
    };

    const result = assertMatchesWrapper({
      activeProject: project,
      request,
      suggestion,
      maskedText: second.text,
    });
    expect(result.valid).toBe(true);
    expect(result.mappedEvidence?.start).toBe(second.start + relStart);
    expect(result.mappedEvidence?.end).toBe(second.start + relEnd);
    expect(
      source.originalText.slice(
        result.mappedEvidence!.start,
        result.mappedEvidence!.end,
      ),
    ).toBe(quote);
  });

  it('maps masked quote back to exact original UTF-16 offset after email masking', () => {
    const originalText = 'Ask Ari at ari@example.com for photos.';
    const maskedText = 'Ask [contact] for photos.';
    const source: Source = {
      sourceId: 'src-mask',
      kind: 'request',
      sourceRevision: 1,
      originalText,
    };
    const clause: Clause = {
      sourceId: 'src-mask',
      sourceRevision: 1,
      clauseId: 'cl-mask-1',
      displayLabel: 'R1',
      start: 0,
      end: originalText.length,
      text: originalText,
    };
    const maskMap: MaskMap = {
      sourceId: 'src-mask',
      sourceRevision: 1,
      maskRevision: 2,
      originalText,
      maskedText,
      segments: [
        {
          maskedStart: 4,
          maskedEnd: 13,
          originalStart: 4,
          originalEnd: 26,
          placeholder: '[contact]',
        },
      ],
    };
    const project: Project = {
      projectId: 'proj-mask',
      draftRevision: 1,
      activeRequest: source,
      clauses: [clause],
      reply: null,
      findings: [],
      openDecisions: [],
      decisions: {},
      questions: [],
      lastCopy: null,
      sentCopy: null,
    };
    const request: AiRequest = {
      requestId: 'req-mask',
      projectId: 'proj-mask',
      draftRevision: 1,
      sourceRevisions: { 'src-mask': 1 },
      maskRevision: 2,
      permittedClauseIds: ['cl-mask-1'],
      targetFindingRevisions: {},
      permissionState: 'granted',
    };
    const quote = 'for photos';
    const maskedStart = maskedText.indexOf(quote);
    const maskedEnd = maskedStart + quote.length;
    const expectedOrigStart = originalText.indexOf(quote);
    const expectedOrigEnd = expectedOrigStart + quote.length;

    const suggestion: SuggestedFinding = {
      suggestionId: 'sug-mask-ok',
      requestId: 'req-mask',
      projectId: 'proj-mask',
      draftRevision: 1,
      sourceId: 'src-mask',
      sourceRevision: 1,
      maskRevision: 2,
      clauseId: 'cl-mask-1',
      toolName: 'check_ownership',
      field: 'imageSupply',
      quote,
      start: maskedStart,
      end: maskedEnd,
      note: 'Client may supply photos.',
    };

    const result = assertMatchesWrapper({
      activeProject: deepFreeze(project),
      request: deepFreeze(request),
      suggestion: deepFreeze(suggestion),
      maskedText,
      maskMap: deepFreeze(maskMap),
    });

    expect(result.valid).toBe(true);
    expect(result.mappedEvidence?.start).toBe(expectedOrigStart);
    expect(result.mappedEvidence?.end).toBe(expectedOrigEnd);
    expect(result.mappedEvidence?.start).toBe(27);
    expect(result.mappedEvidence?.end).toBe(37);
    expect(
      originalText.slice(
        result.mappedEvidence!.start,
        result.mappedEvidence!.end,
      ),
    ).toBe('for photos');
  });

  it('rejects permission ungranted or revoked', () => {
    const ctx = makeB1Context();
    for (const permissionState of ['ungranted', 'revoked'] as const) {
      const result = assertMatchesWrapper({
        activeProject: ctx.project,
        request: { ...ctx.request, permissionState },
        suggestion: ctx.suggestion,
        maskedText: ctx.maskedText,
      });
      expect(result.valid).toBe(false);
      expect(result.reason).toBe('permission_not_granted');
    }
  });

  it('rejects project ID mismatch after project reset', () => {
    const ctx = makeB1Context();
    const res1 = assertMatchesWrapper({
      activeProject: { ...ctx.project, projectId: 'proj-reset' },
      request: ctx.request,
      suggestion: ctx.suggestion,
      maskedText: ctx.maskedText,
    });
    expect(res1.valid).toBe(false);
    expect(res1.reason).toBe('project_mismatch');

    const res2 = assertMatchesWrapper({
      activeProject: ctx.project,
      request: ctx.request,
      suggestion: { ...ctx.suggestion, projectId: 'proj-other' },
      maskedText: ctx.maskedText,
    });
    expect(res2.valid).toBe(false);
    expect(res2.reason).toBe('project_mismatch');
  });

  it('rejects request ID mismatch', () => {
    const ctx = makeB1Context();
    const result = assertMatchesWrapper({
      activeProject: ctx.project,
      request: ctx.request,
      suggestion: { ...ctx.suggestion, requestId: 'req-older' },
      maskedText: ctx.maskedText,
    });
    expect(result.valid).toBe(false);
    expect(result.reason).toBe('request_mismatch');
  });

  it('rejects stale draft revision (DEV-10)', () => {
    const ctx = makeB1Context();
    const resProject = assertMatchesWrapper({
      activeProject: { ...ctx.project, draftRevision: 5 },
      request: ctx.request,
      suggestion: ctx.suggestion,
      maskedText: ctx.maskedText,
    });
    expect(resProject.valid).toBe(false);
    expect(resProject.reason).toBe('draft_revision_stale');

    const resSug = assertMatchesWrapper({
      activeProject: ctx.project,
      request: ctx.request,
      suggestion: { ...ctx.suggestion, draftRevision: 3 },
      maskedText: ctx.maskedText,
    });
    expect(resSug.valid).toBe(false);
    expect(resSug.reason).toBe('draft_revision_stale');
  });

  it('rejects stale mask revision and maskedText mutated after consent', () => {
    const ctx = makeB1Context();
    const resRev = assertMatchesWrapper({
      activeProject: ctx.project,
      request: ctx.request,
      suggestion: { ...ctx.suggestion, maskRevision: 99 },
      maskedText: ctx.maskedText,
    });
    expect(resRev.valid).toBe(false);
    expect(resRev.reason).toBe('mask_revision_stale');

    const maskMap: MaskMap = {
      sourceId: ctx.source.sourceId,
      sourceRevision: ctx.source.sourceRevision,
      maskRevision: 1,
      originalText: ctx.source.originalText,
      maskedText: 'Different consented text.',
      segments: [],
    };
    const resMutated = assertMatchesWrapper({
      activeProject: ctx.project,
      request: ctx.request,
      suggestion: ctx.suggestion,
      maskedText: ctx.maskedText,
      maskMap,
    });
    expect(resMutated.valid).toBe(false);
    expect(resMutated.reason).toBe('mask_revision_stale');
  });

  it('rejects disallowed tool names', () => {
    const ctx = makeB1Context();
    for (const badTool of ['approve_task', 'send_email', 'delete_finding']) {
      const result = assertMatchesWrapper({
        activeProject: ctx.project,
        request: ctx.request,
        suggestion: {
          ...ctx.suggestion,
          toolName: badTool as SuggestedFinding['toolName'],
        },
        maskedText: ctx.maskedText,
      });
      expect(result.valid).toBe(false);
      expect(result.reason).toBe('disallowed_tool');
    }
  });

  it('rejects disallowed field names while accepting canonical fields and aliases', () => {
    const ctx = makeB1Context();
    for (const badField of ['pricing_override', 'arbitrary_hack', '   ']) {
      const result = assertMatchesWrapper({
        activeProject: ctx.project,
        request: ctx.request,
        suggestion: { ...ctx.suggestion, field: badField },
        maskedText: ctx.maskedText,
      });
      expect(result.valid).toBe(false);
      expect(result.reason).toBe('disallowed_field');
    }

    const okAlias = assertMatchesWrapper({
      activeProject: ctx.project,
      request: ctx.request,
      suggestion: { ...ctx.suggestion, field: 'Order History' },
      maskedText: ctx.maskedText,
    });
    expect(okAlias.valid).toBe(true);
    expect(okAlias.candidateFinding?.field).toBe('orderScope');
  });

  it('rejects stale or missing source revisions', () => {
    const ctx = makeB1Context();
    const resMissing = assertMatchesWrapper({
      activeProject: ctx.project,
      request: { ...ctx.request, sourceRevisions: {} },
      suggestion: ctx.suggestion,
      maskedText: ctx.maskedText,
    });
    expect(resMissing.valid).toBe(false);
    expect(resMissing.reason).toBe('source_revision_stale');

    const resMismatch = assertMatchesWrapper({
      activeProject: {
        ...ctx.project,
        reply: { ...ctx.source, sourceRevision: 3 },
      },
      request: ctx.request,
      suggestion: ctx.suggestion,
      maskedText: ctx.maskedText,
    });
    expect(resMismatch.valid).toBe(false);
    expect(resMismatch.reason).toBe('source_revision_stale');
  });

  it('rejects stale target finding revisions when edited finding bumped rev (DEV-10)', () => {
    const ctx = makeB1Context();
    const updatedFinding: Finding = {
      ...ctx.project.findings[0]!,
      findingRevision: 4,
    };
    const result = assertMatchesWrapper({
      activeProject: { ...ctx.project, findings: [updatedFinding] },
      request: ctx.request,
      suggestion: ctx.suggestion,
      maskedText: ctx.maskedText,
    });
    expect(result.valid).toBe(false);
    expect(result.reason).toBe('target_finding_revision_stale');
  });

  it('rejects made-up clauseId not in permittedClauseIds', () => {
    const ctx = makeB1Context();
    const result = assertMatchesWrapper({
      activeProject: ctx.project,
      request: ctx.request,
      suggestion: { ...ctx.suggestion, clauseId: 'FAKE-99' },
      maskedText: ctx.maskedText,
    });
    expect(result.valid).toBe(false);
    expect(result.reason).toBe('clause_not_permitted');
  });

  it('rejects permitted clauseId missing from activeProject.clauses', () => {
    const ctx = makeB1Context();
    const result = assertMatchesWrapper({
      activeProject: { ...ctx.project, clauses: [] },
      request: ctx.request,
      suggestion: ctx.suggestion,
      maskedText: ctx.maskedText,
    });
    expect(result.valid).toBe(false);
    expect(result.reason).toBe('clause_not_found');
  });

  it('rejects empty quote and quotes longer than MAX_SUGGESTION_QUOTE_LENGTH', () => {
    const ctx = makeB1Context();
    const resEmpty = assertMatchesWrapper({
      activeProject: ctx.project,
      request: ctx.request,
      suggestion: { ...ctx.suggestion, quote: '   ' },
      maskedText: ctx.maskedText,
    });
    expect(resEmpty.valid).toBe(false);
    expect(resEmpty.reason).toBe('empty_quote');

    const resTooLong = assertMatchesWrapper({
      activeProject: ctx.project,
      request: ctx.request,
      suggestion: {
        ...ctx.suggestion,
        quote: 'a'.repeat(MAX_SUGGESTION_QUOTE_LENGTH + 1),
      },
      maskedText: ctx.maskedText,
    });
    expect(resTooLong.valid).toBe(false);
    expect(resTooLong.reason).toBe('quote_too_long');
  });

  it('rejects invented quote not present in maskedText', () => {
    const ctx = makeB1Context();
    const result = assertMatchesWrapper({
      activeProject: ctx.project,
      request: ctx.request,
      suggestion: {
        ...ctx.suggestion,
        quote: 'build a mobile app',
      },
      maskedText: ctx.maskedText,
    });
    expect(result.valid).toBe(false);
    expect(result.reason).toBe('quote_not_found_in_masked');
  });

  it('rejects duplicate ambiguous quote occurring twice in maskedText', () => {
    const text = 'Launch has two banners. Later we may try two banners on mobile.';
    const source: Source = {
      sourceId: 'src-dup',
      kind: 'reply',
      sourceRevision: 1,
      originalText: text,
    };
    const clause: Clause = {
      sourceId: 'src-dup',
      sourceRevision: 1,
      clauseId: 'cl-dup',
      displayLabel: 'A1',
      start: 0,
      end: text.length,
      text,
    };
    const project: Project = {
      projectId: 'proj-dup',
      draftRevision: 1,
      activeRequest: null,
      clauses: [clause],
      reply: source,
      findings: [],
      openDecisions: [],
      decisions: {},
      questions: [],
      lastCopy: null,
      sentCopy: null,
    };
    const request: AiRequest = {
      requestId: 'req-dup',
      projectId: 'proj-dup',
      draftRevision: 1,
      sourceRevisions: { 'src-dup': 1 },
      maskRevision: 1,
      permittedClauseIds: ['cl-dup'],
      targetFindingRevisions: {},
      permissionState: 'granted',
    };
    const suggestion: SuggestedFinding = {
      suggestionId: 'sug-dup',
      requestId: 'req-dup',
      projectId: 'proj-dup',
      draftRevision: 1,
      sourceId: 'src-dup',
      sourceRevision: 1,
      maskRevision: 1,
      clauseId: 'cl-dup',
      toolName: 'check_scope',
      field: 'imageCount',
      quote: 'two banners',
      start: text.indexOf('two banners'),
      end: text.indexOf('two banners') + 'two banners'.length,
      note: 'Two banners mentioned.',
    };

    const result = assertMatchesWrapper({
      activeProject: project,
      request,
      suggestion,
      maskedText: text,
    });
    expect(result.valid).toBe(false);
    expect(result.reason).toBe('quote_ambiguous_in_masked');
  });

  it('rejects quote containing [contact] mask placeholder or overlapping a MaskSegment', () => {
    const originalText = 'Ask Ari at ari@example.com for photos.';
    const maskedText = 'Ask [contact] for photos.';
    const source: Source = {
      sourceId: 'src-m',
      kind: 'request',
      sourceRevision: 1,
      originalText,
    };
    const clause: Clause = {
      sourceId: 'src-m',
      sourceRevision: 1,
      clauseId: 'cl-m',
      displayLabel: 'R1',
      start: 0,
      end: originalText.length,
      text: originalText,
    };
    const maskMap: MaskMap = {
      sourceId: 'src-m',
      sourceRevision: 1,
      maskRevision: 1,
      originalText,
      maskedText,
      segments: [
        {
          maskedStart: 4,
          maskedEnd: 13,
          originalStart: 4,
          originalEnd: 26,
          placeholder: '[contact]',
        },
      ],
    };
    const project: Project = {
      projectId: 'proj-m',
      draftRevision: 1,
      activeRequest: source,
      clauses: [clause],
      reply: null,
      findings: [],
      openDecisions: [],
      decisions: {},
      questions: [],
      lastCopy: null,
      sentCopy: null,
    };
    const request: AiRequest = {
      requestId: 'req-m',
      projectId: 'proj-m',
      draftRevision: 1,
      sourceRevisions: { 'src-m': 1 },
      maskRevision: 1,
      permittedClauseIds: ['cl-m'],
      targetFindingRevisions: {},
      permissionState: 'granted',
    };

    // Direct placeholder in quote
    const resToken = assertMatchesWrapper({
      activeProject: project,
      request,
      suggestion: {
        suggestionId: 'sug-tok',
        requestId: 'req-m',
        projectId: 'proj-m',
        draftRevision: 1,
        sourceId: 'src-m',
        sourceRevision: 1,
        maskRevision: 1,
        clauseId: 'cl-m',
        toolName: 'check_ownership',
        field: 'imageSupply',
        quote: 'Ask [contact] for photos',
        start: 0,
        end: 24,
        note: 'Ask contact for photos.',
      },
      maskedText,
      maskMap,
    });
    expect(resToken.valid).toBe(false);
    expect(resToken.reason).toBe('quote_overlaps_mask');

    // Quote overlaps a MaskSegment without containing full placeholder string
    const resSeg = assertMatchesWrapper({
      activeProject: project,
      request,
      suggestion: {
        suggestionId: 'sug-seg',
        requestId: 'req-m',
        projectId: 'proj-m',
        draftRevision: 1,
        sourceId: 'src-m',
        sourceRevision: 1,
        maskRevision: 1,
        clauseId: 'cl-m',
        toolName: 'check_ownership',
        field: 'imageSupply',
        quote: 'contact]',
        start: 5,
        end: 13,
        note: 'Partial mask overlap.',
      },
      maskedText,
      maskMap,
    });
    expect(resSeg.valid).toBe(false);
    expect(resSeg.reason).toBe('quote_overlaps_mask');

    // Bracketed placeholder detected even without maskMap when absent from originalText
    const resHeuristic = assertMatchesWrapper({
      activeProject: project,
      request,
      suggestion: {
        suggestionId: 'sug-h',
        requestId: 'req-m',
        projectId: 'proj-m',
        draftRevision: 1,
        sourceId: 'src-m',
        sourceRevision: 1,
        maskRevision: 1,
        clauseId: 'cl-m',
        toolName: 'check_ownership',
        field: 'imageSupply',
        quote: '[contact]',
        start: 4,
        end: 13,
        note: 'Placeholder only.',
      },
      maskedText,
    });
    expect(resHeuristic.valid).toBe(false);
    expect(resHeuristic.reason).toBe('quote_overlaps_mask');
  });

  it('rejects bogus [start, end) range mismatch', () => {
    const ctx = makeB1Context();
    const resWrong = assertMatchesWrapper({
      activeProject: ctx.project,
      request: ctx.request,
      suggestion: { ...ctx.suggestion, start: 0, end: 10 },
      maskedText: ctx.maskedText,
    });
    expect(resWrong.valid).toBe(false);
    expect(resWrong.reason).toBe('quote_range_mismatch');

    const resNeg = assertMatchesWrapper({
      activeProject: ctx.project,
      request: ctx.request,
      suggestion: { ...ctx.suggestion, start: -1, end: 5 },
      maskedText: ctx.maskedText,
    });
    expect(resNeg.valid).toBe(false);
    expect(resNeg.reason).toBe('quote_range_mismatch');
  });

  it('rejects cross-clause quotes spanning outside permitted clause bounds', () => {
    const text = 'Alpha scope item. Beta launch note.';
    const source: Source = {
      sourceId: 'src-cross',
      kind: 'reply',
      sourceRevision: 1,
      originalText: text,
    };
    const { clauses } = indexSource(source);
    const first = clauses[0]!;
    const project: Project = {
      projectId: 'proj-cross',
      draftRevision: 1,
      activeRequest: null,
      clauses,
      reply: source,
      findings: [],
      openDecisions: [],
      decisions: {},
      questions: [],
      lastCopy: null,
      sentCopy: null,
    };
    const request: AiRequest = {
      requestId: 'req-cross',
      projectId: 'proj-cross',
      draftRevision: 1,
      sourceRevisions: { 'src-cross': 1 },
      maskRevision: 1,
      permittedClauseIds: [first.clauseId],
      targetFindingRevisions: {},
      permissionState: 'granted',
    };
    const crossQuote = 'scope item. Beta launch';
    const start = text.indexOf(crossQuote);
    const end = start + crossQuote.length;

    const result = assertMatchesWrapper({
      activeProject: project,
      request,
      suggestion: {
        suggestionId: 'sug-cross',
        requestId: 'req-cross',
        projectId: 'proj-cross',
        draftRevision: 1,
        sourceId: 'src-cross',
        sourceRevision: 1,
        maskRevision: 1,
        clauseId: first.clauseId,
        toolName: 'check_scope',
        field: 'launchScope',
        quote: crossQuote,
        start,
        end,
        note: 'Spans two clauses.',
      },
      maskedText: text,
    });
    expect(result.valid).toBe(false);
    expect(result.reason).toBe('quote_range_mismatch');
  });

  it('rejects duplicate findings with same canonical field and exact evidence span', () => {
    const ctx = makeB1Context();
    const existingOrderFinding: Finding = {
      findingId: 'f-dup-order',
      findingRevision: 1,
      field: 'orderScope',
      subject: 'order history',
      kind: 'constraint',
      value: 'Existing order history finding',
      unit: null,
      owner: 'unknown',
      release: 'unknown',
      condition: null,
      evidenceStatus: 'Unclear',
      evidence: [
        {
          sourceId: ctx.source.sourceId,
          sourceRevision: ctx.source.sourceRevision,
          clauseId: ctx.clause.clauseId,
          start: ctx.suggestion.start,
          end: ctx.suggestion.end,
          quote: ctx.suggestion.quote,
        },
      ],
      priorSupportedValue: null,
    };

    const result = assertMatchesWrapper({
      activeProject: {
        ...ctx.project,
        findings: [...ctx.project.findings, existingOrderFinding],
      },
      request: ctx.request,
      suggestion: ctx.suggestion,
      maskedText: ctx.maskedText,
    });
    expect(result.valid).toBe(false);
    expect(result.reason).toBe('duplicate_finding');
  });

  it('rejects non-conflict suggestion claiming to add an excluded/negated feature, allows check_conflict', () => {
    const text = 'No login in the launch version.';
    const source: Source = {
      sourceId: 'src-neg',
      kind: 'request',
      sourceRevision: 1,
      originalText: text,
    };
    const clause: Clause = {
      sourceId: 'src-neg',
      sourceRevision: 1,
      clauseId: 'cl-neg',
      displayLabel: 'R1',
      start: 0,
      end: text.length,
      text,
    };
    const project: Project = {
      projectId: 'proj-neg',
      draftRevision: 1,
      activeRequest: source,
      clauses: [clause],
      reply: null,
      findings: [],
      openDecisions: [],
      decisions: {},
      questions: [],
      lastCopy: null,
      sentCopy: null,
    };
    const request: AiRequest = {
      requestId: 'req-neg',
      projectId: 'proj-neg',
      draftRevision: 1,
      sourceRevisions: { 'src-neg': 1 },
      maskRevision: 1,
      permittedClauseIds: ['cl-neg'],
      targetFindingRevisions: {},
      permissionState: 'granted',
    };
    const baseSuggestion: SuggestedFinding = {
      suggestionId: 'sug-neg',
      requestId: 'req-neg',
      projectId: 'proj-neg',
      draftRevision: 1,
      sourceId: 'src-neg',
      sourceRevision: 1,
      maskRevision: 1,
      clauseId: 'cl-neg',
      toolName: 'check_scope',
      field: 'access',
      quote: 'No login in the launch version',
      start: 0,
      end: 30,
      note: 'Add login feature to launch scope.',
    };

    const resRejected = assertMatchesWrapper({
      activeProject: project,
      request,
      suggestion: baseSuggestion,
      maskedText: text,
    });
    expect(resRejected.valid).toBe(false);
    expect(resRejected.reason).toBe('local_guard_rejected');

    const resDespite = assertMatchesWrapper({
      activeProject: project,
      request,
      suggestion: {
        ...baseSuggestion,
        note: 'Include login despite exclusion.',
      },
      maskedText: text,
    });
    expect(resDespite.valid).toBe(false);
    expect(resDespite.reason).toBe('local_guard_rejected');

    const resConflict = assertMatchesWrapper({
      activeProject: project,
      request,
      suggestion: {
        ...baseSuggestion,
        toolName: 'check_conflict',
        note: 'Possible conflict with later sign-in request.',
      },
      maskedText: text,
    });
    expect(resConflict.valid).toBe(true);

    const resAware = assertMatchesWrapper({
      activeProject: project,
      request,
      suggestion: {
        ...baseSuggestion,
        note: 'Confirm whether login exclusion applies to all buyers.',
      },
      maskedText: text,
    });
    expect(resAware.valid).toBe(true);

    // Mixed affirmative + unrelated "clarify" bypass must be rejected
    const resClarifyBypass = assertMatchesWrapper({
      activeProject: project,
      request,
      suggestion: {
        ...baseSuggestion,
        note: 'Include login in launch scope; clarify icon colour.',
      },
      maskedText: text,
    });
    expect(resClarifyBypass.valid).toBe(false);
    expect(resClarifyBypass.reason).toBe('local_guard_rejected');

    // Legitimate note quoting the exclusion itself should still pass
    const resQuoteExclusion = assertMatchesWrapper({
      activeProject: project,
      request,
      suggestion: {
        ...baseSuggestion,
        note: 'Client said do not include login in launch scope.',
      },
      maskedText: text,
    });
    expect(resQuoteExclusion.valid).toBe(true);
  });

  it('rejects curly-apostrophe, skip, and omit negations with affirmative inflections', () => {
    const cases: Array<{ text: string; note: string }> = [
      {
        text: 'Don\u2019t include login at launch.',
        note: 'Includes login at launch.',
      },
      {
        text: 'Please skip login for launch.',
        note: 'Delivers login in launch scope.',
      },
      {
        text: 'Omit login from launch.',
        note: 'Requires login in launch.',
      },
    ];

    for (const [idx, c] of cases.entries()) {
      const source: Source = {
        sourceId: `src-neg-ext-${idx}`,
        kind: 'request',
        sourceRevision: 1,
        originalText: c.text,
      };
      const clause: Clause = {
        sourceId: source.sourceId,
        sourceRevision: 1,
        clauseId: `cl-neg-ext-${idx}`,
        displayLabel: 'R1',
        start: 0,
        end: c.text.length,
        text: c.text,
      };
      const project: Project = {
        projectId: `proj-neg-ext-${idx}`,
        draftRevision: 1,
        activeRequest: source,
        clauses: [clause],
        reply: null,
        findings: [],
        openDecisions: [],
        decisions: {},
        questions: [],
        lastCopy: null,
        sentCopy: null,
      };
      const request: AiRequest = {
        requestId: `req-neg-ext-${idx}`,
        projectId: project.projectId,
        draftRevision: 1,
        sourceRevisions: { [source.sourceId]: 1 },
        maskRevision: 1,
        permittedClauseIds: [clause.clauseId],
        targetFindingRevisions: {},
        permissionState: 'granted',
      };
      const result = assertMatchesWrapper({
        activeProject: project,
        request,
        suggestion: {
          suggestionId: `sug-neg-ext-${idx}`,
          requestId: request.requestId,
          projectId: project.projectId,
          draftRevision: 1,
          sourceId: source.sourceId,
          sourceRevision: 1,
          maskRevision: 1,
          clauseId: clause.clauseId,
          toolName: 'check_scope',
          field: 'access',
          quote: c.text.slice(0, -1),
          start: 0,
          end: c.text.length - 1,
          note: c.note,
        },
        maskedText: c.text,
      });
      expect(result.valid).toBe(false);
      expect(result.reason).toBe('local_guard_rejected');
    }
  });

  it('rejects overlapping duplicate quotes (e.g. "aa" in "aaa")', () => {
    const text = 'Use code aaa for layout.';
    const source: Source = {
      sourceId: 'src-ovl',
      kind: 'reply',
      sourceRevision: 1,
      originalText: text,
    };
    const clause: Clause = {
      sourceId: 'src-ovl',
      sourceRevision: 1,
      clauseId: 'cl-ovl',
      displayLabel: 'A1',
      start: 0,
      end: text.length,
      text,
    };
    const project: Project = {
      projectId: 'proj-ovl',
      draftRevision: 1,
      activeRequest: null,
      clauses: [clause],
      reply: source,
      findings: [],
      openDecisions: [],
      decisions: {},
      questions: [],
      lastCopy: null,
      sentCopy: null,
    };
    const request: AiRequest = {
      requestId: 'req-ovl',
      projectId: 'proj-ovl',
      draftRevision: 1,
      sourceRevisions: { 'src-ovl': 1 },
      maskRevision: 1,
      permittedClauseIds: ['cl-ovl'],
      targetFindingRevisions: {},
      permissionState: 'granted',
    };
    const start = text.indexOf('aa');
    const result = assertMatchesWrapper({
      activeProject: project,
      request,
      suggestion: {
        suggestionId: 'sug-ovl',
        requestId: 'req-ovl',
        projectId: 'proj-ovl',
        draftRevision: 1,
        sourceId: 'src-ovl',
        sourceRevision: 1,
        maskRevision: 1,
        clauseId: 'cl-ovl',
        toolName: 'check_scope',
        field: 'style',
        quote: 'aa',
        start,
        end: start + 2,
        note: 'Ambiguous overlapping token.',
      },
      maskedText: text,
    });
    expect(result.valid).toBe(false);
    expect(result.reason).toBe('quote_ambiguous_in_masked');
  });

  it('rejects corrupted maskMap whose unmasked gap differs from originalText', () => {
    const originalText = 'Ask Ari at ari@example.com for photos.';
    // Corrupted gap replaces "Ask " with "See " (same length, so naive delta would still hit "for photos")
    const maskedText = 'See [contact] for photos.';
    const source: Source = {
      sourceId: 'src-gap',
      kind: 'request',
      sourceRevision: 1,
      originalText,
    };
    const clause: Clause = {
      sourceId: 'src-gap',
      sourceRevision: 1,
      clauseId: 'cl-gap',
      displayLabel: 'R1',
      start: 0,
      end: originalText.length,
      text: originalText,
    };
    const maskMap: MaskMap = {
      sourceId: 'src-gap',
      sourceRevision: 1,
      maskRevision: 1,
      originalText,
      maskedText,
      segments: [
        {
          maskedStart: 4,
          maskedEnd: 13,
          originalStart: 4,
          originalEnd: 26,
          placeholder: '[contact]',
        },
      ],
    };
    const project: Project = {
      projectId: 'proj-gap',
      draftRevision: 1,
      activeRequest: source,
      clauses: [clause],
      reply: null,
      findings: [],
      openDecisions: [],
      decisions: {},
      questions: [],
      lastCopy: null,
      sentCopy: null,
    };
    const request: AiRequest = {
      requestId: 'req-gap',
      projectId: 'proj-gap',
      draftRevision: 1,
      sourceRevisions: { 'src-gap': 1 },
      maskRevision: 1,
      permittedClauseIds: ['cl-gap'],
      targetFindingRevisions: {},
      permissionState: 'granted',
    };
    const quote = 'for photos';
    const maskedStart = maskedText.indexOf(quote);
    const result = assertMatchesWrapper({
      activeProject: project,
      request,
      suggestion: {
        suggestionId: 'sug-gap',
        requestId: 'req-gap',
        projectId: 'proj-gap',
        draftRevision: 1,
        sourceId: 'src-gap',
        sourceRevision: 1,
        maskRevision: 1,
        clauseId: 'cl-gap',
        toolName: 'check_ownership',
        field: 'imageSupply',
        quote,
        start: maskedStart,
        end: maskedStart + quote.length,
        note: 'Client may supply photos.',
      },
      maskedText,
      maskMap,
    });
    expect(result.valid).toBe(false);
    expect(result.reason).toBe('original_mapping_failed');
  });

  it('does not falsely reject legitimate bracketed text present identically in originalText', () => {
    const text = 'Show [promo] banner at launch.';
    const source: Source = {
      sourceId: 'src-lit',
      kind: 'request',
      sourceRevision: 1,
      originalText: text,
    };
    const clause: Clause = {
      sourceId: 'src-lit',
      sourceRevision: 1,
      clauseId: 'cl-lit',
      displayLabel: 'R1',
      start: 0,
      end: text.length,
      text,
    };
    const project: Project = {
      projectId: 'proj-lit',
      draftRevision: 1,
      activeRequest: source,
      clauses: [clause],
      reply: null,
      findings: [],
      openDecisions: [],
      decisions: {},
      questions: [],
      lastCopy: null,
      sentCopy: null,
    };
    const request: AiRequest = {
      requestId: 'req-lit',
      projectId: 'proj-lit',
      draftRevision: 1,
      sourceRevisions: { 'src-lit': 1 },
      maskRevision: 1,
      permittedClauseIds: ['cl-lit'],
      targetFindingRevisions: {},
      permissionState: 'granted',
    };
    const quote = '[promo] banner';
    const start = text.indexOf(quote);
    const result = assertMatchesWrapper({
      activeProject: project,
      request,
      suggestion: {
        suggestionId: 'sug-lit',
        requestId: 'req-lit',
        projectId: 'proj-lit',
        draftRevision: 1,
        sourceId: 'src-lit',
        sourceRevision: 1,
        maskRevision: 1,
        clauseId: 'cl-lit',
        toolName: 'check_scope',
        field: 'launchScope',
        quote,
        start,
        end: start + quote.length,
        note: 'Confirm promo banner details.',
      },
      maskedText: text,
    });
    expect(result.valid).toBe(true);
  });
});
