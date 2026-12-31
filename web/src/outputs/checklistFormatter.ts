import type { Project } from '../contracts';
import {
  buildFindingLookup,
  hasStaleRevision,
  isEligibleWithResolvedDependencies,
  sanitizePublicLine,
  type FormatBriefOptions,
  type OutputCheckResult,
} from './publicFields';

/**
 * Formats the accepted freelancer deliverables checklist using only allowlisted
 * public project fields. Returns an empty string when draftRevision is invalid
 * or when zero deliverables satisfy all acceptance, evidence, conflict, and
 * dependency eligibility checks.
 */
export function formatChecklist(project: Project): string {
  if (hasStaleRevision(project)) {
    return '';
  }

  const { entries, byId, duplicateIds } = buildFindingLookup(project);
  const visiting = new Set<string>();
  const memo = new Map<string, boolean>();
  const lines: string[] = [];

  for (const entry of entries) {
    if (
      !isEligibleWithResolvedDependencies(entry, byId, duplicateIds, visiting, memo)
    ) {
      continue;
    }

    const subject = sanitizePublicLine(entry.finding.subject) || 'Untitled item';
    const agreementLabel =
      entry.decision?.agreementState === 'Agreed'
        ? 'agreed'
        : 'unverified';

    const releaseSuffix = entry.finding.release === 'later' ? ' (later release)' : '';
    lines.push(`- [x] ${subject}${releaseSuffix} (Client agreement: ${agreementLabel})`);
  }

  if (lines.length === 0) {
    return '';
  }

  return ['Accepted Deliverables Checklist', ...lines].join('\n');
}

/**
 * Revision-checked wrapper around formatChecklist that rejects stale or invalid
 * draft revisions before producing output.
 */
export function formatChecklistChecked(
  project: Project,
  options?: FormatBriefOptions
): OutputCheckResult<string> {
  if (hasStaleRevision(project, options?.expectedDraftRevision)) {
    return {
      ok: false,
      reason:
        'Draft revision is stale or invalid; regenerate the checklist from the latest draft.',
    };
  }
  return {
    ok: true,
    value: formatChecklist(project),
  };
}
