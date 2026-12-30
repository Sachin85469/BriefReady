import { applyReplyChoice } from './replyResolution';
import type { BriefRow } from '../integration/briefAnalysis';
import {
  MAX_REQUEST_LENGTH,
  SAMPLE_CLAUSES,
  SAMPLE_REQUEST_TEXT,
  SAMPLE_SOURCE,
  UI1_SAMPLE_FINDINGS,
  createInitialSampleDecisions,
  isAcceptanceEligible,
  type AcceptState,
  type AiRequest,
  type AnalysisMode,
  type ApiStatus,
  type Clause,
  type Evidence,
  type EvidenceStatus,
  type Finding,
  type FindingKind,
  type OpenDecision,
  type OwnerParty,
  type Project,
  type Question,
  type ReleaseScope,
  type ReplyChangeItem,
  type Snapshot,
  type Source,
  type SuggestedFinding,
} from '../../contracts';
import {
  canAcceptDeliverableInUi,
  isEvidenceSupportingValue,
} from './selectors';

import {
  createQuestionState,
  reduceQuestionSelection,
  type QuestionState,
} from '../../questions/questionSelection';
import type { QuestionDecisionInput } from '../../questions/rankQuestions';
import type { QuestionPanelEvent } from '../../questions/QuestionPanel';
import {
  reconcileProjectQuestionState,
  toQuestionDecisions,
  toQuestionOpenDecisions,
  toSharedQuestions,
} from '../integration/liveAdapters';

export type AppView = 'landing' | 'workspace';

export type ValidationErrorCode = 'BLANK_INPUT' | 'TOO_LONG';

export interface ValidationError {
  readonly code: ValidationErrorCode;
  readonly message: string;
}

type ExampleAnalysis = Pick<Project, 'findings' | 'clauses' | 'openDecisions'>;

export type PendingConfirmAction =
  | { readonly kind: 'load_example'; readonly analysis?: ExampleAnalysis }
  | { readonly kind: 'load_template'; readonly text: string }
  | { readonly kind: 'reset' }
  | { readonly kind: 'mark_sent'; readonly exactText: string; readonly draftRevision: number };

export interface EditFindingPayload {
  readonly findingId: string;
  readonly subject: string;
  readonly value: string;
  readonly unit: string | null;
  readonly owner: OwnerParty;
  readonly release: ReleaseScope;
  readonly condition: string | null;
  readonly evidenceStatus: EvidenceStatus;
  readonly isMaterialChange: boolean;
  readonly evidence?: readonly Evidence[];
}

export interface AddFindingPayload {
  readonly subject: string;
  readonly field: string;
  readonly kind: FindingKind;
  readonly value: string;
  readonly owner: OwnerParty;
  readonly release: ReleaseScope;
  readonly evidenceStatus: EvidenceStatus;
  readonly evidence: Evidence | null;
}

export interface AppState {
  /** Identity of the untouched first analysis. Never saved in the project file. */
  readonly initialAnalysis?: readonly Finding[];
  readonly activeView: AppView;
  readonly project: Project;
  /** Controlled state for Kalpak's QuestionPanel (UI6). */
  readonly questionState: QuestionState | null;
  readonly questionDecisions: readonly QuestionDecisionInput[];
  /** Live text inside the client request editor input. */
  readonly draftText: string;
  /** Live text inside the reply input (UI4). */
  readonly replyText: string;
  /** Tracked reply comparison items (UI4). */
  readonly replyChanges: readonly ReplyChangeItem[];
  /**
   * Private freelancer notes — strictly OUTSIDE Project, snapshots,
   * outputs, clipboard, exports, and AI payloads (DEV-09).
   */
  readonly privateNotes: string;
  /** UI5 optional external review state — consent always starts false. */
  readonly maskedPreviewText: string;
  readonly maskRevision: number;
  readonly apiConsentGranted: boolean;
  readonly apiStatus: ApiStatus;
  readonly activeAiRequest: AiRequest | null;
  readonly pendingSuggestions: readonly SuggestedFinding[];
  readonly dismissedSuggestionIds: readonly string[];
  readonly lastCopyToken: string | null;
  readonly lastCopyStatus: 'idle' | 'copied' | 'denied' | 'stale';
  readonly analysisMode: AnalysisMode;
  readonly selectedFindingId: string | null;
  readonly validationError: ValidationError | null;
  readonly pendingConfirm: PendingConfirmAction | null;
  readonly announcement: string;
  readonly projectCounter: number;
  readonly nextFindingCounter: number;
  readonly nextSnapshotCounter: number;
  readonly nextRequestCounter: number;
}

