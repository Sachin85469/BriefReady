import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { App } from '../app/App';
import { UNAVAILABLE_TEAM_ADAPTERS } from '../app/integration/adapters';
import {
  isAcceptanceEligible,
  type OpenDecision,
  type Project,
  type Snapshot,
  type Source,
} from '../contracts';
import {
  rankQuestions,
  type QuestionDecision,
} from '../questions/rankQuestions';
import {
  HANDOFF_ALLOWED_CHECKS,
  HANDOFF_B1_REV2_SCENARIO,
  HANDOFF_DEV02_SOURCE,
  HANDOFF_KALPAK_DECISIONS,
  HANDOFF_KHUSHI_RECORDS,
  analysisAdapter,
  analyzeRequest,
  compareReply,
  isQuestionField,
  validateSuggestionDetailed,
} from './index';

const WALKTHROUGH_REQUEST =
  'We need a modern site quickly. Maybe add payments later. We have some photos. Can you handle images? No login for launch.';

const WALKTHROUGH_REPLY =
  'We’ll send the product shots. Please find two banner images. Customers should sign in to see their orders.';

const COMPLETE_WEBSITE_REQUEST =
  'Build a 5-page bakery site for local customers to browse menus and order cakes. Launch on 2026-11-15. Budget is ₹40,000 with 2 rounds of revisions. Reference: https://bakery.example.com. Client will supply all product photos and cover stock licences. Hosting on Vercel is set up. Final copy is ready. Priya will approve final sign-off before go-live.';

/**
 * Clean test-local adapter mapping Sachin's OpenDecision[] into Kalpak's
 * QuestionDecision[] contract without mutating inputs.
 */
function toQuestionDecisions(
  openDecisions: readonly OpenDecision[],
  options?: {
    readonly newInReplyIds?: ReadonlySet<string>;
    readonly threatenedIds?: ReadonlySet<string>;
    readonly decisionRevision?: number;
  },
): QuestionDecision[] {
  const newInReplyIds = options?.newInReplyIds;
  const threatenedIds = options?.threatenedIds;
  const decisionRevision = options?.decisionRevision ?? 1;

  return openDecisions.map((d) => {
    if (!isQuestionField(d.field)) {
      throw new Error(
        `OpenDecision "${d.decisionId}" has non-canonical QuestionField "${d.field}"`,
      );
    }
    return {
      decisionId: d.decisionId,
      decisionRevision,
      affectedFindings: d.affectedFindingIds.map((findingId) => ({
        findingId,
        findingRevision: d.affectedFindingRevisions[findingId] ?? 1,
      })),
      field: d.field,
      subject: d.subject,
      release: d.release,
      conflict: d.hasConflict,
      possibleFeeChange: d.possibleFeeChange,
      sourceOrder: d.sourceOrder ?? undefined,
      status: 'open',
      threatenedCommitment:
        threatenedIds?.has(d.decisionId) ?? false,
      newInReply:
        newInReplyIds?.has(d.decisionId) ??
        d.decisionId.startsWith('d-reply-'),
    };
  });
}

function getReviewCards(): HTMLElement[] {
  return screen.queryAllByRole('listitem').filter((el) =>
    el.classList.contains('decision-card'),
  );
}

function findCardMatching(pattern: RegExp): HTMLElement {
  const match = getReviewCards().find((card) =>
    pattern.test(card.textContent ?? ''),
  );
  if (!match) {
    const summary = getReviewCards()
      .map((c) => c.textContent?.slice(0, 80))
      .join(' | ');
    throw new Error(
      `Could not find review decision-card matching ${pattern}. Cards: [${summary}]`,
    );
  }
  return match;
}

