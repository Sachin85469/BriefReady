import { EvidenceQuote } from './EvidenceQuote';
import { WorkflowGuide } from './WorkflowGuide';
import { QuoteReview } from './QuoteReview';
import {DecisionDesk} from './DecisionDesk';
import {ExactLink} from './ExactLink';
import {IntakeTools} from './IntakeTools';
import {StudioButton, StudioPreview, type Intake} from './ProjectTools';
import {canRemove} from '../state/history';
import type { TourScene } from './ProductTour';
import { scrollBehavior } from '../hooks/useMotion';
import type { TabBackup } from '../hooks/useTabBackup';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Ban,
  Check,
  ChevronDown,
  ChevronRight,
  ClipboardPaste,
  Clock,
  Info,
  Link2,
  Lock,
  Pencil,
  Plus,
  RotateCcw,
  X,
} from 'lucide-react';
import {
  MAX_REQUEST_LENGTH,
  isAcceptanceEligible,
  type AcceptState,
  type Clause,
  type Evidence,
  type EvidenceStatus,
  type Finding,
  type FindingKind,
  type Project,
  type ReleaseScope,
  type ReplyChangeItem,
} from '../../contracts';
import type { ExampleRequestItem } from '../data/exampleLibrary';
import { buildSuppliedPreviewBundle } from '../data/devFixtures';
import type { TeamAdapters } from '../integration/adapters';
import { useLanguage } from '../i18n';
import { WORKSPACE_EXTRA } from '../i18n/workspaceExtra';
import type {
  AddFindingPayload,
  AppState,
  EditFindingPayload,
} from '../state/reducer';
import {
  canAcceptDeliverableInUi,
  getAcceptedDeliverables,
  getDisputedIds,
  hasUnreviewedTextEdits,
  isDeliverableChecklistEligible,
} from '../state/selectors';
import { ExampleLibrary } from './ExampleLibrary';
import { OutputPreviewPanel } from './OutputPreviewPanel';
import { PrivacyPanel } from './PrivacyPanel';
import type { PassageReview } from './OptionalReview';
import { QuestionPanelSlot } from './QuestionPanelSlot';
import type { QuestionPanelEvent } from '../../questions/QuestionPanel';
import { getReviewedSelection } from '../../questions/adapter';
import { ReplyPanel } from './ReplyPanel';
import { StatusBadge } from './StatusBadge';
import { FullRequestReview, type ApplyBrief } from './FullRequestReview';
import { REVIEW } from '../i18n/review';

export type WorkspaceStep =
  | 'request'
  | 'review'
  | 'brief'
  | 'outputs'
  | 'reply'
  | 'privacy';

interface WorkspaceViewProps {
  intake?:Intake;
  changeIntake?:(i:Intake)=>void;
  removeItem?:(id:string)=>void;
  readonly tour?: TourScene;
  readonly openPrivacy?: boolean;
  readonly backup?: TabBackup;
  readonly state: AppState;
  readonly adapters: TeamAdapters;
  readonly onDraftTextChange: (text: string) => void;
  readonly onReviewSubmit: () => void;
  readonly onApplyBrief?: ApplyBrief;
  readonly onSelectExample: (item: ExampleRequestItem) => void;
  readonly onRequestReset: () => void;
  readonly onSelectFinding: (findingId: string) => void;
  readonly onSetFindingAcceptance: (
    findingId: string,
    acceptState: AcceptState
  ) => void;
  readonly onAddFinding: (payload: AddFindingPayload) => void;
  readonly onEditFinding: (payload: EditFindingPayload) => void;
  readonly onRelinkEvidence: (findingId: string, evidence: Evidence | null) => void;
  readonly onRecordBriefCopySuccess: (params: {
    readonly requestToken: string;
    readonly draftRevision: number;
    readonly projectId: string;
    readonly exactText: string;
    readonly copyMethod: 'clipboard' | 'manual_confirmed';
  }) => void;
  readonly onSetCopyStatus: (status: 'idle' | 'denied' | 'stale') => void;
  readonly onRequestMarkSent: (exactText: string, draftRevision: number) => void;
  readonly onPrivateNotesChange: (text: string) => void;
  readonly onReplyTextChange: (text: string) => void;
  readonly onSubmitReply: () => void;
  readonly onAddManualChange: (item: ReplyChangeItem) => void;
  readonly onResolveChange: (
    changeId: string,
    resolution: 'open' | 'resolved' | 'deferred', choice?: 'original' | 'reply'
  ) => void;
  readonly onMaskedTextChange: (text: string) => void;
  readonly onConsentChange: (granted: boolean) => void;
  readonly onDismissSuggestion: (suggestionId: string) => void;
  readonly onImportProject: (project: Project) => void;
  readonly onToggleQuestionSelected: (questionId: string) => void;
  readonly onQuestionPanelEvent: (event: QuestionPanelEvent) => void;
}

function getLinkedFindingsForClause(
  clause: Clause,
  findings: readonly Finding[]
): Finding[] {
  return findings.filter((finding) =>
    finding.evidence.some(
      (ev) =>
        ev.sourceId === clause.sourceId &&
        ev.sourceRevision === clause.sourceRevision &&
        ev.clauseId === clause.clauseId
    )
  );
}

/** Render exact substring highlight strictly using zero-based UTF-16 offsets. */
function renderHighlightedText(
  text: string,
  activeEvidence: Evidence | null,
  sourceId: string,
  sourceRevision: number,
  isExclusion: boolean
) {
  if (
    !activeEvidence ||
    activeEvidence.sourceId !== sourceId ||
    activeEvidence.sourceRevision !== sourceRevision ||
    activeEvidence.start < 0 ||
    activeEvidence.end > text.length ||
    activeEvidence.start >= activeEvidence.end
  ) {
    return text;
  }
  const before = text.slice(0, activeEvidence.start);
  const match = text.slice(activeEvidence.start, activeEvidence.end);
  const after = text.slice(activeEvidence.end);
  return (
    <>
      {before}
      <mark
        className={`exact-highlight${isExclusion ? ' exact-highlight--exclusion' : ''}`}
      >
        {match}
      </mark>
      {after}
    </>
  );
}

