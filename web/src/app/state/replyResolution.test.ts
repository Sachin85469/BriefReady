import { describe, expect, it } from 'vitest';
import { analyzeRequest } from '../../analysis/extractors';
import { compareReply } from '../../analysis/replyCompare';
import { serializePublicProject, validateAndParseImport } from '../../recovery/validator';
import { appReducer, createInitialState, type AppState } from './reducer';
import { getAcceptedDeliverables } from './selectors';
import { replyOptions } from './replyResolution';

function compare(message:string, answer:string) {
  let state = appReducer(createInitialState(),{type:'SET_DRAFT_TEXT',text:message});
  state = appReducer(state,{type:'REVIEW_INPUT'});
  const result = analyzeRequest(state.project.activeRequest!);
  state = appReducer(state,{type:'APPLY_ANALYSIS_RESULT', ...result});
  for (const f of result.findings.filter(f=>f.kind==='deliverable')) {
    state = appReducer(state,{type:'SET_FINDING_ACCEPTANCE',findingId:f.findingId,acceptState:'Accepted'});
  }
  state = appReducer(state,{type:'SET_REPLY_TEXT',text:answer});
  const diff = compareReply({sentSnapshot:null,currentProject:state.project,
    reply:{kind:'reply',sourceId:state.project.projectId+'-reply',sourceRevision:1,originalText:answer}});
  return appReducer(state,{type:'SUBMIT_REPLY',clauses:diff.clauses,newFindings:diff.findings,
    changes:diff.changes,openDecisions:diff.openDecisions,updatedFindings:diff.updatedFindings,
    invalidatedFindingIds:diff.invalidatedFindingIds});
}

function save(state:AppState) {
  const data = serializePublicProject({...state.project,replyChanges:state.replyChanges});
  const result = validateAndParseImport(data);
  expect(result.ok, result.error).toBe(true);
  expect(result.project?.replyChanges).toEqual(state.replyChanges);
  return data;
}

describe('Explicit human choices, no automatic acceptance',()=>{
  it.each([
    ['Include login at launch.', 'Remove login at launch.'],
    ['Include online payments.', 'No payments.'],
    ['Add a donation wall.', 'Please remove the donation wall.'],
    ['No volunteer directory.', 'Please include a volunteer directory.'],
    ['No checkout.', 'Enable checkout at launch.'],
    ['Please find two banners.', 'Please find ten banners.'],
  ])('reopens the affected work and preserves unrelated acceptance for %s', (message,answer)=>{
    const state = compare('Build a website. '+message,answer);
    const row = state.replyChanges[0]!;
    expect(row).toBeDefined();
    expect(replyOptions(state.project,row)?.canUse).toBe(true);
    expect(getAcceptedDeliverables(state).map(f=>f.subject)).toEqual(['Website build']);
    save(state);
    for (const choice of ['original','reply'] as const) {
      const resolved = appReducer(state,{type:'SET_REPLY_CHANGE_RESOLUTION',resolution:'resolved',
        changeId:row.changeId,choice});
      expect(resolved.project.openDecisions.some(d=>d.hasConflict)).toBe(false);
      expect(getAcceptedDeliverables(resolved).map(f=>f.subject)).toEqual(['Website build']);
      const selected = resolved.project.findings.find(f=>f.findingId===resolved.replyChanges[0]?.linkedFindingId)!;
      expect(selected.evidence[0]?.sourceId).toBe(choice==='reply' ? resolved.project.reply!.sourceId :
        resolved.project.activeRequest!.sourceId);
      expect(resolved.project.decisions[selected.findingId]?.agreementState).toBe('Unverified');
      save(resolved);
    }
  });
  it('defers without resolving and rejects a forged quote or duplicate change ID',()=>{
    const state = compare('Build a website. No login.', 'Add login at launch.');
    const deferred = appReducer(state,{type:'SET_REPLY_CHANGE_RESOLUTION',resolution:'deferred',
      changeId:state.replyChanges[0]!.changeId});
    expect(deferred.project.openDecisions.some(d=>d.hasConflict)).toBe(true);
    const json = save(deferred);
    for (const attack of ['overwrite','duplicate','private']) {
      const raw = JSON.parse(json);
      const rows = raw.project.replyChanges;
      if (attack==='overwrite') rows[0].replyQuote='Invented phrase';
      if (attack==='duplicate') rows.push(rows[0]);
      if (attack==='private') rows[0].privateNotes='Secret';
      expect(validateAndParseImport(JSON.stringify(raw)).ok).toBe(false);
    }
  });
  it('ignores a decision if the editor contains a new reply',()=>{
    const state = compare('We need an online shop. No login.', 'Add login at launch.');
    const edited = appReducer(state,{type:'SET_REPLY_TEXT',text:'Do not add login.'});
    const resolved = appReducer(edited,{type:'SET_REPLY_CHANGE_RESOLUTION',resolution:'resolved',
      changeId:state.replyChanges[0]!.changeId,choice:'reply'});
    expect(resolved.project).toBe(edited.project);
  });
});
