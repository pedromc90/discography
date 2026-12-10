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
  return Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="900" height="900" viewBox="0 0 900 900"><rect width="900" height="900" fill="'+bg+'"/><path d="M64 98H836" stroke="'+accent+'" stroke-width="3"/><text x="64" y="71" font-size="19" letter-spacing="5" font-family="sans-serif" fill="#b8b9c9">RUSH / 2112</text><text x="64" y="155" font-family="serif" font-size="44" fill="'+accent+'">'+xml(title)+'</text>'+rows+'<path d="M64 804H836" stroke="#62646e"/><text x="64" y="850" font-family="sans-serif" font-size="16" fill="#b8b9c9">COMPANION BOOKLET · RECONSTRUCTION</text></svg>');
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
  get('2112-1-s.jpg',page('The band',['Geddy Lee','Alex Lifeson','Neil Peart']))
]);
const square=buf=>sharp(buf).resize(900,900,{fit:'contain',background:'#101116'}).png().toBuffer();
async function texture(buf,path,size=900){ await sharp(buf).resize(size,size,{fit:'contain',background:'#101116'}).webp({quality:91}).toFile(dir+'/'+path); }
await Promise.all([texture(cover,'cover.webp'),texture(cover,'cover-small.webp',320),texture(disc,'disc.webp'),texture(disc,'disc-small.webp',320),texture(back,'back.webp'),texture(back,'booklet-back.webp')]);
const spreads=[
  [page('Side one',['I. Overture','II. The Temples of Syrinx','III. Discovery','IV. Presentation','V. Oracle: The Dream','VI. Soliloquy','VII. Grand Finale']),page('Side two',['A Passage to Bangkok','The Twilight Zone','Lessons','Tears','Something for Nothing'])],
  [inside,page('Credits',['Geddy Lee · bass, vocals','Alex Lifeson · guitars','Neil Peart · drums, lyrics','Rush and Terry Brown · production','Hugh Syme · artwork','Recorded at Toronto Sound'])],
  [page('The year 2112',['A futuristic society controls art','and knowledge. A man discovers','an instrument and imagines','a world with creative freedom.','The seven-part suite follows','his confrontation with that order.']),page('Read along',['Read the official lyrics and','album notes at rush.com.','Official album page:','rush.com/albums/2112/','Use Spotify to hear the full album.'])]
];
for(let i=0;i<spreads.length;i++){const [left,right]=await Promise.all(spreads[i].map(square));await sharp({create:{width:1800,height:900,channels:3,background:'#101116'}}).composite([{input:left,left:0,top:0},{input:right,left:900,top:0}]).webp({quality:92}).toFile(dir+'/booklet/0'+(i+2)+'.webp');}
// Resolve real Apple track IDs rather than guessing; when unavailable the Spotify link still works.
try{
 const res=await fetch('https://itunes.apple.com/lookup?id=1445876680&entity=song&country=us',{signal:AbortSignal.timeout(10000)});
 if(!res.ok)throw Error('HTTP '+res.status);
 const json=await res.json();
 const tracks=json.results.filter(x=>x.wrapperType==='track'&&x.kind==='song'&&x.collectionId===1445876680).sort((a,b)=>a.trackNumber-b.trackNumber);
 if(tracks.length!==6)throw Error('unexpected track count');
 const path='public/albums/collection.json', data=JSON.parse(await readFile(path,'utf8')), album=data.albums.find(a=>a.id==='rush-2112');
 album.tracks.forEach((t,i)=>{if(tracks[i].previewUrl)t.apple=tracks[i].trackId; if(tracks[i].trackTimeMillis)t.length=Math.round(tracks[i].trackTimeMillis/1000);});
 await writeFile(path,JSON.stringify(data,null,2)+'\n');
 console.log('2112 Apple previews: '+tracks.filter(x=>x.previewUrl).length);
}catch(e){console.warn('2112 Apple preview lookup unavailable: '+e.message);}
