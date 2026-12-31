// Run alongside local.mjs with Vite on port 5173. All outgoing POSTs are intercepted.
import {chromium} from 'playwright';
import assert from 'node:assert/strict';
const browser=await chromium.launch({channel:process.env.BRIEFREADY_BROWSER||'msedge'});
try {
  const page=await browser.newPage({viewport:{width:1024,height:576},reducedMotion:'reduce'});
  page.setDefaultTimeout(9000);
  const click=name=>page.getByRole('button',{name,exact:true}).first().click();
  const calls=[];
  await page.route('**/*',route=>{
    const req=route.request();
    if(req.method()!=='POST')return route.continue();
    calls.push(new URL(req.url()).pathname);
    return route.fulfill({status:429,headers:{'Retry-After':'3','Access-Control-Allow-Origin':'*',
      'Access-Control-Expose-Headers':'Retry-After'},json:{error:'rate_limited'}});
  });
  await page.goto('http://127.0.0.1:5173/');
  await click('Take a tour');
  const jump=page.locator('.tour-jump');
  const count=await jump.locator('option').count();
  assert(count>1);
  await page.setViewportSize({width:1536,height:735});
  const chapters=page.locator('.tour-index button');
  assert.equal(await chapters.count(),7);
  for (const [i,start] of [0,3,12,13,17,21,24].entries()) {
    await chapters.nth(i).focus();
    await page.keyboard.press('Enter');
    assert.equal(await jump.inputValue(),String(start));
    assert.equal(await chapters.nth(i).getAttribute('aria-current'),'step');
  }
  await page.setViewportSize({width:1024,height:576});
  await page.waitForFunction(()=>document.activeElement?.matches('[data-tour=play]'));
  console.log('PASS keyboard chapter navigation and active range');
  for(const [width,height] of [[1024,576],[1080,576],[1280,576],[360,640],[844,390]]){
    await page.setViewportSize({width,height});
    for(let i=0;i<count;i++){
      await jump.selectOption(String(i));
      await page.waitForFunction(n=>document.querySelector('#tour-heading span').textContent.startsWith(n+' /'),i+1);
      assert(await page.evaluate(()=>{
        const panel=document.querySelector('.tour-coach').getBoundingClientRect();
        return [...document.querySelectorAll('#tour-heading,.tour-copy p,.tour-controls > *')].every(el=>{
          const r=el.getBoundingClientRect();
          return r.height>10 && r.top>=panel.top && r.bottom<=innerHeight+1 &&
            r.left>=panel.left-1 && r.right<=panel.right+1 && el.scrollHeight<=el.clientHeight+4;
        });
      }), 'Clipped guide '+width+' step '+(i+1));
    }
  }
  console.log('PASS',count,'tour steps at five sizes');
  await page.keyboard.press('Escape');
  await page.setViewportSize({width:1024,height:576});
  await click('Settings');
  for(const [width,height] of [[1024,576],[360,640],[667,320]]){
    await page.setViewportSize({width,height});
    for(const tab of ['Profile','Preferences']){
      await page.locator('.studio-nav').getByText(tab,{exact:true}).click();
      await page.locator('.studio-options .studio-content').evaluate(el=>el.scrollTop=el.scrollHeight);
      for(const s of ['#studio-heading','.studio-options [type=submit]','.studio-options button[type=button]']){
        const r=await page.locator(s).boundingBox();
        assert(r && r.y>=0 && r.y+r.height<=height && r.x>=0 && r.x+r.width<=width,s+' '+width);
      }
    }
  }
  await page.keyboard.press('Escape');
  await page.setViewportSize({width:1024,height:576});
  console.log('PASS settings actions, headings and escape');
  await click('Create a brief');
  const text='Please build a website with a schedule and registration form for a fictional kite festival. No checkout.';
  await page.locator('#client-request-input').fill(text);
  const move=async direction=>page.locator('.step-pager button').nth(direction).click();
  await move(1);
  const panel=page.locator('.brief-analysis').first();
  await panel.locator('button').first().click();
  for(const input of await panel.locator('input').all()) await input.check();
  await panel.locator('.btn-primary').click();
  await page.getByRole('timer').first().waitFor();
  assert.match(await page.getByRole('timer').first().innerText(),/in [1-3]s/);
  assert(await panel.locator('.btn-primary').isDisabled());
  await move(1);
  await move(1);
  const share=page.locator('.br-share');
  await share.locator('> summary').click();
  await share.locator('input[type=checkbox]').check();
  await click('Create link');
  await share.getByRole('timer').waitFor();
  assert.match(await share.getByRole('timer').innerText(),/in [1-3]s/);
  await share.getByRole('timer').waitFor({state:'hidden'});
  await share.locator('input[type=checkbox]').check();
  assert(await share.getByText('Create link',{exact:true}).isEnabled());
  await move(1);await move(1);
  assert(await page.locator('.step-pager button').last().isDisabled());
  for(let i=0;i<5;i++)await move(0);
  assert.equal(await page.locator('#client-request-input').inputValue(),text);
  assert.deepEqual(calls,['/review','/exchange']);
  console.log('PASS both simulated cooldowns, no automatic retry, pager and preserved input');
}finally{await browser.close()}
