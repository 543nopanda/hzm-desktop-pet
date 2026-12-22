'use strict';
// Numerical test of both drawing budgets on real viewports. Sample the
// silhouettes at the outside of the patches, even under a tilted crown.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const read=f=>fs.readFileSync(path.join(__dirname,'..','hazel','ui',f),'utf8');
const manifest={...JSON.parse(read('manifest.json')),fringe:JSON.parse(read('fringe.json'))};
const files=['controls','expressions','physics','body','face','mesh','rig','fringe','hair','parts','looks',
  'twintails','accessories','headwear','hats','beret','raccoon','motion'];
const src=files.map(f=>read(f+'.js')).join('\n')+'\n'+read('render.js').split('function displayRig')[0];
function simulate(compact){
  const grid=new Map();
  const report={poses:0,triangles:0,flips:0,worst:1e4,edge:1e4,stats:{},seam:0,lengthError:0};
  state.catEars=false;state.poseLock=true;state.eyewear=2;
  let pose;
  lookCut=(id,rect,n,m,paint,point,opts={})=>{
    const [cols,rows]=compact?(opts.compact||[Math.max(1,Math.round(.4*n)),Math.max(1,Math.round(.4*m))]):[n,m];
    if(!grid.has(id))grid.set(id,new Surface(rect,cols,rows,[0,0,1,1],opts.flow));
    const mesh=grid.get(id);
    mesh.project(point);
    const check=mesh.audit(),q=report.stats[id]??={min:1e6,max:0,flips:0};
    if(q.min>check.min){q.min=check.min;q.pose=pose;}
    q.max=Math.max(q.max,check.max);q.flips+=check.failed;
    report.flips+=check.failed;report.triangles+=check.triangles;
    report.worst=Math.min(report.worst,check.min);
  };
  const cameras=[[390,724,467],[1080,1440,324],[1366,768,740],[420,530,467]];
  for(const cut of ['bob','long','twin'])for(const hat of [1,3]){
    for(const x of [-25,-12,0,12,25])for(const y of [-30,-14,0,14,30])
    for(const z of [-30,0,30])for(const depth of [-1,1])for(const wind of [-1,1]){
      pose=[cut,hat,x,y,z,depth,wind];report.poses++;
      Object.assign(phys,{rootAngle:26*wind,midAngle:-32*wind*depth,tipAngle:38*wind,
        cherryAngle:18*wind*depth});
      state.hairStyle=cut;state.hat=hat;
      const r=evaluateRig(0,x,y,z,0,depth,computeLeanRig(depth,'hybrid'),0,0,0,0);
      r.ribbonA=wind*9;
      r.ribbonB=-11*wind*depth;
      drawHatBack(r);drawHatFront(r);
      const {front,back}=hatRig(r);
      if(hat===3){
        const root=raccoonTailRoot(r,front[0].map);
        const [u,v]=back[0].map(0,0);
        report.seam=Math.max(report.seam,Math.hypot(root[0]-u,root[1]-v));
        let a=u,b=v,length=0;
        for(let i=1;i<=52;i++){
          const [c,d]=back[0].map(0,raccoonLength*i/52);
          length+=Math.hypot(c-a,d-b);
          a=c;b=d;
        }
        const ratio=length/(r.headScale*raccoonLength);
        report.lengthError=Math.max(report.lengthError,Math.abs(1-ratio));
      }else if(hat===1){
        for(const [sx,sy] of [[-112,173],[-132,122],[105,105],[120,74]]){
          const [x,y]=front[0].map(sx,sy);
          const [u,v]=back[0].map(sx,sy);
          report.seam=Math.max(report.seam,Math.hypot(x-u,y-v));
        }
      }
      const marks=hatBounds(r);
      for(const [width,height,h]of cameras){
        const cam=frameModel({width,height},r,h);
        for(const [u,v] of marks){
          const margin=Math.min((cam.x+u*cam.scale)/cam.scale,(width-cam.x)/cam.scale-u,
            v+cam.y/cam.scale);
          if(margin<report.edge){report.edge=margin;report.edgeAt=[...pose,width,height,h];}
        }
      }
    }
  }
  return report;
}
const run=new Function('MANIFEST','compact',src+'\nreturn ('+simulate.toString()+')(compact)');
const totals=[run(manifest,false),run(manifest,true)];
for(const q of totals){
  const {stats,...main}=q;
  console.log(JSON.stringify(main));
  for(const [id,row]of Object.entries(stats))if(row.min<.17||row.max>3.5||row.flips)console.log(id,JSON.stringify(row));
}
for(const q of totals){
  assert.equal(Object.keys(q.stats).length,6);
  assert.equal(q.flips,0);
  assert.ok(q.edge>3&&q.worst>.06);
  assert.ok(q.seam<.001,'sewn edges diverged');
  assert.ok(q.lengthError<.002,'tail length changed with swing');
}

