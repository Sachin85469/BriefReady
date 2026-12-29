import { useEffect, useReducer, useRef } from 'react';
import type { ExampleRequestItem } from './data/exampleLibrary';
import {
  UNAVAILABLE_TEAM_ADAPTERS,
  type TeamAdapters,
} from './integration/adapters';
import { LanguageProvider, useLanguage, type TranslationDict } from './i18n';
import {
  appReducer,
  createInitialState,
  hasWorkToProtect,
} from './state/reducer';
import { BrandMark } from './components/BrandMark';
import { ConfirmDialog } from './components/ConfirmDialog';
import { LandingView } from './components/LandingView';
import { SiteHeader } from './components/SiteHeader';
import { WorkspaceView } from './components/WorkspaceView';

interface AppProps {
  /** Optional adapter bundle for UI6 integration testing or real teammate modules. */
  readonly adapters?: TeamAdapters;
}

function localizeAnnouncement(raw: string, t: TranslationDict): string {
  if (!raw) return '';
  if (raw.includes('Loaded the fictional sample request')) {
    return t.announcements.loadedSample;
  }
  if (raw.includes('Loaded example text into the editor')) {
    return t.announcements.loadedTemplate;
  }
  if (raw.includes('Showing the labelled fictional sample')) {
    return t.announcements.showingSample;
  }
  if (raw.includes('Captured your request locally')) {
    return t.announcements.savedLive;
  }
  if (raw.includes('Workspace reset')) {
    return t.announcements.resetDone;
  }
  if (raw.includes('Cancelled.')) {
    return t.announcements.cancelled;
  }
  if (raw.includes('already open')) {
    return t.announcements.alreadyOpen;
  }
  if (raw.includes('cannot be accepted')) {
    return t.announcements.cannotAccept;
  }
  if (raw.includes('accepted as a deliverable')) {
    return `${t.workspace.subjects['Website build']} ${t.announcements.accepted}`;
  }
  if (raw.includes('declined')) {
    return `${t.workspace.subjects['Website build']} ${t.announcements.declined}`;
  }
  if (raw.includes('returned to pending')) {
    return `${t.workspace.subjects['Website build']} ${t.announcements.returnedPending}`;
  }
  return raw;
}

