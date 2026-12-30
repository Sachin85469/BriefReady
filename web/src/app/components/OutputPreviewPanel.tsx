import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import {
  AlertCircle,
  Check,
  Copy,
  Info,
  Send,
} from 'lucide-react';
import type { OutputBundle, OutputTab, Project } from '../../contracts';
import { useLanguage } from '../i18n';
import type { LanguageCode } from '../i18n/translations';
import { WORKSPACE_EXTRA } from '../i18n/workspaceExtra';

type QuestionsBlockReason = 'stale' | 'needs_review' | null;

const TAB_ORDER: readonly OutputTab[] = ['brief', 'checklist', 'questions'];

const OUTPUT_STATUS_COPY: Record<
  LanguageCode,
  {
    readonly previewPanelLabel: string;
    readonly bundleUnavailable: string;
    readonly bundleUnavailablePlaceholder: string;
    readonly questionsNeedsReview: string;
    readonly questionsStale: string;
    readonly questionsBlockedPlaceholder: string;
  }
> = {
  en: {
    previewPanelLabel: 'Output preview',
    bundleUnavailable:
      'Could not prepare outputs for the current draft. Review your items and try again.',
    bundleUnavailablePlaceholder: 'Outputs are unavailable for the current draft.',
    questionsNeedsReview:
      'Review your selected clarification questions in the Review step before copying them. Blank or updated questions need confirmation.',
    questionsStale:
      'Clarification questions are out of date with your latest draft. Open the Review step to update and confirm them before copying.',
    questionsBlockedPlaceholder: 'Review your questions before copying.',
  },
  hi: {
    previewPanelLabel: 'आउटपुट प्रीव्यू',
    bundleUnavailable:
      'वर्तमान ड्राफ़्ट के लिए आउटपुट तैयार नहीं हो सके। अपने बिंदुओं की समीक्षा करें और फिर से प्रयास करें।',
    bundleUnavailablePlaceholder: 'वर्तमान ड्राफ़्ट के लिए आउटपुट उपलब्ध नहीं हैं।',
    questionsNeedsReview:
      'कॉपी करने से पहले समीक्षा चरण में चुने गए स्पष्टीकरण सवालों की जाँच करें। खाली या बदले हुए सवालों की पुष्टि ज़रूरी है।',
    questionsStale:
      'स्पष्टीकरण के सवाल आपके नवीनतम ड्राफ़्ट से मेल नहीं खाते। कॉपी करने से पहले समीक्षा चरण में जाकर उन्हें अपडेट और पुष्ट करें।',
    questionsBlockedPlaceholder: 'कॉपी करने से पहले सवालों की समीक्षा करें।',
  },
  mr: {
    previewPanelLabel: 'आउटपुट प्रीव्ह्यू',
    bundleUnavailable:
      'सध्याच्या ड्राफ्टसाठी आउटपुट तयार करता आले नाहीत. तुमच्या मुद्द्यांचे पुनरावलोकन करा आणि पुन्हा प्रयत्न करा.',
    bundleUnavailablePlaceholder: 'सध्याच्या ड्राफ्टसाठी आउटपुट उपलब्ध नाहीत.',
    questionsNeedsReview:
      'कॉपी करण्यापूर्वी पुनरावलोकन टप्प्यात निवडलेले स्पष्टीकरण प्रश्न तपासा. रिकाम्या किंवा बदललेल्या प्रश्नांची खात्री करणे आवश्यक आहे.',
    questionsStale:
      'स्पष्टीकरण प्रश्न तुमच्या नवीनतम ड्राफ्टशी जुळत नाहीत. कॉपी करण्यापूर्वी पुनरावलोकन टप्प्यात जाऊन ते अद्ययावत आणि निश्चित करा.',
    questionsBlockedPlaceholder: 'कॉपी करण्यापूर्वी प्रश्नांचे पुनरावलोकन करा.',
  },
};

