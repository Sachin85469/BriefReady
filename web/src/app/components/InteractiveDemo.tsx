import { useEffect, useState } from 'react';
import { ArrowRight, Pause, Play, RotateCcw } from 'lucide-react';
import { useLanguage } from '../i18n';

interface InteractiveDemoProps {
  readonly playTrigger: number;
  readonly onOpenExample: () => void;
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
  }
> = {
  site: {
    note: 'Linked: "modern studio website" → Confirmed deliverable',
    handNote: 'Confirmed core deliverable ↑',
    row: 'site',
  },
  timeline: {
    note: 'Linked: "quickly" → Flagged amber to confirm launch date',
    handNote: 'Ask exact target date ↑',
    row: 'payments',
  },
  payments: {
    note: 'Linked: "Maybe add booking & payments later" → Queued as Q1',
    handNote: 'Clarify launch vs Phase 2? ↑',
    row: 'payments',
  },
  images: {
    note: 'Linked: "can you handle image sizing?" → Queued as Q2',
    handNote: 'Confirm photo count & edits ↑',
    row: 'images',
  },
  login: {
    note: 'Linked: "No customer login for launch" → Marked Excluded',
    handNote: 'Explicitly excluded from v1 ↑',
    row: 'login',
  },
};

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Overlapping two-sheet editorial proofreading demonstration from Stitch HomeFinal.html.
 * Demonstrates client message wording -> hand-drawn ink & highlights -> evidence-linked brief.
 */
