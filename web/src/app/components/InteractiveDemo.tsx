import { useEffect, useState } from 'react';
import { ArrowRight, Pause, Play, RotateCcw } from 'lucide-react';
import { useLanguage } from '../i18n';

interface InteractiveDemoProps {
  readonly playTrigger: number;
  readonly onOpenExample: () => void;
  readonly onPlayingChange?: (playing: boolean) => void;
}

type StageNumber = 1 | 2 | 3;
type PhraseKey = 'site' | 'timeline' | 'payments' | 'images' | 'login';

const DEMO_TYPING_TEXT =
  '"Hi, we need a modern studio website quickly. Maybe add booking & payments later. We have some photos — can you handle image sizing? No customer login for launch."';

const PHRASE_DETAILS: Record<
  PhraseKey,
  {
    readonly note: string;
    readonly handNote: string;
    readonly row: 'site' | 'payments' | 'images' | 'login';
    readonly arrowStartX: number;
  }
> = {
  site: {
    note: 'Confirmed core deliverable',
    handNote: 'Confirmed scope',
    row: 'site',
    arrowStartX: 140,
  },
  timeline: {
    note: 'Flagged amber — confirm exact launch date',
    handNote: 'Ask target date?',
    row: 'payments',
    arrowStartX: 255,
  },
  payments: {
    note: 'Clarify launch vs Phase 2 — queued as Q1',
    handNote: 'Clarify launch vs Phase 2?',
    row: 'payments',
    arrowStartX: 108,
  },
  images: {
    note: 'Confirm photo count & edits — queued as Q2',
    handNote: 'Who handles image edits?',
    row: 'images',
    arrowStartX: 295,
  },
  login: {
    note: 'Explicitly excluded from launch scope',
    handNote: 'Excluded from launch',
    row: 'login',
    arrowStartX: 98,
  },
};

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Single continuous editorial document panel combining the annotated client message,
 * connected royal-blue ink clarification arrow, and evidence-linked structured brief.
 */
