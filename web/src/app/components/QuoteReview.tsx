import {ArrowRight, FileSearch, MessagesSquare} from 'lucide-react';
import {useLanguage} from '../i18n';
import type {Clause} from '../../contracts';
import type {AppState} from '../state/reducer';
import {quoteReview} from '../state/quoteReview';
import '../../styles/quoteReview.css';

const labels={
  en:{title:'What could change the quote?',note:'Open a row to check the original words. A source link shows where an item came from, not that the whole sentence was understood.',
    pending:'Your decision',client:'Client responsibilities',uncertain:'Needs clarification',gaps:'Unlinked passages',
    fee:'May affect cost',create:'Review this passage',reply:'Reply changes to review',unsaved:'Reply edited · compare again',resume:'Finish your open item first'},
  hi:{title:'कीमत किन बातों से बदल सकती है?',note:'मूल शब्द देखने के लिए पंक्ति खोलें। किसी बात का स्रोत मिलने का मतलब यह नहीं कि पूरा वाक्य समझ लिया गया है।',
    pending:'आपका फ़ैसला बाकी',client:'क्लाइंट की ज़िम्मेदारियाँ',uncertain:'स्पष्टीकरण चाहिए',gaps:'बिना लिंक के अंश',
    fee:'कीमत बदल सकती है',create:'अंश जाँचें',reply:'जवाब के बदलाव जाँचें',unsaved:'जवाब बदला है · फिर मिलाएँ',resume:'पहले खुली हुई बात पूरी करें'},
  mr:{title:'किंमत कशामुळे बदलू शकते?',note:'मूळ शब्द पाहण्यासाठी ओळ उघडा. एखाद्या मुद्द्याचा संदर्भ मिळाला तरी पूर्ण वाक्य समजले असे नाही.',
    pending:'तुमचा निर्णय बाकी',client:'ग्राहकाच्या जबाबदाऱ्या',uncertain:'स्पष्टीकरण हवे',gaps:'न जोडलेले उतारे',
    fee:'किंमत बदलू शकते',create:'उतारा तपासा',reply:'उत्तरातील बदल तपासा',unsaved:'उत्तर बदलले · पुन्हा तुलना करा',resume:'आधी उघडलेला मुद्दा पूर्ण करा'},
};

export function QuoteReview({state,jump,add,adding,reply}:{
  state:AppState; jump:(id:string)=>void; add:(c:Clause)=>void; adding:boolean; reply:()=>void;
}) {
  const {language,t}=useLanguage();
  const tx=labels[language];
  const data=quoteReview(state);
  if (!data) return null;
  const panels=(['gaps','uncertain','pending','client'] as const).filter(k=>data[k].length);
  const hasReply=data.changedReply || data.openChanges.length>0;
  if (!panels.length && !hasReply) return null;
  return <section className="br-risks" aria-labelledby="price-review">
    <h2 id="price-review"><FileSearch size={19} aria-hidden/>{tx.title}</h2>
    <p>{tx.note}</p>
    {hasReply && <button type="button" className="br-review-reply" onClick={reply}>
      <MessagesSquare size={18} aria-hidden/>
      {data.changedReply?tx.unsaved:tx.reply+' · '+data.openChanges.length}
      <ArrowRight size={16} aria-hidden/>
    </button>}
    {panels.map(k=><details key={k} className="br-risk-group" data-group={k}>
      <summary><strong>{tx[k]}</strong><span>{data[k].length}</span></summary>
      {k==='gaps' ? data.gaps.map(c=><button key={c.clauseId} type="button" onClick={()=>add(c)}>
        <span>“{c.text}”</span><b>{adding ? tx.resume : tx.create} →</b>
      </button>) : data[k].map(f=><button type="button" key={f.findingId} onClick={()=>jump(f.findingId)}>
        <span><strong>{Object.hasOwn(t.workspace.subjects,f.subject)?t.workspace.subjects[f.subject]:f.subject}</strong>
        {f.evidence[0] && <q>{f.evidence[0].quote}</q>}</span>
        {data.fee.has(f.findingId) && <b>{tx.fee}</b>}<ArrowRight size={16} aria-hidden/>
      </button>)}
    </details>)}
  </section>;
}
