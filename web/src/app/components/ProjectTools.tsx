import {createContext,useContext,useEffect,useRef,useState,type ReactNode} from 'react';
import {BookOpen,Settings2,Undo2,X,Search,Pencil} from 'lucide-react';
import {useLanguage} from '../i18n';
import {ManageShare} from './ClientLink';
import {defaults,usePreferences,type Mode,type Preferences} from '../preferences';
import type {Change,RecordState} from '../state/history';
import type {AppState} from '../state/reducer';
import {hasWorkToProtect} from '../state/reducer';
import {serializePublicProject,validateAndParseImport} from '../../recovery/validator';
import type {Project} from '../../contracts';
import '../../styles/studio.css';

type Tab='history'|'settings'|'profile'|'about';
export type Intake={mode:Mode;projectType:string};
type Props={record:RecordState;dispatch:(a:Change)=>void;intake:Intake;change:(i:Intake,id:string)=>void};
const key='briefready:library:';
const Tools=createContext<{open:(tab:Tab)=>void;undo?:()=>void}|null>(null);
function useText(){
 const {language}=useLanguage();
 return (en:string,hi:string,mr:string)=>({en,hi,mr})[language];
}
function useTabs(){
 const tr=useText();
 return {history:tr('My briefs','मेरे ब्रीफ़','माझी ब्रीफ'),settings:tr('Preferences','पसंद','प्राधान्ये'),
 profile:tr('Profile','प्रोफ़ाइल','प्रोफाइल'),about:tr('Help & about','मदद और परिचय','मदत आणि माहिती')};
}
export function StudioButton({exit,bar=false}:{exit?:()=>void;bar?:boolean}){
 const ctx=useContext(Tools), tabs=useTabs(),tr=useText();
 if(!ctx)return null;
 const open=(t:Tab)=>{exit?.();ctx.open(t)};
 return <span className="studio-buttons">
  <button type="button" onClick={()=>open('history')}><BookOpen size={16} aria-hidden/>{tabs.history}</button>
  {bar ? ctx.undo && <button type="button" onClick={ctx.undo}><Undo2 size={15} aria-hidden/>{tr('Undo decision','बदलाव वापस लें','बदल मागे घ्या')}</button>
    : <button type="button" title={tabs.settings} aria-label={tr('Settings','सेटिंग','सेटिंग्ज')} onClick={()=>open('settings')}><Settings2 size={18} aria-hidden/></button>}
 </span>
}
export function Studio({children,...props}:Props & {children:ReactNode}){
 const [tab,open]=useState<Tab|null>(null),modal=useRef<HTMLDialogElement>(null);
 const tr=useText(),tabs=useTabs(),{record,dispatch}=props;
 const last=record.past.at(-1);
 function undo(){
   if(!last || record.current.pendingConfirm)return;
   if(confirm(tr('Restore the previous review? Later decisions and comparisons will be undone. Uncompared reply edits will stay.','पिछली समीक्षा लौटाएँ? बाद के निर्णय और तुलनाएँ हटेंगी। बिना तुलना वाला जवाब रहेगा।','आधीची तपासणी परत आणायची? नंतरचे निर्णय व तुलना हटतील. तुलना न केलेले उत्तर राहील.')))
     dispatch({type:'RESTORE_REVISION',entry:last});
 }
 useEffect(()=>{
   const el=modal.current;
   if(tab && !el?.open)el?.showModal();
   if(!tab && el?.open)el.close();
 },[tab]);
 useEffect(()=>{
   function invoke(e:KeyboardEvent){
     if(!modal.current?.isConnected || tab || record.current.pendingConfirm || !e.altKey || e.ctrlKey || e.metaKey || e.repeat)return;
     if(e.code==='KeyB'||e.code==='KeyP'||e.code==='KeyH'){
       e.preventDefault();open(e.code==='KeyB'?'history':e.code==='KeyH'?'about':'settings');
     }
   }
   document.addEventListener('keydown',invoke);
   return ()=>document.removeEventListener('keydown',invoke);
 },[tab,record.current.pendingConfirm]);
 return <Tools.Provider value={{open,undo:last && record.current.draftText===last.project.activeRequest?.originalText?undo:undefined}}>
   {children}
   <dialog ref={modal} className="studio-modal" aria-labelledby="studio-heading" onCancel={()=>open(null)}>
    {tab && <>
     <div className="studio-head"><h2 id="studio-heading">{tabs[tab]}</h2>
      <button type="button" aria-label={tr('Close','बंद करें','बंद करा')} onClick={()=>open(null)}><X size={20}/></button></div>
     <nav className="studio-nav">{(Object.keys(tabs) as Tab[]).map(k=><button key={k} type="button" aria-pressed={k===tab} onClick={()=>open(k)}>{tabs[k]}</button>)}</nav>
     {tab==='history'?<Library {...props} close={()=>open(null)}/>:tab==='about'?<Help/>:<Options tab={tab}/>}
    </>}
   </dialog>
 </Tools.Provider>
}

