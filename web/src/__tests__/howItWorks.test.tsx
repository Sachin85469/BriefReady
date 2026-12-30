import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../app/App';

type IOCallback = (entries: Partial<IntersectionObserverEntry>[]) => void;

let originalIO: typeof globalThis.IntersectionObserver | undefined;
let originalMatchMedia: typeof window.matchMedia | undefined;
let originalHidden: PropertyDescriptor | undefined;

function installTrackingIO(callbacks: Array<{ target: Element; cb: IOCallback }>) {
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

function setDocumentHidden(hidden: boolean) {
  Object.defineProperty(document, 'hidden', {
    configurable: true,
    get: () => hidden,
  });
  act(() => {
    document.dispatchEvent(new Event('visibilitychange'));
  });
}

function getHowSection() {
  return document.getElementById('how-it-works') as HTMLElement;
}

describe('Design 3 — Continuous 9s Editorial Timeline (How BriefReady works)', () => {
  beforeEach(() => {
    originalIO = globalThis.IntersectionObserver;
    originalMatchMedia = window.matchMedia;
    originalHidden = Object.getOwnPropertyDescriptor(document, 'hidden');
    setReducedMotion(false);
    setDocumentHidden(false);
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
    if (originalHidden) {
      Object.defineProperty(document, 'hidden', originalHidden);
    }
    window.localStorage.clear();
  });

  it('renders three editorial rows with exact existing copy, serif numbers, annotations and SVG illustrations', () => {
    installTrackingIO([]);
    render(<App />);
    const section = getHowSection();
    const rows = within(section).getAllByRole('listitem');
    expect(rows).toHaveLength(3);

    expect(rows[0]!.textContent).toContain('01');
    expect(rows[0]!.textContent).toContain('01 · PASTE');
    expect(rows[0]!.textContent).toContain('keep original');
    expect(rows[0]!.textContent).toContain("Paste your client's request");
    expect(rows[0]!.textContent).toContain('Keep the original wording, punctuation and pauses intact.');
    expect(rows[0]!.querySelector('svg.ht-illus-svg')).toBeTruthy();

    expect(rows[1]!.textContent).toContain('02');
    expect(rows[1]!.textContent).toContain('02 · PROOFREAD');
    expect(rows[1]!.textContent).toContain('link evidence');
    expect(rows[1]!.textContent).toContain('Review the requirements');
    expect(rows[1]!.textContent).toContain('Link each requirement back to the exact phrase that supports it.');
    expect(rows[1]!.querySelector('svg.ht-illus-svg')).toBeTruthy();

    expect(rows[2]!.textContent).toContain('03');
    expect(rows[2]!.textContent).toContain('03 · AGREE');
    expect(rows[2]!.textContent).toContain('ready to quote');
    expect(rows[2]!.textContent).toContain('Prepare your brief');
    expect(rows[2]!.textContent).toContain('Review one concise summary before naming your price or timeline.');
    expect(rows[2]!.querySelector('svg.ht-illus-svg')).toBeTruthy();
  });

  it('runs the complete 9-second timeline loop (0-2 step1, 2-4 step2, 4-6 step3, 6-9 hold, restart cycle 2)', () => {
    const callbacks: Array<{ target: Element; cb: IOCallback }> = [];
    installTrackingIO(callbacks);
    render(<App />);

    const section = getHowSection();
    const entry = callbacks.find((c) => c.target === section)!;

    act(() => {
      entry.cb([{ isIntersecting: true, intersectionRatio: 0.3 }]);
    });
    expect(section).toHaveAttribute('data-phase', 'step1');
    expect(section).toHaveAttribute('data-cycle', '1');
    expect(section).toHaveAttribute('data-autoplay', 'running');

    // 2s -> Step 02
    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(section).toHaveAttribute('data-phase', 'step2');

    // 4s -> Step 03
    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(section).toHaveAttribute('data-phase', 'step3');

    // 6s -> Hold (all 3 done and visible)
    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(section).toHaveAttribute('data-phase', 'hold');
    const rows = within(section).getAllByRole('listitem');
    expect(rows[0]).toHaveAttribute('data-state', 'done');
    expect(rows[1]).toHaveAttribute('data-state', 'done');
    expect(rows[2]).toHaveAttribute('data-state', 'done');

    // 9s -> Cycle 2 restarts from Step 01
    act(() => {
      vi.advanceTimersByTime(3000);
    });
    expect(section).toHaveAttribute('data-phase', 'step1');
    expect(section).toHaveAttribute('data-cycle', '2');
  });

  it('pauses on viewport exit and hidden tab, preserving elapsed time, and keeps manual pause across scroll', () => {
    const callbacks: Array<{ target: Element; cb: IOCallback }> = [];
    installTrackingIO(callbacks);
    render(<App />);

    const section = getHowSection();
    const entry = callbacks.find((c) => c.target === section)!;
    const rows = within(section).getAllByRole('listitem');

    act(() => {
      entry.cb([{ isIntersecting: true, intersectionRatio: 0.3 }]);
    });
    act(() => {
      vi.advanceTimersByTime(1200);
    });
    expect(section).toHaveAttribute('data-phase', 'step1');

    // Leave viewport -> pauses with 800ms remaining in step1
    act(() => {
      entry.cb([{ isIntersecting: false, intersectionRatio: 0 }]);
    });
    act(() => {
      vi.advanceTimersByTime(5000);
    });
    expect(section).toHaveAttribute('data-autoplay', 'paused');
    expect(section).toHaveAttribute('data-phase', 'step1');

    // Return -> resumes with remaining ~800ms (advances to step2 at 800ms, NOT 2000ms)
    act(() => {
      entry.cb([{ isIntersecting: true, intersectionRatio: 0.3 }]);
    });
    act(() => {
      vi.advanceTimersByTime(850);
    });
    expect(section).toHaveAttribute('data-phase', 'step2');

    // Browser tab hidden -> pauses; visible -> resumes
    setDocumentHidden(true);
    expect(section).toHaveAttribute('data-autoplay', 'paused');
    act(() => {
      vi.advanceTimersByTime(4000);
    });
    expect(section).toHaveAttribute('data-phase', 'step2');
    setDocumentHidden(false);
    expect(section).toHaveAttribute('data-autoplay', 'running');

    // Manual pause persists after scrolling away & returning
    const pauseBtn = within(section).getByRole('button', { name: /pause workflow animation/i });
    fireEvent.click(pauseBtn);
    expect(section).toHaveAttribute('data-autoplay', 'paused');
    expect(pauseBtn).toHaveAttribute('aria-pressed', 'true');
    act(() => {
      entry.cb([{ isIntersecting: false, intersectionRatio: 0 }]);
      entry.cb([{ isIntersecting: true, intersectionRatio: 0.3 }]);
    });
    expect(section).toHaveAttribute('data-autoplay', 'paused');

    // Row stays interactive even when paused
    expect(rows[0]!.querySelector('svg.ht-illus-svg')).toBeTruthy();
  });

  it('disables automatic playback and displays complete static illustrations under prefers-reduced-motion: reduce', () => {
    setReducedMotion(true);
    const callbacks: Array<{ target: Element; cb: IOCallback }> = [];
    installTrackingIO(callbacks);
    render(<App />);

    const section = getHowSection();
    expect(section).toHaveAttribute('data-phase', 'static');
    expect(section).toHaveAttribute('data-autoplay', 'paused');
    const toggle = within(section).getByRole('button');
    expect(toggle).toBeDisabled();
    const rows = within(section).getAllByRole('listitem');
    expect(rows[0]).toHaveAttribute('data-state', 'done');
    expect(rows[1]).toHaveAttribute('data-state', 'done');
    expect(rows[2]).toHaveAttribute('data-state', 'done');
  });

  it('localises accessible Play/Pause labels for Hindi and Marathi without resetting timeline cycle', () => {
    const callbacks: Array<{ target: Element; cb: IOCallback }> = [];
    installTrackingIO(callbacks);
    render(<App />);

    const section = getHowSection();
    const entry = callbacks.find((c) => c.target === section)!;
    act(() => {
      entry.cb([{ isIntersecting: true, intersectionRatio: 0.3 }]);
    });
    act(() => {
      vi.advanceTimersByTime(2100);
    });
    expect(section).toHaveAttribute('data-phase', 'step2');

    fireEvent.click(screen.getAllByRole('button', { name: /language:/i })[0]!);
    fireEvent.click(screen.getByRole('menuitemradio', { name: 'हिंदी' }));
    expect(within(section).getByRole('button', { name: /प्रक्रिया एनिमेशन रोकें/i })).toBeInTheDocument();
    expect(section).toHaveAttribute('data-phase', 'step2');

    fireEvent.click(screen.getAllByRole('button', { name: /भाषा:/i })[0]!);
    fireEvent.click(screen.getByRole('menuitemradio', { name: 'मराठी' }));
    expect(within(section).getByRole('button', { name: /प्रक्रिया अ‍ॅनिमेशन थांबवा/i })).toBeInTheDocument();
    expect(section).toHaveAttribute('data-phase', 'step2');
  });

  it('cleans up active timers cleanly on unmount', () => {
    const clearSpy = vi.spyOn(window, 'clearTimeout');
    const callbacks: Array<{ target: Element; cb: IOCallback }> = [];
    installTrackingIO(callbacks);
    const { unmount } = render(<App />);

    const section = getHowSection();
    const entry = callbacks.find((c) => c.target === section)!;
    act(() => {
      entry.cb([{ isIntersecting: true, intersectionRatio: 0.3 }]);
    });

    clearSpy.mockClear();
    unmount();
    expect(clearSpy).toHaveBeenCalled();
    clearSpy.mockRestore();
  });
});
