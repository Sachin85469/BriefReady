import type { Clause, Evidence, Finding, OpenDecision, Project } from '../../contracts';
import { isQuestionField } from '../../analysis/types';
import { estimateForRange, estimateQuestion } from '../../analysis/uncertainty';
import { clientInputs, deadlineStart, isPromptInjection } from '../../analysis/extractors';
import { overlapsMilestone } from '../../analysis/dateContext';
import { UNSAFE_NOTE_PATTERN } from '../../analysis/suggestionValidator';
import { maskContact, safePreview } from './reviewApi';
import {regionalCondition,regionalNegative,regionalSupply,sourceLanguage} from '../../analysis/regional';

export interface BriefRow {
  finding: Finding;
  decision?: OpenDecision;
  anchor: Evidence;
  status: string;
}

export function requestClauses(project: Project) {
  const source = project.activeRequest;
  if (!source) return [];
  const clauses = project.clauses.filter(c =>
    c.sourceId === source.sourceId && c.sourceRevision === source.sourceRevision);
  let end = 0;
  for (const c of clauses) {
    if (c.start < end || source.originalText.slice(end, c.start).trim() ||
        source.originalText.slice(c.start, c.end) !== c.text) return [];
    end = c.end;
  }
  // Never claim to review the whole message after skipping a passage.
  return source.originalText.slice(end).trim() ? [] : clauses;
}

export function maskRequest(clauses: readonly Clause[]) {
  // Mask before splitting to catch secrets or contact information spanning a line break.
  const separator = '\n';
  const joined = clauses.map(c => c.text).join(separator);
  const masked = maskContact(joined).split(separator);
  if (masked.length === clauses.length && clauses.every((c,i) => maskContact(c.text) === masked[i]))
    return masked;
  // If masking crosses a boundary, hide every affected line rather than exposing fragments.
  return clauses.map(() => '[redacted]');
}

