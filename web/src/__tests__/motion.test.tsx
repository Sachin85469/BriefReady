import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { App } from '../app/App';

function mockMatchMedia(reduced: boolean) {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    configurable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: reduced && query.includes('prefers-reduced-motion: reduce'),
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  });
}

describe('Minimalist Cinematic Reveal motion system', () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
    mockMatchMedia(false);
    document.documentElement.lang = 'en';
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    cleanup();
  });

  it('plays the homepage entrance on every fresh load/remount, never replays on language change or workspace return', async () => {
    const scroll = vi.spyOn(window,'scrollTo').mockImplementation(()=>{});
    const user = userEvent.setup();
    const { container, unmount } = render(<App />);

    const shell = container.querySelector('.app-shell')!;
    expect(shell).toHaveAttribute('data-entrance', 'play');

    // Controls stay immediately usable during entrance
    expect(screen.getAllByRole('button', { name: /create a brief/i })[0]!).toBeEnabled();
    expect(screen.getByRole('button', { name: /watch it work/i })).toBeEnabled();

    // Switching languages does NOT bump entranceRunId
    const initialRun = shell.getAttribute('data-entrance-run');
    await user.click(screen.getAllByRole('button', { name: /language:/i })[0]!);
    await user.click(screen.getByRole('menuitemradio', { name: 'हिंदी' }));
    expect(shell.getAttribute('data-entrance-run')).toBe(initialRun);

    // Leaving for workspace ends entrance; returning does NOT replay it
    await user.click(screen.getAllByRole('button', { name: /ब्रीफ़ बनाएँ/i })[0]!);
    expect(shell).toHaveAttribute('data-entrance', 'done');
    await user.click(screen.getAllByRole('button', { name: 'BriefReady' })[0]!);
    expect(scroll).toHaveBeenCalledWith(expect.objectContaining({top:0}));
    expect(shell).toHaveAttribute('data-entrance', 'done');

    // Fresh page load / remount plays entrance again (no sessionStorage block)
    unmount();
    const reloaded = render(<App />);
    expect(reloaded.container.querySelector('.app-shell')).toHaveAttribute(
      'data-entrance',
      'play'
    );
  });

  it('replays the entrance on dev-only Ctrl+Shift+L without altering user language or state', async () => {
    vi.useFakeTimers();
    const { container } = render(<App />);
    const shell = container.querySelector('.app-shell')!;
    expect(shell).toHaveAttribute('data-entrance', 'play');

    act(() => {
      vi.advanceTimersByTime(4100);
    });
    expect(shell).toHaveAttribute('data-entrance', 'done');

    act(() => {
      window.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'L', ctrlKey: true, shiftKey: true })
      );
    });

    // Advance two animation frames for clean keyframe restart
    act(() => {
      vi.advanceTimersByTime(60);
    });
    expect(shell).toHaveAttribute('data-entrance', 'play');
    expect(Number(shell.getAttribute('data-entrance-run'))).toBeGreaterThanOrEqual(1);
  });

  it('skips entrance animation immediately when prefers-reduced-motion is reduce', () => {
    mockMatchMedia(true);
    const { container } = render(<App />);
    expect(container.querySelector('.app-shell')).toHaveAttribute(
      'data-entrance',
      'done'
    );
  });

  it('honours the saved reduced motion preference on the first render', () => {
    localStorage.setItem('briefready:preferences:v1', JSON.stringify({ reduced: true }));
    const { container } = render(<App />);
    expect(container.querySelector('.app-shell')).toHaveAttribute('data-entrance', 'done');
  });

  it('hands control to keyboard users immediately on the first Tab', async () => {
    const user = userEvent.setup();
    const { container } = render(<App />);
    const shell = container.querySelector('.app-shell')!;
    expect(shell).toHaveAttribute('data-entrance', 'play');
    await user.tab();
    expect(shell).toHaveAttribute('data-entrance', 'done');
    expect(document.activeElement).not.toBe(document.body);
  });

  it('jumps to the first missing item by keyboard without hiding evidence or animating reduced motion', async () => {
    mockMatchMedia(true);
    const user = userEvent.setup();
    const {container} = render(<App />);
    await user.click(screen.getAllByRole('button', {name:/create a brief/i})[0]!);
    await user.click(screen.getAllByRole('button', {name:/general website inquiry/i})[0]!);
    const missing = container.querySelector<HTMLElement>('.decision-card--missing')!;
    const jump = vi.fn();
    missing.scrollIntoView = jump;
    const index = container.querySelector<HTMLElement>('.review-index')!;
    within(index).getByRole('button', {name:/missing/i}).focus();
    await user.keyboard('{Enter}');
    expect(missing).toHaveFocus();
    expect(jump).toHaveBeenCalledWith({behavior:'instant',block:'nearest'});
    expect(container.querySelector('.decision-card--exclusion')).toBeVisible();
  });

  it('reveals below-the-fold sections immediately when IntersectionObserver is unavailable', () => {
    const { container } = render(<App />);
    expect(container.querySelector('#how-it-works')).toHaveAttribute(
      'data-phase',
      'idle'
    );
    expect(container.querySelector('#before-after')).toHaveAttribute(
      'data-phase',
      'idle'
    );
    expect(container.querySelector('#privacy')).toHaveAttribute(
      'data-anim',
      'settled'
    );
    expect(container.querySelector('#faq')).toBeInTheDocument();
    expect(
      container.querySelector('#faq button[aria-expanded="true"]')
    ).toBeInTheDocument();
  });

  it('tracks active tone and draws origin dot + tangent arrowhead when switching demo rows', async () => {
    const user = userEvent.setup();
    render(<App />);
    const demo = screen.getByLabelText(/interactive product walkthrough/i);
    const connector = demo.querySelector('.ed-doc__connector')!;
    expect(connector).toHaveAttribute('data-tone', 'unclear');
    expect(connector.querySelector('circle.ink-dot')).not.toBeNull();
    expect(connector.querySelector('path.ink-head-draw')).not.toBeNull();

    await user.click(within(demo).getByRole('button', { name: /website build/i }));
    expect(connector).toHaveAttribute('data-tone', 'confirmed');
    expect(connector).toHaveClass('has-selection');

    await user.click(within(demo).getByRole('button', { name: /login \/ user accounts/i }));
    expect(connector).toHaveAttribute('data-tone', 'excluded');
  });

  it('supports Play, Pause, Resume and Replay controls on the continuous demo panel', async () => {
    const user = userEvent.setup();
    render(<App />);

    const demo = screen.getByLabelText(/interactive product walkthrough/i);
    await user.click(within(demo).getByRole('button', { name: /^play$/i }));
    expect(within(demo).getByRole('button', { name: /^pause$/i })).toBeInTheDocument();

    await user.click(within(demo).getByRole('button', { name: /^pause$/i }));
    expect(within(demo).getByRole('button', { name: /^resume$/i })).toBeInTheDocument();

    await user.click(within(demo).getByRole('button', { name: /^resume$/i }));
    expect(within(demo).getByRole('button', { name: /^pause$/i })).toBeInTheDocument();

    await user.click(within(demo).getByRole('button', { name: /replay/i }));
    expect(within(demo).getByRole('button', { name: /^pause$/i })).toBeInTheDocument();

    await user.click(within(demo).getByRole('tab', { name: /highlights/i }));
    expect(within(demo).getByRole('tab', { name: /highlights/i })).toHaveAttribute(
      'aria-selected',
      'true'
    );
    expect(within(demo).getByRole('button', { name: /^play$/i })).toBeInTheDocument();
  });

  it('moves through the demo stages by keyboard and wraps without leaving the tabs', async () => {
    const user = userEvent.setup();
    const {container} = render(<App />);
    const tabs = within(container.querySelector<HTMLElement>('#product-demo')!).getAllByRole('tab');
    expect(tabs.map(tab => tab.tabIndex)).toEqual([-1, -1, 0]);
    tabs[2]!.focus();
    for (const [key, index] of [['ArrowRight',0],['ArrowLeft',2],['Home',0],['ArrowRight',1],['End',2]] as const) {
      await user.keyboard('{' + key + '}');
      expect(tabs[index]).toHaveFocus();
      expect(tabs[index]).toHaveAttribute('aria-selected','true');
      expect(tabs.filter(tab => tab.tabIndex === 0)).toEqual([tabs[index]]);
    }
  });

  it('settles the entrance after the selected finding is highlighted', () => {
    vi.useFakeTimers();
    const { container } = render(<App />);
    const shell = container.querySelector('.app-shell')!;
    expect(shell).toHaveAttribute('data-entrance', 'play');

    act(() => {
      vi.advanceTimersByTime(1250);
    });
    expect(shell).toHaveAttribute('data-entrance', 'play');
    act(() => {
      vi.advanceTimersByTime(1450);
    });
    expect(shell).toHaveAttribute('data-entrance', 'done');
  });

  it('replays hero accents only after full viewport exit and respects 5s cooldown and active demo guard', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-30T10:00:00Z'));

    const observers: Array<{
      target: Element | null;
      cb: IntersectionObserverCallback;
    }> = [];

    class MockIO {
      cb: IntersectionObserverCallback;
      target: Element | null = null;
      constructor(cb: IntersectionObserverCallback) {
        this.cb = cb;
      }
      observe = (el: Element) => {
        this.target = el;
        observers.push({ target: el, cb: this.cb });
      };
      unobserve = vi.fn();
      disconnect = vi.fn();
      takeRecords = () => [];
      root = null;
      rootMargin = '';
      thresholds = [];
    }

    const origIO = globalThis.IntersectionObserver;
    Object.defineProperty(globalThis, 'IntersectionObserver', {
      writable: true,
      configurable: true,
      value: MockIO,
    });

    try {
      const { container } = render(<App />);
      const hero = container.querySelector('.ed-hero')!;
      const how = container.querySelector('#how-it-works')!;
      const heroObs = observers.find((o) => o.target === hero)!;
      const howObs = observers.find((o) => o.target === how)!;

      const emit = (
        obs: { target: Element | null; cb: IntersectionObserverCallback },
        isIntersecting: boolean,
        ratio: number
      ) => {
        act(() => {
          obs.cb(
            [
              {
                target: obs.target!,
                isIntersecting,
                intersectionRatio: ratio,
              } as IntersectionObserverEntry,
            ],
            {} as IntersectionObserver
          );
        });
      };

      // Finish initial entrance
      act(() => {
        vi.advanceTimersByTime(4100);
      });
      expect(container.querySelector('.app-shell')).toHaveAttribute(
        'data-entrance',
        'done'
      );

      // Minor scroll (hero never fully leaves viewport) -> NO replay
      emit(heroObs, true, 0.1);
      emit(heroObs, true, 0.6);
      expect(hero).toHaveAttribute('data-hero-replay', 'idle');

      // Full exit + scroll back -> triggers accent-only replay
      emit(heroObs, false, 0);
      emit(heroObs, true, 0.5);
      expect(hero).toHaveAttribute('data-hero-replay', 'replay');

      // Settles cleanly back to idle after 1900ms
      act(() => {
        vi.advanceTimersByTime(1950);
      });
      expect(hero).toHaveAttribute('data-hero-replay', 'idle');

      // Immediate second exit + re-entry within 5s cooldown -> blocked
      emit(heroObs, false, 0);
      emit(heroObs, true, 0.5);
      expect(hero).toHaveAttribute('data-hero-replay', 'idle');

      // After 5s cooldown expires -> replays again
      act(() => {
        vi.advanceTimersByTime(5200);
      });
      emit(heroObs, false, 0);
      emit(heroObs, true, 0.5);
      expect(hero).toHaveAttribute('data-hero-replay', 'replay');

      // Below-the-fold How it works: idle -> step1 (0-2s) -> step2 (2-4s) -> step3 (4-6s) -> hold (6-9s) -> loop
      expect(how).toHaveAttribute('data-phase', 'idle');
      emit(howObs, true, 0.3);
      expect(how).toHaveAttribute('data-phase', 'step1');
      act(() => {
        vi.advanceTimersByTime(2000);
      });
      expect(how).toHaveAttribute('data-phase', 'step2');
      act(() => {
        vi.advanceTimersByTime(2000);
      });
      expect(how).toHaveAttribute('data-phase', 'step3');
      act(() => {
        vi.advanceTimersByTime(2000);
      });
      expect(how).toHaveAttribute('data-phase', 'hold');
      act(() => {
        vi.advanceTimersByTime(3000);
      });
      expect(how).toHaveAttribute('data-phase', 'step1');
      expect(how).toHaveAttribute('data-cycle', '2');
    } finally {
      Object.defineProperty(globalThis, 'IntersectionObserver', {
        writable: true,
        configurable: true,
        value: origIO,
      });
    }
  });
});
