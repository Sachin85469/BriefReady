import {demos} from '../i18n/examples';
import { SAMPLE_SOURCE } from '../../contracts';
import { analyzeRequest } from '../../analysis/extractors';
import { toQuestionDecisions } from '../../questions/adapter';
import { rankQuestions } from '../../questions/rankQuestions';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ArrowRight, Pause, Play, RotateCcw } from 'lucide-react';
import { useLanguage } from '../i18n';

interface InteractiveDemoProps {
  readonly playTrigger: number;
  readonly onOpenExample: () => void;
  readonly onPlayingChange?: (playing: boolean) => void;
}

type StageNumber = 1 | 2 | 3;
// The demonstration and the editor use the same fictional input and rule engine.
const DEMO_TYPING_TEXT = SAMPLE_SOURCE.originalText;
const analysis = analyzeRequest(SAMPLE_SOURCE);
const questions = rankQuestions(toQuestionDecisions(analysis.openDecisions));
const rows = analysis.findings.filter(f => f.evidence.length > 0).map(f => {
  const question = questions.find(q => q.affectedDecisions.some(d =>
    d.affectedFindings.some(ref => ref.findingId === f.findingId)));
  const status = f.kind === 'exclusion' ? 'Excluded' : f.evidenceStatus;
  const tone: 'excluded' | 'confirmed' | 'unclear' = status === 'Excluded' ? 'excluded' : status === 'Confirmed' ? 'confirmed' : 'unclear';
  const evidence = f.evidence[0]!;
  return {id:f.findingId, evidence, status, tone, title:f.subject,
    note:question?.wording ?? f.value, handNote:status,
    fallbackRatio: Math.max(0.08, Math.min(0.92, (evidence.start + evidence.end) / 2 / DEMO_TYPING_TEXT.length))};
});
const initial = rows.find(r => r.status === 'Unclear') ?? rows[0] ?? {
  id:'', evidence:null, tone:'unclear' as const, fallbackRatio:0.5, handNote:'', note:'',
};
type PhraseKey = string;

const TONE_INK: Record<string, string> = {
  confirmed: '#1B4D3E',
  unclear: '#3048D8',
  excluded: '#667085',
};

interface ArrowGeometry {
  readonly width: number;
  readonly height: number;
  readonly sx: number;
  readonly sy: number;
  readonly d: string;
  readonly head: string;
}

