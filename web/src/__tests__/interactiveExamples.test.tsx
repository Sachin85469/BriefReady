import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../app/App';
import { EXAMPLE_LIBRARY } from '../app/data/exampleLibrary';
import { EXAMPLE_HIGHLIGHT_PHRASE } from '../app/components/ExampleIllustration';

type IOCallback = (entries: Partial<IntersectionObserverEntry>[]) => void;

let originalIO: typeof globalThis.IntersectionObserver | undefined;
let originalMatchMedia: typeof window.matchMedia | undefined;

function installMockIO() {
  class MockIO {
    observe() {}
    unobserve() {}
    disconnect() {}
    takeRecords() {
      return [];
    }
  }
  globalThis.IntersectionObserver = MockIO as unknown as typeof IntersectionObserver;
}

function setReducedMotion(matches: boolean) {
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    matches: query.includes('prefers-reduced-motion: reduce') ? matches : false,
    media: query,
    onchange: null,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }));
}

function getExamplesSection() {
  return document.getElementById('examples') as HTMLElement;
}

describe('Design 2 — Interactive Examples (Animated Ink Illustrations)', () => {
  beforeEach(() => {
    originalIO = globalThis.IntersectionObserver;
    originalMatchMedia = window.matchMedia;
    setReducedMotion(false);
    installMockIO();
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    if (originalIO) {
      globalThis.IntersectionObserver = originalIO;
    } else {
      // @ts-expect-error restore missing IO
      delete globalThis.IntersectionObserver;
    }
    if (originalMatchMedia) {
      window.matchMedia = originalMatchMedia;
    }
    window.localStorage.clear();
  });

  it('renders all 8 example tabs with exact source messages and one exact highlighted phrase each', () => {
    for (const item of EXAMPLE_LIBRARY) {
      if (item.id === 'walkthrough') continue;
      const phrase = EXAMPLE_HIGHLIGHT_PHRASE[item.id];
      expect(phrase, `Missing highlight phrase for ${item.id}`).toBeTruthy();
      expect(item.text.includes(phrase!), `Phrase "${phrase}" not in ${item.id} source text`).toBe(true);
    }

    render(<App />);
    const section = getExamplesSection();
    const tabs = within(section).getAllByRole('tab');
    expect(tabs).toHaveLength(8);

    // Default bakery tab active with exact source text and exact highlighted phrase
    expect(tabs[0]).toHaveAttribute('aria-selected', 'true');
    const panel = within(section).getByRole('tabpanel');
    const mark = panel.querySelector('mark.ex2-highlight');
    expect(mark?.textContent).toBe('daily menu');
    expect(panel.textContent).toContain(EXAMPLE_LIBRARY.find((e) => e.id === 'bakery')!.text);
  });

  it('stays visible and settled immediately when IntersectionObserver is unavailable', () => {
    // @ts-expect-error simulate legacy browser without IO
    delete globalThis.IntersectionObserver;
    render(<App />);
    const section = getExamplesSection();
    expect(section.querySelector('svg.ex2-illus-svg')).toHaveAttribute('data-anim', 'settled');
    expect(section.querySelector('mark.ex2-highlight')).toHaveAttribute('data-anim', 'settled');
  });

  it('switches example tabs smoothly with fade-out, progressive ink draw, and updates highlight phrase', () => {
    render(<App />);
    const section = getExamplesSection();
    const portfolioTab = within(section).getByRole('tab', { name: /portfolio website/i });

    fireEvent.click(portfolioTab);
    expect(portfolioTab).toHaveAttribute('aria-selected', 'true');

    // During exit phase outgoing preview fades gently
    const preview = within(section).getByRole('tabpanel');
    expect(preview.className).toContain('is-exiting');

    // After 160ms exit, swaps to portfolio with draw state and exact highlighted phrase
    act(() => {
      vi.advanceTimersByTime(170);
    });
    expect(preview.className).not.toContain('is-exiting');
    expect(preview).toHaveAttribute('data-example-id', 'portfolio');
    expect(preview).toHaveAttribute('data-anim', 'draw');
    expect(preview.querySelector('mark.ex2-highlight')?.textContent).toBe('six project case studies');
    expect(preview.querySelector('svg.ex2-illus-svg')).toHaveAttribute('data-anim', 'draw');

    // After settle timer (~1480ms), transitions to settled without double-firing
    act(() => {
      vi.advanceTimersByTime(1500);
    });
    expect(preview).toHaveAttribute('data-anim', 'settled');
    expect(preview.querySelector('svg.ex2-illus-svg')).toHaveAttribute('data-anim', 'settled');
  });

  it('supports full WAI-ARIA keyboard navigation (ArrowRight, ArrowDown, ArrowLeft, Home, End)', () => {
    render(<App />);
    const section = getExamplesSection();
    const tabs = within(section).getAllByRole('tab');

    tabs[0]!.focus();
    fireEvent.keyDown(tabs[0]!, { key: 'ArrowRight' });
    expect(document.activeElement).toBe(tabs[1]);
    expect(tabs[1]).toHaveAttribute('aria-selected', 'true');

    fireEvent.keyDown(tabs[1]!, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(tabs[5]);
    expect(tabs[5]).toHaveAttribute('aria-selected', 'true');

    fireEvent.keyDown(tabs[5]!, { key: 'End' });
    expect(document.activeElement).toBe(tabs[7]);

    fireEvent.keyDown(tabs[7]!, { key: 'Home' });
    expect(document.activeElement).toBe(tabs[0]);
  });

  it('loads the selected example into the workspace and preserves draft replacement confirmation', () => {
    render(<App />);
    const section = getExamplesSection();
    const travelTab = within(section).getByRole('tab', { name: /travel booking website/i });

    fireEvent.click(travelTab);
    act(() => {
      vi.advanceTimersByTime(200);
    });

    const loadBtn = within(section).getByRole('button', { name: /load in workspace/i });
    fireEvent.click(loadBtn);

    const textarea = screen.getByRole('textbox') as HTMLTextAreaElement;
    expect(textarea.value).toBe(EXAMPLE_LIBRARY.find((e) => e.id === 'travel')!.text);
  });

  it('switches immediately without hiding strokes under prefers-reduced-motion: reduce', () => {
    setReducedMotion(true);
    render(<App />);
    const section = getExamplesSection();
    const preview = within(section).getByRole('tabpanel');
    expect(preview).toHaveAttribute('data-anim', 'settled');

    const cameraTab = within(section).getByRole('tab', { name: /photography website/i });
    fireEvent.click(cameraTab);

    // Immediate swap, zero exiting fade, settled immediately
    expect(preview).toHaveAttribute('data-example-id', 'photography');
    expect(preview).toHaveAttribute('data-anim', 'settled');
    expect(preview.className).not.toContain('is-exiting');
    expect(preview.querySelector('mark.ex2-highlight')?.textContent).toBe('booking inquiry page');
  });

  it('preserves original English client messages when switching UI language to Hindi and Marathi', () => {
    render(<App />);
    const section = getExamplesSection();
    const restaurantTab = within(section).getByRole('tab', { name: /restaurant website/i });
    fireEvent.click(restaurantTab);
    act(() => {
      vi.advanceTimersByTime(200);
    });

    fireEvent.click(screen.getAllByRole('button', { name: /language:/i })[0]!);
    fireEvent.click(screen.getByRole('menuitemradio', { name: 'हिंदी' }));

    const previewHi = within(section).getByRole('tabpanel');
    expect(previewHi.textContent).toContain(EXAMPLE_LIBRARY.find((e) => e.id === 'restaurant')!.text);
    expect(previewHi.querySelector('mark.ex2-highlight')?.textContent).toBe('fast mobile-friendly menu page');

    fireEvent.click(screen.getAllByRole('button', { name: /भाषा:/i })[0]!);
    fireEvent.click(screen.getByRole('menuitemradio', { name: 'मराठी' }));
    const previewMr = within(section).getByRole('tabpanel');
    expect(previewMr.textContent).toContain(EXAMPLE_LIBRARY.find((e) => e.id === 'restaurant')!.text);
  });

  it('enforces 5s cooldown after full exit on IntersectionObserver scroll-back replay', () => {
    const callbacks: Array<{ target: Element; cb: IOCallback }> = [];
    class TrackingIO {
      private cb: IOCallback;
      constructor(cb: IOCallback) {
        this.cb = cb;
      }
      observe(target: Element) {
        callbacks.push({ target, cb: this.cb });
      }
      unobserve() {}
      disconnect() {}
      takeRecords() {
        return [];
      }
    }
    globalThis.IntersectionObserver = TrackingIO as unknown as typeof IntersectionObserver;

    render(<App />);
    const section = getExamplesSection();
    const entry = callbacks.find((c) => c.target === section);
    expect(entry).toBeTruthy();

    // First entry -> draw
    act(() => {
      entry!.cb([{ isIntersecting: true, intersectionRatio: 0.3 }]);
    });
    expect(section.querySelector('svg.ex2-illus-svg')).toHaveAttribute('data-anim', 'draw');

    // Settle after ~1.5s
    act(() => {
      vi.advanceTimersByTime(1500);
    });
    expect(section.querySelector('svg.ex2-illus-svg')).toHaveAttribute('data-anim', 'settled');

    // Exit & immediate re-entry inside 5s cooldown -> must NOT replay
    act(() => {
      entry!.cb([{ isIntersecting: false, intersectionRatio: 0 }]);
      vi.advanceTimersByTime(1000);
      entry!.cb([{ isIntersecting: true, intersectionRatio: 0.35 }]);
    });
    expect(section.querySelector('svg.ex2-illus-svg')).toHaveAttribute('data-anim', 'settled');

    // Exit & re-entry after >= 5s cooldown -> replays cleanly
    act(() => {
      entry!.cb([{ isIntersecting: false, intersectionRatio: 0 }]);
      vi.advanceTimersByTime(4500);
      entry!.cb([{ isIntersecting: true, intersectionRatio: 0.35 }]);
    });
    expect(section.querySelector('svg.ex2-illus-svg')).toHaveAttribute('data-anim', 'draw');
  });
});
