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
  const permission = p.getByRole('checkbox',{name:/allow one Gemini/});
  await permission.check();
  await click('Review masked passage');
  await p.getByText(/Gemini review is temporarily unavailable/).waitFor();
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
  await click('Review full request with Gemini');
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
  await select.selectOption({index:2});
  assert.ok(!(await p.locator('#masked-preview-input').inputValue()).includes('example.test'));
  await select.selectOption({index:1});
  await fit();
  const permission = p.getByRole('checkbox',{name:/allow one Gemini/});
  assert.equal(await permission.isDisabled(),true);
  await p.getByRole('checkbox',{name:/age and region/}).check();
  assert.equal(calls,0);
  await permission.check();
  await click('Review masked passage');
  await p.getByText(/could not be verified/).waitFor();
  assert.equal(await permission.isChecked(),false);
  await permission.check();
  await click('Review masked passage');
  await click('Add as unclear');
  await step('Outputs');
  assert.match(await preview('Client brief'), /Which vehicle categories affect the price/);
  assert.doesNotMatch(await preview('Deliverables checklist'), /Which vehicle categories/);
  assert.equal(calls,2);
  await context.close();
  console.log('PASS simulated Gemini only: masking, opt-in, stale response rejection and human review');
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

try {
  await estimatesAndChanges();
  await journey(false);
  await journey(true);
  await edits();
  await unavailableReview();
  await mockReview();
  await fullRequestReview();
  assert.deepEqual(errors,[]);
} finally {await browser.close();}
