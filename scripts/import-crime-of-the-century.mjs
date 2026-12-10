import {mkdir,writeFile,readFile,access,rm} from 'node:fs/promises';
import sharp from 'sharp';
const dir='public/albums/crime-of-the-century',release='ea2b692d-bdc0-42b1-9222-cbc13ea31239';
const ids={cover:'36665274371',back:'36665275399',disc:'36665280826',booklet:['36665276138','36665277185','36665278484','36665279387'],tray:'36665280145'};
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
import assert from 'node:assert/strict';
const markup=await readFile('src/shelf-markup.html','utf8');
const match=markup.match(/class="cd rush"[^>]*><img src="data:image\/[^;]+;base64,([^"]+)"/);
if(!match)throw Error('Original photographic master missing');
const master=Buffer.from(match[1],'base64');
const m=await sharp(master).metadata(),W=216,H=Math.round(W*m.height/m.width);
const orig=await sharp(master).resize(W,H,{kernel:'lanczos3'}).removeAlpha().raw().toBuffer();
const masterHD=await sharp(master).resize(W,H,{kernel:'lanczos3'}).sharpen({sigma:2.1,m1:.30,m2:2.1,x1:2,y2:9,y3:14}).removeAlpha().raw().toBuffer();
const med=a=>a.sort((x,y)=>x-y)[Math.floor(a.length/2)];
const lum=(r,g,b)=>.2126*r+.7152*g+.0722*b;
const clamp=(x,a=0,b=255)=>Math.min(b,Math.max(a,x));
const smooth=t=>{t=clamp(t,0,1);return t*t*(3-2*t);};
const px=(x,y,c)=>orig[(y*W+x)*3+c];
// The reference has warm acrylic rims and a dark printed paper insert. Sample
// the real light field away from the red/white 2112 lettering.
const left=Math.round(W*.135),right=Math.round(W*.865),top=Math.round(H*.034),bottom=Math.round(H*.966);
const pw=right-left,ph=bottom-top,profile=[];
for(let x=left;x<right;x++){
 const samples=[];for(let y=Math.round(H*.12);y<Math.round(H*.28);y+=4)samples.push(lum(px(x,y,0),px(x,y,1),px(x,y,2)));
 for(let y=Math.round(H*.72);y<Math.round(H*.89);y+=4)samples.push(lum(px(x,y,0),px(x,y,1),px(x,y,2)));
 profile.push(med(samples));
}
const base=med(profile.slice(Math.round(pw*.25),Math.round(pw*.75)));
async function saveSpine(id,raw){
 const folder='public/albums/'+id;
 await mkdir(folder,{recursive:true});
 await sharp(raw,{raw:{width:W,height:H,channels:3}}).webp({quality:98,effort:6}).toFile(folder+'/spine.webp');
 const info=await sharp(folder+'/spine.webp').metadata();assert.equal(info.width,W);assert.equal(info.height,H);
 console.log('SPINE',id,W,H);
}
async function rebuild({id,release,scan,from,to,fill,brightness,warm}){
 const b=back;
 const rotated=await sharp(b).rotate().toBuffer(),meta=await sharp(rotated).metadata();
 // Detect the printed right spine's fold seam from the actual scan.
 const raw=await sharp(rotated).removeAlpha().raw().toBuffer();
 let best=0,fold=Math.round(meta.width*.96);
 for(let x=Math.round(meta.width*.947);x<Math.round(meta.width*.975);x++){let score=0;for(let y=5;y<meta.height-5;y+=3){const k=(y*meta.width+x)*3;score+=Math.abs(lum(raw[k],raw[k+1],raw[k+2])-lum(raw[k-3],raw[k-2],raw[k-1]));}if(score>best){best=score;fold=x;}}
 const start=fold+Math.max(2,Math.round(meta.width*.002)),end=Math.round(meta.width*.997);
 console.log('SPINE CROP',meta.width,meta.height,start,end);
 const inkW=Math.round(pw*fill);
 const paper=await sharp(rotated).extract({left:start,top:0,width:end-start,height:meta.height})
 .resize(inkW,ph,{fit:'fill',kernel:'lanczos3'}).sharpen({sigma:1.0,m1:.25,m2:1.65,x1:2,y2:8,y3:10}).removeAlpha().raw().toBuffer();
 const out=Buffer.from(orig);
 // Centre the actual printed title rather than the scan's asymmetric cut edges.
 let sx=0,sw=0;for(let y=Math.round(ph*.34);y<Math.round(ph*.76);y++)for(let x=3;x<inkW-3;x++){const i=(y*inkW+x)*3;const l=lum(paper[i],paper[i+1],paper[i+2]);const w=Math.max(0,l-105);sx+=x*w;sw+=w;}
 const center=sw?sx/sw:inkW/2;const pad=clamp(pw/2-center,-5,pw-inkW+5);
 console.log('PRINT CENTRE',id,center,pad);
 for(let y=top;y<bottom;y++)for(let x=left;x<right;x++){
  const xx=x-left,yy=y-top,v=Math.round(xx-pad),u=clamp(v,0,inkW-1),k=(yy*inkW+u)*3,i=(y*W+x)*3;
  // A measured luminance profile of the original photograph provides the
  // acrylic edge falloff; do not lay a flat rectangular color over it.
  const light=clamp((profile[xx]+5)/(base+5),.65,1.33);
  const alpha=smooth((xx+1)/14)*smooth((pw-xx)/14)*smooth((yy+1)/11)*smooth((ph-yy)/11);
  for(let c=0;c<3;c++){
   let ink=paper[k+c];
   if(v<0||v>=inkW){let sum=0,n=0;for(let dy=-8;dy<=8;dy+=2)for(let dx=0;dx<3;dx++){const sy=clamp(yy+dy,0,ph-1),sx=v<0?dx:inkW-1-dx;sum+=paper[(sy*inkW+sx)*3+c];n++;}const t=smooth(Math.abs(v-u)/6);ink=ink*(1-t)+(sum/n)*t;}
   const value=ink*brightness*light+warm[c]*(.45+Math.max(0,light-1));
   out[i+c]=Math.round(clamp(orig[i+c]*(1-alpha)+value*alpha));
  }
 }
 await saveSpine(id,out);
}

