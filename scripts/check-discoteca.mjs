// Browser regression checks for the two-album Discoteca library. No Spotify credentials required.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
const browser=await chromium.launch({headless:true,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--disable-dev-shm-usage']});
const base=process.env.DISCOTECA_URL||'http://127.0.0.1:5173/';
try{
 const viewports=process.env.TEST_VIEWPORT?[process.env.TEST_VIEWPORT.split('x').map(Number)]:[[1024,768],[390,844]];
 const albums=[['rush-2112',2],['its-blitz',12]].filter(([id])=>!process.env.TEST_ALBUM||id===process.env.TEST_ALBUM);
 for(const [width,height] of viewports){
  for(const [id,count] of albums){
   const page=await browser.newPage({viewport:{width,height},deviceScaleFactor:1});
   const errors=[];page.on('pageerror',e=>errors.push(e.message));
   let stage='initialise';
   const wait=async(fn,label)=>{stage=label;try{await page.waitForFunction(fn,undefined,{timeout:150000});}catch(e){console.error('FAILED',id,width+'x'+height,stage,await page.evaluate(()=>{const s=window.scene;return s?{ready:s.ready,busy:s.viewBusy(),opened:s.opened,reading:s.reading,read:s.read,shown:s.bookletShown,magazineReady:s.magazineReady,bookletLoaded:s.cases[s.reading]?.bookletLoaded,bookletReady:s.cases[s.reading]?.bookletReady,insertReady:s.cases[s.reading]?.insertReady,page:s.magazine?.page,turning:s.magazine?.turning}:null;}));await page.screenshot({path:'regression-failure.png'}).catch(()=>{});throw e;}};
   await page.emulateMedia({reducedMotion:'no-preference'});
   await page.goto(base+'#/');
   await page.locator('.shelf-cd').first().waitFor({timeout:60000});
   assert.equal(await page.locator('.shelf-cd').count(),2,'shelf contains both albums');
   assert.deepEqual(await page.locator('.shelf-cd').evaluateAll(nodes=>nodes.map(node=>node.dataset.album)),['rush-2112','its-blitz'],'alphabetical artist grouping');
   // The cabinet must not react to pointer movement; all stored cases remain still.
   await page.waitForTimeout(1500);
   const before=await page.locator('.shelf-stage canvas').screenshot();
   await page.mouse.move(width-8,8);
   await page.waitForTimeout(300);
   const after=await page.locator('.shelf-stage canvas').screenshot();
   assert.ok(before.equals(after),'shelf image is stationary when the pointer moves');
   await page.screenshot({path:'shelf-preview.png'});
   await page.locator('[data-album="'+id+'"]').click();
   await page.waitForURL('**/#/'+id,{timeout:60000});
   await wait(()=>window.scene?.ready&&!window.scene.viewBusy(),'selected case');
   await page.evaluate(()=>window.scene.open());
   await wait(()=>window.scene?.ready&&!window.scene.viewBusy()&&window.scene.opened>=0,'case open');
   assert.equal(await page.evaluate(()=>window.scene.albums.length),1,'only the selected 3D album is loaded');
   await page.evaluate(()=>window.scene.openBooklet());
   await wait(()=>window.scene?.bookletShown&&!window.scene.viewBusy(),'booklet loaded');
   assert.equal(await page.evaluate(()=>window.scene.magazine.pageCount),count,id+' page count');
   if(id==='rush-2112'){
    const images=await page.evaluate(()=>window.scene.cases[window.scene.reading].bookletSources.map(source=>{const image=source.image||source.src?.image||source;return [image.width,image.height];}));
    assert.equal(images.length,2);
    assert.ok(images.every(([w,h])=>w>2&&h>2),'no transparent dummy pages');
   }
   await page.evaluate(()=>window.scene.turnPage(1));
   await wait(()=>window.scene.magazine?.page>0&&!window.scene.magazine.turning,'first turn');
   await page.evaluate(()=>window.scene.turnTo(window.scene.magazine.pageCount-1));
   await wait(()=>{const m=window.scene.magazine;return m&&!m.turning&&m.visiblePages.includes(m.pageCount-1);},'last printed side');
   await page.evaluate(()=>window.scene.turnPage(1));
   await page.waitForTimeout(500);
   assert.ok(await page.evaluate(()=>{const m=window.scene.magazine;return !m.turning&&m.visiblePages.includes(m.pageCount-1);}), 'last side must not wrap');
   await page.evaluate(()=>window.scene.turnPage(-1));
   await wait(()=>{const m=window.scene.magazine;return m&&!m.turning&&!m.visiblePages.includes(m.pageCount-1);},'reverse last turn');
   await page.evaluate(()=>window.scene.closeBooklet());
   await wait(()=>window.scene.reading<0&&!window.scene.viewBusy());
   await page.evaluate(()=>window.scene.insert());
   await wait(()=>window.scene.seated&&!window.scene.viewBusy());
   await page.evaluate(()=>{window.scene.setPlaying(true);window.scene.openBooklet();});
   await wait(()=>window.scene.bookletShown&&!window.scene.viewBusy());
   assert.ok(await page.evaluate(()=>{const s=window.scene;return s.seated&&s.inPlayer&&s.playing&&!s.cases[s.listening].disc.group.visible;}),'player stays active and hidden during reading');
   await page.evaluate(()=>window.scene.closeBooklet());
   await wait(()=>window.scene.reading<0&&!window.scene.viewBusy());
   assert.ok(await page.evaluate(()=>{const s=window.scene;return s.seated&&s.playing&&s.cases[s.listening].disc.group.visible;}),'player returns with music state intact');
   await page.evaluate(()=>window.scene.eject());
   await wait(()=>window.scene.listening<0&&!window.scene.viewBusy());
   assert.ok(await page.evaluate(()=>window.scene.cases[window.scene.opened].disc.group.visible),'disc visible in case');
   assert.deepEqual(errors,[],'browser exceptions');
   console.log('PASS',id,width+'x'+height);
   await page.close();
  }
 }
}finally{await browser.close();}
