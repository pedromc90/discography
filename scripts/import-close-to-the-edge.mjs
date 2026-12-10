import {mkdir,writeFile,readFile,access} from 'node:fs/promises';
import sharp from 'sharp';
const dir='public/albums/close-to-the-edge',release='1725216e-1939-426d-9fa6-521b1ce8acfc';
const ids={cover:'10789155724',back:'10789157634',disc:'35699790270',booklet:['10789159854','10789160595','10789161647','10789163356']};
await mkdir(dir+'/booklet',{recursive:true});
async function download(id){
 const urls=['https://coverartarchive.org/release/'+release+'/'+id+'-1200.jpg','https://archive.org/download/mbid-'+release+'/mbid-'+release+'-'+id+'.jpg','https://coverartarchive.org/release/'+release+'/'+id+'.jpg'];
 for(let attempt=0;attempt<3;attempt++)for(const url of urls)try{
  const r=await fetch(url,{signal:AbortSignal.timeout(30000),headers:{'User-Agent':'Discoteca personal album artwork/1.0'}});
  if(!r.ok)throw Error('HTTP '+r.status);
  const b=Buffer.from(await r.arrayBuffer()),m=await sharp(b).metadata();
  if(!m.width||!m.height||m.width<200||m.height<200)throw Error('Invalid scan');
  console.log('SCAN',id,m.width,m.height);return b;
 }catch(e){console.warn(id,String(e));}
 throw Error('Could not retrieve scan '+id);
}
async function save(name,buf,size=1200){await sharp(buf).rotate().resize({width:size,height:size,fit:'inside',withoutEnlargement:true}).webp({quality:92}).toFile(dir+'/'+name);}
const required=['cover.webp','back.webp','disc.webp','spine.webp','booklet-back.webp','booklet/02.webp','booklet/03.webp','booklet/04.webp'];
const exists=await Promise.all(required.map(p=>access(dir+'/'+p).then(()=>true,()=>false)));
if(exists.every(Boolean)){console.log('Existing archived scans retained');process.exit(0);}
const cover=await download(ids.cover),back=await download(ids.back),disc=await download(ids.disc);
await save('cover.webp',cover);await save('cover-small.webp',cover,400);
await save('back.webp',back);await save('disc.webp',disc);await save('disc-small.webp',disc,400);
const bm=await sharp(back).metadata();
await sharp(back).extract({left:0,top:0,width:Math.round(bm.width*.048),height:bm.height}).resize(90,720,{fit:'fill'}).webp({quality:94}).toFile(dir+'/spine.webp');
let count=1;
for(let i=0;i<ids.booklet.length;i++){
 const b=await download(ids.booklet[i]),m=await sharp(b).metadata(),ratio=m.width/m.height;
 if(i===ids.booklet.length-1){await save('booklet-back.webp',b);count++;}
 else {await save('booklet/0'+(i+2)+'.webp',b,1600);count+=ratio>3.4?4:ratio>1.45?2:1;}
}
const file='public/albums/collection.json',config=JSON.parse(await readFile(file,'utf8'));
config.albums.find(a=>a.id==='close-to-the-edge').bookletPageCount=count;
await writeFile(file,JSON.stringify(config,null,2)+'\n');