// Round-trip the actual controller and stage codecs. No window or
// socket is required. Exercise old frames and reject invalid mixtures
// before they can overwrite the last good pose.
const link=read('performance.js');
const codec=link.slice(link.indexOf('    const stageKeys='),link.indexOf('    function publishPose('));
function checkWardrobe(assert){
  state.poseLock=true;
  state.frameTime=700;
  state.turnLimit=25;
  const pose=evaluateRig(0,12,-4,3,0,0,computeLeanRig(0,'hybrid'),0,0,0,0);
  const frame=()=>packPose(pose,1,.2,.15,.1);
  const show=packet=>showStageFrame({},packet);
  const classic=frame();
  const count=classic.length;
  const names=['bob','long','twin'];
  const accessories=[0,40,52,58];
  let n=0;
  for(const hairStyle of names)for(const hat of [0,1,3])for(let k=0;k<6;k++){
    const style={hairStyle,hat,starPin:k>=3,eyewear:k%3,catEars:false,outfit:'uniform'};
    Object.assign(state,style);
    const packed=frame();
    const trim=hat?accessories[hat]+k:[0,1,10,3,4,13][k];
    assert.equal(packed[count+3]??0,trim);
    Object.assign(state,{hairStyle:'bob',hat:0,starPin:false,eyewear:0,catEars:true});
    assert.equal(show(packed),true);
    for(const key of Object.keys(style))assert.equal(state[key],style[key],key);
    state.p.ParamPleading=.87;
    const pleading=frame();
    assert.equal(pleading[0],1);
    assert.equal(pleading.length,packed.length+2);
    state.p.ParamPleading=0;
    assert.equal(show(pleading),true);
    assert.equal(state.p.ParamPleading,.87);
    for(const key of Object.keys(style))assert.equal(state[key],style[key],key);
    state.outfit='cream';
    const cream=frame();
    assert.equal(cream.length,pleading.length+1);
    assert.equal(cream[count+2],4);
    state.outfit='uniform';
    assert.equal(show(cream),true);
    assert.equal(state.outfit,'cream');
    assert.equal(state.p.ParamPleading,.87);
    assert.equal(state.hat,hat);
    assert.equal(show(packed),true);
    assert.equal(state.outfit,'uniform');
    assert.equal(state.p.ParamPleading,0);
    n++;
    if(hat){
      const bad=packed.slice();
      bad[count+1]=1;
      assert.equal(show(bad),false);
      assert.equal(state.hat,hat);
    }
  }
  assert.equal(show(classic),true);
  assert.equal(state.hat,0);
  assert.equal(show([...classic,4]),true);
  assert.equal(state.outfit,'cream');
  assert.equal(show([...classic,4,4]),false);
  assert.equal(show(classic),true);
  assert.equal(state.outfit,'uniform');
  for(const value of [0,-1,1.1,NaN,Infinity,'0.5']){
    assert.equal(show([...classic,3,value]),false);
    assert.equal(state.p.ParamPleading,0);
  }
  for(let k=0;k<6;k++){
    assert.equal(show([...classic,0,0,-1,52+k]),true);
    assert.equal(state.hat,0);
    assert.equal(state.eyewear,k%3);
    assert.equal(state.starPin,k>=3);
  }
  for(const code of [2,5]){
    assert.equal(show([...classic,0,0,-1,code]),true);
    assert.equal(state.eyewear,1);
    assert.equal(state.starPin,code===5);
  }
  for(const code of [6,9,11,12,14,21,39,40.5,46,47,48,49,50,51,64,68,NaN,Infinity,-1]){
    assert.equal(show([...classic,0,0,-1,code]),false);
  }
  return n;
}
const roundTrip=new Function('MANIFEST','assert',src+'\nfunction displayRig(){}\n'+codec+
  '\nreturn ('+checkWardrobe.toString()+')(assert)');
console.log('wardrobe round trips',roundTrip(manifest,assert));
