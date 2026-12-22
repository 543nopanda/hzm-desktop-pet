'use strict';

// Only the main process resolves filenames. A renderer can play a track by
// its per-session ID, never by supplying a filesystem path or a remote URL.
const fs=require('node:fs/promises');
const path=require('node:path');
const {randomUUID}=require('node:crypto');
const {Readable}=require('node:stream');
const audioTypes={'.mp3':'audio/mpeg','.flac':'audio/flac','.wav':'audio/wav','.ogg':'audio/ogg','.m4a':'audio/mp4'};
const extensions=Object.keys(audioTypes).map(ext=>ext.slice(1));
const maxTracks=500;
const moods=new Set(['bright','warm','tender','gentle','playful','energetic']);
const local=p=>typeof p==='string'&&p.length>0&&!/^[\\/]{2}|[\0\r\n]|^[a-z]+:\/\//i.test(p);
const inside=(root,file)=>{
  const rel=path.relative(root,file);
  return !!rel&&!path.isAbsolute(rel)&&rel!=='..'&&!rel.startsWith('..'+path.sep);
};
async function readJson(file,limit){
  const info=await fs.stat(file);
  if(!info.isFile()||info.size>limit)throw Error('Invalid music file');
  return JSON.parse((await fs.readFile(file,'utf8')).replace(/^\uFEFF/,''));
}
async function curveFor({directory,key}){
  if(!key)return null;
  try{
    const root=await fs.realpath(path.join(directory,'covers_lipsync'));
    const file=await fs.realpath(path.join(root,key+'.json'));
    if(!inside(root,file))return null;
    const data=await readJson(file,4*1024*1024);
    const length=data?.m?.length;
    if(!Number.isFinite(data?.fps)||data.fps<=0||data.fps>240||!length||length>180000)return null;
    const curve={fps:data.fps};
    for(const band of ['m','r','s','h','b']){
      const samples=data[band];
      if(!Array.isArray(samples)||samples.length!==length||
        !samples.every(value=>Number.isFinite(value)&&value>=0&&value<=100))return null;
      curve[band]=samples;
    }
    return curve;
  }catch(_){return null;} // Missing or damaged optional data falls back to live audio.
}

// Chromium seeks by issuing a new byte range. Keep only a bounded stream
// open for this request, including when the decoder cancels an old seek.
function byteRange(value,size){
  if(!value)return {start:0,end:size-1};
  const parts=/^bytes=(\d*)-(\d*)$/.exec(value);
  if(!parts||(!parts[1]&&!parts[2]))return null;
  const start=parts[1]?Number(parts[1]):Math.max(0,size-Number(parts[2]));
  const end=parts[1]&&parts[2]?Math.min(size-1,Number(parts[2])):size-1;
  return Number.isSafeInteger(start)&&Number.isSafeInteger(end)&&start<=end?{start,end}:null;
}

