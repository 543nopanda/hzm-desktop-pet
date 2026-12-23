'use strict';

function createMusicPanel(api){
  const $=id=>document.getElementById('song-'+id);
  const area=document.getElementById('sing');
  const player=area.querySelector('.player');
  const list=$('list'),group=$('group'),query=$('search'),seek=$('seek'),volume=$('volume');
  const phases={idle:'等待播放',loading:'准备中…',playing:'正在演唱',paused:'已暂停',error:'音频无法播放'};
  let tracks=[],state={id:'',phase:'idle',time:0,duration:0};
  let requesting=false,loaded=false,scrubbing=false,adjusting=false;
  const send=(op,value={})=>api.send('song',{op,...value});
  const current=()=>tracks.find(t=>t.id===state.id);
  function visible(){
    const term=query.value.trim().toLowerCase();
    return tracks.filter(t=>(!group.value||t.group===group.value)&&t.title.toLowerCase().includes(term));
  }
  function clock(seconds){
    const value=Math.floor(seconds||0);
    return [Math.floor(value/60),value%60].map(n=>String(n).padStart(2,'0')).join(':');
  }
  function notice(text){
    $('notice').textContent=text||'';
    $('notice').hidden=!text;
  }
  function label(button,text){
    button.title=text;
    button.setAttribute('aria-label',text);
  }
  function updateTime(){
    if(!scrubbing)seek.value=state.duration?String(Math.round(state.time*1000/state.duration)):'0';
    const time=clock(scrubbing?Number(seek.value)*state.duration/1000:state.time);
    $('time').textContent=time;
    $('duration').textContent=clock(state.duration);
    seek.setAttribute('aria-valuetext',time+' / '+clock(state.duration));
  }
  function render(){
    const active=['playing','paused','loading'].includes(state.phase),items=visible();
    const selected=active?current():items.find(t=>t.id===state.id);
    const title=selected?.title||items[0]?.title||'和小满一起听歌';
    player.dataset.phase=state.phase;
    $('title').textContent=title;
    $('title').title=title;
    $('state').textContent=tracks.length?phases[state.phase]:'等待选歌';
    $('sync').textContent=active&&state.duration?(state.curve?'干声口型':'实时口型'):'';
    const toggle=state.phase==='playing'?'暂停':state.phase==='paused'?'继续':'播放';
    label($('play'),toggle);
    $('play').disabled=state.phase==='loading'||(!active&&!items.length);
    $('next').disabled=$('prev').disabled=!tracks.length||(!active&&!items.length);
    $('stop').disabled=!active;
    seek.disabled=!state.duration||!active;
    for(const btn of list.querySelectorAll('[data-song]')){
      const on=btn.dataset.song===state.id;
      btn.setAttribute('aria-pressed',String(on));
      btn.firstChild.textContent=on?(state.phase==='playing'?'♫':'♪'):btn.dataset.position;
    }
    updateTime();
  }
  function renderList(){
    const items=visible(),fragment=document.createDocumentFragment();
    if(!items.length){
      const p=document.createElement('p');
      p.textContent=tracks.length?'没有找到这首歌，换个关键词试试。':
        '点「＋ 导入」选择本地歌曲，可多选。\nMP3、FLAC、WAV、OGG、M4A';
      fragment.append(p);
    }
    for(const [i,track] of items.entries()){
      const row=document.createElement('button'),number=document.createElement('span');
      const title=document.createElement('span'),format=document.createElement('small');
      row.className='song-row';row.dataset.song=track.id;
      row.dataset.position=String(i+1).padStart(2,'0');
      number.className='idx';number.setAttribute('aria-hidden','true');
      title.className='title';title.dir='auto';title.textContent=track.title;
      format.textContent=track.ext.slice(1).toUpperCase();
      row.title=track.title+' · '+track.group;
      row.addEventListener('click',()=>play(track.id));
      row.append(number,title,format);
      fragment.append(row);
    }
    list.replaceChildren(fragment);
    render();
  }
  function focusTrack(){
    if(area.hidden)return;
    const row=list.querySelector('[aria-pressed=true]');
    if(row)row.scrollIntoView({block:'nearest'});
  }
  function play(id){
    if(id===state.id&&['playing','paused'].includes(state.phase))send('toggle');
    else if(id)send('play',{id});
  }
  async function catalog(action){
    if(requesting)return;
    requesting=true;
    $('import').disabled=$('refresh').disabled=true;
    try{
      const result=await api.songs(action);
      if(!result)return;
      tracks=result.tracks;
      loaded=true;
      group.replaceChildren(new Option('全部 · '+tracks.length,''));
      const groups=new Map();
      for(const t of tracks)groups.set(t.group,(groups.get(t.group)||0)+1);
      for(const [name,count] of groups)group.add(new Option(name+' · '+count,name));
      group.value=result.group;
      notice(result.notice);
      if(result.play)query.value='';
      renderList();
      if(result.play)send('play',{id:result.play});
      else focusTrack();
    }catch(_){notice('暂时无法读取歌曲，请刷新歌单后重试。');}
    finally{requesting=false;$('import').disabled=$('refresh').disabled=false;}
  }
  $('import').onclick=()=>catalog('import');
  $('refresh').onclick=()=>catalog('refresh');
  group.onchange=()=>{
    api.send('song-group',group.value);
    renderList();list.scrollTop=0;
  };
  query.oninput=()=>{renderList();list.scrollTop=0;};
  query.onkeydown=e=>{
    if(e.key==='Enter'&&!e.isComposing&&!e.repeat)play(visible()[0]?.id);
  };
  $('prev').onclick=()=>send('prev');
  $('next').onclick=()=>send('next');
  $('stop').onclick=()=>send('stop');
  $('play').onclick=()=>{
    if(['playing','paused'].includes(state.phase))send('toggle');
    else{
      const items=visible();
      play(items.find(t=>t.id===state.id)?.id||items[0]?.id);
    }
  };
  seek.oninput=()=>{scrubbing=true;updateTime();};
  seek.onchange=()=>{
    scrubbing=false;
    send('seek',{fraction:Number(seek.value)/1000});
  };
  seek.onpointercancel=()=>{scrubbing=false;updateTime();};
  const showVolume=()=>{
    document.getElementById('volume-text').textContent=volume.value+'%';
    volume.setAttribute('aria-valuetext',volume.value+'%');
  };
  volume.oninput=()=>{adjusting=true;showVolume();};
  volume.onchange=()=>{
    adjusting=false;
    api.send('set',['singVolume',Number(volume.value)/100]);
  };
  volume.onpointercancel=()=>{adjusting=false;};
  api.onSong(next=>{
    const changed=state.id!==next.id;
    const redraw=changed||state.phase!==next.phase||state.curve!==next.curve||state.duration!==next.duration;
    state=next;
    if(changed||!state.duration)scrubbing=false;
    if(redraw)render();else updateTime();
    if(changed)focusTrack();
  });
  return {
    open(){
      if(!loaded)void catalog('list');
      else{render();focusTrack();}
    },
    settings(prefs){
      if(!adjusting){volume.value=String(Math.round(prefs.singVolume*100));showVolume();}
    }
  };
}
