import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { useLanguage } from '../i18n';
import type { LanguageCode } from '../i18n/translations';
import {
  useDocumentVisible,
  usePausableTimer,
  usePrefersReducedMotion,
  useViewportActive,
} from '../hooks/useAutoplay';

type Phase = 'idle' | 'step1' | 'step2' | 'step3' | 'hold';
type TraceDirection = 'forward' | 'reverse';
type TraceState = {
  readonly index: 0 | 1 | 2;
  readonly direction: TraceDirection;
  readonly run: number;
};

const PHASE_DURATION_MS: Readonly<Record<Exclude<Phase, 'idle'>, number>> = {
  step1: 2000, // 0–2s
  step2: 2000, // 2–4s
  step3: 2000, // 4–6s
  hold: 4000,  // 6–10s
};

const RESUME_DELAY_MS = 1500;

interface BaCopy {
  readonly eyebrow: string;
  readonly heading: string;
  readonly beforeLabel: string;
  readonly beforeNote: string;
  readonly afterLabel: string;
  readonly afterNote: string;
  readonly footnote: string;
  readonly cta: string;
  readonly pauseAria: string;
  readonly playAria: string;
  readonly badges: readonly [string, string, string];
  readonly summaries: readonly [string, string, string];
}

const BA_COPY: Readonly<Record<LanguageCode, BaCopy>> = {
  en: {
    eyebrow: 'Before & After',
    heading: 'What’s clear? What needs an answer?',
    beforeLabel: 'BEFORE · UNSTRUCTURED EMAIL',
    beforeNote: 'Fictional example',
    afterLabel: 'AFTER · BRIEFREADY SUMMARY',
    afterNote: 'evidence-linked',
    footnote:
      '“Soon” leaves the launch date open. “Appointment requests” doesn’t specify how booking works.',
    cta: 'Open brief workspace',
    pauseAria: 'Pause evidence comparison animation',
    playAria: 'Play evidence comparison animation',
    badges: ['Requested', 'Clarify', 'Excluded'],
    summaries: [
      '5-page clinic website with online appointment requests',
      'When should it launch? Do patients need a live calendar or a request form?',
      'Patient portal login at launch',
    ],
  },
  hi: {
    eyebrow: 'पहले और बाद में',
    heading: 'क्या स्पष्ट है? किस बात का जवाब चाहिए?',
    beforeLabel: 'पहले · अनगढ़ ईमेल',
    beforeNote: 'काल्पनिक उदाहरण',
    afterLabel: 'बाद में · BriefReady सारांश',
    afterNote: 'प्रमाण से जुड़ा',
    footnote:
      '“जल्दी” से लॉन्च की तारीख़ खुली रह जाती है। “अपॉइंटमेंट अनुरोध” में बुकिंग का तरीका साफ़ नहीं है।',
    cta: 'ब्रीफ़ वर्कस्पेस खोलें',
    pauseAria: 'साक्ष्य तुलना एनिमेशन रोकें',
    playAria: 'साक्ष्य तुलना एनिमेशन चलाएँ',
    badges: ['अनुरोधित', 'स्पष्ट करें', 'शामिल नहीं'],
    summaries: [
      'ऑनलाइन अपॉइंटमेंट अनुरोध वाली 5-पेज क्लिनिक वेबसाइट',
      'लॉन्च कब होना चाहिए? क्या मरीजों के लिए लाइव कैलेंडर चाहिए या अनुरोध फ़ॉर्म?',
      'लॉन्च पर पेशेंट पोर्टल लॉगिन',
    ],
  },
  mr: {
    eyebrow: 'आधी आणि नंतर',
    heading: 'काय स्पष्ट आहे? कोणत्या प्रश्नांची उत्तरे हवीत?',
    beforeLabel: 'आधी · असंरचित ईमेल',
    beforeNote: 'काल्पनिक उदाहरण',
    afterLabel: 'नंतर · BriefReady सारांश',
    afterNote: 'पुराव्याशी जोडलेले',
    footnote:
      '“लवकर” मुळे लॉन्चची तारीख अस्पष्ट राहते. “भेटीची विनंती” मध्ये बुकिंग कशी असेल हे सांगितलेले नाही.',
    cta: 'ब्रीफ वर्कस्पेस उघडा',
    pauseAria: 'पुरावा तुलना अ‍ॅनिमेशन थांबवा',
    playAria: 'पुरावा तुलना अ‍ॅनिमेशन सुरू करा',
    badges: ['मागणी केलेले', 'स्पष्ट करा', 'वगळलेले'],
    summaries: [
      'ऑनलाइन अपॉइंटमेंट विनंतीसह 5-पानांची क्लिनिक वेबसाइट',
      'वेबसाइट कधी सुरू करायची? रुग्णांसाठी लाइव्ह कॅलेंडर हवे की विनंती फॉर्म?',
      'लॉन्चच्या वेळी पेशंट पोर्टल लॉगिन',
    ],
  },
};

