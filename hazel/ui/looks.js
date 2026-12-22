    // Look-specific plates stay outside the editable uniform PSD. The
    // original crown, eyes and bangs remain the same live meshes.
    function initLooks(){
      const opts=new URLSearchParams(location.search);
      const buttons=document.querySelectorAll('[data-hair]');
      const hats=document.querySelectorAll('[data-hat]');
      const outfits=document.querySelectorAll('[data-outfit]');
      const ears=document.getElementById('cat-ears');
      const switchLook=(hair,on,flick=false,hat=state.hat,outfit=state.outfit)=>{
        state.hairStyle=hair;
        state.outfit=outfit==='cream'?'cream':'uniform';
        const uniform=state.outfit==='uniform';
        for(const view of document.querySelectorAll('[data-cream-view]'))view.hidden=uniform;
        if(uniform&&['dress','full'].includes(state.camera)){
          document.getElementById('view-select').value=state.camera='wide';
          state.shotHeight=null;
        }
        state.hat=on?0:hat;
        state.catEars=on;
        state.earCue=flick?state.frameTime:null;
        for(const b of buttons)b.setAttribute('aria-pressed',String(b.dataset.hair===hair));
        for(const b of hats)b.setAttribute('aria-pressed',String(b.dataset.hat===hatKinds[state.hat]));
        for(const b of outfits)b.setAttribute('aria-pressed',String(b.dataset.outfit===state.outfit));
        ears.setAttribute('aria-pressed',String(on));
        if(state.routine?.paused&&state.routine.frame)
          drawHeldFrame(document.getElementById('live2d-canvas'),state.routine.frame);
      };
      for(const b of buttons)b.onclick=()=>switchLook(b.dataset.hair,state.catEars);
      for(const b of hats)b.onclick=()=>switchLook(state.hairStyle,false,false,hatKinds.indexOf(b.dataset.hat));
      for(const b of outfits)b.onclick=()=>switchLook(state.hairStyle,state.catEars,false,state.hat,b.dataset.outfit);
      ears.onclick=()=>switchLook(state.hairStyle,!state.catEars,!state.catEars);
      document.getElementById('ear-flick').onclick=()=>switchLook(state.hairStyle,true,true);
      const hair=opts.get('hair')??document.documentElement.dataset.initialHair;
      const hat=Math.max(0,hatKinds.indexOf(opts.get('hat')??document.documentElement.dataset.initialHat));
      const outfit=opts.get('outfit')??document.documentElement.dataset.initialOutfit;
      switchLook(['long','twin'].includes(hair)?hair:'bob',!hat&&opts.get('ears')==='1',false,hat,outfit);
      initAccessories(opts);
    }

    function earImpulseAge(){
      if(state.earCue==null)return -1;
      const seconds=(state.frameTime-state.earCue)/1000;
      return seconds>=0&&seconds<1.1?seconds:-1;
    }

    // Independent UVs for a mirrored pair. The east and west sides always
    // have a positive determinant: reflect the brush, never the triangle.
    function lookCut(id,rect,cols,rows,paint,point,options={},flip=false){
      const [left,top,width,height]=rect;
      let img=materialSheets.get(id);
      if(!img){
        img=partCanvas(width*DENSITY,height*DENSITY);
        const g=img.getContext('2d');
        g.setTransform(flip?-DENSITY:DENSITY,0,0,DENSITY,
          -left*DENSITY,-top*DENSITY);
        g.lineJoin='round';g.lineCap='round';
        paint(g);
        materialSheets.set(id,img);
      }
      renderer.surface(id,img,rect,cols,rows,point,{aa:true,...options});
    }

    function brushLook(g){
      const fill=(d,c,b,w=.84)=>{
        const path=new Path2D(d);
        if(c){g.fillStyle=c;g.fill(path);}
        if(b){g.strokeStyle=b;g.lineWidth=w;g.stroke(path);}
        return path;
      };
      const line=(d,c,w)=>fill(d,null,c,w);
      const wash=(x,y,a,b,colors)=>stops(g.createLinearGradient(x,y,a,b),colors);
      return {fill,line,wash};
    }

    // Ear bases straddle a latitude behind the parting. Only the free
    // half bends. Idle twitches alternate, and the matching ear follows
    // a blink or wink. Playback and the remote stage use the pose clock.
    function earFrame(r,side,blink=state.renderedBlink??1){
      const age=earImpulseAge();
      const t=state.frameTime*.001;
      const delay=side>0?.125:0;
      const pulse=x=>x<0||x>.85?0:Math.sin(19.8*x)*Math.exp(-5.2*x);
      const cycle=(t+(side>0?1.45:4.15))%5.86;
      const flick=1.9*pulse(age-delay)+.72*pulse(cycle)+.43*pulse(cycle-.18);
      const open=state.p[side>0?'ParamEyeLOpen':'ParamEyeROpen']*blink;
      const close=1-arSmoothstep(open);
      const facing=side*r.yaw,near=arSmoothstep(-facing),far=arSmoothstep(facing);
      const s=Math.sin(r.headRotation);
      const drive=(side<0?phys.sideRAngle:phys.sideLAngle);
      const droop=close*(6.3+5.8*state.p.ParamEyeSmile)+5*r.dz+4*r.pitch;
      const motion=(2.6*Math.sin(t*2.46+side*.62)+14.7*flick+side*(.72*drive+9*s))*state.physGain;
      const angle=side*42*Math.tanh((droop+motion+3.8*far-1.4*near)/42)*RAD;
      const root=side*(75-7*r.yaw*r.yaw)+13*r.sinYaw;
      const base=70+5.5*facing+6.2*r.pitch;
      const cos=Math.cos(angle),sin=Math.sin(angle);
      return (u,v)=>{
        const h=arSmoothstep(-v/67);
        const x=u*(1-.23*far+.047*near);
        const bend=h*(3.1*flick+1.2*side*drive*.21);
        const ax=x*cos-v*sin+side*bend;
        const ay=x*sin+v*cos+.045*v*close;
        return r.head(CX+root+ax,base+ay,1-.127*far+.018*near+.013*h*Math.sin(t+side));
      };
    }

    function paintCatEar(g){
      const {fill,line,wash}=brushLook(g);
      const edge=fill('M-42 15 C-30 -17 -2 -47 21.3 -64.1 Q26.8 -68.4 29.8 -62.3 C36.4 -48.8 41.2 -13.4 38.7 7.2 L41.7 5 Q40 14 35 23 L39 22 Q34 36 19 45 Z',
        wash(1,-64,22,29,[[0,'#f3efef'],[.24,'#dedadb'],[.58,'#c7c4c5'],[.85,'#969297'],[1,'#777379']]),'#49474a',1.17);
      g.save();g.clip(edge);
      fill('M26 -65 C36 -38 25 -8 18 29 L47 34 V-72Z','#7d797e55');
      fill('M-36 4 C-28 -22 14 -63 26 -64 C-1 -40 2 -32 -18 -15Z','#fffefa9e');
      const pocket=fill('M-26 7 C-14 -18 6 -41 23 -55 Q25 -57 26.5 -53 C31 -37 32 -5 25 20 L12 30Z',
        wash(21,-55,5,18,[[0,'#82686f'],[.29,'#b18285'],[.63,'#e7adb0'],[1,'#ffe0d9']]),'#74606a',.83);
      g.save();g.clip(pocket);
      fill('M-23 5 Q2 -31 20 -42 Q18 -33 16 -31 Q24 -37 26 -48 C25 -35 20 -9 5 -3 L27 24 L-17 18Z',
        wash(22,-39,2,6,[[0,'#e0a3a6'],[.48,'#efbec0'],[1,'#ffdeda']]));
      fill('M14 -26 Q18 -35 23 -37 Q22 -30 17 -24 L19 -30Z','#ffe0d5ac');
      g.restore();
      line('M26.6 -57 Q36 -32 33 1','#fffcf7b8',1.42);
      line('M30 -53 Q35 -43 36 -29','#faf7f688',.72);
      fill('M-25 7 Q-19 -5 -17 -15 Q-14 -13 -13 -7 Q-8 -15 3 -22 Q1 -17 0 -12 Q9 -18 13 -17 L7 -9 Q14 -12 23 -9 Q19 -4 15 -2 Q24 -4 28 0 Q21 8 15 12 L12 24 L-18 17Z',
        wash(-4,-18,1,15,[[0,'#fffdf8'],[.42,'#f0e9e7'],[.87,'#c0b7b8'],[1,'#aaa1a4']]),'#a4868b',.55);
      fill('M-14 0 Q-9 -9 -3 -13 L-7 -5 Q-2 -5 4 -9 L0 -4 Q9 -5 18 -2 Q13 -1 7 3 L13 3 Q8 9 -1 9Z','#fffbf6');
      fill('M-10 -28 L-3 -37 L-5 -29 L0 -33 L-7 -22 L-8 -25 L-15 -20Z','#e6fff090');
      line('M-27 -2 Q-20 -19 6 -43','#fffdfaaf',1.3);
      line('M36.4 -10 Q35.8 -3 31 6 M37.6 -6 Q37 3 34 8','#78737895',.6);
      g.restore();
    }

    function drawEars(r,blink){
      for(const side of [-1,1]){
        const map=earFrame(r,side,blink);
        lookCut('cat-ear-'+(side<0?'west':'east'),[-48,-70,96,120],16,25,paintCatEar,
          map,{compact:[9,14]},side<0);
      }
    }

    // The long style uses one continuous crown and lining. The last
    // third hangs under gravity while the upper latitude turns with the
    // head. Do this in the local frame before applying roll, including
    // the counter-rotation of the hanging ends.
    function longPoint(r,x,y,layer=0){
      const a=Math.abs(x),side=Math.sign(x),yaw=side*r.yaw;
      const hemi=arClamp(x/86,-1,1);
      const t=arSmoothstep((y-121)/254);
      const length=arSmoothstep((y-192)/183);
      const top=1-arSmoothstep((y-50)/110);
      const temple=layer===1;
      const freeLayer=layer===2||layer===3;
      // At the ear every strip of the curtain belongs to the same
      // latitude. Release the weight in the lower half, never at its root.
      const branch=arSmoothstep((y-189)/138);
      const forward=temple?1:freeLayer?branch:0;
      const far=arSmoothstep((yaw-.035)/.81);
      const near=arSmoothstep((-yaw-.01)/.81);
      const edge=arSmoothstep((a-20)/102);
      const root=arSmoothstep((y-35)/130);
      const topTurn=(temple?38.9+5.2*root:33.2+4*root)*r.yaw*(1-(temple?.68:.84)*edge);
      // A shallow reduction in orbital travel keeps the temple beside
      // the mantle without concentrating strain at the edge of the eye.
      const orbit=temple?43.6*r.yaw*(1-.72*edge):(11.2+10.6*forward)*r.sinYaw*(1-.72*edge);
      const arc=side*((temple?2.3:9.8-1.6*forward)*near-(temple?4.7:6.7-2.6*forward)*far)*edge;
      const release=arSmoothstep((y-98)/119);
      const swing=mix(phys.sideRAngle,phys.sideLAngle,arSmoothstep(.5+x/134));
      const fall=temple?.45:.6+(layer===2?.34:.16)*forward;
      const drag=phys.backAngle*(1-fall)+swing*fall;
      // Keep the lag from either spring but take out the static roll
      // already compensated by the gravity arc. Bound a reversal so a
      // manual impulse cannot whip the curtain across both shoulders.
      const equilibrium=-r.az*(.65-.09*fall)-r.yaw*30*(.08+.01*fall);
      const drift=(drag-equilibrium*state.physGain)*.70+phys.rollFree*.03;
      const angle=RAD*12*Math.tanh(drift/12);
      // Integrate the change in tangent over arc length. Scaling every
      // point's angle by its distance from the ear over-bends the mid
      // section before the tip has even started to move.
      const lengthFromEar=Math.max(0,y-144);
      const u=arClamp(lengthFromEar/112,0,1);
      const fallLength=lengthFromEar<112?112*u*u*u*(1-.5*u):lengthFromEar-56;
      const loose=mix(t,arSmoothstep((y-123)/159),forward);
      const path=temple?1.02:.78+(layer===2?.36:.12)*forward;
      const end=path*loose*(r.yaw*4.3+3.3*hemi*r.dz)-Math.sin(RAD*swing)*loose*9;
      // Use the same gravity arc across the curtain. The cheek curl is
      // short and follows the skull longer. At a sharp turn, let the
      // outer locks catch up without changing the length of the shaft.
      // The free ends keep walking after the cheek has turned. Use
      // residual angles, so the added curvature vanishes at equilibrium
      // even with a held roll. Nothing moves independently above the ear.
      const hinge=arSmoothstep((y-182)/140);
      const releaseTip=arSmoothstep((y-245)/141);
      const dragMid=Math.tanh((phys.midAngle-1.08*phys.rootAngle)/6.2);
      const dragEnd=Math.tanh((phys.tipAngle-1.12*phys.midAngle)/7.4);
      const give=layer===3?.93:layer===2?(x<0?1:.74):temple?.48:.42;
      const bend=give*(.043*dragMid*hinge*(1-.79*releaseTip)+.052*dragEnd*releaseTip);
      const unroll=-r.headRotation*(temple?.42:.94)+angle*.57*path+bend;
      const offset=(x-hemi*92)*arSmoothstep(u);
      const dx=offset*(Math.cos(unroll)-1)-fallLength*Math.sin(unroll);
      const dy=fallLength*(Math.cos(unroll)-1)+offset*Math.sin(unroll);
      const fan=arSmoothstep((-x-85)/38)*arSmoothstep((y-190)/145);
      const px=x+mix(topTurn,orbit,release)+arc*(1-.75*t)+end+dx-4.6*fan
        -side*arSmoothstep((a-49)/55)*far*release*(3.7+1.2*forward)
        -x*t*.03*r.dz;
      const settle=temple?(1-arSmoothstep((y-30)/86))*r.yaw*r.yaw*(6.6-4*edge):0;
      const py=y+dy+settle-r.sinPitch*(29+forward*(1-edge)*46*root+8.4*edge)*(1-.59*t)
        +yaw*edge*(3.8*top-1.4*release)+t*(1.14*r.breath+2.8*r.dz)+length*phys.bangBounceY*.45;
      const tone=1-.065*far*edge+.026*near*root-.016*length;
      return r.head(CX+px,py,tone);
    }

    // Rest-space anchors on the two tapered borders. The short bob's
    // cheek samples do not include the long locks beside the shoulder.
    const ribbonBounds=[
      [-8,27,1],[-34,27,1],[-65,43,1],[-98,79,1],[-114,118,1],[-122,158,1],
      [-126,180],[-132,222],[-139,262],[-146,306],[-147,338],[-140,362],
      [-130,296,3],[-134,321,3],[-134,346,3],[-110,374,2],
      [12,25,1],[48,33,1],[79,61,1],[101,98,1],[111,141,1],[112,171,1],
      [115,186],[119,236],[124,278],[129,324],[134,354],[129,387],
      [115,269,2],[123,334,2],[114,376,2],[116,267,3],[123,314,3],[124,342,3]
    ];

    // Paint once in material space. Both sides of a fibre follow the
    // same cubic, sharing its endpoints. Moving the controls along the
    // two normals gives fine pointed ends even on the compact mesh.
    function longFibre(g,tone,width,x0,y0,x1,y1,x2,y2,x3,y3){
      const u=width*(2/3)/Math.hypot(y2-y0,x2-x0);
      const v=width*(2/3)/Math.hypot(y3-y1,x3-x1);
      const ax=(y2-y0)*u,ay=(x0-x2)*u,bx=(y3-y1)*v,by=(x1-x3)*v;
      const p=new Path2D();
      p.moveTo(x0,y0);
      p.bezierCurveTo(x1+ax,y1+ay,x2+bx,y2+by,x3,y3);
      p.bezierCurveTo(x2-bx,y2-by,x1-ax,y1-ay,x0,y0);
      g.fillStyle=tone;g.fill(p);
    }

    function paintLongBack(g){
      const {fill,line,wash}=brushLook(g);
      // One drawn contour carries the whole outside of the curtain. The
      // colour turns under the jaw in an arc before falling past the neck.
      const path='M-7.4 36 C-16 36 -55 28 -87.7 70 C-113 99 -121.8 143.7 -125 185 '+
        'C-129.7 246 -151.4 302.6 -145.8 338 Q-143.8 354.7 -139.7 361.6 '+
        'C-145.3 327.5 -130 299.4 -123.2 251.3 C-126.8 297.5 -145.3 360.3 -110.7 389.6 '+
        'Q-112.4 383.6 -112.9 377 C-106 400 -94.3 414 -67 417.7 Q-13 429 35 422 '+
        'C77 419 103 405 110.5 378 Q110.5 386 107.5 392 '+
        'C125.6 364.2 119.8 333.4 113.9 259.8 C118.4 309.7 136.4 353.9 128.9 386.5 '+
        'C139.8 354.5 130.6 323 125.7 302 '+
        'C116.4 257 114.9 220 113 176 C115 116 101 76 69.7 53 C47 34 7 36 -7.4 36Z';
      const shell=fill(path,wash(0,26,0,424,[[0,'#dad6d5'],[.21,'#c5c1c1'],[.38,'#9f9c9f'],
        [.48,'#777478'],[.61,'#504c52'],[.79,'#4f4b51'],[1,'#767277']]));
      g.save();g.clip(shell);
      g.fillStyle=stops(g.createRadialGradient(2,252,8,0,250,129),
        [[0,'#302c37a3'],[.43,'#423e459c'],[.85,'#58525947'],[1,'#746d7600']]);
      g.fillRect(-152,105,304,315);
      for(const side of [-1,1]){
        const west=side<0;
        g.save();g.scale(side,1);
        // Narrow core shadows run with the fall under the jaw. These
        // stay on the back plane through the gaps beside the collar.
        fill('M28 210 C59 245 37 323 57 381 Q47 329 55.9 299 C65 359 55 391 61 406 '+
          'C70 369 67 231 28 210Z',wash(39,211,54,393,
          [[0,'#25212d00'],[.35,'#95868f54'],[.67,'#847c893f'],[1,'#6b607300']]));
        line('M45 233 C64 282 41 329 62 394',wash(43,233,61,394,
          [[0,'#28223200'],[.47,'#2c253584'],[1,'#28223200']]),.82);
        const base=west?3.8:0;
        g.translate(base,0);
        fill('M21 160 Q66 209 48 359 Q58 328 59 292 Q64 341 49 411 '+
          'C82 379 71 260 70 222Z',wash(46,182,54,394,[[0,'#39324200'],
            [.38,'#29253244'],[.79,'#2d273547'],[1,'#36303d00']]));
        fill('M57 181 C94 215 60 313 87 406 Q76 360 81 304 C88 342 90 387 102 428 '+
          'C93 352 97 291 102 249 L99 184Z',wash(54,244,102,241,
          [[0,'#88838900'],[.39,'#968f9741'],[.53,'#a198a00f'],[.8,'#75707959'],[1,'#897f8a22']]));
        fill('M67 159 C91 225 62 299 79 390 Q77 349 82 304 Q84 365 94 416 L111 406 '+
          'Q89 244 97 153Z',wash(69,212,108,218,[[0,'#655e6a00'],[.35,'#514c58aa'],
            [.59,'#716c73ce'],[1,'#8b8589']]));
        fill('M96 182 C104 243 124 328 113 390 Q112 324 103 288 Q102 314 104 342 '+
          'Q95 274 96 182Z',wash(104,209,114,367,
          [[0,'#61576700'],[.47,'#413b4a5a'],[1,'#4d465300']]));
        // The reflected green follows the length of the hair. Only one
        // fine glint remains visible through the deeper shade by the neck.
        if(!west){
          fill('M62 214 C69 258 60 298 65.4 373 Q65 329 66.4 313 Q71.2 249 62 214Z',
            wash(63,219,65,374,[[0,'#65c39000'],[.39,'#64b48ba3'],[.88,'#81c39978'],[1,'#74ad9600']]));
          line('M68 245 Q69 263 67.1 299','#312c3949',.78);
        }
        fill('M72 197 C87 246 73 315 89 402 C84 355 84 304 84 281 Q82 225 72 197Z',
          wash(78,204,85,395,[[0,'#547b7300'],[.37,'#6693817c'],[.83,'#74948750'],[1,'#809b9100']]));
        line('M79 219 C86 274 72 336 84 391',wash(80,228,81,383,
          [[0,'#2c293300'],[.62,'#2e283670'],[1,'#3d354302']]),.72);
        const rim=fill('M31 32 C91 83 83 181 91 238 Q96 321 106 389 L110 433 H157 V19Z',
          wash(76,51,125,372,[[0,'#d5d0cf'],[.25,'#c6c2c2'],[.51,'#aaa6a9'],
            [.71,'#918d94'],[.86,'#b1acaf'],[1,'#89848b']]));
        g.save();g.clip(rim);
        fill('M53 45 C98 105 116 226 119 322 C120 218 114 86 53 45Z',
          wash(66,57,115,306,[[0,'#fffefb14'],[.34,'#f7f6f458'],[.73,'#eae6e553'],[1,'#ddd9d900']]));
        fill('M62 69 C95 126 102 207 103 245 Q111 202 99 142 Q111 170 113 209 '+
          'C111 143 96 93 62 69Z','#f4efef3c');
        fill('M81 112 C95 221 82 314 114 413 Q105 352 104 277 Q110 317 114 331 Q97 225 104 146Z',
          wash(90,113,111,389,[[0,'#61596300'],[.35,'#544d5d65'],[.72,'#655f672b'],[1,'#48444a69']]));
        line('M71 75 C97 119 102 181 103 224',wash(90,78,107,219,
          [[0,'#61596200'],[.37,'#645f6643'],[1,'#605c6100']]),.72);
        // These lines turn with the outside edge. Leave space between
        // groups of two or three rather than combing the whole surface.
        if(west){
          fill('M122 169 C122 231 152 295 134.9 369 C137 322 126 285 122 169Z',
            wash(122,177,135,366,[[0,'#63596500'],[.58,'#564f5c38'],[1,'#4c46544a']]));
          longFibre(g,'#faf5f485',3.8,123,209,129,266,147,298,138.8,357);
          longFibre(g,'#f6f3f193',.88,124,236,129,272,138,288,138.6,332);
          longFibre(g,'#51495483',.68,117,168,118.5,214,128.4,242,134.8,304.8);
          longFibre(g,'#57505b65',1.45,113,165,123.6,230,110,306,117,362);
          longFibre(g,'#f4eeee73',2.5,119,215,122,276,105.2,317,117.8,375.6);
          longFibre(g,'#efe9e890',.78,118,260,113.4,291,106.7,322,113.7,358);
          longFibre(g,'#57505c8b',.66,112.9,233,113.8,280,99.6,318,109,366);
          longFibre(g,'#62596b5a',3.7,122.6,266,122.2,314,111.3,351,107.4,388.9);
          longFibre(g,'#f5f0f0a3',.86,123.8,289.2,122.2,342,119.3,367.2,107.4,388.9);
          longFibre(g,'#f6f2f249',1.45,104.6,186,109.5,237,106.4,278,100.7,320);
        }else{
          longFibre(g,'#6256644e',1.56,113.2,192,111.6,267,135.3,320,132.1,376.3);
          longFibre(g,'#fffaf67f',1.84,113.9,193,116.4,270,134.7,319,129.5,379);
          longFibre(g,'#fffaf891',.68,116.6,241,121.4,286,130.2,312,129.6,349);
          longFibre(g,'#514a55a0',.65,109.6,195,108.5,249,116.1,299,121.1,329.8);
          longFibre(g,'#554c5b59',1.6,94.6,183,92,255,118.5,323,111.3,385);
          longFibre(g,'#fffaf65c',1.86,97,239,103,282,115.6,329,112.7,376.9);
        }
        g.restore();g.restore();
      }
      g.restore();
      // Lift the underside of the long forks toward the shoulder. The
      // outer silhouette keeps a fine ink edge as the inner lines taper.
      line(path,wash(0,36,0,389,[[0,'#4e494d00'],[.06,'#4e494d85'],
        [.13,'#504d51'],[.51,'#514d52'],[.8,'#58515bdf'],[1,'#544c57e8']]),.86);
    }

    // Left of the viewer the front lock runs uninterrupted all the way
    // from the part to the shoulder. Its edge is one stroke and its mint
    // core and the short cheek curl share the same UVs.
    function paintLeftDrape(g){
      const {fill,line,wash}=brushLook(g);
      const path='M7.5 55.3 C9.9 35 18.3 25.8 32 27.3 '+
        'C77 32.3 108.6 77 117.9 128 C124 167 115 217 108.4 256 '+
        'C102.9 288.6 76.1 339.1 110.3 374 C76.7 352.7 62 316.9 66 278 '+
        'C67.6 263 67.8 251 67.6 241.8 Q64.7 249.6 55.8 254.4 C68.5 237.4 65.9 203 68.7 172.7 Q70.3 122 56.3 94.8 '+
        'C42 68 23.4 42.6 15.2 47.5 Q11.1 49.8 7.5 55.3Z';
      const shell=fill(path,wash(65,19,86,366,[[0,'#ddd9d8'],[.20,'#d3cfcf'],[.45,'#d2cece'],
        [.64,'#c5c1c3'],[.87,'#bbb7b8'],[1,'#938e91']]));
      g.save();g.clip(shell);
      fill('M6 39 Q52 15 82 58 C132 125 81 229 108 380 L162 380 V19 H0Z',
        wash(64,54,100,338,[[0,'#ebe8e744'],[.28,'#ebe9e957'],[.49,'#97939824'],[.8,'#534f5b32'],[1,'#504a5359']]));
      fill('M16 33 C94 42 96 150 91.9 207 Q96 182 99 131 C105 64 62 26 31 27Z',
        wash(24,29,99,166,[[0,'#fffdf951'],[.46,'#fffcf955'],[.81,'#f8f6f618'],[1,'#f8f5f505']]));
      fill('M75 70 C117 142 77 246 95 323 Q89 255 103 198 Q99 229 102 266 Q134 131 75 70Z',
        wash(82,74,103,314,[[0,'#86808811'],[.55,'#736d7d1f'],[.92,'#46444d53'],[1,'#3c384349']]));
      fill('M41 68 C87 143 53 193 86 294 Q79 243 78.8 206 Q81 220 86 237 '+
        'C75 187 95 116 58 67Z',wash(64,80,80,305,[[0,'#8e848400'],[.51,'#8d858820'],[.72,'#6d657448'],[1,'#524c593c']]));
      fill('M72 180 C69 233 76 255 76.5 280 C76 300 71 337 107 370 Q73 324 84 274Z',
        wash(66,188,83,363,[[0,'#88848e00'],[.68,'#514c5b47'],[1,'#5b566160']]));
      fill('M69 185 Q73 238 71 264 Q68 341 96 358 Q70 328 78 276 C79.3 240 73 213 69 185Z',
        wash(75,199,74,348,[[0,'#f9f5f411'],[.48,'#faf8f554'],[1,'#ede6e574']]));
      // Turn the underside into the same cheek edge, tapering the
      // reflected light just before the return tucks under the drape.
      fill('M67 188 Q74 224 67.4 244 L54 257 C69 232 64 216 67 188Z',
        wash(69,192,63,255,[[0,'#675f6800'],[.64,'#5c505d60'],[1,'#3e354445']]));
      fill('M69.4 191 Q73 233 57 253 C75 238 71 207 69.4 191Z','#eee8e67b');
      line('M69 192 Q72.8 228.4 67.6 241.8',wash(69,193,68,242,
        [[0,'#54495100'],[1,'#544951ae']]),.71);
      fill('M104 184 C108 245 83 293 98 350 Q88 300 104 254 Q110 226 104 184Z',
        wash(102,186,99,350,[[0,'#efe9e900'],[.41,'#fff9f85f'],[1,'#faf6f418']]));
      line('M111 178 C111 253 83.8 301 97.8 343',
        wash(111,178,95,343,[[0,'#71697300'],[.56,'#645d6a53'],[1,'#5049540a']]),.66);
      // A mint reflection sweeps under the silver rather than ending in
      // a flat stripe. Its last sliver rides the same mesh as the tip.
      const tint=wash(89,185,88,351,[[0,'#9adde000'],[.27,'#8ec9a3bb'],
        [.48,'#7bc39df1'],[.74,'#8ecba9be'],[1,'#95d7af00']]);
      longFibre(g,tint,3.64,89.1,184,94.3,233.5,77.8,293,91.4,347.7);
      longFibre(g,'#9cdab68f',1.16,89.5,206,89.3,251,80.3,277,86.5,321);
      longFibre(g,'#c8efd37b',.66,91.2,217,90.1,249,84.4,274,88,310);
      longFibre(g,'#70697692',.77,77.2,174,77,255.6,69.7,318.3,99.7,361.8);
      longFibre(g,'#f5efef85',.8,72.7,199,77.8,245,61.2,303.7,92.2,352.9);
      longFibre(g,'#fffaf570',1.41,84.2,174,86.5,216.7,80,253,81.3,285.1);
      longFibre(g,'#f7f1f054',.67,83,105,88.7,140.2,80.4,166,83.6,206);
      longFibre(g,'#61576954',.62,79.6,108,84.8,167,75.2,179,79.1,229.1);
      longFibre(g,'#5c535f83',.8,102,122,108,224.6,79.6,301.6,100.2,352);
      longFibre(g,'#f6f3f17e',1.39,97.7,154,100,249,72,313.6,104.8,366.8);
      longFibre(g,'#62586582',1.82,79.8,303,80.6,328,90,356.2,110.3,374);
      longFibre(g,'#fff7f389',.78,81.6,314.8,84.5,339.4,95.3,359.8,108.8,372.2);
      line('M29 36 C73 30 107 112 101 168',wash(29,35,98,154,[[0,'#7a7479a3'],[.54,'#736f759c'],[1,'#81797b00']]),.93);
      fill('M43 39 Q86 55 94 101 Q78 55 43 39Z','#f9f8f667');
      fill('M76 78 Q85 97 85 108 L81 104 Q84 116 82 129 Q72 108 76 78Z','#f9faf649');
      line('M33 34 Q76.1 40 96.3 110','#fffdfb5f',1.12);
      fill('M8 51 Q15 34 36.8 35 Q13.3 36.6 8 51Z','#6b666bcb');
      fill('M7 47 Q11.1 35.1 23 32 Q14 37 13 42Z','#90898c5b');
      g.restore();
      line('M7.5 55.3 C9.9 35 18.3 25.8 32 27.3 C77 32.3 108.6 77 117.9 128 '+
        'C124 167 115 217 108.4 256',wash(7,28,116,292,[[0,'#655f639a'],[.19,'#4e494de5'],[.49,'#544e53e4'],[.68,'#625a601c'],[.98,'#554e54a3']]),1.03);
      line('M108.4 256 C102.9 288.6 76.1 339.1 110.3 374 C76.7 352.7 62 316.9 66 278 '+
        'C67.6 263 67.8 251 67.6 241.8 Q64.7 249.6 55.8 254.4 C68.5 237.4 65.9 203 68.7 172.7 Q70.3 122 56.3 94.8 C42 68 23.4 42.6 15.2 47.5 Q11.1 49.8 7.5 55.3',
        wash(70,63,95,357,[[0,'#4e484c49'],[.34,'#534e4eae'],[.62,'#565156db'],[1,'#504a4fff']]),.95);
    }

    function paintUnderLock(g){
      const {fill,line,wash}=brushLook(g);
      const d='M88 131 C104 158 103 212 88 237 Q76 258.4 66.7 264.1 '+
        'C74.2 247.4 75.5 217.6 74.2 193 C72 162 73 142 88 131Z';
      const shape=fill(d,wash(86,147,71,274,[[0,'#bfbbbc'],[.43,'#bebabc'],[.72,'#989397'],
        [.93,'#847e87'],[1,'#78717e']]));
      g.save();g.clip(shape);
      fill('M79 158 C81 227 82 253 48 276 Q92 260 91 201Z','#68616c55');
      fill('M78 212 C77 237 73 250 66.7 264 Q76 259 83 215Z','#ede7e724');
      line('M88 201 Q91 243 62 261','#534d5751',.65);
      g.restore();
      line(d,wash(74,163,78,266,[[0,'#544d5200'],[.45,'#524b5378'],[1,'#514b50ed']]),.89);
      blendCurtainRoot(g,42,126,83,55);
    }

    // The roots of the two inner returns are buried inside the cap.
    // Taper once in texture space, independently of facing and shading.
    function blendCurtainRoot(g,x,y,w,h){
      g.save();g.globalCompositeOperation='destination-in';
      g.fillStyle=stops(g.createLinearGradient(x,y,x,y+h),
        [[0,'#0000'],[.25,'#0001'],[.75,'#000c'],[1,'#000']]);
      g.fillRect(x,0,w,441);g.restore();
    }

    function paintCurtain(g){
      const {fill,line,wash}=brushLook(g);
      const edge='M85.1 124 C112 174 109.9 236 114.3 273 C118.3 308 127.6 347.5 114.1 375.8';
      const curve=edge+' C118.4 350 109 325 102 298 C89.7 251 79 186 85.1 124Z';
      const cut=fill(curve,wash(84,211,116,205,[[0,'#8f8b92'],[.25,'#b4b0b3'],[.56,'#cbc7c8'],
        [.85,'#c9c6c6'],[1,'#ada9ad']]));
      g.save();g.clip(cut);
      fill('M53 113 H135 V395 H52Z',wash(92,164,108,374,
        [[0,'#4a435064'],[.39,'#50484f40'],[.76,'#f5ebec12'],[1,'#47414b42']]));
      fill('M88 175 Q89 249 111 320 Q99 245 96 167Z','#584d5b3b');
      longFibre(g,'#fff9f65e',2.1,104,174,105,233,123.7,325,119,374.3);
      longFibre(g,'#f9f6f491',.69,104,223,109.1,279,118.5,318,118.1,354.7);
      longFibre(g,'#61596492',.84,101,184,99.2,267,118.7,306,117.2,363.5);
      longFibre(g,'#6960707a',.62,107.2,175,111,244.5,115,264.2,119.3,311);
      longFibre(g,wash(97,184,115,355,[[0,'#88caa500'],[.38,'#7bc29de4'],
        [.66,'#90cdaacf'],[1,'#a2d7b400']]),3.38,95,182,94,234.8,115.7,299.6,115.9,354);
      longFibre(g,'#abdebfaa',.88,98,195,96.4,239.8,112.8,289,112.7,316.6);
      longFibre(g,'#ccc5cb87',1.2,89,183,93.7,252,108.8,293,114.5,340);
      g.restore();
      line(curve,wash(99,153,113,368,[[0,'#514c5200'],[.33,'#514c5250'],[1,'#4e494ee0']]),.88);
      blendCurtainRoot(g,52,140,83,80);
    }

    // A slender lining behind each margin. Join it to the existing
    // outline well above its split and let the ends separate below it.
    function paintSilk(g,side){
      const {fill,line,wash}=brushLook(g);
      const west=side<0;
      const d=west?'M114 167 C129.8 245 137.4 286.4 133.6 345.8 '+
        'C130.1 301.9 113.4 288.4 108.8 226 Q106.3 190 114 167Z':
        'M99 154 C108.7 204 130.6 313.3 123.9 341.2 '+
        'C121.6 309.6 103 269.2 98 212 Q96 177 99 154Z';
      const cut=fill(d,wash(105,156,121,378,[[0,'#a099a3'],[.42,'#9a959e'],
        [.78,'#b1abaf'],[1,'#847f89']]));
      g.save();g.clip(cut);
      if(west){
        longFibre(g,'#60596575',3.6,117,205,119.4,253.5,132.2,325,133.6,345.8);
        longFibre(g,'#f0e9e896',1,123,210,129.6,266,135.7,307,133.6,345.8);
      }else{
        longFibre(g,'#564e5d7a',2.15,102,189,105.3,250.9,124.4,300.4,123.9,341.2);
        longFibre(g,'#eee7e67a',.81,110,213,116,266,126.2,311.3,123.9,341.2);
      }
      g.restore();
      line(d,wash(111,170,121,367,[[0,'#544f5700'],[.65,'#504b525e'],[1,'#49434eaa']]),.51);
    }

    function drawLongBack(r){
      if(!state.layerVisible['back hair'])return;
      for(const s of [-1,1]){
        const key=s<0?'west':'east';
        lookCut('long-rim-'+key,[s<0?-153:76,89,77,314],14,47,g=>paintSilk(g,s),
          (x,y)=>longPoint(r,x,y,3),{compact:[7,21]},s<0);
      }
      lookCut('long-mantle',[-152,15,304,424],39,62,paintLongBack,(x,y)=>longPoint(r,x,y),
        {compact:[18,27]});
      // Keep both under-locks behind the face and collar. The return on
      // the west is deliberately short. Only the main drape crosses
      // the shoulder and its edge is continuous all the way down.
      if(state.layerVisible['temple-west']!==false){
        lookCut('long-lock-west',[-115,122,70,163],15,36,paintUnderLock,
          (x,y)=>{
            // Keep the inward return connected to the temple. The two
            // roots coincide above the ear. Below it, expose a short
            // arc of the near tip instead of a horizontal sliver.
            const p=longPoint(r,x,y,2);
            const wrap=arSmoothstep((r.yaw-.024)/.77)*arSmoothstep((y-192)/71);
            const close=2.1*wrap*r.headScale;
            p[0]+=Math.cos(r.headRotation)*close;
            p[1]+=Math.sin(r.headRotation)*close;
            return p;
          },{compact:[8,17]},true);
      }
      if(state.layerVisible['temple-east']!==false){
        lookCut('long-lock-east',[54,113,76,287],17,51,paintCurtain,
          (x,y)=>longPoint(r,x,y,2),{compact:[8,23]});
      }
    }

    function paintLongTemple(g){
      const {fill,line,wash}=brushLook(g);
      const path='M-7.5 55.3 C-6.4 34.4 1.8 25.6 14.5 25.6 C58 25.6 103 75 110.6 140.2 '+
        'C113.6 185 109.1 227 91.3 248 C83 259.4 69 269 51.7 270.2 Q66.4 263.1 70.4 251.6 '+
        'Q61.5 257.7 55.4 257.3 C70.1 245.6 74.5 225.4 73.2 198 Q71.7 126 51.1 87.2 C44 68 30.8 56.1 22.7 54.6 Q2.1 42.2 -2.9 47.8 Q-6 50.2 -7.5 55.3Z';
      const edge=fill(path,wash(54,30,102,265,[[0,'#d8d4d3'],[.2,'#d4d0d0'],[.49,'#cfcaca'],
        [.66,'#c9c5c5'],[.88,'#b7b4b4'],[1,'#979395']]),'#494548',.92);
      g.save();g.clip(edge);
      fill('M20 27 Q88 46 99.6 147 Q107 224 80 265 C142 225 134 94 87 46 Q45 21 20 27Z',
        wash(87,36,115,245,[[0,'#f8f6f582'],[.28,'#eeeceb83'],[.66,'#bab5b696'],[1,'#766e739e']]));
      fill('M75 82 C113 127 109 213 88 247 Q102 204 96 144 Q92 103 75 82Z','#81797d1e');
      fill('M105 158 Q109 209 75 269 Q109 242 115 178 Q113 253 69 282 L120 291 L119 131Z',
        wash(109,128,108,233,[[0,'#69656b00'],[.5,'#69656b31'],[1,'#69656b58']]));
      fill('M64 104 Q78 156 76 183 Q76 201 81 227 Q77 218 75 210 Q78 236 86 245 C78 236 70 220 69 206 L57 104Z',
        wash(74,108,80,234,[[0,'#847b7d00'],[.45,'#9d969957'],[.83,'#eeebeb70'],[1,'#f7efef32']]));
      fill('M27 38 Q71 53 87 111 Q79 69 49 49 Q34 38 27 38Z','#fffdf986');
      fill('M48 46 C90 79 92 106 96 117 Q74 61 48 46Z','#ffffff45');
      fill('M69 85 L76 96 L79 96 Q89 112 90 127 L86 121 L86 124 L77 114 L77 110 L72 108Z',
        wash(72,88,83,116,[[0,'#e7fff405'],[.67,'#ebfff343'],[1,'#dcfff40c']]));
      fill('M89 115 Q106 158 94 206 Q103 144 89 115Z','#f4edec6a');
      fill('M105 157 C109 216 93 273 51 286 Q84 258 87 210 Q88 247 78 256 C100 235 105 209 105 157Z',
        wash(91,172,81,278,[[0,'#4f485306'],[.66,'#4f485334'],[1,'#423f488c']]));
      fill('M74 187 Q84 242 58 256 Q82 239 82 215Z',
        wash(76,185,66,256,[[0,'#655e6c00'],[.63,'#6259684a'],[1,'#50465314']]));
      fill('M79 204 C83 230 75 260 51 269 Q71 257 75 241 Q76 244 74 247 Q85 225 79 204Z','#eee9e793');
      fill('M71 266 C84 255 94 225 98 205 Q94 248 71 266Z','#d6cecb92');
      fill('M94 178 C94.5 224 84 249 54 272 C88 254 97 211 94 178Z',
        wash(94,181,62,271,[[0,'#eee5e400'],[.69,'#f4efeb77'],[1,'#ccc5c500']]));
      line('M86.4 197.4 Q85.1 234.2 70.4 251.6',wash(86,197,70,252,
        [[0,'#6c637300'],[1,'#504854a7']]),.69);
      line('M76 73 C101 113 116 193 92 238',wash(93,72,96,237,[[0,'#827b7f00'],[.26,'#746e7235'],[.76,'#504e5278'],[1,'#474348ae']]),.72);
      longFibre(g,'#fff9f769',1.45,92,108,101.1,145,99,184,90,211);
      longFibre(g,'#60596a69',.75,87,118,95.8,168,89.6,194.3,85.7,220);
      longFibre(g,'#fffaf781',.83,81.7,161.4,86,206.8,74.4,240.4,59,254.5);
      longFibre(g,'#675e6773',.63,103.2,180,101.1,221,91.2,251.4,64.6,266.9);
      longFibre(g,'#fff9f484',.9,102,174.1,99.3,215,90,249.3,65.2,265.1);
      longFibre(g,'#d4cfce98',1.44,105.2,175,106.5,216,90,249.4,76,261);
      line('M28 39 Q65 50 88 96','#fffdf88c',.77);
      fill('M-7.1 54 Q1 32.7 22.7 35.1 C7.8 35.7 1.7 39.9 -7.1 54Z','#706970ad');
      fill('M-5 47 Q3.2 30.6 15.3 32 Q8 33.1 3 39Z','#99929557');
      g.restore();
      line(path,'#504d4f',.64);
    }

    function drawLongFront(r,temple){
      if(!state.layerVisible['front hair'])return;
      const shade=temple?.shadow;
      // The ribbon style has its part painted into the two temple
      // curves. A bob core over them would leave a straight clipped tip.
      const hairline=key=>{
        const spec=boundHair.get(key);
        if(!spec||state.layerVisible[key]===false)return;
        const {cols,rows,flow,compact}=hairGrid(spec,spec.rect);
        // The painted split sits slightly above the old root masks.
        // Tuck their upper edge underneath it. The curve meeting the
        // forehead must still register with the original bang artwork.
        const project=(x,y)=>crownPoint(r,spec,x,y-3.7*(1-arSmoothstep((y-48)/10)));
        renderer.surface(key,spec.plane,spec.rect,cols,rows,project,{aa:true,shadow:shade,flow,compact});
      };
      // The shadow wedges terminate behind the part's outer stroke.
      // Let the two temple plates clip their oblique ends on a turn.
      hairline('ridge-west');hairline('ridge-east');
      for(const s of [-1,1]){
        const west=s<0,name=west?'west':'east';
        if(state.layerVisible['temple-'+name]===false)continue;
        const spec=capTuning.get('temple-'+name);
        const map=(x,y)=>{
          const t=1-(1-arSmoothstep((y-45)/75))*(1-arSmoothstep((Math.abs(x)-31)/60));
          // Beyond the temple only q contributes. Evaluating the bob's
          // free tip there would extrapolate a short-hair spring.
          const p=t<1?crownPoint(r,spec,CX+x,y):[0,0,1,1];
          const q=longPoint(r,x,y,1);
          // At jaw level the loose side changes from a temple to a
          // free-hanging ribbon. Travel with its own spring below here.
          if(west&&y>195){
            const free=longPoint(r,x,y,2);
            const weight=arSmoothstep((y-195)/130);
            q[0]=mix(q[0],free[0],weight);
            q[1]=mix(q[1],free[1],weight);
          }
          const tip=arSmoothstep((y-126)/109);
          const release=west?1-arSmoothstep((y-220)/139):1;
          const near=arSmoothstep((-s*r.yaw-.11)/.66);
          const curl=tip*release*arSmoothstep((119-Math.abs(x))/60);
          const pull=curl*((west?8.4:13.4)*r.sinYaw+2.4*r.dz*s);
          // The long style has open eye corners, not a second brow lock.
          const clear=s*(west?5.2:2.4)*(1-.68*near)*arSmoothstep((y-122)/63)*
            (1-arSmoothstep((y-201)/53))*arSmoothstep((109-Math.abs(x))/33);
          const settle=arSmoothstep(-s*r.yaw)*(1-arSmoothstep((y-36)/73))*arSmoothstep((Math.abs(x)-4)/34)*5.55;
          const c=Math.cos(r.headRotation)*r.headScale,si=Math.sin(r.headRotation)*r.headScale;
          p[0]=mix(p[0],q[0]+(pull+clear)*c,t)-settle*si;
          p[1]=mix(p[1],q[1]+(pull+clear)*si,t)+settle*c;
          p[2]=mix(p[2],q[2],t);
          return p;
        };
        const rect=west?[-136,20,151,366]:[-15,20,135,282];
        // Contract the columns below the parting to the painted strip.
        // Crossing the cheek centre with a free tip used to interpolate
        // both sides' opposite velocities over empty space.
        const flow=west?(u,v)=>{
          const f=arSmoothstep((v-.13)/.36);
          const tip=arSmoothstep((v-.71)/.29);
          return [u*(1-.46*f-.07*tip),v];
        }:null;
        lookCut('long-temple-'+name,rect,30,west?77:59,west?paintLeftDrape:paintLongTemple,
          map,{compact:[14,west?36:28],receiver:true,shadow:shade,flow,
            contact:shade?{dx:-s*1.45-.43*r.yaw,dy:1.3+.65*r.dz,alpha:.118,
              start:west?.28:.34,end:west?.47:.57}:null},west);
      }
    }

    function paintKnot(g){
      const {fill,line,wash}=brushLook(g);
      const blue=wash(-23,0,23,0,[[0,'#525970'],[.16,'#424a60'],[.44,'#292f42'],[.55,'#1b2235'],[.85,'#444d63'],[1,'#51566a']]);
      const silk=wash(-20,0,20,1,[[0,'#edf2fc'],[.38,'#c1c5d4'],[.53,'#858d9c'],[.86,'#e1e6ef'],[1,'#f9fbff']]);
      for(const s of [-1,1]){
        g.save();g.scale(s,1);
        const loop=fill('M2 -3 Q11 -7.5 20.3 -10.2 Q24 -10.9 23.7 -6 L22.8 6.2 Q22.7 9.2 19.2 8.2 C12 6.6 6 3.3 2 2.8Z',
          blue,'#222431',.95);
        g.save();g.clip(loop);
        fill('M2 -1 L25 -4.85 V.35 L2 .65Z',silk);
        fill('M3 .1 L19 5.7 L9 4.6Z','#10172793');
        fill('M5 -2 Q15 -5 22 -9 Q19 -5 5 -2Z','#66708680');
        line('M22 -8 Q21 -3 21 7','#bfc5d47f',.7);
        g.restore();
        g.restore();
      }
      fill('M-4.3 -3.4 Q-.8 -4.9 3.5 -3.6 L4.2 2.3 Q.5 4.7 -4 2.7Z',
        wash(-4,0,4,0,[[0,'#242536'],[.25,'#5a5e75'],[.6,'#363b4c'],[1,'#161928']]),'#202232',.8);
      line('M-2.7 -2.8 L-2.4 1.1','#aaa9c292',.94);
    }

    function paintRibbonEnd(g){
      const {fill,line,wash}=brushLook(g);
      const tail=fill('M0 0 C5 8 7 14 11 26 L27 14 C17 10 12 5 4 -1Z',
        wash(6,0,21,23,[[0,'#171d2b'],[.51,'#373e52'],[.92,'#494d5e'],[1,'#666d7d']]),'#222735',.91);
      g.save();g.clip(tail);
      fill('M1 1 L2 -2 L23 19 L19 23Z',wash(2,2,22,19,[[0,'#686c7c'],[.36,'#d5d9e4'],[1,'#fbfcff']]));
      line('M11 23 L16 18 M21 16 L25 14','#7e83965e',.76);
      g.restore();
    }

    function paintDrop(g){
      const {fill,line,wash}=brushLook(g);
      line('M0 1 Q-.4 9 .4 27 M.4 30 L.4 37','#6d5243',1.09);
      line('M.25 1 L.79 26 M.78 30 L.83 37','#fff0cb',.41);
      fill('M.35 24 L2.5 28 L.5 32.1 L-1.6 28.1Z','#f6e9d7','#766057',.75);
      fill('M.5 35 Q2.6 42 3 49 L.49 53.3 L-2.2 49 Q-1.7 42 .5 35Z',
        wash(-2,0,3,0,[[0,'#99786c'],[.25,'#e3c7b0'],[.6,'#fffce9'],[1,'#957b71']]),'#665455',.82);
      fill('M.5 38 L2.54 49.1 L.5 52.7Z','#b29793');
      line('M-.5 42.5 L-.99 48.4','#fffbe8',.86);
      fill('M.33 26 L1.37 28 L.4 29.5 L-.58 28Z','#fff');
    }

    function drawHairRibbon(r){
      if(!state.layerVisible['front hair'])return;
      // The knot is stitched to the right curtain. Use the same local
      // surface as the fabric beneath it, including vertical pitch.
      const [x0,y0]=longPoint(r,71.6,121.2,1);
      const width=.831*r.headScale*(1-.19*Math.max(0,r.yaw)+.044*Math.max(0,-r.yaw));
      const turn=r.headRotation+.127+r.yaw*.08;
      const shift=Math.tanh(r.ribbonA/13);
      const contact=state.fringeShadow?{dx:.9-.75*r.yaw,dy:1.5+.35*r.pitch,
        alpha:.19,start:0,end:.21}:null;
      const map=(angle)=>{const c=Math.cos(angle),s=Math.sin(angle);
        return (x,y)=>[x0+c*x*width-s*y*r.headScale,y0+s*x*width+c*y*r.headScale,1,1];
      };
      const drift=shift*.13-phys.sideLAngle*.009;
      lookCut('navy-drop',[-5,-2,10,58],4,15,paintDrop,map(.12*turn-.035+drift+phys.cherryAngle*.013),{compact:[3,9]});
      for(const s of [-1,1]){
        const bend=-turn*.21+s*.035+drift*.68;
        const at=map(turn);
        lookCut('navy-tail-'+(s<0?'west':'east'),[s<0?-30:-2,-3,32,32],10,12,paintRibbonEnd,(x,y)=>{
          const theta=bend*arSmoothstep((y+1)/26)*.63;
          return at(x-y*theta,.97*y+x*theta);
        },{compact:[5,7],contact},s<0);
      }
      lookCut('navy-knot',[-26,-13,52,25],13,6,paintKnot,map(turn),{compact:[7,4],contact});
    }
