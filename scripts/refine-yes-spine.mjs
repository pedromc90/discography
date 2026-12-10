import {readFile,writeFile,access,rm} from 'node:fs/promises';
import sharp from 'sharp';
const dir='public/albums/close-to-the-edge';
const marker=dir+'/spine-v3.json';
if(await access(marker).then(()=>true,()=>false))process.exit(0);
// Approved photographic shell, unchanged, with just the original printed artist/title.
const markup=await readFile('src/shelf-markup.html','utf8');
const match=markup.match(/class="cd rush"[^>]*><img src="data:image\/[^;]+;base64,([^"]+)"/);
if(!match)throw Error('Rush shell reference missing');
const shell=Buffer.from(match[1],'base64'),sm=await sharp(shell).metadata();
const W=144,H=Math.round(W*sm.height/sm.width),px=Math.round(W*.13),py=Math.round(H*.024);
const pw=W-2*px,ph=H-2*py;
const rear=await readFile(dir+'/back.webp'),m=await sharp(rear).metadata();
const cw=Math.round(m.width*.040),top=Math.round(m.height*.315),bottom=Math.round(m.height*.847);
const title=await sharp(rear).extract({left:m.width-cw,top,width:cw,height:bottom-top})
 .resize({width:pw-4,height:Math.round(ph*.92),fit:'contain',background:'#17221e'}).modulate({brightness:.94,saturation:.88}).png().toBuffer();
const tm=await sharp(title).metadata();
const paper=await sharp({create:{width:pw,height:ph,channels:3,background:'#17221e'}}).composite([{input:title,left:Math.floor((pw-tm.width)/2),top:Math.floor((ph-tm.height)/2)}]).png().toBuffer();
const gloss=Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="'+pw+'" height="'+ph+'"><defs><linearGradient id="s"><stop stop-color="#000" stop-opacity=".28"/><stop offset=".13" stop-color="#ead9bf" stop-opacity=".14"/><stop offset=".31" stop-color="#fff" stop-opacity=".02"/><stop offset=".83" stop-color="#000" stop-opacity=".04"/><stop offset="1" stop-color="#000" stop-opacity=".32"/></linearGradient></defs><rect width="100%" height="100%" fill="url(#s)"/></svg>');
await sharp(shell).resize(W,H,{fit:'fill'}).composite([{input:paper,left:px,top:py},{input:gloss,left:px,top:py}]).webp({quality:96}).toFile(dir+'/spine.webp');
await writeFile(marker,JSON.stringify({version:3,source:'Original right printed spine, artist/title only, no retypesetting, original Rush shell'},null,2)+'\n');
await Promise.all(['close-to-the-edge.webp','close-to-the-edge-front.webp'].map(n=>rm('public/shelf-motion/'+n,{force:true})));
console.log('SPINE V3',W,H,'original artist/title only');
