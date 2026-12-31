import {useCooldown} from '../integration/cooldown';
import {useEffect,useState,useSyncExternalStore} from 'react';
import type {Source} from '../../contracts';
import type {LanguageCode} from '../i18n/translations';
import {maskContact,safePreview} from '../integration/reviewApi';
import {clientLink,collect,exchangeOrigin,loadLink,newOwner,ownerCode,parseOwner,parseViewer,publish,respond,revoke,type Owner} from '../integration/clientExchange';
import {sharing} from './shareLabels';
import '../../styles/editions.css';

const available=!!exchangeOrigin && !!globalThis.crypto?.subtle;
const date=(s:number,lang:LanguageCode)=>new Date(1000*s).toLocaleString(lang+'-IN');
type Status='error'|'missing'|'full'|'invalid'|'removed'|'unverified';
const failure=(e:unknown):Status=>e instanceof Error&&e.message==='404'?'missing':e instanceof Error&&e.message==='409'?'full':'error';
interface ShareState {
  record?: {owner:Owner;expires:number;body:string;answer?:string};
  staged?: {text:string;revision:number};
  busy?: boolean;
  status?: Status;
}

// Changing steps unmounts the panel. Keep the pending request, management
// code and undo state with this request only, outside project exports.
function createSession(){
  let state:ShareState={};
  const listeners=new Set<()=>void>();
  return {
    read:()=>state,
    subscribe(listener:()=>void){
      listeners.add(listener);
      return ()=>{listeners.delete(listener);};
    },
    update(changes:Partial<ShareState>){
      state={...state,...changes};
      listeners.forEach(listener=>listener());
    },
  };
}
const retained=new WeakMap<Source,ReturnType<typeof createSession>>();
function sessionFor(source:Source){
  let session=retained.get(source);
  if(!session){session=createSession();retained.set(source,session);}
  return session;
}

interface Props {
  source?:Source; text:string;lang:LanguageCode;clientLang:LanguageCode;revision:number;
  onStageReply?:(text:string)=>void;replyText:string;
}

export function ManageShare({lang}:{lang:LanguageCode}){
  return available?<SharePanel lang={lang} clientLang={lang} text="" revision={0} replyText=""/>:null;
}

