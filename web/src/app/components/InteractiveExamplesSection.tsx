import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { ArrowRight } from 'lucide-react';
import type { ExampleId, ExampleRequestItem } from '../data/exampleLibrary';
import { useLanguage } from '../i18n';
import {
  EXAMPLE_HIGHLIGHT_PHRASE,
  ExampleIllustration,
} from './ExampleIllustration';

const EXIT_DURATION_MS = 160;
const DRAW_SETTLE_MS = 1480;
const REPLAY_COOLDOWN_MS = 5000;

function hasReducedMotion(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function renderHighlightedQuote(
  text: string,
  phrase: string | undefined,
  highlightKey: string,
  animState: 'pending' | 'draw' | 'settled'
) {
  if (!phrase) {
    return <>&ldquo;{text}&rdquo;</>;
  }
  const index = text.indexOf(phrase);
  if (index === -1) {
    return <>&ldquo;{text}&rdquo;</>;
  }
  const before = text.slice(0, index);
  const match = text.slice(index, index + phrase.length);
  const after = text.slice(index + phrase.length);
  return (
    <>
      &ldquo;{before}
      <mark
        key={highlightKey}
        className="ex2-highlight"
        data-anim={animState}
      >
        {match}
      </mark>
      {after}&rdquo;
    </>
  );
}

interface InteractiveExamplesSectionProps {
  readonly examples: readonly ExampleRequestItem[];
  readonly renderIcon: (id: ExampleId) => ReactNode;
  readonly onSelectExample: (item: ExampleRequestItem) => void;
}

export function InteractiveExamplesSection({
  examples,
  renderIcon,
  onSelectExample,
}: InteractiveExamplesSectionProps) {
  const { language, t } = useLanguage();
  const initialItem = examples[0]!;
  const [selectedId, setSelectedId] = useState<ExampleId>(initialItem.id);
  const [displayedId, setDisplayedId] = useState<ExampleId>(initialItem.id);
  const [isExiting, setIsExiting] = useState(false);
  const [drawKey, setDrawKey] = useState(0);

  const sectionRef = useRef<HTMLElement | null>(null);
  const tablistRef = useRef<HTMLDivElement | null>(null);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const exitTimerRef = useRef<number | null>(null);
  const settleTimerRef = useRef<number | null>(null);
  const hasEnteredRef = useRef(false);
  const hasLeftViewportRef = useRef(false);
  const lastDrawAtRef = useRef(0);
  const animStateRef = useRef<'pending' | 'draw' | 'settled'>('settled');
  const isManualSwitchingRef = useRef(false);

  const [animState, setAnimState] = useState<'pending' | 'draw' | 'settled'>(() => {
    if (
      typeof window === 'undefined' ||
      typeof IntersectionObserver === 'undefined' ||
      hasReducedMotion()
    ) {
      return 'settled';
    }
    return 'pending';
  });
  animStateRef.current = animState;

  const [indicator, setIndicator] = useState<{
    left: number;
    top: number;
    width: number;
    ready: boolean;
  }>({ left: 0, top: 0, width: 0, ready: false });

  const displayedExample =
    examples.find((item) => item.id === displayedId) ?? initialItem;
  const displayedCopy = t.examples[displayedExample.id];
  const highlightPhrase = EXAMPLE_HIGHLIGHT_PHRASE[displayedExample.id];

  const scheduleSettle = useCallback(() => {
    if (settleTimerRef.current !== null) {
      window.clearTimeout(settleTimerRef.current);
    }
    settleTimerRef.current = window.setTimeout(() => {
      settleTimerRef.current = null;
      isManualSwitchingRef.current = false;
      setAnimState('settled');
    }, DRAW_SETTLE_MS);
  }, []);

  useEffect(() => {
    return () => {
      if (exitTimerRef.current !== null) window.clearTimeout(exitTimerRef.current);
      if (settleTimerRef.current !== null) window.clearTimeout(settleTimerRef.current);
    };
  }, []);

  // Measure the gliding royal-blue underline accurately across columns, rows, resizes, and language switches.
  const updateIndicator = useCallback(() => {
    const list = tablistRef.current;
    const idx = examples.findIndex((item) => item.id === selectedId);
    const activeTab = idx >= 0 ? tabRefs.current[idx] : null;
    if (!list || !activeTab) return;

    const listRect = list.getBoundingClientRect();
    const tabRect = activeTab.getBoundingClientRect();
    if (tabRect.width === 0) return;

    setIndicator({
      left: tabRect.left - listRect.left,
      top: tabRect.bottom - listRect.top - 2,
      width: tabRect.width,
      ready: true,
    });
  }, [examples, selectedId]);

  useLayoutEffect(() => {
    updateIndicator();
  }, [updateIndicator, language]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleResize = () => updateIndicator();
    window.addEventListener('resize', handleResize);
    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined' && tablistRef.current) {
      ro = new ResizeObserver(() => updateIndicator());
      ro.observe(tablistRef.current);
    }
    return () => {
      window.removeEventListener('resize', handleResize);
      ro?.disconnect();
    };
  }, [updateIndicator]);

  // First viewport entry + gentle scroll-back replay after full exit & 5s cooldown.
  useEffect(() => {
    if (typeof window === 'undefined' || typeof IntersectionObserver === 'undefined') {
      setAnimState('settled');
      return;
    }
    const node = sectionRef.current;
    if (!node) return;

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[entries.length - 1];
        if (!entry) return;

        if (!entry.isIntersecting || entry.intersectionRatio === 0) {
          if (hasEnteredRef.current) {
            hasLeftViewportRef.current = true;
          }
          return;
        }

        if (hasReducedMotion()) {
          hasEnteredRef.current = true;
          hasLeftViewportRef.current = false;
          setAnimState('settled');
          return;
        }

        // First entrance draw
        if (!hasEnteredRef.current && entry.intersectionRatio >= 0.18) {
          hasEnteredRef.current = true;
          lastDrawAtRef.current = Date.now();
          setAnimState('draw');
          scheduleSettle();
          return;
        }

        // Replay after completely leaving the section + >= 5s cooldown
        if (
          hasEnteredRef.current &&
          hasLeftViewportRef.current &&
          entry.intersectionRatio >= 0.2 &&
          !isManualSwitchingRef.current &&
          animStateRef.current !== 'draw'
        ) {
          hasLeftViewportRef.current = false;
          const now = Date.now();
          if (now - lastDrawAtRef.current >= REPLAY_COOLDOWN_MS) {
            lastDrawAtRef.current = now;
            setDrawKey((k) => k + 1);
            setAnimState('draw');
            scheduleSettle();
          }
        }
      },
      { threshold: [0, 0.18, 0.2] }
    );

    observer.observe(node);
    return () => observer.disconnect();
  }, [scheduleSettle]);

  const selectExampleById = useCallback(
    (nextId: ExampleId) => {
      if (nextId === selectedId) return;
      setSelectedId(nextId);

      if (exitTimerRef.current !== null) {
        window.clearTimeout(exitTimerRef.current);
        exitTimerRef.current = null;
      }

      if (hasReducedMotion()) {
        setDisplayedId(nextId);
        setIsExiting(false);
        setAnimState('settled');
        return;
      }

      isManualSwitchingRef.current = true;
      setIsExiting(true);
      exitTimerRef.current = window.setTimeout(() => {
        exitTimerRef.current = null;
        lastDrawAtRef.current = Date.now();
        hasEnteredRef.current = true;
        setDisplayedId(nextId);
        setIsExiting(false);
        setDrawKey((k) => k + 1);
        setAnimState('draw');
        scheduleSettle();
      }, EXIT_DURATION_MS);
    },
    [selectedId, scheduleSettle]
  );

  const handleTabKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const count = examples.length;
    if (count === 0) return;

    let nextIndex: number | null = null;
    if (event.key === 'ArrowRight') nextIndex = (index + 1) % count;
    else if (event.key === 'ArrowLeft') nextIndex = (index - 1 + count) % count;
    else if (event.key === 'ArrowDown') nextIndex = (index + 4) % count;
    else if (event.key === 'ArrowUp') nextIndex = (index - 4 + count) % count;
    else if (event.key === 'Home') nextIndex = 0;
    else if (event.key === 'End') nextIndex = count - 1;

    if (nextIndex !== null) {
      event.preventDefault();
      const target = examples[nextIndex];
      if (target) {
        selectExampleById(target.id);
        tabRefs.current[nextIndex]?.focus();
      }
    }
  };

  return (
    <section
      ref={sectionRef}
      id="examples"
      className="ed-section ex2-section"
      aria-labelledby="examples-heading"
    >
      <div className="container ex2-stack">
        <div className="ed-section-row">
          <div>
            <span className="ed-eyebrow">Interactive Examples</span>
            <h2 id="examples-heading" className="ed-h2">
              {t.landing.examplesHeading}
            </h2>
          </div>
          <p className="ed-section-lead">{t.landing.examplesLead}</p>
        </div>

        <div
          ref={tablistRef}
          className="ex2-tabs"
          role="tablist"
          aria-label="Client brief examples"
        >
          {examples.map((item, idx) => {
            const copy = t.examples[item.id];
            const isActive = selectedId === item.id;
            return (
              <button
                key={item.id}
                ref={(el) => {
                  tabRefs.current[idx] = el;
                }}
                id={`ex-tab-${item.id}`}
                type="button"
                role="tab"
                aria-selected={isActive}
                aria-controls="ex2-preview-panel"
                tabIndex={isActive ? 0 : -1}
                className={`ex2-tab${isActive ? ' is-active' : ''}`}
                onClick={() => selectExampleById(item.id)}
                onKeyDown={(event) => handleTabKeyDown(event, idx)}
              >
                <span className="ex2-tab__icon">{renderIcon(item.id)}</span>
                <span className="ex2-tab__label">{copy?.title ?? item.id}</span>
              </button>
            );
          })}
          {indicator.ready && (
            <span
              className="ex2-tab-indicator"
              aria-hidden="true"
              style={{
                width: `${indicator.width}px`,
                transform: `translate3d(${indicator.left}px, ${indicator.top}px, 0)`,
              }}
            />
          )}
        </div>

        <div
          id="ex2-preview-panel"
          role="tabpanel"
          aria-labelledby={`ex-tab-${selectedId}`}
          className={`ex2-preview${isExiting ? ' is-exiting' : ''}`}
          data-example-id={displayedExample.id}
          data-anim={animState}
        >
          <div className="ex2-preview__illus">
            <ExampleIllustration
              id={displayedExample.id}
              drawKey={drawKey}
              state={animState}
            />
          </div>

          <div
            key={`${displayedExample.id}-${drawKey}`}
            className="ex2-preview__content"
            data-anim={animState}
          >
            <div className="ex2-preview__meta">
              <span className="mono-meta ed-txt-primary">
                {(displayedCopy?.title ?? displayedExample.id).toUpperCase()}
              </span>
              <span className="ed-dot-sep" aria-hidden="true">·</span>
              <span className="ed-label-sm ex2-preview__badge">
                {displayedExample.hasSampleAnalysis
                  ? t.landing.sampleAnalysisBadge
                  : t.landing.editableOnlyBadge}
              </span>
            </div>

            <p className="ex2-preview__quote">
              {renderHighlightedQuote(
                displayedExample.text,
                highlightPhrase,
                `${displayedExample.id}-${drawKey}`,
                animState
              )}
            </p>

            <p className="ex2-preview__note">{displayedCopy?.description}</p>

            <div className="ex2-preview__actions">
              <button
                type="button"
                className="btn btn-primary ed-btn-jakarta"
                onClick={() => onSelectExample(displayedExample)}
              >
                <span>Load in workspace</span>
                <ArrowRight size={17} aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
