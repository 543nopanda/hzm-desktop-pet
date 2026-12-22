    // IDs are local wardrobe choices. Six codes per hat preserve all
    // combinations of the two glasses and the independent star pin.
    // Leave 46..51 unassigned (an obsolete cap in a private prototype).
    // Keep retired ID 2 and its packet range reserved for old recordings.
    const hatKinds=['none','beret',null,'raccoon'];
    const hatPackets=[0,40,52,58];

    // A common, gently foreshortened dome in the local head frame.
    // The centre of the band turns further than the lateral silhouette.
    // Elevation is measured from the back of the crown to the forehead.
    function crownProjector(r,radius,lift,depth,width=1){
      const sy=r.sinYaw,sp=r.sinPitch,shrink=.21*(1-r.cosYaw);
      const sideWidth=width*(state.hairStyle==='long'?1.015:1);
      return (x,y)=>{
        const u=arClamp(x/radius,-1,1);
        const z=10+depth*(1-u*u)*(.42+.58*arSmoothstep((y+29)/125));
        const px=x*(1-shrink)+sy*z;
        const py=y+lift-sp*(z-11)+(1-r.cosPitch)*(119-y)+4.2*u*r.yaw;
        return r.head(CX+sideWidth*px,py,1-.081*u*r.yaw-.022*r.pitch);
      };
    }

    // Tilt and parallax are obtained from the same sewn-on point as
    // the band. Only lengths beyond the knot are allowed to swing.
    function hatPin(r,project,x,y,turn,free=0){
      const [a,b]=project(x,y),[ax,ay]=project(x+1,y);
      const ang=Math.atan2(ay-b,ax-a)+turn;
      const cs=Math.cos(ang),sn=Math.sin(ang);
      const scale=r.headScale;
      const width=arClamp(Math.hypot(ax-a,ay-b)/scale,.69,1.12);
      const bend=free*Math.tanh((r.ribbonB-.32*phys.cherryAngle)/7.5);
      return (u,v)=>{
        const X=u*width+v*bend*arSmoothstep((v-2)/36);
        return [a+scale*(cs*X-sn*v),b+scale*(sn*X+cs*v),1-.043*r.yaw*x/100,1];
      };
    }

    function hatShadow(r,drop,opacity,start=.29,end=.76){
      if(!state.fringeShadow)return null;
      const angle=r.headRotation*.58;
      const distance=drop*(1+.19*r.pitch);
      return {dx:.75-2*r.yaw-distance*Math.sin(angle),dy:distance*Math.cos(angle),alpha:opacity,start,end};
    }

    // Keep fabric grain tied to the UV map. Painting uses a local
    // deterministic sequence, independent of blink and gesture timing.
    function fabricRandom(seed){
      return ()=>{
        seed=(Math.imul(1664525,seed)+1013904223)>>>0;
        return seed/4294967296;
      };
    }

    // Build each garment once per pose and reuse it for framing, the
    // back pass and the front pass. A paused pose can change outfit.
    function hatRig(r){
      const key=state.hat+'-'+state.hairStyle+'-'+state.fringeShadow;
      if(r.hatRig?.key===key)return r.hatRig;
      const back=[],front=[],outline=[];
      const add=(behind,id,rect,grid,compact,paint,map,edge,contact=null)=>{
        (behind?back:front).push({id:'hat-'+id,rect,grid,compact,paint,map,contact});
        for(const [x,y]of edge)outline.push(map(x,y));
      };
      if(state.hat===1)fitBeret(r,add);
      if(state.hat===3)fitRaccoon(r,add);
      return r.hatRig={key,back,front,outline};
    }

    function hatBounds(r){return hatRig(r).outline;}

    function drawHatParts(parts){
      for(const {id,rect,grid,compact,paint,map,contact} of parts)
        lookCut(id,rect,...grid,paint,map,{compact,contact,aa:true});
    }

    function drawHatBack(r){drawHatParts(hatRig(r).back);}
    function drawHatFront(r){drawHatParts(hatRig(r).front);}
