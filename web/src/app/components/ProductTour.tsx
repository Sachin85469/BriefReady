import {createContext, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState,
  type ReactNode} from 'react';
import {createPortal} from 'react-dom';
import {ArrowLeft, ArrowRight, Check, Compass, Pause, Play, RotateCcw, X} from 'lucide-react';
import {useLanguage} from '../i18n';
import {WORKSPACE_EXTRA} from '../i18n/workspaceExtra';
import {BrandMark} from './BrandMark';
import {scrollBehavior} from '../hooks/useMotion';
import type {TeamAdapters} from '../integration/adapters';
import type {AppState} from '../state/reducer';
import {examples, tourStates} from '../tour/scenarios';
import {steps, tourCopy, type TourStep} from '../tour/steps';
import '../../styles/tour.css';

interface Start {element:HTMLButtonElement; example?:number; page?:Page}
const Launch = createContext<((start:Start)=>void)|null>(null);
export function useStartTour(){return useContext(Launch);}
type Page = TourStep['page'];
export interface TourScene {
  step:TourStep;
  state:AppState;
  jump:(page:Page)=>void;
}
type PlayerProps = {
  analysis:TeamAdapters['analysis'];
  renderScene:(scene:TourScene)=>ReactNode;
};

export function ProductTour() {
  const launch = useContext(Launch);
  const {language} = useLanguage();
  if (!launch) return null;
  return <button type="button" className="btn btn-sm tour-start"
    onClick={e=>launch({element:e.currentTarget})}><Compass size={17} aria-hidden/>{tourCopy[language].open}</button>;
}

// Park the editor's actual DOM while the example uses the same screens and IDs.
// Keeping the React tree mounted also preserves unfinished edits and AI previews.
export function TourHost({children,...props}: PlayerProps & {children:ReactNode}) {
  const [container] = useState(()=>document.createElement('div'));
  const [active,setActive] = useState<Start|null>(null);
  const origin = useRef<{element:HTMLButtonElement; x:number; y:number} | null>(null);
  const slot = useRef<HTMLDivElement>(null);
  useLayoutEffect(()=>{
    if (active) return;
    slot.current!.append(container);
    const saved = origin.current;
    if (saved) {
      origin.current = null;
      saved.element.focus({preventScroll:true});
      window.scrollTo({left:saved.x,top:saved.y,behavior:'instant'});
    }
  },[active,container]);

  return <>
    <Launch.Provider value={start=>{
      origin.current={element:start.element,x:window.scrollX,y:window.scrollY};
      setActive(start);
    }}>{createPortal(children,container)}</Launch.Provider>
    {active ? <TourPlayer {...props} start={active} close={()=>setActive(null)}/> : <div ref={slot}/>}
  </>;
}

const delay = 9200;
const chapters = steps.flatMap(({page},i) =>
  steps[i-1]?.page === page ? [] : [{page,first:i}]);

