import assert from 'node:assert/strict';
import {chromium} from 'playwright';
const browser=await chromium.launch({headless:true,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--disable-dev-shm-usage']});
try{
 const page=await browser.newPage({viewport:{width:390,height:844},deviceScaleFactor:3,hasTouch:true,isMobile:true});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('http://127.0.0.1:5173/#/close-to-the-edge/booklet');
 await page.waitForFunction(()=>window.scene?.bookletShown && window.scene.magazine?.pageCount===8,undefined,{timeout:240000});
 await page.waitForFunction(()=>{const s=window.scene;return s.magazine.visiblePages.every(n=>s.cases[s.reading].bookletSources[n].image?.width===4096)},undefined,{timeout:240000});
 const proof=await page.evaluate(()=>{const s=window.scene;return {dpr:s.renderer.getPixelRatio(),width:s.renderer.domElement.width,height:s.renderer.domElement.height,pages:s.magazine.visiblePages,filters:s.magazine.visiblePages.map(n=>s.cases[s.reading].bookletSources[n].minFilter)}});
 assert.equal(proof.dpr,3);
 assert.equal(proof.width,1170);
 assert.ok(proof.filters.every(n=>n===1007));
 await page.waitForFunction(()=>!window.scene.viewBusy(),undefined,{timeout:240000});
 await page.evaluate(()=>window.scene.turnPage(1));
 await page.waitForFunction(()=>{const s=window.scene;return s.magazine.visiblePages.some(n=>n>0)&&s.magazine.visiblePages.every(n=>s.cases[s.reading].bookletSources[n].image?.width===4096)},undefined,{timeout:240000});
 assert.equal(await page.getByRole('button',{name:'Ampliar encarte'}).count(),0);
 assert.deepEqual(errors,[]);
 console.log('PASS native physical booklet clarity',JSON.stringify(proof));
}finally{await browser.close()}
