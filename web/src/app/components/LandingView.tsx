import { useState } from 'react';
import { ArrowRight, Check } from 'lucide-react';
import {
  EXAMPLE_LIBRARY,
  type ExampleRequestItem,
} from '../data/exampleLibrary';
import { useLanguage } from '../i18n';
import { ExampleLibrary } from './ExampleLibrary';
import { InteractiveDemo } from './InteractiveDemo';
import { StatusBadge } from './StatusBadge';

interface LandingViewProps {
  readonly onCreateBrief: () => void;
  readonly onSelectExample: (item: ExampleRequestItem) => void;
}

export function LandingView({
  onCreateBrief,
  onSelectExample,
}: LandingViewProps) {
  const { t } = useLanguage();
  const [playTrigger] = useState(0);
  const [demoAccepted, setDemoAccepted] = useState(false);
  const [selectedExample, setSelectedExample] = useState<ExampleRequestItem>(
    EXAMPLE_LIBRARY[0]!
  );

  const selectedCopy = t.examples[selectedExample.id];

  const handleExploreExamples = () => {
    document
      .getElementById('examples')
      ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <main className="landing-main">
      {/* Hero */}
      <section className="hero-section" aria-labelledby="main-heading">
        <div className="container hero-grid">
          <div className="hero-copy">
            <h1 id="main-heading" className="hero-title" tabIndex={-1}>
              <span>{t.hero.titleLine1}</span>
              <span className="hero-title__accent">{t.hero.titleLine2}</span>
            </h1>
            <p className="hero-subtitle">{t.hero.subtitle}</p>
            <div className="hero-actions">
              <button
                type="button"
                className="btn btn-primary btn-lg"
                onClick={onCreateBrief}
              >
                <span>{t.hero.primaryCta}</span>
                <ArrowRight size={18} aria-hidden="true" />
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-lg"
                onClick={handleExploreExamples}
              >
                <span>{t.hero.secondaryCta}</span>
              </button>
            </div>
            <p className="hero-meta">
              <span>{t.hero.note1}</span>
              <span aria-hidden="true">·</span>
              <span>{t.hero.note2}</span>
            </p>
          </div>

          <InteractiveDemo
            playTrigger={playTrigger}
            onOpenExample={() => onSelectExample(EXAMPLE_LIBRARY[0]!)}
          />
        </div>
      </section>

      {/* How BriefReady works */}
      <section
        id="how-it-works"
        className="section section--secondary"
        aria-labelledby="how-heading"
      >
        <div className="container">
          <div className="section-header">
            <h2 id="how-heading" className="section-title">
              {t.landing.howHeading}
            </h2>
            <p className="section-lead">{t.landing.howLead}</p>
          </div>

          <ol className="steps-grid">
            <li className="step-col">
              <span className="step-col__num">01</span>
              <h3 className="step-col__title">{t.landing.step1Title}</h3>
              <p className="step-col__text">{t.landing.step1Text}</p>
            </li>
            <li className="step-col">
              <span className="step-col__num">02</span>
              <h3 className="step-col__title">{t.landing.step2Title}</h3>
              <p className="step-col__text">{t.landing.step2Text}</p>
            </li>
            <li className="step-col">
              <span className="step-col__num">03</span>
              <h3 className="step-col__title">{t.landing.step3Title}</h3>
              <p className="step-col__text">{t.landing.step3Text}</p>
            </li>
            <li className="step-col">
              <span className="step-col__num">04</span>
              <h3 className="step-col__title">{t.landing.step4Title}</h3>
              <p className="step-col__text">{t.landing.step4Text}</p>
            </li>
            <li className="step-col">
              <span className="step-col__num">05</span>
              <h3 className="step-col__title">{t.landing.step5Title}</h3>
              <p className="step-col__text">{t.landing.step5Text}</p>
            </li>
          </ol>
        </div>
      </section>

      {/* Core clarity sections (clean hairlines, no nested card boxes) */}
      <section className="section" aria-labelledby="clarity-heading">
        <div className="container clarity-stack">
          <div className="clarity-row">
            <div className="clarity-row__copy">
              <h2 id="clarity-heading" className="clarity-row__title">
                {t.landing.clarityHeading}
              </h2>
              <p className="clarity-row__desc">{t.landing.clarityLead}</p>
            </div>
            <div className="clarity-list">
              <div className="clarity-item">
                <div className="clarity-item__text">
                  <strong>{t.landing.acceptPreviewTitle}</strong>
                  <span>
                    {demoAccepted
                      ? t.landing.acceptPreviewAccepted
                      : t.landing.acceptPreviewPending}
                  </span>
                </div>
                <button
                  type="button"
                  className={`btn btn-sm${demoAccepted ? ' btn-primary' : ' btn-secondary'}`}
                  aria-pressed={demoAccepted}
                  onClick={() => setDemoAccepted((v) => !v)}
                >
                  {demoAccepted && <Check size={14} aria-hidden="true" />}
                  <span>
                    {demoAccepted
                      ? t.landing.acceptedLabel
                      : t.landing.acceptTask}
                  </span>
                </button>
              </div>
              <div className="clarity-item">
                <div className="clarity-item__text">
                  <strong>{t.landing.excludedPreviewTitle}</strong>
                  <span>{t.landing.excludedPreviewNote}</span>
                </div>
                <StatusBadge variant="excluded" label={t.status.excluded} />
              </div>
            </div>
          </div>

          <div className="clarity-row clarity-row--flip">
            <div className="clarity-row__copy">
              <h2 className="clarity-row__title">{t.landing.missingHeading}</h2>
              <p className="clarity-row__desc">{t.landing.missingLead}</p>
            </div>
            <div className="clarity-list">
              <div className="clarity-item">
                <div className="clarity-item__text">
                  <strong>{t.demo.decisionBudgetTitle}</strong>
                  <span>{t.landing.missingBudgetNote}</span>
                </div>
                <StatusBadge variant="missing" label={t.status.missing} />
              </div>
              <div className="clarity-item">
                <div className="clarity-item__text">
                  <strong>{t.demo.decisionDateTitle}</strong>
                  <span>{t.landing.unclearDateNote}</span>
                </div>
                <StatusBadge variant="unclear" label={t.status.unclear} />
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Privacy section */}
      <section className="section section--ink" aria-labelledby="privacy-heading">
        <div className="container">
          <div className="section-header">
            <h2 id="privacy-heading" className="section-title">
              {t.landing.privacyHeading}
            </h2>
            <p className="section-lead">{t.landing.privacyLead}</p>
          </div>
          <ul className="privacy-grid">
            <li className="privacy-col">
              <strong>{t.landing.privacyPoint1Title}</strong>
              <p>{t.landing.privacyPoint1Text}</p>
            </li>
            <li className="privacy-col">
              <strong>{t.landing.privacyPoint2Title}</strong>
              <p>{t.landing.privacyPoint2Text}</p>
            </li>
            <li className="privacy-col">
              <strong>{t.landing.privacyPoint3Title}</strong>
              <p>{t.landing.privacyPoint3Text}</p>
            </li>
          </ul>
        </div>
      </section>

      {/* Organised Example Library */}
      <section
        id="examples"
        className="section section--secondary"
        aria-labelledby="examples-heading"
      >
        <div className="container">
          <div className="section-header">
            <h2 id="examples-heading" className="section-title">
              {t.landing.examplesHeading}
            </h2>
            <p className="section-lead">{t.landing.examplesLead}</p>
          </div>

          <div className="examples-split">
            <ExampleLibrary
              selectedId={selectedExample.id}
              onSelect={setSelectedExample}
            />

            <div className="example-preview-pane">
              <div className="example-preview-meta">
                <h3 className="example-preview-title">
                  {selectedCopy?.title ?? selectedExample.id}
                </h3>
                <span
                  className={`example-badge-soft${selectedExample.hasSampleAnalysis ? ' example-badge-soft--sample' : ''}`}
                >
                  {selectedExample.hasSampleAnalysis
                    ? t.landing.sampleAnalysisBadge
                    : t.landing.editableOnlyBadge}
                </span>
              </div>
              <p className="example-preview-quote">“{selectedExample.text}”</p>
              <p className="section-lead" style={{ fontSize: '0.9rem' }}>
                {selectedCopy?.description}
              </p>
              <div>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => onSelectExample(selectedExample)}
                >
                  <span>{t.landing.openSelectedExample}</span>
                  <ArrowRight size={16} aria-hidden="true" />
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* FAQ */}
      <section id="faq" className="section" aria-labelledby="faq-heading">
        <div className="container">
          <div className="section-header">
            <h2 id="faq-heading" className="section-title">
              {t.landing.faqHeading}
            </h2>
          </div>

          <div className="faq-list">
            {t.landing.faq.map((item) => (
              <details key={item.q} className="faq-item">
                <summary>{item.q}</summary>
                <p className="faq-answer">{item.a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      {/* Closing CTA */}
      <section className="cta-section" aria-labelledby="cta-heading">
        <div className="container">
          <div className="cta-box">
            <div className="cta-box__copy">
              <h2 id="cta-heading" className="cta-box__title">
                {t.landing.ctaHeading}
              </h2>
              <p className="cta-box__lead">{t.landing.ctaLead}</p>
            </div>
            <div className="cta-box__actions">
              <button
                type="button"
                className="btn btn-primary btn-lg"
                onClick={onCreateBrief}
              >
                <span>{t.hero.primaryCta}</span>
                <ArrowRight size={17} aria-hidden="true" />
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-lg"
                onClick={() => onSelectExample(EXAMPLE_LIBRARY[0]!)}
              >
                {t.demo.openInEditor}
              </button>
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}
