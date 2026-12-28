import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
const html=await readFile(new URL('../public/index.html',import.meta.url),'utf8');
const source=await readFile(new URL('../public/app.js',import.meta.url),'utf8');
const helpers=source.slice(source.indexOf('function syncNow(){'),source.indexOf('let installPrompt;'));
test('全屏页只使用同一个 audio，所有全屏 ID 唯一且存在',()=>{
 assert.equal((html.match(/<audio\b/g)||[]).length,1);
 const ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(x=>x[1]);
 assert.equal(new Set(ids).size,ids.length);
 for(const id of ['open-now','close-now','now-playing','full-title','full-album','full-cover','full-cache','full-toggle','full-prev','full-next','full-mode','full-seek','full-status','full-timer'])assert.ok(ids.includes(id),id);
 assert.match(html,/<dialog id="now-playing"/);
});
test('打开、关闭、同步 UI 不会重启音频，控制委托给原有播放器',()=>{
 const calls=[],nodes=new Map();
 const $=s=>{if(!nodes.has(s)){const node={dataset:{},attributes:{},hidden:false,open:false,paused:false,value:0,setAttribute(k,v){this.attributes[k]=v},getAttribute(k){return this.attributes[k]},addEventListener(k,f){this[k]=f},focus(){calls.push(s+':focus')},click(){calls.push(s+':click')},showModal(){this.open=true},close(){this.open=false;nodes.get(s).closeEvent?.()}};node.addEventListener=(k,f)=>{if(k==='close')node.closeEvent=f;else node[k]=f};nodes.set(s,node)}return nodes.get(s)};
 const audio={paused:false,currentTime:20,duration:60,src:'music/test.wav'};
 const classes=new Set();const c=vm.createContext({$,audio,current:{title:'测试曲目',album:{name:'SSS',cover:'icon.svg'}},isCached:()=>true,mode:1,modes:['列表循环','单曲循环','随机播放'],time:n=>String(n),progress:()=>calls.push('progress'),document:{body:{classList:{add:x=>classes.add(x),remove:x=>classes.delete(x)}}}});
 $('#seek').value=33;$('#timer').dataset.minutes=30;
 vm.runInContext(helpers,c);
 $('#open-now').onclick();assert.equal($('#now-playing').open,true);assert.ok(classes.has('full-player-open'));assert.equal($('#full-title').textContent,'测试曲目');assert.equal($('#full-cache').hidden,false);assert.equal($('#full-seek').value,33);assert.equal($('#full-toggle').textContent,'Ⅱ');assert.equal($('#full-mode-label').textContent,'单曲循环');assert.equal($('#full-timer-label').textContent,'30 分钟');
 assert.equal(audio.currentTime,20);assert.equal(audio.src,'music/test.wav');
 for(const [full,base]of [['full-toggle','toggle'],['full-prev','prev'],['full-next','next'],['full-mode','mode'],['full-timer','timer']]){$('#'+full).onclick();assert.ok(calls.includes('#'+base+':click'))}
 $('#full-seek').oninput({target:{value:50}});assert.equal(audio.currentTime,30);assert.ok(calls.includes('progress'));
 $('#close-now').onclick();assert.equal($('#now-playing').open,false);assert.ok(!classes.has('full-player-open'));assert.equal(audio.paused,false);assert.equal(audio.currentTime,30);
 audio.paused=true;c.current=null;vm.runInContext('syncNow();syncFullControls()',c);assert.equal($('#full-cache').hidden,true);assert.equal($('#full-toggle').textContent,'▶');
});
test('只自动更新曾缓存的同路径歌曲，不自动下载未缓存歌曲',()=>{
 const code=source.slice(source.indexOf('const audioPath='),source.indexOf('const available='));
 const c=vm.createContext({URL,trackURL:t=>new URL(t.url+'?v='+t.digest,'https://example.test/MusicPlanet/').href});
 vm.runInContext(code,c);
 const tracks=[{url:'music/SSS/a.wav',digest:'new'},{url:'music/SSS/b.wav',digest:'new'},{url:'music/SSS/c.wav',digest:'same'}];
 const urls=new Set(['https://example.test/MusicPlanet/music/SSS/a.wav?v=old','https://example.test/MusicPlanet/music/SSS/c.wav?v=same']);
 c.tracks=tracks;c.urls=urls;
 const result=vm.runInContext('changedCachedTracks(tracks,urls)',c);
 assert.deepEqual(Array.from(result,t=>t.url),['music/SSS/a.wav']);
});
