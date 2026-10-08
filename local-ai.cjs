'use strict';
// Local-only Ollama backend. Never accepts arbitrary server URLs or Ollama cloud models.
const OLLAMA_ORIGIN = 'http://127.0.0.1:11434';
const isCloudModel = name => /(?:-cloud|:cloud|\/cloud)(?:$|:)/i.test(String(name||''));
const isVisionName = name => /(?:qwen\d*-vl|gemma3|llava|llama3\.2-vision|minicpm-v|moondream|granite3.*vision|mistral-small3\.1)/i.test(String(name||''));
function modelName(m){return String(m?.name||m?.model||'');}
function extractJson(text){
 const clean=String(text||'').replace(/<think>[\s\S]*?<\/think>/gi,'').replace(/^\s*```(?:json)?\s*/i,'').replace(/```\s*$/,'').trim();
 try{return JSON.parse(clean)}catch{}
 const a=clean.indexOf('{'),b=clean.lastIndexOf('}');
 if(a>=0&&b>a){try{return JSON.parse(clean.slice(a,b+1))}catch{}}
 throw new Error('The local model did not return usable JSON. Try a larger or instruction-tuned Ollama model.');
}
function createLocalAI({fetchImpl=fetch,getConfig=()=>({}),timeoutMs=900000}={}){
 async function api(path,payload){
  const controller=new AbortController();
  const timer=setTimeout(()=>controller.abort(),timeoutMs);
  try{
   const response=await fetchImpl(OLLAMA_ORIGIN+path,{
    method:payload===undefined?'GET':'POST',
    headers:payload===undefined?{}:{'Content-Type':'application/json'},
    ...(payload===undefined?{}:{body:JSON.stringify(payload)}),
    signal:controller.signal
   });
   const raw=await response.text();
   let data;try{data=JSON.parse(raw)}catch{data={error:raw.slice(0,500)}}
   if(!response.ok)throw new Error(String(data.error||'Ollama returned HTTP '+response.status).slice(0,600));
   return data;
  }catch(error){
   if(error?.name==='AbortError')throw new Error('Ollama did not respond in time. Try a smaller local model.');
   if(/ECONNREFUSED|fetch failed|ECONNRESET|ENOTFOUND/i.test(String(error.message)))
    throw new Error('Ollama is not reachable at localhost:11434. Start the Ollama desktop application or run ollama serve.');
   throw error;
  }finally{clearTimeout(timer)}
 }
 async function listModels(){
  const result=await api('/api/tags');
  return (Array.isArray(result.models)?result.models:[]).map(m=>({
    name:modelName(m),size:Number(m.size)||0,vision:isVisionName(modelName(m))
  })).filter(m=>m.name&&!isCloudModel(m.name));
 }
 function preferred(list,vision){
  const items=list.filter(m=>vision?m.vision:true);
  const preference=vision?['gemma3:4b','qwen3-vl:8b','qwen3-vl:4b','gemma3:12b','llava:7b']:
    ['qwen3:8b','qwen2.5:14b','qwen3:4b','llama3.1:8b','gemma3:4b'];
  return preference.find(x=>items.some(m=>m.name===x))||items[0]?.name||'';
 }
 async function status(){
  try{
   const models=await listModels(),settings=getConfig()||{};
   const textModel=models.some(m=>m.name===settings.textModel)?settings.textModel:preferred(models,false);
   const visionModel=models.some(m=>m.name===settings.visionModel&&m.vision)?settings.visionModel:preferred(models,true);
   return{connected:true,models,textModel,visionModel,ready:!!textModel,
    visionReady:!!visionModel,endpoint:OLLAMA_ORIGIN};
  }catch(error){return{connected:false,models:[],textModel:'',visionModel:'',ready:false,visionReady:false,
    endpoint:OLLAMA_ORIGIN,error:error.message}}
 }
 async function chatJson(prompt,images=[],kind='text'){
  const available=await status();
  if(!available.connected)throw new Error(available.error||'Ollama is not connected.');
  const model=kind==='vision'?available.visionModel:available.textModel;
  if(!model)throw new Error(kind==='vision'?
    'No local vision model is installed. Run: ollama pull qwen3-vl:8b (or gemma3:4b).':
    'No Ollama text model is installed. Run: ollama pull qwen3:8b.');
  if(isCloudModel(model))throw new Error('Cloud-routed Ollama models cannot be used in local-only mode.');
  const result=await api('/api/chat',{
    model,stream:false,format:'json',think:false,keep_alive:'45s',
    options:{temperature:0.25,num_ctx:8192,num_predict:3500},
    messages:[{role:'user',content:String(prompt||''),...(images.length?{images:images.map(x=>String(x).replace(/^data:image\/\w+;base64,/,''))}:{})}]
  });
  const output=result?.message?.content;
  if(!output)throw new Error('Ollama returned an empty response.');
  const parsed=extractJson(output);
  if(!parsed||typeof parsed!=='object'||Array.isArray(parsed))throw new Error('Ollama must return a JSON object.');
  return parsed;
 }
 return{status,listModels,chatJson,preferred};
}
module.exports={createLocalAI,extractJson,isCloudModel,isVisionName,OLLAMA_ORIGIN};
