import {createContext,useContext,useLayoutEffect,useState,type ReactNode} from 'react';

export type Mode='client'|'own';
export type Preferences={
  profile:{name:string;role:string;business:string;email:string;phone:string};
  mode:Mode; copyFormat:'plain'|'markdown'|'whatsapp'; clientLanguage:'auto'|'en'|'hi'|'mr';
  mask:boolean; includeOriginal:boolean; reduced:boolean; largeText:boolean;
};
export const defaults:Preferences={profile:{name:'',role:'',business:'',email:'',phone:''},mode:'client',
  copyFormat:'plain',clientLanguage:'auto',mask:true,includeOriginal:false,reduced:false,largeText:false};
const key='briefready:preferences:v1';
function loadPreferences(){
  try{
    const obj=JSON.parse(localStorage.getItem(key)??'null');
    if(!obj)return defaults;
    const prefs=structuredClone(defaults);
    for(const k of Object.keys(prefs.profile) as (keyof Preferences['profile'])[])
      if(typeof obj.profile?.[k]==='string')prefs.profile[k]=obj.profile[k].slice(0,150);
    if(obj.mode==='own')prefs.mode='own';
    if(['en','hi','mr'].includes(obj.clientLanguage))prefs.clientLanguage=obj.clientLanguage;
    if(['markdown','whatsapp'].includes(obj.copyFormat))prefs.copyFormat=obj.copyFormat;
    prefs.mask=obj.mask!==false;
    prefs.includeOriginal=obj.includeOriginal===true;
    prefs.reduced=obj.reduced===true;
    prefs.largeText=obj.largeText===true;
    return prefs;
  }catch{return defaults}
}
const Context=createContext({prefs:defaults, update:(_next:Partial<Preferences>,_remove=false):boolean=>false});
export const usePreferences=()=>useContext(Context);
export function PreferencesProvider({children,demo=false}:{children:ReactNode;demo?:boolean}){
  const parent=usePreferences();
  const [prefs,set]=useState(()=>demo?defaults:loadPreferences());
  useLayoutEffect(()=>{
    if(demo)return;
    document.documentElement.toggleAttribute('data-quiet',prefs.reduced);
    document.documentElement.toggleAttribute('data-large-reading',prefs.largeText);
    return ()=>{
      document.documentElement.removeAttribute('data-quiet');
      document.documentElement.removeAttribute('data-large-reading');
    };
  },[prefs.reduced,prefs.largeText,demo]);
  // Pass only the accessibility settings into the fictional tour.
  const visible=demo?{...defaults,reduced:parent.prefs.reduced,largeText:parent.prefs.largeText}:prefs;
  return <Context.Provider value={{prefs:visible,update:(patch,remove=false)=>{
    if(demo)return false;
    const next=remove?defaults:{...prefs,...patch};
    try{
      if(remove)localStorage.removeItem(key);
      else localStorage.setItem(key,JSON.stringify(next));
      set(next);return true;
    }catch{return false}
  }}}>{children}</Context.Provider>;
}
