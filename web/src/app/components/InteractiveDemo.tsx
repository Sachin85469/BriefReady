import { SAMPLE_SOURCE } from '../../contracts';
import { analyzeRequest } from '../../analysis/extractors';
import { toQuestionDecisions } from '../../questions/adapter';
import { rankQuestions } from '../../questions/rankQuestions';
import { useEffect, useState } from 'react';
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
  const tone = status === 'Excluded' ? 'excluded' : status === 'Confirmed' ? 'confirmed' : 'unclear';
  const evidence = f.evidence[0]!;
  return {id:f.findingId, evidence, status, tone, title:f.subject,
    note:question?.wording ?? f.value, handNote:status,
    arrowStartX:Math.round(35 + (evidence.start / DEMO_TYPING_TEXT.length) * 290)};
});
const initial = rows.find(r => r.status === 'Unclear') ?? rows[0] ?? {
  id:'', arrowStartX:180, handNote:'', note:'',
};
type PhraseKey = string;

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
  const [activePhrase, setActivePhrase] = useState<PhraseKey>(initial.id);

  useEffect(() => {
    onPlayingChange?.(isPlaying);
  }, [isPlaying, onPlayingChange]);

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

  const detail = rows.find(r => r.id === activePhrase) ?? initial;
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
          <span className="mono-meta">EXAMPLE REQUEST · LOCAL ANALYSIS</span>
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
              {analysis.clauses.map(c => {
                const hits = rows.filter(r => r.evidence.clauseId === c.clauseId);
                const row = hits.find(r => r.id === activePhrase) ?? hits[0];
                if (!row) return <span key={c.clauseId}>{c.text} </span>;
                const marker = row.tone === 'excluded' ? 'excl-mark' :
                  row.tone === 'unclear' ? 'wavy-amber' : 'marker-yellow marker-yellow--anim';
                return <span key={c.clauseId}>
                  <button type="button"
                    className={'phrase-btn' + (row.id === activePhrase && showHighlights ? ' is-active' : '')}
                    onClick={() => handleSelectPhrase(row.id)}>
                    <span className={showHighlights ? marker : undefined}>{c.text}</span>
                  </button>{' '}
                </span>;
              })}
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
          {rows.map(row => <button type="button" key={row.id}
            className={'ed-doc__row' + (showBrief && detail.id === row.id ? ' is-selected' : '')}
            onClick={() => handleSelectPhrase(row.id)}>
            <span className="ed-brief-row__left">
              <span className={'ed-dot ed-dot--' + row.tone} aria-hidden="true">
                {row.tone === 'confirmed' ? '✓' : row.tone === 'excluded' ? '–' : '?'}
              </span>
              <span>{row.title}</span>
            </span>
            <span className={'mono-meta ed-txt-' + row.tone}>{row.status}</span>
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
