import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import { ArrowRight } from 'lucide-react';
import { useLanguage } from '../i18n';
import type { LanguageCode } from '../i18n/translations';
import { WORKSPACE_EXTRA } from '../i18n/workspaceExtra';
import { usePrefersReducedMotion } from '../hooks/useAutoplay';

const SETTLE_MS = 1850;
const REPLAY_COOLDOWN_MS = 5000;

const HIGHLIGHT_DEVICE_PHRASE: Readonly<Record<LanguageCode, string>> = {
  en: 'this device',
  hi: 'इसी डिवाइस',
  mr: 'याच डिव्हाइसवर',
};

function dd(delayMs: number, durMs: number): CSSProperties {
  return { '--pf-delay': `${delayMs}ms`, '--pf-dur': `${durMs}ms` } as CSSProperties;
}

function renderPrivacyHeading(
  heading: string,
  phrase: string,
  animState: 'pending' | 'play' | 'replay' | 'settled',
  runKey: number
) {
  const index = heading.indexOf(phrase);
  if (index === -1) return heading;
  return (
    <>
      {heading.slice(0, index)}
      <span
        key={`ph-${runKey}`}
        className="pf-heading-hl"
        data-anim={animState}
      >
        {heading.slice(index, index + phrase.length)}
      </span>
      {heading.slice(index + phrase.length)}
    </>
  );
}

/**
 * Custom royal-blue SVG line illustration: laptop + security shield + checkmark
 * with subtle yellow marker accent. Matches Interactive Examples line style.
 *
 * Choreography:
 * - 0–1000ms:    laptop outline
 * - 450–1450ms:  security shield
 * - 900–1750ms:  checkmark + yellow marker accent
 */
function PrivacyShieldSvg({
  animState,
  runKey,
}: {
  readonly animState: 'pending' | 'play' | 'replay' | 'settled';
  readonly runKey: number;
}) {
  return (
    <svg
      key={`shield-${runKey}`}
      className="pf-illus-svg"
      data-anim={animState}
      viewBox="0 0 132 94"
      fill="none"
      aria-hidden="true"
      focusable="false"
    >
      {/* 0–1000ms: Laptop outline */}
      <rect className="pf-stroke pf-laptop" pathLength={1} x="20" y="14" width="92" height="58" rx="4" style={dd(0, 640)} />
      <path className="pf-stroke pf-laptop" pathLength={1} d="M29 24h36M29 34h26M29 44h22M29 54h18" style={dd(260, 560)} />
      <path className="pf-stroke pf-laptop" pathLength={1} d="M10 72h112l-6 10H16l-6-10z" style={dd(360, 620)} />
      <path className="pf-stroke pf-laptop" pathLength={1} d="M56 72v3h20v-3" style={dd(740, 260)} />

      {/* 450–1450ms: Security shield overlapping laptop */}
      <path
        className="pf-stroke pf-shield pf-fill-white"
        pathLength={1}
        d="M84 26l22 8v18c0 15-10 26-22 31-12-5-22-16-22-31V34l22-8z"
        style={dd(450, 760)}
      />
      <path
        className="pf-stroke pf-shield"
        pathLength={1}
        d="M84 32l16 6v14c0 11-7 19-16 23-9-4-16-12-16-23V38l16-6z"
        style={dd(720, 680)}
      />

      {/* 900–1750ms: Yellow marker accent + checkmark */}
      <circle
        className="pf-accent-fill"
        cx="84"
        cy="54"
        r="11.5"
        style={dd(920, 480)}
      />
      <path
        className="pf-stroke pf-check"
        pathLength={1}
        d="M76 54.5l5.5 5.5 11.5-12"
        style={dd(1080, 620)}
      />
    </svg>
  );
}

function OutlinedCheckIcon() {
  return (
    <svg
      className="pf-point-icon"
      width="20"
      height="20"
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle cx="10" cy="10" r="8" />
      <path d="M6.5 10.3l2.3 2.3 4.8-5" />
    </svg>
  );
}

interface PrivacyFaqSectionProps {
  readonly onCreateBrief: () => void;
}

