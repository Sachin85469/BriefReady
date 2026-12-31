import { useMemo, useState } from 'react';
import { ArrowRight, ChevronDown, ListChecks } from 'lucide-react';
import { useLanguage } from '../i18n';
import { deskCopy } from '../i18n/decisionDesk';
import { focusAndReveal } from '../hooks/useMotion';
import { WORKSPACE_EXTRA } from '../i18n/workspaceExtra';
import { decisionView, previewAnswer, type AuditRow } from '../state/decisionDesk';
import { hasUnreviewedTextEdits } from '../state/selectors';
import type { AppState } from '../state/reducer';
import { translator, type QuestionPanelEvent } from '../../questions/QuestionPanel';
import '../../styles/decisionDesk.css';

const views = ['audit','boundaries','dependencies','conflicts','coach'] as const;
type View = typeof views[number];
type Props = {
  state: AppState;
  jump: (findingId: string) => void;
  onQuestion: (event: QuestionPanelEvent) => void;
  onReply: (text:string) => void;
  openReply: () => void;
  demoView?: View;
};

type Approach = 'exact'|'flexible'|'now'|'later'|'source'|'supplied'|'firm'|'delay'|'clarify'|'defer';
function approaches(field:string):Approach[] {
  switch(field){
    case 'images': case 'licences': case 'copy': case 'imageSupply': return ['supplied','source'];
    case 'imageCount': case 'budget': case 'budgetAndRevisions': case 'revisions': return ['exact','flexible'];
    case 'featureScope': case 'launchScope': case 'accessTiming': case 'orderScope': return ['now','later'];
    case 'launchDate': case 'launch': return ['firm','delay'];
    default: return ['clarify','defer'];
  }
}

type Note = {text:string; choice?:Approach|'notSure'; version:string};
type Scratch = {note?:Note; previous?:Note; changed?:boolean};
type Effects = {version:string; answer:string; revision:number} & NonNullable<ReturnType<typeof previewAnswer>>;

export function DecisionDesk(props:Props) {
  const {state}=props;
  const request=state.project.activeRequest;
  if(!request) return null;
  return <Tools key={JSON.stringify([state.project.projectId,request.sourceId,request.sourceRevision])} {...props}/>;
}

