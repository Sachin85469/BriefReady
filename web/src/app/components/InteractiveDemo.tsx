import { useEffect, useState } from 'react';
import { ArrowRight, Pause, Play, RotateCcw } from 'lucide-react';
import { SAMPLE_REQUEST_TEXT } from '../../contracts';
import { useLanguage } from '../i18n';
import { StatusBadge } from './StatusBadge';

interface InteractiveDemoProps {
  readonly playTrigger: number;
  readonly onOpenExample: () => void;
}

type StageNumber = 1 | 2 | 3 | 4 | 5;

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function InteractiveDemo({
  playTrigger,
  onOpenExample,
}: InteractiveDemoProps) {
  const { t } = useLanguage();
  const reduced = prefersReducedMotion();
  const [stage, setStage] = useState<StageNumber>(reduced ? 3 : 1);
  const [isPlaying, setIsPlaying] = useState<boolean>(!reduced);
  const [typedCount, setTypedCount] = useState<number>(
    reduced ? SAMPLE_REQUEST_TEXT.length : 0
  );

  const stages: readonly { readonly num: StageNumber; readonly label: string }[] = [
    { num: 1, label: t.demo.stage1 },
    { num: 2, label: t.demo.stage2 },
    { num: 3, label: t.demo.stage3 },
    { num: 4, label: t.demo.stage4 },
    { num: 5, label: t.demo.stage5 },
  ];

  useEffect(() => {
    if (playTrigger === 0) return;
    setStage(1);
    setTypedCount(prefersReducedMotion() ? SAMPLE_REQUEST_TEXT.length : 0);
    setIsPlaying(!prefersReducedMotion());
  }, [playTrigger]);

  useEffect(() => {
    if (!isPlaying || stage !== 1) return;
    if (typedCount >= SAMPLE_REQUEST_TEXT.length) {
      const hold = window.setTimeout(() => setStage(2), 900);
      return () => window.clearTimeout(hold);
    }
    const timer = window.setTimeout(() => {
      setTypedCount((count) => Math.min(SAMPLE_REQUEST_TEXT.length, count + 3));
    }, 28);
    return () => window.clearTimeout(timer);
  }, [isPlaying, stage, typedCount]);

  useEffect(() => {
    if (!isPlaying || stage === 1) return;
    if (stage >= 5) {
      const stopTimer = window.setTimeout(() => setIsPlaying(false), 3200);
      return () => window.clearTimeout(stopTimer);
    }
    const duration = stage === 2 ? 2800 : stage === 3 ? 3200 : 3000;
    const timer = window.setTimeout(() => {
      setStage((prev) => (prev < 5 ? ((prev + 1) as StageNumber) : prev));
    }, duration);
    return () => window.clearTimeout(timer);
  }, [isPlaying, stage]);

  const handleSelectStage = (target: StageNumber) => {
    setStage(target);
    setTypedCount(SAMPLE_REQUEST_TEXT.length);
    setIsPlaying(false);
  };

  const handleTogglePlay = () => {
    if (!isPlaying && stage === 5) {
      setStage(1);
      setTypedCount(0);
    }
    setIsPlaying((prev) => !prev);
  };

  const handleReplay = () => {
    setStage(1);
    setTypedCount(prefersReducedMotion() ? SAMPLE_REQUEST_TEXT.length : 0);
    setIsPlaying(!prefersReducedMotion());
  };

  return (
    <div id="product-demo" className="demo-shell" aria-label={t.demo.ariaLabel}>
      <div className="demo-topbar">
        <div className="demo-label-group">
          <span className="demo-title">{t.demo.title}</span>
          <span className="example-pill">{t.demo.exampleTag}</span>
        </div>
        <div className="demo-controls">
          <button
            type="button"
            className="icon-ctrl"
            onClick={handleTogglePlay}
          >
            {isPlaying ? (
              <>
                <Pause size={13} aria-hidden="true" />
                <span>{t.demo.pause}</span>
              </>
            ) : (
              <>
                <Play size={13} aria-hidden="true" />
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
            <RotateCcw size={13} aria-hidden="true" />
            <span>{t.demo.replay}</span>
          </button>
        </div>
      </div>

      <div className="demo-stages" role="tablist" aria-label={t.demo.stagesAria}>
        {stages.map((item) => (
          <button
            key={item.num}
            type="button"
            role="tab"
            className="stage-tab"
            aria-selected={stage === item.num}
            onClick={() => handleSelectStage(item.num)}
          >
            <span className="stage-tab__num">{item.num}</span>
            <span>{item.label}</span>
          </button>
        ))}
      </div>

      <div className="demo-canvas" role="tabpanel">
        {stage <= 2 && (
          <div className="demo-panel-anim">
            <div className="demo-message-box">
              <p className="demo-caption">{t.demo.messageLabel}</p>
              {stage === 1 ? (
                <p className="demo-message-text">
                  {SAMPLE_REQUEST_TEXT.slice(0, typedCount)}
                  {isPlaying && typedCount < SAMPLE_REQUEST_TEXT.length && (
                    <span className="typing-cursor" aria-hidden="true" />
                  )}
                </p>
              ) : (
                <p className="demo-message-text">
                  <mark className="hl hl--emerald">We need a modern site</mark>{' '}
                  <mark className="hl hl--amber">quickly.</mark> Maybe add
                  payments later. We have some photos. Can you handle images?{' '}
                  <mark className="hl hl--slate">No login for launch.</mark>
                </p>
              )}
            </div>

            {stage === 2 && (
              <div className="demo-legend">
                <span className="demo-legend__item">
                  <span
                    className="demo-legend__swatch"
                    style={{ backgroundColor: 'var(--color-emerald)' }}
                    aria-hidden="true"
                  />
                  {t.demo.legendConfirmed}
                </span>
                <span className="demo-legend__item">
                  <span
                    className="demo-legend__swatch"
                    style={{ backgroundColor: 'var(--color-amber)' }}
                    aria-hidden="true"
                  />
                  {t.demo.legendUnclear}
                </span>
                <span className="demo-legend__item">
                  <span
                    className="demo-legend__swatch"
                    style={{ backgroundColor: 'var(--color-excluded-border)' }}
                    aria-hidden="true"
                  />
                  {t.demo.legendExcluded}
                </span>
              </div>
            )}
          </div>
        )}

        {stage === 3 && (
          <div className="demo-panel-anim">
            <div className="demo-row">
              <div>
                <p className="demo-row__title">{t.demo.decisionWebsiteTitle}</p>
                <p className="demo-row__note">{t.demo.decisionWebsiteNote}</p>
              </div>
              <StatusBadge variant="confirmed" label={t.status.confirmed} />
            </div>
            <div className="demo-row">
              <div>
                <p className="demo-row__title">{t.demo.decisionDateTitle}</p>
                <p className="demo-row__note">{t.demo.decisionDateNote}</p>
              </div>
              <StatusBadge variant="unclear" label={t.status.unclear} />
            </div>
            <div className="demo-row">
              <div>
                <p className="demo-row__title">{t.demo.decisionBudgetTitle}</p>
                <p className="demo-row__note">{t.demo.decisionBudgetNote}</p>
              </div>
              <StatusBadge variant="missing" label={t.status.missing} />
            </div>
            <div className="demo-row">
              <div>
                <p className="demo-row__title">{t.demo.decisionLoginTitle}</p>
                <p className="demo-row__note">{t.demo.decisionLoginNote}</p>
              </div>
              <StatusBadge variant="excluded" label={t.status.excluded} />
            </div>
          </div>
        )}

        {stage === 4 && (
          <div className="demo-panel-anim">
            <p className="demo-caption">{t.demo.questionsHeading}</p>
            <ol className="demo-q-list">
              {[t.demo.question1, t.demo.question2, t.demo.question3].map(
                (q, idx) => (
                  <li key={q} className="demo-q-item">
                    <span className="demo-q-num">{idx + 1}</span>
                    <span>{q}</span>
                  </li>
                )
              )}
            </ol>
          </div>
        )}

        {stage === 5 && (
          <div className="demo-panel-anim">
            <div className="demo-label-group">
              <span className="demo-title">{t.demo.briefHeading}</span>
              <StatusBadge variant="confirmed" label={t.demo.briefReady} />
            </div>
            <div className="demo-brief-grid">
              <div className="demo-brief-col">
                <h4>{t.demo.briefConfirmedLabel}</h4>
                <p>{t.demo.briefConfirmedText}</p>
              </div>
              <div className="demo-brief-col">
                <h4>{t.demo.briefExcludedLabel}</h4>
                <p>{t.demo.briefExcludedText}</p>
              </div>
              <div className="demo-brief-col">
                <h4>{t.demo.briefOpenLabel}</h4>
                <p>{t.demo.briefOpenText}</p>
              </div>
              <div className="demo-brief-col">
                <h4>{t.demo.briefAgreementLabel}</h4>
                <p>{t.demo.briefAgreementText}</p>
              </div>
            </div>
          </div>
        )}
      </div>

      <div className="demo-footer">
        <div className="demo-progress" aria-hidden="true">
          {stages.map((item) => (
            <span
              key={item.num}
              className={`demo-progress-dot${stage === item.num ? ' demo-progress-dot--active' : ''}`}
            />
          ))}
        </div>
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={onOpenExample}
        >
          <span>{t.demo.openInEditor}</span>
          <ArrowRight size={15} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
