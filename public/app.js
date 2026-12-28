const $=s=>document.querySelector(s), audio=$('#audio');
const read=(key,fallback)=>{try{return JSON.parse(localStorage.getItem(key))??fallback}catch{return fallback}};
const save=(key,value)=>{try{localStorage.setItem(key,JSON.stringify(value))}catch{status('设备存储不可用，播放设置暂时仅在本次打开有效。')}};
let library,all=[],queue=[],current=null,albumId=null,mode=read('planet-mode',0),sleepAt=0,timerHandle;
const modes=['列表循环','单曲循环','随机播放'];
const AUDIO_CACHE='mp-offline-audio-v1';
let cached=new Set(),cacheAvailable=false,cacheTask=null,registration=null,refreshingCache=false;
const trackURL=t=>{const u=new URL(t.url,location.href);if(t.digest)u.searchParams.set('v',t.digest);return u.href};
const isCached=t=>cached.has(trackURL(t));
const audioPath=url=>{const u=new URL(url);return u.origin+u.pathname};
const changedCachedTracks=(tracks,urls)=>{const paths=new Set([...urls].map(audioPath));return tracks.filter(t=>!urls.has(trackURL(t))&&paths.has(audioPath(trackURL(t))))};
const available=q=>navigator.onLine?q:q.filter(isCached);
const mb=n=>(n/1024/1024).toFixed(1)+' MB';
const status=message=>{ $('#status').textContent=message; $('#full-status').textContent=message; };
function el(tag,cls,text){const e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=text;return e}
function filtered(){return all.filter(t=>t.album.id===albumId)}
function navigate(){const id=new URLSearchParams(location.hash.slice(1)).get('album');albumId=library?.albums.some(a=>a.id===id)?id:null;render()}
function render(){
 if(!library)return;
 const album=library.albums.find(a=>a.id===albumId);
 $('#page-label').textContent=album?.name||'音乐目录';$('#collections').hidden=!!album;$('#song-section').hidden=!album;$('#offline-panel').hidden=!!album;
 $('#album-count').textContent=`${library.albums.length} 个目录 · ${all.length} 首歌曲`;
 const grid=$('#album-grid');grid.replaceChildren();
 library.albums.forEach((a,i)=>{const b=el('button','album');b.setAttribute('aria-label',`打开目录：${a.name}`);const art=el('div','album-art');if(a.cover!=='icon.svg'){const img=el('img');img.src=a.cover;img.alt='';art.append(img)}else art.textContent=['♫','☾','✿','☀'][i%4];const copy=el('div','album-copy');copy.append(el('strong',null,a.name),el('small',null,`${a.tracks.length} 首歌曲`));const count=a.tracks.filter(isCached).length;if(count)copy.append(el('span','cached-badge',count===a.tracks.length?'✓ 全部离线可听':count+'/'+a.tracks.length+' 已缓存'));b.append(art,copy);b.onclick=()=>{location.hash='album='+encodeURIComponent(a.id)};grid.append(b)});
 const tracks=filtered();$('#list-title').firstChild.textContent=album?.name||'';$('#track-count').textContent=`${tracks.length} 首歌曲`;$('#tracks').replaceChildren();
 tracks.forEach((t,i)=>{const row=el('div','track'+(current?.id===t.id?' current':''));row.append(el('span','number',current?.id===t.id&&!audio.paused?'♫':String(i+1).padStart(2,'0')));const b=el('button','track-title');b.append(el('i','track-icon','♪'),el('span',null,t.title));b.onclick=()=>{queue=tracks;play(t)};row.append(b);row.append(isCached(t)?el('span','cached-badge','✓ 已缓存'):!navigator.onLine?el('span','uncached','未缓存'):el('span','uncached',''));$('#tracks').append(row)});
 if(!library.albums.length)status('music 目录中还没有音乐。');updateButtons();updateCacheUI();syncNow();
}
function updateButtons(){$('#toggle').textContent=audio.paused?'▶':'Ⅱ';$('#toggle').setAttribute('aria-label',audio.paused?'播放':'暂停');$('#mode').title=modes[mode];$('#mode').setAttribute('aria-label',`播放模式：${modes[mode]}，点击切换`);$('#mode-icon').textContent=['↻','↺₁','⤨'][mode];$('#mode-label').textContent=modes[mode];syncFullControls();if('mediaSession'in navigator)navigator.mediaSession.playbackState=audio.paused?'paused':'playing'}
async function play(t){if(!t)return;if(!navigator.onLine&&!isCached(t)){status('这首歌还没有缓存，联网后可继续下载。');return}status('');const url=trackURL(t);const changed=audio.src!==url;current=t;if(changed){audio.src=url;audio.load()}$('#now-title').textContent=t.title;$('#now-album').textContent=t.album.name;$('#now-cover').src=t.album.cover;syncNow();
 if('mediaSession'in navigator){navigator.mediaSession.metadata=new MediaMetadata({title:t.title,artist:t.album.name,album:'音乐星球',artwork:[{src:new URL(t.album.cover==='icon.svg'?'icon-512.png':t.album.cover,location.href).href}]})}
 save('planet-last',t.id);try{await audio.play()}catch{status(navigator.onLine?'播放未能开始，请再点一次播放；也可检查音频格式和网络。':'离线播放失败，请检查这首歌的缓存。')}render()}
