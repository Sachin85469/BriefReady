/**
 * Live UI6 integration registry connecting:
 * - Sachin's browser analysis engine (`web/src/analysis/`)
 * - Kalpak's question ranking, selection state & adapter (`web/src/questions/`)
 * - Mansi's plain-text output formatters (`web/src/outputs/`)
 * - Mansi's validated project recovery module (`web/src/recovery/`)
 *
 * A configured API URL enables an explicitly requested, masked second opinion.
 * Zero teammate business logic is duplicated here.
 */

import { browserReview } from './reviewApi';
import type { Finding, Question, ReplyChangeItem } from '../../contracts';
import { analysisAdapter } from '../../analysis/adapter';
import { canonicalizeFieldName, isQuestionField } from '../../analysis/types';
import { outputsAdapter } from '../../outputs/adapter';
import {
  getReviewedSelection,
  markReplyDecisions,
  questionsAdapter,
  reconcileProjectQuestionState,
  toProjectQuestions,
  toQuestionDecisions as adaptQuestionDecisions,
  type QuestionOpenDecision,
} from '../../questions/adapter';
import type { QuestionState } from '../../questions/questionSelection';
import type { QuestionDecisionInput } from '../../questions/rankQuestions';
import { recoveryAdapter } from '../../recovery/adapter';
import { UNAVAILABLE_TEAM_ADAPTERS, type TeamAdapters } from './adapters';

export {
  getReviewedSelection,
  markReplyDecisions,
  questionsAdapter,
  reconcileProjectQuestionState,
  type QuestionOpenDecision,
};

/**
 * Enriches OpenDecision[] with reply-conflict, threatened-commitment, and
 * revision metadata (plus unresolved replyChange fallbacks) before delegating
 * conversion to Kalpak's `questions/adapter.ts`.
 */
export function toQuestionOpenDecisions(params: {
  readonly openDecisions: readonly QuestionOpenDecision[];
  readonly findings: readonly Finding[];
  readonly replyChanges?: readonly ReplyChangeItem[];
  readonly decisionRevision?: number | null;
  readonly previousOpenDecisions?: readonly QuestionOpenDecision[];
}): QuestionOpenDecision[] {
  const {
    openDecisions,
    findings,
    replyChanges = [],
    decisionRevision = null,
    previousOpenDecisions,
  } = params;
  const enriched: QuestionOpenDecision[] = [];
  const seenKeys = new Set<string>();
  const seenFieldSubjects = new Set<string>();
  const seenLinkedFindingIds = new Set<string>();
  const findingById = new Map(findings.map((f) => [f.findingId, f]));

  for (const decision of openDecisions) {
    const normalizedField = canonicalizeFieldName(decision.field);
    const hasOpenReplyLink = replyChanges.some(
      (rc) =>
        rc.resolution === 'open' &&
        rc.linkedFindingId !== null &&
        decision.affectedFindingIds.includes(rc.linkedFindingId)
    );
    const hasConflict =
      decision.hasConflict ||
      replyChanges.some(
        (rc) =>
          rc.resolution === 'open' &&
          rc.kind === 'conflict' &&
          rc.linkedFindingId !== null &&
          decision.affectedFindingIds.includes(rc.linkedFindingId)
      );
    const threatenedCommitment =
      decision.threatenedCommitment ??
      decision.affectedFindingIds.some((id) => {
        const f = findingById.get(id);
        return f !== undefined && f.priorSupportedValue !== null;
      });
    const newInReply =
      decision.newInReply ??
      (decision.decisionId.startsWith('d-reply-') || hasOpenReplyLink
        ? true
        : previousOpenDecisions
          ? undefined
          : false);

    seenKeys.add(
      JSON.stringify([normalizedField, decision.subject, decision.release])
    );
    seenFieldSubjects.add(JSON.stringify([normalizedField, decision.subject]));
    for (const id of decision.affectedFindingIds) {
      seenLinkedFindingIds.add(id);
    }

    enriched.push({
      ...decision,
      field: isQuestionField(normalizedField) ? normalizedField : decision.field,
      decisionRevision: decision.decisionRevision ?? decisionRevision,
      hasConflict,
      threatenedCommitment,
      newInReply,
    });
  }

  // Surface unresolved manual/unsourced reply changes when they do not already
  // appear inside authoritative openDecisions from compareReply().
  for (const rc of replyChanges) {
    if (rc.resolution === 'resolved') continue;
    if (!rc.changeId.startsWith('manual-rc-') && rc.evidence !== null) continue;
    const normalizedField = canonicalizeFieldName(rc.field);
    if (!isQuestionField(normalizedField)) continue;

    const dedupeKey = JSON.stringify([normalizedField, rc.subject, 'unknown']);
    const fieldSubjectKey = JSON.stringify([normalizedField, rc.subject]);
    if (
      seenKeys.has(dedupeKey) ||
      seenFieldSubjects.has(fieldSubjectKey) ||
      (rc.linkedFindingId !== null &&
        seenLinkedFindingIds.has(rc.linkedFindingId))
    ) {
      continue;
    }
    seenKeys.add(dedupeKey);
    seenFieldSubjects.add(fieldSubjectKey);
    if (rc.linkedFindingId !== null) {
      seenLinkedFindingIds.add(rc.linkedFindingId);
    }

    const isConflict = rc.kind === 'conflict';
    const isFeeOrAdded = rc.kind === 'added' || rc.kind === 'changed';
    const affectedFindingIds = rc.linkedFindingId ? [rc.linkedFindingId] : [];
    const affectedFindingRevisions: Record<string, number> = {};
    if (rc.linkedFindingId) {
      const linked = findingById.get(rc.linkedFindingId);
      if (linked) {
        affectedFindingRevisions[rc.linkedFindingId] = linked.findingRevision;
      }
    }

    enriched.push({
      decisionId: `d-reply-${rc.changeId}`,
      decisionRevision,
      affectedFindingIds,
      affectedFindingRevisions,
      field: normalizedField,
      subject: rc.subject,
      release: 'unknown',
      hasConflict: isConflict,
      possibleFeeChange: isFeeOrAdded,
      sourceOrder: null,
      threatenedCommitment: isConflict,
      newInReply: true,
    });
  }

  return previousOpenDecisions
    ? markReplyDecisions(previousOpenDecisions, enriched)
    : enriched;
}

