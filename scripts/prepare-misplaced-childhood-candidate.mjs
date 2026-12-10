// Candidate generation only: never changes catalog, other albums, or alias.
import {mkdir,writeFile,readFile} from 'node:fs/promises';
import sharp from 'sharp';
const dir='public/albums/misplaced-childhood';
const ids={cover:'35576945584',back:'35576946650',disc:'35576960306',tray:'35576959580',outer:'35576948325',interior:['35576949477','35576950681','35576951834','35576953138','35576954600','35576955985','35576956874','35576957631','35576958469']};
const original=id=>readFile('scans/'+id+'.jpg');
await mkdir(dir+'/booklet-hd',{recursive:true});
await mkdir(dir+'/booklet',{recursive:true});
async function save(name,buf,size){await sharp(buf).rotate().resize({width:size,height:size,fit:'inside',withoutEnlargement:true}).webp({quality:94}).toFile(dir+'/'+name);}
const [cover,back,disc,tray]=await Promise.all([ids.cover,ids.back,ids.disc,ids.tray].map(original));
await save('cover.webp',cover,4096);await save('cover-small.webp',cover,400);
await save('back.webp',back,2000);await save('disc.webp',disc,2000);await save('disc-small.webp',disc,400);await save('tray.webp',tray,2000);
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


await rebuild({id:'misplaced-childhood',fill:.78,brightness:.94,warm:[2,1,0]});
async function split(id){
 const b=await sharp(await original(id)).rotate().toBuffer(),m=await sharp(b).metadata();
 if(Math.abs(m.width/m.height-2)>.1)throw Error('unexpected spread '+id);
 const x=Math.round(m.width/2);
 return await Promise.all([[0,x],[x,m.width-x]].map(([left,width])=>sharp(b).extract({left,top:0,width,height:m.height}).png().toBuffer()));
}
const [rear,front]=await split(ids.outer);
const pages=[front];
for(const id of ids.interior)pages.push(...await split(id));
pages.push(rear);
assert.equal(pages.length,20);
for(let i=0;i<pages.length;i++){
 const n=String(i+1).padStart(2,'0')+'.webp';
 await sharp(pages[i]).resize(4096,4096,{fit:'contain',background:'#191919',kernel:'lanczos3'}).sharpen({sigma:1.2,m1:.3,m2:2,x1:2,y2:8,y3:12}).webp({quality:95}).toFile(dir+'/booklet-hd/'+n);
}
await save('booklet-back.webp',rear,4096);
await writeFile(dir+'/source-review.json',JSON.stringify({ids,pageCount:20,sourceRun:48585901517,sourceArtifact:16422764353,editionEvidence:'2017 remaster/reissue credits, barcode 0190295825539, same archived scan set; verify release metadata and Spotify before catalog integration',pageOrder:'Outer right = page 1; nine interior spreads left-to-right in printed order 2-19; outer left = page 20',status:'Candidate only: review rendered spine and pages before integration'},null,2)+'\n');
