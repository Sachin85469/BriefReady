import { verifyEvidenceOnSource } from '../../analysis/sourceIndex';
import type { Clause, Finding } from '../../contracts';
import type { AppState } from './reducer';
import {canAcceptDeliverableInUi, getDisputedIds, hasUnreviewedTextEdits} from './selectors';

// A private review aid. These are routes back to the underlying evidence,
// never new requirements, revised client language, or a readiness score.
export function quoteReview(state:AppState) {
  const p=state.project;
  const request=p.activeRequest;
  const pending:Finding[]=[], client:Finding[]=[], uncertain:Finding[]=[], gaps:Clause[]=[];
  const openChanges=state.replyChanges.filter(c=>c.resolution!=='resolved');
  const fee=new Set(p.openDecisions.filter(d=>d.possibleFeeChange).flatMap(d=>d.affectedFindingIds));
  if (!request || hasUnreviewedTextEdits(state)) return null;
  const disputed=getDisputedIds(p);
  const originals=p.clauses.filter(c=>c.sourceId===request.sourceId && c.sourceRevision===request.sourceRevision);
  const clauses=new Map(p.clauses.map(c=>[JSON.stringify([c.sourceId,c.sourceRevision,c.clauseId]),c]));
  const linked=new Set<string>();
  for (const f of p.findings) {
    const verified=f.evidence.filter(e=>{
      const source=e.sourceId===request.sourceId ? request : p.reply;
      const clause=clauses.get(JSON.stringify([e.sourceId,e.sourceRevision,e.clauseId]));
      if(!source || !clause || e.start<clause.start || e.end>clause.end ||
        !verifyEvidenceOnSource(e,source).valid) return false;
      if(source===request) linked.add(clause.clauseId);
      return true;
    });
    if(disputed.has(f.findingId) || f.evidenceStatus==='Missing') continue;
    const decision=p.decisions[f.findingId];
    if(f.evidenceStatus==='Unclear' || f.condition || !verified.length || f.priorSupportedValue!==null ||
       f.evidence.length!==verified.length) {
      uncertain.push(f);
    } else if(f.owner==='client' && f.kind!=='exclusion') {
      client.push(f);
    } else if(canAcceptDeliverableInUi(f,decision) &&
        (!decision || decision.reviewedRevision!==f.findingRevision ||
         decision.acceptState==='Pending' || decision.acceptState==='Deferred')) {
      pending.push(f);
    }
  }
  // A link for one phrase does not mean a whole sentence is understood.
  // Only label whole passages with no current evidence as unlinked.
  for(const c of originals) if(!linked.has(c.clauseId) && /[\p{L}\p{N}]/u.test(c.text)) gaps.push(c);
  uncertain.sort((a,b)=>Number(fee.has(b.findingId))-Number(fee.has(a.findingId)));
  return {pending,client,uncertain,gaps,fee,openChanges,
    changedReply:state.replyText!==(p.reply?.originalText??'')};
}
