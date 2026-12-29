import type { OpenDecision, Project } from '../contracts';
import {
  buildFindingLookup,
  hasStaleRevision,
  isEligibleWithResolvedDependencies,
  isRecord,
  projectPublicOpenDecision,
  sanitizePublicLine,
  type FindingLookupEntry,
  type FormatBriefOptions,
  type OutputCheckResult,
} from './publicFields';

function collectConflictedOpenDecisionFindingIds(
  project: Project,
  entries: readonly FindingLookupEntry[]
): ReadonlySet<string> {
  const conflictedIds = new Set<string>();
  if (!Array.isArray(project.openDecisions)) {
    return conflictedIds;
  }
  for (const rawOpenDecision of project.openDecisions) {
    if (!isRecord(rawOpenDecision)) {
      continue;
    }
    const openDecision = projectPublicOpenDecision(
      rawOpenDecision as unknown as OpenDecision
    );
    if (!openDecision.hasConflict) {
      continue;
    }
    for (const findingId of openDecision.affectedFindingIds) {
      conflictedIds.add(findingId);
    }
  }
  if (conflictedIds.size === 0) {
    return conflictedIds;
  }

  const dependentsById = new Map<string, string[]>();
  for (const entry of entries) {
    if (entry.decision === undefined) {
      continue;
    }
    for (const dependencyId of entry.decision.dependencyIds) {
      const dependents = dependentsById.get(dependencyId);
      if (dependents) {
        dependents.push(entry.finding.findingId);
      } else {
        dependentsById.set(dependencyId, [entry.finding.findingId]);
      }
    }
  }

  const queue = [...conflictedIds];
  for (let i = 0; i < queue.length; i += 1) {
    const currentId = queue[i]!;
    const dependents = dependentsById.get(currentId);
    if (!dependents) {
      continue;
    }
    for (const dependentId of dependents) {
      if (!conflictedIds.has(dependentId)) {
        conflictedIds.add(dependentId);
        queue.push(dependentId);
      }
    }
  }

  return conflictedIds;
}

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
  const conflictedOpenDecisionIds = collectConflictedOpenDecisionFindingIds(
    project,
    entries
  );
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
    const hasNoConflict =
      entry.decision !== undefined &&
      entry.decision.conflictEvidence.length === 0 &&
      !conflictedOpenDecisionIds.has(entry.finding.findingId);
    const agreementLabel =
      entry.decision?.agreementState === 'Agreed' && hasNoConflict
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
