'use strict';
const http=require('node:http');
const path=require('node:path');

// The launcher starts the separate loopback services. Manual controls work offline.


function send(port,route,body,asAudio=false,signal){
  return new Promise((resolve,reject)=>{
    const data=body==null?null:Buffer.from(JSON.stringify(body),'utf8');
    const options={host:'127.0.0.1',port,path:route,signal,method:data?'POST':'GET',
      headers:{'Content-Type':'application/json','Content-Length':data?.length||0,Origin:'http://127.0.0.1:'+port}};
    const req=http.request(options,res=>{
      let n=0;
      const chunks=[];
      res.on('data',part=>{
        n+=part.length;
        if(n>(asAudio?24000000:1200000)){res.destroy();reject(Error('large response'));return;}
        chunks.push(part);
      });
      res.on('error',reject);
      res.on('end',()=>{
        try{
          if(res.statusCode!==200)throw Error('offline');
          const buf=Buffer.concat(chunks);
          if(asAudio&&(buf.toString('ascii',0,4)!=='RIFF'||buf.toString('ascii',8,12)!=='WAVE'))throw Error('audio');
          resolve(asAudio?buf:JSON.parse(buf.toString('utf8')));
        }catch(error){reject(error);}
      });
    });
    req.setTimeout(data&&!route.startsWith('/v1/conversation')?95000:9000,()=>req.destroy(Error('timeout')));
    req.on('error',reject);req.end(data);
  });
}

async function endpoint(){
  const port=8767,status=await send(port,'/v1/health');
  if(status.engine!=='Hzm-AI-Bot'||status.mood_policy!=='fan-name-v2-consent'||!status.ok)
    throw Error('Start the local assistant first');
  return port;
}

function decode(data){
  const meta=data?.hzm_meta||{};
  let expr='neutral',lean=false;
  const raw=data?.choices?.[0]?.message?.content;
  if(typeof raw!=='string')throw Error('empty');
  const text=raw.replace(/\[([a-zA-Z_-]+)\]/g,(_,tag)=>{
    if(tag==='lean')lean=true;
    else expr=tag.toLowerCase();
    return '';
  }).trim().slice(0,4000);
  if(!text)throw Error('empty');
  const vad={};
  for(const k of ['valence','arousal','dominance','intensity'])
    if(Number.isFinite(meta.vad?.[k]))vad[k]=Math.max(-1,Math.min(1,meta.vad[k]));
  const timeline=Array.isArray(meta.timeline)?meta.timeline.filter(t=>typeof t?.expr==='string').slice(0,36)
    .map(t=>({...vad,expr:t.expr.slice(0,26),start_ratio:Math.max(0,Math.min(1,+t.start_ratio||0)),
      blend_ms:Math.max(70,Math.min(800,+t.blend_ms||240))})):[];
  const voice=String(meta.vad?.voice_emotion||expr).slice(0,32);
  return {ok:true,text,expr,lean,voice,timeline,vad,historyId:meta.history_id};
}
// History is available even while the model and voice services are still warming up.
async function conversation(key,body){
  const route=key==='page'?'/v1/conversation':'/v1/conversation/profile';
  try{return await send(8767,route,body);}
  catch(error){
    if(key!=='page'||error.code!=='ECONNREFUSED')throw error;
    return require('./offline-history.cjs').readPage(body);
  }
}
async function ask(text){
  const port=await endpoint();
  const data=await send(port,'/v1/chat/completions',{model:'hzm-ai-bot',messages:[{role:'user',content:text}]});
  return decode(data);
}
async function voice(text,emotion){
  try{
    const health=await send(8766,'/health').catch(()=>null);
    if(!health?.ok)return null;
    const port=await endpoint();
    const audio=await send(port,'/tts',{text,emotion:typeof emotion==='string'?emotion.slice(0,32):'neutral'},true);
    return {audio};
  }catch(_){return null;}
}
// Saved replies need only the local voice service, even in read-only mode.
// Do not pass private history to the chat service or its fallback providers.
async function readReply(text,signal){
  try{
    const info=await send(8766,'/health',null,false,signal);
    if(!info?.ok||info.service!=='hazel-voice-bridge')return {phase:'offline'};
  }catch(_){return {phase:'offline'};}
  try{
    return {audio:await send(8766,'/tts',{text},true,signal)};
  }catch(_){return {phase:'error'};}
}
function close(){}
module.exports={icon:path.join(__dirname,'cherry.ico'),identity:'HzmDesktopPet',page:'portrait.html',hasVoice:true,ask,voice,readReply,close,endpoint,decode,conversation};