export function StudioPreview({state,tab}:{state:AppState;tab:'settings'|'history'}){
 const tabs=useTabs(),tr=useText();
 return <section className="ws-surface studio-demo"><h2>{tabs[tab]}</h2>
  {tab==='settings'?<Options tab="settings" demo/>:<><p>{tr('Current draft','मौजूदा मसौदा','सध्याचा मसुदा')} · {state.project.draftRevision}</p>
   <p>{state.draftText}</p><div className="studio-lines">{state.replyChanges.map(c=><p key={c.changeId}>{c.currentDraftValue} → {c.replyQuote}</p>)}</div></>}
 </section>
}

function Options({tab,demo=false}:{tab:'profile'|'settings';demo?:boolean}){
 const {prefs,update}=usePreferences(),tr=useText(),{language,setLanguage}=useLanguage();
 const [form,set]=useState(prefs),[feedback,msg]=useState('');
 function field<K extends keyof Preferences>(name:K,value:Preferences[K]){set({...form,[name]:value});msg('')}
 const profile={name:tr('Name','नाम','नाव'),role:tr('Role','भूमिका','भूमिका'),business:tr('Business','व्यवसाय','व्यवसाय'),email:tr('Email','ईमेल','ईमेल'),phone:tr('Phone','फ़ोन','फोन')};
 const langs=<><option value="en">English</option><option value="hi">हिंदी</option><option value="mr">मराठी</option></>;
 function save(clear=false){
   const ok=update(form,clear);
   if(ok && clear)set(defaults);
   msg(ok?(clear?tr('Reset on this device','रीसेट किया','रीसेट केले'):tr('Saved on this device','इस डिवाइस पर सहेजा','या उपकरणावर जतन केले')):tr('Storage unavailable. Check your browser settings.','ब्राउज़र में जगह जाँचें।','ब्राउझरमधील जागा तपासा.'));
 }
 return <form className="studio-options" onSubmit={e=>{e.preventDefault();if(!demo)save()}}>
  <div className="studio-content" key={tab}>
  <p>{tr('Optional. Save to this browser only. Other people using this browser can read these details.','वैकल्पिक। यह जानकारी इसी ब्राउज़र में रहेगी। इस ब्राउज़र का कोई भी उपयोगकर्ता इसे पढ़ सकता है।','ऐच्छिक. माहिती या ब्राउझरमध्येच राहील. तो वापरणारे इतर लोक ती वाचू शकतात.')}</p>
  {tab==='profile'?<div className="studio-fields">{(Object.keys(profile) as (keyof typeof profile)[]).map(k=>
    <label key={k}>{profile[k]}<input maxLength={150} type={k==='email'?'email':k==='phone'?'tel':'text'} value={form.profile[k]} onChange={e=>field('profile',{...form.profile,[k]:e.target.value})}/></label>)}</div>:
  <><div className="studio-fields">
   <label>{tr('Interface · applies immediately','भाषा · तुरंत बदलें','भाषा · लगेच बदला')}<select value={language} onChange={e=>setLanguage(e.target.value as typeof language)}>{langs}</select></label>
   <label>{tr('Client copy labels','क्लाइंट प्रति के शीर्षक','ग्राहक प्रतीची शीर्षके')}<select value={form.clientLanguage} onChange={e=>field('clientLanguage',e.target.value as Preferences['clientLanguage'])}><option value="auto">{tr('Match request','अनुरोध के अनुसार','विनंतीप्रमाणे')}</option>{langs}</select></label>
   <label>{tr('New brief default','नया ब्रीफ़','नवीन ब्रीफ')}<select value={form.mode} onChange={e=>field('mode',e.target.value as Mode)}><option value="client">{tr('Client request','क्लाइंट का अनुरोध','ग्राहकाची विनंती')}</option><option value="own">{tr('My own request','मेरा अनुरोध','माझी विनंती')}</option></select></label>
   <label>{tr('Copy format','कॉपी का फ़ॉर्मैट','प्रत स्वरूप')}<select value={form.copyFormat} onChange={e=>field('copyFormat',e.target.value as Preferences['copyFormat'])}><option value="plain">{tr('Plain text','सादा टेक्स्ट','साधा मजकूर')}</option><option value="whatsapp">WhatsApp</option><option value="markdown">Markdown</option></select></label>
  </div>
  {([['mask',tr('Mask contacts in the export editor','निर्यात में संपर्क छिपाएँ','निर्यातीमध्ये संपर्क लपवा')],['includeOriginal',tr('Include original request in the export editor','निर्यात में मूल अनुरोध जोड़ें','निर्यातीमध्ये मूळ विनंती जोडा')],['reduced',tr('Reduce motion beyond device settings','गतिविधि कम करें','हालचाल कमी करा')]] as const).map(([k,label])=>
    <label key={k}><input type="checkbox" checked={form[k]} onChange={e=>field(k,e.target.checked)}/> {label}</label>)}
   <label><input type="checkbox" checked={form.largeText} onChange={e=>field('largeText',e.target.checked)}/> {tr('Larger text for requests, quotes and briefs','अनुरोध, उद्धरण और ब्रीफ़ का पाठ बड़ा करें','विनंती, उद्धरणे आणि ब्रीफ मोठ्या अक्षरांत दाखवा')}</label>
   <p>{tr('Existing text and source quotes stay in their original language. Check each export before sharing.','मौजूदा सामग्री व उद्धरण अपनी भाषा में रहते हैं। साझा करने से पहले जाँचें।','मजकूर व संदर्भ मूळ भाषेत राहतात. शेअर करण्यापूर्वी तपासा.')}</p>
  </>}
  </div>
  <div className="studio-actions"><button className="btn btn-primary" type="submit">{tr('Save settings','सेटिंग सहेजें','सेटिंग्ज जतन करा')}</button>
  <button type="button" onClick={()=>{if(confirm(tr('Erase saved profile and reset preferences?','प्रोफ़ाइल और पसंद मिटाएँ?','प्रोफाइल आणि प्राधान्ये मिटवायची?')))save(true)}}>{tr('Clear profile and preferences','प्रोफ़ाइल और पसंद मिटाएँ','प्रोफाइल आणि प्राधान्ये मिटवा')}</button></div>
  <span role="status">{feedback}</span>
 </form>
}

