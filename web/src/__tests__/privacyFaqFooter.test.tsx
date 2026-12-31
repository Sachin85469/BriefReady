import { act, fireEvent, render, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../app/App';

type IOCallback = (entries: Partial<IntersectionObserverEntry>[]) => void;

let originalIO: typeof globalThis.IntersectionObserver | undefined;
let originalMatchMedia: typeof window.matchMedia | undefined;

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

describe('Design 3 — Split Editorial Privacy, FAQ & Footer', () => {
  beforeEach(() => {
    originalIO = globalThis.IntersectionObserver;
    originalMatchMedia = window.matchMedia;
    setReducedMotion(false);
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

  it('renders Privacy and FAQ with separate anchor IDs, laptop shield SVG, yellow highlight and dynamic numbered questions', () => {
    installTrackingIO([]);
    render(<App />);

    const privacy = document.getElementById('privacy') as HTMLElement;
    const faq = document.getElementById('faq') as HTMLElement;
    expect(privacy).toBeInTheDocument();
    expect(faq).toBeInTheDocument();

    // Custom laptop + security shield SVG
    expect(privacy.querySelector('svg.pf-illus-svg')).toBeTruthy();
    expect(privacy.querySelector('.pf-heading-hl')?.textContent).toBe('this device');
    expect(privacy.textContent).toContain('Original text preserved');
    expect(privacy.textContent).toContain('Clear example labels');

    // Numbered FAQ buttons 01..05, first open by default
    const faqBtns = within(faq).getAllByRole('button');
    expect(faqBtns.length).toBeGreaterThanOrEqual(5);
    expect(faqBtns[0]).toHaveAttribute('aria-expanded', 'true');
    expect(faqBtns[1]).toHaveAttribute('aria-expanded', 'false');
    expect(faqBtns[0]!.textContent).toContain('01');
    expect(faqBtns[4]!.textContent).toContain('05');
  });

  it('controls single-open FAQ accordion: switching closes previous, clicking open closes it', () => {
    installTrackingIO([]);
    render(<App />);

    const faq = document.getElementById('faq') as HTMLElement;
    const faqBtns = within(faq).getAllByRole('button');

    // Open Q2 -> closes Q1
    fireEvent.click(faqBtns[1]!);
    expect(faqBtns[0]).toHaveAttribute('aria-expanded', 'false');
    expect(faqBtns[1]).toHaveAttribute('aria-expanded', 'true');

    // Click Q2 again -> closes Q2 (all closed)
    fireEvent.click(faqBtns[1]!);
    expect(faqBtns[1]).toHaveAttribute('aria-expanded', 'false');
  });

  it('plays Privacy SVG draw on entry and replays only after full exit + 5s post-settle cooldown', () => {
    const callbacks: Array<{ target: Element; cb: IOCallback }> = [];
    installTrackingIO(callbacks);
    render(<App />);

    const privacy = document.getElementById('privacy') as HTMLElement;
    const entry = callbacks.find((c) => c.target === privacy)!;
    expect(privacy).toHaveAttribute('data-anim', 'pending');

    act(() => {
      entry.cb([{ isIntersecting: true, intersectionRatio: 0.3 }]);
    });
    expect(privacy).toHaveAttribute('data-anim', 'play');

    act(() => {
      vi.advanceTimersByTime(1900);
    });
    expect(privacy).toHaveAttribute('data-anim', 'settled');

    // Immediate exit + return inside 5s cooldown -> must NOT replay
    act(() => {
      entry.cb([{ isIntersecting: false, intersectionRatio: 0 }]);
    });
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    act(() => {
      entry.cb([{ isIntersecting: true, intersectionRatio: 0.3 }]);
    });
    expect(privacy).toHaveAttribute('data-anim', 'settled');

    // Full exit + >= 5s post-settle -> replays cleanly
    act(() => {
      entry.cb([{ isIntersecting: false, intersectionRatio: 0 }]);
    });
    act(() => {
      vi.advanceTimersByTime(4200);
    });
    act(() => {
      entry.cb([{ isIntersecting: true, intersectionRatio: 0.3 }]);
    });
    expect(privacy).toHaveAttribute('data-anim', 'replay');
  });

  it('renders functional footer links and synchronised EN/HI/MR language buttons', () => {
    installTrackingIO([]);
    render(<App />);

    const footer = document.querySelector('footer.sf-editorial') as HTMLElement;
    const privacy = document.getElementById('privacy') as HTMLElement;

    expect(footer.querySelector('.brand-wordmark-svg--footer')).toBeTruthy();
    expect(within(footer).getByRole('button', { name: /create a brief/i })).toBeInTheDocument();
    expect(within(footer).getByRole('button', { name: /how it works/i })).toBeInTheDocument();
    expect(within(footer).getByRole('button', { name: /examples/i })).toBeInTheDocument();
    expect(within(footer).getByRole('button', { name: /privacy/i })).toBeInTheDocument();
    expect(within(footer).getByRole('button', { name: /faq/i })).toBeInTheDocument();

    // Switch to Hindi from footer
    const hiBtn = within(footer).getByRole('button', { name: 'हिंदी' });
    fireEvent.click(hiBtn);
    expect(hiBtn).toHaveAttribute('aria-pressed', 'true');
    expect(document.documentElement.lang).toBe('hi');
    expect(privacy.querySelector('.pf-heading-hl')?.textContent).toBe('इसी डिवाइस');

    // Switch to Marathi from footer
    const mrBtn = within(footer).getByRole('button', { name: 'मराठी' });
    fireEvent.click(mrBtn);
    expect(mrBtn).toHaveAttribute('aria-pressed', 'true');
    expect(document.documentElement.lang).toBe('mr');
    expect(privacy.querySelector('.pf-heading-hl')?.textContent).toBe('याच डिव्हाइसवर');

    // Clicking Privacy controls link opens workspace
    fireEvent.click(within(privacy).getByRole('button', { name: /गोपनीयता व माहिती लपवण्याचे पर्याय/ }));
    expect(document.querySelector('.stepper [aria-current="step"]')).toHaveTextContent('गोपनीयता');
  });

  it('stays settled statically under prefers-reduced-motion: reduce', () => {
    setReducedMotion(true);
    installTrackingIO([]);
    render(<App />);

    const privacy = document.getElementById('privacy') as HTMLElement;
    expect(privacy).toHaveAttribute('data-anim', 'settled');
    expect(privacy.querySelector('svg.pf-illus-svg')).toHaveAttribute('data-anim', 'settled');
  });
});
