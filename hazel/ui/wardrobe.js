    // Coordinates along each material seam, in the original 406 x 518
    // garment space. These are independent tracks. The badge on the right,
    // the raised armholes and the ribbed hem are deliberately asymmetric.
    const SEAM_PROFILE=[
      [97,90,322.8],[102,89.53,321.57],[108,89.32,320.47],
      [113,90.22,319.73],[122,91.82,318.11],[140,95.06,315.45],
      [154,97.28,314.2],[162,98.01,313.52],[171,97.74,313.2],
      [177,97.79,314.12],[184,96.95,315.63],[192,95.71,316.95],
      [196,95.2,317.45],[214,93.43,320.23],[228,92.19,320.97],
      [236,92.3,320.83],[245,92.64,320.67],[256,94.4,319.67],
      [267,96.32,318.69],[276,98.41,317.27],[287,101.11,315.83],
      [292,101.53,315.54],[298,100.33,315.23],[307,98.39,315.48],
      [320,95.67,318.23],[340,90.87,323.15],[365,83.46,328.87],
      [383,77.85,332.86],[410,69.39,339.12],[424,65.56,341.93],
      [428,64.18,342.7],[438,58.59,347.16],[443,58.28,348.47],
      [458,59.09,350.52],[465,59.25,350.94],[476,55.96,351.52],
      [489,52.56,353.42],[519,45.47,358.92]
    ];

    function seamGuide(y,side) {
      const k=side>0?2:1;
      const j=SEAM_PROFILE.findIndex(next=>next[0]>=y);
      if(j<=0)return SEAM_PROFILE[j===0?0:SEAM_PROFILE.length-1][k];
      const a=SEAM_PROFILE[j-1],b=SEAM_PROFILE[j];
      return mix(a[k],b[k],(y-a[0])/(b[0]-a[0]));
    }

    function prepareWardrobe() {
      if(materialSheets.has('vest'))return;
      const original=loadedImgs.topwear;
      const w=original.width,h=original.height,scale=w/layerMeta.topwear.w;
      const surface=key=>{
        const g=partCanvas(w,h).getContext('2d',{willReadFrequently:true});
        materialSheets.set(key,g.canvas);
        return g;
      };
      const torso=surface('vest');
      torso.drawImage(original,0,0);
      // Remove the baked light/shadow boundary from the registered neck.
      // Keep the painted ink, the shirt lapels and the small collar button.
      torso.save();
      torso.scale(scale,scale);
      torso.globalCompositeOperation='source-atop';
      const throat=new Path2D('M181.84 12 Q209 -8 234.36 11 C234.3 19 232.8 29 233.21 45.4 '+
        'C226.2 57.9 218.41 65.16 209.42 74.1 L207.15 73.11 Q192.9 61.1 182.22 45.86 '+
        'C183.92 33 183.82 21.95 181.84 12Z');
      torso.fillStyle=stops(torso.createLinearGradient(181,0,234,0),[
        [0,'#e3bdb4'],[.08,'#f5dacf'],[.39,'#fce9de'],[.86,'#fff1e7'],[1,'#f4d8cd']]);
      torso.fill(throat);
      torso.strokeStyle='#714a4c';torso.lineWidth=.7;
      torso.stroke(new Path2D('M182.07 46.3 C192.1 60.9 204.44 70.34 207.89 73.98'));
      torso.restore();
      const body=torso.getImageData(0,0,w,h),cloth=body.data;
      const row=(j,i)=>(j*w+i)*4;
      // Stop on the outer shoulder line on the first rows, then find
      // the actual ink at sub-unit precision. Keep the ink AND its
      // antialiasing on the ribbing, never on a second moving sleeve.
      for(const [key,side] of [['arm_right',-1],['arm_left',1]]){
        const sleeve=surface(key),pixels=sleeve.createImageData(w,h),arm=pixels.data;
        const begin=side<0?101.75:98.5;
        for(let j=Math.ceil(begin*scale);j<h;j++){
          const y=(j+.5)/scale;
          const expected=seamGuide(y,side)*scale;
          const badge=side>0&&y>=191.9&&y<277.8;
          let edge=Math.round(expected);
          // Follow the first transition in a narrow band. Searching for
          // the darkest texel would jump into the folds under the arm.
          const threshold=y<192.65?154:166;
          let found=false;
          for(let i=Math.round(expected+1.45*scale*side);(i-expected)*side>=-1.34*scale;i-=side){
            const k=row(j,i);
            // Do not snap the fixed seam onto the wine-red badge piping.
            const ink=badge ? cloth[k]<36&&cloth[k+1]<32&&Math.abs(cloth[k]-cloth[k+1])<15
              : Math.min(cloth[k],cloth[k+1])<threshold;
            if(cloth[k+3]>225&&ink){
              edge=i;found=true;break;
            }
          }
          const distance=found?(edge-expected)*side:0;
          const bound=expected+side*Math.min(1.05*scale,Math.max(-1.2*scale,distance));
          // AA transition is entirely under the knitted edge. The first
          // few rows also have to preserve the outside shoulder silhouette.
          const start=Math.round(bound+side*(badge?2:3));
          const underlap=Math.ceil(14*scale);
          let ref=start+side*2;
          while((ref-start)*side>=0&&cloth[row(j,ref)+3]<245)ref-=side;
          if((ref-start)*side<0)ref=start;
          const anchor=row(j,ref);
          const shoulder=1-arSmoothstep((y-begin)/5.6);
          for(let i=Math.round(bound)-side*underlap;i>=0&&i<w;i+=side){
            const p=row(j,i),d=(i-bound)*side;
            if(d>6){
              arm[p]=cloth[p];arm[p+1]=cloth[p+1];arm[p+2]=cloth[p+2];arm[p+3]=cloth[p+3];
              cloth[p+3]=0;
              continue;
            }
            const clean=arSmoothstep((d-2)/3.5);
            const cut=arSmoothstep((d-(badge?1.45:2.6))/2.4);
            // Continue the nearby cloth underneath. A minimum white value
            // is needed where the real border runs into the outer outline.
            const cotton=!badge&&!(side>0&&y>190&&y<279);
            const shade=cotton&&cloth[anchor]<177?222:0;
            const cover=shoulder*Math.max(0,1-arSmoothstep((y-begin)/3.2));
            for(let c=0;c<3;c++){
              const weave=Math.max(cloth[anchor+c],shade);
              arm[p+c]=mix(weave,cloth[p+c],clean);
            }
            const opacity=mix(255,cloth[p+3],clean);
            arm[p+3]=opacity*(1-cover*(1-cloth[p+3]/255));
            const red=badge&&d>=-1&&cloth[p]-cloth[p+1]>15;
            cloth[p+3]=red?0:cloth[p+3]*(1-cut);
          }
        }
        sleeve.putImageData(pixels,0,0);
      }
      torso.putImageData(body,0,0);
    }

    // The fastening ring is in vest coordinates. The weight rotates with a
    // second, slower spring about the line joining the two chain ends.
    const JEWEL={pin:[448.9,474.1],anchor:[447.6,498.7],box:[424.4,495.2,45,39]};
    function pendantRig(r) {
      if(r.pendant)return r.pendant;
      const [x,y,light]=projectVest(r,...JEWEL.pin);
      const angle=r.rollRad*.16+RAD*17*Math.tanh(r.charm/17);
      const body=angle*.59+RAD*9*Math.tanh(r.jelly/15);
      const scale=1+.036*r.dz;
      const c=Math.cos(body)*scale,s=Math.sin(body)*scale;
      const [ax,ay]=JEWEL.anchor,dx=ax-JEWEL.pin[0],dy=ay-JEWEL.pin[1];
      const ex=x+(dx*Math.cos(angle)-dy*Math.sin(angle))*scale;
      const ey=y+(dx*Math.sin(angle)+dy*Math.cos(angle))*scale;
      const gem=(u,v)=>[ex+(u-ax)*c-(v-ay)*s,ey+(u-ax)*s+(v-ay)*c,light];
      const dist=.42*Math.abs(Math.sin(angle))+.22*Math.abs(r.dz);
      const drift=.48*Math.tanh((r.jelly-r.charm)/10);
      const chain=(side,t)=>{
        const [sx,sy]=projectVest(r,JEWEL.pin[0]+2.9*side,JEWEL.pin[1]-.38);
        const [tx,ty]=gem(ax+2.15*side,ay+.42);
        const ease=4*t*(1-t);
        return [mix(sx,tx,t)+ease*(.55*side+drift),mix(sy,ty,t)+ease*.22,light];
      };
      const shadow=(u,v)=>{
        const [px,py]=gem(u,v);
        return [px-.82-1.2*r.chest-3*dist,py+3.06+4*dist,1,.88-.8*dist];
      };
      return r.pendant={gem,chain,shadow,angle,body,dist,x,y,ex,ey};
    }

    function pendantPivot(r) {
      return pendantRig(r).gem;
    }

    function renderPendant(r) {
      const a=pendantRig(r);
      renderDetailGroup('pendant-shadow',a.shadow,{clip:1});
      for(const side of [-1,1]){
        const base=JEWEL.pin[0]+side*2.9;
        const map=(u,v)=>{
          const t=(v-(JEWEL.pin[1]-.38))/25.4;
          const [x,y,l]=a.chain(side,t);
          return [x+u-base,y,l];
        };
        renderDetailGroup(side<0?'chain-west':'chain-east',map);
      }
      renderDetailGroup('pendant',a.gem);
    }
