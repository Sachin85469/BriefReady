import { describe, expect, it } from 'vitest';
import { analyzeRequest, buildExclusionItems } from './extractors';
import { isAcceptanceEligible } from '../contracts';

function run(originalText: string) {
  const result = analyzeRequest({sourceId:'client', sourceRevision:4, kind:'request', originalText});
  for (const item of result.findings) {
    if (item.evidenceStatus === 'Missing') expect(item.evidence).toEqual([]);
    else expect(item.evidence.length).toBeGreaterThan(0);
    for (const e of item.evidence) {
      expect(e.sourceRevision).toBe(4);
      expect(originalText.slice(e.start, e.end)).toBe(e.quote);
    }
  }
  return {...result, tasks:result.findings.filter(isAcceptanceEligible),
    gaps:result.findings.filter(f => f.evidenceStatus === 'Missing').map(f => f.field)};
}

describe('Domain, quantity and ownership boundaries', () => {
  it.each(['by 16 May','by May 16','on or before 2 August','no later than 25 March','before next Friday'])(
    'keeps the last requested deliverable and the date bound separate for %s', bound=>{
      const r=run('Please deliver four illustrations and three posters '+bound+'.');
      expect(r.tasks.map(f=>f.value)).toEqual(['four illustrations','three posters']);
      expect(r.findings.find(f=>f.field==='launchDate')?.evidence[0]?.quote).toBe(bound);
    });
  it.each([
    ['Send your estimate by 14 June.', 'by 14 June'],
    ['Our team will send the final copy by 18 July.', 'by 18 July'],
    ['Please send the first draft by next Friday.', 'by next Friday'],
    ['The initial proof is due by June 12.', 'by June 12'],
  ])('keeps intermediate deadlines visible without resolving the launch date for %s',(line,bound)=>{
    const r=run('Build a site with a public events calendar. '+line);
    expect(r.gaps).toContain('launchDate');
    expect(r.findings.some(f=>f.kind==='constraint'&&f.evidence.some(e=>e.quote.includes(bound)))).toBe(true);
    expect(r.tasks.some(f=>f.value.includes(bound))).toBe(false);
  });
  it('distinguishes an initial draft from a launch date within the same sentence',()=>{
    const r=run('Build a library website. We need the first draft by 12 May and go live by 30 June.');
    expect(r.findings.filter(f=>f.field==='launchDate').map(f=>f.value)).toEqual(['by 30 June']);
    expect(r.findings.some(f=>f.subject==='Draft deadline'&&f.evidence[0]?.quote.includes('by 12 May'))).toBe(true);
  });
  it('does not interpret a lower bound as an exclusion',()=>{
    const r=run('Deliver three posters no earlier than 25 March.');
    expect(r.findings.some(f=>f.kind==='exclusion')).toBe(false);
    expect(r.tasks.map(f=>f.value)).toEqual(['three posters']);
  });
  it('keeps a quote form as a deliverable with a real delivery date',()=>{
    const r=run('Please build a quote form by 14 September.');
    expect(r.tasks.map(f=>f.value)).toContain('quote form');
    expect(r.findings.some(f=>f.field==='launchDate'&&f.value==='by 14 September')).toBe(true);
  });
  it('keeps the boundary of an exclusion and recognizes first-person pending decisions', () => {
    const r = run("Create a website. No checkout until phase two. Our design studio will provide copy and photographs. We haven’t decided the budget yet. Deliver by 1 July.");
    expect(r.findings.find(f=>f.kind==='exclusion')?.value).toContain('until phase two');
    expect(r.findings.find(f=>f.field==='budget')?.evidenceStatus).toBe('Unclear');
    expect(r.gaps).not.toContain('images');
    expect(r.gaps).not.toContain('copy');
    expect(r.findings.find(f=>f.field==='launchDate')?.evidence[0]?.quote).toBe('by 1 July');
  });
  it('keeps mixed client inputs separate from permissions and exclusions', () => {
    const r = run('Please build a multilingual website for a community garden. Include an event calendar and volunteer signup form, but no online payments. We will provide the copy and photos. We need it by 30 June and have a budget of ₹45,000.');
    expect(r.findings.filter(f=>f.owner==='client').map(f=>f.field)).toEqual(expect.arrayContaining(['copy','imageSupply']));
    expect(r.tasks.some(f=>/multilingual website/i.test(f.value))).toBe(true);
    expect(r.findings.some(f=>f.kind==='exclusion' && /payment/i.test(f.value))).toBe(true);
    expect(r.gaps).toContain('licences');
    expect(r.gaps).not.toContain('images');
    expect(r.gaps).not.toContain('copy');
  });

  it('keeps the release, upper bound, unresolved amount and disputed instruction', () => {
    const r = run('Please build a five-page website for a local chess club. We need member login, but please do not include login in the first release. Provide English and Hindi versions. Our team will supply photographs. Launch no later than 1 September; budget is not decided yet.');
    expect(r.findings.find(f=>f.field==='launchScope')?.evidence[0]?.quote).toBe('five-page');
    expect(r.findings.find(f=>f.kind==='exclusion')?.release).toBe('launch');
    expect(r.openDecisions.some(d=>d.field==='accessTiming' && d.hasConflict)).toBe(true);
    expect(r.findings.find(f=>f.field==='launchDate')?.evidence[0]?.quote).toBe('no later than 1 September');
    expect(r.findings.find(f=>f.field==='budget')).toMatchObject({evidenceStatus:'Unclear',value:'budget is not decided yet'});
    expect(r.gaps).not.toContain('images');
    expect(r.gaps).toContain('licences');
  });

  it('handles different materials and a conditional offer without assuming licence rights', () => {
    const r = run('Create a portfolio website. I will share the text and pictures. Launch no earlier than 17 April. Budget TBD.');
    expect(r.gaps).not.toContain('images');
    expect(r.gaps).toContain('licences');
    expect(r.findings.find(f=>f.field==='launchDate')?.value).toBe('no earlier than 17 April');
    expect(r.findings.find(f=>f.field==='budget')?.evidenceStatus).toBe('Unclear');
    const conditional = run('Create a website. We can send photographs if our sponsor agrees.');
    expect(conditional.findings.some(f=>f.field==='imageSupply' && f.evidenceStatus==='Confirmed')).toBe(false);
  });
  it('isolates a tentative fee and a proposed date from a fixed scope', () => {
    const r = run("I'd like 6 illustrations, budget maybe $500. Can you finish by May 4?");
    expect(r.tasks.map(f=>f.value)).toContain('6 illustrations');
    for (const field of ['budget','launchDate']) {
      expect(r.findings.find(f=>f.field===field)?.evidenceStatus).toBe('Unclear');
      expect(r.openDecisions.some(d=>d.field===field)).toBe(true);
    }
  });
  it('separates a flexible deadline and later work from a firm first deliverable', () => {
    const r = run('Deliver a 60-second video by Friday, ideally.');
    expect(r.tasks.map(f=>f.value)).toContain('60-second video');
    expect(r.findings.find(f=>f.field==='launchDate')?.evidenceStatus).toBe('Unclear');
    const site = run('I need five pages for launch, but we may need three more later.');
    expect(site.tasks.find(f=>f.field==='launchScope')?.value).toBe('5 pages');
    expect(site.tasks.find(f=>f.field==='launchScope')?.release).toBe('launch');
  });

  it.each([
    ['No login, but customers must sign in to track orders.', 'accessTiming'],
    ['No login required at launch. Visitors have to sign in before paying.', 'accessTiming'],
    ['Login should be mandatory and there should be no login.', 'accessTiming'],
    ['No online payments but support Stripe.', 'featureScope'],
  ])('quotes each side of the contradiction in %s', (text, field) => {
    const r = run(text);
    const decision = r.openDecisions.find(d => d.field === field && d.hasConflict);
    const pair = r.findings.filter(f => decision?.affectedFindingIds.includes(f.findingId));
    expect(pair.map(f => f.kind).sort()).toEqual(['deliverable', 'exclusion']);
    expect(new Set(pair.map(f => f.evidence[0]?.quote)).size).toBe(2);
  });

  it.each(['No login or user accounts.', 'No login at launch, but add user accounts later.'])(
    'does not turn separate releases or a negative list into a conflict in %s', text => {
      const r = run(text);
      expect(r.openDecisions.some(d => d.hasConflict)).toBe(false);
      expect(r.tasks).toHaveLength(0);
    });

  it('ties the client question to the conditional feature for web projects too', () => {
    const r = run('Build a clinic website. Include WhatsApp reminders only if patients opt in.');
    expect(r.findings.find(f => f.subject === 'WhatsApp reminders')?.evidenceStatus).toBe('Unclear');
    expect(r.openDecisions.find(d => d.subject === 'WhatsApp reminders')?.suggestedQuestion)
      .toContain('WhatsApp reminders');
  });

  it('keeps concrete work separate from a conditional follow-up', () => {
    const r = run('We need five pages and a contact form, with online payments if the budget allows.');
    expect(r.tasks.map(f => f.evidence[0]?.quote)).toEqual(expect.arrayContaining(['five pages', 'contact form']));
    expect(r.findings.find(f => f.subject === 'Payments')?.evidenceStatus).toBe('Unclear');
    for (const request of ['If approved, we need five pages.', 'Build five pages but only if approved.']) {
      expect(run(request).findings.find(f => f.unit === 'pages')?.evidenceStatus).toBe('Unclear');
    }
  });

  it.each(['Design 6 posters and about 2 banners for my store.',
    'Print 50 menus for our shop.', 'Make a logo for the online shop.',
    'Edit an interview recorded at the bike shop.'])('does not invent website work for %s', text => {
    const r = run(text);
    expect(r.tasks.length).toBeGreaterThan(0);
    expect(r.findings.some(f => f.field === 'website' || /^Site purpose/.test(f.subject))).toBe(false);
    expect(r.gaps).not.toContain('hosting');
  });

  it('retains digital work, quantified audiences and separate exclusions', () => {
    const r = run('Build a booking website for 2 clinics. Allow guest appointments. No user accounts.');
    expect(r.tasks.some(f => f.field === 'website')).toBe(true);
    expect(r.findings.find(f => f.field === 'purpose')?.value).toBe('for 2 clinics');
    expect(r.findings.find(f => f.field === 'accessTiming')?.kind).toBe('exclusion');
    expect(r.gaps).toContain('hosting');
  });

  it.each([['Create around 20 posters and 2 banners.', '2 banners'],
    ['Design about six stickers, four images and a leaflet.', 'four images'],
    ['Create 3 signs plus 5 custom shots.', '5 custom shots']])(
    'keeps the coordinated item in %s', (text, expected) => {
      const r = run(text);
      expect(r.tasks.filter(f => f.evidence[0]?.quote === expected)).toHaveLength(1);
      expect(r.tasks.some(f => /around|about/.test(f.value))).toBe(false);
    });

  it('does not duplicate a quantified image already recognized by the asset parser', () => {
    expect(run('Please find two banner images.').tasks).toHaveLength(1);
  });

  it.each(['We will supply the raw footage.', 'I will provide the music.',
    'Our team will send the pronunciation guide and draft script.', 'We’ll upload the sensor readings.'])(
    'preserves client evidence for %s', text => {
      const r = run('Produce a case study. ' + text);
      expect(r.findings.find(f => f.kind === 'asset' && f.owner === 'client')?.evidence[0]?.quote)
        .toBe(text.slice(0,-1));
      expect(r.tasks.map(f=>f.value)).toEqual(['case study']);
    });

  it('does not confirm tentative offers or invent commitments from a refusal', () => {
    const r = run('We can send the voice tracks. We will not provide a score.');
    expect(r.findings.find(f => f.owner==='client')?.evidenceStatus).toBe('Unclear');
    expect(r.findings.some(f => f.owner==='client' && f.value.includes('score'))).toBe(false);
    expect(r.tasks).toHaveLength(0);
  });

  it.each(['Translate our guide from French to English. Exclude the appendix. We need 2 review rounds.',
    'Restore the damaged mosaics.', 'Digitize our family archive.'])(
    'asks for missing decisions independently of a job noun list in %s', text => {
      const r = run(text + ' The cap is $900.');
      expect(r.gaps).toEqual(expect.arrayContaining(['launchDate','approver']));
      expect(r.gaps).not.toContain('budget');
      expect(r.openDecisions.find(d=>d.field==='launchDate')?.suggestedQuestion).toMatch(/delivered/);
    });

  it('leaves an explicit count alone when only the deadline is preferred', () => {
    const r = run('We need three illustrations, ideally by Friday.');
    expect(r.tasks.map(t=>t.value)).toContain('three illustrations');
    expect(r.findings.find(f=>f.kind==='date')?.evidenceStatus).toBe('Unclear');
  });

  it('preserves an approximate quantity and time as distinct quotes', () => {
    const r = run('Please make 10 or so posters in about two weeks.');
    expect(r.findings.filter(f=>f.evidenceStatus==='Unclear').map(f=>f.evidence[0]?.quote))
      .toEqual(expect.arrayContaining(['10 or so posters','about two weeks']));
  });

  it.each(['We no longer need a booking form.', 'The booking form is no longer needed.', 'We want to cancel the booking form.'])(
    'identifies the cancelled item in %s', text => {
      expect(buildExclusionItems(text).map(i=>i.subject)).toEqual(['Booking form']);
      expect(run(text).tasks).toHaveLength(0);
    });

  it('keeps give or take whole without splitting junk deliverables', () => {
    const r = run('Make 20 posters, give or take.');
    expect(r.findings.some(f => /^(?:give|take)$/i.test(f.subject))).toBe(false);
    expect(r.findings.some(f => f.evidenceStatus === 'Unclear' && /20 posters/i.test(f.value))).toBe(true);
    expect(r.gaps).toEqual(expect.arrayContaining(['launchDate', 'budget', 'approver']));
  });

  it('catches trailing ideally before launch and generates gaps for approximate-only briefs and new trade verbs', () => {
    const trailing = run('Deliver 5 posters by 12 March, ideally before launch.');
    expect(trailing.findings.find(f => f.kind === 'date')?.evidenceStatus).toBe('Unclear');
    expect(trailing.findings.some(f => /before launch/i.test(f.subject))).toBe(false);
    const approx = run('Create around 20 posters and about 2 banners.');
    expect(approx.gaps).toEqual(expect.arrayContaining(['launchDate', 'budget', 'approver']));
    expect(approx.findings.some(f => f.field === 'imageCount' && /2 banners/i.test(f.value))).toBe(true);
    for (const req of ['Plan a corporate conference event.', 'Photograph our annual dinner.', 'Retouch 15 portraits.']) {
      expect(run(req).openDecisions.length).toBeGreaterThan(0);
    }
    const mixedAssets = run('Produce a video. We will supply the raw footage and license keys.');
    expect(mixedAssets.findings.some(f => f.kind === 'asset' && f.owner === 'client' && /raw footage/i.test(f.value))).toBe(true);
    expect(mixedAssets.findings.some(f => f.kind === 'asset' && /license keys/i.test(f.value))).toBe(false);
    expect(mixedAssets.findings.some(f => f.field === 'licences')).toBe(false);
  });
});
