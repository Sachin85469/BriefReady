import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import { useLanguage } from '../i18n';
import {examples} from '../tour/scenarios';
import {tourCopy} from '../tour/steps';
import {
  AUTOPLAY_LABELS,
  useDocumentVisible,
  usePausableTimer,
  usePrefersReducedMotion,
  useViewportActive,
} from '../hooks/useAutoplay';

type StepKey = 'paste' | 'proofread' | 'agree';

// A single illustrated example follows the same sentence through three stages.
function PaperTrail() {
  const {language,t}=useLanguage();
  const sample=examples[language][0];
  const [prefix,quote]=sample.request.match(/[^.।]+[.।]/g) ?? [];
  const labels={
    en:['Requested','Contact form','Check with the client','Where should messages go?'],
    hi:['माँग','संपर्क फ़ॉर्म','क्लाइंट से पूछें','संदेश कहाँ भेजें?'],
    mr:['मागणी','संपर्क फॉर्म','ग्राहकाला विचारा','संदेश कुठे पाठवायचे?'],
  }[language];
  return <figure className="trail">
    <figcaption>{tourCopy[language].sample} · {sample.name}</figcaption>
    <div className="trail-sheet trail-letter">
      <strong>{t.workspace.editorLabel}</strong>
      <p>{prefix} <mark>{quote?.trim()}</mark></p>
    </div>
    <div className="trail-sheet trail-proof">
      <strong>{labels[0]}</strong>
      <p>“{quote?.trim()}”</p>
    </div>
    <div className="trail-sheet trail-brief">
      <strong>{t.workspace.stepBrief}</strong>
      <p><span aria-hidden="true">✓</span> {labels[1]}</p>
      <strong>{labels[2]}</strong>
      <p>{labels[3]}</p>
    </div>
    <svg viewBox="0 0 460 400" preserveAspectRatio="none" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M78 102 C20 197 47 236 106 210 M94 206l13 4-5 14"/>
      <path d="M398 201 Q451 244 383 304 M383 289v16l16-1"/>
    </svg>
  </figure>;
}
type TimelinePhase = 'idle' | 'step1' | 'step2' | 'step3' | 'hold';

const PHASE_DURATION_MS: Readonly<Record<Exclude<TimelinePhase, 'idle'>, number>> = {
  step1: 2000, // 0–2s
  step2: 2000, // 2–4s
  step3: 2000, // 4–6s
  hold: 3000,  // 6–9s
};

const HOVER_REPLAY_SETTLE_MS = 1000;
const HOVER_COOLDOWN_MS = 1200;

function dd(delayMs: number, durMs: number): CSSProperties {
  return { '--ht-delay': `${delayMs}ms`, '--ht-dur': `${durMs}ms` } as CSSProperties;
}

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

function PasteEnvelopeSvg() {
  return (
    <svg className="ht-illus-svg" viewBox="0 0 124 88" fill="none" aria-hidden="true" focusable="false">
      <path className="ht-stroke" pathLength={1} d="M12 46h9M8 55h12M14 64h7" style={dd(340, 320)} />
      <path className="ht-stroke" pathLength={1} d="M28 38h78v40H28z" style={dd(0, 460)} />
      <path className="ht-stroke ht-fill-white" pathLength={1} d="M40 38V16h54v22" style={dd(140, 420)} />
      <path className="ht-stroke" pathLength={1} d="M28 38l12-10M106 38L94 28" style={dd(240, 260)} />
      <path className="ht-accent" pathLength={1} d="M48 25h34" style={dd(1150, 420)} />
      <path className="ht-stroke" pathLength={1} d="M48 25h36M48 32h22" style={dd(460, 380)} />
      <path className="ht-stroke" pathLength={1} d="M28 38l39 24 39-24" style={dd(260, 420)} />
      <path className="ht-stroke" pathLength={1} d="M28 78l27-20M106 78L79 58" style={dd(420, 340)} />
    </svg>
  );
}

function ProofreadDocSvg() {
  return (
    <svg className="ht-illus-svg" viewBox="0 0 124 88" fill="none" aria-hidden="true" focusable="false">
      <path className="ht-stroke" pathLength={1} d="M30 10h42l14 14v54H30z" style={dd(0, 500)} />
      <path className="ht-stroke" pathLength={1} d="M72 10v14h14" style={dd(220, 280)} />
      <path className="ht-stroke" pathLength={1} d="M40 28h24M40 38h36M40 48h28M40 58h24M40 68h20" style={dd(260, 420)} />
      <circle className="ht-stroke ht-fill-white" pathLength={1} cx="78" cy="52" r="18" style={dd(380, 460)} />
      <path className="ht-stroke" pathLength={1} d="M91 65l13 13" style={dd(580, 280)} />
      <path className="ht-accent" pathLength={1} d="M67 51h22" style={dd(1180, 420)} />
      <path className="ht-stroke" pathLength={1} d="M67 45h16M67 51h21M67 57h12" style={dd(560, 360)} />
    </svg>
  );
}

