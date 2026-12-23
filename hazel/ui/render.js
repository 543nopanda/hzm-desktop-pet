    // Sample the opaque outline of the supplied art, not its transparent
    // image bounds. In a tall stage keep the crop above the end of the
    // original drawing. Only pan when a contour reaches the safety margin.
    const capOutline = [[107,4],[135,3],[171,4],[187,10],[218,33],[246,73],
      [260,110],[270,143],[277,174],[275,200],[244,228],[213,246],[204,268],
      [71,254],[34,228],[19,200],[9,174],[0,143],[9,110],[29,73],[59,33],[91,10]];
    const armOutline = [[356,264,502],[413,250,516],[477,236,539],[504,230,549],
      [536,224,542],[654,190,570],[682,190,570],[735,180,578],[766,176,582]];

    function frameModel(canvas,r,h) {
      const follow=arSmoothstep((467-h)/143);
      const stage=arSmoothstep((h-467)/273);
      const {x,y}=layerMeta['front hair'];
      let left=Infinity,right=-Infinity,crown=Infinity;
      const ribbon=state.hairStyle==='long';
      if(ribbon){
        for(const [u,v,layer] of ribbonBounds){
          const [px,py]=longPoint(r,u,v,layer);
          left=Math.min(left,px);right=Math.max(right,px);crown=Math.min(crown,py);
        }
        crown-=4*r.headScale;
      }else{
        for(const [u,v] of capOutline){
          const [px,py]=hairVertex(r,x+u,y+v,true);
          left=Math.min(left,px);right=Math.max(right,px);crown=Math.min(crown,py);
        }
        crown-=Math.max(0,rearCrownLift(r)-2.1)*r.headScale;
      }
      if(state.hairStyle==='twin'){
        for(const side of [-1,1]){
          const {outer,trim}=twinProjection(r,side);
          for(const [u,v] of twinBounds){
            const [px,py]=outer(u*side,v);
            left=Math.min(left,px);right=Math.max(right,px);crown=Math.min(crown,py);
          }
          const [tx,ty]=trim(24*side,-33);
          left=Math.min(left,tx);right=Math.max(right,tx);crown=Math.min(crown,ty);
        }
      }
      if(state.hat){
        for(const [px,py] of hatBounds(r)){
          crown=Math.min(crown,py);left=Math.min(left,px);right=Math.max(right,px);
        }
      }else if(state.catEars){
        for(const side of [-1,1]){
          // Bound the swept ear rather than chasing a twitch with the
          // lens. The brush, including the outer extremum, is mirrored.
          const root=side*(75-7*r.yaw*r.yaw)+13*r.sinYaw;
          const base=70+5.5*side*r.yaw+6.2*r.pitch;
          for(const [u,v] of [[-12,-77],[30,-76],[57,-60],[72,-35],[52,-10]]){
            const [px,py]=r.head(CX+root+side*u,base+v);
            crown=Math.min(crown,py);left=Math.min(left,px);right=Math.max(right,px);
          }
        }
      }
      const target=CX+(.2*(1-stage)+.62*follow)*(r.neckX+Math.sin(r.headRotation)*95);
      const slope=(1-4*follow)+(.28+.50*follow)*(r.neckY-(r.headScale-1)*213);
      const top=Math.min(slope,crown-11);
      const hem=Math.min(projectVest(r,227,765)[1],projectVest(r,536,765)[1],
        projectSleeve(r,177,765,-1)[1],projectSleeve(r,581,765,1)[1]);
      const availableWidth=canvas.width/canvas.height;
      if(state.outfit==='cream'&&h>=1000){
        // Fit the fingertips and the shoes without following every bounce.
        const upper=state.hat||state.catEars?-92:-21;
        const height=Math.max((h>1300?1635:958)-upper,780/availableWidth);
        const floor=h>1300?(1635+upper-height)*.5:upper;
        const scale=canvas.height/height;
        return {scale,x:canvas.width*.5-CX*scale,y:-floor*scale,centre:CX,top:floor,
          crown,left:CX-380,right:CX+380,hem:1594,height};
      }
      if(usesSweepLens()){
        // Do not chase the swinging tips, even on a narrow phone screen.
        // The vertical extension for the optional ears is fixed per take.
        const above=state.hat?73:state.catEars?65:0;
        const height=Math.max(sweepLens.height+above,sweepLens.width/availableWidth);
        const centre=CX+sweepLens.offset,scale=canvas.height/height;
        const floor=Math.min(sweepLens.top-above,hem-4-height);
        return {scale,x:canvas.width*.5-centre*scale,y:-floor*scale,
          centre,top:floor,crown,left,right,hem,height};
      }
      // The wide view also follows the cuff. Fade in this constraint
      // during a lens change so the shoulders do not cause a camera cut.
      if(stage>0) {
        for(const [v,a,b] of armOutline) {
          const l=projectSleeve(r,a,v,-1)[0],u=projectSleeve(r,b,v,1)[0];
          left=Math.min(left,mix(CX-144,l,stage));
          right=Math.max(right,mix(CX+144,u,stage));
        }
      }
      const minimum=state.hairStyle==='twin'?394:349;
      const width=Math.max(minimum,349+109*arClamp((h-467)/273,0,1),right-left+23);
      const headroom=(state.hat||state.catEars)?Math.max(0,slope-top)*(.94-.94*stage):0;
      const sceneHeight=Math.max(h+headroom,width/availableWidth);
      const half=sceneHeight*availableWidth*.5;
      const centre=arClamp(target,right+10-half,left-10+half);
      const floor=Math.min(top,hem-4-sceneHeight);
      const scale=canvas.height/sceneHeight;
      return {scale,x:canvas.width*.5-centre*scale,y:-floor*scale,centre,top:floor,
              crown,left,right,hem,height:sceneHeight};
    }

    function displayRig(canvas,r,blink,mouth,gx,gy) {
      const face = state.camera === 'face';
      const wide = state.camera === 'wide';
      const dress=state.outfit==='cream'&&(state.camera==='full'?1650:state.camera==='dress'?1000:0);
      const h = (!state.exporting && state.shotHeight) || dress || (face ? 324 : wide ? 740 : 467);
      const frame=frameModel(canvas,r,h);
      // Keep inspection local. Neither the stream nor a pose export
      // should inherit the reviewer's layer filter or mesh colours.
      const inspection=state.bobView&&!state.exporting&&!performing.stage?state.bobView:'';
      if(!state.exporting&&!performing.stage&&state.inspectHair){
        const label=document.getElementById('bob-angles');
        const value='X '+(30*r.yaw).toFixed(1)+'°  Y '+(30*r.pitch).toFixed(1)+'°  Z '+
          (r.headRotation/RAD).toFixed(1)+'°';
        if(label.value!==value)label.value=value;
      }
      const stage=getRenderer(canvas);
      stage.domeInk=!state.inspectHair||state.exporting||performing.stage||state.domeInk;
      stage.begin(frame.scale,frame.x,frame.y,inspection);
      drawAvatar(r,blink,mouth,gx,gy);
      if(typeof publishPose==='function')publishPose(r,blink,mouth,gx,gy);
    }

    const PLAYBACK_HZ=240;

    function drawHeldFrame(canvas,frame) {
      state.frameTime=frame.clock;
      state.jaw=frame.mouth;
      state.renderedBlink=frame.blink;
      state.renderedMouth=frame.mouth;
      displayRig(canvas,frame.r,frame.blink,frame.mouth,frame.gx,frame.gy);
    }

    function advanceRoutine(now,canvas,seeking=false) {
      const d=state.routine;
      if (d.paused && !d.step && d.frame) {
        drawHeldFrame(canvas,d.frame);
        return;
      }
      d.step=false;
      let time=routineTime(d,now);
      // Only the small pose and spring models need fixed ticks. Draw the
      // mesh once per screen frame. After returning from a background tab,
      // resume where the user left off instead of skipping the entire turn.
      if(!seeking && !state.capture && time-d.elapsed>.25*d.rate) {
        // Even a software renderer below four FPS must make progress.
        d.anchor=d.elapsed+.05*d.rate;
        d.start=now;
        time=d.anchor;
      }
      const goal=Math.floor(time*PLAYBACK_HZ+1e-7);
      if(d.frame && goal<=d.tick) {
        drawHeldFrame(canvas,d.frame);
        return;
      }
      if(d.cue&&!seeking)playKissSound(d,d.tick/PLAYBACK_HZ,goal/PLAYBACK_HZ);
      while(d.tick<goal) {
        const at=++d.tick/PLAYBACK_HZ;
        const draw=d.tick===goal;
        const blink=sampleRoutine(now,at,draw);
        if(!state.routine) {
          state.frameTime=now;
          simulatePose(now,true,1/PLAYBACK_HZ,1,canvas,true);
          return;
        }
        if(d.faceFrom)applyActFace(d);
        state.frameTime=d.origin+at*1000;
        simulatePose(now,true,1/PLAYBACK_HZ,blink,canvas,draw);
      }
    }

    function renderSingleFrame(now, doStepPhysics = true) {
      const canvas=document.getElementById('live2d-canvas');
      const dt=doStepPhysics ? arClamp((now-lastTime)/1000,.001,.05) : 0;
      state.frameTime = now;
      if (doStepPhysics) {
        lastTime = now;
        fpsFrames++;
        if (now - fpsLast >= 500) {
          const fps = Math.round((fpsFrames * 1000) / (now - fpsLast));
          document.getElementById('fps-readout').textContent = (state.backend || '')+' · '+fps+' FPS';
          fpsFrames = 0;
          fpsLast = now;
        }
        blendExpression(now);
        if (state.routine) return advanceRoutine(now,canvas);
        if (state.stressActive) {
          updateStressTest(now, dt);
          state.trackingX = state.trackingY = 0;
        } else if (!state.poseLock && !state.exporting &&
          state.mouseTrack) {
          // Integrate live controls, attachments and hair on the same clock
          // as the motion player. Render, publish and update the chart once.
          const count=Math.max(1,Math.ceil(dt*PLAYBACK_HZ-1e-8));
          const tick=dt/count;
          for(let step=1;step<=count;step++){
            state.frameTime=now-(count-step)*tick*1000;
            if(state.mouseTrack)followPointer(tick);
            performFrame(state.frameTime,true,tick,canvas,step===count);
          }
          if(state.mouseTrack&&!document.getElementById('tab-params').classList.contains('hidden'))syncSlidersUI();
          return;
        }
      }
      if(typeof performFrame==='function')performFrame(now,doStepPhysics,dt,canvas);
      else simulatePose(now,doStepPhysics,dt,1,canvas,true);
    }

    function simulatePose(now,doStepPhysics,dt,demoBlink,canvas,present,pursuit=0) {
      const breathPhase = state.breath ? Math.sin(state.frameTime / 1060) * .8 + .20 * Math.sin(state.frameTime / 1700) : 0;
      const blinkFactor = state.routine ? demoBlink : doStepPhysics ? blinkAt(now) : 1;
      let mouthOpen = state.p.ParamMouthOpenY;
      const speech = doStepPhysics && !state.stressActive && !state.routine && (amadeus.speaking || state.talkSim);
      if (speech) {
        mouthOpen = stepAmadeusLipSync(now, dt);
      } else if (doStepPhysics) {
        state.visemeRound = state.visemeSpread = 0;
        if (!state.stressActive && state.breath) {
          mouthOpen = arClamp(mouthOpen + Math.sin(state.frameTime / 81) * .017 * state.p.ParamTears, 0, 1);
        }
      }
      if (doStepPhysics) {
        stepAmadeusExpressionTimeline(now, dt, speech);
        stepSpeechMicroExpressions(now, dt, speech && !state.poseLock && !state.exporting);
        const wantMic = amadeus.singing && !state.stressActive && !state.routine && !state.exporting
          && (amadeus.singMicEnabled ?? (document.getElementById('cover-mic-show')?.checked !== false)) ? 1 : 0;
        // Fade on elapsed time even when a hidden window throttles
        // rendering. Keep the smaller fixed steps for hair and body physics.
        const singDt = state.singMixAt == null ? dt : arClamp((now - state.singMixAt) / 1000, 0, 2);
        state.singMixAt = now;
        state.singMic = mix(state.singMic || 0, wantMic, 1 - Math.exp(-5.8 * singDt));
        if (state.singMic < 0.002 && !wantMic) state.singMic = 0;
        const wantSway = amadeus.singing && speech && !state.poseLock && !state.stressActive && !state.routine && !state.exporting ? 1 : 0;
        state.singSway = mix(state.singSway || 0, wantSway, 1 - Math.exp(-3.2 * singDt));
        if (state.singSway < 0.002 && !wantSway) state.singSway = 0;
      }
      if (amadeus.singing && !speech) mouthOpen = 0;
      state.renderedMouth = mouthOpen;
      state.renderedBlink = blinkFactor;
      const locked = state.poseLock && !state.routine && !state.stressActive;
      const affect = state.stressActive || state.exporting || locked ? 0 : 1;
      const ms = state.micro;
      const poseRoll = (state.p.ParamExprRoll + ms.roll) * affect;
      const syllable = speech ? amadeus.speechBeat : 0;
      const posePitch = (state.p.ParamExprPitch + ms.pitch - joint('articulation',syllable*3.2,14,.85,dt))*affect;
      const swayOn = !locked && state.sway3d && !state.stressActive && !state.routine && state.swayGain > 0.005;
      const sg = swayOn ? state.swayGain : 0;
      const t1 = now * 0.00103;
      const t2 = now * 0.00067;
      // Weight shifts first. The neck and head respond later.
      let swayBodyX = sg ? (Math.sin(t1) * 0.78 + Math.sin(t2 + 1.1) * 0.22) * 8.2 * sg : 0;
      let swayBodyZ = sg ? (Math.sin(t1 - 0.14) * 0.80 + Math.sin(t2 + 0.7) * 0.20) * 2.5 * sg : 0;
      let swayDipY = sg ? (-Math.cos(t1 * 2.0) * 0.74 + Math.sin(t2) * 0.26) * 3.0 * sg : 0;
      const swayMicroLean = sg ? Math.sin(t1 * 2.0 - 0.55) * 0.06 * sg : 0;
      const swayNeckY = sg ? (-Math.cos(t1 * 2.0 - 0.38) * 0.72 + Math.sin(t2 - 0.2) * 0.28) * 1.45 * sg : 0;
      let swayHeadX = sg ? (Math.sin(t1 - 0.52) * 0.78 + Math.sin(t2 + 0.55) * 0.22) * 6.8 * sg : 0;
      let swayHeadY = sg ? (Math.sin(t1 * 2.0 - 0.82) * 0.74 + Math.cos(t2 - 0.35) * 0.26) * 3.5 * sg : 0;
      let swayHeadZ = sg ? (Math.sin(t1 - 0.66) * 0.78 + Math.sin(t2 + 0.35) * 0.22) * -4.8 * sg : 0;
      // Expressive musical body & head swaying during AI cover singing.
      if (!locked && !state.stressActive && !state.routine && state.singSway > 0.002) {
        const mood = amadeus.singMood || 'warm';
        const spd = (mood === 'energetic' || mood === 'bright') ? 1.55 : (mood === 'playful' ? 1.40 : 1.08);
        const mt = now * 0.001 * spd;
        const groove = state.singSway * (0.58 + 0.52 * arClamp(amadeus.bassBeat || 0, 0, 1) + 0.30 * arClamp(amadeus.vocalEnergy || 0, 0, 1));
        swayBodyX += (Math.sin(mt) * 0.80 + Math.sin(mt * 0.5 + 0.9) * 0.20) * 6.4 * groove;
        swayBodyZ += Math.sin(mt - 0.18) * 2.4 * groove;
        swayDipY += (-Math.cos(mt * 2.0) * 0.78 + Math.sin(mt) * 0.22) * 2.6 * groove;
        swayHeadX += Math.sin(mt - 0.45) * 5.2 * groove;
        swayHeadY += (-Math.cos(mt * 2.0 - 0.6) * 2.4) * groove;
        swayHeadZ += Math.sin(mt - 0.55) * -7.4 * groove;
      }
      const swayGazeX = (sg || state.singSway > 0.002) ? (-swayHeadX * 0.010) : 0;

      // The depth preset eases to the target before projecting the head.
      if (doStepPhysics && phys.depthTarget !== null) {
        const diff = phys.depthTarget - state.p.ParamDepthZ;
        if (Math.abs(diff) < 0.004) {
          state.p.ParamDepthZ = phys.depthTarget;
          phys.depthTarget = null;
        } else {
          state.p.ParamDepthZ += diff * Math.min(1, dt * 7.5);
        }
        if(present)syncSlidersUI();
      }
      const p = livePosture(now,dt,speech);
      const dz = arClamp((p.ParamDepthZ || 0) + swayMicroLean, -1, 1);
      if (doStepPhysics) {
        const dzVel = (dz - phys.prevDepthZ) / Math.max(0.001, dt);
        phys.prevDepthZ = dz;
        phys.ptBounceVel += arClamp(dzVel * 2.5, -18, 18) * dt * 12;
      }


      const lr = computeLeanRig(dz, state.leanAlgo);
      // A pointer held at the edge should hold the full turn, without
      // the idle motion repeatedly driving it into and out of the limit.
      const limit=state.turnLimit;
      const ax = arClamp(p.ParamAngleX + ms.yaw*affect + swayHeadX*(1-arSmoothstep(Math.abs(p.ParamAngleX)/limit)),-limit,limit);
      const ay = arClamp(p.ParamAngleY + swayHeadY + posePitch + (locked?0:lr.leanPitchDeg),-30,30);
      const az = arClamp(p.ParamAngleZ + swayHeadZ + poseRoll + (locked?0:lr.leanRollDeg),-30,30);
      const bx = arClamp(p.ParamBodyAngleX + swayBodyX*.25,-10,10);
      if (doStepPhysics) {
        stepPhysics(dt,blinkFactor,ax,ay,az,pursuit,present);
        if (state.chart && present) drawPhysicsChart();
      }
      state.jaw = mouthOpen;
      const dancing=state.routine?.kind==='sway'||state.routine?.kind==='encore';
      const dance=dancing&&!state.exporting?state.routine:null;
      const r = evaluateRig(dt,ax,ay,az,bx,dz,lr,breathPhase,swayBodyX+(dance?.shift||0),
        swayDipY + .48*swayNeckY + (dance?.dip||0),swayBodyZ,p);
      // Keep both chains warm for a hairstyle switch on a paused frame.
      if(doStepPhysics&&dt>0)followTwinSupports(r,dt,pursuit);
      if(!present)return;
      const microGazeScale = affect * (state.mouseTrack ? 0.35 : 1.0);
      const gx = arClamp(phys.gazeX + ms.gazeX*microGazeScale + r.yaw*.092 + swayGazeX,-.98,.98);
      const gy = arClamp(phys.gazeY + ms.gazeY*microGazeScale - r.pitch*.08 + lr.leanGazeY*.80,-.90,.90);

      if(doStepPhysics && state.routine) {
        state.routine.frame={r,blink:blinkFactor,mouth:mouthOpen,gx,gy,clock:state.frameTime};
      }
      displayRig(canvas,r,blinkFactor,mouthOpen,gx,gy);
    }

    function render(now) {
      // A 60 Hz target avoids duplicate high-resolution draws on fast panels.
      if (!state.capture && !state.watchingFilm && now - lastTime >= 1000 / 60 - 1.5) {
        if (performing.stage)drawOutput(now);
        else renderSingleFrame(now,true);
      }
      requestAnimationFrame(render);
    }

    function exportPoseGridPNG() {
      const srcCanvas = document.getElementById('live2d-canvas');
      if (!srcCanvas) return;
      const cell = MANIFEST.canvas_size*DENSITY/3;
      const out = document.createElement('canvas');
      out.width = cell * 3;
      out.height = cell * 3;
      const octx = out.getContext('2d');
      octx.fillStyle = '#0f121a';
      octx.fillRect(0, 0, out.width, out.height);

      // Keep the preview independent of hair velocity at the instant of
      // export. The live controls, springs and camera resume together.
      const width=srcCanvas.width, height=srcCanvas.height;
      const saved={camera:state.camera,shotHeight:state.shotHeight,p:state.p,mouseTrack:state.mouseTrack,
        autoBlink:state.autoBlink,breath:state.breath,sway3d:state.sway3d,stressActive:state.stressActive,
        showPivots:state.showPivots,showMesh:state.showMesh,exporting:state.exporting};
      const savedPhysics={...phys};
      const savedLocks=Array.from(hairDynamics,([key,a])=>[key,{...a}]);
      const savedCrown=Array.from(capDynamics,([key,a])=>[key,{...a}]);
      try {
        Object.assign(state,{exporting:true,camera:'portrait',shotHeight:null,p:{...state.p},
          mouseTrack:false,autoBlink:false,breath:false,sway3d:false,stressActive:false,
          showPivots:false,showMesh:false});
        for(const key of MOTION_KEYS) state.p[key]=0;
        for(const key of Object.keys(phys)) if(typeof phys[key]==='number') phys[key]=0;
        phys.irisScale=state.p.ParamIris;
        clearFringeMotion();
        srcCanvas.width=srcCanvas.height=cell*1.5;
        drawPoseGrid(octx,srcCanvas,cell);
      } finally {
        srcCanvas.width=width;
        srcCanvas.height=height;
        Object.assign(state,saved);
        Object.assign(phys,savedPhysics);
        for(const [key,a] of savedLocks) Object.assign(hairDynamics.get(key),a);
        for(const [key,a] of savedCrown) Object.assign(capDynamics.get(key),a);
        renderSingleFrame(performance.now(),false);
      }
      const link=document.createElement('a');
      link.download='haizawa_mitsuru_3x3_'+state.headMode+'_'+state.expr+'.png';
      link.href=out.toDataURL('image/png');
      link.click();
      showToast('已导出 '+out.width+' × '+out.height+' 九向姿态 PNG');
    }

    function drawPoseGrid(octx,srcCanvas,cell) {

      const xs = [-state.turnLimit, 0, state.turnLimit];
      const ys = [30, 0, -30];
      const now = performance.now();

      for (let r = 0; r < 3; r++) {
        for (let c = 0; c < 3; c++) {
          const px = xs[c];
          const py = ys[r];
          state.p.ParamDepthZ = 0;
          state.p.ParamAngleX = px;
          state.p.ParamAngleY = py;
          state.p.ParamAngleZ = 0;
          state.p.ParamBodyAngleX = px * 0.16;
          state.p.ParamEyeBallX = px / 36;
          state.p.ParamEyeBallY = py / 40;
          phys.gazeX = state.p.ParamEyeBallX;
          phys.gazeY = -state.p.ParamEyeBallY;
          renderSingleFrame(now, false);
          octx.drawImage(srcCanvas, c * cell, r * cell, cell, cell);
          // Grid border & coordinate badge
          octx.strokeStyle = 'rgba(148,163,184,0.22)';
          octx.lineWidth = 2;
          octx.strokeRect(c * cell + 1, r * cell + 1, cell - 2, cell - 2);
          octx.fillStyle = 'rgba(15,18,26,0.72)';
          octx.fillRect(c * cell + 12, r * cell + 12, 134, 24);
          octx.fillStyle = '#6ee7b7';
          octx.font = '600 13px ui-monospace, SFMono-Regular, Menlo, monospace';
          octx.fillText(`X=${px >= 0 ? '+' : ''}${px}  Y=${py >= 0 ? '+' : ''}${py}`, c * cell + 20, r * cell + 28);
        }
      }

    }

