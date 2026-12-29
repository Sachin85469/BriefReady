import { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, Globe } from 'lucide-react';
import { LANGUAGE_OPTIONS, useLanguage } from '../i18n';

export function LanguageSelect() {
  const { language, setLanguage, t } = useLanguage();
  const [open, setOpen] = useState(false);
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (event: MouseEvent) => {
      if (
        wrapperRef.current &&
        !wrapperRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const currentLabel =
    LANGUAGE_OPTIONS.find((item) => item.code === language)?.label ?? 'English';

  return (
    <div className="lang-select" ref={wrapperRef}>
      <button
        ref={triggerRef}
        type="button"
        className="lang-select__trigger"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`${t.nav.language}: ${currentLabel}`}
        onClick={() => setOpen((prev) => !prev)}
      >
        <Globe size={15} aria-hidden="true" />
        <span>{currentLabel}</span>
        <ChevronDown size={14} aria-hidden="true" />
      </button>

      {open && (
        <div
          className="lang-select__menu"
          role="menu"
          aria-label={t.nav.language}
        >
          {LANGUAGE_OPTIONS.map((option) => (
            <button
              key={option.code}
              type="button"
              role="menuitemradio"
              aria-checked={language === option.code}
              className="lang-select__option"
              onClick={() => {
                setLanguage(option.code);
                setOpen(false);
                triggerRef.current?.focus();
              }}
            >
              <span>{option.label}</span>
              {language === option.code && (
                <Check size={15} aria-hidden="true" />
              )}
            </button>
          ))}
          <p className="lang-select__note">{t.nav.englishSourceNote}</p>
        </div>
      )}
    </div>
  );
}
