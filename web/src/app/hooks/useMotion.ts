import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';

const REPLAY_COOLDOWN_MS = 5000;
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

/**
 * Plays the coordinated 2.5s homepage entrance on EVERY fresh page load and browser refresh,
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
  const [phase, setPhase] = useState<'play' | 'done'>(() => {
    if (!isLandingActive || hasReducedMotion()) {
      return 'done';
    }
    return 'play';
  });
  const [runId, setRunId] = useState(0);
  const hasLeftLandingRef = useRef(false);

  // Settle after the entrance completes so animations never re-fire on later rerenders.
  useEffect(() => {
    if (phase !== 'play') return;
    const timer = window.setTimeout(() => {
      setPhase('done');
    }, 2550);
    return () => window.clearTimeout(timer);
  }, [phase, runId]);

  // Leaving for the workspace stops any in-flight entrance and prevents replay on return.
  useEffect(() => {
    if (!isLandingActive) {
      hasLeftLandingRef.current = true;
      setPhase('done');
    }
  }, [isLandingActive]);

  // Keep live alignment if the user toggles OS prefers-reduced-motion while open.
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const handleChange = () => {
      if (mq.matches) {
        setPhase('done');
      }
    };
    mq.addEventListener?.('change', handleChange);
    return () => mq.removeEventListener?.('change', handleChange);
  }, []);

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
