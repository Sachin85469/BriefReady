import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MAX_REQUEST_LENGTH, SAMPLE_REQUEST_TEXT } from '../contracts';
import { UNAVAILABLE_TEAM_ADAPTERS } from '../app/integration/adapters';
import { LANGUAGE_STORAGE_KEY } from '../app/i18n';
import { App } from '../app/App';

describe('BriefReady refined UI1 frontend', () => {
  beforeEach(() => {
    window.localStorage.clear();
    document.documentElement.lang = 'en';
  });

  afterEach(() => {
    vi.restoreAllMocks();
    cleanup();
  });

  it('renders clean English copy, simplified nav, handwritten wordmark and zero developer jargon', () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const { container } = render(<App />);

    expect(
      screen.getByRole('heading', {
        level: 1,
        name: /know what to build\s*before you quote\./i,
      })
    ).toBeInTheDocument();

    const primaryNav = screen.getByRole('navigation', { name: /primary/i });
    expect(
      within(primaryNav).getByRole('button', { name: /how it works/i })
    ).toBeInTheDocument();
    expect(
      within(primaryNav).getByRole('button', { name: /examples/i })
    ).toBeInTheDocument();

    // Custom SVG wordmark present (no square document box label duplication)
    expect(screen.getAllByRole('img', { name: 'BriefReady' }).length).toBeGreaterThanOrEqual(1);

    // Zero developer jargon or Instrument Serif / removed phrases
    const text = container.textContent ?? '';
    expect(text).not.toMatch(/\bF0[1-5]\b/);
    expect(text).not.toMatch(/\bUI[1-6]\b/);
    expect(text).not.toMatch(/UTF-16/i);
    expect(text).not.toMatch(/Scope Studio/i);
    expect(text).not.toMatch(/From scattered message/i);
    expect(text).not.toMatch(/BUILT FOR CAREFUL DECISIONS/i);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('switches languages between English, Hindi and Marathi and persists preference', async () => {
    const user = userEvent.setup();
    const { unmount } = render(<App />);

    // Open desktop language selector (first match) and switch to Hindi
    const langTrigger = screen.getAllByRole('button', { name: /language:/i })[0]!;
    await user.click(langTrigger);
    await user.click(screen.getByRole('menuitemradio', { name: 'हिंदी' }));

    expect(document.documentElement.lang).toBe('hi');
    expect(window.localStorage.getItem(LANGUAGE_STORAGE_KEY)).toBe('hi');
    expect(
      screen.getByRole('heading', { level: 1, name: /कोट देने से पहले जानें/i })
    ).toBeInTheDocument();

    // Switch to Marathi
    await user.click(screen.getAllByRole('button', { name: /भाषा:/i })[0]!);
    await user.click(screen.getByRole('menuitemradio', { name: 'मराठी' }));

    expect(document.documentElement.lang).toBe('mr');
    expect(window.localStorage.getItem(LANGUAGE_STORAGE_KEY)).toBe('mr');
    expect(
      screen.getByRole('heading', { level: 1, name: /कोट देण्यापूर्वी जाणून घ्या/i })
    ).toBeInTheDocument();

    // Remount and verify saved language persists
    unmount();
    render(<App />);
    expect(document.documentElement.lang).toBe('mr');
    expect(
      screen.getByRole('heading', { level: 1, name: /कोट देण्यापूर्वी जाणून घ्या/i })
    ).toBeInTheDocument();
  });

  it('preserves original client text and active draft when changing language', async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getAllByRole('button', { name: /create a brief/i })[0]!);
    const textarea = screen.getByLabelText(/client message/i) as HTMLTextAreaElement;
    const clientMsg = 'Build five pages for our bakery. No login at launch.';
    await user.type(textarea, clientMsg);

    // Switch to Hindi while editing
    await user.click(screen.getAllByRole('button', { name: /language:/i })[0]!);
    await user.click(screen.getByRole('menuitemradio', { name: 'हिंदी' }));

    // Heading localized, textarea value preserved verbatim, active draft NOT reset
    expect(
      screen.getByRole('heading', { level: 1, name: /क्लाइंट का संदेश पेस्ट करें/i })
    ).toBeInTheDocument();
    expect(
      (screen.getByLabelText(/क्लाइंट संदेश/i) as HTMLTextAreaElement).value
    ).toBe(clientMsg);
  });

  it('lets users select organised examples without fabricating findings for non-walkthrough examples', async () => {
    const user = userEvent.setup();
    render(<App adapters={UNAVAILABLE_TEAM_ADAPTERS} />);

    // Enter workspace and select Bakery website from desktop sidebar
    await user.click(screen.getByRole('button', { name: /^get started$/i }));
    const bakeryBtn = screen
      .getAllByRole('button', { name: /bakery website/i })[0]!;
    await user.click(bakeryBtn);

    const textarea = screen.getByLabelText(/client message/i) as HTMLTextAreaElement;
    expect(textarea.value).toMatch(/neighbourhood bakery/i);

    // Submitting bakery example shows honest unanalysed state — NO fake findings
    await user.click(screen.getByRole('button', { name: /review request/i }));
    expect(screen.getByRole('status')).toHaveTextContent(
      /your message is saved in this tab/i
    );
    expect(
      screen.queryByRole('heading', { name: /website build/i })
    ).not.toBeInTheDocument();
  });

  it('protects active drafts with confirmation before replacing with an example or clearing', async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByRole('button', { name: /^get started$/i }));
    const textarea = screen.getByLabelText(/client message/i) as HTMLTextAreaElement;
    await user.type(textarea, 'Need a custom pricing page by May.');

    // Selecting an example prompts first; Keep my draft preserves user text
    const bakeryBtn = screen
      .getAllByRole('button', { name: /bakery website/i })[0]!;
    await user.click(bakeryBtn);
    const replaceDialog = screen.getByRole('dialog');
    expect(
      within(replaceDialog).getByRole('heading', {
        name: /replace your current draft/i,
      })
    ).toBeInTheDocument();
    const keepBtn = within(replaceDialog).getByRole('button', {
      name: /keep my draft/i,
    });
    expect(keepBtn).toHaveFocus();
    await user.click(keepBtn);
    expect(textarea.value).toBe('Need a custom pricing page by May.');

    // Clear draft confirmed resets textarea
    await user.click(screen.getByRole('button', { name: /^clear$/i }));
    const clearDialog = screen.getByRole('dialog');
    await user.click(
      within(clearDialog).getByRole('button', { name: /clear draft/i })
    );
    expect(textarea.value).toBe('');
  });

  it('supports mobile menu Escape dismissal, AT02 validation and documented walkthrough flow', async () => {
    const user = userEvent.setup();
    render(<App adapters={UNAVAILABLE_TEAM_ADAPTERS} />);

    // Mobile drawer toggle + Escape focus return
    const menuBtn = screen.getByRole('button', { name: /open menu/i });
    await user.click(menuBtn);
    expect(menuBtn).toHaveAttribute('aria-expanded', 'true');
    await user.keyboard('{Escape}');
    expect(menuBtn).toHaveAttribute('aria-expanded', 'false');
    expect(menuBtn).toHaveFocus();

    // Open documented walkthrough example from hero demo
    await user.click(
      screen.getAllByRole('button', { name: /open example in workspace/i })[0]!
    );
    expect(
      screen.getByRole('heading', { level: 1, name: /review the requirements/i })
    ).toBeInTheDocument();

    // Accept Website build via keyboard, verify exclusion and missing invariants
    const acceptBtn = screen.getByRole('button', { name: /accept website build/i });
    acceptBtn.focus();
    await user.keyboard('{Enter}');
    expect(
      screen.getByRole('button', { name: /accepted website build/i })
    ).toHaveAttribute('aria-pressed', 'true');

    const loginCard = screen
      .getByRole('heading', { name: /launch login/i })
      .closest('li')!;
    expect(within(loginCard).getByText('Excluded')).toBeInTheDocument();
    expect(
      within(loginCard).queryByRole('button', { name: /accept/i })
    ).not.toBeInTheDocument();

    const budgetCard = screen
      .getByRole('heading', { name: /project budget/i })
      .closest('li')!;
    expect(within(budgetCard).getByText(/no supporting quote/i)).toBeInTheDocument();
    expect(budgetCard.querySelector('blockquote')).toBeNull();

    // Verify original message carried into Brief summary
    await user.click(
      screen.getByRole('button', { name: /prepare your brief/i })
    );
    expect(screen.getByText(SAMPLE_REQUEST_TEXT)).toBeInTheDocument();

    // AT02 blank and oversized non-truncation check
    await user.click(screen.getByRole('button', { name: /start a new brief/i }));
    await user.click(
      within(screen.getByRole('dialog')).getByRole('button', {
        name: /clear draft/i,
      })
    );
    await user.click(screen.getByRole('button', { name: /review request/i }));
    const textarea = screen.getByLabelText(/client message/i) as HTMLTextAreaElement;
    expect(textarea).toHaveAttribute('aria-invalid', 'true');
    expect(textarea).toHaveFocus();

    const tooLong = 'z'.repeat(MAX_REQUEST_LENGTH + 15);
    await user.paste(tooLong);
    expect(textarea.value).toHaveLength(MAX_REQUEST_LENGTH + 15);
    await user.click(screen.getByRole('button', { name: /review request/i }));
    expect(screen.getByRole('alert')).toHaveTextContent(/nothing has been cut off/i);
  });
});
