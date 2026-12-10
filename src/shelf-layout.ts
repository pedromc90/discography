import type { Album } from './collection';
export const shelfSlug=(id:string)=>id==='rush-2112'?'rush':id==='its-blitz'?'blitz':id;
export function sortedShelf(albums:Album[]){return [...albums].sort((a,b)=>a.artist.localeCompare(b.artist,'en')||Number(a.year)-Number(b.year)||a.title.localeCompare(b.title,'en'));}
export function prepareShelf(doc:Document,albums:Album[]){
  const shelf=doc.querySelector('.shelf')!, main=doc.querySelector('main')!,style=doc.querySelector('style')!;
  const list=sortedShelf(albums);
  const templates=['.cd.blitz','.flight-blitz','.return-area-blitz','.cover-blitz','.blitz-detail'].map(sel=>doc.querySelector(sel)!);
  const rules:string[]=[];
  for(const [i,album] of list.entries()){
    const slug=shelfSlug(album.id),left=4.179728+i*3.866249,origin=left+1.880878;
    rules.push('.cd.'+slug+'{left:'+left+'cqh}.flight-'+slug+'{--origin:'+origin+'cqh}');
    if(slug==='rush'){
      const spine=new URL('spine.webp',album.cover!).href;
      doc.querySelector<HTMLImageElement>('.cd.rush img')!.src=spine;
      doc.querySelector<HTMLImageElement>('.flight-rush .spine img')!.src=spine;
      continue;
    }
    if(slug==='blitz')continue;
    if(!/^[a-z0-9-]+$/.test(slug))throw Error('Invalid shelf album id');
    for(const state of [slug,'return-'+slug]){const target=doc.createElement('span');target.className='target';target.id=state;main.before(target);}
    const [cd,box,area,link,detail]=templates.map(node=>node.cloneNode(true) as HTMLElement);
    for(const node of [cd,box,area,link,detail]){
      node.className=node.className.replaceAll('blitz',slug);
      for(const el of [node,...node.querySelectorAll<HTMLElement>('*')])for(const attr of ['href','aria-label','alt']){
        const value=el.getAttribute(attr);
        if(value)el.setAttribute(attr,value.replaceAll('its-blitz',album.id).replaceAll('blitz',slug).replaceAll('Yeah Yeah Yeahs — It’s Blitz!',album.artist+' — '+album.title).replaceAll('It’s Blitz!',album.title));
      }
    }
    const spine=new URL('spine.webp',album.cover!).href;
    cd.querySelector('img')!.src=spine;box.querySelector<HTMLImageElement>('.spine img')!.src=spine;
    box.querySelector<HTMLImageElement>('.front img')!.src=album.cover!;box.querySelector('.front span')!.textContent=album.artist+' — '+album.title;
    box.style.setProperty('--tone',album.color??'#252521');box.style.setProperty('--fallback','#eeeeee');
    detail.querySelector('h2')!.textContent=album.title;detail.querySelector('p')!.textContent=album.artist+' · '+album.year;
    shelf.append(cd,box,area,link);main.append(detail);
    const a='#'+slug+':target~main ',r='#return-'+slug+':target~main ';
    rules.push(a+'.flight-'+slug+'{display:block;animation:pull 1.25s cubic-bezier(.37,.06,.24,1) both}',a+'.cd.'+slug+'{visibility:hidden}',a+'.shade{display:block}',a+'.'+slug+'-detail{display:flex}',a+'.cover-'+slug+','+a+'.return-area-'+slug+'{display:block;animation:enable-cover 1.25s steps(1,end) both}',r+'.flight-'+slug+'{display:block;animation:put-back 1.25s cubic-bezier(.37,.06,.24,1) reverse both,retire-flight 1.25s steps(1,end) forwards}',r+'.cd.'+slug+'{animation:restore-photo 1.25s steps(1,end) both}',r+'.shade{display:block;animation:shade-out 1.25s ease both}','@media(prefers-reduced-motion:reduce){'+r+'.cd.'+slug+'{animation-duration:.01s!important}'+r+'.shade{display:none}}');
  }
  const activeSlugs=new Set(list.map(a=>shelfSlug(a.id)));
  for(const slug of ['rush','blitz']){
    if(activeSlugs.has(slug))continue;
    for(const sel of ['.cd.'+slug,'.flight-'+slug,'.return-area-'+slug,'.cover-'+slug,'.'+slug+'-detail','#'+slug,'#return-'+slug])doc.querySelector(sel)?.remove();
  }
  if(list.length!==2||list[1]?.id!=='its-blitz')doc.querySelector('.side')?.remove();
  style.textContent+='\n'+rules.join('\n');
}
