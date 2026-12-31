import { EvidenceQuote } from './EvidenceQuote';
import { ScopeChangeAssistant } from './ScopeChangeAssistant';
import { replyOptions } from '../state/replyResolution';
import { useRef, useState, type FormEvent } from 'react';
import { Lock, Plus } from 'lucide-react';
import type { ReplyChangeItem } from '../../contracts';
import { useLanguage } from '../i18n';
import { WORKSPACE_EXTRA } from '../i18n/workspaceExtra';
import type { AppState } from '../state/reducer';
import { StatusBadge } from './StatusBadge';

const MAX_MANUAL_SUBJECT_LENGTH = 200;
const MAX_MANUAL_QUOTE_LENGTH = 500;

const SINGLE_LINE_SEPARATOR_RE = /[\r\n\t\v\f\u0085\u2028\u2029]+/g;
const CONTROL_CHAR_RE = /[\u0000-\u0008\u000E-\u001F\u007F-\u009F]/g;
// Strips invisible/filler/BOM/bidi controls while preserving ZWNJ (\u200C) and ZWJ (\u200D).
const INVISIBLE_AND_BIDI_RE =
  /[\u034F\u061C\u115F\u1160\u17B4\u17B5\u180E\u200B\u200E\u200F\u202A-\u202E\u2060\u2066-\u2069\u2800\u3164\uFEFF]/g;
const SURROGATE_PAIR_OR_LONE_RE = /[\uD800-\uDBFF][\uDC00-\uDFFF]|[\uD800-\uDFFF]/g;
const REPEATED_SPACES_RE = / {2,}/g;

function truncateWithoutSplittingSurrogate(value: string, maxLength: number): string {
  if (value.length <= maxLength) {
    return value;
  }
  const lastCodeUnit = value.charCodeAt(maxLength - 1);
  const safeEnd =
    lastCodeUnit >= 0xd800 && lastCodeUnit <= 0xdbff ? maxLength - 1 : maxLength;
  return value.slice(0, safeEnd);
}

function sanitizeManualText(raw: string, maxLength: number): string {
  const cleaned = raw
    .replace(SURROGATE_PAIR_OR_LONE_RE, (match) =>
      match.length === 2 ? match : ''
    )
    .replace(SINGLE_LINE_SEPARATOR_RE, ' ')
    .replace(CONTROL_CHAR_RE, '')
    .replace(INVISIBLE_AND_BIDI_RE, '')
    .replace(REPEATED_SPACES_RE, ' ')
    .trim();
  return truncateWithoutSplittingSurrogate(cleaned, maxLength).trim();
}

interface ReplyPanelProps {
  readonly state: AppState;
  readonly onPrivateNotesChange: (text: string) => void;
  readonly onReplyTextChange: (text: string) => void;
  readonly onSubmitReply: () => void;
  readonly onAddManualChange: (item: ReplyChangeItem) => void;
  readonly onResolveChange: (
    changeId: string,
    resolution: 'open' | 'resolved' | 'deferred', choice?: 'original' | 'reply'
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
  const { language,t } = useLanguage();
  const tx = WORKSPACE_EXTRA[language];

  const [showManualForm, setShowManualForm] = useState(false);
  const [manualSubject, setManualSubject] = useState('');
  const [manualQuote, setManualQuote] = useState('');
  const [manualKind, setManualKind] = useState<ReplyChangeItem['kind']>('changed');
  const manualIdCounterRef = useRef(0);

  const nextManualChangeId = () => {
    const existingIds = new Set(
      state.replyChanges.map((change) => change.changeId)
    );
    let candidate: string;
    do {
      manualIdCounterRef.current += 1;
      candidate = `manual-rc-${manualIdCounterRef.current}`;
    } while (existingIds.has(candidate));
    return candidate;
  };

  const handleManualSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const cleanedSubject = sanitizeManualText(
      manualSubject,
      MAX_MANUAL_SUBJECT_LENGTH
    );
    if (!cleanedSubject) {
      setManualSubject('');
      return;
    }
    const cleanedQuote = sanitizeManualText(
      manualQuote,
      MAX_MANUAL_QUOTE_LENGTH
    );

    const item: ReplyChangeItem = {
      changeId: nextManualChangeId(),
      field: 'scope',
      subject: cleanedSubject,
      kind: manualKind,
      sentValue: state.project.sentCopy ? tx.inSentBrief : null,
      currentDraftValue: tx.inCurrentDraft,
      replyQuote: cleanedQuote || null,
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
            disabled={!state.project.activeRequest || state.replyText.trim().length === 0}
            onClick={onSubmitReply}
          >
            {tx.compareReplyBtn}
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            disabled={!state.project.activeRequest}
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
                  maxLength={MAX_MANUAL_SUBJECT_LENGTH}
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
                maxLength={MAX_MANUAL_QUOTE_LENGTH}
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
                {state.replyChanges.map((item) => {
                  const options = replyOptions(state.project, item);
                  const rowDiffClass =
                    item.kind === 'conflict'
                      ? 'diff-row--conflict'
                      : item.kind === 'changed' || item.kind === 'added'
                        ? 'diff-row--changed'
                        : undefined;
                  return (
                  <tr key={item.changeId} className={rowDiffClass} data-field={item.field}>
                    <td data-label={tx.manualChangeSubject}>
                      <strong>{Object.hasOwn(t.workspace.subjects,item.subject)?t.workspace.subjects[item.subject]:item.subject}</strong>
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
                    <td data-label={tx.colSent}>{item.sentValue ?? '—'}</td>
                    <td data-label={tx.colCurrent}>
                      {item.currentDraftValue ?? '—'}
                    </td>
                    <td data-label={tx.colReply}>
                      {item.replyQuote ? <EvidenceQuote text={item.replyQuote}/> : '—'}
                    </td>
                    <td data-label={tx.statusLabel}>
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
                        {item.choice && <small>{item.choice === 'original' ? tx.originalKept : tx.replyUsed}</small>}
                        {item.resolution !== 'resolved' && options && (
                          <>
                            <button type="button" className="btn btn-secondary btn-sm"
                              onClick={() => onResolveChange(item.changeId, 'resolved', 'original')}>
                              {tx.keepOriginal}
                            </button>
                            {options.canUse && <button type="button" className="btn btn-secondary btn-sm"
                              onClick={() => onResolveChange(item.changeId, 'resolved', 'reply')}>
                              {tx.useReply}
                            </button>}
                            <small>{tx.acceptanceHint}</small>
                          </>
                        )}
                        {item.resolution !== 'resolved' && !options && (
                          item.kind === 'conflict' && item.evidence
                            ? <small>{tx.reviewEvidence}</small>
                            : <button type="button" className="btn btn-secondary btn-sm"
                                onClick={() => onResolveChange(item.changeId, 'resolved')}>
                                {item.evidence ? tx.markReviewed : tx.resolveBtn}
                              </button>
                        )}
                        {item.resolution === 'open' && (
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
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
      <ScopeChangeAssistant state={state}/>
    </div>
  );
}
