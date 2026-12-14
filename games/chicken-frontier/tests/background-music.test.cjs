const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
const script=Array.from(html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)).at(-1)[1];
function media(bytes,type='audio/mpeg'){
 const pad=(3-bytes%3)%3;return `data:${type};base64,${'A'.repeat(Math.ceil(bytes/3)*4-pad)}${'='.repeat(pad)}`;
}
function environment(){
 const audio=[],elements={},documentEvents={},windowEvents={},rootEvents={},messages=[];
 const element=()=>({innerHTML:'',textContent:'',classList:{add(){},remove(){}},setAttribute(){},removeAttribute(){},focus(){},querySelector(){return null;},querySelectorAll(){return [];},addEventListener(event,callback){this.events??={};this.events[event]=callback;},click(){}});
 const root=element();root.addEventListener=(event,fn)=>rootEvents[event]=fn;
 const document={hidden:false,title:'',documentElement:{lang:''},querySelector(selector){if(selector==='#app')return root;if(selector.startsWith('#'))return elements[selector]??=element();return null;},querySelectorAll(){return [];},addEventListener(event,fn){documentEvents[event]=fn;},createElement(type){const el=element();if(type==='input'){el.files=[];elements.latestInput=el;}return el;}};
 class AudioMock{
  constructor(source){this.src=source;this.paused=true;this.currentTime=0;this.plays=0;this.pauses=0;audio.push(this);}
  play(){this.plays++;if(this.rejection)return Promise.reject(this.rejection);this.paused=false;return Promise.resolve();}
  pause(){this.pauses++;this.paused=true;}
  removeAttribute(name){delete this[name];}
  load(){}
 }
 const context=vm.createContext({console,document,Audio:AudioMock,localStorage:{getItem:()=>null,setItem(){}},window:{addEventListener:(event,fn)=>windowEvents[event]=fn},location:{protocol:'file:'},setTimeout(){return 1;},clearTimeout(){},requestAnimationFrame(){},URL,Blob,Error});
 const code=script.replace('render();requestAnimationFrame(frame);','');
 vm.runInContext(code+`\nrender=()=>{};showStoryPage=()=>{};toast=message=>messages.push(message);fileData=file=>Promise.resolve(file.data);Object.assign(globalThis,{BackgroundMusic,createProject,migrateProject,validateProject,projectMediaSize,projectMediaFits,gameMusicSettings,gameMusicHud,startPlay,closeStory,action,chooseGameMusic,syncGameMusic,bgm,sfx,getState:()=>({project,game,paused,storyRun}),setProject:p=>project=p});`,vm.createContext(Object.assign(context,{messages})));
 const project=context.createProject();project.map.path=[[0,5],[23,5]];project.gameMusic.audio=media(3);context.setProject(project);
 return {api:context,document,documentEvents,windowEvents,rootEvents,audio,elements,messages};
}
const tick=async()=>{await Promise.resolve();await Promise.resolve();};

