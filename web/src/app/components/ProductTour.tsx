import { useId, useRef, useState, useLayoutEffect } from 'react';
import { Compass, X } from 'lucide-react';
import { useLanguage } from '../i18n';
import '../../styles/tour.css';

const copy = {
  en: {
    actions:['Take a tour','Back','Next','Skip','Close','Done'],
    steps:[
      ['Start with a message','Before you quote, turn a client’s words into an editable scope. Create a brief opens your workspace. Watch the demo, select a line to see its evidence, or try an example.'],
      ['Find your way','Use the menu to explore examples, privacy and FAQs. Change the interface language without rewriting your work. In the workspace, use the numbered tabs or open the guide to jump between steps.'],
      ['Request · paste or try','Paste one project or load an example. Review request checks it on this device. Save before replacing an existing project. Editing the text means you need to review again.'],
      ['Review · check the evidence','Select a point to find its exact quote. Accept what you intend to include, leave uncertain items open, or exclude work. Edit a detail, relink a quote or add a missed item. Your choices are not client approval.'],
      ['Optional AI · you choose','Local review works on its own. Check availability, inspect the masked preview and remove sensitive details. Only request AI if authorised. Check each suggestion before applying it.'],
      ['Brief · before you quote','Check deliverables, exclusions and open questions. Select a missing detail or conflict to revisit it. Ask the client to settle any decisions that affect cost or timing.'],
      ['Outputs · preview first','Choose a brief, message or checklist. Check the preview and copy it. Send it yourself outside BriefReady. Only mark a version sent after you actually share it.'],
      ['Reply · compare changes','Paste the reply and compare with the sent version, or use the draft for a preliminary check. Review each change. A scope change is a proposal until agreed separately.'],
      ['Privacy · keep your work','Enable tab recovery if you need it. Save a project file to keep your work beyond this tab. Open it to resume. Keep files private. Closing this tour leaves your draft untouched.']
    ]
  },
  hi:{
    actions:['उपयोग सीखें','पीछे','आगे','छोड़ें','बंद करें','पूरा हुआ'],
    steps:[
      ['संदेश से शुरुआत','कीमत बताने से पहले क्लाइंट के संदेश से काम का मसौदा बनाएँ। नया ब्रीफ़ खोलें, डेमो में पंक्ति चुनकर मूल शब्द देखें या कोई उदाहरण आज़माएँ।'],
      ['रास्ता खोजें','मेन्यू में उदाहरण, गोपनीयता और सामान्य सवाल हैं। भाषा बदलने से आपका काम नहीं बदलता। कार्यक्षेत्र में क्रमांक वाले टैब या मार्गदर्शिका से किसी भी चरण पर जाएँ।'],
      ['अनुरोध · संदेश चिपकाएँ','एक प्रोजेक्ट का संदेश चिपकाएँ या उदाहरण लें। समीक्षा इसी डिवाइस पर होती है। प्रोजेक्ट बदलने से पहले फ़ाइल सहेजें। बदलाव के बाद फिर जाँचें।'],
      ['समीक्षा · प्रमाण जाँचें','मूल शब्द देखने के लिए बिंदु चुनें। काम स्वीकारें, अनिश्चित बातें खुली रखें या बाहर करें। विवरण बदलें, सही उद्धरण जोड़ें या छूटी बात लिखें। आपकी पसंद क्लाइंट की मंज़ूरी नहीं है।'],
      ['वैकल्पिक एआई','स्थानीय समीक्षा अपने आप काम करती है। उपलब्धता और छिपाए गए अंश जाँचें। संवेदनशील जानकारी हटाएँ। अनुमति हो तभी अनुरोध करें। हर सुझाव जाँचकर ही लागू करें।'],
      ['ब्रीफ़ · कीमत से पहले','काम, बाहर रखी चीज़ें और सवाल जाँचें। अधूरी बात या विरोध चुनकर उसे दोबारा देखें। कीमत या समय बदलने वाली बातें क्लाइंट से पूछें।'],
      ['परिणाम · पहले देखें','ब्रीफ़, संदेश या सूची चुनें। जाँचकर कॉपी करें और खुद अलग से भेजें। सच में भेजने के बाद ही भेजा हुआ दर्ज करें।'],
      ['जवाब · बदलाव देखें','जवाब चिपकाकर भेजे गए संस्करण से तुलना करें। मसौदे से भी शुरुआती जाँच कर सकते हैं। हर बदलाव जाँचें। अलग से सहमति मिलने तक बदलाव केवल प्रस्ताव है।'],
      ['गोपनीयता · काम सहेजें','ज़रूरत हो तो टैब की बहाली चालू करें। बाद में काम जारी रखने के लिए प्रोजेक्ट फ़ाइल सहेजें और खोलें। फ़ाइल निजी रखें। यह मार्गदर्शिका बंद करने से मसौदा नहीं बदलेगा।']
    ]
  },
  mr:{
    actions:['वापर शिका','मागे','पुढे','वगळा','बंद करा','पूर्ण'],
    steps:[
      ['संदेशापासून सुरुवात','दर सांगण्यापूर्वी ग्राहकाच्या संदेशातून कामाचा मसुदा तयार करा. नवे ब्रीफ उघडा, प्रात्यक्षिकात ओळ निवडून मूळ शब्द पाहा किंवा उदाहरण वापरा.'],
      ['मार्ग शोधा','मेनूमध्ये उदाहरणे, गोपनीयता आणि प्रश्न आहेत. भाषा बदलल्याने तुमचे काम बदलत नाही. कार्यक्षेत्रात क्रमांकाचे टॅब किंवा मार्गदर्शक वापरा.'],
      ['विनंती · संदेश पेस्ट करा','एका प्रकल्पाचा संदेश पेस्ट करा किंवा उदाहरण घ्या. तपासणी याच उपकरणावर होते. प्रकल्प बदलण्यापूर्वी फाइल जतन करा. मजकूर बदलल्यावर पुन्हा तपासा.'],
      ['तपासणी · पुरावा पाहा','मूळ शब्द पाहण्यासाठी मुद्दा निवडा. काम स्वीकारा, अनिश्चित मुद्दे खुले ठेवा किंवा वगळा. तपशील बदला, योग्य उतारा जोडा किंवा राहिलेला मुद्दा लिहा. तुमचा निर्णय म्हणजे ग्राहकाची मंजुरी नाही.'],
      ['ऐच्छिक एआय','स्थानिक तपासणी स्वतंत्रपणे चालते. उपलब्धता आणि झाकलेला मजकूर पाहा. संवेदनशील माहिती काढा. परवानगी असेल तेव्हाच विनंती करा. प्रत्येक सूचना तपासून लागू करा.'],
      ['ब्रीफ · दर देण्यापूर्वी','काम, वगळलेल्या गोष्टी आणि प्रश्न पाहा. अपूर्ण मुद्दा किंवा विसंगती निवडून पुन्हा तपासा. दर किंवा वेळ बदलणारे मुद्दे ग्राहकाला विचारा.'],
      ['निकाल · आधी पाहा','ब्रीफ, संदेश किंवा यादी निवडा. तपासून प्रत घ्या आणि स्वतः वेगळी पाठवा. खरोखर पाठवल्यावरच पाठवल्याची नोंद करा.'],
      ['उत्तर · बदल पाहा','उत्तर पेस्ट करून पाठवलेल्या आवृत्तीशी तुलना करा. प्राथमिक तपासणीसाठी मसुदा वापरा. प्रत्येक बदल पाहा. स्वतंत्र संमती मिळेपर्यंत बदल हा प्रस्ताव आहे.'],
      ['गोपनीयता · काम जतन करा','हवे असल्यास टॅब पुनर्प्राप्ती सुरू करा. नंतर काम सुरू ठेवण्यासाठी प्रकल्प फाइल जतन करा आणि उघडा. ती खाजगी ठेवा. मार्गदर्शक बंद केल्याने मसुदा बदलत नाही.']
    ]
  }
} as const;

