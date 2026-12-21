'use strict';
// In-process transport for deterministic tests. No network or saved chats.
const test=require('node:test');
const assert=require('node:assert/strict');
const {EventEmitter}=require('node:events');
const {Readable}=require('node:stream');
const http=require('node:http');
const service=require('../desktop/service.cjs');

function transport(t,status,reply){
  const history=[];
  t.mock.method(http,'request',(options,cb)=>{
    const req=new EventEmitter();
    req.setTimeout=()=>{};
    req.end=data=>{
      history.push({options,body:data?data.toString('utf8'):''});
      const payload=options.method==='POST'?reply:status;
      const res=Readable.from([Buffer.from(JSON.stringify(payload))]);
      res.statusCode=200;
      cb(res);
    };
    return req;
  });
  return history;
}

test('an unknown service never receives the text',async t=>{
  const history=transport(t,{chatReady:true});
  assert.equal((await service.ask('测试')).ok,false);
  assert.equal(history.length,1);
  assert.equal(history[0].options.method,'GET');
  assert.equal(history[0].body,'');
});

test('disabled chat stops after the identity check',async t=>{
  const history=transport(t,{app:'hzm-desktop-pet',chatReady:false});
  assert.equal((await service.ask('测试')).ok,false);
  assert.equal(history.length,1);
});

test('one UTF-8 message travels to the selected loopback adapter',async t=>{
  const history=transport(t,{app:'hzm-desktop-pet',chatReady:true},{text:'收到啦'});
  const reply=await service.ask('午安 🌱');
  assert.deepEqual(reply,{ok:true,text:'收到啦'});
  assert.equal(history.length,2);
  assert.equal(history[0].options.path,'/studio/link');
  const {options,body}=history[1];
  assert.equal(options.host,'127.0.0.1');
  assert.equal(options.port,8768);
  assert.equal(options.headers.Origin,'http://127.0.0.1:8768');
  assert.equal(options.headers['Content-Length'],Buffer.byteLength(body));
  assert.equal(options.method,'POST');
  assert.equal(options.path,'/chat');
  assert.deepEqual(JSON.parse(body),{message:'午安 🌱'});
});

test('invalid and oversized responses stay out of the window',async t=>{
  const reply={text:{}};
  transport(t,{app:'hzm-desktop-pet',chatReady:true},reply);
  assert.equal((await service.ask('一')).ok,false);
  reply.text='x'.repeat(80000);
  assert.equal((await service.ask('二')).ok,false);
});
