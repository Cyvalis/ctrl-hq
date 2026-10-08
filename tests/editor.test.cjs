const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const os=require('node:os');
const Core=require('../edit-core.js');
const {createEditorIntelligence}=require('../editor-intelligence.cjs');
const root=path.resolve(__dirname,'..');
const studio=fs.readFileSync(path.join(root,'edit-studio.js'),'utf8');
const styles=fs.readFileSync(path.join(root,'edit-studio.css'),'utf8');
const main=fs.readFileSync(path.join(root,'CTRL-HQ-Preview.html'),'utf8');
const electron=fs.readFileSync(path.join(root,'electron.cjs'),'utf8');
const preload=fs.readFileSync(path.join(root,'preload.cjs'),'utf8');

test('edit model migrates verified Story Room beats without duplicating them on reopen',()=>{
 const beats=[{id:'beat1',label:'I die at Dorms',type:'Failure',mediaRole:'A-roll',
   sourceAssetId:'a1',sourceInSeconds:60,sourceOutSeconds:72,verified:true},
 {id:'beat2',label:'B roll walk',type:'B-roll',mediaRole:'B-roll',
   sourceAssetId:'a2',sourceInSeconds:10,sourceOutSeconds:15,verified:false}];
 let e=Core.initialize({},beats);
 assert.equal(e.clips.length,2);
 assert.equal(e.clips[0].track,'V1');assert.equal(e.clips[1].track,'V2');
 assert.equal(e.clips[0].verified,true);
 e=Core.initialize(e,beats);
 assert.equal(e.clips.length,2);
 assert.equal(e.clips[0].linkedBeatId,'beat1');
 assert.equal(e.clips[1].linkedBeatId,'beat2');
});
test('editing move trim split snap and remove is non destructive to originals',()=>{
 const e=Core.initialize({fps:30,zoom:10,snap:true},[]);
 const c=Core.insert(e,{id:'c1',label:'source',sourceInSeconds:10,sourceOutSeconds:20,track:'V1',timelineStart:0});
 assert.equal(Core.duration(c),10);
 assert.equal(Core.move(e,'c1','V2',6),true);
 assert.equal(c.timelineStart,6);
 assert.equal(Core.snapped(e,5.6,'c1'),5.5);
 assert.equal(Core.trim(e,'c1','left',8),true);
 assert.equal(c.sourceInSeconds,12);assert.equal(c.timelineStart,8);
 assert.equal(Core.trim(e,'c1','right',14),true);assert.equal(c.sourceOutSeconds,18);
 const split=Core.split(e,'c1',11);
 assert.ok(split);
 assert.equal(c.sourceOutSeconds,15);assert.equal(split.sourceInSeconds,15);
 assert.equal(Core.length(e),14);
 assert.equal(Core.deleteClip(e,split.id),true);assert.equal(e.clips.length,1);
});
test('timecode is frame based and CSV keeps accurate source and timeline ranges',()=>{
 assert.equal(Core.timecode(60.5,30),'00:01:00:15');
 const e=Core.initialize({clips:[{id:'clip1',track:'V1',timelineStart:20,
   sourceAssetId:'a1',sourceInSeconds:8,sourceOutSeconds:20,label:'I said "oops"'}]},[]);
 const csv=Core.csv(e,[{id:'a1',name:'file.mp4',path:'C:\\Recordings\\raid.mp4'}]);
 assert.match(csv,/20\.00/);assert.match(csv,/32\.00/);
 assert.match(csv,/raid\.mp4/);assert.match(csv,/"I said ""oops"""/);
});
test('AI candidate ranking rejects invented ids/timestamps',async()=>{
 const ai=createEditorIntelligence({
  requireOpenAIKey:()=> 'example',
  openAIJson:async()=>({output:'mock'}),
  responseOutputText:()=>JSON.stringify({matches:[
   {id:'invented',score:100,role:'Payoff',why:'not in source'},
   {id:'trusted',score:83,role:'Setup',why:'good source',placement:'opening',pacing:'short'}
  ]}),
  parseModelJson:(value)=>JSON.parse(value),
  runProcess:async()=>({stderr:''}),ffmpegBinary:()=>'',probeMediaFile:async()=>({}),
  analysisFolder:()=>'',sendAiEvent:()=>{}
 });
 const result=await ai.rankCandidates({query:'interesting raid',candidates:[
  {id:'trusted',asset:'a1',title:'short quote',text:'evidence',start:12,end:18}
 ]});
 assert.equal(result.matches.length,1);assert.equal(result.matches[0].id,'trusted');
 assert.equal(result.matches[0].score,83);
 assert.ok(!JSON.stringify(result).includes('invented'));
});
test('reference URL cannot be passed to local file analyser as watched video',()=>{
 assert.match(studio,/Link\/notes only/);
 assert.match(studio,/not watched/i);
 assert.match(studio,/Attach a local reference video/);
 assert.match(studio,/\['http:','https:'\]/);
});
test('AI footage scanning is deliberate and states its coverage limits',()=>{
 const ai=fs.readFileSync(path.join(root,'editor-intelligence.cjs'),'utf8');
 assert.match(ai,/input\.detail==='detailed'\?48:16/);
 assert.match(ai,/not exhaustive video viewing/i);
 assert.match(ai,/not detected boundaries/i);
 assert.match(ai,/frameIndex/);
 assert.match(ai,/rankCandidates/);
 assert.match(ai,/Return JSON/);
});
test('editor UI supports non-destructive timeline and explicit AI handoff',()=>{
 assert.match(main,/id="editStudioModal"/);
 for(const f of ['edit-studio.css','edit-studio.js','edit-core.js'])assert.ok(main.includes(f));
 assert.match(styles,/\.ed-track-lane/);
 assert.match(styles,/\.ed-clip-handle/);
 assert.match(studio,/function renderTimeline/);
 assert.match(studio,/function resize/);
 assert.match(studio,/function splitClip/);
 assert.match(studio,/function generateBrief/);
 assert.match(studio,/function findMatches/);
 assert.match(studio,/function analyseRef/);
 assert.match(studio,/function exportCSV/);
 assert.match(studio,/function exportJSON/);
 assert.match(studio,/openEditStudio=editOpen/);
 assert.match(studio,/AI never changes the timeline without click/);
});
test('editor bridge uses secure existing API key and does not mutate userData path',()=>{
 assert.match(preload,/ai:editor:brief/);
 assert.match(preload,/ai:editor:reference/);
 assert.match(preload,/ai:editor:scan/);
 assert.match(preload,/ai:editor:match/);
 assert.match(preload,/edit:export/);
 assert.match(electron,/createEditorIntelligence/);
 assert.match(electron,/editorAI\.creativeBrief/);
 assert.match(electron,/editorAI\.deepScan/);
 assert.match(electron,/editorAI\.rankCandidates/);
 assert.match(electron,/app\.setPath\('userData', path\.join\(app\.getPath\('appData'\), 'ctrl-hq'\)\)/);
 assert.doesNotMatch(studio,/openaiApiKey\s*:/);
});

