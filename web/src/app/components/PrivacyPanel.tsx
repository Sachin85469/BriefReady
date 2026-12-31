import { OptionalReview, type PassageReview } from './OptionalReview';
import { PASSAGE } from '../i18n/passageReview';
import type { ReviewApiAdapter } from '../integration/adapters';
import type { AddFindingPayload } from '../state/reducer';
import { useEffect, useRef, useState, type ChangeEvent, type RefObject } from 'react';
import { Download, Info, ShieldCheck, Upload, X } from 'lucide-react';
import type { Project } from '../../contracts';
import { MAX_RECOVERY_FILE_BYTES } from '../../recovery/schema';
import type { RecoveryAdapter } from '../integration/adapters';
import { useLanguage } from '../i18n';
import type { LanguageCode } from '../i18n/translations';
import { WORKSPACE_EXTRA } from '../i18n/workspaceExtra';
import { hasWorkToProtect, type AppState } from '../state/reducer';

const MAX_FILE_BYTES_LABEL = MAX_RECOVERY_FILE_BYTES.toLocaleString('en-US');

const projectFiles = {
  en: {
    first:'Review the request before saving a project file.',
    stale:'Save the last review only? Unreviewed changes to the request or reply will not be included.',
    replace:'Open this file and replace the current project? Unsaved changes and private notes will be lost.',
  },
  hi: {
    first:'प्रोजेक्ट फ़ाइल सहेजने से पहले अनुरोध की समीक्षा करें।',
    stale:'सिर्फ़ पिछली समीक्षा सहेजें? अनुरोध या जवाब के बिना जाँचे बदलाव शामिल नहीं होंगे।',
    replace:'यह फ़ाइल खोलकर मौजूदा प्रोजेक्ट बदलें? बिना सहेजे बदलाव और निजी नोट्स हट जाएँगे।',
  },
  mr: {
    first:'प्रकल्पाची फाइल जतन करण्यापूर्वी विनंती तपासा.',
    stale:'फक्त मागील तपासणी जतन करायची? विनंती किंवा उत्तरातील न तपासलेले बदल जतन होणार नाहीत.',
    replace:'ही फाइल उघडून सध्याचा प्रकल्प बदलायचा? जतन न केलेले बदल आणि खाजगी नोंदी हटतील.',
  },
};

type PrivacyErrorState =
  | { readonly kind: 'oversized' }
  | { readonly kind: 'invalid_utf8' }
  | { readonly kind: 'invalid_file'; readonly detail?: string }
  | { readonly kind: 'read_failed' }
  | { readonly kind: 'export_failed' };

const PRIVACY_LOCAL_COPY: Record<
  LanguageCode,
  {
    readonly oversizedFile: string;
    readonly invalidUtf8: string;
    readonly invalidProjectFile: string;
    readonly unableToReadFile: string;
    readonly exportFailed: string;
    readonly unsentCopyNotice: string;
    readonly copyDiffersFromSentNotice: string;
    readonly importSuccessNotice: string;
    readonly maskPreviewPlaceholder: string;
  }