function AgreeChecklistSvg() {
  return (
    <svg className="ht-illus-svg" viewBox="0 0 124 88" fill="none" aria-hidden="true" focusable="false">
      <path className="ht-stroke" pathLength={1} d="M32 16h54v64H32z" style={dd(0, 480)} />
      <path className="ht-stroke ht-fill-white" pathLength={1} d="M47 10h24v11H47z" style={dd(160, 300)} />
      <path className="ht-stroke" pathLength={1} d="M41 34l3.5 3.5L51 31M56 34h21" style={dd(300, 340)} />
      <path className="ht-stroke" pathLength={1} d="M41 48l3.5 3.5L51 45M56 48h19" style={dd(430, 340)} />
      <path className="ht-stroke" pathLength={1} d="M41 62l3.5 3.5L51 59M56 62h14" style={dd(550, 320)} />
      <circle className="ht-stroke ht-fill-white" pathLength={1} cx="86" cy="58" r="17" style={dd(680, 420)} />
      <circle className="ht-accent-ring" pathLength={1} cx="86" cy="58" r="12.5" style={dd(1120, 420)} />
      <path className="ht-stroke" pathLength={1} d="M79 58l5 5.5L94 52" style={dd(1160, 400)} />
    </svg>
  );
}

function getRowVisualState(
  phase: TimelinePhase,
  rowIndex: number,
  reducedMotion: boolean
): 'done' | 'active' | 'waiting' {
  if (reducedMotion || phase === 'hold' || phase === 'idle') {
    return 'done';
  }
  const activeIdx = phase === 'step1' ? 0 : phase === 'step2' ? 1 : 2;
  if (rowIndex < activeIdx) return 'done';
  if (rowIndex === activeIdx) return 'active';
  return 'waiting';
}

