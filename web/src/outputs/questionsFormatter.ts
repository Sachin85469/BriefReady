import type { Question } from '../contracts';
import {
  isRecord,
  projectPublicQuestion,
  sanitizePublicLine,
  sanitizePublicMultiline,
  type OutputCheckResult,
} from './publicFields';

export interface FormatQuestionsOptions {
  readonly expectedDraftRevision?: number;
}

function isValidRevision(revision: number): boolean {
  return Number.isInteger(revision) && revision >= 0;
}

/**
 * Formats user-chosen clarification questions strictly in the caller-supplied
 * order without reranking. Reads only allowlisted public Question fields and
 * drops unselected items, negative/non-integer reviewedRevision entries, and
 * blank wording after sanitization.
 */
export function formatQuestions(
  selectedQuestions: readonly Question[],
  expectedDraftRevision?: number
): string {
  if (
    expectedDraftRevision !== undefined &&
    !isValidRevision(expectedDraftRevision)
  ) {
    return '';
  }

  if (!Array.isArray(selectedQuestions)) {
    return '';
  }

  const candidates: Array<{ readonly id: string; readonly wording: string }> = [];
  const seenById = new Map<string, { wording: string; conflicted: boolean }>();

  for (const rawQuestion of selectedQuestions) {
    if (!isRecord(rawQuestion)) {
      continue;
    }

    const question = projectPublicQuestion(rawQuestion as unknown as Question);
    if (question.selected !== true) {
      continue;
    }
    if (!isValidRevision(question.reviewedRevision)) {
      continue;
    }
    if (
      expectedDraftRevision !== undefined &&
      question.reviewedRevision > expectedDraftRevision
    ) {
      continue;
    }
    if (typeof question.wording !== 'string') {
      continue;
    }

    const wording = sanitizePublicMultiline(question.wording);
    if (wording.length === 0) {
      continue;
    }

    const id = sanitizePublicLine(question.questionId);
    if (id.length > 0) {
      const existing = seenById.get(id);
      if (existing === undefined) {
        seenById.set(id, { wording, conflicted: false });
      } else if (existing.wording !== wording) {
        existing.conflicted = true;
      }
    }

    candidates.push({ id, wording });
  }

  const lines: string[] = [];
  const emittedIds = new Set<string>();

  for (const candidate of candidates) {
    if (candidate.id.length > 0) {
      if (seenById.get(candidate.id)?.conflicted) {
        continue;
      }
      if (emittedIds.has(candidate.id)) {
        continue;
      }
      emittedIds.add(candidate.id);
    }

    lines.push(`${lines.length + 1}. ${candidate.wording}`);
  }

  if (lines.length === 0) {
    return '';
  }

  return ['Questions before quoting:', ...lines].join('\n');
}

/**
 * Revision-checked wrapper around formatQuestions that rejects an invalid
 * expectedDraftRevision while preserving untouched selected questions whose
 * reviewedRevision predates later unrelated edits.
 */
export function formatQuestionsChecked(
  selectedQuestions: readonly Question[],
  options?: FormatQuestionsOptions
): OutputCheckResult<string> {
  if (
    options?.expectedDraftRevision !== undefined &&
    !isValidRevision(options.expectedDraftRevision)
  ) {
    return {
      ok: false,
      reason:
        'Expected draft revision is invalid; regenerate the questions from the latest draft.',
    };
  }
  return {
    ok: true,
    value: formatQuestions(selectedQuestions, options?.expectedDraftRevision),
  };
}
