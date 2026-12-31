import type { Evidence, Project, ReplyChangeItem, Snapshot, Source } from '../contracts';
import { isPromptInjection } from '../analysis/extractors';
import { UNSAFE_NOTE_PATTERN } from '../analysis/suggestionValidator';
import { safePreview } from '../app/integration/reviewApi';
import { buildFindingLookup, hasValidEvidenceRecord, isEligibleWithResolvedDependencies,
  sanitizePublicLine } from './publicFields';

export type ChangeOption = 'ask' | 'separate' | 'later';

function shareable(line: string) {
  return !!line && line === sanitizePublicLine(line) && safePreview(line, 500, false) &&
    !isPromptInjection(line) && !UNSAFE_NOTE_PATTERN.test(line) && !/[\r\n<>]/.test(line);
}

function verified(project: Project, source: Source, e: Evidence) {
  return hasValidEvidenceRecord(e) && e.sourceId === source.sourceId &&
    e.sourceRevision === source.sourceRevision && source.originalText.slice(e.start, e.end) === e.quote &&
    project.clauses.some(c => c.clauseId === e.clauseId && c.sourceId === e.sourceId &&
      c.sourceRevision === e.sourceRevision && c.start <= e.start && e.end <= c.end &&
      c.text.slice(e.start - c.start, e.end - c.start) === e.quote);
}

// Only quote an actual public brief line. Snapshot field values also include
// private working values that might never have appeared in the client text.
function previousLine(sent: Snapshot, id: string, subject: string) {
  const raw = sent.reviewedFieldValues[id];
  if (!raw || !shareable(subject)) return null;
  const value = raw.replace(/^Excluded:\s*/i, '');
  if (!shareable(value)) return null;
  const prefix = subject.toLowerCase() === value.toLowerCase() ? subject : subject + ': ' + value;
  let section = '';
  for (const line of sent.exactClientText.split(/\r?\n/)) {
    if (!line.startsWith('- ')) {
      section = line;
      continue;
    }
    const body = line.slice(2);
    if (body !== prefix && !body.startsWith(prefix + ' (')) continue;
    if (!shareable(body)) continue;
    if (section === 'Confirmed requests:') return 'Listed in the brief: “' + body + '”';
    if (section === 'Excluded from launch:' || section === 'Excluded from scope:')
      return section + ' “' + body + '”';
  }
  return null;
}

