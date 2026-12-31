import { expect, it } from 'vitest';
import { analyzeRequest } from './extractors';
import { sourceLanguage } from './regional';
import { appReducer, createInitialState } from '../app/state/reducer';
import { formatBrief } from '../outputs/briefFormatter';
import { serializePublicProject, validateAndParseImport } from '../recovery/validator';
import { exampleText, regionalHighlights } from '../app/i18n/examples';
import { EXAMPLE_LIBRARY } from '../app/data/exampleLibrary';

it('keeps a precise accessibility standard once, with its qualifiers',()=>{
  const originalText='A website for the library. WCAG 2.2 AA is required. Add a contact form.';
  const a=analyzeRequest({sourceId:'local',sourceRevision:1,kind:'request',originalText});
  const items=a.findings.filter(f=>f.evidence.some(e=>e.quote.includes('WCAG')));
  expect(items).toHaveLength(1);
  expect(items[0]?.value).toContain('WCAG 2.2 AA');
  expect(a.findings.some(f=>f.subject==='Contact form')).toBe(true);
});

it.each([
 ['hi','हमें पाँच पेज की वेबसाइट चाहिए। संपर्क फ़ॉर्म जोड़ें। बजट ₹45,000 है। 30 जून तक तैयार करें। ऑनलाइन भुगतान नहीं चाहिए।'],
 ['mr','आम्हाला सहा पानांची वेबसाइट हवी आहे. संपर्क फॉर्म जोडा. बजेट ₹२५,००० आहे. १२ जुलैपर्यंत पूर्ण करा. सुरुवातीला लॉगिन नको.'],
 ['hi','8 पेज की वेबसाइट बनाइए, संपर्क फॉर्म जोड़ें, बजट 60000 रुपये है। 16 मार्च तक चाहिए। लॉगिन नहीं चाहिए।']
])('extracts supported %s work with exact evidence and reopens the draft', (lang,text)=>{
  expect(sourceLanguage(text)).toBe(lang);
  let s=appReducer(createInitialState(),{type:'SET_DRAFT_TEXT',text});
  s=appReducer(s,{type:'REVIEW_INPUT'});
  const analysis=analyzeRequest(s.project.activeRequest!);
  s=appReducer(s,{type:'APPLY_ANALYSIS_RESULT',...analysis});
  expect(analysis.findings.filter(f=>f.evidence.length).map(f=>f.field)).toEqual(expect.arrayContaining(['featureScope','budget','launchDate','launchScope']));
  expect(analysis.findings.some(f=>f.kind==='exclusion')).toBe(true);
  expect(formatBrief(s.project)).not.toMatch(/Not provided|Project Brief|Unverified|Missing/);
  for (const f of analysis.findings) for (const e of f.evidence) {
    expect(text.slice(e.start,e.end)).toBe(e.quote);
    expect(formatBrief(s.project)).toContain(e.quote);
  }
  const r=validateAndParseImport(serializePublicProject(s.project));
  expect(r.ok,r.error).toBe(true);
});

it.each(['hi','mr'] as const)('uses the normal parser for all %s examples',lang=>{
  for (const item of EXAMPLE_LIBRARY) {
    const originalText=exampleText(item,lang);
    const phrase=regionalHighlights[lang][item.id];
    if(phrase) expect(originalText).toContain(phrase);
    expect(sourceLanguage(originalText),item.id).toBe(lang);
    const a=analyzeRequest({sourceId:'local',sourceRevision:1,kind:'request',originalText});
    expect(a.findings.some(f=>f.evidence.length),item.id).toBe(true);
  }
});

it('does not confirm optional accessibility or assume conditional payment approval',()=>{
  for (const originalText of ['अगर समय हो तो भुगतान जोड़ें।','कदाचित स्क्रीन रीडर नंतर जोडू.']) {
    const a=analyzeRequest({sourceId:'local',sourceRevision:1,kind:'request',originalText});
    expect(a.findings[0]?.evidenceStatus).toBe('Unclear');
  }
});

it('keeps an exclusion separate when a preceding feature has its own verb',()=>{
  const originalText='संपर्क फॉर्म चाहिए और भुगतान नहीं चाहिए। बजट तय नहीं है।';
  const a=analyzeRequest({sourceId:'local',sourceRevision:1,kind:'request',originalText});
  expect(a.findings.find(f=>f.subject==='संपर्क फ़ॉर्म')?.evidenceStatus).toBe('Confirmed');
  expect(a.findings.find(f=>f.subject==='भुगतान')?.kind).toBe('exclusion');
  expect(a.findings.find(f=>f.field==='budget')?.evidenceStatus).toBe('Unclear');
  expect(a.findings.filter(f=>f.field==='budget')).toHaveLength(1);
});

it('does not give the client a second truncated image obligation from a following standard',()=>{
  const originalText='The client will supply photographs and the site must meet WCAG 2.1 AA.';
  const a=analyzeRequest({sourceId:'local',sourceRevision:1,kind:'request',originalText});
  const material=a.findings.filter(f=>f.field==='imageSupply');
  expect(material).toHaveLength(1);
  expect(material[0]?.evidence[0]?.quote).not.toContain('WCAG');
  expect(a.findings.find(f=>f.subject==='Accessibility')?.value).toContain('WCAG 2.1 AA');
});

it('handles precomposed Devanagari फ़, Marathi inflected चित्रांची, and ignores WCAG/24/7 as dates',()=>{
  const hi='हमें संपर्क \u095Eॉर्म चाहिए।';
  expect(analyzeRequest({sourceId:'h',sourceRevision:1,kind:'request',originalText:hi}).findings.some(f=>f.subject==='संपर्क फ़ॉर्म')).toBe(true);
  const mr='आम्हाला वेबसाइट हवी आहे. चित्रांची व्यवस्था तुम्ही कराल का?';
  expect(analyzeRequest({sourceId:'m',sourceRevision:1,kind:'request',originalText:mr}).findings.some(f=>f.field==='imageSupply')).toBe(true);
  const en='वेबसाइट चाहिए। WCAG 2.2 AA और 24/7 सपोर्ट।';
  expect(analyzeRequest({sourceId:'d',sourceRevision:1,kind:'request',originalText:en}).findings.some(f=>f.field==='launchDate' && f.evidenceStatus==='Confirmed')).toBe(false);
});
