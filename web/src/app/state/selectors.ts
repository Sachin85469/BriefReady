import {
  isAcceptanceEligible,
  type Evidence,
  type Finding,
  type ReviewDecision,
} from '../../contracts';
import {
  extractQuantityTokens,
  parseQuantityNumber,
} from '../../analysis/quantity';
import { sanitizePublicLine } from '../../outputs/publicFields';
import { estimates } from '../../analysis/uncertainty';
import type { AppState } from './reducer';

export function hasUnreviewedTextEdits(state: AppState): boolean {
  if (!state.project.activeRequest) {
    return false;
  }
  return state.draftText !== state.project.activeRequest.originalText;
}

/**
 * Returns true when non-empty evidence supports the quantitative value of a
 * finding (e.g., "10 banner images requested" requires "10" or "ten" in at
 * least one attached quote). Non-quantitative values pass whenever evidence
 * is non-empty.
 */
export function isEvidenceSupportingValue(
  value: string,
  evidence: readonly Evidence[]
): boolean {
  if (evidence.length === 0) {
    return false;
  }
  const qty = parseQuantityNumber(value);
  if (qty === null) {
    return true;
  }
  return evidence.some((ev) =>
    extractQuantityTokens(ev.quote).some((token) => token.value === qty)
  );
}

/**
 * Matches outputs/publicFields.ts `isEligibleAcceptedDeliverable`: a finding
 * that can appear as an accepted deliverable on screen, in Brief Summary, and
 * in the Deliverables Checklist.
 */
export function isDeliverableChecklistEligible(
  finding: Finding,
  decision: ReviewDecision | undefined
): boolean {
  const hasNoCondition =
    finding.condition === null ||
    sanitizePublicLine(finding.condition).length === 0;
  return (
    isAcceptanceEligible(finding) &&
    finding.evidenceStatus === 'Confirmed' &&
    finding.priorSupportedValue === null &&
    hasNoCondition &&
    finding.evidence.length > 0 &&
    (decision?.conflictEvidence.length ?? 0) === 0
  );
}

/**
 * True when the freelancer may click Accept in the UI: either the finding is
 * already checklist-eligible, or it is an unconditional non-conflicting
 * freelancer deliverable whose attached client quote directly supports the
 * value (e.g., a DEV-07 reply-quoted quantity change).
 */
export function canAcceptDeliverableInUi(
  finding: Finding,
  decision: ReviewDecision | undefined
): boolean {
  // A matching number in an approximate reply does not support a firm quantity.
  if (finding.evidenceStatus === 'Unclear' && finding.evidence.some(e => estimates(e.quote).length)) {
    return false;
  }
  if (isDeliverableChecklistEligible(finding, decision)) {
    return true;
  }
  const hasNoCondition =
    finding.condition === null ||
    sanitizePublicLine(finding.condition).length === 0;
  return (
    isAcceptanceEligible(finding) &&
    hasNoCondition &&
    (decision?.conflictEvidence.length ?? 0) === 0 &&
    isEvidenceSupportingValue(finding.value, finding.evidence)
  );
}

export function getAcceptedDeliverables(state: AppState): readonly Finding[] {
  return state.project.findings.filter((finding) => {
    const decision = state.project.decisions[finding.findingId];
    return (
      isDeliverableChecklistEligible(finding, decision) &&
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
