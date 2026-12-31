// Only target local Vite. Optional review tests intercept HTTP with a labelled fixture.
// Run with npm run test:browser while the local API and development server are running.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright';

const home = 'http://127.0.0.1:5173';
const api = 'http://127.0.0.1:8000';
const browser = await chromium.launch({channel: process.env.BRIEFREADY_BROWSER || 'chrome', headless:true});
const marker = 'PRIVATE-SYNTHETIC-MARKER';
const sample = 'We need a modern site quickly. Maybe add payments later. We have some photos. Can you handle images? No login for launch.';
const request = 'We need a website with a booking form. No login at launch. We will provide all the photos. Add payments only if finance agrees.';
const reply = 'Please add login at launch so customers can sign in to view their orders.';
const errors = [];

async function workspace(text, mobile = false) {
  const context = await browser.newContext({acceptDownloads:true, viewport:mobile ?
    {width:390,height:844} : {width:1366,height:900}, isMobile: mobile, hasTouch: mobile});
  await context.grantPermissions(['clipboard-read','clipboard-write'],{origin:home});
  const p = await context.newPage();
  p.setDefaultTimeout(7000);
  p.on('pageerror', err => errors.push(err.message));
  const step = name => p.locator('ol.stepper button').filter({hasText:name}).click();
  const click = name => p.getByRole('button',{name,exact:true}).first().click();
  const preview = async name => {
    await p.getByRole('tab',{name,exact:true}).click();
    return p.locator('#output-preview-textarea').inputValue();
  };
  const saveReply = async value => {
    await step('Reply');
    await p.locator('#client-reply-input').fill(value);
    await click('Save reply for review');
  };
  const fit = async () => assert.ok(await p.evaluate(()=>
    document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1), 'Viewport overflow');
  await context.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (![home,api].includes(url.origin)) return route.abort();
    if (route.request().method() === 'POST') {
      errors.push('Unexpected POST');
      return route.abort();
    }
    return route.continue();
  });
  await p.goto(home);
  await click('Create a brief');
  await p.locator('textarea').first().fill(text);
  await click('Review request');
  await p.getByText('Review the requirements',{exact:true}).first().waitFor();
  return {p,context,step,click,preview,saveReply,fit};
}

async function tabMotion() {
  const {p,context,fit}=await workspace(request);
  try {
    await p.emulateMedia({reducedMotion:'no-preference'});
    await p.evaluate(()=>document.fonts.ready);
    const choose=async (selector,index,moving)=>{
      const state=await p.locator(selector).evaluate(async (group,i)=>{
        const buttons=Array.from(group.querySelectorAll('button'));
        const widths=buttons.map(b=>b.offsetWidth);
        buttons[i].click();
        await new Promise(resolve=>requestAnimationFrame(resolve));
        const ink=buttons[i].querySelector('.tab-ink');
        return {
          selected:getComputedStyle(ink).visibility==='visible',
          moving:ink.getAnimations().length>0,
          stable:buttons.every((b,n)=>b.offsetWidth===widths[n])
        };
      },index);
      assert.deepEqual(state,{selected:true,moving,stable:true});
    };
    await choose('ol.stepper',3,true);
    await choose('.output-tabs',1,true);
    await choose('.output-tabs',2,true);
    await p.emulateMedia({reducedMotion:'reduce'});
    await p.waitForFunction(()=>document.querySelector('.output-tabs [aria-selected=true] .tab-ink').getAnimations().length===0);
    await choose('.output-tabs',0,false);
    await choose('ol.stepper',1,false);
    await fit();
  } finally {await context.close();}
  console.log('PASS stable tab widths, rapid selection and reduced motion');
}

async function libraryTools(mobile) {
  const {p, context, step, click, fit}=await workspace('A site for a festival with a contact form. No booking at launch.',mobile);
  const modal=p.locator('dialog.studio-modal');
  const action=name=>modal.getByRole('button',{name,exact:true}).click();
  const openLibrary=async()=>{
    if(mobile)await click('Open menu');
    await p.getByRole('banner').getByRole('button',{name:'My briefs'}).click();
    await modal.waitFor();
  };
  const clickSave=async name=>{
    await modal.getByLabel('Version name',{exact:true}).fill(name);
    await action('Save version');
  };
  const saved=()=>p.evaluate(()=>Object.fromEntries(Object.entries(localStorage)
    .filter(([key])=>key.startsWith('briefready:library:')).map(([key,raw])=>[key, JSON.parse(raw)])));
  await step('Reply');
  await p.locator('#private-notes-input').fill(marker);
  await openLibrary();
  await clickSave('Festival B');
  await clickSave('Festival A');
  const before=await saved();
  assert.equal(Object.keys(before).length,2);
  assert.ok(!JSON.stringify(before).includes(marker));
  const key=Object.keys(before).find(k=>before[k].name==='Festival B');
  const search=modal.getByRole('searchbox');
  const entries=modal.locator('.saved-version');
  await search.fill('zz-unmatched');
  assert.equal(await entries.count(),0);
  await search.fill('feSTival');
  await modal.getByLabel('Sort by').selectOption('name');
  assert.deepEqual(await entries.locator('summary strong').allTextContents(),['Festival A','Festival B']);
  await search.fill('festival b');
  await entries.locator('summary').click();
  await action('Rename');
  const rename=modal.getByLabel('New version name');
  await rename.fill('   ');
  assert.ok(await modal.getByRole('button',{name:'Save name'}).isDisabled());
  await rename.press('Escape');
  assert.ok(await modal.isVisible());
  await action('Rename');
  await rename.fill('April festival');
  await action('Save name');
  assert.deepEqual((await saved())[key],{...before[key],name:'April festival'});
  assert.equal(await entries.count(),2);
  assert.equal(await search.inputValue(),'');
  await action('Preferences');
  await modal.getByLabel(/Larger text/).check();
  await modal.getByLabel(/Reduce motion/).check();
  await action('Save settings');
  await p.locator('html[data-quiet][data-large-reading]').waitFor();
  await action('Close');
  assert.equal(await p.locator('#private-notes-input').inputValue(),marker);
  await step('Request');
  assert.ok(await p.locator('#client-request-input').evaluate(t=>parseFloat(getComputedStyle(t).fontSize)>=18));
  await p.locator('header .brand-button').click();
  assert.ok(await p.locator('#examples .autoplay-toggle').isDisabled());
  await p.reload();
  await p.locator('html[data-quiet][data-large-reading]').waitFor();
  await openLibrary();
  assert.equal(await search.inputValue(),'');
  await search.fill('april');
  await entries.locator('summary').click();
  await action('Open version');
  await step('Request');
  assert.match(await p.locator('#client-request-input').inputValue(),/festival/);
  await fit();
  await openLibrary();
  await entries.filter({hasText:'April festival'}).locator('summary').click();
  await action('Rename');
  await rename.fill('Old title');
  await p.evaluate(key=>localStorage.removeItem(key),key);
  await action('Save name');
  await modal.getByText(/another tab/).first().waitFor();
  assert.ok(!(key in await saved()));
  await fit();
  await context.close();
  console.log('PASS',mobile?'mobile':'desktop','local search, sorting, rename, project integrity, settings, stale version protection');
}

