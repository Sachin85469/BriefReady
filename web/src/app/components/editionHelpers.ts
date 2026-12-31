import type {OutputBundle,Project,Source} from '../../contracts';
import {sourceLanguage} from '../../analysis/regional';
import type {LanguageCode} from '../i18n/translations';
import {maskContact} from '../integration/reviewApi';
import {editionLabels} from './editionLabels';

export type Edition='base'|'client'|'working';
export type CopyFormat='plain'|'markdown'|'whatsapp';
export type Edited={text:string; seed:string; revision:number};
export interface Scratch { client?:Edited; working?:Edited }
const drafts=new WeakMap<Source,Scratch>();
export function editsFor(request:Source|null) {
  if(!request) return {};
  let draft=drafts.get(request);
  if (!draft) { draft={}; drafts.set(request,draft); }
  return draft;
}

const headings = {
 en:['Project Brief','Confirmed requests:','Excluded from scope:','Open items to confirm:','Accepted Deliverables Checklist','Questions before quoting:','Reopened / changed items (to be confirmed):','Excluded from launch:'],
 hi:['प्रोजेक्ट ब्रीफ़','स्पष्ट माँगें','काम में शामिल नहीं','स्पष्टीकरण ज़रूरी है','स्वीकार किए गए काम','कीमत बताने से पहले के सवाल','बदले हुए मुद्दे जाँचें','शुरुआत में शामिल नहीं'],
 mr:['प्रकल्पाचा ब्रीफ','स्पष्ट मागण्या','कामातून वगळलेले','स्पष्टीकरण आवश्यक','स्वीकारलेली कामे','किंमत सांगण्यापूर्वीचे प्रश्न','बदललेले मुद्दे तपासा','सुरुवातीला वगळलेले'],
};
export function translateHeadings(body:string,source:LanguageCode,target:LanguageCode) {
  if(source===target) return body;
  return body.split('\n').map(line=>headings[target][headings[source].indexOf(line)]??line).join('\n');
}
export function editionSeed(p:Project,bundle:OutputBundle,mode:'client'|'working',lang:LanguageCode) {
  const t=editionLabels[lang],src=sourceLanguage(p.activeRequest?.originalText);
  const local=(v:string)=>translateHeadings(v,src,lang);
  const dates=p.findings.filter(f=>f.kind==='date'||f.field==='deadline').flatMap(f=>f.evidence)
    .filter(e=>[p.activeRequest,p.reply].some(s=>s?.sourceId===e.sourceId&&s.sourceRevision===e.sourceRevision&&s.originalText.slice(e.start,e.end)===e.quote))
    .map(e=>'• '+e.quote);
  return [
    mode==='working'? t.warning:'',
    local(bundle.brief),
    bundle.checklist ? local(bundle.checklist) : t.check+'\n'+t.none,
    t.criteria+'\n'+t.open,
    t.timing+'\n'+([...new Set(dates)].join('\n')||t.open),
    local(bundle.questions),
  ].filter(Boolean).join('\n\n');
}

// Text only. Do not let a request turn into an HTML tag or remote image
// when a Markdown file is opened outside BriefReady.
const knownHeaders=new Set([...Object.values(headings).flat(),...Object.values(editionLabels).flatMap(t=>[t.check,t.criteria,t.timing,t.source])]);
export function renderExport(raw:string,format:CopyFormat,mask:boolean) {
  const body=mask?maskContact(raw):raw;
  if(format==='plain'||!body.trim()) return body;
  return body.split('\n').map((line,i)=>{
    const header=knownHeaders.has(line);
    if(format==='whatsapp')return header?'*'+line+'*':line.replace(/^- /,'• ');
    const escaped=line.replace(/[\\\x60*_<>{}[\]~|#!]/g,'\\$&');
    return header?(i===0?'# ':'## ')+escaped:escaped;
  }).join('\n');
}
export function saveMarkdown(text:string,filename:string){
  const url=URL.createObjectURL(new Blob([text],{type:'text/markdown;charset=utf-8'}));
  const a=document.createElement('a');
  a.href=url;
  a.download=filename;
  try{document.body.append(a);a.click();}
  finally{a.remove();window.setTimeout(()=>URL.revokeObjectURL(url),30000);}
}
