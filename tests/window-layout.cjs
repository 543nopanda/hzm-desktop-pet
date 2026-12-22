'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const test=require('node:test');
const {place,moveDrag}=require('../hazel/desktop/window-layout.cjs');
const screens=[
  {id:1,scaleFactor:1.25,bounds:{x:-1536,y:-85},workArea:{x:-1496,y:-85,width:1496,height:814}},
  {id:2,scaleFactor:1.5,bounds:{x:0,y:0},workArea:{x:0,y:0,width:1280,height:668}},
  {id:3,scaleFactor:1.75,bounds:{x:1280,y:0},workArea:{x:1280,y:40,width:1098,height:550}}
];

test('both standalone apps use the same geometry',()=>{
  const src=rel=>fs.readFileSync(path.join(__dirname,'..',rel,'window-layout.cjs'),'utf8');
  assert.equal(src('desktop'),src('hazel/desktop'));
});
test('placement is stable, fits the work area and accepts negative monitor coordinates',()=>{
  for(const display of screens){
    const area=display.workArea;
    for(let n=60;n<=200;n++){
      const size=place(display,n/100);
      for(const corner of [-5000,5000]){
        const at=place(display,n/100,corner,corner);
        assert.equal(at.width,size.width);
        assert.equal(at.height,size.height);
        assert(at.x>=area.x&&at.x+at.width<=area.x+area.width);
        assert(at.y>=area.y&&at.y+at.height<=area.y+area.height);
      }
    }
  }
});
test('moving across displays and back never feeds rounded dimensions into a new move',()=>{
  let last,calls=0;
  const win={setBounds(b){last=b;calls++;}};
  const anchor={x:0,y:0,left:0,top:0};
  const p={x:82,y:53};
  moveDrag(win,anchor,p,screens[1],.8);
  const orig=last;
  for(let i=0;i<100;i++)moveDrag(win,anchor,p,screens[1],.8);
  assert.equal(calls,1);
  moveDrag(win,anchor,{x:-840,y:222},screens[0],.8);
  assert(last.x<0);
  moveDrag(win,anchor,p,screens[1],.8);
  assert.deepEqual(last,orig);
});
