import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { browserTest } from './support.mjs';

const data=async name=>JSON.parse(await readFile(new URL('../public/'+name,import.meta.url),'utf8'));
const {rows:dev}=await data('evaluation.json');
const {jpeg75}=await data('trials.json');
const {standard,extended,lite}=await data('validation.json');
const field=await data('field.json');
const runs={fresh:field.standard,previous:field.previous,gpt:field.gpt,gptBefore:field.previousGPT,
  standard,extended,lite,dev,jpeg75};
const flags=(r,include)=>r.high+r.signed+(include?r.possible:0);
const fields=['signed','high','possible','low','uncertain','n'];

// A partial run must never look like a complete comparison.
assert.equal(extended.length,4);
assert.equal(jpeg75.length,2);
for (const trial of [extended,lite,jpeg75]) {
  const original=trial===jpeg75?dev:standard;
  for (const [i,row] of trial.entries()) {
    assert.equal(row.group,original[i].group);
    assert.equal(row.n,original[i].n);
    for (const include of [true,false]) {
      const {raised,cleared}=include?row.inclusive:row.strict;
      assert.equal(flags(original[i],include)+raised-cleared,flags(row,include));
    }
  }
}

await browserTest(async({browser,url})=>{
  const errors=[];
  for (const [width,height] of [[320,568],[390,844],[1440,900]]) {
    const phone=width<600;
    const page=await browser.newPage({
      viewport:{width,height},hasTouch:phone,isMobile:phone,reducedMotion:'reduce',
      colorScheme:width===390?'dark':'light',
    });
    page.setDefaultTimeout(15000);
    page.on('pageerror',error=>errors.push(error.message));
    await page.goto(url);
    await page.evaluate(()=>document.fonts.ready);
    if (width===320) await page.evaluate(()=>{document.documentElement.style.fontSize='150%'});
    const layout=async()=>{
      const overflow=await page.evaluate(()=>[
        document.documentElement,...document.querySelectorAll('.chart,.test-row,.run-choice,dialog[open],#article table')
      ].filter(el=>el.scrollWidth>el.clientWidth+1).map(el=>el.id||el.className||el.tagName));
      assert.deepEqual(overflow,[],'Overflow at '+width+'px in '+overflow.join(', '));
    };
    const method=page.locator('#testMethod');
    const include=page.locator('#includePossible');
    const groups=page.locator('#testGroups button');
    const select=async button=>phone?button.tap():button.press('Enter');
    const readout=async(name,offset)=>{
      const included=await include.isChecked();
      const rows=runs[name].slice(offset,offset+2);
      for (const [index,prefix] of ['ai','camera'].entries()) {
        const row=rows[index];
        const total=flags(row,included);
        assert.equal(await page.innerText('#'+prefix+'Total'),total+' of '+row.n);
        const change=page.locator('#'+prefix+'Change');
        assert.equal(await change.isVisible(),'inclusive' in row);
        const bar=page.locator('#'+prefix+'Band');
        assert.equal(await bar.evaluate(el=>Number(el.style.getPropertyValue('--amount'))),total/row.n);
        if (!('inclusive' in row)) continue;
        const {raised,cleared}=included?row.inclusive:row.strict;
        const previous=flags((name==='jpeg75'?dev:standard)[index+offset],included);
        assert.equal((await change.innerText()).replace(/\s+/g,' '),
          'Standard '+previous+' · '+raised+' added · '+cleared+' cleared');
        const base=page.locator('#'+prefix+'Base');
        assert.equal(await base.evaluate(el=>Number(el.style.getPropertyValue('--amount'))),previous/row.n);
      }
      await layout();
    };
    assert.equal(await method.inputValue(),'fresh');
    for (const name of Object.keys(runs)) {
      await method.selectOption(name);
      await readout(name,0);
      await include.press('Space');
      await readout(name,0);
      await include.press('Space');
    }
    assert.match(await page.innerText('#testConditions'),/75/);
    await select(groups.last());
    assert.equal(await method.inputValue(),'fresh');
    assert(await method.locator('option[value="jpeg75"]').isDisabled());
    await readout('fresh',2);
    assert(await method.locator('option[value="gpt"]').isDisabled());
    await method.selectOption('previous');
    await readout('previous',2);
    await method.selectOption('extended');
    await readout('extended',2);
    await include.press('Space');
    await readout('extended',2);
    await select(groups.first());
    assert.equal(await method.inputValue(),'extended');
    await readout('extended',0);

    const open=page.locator('.bench [data-info=results]');
    await select(open);
    const picker=page.locator('#breakdownMethod');
    assert.equal(await picker.inputValue(),'extended');
    for (const [name,rows] of Object.entries(runs)) {
      await picker.selectOption(name);
      const tables=page.locator('#breakdown table');
      assert.equal(await tables.count(),rows.length/2);
      for(let i=0;i<rows.length;i+=2) {
        const cells=await tables.nth(i/2).locator('tbody td').allTextContents();
        assert.deepEqual(cells,fields.flatMap(key=>[String(rows[i][key]),String(rows[i+1][key])]));
      }
      await layout();
    }
    await page.keyboard.press('Escape');
    assert(!await page.isVisible('#more'));
    assert.equal(await method.inputValue(),'extended');
    assert(await open.evaluate(el=>document.activeElement===el));
    assert.equal(await page.locator('#aiBand').evaluate(el=>getComputedStyle(el).transitionDuration),'0s');
    await page.close();
  }
  assert.deepEqual(errors,[]);
  console.log('Paired runs, flag thresholds, JPEG availability, outcome tables and keyboard/touch checks passed');
});