function buildArrowGeometry(width: number, sx: number, ex: number): ArrowGeometry {
  const height = 38;
  const sy = 4;
  const ey = 31;
  const clamp = (v: number) => Math.max(14, Math.min(width - 14, v));
  const x0 = clamp(sx);
  const x1 = clamp(ex);
  const dx = x1 - x0;
  // Graceful S-curve that starts straight down from the phrase and sweeps cleanly into the label.
  const cx1 = x0;
  const cy1 = 20;
  const cx2 = x1 - Math.sign(dx) * Math.min(18, Math.abs(dx) * 0.22);
  const cy2 = 17;
  // Compute tangent-aligned arrowhead from final control point -> tip.
  const vx = x1 - cx2;
  const vy = ey - cy2;
  const mag = Math.hypot(vx, vy) || 1;
  const ux = vx / mag;
  const uy = vy / mag;
  const px = -uy;
  const py = ux;
  const len = 6.2;
  const wing = 4.6;
  const ax = x1 - ux * len + px * wing;
  const ay = ey - uy * len + py * wing;
  const bx = x1 - ux * len - px * wing;
  const by = ey - uy * len - py * wing;
  return {
    width,
    height,
    sx: x0,
    sy,
    d: `M${x0.toFixed(1)} ${sy} C${cx1.toFixed(1)} ${cy1}, ${cx2.toFixed(1)} ${cy2}, ${x1.toFixed(1)} ${ey}`,
    head: `M${ax.toFixed(1)} ${ay.toFixed(1)} L${x1.toFixed(1)} ${ey} L${bx.toFixed(1)} ${by.toFixed(1)}`,
  };
}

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
  const { t, language } = useLanguage();
  const demo = language==='en' ? null : demos[language];
  const typingText = demo?.clauses.join(' ') ?? DEMO_TYPING_TEXT;
  const [stage, setStage] = useState<StageNumber>(3);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [isPausedMidRun, setIsPausedMidRun] = useState<boolean>(false);
  const [typedCount, setTypedCount] = useState<number>(DEMO_TYPING_TEXT.length);
  const [activePhrase, setActivePhrase] = useState<PhraseKey>(initial.id);
  const [selectionTick, setSelectionTick] = useState<number>(0);
  const [arrow, setArrow] = useState<ArrowGeometry>(() =>
    buildArrowGeometry(420, 420 * initial.fallbackRatio, 210)
  );
  const connectorRef = useRef<HTMLDivElement | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const noteRef = useRef<HTMLSpanElement | null>(null);
  const phraseBtnRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  const detail = rows.find(r => r.id === activePhrase) ?? initial;
  const activeClauseId = detail.evidence?.clauseId ?? null;

  const measureArrow = useCallback(() => {
    const svg = svgRef.current ?? connectorRef.current;
    if (!svg) return;
    const sRect = svg.getBoundingClientRect();
    const width = Math.max(180, Math.round(sRect.width));
    let sx = width * detail.fallbackRatio;
    const phraseBtn = activeClauseId ? phraseBtnRefs.current[activeClauseId] : null;
    if (phraseBtn) {
      const rects = typeof phraseBtn.getClientRects === 'function' ? phraseBtn.getClientRects() : [];
      const bRect = rects.length > 0 ? rects[rects.length - 1]! : phraseBtn.getBoundingClientRect();
      if (bRect.width > 0) {
        sx = bRect.left - sRect.left + bRect.width / 2;
      }
    }
    let ex = width / 2;
    const noteEl = noteRef.current;
    if (noteEl) {
      const nRect = noteEl.getBoundingClientRect();
      if (nRect.width > 0) {
        ex = nRect.left - sRect.left + nRect.width / 2;
      }
    }
    setArrow((prev) => {
      const next = buildArrowGeometry(width, sx, ex);
      if (prev.width === next.width && prev.d === next.d) return prev;
      return next;
    });
  }, [activeClauseId, detail.fallbackRatio]);

  useEffect(() => {
    onPlayingChange?.(isPlaying);
  }, [isPlaying, onPlayingChange]);

  useEffect(() => {
    if ((!isPlaying && !isPausedMidRun) || !window.matchMedia) return;
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const settle = () => {
      if (!media.matches) return;
      setIsPlaying(false);
      setIsPausedMidRun(false);
      setTypedCount(DEMO_TYPING_TEXT.length);
      setStage(3);
    };
    settle();
    media.addEventListener?.('change', settle);
    return () => media.removeEventListener?.('change', settle);
  }, [isPlaying, isPausedMidRun]);

  useEffect(() => {
    if (playTrigger === 0) return;
    if (prefersReducedMotion()) {
      setStage(3);
      setActivePhrase(initial.id);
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
    if (typedCount >= typingText.length) {
      const pause = window.setTimeout(() => setStage(2), 450);
      return () => window.clearTimeout(pause);
    }
    const timer = window.setTimeout(() => {
      setTypedCount((count) => Math.min(typingText.length, count + 5));
    }, 24);
    return () => window.clearTimeout(timer);
  }, [isPlaying, stage, typedCount, typingText]);

  useEffect(() => {
    if (!isPlaying || stage !== 2) return;
    const timer = window.setTimeout(() => {
      setStage(3);
      setActivePhrase(initial.id);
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
    setSelectionTick((n) => n + 1);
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
      setActivePhrase(initial.id);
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
      setActivePhrase(initial.id);
      setIsPlaying(false);
      setIsPausedMidRun(false);
      return;
    }
    setStage(1);
    setTypedCount(0);
    setIsPausedMidRun(false);
    setIsPlaying(true);
  };

  const isTyping =
    (isPlaying || (isPausedMidRun && stage === 1)) &&
    stage === 1 &&
    typedCount < typingText.length;
  const showHighlights = stage >= 2;
  const showBrief = stage === 3;
  const inkColor = TONE_INK[detail.tone] ?? '#3048D8';
  const playbackLabel = isPlaying
    ? t.demo.pause
    : isPausedMidRun
      ? t.demo.resume
      : t.demo.play;

  useLayoutEffect(() => {
    if (isTyping) return;
    measureArrow();
  }, [isTyping, stage, activePhrase, measureArrow]);

  useEffect(() => {
    if (typeof ResizeObserver === 'undefined' || !connectorRef.current) return;
    const ro = new ResizeObserver(() => measureArrow());
    ro.observe(connectorRef.current);
    return () => ro.disconnect();
  }, [measureArrow]);

  return (
    <div id="product-demo" className="ed-doc" aria-label={t.demo.ariaLabel}>
      {/* Unified Panel Top Bar: Stage Controls + Play / Pause / Resume / Replay */}
      <div className="ed-doc__bar">
        <div
          className="ed-doc__stages"
          role="tablist"
          aria-label={t.demo.stagesAria}
          onKeyDown={event => {
            if (event.altKey || event.ctrlKey || event.metaKey) return;
            const tabs = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]'));
            const index = tabs.indexOf(event.target as HTMLButtonElement);
            if (index < 0) return;
            const next = event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1
              : event.key === 'ArrowRight' ? (index + 1) % tabs.length
              : event.key === 'ArrowLeft' ? (index + tabs.length - 1) % tabs.length : -1;
            if (next < 0) return;
            event.preventDefault();
            tabs[next]?.focus();
            tabs[next]?.click();
          }}
        >
          <button
            type="button"
            role="tab"
            aria-selected={stage === 1}
            tabIndex={stage === 1 ? 0 : -1}
            className="ed-stage-pill"
            onClick={() => handleSelectStage(1)}
          >
            {t.demo.stage1}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={stage === 2}
            tabIndex={stage === 2 ? 0 : -1}
            className="ed-stage-pill"
            onClick={() => handleSelectStage(2)}
          >
            {t.demo.stage2}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={stage === 3}
            tabIndex={stage === 3 ? 0 : -1}
            className="ed-stage-pill"
            onClick={() => handleSelectStage(3)}
          >
            {t.demo.stage5}
          </button>
        </div>

        <div className="ed-doc__controls" aria-label={t.demo.play + " / " + t.demo.pause}>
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
          <span className="mono-meta">{language === 'hi' ? 'उदाहरण · स्थानीय जाँच' : language === 'mr' ? 'उदाहरण · स्थानिक तपासणी' : 'EXAMPLE REQUEST · LOCAL ANALYSIS'}</span>
          <span className="ed-hand-tag" aria-hidden="true">{t.workspace.stepReview}</span>
        </div>

        {isTyping ? (
          <p className="ed-doc__message ed-doc__typing">
            {typingText.slice(0, typedCount)}
            {isPlaying && <span className="typing-cursor" aria-hidden="true" />}
          </p>
        ) : (
          <div key={stage} className="ed-doc__message ed-doc__stage-swap">
            <p>
              {analysis.clauses.map((c,index) => {
                const hits = rows.filter(r => r.evidence.clauseId === c.clauseId);
                const row = hits.find(r => r.id === activePhrase) ?? hits[0];
                if (!row) return <span key={c.clauseId}>{demo?.clauses[index] ?? c.text} </span>;
                const marker = row.tone === 'excluded' ? 'excl-mark' :
                  row.tone === 'unclear' ? 'wavy-amber' : 'marker-yellow marker-yellow--anim';
                return <span key={c.clauseId}>
                  <button type="button"
                    ref={(el) => { phraseBtnRefs.current[c.clauseId] = el; }}
                    aria-pressed={showHighlights && row.id === activePhrase}
                    className={'phrase-btn' + (row.id === activePhrase && showHighlights ? ' is-active' : '')}
                    onClick={() => handleSelectPhrase(row.id)}>
                    <span className={showHighlights ? marker : undefined}>{demo?.clauses[index] ?? c.text}</span>
                  </button>{' '}
                </span>;
              })}
            </p>
          </div>
        )}
      </div>

      {/* Connected Ink Arrow Bridge (measured directly from active phrase to label) */}
      <div
        ref={connectorRef}
        className={`ed-doc__connector${showHighlights ? ' is-visible' : ''}${selectionTick > 0 ? ' has-selection' : ''}`}
        data-tone={detail.tone}
        aria-live="polite"
      >
        <svg
          ref={svgRef}
          className="ed-doc__arrow-svg"
          viewBox={`0 0 ${arrow.width} ${arrow.height}`}
          fill="none"
          aria-hidden="true"
        >
          <circle
            key={`dot-${activePhrase}-${stage}-${selectionTick}`}
            className="ink-dot"
            cx={arrow.sx}
            cy={arrow.sy}
            r="3"
            fill={inkColor}
          />
          <path
            key={`line-${activePhrase}-${stage}-${selectionTick}`}
            className="ink-draw"
            pathLength={1}
            d={arrow.d}
            stroke={inkColor}
            strokeWidth="1.85"
            strokeLinecap="round"
          />
          <path
            key={`head-${activePhrase}-${stage}-${selectionTick}`}
            className="ink-head-draw"
            pathLength={1}
            d={arrow.head}
            stroke={inkColor}
            strokeWidth="1.85"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
        <div
          key={`copy-${activePhrase}-${stage}`}
          className="ed-doc__connector-copy"
        >
          <span
            ref={noteRef}
            className={`ed-hand-note ed-txt-${detail.tone}`}
          >
            {t.status[detail.tone]}
          </span>
          <span className="ed-doc__trace">{demo?.notes[rows.findIndex(r=>r.id===detail.id)] ?? detail.note}</span>
        </div>
      </div>

      {/* Section 2: Structured Project Brief */}
      <div className={`ed-doc__section ed-doc__section--brief${showBrief ? '' : ' is-dimmed'}`}>
        <div className="ed-doc__meta">
          <span className="ed-brief-title">{language === 'hi' ? 'प्रोजेक्ट का ब्रीफ़' : language === 'mr' ? 'प्रकल्पाचा ब्रीफ' : 'Structured Project Brief'}</span>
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
            <span>{language === 'hi' ? 'तैयार' : language === 'mr' ? 'तयार' : 'Ready'}</span>
          </span>
        </div>

        <div className="ed-doc__rows">
          {rows.map(row => <button type="button" key={row.id}
            aria-pressed={showBrief && detail.id === row.id}
            className={'ed-doc__row' + (showBrief && detail.id === row.id ? ' is-selected' : '')}
            onClick={() => handleSelectPhrase(row.id)}>
            <span className="ed-brief-row__left">
              <span className={'ed-dot ed-dot--' + row.tone} aria-hidden="true">
                {row.tone === 'confirmed' ? '✓' : row.tone === 'excluded' ? '–' : '?'}
              </span>
              <span>{t.workspace.subjects[row.title] ?? row.title}</span>
            </span>
            <span className={'mono-meta ed-txt-' + row.tone}>{t.status[row.tone]}</span>
          </button>)}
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