export function PrivacyFaqSection({ onCreateBrief }: PrivacyFaqSectionProps) {
  const { language, t } = useLanguage();
  const tx = WORKSPACE_EXTRA[language];
  const reducedMotion = usePrefersReducedMotion();

  // First question open by default; users can close it or switch (single-open accordion).
  const [openIndex, setOpenIndex] = useState<number | null>(0);

  const privacyColRef = useRef<HTMLDivElement | null>(null);
  const settleTimerRef = useRef<number | null>(null);
  const hasEnteredRef = useRef(false);
  const hasLeftRef = useRef(false);
  const lastSettledAtRef = useRef(0);
  const [runKey, setRunKey] = useState(0);

  const [animState, setAnimState] = useState<'pending' | 'play' | 'replay' | 'settled'>(() => {
    if (
      typeof window === 'undefined' ||
      typeof IntersectionObserver === 'undefined' ||
      reducedMotion
    ) {
      return 'settled';
    }
    return 'pending';
  });
  const animStateRef = useRef(animState);
  animStateRef.current = animState;

  const scheduleSettle = useCallback(() => {
    if (settleTimerRef.current !== null) {
      window.clearTimeout(settleTimerRef.current);
    }
    settleTimerRef.current = window.setTimeout(() => {
      settleTimerRef.current = null;
      lastSettledAtRef.current = Date.now();
      setAnimState('settled');
    }, SETTLE_MS);
  }, []);

  useEffect(() => {
    return () => {
      if (settleTimerRef.current !== null) {
        window.clearTimeout(settleTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (reducedMotion) {
      setAnimState('settled');
      return;
    }
    if (typeof window === 'undefined' || typeof IntersectionObserver === 'undefined') {
      setAnimState('settled');
      return;
    }
    const node = privacyColRef.current;
    if (!node) return;

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[entries.length - 1];
        if (!entry) return;

        if (!entry.isIntersecting || entry.intersectionRatio === 0) {
          if (hasEnteredRef.current) {
            hasLeftRef.current = true;
          }
          return;
        }

        if (!hasEnteredRef.current && entry.intersectionRatio >= 0.18) {
          hasEnteredRef.current = true;
          setAnimState('play');
          scheduleSettle();
          return;
        }

        if (
          hasEnteredRef.current &&
          hasLeftRef.current &&
          entry.intersectionRatio >= 0.2 &&
          animStateRef.current === 'settled'
        ) {
          hasLeftRef.current = false;
          if (Date.now() - lastSettledAtRef.current >= REPLAY_COOLDOWN_MS) {
            setRunKey((k) => k + 1);
            setAnimState('replay');
            scheduleSettle();
          }
        }
      },
      { threshold: [0, 0.18, 0.2] }
    );

    observer.observe(node);
    return () => observer.disconnect();
  }, [reducedMotion, scheduleSettle]);

  const effectiveAnim = reducedMotion ? 'settled' : animState;

  const toggleFaq = (idx: number) => {
    setOpenIndex((prev) => (prev === idx ? null : idx));
  };

  return (
    <section className="ed-section pf-section" aria-label={language === "en" ? "Privacy and frequently asked questions" : tx.stepPrivacy + " / " + t.landing.faqHeading}>
      <div className="container pf-split">
        {/* LEFT COLUMN (40%) — PRIVACY */}
        <div
          ref={privacyColRef}
          id="privacy"
          className="pf-privacy"
          aria-labelledby="privacy-heading"
          data-anim={effectiveAnim}
        >
          <div className="pf-illus-wrap">
            <PrivacyShieldSvg animState={effectiveAnim} runKey={runKey} />
          </div>

          <span className="ed-eyebrow">{tx.stepPrivacy} · {{en:'Local Processing',hi:'इसी डिवाइस पर प्रक्रिया',mr:'याच उपकरणावर प्रक्रिया'}[language]}</span>

          <h2 id="privacy-heading" className="pf-heading">
            {renderPrivacyHeading(
              t.landing.privacyHeading,
              HIGHLIGHT_DEVICE_PHRASE[language],
              effectiveAnim,
              runKey
            )}
          </h2>

          <p className="pf-lead">{t.landing.privacyLead}</p>

          <button
            type="button"
            className="ed-text-link pf-cta"
            onClick={onCreateBrief}
          >
            <span>{language === 'hi' ? 'गोपनीयता और जानकारी छिपाने के विकल्प देखें' : language === 'mr' ? 'गोपनीयता व माहिती लपवण्याचे पर्याय पाहा' : 'See privacy & masking controls'}</span>
            <ArrowRight size={15} aria-hidden="true" />
          </button>

          <ul className="pf-points">
            <li className="pf-point">
              <OutlinedCheckIcon />
              <div className="pf-point__body">
                <h3 className="pf-point__title">{t.landing.privacyPoint1Title}</h3>
                <p className="pf-point__text">{t.landing.privacyPoint1Text}</p>
              </div>
            </li>
            <li className="pf-point">
              <OutlinedCheckIcon />
              <div className="pf-point__body">
                <h3 className="pf-point__title">{t.landing.privacyPoint2Title}</h3>
                <p className="pf-point__text">{t.landing.privacyPoint2Text}</p>
              </div>
            </li>
          </ul>
        </div>

        {/* RIGHT COLUMN (60%) — NUMBERED FAQ ACCORDION */}
        <div id="faq" className="pf-faq" aria-labelledby="faq-heading">
          <span className="ed-eyebrow">{{en:'FAQ',hi:'सामान्य सवाल',mr:'नेहमीचे प्रश्न'}[language]}</span>
          <h2 id="faq-heading" className="pf-heading">
            {t.landing.faqHeading}
          </h2>

          <div className="pf-faq-list">
            {t.landing.faq.map((item, idx) => {
              const isOpen = openIndex === idx;
              const num = String(idx + 1).padStart(2, '0');
              const btnId = `faq-btn-${idx}`;
              const panelId = `faq-panel-${idx}`;

              return (
                <div
                  key={idx}
                  className={`pf-faq-item${isOpen ? ' is-open' : ''}`}
                >
                  <h3 className="pf-faq-q">
                    <button
                      id={btnId}
                      type="button"
                      className="pf-faq-trigger"
                      aria-expanded={isOpen}
                      aria-controls={panelId}
                      onClick={() => toggleFaq(idx)}
                    >
                      <span className="pf-faq-num" aria-hidden="true">
                        {num}
                      </span>
                      <span className="pf-faq-text">{item.q}</span>
                      <span className="pf-faq-plus" aria-hidden="true">
                        <svg
                          width="16"
                          height="16"
                          viewBox="0 0 16 16"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="1.75"
                          strokeLinecap="round"
                        >
                          <path d="M8 2.5v11M2.5 8h11" />
                        </svg>
                      </span>
                    </button>
                  </h3>

                  <div
                    id={panelId}
                    role="region"
                    aria-labelledby={btnId}
                    aria-hidden={!isOpen}
                    className="pf-faq-panel"
                    data-open={isOpen ? 'true' : 'false'}
                  >
                    <div className="pf-faq-panel__inner">
                      <p className="pf-faq-answer">{item.a}</p>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