export function SharePanel({source,text,lang,clientLang,revision,onStageReply,replyText}:Props){
  const t=sharing[lang];
  const retry=useCooldown('exchange',lang);
  const preview=maskContact(text);
  // A fresh browser can recover or revoke with the owner code alone. Never
  // stage an answer into whichever unrelated project happens to be open.
  const [management]=useState(createSession);
  const session=source?sessionFor(source):management;
  const {record,staged,busy,status}=useSyncExternalStore(session.subscribe,session.read);
  const answer=record?.answer;
  const [consent,setConsent]=useState(false);
  const [days,setDays]=useState<1|7>(1);
  const [code,setCode]=useState('');
  const [visible,reveal]=useState(false);
  const [copied,setCopied]=useState<'yes'|'no'|'link'|'manual'>();
  useEffect(()=>{reveal(false);setCopied(undefined);},[record?.owner.owner,record?.expires]);
  useEffect(()=>{
    if(!record?.expires)return;
    const timeout=window.setTimeout(()=>{
      if(session.read().record===record)session.update({status:'missing',record:{owner:record.owner,expires:0,body:''}});
    },Math.max(0,record.expires*1000-Date.now()));
    return ()=>window.clearTimeout(timeout);
  },[record,session]);
  async function copyLink(owner:Owner){
    try{await navigator.clipboard.writeText(clientLink(owner));setCopied('link');}
    catch{setCopied('manual');}
  }
  async function copyCode(owner:Owner){
    try{await navigator.clipboard.writeText(ownerCode(owner));setCopied('yes');}
    catch{setCopied('no');reveal(true);}
  }
  useEffect(()=>setConsent(false),[source,preview,clientLang,days,revision]);
  useEffect(()=>setCode(''),[source]);
  useEffect(()=>{
    if(staged&&(staged.text!==replyText||staged.revision!==revision))session.update({staged:undefined});
  },[session,staged,replyText,revision]);
  const ready=!!source&&!!preview.trim()&&safePreview(preview,32000);
  async function create(){
    if(!available||busy||!ready||!consent)return;
    session.update({busy:true,status:undefined});setConsent(false);setCode('');
    try{
      const owner=await newOwner();
      // Keep the owner capability even if the response is lost after creation.
      session.update({record:{owner,expires:0,body:preview}});
      const result=await publish(owner,preview,clientLang,days);
      session.update({record:{owner,expires:result.expires,body:preview}});
    }catch(e){
      if(e instanceof Error && e.message==='429')session.update({record:undefined,status:undefined});
      else if(failure(e)==='full')session.update({record:undefined,status:'full'});
      else session.update({status:session.read().record?'unverified':'error'});
    }
    finally{session.update({busy:false});}
  }
  async function check(owner:Owner|null){
    if (!owner){session.update({status:'invalid'});return;}
    if(busy)return;
    session.update({busy:true,status:undefined});setConsent(false);
    try{
      const [r,shared]=await Promise.all([collect(owner),loadLink(owner)]);
      session.update({record:{owner,expires:r.expires,body:shared.text,answer:r.answer}});
      setCode('');
    }catch(e){failed(e);}
    finally{session.update({busy:false});}
  }
  function failed(e:unknown){
    const status=failure(e);
    if(status==='missing'&&record){
      session.update({status,record:{owner:record.owner,expires:0,body:''}});
    }else session.update({status});
  }
  async function remove(){
    if(!record||busy||!window.confirm(t.confirm))return;
    session.update({busy:true});
    try{
      await revoke(record.owner);
      session.update({record:undefined,status:'removed'});setConsent(false);
    }catch(e){failed(e);}
    finally{session.update({busy:false});}
  }
  const canUndo=staged?.text===replyText&&staged.revision===revision;
  const recover=<>
    <label>{t.secret}<input type="password" disabled={busy} autoComplete="off" spellCheck={false} maxLength={131} value={code} onChange={e=>setCode(e.target.value)}/></label>
    <button type="button" className="btn btn-secondary" disabled={!!retry||!code||busy} onClick={()=>check(parseOwner(code))}>{t.load}</button>
  </>;
  return <details className="br-share ws-surface" onToggle={e=>{if(!e.currentTarget.open)setConsent(false);}}>
    <summary>{source?t.share:t.manage}</summary>
    {!available?<p>{t.disabled}</p>:<>
      <p>{t.info} <strong>{exchangeOrigin}</strong>. {t.limits}</p>
      {localNotice(lang)}
      {!record&&<>
        {ready?<><pre tabIndex={0}>{preview}</pre>
          <label>{t.days} <select disabled={busy} value={days} onChange={e=>setDays(e.target.value==='1'?1:7)}>
            <option value="1">{t.day}</option><option value="7">{t.week}</option>
          </select></label>
          <label className="br-check"><input type="checkbox" checked={consent} disabled={busy} onChange={e=>setConsent(e.target.checked)}/>{t.consent}</label>
          <div><button type="button" className="btn btn-primary" disabled={!!retry||!consent||busy} onClick={create}>{t.create}</button></div>
        </>:source?<p>{t.warning}</p>:null}
        {source?<details><summary>{t.manage}</summary>{recover}</details>:recover}
      </>}
      {record&&<>
        {record.expires>0&&<>
          <p>{t.expires} {date(record.expires,lang)}</p>
          {source&&record.body!==preview&&<p role="alert">{{
            en:'The shared snapshot differs from this draft. Check the project before using any reply. Changes here do not update the link.',
            hi:'साझा प्रति मौजूदा मसौदे से अलग है। जवाब इस्तेमाल करने से पहले प्रोजेक्ट जाँचें। बदलाव लिंक पर नहीं दिखेंगे।',
            mr:'शेअर केलेली प्रत या मसुद्यापेक्षा वेगळी आहे. उत्तर वापरण्याआधी प्रकल्प तपासा. बदल दुव्यावर दिसणार नाहीत.'
          }[lang]}</p>}
          <pre tabIndex={0}>{record.body}</pre>
          <label>{t.link}<input type="text" readOnly value={clientLink(record.owner)} onFocus={e=>e.target.select()}/></label>
          <button type="button" className="btn btn-secondary" onClick={()=>copyLink(record.owner)}>
            {{en:'Copy client link',hi:'ग्राहक लिंक कॉपी करें',mr:'ग्राहकाचा दुवा कॉपी करा'}[lang]}
          </button>
          {copied==='link'&&<p role="status">{{en:'Link copied. Nothing sent.',hi:'लिंक कॉपी हुआ। कुछ भेजा नहीं गया।',mr:'दुवा कॉपी केला. काहीही पाठवले नाही.'}[lang]}</p>}
          {copied==='manual'&&<p role="status">{{en:'Copy blocked. Select the client link above and copy it manually.',hi:'कॉपी नहीं हुआ। ऊपर का ग्राहक लिंक चुनकर कॉपी करें।',mr:'कॉपी झाले नाही. वरील ग्राहकाचा दुवा निवडून कॉपी करा.'}[lang]}</p>}
        </>}
        <label>{t.secret}<input type={visible?'text':'password'} readOnly autoComplete="off" value={ownerCode(record.owner)} onFocus={e=>e.target.select()}/></label>
        <div className="br-share-actions">
          <button type="button" className="btn btn-secondary" onClick={()=>copyCode(record.owner)}>
            {{en:'Copy private code',hi:'निजी कोड कॉपी करें',mr:'खासगी कोड कॉपी करा'}[lang]}
          </button>
          <button type="button" className="btn btn-secondary" onClick={()=>reveal(!visible)}>
            {visible?{en:'Hide code',hi:'कोड छिपाएँ',mr:'कोड लपवा'}[lang]:{en:'Show code',hi:'कोड दिखाएँ',mr:'कोड दाखवा'}[lang]}
          </button>
        </div>
        {(copied==='yes'||copied==='no')&&<p role="status">{copied==='yes'?
          {en:'Private code copied. Keep it separate from the client link.',hi:'निजी कोड कॉपी हुआ। इसे ग्राहक लिंक से अलग रखें।',mr:'खासगी कोड कॉपी केला. ग्राहकाच्या दुव्यापासून वेगळा ठेवा.'}[lang]:
          {en:'Copy blocked. Select and copy the code manually.',hi:'कॉपी नहीं हुआ। कोड चुनकर कॉपी करें।',mr:'कॉपी झाले नाही. कोड निवडून कॉपी करा.'}[lang]}</p>}
        <p>{t.save}</p>
        <div className="br-share-actions">
          <button type="button" className="btn btn-secondary" disabled={!!retry||busy} onClick={()=>check(record.owner)}>{t.refresh}</button>
          <button type="button" className="btn btn-secondary" disabled={!!retry||busy} onClick={remove}>{t.revoke}</button>
        </div>
        {answer?<><strong>{t.reply}</strong><pre tabIndex={0}>{answer}</pre>
          {source&&<p>{t.compare}</p>}
          {onStageReply&&!canUndo&&<div>
            {replyText&&<p>{t.prior}</p>}
            <button type="button" className="btn btn-secondary" disabled={!!replyText||busy} onClick={()=>{session.update({staged:{text:answer,revision}});onStageReply(answer);}}>{t.stage}</button>
          </div>}
        </>:record.expires>0&&!busy&&!status&&<p>{t.waiting}</p>}
      </>}
      {canUndo&&onStageReply&&<div>
        <p>{t.undoNote}</p>
        <button type="button" className="btn btn-secondary" onClick={()=>{onStageReply('');session.update({staged:undefined});}}>{t.undo}</button>
      </div>}
      {status==='missing'&&record&&<button type="button" className="btn btn-secondary" disabled={busy} onClick={()=>session.update({record:undefined,status:undefined})}>{t.retry}</button>}
      {retry&&<p className="retry-info" role="timer">{retry}</p>}
      {status&&!retry&&<p role="status">{t[status]}</p>}
      {busy&&<p role="status">{t.busy}</p>}
    </>}
  </details>;
}

