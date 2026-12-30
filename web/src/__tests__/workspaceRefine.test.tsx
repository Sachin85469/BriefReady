import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../app/App';
import { DEFAULT_TEAM_ADAPTERS } from '../app/integration/liveAdapters';
import { OutputPreviewPanel } from '../app/components/OutputPreviewPanel';
import { LanguageProvider } from '../app/i18n';
import { createInitialState } from '../app/state/reducer';
import { buildSuppliedPreviewBundle } from '../app/data/devFixtures';

describe('Workspace refinement pass (Specifications 02–09)', () => {
  beforeEach(() => {
    window.localStorage.clear();
    document.documentElement.lang = 'en';
    Element.prototype.scrollIntoView = vi.fn();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    cleanup();
  });

  it('renders numbered examples 01..09 with trailing arrows in the Request workspace', () => {
    render(<App />);
    fireEvent.click(screen.getAllByRole('button', { name: /create a brief/i })[0]!);

    const list = document.querySelector('.workspace-main ul.example-list') as HTMLElement;
    expect(list).toBeTruthy();
    const nums = Array.from(list.querySelectorAll('.example-item-num')).map((el) => el.textContent);
    expect(nums).toEqual(['01', '02', '03', '04', '05', '06', '07', '08', '09']);
    const arrows = list.querySelectorAll('.example-item-arrow');
    expect(arrows.length).toBe(9);
  });

  it('renders Review mobile Questions jump button and flat Brief stats strip separate from question count', () => {
    render(<App />);
    fireEvent.click(screen.getAllByRole('button', { name: /create a brief/i })[0]!);

    // Load Bakery example, submit for review, and navigate to Review
    const list = document.querySelector('.workspace-main ul.example-list') as HTMLElement;
    const buttons = within(list).getAllByRole('button');
    fireEvent.click(buttons[1]!);
    fireEvent.click(document.querySelector('.workspace-main button[type="submit"]') as HTMLElement);

    const mobileJumps = document.querySelector('.mobile-review-jumps') as HTMLElement;
    expect(mobileJumps).toBeTruthy();
    const qJump = within(mobileJumps).getByRole('button', { name: /client questions/i });
    fireEvent.click(qJump);
    expect(Element.prototype.scrollIntoView).toHaveBeenCalled();

    // Navigate to Brief and verify flat stats strip
    const stepper = document.querySelector('.stepper') as HTMLElement;
    fireEvent.click(within(stepper).getByRole('button', { name: /brief/i }));
    const strip = document.querySelector('.brief-stats-strip') as HTMLElement;
    expect(strip).toBeTruthy();
    const stats = strip.querySelectorAll('.brief-stat');
    expect(stats.length).toBe(4);
    expect(strip.textContent).toMatch(/accepted deliverables/i);
    expect(strip.textContent).toMatch(/excluded from launch/i);
    expect(strip.textContent).toMatch(/missing details/i);
    expect(strip.textContent).toMatch(/client agreement/i);
    expect(strip.textContent).toMatch(/unverified/i);

    // Two-column 52/48 split exists
    expect(document.querySelector('.brief-split-52-48')).toBeTruthy();
  });

  it('keeps Output reading paper heading outside verbatim textarea and auto-resets non-brief copied status after 1800ms', async () => {
    vi.useFakeTimers();
    const state = createInitialState();
    const bundle = buildSuppliedPreviewBundle(state.project, []);
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    });

    render(
      <LanguageProvider>
        <OutputPreviewPanel
          project={state.project}
          bundle={{ ...bundle, checklist: 'ITEM A\nITEM B' }}
          lastCopyStatus="idle"
          onRecordBriefCopySuccess={vi.fn()}
          onSetCopyStatus={vi.fn()}
          onRequestMarkSent={vi.fn()}
        />
      </LanguageProvider>
    );

    const paper = document.querySelector('.output-paper-wrap') as HTMLElement;
    expect(paper).toBeTruthy();
    const title = paper.querySelector('.output-doc-title') as HTMLElement;
    const textarea = paper.querySelector('textarea#output-preview-textarea') as HTMLTextAreaElement;
    expect(title).toBeTruthy();
    expect(textarea).toBeTruthy();
    expect(textarea.value).not.toContain(title.textContent!);

    // Switch to checklist tab and copy
    fireEvent.click(screen.getByRole('tab', { name: /deliverables checklist/i }));
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /copy text/i }));
      await Promise.resolve();
    });

    expect(writeText).toHaveBeenCalledWith('ITEM A\nITEM B');
    expect(screen.getByText(/copied the exact preview/i)).toBeInTheDocument();

    // Auto-reset after 1800ms
    act(() => {
      vi.advanceTimersByTime(1850);
    });
    expect(screen.queryByText(/copied the exact preview/i)).not.toBeInTheDocument();
  });

  it('renders Privacy 55/45 split grid with external consent unchecked by default', () => {
    render(<App />);
    fireEvent.click(screen.getAllByRole('button', { name: /create a brief/i })[0]!);

    const stepper = document.querySelector('.stepper') as HTMLElement;
    fireEvent.click(within(stepper).getByRole('button', { name: /privacy/i }));

    expect(document.querySelector('.privacy-split-grid')).toBeTruthy();
    const consent = screen.getByRole('checkbox');
    expect(consent).not.toBeChecked();
    expect(DEFAULT_TEAM_ADAPTERS.recovery.available).toBe(true);
    expect(document.querySelectorAll('.privacy-file-block').length).toBe(2);
  });
});
