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
  createQuestionState,
  reduceQuestionSelection,
  type QuestionState,
} from '../../questions/questionSelection';
import type { QuestionDecision } from '../../questions/rankQuestions';
import type { QuestionPanelEvent } from '../../questions/QuestionPanel';
import { toSharedQuestions } from '../integration/liveAdapters';

export type AppView = 'landing' | 'workspace';

export type ValidationErrorCode = 'BLANK_INPUT' | 'TOO_LONG';

export interface ValidationError {
  readonly code: ValidationErrorCode;
  readonly message: string;
}

export type PendingConfirmAction =
  | { readonly kind: 'load_example' }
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
  readonly activeView: AppView;
  readonly project: Project;
  /** Controlled state for Kalpak's QuestionPanel (UI6). */
  readonly questionState: QuestionState | null;
  readonly questionDecisions: readonly QuestionDecision[];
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
  | { readonly type: 'NAVIGATE_VIEW'; readonly view: AppView }
  | { readonly type: 'SET_DRAFT_TEXT'; readonly text: string }
  | { readonly type: 'REVIEW_INPUT' }
  | { readonly type: 'REQUEST_LOAD_EXAMPLE'; readonly openWorkspace?: boolean }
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
    }
  | { readonly type: 'ADD_MANUAL_REPLY_CHANGE'; readonly item: ReplyChangeItem }
  | {
      readonly type: 'SET_REPLY_CHANGE_RESOLUTION';
      readonly changeId: string;
      readonly resolution: 'open' | 'resolved' | 'deferred';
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
      readonly decisions: readonly QuestionDecision[];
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
    maskRevision: 0,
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

function applySampleFixture(state: AppState, openWorkspace: boolean): AppState {
  const nextCounter = state.projectCounter + 1;
  const nextProject: Project = {
    projectId: `proj-${nextCounter}`,
    draftRevision: 1,
    activeRequest: SAMPLE_SOURCE,
    clauses: SAMPLE_CLAUSES,
    reply: null,
    findings: UI1_SAMPLE_FINDINGS,
    openDecisions: [],
    decisions: createInitialSampleDecisions(),
    questions: [],
    lastCopy: null,
    sentCopy: null,
  };

  return {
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
    announcement:
      'Loaded the fictional sample request with documented UI1 fixtures F01, F03 and F04. This is sample data, not live analysis.',
  };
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
          findings: [],
          openDecisions: [],
          decisions: {},
          questions: [],
        },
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
          pendingConfirm: { kind: 'load_example' },
        };
      }

      return applySampleFixture(state, openWorkspace);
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
        return applySampleFixture(state, true);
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
      const nextDecision = {
        findingId: finding.findingId,
        reviewedRevision: finding.findingRevision,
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
          decisions: {
            ...state.project.decisions,
            [finding.findingId]: nextDecision,
          },
        },
        lastCopyStatus: 'idle',
        announcement: `${finding.findingId} (${finding.subject}) ${label}. Client agreement remains unverified.`,
      };
    }

    case 'ADD_FINDING': {
      const { payload } = action;
      const newId = `F-manual-${state.nextFindingCounter}`;
      // Missing findings never invent quotes.
      const safeEvidence =
        payload.evidenceStatus === 'Missing' || !payload.evidence
          ? []
          : [payload.evidence];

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
        evidenceStatus: payload.evidenceStatus,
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

      const updated: Finding = {
        ...current,
        findingRevision: nextRevision,
        subject: payload.subject.trim() || current.subject,
        value: payload.value.trim(),
        unit: payload.unit,
        owner: payload.owner,
        release: payload.release,
        condition: payload.condition,
        evidenceStatus: payload.evidenceStatus,
        evidence:
          payload.evidenceStatus === 'Missing' ? [] : current.evidence,
        priorSupportedValue: payload.isMaterialChange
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

      return {
        ...state,
        ...invalidatePendingAi(),
        project: {
          ...state.project,
          draftRevision: state.project.draftRevision + 1,
          findings: nextFindings,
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
      const replySource: Source = {
        sourceId: `${state.project.projectId}-reply`,
        kind: 'reply',
        sourceRevision: (state.project.reply?.sourceRevision ?? 0) + 1,
        originalText: state.replyText,
      };

      const mergedFindings = [...state.project.findings];
      const mergedDecisions = { ...state.project.decisions };
      if (action.newFindings) {
        for (const nf of action.newFindings) {
          if (!mergedFindings.some((f) => f.findingId === nf.findingId)) {
            mergedFindings.push(nf);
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

      return {
        ...state,
        ...invalidatePendingAi(),
        project: {
          ...state.project,
          draftRevision: state.project.draftRevision + 1,
          reply: replySource,
          clauses: action.clauses
            ? [...state.project.clauses, ...action.clauses]
            : state.project.clauses,
          findings: mergedFindings,
          decisions: mergedDecisions,
        },
        replyChanges: action.changes ?? [],
        lastCopyStatus: 'idle',
        announcement: 'Client reply saved for comparison. Existing accepted work was preserved.',
      };
    }

    case 'ADD_MANUAL_REPLY_CHANGE':
      return {
        ...state,
        replyChanges: [...state.replyChanges, action.item],
        announcement: `Added ${action.item.subject} to reply comparison.`,
      };

    case 'SET_REPLY_CHANGE_RESOLUTION':
      return {
        ...state,
        replyChanges: state.replyChanges.map((item) =>
          item.changeId === action.changeId
            ? { ...item, resolution: action.resolution }
            : item
        ),
        announcement: `Marked change as ${action.resolution}.`,
      };

    case 'SET_MASKED_PREVIEW_TEXT':
      return {
        ...state,
        maskedPreviewText: action.text,
        maskRevision: state.maskRevision + 1,
        // Changing masked text always resets consent (contract section 6).
        apiConsentGranted: false,
      };

    case 'SET_API_CONSENT':
      return {
        ...state,
        apiConsentGranted: action.granted,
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
      // Strict DEV-10 stale response guard: reject mismatched session, draft, source, or mask revision.
      const activeReq = state.activeAiRequest;
      const activeSrcRev = state.project.activeRequest?.sourceRevision;
      if (
        !activeReq ||
        activeReq.requestId !== action.requestId ||
        action.projectId !== state.project.projectId ||
        action.draftRevision !== state.project.draftRevision ||
        action.sourceRevision !== activeSrcRev ||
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
      return {
        ...state,
        ...invalidatePendingAi(),
        project: action.project,
        draftText: action.project.activeRequest?.originalText ?? '',
        replyText: action.project.reply?.originalText ?? '',
        privateNotes: '',
        maskedPreviewText: '',
        replyChanges: [],
        questionState: null,
        questionDecisions: [],
        lastCopyStatus: 'idle',
        lastCopyToken: null,
        analysisMode: action.project.activeRequest
          ? action.project.findings.length > 0
            ? 'sample_fixture'
            : 'unanalysed_live_input'
          : 'empty',
        announcement: 'Imported saved project. Please review decisions and grant fresh permissions if needed.',
      };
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
          conflictEvidence: [],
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

    case 'TOGGLE_QUESTION_SELECTED':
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
