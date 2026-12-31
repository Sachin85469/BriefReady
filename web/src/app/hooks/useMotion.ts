import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { usePrefersReducedMotion } from './useAutoplay';

const REPLAY_COOLDOWN_MS = 5000;
// The last highlight in motion.css finishes at 2.65s. Input always ends the sequence early.
const ENTRANCE_DURATION_MS = 2700;
const HERO_REPLAY_DURATION_MS = 1900;
const SECTION_REENTER_DURATION_MS = 560;

function hasReducedMotion(): boolean {
  if (typeof document !== 'undefined' && document.documentElement.hasAttribute('data-quiet')) return true;
  if (typeof window === 'undefined' || !window.matchMedia) {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function scrollBehavior(): ScrollBehavior {
  return hasReducedMotion() ? 'instant' : 'smooth';
}

/** Move keyboard focus without letting the browser start a second scroll. */
export function focusAndReveal(target: HTMLElement | null, block: ScrollLogicalPosition = 'nearest') {
  if (!target) return;
  target.focus({ preventScroll: true });
  target.scrollIntoView?.({ block, behavior: scrollBehavior() });
}

/** Animate just the ink below the selected control. Labels and hit areas stay put. */
export function useTabInk<T extends HTMLElement>(selection: string | number | null) {
  const group = useRef<T>(null);
  const previous = useRef<HTMLElement | null>(null);
  const slide = useRef<Animation | null>(null);
  const reduced = usePrefersReducedMotion();
  useLayoutEffect(() => () => slide.current?.cancel(), []);
  useLayoutEffect(() => {
    const from = previous.current;
    const to = group.current?.querySelector<HTMLElement>(
      ':is([aria-current="step"], [aria-selected="true"]) > .tab-ink'
    ) ?? null;
    previous.current = to;
    // If a second selection interrupts a slide, continue from the visible position.
    const start = !reduced && from?.isConnected && from !== to ? from.getBoundingClientRect() : null;
    slide.current?.cancel();
    slide.current = null;
    if (!start?.width || !to?.animate) return;
    const end = to.getBoundingClientRect();
    if (!end.width) return;
    // On wrapped mobile rows, draw in place instead of crossing unrelated controls.
    const sameRow = Math.abs(start.bottom - end.bottom) < 3;
    const transform = sameRow
      ? `translateX(${start.left - end.left}px) scaleX(${start.width / end.width})`
      : 'scaleX(.2)';
    slide.current = to.animate([{ transform }, { transform: 'none' }], {
      duration: 275, easing: 'cubic-bezier(.22,.75,.24,1)',
    });
  }, [selection, reduced]);
  return group;
}

/**
 * Plays the homepage entrance on every fresh page load and browser refresh,
 * and skips it on ordinary rerenders, language changes, form interactions, or returning
 * from the workspace. Respects prefers-reduced-motion strictly.
 *
 * Also exposes `replayEntrance()` (used by the dev-only Ctrl+Shift+L shortcut).
 */
export function useEntranceAnimation(isLandingActive: boolean): {
  readonly entrancePhase: 'play' | 'done';
  readonly entranceRunId: number;
  readonly replayEntrance: () => void;
} {
  const reducedMotion = usePrefersReducedMotion();
  const [phase, setPhase] = useState<'play' | 'done'>(() =>
    isLandingActive && !reducedMotion ? 'play' : 'done'
  );
  const [runId, setRunId] = useState(0);
  const hasLeftLandingRef = useRef(false);

  // Let the first interaction take over, including a click during the demo's ink stroke.
  useEffect(() => {
    if (phase !== 'play') return;
    const finish = () => setPhase('done');
    if (reducedMotion) {
      finish();
      return;
    }
    const timer = window.setTimeout(finish, ENTRANCE_DURATION_MS);
    window.addEventListener('pointerdown', finish, true);
    window.addEventListener('keydown', finish, true);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('pointerdown', finish, true);
      window.removeEventListener('keydown', finish, true);
    };
  }, [phase, runId, reducedMotion]);

  // Leaving for the workspace stops any in-flight entrance and prevents replay on return.
  useEffect(() => {
    if (!isLandingActive) {
      hasLeftLandingRef.current = true;
      setPhase('done');
    }
  }, [isLandingActive]);

  const replayEntrance = useCallback(() => {
    if (!isLandingActive || hasReducedMotion()) return;
    // Toggle off and re-enable on the next frame to cleanly restart CSS keyframes without unmounting.
    setPhase('done');
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => {
        setRunId((n) => n + 1);
        setPhase('play');
      });
    });
  }, [isLandingActive]);

  return {
    entrancePhase: hasLeftLandingRef.current && runId === 0 ? 'done' : phase,
    entranceRunId: runId,
    replayEntrance,
  };
}

/**
 * Replays only the hero's accent animations (underline, yellow highlights, ink arrow,
 * and subtle finding emphasis) when the hero has COMPLETELY left the viewport and the
 * user scrolls back to it — guarded by a 5s cooldown, active-entrance check, active-demo
 * check, and prefers-reduced-motion.
 */
