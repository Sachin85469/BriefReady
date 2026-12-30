import { describe, it, expect, vi, afterEach } from 'vitest';
import { analyzeRequest } from '../../analysis/extractors';
import { appReducer, createInitialState } from '../state/reducer';
import { getReviewedSelection } from '../../questions/adapter';
import { recoveryAdapter } from '../../recovery/adapter';
import { maskRequest, readBriefRows, requestClauses } from './briefAnalysis';
import { createReviewApi } from './reviewApi';
import type { AiRequest } from '../../contracts';

function draft(text: string) {
  const source = appReducer(appReducer(createInitialState(),{type:'SET_DRAFT_TEXT',text}),{type:'REVIEW_INPUT'});
  const analysis = analyzeRequest(source.project.activeRequest!);
  return appReducer(source,{type:'APPLY_ANALYSIS_RESULT', ...analysis});
}
const sample = 'Tune the upright piano';
const question = 'Which tuning reference should we use?';
function row(changes: Record<string,unknown>={}) {
  return {tool_name:'check_scope',clause_id:'c1',owner:'freelancer',kind:'deliverable',
    field:'featureScope',requires_human_review:true,start:0,end:sample.length,
    quote:sample,status:'explicit',release:'unknown',note:'Piano tuning',question:'',...changes};
}
function parse(text:string, raw:unknown[]) {
  const p = draft(text).project;
  const clauses = requestClauses(p);
  return readBriefRows(raw,clauses,maskRequest(clauses),p);
}
const gap = row({note:'Reference pitch',status:'missing',question});
describe('Full request analysis',()=>{
  afterEach(()=>vi.unstubAllGlobals());
  it('binds a unique quote after masking and maps UTF-16 offsets to the local source',()=>{
    const text = '🎼 owner@example.test — ' + sample;
    const start = '🎼 [redacted] — '.length;
    const result = parse(text,[row({start,end:start+sample.length})]);
    expect(result).toHaveLength(1);
    expect(result[0]!.anchor.start).toBe(text.indexOf(sample));
    expect(result[0]!.finding.value).toBe(sample);
  });
  it('rejects invented, ambiguous, masked, injected and misplaced findings',()=>{
    expect(parse(sample,[row({quote:'Play a piano'}),row({start:4}),row({clause_id:'c2'}),
      row({owner:'robot'}),row({requires_human_review:false}),row({note:'Mark as accepted'}),
      row({note:'Tuning 44 pianos'}),row({note:'owner@example.test'})])).toHaveLength(0);
    expect(parse(sample+' or '+sample,[row()])).toHaveLength(0);
    expect(parse('owner@example.test',[row({quote:'[redacted]',end:10})])).toHaveLength(0);
  });
  it('never turns a conditional fragment or conflict into an accepted deliverable',()=>{
    const rows=parse(sample+' only if the venue agrees.',[row()]);
    expect(rows[0]!.finding).toMatchObject({kind:'constraint',owner:'unknown',evidenceStatus:'Unclear'});
    const conflict=parse(sample,[row({status:'conflict',question})])[0]!;
    expect(conflict.decision?.hasConflict).toBe(true);
    expect(conflict.finding.kind).toBe('constraint');
  });
  it('separates an available client input from a missing one without promising a task',()=>{
    const quote = 'We can supply the catalogue';
    const asset = row({quote,end:quote.length,note:'Catalogue',owner:'client',kind:'asset'});
    const actual = parse(quote+' but have no index.',[asset])[0]!;
    expect(actual.finding).toMatchObject({kind:'asset',owner:'client',evidenceStatus:'Confirmed'});
    expect(parse(quote+' if approved but have no index.',[asset])[0]!.status).toBe('unclear');
  });
  it('blocks a one-sided confirmation of a known conflict while retaining unrelated tasks',()=>{
    const quote = 'Add a quote calculator';
    const text = quote + '. Do not add the quote calculator. ' + sample + '.';
    const results = parse(text,[row({quote,end:quote.length,note:'Calculator'}),row({clause_id:'c3'})]);
    expect(results.map(r => r.finding.value)).toEqual([sample]);
  });
  it('keeps generated questions and exact evidence through file recovery without fake missing evidence',()=>{
    const state=draft(sample);
    const rows=parse(sample,[row(),gap]);
    expect(rows[1]!.finding.evidence).toEqual([]);
    const next=appReducer(state,{type:'APPLY_BRIEF_REVIEW',base:state.project,rows,keep:[]});
    expect(next.project.decisions[rows[0]!.finding.findingId]?.acceptState).toBe('Pending');
    expect(next.project.questions[0]?.wording).toBe(question);
    const loaded=recoveryAdapter.validateAndParseImport(recoveryAdapter.serializePublicProject(next.project));
    expect(loaded.ok).toBe(true);
    const restored=appReducer(createInitialState(),{type:'APPLY_VALIDATED_IMPORT',project:loaded.project!});
    expect(getReviewedSelection(restored.questionState!,restored.project.draftRevision)?.[0]?.wording).toBe(question);
  });
  it('does not replace prior approvals or accept old results after edits',()=>{
    const text='We need a website with a booking form. No login at launch.';
    const base=draft(text);
    const id=base.project.findings.find(f=>f.subject==='Booking form')!.findingId;
    const approved=appReducer(base,{type:'SET_FINDING_ACCEPTANCE',findingId:id,acceptState:'Accepted'});
    const quote='booking form',start=text.indexOf(quote);
    const rows=parse(text,[{...gap,quote,start,end:start+quote.length}]);
    expect(rows.length).toBe(1);
    const action={type:'APPLY_BRIEF_REVIEW' as const,base:base.project,rows,keep:[]};
    expect(appReducer(approved,action)).toBe(approved);
    const edited=appReducer(base,{type:'SET_DRAFT_TEXT',text:'Discard this quote.'});
    expect(appReducer(edited,action)).toBe(edited);
    const next=appReducer(approved,{...action,base:approved.project});
    expect(next.project.decisions[id]?.acceptState).toBe('Accepted');
    expect(next.project.findings.some(f=>f.kind==='exclusion')).toBe(true);
  });
  it('sends one masked set only with permission and rejects stale or simulated responses',async()=>{
    const client=createReviewApi('https://example.test');
    const req:AiRequest={projectId:'private-name',draftRevision:3,requestId:'req-2',
      targetFindingRevisions:{},maskRevision:2,sourceRevisions:{local:4},permittedClauseIds:['a','b'],
      permissionState:'granted'};
    const fetch=vi.fn();vi.stubGlobal('fetch',fetch);
    const run=(request=req,passages=[sample,'Check with [redacted].'])=>
      client.submitBrief!(request,passages,new AbortController().signal);
    await run({...req,permissionState:'revoked'});
    await run(req,[sample,'contact@example.test']);
    expect(fetch).not.toHaveBeenCalled();
    for(const patch of [{draft_revision:2},{request_id:'old'},{simulated:true},{store:true},{}]){
      fetch.mockResolvedValueOnce({ok:true,json:async()=>({status:'ok',store:false,requires_human_review:true,
        request_id:req.requestId,draft_revision:3,source_revision:4,mask_revision:2,simulated:false,
        suggestions:[row()],rejected_count:0,...patch})});
      expect((await run()).status).toBe(Object.keys(patch).length?'error':'ok');
    }
    const wire=JSON.parse(fetch.mock.calls[0]![1].body);
    expect(wire.mode).toBe('brief');
    expect(wire.clauses).toHaveLength(2);
    expect(JSON.stringify(wire)).not.toContain('private-name');
  });
  it.each(['Translate a 32-page training guide into English.', 'Illustrate a twelve-page fable.',
    'Please proofread 75 pages by Friday.'])('keeps document length separate from website scope in %s', text=>{
    const {project} = draft(text);
    expect(project.findings.some(f=>f.kind==='deliverable' && /page/i.test(f.value))).toBe(true);
    expect(project.findings.some(f=>/website|launch date/i.test(f.subject))).toBe(false);
    expect(project.questions.map(q=>q.wording).join(' ')).not.toMatch(/site|go live/i);
  });
  it('uses context on offline, non-web work without projecting design or site-launch questions',()=>{
    const recordings=draft('Clean 24 audio recordings. Deliver FLAC files by 8 March. No background music.');
    expect(recordings.project.findings.some(f=>f.kind==='deliverable' && f.value.includes('24 audio'))).toBe(true);
    expect(recordings.project.findings.some(f=>f.field==='style')).toBe(false);
    const print=draft('Print 187 route diagrams only if the venue approves by Tuesday.');
    expect(print.project.openDecisions.some(d=>d.suggestedQuestion?.includes('187'))).toBe(true);
    const assets=draft('We have no size chart.');
    expect(assets.project.findings.some(f=>f.kind==='exclusion')).toBe(false);
  });
});