async function journey(mobile) {
  const {p,context,step,click,preview,saveReply,fit} = await workspace(request,mobile);
  await fit();
  for (const target of ['Booking form','Website build','Booking form']) {
    await click('Show ' + target);
    await p.locator('li.decision-card').filter({has:p.getByRole('heading',{name:target,exact:true})})
      .getByRole('button',{name:'View in message'}).click();
    await p.locator('mark.exact-highlight').first().waitFor();
  }
  await click('Accept Booking form');
  await step('Reply');
  await p.locator('#private-notes-input').fill(marker);
  await step('Outputs');
  const tabs = ['Client brief','Deliverables checklist','Clarification questions'];
  for (const tab of tabs) {
    const text = await preview(tab);
    await click('Copy text');
    await p.waitForFunction(expected => navigator.clipboard.readText().then(v => v.replace(/\r\n/g,'\n') === expected),text);
    assert.ok(!text.includes(marker));
    if (tab === tabs[1]) {
      assert.match(text,/Booking form/i);
      assert.doesNotMatch(text,/payment|login/i);
    }
  }
  await preview(tabs[0]);
  await click('Mark brief as sent');
  await click('Mark as sent');
  await saveReply(reply);
  await fit();
  await p.locator('tbody').getByText('Conflict',{exact:true}).first().waitFor();
  await p.getByText('Scope Change Assistant', {exact:true}).click();
  const draft = p.locator('#scope-message');
  const message = await draft.inputValue();
  assert.match(message, /Excluded from launch: “Login/);
  assert.match(message, /keeping these items as listed: Booking form/);
  assert.equal(message.split(reply).length, 2);
  assert.ok(!message.includes(marker));
  assert.match(message, /Client agreement: Unverified/);
  await p.locator('.scope-change select').selectOption('separate');
  assert.match(await draft.inputValue(), /separate estimate/);
  const review = p.locator('.scope-change input[type="checkbox"]');
  await review.check();
  await draft.fill(message + '\nThanks!');
  assert.equal(await p.getByRole('button',{name:'Copy message'}).isDisabled(),true);
  await review.check();
  await click('Copy message');
  await p.getByText('Message copied. Nothing was sent.').waitFor();
  assert.equal(await p.evaluate(async () => (await navigator.clipboard.readText()).replace(/\r\n/g,'\n')), message + '\nThanks!');
  await fit();
  await step('Outputs');
  const before = [];
  for (const tab of tabs) before.push(await preview(tab));
  assert.match(before[2], /sign-in/);
  await step('Privacy');
  const health = p.waitForResponse(r=>r.url() === api + '/healthz');
  await click('Check availability');
  const status = await health;
  assert.equal(status.status(),200);
  assert.equal((await status.json()).store, false);
  await p.getByText(/Review is off or unreachable|Choose one passage/).waitFor();
  const [download] = await Promise.all([p.waitForEvent('download'),click('Save project file')]);
  const buffer = await readFile(await download.path());
  assert.ok(!buffer.includes(marker));
  assert.ok(!buffer.includes('Thanks!'));
  assert.ok(JSON.parse(buffer.toString()).project.replyChanges.length >= 2);
  p.once('dialog',d=>d.accept());
  await p.reload();
  await click('Create a brief');
  await step('Privacy');
  await p.locator('input[type="file"]').setInputFiles({name:'case.json',mimeType:'application/json',buffer});
  await p.getByText(/Project file opened/).first().waitFor();
  await step('Outputs');
  for (const [i,tab] of tabs.entries()) assert.equal(await preview(tab),before[i]);
  await step('Reply');
  assert.equal(await p.locator('#private-notes-input').inputValue(),'');
  assert.equal(await p.locator('#client-reply-input').inputValue(),reply);
  assert.equal(await draft.inputValue(),message);
  await click(mobile ? 'Use reply in draft' : 'Keep original');
  await step('Outputs');
  const after = await preview(tabs[0]);
  assert.doesNotMatch(after,/conflict to resolve/i);
  assert.match(after,/order history/i);
  assert.doesNotMatch(await preview(tabs[2]),/sign-in/);
  assert.match(await preview(tabs[1]),/Booking form/i);
  assert.doesNotMatch(await preview(tabs[1]),/login/i);
  if (mobile) {
    assert.doesNotMatch(after,/Excluded: login|login\/accounts/i);
    await step('Review');
    await click('Accept Login / sign-in');
    await step('Outputs');
    assert.match(await preview(tabs[1]),/login/i);
  } else assert.match(after,/login\/accounts/i);
  await step('Privacy');
  await click('Enable tab recovery');
  await p.getByText('Tab recovery on').waitFor();
  await step('Reply');
  await p.locator('#private-notes-input').fill(marker);
  assert.ok(!await p.evaluate(s=>JSON.stringify(sessionStorage).includes(s), marker));
  const backup = await p.evaluate(()=>sessionStorage.getItem('briefready:tab-backup:v1'));
  assert.ok(backup);
  await click('Take a tour');
  await step('Reply');
  assert.doesNotMatch(await p.locator('#client-reply-input').inputValue(),/customers can sign in/);
  assert.equal(await p.locator('#private-notes-input').inputValue(),'');
  await step('Privacy');
  await click('Skip');
  assert.equal(await p.locator('#private-notes-input').inputValue(),marker);
  assert.equal(await p.locator('#client-reply-input').inputValue(),reply);
  assert.equal(await p.evaluate(()=>sessionStorage.getItem('briefready:tab-backup:v1')),backup);
  p.once('dialog',d=>d.accept());
  await p.reload();
  await click('Create a brief');
  await step('Privacy');
  await click('Restore tab backup');
  await step('Reply');
  await p.getByText(mobile ? 'Reply used' : 'Original kept').waitFor();
  await step('Privacy');
  await click('Delete tab backup');
  assert.ok(!await p.evaluate(()=>sessionStorage.getItem('briefready:tab-backup:v1')));
  await context.close();
  console.log('PASS', mobile ? 'mobile emulation' : 'desktop', 'navigation, clipboard, sent baseline, conflict choice, JSON and tab recovery');
}

