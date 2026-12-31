import {useState} from 'react';
import type {Clause, Evidence} from '../../contracts';
import {useLanguage} from '../i18n';

// Browser textareas use LF even for CRLF. Convert selection boundaries to
// offsets in the original string rather than searching for the first occurrence.
export function selectedEvidence(c:Clause, start:number,end:number):Evidence|null {
  const offsets=[0];
  for(let i=0;i<c.text.length;i++){
    if(c.text[i]==='\r' && c.text[i+1]==='\n') i++;
    offsets.push(i+1);
  }
  const a=offsets[start],b=offsets[end];
  if(a===undefined||b===undefined||a>=b||!c.text.slice(a,b).trim())return null;
  return {sourceId:c.sourceId,sourceRevision:c.sourceRevision,clauseId:c.clauseId,
    start:c.start+a,end:c.start+b,quote:c.text.slice(a,b)};
}
export function ExactLink({clauses,apply}:{clauses:readonly Clause[];apply:(e:Evidence)=>void}){
  const {language}=useLanguage();
  const tr=(en:string,hi:string,mr:string)=>({en,hi,mr})[language];
  const [index,pick]=useState(0),[selection,set]=useState<Evidence|null>(null);
  const clause=clauses[index];
  if(!clause)return null;
  return <section className="phrase-focus">
    <label>{tr('Link specific words','चुने हुए शब्द जोड़ें','निवडक शब्द जोडा')}
    <select value={index} onChange={e=>{pick(+e.target.value);set(null)}}>
      {clauses.map((c,i)=><option key={i} value={i}>{c.displayLabel} · {c.text.slice(0,72)}</option>)}
    </select></label>
    <label>{tr('Select a phrase here or choose a whole passage below.','यहाँ वाक्यांश चुनें या नीचे पूरा अंश चुनें।','इथे शब्द निवडा किंवा खाली संपूर्ण उतारा निवडा.')}
    <textarea readOnly key={index} rows={3} value={clause.text} onSelect={e=>{
      const el=e.currentTarget;
      set(selectedEvidence(clause,el.selectionStart,el.selectionEnd));
    }}/></label>
    {selection&&<q>{selection.quote}</q>}
    <button type="button" className="btn btn-primary btn-sm" disabled={!selection}
      onClick={()=>{if(selection)apply(selection)}}>{tr('Link selected words','चुने शब्दों से जोड़ें','निवडलेले शब्द जोडा')}</button>
  </section>
}
