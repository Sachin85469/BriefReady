import type { WorkspaceStep } from '../components/WorkspaceView';
import type { LanguageCode } from './translations';

interface GuideCopy {
  title: string;
  intro: string;
  start: string;
  dismiss: string;
  first: string;
  dirty: string;
  noSent: string;
  reviewed: string;
  steps: Record<WorkspaceStep, string>;
}

export const GUIDE: Record<LanguageCode, GuideCopy> = {
  en: {
    title: 'How to use BriefReady',
    intro: 'BriefReady turns a client’s message into a project scope before you quote. Decide what you’ll deliver and what to ask first.',
    start: 'Start with my request',
    dismiss: 'Dismiss introduction',
    first: 'Start in Request. Paste a client message or pick an example, then select Review request.',
    dirty: 'Your request has changed. Go back to Request and review the new wording before using this draft.',
    noSent: 'If you already sent a brief, check it in Outputs and mark that version as sent before comparing the reply.',
    reviewed: 'Open Review to return to your draft. If you change the message, review it again.',
    steps: {
      request: 'Paste the original message or choose an example. Select Review request to see what’s clear and what’s missing.',
      review: 'Check each quote and any AI suggestions. Accept only the work you’ll do. Client approval is separate. Then open Brief.',
      brief: 'Check your list of work and open questions. Return to Review for corrections or open Outputs to prepare your client message.',
      outputs: 'Choose a brief, checklist or questions. Check the preview, then compare a client response in Reply.',
      reply: 'Paste the client’s answer and save it for review. Use Scope Change Assistant to draft a response to changes. Nothing is sent. Return to Review to check the scope.',
      privacy: 'Save a project file to reopen later, or enable recovery for this tab. Private notes stay out of both backups.',
    },
  },
  hi: {
    title: 'BriefReady कैसे इस्तेमाल करें',
    intro: 'BriefReady क्लाइंट के संदेश से काम का दायरा तय करने में मदद करता है। कीमत बताने से पहले तय करें कि आप क्या देंगे और क्या पूछना है।',
    start: 'अपना अनुरोध लिखें',
    dismiss: 'परिचय बंद करें',
    first: 'अनुरोध से शुरू करें। क्लाइंट का संदेश पेस्ट करें या उदाहरण चुनें, फिर “अनुरोध देखें” दबाएँ।',
    dirty: 'अनुरोध बदल गया है। इस मसौदे का इस्तेमाल करने से पहले अनुरोध पर लौटकर नया संदेश जाँचें।',
    noSent: 'अगर आपने ब्रीफ़ भेज दिया है, तो जवाब की तुलना से पहले आउटपुट में उसी ब्रीफ़ को जाँचकर भेजा हुआ चिह्नित करें।',
    reviewed: 'मसौदा देखने के लिए समीक्षा खोलें। अगर संदेश बदलें, तो उसे दोबारा जाँचें।',
    steps: {
      request: 'मूल संदेश पेस्ट करें या उदाहरण चुनें। क्या स्पष्ट है और क्या छूटा है यह जानने के लिए “अनुरोध देखें” दबाएँ।',
      review: 'मूल शब्द और AI के सुझाव जाँचें। वही काम स्वीकार करें जो आप करेंगे। क्लाइंट की मंज़ूरी अलग है। फिर ब्रीफ़ खोलें।',
      brief: 'काम की सूची और बचे हुए सवाल जाँचें। बदलाव के लिए समीक्षा पर लौटें या क्लाइंट का संदेश तैयार करने के लिए आउटपुट खोलें।',
      outputs: 'ब्रीफ़, सूची या सवाल चुनें। प्रीव्यू जाँचें और क्लाइंट का उत्तर मिलने पर जवाब में तुलना करें।',
      reply: 'क्लाइंट का जवाब पेस्ट करके समीक्षा के लिए सहेजें। बदलावों की तुलना करें और दायरा बदलने पर उत्तर का मसौदा बनाएँ। कुछ अपने आप नहीं भेजा जाता। फिर समीक्षा करें।',
      privacy: 'बाद में खोलने के लिए प्रोजेक्ट फ़ाइल सहेजें या इस टैब में रिकवरी चालू करें। निजी नोट दोनों से बाहर रहते हैं।',
    },
  },
  mr: {
    title: 'BriefReady कसे वापरावे',
    intro: 'BriefReady क्लायंटच्या संदेशावरून कामाची व्याप्ती ठरवायला मदत करते. किंमत सांगण्याआधी काय द्यायचे आणि काय विचारायचे ते ठरवा.',
    start: 'माझी विनंती लिहा',
    dismiss: 'परिचय बंद करा',
    first: 'विनंतीपासून सुरुवात करा. क्लायंटचा संदेश पेस्ट करा किंवा उदाहरण निवडा आणि “विनंती तपासा” दाबा.',
    dirty: 'विनंती बदलली आहे. हा मसुदा वापरण्यापूर्वी विनंतीवर परत जाऊन नवीन संदेश तपासा.',
    noSent: 'ब्रीफ आधीच पाठवला असेल तर उत्तराची तुलना करण्यापूर्वी आउटपुटमध्ये तीच आवृत्ती तपासा आणि पाठवल्याची नोंद करा.',
    reviewed: 'मसुद्यासाठी तपासणी उघडा. संदेश बदलल्यास तो पुन्हा तपासा.',
    steps: {
      request: 'मूळ संदेश पेस्ट करा किंवा उदाहरण निवडा. काय स्पष्ट आहे आणि काय राहिले आहे ते पाहण्यासाठी “विनंती तपासा” दाबा.',
      review: 'मूळ मजकूर आणि AI च्या सूचना तपासा. तुम्ही करणार तेवढेच काम स्वीकारा. क्लायंटची मंजुरी वेगळी आहे. मग ब्रीफ उघडा.',
      brief: 'कामाची यादी आणि उरलेले प्रश्न तपासा. बदलांसाठी तपासणीवर परत जा किंवा क्लायंटचा संदेश तयार करण्यासाठी आउटपुट उघडा.',
      outputs: 'ब्रीफ, यादी किंवा प्रश्न निवडा. पूर्वावलोकन तपासा आणि क्लायंटचे उत्तर मिळाल्यावर उत्तर विभागात तुलना करा.',
      reply: 'क्लायंटचे उत्तर पेस्ट करून तपासणीसाठी जतन करा. बदल तपासा आणि व्याप्ती बदलल्यास उत्तराचा मसुदा तयार करा. काहीही आपोआप पाठवले जात नाही. पुन्हा तपासणी करा.',
      privacy: 'नंतर उघडण्यासाठी प्रोजेक्ट फाइल जतन करा किंवा या टॅबसाठी रिकव्हरी सुरू करा. खाजगी नोंदी दोन्हींतून वगळल्या जातात.',
    },
  },
};
