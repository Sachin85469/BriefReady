import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Project, Snapshot } from '../contracts';
import { MAX_RECOVERY_FILE_BYTES } from '../recovery/schema';
import type { RecoveryAdapter } from '../app/integration/adapters';
import { LanguageProvider } from '../app/i18n';
import { LANGUAGE_STORAGE_KEY, type LanguageCode } from '../app/i18n/translations';
import { WORKSPACE_EXTRA } from '../app/i18n/workspaceExtra';
import { PrivacyPanel } from '../app/components/PrivacyPanel';
import { createInitialState, type AppState } from '../app/state/reducer';

function makeSnapshot(snapshotId: string, exactText: string): Snapshot {
  return {
    snapshotId,
    projectId: 'proj-1',
    draftRevision: 1,
    sourceRevisions: {},
    exactClientText: exactText,
    reviewedFieldValues: {},
    decisions: [],
    copyMethod: 'clipboard',
    createdAtIso: '2026-12-29T00:00:00.000Z',
  };
}

function makeProject(overrides: Partial<Project> = {}): Project {
  return {
    ...createInitialState().project,
    ...overrides,
  };
}

function makeState(overrides: Partial<AppState> = {}): AppState {
  return {
    ...createInitialState(),
    ...overrides,
  };
}

function reviewed() {
  const draftText='Prepare a launch poster.';
  return makeState({draftText,project:makeProject({
    activeRequest:{kind:'request',originalText:draftText,sourceId:'project-req',sourceRevision:1},
  })});
}

function makeAdapter(overrides: Partial<RecoveryAdapter> = {}): RecoveryAdapter {
  return {
    available: true,
    serializePublicProject: vi.fn((project) => JSON.stringify(project)),
    validateAndParseImport: vi.fn(() => ({
      ok: true,
      project: makeProject({ projectId: 'proj-imported' }),
    })),
    ...overrides,
  };
}

function renderPrivacyPanel(options: {
  language?: LanguageCode;
  state?: AppState;
  recoveryAdapter?: RecoveryAdapter;
  onImportProject?: (project: Project) => void;
}) {
  const language = options.language ?? 'en';
  window.localStorage.setItem(LANGUAGE_STORAGE_KEY, language);
  const state = options.state ?? makeState();
  const recoveryAdapter = options.recoveryAdapter ?? makeAdapter();
  const onImportProject = options.onImportProject ?? vi.fn();

  const view = render(
    <LanguageProvider>
      <PrivacyPanel
        state={state}
        recoveryAdapter={recoveryAdapter}
        onMaskedTextChange={vi.fn()}
        onConsentChange={vi.fn()}
        onDismissSuggestion={vi.fn()}
        onImportProject={onImportProject}
      />
    </LanguageProvider>
  );

  const fileInput = view.container.querySelector(
    'input[type="file"]'
  ) as HTMLInputElement | null;

  return { ...view, fileInput, onImportProject, recoveryAdapter };
}

function createDeferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function makeMockFile(
  name: string,
  options: {
    size: number;
    arrayBuffer: () => Promise<ArrayBuffer>;
  }
): File {
  const file = new File([''], name, { type: 'application/json' });
  Object.defineProperty(file, 'size', {
    configurable: true,
    value: options.size,
  });
  Object.defineProperty(file, 'arrayBuffer', {
    configurable: true,
    value: options.arrayBuffer,
  });
  return file;
}

