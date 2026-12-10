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
   await shelf.locator('.cover-'+slug).click({timeout:60000});
   await page.waitForFunction(id=>window.scene?.opened>=0&&!window.scene.viewBusy()&&location.hash.includes(id+'/open'),id,{timeout:150000});
   assert.equal(await page.evaluate(()=>window.scene===window.__initialScene),true,'reader instance unchanged');
   assert.equal(page.context().pages().length,1,'no new tab');
   if(id==='close-to-the-edge' && !process.env.SPINE_ONLY){
    await page.evaluate(()=>window.scene.openBooklet());
    await page.waitForFunction(()=>window.scene.bookletShown && window.scene.magazine?.pageCount===8,undefined,{timeout:150000});
    assert.equal(await page.getByRole('button',{name:'Ampliar encarte'}).count(),0);
    await page.waitForFunction(()=>{const s=window.scene;return s.magazine.visiblePages.every(n=>s.cases[s.reading].bookletSources[n].image?.width===4096)},undefined,{timeout:150000});
    await page.evaluate(()=>window.scene.turnPage(1));
    await page.waitForFunction(()=>{const s=window.scene;return s.magazine.visiblePages.some(n=>n>0)&&s.magazine.visiblePages.every(n=>s.cases[s.reading].bookletSources[n].image?.width===4096)},undefined,{timeout:150000});
    assert.ok(await page.evaluate(()=>window.scene.hdActive.size<=2));
    await page.evaluate(()=>window.scene.closeBooklet());
    await page.waitForFunction(()=>!window.scene.viewBusy()&&window.scene.reading<0,undefined,{timeout:150000});
    assert.equal(await page.evaluate(()=>window.scene.hdActive.size),0);
    console.log('PASS original physical booklet native 4096 textures, page turn and release',width,height);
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