function AppShell({ adapters }: { readonly adapters: TeamAdapters }) {
  const { t } = useLanguage();
  const [state, dispatch] = useReducer(
    appReducer,
    undefined,
    createInitialState
  );
  const previousView = useRef(state.activeView);
  const pendingSectionRef = useRef<string | null>(null);

  // UI5: Browser navigation warning when unsaved work exists in memory.
  useEffect(() => {
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      if (hasWorkToProtect(state)) {
        event.preventDefault();
        event.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [state]);

  useEffect(() => {
    document.title =
      state.activeView === 'landing'
        ? t.htmlTitleLanding
        : t.htmlTitleWorkspace;

    if (pendingSectionRef.current && state.activeView === 'landing') {
      const targetId = pendingSectionRef.current;
      pendingSectionRef.current = null;
      window.requestAnimationFrame(() => {
        document
          .getElementById(targetId)
          ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
      previousView.current = state.activeView;
      return;
    }

    if (previousView.current !== state.activeView) {
      previousView.current = state.activeView;
      document.getElementById('main-heading')?.focus();
    }
  }, [state.activeView, t.htmlTitleLanding, t.htmlTitleWorkspace]);

  const handleJumpToSection = (sectionId: string) => {
    if (state.activeView !== 'landing') {
      pendingSectionRef.current = sectionId;
      dispatch({ type: 'NAVIGATE_VIEW', view: 'landing' });
      return;
    }
    document
      .getElementById(sectionId)
      ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleSelectExample = (item: ExampleRequestItem) => {
    if (item.hasSampleAnalysis) {
      dispatch({ type: 'REQUEST_LOAD_EXAMPLE', openWorkspace: true });
    } else {
      dispatch({
        type: 'REQUEST_LOAD_TEMPLATE',
        text: item.text,
        openWorkspace: true,
      });
    }
  };

  const handleReviewSubmit = () => {
    dispatch({ type: 'REVIEW_INPUT' });
    // Connect Sachin's real analysis adapter when available.
    if (adapters.analysis.available && state.draftText.trim().length > 0) {
      const source = {
        sourceId: `${state.project.projectId}-req`,
        kind: 'request' as const,
        sourceRevision: (state.project.activeRequest?.sourceRevision ?? 0) + 1,
        originalText: state.draftText,
      };
      const result = adapters.analysis.analyzeRequest(source);
      dispatch({
        type: 'APPLY_ANALYSIS_RESULT',
        clauses: result.clauses,
        findings: result.findings,
        openDecisions: result.openDecisions,
      });
      if (adapters.questions.available) {
        const nextQuestions = adapters.questions.reconcileQuestions({
          openDecisions: result.openDecisions,
          existingQuestions: state.project.questions,
          draftRevision: state.project.draftRevision + 1,
        });
        dispatch({ type: 'SET_QUESTIONS', questions: nextQuestions });
      }
    }
  };

  const handleSubmitReply = () => {
    if (adapters.analysis.available) {
      const replySource = {
        sourceId: `${state.project.projectId}-reply`,
        kind: 'reply' as const,
        sourceRevision: (state.project.reply?.sourceRevision ?? 0) + 1,
        originalText: state.replyText,
      };
      const diff = adapters.analysis.compareReply({
        sentSnapshot: state.project.sentCopy,
        currentProject: state.project,
        reply: replySource,
      });
      dispatch({
        type: 'SUBMIT_REPLY',
        clauses: diff.clauses,
        changes: diff.changes,
        newFindings: diff.findings,
      });
      return;
    }
    dispatch({ type: 'SUBMIT_REPLY' });
  };

  return (
    <div className="app-shell">
      <a href="#main-heading" className="skip-link visually-hidden">
        {t.skipToMain}
      </a>

      <SiteHeader
        activeView={state.activeView}
        onNavigateView={(view) => dispatch({ type: 'NAVIGATE_VIEW', view })}
        onJumpToSection={handleJumpToSection}
      />

      {state.activeView === 'landing' ? (
        <LandingView
          onCreateBrief={() =>
            dispatch({ type: 'NAVIGATE_VIEW', view: 'workspace' })
          }
          onSelectExample={handleSelectExample}
        />
      ) : (
        <WorkspaceView
          state={state}
          adapters={adapters}
          onDraftTextChange={(text) =>
            dispatch({ type: 'SET_DRAFT_TEXT', text })
          }
          onReviewSubmit={handleReviewSubmit}
          onSelectExample={handleSelectExample}
          onRequestReset={() => dispatch({ type: 'REQUEST_RESET' })}
          onSelectFinding={(findingId) =>
            dispatch({ type: 'SELECT_FINDING', findingId })
          }
          onSetFindingAcceptance={(findingId, acceptState) =>
            dispatch({
              type: 'SET_FINDING_ACCEPTANCE',
              findingId,
              acceptState,
            })
          }
          onAddFinding={(payload) => dispatch({ type: 'ADD_FINDING', payload })}
          onEditFinding={(payload) =>
            dispatch({ type: 'EDIT_FINDING', payload })
          }
          onRelinkEvidence={(findingId, evidence) =>
            dispatch({ type: 'RELINK_EVIDENCE', findingId, evidence })
          }
          onRecordBriefCopySuccess={(params) =>
            dispatch({ type: 'RECORD_BRIEF_COPY_SUCCESS', ...params })
          }
          onSetCopyStatus={(status) =>
            dispatch({ type: 'SET_COPY_STATUS', status })
          }
          onRequestMarkSent={(exactText, draftRevision) =>
            dispatch({
              type: 'REQUEST_MARK_SENT',
              exactText,
              draftRevision,
            })
          }
          onPrivateNotesChange={(text) =>
            dispatch({ type: 'SET_PRIVATE_NOTE', text })
          }
          onReplyTextChange={(text) =>
            dispatch({ type: 'SET_REPLY_TEXT', text })
          }
          onSubmitReply={handleSubmitReply}
          onAddManualChange={(item) =>
            dispatch({ type: 'ADD_MANUAL_REPLY_CHANGE', item })
          }
          onResolveChange={(changeId, resolution) =>
            dispatch({
              type: 'SET_REPLY_CHANGE_RESOLUTION',
              changeId,
              resolution,
            })
          }
          onMaskedTextChange={(text) =>
            dispatch({ type: 'SET_MASKED_PREVIEW_TEXT', text })
          }
          onConsentChange={(granted) =>
            dispatch({ type: 'SET_API_CONSENT', granted })
          }
          onDismissSuggestion={(suggestionId) =>
            dispatch({ type: 'DISMISS_SUGGESTION', suggestionId })
          }
          onImportProject={(project) =>
            dispatch({ type: 'APPLY_VALIDATED_IMPORT', project })
          }
          onToggleQuestionSelected={(questionId) =>
            dispatch({ type: 'TOGGLE_QUESTION_SELECTED', questionId })
          }
          onEditQuestionWording={(questionId, wording) =>
            dispatch({
              type: 'EDIT_QUESTION_WORDING',
              questionId,
              wording,
            })
          }
          onSwapQuestions={(dropId, pickId) =>
            dispatch({ type: 'SWAP_QUESTIONS', dropId, pickId })
          }
        />
      )}

      <footer className="site-footer">
        <div className="container site-footer__inner">
          <div className="brand-button" style={{ cursor: 'default' }}>
            <BrandMark />
          </div>

          <nav className="footer-links" aria-label={t.nav.footerAria}>
            <button
              type="button"
              onClick={() => handleJumpToSection('how-it-works')}
            >
              {t.nav.howItWorks}
            </button>
            <button
              type="button"
              onClick={() => handleJumpToSection('examples')}
            >
              {t.nav.examples}
            </button>
            <button type="button" onClick={() => handleJumpToSection('faq')}>
              FAQ
            </button>
            <button
              type="button"
              onClick={() =>
                dispatch({ type: 'NAVIGATE_VIEW', view: 'workspace' })
              }
            >
              {t.nav.workspace}
            </button>
          </nav>

          <p className="footer-note">{t.landing.footerNote}</p>
        </div>
      </footer>

      <div className="visually-hidden" aria-live="polite" aria-atomic="true">
        {localizeAnnouncement(state.announcement, t)}
      </div>

      <ConfirmDialog
        action={state.pendingConfirm}
        onConfirm={() => dispatch({ type: 'CONFIRM_PENDING_ACTION' })}
        onCancel={() => dispatch({ type: 'CANCEL_PENDING_ACTION' })}
      />
    </div>
  );
}

export function App({ adapters = UNAVAILABLE_TEAM_ADAPTERS }: AppProps = {}) {
  return (
    <LanguageProvider>
      <AppShell adapters={adapters} />
    </LanguageProvider>
  );
}

export default App;
