import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const config=JSON.parse(await readFile('public/albums/collection.json','utf8'));
const expected=config.albums.map(a=>[a.id==='rush-2112'?'rush':a.id==='its-blitz'?'blitz':a.id,a.id]);
import { chromium } from 'playwright';
const browser=await chromium.launch({headless:true,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--disable-dev-shm-usage']});
const base=process.env.DISCOTECA_URL||'http://127.0.0.1:5173/';
try {
 const target=process.env.NEW_ALBUM_ID||'crime-of-the-century';
 const selected=expected.find(([,id])=>id===target);assert.ok(selected,'new album in catalog');
 const neighbor=expected.find(([,id])=>id==='permanent-waves');
 const cases=[[1024,768,selected],[390,844,selected],[1024,768,neighbor]].filter(x=>x[2]);
 for(const [width,height,entry] of cases) {
  const page=await browser.newPage({viewport:{width,height},deviceScaleFactor:1});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(base);
  const shelf=page.locator('.discoteca-shelf-frame');
  await page.waitForFunction(()=>window.scene?.ready&&!window.scene.viewBusy(),undefined,{timeout:600000});
  await page.evaluate(()=>window.__initialScene=window.scene);
  await page.waitForFunction(()=>document.querySelector('.discoteca-shelf-frame')?.dataset.atlasesReady==='true',undefined,{timeout:60000});
  assert.equal(await shelf.locator('.cd').count(),expected.length,'only catalog CDs appear');
  assert.equal(await shelf.locator('.cd.blitz').count(),0,'reference CD removed');
  // Every spine is checked in every viewport, but only the new album and a
  // previously failing neighbor get the complete physical journey.
  for(const [slug] of expected){
   const img=shelf.locator('.cd.'+slug+' img');await img.evaluate(el=>el.decode());
   assert.ok(await img.evaluate(el=>el.naturalWidth>0&&el.naturalHeight>0));
   assert.ok(await shelf.locator('.cd.'+slug).isVisible());
  }
  for(const [slug,id] of [entry]){
   await shelf.locator('.cd.'+slug).click();
   await page.waitForFunction(slug=>document.querySelector('.discoteca-shelf-frame')?.getAttribute('data-physical-case')===slug,slug,{timeout:90000});
   await shelf.locator('.physical-shelf-case').waitFor({state:'visible',timeout:10000});
   await page.waitForFunction(slug=>{const host=document.querySelector('.discoteca-shelf-frame');return host?.dataset.motionDone===slug&&host.dataset.angleFrame==='48';},slug,{timeout:30000});
   assert.equal(await shelf.locator('.flight-'+slug).evaluate(el=>getComputedStyle(el).opacity),'0','no overlapping flat cover');
   assert.equal(await shelf.locator('.physical-shelf-case').evaluate(el=>el.getContext('webgl2')),null,'no live WebGL during flight');
   console.log('PASS physical sequence',slug,width,height);
   await shelf.locator('.cover-'+slug).click({timeout:60000});
   await page.waitForFunction(id=>window.scene?.opened>=0&&!window.scene.viewBusy()&&location.hash.includes(id+'/open'),id,{timeout:150000});
   assert.equal(await page.evaluate(()=>window.scene===window.__initialScene),true,'reader instance unchanged');
   assert.equal(page.context().pages().length,1,'no new tab');
   await page.locator('.shelf-return-button').click({timeout:90000});
   await page.waitForFunction(slug=>document.querySelector('.discoteca-shelf-frame')?.dataset.physicalCase===slug,slug,{timeout:15000});
   await page.waitForFunction(slug=>document.querySelector('.discoteca-shelf-frame')?.getAttribute('data-returned')===slug,slug,{timeout:30000});
   await shelf.locator('.cd.'+slug).waitFor({state:'visible',timeout:10000});
   assert.ok(await shelf.locator('.cd.'+slug).isVisible(),'returned to shelf');
   assert.equal(await page.evaluate(()=>window.scene===window.__initialScene),true,'reader still mounted after return');
  }
  assert.deepEqual(errors,[]);
  console.log('PASS targeted shelf integration',entry[1],width,height);
  await page.close();
 }
}finally{await browser.close();}
