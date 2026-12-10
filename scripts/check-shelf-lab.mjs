import assert from 'node:assert/strict';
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
  for(const [slug,id] of [['rush','rush-2112'],['blitz','its-blitz']]){
   await shelf.locator('.cd.'+slug).click();
   await page.waitForFunction(slug=>document.querySelector('.discoteca-shelf-frame')?.getAttribute('data-physical-case')===slug,slug,{timeout:30000});
   await shelf.locator('.physical-shelf-case').waitFor({state:'visible',timeout:10000});
   await page.screenshot({path:'shelf-'+slug+'-'+width+'x'+height+'.png'});
   await shelf.locator('.cover-'+slug).click({timeout:15000});
   await page.waitForFunction(id=>window.scene?.opened>=0&&!window.scene.viewBusy()&&location.hash.includes(id+'/open'),id,{timeout:150000});
   assert.equal(await page.evaluate(()=>window.scene===window.__initialScene),true,'reader instance unchanged');
   assert.equal(page.context().pages().length,1,'no new tab');
   await page.locator('.shelf-return-button').click();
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
