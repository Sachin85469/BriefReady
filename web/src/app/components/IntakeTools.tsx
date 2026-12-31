import {useEffect,useRef,useState} from 'react';
import {AudioLines, ChevronDown, FileText, Mic, ScanText, SlidersHorizontal} from 'lucide-react';
import {MAX_REQUEST_LENGTH} from '../../contracts';
import {useLanguage, LANGUAGE_OPTIONS} from '../i18n';
import {intakeCopy} from '../intake/copy';
import {focusAndReveal} from '../hooks/useMotion';
import {parseChat, selectedText, transcriptText, type ChatLine} from '../intake/messages';
import '../../styles/intake.css';

const types=['','website','app','design','content','marketing','other'] as const;
const inputs=[FileText,ScanText,AudioLines,Mic];
const fileTypes=['.txt,.srt,.vtt,text/plain','image/png,image/jpeg,image/webp','audio/*'];
const limits=[500_000,5_000_000,8_000_000];
type Phase='loading'|'listening'|'analysing';
type Mode='client'|'own';
interface IntakeProps {
  text:string; onChange:(value:string)=>void;
  mode:Mode; onModeChange:(mode:Mode)=>void;
  projectType:string; onProjectTypeChange:(type:typeof types[number])=>void;
  tour?:boolean;
  demoExpanded?:boolean;
}