export function InteractiveDemo({
  playTrigger,
  onOpenExample,
}: InteractiveDemoProps) {
  const { t } = useLanguage();
  const [stage, setStage] = useState<StageNumber>(3);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [typedCount, setTypedCount] = useState<number>(DEMO_TYPING_TEXT.length);
  const [activePhrase, setActivePhrase] = useState<PhraseKey>('payments');

  useEffect(() => {
    if (playTrigger === 0) return;
    if (prefersReducedMotion()) {
      setStage(3);
      setActivePhrase('payments');
      setTypedCount(DEMO_TYPING_TEXT.length);
      setIsPlaying(false);
      return;
    }
    setStage(1);
    setTypedCount(0);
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
    }, 26);
    return () => window.clearTimeout(timer);
  }, [isPlaying, stage, typedCount]);

  useEffect(() => {
    if (!isPlaying || stage !== 2) return;
    const timer = window.setTimeout(() => {
      setStage(3);
      setActivePhrase('payments');
      setIsPlaying(false);
    }, 950);
    return () => window.clearTimeout(timer);
  }, [isPlaying, stage]);

  const handleSelectStage = (target: StageNumber) => {
    setStage(target);
    setTypedCount(DEMO_TYPING_TEXT.length);
    setIsPlaying(false);
  };

  const handleSelectPhrase = (phrase: PhraseKey) => {
    setStage(3);
    setTypedCount(DEMO_TYPING_TEXT.length);
    setIsPlaying(false);
    setActivePhrase(phrase);
  };

  const handleTogglePlay = () => {
    if (isPlaying) {
      setIsPlaying(false);
      setTypedCount(DEMO_TYPING_TEXT.length);
      setStage(3);
      return;
    }
    if (prefersReducedMotion()) {
      setStage(3);
      setActivePhrase('payments');
      return;
    }
    setStage(1);
    setTypedCount(0);
    setIsPlaying(true);
  };

  const handleReplay = () => {
    if (prefersReducedMotion()) {
      setStage(3);
      setActivePhrase('payments');
      setIsPlaying(false);
      return;
    }
    setStage(1);
    setTypedCount(0);
    setIsPlaying(true);
  };

  const detail = PHRASE_DETAILS[activePhrase];
  const isTyping = isPlaying && stage === 1 && typedCount < DEMO_TYPING_TEXT.length;

  return (
    <div id="product-demo" className="ed-demo" aria-label={t.demo.ariaLabel}>
      {/* Stage Pills + Play / Pause / Replay Controls */}
      <div className="ed-demo__topbar">
        <div className="ed-demo__stages" role="tablist" aria-label={t.demo.stagesAria}>
          <button
            type="button"
            role="tab"
            aria-selected={stage === 1}
            className="ed-stage-pill"
            onClick={() => handleSelectStage(1)}
          >
            1. Client message
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={stage === 2}
            className="ed-stage-pill"
            onClick={() => handleSelectStage(2)}
          >
            2. Ink &amp; highlights
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={stage === 3}
            className="ed-stage-pill"
            onClick={() => handleSelectStage(3)}
          >
            3. Structured brief
          </button>
        </div>

        <div className="ed-demo__playback" aria-label="Playback controls">
          <button
            type="button"
            className="icon-ctrl"
            onClick={handleTogglePlay}
          >
            {isPlaying ? (
              <>
                <Pause size={14} aria-hidden="true" />
                <span>{t.demo.pause}</span>
              </>
            ) : (
              <>
                <Play size={14} aria-hidden="true" />
                <span>{t.demo.play}</span>
              </>
            )}
          </button>
          <button
            type="button"
            className="icon-ctrl"
            onClick={handleReplay}
            aria-label={t.demo.replayAria}
          >
            <RotateCcw size={14} aria-hidden="true" />
            <span>{t.demo.replay}</span>
          </button>
        </div>
      </div>

      {/* Overlapping Two-Sheet Editorial Composition */}
      <div className="ed-sheets">
        {/* Sheet 1: Annotated Client Email */}
        <div className="ed-sheet ed-sheet--source">
          <div className="ed-sheet__meta">
            <span className="mono-meta">CLIENT EMAIL · ORIGINAL WORDING</span>
            <span className="ed-hand-tag" aria-hidden="true">proofread</span>
          </div>

          {isTyping ? (
            <p className="ed-message ed-typing-line">
              {DEMO_TYPING_TEXT.slice(0, typedCount)}
              <span className="typing-cursor" aria-hidden="true" />
            </p>
          ) : (
            <div className="ed-message">
              <p>
                &ldquo;Hi, we need a{' '}
                <button
                  type="button"
                  className={`phrase-btn${activePhrase === 'site' ? ' is-active' : ''}`}
                  onClick={() => handleSelectPhrase('site')}
                >
                  <span className="marker-yellow">modern studio website</span>
                </button>{' '}
                <button
                  type="button"
                  className={`phrase-btn${activePhrase === 'timeline' ? ' is-active' : ''}`}
                  onClick={() => handleSelectPhrase('timeline')}
                >
                  <span className="wavy-amber">quickly</span>
                </button>
                .
              </p>
              <p>
                <button
                  type="button"
                  className={`phrase-btn${activePhrase === 'payments' ? ' is-active' : ''}`}
                  onClick={() => handleSelectPhrase('payments')}
                >
                  <span className="marker-yellow">
                    Maybe add booking &amp; payments later.
                  </span>
                </button>{' '}
                We have some photos —{' '}
                <button
                  type="button"
                  className={`phrase-btn${activePhrase === 'images' ? ' is-active' : ''}`}
                  onClick={() => handleSelectPhrase('images')}
                >
                  <span className="wavy-amber">can you handle image sizing?</span>
                </button>
              </p>
              <p>
                <button
                  type="button"
                  className={`phrase-btn${activePhrase === 'login' ? ' is-active' : ''}`}
                  onClick={() => handleSelectPhrase('login')}
                >
                  <span className="excl-mark">
                    No customer login for launch.
                  </span>
                </button>
                &rdquo;
              </p>
            </div>
          )}

          {/* Hand-drawn Royal Blue Ink Annotation Arrow */}
          <div
            className="ed-ink-layer"
            style={{ opacity: stage === 1 ? 0.2 : 1 }}
          >
            <svg
              className="ed-ink-svg"
              viewBox="0 0 380 56"
              fill="none"
              aria-hidden="true"
            >
              <path
                className="ink-draw"
                d="M18 10C48 34 118 32 186 22C242 14 288 26 326 44"
                stroke="#3048D8"
                strokeWidth="2"
                strokeLinecap="round"
                strokeDasharray="5 4"
              />
              <path
                className="ink-draw"
                d="M316 39L328 45L320 53"
                stroke="#3048D8"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <text
                x="14"
                y="48"
                fill="#3048D8"
                fontFamily="'Caveat', cursive"
                fontSize="21"
              >
                {detail.handNote}
              </text>
            </svg>
            <span className="ed-trace-note">{detail.note}</span>
          </div>
        </div>

        {/* Sheet 2 (Overlapping Front): Structured Project Brief */}
        <div
          className="ed-sheet ed-sheet--brief"
          style={{ opacity: stage === 3 ? 1 : 0.36 }}
        >
          <div className="ed-sheet__meta ed-sheet__meta--brief">
            <div>
              <span className="ed-brief-title">Structured Project Brief</span>
              <span className="mono-meta">Evidence-linked findings</span>
            </div>
            <span className="status-badge status-badge--confirmed">
              <svg
                width="14"
                height="14"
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

          <div className="ed-brief-rows">
            <button
              type="button"
              className={`ed-brief-row${detail.row === 'site' ? ' is-selected' : ''}`}
              onClick={() => handleSelectPhrase('site')}
            >
              <span className="ed-brief-row__left">
                <svg
                  width="18"
                  height="18"
                  viewBox="0 0 18 18"
                  fill="none"
                  aria-hidden="true"
                >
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
              className={`ed-brief-row${detail.row === 'payments' ? ' is-selected' : ''}`}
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
              className={`ed-brief-row${detail.row === 'images' ? ' is-selected' : ''}`}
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
              className={`ed-brief-row${detail.row === 'login' ? ' is-selected' : ''}`}
              onClick={() => handleSelectPhrase('login')}
            >
              <span className="ed-brief-row__left">
                <span className="ed-dot ed-dot--excluded" aria-hidden="true">—</span>
                <span>Customer login</span>
              </span>
              <span className="mono-meta ed-txt-excluded">Excluded</span>
            </button>
          </div>

          <div className="ed-sheet__footer">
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
      </div>
    </div>
  );
}