function TourPlayer({analysis,renderScene,close,start}:PlayerProps & {close:()=>void;start:Start}) {
  const {language,t:{workspace}} = useLanguage();
  const extra=WORKSPACE_EXTRA[language];
  const titles = {
    request:workspace.stepRequest,review:workspace.stepReview,brief:workspace.stepBrief,
    outputs:extra.stepOutputs,reply:extra.stepReply,privacy:extra.stepPrivacy,
    home:{en:'Examples & FAQ',hi:'उदाहरण और सवाल',mr:'उदाहरणे आणि प्रश्न'}[language],
  };
  const t=tourCopy[language];
  const list=examples[language];
  const [example,setExample]=useState(start.example??0);
  const [index,setIndex]=useState(()=>Math.max(0,steps.findIndex(s=>s.page===start.page)));
  const [playing,play]=useState(()=>scrollBehavior()==='smooth' && !document.hidden);
  const [detail,setDetail]=useState('');
  const view=useRef<HTMLDivElement>(null);
  const outline=useRef<HTMLElement>(null);
  const playButton=useRef<HTMLButtonElement>(null);
  const nextButton=useRef<HTMLButtonElement>(null);
  const sample=list[example]!;
  const states=useMemo(()=>tourStates(sample,analysis),[sample,analysis]);
  const step:TourStep=steps[index]!;
  const [heading,description]=t.tips[index]!;
  const last=index===steps.length-1;
  const go=(i:number)=>{
    play(false);
    setIndex(Math.max(0,Math.min(i,steps.length-1)));
  };
  const jump=(page:Page)=>go(steps.findIndex(s=>s.page===page));
  const forward=()=>last?close():go(index+1);

  // Only the highlighted stop and output tabs drive playback. The example
  // editor itself is inert, including file, AI, clipboard and sent controls.
  function destination(x:number,y:number) {
    const contains=(node:Element)=>{
      const r=node.getBoundingClientRect();
      return x>=r.left && x<=r.right && y>=r.top && y<=r.bottom;
    };
    const frame=view.current!;
    const tab=Array.from(frame.querySelectorAll('.output-tab')).find(contains);
    if (tab) return steps.findIndex(s=>'tab' in s && 'output-tab-'+s.tab===tab.id);
    const target=frame.querySelector('.tour-target');
    return target && contains(target) ? index+1 : -1;
  }

  useLayoutEffect(()=>{
    playButton.current?.focus({preventScroll:true});
    // A focused chapter disappears when a resize switches to compact controls.
    // Keep keyboard shortcuts in the guide instead of leaving focus on body.
    const nav=outline.current!;
    const resize=new ResizeObserver(()=>{
      if (!nav.getClientRects().length &&
        (document.activeElement===document.body || nav.contains(document.activeElement))) {
        playButton.current?.focus({preventScroll:true});
      }
    });
    resize.observe(nav);
    const stop=()=>play(false);
    document.addEventListener('visibilitychange',stop);
    return ()=>{resize.disconnect();document.removeEventListener('visibilitychange',stop);};
  },[]);
  useEffect(()=>{
    if (!playing || last) return;
    const id=window.setTimeout(()=>{
      if (index+1===steps.length-1) play(false);
      setIndex(index+1);
    },delay);
    return ()=>window.clearTimeout(id);
  },[index,playing,last,example]);

  useLayoutEffect(()=>{
    const viewport=view.current!;
    const scope=viewport.querySelector<HTMLDetailsElement>('details.scope-change');
    if (scope) scope.open=!!step.showScope;
    const target=viewport.querySelector<HTMLElement>(step.target);
    const active=viewport.querySelector<HTMLElement>('.stepper [aria-current="step"]');
    if (active?.parentElement?.parentElement) {
      const bar=active.parentElement.parentElement;
      bar.scrollLeft+=active.getBoundingClientRect().left-bar.getBoundingClientRect().left-(bar.clientWidth-active.offsetWidth)/2;
    }
    if (!target) {
      setDetail('');
      viewport.scrollTop=0;
      return;
    }
    const value=target instanceof HTMLTextAreaElement ? target.value :
      target.querySelector('textarea')?.value ?? target.innerText;
    setDetail(value?.replace(/\s+/g,' ').slice(0,550) ?? '');
    target.classList.add('tour-target');
    const center=(behavior:ScrollBehavior)=>{
      const rect=target.getBoundingClientRect();
      const bar=viewport.querySelector('.stepper-bar');
      const nav=bar && getComputedStyle(bar).position==='sticky' ? bar.getBoundingClientRect().height : 0;
      const space=viewport.clientHeight-nav;
      const offset=nav+Math.max(15,(space-rect.height)*0.4);
      const top=viewport.scrollTop+rect.top-viewport.getBoundingClientRect().top;
      // Keep request context visible if the entire highlighted control already fits.
      const fitsAtStart=step.page==='request' && top+rect.height+15<=viewport.clientHeight;
      viewport.scrollTo({top:fitsAtStart ? 0 : top-offset,behavior});
    };
    center(scrollBehavior());
    let currentWidth=viewport.clientWidth, currentHeight=viewport.clientHeight;
    const resize=new ResizeObserver(()=>{
      if (currentWidth===viewport.clientWidth && currentHeight===viewport.clientHeight) return;
      currentWidth=viewport.clientWidth;
      currentHeight=viewport.clientHeight;
      center('instant');
    });
    resize.observe(viewport);
    return ()=>{target.classList.remove('tour-target');resize.disconnect();};
  },[step,example]);

  return <div className="br-tour" role="region" aria-label={t.open} data-step={index+1}
    onKeyDown={e=>{
      if (e.key==='Escape') {e.preventDefault();close();return;}
      if (e.target instanceof HTMLSelectElement || e.altKey || e.ctrlKey || e.metaKey) return;
      if (e.key==='ArrowLeft'||e.key==='ArrowRight') {
        e.preventDefault();
        const nextIndex=index+(e.key==='ArrowLeft'?-1:1);
        go(nextIndex);
        if (nextIndex<=0 && e.target instanceof HTMLButtonElement && e.target.textContent===t.back) {
          nextButton.current?.focus();
        }
      }
      if (e.key===' ' && e.target===view.current) {
        e.preventDefault();play(v=>!v && !last);
      }
      if (e.key==='Tab') play(false);
    }}>
    <div className="tour-bar">
      <div className="tour-brand"><BrandMark/></div>
      <div className="tour-sample">
        <Compass size={21} aria-hidden/>
        <label><span>{t.sample}</span>
          <select aria-label={t.sample} value={example}
            onChange={e=>{setExample(Number(e.target.value));setIndex(0);}}>
            {list.map((item,i)=><option key={item.name} value={i}>{item.name}</option>)}
          </select>
        </label>
      </div>
      <span className="tour-preview-label">{t.preview}</span>
      <button type="button" className="btn btn-ghost btn-sm tour-skip" onClick={close}>{t.skip}</button>
      <button type="button" className="btn btn-sm tour-close" aria-label={t.close} onClick={close}><X size={19}/></button>
    </div>
    <div ref={view} className="tour-scene" role="region" tabIndex={0} aria-label={t.preview}
      onWheel={()=>play(false)} onTouchMove={()=>play(false)}
      onPointerMove={e=>{
        if (e.pointerType==='mouse') e.currentTarget.style.cursor=destination(e.clientX,e.clientY)>=0?'pointer':'';
      }}
      onClick={e=>{
        if ((e.target as HTMLElement).closest('.stepper')) return;
        const dest=destination(e.clientX,e.clientY);
        if (dest===steps.length) close();
        else if(dest>=0) go(dest);
        else play(false);
      }}>
      {renderScene({step,state:states[step.snapshot],jump})}
    </div>
    <section className="tour-coach" aria-labelledby="tour-heading">
      <progress aria-label={t.open} value={index+1} max={steps.length}/>
      <div className="tour-coach-inner">
        <div key={index} className="tour-copy">
          <h2 id="tour-heading"><span>{index+1} / {steps.length}<b>{titles[step.page]}</b></span> {heading}</h2>
          <p>{description}</p>
        </div>
        <span className="visually-hidden" aria-live="polite" aria-atomic="true">
          {index+1} / {steps.length}. {heading}. {description} {detail}
        </span>
        <nav ref={outline} className="tour-index" aria-label={t.open}>
          {chapters.map(({page,first},i)=>{
            const end=chapters[i+1]?.first ?? steps.length;
            return <button key={page} type="button" onClick={()=>go(first)}
              onFocus={()=>play(false)} aria-current={page===step.page?'step':undefined}>
              <span>{titles[page]}</span>
              <small>{first+1}{end>first+1 && '–'+end}</small>
            </button>;
          })}
        </nav>
        <div className="tour-controls">
          <select className="tour-jump" aria-label={t.jump} value={index}
            onFocus={()=>play(false)} onChange={e=>go(Number(e.target.value))}>
            {t.tips.map(([label],i)=><option key={i} value={i}>{i+1}. {label}</option>)}
          </select>
          <button type="button" data-tour="play" className="btn btn-sm tour-play" ref={playButton}
            onClick={()=>{if(last)setIndex(0);play(!playing);}}>
            {playing && <span className="tour-clock" key={index+'-'+example} aria-hidden style={{animationDuration:delay+'ms'}}/>}
            {last?<RotateCcw size={16}/>:playing?<Pause size={16}/>:<Play size={16}/>}
            {last?t.replay:playing?t.pause:t.play}
          </button>
          <button type="button" className="btn btn-sm btn-secondary" data-tour="back"
            disabled={index===0} onClick={()=>{if(index===1)nextButton.current?.focus();go(index-1);}}>
            <ArrowLeft size={16}/>{t.back}
          </button>
          <button type="button" className="btn btn-sm btn-primary" data-tour="next" ref={nextButton} onClick={forward}>
            {last?t.done:t.next}{last?<Check size={16}/>:<ArrowRight size={16}/>}
          </button>
        </div>
      </div>
    </section>
  </div>;
}