test('visual skim preflights Ollama vision before doing any extraction',async()=>{
 const folder=await fs.promises.mkdtemp(path.join(os.tmpdir(),'mathan-vision-preflight-'));
 const video=path.join(folder,'footage.mp4');
 await fs.promises.writeFile(video,'fake source file');
 let ranFFmpeg=false,events=[];
 try{
  const ai=createEditorIntelligence({
   ensureVisionProvider:async()=>{throw new Error('No compatible Ollama vision model found.');},
   aiPreferences:()=>({provider:'ollama'}),
   probeMediaFile:async()=>{throw new Error('Must not probe before vision preflight');},
   runProcess:async()=>{ranFFmpeg=true;return{stdout:'',stderr:''}},
   sendAiEvent:e=>events.push(e),analysisFolder:()=>folder,ffmpegBinary:()=>process.execPath
  });
  await assert.rejects(()=>ai.deepScan({assetId:'a1',filePath:video}),/No compatible Ollama vision model/);
  assert.equal(ranFFmpeg,false);
  assert.equal(events.at(0).operation,'editor-scan');
  assert.equal(events.at(0).phase,'prepare');
 }finally{await fs.promises.rm(folder,{recursive:true,force:true})}
});
test('local visual skim emits visible extraction and inference stages plus accurate result count',async()=>{
 const folder=await fs.promises.mkdtemp(path.join(os.tmpdir(),'mathan-skim-progress-'));
 const video=path.join(folder,'raid.mp4');await fs.promises.writeFile(video,'fake source file');
 let modelCalls=0,events=[];
 try{
  const ai=createEditorIntelligence({
   ensureVisionProvider:async()=>({provider:'ollama',model:'gemma3:4b'}),
   aiPreferences:()=>({provider:'ollama'}),
   probeMediaFile:async()=>({durationSeconds:120,hasVideo:true}),
   ffmpegBinary:()=>process.execPath,analysisFolder:()=>folder,
   runProcess:async(_exe,args)=>{
    const filename=args.at(-1);
    await fs.promises.mkdir(path.dirname(filename),{recursive:true});
    await fs.promises.writeFile(filename,Buffer.from([0xff,0xd8,0xff,0xd9]));
    return{stdout:'',stderr:''};
   },
   modelJson:async()=>{modelCalls++;return{suggestions:[{
    frameIndex:0,role:'B-roll',title:'Establishing shot',reason:'Useful geography',confidence:'medium'
   }]}},
   sendAiEvent:e=>events.push(e)
  });
  const result=await ai.deepScan({assetId:'raid',filePath:video,detail:'quick'});
  assert.equal(result.framesInspected,16);
  assert.equal(modelCalls,4); // Four frames per local inference call.
  assert.equal(result.suggestions.length,4);
  assert.ok(events.some(e=>e.phase==='frames'&&e.message.includes('16/16')));
  assert.ok(events.some(e=>e.phase==='vision'&&e.message.includes('4/4')));
  assert.equal(events.at(-1).phase,'done');
  assert.match(events.at(-1).message,/4 candidates/);
  assert.equal(events.at(-1).progress,100);
  assert.ok(events.every(e=>e.operation==='editor-scan'));
 }finally{await fs.promises.rm(folder,{recursive:true,force:true})}
});
test('Edit Studio keeps persistent scan progress and opens the correct results panel',()=>{
 assert.match(studio,/id="edAiRunStatus"/);
 assert.match(studio,/role="status" aria-live="polite"/);
 assert.match(studio,/scanState\.progress/);
 assert.match(studio,/updateScanBanner\(\)/);
 assert.match(studio,/unsubscribeAiEvents/);
 assert.match(studio,/scanState\.operation\|\|'editor-scan'/);
 assert.match(studio,/auto-assembly/);
 assert.match(studio,/\$\('edAiPane'\)\?\.classList\.add\('open'\)/);
 assert.match(studio,/panel='find';renderAiPane\(\)/);
 assert.match(studio,/scanFailure\(/);
 assert.match(styles,/\.ed-run-status\[hidden\]\{display:none!important\}/);
 assert.match(electron,/Visual skim failed: /);
 assert.match(electron,/No compatible Ollama vision model found/);
});

test('AI auto-assembly trims one second off each side for ordinary review windows',()=>{
 const c=[{id:'x',assetId:'a1',start:40,end:52,title:'A reveal',role:'A-roll'}];
 const result=Core.createAssembly(c,['x'],{x:{stage:'Payoff',reason:'Big discovery'}});
 assert.equal(result.assembledCount,1);
 assert.equal(result.clips[0].sourceInSeconds,41);
 assert.equal(result.clips[0].sourceOutSeconds,51);
 assert.equal(result.clips[0].timelineStart,0);
 assert.equal(result.totalDuration,10);
 assert.equal(result.clips[0].narrativeRole,'Payoff');
 assert.equal(result.clips[0].linkedBeatId,result.beats[0].id);
 assert.equal(result.beats[0].verified,false);
});
test('very short found moments keep useful material and all clips remain on the timeline',()=>{
 const candidates=[
  {id:'hook',assetId:'a1',start:1,end:3,title:'Hook'},
  {id:'b',assetId:'a1',start:7,end:7.8,title:'Very short moment',role:'B-roll'},
  {id:'c',assetId:'a2',start:100,end:116,title:'Escalation'},
  {id:'repeat',assetId:'a1',start:7,end:7.8,title:'Duplicate index range'}
 ];
 const result=Core.createAssembly(candidates,['c','b','hook'],{
   c:{stage:'Escalation'},b:{stage:'Setup'},hook:{stage:'Hook'}
 });
 assert.equal(result.assembledCount,3); // Exact duplicate source ranges deduplicated.
 assert.deepEqual(result.clips.map(c=>c.sourceSuggestionId),['c','b','hook']);
 assert.equal(result.clips[1].track,'V2');
 assert.ok(result.clips[1].sourceOutSeconds-result.clips[1].sourceInSeconds>=.49);
 assert.ok(result.clips[1].timelineStart>=result.clips[0].timelineStart+Core.duration(result.clips[0]));
 assert.ok(result.clips[2].timelineStart>=result.clips[1].timelineStart+Core.duration(result.clips[1]));
 assert.equal(result.beats.length,3);
});
test('AI ordering rejects fabricated candidate ids and fills any omissions without losing footage',async()=>{
 const calls=[],events=[];
 const ai=createEditorIntelligence({
  modelJson:async prompt=>{
    calls.push(prompt);
    const data=JSON.parse(prompt.split('. CLIPS ')[1].split('\nReply with')[0]);
    return{placements:[
      {id:'invented',stage:'Hook',position:0,reason:'fabricated'},
      {id:data[1]?.id||data[0].id,stage:'Payoff',position:70,reason:'real clip'}
    ]};
  },
  sendAiEvent:event=>events.push(event)
 });
 const entries=Array.from({length:26},(_,i)=>({
   id:'source-'+i,assetId:'asset1',asset:'rec.mp4',start:i*12,end:i*12+10,title:'Moment '+i,role:'A-roll'
 }));
 const plan=await ai.planAssembly({brief:'First Tarkov video learning the ropes',candidates:entries});
 assert.equal(plan.order.length,26);
 assert.equal(new Set(plan.order).size,26);
 assert.ok(plan.order.every(id=>entries.some(x=>x.id===id)));
 assert.equal(plan.annotations['source-1'].stage,'Payoff');
 assert.equal(calls.length,2); // All batches processed, not just the first 24.
 assert.equal(events.at(-1).phase,'done');
 const assembly=Core.createAssembly(entries,plan.order,plan.annotations);
 assert.equal(assembly.assembledCount,26);
});
test('AI assembly never replaces a cut if the model gives no valid placements',async()=>{
 const ai=createEditorIntelligence({
   modelJson:async()=>({placements:[{id:'fabricated',stage:'Hook',position:0}]}),
   sendAiEvent:()=>{}
 });
 await assert.rejects(()=>ai.planAssembly({candidates:[
  {id:'real',assetId:'f1',start:10,end:20,title:'Real footage'}
 ]}),/no usable story placements/);
});
test('timeline assembly preserves previous editing work and offers a restore path',()=>{
 const studio=fs.readFileSync(path.join(root,'edit-studio.js'),'utf8');
 const core=fs.readFileSync(path.join(root,'edit-core.js'),'utf8');
 const preload=fs.readFileSync(path.join(root,'preload.cjs'),'utf8');
 const electron=fs.readFileSync(path.join(root,'electron.cjs'),'utf8');
 assert.match(studio,/Assemble all found clips/);
 assert.match(studio,/function collectAssemblyCandidates\(/);
 assert.match(studio,/async function autoAssembleAll\(/);
 assert.match(studio,/function restorePreviousAssembly\(/);
 assert.match(studio,/ed\.assemblyBackups=\[/);
 assert.match(studio,/snapshot\(\)/);
 assert.match(core,/assemblyBackups:Array\.isArray/);
 assert.match(core,/function trimReviewWindow\(/);
 assert.match(preload,/editorAssemble/);
 assert.match(electron,/ai:editor:assemble/);
});