> = {
  en: {
    oversizedFile: `File is larger than the ${MAX_FILE_BYTES_LABEL}-byte (1 MB) limit.`,
    invalidUtf8: 'File is not valid UTF-8 text.',
    invalidProjectFile: 'Invalid project file.',
    unableToReadFile: 'Unable to read file.',
    exportFailed:
      'Could not save the project file. Please try again or copy your brief text manually.',
    unsentCopyNotice:
      'Your latest copied brief has not been marked as sent yet. Mark it as sent in Outputs after sending so reply checks compare against the right version.',
    copyDiffersFromSentNotice:
      'Your latest copied brief differs from the version marked as sent. Check which version you actually sent before comparing a client reply.',
    importSuccessNotice:
      'Project file opened. External review permission is turned off, private notes were cleared, and please review the brief before sending.',
    maskPreviewPlaceholder: 'Example: Ask [contact] for photos.',
  },
  hi: {
    oversizedFile: `फ़ाइल ${MAX_FILE_BYTES_LABEL} बाइट्स (1 MB) की सीमा से बड़ी है।`,
    invalidUtf8: 'फ़ाइल मान्य UTF-8 पाठ नहीं है।',
    invalidProjectFile: 'अमान्य प्रोजेक्ट फ़ाइल।',
    unableToReadFile: 'फ़ाइल पढ़ी नहीं जा सकी।',
    exportFailed:
      'प्रोजेक्ट फ़ाइल सहेजी नहीं जा सकी। कृपया फिर से प्रयास करें या ब्रीफ़ का पाठ मैन्युअल रूप से कॉपी करें।',
    unsentCopyNotice:
      'आपका आखिरी बार कॉपी किया ब्रीफ़ अभी भेजा हुआ चिह्नित नहीं है। भेजने के बाद इसे आउटपुट में भेजा हुआ चिह्नित करें ताकि जवाब की तुलना सही संस्करण से हो।',
    copyDiffersFromSentNotice:
      'आपका आखिरी बार कॉपी किया ब्रीफ़ भेजे हुए चिह्नित संस्करण से अलग है। क्लाइंट के जवाब की तुलना करने से पहले जाँच लें कि आपने कौन-सा संस्करण भेजा था।',
    importSuccessNotice:
      'प्रोजेक्ट फ़ाइल खुल गई। बाहरी समीक्षा की अनुमति बंद है, निजी नोट्स हटा दिए गए हैं, और कृपया भेजने से पहले ब्रीफ़ की समीक्षा करें।',
    maskPreviewPlaceholder: 'उदाहरण: फ़ोटो के लिए [संपर्क] से पूछें।',
  },
  mr: {
    oversizedFile: `फाइल ${MAX_FILE_BYTES_LABEL} बाइट्स (1 MB) च्या मर्यादेपेक्षा मोठी आहे.`,
    invalidUtf8: 'फाइल वैध UTF-8 मजकूर नाही.',
    invalidProjectFile: 'अवैध प्रोजेक्ट फाइल.',
    unableToReadFile: 'फाइल वाचता आली नाही.',
    exportFailed:
      'प्रोजेक्ट फाइल जतन करता आली नाही. कृपया पुन्हा प्रयत्न करा किंवा ब्रीफचा मजकूर स्वतः कॉपी करा.',
    unsentCopyNotice:
      'तुम्ही शेवटी कॉपी केलेला ब्रीफ अजून पाठवला म्हणून चिन्हांकित केलेला नाही. पाठवल्यानंतर तो आउटपुटमध्ये चिन्हांकित करा म्हणजे उत्तरांची तुलना योग्य आवृत्तीशी होईल.',
    copyDiffersFromSentNotice:
      'तुम्ही शेवटी कॉपी केलेला ब्रीफ पाठवला म्हणून चिन्हांकित केलेल्या आवृत्तीपेक्षा वेगळा आहे. क्लायंटच्या उत्तराची तुलना करण्यापूर्वी कोणती आवृत्ती पाठवली ते तपासा.',
    importSuccessNotice:
      'प्रोजेक्ट फाइल उघडली. बाह्य तपासणीची परवानगी बंद आहे, खाजगी नोंदी काढून टाकल्या आहेत आणि कृपया पाठवण्यापूर्वी ब्रीफची तपासणी करा.',
    maskPreviewPlaceholder: 'उदाहरण: फोटोंसाठी [संपर्क] ला विचारा.',
  },
};

function readFileBytes(file: File): Promise<ArrayBuffer> {
  if (typeof file.arrayBuffer === 'function') {
    return file.arrayBuffer();
  }
  return new Promise<ArrayBuffer>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (reader.result instanceof ArrayBuffer) {
        resolve(reader.result);
      } else {
        reject(new Error('Expected ArrayBuffer result.'));
      }
    };
    reader.onerror = () => {
      reject(reader.error ?? new Error('Unable to read file.'));
    };
    reader.readAsArrayBuffer(file);
  });
}

interface PrivacyPanelProps {
  readonly children?: React.ReactNode;
  readonly state: AppState;
  readonly reviewApi?: ReviewApiAdapter;
  readonly passageReview?: RefObject<PassageReview | null>;
  readonly onAdd?: (finding: AddFindingPayload) => void;
  readonly recoveryAdapter: RecoveryAdapter;
  readonly onMaskedTextChange: (text: string) => void;
  readonly onConsentChange: (granted: boolean) => void;
  readonly onDismissSuggestion: (suggestionId: string) => void;
  readonly onImportProject: (project: Project) => void;
}

