/**
 * Live UI6 integration registry connecting:
 * - Sachin's browser analysis engine (`web/src/analysis/`)
 * - Kalpak's question ranking, selection state & controlled panel (`web/src/questions/`)
 *
 * Mansi's `outputs/`, `recovery/`, and optional `api/` modules are not yet
 * present on `main`; those three boundaries honestly remain `available: false`.
 * Zero teammate business logic is duplicated here.
 */

import type { Finding, OpenDecision, Question, ReplyChangeItem } from '../../contracts';
import { analysisAdapter } from '../../analysis/adapter';
import { canonicalizeFieldName, isQuestionField } from '../../analysis/types';
import {
  getQuestionChoices,
  type QuestionState,
} from '../../questions/questionSelection';
import {
  rankQuestions,
  type QuestionDecision,
} from '../../questions/rankQuestions';
import { UNAVAILABLE_TEAM_ADAPTERS, type TeamAdapters } from './adapters';

/**
 * Maps Sachin's canonical OpenDecision[] (plus optional reply/threatened context)
 * into Kalpak's QuestionDecision[] contract without mutating inputs.
 */
export function toQuestionDecisions(params: {
  readonly openDecisions: readonly OpenDecision[];
  readonly findings: readonly Finding[];
  readonly replyChanges?: readonly ReplyChangeItem[];
  readonly decisionRevision?: number;
}): QuestionDecision[] {
  const { openDecisions, findings, replyChanges = [], decisionRevision = 1 } = params;
  const result: QuestionDecision[] = [];
  const seenKeys = new Set<string>();

  const findingById = new Map(findings.map((f) => [f.findingId, f]));

  for (const decision of openDecisions) {
    const normalizedField = canonicalizeFieldName(decision.field);
    if (!isQuestionField(normalizedField)) {
      continue;
    }

    const isReplyDecision =
      decision.decisionId.startsWith('d-reply-') ||
      replyChanges.some(
        (rc) =>
          rc.resolution === 'open' &&
          (rc.linkedFindingId !== null &&
            decision.affectedFindingIds.includes(rc.linkedFindingId))
      );

    const hasConflict =
      decision.hasConflict ||
      replyChanges.some(
        (rc) =>
          rc.resolution === 'open' &&
          rc.kind === 'conflict' &&
          (rc.linkedFindingId !== null &&
            decision.affectedFindingIds.includes(rc.linkedFindingId))
      );

    const threatenedCommitment = decision.affectedFindingIds.some((id) => {
      const f = findingById.get(id);
      return f !== undefined && f.priorSupportedValue !== null;
    });

    const dedupeKey = JSON.stringify([
      normalizedField,
      decision.subject,
      decision.release,
    ]);
    seenKeys.add(dedupeKey);

    result.push({
      decisionId: decision.decisionId,
      decisionRevision,
      affectedFindings: decision.affectedFindingIds.map((findingId) => ({
        findingId,
        findingRevision: decision.affectedFindingRevisions[findingId] ?? 1,
      })),
      field: normalizedField,
      subject: decision.subject,
      release: decision.release,
      conflict: hasConflict,
      possibleFeeChange: decision.possibleFeeChange,
      sourceOrder: decision.sourceOrder ?? undefined,
      status: 'open',
      threatenedCommitment,
      newInReply: isReplyDecision,
    });
  }

  // Surface unresolved reply changes that Sachin flagged with conflict/scope/fee
  // impact when they do not already appear inside openDecisions.
  for (const rc of replyChanges) {
    if (rc.resolution === 'resolved') continue;
    const normalizedField = canonicalizeFieldName(rc.field);
    if (!isQuestionField(normalizedField)) continue;

    const dedupeKey = JSON.stringify([normalizedField, rc.subject, 'unknown']);
    if (seenKeys.has(dedupeKey)) continue;

    const isConflict = rc.kind === 'conflict';
    const isFeeOrAdded = rc.kind === 'added' || rc.kind === 'changed';
    result.push({
      decisionId: `d-reply-${rc.changeId}`,
      decisionRevision,
      affectedFindings: rc.linkedFindingId
        ? [
            {
              findingId: rc.linkedFindingId,
              findingRevision:
                findingById.get(rc.linkedFindingId)?.findingRevision ?? 1,
            },
          ]
        : [],
      field: normalizedField,
      subject: rc.subject,
      release: 'unknown',
      conflict: isConflict,
      possibleFeeChange: isFeeOrAdded,
      status: 'open',
      threatenedCommitment: isConflict,
      newInReply: true,
    });
  }

  return result;
}

/**
 * Converts Kalpak's controlled QuestionState into shared Project.questions[]
 * so UI3 Outputs always reflects the exact selected order and edited wording.
 */
export function toSharedQuestions(questionState: QuestionState): readonly Question[] {
  const { selected, remaining } = getQuestionChoices(questionState);
  const all = [...selected, ...remaining];

  return all.map((q) => ({
    questionId: q.questionId,
    affectedDecisionIds: q.affectedDecisions.map((d) => d.decisionId),
    release:
      q.release === 'launch' || q.release === 'later' ? q.release : 'unknown',
    priorityGroup: q.priorityGroup,
    wording: q.wording,
    selected: q.selected,
    reviewedRevision: q.reviewedRevision ?? questionState.draftRevision,
  }));
}

/**
 * Default live team adapter bundle wired into App.tsx for UI6.
 * Sachin (`analysis`) and Kalpak (`questions`) are live; Mansi's modules
 * (`outputs`, `recovery`, `reviewApi`) remain honestly unavailable until delivered.
 */
export const DEFAULT_TEAM_ADAPTERS: TeamAdapters = {
  ...UNAVAILABLE_TEAM_ADAPTERS,
  analysis: analysisAdapter,
  questions: {
    available: true,
    reconcileQuestions({ openDecisions, draftRevision }) {
      const decisions = toQuestionDecisions({
        openDecisions,
        findings: [],
        decisionRevision: draftRevision,
      });
      const ranked = rankQuestions(decisions);
      return ranked.map((q, index) => ({
        questionId: q.questionId,
        affectedDecisionIds: q.affectedDecisions.map((d) => d.decisionId),
        release:
          q.release === 'launch' || q.release === 'later' ? q.release : 'unknown',
        priorityGroup: q.priorityGroup,
        wording: q.wording,
        selected: index < 3,
        reviewedRevision: draftRevision,
      }));
    },
  },
};
