/* MATHAN HQ edit model — pure functions; also used by Node tests. */
(function(root,factory){
  const value=factory();
  if(typeof module==='object'&&module.exports)module.exports=value;
  if(root)root.MathanEditCore=value;
})(typeof window!=='undefined'?window:null,function(){
  const trackDefs=[
    {id:'V2',name:'B-roll / overlays',kind:'video',color:'#5e96b4'},
    {id:'V1',name:'Main footage',kind:'video',color:'#9e8dcc'},
    {id:'A1',name:'Voiceover / audio',kind:'audio',color:'#99bb7e'},
    {id:'N1',name:'Notes / graphics',kind:'notes',color:'#cdab81'}
  ];
  const allowed=new Set(trackDefs.map(t=>t.id));
  const finite=v=>Number.isFinite(Number(v))?Number(v):0;
  const positive=v=>Math.max(0,finite(v));
  const clone=v=>JSON.parse(JSON.stringify(v));
  const uid=()=>Math.random().toString(36).slice(2)+Date.now().toString(36);
  const duration=c=>Math.max(0.25,positive(c.sourceOutSeconds)-positive(c.sourceInSeconds));
  function cleanClip(raw={}){
    let start=positive(raw.sourceInSeconds),end=finite(raw.sourceOutSeconds);
    if(end<=start)end=start+Math.max(2,positive(raw.duration)||8);
    const track=allowed.has(raw.track)?raw.track:(raw.mediaRole==='B-roll'?'V2':raw.mediaRole==='Voiceover'?'A1':'V1');
    return{...raw,id:String(raw.id||uid()),track,timelineStart:positive(raw.timelineStart),
      sourceInSeconds:start,sourceOutSeconds:end,mediaRole:raw.mediaRole|| (track==='V2'?'B-roll':track==='A1'?'Voiceover':'A-roll'),
      narrativeRole:raw.narrativeRole||raw.type||'Progress',label:String(raw.label||'Untitled clip'),verified:!!raw.verified};
  }
  // Candidate timestamps are evidence windows, not exact cuts. Remove up to one
  // second from each boundary while retaining very short source windows.
  function trimReviewWindow(start,end){
    const a=positive(start),b=finite(end),length=b-a;
    if(!Number.isFinite(b)||length<=0)return null;
    const trim=Math.min(1,Math.max(0,(length-.5)/2));
    return{start:a+trim,end:b-trim,trimmedEach:trim};
  }
  function cleanAssemblyCandidates(raw=[]){
    const seen=new Set(),result=[];
    for(const entry of Array.isArray(raw)?raw:[]){
      if(!entry||typeof entry.assetId!=='string'||!entry.assetId)continue;
      const window=trimReviewWindow(entry.start,entry.end);
      if(!window)continue;
      const key=entry.assetId+'|'+Number(entry.start).toFixed(2)+'|'+Number(entry.end).toFixed(2);
      if(seen.has(key))continue;
      seen.add(key);
      result.push({...entry,id:String(entry.id||'found-'+uid()),
        start:positive(entry.start),end:finite(entry.end),
        title:String(entry.title||'Found moment').slice(0,200),
        role:String(entry.role||entry.kind||'A-roll')});
    }
    return result;
  }
  function createAssembly(candidates,orderedIds,annotations={}){
    const normalized=cleanAssemblyCandidates(candidates),byId=new Map(normalized.map(c=>[c.id,c]));
    const used=new Set(),ordered=[];
    for(const id of Array.isArray(orderedIds)?orderedIds:[]){
      if(typeof id==='string'&&byId.has(id)&&!used.has(id)){used.add(id);ordered.push(byId.get(id))}
    }
    // Guarantee every discovered clip enters the draft even if a local model
    // accidentally skips a candidate in its returned JSON.
    for(const c of normalized)if(!used.has(c.id)){used.add(c.id);ordered.push(c)}
    const clips=[],beats=[];let offset=0;
    for(const source of ordered){
      const range=trimReviewWindow(source.start,source.end);
      if(!range)continue;
      const advice=annotations[source.id]||{};
      const mediaRole=/(?:^|\b)(?:b-roll|cutaway|overlay)(?:\b|$)/i.test(source.role)?
        'B-roll':/(?:voiceover|^vo$)/i.test(source.role)?'Voiceover':'A-roll';
      const track=mediaRole==='B-roll'?'V2':mediaRole==='Voiceover'?'A1':'V1';
      const role=String(advice.stage||source.storyRole||'Progress').slice(0,50);
      const label=source.title;
      const beatId='beat-'+uid();
      const note=[source.why||source.reason||'',advice.reason||''].filter(Boolean).join(' · ').slice(0,600);
      const clip=cleanClip({id:'clip-'+uid(),track,timelineStart:offset,
        sourceAssetId:source.assetId,sourceInSeconds:range.start,sourceOutSeconds:range.end,
        label,linkedBeatId:beatId,mediaRole,narrativeRole:role,editNotes:note,
        sourceSuggestionId:source.id,verified:false,aiGenerated:true,assemblyGenerated:true});
      const beat={id:beatId,type:role,narrativeRole:role,mediaRole,label,
        sourceAssetId:source.assetId,sourceInSeconds:range.start,sourceOutSeconds:range.end,
        editNotes:note,verified:false,aiGenerated:true,sourceSuggestionId:source.id};
      clips.push(clip);beats.push(beat);offset+=duration(clip);
    }
    return{clips,beats,totalDuration:offset,assembledCount:clips.length};
  }
  function initialize(edit={},beats=[]){
    const timeline={version:1,fps:[24,25,30,60].includes(Number(edit.fps))?Number(edit.fps):30,
      zoom:Math.max(2,Math.min(50,finite(edit.zoom)||10)),snap:edit.snap!==false,
      tracks:trackDefs.map(t=>({...t})),clips:(Array.isArray(edit.clips)?edit.clips:[]).map(cleanClip),
      references:Array.isArray(edit.references)?edit.references:[],
      assemblyBackups:Array.isArray(edit.assemblyBackups)?edit.assemblyBackups.slice(-3):[],
      assemblyInfo:edit.assemblyInfo||null,
      brief:edit.brief||null,critique:edit.critique||null,
      creativeDirection:edit.creativeDirection&&typeof edit.creativeDirection==='object'?edit.creativeDirection:{vision:'',tone:'Dry humour with cinematic tension',pacing:'Dynamic',avoid:''},
      directorAdvice:Array.isArray(edit.directorAdvice)?edit.directorAdvice:[],
      directorChat:Array.isArray(edit.directorChat)?edit.directorChat.slice(-20):[],
      candidates:Array.isArray(edit.candidates)?edit.candidates:[],
      decisions:edit.decisions||{},query:edit.query||''};
    const existing=new Set(timeline.clips.map(c=>c.linkedBeatId).filter(Boolean));
    const edge={V1:0,V2:0,A1:0,N1:0};
    for(const c of timeline.clips)edge[c.track]=Math.max(edge[c.track],c.timelineStart+duration(c));
    for(const beat of Array.isArray(beats)?beats:[]){
      if(existing.has(beat.id))continue;
      let track=beat.mediaRole==='Voiceover'||beat.type==='VO'?'A1':beat.mediaRole==='B-roll'||beat.type==='B-roll'?'V2':'V1';
      const clip=cleanClip({...beat,id:'clip-'+uid(),linkedBeatId:beat.id,track,timelineStart:edge[track]});
      timeline.clips.push(clip);edge[track]+=duration(clip);
      existing.add(beat.id);
    }
    return timeline;
  }
  function move(timeline,id,track,start){
    const item=timeline.clips.find(c=>c.id===id);if(!item||!allowed.has(track))return false;
    item.track=track;item.timelineStart=positive(start);return true;
  }
  function edges(timeline,exceptId=''){
    const values=[0];for(const c of timeline.clips)if(c.id!==exceptId){values.push(c.timelineStart,c.timelineStart+duration(c))}return values;
  }
  function snapped(timeline,value,id='',threshold=.6){
    const x=positive(value);if(!timeline.snap)return x;
    const nearest=edges(timeline,id).reduce((best,y)=>Math.abs(y-x)<Math.abs(best-x)?y:best,Math.round(x*2)/2);
    return Math.abs(nearest-x)<=threshold?nearest:Math.round(x*2)/2;
  }
  function trim(timeline,id,edge,seconds){
    const clip=timeline.clips.find(c=>c.id===id);if(!clip)return false;
    const point=positive(seconds);
    if(edge==='left'){
      const diff=point-clip.timelineStart;
      const max=duration(clip)-.25;
      const adjust=Math.max(-clip.sourceInSeconds,Math.min(max,diff));
      clip.timelineStart+=adjust;clip.sourceInSeconds+=adjust;
    }else if(edge==='right'){
      const d=Math.max(.25,point-clip.timelineStart);
      clip.sourceOutSeconds=clip.sourceInSeconds+d;
    }else return false;
    return true;
  }
  function split(timeline,id,at){
    const clip=timeline.clips.find(c=>c.id===id);if(!clip)return null;
    const offset=at-clip.timelineStart,len=duration(clip);
    if(offset<=.25||offset>=len-.25)return null;
    const after={...clip,id:'clip-'+uid(),timelineStart:at,
      sourceInSeconds:clip.sourceInSeconds+offset,linkedBeatId:null};
    clip.sourceOutSeconds=after.sourceInSeconds;
    timeline.clips.push(after);return after;
  }
  function deleteClip(timeline,id){
    const i=timeline.clips.findIndex(c=>c.id===id);
    if(i<0)return false;timeline.clips.splice(i,1);return true;
  }
  function insert(timeline,payload){
    const clip=cleanClip(payload);
    timeline.clips.push(clip);return clip;
  }
  function length(timeline){
    return timeline.clips.reduce((max,c)=>Math.max(max,c.timelineStart+duration(c)),0);
  }
  function topAt(timeline,time){
    const t=positive(time);
    const order=['V2','V1','A1','N1'];
    return [...timeline.clips].filter(c=>t>=c.timelineStart&&t<c.timelineStart+duration(c))
      .sort((a,b)=>order.indexOf(a.track)-order.indexOf(b.track))[0]||null;
  }
  // Preview only the topmost playable VIDEO layer. A1/N1 are not picture.
  function videoAt(timeline,time){
    const t=positive(time);
    return [...(timeline.clips||[])].filter(c=>(c.track==='V2'||c.track==='V1')&&c.sourceAssetId&&t>=c.timelineStart&&t<c.timelineStart+duration(c))
      .sort((a,b)=>(a.track==='V2'?0:1)-(b.track==='V2'?0:1))[0]||null;
  }
  function timecode(seconds,fps=30){
    const frames=Math.floor(positive(seconds)*fps+.00001),f=frames%fps,s=Math.floor(frames/fps)%60,
      m=Math.floor(frames/(fps*60))%60,h=Math.floor(frames/(fps*3600));
    return[h,m,s,f].map(x=>String(x).padStart(2,'0')).join(':');
  }
  function csv(timeline,assets=[]){
    const source=new Map(assets.map(a=>[a.id,a]));
    const fields=['track','timelineStart','timelineEnd','sourceFile','sourceIn','sourceOut','role','storyRole','label','verified','notes'];
    const quote=s=>'"'+String(s??'').replace(/"/g,'""')+'"';
    const lines=[fields.map(quote).join(',')];
    for(const c of [...timeline.clips].sort((a,b)=>a.timelineStart-b.timelineStart)){
      const a=source.get(c.sourceAssetId);
      lines.push([c.track,c.timelineStart.toFixed(2),(c.timelineStart+duration(c)).toFixed(2),
        a?.path||a?.name||'',c.sourceInSeconds.toFixed(2),c.sourceOutSeconds.toFixed(2),
        c.mediaRole,c.narrativeRole,c.label,c.verified?'yes':'no',c.editNotes||c.script||''].map(quote).join(','));
    }return lines.join('\r\n');
  }
  return{trackDefs,initialize,cleanClip,cleanAssemblyCandidates,trimReviewWindow,createAssembly,move,trim,split,deleteClip,insert,duration,length,snapped,topAt,videoAt,timecode,csv,clone};
});