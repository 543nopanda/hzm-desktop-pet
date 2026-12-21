    // The silver half-rim rests below the eye. Both lenses use the
    // projected sockets, so neither a wink nor a gaze offset moves it.
    function initAccessories(opts){
      const glasses=document.getElementById('silver-glasses');
      const shades=document.getElementById('sun-glasses');
      const pin=document.getElementById('star-pin');
      const repaint=()=>{
        if(state.routine?.paused&&state.routine.frame)
          drawHeldFrame(document.getElementById('live2d-canvas'),state.routine.frame);
      };
      const set=(wear,on)=>{
        state.eyewear=wear;
        state.starPin=on;
        glasses.setAttribute('aria-pressed',String(wear===1));
        shades.setAttribute('aria-pressed',String(wear===2));
        pin.setAttribute('aria-pressed',String(on));
        repaint();
      };
      glasses.onclick=()=>set(state.eyewear===1?0:1,state.starPin);
      shades.onclick=()=>set(state.eyewear===2?0:2,state.starPin);
      pin.onclick=()=>set(state.eyewear,!state.starPin);
      const style=opts.get('glasses');
      set(style==='sun'?2:style==='silver'||style==='1'?1:0,opts.get('pin')==='1');
    }

    // Pupil spacing is the scale reference. The lower edge drops just
    // over 0.3 of that spacing. The colourless upper edge has no frame.
    function paintSpectacle(g,west){
      const {fill,line,wash}=brushLook(g);
      const rim='M-29 10 C-27.5 20.3 -11.8 28.76 2.95 28.02 '+
        'C17.6 27.44 27.58 20.5 29.28 11.95 Q30.1 7.7 29.56 1.6';
      const shade=wash(-26,2,27,17,[[0,'#766868'],[.23,'#907f80'],[.52,'#9a8889'],
        [.78,'#807372'],[1,'#696166']]);
      const silver=wash(-25,10,26,9,[[0,'#dcd9d6'],[.29,'#fffdf8'],[.56,'#eee9e8'],
        [.77,'#fffef9'],[1,'#e1dcdc']]);
      // Only leave a blush reflection low on the lens. There is no
      // opaque lens surface over the iris or the upper lashes.
      const glass=fill(rim+' C27 -22 -26.6 -25.5 -29 10 Z',
        wash(0,-7,1,28,[[0,'#fdfff900'],[.63,'#f9fffa07'],[1,'#fffaf33c']]));
      g.save();g.clip(glass);
      g.translate(west?18:-19,11);
      g.transform(1,0,west?.54:-.54,1,0,0);
      fill('M-4.5 -12 H-1 L-2.9 16 L-5.5 20Z','#fffdfa24');
      fill('M.1 6 H1 L1.6 13 L0 15Z','#fffefd45');
      g.restore();
      g.save();g.translate(.12,1.62);
      line(rim,'#99595d20',2.3);g.restore();
      // A short lug at the hinge tucks into the moving temple.
      fill('M29.22 3.1 L32.7 3.62 Q33.63 4.19 32.8 5.45 L29.24 7.36 Z',
        '#e0ddda','#74686b',.65);
      line('M30.76 4.45 L32.05 4.53','#fffdf6',.74);
      line(rim,shade,2.08);
      line(rim,silver,.99);
      line('M9.1 27.4 Q14.2 26.61 18.15 24.71','#fffdfa',1.06);
      // Each pad owns its short upright. The bridge ends underneath.
      const pad='M-29.12 10.56 C-28.5 7.45 -27.52 7.87 -27.82 5.49 '+
        'Q-28.22 2.44 -27.86 .33';
      line(pad,'#72666a',2.07);line(pad,'#f0eeeb',.89);
      fill('M-29.71 7.21 Q-29.6 5.82 -28.17 6.37 Q-25.9 7.41 -26.88 10.52 '+
        'Q-27.62 12.09 -28.91 11.73 Q-30.12 11.32 -29.71 7.21Z','#ddd9d7','#917f81',.64);
      line('M-28.8 7.82 L-28.65 9.89','#fffdf7',.82);
    }

    function paintBridge(g){
      const {line,wash}=brushLook(g);
      const arch='M-15.4 9.71 C-14.02 3.12 14.02 3.12 15.4 9.71';
      line('M-15.4 11.3 C-14 4.71 14 4.71 15.4 11.3','#ac6a6e25',2.41);
      line(arch,'#72656b',2.41);
      line(arch,wash(-16,6,16,7,[[0,'#c3c0c2'],[.47,'#fffefb'],[1,'#d9d6d6']]),1.21);
    }

    function spectaclePose(r,f){
      const centres=[f.a,f.b].map((socket,i)=>{
        const [x,y]=MANIFEST.eyes[i?'l':'r'].center;
        return {x:x+socket.x+2.52*r.yaw,y:y+socket.y+2.57-1.15*r.pitch,
          width:socket.scale,side:i?1:-1};
      });
      const [a,b]=centres;
      const theta=Math.atan2(b.y-a.y,b.x-a.x);
      const c=Math.cos(theta),s=Math.sin(theta);
      const distance=Math.hypot(b.x-a.x,b.y-a.y);
      const height=1.023-.053*r.pitch*r.pitch-.021*r.yaw*r.yaw;
      // Solve the bridge and both half rims on a common eyeline. Project
      // its centre toward the nose, limiting the eyeside compression.
      const span=distance*.342;
      const pivot=(distance-span)*a.width/(a.width+b.width)+span*.5;
      const u=pivot+arClamp((f.nose[0]-(a.x+c*pivot))*.22,-2.12,2.12);
      a.width=(u-span*.5)/29;
      b.width=(distance-u-span*.5)/29;
      const bridge={x:a.x+c*u,y:a.y+s*u,width:span/30};
      const map=p=>(x,y)=>r.head(p.x+c*x*p.width-s*y*height,p.y+s*x*p.width+c*y*height);
      return {centres,bridge,map};
    }

    function drawEyewear(r,f){
      if(state.eyewear===2)return drawShades(r,f);
      const {centres,bridge,map}=spectaclePose(r,f);
      lookCut('silver-bridge',[-18,1,36,14],1,1,paintBridge,map(bridge));
      for(const p of centres){
        const west=p.side<0;
        lookCut(west?'silver-west':'silver-east',[-36,-20,72,54],1,1,
          g=>paintSpectacle(g,west),map(p),{},west);
      }
    }

    // A small enamel slide on the opposite side of the navy ribbon.
    // The long axis is pinned to the sweeping lock, with an independently
    // hinged charm. Both use the same pivot even when the pose is held.
    function paintStarSlide(g){
      const {fill,line,wash}=brushLook(g);
      const brass=wash(-14,6,11,-9,[[0,'#af7144'],[.18,'#ffd492'],[.33,'#fff5cf'],
        [.61,'#d79954'],[.81,'#fff3bc'],[1,'#bc7143']]);
      const bar='M-18 1.8 Q-20 0 -17.7 -2 Q-5 -4 13 -1.55 Q16.9 0 13 1.58 Q-3 3.1 -18 1.8Z';
      fill(bar,brass,'#724d43',.95);
      line('M-15 0 Q-1 -1 12 .1','#806141',1);
      const star='M-.7 -10.3 Q0 -11.2 .71 -10.23 L3.4 -4 L10.2 -3.2 Q11 -3 10.52 -2.1 '+
        'L5.66 2.7 L6.84 9.05 Q6.9 10 5.9 9.58 L0 6.45 L-6.2 9.45 Q-7.17 9.8 -6.81 8.7 '+
        'L-5.5 2.5 L-10.4 -2.3 Q-11 -3 -10 -3.36 L-3.32 -4.2Z';
      g.save();g.translate(-5,-.6);g.rotate(.16);
      fill(star,brass,'#805a42',1.06);
      g.scale(.765,.765);
      fill(star,wash(-4,-7,6,10,[[0,'#fffbe1'],[.63,'#ffd77e'],[1,'#eba751']]),'#d0984c',.63);
      fill('M0 -10 L0 .5 L-10 -3.1 L-3.5 -4 Z','#fffbe4db');
      fill('M0 .5 L10 -3.15 L5.3 2.5 L6.3 8.65 Z','#d98b3375');
      line('M-7.3 -2.28 L-2.1 -2.95 L-.8 -6.65','#fff',1.23);
      g.restore();
      g.save();g.translate(8,-3.55);g.scale(.52,.52);g.rotate(-.14);
      fill(star,'#ffe3a3','#86543c',1.77);
      g.scale(.74,.74);
      fill(star,wash(1,-8,2,8,[[0,'#f4ffed'],[.53,'#9ce2c8'],[1,'#50a996']]),'#997351',.96);
      g.restore();
      fill('M-17 -1.6 A1.68 1.68 0 1 0 -17 1.76 A1.68 1.68 0 1 0 -17 -1.6','#fffdf1','#966344',.48);
    }

    function paintPearl(g){
      const {line,fill}=brushLook(g);
      line('M0 0 V7.5','#835139',1.13);
      line('M-.12 0 V7.5','#ffe3a3',.58);
      const shell=stops(g.createRadialGradient(-1.22,9,.1,.48,10.1,3.92),
        [[0,'#fff'],[.4,'#fff5e6'],[.76,'#eabd9d'],[1,'#997464']]);
      fill('M-3 10.1 A3 3 0 1 0 3 10.1 A3 3 0 1 0 -3 10.1',shell,'#8e674e',.68);
      line('M-.35 6.48 L.43 6.48','#f4d79f',1.53);
    }

    function drawStarPin(r){
      if(!state.layerVisible['front hair'])return;
      const key=capTuning.get('temple-west');
      const point=(x,y)=>state.hairStyle==='long'?longPoint(r,x,y,1):crownPoint(r,key,CX+x,y);
      const [x0,y0]=point(-76,130),[x1,y1]=point(-70,143);
      const angle=Math.atan2(y1-y0,x1-x0)-Math.PI/2-.53;
      const width=r.headScale*(1-.264*Math.max(0,-r.yaw)+.05*Math.max(0,r.yaw));
      const at=(ox,oy,t)=>(x,y)=>[ox+Math.cos(t)*x*width-Math.sin(t)*y*r.headScale,
        oy+Math.sin(t)*x*width+Math.cos(t)*y*r.headScale,1,1];
      const pin=at(x0,y0,angle);
      const [u,v]=pin(-4.7,5.6);
      const swing=.22*r.headRotation+.16*Math.tanh(phys.sideRAngle/7)-.06*Math.tanh(r.ribbonA/12);
      const contact=state.fringeShadow?{dx:.75-.74*r.yaw,dy:1.5+.25*r.pitch,alpha:.23,start:0,end:.1}:null;
      lookCut('star-pearl',[-5,-2,10,18],1,1,paintPearl,at(u,v,swing));
      lookCut('star-pin',[-22,-14,40,27],1,1,paintStarSlide,pin,{contact});
    }

    // Studio condenser microphone overlay for AI cover singing mode.
    // All mechanical joints are physically connected in a shared local frame:
    //   capsule (0,0) -> body (0,4..61) -> XLR plug/boot (0,61..84) -> cable -> off-frame
    //   inner sleeve (y=30..44) <-4 elastic cords-> outer shock cage (x=±26, y=26..48)
    //   right pillar (26,36..48) -> twin mounting bridge -> hinge knuckle (30,56) <- boom arm -> off-frame
    //   boom arm clamp (52,116) -> continuous gooseneck -> ferrule clip (-34,6) -> pop filter rim (-34,-14)
    function paintSingMic(g){
      const {fill,line,wash}=brushLook(g);
      const collarGrad=wash(-16,0,16,0,[[0,'#8f9aa7'],[.32,'#f6f2e9'],[.6,'#c8ccd1'],[.88,'#6f7b89'],[1,'#a3adb8']]);
      const brassGrad=wash(-6,-6,6,6,[[0,'#fae4b2'],[.45,'#d4a25e'],[1,'#7d542e']]);

      // 1. Shielded XLR cable draping from strain-relief boot (0,84) behind boom clamp.
      line('M0 82 C1 108 32 114 48 122 C66 132 76 178 90 234','#141a22',4.2);
      line('M-1 82 C0 107 31 113 47 121 C65 131 75 177 88.8 234','#4b5a6b88',1.0);

      // 2. Main boom arm shaft entering directly inside hinge knuckle (30,56).
      const armGrad=wash(28,54,98,236,[[0,'#3b4a5e'],[.35,'#263241'],[.78,'#18202c'],[1,'#131922']]);
      line('M30 56 L96 234',armGrad,10.8);
      line('M26.6 57.2 L92.6 235.2','#768ba377',1.55);
      line('M33.6 54.6 L99.6 232.6','#0c1118aa',1.5);

      // 3. Pop-filter C-clamp wrapping around boom arm at (52,116) + continuous gooseneck.
      // Draw gooseneck BEHIND the clamp boss and ending cleanly inside clip (-34,6).
      const neckPath='M46 115 C10 116 -42 92 -44 46 C-45 26 -39 14 -34 6';
      line(neckPath,'#18202b',4.6);
      line(neckPath,'#3a4859',2.8);
      line(neckPath,'#7c90a666',.95);
      // Ribbed gooseneck segments along the curve for studio hardware realism.
      g.save();
      g.strokeStyle='#0f151d66';g.lineWidth=1.1;g.setLineDash([1.6,2.8]);
      line(neckPath,'#0f151d77',3.9);
      g.restore();

      // Solid C-clamp collar wrapping completely around the boom arm at (52,116).
      g.save();
      g.translate(52,116);
      g.rotate(-0.355);
      fill('M-8 -8 L8 -8 L8 8 L-8 8 Z','#253140','#0e141c',1.15);
      line('M-6.2 -5.8 L6.2 -5.8','#859ab077',1.05);
      // Front gooseneck mounting boss at clamp's left edge.
      fill('M-13 -4.5 L-7 -4.5 L-7 4.5 L-13 4.5 Z','#2e3c4e','#0e141c',.95);
      // Right brass tightening thumbscrew.
      fill('M8 -3 L14 -3 L14 3 L8 3 Z','#b6884a','#523821',.8);
      fill('M14 -5.5 L18.5 -5.5 Q20.5 0 18.5 5.5 L14 5.5 Z',brassGrad,'#4e3520',.85);
      g.restore();

      // 4. Shock-mount BACK outer cage arcs & back elastic suspension cords (behind mic body).
      g.strokeStyle='#18202b';g.lineWidth=3.6;
      g.beginPath();g.ellipse(0,26,26,6.5,0,Math.PI,Math.PI*2);g.stroke();
      g.beginPath();g.ellipse(0,48,26,6.5,0,Math.PI,Math.PI*2);g.stroke();
      g.strokeStyle='#4d5f75';g.lineWidth=1.2;
      g.beginPath();g.ellipse(0,26,26,6.5,0,Math.PI,Math.PI*2);g.stroke();
      g.beginPath();g.ellipse(0,48,26,6.5,0,Math.PI,Math.PI*2);g.stroke();
      // Back suspension cords linking rear ring to inner sleeve.
      line('M-24.5 23 L-15.5 32','#3d4f63',1.15);
      line('M24.5 23 L15.5 32','#3d4f63',1.15);
      line('M-24.5 45 L-15.5 42','#3d4f63',1.15);
      line('M24.5 45 L15.5 42','#3d4f63',1.15);

      // 5. Mic bottom XLR socket & rubber strain-relief boot (joined directly to body bottom y=61).
      fill('M-6.8 59 L6.8 59 L5.8 75 L-5.8 75 Z','#242f3d','#0f141c',1.0);
      line('M-3.2 61 L-2.8 73.5','#7d92a855',1.1);
      fill('M-4.6 74 L4.6 74 L3.3 84 Q0 85.2 -3.3 84 Z','#18202b','#0c1016',.9);

      // 6. Condenser cylindrical body (x=-14.5..14.5, y=4..61).
      const bodyGrad=wash(-14.5,0,14.5,0,[[0,'#222c38'],[.24,'#4d5f75'],[.46,'#64778e'],[.66,'#313f50'],[.9,'#18202c'],[1,'#283342']]);
      fill('M-14.5 4 L14.5 4 L13.8 58 Q0 63.5 -13.8 58 Z',bodyGrad,'#121822',1.2);
      line('M-7.2 7 L-6.8 57','#dbe6f233',2.2);
      line('M10.8 7 L10 56','#0d121a55',2.0);
      // Recessed mint-teal studio power indicator LED at (0,15).
      const ledHalo=stops(g.createRadialGradient(0,15,.4,0,15,6.2),
        [[0,'#9fffe6aa'],[.45,'#64d8be44'],[1,'#64d8be00']]);
      g.fillStyle=ledHalo;g.beginPath();g.arc(0,15,6.2,0,Math.PI*2);g.fill();
      fill('M-2.2 15 A2.2 2.2 0 1 0 2.2 15 A2.2 2.2 0 1 0 -2.2 15','#b9fff0','#2d6d63',.55);

      // Inner clamping sleeve hugging cylinder (y=30..44) with 4 anchor lugs.
      const sleeveGrad=wash(-16.2,0,16.2,0,[[0,'#1c2430'],[.28,'#3a495c'],[.55,'#2a3645'],[.9,'#141b24'],[1,'#222d3b']]);
      fill('M-16.2 30 Q0 32.6 16.2 30 L16.2 44 Q0 46.6 -16.2 44 Z',sleeveGrad,'#0f151e',1.0);
      line('M-14.5 31.2 Q0 33.4 14.5 31.2','#6f849c55',.9);
      for(const [lx,ly] of [[-16.2,32],[-16.2,42],[16.2,32],[16.2,42]]){
        fill(`M${lx-1.6} ${ly} A1.6 1.6 0 1 0 ${lx+1.6} ${ly} A1.6 1.6 0 1 0 ${lx-1.6} ${ly}`,'#9aa8b8','#242f3c',.55);
      }

      // Champagne-silver neck collar (y=1..6.5).
      fill('M-15.6 1.2 Q0 -0.6 15.6 1.2 L15.2 6.8 Q0 5.4 -15.2 6.8 Z',collarGrad,'#4e5866',.8);

      // 7. Acoustic mesh capsule head (x=-15.6..15.6, y=-38..2).
      const capGrad=wash(-15.6,-16,15.6,-12,[[0,'#8c97a3'],[.28,'#eef2f5'],[.52,'#d5dbe2'],[.78,'#8c96a3'],[1,'#6a7482']]);
      const cap='M-15.4 2 L-15.8 -18 C-15.8 -33.5 -9.3 -38.5 0 -38.5 C9.3 -38.5 15.8 -33.5 15.8 -18 L15.4 2 Z';
      const capPath=fill(cap,capGrad,'#3e4959',1.15);
      g.save();g.clip(capPath);
      const coreShade=stops(g.createRadialGradient(-2,-20,2,0,-19,17),
        [[0,'#2c374752'],[.62,'#1e273440'],[1,'#1e273408']]);
      g.fillStyle=coreShade;g.fillRect(-18,-42,36,46);
      g.strokeStyle='rgba(42,52,66,.29)';g.lineWidth=.62;
      g.beginPath();
      for(let i=-46;i<=46;i+=4.2){
        g.moveTo(i,-44);g.lineTo(i+24,6);
        g.moveTo(i,-44);g.lineTo(i-24,6);
      }
      g.stroke();
      // Left metallic rim sheen + subtle top dome glint.
      line('M-11 -30 C-12 -23 -12 -10 -11 0','#ffffff77',2.4);
      fill('M-8 -34.5 Q-2 -37.2 4 -35 Q-1 -31.8 -8 -31.8 Z','#ffffffaa');
      g.restore();
      // Side reinforcement rails & horizontal center band.
      line('M-15.6 -17 L-15.2 1.5','#cdd4dc99',1.35);
      line('M15.6 -17 L15.2 1.5','#5b677799',1.35);
      fill('M-16.3 -18.5 Q0 -19.8 16.3 -18.5 L16.3 -15.3 Q0 -16.6 -16.3 -15.3 Z',collarGrad,'#4e5866',.65);

      // 8. Shock-mount FRONT cage: rigid side pillars, front crisscross elastic cords, front arcs.
      // Crisscross elastic cords visibly anchored to inner sleeve lugs (±16.2,32/42) and outer pillars (±25.5,26/48).
      line('M-25.5 27 L-16.2 42','#889fb5',1.15);
      line('M-25.5 47 L-16.2 32','#5d7389',1.15);
      line('M25.5 27 L16.2 42','#889fb5',1.15);
      line('M25.5 47 L16.2 32','#5d7389',1.15);
      // Rigid vertical side pillars joining upper and lower cage rings at (±26,26)..(±26,48).
      line('M-26 26 L-26 48','#19212d',4.0);
      line('M-26.6 26 L-26.6 48','#6a7f96',1.1);
      line('M26 26 L26 48','#19212d',4.0);
      line('M25.4 26 L25.4 48','#6a7f96',1.1);
      // Front cage arcs joining seamlessly into pillars at (±26,26) and (±26,48).
      g.strokeStyle='#18202b';g.lineWidth=3.8;
      g.beginPath();g.ellipse(0,26,26,6.5,0,0,Math.PI);g.stroke();
      g.beginPath();g.ellipse(0,48,26,6.5,0,0,Math.PI);g.stroke();
      g.strokeStyle='#5d7188';g.lineWidth=1.2;
      g.beginPath();g.ellipse(0,26,26,6.5,0,0,Math.PI);g.stroke();
      g.beginPath();g.ellipse(0,48,26,6.5,0,0,Math.PI);g.stroke();

      // 9. Solid right-side rigid mounting bridge -> hinge knuckle at (30,56) (where boom arm enters).
      fill('M24.2 34 L28.2 34 L34.2 54 L26 56 Z','#253140','#0f151e',1.0);
      line('M25.6 36 L30.8 53','#7d92a866',.95);
      // Hinge knuckle centered exactly at (30,56) + chamfered brass locking thumbscrew.
      fill('M22.5 56 A7.5 7.5 0 1 0 37.5 56 A7.5 7.5 0 1 0 22.5 56','#232f3d','#0d131a',1.1);
      g.save();g.translate(30,56);
      fill('M-5.2 0 A5.2 5.2 0 1 0 5.2 0 A5.2 5.2 0 1 0 -5.2 0',brassGrad,'#523821',.9);
      line('M-2.2 -2.2 L2.2 2.2','#5e4128bb',.85);
      line('M-2.2 2.2 L2.2 -2.2','#5e4128bb',.85);
      g.restore();

      // 10. Translucent studio pop-filter hoop seated directly inside ferrule clip at (-34,6).
      g.save();
      g.translate(-34,-14);
      g.rotate(-.08);
      g.fillStyle='rgba(20,28,40,.13)';
      g.beginPath();g.ellipse(0,0,11.5,20.5,0,0,Math.PI*2);g.fill();
      g.save();
      g.beginPath();g.ellipse(0,0,11.5,20.5,0,0,Math.PI*2);g.clip();
      g.strokeStyle='rgba(202,218,234,.18)';g.lineWidth=.55;
      g.beginPath();
      for(let y=-22;y<=22;y+=3.4){g.moveTo(-13,y);g.lineTo(13,y);}
      g.stroke();
      g.restore();
      g.strokeStyle='#1d2734';g.lineWidth=2.6;
      g.beginPath();g.ellipse(0,0,11.5,20.5,0,0,Math.PI*2);g.stroke();
      g.strokeStyle='#7b90a888';g.lineWidth=.85;
      g.beginPath();g.ellipse(-.4,-.3,11.0,20.0,0,Math.PI*.9,Math.PI*1.85);g.stroke();
      g.restore();
      // Solid mounting ferrule welded over gooseneck end & hoop bottom at (-34,6).
      fill('M-38.2 3.2 L-29.8 3.2 L-30.8 11.4 L-37.2 11.4 Z','#24303e','#0e141c',.95);
      line('M-36.6 5.2 L-31.4 5.2','#89a0b888',.85);
    }

    function drawSingMic(r,f,amount){
      const a=arSmoothstep(arClamp(amount,0,1));
      if(a<=.002)return;
      const slide=1-a;
      const ox=CX+62-r.yaw*6.0-r.chest*2.8+slide*58;
      const oy=322-r.pitch*3.2+r.dip*.18+slide*94;
      const angle=-.40+r.yaw*.025;
      const c=Math.cos(angle),s=Math.sin(angle);
      const sc=.92;
      const map=(x,y)=>[ox+(c*x-s*y)*sc,oy+(s*x+c*y)*sc,1,a];
      lookCut('sing-mic',[-58,-50,168,290],1,1,paintSingMic,map);
    }