async function edits() {
  const {context,p,click,step,saveReply,preview} = await workspace(sample);
  await click('Accept Website build');
  await saveReply('We’ll send the product shots. Please find two banner images. Customers should sign in to see their orders.');
  await step('Review');
  await click('Accept Banner images');
  const row = p.locator('li.decision-card').filter({has:p.getByRole('heading',{name:'Banner images',exact:true})});
  await row.getByRole('button',{name:'Edit',exact:true}).click();
  await row.locator('input[id^="edit-val-"]').fill('10 banner images');
  await row.locator('button.btn-primary').first().click();
  await step('Outputs');
  const text = await preview('Deliverables checklist');
  assert.match(text,/Website build/i);
  assert.doesNotMatch(text,/banner/i);
  await preview('Client brief');
  await p.evaluate(()=>Object.defineProperty(navigator,'clipboard',{value:{writeText:async()=>{throw Error('denied');}}}));
  await click('Copy text');
  await click('I copied this brief manually');
  await p.getByText(/Manual ·/).first().waitFor();
  await context.close();
  console.log('PASS unsupported edit reopens work, unrelated task retained, manual clipboard fallback');
}

async function unavailableReview() {
  const {context,p,step,click,preview} = await workspace(request, true);
  await click('Accept Booking form');
  await step('Outputs');
  const before = await preview('Deliverables checklist');
  await p.route(api + '/healthz', route => route.fulfill({json:{status:'ok', ai_enabled:true, store:false}}));
  let calls = 0;
  await p.route(api + '/review', route => {
    calls++;
    return route.fulfill({status:503, json:{error:'provider_unavailable',message:'internal detail'}});
  });
  await step('Privacy');
  await click('Check availability');
  await p.locator('select').filter({has:p.getByText('Choose a request or reply passage')}).first()
    .selectOption({index:1});
  const masked = await p.locator('#masked-preview-input').inputValue();
  await p.getByRole('checkbox',{name:/age and region/}).check();
  const permission = p.getByRole('checkbox',{name:/allow one AI/});
  await permission.check();
  await click('Review masked passage');
  await p.getByText(/AI review is temporarily unavailable/).waitFor();
  assert.equal(await permission.isChecked(),false);
  assert.equal(await p.getByRole('button',{name:'Review masked passage'}).isDisabled(),true);
  assert.equal(await p.locator('#masked-preview-input').inputValue(),masked);
  assert.equal(await p.getByText('internal detail').count(),0);
  await step('Outputs');
  assert.equal(await preview('Deliverables checklist'),before);
  assert.equal(calls,1);
  await context.close();
  console.log('PASS simulated 503: one browser request, preserved draft, fresh permission required');
}

async function fullRequestReview() {
  const {context,p,step,click,preview,fit} = await workspace(
    'Record a voiceover for the exhibition. Ask Dana at owner@example.test which script to use.', true);
  await step('Reply');
  await p.locator('#private-notes-input').fill(marker);
  await step('Review');
  let calls = 0;
  const question = 'Which script version should the narrator record?';
  await p.route(api + '/review', async route => {
    const body = route.request().postDataJSON();
    calls++;
    assert.equal(body.mode,'brief');
    assert.equal(body.clauses.length,2);
    assert.doesNotMatch(JSON.stringify(body),/example.test|Dana|PRIVATE-SYNTHETIC/);
    if (calls === 1) return route.fulfill({status:503,json:{error:'provider_unavailable'}});
    const quote='voiceover';
    const start=body.clauses[0].text.indexOf(quote);
    return route.fulfill({json:{
      request_id:body.request_id,draft_revision:body.draft_revision,mask_revision:body.mask_revision,
      source_revision:body.source_revision,status:'ok',simulated:false,store:false,
      requires_human_review:true,rejected_count:0,suggestions:[{
        tool_name:'check_scope',clause_id:'c1',field:'featureScope',quote,start,end:start+quote.length,
        note:'Narration script',kind:'asset',status:'missing',question,release:'unknown',owner:'client',
        requires_human_review:true,
      }],
    }});
  });
  await click('Review full request with AI');
  const panel=p.locator('.brief-analysis');
  const box=panel.locator('textarea');
  await box.evaluate(el=>el.setSelectionRange(el.value.indexOf('Dana'),el.value.indexOf('Dana')+4));
  await click('Hide selection');
  assert.doesNotMatch(await box.inputValue(),/Dana|@/);
  const submit=panel.getByRole('button',{name:'Analyze masked request'});
  const permission=panel.getByRole('checkbox').nth(1);
  assert.equal(await submit.isDisabled(),true);
  await panel.getByRole('checkbox').first().check();
  assert.equal(calls,0);
  await permission.check();
  await submit.click();
  await panel.getByText(/temporarily unavailable/).waitFor();
  assert.equal(await permission.isChecked(),false);
  await permission.check();
  await submit.click();
  await panel.getByText(question,{exact:true}).waitFor();
  await step('Request');
  await step('Review');
  await panel.getByText(question,{exact:true}).waitFor();
  await click('Close AI review');
  await click('Show AI suggestions');
  await panel.getByText(question,{exact:true}).waitFor();
  assert.equal(calls,2, 'Navigation and collapsing must not send another review');
  await fit();
  await click('Apply reviewed items');
  await step('Outputs');
  const saved=await preview('Clarification questions');
  assert.ok(saved.includes(question));
  assert.equal(await preview('Deliverables checklist'),'');
  await step('Privacy');
  const [download]=await Promise.all([p.waitForEvent('download'),click('Save project file')]);
  const buffer=await readFile(await download.path());
  assert.ok(!buffer.includes(marker));
  p.once('dialog',d=>d.accept());
  await p.reload();
  await click('Create a brief');
  await step('Privacy');
  await p.locator('input[type=file]').setInputFiles({name:'analysis.json',mimeType:'application/json',buffer});
  await p.getByText(/Project file opened/).first().waitFor();
  await step('Outputs');
  assert.equal(await preview('Clarification questions'),saved);
  assert.equal(calls,2);
  await context.close();
  console.log('PASS simulated full review: redaction, outage, permission, question selection and file recovery');
}

