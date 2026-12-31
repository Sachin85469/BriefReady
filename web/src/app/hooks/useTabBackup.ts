import { useEffect, useState } from 'react';
import type { Project } from '../../contracts';
import type { RecoveryAdapter } from '../integration/adapters';
import type { AppState } from '../state/reducer';

const key = 'briefready:tab-backup:v1';

// Opt in per working project. Storage is readable by this origin in this tab.
// Never auto-open a prior client's text or persist raw editor/notes state.
export function useTabBackup(state: AppState, recovery: RecoveryAdapter, restore: (p: Project) => void, preview = false) {
  const [saved, setSaved] = useState(() => {
    if (preview) return false;
    try { return Boolean(sessionStorage.getItem(key)); } catch { return false; }
  });
  const [enabledFor, setEnabledFor] = useState<Project['activeRequest']>(null);
  const [error,setError] = useState('');
  const {project,replyChanges} = state;
  // The immutable source survives normal edits. Imported projects can reuse
  // IDs, and starting an API request increments a counter unrelated to consent.
  const identity = project.activeRequest;
  const emptyWorkspace = !identity && !state.draftText;
  const active = enabledFor !== null && enabledFor === identity;
  const remove = () => {
    setEnabledFor(null);
    try { sessionStorage.removeItem(key); setSaved(false); setError(''); }
    catch { setError('Could not remove the tab backup. Clear this site’s browser data on a shared device.'); }
  };
  useEffect(() => {
    if (preview || !enabledFor) return;
    if (!active) {
      // A reset clears the active backup. Opening another brief must neither
      // overwrite the previous backup nor opt the new project in to storage.
      if (emptyWorkspace) remove();
      else setEnabledFor(null);
      return;
    }
    try {
      const data = recovery.serializePublicProject({...project,replyChanges});
      if (!recovery.validateAndParseImport(data).ok) throw Error('Invalid backup');
      sessionStorage.setItem(key, data);
      setSaved(true);
      setError('');
    } catch {
      setEnabledFor(null);
      setError('Tab recovery stopped. The last backup may be older. Save a project file.');
    }
  }, [project, replyChanges, enabledFor, active, emptyWorkspace, recovery, preview]);

  function reopen() {
    try {
      const data = sessionStorage.getItem(key);
      const result = data && recovery.validateAndParseImport(data);
      if (!result || !result.ok || !result.project) throw Error('Invalid backup');
      if ((state.draftText || state.privateNotes || state.replyText || project.activeRequest) &&
          !window.confirm('Replace this draft with the tab backup? Unsaved changes and private notes will be cleared.')) return;
      restore(result.project);
      setError('');
    } catch { setError('Could not open this backup. The current draft is unchanged.'); }
  }
  if (preview) return undefined;
  return {active, saved, error, reopen, remove, enable: () => {
    if (!identity || (saved && !window.confirm('Replace your previous tab backup with this draft?'))) return;
    setEnabledFor(identity);
  }};
}

export type TabBackup = ReturnType<typeof useTabBackup>;
