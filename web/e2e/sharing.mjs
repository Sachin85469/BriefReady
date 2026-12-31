// Run against Vite on 5173 and the local-only sharing server on 8019.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
const b=await chromium.launch({channel:process.env.BRIEFREADY_BROWSER||'chrome'});
const home='http://127.0.0.1:5173';
const relay='http://127.0.0.1:8019/exchange';
const errors=[];
const sent=[];
let interrupted=false;
async function openPage(url=home,width=1280) {
  const p=await b.newPage({viewport:{width,height:820},reducedMotion:'reduce'});
  p.setDefaultTimeout(6200);
  p.on('pageerror',e=>errors.push(e.message));
  await p.route('**/*',r=>{
    const req=r.request();
    if (req.url()===relay && req.method()==='POST'){
      sent.push(req.postData());
      if(interrupted){interrupted=false;return r.abort();}
      return r.continue();
    }
    return req.url().startsWith(home+'/') && req.method()==='GET'?r.continue():r.abort();
  });
  await p.goto(url);
  return p;
}
const button=(p,name)=>p.getByRole('button',{name,exact:true}).first();
const step=(p,name)=>p.locator('ol.stepper button').filter({hasText:name}).click();
const wait=(p,s)=>p.getByText(s,{exact:false}).first().waitFor();
const reply='Please remove the calendar and keep three pages.';
let recovery;
try {
  const p=await openPage();
  await button(p,'Create a brief').click();
  await p.locator('#client-request-input').fill('Please build a three-page website for the pottery guild. Include a workshop calendar. Email clay@example.org. No checkout.');
  await button(p,'Review request').click();
  await step(p,'Outputs');
  const panel=p.locator('.br-share');
  await panel.locator('> summary').click();
  await wait(p,'Local test only');
  assert(await button(p,'Create link').isDisabled());
  assert.equal(sent.length,0);
  await panel.locator('input[type=checkbox]').check();
  await button(p,'Create link').click();
  const url=await panel.locator('input[readonly][type=text]').inputValue();
  recovery=await panel.locator('input[readonly][type=password]').inputValue();
  assert(!url.includes(recovery.split('.')[2]));
  assert(url.startsWith(home+'/#brief-review='));
  await p.evaluate(()=>Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async text=>{window.testClip=text}}}));
  await button(p,'Copy private code').click();
  assert((await p.evaluate(()=>window.testClip))===recovery);
  await button(p,'Copy client link').click();
  assert((await p.evaluate(()=>window.testClip))===url);
  await p.evaluate(()=>Object.defineProperty(navigator,'clipboard',{value:{writeText:async()=>{throw Error('denied')}}}));
  await button(p,'Copy private code').click();
  await wait(p,'Copy blocked');
  await button(p,'Hide code').click();
  await button(p,'Copy client link').click();
  await wait(p,'Select the client link above');
  await step(p,'Review');
  await step(p,'Outputs');
  await panel.locator('> summary').click();
  assert((await panel.locator('input[readonly][type=password]').inputValue())===recovery);
  console.log('PASS consent, management code, clipboard failure and tab preservation');
  const c=await openPage(url,360);
  assert.equal(sent.length,1);
  interrupted=true;
  await button(c,'Open shared draft').click();
  await wait(c,'Could not complete');
  await button(c,'Open shared draft').click();
  await wait(c,'Workshop calendar');
  assert(!(await c.locator('body').innerText()).includes('clay@example.org'));
  assert(await c.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  // Leave independent drafts open across a concurrent reply and a revocation.
  const second=await openPage(url,390);
  const revoked=await openPage(url);
  const expiring=await openPage(url);
  const unsent='Please keep this unfinished response.';
  for(const page of [second,revoked,expiring]){
    if(page===expiring)await page.clock.install();
    await button(page,'Open shared draft').click();
    await page.locator('textarea').fill(unsent);
    await page.locator('input[type=checkbox]').check();
  }
  async function assertPreserved(page){
    await page.locator('textarea[readonly]').waitFor();
    assert.equal(await page.locator('textarea').inputValue(),unsent);
    assert.equal(await button(page,'Send one response').count(),0);
    assert.equal(await page.locator('input[type=checkbox]').count(),0);
    await page.close();
  }
  await c.locator('textarea').fill(reply);
  assert(await button(c,'Send one response').isDisabled());
  await c.locator('input[type=checkbox]').check();
  interrupted=true;
  await button(c,'Send one response').click();
  await wait(c,'Could not complete');
  assert.equal(await c.locator('textarea').inputValue(),reply);
  assert(await button(c,'Send one response').isDisabled());
  await c.locator('input[type=checkbox]').check();
  await button(c,'Send one response').click();
  await wait(c,'Further responses are closed');
  await button(second,'Send one response').click();
  await assertPreserved(second);
  const count=sent.length;
  await expiring.clock.fastForward(8*86400000);
  await assertPreserved(expiring);
  assert.equal(sent.length,count);
  assert(!sent.some(s=>s.includes('calendar')||s.includes('clay@example.org')||s.includes(recovery.split('.')[1])));
  console.log('PASS separate mobile viewer, failed open/send, retry, consent reset, encrypted request bodies');
  await button(p,'Check for replies').click();
  await wait(p,reply);
  await button(p,'Place in Reply for review').click();
  await button(p,'Undo placement').click();
  await wait(p,'Place in Reply for review');
  await p.close();
  await c.close();
  const m=await openPage(home,390);
  await button(m,'Open menu').click();
  await button(m,'My briefs').click();
  const manage=m.locator('.br-share');
  await manage.locator('> summary').click();
  await manage.locator('input[type=password]').fill(recovery);
  await button(m,'Check code').click();
  await wait(m,reply);
  assert.equal(await button(m,'Place in Reply for review').count(),0);
  m.once('dialog',d=>d.accept());
  await button(m,'Revoke link').click();
  await wait(m,'Access revoked');
  await button(revoked,'Send one response').click();
  await revoked.getByRole('alert').waitFor();
  assert(!(await revoked.locator('body').innerText()).includes('Workshop calendar'));
  await assertPreserved(revoked);
  console.log('PASS unsent replies retained on concurrent answer, expiry and revocation');
  const late=await openPage(url);
  await button(late,'Open shared draft').click();
  await wait(late,'Link expired');
  assert.equal(await late.locator('textarea').count(),0);
  assert.deepEqual(errors,[]);
  console.log('PASS owner review, undo, fresh profile recovery, revoke and denied reopen');
} finally {
  if(recovery) {
    const [id,,owner]=recovery.split('.');
    await fetch(relay,{method:'POST',headers:{Origin:home,'Content-Type':'application/json'},body:JSON.stringify({action:'revoke',owner,id})});
  }
  await b.close();
}