export function PrivacyPanel({
  children,
  state,
  reviewApi, onAdd, passageReview,
  recoveryAdapter,
  onMaskedTextChange,
  onConsentChange,
  onDismissSuggestion,
  onImportProject,
}: PrivacyPanelProps) {
  const reviewKey = JSON.stringify([state.project.projectId, state.project.draftRevision,
    state.project.activeRequest?.sourceRevision, state.project.reply?.sourceRevision,
    state.nextRequestCounter]);
  const { language } = useLanguage();
  const tx = WORKSPACE_EXTRA[language];
  const localCopy = PRIVACY_LOCAL_COPY[language];
  const [importError, setImportError] = useState<PrivacyErrorState | null>(null);
  const [importSuccess, setImportSuccess] = useState(false);
  const importSeqRef = useRef(0);
  const files=projectFiles[language];
  const unreviewed=state.draftText !== state.project.activeRequest?.originalText ||
    state.replyText !== (state.project.reply?.originalText ?? '');
  useEffect(() => () => { importSeqRef.current += 1; }, [state.project.activeRequest]);

  const apiMessage = (() => {
    switch (state.apiStatus) {
      case 'unavailable':
        return tx.apiUnavailableNote;
      case 'timeout':
        return tx.apiTimeoutNote;
      case 'rate_limited':
        return tx.apiRateLimitedNote;
      case 'refused':
        return tx.apiRefusedNote;
      case 'error':
        return tx.apiErrorNote;
      default:
        return null;
    }
  })();

  const { lastCopy, sentCopy } = state.project;
  const copyMismatchNotice =
    lastCopy !== null && sentCopy === null
      ? localCopy.unsentCopyNotice
      : lastCopy !== null &&
          sentCopy !== null &&
          lastCopy.snapshotId !== sentCopy.snapshotId
        ? localCopy.copyDiffersFromSentNotice
        : null;

  const errorMessage = (() => {
    if (!importError) return null;
    switch (importError.kind) {
      case 'oversized':
        return `${tx.importErrorTitle}: ${localCopy.oversizedFile}`;
      case 'invalid_utf8':
        return `${tx.importErrorTitle}: ${localCopy.invalidUtf8}`;
      case 'invalid_file':
        return `${tx.importErrorTitle}: ${
          language === 'en' && importError.detail
            ? importError.detail
            : localCopy.invalidProjectFile
        }`;
      case 'read_failed':
        return `${tx.importErrorTitle}: ${localCopy.unableToReadFile}`;
      case 'export_failed':
        return localCopy.exportFailed;
    }
  })();

  const handleExport = () => {
    if (!recoveryAdapter.available || !state.project.activeRequest) return;
    if (unreviewed && !window.confirm(files.stale)) return;
    setImportError(null);
    setImportSuccess(false);
    let url: string | null = null;
    try {
      const serialized = recoveryAdapter.serializePublicProject({ ...state.project, replyChanges: state.replyChanges });
      if (!recoveryAdapter.validateAndParseImport(serialized).ok) {
        setImportError({kind:'export_failed'});
        return;
      }
      const blob = new Blob([serialized], { type: 'application/json' });
      url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `${state.project.projectId}.json`;
      link.click();
      const createdUrl = url;
      // Let the browser start the download. Cleanup must outlive this panel.
      window.setTimeout(() => {
        if (typeof URL.revokeObjectURL === 'function') {
          URL.revokeObjectURL(createdUrl);
        }
      }, 1000);
      url = null;
    } catch {
      if (url !== null) {
        URL.revokeObjectURL(url);
      }
      setImportError({ kind: 'export_failed' });
    }
  };

  const handleFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || !recoveryAdapter.available) return;
    const seq = ++importSeqRef.current;
    setImportError(null);
    setImportSuccess(false);
    if (file.size > MAX_RECOVERY_FILE_BYTES) {
      setImportError({ kind: 'oversized' });
      return;
    }
    try {
      const bytes = await readFileBytes(file);
      if (seq !== importSeqRef.current) return;
      let raw: string;
      try {
        raw = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
      } catch {
        if (seq !== importSeqRef.current) return;
        setImportError({ kind: 'invalid_utf8' });
        return;
      }
      if (seq !== importSeqRef.current) return;
      const result = recoveryAdapter.validateAndParseImport(raw);
      if (seq !== importSeqRef.current) return;
      if (!result.ok || !result.project) {
        setImportError({ kind: 'invalid_file', detail: result.error });
        return;
      }
      if (hasWorkToProtect(state) && !window.confirm(files.replace)) return;
      setImportError(null);
      setImportSuccess(true);
      onImportProject(result.project);
    } catch {
      if (seq !== importSeqRef.current) return;
      setImportError({ kind: 'read_failed' });
    }
  };

  return (
    <div className="workspace-stack">
      <div className="ws-heading">
        <h1 id="main-heading" className="ws-title" tabIndex={-1}>
          {tx.privacyTabHeading}
        </h1>
      </div>

      {/* Temporary storage disclosure */}
      <div className="inline-info" role="status">
        <ShieldCheck size={17} aria-hidden="true" />
        <span>{tx.unsavedDisclosure}</span>
      </div>

      {/* API availability / error disclosure */}
      {!reviewApi?.available && apiMessage && (
        <div className="inline-info inline-info--example" role="status">
          <Info size={17} aria-hidden="true" />
          <span>{apiMessage}</span>
        </div>
      )}

      {/* Snapshot mismatch warning when latest copied brief differs from sent baseline */}
      {copyMismatchNotice && (
        <div className="inline-info inline-info--example" role="status">
          <Info size={17} aria-hidden="true" />
          <span>{copyMismatchNotice}</span>
        </div>
      )}

      {children}
      <div className="privacy-split-grid">
      {reviewApi?.available && onAdd ? (
        unreviewed ?
          <p className="decision-note">{PASSAGE[language].blocked}</p> :
          <OptionalReview key={reviewKey} reviewKey={reviewKey} cache={passageReview}
            project={state.project} api={reviewApi} onAdd={onAdd} />
      ) : (
      /* Optional masked preview & unchecked-by-default consent */
      <section className="ws-surface workspace-stack">
        <div className="field-group">
          <label htmlFor="masked-preview-input">{tx.maskPreviewLabel}</label>
          <p className="decision-note">{tx.maskPreviewHint}</p>
          <textarea
            id="masked-preview-input"
            className="editor-input"
            style={{ minBlockSize: '8rem' }}
            value={state.maskedPreviewText}
            onChange={(e) => onMaskedTextChange(e.target.value)}
            placeholder={localCopy.maskPreviewPlaceholder}
          />
        </div>

        <label className="checkbox-row">
          <input
            type="checkbox"
            checked={state.apiConsentGranted}
            disabled={state.apiStatus === 'unavailable'}
            onChange={(e) => onConsentChange(e.target.checked)}
          />
          <span>{tx.consentCheckbox}</span>
        </label>
      </section>
      )}

      {/* File save / reopen — shown ONLY when Mansi's validated recovery adapter is connected */}
      <section className="ws-surface workspace-stack">
        {!recoveryAdapter.available ? (
          <p className="decision-note">{tx.recoveryHiddenNote}</p>
        ) : (
          <>
            <p className="decision-note">{tx.saveWarning}</p>
            {!state.project.activeRequest && <p className="decision-note">{files.first}</p>}
            <div className="privacy-file-block">
              <button
                type="button"
                className="btn btn-primary"
                onClick={handleExport}
                disabled={!state.project.activeRequest}
              >
                <Download size={16} aria-hidden="true" />
                <span>{tx.saveFileBtn}</span>
              </button>
            </div>
            <div className="privacy-file-block">
              <label className="btn btn-secondary" style={{ cursor: 'pointer' }}>
                <Upload size={16} aria-hidden="true" />
                <span>{tx.reopenFileBtn}</span>
                <input
                  type="file"
                  accept="application/json,.json"
                  className="visually-hidden"
                  onChange={handleFileChange}
                />
              </label>
            </div>
            {errorMessage && (
              <div className="inline-feedback" role="alert">
                <span>{errorMessage}</span>
              </div>
            )}
            {importSuccess && !errorMessage && (
              <div className="inline-info" role="status">
                <ShieldCheck size={17} aria-hidden="true" />
                <span>{localCopy.importSuccessNotice}</span>
              </div>
            )}
          </>
        )}
      </section>
      </div>

      {/* Dismissible optional suggestions (never auto-modify accepted work) */}
      {state.pendingSuggestions.length > 0 && (
        <section className="ws-surface workspace-stack" aria-labelledby="sugg-title">
          <h2 id="sugg-title" className="ws-panel-title">
            {tx.suggestionsHeading}
          </h2>
          {state.pendingSuggestions.map((s) => (
            <div key={s.suggestionId} className="suggestion-card">
              <div>
                <strong>{s.field}</strong>
                <p className="decision-note">“{s.quote}” — {s.note}</p>
              </div>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => onDismissSuggestion(s.suggestionId)}
              >
                <X size={14} aria-hidden="true" />
                <span>{tx.dismissBtn}</span>
              </button>
            </div>
          ))}
        </section>
      )}
    </div>
  );
}