function Tools({state,jump,openReply,onReply,onQuestion,demoView}:Props) {
  const {language,t}=useLanguage();
  const l=deskCopy(language), translate=translator(language), tx=WORKSPACE_EXTRA[language];
  const p=state.project;
  const [source,remember]=useState(p.activeRequest);
  const [expanded,expand]=useState(false);
  const [tab,setTab]=useState<View>('audit');
  const [mapView,showMap]=useState(true);
  const [query,search]=useState('');
  const [filter,pick]=useState('all');
  const [focused,focus]=useState('');
  const [scratch,store]=useState<Map<string,Scratch>>(()=>new Map());
  const [effects,preview]=useState<Effects>();
  // Importing even the same file must not attach private drafts to it.
  if(source!==p.activeRequest){
    remember(p.activeRequest);store(new Map());preview(undefined);focus('');
    search('');pick('all');expand(false);
  }
  const view=demoView??tab;
  const open=!!demoView||expanded;
  const {rows,byId,conflicts,questions}=useMemo(()=>decisionView(state),[state.project,state.replyChanges,state.questionState,state.questionDecisions]);
  if(hasUnreviewedTextEdits(state)) return null;
  const held=rows.filter(r=>r.group==='hold');
  const match=(row:AuditRow)=> [translate(row.item.subject),row.item.value,...row.links.map(link=>link.e.quote),
    ...row.targets.map(q=>q.wording)].some(s=>s.toLowerCase().includes(query.trim().toLowerCase()));
  const status=(r:AuditRow)=> r.conflict || r.audit==='invalid' ? 'blocked'
    : r.group==='hold' || r.audit==='partial' ? 'review' : 'ready';
  const facets= view==='boundaries' ? (['included','excluded','hold','context'] as const) :
    view==='dependencies' ? (['blocked','review','ready'] as const) :
    (['matching','partial','invalid','unverified'] as const);
  const facet=(r:AuditRow)=>view==='boundaries'?r.group:view==='dependencies'?status(r):r.audit;
  const list=rows.filter(r=>match(r) && (filter==='all'||filter===facet(r)));
  if(view==='dependencies'){
    // Direct attention to actual blockers and live links ahead of context.
    const rank=(row:AuditRow)=>row.conflict?0:row.targets.length?1:row.group==='hold'?2:3;
    list.sort((a,b)=>rank(a)-rank(b));
  }
  const link=(r:AuditRow)=><button type="button" className="dd-jump" key={r.item.findingId}
    onClick={()=>jump(r.item.findingId)}>{translate(r.item.subject)} <ArrowRight size={14} aria-hidden/></button>;
  const impacts=(r:AuditRow)=>{
    const values=new Set(r.targets.flatMap(q=>q.quoteImpact));
    return Array.from(values).map(k=>l(k)).join(' · ') || l('scope');
  };
  function quotes(values:AuditRow['links'],context=false){
    return <div className="dd-quotes">{values.map(({e,reply,passage,label},i)=>
      <blockquote key={i}><small>{reply?tx.stepReply:t.workspace.stepRequest} · {label}</small>
        <q dir="auto">{e.quote}</q>
        {passage!==e.quote && (context?<p dir="auto">{passage}</p>:
          <details><summary>{l('more')}</summary><p dir="auto">{passage}</p></details>)}
      </blockquote>)}</div>;
  }
  function itemRow(r:AuditRow) {
    const stateLabel=r.reviewed?.acceptState;
    const prereqs=r.reviewed?.dependencyIds.flatMap(id=>byId.get(id)??[])??[];
    const field=r.conflict?translate('Conflict'):r.item.kind==='exclusion'?t.status.excluded:
      r.item.evidenceStatus==='Missing'?t.status.missing:r.item.evidenceStatus==='Confirmed'?t.status.confirmed:t.status.unclear;
    const action = r.accepted?t.status.accepted:stateLabel==='Declined'?t.status.declined:stateLabel==='Deferred'?tx.deferredStatus:
      r.item.kind==='deliverable'?t.status.pending:t.workspace.notATask;
    if(view==='dependencies'){
      return <li className="dd-path" key={r.item.findingId}>
        <div>{link(r)}<small data-tone={status(r)}>{l(status(r))}</small>
          {prereqs.length>0&&<div>{l('input')} {prereqs.map(link)}</div>}</div>
        <ArrowRight aria-hidden size={18}/>
        <div>{r.targets.length>0?r.targets.map(q=><button className="dd-jump" type="button" key={q.questionId}
          onClick={()=>{focus(q.questionId);setTab('coach');pick('all');search('');}}>{q.wording}</button>):l('stable')}</div>
        <ArrowRight aria-hidden size={18}/>
        <div><strong>{impacts(r)}</strong><small>{l(r.group)}</small></div>
      </li>;
    }
    return <li key={r.item.findingId} className="dd-item">
      <div className="dd-bar">{link(r)}<span>{field}</span>
        <strong data-tone={status(r)}>{l(view==='audit'? r.audit : r.group)}</strong></div>
      {r.item.evidenceStatus!=='Missing' && <div dir="auto">{r.item.value}</div>}
      {r.item.condition && <p dir="auto">{r.item.condition}</p>}
      {r.item.priorSupportedValue && <p>{l('earlier')} · {r.item.priorSupportedValue}</p>}
      {view==='audit' ? quotes(r.links) :
        <div className="dd-bar"><span>{t.workspace.yourDecision} · {action}</span>
          <span>{t.workspace.clientAgreement} · {r.reviewed?.agreementState==='Agreed'?l('agreed'):t.workspace.unverified}</span>
          {r.targets.length>0&&<strong>{impacts(r)}</strong>}</div>}
    </li>;
  }
  const index=Math.max(0,questions.findIndex(q=>q.option.questionId===focused));
  function coach(){
    const current=questions[index];
    if(!current) return <p>{l('noQuestions')}</p>;
    const {option:q,members,valid}=current;
    const id=q.questionId;
    const version=JSON.stringify([id,q.wording,q.affectedDecisions]);
    const scratchpad=scratch.get(id);
    const note=scratchpad?.note;
    const answer=note?.text??'';
    const safe=valid && !q.needsReview && !!q.wording.trim();
    const draft=effects && effects.version===version && effects.answer===answer &&
      effects.revision===p.draftRevision?effects:null;
    const busy=!!(state.replyText || p.reply);
    const change=(next?: Note)=>{
      const revised=new Map(scratch);
      revised.set(id,{note:next,previous:note,changed:true}); store(revised);preview(undefined);
    };
    function inspect(){
      if(!safe || !answer.trim())return;
      const result=previewAnswer(state,id,answer);
      if(result) preview({version,answer,revision:p.draftRevision,...result});
    }
    return <div className="dd-coach">
      <div className="dd-bar">
        <button type="button" disabled={!index} onClick={()=>focus(questions[index-1]!.option.questionId)}>{l('back')}</button>
        <strong aria-live="polite">{index+1} / {questions.length}</strong>
        <button type="button" disabled={index+1===questions.length} onClick={()=>focus(questions[index+1]!.option.questionId)}>{l('next')}</button>
      </div>
      <h3 aria-live="polite">{q.wording||translate('Review wording')}</h3>
      <p>{translate(q.reason)}</p>
      {valid && <div className="dd-bar">{members.map(f=>link(byId.get(f.findingId)!))}</div>}
      {!safe && <p role="alert">{l('unsafe')}</p>}
      <div className="dd-bar"><button type="button" disabled={!q.selected && (state.questionState!.selectedIds.length>=3 || !safe)}
        onClick={()=>onQuestion({type:q.selected?'remove':'select',draftRevision:p.draftRevision,questionId:id})}>
        {q.selected?translate('Remove'):translate('Select')} · {tx.tabQuestions}</button>
        <button type="button" onClick={()=>{
          const target=document.getElementById('review-questions');
          const editor=Array.from(target?.querySelectorAll<HTMLTextAreaElement>('textarea')??[]).find(el=>el.id.endsWith('-wording-'+encodeURIComponent(id)));
          focusAndReveal(editor ?? target);
        }}>{translate('Review wording')}</button></div>
      <h4>{l('options')}</h4>
      <div className="dd-options">{[...approaches(q.field),'notSure' as const].map(choice=>
        <button type="button" key={choice} aria-pressed={note?.choice===choice && note.version===version}
          onClick={()=>change({text:answer,choice,version:note?.version??version})}>{l(choice)}</button>)}</div>
      <p>{l('caveat')} {l('notes')}</p>
      {note && note.version!==version && <p role="alert">{l('old')}</p>}
      <label>{l('answer')}
        <textarea rows={2} maxLength={20000} value={answer}
          onChange={e=>change({text:e.target.value,choice:note?.choice,version})}/></label>
      <div className="dd-bar">
        <button type="button" disabled={!answer.trim()||!safe||note?.version!==version} onClick={inspect}>{l('preview')}</button>
        {note && <button type="button" onClick={()=>change()}>{l('remove')}</button>}
        {scratchpad?.changed && <button type="button" onClick={()=>{
          const updated=new Map(scratch);updated.set(id,{note:scratchpad.previous});store(updated);preview(undefined);
        }}>{l('undo')}</button>}
      </div>
      {draft && safe && <div className="dd-preview" role="status">
        <q dir="auto">{answer}</q>
        {draft.topics.length>0 && <p>{tx.replyCompareHeading} · {draft.topics.map(translate).join(' · ')}</p>}
        {draft.reopened.length>0 && <p>{l('reopened')} · {draft.reopened.map(translate).join(' · ')}</p>}
        <p>{l(draft.matched?'linked':'unmatched')}</p>
        <p>{busy?l('busy'):l('transfer')}</p>
        <button type="button" onClick={()=>{
          if(!busy && answer===draft.answer && version===draft.version) onReply(answer);
          openReply();
        }}>{busy ? tx.stepReply : l('draft')}</button>
      </div>}
    </div>;
  }
  return <section className="dd-tools" aria-label={l('title')}>
    <button type="button" className="dd-toggle" aria-expanded={open} aria-controls="dd-body"
      onClick={()=>expand(!open)}>
      <ListChecks size={19} aria-hidden/><strong>{l('title')}</strong>
      <span>{l('pending')} · {held.length}</span>
      <span>{l('conflicts')} · {conflicts.length}</span>
      <ChevronDown size={18} aria-hidden/>
    </button>
    <div id="dd-body" className="dd-body" hidden={!open}>{open && <>
      <div className="dd-bar dd-nav">{views.map(key=><button type="button" key={key}
        aria-pressed={view===key} onClick={()=>{setTab(key);pick('all');search('');}}>{l(key)}</button>)}</div>
      {view==='coach'?coach():view==='conflicts'?<>
        <p>{l('compare')}</p>
        {conflicts.length===0 && <p>{l('none')}</p>}
        {conflicts.map(pair=><div key={pair.key} className="dd-item">
          <strong>{translate(pair.subject)}</strong>
          {pair.valid ? <>
            {quotes(pair.quotes,true)}
            {pair.quotes.length<2&&<p>{pair.quotes.length?l('alone'):l('unverified')}</p>}
            <div className="dd-bar">{pair.linked.map(link)}</div>
          </> : <p role="alert">{l('unsafe')}</p>}
        </div>)}
        {state.replyChanges.length>0&&<button type="button" onClick={openReply}>{tx.replyCompareHeading} →</button>}
      </>:<>
        <p>{l(view==='audit'?'auditHint':view==='boundaries'?'scopeHint':'mapHint')}</p>
        <div className="dd-bar">
          <input type="search" aria-label={l('search')} placeholder={l('search')} value={query} onChange={e=>search(e.target.value)}/>
          <select aria-label={l('filter')} value={filter} onChange={e=>pick(e.target.value)}>
            <option value="all">{l('all')} · {rows.length}</option>
            {facets.map(k=><option value={k} key={k}>{l(k)} · {rows.filter(r=>facet(r)===k).length}</option>)}
          </select>
          {view==='dependencies' && <>{[true,false].map(value=><button type="button" key={String(value)}
            aria-pressed={mapView===value} onClick={()=>showMap(value)}>{l(value?'graph':'list')}</button>)}</>}
        </div>
        <p className="dd-count" role="status">{list.length} / {rows.length}</p>
        {list.length ? <ul className={view==='dependencies'&&mapView?'dd-map':'dd-list'}>{list.map(itemRow)}</ul>:<p>{l('none')}</p>}
      </>}
    </>}</div>
  </section>;
}