class MusicLibrary {
  constructor(root=path.resolve(__dirname,'../..')){
    this.root=root;
    this.tracks=new Map();
    this.group='';
    this.loaded=false;
    this.loading=null;
    this.notice='';
  }
  async track(file,metadata={},allowedRoot=null){
    if(!local(file)||!path.isAbsolute(file))return null;
    const ext=path.extname(file).toLowerCase();
    if(!Object.hasOwn(audioTypes,ext))return null;
    try{
      const resolved=await fs.realpath(file);
      if(!local(resolved)||(allowedRoot&&!inside(allowedRoot,resolved))||
          path.extname(resolved).toLowerCase()!==ext)return null;
      const info=await fs.stat(resolved);
      if(!info.isFile()||!info.size)return null;
      return {file:resolved,ext,title:String(metadata.title||path.basename(file,path.extname(file))).slice(0,170),
        group:String(metadata.group||'本地导入').slice(0,64),mood:moods.has(metadata.mood)?metadata.mood:'warm',
        directory:metadata.directory,key:metadata.key};
    }catch(_){return null;}
  }
  async manifest(file,audioRoot){
    const data=await readJson(file,1024*1024);
    const list=Array.isArray(data)?data:data?.tracks;
    if(!Array.isArray(list))throw Error('Invalid song list');
    if(!list.length)return [];
    const directory=path.dirname(file),keys=new Set();
    const root=await fs.realpath(audioRoot).catch(()=>null);
    if(!root){this.notice='找不到歌单中的音乐目录，请检查本地文件。';return [];}
    const tracks=[];
    for(const item of list.slice(0,maxTracks)){
      if(typeof item?.id!=='string'||!/^[\w-]{1,128}$/.test(item.id)||keys.has(item.id)||!local(item.path))continue;
      const song=await this.track(path.resolve(directory,item.path),{...item,group:item.group||'精选单曲',directory,key:item.id},root);
      if(song){keys.add(item.id);tracks.push(song);}
    }
    if(tracks.length!==list.length)this.notice='已跳过重复、不可用或超出歌单上限的曲目。';
    return tracks;
  }
  async reload(){
    const bridge=path.join(this.root,'bridge');
    const tracks=[];
    this.notice='';
    try{
      tracks.push(...await this.manifest(path.join(bridge,'covers_playlist.json'),path.join(bridge,'music')));
    }catch(error){if(error.code!=='ENOENT')this.notice='请检查 bridge 目录的歌单格式。';}
    // Optional private library for an existing installation. Neither the
    // configuration in local/ nor the referenced music ships with the app.
    try{
      const cfg=await readJson(path.join(this.root,'local','hazel-music.json'),16384);
      if(!local(cfg?.playlist)||!local(cfg?.audioRoot)||!path.isAbsolute(cfg.playlist)||
        !path.isAbsolute(cfg.audioRoot)||path.extname(cfg.playlist).toLowerCase()!=='.json')throw Error('Invalid configuration');
      tracks.push(...await this.manifest(cfg.playlist,cfg.audioRoot).catch(()=>{throw Error('Missing playlist');}));
    }catch(error){if(error.code!=='ENOENT')this.notice='未能读取个人歌单，请检查本机配置。';}
    const previous=new Map(Array.from(this.tracks,([id,t])=>[t.file,id]));
    const imported=Array.from(this.tracks.values()).filter(t=>!t.key);
    const next=new Map(),seen=new Set();
    for(const track of [...tracks,...imported]){
      if(next.size>=maxTracks){this.notice='歌单已满，最多可添加 500 首。';break;}
      if(seen.has(track.file))continue;
      seen.add(track.file);
      const id=previous.get(track.file)||randomUUID();
      next.set(id,track);
    }
    this.tracks=next;
    this.loaded=true;
    this.select(this.group);
  }
  async load(refresh=false){
    if(!this.loading&&(!this.loaded||refresh))this.loading=this.reload().finally(()=>{this.loading=null;});
    await this.loading;
    return this.view();
  }
  view(){
    return {tracks:Array.from(this.tracks,([id,{title,group,ext}])=>({id,title,group,ext})),group:this.group,notice:this.notice};
  }
  select(group){
    this.group=Array.from(this.tracks.values()).some(t=>t.group===group)?group:'';
  }
  async add(files){
    await this.load();
    let play='',ignored=files.length>maxTracks;
    const ids=new Map(Array.from(this.tracks,([id,t])=>[t.file,id]));
    for(const file of files.slice(0,maxTracks)){
      const track=await this.track(file);
      if(!track){ignored=true;continue;}
      let id=ids.get(track.file);
      if(!id){
        if(this.tracks.size>=maxTracks){ignored=true;continue;}
        id=randomUUID();
        ids.set(track.file,id);
        this.tracks.set(id,track);
      }
      play||=id;
    }
    if(play)this.group='';
    this.notice=ignored?'部分文件不可用或歌单已满，请检查音频格式。':'';
    return {...this.view(),play};
  }
  async resolve(id,move){
    const ids=Array.from(this.tracks.keys()).filter(k=>!this.group||this.tracks.get(k).group===this.group);
    if(!ids.length)return null;
    const pos=ids.indexOf(id);
    if(move==='play'){
      if(id&&pos<0)return null;
      id||=ids[0];
    }else if(['prev','next','auto'].includes(move)){
      if(move==='auto'&&ids.length===1&&pos===0)return null;
      id=ids[pos<0?0:(pos+ids.length+(move==='prev'?-1:1))%ids.length];
    }else return null;
    const song=this.tracks.get(id);
    const curve=await curveFor(song);
    return this.tracks.get(id)===song?{id,mood:song.mood,curve}:null;
  }
  async serve(request){
    const match=/^hazel-song:\/\/audio\/([a-f0-9-]{36})$/.exec(request.url);
    const track=match&&this.tracks.get(match[1]);
    if(!track||!['GET','HEAD'].includes(request.method))return new Response(null,{status:404});
    let handle;
    try{
      if(await fs.realpath(track.file)!==track.file)throw Error('File changed');
      handle=await fs.open(track.file,'r');
      const stat=await handle.stat();
      if(!stat.isFile()||!stat.size)throw Error('Missing audio');
      const raw=request.headers.get('range');
      const range=byteRange(raw,stat.size);
      const headers={'Content-Type':audioTypes[track.ext],'Access-Control-Allow-Origin':'*',
        'Accept-Ranges':'bytes','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'};
      if(!range)return new Response(null,{status:416,headers:{...headers,'Content-Range':'bytes */'+stat.size}});
      const {start,end}=range;
      headers['Content-Length']=String(end-start+1);
      if(raw)headers['Content-Range']='bytes '+start+'-'+end+'/'+stat.size;
      const init={status:raw?206:200,headers};
      if(request.method==='HEAD')return new Response(null,init);
      const stream=handle.createReadStream({start,end,signal:request.signal});
      handle=null; // createReadStream owns and closes the descriptor.
      return new Response(Readable.toWeb(stream,{strategy:{highWaterMark:1}}),init);
    }catch(_){return new Response(null,{status:404});}
    finally{if(handle)await handle.close();}
  }
}

module.exports={MusicLibrary,extensions};
