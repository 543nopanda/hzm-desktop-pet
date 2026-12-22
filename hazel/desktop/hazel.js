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
  return {init,expressions,expression,stop,say,
    configure:setPetStyle,motion:playPetMotion,endMotion:stopRoutine,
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
