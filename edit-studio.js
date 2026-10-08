/* MATHAN HQ Edit Studio — narrative NLE workspace, no rendering/output encoder.
   Existing workshop beats remain linked. AI never changes the timeline without click. */
(function(){
'use strict';
const Core=window.MathanEditCore;
if(!Core)return;
let projectId='',selectedClip='',focusedAsset='',panel='brief',playhead=0,playing=false;
let sceneUrl=null,monitorAsset='',dragging=null,sourceFilter='',busy=false;
let previewMode='timeline',activeTimelineClip='',monitorSerial=0,monitorLoading=false,frameHandle=0,lastTick=0;
let history={undo:[],redo:[]},selectedTabFromContext='brief';
let scanState=null,unsubscribeAiEvents=null;
const safe=(text)=>esc(String(text??''));
const $=(id)=>document.getElementById(id);
const project=()=>state.items.find(i=>i.id===projectId&&i.type==='Video');
const editor=()=>project()?.workshop?.editStudio;
const asset=(id)=>state.assets.find(x=>x.id===id);
const sec=(n)=>{const x=Math.max(0,Number(n)||0);return String(Math.floor(x/3600)).padStart(2,'0')+':'+String(Math.floor(x/60)%60).padStart(2,'0')+':'+String(Math.floor(x%60)).padStart(2,'0')};
const num=v=>Number(v)||0;
function ensure(i){
 i.workshop=i.workshop||{premise:i.hook||'',viewerPromise:'',targetLength:'12–18 minutes',style:'Story-driven',beats:[]};
 i.workshop.beats=Array.isArray(i.workshop.beats)?i.workshop.beats:[];
 i.workshop.editStudio=Core.initialize(i.workshop.editStudio||{},i.workshop.beats);
 return i.workshop.editStudio;
}
function snapshot(){
 const i=project();if(!i)return;
 history.undo.push({timeline:Core.clone(editor()),beats:Core.clone(i.workshop.beats)});
 if(history.undo.length>35)history.undo.shift();
 history.redo=[];
}
function restore(action){
 const i=project();if(!i)return;
 const previous=action==='undo'?history.undo:history.redo,other=action==='undo'?history.redo:history.undo;
 const snap=previous.pop();if(!snap)return;
 other.push({timeline:Core.clone(editor()),beats:Core.clone(i.workshop.beats)});
 i.workshop.editStudio=snap.timeline;i.workshop.beats=snap.beats;
 save(false);renderTimeline();renderInspector();renderPace();
}
function syncBeat(clip){
 const i=project(),b=i?.workshop?.beats?.find(b=>b.id===clip.linkedBeatId);
 if(!b)return;
 Object.assign(b,{sourceInSeconds:clip.sourceInSeconds,sourceOutSeconds:clip.sourceOutSeconds,
  mediaRole:clip.mediaRole,narrativeRole:clip.narrativeRole,editNotes:clip.editNotes||'',script:clip.script||'',
  duration:sec(Core.duration(clip))});
}
function syncAll(){
 const i=project();if(!i)return;
 for(const c of editor().clips)syncBeat(c);
 i.updatedAt=new Date().toISOString();save(false);
}
function addClip(input){
 const i=project();if(!i)return;
 snapshot();
 let edge=editor().clips.filter(c=>c.track===input.track).reduce((max,c)=>Math.max(max,c.timelineStart+Core.duration(c)),0);
 const c=Core.insert(editor(),{...input,timelineStart:Number.isFinite(input.timelineStart)?input.timelineStart:edge});
 if(!c.linkedBeatId){
  const b={id:uid('beat'),type:c.narrativeRole||'Progress',mediaRole:c.mediaRole,narrativeRole:c.narrativeRole,
   label:c.label,source:asset(c.sourceAssetId)?.name||c.source||'',sourceAssetId:c.sourceAssetId,
   sourceInSeconds:c.sourceInSeconds,sourceOutSeconds:c.sourceOutSeconds,editNotes:c.editNotes||'',
   script:c.script||'',verified:!!c.verified,aiGenerated:!!c.aiGenerated};
  i.workshop.beats.push(b);c.linkedBeatId=b.id;
 }
 if(c.sourceAssetId){i.assetIds=[...new Set([...(i.assetIds||[]),c.sourceAssetId])];if(typeof setItemAssetLinks==='function')setItemAssetLinks(i.id,i.assetIds)}
 selectedClip=c.id;syncAll();renderTimeline();renderInspector();renderPace();return c;
}
function newFromAsset(id,track='V1',startAt){
 const a=asset(id);if(!a)return toast('Footage is unavailable');
 const role=track==='V2'?'B-roll':track==='A1'?'Voiceover':'A-roll';
 addClip({sourceAssetId:id,label:a.name,mediaRole:role,narrativeRole:'Progress',track,
  sourceInSeconds:0,sourceOutSeconds:a.durationSeconds?Math.min(12,a.durationSeconds):12,
  ...(Number.isFinite(startAt)?{timelineStart:startAt}:{})});
}
function fromCandidate(id){
 const ed=editor(),s=ed?.candidates?.find(x=>x.id===id);
 if(!s)return toast('Suggestion no longer available');
 const duration=Math.max(2,Math.min(90,num(s.end)-num(s.start)||10));
 addClip({sourceAssetId:s.assetId,label:s.title||'Candidate',track:s.role==='B-roll'?'V2':'V1',
   mediaRole:s.role==='B-roll'?'B-roll':'A-roll',narrativeRole:s.storyRole||'Progress',
   sourceInSeconds:num(s.start),sourceOutSeconds:num(s.start)+duration,editNotes:s.why||s.reason||'',
   verified:false,aiGenerated:true,sourceSuggestionId:s.id});
 ed.decisions[id]='accepted';save(false);renderAiPane();
}
function changeClip(id,key,value){
 const c=editor()?.clips?.find(x=>x.id===id);if(!c)return;
 snapshot();
 if(key==='label'||key==='editNotes'||key==='narrativeRole'||key==='script')c[key]=String(value||'');
 else if(key==='track'){
  if(!Core.move(editor(),id,value,c.timelineStart))return;
  c.mediaRole=value==='V2'?'B-roll':value==='A1'?'Voiceover':'A-roll';
 }else if(key==='timelineStart')c.timelineStart=Core.snapped(editor(),num(value),id);
 else if(key==='sourceInSeconds')c.sourceInSeconds=Math.max(0,Math.min(num(value),c.sourceOutSeconds-.25));
 else if(key==='sourceOutSeconds')c.sourceOutSeconds=Math.max(c.sourceInSeconds+.25,num(value));
 syncAll();renderTimeline();renderInspector();renderPace();
}
function removeClip(){if(!selectedClip)return;const i=project(),clip=editor()?.clips.find(x=>x.id===selectedClip);if(!clip)return;snapshot();Core.deleteClip(editor(),selectedClip);if(clip.linkedBeatId)i.workshop.beats=i.workshop.beats.filter(b=>b.id!==clip.linkedBeatId);selectedClip='';syncAll();renderTimeline();renderInspector();renderPace()}
function splitClip(){
 const c=editor()?.clips.find(x=>x.id===selectedClip);if(!c)return;
 snapshot();const result=Core.split(editor(),c.id,playhead);
 if(!result){history.undo.pop();return toast('Put playhead inside the selected clip to split')}
 result.sourceSuggestionId=c.sourceSuggestionId;
 if(c.linkedBeatId){
  const source=project().workshop.beats.find(b=>b.id===c.linkedBeatId);
  if(source){
    const beat={...source,id:uid('beat'),sourceInSeconds:result.sourceInSeconds,
      sourceOutSeconds:result.sourceOutSeconds,duration:sec(Core.duration(result))};
    project().workshop.beats.push(beat);result.linkedBeatId=beat.id;
  }
 }
 syncAll();renderTimeline();toast('Clip split at playhead');
}
function editOpen(id){
 const i=state.items.find(i=>i.id===id&&i.type==='Video');if(!i)return;
 projectId=id;ensure(i);selectedClip='';playhead=0;previewMode='timeline';activeTimelineClip='';monitorSerial++;focusedAsset=i.assetIds?.[0]||'';panel='brief';history={undo:[],redo:[]};
 scanState=null;
 if(unsubscribeAiEvents){unsubscribeAiEvents();unsubscribeAiEvents=null}
 if(window.ctrlhq?.ai?.onEvent)unsubscribeAiEvents=window.ctrlhq.ai.onEvent(ev=>{
   if(!scanState||!['editor-scan','auto-assembly'].includes(ev?.operation))return;
   if((scanState.operation||'editor-scan')!==ev.operation)return;
   if(ev.operation==='editor-scan'&&ev.assetId!==scanState.assetId)return;
   scanState.progress=Math.min(100,Math.max(0,Number(ev.progress)||0));
   scanState.message=String(ev.message||'Working…');
   if(ev.phase==='error'){scanState.kind='error';scanState.active=false}
   else if(ev.phase==='done'){scanState.kind='done';scanState.active=false}
   updateScanBanner();
 });
 $('editStudioModal').classList.add('open');renderShell();save(false);
}
function editClose(){
 if(panel==='brief')saveDirection(false);
 if(unsubscribeAiEvents){unsubscribeAiEvents();unsubscribeAiEvents=null}
 scanState=null;
 pausePreview();
 if(sceneUrl){URL.revokeObjectURL(sceneUrl);sceneUrl=null}
 projectId='';selectedClip='';monitorAsset='';$('editStudioModal').classList.remove('open');
 if(currentView==='stories'&&window.MathanLayout?.renderStoriesHub)window.MathanLayout.renderStoriesHub();
}
function renderShell(){
 const i=project(),ed=editor();if(!i||!ed)return;
 $('editStudioModal').innerHTML='<div class="edit-studio-box" onclick="event.stopPropagation()">'+
 '<div class="ed-top"><div class="ed-top-title"><strong>EDIT STUDIO — '+safe(i.title)+'</strong><span>Non-destructive rough cut · editable DaVinci Resolve handoff</span></div>'+
 '<div class="ed-top-actions"><button class="ed-ai-toggle" onclick="MathanEdit.toggleAi()">Assistant</button>'+
 '<button class="accent" onclick="MathanEdit.exportResolve()">Export to DaVinci Resolve</button><button onclick="MathanEdit.exportCSV()">Shot list</button><button onclick="MathanEdit.exportJSON()">Backup</button>'+
 '<button class="accent" onclick="MathanEdit.save()">Save</button><button title="Close Edit Studio" onclick="MathanEdit.close()">×</button></div></div>'+
 '<div id="edAiRunStatus" class="ed-run-status" role="status" aria-live="polite" hidden>'+
  '<div class="ed-run-row"><strong id="edAiRunTitle">Visual Skim</strong><span id="edAiRunMessage"></span>'+
  '<button type="button" class="ed-run-dismiss" onclick="MathanEdit.dismissScan()" title="Dismiss completed status">×</button></div>'+
  '<div class="ed-run-progress"><i id="edAiRunBar"></i></div></div>'+
 '<div class="ed-main">'+
 '<section class="ed-pane ed-footage-pane"><header><strong>Media bin</strong><span id="edMediaCount"></span></header><div class="ed-pane-scroll">'+
 '<input class="ed-source-filter" id="edSourceFilter" placeholder="Find footage…" oninput="MathanEdit.filterMedia(this.value)"/>'+
 '<button class="ed-button" style="width:100%;margin-bottom:9px" onclick="MathanEdit.import()">＋ Import recording</button>'+
 '<div class="ed-source-list" id="edSourceList"></div></div></section>'+
 '<section class="ed-pane"><header><strong>Timeline / source monitor</strong><span id="edMonitorAsset">No source selected</span></header>'+
 '<div class="ed-monitor"><div class="ed-video-wrap"><video id="edVideo" controls playsinline preload="metadata" hidden></video><div id="edNoPreview" class="ed-no-preview">Press play to preview the assembled video cuts. Gaps show black; multi-track compositing is finalised in Resolve.</div></div>'+
 '<div class="ed-transport"><button onclick="MathanEdit.timelinePlay()">▶ Timeline</button><button onclick="MathanEdit.play()">▶ / ❚❚</button><button onclick="MathanEdit.skip(-5)">−5 s</button><button onclick="MathanEdit.skip(5)">+5 s</button>'+
 '<input type="range" min="0" max="'+Math.max(10,Core.length(ed))+'" step=".1" value="0" id="edSeek" oninput="MathanEdit.seek(Number(this.value))"/>'+
 '<b id="edTime">'+Core.timecode(0,ed.fps)+'</b></div>'+
 '<div class="ed-meta-row"><span id="edSourceHint">Timeline mode previews the uppermost video layer.</span><span id="edProjectLength"></span></div></div></section>'+
 '<aside class="ed-pane ed-ai-sidebar" id="edAiPane"><div class="ed-tabs">'+
 ['brief','director','references','find','inspect'].map(x=>'<button class="'+(panel===x?'active':'')+'" onclick="MathanEdit.panel(\''+x+'\')">'+({brief:'Vision',director:'Director',references:'References',find:'Find clips',inspect:'Inspector'}[x])+'</button>').join('')+
 '</div><div class="ed-ai-scroll" id="edAiContent"></div></aside></div>'+
 '<div class="ed-timeline"><div class="ed-timeline-tools"><strong>Timeline</strong>'+
 '<button onclick="MathanEdit.undo()" title="Undo Ctrl+Z">↶</button><button onclick="MathanEdit.redo()" title="Redo Ctrl+Shift+Z">↷</button>'+
 '<button onclick="MathanEdit.split()" title="Split selected clip at playhead">Split</button><button onclick="MathanEdit.remove()" title="Remove selected clip">Delete</button>'+
 '<button class="ed-assemble-action" onclick="MathanEdit.assembleAll()" '+(busy?'disabled':'')+' title="AI creates a new timeline draft from all found footage">AI assemble all</button>'+
 '<button id="edRestoreAssembly" onclick="MathanEdit.restoreAssembly()" '+(ed.assemblyBackups?.length?'':'disabled')+' title="Return to the last saved cut">Restore previous</button>'+
 '<label><input type="checkbox" '+(ed.snap?'checked':'')+' onchange="MathanEdit.snap(this.checked)"/>Snap</label>'+
 '<span class="spacer"></span><label>Zoom <input type="range" min="3" max="45" step="1" value="'+ed.zoom+'" oninput="MathanEdit.zoom(this.value)"/></label>'+
 '<select id="edFPS" onchange="MathanEdit.fps(this.value)">'+[24,25,30,60].map(f=>'<option value="'+f+'" '+(ed.fps===f?'selected':'')+'>'+f+' FPS</option>').join('')+'</select></div>'+
 '<div class="ed-track-scroll" id="edTrackScroll"><div class="ed-tracks-body" id="edTracksBody"></div></div>'+
 '<div class="ed-timeline-summary" id="edPaceSummary"></div></div></div>';
 renderSources();renderTimeline();renderAiPane();attachMonitor();syncTimelineMedia(false);
}
function sources(){
 const i=project(),ids=new Set([...(i?.assetIds||[]),...editor().clips.map(c=>c.sourceAssetId)]);
 return state.assets.filter(a=>a.kind==='Video'||a.kind==='Audio'||a.kind==='Image')
   .filter(a=>ids.has(a.id)||(i?.journeyId&&a.journeyId===i.journeyId)||!a.journeyId)
   .filter(a=>!sourceFilter||[a.name,a.footageRole].join(' ').toLowerCase().includes(sourceFilter.toLowerCase()));
}
function renderSources(){
 if(!$('edSourceList'))return;
 const all=sources();$('edMediaCount').textContent=all.length+' files';
 $('edSourceList').innerHTML=all.length?all.map(a=>
  '<article class="ed-source '+(focusedAsset===a.id?'active':'')+'" draggable="true" ondragstart="MathanEdit.dragSource(event,\''+a.id+'\')">'+
  '<strong title="'+safe(a.name)+'">'+safe(a.name)+'</strong><small>'+safe(a.footageRole||a.kind)+' · '+(a.durationSeconds?sec(a.durationSeconds):'Duration unknown')+'</small>'+
  '<div class="ed-source-actions"><button onclick="MathanEdit.source(\''+a.id+'\')">Preview</button><button onclick="MathanEdit.add(\''+a.id+'\',\'V1\')">＋ Main</button>'+
  '<button onclick="MathanEdit.add(\''+a.id+'\',\'V2\')">＋ B-roll</button>'+
  '<button onclick="MathanEdit.scan(\''+a.id+'\',\'quick\')">Visual skim</button>'+
  '<button onclick="MathanEdit.transcript(\''+a.id+'\')">Transcript + skim</button></div></article>').join(''):
  '<div class="ed-no-preview">Import footage or associate existing Footage Pool recordings with this Journey.</div>';
}
function trackRuler(width,zoom){
 const interval=zoom>18?5:zoom>8?10:30;
 const marks=[];
 for(let s=0;s<Math.ceil(width/zoom);s+=interval)marks.push('<span class="ed-ruler-tick" style="left:'+s*zoom+'px">'+sec(s)+'</span>');
 return marks.join('');
}
function renderTimeline(){
 const ed=editor(),el=$('edTracksBody');if(!ed||!el)return;
 const zoom=ed.zoom,total=Math.max(60,Core.length(ed)+30),px=Math.max(760,total*zoom);
 el.style.width=(px+137)+'px';
 el.innerHTML='<div class="ed-track-ruler"><div class="ed-track-label">TC · '+ed.fps+' FPS</div><div class="ed-ruler-canvas" style="width:'+px+'px" onclick="MathanEdit.ruler(event)">'+trackRuler(px,zoom)+'</div></div>'+
 ed.tracks.map(t=>'<div class="ed-track"><div class="ed-track-label-body"><b>'+t.id+'</b><span>'+t.name+'</span></div>'+
 '<div class="ed-track-lane" style="width:'+px+'px" data-track="'+t.id+'" ondragover="event.preventDefault()" ondrop="MathanEdit.drop(event,\''+t.id+'\')" onclick="MathanEdit.lane(event)">'+
 ed.clips.filter(c=>c.track===t.id).map(c=>
  '<div class="ed-clip '+(c.id===selectedClip?'selected':'')+'" data-kind="'+t.id+'" style="left:'+c.timelineStart*zoom+'px;width:'+Math.max(8,Core.duration(c)*zoom)+'px" draggable="true" ondragstart="MathanEdit.dragClip(event,\''+c.id+'\')" onclick="MathanEdit.select(event,\''+c.id+'\')" title="'+safe(c.label)+'">'+
  '<span class="ed-clip-handle" onpointerdown="MathanEdit.resize(event,\''+c.id+'\',\'left\')"></span>'+
  '<span class="ed-clip-label">'+safe(c.label)+(c.verified?' ✓':'')+'</span>'+
  '<span class="ed-clip-handle" onpointerdown="MathanEdit.resize(event,\''+c.id+'\',\'right\')"></span></div>').join('')+
 '</div></div>').join('')+
 '<div class="ed-playhead" id="edPlayhead" style="left:'+(137+playhead*zoom)+'px"></div>';
 updateTransport();renderPace();
}
function renderPace(){
 const ed=editor(),el=$('edPaceSummary');if(!ed||!el)return;
 const length=Core.length(ed),clips=ed.clips.length,
  long=ed.clips.filter(c=>Core.duration(c)>45).length,unverified=ed.clips.filter(c=>!c.verified).length;
 el.innerHTML='<strong>'+sec(length)+' planned</strong><span>'+clips+' clips</span><span>'+unverified+' unverified</span>'+
 (long?'<span>'+long+' longer than 45 s — check pacing</span>':'')+
 '<span>Timeline playback shows the top video layer; advanced compositing remains in Resolve.</span>';
 if($('edProjectLength'))$('edProjectLength').textContent=sec(length)+' project length';
 if($('edSeek'))$('edSeek').max=Math.max(10,length);
}
function updateTransport(){
 const ed=editor();if(!ed)return;
 if($('edTime'))$('edTime').textContent=Core.timecode(playhead,ed.fps);
 if($('edSeek'))$('edSeek').value=playhead;
 if($('edPlayhead'))$('edPlayhead').style.left=(137+playhead*ed.zoom)+'px';
}
function attachMonitor(){
 const v=$('edVideo');if(!v)return;
 v.controls=false;v.playsInline=true;
 v.ontimeupdate=()=>{
   if(previewMode!=='timeline'||!playing)return;
   const c=Core.videoAt(editor(),playhead);
   if(!c||c.id!==activeTimelineClip||monitorAsset!==c.sourceAssetId)return;
   const next=c.timelineStart+Math.max(0,v.currentTime-c.sourceInSeconds);
   if(next>=c.timelineStart+Core.duration(c)-.035){
     playhead=Math.min(Core.length(editor()),c.timelineStart+Core.duration(c));
     syncTimelineMedia(true);
   }else if(next>=c.timelineStart-.1){playhead=Math.max(playhead,next);updateTransport()}
 };
 v.onended=()=>{
   if(previewMode!=='timeline'){playing=false;return}
   if(!playing)return;
   const c=Core.videoAt(editor(),playhead);
   if(c){playhead=c.timelineStart+Core.duration(c);syncTimelineMedia(true)}
 };
 v.onerror=()=>{
   if($('edSourceHint'))$('edSourceHint').textContent='This source cannot play in Electron. Relink or transcode a preview; Resolve export still uses originals.';
   if(playing)pausePreview();
 };
}
function pausePreview(){
 playing=false;monitorSerial++;
 if(frameHandle){cancelAnimationFrame(frameHandle);frameHandle=0}
 const v=$('edVideo');if(v)v.pause();
}
async function loadSource(id,seconds=0,opts={}){
 const a=asset(id),v=$('edVideo');if(!a||!v)return;
 if(!opts.timeline){pausePreview();previewMode='source';activeTimelineClip='';v.controls=true}
 else{previewMode='timeline';v.controls=false}
 const serial=++monitorSerial;
 focusedAsset=id;
 try{
   let url;
   if(a.storage==='path'&&isNative()&&window.ctrlhq?.media){
     if(!await window.ctrlhq.media.exists(a.path))throw new Error('Original footage moved. Relink it in Footage Pool.');
     url=await window.ctrlhq.media.fileUrl(a.path);
   }else{
     const blob=await getBlob(a.id);
     if(!blob)throw new Error('Source footage unavailable.');
     if(sceneUrl)URL.revokeObjectURL(sceneUrl);
     sceneUrl=URL.createObjectURL(blob);url=sceneUrl;
   }
   if(serial!==monitorSerial||!editor())return;
   const changed=monitorAsset!==id||v.getAttribute('src')!==url;
   if(changed){v.src=url;monitorAsset=id}
   v.hidden=false;
   if($('edNoPreview'))$('edNoPreview').hidden=true;
   const seek=()=>{
     if(serial!==monitorSerial)return;
     try{v.currentTime=Math.max(0,seconds)}catch{}
     if(opts.autoplay&&playing&&previewMode==='timeline')
       v.play().catch(()=>{if(playing)pausePreview();toast('This source cannot play in the app')});
   };
   if(v.readyState>=1)seek();else v.onloadedmetadata=seek;
   if($('edMonitorAsset'))$('edMonitorAsset').textContent=a.name;
   if($('edSourceHint'))$('edSourceHint').textContent=
     opts.timeline?'Timeline · uppermost picture layer (audio mixing and overlays in Resolve)':
      'Source preview · full original recording';
 }catch(e){
   if(serial!==monitorSerial)return;
   v.hidden=true;v.pause();
   if($('edNoPreview')){$('edNoPreview').hidden=false;$('edNoPreview').textContent=e.message||'Preview unavailable'}
   if(opts.timeline&&playing)pausePreview();
 }finally{
   if(serial===monitorSerial)monitorLoading=false;
   if(!opts.timeline)renderSources();
 }
}
function syncTimelineMedia(autoplay=false){
 const ed=editor(),v=$('edVideo');if(!ed||!v)return;
 const c=Core.videoAt(ed,playhead);
 previewMode='timeline';v.controls=false;
 if(!c){
   activeTimelineClip='';monitorSerial++;monitorLoading=false;v.pause();v.hidden=true;
   if($('edNoPreview')){$('edNoPreview').hidden=false;
     $('edNoPreview').textContent='Timeline gap · no video at '+sec(playhead)}
   if($('edMonitorAsset'))$('edMonitorAsset').textContent='Timeline gap';
   if($('edSourceHint'))$('edSourceHint').textContent='Gaps are intentional black frames.';
   updateTransport();return;
 }
 const timestamp=c.sourceInSeconds+Math.max(0,playhead-c.timelineStart);
 if(c.id===activeTimelineClip&&monitorAsset===c.sourceAssetId&&!v.hidden){
   if(Math.abs(v.currentTime-timestamp)>.2)try{v.currentTime=timestamp}catch{}
   if(autoplay&&playing&&v.paused&&!monitorLoading)v.play().catch(()=>pausePreview());
   updateTransport();return;
 }
 activeTimelineClip=c.id;monitorLoading=true;
 loadSource(c.sourceAssetId,timestamp,{timeline:true,autoplay});
 updateTransport();
}
function timelineTick(now){
 frameHandle=0;
 if(!playing||previewMode!=='timeline'||!editor())return;
 const ed=editor(),v=$('edVideo'),dt=Math.max(0,Math.min(.15,(now-lastTick)/1000||0));
 lastTick=now;
 if(playhead>=Core.length(ed)-.01){playhead=Core.length(ed);pausePreview();updateTransport();return}
 const c=Core.videoAt(ed,playhead);
 if(!c){
   playhead=Math.min(Core.length(ed),playhead+dt);
   const next=Core.videoAt(ed,playhead);
   if(next)syncTimelineMedia(true);else updateTransport();
 }else if(c.id!==activeTimelineClip){
   syncTimelineMedia(true);
 }else if(!monitorLoading&&v&&!v.hidden&&v.readyState>=2&&!v.paused){
   const actual=c.timelineStart+Math.max(0,v.currentTime-c.sourceInSeconds);
   if(actual>=c.timelineStart+Core.duration(c)-.035){
     playhead=c.timelineStart+Core.duration(c);syncTimelineMedia(true);
   }else if(actual>=c.timelineStart-.1){playhead=Math.max(playhead,actual);updateTransport()}
 }
 if(playing)frameHandle=requestAnimationFrame(timelineTick);
}
function chooseClip(id){
 pausePreview();selectedClip=id;
 const c=editor()?.clips.find(c=>c.id===id);
 if(c){playhead=c.timelineStart;syncTimelineMedia(false)}
 renderTimeline();renderInspector();
}
function selectTime(t){
 const ed=editor();if(!ed)return;
 playhead=Math.max(0,Math.min(Core.length(ed),num(t)));
 syncTimelineMedia(playing);
 updateTransport();renderInspector();
}
function seek(t){selectTime(t)}
function timelinePlay(){if(previewMode==='timeline')play();else{previewMode='timeline';selectTime(playhead);play()}}
function play(){
 const v=$('edVideo');if(!v)return;
 if(previewMode==='source'){
   if(v.hidden)return toast('Select a local source first');
   if(v.paused)v.play().catch(()=>toast('Source preview cannot play'));else v.pause();
   return;
 }
 if(playing){pausePreview();return}
 const ed=editor();if(!ed||!ed.clips.length)return toast('Add clips to the timeline first');
 if(playhead>=Core.length(ed)-.01)playhead=0;
 playing=true;lastTick=performance.now();
 syncTimelineMedia(true);
 frameHandle=requestAnimationFrame(timelineTick);
}
function drop(event,track){
 event.preventDefault();
 const type=event.dataTransfer.getData('application/x-mathan-type'),id=event.dataTransfer.getData('text/plain');
 const lane=event.currentTarget,seconds=Core.snapped(editor(),(event.clientX-lane.getBoundingClientRect().left)/editor().zoom,id);
 if(type==='asset')newFromAsset(id,track,seconds);
 else if(type==='clip'){
  snapshot();Core.move(editor(),id,track,seconds);selectedClip=id;syncAll();renderTimeline();renderInspector();renderPace();
 }
}
function dragSource(event,id){event.dataTransfer.setData('application/x-mathan-type','asset');event.dataTransfer.setData('text/plain',id)}
function dragClip(event,id){event.dataTransfer.setData('application/x-mathan-type','clip');event.dataTransfer.setData('text/plain',id)}
function resize(event,id,edge){
 event.preventDefault();event.stopPropagation();
 const c=editor()?.clips.find(c=>c.id===id);if(!c)return;
 const startX=event.clientX,initial=Core.clone(c);snapshot();
 const move=e=>{
  const secDelta=(e.clientX-startX)/editor().zoom;
  if(edge==='left')Core.trim(editor(),id,'left',initial.timelineStart+secDelta);
  else Core.trim(editor(),id,'right',initial.timelineStart+Core.duration(initial)+secDelta);
  const node=document.querySelector('.ed-clip.selected');if(node){node.style.left=c.timelineStart*editor().zoom+'px';node.style.width=Math.max(8,Core.duration(c)*editor().zoom)+'px'}
 };
 const up=()=>{document.removeEventListener('pointermove',move);document.removeEventListener('pointerup',up);syncAll();renderTimeline();renderInspector()};
 selectedClip=id;document.addEventListener('pointermove',move);document.addEventListener('pointerup',up,{once:true});
}
function changeZoom(v){editor().zoom=num(v);save(false);renderTimeline()}
function updateToggle(key,value){editor()[key]=value;save(false);renderTimeline()}
function renderInspector(){
 if(panel!=='inspect')return;renderAiPane();
}
function renderAiPane(){
 const el=$('edAiContent');if(!el||!editor())return;
 document.querySelectorAll('.ed-tabs button').forEach(b=>b.classList.toggle('active',b.textContent===({brief:'Vision',director:'Director',references:'References',find:'Find clips',inspect:'Inspector'}[panel])));
 if(panel==='brief')renderBrief(el);
 if(panel==='director')renderDirector(el);
 if(panel==='references')renderRefs(el);
 if(panel==='find')renderMatches(el);
 if(panel==='inspect')renderInspection(el);
}
function list(values,max=7){return (Array.isArray(values)?values:[]).slice(0,max).map(s=>'<li>'+safe(typeof s==='string'?s:s?.title||s?.purpose||'')+'</li>').join('')}
function renderBrief(el){
 const i=project(),e=editor(),brief=e.brief;
 let result='<h4>Creative direction</h4><p>Describe how the FINAL video should feel, even in ordinary language. These preferences stay with the project and guide the local AI.</p>'+
 '<div class="ed-direction-form">'+
 '<label>What are you imagining?<textarea id="edVision" rows="5" placeholder="I want this to feel like an overly serious documentary that slowly falls apart…">'+safe(e.creativeDirection?.vision||'')+'</textarea></label>'+
 '<label>Tone<select id="edTone">'+['Dry humour with cinematic tension','Serious and cinematic','Chaotic comedy','Intimate documentary','Custom: follow written vision'].map(x=>'<option '+(x===(e.creativeDirection?.tone||'Dry humour with cinematic tension')?'selected':'')+'>'+safe(x)+'</option>').join('')+'</select></label>'+
 '<label>Pacing<select id="edPacing">'+['Dynamic','Slow and atmospheric','Fast and energetic','Mostly quiet with sharp payoffs'].map(x=>'<option '+(x===(e.creativeDirection?.pacing||'Dynamic')?'selected':'')+'>'+safe(x)+'</option>').join('')+'</select></label>'+
 '<label>What should the AI avoid?<textarea id="edAvoid" rows="2" placeholder="No forced memes, no invented dialogue, let awkward silences breathe…">'+safe(e.creativeDirection?.avoid||'')+'</textarea></label>'+
 '<button class="ed-button accent" onclick="MathanEdit.saveDirection()">Save direction</button></div>'+
 '<div class="ed-ai-actions">'+
 '<button class="ed-button accent" onclick="MathanEdit.generateBrief()" '+(busy?'disabled':'')+'>'+(busy?'Analysing…':brief?'Regenerate creative direction':'Build creative direction')+'</button>'+
 '<button class="ed-button" onclick="MathanEdit.critique()">Critique current cut</button></div>'+
 '<p class="ed-small">Uses your selected AI provider (Ollama runs locally without API charges). Reference links without local video analysis are notes only.</p>';
 if(e.critique){
  const v=e.critique;
  result+='<div class="ed-section"><strong>Cut critique · '+num(v.analyzedClipCount)+' clips</strong><p>'+safe(v.verdict||'')+'</p>'+
  '<ul>'+list(v.strengths,5)+'</ul></div>';
  for(const n of (v.notes||[]).slice(0,14)){
   const clip=e.clips.find(c=>c.id===n.clipId);
   result+='<div class="ed-section"><span class="ed-tag">'+safe(n.severity||'medium')+' · '+safe(clip?.label||'Clip')+'</span>'+
   '<small>'+safe(n.issue||'')+'</small><p>'+safe(n.action||'')+'</p>'+
   (n.pacing?'<small>Pacing: '+safe(n.pacing)+'</small>':'')+
   '<button class="ed-button" data-clipid="'+safe(n.clipId)+'" onclick="MathanEdit.inspectClip(this.dataset.clipid)">Select clip</button></div>';
  }
  if(v.gaps?.length)result+='<div class="ed-section"><strong>Coverage gaps</strong><ul>'+list(v.gaps,9)+'</ul></div>';
  if(v.pickupActions?.length)result+='<div class="ed-section"><strong>Pickup shots</strong><ul>'+list(v.pickupActions,8)+'</ul></div>';
 }
 if(brief){
  result+='<div class="ed-section"><strong>'+safe(brief.workingTitle||'Untitled story')+'</strong><p>'+safe(brief.logline||'')+'</p><span class="ed-tag">'+safe(brief.tone||'')+' · '+num(brief.targetMinutes)+' min target</span>'+
   '<small>Viewer promise: '+safe(brief.audiencePromise||'')+'</small><small>Core question: '+safe(brief.centralQuestion||'')+'</small></div>'+
   '<div class="ed-section"><strong>Opening</strong><small>'+safe(brief.opening||'')+'</small></div>';
  for(const a of (brief.acts||[]).slice(0,8))result+='<div class="ed-brief-act"><b>'+safe(a.title)+' · '+sec(a.targetSeconds||0)+'</b><p>'+safe(a.purpose||'')+'</p><ul>'+list(a.beats,7)+'</ul><small>Pacing: '+safe(a.pacing||'')+'</small></div>';
  for(const [name,values] of [['Pacing rules',brief.pacingRules],['B-roll coverage',brief.brollBrief],['Voiceover prompts',brief.voiceoverPrompts],['Pickups to record',brief.pickupShots],['Risks / missing evidence',brief.risks]]){
   result+='<div class="ed-section"><strong>'+name+'</strong><ul>'+list(values,10)+'</ul></div>';
  }
  result+='<div class="ed-caution">This brief is a proposed direction, not proof that missing scenes were filmed. You choose what enters the timeline.</div>';
 }
 el.innerHTML=result;
}

function saveDirection(showToast=true){
 const ed=editor();if(!ed)return;
 // Do not wipe previously saved direction when the Vision form is not visible.
 if(!$('edVision'))return;
 const next={vision:$('edVision').value.trim().slice(0,6000),
   tone:$('edTone')?.value||'',pacing:$('edPacing')?.value||'',
   avoid:($('edAvoid')?.value||'').trim().slice(0,2000)};
 if(JSON.stringify(next)===JSON.stringify(ed.creativeDirection))return;
 snapshot();ed.creativeDirection=next;save(false);
 if(showToast)toast('Creative direction saved for this video');
}
function renderDirector(el){
 const ed=editor();
 let h='<h4>AI Creative Director</h4><p>Ask for voice-overs, pacing, music and editing ideas. Suggestions use source-backed edit decisions, not invented footage. Nothing is placed without approval.</p>'+
 '<label>Tell the Director what you want to change<textarea id="edDirectorAsk" rows="4" placeholder="This section is too serious. Make it feel like a military documentary slowly falling apart."></textarea></label>'+
 '<button class="ed-button accent" onclick="MathanEdit.askDirector()" '+(busy?'disabled':'')+'>'+(busy?'Thinking…':'Get recommendations')+'</button>'+
 '<p class="ed-small">Ollama stays local in Ollama mode. Select a clip first to include it in your request; AI may still recommend nearby moments.</p>';
 for(const msg of (ed.directorChat||[]).slice(-8)){
   h+='<div class="ed-director-chat"><small>'+safe(msg.role==='user'?'You':'Director')+'</small><p>'+safe(msg.text||'')+'</p></div>';
 }
 for(const item of (ed.directorAdvice||[]).slice(-30)){
   const c=ed.clips.find(c=>c.id===item.clipId);
   h+='<div class="ed-section ed-director-card">'+
    '<span class="ed-tag">'+safe(item.type)+' · '+sec(item.timelineSeconds)+'</span>'+
    '<strong>'+safe(item.title||'Edit idea')+'</strong><small>Footage: '+safe(c?.label||item.sourceLabel||'Source clip removed')+'</small>'+
    (item.script?'<p class="ed-script">“'+safe(item.script)+'”</p>':'')+
    (item.action?'<p>'+safe(item.action)+'</p>':'')+
    (item.delivery?'<small>Delivery: '+safe(item.delivery)+'</small>':'')+
    '<small>Why: '+safe(item.why||'')+'</small>'+
    '<div class="ed-ai-actions"><button class="ed-button" onclick="MathanEdit.seek('+num(item.timelineSeconds)+')">Jump to time</button>'+
    (item.placed?'<span class="ed-tag">Added to timeline</span>':
      '<button class="ed-button accent" onclick="MathanEdit.placeDirector('+JSON.stringify(item.id).replace(/"/g,'&quot;')+')">Add '+(item.type==='voiceover'?'VO placeholder':'edit marker')+'</button>')+
    '</div></div>';
 }
 el.innerHTML=h;
}
async function askDirector(){
 const ed=editor(),input=$('edDirectorAsk')?.value.trim()||'Find narration gaps, stronger transitions and edit styles matching my vision.';
 if(!ed?.clips?.length)return toast('Add clips to the timeline before asking the Director');
 if(!window.ctrlhq?.ai?.editorDirector)return toast('The Director feature needs the updated desktop application');
 await withBusy('Director recommendations',async()=>{
   const response=await window.ctrlhq.ai.editorDirector({
     message:(selectedClip?'Focused clip: '+selectedClip+'. ':'')+input,direction:ed.creativeDirection,
     history:(ed.directorChat||[]).slice(-8),brief:JSON.stringify(ed.brief||project()?.workshop?.premise||''),
     references:refs().map(r=>({title:r.title,notes:r.notes,style:r.style?.editingRules||[]})),
     clips:ed.clips.map(c=>({id:c.id,label:c.label,track:c.track,role:c.narrativeRole,
       timelineStart:c.timelineStart,duration:Core.duration(c),verified:c.verified,notes:c.editNotes||''}))
   });
   snapshot();ed.directorChat=[...(ed.directorChat||[]),{role:'user',text:input},
     {role:'assistant',text:response.reply||'Recommendations are ready.'}].slice(-20);
   ed.directorAdvice=[...(response.suggestions||[]),...(ed.directorAdvice||[])].slice(0,60);
   save(false);panel='director';toast((response.suggestions||[]).length+' edit recommendations ready');
 });
}
function placeDirector(id){
 const ed=editor(),suggestion=(ed?.directorAdvice||[]).find(a=>a.id===id);
 if(!suggestion||suggestion.placed)return;
 const voice=suggestion.type==='voiceover';
 const clip=addClip({track:voice?'A1':'N1',
   timelineStart:suggestion.timelineSeconds,sourceInSeconds:0,
   sourceOutSeconds:voice?Math.max(1,suggestion.durationSeconds||6):Math.max(1,Math.min(5,suggestion.durationSeconds||3)),
   label:(voice?'VO: ':'EDIT: ')+suggestion.title,
   mediaRole:voice?'Voiceover':'Note',narrativeRole:'Setup',
   script:voice?suggestion.script:'',editNotes:[suggestion.action,suggestion.why,suggestion.delivery].filter(Boolean).join(' · '),
   aiGenerated:true,verified:false});
 if(clip){suggestion.placed=true;save(false);panel='director';renderAiPane();toast(voice?'Voice-over placeholder added to A1':'Edit marker added to N1')}
}

function refs(){return editor()?.references||[]}
function renderRefs(el){
 const e=editor();let h='<h4>Style references</h4><p>Compare the edit grammar of inspirations, not their exact jokes, footage or scripts.</p>'+
 '<div class="ed-section ed-reference-add"><label>Reference title<input id="edRefTitle" placeholder="Example: brisk game essay"/></label>'+
 '<label>Reference URL (optional)<input id="edRefUrl" placeholder="https://…"/></label>'+
 '<label>Local video in Footage Pool<select id="edRefAsset"><option value="">Link / notes only</option>'+
 state.assets.filter(a=>a.kind==='Video').map(a=>'<option value="'+safe(a.id)+'">'+safe(a.name)+'</option>').join('')+
 '</select></label><label>What do you admire?<textarea id="edRefNotes" placeholder="Opening rhythm, transitions, tonal shifts, commentary style…"></textarea></label>'+
 '<button class="ed-button" onclick="MathanEdit.addReference()">Add reference</button></div>';
 for(const r of refs()){
  h+='<div class="ed-section"><strong>'+safe(r.title)+'</strong><small>'+safe(r.notes||'')+'</small>'+
   (r.url?'<a href="'+safe(r.url)+'" target="_blank" rel="noreferrer">Open reference link</a>':'')+
   '<small>'+safe(r.assetId?asset(r.assetId)?.name||'Local file missing':'Link/notes only — not watched')+'</small>'+
   (r.style?'<div class="ed-reference-summary"><b>'+safe(r.style.styleLabel||'Style')+'</b><p>'+safe(r.style.rhythm||'')+'</p><ul>'+list(r.style.editingRules,5)+'</ul>'+
    '<small>'+safe(r.style.evidenceLevel||'Style sampled from selected frames.')+'</small></div>':'')+
   '<div class="ed-ai-actions">'+(r.assetId?'<button class="ed-button" onclick="MathanEdit.analyzeReference(\''+r.id+'\')">Analyse visual style</button>':'')+
   '<button class="ed-button" onclick="MathanEdit.removeReference(\''+r.id+'\')">Remove</button></div></div>';
 }
 h+='<div class="ed-caution">Pasted links are saved as inspiration notes. To analyse a video, import a local copy you have access to. Sparse frames reveal visual style, not exact dialogue or music choices.</div>';
 el.innerHTML=h;
}
function renderMatches(el){
 const ed=editor();
 let h='<h4>Footage search & shortlist</h4><p>Index existing transcript and visual candidates, then ask AI which fit your project. You review the returned timestamps.</p>'+
 '<label>What are you looking for?<textarea id="edQuery" placeholder="A genuine turning point where I stop panicking…">'+safe(ed.query||'')+'</textarea></label>'+
 '<div class="ed-auto-assemble"><button class="ed-button accent" onclick="MathanEdit.assembleAll()" '+(busy?'disabled':'')+'>Assemble all found clips ('+collectAssemblyCandidates().length+')</button>'+
 '<small>AI sorts every discovered review window into a story arc and trims up to 1 second off each end. Creates a draft; your current cut is saved for restoration.</small>'+
 (ed.assemblyBackups?.length?'<button class="ed-button" onclick="MathanEdit.restoreAssembly()">Restore previous edit ('+ed.assemblyBackups.length+')</button>':'')+'</div>'+
 '<div class="ed-ai-actions"><button class="ed-button accent" onclick="MathanEdit.find()" '+(busy?'disabled':'')+'>Match footage</button>'+
 '<button class="ed-button" onclick="MathanEdit.scanFocused()">Deep-skim selected file</button></div>'+
 '<p class="ed-small">Quick skim: 16 still frames · Detailed skim: 48 still frames. AI only suggests review windows, not exact clip boundaries.</p>'+
 '<label>Scan depth<select id="edScanDepth"><option value="quick">Quick (16 frames)</option><option value="detailed">Detailed (48 frames)</option></select></label>';
 if(!ed.candidates.length)h+='<div class="ed-caution">No ranked candidates yet. Skim a recording or run footage matching.</div>';
 for(const c of ed.candidates.slice(0,45)){
  h+='<div class="ed-section"><span class="ed-tag">'+safe(c.role||c.kind||'Candidate')+' · '+sec(c.start)+'–'+sec(c.end)+'</span>'+
    '<strong>'+safe(c.title||'Candidate')+'</strong><small>'+safe(asset(c.assetId)?.name||'Source unavailable')+'</small>'+
    '<p>'+safe(c.why||c.reason||'')+'</p>'+(c.pacing?'<small>Cut advice: '+safe(c.pacing)+'</small>':'')+
    '<div class="ed-ai-actions"><button class="ed-button" onclick="MathanEdit.previewCandidate(\''+c.id+'\')">Preview</button>'+
    '<button class="ed-button accent" onclick="MathanEdit.accept(\''+c.id+'\')">'+(ed.decisions[c.id]==='accepted'?'Add another':'Place on timeline')+'</button>'+
    '<button class="ed-button" onclick="MathanEdit.ignore(\''+c.id+'\')">Ignore</button></div></div>';
 }
 el.innerHTML=h;
}
function renderInspection(el){
 const c=editor()?.clips.find(x=>x.id===selectedClip);
 if(!c){el.innerHTML='<h4>Clip inspector</h4><p>Select a clip on the timeline to change source trim, position, narrative role and edit notes.</p>';return}
 const field=(k,label,value,type='text')=>'<label>'+label+'<input type="'+type+'" value="'+safe(value)+'" onchange="MathanEdit.field(\''+c.id+'\',\''+k+'\',this.value)"/></label>';
 el.innerHTML='<h4>Clip inspector</h4><div class="ed-section">'+
 field('label','Shot label',c.label)+
 '<label>Track<select onchange="MathanEdit.field(\''+c.id+'\',\'track\',this.value)">'+editor().tracks.map(t=>'<option value="'+t.id+'" '+(t.id===c.track?'selected':'')+'>'+t.name+'</option>').join('')+'</select></label>'+
 field('timelineStart','Timeline position (seconds)',c.timelineStart.toFixed(2),'number')+
 field('sourceInSeconds','Source IN (seconds)',c.sourceInSeconds.toFixed(2),'number')+
 field('sourceOutSeconds','Source OUT (seconds)',c.sourceOutSeconds.toFixed(2),'number')+
 '<label>Narrative function<select onchange="MathanEdit.field(\''+c.id+'\',\'narrativeRole\',this.value)">'+
 ['Hook','Setup','Failure','Progress','Turning point','Payoff','Conclusion','B-roll'].map(r=>'<option '+(r===c.narrativeRole?'selected':'')+'>'+r+'</option>').join('')+'</select></label>'+
 '<label>Editing notes<textarea id="edClipNotes" onchange="MathanEdit.field(\''+c.id+'\',\'editNotes\',this.value)">'+safe(c.editNotes||'')+'</textarea></label>'+
 (c.track==='A1'&&!c.sourceAssetId?'<label>Voice-over script<textarea onchange="MathanEdit.field(\''+c.id+'\',\'script\',this.value)">'+safe(c.script||'')+'</textarea></label>':'')+
 '<small>Source: '+safe(asset(c.sourceAssetId)?.name||'Voiceover / note only')+'</small>'+
 '<small>Range: '+sec(c.sourceInSeconds)+' → '+sec(c.sourceOutSeconds)+' ('+sec(Core.duration(c))+')</small>'+
 '<span class="ed-tag">'+(c.verified?'Verified by creator':'Not verified')+'</span>'+
 '<div class="ed-ai-actions"><button class="ed-button" onclick="MathanEdit.verify()">Toggle verified</button>'+
 '<button class="ed-button" onclick="MathanEdit.split()">Split at playhead</button><button class="ed-button" onclick="MathanEdit.remove()">Delete clip</button></div></div>';
}
async function importMedia(){
 if(!window.ctrlhq?.media?.pickFiles)return toast('Import media using the installed desktop app');
 try{
  const picked=await window.ctrlhq.media.pickFiles();
  for(const f of picked||[]){
   const existing=state.assets.find(a=>a.storage==='path'&&a.path===f.path);if(existing)continue;
   const a={id:uid('asset'),name:f.name,kind:assetKind(f),size:f.size,addedAt:new Date().toISOString(),
    contentItemId:null,contentItemIds:[],storage:'path',path:f.path,journeyId:project()?.journeyId||'',
    sourceKind:'Off-stream',footageRole:'Gameplay',durationSeconds:0,analysis:null};
   state.assets.unshift(a);
   if((a.kind==='Video'||a.kind==='Audio')&&window.ctrlhq?.ai?.probe)
    try{const m=await window.ctrlhq.ai.probe(a.path);a.durationSeconds=num(m.durationSeconds)}catch{}
  }
  save(false);renderSources();renderAiPane();toast((picked||[]).length+' imported / linked');
 }catch(e){toast(e.message||'Could not import files')}
}
function addReference(){
 const title=$('edRefTitle')?.value.trim(),url=$('edRefUrl')?.value.trim(),notes=$('edRefNotes')?.value.trim(),assetId=$('edRefAsset')?.value||'';
 if(!title)return toast('Give the reference a name');
 if(url){try{const u=new URL(url);if(!['http:','https:'].includes(u.protocol))throw new Error('URL must be HTTP(S)')}catch{return toast('Use a valid HTTP(S) reference URL')}}
 snapshot();editor().references.push({id:'ref-'+uid('r'),title,url,notes,assetId,style:null});
 save(false);renderAiPane();
}
function removeReference(id){snapshot();editor().references=refs().filter(r=>r.id!==id);save(false);renderAiPane()}
function updateScanBanner(){
 const banner=$('edAiRunStatus');if(!banner)return;
 const state=scanState;
 banner.hidden=!state;
 if(!state)return;
 banner.classList.toggle('ed-run-error',state.kind==='error');
 banner.classList.toggle('ed-run-done',state.kind==='done');
 const action=state.operation==='auto-assembly'?'AI assembly':'Visual skim';
 $('edAiRunTitle').textContent=action+(state.kind==='error'?' failed':state.kind==='done'?' complete':' running');
 $('edAiRunMessage').textContent=state.message||'Checking footage…';
 $('edAiRunBar').style.width=Math.min(100,Math.max(0,Number(state.progress)||0))+'%';
 banner.querySelector('.ed-run-dismiss').hidden=!!state.active;
}
function prepareScanStatus(a,detail){
 scanState={assetId:a?.id||'',operation:'editor-scan',kind:'working',active:true,progress:1,
  message:'Preparing '+(detail==='detailed'?'Detailed':'Quick')+' visual scan of '+(a?.name||'recording')+'…'};
 panel='find';renderAiPane();
 $('edAiPane')?.classList.add('open');
 updateScanBanner();
}
function scanFailure(message){
 if(!scanState)scanState={assetId:'',active:false,progress:0};
 scanState.active=false;scanState.kind='error';scanState.progress=0;
 scanState.message=String(message||'Unknown error');
 updateScanBanner();
 $('edAiPane')?.classList.add('open');
}
async function withBusy(label,callback){
 if(busy){if(scanState?.active)scanFailure('Another AI operation is already running.');else toast('Another AI operation is already running.');return false}
 busy=true;const el=$('edAiContent');if(el)el.classList.add('ed-loading');
 try{await callback();return true}
 catch(e){
   const message=e?.message||label+' failed';
   if(scanState?.active||scanState?.kind==='working')scanFailure(message);
   else toast(message);
   return false;
 }finally{busy=false;renderAiPane();if(el)el.classList.remove('ed-loading');updateScanBanner()}
}
async function analyseRef(id){
 const r=refs().find(r=>r.id===id),a=asset(r?.assetId);
 if(!a||!window.ctrlhq?.ai?.editorReference)return toast('Attach a local reference video and configure your selected AI provider in Settings');
 await withBusy('Reference analysis',async()=>{
  const style=await window.ctrlhq.ai.editorReference({assetId:a.id,filePath:a.path,title:r.title,notes:r.notes});
  snapshot();r.style=style;save(false);toast('Reference style guide ready');
 });
}
async function generateBrief(){
 const i=project();if(!i||!window.ctrlhq?.ai?.editorBrief)return toast('Open an installed desktop build with a configured AI provider');
 saveDirection(false);
 await withBusy('Creative direction',async()=>{
  const journey=(state.journeys||[]).find(j=>j.id===i.journeyId);
  const payload={project:{title:i.title,premise:i.workshop.premise,promise:i.workshop.viewerPromise,
    journey:journey?.title,chapter:journey?.chapter,threads:journey?.openThreads,target:i.workshop.targetLength,
    beats:(i.workshop.beats||[]).map(b=>({role:b.narrativeRole||b.type,label:b.label,verified:b.verified,source:b.source})),
    footage:sources().map(a=>({name:a.name,role:a.footageRole,suggestions:a.analysis?.suggestions?.length||0})),
    creativeDirection:editor().creativeDirection},
    references:refs()};
  const brief=await window.ctrlhq.ai.editorBrief(payload);
  snapshot();editor().brief=brief;save(false);toast('A creative direction is ready to review');
 });
}
async function critiqueCut(){
 const ed=editor();
 if(!ed?.clips?.length)return toast('Place clips on the timeline first');
 if(!window.ctrlhq?.ai?.editorCritique)return toast('Update the app for AI critique');
 saveDirection(false);
 await withBusy('Timeline critique',async()=>{
  const result=await window.ctrlhq.ai.editorCritique({brief:JSON.stringify({brief:ed.brief||project().workshop.premise||'',direction:ed.creativeDirection}),
   clips:ed.clips.map(c=>({id:c.id,track:c.track,timelineStart:c.timelineStart,duration:Core.duration(c),
    label:c.label,role:c.narrativeRole,verified:c.verified,notes:c.editNotes||''}))});
  snapshot();ed.critique=result;save(false);panel='brief';toast('Timeline critique updated');
 });
}
async function transcriptScan(id){
 const a=asset(id);
 if(!a||!a.path||!window.ctrlhq?.ai?.analyze)return toast('Choose a locally imported recording');
 await withBusy('Transcript skim',async()=>{
  const i=project(),journey=(state.journeys||[]).find(j=>j.id===i.journeyId);
  const old=a.analysis||{};
  const result=await window.ctrlhq.ai.analyze({assetId:a.id,filePath:a.path,context:{
   journeyTitle:journey?.title||'',premise:i.workshop.premise||'',
   chapter:journey?.chapter||'',openThreads:journey?.openThreads||[],
   storyBeats:i.workshop.beats.map(b=>(b.narrativeRole||b.type||'Beat')+': '+(b.label||'')).slice(0,30)
  }});
  a.analysis={...old,...result,editorScan:old.editorScan};
  a.durationSeconds=num(result.durationSeconds)||a.durationSeconds;
  save(false);renderSources();toast('Transcript indexed. Use Find clips to match spoken moments.');
 });
}
async function scan(id,detail){
 const a=asset(id);
 if(!a||!window.ctrlhq?.ai?.editorScan){
   scanFailure('Choose an imported local video in the installed desktop application.');return;
 }
 if(busy){
   scanFailure('Another analysis is already running.');return;
 }
 focusedAsset=id;
 prepareScanStatus(a,detail);
 if(!a.path){
   scanFailure('This footage has no accessible local file path. Relink it in the Footage Pool, then try again.');
   return;
 }
 await withBusy('Visual skim',async()=>{
  const result=await window.ctrlhq.ai.editorScan({assetId:a.id,filePath:a.path,detail,
    goal:editor().brief?.logline||project().workshop.premise||'',
    context:editor().brief?.audiencePromise||''});
  if(!result||!Array.isArray(result.suggestions))throw new Error('The analysis returned an invalid result. No changes were saved.');
  a.analysis=a.analysis||{};a.analysis.editorScan=result;
  a.durationSeconds=result.durationSeconds||a.durationSeconds;
  editor().candidates=[...editor().candidates.filter(c=>c.assetId!==a.id||c.source!=='Detailed visual skim'),
   ...result.suggestions.map(s=>({...s,assetId:a.id}))].slice(-200);
  save(false);
  panel='find';renderSources();
  scanState={assetId:a.id,operation:'editor-scan',kind:'done',active:false,progress:100,message:
   'Inspected '+(result.framesInspected||0)+' frames and found '+result.suggestions.length+
   ' candidate'+(result.suggestions.length===1?'':'s')+'. '+
   (result.suggestions.length?'Review them under Find clips.':'Try Detailed scan or add a more specific story goal.')};
  updateScanBanner();$('edAiPane')?.classList.add('open');
 });
}
// Gather all footage the project has actually discovered, not unrelated Library media.
// Previous search ranking lists and both visual skim indexes are included.
function collectAssemblyCandidates(){
 const i=project(),ed=editor();if(!i||!ed)return[];
 const linked=new Set(i.assetIds||[]);
 const inJourney=state.assets.filter(a=>i.journeyId&&a.journeyId===i.journeyId);
 const validAssets=new Set([...linked,...inJourney.map(a=>a.id),...ed.candidates.map(x=>x.assetId)].filter(Boolean));
 const found=[];
 const add=(raw,assetId)=>{
  const a=asset(assetId);if(!a||!Number.isFinite(Number(raw?.start))||!Number.isFinite(Number(raw?.end)))return;
  const start=Number(raw.start),end=Number(raw.end);
  if(end<=start||start<0)return;
  const key='candidate:'+assetId+':'+start.toFixed(2)+':'+end.toFixed(2);
  found.push({...raw,id:key,assetId,asset:a.name,
    title:String(raw.title||raw.label||raw.text||'Footage moment').slice(0,170),
    text:String(raw.text||raw.reason||raw.why||'').slice(0,280),
    role:raw.kind==='B-roll'?'B-roll':raw.role||raw.kind||'A-roll',start,end});
 };
 for(const c of ed.candidates||[])if(validAssets.has(c.assetId))add(c,c.assetId);
 for(const a of state.assets.filter(a=>validAssets.has(a.id))){
  for(const candidate of [
   ...(a.analysis?.editorScan?.suggestions||[]),
   ...(a.analysis?.suggestions||[])
  ])add(candidate,a.id);
 }
 return Core.cleanAssemblyCandidates(found);
}
async function autoAssembleAll(){
 if(panel==='brief')saveDirection(false);
 const i=project(),ed=editor();
 if(!i||!ed)return;
 if(busy)return toast('An AI operation is still running.');
 if(!window.ctrlhq?.ai?.editorAssemble)return toast('Update MATHAN HQ to use automatic timeline assembly.');
 const found=collectAssemblyCandidates();
 if(!found.length)return toast('No found clips yet. Run Visual Skim or Transcript + skim on project footage first.');
 scanState={assetId:'',operation:'auto-assembly',kind:'working',active:true,progress:1,
   message:'Preparing a story order for '+found.length+' discovered clips…'};
 panel='find';renderAiPane();$('edAiPane')?.classList.add('open');updateScanBanner();
 await withBusy('AI assembly',async()=>{
  const journey=(state.journeys||[]).find(x=>x.id===i.journeyId);
  const brief=JSON.stringify({title:i.title,premise:i.workshop.premise,promise:i.workshop.viewerPromise,
    direction:ed.brief?.logline,creatorVision:ed.creativeDirection,acts:ed.brief?.acts?.map(a=>({title:a.title,purpose:a.purpose})),
    target:i.workshop.targetLength});
  const plan=await window.ctrlhq.ai.editorAssemble({brief,journey:journey?.title||'',
    candidates:found.map(x=>({id:x.id,assetId:x.assetId,asset:x.asset,title:x.title,
      text:x.text,role:x.role,start:x.start,end:x.end}))});
  if(!plan||!Array.isArray(plan.order)||!plan.order.length)
    throw new Error('AI did not return a valid ordered assembly. Existing edit has not changed.');
  const assembly=Core.createAssembly(found,plan.order,plan.annotations||{});
  if(!assembly.clips.length||assembly.clips.length!==found.length)
    throw new Error('Not all source candidates could be placed. Original timeline was preserved.');
  // Only change the saved project once the COMPLETE AI plan has succeeded.
  snapshot();
  const before={at:new Date().toISOString(),clips:Core.clone(ed.clips),
    beats:Core.clone(i.workshop.beats),assetIds:Core.clone(i.assetIds||[]),
    assemblyInfo:Core.clone(ed.assemblyInfo)};
  ed.assemblyBackups=[...(ed.assemblyBackups||[]),before].slice(-3);
  ed.clips=assembly.clips;
  i.workshop.beats=assembly.beats;
  i.assetIds=[...new Set([...(i.assetIds||[]),...found.map(x=>x.assetId)])];
  ed.assemblyInfo={at:new Date().toISOString(),count:assembly.assembledCount,
    seconds:assembly.totalDuration,trimPolicy:'Up to 1 second removed from each candidate end',
    planApproach:plan.approach||'AI story arc',reviewed:false};
  for(const x of found)ed.decisions[x.id]='auto-assembled';
  if(typeof setItemAssetLinks==='function')setItemAssetLinks(i.id,i.assetIds);
  selectedClip=ed.clips[0]?.id||'';playhead=0;
  syncAll();renderTimeline();renderInspector();
  scanState={operation:'auto-assembly',kind:'done',active:false,progress:100,
    message:'Placed all '+assembly.assembledCount+' found clips in story order ('+
      sec(assembly.totalDuration)+'). One-second boundary trims applied where possible. Previous edit saved.'};
  updateScanBanner();renderAiPane();
  const restoreButton=$('edRestoreAssembly');if(restoreButton)restoreButton.disabled=false;
  toast(assembly.assembledCount+' clips assembled — review the new cut');
 });
}
function restorePreviousAssembly(){
 if(busy)return toast('An AI operation is still running.');
 const i=project(),ed=editor(),backups=ed?.assemblyBackups;
 if(!i||!backups?.length)return toast('No earlier cut saved.');
 snapshot();
 const saved=backups.pop();
 ed.clips=Core.clone(saved.clips);
 i.workshop.beats=Core.clone(saved.beats);
 i.assetIds=Core.clone(saved.assetIds||[]);
 ed.assemblyInfo=Core.clone(saved.assemblyInfo);
 if(typeof setItemAssetLinks==='function')setItemAssetLinks(i.id,i.assetIds);
 selectedClip='';playhead=0;syncAll();renderTimeline();renderInspector();
 const restoreButton=$('edRestoreAssembly');if(restoreButton)restoreButton.disabled=!backups.length;
 renderAiPane();toast('Previous timeline and storyboard restored.');
}
async function buildIndex(){
 const ed=editor(),seen=new Set(),rows=[];
 const push=(r)=>{if(!r.id||seen.has(r.id))return;seen.add(r.id);rows.push(r)};
 for(const a of sources()){
  const analysis=a.analysis||{};
  for(const suggestion of [...(analysis.suggestions||[]),...(analysis.editorScan?.suggestions||[])]){
   if(suggestion.start==null)continue;
   push({id:suggestion.id,assetId:a.id,asset:a.name,title:suggestion.title||suggestion.label||'Candidate',
    text:suggestion.quote||suggestion.reason||'',role:suggestion.role||suggestion.kind||'B-roll',
    start:suggestion.start,end:suggestion.end,source:suggestion.source||'Skim',reason:suggestion.reason||''});
  }
  if(window.ctrlhq?.ai?.transcript&&analysis.transcriptSegmentCount>0){
   try{
    const data=await window.ctrlhq.ai.transcript(a.id),seg=data.segments||[];
    const q=(ed.query||'').toLowerCase().split(/[^a-z0-9]+/).filter(w=>w.length>2);
    const ranked=seg.map(s=>({s,rank:q.reduce((n,w)=>n+(String(s.text).toLowerCase().includes(w)?2:0),0)}))
      .sort((x,y)=>y.rank-x.rank);
    for(const {s} of ranked.slice(0,Math.min(40,seg.length)))push({id:a.id+':'+s.id,assetId:a.id,
       asset:a.name,title:String(s.text).slice(0,100),text:s.text,role:'Spoken line',start:s.start,end:s.end,source:'Transcript'});
   }catch{}
  }
 }
 return rows.slice(0,140);
}
async function findMatches(){
 const ed=editor();if(!ed)return;
 ed.query=$('edQuery')?.value.trim()||ed.query||'Useful moments for the next story beat';
 await withBusy('Footage matching',async()=>{
  const rows=await buildIndex();
  if(!rows.length){toast('No indexed candidates. Use Skim on a recording, then search again.');return}
  const result=await window.ctrlhq.ai.editorMatch({query:ed.query,brief:JSON.stringify({brief:ed.brief||project().workshop.premise,direction:ed.creativeDirection}),candidates:rows});
  const byId=new Map(rows.map(r=>[r.id,r]));
  ed.candidates=(result.matches||[]).map(m=>({...byId.get(m.id),...m,
   storyRole:m.role==='B-roll'?'Progress':m.role,role:m.role,assetId:byId.get(m.id)?.assetId})).filter(c=>c.assetId);
  save(false);toast(ed.candidates.length+' source-backed matches shortlisted');
 });
}
function ignore(id){editor().decisions[id]='ignored';editor().candidates=editor().candidates.filter(c=>c.id!==id);save(false);renderAiPane()}
async function previewCandidate(id){const c=editor().candidates.find(c=>c.id===id);if(c)loadSource(c.assetId,c.start)}
function verify(){
 const c=editor()?.clips.find(c=>c.id===selectedClip);if(!c)return;snapshot();c.verified=!c.verified;
 const b=project()?.workshop?.beats?.find(b=>b.id===c.linkedBeatId);if(b)b.verified=c.verified;
 syncAll();renderTimeline();renderInspector();
}
function csv(){return Core.csv(editor(),state.assets)}
async function saveExport(filename,text){
 if(window.ctrlhq?.editing?.export){const r=await window.ctrlhq.editing.export({filename,data:text});if(r?.saved)toast('Export saved')}
 else{navigator.clipboard?.writeText(text).then(()=>toast('Copied to clipboard (desktop export unavailable)'))}
}
async function exportResolve(){
 if(panel==='brief')saveDirection(false);
 if(!window.ctrlhq?.editing?.resolve)return toast('Update the desktop app for DaVinci Resolve export');
 const ed=editor();if(!ed?.clips?.length)return toast('Add clips to the timeline before exporting');
 try{
   const result=await window.ctrlhq.editing.resolve({
     title:project()?.title||'Mathan HQ Rough Cut',
     timeline:ed,
     assets:state.assets.filter(a=>ed.clips.some(c=>c.sourceAssetId===a.id))
       .map(a=>({id:a.id,name:a.name,path:a.path,kind:a.kind,storage:a.storage,durationSeconds:a.durationSeconds}))
   });
   if(!result?.saved)return;
   const warnings=result.warnings||[];
   toast('Exported '+result.clips+' editable clips to Resolve'+(warnings.length?' · '+warnings.length+' source warning(s); see director notes':'')+'.');
 }catch(e){toast(e?.message||'Resolve export failed')}
}
function exportCSV(){const name=(project()?.title||'video').replace(/[^a-zA-Z0-9 _-]/g,'_');saveExport(name+'-edit-decisions.csv',csv())}
function exportJSON(){const name=(project()?.title||'video').replace(/[^a-zA-Z0-9 _-]/g,'_');saveExport(name+'-edit-plan.json',JSON.stringify({project:project()?.title,videoId:projectId,editor:editor(),assets:state.assets.filter(a=>(project()?.assetIds||[]).includes(a.id)).map(a=>({id:a.id,name:a.name,path:a.path,kind:a.kind}))},null,2))}
function setPanel(p){if(panel==='brief'&&p!=='brief')saveDirection(false);panel=p;renderAiPane()}
function toggleAi(){$('edAiPane')?.classList.toggle('open')}
function saveEdit(){if(panel==='brief')saveDirection(false);syncAll();toast('Edit Studio saved to project')}
function shortcuts(e){
 if(!$('editStudioModal')?.classList.contains('open'))return;
 const typing=['INPUT','TEXTAREA','SELECT'].includes(e.target?.tagName)||e.target?.isContentEditable;
 if(!typing&&(e.code==='Space')){e.preventDefault();play()}
 if(!typing&&e.key==='Delete'){e.preventDefault();removeClip()}
 if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'){e.preventDefault();restore(e.shiftKey?'redo':'undo')}
}
window.MathanEdit={
 open:editOpen,close:editClose,save:saveEdit,source:(id)=>loadSource(id,0),add:newFromAsset,
 import:importMedia,filterMedia:v=>{sourceFilter=v;renderSources();if($('edSourceFilter'))$('edSourceFilter').value=v},
 select:(e,id)=>{e.stopPropagation();chooseClip(id)},dragSource,dragClip,drop,
 resize,undo:()=>restore('undo'),redo:()=>restore('redo'),split:splitClip,remove:removeClip,
 seek,skip:v=>seek(playhead+v),play,timelinePlay,lane:e=>{if(e.target.classList.contains('ed-track-lane'))seek((e.clientX-e.currentTarget.getBoundingClientRect().left)/editor().zoom)},
 ruler:e=>seek((e.clientX-e.currentTarget.getBoundingClientRect().left)/editor().zoom),
 snap:v=>updateToggle('snap',v),zoom:changeZoom,fps:v=>updateToggle('fps',num(v)),field:changeClip,verify,
 panel:setPanel,toggleAi,saveDirection,askDirector,placeDirector,generateBrief,critique:critiqueCut,inspectClip:chooseClip,addReference,removeReference,analyzeReference:analyseRef,scan,transcript:transcriptScan,
 dismissScan:()=>{if(scanState&&!scanState.active){scanState=null;updateScanBanner()}},
 scanFocused:()=>focusedAsset?scan(focusedAsset,$('edScanDepth')?.value||'quick'):toast('Select a video in the Media bin first'),
 assembleAll:autoAssembleAll,restoreAssembly:restorePreviousAssembly,
 find:findMatches,accept:fromCandidate,ignore,previewCandidate,exportResolve,exportCSV,exportJSON
};
window.openEditStudio=editOpen;
document.addEventListener('keydown',shortcuts);
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',()=>{
 $('editStudioModal')?.addEventListener('click',e=>{if(e.target.id==='editStudioModal')editClose()});
});else $('editStudioModal')?.addEventListener('click',e=>{if(e.target.id==='editStudioModal')editClose()});
})();