import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { App } from '../app/App';
import { DEFAULT_TEAM_ADAPTERS } from '../app/integration/liveAdapters';
import { analyzeRequest, compareReply, indexSource } from '../analysis';
import type { Project, Source } from '../contracts';
import { questionBank } from '../questions/questionBank';
import { questionsAdapter } from '../questions/adapter';

const WALKTHROUGH_REQUEST =
  'We need a modern site quickly. Maybe add payments later. We have some photos. Can you handle images? No login for launch.';

function getDecisionCards(): HTMLElement[] {
  return screen
    .queryAllByRole('listitem')
    .filter((el) => el.classList.contains('decision-card'));
}

function findDecisionCard(pattern: RegExp): HTMLElement {
  const card = getDecisionCards().find((el) =>
    pattern.test(el.textContent ?? '')
  );
  if (!card) {
    throw new Error(`No decision card matched ${pattern}`);
  }
  return card;
}

describe('Q5 audit regression checks (all 12 reported items)', () => {
  const originalScrollIntoView = Element.prototype.scrollIntoView;

  beforeEach(() => {
    window.localStorage.clear();
    document.documentElement.lang = 'en';
    Element.prototype.scrollIntoView = vi.fn();
  });

  afterEach(() => {
    if (originalScrollIntoView) {
      Element.prototype.scrollIntoView = originalScrollIntoView;
    }
    vi.restoreAllMocks();
    cleanup();
  });

  it('Sachin #4: groups walkthrough R3 sentences under shared displayLabel R3 while keeping unique clauseIds', () => {
    const src: Source = {
      sourceId: 'src-labels',
      kind: 'request',
      sourceRevision: 1,
      originalText: WALKTHROUGH_REQUEST,
    };
    const { clauses } = indexSource(src);
    expect(clauses.map((c) => c.displayLabel)).toEqual([
      'R1',
      'R2',
      'R3',
      'R3',
      'R4',
    ]);
    expect(new Set(clauses.map((c) => c.clauseId)).size).toBe(5);
  });

  it('Sachin #1: extracts store, bare budget 20000, booking, and contact form', () => {
    const src: Source = {
      sourceId: 'src-store',
      kind: 'request',
      sourceRevision: 1,
      originalText: 'We need a store with booking and a contact form. Budget 20000.',
    };
    const result = analyzeRequest(src);
    expect(result.findings.some((f) => f.subject === 'Website build')).toBe(true);
    expect(result.findings.some((f) => /booking/i.test(f.subject))).toBe(true);
    expect(result.findings.some((f) => /contact form/i.test(f.subject))).toBe(true);
    const budget = result.findings.find(
      (f) => f.field === 'budget' && f.evidenceStatus === 'Confirmed'
    );
    expect(budget).toBeDefined();
    expect(budget?.value).toBe('20000');
    expect(budget?.evidence[0]?.quote).toBe('20000');
  });

  it('Sachin #2: captures tentative blog reply as Unclear later item without bogus conflict', () => {
    const req: Source = {
      sourceId: 'src-req-blog',
      kind: 'request',
      sourceRevision: 1,
      originalText: WALKTHROUGH_REQUEST,
    };
    const initial = analyzeRequest(req);
    const project: Project = {
      projectId: 'proj-blog',
      draftRevision: 1,
      activeRequest: req,
      clauses: initial.clauses,
      reply: null,
      findings: initial.findings,
      openDecisions: initial.openDecisions,
      decisions: {},
      questions: [],
      lastCopy: null,
      sentCopy: null,
    };
    const reply: Source = {
      sourceId: 'src-rep-blog',
      kind: 'reply',
      sourceRevision: 1,
      originalText: 'Maybe add a blog later.',
    };
    const diff = compareReply({
      sentSnapshot: null,
      currentProject: project,
      reply,
    });
    const blogFinding = diff.findings.find((f) => /blog/i.test(f.subject));
    expect(blogFinding).toBeDefined();
    expect(blogFinding?.evidenceStatus).toBe('Unclear');
    expect(blogFinding?.release).toBe('later');
    expect(
      diff.changes.some((c) => /blog/i.test(c.subject) && c.kind === 'added')
    ).toBe(true);
    expect(diff.changes.some((c) => c.kind === 'conflict')).toBe(false);
    expect(
      diff.openDecisions.some((d) => /blog/i.test(d.subject))
    ).toBe(false);
  });

  it('Sachin #3: extracts full purpose phrase without truncation and recognizes booking exclusions', () => {
    const src: Source = {
      sourceId: 'src-purpose',
      kind: 'request',
      sourceRevision: 1,
      originalText:
        'Build a 5-page bakery site for local customers to browse menus and order cakes. No booking for now.',
    };
    const res = analyzeRequest(src);
    const purpose = res.findings.find(
      (f) => f.field === 'purpose' && f.evidenceStatus === 'Confirmed'
    );
    expect(purpose?.value).toBe(
      'for local customers to browse menus and order cakes'
    );
    const bookingExcl = res.findings.find(
      (f) => f.kind === 'exclusion' && /booking/i.test(f.subject)
    );
    expect(bookingExcl).toBeDefined();
    expect(bookingExcl?.release).toBe('launch');

    for (const phrase of [
      "We don't require booking.",
      'No need to add booking.',
      'Booking is not required.',
    ]) {
      const r = analyzeRequest({
        sourceId: 'src-excl',
        kind: 'request',
        sourceRevision: 1,
        originalText: `Build a website. ${phrase}`,
      });
      expect(
        r.findings.some(
          (f) => f.kind === 'exclusion' && /booking/i.test(f.subject)
        ),
        phrase
      ).toBe(true);
    }
  });

  it('Sachin #5 & Kalpak #1: flags launchScope Missing when pages/features omitted and combines into joint launch wording', () => {
    const src: Source = {
      sourceId: 'src-launch',
      kind: 'request',
      sourceRevision: 1,
      originalText: WALKTHROUGH_REQUEST,
    };
    const res = analyzeRequest(src);
    expect(
      res.findings.some(
        (f) => f.field === 'launchScope' && f.evidenceStatus === 'Missing'
      )
    ).toBe(true);
    const questions = questionsAdapter.reconcileQuestions({
      openDecisions: res.openDecisions,
      existingQuestions: [],
      draftRevision: 1,
    });
    expect(questions.slice(0, 3).map((q) => q.wording)).toEqual([
      questionBank.purpose.wording,
      questionBank.launch.wording,
      questionBank.images.wording,
    ]);
  });

  it('Khushi #1, #2, #3, #4 + Sachin #4 UI: unified banner acceptance/checklist, reply quote highlight, clause labels, focus move, and mobile table data-labels', async () => {
    const user = userEvent.setup({ delay: null });
    render(<App adapters={DEFAULT_TEAM_ADAPTERS} />);

    // Open walkthrough request
    await user.click(
      screen.getAllByRole('button', { name: /create a brief/i })[0]!
    );
    fireEvent.change(screen.getByLabelText(/client message/i), {
      target: { value: WALKTHROUGH_REQUEST },
    });
    await user.click(screen.getByRole('button', { name: /review request/i }));

    // Sachin #4: visible R1, R2, R3, R3, R4 clause badges
    const labels = [...document.querySelectorAll('.clause-row__label')].map(
      (el) => el.textContent
    );
    expect(labels).toEqual(['R1', 'R2', 'R3', 'R3', 'R4']);

    // Khushi #3: QuestionPanel finding link moves DOM focus to decision card
    const purposeViewBtn = screen.getAllByRole('button', {
      name: /view finding .+, for purpose and users/i,
    })[0]!;
    await user.click(purposeViewBtn);
    expect(document.activeElement?.classList.contains('decision-card')).toBe(
      true
    );

    // Accept Website build and submit walkthrough reply with two banner images
    await user.click(
      within(findDecisionCard(/website build/i)).getByRole('button', {
        name: /^accept\s+website build$/i,
      })
    );
    await user.click(screen.getByRole('button', { name: /5\s*reply/i }));
    fireEvent.change(screen.getByLabelText(/client reply/i), {
      target: {
        value:
          'We’ll send the product shots. Please find two banner images. Customers should sign in to see their orders.',
      },
    });
    await user.click(
      screen.getByRole('button', { name: /save reply for review/i })
    );

    // Khushi #4: reply table cells have data-label attributes for mobile stacking
    const table = screen.getByRole('table');
    const dataLabels = [...table.querySelectorAll('tbody tr:first-child td')].map(
      (td) => td.getAttribute('data-label')
    );
    expect(dataLabels.every((l) => Boolean(l && l.length > 0))).toBe(true);

    // Return to Review: reply block & A1..A3 labels rendered, reply quote highlighted!
    await user.click(screen.getByRole('button', { name: /2\s*review/i }));
    const replyLabels = [
      ...document.querySelectorAll('.reply-source-block .clause-row__label'),
    ].map((el) => el.textContent);
    expect(replyLabels).toEqual(['A1', 'A2', 'A3']);

    const bannerCard = findDecisionCard(/banner images/i);
    await user.click(
      within(bannerCard).getByRole('button', { name: /view in message/i })
    );
    const replyMark = document.querySelector(
      '.raw-message-view--reply mark.exact-highlight'
    );
    expect(replyMark).not.toBeNull();
    expect(replyMark?.textContent).toMatch(/banner images/i);

    // Khushi #1: accept banners -> edit 2 -> 10 unsupported -> Accept button hidden & removed from checklist
    await user.click(
      within(bannerCard).getByRole('button', { name: /^accept\s+banner images$/i })
    );
    const bannerToEdit = findDecisionCard(/banner images/i);
    await user.click(
      within(bannerToEdit).getByRole('button', { name: /^edit$/i })
    );
    fireEvent.change(within(bannerToEdit).getByLabelText(/details/i), {
      target: { value: '10 banner images requested' },
    });
    await user.click(
      within(bannerToEdit).getByRole('button', { name: /save changes/i })
    );

    const reopenedBanner = findDecisionCard(/banner images/i);
    expect(
      within(reopenedBanner).queryByRole('button', { name: /^accept\b/i })
    ).toBeNull();
    expect(reopenedBanner.textContent).toMatch(/matching client quote/i);

    // Restore supported value "2 banner images requested" + Confirmed -> re-accept -> appears on screen AND in checklist!
    await user.click(
      within(reopenedBanner).getByRole('button', { name: /^edit$/i })
    );
    fireEvent.change(within(reopenedBanner).getByLabelText(/details/i), {
      target: { value: '2 banner images requested' },
    });
    fireEvent.change(within(reopenedBanner).getByLabelText(/evidence status/i), {
      target: { value: 'Confirmed' },
    });
    await user.click(
      within(reopenedBanner).getByRole('button', { name: /save changes/i })
    );
    const restoredBanner = findDecisionCard(/banner images/i);
    await user.click(
      within(restoredBanner).getByRole('button', {
        name: /^accept\s+banner images$/i,
      })
    );
    expect(screen.getByText(/2 accepted/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /4\s*outputs/i }));
    await user.click(
      screen.getByRole('tab', { name: /deliverables checklist/i })
    );
    const checklist = (
      screen.getByLabelText(/deliverables checklist/i) as HTMLTextAreaElement
    ).value;
    expect(checklist).toMatch(/- \[x\] Website build/i);
    expect(checklist).toMatch(/- \[x\] Banner images/i);
  }, 25000);
});
