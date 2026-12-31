import {exampleText} from './i18n/examples';
import {initHistory,withHistory} from './state/history';
import {PreferencesProvider,usePreferences} from './preferences';
import {Studio,type Intake} from './components/ProjectTools';
import { useTabBackup } from './hooks/useTabBackup';
import { useEffect, useLayoutEffect, useReducer, useRef, useState } from 'react';
import { SAMPLE_REQUEST_TEXT, SAMPLE_SOURCE, type Project } from '../contracts';
import type { ExampleRequestItem } from './data/exampleLibrary';
import type { TeamAdapters } from './integration/adapters';
import {
  DEFAULT_TEAM_ADAPTERS,
  toQuestionDecisions,
} from './integration/liveAdapters';
import { LanguageProvider, useLanguage, type TranslationDict } from './i18n';
import { WORKSPACE_EXTRA } from './i18n/workspaceExtra';
import { scrollBehavior, useEntranceAnimation } from './hooks/useMotion';
import {
  hasWorkToProtect,
  validateRequestText,
} from './state/reducer';
import { BrandMark } from './components/BrandMark';
import { ConfirmDialog } from './components/ConfirmDialog';
import { LandingView } from './components/LandingView';
import { SiteHeader } from './components/SiteHeader';
import { WorkspaceView } from './components/WorkspaceView';
import { TourHost, type TourScene } from './components/ProductTour';

function focusSection(id:string) {
  const section = document.getElementById(id);
  if (!section) return;
  const heading = section.querySelector('h2');
  if (heading) {
    heading.tabIndex = -1;
    heading.focus({preventScroll:true});
  }
  section.scrollIntoView({behavior:scrollBehavior(),block:'start'});
}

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
    return raw.includes('Website build')
      ? `${t.workspace.subjects['Website build']} ${t.announcements.accepted}`
      : raw;
  }
  if (raw.includes('declined')) {
    return raw.includes('Website build')
      ? `${t.workspace.subjects['Website build']} ${t.announcements.declined}`
      : raw;
  }
  if (raw.includes('returned to pending')) {
    return raw.includes('Website build')
      ? `${t.workspace.subjects['Website build']} ${t.announcements.returnedPending}`
      : raw;
  }
  return raw;
}

