import {useEffect,useState} from 'react';
type Route='review'|'exchange';
const deadlines={review:0,exchange:0};
const listeners=new Set<()=>void>();

const MAX_COOLDOWN_MS = 300_000;

export function noteLimit(route:Route,response:Response){
  if(response.status!==429)return;
  const raw=response.headers?.get?.('Retry-After')?.trim();
  const now=Date.now();
  let delay=60_000;
  if(raw && /^\d+$/.test(raw)){
    delay=Number(raw)*1000;
  }else if(raw && /[A-Za-z]/.test(raw)){
    const parsed=Date.parse(raw);
    if(Number.isFinite(parsed)) delay=parsed-now;
  }
  const bounded=Number.isFinite(delay)?Math.min(MAX_COOLDOWN_MS,Math.max(1000,delay)):60_000;
  deadlines[route]=Math.max(deadlines[route],now+bounded);
  listeners.forEach(f=>f());
}
export function useCooldown(route:Route,lang:'en'|'hi'|'mr'){
  const [until,set]=useState(deadlines[route]);
  const [now,tick]=useState(Date.now);
  useEffect(()=>{
    const update=()=>{tick(Date.now());set(deadlines[route]);};
    listeners.add(update);
    window.addEventListener('pageshow',update);
    document.addEventListener('visibilitychange',update);
    update();
    return ()=>{
      listeners.delete(update);
      window.removeEventListener('pageshow',update);
      document.removeEventListener('visibilitychange',update);
    };
  },[route]);
  const seconds=Math.ceil((until-now)/1000);
  useEffect(()=>{
    if(until<=now)return;
    const current=Date.now();
    if(until<=current){tick(current);return;}
    const rem=until-current;
    const step=Math.min(1000,Math.max(50,rem-Math.max(0,(Math.ceil(rem/1000)-1)*1000)));
    const id=setTimeout(()=>tick(Date.now()),step);
    return ()=>clearTimeout(id);
  },[now,until]);
  if(seconds<=0)return '';
  return {en:'Request limit reached. Try again in '+seconds+'s.',
    hi:'अनुरोध सीमा पूरी हुई। '+seconds+' सेकंड बाद फिर कोशिश करें।',
    mr:'विनंती मर्यादा संपली. '+seconds+' सेकंदांनी पुन्हा प्रयत्न करा.'}[lang];
}
