    // Independent UV islands taken from the supplied front-hair texture.
    // All mask and anchor coordinates are local to the 278 x 274 art sheet.
    const fringe = MANIFEST.fringe;
    const fringeLocks = fringe.locks;
    const lockByKey = new Map(fringeLocks.map(part=>[part.key,part]));
    const fringeStrength = new Map(fringeLocks.map(lock=>[lock.key,1]));
    const hairDynamics = new Map(fringeLocks.map(lock => [lock.key,{
      root:0,rootV:0, tip:0,tipV:0, lift:0,liftV:0, drive:0,nod:0
    }]));

    function clearFringeMotion() {
      phys.rollInput=phys.rollBend=phys.rollBendV=phys.rollFree=phys.rollFreeV=0;
      phys.twinSupportHistory=null;
      for(const k of twinKeys)phys[k]=phys[k+'V']=0;
      for(const a of capDynamics.values())a.x=a.v=a.tip=a.tipV=0;
      for(const a of hairDynamics.values()) {
        a.root=a.rootV=a.tip=a.tipV=a.lift=a.liftV=a.drive=a.nod=0;
      }
    }

    function prepareFringe() {
      if (materialSheets.has('crown')) return;
      if (loadedImgs.crown) {
        for(const key of ['crown',...fringeLocks.map(part=>part.key)]) {
          materialSheets.set(key,loadedImgs[key]);
        }
        return;
      }
      const source=loadedImgs[fringe.source];
      const {w,h}=layerMeta[fringe.source];
      const make=(width,height)=>{
        const sheet=document.createElement('canvas');
        sheet.width=width*DENSITY;
        sheet.height=height*DENSITY;
        return sheet;
      };
      const crown=make(w,h);
      const g=crown.getContext('2d');
      g.scale(DENSITY,DENSITY);
      g.drawImage(source,0,0,w,h);
      const cut=new Path2D(fringe.cut);
      g.globalCompositeOperation='destination-out';
      g.fill(cut);
      materialSheets.set('crown',crown);
      for(const part of fringeLocks) {
        const [x,y,width,height]=part.box;
        const sheet=make(width,height);
        const ctx=sheet.getContext('2d');
        ctx.setTransform(DENSITY,0,0,DENSITY,-DENSITY*x,-DENSITY*y);
        const path=new Path2D(part.mask);
        ctx.clip(path);
        ctx.drawImage(source,0,0,w,h);
        materialSheets.set(part.key,sheet);
      }
    }

    // Tangential inertia from roll is separate from steady gravity. The
    // bend follows the moving part, the tip has a longer response. At rest
    // the velocity drive goes to zero even with the head held at an angle.
    function stepRollLocks(dt,vz){
      const impulse=vz-phys.rollInput;
      phys.rollInput+=-Math.expm1(-18*dt)*impulse;
      const drive=-.29*(vz+1.25*impulse)*state.physGain;
      phys.rollBendV+=((drive-phys.rollBend)*324-24.48*phys.rollBendV)*dt;
      phys.rollBend+=phys.rollBendV*dt;
      phys.rollFreeV+=((phys.rollBend-phys.rollFree)*441-26.25*phys.rollFreeV)*dt;
      phys.rollFree+=phys.rollFreeV*dt;
    }

    // Work in head coordinates *after* each lock has rolled around the
    // cheek. Moving rest-space rows first can invert the narrow cells at
    // the temple. The two bounded shears below share the same field on
    // both sides of a cut. Roots stay fixed, free ends lag the mid-length.
    function projectRollHair(r,p){
      if(!phys.rollBend&&!phys.rollFree)return p;
      if(!r.hairSwing){
        const c=Math.cos(r.headRotation),s=Math.sin(r.headRotation);
        const gain=1-.85*arSmoothstep((Math.abs(r.yaw)-.18)/.62);
        const speed=phase=>gain*43*Math.tanh(mix(phys.rollBend,phys.rollFree,phase)/43);
        r.hairSwing={c:c/r.headScale,s:s/r.headScale,C:c*r.headScale,S:s*r.headScale,
          mid:speed(.24),end:speed(.53)};
      }
      const {c,s,C,S,mid,end}=r.hairSwing;
      const X=p[0]-r.headX,Y=p[1]-r.headY;
      const v=Y*c-X*s+PIVOT_Y;
      if(v<=91)return p;
      const u=X*c+Y*s-32*r.yaw;
      const side=arSmoothstep((Math.abs(u)-21)/110);
      const t=arClamp((v-91)/139,0,1);
      const bend=t*t*(2.38-1.38*t);
      const glide=mix(mid,end,bend)*bend;
      const dx=glide*(1-.55*side);
      const arc=arClamp((u+dx)/149,-1,1);
      const dy=-glide*(.17*glide/150+arc*(.31-.15*arc*arc));
      p[0]+=dx*C-dy*S;
      p[1]+=dx*S+dy*C;
      return p;
    }

    // Each lock has a damped hinge, a softer tip and a short vertical
    // response. Velocities are measured in degrees/s in head space. A
    // positive sweep carries the hair towards the previous head position.
    function stepFringe(dt,ax,ay,az,vx,vy,vz,lateral=0) {
      const gain=state.physGain;
      const yaw=ax/30;
      stepCrown(dt,vx,vy,vz+.43*lateral,az);
      stepRollLocks(dt,vz+lateral);
      for (const part of fringeLocks) {
        const a=hairDynamics.get(part.key);
        const f=part.frequency;
        const arm=part.margin;
        // Separate drag from changes of angular velocity. The latter
        // changes sign on braking, so a stopped head releases the tips
        // instead of drawing them slowly back along the incoming path.
        const velocity=(vx*4.8+vz*3.4)*part.lag*(part.parent?.82:1);
        const blend=-Math.expm1(-f*.86*dt);
        const transient=(velocity-a.drive)*blend/(dt*f*.86);
        a.drive+=blend*(velocity-a.drive);
        const wind=velocity+transient*(part.parent?1.62:1.45);
        const gravity=(az*.228+ax*.03)*(1-.13*arm*yaw);
        const pull=gravity*gain+state.dragImpulse*(arm || .33)*.36;
        a.rootV+=((pull-a.root)*f*f -2*f*part.damping*a.rootV-wind*gain)*dt;
        a.root+=a.rootV*dt;
        const tipF=f*(part.parent?.92:.76);
        a.tipV+=((a.root*1.22-a.tip)*tipF*tipF-1.25*tipF*a.tipV
                 -.49*a.rootV-wind*.36*gain)*dt;
        a.tip+=a.tipV*dt;
        // A nod bends the same lock vertically. Releasing the head reverses
        // the transient, so the lock can settle without a second idle loop.
        const liftF=f*(part.parent?1.13:1.04);
        const nod=(vy-a.nod)*blend/(dt*f*.86);
        a.nod+=blend*(vy-a.nod);
        const up=(ay*.041-.13*Math.abs(a.tip-a.root))*gain;
        // A thin offshoot already inherits pitch from its parent. Give
        // it less travel but a slightly quicker release than the main bang.
        const pitchDrive=part.parent?2.16*vy+2.2*nod:2.85*vy+1.8*nod;
        a.liftV+=((up-a.lift)*liftF*liftF-1.26*liftF*a.liftV
                   +(pitchDrive+arm*.095*vx)*gain)*dt;
        a.lift+=a.liftV*dt;
      }
    }

    // Use the distance along the painted centreline for the spring and
    // average the tangent over a short neighbourhood. An isolated jag in
    // the cut mask must never introduce a kink in the moving hair.
    function traceFreeEnd(spec){
      const {at,edges}=strandGuides.get(spec.key);
      const start=spec.hinge,end=spec.end??spec.tip[1];
      const samples=64,ds=(end-start)/samples;
      const center=y=>{
        const [l,r]=at(y);
        return (l+r)*.5;
      };
      const radius=Math.min(13,(end-start)*.17);
      const axis=[],slope=[],dist=[0];
      for(let i=0;i<=samples;i++){
        const y=start+i*ds;
        const a=Math.min(y-radius,edges.at(-1)[0]-radius);
        const b=Math.min(y+radius,edges.at(-1)[0]);
        const dx=(center(b)-center(a))/(b-a);
        axis.push(center(y));
        slope.push(dx/Math.hypot(dx,1));
        if(i)dist.push(dist[i-1]+Math.hypot(ds,axis[i]-axis[i-1]));
      }
      const length=dist[samples];
      return y=>{
        const u=arClamp((y-start)/ds,0,samples),i=Math.min(samples-1,Math.floor(u));
        const value=table=>mix(table[i],table[i+1],u-i);
        return [value(dist)/length,value(axis),value(slope)];
      };
    }
    function freeEndFrame(spec,y){
      const guide=strandGuides.get(spec.key);
      const sample=guide.sample??=traceFreeEnd(spec);
      return sample(y);
    }

    function fringeOffset(r,part,u,v) {
      const a=hairDynamics.get(part.key);
      const span=part.tip[1]-part.hinge;
      // Stay welded through the whole root patch. Carry the parent's
      // tangent into the first few units of the fork, then release it
      // gradually instead of stopping its derivative at the cut.
      const parent=lockByKey.get(part.parent);
      const past=v-part.hinge;
      if(past<=0)return parent?fringeOffset(r,parent,u,v):[0,0];
      const overlap=span*.17;
      // The fine lock at the brow grows from the lower half of the
      // centre strand. It needs the parent's changing latitude all the
      // way down the forehead, including the bend past the far eye.
      const brow=part.key==='fringe-thread-left';
      const [px,py]=parent?fringeOffset(r,parent,u,brow?v:part.hinge-overlap*Math.expm1(-past/overlap)):[0,0];
      const [t,axis,slope]=freeEndFrame(part,v);
      const weight=t*t*(2-t);
      const short=arClamp((76-span)/42,0,1);
      const local=(u-axis)/Math.max(40,span);
      const far=Math.max(0,part.margin*r.yaw);
      const travel=part.travel*(1-.44*far);
      const swing=mix(a.root,a.tip,.76*weight);
      // Limit curvature on the two thin wisps. Their tips have less room
      // to rise than a full-length lock when a nod and a turn coincide.
      const arc=travel*Math.tanh(swing/travel)*(1-(part.wrap ? .49 : .23)*r.yaw*r.yaw);
      const lift=part.lift*Math.tanh(a.lift/part.lift);
      const depth=part.depth*r.sinYaw;
      const sweep=arc+part.sweep*r.yaw+depth;
      // Project the swing partly along the local normal. A curved tip
      // rises on the outward stroke and settles on the return stroke.
      // When the hinges pull in opposite directions the tip still
      // swings, but its vertical lever must shorten to avoid buckling.
      const hingeLoad=part.parent?arSmoothstep((Math.abs(a.root-a.tip)-8)/26):0;
      const tilt=.31*arClamp(local,-.7,.7)+slope*(part.parent?.47-.26*hingeLoad:.34);
      const drop=lift-arc*tilt-.038*arc*arc-part.depth*r.sinPitch;
      const strength=Math.min(1.5,state.fringeGain*fringeStrength.get(part.key));
      // Keep the painted outer overlap under the bob. The loose inner
      // edge has more room to travel than the narrow tip by the temple.
      const seam=part.margin<0 ? u-60 : 218-u;
      const free=part.margin ? .42+.58*arSmoothstep(seam/35) : 1;
      const gain=weight*strength*free;
      if(brow){
        // Share the broad sweep, then flex around the local parting.
        // Allow free outward travel and ease the inward stroke before
        // the thin outline slides underneath the entire adjacent tip.
        const relative=1.68*Math.tanh((arc-.26*r.yaw)*strength/1.68);
        const slip=relative-.43-.18*arSmoothstep(-r.yaw);
        return [px+weight*slip,py+weight*(.95*Math.tanh(lift*strength)-.41*slope*slip)];
      }
      const inherit=1-.23*weight;
      // The centre lock curves across the far eye as its free edge comes
      // around the forehead. Begin below the fork to avoid a scalp seam.
      // Keep the far pupil visible while looking down. On an upward
      // glance the fringe needs a little extra travel to stay in front.
      const pitchBias=1+.54*r.pitch-Math.max(0,-r.pitch)*(.69-.17*r.yaw);
      const wrap=part.wrap ? r.yaw*Math.abs(r.yaw)*part.wrap[r.yaw>0?1:0]
        * arSmoothstep((v-part.wrapStart)/(part.tip[1]-part.wrapStart))*pitchBias*(r.yaw>0?.91:.93) : 0;
      const close=part.margin<0?Math.max(0,r.yaw):0;
      const veil=arSmoothstep((v-part.hinge)/37)*(1-arSmoothstep((v-130)/74));
      const shell=part.wrap?r.yaw*arSmoothstep((v-part.hinge)/42)*
        (1-arSmoothstep((v-125)/53)):0;
      const edge=arSmoothstep((v-130)/24)*(1-arSmoothstep((v-158)/37));
      const point=part.wrap?Math.max(0,r.yaw)**2*arSmoothstep((v-158)/32):0;
      const reach=part.wrap&&r.yaw<0?arSmoothstep((v-76)/86)
        *arSmoothstep(-r.yaw)*(.45+11.35*(1-r.yaw*r.yaw)):0;
      return [px*inherit+wrap-reach+mix(sweep,4.2*Math.tanh(sweep/4.2),short)*gain
                +close*veil*arSmoothstep((u-57)/40)*11.9
                +shell*(r.yaw>0?5.11:.27)+1.47*close*edge*arSmoothstep((u-57)/21)
                +point*(.94-3.07*arSmoothstep((u-143)/15)),
              py*inherit+mix(drop,1.95*Math.tanh(drop/1.95),short)*gain
                - (part.wrap ? .18*r.yaw*r.yaw*weight:0)
                +close*veil*arSmoothstep((u-58)/34)*14.38+point*.429];
    }

    function fringePoint(r,part,x,y) {
      const point=hairVertex(r,x,y,true,false);
      const meta=layerMeta[fringe.source];
      const [dx,dy]=fringeOffset(r,part,x-meta.x,y-meta.y);
      const c=Math.cos(r.headRotation)*r.headScale;
      const s=Math.sin(r.headRotation)*r.headScale;
      // With the loose shoulder lock, the two inner bang tips follow
      // the temple arc a little higher and leave room over the lashes.
      // The short-hair baseline and all common root UVs are unchanged.
      let spread=0,lift=0;
      if((state.hairStyle==='long'||state.eyewear)&&!renderer?.bobView){
        const height=arSmoothstep((y-112)/85),turn=Math.abs(r.yaw);
        const weight=height*(1-.58*turn);
        if(state.hairStyle==='long'){
          const west=part.key==='fringe-left';
          const east=part.key==='fringe-right'||part.key==='fringe-thread-right';
          if(west||east){
            spread=weight*(west?-3.8:3.2);
            lift=weight*(west?7.6:5.2);
          }
        }
        if(state.eyewear){
          // The ends rest just above the bridge. Distribute contact up
          // the middle tuft, including the slim fork beside the eye.
          const onBridge=1-arSmoothstep((Math.abs(x-CX)-23)/41);
          lift+=onBridge*height*arSmoothstep((y-133)/75)*(10.3-1.45*turn);
        }
      }
      point[0]+=(dx+spread)*c-(dy-lift)*s;
      point[1]+=(dx+spread)*s+(dy-lift)*c;
      return projectRollHair(r,point);
    }

    // Each station records both painted edges in the local hair sheet.
    // Interpolate the edges independently. A monotone Hermite slope keeps
    // a hook from overshooting its measured extremum at the return bend.
    function traceGuide(edges,continuousEnds=false){
      const tangents=edges.map(([y,l,r],i)=>{
        const prev=edges[i-1],next=edges[i+1];
        return [l,r].map((x,k)=>{
          const a=prev?(x-prev[k+1])/(y-prev[0]):0;
          const b=next?(next[k+1]-x)/(next[0]-y):0;
          if(continuousEnds&&(!prev||!next))return a+b;
          return a*b>0?2*a*b/(a+b):0;
        });
      });
      return y=>{
        let j=1;
        while(j<edges.length-1&&y>edges[j][0])j++;
        const a=edges[j-1],b=edges[j],span=b[0]-a[0];
        const t=arClamp((y-a[0])/span,0,1),s=1-t;
        const edge=k=>mix(a[k+1],b[k+1],t*t*(3-2*t))+
          span*t*s*(s*tangents[j-1][k]-t*tangents[j][k]);
        return [edge(0),edge(1)];
      };
    }

    const strandGuides=new Map(Object.entries(fringe.guides).map(([key,guide])=>
      [key,{...guide,at:traceGuide(guide.edges)}]));

    // Invert the distance down a curved lock once at bind time. Keep a
    // few rows in the clear margin for clipping and the moving reflection.
    // Tighter spacing at a bend is paid for by the empty part of the UV.
    function strandFlow(spec,rect,guide){
      const {edges,at}=guide;
      const {x,y}=layerMeta[fringe.source];
      const [X,Y,width,height]=rect,left=X-x,top=Y-y;
      const span=edges.at(-1)[0]-edges[0][0];
      const inset=spec.key.startsWith('brow-');
      const wisp=spec.key.startsWith('wisp-');
      const thin=wisp||!!spec.parent;
      const pad=wisp?.55:thin?1.06:1.72;
      const steps=Math.ceil(height);
      const length=new Float32Array(steps+1);
      let prev=at(top);
      for(let i=1;i<=steps;i++){
        const row=top+height*i/steps;
        const pair=at(row);
        const slope=(pair[0]-prev[0]+pair[1]-prev[1])*.5;
        const t=(row-edges[0][0])/span;
        const curve=Math.min(2,Math.hypot(1,slope*.9));
        const weight=t<0||t>1?(inset?.28:.58):1+.24*arSmoothstep(t);
        length[i]=length[i-1]+curve*weight;
        prev=pair;
      }
      // Columns track the two boundaries. Never rescale the drawing or
      // move UVs in response to the pose. Both clear margins keep a
      // positive width even where a wisp touches the edge of the sheet.
      let last=-1,V,L,R,flank;
      return (u,v)=>{
        if(v!==last){
          last=v;
          const station=length[steps]*v;
          let j=1;
          while(j<steps&&length[j]<station)j++;
          V=(j-1+(station-length[j-1])/(length[j]-length[j-1]))/steps;
          const [l,r]=at(top+height*V);
          L=arClamp((l-left-pad)/width,.014,.944);
          R=arClamp((r-left+pad)/width,L+.034,.986);
          flank=.25*(1-(R-L)*.86);
        }
        const U=u<flank?L*u/flank:u>1-flank?1-(1-R)*(1-u)/flank:
          mix(L,R,(u-flank)/(1-2*flank));
        return [U,V];
      };
    }

    function hairGrid(spec,rect){
      const guide=strandGuides.get(spec.key);
      if(guide){
        if(!guide.bounds||rect.some((v,i)=>guide.bounds[i]!==v)){
          const [cols,rows]=guide.grid;
          guide.bounds=rect.slice();
          const flow=strandFlow(spec,rect,guide);
          flow.strand=true;
          guide.mesh={cols,rows,compact:guide.compact,flow};
        }
        return guide.mesh;
      }
      // The broad bob and lower hemisphere share latitude rows. A band
      // with separate painted islands must not be pinched to one axis.
      if(spec.side!=null&&outsideTemple(spec)){
        return {cols:Math.ceil(rect[2]/3.39),rows:Math.ceil(rect[3]/3.15),
          flow:bobFlow(rect,spec.side)};
      }
      const bend=spec.key.startsWith('ridge-')?.211:.19;
      return {cols:Math.ceil(rect[2]/4.12),rows:Math.ceil(rect[3]/3.87),flow:(u,v)=>{
        const h=v+.062*Math.sin(Math.PI*v);
        return [u+spec.side*bend*4*u*(1-u)*(Math.sin(h*Math.PI*.98)-.46)*1.63,h];
      }};
    }

    // Cast each vertex of the deformed fringe onto the rounded forehead.
    // Shorten the projected distance near the silhouette. The shadow
    // direction stays in light space even as the head rolls.
    function fringeProjection(r,dx,dy,alpha){
      const shadow=[dx,dy,alpha,2];
      const c=Math.cos(r.headRotation)/r.headScale,s=Math.sin(r.headRotation)/r.headScale;
      shadow.project=(x,y)=>{
        const X=x-r.headX,Y=y-r.headY;
        const latitude=(Y*c-X*s+PIVOT_Y-171)/117;
        const u=arClamp((X*c+Y*s-16.8*r.yaw)/91,-1,1);
        const gap=arClamp(1.09-.42*u*u-.21*latitude*latitude-.14*u*r.yaw,.42,1.18);
        return [x+dx*gap-1.17*u*gap,y+dy*gap-.72*u*r.yaw-.34*latitude];
      };
      return shadow;
    }

    function renderFringe(r) {
      if (!state.layerVisible[fringe.source]) return;
      const {x,y}=layerMeta[fringe.source];
      for (const part of fringeLocks) {
        if (state.layerVisible[part.key]===false) continue;
        const [left,top,w,h]=part.box;
        const rect=[x+left,y+top,w,h];
        const small=part.key.includes('thread');
        // Project the very same dynamic mesh. The source of light stays
        // above the viewer as each bundle swings away from the forehead.
        const a=hairDynamics.get(part.key);
        const bend=Math.tanh((a.tip-a.root)*.27);
        const lift=Math.tanh(a.lift*.47);
        const gap=arClamp(4.5+.62*r.dz-1.04*r.pitch+.13*part.depth
          +.94*Math.abs(bend)-1.07*lift+(part.wrap?.6:0),2.25,7.6);
        const shadow=!renderer.bobView&&castsHairShadow(part.key)?
          fringeProjection(r,.69-1.96*r.yaw-.81*bend,small?gap*.61:gap,small?.062:.106):null;
        illuminateLock(r,part,rect,hairGrid(part,rect),shadow);
        drawEndLocks(r,part,rect,shadow);
      }
    }

    // The painted fork sits 7.5 units left of the atlas. The crown pole,
    // root, highlight band and brow lie on different latitudes. Rotate
    // those latitudes at their own radii. Avoid scaling the skull rim.
    function crownPerspective(r,x,y) {
      if(!r.yaw||y>206||state.headMode==='parallax')return [0,0];
      const u=x-(CX-7.5),a=Math.abs(u),turn=r.yaw,side=turn*u;
      const taper=1-arSmoothstep((y-125)/77);
      const latitudeRadius=125*Math.sqrt(Math.max(.13,1-((y-159)/137)**2));
      const across=Math.abs(x-CX);
      const rim=1-arSmoothstep((across/latitudeRadius-.22)/.70);
      const fore=arSmoothstep((y-56)/67);
      const root=arSmoothstep((y-28)/30);
      const pole=-2.8*(1-root);
      const band=8.75*fore;
      const curve=(Math.hypot(u,13)-13);
      const radius=(.077+.105*fore)*curve;
      const foreshorten=.044*u*turn*turn;
      const latitude=(1-.19*r.pitch)*turn*(pole+band-radius);
      const weight=taper*rim;
      return [(latitude-foreshorten)*weight,
        (.112*side*(.41+.59*fore)+.026*r.pitch*side)*weight];
    }

    // Guides follow the existing ink from attachment to free end. Distances
    // are in head units relative to CX, positive to the viewer's right.
    // The narrow hooks, isolated wisps and lower folds have different arcs.
    const lockCurves=new Map();
    function addLockCurve(key,points,gravity,flex,release){
      const [x0,y0]=points[0];
      const segments=[],stations=[[y0,x0,0]];
      let length=0;
      for(let i=1;i<points.length;i++){
        const x=points[i][0]-points[i-1][0],y=points[i][1]-points[i-1][1];
        const distance=Math.hypot(x,y);
        length+=distance;segments.push({x,y,distance});
        stations.push([points[i][1],points[i][0],length]);
      }
      const at=traceGuide(stations,true);
      const last=points.at(-1)[1];
      // A row of the mesh often shares the same material station.
      // Sample the arc once for all points in that row, even across
      // the hook where the horizontal component reverses direction.
      let lastY=NaN,axis,progress,tangent,room;
      const station=(x,y)=>{
        if(y<=y0)return 0;
        if(y>=last)return 1;
        if(lastY!==y){
          lastY=y;
          const [centre,distance]=at(y);
          const slope=(at(Math.min(last,y+.5))[0]-at(Math.max(y0,y-.5))[0])/
            (Math.min(last,y+.5)-Math.max(y0,y-.5));
          axis=centre;
          progress=distance/length;
          tangent=slope/Math.hypot(1,slope);
          room=arSmoothstep((last-y)/13)*arSmoothstep((y-y0)/16);
        }
        return arClamp(progress+room*.34*tangent*8*Math.tanh((x-axis)/8)/length,0,1);
      };
      lockCurves.set(key,{x0,y0,length,segments,station,
        side:Math.sign(x0),gravity,flex,release});
    }
    addLockCurve('temple-wing-west',[[-116,157],[-123,189],[-128,210],[-127,218],[-122,225]],.24,.62,.25);
    addLockCurve('temple-wing-east',[[116,157],[125,194],[127,214],[125,232],[118,242]],.23,.74,.25);
    addLockCurve('temple-west',[[-105,141],[-106,174],[-100,200],[-86,220],[-64,242]],.21,.73,.32);
    addLockCurve('temple-east',[[103,141],[102,178],[96,204],[81,226],[57,248]],.20,.72,.30);
    addLockCurve('temple-tip-west',[[-90,156],[-88,180],[-83,195],[-76,209],[-61,223]],.24,.84,.31);
    addLockCurve('temple-tip-east',[[86,156],[83,182],[80,200],[72,216],[58,232]],.25,.86,.31);
    addLockCurve('wisp-west',[[-92,75],[-109,101],[-126,129],[-137,163],[-135,185]],.22,.69,.31);
    addLockCurve('wisp-east',[[118,130],[133,180],[138,210],[133,232]],.23,.74,.24);
    addLockCurve('side-tip-west',[[-114,180],[-117,200],[-110,236],[-93,264]],.24,.61,.29);
    addLockCurve('side-tip-east',[[117,152],[125,174],[122,214],[112,246]],.26,.77,.30);
    addLockCurve('bob-east',[[104,205],[99,218],[88,231],[77,242],[61,249]],.12,.36,.44);
    addLockCurve('hem-west',[[-109,204],[-103,222],[-84,242],[-75,264],[-68,284]],.22,.62,.32);
    addLockCurve('hem-east',[[114,173],[116,193],[113,213],[108,227],[105,255]],.21,.64,.30);
    addLockCurve('nape-lock-west',[[-91,205],[-77,227],[-57,246],[-43,266],[-40,285]],.29,.57,.31);
    addLockCurve('nape-lock-east',[[91,205],[77,227],[57,246],[43,266],[40,285]],.25,.57,.31);

    // Resolve still gravity and transient motion separately. Integrate
    // the tangent rotations over the arc, preserving each rest length.
    // A lock swinging in towards the cheek starts bending farther down.
    // Work once per frame, never integrate anew at each mesh vertex.
    function integrateLockCurve(r,key,curve){
      const {side,length,segments,gravity,flex,release}=curve;
      const a=capDynamics.get(key);
      const gain=layerMotion(key);
      const far=arSmoothstep((side*r.yaw-.07)/.63);
      const close=arSmoothstep((side*r.headRotation+.04)/.52);
      const slope=release+.17*(1-close);
      const near=arSmoothstep((-side*r.yaw-.30)/.64);
      // Folded tips already use most of their lateral clearance when
      // the turn approaches a profile. Apply curvature only on the
      // visible side of the original length, then let the skull occlude it.
      const loose=key.startsWith('hem-')||key.startsWith('side-tip-');
      const hook=key.startsWith('temple-wing-');
      const weight=gain*(1-(hook?.39:.94)*far)*(1-near*(loose?.82:.19));
      const angle=arClamp(r.headRotation*state.physGain,-.59,.59)*gravity*weight;
      const wind=-a.travel*flex*weight*2.18/length;
      const c=Math.cos(r.headRotation)*r.headScale,s=Math.sin(r.headRotation)*r.headScale;
      const steps=32,ds=length/steps,values=new Float32Array(2*(steps+1));
      let i=0,travel=0,offset=0,ox=0,oy=0;
      for(let j=1;j<=steps;j++){
        const t=(j-.5)/steps;
        const lag=arSmoothstep((t-.18)/.81);
        const drag=wind*Math.tanh(.56*mix(a.x,a.tip,.83*lag));
        const theta=angle*arSmoothstep((t-slope)/.45)+drag*arSmoothstep((t-.09)/.57);
        const sn=Math.sin(theta),cs=Math.cos(theta)-1;
        const goal=j*ds;
        while(travel<goal-1e-7&&i<segments.length){
          const {x,y,distance}=segments[i];
          const advance=Math.min(goal-travel,distance-offset);
          const share=advance/distance;
          ox+=(x*cs+y*sn)*share;
          oy+=(y*cs-x*sn)*share;
          travel+=advance;offset+=advance;
          if(offset>=distance-1e-7){offset=0;i++;}
        }
        values[2*j]=c*ox-s*oy;
        values[2*j+1]=s*ox+c*oy;
      }
      return values;
    }

    function drapeLock(r,key,x,y,p){
      const curve=lockCurves.get(key);
      if(!curve||y<=curve.y0)return p;
      const {y0}=curve;
      const t=curve.station(x-CX,y);
      if(!t)return p;
      const paths=r.lockPaths??=Object.create(null);
      const path=paths[key]??=integrateLockCurve(r,key,curve);
      const index=t*(path.length/2-1);
      const k=Math.min(Math.floor(index),path.length/2-2);
      const j=k*2,f=index-k;
      // Ignore the continuation of a fold on the opposite side of the
      // atlas, where even a horizontal extension can run past the pivot.
      const seated=key.startsWith('nape-')?arSmoothstep((curve.side*(x-CX)-7)/31):1;
      const free=arSmoothstep((y-y0)/34)*seated;
      p[0]+=free*mix(path[j],path[j+2],f);
      p[1]+=free*mix(path[j+1],path[j+3],f);
      return p;
    }

    // Springs have their own velocities even when adjacent roots occupy
    // the same material point. No screen-space translation is accumulated.
    const capDynamics=new Map();
    function stepCrown(dt,vx,vy,vz,az){
      for(const a of capDynamics.values()){
        const w=a.frequency,k=a.damping;
        const hanging=lockCurves.has(a.key);
        // Only velocity feeds a freely bending lock. The holding angle
        // comes from the projected head, including the body's tilt.
        const settle=hanging?0:az*.043;
        const drive=hanging?vx*.0091+vz*.0107:vx*.0095+vz*.0068;
        const target=(settle+drive*(1-.09*a.side)+vy*.0014*a.side)*state.physGain;
        a.v+=((target-a.x)*w*w-2*k*w*a.v)*dt;
        a.x+=a.v*dt;
        // The second hinge is carried by the first one. Give the tips
        // less damping on thin strands, but constrain the after-swing.
        const f=w*(a.key.startsWith('wisp')?.94:1.28);
        a.tipV+=((a.x-a.tip)*f*f-2*f*(.25+.61*k)*a.tipV)*dt;
        a.tip+=a.tipV*dt;
      }
    }

    // The wing and the front lock share a root and a projected latitude.
    // Seat the middle of the fork against the lock in its own UV frame.
    // Only its last third can lift away, gradually, and the turn never
    // changes the artist's opacity or the width of the silver line.
    function templeWingPoint(r,spec,x,y){
      const {side,key}=spec;
      const west=side<0;
      const across=(x-CX)*side;
      const far=arSmoothstep(side*r.yaw/.91);
      const near=arSmoothstep(-side*r.yaw/1.02);
      const h=arClamp((y-157)/(west?68:85),0,1);
      const reach=arSmoothstep(h);
      const arc=16*h*h*(1-h)*(1-h);
      const retreat=arSmoothstep((h-.15)/.86);
      // Keep a little more daylight at the far tip. Shortening the path
      // along the fringe avoids pulling the point through the lower bob.
      const join=arSmoothstep((y-173)/(west?27:32));
      const seat=join*((west?2.63:3.33)*reach+(west?.94:1.21)*arc*(1-.75*far));
      const tuck=far*((west?5.67:6.48)*retreat+.24*arc);
      // Keep an air gap only below the fork. Pull the middle of the
      // loose hook towards its bevel, without sliding the shared root.
      const bevel=west?arc*(.61+1.08*far)*(1-near):0;
      const travel=near*((west?-1.22:.28)*arSmoothstep(h/.81)
        +(west?1.66:1.41)*reach+(west?.48:.3)*arc
        -(west?.51:1.22)*arSmoothstep((h-.51)/.49));
      const clearance=west?0:5.52*arSmoothstep(-r.yaw/.91)*arSmoothstep((y-160)/80);
      const lift=near*(west?13.55:18.4)*h*h*(1.88-.88*h)+clearance;
      const [slide,drop]=west?[0,0]:tiedForkTravel(r,across,y);
      // The cherry-side return wraps in front of the backing. Lower
      // the end into its pocket instead of racing up the outer contour.
      const wrap=west?0:1.81*near*reach;
      const px=CX+side*(across+travel-seat-tuck-slide-bevel-wrap);
      const py=y-lift-far*reach*(west?4.8:8.24)+drop;
      const p=crownPoint(r,capTuning.get(west?'temple-west':'temple-east'),px,py);
      return drapeLock(r,key,x,y,p);
    }

    // These three cuts meet below the silver hook. The cheek covers
    // their joint, and the entire fork overlaps the back of the head.
    // Share a material coordinate through a reversal so the root cannot
    // slide across a different outline when yaw crosses zero.
    function cheekFork(key){
      return key==='bob-west'||key==='hem-west'||key==='side-tip-west';
    }

    function lowerBobPoint(r,spec,x,y){
      const d=CX-x;
      const across=arSmoothstep(-r.yaw/.95);
      const open=arSmoothstep(r.yaw/.94);
      const seat=across*arSmoothstep((y-119)/56);
      // Wrap under the cheek by shortening the longitudinal path.
      // The two short inked ends stay in front of the rear lining.
      // The raised hook reveals the bevel on its backing. Keep that
      // bevel just underneath the ink without changing the free tips.
      const overlap=open*2.18*arSmoothstep((y-159)/21)*(1-arSmoothstep((y-188)/29));
      const radius=d+overlap-seat*(1.6+.134*(d-115)+3.56*arSmoothstep((y-173)/92));
      const row=y-seat*.325*(y-176);
      const p=crownPoint(r,capTuning.get('temple-west'),CX-radius,row);
      if(open>0){
        // The outer feather releases earlier than the inner point.
        // Roll the ends together in the local frame, leaving the seam
        // under the temple even as the neck and shoulders turn.
        const outer=arSmoothstep((d-72)/51);
        const dx=-open*22.5*arSmoothstep((y-204+15*outer)/88);
        const dy=-open*6.78*arSmoothstep((y-180)/67);
        const c=r.headScale*Math.cos(r.headRotation),s=r.headScale*Math.sin(r.headRotation);
        p[0]+=dx*c-dy*s;
        p[1]+=dx*s+dy*c;
      }
      p[2]*=1-.041*open-.076*across;
      return drapeLock(r,spec.key,x,y,p);
    }

    // The three lower cuts meet behind the cherry.
    function forkBacking(key){
      return cheekFork(key)||key==='bob-east'||key==='hem-east'||key==='side-tip-east';
    }

    // The cherry is below the outer fork. Carry the cuts around its
    // upper edge on the same arc, with a little daylight at the tip.
    // The painted speck at the inside of the hem stays under the cheek.
    function tiedForkTravel(r,d,y){
      if(y<=155||d<=76)return [0,0];
      // Both cuts turn over the bead on the same latitude. The gap
      // between their two outlines must not open into a triangular slit
      // during the slow part of the turn. Leave the tip free below it.
      const joint=arSmoothstep((y-155)/55)*(1-arSmoothstep((y-219)/33))
        *arSmoothstep((d-80)/29)*(1-arSmoothstep(-r.yaw/.42));
      const free=arSmoothstep((y-155)/84)*arSmoothstep((d-76)/31);
      const turn=arSmoothstep(r.yaw/.83);
      const bend=arSmoothstep(r.yaw/0.56)*(1-arSmoothstep((r.yaw-.4)/.46));
      return [free*(8.07*turn+3.8*bend)+joint*(2.72+2.38*bend-.52*turn),free*4.15*turn];
    }

    function forkBackingPoint(r,spec,x,y){
      const [slide,drop]=tiedForkTravel(r,x-CX,y);
      // The lower silver edge and the ash fold underneath it are one
      // continuation of the hook, including the turn towards the viewer.
      // Their latitude is shared above the fork. Only the free end can
      // move relative to the upper part, just clear of the cherry.
      const outer=spec.key!=='bob-east';
      const near=outer?arSmoothstep(-r.yaw/.91):0;
      const t=arSmoothstep((y-158)/89);
      const curl=near*arSmoothstep((y-155)/48);
      const d=x-CX-slide-curl*(1.67+1.98*t),a=arSmoothstep(r.yaw/.91);
      const rowY=y+drop-near*t*(14.73+2.63*t);
      const h=arSmoothstep((rowY-172)/82);
      const radius=d-a*(1.15+.16*(d-115)+1.75*h);
      const row=rowY-a*.309*(rowY-176);
      const p=crownPoint(r,capTuning.get('temple-east'),CX+radius,row);
      p[2]*=1-.082*a;
      return drapeLock(r,spec.key,x,y,p);
    }

    // Top edge of the native source directly above the parting.
    const crestEdge=traceGuide([
      [240,134],[276,100],[312,74],[352,50],[395,29],[420,22],[446,16],[475,13],
      [490,13],[510,15],[527,20],[548,11],[579,1],[601,.8],[620,2],[647,7],
      [673,13],[697,21],[720,30],[742,40],[784,62],[822,88],[858,119]
    ].map(([x,y])=>[245.4+x/4,25.8+y/4,0]),true);

    function crownPoint(r,spec,x,y){
      const p=looseCrownPoint(r,spec,x,y);
      if(state.hairStyle==='twin'&&spec.key.startsWith('temple-')&&!renderer?.bobView){
        // The high ties leave no bob backing beneath the far cheek.
        // Carry the point, lining, mint reflection and shadow on one
        // projected latitude. A row shear preserves local surface area.
        const side=spec.side,turn=side*r.yaw;
        const west=side<0;
        if(turn>(west?0:-.18)){
          const c=Math.cos(r.headRotation),s=Math.sin(r.headRotation);
          const row=PIVOT_Y+((p[1]-r.headY)*c-(p[0]-r.headX)*s)/r.headScale+15*r.pitch;
          // The outside lash and the jaw travel different distances on
          // a nod. Wrap the inner edge first, then curl only the free tip.
          const down=Math.max(0,-r.pitch),up=Math.max(0,r.pitch);
          const far=arSmoothstep((turn-.09)/.72);
          const wrap=arSmoothstep(turn/.49),under=arSmoothstep((row-140)/43);
          const tip=arSmoothstep((row-187)/48);
          const orbit=(west?8.6:12.2)*far*arSmoothstep((row-146+2*r.pitch)/93);
          const cheek=west
            ?wrap*(under*(.85+4.95*down)+tip*(3.55+.95*down-1.8*up))
            :under*((3.7+5.2*down)*arSmoothstep((turn-.21)/.55)*(1-.87*tip)
              +tip*(4.9+3.05*down-2.1*up+3.8*arSmoothstep(turn/.26)-6.1*far)
                *arSmoothstep((turn+.18)/.23));
          const dx=-side*(orbit+cheek)*r.headScale;
          p[0]+=dx*c;p[1]+=dx*s;
        }
      }
      // The parted roots, ridges and both temples use the same tangent.
      // The far dorsal rim can then slide underneath the inner temple.
      if(y<122&&!cheekFork(spec.key)&&!spec.key.startsWith('wisp-')){
        const a=x-377.4,d=Math.abs(a),side=Math.sign(a);
        const far=arSmoothstep((side*r.yaw-.04)/.79);
        const release=spec.key==='temple-east'||spec.key==='temple-west'
            ?arSmoothstep((side*r.yaw-.18)/.55)*arSmoothstep((y-49)/34):0;
        const lock=(1-arSmoothstep((y-28)/94))*(1-release);
        const q=hairVertex(r,x,y,true);
        const c=Math.cos(r.headRotation)*r.headScale,s=Math.sin(r.headRotation)*r.headScale;
        const lift=(1-arSmoothstep((y-31)/23))*arSmoothstep((r.yaw-.22)/.63)*3.4;
        const dx=-side*far*3*arSmoothstep((d-6)/61);
        const dy=-lift;
        p[0]=mix(p[0],q[0]+dx*c-dy*s,lock);
        p[1]=mix(p[1],q[1]+dx*s+dy*c,lock);
      }
      return p;
    }

    function looseCrownPoint(r,spec,x,y){
      if(cheekFork(spec.key))return lowerBobPoint(r,spec,x,y);
      if(spec.key==='bob-east'){
        // The pointed end tucks behind the cheek. Bury its blunt root
        // inside the silver hook even on a nod through centre.
        const root=arSmoothstep((x-CX-73)/27);
        return forkBackingPoint(r,spec,x-1.4-4.2*root,y-1);
      }
      if(forkBacking(spec.key))return forkBackingPoint(r,spec,x,y);
      if(spec.key.startsWith('temple-wing-'))return templeWingPoint(r,spec,x,y);
      const p=hairVertex(r,x,y,true,false);
      const u=x-245.4,v=y-25.8;
      const t=arSmoothstep((v-spec.hinge)/(spec.end-spec.hinge));
      const gain=layerMotion(spec.key);
      const a=capDynamics.get(spec.key);
      const short=spec.key.startsWith('wisp');
      const away=spec.side*r.yaw;
      const wind=a?Math.tanh(mix(a.x,a.tip,t*(short?.88:.66))*.56):0;
      // The upper lengths share the frontal cap. Let independent motion
      // take over below the brow, never along a cut in the parting.
      const release=arSmoothstep((y-107)/57);
      const drag=lockCurves.has(spec.key)?0:-spec.travel*gain*t*wind*release*(1-.49*away*away);
      const arc=spec.key.startsWith('ridge-');
      const bevel=arc?t*arSmoothstep(Math.abs(u-132)/28)*(1-arSmoothstep((v-88)/46)):0;
      const depth=short?-1.49:spec.key.startsWith('temple-tip')?-.94:0;
      // Match velocity on the bonded surface. In the drawn lower bob
      // an independently moving UV cut at the ear used to copy the edge
      // onto two different hinges and create a moving diagonal.
      const turning=arSmoothstep((-away-.12)/.72);
      const bonded=arSmoothstep((v-72)/54)*(1-arSmoothstep((v-179)/49));
      const free=short?1:arc?.62:1-bonded*.59;
      const shared=(1-turning*.9)*free*(1-.56*arSmoothstep(away)*bonded);
      let dx=(drag+depth*r.yaw*t)*shared-.7*r.yaw*bevel;
      let dy=-spec.side*drag*shared*(short?.25:.16)-away*bevel*.68;
      const c=r.headScale*Math.cos(r.headRotation),s=r.headScale*Math.sin(r.headRotation);
      const inv=1/(r.headScale*r.headScale);
      const row=PIVOT_Y+((p[1]-r.headY)*c-(p[0]-r.headX)*s)*inv;
      const distance=spec.side*((p[0]-r.headX)*c+(p[1]-r.headY)*s)*inv;
      const outerLock=outsideTemple(spec);
      if(outerLock){
        // Seat the rear root under the ink even during a reversal.
        const rootLap=(1-arSmoothstep((v-32)/37))*arSmoothstep((spec.side*(x-377.4)-17)/31);
        dy+=rootLap*(.76*(1-arSmoothstep(-away/.2))+.7*arSmoothstep(away/.2));
      }
      if(away>0){
        const west=spec.side<0;
        const turn=arSmoothstep((away-.075)/.725);
        const extreme=arSmoothstep((away-.8)/.2);
        const u=spec.side*(x-377.4);
        const temple=arSmoothstep((row-111)/83);
        const end=arSmoothstep((row-175)/71);
        const rim=arSmoothstep((distance-55)/76);
        // Slide the far temple on the latitudes of the reference bob.
        // The inward-facing strand remains seated under the short bang.
        const pole=arSmoothstep((u-1)/(west?17:20))*(1-arSmoothstep((y-36)/20));
        const above=arSmoothstep((u-25)/52)*(1-arSmoothstep((row-44)/53));
        const crown=arSmoothstep((row-43)/48)*(1-arSmoothstep((row-125)/66));
        const stay=arSmoothstep((u-(west?65:76))/37);
        const high=west?2.42:7.3;
        const poleShift=above*(west?5.96-.81*extreme:3.1-4.2*extreme);
        const compress=(high+extreme*(west?.095:2.04))*rim*crown;
        const lower=arSmoothstep((row-136)/92);
        const tuck=temple*(.13+4.07*stay);
        const sweep=(west?9.76:2.38)*end;
        const curl=(102-distance)*end*.158;
        const rimBend=arSmoothstep((u-80)/31)*arSmoothstep((row-119)/37)*(1-arSmoothstep((row-155)/44));
        // Retain the overlap with the short bang on the underside of
        // the lock when the head turns and dips at the same time.
        const lap=west?arSmoothstep((row-122)/36)*(1-arSmoothstep((row-194)/42))
          *(1-arSmoothstep((u-71)/21)):0;
        const round=templeArcInset(x-377.4,y);
        const rootArc=arSmoothstep((u-9)/41)*(1-arSmoothstep((y-58)/57));
        const bridge=(west?8.55+1.32*extreme:4.55+2.28*extreme)*rootArc;
        // Carry the crest through the junction of the two source arcs.
        // A shared tangent here prevents a narrow waist at the temple.
        const shoulder=arSmoothstep((y-57)/29)*(1-arSmoothstep((y-84)/25));
        const cheek=arSmoothstep((y-119)/23)*(1-arSmoothstep((y-143)/20));
        const support=(west?2.97:2.27)*shoulder+(west?2.73:.48)*cheek;
        const travel=poleShift-compress+tuck+sweep+curl-3.7*rimBend-2.75*lap
          -round+bridge+rim*(support+(west?6.86:2.84)*arSmoothstep((y-57)/51)*(1-arSmoothstep((y-113)/33)));
        // The raised inner lip keeps its own thickness when the outer
        // panels clear it. Ease it out as the temple reaches full profile.
        if(spec.key.startsWith('temple-')){
          const lip=arSmoothstep((u-35)/21)*(1-arSmoothstep((u-65)/24))
            *arSmoothstep((v-13)/17)*(1-arSmoothstep((v-43)/21));
          const overlap=lip*arSmoothstep(away/.2)*(1-arSmoothstep((away-.41)/.25));
          dx+=spec.side*.92*overlap;
          dy-=1.05*overlap;
        }
        dx+=spec.side*turn*travel;
        dy+=turn*((west?6.97:-5.43)*lower-(west?8.6:6.1)*pole);
        if(outerLock){
          // Carry the intact grey locks behind the skull. The lower
          // lengths follow their roots later, then disappear under the
          // cheek and nape. This is a depth pass, not a dissolve.
          const follow=arSmoothstep((v-83)/139);
          // A short orbit behind the temple keeps a narrow dark overlap
          // under the fork. The lower hem tucks upward along the jaw.
          // Avoid pulling the whole panel towards the centre of the skull.
          const progress=arClamp(away/.922,0,1);
          const phase=progress*(1-(.47+.12*follow)*(1-progress));
          const folded=arSmoothstep(phase);
          const lowerArc=arSmoothstep((y-130)/112);
          const innerRadius=(west?6.5:4.2)+.825*u-(short?12.3:11.5)*lowerArc;
          // At the pole the arc starts under the part, including on a
          // diagonal nod. Ease out on the same latitude as the temple.
          const rootSeat=1-arSmoothstep((y-32)/89);
          const innerRow=y-2.4-53*lowerArc+15.8*rootSeat-(5.8+4*lowerArc+3.4*rootSeat)*r.pitch;
          dx=mix(dx,spec.side*(innerRadius-distance)+drag*.35,folded);
          dy=mix(dy,innerRow-row,folded);
        }
      }else if(away<0&&spec.side>0){
        // The return on the cherry side curves across the cheek and
        // opens below the eye. Taper out before the exposed ear.
        const near=arSmoothstep((-away-.35)/.59);
        const release=arSmoothstep((-away-.68)/.32);
        // Measure the return from the projected eye line. In a nod the
        // gap between the lower lash and hair changes in world space.
        const lid=207-18.36*r.pitch;
        const ribbon=near*(1-.53*release);
        const cheek=arSmoothstep((row-lid+1.5)/32);
        const farRim=arSmoothstep((row-87)/110);
        dx-=near*(4.77-3.9*release)*farRim
          +ribbon*(13.34+3.45*r.pitch)*cheek;
        dy+=near*(1.77*arSmoothstep((row-180)/41)+4.25*arSmoothstep((row-219)/30));
        // The pale tip hooks towards the eye, keeping its original
        // stroke. The second point rides above the jaw line on a nod.
        if(!outerLock){
          const hook=arSmoothstep((v-164)/61)*near;
          dx+=hook*(4.4+1.8*r.pitch);
          dy-=hook*(5.4-1.5*r.pitch);
        }
      }
      if(outerLock&&away<0){
        // Keep the original fork and silver points. Each lock rolls
        // around the ear into the space behind the cheek strand.
        const west=spec.side<0;
        const rise=arSmoothstep((v-64)/109);
        const tip=arSmoothstep((v-145)/98);
        const orbit=arSmoothstep(-away/.965);
        const edge=arSmoothstep((distance-14)/64);
        const travel=west?5.2+14.8*edge:10+16.6*edge;
        const pull=rise*orbit*(short?8.15:travel);
        dx-=spec.side*pull;
        dy-=orbit*tip*(west?22.3:23.5);
        if(short||arc){
          // Turn the intact arc around the temple. Seat its fine strand on
          // that same path, then carry the lower length under the cheek.
          // This preserves the painted order through an entire reversal.
          const tuck=arSmoothstep(-away/1.08);
          const d=spec.side*(x-377.4);
          const high=arSmoothstep((d-13)/76);
          const low=arSmoothstep((y-115)/79);
          // Offset the whole row together. Compressing it towards
          // the centre folds the wisp during a simultaneous pitch.
          dx-=spec.side*tuck*(12.7*high+(short?5.7:13.8)*low);
          dy+=tuck*4.2*high;
        }
      }
      if(spec.key==='temple-west' && away!==0){
        // Seat the broad silver root under the parting in both directions.
        // The tighter radius on this side needs a sliver more overlap
        // before the free arc turns past it. Keep the outer dome fixed.
        const seam=arSmoothstep((81-y)/18)*arSmoothstep((y-28)/11);
        const longitude=377.4-x;
        const shoulder=arSmoothstep((longitude-16)/16)*(1-arSmoothstep((longitude-63)/18));
        const west=arSmoothstep((-away-.11)/.62),east=arSmoothstep((away-.1)/.55);
        const hold=(west+east*.76)*seam*shoulder;
        dx-=.55*hold;
        dy-=1.32*hold;
      }
      p[0]+=dx*c-dy*s;p[1]+=dx*s+dy*c;
      p[2]*=1-Math.max(0,away)*t*(arc?.058:.036);
      const swung=projectRollHair(r,p);
      // All cuts at the outside of the bob share the shell's orbit.
      // The cheek boundary carries the fork and the grey cuts below it.
      if(spec.key==='temple-west'||spec.key==='temple-east'||arc||short){
        orbitBob(r,x,y,swung,false,outerLock);
      }
      const mapped=drapeLock(r,spec.key,x,y,swung);
      // The optional flyaway is anchored only to its own temple.
      if(away<0&&short){
        const left=spec.side<0;
        const tilt=arSmoothstep((-spec.side*Math.sin(r.headRotation)+.08)/.5);
        const exposed=arSmoothstep((-away-.12)/.72)*(left?1:.67);
        const band=arSmoothstep((y-23)/54)*(1-arSmoothstep((y-115)/75));
        const shift=3.6+1.34*tilt;
        // Lead the spare fibre around the silver band, keeping a
        // shallow tangent where it first emerges from the temple.
        const sweep=left?exposed*(.55+.45*tilt)*arSmoothstep((y-74)/32)
          *(1-arSmoothstep((y-132)/50)):0;
        const bend=left?exposed*(.18+.72*tilt)*(1-arSmoothstep((y-100)/55)):0;
        const tx=-spec.side*shift*band*exposed-6.4*sweep-4.8*bend;
        const ty=exposed*arSmoothstep((y-13)/23)*(1-arSmoothstep((y-84)/109))*(-.5)
          -6*sweep-9.2*bend;
        mapped[0]+=tx*c-ty*s;
        mapped[1]+=tx*s+ty*c;
      }
      return mapped;
    }

    // Retain the drawn temple, its short inner end and the original
    // parting. The outer cap, bob and stray hairs round the tangent.
    function outsideTemple(spec){
      return spec.side!==0&&!spec.key.startsWith('temple-')&&!spec.key.startsWith('ridge-');
    }

