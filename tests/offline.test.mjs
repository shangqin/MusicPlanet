import {test} from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';import vm from 'node:vm';
const ctx=vm.createContext({self:{registration:{scope:'https://example.test/MusicPlanet/'},addEventListener(){}},URL,Response,Request,Blob,Number,Math,Error});
vm.runInContext(await readFile(new URL('../public/sw.js',import.meta.url),'utf8'),ctx);
const body=()=>new Response(new Uint8Array([0,1,2,3,4,5,6,7]),{headers:{'Content-Type':'audio/wav','Content-Length':'8'}});
test('离线 Range 请求：iOS 探测、开放区间、后缀及越界',async()=>{
 for(const [range,start,end] of [['bytes=0-1',0,1],['bytes=3-',3,7],['bytes=-2',6,7],['bytes=5-99',5,7]]){
  const r=await ctx.fromCachedAudio(body(),range);
  assert.equal(r.status,206);assert.equal(r.headers.get('Content-Range'),`bytes ${start}-${end}/8`);assert.equal(r.headers.get('Content-Length'),String(end-start+1));
  assert.deepEqual([...new Uint8Array(await r.arrayBuffer())],Array.from({length:end-start+1},(_,i)=>i+start));
 }
 for(const range of ['bytes=8-','bytes=3-1','bytes=-0','bytes=0-1,3-4','invalid']){const r=await ctx.fromCachedAudio(body(),range);assert.equal(r.status,416);assert.equal(r.headers.get('Content-Range'),'bytes */8')}
 assert.equal((await ctx.fromCachedAudio(body(),null)).status,200);
});
test('离线缓存命中不访问网络；无缓存时离线返回 503',async()=>{
 let hit=true,calls=0;
 ctx.caches={open:async()=>({match:async()=>hit?body():undefined})};
 ctx.fetch=async()=>{calls++;throw Error('offline')};
 const req=new Request('https://example.test/MusicPlanet/music/a.wav?v=1',{headers:{Range:'bytes=0-1'}});
 const r=await ctx.audioRequest(req);assert.equal(r.status,206);assert.equal(calls,0);
 hit=false;assert.equal((await ctx.audioRequest(req)).status,503);assert.equal(calls,1);
});
test('完整下载、摘要和大小核验，失败或暂停不标记为已缓存',async()=>{
 const source=await readFile(new URL('../public/app.js',import.meta.url),'utf8');
 const code=source.slice(source.indexOf('async function downloadTrack('),source.indexOf('async function cacheAll('));
 const {webcrypto}=await import('node:crypto');
 const binary=new Uint8Array([17,23,42]);const hash=Buffer.from(await webcrypto.subtle.digest('SHA-256',binary)).toString('hex');
 let response=()=>new Response(binary,{headers:{'Content-Type':'application/octet-stream'}});
 let puts=0;
 const c=vm.createContext({URL,Response,DOMException,crypto:webcrypto,location:{href:'https://example.test/MusicPlanet/'},cached:new Set(),trackURL:t=>new URL(t.url+'?v='+t.digest,'https://example.test/MusicPlanet/').href,fetch:async()=>response()});
 vm.runInContext(code,c);
 const cache={put:async(url,r)=>{puts++;assert.equal(r.status,200);assert.equal(r.headers.get('Content-Type'),'audio/wav');assert.equal((await r.arrayBuffer()).byteLength,3)}};
 const track={url:'music/test.wav',bytes:3,digest:hash},signal=new AbortController().signal;
 await c.downloadTrack(cache,track,signal);assert.equal(c.cached.size,1);assert.equal(puts,1);
 c.cached.clear();
 for(const t of [{...track,bytes:4},{...track,digest:'0'.repeat(64)},{...track,url:'https://other.test/music/test.wav'}])await assert.rejects(()=>c.downloadTrack(cache,t,signal));
 response=()=>new Response(binary,{status:206,headers:{'Content-Range':'bytes 0-2/3'}});await assert.rejects(()=>c.downloadTrack(cache,track,signal));
 response=()=>new Response(binary);const paused=new AbortController();paused.abort();await assert.rejects(()=>c.downloadTrack(cache,track,paused.signal));
 assert.equal(puts,1);assert.equal(c.cached.size,0);
});
test('安装验证同一版本的 HTML 与曲库；新版激活保留音频缓存',async()=>{
 const source=(await readFile(new URL('../public/sw.js',import.meta.url),'utf8')).replace('__VERSION__','unit123').replaceAll('app.js','app.unit123.js').replaceAll('style.css','style.unit123.css');
 const listeners={},puts=[],removed=[];let claimed=false,skipped=false;
 const cache={addAll:async(reqs)=>assert.ok(reqs.some(r=>r.url.endsWith('app.unit123.js'))),put:async(k,r)=>{puts.push(k);assert.equal(r.status,200)}};
 const context=vm.createContext({self:{registration:{scope:'https://example.test/MusicPlanet/'},addEventListener:(k,f)=>listeners[k]=f,skipWaiting:async()=>{skipped=true},clients:{claim:async()=>{claimed=true}}},URL,Request,Response,Blob,caches:{open:async()=>cache,keys:async()=>['music-planet-old','music-planet-unit123','mp-offline-audio-v1'],delete:async(k)=>removed.push(k)},fetch:async(url)=>String(url).endsWith('library.json')?new Response(JSON.stringify({version:'unit123',albums:[]})):new Response('<script src="app.unit123.js"></script><link href="style.unit123.css">')});
 vm.runInContext(source,context);
 const run=async(name)=>{let promise;listeners[name]({waitUntil:p=>{promise=p}});await promise};
 await run('install');assert.ok(skipped);assert.equal(puts.length,3);
 await run('activate');assert.ok(claimed);assert.deepEqual(removed,['music-planet-old']);
 context.fetch=async()=>new Response(JSON.stringify({version:'old',albums:[]}));await assert.rejects(()=>run('install'),/version mismatch/);
});