async function mockReview() {
  const {context,p,step,click,preview,fit} = await workspace('We need a quote calculator for fleet pricing. Contact a@example.test for the original rates.',true);
  let calls = 0;
  await p.route(api + '/healthz',r=>r.fulfill({json:{status:'ok',ai_enabled:true,store:false}}));
  await p.route(api + '/review', async route => {
    const body = route.request().postDataJSON();
    calls++;
    assert.deepEqual(body.clauses,[{clause_id:'c1',text:'We need a quote calculator for fleet pricing.'}]);
    assert.ok(!JSON.stringify(body).includes(marker));
    const data = {request_id:body.request_id,draft_revision:body.draft_revision,mask_revision:body.mask_revision,
      source_revision:body.source_revision,simulated:false,status:'ok',requires_human_review:true,store:false,
      rejected_count:0, suggestions:[{tool_name:'check_scope',field:'featureScope',clause_id:'c1',quote:'fleet pricing',
        start:31,end:44,note:'Which vehicle categories affect the price?',requires_human_review:true}]};
    if (calls === 1) data.draft_revision++;
    await route.fulfill({json:data});
  });
  await step('Reply');
  await p.locator('#private-notes-input').fill(marker);
  await step('Privacy');
  await click('Check availability');
  const select = p.locator('select').filter({has:p.getByText('Choose a request or reply passage')}).first();
  await p.setViewportSize({width:1024,height:576});
  assert.ok(await select.evaluate(el=>el.offsetHeight>=40 && el.offsetHeight<=64));
  await p.setViewportSize({width:390,height:844});
  await select.selectOption({index:2});
  assert.ok(!(await p.locator('#masked-preview-input').inputValue()).includes('example.test'));
  await select.selectOption({index:1});
  await fit();
  const permission = p.getByRole('checkbox',{name:/allow one AI/});
  assert.equal(await permission.isDisabled(),true);
  await p.getByRole('checkbox',{name:/age and region/}).check();
  assert.equal(calls,0);
  await permission.check();
  await click('Review masked passage');
  await p.getByText(/could not be verified/).waitFor();
  assert.equal(await permission.isChecked(),false);
  await permission.check();
  await click('Review masked passage');
  const suggestion = p.getByRole('button',{name:'Add as unclear',exact:true});
  await suggestion.waitFor();
  await step('Request');
  await step('Privacy');
  await suggestion.waitFor();
  assert.match(await p.locator('#masked-preview-input').inputValue(), /fleet pricing/);
  assert.equal(await permission.isChecked(),false);
  assert.equal(await p.getByRole('checkbox',{name:/age and region/}).isChecked(),false);
  assert.equal(await permission.isDisabled(),true);
  assert.equal(calls,2);
  await click('Add as unclear');
  await p.getByRole('button',{name:'Check availability'}).waitFor();
  assert.equal(await suggestion.count(),0);
  await step('Outputs');
  assert.match(await preview('Client brief'), /Which vehicle categories affect the price/);
  assert.doesNotMatch(await preview('Deliverables checklist'), /Which vehicle categories/);
  assert.equal(calls,2);
  await context.close();
  console.log('PASS simulated passage review: masking, stale rejection, tab retention without consent, add and invalidate');
}

async function estimatesAndChanges() {
  const {p,context,step,click,preview,saveReply,fit} =
    await workspace('We need around 5 pages for our website. Budget roughly $800. No login at launch.',true);
  await p.locator('mark.estimate-trigger').first().waitFor();
  await step('Outputs');
  const brief = await preview('Client brief');
  assert.doesNotMatch(brief.split('Open items to confirm:')[0], /5 pages|800/);
  assert.match(brief,/around 5 pages/);
  assert.match(await preview('Clarification questions'),/exact quantity/);
  await saveReply('Actually, please add Google login and user profiles.');
  await p.getByText('Scope Change Assistant', {exact:true}).click();
  const draft = p.locator('#scope-message');
  assert.doesNotMatch(await draft.inputValue(),/brief I sent|Excluded from/);
  await p.locator('.scope-change select').selectOption('later');
  assert.match(await draft.inputValue(),/later phase/);
  await p.evaluate(()=>Object.defineProperty(navigator,'clipboard',{value:undefined}));
  await p.locator('.scope-change input').check();
  await click('Copy message');
  await p.getByText(/Clipboard unavailable. Use your device/).waitFor();
  assert.ok(await draft.evaluate(el=>el.selectionStart===0 && el.selectionEnd===el.value.length));
  await p.locator('#client-reply-input').fill('OK');
  assert.equal(await draft.count(),0);
  await click('Save reply for review');
  assert.equal(await draft.count(),0);
  await fit();
  await context.close();
  console.log('PASS estimates, no false sent baseline, clipboard fallback, stale edits and acknowledgement');
}

async function delayedReview() {
  const {p,context,step,click,fit} = await workspace('Please transcribe the interview.',true);
  const panel = p.locator('.brief-analysis');
  const question = 'Should timestamps be included?';
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  let calls = 0;
  await p.route(api + '/review', async route => {
    calls++;
    const body = route.request().postDataJSON();
    const quote = 'interview', start = body.clauses[0].text.indexOf(quote);
    await gate;
    await route.fulfill({json:{request_id:body.request_id,draft_revision:body.draft_revision,
      mask_revision:body.mask_revision,source_revision:body.source_revision,status:'ok',simulated:false,
      store:false,requires_human_review:true,rejected_count:0,suggestions:[{
        tool_name:'check_scope',clause_id:'c1',field:'featureScope',note:'Timestamps',
        quote,start,end:start+quote.length,kind:'fact',status:'missing',question,release:'unknown',
        owner:'unknown',requires_human_review:true,
      }]}});
  });
  await click('Review full request with AI');
  await panel.getByRole('checkbox').first().check();
  await panel.getByRole('checkbox').nth(1).check();
  const arrived = p.waitForRequest(api+'/review');
  await click('Analyze masked request');
  await arrived;
  await step('Request');
  release();
  await step('Review');
  await panel.getByText(question,{exact:true}).waitFor();
  await step('Privacy');
  const [download] = await Promise.all([p.waitForEvent('download'),click('Save project file')]);
  const buffer = await readFile(await download.path());
  assert.ok(!buffer.includes(question),'Unapplied suggestions stay out of saved files');
  await step('Review');
  await panel.getByText(question,{exact:true}).waitFor();
  await step('Request');
  await p.locator('#client-request-input').fill('Proofread three chapters for our publisher.');
  p.once('dialog',dialog=>dialog.accept());
  await click('Review request');
  await click('Review full request with AI');
  assert.equal(await panel.getByText(question).count(),0);
  assert.equal(await panel.getByRole('checkbox').first().isChecked(),false);
  assert.equal(await panel.getByRole('checkbox').nth(1).isChecked(),false);
  assert.match(await panel.locator('textarea').inputValue(),/three chapters/);
  assert.equal(calls,1);
  await fit();
  await context.close();
  console.log('PASS delayed simulated review, draft-only storage, stale invalidation, fresh consent');
}

