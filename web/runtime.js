'use strict';

const RAD=Math.PI/180, DENSITY=3, CX=0, PIVOT_Y=202;
const MANIFEST={eyes:{r:{center:[-44,198]},l:{center:[44,198]}}};
const materialSheets=new Map();
const state={
  backend:'',eyewear:2,showMesh:false,layerVisible:{'back hair':true},
  trackingHair:1,physGain:1,dragImpulse:0
};
const twinKeys=['twinWestRoot','twinWestMid','twinWestEnd','twinEastRoot','twinEastMid','twinEastEnd'];
const phys={gazeVx:0,ptBounceY:0,twinSupportHistory:null};
for(const key of twinKeys)phys[key]=phys[key+'V']=0;
const mix=(a,b,t)=>a+(b-a)*t;
const arClamp=(v,lo,hi)=>Math.min(hi,Math.max(lo,v));
const arSmoothstep=t=>{const v=arClamp(t,0,1);return v*v*(3-2*v);};

function partCanvas(width,height){
  return Object.assign(document.createElement('canvas'),{width,height});
}
function stops(gradient,entries){
  for(const [t,color] of entries)gradient.addColorStop(t,color);
  return gradient;
}

function lookCut(id,rect,cols,rows,paint,point,options={},flip=false){
  const [left,top,width,height]=rect;
  let img=materialSheets.get(id);
  if(!img){
    img=partCanvas(width*DENSITY,height*DENSITY);
    const g=img.getContext('2d');
    g.setTransform(flip?-DENSITY:DENSITY,0,0,DENSITY,
      -left*DENSITY,-top*DENSITY);
    g.lineJoin='round';g.lineCap='round';
    paint(g);
    materialSheets.set(id,img);
  }
  renderer.surface(id,img,rect,cols,rows,point,{aa:true,...options});
}

function brushLook(g){
  const fill=(d,c,b,w=.84)=>{
    const path=new Path2D(d);
    if(c){g.fillStyle=c;g.fill(path);}
    if(b){g.strokeStyle=b;g.lineWidth=w;g.stroke(path);}
    return path;
  };
  const line=(d,c,w)=>fill(d,null,c,w);
  const wash=(x,y,a,b,colors)=>stops(g.createLinearGradient(x,y,a,b),colors);
  return {fill,line,wash};
}

function headTransform(headX,headY,headRotation,headScale){
  const c=Math.cos(headRotation)*headScale,s=Math.sin(headRotation)*headScale;
  return (x,y,light=1,alpha=1)=>[
    headX+(x-CX)*c-(y-PIVOT_Y)*s,
    headY+(x-CX)*s+(y-PIVOT_Y)*c,light,alpha
  ];
}

function followTwinSupports(r,dt,pursuit){
  const previous=phys.twinSupportHistory;
  const history=[];
  const count=Math.max(1,Math.ceil(dt*120-1e-8));
  for(const j of [0,3]){
    const side=j===0?-1:1;
    const support=twinSupport(r,side);
    const last=previous?.[j]??support;
    const vx=arClamp((support.x-last.x)/dt,-620,620);
    const vy=arClamp((support.y-last.y)/dt,-620,620);
    const yaw=arClamp((r.yaw-(last.yaw??r.yaw))*30/dt,-230,230);
    const v=vx+side*.23*vy+.61*yaw+pursuit*state.trackingHair*14*phys.gazeVx;
    const h=dt/count;
    let mean=last.mean??0;
    for(let i=0;i<count;i++){
      const drive=.021*v+.044*(v-mean);
      stepTwinHair(h,j,drive);
      mean+=(v-mean)*-Math.expm1(-10*h);
    }
    history[j]={x:support.x,y:support.y,yaw:r.yaw,mean};
  }
  phys.twinSupportHistory=history;
}

function stepTwinHair(dt,j,drive){
  const side=j===0?-1:1;
  let target=9.1*Math.tanh((drive*state.physGain+state.dragImpulse*(2.4+.4*side))/9.1);
  for(let k=0;k<3;k++){
    const id=twinKeys[j+k],speed=id+'V';
    const w=(k===0?20.8:k===1?15.1:11.9)*(1+side*(k===2?.065:.041));
    const damp=k===0?.69:k===1?.54:.468;
    const a=(target-phys[id])*w*w-2*damp*w*phys[speed];
    phys[speed]+=a*dt;
    const next=phys[id]+phys[speed]*dt;
    phys[id]=arClamp(next,-23,23);
    if(next!==phys[id])phys[speed]=0;
    target=phys[id]*(k===0?1.37:1.19)-phys[speed]*(k===0?.013:.012);
  }
}