export function HowItWorksSection() {
  const { language, t } = useLanguage();
  const labels = AUTOPLAY_LABELS[language];
  const sectionRef = useRef<HTMLElement | null>(null);
  const reducedMotion = usePrefersReducedMotion();
  const isDocVisible = useDocumentVisible();
  const isInView = useViewportActive(sectionRef, 0.18);

  const [userPaused, setUserPaused] = useState(false);
  const [phase, setPhase] = useState<TimelinePhase>('idle');
  const [cycle, setCycle] = useState(0);

  const hoverTimersRef = useRef<Partial<Record<StepKey, number>>>({});
  const lastHoverAtRef = useRef<Partial<Record<StepKey, number>>>({});
  const [hoverRuns, setHoverRuns] = useState<Readonly<Record<StepKey, number>>>({
    paste: 0,
    proofread: 0,
    agree: 0,
  });

  // Start the continuous loop the first time a meaningful portion becomes visible.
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
    const hoverTimers = hoverTimersRef.current;
    return () => {
      for (const timer of Object.values(hoverTimers)) {
        if (timer !== undefined) window.clearTimeout(timer);
      }
    };
  }, []);

  const isRunning =
    !reducedMotion && isInView && isDocVisible && !userPaused && phase !== 'idle';

  const currentPhaseDuration = phase === 'idle' ? 0 : PHASE_DURATION_MS[phase];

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
    durationMs: currentPhaseDuration,
    resetKey: `${cycle}-${phase}`,
    onComplete: advancePhase,
  });

  const handleTogglePlay = () => {
    if (reducedMotion) return;
    setUserPaused((prev) => {
      const nextPaused = !prev;
      if (!nextPaused && (phase === 'idle' || phase === 'hold')) {
        setPhase('step1');
        setCycle((c) => c + 1);
      }
      return nextPaused;
    });
  };

  const triggerRowReplay = useCallback(
    (step: StepKey) => {
      if (reducedMotion) return;
      const now = Date.now();
      if (now - (lastHoverAtRef.current[step] ?? 0) < HOVER_COOLDOWN_MS) {
        return;
      }
      lastHoverAtRef.current[step] = now;
      if (hoverTimersRef.current[step] !== undefined) {
        window.clearTimeout(hoverTimersRef.current[step]);
      }
      setHoverRuns((prev) => ({ ...prev, [step]: prev[step] + 1 }));
      hoverTimersRef.current[step] = window.setTimeout(() => {
        hoverTimersRef.current[step] = undefined;
        setHoverRuns((prev) => ({ ...prev, [step]: 0 }));
      }, HOVER_REPLAY_SETTLE_MS);
    },
    [reducedMotion]
  );

  const rows: readonly {
    readonly key: StepKey;
    readonly num: string;
    readonly label: string;
    readonly annotation: string;
    readonly title: string;
    readonly text: string;
  }[] = [
    {
      key: 'paste',
      num: '01',
      label: {en:'01 · PASTE',hi:'01 · चिपकाएँ',mr:'01 · पेस्ट करा'}[language],
      annotation: language === 'hi' ? 'मूल रखें' : language === 'mr' ? 'मूळ ठेवा' : 'keep original',
      title: t.landing.step1Title,
      text: t.landing.step1Text,
    },
    {
      key: 'proofread',
      num: '02',
      label: {en:'02 · PROOFREAD',hi:'02 · जाँचें',mr:'02 · तपासा'}[language],
      annotation: language === 'hi' ? 'साक्ष्य जोड़ें' : language === 'mr' ? 'पुरावा जोडा' : 'link evidence',
      title: t.landing.step2Title,
      text: t.landing.step2Text,
    },
    {
      key: 'agree',
      num: '03',
      label: {en:'03 · AGREE',hi:'03 · सहमति लें',mr:'03 · संमती घ्या'}[language],
      annotation: language === 'hi' ? 'कीमत तय करें' : language === 'mr' ? 'किंमत ठरवा' : 'ready to quote',
      title: t.landing.step5Title,
      text: t.landing.step5Text,
    },
  ];

  const isPlayingVisual = !reducedMotion && !userPaused;

  return (
    <section
      ref={sectionRef}
      id="how-it-works"
      className="ed-section ht-section"
      aria-labelledby="how-heading"
      data-phase={reducedMotion ? 'static' : phase}
      data-cycle={cycle}
      data-autoplay={isRunning ? 'running' : 'paused'}
    >
      <div className="container ht-stack">
        <div className="ht-top-row">
          <div className="ed-heading-narrow ht-header">
            <span className="ed-eyebrow">{t.nav.howItWorks}</span>
            <h2 id="how-heading" className="ed-h2">
              {t.landing.howHeading}
            </h2>
          </div>

          <button
            type="button"
            className="autoplay-toggle"
            onClick={handleTogglePlay}
            disabled={reducedMotion}
            aria-label={isPlayingVisual ? labels.howPause : labels.howPlay}
            aria-pressed={!isPlayingVisual}
          >
            {isPlayingVisual ? <MinimalPauseIcon /> : <MinimalPlayIcon />}
            <span>{isPlayingVisual ? t.demo.pause : t.demo.play}</span>
          </button>
        </div>

        <ol className="ht-list">
          {rows.map((row, index) => {
            const state = getRowVisualState(phase, index, reducedMotion);
            const hoverRun = hoverRuns[row.key];
            const illusKey = hoverRun > 0 ? `${row.key}-h${hoverRun}` : `${row.key}-c${cycle}`;
            const illusMode =
              reducedMotion
                ? 'static'
                : hoverRun > 0
                  ? 'active'
                  : state;

            return (
              <li
                key={row.key}
                className={`ht-row ht-row--${index + 1}`}
                data-step={row.key}
                data-state={state}
                data-active={state === 'active' ? 'true' : 'false'}
                data-paused={isRunning || hoverRun > 0 ? 'false' : 'true'}
                tabIndex={0}
                onMouseEnter={() => triggerRowReplay(row.key)}
                onFocus={() => triggerRowReplay(row.key)}
              >
                <span key={`rule-${row.key}-${cycle}`} className="ht-rule" aria-hidden="true" />
                <span className="ht-num" aria-hidden="true">
                  {row.num}
                </span>

                <div className="ht-head">
                  <div className="ht-meta">
                    <span className="mono-meta ht-step-label">{row.label}</span>
                    <span className="ed-hand-note ht-annotation" aria-hidden="true">
                      {row.annotation}
                    </span>
                  </div>
                  <h3 className="ht-title">{row.title}</h3>
                </div>

                <p className="ht-desc">{row.text}</p>

                <div
                  key={illusKey}
                  className="ht-illus"
                  data-state={illusMode}
                  data-paused={isRunning || hoverRun > 0 ? 'false' : 'true'}
                >
                  {row.key === 'paste' && <PasteEnvelopeSvg />}
                  {row.key === 'proofread' && <ProofreadDocSvg />}
                  {row.key === 'agree' && <AgreeChecklistSvg />}
                </div>
              </li>
            );
          })}
        </ol>
        <PaperTrail/>
      </div>
    </section>
  );
}