async function evidenceAndRetention() {
  const text = 'Build a website with five pages. No login at launch. Customers must sign in at launch.';
  const {p,context,step,click,preview,fit} = await workspace(text);
  const panel = p.locator('.brief-analysis');
  const cards = p.locator('.decision-card');
  const count = await cards.count();
  let calls = 0;
  const numberOfGaps = await p.locator('.decision-card--missing').count();
  assert.ok(numberOfGaps >= 6);
  await p.route(api + '/review', async route => {
    calls++;
    const {request_id,draft_revision,mask_revision,source_revision,clauses} = route.request().postDataJSON();
    const item = (i,quote,field,note,status,question) => {
      const start = clauses[i].text.indexOf(quote);
      return {tool_name:'check_scope',clause_id:'c'+(i+1),field,quote,start,end:start+quote.length,
        note,kind:'fact',status,question,release:'unknown',owner:'unknown',requires_human_review:true};
    };
    return route.fulfill({json:{request_id,draft_revision,mask_revision,source_revision,status:'ok',
      simulated:false,store:false,requires_human_review:true,rejected_count:0,suggestions:[
        item(0,'five pages','launchScope','Page count','unclear','How many pages are needed?'),
        item(1,'No login at launch','accessTiming','User access','conflict','Is login required?'),
        item(0,'website','budget','Spending limit','missing','What is the maximum project spend?'),
        item(0,'website','featureScope','Content formats','missing','Which file formats will you supply?'),
      ]}});
  });
  await click('Review full request with AI');
  await panel.getByRole('checkbox').first().check();
  await panel.getByRole('checkbox').nth(1).check();
  await click('Analyze masked request');
  await panel.getByText('Kept as stated in the request').waitFor();
  await panel.getByText('Conflict stays open').waitFor();
  assert.doesNotMatch(await panel.innerText(), /How many pages are needed/);
  const budget = panel.getByRole('checkbox',{name:/Spending limit/}).first();
  await budget.check();
  const replacement = panel.getByRole('checkbox',{name:/Replace Project budget/});
  assert.equal(await replacement.isChecked(),false);
  await replacement.check();
  await panel.getByText(/Replace 1 · Keep/).waitFor();
  await click('Take a tour');
  await step('Review');
  await click('Close tour');
  assert.ok(await replacement.isChecked(),'The tour must preserve the pending AI selection');
  await step('Request');
  await click('Review request');
  assert.ok(await replacement.isChecked());
  await p.locator('header .brand-button').click();
  await click('Create a brief');
  assert.ok(await replacement.isChecked(), 'A home visit must keep the same proposal and selection');
  for (const i of [1,2,0]) {
    await p.locator('.lang-select__trigger:visible').first().click();
    await p.getByRole('menuitemradio').nth(i).click();
    assert.doesNotMatch(await p.locator('body').innerText(),/gemini/i);
    await fit();
  }
  assert.ok(await replacement.isChecked());
  await budget.uncheck();
  assert.equal(await replacement.count(),0);
  await panel.getByText(/Replace 0 · Keep/).waitFor();
  await click('Apply reviewed items');
  assert.equal(calls,1);
  assert.equal(await cards.count(),count+1);
  assert.equal(await p.locator('.decision-card--missing').count(),numberOfGaps+1);
  assert.equal(await cards.filter({hasText:'Conflict'}).count(),2);
  assert.equal(await cards.filter({hasText:'Conflict'}).getByRole('button',{name:/^Accept /}).count(),0);
  await step('Brief');
  await p.locator('.brief-box').filter({hasText:'Conflict'}).getByText(/Customers must sign in/).waitFor();
  await step('Outputs');
  const brief = await preview('Client brief');
  assert.match(brief,/5 pages/);
  assert.match(brief,/conflict to resolve/i);
  assert.doesNotMatch(await preview('Deliverables checklist'), /login|sign in|pages/i);
  await context.close();
  console.log('PASS simulated AI evidence checks, conflict display, explicit replacements, tab and language changes');
}