/**
 * Maps canonical OpenDecision[] (plus optional reply/threatened context)
 * into Kalpak's QuestionDecisionInput[] contract via `questions/adapter.ts`.
 */
export function toQuestionDecisions(params: {
  readonly openDecisions: readonly QuestionOpenDecision[];
  readonly findings: readonly Finding[];
  readonly replyChanges?: readonly ReplyChangeItem[];
  readonly decisionRevision?: number | null;
  readonly previousOpenDecisions?: readonly QuestionOpenDecision[];
}): QuestionDecisionInput[] {
  const decisionRevision = params.decisionRevision ?? null;
  const enriched = toQuestionOpenDecisions(params);
  return adaptQuestionDecisions(enriched).map((decision) => ({
    ...decision,
    decisionRevision: decision.decisionRevision ?? decisionRevision,
  }));
}

/**
 * Converts Kalpak's controlled QuestionState into shared Project.questions[]
 * via `toProjectQuestions`, stripping adapter-local reconciliation fields.
 */
export function toSharedQuestions(questionState: QuestionState): readonly Question[] {
  return toProjectQuestions(questionState).map((q) => ({
    questionId: q.questionId,
    affectedDecisionIds: q.affectedDecisionIds,
    release: q.release,
    priorityGroup: q.priorityGroup,
    wording: q.wording,
    selected: q.selected,
    reviewedRevision: q.reviewedRevision,
  }));
}

/**
 * Default live team adapter bundle wired into App.tsx.
 * Sachin (`analysis`), Kalpak (`questions`), and Mansi (`outputs`, `recovery`)
 * run locally regardless of the optional review service.
 */
export const DEFAULT_TEAM_ADAPTERS: TeamAdapters = {
  ...UNAVAILABLE_TEAM_ADAPTERS,
  reviewApi: browserReview,
  analysis: analysisAdapter,
  questions: questionsAdapter,
  outputs: outputsAdapter,
  recovery: recoveryAdapter,
};
