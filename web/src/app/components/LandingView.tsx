import { useRef, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  FileEdit,
  Lock,
  PlayCircle,
  ShieldCheck,
} from 'lucide-react';
import {
  EXAMPLE_LIBRARY,
  type ExampleId,
  type ExampleRequestItem,
} from '../data/exampleLibrary';
import { useLanguage } from '../i18n';
import { WORKSPACE_EXTRA } from '../i18n/workspaceExtra';
import { useHeroScrollReplay, useRevealOnView } from '../hooks/useMotion';
import { InteractiveDemo } from './InteractiveDemo';

interface LandingViewProps {
  readonly onCreateBrief: () => void;
  readonly onSelectExample: (item: ExampleRequestItem) => void;
  readonly isEntranceActive?: boolean;
}

const HOME_EXAMPLE_IDS: readonly ExampleId[] = [
  'bakery',
  'clothing',
  'portfolio',
  'restaurant',
  'photography',
  'travel',
  'appointment',
  'conflicting',
];

function ExampleLineIcon({ id }: { readonly id: ExampleId }) {
  switch (id) {
    case 'bakery':
      return (
        <svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M3 13c0-3.5 3-6 7-6s7 2.5 7 6v2H3v-2z" />
          <path d="M6 10.5l1.5 2M10 9.5v3M14 10.5l-1.5 2" />
        </svg>
      );
    case 'clothing':
      return (
        <svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M6.5 4L10 6l3.5-2L17 6.5l-2 3-1.5-1V16h-7V8.5L5 9.5l-2-3L6.5 4z" />
        </svg>
      );
    case 'portfolio':
      return (
        <svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <rect x="3" y="4" width="14" height="12" rx="1.5" />
          <path d="M3 9h14M9 9v7" />
        </svg>
      );
    case 'restaurant':
      return (
        <svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M4 14h12a6 6 0 0 0-12 0z" />
          <path d="M10 6v2M2.5 16h15" />
        </svg>
      );
    case 'photography':
      return (
        <svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <rect x="3" y="6" width="14" height="10" rx="1.5" />
          <path d="M7 6l1.2-2h3.6L13 6" />
          <circle cx="10" cy="11" r="2.5" />
        </svg>
      );
    case 'travel':
      return (
        <svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <circle cx="10" cy="10" r="7" />
          <path d="M12.5 7.5l-1.5 4-4 1.5 1.5-4 4-1.5z" />
        </svg>
      );
    case 'appointment':
      return (
        <svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <rect x="3" y="5" width="14" height="12" rx="1.5" />
          <path d="M7 3v3M13 3v3M3 9h14M10 11.5v2l1.5 1" />
        </svg>
      );
    case 'conflicting':
      return (
        <svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M4 7h5l3 6h4" />
          <path d="M4 13h5l1.5-3" />
          <path d="M14 5l2 2-2 2" />
        </svg>
      );
    default:
      return (
        <svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <rect x="4" y="3" width="12" height="14" rx="1.5" />
          <path d="M7 7h6M7 11h6M7 14h4" />
        </svg>
      );
  }
}

const HERO_EXAMPLE_IDS: readonly {
  readonly id: ExampleId;
  readonly labels: Readonly<Record<'en' | 'hi' | 'mr', string>>;
}[] = [
  {
    id: 'bakery',
    labels: { en: 'Bakery', hi: 'बेकरी', mr: 'बेकरी' },
  },
  {
    id: 'portfolio',
    labels: { en: 'Portfolio', hi: 'पोर्टफ़ोलियो', mr: 'पोर्टफोलिओ' },
  },
  {
    id: 'clothing',
    labels: { en: 'Online store', hi: 'ऑनलाइन स्टोर', mr: 'ऑनलाइन स्टोअर' },
  },
];

