import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { useTabInk } from '../hooks/useMotion';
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
import {preparePrint,printPreview} from '../../outputs/printPreview';
import {sourceLanguage} from '../../analysis/regional';
import '../../styles/quoteReview.css';
import {usePreferences} from '../preferences';
import {editionLabels} from './editionLabels';
import {editsFor,editionSeed,translateHeadings,renderExport,saveMarkdown,type Edition,type Edited,type CopyFormat} from './editionHelpers';
import {SharePanel} from './ClientLink';
import '../../styles/editions.css';

const printLabels={
  en:['Print / save PDF','Only the selected preview will print. Check it for personal details first.','Printing is unavailable. Copy the preview instead.'],
  hi:['प्रिंट / पीडीएफ़ सहेजें','सिर्फ़ चुना हुआ पूर्वावलोकन छपेगा। पहले निजी जानकारी जाँच लें।','प्रिंट उपलब्ध नहीं है। पूर्वावलोकन कॉपी करें।'],
  mr:['प्रिंट / पीडीएफ जतन करा','फक्त निवडलेला मजकूर छापला जाईल. आधी वैयक्तिक माहिती तपासा.','प्रिंट उपलब्ध नाही. मजकुराची प्रत घ्या.'],
} as const;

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
  readonly replyText?:string;
  readonly onStageReply?:(value:string)=>void;
  readonly demo?:boolean;
  readonly demoEdit?:boolean;
  readonly initialTab?: OutputTab;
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
  replyText='',onStageReply,demo=false,demoEdit=false,
  initialTab = 'brief',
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

  const [activeTab, setActiveTab] = useState<OutputTab>(initialTab);
  const outputTabs = useTabInk<HTMLDivElement>(activeTab);
  const [printFailed,setPrintFailed]=useState(false);
  const [printLabel,printHint,printError]=printLabels[language];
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
    setPrintFailed(false);
  }, [activeTab, project.draftRevision, questionsBlockReason, isBundleUnavailable]);

  useEffect(() => {
    if (nonBriefStatus !== 'copied') return;
    const timer = window.setTimeout(() => {
      setNonBriefStatus('idle');
    }, 1800);
    return () => window.clearTimeout(timer);
  }, [nonBriefStatus]);

  const rawText =
    bundle === null || isQuestionsBlocked
      ? ''
      : activeTab === 'brief'
        ? bundle.brief
        : activeTab === 'checklist'
          ? bundle.checklist
          : bundle.questions;

  const isStaleBundle =
    bundle !== null && bundle.draftRevision !== project.draftRevision;
  const {prefs}=usePreferences();
  const copy=editionLabels[language];
  const [edition,setEdition]=useState<Edition>(demoEdit?'client':'base');
  const [editing,setEditing]=useState(demoEdit);
  const [format,setFormat]=useState<CopyFormat>(prefs.copyFormat);
  const [hide,setHide]=useState(prefs.mask);
  const [original,setOriginal]=useState(!demo&&prefs.includeOriginal);
  const [failed,setFailed]=useState(false);
  const [undo,setUndo]=useState<Edited|null>(null);
  const [,refresh]=useState(0);
  const mode=activeTab==='brief'?edition:'base';
  const scratch=editsFor(project.activeRequest);
  const source=sourceLanguage(project.activeRequest?.originalText);
  const lang=prefs.clientLanguage==='auto'||demo?source:prefs.clientLanguage;
  const seed=mode!=='base'&&bundle?editionSeed(project,bundle,mode,lang):translateHeadings(rawText,source,lang);
  const saved=mode!=='base'?scratch[mode]:undefined;
  const outdated=!!saved&&(saved.revision!==project.draftRevision||saved.seed!==seed);
  const text=saved?.text??seed;
  const [signature,sign]=useState(false);
  const byline=Object.values(prefs.profile).filter(Boolean).join(' · ');
  const appendOriginal=activeTab==='brief'&&original&&!!project.activeRequest;
  const body=text+(signature&&byline&&mode==='client'?'\n\n'+byline:'')+(appendOriginal?'\n\n'+editionLabels[lang].source+'\n'+project.activeRequest!.originalText:'');
  const currentText=renderExport(body,format,hide);
  const blocked=outdated||mode!=='base'&&questionsBlockReason!==null;
  const isEmpty=!text.trim()||blocked;
  // A sent baseline must always map to the exact reviewed project. Freeform
  // editions and differently formatted text cannot overwrite that baseline.
  const canRecord=activeTab==='brief'&&mode==='base'&&currentText===rawText;
  const latestText=useRef(currentText);
  const [attempt,setAttempt]=useState('');
  useEffect(()=>{ latestText.current=currentText;setNonBriefStatus('idle');setFailed(false); },[currentText,mode]);
  useEffect(()=>{setEdition(demoEdit?'client':'base');setEditing(demoEdit);setUndo(null);},[project.activeRequest,demoEdit]);
  function updateDraft(next:Edited|undefined){
    if (mode==='base'||demo)return;
    if(next)scratch[mode]=next;
    else delete scratch[mode];
    refresh(i=>i+1);
  }
  function revise(value:string){
    if(!undo)setUndo(saved??{text:seed,seed,revision:project.draftRevision});
    updateDraft({...saved,text:value,seed:saved?.seed??seed,revision:saved?.revision??project.draftRevision});
  }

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
    const capturedTab = canRecord?'brief':'other';
    setAttempt(currentText);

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
      if (capturedText!==latestText.current||!previewTextareaRef.current) return;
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
    if (bundle === null || isEmpty || isStaleBundle || !canRecord) {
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
    ((canRecord && attempt===currentText && lastCopyStatus === 'denied') ||
      (!canRecord && nonBriefStatus === 'denied'));

  const showCopied =
    !isBundleUnavailable &&
    !isQuestionsBlocked &&
    ((canRecord && attempt===currentText && lastCopyStatus === 'copied') ||
      (!canRecord && nonBriefStatus === 'copied'));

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

  const printable=!!project.activeRequest && !isBundleUnavailable && !isQuestionsBlocked && !isEmpty && !isStaleBundle;
  const printLanguage=lang;
  // Ctrl+P and the browser menu must also exclude snapshots and editor controls.
  // A background editor parked during a tour must never print the user's work.
  useEffect(() => {
    let clear: (()=>void) | undefined;
    const before=()=>{
      if (!previewTextareaRef.current?.isConnected || document.body.classList.contains('briefready-printing')) return;
      clear=preparePrint(printable ? currentText : textareaPlaceholder,printLanguage);
    };
    const after=()=>{clear?.();clear=undefined;};
    window.addEventListener('beforeprint',before);
    window.addEventListener('afterprint',after);
    return ()=>{
      window.removeEventListener('beforeprint',before);
      window.removeEventListener('afterprint',after);
      after();
    };
  },[currentText,printable,printLanguage,textareaPlaceholder]);

  return (
    <div className="workspace-stack">
      <div className="ws-heading">
        <h1 id="main-heading" className="ws-title" tabIndex={-1}>
          {tx.outputsHeading}
        </h1>
        <p className="ws-subtitle">{tx.outputHint}</p>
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
          <strong>{tx.draft}</strong>
          <span>{project.draftRevision}</span>
        </div>
        <div className="snapshot-card">
          <strong>{tx.lastCopiedLabel}</strong>
          <span>
            {project.lastCopy
              ? `${project.lastCopy.copyMethod === 'manual_confirmed' ? tx.manualCopy + ' · ' : ''}${project.lastCopy.exactClientText.slice(0, 48)}...`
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
        <div ref={outputTabs} className="output-tabs" role="tablist" aria-label={tx.outputsHeading}>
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
                {label}<span className="tab-ink" aria-hidden="true" />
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
          {project.activeRequest&&bundle&&!isStaleBundle&&(
            <div className="edition-options">
              {activeTab==='brief'&&<div className="edition-choices" role="group" aria-label={copy.format}>
                {(['base','working','client'] as const).map(key=>
                  <button type="button" key={key} aria-pressed={mode===key}
                    onClick={()=>{setEdition(key);setEditing(false);setUndo(null);}}>{copy[key]}</button>)}
              </div>}
              {mode!=='base'&&<div className="edition-form">
                <p>{copy.note}</p>
                <div className="ws-action-row">
                  <button className="btn btn-secondary btn-sm" type="button" aria-expanded={editing} onClick={()=>setEditing(!editing)}>{editing?copy.preview:copy.edit}</button>
                  {undo&&<button className="btn btn-ghost btn-sm" type="button" onClick={()=>{updateDraft(undo);setUndo(null);}}>{copy.undo}</button>}
                  {saved&&<button className="btn btn-ghost btn-sm" type="button" onClick={()=>{if(window.confirm(copy.confirm)){setUndo(saved);updateDraft(undefined);}}}>{copy.reset}</button>}
                </div>
                {editing&&<label className="edition-editor">{copy[mode]}
                  <textarea className="editor-input" rows={10} maxLength={100000} value={text} onChange={e=>revise(e.target.value)}/>
                </label>}
                {outdated&&<div className="edition-warning" role="alert"><p>{copy.stale}</p>
                  <button type="button" className="btn btn-secondary" onClick={()=>updateDraft({text,seed,revision:project.draftRevision})}>{copy.reviewed}</button>
                </div>}
                {questionsBlockReason&&<p role="alert">{copy.unreviewed}</p>}
              </div>}
              <div className="edition-controls">
                <label>{copy.format} <select value={format} onChange={e=>setFormat(e.target.value as CopyFormat)}>
                  <option value="plain">{copy.plain}</option><option value="whatsapp">WhatsApp</option><option value="markdown">Markdown</option>
                </select></label>
                {mode==='client'&&byline&&<label><input type="checkbox" checked={signature} onChange={e=>sign(e.target.checked)}/>{{en:'Include profile',hi:'प्रोफ़ाइल जोड़ें',mr:'प्रोफाइल जोडा'}[language]}</label>}
                <label><input type="checkbox" checked={hide} onChange={e=>setHide(e.target.checked)}/>{copy.mask}</label>
                {activeTab==='brief'&&<label><input type="checkbox" checked={original} onChange={e=>setOriginal(e.target.checked)}/>{copy.original}</label>}
              </div>
              {lang!==source&&<p>{copy.language}</p>}
              {appendOriginal&&<p className="edition-warning">{copy.raw}</p>}
              {activeTab==='brief'&&!canRecord&&<p>{copy.local}</p>}
            </div>)}
          <div className="output-paper-wrap">
            <div className="output-sheet-meta">
              <h2 className="output-doc-title">{activeTabLabel}</h2>
              <span>{tx.draft} · {bundle?.draftRevision ?? project.draftRevision}</span>
            </div>
            <textarea
              ref={previewTextareaRef}
              id="output-preview-textarea"
              className="output-preview-box"
              readOnly
              value={currentText}
              placeholder={textareaPlaceholder}
            />
          </div>

          <p className="decision-note" id="print-brief-hint" role="status">{printFailed?printError:printHint}</p>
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
            <button type="button" className="btn btn-secondary" aria-describedby="print-brief-hint"
              disabled={!printable}
              onClick={()=>setPrintFailed(!printPreview(currentText,printLanguage))}>
              {printLabel}
            </button>

            <button type="button" className="btn btn-secondary" disabled={!printable} onClick={()=>{
              try{saveMarkdown(renderExport(body,'markdown',hide),'BriefReady-'+(mode==='base'?activeTab:mode)+'.md');setFailed(false);}
              catch{setFailed(true);}
            }}>{copy.download}</button>
            {failed&&<p role="alert">{copy.failed}</p>}
            {canRecord &&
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

            {canRecord &&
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
      {!demo&&project.activeRequest&&activeTab==='brief'&&<SharePanel
        source={project.activeRequest} lang={language} clientLang={lang} text={mode!=='working'&&printable?text:''}
        revision={project.draftRevision} onStageReply={onStageReply} replyText={replyText} />}
    </div>
  );
}
