'use strict';

const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');

const files=['runtime','mesh','locks','optics','avatar','pose'];
const source=files.map(name=>fs.readFileSync(path.join(__dirname,'..','web',name+'.js'),'utf8')).join('\n');
function checks(){
  const panels=[-1,1].map(side=>{
    const mesh=new Surface([-tailWidth/2,0,tailWidth,tailLength],14,tailCount,[0,0,1,1],tailFlow());
    return {mesh,side};
  });
  let checked=0,triangles=0,maxBend=0;
  function sample(rig){
    for(const {side,mesh} of panels){
      const {outer,trim,stations}=twinProjection(rig,side);
      assert.equal(stations.length,tailCount+1);
      const root=outer(0,0),anchor=trim(0,0);
      assert.ok(Math.hypot(root[0]-anchor[0],root[1]-anchor[1])<.0001);
      mesh.project(outer);
      const report=mesh.audit();
      assert.equal(report.failed,0);
      assert.ok(mesh.vertices.every(Number.isFinite));
      triangles+=report.triangles;
    }
    const {centres,map}=spectaclePose(rig,facePose(rig));
    for(const c of centres)assert.ok(c.width>0&&map(c)(0,0).every(Number.isFinite));
    checked++;
  }
  for(const x of [-25,-12,0,12,25])for(const y of [-25,0,25])for(const z of [-20,0,20])sample(makeRig(x,y,z));
  const p={x:0,y:0,z:0,gaze:0};
  for(let i=0;i<360;i++){
    const goal=i<180?autoPose(i/60):autoPose(0);
    changePose(p,goal,1/60);
    if(i%3===0)sample(p.rig);
    const packet=encodePose(p);
    assert.equal(packet.length,40);
    maxBend=Math.max(maxBend,...twinKeys.map(k=>Math.abs(phys[k])));
    const remote=decodePose(packet);
    assert.equal(remote.x,p.x);
    assert.deepEqual(encodePose(remote),packet);
    for(const [pos,value] of [[0,2],[1,26],[4,-1],[7,2],[9,4],[15,24],[16,1],[8,NaN]]){
      const bad=packet.slice();bad[pos]=value;
      assert.equal(decodePose(bad),null);
    }
  }
  assert.ok(maxBend>.2);
  assert.ok(twinKeys.every(k=>Math.abs(phys[k])<.01));
  assert.equal(decodePose([]),null);
  console.log({checked,triangles,maxBend,folds:0});
}
vm.runInNewContext(source+'\n('+checks.toString()+')();',{assert,console});