export function LandingView({
  onCreateBrief,
  onSelectExample,
  isEntranceActive = false,
}: LandingViewProps) {
  const { language, t } = useLanguage();
  const tx = WORKSPACE_EXTRA[language];
  const [playTrigger, setPlayTrigger] = useState(0);
  const [isDemoPlaying, setIsDemoPlaying] = useState(false);
  const heroRef = useRef<HTMLElement | null>(null);
  const heroReplay = useHeroScrollReplay({
    ref: heroRef,
    isFullEntranceActive: isEntranceActive,
    isDemoPlaying,
  });
  const homeExamples = HOME_EXAMPLE_IDS.map((id) =>
    EXAMPLE_LIBRARY.find((item) => item.id === id)
  ).filter((item): item is ExampleRequestItem => Boolean(item));
  const [selectedExample, setSelectedExample] = useState<ExampleRequestItem>(
    homeExamples[0] ?? EXAMPLE_LIBRARY[0]!
  );
  const howReveal = useRevealOnView<HTMLDivElement>();
  const baReveal = useRevealOnView<HTMLDivElement>();

  const selectedCopy = t.examples[selectedExample.id];

  const handleWatchItWork = () => {
    setPlayTrigger((n) => n + 1);
    document
      .getElementById('product-demo')
      ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  return (
    <main className="landing-main">
      {/* HERO + UNIFIED EDITORIAL DOCUMENT PANEL (46% / 54%) */}
      <section
        ref={heroRef}
        className="ed-hero"
        data-hero-replay={heroReplay}
        aria-labelledby="main-heading"
      >
        <div className="container ed-hero__grid">
          <div className="ed-hero__copy">
            <span className="ed-hero__eyebrow-note">{t.hero.eyebrowNote}</span>

            <h1 id="main-heading" className="ed-hero__title" tabIndex={-1}>
              <span className="ed-hero__line1">{t.hero.titleLine1}</span>
              <span className="ed-hero__line2">
                {t.hero.titleLine2}
                <svg
                  className="ed-hero__underline"
                  viewBox="0 0 280 14"
                  fill="none"
                  preserveAspectRatio="none"
                  aria-hidden="true"
                >
                  <path
                    className="hero-underline-draw"
                    d="M2 10.5C68 3.5 182 2.5 278 9"
                    stroke="#3048D8"
                    strokeWidth="3.2"
                    strokeLinecap="round"
                  />
                </svg>
              </span>
            </h1>

            <p className="ed-hero__sub">{t.hero.subtitle}</p>

            <div className="ed-hero__actions">
              <button
                type="button"
                className="btn btn-primary ed-btn-jakarta"
                onClick={onCreateBrief}
              >
                <span>{t.hero.primaryCta}</span>
                <ArrowRight size={17} aria-hidden="true" />
              </button>
              <button
                type="button"
                className="btn btn-secondary ed-btn-jakarta"
                onClick={handleWatchItWork}
              >
                <PlayCircle size={17} className="ed-icon-primary" aria-hidden="true" />
                <span>{t.hero.secondaryCta}</span>
              </button>
            </div>

            <div className="ed-hero__examples">
              <span className="ed-hero__examples-label">
                {t.hero.tryExampleLabel}
              </span>
              <div className="ed-hero__examples-list">
                {HERO_EXAMPLE_IDS.map(({ id, labels }) => {
                  const exItem = EXAMPLE_LIBRARY.find((e) => e.id === id);
                  if (!exItem) return null;
                  return (
                    <button
                      key={id}
                      type="button"
                      className="ed-quick-ex"
                      onClick={() => onSelectExample(exItem)}
                    >
                      <ExampleLineIcon id={id} />
                      <span>{labels[language]}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="ed-hero__trust">
              <span>
                <CheckCircle2 size={14} className="ed-icon-confirmed" aria-hidden="true" />
                {t.hero.note1}
              </span>
              <span>
                <Lock size={14} className="ed-icon-primary" aria-hidden="true" />
                {t.hero.note2}
              </span>
            </div>
          </div>

          <InteractiveDemo
            playTrigger={playTrigger}
            onOpenExample={() => onSelectExample(EXAMPLE_LIBRARY[0]!)}
            onPlayingChange={setIsDemoPlaying}
          />
        </div>
      </section>

      {/* COMPACT INTERACTIVE EXAMPLES (8 Project Types with Original Line Icons) */}
      <section id="examples" className="ed-section ed-section--subtle" aria-labelledby="examples-heading">
        <div className="container ed-stack-xl">
          <div className="ed-section-row">
            <div>
              <span className="ed-eyebrow">Interactive Examples</span>
              <h2 id="examples-heading" className="ed-h2">
                {t.landing.examplesHeading}
              </h2>
            </div>
            <p className="ed-section-lead">{t.landing.examplesLead}</p>
          </div>

          <div className="ed-example-grid" role="tablist" aria-label="Client brief examples">
            {homeExamples.map((item) => {
              const copy = t.examples[item.id];
              const isActive = selectedExample.id === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  className={`ed-ex-pill${isActive ? ' is-active' : ''}`}
                  onClick={() => setSelectedExample(item)}
                >
                  <ExampleLineIcon id={item.id} />
                  <span>{copy?.title ?? item.id}</span>
                </button>
              );
            })}
          </div>

          <div key={selectedExample.id} className="ed-example-preview ed-example-preview__anim">
            <div className="ed-example-preview__copy">
              <div className="ed-example-preview__meta">
                <span className="mono-meta ed-txt-primary">
                  {(selectedCopy?.title ?? selectedExample.id).toUpperCase()}
                </span>
                <span className="ed-dot-sep" aria-hidden="true">·</span>
                <span className="ed-txt-confirmed ed-label-sm">
                  {selectedExample.hasSampleAnalysis
                    ? t.landing.sampleAnalysisBadge
                    : t.landing.editableOnlyBadge}
                </span>
              </div>
              <p className="ed-example-preview__quote">
                &ldquo;{selectedExample.text}&rdquo;
              </p>
              <p className="ed-example-preview__note">{selectedCopy?.description}</p>
            </div>
            <button
              type="button"
              className="btn btn-secondary ed-btn-outline-blue"
              onClick={() => onSelectExample(selectedExample)}
            >
              <span>Load in workspace</span>
              <ArrowRight size={17} aria-hidden="true" />
            </button>
          </div>
        </div>
      </section>

      {/* HOW IT WORKS: 3 EDITORIAL STEPS */}
      <section id="how-it-works" className="ed-section" aria-labelledby="how-heading">
        <div className="container ed-stack-xl">
          <div className="ed-heading-narrow">
            <span className="ed-eyebrow">How it works</span>
            <h2 id="how-heading" className="ed-h2">
              {t.landing.howHeading}
            </h2>
          </div>

          <div
            ref={howReveal.ref}
            className="ed-how-grid"
            data-reveal={howReveal.revealState}
          >
            <div className="ed-how-step ed-how-step--primary">
              <div className="ed-how-step__head">
                <span className="mono-meta ed-txt-primary">01 · PASTE</span>
                <span className="ed-hand-note ed-txt-primary" aria-hidden="true">keep original</span>
              </div>
              <h3 className="ed-h3">{t.landing.step1Title}</h3>
              <p className="ed-body-sm">{t.landing.step1Text}</p>
            </div>

            <div className="ed-how-step">
              <div className="ed-how-step__head">
                <span className="mono-meta">02 · PROOFREAD</span>
                <span className="ed-hand-note ed-txt-unclear" aria-hidden="true">link evidence</span>
              </div>
              <h3 className="ed-h3">{t.landing.step2Title}</h3>
              <p className="ed-body-sm">{t.landing.step2Text}</p>
            </div>

            <div className="ed-how-step">
              <div className="ed-how-step__head">
                <span className="mono-meta">03 · AGREE</span>
                <span className="ed-hand-note ed-txt-confirmed" aria-hidden="true">ready to quote</span>
              </div>
              <h3 className="ed-h3">{t.landing.step5Title}</h3>
              <p className="ed-body-sm">{t.landing.step5Text}</p>
            </div>
          </div>
        </div>
      </section>

      {/* BEFORE & AFTER COMPARISON */}
      <section className="ed-section ed-section--subtle" aria-labelledby="ba-heading">
        <div className="container ed-stack-xl">
          <div className="ed-heading-narrow">
            <span className="ed-eyebrow">Before &amp; After</span>
            <h2 id="ba-heading" className="ed-h2">
              See what changes before you send a quote
            </h2>
          </div>

          <div
            ref={baReveal.ref}
            className="ed-ba-grid"
            data-reveal={baReveal.revealState}
          >
            <div className="ed-ba-card">
              <div>
                <div className="ed-sheet__meta">
                  <span className="mono-meta">BEFORE · UNSTRUCTURED EMAIL</span>
                  <span className="ed-hand-note ed-txt-unclear" aria-hidden="true">3 hidden risks</span>
                </div>
                <p className="ed-ba-quote">
                  &ldquo;Hey, we want a clean 5-page clinic website with online appointment requests. Needs to feel modern and go live soon. Also maybe add patient portal login later, though not for launch. Let us know cost!&rdquo;
                </p>
              </div>
              <p className="ed-ba-foot">
                Easy to misread timeline, form vs. calendar integration, and Phase 2 boundaries.
              </p>
            </div>

            <div className="ed-ba-card ed-ba-card--after">
              <div>
                <div className="ed-sheet__meta">
                  <span className="mono-meta ed-txt-confirmed">AFTER · BRIEFREADY SUMMARY</span>
                  <span className="ed-hand-note ed-txt-primary" aria-hidden="true">evidence-linked</span>
                </div>
                <ul className="ed-ba-list">
                  <li className="ed-ba-row ed-ba-row--confirmed">
                    <span>✓ 5-page clinic website + request form</span>
                    <span className="mono-meta ed-txt-confirmed">Accepted</span>
                  </li>
                  <li className="ed-ba-row ed-ba-row--unclear">
                    <span>? Q1: Target launch date &amp; live calendar vs. email form?</span>
                    <span className="mono-meta ed-txt-unclear">Clarify</span>
                  </li>
                  <li className="ed-ba-row ed-ba-row--excluded">
                    <span>— Patient portal login deferred from launch</span>
                    <span className="mono-meta ed-txt-excluded">Excluded</span>
                  </li>
                </ul>
              </div>
              <button
                type="button"
                className="ed-text-link ed-ba-foot"
                onClick={onCreateBrief}
              >
                <span>Open brief workspace</span>
                <ArrowRight size={15} aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* PRIVACY & LOCAL PROCESSING (Clean light split matching HomeFinal.html) */}
      <section id="privacy" className="ed-section" aria-labelledby="privacy-heading">
        <div className="container ed-privacy-split">
          <div className="ed-privacy-split__copy">
            <span className="ed-eyebrow">{tx.stepPrivacy} &amp; Local Processing</span>
            <h2 id="privacy-heading" className="ed-h2">
              {t.landing.privacyHeading}
            </h2>
            <p className="ed-section-lead">{t.landing.privacyLead}</p>
            <button
              type="button"
              className="ed-text-link"
              onClick={onCreateBrief}
            >
              <span>See privacy &amp; masking controls</span>
              <ArrowRight size={15} aria-hidden="true" />
            </button>
          </div>

          <div className="ed-privacy-cards">
            <div className="ed-info-card">
              <ShieldCheck size={20} className="ed-icon-primary" aria-hidden="true" />
              <h3 className="ed-h3">{t.landing.privacyPoint1Title}</h3>
              <p className="ed-body-sm">{t.landing.privacyPoint1Text}</p>
            </div>
            <div className="ed-info-card">
              <FileEdit size={20} className="ed-icon-primary" aria-hidden="true" />
              <h3 className="ed-h3">{t.landing.privacyPoint2Title}</h3>
              <p className="ed-body-sm">{t.landing.privacyPoint2Text}</p>
            </div>
          </div>
        </div>
      </section>

      {/* FAQ */}
      <section id="faq" className="ed-section ed-section--subtle" aria-labelledby="faq-heading">
        <div className="container ed-faq-split">
          <div>
            <span className="ed-eyebrow">FAQ</span>
            <h2 id="faq-heading" className="ed-h2">
              {t.landing.faqHeading}
            </h2>
          </div>

          <div className="ed-faq-card">
            {t.landing.faq.map((item, idx) => (
              <details key={item.q} className="ed-faq-item" open={idx === 0}>
                <summary>
                  <span>{item.q}</span>
                  <ChevronDown size={19} className="ed-faq-chevron" aria-hidden="true" />
                </summary>
                <p className="ed-faq-answer">{item.a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>
    </main>
  );
}
