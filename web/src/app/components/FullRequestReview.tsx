import {useCooldown} from '../integration/cooldown';
import { EvidenceQuote } from './EvidenceQuote';
import { useEffect, useRef, useState } from 'react';
import type { AiRequest, Project } from '../../contracts';
import type { ReviewApiAdapter } from '../integration/adapters';
import { maskRequest, readBriefRows, requestClauses, type BriefRow } from '../integration/briefAnalysis';
import { safePreview } from '../integration/reviewApi';
import { planChanges, reviewPlan } from '../integration/reviewPlan';
import { canRefineInitialDraft, type AppState } from '../state/reducer';

import { useLanguage } from '../i18n';
import { REVIEW } from '../i18n/review';

export type ApplyBrief = (base: Project, rows: BriefRow[], replace: string[]) => void;

type Notice = {
  message: keyof typeof REVIEW.en;
  failure?: boolean;
  limited?: boolean;
  filtered?: number;
};

export function FullRequestReview({state, api, apply, visible = true}: {state: AppState; api: ReviewApiAdapter; apply: ApplyBrief; visible?: boolean}) {
  const p = state.project;
  const clauses = requestClauses(p);
  const fresh = canRefineInitialDraft(state);
  const [expanded, open] = useState(false);
  const [passages, setPassages] = useState(() => maskRequest(clauses));
  const [eligible, declare] = useState(false);
  const [consent, permit] = useState(false);
  const [busy, setBusy] = useState(false);
  const {language} = useLanguage();
  const retry=useCooldown('review',language);
  const t = REVIEW[language];
  const [notice, notify] = useState<Notice | null>(null);
  const labels: Record<string,string> = {
    conflict:t.disputed, explicit:t.explicit, excluded:t.excluded, conditional:t.conditional,
    unclear:t.unclear, missing:t.missing, freelancer:t.freelancer, client:t.client, unknown:t.unknown,
  };
  const [rows, present] = useState<BriefRow[]>([]);
  const [selected, select] = useState<string[]>([]);
  const [replace, setReplacements] = useState<string[]>([]);
  const pending = useRef<AbortController | null>(null);
  const maskRevision = useRef(1);
  const box = useRef<HTMLTextAreaElement>(null);
  const preview = passages.join('\n');
  const tooLarge = passages.length > 120 || new TextEncoder().encode(JSON.stringify(passages)).length +
    600 + passages.length * 34 > 32768;
  const safe = clauses.length > 0 && !tooLarge && safePreview(preview,20000);
  useEffect(() => () => pending.current?.abort(), []);
  useEffect(() => {
    if (!visible) { declare(false); permit(false); }
  }, [visible]);

  function reset(next: string[]) {
    pending.current?.abort();
    pending.current = null;
    setPassages(next);
    maskRevision.current++;
    present([]);
    select([]);
    setReplacements([]);
    declare(false);
    permit(false);
    notify(null);
    setBusy(false);
  }

  function hide() {
    const area = box.current;
    if (!area || area.selectionStart === area.selectionEnd) {
      notify({message:'selectText'});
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
    notify({message:'working'});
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
        notify({message:result.status, failure:true});
        return;
      }
      const valid = readBriefRows(result.suggestions,clauses,passages,p);
      const filtered = (result.rejected ?? 0) + result.suggestions.length - valid.length;
      present(valid);
      select(reviewPlan(p, valid, fresh).filter(item => !item.blocked && !item.candidates.length)
        .map(item => item.row.finding.findingId));
      setReplacements([]);
      notify({message:valid.length ? 'ready' : 'empty', filtered, limited:result.suggestions.length === 16});
    } catch {
      if (!task.signal.aborted) notify({message:'error',failure:true});
    } finally {
      if (pending.current === task) { pending.current = null; setBusy(false); }
    }
  }

  if (!visible || !api.available || !api.submitBrief || !p.activeRequest || p.reply || state.replyText) return null;
  const proposals = reviewPlan(p, rows, fresh);
  const chosen = rows.filter(row => selected.includes(row.finding.findingId));
  const changes = planChanges(p, chosen, fresh, replace);
  const missing = p.findings.filter(f => f.evidenceStatus === 'Missing').length;
  const toggle = (arr: string[],id: string) => arr.includes(id) ? arr.filter(x => x !== id) : [...arr,id];
  return <section className="ws-surface workspace-stack brief-analysis" aria-label={t.title}>
    <div className="decision-actions">
      <button type="button" className="btn btn-secondary" aria-expanded={expanded} onClick={() => {
        if (expanded) { permit(false); declare(false); }
        open(!expanded);
      }}>{expanded ? t.close : rows.length ? t.show : busy ? t.progress : t.open}</button>
      {!expanded && <span className="decision-note">{rows.length ? t.saved :
        busy ? t.working : t.optional}</span>}
    </div>
    {expanded && <>
      {!rows.length && <>
        <label className="field-group">{t.mask}
          <textarea readOnly ref={box} className="editor-input" rows={5} value={preview} />
        </label>
        <p className="decision-note">{t.privacy}</p>
        <div className="decision-actions">
          <button type="button" className="btn btn-secondary btn-sm" disabled={busy} onClick={hide}>{t.hide}</button>
          <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={()=>reset(maskRequest(clauses))}>{t.reset}</button>
        </div>
        {!safe && <p role="alert">{tooLarge ? t.large : t.unsafe} {t.fallback}</p>}
        <label className="checkbox-row"><input type="checkbox" checked={eligible} disabled={busy}
          onChange={e=>{declare(e.target.checked);permit(false);}}/>{t.eligible}</label>
        <label className="checkbox-row"><input type="checkbox" checked={consent} disabled={!safe || !eligible || busy}
          onChange={e=>permit(e.target.checked)}/>{t.consent}</label>
        <div className="decision-actions">{busy
          ? <button type="button" className="btn btn-secondary" onClick={()=>{reset(passages);notify({message:'stop'});}}>{t.cancel}</button>
          : <button type="button" className="btn btn-primary" disabled={!!retry || !safe || !eligible || !consent} onClick={analyze}>{t.run}</button>}
        </div>
      </>}
      {retry && <strong className="retry-info" role="timer">{retry}</strong>}
      <p className="decision-note" role="status" data-checking={busy}>{notice && !retry && <>
        {t[notice.message]} {notice.failure && t.unchanged} {notice.limited && t.limit}
        {!!notice.filtered && <span> {t.filtered} · {notice.filtered}</span>}
      </>}</p>
      {rows.length > 0 && <>
        <h3>{t.suggestions}</h3>
        <p className="decision-note">{t.role}</p>
        {proposals.map(({row:{finding:f,anchor,decision,status},blocked,candidates,related}) => (
          <div key={f.findingId} className="brief-candidate">
            {blocked ? <p><strong>{blocked === 'conflict' ? t.conflict :
              blocked === 'supported' ? t.supported : t.duplicate}</strong></p> :
              <label className="checkbox-row">
                <input type="checkbox" checked={selected.includes(f.findingId)}
                  onChange={()=>{
                    select(toggle(selected,f.findingId));
                    setReplacements(replace.filter(id => !candidates.some(local => local.findingId === id)));
                  }}/>
                <strong>{f.subject}</strong> · {labels[status]} · {labels[f.owner]}
              </label>}
            <p>{status === 'missing' ? t.context : t.source} · {f.evidenceStatus === 'Unclear'
              ? <EvidenceQuote text={anchor.quote}/> : <>“{anchor.quote}”</>}</p>
            {!blocked && decision && <p>{decision.suggestedQuestion}</p>}
            {related.map(local => <p key={local.findingId}>{t.reopen} · {local.subject}</p>)}
            {candidates.length > 0 && <p className="decision-note">{t.related}</p>}
          </div>
        ))}
        <h3>{t.before}</h3>
        <p className="decision-note">{t.preserve}</p>
        {Array.from(changes.replacements, ([id, {local, incoming}]) => (
          <label className="checkbox-row" key={id}>
            <input type="checkbox" checked={replace.includes(id)}
              onChange={()=>setReplacements(toggle(replace,id))}/>
            <span>{t.replace} <strong>{local.subject}</strong> · {local.value}
              {p.openDecisions.filter(d => d.affectedFindingIds.includes(id) && d.suggestedQuestion)
                .map(d => <span key={d.decisionId}> · {d.suggestedQuestion}</span>)}
              <br/>{t.with} <strong>{incoming.finding.subject}</strong> · {incoming.decision?.suggestedQuestion || incoming.finding.value}</span>
          </label>
        ))}
        <p role="status" className="decision-note">
          {t.add} {changes.additions.length} · {t.replace} {p.findings.length - changes.kept.length} · {t.keep} {changes.kept.length} {t.items} · {t.missing} {missing} → {changes.missing}
        </p>
        <div className="decision-actions">
          <button type="button" disabled={!changes.additions.length} className="btn btn-primary" onClick={()=>{
            apply(p, chosen, replace);
          }}>{t.apply}</button>
          <button type="button" className="btn btn-secondary" onClick={()=>reset(passages)}>{t.discard}</button>
        </div>
      </>}
    </>}
  </section>;
}
