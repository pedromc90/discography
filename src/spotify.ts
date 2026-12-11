import { createSignal, onCleanup } from 'solid-js';
import type { PlayerButton } from './scene';
const clientId='119ae1050ddd4c1f8c9aa14a00bfa9c5';
// Lab OAuth callback returns to the same deployment, not the stable site.
const redirectUri=import.meta.env.VITE_SPOTIFY_REDIRECT_URI || (location.origin + location.pathname);
const tokenKey='discoteca.spotify.token.v1',authKey='discoteca.spotify.auth.v1';
type Token={access_token:string;refresh_token?:string;expires_in:number;expiresAt:number};
type Track={name:string;artists:{name:string}[];album:{name:string;uri:string;images:{url:string}[]};uri:string;duration_ms:number};
type Playback={paused:boolean;position:number;duration:number;context?:{uri?:string};track_window:{current_track:Track}};
type Player={connect():Promise<boolean>;disconnect():void;activateElement():Promise<void>;pause():Promise<void>;resume():Promise<void>;nextTrack():Promise<void>;previousTrack():Promise<void>;getCurrentState():Promise<Playback|null>;addListener(event:string,listener:(value:any)=>void):boolean};
type SpotifyWindow=Window & {Spotify?:{Player:new(opts:{name:string;volume:number;getOAuthToken:(cb:(token:string)=>void)=>void})=>Player};onSpotifyWebPlaybackSDKReady?:()=>void};
const w=window as SpotifyWindow;
function storedToken():Token|null{try{return JSON.parse(sessionStorage.getItem(tokenKey)||'null') as Token|null;}catch{return null;}}
function base64url(bytes:Uint8Array){return btoa(String.fromCharCode(...bytes)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');}
function random(){return base64url(crypto.getRandomValues(new Uint8Array(32)));}
async function exchange(params:URLSearchParams):Promise<Token>{
 const response=await fetch('https://accounts.spotify.com/api/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:params});
 if(!response.ok)throw Error('Spotify recusou a autenticação ('+response.status+').');
 const data=await response.json() as Token;if(!data.access_token)throw Error('Token ausente.');
 return {...data,expiresAt:Date.now()+data.expires_in*1000};
}
function beginCallback():Promise<string>{
 const url=new URL(location.href),code=url.searchParams.get('code'),error=url.searchParams.get('error');
 if(!code&&!error)return Promise.resolve('');
 let auth:{verifier:string;state:string;hash:string}|null=null;
 try{auth=JSON.parse(sessionStorage.getItem(authKey)||'null');}catch{}
 sessionStorage.removeItem(authKey);
 history.replaceState(history.state,'',url.pathname+(auth?.hash||'#/rush-2112/listen'));
 if(error||!code||!auth||url.searchParams.get('state')!==auth.state)return Promise.resolve('Autorização cancelada ou sessão inválida. Conecte novamente.');
 return exchange(new URLSearchParams({client_id:clientId,grant_type:'authorization_code',code,redirect_uri:redirectUri,code_verifier:auth.verifier})).then(token=>{sessionStorage.setItem(tokenKey,JSON.stringify(token));return '';}).catch(e=>String(e.message||e));
}
let callback:Promise<string>=Promise.resolve('');
export function prepareSpotify(){callback=beginCallback();}
async function login(hash:string){
 const verifier=random(),state=random(),challenge=base64url(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(verifier))));
 sessionStorage.setItem(authKey,JSON.stringify({verifier,state,hash}));
 const params=new URLSearchParams({client_id:clientId,response_type:'code',redirect_uri:redirectUri,state,code_challenge_method:'S256',code_challenge:challenge,scope:'streaming user-read-private user-read-email user-read-playback-state user-modify-playback-state'});
 location.assign('https://accounts.spotify.com/authorize?'+params);
}
let sdk:Promise<NonNullable<SpotifyWindow['Spotify']>>|undefined;
function loadSdk(){
 if(w.Spotify)return Promise.resolve(w.Spotify);if(sdk)return sdk;
 sdk=new Promise((resolve,reject)=>{
 const script=document.createElement('script');
 const timer=window.setTimeout(()=>{script.remove();sdk=undefined;reject(Error('SDK do Spotify não carregou.'));},15000);
 w.onSpotifyWebPlaybackSDKReady=()=>{clearTimeout(timer);if(w.Spotify)resolve(w.Spotify);else reject(Error('SDK indisponível.'));};
 script.src='https://sdk.scdn.co/spotify-player.js';script.async=true;
 script.onerror=()=>{clearTimeout(timer);script.remove();sdk=undefined;reject(Error('SDK indisponível.'));};document.head.append(script);
 });return sdk;
}
export function createSpotify(onState:(state:Playback|null)=>void){
 const [connected,setConnected]=createSignal(false),[ready,setReady]=createSignal(false),[status,setStatus]=createSignal(''),[state,setState]=createSignal<Playback|null>(null);
 let player:Player|undefined,device='',connecting:Promise<void>|undefined,refreshing:Promise<Token>|undefined,disposed=false;
 let selectedAlbum='', revision=0, commands:Promise<void>=Promise.resolve();
 const matches=(value:Playback|null,id:string)=>Boolean(value&&id&&(value.context?.uri?value.context.uri==='spotify:album:'+id:value.track_window.current_track.album.uri==='spotify:album:'+id));
 async function getToken():Promise<string>{
 const old=storedToken();if(!old)throw Error('Conecte sua conta Spotify.');
 if(old.expiresAt>Date.now()+60000)return old.access_token;
 if(!old.refresh_token)throw Error('Sessão expirada. Conecte novamente.');
 if(!refreshing)refreshing=exchange(new URLSearchParams({client_id:clientId,grant_type:'refresh_token',refresh_token:old.refresh_token})).then(t=>{const next={...t,refresh_token:t.refresh_token||old.refresh_token};sessionStorage.setItem(tokenKey,JSON.stringify(next));return next;}).finally(()=>{refreshing=undefined;});
 return (await refreshing).access_token;
 }
 function update(value:Playback|null){const scoped=matches(value,selectedAlbum)?value:null;setState(scoped);onState(scoped);}
 function enqueue(run:()=>Promise<void>,generation=revision){
   commands=commands.catch(()=>{}).then(run).catch(e=>{if(!disposed&&generation===revision)setStatus(String(e.message||e));});
 }
 function selectAlbum(id:string){
   if(id===selectedAlbum)return;
   selectedAlbum=id;revision++;update(null);
   // Ejection invalidates old queued play commands. Pause after any in-flight request,
   // before the next disc's play can start. Do not drop user input while a request runs.
   const p=player;
   if(!id&&p)enqueue(async()=>{if(!disposed&&player===p)await p.pause();});
 }
 function connect(){
 if(ready())return Promise.resolve();if(connecting)return connecting;setStatus('Conectando ao Spotify…');
 connecting=(async()=>{
 await getToken();const Spotify=await loadSdk();if(disposed)return;
 player?.disconnect();
 player=new Spotify.Player({name:'Discoteca',volume:0.8,getOAuthToken:cb=>{void getToken().then(cb).catch(e=>setStatus(e.message));}});
 const current=player;
 await new Promise<void>((resolve,reject)=>{
 const timer=window.setTimeout(()=>reject(Error('Spotify não disponibilizou o dispositivo. Tente reconectar.')),20000);
 current.addListener('ready',({device_id}:{device_id:string})=>{if(disposed||current!==player)return;device=device_id;setReady(true);setStatus('Spotify Premium conectado');clearTimeout(timer);resolve();});
 current.addListener('not_ready',()=>{if(current!==player)return;setReady(false);setStatus('Dispositivo Spotify indisponível.');});
 current.addListener('player_state_changed',(value:Playback|null)=>{if(!disposed&&current===player)update(value);});
 for(const event of ['initialization_error','authentication_error','account_error','playback_error','autoplay_failed'])current.addListener(event,(e:{message?:string}|undefined)=>{if(current!==player)return;const msg=e?.message||event;setStatus('Spotify: '+msg);if(!ready()){clearTimeout(timer);reject(Error(msg));}});
 void current.connect().then(ok=>{if(!ok){clearTimeout(timer);reject(Error('Spotify não conseguiu conectar.'));}}).catch(e=>{clearTimeout(timer);reject(e);});
 });
 })().catch(e=>{setReady(false);setStatus(String(e.message||e));}).finally(()=>{connecting=undefined;});return connecting;
 }
 async function apiPlay(albumId:string,generation:number){
 const token=await getToken();
 if(disposed||generation!==revision||selectedAlbum!==albumId)return;
 const res=await fetch('https://api.spotify.com/v1/me/player/play?device_id='+encodeURIComponent(device),{method:'PUT',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({context_uri:'spotify:album:'+albumId,offset:{position:0},position_ms:0})});
 if(!res.ok)throw Error('Spotify recusou a reprodução ('+res.status+'). '+(res.status===403?'Confirme Premium e permissões do app.':'Tente novamente.'));
 }
 function button(kind:PlayerButton,albumId:string){
 if(!albumId||albumId!==selectedAlbum)return;
 if(!ready()||!player){setStatus('Conecte o Spotify e aguarde o dispositivo ficar pronto.');return;}
 const p=player,generation=revision;
 const valid=()=>!disposed&&player===p&&generation===revision&&selectedAlbum===albumId;
 // Call activation inside the user's gesture. A previously activated player can
 // also continue on the next inserted CD; failure must not discard an explicit play.
 const activate=kind==='play'?p.activateElement().catch(()=>{}):Promise.resolve();
 enqueue(async()=>{
   await activate;if(!valid())return;
   const current=await p.getCurrentState();if(!valid())return;
   if(kind==='play'){
     if(matches(current,albumId)){if(current?.paused)await p.resume();}
     else await apiPlay(albumId,generation);
   }else if(matches(current,albumId)){
     if(kind==='pause')await p.pause();
     else if(kind==='next')await p.nextTrack();
     else await p.previousTrack();
   }
   if(valid())setStatus('Spotify Premium conectado');
 },generation);
 }
 function pause(){selectAlbum('');}
 function disconnect(){revision++;selectedAlbum='';const p=player;player=undefined;device='';setReady(false);if(p){void p.pause().catch(()=>{});p.disconnect();}update(null);}
 function logout(){disconnect();sessionStorage.removeItem(tokenKey);setConnected(false);setStatus('Spotify desconectado.');}
 void callback.then(message=>{if(disposed)return;if(message)setStatus(message);if(storedToken()){setConnected(true);void connect();}});
 onCleanup(()=>{disposed=true;disconnect();});
 return {connected,ready,status,state,connect,selectAlbum,button,pause,logout,login:(hash:string)=>{void login(hash).catch(e=>setStatus(String(e.message||e)));}};
}
