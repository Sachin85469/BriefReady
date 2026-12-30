import { describe, expect, it } from 'vitest';
import { analyzeRequest } from './extractors';
import { isAcceptanceEligible } from '../contracts';

const inputs: [string,RegExp,RegExp?][] = [
  ['Our book club wants a reading tracker and a public calendar.',/reading tracker/],
  ['Please produce a retirement video. Include subtitles but no music.',/subtitles/,/music/],
  ['Design a three-page brochure. Omit the rate card.',/three-page brochure/,/rate card/],
  ['We need a campaign dashboard with a spend tracker and a region selector.',/region selector/],
  ['Create a podcast trailer. No background score.',/podcast trailer/,/score/],
  ['Our union needs a safety handbook. No member directory.',/safety handbook/,/member directory/],
  ['Please translate this manual into Bengali. Do not add footnotes.',/translate this manual/i,/footnotes/],
  ['We would like a rainfall dashboard. Export weekly reports.',/rainfall dashboard/],
  ['Build an app with a bus tracker and a saved route list.',/bus tracker/],
  ['Please add a recycling calendar without a signup form.',/recycling calendar/],
  ['Prepare an investor presentation. No animations.',/investor presentation/,/animations/],
  ['We require a revision guide. Add a glossary and a diagram index.',/glossary/],
];

function run(originalText:string) {
  const result = analyzeRequest({sourceId:'dev', sourceRevision:2, kind:'request',originalText});
  for (const f of result.findings) {
    if (f.evidenceStatus === 'Missing') expect(f.evidence).toEqual([]);
    else expect(f.evidence.length).toBeGreaterThan(0);
    for (const e of f.evidence) {
      expect(originalText.slice(e.start,e.end)).toBe(e.quote);
      expect(e.sourceRevision).toBe(2);
    }
  }
  return result;
}

describe('Open wording development cases', () => {
  it.each(inputs)('finds requested work in %s', (input, inclusion, exclusion) => {
    const {findings} = run(input);
    const tasks = findings.filter(isAcceptanceEligible).map(f=>f.value).join(' ');
    expect(tasks).toMatch(inclusion);
    if (exclusion) {
      expect(tasks).not.toMatch(exclusion);
      expect(findings.filter(f=>f.kind==='exclusion').map(f=>f.value).join(' ')).toMatch(exclusion);
    }
    expect(findings.some(f=>f.subject==='Website build' || f.subject==='Website pages')).toBe(false);
  });
  it.each(['Delivery area is Nashik only','We ship only to Quito','Service radius: 35 km',
    'Services are limited to Leeds','Pickup within 20 miles','Available only in Zürich'])('area evidence for %s', phrase => {
    const {findings} = run(phrase + '.');
    expect(findings.find(f=>f.field==='serviceArea')).toMatchObject({kind:'constraint',evidenceStatus:'Confirmed'});
  });
  it.each(['The approver is undecided.', 'Who will approve this?', 'If the director will approve, proceed.'])(
    'will not invent a decision maker in %s', text => {
      expect(run(text).findings.some(f=>f.field==='approver' && f.evidenceStatus==='Confirmed')).toBe(false);
    });
  it.each(['Our manager will approve proofs by email', 'The shop owner will sign off', 'Approved by Lina'])(
    'preserves who and how for %s', phrase => {
      const f = run(phrase + '.').findings.find(x=>x.field==='approver');
      expect(f?.value).toBe(phrase);
      expect(f?.evidence[0]?.quote).toBe(phrase);
    });
  it.each(['We will provide all the photos.', 'I will supply all of my product shots.', 'Our team will send our own pictures.'])(
    'never gives client assets to the freelancer for %s', phrase => {
      const result = run(phrase);
      expect(result.findings.some(f=>f.owner==='client' && f.field==='imageSupply')).toBe(true);
      expect(result.findings.filter(isAcceptanceEligible)).toEqual([]);
    });
  it.each(['Please source photos if legal agrees.', 'Could you source stock photos?', 'Do not source product photos.',
    'We can provide all the photos. Please source photos.', 'Source images only if the fee is approved.'])(
    'keeps unclear sourcing outside acceptance for %s', phrase => {
      expect(run(phrase).findings.filter(isAcceptanceEligible)).toEqual([]);
    });
  it.each(['Only after approval, add payments.', 'Include a donation wall if the treasurer agrees.',
    'We need a kiosk, subject to budget approval.', 'Login only once legal confirms.'])(
    'keeps gated work out of the task candidates for %s', text=>{
      expect(run(text).findings.filter(isAcceptanceEligible)).toEqual([]);
    });
  it('keeps an imperative feature list even after a change of subject',()=>{
    const result = run('Our company needs an AI chatbot. It should answer FAQs, collect leads and book demos. No paid API.');
    expect(result.findings.filter(isAcceptanceEligible).map(f=>f.value)).toEqual(
      expect.arrayContaining(['AI chatbot','answer FAQs','collect leads','book demos']));
  });
  it('separates a payment method from an adjacent exclusion',()=>{
    const items = run('We need an app. No cash, only UPI payments.').findings;
    expect(items.filter(f=>f.kind==='exclusion').map(f=>f.subject)).toEqual(['Cash']);
    expect(items.some(f=>isAcceptanceEligible(f) && /UPI/.test(f.value))).toBe(true);
  });
  it('distinguishes known responsibility from quantity, licensing and timing',()=>{
    const result = run('Our bakery needs an online shop. Customers should pay by UPI. Please source the product photos, we have none yet. Delivery area is Nashik only. Don’t add a blog. The owner will approve everything by email.');
    expect(result.findings.filter(isAcceptanceEligible).map(f=>f.value)).toEqual(
      expect.arrayContaining(['online shop','Customers should pay by UPI','Please source the product photos']));
    expect(result.findings.some(f=>f.kind==='date' && f.evidenceStatus==='Confirmed')).toBe(false);
    expect(result.openDecisions.map(d=>d.field)).toEqual(expect.arrayContaining(['imageCount','licences','launchDate']));
    expect(result.openDecisions.some(d=>['images','approver'].includes(d.field))).toBe(false);
    expect(result.findings.some(f=>f.kind==='exclusion' && /blog/.test(f.value))).toBe(true);
  });
});
