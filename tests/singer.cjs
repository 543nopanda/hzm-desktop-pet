'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const code=fs.readFileSync(require.resolve('../hazel/desktop/singer.js'),'utf8');
const idle=()=>new Promise(resolve=>setImmediate(resolve));

function lipSync(){
  const gate=fs.readFileSync(require.resolve('../hazel/ui/vocal-gate.js'),'utf8');
  const ui=fs.readFileSync(require.resolve('../hazel/ui/amadeus.js'),'utf8');
  const methods=ui.slice(ui.indexOf('    function stepAmadeusLipSync('),ui.indexOf('    function releaseSpeech('));
  const amadeus={singing:true,speaking:true,activeAudioEl:{paused:false,readyState:4,currentTime:0},
    mouthEnv:0,speechBeat:0,vocalEnergy:0,bassBeat:0,singFeeling:0,singHighNote:0,singSilentTime:0};
  const state={visemeRound:0,visemeSpread:0};
  const api=vm.runInNewContext(gate+'\n'+methods+'\n({createVocalGate,validSingingCurve,stepAmadeusLipSync})',{
    amadeus,state,document:{getElementById:()=>null},
    mix:(a,b,t)=>a+(b-a)*t,arClamp:(x,min,max)=>Math.min(Math.max(x,min),max)
  });
  return {...api,amadeus,state};
}

test('drums, sustained chords and silent spectra leave the singing gate closed',()=>{
  const {createVocalGate}=lipSync();
  for(const rate of [44100,48000]){
    const hz=rate/4096,gate=createVocalGate(hz,2048);
    const mid=new Uint8Array(2048),side=new Uint8Array(2048);
    for(let i=0;i<150;i++){
      mid.fill(0);
      if(i<120)mid[Math.round(70/hz)]=245-(i%8)*15;
      if(i<90)for(const f of [220,277,330,440,554,660,880,1320,1760,2200,2640]){
        mid[Math.round(f/hz)]=190-(i%10);
      }
      assert.equal(gate.sample(mid,side,i*.04),false);
    }
  }
});

test('slow painting collects ordered spectra only from the current playback interval',()=>{
  const source=fs.readFileSync(require.resolve('../hazel/ui/vocal-gate.js'),'utf8');
  const times=[], connections=[];
  const capture={sample:(mid,side,time)=>{times.push(time);return false;},reset:()=>{times.length=0;}};
  const make=vm.runInNewContext(source+'\ncreateVocalGate=()=>capture;createVocalSampler',{capture});
  const analyser=()=>({
    fftSize:4096, minDecibels:-100,maxDecibels:-5,
    connect(target){connections.push(target);},getByteFrequencyData(){},
  });
  const a={audioCtx:{sampleRate:48000,createDelay:()=>({...analyser(),delayTime:{}}),createAnalyser:analyser},
    freqData:new Uint8Array(2048),sideFreqData:new Uint8Array(2048),
    analyser:analyser(),sideAnalyser:analyser(),singNodes:[]};
  const sink={};
  const sampler=make(a,sink);
  for(const t of [0,.04,.08])sampler.sample(t);
  assert.equal(a.singNodes.length,0);
  sampler.sample(.79);
  assert.equal(times.length,4);
  assert.equal(connections.filter(t=>t===sink).length,2);
  const nodes=a.singNodes.length;
  sampler.sample(1.50);
  const batch=times.slice(4);
  assert.equal(batch.length,13);
  assert.equal(batch.at(-1),1.5);
  assert(batch.slice(1).every((t,i)=>Math.abs(t-batch[i]-.04)<1e-8));
  assert.equal(a.singNodes.length,nodes);
  sampler.reset();
  sampler.sample(42);
  assert.deepEqual(times,[42]);
  sampler.sample(42.04);
  assert.deepEqual(times,[42,42.04]);
});

