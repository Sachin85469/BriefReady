import {useState} from 'react';
import {ArrowRight, CornerDownRight} from 'lucide-react';
import {useLanguage} from '../i18n';
import {examples} from '../tour/scenarios';
import {useStartTour} from './ProductTour';
import '../../styles/quoteReview.css';

const copy={
  en:['Fictional reply','What if the client changes the brief?','Original request','Later reply','Compare this reply','Follow the change in a separate example. Your project stays untouched.'],
  hi:['काल्पनिक जवाब','अगर क्लाइंट काम बदल दे तो?','मूल अनुरोध','बाद का जवाब','जवाब की तुलना देखें','अलग उदाहरण में बदलाव देखें। आपका प्रोजेक्ट सुरक्षित रहेगा।'],
  mr:['काल्पनिक उत्तर','ग्राहकाने काम बदलले तर?','मूळ विनंती','नंतरचे उत्तर','उत्तराची तुलना पाहा','वेगळ्या उदाहरणात बदल पाहा. तुमचा प्रकल्प बदलणार नाही.'],
} as const;

export function ReplyExample() {
  const {language}=useLanguage();
  const start=useStartTour();
  const [choice,choose]=useState(0);
  if (!start) return null;
  const list=examples[language], example=list[choice]!;
  const [label,title,request,reply,action,hint]=copy[language];
  return <section className="br-case" aria-labelledby="reply-demo-title">
    <div className="container br-case-split">
      <div className="br-case-title">
        <span className="ed-eyebrow">{label}</span>
        <h2 className="ed-h2" id="reply-demo-title">{title}</h2>
        <div role="group" aria-label={label}>
          {list.map((item,i)=><button type="button" key={i} aria-pressed={i===choice}
            onClick={()=>choose(i)}>{item.name}</button>)}
        </div>
      </div>
      <div className="br-case-messages">
        <div aria-live="polite" aria-atomic="true">
          <div key={choice}>
            <strong>{request}</strong><p>{example.request}</p>
            <div className="br-case-reply"><CornerDownRight aria-hidden size={18}/>
              <strong>{reply}</strong><p>{example.reply}</p>
            </div>
          </div>
        </div>
        <button type="button" className="btn btn-primary" aria-describedby="reply-demo-note"
          onClick={e=>start({element:e.currentTarget, example:choice, page:'reply'})}>
          {action}<ArrowRight size={17} aria-hidden/>
        </button>
        <small id="reply-demo-note">{hint}</small>
      </div>
    </div>
  </section>;
}
