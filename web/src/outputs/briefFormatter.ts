import type { OpenDecision, Project, ReviewDecision } from '../contracts';
import {
  buildFindingLookup,
  hasStaleRevision,
  hasValidEvidenceRecord,
  hasVerifiedClientAgreement,
  isRecord,
  projectPublicOpenDecision,
  sanitizePublicLine,
  type FormatBriefOptions,
  type OutputCheckResult,
  type PublicFindingProjection,
  type PublicOpenDecisionProjection,
} from './publicFields';

import { sourceLanguage } from '../analysis/regional';
const EMPTY_BRIEF = 'Project Brief\n\nNo reviewed items recorded yet.';
const INVALID_REVISION_BRIEF = 'Project Brief\n\nBrief unavailable: invalid draft revision.';

function isMatchingDecision(
  finding: PublicFindingProjection,
  decision: ReviewDecision | undefined
): decision is ReviewDecision {
  return (
    decision !== undefined &&
    decision.findingId === finding.findingId &&
    decision.reviewedRevision === finding.findingRevision
  );
}

function formatOwnerSuffix(finding: PublicFindingProjection): string {
  if (finding.owner === 'client') {
    return ' (client)';
  }
  if (finding.owner === 'freelancer') {
    return ' (freelancer)';
  }
  return '';
}

function hasMaterialCondition(finding: PublicFindingProjection): boolean {
  return finding.condition !== null && sanitizePublicLine(finding.condition).length > 0;
}

function collectLinkedDecisionTags(
  finding: PublicFindingProjection,
  linkedDecisions: readonly PublicOpenDecisionProjection[],
  decision: ReviewDecision | undefined,
  includeLaterRelease: boolean,
  hasMalformedConflictEvidence: boolean
): string[] {
  const tags: string[] = [];
  const pushUnique = (tag: string): void => {
    if (!tags.includes(tag)) {
      tags.push(tag);
    }
  };

  if (
    includeLaterRelease &&
    (finding.release === 'later' || linkedDecisions.some((od) => od.release === 'later'))
  ) {
    pushUnique('later release');
  }
  if (
    (decision !== undefined && decision.conflictEvidence.length > 0) ||
    hasMalformedConflictEvidence ||
    linkedDecisions.some((od) => od.hasConflict)
  ) {
    pushUnique('conflict to resolve');
  }
  if (linkedDecisions.some((od) => od.possibleFeeChange)) {
    pushUnique('possible fee impact');
  }
  if (isMatchingDecision(finding, decision)) {
    if (decision.acceptState === 'Deferred') {
      pushUnique('deferred');
    }
    if (decision.acceptState === 'Declined') {
      pushUnique('declined by freelancer');
    }
  }
  return tags;
}

function formatTaggedConfirmation(tags: readonly string[]): string {
  if (tags.length === 0) {
    return ' (to be confirmed)';
  }
  if (tags.length === 1) {
    const only = tags[0]!;
    if (only === 'unclear' || only === 'conditional' || only === 'deferred') {
      return ` (${only} — to be confirmed)`;
    }
  }
  return ` (${tags.join(', ')}; to be confirmed)`;
}

function formatConfirmedLine(
  finding: PublicFindingProjection,
  isDeclined: boolean
): string {
  const subject = sanitizePublicLine(finding.subject) || 'Untitled item';
  const value = sanitizePublicLine(finding.value);
  const ownerSuffix = formatOwnerSuffix(finding);
  const releaseSuffix = finding.release === 'later' ? ' (later release)' : '';
  const declinedSuffix = isDeclined ? ' (declined by freelancer)' : '';
  const body = value.length > 0 && subject.toLowerCase() !== value.toLowerCase()
    ? `${subject}: ${value}` : subject;
  return `- ${body}${ownerSuffix}${releaseSuffix}${declinedSuffix}`;
}

function formatReopenedLine(
  finding: PublicFindingProjection,
  linkedDecisions: readonly PublicOpenDecisionProjection[],
  decision: ReviewDecision | undefined,
  hasMalformedConflictEvidence: boolean
): string {
  const subject = sanitizePublicLine(finding.subject) || 'Untitled item';
  const prior =
    finding.priorSupportedValue === null
      ? ''
      : sanitizePublicLine(finding.priorSupportedValue);
  const proposed = sanitizePublicLine(finding.value)
    .replace(/\s*\(pending confirmation\)$/i, '')
    .trim();
  const condition = finding.condition === null ? '' : sanitizePublicLine(finding.condition);
  const conditionSuffix = condition.length > 0 ? ` — condition: ${condition}` : '';
  const tags = collectLinkedDecisionTags(
    finding,
    linkedDecisions,
    decision,
    true,
    hasMalformedConflictEvidence
  );
  const confirmation = formatTaggedConfirmation(tags);

  if (prior.length > 0 && proposed.length > 0) {
    return `- ${subject}: previously ${prior}; proposed change: ${proposed}${conditionSuffix}${confirmation}`;
  }
  if (prior.length > 0) {
    return `- ${subject}: previously ${prior}; proposed change pending${conditionSuffix}${confirmation}`;
  }
  if (proposed.length > 0) {
    return `- ${subject}: proposed change: ${proposed}${conditionSuffix}${confirmation}`;
  }
  return `- ${subject}: changed item${conditionSuffix}${confirmation}`;
}

