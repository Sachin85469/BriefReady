import {
  isAcceptanceEligible,
  type Evidence,
  type Finding,
  type ReviewDecision,
} from '../../contracts';
import { extractQuantityTokens } from '../../analysis/quantity';
import { sanitizePublicLine } from '../../outputs/publicFields';
import { estimates } from '../../analysis/uncertainty';
import type { AppState } from './reducer';

export function hasUnreviewedTextEdits(state: AppState): boolean {
  if (!state.project.activeRequest) {
    return false;
  }
  return state.draftText !== state.project.activeRequest.originalText;
}

// Compare whole phrases, including the work itself, units and quantities.
// "two" and "2" may be equivalent. A matching number alone proves nothing.
function normalisePhrase(text: string): string {
  let out = '';
  let cursor = 0;
  for (const token of extractQuantityTokens(text)) {
    out += text.slice(cursor, token.start) + String(token.value);
    cursor = token.end;
  }
  return (out + text.slice(cursor)).normalize('NFC').toLowerCase()
    .replace(/(\d)-(?=\p{L})/gu, '$1 ').replace(/\s+/gu,' ').trim().replace(/[.,;!]+$/u,'');
}

function containsPhrase(text: string, phrase: string) {
  const words = (s: string) => s.match(/[\p{L}\p{M}\p{N}]+|[^\s]/gu) ?? [];
  const source = words(text);
  const wanted = words(phrase);
  return wanted.length > 0 && source.some((word, i) =>
    word === wanted[0] && wanted.every((w, j) => source[i+j] === w));
}

export function isEvidenceSupportingValue(
  value: string,
  evidence: readonly Evidence[]
): boolean {
  const wanted = normalisePhrase(value).replace(/\s+requested$/u,'');
  if (!wanted || estimates(value).length) return false;
  return evidence.some(({quote}) => {
    if (estimates(quote).length ||
        /\b(?:if|unless|maybe|possibly|optional|might|only after|pending|subject to|no|not|never|without|excluding|exclude|remove|cancel(?:led|ed)?|drop|skip|omit|leave out|don['’]t)\b|[?？]/iu.test(quote)) return false;
    const source = normalisePhrase(quote);
    if (!containsPhrase(source, wanted)) return false;
    // A clipped value must not turn a range or a cap into a fixed amount.
    if (/\d/u.test(wanted) && source !== wanted &&
        /\b(?:at least|at most|up to|under|between|over|maximum|minimum)\b|\d\s*[-–]\s*\d/iu.test(source)) return false;
    return true;
  });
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
 * Acceptance is a freelancer decision. Reopened work needs a separate
 * evidence review (or a choice in Reply) before it can be accepted.
 */
export function canAcceptDeliverableInUi(
  finding: Finding,
  decision: ReviewDecision | undefined
): boolean {
  return isDeliverableChecklistEligible(finding, decision);
}

export function getDisputedIds(project: AppState['project']) {
  return new Set([
    ...project.openDecisions.filter(d => d.hasConflict).flatMap(d => d.affectedFindingIds),
    ...Object.values(project.decisions).filter(d => d.conflictEvidence.length).map(d => d.findingId),
  ]);
}

export function getAcceptedDeliverables(state: AppState): readonly Finding[] {
  const disputed = getDisputedIds(state.project);
  return state.project.findings.filter((finding) => {
    const decision = state.project.decisions[finding.findingId];
    return (
      !disputed.has(finding.findingId) && isDeliverableChecklistEligible(finding, decision) &&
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
  const disputed = getDisputedIds(state.project);

  for (const finding of state.project.findings) {
    if (disputed.has(finding.findingId)) {
      unclear += 1;
    } else if (finding.kind === 'exclusion') {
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