export function useHeroScrollReplay<T extends HTMLElement = HTMLElement>({
  ref,
  isFullEntranceActive,
  isDemoPlaying,
}: {
  readonly ref: RefObject<T | null>;
  readonly isFullEntranceActive: boolean;
  readonly isDemoPlaying: boolean;
}): 'idle' | 'replay' {
  const [replayState, setReplayState] = useState<'idle' | 'replay'>('idle');
  const hasLeftViewportRef = useRef(false);
  const lastReplayAtRef = useRef(0);
  const isFullEntranceRef = useRef(isFullEntranceActive);
  const isDemoPlayingRef = useRef(isDemoPlaying);
  const replayStateRef = useRef(replayState);

  isFullEntranceRef.current = isFullEntranceActive;
  isDemoPlayingRef.current = isDemoPlaying;
  replayStateRef.current = replayState;

  // Cancel any in-flight scroll replay immediately if the user starts playback or full replay.
  useEffect(() => {
    if ((isFullEntranceActive || isDemoPlaying) && replayState === 'replay') {
      setReplayState('idle');
    }
  }, [isFullEntranceActive, isDemoPlaying, replayState]);

  useEffect(() => {
    if (replayState !== 'replay') return;
    const timer = window.setTimeout(() => {
      setReplayState('idle');
    }, HERO_REPLAY_DURATION_MS);
    return () => window.clearTimeout(timer);
  }, [replayState]);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof IntersectionObserver === 'undefined') {
      return;
    }
    const node = ref.current;
    if (!node) return;

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[entries.length - 1];
        if (!entry) return;

        // Require complete exit before allowing a future scroll-back replay.
        if (!entry.isIntersecting || entry.intersectionRatio === 0) {
          hasLeftViewportRef.current = true;
          return;
        }

        // Only trigger when meaningfully back in view after a full exit.
        if (entry.intersectionRatio < 0.25 || !hasLeftViewportRef.current) {
          return;
        }

        hasLeftViewportRef.current = false;

        if (
          hasReducedMotion() ||
          isFullEntranceRef.current ||
          isDemoPlayingRef.current ||
          replayStateRef.current === 'replay'
        ) {
          return;
        }

        const now = Date.now();
        if (now - lastReplayAtRef.current < REPLAY_COOLDOWN_MS) {
          return;
        }

        lastReplayAtRef.current = now;
        setReplayState('replay');
      },
      { threshold: [0, 0.25] }
    );

    observer.observe(node);
    return () => observer.disconnect();
  }, [ref]);

  return replayState;
}

/**
 * Lightweight IntersectionObserver reveal hook with intelligent re-entry.
 * - Initial entry plays the full reveal ('pending' -> 'visible').
 * - After completely leaving the viewport and re-entering (>= 5s cooldown), plays
 *   a shorter, gentler 'reenter' pulse without hiding content.
 * - Immediately returns 'visible' when IntersectionObserver is absent or reduced motion is on.
 */
export function useRevealOnView<T extends HTMLElement = HTMLDivElement>(): {
  readonly ref: RefObject<T | null>;
  readonly revealState: 'pending' | 'visible' | 'reenter';
} {
  const ref = useRef<T | null>(null);
  const [revealState, setRevealState] = useState<'pending' | 'visible' | 'reenter'>(() => {
    if (
      typeof window === 'undefined' ||
      typeof IntersectionObserver === 'undefined' ||
      hasReducedMotion()
    ) {
      return 'visible';
    }
    return 'pending';
  });
  const hasRevealedOnceRef = useRef(revealState !== 'pending');
  const hasLeftViewportRef = useRef(false);
  const lastPlayedAtRef = useRef(0);
  const revealStateRef = useRef(revealState);
  revealStateRef.current = revealState;

  useEffect(() => {
    if (revealState !== 'reenter') return;
    const timer = window.setTimeout(() => {
      setRevealState('visible');
    }, SECTION_REENTER_DURATION_MS);
    return () => window.clearTimeout(timer);
  }, [revealState]);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof IntersectionObserver === 'undefined') {
      setRevealState('visible');
      return;
    }
    const node = ref.current;
    if (!node) return;

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[entries.length - 1];
        if (!entry) return;

        if (!entry.isIntersecting || entry.intersectionRatio === 0) {
          if (hasRevealedOnceRef.current) {
            hasLeftViewportRef.current = true;
          }
          return;
        }

        if (hasReducedMotion()) {
          hasRevealedOnceRef.current = true;
          hasLeftViewportRef.current = false;
          setRevealState('visible');
          return;
        }

        // First entrance: reveal smoothly once at least ~14% is in view.
        if (!hasRevealedOnceRef.current && entry.intersectionRatio >= 0.14) {
          hasRevealedOnceRef.current = true;
          lastPlayedAtRef.current = Date.now();
          setRevealState('visible');
          return;
        }

        // Subsequent re-entry: only after full exit + 5s cooldown + not already re-entering.
        if (
          hasRevealedOnceRef.current &&
          hasLeftViewportRef.current &&
          entry.intersectionRatio >= 0.14 &&
          revealStateRef.current !== 'reenter'
        ) {
          hasLeftViewportRef.current = false;
          const now = Date.now();
          if (now - lastPlayedAtRef.current >= REPLAY_COOLDOWN_MS) {
            lastPlayedAtRef.current = now;
            setRevealState('reenter');
          }
        }
      },
      { threshold: [0, 0.14], rootMargin: '0px 0px -24px 0px' }
    );

    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  return { ref, revealState };
}
