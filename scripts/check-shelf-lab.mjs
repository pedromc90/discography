import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const config=JSON.parse(await readFile('public/albums/collection.json','utf8'));
const expected=config.albums.map(a=>[a.id==='rush-2112'?'rush':a.id==='its-blitz'?'blitz':a.id,a.id]);
import { chromium } from 'playwright';
const browser=await chromium.launch({headless:true,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--disable-dev-shm-usage']});
const base=process.env.DISCOTECA_URL||'http://127.0.0.1:5173/';
try {
 for(const [width,height] of [[1024,768],[390,844]]) {
  const page=await browser.newPage({viewport:{width,height},deviceScaleFactor:1});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(base);
  const shelf=page.locator('.discoteca-shelf-frame');
  await page.waitForFunction(()=>window.scene?.ready&&!window.scene.viewBusy(),undefined,{timeout:150000});
  await page.evaluate(()=>window.__initialScene=window.scene);
  await page.waitForFunction(()=>document.querySelector('.discoteca-shelf-frame')?.dataset.atlasesReady==='true',undefined,{timeout:60000});
  assert.equal(await shelf.locator('.cd').count(),expected.length,'only catalog CDs appear');
  assert.equal(await shelf.locator('.cd.blitz').count(),0,'reference CD removed');
  for(const [slug,id] of expected){
   await shelf.locator('.cd.'+slug).click();
   await page.waitForFunction(slug=>document.querySelector('.discoteca-shelf-frame')?.getAttribute('data-physical-case')===slug,slug,{timeout:30000});
   await shelf.locator('.physical-shelf-case').waitFor({state:'visible',timeout:10000});
   await page.waitForFunction(slug=>{const host=document.querySelector('.discoteca-shelf-frame');return host?.dataset.motionDone===slug&&host.dataset.angleFrame==='48';},slug,{timeout:30000});
   assert.equal(await shelf.locator('.flight-'+slug).evaluate(el=>getComputedStyle(el).opacity),'0','no overlapping flat cover');
   assert.equal(await shelf.locator('.physical-shelf-case').evaluate(el=>el.getContext('webgl2')),null,'no live WebGL during flight');
   console.log('PASS physical sequence',slug,width,height);
   await shelf.locator('.cover-'+slug).click({timeout:15000});
   await page.waitForFunction(id=>window.scene?.opened>=0&&!window.scene.viewBusy()&&location.hash.includes(id+'/open'),id,{timeout:150000});
   assert.equal(await page.evaluate(()=>window.scene===window.__initialScene),true,'reader instance unchanged');
   assert.equal(page.context().pages().length,1,'no new tab');
   if(id==='close-to-the-edge'){
    await page.evaluate(()=>window.scene.openBooklet());
    await page.getByRole('button',{name:'Ampliar encarte'}).waitFor({state:'visible',timeout:150000});
    await page.getByRole('button',{name:'Ampliar encarte'}).click();
    const reader=page.getByRole('dialog',{name:'Leitura ampliada do encarte'});
    await reader.waitFor({state:'visible'});
    await reader.getByRole('button',{name:'Ampliar zoom'}).click();
    await reader.locator('.reader-sheet.is-zoomed').waitFor({state:'visible'});
    assert.equal(await reader.locator('.reader-paper>img').first().evaluate(async img=>{await img.decode();return Math.max(img.naturalWidth,img.naturalHeight)===4096;}),true);
    await reader.getByRole('button',{name:'Fechar ×'}).click();
    await page.evaluate(()=>window.scene.closeBooklet());
    await page.waitForFunction(()=>!window.scene.viewBusy(),undefined,{timeout:150000});
    console.log('PASS enlarged booklet reading',width,height);
   }
   await page.locator('.shelf-return-button').click();
   await page.waitForFunction(slug=>document.querySelector('.discoteca-shelf-frame')?.dataset.physicalCase===slug,slug,{timeout:15000});
   await page.waitForFunction(slug=>document.querySelector('.discoteca-shelf-frame')?.getAttribute('data-returned')===slug,slug,{timeout:30000});
   await shelf.locator('.cd.'+slug).waitFor({state:'visible',timeout:10000});
   assert.ok(await shelf.locator('.cd.'+slug).isVisible(),'returned to shelf');
   assert.equal(await page.evaluate(()=>window.scene===window.__initialScene),true,'reader still mounted after return');
  }
  assert.deepEqual(errors,[]);
  console.log('PASS shelf integration',width,height);
  await page.close();
 }
}finally{await browser.close();}
