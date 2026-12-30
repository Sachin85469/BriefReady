import { EvidenceQuote } from './EvidenceQuote';
import { useEffect, useRef, useState } from 'react';
import type { AiRequest, Project } from '../../contracts';
import type { ReviewApiAdapter } from '../integration/adapters';
import { maskRequest, readBriefRows, requestClauses, type BriefRow } from '../integration/briefAnalysis';
import { safePreview } from '../integration/reviewApi';
import { canRefineInitialDraft, type AppState } from '../state/reducer';

export type ApplyBrief = (base: Project, rows: BriefRow[], keep: string[]) => void;

const failure = {
  unavailable:'Gemini is temporarily unavailable.', rate_limited:'The review limit has been reached.',
  error:'The response could not be verified.', refused:'Gemini declined the request.',
  timeout:'The review timed out.',
};

export function FullRequestReview({state, api, apply}: {state: AppState; api: ReviewApiAdapter; apply: ApplyBrief}) {
  const p = state.project;
  const clauses = requestClauses(p);
  const fresh = canRefineInitialDraft(state);
  const [expanded, open] = useState(false);
  const [passages, setPassages] = useState(() => maskRequest(clauses));
  const [eligible, declare] = useState(false);
  const [consent, permit] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, notify] = useState('');
  const [rows, present] = useState<BriefRow[]>([]);
  const [selected, select] = useState<string[]>([]);
  const [keep, retain] = useState<string[]>([]);
  const pending = useRef<AbortController | null>(null);
  const maskRevision = useRef(1);
  const box = useRef<HTMLTextAreaElement>(null);
  const preview = passages.join('\n');
  const tooLarge = passages.length > 120 || new TextEncoder().encode(JSON.stringify(passages)).length +
    600 + passages.length * 34 > 32768;
  const safe = clauses.length > 0 && !tooLarge && safePreview(preview,20000);
  useEffect(() => () => pending.current?.abort(), []);

  function reset(next: string[]) {
    pending.current?.abort();
    pending.current = null;
    setPassages(next);
    maskRevision.current++;
    present([]);
    permit(false);
    notify('');
    setBusy(false);
  }

  function hide() {
    const area = box.current;
    if (!area || area.selectionStart === area.selectionEnd) {
      notify('Select text in the preview first.');
      return;
    }
    let offset = 0;
    reset(passages.map(text => {
      const from = Math.max(0, area.selectionStart - offset);
      const to = Math.min(text.length, area.selectionEnd - offset);
      offset += text.length + 1;
      return from >= to ? text : text.slice(0,from) + '[redacted]' + text.slice(to);
    }));
  }

  async function analyze() {
    const source = p.activeRequest;
    if (!consent || !source || !eligible || !safe || !api.submitBrief || pending.current) return;
    const task = new AbortController();
    pending.current = task;
    setBusy(true);
    permit(false);
    notify('Checking the request and drafting questions…');
    const request: AiRequest = {
      projectId:p.projectId, draftRevision:p.draftRevision, sourceRevisions:{[source.sourceId]:source.sourceRevision},
      requestId:crypto.randomUUID(), maskRevision:maskRevision.current,
      targetFindingRevisions:Object.fromEntries(p.findings.map(f => [f.findingId,f.findingRevision])),
      permittedClauseIds:clauses.map(c => c.clauseId), permissionState:'granted',
    };
    try {
      const result = await api.submitBrief(request,passages,task.signal);
      if (task.signal.aborted || pending.current !== task) return;
      if (result.status !== 'ok') {
        notify(failure[result.status] + ' Your local draft is unchanged. You can keep working or try again later.');
        return;
      }
      const valid = readBriefRows(result.suggestions,clauses,passages,p)
        .filter(r => !p.findings.some(f => (f.kind === 'exclusion' && r.finding.kind === 'exclusion' &&
          f.evidence.some(e => e.clauseId === r.anchor.clauseId &&
            (r.anchor.quote.toLowerCase().includes(f.subject.toLowerCase()) ||
             r.anchor.quote.toLowerCase().includes(f.value.replace(/^Excluded: /i,'').toLowerCase())))) ||
          (!fresh && f.field === r.finding.field && f.kind === r.finding.kind && f.value === r.finding.value)));
      const filtered = (result.rejected ?? 0) + result.suggestions.length - valid.length;
      // A single sentence can describe several separate decisions. Keep uncovered
      // phrases even when a different part of their sentence produced a result.
      const covered = valid.filter(r => r.finding.evidence.length).map(r => r.anchor);
      present(valid);
      select(valid.map(r => r.finding.findingId));
      retain(p.findings.filter(f => f.kind === 'exclusion' ||
        (f.evidenceStatus === 'Missing' && !valid.some(r => r.finding.field === f.field) &&
          ['budget','approver','launchDate'].includes(f.field)) ||
        f.evidence.some(e => !covered.some(a => a.clauseId === e.clauseId &&
          a.start <= e.start && a.end >= e.end)) || !fresh ||
        p.openDecisions.some(d => d.hasConflict && d.affectedFindingIds.includes(f.findingId))
      ).map(f => f.findingId));
      notify((valid.length ? 'Check the labels, quotes and questions. Nothing has been applied yet.' +
        (result.suggestions.length === 16 ? ' Review limit reached. Check for omissions.' : '') :
        'No verifiable items returned. Your local draft is unchanged.') +
        (filtered ? ' Filtered out ' + filtered + ' item(s).' : ''));
    } catch {
      if (!task.signal.aborted) notify('Review failed. Your local draft is unchanged.');
    } finally {
      if (pending.current === task) { pending.current = null; setBusy(false); }
    }
  }

  if (!api.available || !api.submitBrief || !p.activeRequest || p.reply || state.replyText) return null;
  const toggle = (arr: string[],id: string) => arr.includes(id) ? arr.filter(x => x !== id) : [...arr,id];
  return <section className="ws-surface workspace-stack brief-analysis" aria-label="Full request analysis">
    <div className="decision-actions">
      <button type="button" className="btn btn-secondary" aria-expanded={expanded} onClick={() => {
        if (expanded) {reset(maskRequest(clauses)); declare(false);}
        open(!expanded);
      }}>{expanded ? 'Close Gemini review' : 'Review full request with Gemini'}</button>
      {!expanded && <span className="decision-note">Optional · Preview what will be shared first.</span>}
    </div>
    {expanded && <>
      {!rows.length && <>
        <label className="field-group">Masked request
          <textarea readOnly ref={box} className="editor-input" rows={5} value={preview} />
        </label>
        <p className="decision-note">Only these request passages and review identifiers go to the backend. Gemini receives the masked text. Hide remaining names and confidential details first. Private notes and replies stay local.</p>
        <div className="decision-actions">
          <button type="button" className="btn btn-secondary btn-sm" disabled={busy} onClick={hide}>Hide selection</button>
          <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={()=>reset(maskRequest(clauses))}>Reset preview</button>
        </div>
        {!safe && <p role="alert">{tooLarge ? 'Too long for one review.' : 'Could not safely prepare the entire request.'} Use individual passages in Privacy or keep working locally.</p>}
        <label className="checkbox-row"><input type="checkbox" checked={eligible} disabled={busy}
          onChange={e=>{declare(e.target.checked);permit(false);}}/>I meet age and region requirements and have permission for professional use and any applicable cost.</label>
        <label className="checkbox-row"><input type="checkbox" checked={consent} disabled={!safe || !eligible || busy}
          onChange={e=>permit(e.target.checked)}/>I checked the masked request and allow one full Gemini analysis, with up to two retries for temporary unavailability.</label>
        <div className="decision-actions">{busy
          ? <button type="button" className="btn btn-secondary" onClick={()=>{reset(passages);notify('Stopped waiting. Text already sent cannot be recalled.');}}>Cancel analysis</button>
          : <button type="button" className="btn btn-primary" disabled={!safe || !eligible || !consent} onClick={analyze}>Analyze masked request</button>}
        </div>
      </>}
      <p className="decision-note" role="status" data-checking={busy}>{notice}</p>
      {rows.length > 0 && <>
        <h3>Proposed items</h3>
        {rows.map(({finding:f,anchor,decision,status}) => <div key={f.findingId} className="brief-candidate">
          <label className="checkbox-row"><input type="checkbox" checked={selected.includes(f.findingId)}
            onChange={()=>{
              if (selected.includes(f.findingId)) {
                // Declining a replacement should leave the underlying local item in the draft.
                const restore = p.findings.filter(local => local.evidence.some(e =>
                  e.clauseId === anchor.clauseId && anchor.start <= e.start && anchor.end >= e.end) ||
                  (local.evidenceStatus === 'Missing' && local.field === f.field));
                retain([...new Set([...keep,...restore.map(local => local.findingId)])]);
              }
              select(toggle(selected,f.findingId));
            }}/><strong>{f.subject}</strong> · {status} · {f.owner}</label>
          <p>{status === 'missing' ? 'Context only' : 'Source'} · {f.evidenceStatus === 'Unclear'
            ? <EvidenceQuote text={anchor.quote}/> : <>“{anchor.quote}”</>}</p>
          {decision && <p>{decision.suggestedQuestion}</p>}
        </div>)}
        {fresh && p.findings.length > 0 && <>
          <h3>Local items to keep</h3>
          <p className="decision-note">Unchecked local items and their questions will be replaced. Exclusions and conflicts stay. Keep anything Gemini missed.</p>
          {p.findings.map(f => <label className="checkbox-row" key={f.findingId}>
            <input type="checkbox" checked={keep.includes(f.findingId)}
              disabled={f.kind === 'exclusion' || p.openDecisions.some(d => d.hasConflict && d.affectedFindingIds.includes(f.findingId))}
              onChange={()=>retain(toggle(keep,f.findingId))}/>
            {f.subject} · {f.value}</label>)}
        </>}
        {!fresh && <p>Existing edits and decisions will stay. Select only new items to avoid duplicates.</p>}
        <p className="decision-note">Applying these items does not accept deliverables. Approve tasks individually below.</p>
        <div className="decision-actions">
          <button type="button" disabled={!selected.length} className="btn btn-primary" onClick={()=>{
            apply(p,rows.filter(r => selected.includes(r.finding.findingId)),keep);
          }}>Apply reviewed items</button>
          <button type="button" className="btn btn-secondary" onClick={()=>reset(passages)}>Discard suggestions</button>
        </div>
      </>}
    </>}
  </section>;
}
