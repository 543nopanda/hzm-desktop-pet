'use strict';

// Playback belongs to the transparent window. Closing the controls must not
// interrupt the audio or change which frame drives the mouth.
function createPetSinger(api,model,interrupt){
  let audio=null,id='',phase='idle',serial=0,curve=false,autoNext=true,reporting=false;
  function publish(){
    api.songState({id,phase,curve,time:audio?.currentTime||0,duration:audio?.duration||0});
  }
  function detach(){
    if(!audio)return;
    const previous=audio;
    audio=null;
    previous.onplaying=previous.onpause=previous.onended=previous.onerror=null;
    previous.ontimeupdate=previous.onloadedmetadata=previous.onwaiting=null;
    previous.onseeking=previous.onseeked=null;
    model.endSong();
  }
  function stop(next='idle'){
    ++serial;
    detach();
    phase=next;
    curve=false;
    publish();
  }
  async function resume(target,token){
    try{await target.play();}
    catch(_){
      if(serial===token&&audio===target&&phase!=='paused')stop('error');
    }
  }
  async function start(request,move){
    const token=++serial;
    detach();
    interrupt();
    id=request;
    phase='loading';curve=false;publish();
    try{
      const track=await api.track(request,move);
      if(serial!==token)return;
      if(!track){stop(move==='auto'?'idle':'error');return;}
      id=track.id;
      curve=!!track.curve;
      const target=audio=new Audio();
      target.crossOrigin='anonymous';
      target.onplaying=()=>{
        if(target!==audio||target.paused)return;
        phase='playing';model.singingVoice(true);publish();
      };
      target.onpause=()=>{
        if(target!==audio||!target.paused||target.ended)return;
        phase='paused';model.singingVoice(false);publish();
      };
      target.onwaiting=target.onseeking=()=>{
        if(target!==audio)return;
        model.singingVoice(false);
      };
      target.onseeked=()=>{
        if(target!==audio)return;
        model.singingVoice(!target.paused&&target.readyState>=2);
        publish();
      };
      target.onloadedmetadata=publish;
      target.ontimeupdate=()=>{if(reporting)publish();};
      target.onended=()=>{
        if(target!==audio)return;
        if(autoNext)void start(id,'auto');
        else stop();
      };
      target.onerror=()=>{if(target===audio)stop('error');};
      target.src='hazel-song://audio/'+id;
      await model.sing(target,track);
      if(serial===token)await resume(target,token);
    }catch(_){if(serial===token)stop('error');}
  }
  function command({op,id:chosen,fraction}){
    switch(op){
      case 'play':void start(chosen,'play');break;
      case 'prev':case 'next':void start(id,op);break;
      case 'toggle':
        if(phase==='playing'&&audio){
          phase='paused';
          audio.pause();model.singingVoice(false);publish();
        }else if(phase==='paused'&&audio){
          phase='loading';publish();
          void resume(audio,serial);
        }
        break;
      case 'seek':
        if(audio&&Number.isFinite(audio.duration)&&audio.duration>0){
          audio.currentTime=audio.duration*fraction;
          publish();
        }
        break;
      case 'stop':stop();break;
      case 'reset':id='';stop();break;
    }
  }
  return {command,stop,
    get active(){return phase==='playing'||phase==='paused'||phase==='loading';},
    configure(settings){autoNext=settings.singNext;},
    report(enabled){reporting=enabled;if(enabled)publish();}
  };
}