function AppShell({ adapters, tour }: { readonly adapters: TeamAdapters; tour?: TourScene }) {
  const { language, setLanguage, t } = useLanguage();
  const tx = WORKSPACE_EXTRA[language];
  const [record, dispatch] = useReducer(withHistory,undefined,initHistory);
  const editor=record.current;
  const {prefs}=usePreferences();
  const [source,setSource]=useState<(Intake & {id:string}) | null>(null);
  const [openId,reopen]=useState(0);
  const intake=source?.id===editor.project.projectId ? source : {mode:prefs.mode,projectType:''};
  const changeIntake=(i:Intake)=>setSource({...i,id:editor.project.projectId});
  const state = tour?.state ?? editor;
  function openProject(project:Project) {
    // JSON and tab backups omit intake preferences. Reused project IDs must
    // never carry the previous client's project type into the imported brief.
    setSource(null);
    dispatch({type:'APPLY_VALIDATED_IMPORT',project});
  }
  const backup = useTabBackup(editor, adapters.recovery, openProject, !!tour);
  const { entrancePhase, entranceRunId, replayEntrance } =
    useEntranceAnimation(state.activeView === 'landing');

  // Dev-only shortcut: Ctrl+Shift+L replays the homepage entrance for visual QA.
  useEffect(() => {
    const isDev = Boolean(
      (import.meta as unknown as { readonly env?: { readonly DEV?: boolean } })
        .env?.DEV
    );
    if (!isDev || tour) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (
        (event.ctrlKey || event.metaKey) &&
        event.shiftKey &&
        event.key.toLowerCase() === 'l'
      ) {
        event.preventDefault();
        replayEntrance();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [replayEntrance]);
  const previousView = useRef(state.activeView);
  const [openPrivacy, setOpenPrivacy] = useState(false);
  useEffect(() => {
    if (state.activeView === 'landing') setOpenPrivacy(false);
  }, [state.activeView]);
  const pendingSectionRef = useRef<string | null>(null);

  // UI5: Browser navigation warning when unsaved work exists in memory.
  useEffect(() => {
    if (tour) return;
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      if (hasWorkToProtect(state)) {
        event.preventDefault();
        event.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [state]);

  useLayoutEffect(() => {
    if (tour) return;
    document.title =
      state.activeView === 'landing'
        ? t.htmlTitleLanding
        : t.htmlTitleWorkspace;

    if (pendingSectionRef.current && state.activeView === 'landing') {
      const targetId = pendingSectionRef.current;
      pendingSectionRef.current = null;
      window.requestAnimationFrame(() => {
        focusSection(targetId);
      });
      previousView.current = state.activeView;
      return;
    }

    if (previousView.current !== state.activeView) {
      previousView.current = state.activeView;
      // Start a new screen at its navigation instead of scrolling the new
      // document from the previous screen's offset to a centred heading.
      if (window.scrollY && state.activeView === 'workspace') {
        window.scrollTo({top:0,behavior:'instant'});
      }
      document.getElementById('main-heading')?.focus({preventScroll:true});
    }
  }, [state.activeView, t.htmlTitleLanding, t.htmlTitleWorkspace]);

  const handleJumpToSection = (sectionId: string) => {
    if (state.activeView !== 'landing') {
      pendingSectionRef.current = sectionId;
      dispatch({ type: 'NAVIGATE_VIEW', view: 'landing' });
      return;
    }
    focusSection(sectionId);
  };

  // Keep Kalpak's controlled QuestionPanel reconciled after edits, acceptances, or replies.
  useEffect(() => {
    if (tour || !adapters.questions.available || !state.project.activeRequest) return;
    const nextDecisions = toQuestionDecisions({
      openDecisions: state.project.openDecisions,
      findings: state.project.findings,
      replyChanges: state.replyChanges,
    });
    if (
      nextDecisions.length === 0 &&
      state.questionDecisions.length === 0 &&
      state.project.questions.length === 0 &&
      (state.questionState === null ||
        (state.questionState.rankedQuestions.length === 0 &&
          state.questionState.draftRevision === state.project.draftRevision))
    ) {
      return;
    }
    dispatch({
      type: 'SYNC_QUESTION_DECISIONS',
      decisions: nextDecisions,
    });
    // Trigger strictly on source, draftRevision, openDecisions, or reply-change shifts to avoid loops.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    adapters.questions.available,
    state.project.activeRequest?.sourceId,
    state.project.activeRequest?.sourceRevision,
    state.project.draftRevision,
    state.project.openDecisions,
    state.replyChanges,
  ]);

  const handleSelectExample = (item: ExampleRequestItem) => {
    if (item.hasSampleAnalysis && language==='en') {
      dispatch({type:'REQUEST_LOAD_EXAMPLE', openWorkspace:true,
        analysis:adapters.analysis.available ? adapters.analysis.analyzeRequest(SAMPLE_SOURCE) : undefined});
    } else {
      dispatch({
        type: 'REQUEST_LOAD_TEMPLATE',
        text: exampleText(item, language),
        openWorkspace: true,
      });
    }
  };

  const handleReviewSubmit = () => {
    if (state.project.activeRequest?.originalText === state.draftText && state.project.clauses.length) return;
    const isUnchangedSample =
      state.analysisMode === 'sample_fixture' &&
      state.project.activeRequest?.sourceId === SAMPLE_SOURCE.sourceId &&
      state.draftText === SAMPLE_REQUEST_TEXT;

    dispatch({ type: 'REVIEW_INPUT' });

    // A rejected REVIEW_INPUT leaves the previous source and its decisions intact.
    if (adapters.analysis.available && !validateRequestText(state.draftText)) {
      const source = isUnchangedSample
        ? SAMPLE_SOURCE
        : {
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
        dispatch({
          type: 'SYNC_QUESTION_DECISIONS',
          resetMode: true,
          decisions: toQuestionDecisions({
            openDecisions: result.openDecisions,
            findings: result.findings,
          }),
        });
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
        openDecisions: diff.openDecisions,
        updatedFindings: diff.updatedFindings,
        invalidatedFindingIds: diff.invalidatedFindingIds,
      });
      return;
    }
    dispatch({ type: 'SUBMIT_REPLY' });
  };

  const shell=(
    <div
      className="app-shell"
      data-entrance={entrancePhase}
      data-entrance-run={entranceRunId}
    >
      {!tour && <>
      <a href="#main-heading" className="skip-link visually-hidden">
        {t.skipToMain}
      </a>

      <SiteHeader
        activeView={state.activeView}
        onNavigateView={(view) => dispatch({ type: 'NAVIGATE_VIEW', view })}
        onJumpToSection={handleJumpToSection}
      />
      </>}

      {(tour ? tour.step.page==='home' : state.activeView === 'landing') && (
        <div inert={!!tour} style={{display:'contents'}}>
        <LandingView
          onOpenPrivacy={() => {
            setOpenPrivacy(true);
            dispatch({ type: 'NAVIGATE_VIEW', view: 'workspace' });
          }}
          isEntranceActive={entrancePhase === 'play'}
          onCreateBrief={() =>
            dispatch({ type: 'NAVIGATE_VIEW', view: 'workspace' })
          }
          onSelectExample={handleSelectExample}
        />
        </div>
      )}
      {(tour ? tour.step.page!=='home' : state.activeView === 'workspace' || state.project.activeRequest) && (
        <WorkspaceView
          key={openId}
          intake={intake} changeIntake={changeIntake}
          removeItem={id=>dispatch({type:'DELETE_ITEM',id})}
          tour={tour}
          openPrivacy={openPrivacy}
          backup={backup}
          state={state}
          adapters={adapters}
          onDraftTextChange={(text) =>
            dispatch({ type: 'SET_DRAFT_TEXT', text })
          }
          onReviewSubmit={handleReviewSubmit}
          onApplyBrief={(base,rows,replace) => dispatch({type:'APPLY_BRIEF_REVIEW',base,rows,replace})}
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
          onResolveChange={(changeId, resolution, choice) =>
            dispatch({
              type: 'SET_REPLY_CHANGE_RESOLUTION',
              changeId,
              resolution,
              choice,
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
          onImportProject={openProject}
          onToggleQuestionSelected={(questionId) =>
            dispatch({ type: 'TOGGLE_QUESTION_SELECTED', questionId })
          }
          onQuestionPanelEvent={(event) =>
            dispatch({ type: 'QUESTION_PANEL_EVENT', event })
          }
        />
      )}

      {!tour && <>
      <footer className="site-footer sf-editorial">
        <div className="container sf-editorial__inner">
          <div className="site-footer__brand sf-editorial__brand">
            <div className="brand-button" style={{ cursor: 'default' }}>
              <BrandMark variant="footer" />
            </div>
            <p className="footer-note">{t.landing.footerNote}</p>
          </div>

          <nav className="sf-editorial__links" aria-label={t.nav.footerAria}>
            <button
              type="button"
              onClick={() =>
                dispatch({ type: 'NAVIGATE_VIEW', view: 'workspace' })
              }
            >
              {t.hero.primaryCta}
            </button>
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
            <button
              type="button"
              onClick={() => handleJumpToSection('privacy')}
            >
              {tx.stepPrivacy}
            </button>
            <button type="button" onClick={() => handleJumpToSection('faq')}>
              {{en:'FAQ',hi:'सामान्य सवाल',mr:'नेहमीचे प्रश्न'}[language]}
            </button>
          </nav>

          <div className="sf-editorial__langs" role="group" aria-label={t.nav.language}>
            {(
              [
                { code: 'en', label: 'English' },
                { code: 'hi', label: 'हिंदी' },
                { code: 'mr', label: 'मराठी' },
              ] as const
            ).map(({ code, label }, i) => (
              <span key={code} className="sf-lang-item">
                {i > 0 && (
                  <span className="sf-lang-dot" aria-hidden="true">·</span>
                )}
                <button
                  type="button"
                  className={`sf-lang-btn${language === code ? ' is-active' : ''}`}
                  aria-pressed={language === code}
                  onClick={() => setLanguage(code)}
                >
                  {label}
                </button>
              </span>
            ))}
          </div>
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
      </>}
    </div>
  );
  return tour?shell:<Studio record={record} dispatch={dispatch} intake={intake}
    change={(value,id)=>{setSource({...value,id});reopen(n=>n+1)}}>{shell}</Studio>;
}

export function App({ adapters = DEFAULT_TEAM_ADAPTERS }: AppProps = {}) {
  return (
    <LanguageProvider>
      <PreferencesProvider>
      <TourHost analysis={adapters.analysis}
        renderScene={tour=><PreferencesProvider demo><AppShell adapters={adapters} tour={tour}/></PreferencesProvider>}>
        <AppShell adapters={adapters} />
      </TourHost>
      </PreferencesProvider>
    </LanguageProvider>
  );
}

export default App;