export function InteractiveDemo({
  playTrigger,
  onOpenExample,
  onPlayingChange,
}: InteractiveDemoProps) {
  const { t } = useLanguage();
  const [stage, setStage] = useState<StageNumber>(3);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [isPausedMidRun, setIsPausedMidRun] = useState<boolean>(false);
  const [typedCount, setTypedCount] = useState<number>(DEMO_TYPING_TEXT.length);
  const [activePhrase, setActivePhrase] = useState<PhraseKey>('payments');

  useEffect(() => {
    onPlayingChange?.(isPlaying);
  }, [isPlaying, onPlayingChange]);

  useEffect(() => {
    if (playTrigger === 0) return;
    if (prefersReducedMotion()) {
      setStage(3);
      setActivePhrase('payments');
      setTypedCount(DEMO_TYPING_TEXT.length);
      setIsPlaying(false);
      setIsPausedMidRun(false);
      return;
    }
    setStage(1);
    setTypedCount(0);
    setIsPausedMidRun(false);
    setIsPlaying(true);
  }, [playTrigger]);

  useEffect(() => {
    if (!isPlaying || stage !== 1) return;
    if (typedCount >= DEMO_TYPING_TEXT.length) {
      const pause = window.setTimeout(() => setStage(2), 450);
      return () => window.clearTimeout(pause);
    }
    const timer = window.setTimeout(() => {
      setTypedCount((count) => Math.min(DEMO_TYPING_TEXT.length, count + 5));
    }, 24);
    return () => window.clearTimeout(timer);
  }, [isPlaying, stage, typedCount]);

  useEffect(() => {
    if (!isPlaying || stage !== 2) return;
    const timer = window.setTimeout(() => {
      setStage(3);
      setActivePhrase('payments');
      setIsPlaying(false);
      setIsPausedMidRun(false);
    }, 1050);
    return () => window.clearTimeout(timer);
  }, [isPlaying, stage]);

  const handleSelectStage = (target: StageNumber) => {
    setStage(target);
    setTypedCount(DEMO_TYPING_TEXT.length);
    setIsPlaying(false);
    setIsPausedMidRun(false);
  };

  const handleSelectPhrase = (phrase: PhraseKey) => {
    setStage(3);
    setTypedCount(DEMO_TYPING_TEXT.length);
    setIsPlaying(false);
    setIsPausedMidRun(false);
    setActivePhrase(phrase);
  };

  const handleTogglePlayback = () => {
    if (isPlaying) {
      setIsPlaying(false);
      setIsPausedMidRun(true);
      return;
    }
    if (isPausedMidRun) {
      setIsPausedMidRun(false);
      setIsPlaying(true);
      return;
    }
    if (prefersReducedMotion()) {
      setStage(3);
      setActivePhrase('payments');
      return;
    }
    setStage(1);
    setTypedCount(0);
    setIsPausedMidRun(false);
    setIsPlaying(true);
  };

  const handleReplay = () => {
    if (prefersReducedMotion()) {
      setStage(3);
      setActivePhrase('payments');
      setIsPlaying(false);
      setIsPausedMidRun(false);
      return;
    }
    setStage(1);
    setTypedCount(0);
    setIsPausedMidRun(false);
    setIsPlaying(true);
  };

  const detail = PHRASE_DETAILS[activePhrase];
  const isTyping =
    (isPlaying || (isPausedMidRun && stage === 1)) &&
    stage === 1 &&
    typedCount < DEMO_TYPING_TEXT.length;
  const showHighlights = stage >= 2;
  const showBrief = stage === 3;
  const playbackLabel = isPlaying
    ? t.demo.pause
    : isPausedMidRun
      ? t.demo.resume
      : t.demo.play;

  return (
    <div id="product-demo" className="ed-doc" aria-label={t.demo.ariaLabel}>
      {/* Unified Panel Top Bar: Stage Controls + Play / Pause / Resume / Replay */}
      <div className="ed-doc__bar">
        <div
          className="ed-doc__stages"
          role="tablist"
          aria-label={t.demo.stagesAria}
        >
          <button
            type="button"
            role="tab"
            aria-selected={stage === 1}
            className="ed-stage-pill"
            onClick={() => handleSelectStage(1)}
          >
            {t.demo.stage1}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={stage === 2}
            className="ed-stage-pill"
            onClick={() => handleSelectStage(2)}
          >
            {t.demo.stage2}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={stage === 3}
            className="ed-stage-pill"
            onClick={() => handleSelectStage(3)}
          >
            {t.demo.stage5}
          </button>
        </div>

        <div className="ed-doc__controls" aria-label="Playback controls">
          <button
            type="button"
            className="icon-ctrl"
            onClick={handleTogglePlayback}
          >
            {isPlaying ? (
              <Pause size={13} aria-hidden="true" />
            ) : (
              <Play size={13} aria-hidden="true" />
            )}
            <span>{playbackLabel}</span>
          </button>
          <button
            type="button"
            className="icon-ctrl"
            onClick={handleReplay}
            aria-label={t.demo.replayAria}
          >
            <RotateCcw size={13} aria-hidden="true" />
            <span>{t.demo.replay}</span>
          </button>
        </div>
      </div>

      {/* Section 1: Annotated Client Message */}
      <div className="ed-doc__section">
        <div className="ed-doc__meta">
          <span className="mono-meta">CLIENT EMAIL · ORIGINAL WORDING</span>
          <span className="ed-hand-tag" aria-hidden="true">proofread</span>
        </div>

        {isTyping ? (
          <p className="ed-doc__message ed-doc__typing">
            {DEMO_TYPING_TEXT.slice(0, typedCount)}
            {isPlaying && <span className="typing-cursor" aria-hidden="true" />}
          </p>
        ) : (
          <div key={stage} className="ed-doc__message ed-doc__stage-swap">
            <p>
              &ldquo;Hi, we need a{' '}
              <button
                type="button"
                className={`phrase-btn${activePhrase === 'site' && showHighlights ? ' is-active' : ''}`}
                onClick={() => handleSelectPhrase('site')}
              >
                <span className={showHighlights ? 'marker-yellow marker-yellow--anim' : undefined}>
                  modern studio website
                </span>
              </button>{' '}
              <button
                type="button"
                className={`phrase-btn${activePhrase === 'timeline' && showHighlights ? ' is-active' : ''}`}
                onClick={() => handleSelectPhrase('timeline')}
              >
                <span className={showHighlights ? 'wavy-amber' : undefined}>
                  quickly
                </span>
              </button>
              .{' '}
              <button
                type="button"
                className={`phrase-btn${activePhrase === 'payments' && showHighlights ? ' is-active' : ''}`}
                onClick={() => handleSelectPhrase('payments')}
              >
                <span className={showHighlights ? 'marker-yellow marker-yellow--anim' : undefined}>
                  Maybe add booking &amp; payments later.
                </span>
              </button>{' '}
              We have some photos —{' '}
              <button
                type="button"
                className={`phrase-btn${activePhrase === 'images' && showHighlights ? ' is-active' : ''}`}
                onClick={() => handleSelectPhrase('images')}
              >
                <span className={showHighlights ? 'wavy-amber' : undefined}>
                  can you handle image sizing?
                </span>
              </button>{' '}
              <button
                type="button"
                className={`phrase-btn${activePhrase === 'login' && showHighlights ? ' is-active' : ''}`}
                onClick={() => handleSelectPhrase('login')}
              >
                <span className={showHighlights ? 'excl-mark' : undefined}>
                  No customer login for launch.
                </span>
              </button>
              &rdquo;
            </p>
          </div>
        )}
      </div>

      {/* Connected Ink Arrow Bridge (zero negative margins, clean flow) */}
      <div
        className={`ed-doc__connector${showHighlights ? ' is-visible' : ''}`}
        aria-live="polite"
      >
        <svg
          className="ed-doc__arrow-svg"
          viewBox="0 0 360 32"
          fill="none"
          aria-hidden="true"
        >
          <path
            key={`${activePhrase}-${stage}`}
            className="ink-draw"
            d={`M${detail.arrowStartX} 2 C${detail.arrowStartX} 18, 178 14, 178 26`}
            stroke="#3048D8"
            strokeWidth="1.75"
            strokeLinecap="round"
            strokeDasharray="4 3"
          />
          <path
            key={`head-${activePhrase}-${stage}`}
            className="ink-draw"
            d="M173 22 L178 28 L183 22"
            stroke="#3048D8"
            strokeWidth="1.75"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
        <div className="ed-doc__connector-copy">
          <span className="ed-hand-note">{detail.handNote}</span>
          <span className="ed-doc__trace">{detail.note}</span>
        </div>
      </div>

      {/* Section 2: Structured Project Brief */}
      <div className={`ed-doc__section ed-doc__section--brief${showBrief ? '' : ' is-dimmed'}`}>
        <div className="ed-doc__meta">
          <span className="ed-brief-title">Structured Project Brief</span>
          <span className="status-badge status-badge--confirmed">
            <svg
              width="13"
              height="13"
              viewBox="0 0 16 16"
              fill="none"
              aria-hidden="true"
            >
              <path
                className="check-draw"
                d="M3 8.5L6.5 12L13 4.5"
                stroke="#1B4D3E"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            <span>Ready</span>
          </span>
        </div>

        <div className="ed-doc__rows">
          <button
            type="button"
            className={`ed-doc__row${showBrief && detail.row === 'site' ? ' is-selected' : ''}`}
            onClick={() => handleSelectPhrase('site')}
          >
            <span className="ed-brief-row__left">
              <svg width="16" height="16" viewBox="0 0 18 18" fill="none" aria-hidden="true">
                <circle cx="9" cy="9" r="8" fill="#EAF2EE" />
                <path
                  className="check-draw"
                  d="M5.5 9.5L8 12L12.5 6.5"
                  stroke="#1B4D3E"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
              <span>Studio website build</span>
            </span>
            <span className="mono-meta ed-txt-confirmed">Confirmed</span>
          </button>

          <button
            type="button"
            className={`ed-doc__row${showBrief && detail.row === 'payments' ? ' is-selected' : ''}`}
            onClick={() => handleSelectPhrase('payments')}
          >
            <span className="ed-brief-row__left">
              <span className="ed-dot ed-dot--unclear" aria-hidden="true">?</span>
              <span>Booking &amp; payments · Phase 2?</span>
            </span>
            <span className="mono-meta ed-txt-unclear">Ask Q1</span>
          </button>

          <button
            type="button"
            className={`ed-doc__row${showBrief && detail.row === 'images' ? ' is-selected' : ''}`}
            onClick={() => handleSelectPhrase('images')}
          >
            <span className="ed-brief-row__left">
              <span className="ed-dot ed-dot--unclear" aria-hidden="true">?</span>
              <span>Photo sizing &amp; retouching</span>
            </span>
            <span className="mono-meta ed-txt-unclear">Ask Q2</span>
          </button>

          <button
            type="button"
            className={`ed-doc__row${showBrief && detail.row === 'login' ? ' is-selected' : ''}`}
            onClick={() => handleSelectPhrase('login')}
          >
            <span className="ed-brief-row__left">
              <span className="ed-dot ed-dot--excluded" aria-hidden="true">—</span>
              <span>Customer login</span>
            </span>
            <span className="mono-meta ed-txt-excluded">Excluded</span>
          </button>
        </div>
      </div>

      {/* Panel Footer */}
      <div className="ed-doc__footer">
        <span className="example-pill">{t.demo.exampleTag}</span>
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={onOpenExample}
        >
          <span>{t.demo.openInEditor}</span>
          <ArrowRight size={14} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
