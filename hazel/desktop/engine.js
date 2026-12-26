'use strict';

// Reuse the same UV flow and silhouette as the studio. At desktop scale
// project fewer interior points, retaining the narrow guide rails.
function tunePetRenderer(stage){
  const surface=stage.surface.bind(stage);
  stage.surface=(key,img,rect,cols,rows,map,options={})=>{
    if(!stage.gl){
      // Canvas 2D clips and transforms each triangle separately. Use a
      // smaller lattice for the desktop preview, leaving small patches and
      // the full-detail mode intact. No changes to artwork, UV flow or pose.
      const base=options.compact??[cols,rows].map(n=>Math.max(1,Math.round(n*.4)));
      const ratio=state.petMesh>=.7?1:state.petMesh<.4?.36:.5;
      const compact=base.map(n=>Math.min(n,Math.max(5,Math.ceil(n*ratio))));
      return surface(key,img,rect,cols,rows,map,{...options,compact});
    }
    const compact=options.compact||[];
    const axes=[cols,rows].map((n,i)=>{
      if(n<=8)return n;
      const min=options.flow?.strand&&i===0?Math.min(n,11):7;
      return Math.min(n,Math.max(min,compact[i]||0,Math.ceil(n*state.petMesh)));
    });
    return surface(key,img,rect,axes[0],axes[1],map,options);
  };
}

const PET_DURATIONS={
  full:ROUTINE_DURATION,turn:TURN_SWEEP.at(-1)[0],twist:TWIST_DURATION,
  pitch:PITCH_SWEEP.at(-1)[0],fringe:FRINGE_DURATION,sway:SWAY_DURATION,
  encore:ENCORE.at(-1)[0],rest:REST_SWEEP.at(-1)[0],ma:MA_PHRASE.at(-1)[0],
  sweep:HAIR_SWEEP.at(-1)[0]
};

function stopRoutine(){
  const prev=state.routine;
  if(!prev)return;
  state.routine=null;
  state.p={...prev.snapshot};
  state.trackingX=state.trackingY=0;
  state.pointerVelocity={};
  state.exprTransition=null;state.gesture=null;
  phys.depthTarget=0;
  applyExpression('neutral',{animate:false});
}

function playPetMotion(kind){
  if(!Object.hasOwn(PET_DURATIONS,kind))return;
  stopRoutine();
  applyExpression('neutral',{animate:false});
  const now=performance.now();
  state.routine={kind,start:now,origin:now,elapsed:0,anchor:0,rate:state.petRate||1,tick:-1,
    loop:!!state.petLoop,duration:PET_DURATIONS[kind],snapshot:{...state.p},track:state.mouseTrack,
    camera:'portrait',lockCamera:true,gaze:[state.trackingX,state.trackingY]};
  state.gesture=null;phys.depthTarget=null;
}

function setPetStyle(config){
  const d=state.routine;
  if(d){
    const now=performance.now();
    d.anchor=routineTime(d,now);d.start=now;d.rate=config.speed;d.loop=config.loop;
    if(!d.loop&&d.anchor>d.duration){
      const cycles=Math.floor(d.anchor/d.duration);
      d.anchor-=cycles*d.duration;
      d.elapsed=d.anchor;d.tick=Math.floor(d.anchor*PLAYBACK_HZ);
    }
  }
  const hat=Number.isInteger(config.hat)&&hatKinds[config.hat]?config.hat:0;
  const ears=!hat&&!!config.ears;
  if(ears&&!state.catEars)state.earCue=state.frameTime;
  if(!ears)state.earCue=null;
  Object.assign(state,{hairStyle:config.hair,hat,starPin:config.pin,catEars:ears,
    outfit:config.outfit==='cream'?'cream':'uniform',
    autoBlink:config.blink,breath:config.breath,petRate:config.speed,petLoop:config.loop,
    swayGain:config.sway,physGain:config.physics,turnLimit:config.turn,
    shotHeight:config.view,eyewear:config.glasses,fringeShadow:config.shadow,
    neckShadow:config.shadow,trackingHair:config.hairMotion});
  const mesh=config.quality==='detail'?.77:config.quality==='eco'?.37:.47;
  if(state.petMesh!==mesh){
    state.petMesh=mesh;
    // Geometry buffers are keyed by mesh. Release the old set on mode changes.
    for(const m of renderer.cache.values()){
      const vao=renderer.buffers?.get(m);
      if(vao&&renderer.gl){
        renderer.gl.deleteVertexArray(vao.array);
        renderer.gl.deleteBuffer(vao.data);renderer.gl.deleteBuffer(vao.indices);
        renderer.buffers.delete(m);
      }
    }
    renderer.cache.clear();
  }
}
