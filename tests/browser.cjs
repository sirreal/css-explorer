'use strict';

const {test} = require('node:test');
const assert = require('node:assert/strict');
const {pathToFileURL} = require('node:url');
const {resolve} = require('node:path');
const playwright = require('playwright');
const url = pathToFileURL(resolve(__dirname,'../site/index.html')).href;

for (const engine of ['chromium','firefox','webkit']) {
  test(engine, async t => {
    const browser = await playwright[engine].launch();
    t.after(() => browser.close());
    const page = await browser.newPage();
    const errors = [], requests = [];
    const blocked = [];
    page.on('console',msg => {
      if (/content.security.policy/i.test(msg.text())) blocked.push(msg.text());
    });
    page.on('pageerror',e => errors.push(e.message));
    // Chromium reports a request event even when CSP blocks network access.
    await page.route(/^https?:/, route => {
      requests.push(route.request().url());
      return route.abort();
    });
    page.on('dialog', dialog => dialog.dismiss());
    await page.goto(url);
    await page.waitForSelector('#syntax tbody tr');
    const read = sel => page.locator(sel).textContent();
    const css = value => page.fill('#source',value);
    const mode = value => page.selectOption('#mode',value);
    assert.match(await read('#output'),/margin: 12px;/);
    await page.locator('#output span').first().hover();
    assert.equal(await page.locator('#results .active').count(),2);
    await page.locator('#results tbody tr').nth(1).click();
    assert.equal(await page.evaluate(() => {
      const s = document.querySelector('#source');
      return s.value.slice(s.selectionStart,s.selectionEnd);
    }),String.raw`\63 olor: #463aca`);
    await css('color:red;');
    await page.click('#pin');
    await css('color: red;');
    assert.match(await read('#summary'),/Same serialization · tokens differ · 0 resolved changes/);
    assert.match(await read('#changes'),/whitespace/);
    await css('color:navy;');
    assert.match(await read('#summary'),/Serialization differs/);
    assert.match(await read('#changes'),/rgb\(0, 0, 128\)/);
    await page.click('#pin');
    assert.ok(await page.locator('#comparison').isHidden());
    await css('color:red; color:bogus');
    assert.equal(await read('#output'),'color: red;');
    assert.match(await read('#results'),/Ignored/);
    await css('color:red; color:var(--missing)');
    await page.click('#second');
    assert.match(await read('#results'),/rgb\(0, 128, 128\)/);
    await css('--v:"a;b"; margin:1px 1px;');
    await page.click('#first');
    assert.equal(await page.locator('#results tbody tr').count(),2);
    await page.click('#use');
    assert.match(await page.inputValue('#source'),/margin: 1px;/);
    await mode('sheet');
    await css('@media (min-width:1px){.card {color:navy}}');
    assert.match(await read('#results'),/CSSMediaRule/);
    await page.click('#components');
    assert.match(await read('#syntax'),/simple-block/);
    await mode('rule');
    await css('.card { color: red }');
    await css('b { color: blue }');
    assert.equal(await page.locator('#results tbody tr').count(),1);
    assert.equal(await read('#output'),'b { color: blue; }');
    await css('a{}b{}');
    assert.match(await read('#status'),/SyntaxError/);
    assert.equal(await page.locator('#results tbody tr').count(),0);
    await mode('selector');
    await css('b');
    await css('.card');
    assert.match(await read('#status'),/true/);
    assert.equal(await page.locator('#results tbody tr').count(),1);
    await mode('value');
    await css('red');
    assert.match(await read('#status'),/true/);
    await page.click('#share');
    assert.match(page.url(),/#mode=value/);
    await page.reload();
    await page.waitForSelector('#syntax tbody tr');
    assert.equal(await page.inputValue('#source'),'red');
    const shared = page.url();
    await page.locator('.skip').press('Enter');
    assert.equal(await page.evaluate(() => document.activeElement.id),'main');
    assert.equal(page.url(),shared);
    assert.equal(await page.inputValue('#source'),'red');
    await mode('sheet');
    await css('@import "https://example.org/a"; body{background:url(https://example.org/b)} /* </style><script>throw 1</script> */');
    await page.waitForTimeout(120);
    assert.deepEqual(requests,[]);
    for (const path of ['a','b']) {
      assert.ok(blocked.some(message => message.includes('https://example.org/' + path)),JSON.stringify(blocked));
    }
    await page.setViewportSize({width:360,height:640});
    assert.equal(await page.evaluate(() => document.body.scrollWidth <= innerWidth),true);
    assert.deepEqual(errors,[]);
  });
}
