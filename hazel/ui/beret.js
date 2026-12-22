    // A soft, unstructured beret. The asymmetric lower fold, binding
    // and knot use the same tilted opening, independent of bang motion.
    function fitBeret(r,add){
      const twin=state.hairStyle==='twin';
      const long=state.hairStyle==='long';
      const crown=crownProjector(r,156,twin?-7:3,65,.984);
      const left=arSmoothstep(-r.yaw*1.2),right=arSmoothstep(r.yaw*1.2);
      const ease=Math.tanh((r.ribbonA-.69*r.ribbonB)/7);
      const project=(x,y)=>{
        const side=arSmoothstep((-x-45)/70);
        const slack=arSmoothstep((y-55)/114)*side;
        // The loose crown turns above a snug opening. Tuck the lower
        // corners back into the temples as the turn exposes an edge.
        const edge=arSmoothstep((x-24)/88)*arSmoothstep((y-8)/87);
        const fold=arSmoothstep((y-35)/102)*side;
        const tuck=fold*(3+11*left+(long?6:0))-.042*y*side;
        const inset=edge*(2+9*right-11*left+(long?1:0));
        const height=y-(twin?28:6)*slack+1.25*ease*slack;
        const wrap=(twin?9:6)+6*left+4*right+2*r.pitch-(long?7+5*right:0);
        return crown(x+tuck-inset+1.6*ease*slack,height+edge*wrap);
      };
      const bow=hatPin(r,project,-90,96,-.27,.09);
      // The underside closes the opening behind the hair. Both passes
      // share a projection and therefore keep their seam during a nod.
      add(true,'beret-lining',[-141,15,272,165],[40,26],[20,13],paintBeretLining,project,
        [[-133,128],[-125,163],[-112,174],[111,103],[123,81]]);
      add(false,'beret',[-153,-32,288,219],[48,37],[24,19],paintBeret,project,
        [[-123,182],[-132,171],[-137,146],[-148,129],[-149,96],[-134,56],
          [-86,17],[-51,-4],[-10,-12],[4,-24],[20,-22],[28,-9],[74,-4],
          [99,9],[124,31],[130,52],[128,69],[113,97]],
        hatShadow(r,6.3,.27,.12,.69));
      add(false,'beret-bow',[-41,-26,82,79],[15,15],[8,8],paintBeretBow,bow,
        [[-37,-20],[-35,12],[-27,42],[-6,49],[24,40],[36,-21]]);
    }

    function paintBeretLining(g){
      const {fill,wash}=brushLook(g);
      // Carry the binding around both sides of the skull. The dark
      // return should only be visible beyond the silhouette of the hair.
      fill('M-132 122 C-111 32 14 -2 87 40 Q117 51 123 69 '+
        'Q121 94 105 105 C87 123 50 130 13 142 Q-67 157 -112 173 '+
        'Q-134 165 -132 122Z',
        wash(-133,127,116,86,[[0,'#222339'],[.18,'#151627'],[.76,'#17182a'],[1,'#2b2c45']]),
        '#141527',1.05);
    }

    function paintBeret(g){
      const {fill,line,wash}=brushLook(g);
      // Knitted binding. The top of its arc is hidden in the folds.
      const band=fill('M-129 124 C-92 55 38 -2 120 74 C119 88 113 101 107 101 '+
        'C102 101 97 92 87 86 C47 61 -8 71 -57 96 Q-104 118 -113 174 Q-136 158 -129 124Z',
        wash(-116,126,90,57,[[0,'#191b31'],[.19,'#242941'],[.45,'#393c57'],
          [.6,'#3f4361'],[.84,'#30334c'],[1,'#181b2e']]),'#141321',1.23);
      g.save();g.clip(band);
      const ribs=new Path2D(),purl=new Path2D();
      for(let j=-61;j<=61;j++){
        const x=2.24*j;
        const y=72+.00249*(x-27)**2+.00000005*(x-27)**4;
        const k=.00498*(x-27)+.0000002*(x-27)**3;
        for(let i=-11;i<=1;i++){
          const y1=y+2.4*i;
          ribs.moveTo(x,y1);ribs.lineTo(x+.91-k,y1-1.5);
          purl.moveTo(x,y1);purl.lineTo(x-.91-k,y1-1.5);
        }
      }
      g.lineWidth=.65;g.strokeStyle='#b3bfd535';g.stroke(ribs);
      g.lineWidth=.58;g.strokeStyle='#090e20a1';g.stroke(purl);
      line('M-115 171 C-79 34 83 28 111 99','#0d0e1f5f',12);
      line('M-112 156 Q-101 114 -56 94 C-8 69 47 59 88 84 Q103 100 107 99','#abb2db5e',.67);
      g.restore();
      // Short fabric-covered stem, tucked into the crown.
      fill('M11 -4 Q11 -13 3 -17 Q-.5 -22 5 -23 C14 -24 19 -16 21 -6Z',
        wash(6,-21,16,-7,[[0,'#555971'],[.46,'#34354f'],[1,'#19192c']]),'#17172b',.97);
      line('M3.8 -20.6 Q9 -24 15 -15','#b4b9d66b',.86);
      const outline='M-112 174 C-126 174 -135 162 -133 151 Q-130 140 -139 135 '+
        'C-154 118 -147 99 -140 80 C-130 48 -114 42 -93 28 '+
        'C-73 15 -61 -1 -30 -6 Q-9 -11 17 -8 C52 -11 74 -11 91 5 '+
        'C119 23 131 40 125 63 Q124 77 115 87 '+
        'C91 52 42 41 -9 59 Q-46 72 -79 94 '+
        'Q-105 117 -108 149 C-111 159 -108 168 -112 174Z';
      const wool=fill(outline,stops(g.createRadialGradient(-43,-12,5,-19,6,170),
        [[0,'#565975'],[.26,'#3e415f'],[.56,'#30334f'],[.8,'#23243c'],[1,'#1c1c32']]),
        '#141527',1.02);
      g.save();g.clip(wool);
      fill('M-161 74 Q-75 31 -49 3 Q1 -9 53 7 Q51 -4 96 12 L112 -19 H-162Z',
        wash(-39,-9,-24,44,[[0,'#adb3d74d'],[.32,'#7a81aa13'],[1,'#44476900']]));
      fill('M14 -8 C45 -14 79 -3 93 26 Q89 17 92 10 Q114 22 125 51 '+
        'C112 37 101 33 91 32 Q104 51 108 62 Q71 27 14 -8Z',
        wash(52,-3,83,49,[[0,'#25254200'],[.42,'#1b1c35b5'],[1,'#1b1b3400']]));
      // Two folds radiate from the pinched crown. A soft broad trough
      // and one fine shadow ridge keep the contour from looking rigid.
      fill('M-132 70 C-96 42 -71 27 -48 21 C-14 13 -24 30 -59 62 '+
        'Q-91 85 -121 96 Q-63 56 -66 46 Q-69 38 -132 70Z',
        wash(-91,26,-68,63,[[0,'#1d213800'],[.37,'#171830b0'],[.76,'#15162ba6'],[1,'#17142900']]));
      fill('M-118 68 Q-58 42 -55 26 Q-64 41 -80 42 Q-57 24 -41 23 Q-60 50 -118 68Z',
        wash(-69,24,-81,60,[[0,'#20203819'],[.55,'#11162abe'],[1,'#13132512']]));
      fill('M-132 88 Q-90 81 -65 50 Q-95 80 -136 90 L-142 106 Q-126 95 -112 90Z',
        wash(-113,65,-99,103,[[0,'#9299bd42'],[1,'#8991b300']]));
      fill('M-93 85 C-51 71 -19 10 12 2 Q-26 14 -44 24 L-27 10 Q-51 21 -55 48 '+
        'Q-90 78 -93 85Z',wash(-52,33,-38,58,[[0,'#9ba2c90b'],[.5,'#939dc232'],[1,'#969bbd00']]));
      fill('M-64 88 Q-50 62 -24 37 C-4 19 8 5 7 -1 C-1 26 -25 36 -53 87Z',
        wash(-40,33,-23,53,[[0,'#13142c00'],[.48,'#13142dce'],[1,'#16152c33']]));
      fill('M8 -6 C38 1 41 20 77 34 Q45 22 26 25 Q43 19 29 8 L12 2Z',
        wash(8,-3,68,34,[[0,'#1416313d'],[.52,'#181b34b8'],[1,'#10112500']]));
      fill('M28 -5 C73 0 84 25 98 54 Q91 32 69 24 Q75 24 84 30 Q71 8 28 -5Z',
        wash(80,1,61,31,[[0,'#a3a6cf5e'],[.48,'#8e99c629'],[1,'#797ca312']]));
      fill('M21 -5 C45 -5 63 4 73 15 Q50 3 38 4Z','#a5aacc16');
      fill('M86 6 C96 28 108 42 101 55 Q114 49 114 76 Q124 53 86 6Z',
        wash(92,51,118,36,[[0,'#161831e0'],[.78,'#13142936'],[1,'#25223b00']]));
      fill('M-146 101 C-113 135 -114 81 -24 50 C30 31 92 34 118 81 L118 98 '+
        'L-101 184 H-151Z',wash(0,28,8,71,[[0,'#14152c00'],[.44,'#16162c4d'],
          [.82,'#0e102398'],[1,'#101125a6']]));
      fill('M-141 134 Q-116 137 -100 91 Q-111 105 -135 99 Q-123 104 -127 121 Q-130 130 -141 134Z',
        wash(-137,123,-105,124,[[0,'#28283d08'],[.35,'#8788b34a'],[1,'#19192e05']]));
      fill('M-140 154 Q-119 127 -111 128 Q-133 155 -106 176 H-135Z','#474c672b');
      line('M-139 82 C-124 44 -104 42 -80 20 Q-43 -13 12 -6',
        wash(-126,63,-12,-12,[[0,'#ecebff00'],[.58,'#c1c7f25a'],[1,'#e4deed0d']]),1.53);
      line('M-62 8 Q-24 -13 10 -7 M25 -7 Q67 -14 83 1','#dddff643',.77);
      line('M-50 78 Q55 16 116 84','#070c1c86',1.74);
      g.restore();
      // A very short felt nap, painted only once in the material atlas.
      const rnd=fabricRandom(162);
      g.save();g.clip(wool);
      for(const tone of ['#f0eef621','#06081b25']){
        const p=new Path2D();
        for(let j=0;j<10200;j++){
          const x=-147+276*rnd(),y=-10+188*rnd();
          p.moveTo(x,y);p.lineTo(x+.32+rnd()*.54,y+.72*rnd()-.21);
        }
        g.strokeStyle=tone;g.lineWidth=.35;g.stroke(p);
      }
      g.restore();
    }

    function paintBeretBow(g){
      const {fill,line,wash}=brushLook(g);
      // Two short tails and a narrow pearl-grey self edge. The knot is
      // plain satin. No badge, pin or dangling jewellery.
      for(const side of [-1,1]){
        g.save();g.scale(side,1);
        if(side<0)g.rotate(.13);
        const tail=fill('M1 1 Q15 11 29 32 L19 31 L14 41 Q13 28 0 9Z',
          wash(9,26,23,18,[[0,'#282942'],[.27,'#4b536e'],[.54,'#697792'],
            [.74,'#444c68'],[1,'#1a2039']]),'#14192c',.95);
        g.save();g.clip(tail);
        line('M1 4 Q12 15 17 40','#ebe1cf',2.05);
        fill('M1 3 Q17 17 20 35 Q14 17 6 17Z','#131b3460');
        g.restore();g.restore();
      }
      for(const side of [-1,1]){
        g.save();g.scale(side,1);
        if(side<0)g.rotate(.074);
        fill('M2 4 Q21 -7 34 5 Q38 17 28 20 Q16 17 2 9Z',
          wash(8,5,31,11,[[0,'#2b3349'],[.7,'#2c3048'],[1,'#141628']]),'#141528',.93);
        const loop=fill('M2 -3 C12 -10 23 -23 31 -18 Q35 -14 34 -2 Q33 9 36 12 '+
          'C27 5 16 19 2 6Z',wash(5,0,31,6,[[0,'#191c2f'],[.36,'#434e69'],
            [.67,'#566380'],[.86,'#414969'],[1,'#262e4b']]),'#161a31',.95);
        g.save();g.clip(loop);
        fill('M3 -4 Q25 -20 32 -11 Q21 -9 34 -5 Q17 -5 3 4Z','#8494b63b');
        fill('M2 2 Q15 -7 27 -5 Q15 -5 11 3 Q24 0 30 3 Q11 4 8 8Z','#1c233fa3');
        line('M1 -1 C14 -10 24 -17 34 -15','#fff5dfe0',2.05);
        line('M6 7 Q17 12 32 8','#d8d3c993',1.3);
        line('M10 -.5 Q20 -7 26 -6','#dae6fc77',.75);
        g.restore();g.restore();
      }
      fill('M-5 -5 Q-1 -7 5 -5 Q8 1 5 8 Q0 10 -5 8 Q-7 2 -5 -5Z',
        wash(-5,0,6,0,[[0,'#22243f'],[.35,'#566583'],[.76,'#3a4261'],[1,'#242642']]),'#14182e',.9);
      line('M-4 -4 Q-1 -5 4 -4','#dde5f990',.95);
    }
