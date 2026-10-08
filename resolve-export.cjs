'use strict';
/* Non-destructive FCPXML handoff: local media links, frame-aligned edit decisions.
   No transcoding or paid service; Resolve interprets the resulting connected lanes. */
const fs=require('node:fs');
const path=require('node:path');
const {pathToFileURL}=require('node:url');

const esc=s=>String(s??'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')
  .replace(/"/g,'&quot;').replace(/'/g,'&apos;');
const number=v=>Number.isFinite(Number(v))?Number(v):0;
const time=(s,fps)=>String(Math.max(0,Math.round(number(s)*fps)))+'/'+fps+'s';
const clipDuration=c=>number(c.sourceOutSeconds)-number(c.sourceInSeconds);
const sort=(a,b)=>number(a.timelineStart)-number(b.timelineStart);
const clipText=c=>[c.label,c.editNotes,c.script].filter(Boolean).join(' · ').slice(0,1200);

/**
 * Build an editable handoff, not a rendered movie. Picture is represented by
 * connected V1/V2 clips over a full-length gap; audio by a separate A1 lane.
 * Note-only A1 and N1 blocks become timeline markers rather than fake media.
 */
function buildResolveExport(input={},options={}){
 const edit=input.timeline||{};
 const fps=[24,25,30,60].includes(Number(edit.fps))?Number(edit.fps):30;
 const width=[1920,2560,3840].includes(Number(options.width))?Number(options.width):2560;
 const height=width===3840?2160:width===1920?1080:1440;
 const project=String(input.title||'Mathan HQ Rough Cut').slice(0,160);
 const assets=new Map((Array.isArray(input.assets)?input.assets:[]).filter(a=>a&&a.id).map(a=>[a.id,a]));
 const clips=(Array.isArray(edit.clips)?edit.clips:[]).filter(c=>c&&Number.isFinite(Number(c.timelineStart))&&clipDuration(c)>=.25&&['V1','V2','A1','N1'].includes(c.track)).sort(sort);
 if(!clips.length)throw new Error('The timeline is empty. Add footage before exporting to Resolve.');
 const warnings=[],sourceClips=[],markers=[],assetIds=new Map();
 for(const c of clips){
   const start=Math.max(0,number(c.timelineStart));
   const isNote=c.track==='N1'||(c.track==='A1'&&!c.sourceAssetId);
   if(isNote){
     markers.push({start,label:(c.track==='A1'?'VOICEOVER: ':'EDIT NOTE: ')+clipText(c)});
     continue;
   }
   const a=assets.get(c.sourceAssetId);
   if(!a||!a.path||a.storage&&a.storage!=='path'||!fs.existsSync(a.path)||!fs.statSync(a.path).isFile()){
     warnings.push('Skipped "'+String(c.label||c.id)+'": original local file is missing. Relink in Footage Pool.');
     continue;
   }
   if(a.kind==='Image'){
     warnings.push('Skipped "'+String(c.label||c.id)+'": still-image handoff is not supported yet.');
     continue;
   }
   if(c.track==='A1'&&a.kind!=='Audio'&&a.kind!=='Video'){
     warnings.push('Skipped unsupported audio "'+String(c.label||c.id)+'".');continue;
   }
   const sourceIn=Math.max(0,number(c.sourceInSeconds));
   const duration=Math.max(1/fps,Math.round(clipDuration(c)*fps)/fps);
   const out=sourceIn+duration;
   sourceClips.push({...c,start,sourceIn,duration,asset:a});
   if(!assetIds.has(a.id))assetIds.set(a.id,{id:'r'+(assetIds.size+2),asset:a,maxOut:Math.max(number(a.durationSeconds),out)});
   else assetIds.get(a.id).maxOut=Math.max(assetIds.get(a.id).maxOut,out);
 }
 if(!sourceClips.length)throw new Error('No playable local media is linked. Relink at least one original recording in the Footage Pool.');
 const total=Math.max(1/fps,...clips.map(c=>Math.max(0,number(c.timelineStart))+Math.max(0,clipDuration(c))));
 const fmt='<format id="r1" name="FFVideoFormat'+height+'p'+fps+'" frameDuration="1/'+fps+'s" width="'+width+'" height="'+height+'"/>';
 const resource=[...assetIds.values()].map(({id,asset:a,maxOut})=>{
   const audio=a.kind==='Audio';
   return '<asset id="'+id+'" name="'+esc(a.name||path.basename(a.path))+'" start="0s" duration="'+time(maxOut+.1,fps)+'" '+
     'hasVideo="'+(audio?'0':'1')+'" hasAudio="1" '+(audio?'':'format="r1" ')+
     'audioSources="1" audioChannels="2" audioRate="48000">'+
     '<media-rep kind="original-media" src="'+esc(pathToFileURL(path.resolve(a.path)).href)+'"/></asset>';
 });
 const lane={V1:1,V2:2,A1:-1};
 const placed=sourceClips.map(c=>{
   const id=assetIds.get(c.sourceAssetId).id;
   const note=clipText(c);
   return '<asset-clip name="'+esc(c.label||c.asset.name)+'" ref="'+id+'" lane="'+lane[c.track]+'" '+
     'offset="'+time(c.start,fps)+'" start="'+time(c.sourceIn,fps)+'" duration="'+time(c.duration,fps)+'" '+
     'srcEnable="'+(c.track==='A1'?'audio':c.track==='V2'?'video':'all')+'" '+
     'audioRole="'+(c.track==='A1'?'dialogue':'original')+'">'+
     (note?'<note>'+esc(note)+'</note>':'')+'</asset-clip>';
 });
 const markerXML=markers.map(m=>'<marker start="'+time(m.start,fps)+'" duration="1/'+fps+'s" value="'+esc(m.label.slice(0,240))+'"/>');
 const xml='<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE fcpxml>\n'+
   '<fcpxml version="1.10"><resources>'+fmt+resource.join('')+'</resources>'+
   '<event name="Mathan HQ"><project name="'+esc(project)+'"><sequence format="r1" duration="'+time(total,fps)+
   '" tcStart="0s" tcFormat="NDF" audioLayout="stereo" audioRate="48k"><spine>'+
   '<gap name="Mathan HQ assembly" offset="0s" start="0s" duration="'+time(total,fps)+'">'+
   placed.join('')+markerXML.join('')+'</gap></spine></sequence></project></event></fcpxml>\n';
 const direction=edit.creativeDirection||{};
 const advice=(Array.isArray(edit.directorAdvice)?edit.directorAdvice:[]).map(a=>
   '['+String(a.type||'Suggestion')+'] @ '+Number(a.timelineSeconds||0).toFixed(2)+'s — '+
   String(a.title||'')+'\n'+String(a.script||a.action||'')+'\nWhy: '+String(a.why||'')).join('\n\n');
 const companion=[
   'MATHAN HQ — DAVINCI RESOLVE HANDOFF',project,
   'Import the FCPXML through File > Import > Timeline. Relink original footage if paths have moved.',
   'This is a rough edit. Confirm media, track layering, audio, timing and transitions after import.',
   'Clip trims are non-destructive; source files are never rewritten.',
   '\nVISION\n'+String(direction.vision||''),
   '\nTONE\n'+String(direction.tone||''),
   '\nPACING\n'+String(direction.pacing||''),
   '\nAVOID\n'+String(direction.avoid||''),
   '\nVOICEOVER AND EDIT IDEAS (suggestions; not all placed)\n'+(advice||'None yet.'),
   '\nMISSING / SKIPPED\n'+(warnings.join('\n')||'None')
 ].join('\n');
 return{xml,companion,warnings,exportedClips:sourceClips.length,frames:Math.round(total*fps)};
}
module.exports={buildResolveExport};
