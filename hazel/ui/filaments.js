    // Display material for the movable tips. Coordinates refer to the
    // supplied 1112 x 1096 front plate. Only the cropped atlas windows
    // below are re-covered, once at bind time, before GPU/Canvas sampling.
    // The editable layers, UVs, user overrides and original ink stay intact.
    const fineBangKeys=new Set(['fringe-center','fringe-left','fringe-right',
      'fringe-thread-left','fringe-thread-right','brow-fine','brow-wing']);

    // Match the alpha integral of each narrow split to its traced curve.
    // The solid interior keeps the original RGB. A shallow interior line
    // replaces the colour of stray matte pixels along the cut, without
    // growing a second dark outline or a pale outline on black backgrounds.
    function strandContour(plane,left,top,box,path,edge,tone,depth,fade=7,release=0){
      const d=DENSITY/4;
      const [x0,y0,x1,y1]=box;
      const x=Math.max(0,Math.floor(x0*d)-left),y=Math.max(0,Math.floor(y0*d)-top);
      const w=Math.min(plane.width,Math.ceil(x1*d)-left)-x;
      const h=Math.min(plane.height,Math.ceil(y1*d)-top)-y;
      if(w<=0||h<=0)return;
      const m=4;
      const mask=partCanvas(w*m,h*m).getContext('2d',{willReadFrequently:true});
      mask.setTransform(m*d,0,0,m*d,-m*(left+x),-m*(top+y));
      mask.fillStyle='#000';mask.fill(new Path2D(path));
      mask.globalCompositeOperation='source-atop';
      mask.strokeStyle='#fff';mask.lineWidth=depth*2;
      mask.lineJoin=mask.lineCap='round';
      mask.stroke(new Path2D(edge));
      const matte=mask.getImageData(0,0,w*m,h*m).data;
      const ctx=plane.getContext('2d',{willReadFrequently:true});
      const image=ctx.getImageData(x,y,w,h),data=image.data;
      for(let j=0;j<h;j++){
        const v=(j+y+top+.5)/d;
        const weight=arSmoothstep((v-y0)/fade)*(release?arSmoothstep((y1-v)/release):1);
        // Open paths describe just one side of the blade. Stop before
        // the opposite edge, even where the two tapered tips cross.
        let first=0,last=w,gate=0;
        const direction=matte[(j*m+(m>>1))*w*m*4+3]>127?1:-1;
        if(release){
          const row=(j*m+(m>>1))*w*m*4;
          let cut=0;
          while(cut<w*m&&(matte[row+cut*4+3]>127)===(direction===1))cut++;
          if(cut===0||cut===w*m)continue;
          gate=cut/m;
          if(direction===1)first=Math.max(0,Math.floor(gate-10*d));
          else last=Math.min(w,Math.ceil(gate+10*d));
        }
        for(let i=first;i<last;i++){
          const inset=(gate-i-.5)*direction/d;
          const t=release?weight*arSmoothstep((10-inset)/5):weight;
          const k=(j*w+i)*4;
          let alpha=0,line=0;
          for(let dy=0;dy<m;dy++){
            let idx=((j*m+dy)*w*m+i*m)*4;
            for(let dx=0;dx<m;dx++,idx+=4){
              alpha+=matte[idx+3];line+=matte[idx];
            }
          }
          const old=data[k+3];
          if(!alpha&&!old)continue;
          const a=alpha/(m*m);
          const out=old*(1-t)+a*t;
          if(out<.5){data[k+3]=0;continue;}
          const f=t*a/out;
          const ratio=alpha?line/alpha:0;
          const inkDark=tone[1],pigment=tone[0];
          // The slim brow fork contains a second strip of baked lash
          // pigment in the original overlap. Its new material carries
          // only silver body colour and one edge along the visible split.
          const keep=tone[3]===0?0:arSmoothstep((old-52)/174);
          for(let c=0;c<3;c++){
            const rgb=data[k+c];
            const canvas=mix(pigment-(c?4:0),rgb,keep);
            const target=mix(canvas,inkDark-(c===1?4:0),ratio*tone[2]);
            data[k+c]=mix(rgb,target,f);
          }
          data[k+3]=out;
        }
      }
      ctx.putImageData(image,x,y);
    }

    // Recover the fine tonal transitions of the ink and silver wash at
    // their native resolution. Never sharpen the coverage or the pale
    // fringe of a partially transparent pixel. The local range bounds
    // prevent halos on either side of a thin line.
    function clarifyHairPigment(plane,gain){
      const ctx=plane.getContext('2d',{willReadFrequently:true});
      const w=plane.width,h=plane.height,stride=w*4;
      const frame=ctx.getImageData(0,0,w,h),ink=frame.data;
      const src=ink.slice();
      for(let y=2;y<h-2;y++){
        for(let x=2,k=y*stride+8;x<w-2;x++,k+=4){
          if(src[k+3]<251)continue;
          const a=k-stride*2,b=k+stride*2;
          if(src[k-5]<251||src[k+11]<251||src[a+3]<251||src[b+3]<251)continue;
          const l=src[k-8],r=src[k+8],u=src[a],v=src[b];
          const lo=Math.min(l,r,u,v),hi=Math.max(l,r,u,v);
          const mid=src[k],contrast=hi-lo;
          if(contrast<5)continue;
          const delta=(mid-(l+r+u+v)*.25)*gain;
          const n=arClamp(delta,Math.max(-7,Math.min(lo-mid,0)),Math.min(5,Math.max(hi-mid,0)));
          ink[k]+=n;ink[k+1]+=n;ink[k+2]+=n;
        }
      }
      ctx.putImageData(frame,0,0);
    }

    // Keep long one-texel tips. Only discard isolated islands on the
    // known split boundaries, including their own low-alpha fringe.
    function removeMatteDust(plane){
      const g=plane.getContext('2d',{willReadFrequently:true});
      const w=plane.width,h=plane.height;
      const img=g.getImageData(0,0,w,h),a=img.data;
      const visited=new Uint8Array(w*h),queue=new Int32Array(w*h);
      for(let k=0;k<visited.length;k++){
        if(visited[k]||a[k*4+3]===0)continue;
        let n=1;
        visited[k]=1;queue[0]=k;
        for(let j=0;j<n;j++){
          const p=queue[j],col=p%w;
          for(let r=p-w;r<=p+w;r+=w){
            if(r<0||r>=visited.length)continue;
            for(let i=col?r-1:r;i<=(col<w-1?r+1:r);i++){
              if(visited[i]||!a[i*4+3])continue;
              visited[i]=1;queue[n++]=i;
            }
          }
        }
        if(n<48)for(let i=0;i<n;i++)a[queue[i]*4+3]=0;
      }
      g.putImageData(img,0,0);
    }

    // A scan through a junction must have exactly one owner for the
    // silhouette. Trace that edge in source pixels and integrate its
    // linear tangent over a texel. A second cut can now slide underneath
    // the same edge without revealing the discarded half of an ink line.
    function bindHairEdge(plane,left,top,edge){
      const {stations,sign,colour,shade,width,reach,strip,feather,lead,tail}=edge;
      const unit=DENSITY/4;
      const guide=traceGuide(stations.map(([y,x])=>[y,x,x]),true);
      const y0=stations[0][0],y1=stations.at(-1)[0];
      const xList=stations.map(s=>s[1]);
      const l=Math.max(0,Math.floor((Math.min(...xList)-reach-2)*unit)-left);
      const t=Math.max(0,Math.floor(y0*unit)-top);
      const w=Math.min(plane.width,Math.ceil((Math.max(...xList)+reach+2)*unit)-left)-l;
      const h=Math.min(plane.height,Math.ceil(y1*unit)-top)-t;
      if(w<=0||h<=0)return;
      const ctx=plane.getContext('2d',{willReadFrequently:true});
      const pixels=ctx.getImageData(l,t,w,h),a=pixels.data;
      for(let j=0;j<h;j++){
        const y=(j+t+top+.5)/unit;
        const strength=arSmoothstep((y-y0)/lead)*arSmoothstep((y1-y)/tail);
        const m=guide(y)[0],slope=guide(y+.5)[0]-guide(y-.5)[0];
        const norm=1/Math.hypot(1,slope);
        const edgeInk=typeof shade==='function'?shade(y):shade;
        const silver=typeof colour==='function'?colour(y):colour;
        const limit=typeof strip==='function'?strip(y):strip;
        const x0=Math.max(0,Math.floor(unit*(m-reach))-left-l);
        const x1=Math.min(w,Math.ceil(unit*(m+reach))-left-l);
        for(let i=x0;i<x1;i++){
          const x=(i+l+left+.5)/unit;
          const side=sign*(x-m);
          const d=side*norm;
          if(side>limit+feather)continue;
          const k=(j*w+i)*4;
          const old=a[k+3];
          const ink=strength*(1-arSmoothstep((side-limit)/feather));
          if(!ink)continue;
          let coverage=side>1.5?1:0;
          if(Math.abs(side)<=1.5){
            for(let q=-3;q<=3;q+=2)coverage+=.25*arClamp(.5+side*unit+slope*q/8,0,1);
          }
          const alpha=mix(old,255*coverage,ink);
          if(alpha<.5){a[k+3]=0;continue;}
          const f=255*coverage*ink/alpha;
          const line=1-arSmoothstep((d-width+.73)/1.48);
          const rim=arSmoothstep(d/Math.max(3.1,width+1))*(1-arSmoothstep((d-width-2)/6.3));
          const tone=mix(silver+3.1*rim,edgeInk,line);
          for(let c=0;c<3;c++){
            const value=a[k+c];
            // Coverage and colour are corrected independently. Preserve
            // the long value gradient into the original painted interior.
            const tint=tone-((c===1?4.8:c===2?4.03:0)*(1-.43*line));
            a[k+c]=mix(value,tint,f);
          }
          a[k+3]=alpha;
        }
      }
      ctx.putImageData(pixels,l,t);
    }

    function correctHairJoints(plane,key,left,top){
      const join=(stations,sign,colour,shade,width,detail={})=>bindHairEdge(plane,left,top,
        {stations,sign,colour,shade,width,reach:33,strip:6,feather:7,lead:28,tail:16,...detail});
      switch(key){
        case 'temple-east':
          // A soft interior fold only begins below the hinge. Above
          // this point the silver blade and its rim have a common root.
          join([[468,1016.4],[497,1021.2],[528,1022.45],[551,1020.1],[574,1017.25],
            [615,1011.4],[649,1007.21],[690,1000.51],[720,991.83],[756,973.78]],
            -1,y=>200-12*arSmoothstep((y-501)/184),
            y=>197-70*arSmoothstep((y-547)/74),2.32,
            {lead:21,tail:36,strip:4.9,feather:6.7,reach:17});
          break;
        case 'temple-wing-east':
          join([[510,1014.42],[540,1013.32],[563,1011.26],[577,1010.74],
            [591,1015.44],[614,1026.19],[648,1036.54],[685,1044.15],[721,1050.76],[756,1053.25]],
            1,y=>198-39*arSmoothstep((y-558)/65)-16*arSmoothstep((y-670)/53),
            y=>188-82*arSmoothstep((y-537)/82),1.96,
            {lead:30,tail:29,strip:2.7,feather:4.02,reach:12});
          break;
        case 'hem-east':
          // The third dark chip at the root must stay tucked under the
          // wing, especially on a down-turn. Cover its old white gutter.
          join([[583,1010.4],[605,1025.23],[624,1034.1],[660,1043.03],
            [691,1049.28],[711,1050.66],[749,1045.31],[767,1040.3]],
            -1,y=>140-20*arSmoothstep((y-585)/101),136,1.62,
            {lead:12,tail:34,strip:6.16,feather:5.86,reach:12});
          break;
        case 'fringe-center':
          // One continuous brow line from the high sheen to the point
          // where the first narrow fibre leaves the forehead.
          join([[339,424],[373,419.6],[408,416.45],[451,414.82],[479,415.21],[510,417.6],
            [534,420.63],[564,426.5],[591,434.22],[613,442.25],[637,453.25],[656,468.4],[679,487.4]],
            1,y=>205-11*arSmoothstep((y-450)/170),y=>112+21*arSmoothstep((y-523)/100),3.48,
            {lead:56,tail:22,strip:y=>6+34*arSmoothstep((y-408)/65)*(1-arSmoothstep((y-604)/76)),feather:8,reach:56});
          join([[334,636.4],[378,645.4],[415,651.7],[451,656.2],[487,658.6],[512,658.9],
            [539,657.76],[573,654.6],[608,650.2],[637,645.42],[676,638.7]],
            -1,y=>206-14*arSmoothstep((y-421)/197),y=>102+27*arSmoothstep((y-524)/98),3.27,
            {lead:60,tail:30,strip:6,feather:4});
          break;
        case 'fringe-left':
          // Roll the underside beneath the centre instead of cutting
          // off the last diagonal by the eyebrow.
          join([[315,441],[354,442.6],[394,440.6],[415,434.2],[435,424.2],[452,413.5],[469,402.2],
            [503,381.5],[533,361.05],[566,339.8],[596,318.75],[627,296.9],[662,272.32]],
            -1,y=>201-32*arSmoothstep((y-418)/43)+7*arSmoothstep((y-467)/103),
            y=>186-68*arSmoothstep((y-421)/27)+19*arSmoothstep((y-460)/106),2.54,
            {lead:55,tail:18,strip:y=>3.4+27*(1-arSmoothstep((y-402)/51)),feather:7.6,reach:44});
          break;
        case 'brow-fine':
          // Retain the taper as a separate piece. Bury its root and
          // feather the painted fold into its own parent, not into skin.
          join([[392,444.4],[421,436.6],[446,428.7],[467,424.6],[500,424.2],
            [538,428.1],[570,431.4],[595,435.5],[620,441.3],[645,447.13],
            [666,452.97],[685,460.2],[705,469.8],[724,481.5],[734,490.14]],
            1,y=>204-11*arSmoothstep((y-465)/160)+13*arSmoothstep((y-636)/71),
            y=>200-63*arSmoothstep((y-524)/106),2.01,
            {lead:40,tail:27,strip:y=>6+11*arSmoothstep((y-419)/57)*(1-arSmoothstep((y-617)/66)),feather:7.1});
          break;
        case 'fringe-right':
          // Ink belonging to the inner lock used to leave a hairline
          // crack along a diagonal from the crown to the right brow.
          join([[272,617],[333,619.67],[372,620.74],[401,623.64],[433,630.4],
            [460,639.28],[488,649.75],[508,669.38],[519,685.45],[550,718.86],[586,755.92],[627,782]],
            1,y=>205-13*arSmoothstep((y-419)/148),y=>200-36*arSmoothstep((y-415)/127),1.75,
            {lead:45,tail:22,reach:135,strip:y=>7+110*(1-arSmoothstep((y-464)/106)),feather:11});
          break;
        case 'brow-wing':
          join([[319,689],[365,681.12],[396,669.14],[416,660.7],[437,652.6],[457,652.4],
            [475,655.1],[496,661.6],[519,673.9],[537,688.02],[553,706.7]],
            1,y=>204-14*arSmoothstep((y-416)/114),y=>200-76*arSmoothstep((y-401)/106),2.36,
            {lead:40,tail:32,strip:4.25,feather:4.85});
          break;
        case 'fringe-thread-right':
          join([[421,644],[451,648.81],[481,653.41],[497,657.19],[512,661.41],[538,669.4],[557,680]],
            1,195,112,2.27,{lead:28,tail:18,strip:3.8,feather:5});
          break;
      }
    }

    function finishHairContour(plane,key,left,top){
      const trace=(box,edge,close,tone,depth,fade,release)=>strandContour(
        plane,left,top,box,edge+close,edge,tone,depth,fade,release);
      switch(key){
        case 'fringe-center':
          // Below the physical fork a ragged strip of underpaint used
          // to follow both islands. End it before they move apart.
          trace([466,668,649,768],
            'M478 667 C482 681 495 685 506.5 700.8 C520 723.4 536.6 745.6 552.7 755.5 '+
            'C565 759.1 594.4 760.25 608.2 759.32 Q611.1 759.05 612.58 755.9 '+
            'C625.7 726.6 635.5 700.5 640.9 667',
            'Z',[206,132,.67],2.14,14);
          break;
        case 'fringe-left':
          trace([206,638,298,703],
            'M229 637 Q238.5 676.1 245.4 694.1 Q273.21 663.98 290.2 637',
            'Z',[171,108,.69],2.11,18);
          break;
        case 'fringe-right':
          trace([755,628,896,718],
            'M773 627 C801.1 654.5 833.2 681.33 865.23 692.65 Q880.67 649.26 884.28 627',
            'Z',[175,94,.86],2.96,18);
          break;
        case 'brow-fine':
          trace([430,626,550,765],
            'M438 625 C454.7 675 477.4 736 511.3 756.2 Q519.1 758.3 529.65 757.4 '+
            'C508.3 724.4 493.3 680.4 477.9 625',
            'Z',[209,139,.68],1.68,19);
          break;
        case 'fringe-thread-left':
          trace([404,531,504,745],
            'M433.3 540 C426.54 560.6 426.87 577.37 429.91 602.5 C435.92 650 453.15 707.84 479.6 737.4 '+
            'C458.96 704.65 454.89 646.21 447.36 600 Q441.82 561 433.3 540',
            'Z',[198,115,.74,0],1.78,4);
          break;
        case 'brow-wing':
          trace([647,504,800,649],
            'M659 503 C674.8 524.9 714.9 580.3 787.36 640.24 '+
            'C791.64 595.55 781 540.3 766.1 503',
            'Z',[199,119,.56],1.74,17);
          break;
        case 'fringe-thread-right':
          trace([638,489,762,653],
            'M650.2 488 C658 543.7 704.1 611.2 749.27 642.58 '+
            'C710.1 592.8 687.6 555.4 673.4 488',
            'Z',[196,105,.73],2.02,20);
          break;
        case 'temple-west':
          // Three different lengths along the cheek. The last taper
          // belongs to this lock, never to the return behind it.
          trace([250,759,368,873],
            'M267.7 758 C277 779.1 307.4 828.8 360.1 834.95 '+
            'Q348.1 842.77 316 845.9 Q322.2 853 333.3 857.35 '+
            'Q294.2 867.2 249 850.15',
            'V758Z',[201,114,.74],2.32,14);
          break;
        case 'temple-tip-west':
          // The innermost edge runs continuously through the overlap
          // with the lash. Only one of the painted lines can own it.
          trace([217,640,298,765],
            'M241.2 639 C248.4 686 262.6 735.9 292.44 766',
            'H205V639Z',[157,87,.78],2.71,26,11);
          trace([244,743,336,804],
            'M239.3 742 Q260.6 763 287.7 784.9 Q277.5 773.24 273.6 765.4 '+
            'C287.1 781.25 312.8 794.18 329.7 797.31 '+
            'Q300.2 780.72 275.6 742',
            'Z',[196,105,.82],2.21,10);
          break;
        case 'temple-east':
          trace([769,791,935,896],
            'M823 790 Q811.6 809.14 798.56 826.4 C820.5 822.95 839.3 817.4 851.2 813.1 '+
            'C839.3 842.4 817.2 878.16 779.71 889.83 '+
            'C826.8 883.61 898.9 845.4 948.1 790',
            'Z',[190,123,.61],1.96,13);
          break;
        case 'temple-tip-east':
          trace([815,630,892,777],
            'M876.5 629 Q874.3 703.55 825.9 778',
            'H908V629Z',[162,86,.8],2.87,21,12);
          trace([749,766,879,841],
            'M832.6 765 Q805.41 823.5 757.3 831.98 '+
            'C793.3 834.9 838.19 791.1 857.85 765',
            'Z',[197,124,.64],1.84,14);
          break;
        case 'hem-west':
          trace([156,877,311,1048],
            'M169.34 876 C184.07 913 215.55 969.12 254.2 976.38 '+
            'C229.71 964.13 219.75 939.51 213.11 913.51 '+
            'C228 939.6 295.61 971 289.47 1016.52 Q288.41 1038.6 273 1041.38 '+
            'Q290.4 1040.65 290.93 1016.43 C292 983.1 304 929 271.8 894.75 '+
            'Q288.1 910.75 304.26 916.42 C298 904.1 296.57 889.6 292.6 876',
            'Z',[167,77,.69],2.12,12);
          break;
        case 'hem-east':
          // The small detached piece of the old matte at the cheek
          // already belongs to the continuous temple-east taper above.
          // It must not be drawn a second time on the rear hinge.
          plane.getContext('2d').clearRect(0,0,895*DENSITY/4-left,plane.height);
          break;
        case 'bob-east':
          trace([802,842,930,897],
            'M874.51 841 Q853.6 863.4 807.2 888.47 Q868.3 876.4 920.5 841',
            'Z',[140,84,.72],2.5,12);
          break;
        case 'temple-wing-east':
          // Rounded shoulder over the ash lock. Do not expose the
          // straight grey cut at its overlap with the lower silver tip.
          trace([1004,692,1086,875],
            'M1046.4 691 C1054.72 723.35 1056.11 779.55 1048.9 810.1 '+
            'C1045.94 839.7 1030.76 869.64 1010.91 862.3 '+
            'C1034.66 884.26 1065.1 834.51 1070.21 813.42 Q1085.6 756.87 1076.17 691',
            'Z',[142,68,.8],2.72,23);
          break;
        default:
          if(!fineBangKeys.has(key)&&key!=='curl-east'&&!key.startsWith('temple-')&&!forkBacking(key))return;
      }
      correctHairJoints(plane,key,left,top);
      if(fineBangKeys.has(key))polishHairRim(plane);
      if(key==='fringe-center'||key==='brow-fine'||key==='temple-wing-east'||
         key==='side-tip-east'||key==='hem-west'||key==='curl-east')removeMatteDust(plane);
      clarifyHairPigment(plane,key.startsWith('temple-')?.32:.255);
    }