export function ProductTour() {
  const {language}=useLanguage();
  const {actions:[open,back,next,skip,close,done],steps}=copy[language];
  const [index,setIndex]=useState(0);
  const dialog=useRef<HTMLDialogElement>(null);
  const [opened,show]=useState(false);
  useLayoutEffect(()=>{if(opened) dialog.current?.showModal();},[opened]);
  const title=useId();
  const last=index===steps.length-1;
  const dismiss=()=>dialog.current?.close();
  const move=(by:number)=>setIndex(i=>Math.max(0,Math.min(steps.length-1,i+by)));
  return <>
    <button type="button" className="btn btn-sm tour-start" aria-haspopup="dialog"
      onClick={()=>{setIndex(0);show(true);}}><Compass size={17} aria-hidden/>{open}</button>
    {opened && <dialog onClose={()=>show(false)} className="br-tour" ref={dialog} aria-labelledby={title} onKeyDown={e=>{
      e.stopPropagation();
      if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();move(e.key==='ArrowLeft'?-1:1);}
    }}>
      <div className="tour-row"><strong>{open} · {index+1} / {steps.length}</strong>
        <button type="button" className="btn btn-ghost btn-sm" onClick={dismiss} aria-label={close}><X size={18} aria-hidden/></button>
      </div>
      <progress max={steps.length} value={index+1} aria-label={open}/>
      <section aria-live="polite" aria-atomic="true">
        <h2 id={title}>{steps[index]![0]}</h2><p key={index}>{steps[index]![1]}</p>
      </section>
      <div className="tour-row">
        <button type="button" className="btn btn-ghost btn-sm" onClick={dismiss}>{skip}</button>
        <button type="button" className="btn btn-secondary btn-sm" disabled={!index} onClick={()=>move(-1)}>{back}</button>
        <button type="button" className="btn btn-primary btn-sm" onClick={()=>last?dismiss():move(1)}>{last?done:next}</button>
      </div>
    </dialog>}
  </>;
}
