'use strict';
// Exercise the real browser cache without depending on a browser, chat API or log.
const test=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path'),fs=require('node:fs'),vm=require('node:vm');
const js=fs.readFileSync(path.join(__dirname,'../hazel/ui/conversation.js'),'utf8');

function fixture(storage=new Map(),api=null,capacity=Infinity){
  let restored=[],notification,reload;
  const warnings=[];
  const location=api?{protocol:'http:'}:{protocol:'file:',pathname:'/demo.html'};
  const localStorage={
    getItem:key=>storage.get(key)??null,
    setItem(key,value){
      if(value.length>capacity)throw Object.assign(Error('quota'),{name:'QuotaExceededError'});
      storage.set(key,value);
    },
    removeItem:key=>storage.delete(key)
  };
  const window={addEventListener(type,fn){if(type==='storage')notification=fn;}};
  const create=vm.runInNewContext(js+'\ncreateStudioHistory',{location,localStorage,window,fetch:api,AbortSignal});
  const history=create({shared:!!api,warn:msg=>warnings.push(msg),restore:rows=>{restored=rows.slice();}});
  history.listen(()=>{reload=true;});
  return {history,storage,warnings,get rows(){return restored;},refresh(){
    notification({key:[...storage.keys()][0]});return reload;
  }};
}

test('a file keeps completed pairs, drafts and the avatar without logs or any fetch',async()=>{
  const a=fixture(),db=a.history;
  const field={value:'',addEventListener(event,fn){this[event]=fn;}};
  db.bindDraft('chat',field);
  field.value='还没发出去';field.input();
  db.remember('称呼我为小花','好呀。',Date.now(),{api_key:'do-not-record'});
  db.remember('窗外下雨了','记得带伞🌱',Date.now());
  await db.update({avatar:'data:image/png;base64,AAAA',thread:'browser'});
  assert(!JSON.stringify([...a.storage.values()]).includes('do-not-record'));
  const b=fixture(a.storage);
  assert.equal(b.rows.length,2);
  assert.equal(b.rows[1].reply,'记得带伞🌱');
  const loaded=await b.history.page({query:'小花'});
  assert.equal(loaded.turns.length,1);
  assert.equal(loaded.avatar,'data:image/png;base64,AAAA');
  const restored={value:'',addEventListener(){}};
  const record=b.history.bindDraft('chat',restored);
  assert.equal(restored.value,'还没发出去');
  restored.value='';record();
  await b.history.update({clear:true,thread:'browser'});
  assert(a.refresh());
  assert.equal(a.rows.length,0);
  assert.equal(fixture(a.storage).rows.length,0);
});

test('history is bounded, paginated and still works when quota is low',async()=>{
  const f=fixture();
  for(let i=0;i<215;i++)f.history.remember('第'+i+'轮','早上好',Date.now());
  const g=fixture(f.storage);
  assert.equal(g.rows.length,200);
  assert.equal(g.rows[0].user,'第15轮');
  const last=await g.history.page({});
  assert.equal(last.turns.length,24);
  const older=await g.history.page({thread:last.thread,before:last.turns[0].id});
  assert(older.turns.at(-1).id<last.turns[0].id);
  const small=fixture(f.storage,null,1800);
  small.history.remember('新消息','可见',Date.now());
  const shrunk=fixture(f.storage);
  assert(shrunk.rows.length<200);
  assert.equal(shrunk.rows.at(-1).user,'新消息');
  const blocked=fixture(new Map(),null,0);
  blocked.history.remember('消息','这次仅在内存中',Date.now());
  const fallback=await blocked.history.page({});
  assert(fallback.volatile);
  assert.equal(fallback.turns.length,1);
  assert.equal(blocked.warnings.length,1);
  const broken=fixture(new Map([['hazel.conversation.v1:/demo.html','{']]));
  assert.equal(broken.warnings.length,1);
  assert.equal(broken.rows.length,0);
});

test('merge shared IDs once, keep browser-only replies and forget a cleared thread',async()=>{
  let turns=[],thread='first',connected=true;
  const mock=async(url,{body})=>{
    if(!connected)throw Error('offline');
    const data=JSON.parse(body);
    if(data.clear){turns=[];thread='second';}
    return {ok:true,json:async()=>({ok:true,thread,version:0,turns:turns.filter(t=>t.id>(data.after||0)),more:false,avatar:''})};
  };
  const a=fixture(new Map(),mock);
  const base={thread,version:0};
  await a.history.page({});
  const sent=Date.now();
  turns.push({id:1,user:'早餐吃什么',reply:'鸡蛋饼',sent,received:sent});
  a.history.remember(turns[0].user,turns[0].reply,sent,{history_id:1,history_thread:thread});
  await a.history.page(base);
  await a.history.page(base);
  assert.equal(fixture(a.storage,mock).rows.length,1);
  a.history.remember('只有浏览器存了','红茶',sent,{history_id:null,history_thread:thread});
  const extra=await a.history.page({...base,after:1});
  assert.equal(extra.turns[0].extra,true);
  turns.push({id:2,user:'下次再聊',reply:'晚安',sent,received:sent+500});
  const next=await a.history.page({...base,after:1});
  assert(next.turns.some(t=>t.id===2));
  connected=false;
  const b=fixture(a.storage,mock);
  assert.equal(b.rows.length,3);
  assert.equal((await b.history.page({})).turns.length,3);
  connected=true;
  await b.history.update({thread,clear:true});
  assert.equal(fixture(a.storage,mock).rows.length,0);
  assert.equal(b.rows.length,0);
});
