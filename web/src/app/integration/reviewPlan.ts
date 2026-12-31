import type { Evidence, Finding, Project } from '../../contracts';
import type { BriefRow } from './briefAnalysis';
import { extractQuantityTokens } from '../../analysis/quantity';
import { getDisputedIds } from '../state/selectors';
import { photoNoun } from '../../analysis/extractors';

function overlaps(a: Evidence, b: Evidence) {
  return a.sourceId === b.sourceId && a.sourceRevision === b.sourceRevision &&
    a.clauseId === b.clauseId && a.start < b.end && b.start < a.end;
}

function sameSpan(a: Evidence, b: Evidence) {
  return overlaps(a, b) && a.start === b.start && a.end === b.end;
}

const sameLabel = (a: Finding, b: Finding) =>
  a.subject.trim().toLowerCase() === b.subject.trim().toLowerCase();

// Only these fields have one default question for the project. Other missing
// items (e.g. a logo and a script) can share a field without sharing a purpose.
const singleGap = new Set(['budget', 'launchDate', 'approver']);

// Do not ask for a quantity already stated in the source. The contents,
// dimensions or delivery of that same item can still be legitimate gaps.
export function repeatsKnownCount(project: Project, anchor: Evidence, question: string): boolean {
  const query = /\b(?:how many|(?:number|quantity|count) of)\s+([\p{L}-]+)|\b([\p{L}-]+)\s+(?:count|quantity)\b/iu.exec(question);
  const term = (query?.[1] ?? query?.[2])?.toLowerCase().replace(/s$/u, '');
  if (!term) return false;
  const disputed = getDisputedIds(project);
  return project.findings.some(f => f.evidenceStatus === 'Confirmed' && !f.condition &&
    !f.priorSupportedValue && f.kind !== 'exclusion' && !disputed.has(f.findingId) &&
    f.evidence.some(e => overlaps(e, anchor) && extractQuantityTokens(e.quote).some(token => {
      const unit = /^[\s-]+([\p{L}]+)/u.exec(e.quote.slice(token.end))?.[1];
      return unit?.toLowerCase().replace(/s$/u,'') === term;
    })));
}

export function reviewPlan(project: Project, rows: readonly BriefRow[], fresh: boolean) {
  const disputed = getDisputedIds(project);
  const protectedIds = new Set(project.openDecisions.filter(d =>
    d.hasConflict || d.affectedFindingIds.length !== 1).flatMap(d => d.affectedFindingIds));

  return rows.map(row => {
    const {finding: next, anchor, status} = row;
    const matches = project.findings.filter(f => f.evidence.some(e => overlaps(e, anchor)));
    const existingConflict = matches.some(f => disputed.has(f.findingId) &&
      (f.field === next.field || f.evidence.some(e => sameSpan(e, anchor))));
    const sourceFact = matches.find(f => f.evidenceStatus === 'Confirmed' &&
      !f.condition && !f.priorSupportedValue && !disputed.has(f.findingId) && f.evidence.some(e =>
        sameSpan(e, anchor) || (overlaps(e, anchor) && e.start >= anchor.start && e.end <= anchor.end &&
          extractQuantityTokens(e.quote).length > 0 && (f.field === next.field ||
          anchor.quote.trim().split(/\s+/).length <= e.quote.trim().split(/\s+/).length + 2))));
    // A contextual quote for a missing decision is not itself a disputed claim.
    // A genuinely conflicting statement must remain open even with a known fact.
    const question = row.decision?.suggestedQuestion ?? '';
    // Suppress only a repeat of the supply question. Rights, counts, timing
    // and any additional images can still be genuinely undecided.
    const repeatsSupply = (status === 'missing' || status === 'unclear') &&
      /^(?:who (?:will |is going to )?(?:provide|send|supply|share)|(?:will|can) (?:you|the client) (?:provide|send|supply|share)) (?:the )?(?:photos?|photographs?|images?|pictures?)\s*\?$/i.test(question.trim()) &&
      project.findings.some(f => f.kind === 'asset' && f.owner === 'client' &&
        f.evidenceStatus === 'Confirmed' && !f.condition && !f.priorSupportedValue &&
        !disputed.has(f.findingId) && f.evidence.some(e=>photoNoun.test(e.quote)));
    const blocked = status !== 'missing' && existingConflict ? 'conflict' :
      repeatsSupply ? 'supported' :
      status === 'missing' && repeatsKnownCount(project,anchor,row.decision?.suggestedQuestion ?? '') ? 'supported' :
      status !== 'missing' && status !== 'conflict' && sourceFact &&
        (sourceFact.kind === 'exclusion' || next.evidenceStatus === 'Confirmed' ||
          sourceFact.evidence.some(e => overlaps(e,anchor) && extractQuantityTokens(e.quote).length > 0)) ? 'supported' :
      project.findings.some(f => f.field === next.field && f.kind === next.kind &&
        f.value === next.value && sameLabel(f, next) && f.evidenceStatus === next.evidenceStatus &&
        (next.evidenceStatus !== 'Missing' || !fresh)) ? 'duplicate' : null;

    const candidates = !fresh || blocked || status === 'conflict' ? [] : project.findings.filter(f => {
      if (disputed.has(f.findingId) || /^F-(?:manual|ai)-/.test(f.findingId)) return false;
      if (protectedIds.has(f.findingId) || f.kind === 'exclusion' || f.condition ||
          f.priorSupportedValue !== null || f.field !== next.field ||
          f.evidenceStatus === 'Confirmed' || f.findingRevision !== 1) return false;
      if (f.evidenceStatus === 'Missing') return sameLabel(f, next) || singleGap.has(f.field);
      return status !== 'missing' && f.evidence.some(e => sameSpan(e, anchor));
    });
    const related = status === 'conflict' && !blocked ? matches.filter(f =>
      f.field === next.field || f.evidence.some(e => sameSpan(e, anchor))) : [];
    return {row, blocked, candidates, related};
  });
}

// Preview and application share the same rules. The absence of a checkbox
// never authorises deletion. A replacement requires a selected matching row.
export function planChanges(project: Project, rows: readonly BriefRow[], fresh: boolean,
                            replace: readonly string[]) {
  const additions = reviewPlan(project, rows, fresh).filter(x => !x.blocked);
  const linked = new Set(additions.flatMap(x => x.related.map(f => f.findingId)));
  const replacements = new Map<string, {local: Finding; incoming: BriefRow}>();
  for (const {row, candidates} of additions) {
    for (const local of candidates) {
      if (!linked.has(local.findingId) && !replacements.has(local.findingId))
        replacements.set(local.findingId, {local, incoming:row});
    }
  }
  const kept = project.findings.filter(f => !replacements.has(f.findingId) || !replace.includes(f.findingId));
  const missing = [...kept, ...additions.map(x => x.row.finding)].filter(f => f.evidenceStatus === 'Missing').length;
  return {additions, replacements, kept, missing};
}
