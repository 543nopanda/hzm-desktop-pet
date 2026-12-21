'use strict';

// Stage units, positive y down. The face and rotors share a pivot but
// lie on different latitudes. A new pose owns one frame of strand data.
function makeRig(x,y,z){
  const yaw=arClamp(x,-25,25)/30, pitch=arClamp(y,-25,25)/30;
  const headRotation=arClamp(z,-20,20)*RAD;
  const headX=11*yaw, headY=202-3*pitch;
  const head=headTransform(headX,headY,headRotation,1);
  return {yaw,pitch,headRotation,headX,headY,head,headScale:1,dz:0};
}

function napeVertex(r,x,y){
  return r.head(x*(1-.038*r.yaw*r.yaw)-3*r.yaw,y+8*r.pitch);
}

function facePose(r){
  const drift=44*r.yaw, lift=-31*r.pitch, curve=4.2*r.yaw*(1+.44*r.pitch);
  const socket=s=>({
    x:drift-4.8*s*r.yaw*r.yaw,
    y:lift-s*curve,
    scale:1-.12*r.yaw*s-.061*r.yaw*r.yaw
  });
  return {a:socket(-1),b:socket(1),nose:[drift+4*r.yaw,211+lift]};
}

// A calibration buoy painted entirely in local coordinates.
function paintHull(g){
  const {fill,line,wash}=brushLook(g);
  fill('M-80 465 L-77 385 Q-75 343 -38 334 H38 Q75 343 77 385 L80 465Z',
    wash(-77,373,70,405,[[0,'#143639'],[.67,'#31585b'],[1,'#122f37']]),'#102e35',2);
  for(const side of [-1,1]){
    g.save();g.scale(side,1);
    fill('M41 355 C86 341 109 370 110 400 Q111 414 98 418 L70 430Z','#163236','#0e292e',2);
    fill('M70 358 Q106 359 115 395 Q119 408 105 412 L85 417Z',
      wash(78,357,114,395,[[0,'#f6f9ee'],[1,'#97c5bc']]),'#15373a',2);
    line('M83 363 Q106 367 111 391','#fffef7',2);
    g.restore();
  }
  fill('M-38 279 H38 V349 Q0 367 -38 349Z','#0f333b','#132d32',2);
  for(const row of [318,327,336])line('M-34 '+row+' q34 10 68 0','#567578',2);
  fill('M-85 448 Q-77 372 -48 342 Q0 366 48 342 Q77 372 85 448 Q86 476 0 477 Q-86 476 -85 448Z',
    wash(-38,352,73,458,[[0,'#fefffa'],[.6,'#d1e8df'],[1,'#8db2ad']]),'#143336',2.6);
  line('M-46 352 Q0 375 46 352','#8fb6ae',1.8);
  fill('M-17 399 L0 382 L17 399 L0 416Z','#144344');
  fill('M-9 399 L0 390 L9 399 L0 408Z','#ffb56d');
  for(const x of [-12,-4,4,12])line('M'+x+' 434v9','#6d968d',2.7);
}

function paintShell(g){
  const {fill,line,wash}=brushLook(g);
  const hull='M-131 182 C-131 94 -82 59 0 59 C82 59 131 94 131 182 L131 218 C131 286 75 314 0 314 C-75 314 -131 286 -131 218Z';
  fill(hull,wash(-47,63,42,312,[[0,'#ffffff'],[.42,'#ebf3e9'],[.83,'#b1d1c7'],[1,'#779d97']]),'#142f36',2.5);
  line('M-118 147 Q-110 78 -22 69','#fff',4);
  line('M-116 255 Q-92 300 -5 303','#8eb7b2',1.5);
  line('M65 82 Q90 90 103 114','#c6dbd3',1.8);
  for(const s of [-1,1]){
    g.save();g.scale(s,1);
    line('M119 191 Q130 193 132 191 M118 199 Q130 201 132 199','#547477',2);
    g.restore();
  }
}

function paintPort(g){
  const {fill,line,wash}=brushLook(g);
  const port='M-96 1 Q-96 -57 -63 -64 Q-30 -72 0 -71 Q30 -72 63 -64 Q96 -57 96 1 Q96 59 57 68 Q0 79 -57 68 Q-96 59 -96 1Z';
  fill(port,'#8dada2','#5f877f',1.5);
  g.save();g.scale(.956,.939);
  fill(port,wash(-16,-61,15,68,[[0,'#315759'],[.6,'#12343a'],[1,'#0c292f']]),'#15292f',2);
  line('M-86 -23 Q-84 -53 -49 -57 Q-12 -62 14 -60','#76a29d',2.2);
  line('M52 59 Q82 56 86 29','#315c59',2);
  g.restore();
}

