import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../app/App';
import { EXAMPLE_LIBRARY } from '../app/data/exampleLibrary';
import { EXAMPLE_HIGHLIGHT_PHRASE } from '../app/components/ExampleIllustration';

type IOCallback = (entries: Partial<IntersectionObserverEntry>[]) => void;

const EXPECTED_ORDER = [
  'bakery',
  'clothing',
  'portfolio',
  'restaurant',
  'photography',
  'travel',
  'appointment',
  'conflicting',
] as const;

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

function getExamplesSection() {
  return document.getElementById('examples') as HTMLElement;
}

describe('Design 2 — Interactive Examples (Animated Ink Illustrations + Intelligent Autoplay)', () => {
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

  it('renders all 8 example tabs with exact source messages and one exact highlighted phrase each', () => {
    installTrackingIO([]);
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
    expect(tabs[0]).toHaveAttribute('aria-selected', 'true');
    const panel = within(section).getByRole('tabpanel');
    expect(panel.querySelector('mark.ex2-highlight')?.textContent).toBe('daily menu');
    expect(panel.textContent).toContain(EXAMPLE_LIBRARY.find((e) => e.id === 'bakery')!.text);
  });

  it('automatically rotates through all 8 examples in exact order every 8s and loops back to bakery without loading workspace', () => {
    const callbacks: Array<{ target: Element; cb: IOCallback }> = [];
    installTrackingIO(callbacks);
    render(<App />);

    const section = getExamplesSection();
    const entry = callbacks.find((c) => c.target === section)!;
    const panel = within(section).getByRole('tabpanel');

    act(() => {
      entry.cb([{ isIntersecting: true, intersectionRatio: 0.3 }]);
    });
    expect(section).toHaveAttribute('data-autoplay', 'running');
    expect(panel).toHaveAttribute('data-example-id', 'bakery');

    for (let i = 1; i < EXPECTED_ORDER.length; i++) {
      act(() => {
        vi.advanceTimersByTime(8000);
      });
      act(() => {
        vi.advanceTimersByTime(200);
      });
      expect(panel).toHaveAttribute('data-example-id', EXPECTED_ORDER[i]!);
      // Never auto-loads into workspace (still on landing page)
      expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument();
    }

    // Wrap cleanly from conflicting (8th) back to bakery (1st)
    act(() => {
      vi.advanceTimersByTime(7800);
    });
    act(() => {
      vi.advanceTimersByTime(200);
    });
    expect(panel).toHaveAttribute('data-example-id', 'bakery');
  });

  it('pauses on preview hover and resumes after a 2-second delay on pointer leave', () => {
    const callbacks: Array<{ target: Element; cb: IOCallback }> = [];
    installTrackingIO(callbacks);
    render(<App />);

    const section = getExamplesSection();
    const entry = callbacks.find((c) => c.target === section)!;
    const panel = within(section).getByRole('tabpanel');

    act(() => {
      entry.cb([{ isIntersecting: true, intersectionRatio: 0.3 }]);
    });
    act(() => {
      vi.advanceTimersByTime(5000);
    });

    // Hover freezes rotation immediately (3s remaining)
    fireEvent.pointerEnter(panel, { pointerType: 'mouse' });
    expect(section).toHaveAttribute('data-autoplay', 'paused');
    act(() => {
      vi.advanceTimersByTime(10000);
    });
    expect(panel).toHaveAttribute('data-example-id', 'bakery');

    // Pointer leaves -> waits 2s before resuming
    fireEvent.pointerLeave(panel, { pointerType: 'mouse' });
    act(() => {
      vi.advanceTimersByTime(1900);
    });
    expect(section).toHaveAttribute('data-autoplay', 'paused');

    act(() => {
      vi.advanceTimersByTime(150);
    });
    expect(section).toHaveAttribute('data-autoplay', 'running');

    // Remaining ~3s completes rotation to clothing
    act(() => {
      vi.advanceTimersByTime(3200);
    });
    expect(panel).toHaveAttribute('data-example-id', 'clothing');
  });

  it('keeps manually selected example paused until user explicitly clicks Play', () => {
    const callbacks: Array<{ target: Element; cb: IOCallback }> = [];
    installTrackingIO(callbacks);
    render(<App />);

    const section = getExamplesSection();
    const entry = callbacks.find((c) => c.target === section)!;
    const panel = within(section).getByRole('tabpanel');

    act(() => {
      entry.cb([{ isIntersecting: true, intersectionRatio: 0.3 }]);
    });

    fireEvent.click(within(section).getByRole('tab', { name: /portfolio website/i }));
    act(() => {
      vi.advanceTimersByTime(200);
    });
    expect(panel).toHaveAttribute('data-example-id', 'portfolio');
    expect(section).toHaveAttribute('data-autoplay', 'paused');

    // Stays paused even after waiting 20s or scrolling away and returning
    act(() => {
      vi.advanceTimersByTime(20000);
      entry.cb([{ isIntersecting: false, intersectionRatio: 0 }]);
      entry.cb([{ isIntersecting: true, intersectionRatio: 0.3 }]);
    });
    expect(panel).toHaveAttribute('data-example-id', 'portfolio');
    expect(section).toHaveAttribute('data-autoplay', 'paused');

    // Explicitly clicking Play resumes rotation from Portfolio -> Restaurant
    fireEvent.click(within(section).getByRole('button', { name: /play example rotation/i }));
    expect(section).toHaveAttribute('data-autoplay', 'running');
    act(() => {
      vi.advanceTimersByTime(8200);
    });
    expect(panel).toHaveAttribute('data-example-id', 'restaurant');
  });

  it('pauses on browser tab hidden and viewport exit, resuming with preserved progress', () => {
    const callbacks: Array<{ target: Element; cb: IOCallback }> = [];
    installTrackingIO(callbacks);
    render(<App />);

    const section = getExamplesSection();
    const entry = callbacks.find((c) => c.target === section)!;
    const panel = within(section).getByRole('tabpanel');

    act(() => {
      entry.cb([{ isIntersecting: true, intersectionRatio: 0.3 }]);
    });
    act(() => {
      vi.advanceTimersByTime(6000);
    });

    setDocumentHidden(true);
    expect(section).toHaveAttribute('data-autoplay', 'paused');
    act(() => {
      vi.advanceTimersByTime(10000);
    });
    expect(panel).toHaveAttribute('data-example-id', 'bakery');

    setDocumentHidden(false);
    expect(section).toHaveAttribute('data-autoplay', 'running');
    act(() => {
      vi.advanceTimersByTime(2200);
    });
    expect(panel).toHaveAttribute('data-example-id', 'clothing');
  });

  it('supports full WAI-ARIA keyboard navigation and loads selected example into workspace on explicit click', () => {
    installTrackingIO([]);
    render(<App />);
    const section = getExamplesSection();
    const tabs = within(section).getAllByRole('tab');

    tabs[0]!.focus();
    fireEvent.keyDown(tabs[0]!, { key: 'ArrowRight' });
    expect(document.activeElement).toBe(tabs[1]);
    fireEvent.keyDown(tabs[1]!, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(tabs[5]);

    act(() => {
      vi.advanceTimersByTime(200);
    });
    fireEvent.click(within(section).getByRole('button', { name: /load in workspace/i }));
    const textarea = screen.getByRole('textbox') as HTMLTextAreaElement;
    expect(textarea.value).toBe(EXAMPLE_LIBRARY.find((e) => e.id === 'travel')!.text);
  });

  it('disables automatic rotation and shows static illustrations under prefers-reduced-motion: reduce', () => {
    setReducedMotion(true);
    const callbacks: Array<{ target: Element; cb: IOCallback }> = [];
    installTrackingIO(callbacks);
    render(<App />);

    const section = getExamplesSection();
    const panel = within(section).getByRole('tabpanel');
    expect(section).toHaveAttribute('data-autoplay', 'paused');
    expect(panel).toHaveAttribute('data-anim', 'settled');
    expect(within(section).getByRole('button', { name: /play example rotation/i })).toBeDisabled();

    fireEvent.click(within(section).getByRole('tab', { name: /photography website/i }));
    expect(panel).toHaveAttribute('data-example-id', 'photography');
    expect(panel).toHaveAttribute('data-anim', 'settled');
  });

  it('preserves original English quote, active example, and localises Play/Pause labels on Hindi/Marathi switch', () => {
    const callbacks: Array<{ target: Element; cb: IOCallback }> = [];
    installTrackingIO(callbacks);
    render(<App />);
    const section = getExamplesSection();
    const entry = callbacks.find((c) => c.target === section)!;
    act(() => {
      entry.cb([{ isIntersecting: true, intersectionRatio: 0.3 }]);
    });

    fireEvent.click(within(section).getByRole('tab', { name: /restaurant website/i }));
    act(() => {
      vi.advanceTimersByTime(200);
    });

    fireEvent.click(screen.getAllByRole('button', { name: /language:/i })[0]!);
    fireEvent.click(screen.getByRole('menuitemradio', { name: 'हिंदी' }));
    expect(within(section).getByRole('tabpanel').textContent).toContain(
      EXAMPLE_LIBRARY.find((e) => e.id === 'restaurant')!.text
    );
    expect(within(section).getByRole('button', { name: /उदाहरण रोटेशन चलाएँ/i })).toBeInTheDocument();

    fireEvent.click(screen.getAllByRole('button', { name: /भाषा:/i })[0]!);
    fireEvent.click(screen.getByRole('menuitemradio', { name: 'मराठी' }));
    expect(within(section).getByRole('tabpanel').textContent).toContain(
      EXAMPLE_LIBRARY.find((e) => e.id === 'restaurant')!.text
    );
    expect(within(section).getByRole('button', { name: /उदाहरण रोटेशन सुरू करा/i })).toBeInTheDocument();
  });

  it('cleans up timers on unmount without leaks', () => {
    const clearSpy = vi.spyOn(window, 'clearTimeout');
    const callbacks: Array<{ target: Element; cb: IOCallback }> = [];
    installTrackingIO(callbacks);
    const { unmount } = render(<App />);

    const section = getExamplesSection();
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
