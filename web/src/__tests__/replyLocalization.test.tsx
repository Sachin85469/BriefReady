import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { analyzeRequest } from '../analysis/extractors';
import { compareReply } from '../analysis/replyCompare';
import { EvidenceQuote } from '../app/components/EvidenceQuote';
import { LanguageSelect } from '../app/components/LanguageSelect';
import { ReplyPanel } from '../app/components/ReplyPanel';
import { SiteHeader } from '../app/components/SiteHeader';
import { LanguageProvider, LANGUAGE_STORAGE_KEY } from '../app/i18n';
import { createInitialState } from '../app/state/reducer';
import type { Source } from '../contracts';

afterEach(() => {
  cleanup();
  localStorage.removeItem(LANGUAGE_STORAGE_KEY);
  document.documentElement.lang = 'en';
});

describe('mobile navigation', () => {
  it('closes when focus leaves the drawer and resets its scroll on reopening', () => {
    const {container} = render(<LanguageProvider>
      <SiteHeader activeView="landing" onNavigateView={vi.fn()} onJumpToSection={vi.fn()}/>
      <button type="button">Outside</button>
    </LanguageProvider>);
    const toggle = screen.getByRole('button', {name:'Open menu'});
    const drawer = container.querySelector<HTMLElement>('#mobile-nav-drawer')!;
    fireEvent.click(toggle);
    drawer.scrollTop = 95;
    const start = drawer.querySelector<HTMLButtonElement>('.mobile-drawer__cta button')!;
    fireEvent.blur(start, {relatedTarget:screen.getByRole('button', {name:'Outside'})});
    expect(drawer).not.toBeVisible();
    fireEvent.click(toggle);
    expect(drawer.scrollTop).toBe(0);
    fireEvent.keyDown(document, {key:'Escape'});
    expect(toggle).toHaveFocus();
    expect(drawer).not.toBeVisible();
  });
});

describe('localized evidence and client change controls', () => {
  it('highlights the qualifier only, preserving the full client quote', () => {
    localStorage.setItem(LANGUAGE_STORAGE_KEY, 'mr');
    const quote = 'Deliver around 4 posters by 12 March, ideally.';
    const {container} = render(<LanguageProvider><EvidenceQuote text={quote}/></LanguageProvider>);
    expect(container.textContent).toBe('“' + quote + '” स्पष्टीकरण आवश्यक');
    expect([...container.querySelectorAll('mark')].map(m => m.textContent)).toEqual(['around', 'ideally']);
  });

  it('switches the controls without modifying the reply, evidence or edited client message', () => {
    const state = createInitialState();
    const activeRequest: Source = {kind:'request', sourceId:'req', sourceRevision:1,
      originalText:'We need a website. No login at launch.'};
    const reply: Source = {kind:'reply', sourceId:'reply', sourceRevision:1,
      originalText:'Please add login at launch.'};
    const currentProject = {...state.project, draftRevision:1, activeRequest, ...analyzeRequest(activeRequest)};
    const diff = compareReply({currentProject, sentSnapshot:null, reply});
    const project = {...currentProject, draftRevision:2, reply, openDecisions:diff.openDecisions,
      clauses:[...currentProject.clauses, ...diff.clauses], findings:[...currentProject.findings, ...diff.findings]};
    localStorage.setItem(LANGUAGE_STORAGE_KEY, 'mr');
    render(<LanguageProvider>
      <LanguageSelect/>
      <ReplyPanel state={{...state, project, replyChanges:diff.changes, draftText:activeRequest.originalText,
        replyText:reply.originalText}} onPrivateNotesChange={vi.fn()} onReplyTextChange={vi.fn()}
        onSubmitReply={vi.fn()} onAddManualChange={vi.fn()} onResolveChange={vi.fn()}/>
    </LanguageProvider>);
    expect(screen.getByRole('button', {name:'मूळ तपशील ठेवा'})).toBeInTheDocument();
    expect(screen.getByRole('button', {name:'मसुद्यात उत्तर वापरा'})).toBeInTheDocument();
    fireEvent.click(screen.getByText('कामातील बदलांबाबत संदेश'));
    const message = screen.getByLabelText('क्लायंटसाठी संदेश') as HTMLTextAreaElement;
    expect(message.value).toContain(reply.originalText);
    fireEvent.change(message, {target:{value:'Could we confirm the change?'}});
    expect(screen.getByRole('button',{name:'संदेश कॉपी करा'})).toBeDisabled();
    fireEvent.click(screen.getByRole('button',{name:/मराठी/}));
    fireEvent.click(screen.getByRole('menuitemradio',{name:'हिंदी'}));
    expect(screen.getByLabelText('क्लाइंट के लिए संदेश')).toHaveValue('Could we confirm the change?');
    expect(screen.getByDisplayValue(reply.originalText)).toBeVisible();
    expect(screen.getByRole('button',{name:'संदेश कॉपी करें'})).toBeDisabled();
    fireEvent.click(screen.getByRole('button',{name:'मूल संदेश वापस लाएँ'}));
    expect(message.value).toContain(reply.originalText);
    expect(screen.getByRole('button',{name:'मूल विवरण रखें'})).toBeInTheDocument();
  });
});
