    // Facial geometry lives in the rig's 768-unit coordinates. Positive local
    // x points towards the nose for either eye. Lighting stays in screen space.
    function mix(a, b, weight) {
      return a + (b - a) * weight;
    }

    function stops(gradient, entries) {
      for (const [position, color] of entries) gradient.addColorStop(position, color);
      return gradient;
    }

    function cubic(g, a, b, c, d) {
      g.bezierCurveTo(b.x, b.y, c.x, c.y, d.x, d.y);
    }

    function along(curve, t) {
      const [a, b, c, d] = curve;
      const u = 1 - t;
      return {
        x: u*u*u*a.x + 3*u*u*t*b.x + 3*u*t*t*c.x + t*t*t*d.x,
        y: u*u*u*a.y + 3*u*u*t*b.y + 3*u*t*t*c.y + t*t*t*d.y
      };
    }

    function lidGeometry(amount, smile, glare, curvature=0) {
      const open = arClamp(amount, 0, 1);
      const wide = Math.max(0, amount - 1);
      const s = 10.2 - 5.15 * smile;
      const firm = glare * open;
      // Approximate the painted layer's measured inner and outer edges.
      // As the lid closes, both boundaries converge on the same Bezier.
      const outer = {x: mix(-23.6, -20.7, open), y: mix(s + 1.25, -.5, open) - .78 * firm};
      const inner = {x: mix(21.6, 20.7, open), y: mix(s + .51, -5.6, open) + 5.8 * firm};
      const upper = [outer,
        {x: mix(-10, -9.48, open), y: mix(s + .6, -12.35, open) - wide * 16 - firm * 2.2},
        {x: mix(10.5, 2.02, open), y: mix(s - 1.8, -17.13, open) - wide * 16 + firm * 8.6}, inner];
      const lower = [outer,
        {x: mix(-10, -19.67, open), y: mix(s + .6, 21.55, open) - smile * open * 4.6 + wide * 3.5},
        {x: mix(10.5, 28.41, open), y: mix(s - 1.8, 20.38, open) - smile * open * 3.3 + wide * 4.5}, inner];
      const peak = { x: mix(-3, 1.35, open), y: mix(s - 5.71, -19.88, open) - wide * 11.2 + firm * 3.1 };
      const wing = { x: mix(-26.7, -32.1, open), y: mix(s - 1.7, -.03, open) - .88 * firm };
      const crestLeft = [wing,
        {x: -25, y: mix(s + .52, -3.8, open) - firm * 1.6},
        {x: -14.6, y: peak.y + mix(.34, -.1, open) - 3.25 * firm}, peak];
      const crestRight = [peak,
        {x: 10.1, y: peak.y + .18 + 3.1 * firm},
        {x: mix(20.25, 18.2, open), y: mix(s - 4.67, -15.28, open) - wide * 9.6 + 6.9 * firm},
        {x: inner.x + 1.1 * open, y: inner.y + .16}];
      // Both contours use the same corner objects. A shallow arc about
      // the eye centre keeps the inner corner open in three-quarter view.
      if(curvature){
        for(const a of new Set([...upper,...lower,...crestLeft,...crestRight])){
          const radius=arClamp(a.x/24,-1.23,1.15);
          a.x+=curvature*2.42*(radius*radius-.36);
          a.y+=curvature*(1.68*radius*radius-.71)*(.52+.48*open);
        }
      }
      return {open, upper, lower, crestLeft, crestRight, outer, inner};
    }

    function eyeAperture(g, lid) {
      const [a, b, c, d] = lid.lower;
      g.beginPath();
      g.moveTo(a.x, a.y);
      cubic(g, ...lid.upper);
      cubic(g, d, c, b, a);
      g.closePath();
    }

    function sparkle(g, x, y, r, alpha) {
      g.save();
      g.translate(x, y);
      g.globalAlpha *= alpha;
      g.fillStyle = '#f5fffd';
      g.beginPath();
      g.moveTo(0, -r);
      for (let i = 0; i < 4; i++) {
        g.quadraticCurveTo(.16 * r, -.16 * r, r, 0);
        g.rotate(Math.PI / 2);
      }
      g.fill();
      g.restore();
    }

    // The pupil rotates on the anterior sphere, slightly in front of the
    // iris. A common gaze direction gives a foreshortened ellipse on the
    // far side. The glint is referenced to the camera, not to the pupil.
    function irisPose(dir,gazeX,gazeY,basis) {
      const length=Math.max(1,Math.hypot(gazeX,gazeY));
      const x=gazeX/length,y=gazeY/length,far=basis?.far||0;
      const yaw=basis?.yaw||0;
      const angle=x*.412+yaw*.1;
      const pitch=y*.31-(basis?.pitch||0)*.092;
      // Use the same gaze in both sockets. The far eyelids foreshorten
      // more than the iris, especially when looking toward the nose.
      const near=Math.max(0,yaw*dir);
      const focus=2.85+.86*far-1.11*near;
      return {
        x:focus+5.45*dir*x*(1-.13*far),y:-.12+3.85*y+phys.hlBounceY*.16,
        width:(basis?.iris||1)*Math.cos(angle),height:Math.cos(pitch),
        pupilWidth:1-.046*x*x+.126*far,pupilHeight:1-.037*y*y-.042*far,
        pupilX:.62*x-.36*dir*far,pupilY:.54*y,tilt:-angle*pitch*.63
      };
    }

    // Measure the open slit at the pupil and at the key light separately.
    // Both cubics run from the outer corner inwards. Inverting their x
    // coordinates keeps the light on the surface even off the eye axis.
    function lidHeightAt(curve,x){
      let lo=0,hi=1;
      for(let i=0;i<12;i++){
        const t=(lo+hi)*.5;
        if(along(curve,t).x<x)lo=t;else hi=t;
      }
      return along(curve,(lo+hi)*.5).y;
    }

    function irisWindow(model,lid,gazeY){
      const follow=1-arSmoothstep((lid.open-.264)/.65);
      if(follow<=0)return;
      const upper=lidHeightAt(lid.upper,model.x),lower=lidHeightAt(lid.lower,model.x);
      // The lower lid rises with the cheek. Keep the dark pupil visible
      // inside the opening while the pale lower crescent gets covered.
      const mid=mix(upper,lower,.452)+gazeY*Math.min(2.36,(lower-upper)*.214);
      const wanted=mix(model.y,mid,.97*follow);
      // Bound upward gaze only while the iris is tucked into the lid.
      // Return to the unmodified, full-open trajectory before a wide eye.
      const floor=mix(upper,lower,.135)-model.pupilY;
      const catchUp=1-arSmoothstep((lid.open-.55)/.36);
      model.y=wanted+catchUp*Math.max(0,floor-wanted);
      model.pupilHeight*=1-.099*follow;
      model.pupilWidth*=1+.015*follow;
    }

    function glintWindow(g,plate,lid,model,dir,r,dx,dy,roll){
      const follow=1-arSmoothstep((lid.open-.46)/.47);
      if(follow<=0){g.drawImage(plate,-r+dx,-r+dy,2*r,2*r);return;}
      // Retain the artist's normal, small satellite and lower reflection.
      // Only the part of the key light that still faces the camera moves
      // down with the iris. Its height tapers as it meets the top lash.
      const tilt=model.tilt,c=Math.cos(tilt),s=Math.sin(tilt);
      const a=Math.cos(roll),b=Math.sin(roll);
      const u=.632*r+dx,v=-.245*r+dy;
      const nx=dir*(model.width*c*a-model.height*s*b);
      const ny=dir*(-model.width*c*b-model.height*s*a);
      const mx=model.width*s*a+model.height*c*b;
      const my=-model.width*s*b+model.height*c*a;
      const x=model.x+u*nx+v*ny;
      const upper=lidHeightAt(lid.upper,x),lower=lidHeightAt(lid.lower,x);
      const h=Math.max(0,lower-upper);
      const aim=mix(upper,lower,.313);
      const target=(aim-model.y-mx*u)/Math.max(my,.42);
      const shift=follow*arClamp(target-v,0,7.8);
      const height=1-follow*(1-arClamp(.206+.074*h,.28,.93));
      g.globalAlpha*=arSmoothstep((lid.open-.058)/.211);
      g.translate(u,v+shift);
      g.scale(1-.144*follow,height);
      g.drawImage(plate,-r+dx-u,-r+dy-v,2*r,2*r);
    }

    // A broad window, its small adjoining lobe and a second round
    // reflection low in the iris. Both eyes see the same light source.
    // Work in the unmirrored iris frame so the pair stays on camera
    // left through turns. The aperture and the iris clip both apply.
    function pleadingLight(g,r,dx,dy,lid,strength){
      g.save();
      g.globalAlpha*=strength*arSmoothstep((lid.open-.08)/.34);
      g.translate(dx*.58,dy*.53+.56+3.4*(1-arSmoothstep((lid.open-.31)/.55)));
      g.scale(r/16,r/16);
      g.fillStyle='#fffefd';
      g.beginPath();
      g.moveTo(-7.8,-5.6);
      g.bezierCurveTo(-10.5,-10.7,-4.8,-12.1,1.2,-11.6);
      g.bezierCurveTo(7.4,-11.3,8.1,-8.4,4.3,-5.8);
      g.quadraticCurveTo(1.8,-4,-2.5,-4.1);
      g.bezierCurveTo(-3.4,1.4,-10.3,.27,-9.5,-3);
      g.quadraticCurveTo(-9.4,-4.6,-7.8,-5.6);
      g.fill();
      g.beginPath();
      g.ellipse(-4.3,7.25,4.96,3.95,.38,0,2*Math.PI);
      g.fill();
      g.globalAlpha*=.92;
      g.beginPath();
      g.ellipse(9.1,2.42,1.54,2.93,.21,0,2*Math.PI);
      g.fill();g.restore();
    }

    function drawIris(g, side, dir, lid, gazeX, gazeY, basis) {
      const p = state.p;
      const iris=state.layerVisible['irides-'+side];
      const pupil=state.layerVisible['pupil-'+side];
      const glints=state.layerVisible['catchlight-'+side];
      if(!iris&&!pupil&&!glints)return;
      const model=irisPose(dir,gazeX,gazeY,basis);
      irisWindow(model,lid,gazeY);
      const r = 16.16 * phys.irisScale;
      const pleading=p.ParamPleading;
      g.save();
      g.translate(model.x,model.y);
      g.rotate(dir*model.tilt);
      g.scale(dir*model.width,model.height);
      g.beginPath();
      g.ellipse(0, 0, r * .957, r, 0, 0, Math.PI * 2);
      g.clip();
      // The original two catchlights move over the painted iris, clipped
      // by the same aperture as the pupil when the eyelid comes down.
      if(iris)g.drawImage(groupSheet('iris-'+side),-r,-r,2*r,2*r);
      if(pupil){
        g.save();
        g.translate(model.pupilX,model.pupilY);
        g.scale(model.pupilWidth,model.pupilHeight);
        g.drawImage(groupSheet('pupil-'+side),-r,-r,2*r,2*r);
        g.restore();
      }
      if(iris){
        g.fillStyle = stops(g.createLinearGradient(0, -r, 0, r), [
          [.32, 'rgba(164,170,176,0)'], [.68, 'rgba(220,222,216,.12)'], [1, 'rgba(232,229,219,.36)']
        ]);
        g.fillRect(-r, -r, 2*r, 2*r);
        if(pleading>.001){
          // The large white spots need a quiet graphite ground. Let the
          // lower crescent and original pupil show through the wash.
          g.save();
          g.globalAlpha*=pleading;
          g.fillStyle=stops(g.createLinearGradient(0,-r,0,r),[
            [0,'#1e1d22d0'],[.46,'#353438f3'],[.77,'#78787bed'],[1,'#bab9bc8c']]);
          g.fillRect(-r,-r,2*r,2*r);
          g.fillStyle='#e1e0dd91';
          g.beginPath();g.ellipse(1.8,12,8.5,2.75,-.09,0,2*Math.PI);g.fill();
          g.strokeStyle='#393638da';g.lineWidth=1.06;
          g.beginPath();g.ellipse(0,0,r*.913,r*.952,0,0,Math.PI*2);g.stroke();
          g.restore();
        }
      }
      if(glints){
        const drift=layerMotion('catchlight-'+side);
        const yaw=basis?.yaw??p.ParamAngleX/30,pitch=basis?.pitch??p.ParamAngleY/30;
        const dx=(-.98*gazeX-1.37*yaw)*drift;
        const dy=(phys.hlBounceY*.44-.68*gazeY-.89*pitch)*drift;
        g.save();
        const roll=-.78*(basis?.roll||0)*drift;
        g.rotate(roll);
        g.globalAlpha*=arClamp(1-(.25*(basis?.far||0)+.1*Math.max(0,-pitch))*drift,.42,1);
        if(pleading<.999){
          g.save();g.globalAlpha*=1-pleading;
          glintWindow(g,groupSheet('glint-'+side),lid,model,dir,r,dx,dy,roll);
          g.restore();
        }
        if(pleading>.001)pleadingLight(g,r,dx,dy,lid,pleading);
        g.restore();
      }
      if (iris && p.ParamShade > .001) {
        g.save();
        g.globalAlpha *= p.ParamShade;
        g.fillStyle = stops(g.createLinearGradient(0, -r, 0, r), [
          [0, '#201e26'], [.30, '#36313d'], [.64, '#aba7b2'], [.94, '#ded9df']
        ]);
        g.fillRect(-r, -r, r*2, r*2);
        g.restore();
      }
      if (glints && p.ParamTears > .001) {
        sparkle(g, 5.8, 4.6, 1.8, .86 * p.ParamTears);
        sparkle(g, -5.9, 8.1, 1.15, .78 * p.ParamTears);
      }
      if (glints && p.ParamSparkle > .001) {
        const shine = p.ParamSparkle;
        const pulse = .5 + .5 * Math.sin(state.frameTime * .005);
        sparkle(g, -4.5, -3.8 + phys.hlBounceY * .36, 4.2 + 1.5 * pulse, shine);
        sparkle(g, 6.2, 6.2, 2.4 - .6 * pulse, shine);
      }
      g.restore();
    }

    function drawLidFold(g,lid,basis) {
      const {open,crestLeft}=lid;
      const far=basis?.far||0;
      const tilt=basis?.pitch||0;
      g.save();
      g.translate(-.68*far,1.14*far+.73*tilt);
      g.scale(1-.11*far,1);
      // Anchor the crease to the orbital rim. The crease lags slightly
      // behind the closed eyelid, particularly in a downward glance.
      g.strokeStyle = stops(g.createLinearGradient(-20, 0, 21, 0), [
        [0, 'rgba(116,60,63,0)'], [.45, 'rgba(117,72,76,.64)'], [1, 'rgba(138,74,82,0)']
      ]);
      g.lineWidth = .57+.16*open;
      const fold = crestLeft[3];
      g.beginPath();
      g.moveTo(-20, fold.y + 1.3 + 1.9 * open);
      g.bezierCurveTo(-11, fold.y - 4.9, 6, fold.y - 7.5, 20, fold.y + 1.1);
      g.stroke();

      g.restore();
    }

    function drawLowerLash(g,lid) {
      const {open,lower,outer,crestLeft}=lid;
      if(open<=.03)return;
      const end=crestLeft[0];
      g.save();
      // Soft wine-coloured corner that thins as the eye closes.
      const l = along(lower, .285);
      g.fillStyle = stops(g.createLinearGradient(outer.x, outer.y, l.x, l.y + 1), [
        [0, '#6b222b'], [.4, '#b05055'], [1, 'rgba(222,111,109,0)']
      ]);
      g.globalAlpha = .90 * open;
      g.beginPath();
      g.moveTo(end.x + 3.2, end.y - .18);
      g.bezierCurveTo(outer.x - 5.2, outer.y + 1, outer.x - 1.1, l.y - .75, l.x + 1.15, l.y + .4);
      g.bezierCurveTo(outer.x + 2.8, l.y - 2.35, outer.x + .76, outer.y + 3.15 * open, outer.x + .20, outer.y - .6);
      g.fill();
      g.restore();

      g.save();
      g.globalAlpha*=arSmoothstep(open/.68);
      g.strokeStyle=stops(g.createLinearGradient(-25,0,19,0),[
        [0,'rgba(169,76,74,.54)'],[.32,'rgba(186,97,91,.36)'],[.94,'rgba(211,121,117,.02)']
      ]);
      g.lineWidth=.62;
      g.beginPath();g.moveTo(outer.x,outer.y);cubic(g,...lower);g.stroke();
      for(const [t,dx,dy] of [[.135,-1.93,.8],[.225,-1.61,1.27]]){
        const a=along(lower,t);
        g.beginPath();g.moveTo(a.x,a.y-.08);
        g.quadraticCurveTo(a.x-.51,a.y+.25,a.x+dx,a.y+dy*open);
        g.stroke();
      }
      g.restore();
    }

    function drawLash(g,lid) {
      const {open,upper,crestLeft,crestRight,outer,inner}=lid;
      const end=crestLeft[0];
      const lash = stops(g.createLinearGradient(-31, 0, 22, 0), [
        [0, '#53181d'], [.13, '#51161e'], [.32, '#301619'], [.57, '#241516'], [.80, '#402628'], [1, '#764c4b']
      ]);
      // Taper at both corners. The burgundy wing stays visible at full closure.
      g.beginPath();
      g.moveTo(end.x, end.y);
      cubic(g, ...crestLeft);
      cubic(g, ...crestRight);
      cubic(g, inner, upper[2], upper[1], outer);
      g.quadraticCurveTo(end.x + 3, end.y + .9, end.x, end.y);
      g.closePath();
      g.fillStyle = lash;
      g.fill();
      g.save();
      g.clip();
      const peak = crestLeft[3];
      g.fillStyle = stops(g.createLinearGradient(-23, 0, 21, 0), [
        [0, 'rgba(157,77,74,0)'], [.24, 'rgba(176,118,112,.35)'],
        [.44, 'rgba(149,140,145,.44)'], [.70, 'rgba(159,137,139,.20)'], [1, 'rgba(208,147,134,.44)']
      ]);
      g.beginPath();
      g.moveTo(-24, outer.y - .2);
      g.bezierCurveTo(-18, outer.y - 2.9, -9, peak.y - .18, 2, peak.y + 1.7);
      g.quadraticCurveTo(15, peak.y + 1.6, inner.x, inner.y);
      g.quadraticCurveTo(6, peak.y + .57, -4, peak.y + 4.6);
      g.quadraticCurveTo(-8.5, peak.y + 3.24, -24, outer.y - .2);
      g.fill();
      g.restore();
      // A near-black hairline is only visible on the inside of the lash.
      g.strokeStyle = stops(g.createLinearGradient(-24, 0, 22, 0), [
        [0, 'rgba(48,20,25,.12)'], [.47, 'rgba(10,8,13,.91)'], [1, 'rgba(48,20,25,.23)']
      ]);
      g.lineWidth = .75;
      g.beginPath();
      g.moveTo(outer.x, outer.y);
      cubic(g, ...upper);
      g.stroke();

      if (open > .03) {
        g.save();
        g.globalAlpha *= arSmoothstep(open / .68);
        g.fillStyle = '#35161b';
        for (const [t, dx, dy, weight] of [[.40, -3.86, -2.85, .86], [.57, -3.75, -3.54, .95], [.78, -2.67, -4.82, .99]]) {
          const a = along(crestLeft, t);
          const tx = a.x + dx, ty = a.y + dy * open;
          g.beginPath();
          g.moveTo(a.x + weight, a.y + .4);
          g.quadraticCurveTo(a.x - .8, a.y + .3, tx, ty);
          g.quadraticCurveTo(tx + .25, ty + 1.8 * open, a.x - weight, a.y + 1.3);
          g.fill();
        }
        g.restore();
      }
    }

    function drawWetLid(g, lid, strength) {
      const a = along(lid.lower, .14), b = along(lid.lower, .72);
      g.save();
      g.globalAlpha *= strength * arSmoothstep(lid.open / .65);
      g.fillStyle = 'rgba(213,241,252,.69)';
      g.strokeStyle = 'rgba(255,255,255,.92)';
      g.lineWidth = .78;
      g.beginPath();
      g.moveTo(a.x, a.y - 1.2);
      const m = along(lid.lower, .45);
      g.quadraticCurveTo(m.x - 2, m.y + 1.3, b.x, b.y - 1.2);
      g.quadraticCurveTo(m.x - 5, m.y + 6.2, a.x, a.y);
      g.fill();
      g.stroke();
      g.beginPath();
      g.ellipse(a.x + 2, a.y + 1.15, 2.2, 1.65, .38, 0, 2 * Math.PI);
      g.fillStyle = '#d4e7f4';
      g.fill();
      g.stroke();
      g.restore();
    }

    function drawAnimatedEyes(g, blinkL, blinkR, gazeX, gazeY, smile, scaleR, scaleL,
                              offR, offL, yOffR, yOffL, heightR, heightL, tiltR, tiltL, sockets) {
      for (const side of ['r', 'l']) {
        const isR = side === 'r';
        const dir = isR ? 1 : -1;
        const eye = MANIFEST.eyes[side];
        const opening = isR ? blinkR : blinkL;
        const basis=isR?sockets?.a:sockets?.b;
        const lid = lidGeometry(opening, smile, state.p.ParamGlare,basis?.curve);
        g.save();
        g.translate(eye.center[0] + (isR ? offR : offL), eye.center[1] + (isR ? yOffR : yOffL));
        g.rotate(isR ? tiltR : tiltL);
        g.scale(dir * (isR ? scaleR : scaleL), isR ? heightR : heightL);
        if (opening > .007) {
          g.save();
          eyeAperture(g, lid);
          g.clip();
          if (state.layerVisible['eyewhite-' + side]) {
            // A bright central chord rolls into a cooler scleral rim.
            const far=basis?.far||0;
            g.fillStyle=stops(g.createRadialGradient(1.55*far,1,5,0,1,25),[
              [0,'#fffefe'],[.62,'#faf9fb'],[1,'rgb('+[230-12*far,226-13*far,230-12*far].join(',')+')']
            ]);
            g.fillRect(-28, -28, 56, 54);
          }
          drawIris(g, side, dir, lid, gazeX, gazeY,basis);
          if(state.layerVisible['lid-shade-'+side]){
            // Use the actual lid arc, including the far corner. A broad
            // penumbra extends into the opening in an upward glance.
            const far=basis?.far||0;
            g.save();
            g.translate(-.25-.83*far-.45*dir*(basis?.yaw||0),1.24+1.12*far+1.02*(basis?.pitch||0));
            g.beginPath();g.moveTo(lid.outer.x,lid.outer.y);cubic(g,...lid.upper);
            for(const [diameter,opacity] of [[12,.043],[8,.068],[4,.115],[2,.071]]){
              g.lineWidth=diameter*arClamp(lid.open*1.6,.38,1)*(1+.14*far);
              g.globalAlpha=opacity*(1+.49*far+.13*(basis?.pitch||0))*(.53+.47*arSmoothstep((lid.open-.17)/.58));
              g.strokeStyle='#3f3545';g.stroke();
            }
            g.restore();
          }
          g.restore();
        }
        if(state.layerVisible['lower-lash-'+side]){
          drawLowerLash(g,lid);
          if(state.p.ParamTears>.005)drawWetLid(g,lid,state.p.ParamTears);
        }
        // During a blink keep both boundaries registered until almost
        // shut. The soft wing settles last without uncovering the sclera.
        const settled=1-arSmoothstep(opening/.53);
        const distant=basis?.far||0;
        const near=(1-distant)*Math.abs(basis?.curve||0);
        g.rotate(settled*(-.107*near+.062*distant));
        g.scale(1-settled*(.375*near+.164*distant),1);
        g.translate(settled*(-2.86*near-1.18*distant),settled*(-.57*near+.01*distant));
        if(state.layerVisible['lid-fold-'+side])drawLidFold(g,lid,basis);
        if(state.layerVisible['eyelash-'+side])drawLash(g,lid);
        g.restore();
      }
    }

    // Position the brow under the fringe, with a restrained translucent
    // second pass over it. Its inner end is the primary emotional cue.
    function drawBrows(g, offR, offL, yR, yL, scaleR, scaleL, tiltR, tiltL, overHair) {
      const p = state.p;
      if (overHair && (!state.translucentBrows || !state.layerVisible['front hair'])) return;
      for (const side of ['r', 'l']) {
        if (!state.layerVisible['eyebrow-' + side]) continue;
        const dir = side === 'r' ? 1 : -1;
        const isR = side === 'r';
        const x = MANIFEST.eyes[side].center[0] + (isR ? offR : offL);
        const m = state.micro;
        const height = arClamp(isR ? p.ParamBrowRY + m.browR : p.ParamBrowLY + m.browL, -1, 1);
        const y = 166.9 + (isR ? yR : yL) - height * 8.35+4.4*(1-arClamp(isR?p.ParamEyeROpen:p.ParamEyeLOpen,0,1));
        const tilt = arClamp(p.ParamBrowForm + m.browForm, -1, 1);
        const tail = 3.3 + tilt * 4.5;
        const inner = .6 - tilt * 8.8;
        g.save();
        g.translate(x, y);
        g.rotate(isR ? tiltR : tiltL);
        g.scale(dir * (isR ? scaleR : scaleL), 1);
        g.globalAlpha = overHair ? (.19 + .16 * Math.abs(tilt)) : .93;
        g.fillStyle = stops(g.createLinearGradient(-28, 0, 23, 0), [
          [0, '#96797a'], [.48, '#6e4d4c'], [1, 'rgba(105,71,68,.56)']
        ]);
        g.beginPath();
        g.moveTo(-27, tail);
        g.bezierCurveTo(-15, -1.67 + tilt * 2.1, -6, -1.0 - tilt * 1.5, 17.6, inner - 1.0);
        g.quadraticCurveTo(22, inner, 18.9, inner + .61);
        g.bezierCurveTo(-3, 1.54 - tilt * 1.15, -11, 1.45 + tilt * 2.05, -27, tail);
        g.fill();
        g.restore();
      }
    }

    function drawComplexion(g, mouthX, mouthY, eyeR, eyeL, eyeYR, eyeYL, sockets) {
      if (!state.layerVisible.face) return;
      const p = state.p;
      const blush = arClamp(p.ParamCheek + (state.micro?.cheek || 0), 0, 1);
      if (blush < .001 && p.ParamShade < .001 && p.ParamPuff < .001) return;
      g.save();
      g.beginPath();
      g.ellipse(384.8 + mouthX * .7, 189 + mouthY, 89, 85, 0, 0, Math.PI * 2);
      g.clip();
      // The base layer already has a permanent pale blush. Build a translucent
      // wash on top. Fine vertical hatching follows the cheeks, not the hair.
      if (blush > .001) {
        const tone = arClamp(blush, 0, 1);
        for (const dir of [-1, 1]) {
          if(state.layerVisible[dir<0?'blush-west':'blush-east']===false)continue;
          const x = 384.8 + dir * 49 + (dir < 0 ? eyeR : eyeL);
          const y = 229.5 + (dir < 0 ? eyeYR : eyeYL) - 2 * p.ParamPuff + 3.1*p.ParamPleading;
          g.save();
          g.translate(x, y);
          g.rotate(-dir * .12);
          const basis=dir<0?sockets?.a:sockets?.b;
          g.scale(basis?.scale||1, .59*(basis?.height||1));
          g.globalAlpha = tone;
          g.fillStyle = stops(g.createRadialGradient(0, 0, 0, 0, 0, 39), [
            [0, 'rgba(242,102,124,.30)'], [.45, 'rgba(247,129,145,.24)'], [1, 'rgba(250,158,154,0)']
          ]);
          g.fillRect(-40, -40, 80, 80);
          g.scale(1, 1 / .59);
          const pleading=p.ParamPleading;
          g.strokeStyle='rgba(204,107,115,'+(.115+.26*pleading)+')';
          g.lineWidth = .61;
          g.beginPath();
          for (let j = -4; j <= 4; j++) {
            const l = (3.1 + 5.1 * tone + 5 * pleading) * Math.sqrt(1 - .047 * j * j);
            g.moveTo(j * 3.25 + .24, -l);
            g.lineTo(j * 3.25 - .24, l);
          }
          g.stroke();
          g.restore();
        }
      }
      if (p.ParamShade > .001) {
        const y = 215 + (eyeYR + eyeYL) / 2;
        g.globalAlpha = p.ParamShade;
        g.fillStyle = stops(g.createLinearGradient(0, 144 + mouthY, 0, y + 11), [
          [0, 'rgba(66,51,81,.63)'], [.63, 'rgba(88,73,105,.44)'], [1, 'rgba(109,88,117,0)']
        ]);
        g.fillRect(285, 115, 204, 133);
      }
      g.restore();
    }

    function drawAnimatedMouth(g, openY, form, nx, ny) {
      if (!state.layerVisible.mouth) return;
      const p = state.p;
      const open = arClamp(openY, 0, 1);
      const round = arClamp(p.ParamRound + (state.visemeRound || 0) * .86, 0, 1);
      const spread = state.visemeSpread || 0;
      const smile = arClamp(form, -1, 1);
      const length = 8.7 + smile * 2.4 + open * 1.55 + spread * 2.05;
      const pursed=p.ParamPleading*(1-arSmoothstep(open/.18));
      const w = length * (1 - .33 * round) * (1 - Math.abs(nx) * .135) * (1-.159*pursed);
      const h = open * (13.9 + 2.6 * round) * (1 - .028*ny*ny + .073*ny);
      const press = p.ParamPuff * (1 - open);
      const center = .35 + .68 * press;
      const rise = (smile > 0 ? 2.36 : 2.28) * smile * (1 - .43 * round);
      const skew = (p.ParamSkew * 1.12 + nx * .57) * (1 - open * .39);
      const ly = center - rise + skew, ry = center - rise - skew;
      const top = center - h * (.33 + .12 * round);
      const bottom = top + h;
      const breadth = .71 + .21 * round;
      const control = top + (ly + ry - 2 * top) * .19;
      const shade = arClamp(.30 + open * 2.2 + .35 * Math.abs(smile), .3, 1);
      const tremble = p.ParamTears * .29 * Math.sin(state.frameTime * .037);
      const [mx, my] = MANIFEST.mouth_center;
      g.save();
      g.translate(mx, my + tremble - .19 - .85*pursed);
      g.rotate(nx*(ny*.03-.18));
      g.scale(1-.043*nx*nx,1);
      g.lineJoin = 'round';
      g.lineCap = 'round';

      // Canvas save/restore does not restore the current path. Keep the
      // opening, its lower edge and the upper lip independent of any
      // tongue, highlight or tooth shape drawn inside the mask.
      const upper=new Path2D();
      upper.moveTo(-w,ly);
      upper.bezierCurveTo(-w*breadth,control+.45*pursed,-w*.36,top-.16*pursed,0,top);
      upper.bezierCurveTo(w*.36,top-.16*pursed,w*breadth,control+.32*pursed,w,ry);
      // Both lips share the same x parametrisation. The gap tends to zero
      // at the corners and is nonnegative even for a crooked, small smile.
      const outline=path=>{
        path.bezierCurveTo(w*breadth,control+h*.68,w*.36,bottom,0,bottom);
        path.bezierCurveTo(-w*.36,bottom,-w*breadth,control+h*.68,-w,ly);
      };
      if(open>.012){
        const cavity=new Path2D(upper);
        outline(cavity);
        cavity.closePath();
        g.save();
        g.globalAlpha*=arSmoothstep((open-.012)/.116);
        g.fillStyle=stops(g.createLinearGradient(0,top-.01,0,bottom+.01),[
          [0,'#84394c'],[.29,'#bd5a6f'],[.69,'#ed7a91'],[1,'#ffa7b0']
        ]);
        if(state.layerVisible['mouth-inside']!==false)g.fill(cavity);
        g.save();
        g.clip(cavity);
        const tongue=arSmoothstep((open-.105)/.24);
        if(tongue>0 && state.layerVisible['mouth-tongue']!==false){
          g.save();
          g.globalAlpha*=tongue;
          g.fillStyle='#ff9fac';
          g.beginPath();
          g.ellipse(-.22-.22*w*nx,bottom+.55,w*.79,h*.58,-nx*.14,0,2*Math.PI);
          g.fill();
          g.restore();
        }
        const tooth=(1-round)*(1-Math.max(0,-smile))*Math.min(1.94,h*.26+.13);
        if(tooth>.08 && open>.2 && state.layerVisible['mouth-teeth']!==false){
          g.save();
          g.globalAlpha*=arSmoothstep((open-.2)/.19);
          g.fillStyle='#fffdf7';
          g.beginPath();
          g.moveTo(-w*.90,top-1.9);
          g.lineTo(w*.90,top-1.9);
          g.lineTo(w*.83,top+tooth-.41);
          g.quadraticCurveTo(0,top+tooth+.47,-w*.83,top+tooth-.41);
          g.fill();
          g.restore();
        }
        // A short reflection follows the round syllable and stays
        // inside the opening through a smile.
        const gleam=arSmoothstep((open-.21)/.16)*round;
        if(gleam>0 && state.layerVisible['mouth-tongue']!==false){
          g.save();g.globalAlpha*=gleam;
          const cx=-.05*w+.09*w*nx;
          g.fillStyle='#ffe6d9';
          g.beginPath();g.moveTo(cx+.17*w,bottom+.3);
          g.quadraticCurveTo(cx+.18*w,bottom-.23*h,cx-.23*w,bottom-.61*h);
          g.quadraticCurveTo(cx-.18*w,bottom-.2*h,cx-.14*w,bottom+.3);
          g.fill();g.restore();
        }
        g.restore();
        const lower=new Path2D();
        lower.moveTo(w,ry);
        outline(lower);
        g.lineWidth=.46;
        g.strokeStyle='rgba(141,68,78,.65)';
        if(state.layerVisible['mouth-lips']!==false)g.stroke(lower);
        g.globalAlpha*=arSmoothstep((open-.17)/.28);
        g.fillStyle='rgba(228,158,151,.11)';
        g.beginPath();
        g.ellipse(0,bottom+1.96,.37*w,.86,0,0,Math.PI*2);
        if(state.layerVisible['mouth-lips']!==false)g.fill();
        if(state.layerVisible['lip-glint']){
          g.fillStyle='rgba(255,255,250,.87)';
          g.beginPath();
          g.ellipse(-.73*nx,bottom+1.65-.41*ny,.26*w,.52+.09*ny,-.1*nx,0,2*Math.PI);
          g.fill();
        }
        g.restore();
      }

      // Closed neutral lips have a tiny break in the middle, with darker
      // corners. Keep some width at rest, even when the top teeth disappear.
      const centerAlpha = arClamp(shade * .85 - .34 + open * 2.3 + .33 * Math.abs(smile) + .62*pursed, .045, .96);
      g.strokeStyle = stops(g.createLinearGradient(-w, 0, w, 0), [
        [0, 'rgba(125,70,72,.80)'], [.13, 'rgba(143,82,83,.79)'],
        [.5, 'rgba(150,91,95,' + centerAlpha + ')'],
        [.87, 'rgba(143,82,83,.79)'], [1, 'rgba(125,70,72,.80)']
      ]);
      g.lineWidth = .73 - .23 * open - .24*pursed;
      if(state.layerVisible['mouth-lips']!==false)g.stroke(upper);
      if(pursed>.001&&state.layerVisible['lip-glint']){
        g.globalAlpha*=pursed;g.fillStyle='#fff';
        g.beginPath();g.ellipse(-1.1,center+1.5,1.11,.4,-.09,0,2*Math.PI);g.fill();
      }
      g.restore();
    }
