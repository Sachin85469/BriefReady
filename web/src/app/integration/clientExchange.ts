import {noteLimit} from './cooldown';
import type {LanguageCode} from '../i18n/translations';

export function shareOrigin(raw?:string):string {
  try {
    if (!raw) return '';
    const u=new URL(raw);
    return u.origin===raw.replace(/\/$/,'')&&
      (u.protocol==='https:'||(u.protocol==='http:'&&['localhost','127.0.0.1'].includes(u.hostname))) ? u.origin : '';
  } catch {return '';}
}
export const exchangeOrigin=shareOrigin((import.meta as ImportMeta & {env?: Record<string,string>}).env?.VITE_SHARE_API_URL);
const encoder=new TextEncoder();
function base64(v:Uint8Array):string{
  let s='';
  for(let i=0;i<v.length;i+=4096)s+=String.fromCharCode(...v.subarray(i,i+4096));
  return btoa(s).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
}
function decode(v:string){
  return Uint8Array.from(atob(v.replaceAll('-','+').replaceAll('_','/')),c=>c.charCodeAt(0));
}
export type Viewer={id:string;key:string};
export interface Owner extends Viewer { owner:string }
export async function newOwner():Promise<Owner> {
  const random=()=>base64(crypto.getRandomValues(new Uint8Array(32)));
  const owner=random();
  const id=base64(new Uint8Array(await crypto.subtle.digest('SHA-256',encoder.encode(owner))));
  return {id,key:random(),owner};
}
const valid=(s:string|undefined):s is string=>!!s&&/^[A-Za-z0-9_-]{43}$/.test(s);
export function parseViewer(str:string):Viewer|null {
  const [id,key,...rest]=str.split('.');
  return valid(id)&&valid(key)&&!rest.length?{id,key}:null;
}
export function parseOwner(str:string):Owner|null{
  const [id,key,owner,...rest]=str.trim().split('.');
  return valid(id)&&valid(key)&&valid(owner)&&!rest.length?{id,key,owner}:null;
}
export const ownerCode=(v:Owner)=>[v.id,v.key,v.owner].join('.');
export const clientLink=(v:Viewer)=>location.origin+location.pathname+'#brief-review='+v.id+'.'+v.key;

// Encryption keys stay in link fragments or the owner's private management
// code. Distinct purpose + link ID bind each ciphertext to one link and role.
async function importKey(v:Viewer) {
  return crypto.subtle.importKey('raw',decode(v.key),{name:'AES-GCM'},false,['encrypt','decrypt']);
}
const aad=(id:string,kind:'preview'|'answer')=>encoder.encode('briefready/1/'+id+'/'+kind);
export async function seal(v:Viewer,kind:'preview'|'answer',text:string) {
  const iv=crypto.getRandomValues(new Uint8Array(12));
  const bytes=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:aad(v.id,kind)},await importKey(v),encoder.encode(text));
  const output=new Uint8Array(12+bytes.byteLength);
  output.set(iv);
  output.set(new Uint8Array(bytes),12);
  return base64(output);
}
export async function unseal(v:Viewer,kind:'preview'|'answer',data:string) {
  const bytes=decode(data);
  const plain=await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes.slice(0,12),additionalData:aad(v.id,kind)},await importKey(v),bytes.slice(12));
  return new TextDecoder('utf-8',{fatal:true}).decode(plain);
}

interface RelayResult { expires:number; payload:string; answered:boolean }
type Wire={action:'create';owner:string;days:number;payload:string} | {action:'collect'|'revoke';owner:string} | {action:'read'} | {action:'reply';payload:string};
async function exchange(id:string, params:Wire):Promise<RelayResult>{
  if(!exchangeOrigin)throw new Error('off');
  const controller=new AbortController();
  const timer=setTimeout(()=>controller.abort(),12000);
  try {
    const res=await fetch(exchangeOrigin+'/exchange',{method:'POST',credentials:'omit',cache:'no-store',
      redirect:'error',referrerPolicy:'no-referrer',headers:{'Content-Type':'application/json'},
      signal:controller.signal,body:JSON.stringify({id,...params})});
    noteLimit('exchange',res);
    if(!res.ok) throw new Error(String(res.status));
    const result=await res.json();
    if(!Number.isSafeInteger(result?.expires)||typeof result.payload!=='string'||typeof result.answered!=='boolean')throw new Error('invalid');
    return result;
  } finally {clearTimeout(timer);}
}
export async function publish(v:Owner,text:string,language:LanguageCode,days:1|7){
  const payload=await seal(v,'preview',JSON.stringify({text,language}));
  if(payload.length>150000)throw new Error('large');
  return exchange(v.id,{action:'create',payload,days,owner:v.owner});
}
export async function loadLink(v:Viewer) {
  const r=await exchange(v.id,{action:'read'});
  const data=JSON.parse(await unseal(v,'preview',r.payload));
  if(typeof data?.text!=='string'||!['hi','mr','en'].includes(data.language))throw new Error('invalid');
  return {text:data.text as string,language:data.language as LanguageCode,expires:r.expires,answered:r.answered};
}
export async function respond(v:Viewer,text:string) {
  return exchange(v.id,{action:'reply',payload:await seal(v,'answer',text)});
}
export async function collect(v:Owner) {
  const result=await exchange(v.id,{action:'collect',owner:v.owner});
  const answer=result.payload?await unseal(v,'answer',result.payload):'';
  if(answer.length>4000)throw new Error('large');
  return {answer,expires:result.expires};
}
export const revoke=(v:Owner)=>exchange(v.id,{action:'revoke',owner:v.owner});