async function projectBoundaries() {
  const {p,context,click,step,preview,saveReply} = await workspace('Please build a multilingual website for a community garden. Include an event calendar and volunteer signup form, but no online payments. We will provide the copy and photos. We need it by 30 June and have a budget of ₹45,000.');
  await step('Outputs');
  const brief = await preview('Client brief');
  assert.match(brief,/multilingual website/i);
  assert.match(brief,/Image licences/);
  assert.doesNotMatch(brief,/Images sourcing and licences/);
  await click('Copy text');
  await p.waitForFunction(text=>navigator.clipboard.readText().then(v=>v.replace(/\r\n/g,'\n')===text),brief);
  await click('Mark brief as sent');
  await click('Mark as sent');
  await saveReply('Keep the original plan.');
  await p.locator('#private-notes-input').fill(marker);
  await step('Request');
  const input = p.locator('#client-request-input');
  const revised = 'Please build a five-page website for a local chess club. We need member login, but please do not include login in the first release. Provide English and Hindi versions. Our team will supply photographs. Launch no later than 1 September; budget is not decided yet.';
  await input.fill(revised);
  await step('Outputs');
  assert.equal(await p.locator('#output-preview-textarea').count(),0);
  await click('Restore previous request');
  assert.equal(await preview('Client brief'),brief);
  await step('Reply');
  assert.equal(await p.locator('#private-notes-input').inputValue(),marker);
  await step('Request');
  await input.fill(revised);
  p.once('dialog', dialog=>dialog.dismiss());
  await click('Review request');
  assert.equal(await input.inputValue(),revised);
  p.once('dialog', dialog=>dialog.accept());
  await click('Review request');
  await step('Outputs');
  const second = await preview('Client brief');
  assert.match(second,/no later than 1 September/);
  assert.match(second,/budget is not decided yet/);
  assert.match(second,/conflict to resolve/i);
  assert.match(second,/at launch/i);
  assert.doesNotMatch(second,/Images sourcing and licences|garden|volunteer|45,000/);
  await p.getByText('Not copied yet',{exact:true}).waitFor();
  await p.getByText('Not marked sent yet',{exact:true}).waitFor();
  await step('Reply');
  for (const id of ['private-notes-input','client-reply-input']) assert.equal(await p.locator('#'+id).inputValue(),'');
  await step('Privacy');
  const [download]=await Promise.all([p.waitForEvent('download'),click('Save project file')]);
  const file={name:'club.json',mimeType:'application/json',buffer:await readFile(await download.path())};
  await step('Reply');
  await p.locator('#private-notes-input').fill(marker);
  await step('Privacy');
  const upload=p.locator('input[type=file]');
  await upload.setInputFiles({...file,buffer:Buffer.from('{')});
  await p.locator('.privacy-split-grid [role=alert]').first().waitFor();
  for(const accept of [false,true]){
    const decision=p.waitForEvent('dialog').then(async dialog=>{
      assert.match(dialog.message(),/replace the current project/i);
      if(accept)await dialog.accept();else await dialog.dismiss();
    });
    await Promise.all([decision,upload.setInputFiles(file)]);
    if(accept)await p.getByText(/Project file opened/).first().waitFor();
    await step('Reply');
    assert.equal(await p.locator('#private-notes-input').inputValue(),accept?'':marker);
    await step('Privacy');
  }
  await step('Outputs');
  assert.equal(await preview('Client brief'),second);
  await context.close();
  console.log('PASS material supply, dates, conflicts, replacement, malformed JSON, cancel and reopen');
}

async function navigationChecks() {
  const {p,context,click,fit} = await workspace(request);
  await p.locator('header .brand-button').click();
  await click('See privacy & masking controls');
  await p.locator('.stepper [aria-current="step"]').filter({hasText:'Privacy'}).waitFor();
  await p.setViewportSize({width:667,height:320});
  await click('Open menu');
  const drawer = p.locator('#mobile-nav-drawer');
  await drawer.locator('button:visible').last().focus();
  await p.keyboard.press('Tab');
  await drawer.waitFor({state:'hidden'});
  assert.ok(await p.evaluate(()=>{
    const el = document.activeElement, rect = el.getBoundingClientRect();
    return el !== document.body && rect.top >= 0 && rect.bottom <= innerHeight &&
      el.contains(document.elementFromPoint(rect.left + rect.width/2, rect.top + rect.height/2));
  }), 'Focus must be visible after leaving the menu');
  for (const [lang,width] of [[1,320],[2,390],[0,1024]]) {
    await p.setViewportSize({width,height:780});
    await p.locator('.lang-select__trigger:visible').first().click();
    await p.getByRole('menuitemradio').nth(lang).click();
    for (let i=0;i<6;i++) {
      await p.locator('.stepper button').nth(i).click();
      await fit();
      const text = await p.locator('main').innerText();
      assert.doesNotMatch(text,/gemini|View f-proj-/i);
      if (lang) assert.doesNotMatch(text,/Current draft|Draft rev|Reset selection and wording|Selected questions|Before you quote|Copy text|Save reply for review/i);
      if(i===3) {
        const tabs = p.getByRole('tab');
        assert.equal(await tabs.count(),3);
        for(const tab of await tabs.all()) {
          await tab.click();
          await fit();
          assert.equal(await tab.getAttribute('aria-selected'),'true');
        }
      }
    }
  }
  await context.close();
  console.log('PASS privacy shortcut, keyboard focus, six steps and three output tabs in each language');
}

async function explore() {
  const {p,context,step,click,fit,preview} = await workspace('Create a podcast website for listeners.');
  await p.emulateMedia({reducedMotion:'reduce'});
  await p.locator('header .brand-button').click();
  for (const selector of ['.ed-stage-pill','.phrase-btn','.ed-doc__row','.ex2-tab','.ba-src','.ba-req']) {
    const controls = p.locator(selector + ':visible');
    const count = await controls.count();
    assert.ok(count,selector);
    for (let i=0;i<count;i++) await controls.nth(i).click();
    await fit();
  }
  for (const lang of [1,2,0]) {
    await p.locator('.lang-select__trigger:visible').first().click();
    await p.getByRole('menuitemradio').nth(lang).click();
    assert.match(await p.locator('.pf-lead').innerText(),/AI/);
    const questions = p.locator('.pf-faq-trigger');
    for (const q of await questions.all()) {
      if (await q.getAttribute('aria-expanded') !== 'true') await q.click();
      assert.equal(await q.getAttribute('aria-expanded'),'true');
      await q.click();
      assert.equal(await q.getAttribute('aria-expanded'),'false');
    }
    await fit();
  }
  await click('Create a brief');
  const examples = p.locator('.example-item-btn:visible');
  const unique = new Set();
  await step('Request');
  const count = await examples.count();
  assert.equal(count,9);
  for (let i=0;i<count;i++) {
    await examples.nth(i).click();
    if (i===0) {
      await click('Keep my draft');
      assert.match(await p.locator('#client-request-input').inputValue(),/podcast/);
      await examples.nth(i).click();
    }
    await click('Replace draft');
    await p.locator('dialog.confirm-dialog').waitFor({state:'hidden'});
    await step('Request');
    await click('Review request');
    await p.locator('.decision-card').first().waitFor();
    await step('Outputs');
    const brief = await preview('Client brief');
    assert.ok(brief.includes('Project Brief'));
    unique.add(brief);
    await step('Request');
  }
  assert.equal(unique.size,count);
  await context.close();
  console.log('PASS interactive landing sections, all FAQs in three languages and nine distinct example briefs');
}

