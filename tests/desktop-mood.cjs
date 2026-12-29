'use strict';
// No bot, network, recording, or personal mood file required.
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {Readable}=require('node:stream');
const {EventEmitter}=require('node:events');
const http=require('node:http');
const target=process.env.HAZEL_APP||path.join(__dirname,'../hazel/desktop');
const service=require(path.join(target,'service.cjs'));

function transport(t,body){
  const calls=[];
  t.mock.method(http,'request',(options,done)=>{
    const req=new EventEmitter();
    req.setTimeout=ms=>{assert(ms<=2500);};
    req.end=data=>{
      calls.push({options,data});
      if(body===null)return req.emit('error',Error('offline'));
      const response=Readable.from([Buffer.from(JSON.stringify(body))]);
      response.statusCode=200;done(response);
    };
    return req;
  });
  return calls;
}
test('poll reads only /mood and exposes only the public fields',async t=>{
  const calls=transport(t,{ok:true,mood:{score:76.7,level:'great',reason:'private',source:'fixture',accept_rate:.99}});
  assert.deepEqual(await service.readMood(),{score:77,level:'great',offline:false});
  assert.equal(calls.length,1);
  const {options,data}=calls[0];
  assert.equal(options.host,'127.0.0.1');
  assert.equal(options.method,'GET');
  assert.equal(options.path,'/mood');
  assert(!data);
});
test('chat does not substitute expression, consent or vocal emotion for mood',()=>{
  const decode=state=>service.decode({choices:[{message:{content:'[smile]嗯嗯。'}}],
    hzm_meta:{mood_state:state,vad:{voice_emotion:'sad'},history_id:17}}).mood;
  for(const [score,level] of [[0,'bad'],[14,'low'],[28,'normal'],[52,'good'],[76,'great'],[100,'great']]){
    assert.deepEqual(decode({score,reason:'sensitive'}),{score,level,offline:false});
  }
  for(const score of [-1,101,NaN,Infinity,'74',null,undefined])assert.equal(decode({score}),null);
  assert.equal(decode({accept_rate:1}),null);
});
test('offline view uses the correct saved account and half life, no fabricated default',async t=>{
  transport(t,null);
  const now=1_800_000_000;
  t.mock.method(Date,'now',()=>now*1000);
  let value,bytes=512;
  const file=service.root?path.join(service.root,'mood_state.json'):path.resolve(target,'../../bridge/mood_state.json');
  t.mock.method(fs.promises,'stat',async name=>{assert.equal(name,file);return {isFile:()=>true,size:bytes};});
  t.mock.method(fs.promises,'readFile',async name=>{assert.equal(name,file);return value;});
  const persist=(score,ts)=>JSON.stringify({amadeus_web_user:{score,ts,reason:'no'},other:{score:7,ts:now}});
  value=persist(100,now-1800);
  assert.deepEqual(await service.readMood(),{score:87,level:'great',offline:true});
  value=persist(0,now);
  assert.deepEqual(await service.readMood(),{score:0,level:'bad',offline:true});
  for(value of ['{','{}',persist(-5,now),persist(null,now),persist(78,0),persist('100',now)])assert.equal(await service.readMood(),null);
  value=persist(50,now);
  bytes=2**21;assert.equal(await service.readMood(),null);
});
