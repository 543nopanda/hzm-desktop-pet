'use strict';

window.petModel=(()=>{
  let canvas=null,restore='neutral',finish=0,ctx=null,src=null,analyser=null;
  const clean=v=>Number.isFinite(v)?arClamp(v,-1,1):0;
  const expressions=Object.entries(FACE).map(([key,value])=>[key,value.label]);
  const expression=key=>{if(Object.hasOwn(FACE,key))applyExpression(key);};
  const image=(key,file)=>{
    if(IMAGES_B64[file]){
      const i=new Image();i.src=IMAGES_B64[file];loadedImgs[key]=i;
    }
  };

  async function init(view){
    canvas=view;
    for(const layer of MANIFEST.layers){
      state.layerVisible[layer.name]=true;image(layer.name,layer.file);
    }
    for(const key of ['jelly','wear/raccoon','wear/cream',...MANIFEST.overrides.map(k=>'override/'+k)])image(key,key+'.png');
    if(fringe.packed)for(const key of ['crown',...fringeLocks.map(f=>f.key)])image(key,key+'.png');
    await Promise.all(Object.values(loadedImgs).map(bitmap=>bitmap.decode()));
    prepareDetails();state.categories=configureParts();
    applyExpression('neutral',{animate:false});
    Object.assign(state,{camera:'portrait',shotHeight:572,mouseTrack:true,hairStyle:'bob',catEars:false,
      starPin:false,eyewear:0,swayGain:.36,turnLimit:25,ready:true});
    state.petMesh=.47;
    lastTime=performance.now();tunePetRenderer(getRenderer(view));
  }
  function stop(){
    if(finish)expression(restore);
    finish=0;phys.depthTarget=0;
    if(src)src.disconnect();
    if(analyser)analyser.disconnect();
    src=null;analyser=null;
    Object.assign(amadeus,{speaking:false,speechBeat:0,analyser:null,activeAudioEl:null,
      waveform:null,freqData:null,mouthEnv:0,beatIndex:-1,timeline:[]});
  }
  function say(reply,previous,audio){
    const first=Object.hasOwn(FACE,reply.expr)?reply.expr:'softsmile';
    restore=previous||'neutral';
    const timeline=Array.isArray(reply.timeline)&&reply.timeline.length?
      reply.timeline.filter(v=>Object.hasOwn(FACE,v.expr)):buildClientTimeline(reply.text,first,reply.vad);
    if(!timeline.length)timeline.push({start_ratio:0,expr:first});
    const duration=audio&&Number.isFinite(audio.duration)?audio.duration*1000+300:
      Math.max(1350,Math.min(15000,reply.text.length*175));
    const now=performance.now();
    finish=now+duration;
    Object.assign(amadeus,{speaking:true,speechStartTime:now,speechEstDurationMs:duration,speechPeak:.08,
      timeline,beatIndex:0});
    for(const key of ['valence','arousal','dominance','intensity'])
      if(Number.isFinite(reply.vad?.[key]))amadeus.vadTarget[key]=clean(reply.vad[key]);
    expression(timeline[0].expr);phys.depthTarget=reply.lean?.55:0;
    if(audio){
      try{
        ctx??=new AudioContext();
        if(ctx.state==='suspended')ctx.resume().catch(()=>{});
        src=ctx.createMediaElementSource(audio);
        analyser=ctx.createAnalyser();analyser.fftSize=1024;analyser.smoothingTimeConstant=.35;
        src.connect(analyser);analyser.connect(ctx.destination);
        Object.assign(amadeus,{activeAudioEl:audio,analyser,audioCtx:ctx,
          waveform:new Float32Array(analyser.fftSize),freqData:new Uint8Array(analyser.frequencyBinCount)});
      }catch(_){if(src&&ctx)src.connect(ctx.destination);}
    }
  }
  let volume=.65;
  function configure(options){
    setPetStyle(options);
    amadeus.singMicEnabled=options.singMic;
    amadeus.singExprEnabled=options.singExpr;
    volume=options.singVolume;
    if(amadeus.singGain)amadeus.singGain.gain.setTargetAtTime(volume,ctx.currentTime,.02);
  }
  function sing(audio,track){
    const a=amadeus;
    ctx??=new AudioContext();
    restore=state.expr;
    a.audioCtx=ctx;
    a.activeAudioEl=audio;
    a.singTrackData=track.curve;
    a.singMood=track.mood;
    a.nextSingExprAt=performance.now()+2600;
    a.singing=true;
    a.speaking=false;
    a.singFloor=.08;
    a.singPeak=.42;
    a.audioSource=ctx.createMediaElementSource(audio);
    connectSingingAudio(a,volume);
    if(a.singExprEnabled){
      const palette=SING_MOOD_PALETTES[track.mood]||SING_MOOD_PALETTES.warm;
      applyExpression(palette[0],{animate:true,duration:340,gestureScale:.45});
    }
    return ctx.state==='suspended'?ctx.resume():undefined;
  }
  function endSong(){
    if(!amadeus.singing)return;
    releaseSpeech();
    expression(restore);
  }
  return {init,expressions,expression,stop,say,sing,singingVoice:setSingingVoice,endSong,
    configure,motion:playPetMotion,endMotion:stopRoutine,
    report:()=>({expr:state.expr,motion:state.routine?.kind||'',paused:!!state.routine?.paused}),
    pause(){
      const d=state.routine;if(!d)return;
      d.anchor=routineTime(d,performance.now());d.start=performance.now();d.paused=!d.paused;
    },
    backend:()=>state.backend,
    isSmiling:()=>state.expr==='smile'&&state.p.ParamMouthForm>.3,
    aim(x,y){state.targetMouse.x=clean(x)*.73;state.targetMouse.y=clean(y)*.59;},
    glasses(k){if([0,1,2].includes(k))state.eyewear=k;},
    draw(now){
      if(finish&&now>finish)stop();
      renderSingleFrame(now,true);
    }
  };
})();
