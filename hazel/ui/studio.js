    function initApp() {
      const canvas = document.getElementById('live2d-canvas');
      const opts = new URLSearchParams(window.location.search);
      if(performing.stage)document.documentElement.classList.add('stage-only');
      const viewSelect = document.getElementById('view-select');
      const cream=(opts.get('outfit')??document.documentElement.dataset.initialOutfit)==='cream';
      if(cream&&document.documentElement.dataset.initialOutfit)viewSelect.value='dress';
      if (['wide', 'portrait', 'face'].includes(opts.get('view'))||
          cream&&['dress','full'].includes(opts.get('view'))) viewSelect.value = opts.get('view');
      state.camera = viewSelect.value;
      viewSelect.addEventListener('change', () => {
        state.camera = viewSelect.value;
        if (state.routine) state.routine.lockCamera = true;
        state.shotHeight = null;
        if(state.routine?.paused&&state.routine.frame)drawHeldFrame(canvas,state.routine.frame);
      });
      document.getElementById('btn-routine').addEventListener('click', () => {
        if (state.routine) stopRoutine();
        else startRoutine();
      });
      for(const kind of ['fringe','twist','sway','pitch','turn']) {
        document.getElementById('btn-'+kind).addEventListener('click',()=>{
          const playing=state.routine?.kind===kind;
          stopRoutine();
          if(!playing)startRoutine(performance.now(),false,kind);
        });
      }
      for(const [key,action] of [['play','pause'],['next','next'],['loop','loop'],['stop','stop']]) {
        document.getElementById('motion-'+key).addEventListener('click',()=>controlPlayback(action));
      }
      document.getElementById('motion-rate').addEventListener('change',e=>
        controlPlayback('rate',Number(e.target.value)));
      document.addEventListener('click', e => {
        if (performing.demo&&state.routine&&e.target.closest('.expr-btn'))return;
        if (e.target.closest('.expr-btn, .pose-btn, .depth-btn, .lean-algo-btn, #btn-reset, #ama-stop, #voice-test')) {
          stopRoutine();
          stopStress();
        }
      },true);
      const bobModes=document.querySelectorAll('[data-bob-view]');
      function setBobView(mode) {
        state.bobView=mode;
        for(const b of bobModes)b.setAttribute('aria-pressed',String(b.dataset.bobView===mode));
        const legend=document.getElementById('bob-colours');
        legend.hidden=!['grid','dome','fringe'].includes(mode);
        const captions=mode==='fringe'?['中央主束','两侧次束','碎发与内尖']:['后脑与发根','贴脸侧发','外缘回钩'];
        captions.forEach((caption,i)=>{
          const item=legend.children[i];
          item.hidden=mode==='dome'&&i!==0;
          item.textContent=mode==='dome'?'后脑、发根和外缘共用一张网格':caption;
        });
      }
      for(const b of bobModes)b.onclick=()=>setBobView(b.dataset.bobView);
      // Use the same transport, timeline and pause point in all inspection views.
      for(const b of document.querySelectorAll('[data-bob-clip]')){
        b.onclick=()=>document.querySelector('[data-act="'+b.dataset.bobClip+'"]').click();
      }

      for(const b of document.querySelectorAll('[data-rest-frame],[data-turn-frame]')){
        const {kind,at}=reviewMark(b);
        b.onclick=()=>holdReviewFrame(kind,at);
      }

      const focus = document.getElementById('btn-focus');
      function focusMode(on) {
        if(on)setBobView('');
        // The comparison is local to the visible inspector. Restore its
        // checkbox setting on Escape without exposing it in a clean preview.
        state.inspectHair=!on&&!document.getElementById('tab-layers').classList.contains('hidden');
        document.body.classList.toggle('focus-mode', on);
        focus.setAttribute('aria-pressed', String(on));
        focus.textContent = on ? '退出纯净预览' : '纯净预览';
      }
      focus.addEventListener('click', () => focusMode(!document.body.classList.contains('focus-mode')));
      if (opts.get('mode') === 'clean') focusMode(true);
      document.addEventListener('keydown', e => {
        if (e.key === 'Escape') focusMode(false);
      });
      document.getElementById('btn-chart').addEventListener('click', e => {
        state.chart = !state.chart;
        e.currentTarget.setAttribute('aria-pressed', String(state.chart));
        document.getElementById('chart-panel').classList.toggle('hidden', !state.chart);
      });
      buildExpressions();
      const resize = () => {
        // During capture the recorder owns the backing resolution. Showing
        // the transport controls can resize the CSS stage between frames.
        if (state.capture || state.exporting) return;
        const rect = canvas.parentElement.getBoundingClientRect();
        if (rect.width < 1 || rect.height < 1) return;
        const density = Math.min(2.25, 2920 / rect.width, 2100 / rect.height);
        canvas.width = Math.max(1, Math.round(rect.width * density));
        canvas.height = Math.max(1, Math.round(rect.height * density));
      };
      new ResizeObserver(resize).observe(canvas.parentElement);
      resize();
      const size=MANIFEST.canvas_size*DENSITY;
      document.getElementById('art-size').textContent=size+' × '+size;
      document.getElementById('json-preview').textContent = JSON.stringify(
        { plan: MANIFEST.plan_json, sourceRig: MANIFEST.rig_json, liveExpressions: FACE, fringe },
        null,
        2
      );

      const turnRange=document.getElementById('turn-range');
      const setTurnRange=(value)=>{
        const limit=value===20?20:DEFAULT_TURN;
        state.turnLimit=limit;
        state.pointerVelocity.yaw=0;
        turnRange.value=String(limit);
        const def=SLIDER_DEFS_HEAD.find(d=>d.key==='ParamAngleX');
        def.min=-limit;def.max=limit;
        const inp=document.getElementById('rng-ParamAngleX');
        if(inp){inp.min=String(-limit);inp.max=String(limit);}
        for(const button of document.querySelectorAll('.pose-btn')){
          const angle=Math.sign(Number(button.dataset.px))*limit;
          button.dataset.px=String(angle);
          button.title='左右 '+angle+'°　俯仰 '+button.dataset.py+'°';
          if(button.getAttribute('aria-pressed')==='true'){
            state.p.ParamAngleX=angle;
            state.p.ParamEyeBallX=angle/36;
            state.p.ParamBodyAngleX=angle*.16;
          }
        }
        state.p.ParamAngleX=arClamp(state.p.ParamAngleX,-limit,limit);
        if(inp)syncSlidersUI();
      };
      const range=Number(opts.get('turn'));
      setTurnRange(range);
      turnRange.addEventListener('change',()=>{
        stopRoutine();stopStress();
        setTurnRange(Number(turnRange.value));
      });
      buildSliders('sliders-head', SLIDER_DEFS_HEAD);
      buildSliders('sliders-face', SLIDER_DEFS_FACE);
      for(const layer of MANIFEST.layers)state.layerVisible[layer.name]=true;
      document.getElementById('fringe-gain').addEventListener('input',e=>{
        state.fringeGain=Number(e.target.value);
        document.getElementById('fringe-value').value=state.fringeGain.toFixed(2)+'×';
      });
      document.getElementById('reset-fringe').addEventListener('click',()=>{
        document.querySelectorAll('#fringe-gain, .fringe-row input').forEach(el=>{
          el.value='1';
          el.dispatchEvent(new Event('input'));
        });
      });

      const extraLayers=['jelly','wear/raccoon','wear/cream'];
      if(opts.get('layers')!=='build')extraLayers.push(...MANIFEST.overrides.map(k=>'override/'+k));
      if (fringe.packed && opts.get('fringe')!=='trace') {
        extraLayers.push('crown',...fringeLocks.map(part=>part.key));
      }
      extraLayers.forEach(k => {
        const fn = k + '.png';
        if (IMAGES_B64[fn]) {
          const im = new Image();
          im.src = IMAGES_B64[fn];
          loadedImgs[k] = im;
        }
      });

      // Load embedded base64 images
      MANIFEST.layers.forEach(l => {
        if(!IMAGES_B64[l.file])return;
        const img = new Image();
        img.src = IMAGES_B64[l.file];
        loadedImgs[l.name] = img;
      });

      // Stage pointer tracking & click physics impulse
      const stage = document.getElementById('stage-wrap');
      stage.addEventListener('pointermove', e => {
        const rect = stage.getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        const cx = rect.left + rect.width * 0.5;
        const cy = rect.top + rect.height * (state.camera === 'full' ? .15 : state.camera === 'dress' ? .22 :
          state.camera === 'wide' ? .29 : state.camera === 'face' ? .62 : .435);
        const nx = (e.clientX - cx) / (rect.width * 0.55);
        const ny = -(e.clientY - cy) / (rect.height * 0.55);
        state.targetMouse.x = Math.max(-1, Math.min(1, nx));
        state.targetMouse.y = Math.max(-1, Math.min(1, ny));
      });
      stage.addEventListener('pointerleave', () => {
        state.targetMouse.x = 0;
        state.targetMouse.y = 0;
      });
      stage.addEventListener('pointerdown', () => {
        state.dragImpulse = (Math.random() > 0.5 ? 1 : -1) * 2.2;
      });

      // Controls wiring
      document.getElementById('head-mode-select').addEventListener('change', e => {
        const chosen = e.target.value;
        stopRoutine();
        e.target.value = state.headMode = chosen;
        showToast('已切换到' + e.target.selectedOptions[0].textContent);
      });
      document.getElementById('bg-select').addEventListener('change', e => {
        stage.classList.remove('canvas-bg-sage', 'canvas-bg-studio', 'canvas-bg-checker', 'canvas-bg-light', 'canvas-bg-classroom');
        stage.classList.add(e.target.value);
      });
      document.getElementById('toggle-mouse').addEventListener('click', () => {
        // Stop the player before restoring the tracking button. Otherwise
        // a saved "on" value gets toggled off again in the click handler.
        const on=!state.mouseTrack;
        if(state.routine || state.stressActive){
          const pose=state.p, gaze=[state.trackingX,state.trackingY];
          stopRoutine();
          stopStress();
          if(on){
            for(const key of ['ParamAngleX','ParamAngleY','ParamAngleZ','ParamBodyAngleX'])
              state.p[key]=pose[key];
            [state.trackingX,state.trackingY]=gaze;
          }
        }
        setMouseTrack(on);
      });
      const wireSimpleToggle = (id, key, onTxt, offTxt) => {
        const b = document.getElementById(id);
        b.addEventListener('click', () => {
          state[key] = !state[key];
          if (key==='talkSim' && !state[key] && !amadeus.speaking) releaseSpeech();
          b.textContent = state[key] ? onTxt : offTxt;
          b.className = state[key]
            ? 'px-2.5 py-1 rounded-md font-medium bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 transition'
            : 'px-2.5 py-1 rounded-md font-medium bg-slate-800 text-slate-300 border border-slate-700 transition';
        });
      };
      wireSimpleToggle('toggle-blink', 'autoBlink', '自动眨眼: 开', '自动眨眼: 关');
      wireSimpleToggle('toggle-breath', 'breath', '呼吸待机: 开', '呼吸待机: 关');
      document.getElementById('toggle-sway').addEventListener('click', () => {
        stopRoutine();
        stopStress();
        state.sway3d = state.poseLock || !state.sway3d;
        lockPose(false);
      });
      const swaySlider = document.getElementById('rng-sway-gain');
      const swayValLbl = document.getElementById('val-sway-gain');
      if (swaySlider) {
        swaySlider.addEventListener('input', () => {
          state.swayGain = parseFloat(swaySlider.value);
          if (swayValLbl) swayValLbl.textContent = state.swayGain.toFixed(2) + '×';
        });
      }
      wireSimpleToggle('toggle-talk', 'talkSim', '口播模拟: 开', '口播模拟: 关');
      wireSimpleToggle('toggle-pivots', 'showPivots', '关节轴心: 开', '关节轴心');
      wireSimpleToggle('toggle-mesh', 'showMesh', '变形网格: 开', '变形网格');

      document.getElementById('chk-translucent-brows').addEventListener('change', e => {
        state.translucentBrows = e.target.checked;
      });
      document.getElementById('rng-phys-gain').addEventListener('input', e => {
        state.physGain = parseFloat(e.target.value);
        document.getElementById('lbl-phys-gain').textContent = state.physGain.toFixed(1) + 'x';
      });

      document.querySelectorAll('.expr-btn').forEach(b => {
        b.addEventListener('click', () => {
          clearTimeout(amadeus.returnTimer);
          clearTimeout(amadeus.softReturnTimer);
          amadeus.timeline = [];
          amadeus.beatIndex = -1;
          const expr = b.dataset.expr;
          if(performing.demo&&state.routine)setActFace(expr);
          else {
            if(performing.demo)setActFace('');
            applyExpression(expr);
          }
        });
      });

      document.getElementById('btn-reset').addEventListener('click', () => {
        setBobView('');
        setActFace('');
        phys.depthTarget = null;
        lockPose(false);
        SLIDER_DEFS_HEAD.forEach(({key}) => { state.p[key] = 0; });
        applyExpression('neutral');
        document.querySelectorAll('.pose-btn, .depth-btn').forEach(b => {
          b.className = b.classList.contains('pose-btn') ? 'pose-btn' : 'depth-btn';
          b.setAttribute('aria-pressed','false');
        });
        state.targetMouse.x = 0; state.targetMouse.y = 0;
        state.pointerVelocity={};
        syncSlidersUI();
        showToast('已复位到正面中性姿态');
      });

      document.getElementById('btn-stress').addEventListener('click', () => {
        clearTimeout(amadeus.returnTimer);
        stopRoutine();
        if (state.stressActive) return stopStress();
        state.beforeStress = {p:{...state.p},expr:state.expr};
        state.stressActive = true;
        state.stressStart = performance.now();
        phys.depthTarget = null;
        SLIDER_DEFS_HEAD.forEach(({key}) => { state.p[key] = 0; });
        applyExpression('neutral',{animate:false});
        document.getElementById('stress-hud').classList.remove('hidden');
        document.getElementById('btn-stress').textContent = '■ 停止测试';
      });

      for(const [id,feature] of [['shadow-hair','fringeShadow'],['shadow-neck','neckShadow'],['dome-ink','domeInk']]){
        document.getElementById(id).addEventListener('change',e=>{
          state[feature]=e.target.checked;
          if(id==='shadow-hair'&&state.categories){
            buildLayerList();
          }
        });
      }
      document.getElementById('btn-show-all-layers').addEventListener('click', () => {
        setBobView('');
        for(const id of ['shadow-hair','shadow-neck','dome-ink'])document.getElementById(id).checked=true;
        state.fringeShadow=state.neckShadow=state.domeInk=true;
        restoreLayerVisibility();
        if(!state.categories)return;
        document.getElementById('layer-filter').value='';
        buildLayerList();
      });
      document.getElementById('reset-parts').addEventListener('click',()=>{
        document.querySelectorAll('#layer-list input[data-part-gain]').forEach(el=>{
          el.value='1';el.dispatchEvent(new Event('input'));
        });
      });

      document.getElementById('btn-copy-json').addEventListener('click', () => {
        const txt = document.getElementById('json-preview').textContent;
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(txt).then(() => showToast('已复制 plan.json 与 rig.json')).catch(() => {});
        } else {
          const ta = document.createElement('textarea');
          ta.value = txt; document.body.appendChild(ta); ta.select();
          document.execCommand('copy'); document.body.removeChild(ta);
          showToast('已复制 plan.json 与 rig.json');
        }
      });

      // Tabs
      document.querySelectorAll('.tab-btn').forEach(btn => {
        btn.addEventListener('click', () => {
          const tab = btn.getAttribute('data-tab');
          state.inspectHair=tab==='layers';
          if(!state.inspectHair&&state.bobView)setBobView('');
          document.querySelectorAll('.tab-btn').forEach(b => {
            const act = b.getAttribute('data-tab') === tab;
            b.className = act
              ? 'tab-btn py-2.5 text-emerald-300 border-b-2 border-emerald-400 bg-slate-800/30'
              : 'tab-btn py-2.5 text-slate-400 hover:text-slate-200 border-b-2 border-transparent';
          });
          document.querySelectorAll('.tab-panel').forEach(p => {
            p.classList.toggle('hidden', p.id !== 'tab-' + tab);
          });
        });
      });

      // 3×3 Pose Grid Inspector buttons
      document.querySelectorAll('.pose-btn').forEach(btn => {
        btn.addEventListener('click', () => {
          const px = Number(btn.getAttribute('data-px'));
          const py = Number(btn.getAttribute('data-py'));
          if (state.mouseTrack) setMouseTrack(false);
          lockPose(true,btn);
          SLIDER_DEFS_HEAD.forEach(({key}) => { state.p[key] = 0; });
          state.exprTransition = null;
          phys.depthTarget = null;
          state.p.ParamDepthZ = 0;
          state.p.ParamAngleX = px;
          state.p.ParamAngleY = py;
          state.p.ParamAngleZ = 0;
          state.p.ParamBodyAngleX = px * 0.16;
          state.p.ParamEyeBallX = px / 36;
          state.p.ParamEyeBallY = py / 40;
          syncSlidersUI();
          document.querySelectorAll('.depth-btn').forEach(b => b.className='depth-btn');
        });
      });

      const exportBtn = document.getElementById('btn-export-grid');
      if (exportBtn) exportBtn.addEventListener('click', exportPoseGridPNG);

      // Forward/Backward Lean-In / Lean-Out quick buttons
      document.querySelectorAll('.depth-btn').forEach(btn => {
        btn.addEventListener('click', () => {
          const d = Number(btn.getAttribute('data-depth'));
          phys.depthTarget = d;
          document.querySelectorAll('.depth-btn').forEach(b => {
            const act = b === btn;
            b.className = act
              ? 'depth-btn py-1.5 rounded-md text-[11px] bg-sky-500/25 text-sky-200 border border-sky-500/50 font-medium transition'
              : 'depth-btn py-1.5 rounded-md text-[11px] bg-slate-800/80 hover:bg-sky-500/25 text-slate-300 hover:text-sky-200 border border-slate-700/80 transition';
          });
        });
      });

      // Lean algorithm selector buttons (hybrid / psd2live / langcore / agent-kit)
      document.querySelectorAll('.lean-algo-btn').forEach(btn => {
        btn.addEventListener('click', () => {
          state.leanAlgo = btn.getAttribute('data-lean-algo');
          document.querySelectorAll('.lean-algo-btn').forEach(b => {
            const act = b === btn;
            b.className = act
              ? 'lean-algo-btn py-1 rounded text-[10px] bg-emerald-500/20 text-emerald-200 border border-emerald-500/40 font-medium transition'
              : 'lean-algo-btn py-1 rounded text-[10px] bg-slate-800/80 hover:bg-slate-700 text-slate-300 border border-slate-700/80 transition';
          });
          if (Math.abs(state.p.ParamDepthZ) < 0.15) phys.depthTarget = 0.95;
        });
      });

      // A wheel event overrides the last depth preset.
      const stageEl = document.getElementById('live2d-canvas');
      if (stageEl) {
        stageEl.addEventListener('wheel', (e) => {
          e.preventDefault();
          stopRoutine();
          stopStress();
          const base = phys.depthTarget !== null ? phys.depthTarget : state.p.ParamDepthZ;
          phys.depthTarget = arClamp(base + (e.deltaY < 0 ? 0.14 : -0.14), -1.0, 1.0);
        }, { passive: false });
      }

      const initial = opts.get('expr');
      applyExpression(Object.hasOwn(FACE, initial) ? initial : 'neutral', {animate: false});
      if(!performing.stage){
        initAmadeus();
        initVoiceBridge();
      }
      Promise.all(Object.values(loadedImgs).map(img => img.decode())).then(() => {
        prepareDetails();
        state.categories=configureParts();
        buildLayerList();
        const preview=document.getElementById('json-preview');
        preview.textContent=JSON.stringify({...JSON.parse(preview.textContent),
          density:DENSITY,layers:[...parts.values()],bindings:[...groups.values()].map(({dirty,...data})=>data)},null,2);
        initPerformance();
        state.ready = true;
        lastTime = performance.now();
        if (location.protocol==='file:' && document.documentElement.hasAttribute('data-demo') && !performing.stage)
          initOfflineShowcase(lastTime,opts);
        if (['1','loop'].includes(opts.get('demo'))) startRoutine(lastTime,opts.get('demo')==='loop');
        for(const kind of ['fringe','twist','sway','pitch','turn','rest','ma','encore','sweep']) {
          const demo=opts.get('demo');
          if(demo===kind || demo===kind+'-loop') startRoutine(lastTime,demo!==kind,kind);
        }
        requestAnimationFrame(render);
      }).catch(error => {
        console.error(error);
        showToast('部分图层加载失败，请重新打开页面');
        throw error;
      });
    }
