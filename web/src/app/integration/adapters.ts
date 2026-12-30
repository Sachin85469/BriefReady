/**
 * Integration boundary interfaces for UI6 team wiring.
 * Zero teammate business logic is duplicated here.
 * Default runtime adapters are explicitly marked unavailable until
 * Sachin, Kalpak, and Mansi supply their verified modules.
 */
import type {
  AiRequest,
  Clause,
  Finding,
  OpenDecision,
  OutputBundle,
  Project,
  Question,
  ReplyChangeItem,
  Source,
  SuggestedFinding,
} from '../../contracts';

export interface AnalysisAdapter {
  readonly available: boolean;
  analyzeRequest(source: Source): {
    readonly clauses: readonly Clause[];
    readonly findings: readonly Finding[];
    readonly openDecisions: readonly OpenDecision[];
  };
  compareReply(params: {
    readonly sentSnapshot: Project['sentCopy'];
    readonly currentProject: Project;
    readonly reply: Source;
  }): {
    readonly clauses: readonly Clause[];
    readonly changes: readonly ReplyChangeItem[];
    readonly findings: readonly Finding[];
    readonly openDecisions?: readonly OpenDecision[];
    readonly updatedFindings?: readonly Finding[];
    readonly invalidatedFindingIds?: readonly string[];
  };
  validateSuggestion(params: {
    readonly activeProject: Project;
    readonly request: AiRequest;
    readonly suggestion: SuggestedFinding;
    readonly maskedText: string;
  }): boolean;
}

export interface QuestionPanelActions {
  readonly onToggleSelect: (questionId: string) => void;
  readonly onEditWording: (questionId: string, wording: string) => void;
  readonly onSwap: (dropId: string, pickId: string) => void;
  readonly onFocusFinding: (findingId: string) => void;
}

export interface QuestionsAdapter {
  readonly available: boolean;
  reconcileQuestions(params: {
    readonly openDecisions: readonly OpenDecision[];
    readonly existingQuestions: readonly Question[];
    readonly draftRevision: number;
  }): readonly Question[];
}

export interface OutputsAdapter {
  readonly available: boolean;
  formatAll(params: {
    readonly project: Project;
    readonly selectedQuestions: readonly Question[];
  }): OutputBundle | null;
}

export interface RecoveryImportResult {
  readonly ok: boolean;
  readonly project?: Project;
  readonly error?: string;
}

export interface RecoveryAdapter {
  readonly available: boolean;
  /** Must exclude private notes, ranking reasons, mask maps, secrets, consent, and pending calls. */
  serializePublicProject(project: Project): string;
  validateAndParseImport(rawJson: string): RecoveryImportResult;
}

export interface ReviewApiAdapter {
  readonly available: boolean;
  submitBrief?(request: AiRequest, passages: readonly string[], signal: AbortSignal): Promise<{
    readonly status: 'ok' | 'timeout' | 'rate_limited' | 'unavailable' | 'refused' | 'error';
    readonly suggestions: readonly unknown[];
    readonly rejected?: number;
  }>;
  checkReadiness(): Promise<boolean>;
  submitMaskedReview(request: AiRequest, maskedText: string, signal?: AbortSignal): Promise<{
    readonly status: 'ok' | 'timeout' | 'rate_limited' | 'unavailable' | 'refused' | 'error';
    readonly suggestions: readonly SuggestedFinding[];
    readonly rejected?: number;
  }>;
}

export interface TeamAdapters {
  readonly analysis: AnalysisAdapter;
  readonly questions: QuestionsAdapter;
  readonly outputs: OutputsAdapter;
  readonly recovery: RecoveryAdapter;
  readonly reviewApi: ReviewApiAdapter;
}

/**
 * Default local-only registry when teammate modules are not yet present.
 * Every missing capability reports available: false cleanly — no fake production logic.
 */
export const UNAVAILABLE_TEAM_ADAPTERS: TeamAdapters = {
  analysis: {
    available: false,
    analyzeRequest: () => ({ clauses: [], findings: [], openDecisions: [] }),
    compareReply: () => ({ clauses: [], changes: [], findings: [] }),
    validateSuggestion: () => false,
  },
  questions: {
    available: false,
    reconcileQuestions: ({ existingQuestions }) => existingQuestions,
  },
  outputs: {
    available: false,
    formatAll: () => null,
  },
  recovery: {
    available: false,
    serializePublicProject: () => '',
    validateAndParseImport: () => ({
      ok: false,
      error: 'Recovery validator is not connected.',
    }),
  },
  reviewApi: {
    available: false,
    checkReadiness: async () => false,
    submitMaskedReview: async () => ({ status: 'error', suggestions: [] }),
  },
};
