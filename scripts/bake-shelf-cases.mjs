// Bake the physical angles once, on CI, not on the user's tablet.
import assert from 'node:assert/strict';
import { mkdir,writeFile,readFile,access } from 'node:fs/promises';
import { chromium } from 'playwright';
import sharp from 'sharp';
const base=process.env.DISCOTECA_URL||'http://127.0.0.1:5173/';
const out='public/shelf-motion';
await mkdir(out,{recursive:true});
const browser=await chromium.launch({headless:true,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--disable-dev-shm-usage']});
try {
 const page=await browser.newPage({viewport:{width:1024,height:768},deviceScaleFactor:1});
 page.on('pageerror',e=>console.error('BAKE page error',e.message));
 await page.goto(base);
 await page.waitForFunction(()=>window.scene?.ready&&!window.scene.viewBusy()&&window.scene.cases.every(c=>c.artLoaded&&c.insertReady),undefined,{timeout:180000});
 const config=JSON.parse(await readFile('public/albums/collection.json','utf8'));
 for(const {id} of config.albums){
  const slug=id==='rush-2112'?'rush':id==='its-blitz'?'blitz':id;
  try{await access(out+'/'+slug+'.webp');await access(out+'/'+slug+'-front.webp');continue;}catch{}
  const result=await page.evaluate(async({slug,id})=>{
   const preview=window.scene.createShelfCasePreview(420);
   const spine=document.querySelector('.discoteca-shelf-frame').shadowRoot.querySelector('.flight-'+slug+' .spine img');
   await spine.decode();
   preview.setSpine(spine);
   const w=preview.canvas.width,h=preview.canvas.height;
   const atlas=document.createElement('canvas');atlas.width=w*7;atlas.height=h*7;
   const ctx=atlas.getContext('2d');
   try {
    for(let i=0;i<49;i++){
     if(!preview.draw(id,(1-i/48)*Math.PI/2))throw Error('No original case for '+id);
     ctx.drawImage(preview.canvas,(i%7)*w,Math.floor(i/7)*h);
     // Let the main reader settle and the software GPU drain between batches.
     if(i%7===6)await new Promise(r=>setTimeout(r,0));
    }
    const sheet=atlas.toDataURL('image/png').split(',')[1];
    preview.resize(840);
    if(!preview.draw(id,0))throw Error('No final front');
    return {sheet,front:preview.canvas.toDataURL('image/png').split(',')[1],w,h};
   } finally {preview.destroy();}
  },{slug,id});
  assert.equal(result.w,420);assert.equal(result.h,370);
  for(const [name,data] of [[slug+'.webp',result.sheet],[slug+'-front.webp',result.front]]){
   const file=Buffer.from(data,'base64');
   const meta=await sharp(file).metadata();
   assert.ok(meta.hasAlpha,'transparent background');
   const stats=await sharp(file).stats();
   assert.ok(stats.channels[3].min===0&&stats.channels[3].max>200,'nonempty case and clear background');
   const encoded=await sharp(file).webp({quality:94,alphaQuality:100,effort:5}).toBuffer();
   await writeFile(out+'/'+name,encoded);
   console.log('BAKED',name,meta.width,meta.height,encoded.length,'bytes');
  }
 }
}finally{await browser.close();}
