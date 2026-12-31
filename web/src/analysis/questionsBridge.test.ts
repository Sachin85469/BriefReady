import { createElement, useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { isAcceptanceEligible, type Project, type Snapshot, type Source } from '../contracts';
import {
  getReviewedSelection,
  markReplyDecisions,
  questionsAdapter,
  reconcileProjectQuestionState,
  toProjectQuestions,
  toQuestionDecisions,
} from '../questions/adapter';
import { questionBank } from '../questions/questionBank';
import { QuestionPanel, type QuestionPanelEvent } from '../questions/QuestionPanel';
import { reduceQuestionSelection, type QuestionState } from '../questions/questionSelection';
import type { QuestionDecisionInput } from '../questions/rankQuestions';
import { analyzeRequest } from './extractors';
import { compareReply } from './replyCompare';
import { evaluateMaterialEdit } from './scopeAndConflicts';

const WALKTHROUGH_REQUEST =
  'We need a modern site quickly. Maybe add payments later. We have some photos. Can you handle images? No login for launch.';

const WALKTHROUGH_REPLY =
  'We\u2019ll send the product shots. Please find two banner images. Customers should sign in to see their orders.';

const COMPLETE_AT18_REQUEST =
  'Build a 5-page website for local bakery customers to browse menus and place enquiry requests, launching on 15 January 2027. Design should be clean, using https://example-bakery.test as our reference. We will supply 10 product photos and cover royalty-free licences. Our budget is ₹50,000 with 2 rounds of revisions. We will arrange hosting on Netlify and provide the final copy. Priya Nair will approve the site once all enquiry forms work on mobile. No login at launch.';

function makeSource(
  sourceId: string,
  kind: Source['kind'],
  sourceRevision: number,
  originalText: string,
): Source {
  return { sourceId, kind, sourceRevision, originalText };
}

function makeWalkthroughContext() {
  const reqSource = makeSource('src-walkthrough-req', 'request', 1, WALKTHROUGH_REQUEST);
  const initial = analyzeRequest(reqSource);
  const websiteFinding = initial.findings.find(
    (f) => f.kind === 'deliverable' && isAcceptanceEligible(f),
  );
  if (!websiteFinding) {
    throw new Error('Expected an eligible website deliverable in walkthrough request');
  }

  const sentSnapshot: Snapshot = {
    snapshotId: 'snap-walkthrough-sent-1',
    projectId: 'proj-walkthrough-bridge',
    draftRevision: 2,
    sourceRevisions: { [reqSource.sourceId]: reqSource.sourceRevision },
    exactClientText: 'Sent brief preview',
    reviewedFieldValues: {
      [websiteFinding.findingId]: websiteFinding.value,
      accessTiming: 'No login for launch',
    },
    decisions: [
      {
        findingId: websiteFinding.findingId,
        reviewedRevision: websiteFinding.findingRevision,
        acceptState: 'Accepted',
        agreementState: 'Unverified',
        conflictEvidence: [],
        dependencyIds: [],
      },
    ],
    copyMethod: 'manual_confirmed',
    createdAtIso: '2026-12-29T00:00:00.000Z',
  };

  const project: Project = {
    projectId: 'proj-walkthrough-bridge',
    draftRevision: 2,
    activeRequest: reqSource,
    clauses: initial.clauses,
    reply: null,
    findings: initial.findings,
    openDecisions: initial.openDecisions,
    decisions: {
      [websiteFinding.findingId]: {
        findingId: websiteFinding.findingId,
        reviewedRevision: websiteFinding.findingRevision,
        acceptState: 'Accepted',
        agreementState: 'Unverified',
        conflictEvidence: [],
        dependencyIds: [],
      },
    },
    questions: [],
    lastCopy: sentSnapshot,
    sentCopy: sentSnapshot,
  };

  return { reqSource, initial, websiteFinding, sentSnapshot, project };
}

function ControlledQuestionPanel({
  decisions,
  initialState,
  onEventSpy,
}: {
  readonly decisions: readonly QuestionDecisionInput[];
  readonly initialState: QuestionState;
  readonly onEventSpy?: (event: QuestionPanelEvent, nextState: QuestionState) => void;
}) {
  const [state, setState] = useState<QuestionState>(initialState);

  return createElement(QuestionPanel, {
    decisions,
    draftRevision: state.draftRevision,
    state,
    onEvent: (event: QuestionPanelEvent) => {
      const next =
        event.type === 'focusFinding'
          ? state
          : reduceQuestionSelection(state, event);
      setState(next);
      onEventSpy?.(event, next);
    },
  });
}

describe('Questions Bridge — Sachin analysis through Kalpak merged PR #3 adapter & QuestionPanel', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    cleanup();
  });

  it('walkthrough initial request ranks [purpose, launch, images] via real questionsAdapter and renders in QuestionPanel', () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const reqSource = makeSource('src-wt-init', 'request', 1, WALKTHROUGH_REQUEST);
    const analysis = analyzeRequest(reqSource);

    const adapted = questionsAdapter.reconcileQuestions({
      openDecisions: analysis.openDecisions,
      existingQuestions: [],
      draftRevision: 1,
    });
    expect(questionsAdapter.available).toBe(true);

    const state = reconcileProjectQuestionState({
      openDecisions: analysis.openDecisions,
      existingQuestions: [],
      draftRevision: 1,
    });
    expect(state.rankedQuestions.slice(0, 3).map((q) => q.field)).toEqual([
      'purpose',
      'launch',
      'images',
    ]);
    expect(state.rankedQuestions.slice(0, 3).map((q) => q.priorityGroup)).toEqual([
      'purpose',
      'launch',
      'images',
    ]);

    const selectedAdapted = adapted.filter((q) => q.selected);
    expect(selectedAdapted.map((q) => q.wording)).toEqual([
      questionBank.purpose.wording,
      questionBank.launch.wording,
      questionBank.images.wording,
    ]);

    const cleanSelected = getReviewedSelection(state, 1);
    expect(cleanSelected).not.toBeNull();
    expect(cleanSelected?.map((q) => q.wording)).toEqual([
      questionBank.purpose.wording,
      questionBank.launch.wording,
      questionBank.images.wording,
    ]);
    for (const q of cleanSelected ?? []) {
      expect(q).not.toHaveProperty('reason');
      expect(q).not.toHaveProperty('wordingEdit');
      expect(q).not.toHaveProperty('selectionMode');
      expect(q).not.toHaveProperty('selectedSlot');
      expect(q).not.toHaveProperty('affectedDecisions');
    }

    const decisions = toQuestionDecisions(analysis.openDecisions);
    render(createElement(ControlledQuestionPanel, { decisions, initialState: state }));

    expect(screen.getByText(/3 of 3 selected/i)).toBeInTheDocument();
    expect(screen.getByText(/default selection/i)).toBeInTheDocument();

    const selectedSection = screen.getByRole('region', { name: /selected questions/i });
    const items = within(selectedSection).getAllByRole('listitem');
    expect(items).toHaveLength(3);
    expect(within(items[0]!).getByRole('heading')).toHaveTextContent(/purpose and users/i);
    expect(within(items[1]!).getByRole('heading')).toHaveTextContent(/launch/i);
    expect(within(items[2]!).getByRole('heading')).toHaveTextContent(/images/i);

    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('walkthrough after reply ranks [accessTiming (conflict), orderScope (replyFee), purpose] via compareReply -> markReplyDecisions -> reconcileProjectQuestionState', () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const { initial, sentSnapshot, project } = makeWalkthroughContext();

    const replySource = makeSource('src-wt-reply', 'reply', 1, WALKTHROUGH_REPLY);
    const diff = compareReply({
      sentSnapshot,
      currentProject: project,
      reply: replySource,
    });

    const marked = markReplyDecisions(initial.openDecisions, diff.openDecisions);
    const stateAfter = reconcileProjectQuestionState({
      openDecisions: marked,
      existingQuestions: [],
      draftRevision: 3,
    });

    expect(stateAfter.rankedQuestions.slice(0, 3).map((q) => q.field)).toEqual([
      'accessTiming',
      'orderScope',
      'purpose',
    ]);
    expect(stateAfter.rankedQuestions.slice(0, 3).map((q) => q.priorityGroup)).toEqual([
      'conflict',
      'replyFee',
      'purpose',
    ]);

    const projected = toProjectQuestions(stateAfter);
    expect(projected.filter((q) => q.selected).map((q) => q.wording)).toEqual([
      questionBank.accessTiming.wording,
      questionBank.orderScope.wording,
      questionBank.purpose.wording,
    ]);

    // Verify QuestionPanel shows conflict and possible fee change indicators
    const decisions = toQuestionDecisions(marked);
    render(createElement(ControlledQuestionPanel, { decisions, initialState: stateAfter }));

    const selectedSection = screen.getByRole('region', { name: /selected questions/i });
    const items = within(selectedSection).getAllByRole('listitem');
    expect(items).toHaveLength(3);
    expect(items[0]!.textContent).toMatch(/access timing/i);
    expect(items[0]!.textContent).toMatch(/conflict/i);
    expect(items[1]!.textContent).toMatch(/order scope/i);
    expect(items[1]!.textContent).toMatch(/possible fee change/i);
    expect(items[2]!.textContent).toMatch(/purpose and users/i);

    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('AT18 complete website request yields 0 open questions and QuestionPanel renders empty state cleanly', () => {
    const reqSource = makeSource('src-at18', 'request', 1, COMPLETE_AT18_REQUEST);
    const analysis = analyzeRequest(reqSource);

    expect(analysis.openDecisions).toEqual([]);

    const state = reconcileProjectQuestionState({
      openDecisions: analysis.openDecisions,
      existingQuestions: [],
      draftRevision: 1,
    });
    const projected = toProjectQuestions(state);
    expect(projected).toEqual([]);
    expect(getReviewedSelection(state, 1)).toEqual([]);

    render(
      createElement(ControlledQuestionPanel, {
        decisions: toQuestionDecisions(analysis.openDecisions),
        initialState: state,
      }),
    );

    expect(screen.getByText(/no open questions\./i)).toBeInTheDocument();
    expect(screen.getByText(/0 of 3 selected/i)).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('AT24: manual swap via reduceQuestionSelection (and QuestionPanel controls) survives an unrelated edit and reconcile', async () => {
    const user = userEvent.setup({ delay: null });
    const reqSource = makeSource('src-swap', 'request', 1, WALKTHROUGH_REQUEST);
    const analysis = analyzeRequest(reqSource);

    const initial = reconcileProjectQuestionState({
      openDecisions: analysis.openDecisions,
      existingQuestions: [],
      draftRevision: 1,
    });
    const imagesQ = initial.rankedQuestions.find((q) => q.field === 'images');
    const budgetQ = initial.rankedQuestions.find((q) => q.field === 'budget');
    expect(imagesQ).toBeDefined();
    expect(budgetQ).toBeDefined();

    // 1. Direct reducer swap
    const swapped = reduceQuestionSelection(initial, {
      type: 'swap',
      outId: imagesQ!.questionId,
      inId: budgetQ!.questionId,
      draftRevision: 1,
    });
    expect(swapped.mode).toBe('manual');
    expect(swapped.selectedIds).toEqual([
      initial.rankedQuestions[0]!.questionId,
      initial.rankedQuestions[1]!.questionId,
      budgetQ!.questionId,
    ]);

    // Unrelated decision revision bump + order shuffle
    const unrelatedUpdated = [...analysis.openDecisions]
      .reverse()
      .map((d) =>
        d.field === 'style' ? { ...d, decisionRevision: 2 } : d,
      );
    const reconciled = reconcileProjectQuestionState({
      previousState: swapped,
      openDecisions: unrelatedUpdated,
      draftRevision: 2,
    });

    expect(reconciled.mode).toBe('manual');
    expect(
      toProjectQuestions(reconciled)
        .filter((q) => q.selected)
        .map((q) => q.wording),
    ).toEqual([
      questionBank.purpose.wording,
      questionBank.launch.wording,
      questionBank.budget.wording,
    ]);
    // Images stays reachable in Other open questions
    expect(
      toProjectQuestions(reconciled).some(
        (q) => !q.selected && q.wording === questionBank.images.wording,
      ),
    ).toBe(true);

    // 2. Interactive swap via <QuestionPanel /> button controls
    let latestState = initial;
    render(
      createElement(ControlledQuestionPanel, {
        decisions: toQuestionDecisions(analysis.openDecisions),
        initialState: initial,
        onEventSpy: (_event, nextState) => {
          latestState = nextState;
        },
      }),
    );

    const swapToggle = screen.getByRole('button', { name: /swap in budget/i });
    await user.click(swapToggle);
    await user.click(
      screen.getByRole('button', { name: /replace images.*with budget/i }),
    );

    expect(latestState.mode).toBe('manual');
    expect(latestState.selectedIds).toContain(budgetQ!.questionId);
    expect(latestState.selectedIds).not.toContain(imagesQ!.questionId);

    // Survives subsequent reconcile with unrelated edit
    const afterUiSwapReconcile = reconcileProjectQuestionState({
      previousState: latestState,
      openDecisions: unrelatedUpdated,
      draftRevision: 2,
    });
    expect(afterUiSwapReconcile.mode).toBe('manual');
    expect(afterUiSwapReconcile.selectedIds).toEqual(latestState.selectedIds);
  });

  it('AT24: getReviewedSelection returns null when a selected edited question has needsReview: true, and returns clean questions once reviewed', async () => {
    const user = userEvent.setup({ delay: null });
    const reqSource = makeSource('src-review', 'request', 1, WALKTHROUGH_REQUEST);
    const analysis = analyzeRequest(reqSource);

    const initial = reconcileProjectQuestionState({
      openDecisions: analysis.openDecisions,
      existingQuestions: [],
      draftRevision: 1,
    });
    const imagesQ = initial.rankedQuestions.find((q) => q.field === 'images');
    expect(imagesQ).toBeDefined();

    // Stale draftRevision blocks selection
    expect(getReviewedSelection(initial, 99)).toBeNull();

    // Blank wording blocks selection
    const blankEdited = reduceQuestionSelection(initial, {
      type: 'edit',
      questionId: imagesQ!.questionId,
      wording: '   ',
      draftRevision: 1,
    });
    expect(getReviewedSelection(blankEdited, 1)).toBeNull();

    // Custom valid wording passes when current
    const customWording = 'Which images will you supply and who handles stock licences?';
    const edited = reduceQuestionSelection(initial, {
      type: 'edit',
      questionId: imagesQ!.questionId,
      wording: customWording,
      draftRevision: 1,
    });
    expect(getReviewedSelection(edited, 1)?.[2]?.wording).toBe(customWording);

    // Linked decision revision change flags needsReview: true -> getReviewedSelection returns null
    const changedDecision = analysis.openDecisions.map((d) =>
      d.field === 'images' ? { ...d, decisionRevision: 2 } : d,
    );
    const flagged = reconcileProjectQuestionState({
      previousState: edited,
      openDecisions: changedDecision,
      draftRevision: 2,
    });
    const flaggedImages = toProjectQuestions(flagged).find(
      (q) => q.questionId === imagesQ!.questionId,
    );
    expect(flaggedImages?.wordingEdit?.needsReview).toBe(true);
    expect(flaggedImages?.wording).toBe(customWording);
    expect(getReviewedSelection(flagged, 2)).toBeNull();

    // Mark wording reviewed through QuestionPanel button
    let latestState = flagged;
    render(
      createElement(ControlledQuestionPanel, {
        decisions: toQuestionDecisions(changedDecision),
        initialState: flagged,
        onEventSpy: (_event, nextState) => {
          latestState = nextState;
        },
      }),
    );

    expect(screen.getByText(/wording needs review/i)).toBeInTheDocument();
    await user.click(
      screen.getByRole('button', { name: /mark wording reviewed for images/i }),
    );

    const cleaned = getReviewedSelection(latestState, 2);
    expect(cleaned).not.toBeNull();
    expect(cleaned?.map((q) => q.wording)).toEqual([
      questionBank.purpose.wording,
      questionBank.launch.wording,
      customWording,
    ]);
    for (const q of cleaned ?? []) {
      expect(q).not.toHaveProperty('reason');
      expect(q).not.toHaveProperty('wordingEdit');
      expect(q).not.toHaveProperty('selectionMode');
      expect(q).not.toHaveProperty('selectedSlot');
      expect(q).not.toHaveProperty('affectedDecisions');
    }
  });

  it('AT08 & AT24: QuestionPanel finding focus link emits exact findingId/revision, and AT08 reopened banner count prompts without leaking digits', () => {
    const { initial, sentSnapshot, project } = makeWalkthroughContext();
    const replySource = makeSource(
      'src-at08-rep',
      'reply',
      1,
      "We'll supply product shots. Please find two banners.",
    );
    const diff = compareReply({ sentSnapshot, currentProject: project, reply: replySource });
    const banner = diff.findings.find(
      (f) => f.kind === 'deliverable' && f.unit === 'banners',
    );
    expect(banner).toBeDefined();

    const evalResult = evaluateMaterialEdit({
      project: {
        ...project,
        reply: replySource,
        draftRevision: 3,
        clauses: [...project.clauses, ...diff.clauses],
        findings: [...project.findings, ...diff.findings],
        openDecisions: diff.openDecisions,
        decisions: {
          ...project.decisions,
          [banner!.findingId]: {
            findingId: banner!.findingId,
            reviewedRevision: banner!.findingRevision,
            acceptState: 'Accepted',
            agreementState: 'Unverified',
            conflictEvidence: [],
            dependencyIds: [],
          },
        },
      },
      findingId: banner!.findingId,
      proposed: { value: '10 banners' },
    });

    const mergedDecisions = markReplyDecisions(
      initial.openDecisions,
      [...diff.openDecisions, ...evalResult.reopenedDecisions],
    );
    const state = reconcileProjectQuestionState({
      openDecisions: mergedDecisions,
      existingQuestions: [],
      draftRevision: 4,
    });

    const top = toProjectQuestions(state)[0];
    expect(top).toMatchObject({
      priorityGroup: 'conflict',
      selected: true,
      wording: questionBank.imageCount.wording,
    });
    expect(top?.wording).not.toMatch(/two|ten|\d/i);

    const capturedEvents: QuestionPanelEvent[] = [];
    render(
      createElement(ControlledQuestionPanel, {
        decisions: toQuestionDecisions(mergedDecisions),
        initialState: state,
        onEventSpy: (event) => {
          capturedEvents.push(event);
        },
      }),
    );

    const selectedSection = screen.getByRole('region', { name: /selected questions/i });
    const focusBtn = within(selectedSection).getAllByRole('button', {name:/view finding/i})
      .find(button => button.dataset.findingId === banner!.findingId);
    expect(focusBtn).toBeDefined();
    expect(focusBtn!.getAttribute('aria-label')).not.toContain(banner!.findingId);
    fireEvent.click(focusBtn!);

    expect(capturedEvents).toHaveLength(1);
    expect(capturedEvents[0]).toMatchObject({
      type: 'focusFinding',
      draftRevision: 4,
      questionId: top?.questionId,
      findingId: banner!.findingId,
      findingRevision: evalResult.updatedFinding.findingRevision,
    });
  });
});
