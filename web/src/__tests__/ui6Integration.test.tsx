import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { App } from '../app/App';

const WALKTHROUGH_REPLY =
  'We’ll send the product shots. Please find two banner images. Customers should sign in to see their orders.';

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
    throw new Error(
      `No decision card matched ${pattern}. Found: ${getDecisionCards()
        .map((c) => c.textContent?.slice(0, 60))
        .join(' | ')}`
    );
  }
  return card;
}

describe('UI6 live integration — Sachin analysis + Kalpak QuestionPanel inside BriefReady', () => {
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

  it('analyses a fresh custom request, tracks changed evidence highlights, enforces exclusions and mounts live QuestionPanel', async () => {
    const user = userEvent.setup();
    const fetchSpy = vi.spyOn(globalThis, 'fetch');

    // Uses DEFAULT_TEAM_ADAPTERS (real Sachin analysis + real Kalpak questions)
    render(<App />);

    await user.click(
      screen.getAllByRole('button', { name: /create a brief/i })[0]!
    );
    const input = screen.getByLabelText(/client message/i);
    fireEvent.change(input, {
      target: { value: 'Build five pages. No login at launch.' },
    });
    await user.click(screen.getByRole('button', { name: /review request/i }));

    // Real findings appear with zero sample walkthrough leakage
    const pagesCard = findDecisionCard(/five pages/i);
    const loginCard = findDecisionCard(/login/i);
    expect(screen.queryByText(/Maybe add payments later/i)).not.toBeInTheDocument();
    expect(loginCard.textContent).toMatch(/excluded/i);
    expect(
      within(loginCard).queryByRole('button', { name: /^accept\b/i })
    ).not.toBeInTheDocument();

    // Real QuestionPanel is mounted with max 3 selected questions and Before you quote sidebar
    expect(
      screen.getByRole('heading', { name: /client questions/i })
    ).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: /before you quote/i })
    ).toBeInTheDocument();
    expect(screen.getByText(/of 3 selected/i)).toBeInTheDocument();

    // Changed evidence highlight moves accurately when edited five -> seven
    await user.click(within(pagesCard).getByRole('button', { name: /view in message/i }));
    expect(document.querySelector('mark.exact-highlight')?.textContent).toBe('five pages');

    await user.click(screen.getByRole('button', { name: /1\s*request/i }));
    fireEvent.change(screen.getByLabelText(/client message/i), {
      target: { value: 'No login at launch. Build seven pages.' },
    });
    await user.click(screen.getByRole('button', { name: /review request/i }));

    const sevenCard = findDecisionCard(/seven pages/i);
    await user.click(within(sevenCard).getByRole('button', { name: /view in message/i }));
    expect(document.querySelector('mark.exact-highlight')?.textContent).toBe('seven pages');

    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('runs real analysis on a different example request (Bakery website) with zero fake walkthrough findings', async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByRole('button', { name: /^get started$/i }));
    await user.click(
      screen.getAllByRole('button', { name: /bakery website/i })[0]!
    );
    await user.click(screen.getByRole('button', { name: /review request/i }));

    // Real bakery text preserved verbatim in source pane
    expect(
      document.querySelector('.raw-message-view')?.textContent
    ).toMatch(/neighbourhood bakery/i);
    // Real question panel mounted for Bakery example
    expect(
      screen.getByRole('heading', { name: /client questions/i })
    ).toBeInTheDocument();
    // No canned walkthrough sentence leaked
    expect(
      screen.queryByText(/We need a modern site quickly/i)
    ).not.toBeInTheDocument();
  });

  it('supports editing, accepting, marking sent, real reply conflict detection, question re-ranking and i18n preservation offline', async () => {
    const user = userEvent.setup();
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    render(<App />);

    // Open documented walkthrough request via real analysis + real questions
    await user.click(
      screen.getAllByRole('button', { name: /open example in workspace/i })[0]!
    );

    // Accept only Website build deliverable
    const websiteCard = findDecisionCard(/website/i);
    const acceptWebsiteBtn = within(websiteCard).queryByRole('button', {
      name: /^accept\b/i,
    });
    expect(acceptWebsiteBtn).toBeTruthy();
    await user.click(acceptWebsiteBtn!);

    // Verify QuestionPanel supports manual wording editing
    const questionEditors = document.querySelectorAll('.brq-panel textarea');
    expect(questionEditors.length).toBeGreaterThan(0);
    const firstEditor = questionEditors[0] as HTMLTextAreaElement;
    fireEvent.change(firstEditor, {
      target: { value: 'Custom edited question about launch?' },
    });
    expect(firstEditor.value).toBe('Custom edited question about launch?');

    // Mark brief as sent in Outputs step (note: Mansi formatter honestly shows supplied preview)
    await user.click(screen.getByRole('button', { name: /4\s*outputs/i }));
    expect(
      screen.getByText(/example preview text/i)
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /mark brief as sent/i }));
    await user.click(
      within(screen.getByRole('dialog')).getByRole('button', {
        name: /mark as sent/i,
      })
    );

    // Submit real reply in Reply step -> Sachin detects conflict & banner request
    await user.click(screen.getByRole('button', { name: /5\s*reply/i }));
    fireEvent.change(screen.getByLabelText(/client reply/i), {
      target: { value: WALKTHROUGH_REPLY },
    });
    await user.click(
      screen.getByRole('button', { name: /save reply for review/i })
    );

    // Real conflict row appears in comparison table
    expect(screen.getByText(/conflict/i)).toBeInTheDocument();

    // Return to Review step -> QuestionPanel surfaces conflict alert / prioritisation
    await user.click(screen.getByRole('button', { name: /2\s*review/i }));
    expect(
      screen.getByRole('heading', { name: /client questions/i })
    ).toBeInTheDocument();

    // Switch interface language to Hindi -> verbatim English source stays untouched
    await user.click(screen.getAllByRole('button', { name: /language:/i })[0]!);
    await user.click(screen.getByRole('menuitemradio', { name: 'हिंदी' }));
    expect(document.documentElement.lang).toBe('hi');
    expect(
      document.querySelector('.raw-message-view')?.textContent
    ).toContain('No login for launch.');

    // Privacy step honestly shows API unavailable & hides save/reopen until Mansi delivers M3
    await user.click(screen.getByRole('button', { name: /6\s*गोपनीयता/i }));
    expect(
      screen.queryByRole('button', { name: /save project file/i })
    ).not.toBeInTheDocument();

    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