function paintCoupling(g){
  const {fill,line,wash}=brushLook(g);
  fill('M-23 0a23 23 0 1 0 46 0a23 23 0 1 0 -46 0',
    wash(0,-22,0,23,[[0,'#ffe8ab'],[.66,'#ffaf65'],[1,'#c46433']]),'#182f35',2.4);
  fill('M-14 0a14 14 0 1 0 28 0a14 14 0 1 0 -28 0','#203b3e','#b3683a',1);
  fill('M-7 0a7 7 0 1 0 14 0a7 7 0 1 0 -14 0','#a1ffe6');
  line('M-17 -6 Q-11 -20 3 -18','#fff9e6',2.5);
}

function drawBuoy(pose){
  const {rig:r,eyes,open,gaze,smile}=pose;
  const f=facePose(r),yaw=r.yaw;
  const h=(u,v)=>[u+3*yaw,v,1,1];
  drawTwinFalls(r);
  lookCut('hull',[-126,275,252,210],3,4,paintHull,h);
  for(const side of [-1,1]){
    const {trim}=twinProjection(r,side);
    lookCut('hub'+side,[-27,-27,54,54],2,2,paintCoupling,trim);
  }
  lookCut('shell',[-138,54,276,266],10,10,paintShell,(x,y)=>{
    const depth=Math.max(0,1-(x/134)**2-((y-183)/132)**2);
    return r.head(x+7*depth*yaw,y-8*depth*r.pitch,1-.055*yaw*x/134);
  });
  const mx=f.nose[0]-4*yaw,my=f.nose[1]-13;
  const width=1-.083*yaw*yaw;
  const local=(x,y)=>r.head(mx+x*width-.063*yaw*y,my+y-.044*yaw*x);
  lookCut('port',[-100,-78,200,156],6,5,paintPort,local);
  if(state.eyewear!==2){
    for(const [i,side] of [[0,-1],[1,1]]){
      const anchor=i?f.b:f.a;
      const x=side*44+anchor.x+gaze*5, y=198+anchor.y;
      const height=.09+.91*eyes[i];
      lookCut('eye'+side,[-12,-21,24,42],1,1,g=>{
        const {fill}=brushLook(g);
        fill('M-10 -9a10 10 0 0 1 20 0V9a10 10 0 0 1 -20 0Z','#b2ffe4');
        fill('M-6 -10a5 5 0 0 1 10 0a5 5 0 0 1 -10 0','#fff');
      },(u,v)=>r.head(x+u*anchor.scale,y+v*height));
    }
  }
  if(state.eyewear)drawEyewear(r,f);
  lookCut('voice',[-19,-14,38,28],6,3,g=>{
    const {fill}=brushLook(g);
    fill('M-16 0 Q-16 -11 0 -11 Q16 -11 16 0 Q16 11 0 11 Q-16 11 -16 0','#ffbe71');
  },(x,y)=>local(x,42+y*(.19+.8*open)+smile*(1-x*x/280)*5));
  if(state.showMesh)drawWire();
}

function drawWire(){
  const layer=document.querySelector('#wire');
  if(!layer)return;
  const {width,height}=renderer.canvas;
  if(layer.width!==width||layer.height!==height){layer.width=width;layer.height=height;}
  const g=layer.getContext('2d'),{x,y,scale}=renderer.camera;
  g.resetTransform();g.clearRect(0,0,width,height);g.setTransform(scale,0,0,scale,x,y);
  for(const id of renderer.drawn){
    const m=renderer.cache.get(id),v=m.vertices,ix=m.indices;
    g.strokeStyle=id.startsWith('twin-')?'#1259576b':'#56c3ac9e';
    g.lineWidth=.72/scale;g.beginPath();
    for(let i=0;i<ix.length;i+=3){
      const a=ix[i]*6,b=ix[i+1]*6,c=ix[i+2]*6;
      g.moveTo(v[a],v[a+1]);g.lineTo(v[b],v[b+1]);g.lineTo(v[c],v[c+1]);g.closePath();
    }
    g.stroke();
  }
}
