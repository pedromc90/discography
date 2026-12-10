// Prepare same-origin textures for the Rush 2112 companion booklet.
// The four source scans were inspected; a failed download uses clearly labelled reconstruction.
// No full song lyrics are copied. Original album art belongs to its respective rights holders.
import sharp from 'sharp';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
const dir='public/albums/rush-2112';
await mkdir(dir+'/booklet',{recursive:true});
const root='https://cygnus-x1.net/links/rush/images/albums/';
const xml=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
function page(title,lines=[],opts={}){
  const bg=opts.bg||'#11131c', accent=opts.accent||'#d65359';
  const rows=lines.map((s,i)=>'<text x="64" y="'+(205+i*57)+'" font-family="sans-serif" font-size="25" fill="#e8e4df">'+xml(s)+'</text>').join('');
  return Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="900" height="900" viewBox="0 0 900 900"><rect width="900" height="900" fill="'+bg+'"/><path d="M64 98H836" stroke="'+accent+'" stroke-width="3"/><text x="64" y="71" font-size="19" letter-spacing="5" font-family="sans-serif" fill="#b8b9c9">RUSH / 2112</text><text x="64" y="155" font-family="serif" font-size="44" fill="'+accent+'">'+xml(title)+'</text>'+rows+'<path d="M64 804H836" stroke="#62646e"/><text x="64" y="850" font-family="sans-serif" font-size="16" fill="#b8b9c9">SCAN STATUS · NOT ORIGINAL PRINT</text></svg>');
}
const coverFallback=page('2112',['Rush','1976','Artwork unavailable — reconstructed cover']);
const discFallback=Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="900" height="900"><defs><linearGradient id="s" x2="1" y2="1"><stop stop-color="#b3b8bc"/><stop offset=".3" stop-color="#e9e5df"/><stop offset=".7" stop-color="#98a8b0"/><stop offset="1" stop-color="#d7d8d6"/></linearGradient></defs><rect width="900" height="900" fill="#f7f7f7"/><circle cx="450" cy="450" r="444" fill="url(#s)" stroke="#73777c" stroke-width="4"/><text x="450" y="200" font-family="sans-serif" font-size="52" text-anchor="middle" fill="#222">RUSH</text><text x="450" y="272" font-family="serif" font-size="72" text-anchor="middle" fill="#a12c3a">2112</text><text x="450" y="695" font-size="20" font-family="sans-serif" text-anchor="middle" fill="#333">RECONSTRUCTED DISC</text><circle cx="450" cy="450" r="100" fill="#ddd" stroke="#555"/><circle cx="450" cy="450" r="57" fill="#f7f7f7"/></svg>');
async function get(name,fallback){
  try{
    const res=await fetch(root+name,{signal:AbortSignal.timeout(12000)});
    if(!res.ok)throw Error('HTTP '+res.status);
    const data=Buffer.from(await res.arrayBuffer());
    if(data.length>15000000)throw Error('image too large');
    const meta=await sharp(data).metadata();
    if(!meta.width||!meta.height||meta.width<250)throw Error('invalid image');
    console.log('2112 artwork OK: '+name+' '+meta.width+'x'+meta.height);
    return data;
  }catch(e){ console.warn('2112 artwork fallback: '+name+' '+e.message); return fallback; }
}
const [cover,disc,back,inside]=await Promise.all([
  get('2112-cover-ss.jpg',coverFallback),
  get('2112-cd-s.jpg',discFallback),
  get('2112-back-s.jpg',page('Track listing',['2112','A Passage to Bangkok','The Twilight Zone','Lessons','Tears','Something for Nothing'])),
  get('2112-1-s.jpg',null)
]);
async function texture(buf,path,size=900){ await sharp(buf).resize(size,size,{fit:'contain',background:'#101116'}).webp({quality:91}).toFile(dir+'/'+path); }
await Promise.all([texture(cover,'cover.webp'),texture(cover,'cover-small.webp',320),texture(disc,'disc.webp'),texture(disc,'disc-small.webp',320),texture(back,'back.webp'),texture(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="900" height="900"><rect width="900" height="900" fill="#f1eee7"/></svg>'),'booklet-back.webp')]);
// Only actual available interior scans. If unavailable, do not fabricate a page.
const manifest='public/albums/collection.json';
const collection=JSON.parse(await readFile(manifest,'utf8'));
const album=collection.albums.find(a=>a.id==='rush-2112');
if(inside){
  await sharp(inside).resize({width:1800,height:900,fit:'inside',withoutEnlargement:true}).webp({quality:94}).toFile(dir+'/booklet/02.webp');
  const info=await sharp(inside).metadata();
  const panels=info.width/info.height>3.4?4:info.width/info.height>1.45?2:1;
  album.bookletScans=['booklet/02.webp'];
  album.bookletPageCount=panels+2+((panels+1)%2===0?1:0);
}else{
  album.bookletScans=[];album.bookletPageCount=2;
  console.warn('2112 original interior scan unavailable; showing only available cover.');
}
await writeFile(manifest,JSON.stringify(collection,null,2)+'\n');
console.log('Discoteca albums:',collection.albums.map(a=>a.id).join(', '),'2112 booklet pages:',album.bookletPageCount);
