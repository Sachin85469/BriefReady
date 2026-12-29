import { useState, type ChangeEvent } from 'react';
import { Download, Info, ShieldCheck, Upload, X } from 'lucide-react';
import type { Project } from '../../contracts';
import type { RecoveryAdapter } from '../integration/adapters';
import { useLanguage } from '../i18n';
import { WORKSPACE_EXTRA } from '../i18n/workspaceExtra';
import type { AppState } from '../state/reducer';

interface PrivacyPanelProps {
  readonly state: AppState;
  readonly recoveryAdapter: RecoveryAdapter;
  readonly onMaskedTextChange: (text: string) => void;
  readonly onConsentChange: (granted: boolean) => void;
  readonly onDismissSuggestion: (suggestionId: string) => void;
  readonly onImportProject: (project: Project) => void;
}

export function PrivacyPanel({
  state,
  recoveryAdapter,
  onMaskedTextChange,
  onConsentChange,
  onDismissSuggestion,
  onImportProject,
}: PrivacyPanelProps) {
  const { language } = useLanguage();
  const tx = WORKSPACE_EXTRA[language];
  const [importError, setImportError] = useState<string | null>(null);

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

  const handleExport = () => {
    if (!recoveryAdapter.available) return;
    const serialized = recoveryAdapter.serializePublicProject(state.project);
    const blob = new Blob([serialized], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${state.project.projectId}.json`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    setImportError(null);
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || !recoveryAdapter.available) return;
    if (file.size > 1_000_000) {
      setImportError(`${tx.importErrorTitle}: File is larger than 1 MB.`);
      return;
    }
    try {
      const raw = await file.text();
      const result = recoveryAdapter.validateAndParseImport(raw);
      if (!result.ok || !result.project) {
        setImportError(
          `${tx.importErrorTitle}: ${result.error ?? 'Invalid project file.'}`
        );
        return;
      }
      onImportProject(result.project);
    } catch {
      setImportError(`${tx.importErrorTitle}: Unable to read file.`);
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
      {apiMessage && (
        <div className="inline-info inline-info--example" role="status">
          <Info size={17} aria-hidden="true" />
          <span>{apiMessage}</span>
        </div>
      )}

      {/* Optional masked preview & unchecked-by-default consent */}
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
            placeholder="Example: Ask [contact] for photos."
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

      {/* File save / reopen — shown ONLY when Mansi's validated recovery adapter is connected */}
      <section className="ws-surface workspace-stack">
        {!recoveryAdapter.available ? (
          <p className="decision-note">{tx.recoveryHiddenNote}</p>
        ) : (
          <>
            <p className="decision-note">{tx.saveWarning}</p>
            <div className="decision-actions">
              <button
                type="button"
                className="btn btn-secondary"
                onClick={handleExport}
              >
                <Download size={16} aria-hidden="true" />
                <span>{tx.saveFileBtn}</span>
              </button>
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
            {importError && (
              <div className="inline-feedback" role="alert">
                <span>{importError}</span>
              </div>
            )}
          </>
        )}
      </section>
    </div>
  );
}
