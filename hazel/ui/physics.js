    function setMouseTrack(on) {
      if(state.mouseTrack!==on)state.pointerVelocity={};
      state.mouseTrack = on;
      if (on && state.poseLock) lockPose(false);
      if (!on) state.trackingX = state.trackingY = 0;
      const b = document.getElementById('toggle-mouse');
      b.textContent = on ? '鼠标追踪: 开' : '鼠标追踪: 关';
      b.className = on
        ? 'px-2.5 py-1 rounded-md font-medium bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 transition'
        : 'px-2.5 py-1 rounded-md font-medium bg-slate-800 text-slate-300 border border-slate-700 transition';
    }

    // Exact critically damped solution for a held target. Preserve angular
    // velocity at a reversal so the head can brake before changing direction.
    // Keep separate velocities for the pointer and the face tracker.
    function followAngle(speed,key,from,to,frequency,dt){
      const error=from-to;
      const v=speed[key]||0;
      const carrier=v+error*frequency;
      const decay=Math.exp(-frequency*dt);
      speed[key]=(v-frequency*carrier*dt)*decay;
      return to+(error+carrier*dt)*decay;
    }

    function followPointer(dt){
      const x=Math.sin(arClamp(state.targetMouse.x*1.74,-1.57,1.57));
      const y=Math.sin(arClamp(state.targetMouse.y*1.65,-1.57,1.57));
      const p=state.p,speed=state.pointerVelocity;
      // The gaze reaches its mark before the crown, the shoulders last.
      // Never overwrite expression-specific pupil or eyebrow parameters.
      state.trackingX=mix(state.trackingX,x*.64,-Math.expm1(-28*dt));
      state.trackingY=mix(state.trackingY,y*.61,-Math.expm1(-28*dt));
      p.ParamAngleX=followAngle(speed,'yaw',p.ParamAngleX,x*state.turnLimit,11.4,dt);
      p.ParamAngleY=followAngle(speed,'pitch',p.ParamAngleY,y*24,11.9,dt);
      p.ParamAngleZ=followAngle(speed,'roll',p.ParamAngleZ,-x*3.2,8.4,dt);
      p.ParamBodyAngleX=followAngle(speed,'shoulder',p.ParamBodyAngleX,x*7.3,7.6,dt);
    }

    function updateStressTest(now, dt) {
      const elapsed = (now - state.stressStart) / 1000;
      if (elapsed >= 28.0) {
        stopStress();
        showToast('已完成四阶段动作测试');
        return;
      }
      document.getElementById('stress-timer').textContent = `${elapsed.toFixed(1)}s / 28.0s`;
      document.getElementById('stress-bar').style.width = `${(elapsed / 28) * 100}%`;
      const phaseEl = document.getElementById('stress-phase');

      if (elapsed < 7) {
        phaseEl.textContent = '阶段 1/4：眨眼与视线扫视';
        state.p.ParamAngleX = Math.sin(elapsed * 1.1) * 8;
        state.p.ParamAngleY = Math.cos(elapsed * 0.9) * 6;
        state.p.ParamAngleZ = Math.sin(elapsed * 0.8) * 4;
        state.p.ParamEyeBallX = Math.sin(elapsed * 2.6) * 0.9;
        state.p.ParamEyeBallY = Math.cos(elapsed * 1.9) * 0.6;
        const blinkPulse = arSmoothstep((Math.abs(Math.sin(elapsed * 2.2))-.040)/.22);
        state.p.ParamEyeLOpen = blinkPulse;
        state.p.ParamEyeROpen = blinkPulse;
        state.p.ParamEyeSmile = 0;
      } else if (elapsed < 14) {
        phaseEl.textContent = '阶段 2/4：急转甩发（检测螺旋马尾发梢回摆）';
        const t = elapsed - 7;
        // Reverse the authored stroke through the selected yaw envelope.
        const step = motionTarget(0,Math.floor(t / 1.75) % 2 === 0 ? -28 : 28);
        state.p.ParamAngleX += (step - state.p.ParamAngleX) * (1 - Math.exp(-16*dt));
        state.p.ParamAngleZ = -state.p.ParamAngleX * 0.42;
        state.p.ParamAngleY = Math.sin(t * 2.0) * 8;
        state.p.ParamEyeLOpen = 1; state.p.ParamEyeROpen = 1;
      } else if (elapsed < 21) {
        phaseEl.textContent = '阶段 3/4：九向球面巡检 (spherical-xy)';
        const t = elapsed - 14;
        state.p.ParamAngleX = motionTarget(0,Math.sin(t * 1.4) * 28);
        state.p.ParamAngleY = Math.cos(t * 1.4) * 26;
        state.p.ParamAngleZ = Math.sin(t * 0.7) * 14;
        state.p.ParamEyeBallX = state.p.ParamAngleX / 35;
        state.p.ParamEyeBallY = state.p.ParamAngleY / 35;
      } else {
        phaseEl.textContent = '阶段 4/4 · 口播、笑眼、鼓腮与害羞';
        const t = elapsed - 21;
        state.p.ParamAngleX = Math.sin(t * 1.3) * 12;
        state.p.ParamAngleY = Math.sin(t * 2.1) * 6;
        state.p.ParamAngleZ = Math.sin(t * 1.1) * 6;
        state.p.ParamMouthOpenY = 0.25 + 0.55 * Math.abs(Math.sin(t * 7.5));
        if (t < 2.3) {
          state.p.ParamEyeSmile = 1; state.p.ParamEyeLOpen = 0; state.p.ParamEyeROpen = 0; state.p.ParamMouthForm = 0.85; state.p.ParamCheek = 0.4;
        } else if (t < 4.6) {
          state.p.ParamEyeSmile = 0; state.p.ParamEyeLOpen = 0.9; state.p.ParamEyeROpen = 0.9; state.p.ParamBrowForm = -0.8; state.p.ParamMouthForm = -0.7; state.p.ParamCheek = 0.65;
        } else {
          state.p.ParamEyeSmile = 0; state.p.ParamEyeLOpen = 0.85; state.p.ParamEyeROpen = 0.85; state.p.ParamBrowForm = 0.75; state.p.ParamMouthForm = -0.25; state.p.ParamCheek = 0.85;
        }
      }
      state.p.ParamBodyAngleX = state.p.ParamAngleX * 0.28;
      state.p.ParamBodyAngleZ = 3.5*Math.sin(elapsed*1.51);
      state.p.ParamBodyAngleY = 4*Math.cos(elapsed*2.19);
      state.p.ParamWaist = -.52*Math.sin(elapsed*1.31);
      state.p.ParamArmL = .79*Math.sin(elapsed*2.06);
      state.p.ParamArmR = .72*Math.sin(elapsed*1.94 + 2.34);
      state.p.ParamShoulder = .51*Math.cos(elapsed*2.86);
      state.p.ParamShoulderTilt = .63*Math.sin(elapsed*1.7);
      state.p.ParamDepthZ = .6*Math.sin(elapsed*1.21);
      syncSlidersUI();
    }

    function stepPhysics(dt, blinkFactor, effAx = state.p.ParamAngleX, effAy = state.p.ParamAngleY, effAz = state.p.ParamAngleZ, pursuit = 0, present = true) {
      // Substep the measured angular change as well as the springs. This
      // keeps the strand response comparable on 24, 30 and 60 Hz displays.
      const n = Math.max(1,Math.ceil(dt*120 - 1e-8));
      const x=phys.prevAx,y=phys.prevAy,z=phys.prevAz;
      for(let i=1;i<=n;i++) {
        const u=i/n;
        integrateStrands(dt/n,blinkFactor,mix(x,effAx,u),mix(y,effAy,u),mix(z,effAz,u),pursuit);
      }
      if(!present)return;
      phys.historyRoot.push(phys.rootAngle);
      phys.historyRoot.shift();
      phys.historyTip.push(phys.tipAngle);
      phys.historyTip.shift();
    }

    // Positive support velocity pulls a hanging lock to screen-left.
    // Integrate once the torso, head tilt and depth have all been solved.
    // Measuring both supports also captures the up/down exchange on a nod.
    function followTwinSupports(r,dt,pursuit){
      const previous=phys.twinSupportHistory;
      const history=[];
      const count=Math.max(1,Math.ceil(dt*120-1e-8));
      for(const j of [0,3]){
        const side=j===0?-1:1;
        const support=twinSupport(r,side);
        const last=previous?.[j]??support;
        const vx=arClamp((support.x-last.x)/dt,-620,620);
        const vy=arClamp((support.y-last.y)/dt,-620,620);
        const yaw=arClamp((r.yaw-(last.yaw??r.yaw))*30/dt,-230,230);
        // A nod opens the two lower bends in opposite directions.
        // Drive the high tie with the component perpendicular to the
        // hanging strand. Avoid a second full turn from the yaw input.
        const v=vx+side*.28*vy+.56*yaw+pursuit*state.trackingHair*14*phys.gazeVx;
        const h=dt/count;
        let mean=last.mean??0;
        for(let i=0;i<count;i++){
          const drive=.017*v+.036*(v-mean);
          stepTwinHair(h,j,drive);
          mean+=(v-mean)*-Math.expm1(-10*h);
        }
        history[j]={x:support.x,y:support.y,yaw:r.yaw,mean};
      }
      phys.twinSupportHistory=history;
    }

    function stepTwinHair(dt,j,drive){
      const side=j===0?-1:1;
      let target=9.1*Math.tanh((drive*state.physGain+state.dragImpulse*(2.4+.4*side))/9.1);
      for(let k=0;k<3;k++){
        const id=twinKeys[j+k],speed=id+'V';
        const w=(k===0?21.4:k===1?14.5:9.67)*(1+side*(k===2?.079:.044));
        const damp=k===0?.68:k===1?.58:.535;
        const a=(target-phys[id])*w*w-2*damp*w*phys[speed];
        phys[speed]+=a*dt;
        const next=phys[id]+phys[speed]*dt;
        phys[id]=arClamp(next,-23,23);
        if(next!==phys[id])phys[speed]=0;
        // A small velocity term resists a reversal before the next
        // segment takes the new direction. Limit excursions smoothly.
        const follow=phys[id]*(k===0?1.5:1.57)-phys[speed]*(k===0?.019:.027);
        target=19*Math.tanh(follow/19);
      }
    }

    function integrateStrands(dt, blinkFactor, ax, ay, az, pursuit=0) {
      const safeDt = Math.max(.001,dt);
      const vx = (ax - phys.prevAx) / safeDt;
      const vy = (ay - phys.prevAy) / safeDt;
      const vz = (az - phys.prevAz) / safeDt;
      phys.prevAx = ax;
      phys.prevAy = ay;
      phys.prevAz = az;

      const gain = state.physGain;
      // Project live yaw onto the same tangential bend as the swaying
      // routine. A glance alone produces a small, short-lived response.
      // At rest the drive vanishes even when looking to one side. Never
      // apply this extra input to a recorded motion or a locked pose.
      const lateral=pursuit*state.trackingHair*92*Math.tanh((.57*vx+1.32*phys.gazeVx)/92);
      stepFringe(dt,ax,ay,az,vx,vy,vz,lateral);
      // 1. Ponytail 3-stage S-wave strand physics (root -> mid -> tip + vertical nod bounce)
      const targetRoot = (-az * 0.58 - ax * 0.12) * gain;
      const forceRoot = (targetRoot - phys.rootAngle) * 115 - phys.rootVel * 7.4 - vx * 0.26 * gain - (vz+.41*lateral) * 0.24 * gain + state.dragImpulse * 18;
      phys.rootVel += forceRoot * dt;
      phys.rootAngle = Math.max(-26, Math.min(26, phys.rootAngle + phys.rootVel * dt));

      const targetMid = phys.rootAngle * 1.08;
      const forceMid = (targetMid - phys.midAngle) * 84 - phys.midVel * 5.6 - phys.rootVel * 0.38;
      phys.midVel += forceMid * dt;
      phys.midAngle = Math.max(-32, Math.min(32, phys.midAngle + phys.midVel * dt));

      const targetTip = phys.midAngle * 1.12;
      const forceTip = (targetTip - phys.tipAngle) * 62 - phys.tipVel * 4.4 - phys.midVel * 0.48;
      phys.tipVel += forceTip * dt;
      phys.tipAngle = Math.max(-38, Math.min(38, phys.tipAngle + phys.tipVel * dt));

      // Vertical spring bounce on ponytail from nodding & breathing
      const targetBounce = (ay * 0.06) * gain;
      phys.ptBounceVel += ((targetBounce - phys.ptBounceY) * 120 - phys.ptBounceVel * 7.5 + vy * 0.045 * gain) * dt;
      phys.ptBounceY = Math.max(-8, Math.min(8, phys.ptBounceY + phys.ptBounceVel * dt));

      // 2. Multi-zone Front Hair physics (2-stage feathery center bangs + vertical float; cheek locks hang toward gravity)
      const targetBang = (-az * 0.48 - ax * 0.09) * gain;
      phys.bangVel += ((targetBang - phys.bangAngle) * 135 - phys.bangVel * 8.4 - vx * 0.15 * gain - vz * 0.16 * gain + state.dragImpulse * 6.5) * dt;
      phys.bangAngle = Math.max(-18, Math.min(18, phys.bangAngle + phys.bangVel * dt));

      const targetBangTip = phys.bangAngle * 1.18;
      phys.bangTipVel += ((targetBangTip - phys.bangTipAngle) * 92 - phys.bangTipVel * 6.2 - phys.bangVel * 0.34) * dt;
      phys.bangTipAngle = Math.max(-24, Math.min(24, phys.bangTipAngle + phys.bangTipVel * dt));

      const targetBangBounce = (ay * 0.045) * gain;
      phys.bangBounceVel += ((targetBangBounce - phys.bangBounceY) * 140 - phys.bangBounceVel * 8.8 + vy * 0.032 * gain) * dt;
      phys.bangBounceY = Math.max(-4.5, Math.min(4.5, phys.bangBounceY + phys.bangBounceVel * dt));

      const targetSideL = (-az * 0.56 - ax * 0.09) * gain;
      phys.sideLVel += ((targetSideL - phys.sideLAngle) * 105 - phys.sideLVel * 7.2 - vx * 0.16 * gain - vz * 0.14 * gain + state.dragImpulse * 8) * dt;
      phys.sideLAngle = Math.max(-22, Math.min(22, phys.sideLAngle + phys.sideLVel * dt));

      const targetSideR = (-az * 0.56 - ax * 0.09) * gain;
      phys.sideRVel += ((targetSideR - phys.sideRAngle) * 98 - phys.sideRVel * 6.8 - vx * 0.18 * gain - vz * 0.14 * gain - state.dragImpulse * 8) * dt;
      phys.sideRAngle = Math.max(-22, Math.min(22, phys.sideRAngle + phys.sideRVel * dt));

      // 3. Back hair gravity-bending sway (hair_gravity: tips remain closer to vertical under head tilt)
      const targetBack = (-az * 0.65 - ax * 0.08) * gain;
      phys.backVel += ((targetBack - phys.backAngle) * 95 - phys.backVel * 6.6 - vx * 0.15 * gain - (vz+.29*lateral) * 0.18 * gain) * dt;
      phys.backAngle = Math.max(-24, Math.min(24, phys.backAngle + phys.backVel * dt));

      // 4. Cherry ornament subtle swing
      const targetCherry = (-az * 0.34) * gain;
      phys.cherryVel += ((targetCherry - phys.cherryAngle) * 165 - phys.cherryVel * 8.5 - vz * 0.16 * gain) * dt;
      phys.cherryAngle = Math.max(-18, Math.min(18, phys.cherryAngle + phys.cherryVel * dt));

      // 5. Pupil/Iris spring-damped gaze + emotion scale + blink-open jelly highlight bounce
      const tgtGx = state.p.ParamEyeBallX + state.trackingX * (1 - Math.abs(state.p.ParamEyeBallX));
      const tgtGy = -state.p.ParamEyeBallY - state.trackingY * (1 - Math.abs(state.p.ParamEyeBallY));
      phys.gazeVx += ((tgtGx - phys.gazeX) * 260 - phys.gazeVx * 22) * dt;
      phys.gazeVy += ((tgtGy - phys.gazeY) * 260 - phys.gazeVy * 22) * dt;
      phys.gazeX += phys.gazeVx * dt;
      phys.gazeY += phys.gazeVy * dt;

      const tgtIrisScale = state.p.ParamIris;
      phys.irisScaleVel += ((tgtIrisScale - phys.irisScale) * 180 - phys.irisScaleVel * 14) * dt;
      phys.irisScale += phys.irisScaleVel * dt;

      // Trigger subtle iris/highlight jelly bounce when eye opens from a blink
      if (blinkFactor > .42 && phys.prevBlink <= .42) {
        phys.hlBounceVel += 18.0;
      }
      phys.prevBlink = blinkFactor;
      phys.hlBounceVel += ((-phys.hlBounceY) * 210 - phys.hlBounceVel * 11.5) * dt;
      phys.hlBounceY = Math.max(-2.2, Math.min(2.2, phys.hlBounceY + phys.hlBounceVel * dt));

      state.dragImpulse *= Math.exp(-9.75 * dt);
    }

    function drawPhysicsChart() {
      const c = document.getElementById('physics-chart');
      const g = c.getContext('2d');
      const w = c.width, h = c.height;
      g.clearRect(0, 0, w, h);
      g.strokeStyle = 'rgba(148,163,184,0.2)';
      g.beginPath(); g.moveTo(0, h / 2); g.lineTo(w, h / 2); g.stroke();

      const drawSeries = (arr, color) => {
        g.strokeStyle = color;
        g.lineWidth = 1.6;
        g.beginPath();
        for (let i = 0; i < arr.length; i++) {
          const x = (i / (arr.length - 1)) * w;
          const y = h / 2 - (arr[i] / 28) * (h * 0.44);
          if (i === 0) g.moveTo(x, y); else g.lineTo(x, y);
        }
        g.stroke();
      };
      drawSeries(phys.historyRoot, '#6ee7b7');
      drawSeries(phys.historyTip, '#fda4af');
      document.getElementById('val-root').textContent = phys.rootAngle.toFixed(1) + '°';
      document.getElementById('val-tip').textContent = phys.tipAngle.toFixed(1) + '°';
    }

    function arClamp(v, lo, hi) {
      return v < lo ? lo : (v > hi ? hi : v);
    }

    function arSmoothstep(t) {
      const c = arClamp(t, 0, 1);
      return c * c * (3 - 2 * c);
    }

