import { useState, type FormEvent } from 'react';
import { Lock, Plus } from 'lucide-react';
import type { ReplyChangeItem } from '../../contracts';
import { useLanguage } from '../i18n';
import { WORKSPACE_EXTRA } from '../i18n/workspaceExtra';
import type { AppState } from '../state/reducer';
import { StatusBadge } from './StatusBadge';

interface ReplyPanelProps {
  readonly state: AppState;
  readonly onPrivateNotesChange: (text: string) => void;
  readonly onReplyTextChange: (text: string) => void;
  readonly onSubmitReply: () => void;
  readonly onAddManualChange: (item: ReplyChangeItem) => void;
  readonly onResolveChange: (
    changeId: string,
    resolution: 'open' | 'resolved' | 'deferred'
  ) => void;
}

export function ReplyPanel({
  state,
  onPrivateNotesChange,
  onReplyTextChange,
  onSubmitReply,
  onAddManualChange,
  onResolveChange,
}: ReplyPanelProps) {
  const { language } = useLanguage();
  const tx = WORKSPACE_EXTRA[language];

  const [showManualForm, setShowManualForm] = useState(false);
  const [manualSubject, setManualSubject] = useState('');
  const [manualQuote, setManualQuote] = useState('');
  const [manualKind, setManualKind] = useState<ReplyChangeItem['kind']>('changed');

  const handleManualSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!manualSubject.trim()) return;

    const item: ReplyChangeItem = {
      changeId: `manual-rc-${Date.now()}`,
      field: 'scope',
      subject: manualSubject.trim(),
      kind: manualKind,
      sentValue: state.project.sentCopy ? 'In sent brief' : null,
      currentDraftValue: 'In current draft',
      replyQuote: manualQuote.trim() || null,
      evidence: null,
      linkedFindingId: null,
      resolution: 'open',
    };

    onAddManualChange(item);
    setManualSubject('');
    setManualQuote('');
    setShowManualForm(false);
  };

  const getKindLabel = (kind: ReplyChangeItem['kind']) => {
    switch (kind) {
      case 'added':
        return tx.kindAdded;
      case 'changed':
        return tx.kindChanged;
      case 'removed':
        return tx.kindRemoved;
      case 'conflict':
        return tx.kindConflict;
      case 'unresolved':
        return tx.kindUnresolved;
    }
  };

  return (
    <div className="workspace-stack">
      <div className="ws-heading">
        <h1 id="main-heading" className="ws-title" tabIndex={-1}>
          {tx.replyHeading}
        </h1>
        <p className="ws-subtitle">{tx.replySubtitle}</p>
      </div>

      {/* Private freelancer notes — strictly outside Project, outputs, clipboard, exports & AI (DEV-09) */}
      <section className="private-notes-box" aria-labelledby="private-notes-title">
        <label htmlFor="private-notes-input" id="private-notes-title" className="editor-toolbar__label">
          <Lock
            size={14}
            aria-hidden="true"
            style={{ display: 'inline', verticalAlign: '-2px', marginInlineEnd: '0.35rem' }}
          />
          {tx.privateNotesHeading}
        </label>
        <p className="decision-note">{tx.privateNotesHint}</p>
        <textarea
          id="private-notes-input"
          value={state.privateNotes}
          onChange={(e) => onPrivateNotesChange(e.target.value)}
          placeholder={tx.privateNotesPlaceholder}
        />
      </section>

      {/* One client reply input */}
      <section className="ws-surface workspace-stack">
        <div className="field-group">
          <label htmlFor="client-reply-input">{tx.replyHeading}</label>
          <textarea
            id="client-reply-input"
            className="editor-input"
            style={{ minBlockSize: '8.5rem' }}
            value={state.replyText}
            onChange={(e) => onReplyTextChange(e.target.value)}
            placeholder={tx.replyPlaceholder}
          />
        </div>
        <div className="decision-actions">
          <button
            type="button"
            className="btn btn-primary"
            disabled={state.replyText.trim().length === 0}
            onClick={onSubmitReply}
          >
            {tx.compareReplyBtn}
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => setShowManualForm((prev) => !prev)}
          >
            <Plus size={15} aria-hidden="true" />
            <span>{tx.addManualChangeBtn}</span>
          </button>
        </div>

        {showManualForm && (
          <form className="inline-form-box" onSubmit={handleManualSubmit}>
            <div className="form-grid-2">
              <div className="field-group">
                <label htmlFor="manual-rc-subject">{tx.manualChangeSubject}</label>
                <input
                  id="manual-rc-subject"
                  className="field-input"
                  value={manualSubject}
                  onChange={(e) => setManualSubject(e.target.value)}
                  required
                />
              </div>
              <div className="field-group">
                <label htmlFor="manual-rc-kind">{tx.manualChangeKind}</label>
                <select
                  id="manual-rc-kind"
                  className="field-select"
                  value={manualKind}
                  onChange={(e) =>
                    setManualKind(e.target.value as ReplyChangeItem['kind'])
                  }
                >
                  <option value="added">{tx.kindAdded}</option>
                  <option value="changed">{tx.kindChanged}</option>
                  <option value="removed">{tx.kindRemoved}</option>
                  <option value="conflict">{tx.kindConflict}</option>
                  <option value="unresolved">{tx.kindUnresolved}</option>
                </select>
              </div>
            </div>
            <div className="field-group">
              <label htmlFor="manual-rc-quote">{tx.manualChangeQuote}</label>
              <input
                id="manual-rc-quote"
                className="field-input"
                value={manualQuote}
                onChange={(e) => setManualQuote(e.target.value)}
              />
            </div>
            <div className="decision-actions">
              <button type="submit" className="btn btn-primary btn-sm">
                {tx.saveChanges}
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setShowManualForm(false)}
              >
                {tx.cancelLabel}
              </button>
            </div>
          </form>
        )}
      </section>

      {/* Three-column comparison: Sent | Current draft | Client reply */}
      <section className="ws-surface workspace-stack" aria-labelledby="compare-heading">
        <h2 id="compare-heading" className="ws-panel-title">
          {tx.replyCompareHeading}
        </h2>

        {state.replyChanges.length === 0 ? (
          <div className="empty-state-box">
            <p>{tx.replySubtitle}</p>
          </div>
        ) : (
          <div className="table-scroll">
            <table className="compare-table">
              <thead>
                <tr>
                  <th scope="col">{tx.manualChangeSubject}</th>
                  <th scope="col">{tx.colSent}</th>
                  <th scope="col">{tx.colCurrent}</th>
                  <th scope="col">{tx.colReply}</th>
                  <th scope="col">{tx.statusLabel}</th>
                </tr>
              </thead>
              <tbody>
                {state.replyChanges.map((item) => (
                  <tr key={item.changeId}>
                    <td>
                      <strong>{item.subject}</strong>
                      <div style={{ marginBlockStart: '0.25rem' }}>
                        <StatusBadge
                          variant={
                            item.kind === 'conflict'
                              ? 'missing'
                              : item.kind === 'removed'
                                ? 'excluded'
                                : 'unclear'
                          }
                          label={getKindLabel(item.kind)}
                        />
                      </div>
                    </td>
                    <td>{item.sentValue ?? '—'}</td>
                    <td>{item.currentDraftValue ?? '—'}</td>
                    <td>{item.replyQuote ? `“${item.replyQuote}”` : '—'}</td>
                    <td>
                      <div className="decision-actions">
                        <StatusBadge
                          variant={
                            item.resolution === 'resolved'
                              ? 'confirmed'
                              : item.resolution === 'deferred'
                                ? 'pending'
                                : 'unclear'
                          }
                          label={
                            item.resolution === 'resolved'
                              ? tx.resolvedStatus
                              : item.resolution === 'deferred'
                                ? tx.deferredStatus
                                : tx.openStatus
                          }
                        />
                        {item.resolution !== 'resolved' && (
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() =>
                              onResolveChange(item.changeId, 'resolved')
                            }
                          >
                            {tx.resolveBtn}
                          </button>
                        )}
                        {item.resolution !== 'deferred' && (
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            onClick={() =>
                              onResolveChange(item.changeId, 'deferred')
                            }
                          >
                            {tx.deferLabel}
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
