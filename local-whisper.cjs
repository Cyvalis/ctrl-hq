'use strict';
// Optional fully offline transcription through whisper.cpp's whisper-cli executable.
const fs=require('node:fs');
const path=require('node:path');
function parseWhisperJson(result,baseOffsetSeconds=0,chunkIndex=0){
 const rows=Array.isArray(result?.transcription)?result.transcription:
  Array.isArray(result?.segments)?result.segments:[];
 return rows.map((row,i)=>{
  const startMs=Number(row?.offsets?.from);
  const endMs=Number(row?.offsets?.to);
  const s=Number.isFinite(startMs)?startMs/1000:Math.max(0,Number(row.start)||0);
  const e=Number.isFinite(endMs)?endMs/1000:Math.max(s,Number(row.end)||s);
  return{id:'local-seg-'+chunkIndex+'-'+i,speaker:'speaker',
    text:String(row.text||'').trim(),start:baseOffsetSeconds+Math.max(0,s),end:baseOffsetSeconds+Math.max(s,e)};
 }).filter(row=>row.text);
}
function createWhisperLocal({ffmpegBinary,runProcess,analysisFolder,sendAiEvent,settings}){
 function check(){
  const cfg=settings(),exe=String(cfg.whisperCli||''),model=String(cfg.whisperModel||'');
  if(!exe||!model)return{ready:false,reason:'Select whisper-cli.exe and a ggml-*.bin model in AI settings.'};
  if(!fs.existsSync(exe)||!fs.statSync(exe).isFile())return{ready:false,reason:'The selected whisper-cli executable does not exist.'};
  if(!fs.existsSync(model)||!fs.statSync(model).isFile())return{ready:false,reason:'The selected Whisper model file does not exist.'};
  return{ready:true};
 }
 async function transcribe(filePath,assetId){
  const checked=check();if(!checked.ready)throw new Error(checked.reason);
  const config=settings(),dir=path.join(analysisFolder(assetId),'local-whisper');
  fs.mkdirSync(dir,{recursive:true});
  const pattern=path.join(dir,'audio-%03d.wav');
  sendAiEvent({assetId,phase:'transcribe',progress:12,message:'Locally preparing 16 kHz audio for whisper.cpp…'});
  await runProcess(ffmpegBinary(),['-y','-hide_banner','-loglevel','error','-i',filePath,
    '-vn','-ac','1','-ar','16000','-c:a','pcm_s16le','-f','segment','-segment_time','480',
    '-reset_timestamps','1',pattern],{timeoutMs:30*60*1000});
  const chunks=fs.readdirSync(dir).filter(x=>/^audio-\d+\.wav$/.test(x)).sort();
  const segments=[];
  for(let i=0;i<chunks.length;i++){
   const wav=path.join(dir,chunks[i]),output=path.join(dir,'result-'+String(i).padStart(3,'0'));
   sendAiEvent({assetId,phase:'transcribe',progress:15+Math.round((i/Math.max(chunks.length,1))*45),
    message:'Local Whisper transcription '+(i+1)+'/'+chunks.length+'…'});
   await runProcess(config.whisperCli,['-m',config.whisperModel,'-f',wav,'-oj','-of',output,'-l','auto'],
    {timeoutMs:60*60*1000});
   const result=JSON.parse(await fs.promises.readFile(output+'.json','utf8'));
   segments.push(...parseWhisperJson(result,i*480,i));
  }
  return segments;
 }
 return{check,transcribe};
}
module.exports={createWhisperLocal,parseWhisperJson};
