'use strict';
/* Media-intelligence layer for the MATHAN HQ editing workspace.
   Only explicitly selected local files are sampled. AI never edits the timeline. */
const fs=require('node:fs');
const path=require('node:path');
const {randomUUID}=require('node:crypto');

function createEditorIntelligence(deps){
  const {openAIJson,responseOutputText,parseModelJson,runProcess,ffmpegBinary,probeMediaFile,analysisFolder,requireOpenAIKey,sendAiEvent,modelJson,aiPreferences,ensureVisionProvider}=deps;
  const model=typeof aiPreferences==='function'?(aiPreferences().provider==='ollama'?'Ollama local':'gpt-4.1-mini'):'gpt-4.1-mini';
  const clean=(value,limit=300)=>String(value||'').slice(0,limit);
  const bounded=(value,min,max)=>Math.max(min,Math.min(max,Number(value)||0));
  function validateSource(filePath){
    const p=String(filePath||'');
    if(!p||!fs.existsSync(p)||!fs.statSync(p).isFile())throw new Error('Choose an accessible local video file.');
    return p;
  }
  async function jsonIdea(text,frames=[]){
    const prompt=clean(text,30000)+'\nReply with one JSON object only, no code fences.';
    if(typeof modelJson==='function'){
      const images=[];
      for(const f of frames)images.push((await fs.promises.readFile(f.file)).toString('base64'));
      return modelJson(prompt,images);
    }
    requireOpenAIKey();
    const content=[{type:'input_text',text:prompt}];
    for(const f of frames)content.push({type:'input_image',
      image_url:'data:image/jpeg;base64,'+(await fs.promises.readFile(f.file)).toString('base64'),detail:'low'});
    const data=await openAIJson('https://api.openai.com/v1/responses',{
      method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({model,input:[{role:'user',content}],max_output_tokens:3500,text:{format:{type:'json_object'}}})
    });
    const result=parseModelJson(responseOutputText(data),null);
    if(!result||typeof result!=='object'||Array.isArray(result))throw new Error('AI returned invalid JSON; no project data changed.');
    return result;
  }
  async function framesAt(filePath,assetId,seconds,prefix,onProgress){
    validateSource(filePath);
    const dir=path.join(analysisFolder(assetId),'editor-frames');
    fs.mkdirSync(dir,{recursive:true});
    const result=[];
    for(let i=0;i<seconds.length;i++){
      const timestamp=Math.max(0,Number(seconds[i])||0);
      const file=path.join(dir,prefix+'-'+String(i).padStart(3,'0')+'.jpg');
      await runProcess(ffmpegBinary(),['-y','-hide_banner','-loglevel','error','-ss',String(timestamp),'-i',filePath,'-frames:v','1','-vf','scale=512:-2','-q:v','6',file],{timeoutMs:120000});
      if(fs.existsSync(file))result.push({file,second:timestamp,index:i});
      if(typeof onProgress==='function')onProgress(i+1,seconds.length);
    }
    return result;
  }
  function evenlySpaced(duration,n,start=0,end=duration){
    const length=Math.max(0,end-start);
    return Array.from({length:n},(_,i)=>bounded(start+length*((i+.5)/n),0,Math.max(0,duration-.1)));
  }
  async function detectCutRhythm(filePath,durationSeconds){
    const sampledSeconds=Math.min(Math.max(0,durationSeconds),180);
    if(sampledSeconds<15)return{sampleSeconds:sampledSeconds,estimatedCuts:0,approxSecondsPerCut:null};
    try{
      const {stderr}=await runProcess(ffmpegBinary(),[
        '-hide_banner','-loglevel','info','-ss','0','-t',String(sampledSeconds),'-i',filePath,
        '-an','-vf',"scale=320:-2,select='gt(scene,0.39)',showinfo",'-f','null','-'
      ],{timeoutMs:300000});
      const stamps=[...stderr.matchAll(/pts_time:([0-9.]+)/g)].map(x=>Number(x[1])).filter(Number.isFinite);
      return{sampleSeconds:sampledSeconds,estimatedCuts:stamps.length,approxSecondsPerCut:stamps.length?Number((sampledSeconds/stamps.length).toFixed(1)):null};
    }catch(e){return{sampleSeconds:sampledSeconds,estimatedCuts:null,approxSecondsPerCut:null,warning:clean(e.message,90)}}
  }
  async function analyzeReference(input={}){
    const filePath=validateSource(input.filePath);
    const assetId=clean(input.assetId,100).replace(/[^a-zA-Z0-9_-]/g,'_')||'reference';
    if(typeof ensureVisionProvider==='function')await ensureVisionProvider();
    const meta=await probeMediaFile(filePath);
    if(!meta.hasVideo)throw new Error('Style reference must be a video file.');
    sendAiEvent({assetId,phase:'reference',progress:12,message:'Sampling visual style and estimating cut rhythm…'});
    const [frames,cutRhythm]=await Promise.all([
      framesAt(filePath,assetId,evenlySpaced(meta.durationSeconds,10),'reference'),detectCutRhythm(filePath,meta.durationSeconds)
    ]);
    if(!frames.length)throw new Error('No readable frames were extracted from the reference.');
    sendAiEvent({assetId,phase:'reference',progress:65,message:'Extracting stylistic guidance…'});
    const result=await jsonIdea(
      'Study only the sampled frames from a STYLE REFERENCE (not a transcript or full video). '+
      'The reference supplied by the creator is: '+clean(input.title,200)+'. Creator notes: '+clean(input.notes,1500)+
      '. Cut cadence was estimated from only the first '+cutRhythm.sampleSeconds+' seconds: '+JSON.stringify(cutRhythm)+
      '. Do not claim to know spoken jokes, plot, exact editing sequence, soundtrack or frame-to-frame action. '+
      'Describe reusable *abstract* editing choices without copying dialogue or a creator\'s unique assets. '+
      'Return JSON {"styleLabel":"...","visualLanguage":["..."],"rhythm":"...","humorApproach":"...","openingApproach":"...","brollGuidance":["..."],"editingRules":["..."],"cautions":["..."],"sourceLimitations":"..."}',
      frames
    );
    sendAiEvent({assetId,phase:'reference',progress:100,message:'Style reference analysed.'});
    return{...result,analyzedAt:new Date().toISOString(),sampledFrames:frames.length,cutRhythm,
      evidenceLevel:'Sampled frames + limited cut detection. No full-video viewing or automatic audio analysis.',model};
  }
  async function deepScan(input={}){
    const filePath=validateSource(input.filePath);
    const assetId=clean(input.assetId,100).replace(/[^a-zA-Z0-9_-]/g,'_')||'footage';
    const update=(phase,progress,message)=>sendAiEvent({assetId,operation:'editor-scan',phase,progress,message});
    update('prepare',2,'Checking local AI provider and video file…');
    if(typeof ensureVisionProvider==='function')await ensureVisionProvider();
    const meta=await probeMediaFile(filePath);
    if(!meta.hasVideo)throw new Error('Detailed visual skim requires video footage.');
    const count=input.detail==='detailed'?48:16;
    const seconds=evenlySpaced(meta.durationSeconds,count);
    update('prepare',8,'Reading '+count+' frames from the video…');
    const frames=await framesAt(filePath,assetId,seconds,'deep',(done,total)=>{
      update('frames',Math.round(8+done/Math.max(1,total)*46),
        'Extracting frames '+done+'/'+total+'…');
    });
    if(!frames.length)throw new Error('FFmpeg could not extract video frames. Check that the source file plays correctly.');
    const suggestions=[];
    // Smaller batches keep local multimodal model VRAM peaks manageable during gaming/streaming.
    const batchSize=typeof aiPreferences==='function'&&aiPreferences()?.provider==='ollama'?4:8;
    const total=Math.ceil(frames.length/batchSize);
    for(let b=0;b<total;b++){
      const slice=frames.slice(b*batchSize,(b+1)*batchSize);
      if(!slice.length)continue;
      update('vision',Math.round(55+(b/Math.max(1,total))*40),
        'Asking vision model about image group '+(b+1)+'/'+total+'…');
      const answer=await jsonIdea(
        'These are '+slice.length+' sparse still frames from different moments in a recording. They are NOT continuous video. '+
        'Video project goal: '+clean(input.goal,1500)+'. Story context: '+clean(input.context,2500)+
        '. Suggest footage that could be worth PREVIEWING for the project (A-roll/B-roll/setups/transitions). '+
        'Do not claim a kill, extraction, line of dialogue or sequence of motion from a still. '+
        'Frames are numbered 0-'+(slice.length-1)+' and their timestamp seconds are '+JSON.stringify(slice.map((f,i)=>({frameIndex:i,seconds:f.second})))+'. '+
        'Return JSON {"suggestions":[{"frameIndex":0,"role":"A-roll|B-roll","title":"...","reason":"...","confidence":"low|medium|high"}]} with at most 6 suggestions from these frames.',
        slice
      );
      update('vision',Math.round(55+((b+1)/Math.max(1,total))*40),
        'Reviewed '+(b+1)+'/'+total+' frame groups');
      for(const s of Array.isArray(answer.suggestions)?answer.suggestions:[]){
        const ix=Number(s.frameIndex);if(!Number.isInteger(ix)||ix<0||ix>=slice.length)continue;
        const anchor=slice[ix].second;
        suggestions.push({
          id:'deep-'+randomUUID(),source:'Detailed visual skim',kind:s.role==='A-roll'?'A-roll':'B-roll',
          role:s.role==='A-roll'?'A-roll':'B-roll',title:clean(s.title,140),reason:clean(s.reason,400),
          start:Math.max(0,Math.floor(anchor-5)),end:Math.min(meta.durationSeconds,Math.ceil(anchor+7)),
          anchorSeconds:anchor,confidence:clean(s.confidence,12)||'low',verified:false
        });
      }
    }
    const result={version:1,assetId,detail:input.detail==='detailed'?'detailed':'quick',analyzedAt:new Date().toISOString(),
      durationSeconds:meta.durationSeconds,framesInspected:frames.length,suggestions:suggestions.slice(0,32),
      coverageNote:'Sparse time-distributed frames, NOT exhaustive video viewing. Clip ranges are review windows, not detected boundaries.'};
    const filename=path.join(analysisFolder(assetId),'deep-scan.json');
    await fs.promises.writeFile(filename,JSON.stringify(result,null,2),'utf8');
    update('done',100,'Visual skim completed: '+result.suggestions.length+' candidate'+(result.suggestions.length===1?'':'s')+' found.');
    return result;
  }
  async function creativeBrief(input={}){
    const project=input.project&&typeof input.project==='object'?input.project:{};
    const references=(Array.isArray(input.references)?input.references:[]).slice(0,6).map(r=>({
      title:clean(r.title,130),notes:clean(r.notes,700),url:r.url?clean(r.url,350):'',
      style:r.style?{styleLabel:r.style.styleLabel,visualLanguage:r.style.visualLanguage,rhythm:r.style.rhythm,
        openingApproach:r.style.openingApproach,brollGuidance:r.style.brollGuidance,editingRules:r.style.editingRules,
        sourceLimitations:r.style.sourceLimitations}:null,
      evidence:r.style?'analysed sampled local footage':'manual notes/link only, not watched'
    }));
    const brief=await jsonIdea(
      'Act as an experienced narrative editor, not a generic video idea generator. Design a COHERENT, practical creative direction for a future video. '+
      'Use references for transferable edit grammar, pacing and mood, never imitate specific jokes, lines, exact shots or unique visual assets. '+
      'Do not claim any gameplay event occurred unless the supplied evidence confirms it. Distinguish desired payoff from footage we already possess. '+
      'Prioritise 1 strong concept, a defensible audience promise, escalation and payoff; supply alternate only when meaningfully different. '+
      'RETURN JSON {"workingTitle":"...","logline":"...","audiencePromise":"...","centralQuestion":"...","opening":"...","tone":"...","targetMinutes":12,'+
      '"inspirationsUsed":[{"title":"...","influence":"...","limitation":"..."}],'+
      '"acts":[{"title":"...","purpose":"...","beats":["..."],"targetSeconds":140,"pacing":"...","evidenceNeeded":["..."]}],'+
      '"pacingRules":["..."],"brollBrief":["..."],"voiceoverPrompts":["..."],"pickupShots":["..."],"risks":["..."],"alternativeAngle":"..."}.'+
      '\nPROJECT '+JSON.stringify({title:clean(project.title,160),premise:clean(project.premise,1500),promise:clean(project.promise,800),
        journey:clean(project.journey,1200),currentChapter:clean(project.chapter,500),threads:project.threads,
        target:clean(project.target,100),creativeDirection:project.creativeDirection||{},existingBeats:(project.beats||[]).slice(0,35),availableFootage:(project.footage||[]).slice(0,80)})+
      '\nREFERENCES '+JSON.stringify(references)
    );
    if(!Array.isArray(brief.acts)||!brief.acts.length)throw new Error('AI response did not include a workable story structure.');
    return{...brief,createdAt:new Date().toISOString(),model,reviewRequired:true};
  }
  async function rankCandidates(input={}){
    const entries=(Array.isArray(input.candidates)?input.candidates:[]).slice(0,110)
      .filter(x=>x&&typeof x.id==='string').map(x=>({id:clean(x.id,130),asset:clean(x.asset,120),
        title:clean(x.title,180),text:clean(x.text,340),role:clean(x.role,40),
        start:Number.isFinite(Number(x.start))?Number(x.start):null,end:Number.isFinite(Number(x.end))?Number(x.end):null,
        source:clean(x.source,80)}));
    if(!entries.length)return{matches:[],reason:'No indexed candidates. Skim footage first.'};
    const known=new Set(entries.map(x=>x.id));
    const prompt='You are an AI assistant in a professional video paper-edit workflow. Find ONLY candidate IDs present in the supplied index. '+
      'The creator is searching for: '+clean(input.query,1500)+'. Video premise/creative direction: '+clean(input.brief,3500)+
      '. Match and rank footage that can advance a narrative purpose. Consider structure, emotional contrast, B-roll coverage, and VO adjacency. '+
      'Do not invent clips, timestamps, speech, gameplay or source details. Suggest only what an editor should PREVIEW. '+
      'Return JSON {"matches":[{"id":"candidate ID","score":80,"role":"Hook|Setup|Failure|Progress|Turning point|Payoff|Conclusion|B-roll","why":"...","placement":"...","pacing":"..."}]}. Maximum 20.'+
      '\nCANDIDATE INDEX '+JSON.stringify(entries);
    const result=await jsonIdea(prompt);
    const matches=(Array.isArray(result.matches)?result.matches:[]).filter(m=>known.has(m.id))
      .map(m=>({id:m.id,score:bounded(m.score,0,100),role:clean(m.role,60),why:clean(m.why,400),placement:clean(m.placement,200),pacing:clean(m.pacing,280)}))
      .sort((a,b)=>b.score-a.score).slice(0,20);
    return{matches,analyzedCandidates:entries.length,reviewRequired:true,model};
  }
  async function planAssembly(input={}){
    const entries=(Array.isArray(input.candidates)?input.candidates:[])
      .filter(x=>x&&typeof x.id==='string'&&x.id&&typeof x.assetId==='string'&&x.assetId)
      .map(x=>({id:clean(x.id,140),assetId:clean(x.assetId,140),asset:clean(x.asset,110),
        title:clean(x.title,165),description:clean(x.text||x.reason||x.why,250),
        role:clean(x.role,45),start:Number(x.start),end:Number(x.end)}))
      .filter(x=>Number.isFinite(x.start)&&Number.isFinite(x.end)&&x.end>x.start);
    if(!entries.length)throw new Error('No indexed footage candidates available to assemble.');
    if(entries.length>600)throw new Error('More than 600 clips are indexed; narrow the footage pool before creating one draft.');
    const ids=new Set();
    for(const x of entries){
      if(ids.has(x.id))throw new Error('Duplicate candidate IDs: refresh footage indexes before auto-assembly.');
      ids.add(x.id);
    }
    const orderedStages=['Hook','Setup','Complication','Escalation','Payoff','Outro'];
    const stageIndex=s=>Math.max(0,orderedStages.indexOf(s));
    const result=[];
    const batches=[];
    const batchSize=24;
    for(let i=0;i<entries.length;i+=batchSize)batches.push(entries.slice(i,i+batchSize));
    for(let i=0;i<batches.length;i++){
      sendAiEvent({operation:'auto-assembly',phase:'plan',progress:Math.round(i/batches.length*88),
        message:'Structuring discovered clips with AI: group '+(i+1)+'/'+batches.length+'…'});
      const batch=batches[i];
      const answer=await jsonIdea(
        'You are a narrative film editor drafting a PAPER EDIT from real indexed moments. '+
        'Every supplied clip must remain in the edit. Choose each clip\'s most logical story stage and position. '+
        'Stages MUST be one of Hook, Setup, Complication, Escalation, Payoff, Outro. '+
        'Return ONLY JSON {"placements":[{"id":"supplied exact ID","stage":"Setup","position":35,"reason":"short edit purpose"}]}. '+
        'Include every supplied clip ID exactly once, and use position 0-100 within its story stage. '+
        'Do not invent events, audio, visual content or clip IDs. Use only the given descriptions and the creative brief. '+
        'Prefer a strong opening, context before complications, escalation and payoff, and vary the tempo. '+
        'You may use the same stage for multiple moments. No deletions. '+
        'VIDEO CONCEPT '+clean(input.brief,4200)+
        '. JOURNEY CONTEXT '+clean(input.journey,1200)+
        '. CLIPS '+JSON.stringify(batch)
      );
      const allowed=new Set(batch.map(x=>x.id)),seen=new Set();
      for(const item of Array.isArray(answer.placements)?answer.placements:[]){
        if(!item||!allowed.has(item.id)||seen.has(item.id))continue;
        seen.add(item.id);
        const stage=orderedStages.includes(item.stage)?item.stage:'Complication';
        result.push({id:item.id,stage,position:bounded(item.position,0,100),
          reason:clean(item.reason,190)});
      }
      if(!seen.size)throw new Error('The AI model returned no usable story placements for group '+(i+1)+'. Select a stronger instruction-tuned text model in Settings and try again. No edit has been changed.');
      // Ollama may omit a few IDs. Include them without making up a clip.
      for(const item of batch)if(!seen.has(item.id))result.push({
        id:item.id,stage:'Complication',position:50,
        reason:'Placement not returned by AI; included for complete footage coverage.'
      });
    }
    const byId=new Map(entries.map(e=>[e.id,e]));
    const arranged=result.sort((a,b)=>stageIndex(a.stage)-stageIndex(b.stage)||
      a.position-b.position||
      (byId.get(a.id)?.start||0)-(byId.get(b.id)?.start||0));
    sendAiEvent({operation:'auto-assembly',phase:'done',progress:100,
      message:'Planned an order for all '+arranged.length+' found clips.'});
    return{order:arranged.map(p=>p.id),
      annotations:Object.fromEntries(arranged.map(p=>[p.id,{stage:p.stage,reason:p.reason}])),
      clipCount:arranged.length,approach:'Chronological escalation across AI-assigned narrative stages',
      requiresReview:true};
  }
  async function critiqueTimeline(input={}){
    const clips=(Array.isArray(input.clips)?input.clips:[]).slice(0,170)
      .map(c=>({id:clean(c.id,100),track:clean(c.track,10),timelineStart:bounded(c.timelineStart,0,100000),
        seconds:bounded(c.duration,0,60000),label:clean(c.label,150),
        narrativeRole:clean(c.role,40),verified:!!c.verified,notes:clean(c.notes,150)}))
      .filter(c=>c.id&&c.seconds>0);
    if(!clips.length)return{verdict:'The timeline is empty.',notes:[],gaps:['Add a hook and at least one piece of evidence before requesting feedback.']};
    const known=new Set(clips.map(c=>c.id));
    const answer=await jsonIdea('You are reviewing an EDIT DECISION LIST for pacing and narrative structure. This is NOT the rendered film. '+
      'Use only the listed clips, their ordered positions, duration and creator labels. '+
      'Do not invent what happens on-screen, what is said, or which soundtrack plays. '+
      'Aim for a strong hook, clear goal, varied rhythm, escalation and payoff. '+
      'Be candid and specific; especially call out overly long similar beats, missing explanations and abrupt jumps. '+
      'Return JSON {"verdict":"...","notes":[{"clipId":"existing id","severity":"high|medium|low","issue":"...","action":"...","pacing":"..."}],'+
      '"gaps":["..."],"pickupActions":["..."],"strengths":["..."]}. At most 14 notes.'+
      '\nBRIEF '+clean(input.brief,2500)+'\nACTUAL EDIT CLIPS '+JSON.stringify(clips));
    return{verdict:clean(answer.verdict,1000),
      notes:(Array.isArray(answer.notes)?answer.notes:[]).filter(n=>known.has(n.clipId)).slice(0,14).map(n=>({
        clipId:n.clipId,severity:clean(n.severity,10),issue:clean(n.issue,330),
        action:clean(n.action,500),pacing:clean(n.pacing,260)
      })),
      gaps:(Array.isArray(answer.gaps)?answer.gaps:[]).slice(0,12).map(x=>clean(x,360)),
      pickupActions:(Array.isArray(answer.pickupActions)?answer.pickupActions:[]).slice(0,10).map(x=>clean(x,360)),
      strengths:(Array.isArray(answer.strengths)?answer.strengths:[]).slice(0,10).map(x=>clean(x,360)),
      analyzedClipCount:clips.length,at:new Date().toISOString(),reviewRequired:true,model};
  }
  // Director's proposals are suggestions attached to real edit-decision clip IDs.
  // Never generate timeline mutations here; the creator approves each suggestion.
  async function directorSuggest(input={}){
    const direction=input.direction&&typeof input.direction==='object'?input.direction:{};
    const clips=(Array.isArray(input.clips)?input.clips:[]).slice(0,120)
      .map(c=>({id:clean(c.id,130),title:clean(c.label,150),
        track:clean(c.track,10),role:clean(c.role,50),notes:clean(c.notes,400),
        verified:!!c.verified,timelineSeconds:bounded(c.timelineStart,0,100000),
        duration:bounded(c.duration,0,36000)}))
      .filter(c=>c.id&&c.duration>=.25);
    if(!clips.length)throw new Error('Assemble or place clips before asking the Director for timeline suggestions.');
    const known=new Map(clips.map(c=>[c.id,c]));
    const prompt='Act as a perceptive FILM EDITOR AND NARRATIVE DIRECTOR discussing a rough cut with its creator. '+
      'Follow the creator\'s own described FEEL above generic best practices. Propose specific voiceovers, comedic timing, '+
      'edit styles, music/sound direction and SILENCE where narration would hurt. '+
      'Be selective: at most 10 actionable suggestions, no filler. '+
      'Every recommendation must reference one real supplied clipId, and must be grounded in its labels, notes and verified state. '+
      'These are EDIT DECISIONS, not watched footage. NEVER invent exact scenes, spoken lines, kills, outcomes or soundtracks. '+
      'A voiceover SCRIPT is a creative proposed line, not a transcript or claimed fact. '+
      'Describe delivery and intended viewer emotion; respect avoidance rules. '+
      'Return JSON {"reply":"short conversational director reply",'+
      '"suggestions":[{"clipId":"actual id","type":"voiceover|edit|music|silence","title":"short",'+
      '"script":"a suggested draft VO line or empty","action":"concrete edit instruction","why":"intended emotional/narrative effect",'+
      '"delivery":"how to say it / sound note","offsetSeconds":0,"durationSeconds":6}]}.'+
      '\nCREATOR DIRECTION '+JSON.stringify({
        vision:clean(direction.vision,3500),tone:clean(direction.tone,180),
        pacing:clean(direction.pacing,160),avoid:clean(direction.avoid,1200)})+
      '\nCREATOR REQUEST '+clean(input.message||'Identify the strongest voiceover and editing opportunities.',1700)+
      '\nRECENT DIRECTOR CHAT '+clean(JSON.stringify((Array.isArray(input.history)?input.history:[]).slice(-8)),3000)+
      '\nSTORY BRIEF '+clean(input.brief,5000)+
      '\nSTYLE REFERENCES '+clean(JSON.stringify(input.references||[]),4000)+
      '\nEDIT DECISIONS '+JSON.stringify(clips);
    const answer=await jsonIdea(prompt),suggestions=[];
    for(const raw of Array.isArray(answer.suggestions)?answer.suggestions:[]){
      const c=known.get(raw.clipId);if(!c||!['voiceover','edit','music','silence'].includes(raw.type))continue;
      const offset=bounded(raw.offsetSeconds,0,Math.max(0,c.duration-.25));
      suggestions.push({
        id:'dir-'+randomUUID(),clipId:c.id,type:raw.type,title:clean(raw.title,150),
        script:raw.type==='voiceover'?clean(raw.script,900):'',action:clean(raw.action,1000),
        why:clean(raw.why,650),delivery:clean(raw.delivery,340),
        timelineSeconds:c.timelineSeconds+offset,
        durationSeconds:bounded(raw.durationSeconds,.5,Math.min(60,c.duration)),
        sourceLabel:c.title,reviewRequired:true,placed:false
      });
    }
    return{reply:clean(answer.reply,1700),suggestions:suggestions.slice(0,10),
      model,at:new Date().toISOString(),reviewRequired:true};
  }
  return{model,analyzeReference,deepScan,creativeBrief,rankCandidates,critiqueTimeline,planAssembly,directorSuggest};
}
module.exports={createEditorIntelligence};