export type AppAction =
  | { readonly type:'APPLY_BRIEF_REVIEW'; readonly base: Project;
      readonly rows: readonly BriefRow[]; readonly keep: readonly string[] }
  | { readonly type: 'NAVIGATE_VIEW'; readonly view: AppView }
  | { readonly type: 'SET_DRAFT_TEXT'; readonly text: string }
  | { readonly type: 'REVIEW_INPUT' }
  | { readonly type: 'REQUEST_LOAD_EXAMPLE'; readonly openWorkspace?: boolean; readonly analysis?: ExampleAnalysis }
  | {
      readonly type: 'REQUEST_LOAD_TEMPLATE';
      readonly text: string;
      readonly openWorkspace?: boolean;
    }
  | { readonly type: 'REQUEST_RESET' }
  | {
      readonly type: 'REQUEST_MARK_SENT';
      readonly exactText: string;
      readonly draftRevision: number;
    }
  | { readonly type: 'CONFIRM_PENDING_ACTION' }
  | { readonly type: 'CANCEL_PENDING_ACTION' }
  | { readonly type: 'SELECT_FINDING'; readonly findingId: string | null }
  | {
      readonly type: 'SET_FINDING_ACCEPTANCE';
      readonly findingId: string;
      readonly acceptState: AcceptState;
    }
  | { readonly type: 'ADD_FINDING'; readonly payload: AddFindingPayload }
  | { readonly type: 'EDIT_FINDING'; readonly payload: EditFindingPayload }
  | {
      readonly type: 'RELINK_EVIDENCE';
      readonly findingId: string;
      readonly evidence: Evidence | null;
    }
  | {
      readonly type: 'RECORD_BRIEF_COPY_SUCCESS';
      readonly requestToken: string;
      readonly draftRevision: number;
      readonly projectId: string;
      readonly exactText: string;
      readonly copyMethod: 'clipboard' | 'manual_confirmed';
    }
  | { readonly type: 'SET_COPY_STATUS'; readonly status: 'idle' | 'denied' | 'stale' }
  | { readonly type: 'SET_PRIVATE_NOTE'; readonly text: string }
  | { readonly type: 'SET_REPLY_TEXT'; readonly text: string }
  | {
      readonly type: 'SUBMIT_REPLY';
      readonly clauses?: readonly Clause[];
      readonly changes?: readonly ReplyChangeItem[];
      readonly newFindings?: readonly Finding[];
      readonly openDecisions?: readonly OpenDecision[];
      readonly updatedFindings?: readonly Finding[];
      readonly invalidatedFindingIds?: readonly string[];
    }
  | { readonly type: 'ADD_MANUAL_REPLY_CHANGE'; readonly item: ReplyChangeItem }
  | {
      readonly type: 'SET_REPLY_CHANGE_RESOLUTION';
      readonly changeId: string;
      readonly resolution: 'open' | 'resolved' | 'deferred';
      readonly choice?: 'original' | 'reply';
    }
  | { readonly type: 'SET_MASKED_PREVIEW_TEXT'; readonly text: string }
  | { readonly type: 'SET_API_CONSENT'; readonly granted: boolean }
  | {
      readonly type: 'START_API_REQUEST';
      readonly permittedClauseIds: readonly string[];
    }
  | { readonly type: 'SET_API_STATUS'; readonly status: ApiStatus }
  | {
      readonly type: 'RECEIVE_API_SUGGESTIONS';
      readonly requestId: string;
      readonly projectId: string;
      readonly draftRevision: number;
      readonly sourceRevision: number;
      readonly maskRevision: number;
      readonly suggestions: readonly SuggestedFinding[];
    }
  | { readonly type: 'DISMISS_SUGGESTION'; readonly suggestionId: string }
  | { readonly type: 'CANCEL_API_REQUEST' }
  | {
      readonly type: 'APPLY_VALIDATED_IMPORT';
      readonly project: Project;
    }
  | {
      readonly type: 'APPLY_ANALYSIS_RESULT';
      readonly clauses: readonly Clause[];
      readonly findings: readonly Finding[];
      readonly openDecisions: readonly OpenDecision[];
    }
  | {
      readonly type: 'SET_QUESTIONS';
      readonly questions: readonly Question[];
    }
  | {
      readonly type: 'SYNC_QUESTION_DECISIONS';
      readonly decisions: readonly QuestionDecisionInput[];
      readonly resetMode?: boolean;
    }
  | {
      readonly type: 'QUESTION_PANEL_EVENT';
      readonly event: QuestionPanelEvent;
    }
  | { readonly type: 'TOGGLE_QUESTION_SELECTED'; readonly questionId: string }
  | {
      readonly type: 'EDIT_QUESTION_WORDING';
      readonly questionId: string;
      readonly wording: string;
    }
  | {
      readonly type: 'SWAP_QUESTIONS';
      readonly dropId: string;
      readonly pickId: string;
    }
  | { readonly type: 'CLEAR_ANNOUNCEMENT' };

function createEmptyProject(projectNumber: number): Project {
  return {
    projectId: `proj-${projectNumber}`,
    draftRevision: 0,
    activeRequest: null,
    clauses: [],
    reply: null,
    findings: [],
    openDecisions: [],
    decisions: {},
    questions: [],
    lastCopy: null,
    sentCopy: null,
  };
}

export function createInitialState(): AppState {
  return {
    activeView: 'landing',
    project: createEmptyProject(1),
    questionState: null,
    questionDecisions: [],
    draftText: '',
    replyText: '',
    replyChanges: [],
    privateNotes: '',
    maskedPreviewText: '',
    maskRevision: 1,
    apiConsentGranted: false,
    apiStatus: 'unavailable',
    activeAiRequest: null,
    pendingSuggestions: [],
    dismissedSuggestionIds: [],
    lastCopyToken: null,
    lastCopyStatus: 'idle',
    analysisMode: 'empty',
    selectedFindingId: null,
    validationError: null,
    pendingConfirm: null,
    announcement: '',
    projectCounter: 1,
    nextFindingCounter: 100,
    nextSnapshotCounter: 1,
    nextRequestCounter: 1,
  };
}

export function validateRequestText(text: string): ValidationError | null {
  if (text.trim().length === 0) {
    return {
      code: 'BLANK_INPUT',
      message:
        'Paste a client request before reviewing, or choose Try an example to load the fictional sample.',
    };
  }
  if (text.length > MAX_REQUEST_LENGTH) {
    return {
      code: 'TOO_LONG',
      message: `This request is ${text.length.toLocaleString()} characters, above the ${MAX_REQUEST_LENGTH.toLocaleString()}-character limit. Shorten the text without losing key terms and review again — nothing has been truncated.`,
    };
  }
  return null;
}

export function hasWorkToProtect(state: AppState): boolean {
  const hasText = state.draftText.trim().length > 0;
  const hasActiveSource = state.project.activeRequest !== null;
  const hasReply = state.replyText.trim().length > 0;
  const hasDecisionChange = Object.values(state.project.decisions).some(
    (decision) => decision.acceptState !== 'Pending'
  );
  return hasText || hasActiveSource || hasReply || hasDecisionChange;
}

function buildSnapshot(
  state: AppState,
  exactText: string,
  copyMethod: 'clipboard' | 'manual_confirmed'
): Snapshot {
  const sourceRevisions: Record<string, number> = {};
  if (state.project.activeRequest) {
    sourceRevisions[state.project.activeRequest.sourceId] =
      state.project.activeRequest.sourceRevision;
  }
  if (state.project.reply) {
    sourceRevisions[state.project.reply.sourceId] =
      state.project.reply.sourceRevision;
  }

  const reviewedFieldValues: Record<string, string> = {};
  for (const finding of state.project.findings) {
    reviewedFieldValues[finding.findingId] = finding.value;
  }

  return {
    snapshotId: `snap-${state.nextSnapshotCounter}`,
    projectId: state.project.projectId,
    draftRevision: state.project.draftRevision,
    sourceRevisions,
    exactClientText: exactText,
    reviewedFieldValues,
    decisions: Object.values(state.project.decisions),
    copyMethod,
    createdAtIso: new Date().toISOString(),
  };
}

function invalidatePendingAi(): Pick<
  AppState,
  'activeAiRequest' | 'pendingSuggestions' | 'apiConsentGranted'
> {
  return {
    activeAiRequest: null,
    pendingSuggestions: [],
    apiConsentGranted: false,
  };
}

