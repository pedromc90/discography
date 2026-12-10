import {mkdir,writeFile,readFile,access,rm} from 'node:fs/promises';
import sharp from 'sharp';
const dir='public/albums/permanent-waves',release='189dbb9e-a7f6-3815-9b93-3734c0fe1513';
const ids={cover:'22108419446',back:'22108421085',disc:'22108421928',booklet:['22108422677','22108423517'],tray:'22108424455'};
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
const paper=await sharp(back).extract({left:bm.width-cropW,top:0,width:cropW,height:bm.height}).resize({width:paperW,height:paperH,fit:'contain',background:'#d7d4ca'}).modulate({brightness:.91,saturation:.86}).png().toBuffer();
const light=Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="'+paperW+'" height="'+paperH+'"><defs><linearGradient id="s"><stop stop-color="#000" stop-opacity=".32"/><stop offset=".13" stop-color="#e0c8ad" stop-opacity=".17"/><stop offset=".31" stop-color="#fff" stop-opacity=".02"/><stop offset=".83" stop-color="#000" stop-opacity=".04"/><stop offset="1" stop-color="#000" stop-opacity=".42"/></linearGradient></defs><rect width="100%" height="100%" fill="url(#s)"/></svg>');
await sharp(shell).resize(W,H,{fit:'fill'}).composite([{input:paper,left:padX,top:padY},{input:light,left:padX,top:padY}]).webp({quality:96}).toFile(dir+'/spine.webp');
console.log('SPINE',W,H,'photographed Rush shell and original Permanent Waves print');

const original=await Promise.all(ids.booklet.map(download));
const tray=await download(ids.tray);await save('tray.webp',tray,1600);
const panels=[];
for(let i=0;i<original.length;i++){
 const b=await sharp(original[i]).rotate().toBuffer(),m=await sharp(b).metadata();
 await save('booklet/source-'+(i+1)+'.webp',b,8192);
 const n=Math.max(1,Math.round(m.width/m.height));
 if(n>4||Math.abs(m.width/m.height-n)>.35)throw Error('Unexpected booklet proportions: '+m.width+'x'+m.height);
 const row=[];
 for(let j=0;j<n;j++){
  const x=Math.round(j*m.width/n),right=Math.round((j+1)*m.width/n);
  row.push(await sharp(b).extract({left:x,top:0,width:right-x,height:m.height}).png().toBuffer());
 }
 panels.push(row);
}
// Determine the outer foldout from the actual cover rather than hard-coding scan order.
async function thumb(b){return sharp(b).resize(32,32,{fit:'fill'}).removeAlpha().raw().toBuffer();}
const ref=await thumb(cover);let best={score:Infinity,i:-1,j:-1};
for(let i=0;i<panels.length;i++)for(let j=0;j<panels[i].length;j++){
 const b=await thumb(panels[i][j]);let sum=0;for(let k=0;k<ref.length;k++)sum+=Math.abs(ref[k]-b[k]);
 const score=sum/ref.length;if(score<best.score)best={score,i,j};
}
let pages,order;
if(best.score<35&&panels[best.i].length>=2){
 const outer=panels[best.i],inner=panels[1-best.i];
 const backIndex=best.j===0?outer.length-1:best.j-1;
 pages=[cover,...inner,...outer.filter((_,j)=>j!==best.j&&j!==backIndex),outer[backIndex]];
 order='Outer foldout identified by cover similarity; inner panels left to right, remaining outer panel(s), rear panel.';
}else{
 pages=[cover,...panels.flat()];order='Separate front and all archived booklet panels in archive order; rear page identity not independently verified.';
}
if(pages.length<2||pages.length%2!==0)throw Error('Odd or invalid booklet page count; manual scan order review needed: '+pages.length);
await mkdir(dir+'/booklet-hd',{recursive:true});
const hd=[];
for(let i=0;i<pages.length;i++){
 const name=String(i+1).padStart(2,'0')+'.webp';
 await sharp(pages[i]).resize(4096,4096,{fit:'contain',background:'#f2efe8',kernel:'lanczos3'}).sharpen({sigma:1.2,m1:.3,m2:2,x1:2,y2:8,y3:12}).webp({quality:95}).toFile(dir+'/booklet-hd/'+name);
 hd.push('booklet-hd/'+name);
}
await save('booklet-back.webp',pages.at(-1),4096);
const file='public/albums/collection.json',config=JSON.parse(await readFile(file,'utf8'));
const album={id:'permanent-waves',artist:'Rush',title:'Permanent Waves',year:'1980',kind:'Studio album',cover:'cover.webp',coverSmall:'cover-small.webp',disc:'disc.webp',discSmall:'disc-small.webp',back:'back.webp',bookletBack:'booklet-back.webp',bookletScans:[],bookletHD:hd,bookletPageCount:pages.length,bookletFit:'contain',bookletPartial:true,color:'#b0a89b',accent:'#8a3832',motif:'waves',spotify:'3nUNxSh2szhmN7iifAKv5i',tracks:[{title:'The Spirit of Radio',length:300},{title:'Freewill',length:324},{title:'Jacob’s Ladder',length:451},{title:'Entre Nous',length:277},{title:'Different Strings',length:228},{title:'Natural Science',length:560}],musicbrainz:{releaseGroup:'664ffb4c-8178-3f99-b0d3-0bab3a51f793',release},sources:{official:'https://www.rush.com/albums/permanent-waves/',artwork:'https://musicbrainz.org/release/'+release+'/cover-art',edition:'Mercury UK 1997, 534 630-2',bookletFormat:order,bookletHDMethod:'Original scans, Lanczos resizing and conservative luminance sharpening; no invented artwork.',scanIds:ids}};
config.albums=config.albums.filter(a=>a.id!==album.id);config.albums.push(album);
await writeFile(file,JSON.stringify(config,null,2)+'\n');
await writeFile(dir+'/artwork-v2.json',JSON.stringify({release,ids,order,best,pageCount:pages.length},null,2)+'\n');
console.log('Imported Permanent Waves',pages.length,'pages',best,order);
