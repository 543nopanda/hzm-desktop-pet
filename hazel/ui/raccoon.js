    // The tail is hidden behind hair and ornaments. Integrate a tangent
    // along the centreline so the rings bend without changing length or
    // sliding along it. The sewn end shares its point with the hat body.
    const raccoonLength=211;
    function raccoonTailRoot(r,cap){
      // The attachment point is on the back half of the fur, above
      // the nape. A left turn reveals the rings behind the near ear.
      return cap(91-54*r.sinYaw,73);
    }

    function raccoonTail(r,cap){
      const [x0,y0]=raccoonTailRoot(r,cap);
      const twin=state.hairStyle==='twin';
      const roll=r.headRotation,scale=r.headScale;
      // The three spring positions are delayed versions of the same
      // turn. Interpolate their angles along the fur. Subtracting two
      // neighbouring springs amplified the moment they reversed.
      const rest=(-.58*r.az-3.6*r.yaw)*state.physGain;
      const root=.13*Math.tanh((phys.rootAngle-rest)/16);
      const middle=.245*Math.tanh((phys.midAngle/1.08-rest)/17);
      const tip=.368*Math.tanh((phys.tipAngle/(1.08*1.12)-rest)/18);
      const chain=[],edges=[];
      const steps=52,ds=raccoonLength/steps;
      let x=x0,y=y0;
      for(let i=0;i<=steps;i++){
        const t=i/steps;
        const mid=arSmoothstep(t/.76),end=arSmoothstep((t-.42)/.58);
        // Turn the initial tangent with the rear of the cap. Gravity
        // dominates the tip and the two bends recover at different times.
        const side=twin?.14:.028;
        const bias=side*(1-end)-.335*r.yaw*(1-.54*end);
        const wave=arSmoothstep(t/.36)*mix(mix(root,middle,mid),tip,end);
        const angle=.77+bias-.68*mid-.43*end-roll*(1-.91*mid)+wave;
        const s=Math.sin(angle),c=Math.cos(angle);
        const width=1-.078*r.yaw+.042*Math.sin(4.7*t+.4*r.pitch);
        if(i){
          const last=chain[i-1];
          x+=.5*ds*scale*(s+last.s);
          y+=.5*ds*scale*(c+last.c);
        }
        chain.push({x,y,s,c,rx:scale*c*width,ry:-scale*s*width,
          light:1-.075*r.yaw+.047*s-.062*end});
        if(i%2===0){
          const band=i===steps?14:32;
          edges.push([-band,i*ds],[band,i*ds]);
        }
      }
      const map=(u,v)=>{
        const at=arClamp(v/ds,0,steps),i=Math.min(steps-1,Math.floor(at)),f=at-i;
        const a=chain[i],b=chain[i+1];
        return [mix(a.x+u*a.rx,b.x+u*b.rx,f),mix(a.y+u*a.ry,b.y+u*b.ry,f),
          mix(a.light,b.light,f),1];
      };
      return {map,edges};
    }

    function fitRaccoon(r,add){
      const twin=state.hairStyle==='twin';
      const lift=twin?-9:0;
      // Meet the fringe near y=81 in the middle and wrap down to
      // y=127 at the temples. At a turn the rear hair is broader.
      const shell=crownProjector(r,145,lift,62,.895+.066*r.yaw*r.yaw);
      const crown=(u,v)=>{
        const rise=(twin?19:28)*(u/139)**2;
        return shell(u,.93*v-3.3+rise-.023*u);
      };
      const tail=raccoonTail(r,crown);
      add(true,'raccoon-tail',[-34,0,68,raccoonLength],[14,52],[7,26],
        paintRaccoonTail,tail.map,tail.edges);
      add(false,'raccoon',[-151,-40,302,177],[46,30],[23,15],
        paintRaccoonHat,crown,[[-142,114],[-147,82],[-140,41],[-124,14],[-82,-14],
          [-33,-27],[0,-28],[43,-26],[91,-12],[127,15],[143,43],[147,85],[139,119]],
        hatShadow(r,6.8,.26,.2,.72));
      // Rounded skull, broad cheek ruffs and a projecting snout. Project
      // the nose further than the eye sockets so the short focal plane
      // between them is preserved when seen in three-quarter profile.
      const flick=1.9*Math.tanh((r.ribbonA-.67*r.ribbonB)/7);
      const face=(u,v)=>{
        const ear=arSmoothstep((-v-22)/31)*arSmoothstep((Math.abs(u)-22)/24);
        const skull=1-arSmoothstep(Math.abs(u)/65);
        const nose=Math.exp(-(((u-1)/24)**2+((v-31)/25)**2));
        const z=77+19*skull+27*nose-6*ear;
        const px=u*(.59+.41*r.cosYaw)+r.sinYaw*z+.035*v+ear*flick;
        const py=v*r.cosPitch-r.sinPitch*((z-35)*r.cosYaw-u*r.sinYaw*.34);
        return r.head(CX-3+px,24+lift+py-.035*u+ear*flick*u/57,
          1-.066*r.yaw*u/62+.018*nose);
      };
      add(false,'raccoon-face',[-64,-58,128,116],[40,36],[22,20],paintRaccoonFace,face,
        [[-63,-38],[-58,-54],[-46,-58],[-31,-55],[0,-56],[36,-56],[49,-58],
          [60,-51],[64,-36],[64,14],[0,58],[-64,15]],hatShadow(r,3.4,.22,.26,.89));
    }

    // Short tapered tufts follow the local nap. Deliberately grouped
    // strokes preserve a clear silhouette at desktop scale.
    function furNap(g,path,box,count,seed,flow,inks){
      const rnd=fabricRandom(seed);
      const [x0,y0,w,h]=box;
      g.save();g.clip(path);
      for(const colour of inks){
        const p=new Path2D();
        for(let i=0;i<count/inks.length;i++){
          const x=x0+w*rnd(),y=y0+h*rnd();
          const [u,v]=flow(x,y);
          const angle=Math.atan2(v,u)+(rnd()-.5)*.41;
          const length=(.42+.84*rnd())*Math.hypot(u,v);
          const dx=Math.cos(angle)*length,dy=Math.sin(angle)*length;
          const q=.16+.29*rnd();
          p.moveTo(x,y);
          p.quadraticCurveTo(x+dx*.49+q*dy,y+dy*.49-q*dx,x+dx,y+dy);
          p.quadraticCurveTo(x+dx*.66-q*dy*.32,y+dy*.66+q*dx*.32,x,y);
        }
        g.fillStyle=colour;g.fill(p);
      }
      g.restore();
    }

    function paintRaccoonTail(g){
      const {fill,line,wash}=brushLook(g);
      const silhouette='M-14 2 C-27 17 -27 35 -26 56 Q-28 53 -28 62 '+
        'C-28 77 -30 91 -27 106 Q-29 102 -29 111 Q-28 135 -23 159 '+
        'Q-25 155 -23 165 C-20 180 -14 195 -4 202 Q-5 200 -3 202 '+
        'C5 207 16 195 19 185 Q18 187 20 181 C25 166 28 148 27 130 '+
        'Q26 132 27 126 Q31 91 28 73 Q30 77 29 65 C29 45 27 22 17 3Z';
      g.save();g.scale(1,raccoonLength/208);
      const shape=fill(silhouette,wash(-30,0,30,0,[[0,'#65575d'],[.21,'#ad968c'],
        [.54,'#d4beb1'],[.78,'#efded1'],[1,'#b5a199']]),'#493b41',.86);
      g.save();g.clip(shape);
      const rnd=fabricRandom(311);
      const band=(y,reverse)=>{
        // Round off the joins in the fur pattern at desktop scale.
        let path='',px,py;
        for(let i=-36;i<=39;i+=2.1+3.41*rnd()){
          const x=reverse?-i:i;
          const v=y-6.7*(x/30)**2+2.6*Math.sin(.08*x+y*.09)+(rnd()-.5)*2.3;
          path+=path?' Q'+px+' '+py+' '+(px+x)*.5+' '+(py+v)*.5:x+' '+v;
          px=x;py=v;
        }
        return path+' L'+px+' '+py;
      };
      for(const [a,b] of [[0,27],[45,67],[87,108],[128,151],[169,226]]){
        const ink=wash(-30,a,29,a+1,[[0,'#3e3640'],[.2,'#433a42'],[.45,'#51464f'],
          [.73,'#655963'],[.9,'#716068'],[1,'#4c404a']]);
        const ring='M'+band(a,false)+' L'+band(b,true)+'Z';
        line(ring,'#44343c27',3.4);
        fill(ring,ink);
        fill('M-31 '+(a-6)+' Q0 '+(a+7)+' 31 '+(a-6)+' L31 '+a+' Q0 '+
          (a+14)+' -31 '+a+'Z','#201d281a');
      }
      fill('M-37 5 Q-8 103 -18 220 H-36Z','#31203133');
      fill('M7 22 C24 74 13 163 6 193 Q29 148 25 64Z','#fff7ed13');
      fill('M-34 0 H34 V54 H-34Z',wash(0,0,2,54,[[0,'#261b299e'],[1,'#291b2800']]));
      g.restore();
      furNap(g,shape,[-30,2,60,201],246,79,(x,y)=>[x*.175*(1-y/109),14.6],
        ['#ffe3cd14','#31202a1a','#ffedde1e','#241c2a13']);
      // Group the outer guard hairs like the illustrated fringe tips.
      for(const side of [-1,1]){
        g.save();g.scale(side,1);g.clip(shape);
        line('M24 40 Q28 63 25 89 M26 92 Q25 125 22 139 M22 148 Q22 176 9 188',
          '#fdf3e931',1.32);
        fill('M23 68 L26 81 Q26 70 22 63 M18 161 Q21 181 9 193 L19 182 L23 155Z','#fce9dc32');
        g.restore();
      }
      line('M26 51 Q26 66 24 73 M26 119 Q24 145 22 149 M16 178 Q12 193 6 196',
        '#fff7d947',.88);
      g.restore();
    }

    function paintRaccoonHat(g){
      const {fill,line,wash}=brushLook(g);
      const fur='M-131 110 C-138 109 -142 101 -142 91 Q-145 87 -143 75 '+
        'Q-147 63 -134 41 Q-139 44 -133 35 Q-124 17 -105 6 '+
        'Q-93 -5 -70 -11 Q-73 -12 -65 -14 Q-46 -20 -24 -20 '+
        'Q-28 -22 -17 -22 Q12 -24 39 -19 Q64 -17 86 -7 Q84 -10 92 -6 '+
        'Q113 4 124 21 Q138 32 139 49 Q141 46 142 54 Q146 71 140 84 '+
        'Q143 82 141 90 Q138 102 126 107 L124 110 '+
        'C104 105 83 93 58 91 L60 93 Q43 89 28 90 L31 92 Q11 88 -8 91 '+
        'L-4 92 Q-26 90 -53 95 L-49 96 Q-76 97 -91 103 L-89 101 '+
        'Q-109 105 -124 111 L-122 109Z';
      fill('M-137 89 Q-137 117 -116 111 Q-31 82 33 93 Q85 96 119 111 Q136 110 136 91 '+
        'Q12 48 -137 89Z',wash(-2,88,-1,114,[[0,'#62504d'],[1,'#3c323a']]),'#493c3f',.74);
      const crown=fill(fur,stops(g.createRadialGradient(-32,-19,6,-8,-27,153),
        [[0,'#cbb4a8'],[.34,'#ad978e'],[.58,'#948180'],[.75,'#77686a'],
        [.94,'#5a4d54'],[1,'#443942']]),'#473a42',.97);
      g.save();g.clip(crown);
      fill('M-148 65 Q-94 9 -27 22 Q-102 21 -120 78 Q-124 57 -116 47Z','#4a343628');
      fill('M-117 20 Q-25 -11 45 18 Q36 13 19 6 Q57 12 85 22 Q67 3 38 0 '+
        'Q93 5 115 36 Q109 11 81 -8 Q15 -35 -68 -26Z',
        wash(7,-23,16,25,[[0,'#ffefd954'],[1,'#fff0db08']]));
      fill('M36 -18 C96 -2 121 26 130 74 Q127 59 119 52 Q136 75 122 114 '+
        'L152 124 V-20Z','#3c28383b');
      fill('M-148 13 H150 V112 H-145Z',wash(-139,3,138,3,[[0,'#271d301f'],[.08,'#ffffff00'],
        [.57,'#ffffff00'],[.8,'#60474412'],[1,'#1a101f70']]));
      // The folded edge is wider and darker, with warm guard hairs
      // catching light along the top of the fold.
      const lip='M-149 86 Q-138 68 -120 64 L-123 67 Q-101 59 -79 56 L-82 58 '+
        'Q-22 47 17 51 L15 49 Q54 48 79 56 L78 54 Q112 59 143 76 L146 121 H-147Z';
      fill(lip,wash(0,50,3,108,[[0,'#ab948936'],[.21,'#a18b819d'],[.6,'#786668'],
        [.83,'#594a50'],[1,'#433941']]));
      fill(lip,wash(-137,66,125,53,[[0,'#38283661'],[.26,'#6b51431c'],[.58,'#dfbf9e2f'],
        [.83,'#56404715'],[1,'#36273857']]));
      fill('M-134 83 Q-74 49 8 52 Q89 46 129 75 Q85 56 68 59 L79 60 Q44 54 25 57 '+
        'L30 56 Q-31 57 -61 64 L-56 61 Q-112 71 -134 83Z','#f5d7b923');
      fill('M-141 104 Q-94 86 -48 89 L-56 88 Q-6 79 30 86 L26 84 Q100 85 139 101 V117 H-144Z',
        wash(1,79,-1,106,[[0,'#47343d05'],[1,'#2e232d80']]));
      // Cushion shadow under the raccoon is clipped to the fleece.
      g.save();g.translate(-4,38);g.rotate(-.035);g.scale(1.19,.88);
      g.fillStyle=stops(g.createRadialGradient(0,6,23,0,2,83),
        [[0,'#2719219a'],[.56,'#27182871'],[1,'#32162100']]);
      g.fillRect(-95,-90,190,185);g.restore();g.restore();
      // Broad tapered clumps echo the lock shapes in the fringe.
      // The material keeps its painted highlights at all output scales.
      furNap(g,crown,[-145,-28,290,142],740,287,(x,y)=>{
        const fold=arSmoothstep((y-39-.0009*x*x)/36);
        const along=mix(16*Math.tanh(x/61),.041*x,fold);
        return [along,mix(3+.12*(y+11),12.4,fold)+2.4*Math.sin(x*.093+y*.04)];
      },['#231d2910','#fff1dd13','#412a3417','#f8ddc613','#2f19250e']);
      g.save();g.clip(crown);
      for(const side of [-1,1]){
        g.save();g.scale(side,1);
        fill('M26 -22 C70 -19 103 9 115 26 Q102 15 87 13 L92 17 '+
          'Q80 10 68 9 L73 13 Q50 -1 32 3Z',
          wash(63,-17,58,22,[[0,'#ffebd65e'],[1,'#fff2df08']]));
        fill('M47 30 Q73 20 115 41 Q98 29 93 31 L98 35 Q78 22 47 30Z','#fff0da18');
        fill('M38 58 Q78 40 134 71 Q96 52 80 59 L85 60 Q56 55 38 58Z','#feebd426');
        fill('M35 68 Q49 54 77 57 Q56 58 50 62 L56 62Z','#ffeadd23');
        fill('M74 88 L93 84 L89 88 Q99 82 116 85 L111 88 Q136 87 146 80 V116 H59Z',
          wash(90,83,85,109,[[0,'#2a1b2c04'],[1,'#211a2c66']]));
        fill('M110 14 Q138 46 129 82 L127 66 L122 75 Q128 55 110 14Z','#34223821');
        line('M58 -12 Q93 -2 111 20 M126 40 Q135 56 133 67','#ffecd94a',1.63);
        g.restore();
      }
      g.restore();
    }

    function paintRaccoonFace(g){
      g.imageSmoothingEnabled=true;
      g.imageSmoothingQuality='high';
      g.drawImage(loadedImgs['wear/raccoon'],-64,-58,128,116);
    }