export function IntakeTools({text,onChange,mode,onModeChange,projectType,onProjectTypeChange,tour,demoExpanded}:IntakeProps){
  const {language}=useLanguage();
  const t=intakeCopy[language];
  const typeIndex=Math.max(0,types.findIndex(v=>v===projectType));
  const [manuallyExpanded,expand]=useState(false);
  const expanded=tour ? !!demoExpanded : manuallyExpanded;
  const [method,choose]=useState<number|null>(null);
  const [sourceLanguage,setSourceLanguage]=useState(language);
  const [file,setFile]=useState<File|null>(null);
  const [raw,setRaw]=useState('');
  const [chat,messages]=useState<ChatLine[]>([]);
  const [selected,select]=useState(new Set<number>());
  // Keep the editor mounted while the user clears and rewrites a preview.
  const [draft,preview]=useState<string|null>(null);
  const [consent,agree]=useState(false);
  const [error,issue]=useState<'size'|'error'|'empty'|'denied'|null>(null);
  const [stage,progress]=useState<Phase|null>(null);
  const controller=useRef<AbortController|null>(null);
  const stop=useRef<(()=>void)|null>(null);
  const panel=useRef<HTMLDivElement>(null);
  const audio=method===2 || method===3;
  const useMic=method===3;
  const micAvailable=typeof navigator!=='undefined' && !!navigator.mediaDevices?.getUserMedia && typeof MediaRecorder!=='undefined';
  const nextText=(text ? text+'\n' : '')+(draft??'');
  const over=nextText.length>MAX_REQUEST_LENGTH;
  const senders=Array.from(new Set(chat.map(row=>row.sender)));
  const [attempt,keyFile]=useState(0);

  function cancel(){
    controller.current?.abort();
    controller.current=null;
    stop.current=null;
    progress(null);
    agree(false);
  }
  function clear(){
    cancel(); issue(null); messages([]);select(new Set());setRaw('');
    keyFile(n=>n+1);setFile(null);preview(null);
  }
  function changeMethod(index:number|null){
    if ((raw||draft||stage||file) && !window.confirm(t.discard)) return;
    clear(); choose(index);setSourceLanguage(language);
  }
  useEffect(()=>()=>controller.current?.abort(),[]);
  // A demonstration parks the editor DOM, without unmounting its React tree.
  // A recording must stop even if the user's work is temporarily parked.
  useEffect(()=>{
    if(!useMic || !stage)return;
    const onHidden=()=>{if(document.hidden || !panel.current?.isConnected)cancel();};
    const obs=new MutationObserver(onHidden);
    obs.observe(document.body,{childList:true,subtree:true});
    document.addEventListener('visibilitychange',onHidden);
    window.addEventListener('pagehide',cancel);
    return ()=>{
      obs.disconnect();
      document.removeEventListener('visibilitychange',onHidden);
      window.removeEventListener('pagehide',cancel);
    };
  },[stage,useMic]);

  function inspectText(value:string){
    if(!value.trim()){issue('empty');return;}
    const rows=parseChat(value);
    if(rows.length){messages(rows);resetVisible(40);}
    else preview(value);
  }
  async function run(){
    if (stage || tour || method===null || (audio && !consent))return;
    if(draft && !window.confirm(t.discard))return;
    cancel();
    const task=new AbortController();
    controller.current=task;
    const timeout=window.setTimeout(()=>{
      if (controller.current===task){cancel();issue('error');}
    },180000);
    progress(audio?'loading':'analysing');
    issue(null);preview(null); messages([]);select(new Set());
    try {
      if(method===0){
        const value=file ? await file.text() : raw;
        task.signal.throwIfAborted();
        if(value.includes('\0'))throw new Error();
        inspectText(file && /\.(?:vtt|srt)$/i.test(file.name) ? transcriptText(value) : value);
      }else if(method===1 && file){
        const {readImage}=await import('../intake/ocr');
        const result=await readImage(file,sourceLanguage,task.signal);
        task.signal.throwIfAborted();
        if(result)preview(result);
        else issue('empty');
      }else if(audio){
        const {transcribe}=await import('../intake/speech');
        let result='';
        task.signal.throwIfAborted();
        await transcribe(file,sourceLanguage,task.signal,{
          update:s=>{
            if(task.signal.aborted||!s)return;
            result=result?result+'\n'+s:s;preview(result);
          },progress,stopRef:stop,
        });
        if(!task.signal.aborted && !result)issue('empty');
      }
    } catch(e) {
      if(!task.signal.aborted){
        const denied=useMic && e instanceof DOMException && e.name==='NotAllowedError';
        issue(denied?'denied':e instanceof RangeError?'size':'error');
      }
    } finally {
      clearTimeout(timeout);
      if(controller.current===task)cancel();
    }
  }

  const [visible,resetVisible]=useState(40);
  return <div ref={panel} className="intake-tools" inert={tour}>
    <button type="button" className="intake-toggle" aria-expanded={expanded} onClick={()=>{
      if(expanded)cancel();
      expand(!expanded);
    }}>
      <SlidersHorizontal aria-hidden size={16}/><strong>{t.title}</strong>
      <span>{t[mode]} · {t.types[typeIndex]}</span>
      <ChevronDown aria-hidden size={17}/>
    </button>
    {expanded && <div className="intake-body">
      <div className="intake-flex">
        {(['client','own'] as const).map(option=><button key={option} type="button"
          aria-pressed={mode===option} onClick={()=>onModeChange(option)}>{t[option]}</button>)}
        <label>{t.type}<select value={types[typeIndex]} onChange={e=>onProjectTypeChange(types[e.target.selectedIndex]!)}>
          {types.map((key,i)=><option key={key} value={key}>{t.types[i]}</option>)}
        </select></label>
      </div>
      <p>{mode==='own'?t.ownTip:t.clientTip} {t.hints[typeIndex]}</p>
      <div className="intake-flex">
        {inputs.map((Icon,i)=><button type="button" key={i} aria-pressed={method===i}
          onClick={()=>changeMethod(method===i?null:i)}><Icon size={16} aria-hidden/>{t.imports[i]}</button>)}
      </div>
      {method!==null && <div className="intake-source">
        <p>{[t.chat,t.image,t.sound,t.mic][method]}</p>
        {method===0 && !file && <textarea aria-label={t.chat} dir="auto" rows={3} value={raw} disabled={!!stage}
          onChange={e=>{setRaw(e.target.value);issue(null);messages([]);}}/>}
        {method>0 && <label>{t.lang}<select disabled={!!stage} value={sourceLanguage}
          onChange={e=>setSourceLanguage(LANGUAGE_OPTIONS[e.target.selectedIndex]!.code)}>
          {LANGUAGE_OPTIONS.map(item=><option key={item.code} value={item.code}>{item.label}</option>)}
        </select></label>}
        {!useMic && !(method===0 && raw) && <label className="intake-file"><span>{t.file}</span>
          <input key={attempt} type="file" accept={fileTypes[method]} disabled={!!stage} onChange={e=>{
            const f=e.target.files?.[0];
            if(!f)return;
            if(draft && !window.confirm(t.discard)){e.target.value='';return;}
            clear();
            if(f.size>limits[method]!){issue('size');return;}
            if(!f.size){issue('empty');return;}
            setFile(f);
          }}/>
          {file && <span dir="auto">{file.name}</span>}
        </label>}
        {useMic && !micAvailable ? <p>{t.unsupported}</p> : <>
          {audio && <p>{t.cost}</p>}
          {audio && !stage && <label className="intake-check">
            <input type="checkbox" checked={consent} onChange={e=>agree(e.target.checked)}/>{t.consent}
          </label>}
          {stage && <strong role="status">{t[stage]}</strong>}
          <div className="intake-flex">
            {!stage && <button type="button" className="btn btn-secondary btn-sm"
              disabled={(audio&&!consent)||(!useMic&&!file&&!raw.trim())} onClick={()=>void run()}>
              {[t.parse,t.scan,t.run,t.start][method]}</button>}
            {stage==='listening' && <button type="button" className="btn btn-primary btn-sm" onClick={()=>stop.current?.()}>{t.stop}</button>}
            <button type="button" className="btn btn-ghost btn-sm" onClick={()=>stage ? cancel() : changeMethod(null)}>{t.cancel}</button>
          </div>
        </>}
        {error && <p role="alert">{t[error]}</p>}
        {!!chat.length && <div className="intake-source">
          <p>{t.choose}</p>
          <div className="intake-flex">
            <label>{t.all}<select value="" onChange={e=>select(new Set(chat.flatMap((row,i)=>row.sender===e.target.value?[i]:[])))}>
              <option value="" disabled>—</option>
              {senders.map(name=><option key={name} value={name}>{name}</option>)}
            </select></label>
            <button type="button" className="btn btn-ghost btn-sm" onClick={()=>select(new Set())}>{t.none}</button>
          </div>
          <div className="intake-chat">
            {chat.slice(0,visible).map((row,i)=><label className="intake-check" key={i}>
              <input type="checkbox" checked={selected.has(i)} onChange={()=>{
                const ids=new Set(selected);
                if(ids.has(i))ids.delete(i);else ids.add(i);select(ids);
              }}/>
              <span dir="auto"><b>{row.sender}</b> {row.text}</span>
            </label>)}
            {visible<chat.length && <button type="button" className="btn btn-secondary btn-sm" onClick={()=>resetVisible(v=>v+40)}>
              {{en:'Show more',hi:'और देखें',mr:'आणखी पहा'}[language]}</button>}
          </div>
          <button type="button" className="btn btn-secondary btn-sm" disabled={!selected.size} onClick={()=>{
            if(!draft||window.confirm(t.discard)){preview(selectedText(chat,selected)); messages([]);}
          }}>{t.use} · {selected.size}</button>
        </div>}
        {draft!==null && <div className="intake-source">
          <label>{t.preview}
            <textarea dir="auto" rows={4} value={draft} disabled={!!stage} onChange={e=>preview(e.target.value)}/>
          </label>
          <p>{t.warning}</p>
          {over && <p role="alert">{t.limit}</p>}
          <button type="button" className="btn btn-primary btn-sm" disabled={!!stage || over || !draft.trim()} onClick={()=>{
            if(tour)return;
            onChange(nextText);clear();choose(null);expand(false);
            focusAndReveal(document.getElementById('client-request-input'));
          }}>{text?t.append:t.apply}</button>
        </div>}
      </div>}
    </div>}
  </div>;
}
