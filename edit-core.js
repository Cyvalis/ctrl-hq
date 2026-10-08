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
  function initialize(edit={},beats=[]){
    const timeline={version:1,fps:[24,25,30,60].includes(Number(edit.fps))?Number(edit.fps):30,
      zoom:Math.max(2,Math.min(50,finite(edit.zoom)||10)),snap:edit.snap!==false,
      tracks:trackDefs.map(t=>({...t})),clips:(Array.isArray(edit.clips)?edit.clips:[]).map(cleanClip),
      references:Array.isArray(edit.references)?edit.references:[],
      brief:edit.brief||null,critique:edit.critique||null,candidates:Array.isArray(edit.candidates)?edit.candidates:[],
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
  return{trackDefs,initialize,cleanClip,move,trim,split,deleteClip,insert,duration,length,snapped,topAt,timecode,csv,clone};
});