// Retouch the actual approved photographic jewel case, not a synthetic frame.
// Keep the 2112 photograph as master; other artwork uses the original printed inserts.
import sharp from 'sharp';
import {readFile,writeFile,mkdir,rm} from 'node:fs/promises';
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
async function originalBack(id,release,scan){
 const urls=['https://coverartarchive.org/release/'+release+'/'+scan+'.jpg','https://archive.org/download/mbid-'+release+'/mbid-'+release+'-'+scan+'.jpg'];
 for(const url of urls)try{
  const r=await fetch(url,{signal:AbortSignal.timeout(30000),headers:{'User-Agent':'Discoteca artwork preservation/1.0'}});
  if(!r.ok)throw Error('HTTP '+r.status);
  const b=Buffer.from(await r.arrayBuffer()),meta=await sharp(b).metadata();
  if(meta.width<1000||meta.height<700)throw Error('Not original scan');
  console.log('ORIGINAL',id,meta.width,meta.height);return b;
 }catch(e){console.warn(id,String(e));}
 console.warn('Using existing archived back scan for',id);
 return readFile('public/albums/'+id+'/back.webp');
}
async function save(id,raw){
 const folder='public/albums/'+id;
 await mkdir(folder,{recursive:true});
 await sharp(raw,{raw:{width:W,height:H,channels:3}}).webp({quality:98,effort:6}).toFile(folder+'/spine.webp');
 const info=await sharp(folder+'/spine.webp').metadata();assert.equal(info.width,W);assert.equal(info.height,H);
 console.log('SPINE',id,W,H);
}
// 2112: preserve the original photographic composition and warm shell.
// Use the sharpened image only in the central printed band, feathering into
// the untouched interpolated plastic. No changed text, color, or typography.
const rush=Buffer.from(orig);
for(let y=top;y<bottom;y++)for(let x=left;x<right;x++){
 const a=smooth(Math.min(x-left,right-1-x)/12)*smooth(Math.min(y-top,bottom-1-y)/18);
 const k=(y*W+x)*3;for(let c=0;c<3;c++)rush[k+c]=Math.round(orig[k+c]*(1-a)+masterHD[k+c]*a);
}
await save('rush-2112',rush);
// Print itself is taken from the right-hand ORIGINAL spine. No colored
// padding, no synthetic gradient, no enlarged cropped fragments of titles.
// The scan is extended only from its own dark edge pixels, under the real
// acrylic. Its complete type, catalog number, and label remain intact.
async function rebuild({id,release,scan,from,to,fill,brightness,warm}){
 const b=await originalBack(id,release,scan);
 const rotated=await sharp(b).rotate().toBuffer(),meta=await sharp(rotated).metadata();
 const start=Math.round(meta.width*from),end=Math.round(meta.width*to);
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
 await save(id,out);
}
await rebuild({id:'permanent-waves',release:'189dbb9e-a7f6-3815-9b93-3734c0fe1513',scan:'22108421085',from:.9625,to:.997,fill:.78,brightness:.89,warm:[3,1,0]});
await rebuild({id:'close-to-the-edge',release:'1725216e-1939-426d-9fa6-521b1ce8acfc',scan:'10789157634',from:.962,to:.997,fill:.78,brightness:.87,warm:[3,1,0]});
// Re-bake the physical cases using the identical improved spines.
for(const slug of ['rush','permanent-waves','close-to-the-edge'])for(const suffix of ['.webp','-front.webp'])await rm('public/shelf-motion/'+slug+suffix,{force:true});
await writeFile('public/albums/spines-v18.json',JSON.stringify({version:18,width:W,height:H,reference:'Original 2112 photograph; selective luminance sharpening; original printed spine scans with edge extension and measured photographic light field, no synthetic color bars.'},null,2)+'\n');
