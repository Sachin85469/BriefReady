import {verifyEvidenceOnSource} from '../../analysis/sourceIndex';
import {compareReply} from '../../analysis/replyCompare';
import type {Evidence, Finding, Project} from '../../contracts';
import {getQuestionChoices, type QuestionOption} from '../../questions/questionSelection';
import {rankQuestions} from '../../questions/rankQuestions';
import type {AppState} from './reducer';
import {getAcceptedDeliverables, getDisputedIds, isEvidenceSupportingValue} from './selectors';

export type EvidenceCheck = 'matching'|'partial'|'invalid'|'unverified';
export type Group = 'included'|'excluded'|'hold'|'context';
type EvidenceLink = {e: Evidence; label: string; passage: string; reply: boolean};

function evidenceIndex(p:Project) {
  const key=(e:Pick<Evidence,'sourceId'|'sourceRevision'|'clauseId'>)=>
    JSON.stringify([e.sourceId,e.sourceRevision,e.clauseId]);
  const clauses=new Map(p.clauses.map(c=>[key(c),c]));
  return (e:Evidence): EvidenceLink[] => {
    const c=clauses.get(key(e));
    const s=[p.activeRequest,p.reply].find(source=>source?.sourceId===e.sourceId);
    if (!c || !s || c.start>e.start || c.end<e.end ||
        s.originalText.slice(c.start,c.end)!==c.text || !verifyEvidenceOnSource(e,s).valid) return [];
    return [{e,label:c.displayLabel,passage:c.text,reply:s===p.reply}];
  };
}

function support(f: Finding, links: EvidenceLink[], disputed:boolean):EvidenceCheck {
  if (!f.evidence.length || f.evidenceStatus==='Missing') return 'unverified';
  if (links.length!==f.evidence.length) return 'invalid';
  if (disputed || f.condition || f.evidenceStatus==='Unclear' || f.priorSupportedValue!==null) return 'partial';
  const exact=links.some(({e})=>e.quote.trim()===f.value.trim());
  // A wording check only, never a judgement of semantic truth or approval.
  if (f.kind==='exclusion') return exact ? 'matching' : 'partial';
  return isEvidenceSupportingValue(f.value,f.evidence) ? 'matching' : 'partial';
}

// Reconstruct question membership from the live decision snapshot. Do not
// associate a typed answer by row position, label, field or keyword alone.
export function linkedQuestions(state:AppState) {
  const q=state.questionState, p=state.project;
  if (!q || q.draftRevision!==p.draftRevision) return [];
  const findings=new Map(p.findings.map(f=>[f.findingId,f]));
  const decisions=new Map(p.openDecisions.map(d=>[d.decisionId,d]));
  const current=new Map(rankQuestions(state.questionDecisions).map(q=>[q.questionId,q]));
  const {selected,remaining}=getQuestionChoices(q);
  return [...selected,...remaining].map(option=>{
    const canonical=current.get(option.questionId);
    const members=new Set<Finding>();
    const valid=!!canonical && option.field===canonical.field && option.subject===canonical.subject &&
      JSON.stringify(option.affectedDecisions)===JSON.stringify(canonical.affectedDecisions) &&
      option.affectedDecisions.length>0 && option.affectedDecisions.every(ref=>{
        const decision=decisions.get(ref.decisionId);
        if(!decision || decision.affectedFindingIds.length!==ref.affectedFindings.length) return false;
        return ref.affectedFindings.every(({findingId,findingRevision})=>{
          const f=findings.get(findingId);
          if (!f || !decision.affectedFindingIds.includes(findingId) ||
              decision.affectedFindingRevisions[findingId]!==findingRevision ||
              f.findingRevision!==findingRevision) return false;
          members.add(f);
          return true;
        });
      });
    return {option,valid,members:valid?[...members]:[]};
  });
}

