    // The rear ellipse and front brim intersect at the same two points.
    // Project both with the same warp, reversing pitch behind the hair.
    function fitStraw(r,add){
      const twin=state.hairStyle==='twin';
      const lift=twin?-12:0;
      const sway=Math.tanh((r.ribbonA-r.ribbonB*.58)/8);
      const project=(x,y)=>{
        const span=arClamp(x/166,-1,1);
        const z=12+(1-span*span)*(46+40*arSmoothstep((y+19)/82)-138*arSmoothstep((y-103)/106));
        // The silhouette of the rigid crown turns much less than the
        // front of the sash. Keep the rear temple under the straw.
        const ring=arSmoothstep((166-Math.abs(x))/64);
        const extra=ring*(.025+.126*r.yaw*r.yaw);
        const u=x*(1+extra)-.124*(y-83)+r.sinYaw*(4+.48*ring*(z-12)*(1-span*span));
        const v=y+lift+.153*x-r.sinPitch*(z-13)+(1-r.cosPitch)*(110-y)
          +4.85*span*r.yaw+1.26*sway*span**3;
        return r.head(CX+u,v,1-.06*r.yaw*span-.034*r.pitch);
      };
      const pos=-91+13*r.sinYaw;
      const ribbon=hatPin(r,project,pos,40+strawArc(pos),.043+.078*r.pitch,.12);
      add(true,'straw-under',[-170,48,340,186],[48,26],[24,13],paintStrawUnder,project,
        [[-167,143],[-168,158],[-158,181],[-130,202],[0,231],[131,202],[160,179],[168,153]]);
      add(false,'straw',[-171,-28,342,190],[52,32],[26,16],paintStraw,project,
        [[-166,152],[-166,130],[-151,101],[-114,65],[-106,14],[-87,-6],[-58,-15],
          [-21,-21],[12,-21],[54,-18],[88,-5],[106,21],[111,65],[146,95],[164,124],[167,152]],
        hatShadow(r,9,.24,.1,.73));
      add(false,'straw-ribbon',[-30,-16,60,178],[14,31],[7,16],paintStrawRibbon,ribbon,
        [[-22,12],[-27,61],[-27,135],[-22,157],[12,131],[23,46],[23,-10]],
        hatShadow(r,3.2,.16,.05,.45));
    }

    // Alternate the direction of the fine rushes in each plait. Follow
    // the tangent of the curved row so the straw turns around the crown.
    function strawWeave(g,mask,width,start,step,rows,curve,seed){
      const random=fabricRandom(seed);
      const crease=new Path2D(),glint=new Path2D(),weft=new Path2D(),silk=new Path2D();
      g.save();g.clip(mask);
      for(let j=0;j<rows;j++){
        const row=x=>start+j*step+curve(x,j)+.34*Math.sin(.15*x+.71*j);
        const y=row(-width);
        crease.moveTo(-width,y);glint.moveTo(-width,y+1.05);
        for(let x=-width+2;x<=width;x+=2){
          const v=row(x)+.44*(random()-.5);
          crease.lineTo(x,v);glint.lineTo(x,v+1.05);
        }
        for(let x=-width+random()*3;x<width;x+=2.22+random()*1.31){
          const y=row(x),k=(row(x+1)-y),w=(j%2?1:-1)*(.94+random()*.45);
          const rise=step*.46;
          const bend=rise*k*.37;
          const dy=rise+w*k;
          weft.moveTo(x,y+.61);weft.lineTo(x+w-bend,y+dy);
          weft.lineTo(x-2*bend,y+step-.6);
          silk.moveTo(x+.96,y+1.04);silk.lineTo(x+.94+w-bend,y+dy);
          silk.lineTo(x+1.2-2*bend,y+step-.36);
        }
      }
      for(const [p,c,w] of [[crease,'#7f4f363f',1.6],[crease,'#7b453781',.59],
        [glint,'#fffbedc7',1.07],[weft,'#964c2849',.63],[silk,'#fffbeb91',.71]]){
        g.strokeStyle=c;g.lineWidth=w;g.stroke(p);
      }
      g.restore();
    }

    function paintStrawUnder(g){
      const {fill,line,wash}=brushLook(g);
      const shape=fill('M-166 151 C-166 104 -90 65 0 65 C90 65 166 104 166 151 '+
        'C166 193 95 226 0 226 C-95 226 -166 193 -166 151Z',
        stops(g.createRadialGradient(-5,124,25,3,146,165),[[0,'#714937'],[.54,'#90624c'],
          [.78,'#ad7955'],[.96,'#d7ab84'],[1,'#eec59c']]),'#875a49',.92);
      g.save();g.clip(shape);
      for(let j=0;j<15;j++){
        const x=163-j*4.55,y=72-j*3.24;
        g.beginPath();g.ellipse(0,151,x,y,0,0,Math.PI*2);
        g.strokeStyle='#623c326b';g.lineWidth=1.32;g.stroke();
        g.beginPath();g.ellipse(0,151,x-1,y-1,0,0,Math.PI*2);
        g.strokeStyle='#fff1cca6';g.lineWidth=.68;g.setLineDash([2.1,.85]);g.stroke();
        g.setLineDash([]);
      }
      fill('M-170 132 Q-149 163 -132 130 L-59 223 L94 214 L146 110 L173 138 V42 H-170Z',
        wash(0,106,-1,175,[[0,'#45272e95'],[1,'#45272e00']]));
      line('M-165 152 Q-164 190 -99 209 M164 149 Q163 190 100 210','#ffecd4ad',1.37);
      g.restore();
    }

    function strawArc(x){
      return .00224*x*x+.000000060*x**4;
    }

    // The edging is stitched in short fans. Their spacing follows
    // the outer seam, including the foreshortened stitches at the ears.
    function strawLace(g,y,width,side){
      g.save();
      const lace=new Path2D(),edge=new Path2D(),dots=new Path2D();
      for(let x=-width;x<width;){
        const k=strawArc(x+.5)-strawArc(x-.5);
        const d=10.3/Math.hypot(1,k);
        const at=(t,h)=>[x+t*d,y+strawArc(x+t*d)+side*h];
        const l=at(0,0),m=at(.5,6),r=at(1,0);
        edge.moveTo(...l);edge.quadraticCurveTo(...at(.5,11),...r);
        lace.moveTo(...l);lace.quadraticCurveTo(...at(.5,7),...r);
        for(let j=1;j<=4;j++){
          lace.moveTo(...at(j*.2,0));lace.lineTo(...at(.5,4.5));
        }
        dots.moveTo(...m);dots.arc(...m,.82,0,Math.PI*2);
        x+=d;
      }
      g.strokeStyle='#90593e4f';g.lineWidth=2.45;g.stroke(edge);
      g.strokeStyle='#fff7eb';g.lineWidth=1.42;g.stroke(edge);
      g.strokeStyle='#fffdf3';g.lineWidth=.83;g.stroke(lace);
      g.fillStyle='#fffcee';g.fill(dots);
      g.restore();
    }

    function paintStraw(g){
      const {fill,line,wash}=brushLook(g);
      const top=fill('M-110 79 L-104 24 Q-102 4 -82 -4 Q-49 -20 -6 -19 '+
        'Q52 -21 86 -1 Q102 7 104 26 L110 79 Q-2 38 -110 79Z',
        wash(-108,8,100,40,[[0,'#cf9971'],[.18,'#e9c29e'],[.39,'#f5dcbd'],[.58,'#f6dfc6'],
          [.84,'#e8c6a7'],[1,'#c7916b']]),'#97684f',.99);
      strawWeave(g,top,114,-19,6.6,11,strawArc,1410);
      g.save();g.clip(top);
      fill('M-108 31 C-46 -22 44 -21 109 27 V-22 H-115Z',
        wash(0,-19,0,6,[[0,'#fff9e892'],[1,'#fbdfba16']]));
      fill('M-105 14 Q-64 -18 0 -16 Q-85 -8 -78 59 L-121 75Z','#fff5da38');
      line('M-98 11 Q-33 -35 71 -6','#fffbebc7',1.53);
      g.restore();

      const brim=fill('M-166 151 C-166 121 -142 91 -108 71 '+
        'C-53 30 53 30 108 71 C142 91 166 121 166 151 '+
        'C150 110 81 71 0 71 C-81 71 -150 110 -166 151Z',
        wash(-166,105,165,53,[[0,'#c58b66'],[.16,'#e4bb99'],[.44,'#fce4c3'],
          [.63,'#f7ddbd'],[.88,'#ddb28c'],[1,'#ce956e']]),'#956346',1.03);
      strawWeave(g,brim,170,32,5.3,8,(x,j)=>{
        const h=x/166;
        return (116-3.14*j)*(1-Math.sqrt(Math.max(.001,1-h*h)));
      },324);
      g.save();g.clip(brim);
      fill('M-168 152 C-104 30 112 31 168 152 V174 H-170Z',
        wash(0,66,0,90,[[0,'#fff5d575'],[1,'#a5694e2e']]));
      line('M-166 148 C-142 96 -73 68 0 68 C73 68 142 96 166 148','#ffecd0ea',2.7);
      line('M-162 141 C-144 97 -71 67 0 67 C71 67 144 97 162 141','#c79268b8',.67);
      g.restore();

      const bandPath=(h,w)=>{
        const p=new Path2D();
        p.moveTo(-109,h+strawArc(-109));
        for(let x=-109;x<=109;x++)p.lineTo(x,h+strawArc(x));
        for(let x=109;x>=-109;x--)p.lineTo(x,h+w+strawArc(x));
        p.closePath();return p;
      };
      const edge=bandPath(12,34);
      g.save();g.clip(top);
      g.fillStyle='#bb8c6e9c';g.fill(bandPath(12,37));
      g.fillStyle='#fff4e4';g.fill(edge);
      strawLace(g,13,109,-1);
      g.fillStyle=wash(-110,59,106,53,[[0,'#4c6b61'],[.16,'#829e8f'],[.37,'#b2cfc0'],
        [.53,'#c4dacf'],[.76,'#9bb9ab'],[1,'#526e64']]);
      const sash=bandPath(16,25);g.fill(sash);
      g.strokeStyle='#49685edb';g.lineWidth=.85;g.stroke(sash);
      g.fillStyle='#fdffeca6';g.fill(bandPath(17.4,.95));
      g.fillStyle='#3c605447';g.fill(bandPath(38.5,1.25));
      g.save();g.clip(sash);
      fill('M-107 72 Q-65 31 2 32 Q-50 32 -99 65Z','#43675d70');
      fill('M-103 63 Q-69 26 -13 24 Q-74 39 -82 56Z','#fbffe432');
      fill('M64 18 Q92 29 110 69 L111 32Z','#41594d48');
      g.restore();
      g.restore();
      strawLace(g,44,106,1);
      g.save();g.clip(brim);
      g.fillStyle='#8155413c';g.fill(bandPath(49,3));
      g.fillStyle='#fffefd';g.fill(bandPath(42.8,1.02));
      g.restore();
    }

    function paintStrawRibbon(g){
      const {fill,line,wash}=brushLook(g);
      const back=wash(-19,32,13,41,[[0,'#6d8b7e'],[.64,'#547469'],[1,'#304e4a']]);
      const mint=(x,y,u,v)=>wash(x,y,u,v,[[0,'#789a87'],[.3,'#a2bfaf'],
        [.52,'#bdd6c3'],[.86,'#a6c3b1'],[1,'#7c9e90']]);
      // Each loose end alternately exposes the two faces of the ribbon.
      fill('M-19 85 C-9 97 -6 114 -16 128 Q-20 137 -20 147 L-8 155 '+
        'Q-11 131 -3 121 C3 111 7 87 -4 72Z',mint(-19,98,3,108),'#496b60',.83);
      fill('M-18 89 Q-12 88 -7 84 Q2 96 -3 117 Q-3 108 -16 99Z',back,'#537167',.84);
      fill('M-22 74 Q-10 84 -4 99 Q-9 85 2 72 L6 43 L-7 36Z',back,'#4f6f63',.81);
      fill('M-8 -1 Q-26 40 -23 76 Q-19 63 -4 56 Q-5 25 3 1Z',
        mint(-25,31,-6,37),'#517263',.92);
      line('M-7 2 Q-21 42 -22 71 M-16 102 Q-11 114 -19 133','#f6ffe3c9',1.1);
      fill('M4 69 Q1 91 7 100 Q14 108 7 132 L17 124 L25 133 '+
        'C27 102 9 94 18 63Z',mint(5,108,23,103),'#4c6a5e',.79);
      fill('M4 59 C-1 70 -3 79 7 91 Q12 98 18 102 Q8 87 16 66Z',back,'#517769',.76);
      fill('M-1 -1 Q7 17 2 45 Q-3 67 1 77 Q7 62 19 62 C15 41 21 10 7 -3Z',
        mint(1,36,19,38),'#517466',.9);
      line('M2 5 C16 28 -.5 53 2 71 M13 5 Q18 23 16 49 M10 98 Q14 108 9 129',
        '#f6ffe5c7',1.06);
      fill('M-13 -6 Q-5 -14 9 -10 Q14 -3 11 5 Q0 9 -11 5Z',
        mint(-9,-2,10,0),'#516b5f',.96);
      line('M-11 -4 Q0 -11 10 -8','#fffce3d0',1.4);
      line('M-6 5 Q0 -1 10 1','#6485799a',1.23);
    }
