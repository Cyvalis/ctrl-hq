(function(){
  const SR_FOOTAGE_ROLES=['Gameplay','A-roll','B-roll','Facecam','Voiceover','Screen recording','Other'];
  const SR_MEDIA_ROLES=['A-roll','B-roll','Voiceover'];
  const SR_NARRATIVE_ROLES=['Hook','Setup','Failure','Progress','Turning point','Payoff','Conclusion'];
  const srProgress={};
  let srAiStatus={configured:false,ffmpegAvailable:false};
  let srFocusedAssetId='';

  function srJourney(id){return (state.journeys||[]).find(function(j){return j.id===id})||null}
  function srVideo(id){return state.items.find(function(i){return i.id===id&&i.type==='Video'})||null}
  function srAsset(id){return state.assets.find(function(a){return a.id===id})||null}
  function srDefaultRole(a){if(a.kind==='Audio')return'Voiceover';if(a.kind==='Image')return'B-roll';if(a.kind==='Video')return'Gameplay';return'Other'}
  function srNormalize(){
    state.version=9;
    (state.journeys||[]).forEach(function(j){
      j.chapter=j.chapter||'';
      j.openThreads=Array.isArray(j.openThreads)?j.openThreads:[];
      j.nextRecordingGoal=j.nextRecordingGoal||j.nextMission||'';
    });
    (state.assets||[]).forEach(function(a){
      a.footageRole=a.footageRole||srDefaultRole(a);
      a.journeyId=a.journeyId||'';
      a.sourceKind=a.sourceKind||'Off-stream';
      a.sourceStreamId=a.sourceStreamId||'';
      a.durationSeconds=Number(a.durationSeconds)||0;
      a.analysis=a.analysis||null;
      var st=(state.streams||[]).find(function(s){return s.recordingAssetId===a.id});
      if(st){
        a.sourceKind='Stream';
        a.sourceStreamId=st.id;
        if(!a.journeyId)a.journeyId=st.journeyId||'';
      }
    });
    (state.items||[]).forEach(function(i){
      if(i.type!=='Video')return;
      i.workshop=i.workshop||{premise:i.hook||'',viewerPromise:'',targetLength:'12–18 minutes',style:'Story-driven',voNotes:'',beats:[]};
      i.workshop.beats=Array.isArray(i.workshop.beats)?i.workshop.beats:[];
      i.workshop.aiDecisions=i.workshop.aiDecisions||{};
      i.workshop.beats.forEach(function(b){
        b.mediaRole=b.mediaRole||((b.type==='B-roll')?'B-roll':(b.type==='VO'?'Voiceover':'A-roll'));
        b.narrativeRole=b.narrativeRole||((SR_NARRATIVE_ROLES.indexOf(b.type)>=0)?b.type:'Progress');
      });
    });
  }

  function srInjectJourneyFields(){
    var grid=document.querySelector('#journeyModal .form-grid');
    if(!grid||document.querySelector('#jChapter'))return;
    var next=document.querySelector('#jNext')?.closest('label');
    var html='<label class="field span2"><span>Current chapter</span><input id="jChapter" placeholder="e.g. I know Customs now, but fights still fall apart" /></label>'+
      '<label class="field span2"><span>Open story threads</span><textarea id="jThreads" placeholder="One unresolved question, running joke or payoff you still need per line"></textarea></label>'+
      '<label class="field span2"><span>Record next</span><textarea id="jRecordGoal" placeholder="What footage would move the story forward next?"></textarea></label>';
    if(next)next.insertAdjacentHTML('beforebegin',html);else grid.insertAdjacentHTML('beforeend',html);
  }

  function srOpenJourneyEditor(id){
    journeyEditingId=id||null;
    var j=srJourney(id)||{};
    document.querySelector('#journeyModalTitle').textContent=id?'Edit creator journey':'New creator journey';
    document.querySelector('#jTitle').value=j.title||'';
    document.querySelector('#jGame').value=j.game||'';
    document.querySelector('#jPremise').value=j.premise||'';
    document.querySelector('#jChapter').value=j.chapter||'';
    document.querySelector('#jThreads').value=(j.openThreads||[]).join('\n');
    document.querySelector('#jRecordGoal').value=j.nextRecordingGoal||j.nextMission||'';
    document.querySelector('#jHours').value=j.targetHours??20;
    document.querySelector('#jStreams').value=j.targetStreams??5;
    document.querySelector('#jVideos').value=j.targetVideos??2;
    document.querySelector('#jShorts').value=j.targetShorts??5;
    document.querySelector('#jNext').value=j.nextMission||'';
    document.querySelector('#jNotes').value=j.notes||'';
    document.querySelector('#jArchive').style.display=id?'inline-flex':'none';
    document.querySelector('#journeyModal').classList.add('open');
  }

  function srSaveJourneyEditor(){
    var title=document.querySelector('#jTitle').value.trim();
    if(!title)return toast('Add a journey name');
    var j=srJourney(journeyEditingId);
    if(!j){
      j={id:uid('journey'),status:'Active',competency:{},createdAt:new Date().toISOString()};
      state.journeys.push(j);
    }
    Object.assign(j,{
      title:title,
      game:document.querySelector('#jGame').value.trim(),
      premise:document.querySelector('#jPremise').value.trim(),
      chapter:document.querySelector('#jChapter').value.trim(),
      openThreads:document.querySelector('#jThreads').value.split('\n').map(function(x){return x.trim()}).filter(Boolean),
      nextRecordingGoal:document.querySelector('#jRecordGoal').value.trim(),
      targetHours:Math.max(0,Number(document.querySelector('#jHours').value)||0),
      targetStreams:Math.max(0,Number(document.querySelector('#jStreams').value)||0),
      targetVideos:Math.max(0,Number(document.querySelector('#jVideos').value)||0),
      targetShorts:Math.max(0,Number(document.querySelector('#jShorts').value)||0),
      nextMission:document.querySelector('#jNext').value.trim()||document.querySelector('#jRecordGoal').value.trim(),
      notes:document.querySelector('#jNotes').value.trim(),
      updatedAt:new Date().toISOString()
    });
    closeJourneyEditor();save();show('journeys');toast('Journey saved');
  }

  function srJourneyStory(journeyId){
    var items=state.items.filter(function(i){return i.type==='Video'&&i.journeyId===journeyId}).sort(function(a,b){return String(b.updatedAt||b.createdAt||'').localeCompare(String(a.updatedAt||a.createdAt||''))});
    return items[0]||null;
  }

  function srCreateJourneyStory(journeyId){
    var j=srJourney(journeyId);if(!j)return null;
    var item={id:uid('content'),title:j.title+' — video',stage:'Planned',type:'Video',platform:['YouTube'],priority:'High',createdAt:new Date().toISOString(),journeyId:j.id,assetIds:[],metrics:{views:0,likes:0,comments:0},workshop:{premise:j.premise||'',viewerPromise:'',targetLength:'12–18 minutes',style:'Story-driven',voNotes:'',beats:[],aiDecisions:{}}};
    state.items.unshift(item);save(false);return item;
  }

  function srOpenJourneyStory(journeyId){
    var item=srJourneyStory(journeyId)||srCreateJourneyStory(journeyId);
    if(item)openVideoWorkshop(item.id);
  }

  async function srImportFootageForJourney(journeyId,stayInStory){
    if(!isNative()||!window.ctrlhq.media?.pickFiles){show('library');toast('Import footage from the Footage Pool in this build.');return}
    try{
      var picked=await window.ctrlhq.media.pickFiles();
      if(!picked?.length)return;
      for(var file of picked){
        var id=uid('asset');
        var a={id:id,name:file.name,kind:assetKind(file),mime:file.mime||'',size:file.size||0,addedAt:new Date().toISOString(),contentItemId:null,contentItemIds:[],notes:'',storage:'path',path:file.path,journeyId:journeyId||'',sourceKind:'Off-stream',sourceStreamId:'',durationSeconds:0,analysis:null};
        a.footageRole=srDefaultRole(a);state.assets.unshift(a);
      }
      save(false);if(!stayInStory){show('library');renderLibrary()}toast(picked.length+' footage file'+(picked.length===1?'':'s')+' added');
    }catch(e){toast(e.message||'Could not import footage')}
  }

  function srPlanJourneyStream(journeyId){
    var j=srJourney(journeyId);if(!j)return;
    var goal=j.nextRecordingGoal||j.nextMission||'Move the journey forward';
    state.streams.push({id:uid('stream'),title:goal,category:j.game||'',date:'',time:'',goals:[goal],completedGoals:[],talkingPoints:['Journey: '+j.title,j.premise||''].filter(Boolean),status:'Planned',moments:[],sessionEvents:[],recordingAssetId:'',recordingSessionZeroSeconds:0,storyHarvest:{},journeyId:j.id,planOrder:nextPlanOrder(),createdAt:new Date().toISOString()});
    save();show('streams');toast('Recording mission added to stream backlog');
  }

  function srJourneyCard(j){
    var m=journeyStats(j);
    var threads=(j.openThreads||[]);
    var story=srJourneyStory(j.id);
    var footage=state.assets.filter(function(a){return a.journeyId===j.id}).length;
    return '<article class="panel journey-v9">'+
      '<div class="panel-top"><div><div class="eyebrow">'+esc(j.game||'Creator journey')+'</div><h2>'+esc(j.title)+'</h2></div><span class="pill '+(j.status==='Active'?'good':'')+'">'+esc(j.status)+'</span></div>'+
      '<p class="journey-question">'+esc(j.premise||'Define the question this journey is trying to answer.')+'</p>'+
      '<div class="journey-chapter"><span>Where the story is now</span><b>'+esc(j.chapter||'No current chapter yet — record enough to discover one.')+'</b></div>'+
      '<div class="journey-threads"><span>Unresolved threads</span><div class="journey-thread-list">'+(threads.length?threads.map(function(x){return '<i>'+esc(x)+'</i>'}).join(''):'<i>No open threads yet</i>')+'</div></div>'+
      '<div class="journey-next-record"><span>Record next</span><strong>'+esc(j.nextRecordingGoal||j.nextMission||'Choose one concrete piece of footage that would move the story forward.')+'</strong></div>'+
      '<div class="journey-v9-metrics"><span><b>'+m.hours.toFixed(1)+'h</b> recorded live</span><span><b>'+m.streams+'</b> completed streams</span><span><b>'+footage+'</b> footage files</span><span><b>'+(story?'1':'0')+'</b> active story</span></div>'+
      '<div class="journey-v9-actions">'+
      (j.status==='Active'?'<button class="primary" onclick="srOpenJourneyStory(\''+j.id+'\')">Open Story Room</button><button class="secondary" onclick="srImportFootageForJourney(\''+j.id+'\')">＋ Add footage</button><button class="secondary" onclick="srPlanJourneyStream(\''+j.id+'\')">Plan stream</button>':'')+
      '<button class="ghost" onclick="openJourneyEditor(\''+j.id+'\')">Edit journey</button></div>'+
      '</article>';
  }

  function srRenderJourneys(){
    var list=state.journeys||[],active=list.filter(function(j){return j.status==='Active'}),archived=list.filter(function(j){return j.status==='Archived'});
    var root=document.querySelector('#journeys');if(!root)return;
    root.innerHTML='<div class="page">'+head('Creator journeys','Follow the story, not the spreadsheet.','A Journey tells you what is changing, what is unresolved and what footage would move the story forward next.','<div class="heading-actions"><button class="secondary" onclick="createTarkovJourney()">Tarkov template</button><button class="primary" onclick="openJourneyEditor()">＋ New journey</button></div>')+
      '<div class="journey-v9-grid">'+(active.length?active.map(srJourneyCard).join(''):'<article class="panel"><h3>No active Journey</h3><p class="review-copy">Start with a question worth answering over several recording sessions, then let the footage tell you what the next chapter is.</p><button class="primary" onclick="openJourneyEditor()">Create Journey</button></article>')+'</div>'+
      (archived.length?'<div class="section-row"><div><div class="eyebrow">Archive</div><h3>Finished or paused stories</h3></div></div><div class="journey-v9-grid journey-secondary">'+archived.map(srJourneyCard).join('')+'</div>':'')+
      '</div>';
  }

  function srJourneyHome(){
    var j=activeJourney();
    if(!j)return '<div class="journey-home"><article class="panel"><div class="eyebrow">Creator journey</div><h3>What are you trying to prove, learn or become?</h3><p class="review-copy">Journeys now focus on story progression and the footage you need next, rather than filling out progress metrics.</p><button class="primary" onclick="openJourneyEditor()">Start a Journey</button></article></div>';
    return '<div class="journey-home"><article class="panel"><div class="panel-top"><div><div class="eyebrow">'+esc(j.game||'Journey')+'</div><h3>'+esc(j.title)+'</h3></div><button class="textbtn" onclick="show(\'journeys\')">Journey →</button></div><p class="review-copy">'+esc(j.chapter||j.premise||'')+'</p><div class="journey-next-record"><span>Record next</span><strong>'+esc(j.nextRecordingGoal||j.nextMission||'Choose the next piece of evidence.')+'</strong></div><div class="journey-actions"><button class="primary" onclick="srOpenJourneyStory(\''+j.id+'\')">Open Story Room</button><button class="secondary" onclick="srImportFootageForJourney(\''+j.id+'\')">Add footage</button></div></article></div>';
  }

  function srAssetSource(a){
    var st=(state.streams||[]).find(function(s){return s.recordingAssetId===a.id})||((a.sourceStreamId)?state.streams.find(function(s){return s.id===a.sourceStreamId}):null);
    return st?{kind:'Stream',label:st.title,journeyId:st.journeyId||a.journeyId||''}:{kind:a.sourceKind||'Off-stream',label:'Off-stream recording',journeyId:a.journeyId||''};
  }

  function srSetFootageRole(id,value){var a=srAsset(id);if(!a)return;a.footageRole=value;save(false);renderLibrary()}
  function srSetFootageJourney(id,value){var a=srAsset(id);if(!a)return;a.journeyId=value||'';save(false);renderLibrary()}
  function srSetFootageSource(id,value){var a=srAsset(id);if(!a)return;a.sourceKind=value||'Off-stream';save(false);renderLibrary()}

  function srAnalysisState(a){
    if(srProgress[a.id])return{label:srProgress[a.id].message||'Analysing…',cls:'',progress:srProgress[a.id].progress||0};
    if(a.analysis?.analyzedAt)return{label:'AI skim ready',cls:'ready',progress:100};
    return{label:'Not skimmed',cls:'',progress:0};
  }

  function srRenderFootagePool(){
    var root=document.querySelector('#library');if(!root)return;
    (state.assets||[]).forEach(function(a){a.footageRole=a.footageRole||srDefaultRole(a);a.journeyId=a.journeyId||'';a.sourceKind=a.sourceKind||'Off-stream';a.sourceStreamId=a.sourceStreamId||'';a.durationSeconds=Number(a.durationSeconds)||0;if(a.analysis===undefined)a.analysis=null;});
    var q=(search||'').trim().toLowerCase();
    var role=window.srFootageRoleFilter||'All',journey=window.srFootageJourneyFilter||'All';
    var assets=state.assets.filter(function(a){
      var hit=!q||[a.name,a.kind,a.footageRole,srJourney(a.journeyId)?.title].filter(Boolean).join(' ').toLowerCase().includes(q);
      return hit&&(role==='All'||a.footageRole===role)&&(journey==='All'||(journey==='Unassigned'?!a.journeyId:a.journeyId===journey));
    });
    var journeyOptions='<option value="All">All Journeys</option><option value="Unassigned">Unassigned</option>'+(state.journeys||[]).map(function(j){return '<option value="'+esc(j.id)+'" '+(journey===j.id?'selected':'')+'>'+esc(j.title)+'</option>'}).join('');
    root.innerHTML='<div class="page">'+head('Footage Pool','Everything you can build a story from.','Stream recordings and footage recorded completely off stream live in the same pool. Classify it lightly, link it to a Journey if useful, then skim only the files worth inspecting.','<div class="heading-actions"><button class="primary" onclick="chooseMedia()">＋ Import footage</button></div>')+
      '<div class="footage-toolbar-v9"><select onchange="window.srFootageRoleFilter=this.value;renderLibrary()"><option>All</option>'+SR_FOOTAGE_ROLES.map(function(x){return '<option '+(role===x?'selected':'')+'>'+x+'</option>'}).join('')+'</select><select onchange="window.srFootageJourneyFilter=this.value;renderLibrary()">'+journeyOptions+'</select><div class="spacer"></div><span class="muted">'+assets.length+' files · '+fmtBytes(assets.reduce(function(n,a){return n+(a.size||0)},0))+'</span></div>'+
      '<div class="drop-zone" id="dropZone"><b>Drop footage here</b>Original files stay where they are. AI skim sends extracted audio chunks and a small number of sampled frames only when you explicitly request it.</div>'+
      '<div class="footage-grid-v9">'+(assets.length?assets.map(function(a){
        var src=srAssetSource(a),ai=srAnalysisState(a),j=srJourney(a.journeyId),canAi=isNative()&&a.storage==='path'&&(a.kind==='Video'||a.kind==='Audio');
        return '<article class="footage-card-v9"><div class="footage-top" onclick="openAsset(\''+a.id+'\')"><span class="footage-source">'+esc(src.kind)+'</span><span class="ai-state '+ai.cls+'">'+esc(ai.label)+'</span><span class="media-glyph">'+(a.kind==='Video'?'▶':a.kind==='Audio'?'♪':a.kind==='Image'?'▧':'•')+'</span></div><div class="footage-body-v9"><h4 title="'+esc(a.name)+'">'+esc(a.name)+'</h4><div class="footage-meta-v9"><span>'+esc(a.kind)+'</span><span>'+fmtBytes(a.size)+'</span>'+(a.durationSeconds?'<span>'+fmtElapsed(a.durationSeconds)+'</span>':'')+(j?'<span>'+esc(j.title)+'</span>':'')+'</div><div class="footage-controls-v9"><label>Use as<select onchange="srSetFootageRole(\''+a.id+'\',this.value)">'+SR_FOOTAGE_ROLES.map(function(x){return '<option '+(a.footageRole===x?'selected':'')+'>'+x+'</option>'}).join('')+'</select></label><label>Journey<select onchange="srSetFootageJourney(\''+a.id+'\',this.value)"><option value="">Unassigned</option>'+(state.journeys||[]).map(function(x){return '<option value="'+esc(x.id)+'" '+(a.journeyId===x.id?'selected':'')+'>'+esc(x.title)+'</option>'}).join('')+'</select></label></div>'+(srProgress[a.id]?'<div class="ai-progress-v9" id="sr-ai-progress-'+esc(a.id)+'"><i style="width:'+Math.max(0,Math.min(100,srProgress[a.id].progress||0))+'%"></i></div><div class="ai-copy-v9" id="sr-ai-copy-'+esc(a.id)+'">'+esc(srProgress[a.id].message||'Analysing…')+'</div>':'')+'<div class="footage-actions-v9"><button class="secondary" onclick="openAsset(\''+a.id+'\')">Preview</button>'+(canAi?'<button class="'+(a.analysis?.analyzedAt?'secondary':'primary')+'" onclick="srRunFootageSkim(\''+a.id+'\')">'+(a.analysis?.analyzedAt?'Re-skim':'AI skim')+'</button>':'')+(a.analysis?.analyzedAt?'<button class="secondary" onclick="srOpenSuggestions(\''+a.id+'\')">'+((a.analysis.suggestions||[]).length+(a.analysis.voNeeds||[]).length)+' suggestions</button>':'')+'</div></div></article>';
      }).join(''):'<div class="panel" style="grid-column:1/-1;text-align:center;padding:42px"><h3>No footage here yet.</h3><p class="muted">Import a stream VOD, an off-stream gameplay recording, facecam, B-roll or voiceover.</p><button class="primary" onclick="chooseMedia()">Import footage</button></div>')+'</div></div>';
    setupDropZone();hydrateThumbs(assets);
  }

  function srContextForAsset(a){
    var source=srAssetSource(a),j=srJourney(a.journeyId||source.journeyId),story=j?srJourneyStory(j.id):null;
    return{
      journeyTitle:j?.title||'',
      premise:j?.premise||story?.workshop?.premise||'',
      chapter:j?.chapter||'',
      openThreads:j?.openThreads||[],
      nextRecordingGoal:j?.nextRecordingGoal||'',
      storyBeats:(story?.workshop?.beats||[]).map(function(b){return (b.narrativeRole||b.type||'Beat')+': '+(b.label||'')}).slice(0,30)
    };
  }

  async function srRunFootageSkim(id){
    var a=srAsset(id);if(!a)return;
    if(!isNative()||!window.ctrlhq.ai)return toast('Footage intelligence is available in the installed desktop build.');
    if(a.storage!=='path')return toast('AI skim currently needs a desktop file reference.');
    try{
      if(!srAiStatus.ready){show('settings');renderSettings();toast('Connect Ollama or deliberately configure OpenAI first.');return}
      srProgress[a.id]={progress:1,message:'Starting footage skim…'};renderLibrary();
      var result=await window.ctrlhq.ai.analyze({assetId:a.id,filePath:a.path,context:srContextForAsset(a)});
      a.analysis=result;a.durationSeconds=Number(result.durationSeconds)||a.durationSeconds||0;
      (a.analysis.suggestions||[]).forEach(function(s){s.status=s.status||'New'});
      (a.analysis.voNeeds||[]).forEach(function(s,index){s.id=s.id||('vo-'+a.id+'-'+index);s.status=s.status||'New'});
      delete srProgress[a.id];save(false);renderLibrary();toast('AI skim complete · '+((a.analysis.suggestions||[]).length+(a.analysis.voNeeds||[]).length)+' candidates');if(result.warnings?.length)notify('info','Audio not transcribed',result.warnings.join(' '));
    }catch(e){delete srProgress[a.id];renderLibrary();notify('error','Footage skim failed',e.message||'Unknown error')}
  }

  function srOpenSuggestions(assetId){
    srFocusedAssetId=assetId;
    var a=srAsset(assetId),j=srJourney(a?.journeyId);
    var item=j?srJourneyStory(j.id):null;
    if(!item&&j)item=srCreateJourneyStory(j.id);
    if(!item){
      item=state.items.find(function(i){return i.type==='Video'})||null;
      if(!item){
        item={id:uid('content'),title:'Untitled story',stage:'Planned',type:'Video',platform:['YouTube'],priority:'High',createdAt:new Date().toISOString(),journeyId:a?.journeyId||'',assetIds:[assetId],metrics:{views:0,likes:0,comments:0},workshop:{premise:'',viewerPromise:'',targetLength:'12–18 minutes',style:'Story-driven',voNotes:'',beats:[],aiDecisions:{}}};
        state.items.unshift(item);save(false);
      }
    }
    openVideoWorkshop(item.id);
  }

  function srRelevantAssets(item){
    var journeyId=item.journeyId||'';
    var linked=new Set(item.assetIds||[]);
    var arr=state.assets.filter(function(a){return linked.has(a.id)||(journeyId&&a.journeyId===journeyId)||(!a.journeyId&&(a.kind==='Video'||a.kind==='Audio'))});
    return arr.sort(function(a,b){
      var af=(a.id===srFocusedAssetId)?2:linked.has(a.id)?1:0,bf=(b.id===srFocusedAssetId)?2:linked.has(b.id)?1:0;
      return bf-af||String(b.analysis?.analyzedAt||b.addedAt||'').localeCompare(String(a.analysis?.analyzedAt||a.addedAt||''));
    });
  }

  function srStoryGaps(item){
    var have=new Set((item.workshop?.beats||[]).map(function(b){return b.narrativeRole||b.type}));
    return SR_NARRATIVE_ROLES.map(function(x){return{x:x,ok:have.has(x)}})
  }

  function srBeatRange(b){
    if(b.sourceInSeconds!=null&&b.sourceOutSeconds!=null)return fmtElapsed(b.sourceInSeconds)+'–'+fmtElapsed(b.sourceOutSeconds);
    if(b.start!=null&&b.end!=null)return fmtElapsed(b.start)+'–'+fmtElapsed(b.end);
    return'';
  }

  function srStoryRoomFootage(item){
    var assets=srRelevantAssets(item);
    if(!assets.length)return'<div class="sr-empty">No footage yet. Import recordings from the Footage Pool, including anything recorded off stream.</div>';
    return assets.map(function(a){
      var src=srAssetSource(a),count=(a.analysis?.suggestions||[]).length+(a.analysis?.voNeeds||[]).length;
      return '<article class="sr-footage-card '+(a.id===srFocusedAssetId?'active':'')+'"><h4>'+esc(a.name)+'</h4><div class="sr-footage-meta"><span>'+esc(a.footageRole||srDefaultRole(a))+'</span><span>'+esc(src.kind)+'</span>'+(a.durationSeconds?'<span>'+fmtElapsed(a.durationSeconds)+'</span>':'')+(a.analysis?.analyzedAt?'<span>AI '+count+'</span>':'')+'</div><div class="sr-footage-actions"><button onclick="srPreviewAsset(\''+a.id+'\',0)">Preview</button><button onclick="srAddAssetBeat(\''+a.id+'\',\'A-roll\')">＋ A-roll</button><button onclick="srAddAssetBeat(\''+a.id+'\',\'B-roll\')">＋ B-roll</button>'+(isNative()&&a.storage==='path'&&(a.kind==='Video'||a.kind==='Audio')?'<button onclick="srRunFootageSkim(\''+a.id+'\')">'+(a.analysis?.analyzedAt?'Re-skim':'AI skim')+'</button>':'')+'</div></article>';
    }).join('');
  }

  function srStoryRoomBeats(item){
    var beats=item.workshop?.beats||[];
    if(!beats.length)return'<div class="sr-empty">Your story is empty. Add footage from the left, accept a suggestion, or add a voiceover/context beat.</div>';
    return '<div class="sr-story-list">'+beats.map(function(b,n){
      var asset=srAsset(b.sourceAssetId),source=b.source||asset?.name||'',range=srBeatRange(b);
      var media=b.mediaRole||((b.type==='B-roll')?'B-roll':'A-roll'),nar=b.narrativeRole||((SR_NARRATIVE_ROLES.indexOf(b.type)>=0)?b.type:'Progress');
      return '<article class="sr-beat"><div class="sr-beat-index">'+String(n+1).padStart(2,'0')+'</div><div><select onchange="srBeatField(\''+b.id+'\',\'mediaRole\',this.value)">'+SR_MEDIA_ROLES.map(function(x){return'<option '+(media===x?'selected':'')+'>'+x+'</option>'}).join('')+'</select><select style="margin-top:5px" onchange="srBeatField(\''+b.id+'\',\'narrativeRole\',this.value)">'+SR_NARRATIVE_ROLES.map(function(x){return'<option '+(nar===x?'selected':'')+'>'+x+'</option>'}).join('')+'</select></div><div class="sr-beat-main"><input value="'+esc(b.label||'')+'" placeholder="What happens here?" onchange="srBeatField(\''+b.id+'\',\'label\',this.value)" /><div class="sr-beat-source">'+(source?'<b>'+esc(source)+'</b>':'<span>No source yet</span>')+(range?'<span>'+esc(range)+'</span>':'')+(b.aiGenerated?'<span>AI draft</span>':b.verified?'<span>Verified evidence</span>':'')+'</div><textarea placeholder="'+(media==='Voiceover'?'Voiceover draft / context':'Edit note / why this matters')+'" onchange="srBeatField(\''+b.id+'\',\'script\',this.value)">'+esc(b.script||b.editNotes||'')+'</textarea></div><div class="sr-beat-actions">'+((asset||b.sourceStreamId)?'<button onclick="srPreviewBeat(\''+b.id+'\')">▶</button>':'')+'<button onclick="srMoveBeat(\''+b.id+'\',-1)" '+(n===0?'disabled':'')+'>↑</button><button onclick="srMoveBeat(\''+b.id+'\',1)" '+(n===beats.length-1?'disabled':'')+'>↓</button><button onclick="srRemoveBeat(\''+b.id+'\')">×</button></div></article>';
    }).join('')+'</div>';
  }

  function srSuggestions(item){
    var decisions=item.workshop.aiDecisions||{},rows=[];
    srRelevantAssets(item).forEach(function(a){
      (a.analysis?.suggestions||[]).forEach(function(s){if(decisions[s.id]!=='ignored'&&decisions[s.id]!=='accepted')rows.push({asset:a,s:s,type:'footage'})});
      (a.analysis?.voNeeds||[]).forEach(function(s){if(decisions[s.id]!=='ignored'&&decisions[s.id]!=='accepted')rows.push({asset:a,s:s,type:'vo'})});
    });
    if(!rows.length)return'<div class="sr-empty"><b>No pending suggestions.</b><br><br>AI only produces suggestions after you explicitly skim footage. It never edits the Story Room by itself.</div>';
    return rows.slice(0,30).map(function(row){
      var s=row.s,a=row.asset;
      if(row.type==='vo'){
        return '<article class="sr-suggestion sr-vo-card"><span class="suggestion-tag">Voiceover gap · '+esc(a.name)+'</span><h4>'+esc(s.topic||'Context may be needed')+'</h4><p>'+esc(s.reason||'')+'</p>'+(s.draft?'<blockquote>'+esc(s.draft)+'</blockquote>':'')+'<div class="sr-suggestion-actions"><button class="primary" onclick="srAcceptVo(\''+a.id+'\',\''+s.id+'\')">Add VO beat</button><button onclick="srIgnoreSuggestion(\''+s.id+'\')">Ignore</button></div></article>';
      }
      return '<article class="sr-suggestion"><span class="suggestion-tag">'+esc(s.kind||'Candidate')+' · '+esc(a.name)+'</span><h4>'+esc(s.title||'Useful moment')+'</h4><p>'+esc(s.reason||'')+'</p>'+(s.quote?'<blockquote>'+esc(s.quote)+'</blockquote>':'')+'<div class="sr-footage-meta">'+(s.start!=null?'<span>'+fmtElapsed(s.start)+'–'+fmtElapsed(s.end||s.start)+'</span>':'')+'<span>'+esc(s.role||'')+'</span><span>'+esc(s.confidence||'candidate')+'</span></div><div class="sr-suggestion-actions"><button onclick="srPreviewAsset(\''+a.id+'\','+(Number(s.start)||0)+')">Preview</button><button class="primary" onclick="srAcceptSuggestion(\''+a.id+'\',\''+s.id+'\')">Add to story</button><button onclick="srIgnoreSuggestion(\''+s.id+'\')">Ignore</button></div></article>';
    }).join('');
  }

  function srStoryRoomMarkup(item){
    var w=item.workshop||{},j=srJourney(item.journeyId);
    return '<div class="box large story-room-box" onclick="event.stopPropagation()"><div class="box-header"><div class="story-room-title"><div class="eyebrow">Story Room'+(j?' · '+esc(j.title):'')+'</div><input id="srTitle" value="'+esc(item.title||'')+'" onchange="srUpdateStoryBrief(\'title\',this.value)" /></div><div><span class="pill">'+(w.beats||[]).length+' BEATS</span> <button class="iconbtn" onclick="closeVideoWorkshop()">×</button></div></div><div class="story-room-briefbar"><label class="field"><span>What is this actually about?</span><textarea id="srPremise" onchange="srUpdateStoryBrief(\'premise\',this.value)">'+esc(w.premise||j?.premise||'')+'</textarea></label><label class="field"><span>Viewer promise</span><textarea id="srPromise" onchange="srUpdateStoryBrief(\'viewerPromise\',this.value)">'+esc(w.viewerPromise||'')+'</textarea></label><label class="field"><span>Target length</span><input id="srLength" value="'+esc(w.targetLength||'12–18 minutes')+'" onchange="srUpdateStoryBrief(\'targetLength\',this.value)" /></label></div><div class="story-room-layout"><section class="sr-column"><div class="sr-column-head"><div><div class="eyebrow">Footage Pool</div><h3>What you have</h3></div><button onclick="srStoryImport()">＋</button></div><div class="sr-column-scroll" id="srFootageList">'+srStoryRoomFootage(item)+'</div></section><section class="sr-column"><div class="sr-column-head"><div><div class="eyebrow">Story</div><h3>Build the argument visually</h3></div><span class="pill">'+(w.beats||[]).length+'</span></div><div class="sr-gap-strip">'+srStoryGaps(item).map(function(g){return'<span class="sr-gap '+(g.ok?'ok':'')+'">'+(g.ok?'✓ ':'○ ')+g.x+'</span>'}).join('')+'</div><div class="sr-column-scroll" id="srBeatList">'+srStoryRoomBeats(item)+'</div><div class="sr-story-actions"><button onclick="srAddManualBeat(\'A-roll\')">＋ A-roll</button><button onclick="srAddManualBeat(\'B-roll\')">＋ B-roll</button><button onclick="srAddManualBeat(\'Voiceover\')">＋ Voiceover</button><button onclick="srCopyPaperEdit()">Copy paper edit</button></div></section><section class="sr-column sr-assistant-col"><div class="sr-column-head"><div><div class="eyebrow">Assistant</div><h3>Suggestions, not decisions</h3></div><span class="pill">AI</span></div><div class="sr-column-scroll" id="srSuggestions">'+srSuggestions(item)+'</div></section></div><div class="modal-actions"><span class="muted">AI candidates remain unverified until you choose and review them.</span><div><button class="secondary" onclick="closeVideoWorkshop()">Close</button><button class="primary" onclick="srLaunchEditStudio()">Open Edit Studio →</button><button class="secondary" onclick="srSaveStoryRoom()">Save Story Room</button></div></div></div>';
  }

  function srOpenStoryRoom(id){
    var item=srVideo(id);if(!item)return;
    workshopItemId=id;srNormalize();
    item.workshop=item.workshop||{premise:item.hook||'',viewerPromise:'',targetLength:'12–18 minutes',style:'Story-driven',voNotes:'',beats:[],aiDecisions:{}};
    item.workshop.aiDecisions=item.workshop.aiDecisions||{};
    document.querySelector('#videoWorkshopModal').innerHTML=srStoryRoomMarkup(item);
    document.querySelector('#videoWorkshopModal').classList.add('open');
  }

  function srRefreshStoryRoom(){
    var item=srVideo(workshopItemId);if(!item)return;
    var modal=document.querySelector('#videoWorkshopModal');if(!modal?.classList.contains('open'))return;
    modal.innerHTML=srStoryRoomMarkup(item);
  }

  function srUpdateStoryBrief(field,value){
    var item=srVideo(workshopItemId);if(!item)return;
    if(field==='title')item.title=String(value||'').trim()||item.title;
    else{item.workshop=item.workshop||{};item.workshop[field]=String(value||'')}
    item.updatedAt=new Date().toISOString();save(false);
  }

  function srLaunchEditStudio(){const id=workshopItemId;if(!id)return;srSaveStoryRoom();closeVideoWorkshop();openEditStudio(id)}
  function srSaveStoryRoom(){var item=srVideo(workshopItemId);if(!item)return;item.updatedAt=new Date().toISOString();save(false);renderContent();toast('Story Room saved')}
  function srBeatField(id,key,value){var item=srVideo(workshopItemId),b=item?.workshop?.beats?.find(function(x){return x.id===id});if(!b)return;b[key]=value;save(false)}
  function srMoveBeat(id,dir){var item=srVideo(workshopItemId),beats=item?.workshop?.beats||[],i=beats.findIndex(function(x){return x.id===id}),n=i+Number(dir);if(i<0||n<0||n>=beats.length)return;var tmp=beats[i];beats[i]=beats[n];beats[n]=tmp;save(false);srRefreshStoryRoom()}
  function srRemoveBeat(id){var item=srVideo(workshopItemId);if(!item)return;item.workshop.beats=(item.workshop.beats||[]).filter(function(b){return b.id!==id});save(false);srRefreshStoryRoom()}

  function srAddManualBeat(mediaRole){
    var item=srVideo(workshopItemId);if(!item)return;
    item.workshop.beats.push({id:uid('beat'),mediaRole:mediaRole,narrativeRole:(mediaRole==='Voiceover'?'Setup':'Progress'),type:(mediaRole==='B-roll'?'B-roll':mediaRole==='Voiceover'?'VO':'Progress'),label:mediaRole==='Voiceover'?'Explain what the footage cannot':mediaRole+' beat',script:'',editNotes:'',verified:false});
    save(false);srRefreshStoryRoom();
  }

  function srAddAssetBeat(assetId,mediaRole){
    var item=srVideo(workshopItemId),a=srAsset(assetId);if(!item||!a)return;
    if(item.journeyId&&!a.journeyId)a.journeyId=item.journeyId;
    item.assetIds=[...new Set([...(item.assetIds||[]),a.id])];setItemAssetLinks(item.id,item.assetIds);
    item.workshop.beats.push({id:uid('beat'),mediaRole:mediaRole,narrativeRole:'Progress',type:mediaRole==='B-roll'?'B-roll':'Progress',label:a.name,source:a.name,sourceAssetId:a.id,sourceInSeconds:0,sourceOutSeconds:a.durationSeconds?Math.min(12,a.durationSeconds):12,script:'',editNotes:'',verified:false});
    save(false);srRefreshStoryRoom();
  }

  function srFindSuggestion(assetId,suggestionId){
    var a=srAsset(assetId);if(!a)return null;
    var s=(a.analysis?.suggestions||[]).find(function(x){return x.id===suggestionId});
    if(s)return{kind:'suggestion',asset:a,value:s};
    s=(a.analysis?.voNeeds||[]).find(function(x){return x.id===suggestionId});
    return s?{kind:'vo',asset:a,value:s}:null;
  }

  function srAcceptSuggestion(assetId,suggestionId){
    var item=srVideo(workshopItemId),found=srFindSuggestion(assetId,suggestionId);if(!item||!found)return;
    var s=found.value,a=found.asset;
    var mediaRole=(s.kind==='B-roll'||s.role==='B-roll')?'B-roll':'A-roll';
    item.workshop.beats.push({id:uid('beat'),mediaRole:mediaRole,narrativeRole:SR_NARRATIVE_ROLES.includes(s.role)?s.role:'Progress',type:SR_NARRATIVE_ROLES.includes(s.role)?s.role:(mediaRole==='B-roll'?'B-roll':'Progress'),label:s.title||s.quote||'AI candidate',source:a.name,sourceAssetId:a.id,sourceInSeconds:s.start,sourceOutSeconds:s.end,script:s.quote||'',editNotes:s.reason||'',verified:false,aiGenerated:true,aiSuggestionId:s.id});
    item.workshop.aiDecisions[s.id]='accepted';item.assetIds=[...new Set([...(item.assetIds||[]),a.id])];if(item.journeyId&&!a.journeyId)a.journeyId=item.journeyId;setItemAssetLinks(item.id,item.assetIds);save(false);srRefreshStoryRoom();
  }

  function srAcceptVo(assetId,suggestionId){
    var item=srVideo(workshopItemId),found=srFindSuggestion(assetId,suggestionId);if(!item||!found)return;
    var s=found.value;
    item.workshop.beats.push({id:uid('beat'),mediaRole:'Voiceover',narrativeRole:SR_NARRATIVE_ROLES.includes(s.afterRole)?s.afterRole:'Setup',type:'VO',label:s.topic||'Voiceover context',source:'AI context suggestion',sourceAssetId:assetId,script:s.draft||'',editNotes:s.reason||'',verified:false,aiGenerated:true,aiSuggestionId:s.id});
    item.workshop.aiDecisions[s.id]='accepted';save(false);srRefreshStoryRoom();
  }

  function srIgnoreSuggestion(id){var item=srVideo(workshopItemId);if(!item)return;item.workshop.aiDecisions[id]='ignored';save(false);srRefreshStoryRoom()}

  async function srPreviewAsset(assetId,second){
    try{
      await openAsset(assetId);
      var tries=0,t=setInterval(function(){
        var v=document.querySelector('#assetPreview video,#assetPreview audio');
        if(v&&v.readyState>=1){v.currentTime=Math.max(0,Number(second)||0);clearInterval(t)}
        if(++tries>20)clearInterval(t);
      },100);
    }catch{}
  }

  function srPreviewBeat(id){
    var item=srVideo(workshopItemId),b=item?.workshop?.beats?.find(function(x){return x.id===id});if(!b)return;
    if(b.sourceAssetId)return srPreviewAsset(b.sourceAssetId,b.sourceInSeconds||0);
    if(b.sourceStreamId&&b.sourceEvidenceKey)return openBeatSource(b.sourceStreamId,b.sourceEvidenceKey);
  }

  async function srStoryImport(){
    var item=srVideo(workshopItemId);if(!item)return;
    await srImportFootageForJourney(item.journeyId||'',true);
    srRefreshStoryRoom();
  }

  function srCopyPaperEdit(){
    var item=srVideo(workshopItemId);if(!item)return;
    var w=item.workshop||{},lines=[item.title,'','Premise: '+(w.premise||''),'Viewer promise: '+(w.viewerPromise||''),'Target: '+(w.targetLength||''),''];
    (w.beats||[]).forEach(function(b,n){
      lines.push(String(n+1).padStart(2,'0')+'. '+(b.narrativeRole||b.type||'Beat')+' · '+(b.mediaRole||'A-roll')+' — '+(b.label||'(untitled)'));
      if(b.source)lines.push('Source: '+b.source);
      if(b.sourceInSeconds!=null&&b.sourceOutSeconds!=null)lines.push('Range: '+fmtElapsed(b.sourceInSeconds)+'–'+fmtElapsed(b.sourceOutSeconds));
      if(b.script)lines.push((b.mediaRole==='Voiceover'?'VO: ':'Audio/script: ')+b.script);
      if(b.editNotes)lines.push('Edit: '+b.editNotes);
      if(b.aiGenerated)lines.push('Origin: AI suggestion — verify before factual use');
      lines.push('');
    });
    navigator.clipboard?.writeText(lines.join('\n')).then(function(){toast('Paper edit copied')}).catch(function(){toast('Could not copy paper edit')});
  }

  async function srLoadAiStatus(){
    if(!isNative()||!window.ctrlhq.ai)return;
    try{srAiStatus=await window.ctrlhq.ai.status()}catch(e){srAiStatus={provider:'ollama',ready:false,error:e.message,models:[]}}
  }
  async function srSetProvider(provider){
    if(!window.ctrlhq?.ai?.localConfigure)return;
    try{
      await window.ctrlhq.ai.localConfigure({provider});
      await srLoadAiStatus();renderSettings();
      toast(provider==='ollama'?'Local Ollama mode enabled — no paid API fallback':'OpenAI selected — paid API usage may apply');
    }catch(e){toast(e.message)}
  }
  async function srSetLocalModel(field,value){
    if(!['textModel','visionModel'].includes(field))return;
    try{await window.ctrlhq.ai.localConfigure({[field]:value});await srLoadAiStatus();renderSettings();toast('Local model preference saved')}
    catch(e){toast(e.message||'Could not select model')}
  }
  async function srSetWhisperPath(kind){
    try{
      const chosen=await window.ctrlhq.ai.localBrowse(kind);
      if(!chosen)return;
      await window.ctrlhq.ai.localConfigure({[kind==='cli'?'whisperCli':'whisperModel']:chosen});
      await srLoadAiStatus();renderSettings();
      toast('Offline transcription file selected');
    }catch(e){toast(e.message||'Could not select Whisper file')}
  }
  async function srRefreshLocalModels(){
    await srLoadAiStatus();renderSettings();
    toast(srAiStatus.connected?'Ollama connected: '+(srAiStatus.models||[]).length+' local models':'Ollama unavailable — start the Ollama desktop app');
  }
  async function srConfigureAI(){
    if(!isNative()||!window.ctrlhq.ai)return toast('Configure AI from the desktop app.');
    const input=document.querySelector('#srApiKey'),value=input?.value.trim()||'';
    if(!value)return toast('Enter the OpenAI API key to enable the optional paid provider.');
    try{
      await window.ctrlhq.ai.configure(value);if(input)input.value='';
      await srLoadAiStatus();renderSettings();toast('OpenAI key saved, but local Ollama remains the default unless you switch providers.');
    }catch(e){notify('error','Could not validate OpenAI key',e.message||'Check the key.')}
  }
  async function srDisconnectAI(){
    if(!window.ctrlhq?.ai)return;
    try{await window.ctrlhq.ai.configure('');await srLoadAiStatus();renderSettings();toast('OpenAI key removed')}
    catch(e){toast(e.message)}
  }
  function srInjectAiSettings(){
    const page=document.querySelector('#settings .page');
    if(!page||document.querySelector('#srAiSettings'))return;
    const panel=document.createElement('article');panel.className='panel settings-section ai-settings-v9';panel.id='srAiSettings';
    const local=srAiStatus.provider!=='openai',connected=!!srAiStatus.connected;
    const models=Array.isArray(srAiStatus.models)?srAiStatus.models:[];
    const optionList=(kind)=>{
      const list=kind==='vision'?models.filter(m=>m.vision):models;
      const selected=kind==='vision'?srAiStatus.visionModel:srAiStatus.textModel;
      return '<option value="">'+(list.length?'Automatic':'No installed models found')+'</option>'+
        list.map(m=>'<option value="'+esc(m.name)+'" '+(m.name===selected?'selected':'')+'>'+esc(m.name)+(m.vision?' · vision':'')+'</option>').join('');
    };
    const modelPanel='<div class="ai-local-row"><label class="field"><span>Text / story model</span><select onchange="srSetLocalModel(\'textModel\',this.value)">'+optionList('text')+'</select></label>'+
      '<label class="field"><span>Visual reference / frame model</span><select onchange="srSetLocalModel(\'visionModel\',this.value)">'+optionList('vision')+'</select></label></div>'+
      '<div class="review-copy">Recommended for a 12 GB GPU: <code>qwen3:8b</code> for text and <code>qwen3-vl:8b</code> for images. A lighter vision alternative is <code>gemma3:4b</code>. Install only the models you want:</div>'+
      '<div class="ai-command"><code>ollama pull qwen3:8b</code><button class="ghost" onclick="GenUI.copy">Copy</button></div>';
    // Buttons use the app clipboard helper rather than any remote action.
    const commands='<div class="ai-models"><code>ollama pull qwen3:8b</code><code>ollama pull qwen3-vl:8b</code><code>ollama pull gemma3:4b</code></div>';
    const whisper='<div class="ai-local-row"><div class="field"><span>Local whisper.cpp executable</span><div class="ai-path-line"><input readonly value="'+esc(srAiStatus.whisperCli||'')+'" placeholder="Optional: whisper-cli.exe"/><button class="secondary" onclick="srSetWhisperPath(\'cli\')">Browse</button></div></div>'+
      '<div class="field"><span>Local Whisper model (.bin)</span><div class="ai-path-line"><input readonly value="'+esc(srAiStatus.whisperModel||'')+'" placeholder="Optional: ggml-base.en.bin"/><button class="secondary" onclick="srSetWhisperPath(\'model\')">Browse</button></div></div></div>'+
      '<p class="review-copy">Speech-to-text is a separate offline component. '+(srAiStatus.whisper?.ready?'Local transcription is configured.':esc(srAiStatus.whisper?.reason||'Whisper is not configured.'))+
      ' Without it, visual skimming still works, but spoken-line search is unavailable. No cloud transcription is used in Ollama mode.</p>';
    const providerRow='<div class="ai-provider-buttons"><button class="'+(local?'primary':'secondary')+'" onclick="srSetProvider(\'ollama\')">Ollama · Local / no API charges</button>'+
      '<button class="'+(!local?'primary':'secondary')+'" onclick="srSetProvider(\'openai\')">OpenAI · Optional paid API</button></div>';
    const localView='<div class="ai-provider-status"><strong>'+(connected?'Ollama connected':'Ollama not reachable')+'</strong>'+
      ' <span>'+esc(connected?(models.length+' installed models · '+(srAiStatus.visionReady?'vision ready':'no vision model')):(srAiStatus.error||'Start the Ollama app or run ollama serve.'))+'</span>'+
      ' <button class="secondary" onclick="srRefreshLocalModels()">Refresh models</button></div>'+
      '<p class="review-copy">All local requests go to <code>http://127.0.0.1:11434</code>. Cloud-routed Ollama models are excluded. No files, frames, prompts or transcripts are sent to OpenAI in this mode.</p>'+
      '<div class="ai-local-row"><label class="field"><span>Text / story model</span><select onchange="srSetLocalModel(\'textModel\',this.value)">'+optionList('text')+'</select></label>'+
      '<label class="field"><span>Vision / frame model</span><select onchange="srSetLocalModel(\'visionModel\',this.value)">'+optionList('vision')+'</select></label></div>'+
      '<div class="ai-models"><span>Install models from PowerShell:</span><code>ollama pull qwen3:8b</code><code>ollama pull qwen3-vl:8b</code><code>ollama pull gemma3:4b</code></div>'+
      '<div class="divider"></div><strong>Optional: free offline transcription with whisper.cpp</strong>'+whisper;
    const cloudView='<div class="review-copy"><b>Paid API mode is active.</b> Transcriptions, creative briefs, sampled reference frames and footage intelligence use your OpenAI API account and may incur charges.</div>'+
      '<div class="api-key-row"><input id="srApiKey" type="password" autocomplete="off" placeholder="OpenAI API key" />'+
      '<button class="primary" onclick="srConfigureAI()">Save key</button>'+(srAiStatus.configured?'<button class="ghost" onclick="srDisconnectAI()">Remove key</button>':'')+'</div>'+
      '<div class="ai-models"><span>Text / vision: gpt-4.1-mini</span><span>Transcription: gpt-4o-transcribe-diarize</span></div>';
    panel.innerHTML='<div class="panel-top"><div><div class="eyebrow">AI provider</div><h3>Local AI by default. No token bills.</h3></div>'+
      '<span class="pill '+(srAiStatus.ready?'good':'')+'">'+(srAiStatus.ready?'READY':'SETUP NEEDED')+'</span></div>'+
      '<p class="review-copy">Choose how MATHAN HQ runs its creative director, footage analysis and editing assistant. AI suggestions always require your approval.</p>'+
      providerRow+(local?localView:cloudView)+
      '<div class="privacy-note"><b>Privacy:</b> Ollama mode makes requests only to your local Ollama server and never silently switches to a paid service. Local model inference consumes computer resources and electricity. Whisper is an optional separate dependency.</div>';
    const update=document.querySelector('#updateSettingsPanel');
    if(update)update.insertAdjacentElement('afterend',panel);else page.prepend(panel);
  }

  function srWrapSettings(){
    var base=renderSettings;
    renderSettings=function(){base();setTimeout(srInjectAiSettings,0)};
  }

  function srPatchTarkovTemplate(){
    var base=createTarkovJourney;
    createTarkovJourney=function(){
      base();
      var j=(state.journeys||[]).find(function(x){return x.template==='tarkov-20h'&&x.status==='Active'});
      if(j){
        j.chapter=j.chapter||'Baseline: returning player, little current map knowledge, survival still inconsistent.';
        j.openThreads=(j.openThreads&&j.openThreads.length)?j.openThreads:['Can I stop getting lost?','Can I survive a real fight?','Will the game ever start feeling deliberate instead of panicked?'];
        j.nextRecordingGoal=j.nextRecordingGoal||j.nextMission||'Record a baseline solo raid and capture why every death or extract happened.';
        save(false);renderJourneys();
      }
    };
  }

  function srAttachRecordingWrapper(){
    var base=attachStoryRecording;
    attachStoryRecording=function(assetId){
      base(assetId);
      var s=storyStream?.(),a=srAsset(assetId);
      if(s&&a){a.sourceKind='Stream';a.sourceStreamId=s.id;a.journeyId=a.journeyId||s.journeyId||'';a.footageRole=a.footageRole||'Gameplay';save(false)}
    };
  }

  function srSetup(){
    srNormalize();srInjectJourneyFields();
    openJourneyEditor=srOpenJourneyEditor;saveJourneyEditor=srSaveJourneyEditor;renderJourneys=srRenderJourneys;journeyHomeMarkup=srJourneyHome;
    renderLibrary=srRenderFootagePool;openVideoWorkshop=srOpenStoryRoom;
    window.srOpenJourneyStory=srOpenJourneyStory;window.srImportFootageForJourney=srImportFootageForJourney;window.srPlanJourneyStream=srPlanJourneyStream;
    window.srSetFootageRole=srSetFootageRole;window.srSetFootageJourney=srSetFootageJourney;window.srSetFootageSource=srSetFootageSource;window.srRunFootageSkim=srRunFootageSkim;window.srOpenSuggestions=srOpenSuggestions;
    window.srUpdateStoryBrief=srUpdateStoryBrief;window.srSaveStoryRoom=srSaveStoryRoom;window.srBeatField=srBeatField;window.srMoveBeat=srMoveBeat;window.srRemoveBeat=srRemoveBeat;window.srAddManualBeat=srAddManualBeat;window.srAddAssetBeat=srAddAssetBeat;window.srAcceptSuggestion=srAcceptSuggestion;window.srAcceptVo=srAcceptVo;window.srIgnoreSuggestion=srIgnoreSuggestion;window.srPreviewAsset=srPreviewAsset;window.srPreviewBeat=srPreviewBeat;window.srStoryImport=srStoryImport;window.srCopyPaperEdit=srCopyPaperEdit;window.srConfigureAI=srConfigureAI;window.srDisconnectAI=srDisconnectAI;window.srSetProvider=srSetProvider;window.srSetLocalModel=srSetLocalModel;window.srSetWhisperPath=srSetWhisperPath;window.srRefreshLocalModels=srRefreshLocalModels;
    srWrapSettings();srPatchTarkovTemplate();if(typeof attachStoryRecording==='function')srAttachRecordingWrapper();
    if(isNative()&&window.ctrlhq.ai?.onEvent){
      window.ctrlhq.ai.onEvent(function(ev){
        if(!ev?.assetId)return;
        if(ev.phase==='done'||ev.phase==='error')delete srProgress[ev.assetId];else srProgress[ev.assetId]={progress:Number(ev.progress)||0,message:ev.message||'Analysing…'};
        var bar=document.querySelector('#sr-ai-progress-'+CSS.escape(ev.assetId)+' i'),copy=document.querySelector('#sr-ai-copy-'+CSS.escape(ev.assetId));if(bar)bar.style.width=(Number(ev.progress)||0)+'%';if(copy)copy.textContent=ev.message||'Analysing…';
      });
    }
    srLoadAiStatus().then(function(){if(currentView==='settings')renderSettings()});
    save(false);renderAll();
  }

  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',srSetup,{once:true});
  else setTimeout(srSetup,0);
})();