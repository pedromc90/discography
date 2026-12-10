// Derived reading textures. Preserve the original scans and approved neural 4K masters.
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import sharp from 'sharp';
const root='public/albums/close-to-the-edge';
const pages=JSON.parse(await readFile(root+'/booklet-hd/metadata.json','utf8'));
if(pages.length!==8)throw Error('Expected eight original pages');
await Promise.all(['booklet-hd-crisp','booklet-preview-crisp'].map(d=>mkdir(root+'/'+d,{recursive:true})));
for(const {page} of pages){
 const name=String(page).padStart(2,'0')+'.webp',src=root+'/booklet-hd/'+name;
 // libvips sharpens the L channel, with separate flat and edge gains. Wide-radius
 // source detail and the display-size texture are sharpened independently.
 const buffer=await sharp(src).sharpen({sigma:2.2,m1:0.35,m2:2.8,x1:2,y2:10,y3:16}).webp({quality:96}).toBuffer();
 await writeFile(root+'/booklet-hd-crisp/'+name,buffer);
 await sharp(buffer).resize(1536,1536,{kernel:'lanczos3'}).sharpen({sigma:0.85,m1:0.25,m2:1.8,x1:2,y2:8,y3:12}).webp({quality:94}).toFile(root+'/booklet-preview-crisp/'+name);
 console.log('CRISP',page,4096,4096);
}
await writeFile(root+'/booklet-hd-crisp/metadata.json',JSON.stringify({version:16,pages:pages.length,method:'Luminance-only edge sharpening; native display DPR during physical booklet; no new text'},null,2)+'\n');

// Generate lightweight reading previews for every archived HD booklet.
const collection=JSON.parse(await readFile('public/albums/collection.json','utf8'));
for(const album of collection.albums){
 if(album.id==='close-to-the-edge'||!album.bookletHD?.length)continue;
 const folder='public/albums/'+album.id;
 await mkdir(folder+'/booklet-preview',{recursive:true});
 for(const path of album.bookletHD){
  const name=path.split('/').at(-1);
  await sharp(folder+'/'+path).resize(1536,1536,{kernel:'lanczos3'}).sharpen({sigma:.85,m1:.25,m2:1.8,x1:2,y2:8,y3:12}).webp({quality:94}).toFile(folder+'/booklet-preview/'+name);
 }
 console.log('PREVIEW',album.id,album.bookletHD.length);
}
