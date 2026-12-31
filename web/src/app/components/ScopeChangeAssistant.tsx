import { useRef, useState } from 'react';
import { changeMessage, scopeChange, type ChangeOption } from '../../outputs/scopeChange';
import type { AppState } from '../state/reducer';
import { useLanguage } from '../i18n';
import { SCOPE_CHANGE } from '../i18n/scopeChange';

type Comparison = NonNullable<ReturnType<typeof scopeChange>>;

function MessageEditor({data}: {data: Comparison}) {
  const {language} = useLanguage();
  const tx = SCOPE_CHANGE[language];
  const [option, choose] = useState<ChangeOption>('ask');
  const [edit, setEdit] = useState<string | null>(null);
  const [checked, check] = useState(false);
  const [busy, copying] = useState(false);
  const [status, notify] = useState<'copied' | 'blocked' | ''>('');
  const input = useRef<HTMLTextAreaElement>(null);
  const generated = changeMessage(data, option);
  const message = edit ?? generated;

  function update(text: string | null) {
    setEdit(text);
    check(false);
    notify('');
  }

  async function copy() {
    if (busy || !checked || !message.trim()) return;
    copying(true);
    try {
      await navigator.clipboard.writeText(message);
      notify('copied');
    } catch {
      input.current?.focus();
      input.current?.select();
      notify('blocked');
    } finally {
      copying(false);
    }
  }

  return <details className="ws-surface scope-change">
    <summary className="ws-panel-title">{tx.heading}</summary>
    <div className="workspace-stack">
      <p className="decision-note">{data.earlier.length && data.revision !== null
        ? tx.compared(data.revision) : tx.noMatch}
        {' '}{tx.review}{data.omitted && ' ' + tx.omitted}</p>
      <label className="field-group">{tx.approach}
        <select className="field-select" value={option} disabled={busy || edit !== null}
          onChange={e => {choose(e.target.value as ChangeOption); update(null);}}>
          <option value="ask">{tx.ask}</option>
          <option value="separate">{tx.separate}</option>
          <option value="later">{tx.later}</option>
        </select>
      </label>
      <div className="field-group">
        <label htmlFor="scope-message">{tx.label}</label>
        <textarea id="scope-message" lang="en" className="editor-input" rows={12} ref={input}
          aria-describedby="scope-note" value={message} readOnly={busy}
          onChange={e => update(e.target.value === generated ? null : e.target.value)}/>
        <p className="decision-note" id="scope-note">{tx.temporary}</p>
      </div>
      <label className="checkbox-row"><input type="checkbox" checked={checked}
        disabled={busy || !message.trim()} onChange={e => check(e.target.checked)}/>
        {tx.checked}</label>
      <div className="decision-actions">
        <button type="button" className="btn btn-primary" onClick={copy}
          disabled={busy || !checked || !message.trim()}>{tx.copy}</button>
        {edit !== null && <button type="button" className="btn btn-secondary" disabled={busy}
          onClick={() => update(null)}>{tx.reset}</button>}
      </div>
      <p role="status" className="decision-note">{status && tx[status]}</p>
    </div>
  </details>;
}

export function ScopeChangeAssistant({state}: {state: AppState}) {
  const {language} = useLanguage();
  const tx = SCOPE_CHANGE[language];
  const {project, replyChanges} = state;
  if (!project.reply || !replyChanges.some(c => c.resolution === 'open' && c.kind !== 'unresolved')) return null;
  if (project.reply.originalText !== state.replyText || project.activeRequest?.originalText !== state.draftText)
    return <p className="decision-note">{tx.stale}</p>;
  const data = scopeChange(project, replyChanges);
  if (!data) return <p className="decision-note">{tx.missing}</p>;
  const key = JSON.stringify([project.projectId, project.draftRevision, project.reply.sourceRevision,
    project.sentCopy?.snapshotId, replyChanges.map(c => [c.changeId, c.resolution]), data]);
  return <MessageEditor key={key} data={data}/>;
}