function formatExclusionLine(
  finding: PublicFindingProjection,
  isDeclined: boolean
): string {
  const subject = sanitizePublicLine(finding.subject) || 'Untitled item';
  const value = sanitizePublicLine(finding.value)
    .replace(/^Excluded:\s*/i, '')
    .trim();
  const releaseSuffix = finding.release === 'later' ? ' (later release)' : '';
  const declinedSuffix = isDeclined ? ' (declined by freelancer)' : '';
  const body = value.length > 0 ? `${subject}: ${value}` : subject;
  return `- ${body}${releaseSuffix}${declinedSuffix}`;
}

function formatOpenFindingLine(
  finding: PublicFindingProjection,
  linkedDecisions: readonly PublicOpenDecisionProjection[],
  decision: ReviewDecision | undefined,
  hasEvidence: boolean,
  hasMalformedCondition: boolean,
  hasMalformedConflictEvidence: boolean
): string {
  const subject = sanitizePublicLine(finding.subject) || 'Untitled item';
  const value = sanitizePublicLine(finding.value);
  const condition = finding.condition === null ? '' : sanitizePublicLine(finding.condition);
  const missingEvidence = finding.evidenceStatus === 'Confirmed' && !hasEvidence;
  const baseTags = collectLinkedDecisionTags(
    finding,
    linkedDecisions,
    decision,
    linkedDecisions.length > 0 ||
      condition.length === 0 ||
      finding.evidenceStatus !== 'Confirmed',
    hasMalformedConflictEvidence
  );
  const pushUnique = (list: string[], tag: string): void => {
    if (!list.includes(tag)) {
      list.push(tag);
    }
  };

  if (finding.evidenceStatus === 'Missing') {
    const missingTags: string[] = [];
    const hasConditionText = condition.length > 0;
    const isDefaultMissingValue =
      value.length === 0 || /^not (?:provided|stated in request)$/i.test(value);
    if (!isDefaultMissingValue) {
      pushUnique(missingTags, 'missing');
    }
    if (hasConditionText || hasMalformedCondition) {
      pushUnique(missingTags, 'conditional');
    }
    for (const tag of baseTags) {
      pushUnique(missingTags, tag);
    }
    const conditionSuffix = hasConditionText ? ` — condition: ${condition}` : '';
    const confirmation = formatTaggedConfirmation(missingTags);
    if (isDefaultMissingValue) {
      return `- ${subject}: Not provided${conditionSuffix}${confirmation}`;
    }
    return `- ${subject}: ${value}${conditionSuffix}${confirmation}`;
  }

  const tags: string[] = [];
  if (finding.kind === 'exclusion' && finding.release === 'launch') pushUnique(tags, 'at launch');
  if (condition.length > 0 || hasMalformedCondition) {
    pushUnique(tags, finding.evidenceStatus === 'Unclear' ? 'unclear' : 'conditional');
  } else if (finding.evidenceStatus === 'Unclear') {
    pushUnique(tags, 'unclear');
  }
  if (missingEvidence) {
    pushUnique(tags, 'unverified — no supporting quote');
  }
  for (const tag of baseTags) {
    pushUnique(tags, tag);
  }

  const confirmation = formatTaggedConfirmation(tags);
  const base = value.length > 0 && subject.toLowerCase() !== value.toLowerCase()
    ? `${subject}: ${value}` : subject;
  if (condition.length > 0) {
    return `- ${base} — condition: ${condition}${confirmation}`;
  }
  if (value.length > 0) {
    return `- ${base}${confirmation}`;
  }
  if (finding.evidenceStatus === 'Unclear') {
    return `- ${subject}: Unclear${confirmation}`;
  }
  return `- ${subject}${confirmation}`;
}

