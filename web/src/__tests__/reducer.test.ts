import { describe, expect, it } from 'vitest';
import { MAX_REQUEST_LENGTH, SAMPLE_REQUEST_TEXT } from '../contracts';
import {
  appReducer,
  createInitialState,
  validateRequestText,
} from '../app/state/reducer';

describe('appReducer', () => {
  it('rejects blank and whitespace-only input without creating a source (AT02)', () => {
    const initial = createInitialState();
    const blankResult = appReducer(initial, { type: 'REVIEW_INPUT' });
    expect(blankResult.validationError?.code).toBe('BLANK_INPUT');
    expect(blankResult.project.activeRequest).toBeNull();
    expect(blankResult.activeView).toBe('workspace');

    const withSpaces = appReducer(initial, {
      type: 'SET_DRAFT_TEXT',
      text: '   \n\t  ',
    });
    const spaceResult = appReducer(withSpaces, { type: 'REVIEW_INPUT' });
    expect(spaceResult.validationError?.code).toBe('BLANK_INPUT');
    expect(spaceResult.project.activeRequest).toBeNull();
  });

  it('rejects oversized input without truncating the draft text (AT02)', () => {
    const longText = 'A'.repeat(MAX_REQUEST_LENGTH + 25);
    const error = validateRequestText(longText);
    expect(error?.code).toBe('TOO_LONG');

    let state = createInitialState();
    state = appReducer(state, { type: 'SET_DRAFT_TEXT', text: longText });
    state = appReducer(state, { type: 'REVIEW_INPUT' });

    expect(state.validationError?.code).toBe('TOO_LONG');
    expect(state.draftText.length).toBe(MAX_REQUEST_LENGTH + 25);
    expect(state.project.activeRequest).toBeNull();
  });

  it('loads the fictional sample directly when the draft is blank', () => {
    let state = createInitialState();
    state = appReducer(state, { type: 'REQUEST_LOAD_EXAMPLE' });

    expect(state.pendingConfirm).toBeNull();
    expect(state.activeView).toBe('workspace');
    expect(state.analysisMode).toBe('sample_fixture');
    expect(state.draftText).toBe(SAMPLE_REQUEST_TEXT);
    expect(state.project.findings.map((f) => f.findingId)).toEqual([
      'F01',
      'F03',
      'F04',
    ]);
  });

  it('requires confirmation before replacing non-empty work or resetting', () => {
    let state = createInitialState();
    state = appReducer(state, {
      type: 'SET_DRAFT_TEXT',
      text: 'Build five pages for our bakery.',
    });

    state = appReducer(state, { type: 'REQUEST_LOAD_EXAMPLE' });
    expect(state.pendingConfirm).toEqual({ kind: 'load_example' });
    expect(state.draftText).toBe('Build five pages for our bakery.');

    state = appReducer(state, { type: 'CANCEL_PENDING_ACTION' });
    expect(state.pendingConfirm).toBeNull();
    expect(state.draftText).toBe('Build five pages for our bakery.');

    state = appReducer(state, { type: 'REQUEST_RESET' });
    expect(state.pendingConfirm).toEqual({ kind: 'reset' });

    state = appReducer(state, { type: 'CONFIRM_PENDING_ACTION' });
    expect(state.pendingConfirm).toBeNull();
    expect(state.draftText).toBe('');
    expect(state.analysisMode).toBe('empty');
    expect(state.project.activeRequest).toBeNull();
  });

  it('allows accepting F01 while blocking acceptance on F03 exclusion and F04 missing', () => {
    let state = appReducer(createInitialState(), {
      type: 'REQUEST_LOAD_EXAMPLE',
    });
    const revBefore = state.project.draftRevision;

    state = appReducer(state, {
      type: 'SET_FINDING_ACCEPTANCE',
      findingId: 'F01',
      acceptState: 'Accepted',
    });
    expect(state.project.decisions.F01?.acceptState).toBe('Accepted');
    expect(state.project.decisions.F01?.agreementState).toBe('Unverified');
    expect(state.project.draftRevision).toBe(revBefore + 1);

    const revAfterF01 = state.project.draftRevision;
    state = appReducer(state, {
      type: 'SET_FINDING_ACCEPTANCE',
      findingId: 'F03',
      acceptState: 'Accepted',
    });
    state = appReducer(state, {
      type: 'SET_FINDING_ACCEPTANCE',
      findingId: 'F04',
      acceptState: 'Accepted',
    });

    expect(state.project.decisions.F03?.acceptState).toBe('Pending');
    expect(state.project.decisions.F04?.acceptState).toBe('Pending');
    expect(state.project.draftRevision).toBe(revAfterF01);
  });

  it('never reuses fictional sample findings for custom live input', () => {
    let state = appReducer(createInitialState(), {
      type: 'REQUEST_LOAD_EXAMPLE',
    });
    state = appReducer(state, {
      type: 'SET_DRAFT_TEXT',
      text: 'Build seven pages for a clinic. No payments at launch.',
    });
    state = appReducer(state, { type: 'REVIEW_INPUT' });

    expect(state.analysisMode).toBe('unanalysed_live_input');
    expect(state.project.findings).toHaveLength(0);
    expect(state.project.clauses).toHaveLength(0);
    expect(state.project.activeRequest?.originalText).toBe(
      'Build seven pages for a clinic. No payments at launch.'
    );
    expect(state.project.activeRequest?.sourceRevision).toBe(2);
  });
});
