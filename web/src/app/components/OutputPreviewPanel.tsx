import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  Copy,
  Info,
  Send,
} from 'lucide-react';
import type { OutputBundle, OutputTab, Project } from '../../contracts';
import { useLanguage } from '../i18n';
import { WORKSPACE_EXTRA } from '../i18n/workspaceExtra';

interface OutputPreviewPanelProps {
  readonly project: Project;
  readonly bundle: OutputBundle;
  readonly lastCopyStatus: 'idle' | 'copied' | 'denied' | 'stale';
  readonly onRecordBriefCopySuccess: (params: {
    readonly requestToken: string;
    readonly draftRevision: number;
    readonly projectId: string;
    readonly exactText: string;
    readonly copyMethod: 'clipboard' | 'manual_confirmed';
  }) => void;
  readonly onSetCopyStatus: (status: 'idle' | 'denied' | 'stale') => void;
  readonly onRequestMarkSent: (exactText: string, draftRevision: number) => void;
}

export function OutputPreviewPanel({
  project,
  bundle,
  lastCopyStatus,
  onRecordBriefCopySuccess,
  onSetCopyStatus,
  onRequestMarkSent,
}: OutputPreviewPanelProps) {
  const { language } = useLanguage();
  const tx = WORKSPACE_EXTRA[language];

  const [activeTab, setActiveTab] = useState<OutputTab>('brief');
  const [nonBriefStatus, setNonBriefStatus] = useState<
    'idle' | 'copied' | 'denied'
  >('idle');
  const previewTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const copySeqRef = useRef(0);
  const latestRevisionRef = useRef(project.draftRevision);
  const latestProjectIdRef = useRef(project.projectId);

  useEffect(() => {
    latestRevisionRef.current = project.draftRevision;
    latestProjectIdRef.current = project.projectId;
  }, [project.draftRevision, project.projectId]);

  useEffect(() => {
    setNonBriefStatus('idle');
  }, [activeTab, project.draftRevision]);

  const currentText =
    activeTab === 'brief'
      ? bundle.brief
      : activeTab === 'checklist'
        ? bundle.checklist
        : bundle.questions;

  const isStaleBundle = bundle.draftRevision !== project.draftRevision;
  const isEmpty = currentText.trim().length === 0;

  const handleCopy = async () => {
    if (isEmpty) return;

    if (bundle.draftRevision !== project.draftRevision) {
      onSetCopyStatus('stale');
      return;
    }

    const token = `copy-${++copySeqRef.current}`;
    const capturedRevision = bundle.draftRevision;
    const capturedProjectId = project.projectId;
    const capturedText = currentText;
    const capturedTab = activeTab;

    if (!navigator.clipboard?.writeText) {
      if (capturedTab === 'brief') {
        onSetCopyStatus('denied');
      } else {
        setNonBriefStatus('denied');
      }
      previewTextareaRef.current?.focus();
      previewTextareaRef.current?.select();
      return;
    }

    try {
      await navigator.clipboard.writeText(capturedText);
      // Verify draft did not change while clipboard write was in flight.
      if (
        latestProjectIdRef.current !== capturedProjectId ||
        latestRevisionRef.current !== capturedRevision
      ) {
        if (capturedTab === 'brief') {
          onSetCopyStatus('stale');
        }
        return;
      }

      if (capturedTab === 'brief') {
        // Only copying the Brief updates lastCopy. Checklist/Questions never touch snapshots.
        onRecordBriefCopySuccess({
          requestToken: token,
          draftRevision: capturedRevision,
          projectId: capturedProjectId,
          exactText: capturedText,
          copyMethod: 'clipboard',
        });
      } else {
        setNonBriefStatus('copied');
      }
    } catch {
      if (capturedTab === 'brief') {
        onSetCopyStatus('denied');
      } else {
        setNonBriefStatus('denied');
      }
      previewTextareaRef.current?.focus();
      previewTextareaRef.current?.select();
    }
  };

  const handleManualConfirm = () => {
    if (isEmpty || isStaleBundle || activeTab !== 'brief') return;
    onRecordBriefCopySuccess({
      requestToken: `manual-${++copySeqRef.current}`,
      draftRevision: bundle.draftRevision,
      projectId: project.projectId,
      exactText: currentText,
      copyMethod: 'manual_confirmed',
    });
  };

  const showDenied =
    (activeTab === 'brief' && lastCopyStatus === 'denied') ||
    (activeTab !== 'brief' && nonBriefStatus === 'denied');

  const showCopied =
    (activeTab === 'brief' && lastCopyStatus === 'copied') ||
    (activeTab !== 'brief' && nonBriefStatus === 'copied');

  const showStale =
    isStaleBundle || (activeTab === 'brief' && lastCopyStatus === 'stale');

  return (
    <div className="workspace-stack">
      <div className="ws-heading">
        <h1 id="main-heading" className="ws-title" tabIndex={-1}>
          {tx.outputsHeading}
        </h1>
        <p className="ws-subtitle">{tx.outputsSubtitle}</p>
      </div>

      {bundle.sourceLabel === 'supplied_preview' && (
        <div className="inline-info inline-info--example" role="status">
          <Info size={17} aria-hidden="true" />
          <span>{tx.suppliedPreviewBanner}</span>
        </div>
      )}

      {/* Separate snapshot indicators: last copied vs marked sent */}
      <div className="snapshot-strip">
        <div className="snapshot-card">
          <strong>{tx.lastCopiedLabel}</strong>
          <span>
            {project.lastCopy
              ? `${project.lastCopy.copyMethod === 'manual_confirmed' ? 'Manual · ' : ''}${project.lastCopy.exactClientText.slice(0, 48)}...`
              : tx.notCopiedYet}
          </span>
        </div>
        <div className="snapshot-card">
          <strong>{tx.markedSentLabel}</strong>
          <span>
            {project.sentCopy
              ? `${project.sentCopy.exactClientText.slice(0, 48)}...`
              : tx.notSentYet}
          </span>
        </div>
      </div>

      <section className="ws-surface workspace-stack">
        <div className="output-tabs" role="tablist" aria-label={tx.outputsHeading}>
          <button
            type="button"
            role="tab"
            className="output-tab"
            aria-selected={activeTab === 'brief'}
            onClick={() => setActiveTab('brief')}
          >
            {tx.tabBrief}
          </button>
          <button
            type="button"
            role="tab"
            className="output-tab"
            aria-selected={activeTab === 'checklist'}
            onClick={() => setActiveTab('checklist')}
          >
            {tx.tabChecklist}
          </button>
          <button
            type="button"
            role="tab"
            className="output-tab"
            aria-selected={activeTab === 'questions'}
            onClick={() => setActiveTab('questions')}
          >
            {tx.tabQuestions}
          </button>
        </div>

        <label htmlFor="output-preview-textarea" className="visually-hidden">
          {activeTab === 'brief'
            ? tx.tabBrief
            : activeTab === 'checklist'
              ? tx.tabChecklist
              : tx.tabQuestions}
        </label>
        <textarea
          ref={previewTextareaRef}
          id="output-preview-textarea"
          className="output-preview-box"
          readOnly
          value={currentText}
          placeholder={tx.copyEmptyDisabled}
        />

        {showStale && (
          <div className="inline-feedback" role="alert">
            <AlertCircle size={17} aria-hidden="true" />
            <span>{tx.copyStaleError}</span>
          </div>
        )}

        {showDenied && (
          <div className="inline-feedback" role="alert">
            <AlertCircle size={17} aria-hidden="true" />
            <span>{tx.copyDeniedError}</span>
          </div>
        )}

        {showCopied && !showStale && (
          <div className="inline-info" role="status">
            <Check size={17} aria-hidden="true" />
            <span>{tx.copiedSuccess}</span>
          </div>
        )}

        <div className="decision-actions">
          <button
            type="button"
            className="btn btn-primary"
            disabled={isEmpty || isStaleBundle}
            onClick={handleCopy}
          >
            <Copy size={16} aria-hidden="true" />
            <span>{tx.copyBtn}</span>
          </button>

          {activeTab === 'brief' && showDenied && !isEmpty && !isStaleBundle && (
            <button
              type="button"
              className="btn btn-secondary"
              onClick={handleManualConfirm}
            >
              <span>{tx.manualConfirmBtn}</span>
            </button>
          )}

          {activeTab === 'brief' && !isEmpty && !isStaleBundle && (
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() =>
                onRequestMarkSent(currentText, bundle.draftRevision)
              }
            >
              <Send size={15} aria-hidden="true" />
              <span>{tx.markSentBtn}</span>
            </button>
          )}
        </div>
      </section>
    </div>
  );
}
