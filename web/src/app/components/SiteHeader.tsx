import { useEffect, useRef, useState } from 'react';
import { Menu, X } from 'lucide-react';
import type { AppView } from '../state/reducer';
import { useLanguage } from '../i18n';
import { WORKSPACE_EXTRA } from '../i18n/workspaceExtra';
import { scrollBehavior } from '../hooks/useMotion';
import { BrandMark } from './BrandMark';
import { LanguageSelect } from './LanguageSelect';
import { StudioButton } from './ProjectTools';

interface SiteHeaderProps {
  readonly activeView: AppView;
  readonly onNavigateView: (view: AppView) => void;
  readonly onJumpToSection: (sectionId: string) => void;
}

export function SiteHeader({
  activeView,
  onNavigateView,
  onJumpToSection,
}: SiteHeaderProps) {
  const { language, t } = useLanguage();
  const privacyLabel = WORKSPACE_EXTRA[language].stepPrivacy;
  const [menuOpen, setMenuOpen] = useState(false);
  const headerRef = useRef<HTMLElement | null>(null);
  const menuBtnRef = useRef<HTMLButtonElement | null>(null);
  const drawerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setMenuOpen(false);
  }, [activeView]);

  useEffect(() => {
    if (!menuOpen) return;
    if (drawerRef.current) drawerRef.current.scrollTop = 0;
    const compact = window.matchMedia?.('(max-width: 920px)');
    const closeOnDesktop = () => {
      if (!compact?.matches) setMenuOpen(false);
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMenuOpen(false);
        menuBtnRef.current?.focus();
      }
    };

    const handlePointerDown = (event: MouseEvent) => {
      if (
        headerRef.current &&
        !headerRef.current.contains(event.target as Node)
      ) {
        setMenuOpen(false);
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    document.addEventListener('mousedown', handlePointerDown);
    compact?.addEventListener?.('change', closeOnDesktop);
    return () => {
      compact?.removeEventListener?.('change', closeOnDesktop);
      document.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('mousedown', handlePointerDown);
    };
  }, [menuOpen]);

  const handleSection = (sectionId: string) => {
    setMenuOpen(false);
    if (menuOpen) window.requestAnimationFrame(() => onJumpToSection(sectionId));
    else onJumpToSection(sectionId);
  };

  const handleHome = () => {
    setMenuOpen(false);
    onNavigateView('landing');
    window.requestAnimationFrame(() => {
      document.getElementById('main-heading')?.focus({preventScroll:true});
      window.scrollTo({top:0,behavior:scrollBehavior()});
    });
  };

  const handleWorkspace = () => {
    setMenuOpen(false);
    if (activeView === 'workspace') {
      window.requestAnimationFrame(() => {
        document.querySelector<HTMLElement>('.workspace-main .stepper__btn[aria-current]')?.focus({preventScroll:true});
        window.scrollTo({top:0,behavior:scrollBehavior()});
      });
      return;
    }
    onNavigateView('workspace');
  };

  return (
    <header className="site-header" ref={headerRef}
      onBlur={event => {
        if (menuOpen && event.relatedTarget instanceof Node &&
            !event.currentTarget.contains(event.relatedTarget)) setMenuOpen(false);
      }}>
      <div className="container site-header__inner">
        <button
          type="button"
          className="brand-button"
          onClick={handleHome}
        >
          <BrandMark />
        </button>

        {/* Desktop navigation: How it works, Examples, Language, Get started */}
        <div className="desktop-controls">
          <nav className="desktop-nav" aria-label={t.nav.primaryAria}>
            <button
              type="button"
              className="nav-link"
              onClick={() => handleSection('how-it-works')}
            >
              {t.nav.howItWorks}
            </button>
            <button
              type="button"
              className="nav-link"
              onClick={() => handleSection('examples')}
            >
              {t.nav.examples}
            </button>
            <button
              type="button"
              className="nav-link"
              onClick={() => handleSection('privacy')}
            >
              {privacyLabel}
            </button>
            <button
              type="button"
              className="nav-link"
              onClick={() => handleSection('faq')}
            >
              {{en:'FAQ',hi:'सामान्य सवाल',mr:'नेहमीचे प्रश्न'}[language]}
            </button>
          </nav>

          <StudioButton/>
          <LanguageSelect />

          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={handleWorkspace}
          >
            {activeView === 'workspace' ? t.nav.workspace : t.nav.getStarted}
          </button>
        </div>

        {/* Mobile: Language selector + hamburger menu on the right */}
        <div className="mobile-controls">
          <LanguageSelect />
          <button
            ref={menuBtnRef}
            type="button"
            className="mobile-menu-toggle"
            aria-expanded={menuOpen}
            aria-controls="mobile-nav-drawer"
            aria-label={menuOpen ? t.nav.closeMenu : t.nav.openMenu}
            onClick={() => setMenuOpen((prev) => !prev)}
          >
            {menuOpen ? (
              <X size={20} aria-hidden="true" />
            ) : (
              <Menu size={20} aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      <div
        id="mobile-nav-drawer"
        ref={drawerRef}
        className="mobile-drawer"
        hidden={!menuOpen}
      >
        <nav className="container mobile-drawer__nav" aria-label={t.nav.mobileAria}>
          <button
            type="button"
            className="mobile-drawer__link"
            aria-current={activeView === 'landing' ? 'page' : undefined}
            onClick={handleHome}
          >
            {t.nav.overview}
          </button>
          <button
            type="button"
            className="mobile-drawer__link"
            onClick={() => handleSection('how-it-works')}
          >
            {t.nav.howItWorks}
          </button>
          <button
            type="button"
            className="mobile-drawer__link"
            onClick={() => handleSection('examples')}
          >
            {t.nav.examples}
          </button>
          <button
            type="button"
            className="mobile-drawer__link"
            onClick={() => handleSection('privacy')}
          >
            {privacyLabel}
          </button>
          <button
            type="button"
            className="mobile-drawer__link"
            onClick={() => handleSection('faq')}
          >
            {{en:'FAQ',hi:'सामान्य सवाल',mr:'नेहमीचे प्रश्न'}[language]}
          </button>
          <div className="mobile-drawer__cta">
            <StudioButton exit={()=>{setMenuOpen(false);menuBtnRef.current?.focus({preventScroll:true})}}/>
            <button
              type="button"
              className="btn btn-primary"
              onClick={handleWorkspace}
            >
              {activeView === 'workspace' ? t.nav.workspace : t.nav.getStarted}
            </button>
          </div>
        </nav>
      </div>
    </header>
  );
}
