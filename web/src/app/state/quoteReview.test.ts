import {it,expect} from 'vitest';
import {examples,tourStates} from '../tour/scenarios';
import {DEFAULT_TEAM_ADAPTERS} from '../integration/liveAdapters';
import {appReducer} from './reducer';
import {quoteReview} from './quoteReview';

function scene(){
  return tourStates({...examples.en[0], request:examples.en[0].request+' Bind the catalogues with linen thread.'},
    DEFAULT_TEAM_ADAPTERS.analysis);
}
it('separates client supplies, excluded work, undecided tasks and unlinked passages',()=>{
  const {review,accepted}=scene();
  const check=quoteReview(review)!;
  expect(check.gaps.map(c=>c.text)).toEqual(['Bind the catalogues with linen thread.']);
  expect(check.client.some(f=>f.evidence.some(e=>e.quote.includes('photos')))).toBe(true);
  expect(check.pending.some(f=>f.subject==='Contact form')).toBe(true);
  expect(check.pending.every(f=>f.kind==='deliverable'&&f.owner==='freelancer')).toBe(true);
  expect(quoteReview(accepted)!.pending.some(f=>f.subject==='Contact form')).toBe(false);
});
it('never carries evidence or private notes into the risk summary for another request',()=>{
  const {review}=scene();
  const annotated=appReducer(review,{type:'SET_PRIVATE_NOTE',text:'NOT_FOR_DISPLAY'});
  expect(JSON.stringify(quoteReview(annotated))).not.toContain('NOT_FOR_DISPLAY');
  expect(quoteReview(appReducer(annotated,{type:'SET_DRAFT_TEXT',text:'Another job.'}))).toBeNull();
  const stale={...review,project:{...review.project,findings:review.project.findings.map(f=>({
    ...f,evidence:f.evidence.map(e=>({...e,sourceRevision:e.sourceRevision+100}))
  }))}};
  expect(quoteReview(stale)!.client).toEqual([]);
  expect(quoteReview(stale)!.pending).toEqual([]);
  expect(quoteReview(stale)!.gaps.length).toBeGreaterThan(1);
});
it('identifies unreviewed replies and distinguishes unresolved changes from resolved ones',()=>{
  const {accepted,reply,compared}=scene();
  expect(quoteReview(accepted)!.changedReply).toBe(false);
  expect(quoteReview(reply)!.changedReply).toBe(true);
  expect(quoteReview(compared)!.changedReply).toBe(false);
  expect(quoteReview(compared)!.openChanges.map(c=>c.field)).toEqual(expect.arrayContaining(['launchScope','accessTiming']));
  const updated=appReducer(compared,{type:'SET_REPLY_CHANGE_RESOLUTION',changeId:compared.replyChanges[0]!.changeId,resolution:'resolved',choice:'original'});
  expect(quoteReview(updated)!.openChanges.length).toBe(compared.replyChanges.length-1);
});
