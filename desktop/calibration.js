'use strict';
window.petModel=(()=>{
  const expressions=[
    ['neutral','自然'],['smile','微笑'],['wink','眨单眼'],['curious','歪头'],['listen','倾听']
  ];
  const p={...autoPose(0),x:0,y:0,z:0,rig:makeRig(0,0,0)};
  let x=0,y=0,canvas,emotion='neutral',changed=0,end=0,resume='neutral';
  function expression(key){
    if(expressions.some(pair=>pair[0]===key)){emotion=key;changed=performance.now();}
  }
  return {
    expressions,
    async init(view){canvas=view;getRenderer(canvas);state.eyewear=0;},
    aim(u,v){x=u;y=v;},
    expression,
    glasses(value){if([0,1,2].includes(value))state.eyewear=value;},
    say(reply,previous){resume=previous;end=performance.now()+Math.min(8000,1400+reply.text.length*112);expression('smile');},
    stop(){if(end)expression(resume);end=0;},
    draw(now,dt){
      if(end&&now>end)this.stop();
      const normal=autoPose(now*.001);
      const u=arClamp((now-changed)/730,0,1);
      if(emotion==='wink')normal.eyes[0]*=1-arSmoothstep(2*Math.sin(Math.PI*u)**2);
      if(emotion==='listen')normal.eyes=normal.eyes.map(n=>n*.82);
      Object.assign(normal,{x:x*24.5,y:y*22,z:emotion==='curious'?-13:x*4,gaze:x,
        smile:emotion==='smile'?1:.62,open:end?.18+.7*Math.abs(Math.sin(now/98)):.055});
      changePose(p,normal,dt);
      const scale=Math.min(canvas.width/451,canvas.height/493);
      renderer.begin(scale,canvas.width/2,canvas.height/2-263*scale);
      drawBuoy(p);
    }
  };
})();
