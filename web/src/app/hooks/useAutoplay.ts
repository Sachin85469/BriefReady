import { useEffect, useRef, useState, type RefObject } from 'react';
import { usePreferences } from '../preferences';
import type { LanguageCode } from '../i18n/translations';

export const AUTOPLAY_LABELS: Readonly<
  Record<
    LanguageCode,
    {
      readonly howPlay: string;
      readonly howPause: string;
      readonly examplesPlay: string;
      readonly examplesPause: string;
    }
  >
> = {
  en: {
    howPlay: 'Play workflow animation',
    howPause: 'Pause workflow animation',
    examplesPlay: 'Play example rotation',
    examplesPause: 'Pause example rotation',
  },
  hi: {
    howPlay: 'प्रक्रिया एनिमेशन चलाएँ',
    howPause: 'प्रक्रिया एनिमेशन रोकें',
    examplesPlay: 'उदाहरण रोटेशन चलाएँ',
    examplesPause: 'उदाहरण रोटेशन रोकें',
  },
  mr: {
    howPlay: 'प्रक्रिया अ‍ॅनिमेशन सुरू करा',
    howPause: 'प्रक्रिया अ‍ॅनिमेशन थांबवा',
    examplesPlay: 'उदाहरण रोटेशन सुरू करा',
    examplesPause: 'उदाहरण रोटेशन थांबवा',
  },
};

export function hasReducedMotion(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** Reactively tracks prefers-reduced-motion: reduce. */
export function usePrefersReducedMotion(): boolean {
  const {prefs} = usePreferences();
  const [reduced, setReduced] = useState<boolean>(hasReducedMotion);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReduced(mq.matches);
    const onChange = () => setReduced(mq.matches);
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, []);

  return reduced || prefs.reduced;
}

/** Tracks whether the browser tab is active via Page Visibility API. */
export function useDocumentVisible(): boolean {
  const [visible, setVisible] = useState<boolean>(() => {
    if (typeof document === 'undefined') return true;
    return !document.hidden;
  });

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const onVisibilityChange = () => setVisible(!document.hidden);
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => document.removeEventListener('visibilitychange', onVisibilityChange);
  }, []);

  return visible;
}

/** Tracks whether a meaningful portion of a section is currently in the viewport. */
export function useViewportActive<T extends HTMLElement = HTMLElement>(
  ref: RefObject<T | null>,
  threshold = 0.18
): boolean {
  const [isVisible, setIsVisible] = useState<boolean>(false);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof IntersectionObserver === 'undefined') {
      setIsVisible(false);
      return;
    }
    const node = ref.current;
    if (!node) return;

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[entries.length - 1];
        if (!entry) return;
        setIsVisible(Boolean(entry.isIntersecting && entry.intersectionRatio >= threshold));
      },
      { threshold: [0, threshold] }
    );

    observer.observe(node);
    return () => observer.disconnect();
  }, [ref, threshold]);

  return isVisible;
}

/**
 * Single-timeout pausable countdown that preserves exact elapsed progress
 * across viewport exits, tab switches, hover/focus pauses, and manual pauses.
 * Safe under React StrictMode and produces zero per-frame React rerenders.
 */
export function usePausableTimer({
  active,
  durationMs,
  resetKey,
  onComplete,
}: {
  readonly active: boolean;
  readonly durationMs: number;
  readonly resetKey: string | number;
  readonly onComplete: () => void;
}): void {
  const elapsedRef = useRef(0);
  const startedAtRef = useRef<number | null>(null);
  const lastResetKeyRef = useRef<string | number>(resetKey);
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  if (lastResetKeyRef.current !== resetKey) {
    lastResetKeyRef.current = resetKey;
    elapsedRef.current = 0;
    startedAtRef.current = null;
  }

  useEffect(() => {
    if (!active) {
      if (startedAtRef.current !== null) {
        elapsedRef.current += Math.max(0, Date.now() - startedAtRef.current);
        startedAtRef.current = null;
      }
      return;
    }

    const remaining = Math.max(0, durationMs - elapsedRef.current);
    startedAtRef.current = Date.now();

    const timer = window.setTimeout(() => {
      startedAtRef.current = null;
      elapsedRef.current = 0;
      onCompleteRef.current();
    }, remaining);

    return () => {
      window.clearTimeout(timer);
      if (startedAtRef.current !== null) {
        elapsedRef.current += Math.max(0, Date.now() - startedAtRef.current);
        startedAtRef.current = null;
      }
    };
  }, [active, durationMs, resetKey]);
}
