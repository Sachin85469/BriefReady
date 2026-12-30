import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  DEV12_REPEATED_PHRASE_TEXT,
  F05_BANNER_FINDING,
  SAMPLE_SUPPLIED_QUESTIONS,
  WALKTHROUGH_REPLY_CHANGES,
  WALKTHROUGH_REPLY_CLAUSES,
  WALKTHROUGH_REPLY_TEXT,
  buildSuppliedPreviewBundle,
} from '../app/data/devFixtures';
import {
  UNAVAILABLE_TEAM_ADAPTERS,
  type TeamAdapters,
} from '../app/integration/adapters';
import { DEFAULT_TEAM_ADAPTERS } from '../app/integration/liveAdapters';
import { appReducer, createInitialState } from '../app/state/reducer';
import { App } from '../app/App';
import { outputsAdapter } from '../outputs/adapter';

describe('UI2–UI6 state, safety, clipboard, reply, privacy and adapter checks', () => {
  beforeEach(() => {
    window.localStorage.clear();
    document.documentElement.lang = 'en';
  });

  afterEach(() => {
    vi.restoreAllMocks();
    cleanup();
  });

  it('AT03 / DEV-12: highlights exact repeated phrase occurrence by UTF-16 offset', () => {
    const firstIdx = DEV12_REPEATED_PHRASE_TEXT.indexOf('two banners');
    const secondIdx = DEV12_REPEATED_PHRASE_TEXT.indexOf(
      'two banners',
      firstIdx + 1
    );
    expect(secondIdx).toBeGreaterThan(firstIdx);
    expect(
      DEV12_REPEATED_PHRASE_TEXT.slice(secondIdx, secondIdx + 11)
    ).toBe('two banners');
    expect(
      DEV12_REPEATED_PHRASE_TEXT.slice(firstIdx, firstIdx + 11)
    ).toBe('two banners');

    let state = createInitialState();
    state = appReducer(state, {
      type: 'SET_DRAFT_TEXT',
      text: DEV12_REPEATED_PHRASE_TEXT,
    });
    state = appReducer(state, { type: 'REVIEW_INPUT' });
    const src = state.project.activeRequest!;

    state = appReducer(state, {
      type: 'ADD_FINDING',
      payload: {
        subject: 'Mobile banners',
        field: 'images',
        kind: 'deliverable',
        value: '2 mobile banners later',
        owner: 'freelancer',
        release: 'later',
        evidenceStatus: 'Unclear',
        evidence: {
          sourceId: src.sourceId,
          sourceRevision: src.sourceRevision,
          clauseId: 'cl-2',
          start: secondIdx,
          end: secondIdx + 11,
          quote: 'two banners',
        },
      },
    });

    const added = state.project.findings[0]!;
    expect(added.evidence[0]?.start).toBe(secondIdx);
    expect(added.evidence[0]?.end).toBe(secondIdx + 11);

    // Rejects mismatched quote relink
    const revBefore = state.project.draftRevision;
    state = appReducer(state, {
      type: 'RELINK_EVIDENCE',
      findingId: added.findingId,
      evidence: {
        sourceId: src.sourceId,
        sourceRevision: src.sourceRevision,
        clauseId: 'cl-bad',
        start: 0,
        end: 11,
        quote: 'two banners', // Does not match "Launch has "
      },
    });
    expect(state.project.draftRevision).toBe(revBefore);
  });

  it('ADD_FINDING: downgrades unsourced Confirmed to Unclear and keeps Missing evidence empty', () => {
    let state = createInitialState();
    state = appReducer(state, {
      type: 'SET_DRAFT_TEXT',
      text: 'Build a landing page with launch date TBD.',
    });
    state = appReducer(state, { type: 'REVIEW_INPUT' });
    const src = state.project.activeRequest!;

    state = appReducer(state, {
      type: 'ADD_FINDING',
      payload: {
        subject: 'Unsourced scope item',
        field: 'launchScope',
        kind: 'deliverable',
        value: 'Extra landing page',
        owner: 'freelancer',
        release: 'launch',
        evidenceStatus: 'Confirmed',
        evidence: null,
      },
    });
    const unsourced = state.project.findings[0]!;
    expect(unsourced.evidenceStatus).toBe('Unclear');
    expect(unsourced.evidence).toEqual([]);

    state = appReducer(state, {
      type: 'ADD_FINDING',
      payload: {
        subject: 'Launch date',
        field: 'launchDate',
        kind: 'date',
        value: 'Not stated',
        owner: 'unknown',
        release: 'launch',
        evidenceStatus: 'Missing',
        evidence: {
          sourceId: src.sourceId,
          sourceRevision: src.sourceRevision,
          clauseId: 'cl-1',
          start: 0,
          end: 20,
          quote: 'Build a landing page',
        },
      },
    });
    const missing = state.project.findings[1]!;
    expect(missing.evidenceStatus).toBe('Missing');
    expect(missing.evidence).toEqual([]);
  });

  it('AT07 / AT08 / AT19: material edit reopens only the changed finding and keeps unrelated decisions', () => {
    let state = appReducer(createInitialState(), {
      type: 'REQUEST_LOAD_EXAMPLE',
    });

    // Add F05 banner images and accept both F01 and F05
    state = appReducer(state, {
      type: 'SUBMIT_REPLY',
      clauses: WALKTHROUGH_REPLY_CLAUSES,
      changes: WALKTHROUGH_REPLY_CHANGES,
      newFindings: [F05_BANNER_FINDING],
    });
    state = appReducer(state, {
      type: 'SET_FINDING_ACCEPTANCE',
      findingId: 'F01',
      acceptState: 'Accepted',
    });
    state = appReducer(state, {
      type: 'SET_FINDING_ACCEPTANCE',
      findingId: 'F05',
      acceptState: 'Accepted',
    });
    expect(state.project.decisions.F01?.acceptState).toBe('Accepted');
    expect(state.project.decisions.F05?.acceptState).toBe('Accepted');

    // Material edit on F05 (2 -> 10 banners) reopens F05 and preserves F01
    state = appReducer(state, {
      type: 'EDIT_FINDING',
      payload: {
        findingId: 'F05',
        subject: 'Banner images',
        value: '10 banner images',
        unit: 'images',
        owner: 'freelancer',
        release: 'unknown',
        condition: null,
        evidenceStatus: 'Unclear',
        isMaterialChange: true,
      },
    });

    const f05 = state.project.findings.find((f) => f.findingId === 'F05')!;
    expect(f05.findingRevision).toBe(2);
    expect(f05.priorSupportedValue).toBe('2 banner images requested');
    expect(state.project.decisions.F05?.acceptState).toBe('Pending');
    expect(state.project.decisions.F05?.agreementState).toBe('Unverified');
    // Unrelated Website build remains accepted
    expect(state.project.decisions.F01?.acceptState).toBe('Accepted');
  });

  it('AT07: supports deferring a deliverable and preserves missing-has-no-quote', () => {
    let state = appReducer(createInitialState(), {
      type: 'REQUEST_LOAD_EXAMPLE',
    });
    state = appReducer(state, {
      type: 'SET_FINDING_ACCEPTANCE',
      findingId: 'F01',
      acceptState: 'Deferred',
    });
    expect(state.project.decisions.F01?.acceptState).toBe('Deferred');

    // Relinking quote onto a Missing item is blocked
    state = appReducer(state, {
      type: 'RELINK_EVIDENCE',
      findingId: 'F04',
      evidence: {
        sourceId: state.project.activeRequest!.sourceId,
        sourceRevision: 1,
        clauseId: 'cl-r1-1',
        start: 0,
        end: 30,
        quote: 'We need a modern site quickly.',
      },
    });
    const f04 = state.project.findings.find((f) => f.findingId === 'F04')!;
    expect(f04.evidence).toHaveLength(0);
  });

  it('AT11 / DEV-09: private notes never enter previews, snapshots or draftRevision', () => {
    let state = appReducer(createInitialState(), {
      type: 'REQUEST_LOAD_EXAMPLE',
    });
    const revBefore = state.project.draftRevision;

    state = appReducer(state, {
      type: 'SET_PRIVATE_NOTE',
      text: 'PRIVATE-47 INTERNAL-82 Allow for ten images',
    });
    expect(state.project.draftRevision).toBe(revBefore);

    const bundle = buildSuppliedPreviewBundle(
      state.project,
      SAMPLE_SUPPLIED_QUESTIONS
    );
    expect(bundle.brief).not.toContain('PRIVATE-47');
    expect(bundle.brief).not.toContain('INTERNAL-82');
    expect(bundle.checklist).not.toContain('PRIVATE-47');
    expect(bundle.questions).not.toContain('PRIVATE-47');

    // Parallel check against real outputsAdapter.formatAll (with accepted item so checklist is non-empty)
    const stateWithAccepted = appReducer(state, {
      type: 'SET_FINDING_ACCEPTANCE',
      findingId: 'F01',
      acceptState: 'Accepted',
    });
    const realBundle = outputsAdapter.formatAll({
      project: stateWithAccepted.project,
      selectedQuestions: SAMPLE_SUPPLIED_QUESTIONS,
    });
    expect(realBundle).not.toBeNull();
    expect(realBundle!.sourceLabel).toBe('mansi_formatter');
    expect(realBundle!.brief).toContain('Project Brief');
    expect(realBundle!.checklist).toContain('Website build');
    expect(realBundle!.questions).toContain('Questions before quoting:');
    for (const field of [
      realBundle!.brief,
      realBundle!.checklist,
      realBundle!.questions,
    ]) {
      expect(field).not.toContain('PRIVATE-47');
      expect(field).not.toContain('INTERNAL-82');
    }
  });

  it('AT12 / stale copy: delayed clipboard completion cannot mark a newer revision copied', () => {
    let state = appReducer(createInitialState(), {
      type: 'REQUEST_LOAD_EXAMPLE',
    });
    const oldRev = state.project.draftRevision;

    // Draft changes before delayed copy resolves
    state = appReducer(state, {
      type: 'SET_FINDING_ACCEPTANCE',
      findingId: 'F01',
      acceptState: 'Accepted',
    });
    expect(state.project.draftRevision).toBe(oldRev + 1);

    state = appReducer(state, {
      type: 'RECORD_BRIEF_COPY_SUCCESS',
      requestToken: 'copy-old',
      draftRevision: oldRev,
      projectId: state.project.projectId,
      exactText: 'Old brief',
      copyMethod: 'clipboard',
    });

    expect(state.project.lastCopy).toBeNull();
    expect(state.lastCopyStatus).toBe('stale');
  });

  it('AT12 / UI3: clipboard denial shows selectable fallback, no false success and keeps snapshots separate', async () => {
    const user = userEvent.setup({ delay: null });
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: vi.fn().mockRejectedValue(new Error('Denied')),
      },
    });

    render(<App />);
    await user.click(
      screen.getAllByRole('button', { name: /open example in workspace/i })[0]!
    );

    // Go to Outputs step -> real mansi_formatter brief renders (no supplied preview banner)
    await user.click(screen.getByRole('button', { name: /4\s*outputs/i }));
    expect(
      screen.queryByText(/example preview text/i)
    ).not.toBeInTheDocument();
    const briefText = (
      screen.getByLabelText(/client brief/i) as HTMLTextAreaElement
    ).value;
    expect(briefText).toContain('Project Brief');
    expect(briefText).toContain('Client agreement: Unverified');

    // Attempt copy -> denied error, manual confirm appears
    await user.click(screen.getByRole('button', { name: /copy text/i }));
    expect(screen.getByRole('alert')).toHaveTextContent(/clipboard access was denied/i);
    expect(
      screen.queryByText(/copied the exact preview/i)
    ).not.toBeInTheDocument();

    // Checklist tab is empty when nothing is accepted -> Copy button disabled
    await user.click(screen.getByRole('tab', { name: /deliverables checklist/i }));
    expect(screen.getByRole('button', { name: /copy text/i })).toBeDisabled();

    // Return to brief and confirm manual copy
    await user.click(screen.getByRole('tab', { name: /client brief/i }));
    await user.click(
      screen.getByRole('button', { name: /i copied this brief manually/i })
    );
    expect(screen.getByText(/not marked sent yet/i)).toBeInTheDocument();

    // Mark brief as sent separately via confirmation dialog
    await user.click(screen.getByRole('button', { name: /mark brief as sent/i }));
    await user.click(
      within(screen.getByRole('dialog')).getByRole('button', {
        name: /mark as sent/i,
      })
    );
    expect(screen.queryByText(/not marked sent yet/i)).not.toBeInTheDocument();
  });

  it('AT15 / DEV-10: ignores stale AI suggestions and resets consent when masked text changes', () => {
    let state = appReducer(createInitialState(), {
      type: 'REQUEST_LOAD_EXAMPLE',
    });
    state = appReducer(state, {
      type: 'SET_MASKED_PREVIEW_TEXT',
      text: 'Ask [contact] for photos.',
    });
    expect(state.apiConsentGranted).toBe(false);

    state = appReducer(state, { type: 'SET_API_CONSENT', granted: true });
    state = appReducer(state, {
      type: 'START_API_REQUEST',
      permittedClauseIds: ['cl-r3-1'],
    });
    const req = state.activeAiRequest!;

    // Edit draft before response arrives -> invalidates pending request
    state = appReducer(state, {
      type: 'SET_FINDING_ACCEPTANCE',
      findingId: 'F01',
      acceptState: 'Accepted',
    });
    expect(state.activeAiRequest).toBeNull();
    expect(state.apiConsentGranted).toBe(false);

    // Late response arrives with old revision -> rejected
    state = appReducer(state, {
      type: 'RECEIVE_API_SUGGESTIONS',
      requestId: req.requestId,
      projectId: req.projectId,
      draftRevision: req.draftRevision,
      sourceRevision: 1,
      maskRevision: req.maskRevision,
      suggestions: [
        {
          suggestionId: 's-1',
          requestId: req.requestId,
          projectId: req.projectId,
          draftRevision: req.draftRevision,
          sourceId: 'src-req-sample',
          sourceRevision: 1,
          maskRevision: req.maskRevision,
          clauseId: 'cl-r3-1',
          toolName: 'check_scope',
          field: 'images',
          quote: 'photos',
          start: 0,
          end: 6,
          note: 'Clarify image duty',
        },
      ],
    });
    expect(state.pendingSuggestions).toHaveLength(0);
    // Accepted decision unchanged
    expect(state.project.decisions.F01?.acceptState).toBe('Accepted');
  });

  it('AT21 / AT22: hides recovery buttons when validator unavailable and strips private state on import', async () => {
    const user = userEvent.setup({ delay: null });
    render(<App adapters={UNAVAILABLE_TEAM_ADAPTERS} />);
    await user.click(
      screen.getAllByRole('button', { name: /open example in workspace/i })[0]!
    );
    await user.click(screen.getByRole('button', { name: /6\s*privacy/i }));

    expect(
      screen.queryByRole('button', { name: /save project file/i })
    ).not.toBeInTheDocument();
    expect(
      screen.queryByLabelText(/open saved file/i)
    ).not.toBeInTheDocument();
    expect(
      screen.getByText(/save & reopen files are hidden until the file validator is connected/i)
    ).toBeInTheDocument();

    // Verify reducer import strips consent, private notes, mask preview, and pending calls
    let state = appReducer(createInitialState(), {
      type: 'REQUEST_LOAD_EXAMPLE',
    });
    state = appReducer(state, {
      type: 'SET_PRIVATE_NOTE',
      text: 'PRIVATE-47 secret estimate',
    });
    state = appReducer(state, { type: 'SET_API_CONSENT', granted: true });

    const importedProject = { ...state.project, projectId: 'proj-imported' };
    const afterImport = appReducer(state, {
      type: 'APPLY_VALIDATED_IMPORT',
      project: importedProject,
    });
    expect(afterImport.project.projectId).toBe('proj-imported');
    expect(afterImport.privateNotes).toBe('');
    expect(afterImport.apiConsentGranted).toBe(false);
    expect(afterImport.maskedPreviewText).toBe('');
    expect(afterImport.activeAiRequest).toBeNull();
  });

  it('AT21 / AT22: shows recovery Save/Open controls under DEFAULT_TEAM_ADAPTERS while keeping reviewApi unavailable', async () => {
    const user = userEvent.setup({ delay: null });
    render(<App adapters={DEFAULT_TEAM_ADAPTERS} />);
    await user.click(
      screen.getAllByRole('button', { name: /open example in workspace/i })[0]!
    );
    await user.click(screen.getByRole('button', { name: /6\s*privacy/i }));

    expect(
      screen.getByRole('button', { name: /save project file/i })
    ).toBeVisible();
    expect(
      screen.getByLabelText(/open saved file/i)
    ).toBeInTheDocument();
    expect(
      screen.queryByText(/save & reopen files are hidden until the file validator is connected/i)
    ).not.toBeInTheDocument();
    expect(
      screen.getByText(/optional external review is currently unavailable/i)
    ).toBeVisible();
  });

  it('AT13 / UI6: connects real adapter hooks cleanly while working offline when unavailable', async () => {
    const user = userEvent.setup({ delay: null });
    const fetchSpy = vi.spyOn(globalThis, 'fetch');

    const mockAdapters: TeamAdapters = {
      ...UNAVAILABLE_TEAM_ADAPTERS,
      outputs: {
        available: true,
        formatAll: ({ project }) => ({
          draftRevision: project.draftRevision,
          sourceLabel: 'mansi_formatter',
          brief: 'Verified formatter brief string',
          checklist: 'Verified checklist string',
          questions: 'Verified questions string',
        }),
      },
    };

    render(<App adapters={mockAdapters} />);
    await user.click(
      screen.getAllByRole('button', { name: /open example in workspace/i })[0]!
    );
    await user.click(screen.getByRole('button', { name: /4\s*outputs/i }));

    expect(screen.getByLabelText(/client brief/i)).toHaveValue(
      'Verified formatter brief string'
    );
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('UI4: handles manual reply change entry and resolution without affecting unrelated work', async () => {
    const user = userEvent.setup({ delay: null });
    render(<App adapters={UNAVAILABLE_TEAM_ADAPTERS} />);
    await user.click(
      screen.getAllByRole('button', { name: /open example in workspace/i })[0]!
    );
    await user.click(screen.getByRole('button', { name: /5\s*reply/i }));

    await user.type(
      screen.getByLabelText(/client reply/i),
      WALKTHROUGH_REPLY_TEXT
    );
    await user.click(
      screen.getByRole('button', { name: /save reply for review/i })
    );

    await user.click(
      screen.getByRole('button', { name: /add change manually/i })
    );
    await user.type(screen.getByLabelText(/affected item/i), 'Launch login');
    await user.type(
      screen.getByLabelText(/exact phrase from reply/i),
      'Customers should sign in'
    );
    await user.click(screen.getByRole('button', { name: /save changes/i }));

    expect(screen.getByText('Launch login')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /^resolve$/i }));
    expect(screen.getByText('Resolved')).toBeInTheDocument();
  });
});