await rebuild({id:'crime-of-the-century',release,scan:ids.back,from:.962,to:.997,fill:.78,brightness:.89,warm:[3,1,0]});

const original=await Promise.all(ids.booklet.map(download));
await save('tray.webp',await download(ids.tray),2000);
const rows=[];
for(let i=0;i<original.length;i++){
 const b=await sharp(original[i]).rotate().toBuffer(),m=await sharp(b).metadata();
 await save('booklet/source-'+(i+1)+'.webp',b,10000);
 const n=Math.max(1,Math.round(m.width/m.height));
 if(n>4||Math.abs(m.width/m.height-n)>.4)throw Error('Unexpected booklet scan proportions '+m.width+'x'+m.height);
 const row=[];
 for(let j=0;j<n;j++){const x=Math.round(j*m.width/n),right=Math.round((j+1)*m.width/n);row.push(await sharp(b).extract({left:x,top:0,width:right-x,height:m.height}).png().toBuffer());}
 rows.push(row);
}
async function thumb(b){return sharp(b).resize(48,48,{fit:'fill'}).removeAlpha().raw().toBuffer();}
const reference=await thumb(cover);let matchCover={score:Infinity,i:-1,j:-1};
for(let i=0;i<rows.length;i++)for(let j=0;j<rows[i].length;j++){const t=await thumb(rows[i][j]);let sum=0;for(let k=0;k<t.length;k++)sum+=Math.abs(t[k]-reference[k]);const score=sum/t.length;if(score<matchCover.score)matchCover={score,i,j};}
let pages,order;
if(matchCover.score<28&&rows[matchCover.i].length===2){
 const outer=rows[matchCover.i];pages=[cover,...rows.filter((_,i)=>i!==matchCover.i).flat(),outer[1-matchCover.j]];
 order='Outer spread matched to original cover; interior spreads retain archive order.';
}else if(matchCover.score<28&&rows[matchCover.i].length===1){
 pages=[cover,...rows.filter((_,i)=>i!==matchCover.i).flat()];order='Front matched; remaining archived panels in archive order.';
}else{
 pages=[cover,...rows.flat()];order='Original cover and archived panels in archive order; no inferred duplicate front.';
}
if(pages.length%2!==0||pages.length<4)throw Error('Booklet requires visual order review: '+pages.length+' panels '+JSON.stringify(matchCover));
await mkdir(dir+'/booklet-hd',{recursive:true});
const hd=[];
for(let i=0;i<pages.length;i++){const name=String(i+1).padStart(2,'0')+'.webp';await sharp(pages[i]).resize(4096,4096,{fit:'contain',background:'#191919',kernel:'lanczos3'}).sharpen({sigma:1.2,m1:.3,m2:2,x1:2,y2:8,y3:12}).webp({quality:95}).toFile(dir+'/booklet-hd/'+name);hd.push('booklet-hd/'+name);}
await save('booklet-back.webp',pages.at(-1),4096);
const file='public/albums/collection.json',config=JSON.parse(await readFile(file,'utf8'));
const album={id:'crime-of-the-century',artist:'Supertramp',title:'Crime of the Century',year:'1974',kind:'Studio album',cover:'cover.webp',coverSmall:'cover-small.webp',disc:'disc.webp',discSmall:'disc-small.webp',back:'back.webp',bookletBack:'booklet-back.webp',bookletScans:[],bookletHD:hd,bookletPageCount:pages.length,bookletFit:'contain',bookletPartial:true,color:'#14151b',accent:'#c3b8a1',motif:'rings',spotify:'3Fv4TJQ9iQ0DCLHv02122Z',tracks:[{title:'School',length:334},{title:'Bloody Well Right',length:271},{title:'Hide in Your Shell',length:408},{title:'Asylum',length:404},{title:'Dreamer',length:212},{title:'Rudy',length:440},{title:'If Everyone Was Listening',length:245},{title:'Crime of the Century',length:337}],musicbrainz:{releaseGroup:'c3749af5-0d0c-3ed1-b1c0-8b4a8f6c3436',release},sources:{artwork:'https://musicbrainz.org/release/'+release+'/cover-art',edition:'A&M Records US 2002, 069 493 346-2 (Technicolor Guadalajara)',bookletFormat:order,bookletHDMethod:'Archived scans, conservative luminance sharpening and 4096px reading textures; no invented pages.',scanIds:ids}};
config.albums=config.albums.filter(a=>a.id!==album.id);config.albums.push(album);
await writeFile(file,JSON.stringify(config,null,2)+'\n');
await writeFile(dir+'/artwork-v2.json',JSON.stringify({release,ids,order,matchCover,pageCount:pages.length},null,2)+'\n');
console.log('Imported Crime of the Century',pages.length,'pages',matchCover,order);
