import { isAcceptanceEligible, type Finding } from '../../contracts';
import type { AppState } from './reducer';

export function hasUnreviewedTextEdits(state: AppState): boolean {
  if (!state.project.activeRequest) {
    return false;
  }
  return state.draftText !== state.project.activeRequest.originalText;
}

export function getAcceptedDeliverables(state: AppState): readonly Finding[] {
  return state.project.findings.filter((finding) => {
    if (!isAcceptanceEligible(finding)) {
      return false;
    }
    const decision = state.project.decisions[finding.findingId];
    return (
      decision?.acceptState === 'Accepted' &&
      decision.reviewedRevision === finding.findingRevision
    );
  });
}

export function getFindingCounts(state: AppState): {
  readonly confirmed: number;
  readonly unclear: number;
  readonly missing: number;
  readonly excluded: number;
  readonly acceptedTasks: number;
} {
  let confirmed = 0;
  let unclear = 0;
  let missing = 0;
  let excluded = 0;

  for (const finding of state.project.findings) {
    if (finding.kind === 'exclusion') {
      excluded += 1;
    } else if (finding.evidenceStatus === 'Confirmed') {
      confirmed += 1;
    } else if (finding.evidenceStatus === 'Unclear') {
      unclear += 1;
    } else {
      missing += 1;
    }
  }

  return {
    confirmed,
    unclear,
    missing,
    excluded,
    acceptedTasks: getAcceptedDeliverables(state).length,
  };
}
