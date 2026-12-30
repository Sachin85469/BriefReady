import { useRef, useState } from 'react';
import { changeMessage, scopeChange, type ChangeOption } from '../../outputs/scopeChange';
import type { AppState } from '../state/reducer';

type Comparison = NonNullable<ReturnType<typeof scopeChange>>;

function MessageEditor({data}: {data: Comparison}) {
  const [option, choose] = useState<ChangeOption>('ask');
  const [edit, setEdit] = useState<string | null>(null);
  const [checked, check] = useState(false);
  const [busy, copying] = useState(false);
  const [status, notify] = useState('');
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
      notify('Message copied. Nothing was sent.');
    } catch {
      input.current?.focus();
      input.current?.select();
      notify('Clipboard unavailable. Use your device’s Copy command on the selected text.');
    } finally {
      copying(false);
    }
  }

  return <details className="ws-surface scope-change">
    <summary className="ws-panel-title">Scope Change Assistant</summary>
    <div className="workspace-stack">
      <p className="decision-note">{data.earlier.length
        ? 'Compared with the brief marked as sent at revision ' + data.revision + '.'
        : 'No matching sent wording for these items. This draft only asks for clarification.'}
        {' '}Check the quotes and any other changes before sharing.
        {data.omitted && ' Some changes have no safe, verifiable quote and were left out.'}</p>
      <label className="field-group">How would you like to respond?
        <select className="field-select" value={option} disabled={busy || edit !== null}
          onChange={e => {choose(e.target.value as ChangeOption); update(null);}}>
          <option value="ask">Clarify the scope</option>
          <option value="separate">Offer a separate estimate</option>
          <option value="later">Suggest a later phase</option>
        </select>
      </label>
      <div className="field-group">
        <label htmlFor="scope-message">Message to the client</label>
        <textarea id="scope-message" className="editor-input" rows={12} ref={input}
          aria-describedby="scope-note" value={message} readOnly={busy}
          onChange={e => update(e.target.value === generated ? null : e.target.value)}/>
        <p className="decision-note" id="scope-note">Temporary draft. Copy your edits before leaving this step or changing the comparison.
          Copying leaves the brief, sent history and approval decisions unchanged.</p>
      </div>
      <label className="checkbox-row"><input type="checkbox" checked={checked}
        disabled={busy || !message.trim()} onChange={e => check(e.target.checked)}/>
        I reviewed this message and its quotes.</label>
      <div className="decision-actions">
        <button type="button" className="btn btn-primary" onClick={copy}
          disabled={busy || !checked || !message.trim()}>Copy message</button>
        {edit !== null && <button type="button" className="btn btn-secondary" disabled={busy}
          onClick={() => update(null)}>Reset message</button>}
      </div>
      <p role="status" className="decision-note">{status}</p>
    </div>
  </details>;
}

export function ScopeChangeAssistant({state}: {state: AppState}) {
  const {project, replyChanges} = state;
  if (!project.reply || !replyChanges.some(c => c.resolution === 'open' && c.kind !== 'unresolved')) return null;
  if (project.reply.originalText !== state.replyText || project.activeRequest?.originalText !== state.draftText)
    return <p className="decision-note">Review the latest request and save the reply again to draft a change message.</p>;
  const data = scopeChange(project, replyChanges);
  if (!data) return <p className="decision-note">A change message needs a verifiable reply quote without sensitive details.</p>;
  const key = JSON.stringify([project.projectId, project.draftRevision, project.reply.sourceRevision,
    project.sentCopy?.snapshotId, replyChanges.map(c => [c.changeId, c.resolution]), data]);
  return <MessageEditor key={key} data={data}/>;
}