function localNotice(lang:LanguageCode){
  if(!exchangeOrigin.startsWith('http://')&&!['localhost','127.0.0.1'].includes(location.hostname))return null;
  return <p className="edition-warning"><strong>{{
    en:'Local test only. Links work on this computer while both local services are running. Do not send them to clients.',
    hi:'केवल स्थानीय परीक्षण। दोनों सेवाएँ चालू होने पर लिंक इसी कंप्यूटर पर काम करेंगे। ग्राहकों को न भेजें।',
    mr:'फक्त स्थानिक चाचणी. दोन्ही सेवा सुरू असताना दुवे याच संगणकावर चालतील. ग्राहकांना पाठवू नका.'
  }[lang]}</strong></p>;
}

// No editor, storage, service request or automatic response on link open.
export function ClientLink(){
  const [lang,choose]=useState<LanguageCode>('en');
  const [data,setData]=useState<Awaited<ReturnType<typeof loadLink>>>();
  const [answer,setAnswer]=useState('');
  const [ok,setOk]=useState(false);
  const [busy,setBusy]=useState(false);
  const [status,setStatus]=useState<Status>();
  const [viewer]=useState(()=>parseViewer(location.hash.slice('#brief-review='.length)));
  const t=sharing[lang];
  const retry=useCooldown('exchange',lang);
  const expires=data?.expires;
  // A link may close while someone is composing an answer. Keep the user's
  // own wording selectable, but stop displaying a withdrawn snapshot.
  const closed=status==='missing'||status==='full';
  useEffect(()=>{
    if(!expires||status==='missing')return;
    function checkExpiry(){
      if(expires && Date.now()>=expires*1000){
        setStatus('missing');
        setOk(false);
      }
    }
    const timer=window.setTimeout(checkExpiry,Math.max(0,expires*1000-Date.now()));
    document.addEventListener('visibilitychange',checkExpiry);
    window.addEventListener('pageshow',checkExpiry);
    return ()=>{
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange',checkExpiry);
      window.removeEventListener('pageshow',checkExpiry);
    };
  },[expires,status]);
  useEffect(()=>{
    const reset=()=>location.reload();
    window.addEventListener('hashchange',reset);
    return ()=>window.removeEventListener('hashchange',reset);
  },[]);
  async function open(){
    if(!available||!viewer||busy)return;
    setBusy(true);setStatus(undefined);
    try{const r=await loadLink(viewer);setData(r);choose(r.language);}
    catch(e){setStatus(failure(e));}
    finally{setBusy(false);}
  }
  async function send(){
    if (!viewer||!ok||busy||!answer.trim()||!data||data.answered||closed)return;
    if(Date.now()>=data.expires*1000){setStatus('missing');setOk(false);return;}
    setBusy(true);setOk(false);setStatus(undefined);
    try{await respond(viewer,answer);setData({...data,answered:true});setAnswer('');}
    catch(e){setStatus(Date.now()>=data.expires*1000?'missing':failure(e));}
    finally{setBusy(false);}
  }
  return <main className="br-client ws-surface" lang={lang}>
    <label>BriefReady · {t.lang} <select value={lang} onChange={e=>choose(e.target.value as LanguageCode)}>
      <option value="en">English</option><option value="hi">हिंदी</option><option value="mr">मराठी</option>
    </select></label>
    <h1>{t.recipient}</h1>
    {!available?<p>{t.disabled}</p>:!viewer?<p role="alert">{t.missing}</p>:!data?<>
      <p>{t.readNotice} <strong>{exchangeOrigin}</strong>. {t.limits}</p>
      {localNotice(lang)}
      <button type="button" className="btn btn-primary" disabled={!!retry||busy} onClick={open}>{t.read}</button>
    </>:<>
      {status!=='missing'&&<>
        <p>{t.expires} {date(data.expires,lang)}</p>
        <pre>{data.text}</pre>
      </>}
      {data.answered?<p role="status">{t.sent}</p>:closed?(
        answer && !busy && <label>{{
          en:'Your draft is still here. Copy it before leaving this page.',
          hi:'आपका मसौदा यहीं है। पेज छोड़ने से पहले इसे कॉपी करें।',
          mr:'तुमचा मसुदा इथे आहे. हे पान सोडण्यापूर्वी तो कॉपी करा.'
        }[lang]}<textarea className="editor-input" readOnly value={answer} /></label>
      ):<>
        <p>{t.notice}</p>
        <label>{t.reply}<textarea className="editor-input" disabled={busy} maxLength={4000} value={answer} onChange={e=>{setAnswer(e.target.value);setOk(false);}}/></label>
        <label className="br-check"><input type="checkbox" disabled={busy} checked={ok} onChange={e=>setOk(e.target.checked)}/>{t.ack}</label>
        <button type="button" className="btn btn-primary" disabled={!!retry||!ok||!answer.trim()||busy} onClick={send}>{t.submit}</button>
      </>}
    </>}
    {retry&&<p className="retry-info" role="timer">{retry}</p>}
      {status&&!retry&&<p role="alert">{t[status]}</p>}
    {busy&&<p role="status">{t.busy}</p>}
  </main>;
}
