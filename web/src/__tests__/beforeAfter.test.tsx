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

function getBaSection() {
  return document.getElementById('before-after') as HTMLElement;
}

describe('Design 3 — Connected Evidence (Before & After)', () => {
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

  it('preserves exact original client message, factual Requested/Clarify/Excluded badges, and never says Accepted', () => {
    installTrackingIO([]);
    render(<App />);
    const section = getBaSection();

    expect(section.textContent).toContain('What’s clear? What needs an answer?');
    expect(section.textContent).toContain('Fictional example');
    expect(section.textContent).toContain('evidence-linked');
    expect(section.textContent).toContain('“Hey, we want a clean 5-page clinic website with online appointment requests.');
    expect(section.textContent).toContain('Needs to feel modern and go live soon.');
    expect(section.textContent).toContain('Also maybe add patient portal login later, though not for launch. Let us know cost!”');
    expect(section.textContent).toContain('Requested');
    expect(section.textContent).toContain('Clarify');
    expect(section.textContent).toContain('Excluded');
    expect(section.textContent).not.toContain('Accepted');
  });

  it('runs the complete 10-second loop (0-2 step1, 2-4 step2, 4-6 step3, 6-10 hold, restart cycle 2)', () => {
    const callbacks: Array<{ target: Element; cb: IOCallback }> = [];
    installTrackingIO(callbacks);
    render(<App />);

    const section = getBaSection();
    const entry = callbacks.find((c) => c.target === section)!;

    act(() => {
      entry.cb([{ isIntersecting: true, intersectionRatio: 0.3 }]);
    });
    expect(section).toHaveAttribute('data-phase', 'step1');
    expect(section).toHaveAttribute('data-cycle', '1');
    expect(section).toHaveAttribute('data-autoplay', 'running');

    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(section).toHaveAttribute('data-phase', 'step2');

    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(section).toHaveAttribute('data-phase', 'step3');

    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(section).toHaveAttribute('data-phase', 'hold');

    act(() => {
      vi.advanceTimersByTime(4000);
    });
    expect(section).toHaveAttribute('data-phase', 'step1');
    expect(section).toHaveAttribute('data-cycle', '2');
  });

  it('supports bidirectional evidence tracing (source forward, requirement reverse) and gentle resume', () => {
    const callbacks: Array<{ target: Element; cb: IOCallback }> = [];
    installTrackingIO(callbacks);
    render(<App />);

    const section = getBaSection();
    const entry = callbacks.find((c) => c.target === section)!;
    act(() => {
      entry.cb([{ isIntersecting: true, intersectionRatio: 0.3 }]);
    });

    const srcBtns = section.querySelectorAll<HTMLButtonElement>('button.ba-src');
    const reqBtns = section.querySelectorAll<HTMLButtonElement>('button.ba-req');

    // Hover source phrase 1 -> forward trace pauses autoplay
    fireEvent.mouseEnter(srcBtns[0]!);
    expect(section).toHaveAttribute('data-trace', '0-forward');
    expect(section).toHaveAttribute('data-autoplay', 'paused');

    // Leave -> waits 1.5s before gently resuming
    fireEvent.mouseLeave(srcBtns[0]!);
    act(() => {
      vi.advanceTimersByTime(1400);
    });
    expect(section).toHaveAttribute('data-autoplay', 'paused');
    act(() => {
      vi.advanceTimersByTime(150);
    });
    expect(section).toHaveAttribute('data-trace', 'none');
    expect(section).toHaveAttribute('data-autoplay', 'running');

    // Focus requirement 2 -> reverse trace
    fireEvent.focus(reqBtns[1]!);
    expect(section).toHaveAttribute('data-trace', '1-reverse');
    expect(section).toHaveAttribute('data-autoplay', 'paused');
  });

  it('supports tap/click pin toggling, pause persistence, and tab visibility pause', () => {
    const callbacks: Array<{ target: Element; cb: IOCallback }> = [];
    installTrackingIO(callbacks);
    render(<App />);

    const section = getBaSection();
    const entry = callbacks.find((c) => c.target === section)!;
    act(() => {
      entry.cb([{ isIntersecting: true, intersectionRatio: 0.3 }]);
    });

    const reqBtns = section.querySelectorAll<HTMLButtonElement>('button.ba-req');
    fireEvent.click(reqBtns[2]!);
    expect(section).toHaveAttribute('data-trace', '2-reverse');
    expect(reqBtns[2]).toHaveAttribute('aria-pressed', 'true');

    // Click again to unpin
    fireEvent.click(reqBtns[2]!);
    expect(section).toHaveAttribute('data-trace', 'none');

    // Hidden tab pauses; visible resumes
    setDocumentHidden(true);
    expect(section).toHaveAttribute('data-autoplay', 'paused');
    setDocumentHidden(false);
    expect(section).toHaveAttribute('data-autoplay', 'running');

    // Manual pause persists across viewport exit & re-entry
    const pauseBtn = within(section).getByRole('button', { name: /pause evidence comparison animation/i });
    fireEvent.click(pauseBtn);
    expect(section).toHaveAttribute('data-autoplay', 'paused');
    act(() => {
      entry.cb([{ isIntersecting: false, intersectionRatio: 0 }]);
    });
    act(() => {
      entry.cb([{ isIntersecting: true, intersectionRatio: 0.3 }]);
    });
    expect(section).toHaveAttribute('data-autoplay', 'paused');
  });

  it('shows complete static connections under prefers-reduced-motion: reduce', () => {
    setReducedMotion(true);
    installTrackingIO([]);
    render(<App />);

    const section = getBaSection();
    expect(section).toHaveAttribute('data-phase', 'static');
    expect(section).toHaveAttribute('data-autoplay', 'paused');
    expect(within(section).getByRole('button', { name: /play evidence comparison animation/i })).toBeDisabled();
  });

  it('translates UI labels to Hindi and Marathi while keeping the original English email verbatim', () => {
    installTrackingIO([]);
    render(<App />);
    const section = getBaSection();

    fireEvent.click(screen.getAllByRole('button', { name: /language:/i })[0]!);
    fireEvent.click(screen.getByRole('menuitemradio', { name: 'हिंदी' }));
    expect(section.textContent).toContain('क्या स्पष्ट है? किस बात का जवाब चाहिए?');
    expect(section.textContent).toContain('अनुरोधित');
    expect(section.textContent).toContain('5-page clinic website');

    fireEvent.click(screen.getAllByRole('button', { name: /भाषा:/i })[0]!);
    fireEvent.click(screen.getByRole('menuitemradio', { name: 'मराठी' }));
    expect(section.textContent).toContain('काय स्पष्ट आहे? कोणत्या प्रश्नांची उत्तरे हवीत?');
    expect(section.textContent).toContain('मागणी केलेले');
    expect(section.textContent).toContain('not for launch');
  });

  it('opens the workspace when clicking Open brief workspace', () => {
    installTrackingIO([]);
    render(<App />);
    const section = getBaSection();
    fireEvent.click(within(section).getByRole('button', { name: /open brief workspace/i }));
    expect(screen.getByRole('textbox')).toBeInTheDocument();
  });
});