function applyExample(state: AppState, openWorkspace: boolean, analysis?: ExampleAnalysis): AppState {
  const nextCounter = state.projectCounter + 1;
  const nextProject: Project = {
    projectId: `proj-${nextCounter}`,
    draftRevision: 1,
    activeRequest: SAMPLE_SOURCE,
    clauses: analysis?.clauses ?? SAMPLE_CLAUSES,
    reply: null,
    findings: analysis?.findings ?? UI1_SAMPLE_FINDINGS,
    openDecisions: analysis?.openDecisions ?? [],
    decisions: analysis ? {} : createInitialSampleDecisions(),
    questions: [],
    lastCopy: null,
    sentCopy: null,
  };

  const base: AppState = {
    ...state,
    ...invalidatePendingAi(),
    activeView: openWorkspace ? 'workspace' : state.activeView,
    project: nextProject,
    questionState: null,
    questionDecisions: [],
    draftText: SAMPLE_REQUEST_TEXT,
    replyText: '',
    replyChanges: [],
    maskedPreviewText: '',
    lastCopyStatus: 'idle',
    lastCopyToken: null,
    analysisMode: 'sample_fixture',
    selectedFindingId: 'F01',
    validationError: null,
    pendingConfirm: null,
    projectCounter: nextCounter,
    announcement: analysis ? 'Example analysed using the same checks as a pasted request.' :
      'Loaded the fictional sample request with documented UI1 fixtures F01, F03 and F04. This is sample data, not live analysis.',
  };
  if (!analysis) return base;
  const analyzed = appReducer(base,{type:'APPLY_ANALYSIS_RESULT',...analysis});
  return appReducer(analyzed,{type:'SYNC_QUESTION_DECISIONS',resetMode:true,
    decisions:toQuestionDecisions(analysis)});
}

function applyTemplateText(
  state: AppState,
  text: string,
  openWorkspace: boolean
): AppState {
  const nextCounter = state.projectCounter + 1;
  return {
    ...state,
    ...invalidatePendingAi(),
    activeView: openWorkspace ? 'workspace' : state.activeView,
    project: createEmptyProject(nextCounter),
    questionState: null,
    questionDecisions: [],
    draftText: text,
    replyText: '',
    replyChanges: [],
    maskedPreviewText: '',
    lastCopyStatus: 'idle',
    lastCopyToken: null,
    analysisMode: 'empty',
    selectedFindingId: null,
    validationError: null,
    pendingConfirm: null,
    projectCounter: nextCounter,
    announcement: 'Loaded example text into the editor.',
  };
}

function applyReset(state: AppState): AppState {
  const nextCounter = state.projectCounter + 1;
  return {
    ...state,
    ...invalidatePendingAi(),
    project: createEmptyProject(nextCounter),
    questionState: null,
    questionDecisions: [],
    draftText: '',
    replyText: '',
    replyChanges: [],
    privateNotes: '',
    maskedPreviewText: '',
    lastCopyStatus: 'idle',
    lastCopyToken: null,
    analysisMode: 'empty',
    selectedFindingId: null,
    validationError: null,
    pendingConfirm: null,
    projectCounter: nextCounter,
    announcement: 'Workspace reset. A fresh blank draft is ready.',
  };
}

function nextCounterAfterIds(
  current: number,
  ids: readonly (string | undefined)[],
  pattern: RegExp
): number {
  let next = current;
  for (const id of ids) {
    if (!id) continue;
    const match = pattern.exec(id);
    if (!match?.[1]) continue;
    const num = Number.parseInt(match[1], 10);
    if (Number.isSafeInteger(num) && num >= next) {
      next = num + 1;
    }
  }
  return next;
}

export function canRefineInitialDraft(state: AppState) {
  const p = state.project;
  return state.initialAnalysis === p.findings && !p.reply && !p.lastCopy && !p.sentCopy &&
    !state.replyText && state.questionState?.mode !== 'manual' &&
    !Object.keys(state.questionState?.edits ?? {}).length &&
    Object.values(p.decisions).every(d => d.acceptState === 'Pending' && d.agreementState === 'Unverified');
}