type FileEntry={id:string;name:string;at:string;intake:Intake;data:string};
function getFiles(){
 const files:FileEntry[]=[];
 for(let i=0;i<localStorage.length;i++){
   const id=localStorage.key(i);
   if(!id?.startsWith(key))continue;
   try {
     const raw=JSON.parse(localStorage.getItem(id)??'null');
     if(typeof raw?.name!=='string'||typeof raw.data!=='string'||typeof raw.at!=='string')continue;
     files.push({...raw,id});
   } catch {
     // Skip corrupt library entries so healthy saved versions remain accessible.
   }
 }
 return files.sort((a,b)=>b.at.localeCompare(a.at));
}
function Difference({previous,current}:{previous:Project;current:Project}){
 const tr=useText();
 const lines=(p:Project)=>[
   p.activeRequest?.originalText,p.reply?.originalText,
   ...p.findings.map(f=>{
     const decision=p.decisions[f.findingId]?.acceptState;
     const status=decision==='Accepted'?tr('accepted','स्वीकार','स्वीकारले'):decision==='Declined'?tr('declined','अस्वीकृत','नाकारले'):decision==='Deferred'?tr('deferred','बाद में','नंतर'):tr('open','खुला','प्रलंबित');
     return f.subject+' · '+f.value+' ('+status+') '+f.evidence.map(e=>'“'+e.quote+'”').join(' ');
   }), ...p.questions.map(q=>(q.selected?'✓ ':'')+q.wording)
 ].filter((v):v is string=>!!v);
 const a=lines(previous),b=lines(current);
 return <div className="studio-lines">
   <strong>{tr('Saved version','सहेजा संस्करण','जतन केलेली आवृत्ती')}</strong>
   <p>{previous.activeRequest?.originalText}</p>
   <h4>{tr('Differences in text, tasks and questions','पाठ, काम और सवालों में अंतर','मजकूर, कामे व प्रश्नांतील फरक')}</h4>
   {a.filter(s=>!b.includes(s)).map((s,i)=><p key={'a'+i}>− {s}</p>)}
   {b.filter(s=>!a.includes(s)).map((s,i)=><p key={'b'+i}>+ {s}</p>)}
   {a.every(s=>b.includes(s))&&b.every(s=>a.includes(s))&&<p>{tr('Same visible items','एक जैसे बिंदु','समान मुद्दे')}</p>}
   <details><summary>{tr('View earlier list','पुरानी सूची देखें','मागील यादी पहा')}</summary>{a.slice(1).map((s,i)=><p key={i}>{s}</p>)}</details>
 </div>
}

