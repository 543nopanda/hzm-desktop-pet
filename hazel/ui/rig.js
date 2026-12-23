    const RAD = Math.PI / 180;
    const DENSITY = MANIFEST.texture_density;
    const CX = MANIFEST.head_pivot[0];
    const PIVOT_Y = 248;
    const layerMeta = Object.fromEntries(MANIFEST.layers.map(layer => [layer.name, layer]));
    const materialSheets = new Map();

    // The torso and its attachments follow the target at different rates.
    // Keep the state in explicit joints, using model units and seconds.
    const joints = {};
    function joint(name, target, frequency, damping, dt) {
      if (dt === 0) return target;
      const j = joints[name] || (joints[name] = {x:target,v:0});
      // A nominal 60 Hz interval may be one floating-point unit above
      // 1/60 after subtracting timestamps. Keep its two substeps stable.
      const steps = Math.max(1,Math.ceil(dt * 120 - 1e-8));
      const h = dt / steps;
      for (let n=0; n<steps; n++) {
        j.v += ((target - j.x)*frequency*frequency - 2*damping*frequency*j.v)*h;
        j.x += j.v*h;
      }
      return j.x;
    }

    function headTransform(headX,headY,headRotation,headScale){
      const c=Math.cos(headRotation)*headScale,s=Math.sin(headRotation)*headScale;
      return (x,y,light=1,alpha=1)=>[
        headX+(x-CX)*c-(y-PIVOT_Y)*s,
        headY+(x-CX)*s+(y-PIVOT_Y)*c,light,alpha
      ];
    }

    function evaluateRig(dt, ax, ay, az, bx, dz, lean, breath, hip, dip, roll, p=state.p) {
      const yaw = (state.headMode === 'planar' ? 0 : ax) / 30;
      const pitch = (state.headMode === 'planar' || state.headMode === 'cylindrical-x' ? 0 : ay) / 30;
      const body = arClamp(bx / 10, -1, 1);
      const gain = state.physGain;
      const chest = joint('chest', body, 16, .87, dt);
      const waist = joint('waist', arClamp(body * .28 + p.ParamWaist * .94,-1,1), 8.8, .86, dt);
      const clavicle = joint('clavicle', chest * .86 + yaw * .14, 19.5, .78, dt);
      const swing = joint('swing', chest, 7.1, .72, dt);
      const armR = joint('armR', clavicle + .17 * dz, 8.4, .63, dt);
      const reachR = joint('reachR', p.ParamArmR + .11*clavicle, 12.6, .74, dt);
      const reachL = joint('reachL', p.ParamArmL - .12*clavicle, 11.8, .73, dt);
      const cuffR = joint('cuffR', reachR, 8.3, .65, dt);
      const cuffL = joint('cuffL', reachL, 7.9, .62, dt);
      const armL = joint('armL', clavicle - .17 * dz, 7.6, .65, dt);
      const shoulderLift = joint('lift', p.ParamShoulder + dz*.18 - breath*.18, 13.6, .79, dt);
      const torsoRoll = joint('roll', p.ParamBodyAngleZ + roll + az*.065, 13.4, .87, dt);
      const throat = joint('neck', yaw * 4.1 + az * .19, 16.7, .78, dt);
      const turnLag = (chest - swing) * gain;
      const inertia = arClamp((clavicle - waist) * 4.8 + turnLag * 10.4 + torsoRoll*.53, -15, 15);
      const tie = joint('tie', -inertia, 11.4, .54, dt) * gain;
      const charm = joint('charm', inertia*1.2 + turnLag*4 + hip*.48, 10.2, .53, dt)
        * gain * layerMotion('jelly-body');
      const jelly = joint('jelly', charm, 14.4, .69, dt);
      const tailEnd=joint('tailEnd',phys.tipAngle,10.4,.68,dt);
      const ribbonA=joint('ribbonA',phys.cherryAngle-az*.26,10.6,.65,dt);
      const ribbonB=joint('ribbonB',phys.cherryAngle-az*.19,15.5,.59,dt);
      const rollRad = torsoRoll * RAD;
      // The ball of the skull pivots above the neck. A sideways nod
      // rotates the crown about the atlas, leaving the collar on the torso.
      const atlas=9.65*yaw+(17.5-6.24*yaw*yaw)*Math.sin(az*RAD);
      const neckX = atlas+hip + lean.headLeanX + 11.2 * chest + 7.8 * waist
                  + (622 - 314) * Math.sin(rollRad) + throat;
      const neckY = dip + 15.81*arSmoothstep(Math.abs(az)/20)*yaw*yaw + lean.collarDrop - shoulderLift * 3.8 + breath * 1.65
                  + 2.4 * Math.abs(clavicle) - p.ParamBodyAngleY * .72;
      const headX = CX + neckX;
      const headY = PIVOT_Y + neckY;
      const absolute = state.exporting || (state.poseLock && !state.routine && !state.stressActive);
      const headRotation = (az + (absolute ? 0 : .4 * torsoRoll)) * RAD;
      const headScale = lean.headLeanScale;
      const head=headTransform(headX,headY,headRotation,headScale);
      return {
        tailEnd,ribbonA,ribbonB,
        p,yaw,pitch,az,dz,lean,breath,hip,dip,rollRad,head,headRotation,headScale,headX,headY,
        neckX,neckY,atlas,chest,waist,clavicle,turnLag,shoulderLift,tie,charm,jelly,armR,armL,reachR,reachL,cuffR,cuffL,
        sinYaw: Math.sin(yaw*30*RAD), cosYaw: Math.cos(yaw*30*RAD),
        sinPitch: Math.sin(pitch*14.0*RAD), cosPitch: Math.cos(pitch*14.0*RAD)
      };
    }

    function skin(name, cols, rows, deform, options) {
      if (!state.layerVisible[name]) return;
      const l = layerMeta[name];
      const id=name==='face'?'skin-face':null;
      const image=id && groups.has(id)?groupSheet(id):loadedImgs[name];
      renderer.surface(name,image,[l.x,l.y,l.w,l.h],cols,rows,deform,options);
    }

    function liveSurface(key, rect, deform, paint, clip=0, density=DENSITY) {
      // Only redraw the small facial expression region, never a full-screen texture.
      let sheet = materialSheets.get(key);
      if (!sheet) {
        sheet = document.createElement('canvas');
        sheet.width = rect[2] * density;
        sheet.height = rect[3] * density;
        materialSheets.set(key,sheet);
      }
      const g = sheet.getContext('2d');
      g.setTransform(density,0,0,density,-rect[0]*density,-rect[1]*density);
      g.clearRect(...rect);
      g.lineJoin = 'round';
      g.lineCap = 'round';
      g.imageSmoothingEnabled = true;
      g.imageSmoothingQuality = 'high';
      g.save();
      paint(g);
      g.restore();
      renderer.surface(key,sheet,rect,1,1,deform,{dynamic:true,clip,aa:key==='expression'||key==='brows'});
    }

    // A sleeve is a strip of cloth hinged at the shoulder and elbow. Use
    // one translation and one rotation per cross-section so the outer edge
    // and the armband cannot stretch independently of the inside seam.
    function shoulderToCuff(r,side) {
      // Preserve the shoulder and cuff anchors, but distribute the change
      // in height over the whole panel. The vest's tightly localised
      // shoulder lift would otherwise pinch the middle of the upper arm.
      const x=side>0 ? 512 : 252;
      const top=freeSleeve(r,x,349,side,true)[1]-349;
      const bottom=freeSleeve(r,x,750,side,true)[1]-750;
      // The loose fabric can slide past the wrist when the character
      // bends forward. Keep most of the length change below the shoulder.
      return {x,top,length:32*Math.tanh((bottom-top)/34)};
    }

    function freeSleeve(r,x,y,side,anchor=false) {
      const left = side>0;
      const forearm = arSmoothstep((y-490)/212);
      const underarm = arSmoothstep((y-349)/95);
      const down = arSmoothstep((y-349)/379);
      const elbow = Math.exp(-(((y-542)/103)**2));
      const reach = left ? r.reachL : r.reachR;
      const cuff = left ? r.cuffL : r.cuffR;
      const lag = (left ? r.armL : r.armR) - r.clavicle;
      const slack = Math.tanh(lag*state.physGain);
      const twist = mix(reach,cuff,forearm*.89);
      const drive = Math.tanh(twist*1.25 + slack*side*.58 - .095*r.dz);
      // The source has 12–14 units of drawing behind the vest. Let the
      // sleeve slide under it while keeping an overlap at every height.
      const hem = arSmoothstep((y-535)/253);
      const edge = CX + side*((left?108:113) + (left?43:47)*hem
                             - 4.2*elbow + 2.5*(1-underarm));
      const pivot = projectVest(r,edge,y);
      const spread = (drive>0 ? 5.4 : 7.2)*(.33*underarm+.67*down);
      const drift = drive*spread + (.64*side*slack + .56*r.breath)*down;
      const rise = underarm*(2.4*reach + 1.8*side*r.turnLag)*elbow
                 + down*(6.2*cuff + 3.0*r.shoulderLift + 3.5*drive*drive);
      const width = 1 + .023*r.dz*(1-.65*down) - .018*r.chest*side + .012*drive;
      const roll = r.rollRad*(1-.5*arSmoothstep((y-327)/397))
                 + .034*(r.chest-r.waist)*Math.exp(-(((y-488)/205)**2));
      const angle = roll - side*(drive*.044*underarm - .035*forearm*(reach-cuff))
                  - r.p.ParamShoulderTilt*.034*(1-underarm);
      const offset = (x-edge)*width;
      const px=pivot[0]+side*drift+offset*Math.cos(angle);
      const py=pivot[1]-rise+offset*Math.sin(angle);
      if (anchor) return [px,py];
      const strip=left ? (r.leftStrip??=shoulderToCuff(r,side)) : (r.rightStrip??=shoulderToCuff(r,side));
      const t=arClamp((y-349)/401,0,1);
      const stretch=t*(.91+.09*t);
      const middle=strip.x+side*(left?34:37)*arSmoothstep((y-392)/400);
      const uniform=y+strip.top+strip.length*stretch+(x-middle)*width*Math.sin(angle);
      const slide=mix(py,uniform,.90);
      // Keep the sleeve underneath the diagonal seam when it slips up.
      // Correct only the outward component and preserve the elbow arc.
      const slope=.221*arSmoothstep((y-506)/115)-side*r.rollRad;
      const shift=(slide-pivot[1]-offset*Math.sin(angle))*slope;
      const outward=drift-shift-4.9;
      const tuck=.5*(Math.hypot(outward,1.4)+outward);
      return [px-side*tuck,slide,pivot[2],1];
    }

    function sleeveBand(r) {
      // Fit the closest rotation to both axes of the upper arm, with
      // a small uniform scale. A stitched emblem resists the shear the
      // rest of the cloth needs when the shoulder lifts or rolls back.
      const [x,y]=freeSleeve(r,512,481,1);
      const left=freeSleeve(r,492,481,1), right=freeSleeve(r,532,481,1);
      const top=freeSleeve(r,512,444,1), bottom=freeSleeve(r,512,518,1);
      const a=(right[0]-left[0])/40, b=(right[1]-left[1])/40;
      const c=(bottom[0]-top[0])/74, d=(bottom[1]-top[1])/74;
      const theta=Math.atan2(b-c,a+d);
      const scale=1+.018*Math.tanh((Math.hypot(a+d,b-c)-2)*5);
      return {x,y,c:scale*Math.cos(theta),s:scale*Math.sin(theta)};
    }

    function projectSleeve(r,x,y,side) {
      const pos=freeSleeve(r,x,y,side);
      if (side<0 || y<=328 || y>=736) return pos;
      const band=r.sleeveBand??=sleeveBand(r);
      // Continue the seam offset above and below the embroidery, with
      // a bounded tangent. Extrapolating the rotation to the cuff would
      // concentrate the stretch into a short strip above the elbow.
      const seam=arClamp(y,441,523);
      const settle=seam+9*Math.tanh((y-seam)/9);
      const edge=seam===y ? pos : freeSleeve(r,x,settle,side);
      const influence=arSmoothstep((y-328)/113)*(1-arSmoothstep((y-523)/213));
      const w=.78*influence;
      const u=x-512,v=settle-481;
      pos[0]+=w*(band.x+u*band.c-v*band.s-edge[0]);
      pos[1]+=w*(band.y+u*band.s+v*band.c-edge[1]);
      return pos;
    }

    function projectTorso(r,x,y,arm=0) {
      return arm ? projectSleeve(r,x,y,arm) : projectVest(r,x,y);
    }

    function projectVest(r,x,y) {
      const p = r.p;
      const dx = x-CX;
      const v = arClamp((y-250.2)/518,0,1);
      const chestW = 1 - arSmoothstep((y-327)/397);
      const upper = 1-v;
      const neck = (1-arSmoothstep((y-266)/76)) * (1-arSmoothstep((Math.abs(dx)-28)/58));
      const shoulder = Math.exp(-(((y - 354)/225)**2));
      const rib = Math.sin(Math.PI * arClamp((y - 302) / 391, 0, 1));
      const yaw = mix(r.waist, r.chest, chestW) * 16.5 * RAD;
      const side = arClamp(dx / 122,-1,1);
      // A shallow chest is much wider than its depth. Spread the change
      // of depth across the whole rib cage instead of concentrating it at
      // the middle of each lapel. Beyond the seam the cloth wraps back.
      const front = 1 - (Math.hypot(dx,32)-32)/138;
      const z = 6 + (18 + 4.5 * rib + 3.8 * shoulder) * front;
      const bend = r.rollRad * (.61+.39*chestW);
      const scale = 1 + .74*r.lean.chestScaleX*Math.pow(upper,1.42) + .69*r.lean.waistScaleX*v*v
                    + .006*r.breath*rib + p.ParamBodyAngleY*.0014*upper;
      const shift = r.hip + (7.8+5.5*(1-chestW))*r.waist + 5.5*r.chest*chestW + r.lean.headLeanX*upper;
      let wx = CX + shift + (622-y)*Math.sin(bend)
             + (dx * (.35+.65*Math.cos(yaw))*Math.cos(bend) + z * Math.sin(yaw))*scale;
      let wy = y + r.dip*(.24 + .76*chestW) + r.lean.collarDrop * Math.pow(upper,1.45)
             + dx * Math.sin(bend) + r.breath * upper * 2.1
             - p.ParamBodyAngleY * upper * .80;
      // Rotate cross-sections through the turn. The slope is small at the
      // collar and hem, where the seam must keep its original alignment.
      const tangent=(r.chest-r.waist)*.035*Math.exp(-(((y-487)/208)**2));
      wy += dx*tangent;
      const slope = p.ParamShoulderTilt*7.1 + r.clavicle*2.4;
      const collarbone = r.shoulderLift*(7.8+1.2*side*side) + slope*side;
      wy -= shoulder * collarbone;
      wx += slope * shoulder * (y-349)/167;
      // Position the neck beneath the jaw. The shirt collar stays on the chest.
      // Continue the drawn neck under the jaw on both sides, also when
      // yaw and pitch expose the entire edge behind the ear.
      // A tilted head pulls the top of the collar around the leading
      // clavicle. The far collar tip, knot and shirt keep their seam.
      const throat=arSmoothstep((286-y)/39);
      const neckTarget = CX + dx * (1 + r.dz*.04) + r.neckX - r.atlas;
      wx = mix(wx,neckTarget,neck)+throat*(5.2*r.yaw+3.65*Math.sin(r.headRotation));
      wy = mix(wy,y+r.neckY,neck)-49*throat;
      // Rotate the collar between the neck and the knot, where the
      // opposite lapel lifts. During a torso turn keep shoulder authority.
      const contact=arSmoothstep((y-254)/39)*(1-arSmoothstep((y-308)/103))
        *(1-arSmoothstep((Math.abs(dx)-25)/80))*r.yaw*r.yaw
        *(1-.68*Math.abs(r.chest))*(1-.26*Math.abs(r.dz));
      const inclination=contact*Math.tanh(Math.sin(r.headRotation)/.34);
      wy+=inclination*(.298*arClamp(dx,-41,41)-1.27*r.yaw);
      wx+=inclination*(1.28+15.25*arSmoothstep((y-281)/46));
      const knot = arSmoothstep((y-370)/66) * (1-arSmoothstep((y-441)/34));
      const tieMask = Math.exp(-((dx/29)**4))*knot;
      wx += arClamp(r.tie,-9,9)*tieMask*.53;
      const light = 1 - .04 * side * Math.sin(yaw) - .025 * shoulder * Math.abs(r.clavicle);
      return [wx,wy,light,1];
    }

    function renderBody(r) {
      if (!state.layerVisible.topwear) return;
      if(state.outfit==='cream'){
        renderCream(r);
        return;
      }
      prepareWardrobe();
      const {x,y,w,h} = layerMeta.topwear;
      const piece = (key, left, top, width, nx, ny, side) => {
        const uv = [(left-x)/w, (top-y)/h, width/w, (y+h-top)/h];
        const image = groupSheet(key);
        renderer.surface(key,image,[left,top,width,y+h-top],nx,ny,
          (px,py) => projectTorso(r,px,py,side),{uv,mask:1});
      };
      piece('arm_right',x,328,127,21,52,-1);
      piece('arm_left',462,328,x+w-462,21,52,1);
      piece('torso_core',219,y,328,48,78,0);
      renderNeckShadow(r);
      renderPendant(r);
    }

    // Sample the same Beziers used by the painted skin. The lower jaw
    // moves with the mouth, so the cast shadow must use the current mesh.
    const jawLine=(()=>{
      const arc=[[302.01,190.38]];
      const segment=(b,c,d,n)=>{
        const a=arc.at(-1);
        for(let i=1;i<=n;i++){
          const t=i/n,h=1-t;
          arc.push(a.map((x,k)=>x*h*h*h+3*t*h*h*b[k]+3*h*t*t*c[k]+t*t*t*d[k]));
        }
      };
      segment([310.71,215.72],[320.88,245.84],[333.89,257.8],20);
      segment([342.77,265.95],[362.22,275.53],[378.63,282.95],16);
      segment([382.83,284.59],[387.01,284.59],[391.19,282.98],8);
      segment([407.41,275.43],[426.46,266.64],[435.78,257.79],16);
      segment([447.39,245.86],[458,223.41],[467.63,190.49],20);
      return arc;
    })();

    function jawProjection(r) {
      return r.jawLine??=jawLine.map(([x,y])=>projectFace(r,x,y));
    }

    // Project the jaw onto the curved, separately skinned throat in
    // screen space. The light comes from above and slightly to the right.
    // The shadow stops at the fabric edge even if the head is rolled.
    function renderNeckShadow(r,collar=null){
      const shown=state.layerVisible;
      if(!state.neckShadow||!shown.face||!shown['face-skin']||!shown.neck)return;
      const {headX:cx,headY:cy,headRotation,yaw,pitch}=r;
      const cast=jawProjection(r).map(p=>{
        const [x,y]=r.head(...p);
        return [x-cx,y-cy];
      });
      const angle=Math.sin(headRotation);
      const dx=-5.2-32.6*yaw-16.2*angle;
      const dy=13.55-8.75*pitch-7.55*yaw*yaw+2.3*r.dz
        +5.25*Math.max(0,-pitch)*yaw*yaw;
      const roll=arSmoothstep(Math.abs(angle)/.34)*yaw*yaw;
      const open=arSmoothstep(pitch);
      const path=new Path2D();
      for(const [x,y] of cast){
        const u=arClamp((x+dx+r.atlas)/29,-1,1);
        const fall=dy-3.2*u*u-u*(5.8*yaw+3.05)-roll*(-2.51+10.16*u*yaw-3.32*u*u);
        path.lineTo(x+dx,y+fall);
      }
      path.lineTo(136,-160);path.lineTo(-136,-160);path.closePath();
      const rim=new Path2D();
      const guide=collar||[[182.57,12],[182.77,19],[183.62,28],[183.57,36],[182.62,45.3],
        [187,51.94],[192.54,58.56],[200.56,66.46],[207.99,72.99],[209.29,73.40],
        [218.88,64.08],[226.03,56.44],[233.3,45.17],[233.06,34],[233.26,25],[234,12]];
      for(const [u,v] of guide){
        const [x,y]=projectVest(r,176.4+u,250.2+v);
        rim.lineTo(x-cx,y-cy);
      }
      rim.closePath();
      r.shadow={dx,dy};
      liveSurface('neck-shadow',[-90,-74,180,184],(x,y)=>[cx+x,cy+y],g=>{
        g.clip(rim);
        const ink=stops(g.createLinearGradient(-30-r.atlas,-15,19-r.atlas,82),[
          [0,'#bd8782'],[.52,'#c69991'],[1,'#cba9a0']]);
        g.fillStyle=ink;
        // Use a single soft contact at the raised chin, where the
        // projected jaw and its cast would otherwise read as two lines.
        g.globalAlpha=(1-open)*.13;g.lineWidth=1.36;g.strokeStyle=ink;g.stroke(path);
        g.globalAlpha=.63-.19*pitch-.19*open;g.fill(path);
        // A short ambient band remains in contact with the real jaw.
        g.beginPath();
        for(const [x,y] of cast)g.lineTo(x,y);
        g.strokeStyle='#914f53';
        g.lineWidth=8.2;g.globalAlpha=.078*(1-open);g.stroke();
        g.lineWidth=3;g.globalAlpha=.109*(1-open);g.stroke();
      },1,3);
    }

    // Rotate sections of the cranium about the cervical axis. The painting
    // is an orthographic projection at rest, so its x is a chord coordinate,
    // not an angle. A deeper midface joins the temples with a rounded ridge.
    // Compress that ridge at the chin, and wrap the far cheek behind the rim.
    function skullAxes(r) {
      const angle=r.yaw*36.5*RAD;
      return {s:Math.sin(angle),c:Math.cos(angle),turn:r.yaw*r.yaw};
    }

    function projectFace(r,x,y) {
      const u=x-CX;
      const width=Math.abs(u);
      const lower=arSmoothstep((y-234)/52);
      const puff=3.35*state.p.ParamPuff*Math.exp(-(((y-240)/18)**2))*arSmoothstep(width/62);
      if (state.headMode==='parallax') return [x+21*r.yaw+Math.sign(u)*puff,y-14*r.pitch];
      const {c,s,turn}=r.skull??=skullAxes(r);
      // Ellipsoid sections shrink at the brow and jaw. Continue the
      // tangent past the visible meridian to avoid turning the hidden
      // part of the facial mesh inside out. At rest UVs are unchanged.
      const latitude=(y-198)/(y<198?156:119);
      const section=Math.sqrt(1-.655*latitude*latitude);
      const radius=82.75*section;
      const rim=Math.min(width,.548*radius);
      const depth=Math.sqrt(radius*radius-rim*rim);
      const sagittal=radius-depth+(width-rim)*rim/depth;
      const pad=arSmoothstep((y-214)/42);
      const z=84.25*section-sagittal*(1-.158*pad)-pad*arSmoothstep(width/47)*3.45;
      const front=Math.max(0,-r.yaw*Math.sign(u));
      // Follow the ear on the near side. Give the jaw more depth at the
      // molar than at the chin, retaining an uninterrupted underside.
      const hinge=arSmoothstep((width-36)/53)*front;
      const cheekArc=arSmoothstep((width-29)/48)*Math.max(0,r.yaw*Math.sign(u));
      const cheek=u+Math.sign(u)*(puff+12.63*hinge-3.5*cheekArc)
        -r.yaw*pad*Math.tanh(width/34)*(1.93+6.23*front);
      const jaw=arSmoothstep((y-237)/47);
      const drop=(2.54-.31*r.pitch)*(r.jaw??state.jaw??0)*jaw*jaw*(1-arSmoothstep(width/69));
      const along=(y-186)*r.sinPitch;
      const px=cheek*c+(z*r.cosPitch+.32*along-.4*drop)*s;
      const py=(y-186)*r.cosPitch-r.sinPitch*(z*c-u*s*.58)+drop;
      const ridge=1.34*Math.exp(-(((y-217)/17.3)**2))-.73*Math.exp(-(((y-246)/12.3)**2));
      const hollow=r.yaw*cheekArc*(ridge-3.19*Math.exp(-(((y-221)/30)**2)));
      // Only the silhouette toward the turn rounds out at mouth height.
      // cheekArc vanishes on the opposite side and on a straight gaze.
      const fullness=arSmoothstep((y-212)/32)*(1-arSmoothstep((y-244)/30));
      const round=2.26*cheekArc*fullness*(1-.4*state.p.ParamPuff)*(1-.14*r.pitch*r.pitch);
      const lift=Math.max(0,r.pitch);
      const bow=Math.max(0,-r.pitch);
      const arc=arSmoothstep((y-243)/43);
      const below=arc*(6.1*lift-6.6*bow);
      const hook=r.yaw*turn*pad*(.93*bow-1.1*lift)*arSmoothstep(width/55);
      const corner=turn*arSmoothstep(width/55)*pad*(lift*(1.25*front-.54*cheekArc)
        +bow*(.57*front+1.29*cheekArc));
      const arch=arSmoothstep((y-225)/32)*Math.tanh(width/21);
      const mass=arch*(2.97*front+1.36*cheekArc);
      const curve=front*arSmoothstep((y-242)/26)*arSmoothstep(width/36);
      const angle=arSmoothstep((width-31)/26);
      const mandible=r.yaw*turn*angle*(1-front)*5.42*Math.exp(-(((y-244)/16.34)**2));
      const underside=r.yaw*turn*Math.tanh(u/16)*arSmoothstep((y-263)/21)*2.19;
      return [CX+px+hollow+hook+.88*turn*r.yaw*lower-1.13*r.yaw*curve+mandible+Math.sign(u)*round,
        186+py-2.47*lower*turn+mass+below+corner-underside];
    }

    function earLocal(r,side,x,y) {
      const {c,s}=r.skull??=skullAxes(r);
      const far=Math.max(0,r.yaw*side);
      const near=Math.max(0,-r.yaw*side);
      const center=CX+side*78.8;
      const sideDepth=side<0?8:8.65;
      const k=1-.39*far+(side<0?-.108:.017)*near;
      // The concha faces the camera as the ear clears the fringe. The
      // opposite helix passes underneath the cheek without a crossfade.
      const dx=side*78.8*c+(sideDepth+4*near)*s+(x-center)*k
        -side*17.3*arSmoothstep(far/.77) - (side>0?8.02:-2.12)*arSmoothstep(near)
        -side*(side<0?11.7:9.5)*arSmoothstep(near/.34)*(1-arSmoothstep((near-.41)/.57));
      const dy=(y-214)*(1-(side>0?.231:.165)*near-.19*far)+214+(side>0?-3.2:1.58)*near
        -r.sinPitch*(sideDepth*c-side*64*s+.15*(y-214));
      return [CX+dx,dy,1-.035*near-.13*far];
    }

    function earVertex(r,side,x,y) {
      return r.head(...earLocal(r,side,x,y));
    }

    function faceAnchors(r) {
      const {s,turn}=r.skull??=skullAxes(r);
      // Between profile and front view the orbit on the visible half
      // opens outwards along the cheekbone. The two canthi follow
      // different tangents. Keep the terminal three-quarter pose tied
      // to the closed-eye roll study, and pitch in skull space first.
      const arc=turn*(1-turn);
      const opening=arSmoothstep(turn)*(1-turn*turn);
      const socket=side=>{
        const [x,y]=MANIFEST.eyes[side].center;
        const [ex,ey]=projectFace(r,x,y);
        const [bx,by]=projectFace(r,x,166.9);
        const sign=side==='l'?1:-1;
        const far=Math.max(0,sign*r.yaw),near=Math.max(0,-sign*r.yaw);
        const depth=far*(.26+.74*far);
        const scale=state.headMode==='parallax'?1-.13*far:1-.299*depth+.026*near*near-.023*depth*Math.max(0,-r.pitch);
        const height=(1-.048*r.pitch*r.pitch)*(1-.099*depth);
        const orbit=(near?1:0)*opening;
        const farOrbit=(far?1:0)*opening;
        // At the outside of the orbit both lids arc upwards. A rolled
        // head already supplies part of the observed difference. Dampen
        // the correction there and for compound pitch, preserving the
        // measured closed-eye pose. Never move one eye on a wink.
        const rim=arSmoothstep((Math.abs(r.yaw)-.46)/.54);
        const rollIn=1-.919*arSmoothstep(Math.abs(r.headRotation)/(.29));
        const latitude=rim*rollIn*(1-.49*r.pitch*r.pitch);
        const rise=latitude*(5.1*far*far-1.19*near*near);
        const tilt=r.yaw*(.015+.014*depth+.067*r.pitch-.047*orbit+.077*farOrbit)
          -r.yaw*latitude*(.093*far+.041*near);
        const down=Math.max(0,-r.pitch);
        const corner=down*depth*(1.63+.47*far);
        // Let the far iris clear the centre lock at the end of the turn.
        const reveal=arSmoothstep((far-.77)/.23)*rollIn*(1-.6*r.pitch*r.pitch);
        const position=sign*(10.92*orbit+2.53*farOrbit+(sign<0?1.77:1.14)*reveal
          -1.12*turn-3.52*near*near-3.71*depth-corner);
        const lift=.81*depth-.25*turn-.85*corner+.46*depth*Math.max(0,r.pitch)
          +2.45*orbit+.22*farOrbit-rise;
        // The eyelid rotates around the eyeball. Its inner and outer
        // corners travel different distances. Preserve corneal roundness
        // when the visible opening narrows on the far side.
        return {x:ex-x+position,y:ey-y+lift,bx:bx-x+position*.64+2.25*r.yaw,by:by-166.9+.7*depth+turn*6.55-.73*rise,
          scale,height,tilt,curve:.83*depth-.33*near,iris:1+.046*depth-.075*orbit,far,yaw:r.yaw,pitch:r.pitch,roll:r.headRotation};
      };
      const [mx,my]=MANIFEST.mouth_center;
      const [x,y]=projectFace(r,mx,my);
      const [nx,ny]=projectFace(r,384.7,233);
      const [cx,cy]=projectFace(r,384.7,284);
      const a=socket('r'),b=socket('l');
      const nose=[nx+(18.24-27.94*arc)*s*r.cosPitch,ny-12*r.sinPitch-2.05*turn];
      return {a,b,mx:x-mx+(2.46+13.38*arc)*s,my:y-my+.41*turn,nose,chin:[cx,cy],
        brows:[a.bx,b.bx,a.by,b.by,a.scale,b.scale,a.tilt,b.tilt]};
    }

    // Shade the moving cheekbone and the underside of the jaw in the
    // same projected space as the face. Keep the cel edge, with a soft
    // band of warm bounce above it. Both renderers clip this to the skin.
    function drawFacialRelief(g,r) {
      const tilt=r.yaw*r.yaw;
      const down=Math.max(0,-r.pitch);
      const contour=jawProjection(r);
      g.save();
      g.beginPath();
      for(const [x,y] of contour)g.lineTo(x,y);
      g.lineTo(CX+92,94);g.lineTo(CX-92,94);g.closePath();g.clip();
      const [cx,cy]=projectFace(r,-13*r.yaw+CX,224);
      g.save();g.translate(cx,cy);g.scale(1,1.26);
      g.fillStyle=stops(g.createRadialGradient(0,-10,13,0,-10,104),[
        [0,'#fffdf663'],[.36,'#fff7f126'],[.72,'#f2a49229'],[1,'#c9827b65']]);
      g.globalAlpha=.21+.35*tilt+.14*down;
      g.fillRect(-176,-146,352,282);
      g.restore();
      for(const side of [-1,1]){
        const near=Math.max(0,-side*r.yaw),far=Math.max(0,side*r.yaw);
        const [x,y]=projectFace(r,CX+side*65,226);
        g.save();
        g.translate(x,y);
        g.scale(1+.22*near-.43*far,1.41);
        g.fillStyle=stops(g.createRadialGradient(0,0,1,0,0,32),[
          [0,'#f7a18d52'],[.49,'#ec968524'],[1,'#f79c8000']]);
        g.globalAlpha=.17+.31*tilt+.20*down;
        g.fillRect(-34,-34,68,68);g.restore();
      }
      g.restore();
      // Feather the upper edge in skin space. This material is painted
      // first, so only its wash is attenuated when the bangs are hidden.
      g.save();
      g.globalCompositeOperation='destination-in';
      g.fillStyle=stops(g.createLinearGradient(0,103,0,170),[[0,'#0000'],[1,'#000']]);
      g.fillRect(260,102,250,205);
      g.restore();
    }

    // Preserve common UVs with the skin to avoid a thin halo at a moving
    // contour. The source stroke and underside have no skin pixels.
    function renderJaw(r) {
      const up=Math.max(0,r.pitch),down=Math.max(0,-r.pitch);
      renderDetailGroup('jaw-plane',(x,y)=>{
        const [px,py]=projectFace(r,x,y);
        const rim=arSmoothstep((y-240)/40);
        return r.head(px,py,1,(.12+.024*r.yaw*r.yaw+.292*up-.077*down)*rim);
      },{clip:2});
      renderDetailGroup('jaw-stroke',(x,y)=>{
        const [px,py]=projectFace(r,x,y);
        return r.head(px,py,1,.82+.17*arSmoothstep((y-218)/62)
          -.345*arSmoothstep(up)*arSmoothstep((y-224)/39));
      },{aa:true});
    }

    // The bridge is recessed into the face. Its tip, base shadow and
    // highlight move at different radii. Positive pitch reveals the base.
    function nasalPlane(r,f,key,x,y) {
      const yaw=r.yaw,pitch=r.pitch,turn=yaw*yaw;
      const u=x-384.7,v=y-233,base=arClamp(-v/12,0,1);
      let dx=u*(1-.14*turn),dy=v*(1-.09*pitch*pitch);
      let opacity=.99;
      if(key==='nose-ridge'){
        dx=u*(.84+.14*turn)-yaw*(1.24+base*4.05);
        dy=v*(.92+.23*turn)+.63*pitch+.44*turn;
        opacity=.32+.39*turn-.091*Math.max(0,pitch)-.037*yaw;
      }else if(key==='nose-under'){
        dx-=1.48*yaw;
        dy=v*(1+.29*pitch)+.7*pitch;
        opacity=.077+.097*turn+.8*Math.max(0,pitch)-.041*Math.max(0,-pitch);
      }else if(key==='nose-spec'){
        dx+=.78*yaw-.27-.56*Math.sin(r.headRotation);
        dy-=.2+.55*pitch+.29*yaw;
        opacity=.55+.19*turn+.12*pitch+.09*yaw;
      }else{
        dx-=yaw*(.24*v+.08);
        dy*=.92+.095*pitch;
      }
      return r.head(f.nose[0]+dx,f.nose[1]+dy,1,opacity);
    }

    function renderFace(r, f, blink, mouth, gazeX, gazeY) {
      const {a,b,mx,my,brows}=f;
      const p=state.p;
      for(const side of [-1,1]){
        renderDetailGroup(side<0?'ear-west':'ear-east',(x,y)=>earVertex(r,side,x,y),{aa:true});
      }
      skin('face',72,52,(x,y)=>{
        const [px,py]=projectFace(r,x,y);
        const flank=arSmoothstep((Math.abs(x-CX)-35)/54);
        const far=Math.max(0,r.yaw*Math.sign(x-CX));
        const light=1-.024*flank*r.yaw*r.yaw-.052*flank*far;
        return r.head(px,py,light);
      },{mask:2,aa:true});
      if (!renderer.gl) {
        const clip=new Path2D();
        for(const pt of jawProjection(r))clip.lineTo(...r.head(...pt).slice(0,2));
        for(const [x,y] of [[477,158],[469,106],[434,68],[385,60],[336,68],[301,106],[292,158]]){
          const [wx,wy]=r.head(...projectFace(r,x,y));
          clip.lineTo(wx,wy);
        }
        clip.closePath();
        renderer.faceClip=state.layerVisible.face&&state.layerVisible['face-skin']?clip:new Path2D();
      }
      renderJaw(r);
      for(const key of ['nose-ridge','nose-under','nose','nose-spec']){
        renderDetailGroup(key,(x,y)=>nasalPlane(r,f,key,x,y),{clip:2});
      }
      liveSurface('expression',[263,103,244,194],r.head,g=>{
        if(state.layerVisible.face&&state.layerVisible['face-skin'])drawFacialRelief(g,r);
        drawComplexion(g,mx,my,a.x,b.x,a.y,b.y,f);
        const m = state.micro;
        const openL = arClamp(p.ParamEyeLOpen + m.eyeOpen * arSmoothstep(p.ParamEyeLOpen / .25), 0, 1.2) * blink;
        const openR = arClamp(p.ParamEyeROpen + m.eyeOpen * arSmoothstep(p.ParamEyeROpen / .25), 0, 1.2) * blink;
        const eyeSmile = arClamp(p.ParamEyeSmile + m.eyeSmile, 0, 1);
        const mouthForm = arClamp(p.ParamMouthForm + m.mouthForm, -1, 1);
        // Keep all eye motion alive under the opaque shades for a
        // seamless removal. Suppress stray lashes on foreshortened rims.
        if(state.eyewear!==2){
          drawAnimatedEyes(g,openL,openR,
            gazeX,gazeY,eyeSmile,a.scale,b.scale,a.x,b.x,a.y,b.y,
            a.height,b.height,a.tilt,b.tilt,f);
        }
        g.save();
        g.translate(mx,my);
        drawAnimatedMouth(g,mouth,mouthForm,r.yaw,r.pitch);
        g.restore();
        drawBrows(g,...brows,false);
      },state.layerVisible.face?2:0);
    }

    // The parting, fringe, cheek locks and lower bob occupy different
    // cross-sections of the cranium. Keep the silhouette stable at the
    // temples and pass the rear locks behind the ear, never over the eye.
    function hairVertex(r,x,y,front,swing=true) {
      const u = x-CX;
      const a = Math.abs(u);
      const t = Math.abs(r.yaw);
      const side = arSmoothstep((a-22)/78);
      const root = arSmoothstep((y-14)/190);
      const temple = arSmoothstep((y-102)/115);
      const length = arSmoothstep((y-127)/(88+42*side));
      const far = Math.max(0,r.yaw*Math.sign(u));
      const near = Math.max(0,-r.yaw*Math.sign(u));
      const cross = arClamp(a/137,0,1);
      const cap = 35 + 51*root;
      // Roll the split over the forehead early, then turn the tips a
      // little farther. The sharp outer edges only slide tangentially.
      const silhouette = 1 - cross*cross*(1.75-.75*cross);
      const crown = cap*silhouette;
      const wrap = Math.sin(cross*Math.PI)*temple;
      const relief = front ? crown + wrap*(12.8*near-11.5*far)
                           : crown - 68*temple*silhouette;
      const centre = Math.sin(mix(phys.bangAngle,phys.bangTipAngle,.46*length)*RAD)*21;
      const end = Math.sin((u<0 ? phys.sideRAngle : phys.sideLAngle)*RAD)*40
        * layerMotion(u<0?'temple-west':'temple-east');
      const limit = 17 - 10*far;
      const lateral = centre + side*limit*Math.tanh((end-centre)/limit);
      // Settle on the projected shape even at a held roll. At full
      // yaw the free fibres clear the eyelid by only a few units.
      const drift=1-.81*t*t*(1-.27*side);
      const sway = front ? drift*lateral*(1-.30*far*side) : Math.sin(phys.backAngle*RAD)*29*layerMotion('rear-base');
      const parallax = state.headMode==='parallax';
      // The cap and its painted highlight move on the skull. Use the
      // same projection for both hair sheets above the brow. The wisps
      // take over the larger face parallax below the highlight band.
      const edge = arSmoothstep((a-46)/84);
      const release = arSmoothstep((y-115)/93);
      const spread = (Math.hypot(u,27)-27)/112;
      const shell = 1 - .184*spread;
      const roll = 2*r.sinYaw;
      // Let the outline follow a short arc on each side of the skull.
      // Compensate lateral movement along the slope of the crown, so
      // the part can move past the centre without dragging the outline.
      const arm = 1.1*Math.tanh((y-58)/84);
      const capX = (40.24+arm)*shell*roll - .014*u*t*t;
      // Perspective along a horizontal section. The rounded bridge has
      // a shared tangent across the part. Far tips slip behind the rim.
      const sweep = (55.64-7.99*edge*near)*roll;
      const foreshorten = .218*u*t*t+.195*(Math.hypot(u,16)-16)*roll;
      const tip = sweep-foreshorten;
      const dx = parallax ? (front ? 22 : -10)*r.yaw
        : mix(capX,front?tip:r.sinYaw*relief,release);
      const scale = front ? (r.lean.frontHairBoost-1)*.45 : r.lean.backHairScaleDelta*.52;
      const tipTurn = front ? -(u<0?4.25:12.12)*far*far*arSmoothstep((a-27)/86)*length*Math.sign(u) : 0;
      const tuck = front && u>0 ? arSmoothstep((a-58)/46)*arSmoothstep((y-128)/95)
        * arSmoothstep((-r.yaw-.18)/.85) : 0;
      // The low curl on the bead side returns behind the jaw. It is on
      // the back half of the bob, so its depth decreases towards the tip
      // even as the short lock directly above it crosses the cheek.
      const curl = front && u>0 && y>215 ? arSmoothstep((u-3)/42)
        * (1-arSmoothstep((u-80)/69))*arSmoothstep((y-215)/39)
        * arSmoothstep((-r.yaw-.034)/.966) : 0;
      const angle = curl*(.415+.003*sway*layerMotion('curl-east')-.036*r.sinPitch);
      const sn = Math.sin(angle), cn = Math.cos(angle)-1;
      const cheekLock=u<0?near*arSmoothstep((y-120)/83)*(1-arSmoothstep((y-215)/48))
        *arSmoothstep((a-33)/32)*(1-arSmoothstep((a-80)/39)):0;
      const capBend=near*arSmoothstep((a-90)/35)*Math.exp(-(((y-148)/48)**2));
      const nearPoint=u>0?far*arSmoothstep((a-31)/47)*arSmoothstep((y-176)/69):0;
      const roundTemple=far*arSmoothstep((a-87)/46)*Math.exp(-(((y-128)/34)**2));
      // The far side leaves the tangent of the forehead and turns
      // into the cheek. Keep the volume above the ear, then curl the
      // lower length inward. Use one field for the overlapping cuts.
      const wrapWest=u<0?arSmoothstep(far)*arSmoothstep((a+17)/101)*arSmoothstep(a/23):0;
      const inner=wrapWest*(5.88*arSmoothstep((y-109)/80)
        +(8.42-1.9*arSmoothstep((a-90)/42))*arSmoothstep((y-161)/87));
      const drawn=u>0?arSmoothstep(near)*arSmoothstep((a-74)/46)
        *Math.exp(-(((y-164)/40)**2))*arSmoothstep((y-114)/31):0;
      const px = x + dx - sway*length + scale*u*temple + tipTurn - 1.8*tuck+inner+5.64*drawn
        -2.25*Math.sign(u)*roundTemple
        +2.12*cheekLock-1.32*Math.sign(u)*capBend-2.52*nearPoint
        + cn*(u-71) + sn*(y-216);
      // Rotation around the brow ridge has less leverage on the crown.
      // Near-side locks hang by the cheek even when looking upwards.
      const pitchDepth = front ? relief : crown-27*temple*silhouette;
      const capY = .026*u*roll-1.65*t*t - r.sinPitch*(27+.124*(y-58))*(.85+.15*shell)
        -4.82*near*arSmoothstep(a/48)*(1-arSmoothstep((y-45)/64));
      const tipY = -r.sinPitch*(pitchDepth*r.cosYaw-u*r.sinYaw*.39*root) - 1.8*r.pitch*root;
      const dy = parallax ? (front ? -17 : 7)*r.pitch : mix(capY,tipY,release);
      const bounce = front ? phys.bangBounceY*length+r.lean.frontHairDrapeY*temple : -r.dz*2*temple;
      const point=arSmoothstep((y-174)/59)*(1-arSmoothstep((y-236)/34));
      const under=front&&u<0?near*point*arSmoothstep((a-22)/35):0;
      // Let the distal lock turn under the jaw. Its normal rotates away
      // sooner on the unadorned side, which has the longer painted tuft.
      const farTip=far*arSmoothstep((a-34)/63)*arSmoothstep((y-177)/91);
      const lift = front ? (-2.3*near*side+2*t*t*(1-side))*length-6.38*under
        +(u<0?10.42:1.7)*farTip:0;
      const py = y + dy + bounce + .44*r.breath*length - lift - 3.2*tuck+3.35*nearPoint
        + cn*(y-216) - sn*(u-71);
      const light = (front ? 1 : 1-.46*temple) - .035*root*r.yaw*u/100;
      const [cx,cy]=crownPerspective(r,x,y);
      // The upper half of the cap follows a smaller latitude than the
      // temples. Share the displacement with the inner fringe, so the
      // roots stay attached as the outer panels leave the silhouette.
      const longitude=x-377.4;
      const tangent=!parallax?arSmoothstep((far-.075)/.725):0;
      const round=front ? arSmoothstep((a-46)/45)
        *(1-arSmoothstep((y-125)/39))*(.59+2.57*(1-arSmoothstep((y-72)/42)))
        : templeArcInset(longitude,y);
      const p=r.head(px+cx-Math.sign(u)*tangent*round,py+cy,light);
      return front&&swing?projectRollHair(r,p):p;
    }

    // Distance from the common longitude to the rolled edge of the
    // bob, in model units. Keep this off the frontal highlight surface.
    function templeArcInset(u,y) {
      const falloff=arSmoothstep((Math.abs(u)-16)/51);
      return falloff*((u<0?11.19:7.32)*(1-arSmoothstep((y-59)/106))
        +(u<0?3.05:1.03)*arSmoothstep((y-83)/44)*(1-arSmoothstep((y-128)/38)));
    }

    function prepareTemplePose(r) {
      if(!state.layerVisible['front hair']&&!state.layerVisible['back hair'])return;
      prepareFringe();
      crownGuide();
      const shadow=state.layerVisible['front hair']&&state.fringeShadow
        ?fringeProjection(r,.6-1.94*r.yaw,2.75+.46*r.dz-1.25*r.pitch,.075):null;
      return {shadow};
    }

    function renderTemple(r,pose=prepareTemplePose(r),pass='front'){
      if(!pose)return;
      const rear=pass!=='front';
      if(!rear&&!state.layerVisible['front hair'])return;
      if(!rear)renderTempleReturns(r,pose.shadow);
      drawCrownSections(r,rear?null:pose.shadow,pass);
    }

    // Stations on the same ellipsoid for the silver rim and the nape.
    // The ink extends a little beyond the equator. Continue its tangent
    // there rather than taking sqrt(1-u*u) through zero at the outline.
    const bobCentre=155, bobHeight=140, bobRadius=132;
    function bobLatitude(y){
      const v=arClamp((y-bobCentre)/bobHeight,-.96,.96);
      return Math.sqrt(1-v*v);
    }

    // Carry the far side of the nape under the temple on the same
    // latitude. The original part sits off centre and the tied side has
    // its own lining, so the two overlaps need different arc lengths.
    // Leave the pole, the free ends and the frontal silhouette untouched.
    function bobOverlap(r,u,y,rear,outer){
      const side=Math.sign(u),turn=r.yaw*side;
      if(turn<=.19||y<=57||y>=227)return 0;
      if(rear){
        const wrap=arSmoothstep((turn-.19)/.61)*arSmoothstep((Math.abs(u)-43)/61);
        // Start curving back under the temple above the ear. The old
        // plateau carried the full overlap to y=161, then pinched the
        // silhouette at the jaw. Keep the lower join and the tips fixed.
        const seat=arSmoothstep((y-62)/61)*(1-arSmoothstep((y-161)/59));
        const returnArc=arSmoothstep((y-104)/61)*(1-arSmoothstep((y-165)/38));
        const band=seat-returnArc*(side<0?.197:.218);
        // A nod moves the lower join towards the jaw sooner on the
        // loose side. Seat the underside, preserving the free silhouette.
        const nod=side<0&&r.pitch<0?2.95*arSmoothstep((turn-.19)/.2)
          *arSmoothstep((-u-53)/50)*arSmoothstep(-r.pitch/.81)
          *arSmoothstep((y-155)/28)*(1-arSmoothstep((y-195)/32)):0;
        return side*(side<0?18.5:9.85)*wrap*bobLatitude(y)*band-nod;
      }
      // On a combined upturn the left temple rolls past the brow. Carry
      // the ink across the upper quarter of the arc before releasing it.
      if(outer||side>0||r.pitch<=.07)return 0;
      return -.84*arSmoothstep((turn-.35)/.41)*arSmoothstep((r.pitch-.07)/.5)
        *arSmoothstep((-u-54)/46)*arSmoothstep((y-57)/48)*(1-arSmoothstep((y-125)/44));
    }

    // A painted lock crosses from the front quadrant to the rear one.
    // Rotate both hemispheres about the same axis, then retain the
    // sketched offset from the sphere and the independent tip dynamics.
    function orbitBob(r,x,y,p,rear=false,outer=false){
      const u=x-CX,a=Math.abs(u);
      const anchor=arSmoothstep((a-71)/40)*arSmoothstep((y-62)/81);
      const overlap=bobOverlap(r,u,y,rear,outer);
      if(!anchor&&!overlap)return p;
      const far=arSmoothstep(Math.sign(u)*r.yaw*1.31);
      const bottom=arSmoothstep((y-198)/74);
      const strength=rear?.32*(1-.72*far)*(1-.83*bottom)
        :.84*(1-.69*bottom)*(1-.63*far)*(outer?1-far:1);
      // Leave clearance on the lower, camera-facing half of the lock
      // as the helix turns into view. The upper crescent stays bonded.
      const ear=rear||outer?0:arSmoothstep(-Math.sign(u)*r.yaw/.98)
        *arSmoothstep((y-144)/66)*(1-arSmoothstep((a-106)/32));
      const w=anchor*strength*(1-(u<0?.71:.94)*ear);
      if(!w&&!overlap)return p;
      const radius=bobRadius*bobLatitude(y);
      const q=a/radius;
      const normal=q/Math.sqrt(.34+.79*q*q);
      const z=(rear?-1:1)*radius*Math.sqrt(Math.max(.075,1-normal*normal));
      const dx=u*(r.cosYaw-1)+z*r.sinYaw;
      const dy=.46*((y-bobCentre)*(r.cosPitch-1)-r.sinPitch*(z*r.cosYaw-u*r.sinYaw));
      const combined=mix(phys.backAngle,u<0?phys.sideRAngle:phys.sideLAngle,rear?.18:.55);
      const swing=arSmoothstep((y-121)/134)*Math.sin(RAD*combined)
        *(rear?22:25)*layerMotion(rear?'rear-base':u<0?'temple-west':'temple-east');
      const aim=r.head(x+dx-swing,y+dy);
      if(!rear)projectRollHair(r,aim);
      // Resolve the tangent in skull coordinates so head tilt does not
      // turn a lateral adjustment into extra vertical travel.
      const c=Math.cos(r.headRotation),s=Math.sin(r.headRotation);
      const tx=(aim[0]-p[0])*w,ty=(aim[1]-p[1])*w;
      const along=tx*c+ty*s+overlap*r.headScale,vertical=(ty*c-tx*s)*.45;
      p[0]+=along*c-vertical*s;
      p[1]+=along*s+vertical*c;
      return p;
    }

    // Partition the rest texture by latitude. Interior columns follow
    // meridians. Keep all four boundaries exact, including partial tiles
    // near the low hooks, to avoid wrapping UVs at a transparent edge.
    function bobFlow(rect,side=0){
      const [left,top,width,height]=rect;
      return (u,v)=>{
        const row=v+.061*Math.sin(2*Math.PI*v);
        const y=top+height*row;
        const latitude=bobLatitude(y);
        const span=4*u*(1-u);
        if(!side){
          const longitude=(u-.5)*Math.PI;
          const arc=.5+.5*Math.sin(longitude);
          const col=mix(u,arc,.64*latitude);
          const curve=(1-latitude)*(CX-left-width*col)/width;
          return [col+span*curve*.31,row];
        }
        const east=side>0;
        const d=side*(left+width*.5-CX);
        const pole=(latitude-bobLatitude(top+.46*height))*Math.min(d,bobRadius);
        const bend=arClamp(pole/width,-.185,.185);
        const edge=(east?1:-1)*(.05+bend*.73);
        return [u+span*edge,row];
      };
    }

    // The sketched hairline is wider than the underlying head. Measure
    // the normal displacement along the continuous upper hemisphere,
    // with the two free ends getting separate motion only below the ear.
    function rearCrownLift(r){
      const down=Math.max(0,-r.pitch);
      return down*(9.65+.62*down);
    }

    function domeOffset(r,u,y,px){
      if(y>=203)return [0,0];
      const a=Math.abs(u),s=Math.sign(u),t=Math.abs(r.yaw);
      const h=1-arSmoothstep((y-34)/81);
      const side=arSmoothstep((a-29)/83);
      const low=arSmoothstep((y-92)/81);
      const far=arSmoothstep((r.yaw*s-.025)/.50);
      const near=arSmoothstep((-r.yaw*s+.015)/.31);
      const close=arSmoothstep((t-.19)/.54);
      // Front, three-quarter and side views share one smooth orbit.
      // Carry width around the temple until the cheek lock turns across it.
      // Foreshorten the far latitude below the temple. A uniform extra
      // overlap here would bring the back out again halfway down the lock.
      const seat=arSmoothstep((y-67)/41)*(1-arSmoothstep((y-144)/40));
      const span=side*((5.95+(s<0?5.7:8.25)*low)*(1-near)
        +far*(.75-(s<0?3.4:3.15)*low-seat*(s<0?5.7:2.9)));
      const release=1-arSmoothstep((y-138)/65);
      // The tied temple rotates inward earlier on a nod. Roll the upper
      // back under that tangent before releasing the lower arc at the ear.
      const brow=s>0?arSmoothstep((r.yaw-.40)/.38)*arSmoothstep((a-24)/45)
        *arSmoothstep((y-34)/27)*(1-arSmoothstep((y-94)/45)):0;
      const width=span*release-brow*(1.53+4.1*arSmoothstep(-r.pitch));
      const x=px-CX+s*width;
      const seam=x+7.5-76*r.sinYaw;
      const shoulder=arSmoothstep((a-7)/45);
      const toward=arSmoothstep(.5+x*Math.sign(r.yaw)/124);
      const neutral=10.5+(u<0?.23:-.06)*shoulder;
      const region=1-arSmoothstep((Math.abs(seam)-3)/72);
      const outer=arSmoothstep((t-.012)/.33);
      const threshold=mix(neutral,11.9-3.85*close,outer);
      const gain=mix(1,toward,outer);
      const lift=(threshold*gain+region*outer*(1-gain)*(6.8-close*5.6))
        *h+(1-near)*(1-low)*(1-h)*2.45;
      const notch=arSmoothstep((.83+r.pitch)/.73)*h*
        (2.38*Math.exp(-((seam/7.3)**2))+.84*Math.exp(-(((seam+10)/17)**2)));
      // On an upturn the parted roots pass over the rear pole. Pull the
      // pole down on both sides in head space, tapering before the ear.
      const up=Math.max(0,r.pitch);
      const retreat=((1.28+1.73*close)*(1.75-.75*up)+.34*arSmoothstep((up-.74)/.26))*up*region*h;
      // At the loose-side limit the offset part lies left of the pole.
      // Continue the same outer tangent under its shorter front lock.
      const bridge=5.5*arSmoothstep((-r.yaw-.5)/.37)*arSmoothstep((-seam-9)/25)
        *arSmoothstep((seam+77)/34)*h;
      const raise=lift+2.48*r.pitch*h*gain-notch
        +rearCrownLift(r)*region*h*.64-retreat+bridge;
      return [s*width,-raise];
    }

    // Shade the original dome in material space. Its silhouette is fixed
    // by napeVertex. The rolled reference only controls how a silver lock
    // turns from the lit cap into the dark return over the ear.
    function domeShade(r,u,y){
      const a=Math.abs(u),side=Math.sign(u),yaw=-side*r.yaw;
      if(yaw<=.046||a<=21||y<=32||y>=268)return 0;
      const open=arSmoothstep((yaw-.046)/.81);
      const roll=arSmoothstep((-side*Math.sin(r.headRotation)+.036)/.50);
      const bend=arSmoothstep((.1-r.pitch)/.86);
      const latitude=y+(a-82)*.42-6*r.pitch;
      const fall=arSmoothstep((latitude-49)/114);
      const underside=arSmoothstep((latitude-133)/56);
      const edge=arSmoothstep((a-21)/66)*arSmoothstep((y-32)/44);
      const depth=open*(.46+.44*roll+.10*bend)*(side<0?1:.86);
      // The pigment already goes dark under the ear. On this curve
      // reduce the extra shading towards the hem to keep the bounced
      // light readable, with no bright strip at the shell boundary.
      const returnY=y+.54*(a-84);
      const reflected=arSmoothstep((returnY-172)/76);
      const tip=1-arSmoothstep((y-233)/35);
      // An upright bob catches skylight on the convex return. Keep the
      // crescent narrow near the temples. It rolls away as the head tilts,
      // leaving the larger shaded plane visible in the resting pose.
      const rim=arSmoothstep((a-86)/20)*arSmoothstep((y-93)/49)
        *(1-arSmoothstep((y-170)/37));
      const tilt=arSmoothstep((-side*Math.sin(r.headRotation)+.036)/.434);
      const shade=edge*depth*(.287*fall+.123*underside)*(1-.695*reflected)*tip;
      const sky=.045*roll*arSmoothstep((a-73)/32)
        *arSmoothstep((latitude-71)/41)*(1-arSmoothstep((latitude-185)/45));
      return Math.max(0,shade*(1-.69*rim*(1-tilt))-sky*open);
    }

    // Evaluate the paint in rest coordinates on both renderers. Canvas
    // samples this field once per pose, WebGL interpolates vertex values.
    function domeColour(r,u,y){
      const near=Math.max(0,-r.yaw*Math.sign(u));
      const far=Math.max(0,r.yaw*Math.sign(u));
      const opened=arSmoothstep(near);
      const free=arSmoothstep((y-165)/116);
      const rim=arSmoothstep(Math.abs(u)/73);
      const arch=arSmoothstep((y-29)/115);
      const light=1-.013*opened*rim*arch-.07*far*free;
      const lining=arSmoothstep((Math.abs(u)-56)/34)*arSmoothstep((y-176)/52)*arSmoothstep(far*1.22);
      // As the near side opens a broad light rolls over the outside
      // of the shell. The reflected band under the ear travels less.
      const open=arSmoothstep((-r.yaw*u/101-.027)/.72);
      const a=Math.abs(u)-(88+9.7*r.pitch+6*r.yaw-3.8*Math.sin(r.headRotation));
      // Light on an ellipsoidal section. Measure the normal across each
      // latitude, keeping the highlight on the convex flank and reflected
      // light below the ear. Rotate the light into the head frame only once.
      const latitude=(y-151)/121;
      const section=Math.sqrt(Math.max(.22,1-latitude*latitude));
      const nx=arClamp(Math.abs(u)/(112*section),0,1);
      const radius=Math.sqrt(Math.max(0,1-nx*nx));
      const normal=nx*(.85-.072*Math.sign(u)*r.yaw)+radius*.43;
      const glint=Math.exp(-((a*a)/415+((y-122+22*r.pitch)**2)/2900));
      const volume=(normal-.92)*.19-.041*arSmoothstep((y-165)/65);
      const blend=open*arSmoothstep((Math.abs(u)-18)/54)*arSmoothstep((y-31)/72)
        *(1-arSmoothstep((y-210)/44));
      const gap=arSmoothstep((y-190)/58);
      const rimLight=arSmoothstep((Math.abs(u)-32)/54);
      const indirect=gap*(rimLight*(.071+.036*open)-.06-.038*Math.max(0,-r.pitch));
      const colour=(light-.24*lining)*(1+(.027+.049*open)*glint+indirect+blend*volume);
      return colour*(1-domeShade(r,u,y));
    }

    // The rear shell has its own silhouette. A turned head reveals a
    // crescent of hair behind the ear, including the underside of the bob.
    // Work in coordinates relative to the part; the neck remains fixed.
    function napeVertex(r,x,y) {
      const u=x-CX;
      const near=Math.max(0,-r.yaw*Math.sign(u));
      const far=Math.max(0,r.yaw*Math.sign(u));
      const opened=arSmoothstep(near);
      const free=arSmoothstep((y-165)/116);
      const rim=arSmoothstep(Math.abs(u)/73);
      const shoulder=arSmoothstep((y-42)/130);
      // The upper back and the part share a pole. Cover the visible
      // latitude with an arc and then taper it toward the ear. Avoid a
      // second, independently sliding outline at the top of the skull.
      const round=arSmoothstep(Math.abs(r.yaw));
      const pole=1-arSmoothstep((y-32)/105);
      const shoulderArc=Math.sin(Math.PI*arClamp((y-32)/137,0,1));
      const depth=1-arSmoothstep((y-155)/76);
      const curve=Math.exp(-(((y-113)/41)**2));
      // Limit the strip that can pass the temple. The upper pole
      // stays full, but the ear-side silhouette cannot form a second dome.
      const hide=arSmoothstep((y-51)/78)*(1-arSmoothstep((y-165)/104));
      const edge=(9.6+7.8*free+6.35*depth-2.15*pole-3.75*shoulderArc
        +4.98*curve-(u>0?9.3:1.44)*hide)*opened-(3.3+2.2*free)*far;
      const swing=Math.sin(phys.backAngle*RAD)*layerMotion('rear-base');
      const taper = arSmoothstep((Math.abs(u)-49)/44)*(u>0?5.8:9.7);
      const dx=Math.sign(u)*edge*rim - free*(r.yaw*3.4+swing*16)
        +(3.2*r.yaw*(1-.63*rim)-14*Math.sin(r.headRotation)*round)*pole
        - opened*rim*free*(10.8-taper)*r.yaw;
      const dy=(3.25-3.1*r.pitch-3*opened*rim)*(1-shoulder)+2.1*r.pitch*shoulder
        -pole*round*(12.6+2.1*r.pitch-7.6*rim*near)
        -2.4*free*r.dz + (1-opened)*free*rim*(-12+2.1*r.pitch)
        // Hide the far tips behind the lower cheek. They used to appear as
        // short dark strokes on the underside of the jaw during an upturn.
        -free*arSmoothstep(far)*arSmoothstep(Math.abs(u)/40)*(15.7+11.4*Math.max(0,r.pitch));
      // Preserve the underside of the bob behind the far temple. The
      // lower tips still retract behind the jaw. Only the arc above
      // them needs to follow the rising or falling side lock.
      const rimBand=arSmoothstep((Math.abs(u)-56)/34)*arSmoothstep((y-176)/52);
      const lining=rimBand*arSmoothstep(far*1.22);
      const cover=lining*((u<0?16.3:17.8)-6.5*r.pitch);
      const span=lining*(u<0?8.96:11.9);
      // The short, dark lock at the back of the bob hangs over the neck
      // at rest. It tucks under the jaw before crossing its silhouette.
      const tuft=arSmoothstep((y-194)/95)*(1-arSmoothstep((Math.abs(u)-42)/25));
      const tuck=tuft*(arSmoothstep((far-.055)/.52)*(13.5+7.6*Math.max(0,r.pitch))
        +6.25*Math.max(0,-r.pitch));
      // The upper dome exposes a small crescent on a turn. The lower
      // part instead converges on the knot, and rises into the channel
      // above the first loop. Do not translate the entire rear plane.
      const gather=hairGather(r);
      const grip=arSmoothstep((u-4)/100)*arSmoothstep((y-118)/143)*gather.open;
      const pull=grip*(gather.advance-7.15);
      const lift=grip*arSmoothstep((y-148)/118)*(13.2+2.5*r.pitch);
      const returnWest=u<0?arSmoothstep(far)*arSmoothstep((-u-36)/62)*arSmoothstep((y-142)/106):0;
      // Tuck the near half of the rear cap UNDER the crown, in skull
      // space. Keep lower front/back bonds on the same shear. Free tips
      // retain their small reverse motion relative to this silhouette.
      const rise=1-arSmoothstep((y-75)/155);
      const contour=arSmoothstep((Math.abs(u)-9)/95);
      const inset=opened*(u>0?2.6+5.69*rise:-2.1+4.67*free)*contour;
      // The part sits to one side. Blend both paths across the pole so
      // the central column cannot jump to the other side's tangent.
      const top=r.yaw*round*(1-arSmoothstep((y-36)/98))*mix(1.95,6.8,arSmoothstep((u+41)/82));
      const hem=arSmoothstep((y-187)/98)*opened*(u>0?7.2:3.7);
      // The hair tie follows the ear on an inner path. Preserve a
      // continuous round outer section instead of pulling the whole
      // shell to that same point. Let it taper below the upper bead.
      const upper=arSmoothstep((y-36)/65);
      const ease=arSmoothstep((y-128)/80);
      const end=arSmoothstep((y-213)/50);
      const rimGain=opened*arSmoothstep((u-72)/36);
      const cheekTurn=arSmoothstep((near-.77)/.23);
      const rollOut=rimGain*((1-cheekTurn)*5.82*(1-upper)
        -(.77+4.35*cheekTurn)*upper+(11.92+1.64*cheekTurn)*ease
        -(10.91+2.46*cheekTurn)*end-2.95*cheekTurn*Math.exp(-(((y-157)/39)**2)));
      // Below the equator a latitude turns in towards the nape. Pull
      // its trailing end along the tangent, not straight across the neck.
      const arc=arSmoothstep((y-186)/92)*opened*arSmoothstep((Math.abs(u)-9)/61);
      const bound=u<0?1:.34;
      const offsetX=x+dx+Math.sign(u)*(span-inset-arc*bound*7.3)+top+pull+7.35*returnWest+rollOut;
      const [outward,vertical]=domeOffset(r,u,y,offsetX);
      const px=offsetX+outward;
      const py=y+dy+cover-tuck-lift-hem+6.1*returnWest+pole*.84*round+vertical
        -arc*bound*(4.9+3.2*arSmoothstep((92-Math.abs(u))/52));
      return orbitBob(r,x,y,r.head(px,py,domeColour(r,u,y)),true);
    }

    // Painted lighting lives on the shared UV sheet of the bob. Store only
    // the colour of the light at each texel. The alpha of each hair cut,
    // its outline, and its motion remain those of the original artwork.
    function paintDomeLight(rect,side){
      const [left,top,w,h]=bobRest;
      const atlas=partCanvas(rect[2]*DENSITY,rect[3]*DENSITY);
      const sx=atlas.width/w,sy=atlas.height/h;
      const g=atlas.getContext('2d');
      g.setTransform(-side*sx,0,0,sy,(CX-left)*sx,-top*sy);
      const lock=(curve,axis,colours)=>{
        g.fillStyle=stops(g.createLinearGradient(...axis),colours);
        g.fill(new Path2D(curve));
      };
      // Broken edge of the large shade. The slender notches are ends of
      // the same plane, so no stroke or contact shadow runs up the part.
      lock('M-38 59 C-63 74 -91 101 -98 140 Q-95 121 -84 107 '+
        'C-95 133 -91 143 -93 152 Q-88 136 -81 130 '+
        'C-96 166 -84 200 -69 217 Q-52 237 -39 247 L-132 269 L-130 107Z',
        [-82,70,-102,197],[[0,'#55475700'],[.23,'#5547570c'],[.53,'#4f46551a'],
          [.82,'#413b4946'],[1,'#3c344127']]);
      // A shallow fork between the silver bands, then a darker turn
      // towards the nape. Taper the pointed ends in the rest drawing.
      lock('M-59 79 C-92 103 -111 152 -103 185 Q-105 163 -101 153 '+
        'Q-102 171 -97 183 C-101 144 -88 103 -59 79Z',
        [-86,86,-99,184],[[0,'#574c5900'],[.34,'#52485638'],[.63,'#443b4934'],[1,'#4e445100']]);
      lock('M-67 91 C-87 110 -95 137 -94.5 160 Q-92.7 127 -67 91Z',
        [-70,91,-92,161],[[0,'#30293900'],[.53,'#31283657'],[.86,'#2824303a'],[1,'#3b354300']]);
      lock('M-42 56 C-68 71 -91 92 -100 129 Q-82 88 -70 86 '+
        'Q-76 93 -77 99 C-65 81 -56 70 -42 56Z',
        [-55,60,-96,122],[[0,'#fffaf500'],[.42,'#fffbf440'],[.66,'#eae4ed28'],[1,'#f4f4ea00']]);
      lock('M-46 57 Q-73 66 -98 117 Q-78 73 -46 57Z',
        [-54,59,-89,108],[[0,'#fffcf800'],[.5,'#fffefa65'],[1,'#f9ebf300']]);
      // Ink breaks into two narrow points above the ear. The inside
      // curve follows the grain instead of tracing the edge of the temple.
      lock('M-28 63 C-52 73 -74 98 -78 124 Q-75 119 -70 114 '+
        'C-85 131 -90 168 -87 183 Q-84 171 -77 160 '+
        'Q-81 168 -80 186 Q-72 146 -42 106Z',[-44,73,-78,174],
        [[0,'#5f526000'],[.33,'#5e515c12'],[.67,'#50445332'],[.89,'#4b404f39'],[1,'#42364400']]);
      lock('M-30 62 Q-64 84 -82 140 Q-65 78 -30 62Z',[-50,73,-80,132],
        [[0,'#f4edeb00'],[.56,'#fff6f033'],[1,'#eee3e100']]);
      // Through the pale upper band, leave two different length glints.
      // They split just before the form turns down into the dark side.
      lock('M-62 76 C-84 92 -96 111 -103 144 Q-100 132 -94 124 '+
        'Q-98 132 -98 142 Q-94 131 -89 128 Q-89 136 -86 138 '+
        'C-83 118 -72 108 -60 102 Z',
        [-76,91,-94,140],[[0,'#74627300'],[.32,'#6254620d'],[.65,'#584b5a24'],[1,'#55475a00']]);
      lock('M-62 79 C-75 86 -96 119 -95 128 Q-89 106 -62 79Z',
        [-67,82,-93,126],[[0,'#f2eded00'],[.47,'#f0e8e470'],[1,'#e6dfe200']]);
      lock('M-85 104 Q-103 119 -106 156 Q-104 147 -98 143 '+
        'Q-101 151 -100 165 Q-97 153 -94 151 Q-94 162 -90 172 '+
        'C-90 144 -82 124 -68 115 Z',
        [-91,116,-97,174],[[0,'#efebec00'],[.19,'#ebe0e600'],[.44,'#e2dbdc2b'],[.8,'#ddd1d400']]);
      lock('M-52 81 Q-77 93 -88 126 Q-82 116 -78 114 '+
        'Q-81 120 -80 123 Q-73 101 -52 81 Z',[-68,83,-83,127],
        [[0,'#f7eeee00'],[.44,'#f7eeee39'],[.72,'#fff7f61d'],[1,'#decfd300']]);
      lock('M-75 103 Q-90 122 -91 141 Q-89 124 -75 103Z',[-75,106,-90,138],
        [[0,'#66596300'],[.55,'#67556365'],[1,'#604e5d00']]);
      // The short edge light follows a lower latitude around the ear.
      // Leave two reflected hooks under it instead of a broad white rim.
      lock('M-107 131 C-117 177 -95 220 -74 226 Q-91 214 -95 195 '+
        'Q-91 202 -86 204 C-106 184 -110 155 -107 131Z',
        [-107,130,-90,228],[[0,'#42384900'],[.45,'#463a495a'],[.83,'#37304372'],[1,'#3d304200']]);
      lock('M-104 151 C-104 184 -94 204 -76 212 Q-92 202 -99 180 '+
        'Q-95 186 -93 187 Q-101 174 -104 151Z',
        [-103,150,-80,214],[[0,'#f2e5de00'],[.56,'#e8dddf22'],[1,'#e8ded700']]);
      lock('M-109 181 C-103 216 -88 230 -63 238 Q-94 224 -109 181Z',
        [-110,184,-65,238],[[0,'#fbe9de00'],[.63,'#ffd8c932'],[1,'#f1e2df00']]);
      lock('M-98 210 C-90 228 -74 234 -62 248 Q-66 240 -78 231 '+
        'Q-70 234 -63 234 C-82 227 -94 220 -98 210Z',
        [-96,212,-62,245],[[0,'#3c324100'],[.57,'#2c253769'],[1,'#44394a00']]);
      // The darker return flows behind the silver hook. The shorter
      // reflected glint turns inwards before the outer branch ends.
      lock('M-102 160 C-100 179 -91 187 -84 198 Q-87 192 -87 184 '+
        'Q-70 208 -48 216 L-41 258 Q-64 251 -82 230 Q-77 234 -69 235 '+
        'C-87 222 -105 198 -102 160Z',[-94,161,-69,242],
        [[0,'#463a4800'],[.23,'#493c4a1d'],[.48,'#41364647'],[.80,'#42374760'],[1,'#483a4900']]);
      lock('M-99 167 C-92 193 -84 204 -62 216 Q-66 215 -72 212 '+
        'Q-65 220 -47 223 C-72 226 -99 192 -99 167Z',[-94,169,-62,221],
        [[0,'#473b4900'],[.48,'#382f4041'],[.81,'#322a3841'],[1,'#372e4100']]);
      lock('M-99 179 C-93 201 -77 220 -52 228 Q-84 217 -99 179Z',
        [-99,179,-57,226],[[0,'#eadad300'],[.58,'#eddddb21'],[1,'#ffe9db00']]);
      lock('M-93 156 C-92 187 -86 195 -73 205 Q-77 201 -77 198 '+
        'Q-71 204 -67 205 C-82 194 -89 175 -93 156 Z',[-93,156,-75,206],
        [[0,'#d2c2c600'],[.38,'#cfbfc511'],[.79,'#fff0e632'],[1,'#f6e9e200']]);
      if(side<0){
        // Carry one muted crease through the band of light and under the
        // silver hook. Below the fork the lower strand owns the edge.
        lock('M-40 59 C-61 85 -78 137 -80 172 Q-80.1 188 -79.7 222 '+
          'C-73 205 -72 177 -67 151 Q-70 158 -71 162 Q-62 102 -40 59Z',
          [-45,64,-81,215],[[0,'#493b4600'],[.32,'#4b424e18'],[.59,'#463c4827'],
            [.8,'#433a4d24'],[1,'#594d5100']]);
        lock('M-42.5 64 C-69 97 -81.8 155 -80 222 C-78.5 153 -65 101 -42.5 64Z',
          [-47,67,-82,230],[[0,'#40374500'],[.26,'#43394752'],[.57,'#40384177'],
            [.86,'#3e374187'],[1,'#3b344100']]);
        lock('M-45 71 C-74 107 -80 164 -79 204 L-76 188 Q-73 198 -73 222 '+
          'Q-68 193 -64 188 Q-74 132 -45 71Z',
          [-50,72,-75,215],[[0,'#eae1dc00'],[.33,'#f0e6e60f'],[.48,'#eee3e131'],
            [.69,'#d9d0d379'],[.94,'#a398a362'],[1,'#ada2a600']]);
        lock('M-70 122 Q-80 162 -77.9 217 Q-76 194 -74.1 182 Q-74.9 187 -75.6 197 '+
          'C-74.6 165 -73.5 144 -70 122Z',
          [-71,124,-78,213],[[0,'#eadade00'],[.42,'#f6e8e436'],[.82,'#f4e6d91c'],[1,'#ede0da00']]);
      }else{
        lock('M-37 56 C-65 83 -81 141 -78 190 Q-77 161 -71 150 '+
          'Q-73 158 -72 163 C-70 118 -55 79 -37 56Z',[-44,59,-77,185],
          [[0,'#3e344300'],[.32,'#4b424e16'],[.65,'#473d4a2a'],[1,'#3d314200']]);
        lock('M-40 60 C-65 91 -84 153 -78 204 C-81 152 -64 94 -40 60Z',
          [-43,62,-79,199],[[0,'#40374500'],[.28,'#4339477b'],[.63,'#3a343f90'],[1,'#3a343f00']]);
      }
      lock('M-43 57 Q-66 85 -75 117 Q-72 110 -67 103 Q-68 105 -68 109 '+
        'Q-60 82 -43 57Z',[-45,60,-74,118],
        [[0,'#fff6f000'],[.36,'#fff7f539'],[.76,'#ece4e21a'],[1,'#f6eeeb00']]);
      if(side>0){
        // paintDomeLight mirrors the free side. The tie is asymmetric.
        g.setTransform(sx,0,0,sy,(CX-left)*sx,-top*sy);
        paintKnotReturn(g);
      }
      return atlas;
    }

    // Project the attachment of the loose short lock back into the
    // rear material using the two local UV tangents. A bounded correction
    // keeps the fold registered during a nod, without pulling the mesh
    // or tinting the tied side. The neutral pose has no extra shading.
    function forkLightShift(r,dx){
      if(r.yaw<.14||!r.head||!state.layerVisible['front hair']||
         state.layerVisible['side-tip-west']===false)return 0;
      const p=lowerBobPoint(r,capTuning.get('side-tip-west'),CX-122.4,211);
      const x=CX-80,y=214;
      const o=napeVertex(r,x,y),u=napeVertex(r,x+1,y),v=napeVertex(r,x,y+1);
      const uy=u[1]-o[1],vx=v[0]-o[0],vy=v[1]-o[1];
      const det=(u[0]-o[0])*vy-uy*vx;
      if(det<.001)return 0;
      const delta=((p[0]-o[0])*vy-(p[1]-o[1])*vx)/det-dx;
      // Only the reflected band moves. A full tracking offset pulls the
      // dark edge across several texels on a quick change of direction.
      return 1.53*Math.tanh(delta/9)*arSmoothstep((r.yaw-.14)/.43);
    }

    function domeLight(r,rect){
      const yaw=Math.abs(r.yaw);
      if(yaw<=.046||renderer?.domeInk===false)return null;
      const side=r.yaw>0?-1:1;
      const key='dome-ink'+side;
      let atlas=materialSheets.get(key);
      if(!atlas){
        atlas=paintDomeLight(rect,side);
        materialSheets.set(key,atlas);
      }
      const roll=arSmoothstep((-side*Math.sin(r.headRotation)+.036)/.50);
      const gain=arSmoothstep((yaw-.046)/.77)*(.64+.36*roll)*(side>0?.85:1);
      const dx=side*(1.75*(yaw-.6)+.70*roll);
      return {atlas,gain,dx:dx*rect[2]/bobRest[2],
        dy:(2.45*r.pitch+1.12*roll)*rect[3]/bobRest[3],
        shift:side<0?forkLightShift(r,dx):0};
    }

    // Canvas counterpart to the domeUV correction in the fragment shader.
    // Resample only the small moving area. Never read the output canvas or
    // move the coverage edge. Interpolate premultiplied pigment across it.
    function registeredFold(detail){
      const {atlas,shift}=detail;
      if(!shift)return atlas;
      let patch=materialSheets.get(atlas);
      if(!patch){
        const w=atlas.width,h=atlas.height;
        const sx=w/bobRest[2],sy=h/bobRest[3];
        const left=Math.floor(17*sx),top=Math.floor(56*sy);
        const width=Math.ceil(86*sx)-left,height=Math.ceil(236*sy)-top;
        const weights=new Float32Array(width);
        for(let i=0;i<width;i++){
          const u=(left+i+.5)/sx-127;
          weights[i]=sx*arSmoothstep((u+110)/26)*(1-arSmoothstep((u+75)/34));
        }
        const ctx=partCanvas(w,h).getContext('2d');
        ctx.drawImage(atlas,0,0);
        const src=ctx.getImageData(0,top,w,height).data;
        const dst=ctx.createImageData(width,height);
        patch={ctx,src,dst,weights,left,top,w,sy};
        materialSheets.set(atlas,patch);
      }
      if(patch.shift===shift)return patch.ctx.canvas;
      const {ctx,src,dst,weights,left,top,w,sy}=patch;
      for(let j=0;j<dst.height;j++){
        const y=25+(top+j+.5)/sy;
        const move=shift*arSmoothstep((y-81)/112)*(1-arSmoothstep((y-213)/48));
        for(let i=0;i<dst.width;i++){
          const x=i+left-move*weights[i],a=Math.floor(x),t=x-a;
          const k=4*(j*w+a),out=4*(j*dst.width+i);
          const h0=src[k+3]*(1-t),h1=src[k+7]*t,alpha=h0+h1;
          dst.data[out+3]=alpha;
          if(alpha>0)for(let c=0;c<3;c++)dst.data[out+c]=(src[k+c]*h0+src[k+4+c]*h1)/alpha;
        }
      }
      ctx.putImageData(dst,left,top);
      patch.shift=shift;
      return ctx.canvas;
    }

    // Canvas renders each textured triangle with an affine blit, so it
    // cannot interpolate WebGL's vertex colours. Sample the same diffuse
    // field on the shared dome UV and apply it once, before deformation.
    // This keeps the projected silhouette and the original alpha intact.
    function softwareDome(r,rect,source,detail){
      if(Math.abs(r.yaw)<=.046)return source;
      const [left,top,w,h]=rect;
      const key='canvas-dome',columns=64,rows=67;
      let tile=materialSheets.get(key);
      if(!tile){
        const field=partCanvas(columns,rows).getContext('2d');
        const plane=partCanvas(source.width,source.height).getContext('2d');
        tile={field,plane,ink:field.createImageData(columns,rows)};
        materialSheets.set(key,tile);
      }
      const {field,plane,ink}=tile;
      if(tile.pose!==r){
        for(let j=0;j<rows;j++){
          const y=top+h*(j+.5)/rows;
          for(let i=0;i<columns;i++){
            const u=left-CX+w*(i+.5)/columns;
            const luma=domeColour(r,u,y),k=4*(j*columns+i);
            // Source-atop retains the antialiased matte. A slight lift
            // offsets dark rounding in the two 8-bit compositing passes.
            const bright=luma>1,tone=bright?255:0;
            ink.data[k]=ink.data[k+1]=ink.data[k+2]=tone;
            ink.data[k+3]=Math.round(255*(bright?(luma-1)*2.1:(1-luma)*.95));
          }
        }
        field.putImageData(ink,0,0);tile.pose=r;
      }
      plane.globalCompositeOperation='copy';plane.drawImage(source,0,0);
      plane.globalCompositeOperation='source-atop';
      plane.drawImage(field.canvas,0,0,source.width,source.height);
      if(detail){
        plane.globalAlpha=detail.gain;
        plane.drawImage(registeredFold(detail),detail.dx*DENSITY,detail.dy*DENSITY);
        plane.globalAlpha=1;
      }
      return plane.canvas;
    }

    function softwareFold(source,detail){
      let plane=materialSheets.get(detail.atlas);
      if(!plane){
        plane=partCanvas(source.width,source.height).getContext('2d');
        materialSheets.set(detail.atlas,plane);
      }
      plane.globalCompositeOperation='copy';plane.drawImage(source,0,0);
      plane.globalCompositeOperation='source-atop';plane.globalAlpha=detail.gain;
      plane.drawImage(detail.atlas,detail.dx*DENSITY,detail.dy*DENSITY);
      plane.globalAlpha=1;
      return plane.canvas;
    }

    function renderNape(r,pass='all') {
      if (!state.layerVisible['back hair']) return;
      for(const [key,id] of rearLayers){
        if(!state.layerVisible[key])continue;
        // The loose point stays behind the short bob on a roll reversal.
        // The tied side emerges above the lining, underneath the beads.
        if(pass!=='all'&&rearPass(key)!==pass)continue;
        const group=groups.get(id);
        const dome=key==='rear-base'?r:null;
        renderer.surface(dome?'nape':id,groupSheet(group),dome?bobRest:group.rect,group.cols,group.rows,
          (x,y)=>rearLayerPoint(r,key,x,y),{aa:true,flow:group.flow,dome,
            domeDetail:dome&&domeLight(r,group.rect)});
      }
    }

    function drawNape(g,section) {
      g.save();
      g.translate(CX,0);
      const path=new Path2D('M0 34 C-60.8 34 -106.26 80.83 -111.49 145.13 '+
        'C-115.39 185.21 -99.92 215.87 -87.48 238.11 Q-77.44 251.05 -54.3 261.15 '+
        'C-37.1 271.04 -16.41 277.02 0 278 C47 275 90.63 250.19 101.38 218.38 '+
        'C115.7 183.74 114.2 151.23 108.55 125.21 C99.41 67.14 52.86 34 0 34Z');
      g.fillStyle=stops(g.createLinearGradient(0,42,0,262),[
        [0,'#d6d1d1'],[.38,'#c8c4c4'],[.57,'#aea9a9'],[.76,'#666166'],[.877,'#4a464e'],[1,'#615a62']
      ]);
      if(section==='rear-base'||section==='twin-base'){
        // The return curl and the tail knot meet behind the ear. Extend
        // the shaded underside into this joint even when the curl swings up.
        g.fill(path);
        // Continue the silver wash across the pole, turning under on a
        // single curved latitude. The middle is visible in the PSD and
        // whenever the front or face groups are disabled in the inspector.
        g.save();g.clip(path);
        g.fillStyle=stops(g.createRadialGradient(0,39,36,0,53,207),[
          [0,'#d5d0d0'],[.33,'#cdc9c9'],[.55,'#c6c2c2'],[.71,'#b6b2b3'],
          [.82,'#a4a1a2'],[.88,'#888488'],[.94,'#686469'],[1,'#504b53']]);
        g.fill(new Path2D('M-116 18 H116 L113 143 C112.1 205.5 72.2 247.7 0 248.3 '+
          'C-72.2 247.7 -112.1 205.5 -113 143Z'));
        // The convex cheek turns from silver into the dark underside.
        // The two continuous edges receive the same cool ambient light.
        for(const side of [-1,1]){
          g.save();g.scale(side,1);
          g.fillStyle=stops(g.createRadialGradient(113,165,2,113,165,44),[
            [0,'#ede8e14c'],[.45,'#ebe8eb24'],[1,'#dfdede00']]);
          g.fillRect(66,117,50,96);
          g.restore();
        }
        g.fillStyle=stops(g.createRadialGradient(1,245,9,1,246,78),[
          [0,'#473f4a'],[.57,'#635c665e'],[1,'#77707b00']]);
        g.fillRect(-80,165,162,130);
        g.restore();
        // The underside catches warm reflected light from the neck.
        // Keep the occluded centre dark and the tip just inside the ink.
        g.save();g.clip(path);
        g.fillStyle=stops(g.createRadialGradient(16,292,16,16,292,87),[
          [0,'#a482784d'],[.45,'#8e737533'],[.88,'#3c344510'],[1,'#38324100']]);
        g.fillRect(-114,194,228,89);
        g.restore();
        g.strokeStyle='#423e43';g.lineWidth=1.17;g.stroke(path);
        if(section==='twin-base'){g.restore();return;}
        g.save();g.globalCompositeOperation='destination-over';
        const knot=new Path2D('M81 164 Q113 162 111.3 194 C111.2 227 98.48 249 73.5 265.5 '+
          'Q58 270 45.4 266.81 Q73 218.2 81 164Z');
        g.fillStyle=stops(g.createLinearGradient(103,175,85,250),[
          [0,'#a49e9f'],[.54,'#635e60'],[1,'#48464a']]);
        g.fill(knot);g.stroke(knot);g.restore();
      }
      for(const s of [1,-1]){
        g.save();g.scale(s,1);
        const fill=(path,color,line,width=.85)=>{
          const p=new Path2D(path);g.fillStyle=color;g.fill(p);
          if(line){g.strokeStyle=line;g.lineWidth=width;g.stroke(p);}
        };
        // A long pale tuft hangs off the outside edge. The darker lock
        // next to it follows the head and meets the neck below the ear.
        if(section==='rear-mint'&&s===-1){
          fill('M-95 212 Q-91 241 -80.2 263.71 C-77.66 245.94 -83.4 225 -95 212Z',
            stops(g.createLinearGradient(-90,211,-80,265),[[0,'#74928500'],[.62,'#7eaa95c9'],[1,'#acd6b9']]));
          fill('M-83 229 C-65 252 -47 249 -43.55 274.2 Q-58 251 -83 229Z','#7695828d');
        }
        if(section===(s===1?'rear-west':'rear-east')){
          if(s===1){
            // Continue the dark reverse of the short locks underneath the
            // cheek. The two tips can separate without showing the stage.
            const lining=new Path2D('M-102 162 C-111.1 193 -111.8 222 -99 238.25 '+
              'Q-87.3 254.8 -65 256.75 C-48.3 253 -36 236 -31.7 219 '+
              'Q-43.6 173 -105 162Z');
            g.fillStyle=stops(g.createLinearGradient(-111,209,-70,247),[
              [0,'#8c8889'],[.29,'#767374'],[.68,'#666367'],[1,'#514c50']]);
            g.fill(lining);
            fill('M-101 201 Q-99 228 -77 242.84 C-92.2 228.11 -92.2 222 -101 201Z',
              stops(g.createLinearGradient(-98,206,-85,243),[[0,'#5b576000'],[.68,'#4d475584'],[1,'#524c5500']]));
          }
          const edge=new Path2D('M-110.9 163 C-110.54 204 -89.57 244 -80.53 263.51 Q-78.02 269.44 -81.42 272.91 '+
            'C-68.42 260 -79.51 231.22 -96.21 196.14Z');
          g.fillStyle=stops(g.createLinearGradient(-112,176,-74,265),[
            [0,'#bfbabb'],[.44,'#a7a2a4'],[.70,'#918c90'],[1,'#aba4a4']]);
          g.fill(edge);
          g.save();g.clip(edge);
          fill('M-106 197 C-99 217 -73.33 230 -76.4 266 Q-81.9 235 -106 197Z',
            stops(g.createLinearGradient(0,198,0,263),[
              [0,'#49425200'],[.62,'#45404e88'],[1,'#534f6000']]));
          fill('M-98 221 C-93 235 -77.95 256.2 -80.39 270.5 Q-80.73 258 -98 221Z',
            stops(g.createLinearGradient(-94,228,-80,267),[
              [0,'#d2d1cb00'],[.55,'#d7d1c75c'],[1,'#c8dbd736']]));
          g.restore();
          g.lineJoin='round';
          g.strokeStyle=stops(g.createLinearGradient(0,173,0,251),[
            [0,'#504c5100'],[.62,'#504c51'],[1,'#494550']]);
          g.lineWidth=.82;g.stroke(edge);
        }
        if(section===(s===1?'nape-lock-west':'nape-lock-east')){
          // Preserve the painted point and let the shaded fold rotate over
          // the lining. The thin reflected rim belongs to the moving lock.
          const contour=new Path2D('M-102 180 C-97 204 -75 218 -54 223.7 '+
            'C-44.26 235.68 -32.08 267.3 -42.38 282.88 C-38.76 263.81 -83.69 247.47 -94.87 208.73Z');
          g.fillStyle=stops(g.createLinearGradient(-75,216,-41,285),[
            [0,'#746e70'],[.30,'#58535b'],[.55,'#625e64'],[.82,'#766f71'],[1,'#58525c']]);
          g.fill(contour);
          g.save();g.clip(contour);
          fill('M-104 188 C-94 223 -62 247 -47.4 254.74 C-57 238 -61 216 -32 219 '+
            'C-25 245 -28 278 -40.11 288 Q-46.52 260 -64 249.2Z',
            stops(g.createLinearGradient(-76,220,-42,275),[
              [0,'#332f3880'],[.6,'#38364199'],[1,'#423e4580']]));
          fill('M-74 223 Q-34 241 -40.18 285.18 C-46.11 265.66 -53 248.11 -74 223Z',
            stops(g.createLinearGradient(-61,236,-39,277),[
              [0,'#302c3800'],[.47,'#302b39a8'],[.91,'#40394549'],[1,'#96888b22']]));
          fill('M-65.32 241.1 Q-43.06 258.11 -40.16 284.58 Q-47.97 260.07 -65.32 241.1Z',
            stops(g.createLinearGradient(-65,245,-40,284),[
              [0,'#dfc9b800'],[.62,'#c6b5a84a'],[1,'#dbc3b42c']]));
          fill('M-87 228 C-73 244 -45 251.5 -40.2 285.2 Q-48 261 -68 249 '+
            'Q-84 239 -87 228Z','#9689887d');
          fill('M-75 240.55 Q-54 250.4 -47.52 263.49 C-57.51 249.39 -71 247 -75 240.55Z','#38343d91');
          fill('M-53 231.1 C-31 255 -36.26 277.35 -42.51 282.9 Q-34 266.81 -53 231.1Z',
            stops(g.createLinearGradient(0,240,0,282),[[0,'#8aa49900'],[1,'#9bb5ab73']]));
          g.restore();
          g.strokeStyle=stops(g.createLinearGradient(0,206,0,272),[
            [0,'#38363a00'],[.57,'#443f46a1'],[1,'#39363af5']]);
          g.lineJoin='round';g.lineWidth=.69;g.stroke(contour);
        }
        if(section!=='rear-base'){g.restore();continue;}

        fill('M-107.4 131 C-112.19 169.3 -95.2 191.41 -86.91 190.45 C-96.88 148.57 -74 88 -41.57 58.58 '+
          'Q-100.95 92.34 -107.4 131Z',
          stops(g.createLinearGradient(-93,96,-92,195),[
            [0,'#e0dadb26'],[.57,'#d9d6d75f'],[1,'#d5cdca82']]));
        // A slender reflected crescent, broken before the shaded fold.
        fill('M-109.4 147 Q-99.23 91.77 -53.6 63.8 Q-96.28 98.56 -109.4 147Z',
          stops(g.createLinearGradient(0,70,0,159),[
            [0,'#e4dedc00'],[.45,'#f5efec55'],[1,'#e6dedd00']]));
        // One silver surface reaches the ear. The only darker turn of
        // this lock is the short fold below it, not a second crown.
        // Roll the silver colour under the ear. The light follows a
        // curved latitude and ends in short tapered marks in the lining.
        const bowl=new Path2D('M-110.3 145 C-109.24 190.33 -88.65 236.85 -33.12 248.8 '+
          'Q-21 251 -7 251.68 C-81.82 255.19 -108.87 210.66 -110.3 145Z');
        g.fillStyle=stops(g.createLinearGradient(-105,173,-65,246),[
          [0,'#aaa2a500'],[.31,'#9d96986d'],[.61,'#847f82'],[1,'#625d6400']]);
        g.fill(bowl);
        fill('M-106.1 177.8 C-93.12 215.51 -71.04 232.84 -48.7 233.13 '+
          'Q-29.56 234.39 -.01 221.62 Q-11.58 243.18 -29.21 251.18 C-71.46 249.92 -101.71 214.06 -106.1 177.8Z',
          stops(g.createLinearGradient(-97,189,-56,254),[
            [0,'#91888c00'],[.32,'#867f84ab'],[.59,'#746e74'],[.79,'#59535b96'],[1,'#514c5400']]));
        fill('M-99.01 176.37 C-90.38 210.61 -64.58 230.1 -48.74 232.21 '+
          'C-77.38 226.22 -92.29 212.45 -99.01 176.37Z',
          stops(g.createLinearGradient(-99,190,-57,230),[
            [0,'#e9e3db00'],[.55,'#e0d8d335'],[1,'#e5dfde00']]));
        fill('M-91 216.1 Q-81 233.86 -56.9 243.78 Q-84 235.68 -91 216.1Z',
          stops(g.createLinearGradient(-90,220,-56,244),[
            [0,'#d3c8c400'],[.49,'#c8bcb332'],[1,'#cbc4c200']]));
        fill('M-98.25 203.46 C-93.76 231.88 -61.6 242 -43.22 262.83 Q-63.73 235.88 -75.65 233.38 '+
          'Q-92.15 222.64 -98.25 203.46Z','#413d472e');
        fill('M-42.25 181.47 C-54.1 197.09 -50.17 216.13 -49.48 232.15 '+
          'Q-49.67 237.83 -33.66 248.22 Q-46.11 218.64 -42.25 181.47Z',
          stops(g.createLinearGradient(-48,196,-43,247),[
            [0,'#514d5300'],[.52,'#514d535e'],[1,'#524d5400']]));
        fill('M-51 173 Q-61.32 195.89 -47.25 216.37 Q-49.51 225.41 -49.48 232.15 '+
          'C-70.23 217.88 -65.68 198.22 -51 173Z',
          stops(g.createLinearGradient(0,179,0,230),[[0,'#a9a4a500'],[1,'#9d9999']]));
        fill('M-18.2 41.4 Q-87 73.66 -101.93 155.17 Q-84.71 80.41 -18.2 41.4Z','#b6b0b0');
        // Fade the line into the hair above the ear. The underside
        // keeps its short inked return without a full-height seam.
        g.strokeStyle=stops(g.createLinearGradient(0,180,0,225),[
          [0,'#655d6300'],[.73,'#5751549f'],[1,'#494346db']]);
        g.lineWidth=.73;
        g.stroke(new Path2D('M-45.4 129.4 C-44.28 159.25 -79.09 193.56 -47.25 216.37'));
        g.restore();
      }
      g.restore();
    }

    // The knot is tied just behind the upper ear. Keep its position in
    // the same skull coordinates as the helix. Opening the visible side
    // carries the knot and the nape together. Only the free coil swings.
    function hairGather(r){
      if(r.gather)return r.gather;
      const {s}=r.skull??=skullAxes(r);
      const near=Math.max(0,-r.yaw),far=Math.max(0,r.yaw);
      const open=arSmoothstep(near);
      const ear=earLocal(r,1,CX+78.8,214);
      // The insertion is further back on the cranium than the ear.
      // The depth difference grows as this side comes into view.
      const advance=ear[0]-(CX+78.8)-s*(11.15+4.63*near);
      const ax=470+(advance+1.91)*open+76.1*(r.cosYaw-1)*far+14.25*far*far-6.2*r.sinYaw*far-2.8*r.dz;
      const ay=254+3*r.dz+6*r.pitch+3*r.yaw*r.pitch-13.97*far*far
        +open*(.58*(ear[1]-214)-6.38);
      return r.gather={ax,ay,open,advance};
    }

    // The returning silver strand lies on the outward face of the
    // first coil. The cropped root is hidden under the smooth bob. Its
    // thin end keeps an independent tangent even when the knot is still.
    function returnCurlVertex(r,x,y) {
      const {ax,ay,open}=hairGather(r);
      const recede=arSmoothstep(Math.max(0,r.yaw));
      const t=arSmoothstep((y-225)/65);
      const flex=layerMotion('curl-east')*Math.tanh((phys.sideLAngle-phys.backAngle)/22);
      const a=-.081+.208*open-.36*recede+.102*flex;
      const u=(x-461)*(.85-.17*recede);
      const v=(y-262)*(.86-.13*recede);
      const dx=u*Math.cos(a)-v*Math.sin(a);
      const dy=u*Math.sin(a)+v*Math.cos(a);
      const reach=13.8+14.64*open-15*recede;
      const buried=1-arSmoothstep((y-241)/36);
      const visible=arSmoothstep((y-246)/11)*(1-arSmoothstep((x-465)/11));
      // Slip the cut root beneath the inside of the knot. Do not move the
      // exposed silver tip or pull the outside edge of the coil with it.
      const seat=arSmoothstep((-r.yaw-.14)/.4)
        *(1-arSmoothstep((y-252)/19))*(1-arSmoothstep((x-CX-56)/20));
      return r.head(ax+reach+dx+3.7*t*flex-(6+8.6*open)*buried+3.1*seat,
        ay+.45+dy-38*recede-9.2*buried+2.75*seat,
        1.034+.078*open,visible);
    }

    // Pin the upper tangent to the shell, the lower one to the binding.
    // The point is outside the knot and can clear the glass bead.
    function gatherVertex(r,x,y){
      const {ax,ay,open}=hairGather(r);
      const u=x-CX,root=arSmoothstep((y-91)/154);
      const far=arSmoothstep(Math.max(0,r.yaw));
      const tip=arSmoothstep((y-178)/82);
      const lag=looseEnd('rear-gather')*tip;
      const carry=(ax-470)*root;
      const returnSide=1-arSmoothstep((u-78)/44);
      const tuck=arSmoothstep((u-75)/44);
      const bend=open*(-7+17.4*root-5.2*returnSide*tip)
        -tuck*(4.25+4.3*open)*(1-.77*tip);
      const offset=(ay-254)*root+open*(1.5*root-4.72)-24*far;
      // Follow the inner hook into the knot, tapering to zero on both
      // sides of the fold. Its outer silhouette stays on the sphere.
      const sweep=arSmoothstep((-r.yaw-.13)/.62)*(1-arSmoothstep((u-83)/18));
      const turnIn=1.15*arSmoothstep((y-207)/13)
        -6.03*arSmoothstep((y-217)/17)+4.88*arSmoothstep((y-240)/13);
      return r.head(x+carry+bend-21*far-lag+sweep*turnIn,
        y+offset+.28*lag-.14*open*(u-108),1-.038*open*tip,
        arSmoothstep((y-90)/70));
    }

    function renderOrnament(r,deferBeads=false) {
      const rootX = 461, rootY = 262;
      const {ax,ay,open}=hairGather(r);
      const [ox,oy] = r.head(ax,ay);
      const base = r.headRotation;
      const k = r.headScale*(1+r.lean.backHairScaleDelta*.42);
      const sx = k*(1-.052*r.yaw);
      const chain = [
        base*.76 + RAD*(phys.rootAngle*.82*layerMotion('tail-root') + r.lean.ptSwingDeg),
        base*.52 + RAD*(phys.midAngle*.87*layerMotion('tail-mid') + r.lean.ptSwingDeg*.56),
        base*.31 + RAD*(phys.tipAngle*.9*layerMotion('tail-low') + r.lean.ptSwingDeg*.23)
      ];
      // Integrate a continuous tangent, limiting curvature so the inside
      // radius is always wider than the strand, even on a 2x impulse.
      const rows = 80;
      const rowHeight = layerMeta.ponytail_left.h / rows;
      const maxDelta = .69*rowHeight*k/(55*sx);
      const samples = [];
      for (let i=0; i<=rows; i++) {
        const v = i*rowHeight + layerMeta.ponytail_left.y-rootY;
        const t = mix(chain[0],chain[1],arSmoothstep((v-18)/89)) +
                  (chain[2]-chain[1])*arSmoothstep((v-100)/88);
        const prev = samples[i-1];
        const a = i ? arClamp(t,prev.a-maxDelta,prev.a+maxDelta) : t;
        const c = Math.cos(a), s = Math.sin(a);
        samples.push({
          a,c,s,
          x: i ? prev.x-(prev.s+s)*.5*rowHeight*k : ox-s*v*k,
          y: i ? prev.y+(prev.c+c)*.5*rowHeight*k : oy+c*v*k
        });
      }
      // The three curls twist around the continuous centreline. The
      // change of radius vanishes above each turn, keeping the mint
      // ribbon attached while the loop and its tip settle separately.
      const twist=Math.tanh((phys.rootAngle-phys.midAngle)/14);
      const lag=Math.tanh((phys.midAngle-phys.tipAngle)/14);
      const tail=(x,y)=>{
        const v=y-layerMeta.ponytail_left.y;
        const i=arClamp(v/rowHeight,0,rows);
        const a=samples[Math.floor(i)],b=samples[Math.ceil(i)],u=i-Math.floor(i);
        const upper=Math.exp(-(((v-57)/25)**2))*arSmoothstep((v-15)/29);
        const mid=Math.exp(-(((v-118)/23)**2));
        const low=arSmoothstep((v-137)/34),free=arSmoothstep((v-170)/39);
        const turn=.043*twist*upper*layerMotion('tail-upper')+.055*lag*mid-.042*lag*low;
        // Pinch the bound hair above the flare. Apply the taper to
        // shared UVs on both faces of the first turn and its mint lining.
        const bound=1-arSmoothstep((v-9)/49);
        const dx=(x-rootX)*sx*(1+turn)* (1-bound*(.319+.039*open))
          +free*5*layerMotion('tail-end')*Math.tanh((phys.tipAngle-r.tailEnd)/14);
        const bounce=(phys.ptBounceY+r.breath*.55)*arSmoothstep((y-rootY)/175)
          +1.42*(twist*upper-lag*mid+.52*low*lag);
        return [mix(a.x+dx*a.c,b.x+dx*b.c,u),
                mix(a.y+dx*a.s,b.y+dx*b.s,u)+bounce,1-.026*r.yaw];
      };
      r.tailPoint=tail;
      // The front and back ribbon tails straddle the bound ponytail.
      const angle=base*(1-.28*r.yaw*r.yaw)+(phys.cherryAngle+r.lean.ptSwingDeg*.40)*RAD;
      const ornament=(x,y,tilt=0)=>{
        const theta=angle+tilt;
        const u=(x-rootX)*sx,v=(y-rootY)*k;
        return [ox+u*Math.cos(theta)-v*Math.sin(theta),oy+u*Math.sin(theta)+v*Math.cos(theta)];
      };
      const ribbon=i=>{
        const swing=i?r.ribbonB:r.ribbonA;
        renderDetailGroup('bow-'+i,(x,y)=>{
          const t=arSmoothstep((y-269)/(i?32:40));
          return ornament(x+Math.tanh((swing-phys.cherryAngle)/12)*(i?4.5:6.6)*t
            *layerMotion('bow-'+i+'-silk'),y);
        },{aa:true});
      };
      ribbon(1);
      drawSpiral(r,tail,twist,lag);
      if(!state.layerVisible.cherry_ornament)return;
      ribbon(0);
      const drawBeads=()=>{
        const beadScale=1-.227*open;
        const bead=(x,y,a)=>ornament(rootX+(x-rootX)*beadScale,rootY+(y-rootY)*beadScale-6.3*open,a);
        for(let i=0;i<2;i++){
          const id='bead-'+i;
          const twist=(i?.046:-.075)*Math.tanh((phys.cherryAngle-r.ribbonA)/11)*layerMotion(id+'-body');
          renderDetailGroup(id,(x,y)=>bead(x,y,twist),{mask:4,aa:true});
          renderDetailGroup(id+'-spec',(x,y)=>bead(x-1.7*r.yaw+Math.sin(base)*2,
            y+.84*r.pitch+.22*phys.ptBounceY,twist),{mask:4,aa:true});
          if(!renderer.gl&&state.layerVisible[id+'-body']){
            const [x,y,w,h]=groups.get(id).rect;
            const [cx,cy]=bead(x+w/2,y+h/2,twist);
            const path=new Path2D();
            path.rect(-2048,-2048,4096,4096);
            const rx=(i?15.5:15.1)*sx*beadScale,ry=(i?16.4:15.5)*k*beadScale,turn=angle+twist-.37;
            path.moveTo(cx+rx*Math.cos(turn),cy+rx*Math.sin(turn));
            path.ellipse(cx,cy,rx,ry,turn,0,2*Math.PI);
            renderer.beadClip.push(path);
          }
        }
      };
      if(deferBeads)return drawBeads;
      drawBeads();
    }

    function drawBobDepth(r,temple,pass){
      // Isolate the original opaque locks on either side. Padded triangles
      // in Canvas can otherwise bleed through hidden seams and change the
      // antialiasing of the other side when a single layer is edited.
      if(renderer.gl||!temple){
        renderTemple(r,temple,pass);
      }else{
        // The fringe receivers are empty until the facial pass. Reuse the
        // same pixels for each side, retaining the stage's sample centres.
        const dest=renderer.g,buf=renderer.receivers;
        const {width,height}=dest.canvas;
        dest.save();
        buf.save();
        try{
          renderer.g=buf;
          dest.resetTransform();
          buf.imageSmoothingQuality=dest.imageSmoothingQuality;
          for(const side of [-1,1]){
            drawCrownSections(r,null,pass,side);
            dest.drawImage(buf.canvas,0,0);
            buf.save();buf.resetTransform();buf.clearRect(0,0,width,height);buf.restore();
          }
        }finally{
          renderer.g=dest;
          buf.restore();dest.restore();
        }
      }
    }

    function drawOuterBob(r,temple){
      renderNape(r,'tips');
      drawBobDepth(r,temple,'below');
      renderNape(r,'shell');
      drawBobDepth(r,temple,'rim');
    }

    function drawAvatar(r,blink,mouth,gazeX,gazeY) {
      // The inspector can change gains while the same pose is held.
      r.lockPaths=null;
      // Re-rendering a held frame can change the viseme. Do not reuse
      // the old jaw or neck shadow after changing only the mouth.
      if(r.jaw!==mouth){r.jaw=mouth;r.jawLine=null;}
      const f = faceAnchors(r);
      if(renderer.bobView==='dome'){
        renderNape(r,'shell');
        state.rig=r;
        state.anchors=f;
        return;
      }
      if(renderer.bobView==='fringe'||renderer.bobView==='locks'){
        renderFringe(r);
        state.rig=r;
        state.anchors=f;
        return;
      }
      const temple=prepareTemplePose(r);
      // The back of the far lock must never slide through a gap
      // between the eye and its temple, or reappear over the neck.
      // The close-up inspector remains a view of the original bob.
      const long=state.hairStyle==='long'&&!renderer.bobView;
      const twin=state.hairStyle==='twin'&&!renderer.bobView;
      if(!renderer.bobView){
        if(state.hat)drawHatBack(r);
        else if(state.catEars)drawEars(r,blink);
      }
      if(long)drawLongBack(r);
      else if(twin){
        drawTwinFalls(r);
        drawTwinBack(r);
      }else drawOuterBob(r,temple);
      if(renderer.bobView){
        renderRearGather(r,null);
        if(temple)renderTemple(r,{shadow:null},'front');
        state.rig=r;
        state.anchors=f;
        return;
      }
      const cast=long||twin?null:shadeRearHair(r);
      renderBody(r);
      if(twin)drawTwinTies(r);
      else if(!long){
        const drawBeads=renderOrnament(r,true);
        renderDetailGroup('curl-lock',(x,y)=>returnCurlVertex(r,x,y),{aa:true});
        renderRearGather(r,cast);
        drawBeads?.();
      }
      renderFace(r,f,blink,mouth,gazeX,gazeY);
      if(state.eyewear)drawEyewear(r,f);
      if(long){
        // The swept side locks cover only the outward ends of the bangs.
        // The forehead and centre fringe retain the short cut's motion.
        renderFringe(r);
        drawLongFront(r,temple);
      }else{
        renderTemple(r,temple,'front');
        renderDetailGroup('side-mint',(x,y)=>sideColourPoint(r,x,y),{clip:8,aa:true});
        renderFringe(r);
      }
      if(!state.hat)renderDetailGroup('ahoge',(x,y)=>ahogePoint(r,x,y),{aa:true});
      if(long)drawHairRibbon(r);
      if(state.starPin)drawStarPin(r);
      if(state.hat)drawHatFront(r);
      if (state.translucentBrows && state.layerVisible['front hair']) {
        liveSurface('brows',[269,121,232,88],r.head,g => drawBrows(g,...f.brows,true));
      }
      if (state.singMic > 0.005 && !renderer.bobView && !state.exporting && typeof drawSingMic === 'function') {
        drawSingMic(r, f, state.singMic);
      }
      if (state.showPivots || state.showMesh) inspectRig(r,f);
      state.rig = r;
      state.anchors = f;
    }

    function inspectRig(r, f) {
      const rect = [0,-88,768,888];
      const identity = (x,y) => [x,y];
      liveSurface('inspector',rect,identity,g => {
        if (state.showMesh) {
          g.lineWidth = .52;
          for (const [key,tint] of [
            ['torso_core','#118678ae'],['arm_left','#0e749aaa'],['arm_right','#0e749aaa'],
            ['ponytail_left','#b35447aa'],['nape','#176dada6'],['front hair','#71558785'],['face','#208977c8'],
            ...crownSections.map((p,i)=>[p.key,i%2?'#61859a85':'#8e456685']),
            ...fringeLocks.map((part,i)=>[part.key,['#117574ca','#625397cf','#bd4a71cf','#d57436cc','#186db5cf'][i]])
          ]) {
            if (!renderer.drawn.includes(key)) continue;
            const {vertices:v,cols,rows} = renderer.cache.get(key);
            const stride = cols+1;
            const gap = renderer.gl ? 4 : 2;
            g.strokeStyle = tint;
            g.beginPath();
            for (let j=0;j<=rows;j+=gap) {
              const base = j*stride;
              g.moveTo(v[base*6],v[base*6+1]);
              for(let n=1;n<=cols;n++) g.lineTo(v[(base+n)*6],v[(base+n)*6+1]);
            }
            for(let i=0;i<=cols;i+=gap) {
              g.moveTo(v[i*6],v[i*6+1]);
              for(let n=1;n<=rows;n++) g.lineTo(v[(i+n*stride)*6],v[(i+n*stride)*6+1]);
            }
            g.stroke();
          }
        }
        if (state.showPivots) {
          const point = (p,color) => {
            g.fillStyle = color;
            g.strokeStyle = '#fff';
            g.lineWidth = 1.18;
            g.beginPath();
            g.arc(p[0],p[1],3.6,0,Math.PI*2);
            g.fill();
            g.stroke();
          };
          const waist = projectTorso(r,CX,627);
          const chest = projectTorso(r,CX,348);
          const neck = r.head(CX,PIVOT_Y);
          const face = r.head(...f.nose);
          const arms = [projectTorso(r,286,354),projectTorso(r,487,354)];
          const eyes = [r.head(340.2+f.a.x,205.2+f.a.y),r.head(429.3+f.b.x,205.2+f.b.y)];
          const chain = list => {
            g.beginPath();
            for(const pt of list) g.lineTo(pt[0],pt[1]);
            g.lineWidth = 1.44;
            g.strokeStyle='#1e7158';
            g.stroke();
          };
          chain([waist,chest,neck,face]);
          chain([arms[0],chest,arms[1]]);
          chain([eyes[0],face,eyes[1]]);
          for(const pt of [waist,chest,neck,...arms]) point(pt,'#148366');
          for(const pt of [face,...eyes,r.head(...f.chin)]) point(pt,'#db4160');
          if(state.layerVisible[fringe.source]) {
            const {x,y}=layerMeta[fringe.source];
            for (const part of fringeLocks) {
              if (state.layerVisible[part.key]===false) continue;
              const root=fringePoint(r,part,x+part.root[0],y+part.root[1]);
              const tip=fringePoint(r,part,x+part.tip[0],y+part.tip[1]);
              point(root,'#3455a8');
              point(tip,'#bd3972');
            }
          }
        }
      },0,2);
    }