async function guidedReview(){
  const {p,context,click,step,preview,saveReply,fit}=await workspace('A five-page website for a cycling club. Meet WCAG 2.2 AA. No login at launch.');
  await p.getByText('Accessibility',{exact:true}).first().waitFor();
  await saveReply('Please change five pages to six and add login at launch.');
  const changes = await p.locator('tbody').innerText();
  assert.match(changes,/Website pages/);
  assert.match(changes,/login/i);
  await step('Brief');
  assert.ok(await p.locator('.quote-check button').count());
  await p.locator('.quote-check button').first().click();
  await p.locator('.decision-card').first().waitFor();
  await p.locator('header .brand-button').click();
  await p.setViewportSize({width:360,height:620});
  await p.emulateMedia({reducedMotion:'reduce'});
  const lang=async i=>{
    await p.locator('.lang-select__trigger:visible').first().click();
    await p.getByRole('menuitemradio').nth(i).click();
  };
  for(const i of [0,1,2]){
    await lang(i);
    const launcher=p.locator('.tour-start:visible').first(), tour=p.locator('.br-tour');
    assert.equal(await tour.count(),0);
    await launcher.focus();
    await p.keyboard.press('Enter');
    await tour.waitFor();
    assert.equal(await tour.locator('.tour-clock').count(),0,'Reduced motion starts paused');
    await p.keyboard.press('ArrowRight');
    assert.equal(await tour.getAttribute('data-step'),'2');
    await p.keyboard.press('ArrowLeft');
    for(let j=1;j<=26;j++) {
      assert.equal(await tour.locator('progress').getAttribute('value'),String(j));
      assert.equal(await tour.locator('progress').getAttribute('max'),'26');
      if(i)assert.doesNotMatch(await tour.locator('.tour-coach').innerText(),/Next|Close|Before|Skip|Review/);
      assert.ok(await tour.evaluate(d=>d.scrollWidth<=d.clientWidth+1));
      assert.ok(await tour.locator('.tour-scene').evaluate(d=>d.scrollWidth<=d.clientWidth+1));
      const target=tour.locator('.tour-target');
      assert.equal(await target.count(),1,'Each stop must land on a real element at '+j);
      assert.ok(await target.evaluate(el=>{
        const rect=el.getBoundingClientRect(),frame=el.closest('.tour-scene').getBoundingClientRect();
        return rect.top<frame.bottom && rect.bottom>frame.top && rect.width>0;
      }),'Invisible highlight at '+j);
      if(j===5) assert.match(await target.innerText(),/contact|संपर्क/i);
      if(j===6) assert.equal(await target.locator('[aria-pressed=true]').count(),1);
      if(j>=14 && j<=17) assert.ok((await tour.locator('#output-preview-textarea').inputValue()).length>15);
      if(j===16) assert.equal(await tour.locator('#output-tab-checklist').getAttribute('aria-selected'),'true');
      if(j===17) assert.equal(await tour.locator('#output-tab-questions').getAttribute('aria-selected'),'true');
      if(j===18) assert.match(await target.inputValue(),/login|लॉगिन/i);
      if(j===19||j===20) assert.equal(await target.getAttribute('data-field'),j===19?'launchScope':'accessTiming');
      if(j===21) assert.ok((await target.inputValue()).length>20);
      await tour.locator('[data-tour=next]').click();
    }
    await tour.waitFor({state:'hidden'});
    await launcher.click();
    await p.keyboard.press('Escape');
    await tour.waitFor({state:'hidden'});
    assert.ok(await launcher.evaluate(n=>document.activeElement===n));
    for(const n of ['.tour-close','.tour-skip']){
      await launcher.click();
      await tour.locator(n).click();
      await tour.waitFor({state:'hidden'});
    }
    await fit();
  }
  await lang(0);
  await click('Create a brief');
  await step('Request');
  await p.locator('.ws-examples-mobile-details summary').click();
  await p.locator('.example-item-btn:visible').nth(2).click();
  await click('Replace draft');
  await step('Review');
  await p.locator('.decision-card').first().waitFor();
  await context.close();
  for (const [input,expected] of [['हमें पाँच पेज की वेबसाइट चाहिए। संपर्क फ़ॉर्म जोड़ें। बजट ₹45,000 है। 30 जून तक तैयार करें। ऑनलाइन भुगतान नहीं चाहिए।',/प्रोजेक्ट ब्रीफ़/],['आम्हाला सहा पानांची वेबसाइट हवी आहे. संपर्क फॉर्म जोडा. बजेट ₹२५,००० आहे. १२ जुलैपर्यंत पूर्ण करा. सुरुवातीला लॉगिन नको.',/प्रकल्पाचा ब्रीफ/]]){
    const w=await workspace(input,true);
    await w.step('Outputs');
    const initial=await w.preview('Client brief');
    assert.match(initial,expected);
    assert.match(initial,/संपर्क/);
    assert.doesNotMatch(initial,/Missing|Unverified|Confirmed|Not provided/);
    for(const i of [1,2,0]){
      await w.p.locator('.lang-select__trigger:visible').first().click();
      await w.p.getByRole('menuitemradio').nth(i).click();
      assert.equal(await w.p.locator('#output-preview-textarea').inputValue(),initial);
      await w.fit();
    }
    await w.step('Request');
    assert.equal(await w.p.locator('#client-request-input').inputValue(),input);
    await w.context.close();
  }
  console.log('PASS draft-only combined reply, tour controls/keyboard in three languages, samples and stable regional outputs');
}

