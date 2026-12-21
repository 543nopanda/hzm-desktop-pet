'use strict';

(() => {
  const $=selector=>document.querySelector(selector);
  const view=$('#view'), stage=location.pathname==='/stage';
  const axes=['x','y','z'];
  const manual={x:0,y:0,z:0,eyes:[1,1],open:.04,smile:.75,gaze:0};
  const pose={...manual,rig:makeRig(0,0,0)};
  const modeNames={auto:'自动转头',pointer:'跟随光标',manual:'手动调节'};
  let mode='auto',pause=false,clock=.76,cue=null,last=0,gesture='',remote=null;
  let socket=null,publishing=false,lastSent=0,needsRender=true;
  let pixelScale=1;
  document.body.classList.toggle('stage',stage);
  getRenderer(view);
  $('#backend').textContent=state.backend+' · LOCAL';

  function size(){
    const box=view.getBoundingClientRect();
    const dpr=Math.min(window.devicePixelRatio||1,renderer.gl?2:1.25,1800/Math.max(box.width,box.height,1));
    view.width=Math.max(1,Math.round(box.width*dpr));
    view.height=Math.max(1,Math.round(box.height*dpr));
    pixelScale=Math.min(view.width/472,view.height/(stage?520:564));
    needsRender=true;
  }
  new ResizeObserver(size).observe(view);size();
  function paint(p){
    renderer.begin(pixelScale,view.width/2,view.height/2-(stage?260:284)*pixelScale);
    if(p)drawBuoy(p);
    needsRender=false;
  }

  function setMode(next){
    mode=next;
    for(const b of document.querySelectorAll('[data-mode]'))b.setAttribute('aria-pressed',String(next===b.dataset.mode));
    $('#source').textContent=modeNames[next];
    if(pause)freeze(false);
  }
  function freeze(flag){
    pause=flag;
    $('#pause').textContent=pause?'继续':'暂停';
    $('#source').textContent=pause?'已暂停':modeNames[mode];
  }
  function play(kind){
    if(kind==='wink'&&state.eyewear===2)selectOptic(0);
    freeze(false);gesture=kind;cue=clock;
  }
  function selectOptic(value){
    state.eyewear=value;
    for(const b of document.querySelectorAll('[data-optic]'))b.setAttribute('aria-pressed',String(value===+b.dataset.optic));
    needsRender=true;
  }
  function inputPose(){
    const input=mode==='auto'?autoPose(clock):{...manual,eyes:[1,1]};
    if(mode!=='auto')input.eyes.fill(1-Math.exp(-Math.pow(((clock+2)%4-2)/.076,2)));
    if(cue===null)return input;
    const duration=gesture==='talk'?2.3:gesture==='tilt'?1.65:.83;
    const u=Math.min(1,(clock-cue)/duration), envelope=Math.sin(Math.PI*u)**2;
    if(gesture==='wink')input.eyes=[1-arClamp(2.5*envelope,0,1),1];
    if(gesture==='talk')input.open=.08+.91*Math.abs(Math.sin(9*Math.PI*u))*Math.pow(envelope,.34);
    if(gesture==='tilt'){
      input.z=mix(input.z,-17,envelope);input.y=mix(input.y,11,envelope);
      input.smile=mix(input.smile,1,envelope);input.open=mix(input.open,.86,envelope);
    }
    if(u===1)cue=null;
    return input;
  }

  function initControls(){
    for(const b of document.querySelectorAll('[data-mode]'))b.onclick=()=>{
      for(const key of axes)manual[key]=pose[key];
      setMode(b.dataset.mode);
    };
    for(const b of document.querySelectorAll('[data-optic]'))b.onclick=()=>selectOptic(+b.dataset.optic);
    for(const key of ['wink','talk','tilt'])$('#'+key).onclick=()=>play(key);
    for(const key of axes)$('#'+key).oninput=e=>{
      if(mode!=='manual')for(const k of axes)manual[k]=pose[k];
      manual[key]=+e.target.value;manual.gaze=.58*manual.x/25;
      setMode('manual');
    };
    $('#gain').oninput=e=>{
      state.physGain=+e.target.value;
      $('output[for=gain]').textContent=state.physGain.toFixed(2);
    };
    $('#pause').onclick=()=>freeze(!pause);
    $('#reset').onclick=()=>{
      setMode('manual');cue=null;
      Object.assign(manual,{x:0,y:0,z:0,gaze:0});
    };
    $('#mesh').onclick=e=>{
      state.showMesh=!state.showMesh;
      e.currentTarget.setAttribute('aria-pressed',String(state.showMesh));
      $('#wire').hidden=!state.showMesh;needsRender=true;
    };
    const point=e=>{
      const box=view.getBoundingClientRect();
      const u=arClamp(2*(e.clientX-box.left)/box.width-1,-1,1);
      const v=arClamp(2*(e.clientY-box.top)/box.height-1,-1,1);
      Object.assign(manual,{x:25*u,y:-21*v,z:4*u,gaze:u});
    };
    view.onpointerdown=e=>{setMode('pointer');point(e);};
    view.onpointermove=e=>{if(mode==='pointer'&&!pause)point(e);};
    view.onpointerleave=()=>{if(mode==='pointer')Object.assign(manual,{x:0,y:0,z:0,gaze:0});};
    $('#publish').onclick=()=>{
      if(socket?.readyState===1)socket.send(JSON.stringify({action:publishing?'release':'publish'}));
    };
  }
  function readouts(){
    const label=axes.map(key=>{
      const value=Math.round(pose[key]);
      if(mode!=='manual')$('#'+key).value=pose[key];
      else if(document.activeElement!==$('#'+key))$('#'+key).value=manual[key];
      $('output[for='+key+']').textContent=value+'°';
      return key.toUpperCase()+' '+value+'°';
    }).join('  ');
    if(label!==$('#angles').textContent)$('#angles').textContent=label;
  }

  async function chat(e){
    e.preventDefault();
    const field=$('#message'),button=$('#chat button'),reply=$('#reply');
    if(!field.value.trim()||button.disabled)return;
    button.disabled=true;reply.textContent='等待回复…';
    try{
      const response=await fetch('/chat',{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({message:field.value.trim()}),signal:AbortSignal.timeout(65000)});
      if(!response.ok)throw Error();
      const result=await response.json();
      reply.textContent=result.text;field.value='';play('talk');
    }catch(_){reply.textContent='本机 Bot 未能回复。请检查服务和配置。';}
    finally{button.disabled=false;field.focus();}
  }

  async function openLink(){
    if(location.protocol!=='http:'||!['127.0.0.1','localhost'].includes(location.hostname))return;
    try{
      const response=await fetch('/studio/link',{cache:'no-store'});
      if(!response.ok)return;
      const {port,chatReady}=await response.json();
      if(!Number.isInteger(port)||port<1024||port>65535)return;
      const ws=new WebSocket('ws://127.0.0.1:'+port+(stage?'/stage':'/studio'));
      socket=ws;
      ws.onopen=()=>{
        if(stage)return;
        $('.network').hidden=false;
        $('#link').textContent='本机舞台已连接';
        $('#chat').hidden=!chatReady;
        $('#chat').onsubmit=chat;
      };
      ws.onmessage=event=>{
        const data=JSON.parse(event.data);
        if(stage){
          remote=decodePose(data);needsRender=true;
          // Background browser sources may throttle animation frames.
          paint(remote);return;
        }
        publishing=!!data.publishing;
        $('#publish').disabled=!!data.busy;
        $('#publish').textContent=data.busy?'已被占用':publishing?'关闭输出':'输出到舞台';
        $('#viewers').textContent=data.viewers+' 个接收端';
      };
      ws.onclose=()=>{
        publishing=false;remote=null;needsRender=true;
        if(stage)paint(null);
        else{$('.network').hidden=true;$('#link').textContent='正在重新连接本机舞台…';}
        setTimeout(openLink,2500);
      };
    }catch(_){setTimeout(openLink,3000);}
  }

  function animate(now){
    const dt=last?arClamp((now-last)/1000,1/240,.065):1/60;
    last=now;
    if(stage){
      if(needsRender)paint(remote);
    }else{
      if(!pause){
        clock+=dt;changePose(pose,inputPose(),dt);
      }
      if(!pause||needsRender){paint(pose);readouts();}
      if(publishing&&socket?.readyState===1&&socket.bufferedAmount<16384&&now-lastSent>=1000/61){
        socket.send(JSON.stringify(encodePose(pose)));lastSent=now;
      }
    }
    requestAnimationFrame(animate);
  }
  if(!stage)initControls();
  openLink();requestAnimationFrame(animate);
})();
