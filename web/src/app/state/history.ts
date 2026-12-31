import {appReducer,createInitialState,type AppAction,type AppState} from './reducer';
import type {Project} from '../../contracts';

export type RecordState={current: AppState; past: readonly Revision[]};
type Revision=Pick<AppState,'project'|'replyChanges'|'questionState'|'questionDecisions'>;
export type Change=AppAction | {type:'DELETE_ITEM';id:string} | {type:'RESTORE_REVISION';entry:Revision};
export function initHistory():RecordState{return {current:createInitialState(),past:[]}}

export function canRemove(state:AppState,id:string){
  const p=state.project;
  return !!p.activeRequest && state.draftText===p.activeRequest.originalText &&
    p.findings.some(f=>f.findingId===id) &&
    !state.replyChanges.some(c=>c.linkedFindingId===id) &&
    !Object.values(p.decisions).some(d=>d.dependencyIds.includes(id)) &&
    !p.openDecisions.some(d=>d.affectedFindingIds.includes(id) && (d.hasConflict || d.affectedFindingIds.length>1));
}

function remove(s:AppState,id:string):AppState{
  if(!canRemove(s,id))return s;
  const p=s.project,decisions={...p.decisions};
  delete decisions[id];
  const openDecisions=p.openDecisions.filter(d=>!d.affectedFindingIds.includes(id));
  const questions=p.questions.filter(q=>q.affectedDecisionIds.every(i=>openDecisions.some(d=>d.decisionId===i)));
  return {...s,project:{...p,findings:p.findings.filter(f=>f.findingId!==id),decisions,openDecisions,questions,
      draftRevision:p.draftRevision+1},selectedFindingId:null,questionState:null,questionDecisions:[],
      initialAnalysis:undefined,activeAiRequest:null,apiConsentGranted:false,pendingSuggestions:[],maskedPreviewText:'',
      lastCopyStatus:'idle',lastCopyToken:null};
}
const tracked=new Set(['ADD_FINDING','DELETE_ITEM','EDIT_FINDING','RELINK_EVIDENCE','SET_FINDING_ACCEPTANCE',
  'APPLY_BRIEF_REVIEW','SUBMIT_REPLY','ADD_MANUAL_REPLY_CHANGE','SET_REPLY_CHANGE_RESOLUTION',
  'QUESTION_PANEL_EVENT','EDIT_QUESTION_WORDING','TOGGLE_QUESTION_SELECTED','SWAP_QUESTIONS']);
export function withHistory(h:RecordState, a:Change):RecordState{
  const s=h.current;
  if(a.type==='RESTORE_REVISION'){
    const v=a.entry;
    if(!h.past.includes(v) || s.project.activeRequest!==v.project.activeRequest ||
       s.draftText!==s.project.activeRequest?.originalText || s.pendingConfirm)return h;
    // Restoring a decision cannot undo a real-world share or restore AI permission.
    const project:Project={...v.project,draftRevision:s.project.draftRevision+1,lastCopy:s.project.lastCopy,sentCopy:s.project.sentCopy};
    // Keep unsaved typing separate from the evidence in the restored comparison.
    const replyText = s.replyText !== (s.project.reply?.originalText ?? '')
      ? s.replyText : project.reply?.originalText ?? '';
    return {current:{...s,...v,project,replyText,selectedFindingId:null,
      apiConsentGranted:false,activeAiRequest:null,pendingSuggestions:[],maskedPreviewText:'',apiStatus:'idle',
      initialAnalysis:undefined,maskRevision:s.maskRevision+1,lastCopyStatus:'idle',lastCopyToken:null,announcement:''},
      past:h.past.slice(0,h.past.indexOf(v))};
  }
  const x=a.type==='DELETE_ITEM'?remove(s,a.id):appReducer(s,a);
  if(x===s)return h;
  if(!x.project.activeRequest || x.project.activeRequest!==s.project.activeRequest || a.type==='APPLY_VALIDATED_IMPORT')
    return {current:x,past:[]};
  if(!tracked.has(a.type) || (x.project===s.project && x.replyChanges===s.replyChanges))return {...h,current:x};
  const {project,replyChanges,questionState,questionDecisions}=s;
  return {current:x,past:[...h.past.slice(-19),{project,replyChanges,questionState,questionDecisions}]};
}
