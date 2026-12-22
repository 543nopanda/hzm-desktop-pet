    // Work down a single lock in arc length, not in screen y. A row
    // crosses the visible half of an ellipse. The back half supplies
    // depth and the hidden side of the mint inlay as the lock spins.
    const tailStep=3,tailCount=122,tailLength=tailCount*tailStep;
    const tailBand=15,tailBorder=3,tailWidth=2*(tailBand+tailBorder);
    const twinBounds=Array.from({length:32},(_,i)=>{
      const s=tailLength*i/31;
      return [[-tailBand,s],[tailBand,s]];
    }).flat();
    function buildTailGuide(side){
      // Centrelines in the knot's local coordinates, positive z towards
      // the camera. Matched tangents meet at the elbow and the loose return.
      const curves=side<0?[
        [[0,0,0],[23,-8,4],[48,4,-5],[50,45,-13]],
        [[50,45,-13],[52.4,94.2,-22.6],[16,136,-22],[24,183,1]],
        [[24,183,1],[32,230,24],[54,269,8],[25,300,-17]]
      ]:[
        [[0,0,0],[22,-9,4],[58,12,-6],[55,53,-15]],
        [[55,53,-15],[52,94,-24],[21,128,-12],[28,171,7]],
        [[28,171,7],[36.4,222.6,29.8],[63,262,-1],[29,305,-19]]
      ];
      const pts=[[0,0,0,0]];
      for(const c of curves)for(let k=1;k<=160;k++){
        const t=k/160,a=1-t;
        const p=c[0].map((n,j)=>a*a*a*n+3*a*a*t*c[1][j]+3*a*t*t*c[2][j]+t*t*t*c[3][j]);
        const prev=pts.at(-1);
        p.push(prev[3]+Math.hypot(p[0]-prev[0],p[1]-prev[1],p[2]-prev[2]));
        pts.push(p);
      }
      const ds=pts.at(-1)[3]/tailCount,guide=[];
      let n=1,prev=pts[0];
      for(let i=1;i<=tailCount;i++){
        const s=ds*i;
        while(n+1<pts.length&&pts[n][3]<s)n++;
        const a=pts[n-1],b=pts[n],t=(s-a[3])/(b[3]-a[3]);
        const p=a.map((v,j)=>mix(v,b[j],t));
        guide.push([(p[0]-prev[0])/ds,(p[1]-prev[1])/ds,(p[2]-prev[2])/ds]);
        prev=p;
      }
      return {guide,ds};
    }
    const tailGuides=[buildTailGuide(-1),buildTailGuide(1)];

    function tailFlow(){
      const flow=(u,v)=>[
        mix(u,.5-.5*Math.cos(Math.PI*u),.24),
        v-.044*Math.sin(Math.PI*2*v)
      ];
      flow.strand=true;
      return flow;
    }

    function twinSupport(r,side){
      const far=arSmoothstep((side*r.yaw-.04)/.8),near=arSmoothstep((-side*r.yaw-.04)/.8);
      const [baseX,baseY]=napeVertex(r,CX+side*111.5,126);
      const roll=r.headRotation,scale=r.headScale;
      const inset=side*(-3.35-9.7*far-.88*near);
      const rise=-6.2+4.8*side*r.yaw+7.6*r.pitch;
      const x0=baseX+scale*(inset*Math.cos(roll)-rise*Math.sin(roll));
      const y0=baseY+scale*(rise*Math.cos(roll)+inset*Math.sin(roll));
      return {x:x0,y:y0,near,far};
    }

    // Integrate a unit three-dimensional tangent, then project each
    // section onto the camera plane. The ornament sits at station zero.
    // Positive z is nearer to the camera. All stations share one normal
    // field for outline, glancing light and colour on the reverse.
    function twinProjection(r,side){
      const frames=r.twinFrames??={};
      if(frames[side])return frames[side];
      const {x:x0,y:y0,near,far}=twinSupport(r,side);
      const roll=r.headRotation,scale=r.headScale;
      const index=side<0?0:3;
      const spring=k=>phys[twinKeys[index+k]]*RAD;
      const a=spring(0),b=spring(1),d=spring(2);
      // Distribute the three bends along a continuous tangent field.
      // Differences between neighbours are curvature, not extra travel.
      const first=.15*Math.tanh(5.7*a),mid=.232*Math.tanh(6.8*b),last=.32*Math.tanh(6.8*d);
      const shoulder=.068*Math.tanh(8*(a-b));
      const trailing=.126*Math.tanh(6.5*(d-b));
      // A loaded bend opens into the fall. On the way back the last
      // curl takes up the slack. Limit this before integrating the
      // 3-D tangent to keep the full arc length, including on a nod.
      const bow=Math.tanh(6.7*(b-a)),curl=Math.tanh(5.3*(d-b));
      const load=1-Math.exp(-(.75*bow*bow+.8*curl*curl));
      const tailGuide=tailGuides[side<0?0:1];
      const length=tailGuide.ds*((side>0?1:.975)+.0027*phys.ptBounceY);
      const tilt=r.pitch*.244;
      const angle=r.yaw*.51;
      const stations=[];
      let x=0,y=0,z=0,prev;
      for(let i=0;i<=tailCount;i++){
        const s=i*tailStep,t=s/tailLength;
        const u=arSmoothstep((s-12)/159),v=arSmoothstep((s-144)/200);
        const [gx,gy,gz]=tailGuide.guide[Math.min(i,tailCount-1)];
        // Only the neck of the lock takes the bead's turn immediately.
        // In the lower bend the midsection can already be returning
        // while the tip still travels in the previous direction.
        const grip=arSmoothstep((s-6)/54);
        const elbow=arSmoothstep((s-54)/108);
        const sweep=arSmoothstep((s-158)/143);
        const end=arSmoothstep((s-239)/122);
        const wave=grip*mix(mix(first,mid,elbow),last,sweep)
          +shoulder*(1-2*elbow)*grip*(1-sweep)
          +trailing*(end*1.26-.49*elbow*(1-sweep));
        // Transport the lift from the two anchors down the first bend.
        // Shorten the projected length when the free end swings in depth.
        const free=arSmoothstep((s-20)/174);
        const yaw=angle*(1-.74*free)+side*(.17*v-.055*u)+.33*wave;
        const pitch=tilt*(1-.86*free)+side*(.24*wave+.36*trailing*end);
        const tx=side*gx*Math.cos(yaw)+gz*Math.sin(yaw);
        const tz=gz*Math.cos(yaw)-side*gx*Math.sin(yaw);
        const ty=gy*Math.cos(pitch)-tz*Math.sin(pitch);
        const nz=gy*Math.sin(pitch)+tz*Math.cos(pitch);
        const open=arSmoothstep((s-18)/57)*(1-elbow);
        const relax=side*load*(.072*open-.093*elbow*(1-sweep)+.094*end);
        const release=.059*bow*open+.053*curl*end;
        // The last curl can extend on a reversal, but it should not
        // fold into a hook as the natural bend rolls back toward the neck.
        const swing=wave+relax+release;
        const inward=arSmoothstep((side*swing-.147)/.46)*end;
        const sway=roll*(.82-.81*arSmoothstep((s-16)/147))+swing*(1-.34*inward)
          -side*(.018*near-.018*far)+side*.023*v*r.dz;
        const distance=Math.hypot(tx,ty);
        let theta=Math.atan2(-tx,ty)+sway;
        if(i){
          // Bound curvature near the inner radius, where the normals
          // of neighbouring stations would otherwise intersect.
          const limit=(.039+.007*arSmoothstep((s-51)/72))*length*distance;
          theta=prev.theta+arClamp(theta-prev.theta,-limit,limit);
          const half=(prev.theta+theta)*.5;
          const step=length*(prev.distance+distance)*.5;
          x-=step*Math.sin(half);y+=step*Math.cos(half);
          z+=length*(prev.nz+nz)*.5;
        }
        // The oval winds slowly around the strand. Use its projected
        // support radius, not a rigid screen-space width multiplier.
        const twist=.158+1.043*Math.sin(t*8.84-.68+side*.24*u)+.77*side*angle
          +side*(.8*mix(a,b,u)+1.18*trailing*v+.53*wave+.23*Math.sin(roll))+.084*side;
        const cs=Math.cos(twist),sn=Math.sin(twist);
        const ratio=.63+.13*arSmoothstep((s-195)/123);
        const radius=Math.hypot(cs,ratio*sn);
        // Taper the inside of the neck and loosen the turn below it.
        const swell=1.02-.55*(1-arSmoothstep(s/57))-.13*u+.08*v
          +.052*Math.sin(11.6*t-.8+side*.47+.7*curl*v)*grip;
        const perspective=arClamp(1+z/833-.057*far+.018*near,.82,1.14);
        const reach=radius*swell*perspective;
        const depth=z+tailBand*swell*ratio/radius;
        const orient=side*(.48+Math.sin(theta)*.31);
        // At the glossy upper bend the changing surface normal carries
        // the highlight across the lock. Keep a quieter rim near the
        // fixed beads and the freely twisting, thinner end.
        const bendLight=arSmoothstep((s-29)/48)*(1-arSmoothstep((s-131)/135));
        const light=arClamp(.075+.22*orient+.32*side*Math.sin(theta)-.31*nz
          +.26*cs*sn+(.16+.197*bendLight)*side*r.yaw,-.72,.76);
        const longitude=-.87+.73*Math.sin(twist-.34)+side*.39*angle;
        const glow=arClamp(1.02+.068*(depth/78)-.085*far+.04*near-.055*nz,.79,1.10);
        prev={s,x,y,z,theta,distance,nz,reach,twist,depth,light,longitude,glow};
        stations.push(prev);
      }
      let row=NaN,ox,oy,rx,ry;
      const outer=(x,s)=>{
        if(row!==s){
          row=s;
          const pos=arClamp(s/tailStep,0,tailCount),j=Math.min(tailCount-1,Math.floor(pos)),f=pos-j;
          const p=stations[j],q=stations[j+1];
          const theta=mix(p.theta,q.theta,f);
          const reach=scale*mix(p.reach,q.reach,f);
          rx=reach*Math.cos(theta);ry=reach*Math.sin(theta);
          ox=x0+scale*mix(p.x,q.x,f);oy=y0+scale*mix(p.y,q.y,f);
        }
        return [ox+rx*x,oy+ry*x,1,1];
      };
      const trim=(x,y)=>{
        const a=.77*roll+side*(-.074+.061*near-.05*far)+.14*spring(0);
        const u=x*(1-.34*far+.022*near);
        return [x0+(u*Math.cos(a)-y*Math.sin(a))*scale,
          y0+(u*Math.sin(a)+y*Math.cos(a))*scale,1-.073*far+.012*near,1];
      };
      return frames[side]={outer,trim,stations};
    }

    // Construct the exposed material on the visible semicircle. Every
    // contour and glint uses the same stations as the mesh. One antialiased
    // matte, one sharp tip, no cross-fade and no independent dark outline.
    function paintTwinLock(key,stations,side){
      let img=materialSheets.get(key);
      if(!img){
        img=partCanvas(tailWidth*DENSITY,tailLength*DENSITY);
        materialSheets.set(key,img);
      }
      const g=img.getContext('2d');
      g.setTransform(side*DENSITY,0,0,DENSITY,img.width*.5,0);
      g.clearRect(-tailWidth*.5,0,tailWidth,tailLength);
      g.lineCap='round';g.lineJoin='round';
      const {wash,fill}=brushLook(g);
      const band=(x1,x2,paint,start=0,end=tailCount)=>{
        const p=new Path2D();
        for(let i=start;i<=end;i++)p.lineTo(x1(stations[i]),i*tailStep);
        for(let i=end;i>=start;i--)p.lineTo(x2(stations[i]),i*tailStep);
        p.closePath();g.fillStyle=paint;g.fill(p);
      };
      const brush=(position,paint,width,start,end)=>{
        const p=new Path2D();
        for(let i=start;i<=end;i++)p.lineTo(position(stations[i]),i*tailStep);
        g.strokeStyle=paint;g.lineWidth=width;g.stroke(p);
      };
      for(const p of stations){
        const t=p.s/tailLength;
        // Free end makes a slightly off-centre point. The broadest
        // cross-section sits beyond the bow, before the first bend.
        p.rad=(14.35-2.13*arSmoothstep((t-.16)/.34)+.42*Math.sin(12.41*t))*
          (1-.19*arSmoothstep((t-.51)/.42))*Math.pow(1-Math.pow(t,6.4),1.19);
        p.center=.73*Math.sin(8.3*t-.67)+1.8*arSmoothstep((t-.67)/.33);
        p.low=p.center-p.rad;p.high=p.center+p.rad;
        p.ridge=p.center+p.light*p.rad;
        p.seam=p.center+p.rad*(.12+.65*Math.sin(p.twist+.16));
        p.fold=p.center+p.rad*(.02+.67*Math.sin(p.twist-.8));
        p.lift=p.rad*(.33+.24*Math.sin(p.twist*1.8+.17));
        // Two hairlines on the same oval. They sweep across the lit
        // face, then approach the contour at grazing incidence.
        p.silk=p.center+p.rad*Math.sin(.26+.54*Math.sin(p.twist-.52)+.16*Math.sin(11.9*t));
        p.under=p.center+p.rad*Math.sin(-.59+.38*Math.sin(p.twist+.37)-.14*Math.cos(8.65*t));
      }
      const outline=new Path2D();
      for(let i=0;i<=tailCount;i++){
        const p=stations[i];outline.lineTo(p.low,Math.min(tailLength-.94,p.s));
      }
      for(let i=tailCount;i>=0;i--){
        const p=stations[i];outline.lineTo(p.high,Math.min(tailLength-.94,p.s));
      }
      outline.closePath();
      const colour=g.createLinearGradient(0,0,0,tailLength);
      for(let i=0;i<=tailCount;i+=2){
        const p=stations[i],t=i/tailCount;
        const shade=arSmoothstep((t-.18)/.33)*(1-.72*arSmoothstep((t-.54)/.28));
        const shadeTip=arSmoothstep((t-.65)/.35);
        const ambient=(210-24*shade-9*shadeTip)*p.glow;
        const c=Math.round(ambient);
        colour.addColorStop(t,'rgb('+c+','+(c-4)+','+(c-3+Math.round(4*shade))+')');
      }
      g.fillStyle=colour;g.fill(outline);g.save();g.clip(outline);
      // Deep return near the neck and a thin, pale bounce along its
      // rim. Two shadow boundaries turn under at different longitudes.
      band(p=>p.low-1,p=>p.ridge-.22*p.rad+.12*p.rad*Math.sin(p.s*.042),
        wash(0,2,0,353,[[0,'#483d50ac'],[.16,'#61596a38'],[.44,'#41394e52'],
          [.63,'#554e6142'],[.86,'#51485668'],[1,'#5e515f22']]));
      band(p=>p.low-1,p=>p.center+p.rad*(-.67+.13*Math.sin(p.twist*1.8)),
        wash(0,3,0,356,[[0,'#3d36477b'],[.23,'#716b7d42'],[.56,'#35304171'],[.86,'#4b404b48'],[1,'#5b536121']]));
      band(p=>p.high-p.lift*.61,p=>p.high+1,'#6b627137');
      // Turning accent under the first and last bend. These are planes
      // within one lock, with their ends returning to the main curve.
      const roll=(p,x,y,k)=>p.fold+k*p.rad*Math.sin(arClamp((p.s-x)/(y-x),0,1)*Math.PI);
      band(p=>roll(p,21,152,-.56),p=>p.fold,
        wash(0,21,0,153,[[0,'#fff9f800'],[.52,'#fffcf960'],[.91,'#f8f3f13b'],[1,'#fffafa00']]),7,51);
      band(p=>p.fold,p=>roll(p,129,268,.89),
        wash(0,129,0,267,[[0,'#4c435100'],[.29,'#60526040'],[.69,'#443a4e74'],[1,'#433b4800']]),43,89);
      band(p=>p.fold,p=>roll(p,222,356,.77),
        wash(0,222,0,356,[[0,'#fcf9f500'],[.36,'#e6e0e040'],[.72,'#fdf9f891'],[1,'#f4eeee00']]),74,119);
      brush(p=>p.fold,wash(0,141,0,337,
        [[0,'#675f6b00'],[.34,'#483e4a93'],[.68,'#594f5862'],[1,'#62586100']]),.69,47,112);
      band(p=>p.high-.084*p.rad,p=>p.high-.02*p.rad,'#eee8e849');
      // The green is a coloured sector of the ellipse. As its longitude
      // crosses the back tangent only the foreshortened edge is visible.
      const mintEdge=(p,k)=>{
        const t=p.s/tailLength;
        const opening=arSmoothstep((t-.035)/.17)*(1-arSmoothstep((t-.73)/.25));
        return p.center+p.rad*Math.sin(arClamp(p.longitude+k*opening,-Math.PI/2,Math.PI/2));
      };
      band(p=>mintEdge(p,-.16),p=>mintEdge(p,.205),
        wash(0,31,0,340,[[0,'#7ba39700'],[.16,'#8abca397'],[.36,'#8fd8afb5'],
          [.63,'#83b59dba'],[.86,'#94c7b164'],[1,'#9bbdae00']]));
      band(p=>mintEdge(p,-.168),p=>mintEdge(p,-.102),'#635d7248',14,93);
      band(p=>mintEdge(p,.08),p=>mintEdge(p,.14),
        wash(0,63,0,260,[[0,'#ddffe600'],[.46,'#cdfada99'],[1,'#baf4dc00']]),21,87);
      // Let the broad light roll towards the camera, with an irregular
      // narrow crest. The two never run parallel for the whole length.
      const sheen=(p,k)=>p.ridge+p.rad*k*(.75+.22*Math.cos(p.s*.046+p.twist));
      band(p=>sheen(p,-.48),p=>sheen(p,.46),
        wash(0,5,0,352,[[0,'#fff9f52b'],[.14,'#fffaf845'],[.44,'#eee6e752'],
          [.62,'#ede7e502'],[.86,'#efe9e450'],[1,'#f8eee900']]));
      band(p=>p.ridge-p.lift*.36,p=>p.ridge+p.lift*.13,
        wash(0,18,0,202,[[0,'#fffefa00'],[.37,'#fffefa4e'],[.79,'#f5f1ec15'],[1,'#fffefd00']]),6,68);
      band(p=>p.seam,p=>p.seam+.24*p.rad*Math.sin((p.s-93)*Math.PI/171),
        wash(0,93,0,264,[[0,'#51495200'],[.35,'#49405229'],[.66,'#5d55664b'],[1,'#55495a00']]),31,88);
      brush(p=>p.seam,wash(0,105,0,296,[[0,'#6d637300'],[.45,'#5a515f60'],
        [.86,'#63586680'],[1,'#63586600']]),.67,35,99);
      brush(p=>p.center+p.rad*(.72+.11*Math.sin(p.twist*2+.6)),
        wash(0,20,0,116,[[0,'#fff6ef00'],[.5,'#fff8f390'],[1,'#f4f2ee00']]),.83,7,39);
      brush(p=>p.low+.13*p.rad,wash(0,92,0,346,[[0,'#f7f4f100'],[.4,'#ece5de78'],
        [.68,'#d2d2d53a'],[1,'#fff7ed00']]),.84,31,116);
      brush(p=>p.seam-.31*p.rad,wash(0,225,0,355,
        [[0,'#4c464f00'],[.61,'#4b404e66'],[1,'#5b4e5300']]),.61,75,118);
      // The fibres taper back into their own plane, avoiding a third
      // outline along the entire lock. No disconnected flyaway tips.
      const taper=(p,a,b)=>Math.sin(Math.PI*arClamp((p.s-a)/(b-a),0,1));
      band(p=>p.silk,p=>p.silk+p.rad*.14*taper(p,24,165),
        wash(0,24,0,165,[[0,'#65576700'],[.39,'#65576749'],[.76,'#66586620'],[1,'#64536200']]),8,55);
      brush(p=>p.silk-.22,wash(0,36,0,152,[[0,'#fff7f200'],[.42,'#fff9f7aa'],
        [.76,'#fff6f14f'],[1,'#fff7f200']]),.56,12,51);
      band(p=>p.under-p.rad*.093*taper(p,99,270),p=>p.under,
        wash(0,99,0,270,[[0,'#5c4f6200'],[.48,'#473b4d54'],[.71,'#59495e39'],[1,'#5c4f6200']]),33,90);
      brush(p=>p.under+.13*p.rad*taper(p,105,231),
        wash(0,105,0,231,[[0,'#ffefe800'],[.56,'#fdf0e961'],[1,'#fdf0e900']]),.5,35,77);
      band(p=>p.silk-.18*p.rad*taper(p,198,348),p=>p.silk,
        wash(0,198,0,348,[[0,'#fff7f100'],[.44,'#fffdfb79'],[.71,'#fff7f15c'],[1,'#fff9f100']]),66,116);
      brush(p=>p.silk+.055*p.rad,wash(0,180,0,330,
        [[0,'#4b405000'],[.25,'#4c425150'],[.7,'#59495f29'],[1,'#53445b00']]),.57,60,110);
      // Pinch the contact shadow directly under the two original beads.
      fill('M-18 0 H18 V29 Q12 39 10 41 Q2 27 -4 34 L-12 46 H-18Z',
        wash(0,1,0,43,[[0,'#2d2136a8'],[.52,'#4b3c5291'],[.88,'#36293731'],[1,'#56445e00']]));
      // Let the crest slip along the changing bend. The reflected
      // patch spans a few neighbouring stations and does not track
      // the engraved mint inlay one-to-one.
      const crest=stations[31],offset=crest.ridge*.77;
      const drift=crest.theta-stations[50].theta;
      g.save();
      g.translate(offset,87+11*crest.nz+side*5.8+3.5*Math.sin(crest.twist)
        +Math.sin(crest.theta)*12*side-8*side*drift);
      g.rotate(.18+.27*Math.sin(crest.twist)+.28*side*crest.theta);
      g.scale(.88-.092*side*crest.nz,1+.19*Math.sin(crest.twist));
      fill('M-15 -4 Q-9 -3 -8 -8 L-7 -5 Q-4 -4 -2 -8 L-.7 -6 Q4 -5 6.1 -11 '+
        'L6.8 -8 Q11 -9 15 -16 L15 -4 Q10 -5 8 4 L6 1 Q4 6 1 5 L0 9 '+
        'Q-6 7 -6 13 L-8 8 Q-10 7 -13 11Z',
        wash(0,-12,0,14,[[0,'#e2ffed10'],[.44,'#d3f6e2a1'],[.77,'#d8f9ed71'],[1,'#d4fae400']]));
      fill('M-2 -15 Q2 -14 7 -19 L6 -16 Q3 -12 -2 -13Z','#fffff5a6');
      fill('M-9 -2 L-6 -4 L-5 1 L-7 6Z','#f3fff584');
      g.restore();g.restore();
      g.strokeStyle=wash(0,0,0,tailLength,[[0,'#423a40'],[.39,'#51484e'],[.74,'#4a444c'],[1,'#59515a']]);
      g.lineWidth=.924;g.stroke(outline);
      return img;
    }

    // Reuse the original pair, down to the per-bead highlight and the
    // two short silver ties. Mirror their placement, not their lighting.
    // The point at the centre of the binding rides the skull at all times.
    function twinMounts(r,side){
      const {trim}=twinProjection(r,side);
      const j=side<0?0:3;
      const root=phys[twinKeys[j]],mid=phys[twinKeys[j+1]];
      const swing=arClamp(phys.cherryAngle*.68+root*.48,-13,13)*RAD;
      const near=arSmoothstep((-side*r.yaw-.05)/.75);
      const pin=10.2-1.35*near,face=.841+.017*near;
      const spin=side*.048+swing;
      const c=Math.cos(spin),s=Math.sin(spin);
      const result=[];
      for(const i of [1,0]){
        const bend=(i?.76:.84)*swing+.007*(mid-root);
        result.push(['bow-'+i,(x,y)=>{
          const z=arSmoothstep((y-260)/46);
          // Parameterize the old satin strips about their own centre
          // lines. Mirroring the anchors alone made both tips land on
          // the same point on the left. Fan out beyond the lower bead.
          // Fold both strips behind the far temple together with the
          // bead. The attachment at z=0 follows the very same anchor.
          const tuck=arSmoothstep((side*r.yaw-.17)/.65)*z;
          const t=bend*z+side*(.179+.123*arSmoothstep(r.pitch))*tuck;
          const centre=i?474.6+1.92*z-2.13*z*z:469.3-1.99*z-7.7*z*z;
          const arc=i?4.9+11.4*z-1.4*z*z:-3.1+3.3*z+1.6*z*z;
          const u=(x-centre)*(i?.83:.715)+side*(pin+2.15+arc);
          const v=(y-260)*(i?.805:.888)*(1-.11*tuck)+1.1;
          return trim(u-v*Math.sin(t),v*Math.cos(t));
        }]);
      }
      for(let i=0;i<2;i++){
        const rx=side*(i?9.05:-9.05)*face,ry=(i?-8.3:8.3)*face;
        const ax=pin+side*(rx*c-ry*s),ay=-1.35+rx*s+ry*c;
        const turn=(i?.63:-.47)*swing+side*.031;
        const cs=face*Math.cos(turn),sn=face*Math.sin(turn);
        for(const spec of [false,true]){
          const shiftX=spec?-1.72*r.yaw+1.81*Math.sin(r.headRotation)+.34*side*swing:0;
          const shiftY=spec?.84*r.pitch+.19*phys.ptBounceY:0;
          result.push(['bead-'+i+(spec?'-spec':''),(x,y)=>{
            const u=x-(i?477.1:459)+shiftX,v=y-(i?251.4:268)+shiftY;
            return trim(side*ax+u*cs-v*sn,ay+u*sn+v*cs);
          }]);
        }
      }
      return result;
    }

    function drawTwinFalls(r){
      if(!state.layerVisible['back hair'])return;
      for(const side of [-1,1]){
        const west=side<0,label=west?'west':'east';
        const {outer,stations}=twinProjection(r,side);
        const rect=[-tailWidth*.5,0,tailWidth,tailLength],id='twin-fall-'+label;
        const plane=paintTwinLock(id,stations,side);
        renderer.surface(id,plane,rect,14,tailCount,outer,
          {aa:true,dynamic:true,compact:[7,61],flow:tailFlow()});
      }
    }

    // The original side spiral gathers above one shoulder. A high pair
    // of ties collects the same hair at the temples, leaving a continuous
    // underturn at the neck. Retain the exact crown up to both anchors.
    function twinNapeVertex(r,x,y){
      const u=x-CX,edge=arSmoothstep(Math.abs(u)/98);
      const w=arSmoothstep((y-127)/104);
      const p=napeVertex(r,x,y);
      if(!w)return p;
      const side=Math.sign(u);
      const near=arSmoothstep(-side*r.yaw),far=arSmoothstep(side*r.yaw);
      const low=arSmoothstep((y-175)/103);
      const turn=(8.7+6.8*low)*r.sinYaw;
      const spring=4.3*Math.sin(phys.backAngle*RAD)*layerMotion('rear-base');
      const x1=u*(1-.075*low-.027*far*edge)-turn+side*edge*(4.8*near-3.4*far)-spring*low;
      const y1=y-low*(15.8+3.1*r.pitch)-edge*(4+11.3*far+1.8*near)+1.6*r.pitch;
      const q=r.head(CX+x1,y1,domeColour(r,u,y));
      p[0]=mix(p[0],q[0],w);
      p[1]=mix(p[1],q[1],w);
      p[2]=mix(p[2],q[2],w);
      return p;
    }

    function paintTwinNape(g){
      drawNape(g,'twin-base');
      const {fill,line,wash}=brushLook(g);
      g.save();g.translate(CX,0);
      for(const side of [-1,1]){
        g.save();g.scale(side,1);
        // Sweep the silver into the knot on the same hemisphere. Keep
        // the accents inside its matte at extreme yaw and pitch.
        g.globalCompositeOperation='source-atop';
        fill('M37 42 Q95 58 108 119 Q99 100 87 93 Q98 97 101 102 Q82 58 37 42Z',
          wash(51,45,105,117,[[0,'#fff6f000'],[.54,'#fffaf753'],[1,'#fff6f010']]));
        fill('M77 210 Q102 183 109 128 C108 163 109 190 68 225 '+
          'Q79 212 87 198 Q82 206 77 210Z',wash(105,128,79,217,
          [[0,'#433e4c00'],[.42,'#5c556553'],[.8,'#3f36466d'],[1,'#40354400']]));
        line('M100 140 Q100 196 60 222',wash(99,142,66,222,
          [[0,'#e3dadd00'],[.5,'#eee5e547'],[1,'#d9d2d500']]),.8);
        // The S-shaped reflection curls around the lower hemisphere.
        // No extra contour where the silver at the knot meets the cap.
        fill('M103 122 C118 181 94 218 39 240 Q56 240 69 233 Q58 242 41 247 '+
          'C84 243 115 198 103 122Z',wash(101,132,84,242,[[0,'#a6a1a300'],
            [.46,'#57535853'],[.78,'#423a49a1'],[1,'#413c461b']]));
        fill('M103 181 C93 218 62 240 22 244 Q74 244 96 210 Q85 233 52 248 '+
          'Q98 233 103 181Z',wash(100,179,46,247,[[0,'#716b7100'],[.58,'#d3cccc4c'],[1,'#b3abae00']]));
        line('M101 178 C96 209 74 228 52 237','#5e545a52',.66);
        fill('M90 225 Q77 249 31 259 Q56 248 64 240 Q62 245 59 247Z',
          wash(84,220,47,257,[[0,'#51475800'],[.5,'#332d3a74'],[1,'#443d4800']]));
        g.restore();
      }
      g.restore();
    }

    // The visible tuft narrows into the double bead on both sides. Bend
    // it from the same latitude as the shell and keep its last station
    // locked to the ornament. The underturn stays behind the main lock.
    function paintTwinSeat(g){
      // Short gathers continue from the dome to the inner bead. The
      // outside dome line is covered under the tie, while no extra ink
      // crosses the temple. Only the contact below the beads stays dark.
      const {fill,line,wash}=brushLook(g);
      const path='M-31 -25 C-9 -24 -11 -11 7 -9 Q11 -7 18 -9 L18 6 '+
        'Q9 6 5 8 C-3 13 -8 24 -31 28 Q-22 0 -31 -25Z';
      const shape=fill(path,wash(-8,-22,-5,24,[[0,'#d2cdcd'],[.39,'#c7c2c4'],
        [.61,'#ada7ac'],[.78,'#a9a5a7'],[1,'#b4b0b2']]));
      g.save();g.clip(shape);
      fill('M-27 -21 Q-12 -16 3 -3 Q-13 -8 -27 -21Z','#f7f0eb59');
      fill('M-24 15 Q-7 9 5 0 Q-4 11 -24 18Z','#645b6c42');
      line('M-21 -10 Q-10 -5 4 -3','#6058622b',.64);
      line('M-23 12 Q-11 8 -4 4','#63586432',.56);
      g.fillStyle=stops(g.createRadialGradient(6,4,5,5,4,24),[
        [0,'#412836af'],[.45,'#503b509b'],[.76,'#59485d4a'],[1,'#59475e00']]);
      g.fillRect(-24,-26,44,56);
      g.restore();
      line('M-31 -25 C-9 -24 -11 -11 7 -9 Q11 -7 18 -9',
        wash(-20,0,1,0,[[0,'#63576100'],[.52,'#52464e49'],[1,'#483c46cb']]),.82);
      g.save();g.globalCompositeOperation='destination-in';
      g.fillStyle=stops(g.createRadialGradient(6,0,10,6,0,32),
        [[0,'#000'],[.3,'#000e'],[.67,'#0005'],[1,'#0000']]);
      g.fillRect(-40,-36,70,72);g.restore();
    }

    function drawTwinSeat(r,side){
      const west=side<0,label=west?'west':'east';
      const {trim}=twinProjection(r,side);
      const far=arSmoothstep((side*r.yaw-.04)/.8);
      // The far-side tie disappears under the temple. Recede before
      // reaching its silhouette, with no change of opacity or order.
      const dir=side*(1.8+3.7*far);
      const map=(x,y)=>{
        const grip=arSmoothstep((side*x+36)/35);
        const p=trim(x,y);
        const q=twinNapeVertex(r,CX+side*108+x-dir,122+y);
        return [mix(q[0],p[0],grip),mix(q[1],p[1],grip),mix(q[2],p[2],grip),1];
      };
      lookCut('twin-seat-'+label,[west?-23:-40,-32,63,65],16,16,paintTwinSeat,map,
        {compact:[9,9],receiver:true},west);
    }

    function drawTwinBack(r){
      if(!state.layerVisible['back hair'])return;
      if(state.layerVisible['rear-base']!==false){
        lookCut('twin-dome',bobRest,42,46,paintTwinNape,(x,y)=>twinNapeVertex(r,x,y),
          {compact:[18,21],flow:bobFlow(bobRest),dome:r,domeDetail:domeLight(r,bobRest)});
      }
      // The crown flows uninterrupted into the nape. All silver side
      // contours belong to the original front temples. A second return
      // here leaves a thin dark fork when the head is nearly straight.
      for(const side of [-1,1]){
        const label=side<0?'west':'east';
        if(state.layerVisible['temple-'+label]!==false)drawTwinSeat(r,side);
      }
    }

    function drawTwinTies(r){
      if(!state.layerVisible['back hair']||!state.layerVisible.cherry_ornament)return;
      for(const side of [-1,1]){
        const label=side<0?'west':'east';
        for(const [id,map]of twinMounts(r,side)){
          const group=groups.get(id);
          if(group.parts.every(key=>state.layerVisible[key]===false))continue;
          renderer.surface('twin-'+label+'-'+id,groupSheet(group),group.rect,group.cols,group.rows,
            map,{aa:true,compact:id.startsWith('bow')?[3,7]:[1,1]});
        }
      }
    }
