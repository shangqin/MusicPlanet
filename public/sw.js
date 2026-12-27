const VERSION='__VERSION__';
const CACHE='music-planet-'+VERSION;
const AUDIO_CACHE='mp-offline-audio-v1';
const SHELL=['style.css','app.js','icon.svg','icon-192.png','icon-512.png','manifest.webmanifest'];
const scope=new URL(self.registration.scope);
const libraryURL=new URL('library.json',scope).href;
const musicPath=new URL('music/',scope).pathname;

self.addEventListener('install',event=>event.waitUntil((async()=>{
 const cache=await caches.open(CACHE);
 // Keep library and assets from the same build. Reject incomplete deployments.
 const library=await fetch(libraryURL,{cache:'reload'});
 if(!library.ok)throw Error('library unavailable');
 const data=await library.clone().json();
 if(data.version!==VERSION)throw Error('library version mismatch');
 const covers=[...new Set(data.albums.map(a=>a.cover).filter(c=>c!=='icon.svg'))];
 const pageURL=new URL('index.html',scope).href;
 const page=await fetch(pageURL,{cache:'reload'});
 if(!page.ok)throw Error('page unavailable');
 const html=await page.clone().text();
 if(!html.includes('app.'+VERSION+'.js')||!html.includes('style.'+VERSION+'.css'))throw Error('page version mismatch');
 await cache.addAll([...SHELL,...covers].map(p=>new Request(new URL(p,scope),{cache:'reload'})));
 await cache.put(pageURL,page.clone());await cache.put(scope.href,page);
 await cache.put(libraryURL,library);
 await self.skipWaiting();
})()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{
 const keys=await caches.keys();
 await Promise.all(keys.filter(k=>k.startsWith('music-planet-')&&k!==CACHE).map(k=>caches.delete(k)));
 await self.clients.claim();
})()));

// Audio elements (notably on iOS) may request a byte range, including bytes=0-1.
// Cache only complete responses; synthesize valid single-range responses locally.
async function fromCachedAudio(response,range){
 if(!range)return response;
 const blob=await response.blob(),size=blob.size;
 const match=/^bytes=(\d*)-(\d*)$/i.exec(range.trim());
 const fail=()=>new Response(null,{status:416,headers:{'Content-Range':'bytes */'+size,'Accept-Ranges':'bytes'}});
 if(!match||(!match[1]&&!match[2])||!size)return fail();
 let start,end;
 if(!match[1]){
  const suffix=Number(match[2]);if(!Number.isSafeInteger(suffix)||suffix<=0)return fail();
  start=Math.max(0,size-suffix);end=size-1;
 }else{
  start=Number(match[1]);end=match[2]?Math.min(Number(match[2]),size-1):size-1;
  if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start>=size||end<start)return fail();
 }
 return new Response(blob.slice(start,end+1),{status:206,headers:{
  'Content-Type':response.headers.get('Content-Type')||'application/octet-stream',
  'Content-Range':`bytes ${start}-${end}/${size}`,'Content-Length':String(end-start+1),'Accept-Ranges':'bytes'
 }});
}
async function audioRequest(request){
 try{
  const cache=await caches.open(AUDIO_CACHE);
  const cached=await cache.match(request.url);
  if(cached?.status===200)return await fromCachedAudio(cached,request.headers.get('Range'));
 }catch{}
 try{return await fetch(request)}catch{return new Response(null,{status:503,statusText:'Offline audio not cached'})}
}
async function shellRequest(request){
 const cache=await caches.open(CACHE);
 const url=new URL(request.url);
 if(request.mode==='navigate'){
  const cached=await cache.match(new URL('index.html',scope).href);
  if(cached)return cached;
 }
 const cached=await cache.match(request);
 if(cached)return cached;
 try{return await fetch(request)}catch{return new Response(null,{status:503,statusText:'Offline'})}
}
self.addEventListener('fetch',event=>{
 const request=event.request,url=new URL(request.url);
 if(request.method!=='GET'||url.origin!==scope.origin||!url.pathname.startsWith(scope.pathname))return;
 if(url.pathname.startsWith(musicPath)&&/\.(mp3|m4a|aac|wav|ogg|flac)$/i.test(url.pathname)){
  event.respondWith(audioRequest(request));return;
 }
 event.respondWith(shellRequest(request));
});