function SavedVersion({file,current,invalid,load,rename,remove}:{
 file:FileEntry;current:Project;invalid:string;load:(file:FileEntry)=>void;
 rename:(file:FileEntry,name:string)=>boolean;remove:(file:FileEntry)=>void;
}){
 const {language}=useLanguage(),tr=useText();
 const [expanded,expand]=useState(false),[draft,edit]=useState<string|null>(null);
 const renameButton=useRef<HTMLButtonElement>(null);
 const finish=()=>{
   edit(null);
   requestAnimationFrame(()=>renameButton.current?.focus({preventScroll:true}));
 };
 return <details className="saved-version" onToggle={e=>{
   expand(e.currentTarget.open);
   if(!e.currentTarget.open)edit(null);
 }}>
   <summary><strong>{file.name}</strong> <time dateTime={file.at}>{new Date(file.at).toLocaleString(language,{dateStyle:'medium',timeStyle:'short'})}</time></summary>
   {expanded && <>
     {draft===null?<div className="studio-actions">
       <button type="button" onClick={()=>load(file)}>{tr('Open version','संस्करण खोलें','आवृत्ती उघडा')}</button>
       <button type="button" ref={renameButton} onClick={()=>edit(file.name)}><Pencil size={14} aria-hidden/>{tr('Rename','नाम बदलें','नाव बदला')}</button>
       <button className="delete-version" type="button" onClick={()=>remove(file)}>{tr('Delete version','संस्करण मिटाएँ','आवृत्ती मिटवा')}</button>
     </div>:<form className="studio-actions" onSubmit={e=>{
       e.preventDefault();
       if(draft.trim() && rename(file,draft.trim()))finish();
     }} onKeyDown={e=>{if(e.key==='Escape'){e.preventDefault();finish()}}}>
       <label>{tr('New version name','संस्करण का नया नाम','आवृत्तीचे नवे नाव')}
         <input autoFocus autoComplete="off" required maxLength={80} value={draft} onChange={e=>edit(e.target.value)}/>
       </label>
       <button type="submit" disabled={!draft.trim()||draft.trim()===file.name}>{tr('Save name','नाम सहेजें','नाव जतन करा')}</button>
       <button type="button" onClick={finish}>{tr('Cancel','रद्द करें','रद्द करा')}</button>
     </form>}
     <Version data={file.data} current={current} invalid={invalid}/>
   </>}
 </details>
}

