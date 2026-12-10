import { createSignal, For, onCleanup, onMount } from 'solid-js';
import { A, useNavigate } from '@solidjs/router';
import * as THREE from 'three';
import type { Album, Collection } from './collection';
import { galleryPath } from './collection';
import { createStoredCaseFactory } from './scene';
import './shelf.css';

export function organizeShelf(albums:Album[]) {
  const collator=new Intl.Collator('pt-BR',{sensitivity:'base',numeric:true});
  return [...albums].sort((a,b)=>collator.compare(a.artist,b.artist)||(a.releaseDate||a.year).localeCompare(b.releaseDate||b.year)||collator.compare(a.title,b.title));
}

let lastScroll=0;
let lastPicked='';
function woodTexture(vertical:boolean){
  const canvas=document.createElement('canvas');canvas.width=512;canvas.height=512;
  const ctx=canvas.getContext('2d')!;const im=ctx.createImageData(512,512);
  for(let y=0;y<512;y++)for(let x=0;x<512;x++){
    const u=vertical?x:y,v=vertical?y:x;
    const warp=u+8*Math.sin(v*.013)+3*Math.sin(v*.041+u*.023);
    const grain=5*Math.sin(warp*.12)+4*Math.sin(warp*.37)+2.5*Math.sin(warp*1.2)+2*Math.sin(warp*2.7)+4*Math.sin(warp*.034);
    const fine=((Math.sin(x*127.1+y*311.7)*43758.5453)%1)*4;
    const i=(y*512+x)*4;im.data[i]=148+grain*1.7+fine;im.data[i+1]=96+grain*1.25+fine;im.data[i+2]=61+grain*.9+fine;im.data[i+3]=255;
  }
  ctx.putImageData(im,0,0);const tex=new THREE.CanvasTexture(canvas);tex.colorSpace=THREE.SRGBColorSpace;return tex;
}
export function Shelf(props:{collection:Collection}){
  const navigate=useNavigate(),albums=organizeShelf(props.collection.albums);
  const [picked,setPicked]=createSignal(''),[failed,setFailed]=createSignal(false);
  let scroll!:HTMLDivElement,space!:HTMLDivElement,stage!:HTMLDivElement;
  const buttons=new Map<string,HTMLButtonElement>();
  let select:(album:Album)=>void=()=>{};
  let hover:(id:string)=>void=()=>{};
  onMount(()=>{
    document.title='Discoteca · Estante';
    let renderer:THREE.WebGLRenderer;
    try{renderer=new THREE.WebGLRenderer({antialias:true,alpha:true,powerPreference:'high-performance'});}catch{setFailed(true);return;}
    renderer.setPixelRatio(Math.min(devicePixelRatio||1,1.75));
    renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.15;
    renderer.setClearColor(0,0);stage.prepend(renderer.domElement);renderer.domElement.setAttribute('aria-hidden','true');
    const world=new THREE.Scene(),camera=new THREE.OrthographicCamera();
    const factory=createStoredCaseFactory(renderer);world.environment=factory.environment;world.environmentIntensity=.7;
    world.add(new THREE.HemisphereLight('#fff5e8','#63462f',1.9));
    const key=new THREE.DirectionalLight('#fff3db',2.4);key.position.set(-5,8,14);world.add(key);
    const fill=new THREE.DirectionalLight('#ffffff',.7);fill.position.set(8,2,10);world.add(fill);
    const vertical=woodTexture(true),horizontal=woodTexture(false);
    const woodV=new THREE.MeshStandardMaterial({map:vertical,roughness:.68});
    const woodH=new THREE.MeshStandardMaterial({map:horizontal,roughness:.67});
    const backMat=new THREE.MeshStandardMaterial({map:vertical,color:'#c6ad91',roughness:.82});
    const boardEdge=new THREE.MeshStandardMaterial({map:horizontal,color:'#d8b38c',roughness:.62});
    const shade=new THREE.MeshBasicMaterial({color:'#422818',transparent:true,opacity:.22,depthWrite:false});
    const shelf=new THREE.Group();world.add(shelf);
    const models=new Map<string,THREE.Group>();const homes=new Map<string,THREE.Vector3>();
    const {width:caseWidth,height:caseHeight,depth:caseDepth}=factory.dimensions;
    const rowHeight=caseHeight+.38,board=.19,gap=.018,step=caseDepth+gap;
    const zFront=1.18,storedZ=zFront-caseWidth/2-.035;
    let frame=0,dead=false,pxPerUnit=75,viewWidth=10,viewHeight=10,cabinetWidth=9,cabinetHeight=10,margin=.35;
    let selected:THREE.Group|undefined,from:THREE.Vector3|undefined,flightStart=0,hot='',flightDone=false;
    const target=new THREE.Vector3(),project=new THREE.Vector3();
    function invalidate(){if(!dead&&!frame)frame=requestAnimationFrame(render);}
    for(const album of albums){const group=factory.make(album,invalidate);group.rotation.y=Math.PI/2;world.add(group);models.set(album.id,group);}
    const boardBox=(w:number,h:number,d:number,x:number,y:number,z:number,mat:THREE.Material|THREE.Material[])=>{
      const mesh=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),mat);mesh.position.set(x,y,z);shelf.add(mesh);
    };
    function clearBoards(){for(const child of [...shelf.children]){(child as THREE.Mesh).geometry.dispose();shelf.remove(child);}}
    function layout(){
      if(dead)return;
      const w=Math.max(1,scroll.clientWidth),h=Math.max(1,scroll.clientHeight);
      pxPerUnit=Math.max(58,Math.min(96,w/7.2));viewWidth=w/pxPerUnit;viewHeight=h/pxPerUnit;
      cabinetWidth=Math.min(14,Math.max(4,viewWidth-.65));margin=.28;
      const usable=cabinetWidth-2*board-2*margin;
      const capacity=Math.max(1,Math.floor(usable/step));
      const rows=Math.max(3,Math.ceil(albums.length/capacity));
      cabinetHeight=rows*rowHeight+board;
      clearBoards();
      const top=0, bottom=-cabinetHeight;
      boardBox(cabinetWidth,cabinetHeight,.16,0,(top+bottom)/2,-1.30,backMat);
      boardBox(board,cabinetHeight,2.72,-cabinetWidth/2+board/2,(top+bottom)/2,-.02,woodV);
      boardBox(board,cabinetHeight,2.72,cabinetWidth/2-board/2,(top+bottom)/2,-.02,woodV);
      for(let row=0;row<=rows;row++){
        boardBox(cabinetWidth-2*board,board,2.72,0,-row*rowHeight-board/2,-.02,[woodV,woodV,woodH,woodH,boardEdge,woodH]);
        if(row<rows)boardBox(cabinetWidth-2*board,.12,.012,0,-row*rowHeight-board-.06,-1.21,shade);
      }
      albums.forEach((album,i)=>{
        const row=Math.floor(i/capacity),col=i%capacity;
        const x=-cabinetWidth/2+board+margin+step*(col+.5);
        const y=-(row+1)*rowHeight+caseHeight/2;
        const home=new THREE.Vector3(x,y,storedZ);homes.set(album.id,home);
        if(models.get(album.id)!==selected)models.get(album.id)!.position.copy(home);
      });
      space.style.height=Math.max(h,Math.ceil((cabinetHeight+.65)*pxPerUnit))+'px';
      stage.style.height=h+'px';renderer.setSize(w,h,false);
      invalidate();
    }
    function render(now:number){
      frame=0;if(dead)return;
      const scrollY=scroll.scrollTop/pxPerUnit,cy=-viewHeight/2+.32-scrollY;
      camera.left=-viewWidth/2;camera.right=viewWidth/2;camera.top=viewHeight/2;camera.bottom=-viewHeight/2;camera.near=.1;camera.far=100;
      // Almost head-on, like the reference, with a slight elevated view of the wooden boards.
      camera.position.set(0,cy+1.65,28);camera.lookAt(0,cy,0);camera.updateProjectionMatrix();camera.updateMatrixWorld();
      for(const [id,model] of models){
        const home=homes.get(id)!;
        if(!home)continue;
        if(model!==selected){
          model.position.copy(home);
          if(id===hot&&!picked())model.position.z+=.17;
          model.visible=Math.abs(home.y-cy)<viewHeight/2+rowHeight;
          if(model.visible)model.userData.loadArtwork?.();
        }
        const button=buttons.get(id);
        if(button){
          project.set(home.x,home.y,home.z+caseWidth/2).project(camera);
          const left=(project.x*.5+.5)*scroll.clientWidth,top=(-project.y*.5+.5)*scroll.clientHeight;
          button.style.left=left+'px';button.style.top=top+'px';button.style.width=Math.max(10,step*pxPerUnit)+'px';
          button.style.height=caseHeight*pxPerUnit+'px';
          button.style.visibility=model.visible?'visible':'hidden';
        }
      }
      if(selected&&from&&!flightDone){
        const p=Math.min(1,(now-flightStart)/850),ease=(x:number)=>x*x*(3-2*x);
        // Pull the jewel case straight out until it clears adjacent cases and the wood,
        // then turn it to face the camera, using the very same molded geometry.
        const clear=from.clone();clear.z+=caseWidth+.5;
        target.set(0,cy,zFront+4.2);
        if(p<.40){selected.position.lerpVectors(from,clear,ease(p/.4));selected.rotation.y=Math.PI/2;}
        else{const t=ease((p-.4)/.6);selected.position.lerpVectors(clear,target,t);selected.rotation.y=(1-t)*Math.PI/2;selected.scale.setScalar(1+t*.62);}
        if(p>=1){flightDone=true;const id=picked();requestAnimationFrame(()=>{if(!dead)navigate(galleryPath(id),{scroll:false});});}
        else invalidate();
      }
      renderer.render(world,camera);
    }
    select=album=>{
      if(picked())return;
      lastScroll=scroll.scrollTop;lastPicked=album.id;setPicked(album.id);
      if(matchMedia('(prefers-reduced-motion: reduce)').matches){navigate(galleryPath(album.id),{scroll:false});return;}
      selected=models.get(album.id);if(!selected){navigate(galleryPath(album.id),{scroll:false});return;}
      selected.visible=true;from=selected.position.clone();flightStart=performance.now();invalidate();
    };
    hover=id=>{hot=id;invalidate();};
    const resize=new ResizeObserver(layout);resize.observe(scroll);
    scroll.addEventListener('scroll',invalidate,{passive:true});layout();scroll.scrollTop=lastScroll;invalidate();
    if(lastPicked)buttons.get(lastPicked)?.focus({preventScroll:true});
    onCleanup(()=>{
      dead=true;cancelAnimationFrame(frame);resize.disconnect();scroll.removeEventListener('scroll',invalidate);
      clearBoards();factory.dispose();vertical.dispose();horizontal.dispose();woodV.dispose();woodH.dispose();backMat.dispose();boardEdge.dispose();shade.dispose();
      renderer.dispose();renderer.domElement.remove();
    });
  });
  return <main class="shelf-room">
    <header class="shelf-masthead"><h1>Discoteca</h1><div class="shelf-count">{albums.length} CDs <A href="/about">Sobre</A></div></header>
    <div class="shelf-scroll" ref={scroll}>
      <div class="shelf-space" ref={space}>
        <div class="shelf-stage" ref={stage} classList={{'is-extracting':Boolean(picked())}}>
          <For each={albums}>{album=><button class="shelf-cd" ref={el=>buttons.set(album.id,el)} data-album={album.id} type="button"
            title={album.artist+' — '+album.title+' · '+album.year} aria-label={album.artist+' — '+album.title+' ('+album.year+')'}
            disabled={Boolean(picked())} onClick={()=>select(album)} onPointerEnter={()=>hover(album.id)} onPointerLeave={()=>hover('')}>{album.title}</button>}</For>
        </div>
      </div>
      {failed()&&<div class="shelf-fallback"><p>O navegador não conseguiu iniciar a estante 3D.</p><For each={albums}>{album=><A href={galleryPath(album.id)}>{album.artist} — {album.title}</A>}</For></div>}
    </div>
  </main>;
}