test('dry vocal rests, seeking and the end of a short curve close the mouth immediately',()=>{
  const {amadeus:a,state,validSingingCurve,stepAmadeusLipSync:step}=lipSync();
  const track={fps:25,m:[85,0,90],r:[60,0,45],s:[50,0,45],h:[0,0,0],b:[60,90,90]};
  assert(validSingingCurve(track));
  for(const bad of [{r:[]},{b:null},{fps:0},{m:[NaN,0,0]}])assert(!validSingingCurve({...track,...bad}));
  a.singTrackData=track;
  const frame=t=>{a.activeAudioEl.currentTime=t;return step(t*1000,.04);};
  assert(frame(0)>.1);
  assert.equal(frame(.04),0);
  assert(a.bassBeat>0);
  assert.equal(state.visemeRound+state.visemeSpread,0);
  assert(frame(.08)>.1);
  assert.equal(frame(.12),0);
  a.activeAudioEl.seeking=true;
  assert.equal(frame(0),0);
  assert(!a.singGateOpen);
});

function fixture(){
  const requests=[],events=[],players=[],voice=[];
  let detached=0;
  class Audio {
    constructor(){
      Object.assign(this,{currentTime:0,duration:40,paused:true,readyState:4});
      players.push(this);
    }
    async play(){this.paused=false;this.onplaying();}
    pause(){this.paused=true;this.onpause();}
  }
  const create=vm.runInNewContext(code+'\ncreatePetSinger',{Audio});
  const singer=create({
    songState:s=>events.push(s),
    track:(id,move)=>new Promise(resolve=>requests.push({id,move,resolve}))
  },{
    sing(){},singingVoice:v=>voice.push(v),endSong(){detached++;}
  },()=>{});
  const send=(op,id,fraction)=>singer.command({op,id,fraction});
  return {singer,send,requests,events,players,voice,detached:()=>detached,state:()=>events.at(-1)};
}

test('stop and rapid selections invalidate outstanding song requests and old callbacks',async()=>{
  const {singer,send,requests,players,state,detached}=fixture();
  send('play','a');
  send('play','b');
  requests[1].resolve({id:'b',curve:{fps:25}});
  await idle();
  requests[0].resolve({id:'a'});
  await idle();
  assert.equal(players.length,1);
  assert.equal(players[0].src,'hazel-song://audio/b');
  assert.equal(state().phase,'playing');assert.equal(state().curve,true);
  const staleError=players[0].onerror;
  send('next');
  assert.equal(detached(),1);
  send('stop');
  requests[2].resolve({id:'c'});
  staleError();
  await idle();
  assert.equal(state().phase,'idle');assert.equal(singer.active,false);
  assert.equal(players.length,1);
});

test('pause, seek, resume and hidden-panel playback preserve the media clock',async()=>{
  const {singer,send,requests,events,players,voice,state}=fixture();
  send('play','a');requests[0].resolve({id:'a'});
  await idle();
  const player=players[0];
  const count=events.length;
  player.currentTime=7;player.ontimeupdate();
  assert.equal(events.length,count);
  singer.report(true);
  assert.equal(state().time,7);
  send('toggle');assert.equal(state().phase,'paused');
  send('seek',null,.5);player.onseeked();
  assert.equal(voice.at(-1),false);assert.equal(state().time,20);
  send('toggle');await idle();
  assert.equal(voice.at(-1),true);
  player.onwaiting();assert.equal(voice.at(-1),false);
  player.onplaying();assert.equal(voice.at(-1),true);
  player.onended();
  assert.equal(requests[1].move,'auto');
  requests[1].resolve({id:'b'});await idle();
  assert.equal(state().id,'b');
  singer.configure({singNext:false});
  players[1].onended();
  assert.equal(state().phase,'idle');assert.equal(requests.length,2);
});

test('decode failure, missing track and a reset never leave a singing state',async()=>{
  const {singer,send,requests,players,state,detached}=fixture();
  send('play','missing');requests[0].resolve(null);await idle();
  assert.equal(state().phase,'error');assert.equal(singer.active,false);
  send('play','bad');requests[1].resolve({id:'bad'});await idle();
  players[0].onerror();
  assert.equal(detached(),1);assert.equal(state().phase,'error');
  send('reset');assert.equal(state().id,'');assert.equal(state().phase,'idle');
});