export function scopeChange(project: Project, changes: readonly ReplyChangeItem[]) {
  const {activeRequest: request, reply, sentCopy: sent} = project;
  if (!request || !reply) return null;
  const baseline = sent && sent.projectId === project.projectId &&
    sent.sourceRevisions[request.sourceId] === request.sourceRevision &&
    (sent.sourceRevisions[reply.sourceId] ?? 0) < reply.sourceRevision &&
    sent.draftRevision < project.draftRevision ? sent : null;
  const {entries, byId, duplicateIds} = buildFindingLookup(project);
  const earlier = new Set<string>();
  const original = new Set<string>();
  const quotes: Evidence[] = [];
  const affected = new Set(changes.map(c => c.linkedFindingId));
  let omitted = false;

  for (const change of changes) {
    if (change.resolution !== 'open' || change.kind === 'unresolved') continue;
    const e = change.evidence;
    if (!e || e.quote !== change.replyQuote || !verified(project, reply, e) || !shareable(e.quote)) {
      omitted = true;
      continue;
    }
    const id = change.linkedFindingId;
    if (baseline && id && !duplicateIds.has(id) && change.sentValue &&
        baseline.reviewedFieldValues[id] === change.sentValue) {
      const item = byId.get(id)?.finding;
      const line = item && previousLine(baseline, id, item.subject);
      if (item && line) {
        earlier.add(line);
        const source = item.evidence.find(e => verified(project, request, e));
        if (source && shareable(source.quote) && !line.includes(source.quote) &&
            (item.value === change.sentValue || item.priorSupportedValue === change.sentValue))
          original.add(source.quote);
      }
    }
    if (!quotes.some(q => q.start <= e.start && q.end >= e.end)) {
      for (let i = quotes.length - 1; i >= 0; i--) {
        if (quotes[i]!.start >= e.start && quotes[i]!.end <= e.end) quotes.splice(i, 1);
      }
      quotes.push(e);
    }
  }
  if (!quotes.length) return null;
  // The comparison is best effort. Silence about a task is not evidence that
  // it survived a cancellation. Suppress reassurances when a removal is
  // unmatched (including older saved comparisons), even if another item was
  // successfully extracted from that reply.
  const removal = /\b(?:no longer|not (?:needed|required|wanted|in scope)|no need for|cancel(?:led|ed)?|drop|remove|omit|exclude|skip|leave out|without|won['’]t need|shouldn['’]t|(?:do not|don['’]t)\s+(?:want|need|include|add|build))\b/gi;
  const uncertainRemoval = project.clauses.some(c => {
    if (c.sourceId !== reply.sourceId || c.sourceRevision !== reply.sourceRevision) return false;
    const triggers = [...c.text.matchAll(removal)];
    if (!triggers.length) return false;
    // Every removal instruction inside the clause must link to a deliverable conflict;
    // matching just one ("Drop A and skip B") must not reassure about untouched items.
    const matchedQuotes = changes.filter(row =>
      row.kind === 'conflict' && row.linkedFindingId &&
      row.evidence && verified(project, reply, row.evidence) &&
      row.evidence.clauseId === c.clauseId &&
      byId.get(row.linkedFindingId)?.finding.kind === 'deliverable'
    ).map(row => row.evidence!);
    return triggers.some(match => {
      const tStart = c.start + match.index!;
      const tEnd = tStart + match[0].length;
      return !matchedQuotes.some(ev => ev.start <= tStart && ev.end >= tEnd);
    });
  });
  const unchanged = new Set<string>();
  if (baseline && !omitted && !uncertainRemoval) {
    const memo = new Map<string, boolean>();
    for (const entry of entries) {
      const f = entry.finding;
      const id = f.findingId;
      if (affected.has(id) || f.evidenceStatus !== 'Confirmed' || f.priorSupportedValue ||
          !isEligibleWithResolvedDependencies(entry, byId, duplicateIds, new Set(), memo) ||
          project.openDecisions.some(d => d.hasConflict && d.affectedFindingIds.includes(id)) ||
          baseline.reviewedFieldValues[id] !== f.value ||
          !baseline.decisions.some(d => d.findingId === id && d.acceptState === 'Accepted' &&
            d.reviewedRevision === f.findingRevision && !d.conflictEvidence.length) ||
          !previousLine(baseline, id, f.subject)?.startsWith('Listed') ||
          !f.evidence.length || !f.evidence.every(e => verified(project, request, e))) continue;
      unchanged.add(f.subject);
    }
  }
  return {revision:baseline?.draftRevision ?? null, earlier:[...earlier], original:[...original], unchanged:[...unchanged],
    quotes:quotes.sort((a,b) => a.start - b.start).map(e => e.quote), omitted};
}

export function changeMessage(data: NonNullable<ReturnType<typeof scopeChange>>, option: ChangeOption) {
  const parts = ['Thanks for the update. Could we confirm the scope before I adjust the brief?'];
  if (data.original.length) parts.push('From your original request\n' + data.original.map(q => '“' + q + '”').join('\n'));
  if (data.earlier.length) parts.push('From the brief I sent (revision ' + data.revision + ')\n' +
    data.earlier.join('\n'));
  parts.push('From your latest reply\n' + data.quotes.map(q => '“' + q + '”').join('\n'));
  if (data.unchanged.length)
    parts.push('I propose keeping these items as listed: ' + data.unchanged.join(', ') + '.');
  parts.push(option === 'separate' ? 'Would you like a separate estimate for this change, including any impact on timing?' :
    option === 'later' ? 'Would you prefer to leave this for a later phase and keep the current scope for now?' :
    'Should this replace anything in the current scope, be quoted separately or wait for a later phase?');
  parts.push('Client agreement: Unverified');
  return parts.join('\n\n');
}
