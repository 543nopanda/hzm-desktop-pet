    const DEFAULT_TURN = 25;
    const state = {
      turnLimit: DEFAULT_TURN,
      headMode: 'spherical-xy',
      leanAlgo: 'hybrid', // 'hybrid' | 'psd2live' | 'langcore' | 'agent-kit'
      expr: 'neutral',
      // Smooth facial-parameter blend between expressions (~0.22 s)
      exprTransition: null,
      mouseTrack: true,
      trackingHair: 1,
      pointerVelocity: {},
      poseLock: false,
      gesture: null,
      autoBlink: true,
      breath: true,
      sway3d: true,
      swayGain: .55,
      trackingX: 0, trackingY: 0,
      camera: 'portrait', chart: false, ready: false,
      frameTime: 0, doubleBlink: false, visemeRound: 0, visemeSpread: 0,
      talkSim: false,
      showPivots: false,
      showMesh: false,
      bobView: '',inspectHair:false,domeInk:true,
      hairStyle:'bob',outfit:'uniform',catEars:false,earCue:null,hat:0,eyewear:0,starPin:false,singMic:0,singSway:0,
      translucentBrows: false,
      fringeShadow: true, neckShadow: true,
      physGain: 1.0,
      fringeGain: 1.0,
      stressActive: false,
      stressStart: 0,
      // Live2D Parameters
      p: {
        ParamAngleX: 0,
        ParamAngleY: 0,
        ParamAngleZ: 0,
        ParamBodyAngleX: 0,
        ParamBodyAngleY: 0,
        ParamBodyAngleZ: 0,
        ParamWaist: 0,
        ParamShoulder: 0,
        ParamShoulderTilt: 0,
        ParamArmL: 0,
        ParamArmR: 0,
        ParamDepthZ: 0,
        ParamEyeBallX: 0,
        ParamEyeBallY: 0,
        ParamEyeLOpen: 1,
        ParamEyeROpen: 1,
        ParamEyeSmile: 0,
        ParamBrowLY: 0,
        ParamBrowRY: 0,
        ParamBrowForm: 0,
        ParamMouthOpenY: 0,
        ParamMouthForm: 0.2,
        ParamCheek: 0,
      },
      targetMouse: { x: 0, y: 0 },
      dragImpulse: 0,
      layerVisible: {},
      micro: {
        browL: 0, browR: 0, browForm: 0,
        eyeSmile: 0, eyeOpen: 0,
        cheek: 0, mouthForm: 0,
        gazeX: 0, gazeY: 0,
        roll: 0, pitch: 0, yaw: 0
      },
    };

    // Keep authored curves in model degrees. Only scale the last part of
    // a stroke, preserving the timing and amplitude of small head gestures.
    function motionTarget(index,value) {
      if(index!==0)return value;
      const a=Math.abs(value);
      const start=state.turnLimit*.6;
      if(a<=start)return value;
      const t=Math.min(1,(a-start)/(30-start));
      const range=state.turnLimit-start;
      return Math.sign(value)*(start+range*t*(2-t)+
        (30-start-2*range)*t*(1-t)*(1-t));
    }

    const SLIDER_DEFS_HEAD = [
      { key: 'ParamAngleX', label: '头部左右转 (AngleX)', min: -DEFAULT_TURN, max: DEFAULT_TURN, step: 0.5 },
      { key: 'ParamAngleY', label: '头部抬头低头 (AngleY)', min: -30, max: 30, step: 0.5 },
      { key: 'ParamAngleZ', label: '头部歪头倾斜 (AngleZ)', min: -30, max: 30, step: 0.5 },
      { key: 'ParamBodyAngleX', label: '胸廓左右转', min: -10, max: 10, step: 0.2 },
      { key: 'ParamBodyAngleY', label: '挺胸 / 含胸', min: -10, max: 10, step: 0.2 },
      { key: 'ParamBodyAngleZ', label: '躯干侧倾', min: -7, max: 7, step: .1 },
      { key: 'ParamDepthZ', label: '上半身前倾 / 后仰', min: -1, max: 1, step: 0.02 },
      { key: 'ParamWaist', label: '腰部拧转', min: -1, max: 1, step: .02 },
      { key: 'ParamShoulder', label: '双肩提落', min: -1, max: 1, step: .02 },
      { key: 'ParamShoulderTilt', label: '肩线倾斜', min: -1, max: 1, step: .02 },
      { key: 'ParamArmL', label: '左臂摆幅', min: -1, max: 1, step: .02 },
      { key: 'ParamArmR', label: '右臂摆幅', min: -1, max: 1, step: .02 },
    ];
    const SLIDER_DEFS_FACE = [
      { key: 'ParamEyeBallX', label: '视线左右 (EyeBallX)', min: -1, max: 1, step: 0.02 },
      { key: 'ParamEyeBallY', label: '视线上下 (EyeBallY)', min: -1, max: 1, step: 0.02 },
      { key: 'ParamEyeLOpen', label: '左眼开度 (EyeLOpen)', min: 0, max: 1.2, step: 0.02 },
      { key: 'ParamEyeROpen', label: '右眼开度 (EyeROpen)', min: 0, max: 1.2, step: 0.02 },
      { key: 'ParamEyeSmile', label: '笑眼月牙 (EyeSmile)', min: 0, max: 1, step: 0.02 },
      { key: 'ParamBrowLY', label: '左眉升降 (BrowLY)', min: -1, max: 1, step: 0.02 },
      { key: 'ParamBrowRY', label: '右眉升降 (BrowRY)', min: -1, max: 1, step: 0.02 },
      { key: 'ParamBrowForm', label: 'VBridger 眉形倾斜', min: -1, max: 1, step: 0.02 },
      { key: 'ParamMouthOpenY', label: '嘴部张开 (MouthOpenY)', min: 0, max: 1, step: 0.02 },
      { key: 'ParamMouthForm', label: '嘴角微笑/嘟嘴', min: -1, max: 1, step: 0.02 },
      { key: 'ParamCheek', label: '害羞/鼓腮红晕', min: 0, max: 1, step: 0.02 },
      { key: 'ParamIris', label: '虹膜大小', min: .78, max: 1.15, step: .01 },
      { key: 'ParamGlare', label: '眼尾上挑', min: 0, max: 1, step: .01 },
      { key: 'ParamRound', label: '圆唇', min: 0, max: 1, step: .01 },
      { key: 'ParamSkew', label: '嘴角偏移', min: -1, max: 1, step: .01 },
      { key: 'ParamPuff', label: '鼓腮幅度', min: 0, max: 1, step: .01 },
      { key: 'ParamTears', label: '眼眶水光', min: 0, max: 1, step: .01 },
      { key: 'ParamShade', label: '面部暗影', min: 0, max: 1, step: .01 },
      { key: 'ParamSparkle', label: '眼中星光', min: 0, max: 1, step: .01 },
      { key: 'ParamPleading', label: '眼巴巴 · 圆光', min: 0, max: 1, step: .01 },
    ];

    // Physics state: 3-stage strand (ponytail_left + vertical bounce), multi-zone front hair (sideL/bangC/sideR), gravity back hair, & iris spring jiggle
    // Six signed angles in degrees. Velocities stay local to the
    // producer. A transparent receiver gets the evaluated angles.
    const twinKeys=['twinWestRoot','twinWestMid','twinWestEnd','twinEastRoot','twinEastMid','twinEastEnd'];
    const phys = {
      ...Object.fromEntries(twinKeys.flatMap(k=>[[k,0],[k+'V',0]])),
      twinSupportHistory:null,
      depthTarget: null,
      prevDepthZ: 0,
      rootAngle: 0, rootVel: 0,
      midAngle: 0, midVel: 0,
      tipAngle: 0, tipVel: 0,
      ptBounceY: 0, ptBounceVel: 0,
      bangAngle: 0, bangVel: 0,
      bangTipAngle: 0, bangTipVel: 0,
      bangBounceY: 0, bangBounceVel: 0,
      rollInput: 0, rollBend: 0, rollBendV: 0, rollFree: 0, rollFreeV: 0,
      sideLAngle: 0, sideLVel: 0,
      sideRAngle: 0, sideRVel: 0,
      backAngle: 0, backVel: 0,
      cherryAngle: 0, cherryVel: 0,
      // Smooth spring-damped pupil tracking & blink-open specular jiggle
      gazeX: 0, gazeY: 0, gazeVx: 0, gazeVy: 0,
      irisScale: 1.0, irisScaleVel: 0,
      hlBounceY: 0, hlBounceVel: 0,
      prevBlink: 1.0,
      prevAx: 0, prevAy: 0, prevAz: 0,
      historyRoot: new Array(90).fill(0),
      historyTip: new Array(90).fill(0),
    };

    const loadedImgs = {};

    function showToast(msg) {
      const t = document.getElementById('toast');
      t.textContent = msg;
      t.style.opacity = '1';
      clearTimeout(showToast._timer);
      showToast._timer = setTimeout(() => { t.style.opacity = '0'; }, 1800);
    }

    function lockPose(on,selected=null) {
      state.poseLock = on;
      state.gesture = null;
      document.getElementById('pose-status').textContent = on
        ? '已锁定 · 开启追踪可解除' : '点击九宫格锁定角度';
      document.querySelectorAll('.pose-btn').forEach(button => {
        button.setAttribute('aria-pressed',String(button===selected));
      });
      const sway = document.getElementById('toggle-sway');
      sway.textContent = on ? '自然摆动 · 暂停' : state.sway3d ? '自然摆动 · 开' : '自然摆动 · 关';
      sway.className = state.sway3d && !on ? 'selected' : '';
      sway.setAttribute('aria-pressed',String(state.sway3d && !on));
    }

    function buildSliders(containerId, defs) {
      const el = document.getElementById(containerId);
      el.innerHTML = '';
      defs.forEach(d => {
        const row = document.createElement('div');
        row.className = 'space-y-0.5';
        row.innerHTML = `
          <div class="flex justify-between text-[11px]">
            <span class="text-slate-300">${d.label}</span>
            <span id="val-${d.key}" class="font-mono text-emerald-300">${state.p[d.key].toFixed(2)}</span>
          </div>
          <input type="range" id="rng-${d.key}" min="${d.min}" max="${d.max}" step="${d.step}" value="${state.p[d.key]}" class="w-full" />
        `;
        el.appendChild(row);
        const inp = row.querySelector('input');
        inp.setAttribute('aria-label', d.label);
        inp.addEventListener('input', () => {
          const value = parseFloat(inp.value);
          stopRoutine();
          stopStress();
          if (d.key === 'ParamDepthZ') phys.depthTarget = null;
          state.p[d.key] = value;
          inp.value = value;
          // Manual parameter edits take precedence over an in-flight expression tween.
          if (EXPR_PARAM_KEYS.includes(d.key)) state.exprTransition = null;
          if (d.key.startsWith('ParamAngle')) lockPose(true);
          if (defs===SLIDER_DEFS_HEAD) state.gesture = null;
          if (d.key.startsWith('ParamAngle') || d.key === 'ParamBodyAngleX' || d.key.startsWith('ParamEyeBall')) {
            if (state.mouseTrack) setMouseTrack(false);
          }
          document.getElementById('val-' + d.key).textContent = state.p[d.key].toFixed(2);
        });
      });
    }

    function syncSlidersUI() {
      [...SLIDER_DEFS_HEAD, ...SLIDER_DEFS_FACE].forEach(d => {
        const inp = document.getElementById('rng-' + d.key);
        const lbl = document.getElementById('val-' + d.key);
        if (inp) inp.value = state.p[d.key];
        if (lbl) lbl.textContent = state.p[d.key].toFixed(2);
      });
    }

    const partGain=new Map();
    function layerMotion(key){
      return partGain.get(key)??1;
    }

    // Each detail layer remains independently selectable and exportable.
    // The neutral twenty entries stay together with their attached planes.
    function faceParent(key) {
      if(['jaw-line','jaw-under'].includes(key))return 'face-skin';
      if(key.startsWith('nose-'))return 'nose';
      if(key==='lip-glint')return 'mouth-lips';
      const side=key.at(-1);
      if(key.startsWith('pupil-'))return 'irides-'+side;
      if(key.startsWith('lid-shade-'))return 'eyewhite-'+side;
      if(key.startsWith('lower-lash-')||key.startsWith('lid-fold-'))return 'eyelash-'+side;
      return key;
    }

    // Keep the two source wisps editable, but do not put them back on
    // the live character after loading a new view or resetting a scene.
    function defaultPartVisible(key){
      return key!=='wisp-west'&&key!=='wisp-east';
    }

    function restoreLayerVisibility(){
      for(const key of Object.keys(state.layerVisible)){
        const visible=defaultPartVisible(key);
        if(state.layerVisible[key]!==visible)setPartVisible(key,visible);
      }
    }

    function configureParts(){
      const labels=['头发','面部','头饰','衣服','挂坠'];
      const categories=new Map(labels.map(label=>[label,[]]));
      const rods=new Set(['temple-west','temple-east','curl-east','rear-base','tail-root',
        'tail-upper','tail-mid','tail-low','tail-end','catchlight-r','catchlight-l','jelly-body',
        'bow-0-silk','bow-1-silk','bead-0-body','bead-1-body',...Array.from(sheen.values(),a=>a[0])]);
      for(const layer of MANIFEST.layers)state.layerVisible[layer.name]??=true;
      for(const part of parts.values()){
        const group=groups.get(part.group);
        const label=group.parent==='topwear'?
          (['torso_core','arm_left','arm_right'].includes(group.id)?'衣服':'挂坠'):
          group.parent==='cherry_ornament'?'头饰':
          ['front hair','back hair','ponytail_left'].includes(group.parent)?'头发':'面部';
        part.category=label;
        if(label==='面部')part.control=faceParent(part.key);
        part.role??=hairRoles[part.key];
        part.animated=rods.has(part.key)||lockByKey.has(part.key)||capDynamics.has(part.key);
        if(part.animated && !lockByKey.has(part.key))partGain.set(part.key,1);
        state.layerVisible[part.key]??=defaultPartVisible(part.key);
        categories.get(label).push(part);
      }
      return categories;
    }

    function setPartVisible(key,visible){
      state.layerVisible[key]=visible;
      const p=parts.get(key);
      if(p)groups.get(p.group).dirty=true;
    }

    function buildLayerList(){
      const root=document.getElementById('layer-list');
      const filter=document.getElementById('layer-filter');
      const summary=document.getElementById('layer-summary');
      const count=document.getElementById('layer-total');
      const byCategory=state.categories;
      const totals=[...byCategory].map(([label,items])=>label+' '+items.length);
      const faceCount=new Set(byCategory.get('面部').map(p=>p.control)).size;
      summary.textContent=totals.join('  ·  ');
      count.textContent=parts.size+' 个图层';
      document.getElementById('layer-config').textContent=totals.join('  /  ');
      const open=new Set([...root.querySelectorAll('details[open]')].map(d=>d.dataset.label));
      if(!root.firstChild)open.add('头发');
      root.replaceChildren();
      const masterKeys={'头发':[['front hair','前发'],['back hair','后发'],['ponytail_left','侧马尾']],
        '面部':[['face','脸与耳'],['mouth','嘴部']],'衣服':[['topwear','服装与挂坠']],
        '头饰':[['cherry_ornament','双樱桃']]};
      const masters=Object.values(masterKeys).flat().map(([key])=>key);
      const toggle=(key,label,master=false)=>{
        const btn=document.createElement('button');
        btn.dataset.layer=key;
        btn.type='button';
        btn.title=master?'切换整组显示':label+' · 切换可见性';
        btn.setAttribute('aria-label',label);
        btn.className=master?'layer-master':'layer-vis-btn';
        const sync=()=>{
          const shown=state.layerVisible[key]!==false;
          btn.setAttribute('aria-pressed',String(shown));
          btn.textContent=master?label:shown?'◉':'○';
        };
        btn.onclick=()=>{
          setPartVisible(key,!state.layerVisible[key]);
          sync();
          if(key.startsWith('shine-')){
            root.querySelector('[data-label="头发"] .layer-master').setAttribute('aria-pressed',
              String(Array.from(sheen.values()).some(([id])=>state.layerVisible[id])));
          }
          reflect();
        };
        sync();
        return btn;
      };
      const reflect=()=>{
        let visible=0;
        for(const row of root.querySelectorAll('[data-piece]')){
          const p=parts.get(row.dataset.piece),g=groups.get(p.group);
          const disabled=(masters.includes(g.parent)&&!state.layerVisible[g.parent])||
            (p.key.startsWith('hair-shadow')&&!state.fringeShadow);
          const shown=!disabled && state.layerVisible[p.key];
          if(shown)visible++;
          row.classList.toggle('layer-off',!shown);
          row.querySelector('button').disabled=disabled;
          const input=row.querySelector('input');
          if(input)input.disabled=!shown;
        }
        count.textContent='已开启 '+visible+' / '+parts.size+' 层';
      };
      for(const [label,items] of byCategory){
        const details=document.createElement('details');
        details.dataset.label=label;
        details.open=open.has(label);
        const title=document.createElement('summary');
        title.textContent=label;
        const badge=document.createElement('span');
        badge.textContent=(label==='面部'?faceCount+' 组 · ':'')+items.length+' 层';
        title.append(badge);details.append(title);
        if(masterKeys[label]){
          const tools=document.createElement('div');
          tools.className='layer-masters';
          if(label==='头发'){
            const light=document.createElement('button');
            light.type='button';light.className='layer-master';light.textContent='刘海高光';
            light.setAttribute('aria-pressed',String(Array.from(sheen.values()).some(([id])=>state.layerVisible[id])));
            light.onclick=()=>{
              const show=!Array.from(sheen.values()).some(([id])=>state.layerVisible[id]);
              for(const [id] of sheen.values())setPartVisible(id,show);
              buildLayerList();
            };
            tools.append(light);
          }
          for(const [id,text] of masterKeys[label])tools.append(toggle(id,text,true));
          details.append(tools);
        }
        const ordered=[...items].sort((a,b)=>{
          const rank=p=>lockByKey.has(p.key)?0:p.group==='crown'?1:p.group==='ponytail_left'?3:2;
          if(label==='面部'){
            return items.findIndex(p=>p.key===a.control)-items.findIndex(p=>p.key===b.control)
              ||Number(a.key!==a.control)-Number(b.key!==b.control);
          }
          return rank(a)-rank(b);
        });
        for(const p of ordered){
          const row=document.createElement('div');
          const lock=lockByKey.has(p.key);
          row.className='part-row'+(lock?' fringe-row':'');
          row.dataset.piece=p.key;
          if(p.control){
            row.dataset.control=p.control;
            if(p.key!==p.control)row.classList.add('face-detail');
          }
          const name=document.createElement('span');
          name.textContent=p.label;
          name.title=p.role?p.role+' · '+p.key:p.key;
          row.append(toggle(p.key,p.label),name);
          if(p.animated){
            const gain=lock?fringeStrength:partGain;
            const slider=document.createElement('input');
            slider.type='range';slider.min=0;slider.max=1.5;slider.step=.05;
            slider.value=gain.get(p.key);
            slider.setAttribute('aria-label',p.label+'的摆动倍率');
            if(lock)slider.dataset.lockGain=p.key;
            else slider.dataset.partGain=p.key;
            const value=document.createElement('output');
            const sync=()=>{
              const f=Number(slider.value);
              gain.set(p.key,f);
              value.textContent=f.toFixed(2)+'×';
            };
            slider.addEventListener('input',sync);
            sync();
            row.append(slider,value);
          }else{
            const size=document.createElement('small');
            size.textContent=p.key.startsWith('hair-shadow')?'剪贴投影':p.dynamic?'表情联动':p.width+' × '+p.height;
            row.append(size);
          }
          details.append(row);
        }
        root.append(details);
      }
      filter.oninput=()=>{
        const q=filter.value.trim().toLowerCase();
        for(const detail of root.children){
          let n=0;
          for(const row of detail.querySelectorAll('[data-piece]')){
            const p=parts.get(row.dataset.piece);
            const family=parts.get(p.control)?.label||'';
            const match=!q || (p.category+p.label+p.key+family+(p.role||'')).toLowerCase().includes(q.replace('耳朵','耳'));
            row.hidden=!match;
            if(match)n++;
          }
          detail.hidden=n===0;
          if(q)detail.open=n>0;
        }
      };
      filter.oninput();
      reflect();
    }
