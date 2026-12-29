/**
 * Team integration adapter for Mansi's plain-text output formatters.
 */
import type { OutputBundle, Project, Question } from '../contracts';
import type { OutputsAdapter } from '../app/integration/adapters';
import { formatBrief } from './briefFormatter';
import { formatChecklist } from './checklistFormatter';
import { hasStaleRevision } from './publicFields';
import { formatQuestions } from './questionsFormatter';

export interface FormatAllParams {
  readonly project: Project;
  readonly selectedQuestions: readonly Question[];
}

export interface FormatAllCheckedParams extends FormatAllParams {
  readonly expectedDraftRevision: number;
}

/**
 * Formats brief, checklist, and questions only when project.draftRevision
 * matches expectedDraftRevision and is valid.
 */
export function formatAllChecked(
  params: FormatAllCheckedParams
): OutputBundle | null {
  if (hasStaleRevision(params.project, params.expectedDraftRevision)) {
    return null;
  }
  return {
    draftRevision: params.project.draftRevision,
    sourceLabel: 'mansi_formatter',
    brief: formatBrief(params.project),
    checklist: formatChecklist(params.project),
    questions: formatQuestions(
      params.selectedQuestions,
      params.expectedDraftRevision
    ),
  };
}

export function createOutputsAdapter(): OutputsAdapter {
  return {
    available: true,
    formatAll({ project, selectedQuestions }): OutputBundle | null {
      if (hasStaleRevision(project)) {
        return null;
      }
      return {
        draftRevision: project.draftRevision,
        sourceLabel: 'mansi_formatter',
        brief: formatBrief(project),
        checklist: formatChecklist(project),
        questions: formatQuestions(selectedQuestions, project.draftRevision),
      };
    },
  };
}

export const outputsAdapter: OutputsAdapter = createOutputsAdapter();
