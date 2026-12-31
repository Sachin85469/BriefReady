import {useCooldown} from '../integration/cooldown';
import { useEffect, useRef, useState, type RefObject } from 'react';
import { validateSuggestionDetailed } from '../../analysis/suggestionValidator';
import type { AiRequest, Finding, Project } from '../../contracts';
import type { ReviewApiAdapter } from '../integration/adapters';
import { maskContact, safePreview } from '../integration/reviewApi';
import { repeatsKnownCount } from '../integration/reviewPlan';
import { useLanguage } from '../i18n';
import { REVIEW } from '../i18n/review';
import { PASSAGE } from '../i18n/passageReview';
import type { AddFindingPayload } from '../state/reducer';

// Held in the open workspace only. A completed review grants no permission to send again.
export interface PassageReview {
  key: string;
  clauseId: string;
  preview: string;
  results: Finding[];
  notice: Notice;
}

interface Props {
  project: Project;
  api: ReviewApiAdapter;
  onAdd: (finding: AddFindingPayload) => void;
  reviewKey: string;
  cache?: RefObject<PassageReview | null> | undefined;
}

type Notice = { message: keyof typeof REVIEW.en | keyof typeof PASSAGE.en; failure?: boolean; filtered?: number };

export function OptionalReview({project, api, onAdd, reviewKey, cache}: Props) {
  const { language } = useLanguage();
  const t = {...REVIEW[language], ...PASSAGE[language]};
  const [completed, setCompleted] = useState(() =>
    cache?.current?.key === reviewKey ? cache.current : null);
  const [ready, setReady] = useState(!!completed);
  const retry=useCooldown('review',language);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice|null>(completed?.notice ?? null);
  const [clauseId, setClauseId] = useState(completed?.clauseId ?? '');
  const [preview, setPreview] = useState(completed?.preview ?? '');
  const [eligible, setEligible] = useState(false);
  const [consent, setConsent] = useState(false);
  const results = completed?.results ?? [];
  const revision = useRef(0);
  const controller = useRef<AbortController | null>(null);
  const textarea = useRef<HTMLTextAreaElement>(null);
  const selected = project.clauses.find(c => c.clauseId === clauseId);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; controller.current?.abort(); };
  }, []);

  function remember(review: PassageReview | null) {
    if (cache) cache.current = review;
    setCompleted(review);
    setNotice(review?.notice ?? null);
  }

  function reset(next: string) {
    controller.current?.abort();
    controller.current = null;
    revision.current++;
    setPreview(next);
    setBusy(false);
    setConsent(false);
    remember(null);
  }

  async function check() {
    setBusy(true);
    const online = await api.checkReadiness().catch(() => false);
    if (!mounted.current) return;
    setBusy(false);
    setReady(online);
    setNotice({message:online ? 'prompt' : 'offline'});
  }

  async function review() {
    if (!selected || !ready || !consent || !eligible || !safePreview(preview) || controller.current) return;
    const task = new AbortController();
    controller.current = task;
    setBusy(true);
    setConsent(false);
    remember(null);
    setNotice({message:'working'});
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
        setNotice({message:result.status, failure:true});
        return;
      }
      const accepted: Finding[] = [];
      for (const suggestion of result.suggestions) {
        const check = validateSuggestionDetailed({activeProject:project,request,suggestion,maskedText:preview});
        if (check.valid && check.candidateFinding && check.mappedEvidence &&
            !repeatsKnownCount(project,check.mappedEvidence,check.candidateFinding.value) &&
            !accepted.some(f => f.field === check.candidateFinding!.field &&
            f.evidence[0]?.start === check.mappedEvidence?.start)) accepted.push(check.candidateFinding);
      }
      const rejected = (result.rejected ?? 0) + result.suggestions.length - accepted.length;
      const summary: Notice = {message:accepted.length ? 'ready' : 'empty', filtered:rejected};
      remember({key:reviewKey, clauseId, preview, results:accepted, notice:summary});
    } catch {
      if (!task.signal.aborted) setNotice({message:'error',failure:true});
    } finally {
      if (controller.current === task && mounted.current) {
        setBusy(false);
        controller.current = null;
      }
    }
  }

  return <section className="ws-surface workspace-stack" aria-labelledby="review-title">
    <h2 id="review-title" className="ws-panel-title">{t.heading}</h2>
    <p className="decision-note">{t.intro}</p>
    {!ready && <button className="btn btn-secondary" disabled={busy} onClick={check} type="button">
      {busy ? t.checking : t.check}
    </button>}
    {ready && <>
      <label className="field-group">{t.passage}
        <select className="editor-input" style={{height:"auto", minHeight:"44px",maxHeight:"3.5rem",maxWidth:"100%"}} value={clauseId} onChange={e=>{
          const clause = project.clauses.find(c => c.clauseId === e.target.value);
          setClauseId(e.target.value);
          reset(maskContact(clause?.text ?? ''));
        }}>
          <option value="">{t.choose}</option>
          {project.clauses.map(c => <option key={c.clauseId} value={c.clauseId}>
            {c.displayLabel} · {maskContact(c.text).slice(0,70)}
          </option>)}
        </select>
      </label>
      {selected && <>
        <label htmlFor="masked-preview-input">{t.preview}</label>
        <textarea className="editor-input" ref={textarea} id="masked-preview-input" value={preview} readOnly rows={4} />
        <p className="decision-note">{t.privacy}</p>
        <div className="decision-actions">
          <button className="btn btn-secondary btn-sm" type="button" onClick={()=>{
            const box = textarea.current;
            if (!box || box.selectionStart === box.selectionEnd) {setNotice({message:'selectText'}); return;}
            reset(preview.slice(0,box.selectionStart) + '[redacted]' + preview.slice(box.selectionEnd));
          }}>{t.hide}</button>
          <button className="btn btn-ghost btn-sm" type="button" onClick={()=>reset(maskContact(selected.text))}>{t.reset}</button>
        </div>
        {!safePreview(preview) && <p role="alert">{t.unsafe}</p>}
        <label className="checkbox-row"><input type="checkbox" checked={eligible} onChange={e=>{
          setEligible(e.target.checked); reset(preview);
        }}/>{t.eligible}</label>
        <label className="checkbox-row"><input type="checkbox" checked={consent} disabled={!eligible || busy || !safePreview(preview)}
          onChange={e=>setConsent(e.target.checked)}/>{t.consent}</label>
        {busy ? <button type="button" className="btn btn-secondary" onClick={()=>{
          reset(preview); setNotice({message:'stop'});
        }}>{t.cancel}</button> : <button type="button" className="btn btn-primary" disabled={!!retry || !consent || !eligible} onClick={review}>{t.run}</button>}
      </>}
    </>}
    {retry && <strong className="retry-info" role="timer">{retry}</strong>}
    <p role="status" className="decision-note">{notice && !retry && <>
      {t[notice.message]} {notice.failure && t.unchanged}
      {!!notice.filtered && <span> {t.filtered} · {notice.filtered}</span>}
    </>}</p>
    {results.map(f => <div key={f.findingId} className="suggestion-card">
      <div><strong>{f.field}</strong><p>“{f.evidence[0]?.quote}”</p><p>{f.value}</p></div>
      <div className="decision-actions">
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => onAdd({
          kind:f.kind,subject:f.subject,field:f.field,value:f.value,owner:'unknown',release:'unknown',
          evidenceStatus:'Unclear',evidence:f.evidence[0]!,
        })}>{t.add}</button>
        <button type="button" className="btn btn-ghost btn-sm" onClick={()=>{
          if (!completed) return;
          const remaining = results.filter(r => r !== f);
          remember({...completed, results:remaining, notice:remaining.length ? completed.notice : {message:'cleared'}});
        }}>{t.dismiss}</button>
      </div>
    </div>)}
  </section>;
}