interface OutputPreviewPanelProps {
  readonly project: Project;
  readonly bundle: OutputBundle | null;
  readonly questionsBlockReason?: QuestionsBlockReason;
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
  questionsBlockReason = null,
  lastCopyStatus,
  onRecordBriefCopySuccess,
  onSetCopyStatus,
  onRequestMarkSent,
}: OutputPreviewPanelProps) {
  const { language } = useLanguage();
  const tx = WORKSPACE_EXTRA[language];
  const localCopy = OUTPUT_STATUS_COPY[language];

  const [activeTab, setActiveTab] = useState<OutputTab>('brief');
  const [nonBriefStatus, setNonBriefStatus] = useState<
    'idle' | 'copied' | 'denied'
  >('idle');
  const previewTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const tabRefs = useRef<Partial<Record<OutputTab, HTMLButtonElement | null>>>({});
  const copySeqRef = useRef(0);
  const latestRevisionRef = useRef(project.draftRevision);
  const latestProjectIdRef = useRef(project.projectId);

  const isBundleUnavailable = bundle === null;
  const isQuestionsBlocked =
    activeTab === 'questions' && questionsBlockReason !== null;

  useEffect(() => {
    latestRevisionRef.current = project.draftRevision;
    latestProjectIdRef.current = project.projectId;
  }, [project.draftRevision, project.projectId]);

  useEffect(() => {
    setNonBriefStatus('idle');
  }, [activeTab, project.draftRevision, questionsBlockReason, isBundleUnavailable]);

  useEffect(() => {
    if (nonBriefStatus !== 'copied') return;
    const timer = window.setTimeout(() => {
      setNonBriefStatus('idle');
    }, 1800);
    return () => window.clearTimeout(timer);
  }, [nonBriefStatus]);

  const currentText =
    bundle === null || isQuestionsBlocked
      ? ''
      : activeTab === 'brief'
        ? bundle.brief
        : activeTab === 'checklist'
          ? bundle.checklist
          : bundle.questions;

  const isStaleBundle =
    bundle !== null && bundle.draftRevision !== project.draftRevision;
  const isEmpty = currentText.trim().length === 0;

  const handleTabKeyDown = (
    event: KeyboardEvent<HTMLButtonElement>,
    tab: OutputTab
  ) => {
    const idx = TAB_ORDER.indexOf(tab);
    if (idx === -1) return;
    let nextIdx: number | null = null;
    if (event.key === 'ArrowRight') {
      nextIdx = (idx + 1) % TAB_ORDER.length;
    } else if (event.key === 'ArrowLeft') {
      nextIdx = (idx - 1 + TAB_ORDER.length) % TAB_ORDER.length;
    } else if (event.key === 'Home') {
      nextIdx = 0;
    } else if (event.key === 'End') {
      nextIdx = TAB_ORDER.length - 1;
    }
    if (nextIdx !== null) {
      event.preventDefault();
      const nextTab = TAB_ORDER[nextIdx]!;
      setActiveTab(nextTab);
      tabRefs.current[nextTab]?.focus();
    }
  };

  const handleCopy = async () => {
    if (bundle === null || isEmpty || isQuestionsBlocked) return;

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
    if (bundle === null || isEmpty || isStaleBundle || activeTab !== 'brief') {
      return;
    }
    onRecordBriefCopySuccess({
      requestToken: `manual-${++copySeqRef.current}`,
      draftRevision: bundle.draftRevision,
      projectId: project.projectId,
      exactText: currentText,
      copyMethod: 'manual_confirmed',
    });
  };

  const showDenied =
    !isBundleUnavailable &&
    !isQuestionsBlocked &&
    ((activeTab === 'brief' && lastCopyStatus === 'denied') ||
      (activeTab !== 'brief' && nonBriefStatus === 'denied'));

  const showCopied =
    !isBundleUnavailable &&
    !isQuestionsBlocked &&
    ((activeTab === 'brief' && lastCopyStatus === 'copied') ||
      (activeTab !== 'brief' && nonBriefStatus === 'copied'));

  const showStale =
    !isBundleUnavailable &&
    (isStaleBundle || (activeTab === 'brief' && lastCopyStatus === 'stale'));

  const activeTabLabel =
    activeTab === 'brief'
      ? tx.tabBrief
      : activeTab === 'checklist'
        ? tx.tabChecklist
        : tx.tabQuestions;

  const questionsBlockMessage =
    questionsBlockReason === 'stale'
      ? localCopy.questionsStale
      : localCopy.questionsNeedsReview;

  const textareaPlaceholder = isBundleUnavailable
    ? localCopy.bundleUnavailablePlaceholder
    : isQuestionsBlocked
      ? localCopy.questionsBlockedPlaceholder
      : tx.copyEmptyDisabled;

  return (
    <div className="workspace-stack">
      <div className="ws-heading">
        <h1 id="main-heading" className="ws-title" tabIndex={-1}>
          {tx.outputsHeading}
        </h1>
        <p className="ws-subtitle">{tx.outputsSubtitle}</p>
      </div>

      {bundle?.sourceLabel === 'supplied_preview' && (
        <div className="inline-info inline-info--example" role="status">
          <Info size={17} aria-hidden="true" />
          <span>{tx.suppliedPreviewBanner}</span>
        </div>
      )}

      {/* Separate snapshot indicators: current draft vs last copied vs marked sent */}
      <div className="snapshot-strip">
        <div className="snapshot-card">
          <strong>Current draft</strong>
          <span>rev {project.draftRevision}</span>
        </div>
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
          {TAB_ORDER.map((tab) => {
            const label =
              tab === 'brief'
                ? tx.tabBrief
                : tab === 'checklist'
                  ? tx.tabChecklist
                  : tx.tabQuestions;
            const isSelected = activeTab === tab;
            return (
              <button
                key={tab}
                ref={(node) => {
                  tabRefs.current[tab] = node;
                }}
                id={`output-tab-${tab}`}
                type="button"
                role="tab"
                className="output-tab"
                aria-selected={isSelected}
                aria-controls="output-preview-panel"
                tabIndex={isSelected ? 0 : -1}
                onClick={() => setActiveTab(tab)}
                onKeyDown={(event) => handleTabKeyDown(event, tab)}
              >
                {label}
              </button>
            );
          })}
        </div>

        <div
          key={activeTab}
          id="output-preview-panel"
          role="tabpanel"
          aria-label={localCopy.previewPanelLabel}
          className="workspace-stack output-panel-anim"
        >
          <label htmlFor="output-preview-textarea" className="visually-hidden">
            {activeTabLabel}
          </label>
          <div className="output-paper-wrap">
            <div className="output-sheet-meta">
              <span>{activeTabLabel}</span>
              <span>Draft rev {bundle?.draftRevision ?? project.draftRevision}</span>
            </div>
            <h2 className="output-doc-title" aria-hidden="true">{activeTabLabel}</h2>
            <textarea
              ref={previewTextareaRef}
              id="output-preview-textarea"
              className="output-preview-box"
              readOnly
              value={currentText}
              placeholder={textareaPlaceholder}
            />
          </div>

          {isBundleUnavailable && (
            <div className="inline-feedback" role="alert">
              <AlertCircle size={17} aria-hidden="true" />
              <span>{localCopy.bundleUnavailable}</span>
            </div>
          )}

          {!isBundleUnavailable && isQuestionsBlocked && (
            <div className="inline-feedback" role="alert">
              <AlertCircle size={17} aria-hidden="true" />
              <span>{questionsBlockMessage}</span>
            </div>
          )}

          {showStale && !isQuestionsBlocked && (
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
            <div className="inline-info inline-info--success copy-feedback-enter" role="status">
              <span className="check-pop">
                <Check size={17} aria-hidden="true" />
              </span>
              <span>{tx.copiedSuccess}</span>
            </div>
          )}

          <div className="decision-actions">
            <button
              type="button"
              className="btn btn-primary"
              disabled={
                isBundleUnavailable ||
                isQuestionsBlocked ||
                isEmpty ||
                isStaleBundle
              }
              onClick={handleCopy}
            >
              <Copy size={16} aria-hidden="true" />
              <span>{tx.copyBtn}</span>
            </button>

            {activeTab === 'brief' &&
              bundle !== null &&
              showDenied &&
              !isEmpty &&
              !isStaleBundle && (
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={handleManualConfirm}
                >
                  <span>{tx.manualConfirmBtn}</span>
                </button>
              )}

            {activeTab === 'brief' &&
              bundle !== null &&
              !isEmpty &&
              !isStaleBundle && (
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
        </div>
      </section>
    </div>
  );
}