export function WorkspaceView({
  intake={mode:'client',projectType:''},changeIntake,removeItem,
  tour,
  openPrivacy,
  backup,
  state,
  adapters,
  onDraftTextChange,
  onReviewSubmit,
  onApplyBrief,
  onSelectExample,
  onRequestReset,
  onSelectFinding,
  onSetFindingAcceptance,
  onAddFinding,
  onEditFinding,
  onRelinkEvidence,
  onRecordBriefCopySuccess,
  onSetCopyStatus,
  onRequestMarkSent,
  onPrivateNotesChange,
  onReplyTextChange,
  onSubmitReply,
  onAddManualChange,
  onResolveChange,
  onMaskedTextChange,
  onConsentChange,
  onDismissSuggestion,
  onImportProject,
  onToggleQuestionSelected,
  onQuestionPanelEvent,
}: WorkspaceViewProps) {
  const { language, t } = useLanguage();
  const tx = WORKSPACE_EXTRA[language];

  const [currentStep, setStep] = useState<WorkspaceStep>(() =>
    state.project.activeRequest ? 'review' : 'request'
  );
  const step = tour ? tour.step.page : state.activeView === 'workspace' ? currentStep : null;
  useEffect(() => {
    if (openPrivacy) setStep('privacy');
  }, [openPrivacy]);
  const [pasteNote, setPasteNote] = useState<string | null>(null);
  const [showAddForm, setShowAddForm] = useState(false);
  const [manualClause, setManualClause] = useState<Clause | null>(null);
  const addSubjectRef = useRef<HTMLInputElement>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [relinkingId, setRelinkingId] = useState<string | null>(null);
  const [collapsed,collapse]=useState(false);
  const tr=(en:string,hi:string,mr:string)=>({en,hi,mr})[language];

  // Add item form state
  const [newSubject, setNewSubject] = useState('');
  const [newValue, setNewValue] = useState('');
  const [newKind, setNewKind] = useState<FindingKind>('deliverable');
  const [newStatus, setNewStatus] = useState<EvidenceStatus>('Unclear');
  const [newRelease, setNewRelease] = useState<ReleaseScope>('launch');

  // Edit item form state
  const [editSubject, setEditSubject] = useState('');
  const [editValue, setEditValue] = useState('');
  const [editStatus, setEditStatus] = useState<EvidenceStatus>('Confirmed');
  const [editRelease, setEditRelease] = useState<ReleaseScope>('launch');
  const [editMaterial, setEditMaterial] = useState(true);

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const pasteVersion = useRef(0);
  useEffect(() => {
    // A clipboard permission prompt can outlive the draft or step that opened it.
    return () => { pasteVersion.current++; };
  }, [state.draftText, state.project.activeRequest, state.projectCounter, step]);
  const sourcePanelRef = useRef<HTMLDivElement | null>(null);
  const findingsPanelRef = useRef<HTMLDivElement | null>(null);
  const findingRefs = useRef<Record<string, HTMLLIElement | null>>({});
  const pendingFocusFindingIdRef = useRef<string | null>(null);
  const prevAnalysisMode = useRef(state.analysisMode);
  const previousStep = useRef(step);
  const passageReview = useRef<PassageReview | null>(null);
  useEffect(() => {
    setEditingId(null);
    setRelinkingId(null);
    setShowAddForm(false);
    setManualClause(null);
    setNewSubject('');
    setNewValue('');
    setPasteNote(null);
  }, [state.project.projectId, state.project.activeRequest]);
  // Tab switches keep verified suggestions. Editing either source, accepting work
  // or importing a project (even the same revision) invalidates them.
  useEffect(() => {
    passageReview.current = null;
  }, [state.project.projectId, state.project.draftRevision, state.project.activeRequest,
    state.project.reply, state.draftText, state.replyText, state.nextRequestCounter]);

  // A transition from the bottom of a long review should land at the next heading.
  // Leave focus on the navigation when it was used, or on a requested finding.
  useEffect(() => {
    if (tour || previousStep.current === step) return;
    previousStep.current = step;
    if (!step) return;
    if (pendingFocusFindingIdRef.current || document.activeElement?.closest('.stepper')) return;
    const heading = document.getElementById('main-heading');
    heading?.focus({preventScroll:true});
    if (heading && heading.getBoundingClientRect().top < 72) {
      document.querySelector('.stepper-bar')?.scrollIntoView?.({block:'start', behavior:'instant'});
    }
  }, [step]);

  useEffect(() => {
    const pendingId = pendingFocusFindingIdRef.current;
    if (!pendingId || step !== 'review') return;
    const target = findingRefs.current[pendingId];
    if (target) {
      pendingFocusFindingIdRef.current = null;
      target.scrollIntoView({ behavior: 'instant', block: 'nearest' });
      target.focus();
    }
  }, [step, state.selectedFindingId, state.project.findings]);

  useEffect(() => {
    if (!manualClause) return;
    if (!state.project.clauses.includes(manualClause)) {
      // Never move a prefilled quotation into another request or revision.
      setShowAddForm(false);
      setManualClause(null);
      setNewSubject('');
      setNewValue('');
    }
  }, [manualClause, showAddForm, state.project.clauses]);

  useEffect(() => {
    if (showAddForm && step === 'review' && !pendingFocusFindingIdRef.current) {
      addSubjectRef.current?.focus();
    }
  }, [showAddForm, step]);

  useEffect(() => {
    if (
      state.analysisMode === 'sample_fixture' &&
      prevAnalysisMode.current !== 'sample_fixture'
    ) {
      setStep('review');
    } else if (
      state.analysisMode === 'empty' &&
      prevAnalysisMode.current !== 'empty'
    ) {
      setStep('request');
    }
    prevAnalysisMode.current = state.analysisMode;
  }, [state.analysisMode]);

  const acceptedDeliverables = getAcceptedDeliverables(state);
  const disputed = getDisputedIds(state.project);
  const conflicts = state.project.findings.filter(f => disputed.has(f.findingId));
  const isDirtySinceReview = hasUnreviewedTextEdits(state);
  const requestClauses = state.project.activeRequest
    ? state.project.clauses.filter(
        (c) => c.sourceId === state.project.activeRequest!.sourceId
      )
    : [];
  const replyClauses = state.project.reply
    ? state.project.clauses.filter(
        (c) => c.sourceId === state.project.reply!.sourceId
      )
    : [];
  const excludedItems = state.project.findings.filter(
    (f) => f.kind === 'exclusion' && !disputed.has(f.findingId)
  );
  const missingItems = state.project.findings.filter(
    (f) => f.evidenceStatus === 'Missing'
  );

  const selectedFinding = state.project.findings.find(
    (f) => f.findingId === state.selectedFindingId
  );
  const activeEvidence = selectedFinding?.evidence[0] ?? null;

  const charCount = state.draftText.length;
  const isNearLimit =
    charCount >= MAX_REQUEST_LENGTH * 0.9 && charCount <= MAX_REQUEST_LENGTH;
  const isOverLimit = charCount > MAX_REQUEST_LENGTH;

  const validationMessage = state.validationError
    ? state.validationError.code === 'BLANK_INPUT'
      ? t.validation.blank
      : `${t.validation.tooLongPrefix} ${charCount.toLocaleString()} ${t.validation.tooLongMiddle} ${MAX_REQUEST_LENGTH.toLocaleString()} ${t.validation.tooLongSuffix}`
    : null;

  const describedByIds = [
    'client-request-hint',
    validationMessage ? 'client-request-error' : null,
  ]
    .filter(Boolean)
    .join(' ');

  const getSubjectLabel = (subject: string) =>
    Object.hasOwn(t.workspace.subjects, subject) ? (t.workspace.subjects[subject] ?? subject) : subject;
  const getFieldLabel = (field: string) =>
    t.workspace.fieldNames[field] ?? field;

  const getStatusText = (status: string) => {
    switch (status) {
      case 'Confirmed':
        return t.status.confirmed;
      case 'Unclear':
        return t.status.unclear;
      case 'Missing':
        return t.status.missing;
      case 'Accepted':
        return t.status.accepted;
      case 'Declined':
        return t.status.declined;
      case 'Deferred':
        return tx.deferredStatus;
      default:
        return t.status.pending;
    }
  };

  const reviewedQuestions =
    state.questionState !== null
      ? getReviewedSelection(state.questionState, state.project.draftRevision)
      : null;
  const questionsBlockReason: 'stale' | 'needs_review' | null =
    state.questionState !== null && reviewedQuestions === null
      ? state.questionState.draftRevision !== state.project.draftRevision
        ? 'stale'
        : 'needs_review'
      : null;
  const selectedQuestionsForOutput =
    state.questionState !== null
      ? (reviewedQuestions ?? [])
      : state.project.questions;

  // Prefer the connected formatter without falling back to example preview text.
  // Use supplied preview strings only when the outputs adapter is explicitly unavailable.
  const outputBundle =
    step !== 'outputs'
      ? null
      : adapters.outputs.available
        ? adapters.outputs.formatAll({
            project: state.project,
            selectedQuestions: selectedQuestionsForOutput,
          })
        : buildSuppliedPreviewBundle(
            state.project,
            selectedQuestionsForOutput
          );

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setPasteNote(null);
    const isBlank = state.draftText.trim().length === 0;
    const isTooLong = state.draftText.length > MAX_REQUEST_LENGTH;
    if (isDirtySinceReview && !isBlank && !isTooLong && !window.confirm(tx.replaceWarning)) return;
    onReviewSubmit();
    if (isBlank || isTooLong) {
      textareaRef.current?.focus();
      return;
    }
    setStep('review');
  };

  const handlePasteClick = async () => {
    const version = ++pasteVersion.current;
    const editor = textareaRef.current;
    setPasteNote(null);
    if (!navigator.clipboard?.readText) {
      setPasteNote(t.workspace.clipboardUnsupported);
      textareaRef.current?.focus();
      return;
    }
    try {
      const text = await navigator.clipboard.readText();
      if (version !== pasteVersion.current || !editor || editor !== textareaRef.current ||
          editor.value !== state.draftText) return;
      if (text.length === 0) {
        setPasteNote(t.workspace.clipboardEmpty);
        return;
      }
      onDraftTextChange(text);
      textareaRef.current?.focus();
    } catch {
      if (version !== pasteVersion.current || editor !== textareaRef.current) return;
      setPasteNote(t.workspace.clipboardBlocked);
      textareaRef.current?.focus();
    }
  };

  // A template is a draft. Visiting Review is also an explicit local review action.
  const navigate = (key: WorkspaceStep) => {
    if (key === 'review' && !state.project.activeRequest && state.draftText.trim() && !isOverLimit) onReviewSubmit();
    setStep(key);
  };

  const handleJumpToFinding = (findingId: string) => {
    onSelectFinding(findingId);
    if (step !== 'review') {
      pendingFocusFindingIdRef.current = findingId;
      setStep('review');
      return;
    }
    const target = findingRefs.current[findingId];
    if (target) {
      target.scrollIntoView?.({
        behavior: scrollBehavior(),
        block: 'nearest',
      });
      target.focus({preventScroll:true});
    } else {
      pendingFocusFindingIdRef.current = findingId;
    }
  };

  const handleJumpToSource = (findingId: string) => {
    onSelectFinding(findingId);
    if(collapsed){
      collapse(false);
      requestAnimationFrame(()=>sourcePanelRef.current?.focus());
      return;
    }
    sourcePanelRef.current?.scrollIntoView({
      behavior: scrollBehavior(),
      block: 'nearest',
    });
  };

  const startEdit = (finding: Finding) => {
    setEditingId(finding.findingId);
    setRelinkingId(null);
    setEditSubject(finding.subject);
    setEditValue(finding.value);
    setEditStatus(finding.evidenceStatus);
    setEditRelease(finding.release);
    setEditMaterial(true);
  };

  const handleSaveEdit = (finding: Finding) => {
    onEditFinding({
      findingId: finding.findingId,
      subject: editSubject,
      value: editValue,
      unit: finding.unit,
      owner: finding.owner,
      release: editRelease,
      condition: finding.condition,
      evidenceStatus: editStatus,
      isMaterialChange: editMaterial,
    });
    setEditingId(null);
  };

  const openAddForm = (clause: Clause | null) => {
    setManualClause(clause);
    setNewSubject('');
    setNewValue(clause?.text ?? '');
    setNewKind(clause ? 'fact' : 'deliverable');
    setNewStatus('Unclear');
    setNewRelease(clause ? 'unknown' : 'launch');
    setShowAddForm(true);
  };

  const handleAddSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!newSubject.trim() || !newValue.trim()) return;
    const source = state.project.activeRequest;
    const evidence = manualClause && source &&
      state.project.clauses.includes(manualClause) &&
      manualClause.sourceId === source.sourceId &&
      manualClause.sourceRevision === source.sourceRevision &&
      newValue === manualClause.text &&
      source.originalText.slice(manualClause.start, manualClause.end) === newValue
      ? {
          sourceId: source.sourceId,
          sourceRevision: source.sourceRevision,
          clauseId: manualClause.clauseId,
          start: manualClause.start,
          end: manualClause.end,
          quote: newValue,
        }
      : null;
    onAddFinding({
      subject: newSubject,
      field: newKind === 'budget' ? 'budget' : newKind === 'date' ? 'date' : 'scope',
      kind: newKind,
      value: newValue,
      owner: newKind === 'deliverable' ? 'freelancer' : 'unknown',
      release: newRelease,
      evidenceStatus: newStatus,
      evidence,
    });
    setManualClause(null);
    setNewSubject('');
    setNewValue('');
    setShowAddForm(false);
  };

  const steps: readonly { readonly key: WorkspaceStep; readonly num: number; readonly label: string }[] = [
    { key: 'request', num: 1, label: t.workspace.stepRequest },
    { key: 'review', num: 2, label: t.workspace.stepReview },
    { key: 'brief', num: 3, label: t.workspace.stepBrief },
    { key: 'outputs', num: 4, label: tx.stepOutputs },
    { key: 'reply', num: 5, label: tx.stepReply },
    { key: 'privacy', num: 6, label: tx.stepPrivacy },
  ];
  const position = steps.findIndex(s => s.key === step);
  const directions = {en:['Back','Next'],hi:['पीछे','आगे'],mr:['मागे','पुढे']}[language];

  return (
    <main className="workspace-main" hidden={!step} style={!step ? {display:'none'} : undefined}>
      <div className="container workspace-stack">
        {/* Progress stepper */}
        <div className="stepper-bar">
          <ol className="stepper" aria-label={t.workspace.stepsAria}>
            {steps.map((s, idx) => (
              <li
                key={s.key}
                style={{ display: 'inline-flex', alignItems: 'center', gap: '0.2rem' }}
              >
                <button
                  type="button"
                  className="stepper__btn"
                  aria-current={step === s.key ? 'step' : undefined}
                  onClick={() => tour ? tour.jump(s.key) : navigate(s.key)}
                >
                  <span className="stepper__num">{s.num}</span>
                  <span>{s.label}</span>
                </button>
                {idx < steps.length - 1 && (
                  <ChevronRight className="stepper__sep" size={14} aria-hidden="true" />
                )}
              </li>
            ))}
          </ol>
          {!tour && step && <div className="step-pager">
            {[-1,1].map((delta, i) => {
              const target = steps[position + delta];
              return <button key={delta} type="button" disabled={!target}
                aria-label={target ? directions[i] + ' · ' + target.label : directions[i]}
                title={target?.label} onClick={() => target && navigate(target.key)}>
                {i === 0 && <ChevronRight size={16} aria-hidden="true"/>}
                <span>{directions[i]}</span>
                {i === 1 && <ChevronRight size={16} aria-hidden="true"/>}
              </button>;
            })}
          </div>}
        </div>
        {!tour && <WorkflowGuide step={currentStep} steps={steps} onStep={navigate}
          reviewed={!!state.project.activeRequest} changed={isDirtySinceReview} sent={!!state.project.sentCopy}>
          <div className="workspace-actions-top">
            <StudioButton bar/>
            {state.analysisMode === 'sample_fixture' && (
              <span className="example-pill">{t.workspace.exampleTag}</span>
            )}
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={onRequestReset}
            >
              <RotateCcw size={15} aria-hidden="true" />
              <span>{t.workspace.clearDraft}</span>
            </button>
          </div>
        </WorkflowGuide>}
        <div inert={!!tour} style={{display:'contents'}}>
        {!state.project.activeRequest && step && step !== 'request' && step !== 'privacy' &&
          <div className="ws-surface draft-boundary br-start-here">
            <p>{{en:'Start with a client message to fill this page. You can also try an example on the Request tab.',
              hi:'यह पेज भरने के लिए क्लाइंट का संदेश जाँचें। अनुरोध टैब पर उदाहरण भी आज़मा सकते हैं।',
              mr:'हे पान भरण्यासाठी ग्राहकाचा संदेश तपासा. विनंती टॅबवर उदाहरणही वापरून पाहू शकता.'}[language]}</p>
            <button className="btn btn-primary" type="button" onClick={()=>{
              if (state.draftText.trim() && !isOverLimit) navigate('review');
              else setStep('request');
            }}>{state.draftText.trim() && !isOverLimit ? t.workspace.reviewBtn : t.workspace.stepRequest}
              <ArrowRight size={16} aria-hidden/>
            </button>
          </div>}
        {isDirtySinceReview && step !== 'privacy' && <div className="ws-surface draft-boundary">
          <p>{tx.replaceWarning}</p>
          <div className="ws-action-row">
            <button type="button" className="btn btn-secondary btn-sm"
              onClick={() => onDraftTextChange(state.project.activeRequest!.originalText)}>{tx.undoRequest}</button>
            {step !== 'request' && <button type="button" className="btn btn-primary btn-sm"
              onClick={() => setStep('request')}>{t.workspace.stepRequest}</button>}
          </div>
        </div>}
          {backup?.saved && !backup.active && step !== 'privacy' &&
            <button className="btn btn-secondary btn-sm" type="button" onClick={() => setStep('privacy')}>
              {tx.tabBackupAvailable}
            </button>}
          {backup?.error && <p role="alert">{backup.error}</p>}
          {backup && adapters.recovery.available && step === 'privacy' && <section className="ws-surface workspace-stack" aria-label={tx.tabRecoveryHeading}>
            <div><strong>{tx.tabRecoveryHeading}</strong>
              <p className="decision-note">{tx.tabRecoveryBody}</p>
            </div>
            <div className="decision-actions">
              {backup.active ? <span role="status">{tx.tabRecoveryOn}</span> :
                <button type="button" className="btn btn-secondary btn-sm"
                  disabled={!state.project.activeRequest} onClick={backup.enable}>{tx.tabRecoveryEnable}</button>}
              {backup.saved && !backup.active && <button type="button" className="btn btn-primary btn-sm" onClick={backup.reopen}>{tx.tabRecoveryRestore}</button>}
              {backup.saved && <button type="button" className="btn btn-ghost btn-sm" onClick={backup.remove}>{tx.tabRecoveryDelete}</button>}
            </div>
          </section>}

        {/* Step 1: Request editor + categorised example library */}
        {step === 'request' && (
          <div className="ws-request-layout ws-step-enter">
            <section className="ws-surface" aria-labelledby="main-heading">
              <div className="ws-heading">
                <h1 id="main-heading" className="ws-title" tabIndex={-1}>
                  {t.workspace.requestHeading}
                </h1>
                <p className="ws-subtitle">{t.workspace.requestSubtitle}</p>
              </div>

              <IntakeTools mode={intake.mode} projectType={intake.projectType}
                demoExpanded={tour?.step.target==='.intake-tools'}
                text={state.draftText} onChange={onDraftTextChange} tour={!!tour}
                onModeChange={mode=>changeIntake?.({...intake,mode})}
                onProjectTypeChange={projectType=>changeIntake?.({...intake,projectType})} />
              <form onSubmit={handleSubmit} noValidate>
                <div className="editor-toolbar">
                  <label
                    htmlFor="client-request-input"
                    className="editor-toolbar__label"
                  >
                    {t.workspace.editorLabel}
                  </label>
                  <div className="editor-toolbar__btns">
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={handlePasteClick}
                    >
                      <ClipboardPaste size={15} aria-hidden="true" />
                      <span>{t.workspace.pasteBtn}</span>
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={onRequestReset}
                    >
                      <RotateCcw size={15} aria-hidden="true" />
                      <span>{t.workspace.clearBtn}</span>
                    </button>
                  </div>
                </div>

                <p id="client-request-hint" className="visually-hidden">
                  {t.workspace.editorHint}
                </p>

                <textarea
                  ref={textareaRef}
                  id="client-request-input"
                  aria-keyshortcuts="Control+Enter Meta+Enter"
                  onKeyDown={e=>{
                    if (e.key==='Enter' && (e.ctrlKey || e.metaKey) && !e.nativeEvent.isComposing && !e.repeat) {
                      e.preventDefault();
                      e.currentTarget.form?.requestSubmit();
                    }
                  }}
                  className="editor-input"
                  rows={8}
                  value={state.draftText}
                  onChange={(event) => {
                    setPasteNote(null);
                    onDraftTextChange(event.target.value);
                  }}
                  aria-invalid={validationMessage ? 'true' : 'false'}
                  aria-describedby={describedByIds}
                  placeholder={t.workspace.editorPlaceholder}
                />

                {validationMessage && (
                  <div
                    id="client-request-error"
                    className="inline-feedback"
                    role="alert"
                  >
                    <AlertCircle size={17} aria-hidden="true" />
                    <span>{validationMessage}</span>
                  </div>
                )}

                {pasteNote && !validationMessage && (
                  <p
                    className="decision-note"
                    role="status"
                    style={{ marginBlockStart: '0.6rem' }}
                  >
                    {pasteNote}
                  </p>
                )}

                <div className="editor-meta">
                  <span className="privacy-line">
                    <Lock size={14} aria-hidden="true" />
                    <span>{t.workspace.privacyLine}</span>
                  </span>
                  <span
                    className={`char-meter${isOverLimit ? ' char-meter--error' : isNearLimit ? ' char-meter--warn' : ''}`}
                  >
                    {charCount.toLocaleString()} /{' '}
                    {MAX_REQUEST_LENGTH.toLocaleString()} {t.workspace.charsLabel}
                  </span>
                </div>

                <div className="ws-action-row">
                  <span className="ws-panel-meta">{t.workspace.editorHint} <kbd>Ctrl / ⌘ + ↵</kbd></span>
                  <button type="submit" className="btn btn-primary">
                    <span>{t.workspace.reviewBtn}</span>
                    <ArrowRight size={16} aria-hidden="true" />
                  </button>
                </div>
              </form>

              <details
                className="ws-examples-mobile-details"
                style={{ marginBlockStart: '1.25rem' }}
              >
                <summary>
                  <span>{t.workspace.examplesExpandLabel}</span>
                  <ChevronDown size={17} aria-hidden="true" />
                </summary>
                <ExampleLibrary onSelect={onSelectExample} compact />
              </details>
            </section>

            <aside
              className="ws-surface ws-examples-panel__desktop"
              aria-labelledby="ws-examples-heading"
            >
              <div className="ws-examples-panel__head">
                <h2 id="ws-examples-heading">{t.workspace.examplesPanelTitle}</h2>
                <p>{t.workspace.examplesPanelSubtitle}</p>
              </div>
              <ExampleLibrary onSelect={onSelectExample} />
            </aside>
          </div>
        )}

        {/* Step 2: Interactive Review Editor (UI2) */}
        {/* Only the AI draft stays mounted across steps. A new source, draft
            revision, import or reset must invalidate even an in-flight review. */}
          <section className="workspace-stack ws-step-enter" aria-labelledby={step === 'review' ? 'main-heading' : undefined}
            hidden={step !== 'review'} style={step !== 'review' ? {display:'none'} : undefined}>
            {step === 'review' && <>
            <div className="ws-heading ws-heading--row">
              <div>
                <h1 id="main-heading" className="ws-title" tabIndex={-1}>
                  {t.workspace.reviewHeading}
                </h1>
              </div>
              <span className="mono-tag">{tx.draft} · {state.project.draftRevision}</span>
            </div>

            {state.project.findings.length > 0 && (
              <div className="review-index" role="group" aria-label={t.workspace.reviewHeading}>
                {(['confirmed', 'unclear', 'missing', 'excluded'] as const).map(status => {
                  const items = state.project.findings.filter(f =>
                    (disputed.has(f.findingId) ? 'unclear' :
                      f.kind === 'exclusion' ? 'excluded' : f.evidenceStatus.toLowerCase()) === status);
                  const first = items[0];
                  if (!first) return null;
                  return (
                    <button key={status} type="button" onClick={() => handleJumpToFinding(first.findingId)}
                      aria-controls={`point-title-${first.findingId}`}>
                      <StatusBadge variant={status} label={t.status[status]} />
                      <strong>{items.length}</strong>
                      <ArrowRight size={14} aria-hidden="true" />
                    </button>
                  );
                })}
                <button className="review-skip" type="button" aria-controls="review-questions"
                  onClick={() => {
                    const target = document.getElementById('review-questions');
                    target?.focus({preventScroll:true});
                    target?.scrollIntoView?.({behavior:scrollBehavior(), block:'start'});
                  }}>{tx.questionSlotTitle} <ArrowRight size={14} aria-hidden="true" /></button>
                <button className="review-skip" type="button" onClick={()=>setStep('brief')}>
                  {{en:'Check before quoting',hi:'कीमत से पहले जाँचें',mr:'दर देण्यापूर्वी तपासा'}[language]}
                  <ArrowRight size={14} aria-hidden/>
                </button>
              </div>
            )}

            </>}
            {state.project.activeRequest && !isDirtySinceReview && <DecisionDesk state={state}
              jump={handleJumpToFinding} onQuestion={onQuestionPanelEvent}
              onReply={onReplyTextChange} openReply={()=>setStep('reply')} demoView={tour?.step.desk}/>}
            {tour && tour.step.target === '.brief-analysis' &&
              (!onApplyBrief || !adapters.reviewApi.available || !adapters.reviewApi.submitBrief) && (
              <section className="ws-surface workspace-stack brief-analysis">
                {{en:'AI review is unavailable here. You can still check each quote and add or edit items yourself.',
                  hi:'यहाँ एआई समीक्षा उपलब्ध नहीं है। मूल शब्द जाँचें और खुद बातें जोड़ें या बदलें।',
                  mr:'इथे एआय तपासणी उपलब्ध नाही. मूळ मजकूर तपासा आणि स्वतः मुद्दे जोडा किंवा बदला.'}[language]}
              </section>
            )}
            {onApplyBrief && state.project.activeRequest && !state.project.reply && !state.replyText && !isDirtySinceReview && (
              <FullRequestReview
                key={JSON.stringify([state.project.projectId,state.project.draftRevision,state.nextRequestCounter,
                  state.project.activeRequest?.sourceRevision])}
                visible={step === 'review'}
                api={adapters.reviewApi} state={state} apply={onApplyBrief}
              />
            )}
            {step === 'review' && <>
            <div className="mobile-review-jumps">
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() =>
                  findingsPanelRef.current?.scrollIntoView({
                    behavior: scrollBehavior(),
                    block: 'start',
                  })
                }
              >
                {t.workspace.keyPointsTitle} ({state.project.findings.length})
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                  onClick={() =>{
                    collapse(false);
                    requestAnimationFrame(()=>sourcePanelRef.current?.scrollIntoView({
                    behavior: scrollBehavior(),
                    block: 'start',
                    }));
                  }}
              >
                {t.workspace.clientMessageTitle}
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => {
                  document.getElementById('review-questions')?.focus({preventScroll:true});
                  document.getElementById('review-questions')?.scrollIntoView({
                    behavior: scrollBehavior(),
                    block: 'start',
                  });
                }}
              >
                {tx.questionSlotTitle}
              </button>
            </div>

            {state.analysisMode === 'sample_fixture' && (
              <div className="inline-info inline-info--example" role="status">
                <Info size={17} aria-hidden="true" />
                <div>
                  <strong>{t.workspace.exampleBannerTitle}</strong>{' '}
                  {t.workspace.exampleBannerText}
                  {isDirtySinceReview && <> {t.workspace.editedSinceReview}</>}
                </div>
              </div>
            )}

            {state.analysisMode === 'unanalysed_live_input' && !adapters.analysis.available && (
              <div className="inline-info" role="status">
                <Info size={17} aria-hidden="true" />
                <div>
                  <strong>{t.workspace.liveBannerTitle}</strong>{' '}
                  {t.workspace.liveBannerText}
                </div>
              </div>
            )}

            {!tour && <div className="rail-controls">
              <button type="button" aria-controls="evidence-rail" aria-expanded={!collapsed} onClick={()=>collapse(!collapsed)}>
                {collapsed?tr('Show original message','मूल संदेश दिखाएँ','मूळ संदेश दाखवा'):tr('Hide original message','मूल संदेश छिपाएँ','मूळ संदेश लपवा')}
              </button>
            </div>}
            <div className={'review-split'+(collapsed?' rail-closed':'')}>
              {/* Left: Original wording with exact UTF-16 highlighting */}
              <div hidden={collapsed} id="evidence-rail" tabIndex={-1} className="ws-surface review-source-panel" ref={sourcePanelRef}>
                <div className="ws-panel-head">
                  <h2 className="ws-panel-title">
                    {t.workspace.clientMessageTitle}
                  </h2>
                  <span className="ws-panel-meta">
                    {state.project.activeRequest
                      ? t.workspace.originalWordingMeta
                      : t.workspace.nothingAddedMeta}
                  </span>
                </div>

                {!state.project.activeRequest ? (
                  <div className="empty-state-box">
                    <strong>{t.workspace.noMessageYetTitle}</strong>
                    <p>{t.workspace.noMessageYetText}</p>
                  </div>
                ) : (
                  <div className="workspace-stack" style={{ gap: '1rem' }}>
                    {/* Full source text with exact range highlight */}
                    <div className="raw-message-view">
                      {renderHighlightedText(
                        state.project.activeRequest.originalText,
                        activeEvidence,
                        state.project.activeRequest.sourceId,
                        state.project.activeRequest.sourceRevision,
                        selectedFinding?.kind === 'exclusion'
                      )}
                    </div>

                    {requestClauses.length > 0 && (
                      <ol className="clause-stack">
                        {requestClauses.map((clause) => {
                          const linked = getLinkedFindingsForClause(
                            clause,
                            state.project.findings
                          );
                          const selected = linked.find((item) => item.findingId === state.selectedFindingId);
                          const activeClass = selected
                            ? selected.kind === 'exclusion'
                              ? ' clause-row--active-exclusion'
                              : ' clause-row--active-deliverable'
                            : '';

                          return (
                            <li
                              key={clause.clauseId}
                              className={`clause-row${activeClass}`}
                            >
                              <span
                                className={`mono-tag clause-row__label${
                                  selected
                                    ? selected.kind === 'exclusion'
                                      ? ' mono-tag--excluded'
                                      : ' mono-tag--active'
                                    : ''
                                }`}
                              >
                                {clause.displayLabel}
                              </span>
                              <div className="clause-row__body">
                                <p className="clause-row__text">{clause.text}</p>
                                {linked.map((item) => (
                                  <button
                                    key={item.findingId}
                                    type="button"
                                    className="clause-row__link"
                                    onClick={() =>
                                      handleJumpToFinding(item.findingId)
                                    }
                                  >
                                    {t.workspace.showPointPrefix}{' '}
                                    {getSubjectLabel(item.subject)}
                                  </button>
                                ))}
                                {linked.length === 0 && (
                                  <button
                                    type="button"
                                    className="clause-row__link"
                                    disabled={showAddForm || isDirtySinceReview}
                                    onClick={() => openAddForm(clause)}
                                  >
                                    {tx.reviewUnmatched}
                                  </button>
                                )}
                              </div>
                            </li>
                          );
                        })}
                      </ol>
                    )}

                    {state.project.reply && (
                      <div className="reply-source-block">
                        <h3 className="ws-panel-subtitle">{tx.replyHeading}</h3>
                        <div className="raw-message-view raw-message-view--reply">
                          {renderHighlightedText(
                            state.project.reply.originalText,
                            activeEvidence,
                            state.project.reply.sourceId,
                            state.project.reply.sourceRevision,
                            selectedFinding?.kind === 'exclusion'
                          )}
                        </div>
                        {replyClauses.length > 0 && (
                          <ol className="clause-stack">
                            {replyClauses.map((clause) => {
                              const linked = getLinkedFindingsForClause(
                                clause,
                                state.project.findings
                              );
                              const selected = linked.find(
                                (item) =>
                                  item.findingId === state.selectedFindingId
                              );
                              const activeClass = selected
                                ? selected.kind === 'exclusion'
                                  ? ' clause-row--active-exclusion'
                                  : ' clause-row--active-deliverable'
                                : '';

                              return (
                                <li
                                  key={clause.clauseId}
                                  className={`clause-row${activeClass}`}
                                >
                                  <span
                                    className={`mono-tag clause-row__label${
                                      selected
                                        ? selected.kind === 'exclusion'
                                          ? ' mono-tag--excluded'
                                          : ' mono-tag--active'
                                        : ''
                                    }`}
                                  >
                                    {clause.displayLabel}
                                  </span>
                                  <div className="clause-row__body">
                                    <p className="clause-row__text">
                                      {clause.text}
                                    </p>
                                    {linked.map((item) => (
                                      <button
                                        key={item.findingId}
                                        type="button"
                                        className="clause-row__link"
                                        onClick={() =>
                                          handleJumpToFinding(item.findingId)
                                        }
                                      >
                                        {t.workspace.showPointPrefix}{' '}
                                        {getSubjectLabel(item.subject)}
                                      </button>
                                    ))}
                                  </div>
                                </li>
                              );
                            })}
                          </ol>
                        )}
                      </div>
                    )}

                    {selectedFinding && (
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        style={{ alignSelf: 'flex-start' }}
                        onClick={() =>
                          handleJumpToFinding(selectedFinding.findingId)
                        }
                      >
                        {tx.returnToFinding}
                      </button>
                    )}
                  </div>
                )}
              </div>

              {/* Right: Editable requirements, decisions, relinking, and Add item */}
              <div className="ws-surface" ref={findingsPanelRef}>
                <div className="ws-panel-head">
                  <h2 className="ws-panel-title">
                    {t.workspace.keyPointsTitle}
                  </h2>
                  <div className="decision-actions">
                    <span className="ws-panel-meta">
                      {acceptedDeliverables.length}{' '}
                      {t.workspace.acceptedCountSuffix}
                    </span>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => showAddForm ? setShowAddForm(false) : openAddForm(null)}
                    >
                      <Plus size={14} aria-hidden="true" />
                      <span>{tx.addRequirement}</span>
                    </button>
                  </div>
                </div>

                {showAddForm && (
                  <form
                    className="inline-form-box"
                    style={{ marginBlockEnd: '1rem' }}
                    onSubmit={handleAddSubmit}
                  >
                    <div className="form-grid-2">
                      <div className="field-group">
                        <label htmlFor="add-subject">{tx.subjectLabel}</label>
                        <input
                          id="add-subject"
                          ref={addSubjectRef}
                          className="field-input"
                          value={newSubject}
                          onChange={(e) => setNewSubject(e.target.value)}
                          required
                        />
                      </div>
                      <div className="field-group">
                        <label htmlFor="add-kind">{tx.kindLabel}</label>
                        <select
                          id="add-kind"
                          className="field-select"
                          value={newKind}
                          onChange={(e) =>
                            setNewKind(e.target.value as FindingKind)
                          }
                        >
                          <option value="deliverable">{tx.kindDeliverable}</option>
                          <option value="exclusion">{tx.kindExclusion}</option>
                          <option value="fact">{tx.kindFact}</option>
                          <option value="budget">{tx.kindBudget}</option>
                          <option value="date">{tx.kindDate}</option>
                        </select>
                      </div>
                    </div>
                    <div className="field-group">
                      <label htmlFor="add-value">{tx.valueLabel}</label>
                      <input
                        id="add-value"
                        className="field-input"
                        value={newValue}
                        onChange={(e) => setNewValue(e.target.value)}
                        required
                      />
                    </div>
                    <div className="form-grid-2">
                      <div className="field-group">
                        <label htmlFor="add-status">{tx.statusLabel}</label>
                        <select
                          id="add-status"
                          className="field-select"
                          value={newStatus}
                          onChange={(e) =>
                            setNewStatus(e.target.value as EvidenceStatus)
                          }
                        >
                          <option value="Confirmed">{t.status.confirmed}</option>
                          <option value="Unclear">{t.status.unclear}</option>
                          <option value="Missing">{t.status.missing}</option>
                        </select>
                      </div>
                      <div className="field-group">
                        <label htmlFor="add-release">{tx.releaseLabel}</label>
                        <select
                          id="add-release"
                          className="field-select"
                          value={newRelease}
                          onChange={(e) =>
                            setNewRelease(e.target.value as ReleaseScope)
                          }
                        >
                          <option value="launch">{tx.releaseLaunch}</option>
                          <option value="later">{tx.releaseLater}</option>
                          <option value="unknown">{tx.releaseUnknown}</option>
                        </select>
                      </div>
                    </div>
                    <div className="decision-actions">
                      <button type="submit" className="btn btn-primary btn-sm">
                        {tx.addRequirement}
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={() => setShowAddForm(false)}
                      >
                        {tx.cancelLabel}
                      </button>
                    </div>
                  </form>
                )}

                {state.project.findings.length === 0 ? (
                  <div className="empty-state-box">
                    <strong>
                      {state.analysisMode === 'unanalysed_live_input'
                        ? t.workspace.waitingBreakdownTitle
                        : t.workspace.noPointsTitle}
                    </strong>
                    <p>
                      {state.analysisMode === 'unanalysed_live_input'
                        ? t.workspace.waitingBreakdownText
                        : t.workspace.noPointsText}
                    </p>
                  </div>
                ) : (
                  <ul className="decision-cards">
                    {state.project.findings.map((finding) => {
                      const decision = state.project.decisions[finding.findingId];
                      const acceptState = decision?.acceptState ?? 'Pending';
                      const hasConflict = disputed.has(finding.findingId);
                      const eligible = isAcceptanceEligible(finding);
                      const checklistEligible = !hasConflict && isDeliverableChecklistEligible(
                        finding,
                        decision
                      );
                      const isAcceptedAtCurrentRevision =
                        checklistEligible &&
                        acceptState === 'Accepted' &&
                        decision?.reviewedRevision === finding.findingRevision;
                      const canAccept = !hasConflict && canAcceptDeliverableInUi(
                        finding,
                        decision
                      );
                      const isSelected =
                        state.selectedFindingId === finding.findingId;
                      const primaryEvidence = finding.evidence[0];
                      const subjectLabel = getSubjectLabel(finding.subject);
                      const isEditing = editingId === finding.findingId;
                      const isRelinking = relinkingId === finding.findingId;

                      const cardClass =
                        finding.kind === 'exclusion'
                          ? 'decision-card--exclusion'
                          : finding.evidenceStatus === 'Missing'
                            ? 'decision-card--missing'
                            : '';

                      return (
                        <li
                          key={finding.findingId}
                          ref={(node) => {
                            findingRefs.current[finding.findingId] = node;
                          }}
                          tabIndex={-1}
                          className={`decision-card ${cardClass}${isSelected ? ' decision-card--selected' : ''}`}
                          aria-labelledby={`point-title-${finding.findingId}`}
                        >
                          <div className="decision-card__head">
                            <div className="decision-card__title-group">
                              <h3
                                id={`point-title-${finding.findingId}`}
                                className="decision-card__title"
                              >
                                {subjectLabel}
                              </h3>
                              {primaryEvidence && (
                                <span
                                  className={`mono-tag${
                                    finding.kind === 'exclusion'
                                      ? ' mono-tag--excluded'
                                      : isSelected
                                        ? ' mono-tag--active'
                                        : ''
                                  }`}
                                >
                                  {state.project.clauses.find(
                                    (c) =>
                                      c.sourceId === primaryEvidence.sourceId &&
                                      c.sourceRevision ===
                                        primaryEvidence.sourceRevision &&
                                      c.clauseId === primaryEvidence.clauseId
                                  )?.displayLabel ?? t.workspace.clientMessageTitle}
                                </span>
                              )}
                            </div>
                            <div className="decision-card__badges">
                              {finding.findingId.startsWith('F-ai-') && (
                                <span className="mono-tag">{REVIEW[language].suggested}</span>
                              )}
                              {hasConflict ? (
                                <StatusBadge variant="unclear" label={tx.kindConflict} />
                              ) : finding.kind === 'exclusion' ? (
                                <StatusBadge
                                  variant="excluded"
                                  label={t.status.excluded}
                                />
                              ) : finding.evidenceStatus === 'Confirmed' ? (
                                <StatusBadge
                                  variant="confirmed"
                                  label={t.status.confirmed}
                                />
                              ) : finding.evidenceStatus === 'Unclear' ? (
                                <StatusBadge
                                  variant="unclear"
                                  label={t.status.unclear}
                                />
                              ) : (
                                <StatusBadge
                                  variant="missing"
                                  label={t.status.missing}
                                />
                              )}

                              {isAcceptedAtCurrentRevision && (
                                <StatusBadge
                                  variant="accepted"
                                  label={REVIEW[language].accepted}
                                />
                              )}
                              {eligible && acceptState === 'Declined' && (
                                <StatusBadge
                                  variant="declined"
                                  label={t.status.declined}
                                />
                              )}
                              {eligible && acceptState === 'Deferred' && (
                                <StatusBadge
                                  variant="unclear"
                                  label={tx.deferredStatus}
                                />
                              )}
                              {eligible && acceptState === 'Pending' && (
                                <StatusBadge
                                  variant="pending"
                                  label={t.status.pending}
                                />
                              )}
                            </div>
                          </div>

                          {finding.priorSupportedValue && (
                            <p className="decision-note">
                              <strong>{tx.priorValuePrefix}</strong>{' '}
                              {finding.priorSupportedValue}
                            </p>
                          )}

                          {primaryEvidence ? (
                            <blockquote className="decision-card__quote">
                              {finding.evidenceStatus === 'Unclear' ? <EvidenceQuote text={primaryEvidence.quote}/> : <>“{primaryEvidence.quote}”</>}
                            </blockquote>
                          ) : (
                            <p className="decision-card__no-quote">
                              {t.workspace.noQuoteTextPrefix}{' '}
                              {language==='en' ? getFieldLabel(finding.field) : subjectLabel}{' '}
                              {t.workspace.noQuoteTextSuffix}
                            </p>
                          )}

                          <dl className="decision-meta-strip">
                            <div className="decision-meta-item">
                              <dt>{t.workspace.clientSaid}</dt>
                              <dd>
                                {hasConflict ? tx.kindConflict : finding.kind === 'exclusion'
                                  ? t.workspace.confirmedExclusion
                                  : getStatusText(finding.evidenceStatus)}
                              </dd>
                            </div>
                            <div className="decision-meta-item">
                              <dt>{t.workspace.yourDecision}</dt>
                              <dd>
                                {eligible
                                  ? getStatusText(acceptState)
                                  : t.workspace.notATask}
                              </dd>
                            </div>
                            <div className="decision-meta-item">
                              <dt>{t.workspace.clientAgreement}</dt>
                              <dd>{t.workspace.unverified}</dd>
                            </div>
                          </dl>

                          {/* Inline edit form */}
                          {isEditing && (
                            <div className="inline-form-box">
                              <p className="decision-note">{tx.evidenceHint}</p>
                              {primaryEvidence && <blockquote>{primaryEvidence.quote}</blockquote>}
                              <div className="form-grid-2">
                                <div className="field-group">
                                  <label htmlFor={`edit-subj-${finding.findingId}`}>
                                    {tx.subjectLabel}
                                  </label>
                                  <input
                                    id={`edit-subj-${finding.findingId}`}
                                    className="field-input"
                                    value={editSubject}
                                    onChange={(e) => setEditSubject(e.target.value)}
                                  />
                                </div>
                                <div className="field-group">
                                  <label htmlFor={`edit-stat-${finding.findingId}`}>
                                    {tx.statusLabel}
                                  </label>
                                  <select
                                    id={`edit-stat-${finding.findingId}`}
                                    className="field-select"
                                    value={editStatus}
                                    onChange={(e) =>
                                      setEditStatus(
                                        e.target.value as EvidenceStatus
                                      )
                                    }
                                  >
                                    <option value="Confirmed">
                                      {t.status.confirmed}
                                    </option>
                                    <option value="Unclear">
                                      {t.status.unclear}
                                    </option>
                                    <option value="Missing">
                                      {t.status.missing}
                                    </option>
                                  </select>
                                </div>
                              </div>
                              <div className="field-group">
                                <label htmlFor={`edit-val-${finding.findingId}`}>
                                  {tx.valueLabel}
                                </label>
                                <input
                                  id={`edit-val-${finding.findingId}`}
                                  className="field-input"
                                  value={editValue}
                                  onChange={(e) => setEditValue(e.target.value)}
                                />
                              </div>
                              <div className="field-group">
                                <label htmlFor={`edit-rel-${finding.findingId}`}>
                                  {tx.releaseLabel}
                                </label>
                                <select
                                  id={`edit-rel-${finding.findingId}`}
                                  className="field-select"
                                  value={editRelease}
                                  onChange={(e) =>
                                    setEditRelease(
                                      e.target.value as ReleaseScope
                                    )
                                  }
                                >
                                  <option value="launch">{tx.releaseLaunch}</option>
                                  <option value="later">{tx.releaseLater}</option>
                                  <option value="unknown">
                                    {tx.releaseUnknown}
                                  </option>
                                </select>
                              </div>
                              <label className="checkbox-row">
                                <input
                                  type="checkbox"
                                  checked={editMaterial}
                                  onChange={(e) =>
                                    setEditMaterial(e.target.checked)
                                  }
                                />
                                <span>
                                  {tx.materialChangeLabel} — {tx.materialChangeHint}
                                </span>
                              </label>
                              <div className="decision-actions">
                                <button
                                  type="button"
                                  className="btn btn-primary btn-sm"
                                  onClick={() => handleSaveEdit(finding)}
                                >
                                  {tx.saveChanges}
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-ghost btn-sm"
                                  onClick={() => setEditingId(null)}
                                >
                                  {tx.cancelLabel}
                                </button>
                              </div>
                            </div>
                          )}

                          {/* Evidence relink picker (exact clause ranges only; Missing cannot fabricate quotes) */}
                          {isRelinking && finding.evidenceStatus !== 'Missing' && (
                            <div className="inline-form-box">
                              <p className="decision-note">
                                {tx.evidenceHint} {tx.selectPhrasePrompt}
                              </p>
                                <ExactLink key={state.project.draftRevision} clauses={state.project.clauses} apply={e=>{
                                  onRelinkEvidence(finding.findingId,e);
                                  setRelinkingId(null);
                                }}/>
                                <ul className="phrase-picker">
                                {state.project.clauses.map((clause) => (
                                  <li key={clause.clauseId}>
                                      <button
                                      type="button"
                                      className="phrase-option"
                                      onClick={() => {
                                        onRelinkEvidence(finding.findingId, {
                                          sourceId: clause.sourceId,
                                          sourceRevision: clause.sourceRevision,
                                          clauseId: clause.clauseId,
                                          start: clause.start,
                                          end: clause.end,
                                          quote: clause.text,
                                        });
                                        setRelinkingId(null);
                                      }}
                                    >
                                      <span className="mono-tag clause-row__label">
                                        {clause.displayLabel}
                                      </span>
                                      <span>“{clause.text}”</span>
                                    </button>
                                  </li>
                                ))}
                              </ul>
                              <div className="decision-actions">
                                <button
                                  type="button"
                                  className="btn btn-ghost btn-sm"
                                  onClick={() => {
                                    onRelinkEvidence(finding.findingId, null);
                                    setRelinkingId(null);
                                  }}
                                >
                                  {tx.clearEvidenceLink}
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-ghost btn-sm"
                                  onClick={() => setRelinkingId(null)}
                                >
                                  {tx.cancelLabel}
                                </button>
                              </div>
                            </div>
                          )}

                          {/* Action row */}
                          <div className="decision-actions">
                            {eligible && (
                              <>
                                {canAccept && (
                                  <button
                                    type="button"
                                    className={`btn btn-sm${isAcceptedAtCurrentRevision ? ' btn-primary' : ' btn-secondary'}`}
                                    aria-pressed={isAcceptedAtCurrentRevision}
                                    onClick={() => {
                                      onSelectFinding(finding.findingId);
                                      onSetFindingAcceptance(
                                        finding.findingId,
                                        'Accepted'
                                      );
                                    }}
                                  >
                                    {isAcceptedAtCurrentRevision ? (
                                      <span className="check-pop">
                                        <Check size={14} aria-hidden="true" />
                                      </span>
                                    ) : (
                                      <Check size={14} aria-hidden="true" />
                                    )}
                                    <span>
                                      {isAcceptedAtCurrentRevision
                                        ? `${t.workspace.acceptedPrefix} ${subjectLabel}`
                                        : `${t.workspace.acceptPrefix} ${subjectLabel}`}
                                    </span>
                                  </button>
                                )}
                                <button
                                  type="button"
                                  className={`btn btn-sm${acceptState === 'Declined' ? ' btn-danger-outline' : ' btn-ghost'}`}
                                  aria-pressed={acceptState === 'Declined'}
                                  onClick={() => {
                                    onSelectFinding(finding.findingId);
                                    onSetFindingAcceptance(
                                      finding.findingId,
                                      'Declined'
                                    );
                                  }}
                                >
                                  <X size={14} aria-hidden="true" />
                                  <span>
                                    {acceptState === 'Declined'
                                      ? `${t.workspace.declinedPrefix} ${subjectLabel}`
                                      : `${t.workspace.declinePrefix} ${subjectLabel}`}
                                  </span>
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-ghost btn-sm"
                                  aria-pressed={acceptState === 'Deferred'}
                                  onClick={() => {
                                    onSelectFinding(finding.findingId);
                                    onSetFindingAcceptance(
                                      finding.findingId,
                                      'Deferred'
                                    );
                                  }}
                                >
                                  <Clock size={14} aria-hidden="true" />
                                  <span>{tx.deferLabel}</span>
                                </button>
                                {acceptState !== 'Pending' && (
                                  <button
                                    type="button"
                                    className="btn btn-ghost btn-sm"
                                    onClick={() => {
                                      onSelectFinding(finding.findingId);
                                      onSetFindingAcceptance(
                                        finding.findingId,
                                        'Pending'
                                      );
                                    }}
                                  >
                                    {t.workspace.resetBtn}
                                  </button>
                                )}
                              </>
                            )}

                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              onClick={() => startEdit(finding)}
                            >
                              <Pencil size={13} aria-hidden="true" />
                              <span>{tx.editLabel}</span>
                            </button>
                            {removeItem && canRemove(state,finding.findingId) &&
                              <button type="button" className="btn btn-ghost btn-sm"
                                onClick={()=>{if(window.confirm(tr('Remove this item and its linked question from the draft? Original text stays.','मसौदे से यह बिंदु और जुड़ा सवाल हटाएँ? मूल संदेश बना रहेगा।','मसुद्यातून हा मुद्दा आणि प्रश्न काढायचा? मूळ मजकूर राहील.'))) removeItem(finding.findingId)}}>
                                {tr('Remove item','बिंदु हटाएँ','मुद्दा काढा')}
                              </button>}

                            {finding.evidenceStatus !== 'Missing' &&
                              state.project.clauses.length > 0 && (
                                <button
                                  type="button"
                                  className="btn btn-ghost btn-sm"
                                  onClick={() => {
                                    setEditingId(null);
                                    setRelinkingId(
                                      isRelinking ? null : finding.findingId
                                    );
                                  }}
                                >
                                  <Link2 size={13} aria-hidden="true" />
                                  <span>{tx.relinkEvidence}</span>
                                </button>
                              )}

                            {primaryEvidence && (
                              <button
                                type="button"
                                className="btn btn-ghost btn-sm"
                                onClick={() =>
                                  handleJumpToSource(finding.findingId)
                                }
                              >
                                {tx.returnToSource}
                              </button>
                            )}
                          </div>

                          {hasConflict && (
                            <p className="decision-note">{state.project.openDecisions.find(d =>
                              d.hasConflict && d.affectedFindingIds.includes(finding.findingId))?.suggestedQuestion || tx.kindConflict}</p>
                          )}
                          {!hasConflict && eligible && !canAccept && (
                            <p className="decision-note">
                              {tx.confirmWithQuote}
                            </p>
                          )}

                          {!hasConflict && !eligible && finding.kind === 'exclusion' && (
                            <p className="decision-note">
                              <Ban
                                size={14}
                                aria-hidden="true"
                                style={{
                                  display: 'inline',
                                  verticalAlign: '-2px',
                                  marginInlineEnd: '0.35rem',
                                }}
                              />
                              {t.workspace.exclusionNote}
                            </p>
                          )}

                          {!eligible && finding.evidenceStatus === 'Missing' && (
                            <p className="decision-note">
                              {t.workspace.missingNote}
                            </p>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            </div>

            {/* Controlled real QuestionPanel from Kalpak (Q4) */}
            <div id="review-questions" tabIndex={-1} style={{ scrollMarginBlockStart: '5.5rem' }}>
            <QuestionPanelSlot
              questions={state.project.questions}
              questionState={state.questionState}
              questionDecisions={state.questionDecisions}
              draftRevision={state.project.draftRevision}
              isModuleConnected={adapters.questions.available}
              onPanelEvent={(event) => {
                onQuestionPanelEvent(event);
                if (event.type === 'focusFinding') {
                  handleJumpToFinding(event.findingId);
                }
              }}
              onToggleLegacyQuestion={onToggleQuestionSelected}
            />
            </div>

            <div className="ws-action-row">
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setStep('request')}
              >
                <ArrowLeft size={16} aria-hidden="true" />
                <span>{t.workspace.backToRequest}</span>
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => setStep('brief')}
              >
                <span>{t.workspace.viewBriefSummary}</span>
                <ArrowRight size={16} aria-hidden="true" />
              </button>
            </div>
            </>}
          </section>

        {/* Step 3: Brief Summary */}
        {step === 'brief' && !isDirtySinceReview && (
          <section
            className="ws-surface brief-sheet ws-step-enter"
            aria-labelledby="main-heading"
          >
            <div className="ws-heading">
              <h1 id="main-heading" className="ws-title" tabIndex={-1}>
                {t.workspace.briefHeading}
              </h1>
              <p className="ws-subtitle">{t.workspace.briefSubtitle}</p>
            </div>

            {state.analysisMode === 'sample_fixture' && (
              <div
                className="inline-info inline-info--example"
                role="status"
                style={{ marginBlockEnd: '1.25rem' }}
              >
                <Info size={17} aria-hidden="true" />
                <span>{t.workspace.briefExampleNotice}</span>
              </div>
            )}

            {!state.project.activeRequest ? (
              <div className="empty-state-box">
                <strong>{t.workspace.briefEmptyTitle}</strong>
                <p>{t.workspace.briefEmptyText}</p>
              </div>
            ) : (
              <>
                <div className="quote-check">
                  <strong>{{en:'Before quoting',hi:'कीमत बताने से पहले',mr:'दर सांगण्यापूर्वी'}[language]}</strong>
                  {[{rows:conflicts,label:tx.kindConflict},{rows:missingItems,label:t.workspace.stillMissing}].map(({rows,label}) =>
                    rows.length > 0 && <button key={label} type="button" className="btn btn-sm btn-secondary"
                      onClick={()=>handleJumpToFinding(rows[0]!.findingId)}>{label} · {rows.length} →</button>)}
                  <span>{{en:'Check the scope with your client. Accepting or copying does not record their agreement.',hi:'क्लाइंट से काम की पुष्टि लें। स्वीकार या कॉपी करने से उनकी सहमति दर्ज नहीं होती।',mr:'ग्राहकाकडून कामाची खात्री करा. स्वीकार किंवा प्रत केल्याने त्यांची संमती नोंदवली जात नाही.'}[language]}</span>
                </div>
                <QuoteReview state={state} jump={handleJumpToFinding}
                  adding={showAddForm}
                  add={clause=>{setStep('review');if(!showAddForm) openAddForm(clause);}}
                  reply={()=>setStep('reply')}/>
                <div className="brief-stats-strip" role="region" aria-label={tx.briefSummaryCountsAria}>
                  <div className="brief-stat">
                    <span className="brief-stat__label">{t.workspace.acceptedDeliverables}</span>
                    <span className="brief-stat__value">{String(acceptedDeliverables.length).padStart(2, '0')}</span>
                  </div>
                  <div className="brief-stat">
                    <span className="brief-stat__label">{t.workspace.excludedFromLaunch}</span>
                    <span className="brief-stat__value">{String(excludedItems.length).padStart(2, '0')}</span>
                  </div>
                  <div className="brief-stat">
                    <span className="brief-stat__label">{t.workspace.stillMissing}</span>
                    <span className="brief-stat__value">{String(missingItems.length).padStart(2, '0')}</span>
                  </div>
                  <div className="brief-stat">
                    <span className="brief-stat__label">{t.workspace.clientAgreement}</span>
                    <span className="brief-stat__value">{t.workspace.unverified}</span>
                  </div>
                </div>

                <div className="brief-split-52-48">
                  <div className="brief-col-stack">
                    {conflicts.length > 0 && <div className="brief-box">
                      <h3>{tx.kindConflict} · {t.status.unclear}</h3>
                      <ul>{conflicts.map(f => <li key={f.findingId}>
                        <strong>{getSubjectLabel(f.subject)}</strong> — {f.evidence[0]?.quote || f.value}
                      </li>)}</ul>
                    </div>}
                    <div className="brief-box">
                      <h3>
                        {t.workspace.acceptedDeliverables} (
                        {acceptedDeliverables.length})
                      </h3>
                      {acceptedDeliverables.length === 0 ? (
                        <p className="decision-note">{t.workspace.noAcceptedYet}</p>
                      ) : (
                        <ul>
                          {acceptedDeliverables.map((item) => (
                            <li key={item.findingId}>
                              <strong>{getSubjectLabel(item.subject)}</strong> —{' '}
                              {t.workspace.unverified}
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>

                    <div className="brief-box">
                      <h3>
                        {t.workspace.excludedFromLaunch} ({excludedItems.length})
                      </h3>
                      {excludedItems.length === 0 ? (
                        <p className="decision-note">{t.workspace.noExclusions}</p>
                      ) : (
                        <ul>
                          {excludedItems.map((item) => (
                            <li key={item.findingId}>
                              {getSubjectLabel(item.subject)}
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </div>

                  <div className="brief-col-stack">
                    <div className="brief-box">
                      <h3>
                        {t.workspace.stillMissing} ({missingItems.length})
                      </h3>
                      {missingItems.length === 0 ? (
                        <p className="decision-note">{t.workspace.noMissing}</p>
                      ) : (
                        <ul>
                          {missingItems.map((item) => (
                            <li key={item.findingId}>
                              {getSubjectLabel(item.subject)} —{' '}
                              {t.workspace.notStatedInMessage}
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>

                    <div className="brief-box">
                      <h3>{t.workspace.clientAgreement}</h3>
                      <p className="decision-note">
                        {t.workspace.agreementCardText}
                      </p>
                    </div>
                  </div>

                  <div className="brief-box brief-box--wide">
                    <h3>{t.workspace.originalMessageTitle}</h3>
                    <p className="raw-message-view">
                      {state.project.activeRequest.originalText}
                    </p>
                  </div>
                </div>
              </>
            )}

            <div className="ws-action-row">
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setStep('review')}
              >
                <ArrowLeft size={16} aria-hidden="true" />
                <span>{t.workspace.editDecisions}</span>
              </button>
              <div className="decision-actions">
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={onRequestReset}
                >
                  <RotateCcw size={16} aria-hidden="true" />
                  <span>{t.workspace.startNewBrief}</span>
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => setStep('outputs')}
                >
                  <span>{tx.outputsHeading}</span>
                  <ArrowRight size={16} aria-hidden="true" />
                </button>
              </div>
            </div>
          </section>
        )}

        {/* Step 4: Output previews & clipboard (UI3) */}
        {step === 'outputs' && !isDirtySinceReview && (
          <div className="ws-step-enter">
            <OutputPreviewPanel
              key={tour ? `${tour.step.target}:${tour.step.tab ?? ''}` : undefined}
              demo={!!tour} demoEdit={tour?.step.edit}
              onStageReply={onReplyTextChange} replyText={state.replyText}
              initialTab={tour?.step.tab}
              project={state.project}
              bundle={outputBundle}
              questionsBlockReason={questionsBlockReason}
              lastCopyStatus={state.lastCopyStatus}
              onRecordBriefCopySuccess={onRecordBriefCopySuccess}
              onSetCopyStatus={onSetCopyStatus}
              onRequestMarkSent={onRequestMarkSent}
            />
            <nav className="ws-action-row step-next">
              <button className="btn btn-secondary" onClick={() => setStep('brief')}>{t.workspace.stepBrief}</button>
              <button className="btn btn-primary" onClick={() => setStep('reply')}>{tx.stepReply} <ArrowRight size={16} aria-hidden="true"/></button>
            </nav>
          </div>
        )}

        {/* Step 5: Reply, Mark sent baseline & Private notes (UI4) */}
        {step === 'reply' && !isDirtySinceReview && (
          <div className="ws-step-enter">
            <ReplyPanel
              state={state}
              onPrivateNotesChange={onPrivateNotesChange}
              onReplyTextChange={onReplyTextChange}
              onSubmitReply={onSubmitReply}
              onAddManualChange={onAddManualChange}
              onResolveChange={onResolveChange}
            />
            <nav className="ws-action-row step-next">
              <button className="btn btn-secondary" onClick={() => setStep('outputs')}>{tx.stepOutputs}</button>
              <button className="btn btn-primary" onClick={() => setStep('review')}>{t.workspace.stepReview} <ArrowRight size={16} aria-hidden="true"/></button>
            </nav>
          </div>
        )}

        {/* Step 6: Privacy, masking, API states & gated recovery (UI5) */}
        {step === 'privacy' && (
          <div className="ws-step-enter">
            {tour?.step.library && <StudioPreview state={state} tab={tour.step.library}/>}
            <PrivacyPanel
              state={state}
              passageReview={passageReview}
              recoveryAdapter={adapters.recovery}
              reviewApi={adapters.reviewApi}
              onAdd={onAddFinding}
              onMaskedTextChange={onMaskedTextChange}
              onConsentChange={onConsentChange}
              onDismissSuggestion={onDismissSuggestion}
              onImportProject={onImportProject}
            />
          </div>
        )}
        </div>
      </div>
    </main>
  );
}
