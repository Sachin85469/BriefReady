import { act, cleanup, fireEvent, render, renderHook, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../app/App';
import { useTabBackup } from '../app/hooks/useTabBackup';
import { DEFAULT_TEAM_ADAPTERS as adapters } from '../app/integration/liveAdapters';
import { withHistory } from '../app/state/history';
import { appReducer } from '../app/state/reducer';
import { examples, tourStates } from '../app/tour/scenarios';
import { MAX_REQUEST_LENGTH } from '../contracts';

function editor() {
  render(<App />);
  fireEvent.click(screen.getAllByRole('button', { name: /create a brief/i })[0]!);
  return screen.getByLabelText('Client message') as HTMLTextAreaElement;
}

function returningDraft() {
  const input = editor();
  fireEvent.change(input, {target:{value:'Build a five-page website with a contact form.'}});
  fireEvent.submit(input.form!);
  fireEvent.click(within(document.querySelector<HTMLElement>('.stepper')!).getByText('Request'));
  return screen.getByLabelText('Client message') as HTMLTextAreaElement;
}

describe('draft protection', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    Element.prototype.scrollIntoView = vi.fn();
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    sessionStorage.clear();
  });

  it('keeps the existing analysis when the replacement exceeds the limit', () => {
    const input = returningDraft();
    if (!adapters.analysis.available) throw Error('Local analysis required');
    const analyze = vi.spyOn(adapters.analysis,'analyzeRequest');
    fireEvent.change(input, {target:{value:'x'.repeat(MAX_REQUEST_LENGTH+1)}});
    fireEvent.submit(input.form!);
    expect(document.getElementById('client-request-error')).toBeVisible();
    expect(analyze.mock.calls.length).toBe(0);
    fireEvent.click(screen.getByText('Restore previous request'));
    fireEvent.submit(input.form!);
    expect(document.querySelector('.stepper [aria-current="step"]')).toHaveTextContent('Review');
    expect(analyze.mock.calls.length).toBe(0);
  });

  it('requires confirmation before replacing a review even with no accepted items', () => {
    const input = returningDraft();
    const confirm = vi.spyOn(window,'confirm').mockReturnValue(false);
    fireEvent.change(input, {target:{value:'Edit a live concert recording.'}});
    fireEvent.submit(input.form!);
    expect(confirm).toHaveBeenCalledOnce();
    expect(input).toHaveValue('Edit a live concert recording.');
    fireEvent.click(screen.getByText('Restore previous request'));
    expect(input).toHaveValue('Build a five-page website with a contact form.');
  });

  it('ignores a clipboard read that completes after the user starts typing', async () => {
    const input = editor();
    const original = Object.getOwnPropertyDescriptor(navigator,'clipboard');
    let finish!: (text:string)=>void;
    const pending = new Promise<string>(resolve=>{finish=resolve;});
    Object.defineProperty(navigator,'clipboard',{configurable:true,value:{readText:()=>pending}});
    try {
      fireEvent.click(screen.getByRole('button',{name:'Paste'}));
      fireEvent.change(input,{target:{value:'Keep my new wording'}});
      await act(async()=>{finish('Old clipboard content');await pending;});
      expect(input).toHaveValue('Keep my new wording');
    } finally {
      if (original) Object.defineProperty(navigator,'clipboard',original);
      else Reflect.deleteProperty(navigator,'clipboard');
    }
  });

  it('retains unprocessed reply text on undo while restoring compared evidence', () => {
    const {accepted,compared} = tourStates(examples.en[0],adapters.analysis);
    const current = appReducer(compared,{type:'SET_REPLY_TEXT',text:'A later reply in progress'});
    const {project,replyChanges,questionState,questionDecisions} = accepted;
    const entry = {project,replyChanges,questionState,questionDecisions};
    const result = withHistory({current,past:[entry]},{type:'RESTORE_REVISION',entry});
    expect(result.current.project.reply).toBeNull();
    expect(result.current.replyText).toBe('A later reply in progress');
    expect(result.current.replyChanges).toHaveLength(0);
    const clean = withHistory({current:compared,past:[entry]},{type:'RESTORE_REVISION',entry});
    expect(clean.current.replyText).toBe('');
  });

  it('keeps recovery tied to the reviewed source across request counters, never to a second project', () => {
    const {review} = tourStates(examples.en[0],adapters.analysis);
    const {result,rerender} = renderHook(state=>useTabBackup(state,adapters.recovery,vi.fn()),{initialProps:review});
    act(()=>result.current!.enable());
    expect(result.current!.saved).toBe(true);
    const allowed = appReducer(review,{type:'SET_API_CONSENT',granted:true});
    const pending = appReducer(allowed,{type:'START_API_REQUEST',permittedClauseIds:[]});
    expect(pending.nextRequestCounter).toBeGreaterThan(review.nextRequestCounter);
    rerender(pending);
    expect(result.current!.active).toBe(true);
    const old = sessionStorage.getItem('briefready:tab-backup:v1');
    rerender({...review,project:{...review.project,activeRequest:{...review.project.activeRequest!,originalText:'A different project'}}});
    expect(result.current!.active).toBe(false);
    expect(sessionStorage.getItem('briefready:tab-backup:v1')).toBe(old);
    act(()=>result.current!.remove());
    expect(sessionStorage.getItem('briefready:tab-backup:v1')).toBeNull();
  });

  it('keeps the previous tab backup when switching to an unreviewed example but clears it on reset',()=>{
    const {review}=tourStates(examples.en[0],adapters.analysis);
    const {result,rerender}=renderHook(s=>useTabBackup(s,adapters.recovery,vi.fn()),{initialProps:review});
    act(()=>result.current!.enable());
    const previous=sessionStorage.getItem('briefready:tab-backup:v1');
    expect(previous).toBeTruthy();
    const prompt=appReducer(review,{type:'REQUEST_LOAD_TEMPLATE',text:'Create three menu illustrations.'});
    rerender(appReducer(prompt,{type:'CONFIRM_PENDING_ACTION'}));
    expect(result.current!.active).toBe(false);
    expect(sessionStorage.getItem('briefready:tab-backup:v1')).toBe(previous);
    act(()=>result.current!.remove());
    rerender(review);
    act(()=>result.current!.enable());
    const reset=appReducer(appReducer(review,{type:'REQUEST_RESET'}),{type:'CONFIRM_PENDING_ACTION'});
    rerender(reset);
    expect(reset.initialAnalysis).toBeUndefined();
    expect(sessionStorage.getItem('briefready:tab-backup:v1')).toBeNull();
  });

  it('clears stale selection, input validation and prior analysis on a valid import',()=>{
    const {review}=tourStates(examples.en[0],adapters.analysis);
    const invalid=appReducer(appReducer(review,{type:'SET_DRAFT_TEXT',text:''}),{type:'REVIEW_INPUT'});
    expect(invalid.validationError).toBeTruthy();
    const imported=appReducer(invalid,{type:'APPLY_VALIDATED_IMPORT',project:review.project});
    expect(imported.validationError).toBeNull();
    expect(imported.initialAnalysis).toBeUndefined();
    expect(imported.selectedFindingId).toBeNull();
  });
});
