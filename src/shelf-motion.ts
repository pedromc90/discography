// A single pre-rendered physical case, not a second live WebGL scene.
// Angle frames are generated from the reader's own moulded geometry and
// plastic shader by scripts/bake-shelf-cases.mjs. No network, texture upload,
// shader compilation or layout measurement happens during a flight.
type Slug = string;
type Atlas = { image: HTMLImageElement; front: HTMLImageElement };
const WIDTH=420, HEIGHT=370, COLS=7, COUNT=49, CLEARANCE=1.08;
const clamp=(x:number)=>Math.max(0,Math.min(1,x));
const mix=(a:number,b:number,t:number)=>a+(b-a)*t;
function ease(x:number) {
  x=clamp(x); let t=x;
  const x1=.37,x2=.24,y1=.06,y2=1;
  for(let i=0;i<8;i++){
    const v=3*(1-t)*(1-t)*t*x1+3*(1-t)*t*t*x2+t*t*t-x;
    const slope=3*(1-t)*(1-t)*x1+6*(1-t)*t*(x2-x1)+3*t*t*(1-x2);
    if(Math.abs(v)<1e-7||Math.abs(slope)<1e-7)break;
    t=clamp(t-v/slope);
  }
  return 3*(1-t)*(1-t)*t*y1+3*(1-t)*t*t*y2+t*t*t;
}
function loadImage(path:string) {
  const image=new Image();
  image.decoding='async';
  image.src=new URL(import.meta.env.BASE_URL+'shelf-motion/'+path,location.href).href;
  return image.decode().then(()=>image);
}
export class ShelfMotion {
  private canvas=document.createElement('canvas');
  private ctx=this.canvas.getContext('2d',{alpha:true});
  private atlas:Partial<Record<Slug,Atlas>>={};
  private pending:Partial<Record<Slug,Promise<void>>>={};
  private frame=0;
  private fallback:HTMLElement|undefined;
  private resizeObserver:ResizeObserver;
  private state='idle';
  private redraw:(()=>void)|undefined;
  private disposed=false;
  constructor(private host:HTMLElement,private root:ShadowRoot,private shelf:HTMLElement,private slugs:string[]) {
    this.canvas.className='physical-shelf-case';
    this.canvas.setAttribute('aria-hidden','true');
    Object.assign(this.canvas.style,{position:'absolute',left:'0',top:'0',zIndex:'4',pointerEvents:'none',display:'none',transformOrigin:'center center',willChange:'transform',contain:'layout paint'});
    shelf.append(this.canvas);
    this.resizeObserver=new ResizeObserver(()=>this.redraw?.());
    this.resizeObserver.observe(shelf);
    for(const slug of this.slugs) {
      this.pending[slug]=Promise.all([loadImage(slug+'.webp'),loadImage(slug+'-front.webp')]).then(([image,front])=>{
        if(image.naturalWidth!==WIDTH*COLS||image.naturalHeight!==HEIGHT*COLS)throw Error('Unexpected shelf atlas size');
        if(!this.disposed)this.atlas[slug]={image,front};
      }).catch(()=>{ /* The existing single CSS case remains a fallback on asset failure. */ }).finally(()=>{
        delete this.pending[slug];
        if(!this.disposed&&this.slugs.every(slug=>this.atlas[slug]))this.host.dataset.atlasesReady='true';
      });
    }
  }
  isLoading(slug:Slug){return !!this.pending[slug];}
  ready(slug:Slug){return this.pending[slug]??Promise.resolve();}
  clear() {
    cancelAnimationFrame(this.frame);this.frame=0;
    this.redraw=undefined;
    if(this.fallback)this.fallback.style.opacity='';
    this.fallback=undefined;
    this.canvas.style.display='none';
    delete this.host.dataset.physicalCase;
    delete this.host.dataset.angleFrame;
    delete this.host.dataset.motionDone;
    for(const el of this.root.querySelectorAll<HTMLElement>('.cover-link,.return-area')){el.style.visibility='';el.style.animation='';}
    this.state='idle';
  }
  start(state:string) {
    this.clear();
    this.state=state;
    const slug=state.replace('return-','');
    if(!this.slugs.includes(slug))return;
    const atlas=this.atlas[slug],ctx=this.ctx;
    const slot=this.slugs.indexOf(slug);
    const flight=this.root.querySelector<HTMLElement>('.flight-'+slug);
    if(!atlas||!ctx||!flight)return;
    const reverse=state.startsWith('return-');
    // Read the CSS animation once. All positions are computed from the same
    // clock and the original two keyframe intervals, including reverse easing.
    const animation=flight.getAnimations().find(a=>a instanceof CSSAnimation&&a.animationName===(reverse?'put-back':'pull'));
    if(!animation)return;
    const duration=Number(animation.effect?.getTiming().duration)||1250;
    let W=this.shelf.clientWidth,H=this.shelf.clientHeight;
    let finalScale=Number(getComputedStyle(this.shelf).getPropertyValue('--final-scale'))||1.72;
    let previous=-1, high=false;
    const paint=(t:number,done:boolean) => {
      const p=clamp(t),first=p<=.22;
      const q=ease(first?p/.22:(p-.22)/.78);
      const origin=H*((6.060606+slot*3.866249)/100);
      const midway=origin+H*.04012539;
      const x=first?mix(origin,midway,q):mix(midway,W*.5,q);
      const top=H*(first?mix(.06374086,.0435,q):mix(.0435,.29,q));
      const scale=first?mix(1,1.1,q):mix(1.1,finalScale,q);
      const angle=first?0:q;
      const n=Math.round(angle*(COUNT-1));
      const useHigh=done&&!reverse;
      const w=useHigh?atlas.front.naturalWidth:WIDTH,h=useHigh?atlas.front.naturalHeight:HEIGHT;
      if(n!==previous||high!==useHigh||this.canvas.width!==w||this.canvas.height!==h){
        if(this.canvas.width!==w||this.canvas.height!==h){this.canvas.width=w;this.canvas.height=h;}
        ctx.clearRect(0,0,w,h);
        if(useHigh)ctx.drawImage(atlas.front,0,0,w,h);
        else ctx.drawImage(atlas.image,(n%COLS)*WIDTH,Math.floor(n/COLS)*HEIGHT,WIDTH,HEIGHT,0,0,w,h);
        previous=n;high=useHigh;
        this.host.dataset.angleFrame=String(n);
      }
      const caseH=H*.29362591,displayH=caseH*CLEARANCE,displayW=caseH*142/125*CLEARANCE;
      if(this.canvas.style.width!==displayW+'px')this.canvas.style.width=displayW+'px';
      if(this.canvas.style.height!==displayH+'px')this.canvas.style.height=displayH+'px';
      // Compositor-only motion. No left/top/width layout changes per frame
      // except the fixed dimensions, which change only on an actual resize.
      this.canvas.style.transform='translate3d('+(x-displayW/2)+'px,'+(top+caseH/2-displayH/2)+'px,0) scale('+scale+')';
    };
    // Paint before hiding the CSS proxy, so there is never a blank or double case.
    paint(reverse?1:0,false);
    this.fallback=flight;flight.style.opacity='0';this.canvas.style.display='block';
    this.host.dataset.physicalCase=slug;
    const step=()=>{
      if(this.state!==state)return;
      const current=Number(animation.currentTime??0);
      const raw=clamp(current/duration);
      const finished=raw>=1||animation.playState==='finished';
      paint(reverse?1-raw:raw,finished);
      if(finished){this.frame=0;if(!reverse){for(const el of this.root.querySelectorAll<HTMLElement>('.cover-'+slug+',.return-area-'+slug)){el.style.animation='none';el.style.visibility='visible';}}this.host.dataset.motionDone=state;}
      else this.frame=requestAnimationFrame(step);
    };
    this.redraw=()=>{
      W=this.shelf.clientWidth;H=this.shelf.clientHeight;
      finalScale=Number(getComputedStyle(this.shelf).getPropertyValue('--final-scale'))||1.72;
      if(!this.frame)step();
    };
    this.frame=requestAnimationFrame(step);
  }
  destroy(){this.disposed=true;this.clear();this.resizeObserver.disconnect();this.canvas.remove();}
}
