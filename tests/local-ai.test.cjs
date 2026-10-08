const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {createLocalAI,isCloudModel,extractJson}=require('../local-ai.cjs');
const {parseWhisperJson}=require('../local-whisper.cjs');
const root=path.resolve(__dirname,'..');
const electron=fs.readFileSync(path.join(root,'electron.cjs'),'utf8');
const story=fs.readFileSync(path.join(root,'story-room.js'),'utf8');
const intelligence=fs.readFileSync(path.join(root,'editor-intelligence.cjs'),'utf8');
const preload=fs.readFileSync(path.join(root,'preload.cjs'),'utf8');
function makeResponse(data){return{ok:true,status:200,text:async()=>JSON.stringify(data)}}

test('Ollama JSON parsing ignores local thinking blocks and markdown wrappers',()=>{
 assert.deepEqual(extractJson('<think>internal</think>\n```json\n{"title":"test"}\n```'),{title:'test'});
 assert.deepEqual(extractJson('header {"shots":[]} footer'),{shots:[]});
});
test('Ollama provider sends ONLY to loopback and never calls OpenAI',async()=>{
 const calls=[];
 const fetchImpl=async(url,options)=>{
   calls.push({url,options});
   if(url.endsWith('/api/tags'))return makeResponse({models:[
     {name:'qwen2.5:14b',size:8e9},{name:'qwen3-vl:8b',size:6e9},{name:'qwen3-vl:8b-cloud',size:1}
   ]});
   if(url.endsWith('/api/chat'))return makeResponse({message:{content:'{"title":"Useful moment"}'}});
   throw new Error('Unexpected fetch URL: '+url);
 };
 const backend=createLocalAI({fetchImpl,getConfig:()=>({textModel:'qwen2.5:14b',visionModel:'qwen3-vl:8b'})});
 const status=await backend.status();
 assert.equal(status.connected,true);
 assert.equal(status.models.length,2);
 assert.equal(status.textModel,'qwen2.5:14b');
 assert.equal(status.visionModel,'qwen3-vl:8b');
 const result=await backend.chatJson('Find a hook',['abc123'],'vision');
 assert.equal(result.title,'Useful moment');
 assert.ok(calls.every(c=>c.url.startsWith('http://127.0.0.1:11434/')));
 assert.equal(calls.at(-1).options.body.includes('"stream":false'),true);
 assert.ok(calls.at(-1).options.body.includes('"images":["abc123"]'));
});
test('cloud-routed Ollama models cannot be selected',()=>{
 assert.equal(isCloudModel('qwen3-vl:8b-cloud'),true);
 assert.equal(isCloudModel('qwen3:70b-cloud'),true);
 assert.equal(isCloudModel('qwen3:8b'),false);
});
test('missing installed models produces actionable errors without cloud fallback',async()=>{
 const client=createLocalAI({fetchImpl:async()=>makeResponse({models:[]})});
 await assert.rejects(()=>client.chatJson('Write a story'),/ollama pull qwen3:8b/);
});
test('local Whisper transcripts parse native millisecond offsets correctly',()=>{
 const rows=parseWhisperJson({transcription:[
  {offsets:{from:1200,to:3750},text:' Here we go'},
  {offsets:{from:3750,to:6800},text:' This is the moment '}
 ]},480,2);
 assert.equal(rows.length,2);
 assert.equal(rows[0].id,'local-seg-2-0');
 assert.equal(rows[0].start,481.2);
 assert.equal(rows[0].end,483.75);
 assert.equal(rows[1].start,483.75);
});
test('all editor features use the same provider-gated modelJson path',()=>{
 assert.match(intelligence,/typeof modelJson==='function'/);
 assert.match(electron,/function aiPreferences/);
 assert.match(electron,/raw\.provider==='openai'\?'openai':'ollama'/);
 assert.match(electron,/if\(cfg\.provider==='ollama'\)return localAI\.chatJson/);
 assert.match(electron,/if\(aiPreferences\(\)\.provider==='ollama'\)/);
 assert.match(electron,/whisperLocal\.transcribe\(filePath,assetId\)/);
 assert.match(electron,/modelJson\(content\[0\]\.text/);
 assert.match(electron,/return modelJson\(prompt\)/);
 assert.match(electron,/ai:local:configure/);
 assert.match(preload,/ai:local:configure/);
 assert.match(preload,/ai:local:browse/);
});
test('Ollama mode is obvious and cloud requires explicit provider opt-in',()=>{
 assert.match(story,/Local \/ no API charges/);
 assert.match(story,/OpenAI \/ Optional paid API/);
 assert.match(story,/No cloud transcription is used in Ollama mode/);
 assert.match(story,/whisper-cli\.exe/);
 assert.match(story,/model in Settings for offline speech search/);
 assert.match(story,/srAiStatus\.ready/);
 assert.match(story,/cloud-routed Ollama models/i);
});
test('legacy app data and secure tokens survive local provider installation',()=>{
 assert.match(electron,/app\.setPath\('userData', path\.join\(app\.getPath\('appData'\), 'ctrl-hq'\)\)/);
 assert.match(electron,/setSecureSecret\('openaiApiKey'/);
 assert.match(electron,/const store=readSecureStore\(\);store\.localAI=current;writeSecureStore\(store\)/);
 assert.doesNotMatch(story,/state\.openaiApiKey/);
});
