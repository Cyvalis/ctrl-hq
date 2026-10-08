'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const Core=require('../edit-core.js');
const {buildResolveExport}=require('../resolve-export.cjs');
function sample(){
 const temp=fs.mkdtempSync(path.join(os.tmpdir(),'mathan-resolve-'));
 const file=path.join(temp,'source & test.mp4');
 fs.writeFileSync(file,'source placeholder');
 return{temp,file,assets:[{id:'a',path:file,name:'Tarkov & "Intro"',kind:'Video',storage:'path',durationSeconds:120}]};
}
test('videoAt selects upper playable track, ignoring notes and VO placeholders',()=>{
 const ed=Core.initialize({clips:[
  {id:'v1',track:'V1',sourceAssetId:'a',timelineStart:0,sourceInSeconds:12,sourceOutSeconds:22},
  {id:'v2',track:'V2',sourceAssetId:'b',timelineStart:4,sourceInSeconds:10,sourceOutSeconds:13},
  {id:'vo',track:'A1',timelineStart:0,sourceInSeconds:0,sourceOutSeconds:30},
  {id:'note',track:'N1',timelineStart:0,sourceInSeconds:0,sourceOutSeconds:30}
 ]});
 assert.equal(Core.videoAt(ed,2).id,'v1');
 assert.equal(Core.videoAt(ed,5).id,'v2');
 assert.equal(Core.videoAt(ed,11),null);
});
test('creative direction and director suggestions survive reopen',()=>{
 const ed=Core.initialize({creativeDirection:{vision:'deadpan',tone:'dry',pacing:'dynamic',avoid:'loud memes'},
  directorAdvice:[{id:'s1',type:'voiceover',script:'Draft'}],
  directorChat:[{role:'user',text:'more tension'}]});
 const again=Core.initialize(ed);
 assert.equal(again.creativeDirection.vision,'deadpan');
 assert.equal(again.directorAdvice[0].id,'s1');
 assert.equal(again.directorChat[0].text,'more tension');
});
test('FCPXML keeps source trims, lane offsets, notes and escaped media URLs',()=>{
 const {temp,file,assets}=sample();
 try{
   const timeline=Core.initialize({fps:60,clips:[
     {id:'v1',track:'V1',sourceAssetId:'a',timelineStart:0,sourceInSeconds:10,sourceOutSeconds:15,label:'Intro & joke'},
     {id:'v2',track:'V2',sourceAssetId:'a',timelineStart:7,sourceInSeconds:23,sourceOutSeconds:25,label:'Cutaway'},
     {id:'vo',track:'A1',timelineStart:4,sourceInSeconds:0,sourceOutSeconds:6,label:'VO',script:'More <context>'}
   ],creativeDirection:{vision:'dry comedy'}});
   const result=buildResolveExport({title:'Rough & Ready',timeline,assets});
   assert.match(result.xml,/fcpxml version="1.10"/);
   assert.match(result.xml,/lane="1" offset="0\/60s" start="600\/60s" duration="300\/60s"/);
   assert.match(result.xml,/lane="2" offset="420\/60s" start="1380\/60s" duration="120\/60s"/);
   assert.match(result.xml,/VOICEOVER:/);
   assert.match(result.xml,/&amp;/);
   assert.ok(result.xml.includes(pathToFileURL(file).href.replace(/&/g,'&amp;')));
   assert.equal(result.exportedClips,2);
   assert.match(result.companion,/dry comedy/);
   assert.equal(result.warnings.length,0);
 }finally{fs.rmSync(temp,{recursive:true,force:true})}
});
test('missing assets skip with warning, and prevent empty export',()=>{
 const {temp,assets}=sample();
 try{
   const timeline=Core.initialize({clips:[{id:'a',track:'V1',sourceAssetId:'a',sourceInSeconds:0,sourceOutSeconds:3}]});
   fs.rmSync(temp,{recursive:true,force:true});
   assert.throws(()=>buildResolveExport({title:'Missing',timeline,assets}),/No playable local media/);
 }finally{fs.rmSync(temp,{recursive:true,force:true})}
});


test('Director rejects fabricated clip IDs and keeps suggestions as optional proposals',async()=>{
 const {createEditorIntelligence}=require('../editor-intelligence.cjs');
 const ai=createEditorIntelligence({
   modelJson:async()=>({reply:'Let the failure breathe.',suggestions:[
     {clipId:'fabricated',type:'voiceover',title:'fake',script:'wrong'},
     {clipId:'real',type:'voiceover',title:'Contrast',script:'I was incredibly prepared.',
      offsetSeconds:999,durationSeconds:9,why:'Undercuts confidence'}
   ]}),sendAiEvent:()=>{}
 });
 const result=await ai.directorSuggest({direction:{vision:'dry humour',avoid:'forced memes'},
   clips:[{id:'real',label:'Opening',track:'V1',timelineStart:10,duration:5,notes:'Nervous preparation'}]});
 assert.equal(result.suggestions.length,1);
 assert.equal(result.suggestions[0].clipId,'real');
 assert.equal(result.suggestions[0].timelineSeconds,14.75);
 assert.equal(result.suggestions[0].reviewRequired,true);
 assert.equal(result.suggestions[0].placed,false);
});
test('integration has Resolve-first button, approved VO placeholder and protected local IPC',()=>{
 const source=fs.readFileSync(path.join(__dirname,'..','edit-studio.js'),'utf8');
 const electron=fs.readFileSync(path.join(__dirname,'..','electron.cjs'),'utf8');
 const preload=fs.readFileSync(path.join(__dirname,'..','preload.cjs'),'utf8');
 assert.match(source,/Export to DaVinci Resolve/);
 assert.match(source,/MathanEdit\.saveDirection/);
 assert.match(source,/MathanEdit\.askDirector/);
 assert.match(source,/function timelineTick/);
 assert.match(source,/function syncTimelineMedia/);
 assert.match(source,/function placeDirector/);
 assert.match(electron,/ipcMain\.handle\('edit:resolve'/);
 assert.match(electron,/ipcMain\.handle\('ai:editor:director'/);
 assert.match(preload,/ipcRenderer\.invoke\('edit:resolve'/);
});
