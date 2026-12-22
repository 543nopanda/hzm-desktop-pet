'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs/promises');
const os=require('node:os');
const {MusicLibrary}=require('../hazel/desktop/music-library.cjs');

async function fixture(t){
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'hazel-songs-'));
  t.after(()=>fs.rm(root,{recursive:true,force:true}));
  const bridge=path.join(root,'bridge'),songs=path.join(bridge,'music'),curves=path.join(bridge,'covers_lipsync');
  await fs.mkdir(songs,{recursive:true});
  await fs.mkdir(curves);
  const write=(name,data)=>fs.writeFile(name,JSON.stringify(data));
  const list=tracks=>write(path.join(bridge,'covers_playlist.json'),{tracks});
  const curve=data=>write(path.join(curves,'one.json'),data);
  const a={id:'one',title:'第一首',path:'music/a.mp3',mood:'gentle',group:'精选'};
  const b={id:'two',title:'第二首',path:'music/b.flac',mood:'unknown',group:'全专'};
  const c={id:'three',title:'第三首',path:'music/c.ogg',group:'精选'};
  for(const item of [a,b,c])await fs.writeFile(path.join(bridge,item.path),'0123456789');
  await list([a,b,c]);
  return {root,songs,list,curve,a,b,c,library:new MusicLibrary(root)};
}

test('playlist is contained, IDs survive refresh and private paths never reach either renderer',async t=>{
  const {root,songs,list,a,b,c,library}=await fixture(t);
  await fs.writeFile(path.join(root,'outside.mp3'),'not part of the library');
  await fs.writeFile(path.join(songs,'bad.txt'),'ignore');
  await list([a,b,c,a,{...a,id:'extra'},{...b,id:'constructor',path:'music/bad.txt'},
    {...a,id:'traversal',path:'../outside.mp3'},{...a,id:'../bad'},{...c,id:'no',path:'https://example.org/music.mp3'}]);
  const first=await library.load();
  assert.equal(first.tracks.length,3);
  assert(!JSON.stringify(first).includes('outside'));
  assert(!JSON.stringify(first).includes('music/'));
  assert.deepEqual(Object.keys(first.tracks[0]),['id','title','group','ext']);
  const id=first.tracks[0].id;
  assert.match(id,/^[0-9a-f-]{36}$/);
  assert.equal(await library.resolve('one','play'),null);
  assert.equal((await library.load(true)).tracks[0].id,id);
  assert.equal((await library.resolve(id,'next')).mood,'warm');
  library.select('精选');
  const last=await library.resolve(id,'prev');
  assert.equal(last.id,first.tracks[2].id);
  assert.equal((await library.resolve(last.id,'auto')).id,id);
  library.select('全专');
  assert.equal(await library.resolve(first.tracks[1].id,'auto'),null);
  await list([a]);
  assert.equal((await library.load(true)).group,'');
  assert.equal(await library.resolve(last.id,'play'),null);
});

test('curve validation falls back to live analysis and imports remain session-only',async t=>{
  const {root,library,curve,list}=await fixture(t);
  const {tracks}=await library.load();
  const data={fps:25,m:[0,65],s:[0,14],r:[0,50],h:[0,90],b:[15,10]};
  const read=async()=>(await library.resolve(tracks[0].id,'play')).curve;
  assert.equal(await read(),null);
  await curve({...data,extra:'unused'});
  assert.deepEqual(await read(),data);
  for(const bad of [{s:null},{m:[]},{b:[1]},{h:[-1,0]},{s:[0,101]},{r:['1',1]},{fps:0}]){
    await curve({...data,...bad});assert.equal(await read(),null);
  }
  const imported=path.join(root,'中文歌曲.wav');
  await fs.writeFile(imported,'test');
  await list([]);
  await library.load(true);
  const view=await library.add([imported,imported,path.join(root,'missing.mp3')]);
  assert.equal(view.tracks.length,1);
  assert.equal(view.play,view.tracks[0].id);
  assert.equal(view.tracks[0].title,'中文歌曲');
  assert.equal((await library.load(true)).tracks.length,1);
  assert.equal((await new MusicLibrary(root).load()).tracks.length,0);
});

test('optional local collection uses its own configured audio root',async t=>{
  const {root,library,list}=await fixture(t);
  await list([]);
  const local=path.join(root,'local');
  await fs.mkdir(local);
  const playlist=path.join(local,'songs.json'),file=path.join(local,'first.m4a');
  await fs.writeFile(file,'sample');
  await fs.writeFile(path.join(root,'second.mp3'),'sample');
  await fs.writeFile(playlist,JSON.stringify([{id:'local',path:file},{id:'no',path:'../second.mp3'}]));
  await fs.writeFile(path.join(local,'hazel-music.json'),JSON.stringify({playlist,audioRoot:local}));
  const result=await library.load();
  assert.deepEqual(result.tracks.map(v=>v.title),['first']);
  assert(!JSON.stringify(result).includes('songs.json'));
});

test('streaming supports full, range, suffix, HEAD, missing files, and rejects unknown IDs',async t=>{
  const {library,songs}=await fixture(t);
  const {tracks}=await library.load();
  const url='hazel-song://audio/'+tracks[0].id;
  const serve=(range='',method='GET',src=url)=>library.serve(new Request(src,{method,headers:range?{Range:range}:{}}));
  const full=await serve();
  assert.equal(full.status,200);assert.equal(full.headers.get('content-type'),'audio/mpeg');
  assert.equal(await full.text(),'0123456789');
  const part=await serve('bytes=2-4');
  assert.equal(part.status,206);assert.equal(part.headers.get('content-range'),'bytes 2-4/10');
  assert.equal(part.headers.get('content-length'),'3');assert.equal(await part.text(),'234');
  assert.equal(await (await serve('bytes=7-')).text(),'789');
  assert.equal(await (await serve('bytes=-2')).text(),'89');
  assert.equal(await (await serve('bytes=9-785')).text(),'9');
  for(const raw of ['bytes=-0','bytes=3-0','bytes=11-','bytes=0-1,2-3','bytes=-','nonsense']){
    const response=await serve(raw);assert.equal(response.status,416);
    assert.equal(response.headers.get('content-range'),'bytes */10');
  }
  const head=await serve('','HEAD');assert.equal(head.headers.get('content-length'),'10');
  assert.equal(await head.text(),'');
  for(const src of ['hazel-song://audio/one',url+'?path=secret',url.replace('audio','unknown')]){
    assert.equal((await serve('','GET',src)).status,404);
  }
  assert.equal((await serve('','POST')).status,404);
  await fs.unlink(path.join(songs,'a.mp3'));
  assert.equal((await serve()).status,404);
});