export function appReducer(state: AppState, action: AppAction): AppState {
  switch (action.type) {
    case 'NAVIGATE_VIEW':
      return {
        ...state,
        activeView: action.view,
      };

    case 'SET_DRAFT_TEXT': {
      let nextError = state.validationError;
      if (
        state.validationError?.code === 'BLANK_INPUT' &&
        action.text.trim().length > 0
      ) {
        nextError = validateRequestText(action.text);
      } else if (
        state.validationError?.code === 'TOO_LONG' &&
        action.text.length <= MAX_REQUEST_LENGTH
      ) {
        nextError = validateRequestText(action.text);
      }
      return {
        ...state,
        ...invalidatePendingAi(),
        draftText: action.text,
        validationError: nextError,
        lastCopyStatus: 'idle',
      };
    }

    case 'REVIEW_INPUT': {
      const error = validateRequestText(state.draftText);
      if (error) {
        return {
          ...state,
          activeView: 'workspace',
          validationError: error,
          announcement: error.message,
        };
      }

      const isUnchangedSample =
        state.analysisMode === 'sample_fixture' &&
        state.project.activeRequest?.sourceId === SAMPLE_SOURCE.sourceId &&
        state.draftText === SAMPLE_REQUEST_TEXT;

      if (isUnchangedSample) {
        return {
          ...state,
          activeView: 'workspace',
          validationError: null,
          announcement:
            'Showing the labelled fictional sample fixtures (F01, F03, F04). Automated analysis is not connected in UI1.',
        };
      }

      const nextSourceRevision =
        (state.project.activeRequest?.sourceRevision ?? 0) + 1;
      const nextSource: Source = {
        sourceId: `${state.project.projectId}-req`,
        kind: 'request',
        sourceRevision: nextSourceRevision,
        originalText: state.draftText,
      };

      return {
        ...state,
        ...invalidatePendingAi(),
        activeView: 'workspace',
        project: {
          ...state.project,
          draftRevision: state.project.draftRevision + 1,
          activeRequest: nextSource,
          clauses: [],
          reply: null,
          findings: [],
          openDecisions: [],
          decisions: {},
          questions: [],
        },
        replyChanges: [],
        maskedPreviewText: '',
        lastCopyStatus: 'idle',
        analysisMode: 'unanalysed_live_input',
        questionState: null,
        questionDecisions: [],
        selectedFindingId: null,
        validationError: null,
        announcement: `Captured your request locally as source revision ${nextSourceRevision}. Automated extraction is not wired in UI1, so no fictional sample findings are shown.`,
      };
    }

    case 'REQUEST_LOAD_EXAMPLE': {
      const openWorkspace = action.openWorkspace ?? true;
      const isAlreadySameUntouchedSample =
        state.analysisMode === 'sample_fixture' &&
        state.draftText === SAMPLE_REQUEST_TEXT &&
        Object.values(state.project.decisions).every(
          (d) => d.acceptState === 'Pending'
        );

      if (isAlreadySameUntouchedSample) {
        return {
          ...state,
          activeView: openWorkspace ? 'workspace' : state.activeView,
          validationError: null,
          announcement:
            'Fictional sample request is already open in the workspace.',
        };
      }

      if (hasWorkToProtect(state)) {
        return {
          ...state,
          pendingConfirm: { kind: 'load_example', ...(action.analysis ? {analysis:action.analysis} : {}) },
        };
      }

      return applyExample(state, openWorkspace, action.analysis);
    }

    case 'REQUEST_LOAD_TEMPLATE': {
      const openWorkspace = action.openWorkspace ?? true;
      if (state.draftText === action.text && state.analysisMode === 'empty') {
        return {
          ...state,
          activeView: openWorkspace ? 'workspace' : state.activeView,
          validationError: null,
        };
      }
      if (hasWorkToProtect(state)) {
        return {
          ...state,
          pendingConfirm: { kind: 'load_template', text: action.text },
        };
      }
      return applyTemplateText(state, action.text, openWorkspace);
    }

    case 'REQUEST_RESET': {
      if (!hasWorkToProtect(state)) {
        return applyReset(state);
      }
      return {
        ...state,
        pendingConfirm: { kind: 'reset' },
      };
    }

    case 'REQUEST_MARK_SENT': {
      if (action.draftRevision !== state.project.draftRevision) {
        return {
          ...state,
          announcement: 'Cannot mark an outdated preview as sent. Refresh the preview first.',
        };
      }
      return {
        ...state,
        pendingConfirm: {
          kind: 'mark_sent',
          exactText: action.exactText,
          draftRevision: action.draftRevision,
        },
      };
    }

    case 'CONFIRM_PENDING_ACTION': {
      if (!state.pendingConfirm) {
        return state;
      }
      if (state.pendingConfirm.kind === 'load_example') {
        return applyExample(state, true, state.pendingConfirm.analysis);
      }
      if (state.pendingConfirm.kind === 'load_template') {
        return applyTemplateText(state, state.pendingConfirm.text, true);
      }
      if (state.pendingConfirm.kind === 'mark_sent') {
        if (state.pendingConfirm.draftRevision !== state.project.draftRevision) {
          return {
            ...state,
            pendingConfirm: null,
            announcement: 'Draft changed before marking sent. Refresh the preview first.',
          };
        }
        const snap = buildSnapshot(
          state,
          state.pendingConfirm.exactText,
          'manual_confirmed'
        );
        return {
          ...state,
          project: {
            ...state.project,
            sentCopy: snap,
          },
          pendingConfirm: null,
          nextSnapshotCounter: state.nextSnapshotCounter + 1,
          announcement: 'Marked this exact brief as sent. Client agreement remains unverified.',
        };
      }
      return applyReset(state);
    }

    case 'CANCEL_PENDING_ACTION':
      return {
        ...state,
        pendingConfirm: null,
        announcement: 'Cancelled. Your current draft was kept unchanged.',
      };

    case 'SELECT_FINDING':
      return {
        ...state,
        selectedFindingId: action.findingId,
      };

    case 'SET_FINDING_ACCEPTANCE': {
      const finding = state.project.findings.find(
        (item) => item.findingId === action.findingId
      );
      if (!finding) {
        return state;
      }
      if (!isAcceptanceEligible(finding)) {
        return {
          ...state,
          announcement: `${finding.findingId} (${finding.subject}) cannot be accepted as a deliverable task.`,
        };
      }

      const existing = state.project.decisions[finding.findingId];
      if (
        action.acceptState === 'Accepted' &&
        !canAcceptDeliverableInUi(finding, existing)
      ) {
        return {
          ...state,
          announcement: `${finding.findingId} (${finding.subject}) must match a supporting client quote before it can be accepted into the checklist.`,
        };
      }

      let nextFindings = state.project.findings;
      let nextOpenDecisions = state.project.openDecisions;
      let activeFinding = finding;

      // If accepting a quote-supported deliverable that was reopened/pending confirmation
      // (e.g. a DEV-07 reply-quoted quantity change), promote it cleanly so screen and
      // checklist agree.
      if (
        action.acceptState === 'Accepted' &&
        (finding.evidenceStatus !== 'Confirmed' ||
          finding.priorSupportedValue !== null)
      ) {
        const cleanedValue = finding.value.replace(
          /\s*\(pending confirmation\)\s*$/i,
          ''
        );
        activeFinding = {
          ...finding,
          value: cleanedValue,
          evidenceStatus: 'Confirmed',
          priorSupportedValue: null,
        };
        nextFindings = state.project.findings.map((item) =>
          item.findingId === finding.findingId ? activeFinding : item
        );
        nextOpenDecisions = state.project.openDecisions.filter(
          (od) =>
            !(
              od.field === 'imageCount' &&
              od.affectedFindingIds.length === 1 &&
              od.affectedFindingIds[0] === finding.findingId
            )
        );
      }

      const nextDecision = {
        findingId: activeFinding.findingId,
        reviewedRevision: activeFinding.findingRevision,
        acceptState: action.acceptState,
        agreementState: existing?.agreementState ?? 'Unverified',
        conflictEvidence: existing?.conflictEvidence ?? [],
        dependencyIds: existing?.dependencyIds ?? [],
      };

      const label =
        action.acceptState === 'Accepted'
          ? 'accepted as a deliverable task'
          : action.acceptState === 'Declined'
            ? 'declined'
            : action.acceptState === 'Deferred'
              ? 'deferred for later review'
              : 'returned to pending review';

      return {
        ...state,
        ...invalidatePendingAi(),
        project: {
          ...state.project,
          draftRevision: state.project.draftRevision + 1,
          findings: nextFindings,
          openDecisions: nextOpenDecisions,
          decisions: {
            ...state.project.decisions,
            [activeFinding.findingId]: nextDecision,
          },
        },
        lastCopyStatus: 'idle',
        announcement: `${activeFinding.findingId} (${activeFinding.subject}) ${label}. Client agreement remains unverified.`,
      };
    }

    case 'ADD_FINDING': {
      const { payload } = action;
      const newId = `F-manual-${state.nextFindingCounter}`;
      // Missing findings never invent quotes; unsourced items cannot be Confirmed.
      const safeEvidence =
        payload.evidenceStatus === 'Missing' || !payload.evidence
          ? []
          : [payload.evidence];
      const safeEvidenceStatus: EvidenceStatus =
        payload.evidenceStatus === 'Confirmed' && safeEvidence.length === 0
          ? 'Unclear'
          : payload.evidenceStatus;

      const newFinding: Finding = {
        findingId: newId,
        findingRevision: 1,
        field: payload.field.trim() || 'scope',
        subject: payload.subject.trim() || 'Untitled item',
        kind: payload.kind,
        value: payload.value.trim(),
        unit: null,
        owner: payload.owner,
        release: payload.release,
        condition: null,
        evidenceStatus: safeEvidenceStatus,
        evidence: safeEvidence,
        priorSupportedValue: null,
      };

      return {
        ...state,
        ...invalidatePendingAi(),
        project: {
          ...state.project,
          draftRevision: state.project.draftRevision + 1,
          findings: [...state.project.findings, newFinding],
          decisions: {
            ...state.project.decisions,
            [newId]: {
              findingId: newId,
              reviewedRevision: 1,
              acceptState: 'Pending',
              agreementState: 'Unverified',
              conflictEvidence: [],
              dependencyIds: [],
            },
          },
        },
        selectedFindingId: newId,
        lastCopyStatus: 'idle',
        nextFindingCounter: state.nextFindingCounter + 1,
        announcement: `Added ${newFinding.subject} to review.`,
      };
    }

    case 'EDIT_FINDING': {
      const { payload } = action;
      const idx = state.project.findings.findIndex(
        (f) => f.findingId === payload.findingId
      );
      if (idx === -1) return state;

      const current = state.project.findings[idx]!;
      const nextRevision = payload.isMaterialChange
        ? current.findingRevision + 1
        : current.findingRevision;

      const nextValue = payload.value.trim();
      const hasNewEvidence =
        payload.evidence !== undefined && payload.evidence.length > 0;
      const candidateEvidence =
        payload.evidenceStatus === 'Missing'
          ? []
          : hasNewEvidence
            ? payload.evidence!
            : current.evidence;
      const supportedByQuote = isEvidenceSupportingValue(
        nextValue,
        candidateEvidence
      );
      // Material or unsupported edits without matching supporting evidence reopen as Unclear (AT08).
      const downgradedToUnclear =
        payload.evidenceStatus === 'Confirmed' &&
        !hasNewEvidence &&
        !supportedByQuote;
      const nextEvidenceStatus: EvidenceStatus =
        (payload.isMaterialChange &&
          !hasNewEvidence &&
          payload.evidenceStatus === 'Confirmed' &&
          !supportedByQuote) ||
        downgradedToUnclear
          ? 'Unclear'
          : payload.isMaterialChange &&
              !hasNewEvidence &&
              payload.evidenceStatus === 'Confirmed' &&
              nextValue !== current.priorSupportedValue &&
              current.evidenceStatus === 'Confirmed'
            ? 'Unclear'
            : payload.evidenceStatus;
      const nextEvidence =
        nextEvidenceStatus === 'Missing' ? [] : candidateEvidence;

      const clearingPriorSupported =
        nextEvidenceStatus === 'Confirmed' && supportedByQuote;

      const updated: Finding = {
        ...current,
        findingRevision: nextRevision,
        subject: payload.subject.trim() || current.subject,
        value: nextValue,
        unit: payload.unit,
        owner: payload.owner,
        release: payload.release,
        condition: payload.condition,
        evidenceStatus: nextEvidenceStatus,
        evidence: nextEvidence,
        priorSupportedValue: clearingPriorSupported
          ? null
          : payload.isMaterialChange
            ? current.priorSupportedValue ?? current.value
            : current.priorSupportedValue,
      };

      const nextFindings = [...state.project.findings];
      nextFindings[idx] = updated;

      const prevDecision = state.project.decisions[current.findingId];
      // Material edits clear acceptance and agreement for ONLY the edited finding.
      // Unrelated decisions stay completely intact.
      const nextDecision = payload.isMaterialChange
        ? {
            findingId: current.findingId,
            reviewedRevision: nextRevision,
            acceptState: 'Pending' as AcceptState,
            agreementState: 'Unverified' as const,
            conflictEvidence: prevDecision?.conflictEvidence ?? [],
            dependencyIds: prevDecision?.dependencyIds ?? [],
          }
        : prevDecision ?? {
            findingId: current.findingId,
            reviewedRevision: nextRevision,
            acceptState: 'Pending' as AcceptState,
            agreementState: 'Unverified' as const,
            conflictEvidence: [],
            dependencyIds: [],
          };

      const nextOpenDecisions = payload.isMaterialChange
        ? state.project.openDecisions.map((od) =>
            od.affectedFindingIds.includes(current.findingId)
              ? {
                  ...od,
                  affectedFindingRevisions: {
                    ...od.affectedFindingRevisions,
                    [current.findingId]: nextRevision,
                  },
                }
              : od
          )
        : state.project.openDecisions;

      return {
        ...state,
        ...invalidatePendingAi(),
        project: {
          ...state.project,
          draftRevision: state.project.draftRevision + 1,
          findings: nextFindings,
          openDecisions: nextOpenDecisions,
          decisions: {
            ...state.project.decisions,
            [current.findingId]: nextDecision,
          },
        },
        lastCopyStatus: 'idle',
        announcement: payload.isMaterialChange
          ? `Updated ${updated.subject} and reopened it for review.`
          : `Updated ${updated.subject}.`,
      };
    }

    case 'RELINK_EVIDENCE': {
      const idx = state.project.findings.findIndex(
        (f) => f.findingId === action.findingId
      );
      if (idx === -1) return state;

      const current = state.project.findings[idx]!;
      if (current.evidenceStatus === 'Missing' && action.evidence !== null) {
        return state;
      }

      // Verify exact substring matches parent activeRequest or reply if provided.
      if (action.evidence) {
        const parent =
          state.project.activeRequest?.sourceId === action.evidence.sourceId
            ? state.project.activeRequest
            : state.project.reply?.sourceId === action.evidence.sourceId
              ? state.project.reply
              : null;
        if (
          parent &&
          parent.originalText.slice(action.evidence.start, action.evidence.end) !==
            action.evidence.quote
        ) {
          return {
            ...state,
            announcement: 'Evidence link rejected because the selected phrase does not match the original text.',
          };
        }
      }

      const nextFindings = [...state.project.findings];
      nextFindings[idx] = {
        ...current,
        evidence: action.evidence ? [action.evidence] : [],
      };

      return {
        ...state,
        ...invalidatePendingAi(),
        project: {
          ...state.project,
          draftRevision: state.project.draftRevision + 1,
          findings: nextFindings,
        },
        lastCopyStatus: 'idle',
        announcement: `Updated evidence link for ${current.subject}.`,
      };
    }

    case 'RECORD_BRIEF_COPY_SUCCESS': {
      // Reject late clipboard completions targeting an older draft or different project.
      if (
        action.projectId !== state.project.projectId ||
        action.draftRevision !== state.project.draftRevision
      ) {
        return {
          ...state,
          lastCopyStatus: 'stale',
          announcement:
            'A previous copy finished after your draft changed, so the current draft was not marked copied.',
        };
      }
      const snap = buildSnapshot(state, action.exactText, action.copyMethod);
      return {
        ...state,
        project: {
          ...state.project,
          lastCopy: snap,
        },
        lastCopyToken: action.requestToken,
        lastCopyStatus: 'copied',
        nextSnapshotCounter: state.nextSnapshotCounter + 1,
        announcement: 'Brief copied to your clipboard.',
      };
    }

    case 'SET_COPY_STATUS':
      return {
        ...state,
        lastCopyStatus: action.status,
      };

    case 'SET_PRIVATE_NOTE':
      // Private notes never alter draftRevision, acceptance, snapshots, or AI payloads (DEV-09).
      return {
        ...state,
        privateNotes: action.text,
      };

    case 'SET_REPLY_TEXT':
      return {
        ...state,
        replyText: action.text,
      };

    case 'SUBMIT_REPLY': {
      const prevReply = state.project.reply;
      if (prevReply?.originalText === state.replyText && state.replyChanges.length) {
        return { ...state, announcement: 'This reply is already compared. Your decisions are unchanged.' };
      }
      const replySource: Source = {
        sourceId: `${state.project.projectId}-reply`,
        kind: 'reply',
        sourceRevision: (prevReply?.sourceRevision ?? 0) + 1,
        originalText: state.replyText,
      };

      const isStaleReplyEvidence = (ev: Evidence): boolean =>
        prevReply !== null &&
        ev.sourceId === prevReply.sourceId &&
        ev.sourceRevision !== replySource.sourceRevision;

      // Replace prior reply clauses when superseding rev N -> rev N+1 so recovery validation stays consistent.
      const retainedClauses = prevReply
        ? state.project.clauses.filter((c) => c.sourceId !== prevReply.sourceId)
        : state.project.clauses;
      const nextClauses = action.clauses
        ? [...retainedClauses, ...action.clauses]
        : retainedClauses;

      const candidateFindings: Finding[] = [...state.project.findings];
      const mergedDecisions: Record<string, typeof state.project.decisions[string]> = {
        ...state.project.decisions,
      };
      const reopenedIds = new Set<string>(action.invalidatedFindingIds ?? []);

      if (action.updatedFindings) {
        for (const uf of action.updatedFindings) {
          const existingIdx = candidateFindings.findIndex(
            (f) => f.findingId === uf.findingId
          );
          if (existingIdx !== -1) {
            candidateFindings[existingIdx] = uf;
          } else {
            candidateFindings.push(uf);
          }
          reopenedIds.add(uf.findingId);
        }
      }

      if (action.newFindings) {
        for (const nf of action.newFindings) {
          if (!candidateFindings.some((f) => f.findingId === nf.findingId)) {
            candidateFindings.push(nf);
            mergedDecisions[nf.findingId] = {
              findingId: nf.findingId,
              reviewedRevision: nf.findingRevision,
              acceptState: 'Pending',
              agreementState: 'Unverified',
              conflictEvidence: [],
              dependencyIds: [],
            };
          }
        }
      }

      // Strip evidence from any superseded reply revision; drop reply-only findings with no remaining evidence.
      const mergedFindings: Finding[] = [];
      const supersededReplyFindingIds = new Set<string>();
      for (const finding of candidateFindings) {
        const hadStaleReplyEvidence = finding.evidence.some(isStaleReplyEvidence);
        const remainingEvidence = hadStaleReplyEvidence
          ? finding.evidence.filter((ev) => !isStaleReplyEvidence(ev))
          : finding.evidence;
        if (hadStaleReplyEvidence && remainingEvidence.length === 0) {
          supersededReplyFindingIds.add(finding.findingId);
          delete mergedDecisions[finding.findingId];
          continue;
        }
        const cleanedFinding = hadStaleReplyEvidence
          ? {
              ...finding,
              evidence: remainingEvidence,
            }
          : finding;
        mergedFindings.push(cleanedFinding);
      }

      const liveFindingById = new Map(
        mergedFindings.map((f) => [f.findingId, f])
      );

      for (const findingId of reopenedIds) {
        const liveFinding = liveFindingById.get(findingId);
        if (!liveFinding) continue;
        const prevDecision = mergedDecisions[findingId];
        mergedDecisions[findingId] = {
          findingId,
          reviewedRevision: liveFinding.findingRevision,
          acceptState: 'Pending',
          agreementState: 'Unverified',
          conflictEvidence: prevDecision?.conflictEvidence ?? [],
          dependencyIds: prevDecision?.dependencyIds ?? [],
        };
      }

      const nextDecisions: Record<string, typeof state.project.decisions[string]> = {};
      for (const [key, decision] of Object.entries(mergedDecisions)) {
        if (!liveFindingById.has(key)) continue;
        nextDecisions[key] = {
          ...decision,
          conflictEvidence: prevReply
            ? decision.conflictEvidence.filter((ev) => !isStaleReplyEvidence(ev))
            : decision.conflictEvidence,
          dependencyIds: decision.dependencyIds.filter((depId) =>
            liveFindingById.has(depId)
          ),
        };
      }

      const sourceOpenDecisions =
        action.openDecisions ?? state.project.openDecisions;
      const nextOpenDecisions: OpenDecision[] = [];
      for (const od of sourceOpenDecisions) {
        const filteredIds = od.affectedFindingIds.filter((id) =>
          liveFindingById.has(id)
        );
        if (od.affectedFindingIds.length > 0 && filteredIds.length === 0) {
          continue;
        }
        const nextRevisions: Record<string, number> = {};
        for (const id of filteredIds) {
          const liveFinding = liveFindingById.get(id)!;
          const rawRev = od.affectedFindingRevisions[id] ?? liveFinding.findingRevision;
          nextRevisions[id] = Math.min(rawRev, liveFinding.findingRevision);
        }
        nextOpenDecisions.push({
          ...od,
          affectedFindingIds: filteredIds,
          affectedFindingRevisions: nextRevisions,
        });
      }

      // An open pair is not eligible for acceptance until the user picks a side.
      for (const d of nextOpenDecisions) {
        if (!d.hasConflict || d.affectedFindingIds.length !== 2) continue;
        const conflict = action.changes?.find(c => c.kind === 'conflict' && c.evidence &&
          c.linkedFindingId && d.affectedFindingIds.includes(c.linkedFindingId) && c.field === d.field);
        if (!conflict?.evidence) continue;
        for (const id of d.affectedFindingIds) {
          const prev = nextDecisions[id];
          if (prev) nextDecisions[id] = {...prev, acceptState: 'Pending', agreementState: 'Unverified',
            conflictEvidence: [...prev.conflictEvidence, conflict.evidence]};
        }
      }
      const nextOpenDecisionIds = new Set(
        nextOpenDecisions.map((d) => d.decisionId)
      );
      const nextQuestions = state.project.questions.filter((q) =>
        q.affectedDecisionIds.every((id) => nextOpenDecisionIds.has(id))
      );

      return {
        ...state,
        ...invalidatePendingAi(),
        project: {
          ...state.project,
          draftRevision: state.project.draftRevision + 1,
          reply: replySource,
          clauses: nextClauses,
          findings: mergedFindings,
          openDecisions: nextOpenDecisions,
          decisions: nextDecisions,
          questions: nextQuestions,
        },
        selectedFindingId:
          state.selectedFindingId &&
          supersededReplyFindingIds.has(state.selectedFindingId)
            ? null
            : state.selectedFindingId,
        replyChanges: (action.changes ?? []).map(row => row.linkedFindingId && !liveFindingById.has(row.linkedFindingId)
          ? {...row, linkedFindingId:null} : row),
        lastCopyStatus: 'idle',
        announcement:
          'Client reply saved for comparison. Existing accepted work was preserved.',
      };
    }

    case 'ADD_MANUAL_REPLY_CHANGE':
      return {
        ...state,
        replyChanges: [...state.replyChanges, action.item],
        announcement: `Added ${action.item.subject} to reply comparison.`,
      };

    case 'SET_REPLY_CHANGE_RESOLUTION': {
      const row = state.replyChanges.find(c => c.changeId === action.changeId);
      if (!row || row.resolution === 'resolved') return state;
      const applied = action.choice ? applyReplyChoice(state.project, row, action.choice) : null;
      if (action.choice && (!applied || state.replyText !== state.project.reply?.originalText))
        return { ...state, announcement: 'The source changed. Compare the latest reply and review its evidence first.' };
      if (!applied && action.resolution === 'resolved' && row.kind === 'conflict' && row.evidence)
        return { ...state, announcement: 'Review the conflicting source details first.' };
      return {
        ...state,
        ...(applied ? { ...invalidatePendingAi(), project: applied.project, lastCopyStatus: 'idle' as const,
          selectedFindingId: applied.replacement.findingId } : {}),
        replyChanges: state.replyChanges.map(item => item === row
          ? { ...row, resolution: action.resolution, ...(applied ? { choice: action.choice,
              linkedFindingId: applied.replacement.findingId } : {}) }
          : applied?.removed && item.linkedFindingId === applied.removed ? {...item, linkedFindingId: null} : item),
        announcement: applied ? 'Updated the draft and questions. Review any proposed work before accepting it.'
          : action.resolution === 'resolved' ? 'Marked for your records. The draft has not changed.' : 'Change deferred.',
      };
    }

    case 'SET_MASKED_PREVIEW_TEXT':
      return {
        ...state,
        maskedPreviewText: action.text,
        maskRevision: state.maskRevision + 1,
        // Changing masked text always resets consent (contract section 6).
        apiConsentGranted: false,
      };

    case 'SET_API_CONSENT':
      if (!action.granted) {
        return {
          ...state,
          apiConsentGranted: false,
          activeAiRequest: null,
          pendingSuggestions: [],
          apiStatus: state.apiStatus === 'pending' ? 'idle' : state.apiStatus,
        };
      }
      return {
        ...state,
        apiConsentGranted: true,
      };

    case 'START_API_REQUEST': {
      if (!state.apiConsentGranted || !state.project.activeRequest) {
        return state;
      }
      const reqId = `req-${state.nextRequestCounter}`;
      const targetFindingRevisions: Record<string, number> = {};
      for (const f of state.project.findings) {
        targetFindingRevisions[f.findingId] = f.findingRevision;
      }
      const aiRequest: AiRequest = {
        requestId: reqId,
        projectId: state.project.projectId,
        draftRevision: state.project.draftRevision,
        sourceRevisions: {
          [state.project.activeRequest.sourceId]:
            state.project.activeRequest.sourceRevision,
        },
        maskRevision: state.maskRevision,
        permittedClauseIds: action.permittedClauseIds,
        targetFindingRevisions,
        permissionState: 'granted',
      };
      return {
        ...state,
        activeAiRequest: aiRequest,
        apiStatus: 'pending',
        nextRequestCounter: state.nextRequestCounter + 1,
      };
    }

    case 'SET_API_STATUS':
      return {
        ...state,
        apiStatus: action.status,
      };

    case 'RECEIVE_API_SUGGESTIONS': {
      // Strict DEV-10 stale & consent guard: require active granted consent/permission and matching session, draft, source (request or reply), and mask revision.
      const activeReq = state.activeAiRequest;
      const reqSource = state.project.activeRequest;
      const replySource = state.project.reply;
      const matchesSourceRevision =
        activeReq !== null &&
        ((reqSource !== null &&
          activeReq.sourceRevisions[reqSource.sourceId] ===
            reqSource.sourceRevision &&
          action.sourceRevision === reqSource.sourceRevision) ||
          (replySource !== null &&
            activeReq.sourceRevisions[replySource.sourceId] ===
              replySource.sourceRevision &&
            action.sourceRevision === replySource.sourceRevision));
      if (
        !state.apiConsentGranted ||
        !activeReq ||
        activeReq.permissionState !== 'granted' ||
        activeReq.requestId !== action.requestId ||
        action.projectId !== state.project.projectId ||
        action.draftRevision !== state.project.draftRevision ||
        !matchesSourceRevision ||
        action.maskRevision !== state.maskRevision
      ) {
        return {
          ...state,
          announcement: 'Ignored an outdated suggestion because your draft changed.',
        };
      }
      return {
        ...state,
        activeAiRequest: null,
        apiStatus: 'idle',
        pendingSuggestions: action.suggestions,
        announcement:
          action.suggestions.length > 0
            ? 'Received optional suggestions for your review. No accepted work was changed.'
            : 'No additional suggestions returned.',
      };
    }

    case 'DISMISS_SUGGESTION':
      return {
        ...state,
        pendingSuggestions: state.pendingSuggestions.filter(
          (s) => s.suggestionId !== action.suggestionId
        ),
        dismissedSuggestionIds: [
          ...state.dismissedSuggestionIds,
          action.suggestionId,
        ],
      };

    case 'CANCEL_API_REQUEST':
      return {
        ...state,
        activeAiRequest: null,
        apiConsentGranted: false,
        apiStatus: state.apiStatus === 'unavailable' ? 'unavailable' : 'idle',
        announcement: 'Optional review cancelled.',
      };

    case 'APPLY_VALIDATED_IMPORT': {
      // Never restore consent, pending requests, private notes, mask maps, or secrets.
      const {replyChanges: restored = [], ...imported} = action.project;
      const nextFindingCounter = nextCounterAfterIds(
        state.nextFindingCounter,
        imported.findings.map((f) => f.findingId),
        /^F-manual-(\d+)$/
      );
      const nextSnapshotCounter = nextCounterAfterIds(
        state.nextSnapshotCounter,
        [imported.lastCopy?.snapshotId, imported.sentCopy?.snapshotId],
        /^snap-(\d+)$/
      );
      const hasImportedOpenDecisions = imported.openDecisions.length > 0;
      const nextQuestionDecisions = hasImportedOpenDecisions
        ? toQuestionDecisions({
            openDecisions: imported.openDecisions,
            findings: imported.findings,
          })
        : [];
      const nextQuestionState = hasImportedOpenDecisions
        ? reconcileProjectQuestionState({
            openDecisions: toQuestionOpenDecisions({
              openDecisions: imported.openDecisions,
              findings: imported.findings,
            }),
            existingQuestions: imported.questions,
            draftRevision: imported.draftRevision,
          })
        : null;
      const nextProject: Project = nextQuestionState
        ? {
            ...imported,
            questions: toSharedQuestions(nextQuestionState),
          }
        : imported;

      return {
        ...state,
        ...invalidatePendingAi(),
        project: nextProject,
        draftText: imported.activeRequest?.originalText ?? '',
        replyText: imported.reply?.originalText ?? '',
        nextRequestCounter: state.nextRequestCounter + 1,
        privateNotes: '',
        maskedPreviewText: '',
        replyChanges: restored,
        questionState: nextQuestionState,
        questionDecisions: nextQuestionDecisions,
        lastCopyStatus: 'idle',
        lastCopyToken: null,
        nextFindingCounter,
        nextSnapshotCounter,
        analysisMode: imported.activeRequest
          ? imported.activeRequest.sourceId === SAMPLE_SOURCE.sourceId
            ? 'sample_fixture'
            : 'unanalysed_live_input'
          : 'empty',
        announcement:
          'Imported saved project. Please review decisions and grant fresh permissions if needed.',
      };
    }

    case 'APPLY_BRIEF_REVIEW': {
      const p = state.project;
      if (p !== action.base || !p.activeRequest || p.activeRequest.originalText !== state.draftText ||
          !action.rows.length || p.reply || state.replyText) return state;
      const fresh = canRefineInitialDraft(state);
      const protectedIds = new Set(p.openDecisions.filter(d => d.hasConflict).flatMap(d => d.affectedFindingIds));
      const kept = p.findings.filter(f => !fresh || f.kind === 'exclusion' || protectedIds.has(f.findingId) ||
        action.keep.includes(f.findingId));
      const keepIds = new Set(kept.map(f => f.findingId));
      const incoming = action.rows.map(r => r.finding);
      if (incoming.some(f => p.findings.some(old => old.findingId === f.findingId))) return state;
      const findings = [...kept, ...incoming];
      const openDecisions = [
        ...p.openDecisions.filter(d => d.affectedFindingIds.every(id => keepIds.has(id))),
        ...action.rows.flatMap(row => row.decision ? [row.decision] : []),
      ];
      const decisions = Object.fromEntries(findings.map(f => [f.findingId, p.decisions[f.findingId] ?? {
        findingId:f.findingId, reviewedRevision:f.findingRevision, acceptState:'Pending' as const,
        agreementState:'Unverified' as const, dependencyIds:[], conflictEvidence:[],
      }]));
      const draftRevision = p.draftRevision + 1;
      const questionDecisions = toQuestionDecisions({findings,openDecisions});
      const questionState = fresh || !state.questionState
        ? createQuestionState(questionDecisions,draftRevision)
        : reduceQuestionSelection(state.questionState,{type:'decisionsChanged',decisions:questionDecisions,draftRevision});
      return {...state, ...invalidatePendingAi(), initialAnalysis:undefined,
        project:{...p, findings, decisions, openDecisions, draftRevision, questions:toSharedQuestions(questionState)},
        questionDecisions, questionState, selectedFindingId:incoming[0]!.findingId,
        lastCopyStatus:'idle', announcement:'Applied reviewed items. Check the brief and questions before copying.'};
    }

    case 'APPLY_ANALYSIS_RESULT': {
      const nextDecisions: Record<string, typeof state.project.decisions[string]> = {};
      for (const finding of action.findings) {
        const existing = state.project.decisions[finding.findingId];
        nextDecisions[finding.findingId] = existing ?? {
          findingId: finding.findingId,
          reviewedRevision: finding.findingRevision,
          acceptState: 'Pending',
          agreementState: 'Unverified',
          conflictEvidence: action.openDecisions.filter(d => d.hasConflict &&
              d.affectedFindingIds.includes(finding.findingId))
            .flatMap(d => action.findings.filter(f => f !== finding && d.affectedFindingIds.includes(f.findingId))
              .flatMap(f => f.evidence)),
          dependencyIds: [],
        };
      }
      return {
        ...state,
        project: {
          ...state.project,
          clauses: action.clauses,
          findings: action.findings,
          openDecisions: action.openDecisions,
          decisions: nextDecisions,
        },
        initialAnalysis: action.findings,
        selectedFindingId: action.findings[0]?.findingId ?? null,
      };
    }

    case 'SET_QUESTIONS':
      return {
        ...state,
        project: {
          ...state.project,
          questions: action.questions,
        },
      };

    case 'SYNC_QUESTION_DECISIONS': {
      const nextQState =
        action.resetMode || !state.questionState
          ? createQuestionState(action.decisions, state.project.draftRevision)
          : reduceQuestionSelection(state.questionState, {
              type: 'decisionsChanged',
              draftRevision: state.project.draftRevision,
              decisions: action.decisions,
            });
      return {
        ...state,
        questionState: nextQState,
        questionDecisions: action.decisions,
        project: {
          ...state.project,
          questions: toSharedQuestions(nextQState),
        },
      };
    }

    case 'QUESTION_PANEL_EVENT': {
      const { event } = action;
      if (event.type === 'focusFinding') {
        return {
          ...state,
          selectedFindingId: event.findingId,
          announcement: `Focused ${event.findingId} in review.`,
        };
      }
      if (!state.questionState) {
        return state;
      }
      const nextQState = reduceQuestionSelection(state.questionState, event);
      return {
        ...state,
        questionState: nextQState,
        project: {
          ...state.project,
          questions: toSharedQuestions(nextQState),
        },
      };
    }

    case 'TOGGLE_QUESTION_SELECTED': {
      const target = state.project.questions.find(
        (q) => q.questionId === action.questionId
      );
      if (!target) {
        return state;
      }
      if (!target.selected) {
        const selectedCount = state.project.questions.filter(
          (q) => q.selected
        ).length;
        if (selectedCount >= 3) {
          return {
            ...state,
            announcement:
              'You can select at most 3 questions. Remove one before adding another.',
          };
        }
      }
      return {
        ...state,
        project: {
          ...state.project,
          questions: state.project.questions.map((q) =>
            q.questionId === action.questionId
              ? { ...q, selected: !q.selected }
              : q
          ),
        },
      };
    }

    case 'EDIT_QUESTION_WORDING':
      return {
        ...state,
        project: {
          ...state.project,
          questions: state.project.questions.map((q) =>
            q.questionId === action.questionId
              ? {
                  ...q,
                  wording: action.wording,
                  reviewedRevision: state.project.draftRevision,
                }
              : q
          ),
        },
      };

    case 'SWAP_QUESTIONS':
      return {
        ...state,
        project: {
          ...state.project,
          questions: state.project.questions.map((q) => {
            if (q.questionId === action.dropId) {
              return { ...q, selected: false };
            }
            if (q.questionId === action.pickId) {
              return { ...q, selected: true };
            }
            return q;
          }),
        },
      };

    case 'CLEAR_ANNOUNCEMENT':
      return {
        ...state,
        announcement: '',
      };

    default:
      return state;
  }
}
