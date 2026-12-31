import { buildExclusionItems } from '../../analysis/extractors';
import { extractQuantityTokens } from '../../analysis/quantity';
import { estimates } from '../../analysis/uncertainty';
import type { Finding, Project, ReplyChangeItem, ReviewDecision } from '../../contracts';

function links(project: Project, change: ReplyChangeItem) {
  const ev = change.evidence;
  if (!ev || !change.linkedFindingId || ev.sourceId !== project.reply?.sourceId ||
      ev.sourceRevision !== project.reply.sourceRevision || change.replyQuote !== ev.quote ||
      ev.start < 0 || ev.end <= ev.start || ev.end > project.reply.originalText.length ||
      project.reply.originalText.slice(ev.start, ev.end) !== ev.quote) return null;
  const original = project.findings.find(f => f.findingId === change.linkedFindingId);
  if (!original) return null;
  const matches = project.openDecisions.filter(d => d.decisionId.startsWith('d-reply-') &&
    d.hasConflict && d.field === change.field && d.affectedFindingIds.includes(original.findingId));
  for (const decision of matches) {
    const candidate = project.findings.find(f => decision.affectedFindingIds.includes(f.findingId) &&
      f.evidence.some(e => e.sourceId === ev.sourceId && e.sourceRevision === ev.sourceRevision &&
        e.clauseId === ev.clauseId && e.start === ev.start && e.end === ev.end && e.quote === ev.quote));
    if (!candidate || candidate.findingRevision !== decision.affectedFindingRevisions[candidate.findingId] ||
        original.findingRevision !== decision.affectedFindingRevisions[original.findingId]) continue;
    const quantity = candidate === original && change.kind === 'changed' && !!candidate.priorSupportedValue;
    if (!quantity && (candidate === original || change.kind !== 'conflict' ||
        decision.affectedFindingIds.length !== 2)) continue;
    return {decision, original, candidate, quantity};
  }
  return null;
}

// Editing a finding also updates its decision revision. That does not make the
// new wording part of the client's reply, even if the original quote survives.
function matchesReply(candidate: Finding, quote: string, quantity: boolean) {
  if (quantity) {
    return candidate.findingRevision === 2 && extractQuantityTokens(quote).some(token =>
      candidate.value === `${token.value} ${candidate.unit ?? 'banners'} requested (pending confirmation)`);
  }
  if (candidate.findingRevision !== 1 || candidate.priorSupportedValue) return false;
  if (candidate.value === quote) return true;
  return candidate.kind === 'exclusion' && buildExclusionItems(quote).some(item =>
    candidate.value === `Excluded: ${item.phrase}`);
}

export function replyOptions(project: Project, row: ReplyChangeItem) {
  const pair = links(project, row);
  if (!pair) return null;
  const canUse = matchesReply(pair.candidate, row.replyQuote ?? '', pair.quantity) &&
    !pair.candidate.condition && pair.candidate.kind !== 'constraint' &&
    !estimates(row.replyQuote ?? '').length &&
    !/\b(?:maybe|possibly|if|unless|provided|pending|subject to|only after|depending on)\b|\?/i.test(row.replyQuote ?? '');
  return {canUse};
}

/** A choice settles one conflict in this working draft. It never grants acceptance. */
export function applyReplyChoice(project: Project, row: ReplyChangeItem, choice: 'original' | 'reply') {
  const pair = links(project, row);
  if (!pair || (choice === 'reply' && !replyOptions(project, row)?.canUse)) return null;
  const {decision, original, candidate, quantity} = pair;
  const retained = choice === 'reply' ? candidate : original;
  const removed = quantity ? null : (choice === 'reply' ? original : candidate).findingId;
  const evidence = quantity ? retained.evidence.filter(e =>
    (e.sourceId === project.reply?.sourceId) === (choice === 'reply')) : retained.evidence;
  if (!evidence.length) return null;
  const replacement: Finding = {
    ...retained, evidence,
    findingRevision: retained.findingRevision + 1,
    value: quantity && choice === 'original' ? original.priorSupportedValue! :
      retained.value.replace(/\s*\(pending confirmation\)$/i, ''),
    priorSupportedValue: null,
    evidenceStatus: quantity || choice === 'reply' ? 'Confirmed' : retained.evidenceStatus,
  };
  const findings = project.findings.filter(f => f.findingId !== removed)
    .map(f => f === retained ? replacement : f);
  const decisions: Record<string, ReviewDecision> = {};
  for (const d of Object.values(project.decisions)) {
    if (d.findingId === removed) continue;
    decisions[d.findingId] = {
      ...d, dependencyIds: d.dependencyIds.filter(id => id !== removed),
      ...(d.findingId === retained.findingId ? {
        reviewedRevision: replacement.findingRevision, acceptState: 'Pending', agreementState: 'Unverified',
        conflictEvidence: row.evidence
          ? d.conflictEvidence.filter(e => !(
              e.sourceId === row.evidence!.sourceId &&
              e.sourceRevision === row.evidence!.sourceRevision &&
              e.clauseId === row.evidence!.clauseId &&
              e.start === row.evidence!.start &&
              e.end === row.evidence!.end &&
              e.quote === row.evidence!.quote
            ))
          : d.conflictEvidence,
      } : {}),
    };
  }
  const openDecisions = project.openDecisions.filter(d => d !== decision).flatMap(d => {
    const ids = d.affectedFindingIds.filter(id => id !== removed);
    if (!ids.length && d.affectedFindingIds.length) return [];
    return [{...d, affectedFindingIds: ids, affectedFindingRevisions: Object.fromEntries(
      ids.map(id => [id, id === retained.findingId ? replacement.findingRevision : d.affectedFindingRevisions[id]!])
    )}];
  });
  const next: Project = {...project, draftRevision: project.draftRevision + 1, findings, decisions,
    openDecisions, questions: project.questions.filter(q => !q.affectedDecisionIds.includes(decision.decisionId))};
  return {project: next, removed, replacement};
}