function step(direction=1,ended=false){if(!queue.length)queue=filtered();const list=available(queue);if(!list.length){status('这个目录没有可离线播放的歌曲，请联网缓存。');return}let i=list.findIndex(t=>t.id===current?.id);if(ended&&mode===1&&i>=0){audio.currentTime=0;play(current);return}if(mode===2&&list.length>1){const other=list.filter(t=>t.id!==current?.id);play(other[Math.floor(Math.random()*other.length)])}else play(list[i<0?(direction<0?list.length-1:0):(i+direction+list.length)%list.length])}
function toggle(){if(!current){queue=filtered();const list=available(queue);if(!list.length){status('先打开一个音乐目录，再选择可播放的歌曲吧。');return}play(list[0]);return}audio.paused?play(current):audio.pause()}
const time=n=>Number.isFinite(n)?`${Math.floor(n/60)}:${String(Math.floor(n%60)).padStart(2,'0')}`:'0:00';
$('#toggle').onclick=toggle;$('#prev').onclick=()=>step(-1);$('#next').onclick=()=>step();
$('#mode').onclick=()=>{mode=(mode+1)%3;save('planet-mode',mode);updateButtons()};
$('#play-all').onclick=()=>{queue=filtered();const list=available(queue);if(list.length)play(list[0]);else status('这个目录没有可离线播放的歌曲。')};
 document.querySelector('[data-view=home]').onclick=()=>{location.hash='home'};
 $('#back-home').onclick=()=>{location.hash='home'};
 window.addEventListener('hashchange',()=>{status('');navigate()});