function formatOpenDecisionLine(openDecision: PublicOpenDecisionProjection): string {
  const subject = sanitizePublicLine(openDecision.subject) || 'Open item';
  const tags: string[] = [];
  if (openDecision.release === 'later') {
    tags.push('later release');
  }
  if (openDecision.hasConflict) {
    tags.push('conflict to resolve');
  }
  if (openDecision.possibleFeeChange) {
    tags.push('possible fee impact');
  }
  return `- ${subject}${formatTaggedConfirmation(tags)}`;
}

/**
 * Formats a calm, plain-text freelancer project brief using only allowlisted
 * public project fields. Never emits internal IDs, ranking explanations,
 * private notes, mask maps, invented facts, or inferred client agreement.
 */
export function formatBrief(project: Project): string {
  if (hasStaleRevision(project)) {
    return INVALID_REVISION_BRIEF;
  }

  const { entries, duplicateIds } = buildFindingLookup(project);
  const openDecisions = Array.isArray(project.openDecisions)
    ? project.openDecisions
        .filter(isRecord)
        .map((od) => projectPublicOpenDecision(od as unknown as OpenDecision))
    : [];

  const language = sourceLanguage(project.activeRequest?.originalText);
  if (language !== 'en') {
    const mr = language === 'mr';
    const lines = [mr ? 'प्रकल्पाचा ब्रीफ' : 'प्रोजेक्ट ब्रीफ़'];
    const groups: string[][] = [[],[],[]];
    for (const {finding:f, decision, rawValidation, decisionValidation} of entries) {
      const subject = sanitizePublicLine(f.subject);
      const missing = f.evidenceStatus === 'Missing';
      const value = missing ? (mr?'माहिती दिलेली नाही':'जानकारी नहीं दी गई') : sanitizePublicLine(f.value);
      const conflict = duplicateIds.has(f.findingId) || decisionValidation.hasMalformedConflictEvidence ||
        !!decision?.conflictEvidence.length || openDecisions.some(d=>d.hasConflict && d.affectedFindingIds.includes(f.findingId));
      const uncertain = conflict || f.priorSupportedValue !== null || f.evidenceStatus !== 'Confirmed' ||
        rawValidation.hasMalformedEvidence || rawValidation.hasMalformedCondition || rawValidation.hasMalformedPriorSupportedValue ||
        !f.evidence.length || !f.evidence.every(hasValidEvidenceRecord) || hasMaterialCondition(f) ||
        (isMatchingDecision(f, decision) && (decision.acceptState==='Deferred' || decision.acceptState==='Declined'));
      const tag = conflict ? (mr?'विसंगती':'विरोधाभास') : uncertain && !missing ? (mr?'पुन्हा तपासा':'फिर जाँचें') : '';
      const text = subject && subject!==value ? subject+' — '+value : value || subject;
      if (text) groups[uncertain ? 2 : f.kind==='exclusion' ? 1 : 0]!.push('- '+text+(tag?' ('+tag+')':''));
    }
    for(const d of openDecisions) if(!d.affectedFindingIds.length) {
      const subject = sanitizePublicLine(d.subject);
      if (subject) groups[2]!.push('- '+subject);
    }
    const headings = mr ? ['स्पष्ट मागण्या','कामातून वगळलेले','स्पष्टीकरण आवश्यक'] : ['स्पष्ट माँगें','काम में शामिल नहीं','स्पष्टीकरण ज़रूरी है'];
    groups.forEach((items,i)=>{if(items.length) lines.push([headings[i],...items].join('\n'));});
    if(lines.length===1) lines.push(mr?'मूळ मजकूर तपासून मुद्दे स्वतः जोडा.':'मूल संदेश जाँचकर विवरण स्वयं जोड़ें।');
    lines.push(mr?'क्लायंटची मंजुरी पडताळलेली नाही.':'क्लाइंट की मंज़ूरी की पुष्टि नहीं हुई है।');
    return lines.join('\n\n');
  }
  if (entries.length === 0 && openDecisions.length === 0) {
    return EMPTY_BRIEF;
  }

  const decisionsByFindingId = new Map<string, PublicOpenDecisionProjection[]>();
  for (const openDecision of openDecisions) {
    for (const findingId of openDecision.affectedFindingIds) {
      const existing = decisionsByFindingId.get(findingId);
      if (existing) {
        existing.push(openDecision);
      } else {
        decisionsByFindingId.set(findingId, [openDecision]);
      }
    }
  }

  const confirmedLines: string[] = [];
  const reopenedLines: string[] = [];
  const excludedLines: string[] = [];
  const openLines: string[] = [];
  const representedFindingIds = new Set<string>();

  for (const entry of entries) {
    const { finding, decision, rawValidation, decisionValidation } = entry;
    if (duplicateIds.has(finding.findingId)) {
      const subject = sanitizePublicLine(finding.subject) || 'Untitled item';
      const value = sanitizePublicLine(finding.value);
      const base = value.length > 0 ? `${subject}: ${value}` : subject;
      openLines.push(`- ${base} (conflict to resolve; to be confirmed)`);
      representedFindingIds.add(finding.findingId);
      continue;
    }

    const linkedDecisions = decisionsByFindingId.get(finding.findingId) ?? [];
    const conditional =
      rawValidation.hasMalformedCondition || hasMaterialCondition(finding);
    const hasEvidence =
      !rawValidation.hasMalformedEvidence &&
      finding.evidence.length > 0 &&
      finding.evidence.every(hasValidEvidenceRecord);
    const hasConflict =
      (decision !== undefined && decision.conflictEvidence.length > 0) ||
      decisionValidation.hasMalformedConflictEvidence ||
      linkedDecisions.some((od) => od.hasConflict);
    const matchesRevision = isMatchingDecision(finding, decision);
    const isDeferred = matchesRevision && decision.acceptState === 'Deferred';
    const isDeclined = matchesRevision && decision.acceptState === 'Declined';

    if (rawValidation.hasMalformedPriorSupportedValue || finding.priorSupportedValue !== null) {
      reopenedLines.push(
        formatReopenedLine(
          finding,
          linkedDecisions,
          decision,
          decisionValidation.hasMalformedConflictEvidence
        )
      );
      representedFindingIds.add(finding.findingId);
      continue;
    }

    if (finding.kind === 'exclusion') {
      if (
        finding.evidenceStatus === 'Confirmed' &&
        hasEvidence &&
        !conditional &&
        !hasConflict &&
        !isDeferred
      ) {
        excludedLines.push(formatExclusionLine(finding, isDeclined));
      } else {
        openLines.push(
          formatOpenFindingLine(
            finding,
            linkedDecisions,
            decision,
            hasEvidence,
            rawValidation.hasMalformedCondition,
            decisionValidation.hasMalformedConflictEvidence
          )
        );
        representedFindingIds.add(finding.findingId);
      }
      continue;
    }

    if (
      finding.evidenceStatus === 'Confirmed' &&
      hasEvidence &&
      !conditional &&
      !hasConflict &&
      !isDeferred
    ) {
      confirmedLines.push(formatConfirmedLine(finding, isDeclined));
      continue;
    }

    openLines.push(
      formatOpenFindingLine(
        finding,
        linkedDecisions,
        decision,
        hasEvidence,
        rawValidation.hasMalformedCondition,
        decisionValidation.hasMalformedConflictEvidence
      )
    );
    representedFindingIds.add(finding.findingId);
  }

  for (const openDecision of openDecisions) {
    const alreadyRepresented = openDecision.affectedFindingIds.some((id) =>
      representedFindingIds.has(id)
    );
    if (!alreadyRepresented) {
      openLines.push(formatOpenDecisionLine(openDecision));
    }
  }

  const sections: string[] = ['Project Brief'];

  if (confirmedLines.length > 0) {
    sections.push(['Confirmed requests:', ...confirmedLines].join('\n'));
  }
  if (reopenedLines.length > 0) {
    sections.push(
      ['Reopened / changed items (to be confirmed):', ...reopenedLines].join('\n')
    );
  }
  if (excludedLines.length > 0) {
    const launch = !project.activeRequest ||
      /\b(?:launch|go live|website|site|login|sign[ -]?in)\b/i.test(project.activeRequest.originalText);
    sections.push([launch ? 'Excluded from launch:' : 'Excluded from scope:', ...excludedLines].join('\n'));
  }
  if (openLines.length > 0) {
    sections.push(['Open items to confirm:', ...openLines].join('\n'));
  }

  const agreementLine = hasVerifiedClientAgreement(project)
    ? 'Client agreement: Explicit agreement recorded for accepted items.'
    : 'Client agreement: Unverified';
  sections.push(agreementLine);

  return sections.join('\n\n');
}

/**
 * Revision-checked wrapper around formatBrief that rejects stale or invalid
 * draft revisions before producing output.
 */
export function formatBriefChecked(
  project: Project,
  options?: FormatBriefOptions
): OutputCheckResult<string> {
  if (hasStaleRevision(project, options?.expectedDraftRevision)) {
    return {
      ok: false,
      reason: 'Draft revision is stale or invalid; regenerate the brief from the latest draft.',
    };
  }
  return {
    ok: true,
    value: formatBrief(project),
  };
}
