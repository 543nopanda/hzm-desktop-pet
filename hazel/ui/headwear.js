    function trimDot(g,x,y,rx,ry,color,stroke,width=.82){
      g.beginPath();g.ellipse(x,y,rx,ry,0,0,Math.PI*2);
      if(color){g.fillStyle=color;g.fill();}
      if(stroke){g.strokeStyle=stroke;g.lineWidth=width;g.stroke();}
    }

    // The dark pair shares the socket landmarks with the thin frames.
    // Winking moves the lids under the lenses without bending the frame.
    function paintSunLens(g,west){
      const {fill,line,wash}=brushLook(g);
      const outline='M-37.8 -17 C-34 -26 -14 -28 4 -28 Q23 -28 38.3 -25.9 Q44 -25.4 45.3 -23 '+
        'L45.7 -16.8 Q45.8 -15.2 41.7 -13.6 C39.7 5 36.6 20.5 25 24.3 Q10.8 29.7 -7.2 26.1 '+
        'C-27 22.8 -31.6 10 -36.1 -.4 Q-40 -10 -37.8 -17Z';
      const windowPath='M-32.7 -15.2 C-30.1 -22.9 -7.5 -23.3 4 -23.3 Q29 -24 35.4 -19.4 '+
        'Q39.7 -16.2 36.1 -2.4 C33.8 12 31 19 21.5 21.4 Q9 25.3 -5.4 22.8 '+
        'C-19.7 20 -25.4 12.5 -30.3 1 Q-34.6 -10 -32.7 -15.2Z';
      // An unbroken black base behind the lens keeps the antialiased
      // inner edge opaque too, even when the entire pose is transparent.
      fill(outline,wash(2,-28,-1,28,[[0,'#181c23'],[.38,'#08090b'],
        [.86,'#090b10'],[1,'#202329']]),'#07080a',1.3);
      const glass=fill(windowPath,wash(0,-24,0,25,[[0,'#07090b'],[.28,'#040507'],
        [.57,'#010102'],[.87,'#060709'],[1,'#111317']]),'#000000',1.12);
      g.save();g.clip(glass);
      fill('M-41 -1 Q-15 -18 36 -12 L48 -18 V-31 H-43Z',
        wash(-25,-20,0,1,[[0,'#b7d6ee15'],[1,'#e2edfc00']]));
      fill('M-37 16 Q-6 10 2 15 Q24 22 36 2 Q29 31 0 30 Q-26 27 -37 16Z','#b2d7ef09');
      // A restrained reflection slides on the lens by moving the small
      // specular mesh in the frame tangent, clear of the edges.
      g.save();
      g.scale(west?-1:1,1);
      fill('M-30 -32 L-14 -32 L-44 20 L-50 6 Z M-9 -32 L-5 -32 L-43 30 L-48 30 Z',
        wash(-24,-22,-16,11,[[0,'#c4d5ed1c'],[1,'#e8fffd00']]));
      g.restore();g.restore();
      line('M-35.6 -15 C-31.2 -28 -8 -25 9 -25.8 Q32 -25.6 41.4 -23.4',
        wash(-34,-24,38,-25,[[0,'#ecf1ff1a'],[.43,'#d7d9f491'],[1,'#d6ebff1d']]),1.06);
      line('M-23 16 Q-11 28 9 25 M21 24 Q33 22 36 10','#bac8de46',.97);
      line('M-30 -17 Q-27 -21 -19 -20','#c7d7eb72',.84);
      fill('M35.7 -22 Q38.8 -24.2 43.7 -21.4 Q41.8 -18 36.6 -19.1Z',
        wash(37,-22,42,-19,[[0,'#8e98a2'],[.5,'#e1ebef'],[1,'#718191']]),'#45302d',.51);
      trimDot(g,40,-21,1.2,.66,'#fbfdff');
    }

    function paintSunBridge(g){
      const {fill,line,wash}=brushLook(g);
      fill('M-11 -15 Q-1 -19.3 11 -15 L10 -7.7 Q0 -13 -10 -7.7Z',
        wash(0,-17,0,-8,[[0,'#3c4045'],[.26,'#09090b'],[.99,'#191a1c']]),'#050506',1.14);
      line('M-9 -14.8 Q-1 -17.7 8.9 -15','#c2d4e560',1.04);
      line('M-7 -10.2 Q0 -13.7 7 -10.2','#94a6bc6d',.8);
    }

    function drawShades(r,f){
      const {centres,map}=spectaclePose(r,f);
      const [a,b]=centres;
      const d=Math.hypot(b.x-a.x,b.y-a.y);
      const gap=arClamp(.157*d,10.4,15);
      const power=(d-gap)/(a.width+b.width)/37;
      a.width*=power;b.width*=power;
      const fraction=(37*a.width+.5*gap)/d;
      const mid={x:mix(a.x,b.x,fraction),y:mix(a.y,b.y,fraction),width:gap/16};
      const bridge=map(mid);
      lookCut('sun-bridge',[-14,-22,28,20],3,2,paintSunBridge,bridge);
      for(const p of centres){
        const side=p.side,west=side<0,key=west?'west':'east',at=map(p);
        const bend=(x,y)=>at(x,y+.00101*x*x-.36);
        lookCut('sun-'+key,[-49,-32,98,66],14,9,g=>paintSunLens(g,west),bend,
          {compact:[8,5]},west);
        const dx=8.5*side-6.1*r.yaw;
        const dy=-12.5+2.81*r.pitch;
        lookCut('sun-sheen-'+key,[-15,-8,30,16],4,3,g=>{
          const {fill,line}=brushLook(g);
          fill('M-12 -1 Q-3 -7 11 -4 Q1 -3 -7 2Z','#f7fbff52');
          line('M-8 -2 Q-4 -4 1 -4.4','#fbfffca3',.77);
          trimDot(g,9,-1,.88,.72,'#fffbe897');
        },(x,y)=>bend(x+dx,y+dy));
      }
    }