const labels = ['explicit','excluded','unclear','missing','conditional','conflict'];
const kinds = ['fact','deliverable','date','budget','asset','constraint'];
const unsafe = /[\u0000-\u001f\u007f-\u009f<>[\]{}]/;
const qualifying = /\b(?:if|unless|pending|subject to|provided that|maybe|might|possibly|optional|only after|once approved|not|never|without|exclude[ds]?|no|don['’]t|cannot|later)\b|[?？]/iu;

function uniqueOffset(input: string, quote: string) {
  const i = input.indexOf(quote);
  return i >= 0 && input.indexOf(quote, i + 1) < 0 ? i : -1;
}

export function readBriefRows(rows: readonly unknown[], clauses: readonly Clause[],
                              passages: readonly string[], project: Project): BriefRow[] {
  const result: BriefRow[] = [];
  const locale=sourceLanguage(project.activeRequest?.originalText);
  const seen = new Set<string>();
  const numbers = (s:string) => new Set(s.match(/\d+(?:[.,]\d+)*/g) ?? []);
  const requestNumbers = numbers(passages.join('\n'));
  const disputed = new Set(project.openDecisions.filter(d => d.hasConflict).flatMap(d => d.affectedFindingIds));
  const conflictEvidence = project.findings.filter(f => disputed.has(f.findingId)).flatMap(f => f.evidence);
  for (const [index, raw] of rows.entries()) {
    if (!raw || typeof raw !== 'object' || index >= 16) continue;
    const row = raw as Record<string,unknown>;
    const {clause_id:id, field, quote, note, question, kind, owner, release, status} = row;
    if (typeof id !== 'string' || !/^c[1-9]\d{0,2}$/.test(id) ||
        row.requires_human_review !== true || row.tool_name !== 'check_scope' ||
        typeof field !== 'string' || !isQuestionField(field) ||
        typeof status !== 'string' || !labels.includes(status) ||
        typeof kind !== 'string' || !kinds.includes(kind) ||
        (owner !== 'freelancer' && owner !== 'client' && owner !== 'unknown') ||
        (release !== 'launch' && release !== 'later' && release !== 'unknown') ||
        typeof note !== 'string' || !note.trim() || note.length > 80 ||
        typeof question !== 'string' || question.length > 240 ||
        (question && !/[?？؟]$/u.test(question)) ||
        typeof quote !== 'string' || !quote.trim() || quote.length > 500 ||
        [note, question, quote].some(s => unsafe.test(s) || isPromptInjection(s) ||
          UNSAFE_NOTE_PATTERN.test(s) || !safePreview(s, 500, false))) continue;

    const pos = Number(id.slice(1)) - 1;
    const c = clauses[pos], masked = passages[pos];
    if (!c || !masked || isPromptInjection(c.text)) continue;
    const offset = uniqueOffset(masked, quote);
    const original = uniqueOffset(c.text, quote);
    if (offset < 0 || offset !== row.start || offset + quote.length !== row.end || original < 0) continue;
    if (status !== 'missing' && (kind === 'date' || field === 'launchDate') &&
        overlapsMilestone(c.text, original, original + quote.length)) continue;
    const evidenceNumbers = numbers(quote);
    if ([...numbers(note)].some(n => !evidenceNumbers.has(n)) ||
        [...numbers(question)].some(n => !requestNumbers.has(n))) continue;
    const key = JSON.stringify([id,quote,note.toLowerCase()]);
    if (seen.has(key)) continue;
    seen.add(key);
    const estimate = estimateForRange(c.text, original, original + quote.length);
    // Re-anchor only when the whole span is also visible in the approved preview.
    const bound = kind === 'date' || field === 'launchDate' ? deadlineStart(c.text,original) : original;
    const left = estimate ? Math.min(bound, estimate.start) : bound;
    const right = estimate ? Math.max(original + quote.length, estimate.end) : original + quote.length;
    const complete = c.text.slice(left, right);
    if (complete !== quote && (complete.length > 500 || unsafe.test(complete) ||
        UNSAFE_NOTE_PATTERN.test(complete) ||
        masked.slice(offset - (original - left), offset + right - original) !== complete ||
        !safePreview(complete, 500, false))) continue;
    const start = c.start + left;
    const anchor = {sourceId:c.sourceId, sourceRevision:c.sourceRevision, clauseId:c.clauseId,
      start, end:start + complete.length, quote:complete};
    const missing = status === 'missing';
    const excluded = status === 'excluded' &&
      /\b(?:no|not|never|without|exclude[ds]?|omit|skip|remove|drop|don['’]t)\b/i.test(complete) &&
      !/\b(?:if|unless|but|except|have no|has no|no more than|no later than)\b/i.test(c.text);
    let context = c.text;
    if (owner === 'client' && (kind === 'fact' || kind === 'asset')) {
      const prefix = context.split(/\s+but\s+(?:(?:we|i|they)\s+)?(?:have|has)\s+no\b/i, 1)[0]!;
      if (prefix.includes(quote) && !/\b(?:if|unless|except|pending|provided|subject to)\b|[?？]/i.test(context))
        context = prefix;
    }
    const explicit = status === 'explicit' && !estimate && !qualifying.test(context) &&
      !regionalNegative.test(context) && !regionalCondition.test(context) &&
      !(kind==='deliverable' && owner==='freelancer' && regionalSupply.test(context)) &&
      !(kind === 'deliverable' && owner === 'freelancer' &&
        (clientInputs(c.text).some(input => input.start < right && input.end > left) ||
          /\b(?:we|i|the client)\s+(?:will|can|shall|must|['’]ll)?\s*(?:provide|supply|send|share|handle)\b/iu.test(context)));
    const open = !explicit && !excluded;
    if ((!open && question) || (['conditional','conflict','missing'].includes(status) && !question)) continue;
    // A quote from one side of a contradiction cannot settle the other side.
    if (!open && conflictEvidence.some(e => e.sourceId === anchor.sourceId &&
        e.sourceRevision === anchor.sourceRevision && e.clauseId === anchor.clauseId &&
        e.start < anchor.end && anchor.start < e.end)) continue;

    const findingId = 'F-ai-' + project.draftRevision + '-' + (index + 1);
    const finding: Finding = {
      findingId, findingRevision:1, field,
      // The checklist prints the title. A generated title cannot add a service
      // or technology to an otherwise genuine deliverable quotation.
      subject:explicit && kind === 'deliverable' ? complete : note,
      // The client wording is the value. A generated label or question is never evidence.
      value:missing ? 'Not specified' : complete, unit:null,
      kind:excluded ? 'exclusion' : open && kind === 'deliverable' ? 'constraint' : kind as Finding['kind'],
      owner:open || excluded ? 'unknown' : owner, release, condition:null,
      evidenceStatus:missing ? 'Missing' : open ? 'Unclear' : 'Confirmed',
      evidence:missing ? [] : [anchor], priorSupportedValue:null,
    };
    const decision: OpenDecision | undefined = open ? {
      decisionId:'d-' + findingId, affectedFindingIds:[findingId],
      affectedFindingRevisions:{[findingId]:1}, field, subject:note,
      release, hasConflict:status === 'conflict',
      possibleFeeChange:kind === 'budget' || (estimate !== undefined && estimate.type !== 'timing'),
      sourceOrder:start, suggestedQuestion:question || (locale==='hi' ? '“'+note+'” के बारे में क्या तय करना है?' :
        locale==='mr' ? '“'+note+'” बद्दल काय ठरवायचे आहे?' : estimate ? estimateQuestion(estimate, complete)
        : 'Could you clarify “' + note + '” for this project?'),
    } : undefined;
    result.push({finding, decision, anchor, status: open && (status === 'explicit' || status === 'excluded') ? 'unclear' : status});
  }
  return result;
}
