import {ProductTour} from './ProductTour';
import { BookOpen, ChevronDown, X } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { useLanguage } from '../i18n';
import { GUIDE } from '../i18n/workflowGuide';
import { focusAndReveal } from '../hooks/useMotion';
import type { WorkspaceStep } from './WorkspaceView';
import '../../styles/guide.css';

const seenKey = 'briefready:guide-seen:v1';
let seenWithoutStorage = false;

function firstVisit() {
  try { return window.localStorage.getItem(seenKey) !== '1' && !seenWithoutStorage; }
  catch { return !seenWithoutStorage; }
}

interface GuideProps {
  children?: React.ReactNode;
  step: WorkspaceStep;
  steps: readonly {key: WorkspaceStep; label: string}[];
  onStep: (key: WorkspaceStep) => void;
  reviewed: boolean;
  changed: boolean;
  sent: boolean;
}

export function WorkflowGuide({step, steps, onStep, reviewed, changed, sent, children}: GuideProps) {
  const {language} = useLanguage();
  const copy = GUIDE[language];
  const [intro, showIntro] = useState(() => step === 'request' && !reviewed && firstVisit());
  const [open, setOpen] = useState(false);
  const help = useRef<HTMLButtonElement>(null);
  const panel = useId();

  useEffect(() => {
    if (!intro) return;
    // This preference never contains project data and does not enable tab recovery.
    try { window.localStorage.setItem(seenKey, '1'); }
    catch { seenWithoutStorage = true; }
  }, [intro]);

  useEffect(() => {
    if (step !== 'request' || reviewed) showIntro(false);
    setOpen(false);
  }, [step, reviewed]);

  function close() {
    setOpen(false);
    showIntro(false);
    focusAndReveal(help.current);
  }

  function go(key: WorkspaceStep) {
    showIntro(false);
    setOpen(false);
    onStep(key);
    if (step === key) {
      focusAndReveal(document.getElementById(key === 'request' ? 'client-request-input' : 'main-heading'));
    }
  }

  let hint = copy.steps[step];
  if (step === 'request' && reviewed && !changed) hint = copy.reviewed;
  if (step !== 'request' && step !== 'privacy') {
    if (!reviewed) hint = copy.first;
    else if (changed) hint = copy.dirty;
    else if (step === 'reply' && !sent) hint = copy.noSent + ' ' + hint;
  }

  return <div className="workflow-guide" onKeyDown={event => {
    if (event.key === 'Escape' && (open || intro)) {
      event.preventDefault();
      close();
    }
  }}>
    <div className="workflow-guide__bar">
      <button type="button" ref={help} className="btn btn-sm workflow-guide__toggle" aria-label={copy.title}
        aria-expanded={open} aria-controls={panel}
        onClick={() => {showIntro(false); setOpen(!open);}}>
        <BookOpen size={16} aria-hidden="true"/><span className="guide-full">{copy.title}</span>
        <span className="guide-short">{{en:'Guide',hi:'मदद',mr:'मदत'}[language]}</span>
        <ChevronDown size={15} aria-hidden="true"/>
      </button>
      <ProductTour/>
      <p>{intro || open ? copy.intro : hint}</p>
      {children}
      {intro && <div className="workflow-guide__intro">
        <button type="button" className="btn btn-sm btn-secondary" onClick={() => go('request')}>{copy.start}</button>
        <button type="button" className="btn btn-sm btn-ghost" aria-label={copy.dismiss} onClick={close}>
          <X size={16} aria-hidden="true"/>
        </button>
      </div>}
    </div>
    <ol id={panel} hidden={!open} className="workflow-guide__steps">
      {steps.map(s => <li key={s.key}>
        <button type="button" onClick={() => go(s.key)} aria-current={step === s.key ? 'step' : undefined}>
          <strong>{s.label}</strong><span>{copy.steps[s.key]}</span>
        </button>
      </li>)}
    </ol>
  </div>;
}