function Library({record:{past,current:s},dispatch,intake,change,close}:Props & {close:()=>void}){
 const {language}=useLanguage();
 const tr=useText();
 const [name,title]=useState(''),[files,list]=useState<FileEntry[]>([]),[feedback,msg]=useState('');
 const [query,search]=useState(''),[sort,order]=useState('recent');
 const term=query.trim().normalize().toLocaleLowerCase(language);
 const matches=files.filter(f=>f.name.normalize().toLocaleLowerCase(language).includes(term));
 if(sort==='name')matches.sort((a,b)=>a.name.localeCompare(b.name,language,{numeric:true,sensitivity:'base'}));
 const unavailable=tr('Cannot access browser storage. Use project files in Privacy.','ब्राउज़र में सहेजना संभव नहीं। गोपनीयता में फ़ाइल सहेजें।','ब्राउझर साठा उपलब्ध नाही. गोपनीयतेत फाइल जतन करा.');
 const invalid=tr('This version could not be validated. Your draft is unchanged.','संस्करण की जाँच विफल। मसौदा सुरक्षित है।','आवृत्ती वैध नाही. मसुदा सुरक्षित आहे.');
 const replace=tr('Replace this project, including any private notes and unsaved edits? Save important work first.','निजी नोट और अधूरे बदलाव सहित यह प्रोजेक्ट बदलें? ज़रूरी काम पहले सहेजें।','खाजगी नोंदी व अपूर्ण बदलांसह प्रकल्प बदलायचा? आधी आवश्यक काम जतन करा.');
 const canSave=s.project.activeRequest && s.draftText===s.project.activeRequest.originalText && s.replyText===(s.project.reply?.originalText??'');
 function refresh(){try{list(getFiles())}catch{msg(unavailable)}}
 useEffect(refresh,[]);
 function save(){
  if(!canSave||!name.trim())return;
  try{
   const data=serializePublicProject({...s.project,replyChanges:s.replyChanges});
   if(!validateAndParseImport(data).ok){msg(invalid);return}
   const id=key+crypto.randomUUID();
   localStorage.setItem(id,JSON.stringify({name:name.trim(),data,at:new Date().toISOString(),intake}));
   title('');search('');order('recent');
   msg(tr('Version saved in this browser','संस्करण ब्राउज़र में सहेजा','आवृत्ती ब्राउझरमध्ये जतन केली'));refresh();
  }catch{msg(unavailable)}
 }
 const cancel=()=>hasWorkToProtect(s)&&!window.confirm(replace);
 // Another tab may have renamed or deleted a version since this dialog opened.
 function checkFile(file:FileEntry){
   const raw=localStorage.getItem(file.id);
   let saved:Record<string,unknown>|null=null;
   try{saved=raw?JSON.parse(raw):null;}catch{saved=null;}
   if(saved?.name===file.name && saved.at===file.at && saved.data===file.data)return saved;
   refresh();
   msg(tr('Saved versions changed in another tab. Check the refreshed list.','दूसरे टैब में बदलाव हुआ। नई सूची जाँचें।','दुसऱ्या टॅबमध्ये बदल झाला. अद्ययावत यादी तपासा.'));
   return null;
 }
 function rename(file:FileEntry,next:string){
   try{
     const saved=checkFile(file);
     if(!saved)return false;
     localStorage.setItem(file.id,JSON.stringify({...saved,name:next}));
     search('');refresh();
     msg(tr('Version renamed','संस्करण का नाम बदला','आवृत्तीचे नाव बदलले'));
     return true;
   }catch{msg(unavailable);return false}
 }
 function remove(file:FileEntry){
   if(!confirm(tr('Permanently delete this saved version?','यह संस्करण मिटाएँ?','ही आवृत्ती मिटवायची?')))return;
   try{
     if(!checkFile(file))return;
     localStorage.removeItem(file.id);msg('');refresh();
   }catch{msg(unavailable)}
 }
 function load(file:FileEntry){
   try{if(!checkFile(file))return}catch{msg(unavailable);return}
   const result=validateAndParseImport(file.data);
   if(!result.ok || !result.project?.activeRequest){msg(invalid);return}
   if(cancel())return;
   dispatch({type:'APPLY_VALIDATED_IMPORT',project:result.project});
   dispatch({type:'NAVIGATE_VIEW',view:'workspace'});
   change({mode:file.intake?.mode==='own'?'own':'client',projectType:typeof file.intake?.projectType==='string'?file.intake.projectType:''},result.project.projectId);
   close();
 }
 const current=s.project;
 return <section className="studio-content brief-library">
   <div className="studio-actions"><button className="btn btn-primary" onClick={()=>{
     if(cancel())return;
     dispatch({type:'REQUEST_RESET'});if(hasWorkToProtect(s))dispatch({type:'CONFIRM_PENDING_ACTION'});
     dispatch({type:'NAVIGATE_VIEW',view:'workspace'});change(intake,'');close();
   }}>{tr('New brief','नया ब्रीफ़','नवे ब्रीफ')}</button></div>
   <p>{tr('Save a reviewed project on this device. This includes the original request, decisions, questions, reply and copy records. Anyone using this browser can read it. Private notes, AI permission and unfinished edits stay out.','मूल संदेश, फ़ैसले, सवाल, जवाब और कॉपी इसी ब्राउज़र में सहेजें। इस ब्राउज़र के सभी उपयोगकर्ता इन्हें पढ़ सकते हैं। निजी नोट, एआई अनुमति और अधूरे बदलाव शामिल नहीं हैं।','मूळ विनंती, निर्णय, प्रश्न, उत्तर आणि प्रती याच ब्राउझरमध्ये राहतील. इतर वापरकर्ते त्या वाचू शकतात. खाजगी नोंदी, एआय परवानगी व अपूर्ण बदल वगळले आहेत.')}</p>
   {canSave?<form onSubmit={e=>{e.preventDefault();save()}} className="studio-actions">
     <label>{tr('Version name','संस्करण नाम','आवृत्तीचे नाव')}<input required maxLength={80} value={name} onChange={e=>title(e.target.value)}/></label>
     <button className="btn btn-primary" disabled={!name.trim()}>{tr('Save version','संस्करण सहेजें','आवृत्ती जतन करा')}</button>
   </form>:<p>{tr('Review the request and any edited reply before saving a version.','संस्करण सहेजने से पहले अनुरोध और बदले जवाब की समीक्षा करें।','आवृत्ती जतन करण्यापूर्वी विनंती आणि बदललेले उत्तर तपासा.')}</p>}
   <div role="status">{feedback}</div>
   <h3>{tr('Saved on this device','इस डिवाइस पर सहेजे','या उपकरणावर जतन केलेले')} · {files.length}</h3>
   {!!files.length && <div className="library-find">
     <label><Search size={16} aria-hidden/>{tr('Find by name','नाम से खोजें','नावाने शोधा')}
       <input type="search" autoComplete="off" value={query} onChange={e=>search(e.target.value)}/>
     </label>
     <label>{tr('Sort by','क्रम','क्रमवारी')}
       <select value={sort} onChange={e=>order(e.target.value)}>
         <option value="recent">{tr('Newest first','सबसे नया पहले','नवीन आधी')}</option>
         <option value="name">{tr('Name','नाम','नाव')}</option>
       </select>
     </label>
   </div>}
   {!!files.length && term && <div role="status">{matches.length
     ? tr('Matching versions','मिले संस्करण','जुळणाऱ्या आवृत्त्या')+' · '+matches.length
     : tr('No names match. Try a shorter search.','कोई नाम नहीं मिला। कम अक्षर लिखें।','नाव सापडले नाही. कमी अक्षरे वापरा.')}</div>}
   {matches.map(f=><SavedVersion key={f.id} file={f} current={current} invalid={invalid} load={load} rename={rename} remove={remove}/>)}
   <ManageShare lang={language}/>
   <h3>{tr('History in this tab','इस टैब का इतिहास','या टॅबचा इतिहास')} · {past.length}</h3>
   <p>{tr('Up to 20 recent decisions. Restoring rolls back later edits. Copied and sent records stay unchanged.','पिछले 20 निर्णय। पहले का निर्णय लौटाने से बाद के बदलाव हटेंगे। कॉपी और भेजे रिकॉर्ड सुरक्षित रहेंगे।','शेवटचे २० निर्णय. आधीचे परत आणल्यास नंतरचे बदल काढले जातील. प्रती व पाठवल्याची नोंद कायम राहील.')}</p>
   {[...past].reverse().map((entry,i)=><details key={past.length-i}>
     <summary>{tr('Decision','निर्णय','निर्णय')} {past.length-i} · {entry.project.findings.length} {tr('items','बिंदु','मुद्दे')}</summary>
     <Difference previous={entry.project} current={current}/>
     <button type="button" disabled={s.draftText!==current.activeRequest?.originalText} onClick={()=>{
       if(!confirm(tr('Undo later decisions and comparisons? Uncompared reply edits will stay.','बाद के निर्णय और तुलनाएँ हटाएँ? बिना तुलना वाला जवाब रहेगा।','नंतरचे निर्णय व तुलना हटवायची? तुलना न केलेले उत्तर राहील.')))return;
       dispatch({type:'RESTORE_REVISION',entry});close();
     }}>{tr('Restore this decision','यह निर्णय लौटाएँ','हा निर्णय परत आणा')}</button>
   </details>)}
 </section>
}
function Version({data,current,invalid}:{data:string;current:Project;invalid:string}){
 const parsed=validateAndParseImport(data);
 return parsed.ok && parsed.project?<Difference previous={parsed.project} current={current}/>:<p role="alert">{invalid}</p>
}
function Help(){
 const tr=useText();
 return <div className="studio-content">
  <h3>BriefReady · TechBloom</h3>
  <p>{tr('Before you quote, separate what the client wrote from what you agree to deliver. Inspect exact words, choose the work, then copy the brief. A later reply may change scope.','कीमत बताने से पहले मूल संदेश जाँचें। तय करें आप क्या करेंगे और ब्रीफ़ कॉपी करें। जवाब से काम बदल सकता है।','दर सांगण्याआधी मूळ शब्द तपासा. आपण काय करणार ते ठरवा आणि ब्रीफ कॉपी करा. उत्तरामुळे काम बदलू शकते.')}</p>
  <h3>{tr('Keyboard shortcuts','कीबोर्ड शॉर्टकट','कीबोर्ड शॉर्टकट')}</h3>
  <p>Alt + B · {tr('My briefs','मेरे ब्रीफ़','माझी ब्रीफ')}<br/>Alt + P · {tr('Preferences','पसंद','प्राधान्ये')}<br/>Alt + H · {tr('Help','मदद','मदत')}<br/>Ctrl / ⌘ + Enter · {tr('Review request','अनुरोध जाँचें','विनंती तपासा')}<br/>Esc · {tr('Exit a dialog or tour','बंद करें','बंद करा')}</p>
  <h3>{tr('Privacy & use','गोपनीयता और उपयोग','गोपनीयता आणि वापर')}</h3>
  <p>{tr('Optional client links store an encrypted snapshot and one response for one or seven days. Anyone with the link can read the draft. Keep the private code to check replies or revoke access in My briefs. Deleting a local draft does not revoke a link.',
  'वैकल्पिक ग्राहक लिंक के लिए सुरक्षित, एन्क्रिप्ट की हुई प्रति और एक जवाब एक या सात दिन रखे जाते हैं। लिंक से कोई भी मसौदा पढ़ सकता है। मेरे ब्रीफ़ में जवाब देखने या लिंक रद्द करने के लिए निजी कोड रखें। मसौदा मिटाने से लिंक रद्द नहीं होता।',
  'पर्यायी ग्राहक दुव्यासाठी कूटबद्ध प्रत आणि एक उत्तर एक किंवा सात दिवस साठवले जाते. दुव्याने कोणीही मसुदा वाचू शकते. माझी ब्रीफ मध्ये उत्तर पाहण्यासाठी किंवा दुवा रद्द करण्यासाठी खासगी कोड ठेवा. मसुदा हटवल्याने दुवा रद्द होत नाही.')}</p>
  <p>{tr('Local review works without a model. Save only on a trusted device. AI review sends approved text to the configured service. Inspect masking and get permission before sending data. Use only authorised material. Check every draft with your client. Copying does not establish an agreement.','स्थानीय समीक्षा बिना मॉडल के चलती है। विश्वसनीय डिवाइस पर ही सहेजें। एआई समीक्षा में चुना हुआ पाठ सेवा को जाता है। अनुमति और निजी जानकारी जाँचें। ब्रीफ़ पर क्लाइंट की पुष्टि अलग लें।','स्थानिक तपासणी मॉडेलशिवाय चालते. विश्वसनीय उपकरणावरच जतन करा. एआय तपासणीत निवडलेला मजकूर सेवेला जातो. परवानगी व खाजगी माहिती तपासा. ग्राहकाची स्वतंत्र पुष्टी घ्या.')}</p>
  <a href="https://github.com/Sachin85469/BriefReady" target="_blank" rel="noreferrer">{tr('Contact the team via GitHub · public project only. Never post client data.','GitHub पर टीम से संपर्क करें। क्लाइंट का डेटा सार्वजनिक न करें।','GitHub वर संघाशी संपर्क साधा. ग्राहकाची माहिती प्रकाशित करू नका.')}</a>
 </div>
}
