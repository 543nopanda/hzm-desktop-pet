    // Only rig numbers cross the loopback link. No chat text or credentials are sent.
    const performing={
      stage:location.pathname==='/stage'||new URLSearchParams(location.search).get('mode')==='stage',
      demo:location.pathname==='/demo'||new URLSearchParams(location.search).get('mode')==='demo'||
        document.documentElement.hasAttribute('data-demo'),
      link:null,publishing:false,viewers:0,frame:null,sent:0,
      poseOverride:'',autoCamera:true,offline:false,ready:false
    };
    const stageKeys={
      rig:['tailEnd','ribbonA','ribbonB','yaw','pitch','az','dz','breath','hip','dip','rollRad','headRotation',
        'headScale','headX','headY','neckX','neckY','atlas','chest','waist','clavicle','turnLag',
        'shoulderLift','tie','charm','jelly','armR','armL','reachR','reachL','cuffR','cuffL',
        'sinYaw','cosYaw','sinPitch','cosPitch'],
      phys:['irisScale','hlBounceY','bangAngle','bangTipAngle','bangBounceY','cherryAngle','backAngle',
        'sideLAngle','sideRAngle','rollBend','rollFree','rootAngle','midAngle','tipAngle','ptBounceY'],
      // Preserve the classic unadorned numeric packet and offsets.
      param:[...MOTION_KEYS,...EXPR_PARAM_KEYS.filter(key=>key!=='ParamPleading')],
      cameras:['portrait','face','wide','review','dress','full'],
      modes:['spherical-xy','parallax','planar','cylindrical-x'],
      leans:['hybrid','psd2live','langcore','agent-kit']
    };

    function packPose(r,blink,mouth,gx,gy){
      const k=stageKeys;
      const a=[1,state.frameTime,blink,mouth,gx,gy,state.visemeRound||0,state.visemeSpread||0,
        k.cameras.indexOf(usesSweepLens()?'review':state.camera),state.shotHeight||0,k.modes.indexOf(state.headMode),
        k.leans.indexOf(state.leanAlgo),state.physGain,state.fringeGain,+state.fringeShadow,
        +state.neckShadow,+state.translucentBrows];
      const push=(obj,keys)=>{for(const key of keys)a.push(obj[key]);};
      push(r,k.rig);push(state.p,k.param);push(r.p,MOTION_KEYS);push(phys,k.phys);
      for(const p of hairDynamics.values())a.push(p.root,p.tip,p.lift);
      for(const p of capDynamics.values())a.push(p.x,p.tip);
      for(const map of [partGain,fringeStrength])for(const gain of map.values())a.push(gain);
      for(const key of Object.keys(state.layerVisible))a.push(+state.layerVisible[key]);
      // Hairstyle IDs 0..2 start the original wardrobe block. A 3 here
      // introduces an optional eye parameter before that same block.
      if(state.p.ParamPleading>.00001)a.push(3,state.p.ParamPleading);
      // 4 is a standalone costume marker. Uniform packets stay byte-compatible.
      if(state.outfit==='cream')a.push(4);
      // Preserve the exact classic packet. Optional numeric fields are
      // appended only when the controller has an accessory or alternate cut.
      // Old packets 2 and 5 selected a retired clear rim. Keep those
      // readable and use a distinct range for tinted lenses.
      const trim=state.eyewear+(state.starPin?3:0)+(state.hat?hatPackets[state.hat]:state.eyewear===2?8:0);
      if(state.hairStyle==='twin'){
        a.push(2,+state.catEars,earImpulseAge(),trim);
        push(phys,twinKeys);
      }else if(state.catEars||state.hairStyle==='long'||trim){
        a.push(+(state.hairStyle==='long'),+state.catEars,earImpulseAge());
        if(trim)a.push(trim);
      }
      return a.map(n=>Math.round(n*100000)/100000);
    }

    function showStageFrame(canvas,a){
      const k=stageKeys;
      const base=17+k.rig.length+k.param.length+MOTION_KEYS.length+k.phys.length+
        3*hairDynamics.size+2*capDynamics.size+partGain.size+fringeStrength.size+Object.keys(state.layerVisible).length;
      const extended=a[base]===3;
      const pleading=extended?a[base+1]:0;
      if(extended&&!(pleading>0&&pleading<=1))return false;
      const marker=base+(extended?2:0);
      const cream=a[marker]===4;
      const count=marker+Number(cream);
      const twin=a.length===count+4+twinKeys.length;
      const withTrim=twin||a.length===count+4;
      const styled=a.length===count+3||withTrim;
      const trim=withTrim?a[count+3]:0;
      const hat=Math.max(0,hatPackets.findIndex(base=>trim>=base&&trim<base+6));
      const dressed=hat>0||trim===10||trim===13;
      if(!Number.isInteger(trim)||trim<0||(!dressed&&trim>5)||(hat&&a[count+1]))return false;
      const extras=hat?trim-hatPackets[hat]:dressed?trim-8:trim;
      if(a[0]!==1||(!styled&&a.length!==count)||!a.every(Number.isFinite))return false;
      if(styled&&(!(twin?[2]:[0,1]).includes(a[count])||![0,1].includes(a[count+1])))return false;
      if(twin&&a.slice(count+4).some(angle=>Math.abs(angle)>23))return false;
      let i=1;
      const pull=(obj,keys)=>{for(const key of keys)obj[key]=a[i++];};
      state.frameTime=a[i++];
      state.hairStyle=twin?'twin':styled&&a[count]?'long':'bob';
      state.outfit=cream?'cream':'uniform';
      twinKeys.forEach((key,j)=>{phys[key]=twin?a[count+4+j]:0;});
      // Keep the glasses and pin from legacy wardrobe frames.
      state.hat=hatKinds[hat]?hat:0;state.catEars=!!(styled&&a[count+1]);
      state.eyewear=dressed?extras%3:+(extras%3!==0);state.starPin=extras>=3;
      state.earCue=styled&&a[count+2]>=0?state.frameTime-1000*a[count+2]:null;
      const blink=a[i++],mouth=a[i++],gx=a[i++],gy=a[i++];
      state.visemeRound=a[i++];state.visemeSpread=a[i++];
      state.camera=k.cameras[a[i++]];state.shotHeight=a[i++]||null;
      state.headMode=k.modes[a[i++]];state.leanAlgo=k.leans[a[i++]];
      state.physGain=a[i++];state.fringeGain=a[i++];
      state.fringeShadow=!!a[i++];state.neckShadow=!!a[i++];state.translucentBrows=!!a[i++];
      const r={};pull(r,k.rig);pull(state.p,k.param);
      state.p.ParamPleading=pleading;
      r.p={...state.p};pull(r.p,MOTION_KEYS);pull(phys,k.phys);
      // A controller left open from an older build can still send
      // 30-degree poses. Keep the rig's original /30 calibration while
      // constraining its angle and matching trigonometric values.
      const limit=state.turnLimit;
      const angle=arClamp(r.yaw*30,-limit,limit);
      if(Math.abs(r.yaw*30)>limit){
        r.yaw=angle/30;r.sinYaw=Math.sin(angle*RAD);r.cosYaw=Math.cos(angle*RAD);
      }
      for(const params of [state.p,r.p]){
        params.ParamAngleX=arClamp(params.ParamAngleX,-limit,limit);
      }
      for(const p of hairDynamics.values()){p.root=a[i++];p.tip=a[i++];p.lift=a[i++];}
      for(const p of capDynamics.values()){p.x=a[i++];p.tip=a[i++];}
      for(const map of [partGain,fringeStrength])for(const key of map.keys())map.set(key,a[i++]);
      for(const key of Object.keys(state.layerVisible)){
        const visible=!!a[i++];
        if(state.layerVisible[key]!==visible)setPartVisible(key,visible);
      }
      r.lean=computeLeanRig(r.dz,state.leanAlgo);
      r.head=headTransform(r.headX,r.headY,r.headRotation,r.headScale);
      state.jaw=state.renderedMouth=mouth;state.renderedBlink=blink;
      displayRig(canvas,r,blink,mouth,gx,gy);
      return true;
    }

    function publishPose(r,blink,mouth,gx,gy){
      const p=performing,ws=p.link,now=performance.now();
      if(!p.publishing||p.stage||state.exporting||!p.viewers||ws?.readyState!==1||
          ws.bufferedAmount>24576||now-p.sent<13)return;
      p.sent=now;
      const a=packPose(r,blink,mouth,gx,gy);
      if(a.every(Number.isFinite))ws.send(JSON.stringify(a));
    }

    function drawOutput(now){
      const p=performing,canvas=document.getElementById('live2d-canvas');
      if(p.frame){
        if(p.frame!==p.lastFrame||canvas.width!==p.width||canvas.height!==p.height){
          p.lastFrame=p.frame;p.width=canvas.width;p.height=canvas.height;
          showStageFrame(canvas,p.frame);
        }
        lastTime=now;
        return;
      }
      // A newly opened receiver is usable as an idle character too.
      if(p.lastFrame){
        p.lastFrame=null;
        state.hairStyle='bob';state.catEars=false;state.earCue=null;
        state.eyewear=0;state.starPin=false;state.hat=0;state.outfit='uniform';
        restoreLayerVisibility();
        for(const map of [fringeStrength,partGain])for(const k of map.keys())map.set(k,1);
        state.camera='portrait';state.shotHeight=null;state.headMode='spherical-xy';
        state.fringeGain=state.physGain=1;state.neckShadow=state.fringeShadow=true;
        state.p={...expressionParams(FACE.neutral),...Object.fromEntries(MOTION_KEYS.map(k=>[k,0]))};
        applyExpression('neutral',{animate:false});clearFringeMotion();
      }
      renderSingleFrame(now,true);
    }

    function performFrame(now,doStepPhysics,dt,canvas,present=true){
      const pointer=state.mouseTrack&&!state.stressActive&&!state.poseLock&&!state.exporting;
      return simulatePose(now,doStepPhysics,dt,1,canvas,present,pointer?1:0);
    }

    function setActFace(key){
      const face=document.getElementById('act-face');
      const p=performing;
      p.poseOverride=Object.hasOwn(FACE,key)?key:'';
      face.value=p.poseOverride;
      if(!state.routine){
        if(key)applyExpression(key);
        return;
      }
      const d=state.routine;
      d.faceStart=d.elapsed;d.faceFrom={...state.p};d.faceTarget=p.poseOverride;
      if(key){state.expr=key;markExpression(key);}
      if(d.paused){
        d.faceStart-=.3;
        sampleRoutine(performance.now(),d.elapsed,true);
        applyActFace(d);
        if(d.frame){
          d.frame.mouth=state.p.ParamMouthOpenY;
          d.frame.r.jawLine=null;
          d.frame.r.p=state.p;
          drawHeldFrame(document.getElementById('live2d-canvas'),d.frame);
        }
      }
    }

    function applyActFace(d){
      if(!d?.faceFrom)return;
      const t=arSmoothstep((d.elapsed-d.faceStart)/.24);
      const target=d.faceTarget?expressionParams(FACE[d.faceTarget]):
        ['twist','pitch','fringe'].includes(d.kind)?d.snapshot:state.p;
      for(const key of EXPR_PARAM_KEYS)state.p[key]=mix(d.faceFrom[key],target[key],t);
      if(!d.faceTarget&&t>=1){
        d.faceFrom=null;
        if(target===d.snapshot){state.expr=d.expr;markExpression(d.expr);}
      }
      if(d.faceTarget&&state.expr!==d.faceTarget){state.expr=d.faceTarget;markExpression(d.faceTarget);}
    }

    // Seek by integer frame for turn close-ups. The two-decimal label
    // is rounded and would land on a different physics tick.
    function reviewMark(button){
      const {turnFrame,restFrame}=button.dataset;
      return turnFrame?{kind:'turn',at:Number(turnFrame)/60}:{kind:'rest',at:Number(restFrame)};
    }

    function updateActButtons(){
      const d=state.routine;
      for(const b of document.querySelectorAll('[data-act]')){
        b.setAttribute('aria-pressed',String(b.dataset.act===d?.kind));
      }
      for(const b of document.querySelectorAll('[data-bob-clip]')){
        b.setAttribute('aria-pressed',String(b.dataset.bobClip===d?.kind));
      }
      for(const b of document.querySelectorAll('[data-rest-frame],[data-turn-frame]')){
        const {kind,at}=reviewMark(b);
        const held=d?.kind===kind&&d.paused&&Math.abs(d.elapsed%d.duration-at)<1e-6;
        b.setAttribute('aria-pressed',String(held));
      }
      if(!d)return;
      document.getElementById('act-loop').checked=d.loop;
      if(!performing.autoCamera)d.lockCamera=true;
      if(performing.poseOverride&&d.faceTarget!==performing.poseOverride){
        d.faceFrom={...state.p};d.faceTarget=performing.poseOverride;d.faceStart=d.elapsed;
      }
    }

    function sendStudio(action,extra={}){
      const socket=performing.link;
      if(socket?.readyState===1){socket.send(JSON.stringify({action,...extra}));return true;}
      showToast('桥接未连接，请用启动脚本打开演出页');
      return false;
    }

    function linkStatus(item){
      const p=performing,get=id=>document.getElementById(id);
      p.publishing=item.publishing;p.viewers=item.viewers;
      const publish=get('studio-publish');
      const display=item.busy?'其他页面正在输出':item.publishing?'关闭输出':'开启输出';
      if(publish.textContent!==display)publish.textContent=display;
      publish.disabled=!!item.busy;publish.setAttribute('aria-pressed',String(item.publishing));
      const viewers=get('studio-viewers');
      const count=item.viewers?item.viewers+' 个接收端':item.publishing?'等待网页挂件':'未输出';
      if(viewers.textContent!==count)viewers.textContent=count;
      viewers.classList.toggle('active',item.publishing&&item.viewers>0);
    }

    async function openStudioLink(){
      const p=performing;
      if(location.protocol!=='http:'||!['127.0.0.1','localhost'].includes(location.hostname))return;
      const retry=()=>{
        p.link=null;p.frame=null;
        if(!p.stage)linkStatus({state:'error',text:'等待本地桥接重新上线',viewers:0,publishing:false});
        clearTimeout(p.retry);p.retry=setTimeout(openStudioLink,2400);
      };
      try{
        const response=await fetch('/studio/link',{cache:'no-store',signal:AbortSignal.timeout(4000)});
        if(!response.ok)throw Error();
        const {port}=await response.json();
        if(!Number.isInteger(port)||port<1024||port>65535)throw Error();
        const socket=p.link=new WebSocket('ws://127.0.0.1:'+port+(p.stage?'/stage':'/studio'));
        socket.onopen=()=>{
          if(p.stage)return;
          p.ready=true;
          if(p.resumeOutput)sendStudio('publish');
        };
        socket.onclose=()=>{if(p.link===socket)retry();};
        socket.onmessage=e=>{
          const data=JSON.parse(e.data);
          if(p.stage){p.frame=Array.isArray(data)&&data.length?data:null;return;}
          linkStatus(data);
        };
      }catch(_){retry();}
    }

    // Opening the movie suspends the live renderer, without advancing
    // motion time or changing a pose the viewer previously paused on.
    function initOfflineShowcase(now,opts){
      const get=id=>document.getElementById(id);
      const button=get('watch-film'),dialog=get('film-view'),player=get('film-player');
      let held=null;
      // The standalone fitting room only needs the model. The bundled
      // music video belongs to the regular offline showcase.
      const dress=!!document.documentElement.dataset.initialOutfit;
      const fitting=dress||!!document.documentElement.dataset.initialHat;
      button.hidden=fitting;
      button.onclick=()=>{
        held=state.routine&&!state.routine.paused?state.routine:null;
        if(held)controlPlayback('pause');
        state.watchingFilm=true;
        get('film-error').hidden=true;
        dialog.showModal();
        if(!player.src||player.error)player.src='Hazel-love.mp4';
        else player.currentTime=0;
        player.play().catch(error=>{
          if(dialog.open&&error.name!=='AbortError'&&error.name!=='NotAllowedError')
            get('film-error').hidden=false;
        });
      };
      player.onerror=()=>{get('film-error').hidden=false;};
      get('film-return').onclick=()=>dialog.close();
      dialog.onclose=()=>{
        player.pause();
        state.watchingFilm=false;
        lastTime=performance.now();
        if(held&&held===state.routine&&held.paused)controlPlayback('pause');
        held=null;
      };
      if(!['demo','mode','view','expr','turn'].some(k=>opts.has(k)) &&
          !matchMedia('(prefers-reduced-motion: reduce)').matches){
        get('act-sound').checked=false;
        if(dress&&['dress','full'].includes(state.camera)&&performing.autoCamera)get('act-camera').click();
        startRoutine(now,true,dress?'twist':fitting||state.hairStyle==='twin'?'sweep':'encore');
      }
    }

    function initPerformance(){
      const p=performing,get=id=>document.getElementById(id);
      if(p.stage){
        document.documentElement.classList.add('stage-only');
        document.title='灰泽满 · 透明画面';
        setMouseTrack(false);
        openStudioLink();
        return;
      }
      initLooks();
      document.body.classList.toggle('act-demo',p.demo);
      if(p.demo)document.querySelector('[data-tab="perform"]').click();
      for(const [key,face] of Object.entries(FACE))get('act-face').add(new Option(face.label,key));
      get('act-face').onchange=e=>setActFace(e.target.value);
      get('tracking-hair').oninput=e=>{
        state.trackingHair=arClamp(Number(e.currentTarget.value),0,1.5);
        get('tracking-hair-value').value=state.trackingHair.toFixed(2)+'×';
      };
      get('act-sound').onchange=e=>{
        if(!e.target.checked)stopKissSound(state.routine);
      };
      get('act-loop').onchange=e=>{
        if(state.routine&&state.routine.loop!==e.target.checked)controlPlayback('loop');
      };
      get('act-camera').onclick=e=>{
        p.autoCamera=!p.autoCamera;
        e.currentTarget.textContent=p.autoCamera?'自动取景':'固定镜头';
        e.currentTarget.setAttribute('aria-pressed',String(p.autoCamera));
        if(state.routine){state.routine.lockCamera=!p.autoCamera;state.shotHeight=null;}
      };
      for(const button of document.querySelectorAll('[data-act]')){
        button.onclick=()=>{
          const kind=button.dataset.act,stop=state.routine?.kind===kind;
          stopRoutine();stopStress();
          if(!stop)startRoutine(performance.now(),get('act-loop').checked,kind);
        };
      }
      const online=location.protocol==='http:'&&['127.0.0.1','localhost'].includes(location.hostname);
      const target=get('studio-target'),path=online?location.origin+'/stage':'http://127.0.0.1:8767/stage';
      target.value=path;get('studio-open').href=path;
      if(!online){
        get('studio-offline').classList.remove('hidden');
        get('studio-open').href='http://127.0.0.1:8767/demo';get('studio-open').textContent='本机控制页 ↗';
        get('studio-publish').disabled=true;
      }
      get('studio-copy').onclick=async()=>{
        try{await navigator.clipboard.writeText(path);showToast('已复制透明画面地址');}
        catch(_){target.focus();target.select();showToast('地址已选中，按 Ctrl+C 或 ⌘C 复制');}
      };
      get('studio-publish').onclick=()=>{
        p.resumeOutput=!p.publishing;
        if(!sendStudio(p.publishing?'release':'publish'))p.resumeOutput=false;
      };
      if(online)openStudioLink();
    }