// Dry run the actual comparison. An answer can be pasted into Reply for
// inspection even if no trustworthy association exists. Nothing is applied.
export function previewAnswer(state:AppState, questionId:string, answer:string) {
  const selected=linkedQuestions(state).find(({option})=>option.questionId===questionId);
  if(!selected?.valid || !answer.trim() || selected.option.needsReview) return;
  const p=state.project;
  const reply={sourceId:p.projectId+'-reply',sourceRevision:(p.reply?.sourceRevision??0)+1,
    originalText:answer,kind:'reply' as const};
  const result=compareReply({sentSnapshot:p.sentCopy,currentProject:p,reply});
  const matched=result.changes.some(change=>{
    if(!change.linkedFindingId || !change.evidence || !verifyEvidenceOnSource(change.evidence,reply).valid) return false;
    if(selected.members.some(m=>m.findingId===change.linkedFindingId)) return true;
    // A previously missing date or budget generates a new finding, not a
    // revision. Require a unique matching gap plus a verified replacement.
    const fresh=result.findings.find(f=>f.findingId===change.linkedFindingId);
    const old=selected.members[0];
    if (!old || !fresh || selected.members.length!==1 || old.evidenceStatus!=='Missing' ||
        change.kind!=='added' || change.currentDraftValue!==old.value ||
        fresh.field!==old.field || fresh.subject!==old.subject || fresh.release!==old.release ||
        fresh.evidenceStatus!=='Confirmed' || fresh.condition ||
        !fresh.evidence.some(e=>verifyEvidenceOnSource(e,reply).valid)) return false;
    return p.findings.filter(f=>f.field===old.field && f.release===old.release).length===1;
  });
  return {
    matched, topics:[...new Set(result.changes.map(c=>c.subject))],
    reopened:p.findings.filter(f=>result.invalidatedFindingIds.includes(f.findingId) &&
      p.decisions[f.findingId]?.acceptState==='Accepted').map(f=>f.subject),
  };
}

export function decisionView(state:AppState) {
  const p=state.project;
  const verify=evidenceIndex(p);
  const accepted=new Set(getAcceptedDeliverables(state));
  const disputed=getDisputedIds(p);
  const questions=linkedQuestions(state);
  const questionsByItem=new Map<Finding,QuestionOption[]>();
  for(const {option,members} of questions) for(const item of members){
    const all=questionsByItem.get(item)??[];
    all.push(option);
    questionsByItem.set(item,all);
  }
  const unresolved=state.replyChanges.filter(c=>c.resolution!=='resolved');
  const affected=new Set(unresolved.map(c=>c.linkedFindingId));
  const blocked=new Set(p.openDecisions.flatMap(d=>d.affectedFindingIds));
  const rows=p.findings.map(item=>{
    const id=item.findingId;
    const reviewed=p.decisions[id];
    const links=item.evidence.flatMap(verify);
    const conflict=disputed.has(id);
    const audit=support(item,links,conflict);
    const targets=questionsByItem.get(item)??[];
    const hold=conflict || affected.has(id) || blocked.has(id) || item.condition ||
      item.evidenceStatus!=='Confirmed' || item.priorSupportedValue!==null ||
      audit==='invalid' || audit==='unverified' || (item.kind==='deliverable' && audit==='partial');
    const group:Group = hold ? 'hold' : item.kind==='exclusion' ? 'excluded'
      : accepted.has(item) ? 'included' : item.kind==='deliverable' && item.owner==='freelancer'
          ? reviewed?.acceptState==='Declined' ? 'excluded' : 'hold' : 'context';
    return {item,group,audit,links,conflict,reviewed,targets,accepted:accepted.has(item)};
  });
  const byId=new Map(rows.map(row=>[row.item.findingId,row]));
  const pairs=p.openDecisions.filter(d=>d.hasConflict).map(d=>{
    const linked=d.affectedFindingIds.flatMap(id=>{
      const r=byId.get(id);
      return r && d.affectedFindingRevisions[id]===r.item.findingRevision?[r]:[];
    });
    return {key:d.decisionId,subject:d.subject,linked,
      quotes:linked.flatMap(r=>[...r.links,...(r.reviewed?.conflictEvidence??[]).flatMap(verify),
        ...unresolved.filter(c=>c.linkedFindingId===r.item.findingId && c.evidence).flatMap(c=>verify(c.evidence!))]),
      valid:linked.length>0 && linked.length===d.affectedFindingIds.length};
  });
  const covered=new Set(pairs.flatMap(pair=>pair.linked.map(row=>row.item.findingId)));
  for(const r of rows){
    const id=r.item.findingId;
    if(covered.has(id) || !r.conflict && !affected.has(id)) continue;
    const extra=unresolved.filter(c=>c.linkedFindingId===id && c.evidence).flatMap(c=>verify(c.evidence!));
    pairs.push({key:'f-'+id,subject:r.item.subject,linked:[r],valid:true,
      quotes:[...r.links,...extra,...(r.reviewed?.conflictEvidence??[]).flatMap(verify)]});
  }
  const conflicts=pairs.map(pair=>({...pair,quotes:[...new Map(pair.quotes.map(q=>[
    JSON.stringify([q.e.sourceId,q.e.sourceRevision,q.e.clauseId,q.e.start,q.e.end]),q
  ])).values()]}));
  return {rows,byId,conflicts,questions};
}
export type AuditRow=ReturnType<typeof decisionView>['rows'][number];
