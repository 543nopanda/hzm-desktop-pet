'use strict';

(() => {
  const api=window.desktopPet, model=window.petModel;
  const portrait=document.getElementById('portrait'),field=document.getElementById('input');
  const inputBox=document.getElementById('composer'),message=document.getElementById('message');
  const view=document.getElementById('live2d-canvas');
  const prompt=field.placeholder;
  const mood=document.getElementById('mood'),score=document.getElementById('mood-score');
  const levels={great:'心情超好',good:'心情不错',normal:'一般般',low:'有点小烦',bad:'心情不好'};
  let clickThrough=false,passHint='';
  function renderMood(value){
    const ready=Number.isInteger(value?.score)&&value.score>=0&&value.score<=100;
    const label=ready?(levels[value.level]||'心情')+' · '+value.score+'/100'+
      (value.offline?'（按本机存档估算）':''):'心情暂不可用，等待本机对话服务';
    score.textContent=ready?String(value.score):'—';
    mood.dataset.level=ready?value.level:'unknown';
    mood.title=label;
    mood.setAttribute('aria-label',label);
    if(ready)mood.setAttribute('aria-valuenow',String(value.score));
    else mood.removeAttribute('aria-valuenow');
  }
  function fitPrompt(){
    const available=inputBox.clientWidth-(mood.hidden?0:56)-53;
    const compact=available<(clickThrough?126:105);
    if(clickThrough)field.placeholder=compact?'已穿透':(passHint||'点击穿透中');
    else field.placeholder=compact?'说点什么…':prompt;
  }
  function setPassThrough(enabled){
    clickThrough=enabled;
    if(enabled){release();field.blur();wheelTotal=0;}
    inputBox.inert=enabled;fitPrompt();
    prevHit=null;lastMask=-Infinity;
    updateHit();
  }
  const matte=document.createElement('canvas');
  const brush=matte.getContext('2d',{willReadFrequently:true});
  let silhouette=null,lastMask=-Infinity,prevHit=null,drag=false;
  let cursor={x:0,y:0},lastFrame=-Infinity,isReady=false,tracking=true,voiceOn=false;
  let busy=false,composition=false,compositionEnd=-Infinity,timer,version=0,playback=0;
  let note=null,currentAudio=null,audioUrl='';
  const singer=createPetSinger(api,model,()=>{
    model.endMotion();
    stopSound();
    report();
  });

  let quality='balanced',reporting=false,notice='',frameCount=0,rateTime=0,fps=0;
  function report(){
    if(reporting)api.status({...model.report(),fps,busy,notice});
  }
  // Changing canvas.width clears the drawing buffer. Do it only on a real
  // size change, immediately before drawing its replacement in the same frame.
  let sizeDirty=true;
  function requestResize(){sizeDirty=true;}
  function resize(){
    sizeDirty=false;
    const w=portrait.clientWidth,h=portrait.clientHeight;
    if(!w||!h)return;
    const dpr=window.devicePixelRatio||1;
    const density=quality==='detail'?Math.min(2.3,Math.max(1.85,dpr),1820/h):
      quality==='eco'?Math.min(1.1,570/h):Math.min(1.60,Math.max(1.4,dpr),850/h);
    const vw=Math.round(w*density),vh=Math.round(h*density);
    const mw=Math.max(1,Math.ceil(w*.39)),mh=Math.max(1,Math.ceil(h*.39));
    if(view.width===vw&&view.height===vh&&matte.width===mw&&matte.height===mh)return;
    if(view.width!==vw)view.width=vw;
    if(view.height!==vh)view.height=vh;
    matte.width=mw;matte.height=mh;
    silhouette=null;lastMask=-Infinity;
  }
  function hitTest(x,y){
    if(clickThrough)return false;
    const r=inputBox.getBoundingClientRect();
    if(x>=r.left&&x<r.right&&y>=r.top&&y<r.bottom)return true;
    if(!silhouette||x<0||y<0||x>=portrait.clientWidth||y>=portrait.clientHeight-3)return false;
    const px=Math.floor(x*matte.width/portrait.clientWidth);
    const py=Math.floor(y*matte.height/portrait.clientHeight);
    const i=4*(py*matte.width+px);
    return silhouette[i+3]>30;
  }
  function updateHit(){
    const hit=!clickThrough&&(drag||hitTest(cursor.x,cursor.y));
    if(prevHit!==hit){prevHit=hit;api.hit(hit);}
  }
  function point({x,y}){
    if(!Number.isFinite(x)||!Number.isFinite(y))return;
    cursor={x,y};
    const w=portrait.clientWidth,h=portrait.clientHeight;
    const dx=(x-w*.50)/Math.max(w*.98,290),dy=(h*.401-y)/Math.max(h*.97,320);
    model.aim(tracking&&!drag?Math.tanh(dx):0,tracking&&!drag?Math.tanh(dy):0);
    updateHit();
  }
  let probe=null;
  function draw(time){
    if(sizeDirty||time-lastFrame>1000/(quality==='eco'?30:60)-1.4){
      const dt=Math.min(.06,(time-lastFrame)/1000);
      lastFrame=time;
      if(sizeDirty)resize();
      model.draw(time,dt);
      if(reporting){
        frameCount++;
        if(time-rateTime>=750){
          fps=Math.round(frameCount*1000/(time-rateTime));
          frameCount=0;rateTime=time;report();
        }
      }
      if(probe&&time>probe.start){
        if(probe.previous)probe.frames.push(time-probe.previous);
        else probe.first=time;
        probe.previous=time;
        probe.smiling||=model.isSmiling?.()||false;
        if(time-probe.first>5000&&probe.frames.length){
          const sorted=probe.frames.sort((a,b)=>a-b);
          api.metrics({fps:Math.round(10000*sorted.length/(time-probe.first))/10,
            p95:Math.round(sorted[Math.floor(.95*sorted.length)]),smiling:probe.smiling,
            visible:document.visibilityState==='visible',backend:model.backend?.()});
          probe=null;
        }
      }
      // Snapshot only this canvas while its WebGL buffer is valid. Small
      // transient alpha map, never a capture of the underlying screen.
      const inside=cursor.x>=0&&cursor.y>=0&&cursor.x<innerWidth&&cursor.y<innerHeight;
      if(!clickThrough&&(!silhouette||(!drag&&inside&&time-lastMask>110))){
        brush.clearRect(0,0,matte.width,matte.height);
        brush.drawImage(view,0,0,matte.width,matte.height);
        silhouette=brush.getImageData(0,0,matte.width,matte.height).data;
        lastMask=time;updateHit();
      }
      if(!isReady){
        isReady=true;document.body.classList.add('loaded');
        api.ready({expressions:model.expressions,optical:true});
      }
    }
    requestAnimationFrame(draw);
  }
  function release(){
    if(!drag)return;
    drag=false;portrait.classList.remove('grab');api.drag(false);updateHit();
  }
  let wheelTotal=0,lastWheel=-Infinity;
  portrait.addEventListener('wheel',e=>{
    if(!e.ctrlKey)return;
    e.preventDefault();
    if(drag||!e.deltaY||!hitTest(e.clientX,e.clientY))return;
    if(e.timeStamp-lastWheel>200||wheelTotal*e.deltaY<0)wheelTotal=0;
    lastWheel=e.timeStamp;
    wheelTotal+=e.deltaY*(e.deltaMode===0?1:e.deltaMode===1?32:100);
    if(Math.abs(wheelTotal)>=40){
      api.zoom(-Math.sign(wheelTotal));wheelTotal=0;
    }
  },{passive:false});
  portrait.addEventListener('pointerdown',e=>{
    if(e.button!==0||!hitTest(e.clientX,e.clientY))return;
    drag=true;portrait.classList.add('grab');
    portrait.setPointerCapture(e.pointerId);api.drag(true);
  });
  for(const type of ['lostpointercapture','pointerup','pointercancel'])portrait.addEventListener(type,release);
  window.addEventListener('blur',release);
  portrait.addEventListener('dblclick',e=>{if(e.button===0){release();api.panel();}});
  portrait.addEventListener('contextmenu',e=>{e.preventDefault();release();api.menu();});

  function hideMessage(){
    clearTimeout(timer);
    inputBox.classList.remove('reply');
    message.hidden=true;
    message.textContent='';
    updateHit();
  }
  function showMessage(){
    if(!note||composition)return;
    if(field.value&&document.activeElement===field){
      inputBox.classList.add('pending');
      field.title='有新回复，按 Esc 暂时收起草稿查看';
      return;
    }
    inputBox.classList.remove('pending');field.removeAttribute('title');
    const {text,kind}=note;
    if(kind!=='busy')note=null;
    clearTimeout(timer);message.className=kind;
    message.textContent=text;message.hidden=false;inputBox.classList.add('reply');
    message.scrollTop=0;
    if(kind!=='busy')timer=setTimeout(hideMessage,Math.min(80000,Math.max(6500,text.length*250)));
    updateHit();
  }
  function notify(text,kind='answer'){
    note={text,kind};showMessage();
  }
  function stopSound(){
    playback++;
    if(currentAudio){currentAudio.pause();currentAudio=null;}
    if(audioUrl){URL.revokeObjectURL(audioUrl);audioUrl='';}
    model.stop();
  }
  message.addEventListener('click',()=>{
    if(window.getSelection()?.toString())return;
    hideMessage();field.focus();
  });
  field.addEventListener('compositionstart',()=>{composition=true;hideMessage();});
  field.addEventListener('compositionend',()=>{
    composition=false;compositionEnd=performance.now();
    if(note)showMessage();
  });
  field.addEventListener('blur',()=>{if(note&&!composition)showMessage();});
  field.addEventListener('input',()=>{
    hideMessage();
    fitPrompt();
    if(note&&!composition)showMessage();
  });
  field.addEventListener('keydown',e=>{
    if(e.key==='Escape'&&!composition&&!e.isComposing){
      if(note?.kind==='busy')note=null;
      hideMessage();field.blur();return;
    }
    if(e.key==='Enter'&&(e.repeat||e.isComposing||e.keyCode===229||composition||performance.now()-compositionEnd<60)){
      if(!composition&&!e.isComposing)e.preventDefault();
      return;
    }
    if(!message.hidden&&!e.metaKey&&!e.ctrlKey&&!e.altKey&&e.key.length===1)hideMessage();
  });
  async function speak(reply,turn){
    const own=playback;
    try{
      const response=await api.voice({text:reply.text,emotion:reply.voice});
      if(turn!==version||own!==playback||!voiceOn||!response?.audio)return;
      stopSound();
      audioUrl=URL.createObjectURL(new Blob([response.audio],{type:'audio/wav'}));
      currentAudio=new Audio(audioUrl);
      const audio=currentAudio;
      audio.onended=audio.onerror=()=>{if(currentAudio===audio)stopSound();};
      try{
        await audio.play();
        if(currentAudio===audio)model.say(reply,'neutral',audio);
      }catch(_){if(currentAudio===audio)stopSound();}
    }catch(_){/* Text stays visible when optional audio is unavailable. */}
  }
  function failed(text,reason){
    if(!singer.active)model.expression('neutral');
    hideMessage();note=null;
    if(!field.value&&!composition){
      notify(reason,'error');
      field.value=text;
      field.setSelectionRange(text.length,text.length);
    }else notify(reason,'error');
  }
  function chooseFace(key,motion=''){
    if(!model.expressions.some(([id])=>id===key))return;
    if(motion)singer.stop();
    model.endMotion();
    if(!singer.active)stopSound();
    hideMessage();note=null;notice='';
    if(motion)model.motion(motion);else model.expression(key);
    report();
  }
  function directExpression(text,external=false){
    if(!/^[\/／]/.test(text))return false;
    const key=text.slice(1).trim().toLowerCase();
    const shortcuts=new Map([['笑','smile'],['笑一个','smile'],['笑一下','smile'],
      ['微笑','softsmile'],['浅笑','softsmile'],['大笑','grin'],['眨眼','wink'],
      ['正常','neutral'],['恢复','neutral'],['回正','neutral']]);
    for(const [id,label] of model.expressions){
      shortcuts.set(id.toLowerCase(),id);shortcuts.set(label.toLowerCase(),id);
    }
    if(!external)field.value='';
    hideMessage();note=null;
    if(key==='唱歌'||key==='点歌'){api.panel('sing');return true;}
    const expr=shortcuts.get(key);
    if(expr&&model.expressions.some(([id])=>id===expr))chooseFace(expr);
    else notify('试试 /唱歌、/笑、/微笑、/眨眼、/恢复，或输入 / 加右键菜单中的表情名。');
    return true;
  }
  const send=async e=>{
    e.preventDefault();
    const text=field.value.trim();
    if(clickThrough||!text||busy||composition||performance.now()-compositionEnd<60)return;
    // If a reply arrived during editing, let the user read it without
    // overwriting or sending the draft. Enter again to send that draft.
    if(note&&note.kind!=='busy'){
      field.blur();showMessage();return;
    }
    if(directExpression(text))return;
    model.endMotion();notice='';note=null;
    if(!singer.active)stopSound();
    const turn=++version;
    busy=true;field.value='';inputBox.setAttribute('aria-busy','true');
    notify('正在听你说…','busy');report();
    if(!singer.active)model.expression('neutral');
    try{
      const reply=await api.chat(text);
      if(turn!==version)return;
      if(!reply?.ok){
        failed(text,reply?.error||'对话服务未就绪，点击返回输入框');
        return;
      }
      notify(reply.text);
      if(!singer.active){
        model.say(reply,'neutral');
        if(voiceOn)void speak(reply,turn);
      }
    }catch(_){
      if(turn===version)failed(text,'本机服务暂时不可用，点击返回输入框');
    }finally{
      if(turn===version){busy=false;inputBox.removeAttribute('aria-busy');report();}
    }
  };
  inputBox.addEventListener('submit',send);
  document.getElementById('open-chat').addEventListener('click',()=>api.conversation());
  api.onPointer(point);
  api.onCommand(({action,value})=>{
    if(action==='mood')renderMood(value);
    if(action==='showMood'){mood.hidden=!value;fitPrompt();updateHit();}
    if(action==='clickThrough')setPassThrough(value);
    if(action==='passHint'){passHint=value;fitPrompt();}
    if(action==='shortcut')directExpression(value,true);
    if(action==='conversation-reply'){
      const turn=++version;
      notify(value.text);
      if(!singer.active){
        model.endMotion();stopSound();
        model.say(value,'neutral');
        if(voiceOn)void speak(value,turn);
      }
      report();
    }
    if(action==='song')singer.command(value);
    if(action==='expression')chooseFace(value);
    if(action==='motion')chooseFace('neutral',value);
    if(action==='pause'){model.pause();report();}
    if(action==='configure'){
      model.configure(value);
      singer.configure(value);
      if(quality!==value.quality){quality=value.quality;requestResize();}
    }
    if(action==='report'){reporting=value;rateTime=performance.now();frameCount=0;report();singer.report(value);}
    if(action==='check-render')probe={start:performance.now()+950,frames:[]};
    if(action==='glasses')model.glasses(value);
    if(action==='tracking'){tracking=value;point(cursor);report();}
    if(action==='voice'){voiceOn=value;if(!voiceOn&&!singer.active)stopSound();}
    if(action==='stop'){singer.stop();model.endMotion();stopSound();hideMessage();notice='';report();}
    if(action==='focus'&&!clickThrough){hideMessage();field.focus();}
  });
  window.addEventListener('beforeunload',()=>{version++;singer.stop();stopSound();});
  new ResizeObserver(requestResize).observe(portrait);
  window.addEventListener('resize',requestResize);
  window.addEventListener('resize',fitPrompt);
  resize();
  model.init(view).then(()=>requestAnimationFrame(draw)).catch(error=>{
    console.error('Avatar initialization failed',error.name);
    document.body.classList.add('loaded');notify('角色资源加载失败，请重新生成桌宠文件','error');
    api.ready({expressions:[],error:true});
  });
})();