$('#volume').oninput=e=>{audio.volume=+e.target.value;save('planet-volume',audio.volume)};audio.volume=read('planet-volume',.8);$('#volume').value=audio.volume;
$('#seek').oninput=e=>{if(Number.isFinite(audio.duration))audio.currentTime=audio.duration*e.target.value/100};
function progress(){$('#elapsed').textContent=time(audio.currentTime);$('#duration').textContent=time(audio.duration);$('#seek').value=Number.isFinite(audio.duration)&&audio.duration?audio.currentTime/audio.duration*100:0;syncFullProgress();if('mediaSession'in navigator&&navigator.mediaSession.setPositionState&&Number.isFinite(audio.duration)&&audio.duration>0){navigator.mediaSession.setPositionState({duration:audio.duration,playbackRate:audio.playbackRate,position:Math.min(audio.currentTime,audio.duration)})}}
audio.addEventListener('timeupdate',()=>{progress();checkSleep()});audio.addEventListener('loadedmetadata',progress);audio.addEventListener('play',updateButtons);audio.addEventListener('pause',updateButtons);audio.addEventListener('ended',()=>{if(!checkSleep())step(1,true)});audio.addEventListener('error',()=>status('这首歌暂时无法播放，请检查网络或尝试下一首。'));
function checkSleep(){if(sleepAt&&Date.now()>=sleepAt){audio.pause();sleepAt=0;clearInterval(timerHandle);$('#timer-label').textContent='';$('#timer-mobile').textContent='定时';$('#timer').dataset.minutes=0;syncFullControls();status('睡眠定时已结束，晚安。');return true}return false}
$('#timer').onclick=()=>{const minutes=[0,15,30,60];const last=+$('#timer').dataset.minutes||0;const next=minutes[(minutes.indexOf(last)+1)%4];$('#timer').dataset.minutes=next;sleepAt=next?Date.now()+next*60000:0;$('#timer-mobile').textContent=next?next+'分钟':'定时';$('#timer-label').textContent=next?`${next} 分钟` :'';$('#timer').title=next?`${next} 分钟后停止`:'睡眠定时';clearInterval(timerHandle);if(next)timerHandle=setInterval(checkSleep,1000);syncFullControls();status(next?`将在 ${next} 分钟后暂停，再次点击可切换或关闭。`:'已关闭睡眠定时。')};
if('mediaSession'in navigator){for(const [action,handler]of Object.entries({play:()=>current?play(current):toggle(),pause:()=>audio.pause(),previoustrack:()=>step(-1),nexttrack:()=>step(),seekto:d=>{if(Number.isFinite(d.seekTime))audio.currentTime=d.seekTime},seekbackward:d=>audio.currentTime=Math.max(0,audio.currentTime-(d.seekOffset||10)),seekforward:d=>{if(Number.isFinite(audio.duration))audio.currentTime=Math.min(audio.duration,audio.currentTime+(d.seekOffset||10))}})){try{navigator.mediaSession.setActionHandler(action,handler)}catch{}}}
function syncNow(){
 const t=current;
 $('#full-title').textContent=t?.title||'准备好听歌了吗？';
 $('#full-album').textContent=t?.album.name||'选一首歌，开启快乐旅程';
 const cover=t?.album.cover||'icon.svg';
 if($('#full-cover').getAttribute('src')!==cover)$('#full-cover').src=cover;
 $('#full-cache').hidden=!t||!isCached(t);
 $('#full-seek').disabled=!Number.isFinite(audio.duration)||!audio.duration;
}
function syncFullControls(){
 $('#full-toggle').textContent=audio.paused?'▶':'Ⅱ';
 $('#full-toggle').setAttribute('aria-label',audio.paused?'播放':'暂停');
 $('#full-mode-icon').textContent=['↻','↺₁','⤨'][mode];
 $('#full-mode-label').textContent=modes[mode];
 $('#full-mode').setAttribute('aria-label',`播放模式：${modes[mode]}，点击切换`);
 const minutes=+$('#timer').dataset.minutes||0;
 $('#full-timer-label').textContent=minutes?minutes+' 分钟':'睡眠定时';
 $('#full-timer').setAttribute('aria-label',minutes?`睡眠定时：${minutes} 分钟，点击切换`:'设置睡眠定时');
}
function syncFullProgress(){
 $('#full-elapsed').textContent=time(audio.currentTime);
 $('#full-duration').textContent=time(audio.duration);
 $('#full-seek').disabled=!Number.isFinite(audio.duration)||!audio.duration;
 $('#full-seek').value=$('#seek').value;
}
function openNow(){
 const panel=$('#now-playing');if(panel.open)return;
 syncNow();syncFullControls();syncFullProgress();
 panel.showModal();document.body.classList.add('full-player-open');$('#close-now').focus();
}
$('#open-now').onclick=openNow;
$('#close-now').onclick=()=>$('#now-playing').close();
$('#now-playing').addEventListener('close',()=>{document.body.classList.remove('full-player-open');$('#open-now').focus()});
for(const [full,base] of [['full-toggle','toggle'],['full-prev','prev'],['full-next','next'],['full-mode','mode'],['full-timer','timer']]){
 $('#'+full).onclick=()=>{$('#'+base).click();syncFullControls()};
}
$('#full-seek').oninput=e=>{if(Number.isFinite(audio.duration)&&audio.duration>0){audio.currentTime=audio.duration*e.target.value/100;progress()}};
let installPrompt;window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();installPrompt=e});$('#install').onclick=async()=>{if(installPrompt){await installPrompt.prompt();installPrompt=null}else $('#help').showModal()};$('#close-help').onclick=()=>$('#help').close();
async function refresh(){try{const response=await fetch('library.json',{cache:'no-store'});if(!response.ok)throw Error();const next=await response.json();if(next.version===library?.version)return;library=next;all=library.albums.flatMap(album=>album.tracks.map(t=>({...t,album})));queue=queue.map(t=>all.find(x=>x.id===t.id)).filter(Boolean);if(current){const latest=all.find(t=>t.id===current.id);if(latest&&trackURL(latest)===audio.src)current=latest}navigate()}catch{status(library?'暂时无法检查曲库更新，当前歌曲仍可播放。':'曲库加载失败，请检查网络后刷新。')}}
// Cache storage is the source of truth. A successfully fetched full response
// is the only thing that counts as a downloaded song, never a localStorage flag.
async function readCache(){
 try{
  if(!('caches'in window)||!('serviceWorker'in navigator))throw Error();
  const c=await caches.open(AUDIO_CACHE);
  const keys=await c.keys();cached=new Set(keys.map(r=>r.url));cacheAvailable=true;
 }catch{cached=new Set();cacheAvailable=false}
 updateCacheUI();
}
function updateCacheUI(){
 if(!library)return;
 const count=all.filter(isCached).length;
 const total=all.length;
 const bytes=all.filter(isCached).reduce((n,t)=>n+(t.bytes||0),0);
 const missingBytes=all.filter(t=>!isCached(t)).reduce((n,t)=>n+(t.bytes||0),0);
 $('#offline-count').textContent=`${count}/${total} 首已缓存${bytes?' · '+mb(bytes):''}`;
 $('#cache-progress').max=Math.max(1,total);$('#cache-progress').value=count;
 const b=$('#cache-all');
 b.textContent=cacheTask?(cacheTask.stopping?'正在停止…':'暂停下载'):count===total&&total?'✓ 全部已缓存':count?'↓ 继续缓存':'↓ 一键缓存全部';
 b.disabled=cacheTask?cacheTask.stopping:!cacheAvailable||!navigator.onLine||!total||count===total;
 $('#cache-clear').disabled=!!cacheTask||!cached.size;
 if(!cacheAvailable)$('#offline-help').textContent='此浏览器暂不支持离线存储，请在 Safari / Chrome 中打开。';
 else if(cacheTask)$('#offline-help').textContent='正在保存歌曲，请保持页面打开。';
 else if(!navigator.onLine)$('#offline-help').textContent=count?'当前离线，已缓存歌曲可继续播放。':'当前离线，联网后可缓存歌曲。';
 else if(count===total&&total)$('#offline-help').textContent='全部下载完成，离线也能听。';
 else $('#offline-help').textContent=`联网下载后离线可听${missingBytes?' · 剩余约 '+mb(missingBytes):''}，建议使用 Wi-Fi。`;
}
async function downloadTrack(cache,t,signal){
 const url=trackURL(t),parsed=new URL(url);
 const prefix=new URL('music/',location.href);
 if(parsed.origin!==prefix.origin||!parsed.pathname.startsWith(prefix.pathname))throw Error('invalid music path');
 const response=await fetch(url,{cache:'no-store',signal});
 if(response.status!==200||response.headers.has('Content-Range'))throw Error('incomplete response');
 const type=response.headers.get('Content-Type')||'';
 if(type.includes('text/html'))throw Error('not audio');
 const blob=await response.blob();
 if(!blob.size||(t.bytes!=null&&blob.size!==t.bytes))throw Error('size mismatch');
 if(t.digest){
  const hash=await crypto.subtle.digest('SHA-256',await blob.arrayBuffer());
  const hex=Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('');
  if(hex!==t.digest)throw Error('content mismatch');
 }
 if(signal.aborted)throw new DOMException('Aborted','AbortError');
 const mime=({mp3:'audio/mpeg',m4a:'audio/mp4',aac:'audio/aac',wav:'audio/wav',ogg:'audio/ogg',flac:'audio/flac'})[parsed.pathname.split('.').at(-1).toLowerCase()]||'application/octet-stream';
 await cache.put(url,new Response(blob,{status:200,headers:{'Content-Type':type.startsWith('audio/')?type:mime,'Content-Length':String(blob.size),'Accept-Ranges':'bytes'}}));
 cached.add(url);
}
async function refreshChangedCache(){
 if(refreshingCache||cacheTask||!navigator.onLine||!cacheAvailable||!navigator.serviceWorker.controller)return;
 const changed=changedCachedTracks(all,cached);
 if(!changed.length)return;
 refreshingCache=true;
 try{
  const c=await caches.open(AUDIO_CACHE);
  const task={controller:new AbortController(),stopping:false};cacheTask=task;updateCacheUI();
  for(const t of changed){
   if(task.controller.signal.aborted||!navigator.onLine)break;
   try{await downloadTrack(c,t,task.controller.signal);render()}catch(e){if(e.name==='QuotaExceededError'||task.controller.signal.aborted)break}
  }
 }catch{}finally{cacheTask=null;refreshingCache=false;await readCache();render()}
}
async function cacheAll(){
 if(cacheTask){cacheTask.stopping=true;cacheTask.controller.abort();updateCacheUI();return}
 if(!navigator.onLine||!cacheAvailable)return;
 if(!navigator.serviceWorker.controller){status('离线播放器正在初始化，请稍后再试。');return}
 const task={controller:new AbortController(),stopping:false};cacheTask=task;status('');updateCacheUI();
 let failed=0,quota=false;
 try{
  const c=await caches.open(AUDIO_CACHE);
  // Ask for persistence on the user's download gesture where supported.
  navigator.storage?.persist?.().catch(()=>{});
  for(const t of all.slice()){
   if(task.controller.signal.aborted||!navigator.onLine)break;
   if(isCached(t))continue;
   try{await downloadTrack(c,t,task.controller.signal)}catch(e){if(task.controller.signal.aborted)break;if(e.name==='QuotaExceededError'){quota=true;break}failed++}
   render();
  }
 }catch{failed++}
 finally{
  cacheTask=null;await readCache();render();
  const count=all.filter(isCached).length;
  status(quota?'设备可用存储空间不足，已下载的歌曲保留。':task.stopping?'下载已暂停，已缓存歌曲可用；下次继续。':!navigator.onLine?'网络已断开，已缓存歌曲保留，联网后可继续。':failed?`有 ${failed} 首未下载成功，点击继续缓存可重试。`:count===all.length?'全部歌曲缓存完成，可以断网播放。':'已保存已下载歌曲。');
 }
}
$('#cache-all').onclick=cacheAll;
$('#cache-clear').onclick=async()=>{
 if(cacheTask||!confirm('清理本设备的离线歌曲缓存？不会删除仓库中的歌曲。'))return;
 try{await caches.delete(AUDIO_CACHE);await readCache();render();status('已清理离线歌曲缓存。')}catch{status('清理失败，请稍后再试。')}
};
if('serviceWorker'in navigator){
 try{registration=await navigator.serviceWorker.register('sw.js',{updateViaCache:'none'})}catch{}
 navigator.serviceWorker.addEventListener('controllerchange',()=>{refresh().then(readCache).then(render).then(refreshChangedCache)});
}
await refresh();await readCache();render();refreshChangedCache();
const recheck=async()=>{checkSleep();await refresh();await readCache();render();refreshChangedCache();registration?.update().catch(()=>{})};
document.addEventListener('visibilitychange',()=>{if(!document.hidden)recheck()});
window.addEventListener('online',recheck);
window.addEventListener('offline',()=>{cacheTask?.controller.abort();readCache().then(render)});

