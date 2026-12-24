'use strict';
// Exercise the shipped 02-Chat schema and Electron's offline reader in a
// temporary install. The reader never touches the developer's real profile.
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {execFileSync}=require('node:child_process');
const {EventEmitter}=require('node:events');
const http=require('node:http');
const vm=require('node:vm');

test('history remains readable while the local assistant is stopped',async t=>{
  const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'pet-room-'));
  t.after(()=>fs.rmSync(tmp,{recursive:true,force:true}));
  const app=path.join(tmp,'resources','app');
  const folder=path.join(tmp,'vendor','Hzm-AI-Bot','user_memory');
  fs.mkdirSync(app,{recursive:true});
  for(const name of ['offline-history.cjs','service.cjs'])
    fs.copyFileSync(path.join(__dirname,'../hazel/desktop',name),path.join(app,name));
  const service=require(path.join(app,'service.cjs'));
  const unavailable=Object.assign(new Error('offline'),{code:'ECONNREFUSED'});
  t.mock.method(http,'request',opts=>{
    assert.equal(opts.host,'127.0.0.1');
    assert.equal(opts.port,8767);
    const req=new EventEmitter();
    req.setTimeout=()=>{};
    req.end=()=>req.emit('error',unavailable);
    return req;
  });
  assert.deepEqual(await service.conversation('page',{}),{ok:false});
  assert(!fs.existsSync(folder));
  execFileSync('python',['-B','-X','utf8','-c',`
import sys
from pathlib import Path
from chat_history import ChatHistory
folder = Path(sys.argv[1])
db = ChatHistory(folder, "amadeus_web_user")
for n in range(28):
    db.append("消息 " + str(n), "[smile] 回复 " + str(n), 1000+n)
ChatHistory(folder, "other").append("其他会话", "不得出现", 999)
`,folder],{cwd:path.resolve(__dirname,'../bridge')});
  const file=path.join(folder,'chat_history.sqlite3');
  const before=fs.readFileSync(file);
  const page=await service.conversation('page',{});
  assert(page.readonly&&page.ok&&page.more);
  assert.equal(page.turns.length,24);
  assert.equal(page.turns.at(-1).reply,'回复 27');
  const opts={thread:page.thread,version:page.version};
  const older=await service.conversation('page',{...opts,before:page.turns[0].id});
  assert.equal(older.turns.length,4);
  assert(!older.more);
  assert.equal(older.turns[0].user,'消息 0');
  const hit=await service.conversation('page',{...opts,query:'消息 27'});
  assert.equal(hit.turns.length,1);
  const nop=await service.conversation('page',{...opts,after:page.turns.at(-1).id});
  assert.deepEqual(nop.turns,[]);
  assert(!('avatar' in nop));
  await assert.rejects(service.conversation('profile',{...opts,clear:true}),{code:'ECONNREFUSED'});
  assert.deepEqual(fs.readFileSync(file),before);
});

test('history playback sends only one saved reply to a ready local voice service',async t=>{
  const service=require('../hazel/desktop/service.cjs');
  const signal=new AbortController().signal;
  const text='可以再听一次吗？';
  const wav=fs.readFileSync(path.join(__dirname,'../voice/model/hazel_ref.wav'));
  const calls=[];
  let health={ok:true,service:'hazel-voice-bridge'},audio=wav;
  t.mock.method(http,'request',(options,respond)=>{
    const req=new EventEmitter();
    req.setTimeout=()=>{};
    req.end=data=>{
      const {host,port,path,method,signal}=options;
      calls.push({host,port,path,method,signal,body:data&&JSON.parse(data)});
      const res=new EventEmitter();
      res.statusCode=200;
      respond(res);
      res.emit('data',path==='/health'?Buffer.from(JSON.stringify(health)):audio);
      res.emit('end');
    };
    return req;
  });
  const local={host:'127.0.0.1',port:8766,signal};
  assert.deepEqual(await service.readReply(text,signal),{audio:wav});
  assert.deepEqual(calls,[
    {...local,path:'/health',method:'GET',body:null},
    {...local,path:'/tts',method:'POST',body:{text}}
  ]);
  audio=Buffer.from('unexpected response');
  assert.deepEqual(await service.readReply(text,signal),{phase:'error'});
  calls.length=0;
  health.ok=false;
  assert.deepEqual(await service.readReply(text,signal),{phase:'offline'});
  health={ok:true,service:'other'};
  assert.deepEqual(await service.readReply(text,signal),{phase:'offline'});
  assert.deepEqual(calls.map(c=>c.path),['/health','/health']);
});

test('long replies prefer sentence boundaries and respect the 400 code point limit',()=>{
  const js=fs.readFileSync(path.join(__dirname,'../hazel/desktop/chat.js'),'utf8');
  const split=vm.runInNewContext(js+'\nreplySegments',{window:{}});
  const first='轻'.repeat(215)+'，',second='松'.repeat(350)+'。',last='🍒'.repeat(120);
  assert.deepEqual([...split(first+second+last)],[first,second,last]);
  const run='😅'.repeat(805);
  const parts=split(run);
  assert.deepEqual(Array.from(parts,p=>Array.from(p).length),[400,400,5]);
  assert.equal(parts.join(''),run);
  assert.deepEqual([...split('  \n  ')],[]);
});
