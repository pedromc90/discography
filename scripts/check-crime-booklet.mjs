import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {chromium} from 'playwright';
import sharp from 'sharp';
const cfg=JSON.parse(await readFile('public/albums/collection.json','utf8'));
const album=cfg.albums.find(a=>a.id==='crime-of-the-century');
assert.ok(album);assert.equal(album.tracks.length,8);
assert.equal(album.bookletHD.length,album.bookletPageCount);
for(const path of album.bookletHD){const m=await sharp('public/albums/'+album.id+'/'+path).metadata();assert.equal(m.width,4096);assert.equal(m.height,4096);}
const browser=await chromium.launch({headless:true,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--disable-dev-shm-usage']});
try{
 const page=await browser.newPage({viewport:{width:390,height:844},deviceScaleFactor:3,hasTouch:true,isMobile:true});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('http://127.0.0.1:5173/#/crime-of-the-century/booklet');
 await page.waitForFunction(n=>window.scene?.bookletShown&&window.scene.magazine?.pageCount===n,album.bookletPageCount,{timeout:240000});
 await page.waitForFunction(()=>{const s=window.scene;return s.magazine.visiblePages.every(n=>s.cases[s.reading].bookletSources[n].image?.width===4096)},undefined,{timeout:240000});
 await page.waitForFunction(()=>!window.scene.viewBusy(),undefined,{timeout:240000});
 assert.equal(await page.evaluate(()=>window.scene.renderer.getPixelRatio()),3);
 await page.evaluate(()=>window.scene.turnPage(1));
 await page.waitForFunction(()=>{const s=window.scene;return s.magazine.visiblePages.some(n=>n>0)&&s.magazine.visiblePages.every(n=>s.cases[s.reading].bookletSources[n].image?.width===4096)},undefined,{timeout:240000});
 assert.deepEqual(errors,[]);
 console.log('PASS Crime of the Century booklet',album.bookletPageCount,'pages, Retina 4096 and physical page turn');
}finally{await browser.close()}
