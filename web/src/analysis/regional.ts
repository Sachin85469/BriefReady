import type { Evidence, Finding, Source } from '../contracts';
import type { QuestionField } from '../questions/questionBank';
import type { RequestAnalysisResult } from './types';
import { ALLOWED_CHECKS } from './types';
import { indexSource } from './sourceIndex';

export type SourceLanguage = 'hi' | 'mr' | 'en';

// The editor locale is a preference, never evidence of the client's language.
export function sourceLanguage(text = ''): SourceLanguage {
  const script = text.match(/[\u0900-\u097F]/g)?.length ?? 0;
  if (script < 3 || script * 2 < (text.match(/[a-z]/ig)?.length ?? 0)) return 'en';
  return /आहे|आम्ह|आमच|पाहिजे|हवे|हवी|हवा|नको|नाही|करा(?![\u0900-\u097f])|बजेट|आणि|आमच्या|तुम्ही|द्यावे|मध्ये|साठी|पर्यंत|असावे|पानां|जोडा|ठेवा|बनवा|पेजची|पेजचे|सप्टेंबर|ऑगस्ट/.test(text) ? 'mr' : 'hi';
}

type Rule = [QuestionField, RegExp, string, string, Finding['kind']];
const rules: Rule[] = [
  ['launchScope',/(?:[०-९0-9]+|एक|दो|दोन|तीन|चार|पाँच|पांच|पाच|छह|छः|सहा|सात|आठ|नौ|नऊ|दस|दहा)[\s-]*(?:पेज|पृष्ठ|पान|pages?)/iu,'पृष्ठों की संख्या','पानांची संख्या','deliverable'],
  ['featureScope',/वेब\s*साइ(?:ट|ट्स)|वेबसाईट|संकेतस्थळ|website/i,'वेबसाइट','वेबसाइट','deliverable'],
  ['featureScope',/(?:संपर्क|सम्पर्क|कॉन्टॅक्ट|कॉन्टैक्ट|contact)\s*(?:(?:फ[़]?ॉ?|\u095Eॉ?)र्म|फार्म|form)/iu,'संपर्क फ़ॉर्म','संपर्क फॉर्म','deliverable'],
  ['featureScope',/(?:पेमेंट|भुगतान|देयक|payments?|checkout)/iu,'भुगतान','पेमेंट','deliverable'],
  ['accessTiming',/लॉ?ग[ -]?इन|लॉगिन|login|sign[ -]?in/i,'लॉगिन','लॉगिन','deliverable'],
  ['featureScope',/सुलभता|सुगम्यता|स्क्रीन रीडर|कीबोर्ड|WCAG|accessibility/i,'सुगम्यता','सुलभता','deliverable'],
  ['featureScope',/बुकिंग|आरक्षण|booking/i,'बुकिंग','आरक्षण','deliverable'],
  ['featureScope',/कैलेंडर|कॅलेंडर|दिनदर्शिका|calendar/i,'कैलेंडर','दिनदर्शिका','deliverable'],
  ['imageSupply',/फोटो|तस्वीर|छायाचित्र|चित्र(?:े|ां(?:ची|चे|चा|च्या))?|photos?|images?/i,'तस्वीरें','छायाचित्रे','asset'],
  ['copy',/मजकूर|सामग्री|कॉपी|content/i,'लिखित सामग्री','मजकूर','asset'],
  ['budget',/बजट|बजेट|खर्च|रुपये|₹|budget|INR/i,'बजट','बजेट','budget'],
  ['launchDate',/जनवरी|जानेवारी|फरवरी|फेब्रुवारी|मार्च|अप्रैल|एप्रिल|मई|मे महिना|जून|जुलाई|जुलै|अगस्त|ऑगस्ट|सितंबर|सितम्बर|सप्टेंबर|अक्टूबर|ऑक्टोबर|नवंबर|नोव्हेंबर|दिसंबर|डिसेंबर|तारीख|दिनांक|डेडलाइन|(?<![०-९\d])(?:[०-९\d]{1,2}\.[०-९\d]{1,2}\.[०-९\d]{2,4}|(?!24\/7(?![०-९\d]))[०-९\d]{1,4}[/-][०-९\d]{1,2}(?:[/-][०-९\d]{2,4})?)(?![०-९\d])|[०-९\d]+\s*(?:दिन|दिवस|सप्ताह|आठवड)|deadline/i,'समय सीमा','अंतिम मुदत','date'],
];
export const regionalCondition = /शायद|हो सकता|अगर|यदि|संभव|लगभग|तय नहीं|बाद में|के बाद|होने पर|मिलने पर|मंज़ूरी पर|मंजूरी पर|ठरलेले नाही|नक्की नाही|जर(?:\s|$)|असल्यास|मिळाल्यास|झाल्यास|कदाचित|नंतर|अंदाजे|सुमारे|किंवा|अथवा|[?？]/;
export const regionalNegative = /नको|नसावे|नाही|नहीं|बिना|मत (?:जोड़|रख)|हटाएँ|वगळा|न करें/;
export const regionalSupply = /(?:हम|हमारी टीम|मैं|आम्ही|आमची टीम|मी).{0,55}(?:देंगे|दूँगा|दूंगी|भेजेंगे|भेजूँ|देऊ|पाठवू|पुरवू|देईन|पाठवेन)/;
const sequence = /\s+(?:और|आणि|तथा|व|लेकिन|परंतु|पण)\s+/u;
function requirements(segment:string) {
  // Split independent predicates but retain coordinated negation, e.g. “लॉगिन और भुगतान नहीं चाहिए”.
  if (regionalCondition.test(segment)) return [segment];
  const parts = segment.split(sequence);
  if (!regionalNegative.test(segment)) return parts;
  if (parts.slice(0,-1).every(s=>/चाहिए|करें|जोड़ें|हवे|हवी|हवा|जोडा|आहे|नको|करा|देंगे|देऊ/.test(s))) return parts;
  return [segment];
}
const numeric = /[०-९\d]/;
export function regionalRequest(source: Source, locale: 'hi'|'mr', unsafe:(s:string)=>boolean): RequestAnalysisResult {
  const {clauses} = indexSource(source);
  const findings: Finding[] = [];
  const openDecisions: RequestAnalysisResult['openDecisions'][number][] = [];
  const unmatchedClauseIds:string[]=[];
  const mr = locale==='mr';
  const add = (field:QuestionField,subject:string,kind:Finding['kind'],e?:Evidence,weak=false) => {
    const previous = findings.find(f=>(f.subject===subject || field==='launchScope') && f.field===field && f.evidenceStatus==='Confirmed');
    const findingId='f-'+source.sourceId+'-r'+source.sourceRevision+'-'+(findings.length+1);
    const conflict = !!previous && (previous.kind!==kind || ['budget','launchDate','launchScope'].includes(field) && previous.value!==e?.quote);
    const row:Finding = {findingId,findingRevision:1,field,subject,kind,
      value:e?.quote ?? 'Not stated in request',unit:field==='launchScope'?'pages':null,
      owner:kind==='deliverable'&&!weak?'freelancer':kind==='asset' && regionalSupply.test(e?.quote??'')?'client':'unknown',
      evidence:e?[e]:[],condition:weak && e && regionalCondition.test(e.quote) ? e.quote : null,
      evidenceStatus:!e?'Missing':weak?'Unclear':'Confirmed',
      release:/पहले चरण|पहिल्या|लॉन्च/.test(e?.quote??'')?'launch':'unknown',priorSupportedValue:null};
    findings.push(row);
    if (row.evidenceStatus==='Confirmed' && !conflict) return;
    const ids = previous && conflict ? [previous.findingId,findingId] : [findingId];
    const suggestedQuestion = field==='budget' ? (mr?'कामासाठी किती बजेट ठरवले आहे?':'काम के लिए कितना बजट तय है?') :
      field==='launchDate' ? (mr?'काम कोणत्या तारखेपर्यंत पूर्ण करायचे आहे?':'काम किस तारीख तक पूरा करना है?') :
      field==='approver' ? (mr?'अंतिम मंजुरी कोण देणार?':'अंतिम मंज़ूरी कौन देगा?') :
      field==='licences' ? (mr?'चित्रे वापरण्याची परवानगी कोण घेणार?':'तस्वीरें इस्तेमाल करने की अनुमति कौन लेगा?') :
      mr?subject+' यासाठी नेमके काय अपेक्षित आहे?':subject+' के लिए आपकी सही अपेक्षा क्या है?';
    openDecisions.push({decisionId:'d-'+findingId,release:row.release,field,subject,affectedFindingIds:ids,
      affectedFindingRevisions:Object.fromEntries(ids.map(id=>[id,1])),sourceOrder:e?.start??null,
      hasConflict:conflict,possibleFeeChange:field==='budget'||field==='launchScope',suggestedQuestion});
  };
  for(const c of clauses) {
    const before=findings.length;
    if(!unsafe(c.text)) for(const match of c.text.matchAll(/(?:[^\n;।॥!?，,]|,(?=[०-९\d]{2,3}(?![०-९\d])))+/gu)){
      const segment=match[0];
      // A shared negation or condition remains attached to its whole group.
      const parts=requirements(segment);
      let cursor=0;
      for(const part of parts) {
        const start=c.start+match.index+segment.indexOf(part,cursor)+part.length-part.trimStart().length;
        cursor=segment.indexOf(part,cursor)+part.length;
        const quote=part.trim();
        if(!quote) continue;
        const hits=rules.filter(([,pattern])=>pattern.test(quote));
        if (hits.some(([field])=>field==='launchScope')) {
          const website=hits.findIndex(r=>r[2]==='वेबसाइट');
          if(website>=0) hits.splice(website,1);
        }
        const multiple=hits.filter(r=>r[4]==='deliverable').length>1;
        for(const [field,,hi,mar,type] of hits) {
          const subject=field==='launchScope' ? quote : mr?mar:hi;
          const neg=regionalNegative.test(quote);
          const conditional=regionalCondition.test(quote) || /[?？]$/.test(c.text) || /^(?:अगर|यदि|जर )/.test(c.text);
          const weak=conditional || (neg && (type!=='deliverable'||multiple)) ||
            (type==='deliverable' && (regionalSupply.test(quote) || /\b(?:if|unless|maybe)\b/i.test(quote))) ||
            (type==='budget'||type==='date')&&!numeric.test(quote) ||
            type==='asset' && !regionalSupply.test(quote);
          const evidence={sourceId:source.sourceId,sourceRevision:source.sourceRevision,clauseId:c.clauseId,start,end:start+quote.length,quote};
          if(source.originalText.slice(start,evidence.end)!==quote) continue;
          add(field,subject,neg&&!weak?'exclusion':type,evidence,weak);
        }
      }
    }
    if(before===findings.length) unmatchedClauseIds.push(c.clauseId);
  }
  for(const [field,hi,mar] of [['budget','बजट','बजेट'],['launchDate','समय सीमा','अंतिम मुदत'],
    ['approver','अंतिम मंज़ूरी','अंतिम मंजुरी'],['licences','तस्वीरों की अनुमति','चित्रांचे परवाने']] as const){
    if (!findings.length || findings.some(f=>f.field===field) || field==='licences' && !findings.some(f=>f.field==='imageSupply')) continue;
    add(field,mr?mar:hi,field==='budget'?'budget':field==='launchDate'?'date':'fact');
  }
  return {clauses, findings, openDecisions,unmatchedClauseIds,checksExecuted:[...ALLOWED_CHECKS]};
}
