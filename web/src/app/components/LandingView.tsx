import {ProductTour} from './ProductTour';
import {ReplyExample} from './ReplyExample';
import { useRef, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Lock,
  PlayCircle,
} from 'lucide-react';
import {
  EXAMPLE_LIBRARY,
  type ExampleId,
  type ExampleRequestItem,
} from '../data/exampleLibrary';
import { useLanguage } from '../i18n';
import { scrollBehavior, useHeroScrollReplay } from '../hooks/useMotion';
import { InteractiveDemo } from './InteractiveDemo';
import { InteractiveExamplesSection } from './InteractiveExamplesSection';
import { HowItWorksSection } from './HowItWorksSection';
import { BeforeAfterSection } from './BeforeAfterSection';
import { PrivacyFaqSection } from './PrivacyFaqSection';

interface LandingViewProps {
  readonly onOpenPrivacy?: () => void;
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
  onOpenPrivacy,
  onCreateBrief,
  onSelectExample,
  isEntranceActive = false,
}: LandingViewProps) {
  const { language, t } = useLanguage();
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

  const handleWatchItWork = () => {
    setPlayTrigger((n) => n + 1);
    document
      .getElementById('product-demo')
      ?.scrollIntoView({ behavior: scrollBehavior(), block: 'center' });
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
              <ProductTour/>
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

          <div className="story-stack">
          <div className="folio-art" aria-hidden="true">
            <svg viewBox="0 0 600 630" preserveAspectRatio="none">
              <defs>
                <linearGradient id="folio-sky" x1="0" y1="0" x2=".55" y2="1">
                  <stop stopColor="#6f92ee" />
                  <stop offset=".49" stopColor="#94d9f5" />
                  <stop offset="1" stopColor="#779cf1" />
                </linearGradient>
                <radialGradient id="folio-light">
                  <stop stopColor="#e4f5ff" stopOpacity=".8" />
                  <stop offset="1" stopColor="#e4f5ff" stopOpacity="0" />
                </radialGradient>
                <radialGradient id="folio-lilac">
                  <stop stopColor="#b695f4" />
                  <stop offset="1" stopColor="#ad91f2" stopOpacity="0" />
                </radialGradient>
              </defs>
              <rect width="600" height="630" fill="url(#folio-sky)" />
              <ellipse cx="558" cy="439" rx="265" ry="187" fill="url(#folio-lilac)" />
              <ellipse cx="352" cy="7" rx="151" ry="200" fill="url(#folio-light)" />
              <ellipse cx="552" cy="258" rx="180" ry="89" fill="url(#folio-light)" opacity=".58" />
              <g className="folio-fold">
                <circle cx="95" cy="-38" r="315" fill="white" opacity=".16" />
                <circle cx="95" cy="-38" r="520" fill="none" stroke="white" strokeOpacity=".2" strokeWidth="108" />
                <g fill="none" stroke="white" strokeOpacity=".25" strokeWidth="1.6">
                  <circle cx="95" cy="-38" r="129" />
                  <circle cx="95" cy="-38" r="464" />
                  <circle cx="95" cy="-38" r="574" />
                  <circle cx="650" cy="545" r="183" />
                </g>
              </g>
            </svg>
          </div>
          <InteractiveDemo
            playTrigger={playTrigger}
            onOpenExample={() => onSelectExample(EXAMPLE_LIBRARY[0]!)}
            onPlayingChange={setIsDemoPlaying}
          />
          </div>
        </div>
      </section>

      {/* INTERACTIVE EXAMPLES (Design 2 — Animated Ink Illustrations) */}
      <InteractiveExamplesSection
        examples={homeExamples}
        renderIcon={(id) => <ExampleLineIcon id={id} />}
        onSelectExample={onSelectExample}
      />

      {/* HOW IT WORKS: DESIGN 3 — EDITORIAL TIMELINE */}
      <HowItWorksSection />

      <ReplyExample/>

      {/* BEFORE & AFTER: DESIGN 3 — CONNECTED EVIDENCE */}
      <BeforeAfterSection onCreateBrief={onCreateBrief} />

      {/* PRIVACY & FAQ: DESIGN 3 — SPLIT EDITORIAL LAYOUT */}
      <PrivacyFaqSection onCreateBrief={onOpenPrivacy ?? onCreateBrief} />
    </main>
  );
}
