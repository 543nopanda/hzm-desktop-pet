'use strict';
// Deform the actual dress lattice under opposing shoulder, hip, arm
// and head controls. Exercise both budgets, including transparent cells.
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const read=f=>fs.readFileSync(path.join(__dirname,'..','hazel','ui',f),'utf8');
const manifest={...JSON.parse(read('manifest.json')),fringe:JSON.parse(read('fringe.json'))};
const src=['controls','expressions','physics','body','face','mesh','rig','cream','parts','fringe','hair',
  'looks','twintails','accessories','headwear','hats','beret','raccoon','motion']
  .map(k=>read(k+'.js')).join('\n')+'\n'+read('render.js').split('function displayRig')[0];

function sweep(){
  state.outfit='cream';state.poseLock=true;
  const report={poses:0,failed:0,min:Infinity,max:0,feet:0,clearance:Infinity};
  const sheets=[[78,110],[40,57]].map(([n,m])=>new Surface(creamBounds,n,m,[0,0,1,1],creamFlow));
  for(const side of [-1,0,1])for(const pitch of [-1,1])for(const roll of [-1,1])
  for(const body of [-1,1])for(const lift of [-1,1])for(const depth of [-1,1])
  for(const wind of [-1,1]){
    Object.assign(state.p,{ParamArmR:-body,ParamArmL:lift,ParamWaist:-body,
      ParamBodyAngleY:10*depth,ParamBodyAngleZ:7*roll,ParamShoulder:lift,ParamShoulderTilt:pitch});
    state.hat=side>0?1:side<0?3:0;
    const r=evaluateRig(0,25*side,30*pitch,30*roll,10*body,depth,
      computeLeanRig(depth,'hybrid'),.75*wind,6*wind,4*lift,0);
    r.turnLag=wind*.53;
    r.tie=11*wind;
    for(const mesh of sheets){
      mesh.project((x,y)=>creamVertex(r,x,y));
      const check=mesh.audit();
      report.failed+=check.failed;
      if(check.min<report.min){
        report.min=check.min;
        report.at=[side,pitch,roll,body,lift,depth,wind,mesh.cols];
      }
      report.max=Math.max(report.max,check.max);
    }
    for(const sign of [-1,1]){
      const x=CX+sign*68,y=1590,[u,v]=creamVertex(r,x,y);
      report.feet=Math.max(report.feet,Math.hypot(x-u,y-v));
    }
    for(const [width,height,h]of [[420,530,1000],[390,724,1650],[1920,1080,1000]]){
      const cam=frameModel({width,height},r,h);
      const marks=[[CX-330,817],[CX+330,817],[CX-191,848],[CX+191,848],[CX,877]];
      if(h>1300)marks.push([CX-76,1594],[CX+76,1594]);
      const edge=(u,v)=>Math.min(u+cam.x/cam.scale,(width-cam.x)/cam.scale-u,
        v+cam.y/cam.scale,(height-cam.y)/cam.scale-v);
      report.clearance=Math.min(report.clearance,cam.crown-cam.top);
      if(state.hat)for(const [x,y] of hatBounds(r)){
        report.clearance=Math.min(report.clearance,edge(x,y));
      }
      for(const mark of marks){
        const [u,v]=creamVertex(r,...mark);
        report.clearance=Math.min(report.clearance,edge(u,v));
      }
    }
    report.poses++;
  }
  return report;
}
const report=new Function('MANIFEST',src+'\nreturn ('+sweep.toString()+')()')(manifest);
console.log(JSON.stringify(report));
assert.equal(report.failed,0);
assert.ok(report.min>.03);
assert.ok(report.feet<1e-5);
assert.ok(report.clearance>2);
