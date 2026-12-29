/**
 * S6 integration adapter exposing Sachin's verified browser-side analysis
 * modules behind Khushi's `AnalysisAdapter` boundary.
 *
 * Pure pass-through: zero duplicated logic, zero input mutation, zero
 * network/API calls, and zero client prose or question ranking.
 */

import type { AnalysisAdapter } from '../app/integration/adapters';
import { analyzeRequest } from './extractors';
import { compareReply } from './replyCompare';
import { validateSuggestion } from './suggestionValidator';

/**
 * Creates a live browser-side `AnalysisAdapter` backed by the deterministic
 * S1–S5 modules under `web/src/analysis/`.
 */
export function createAnalysisAdapter(): AnalysisAdapter {
  return {
    available: true,
    analyzeRequest(source) {
      const { clauses, findings, openDecisions } = analyzeRequest(source);
      return { clauses, findings, openDecisions };
    },
    compareReply(params) {
      const {
        clauses,
        changes,
        findings,
        openDecisions,
        updatedFindings,
        invalidatedFindingIds,
      } = compareReply(params);
      return {
        clauses,
        changes,
        findings,
        openDecisions,
        updatedFindings,
        invalidatedFindingIds,
      };
    },
    validateSuggestion(params) {
      return validateSuggestion(params);
    },
  };
}

/**
 * Default singleton `AnalysisAdapter` instance for UI wiring.
 */
export const analysisAdapter: AnalysisAdapter = createAnalysisAdapter();