/** Exact original fictional email split into 3 aligned groups without rewriting. */
const SOURCE_GROUPS: readonly {
  readonly before: string;
  readonly highlight: string;
  readonly after: string;
}[] = [
  {
    before: '“Hey, we want a clean ',
    highlight: '5-page clinic website',
    after: ' with online appointment requests.',
  },
  {
    before: 'Needs to feel modern and ',
    highlight: 'go live soon',
    after: '.',
  },
  {
    before: 'Also maybe add patient portal login later, though ',
    highlight: 'not for launch',
    after: '. Let us know cost!”',
  },
];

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

/** Curved horizontal royal-blue hand-drawn connecting arrow (desktop). */
function DesktopArrow({
  index,
  state,
  direction,
  animKey,
  paused,
}: {
  readonly index: 0 | 1 | 2;
  readonly state: 'waiting' | 'active' | 'done' | 'static';
  readonly direction: TraceDirection;
  readonly animKey: string;
  readonly paused: boolean;
}) {
  const pathD =
    index === 0
      ? 'M2 15 C22 5, 42 25, 72 15'
      : index === 1
        ? 'M2 15 C24 23, 44 6, 72 15'
        : 'M2 14 C22 4, 44 24, 72 15';
  const headD =
    direction === 'reverse'
      ? 'M11 9.5 L2 15 L11.5 20.5'
      : 'M62.5 9.5 L72 15 L62.5 20.5';

  return (
    <svg
      key={animKey}
      className="ba-arrow ba-arrow--desktop"
      viewBox="0 0 76 30"
      fill="none"
      aria-hidden="true"
      focusable="false"
      data-state={state}
      data-dir={direction}
      data-paused={paused ? 'true' : 'false'}
    >
      <path
        className="ba-arrow__line"
        pathLength={1}
        d={pathD}
      />
      <path
        className="ba-arrow__head"
        pathLength={1}
        d={headD}
      />
    </svg>
  );
}

/** Short downward curved royal-blue ink arrow (mobile stacked layout). */
function MobileArrow({
  state,
  direction,
  animKey,
  paused,
}: {
  readonly state: 'waiting' | 'active' | 'done' | 'static';
  readonly direction: TraceDirection;
  readonly animKey: string;
  readonly paused: boolean;
}) {
  const headD =
    direction === 'reverse'
      ? 'M8.5 11 L14 2 L19.5 11'
      : 'M8.5 22 L14 31 L19.5 22';

  return (
    <svg
      key={animKey}
      className="ba-arrow ba-arrow--mobile"
      viewBox="0 0 28 34"
      fill="none"
      aria-hidden="true"
      focusable="false"
      data-state={state}
      data-dir={direction}
      data-paused={paused ? 'true' : 'false'}
    >
      <path
        className="ba-arrow__line"
        pathLength={1}
        d="M14 2 C7 11, 21 21, 14 31"
      />
      <path
        className="ba-arrow__head"
        pathLength={1}
        d={headD}
      />
    </svg>
  );
}

