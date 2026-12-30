import { useEffect, useRef, useState } from 'react';
import { validateSuggestionDetailed } from '../../analysis/suggestionValidator';
import type { AiRequest, Finding, Project } from '../../contracts';
import type { ReviewApiAdapter } from '../integration/adapters';
import { maskContact, safePreview } from '../integration/reviewApi';
import type { AddFindingPayload } from '../state/reducer';

interface Props {
  project: Project;
  api: ReviewApiAdapter;
  onAdd: (finding: AddFindingPayload) => void;
}

const messages = {
  error: 'Review unavailable or the response could not be verified.',
  timeout: 'The service took too long.',
  unavailable: 'Gemini review is temporarily unavailable. Try again later. You can still edit, copy and save locally.',
  refused: 'The service declined the review.',
  rate_limited: 'Review limit reached. Try again later. Editing, copying and saving still work locally.',
};

export function OptionalReview({project, api, onAdd}: Props) {
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [clauseId, setClauseId] = useState('');
  const [preview, setPreview] = useState('');
  const [eligible, setEligible] = useState(false);
  const [consent, setConsent] = useState(false);
  const [results,setResults] = useState<Finding[]>([]);
  const revision = useRef(0);
  const controller = useRef<AbortController | null>(null);
  const textarea = useRef<HTMLTextAreaElement>(null);
  const selected = project.clauses.find(c => c.clauseId === clauseId);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; controller.current?.abort(); };
  }, []);

  function reset(next: string) {
    controller.current?.abort();
    controller.current = null;
    revision.current++;
    setPreview(next);
    setBusy(false);
    setConsent(false);
    setResults([]);
    setNotice('');
  }

  async function check() {
    setBusy(true);
    const online = await api.checkReadiness();
    if (!mounted.current) return;
    setBusy(false);
    setReady(online);
    setNotice(online ? 'Choose one passage to review.' :
      'Review is off or unreachable. You can still edit, copy and save locally.');
  }

  async function review() {
    if (!selected || !ready || !consent || !eligible || !safePreview(preview) || controller.current) return;
    const task = new AbortController();
    controller.current = task;
    setBusy(true);
    setConsent(false);
    setResults([]);
    setNotice('Reviewing the masked passage…');
    const request: AiRequest = {
      projectId:project.projectId, draftRevision:project.draftRevision,
      sourceRevisions:{[selected.sourceId]:selected.sourceRevision},
      requestId:crypto.randomUUID(), maskRevision:revision.current,
      targetFindingRevisions:Object.fromEntries(project.findings.map(f => [f.findingId,f.findingRevision])),
      permittedClauseIds:[clauseId], permissionState:'granted',
    };
    try {
      const result = await api.submitMaskedReview(request, preview, task.signal);
      if (task.signal.aborted || controller.current !== task || !mounted.current ||
          request.maskRevision !== revision.current) return;
      if (result.status !== 'ok') {
        setNotice(messages[result.status] + ' Your draft is unchanged.');
        return;
      }
      const accepted: Finding[] = [];
      for (const suggestion of result.suggestions) {
        const check = validateSuggestionDetailed({activeProject:project,request,suggestion,maskedText:preview});
        if (check.valid && check.candidateFinding && !accepted.some(f => f.field === check.candidateFinding!.field &&
            f.evidence[0]?.start === check.mappedEvidence?.start)) accepted.push(check.candidateFinding);
      }
      const rejected = (result.rejected ?? 0) + result.suggestions.length - accepted.length;
      setResults(accepted);
      setNotice((accepted.length ? 'Check each suggestion against its quote. Adding one refreshes this review.' :
        'No new verified suggestions.') + (rejected ? ' Filtered out ' + rejected + ' item(s).' : ''));
    } catch {
      if (!task.signal.aborted) setNotice('Review unavailable. Your draft is unchanged.');
    } finally {
      if (controller.current === task && mounted.current) {
        setBusy(false);
        controller.current = null;
      }
    }
  }

  return <section className="ws-surface workspace-stack" aria-labelledby="review-title">
    <h2 id="review-title" className="ws-panel-title">Optional Gemini review</h2>
    <p className="decision-note">Local extraction works independently. Checking availability sends no client text.</p>
    {!ready && <button className="btn btn-secondary" disabled={busy} onClick={check} type="button">
      {busy ? 'Checking…' : 'Check availability'}
    </button>}
    {ready && <>
      <label className="field-group">Source passage
        <select className="editor-input" value={clauseId} onChange={e=>{
          const clause = project.clauses.find(c => c.clauseId === e.target.value);
          setClauseId(e.target.value);
          reset(maskContact(clause?.text ?? ''));
        }}>
          <option value="">Choose a request or reply passage</option>
          {project.clauses.map(c => <option key={c.clauseId} value={c.clauseId}>
            {c.displayLabel} · {maskContact(c.text).slice(0,70)}
          </option>)}
        </select>
      </label>
      {selected && <>
        <label htmlFor="masked-preview-input">Masked message preview</label>
        <textarea className="editor-input" ref={textarea} id="masked-preview-input" value={preview} readOnly rows={4} />
        <p className="decision-note">Only this passage and review identifiers go to the service. Gemini receives the masked passage. Select any remaining names, addresses or confidential details and hide them. Automatic masking can miss information. Provider policies still apply.</p>
        <div className="decision-actions">
          <button className="btn btn-secondary btn-sm" type="button" onClick={()=>{
            const box = textarea.current;
            if (!box || box.selectionStart === box.selectionEnd) {setNotice('Select some text in the preview first.'); return;}
            reset(preview.slice(0,box.selectionStart) + '[redacted]' + preview.slice(box.selectionEnd));
          }}>Hide selected text</button>
          <button className="btn btn-ghost btn-sm" type="button" onClick={()=>reset(maskContact(selected.text))}>Reset masking</button>
        </div>
        {!safePreview(preview) && <p role="alert">Check for sensitive text or choose a shorter passage with visible wording.</p>}
        <label className="checkbox-row"><input type="checkbox" checked={eligible} onChange={e=>{
          setEligible(e.target.checked); reset(preview);
        }}/>I meet the age and region requirements, have client permission for professional use and have approval for any applicable cost.</label>
        <label className="checkbox-row"><input type="checkbox" checked={consent} disabled={!eligible || busy || !safePreview(preview)}
          onChange={e=>setConsent(e.target.checked)}/>I checked this masked passage and allow one Gemini review. If Gemini is temporarily unavailable, the service may retry this passage up to twice.</label>
        {busy ? <button type="button" className="btn btn-secondary" onClick={()=>{
          reset(preview); setNotice('Stopped waiting. Text already sent cannot be recalled.');
        }}>Cancel review</button> : <button type="button" className="btn btn-primary" disabled={!consent || !eligible} onClick={review}>Review masked passage</button>}
      </>}
    </>}
    <p role="status" className="decision-note">{notice}</p>
    {results.map(f => <div key={f.findingId} className="suggestion-card">
      <div><strong>{f.field}</strong><p>“{f.evidence[0]?.quote}”</p><p>{f.value}</p></div>
      <div className="decision-actions">
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => onAdd({
          kind:f.kind,subject:f.subject,field:f.field,value:f.value,owner:'unknown',release:'unknown',
          evidenceStatus:'Unclear',evidence:f.evidence[0]!,
        })}>Add as unclear</button>
        <button type="button" className="btn btn-ghost btn-sm" onClick={()=>setResults(results.filter(r=>r!==f))}>Dismiss</button>
      </div>
    </div>)}
  </section>;
}
