import { For, Show, createMemo, createSignal, onCleanup, onMount } from 'solid-js';
import { A, useNavigate } from '@solidjs/router';
import type { Album, Collection } from './collection';
import { galleryPath } from './collection';
import './shelf.css';

// Sort artists and releases independently of the source file's order. Optional ISO dates
// preserve chronology when an artist has several releases in the same year.
export function organizeShelf(albums: Album[]) {
  const collator = new Intl.Collator('pt-BR', { sensitivity: 'base', numeric: true });
  const groups = new Map<string, Album[]>();
  for (const album of albums) {
    const key = album.artist.normalize('NFC').trim();
    const list = groups.get(key) ?? [];
    list.push(album);
    groups.set(key, list);
  }
  return [...groups.entries()].sort(([a], [b]) => collator.compare(a,b)).map(([artist, list]) => ({
    artist,
    albums: list.sort((a,b) => (a.releaseDate || a.year).localeCompare(b.releaseDate || b.year) || collator.compare(a.title,b.title))
  }));
}

let shelfScroll = 0;
let lastPicked = '';
export function Shelf(props: {collection: Collection}) {
  const navigate = useNavigate();
  const groups = createMemo(() => organizeShelf(props.collection.albums));
  const [picked, setPicked] = createSignal('');
  let shelf!: HTMLElement;
  let flying!: HTMLDivElement;
  let alive = true;
  let flight: Animation | undefined;
  let timer = 0;
  onMount(() => {
    document.title = 'Discoteca · Estante';
    shelf.scrollTop = shelfScroll;
    if (lastPicked) {
      const target = Array.from(shelf.querySelectorAll<HTMLButtonElement>('[data-album]')).find(node => node.dataset.album === lastPicked);
      target?.focus({preventScroll:true});
    }
  });
  onCleanup(() => {
    alive = false;
    flight?.cancel();
    window.clearTimeout(timer);
  });
  const open = (album: Album, event: MouseEvent) => {
    if (picked()) return;
    const button = event.currentTarget as HTMLButtonElement;
    shelfScroll = shelf.scrollTop;
    lastPicked = album.id;
    setPicked(album.id);
    let navigated = false;
    const next = () => { if (alive && !navigated) { navigated = true; navigate(galleryPath(album.id), {scroll:false}); } };
    if (matchMedia('(prefers-reduced-motion: reduce)').matches || !flying.animate) {
      next();
      return;
    }
    const bounds = button.getBoundingClientRect();
    const size = Math.min(innerWidth * .67, innerHeight * .48, 340);
    const x = bounds.left + bounds.width/2;
    const y = bounds.top + bounds.height/2;
    const thickness = Math.max(12, size * .085);
    Object.assign(flying.style, {
      width: size+'px', height: size+'px', left: (x-size/2)+'px', top: (y-size/2)+'px',
    });
    flying.style.setProperty('--flight-thickness', thickness+'px');
    flying.style.setProperty('--flight-color', album.color || '#292c31');
    const img = flying.querySelector('img')!;
    img.src = album.coverSmall || album.cover || '';
    const front = flying.querySelector<HTMLElement>('.shelf-flight-front')!;
    front.style.backgroundColor = album.color || '#292c31';
    const spine = flying.querySelector<HTMLElement>('.shelf-flight-spine')!;
    spine.textContent = album.title;
    flying.hidden = false;
    const dx = innerWidth/2-x, dy = innerHeight*.46-y;
    const scale = bounds.height/size;
    flight = flying.animate([
      {transform:'perspective(1100px) translate3d(0,0,0) scale('+scale+') rotateY(90deg)',offset:0},
      {transform:'perspective(1100px) translate3d(0,-24px,40px) scale('+scale+') rotateY(77deg)',offset:.23},
      {transform:'perspective(1100px) translate3d('+dx+'px,'+dy+'px,0) scale(1) rotateY(0deg)',offset:1}
    ], {duration:620,easing:'cubic-bezier(.22,.72,.22,1)',fill:'forwards'});
    flight.onfinish = next;
    timer = window.setTimeout(next, 950);
  };
  return (
    <main class="shelf-room" ref={shelf}>
      <header class="shelf-masthead">
        <div><div class="shelf-kicker">COLEÇÃO PARTICULAR</div><h1>Discoteca</h1></div>
        <div class="shelf-count"><strong>{props.collection.albums.length}</strong> CDs<span>{groups().length} {groups().length===1?'artista':'artistas'}</span></div>
      </header>
      <div class="shelf-intro"><span>Minha estante</span><span>Artistas A–Z · ordem de lançamento</span></div>
      <div class="shelf-cabinet" classList={{'is-extracting':Boolean(picked())}}>
        <For each={groups()}>{group => (
          <section class="shelf-compartment" aria-label={group.artist}>
            <header class="shelf-plaque"><span>{group.artist}</span><small>{group.albums.length} {group.albums.length===1?'disco':'discos'}</small></header>
            <div class="shelf-bay">
              <div class="shelf-spines">
                <For each={group.albums}>{album => (
                  <button type="button" class="shelf-cd" classList={{'is-pulled':picked()===album.id}} disabled={Boolean(picked())}
                    data-album={album.id} aria-label={album.artist+' — '+album.title+' ('+album.year+')'} title={album.title+' · '+album.year}
                    style={{'--cd-color':album.color || '#292c31','--cd-accent':album.accent || '#b9b4a9'}}
                    onClick={event=>open(album,event)}>
                    <span class="shelf-cd-stripe" aria-hidden="true"/>
                    <span class="shelf-cd-title">{album.title}</span>
                    <span class="shelf-cd-year">{album.year}</span>
                  </button>
                )}</For>
              </div>
            </div>
            <div class="shelf-board" aria-hidden="true"/>
          </section>
        )}</For>
      </div>
      <footer class="shelf-footer"><span>Escolha um CD para retirá-lo da estante.</span><A href="/about">Sobre o projeto</A></footer>
      <Show when={picked()}><div class="shelf-flight-shade" aria-hidden="true"/></Show>
      <div class="shelf-flight" ref={flying} hidden aria-hidden="true"><div class="shelf-flight-front"><img alt="" draggable={false}/></div><div class="shelf-flight-spine"/></div>
    </main>
  );
}
