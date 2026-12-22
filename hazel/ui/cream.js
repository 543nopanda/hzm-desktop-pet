    // The 1.5 "cherry cream" drawing has its own proportions. Register the
    // chin and throat against the existing bob once, in the rest pose.
    const creamScale=2.13;
    const creamBounds=[CX-720/creamScale,284-6/creamScale,1440/creamScale,2820/creamScale];

    function creamFlow(u,v){
      // The knot, pleats and clavicles need smaller cells than the hem.
      const x=u*2-1;
      return [.5+.24*x+.26*x*x*x,.18*v+.82*v**2.48];
    }

    function creamVertex(r,x,y){
      const dx=x-CX,edge=Math.abs(dx),side=Math.sign(dx);
      const p=projectVest(r,x,y);
      // Share a single lattice across the ruffled sleeve and bare arm.
      // The split runs down the transparent gap outside the waist.
      // Stop at the fingertips. Extending the diagonal across the lower
      // lattice compresses its outer cells under opposing arm/hip turns.
      const down=arSmoothstep((y-349)/229)*(1-arSmoothstep((y-844)/208));
      const gap=arClamp(y-468,0,393);
      const split=94+.245*gap+.00032*gap*gap;
      const arm=down*arSmoothstep((edge-split+23)/46);
      if(arm>0){
        const wrist=freeSleeve(r,x,y,side,true);
        p[0]=mix(p[0],wrist[0],arm);
        p[1]=mix(p[1],wrist[1],arm);
      }
      // Above the waist the narrow ribbons follow the tie joint. Let the
      // tips lag without dragging the knot or making a second bow.
      if(y<415){
        const bow=arSmoothstep((y-320)/63)*Math.exp(-((dx/35)**4));
        p[0]+=bow*arClamp(r.tie,-10,10)*.27*(1-arSmoothstep((y-385)/30));
        const cuff=arSmoothstep((edge-77)/32)*arSmoothstep((y-312)/34);
        p[1]-=cuff*arSmoothstep((415-y)/51)*(side>0?r.reachL:r.reachR)*2.6;
      }
      // Quieten the lower body towards the feet. The hem inherits the
      // delayed rotation of the waist while the front pleats open in a turn.
      if(y>508){
        const skirt=arSmoothstep((y-508)/333)*(1-arm);
        const ground=arSmoothstep((y-707)/844)*(1-arm);
        const swing=arClamp(15*r.turnLag+6*(r.waist-r.chest)-42*r.rollRad,-21,21);
        const lift=arSmoothstep((y-662)/220)*(1-arSmoothstep((y-898)/148));
        const pleat=Math.sin(dx*.058+.9*r.waist);
        p[0]+=(x-p[0])*ground+swing*skirt*(1-ground);
        p[1]+=(y-p[1])*ground+skirt*lift*(swing*.017*dx/6+1.55*r.turnLag*pleat);
        p[2]+=(1-ground)*skirt*(.014*r.waist*pleat-.01*r.turnLag);
      }
      return p;
    }

    function creamTexture(){
      const key='cream-dress';
      if(materialSheets.has(key))return materialSheets.get(key);
      // Use native pixels. Keep the reference file intact, sampling only
      // the clothing and limbs. The head and moving throat are live meshes.
      const img=partCanvas(1440,2820),g=img.getContext('2d');
      g.translate(-366,-840);
      const collar=new Path2D('M366 881 L980 870 Q989 851 1029 852 L1027 878 '+
        'Q1035 884 1042 884 L1044 874 C1047 870 1071 872 1073 883 '+
        'Q1086 880 1099 883 Q1100 874 1117 872 Q1134 871 1134 874 L1136 884 '+
        'L1146 881 L1143 852 Q1183 851 1192 870 L1806 881 V3660 H366Z');
      // Skip two faint detached marks outside the elbows and the old
      // white matte between the knees, beyond the continuous ink.
      collar.rect(750,1210,18,20);
      collar.rect(1404,1210,18,20);
      const edge=[[2250,1050],[2315,1041],[2370,1037],[2415,1036],[2470,1034],
        [2495,1033],[2520,1030],[2545,1026],[2570,1024],[2595,1022],[2645,1019],
        [2695,1016],[2745,1014],[2810,1013]];
      for(const side of [-1,1]){
        collar.moveTo(1086,2250);
        for(const [y,x] of edge)collar.lineTo(1086+side*(1086-x),y);
        collar.lineTo(1086,2810);collar.lineTo(1086,2250);collar.closePath();
      }
      g.clip(collar,'evenodd');
      g.drawImage(loadedImgs['wear/cream'],0,0);
      materialSheets.set(key,img);
      return img;
    }

    function renderCream(r){
      if(state.layerVisible.neck!==false){
        lookCut('cream-neck',[CX-31,248,62,64],12,18,g=>{
          const skin=new Path2D('M-26.7 248 Q-25.2 288 -28.3 307 H28.3 Q25.2 288 26.7 248Z');
          g.translate(CX,0);
          g.fillStyle=stops(g.createLinearGradient(-27,0,27,0),[
            [0,'#e3bdb4'],[.08,'#f5dacf'],[.39,'#fce9de'],[.86,'#fff1e7'],[1,'#f4d8cd']]);
          g.fill(skin);
          g.strokeStyle='#814d4b';g.lineWidth=1.09;g.stroke(skin);
        },(x,y)=>projectVest(r,x,y),{compact:[8,12],mask:1});
        renderNeckShadow(r,[[183,9],[183,30],[181,54],[236,54],[234,30],[234,9]]);
      }
      renderer.surface('cream-dress',creamTexture(),creamBounds,78,110,
        (x,y)=>creamVertex(r,x,y),{flow:creamFlow,compact:[40,57],aa:true});
    }