test('old projects migrate to independent, optional game music settings',()=>{
 const {api}=environment(),old=api.createProject();delete old.gameMusic;
 const p=api.migrateProject(old);assert.equal(p.gameMusic.audio,null);assert.equal(p.gameMusic.volume,.25);assert.equal(p.story.music,null);api.validateProject(p);
 const data=api.createProject();data.story.music=media(3);data.gameMusic.audio=media(6);data.gameMusic.volume=.6;
 const restored=api.migrateProject(JSON.parse(JSON.stringify(data)));api.validateProject(restored);assert.equal(restored.gameMusic.audio,media(6));assert.equal(restored.gameMusic.volume,.6);assert.equal(restored.story.music,media(3));
});
test('audio format, file size and volume are validated on import',()=>{
 const {api}=environment(),p=api.createProject();
 for(const value of [-.1,1.1,'0.5',null,NaN]){p.gameMusic.volume=value;assert.throws(()=>api.validateProject(p),/背景音乐/);}
 p.gameMusic.volume=.25;p.gameMusic.audio='data:text/html;base64,AAAA';assert.throws(()=>api.validateProject(p),/背景音乐/);
 p.gameMusic.audio=media(20*1048576+1);assert.throws(()=>api.validateProject(p),/背景音乐/);
 p.gameMusic.audio=media(20*1048576);assert.doesNotThrow(()=>api.validateProject(p));
});
test('intro and game music share the 50 MB budget, with replacement accounting',()=>{
 const {api}=environment(),p=api.createProject(),image=media(5*1048576,'image/png');
 p.story.music=media(20*1048576);p.gameMusic.audio=media(20*1048576);p.story.slides=[{title:'',text:'',image},{title:'',text:'',image}];api.validateProject(p);assert.equal(api.projectMediaSize(p),50*1048576);
 assert.equal(api.projectMediaFits(p,p.gameMusic.audio,media(20*1048576)),true);
 p.story.slides.push({title:'',text:'',image:media(1,'image/png')});assert.throws(()=>api.validateProject(p),/50 MB/);
});
test('gameplay loops music at the chosen volume independently of sound effects',async()=>{
 const {api,audio}=environment();api.sfx.enabled=false;api.startPlay();await tick();
 assert.equal(audio.length,1);assert.equal(audio[0].loop,true);assert.equal(audio[0].volume,.25);assert.equal(audio[0].paused,false);assert.equal(api.getState().game.active,false);
 api.action('nextWave');await tick();assert.equal(audio.length,1);assert.equal(audio[0].paused,false);
 assert.match(api.gameMusicHud(),/data-music-volume/);assert.match(api.gameMusicSettings(),/gameMusicUpload/);
});
test('pause and resume preserve music position; speed changes do not affect it',async()=>{
 const {api,audio,rootEvents}=environment();api.startPlay();await tick();const track=audio[0];track.currentTime=12;
 api.action('pause');assert.equal(track.paused,true);api.action('pause');await tick();assert.equal(track.paused,false);assert.equal(track.currentTime,12);
 rootEvents.change({target:{hasAttribute:key=>key==='data-speed',value:'3'}});assert.equal(track.playbackRate,undefined);
});
test('hidden tabs pause music and returning resumes only when the game is not paused',async()=>{
 const {api,audio,document,documentEvents}=environment();api.startPlay();await tick();const track=audio[0];
 document.hidden=true;documentEvents.visibilitychange();assert.equal(track.paused,true);
 document.hidden=false;documentEvents.visibilitychange();await tick();assert.equal(track.paused,false);
 api.action('pause');document.hidden=true;documentEvents.visibilitychange();document.hidden=false;documentEvents.visibilitychange();await tick();assert.equal(track.paused,true);
});
test('restart replaces the old track without overlap; returning to editor stops playback',async()=>{
 const {api,audio}=environment();api.startPlay();await tick();const first=audio[0];first.currentTime=15;
 api.action('restart');await tick();assert.equal(first.paused,true);assert.equal(audio.length,2);assert.equal(audio[1].currentTime,0);assert.equal(audio[1].paused,false);
 api.action('editor');assert.equal(audio[1].paused,true);assert.equal(api.bgm.audio,null);assert.equal(api.getState().game,null);
});
test('intro music and gameplay music do not overlap during the transition',async()=>{
 const {api,audio}=environment(),p=api.getState().project;p.story.slides=[{title:'Intro',text:'',image:null}];p.story.music=media(6);
 api.startPlay();await tick();assert.equal(audio.length,1);assert.equal(audio[0].src,p.story.music);assert.equal(api.bgm.audio,null);
 api.closeStory(true);await tick();assert.equal(audio.length,2);assert.equal(audio[0].paused,true);assert.equal(audio[1].src,p.gameMusic.audio);assert.equal(audio[1].paused,false);
});
test('runtime music volume and mute are independent of SFX and saved design defaults',async()=>{
 const {api,audio,rootEvents}=environment();api.startPlay();await tick();const soundVolume=api.sfx.volume;
 rootEvents.input({target:{hasAttribute:key=>key==='data-music-volume',value:'60',dataset:{}}});assert.equal(audio[0].volume,.6);assert.equal(api.sfx.volume,soundVolume);assert.equal(api.getState().project.gameMusic.volume,.25);
 api.action('music');assert.equal(audio[0].paused,true);assert.equal(api.sfx.enabled,true);api.action('music');await tick();assert.equal(audio[0].paused,false);
});
test('the author volume slider stores a number and survives export',()=>{
 const {api,rootEvents}=environment();
 rootEvents.change({target:{hasAttribute:()=>false,dataset:{bind:'gameMusic.volume'},type:'range',tagName:'INPUT',value:'.6',min:'0',max:'1',step:'.05'}});
 assert.equal(api.getState().project.gameMusic.volume,.6);assert.equal(typeof JSON.parse(JSON.stringify(api.getState().project)).gameMusic.volume,'number');
});
test('upload supports audio aliases, rejects oversized files, and ignores a stale project',async()=>{
 const {api,elements,messages}=environment();api.chooseGameMusic();elements.latestInput.files=[{size:4,data:media(3,'audio/x-m4a')}];await elements.latestInput.events.change();assert.equal(api.getState().project.gameMusic.audio,media(3,'audio/mp4'));
 api.chooseGameMusic();elements.latestInput.files=[{size:20*1048576+1}];await elements.latestInput.events.change();assert.match(messages.at(-1),/20 MB/);
 api.chooseGameMusic();const pending=elements.latestInput;pending.files=[{size:4,data:media(6)}];const replacement=api.createProject();api.setProject(replacement);await pending.events.change();assert.equal(replacement.gameMusic.audio,null);
});
test('intro music can be reused and removed without changing the intro track',()=>{
 const {api}=environment(),p=api.getState().project;p.story.music=media(6);api.action('gameMusicUseIntro');assert.equal(p.gameMusic.audio,p.story.music);api.action('gameMusicRemove');assert.equal(p.gameMusic.audio,null);assert.equal(p.story.music,media(6));
});
test('autoplay rejection can be retried and stale play promises cannot restart an old track',async()=>{
 const {api}=environment(),made=[];let resolveOld;
 const player=new api.BackgroundMusic({makeAudio:source=>{const a={source,paused:true,pause(){this.paused=true;},play(){this.paused=false;return this.promise??Promise.resolve();}};made.push(a);return a;}});
 player.start({audio:'a',volume:.2});made[0].promise=Promise.reject(Object.assign(new Error('blocked'),{name:'NotAllowedError'}));player.setSuspended(false);await tick();assert.equal(player.blocked,true);
 made[0].promise=Promise.resolve();await player.play();assert.equal(player.blocked,false);
 player.start({audio:'b',volume:.2});made[1].promise=new Promise(resolve=>resolveOld=resolve);player.setSuspended(false);player.start({audio:'c',volume:.2});player.setSuspended(false);resolveOld();await tick();assert.equal(made[1].paused,true);assert.equal(made[2].paused,false);
});
test('page leave stops music and a restored page restarts it without duplicating audio',async()=>{
 const {api,audio,windowEvents}=environment();api.startPlay();await tick();windowEvents.pagehide();assert.equal(audio[0].paused,true);windowEvents.pageshow({persisted:true});await tick();assert.equal(audio.length,2);assert.equal(audio[1].paused,false);
});
