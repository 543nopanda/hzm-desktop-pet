    // One lattice per layer. Shared vertices and a single rest UV map keep
    // adjacent triangles watertight even during fast changes of direction.
    class Surface {
      constructor(rect, cols, rows, uv, flow) {
        this.cols = cols;
        this.rows = rows;
        this.source = new Float32Array((cols+1)*(rows+1)*2);
        this.vertices = new Float32Array((cols+1)*(rows+1)*6);
        this.indices = new Uint16Array(cols*rows*6);
        let n = 0, q = 0;
        for (let j=0; j<=rows; j++) {
          for (let i=0; i<=cols; i++, n++) {
            // A rest-space flow redistributes BOTH paint coordinates and
            // vertices. Moving UVs alone would slide the line art.
            const [x,y] = flow ? flow(i/cols,j/rows) : [i/cols,j/rows];
            this.source[n*2] = rect[0] + x*rect[2];
            this.source[n*2+1] = rect[1] + y*rect[3];
            this.vertices[n*6+2] = uv[0] + x*uv[2];
            this.vertices[n*6+3] = uv[1] + y*uv[3];
            if (j === rows || i === cols) continue;
            const k = n + cols + 1;
            this.indices[q++] = n; this.indices[q++] = n+1; this.indices[q++] = k;
            this.indices[q++] = n+1; this.indices[q++] = k+1; this.indices[q++] = k;
          }
        }
        // Follow the shorter rest-space diagonal as a lock bends. Decide
        // once for the entire animation. Re-cutting in screen space would
        // swap the two triangles during a turn and flash a new crease.
        if(flow?.strand){
          const src=this.source,ix=this.indices;
          for(let i=0;i<ix.length;i+=6){
            const a=ix[i],b=a+1,c=a+cols+1,d=c+1;
            // The stations of a guide share y, so only dx differs.
            const ad=Math.abs(src[2*d]-src[2*a]),bc=Math.abs(src[2*c]-src[2*b]);
            if(ad>=bc)continue;
            ix[i+2]=d;ix[i+3]=a;
          }
        }
      }

      // Raster cuts often occupy only a small corner of their UV plate.
      // Keep the original grid and every painted vertex. Derive a second
      // index list from nonempty 8px tiles, padded for the filter footprint.
      // Rebuild it only after a material changes, never from a moving pose.
      bindCoverage(img){
        this.material=img;
        if(this.indices.length<540||!img.getContext)return;
        const w=img.width,h=img.height,n=Math.ceil(w/8),m=Math.ceil(h/8);
        const data=img.getContext('2d').getImageData(0,0,w,h).data;
        const tiles=new Uint8Array(n*m);
        for(let y=0;y<h;y++){
          const row=(y>>3)*n;
          let pixel=(y*w)*4+3;
          for(let x=0;x<w;x++,pixel+=4)if(data[pixel])tiles[row+(x>>3)]=1;
        }
        const v=this.vertices,ix=this.indices;
        const selected=[],needed=new Uint8Array(v.length/6);
        const pad=10;
        for(let i=0;i<ix.length;i+=6){
          // Every cell starts at A. Recover all four corners regardless
          // of which diagonal connects the two triangles.
          const a=6*ix[i],b=a+6,c=a+6*(this.cols+1),d=c+6;
          const l=Math.max(0,Math.floor((Math.min(v[a+2],v[b+2],v[c+2],v[d+2])*w-pad)/8));
          const r=Math.min(n-1,Math.floor((Math.max(v[a+2],v[b+2],v[c+2],v[d+2])*w+pad)/8));
          const t=Math.max(0,Math.floor((Math.min(v[a+3],v[b+3],v[c+3],v[d+3])*h-pad)/8));
          const bottom=Math.min(m-1,Math.floor((Math.max(v[a+3],v[b+3],v[c+3],v[d+3])*h+pad)/8));
          let live=false;
          for(let j=t;j<=bottom&&!live;j++)for(let k=l;k<=r;k++){
            if(tiles[j*n+k]){live=true;break;}
          }
          if(!live)continue;
          for(let k=i;k<i+6;k++){
            selected.push(ix[k]);
            needed[ix[k]]=1;
          }
        }
        // A dense plate is faster on the straight-through projection path.
        this.drawIndices=this.indices;
        this.live=null;
        if(selected.length<.93*ix.length){
          this.drawIndices=Uint16Array.from(selected);
          const live=[];
          for(let i=0;i<needed.length;i++)if(needed[i])live.push(i);
          this.live=Uint16Array.from(live);
        }
      }

      project(map,shadow,complete=false) {
        const v = this.vertices, s = this.source;
        const cast=shadow?.project;
        if(cast&&!this.shade){
          this.shade={cols:this.cols,rows:this.rows,indices:this.indices,
            vertices:new Float32Array(v)};
        }
        const shade=cast&&this.shade.vertices;
        const live=complete?null:this.live;
        const length=live?live.length:s.length/2;
        for (let index=0;index<length;index++) {
          const j=live?live[index]:index,n=j*2,i=j*6;
          const pt = map(s[n],s[n+1]);
          v[i] = pt[0]; v[i+1] = pt[1];
          v[i+4] = pt[2] ?? 1;
          v[i+5] = pt[3] ?? 1;
          if(shade){
            const p=cast(pt[0],pt[1]);
            shade[i]=p[0];shade[i+1]=p[1];
            shade[i+4]=v[i+4];shade[i+5]=v[i+5];
          }
        }
      }

      // Signed area ratio against the neutral lattice, not an appearance score.
      audit() {
        let min = Infinity, max = 0, failed = 0;
        const v = this.vertices, s = this.source, ix = this.drawIndices||this.indices;
        for (let i=0; i<ix.length; i+=3) {
          const a = ix[i]*6, b = ix[i+1]*6, c = ix[i+2]*6;
          const det = (v[b]-v[a])*(v[c+1]-v[a+1]) - (v[c]-v[a])*(v[b+1]-v[a+1]);
          const k = a/3, l = b/3, m = c/3;
          const area = (s[l]-s[k])*(s[m+1]-s[k+1]) - (s[m]-s[k])*(s[l+1]-s[k+1]);
          const ratio = det/area;
          if (!Number.isFinite(ratio) || ratio <= .002) failed++;
          min = Math.min(min, ratio);
          max = Math.max(max, ratio);
        }
        return {min,max,failed,triangles:ix.length/3};
      }
    }

    // Colour the original UV mesh in the material, before projection.
    // Using the plate alpha clips every line to its own lock. WebGL and
    // Canvas draw the same vertices, in the same order, as the live pose.
    function bobSection(key,view) {
      if(view==='dome')return key==='nape'?'rear':'';
      if(view==='fringe'||view==='locks'){
        if(key.startsWith('brow-')||key.startsWith('fringe-thread-'))return 'hook';
        if(key==='fringe-center')return 'rear';
        return key==='fringe-left'||key==='fringe-right'?'side':'';
      }
      if(key.startsWith('temple-wing-'))return 'hook';
      if(key==='front hair'||/^(ridge|temple-tip|temple-return)-(west|east)$/.test(key))return 'side';
      if(/^(nape($|-)|rear-(west|east|mint|gather)$)/.test(key))return 'rear';
      if(/^(wisp|bob|hem|side-tip|temple)-(west|east)$/.test(key))return 'side';
      return '';
    }

    function bobGridPlate(mesh,img,section,rect) {
      // A crown repaint replaces the ink in all the bound cut canvases.
      // The back groups change less often, on individual layer edits.
      const stamp=img.revision??capRevision;
      let plate=mesh.bobGrid;
      if(plate&&plate.ink===img&&plate.stamp===stamp)return plate.canvas;
      const w=img.width,h=img.height;
      const canvas=plate?.canvas||partCanvas(w,h);
      if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;}
      const g=canvas.getContext('2d');
      g.globalCompositeOperation='copy';g.drawImage(img,0,0);
      g.globalCompositeOperation='source-atop';
      const tint=section==='rear'?'#1565b0':section==='side'?'#00684d':'#ad450b';
      g.fillStyle=tint+(section==='hook'?'4a':'18');g.fillRect(0,0,w,h);
      const {vertices:v,cols,rows}=mesh;
      const point=(i,j)=>{
        const k=(j*(cols+1)+i)*6;
        const x=v[k+2]*w,y=v[k+3]*h;
        if(i===0||j===0)g.moveTo(x,y);
        else g.lineTo(x,y);
      };
      g.lineWidth=(section==='hook'?.64:.52)*w/rect[2];
      g.strokeStyle=tint+(section==='rear'?'b6':'d9');
      g.lineJoin='round';g.beginPath();
      for(let j=1;j<rows;j++)for(let i=0;i<=cols;i++)point(i,j);
      for(let i=1;i<cols;i++)for(let j=0;j<=rows;j++)point(i,j);
      g.stroke();
      mesh.bobGrid={canvas,stamp,ink:img};
      return canvas;
    }

    class SkinRenderer {
      constructor(canvas, canvasOnly) {
        this.canvas = canvas;
        this.cache = new Map();
        // Bit 7 marks hair actually painted in this frame. Lower bits
        // still distinguish the skin, jewellery and individual highlights.
        this.hairContact=true;
        this.gl = !canvasOnly && canvas.getContext('webgl2', {
          alpha:true, premultipliedAlpha:true, antialias:false, depth:false, stencil:true,
          preserveDrawingBuffer:false, powerPreference:'high-performance'
        });
        if (this.gl) {
          this.initGL();
          canvas.addEventListener('webglcontextlost', event => event.preventDefault());
          canvas.addEventListener('webglcontextrestored', () => this.initGL());
        } else {
          this.g = canvas.getContext('2d');
          this.hairShade=partCanvas(1,1).getContext('2d');
          this.receivers=partCanvas(1,1).getContext('2d');
          this.hairPlate=partCanvas(1,1).getContext('2d');
        }
        state.backend = this.gl ? 'WebGL 2' : 'Canvas 2D';
      }

      initGL() {
        const gl = this.gl;
        this.images = new WeakMap();
        this.buffers = new WeakMap();
        this.program = gl.createProgram();
        const vertexSource = [
          '#version 300 es',
          'layout(location=0) in vec2 point;',
          'layout(location=1) in vec2 uv;',
          'layout(location=2) in vec2 factors;',
          'uniform vec4 view;',
          'uniform vec2 shift;',
          'out vec2 tex;', 'out vec2 material;',
          'void main(){',
          ' gl_Position=vec4((point+shift)*view.xy+view.zw,0.,1.);',
          ' tex=uv; material=factors;',
          '}'
        ].join('\n');
        const fragmentSource = [
          '#version 300 es','precision highp float;',
          'uniform highp sampler2D art;', 'uniform vec4 ink;',
          'uniform bool hairAA;',
          'uniform sampler2D domeArt;',
          'uniform vec4 domeUV;',
          'uniform vec2 falloff;',
          'in vec2 tex;', 'in vec2 material;', 'out vec4 pixel;',
          // Integrate a pixel in the projected UV basis. Sample the
          // premultiplied ink at the centres of the sixteen subpixels.
          // Mip gradients describe a single cell, not the whole pixel.
          'vec4 sampleHair(){',
          ' vec2 u=dFdx(tex)*.25, v=dFdy(tex)*.25;',
          ' vec4 sum=vec4(0.);',
          ' for(int j=0;j<4;j++){',
          '   vec2 row=tex+(float(j)-1.5)*v;',
          '   sum+=textureGrad(art,row-1.5*u,u,v)+textureGrad(art,row-.5*u,u,v);',
          '   sum+=textureGrad(art,row+.5*u,u,v)+textureGrad(art,row+1.5*u,u,v);',
          ' }',
          ' return sum*.0625;',
          '}',
          'void main(){',
          ' vec4 t=hairAA?sampleHair():texture(art,tex);',
          ' if(t.a * material.y < (hairAA ? .00196 : .006)) discard;',
          ' vec3 paint=t.rgb * material.x;',
          ' if(domeUV.z>0.){',
          '   vec2 uv=tex-domeUV.xy;',
          // Bend the painted crease toward the short lock, never the
          // silhouette. At either edge the offset and slope are zero.
          '   if(domeUV.w!=0.){',
          '     vec2 p=uv*vec2(254.,266.)+vec2(-127.,25.);',
          '     float a=smoothstep(-110.,-84.,p.x)*(1.-smoothstep(-75.,-41.,p.x));',
          '     float b=smoothstep(81.,193.,p.y)*(1.-smoothstep(213.,261.,p.y));',
          '     uv.x-=domeUV.w*a*b/254.;',
          '   }',
          '   vec4 detail=texture(domeArt,uv);',
          '   paint+=domeUV.z*(detail.rgb*t.a-detail.a*paint);',
          ' }',
          ' if(ink.a>0.) paint=ink.rgb*t.a;',
          ' float cover=falloff.y>0. ? smoothstep(falloff.x,falloff.y,tex.y) : 1.;',
          ' pixel=vec4(paint,t.a)*material.y*(ink.a>0. ? ink.a * cover : 1.);',
          '}'
        ].join('\n');
        for (const [type, source] of [[gl.VERTEX_SHADER,vertexSource], [gl.FRAGMENT_SHADER,fragmentSource]]) {
          const shader = gl.createShader(type);
          gl.shaderSource(shader,source);
          gl.compileShader(shader);
          if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader));
          gl.attachShader(this.program,shader);
          gl.deleteShader(shader);
        }
        gl.linkProgram(this.program);
        if (!gl.getProgramParameter(this.program,gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(this.program));
        gl.useProgram(this.program);
        this.uniform = {};
        for (const u of ['view','shift','ink','hairAA','falloff','domeArt','domeUV']) this.uniform[u] = gl.getUniformLocation(this.program,u);
        gl.activeTexture(gl.TEXTURE0);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
        gl.enable(gl.STENCIL_TEST);
        gl.stencilOp(gl.KEEP,gl.KEEP,gl.REPLACE);
      }

      begin(scale, x, y, bobView='') {
        this.bobView=bobView;
        const {width, height} = this.canvas;
        this.camera = {scale,x,y};
        this.drawn = [];
        this.uploaded=new Set();
        if (this.gl) {
          const gl = this.gl;
          gl.viewport(0,0,width,height);
          gl.stencilMask(255);
          gl.clearColor(0,0,0,0);
          gl.clear(gl.COLOR_BUFFER_BIT | gl.STENCIL_BUFFER_BIT);
          gl.uniform4f(this.uniform.view,2*scale/width,-2*scale/height,2*x/width-1,1-2*y/height);
        } else {
          const g = this.g;
          this.faceClip=null;
          this.beadClip=[];
          const receiver=this.receivers;
          if(receiver.canvas.width!==width||receiver.canvas.height!==height){
            receiver.canvas.width=width;receiver.canvas.height=height;
          }
          receiver.resetTransform();receiver.clearRect(0,0,width,height);
          receiver.setTransform(scale,0,0,scale,x,y);
          g.resetTransform();
          g.clearRect(0,0,width,height);
          g.setTransform(scale,0,0,scale,x,y);
          g.imageSmoothingEnabled = true;
          g.imageSmoothingQuality = 'high';
        }
      }

      surface(key, img, rect, cols, rows, map, options = {}) {
        const section=this.bobView&&bobSection(key,this.bobView);
        if(this.bobView&&!section)return;
        let mesh = this.cache.get(key);
        if (!mesh) {
          // A three-column reduction can put a narrow fibre entirely
          // between two columns. Use its measured compact rail count.
          const [n,m]=this.gl?[cols,rows]:options.compact??
            [Math.max(1,Math.round(cols*.40)),Math.max(1,Math.round(rows*.40))];
          mesh = new Surface(rect,n,m,options.uv || [0,0,1,1],options.flow);
          this.cache.set(key,mesh);
        }
        // Grid lines use source-atop. Reuse the identical coverage and
        // index buffer of the original material between all review modes.
        const source=img;
        const grid=this.bobView==='grid'||this.bobView==='fringe'||this.bobView==='dome';
        const stamp=section?source.revision??capRevision:undefined;
        if(grid){
          const before=mesh.bobGrid;
          img=bobGridPlate(mesh,img,section,rect);
          if(this.gl&&before&&before!==mesh.bobGrid){
            const tex=this.images.get(before.canvas);
            if(tex){this.gl.deleteTexture(tex);this.images.delete(before.canvas);}
          }
        }
        const refresh=this.gl&&!options.dynamic&&this.sparse!==false&&
          (mesh.material!==source||(!grid&&!this.images.has(source))||
            (section&&mesh.reviewStamp!==stamp));
        if(refresh){
          mesh.bindCoverage(source);
          mesh.reviewStamp=stamp;
        }
        // A paused inspector can expose the entire plate. Keep unused
        // points in that pose when a layer is switched back on.
        const full=refresh||state.showMesh||this.sparse===false||state.routine?.paused;
        mesh.project(map,options.shadow,full);
        this.drawn.push(key);
        if (this.gl) this.gpu(mesh,img,options);
        else {
          if(options.dome)img=softwareDome(options.dome,rect,img,options.domeDetail);
          else if(options.domeDetail)img=softwareFold(img,options.domeDetail);
          if(options.shadow?.[3]===2 && this.faceClip)this.softwareShadow(options.shadow.project?mesh.shade:mesh,img,options);
          if(this.hairContact&&options.contact)this.softwareShadow(mesh,img,options,options.contact);
          if(options.clip===8)this.softwareTempleColour(mesh,img);
          else if(options.aa&&this.camera.scale<3.5&&!options.blend){
            this.softwareHair(mesh,img,options);
          }else{
            this.software(mesh,img,options);
            if(options.receiver)this.software(mesh,img,options,this.receivers);
          }
        }
      }

      gpu(mesh,img,options) {
        const gl = this.gl;
        if (gl.isContextLost()) return;
        const indices=this.sparse===false?mesh.indices:(mesh.drawIndices||mesh.indices);
        let vao = this.buffers.get(mesh);
        if (!vao) {
          vao = {array:gl.createVertexArray(), data:gl.createBuffer(), indices:gl.createBuffer()};
          this.buffers.set(mesh,vao);
          gl.bindVertexArray(vao.array);
          gl.bindBuffer(gl.ARRAY_BUFFER, vao.data);
          gl.bufferData(gl.ARRAY_BUFFER,mesh.vertices.byteLength,gl.DYNAMIC_DRAW);
          gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,vao.indices);
          gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,indices,gl.STATIC_DRAW);
          vao.active=indices;
          for (let i=0; i<3; i++) {
            gl.enableVertexAttribArray(i);
            gl.vertexAttribPointer(i,2,gl.FLOAT,false,24,i*8);
          }
        } else {
          gl.bindVertexArray(vao.array);
          gl.bindBuffer(gl.ARRAY_BUFFER,vao.data);
        }
        if(vao.active!==indices){
          gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,indices,gl.STATIC_DRAW);
          vao.active=indices;
        }
        const cast=options.shadow?.project;
        gl.bufferSubData(gl.ARRAY_BUFFER,0,cast?mesh.shade.vertices:mesh.vertices);
        const texture = this.images.get(img);
        const mipmap=!options.dynamic||options.mipmaps;
        if (!texture) {
          const tex = gl.createTexture();
          gl.bindTexture(gl.TEXTURE_2D,tex);
          this.images.set(img,tex);
          gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
          gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
          gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
          gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER, mipmap ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
          gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,img);
          if (mipmap) gl.generateMipmap(gl.TEXTURE_2D);
        } else {
          gl.bindTexture(gl.TEXTURE_2D,texture);
          if (options.dynamic&&!this.uploaded.has(img)) {
            gl.texSubImage2D(gl.TEXTURE_2D,0,0,0,gl.RGBA,gl.UNSIGNED_BYTE,img);
            if (mipmap) gl.generateMipmap(gl.TEXTURE_2D);
          }
        }
        if(options.dynamic)this.uploaded.add(img);
        if(options.domeDetail){
          // A second, premultiplied material follows the exact same UV
          // and sample footprint. Its alpha can tint ink only, never
          // erase texture or accumulate coverage at the cut edges.
          const {atlas,gain,dx,dy}=options.domeDetail;
          gl.activeTexture(gl.TEXTURE1);
          let shade=this.images.get(atlas);
          if(!shade){
            shade=gl.createTexture();
            this.images.set(atlas,shade);
            gl.bindTexture(gl.TEXTURE_2D,shade);
            gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
            gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
            gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
            gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
            gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,atlas);
            gl.generateMipmap(gl.TEXTURE_2D);
          }else gl.bindTexture(gl.TEXTURE_2D,shade);
          gl.uniform1i(this.uniform.domeArt,1);
          gl.uniform4f(this.uniform.domeUV,dx*DENSITY/atlas.width,dy*DENSITY/atlas.height,
            gain,options.domeDetail.shift||0);
          gl.activeTexture(gl.TEXTURE0);
        }
        gl.uniform1i(this.uniform.hairAA,options.aa?1:0);
        if (options.shadow) {
          const [dx,dy,alpha,stencil] = options.shadow;
          gl.stencilFunc(gl.EQUAL,stencil,255);
          gl.stencilMask(0);
          gl.uniform2f(this.uniform.shift,cast?0:dx,cast?0:dy);
          gl.uniform4f(this.uniform.ink,.30,.16,.22,alpha);
          if(stencil===2)gl.blendFuncSeparate(gl.DST_COLOR,gl.ONE_MINUS_SRC_ALPHA,gl.ZERO,gl.ONE);
          gl.drawElements(gl.TRIANGLES,indices.length,gl.UNSIGNED_SHORT,0);
          if(stencil===2)gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
          if(cast)gl.bufferSubData(gl.ARRAY_BUFFER,0,mesh.vertices);
        }
        // Cast onto material laid down by earlier locks only. Stencil
        // intersection does the moving occlusion test per fragment.
        // The falloff removes the shadow where the roots are bonded.
        if(this.hairContact&&options.contact){
          const {dx,dy,alpha,start,end}=options.contact;
          gl.stencilFunc(gl.EQUAL,128,128);gl.stencilMask(0);
          gl.blendFuncSeparate(gl.DST_COLOR,gl.ONE_MINUS_SRC_ALPHA,gl.ZERO,gl.ONE);
          gl.uniform2f(this.uniform.falloff,start,end);
          for(const [reach,weight] of [[.53,.46],[1,.39],[1.33,.15]]){
            gl.uniform2f(this.uniform.shift,dx*reach,dy*reach);
            gl.uniform4f(this.uniform.ink,.31,.24,.36,alpha*weight);
            gl.drawElements(gl.TRIANGLES,indices.length,gl.UNSIGNED_SHORT,0);
          }
          gl.uniform2f(this.uniform.falloff,0,0);
          gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
        }
        gl.uniform4f(this.uniform.ink,0,0,0,0);
        gl.uniform2f(this.uniform.shift,0,0);
        const mark=options.receiver?128:0;
        gl.stencilMask(options.mask||mark?255:0);
        gl.stencilFunc(options.exclude?gl.NOTEQUAL:options.clip?gl.EQUAL:gl.ALWAYS,
          (options.exclude||options.clip||options.mask||0)|mark,127);
        if(options.blend==='multiply')gl.blendFuncSeparate(gl.DST_COLOR,gl.ONE_MINUS_SRC_ALPHA,gl.ZERO,gl.ONE);
        if(options.blend==='screen')gl.blendFuncSeparate(gl.ONE,gl.ONE_MINUS_SRC_COLOR,gl.ZERO,gl.ONE);
        gl.drawElements(gl.TRIANGLES,indices.length,gl.UNSIGNED_SHORT,0);
        if(options.domeDetail)gl.uniform4f(this.uniform.domeUV,0,0,0,0);
        if(options.blend)gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
      }

      // The mint lining is drawn immediately after the two temples and
      // before the fringe. Only the east temple can intersect its footprint.
      softwareTempleColour(mesh,img){
        const {scale,x,y}=this.camera;
        const buf=this.hairShade,mask=this.receivers.canvas;
        const v=mesh.vertices;
        let left=mask.width,top=mask.height,right=0,bottom=0;
        for(let i=0;i<v.length;i+=6){
          const px=v[i]*scale+x,py=v[i+1]*scale+y;
          left=Math.min(left,px);right=Math.max(right,px);
          top=Math.min(top,py);bottom=Math.max(bottom,py);
        }
        left=Math.max(0,Math.floor(left)-1);top=Math.max(0,Math.floor(top)-1);
        const w=Math.min(mask.width,Math.ceil(right)+1)-left;
        const h=Math.min(mask.height,Math.ceil(bottom)+1)-top;
        if(w<=0||h<=0)return;
        if(buf.canvas.width<w)buf.canvas.width=w;
        if(buf.canvas.height<h)buf.canvas.height=h;
        buf.save();buf.resetTransform();buf.clearRect(0,0,w,h);
        buf.setTransform(scale,0,0,scale,x-left,y-top);
        this.software(mesh,img,{},buf);
        buf.resetTransform();buf.globalCompositeOperation='destination-in';
        buf.drawImage(mask,left,top,w,h,0,0,w,h);buf.restore();
        this.g.save();this.g.resetTransform();
        this.g.drawImage(buf.canvas,0,0,w,h,left,top,w,h);this.g.restore();
      }

      // Accumulate the projected silhouette at full opacity before adding
      // the penumbra. The shared edges of padded canvas triangles must
      // never double the strength of a translucent hair shadow.
      softwareShadow(mesh,img,options,contact=null) {
        const dx=contact?contact.dx:options.shadow.project?0:options.shadow[0];
        const dy=contact?contact.dy:options.shadow.project?0:options.shadow[1];
        const opacity=contact?contact.alpha:options.shadow[2];
        const {scale,x,y}=this.camera;
        let left=this.canvas.width,top=this.canvas.height,right=0,bottom=0;
        const v=mesh.vertices;
        for(let i=0;i<v.length;i+=6){
          const px=(v[i]+dx)*scale+x,py=(v[i+1]+dy)*scale+y;
          left=Math.min(left,px);right=Math.max(right,px);
          top=Math.min(top,py);bottom=Math.max(bottom,py);
        }
        left=Math.max(0,Math.floor(left)-1);top=Math.max(0,Math.floor(top)-1);
        const w=Math.min(this.canvas.width,Math.ceil(right)+1)-left;
        const h=Math.min(this.canvas.height,Math.ceil(bottom)+1)-top;
        if(w<=0||h<=0)return;
        const buf=this.hairShade,sheet=buf.canvas;
        if(sheet.width<w)sheet.width=Math.ceil(w/64)*64;
        if(sheet.height<h)sheet.height=Math.ceil(h/64)*64;
        buf.resetTransform();
        buf.clearRect(0,0,w,h);
        buf.save();
        buf.setTransform(scale,0,0,scale,x-left+scale*dx,y-top+scale*dy);
        this.software(mesh,img,{},buf);
        buf.restore();
        buf.save();
        if(contact){
          // The mask contains only previously drawn hair, never the
          // eyes or cheek underneath. Fade out above the local hinge.
          buf.globalCompositeOperation='destination-in';
          buf.drawImage(this.receivers.canvas,left,top,w,h,0,0,w,h);
          const fade=buf.createLinearGradient(0,0,0,h);
          fade.addColorStop(contact.start,'#0000');fade.addColorStop(contact.end,'#000');
          buf.fillStyle=fade;buf.fillRect(0,0,w,h);
        }else{
          buf.globalCompositeOperation='destination-out';
          buf.drawImage(this.receivers.canvas,left,top,w,h,0,0,w,h);
        }
        buf.globalCompositeOperation='source-in';
        buf.fillStyle=contact?'#4f3d5c':'#4d2938';buf.fillRect(0,0,w,h);
        buf.restore();
        const g=this.g;
        g.save();
        if(!contact)g.clip(this.faceClip);
        g.resetTransform();
        g.globalAlpha=opacity;
        g.globalCompositeOperation='multiply';
        g.drawImage(sheet,0,0,w,h,left,top,w,h);
        g.restore();
      }

      // Work in the exact pixel rectangle of one lock. Resolve the
      // premultiplied plate once, after the triangles share their edges.
      // Reuse this same silhouette for the fringe contact mask.
      softwareHair(mesh,img,options){
        const {scale,x,y}=this.camera;
        const v=mesh.vertices;
        let left=this.canvas.width,top=this.canvas.height,right=0,bottom=0;
        for(let i=0;i<v.length;i+=6){
          const px=v[i]*scale+x,py=v[i+1]*scale+y;
          left=Math.min(left,px);right=Math.max(right,px);
          top=Math.min(top,py);bottom=Math.max(bottom,py);
        }
        left=Math.max(0,Math.floor(left)-2);top=Math.max(0,Math.floor(top)-2);
        const w=Math.min(this.canvas.width,Math.ceil(right)+2)-left;
        const h=Math.min(this.canvas.height,Math.ceil(bottom)+2)-top;
        if(w<=0||h<=0)return;
        // Exact 2× bilinear resolve also works on GPU-backed 2D canvases.
        const n=2;
        const buf=this.hairPlate,sheet=buf.canvas;
        if(sheet.width<w*n)sheet.width=Math.ceil(w*n/64)*64;
        if(sheet.height<h*n)sheet.height=Math.ceil(h*n/64)*64;
        buf.resetTransform();
        buf.clearRect(0,0,w*n,h*n);
        buf.setTransform(n*scale,0,0,n*scale,n*(x-left),n*(y-top));
        this.software(mesh,img,options,buf,n*scale);
        const resolve=g=>{
          g.save();g.resetTransform();
          g.imageSmoothingEnabled=true;
          g.imageSmoothingQuality='low';
          g.drawImage(sheet,0,0,w*n,h*n,left,top,w,h);
          g.restore();
        };
        resolve(this.g);
        if(options.receiver)resolve(this.receivers);
      }

      // Canvas fallback for machines without a WebGL 2 context.
      software(mesh,img,options,g=this.g,scale=this.camera.scale) {
        const v = mesh.vertices, ix = mesh.indices;
        const w = img.width, h = img.height;
        g.save();
        if (options.clip===2 && this.faceClip) g.clip(this.faceClip);
        if(options.exclude===4)for(const path of this.beadClip)g.clip(path,'evenodd');
        // A single affine quad is exact. Painting it as two padded
        // triangles doubles the opacity where they meet on a soft shadow.
        if(mesh.cols===1 && mesh.rows===1 && !options.uv){
          if(options.clip===1||options.blend==='multiply')g.globalCompositeOperation='source-atop';
          g.globalAlpha=v[5]*(options.opacity??1);
          g.transform((v[6]-v[0])/w,(v[7]-v[1])/w,(v[12]-v[0])/h,(v[13]-v[1])/h,v[0],v[1]);
          g.drawImage(img,0,0);
          g.restore();
          return;
        }
        for (let n=0; n<ix.length; n+=3) {
          const i=ix[n]*6, j=ix[n+1]*6, k=ix[n+2]*6;
          const x0=v[i], y0=v[i+1], x1=v[j], y1=v[j+1], x2=v[k], y2=v[k+1];
          const u0=v[i+2]*w, yTex=v[i+3]*h;
          const du=(v[j+2]-v[i+2])*w, dv=(v[j+3]-v[i+3])*h;
          const eu=(v[k+2]-v[i+2])*w, ev=(v[k+3]-v[i+3])*h;
          const det=du*ev-dv*eu;
          const a=((x1-x0)*ev-(x2-x0)*dv)/det, b=((y1-y0)*ev-(y2-y0)*dv)/det;
          const c=(du*(x2-x0)-eu*(x1-x0))/det, d=(du*(y2-y0)-eu*(y1-y0))/det;
          const left=Math.max(0,Math.floor(u0+Math.min(0,du,eu))-2);
          const top=Math.max(0,Math.floor(yTex+Math.min(0,dv,ev))-2);
          const width=Math.min(w,Math.ceil(u0+Math.max(0,du,eu))+2)-left;
          const height=Math.min(h,Math.ceil(yTex+Math.max(0,dv,ev))+2)-top;
          if (width<=0 || height<=0) continue;
          let cx,cy,r,s,t;
          if(options.mask===2){
            // The opaque face occludes the rear dome. Expanding around
            // its incenter gives all three edges the same half-pixel
            // overlap even when yaw compresses the far-side triangles.
            const d0=Math.hypot(x2-x1,y2-y1),d1=Math.hypot(x2-x0,y2-y0);
            const d2=Math.hypot(x0-x1,y0-y1),perimeter=d0+d1+d2;
            const twiceArea=Math.abs((x2-x0)*(y1-y0)-(y2-y0)*(x1-x0));
            if(twiceArea<1e-8)continue;
            cx=(d0*x0+d1*x1+d2*x2)/perimeter;
            cy=(d0*y0+d1*y1+d2*y2)/perimeter;
            r=s=t=1+Math.min(.55,.58*perimeter/(twiceArea*scale));
          }else{
            cx=(x0+x1+x2)/3;cy=(y0+y1+y2)/3;
            const pad=(x,y)=>1+.79/(scale*Math.max(1,Math.hypot(x-cx,y-cy)));
            r=pad(x0,y0);s=pad(x1,y1);t=pad(x2,y2);
          }
          g.save();
          g.globalAlpha = (v[i+5]+v[j+5]+v[k+5])/3*(options.opacity??1);
          g.beginPath();
          g.moveTo(cx+(x0-cx)*r,cy+(y0-cy)*r);
          g.lineTo(cx+(x1-cx)*s,cy+(y1-cy)*s);
          g.lineTo(cx+(x2-cx)*t,cy+(y2-cy)*t);
          g.closePath();
          g.clip();
          g.transform(a,b,c,d,x0-a*u0-c*yTex,y0-b*u0-d*yTex);
          g.drawImage(img,left,top,width,height,left,top,width,height);
          g.restore();
        }
        g.restore();
      }

      audit() {
        return Object.fromEntries(this.drawn.map(key => [key,this.cache.get(key).audit()]));
      }
    }

    let renderer = null;
    function getRenderer(canvas) {
      if (!renderer) {
        const fallback = new URLSearchParams(location.search).get('renderer') === 'canvas';
        renderer = new SkinRenderer(canvas,fallback);
      }
      return renderer;
    }