function StatusSymbol({ index, animateCheck }: { readonly index: 0 | 1 | 2; readonly animateCheck: boolean }) {
  if (index === 0) {
    return (
      <span className="ba-icon ba-icon--requested" aria-hidden="true">
        <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
          <path
            className={animateCheck ? 'ba-check-anim' : undefined}
            pathLength={1}
            d="M3.5 8.5l3 3 6-6.5"
          />
        </svg>
      </span>
    );
  }
  if (index === 1) {
    return (
      <span className="ba-icon ba-icon--clarify" aria-hidden="true">
        ?
      </span>
    );
  }
  return (
    <span className="ba-icon ba-icon--excluded" aria-hidden="true">
      −
    </span>
  );
}

interface BeforeAfterSectionProps {
  readonly onCreateBrief: () => void;
}

export function BeforeAfterSection({ onCreateBrief }: BeforeAfterSectionProps) {
  const { language, t } = useLanguage();
  const copy = BA_COPY[language];

  const sectionRef = useRef<HTMLElement | null>(null);
  const reducedMotion = usePrefersReducedMotion();
  const isDocVisible = useDocumentVisible();
  const isInView = useViewportActive(sectionRef, 0.18);

  const [userPaused, setUserPaused] = useState(false);
  const [phase, setPhase] = useState<Phase>('idle');
  const [cycle, setCycle] = useState(0);
  const [activeTrace, setActiveTrace] = useState<TraceState | null>(null);
  const [pinnedIndex, setPinnedIndex] = useState<0 | 1 | 2 | null>(null);
  const resumeTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (reducedMotion) {
      setPhase('hold');
      return;
    }
    if (phase === 'idle' && isInView && isDocVisible && !userPaused) {
      setPhase('step1');
      setCycle(1);
    }
  }, [reducedMotion, phase, isInView, isDocVisible, userPaused]);

  useEffect(() => {
    return () => {
      if (resumeTimerRef.current !== null) {
        window.clearTimeout(resumeTimerRef.current);
      }
    };
  }, []);

  const isInteracting = activeTrace !== null || pinnedIndex !== null;
  const isRunning =
    !reducedMotion &&
    isInView &&
    isDocVisible &&
    !userPaused &&
    !isInteracting &&
    phase !== 'idle';

  const currentDuration = phase === 'idle' ? 0 : PHASE_DURATION_MS[phase];

  const advancePhase = useCallback(() => {
    setPhase((prev) => {
      if (prev === 'step1') return 'step2';
      if (prev === 'step2') return 'step3';
      if (prev === 'step3') return 'hold';
      setCycle((c) => c + 1);
      return 'step1';
    });
  }, []);

  usePausableTimer({
    active: isRunning,
    durationMs: currentDuration,
    resetKey: `${cycle}-${phase}`,
    onComplete: advancePhase,
  });

  const startTrace = useCallback((index: 0 | 1 | 2, direction: TraceDirection) => {
    if (resumeTimerRef.current !== null) {
      window.clearTimeout(resumeTimerRef.current);
      resumeTimerRef.current = null;
    }
    setActiveTrace((prev) => ({
      index,
      direction,
      run: (prev?.run ?? 0) + 1,
    }));
  }, []);

  const endTrace = useCallback(() => {
    if (resumeTimerRef.current !== null) {
      window.clearTimeout(resumeTimerRef.current);
    }
    resumeTimerRef.current = window.setTimeout(() => {
      resumeTimerRef.current = null;
      setActiveTrace(null);
    }, RESUME_DELAY_MS);
  }, []);

  const togglePin = useCallback((index: 0 | 1 | 2, direction: TraceDirection) => {
    if (resumeTimerRef.current !== null) {
      window.clearTimeout(resumeTimerRef.current);
      resumeTimerRef.current = null;
    }
    setPinnedIndex((prev) => {
      if (prev === index) {
        setActiveTrace(null);
        return null;
      }
      setActiveTrace((old) => ({
        index,
        direction,
        run: (old?.run ?? 0) + 1,
      }));
      return index;
    });
  }, []);

  const handleTogglePlay = () => {
    if (reducedMotion) return;
    if (resumeTimerRef.current !== null) {
      window.clearTimeout(resumeTimerRef.current);
      resumeTimerRef.current = null;
    }
    setPinnedIndex(null);
    setActiveTrace(null);
    setUserPaused((prev) => {
      const next = !prev;
      if (!next && (phase === 'idle' || phase === 'hold')) {
        setPhase('step1');
        setCycle((c) => c + 1);
      }
      return next;
    });
  };

  const getPairState = (idx: 0 | 1 | 2): 'waiting' | 'active' | 'done' | 'static' => {
    if (reducedMotion) return 'static';
    if (activeTrace && activeTrace.index === idx) return 'active';
    if (activeTrace && activeTrace.index !== idx) return 'done';
    if (phase === 'hold' || phase === 'idle') return 'done';
    const activeIdx = phase === 'step1' ? 0 : phase === 'step2' ? 1 : 2;
    if (idx < activeIdx) return 'done';
    if (idx === activeIdx) return 'active';
    return 'waiting';
  };

  const isPlayingVisual = !reducedMotion && !userPaused;
  const badgeClasses = ['ba-badge--requested', 'ba-badge--clarify', 'ba-badge--excluded'] as const;

  return (
    <section
      ref={sectionRef}
      id="before-after"
      className="ed-section ba-section"
      aria-labelledby="ba-heading"
      data-phase={reducedMotion ? 'static' : phase}
      data-cycle={cycle}
      data-autoplay={isRunning ? 'running' : 'paused'}
      data-trace={activeTrace ? `${activeTrace.index}-${activeTrace.direction}` : 'none'}
    >
      <div className="container ba-stack">
        <div className="ba-top-row">
          <div className="ed-heading-narrow">
            <span className="ed-eyebrow">{copy.eyebrow}</span>
            <h2 id="ba-heading" className="ed-h2">
              {copy.heading}
            </h2>
          </div>

          <button
            type="button"
            className="autoplay-toggle"
            onClick={handleTogglePlay}
            disabled={reducedMotion}
            aria-label={isPlayingVisual ? copy.pauseAria : copy.playAria}
            aria-pressed={!isPlayingVisual}
          >
            {isPlayingVisual ? <MinimalPauseIcon /> : <MinimalPlayIcon />}
            <span>{isPlayingVisual ? t.demo.pause : t.demo.play}</span>
          </button>
        </div>

        <div className="ba-grid" role="group" aria-label={language === "en" ? "Before and after evidence comparison" : copy.beforeLabel + " / " + copy.afterLabel}>
          {/* Desktop Column Headers */}
          <div className="ba-col-head ba-col-head--before">
            <span className="mono-meta">{copy.beforeLabel}</span>
            <span className="ed-hand-note ba-hand-blue" aria-hidden="true">
              {copy.beforeNote}
            </span>
          </div>
          <div className="ba-col-spacer" aria-hidden="true" />
          <div className="ba-col-head ba-col-head--after">
            <span className="mono-meta">{copy.afterLabel}</span>
            <span className="ed-hand-note ba-hand-blue" aria-hidden="true">
              {copy.afterNote}
            </span>
          </div>

          {/* 3 Horizontally Aligned Evidence Pairs */}
          {([0, 1, 2] as const).map((idx) => {
            const translated = language==='en' ? null : {
              hi:[['“हमें ऑनलाइन अपॉइंटमेंट अनुरोध के लिए ','क्लिनिक की 5 पेज की वेबसाइट',' चाहिए।'],['आधुनिक दिखे और ','जल्दी शुरू हो','।'],['मरीज़ों का लॉगिन बाद में जोड़ सकते हैं, ','शुरुआत में नहीं','। खर्च बताएँ।”']],
              mr:[['“ऑनलाइन भेटीच्या विनंतीसाठी ','दवाखान्याचे ५ पानांचे संकेतस्थळ',' हवे आहे.'],['आधुनिक दिसावे आणि ','लवकर सुरू व्हावे','.'],['रुग्णांचे लॉगिन नंतर जोडता येईल, ','सुरुवातीला नको','. खर्च सांगा.”']]
            }[language][idx];
            const src = translated ? {before:translated[0],highlight:translated[1],after:translated[2]} : SOURCE_GROUPS[idx]!;
            const state = getPairState(idx);
            const isTraced = activeTrace?.index === idx;
            const direction: TraceDirection =
              isTraced ? activeTrace.direction : 'forward';
            const animKey = isTraced
              ? `trace-${idx}-${activeTrace.direction}-${activeTrace.run}`
              : `auto-${idx}-${cycle}`;
            const pausedVisual = !isRunning && !isTraced;

            return (
              <div
                key={idx}
                className={`ba-pair${isTraced ? ' is-traced' : ''}`}
                data-pair-index={idx}
                data-state={state}
                data-dir={direction}
              >
                <button
                  type="button"
                  className="ba-src"
                  data-state={state}
                  aria-pressed={pinnedIndex === idx}
                  onMouseEnter={() => startTrace(idx, 'forward')}
                  onMouseLeave={endTrace}
                  onFocus={() => startTrace(idx, 'forward')}
                  onBlur={endTrace}
                  onClick={() => togglePin(idx, 'forward')}
                >
                  <span>
                    {src.before}
                    <mark
                      key={`mk-${animKey}`}
                      className={`ba-mark${isTraced ? ' is-strong' : ''}`}
                      data-state={state}
                      data-paused={pausedVisual ? 'true' : 'false'}
                    >
                      {src.highlight}
                    </mark>
                    {src.after}
                  </span>
                </button>

                <div className="ba-connector" aria-hidden="true">
                  <DesktopArrow
                    index={idx}
                    state={state}
                    direction={direction}
                    animKey={`da-${animKey}`}
                    paused={pausedVisual}
                  />
                  <MobileArrow
                    state={state}
                    direction={direction}
                    animKey={`ma-${animKey}`}
                    paused={pausedVisual}
                  />
                </div>

                <button
                  type="button"
                  className={`ba-req ba-req--${idx}`}
                  data-state={state}
                  aria-pressed={pinnedIndex === idx}
                  onMouseEnter={() => startTrace(idx, 'reverse')}
                  onMouseLeave={endTrace}
                  onFocus={() => startTrace(idx, 'reverse')}
                  onBlur={endTrace}
                  onClick={() => togglePin(idx, 'reverse')}
                >
                  <StatusSymbol
                    index={idx}
                    animateCheck={idx === 0 && !reducedMotion && state === 'active'}
                  />
                  <span className="ba-req__text">{copy.summaries[idx]}</span>
                  <span className={`ba-badge ${badgeClasses[idx]}`}>
                    {copy.badges[idx]}
                  </span>
                </button>
              </div>
            );
          })}

          {/* Column Footers */}
          <div className="ba-col-foot ba-col-foot--before">
            <p className="ba-footnote">{copy.footnote}</p>
          </div>
          <div className="ba-col-spacer" aria-hidden="true" />
          <div className="ba-col-foot ba-col-foot--after">
            <button
              type="button"
              className="ed-text-link ba-cta"
              onClick={onCreateBrief}
            >
              <span>{copy.cta}</span>
              <ArrowRight size={15} aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
