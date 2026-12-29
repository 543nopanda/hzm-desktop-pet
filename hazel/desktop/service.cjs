'use strict';
const http=require('node:http');
const path=require('node:path');
const fs=require('node:fs');

// The launcher starts the separate loopback services. Manual controls work offline.


function send(port,route,body,asAudio=false){
  return new Promise((resolve,reject)=>{
    const data=body==null?null:Buffer.from(JSON.stringify(body),'utf8');
    const options={host:'127.0.0.1',port,path:route,method:data?'POST':'GET',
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
    req.setTimeout(route==='/mood'?1800:data&&!route.startsWith('/v1/conversation')?95000:9000,()=>req.destroy(Error('timeout')));
    req.on('error',reject);req.end(data);
  });
}

async function endpoint(){
  const port=8767,status=await send(port,'/v1/health');
  if(status.engine!=='Hzm-AI-Bot'||status.mood_policy!=='fan-name-v2-consent'||!status.ok)
    throw Error('Start the local assistant first');
  return port;
}

// A read must never trigger a bot launch, model warmup or a conversation.
function moodView(value,offline=false){
  const score=value?.score;
  if(!Number.isFinite(score)||score<0||score>100)return null;
  const levels=['bad','low','normal','good','great'];
  const level=levels.includes(value.level)?value.level:
    score>=76?'great':score>=52?'good':score>=28?'normal':score>=14?'low':'bad';
  return {score:Math.round(score),level,offline};
}

async function readMood(){
  try{
    const data=await send(8767,'/mood');
    if(data?.ok===true)return moodView(data.mood);
  }catch(_){
    // The default launcher and the web client share this local account.
    // Match MoodEngine._ensure_user without writing the save or inventing a score.
    try{
      const file=path.resolve(__dirname,'..','..','bridge','mood_state.json');
      const info=await fs.promises.stat(file);
      if(!info.isFile()||info.size>1048576)return null;
      const rec=JSON.parse(await fs.promises.readFile(file,'utf8')).amadeus_web_user;
      if(!moodView(rec)||!Number.isFinite(rec.ts)||rec.ts<=0)return null;
      const elapsed=Math.max(0,Date.now()/1000-rec.ts);
      const score=elapsed>1?74+(rec.score-74)*Math.pow(.5,elapsed/1800):rec.score;
      return moodView({score:Math.round(score*10)/10},true);
    }catch(_){return null;}
  }
  return null;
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
  return {ok:true,text,expr,lean,voice,timeline,vad,historyId:meta.history_id,mood:moodView(meta.mood_state)};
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
function close(){}
module.exports={icon:path.join(__dirname,'cherry.ico'),identity:'HzmDesktopPet',page:'portrait.html',hasVoice:true,readMood,ask,voice,close,endpoint,decode,conversation};