async function quoteSafety() {
  const text='A five-page website for a community garden. Add a contact form. We will supply all photos. No login at launch. Please engrave the wooden entrance sign. Make it modern.';
  const {p,context,step,click,fit}=await workspace(text);
  await click('Check before quoting');
  const group=k=>p.locator('[data-group="'+k+'"]');
  await group('client').locator('summary').click();
  assert.match(await group('client').innerText(),/photos/i);
  await group('pending').locator('summary').click();
  await group('pending').getByRole('button',{name:/Contact form/i}).click();
  await click('Accept Contact form');
  await step('Brief');
  assert.doesNotMatch(await group('pending').textContent(),/contact form/i);
  await group('gaps').locator('summary').click();
  await group('gaps').getByRole('button',{name:/engrave/}).click();
  assert.equal(await p.locator('#add-value').inputValue(),'Please engrave the wooden entrance sign.');
  await p.locator('#add-subject').fill('Sign engraving');
  await p.locator('#add-value').fill('Preserve this unfinished item');
  await step('Brief');
  await group('gaps').locator('summary').click();
  await group('gaps').getByRole('button',{name:/Finish your open item/}).click();
  assert.equal(await p.locator('#add-subject').inputValue(),'Sign engraving');
  assert.equal(await p.locator('#add-value').inputValue(),'Preserve this unfinished item');
  await p.locator('#add-value').fill('Please engrave the wooden entrance sign.');
  await p.locator('form.inline-form-box button[type=submit]').click();
  await step('Brief');
  assert.equal(await group('gaps').count(),0);
  await step('Reply');
  await p.locator('#private-notes-input').fill(marker);
  await p.locator('#client-reply-input').fill('Make it six pages. Now include login.');
  await step('Brief');
  await click('Reply edited · compare again');
  await click('Save reply for review');
  await step('Brief');
  assert.match(await p.locator('.br-review-reply').innerText(),/changes to review/);
  await step('Outputs');
  const before=await p.locator('.snapshot-strip').innerText();
  await p.evaluate(()=>{
    window.print=()=>{window.printCheck={text:document.body.innerText.trim(),html:document.querySelector('.briefready-print').childElementCount};};
  });
  for(const tab of await p.locator('.output-tab').all()){
    await tab.click();
    const expected=await p.locator('#output-preview-textarea').inputValue();
    assert.ok(expected.trim());
    await p.emulateMedia({media:'print'});
    await p.getByRole('button',{name:'Print / save PDF'}).click();
    const printed=await p.evaluate(()=>window.printCheck);
    assert.equal(printed.text,expected.trim());
    assert.equal(printed.html,0);
    assert.ok(!printed.text.includes(marker));
    assert.equal(await p.locator('.briefready-print').count(),0);
    await p.evaluate(()=>window.dispatchEvent(new Event('beforeprint')));
    assert.equal((await p.locator('body').innerText()).trim(),expected.trim());
    await p.evaluate(()=>window.dispatchEvent(new Event('afterprint')));
    assert.equal(await p.locator('.briefready-print').count(),0);
    await p.emulateMedia({media:'screen'});
  }
  assert.equal(await p.locator('.snapshot-strip').innerText(),before);
  await p.evaluate(()=>{window.print=()=>{throw new Error('blocked');};});
  await click('Print / save PDF');
  await p.getByText(/Printing is unavailable/).waitFor();
  assert.ok(!await p.locator('body').evaluate(d=>d.classList.contains('briefready-printing')));
  await p.locator('header .brand-button').click();
  await p.setViewportSize({width:360,height:660});
  await p.locator('.br-case-title button').last().click();
  await p.locator('.br-case-messages button').click();
  await p.locator('.br-tour[data-step="18"]').waitFor();
  assert.match(await p.locator('#client-reply-input').inputValue(),/four pages/);
  await click('Close tour');
  await fit();
  await p.setViewportSize({width:1210,height:720});
  await click('Create a brief');
  await step('Reply');
  assert.equal(await p.locator('#private-notes-input').inputValue(),marker);
  // A reply may already have been typed before a user starts the first review.
  await p.reload();
  await click('Create a brief');
  await p.locator('#client-request-input').fill('Build a five-page portfolio with no login.');
  await step('Reply');
  await p.locator('#client-reply-input').fill('Please make that seven pages.');
  assert.ok(await p.getByRole('button',{name:'Save reply for review'}).isDisabled());
  await p.locator('.br-start-here button').click();
  await step('Reply');
  assert.equal(await p.locator('#client-reply-input').inputValue(),'Please make that seven pages.');
  await click('Save reply for review');
  await p.locator('tr[data-field="launchScope"]').waitFor();
  await context.close();
  console.log('PASS quote review, unlinked passage correction, reply navigation, print isolation and example handoff');
}

async function autoplayTour() {
  const {p,context,click,step}=await workspace('A florist needs a catalogue. No payments at launch.');
  await p.emulateMedia({reducedMotion:'no-preference'});
  await step('Request');
  const statement=await p.locator('#client-request-input').inputValue();
  await p.locator('#client-request-input').fill(statement+' A new unsaved edit.');
  await p.evaluate(()=>{
    window.tourCopies=0;
    Object.defineProperty(navigator,'clipboard',{value:{writeText:async()=>{window.tourCopies++;}}});
  });
  await click('Take a tour');
  const tour=p.locator('.br-tour');
  await tour.locator('.tour-sample select').selectOption('1');
  assert.match(await p.locator('#client-request-input').inputValue(),/pottery/);
  await tour.locator('.tour-clock').waitFor();
  await p.locator('.br-tour[data-step="2"]').waitFor({timeout:14000});
  await click('Pause');
  await tour.locator('.tour-clock').waitFor({state:'detached'});
  await p.waitForTimeout(550);
  const rect=await tour.locator('.tour-target').boundingBox();
  await p.mouse.click(rect.x+rect.width/2,rect.y+rect.height/2);
  assert.equal(await tour.getAttribute('data-step'),'3');
  await step('Outputs');
  assert.match(await p.locator('#output-preview-textarea').inputValue(),/3 pages[\s\S]*12 July/);
  await tour.locator('.tour-jump').selectOption('20');
  assert.match(await p.locator('#scope-message').inputValue(),/four pages/);
  await click('Back');
  assert.equal(await tour.locator('.tour-target').getAttribute('data-field'),'accessTiming');
  await tour.locator('.tour-jump').selectOption('25');
  await click('Replay');
  assert.equal(await tour.getAttribute('data-step'),'1');
  await p.keyboard.press('Escape');
  assert.equal(await p.locator('#client-request-input').inputValue(),statement+' A new unsaved edit.');
  assert.equal(await p.evaluate(()=>window.tourCopies),0);
  await context.close();
  console.log('PASS autoplay, sample switch, highlighted control, jumping, replay, draft and clipboard isolation');
}

try {
  await tabMotion();
  await quoteSafety();
  await autoplayTour();
  await guidedReview();
  await explore();
  await navigationChecks();
  await libraryTools(false);
  await libraryTools(true);
  await projectBoundaries();
  await evidenceAndRetention();
  await delayedReview();
  await estimatesAndChanges();
  await journey(false);
  await journey(true);
  await edits();
  await unavailableReview();
  await mockReview();
  await fullRequestReview();
  assert.deepEqual(errors,[]);
} finally {await browser.close();}
