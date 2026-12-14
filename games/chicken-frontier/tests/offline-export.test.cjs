const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
const script=html.match(/<script id="chicken-engine"[^>]*>([\s\S]*?)<\/script>/)[1];
const styles=html.match(/<style id="chicken-style">([\s\S]*?)<\/style>/)[1];
const data=type=>'data:'+type+';base64,AAAA';
function env({bundle=null,saved=null,storageBlocked=false,code=script,boot=false}={}){
 const events={},elements={},audio=[],downloads=[],blobs=[],reads=[],writes=[];
 const ctx=new Proxy({measureText:()=>({width:30}),createLinearGradient:()=>({addColorStop(){}}),createRadialGradient:()=>({addColorStop(){}})},{get:(o,k)=>o[k]??(()=>{}),set:(o,k,v)=>(o[k]=v,true)});
 const element=()=>({innerHTML:'',textContent:'',scrollTop:0,classList:{add(){},remove(){}},setAttribute(){},removeAttribute(){},remove(){},focus(){},querySelector:()=>element(),querySelectorAll:()=>[],addEventListener(){},getContext:()=>ctx,appendChild(){},getBoundingClientRect:()=>({left:0,top:0,width:1152,height:672}),click(){downloads.push({href:this.href,download:this.download});}});
 const root=element();root.addEventListener=(e,fn)=>events[e]=fn;
 const document={hidden:false,title:'',documentElement:{lang:''},querySelector(q){
  if(q==='script#chicken-offline-project')return bundle===null?null:{textContent:typeof bundle==='string'?bundle:JSON.stringify(bundle)};
  if(q==='style#chicken-style')return {textContent:styles};if(q==='script#chicken-engine')return {textContent:code};
  if(q==='#app')return root;if(q==='#importFile'||q==='#bgFile')return bundle===null?(elements[q]??=element()):null;
  if(q.startsWith('#')||q==='.inspector')return elements[q]??=element();return null;
 },querySelectorAll:()=>[],createElement:()=>element(),addEventListener:(e,fn)=>events['document:'+e]=fn};
 class Audio{constructor(src){this.src=src;this.paused=true;audio.push(this);}play(){this.paused=false;return Promise.resolve();}pause(){this.paused=true;}removeAttribute(){}load(){}}
 class Image{set src(v){this._src=v;this.width=100;this.height=100;this.onload?.();}get src(){return this._src;}}
 const api=vm.createContext({console,document,Audio,Image,localStorage:{getItem(k){reads.push(k);if(storageBlocked)throw Error('blocked');return k==='chicken-project-v1'&&saved?JSON.stringify(saved):k==='chicken-language'?'en':null;},setItem(k,v){writes.push(k);if(storageBlocked)throw Error('blocked');}},window:{addEventListener(){}},location:{protocol:bundle===null?'https:':'file:'},setTimeout:()=>1,clearTimeout(){},requestAnimationFrame(){},URL:{createObjectURL(b){blobs.push(b);return 'blob:offline';},revokeObjectURL(){}},Blob,Error});
 vm.runInContext((boot?code:code.replace('render();requestAnimationFrame(frame);',''))+'\nObject.assign(globalThis,{createProject,validateProject,buildOfflineGame,serializeOfflineBundle,offlineFilename,exportOfflineGame,action,startPlay,closeStory,render,place,save,header,result,sidebar,statusbar,bgm,sfx,assetData,SOUND_SOURCES,getState:()=>({project,game,storyRun,lang,PLAYER_MODE,offlineError}),setProject:p=>project=p});',api);
 return {api,root,events,audio,downloads,blobs,reads,writes,document};
}
const plain=v=>JSON.parse(JSON.stringify(v));
function authored(){
 const p=env().api.createProject();p.title='自制游戏';p.titleEn='My game';p.map.path=[[0,5],[23,5]];p.map.obstacles=[[2,2]];p.background=data('image/png');p.settings.gold=888;p.towers[0].damage=31;p.enemies[0].hp=123;p.towers[0].routes[0].tiers[0].damage=-3;
 p.story.slides=[{title:'Chapter 1',text:'Hello',image:data('image/png')}];p.story.music=data('audio/mpeg');p.gameMusic.audio=data('audio/ogg');p.gameMusic.volume=.6;return p;
}
function exported(p=authored(),language='en'){const e=env();return e.api.buildOfflineGame(p,language,styles,script);}
function bundleFrom(s){return JSON.parse(s.match(/<script id="chicken-offline-project"[^>]*>([\s\S]*?)<\/script>/)[1]);}
test('standalone file round-trips the entire authored project and embeds trusted runtime and assets',()=>{
 const p=authored(),out=exported(p),b=bundleFrom(out);assert.deepEqual(b.project,plain(p));assert.equal(b.language,'en');assert.equal((out.match(/<script[^>]*>[\s\S]*?<\/script>/g)||[]).length,2);assert.equal((out.match(/<\/script>/g)||[]).length,2);
 assert.equal(out.match(/<script id="chicken-engine"[^>]*>([\s\S]*?)<\/script>/)[1],script);assert.equal(out.match(/<style id="chicken-style">([\s\S]*?)<\/style>/)[1],styles);
 assert.doesNotMatch(out,/<(?:script|link)[^>]+(?:src|href)=/);const e=env();assert.ok(Object.values(e.api.assetData).every(s=>s.startsWith('data:image/')));assert.ok(Object.values(e.api.SOUND_SOURCES).every(s=>s.startsWith('data:audio/')));
});
test('HTML and JSON escaping preserve story text without adding executable markup',()=>{
 const p=authored();p.title=p.titleEn='</title><script>bad()</script>';p.story.slides[0].text='</script><script>bad()</script> & < > \u2028\u2029 中文';
 const out=exported(p),b=bundleFrom(out);assert.deepEqual(b.project,plain(p));assert.equal((out.match(/<script[^>]*>[\s\S]*?<\/script>/g)||[]).length,2);assert.match(out,/<title>&lt;\/title&gt;/);
});
test('offline boots on file protocol, ignores browser saves and needs no storage',()=>{
 const p=authored();for(const storageBlocked of [false,true]){
  const e=env({bundle:bundleFrom(exported(p,'zh')),saved:authored(),storageBlocked,boot:true});
  assert.equal(e.api.getState().PLAYER_MODE,true);assert.deepEqual(plain(e.api.getState().project),plain(p));assert.equal(e.api.getState().lang,'zh');assert.deepEqual(e.reads,[]);assert.deepEqual(e.writes,[]);
  assert.match(e.root.innerHTML,/data-action="play"/);assert.doesNotMatch(e.root.innerHTML,/data-action="(?:save|export|import|offlineGame|editor)"|data-section=/);
 }
});
test('offline supports intro, gameplay, build, waves, pause, restart and title without editing saves',()=>{
 const e=env({bundle:bundleFrom(exported()),storageBlocked:true,boot:true}),{api}=e;api.action('play');assert.ok(api.getState().storyRun);assert.match(e.root.innerHTML,/Chapter 1/);assert.equal(e.audio[0].src,data('audio/mpeg'));
 api.closeStory(true);assert.ok(api.getState().game);assert.equal(e.audio[0].paused,true);assert.equal(e.audio[1].src,data('audio/ogg'));assert.equal(api.getState().game.gold,888);assert.match(e.root.innerHTML,/data-build="ball"/);assert.doesNotMatch(e.root.innerHTML,/data-action="editor"|data-section=/);
 const g=api.getState().game;assert.ok(g.build('ball',1,4).tower);api.action('nextWave');assert.equal(g.active,true);api.action('pause');assert.equal(e.audio[1].paused,true);api.action('pause');assert.equal(e.audio[1].paused,false);
 api.action('restart');assert.ok(api.getState().storyRun);api.closeStory(true);assert.notEqual(api.getState().game,g);api.action('playerHome');assert.equal(api.getState().game,null);assert.equal(api.bgm.audio,null);assert.match(e.root.innerHTML,/Start game/);assert.deepEqual(e.writes,[]);
});
test('offline blocks editor actions, keyboard saves and value edits',()=>{
 const e=env({bundle:bundleFrom(exported()),boot:true}),before=plain(e.api.getState().project);
 for(const a of ['save','export','import','offlineGame','editor','new','clearPath','undo','redo','gameMusicRemove'])e.api.action(a);
 e.api.save();e.api.place(1,1);e.events['document:keydown']({key:'s',ctrlKey:true,preventDefault(){},target:{tagName:'BODY'}});
 e.events.change({target:{hasAttribute:()=>false,dataset:{bind:'settings.gold'},value:'1',type:'number',min:'0',max:'1000000',step:'1'}});
 assert.deepEqual(plain(e.api.getState().project),before);assert.deepEqual(e.writes,[]);assert.deepEqual(e.downloads,[]);
 e.api.action('language');assert.equal(e.api.getState().lang,'zh');assert.deepEqual(e.writes,[]);
});
test('bad or unsupported embedded project shows an error and cannot start a default game',()=>{
 for(const bundle of ['{bad',{}, {version:2,language:'en',project:authored()},{version:1,language:'en',project:{}}]){
  const e=env({bundle,boot:true});assert.ok(e.api.getState().offlineError);assert.match(e.root.innerHTML,/role="alert"/);e.api.action('play');assert.equal(e.api.getState().game,null);assert.doesNotMatch(e.root.innerHTML,/data-action="play"/);
 }
});
test('empty paths and invalid stats prevent exporting a broken game',()=>{
 const e=env(),p=e.api.createProject();assert.throws(()=>e.api.buildOfflineGame(p,'zh',styles,script),/道路/);p.map.path=[[0,5],[23,5]];p.towers[0].damage=-5;assert.throws(()=>e.api.buildOfflineGame(p,'en',styles,script));
});
test('export button downloads HTML with the current unsaved project and a safe filename',async()=>{
 const e=env(),p=authored();p.titleEn='My / Game:*?';e.api.setProject(p);e.api.action('offlineGame');assert.equal(e.downloads.length,1);assert.match(e.downloads[0].download,/^My _ Game___-game\.html$/);assert.equal(e.blobs[0].type,'text/html;charset=utf-8');
 const out=await e.blobs[0].text();assert.deepEqual(bundleFrom(out).project,plain(p));assert.match(e.api.header(),/data-action="offlineGame"/);assert.match(e.api.header(),/data-action="export"/);
});
test('online saved-project loading and storage-denied startup still work',()=>{
 const p=authored(),e=env({saved:p});assert.equal(e.api.getState().PLAYER_MODE,false);assert.equal(e.api.getState().project.settings.gold,888);assert.equal(e.api.getState().lang,'en');assert.doesNotThrow(()=>env({storageBlocked:true}));
});
test('player results keep restart and title actions without editor text',()=>{
 const e=env({bundle:bundleFrom(exported())});e.api.action('play');e.api.closeStory(true);e.api.getState().game.won=true;const result=e.api.result();assert.match(result,/All waves completed!/);assert.match(result,/data-action="playerHome"/);assert.doesNotMatch(result,/editor|playtest/i);
});
