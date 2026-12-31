import type { LanguageCode } from '../i18n/translations';
import type { TeamAdapters } from '../integration/adapters';
import { toQuestionDecisions } from '../integration/liveAdapters';
import { appReducer, createInitialState, type AppState } from '../state/reducer';
import { canAcceptDeliverableInUi, getDisputedIds } from '../state/selectors';

// Only the incoming messages are scripted. Findings, offsets, questions, previews
// and changes come from the same local adapters and reducer as the editor.
export const examples = {
  en: [
    {name:'Chess club', request:'We need a five-page website for our chess club. Include a contact form. No login at launch. We will supply the photos.',
      reply:'Please make it six pages. Include member login at launch.'},
    {name:'Pottery studio', request:'Build a three-page website for a pottery studio. Add a contact form. No login in the first release. Launch by 12 July.',
      reply:'We now need four pages. Please add login at launch for students.'},
  ],
  hi: [
    {name:'शतरंज क्लब', request:'हमारे शतरंज क्लब के लिए पाँच पेज की वेबसाइट चाहिए। संपर्क फ़ॉर्म जोड़ें। शुरुआत में लॉगिन नहीं चाहिए। हम तस्वीरें देंगे।',
      reply:'अब छह पेज चाहिए। शुरुआत से ही लॉगिन जोड़ें।'},
    {name:'कला स्टूडियो', request:'कला स्टूडियो के लिए तीन पेज की वेबसाइट बनाइए। संपर्क फ़ॉर्म जोड़ें। पहले चरण में लॉगिन नहीं चाहिए। १२ जुलाई तक तैयार करें।',
      reply:'अब चार पेज चाहिए। पहले चरण में लॉगिन भी जोड़ें।'},
  ],
  mr: [
    {name:'बुद्धिबळ क्लब', request:'आमच्या बुद्धिबळ क्लबसाठी पाच पानांची वेबसाइट हवी आहे. संपर्क फॉर्म जोडा. सुरुवातीला लॉगिन नको. फोटो आम्ही देऊ.',
      reply:'आता सहा पाने हवी आहेत. सुरुवातीपासून लॉगिन जोडा.'},
    {name:'कला स्टुडिओ', request:'कला स्टुडिओसाठी तीन पानांची वेबसाइट हवी आहे. संपर्क फॉर्म जोडा. सुरुवातीला लॉगिन नको. १२ जुलैपर्यंत पूर्ण करा.',
      reply:'आता चार पाने हवी आहेत. पहिल्या टप्प्यात लॉगिन जोडा.'},
  ],
} as const satisfies Record<LanguageCode, readonly {name:string; request:string; reply:string}[]>;

function reconcile(s:AppState, resetMode = false) {
  return appReducer(s,{type:'SYNC_QUESTION_DECISIONS', resetMode,
    decisions:toQuestionDecisions({...s.project, replyChanges:s.replyChanges})});
}

// A fresh, in-memory project per scenario. Back and replay show the exact earlier
// decision state, without touching tab recovery, the clipboard or a real project.
export function tourStates(example:{request:string;reply:string}, analysis:TeamAdapters['analysis']) {
  const start = appReducer(createInitialState(), {type:'NAVIGATE_VIEW',view:'workspace'});
  const request = appReducer(start, {type:'SET_DRAFT_TEXT',text:example.request});
  const captured = appReducer(request,{type:'REVIEW_INPUT'});
  const result = analysis.analyzeRequest(captured.project.activeRequest!);
  const review = reconcile(appReducer(captured,{type:'APPLY_ANALYSIS_RESULT',...result}),true);
  const disputed = getDisputedIds(review.project);
  const task = review.project.findings.find(f => f.field === 'featureScope' &&
    f.evidence.some(e => /contact|संपर्क/i.test(e.quote)) && !disputed.has(f.findingId) &&
    canAcceptDeliverableInUi(f,review.project.decisions[f.findingId]));
  const selected = task ? appReducer(review,{type:'SELECT_FINDING',findingId:task.findingId}) : review;
  const accepted = task ? reconcile(appReducer(selected,{
    type:'SET_FINDING_ACCEPTANCE',findingId:task.findingId,acceptState:'Accepted',
  })) : selected;
  const reply = appReducer(accepted,{type:'SET_REPLY_TEXT',text:example.reply});
  const diff = analysis.compareReply({sentSnapshot:null, currentProject:reply.project, reply:{
    kind:'reply',sourceId:reply.project.projectId+'-reply',sourceRevision:1,originalText:example.reply,
  }});
  const compared = reconcile(appReducer(reply,{type:'SUBMIT_REPLY',clauses:diff.clauses,
    changes:diff.changes,newFindings:diff.findings,openDecisions:diff.openDecisions,
    updatedFindings:diff.updatedFindings,invalidatedFindingIds:diff.invalidatedFindingIds}));
  return {request,review,selected,accepted,reply,compared};
}
