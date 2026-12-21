'use strict';

// Version, angles, two lids, mouth, gaze, smile, optics and six spring
// samples. Unassigned entries stay zero so old stages can reject reuse.
const FRAME_LENGTH=40;
function encodePose(p){
  const out=[1,p.x,p.y,p.z,...p.eyes,p.open,p.gaze,p.smile,state.eyewear,...twinKeys.map(k=>phys[k])];
  return out.concat(Array(FRAME_LENGTH-out.length).fill(0));
}

function decodePose(frame){
  if(!Array.isArray(frame)||frame.length!==FRAME_LENGTH||!frame.every(Number.isFinite))return null;
  const [version,x,y,z,left,right,open,gaze,smile,optic]=frame;
  if(version!==1||Math.abs(x)>25||Math.abs(y)>25||Math.abs(z)>20||
      [left,right,open,smile].some(value=>value<0||value>1)||Math.abs(gaze)>1||
      ![0,1,2].includes(optic)||frame.slice(10,16).some(n=>Math.abs(n)>23)||
      frame.slice(16).some(n=>n!==0))return null;
  state.eyewear=optic;
  twinKeys.forEach((key,index)=>{phys[key]=frame[10+index];});
  return {x,y,z,eyes:[left,right],open,gaze,smile,rig:makeRig(x,y,z)};
}

function autoPose(t){
  const pulse=Math.sin(.87*t);
  const blink=1-Math.exp(-Math.pow(((t+1.8)%3.6-1.8)/.071,2));
  return {
    x:24.8*pulse,y:10*Math.sin(1.74*t+.38),z:6.5*Math.sin(.87*t-.7),
    gaze:.66*Math.sin(.87*t+.38),eyes:[blink,blink],open:.045+.035*Math.cos(1.76*t),smile:.81
  };
}

function changePose(p,goal,dt){
  const fraction=1-Math.exp(-18*dt);
  const previous=p.gaze;
  for(const key of ['x','y','z','gaze'])p[key]=mix(p[key],goal[key],fraction);
  phys.gazeVx=arClamp((p.gaze-previous)/dt,-12,12);
  p.eyes=goal.eyes.slice();p.open=goal.open;p.smile=goal.smile;
  p.rig=makeRig(p.x,p.y,p.z);
  followTwinSupports(p.rig,dt,1);
  return p;
}
