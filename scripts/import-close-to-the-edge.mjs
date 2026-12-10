import {mkdir,writeFile,readFile,access,rm} from 'node:fs/promises';
import sharp from 'sharp';
const dir='public/albums/close-to-the-edge',release='1725216e-1939-426d-9fa6-521b1ce8acfc';
const ids={cover:'10789155724',back:'10789157634',disc:'35699790270',booklet:['10789159854','10789161647','10789160595','10789163356']};
await mkdir(dir+'/booklet',{recursive:true});
async function download(id){
 const urls=['https://coverartarchive.org/release/'+release+'/'+id+'.jpg','https://archive.org/download/mbid-'+release+'/mbid-'+release+'-'+id+'.jpg'];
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
const required=['artwork-v2.json','cover.webp','back.webp','disc.webp','spine.webp','booklet-back.webp','booklet/02.webp','booklet/03.webp','booklet/04.webp'];
const exists=await Promise.all(required.map(p=>access(dir+'/'+p).then(()=>true,()=>false)));
if(exists.every(Boolean)){console.log('Existing archived scans retained');process.exit(0);}
const cover=await download(ids.cover),back=await download(ids.back),disc=await download(ids.disc);
await save('cover.webp',cover,4096);await save('cover-small.webp',cover,400);
await save('back.webp',back);await save('disc.webp',disc);await save('disc-small.webp',disc,400);
const bm=await sharp(back).metadata();
// Reference the actual photographed jewel-case shell from the approved Rush shelf.
const markup=await readFile('src/shelf-markup.html','utf8');
const match=markup.match(/class="cd rush"[^>]*><img src="data:image\/[^;]+;base64,([^"]+)"/);
if(!match)throw Error('Rush shell reference missing');
const shell=Buffer.from(match[1],'base64'),sm=await sharp(shell).metadata();
const W=144,H=Math.round(W*sm.height/sm.width),padX=Math.round(W*.13),padY=Math.round(H*.024);
const paperW=W-2*padX,paperH=H-2*padY;
// The right-hand printed spine reads in the same direction as the Rush spine.
// Crop only the spine (not the green rear panel) and keep the paper proportion.
const cropW=Math.round(bm.width*.040);
const paper=await sharp(back).extract({left:bm.width-cropW,top:0,width:cropW,height:bm.height}).resize({width:paperW,height:paperH,fit:'contain',background:'#121c16'}).modulate({brightness:.91,saturation:.86}).png().toBuffer();
const light=Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="'+paperW+'" height="'+paperH+'"><defs><linearGradient id="s"><stop stop-color="#000" stop-opacity=".32"/><stop offset=".13" stop-color="#e0c8ad" stop-opacity=".17"/><stop offset=".31" stop-color="#fff" stop-opacity=".02"/><stop offset=".83" stop-color="#000" stop-opacity=".04"/><stop offset="1" stop-color="#000" stop-opacity=".42"/></linearGradient></defs><rect width="100%" height="100%" fill="url(#s)"/></svg>');
await sharp(shell).resize(W,H,{fit:'fill'}).composite([{input:paper,left:padX,top:padY},{input:light,left:padX,top:padY}]).webp({quality:96}).toFile(dir+'/spine.webp');
console.log('SPINE',W,H,'photographed Rush shell and original Yes print');
let count=1;const native=[];
for(let i=0;i<ids.booklet.length;i++){
 const b=await download(ids.booklet[i]),m=await sharp(b).metadata(),ratio=m.width/m.height;native.push({id:ids.booklet[i],width:m.width,height:m.height});
 if(i===ids.booklet.length-1){await save('booklet-back.webp',b,4096);count++;}
 else {await save('booklet/0'+(i+2)+'.webp',b,4096);count+=ratio>3.4?4:ratio>1.45?2:1;}
}
const file='public/albums/collection.json',config=JSON.parse(await readFile(file,'utf8'));
const album=config.albums.find(a=>a.id==='close-to-the-edge');album.bookletPageCount=count;
album.sources.bookletFormat='All eight archived pages of Atlantic Europe 1994; centre artwork placed between lyric spreads based on the visible staples. Full-size scans retained up to 4096px; no invented content.';
album.sources.bookletNativeDimensions=native;
await writeFile(file,JSON.stringify(config,null,2)+'\n');

await writeFile(dir+'/artwork-v2.json',JSON.stringify({version:2,native},null,2)+'\n');
// Regenerate only the changed case after the new spine has been saved.
await Promise.all(['close-to-the-edge.webp','close-to-the-edge-front.webp'].map(name=>rm('public/shelf-motion/'+name,{force:true})));
