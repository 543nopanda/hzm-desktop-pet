'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const code=fs.readFileSync(require.resolve('../hazel/desktop/singer.js'),'utf8');
const idle=()=>new Promise(resolve=>setImmediate(resolve));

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