describe('Wave 4 — Real S6 Editor Integration & Kalpak Cross-Module Verification', () => {
  const originalScrollIntoView = Element.prototype.scrollIntoView;

  beforeEach(() => {
    window.localStorage.clear();
    document.documentElement.lang = 'en';
    Element.prototype.scrollIntoView = vi.fn();
  });

  afterEach(() => {
    if (originalScrollIntoView) {
      Element.prototype.scrollIntoView = originalScrollIntoView;
    } else {
      delete (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView;
    }
    vi.restoreAllMocks();
    cleanup();
  });

  it('G1 / DEV-02: dynamically analyses, re-reviews mutated input, tracks UTF-16 highlights, and blocks accepting exclusions', async () => {
    const user = userEvent.setup({ delay: null });
    const fetchSpy = vi.spyOn(globalThis, 'fetch');

    render(
      <App
        adapters={{
          ...UNAVAILABLE_TEAM_ADAPTERS,
          analysis: analysisAdapter,
        }}
      />,
    );

    await user.click(screen.getAllByRole('button', { name: /create a brief/i })[0]!);
    const initialInput = 'Build five pages. No login at launch.';
    const requestInput = screen.getByLabelText(/client message/i);

    fireEvent.change(requestInput, { target: { value: initialInput } });
    await user.click(screen.getByRole('button', { name: /review request/i }));

    // Verify real adapter output carries exact values (5 pages, exclusion, missing budget with NO quote)
    const adapterCheck1 = analysisAdapter.analyzeRequest({
      sourceId: 'check-1',
      kind: 'request',
      sourceRevision: 1,
      originalText: initialInput,
    });
    expect(
      adapterCheck1.findings.some(
        (f) => f.field === 'launchScope' && f.value === '5 pages',
      ),
    ).toBe(true);
    expect(
      adapterCheck1.findings.some(
        (f) => f.kind === 'budget' && f.evidenceStatus === 'Missing' && f.evidence.length === 0,
      ),
    ).toBe(true);

    // Verify real findings appear in DOM (Website pages / "five pages", login exclusion, missing budget with NO quote)
    const pagesCard = findCardMatching(/website pages/i);
    const loginCard = findCardMatching(/login/i);
    const budgetCard = findCardMatching(/budget/i);

    expect(pagesCard.textContent).toMatch(/five pages/i);
    expect(loginCard.textContent).toMatch(/excluded/i);
    expect(budgetCard.textContent).toMatch(/missing/i);
    expect(budgetCard.textContent).toMatch(/no supporting quote/i);

    // No canned walkthrough leakage
    expect(screen.queryByText(/Maybe add payments later/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/We need a modern site quickly/i)).not.toBeInTheDocument();

    // Exclusion cannot be accepted
    expect(
      within(loginCard).queryByRole('button', { name: /^accept\b/i }),
    ).not.toBeInTheDocument();

    // Select page count finding and check exact <mark class="exact-highlight">
    await user.click(
      within(pagesCard).getByRole('button', { name: /view in message/i }),
    );
    const highlight1 = document.querySelector('mark.exact-highlight');
    expect(highlight1).not.toBeNull();
    expect(highlight1?.textContent).toBe('five pages');
    expect(highlight1?.classList.contains('exact-highlight--exclusion')).toBe(false);

    // Now navigate back to Request step, reorder AND mutate five -> seven
    const reorderedText = 'No login at launch. Build seven pages.';
    await user.click(screen.getByRole('button', { name: /1\s*request/i }));
    const updatedInput = screen.getByLabelText(/client message/i);
    fireEvent.change(updatedInput, { target: { value: reorderedText } });
    const replace = vi.spyOn(window, 'confirm').mockReturnValueOnce(true);
    await user.click(screen.getByRole('button', { name: /review request/i }));
    expect(replace).toHaveBeenCalledOnce();

    // Verify adapter value updated to 7 pages and shifted offset
    const adapterCheck2 = analysisAdapter.analyzeRequest({
      sourceId: 'check-2',
      kind: 'request',
      sourceRevision: 2,
      originalText: reorderedText,
    });
    const pages1 = adapterCheck1.findings.find((f) => f.field === 'launchScope');
    const pages2 = adapterCheck2.findings.find((f) => f.field === 'launchScope');
    expect(pages2?.value).toBe('7 pages');
    expect(pages2?.evidence[0]?.start).toBeGreaterThan(pages1!.evidence[0]!.start);

    // Verify DOM card updated to "seven pages" and old "five pages" is gone
    const sevenPagesCard = findCardMatching(/seven pages/i);
    expect(sevenPagesCard.textContent).toMatch(/seven pages/i);
    expect(
      getReviewCards().some((c) => /five pages/i.test(c.textContent ?? '')),
    ).toBe(false);

    // Highlight tracks the new position & text
    await user.click(
      within(sevenPagesCard).getByRole('button', { name: /view in message/i }),
    );
    const highlight2 = document.querySelector('mark.exact-highlight');
    expect(highlight2).not.toBeNull();
    expect(highlight2?.textContent).toBe('seven pages');

    // Verify exact UTF-16 slice alignment matches the new reordered source
    const rawView = document.querySelector('.raw-message-view')!;
    expect(rawView.textContent).toBe(reorderedText);
    const prefix2 = rawView.childNodes[0]?.textContent ?? '';
    expect(
      reorderedText.slice(prefix2.length, prefix2.length + highlight2!.textContent!.length),
    ).toBe('seven pages');

    // Verify login exclusion STILL cannot be accepted after reorder
    const loginCardAfter = findCardMatching(/login/i);
    expect(loginCardAfter.textContent).toMatch(/excluded/i);
    expect(
      within(loginCardAfter).queryByRole('button', { name: /^accept\b/i }),
    ).not.toBeInTheDocument();

    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('AT03 / DEV-12: highlights the SECOND repeated "two banners" clause with leading emoji and ₹', async () => {
    const user = userEvent.setup({ delay: null });
    const fetchSpy = vi.spyOn(globalThis, 'fetch');

    const inputText =
      '🚀 Budget ₹40,000. Launch has two banners. Later we may try two banners on mobile.';

    render(
      <App
        adapters={{
          ...UNAVAILABLE_TEAM_ADAPTERS,
          analysis: analysisAdapter,
        }}
      />,
    );

    await user.click(screen.getAllByRole('button', { name: /create a brief/i })[0]!);
    const requestInput = screen.getByLabelText(/client message/i);
    fireEvent.change(requestInput, { target: { value: inputText } });
    await user.click(screen.getByRole('button', { name: /review request/i }));

    // Find BOTH banner cards and select the second ("try two banners" / Unclear) one
    const bannerCards = getReviewCards().filter((card) =>
      /banner/i.test(card.textContent ?? ''),
    );
    expect(bannerCards.length).toBeGreaterThanOrEqual(2);

    const secondBannerCard = bannerCards.find((card) =>
      /try two banners/i.test(card.textContent ?? ''),
    );
    expect(secondBannerCard).toBeDefined();

    await user.click(
      within(secondBannerCard!).getByRole('button', { name: /view in message/i }),
    );

    const mark = document.querySelector('mark.exact-highlight');
    expect(mark).not.toBeNull();
    expect(mark?.textContent).toBe('try two banners');

    // Verify the highlight points strictly into the SECOND clause, NOT the first!
    const rawView = document.querySelector('.raw-message-view')!;
    expect(rawView.textContent).toBe(inputText);
    const firstChildText = rawView.childNodes[0]?.textContent ?? '';
    const secondClauseStart = inputText.indexOf('Later we may try two banners on mobile.');
    const secondClauseEnd =
      secondClauseStart + 'Later we may try two banners on mobile.'.length;
    expect(firstChildText.length).toBeGreaterThanOrEqual(secondClauseStart);
    expect(firstChildText.length + mark!.textContent!.length).toBeLessThanOrEqual(
      secondClauseEnd,
    );
    expect(
      inputText.slice(firstChildText.length, firstChildText.length + mark!.textContent!.length),
    ).toBe('try two banners');
    expect(firstChildText).toBe('🚀 Budget ₹40,000. Launch has two banners. Later we may ');

    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('G2 / G4 / AT13: full walkthrough request -> accept ONLY Website build -> mark sent -> reply comparison offline', async () => {
    const user = userEvent.setup({ delay: null });
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const writeTextMock = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: writeTextMock,
      },
    });

    render(
      <App
        adapters={{
          ...UNAVAILABLE_TEAM_ADAPTERS,
          analysis: analysisAdapter,
        }}
      />,
    );

    // Step 1: enter exact public walkthrough request and review
    await user.click(screen.getAllByRole('button', { name: /create a brief/i })[0]!);
    fireEvent.change(screen.getByLabelText(/client message/i), {
      target: { value: WALKTHROUGH_REQUEST },
    });
    await user.click(screen.getByRole('button', { name: /review request/i }));

    // Verify login exclusion CANNOT be accepted
    const exclusionCard = findCardMatching(/login/i);
    expect(exclusionCard.textContent).toMatch(/excluded/i);
    expect(
      within(exclusionCard).queryByRole('button', { name: /^accept\b/i }),
    ).not.toBeInTheDocument();

    // Accept ONLY Website build
    const websiteCard = findCardMatching(/website build/i);
    const acceptWebsiteBtn = within(websiteCard).getByRole('button', {
      name: /^accept\s+website build$/i,
    });
    await user.click(acceptWebsiteBtn);
    expect(acceptWebsiteBtn).toHaveAttribute('aria-pressed', 'true');

    // Step 4: Outputs -> copy brief -> mark sent via confirmation dialog
    await user.click(screen.getByRole('button', { name: /4\s*outputs/i }));
    await user.click(screen.getByRole('button', { name: /copy text/i }));
    expect(writeTextMock).toHaveBeenCalledTimes(1);
    expect(screen.getByText(/copied the exact preview/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /mark brief as sent/i }));
    await user.click(
      within(screen.getByRole('dialog')).getByRole('button', {
        name: /mark as sent/i,
      }),
    );
    expect(screen.queryByText(/not marked sent yet/i)).not.toBeInTheDocument();

    // Step 5: Reply -> paste exact public walkthrough reply -> submit
    await user.click(screen.getByRole('button', { name: /5\s*reply/i }));
    fireEvent.change(screen.getByLabelText(/client reply/i), {
      target: { value: WALKTHROUGH_REPLY },
    });
    await user.click(
      screen.getByRole('button', { name: /save reply for review/i }),
    );

    const compareTable = screen.getByRole('table');
    const tableText = compareTable.textContent ?? '';
    expect(tableText).toMatch(/Product shots/i);
    expect(tableText).toMatch(/Banner images/i);
    expect(tableText).toMatch(/login|sign-in|access/i);
    expect(tableText).toMatch(/order/i);
    expect(tableText).toMatch(/conflict/i);

    // Return to Review step and verify Website build REMAINS Accepted
    await user.click(screen.getByRole('button', { name: /2\s*review/i }));
    const websiteCardAfter = findCardMatching(/website build/i);
    expect(
      within(websiteCardAfter).getByRole('button', {
        name: /accepted\s+website build/i,
      }),
    ).toHaveAttribute('aria-pressed', 'true');

    // AT13: strictly zero network calls throughout entire flow
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('Kalpak rankQuestions() handoff: walkthrough initial, walkthrough after reply, and complete AT18 request', () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');

    // 1. Walkthrough initial request
    const reqSource: Source = {
      sourceId: 'src-walkthrough-req',
      kind: 'request',
      sourceRevision: 1,
      originalText: WALKTHROUGH_REQUEST,
    };
    const initial = analyzeRequest(reqSource);
    const initialRanked = rankQuestions(
      toQuestionDecisions(initial.openDecisions),
    );
    expect(initialRanked.length).toBeGreaterThanOrEqual(3);
    expect(initialRanked.slice(0, 3).map((q) => q.field)).toEqual([
      'purpose',
      'launch',
      'images',
    ]);
    expect(initialRanked.slice(0, 3).map((q) => q.priorityGroup)).toEqual([
      'purpose',
      'launch',
      'images',
    ]);

    // 2. Walkthrough after reply (Website build accepted, brief marked sent)
    const websiteFinding = initial.findings.find(
      (f) => f.kind === 'deliverable' && isAcceptanceEligible(f),
    )!;
    expect(websiteFinding).toBeDefined();

    const sentSnapshot: Snapshot = {
      snapshotId: 'snap-walkthrough-sent-1',
      projectId: 'proj-walkthrough',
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
      projectId: 'proj-walkthrough',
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

    const replySource: Source = {
      sourceId: 'src-walkthrough-reply',
      kind: 'reply',
      sourceRevision: 1,
      originalText: WALKTHROUGH_REPLY,
    };
    const replyDiff = compareReply({
      sentSnapshot,
      currentProject: project,
      reply: replySource,
    });

    const afterReplyRanked = rankQuestions(
      toQuestionDecisions(replyDiff.openDecisions),
    );
    expect(afterReplyRanked.length).toBeGreaterThanOrEqual(3);
    expect(afterReplyRanked.slice(0, 3).map((q) => q.field)).toEqual([
      'accessTiming',
      'orderScope',
      'purpose',
    ]);
    expect(afterReplyRanked.slice(0, 3).map((q) => q.priorityGroup)).toEqual([
      'conflict',
      'replyFee',
      'purpose',
    ]);

    // 3. Complete website request (AT18): zero open decisions -> zero questions
    const completeSource: Source = {
      sourceId: 'src-complete-at18',
      kind: 'request',
      sourceRevision: 1,
      originalText: COMPLETE_WEBSITE_REQUEST,
    };
    const complete = analyzeRequest(completeSource);
    expect(complete.openDecisions).toEqual([]);
    expect(rankQuestions(toQuestionDecisions(complete.openDecisions))).toEqual([]);

    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('Handoff fixtures smoke test: simulated tags, valid UTF-16 slices, valid QuestionFields, and B1 rev 2 variants', () => {
    expect(HANDOFF_ALLOWED_CHECKS.simulated).toBe(true);
    expect(HANDOFF_KHUSHI_RECORDS.simulated).toBe(true);
    expect(HANDOFF_KALPAK_DECISIONS.simulated).toBe(true);
    expect(HANDOFF_B1_REV2_SCENARIO.simulated).toBe(true);
    expect(HANDOFF_DEV02_SOURCE.simulated).toBe(true);

    expect(HANDOFF_ALLOWED_CHECKS.items).toEqual([
      'check_domain',
      'check_ownership',
      'check_conflict',
      'check_scope',
    ]);

    // Khushi records: exact UTF-16 slices & valid QuestionField keys
    for (const finding of HANDOFF_KHUSHI_RECORDS.items) {
      expect(isQuestionField(finding.field)).toBe(true);
      if (finding.evidenceStatus === 'Missing') {
        expect(finding.evidence).toEqual([]);
      } else {
        for (const ev of finding.evidence) {
          expect(ev.sourceId).toBe(HANDOFF_DEV02_SOURCE.sourceId);
          expect(ev.sourceRevision).toBe(HANDOFF_DEV02_SOURCE.sourceRevision);
          expect(HANDOFF_DEV02_SOURCE.originalText.slice(ev.start, ev.end)).toBe(
            ev.quote,
          );
        }
      }
    }

    // Kalpak decisions: valid QuestionField keys & rankable
    for (const decision of HANDOFF_KALPAK_DECISIONS.items) {
      expect(isQuestionField(decision.field)).toBe(true);
    }
    const rankedHandoff = rankQuestions(
      toQuestionDecisions(HANDOFF_KALPAK_DECISIONS.items),
    );
    expect(rankedHandoff.length).toBe(HANDOFF_KALPAK_DECISIONS.items.length);

    // B1 rev 2 valid suggestion passes
    const scenario = HANDOFF_B1_REV2_SCENARIO.items;
    expect(
      scenario.source.originalText.slice(
        scenario.validSuggestion.start,
        scenario.validSuggestion.end,
      ),
    ).toBe(scenario.validSuggestion.quote);
    expect(scenario.clause.sourceRevision).toBe(2);
    expect(scenario.activeProject.draftRevision).toBe(2);

    const validRes = validateSuggestionDetailed({
      activeProject: scenario.activeProject,
      request: scenario.request,
      suggestion: scenario.validSuggestion,
      maskedText: scenario.maskedText,
    });
    expect(validRes.valid).toBe(true);
    expect(validRes.reason).toBe('ok');
    expect(validRes.mappedEvidence).toBeDefined();
    expect(
      scenario.source.originalText.slice(
        validRes.mappedEvidence!.start,
        validRes.mappedEvidence!.end,
      ),
    ).toBe(validRes.mappedEvidence!.quote);

    // All 5 failure variants are strictly rejected with expected reason
    expect(scenario.failureVariants).toHaveLength(5);
    for (const variant of scenario.failureVariants) {
      const res = validateSuggestionDetailed({
        activeProject: variant.activeProject,
        request: variant.request,
        suggestion: variant.suggestion,
        maskedText: variant.maskedText,
        ...(variant.maskMap !== undefined ? { maskMap: variant.maskMap } : {}),
      });
      expect(res.valid, `variant "${variant.id}" should fail`).toBe(false);
      expect(res.reason, `variant "${variant.id}" reason`).toBe(
        variant.expectedReason,
      );
    }
  });

  it('AT08: editing accepted Banner images 2 -> 10 without new evidence reopens it as Pending / Unclear and removes it from Accepted Deliverables Checklist while keeping Website build Accepted', async () => {
    const user = userEvent.setup({ delay: null });
    const fetchSpy = vi.spyOn(globalThis, 'fetch');

    const inputText = 'Build a modern website. Please find two banner images.';

    render(
      <App
        adapters={{
          ...UNAVAILABLE_TEAM_ADAPTERS,
          analysis: analysisAdapter,
        }}
      />,
    );

    await user.click(screen.getAllByRole('button', { name: /create a brief/i })[0]!);
    fireEvent.change(screen.getByLabelText(/client message/i), {
      target: { value: inputText },
    });
    await user.click(screen.getByRole('button', { name: /review request/i }));

    // Accept BOTH Website build and Banner images
    const websiteCard = findCardMatching(/website build/i);
    await user.click(
      within(websiteCard).getByRole('button', {
        name: /^accept\s+website build$/i,
      }),
    );

    const bannerCard = findCardMatching(/banner images/i);
    await user.click(
      within(bannerCard).getByRole('button', {
        name: /^accept\s+banner images$/i,
      }),
    );

    // Verify both appear in Outputs -> Deliverables checklist before edit
    await user.click(screen.getByRole('button', { name: /4\s*outputs/i }));
    await user.click(screen.getByRole('tab', { name: /deliverables checklist/i }));
    const checklistBefore = (
      screen.getByLabelText(/deliverables checklist/i) as HTMLTextAreaElement
    ).value;
    expect(checklistBefore).toMatch(/Website build/i);
    expect(checklistBefore).toMatch(/Banner images/i);

    // Return to Review and edit Banner images from 2 -> 10 without new evidence (material change stays checked)
    await user.click(screen.getByRole('button', { name: /2\s*review/i }));
    const bannerCardToEdit = findCardMatching(/banner images/i);
    await user.click(within(bannerCardToEdit).getByRole('button', { name: /^edit$/i }));

    const valueInput = within(bannerCardToEdit).getByLabelText(/details/i);
    fireEvent.change(valueInput, { target: { value: '10 banner images requested' } });

    const statusSelect = within(bannerCardToEdit).getByLabelText(/evidence status/i);
    await user.selectOptions(statusSelect, 'Unclear');

    const materialCheckbox = within(bannerCardToEdit).getByRole('checkbox');
    expect(materialCheckbox).toBeChecked();

    await user.click(within(bannerCardToEdit).getByRole('button', { name: /save changes/i }));

    // Banner images must reopen as Pending / Unclear with prior value recorded
    const bannerCardAfter = findCardMatching(/banner images/i);
    expect(bannerCardAfter.textContent).toMatch(/pending/i);
    expect(bannerCardAfter.textContent).toMatch(/previous value:/i);
    expect(bannerCardAfter.textContent).toMatch(/unclear/i);

    // Website build stays Accepted
    const websiteCardAfter = findCardMatching(/website build/i);
    expect(
      within(websiteCardAfter).getByRole('button', {
        name: /accepted\s+website build/i,
      }),
    ).toHaveAttribute('aria-pressed', 'true');

    // Outputs -> Deliverables checklist must drop Banner images while keeping Website build
    await user.click(screen.getByRole('button', { name: /4\s*outputs/i }));
    await user.click(screen.getByRole('tab', { name: /deliverables checklist/i }));
    const checklistAfter = (
      screen.getByLabelText(/deliverables checklist/i) as HTMLTextAreaElement
    ).value;
    expect(checklistAfter).toMatch(/Website build/i);
    expect(checklistAfter).not.toMatch(/Banner images/i);

    expect(fetchSpy).not.toHaveBeenCalled();
  });

  // Fixed in reducer.ts (EDIT_FINDING auto-downgrades material edits without new evidence to Unclear while preserving Missing).
  it('AT08: material edit without manually changing Evidence status auto-downgrades to Unclear, keeps Missing as Missing, and drops only the edited item from Accepted Deliverables Checklist', async () => {
    const user = userEvent.setup({ delay: null });
    const inputText = 'Build a modern website. Please find two banner images.';

    render(
      <App
        adapters={{
          ...UNAVAILABLE_TEAM_ADAPTERS,
          analysis: analysisAdapter,
        }}
      />,
    );

    await user.click(screen.getAllByRole('button', { name: /create a brief/i })[0]!);
    fireEvent.change(screen.getByLabelText(/client message/i), {
      target: { value: inputText },
    });
    await user.click(screen.getByRole('button', { name: /review request/i }));

    // Accept both Website build and Banner images
    const websiteCard = findCardMatching(/website build/i);
    await user.click(
      within(websiteCard).getByRole('button', {
        name: /^accept\s+website build$/i,
      }),
    );

    const bannerCard = findCardMatching(/banner images/i);
    await user.click(
      within(bannerCard).getByRole('button', {
        name: /^accept\s+banner images$/i,
      }),
    );

    const bannerCardToEdit = findCardMatching(/banner images/i);
    await user.click(within(bannerCardToEdit).getByRole('button', { name: /^edit$/i }));

    const valueInput = within(bannerCardToEdit).getByLabelText(/details/i);
    fireEvent.change(valueInput, { target: { value: '10 banner images requested' } });

    const materialCheckbox = within(bannerCardToEdit).getByRole('checkbox');
    expect(materialCheckbox).toBeChecked();

    await user.click(within(bannerCardToEdit).getByRole('button', { name: /save changes/i }));

    const bannerCardAfter = findCardMatching(/banner images/i);
    expect(bannerCardAfter.textContent).toMatch(/pending/i);
    expect(bannerCardAfter.textContent).toMatch(/unclear/i);
    expect(bannerCardAfter.textContent).toMatch(/previous value:/i);
    expect(bannerCardAfter.querySelector('.status-badge--confirmed')).toBeNull();
    expect(bannerCardAfter.querySelector('.status-badge--unclear')).not.toBeNull();
    expect(bannerCardAfter.querySelector('.status-badge--pending')).not.toBeNull();

    // Unrelated Website build remains Accepted
    const websiteCardAfter = findCardMatching(/website build/i);
    expect(
      within(websiteCardAfter).getByRole('button', {
        name: /accepted\s+website build/i,
      }),
    ).toHaveAttribute('aria-pressed', 'true');

    // Editing a Missing finding with isMaterialChange: true keeps Missing (never flips to Unclear)
    const budgetCardToEdit = findCardMatching(/budget/i);
    expect(budgetCardToEdit.querySelector('.status-badge--missing')).not.toBeNull();
    await user.click(within(budgetCardToEdit).getByRole('button', { name: /^edit$/i }));
    fireEvent.change(within(budgetCardToEdit).getByLabelText(/details/i), {
      target: { value: 'Budget still not stated' },
    });
    const budgetMaterialCheckbox = within(budgetCardToEdit).getByRole('checkbox');
    expect(budgetMaterialCheckbox).toBeChecked();
    await user.click(within(budgetCardToEdit).getByRole('button', { name: /save changes/i }));

    const budgetCardAfter = findCardMatching(/budget/i);
    expect(budgetCardAfter.querySelector('.status-badge--missing')).not.toBeNull();
    expect(budgetCardAfter.querySelector('.status-badge--unclear')).toBeNull();
    expect(budgetCardAfter.querySelector('.status-badge--confirmed')).toBeNull();

    // Banner images is removed from Accepted Deliverables Checklist while Website build stays
    await user.click(screen.getByRole('button', { name: /4\s*outputs/i }));
    await user.click(screen.getByRole('tab', { name: /deliverables checklist/i }));
    const checklistAfter = (
      screen.getByLabelText(/deliverables checklist/i) as HTMLTextAreaElement
    ).value;
    expect(checklistAfter).toMatch(/Website build/i);
    expect(checklistAfter).not.toMatch(/Banner images/i);
  });

  it('AT09 / DEV-06: DEV-02 request -> accept Website pages -> mark sent -> reply with sign-in orders -> shows access conflict and order scope while Website pages stays Accepted', async () => {
    const user = userEvent.setup({ delay: null });
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const writeTextMock = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: writeTextMock,
      },
    });

    const dev02Request = 'Build five pages. No login at launch.';
    const dev06Reply = 'Customers should sign in to see orders.';

    render(
      <App
        adapters={{
          ...UNAVAILABLE_TEAM_ADAPTERS,
          analysis: analysisAdapter,
        }}
      />,
    );

    await user.click(screen.getAllByRole('button', { name: /create a brief/i })[0]!);
    fireEvent.change(screen.getByLabelText(/client message/i), {
      target: { value: dev02Request },
    });
    await user.click(screen.getByRole('button', { name: /review request/i }));

    // Login exclusion cannot be accepted
    const loginCard = findCardMatching(/login/i);
    expect(loginCard.textContent).toMatch(/excluded/i);
    expect(
      within(loginCard).queryByRole('button', { name: /^accept\b/i }),
    ).not.toBeInTheDocument();

    // Accept Website pages
    const pagesCard = findCardMatching(/website pages/i);
    const acceptPagesBtn = within(pagesCard).getByRole('button', {
      name: /^accept\s+website pages$/i,
    });
    await user.click(acceptPagesBtn);
    expect(acceptPagesBtn).toHaveAttribute('aria-pressed', 'true');

    // Step 4: Outputs -> copy brief -> mark sent via confirmation dialog
    await user.click(screen.getByRole('button', { name: /4\s*outputs/i }));
    await user.click(screen.getByRole('button', { name: /copy text/i }));
    expect(writeTextMock).toHaveBeenCalledTimes(1);
    expect(screen.getByText(/copied the exact preview/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /mark brief as sent/i }));
    await user.click(
      within(screen.getByRole('dialog')).getByRole('button', {
        name: /mark as sent/i,
      }),
    );
    expect(screen.queryByText(/not marked sent yet/i)).not.toBeInTheDocument();

    // Step 5: Reply -> submit DEV-06 reply
    await user.click(screen.getByRole('button', { name: /5\s*reply/i }));
    fireEvent.change(screen.getByLabelText(/client reply/i), {
      target: { value: dev06Reply },
    });
    await user.click(
      screen.getByRole('button', { name: /save reply for review/i }),
    );

    const compareTable = screen.getByRole('table');
    const tableText = compareTable.textContent ?? '';
    expect(tableText).toMatch(/login|sign-in|access/i);
    expect(tableText).toMatch(/conflict/i);
    expect(tableText).toMatch(/excluded:\s*login\/accounts/i);
    expect(tableText).toMatch(/customers should sign in to see orders\./i);
    expect(tableText).toMatch(/order/i);

    // Return to Review step and verify Website pages REMAINS Accepted
    await user.click(screen.getByRole('button', { name: /2\s*review/i }));
    const pagesCardAfter = findCardMatching(/website pages/i);
    expect(
      within(pagesCardAfter).getByRole('button', {
        name: /accepted\s+website pages/i,
      }),
    ).toHaveAttribute('aria-pressed', 'true');

    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