describe('PrivacyPanel', () => {
  let originalCreateObjectURL: PropertyDescriptor | undefined;
  let originalRevokeObjectURL: PropertyDescriptor | undefined;

  beforeEach(() => {
    window.localStorage.clear();
    document.documentElement.lang = 'en';
    originalCreateObjectURL = Object.getOwnPropertyDescriptor(
      URL,
      'createObjectURL'
    );
    originalRevokeObjectURL = Object.getOwnPropertyDescriptor(
      URL,
      'revokeObjectURL'
    );
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    if (originalCreateObjectURL) {
      Object.defineProperty(URL, 'createObjectURL', originalCreateObjectURL);
    } else {
      Reflect.deleteProperty(URL, 'createObjectURL');
    }
    if (originalRevokeObjectURL) {
      Object.defineProperty(URL, 'revokeObjectURL', originalRevokeObjectURL);
    } else {
      Reflect.deleteProperty(URL, 'revokeObjectURL');
    }
    cleanup();
  });

  it('rejects files larger than MAX_RECOVERY_FILE_BYTES with localized alerts in en, hi, and mr without calling onImportProject', async () => {
    for (const lang of ['en', 'hi', 'mr'] as const) {
      const { fileInput, onImportProject } = renderPrivacyPanel({
        language: lang,
      });
      expect(fileInput).not.toBeNull();

      const oversized = makeMockFile('huge.json', {
        size: MAX_RECOVERY_FILE_BYTES + 1,
        arrayBuffer: vi.fn().mockResolvedValue(new ArrayBuffer(0)),
      });

      fireEvent.change(fileInput!, { target: { files: [oversized] } });

      const alert = await screen.findByRole('alert');
      expect(alert).toHaveTextContent(WORKSPACE_EXTRA[lang].importErrorTitle);
      expect(alert).toHaveTextContent('1 MB');
      if (lang !== 'en') {
        expect(alert.textContent).not.toMatch(/File is larger/i);
        expect(alert.textContent).not.toMatch(/Could not open/i);
      }
      expect(onImportProject).not.toHaveBeenCalled();
      cleanup();
    }
  });

  it('rejects invalid raw UTF-8 bytes via fatal TextDecoder without calling onImportProject', async () => {
    const invalidBytes = new Uint8Array([0xff, 0xfe, 0x80, 0xc3]);

    // English
    const enView = renderPrivacyPanel({ language: 'en' });
    const badFileEn = new File([invalidBytes], 'corrupt.json', {
      type: 'application/json',
    });
    fireEvent.change(enView.fileInput!, { target: { files: [badFileEn] } });

    const enAlert = await screen.findByRole('alert');
    expect(enAlert).toHaveTextContent(WORKSPACE_EXTRA.en.importErrorTitle);
    expect(enAlert).toHaveTextContent(/UTF-8/i);
    expect(enView.onImportProject).not.toHaveBeenCalled();
    expect(enView.recoveryAdapter.validateAndParseImport).not.toHaveBeenCalled();
    cleanup();

    // Hindi — no English error wording leaked
    const hiView = renderPrivacyPanel({ language: 'hi' });
    const badFileHi = new File([invalidBytes], 'corrupt-hi.json', {
      type: 'application/json',
    });
    fireEvent.change(hiView.fileInput!, { target: { files: [badFileHi] } });

    const hiAlert = await screen.findByRole('alert');
    expect(hiAlert).toHaveTextContent(WORKSPACE_EXTRA.hi.importErrorTitle);
    expect(hiAlert).toHaveTextContent(/मान्य UTF-8/i);
    expect(hiAlert.textContent).not.toMatch(/not valid UTF-8/i);
    expect(hiView.onImportProject).not.toHaveBeenCalled();
  });

  it('does not leak English validator error strings when language is hi or mr', async () => {
    const adapter = makeAdapter({
      validateAndParseImport: vi.fn(() => ({
        ok: false,
        error: 'Unexpected token in JSON payload',
      })),
    });

    const { fileInput, onImportProject } = renderPrivacyPanel({
      language: 'mr',
      recoveryAdapter: adapter,
    });
    const file = new File(['{bad'], 'bad.json', { type: 'application/json' });
    fireEvent.change(fileInput!, { target: { files: [file] } });

    const alert = await screen.findByRole('alert');
    expect(adapter.validateAndParseImport).toHaveBeenCalledTimes(1);
    expect(alert).toHaveTextContent(WORKSPACE_EXTRA.mr.importErrorTitle);
    expect(alert).toHaveTextContent('अवैध प्रोजेक्ट फाइल');
    expect(alert.textContent).not.toContain('Unexpected token');
    expect(onImportProject).not.toHaveBeenCalled();
  });

  it('shows lastCopy vs sentCopy warning only when latest copy is unsent or differs from sentCopy', () => {
    // Both null -> warning absent
    renderPrivacyPanel({
      state: makeState({
        project: makeProject({ lastCopy: null, sentCopy: null }),
      }),
    });
    expect(
      screen.queryByText(/has not been marked as sent|differs from the version marked as sent/i)
    ).not.toBeInTheDocument();
    cleanup();

    // Equal snapshotId -> warning absent
    renderPrivacyPanel({
      state: makeState({
        project: makeProject({
          lastCopy: makeSnapshot('snap-1', 'Same brief'),
          sentCopy: makeSnapshot('snap-1', 'Same brief'),
        }),
      }),
    });
    expect(
      screen.queryByText(/has not been marked as sent|differs from the version marked as sent/i)
    ).not.toBeInTheDocument();
    cleanup();

    // Non-null lastCopy with sentCopy === null -> warning shown
    renderPrivacyPanel({
      state: makeState({
        project: makeProject({
          lastCopy: makeSnapshot('snap-2', 'Copied draft'),
          sentCopy: null,
        }),
      }),
    });
    expect(
      screen.getByText(/latest copied brief has not been marked as sent/i)
    ).toBeInTheDocument();
    cleanup();

    // Different snapshotIds -> warning shown (also verify Marathi localization)
    renderPrivacyPanel({
      language: 'mr',
      state: makeState({
        project: makeProject({
          lastCopy: makeSnapshot('snap-3', 'New copy'),
          sentCopy: makeSnapshot('snap-2', 'Earlier sent copy'),
        }),
      }),
    });
    const statusNodes = screen.getAllByRole('status');
    expect(
      statusNodes.some((node) =>
        node.textContent?.includes('आवृत्तीपेक्षा वेगळा आहे')
      )
    ).toBe(true);
  });

  it('ignores slow earlier file selection when a newer file finishes first (race guard)', async () => {
    const projectB = makeProject({ projectId: 'proj-B' });
    const adapter = makeAdapter({
      validateAndParseImport: vi.fn((raw) => {
        if (raw === 'BAD_A') {
          return { ok: false, error: 'Stale error from A' };
        }
        return { ok: true, project: projectB };
      }),
    });

    const { fileInput, onImportProject } = renderPrivacyPanel({
      recoveryAdapter: adapter,
    });

    const deferredA = createDeferred<ArrayBuffer>();
    const encodedA = new TextEncoder().encode('BAD_A').buffer;
    const encodedB = new TextEncoder().encode('{"ok":true}').buffer;

    const fileA = makeMockFile('slow-a.json', {
      size: encodedA.byteLength,
      arrayBuffer: () => deferredA.promise,
    });
    const fileB = makeMockFile('fast-b.json', {
      size: encodedB.byteLength,
      arrayBuffer: () => Promise.resolve(encodedB),
    });

    fireEvent.change(fileInput!, { target: { files: [fileA] } });
    fireEvent.change(fileInput!, { target: { files: [fileB] } });

    await waitFor(() => {
      expect(onImportProject).toHaveBeenCalledTimes(1);
    });
    expect(onImportProject).toHaveBeenCalledWith(projectB);
    expect(
      screen.getByText(/external review permission is turned off/i)
    ).toBeInTheDocument();

    // Now let slow invalid file A finish — it must NOT clobber B or show an alert
    await act(async () => {
      deferredA.resolve(encodedA);
      await deferredA.promise;
    });

    expect(onImportProject).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(
      screen.getByText(/external review permission is turned off/i)
    ).toBeInTheDocument();
  });

  it('ignores slow valid file A when newer valid file B finishes first', async () => {
    const projectA = makeProject({ projectId: 'proj-A' });
    const projectB = makeProject({ projectId: 'proj-B' });
    const adapter = makeAdapter({
      validateAndParseImport: vi.fn((raw) => ({
        ok: true,
        project: raw === 'A' ? projectA : projectB,
      })),
    });

    const { fileInput, onImportProject } = renderPrivacyPanel({
      recoveryAdapter: adapter,
    });

    const deferredA = createDeferred<ArrayBuffer>();
    const bufA = new TextEncoder().encode('A').buffer;
    const bufB = new TextEncoder().encode('B').buffer;

    const fileA = makeMockFile('a.json', {
      size: bufA.byteLength,
      arrayBuffer: () => deferredA.promise,
    });
    const fileB = makeMockFile('b.json', {
      size: bufB.byteLength,
      arrayBuffer: () => Promise.resolve(bufB),
    });

    fireEvent.change(fileInput!, { target: { files: [fileA] } });
    fireEvent.change(fileInput!, { target: { files: [fileB] } });

    await waitFor(() => {
      expect(onImportProject).toHaveBeenCalledWith(projectB);
    });

    await act(async () => {
      deferredA.resolve(bufA);
      await deferredA.promise;
    });

    expect(onImportProject).toHaveBeenCalledTimes(1);
    expect(onImportProject).toHaveBeenLastCalledWith(projectB);
  });

  it('lets users cancel a valid import without replacing unsaved text or claiming success',async()=>{
    const confirm=vi.spyOn(window,'confirm').mockReturnValue(false);
    const {fileInput,onImportProject}=renderPrivacyPanel({state:makeState({draftText:'Keep this'})});
    fireEvent.change(fileInput!,{target:{files:[new File(['valid'],'open.json')]}});
    await waitFor(()=>expect(confirm).toHaveBeenCalledOnce());
    expect(onImportProject).not.toHaveBeenCalled();
    expect(screen.queryByText(/external review permission is turned off/i)).toBeNull();
    expect(screen.getByRole('button',{name:WORKSPACE_EXTRA.en.saveFileBtn})).toBeDisabled();
  });

  it('warns before saving an older review and rejects files that cannot reopen',()=>{
    const adapter=makeAdapter({validateAndParseImport:vi.fn(()=>({ok:false,error:'Invalid'}))});
    const confirm=vi.spyOn(window,'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true);
    renderPrivacyPanel({state:{...reviewed(),replyText:'A new reply'},recoveryAdapter:adapter});
    const save=screen.getByRole('button',{name:WORKSPACE_EXTRA.en.saveFileBtn});
    fireEvent.click(save);
    expect(confirm).toHaveBeenCalledOnce();
    expect(adapter.serializePublicProject).not.toHaveBeenCalled();
    fireEvent.click(save);
    expect(adapter.validateAndParseImport).toHaveBeenCalledOnce();
    expect(screen.getByRole('alert')).toBeVisible();
  });

  it('defers URL.revokeObjectURL on export and catches export errors safely', async () => {
    vi.useFakeTimers();
    const createSpy = vi.fn(() => 'blob:mock-project-url');
    const revokeSpy = vi.fn();
    Object.defineProperty(URL, 'createObjectURL', {
      configurable: true,
      value: createSpy,
    });
    Object.defineProperty(URL, 'revokeObjectURL', {
      configurable: true,
      value: revokeSpy,
    });
    const clickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => {});

    const adapter = makeAdapter();
    renderPrivacyPanel({ recoveryAdapter: adapter, state: reviewed() });

    fireEvent.click(
      screen.getByRole('button', { name: WORKSPACE_EXTRA.en.saveFileBtn })
    );

    expect(createSpy).toHaveBeenCalledTimes(1);
    expect(clickSpy).toHaveBeenCalledTimes(1);
    expect(revokeSpy).not.toHaveBeenCalled();
    cleanup(); // Moving to another tab must not cancel deferred URL cleanup.

    act(() => {
      vi.advanceTimersByTime(999);
    });
    expect(revokeSpy).not.toHaveBeenCalled();

    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(revokeSpy).toHaveBeenCalledTimes(1);
    expect(revokeSpy).toHaveBeenCalledWith('blob:mock-project-url');

    cleanup();
    vi.useRealTimers();

    // Error handling when serializer throws
    const user = userEvent.setup();
    const failingAdapter = makeAdapter({
      serializePublicProject: vi.fn(() => {
        throw new Error('Disk full');
      }),
    });
    renderPrivacyPanel({
      language: 'hi',
      recoveryAdapter: failingAdapter,
      state: reviewed(),
    });

    await user.click(
      screen.getByRole('button', { name: WORKSPACE_EXTRA.hi.saveFileBtn })
    );

    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('सहेजी नहीं जा सकी');
    expect(alert.textContent).not.toMatch(/Could not save/i);
  });

  it('clears prior import error on valid import, shows inline success notice, and clears success notice on subsequent export or failed import', async () => {
    const createSpy = vi.fn(() => 'blob:mock-export');
    const revokeSpy = vi.fn();
    Object.defineProperty(URL, 'createObjectURL', {
      configurable: true,
      value: createSpy,
    });
    Object.defineProperty(URL, 'revokeObjectURL', {
      configurable: true,
      value: revokeSpy,
    });
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

    vi.spyOn(window,'confirm').mockReturnValue(true);
    const importedProject = makeProject({ projectId: 'proj-valid' });
    const adapter = makeAdapter({
      validateAndParseImport: vi.fn((raw) => {
        if (raw === 'bad') {
          return { ok: false, error: 'Bad schema' };
        }
        return { ok: true, project: importedProject };
      }),
    });

    const { fileInput, onImportProject } = renderPrivacyPanel({
      recoveryAdapter: adapter,
      state: reviewed(),
    });

    // 1. Trigger import error
    fireEvent.change(fileInput!, {
      target: {
        files: [new File(['bad'], 'bad.json', { type: 'application/json' })],
      },
    });
    expect(await screen.findByRole('alert')).toHaveTextContent('Bad schema');

    // 2. Valid import clears error, invokes onImportProject, and shows success notice
    fireEvent.change(fileInput!, {
      target: {
        files: [new File(['good'], 'good.json', { type: 'application/json' })],
      },
    });
    await waitFor(() => {
      expect(onImportProject).toHaveBeenCalledWith(importedProject);
    });
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    const successNotice = screen.getByText(
      /external review permission is turned off/i
    );
    expect(successNotice).toHaveTextContent(/private notes were cleared/i);
    expect(successNotice).toHaveTextContent(/review the brief before sending/i);

    // 3. Export clears prior success notice
    fireEvent.click(
      screen.getByRole('button', { name: WORKSPACE_EXTRA.en.saveFileBtn })
    );
    expect(
      screen.queryByText(/external review permission is turned off/i)
    ).not.toBeInTheDocument();

    // 4. Re-import successfully, then fail import -> clears success notice and shows alert
    fireEvent.change(fileInput!, {
      target: {
        files: [new File(['good'], 'good2.json', { type: 'application/json' })],
      },
    });
    expect(
      await screen.findByText(/external review permission is turned off/i)
    ).toBeInTheDocument();

    fireEvent.change(fileInput!, {
      target: {
        files: [new File(['bad'], 'bad2.json', { type: 'application/json' })],
      },
    });
    expect(await screen.findByRole('alert')).toHaveTextContent('Bad schema');
    expect(
      screen.queryByText(/external review permission is turned off/i)
    ).not.toBeInTheDocument();
  });
});
