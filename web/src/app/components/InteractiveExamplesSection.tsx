import {exampleText, regionalHighlights} from '../i18n/examples';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type FocusEvent,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
} from 'react';
import { ArrowRight } from 'lucide-react';
import type { ExampleId, ExampleRequestItem } from '../data/exampleLibrary';
import { useLanguage } from '../i18n';
import {
  AUTOPLAY_LABELS,
  useDocumentVisible,
  usePausableTimer,
  usePrefersReducedMotion,
  useViewportActive,
} from '../hooks/useAutoplay';
import {
  EXAMPLE_HIGHLIGHT_PHRASE,
  ExampleIllustration,
} from './ExampleIllustration';

const EXIT_DURATION_MS = 160;
const DRAW_SETTLE_MS = 1480;
const ROTATION_INTERVAL_MS = 8000;
const HOVER_RESUME_DELAY_MS = 2000;

function MinimalPlayIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M5 3.5l8 4.5-8 4.5V3.5z" />
    </svg>
  );
}

function MinimalPauseIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M5.5 3.5v9M10.5 3.5v9" />
    </svg>
  );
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
  const labels = AUTOPLAY_LABELS[language];
  const initialItem = examples[0]!;

  const reducedMotion = usePrefersReducedMotion();
  const isDocVisible = useDocumentVisible();
  const sectionRef = useRef<HTMLElement | null>(null);
  const isInView = useViewportActive(sectionRef, 0.18);

  const [selectedId, setSelectedId] = useState<ExampleId>(initialItem.id);
  const [displayedId, setDisplayedId] = useState<ExampleId>(initialItem.id);
  const [isExiting, setIsExiting] = useState(false);
  const [drawKey, setDrawKey] = useState(0);
  const [rotationKey, setRotationKey] = useState(0);

  // Manual Pause state (preserved when scrolling away and returning).
  // Also activated when the user manually picks an example until they click Play.
  const [userPaused, setUserPaused] = useState(false);
  const [isHovered, setIsHovered] = useState(false);
  const [isFocusWithin, setIsFocusWithin] = useState(false);
  const [animState, setAnimState] = useState<'pending' | 'draw' | 'settled'>('settled');

  const tablistRef = useRef<HTMLDivElement | null>(null);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const exitTimerRef = useRef<number | null>(null);
  const settleTimerRef = useRef<number | null>(null);
  const hoverResumeTimerRef = useRef<number | null>(null);
  const hasEnteredOnceRef = useRef(false);

  const [indicator, setIndicator] = useState<{
    left: number;
    top: number;
    width: number;
    ready: boolean;
  }>({ left: 0, top: 0, width: 0, ready: false });

  const displayedExample =
    examples.find((item) => item.id === displayedId) ?? initialItem;
  const displayedCopy = t.examples[displayedExample.id];
  const highlightPhrase = language==='en' ? EXAMPLE_HIGHLIGHT_PHRASE[displayedExample.id] :
    regionalHighlights[language][displayedExample.id];

  const scheduleSettle = useCallback(() => {
    if (settleTimerRef.current !== null) {
      window.clearTimeout(settleTimerRef.current);
    }
    settleTimerRef.current = window.setTimeout(() => {
      settleTimerRef.current = null;
      setAnimState('settled');
    }, DRAW_SETTLE_MS);
  }, []);

  useEffect(() => {
    return () => {
      if (exitTimerRef.current !== null) window.clearTimeout(exitTimerRef.current);
      if (settleTimerRef.current !== null) window.clearTimeout(settleTimerRef.current);
      if (hoverResumeTimerRef.current !== null) window.clearTimeout(hoverResumeTimerRef.current);
    };
  }, []);

  // First meaningful viewport entry plays the initial Bakery draw smoothly.
  useEffect(() => {
    if (reducedMotion) {
      setAnimState('settled');
      return;
    }
    if (isInView && !hasEnteredOnceRef.current) {
      hasEnteredOnceRef.current = true;
      setDrawKey((k) => k + 1);
      setAnimState('draw');
      scheduleSettle();
    }
  }, [isInView, reducedMotion, scheduleSettle]);

  // Measure gliding royal-blue underline cleanly across columns, rows, resizes, and language switches.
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

  const transitionToExample = useCallback(
    (nextId: ExampleId, resetRotation: boolean) => {
      setSelectedId(nextId);
      if (resetRotation) {
        setRotationKey((k) => k + 1);
      }

      if (exitTimerRef.current !== null) {
        window.clearTimeout(exitTimerRef.current);
        exitTimerRef.current = null;
      }

      if (reducedMotion) {
        setDisplayedId(nextId);
        setIsExiting(false);
        setAnimState('settled');
        return;
      }

      setIsExiting(true);
      exitTimerRef.current = window.setTimeout(() => {
        exitTimerRef.current = null;
        hasEnteredOnceRef.current = true;
        setDisplayedId(nextId);
        setIsExiting(false);
        setDrawKey((k) => k + 1);
        setAnimState('draw');
        scheduleSettle();
      }, EXIT_DURATION_MS);
    },
    [reducedMotion, scheduleSettle]
  );

  // Automatic rotation active only when visible, tab active, not manually paused, not hovered, and not focused.
  const isRotationActive =
    !reducedMotion &&
    isInView &&
    isDocVisible &&
    !userPaused &&
    !isHovered &&
    !isFocusWithin;

  const advanceToNextExample = useCallback(() => {
    const currentIndex = examples.findIndex((item) => item.id === selectedId);
    const nextIndex = (currentIndex + 1) % examples.length;
    const nextItem = examples[nextIndex];
    if (nextItem) {
      transitionToExample(nextItem.id, true);
    }
  }, [examples, selectedId, transitionToExample]);

  usePausableTimer({
    active: isRotationActive,
    durationMs: ROTATION_INTERVAL_MS,
    resetKey: rotationKey,
    onComplete: advanceToNextExample,
  });

  const handleManualSelect = useCallback(
    (nextId: ExampleId) => {
      // Manual selection pauses autoplay until user explicitly clicks Play.
      if (hoverResumeTimerRef.current !== null) {
        window.clearTimeout(hoverResumeTimerRef.current);
        hoverResumeTimerRef.current = null;
      }
      setUserPaused(true);
      if (nextId !== selectedId) {
        transitionToExample(nextId, true);
      }
    },
    [selectedId, transitionToExample]
  );

  const handleToggleAutoplay = () => {
    if (reducedMotion) return;
    if (hoverResumeTimerRef.current !== null) {
      window.clearTimeout(hoverResumeTimerRef.current);
      hoverResumeTimerRef.current = null;
    }
    setUserPaused((prev) => {
      const nextPaused = !prev;
      if (!nextPaused) {
        setIsHovered(false);
      }
      return nextPaused;
    });
  };

  const handlePreviewPointerEnter = (event: PointerEvent<HTMLDivElement>) => {
    if (event.pointerType === 'touch') return;
    if (hoverResumeTimerRef.current !== null) {
      window.clearTimeout(hoverResumeTimerRef.current);
      hoverResumeTimerRef.current = null;
    }
    setIsHovered(true);
  };

  const handlePreviewPointerLeave = (event: PointerEvent<HTMLDivElement>) => {
    if (event.pointerType === 'touch') return;
    if (hoverResumeTimerRef.current !== null) {
      window.clearTimeout(hoverResumeTimerRef.current);
    }
    hoverResumeTimerRef.current = window.setTimeout(() => {
      hoverResumeTimerRef.current = null;
      setIsHovered(false);
    }, HOVER_RESUME_DELAY_MS);
  };

  const handlePreviewFocusCapture = () => {
    setIsFocusWithin(true);
  };

  const handlePreviewBlurCapture = (event: FocusEvent<HTMLDivElement>) => {
    const nextTarget = event.relatedTarget as Node | null;
    if (!nextTarget || !event.currentTarget.contains(nextTarget)) {
      setIsFocusWithin(false);
    }
  };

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
        handleManualSelect(target.id);
        tabRefs.current[nextIndex]?.focus();
      }
    }
  };

  const isPlayingVisual = !reducedMotion && !userPaused;
  const showProgressBar = !reducedMotion && !userPaused;

  return (
    <section
      ref={sectionRef}
      id="examples"
      className="ed-section ex2-section"
      aria-labelledby="examples-heading"
      data-autoplay={isRotationActive ? 'running' : 'paused'}
    >
      <div className="container ex2-stack">
        <div className="ed-section-row">
          <div>
            <span className="ed-eyebrow">{language === "en" ? "Interactive Examples" : t.nav.examples}</span>
            <h2 id="examples-heading" className="ed-h2">
              {t.landing.examplesHeading}
            </h2>
          </div>

          <div className="ex2-lead-group">
            <p className="ed-section-lead">{t.landing.examplesLead}</p>
            <button
              type="button"
              className="autoplay-toggle"
              onClick={handleToggleAutoplay}
              disabled={reducedMotion}
              aria-label={isPlayingVisual ? labels.examplesPause : labels.examplesPlay}
              aria-pressed={!isPlayingVisual}
            >
              {isPlayingVisual ? <MinimalPauseIcon /> : <MinimalPlayIcon />}
              <span>{isPlayingVisual ? t.demo.pause : t.demo.play}</span>
            </button>
          </div>
        </div>

        <div
          ref={tablistRef}
          className="ex2-tabs"
          role="tablist"
          aria-label={t.nav.examples}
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
                onClick={() => handleManualSelect(item.id)}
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
          onPointerEnter={handlePreviewPointerEnter}
          onPointerLeave={handlePreviewPointerLeave}
          onFocusCapture={handlePreviewFocusCapture}
          onBlurCapture={handlePreviewBlurCapture}
        >
          <div
            key={`illus-${displayedExample.id}-${drawKey}`}
            className="ex2-preview__illus"
            data-anim={reducedMotion ? 'settled' : animState}
          >
            <ExampleIllustration
              id={displayedExample.id}
              drawKey={drawKey}
              state={reducedMotion ? 'settled' : animState}
            />
          </div>

          <div
            key={`${displayedExample.id}-${drawKey}`}
            className="ex2-preview__content"
            data-anim={reducedMotion ? 'settled' : animState}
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
                exampleText(displayedExample, language),
                highlightPhrase,
                `${displayedExample.id}-${drawKey}`,
                reducedMotion ? 'settled' : animState
              )}
            </p>

            <p className="ex2-preview__note">{displayedCopy?.description}</p>

            <div className="ex2-preview__actions">
              <button
                type="button"
                className="btn btn-primary ed-btn-jakarta"
                onClick={() => onSelectExample(displayedExample)}
              >
                <span>{language === 'hi' ? 'कार्यस्थल में खोलें' : language === 'mr' ? 'कार्यक्षेत्रात उघडा' : 'Load in workspace'}</span>
                <ArrowRight size={17} aria-hidden="true" />
              </button>
            </div>
          </div>

          {showProgressBar && (
            <div className="ex2-progress" aria-hidden="true">
              <span
                key={`prog-${rotationKey}`}
                className="ex2-progress__bar"
                data-running={isRotationActive ? 'true' : 'false'}
              />
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
