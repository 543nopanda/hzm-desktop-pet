    // Editable raster parts, described in local painting units. Groups
    // share a mesh only where the material is physically attached. An
    // unoccluded part is never copied into a second stationary texture.
    const parts=new Map(),groups=new Map();
    const partSheets=new Map(),groupSheets=new Map();

    function partCanvas(w,h){
      const canvas=document.createElement('canvas');
      canvas.width=w;canvas.height=h;
      return canvas;
    }

    function createGroup(id,parent,label,rect,cols=1,rows=1) {
      const group={id,parent,label,rect,cols,rows,parts:[],dirty:true};
      groups.set(id,group);
      return group;
    }

    function registerPart(group,key,label,canvas,extra={},ox=0,oy=0){
      if(parts.has(key)) throw Error('Duplicate part '+key);
      const [x,y,w,h]=group.rect;
      const {width,height}=canvas;
      const ctx=canvas.getContext('2d',{willReadFrequently:true});
      const data=ctx.getImageData(0,0,width,height).data;
      let l=width,r=-1,t=height,b=-1;
      for(let i=3;i<data.length;i+=4)if(data[i]){
        const k=i>>2,u=k%width,v=Math.floor(k/width);
        l=Math.min(l,u);r=Math.max(r,u);t=Math.min(t,v);b=Math.max(b,v);
      }
      if(r<0)throw Error('Empty part '+key);
      const crop=partCanvas(r-l+1,b-t+1);
      crop.getContext('2d',{willReadFrequently:true}).drawImage(canvas,-l,-t);
      const left=l+ox,top=t+oy;
      // Snap the sheet origin once. The original uniform reaches y=768.2
      // and rounds past the document in 4x. Preserve every cuff texel.
      const stage=MANIFEST.canvas_size*DENSITY;
      const origin=(at,span)=>Math.min(Math.round(at*DENSITY),stage-span*DENSITY);
      const def={key,label,group:group.id,left,top,width:crop.width,height:crop.height,
        x:origin(x,w)+left,y:origin(y,h)+top,...extra};
      parts.set(key,def);
      group.parts.push(key);
      partSheets.set(key,crop);
      return def;
    }

    function addDrawing(group,key,label,paint,extra={}){
      const [, ,w,h]=group.rect;
      const c=partCanvas(w*DENSITY,h*DENSITY),g=c.getContext('2d',{willReadFrequently:true});
      g.scale(DENSITY,DENSITY);g.lineJoin='round';g.lineCap='round';
      paint(g);
      return registerPart(group,key,label,c,extra);
    }

    // Keep the native pixel grid for all cuts. A single owner per texel
    // prevents cracks. Tight mask rectangles avoid 40 full-sized copies of
    // the 1624 x 2072 uniform during page load.
    function cutSheet(group,source,base,regions) {
      const [, ,w,h]=group.rect,W=w*DENSITY,H=h*DENSITY;
      const canvas=partCanvas(W,H),g=canvas.getContext('2d',{willReadFrequently:true});
      g.drawImage(source,0,0,W,H);
      const src=g.getImageData(0,0,W,H),data=src.data;
      const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
      svg.setAttribute('width','0');svg.setAttribute('height','0');
      svg.style.cssText='position:absolute;visibility:hidden;pointer-events:none';
      for(const [,,path] of regions){
        const node=document.createElementNS(svg.namespaceURI,'path');
        node.setAttribute('d',path);svg.append(node);
      }
      document.body.append(svg);
      const boxes=Array.from(svg.children,node=>node.getBBox());
      svg.remove();
      const layers=[];
      for(let j=regions.length-1;j>=0;j--){
        const [key,label,path,filter,extra]=regions[j],box=boxes[j];
        const l=Math.max(0,Math.floor(box.x*DENSITY)-1),t=Math.max(0,Math.floor(box.y*DENSITY)-1);
        const width=Math.min(W,Math.ceil((box.x+box.width)*DENSITY)+1)-l;
        const height=Math.min(H,Math.ceil((box.y+box.height)*DENSITY)+1)-t;
        const layer=partCanvas(width,height),ctx=layer.getContext('2d',{willReadFrequently:true});
        ctx.setTransform(DENSITY,0,0,DENSITY,-l,-t);
        ctx.fill(new Path2D(path));
        const out=ctx.getImageData(0,0,width,height),dst=out.data;
        for(let y=0;y<height;y++){
          let k=((t+y)*W+l)*4,q=y*width*4;
          for(let x=0;x<width;x++,k+=4,q+=4){
            if(!data[k+3]||dst[q+3]<128||filter&&!filter(data[k],data[k+1],data[k+2],
                (x+l)/DENSITY,(y+t)/DENSITY)){
              dst[q+3]=0;
              continue;
            }
            for(let i=0;i<4;i++){dst[q+i]=data[k+i];data[k+i]=0;}
          }
        }
        ctx.putImageData(out,0,0);
        layers.push([key,label,layer,extra,l,t]);
      }
      g.putImageData(src,0,0);
      registerPart(group,...base.slice(0,2),canvas,base[2]);
      for(const item of layers.reverse())registerPart(group,...item);
    }

    function groupSheet(group) {
      if(typeof group==='string')group=groups.get(group);
      if(!group.dirty&&groupSheets.has(group.id))return groupSheets.get(group.id);
      const [, ,w,h]=group.rect;
      const sheet=groupSheets.get(group.id)||partCanvas(w*DENSITY,h*DENSITY);
      const g=sheet.getContext('2d');
      g.clearRect(0,0,sheet.width,sheet.height);
      for(const key of group.parts){
        const p=parts.get(key);
        if(state.layerVisible[key]!==false){
          const pad=materialSheets.get('padding-'+key);
          if(pad)g.drawImage(pad,0,0);
          g.drawImage(partSheets.get(key),p.left,p.top);
        }
      }
      // Resolve the underpaint and original ink together. Keep the
      // editable part rectangles independent of the presentation detail.
      if(group.parts.length===1&&group.parent==='front hair'){
        const key=group.parts[0];
        if((fineBangKeys.has(key)||key==='curl-east')&&state.layerVisible[key]!==false&&!MANIFEST.overrides.includes(key)){
          const base=layerMeta[fringe.source];
          const l=Math.round((group.rect[0]-base.x)*DENSITY),t=Math.round((group.rect[1]-base.y)*DENSITY);
          finishHairContour(sheet,key,l,t);
        }
      }
      groupSheets.set(group.id,sheet);
      group.dirty=false;
      group.revision=(group.revision??0)+1;
      sheet.revision=group.revision;
      if(renderer?.gl){
        const tex=renderer.images.get(sheet);
        if(tex){renderer.gl.deleteTexture(tex);renderer.images.delete(sheet);}
      }
      return sheet;
    }

    function renderDetailGroup(id,map,options={}){
      const group=groups.get(id);
      if(!group || state.layerVisible[group.parent]===false ||
          group.parts.every(key=>state.layerVisible[key]===false))return;
      renderer.surface(id,groupSheet(group),group.rect,group.cols,group.rows,map,options);
    }

    function buildJewellery(){
      const owner='topwear';
      const jelly='M2.1 26 C1.5 16 5 9.5 9.7 7.7 C11 4.5 12.5 3 15 2.9 '+
        'Q19 -.9 24 2 Q29 .7 31.8 4.3 Q39.6 7.1 41.8 16.8 '+
        'C42 23 38.7 28 33.3 27.8 Q29.2 36.6 19.2 36.4 Q16.3 36.3 14 35 Q4 37.8 2.1 26Z';
      const shadow=createGroup('pendant-shadow',owner,'绿冻投影',[420.4,491.2,53,47]);
      addDrawing(shadow,'jelly-shadow','衣料上的柔影',g=>{
        g.translate(4,4);
        g.fillStyle='rgba(32,27,41,.29)';
        g.filter='blur('+(1.85*DENSITY)+'px)';
        g.fill(new Path2D(jelly));
      });
      for(const [side,word] of [[-1,'west'],[1,'east']]){
        const label=side<0?'左链':'右链';
        const group=createGroup('chain-'+word,owner,'挂坠 · '+label,[448.9+side*2.9-2.5,472.72,5,28],2,18);
        for(const glow of [false,true])addDrawing(group,'chain-'+word+(glow?'-glint':'-links'),
          label+(glow?' · 反光':' · 银珠'),g=>{
            if(!glow){
              g.lineWidth=.52;g.strokeStyle='#443944';
              g.beginPath();g.moveTo(2.5,.55);g.lineTo(2.5,27.3);g.stroke();
            }
            for(let j=0;j<9;j++){
              const x=2.5,y=1.94+2.98*j;
              g.fillStyle=glow?(side<0?'#fffaf1':'#d9d8eb'):(side<0?'#a09ca3':'#776e7c');
              g.beginPath();
              // Key light on the outside chain, cooler, weaker bounce
              // on the second row as it turns towards the wool.
              const u=glow?-.21+.15*side:0;
              const v=glow?-.41-.055*side:0;
              g.arc(x+u,y+v,glow?.45-.06*side:1.12,0,Math.PI*2);
              g.fill();
              if(!glow){g.lineWidth=.46;g.strokeStyle='#433b48';g.stroke();}
            }
          });
      }
      const group=createGroup('pendant',owner,'绿冻',[...JEWEL.box]);
      const c=loadedImgs.jelly;
      const shine=(r,g,b)=>r>187&&g>214&&b>179;
      cutSheet(group,c,['jelly-body','绿冻 · 本体'],[
        ['jelly-left','绿冻 · 左侧折光','M1 28 Q5 11 14 8 L14 34 L4 35Z'],
        ['jelly-right','绿冻 · 右侧折光','M24 1 Q32 13 32 27 L46 26 L41 5Z'],
        ['jelly-crown','绿冻 · 顶部高光','M4 2 L39 1 L39 11 L5 13Z',shine],
        ['jelly-shine','绿冻 · 底部透光','M2 16 H41 V38 H1Z',shine]
      ]);
    }

    function buildUniform(){
      const owner='topwear',rect=[176.4,250.2,406,518];
      const make=(key,label)=>createGroup(key,owner,label,rect);
      const vest=make('torso_core','背心与衬衣');
      const light=(r,g,b)=>r>150&&g>153&&b>150;
      const dark=(r,g,b)=>b>g&&r<117;
      cutSheet(vest,materialSheets.get('vest'),['knit-field','针织背心 · 前片'],[
        ['knit-cast','胸线 · 织物暗部','M85 188 Q144 246 205 238 Q277 253 319 205 L313 343 Q212 313 169 357 Q145 349 120 290Z',
          (r,g,b)=>r<92&&g<96],
        ['knit-waist-w','左腰内褶','M105 258 Q117 300 171 406 Q147 397 93 421 L90 291Z'],
        ['knit-waist-e','右腰内褶','M309 266 Q309 372 272 425 L310 428 L338 411Z'],
        ['knit-waist-light','腰部斜褶 · 亮面','M149 426 Q245 381 294 340 Q267 375 212 415Z'],
        ['knit-waist-shadow','腰部斜褶 · 暗面','M208 421 Q235 417 294 379 Q282 416 225 428Z'],
        ['knit-shoulder-w','左肩织片','M90 94 L151 68 L167 167 Q101 150 94 219Z'],
        ['knit-shoulder-e','右肩织片','M258 68 L322 99 L321 205 Q311 157 259 142Z'],
        ['knit-trim-w','左侧袖笼螺纹','M87 91 L98 91 Q106 149 105 160 L97 175 L83 110Z'],
        ['knit-trim-e','右侧袖笼螺纹','M310 89 L327 96 L319 175 L304 161 Q303 136 310 89Z'],
        ['pin-shaft','别针 · 针杆','M240 211 L280 211 L280 224 L240 224Z'],
        ['pin-clip','别针 · 锁扣','M227 211 H245 V226 H227Z'],
        ['pin-hook','别针 · 圆钩','M275 211 H291 V226 H275Z'],
        ['pin-loop','别针 · 扣环','M267 225 Q267 218 272 216 Q278 217 278 225Z'],
        ['shirt','衬衫 · 胸前底布','M151 62 L257 63 Q252 145 208 205 Q159 149 151 62Z'],
        ['shirt-fold-w','衬衫 · 左褶光影','M161 108 L193 124 L196 178 Q176 154 161 108Z', (r,g,b)=>r<239],
        ['shirt-fold-e','衬衫 · 右褶光影','M216 136 L254 98 L235 160 L223 171Z',(r,g,b)=>r<241],
        ['tie-west','领带 · 左颈带','M179 99 L199 80 L208 112 L194 110Z'],
        ['tie-east','领带 · 右颈带','M208 111 L221 80 L238 99 L222 110Z'],
        ['tie-blade','领带 · 主带','M201 121 L215 121 L231 170 Q219 194 208 206 L191 183Z'],
        ['tie-turn','领带 · 右折边','M210 125 L216 121 L231 169 L222 184Z'],
        ['tie-stripes','领带 · 斜纹','M199 130 L215 126 L229 168 L208 201 L190 181Z',
          (r,g,b)=>b-r>18&&r>92],
        ['tie-knot','领带 · 领结','M195 105 Q201 100 208 102 Q217 100 222 105 L217 124 L200 127Z'],
        ['shirt-button','衬衫 · 扣眼','M198 82 L218 82 L213 100 L204 102Z',light],
        ['collar-west','翻领 · 左领尖','M161 70 L179 33 L208 73 Q190 103 180 108Z'],
        ['collar-east','翻领 · 右领尖','M208 75 L236 32 L256 68 L238 105Z'],
        ['collar-stitch-w','翻领 · 左领滚边','M159 62 L164 68 L181 104 L205 75 L208 77 L180 111 L160 72Z'],
        ['collar-stitch-e','翻领 · 右领滚边','M210 78 L237 102 L254 66 L258 68 L238 108 L209 81Z'],
        ['neck','颈部 · 皮肤','M176 0 H240 L235 42 L208 76 L180 45Z'],
        ['neck-light','颈部 · 侧光','M199 71 C211 45 209 58 235 40 L209 76Z'],
        ['neck-rim','颈部 · 轮廓','M174 0 H242 V45 L209 76 L176 46Z',(r,g,b)=>r<156&&g<115&&b<128],
        ['v-neck-w','背心 · 左侧 V 领','M135 75 L155 68 Q163 148 208 204 L208 234 Q144 168 135 92Z'],
        ['v-neck-e','背心 · 右侧 V 领','M208 204 Q253 148 260 69 L279 74 Q278 139 208 234Z'],
        ['v-neck-seam','背心 · V 领车线','M151 70 L156 68 Q162 143 208 203 Q250 147 259 68 L263 69 Q248 156 208 209 Q164 157 151 70Z',dark],
        ['hem-rib','腰口 · 螺纹','M61 425 Q205 455 345 425 L356 483 Q210 505 53 478Z'],
        ['hem-shadow','腰口 · 压线','M58 422 Q208 452 345 422 L348 429 Q203 457 57 427Z'],
        ['skirt-center','格裙 · 中央褶','M47 462 Q187 490 355 464 L368 518 H35Z'],
        ['skirt-west','格裙 · 左褶','M39 462 L146 480 L146 518 H31Z'],
        ['skirt-east','格裙 · 右褶','M260 481 L356 462 L365 518 H260Z'],
        ['skirt-seam','格裙 · 腰带','M50 462 Q203 495 353 464 L357 477 Q194 507 47 476Z', (r,g,b)=>r<52]
      ]);
      for(const side of [-1,1]){
        const west=side<0,key=west?'arm_right':'arm_left';
        const arm=make(key,west?'左袖':'右袖');
        const rows=west?[
          ['shoulder','袖山','M0 66 H124 V188 Q90 170 63 208 H0Z'],
          ['elbow','肘部','M8 288 L96 238 L97 315 L22 352Z'],
          ['elbow-edge','肘褶','M33 342 Q76 303 87 304 C70 315 64 327 35 351Z'],
          ['forearm','下臂','M20 349 L92 308 L66 419 L10 444Z'],
          ['wrist','腕部褶皱','M6 445 L69 403 L53 489 L42 506 L3 498Z'],
          ['cuff','袖口','M0 491 Q20 503 54 500 L51 518 H0Z'],
          ['fold','内侧阴影','M54 167 L104 152 L94 267 L39 331Z',(r,g,b)=>r<220],
          ['shine','外侧亮面','M42 245 L76 197 Q84 222 70 250 L48 308 L36 338Z',(r,g,b)=>r>246&&b>248],
          ['edge','外轮廓','M0 84 L90 84 L99 162 L30 355 L20 438 L4 518 H0Z',(r,g,b)=>r<153]
        ]:[
          ['shoulder','袖山','M300 64 H371 V199 L301 184Z'],
          ['elbow','肘部','M312 264 L366 256 L380 330 L329 361Z'],
          ['elbow-edge','肘褶','M321 280 Q347 314 378 326 L362 330 L326 307Z'],
          ['forearm','下臂','M314 304 L387 329 L405 447 L337 416Z'],
          ['wrist','腕部褶皱','M330 411 L406 437 V489 L350 505Z'],
          ['cuff','袖口','M352 500 Q386 505 406 489 L406 518 H354Z'],
          ['fold','内侧阴影','M316 277 L342 300 L365 438 L342 445Z',(r,g,b)=>r<222],
          ['shine','外侧亮面','M373 331 L399 362 L396 448 L371 408Z',(r,g,b)=>r>248],
          ['badge','风纪臂章','M289 195 L355 183 L377 260 Q339 283 296 280Z'],
          ['badge-fold','臂章 · 侧褶','M353 185 L375 260 L360 264 L342 207Z'],
          ['badge-piping','臂章 · 下沿','M298 274 Q344 270 374 254 L377 263 Q341 281 299 281Z'],
          ['badge-hook','臂章 · 金属扣','M314 180 H343 V208 L326 200 L322 197Z',(r,g,b)=>b>r-20&&g<206],
          ['badge-letter','臂章 · 字样','M323 213 L345 202 L361 246 L321 257Z',(r,g,b)=>r>145&&g>85],
          ['badge-light','臂章 · 受光边','M312 189 L357 183 L350 198 L315 205Z',(r,g,b)=>r>168&&g<122]
        ];
        cutSheet(arm,materialSheets.get(key),[key+'-base',(west?'左':'右')+'袖 · 主布'],
          rows.map(([k,label,...args])=>[key+'-'+k,(west?'左袖 · ':'右袖 · ')+label,...args]));
      }
    }

    function buildHair(){
      const base=[245.4,25.8,278,274];
      buildCrownSections(base);
      buildRearLayers();
      for(const part of fringeLocks){
        const [x,y,w,h]=part.box;
        const item=createGroup('lock-'+part.key,'front hair',part.label,[base[0]+x,base[1]+y,w,h]);
        separateFringeLight(part,item);
      }
      buildFringeShadow(base);
      buildFineHair();
    }

    function buildTail(){
      buildSpiral();
      const owner='cherry_ornament';
      for(const [i,x,y,p] of [[0,452,255,'M467 260 Q469 289 454 309 L464 304 Q475 278 471 257Z'],
                                [1,468,253,'M472 256 Q476 285 471 301 L477 296 Q481 277 475 256Z']]){
        const id='bow-'+i,title=i?'樱桃 · 后飘带':'樱桃 · 前飘带';
        const group=createGroup(id,owner,title,[x,y,26,58],4,12);
        for(const edge of [false,true])addDrawing(group,id+(edge?'-edge':'-silk'),title+(edge?'外沿':'绸面'),g=>{
          g.translate(-x,-y);
          if(edge){
            g.lineWidth=.88;g.strokeStyle='#5b535e';g.stroke(new Path2D(p));
          }else{
            g.fillStyle=stops(g.createLinearGradient(477,255,468,311),[
              [0,'#76626d'],[.55,'#e3dbe2'],[1,'#faf8f4']]);
            g.fill(new Path2D(p));
          }
        });
      }
      for(const [i,x,y,rx,ry] of [[0,459,268,15.1,15.5],[1,477.1,251.4,15.5,16.4]]){
        const id='bead-'+i,title=i?'上樱桃':'下樱桃';
        const group=createGroup(id,owner,title,[x-19,y-19,38,38]);
        const draw=(key,label,fn)=>addDrawing(group,id+'-'+key,title+' · '+label,g=>{
          g.translate(19,19);g.rotate(-.37);g.scale(rx/16,ry/16);fn(g);
        });
        draw('body','玻璃珠',g=>{
          g.fillStyle=stops(g.createRadialGradient(4,-7,0,0,0,16),[
            [0,'#e45061'],[.26,'#b5273f'],[.63,'#900e27'],[.82,'#ac1934'],[.95,'#da6573'],[1,'#963046']]);
          g.beginPath();g.arc(0,0,16,0,Math.PI*2);g.fill();
        });
        draw('edge','镶边',g=>{
          g.strokeStyle='#4f1527';g.lineWidth=1.24;g.beginPath();g.arc(0,0,16,0,Math.PI*2);g.stroke();
        });
        draw('reflex','弧面反光',g=>{
          g.strokeStyle='rgba(255,214,215,.74)';g.lineWidth=1.35;
          g.beginPath();g.arc(0,0,12.4,.34,1.09);g.stroke();
        });
        const spec=createGroup(id+'-spec',owner,title+' · 高光',[x-14,y-14,28,28]);
        addDrawing(spec,id+'-specular',title+' · 高光',g=>{
          g.translate(14,14);g.rotate(-.37);g.scale(rx/16,ry/16);g.fillStyle='#fff0eb';
          g.beginPath();g.ellipse(4.5,-7.4,3.1,1.8,.94,0,2*Math.PI);g.fill();
          g.beginPath();g.ellipse(.12,-8.2,.78,.56,0,0,Math.PI*2);g.fill();
        });
      }
    }

    function buildFace(){
      // Twenty face controls fan out into separately visible planes.
      // The open-eye PSD uses the same curves as the animated eyelids.
      // The hidden temple and nasal bridge are filled continuously. The
      // ear rotates behind the cheek and the nose sits above it, so neither
      // leaves a punched-out patch when the head turns.
      const base=[289.8,58.2,190,227];
      for(const side of [-1,1]){
        const west=side<0,id=west?'ear-west':'ear-east',label=west?'右耳':'左耳';
        const ear=createGroup(id,'face',label,[west?290:443.6,188.5,36,54],10,14);
        addDrawing(ear,id,label,g=>{
          if(!west){g.translate(36,0);g.scale(-1,1);}
          const helix=new Path2D('M21.2 8 C11.9 .57 3.7 2.36 1.9 14.52 C.67 23.64 3.65 30.83 9.38 36.75 '+
            'C12 39.6 18.28 46.45 23.12 49.1 Q31.05 52.78 34.54 42.2 L32.46 16.79Z');
          g.fillStyle=stops(g.createLinearGradient(4,12,26,41),[
            [0,'#fff4ee'],[.2,'#ffe7dc'],[.53,'#f9d7cb'],[.76,'#f4c5be'],[1,'#fce4de']]);
          g.fill(helix);
          g.strokeStyle='#773f3e';g.lineWidth=.94;g.stroke(helix);
          g.fillStyle=stops(g.createLinearGradient(6,7,19,38),[
            [0,'#cb8f88'],[.27,'#e9aca3'],[.69,'#e79b94'],[1,'#f9d3ca']]);
          g.fill(new Path2D('M6.26 24.47 C2.62 9.2 12.8 3.96 19.56 13.39 '+
            'C14.52 12.46 9.32 15.19 10 19.17 Q11.1 22.39 21.8 18.1 L28 34.2 '+
            'C19.64 36.1 12.22 33.25 10.63 26.09 Q17.27 28.29 18.46 21 Q8.65 24.39 7.7 16.89Z'));
          g.fillStyle='#fff1e9';g.fill(new Path2D('M4.78 24 C1.95 15 5.11 6.27 11.48 5.92 Q3.46 9.03 4.78 24Z '+
            'M12.5 37.09 Q20.7 45.13 28.77 44.76 Q23.67 49.38 12.5 37.09Z'));
          g.strokeStyle='#bd716d';g.lineWidth=.5;
          g.stroke(new Path2D('M6.7 17 C7.68 8.16 14.22 9.38 18.44 12.83 M18.7 18.91 Q10.92 22.09 13.2 29.23'));
        });
      }
      const skin=createGroup('skin-face','face','脸部底色',base,72,52);
      const edge='M12.21 132.18 C20.91 157.52 31.08 187.64 44.09 199.6 C52.97 207.75 72.42 217.33 88.83 224.75 '+
        'Q95.13 227.21 101.39 224.78 C117.61 217.23 136.66 208.44 145.98 199.59 Q163.4 181.72 177.83 132.29';
      const skinMask=new Path2D(edge+' Q191 82 190 0 H0 Q1 95 12.21 132.18Z');
      addDrawing(skin,'face-skin','脸部底色',g=>{
        g.clip(skinMask);
        g.drawImage(loadedImgs.face,0,0,190,227);
        // Rebuild the area under the original ear, jaw ink and nose.
        // Hiding the independent line must leave clean skin underneath.
        g.fillStyle=stops(g.createLinearGradient(0,132,0,225),[
          [0,'#fff4ef'],[.59,'#fff4ef'],[.93,'#fcf3ee']]);
        g.fill(new Path2D(edge+'Z'));
        for(const x of [46,144]){
          const blush=g.createRadialGradient(x,167,2,x,167,31);
          blush.addColorStop(0,'#fcc1ab22');blush.addColorStop(1,'#fdc3ad00');
          g.fillStyle=blush;g.fillRect(x-34,135,68,65);
        }
      });
      // All three use the identical UV grid. Width is controlled by the
      // pitch-dependent exposure of the underside, never by stretching ink.
      const rim=createGroup('jaw-stroke','face','下颌线',base,72,52);
      addDrawing(rim,'jaw-line','下颌描边',g=>{
        g.lineJoin='round';g.lineCap='round';
        g.lineWidth=.84;
        g.strokeStyle=stops(g.createLinearGradient(0,137,0,225),[
          [0,'#8a5857'],[.46,'#724441'],[1,'#67403e']]);
        g.stroke(new Path2D(edge));
      });
      const plane=createGroup('jaw-plane','face','下巴底面',base,72,52);
      addDrawing(plane,'jaw-under','下巴底面阴影',g=>{
        g.clip(skinMask);
        g.fillStyle=stops(g.createLinearGradient(0,185,0,227),[
          [0,'#f4b8a300'],[.45,'#f2b59d00'],[.68,'#eeaf9923'],[.92,'#e9ad973b'],[1,'#d6988849']]);
        g.fill(new Path2D('M31.4 177.3 Q45 203.5 87.51 209.2 Q95.2 210.5 104.1 208.83 '+
          'Q146.49 201.51 158.6 177.3 L155.5 213 L103 230 L81 231 L40 210Z'));
      });
      // Unmix the supplied nose patch. The bridge and tip have different
      // centres of rotation and no motion leaves a second dot on the face.
      const bridge=partCanvas(14*DENSITY,20*DENSITY);
      const noseInk=partCanvas(bridge.width,bridge.height);
      const ng=bridge.getContext('2d',{willReadFrequently:true});
      ng.drawImage(loadedImgs.face,-88*DENSITY,-161*DENSITY,190*DENSITY,227*DENSITY);
      const shade=ng.getImageData(0,0,bridge.width,bridge.height),a=shade.data;
      const tip=ng.createImageData(shade.width,shade.height);
      for(let i=0;i<a.length;i+=4){
        const v=Math.floor(i/4/bridge.width)/DENSITY;
        const point=v>=11.35;
        const opacity=arClamp((243-a[i+1])/(point?128:26),0,1);
        const target=point?tip.data:a;
        if(opacity>0){
          for(let k=0;k<3;k++){
            const tone=[253,244,239][k];
            target[i+k]=tone+(a[i+k]-tone)/opacity;
          }
        }
        target[i+3]=opacity*255;
        if(point)a[i+3]=0;
      }
      ng.putImageData(shade,0,0);
      noseInk.getContext('2d',{willReadFrequently:true}).putImageData(tip,0,0);
      const nasal=(id,label)=>createGroup(id,'face',label,[377.8,219.2,14,20],6,10);
      registerPart(nasal('nose-ridge','鼻梁阴影'),'nose-bridge','鼻梁阴影',bridge);
      registerPart(nasal('nose','鼻点'),'nose','鼻点',noseInk);
      addDrawing(nasal('nose-under','鼻底阴影'),'nose-under','鼻底阴影',g=>{
        const shadow=stops(g.createRadialGradient(6.8,14.5,.4,6.8,14.3,4.6),[
          [0,'#aa615757'],[.6,'#bd797231'],[1,'#dca79900']]);
        g.fillStyle=shadow;
        g.fill(new Path2D('M2.2 13.1 Q6.7 14.99 11.77 13.28 Q7.9 17.19 6.6 16.41 Q4.35 15.86 2.2 13.1Z'));
      });
      addDrawing(nasal('nose-spec','鼻尖高光'),'nose-glint','鼻尖高光',g=>{
        g.fillStyle=stops(g.createRadialGradient(7.35,10.36,.52,7.38,10.29,2.14),[
          [0,'#fffdf4ec'],[.46,'#fffefda7'],[1,'#fff9f000']]);
        g.fillRect(4,7,7,6);
      });
      const before=state.p;
      const flags=state.layerVisible;
      const oldIris=phys.irisScale;
      try{
        state.p={...before,...expressionParams(FACE.neutral),ParamMouthForm:.65,
          ParamMouthOpenY:.48,ParamCheek:.38};
        phys.irisScale=1;
        const draw=(key,label,rect,paint,owner=key)=>{
          const group=createGroup('paint-'+key,owner,label,rect);
          group.procedural=true;
          addDrawing(group,key,label,g=>{
            g.translate(-rect[0],-rect[1]);
            paint(g);
          },{dynamic:true});
        };
        for(const side of ['r','l']){
          const isWest=side==='r',label=isWest?'左':'右';
          const [x,y]=MANIFEST.eyes[side].center;
          const iris='irides-'+side;
          const eye=createGroup('iris-'+side,iris,label+'虹膜',[x+2.85*(isWest?1:-1)-16,y-16,32,32]);
          const source=loadedImgs[iris];
          // Preserve both original painted glints. Repair the iris beneath
          // them with a short interpolation before applying the new gaze.
          const size=32*DENSITY,plate=partCanvas(size,size),gloss=partCanvas(size,size);
          const g=plate.getContext('2d',{willReadFrequently:true});
          g.drawImage(source,0,0,size,size);
          const base=g.getImageData(0,0,size,size),light=g.createImageData(size,size);
          for(const [x0,x1,lo,hi] of [[58,81,17,35],[91,120,36,61],[17,40,93,113]]){
            for(let v=lo;v<=hi;v++)for(let u=x0+1;u<x1;u++){
              const q=(v*size+u)*4;
              const a=(v*size+x0)*4,b=(v*size+x1)*4;
              const value=base.data[q];
              if(value<(lo>90?239:lo>34?149:145) || base.data[q+3]<240)continue;
              for(let k=0;k<3;k++){
                const toned=mix(base.data[a+k],base.data[b+k],(u-x0)/(x1-x0));
                light.data[q+k]=base.data[q+k];
                base.data[q+k]=toned;
              }
              light.data[q+3]=base.data[q+3];
            }
          }
          // Reconstruct the iris behind the pupil from adjacent fibres.
          // Feather its edge outside the dark ring, so rotation cannot
          // uncover a second pupil or a rectangular patch of empty colour.
          const pupil=partCanvas(size,size),patch=g.createImageData(size,size);
          const ink=base.data.slice(),cx=isWest?67.36:60.79;
          for(let v=0;v<size;v++){
            const y=(v-63.94)/23.46;
            if(Math.abs(y)>1.1)continue;
            const start=cx+(isWest?-.5:.5)*y;
            const span=18.18*Math.sqrt(1.21-y*y);
            const left=4*(v*size+Math.floor(start-span)),right=4*(v*size+Math.ceil(start+span));
            for(let u=Math.floor(start-span);u<=Math.ceil(start+span);u++){
              const j=4*(v*size+u),d=Math.hypot((u-start)/18.18,y);
              const alpha=1-arSmoothstep((d-.956)/.14);
              if(!alpha)continue;
              const t=.5+.5*(u-start)/span;
              for(let k=0;k<3;k++){
                const fill=mix(ink[left+k],ink[right+k],t);
                patch.data[j+k]=ink[j+k];
                base.data[j+k]=mix(ink[j+k],fill,alpha);
              }
              patch.data[j+3]=alpha*ink[j+3];
            }
          }
          pupil.getContext('2d',{willReadFrequently:true}).putImageData(patch,0,0);
          g.putImageData(base,0,0);
          gloss.getContext('2d',{willReadFrequently:true}).putImageData(light,0,0);
          registerPart(eye,iris,label+'虹膜',plate);
          const core=createGroup('pupil-'+side,'face',label+'瞳孔',eye.rect);
          registerPart(core,'pupil-'+side,label+'瞳孔',pupil);
          const high=createGroup('glint-'+side,iris,label+'眼高光',eye.rect);
          registerPart(high,'catchlight-'+side,label+'眼高光',gloss);
        }
        for(const side of ['r','l']){
          const west=side==='r',label=west?'画面左':'画面右';
          const [x,y]=MANIFEST.eyes[side].center;
          const cheek=west?'blush-west':'blush-east';
          state.layerVisible={face:true,'blush-west':west,'blush-east':!west};
          draw(cheek,label+'腮红',[x-45,200,90,58],g=>drawComplexion(g,0,0,0,0,0,0),'face');
          for(const [id,word] of [['eyewhite-','眼白'],['lid-shade-','眼睑阴影'],['lid-fold-','双眼皮'],
              ['lower-lash-','下睫毛'],['eyelash-','上睫毛']]){
            const key=id+side;
            state.layerVisible={[key]:true};
            draw(key,label+word,[x-38,y-33,76,62],g=>drawAnimatedEyes(g,1,1,0,0,0,1,1,0,0,0,0,1,1,0,0));
          }
          const brow='eyebrow-'+side;
          state.layerVisible={[brow]:true};
          draw(brow,label+'眉毛',[x-35,146,70,40],g=>drawBrows(g,0,0,0,0,1,1,0,0,false));
        }
        const oral=[['mouth-inside','口腔'],['mouth-tongue','舌面'],['mouth-teeth','上齿'],['mouth-lips','唇线'],
          ['lip-glint','下唇高光']];
        for(const [key,label] of oral){
          state.layerVisible={mouth:true,...Object.fromEntries(oral.map(([id])=>[id,id===key]))};
          draw(key,label,[364,235,42,37],g=>drawAnimatedMouth(g,.48,.65,0,0),'mouth');
        }
      }finally{
        state.p=before;
        state.layerVisible=flags;
        phys.irisScale=oldIris;
      }
    }

    function prepareDetails(){
      prepareWardrobe();
      prepareFringe();
      buildJewellery();
      buildFace();
      buildTail();
      buildHair();
      buildUniform();
      for(const key of MANIFEST.overrides){
        const image=loadedImgs['override/'+key];
        if(!image)continue;
        const p=parts.get(key);
        if(!p || p.dynamic || p.width!==image.width || p.height!==image.height)
          throw Error('PSD override no longer matches the rig: '+key);
        partSheets.set(key,image);
        groups.get(p.group).dirty=true;
      }
    }
