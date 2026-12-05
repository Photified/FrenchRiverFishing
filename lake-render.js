"use strict";

window.RiverGraphics = (() => {
  const TAU = Math.PI * 2;
  const BED = -3.62;
  const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
  const mix = (a, b, t) => a + (b - a) * t;
  const wave = Array.from({length: 4096}, (_, n) => Math.sin(n / 4096 * TAU));
  const sine = radians => wave[(radians * (4096 / TAU)) & 4095];
  const wrap = angle => ((angle % TAU) + TAU) % TAU;

  function seeded(seed) {
    return () => {
      seed = (1664525 * seed + 1013904223) >>> 0;
      return seed / 4294967296;
    };
  }

  function coverAt(area, cell, spots) {
    const seed=Array.from(cell).reduce((hash,char)=>Math.imul(hash,31)+char.charCodeAt(0),7919);
    const rand=seeded(seed);
    const types={
      cottage:["mound","rock","timber"], channel:["rock","mound","rock"],
      lilies:["weeds","timber","weeds"], cove:["timber","weeds","mound"],
      narrows:["rock","timber","rock"]
    }[area] ?? ["rock","weeds","mound"];
    return spots.flatMap((spot,lane)=>[
      {x:spot.x+.55+(rand()-.5)*2.6,z:spot.z+1+(rand()-.5)*3,type:types[lane],lane},
      {x:spot.x+(rand()-.5)*4.2,z:spot.z-5.1+rand()*2.4,type:types[(lane+1)%3],lane},
      {x:spot.x+(rand()-.5)*5.2,z:spot.z-9.8+rand()*2.8,type:lane===1?"mound":types[(lane+2)%3],lane}
    ]).map((site,id)=>{
      const size=.82+rand()*.40;
      return {...site,id,r:size*({rock:1.06,weeds:1.16,mound:2.16,timber:1.63}[site.type]),
        h:size*({rock:.73,weeds:1.12,mound:.60,timber:.43}[site.type]), angle:(rand()-.5)*Math.PI};
    });
  }

  function coverDistance(site,x,z) {
    let dx=x-site.x,dz=z-site.z;
    if(site.type==="timber") {
      const ux=Math.cos(site.angle),uz=Math.sin(site.angle);
      const along=clamp(dx*ux+dz*uz,-site.r,site.r);
      dx-=along*ux;dz-=along*uz;
    }
    return Math.hypot(dx,dz);
  }

  function camera(eye, pitch, width, height, bed=BED) {
    const sp=Math.sin(pitch), cp=Math.cos(pitch), focal=height*.98;
    const cx=width*.5, cy=height*.45;
    function project(point) {
      const dx=point[0]-eye[0], dy=point[1]-eye[1], dz=point[2]-eye[2];
      const distance=dz*cp-dy*sp;
      if(distance<.25) return null;
      const scale=focal/distance;
      return [cx+dx*scale,cy-(dy*cp+dz*sp)*scale,distance,scale];
    }
    return {eye,pitch,sp,cp,focal,width,height,cx,cy,project,bed};
  }

  function compile(gl,type,source) {
    const shader=gl.createShader(type);
    gl.shaderSource(shader,source);
    gl.compileShader(shader);
    if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader));
    return shader;
  }

  function program(gl,vertex,fragment) {
    const res=gl.createProgram();
    const vs=compile(gl,gl.VERTEX_SHADER,vertex), fs=compile(gl,gl.FRAGMENT_SHADER,fragment);
    gl.attachShader(res,vs);gl.attachShader(res,fs);gl.linkProgram(res);
    gl.deleteShader(vs);gl.deleteShader(fs);
    if(!gl.getProgramParameter(res,gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(res));
    gl.useProgram(res);
    return res;
  }

  function texture(gl, picture) {
    const work=document.createElement("canvas");
    work.width=work.height=512;
    work.getContext("2d").drawImage(picture,0,0,512,512);
    const tex=gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D,tex);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,work);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
    gl.generateMipmap(gl.TEXTURE_2D);
    return tex;
  }

  function canvasTexture(picture) {
    const tile=document.createElement("canvas");
    tile.width=tile.height=256;
    const context=tile.getContext("2d",{willReadFrequently:true});
    context.drawImage(picture,0,0,256,256);
    return context.getImageData(0,0,256,256).data;
  }

  function makeContext(canvas) {
    return canvas.getContext("webgl",{
      alpha:true, antialias:true, depth:true, premultipliedAlpha:false,
      preserveDrawingBuffer:true, powerPreference:"high-performance"
    });
  }

  const waterVertex=`
    attribute vec2 aPoint;
    varying vec2 vUV;
    void main(){
      vUV=aPoint*0.5+0.5;
      gl_Position=vec4(aPoint,0.0,1.0);
    }`;
  const waterFragment=`
    precision mediump float;
    varying vec2 vUV;
    uniform vec3 uEye;
    uniform vec2 uPitch;
    uniform vec3 uWindow;
    uniform sampler2D uGravel;
    uniform float uTime;
    uniform float uSurface;
    uniform float uHorizon;
    uniform float uPan;
    uniform float uBed;
    void main(){
      float h=1.0-vUV.y;
      if(uSurface>0.5){
        float below=h-uHorizon;
        if(below<=0.0) {gl_FragColor=vec4(0.0);return;}
        float depth=clamp(below/(1.0-uHorizon),0.0,1.0);
        float range=1.0/max(0.045,below);
        vec2 p=vec2((vUV.x-0.5)*range*uWindow.x*8.1+uPan*11.0,range*12.0);
        float ridges=sin(p.y*1.7+p.x*1.2+uTime*3.4+sin(p.x*2.4-uTime*1.55)*0.86)
          +sin(p.y*2.6-p.x*1.43+uTime*2.35)*0.57
          +cos(p.x*2.73+p.y*0.69-uTime*1.08)*0.29;
        float wake=smoothstep(.92,1.07,ridges)*.36+smoothstep(1.34,1.48,ridges)*.29;
        float dim=pow(max(0.0,-ridges*0.60),3.0);
        float sun=exp(-abs(vUV.x-0.66)*6.5);
        float strength=smoothstep(0.012,0.26,depth);
        vec3 reflective=mix(vec3(.35,.57,.64),vec3(.90,.96,.84),sun*.59);
        vec3 shade=mix(vec3(.05,.13,.15),reflective,clamp(wake*1.8,0.0,1.0));
        gl_FragColor=vec4(shade,(wake*(.59+sun*.28)+dim*.25)*strength);
        return;
      }
      float ySlope=(uWindow.z-h)*uWindow.y;
      float dy=-uPitch.x+ySlope*uPitch.y;
      float dz=uPitch.y+ySlope*uPitch.x;
      float dx=(vUV.x-.5)*uWindow.x;
      float ground=(uBed-uEye.y)/min(dy,-.001);
      float surface=-uEye.y/max(dy,.001);
      float d=dy<0.0?ground:surface;
      vec2 p=vec2(uEye.x,uEye.z)+vec2(dx,dz)*min(d,45.0);
      float sweep=sin(p.x*2.46+sin(p.y*2.14-uTime*.82)*1.3+uTime*.87);
      float crossing=sin(p.y*3.20+sin(p.x*1.93+uTime*.76)*1.6-uTime*1.06);
      float caustic=smoothstep(.78,.88,abs(sweep*crossing))*.57;
      vec3 haze=mix(vec3(.075,.245,.250),vec3(.15,.393,.358),1.0-h);
      if(dy<0.0){
        vec2 uv=p*.47;
        vec3 gravel=texture2D(uGravel,uv).rgb;
        float grain=floor(dot(gravel,vec3(.30,.55,.15))*10.0)/10.0;
        vec3 bed=mix(vec3(.15,.27,.20),vec3(.57,.65,.38),grain);
        float lightField=.77+.16*sin(p.x*.39+p.y*.22)+.13*sin(p.y*.89+p.x*.48);
        vec3 lit=bed*vec3(.73,.91,.70)*lightField+caustic*vec3(.36,.43,.26);
        lit=mix(lit,lit*vec3(.79,.94,1.03),smoothstep(3.0,15.0,d));
        haze=mix(lit,haze,smoothstep(1.2,25.0,d));
      }else{
        float ripples=sin(p.x*5.0+p.y*3.6+uTime*2.8+sin(p.y*2.5-uTime)*.8);
        float glints=smoothstep(.89,.95,ripples)*.50;
        vec3 glow=vec3(.19,.46,.37)+caustic*.45+glints*vec3(.17,.24,.19);
        haze=mix(glow,haze,smoothstep(.25,17.0,d));
      }
      float shaft=pow(max(0.0,cos((vUV.x+0.26*h)*14.5+sin(uTime*.62+h)*.2)),12.0);
      haze+=shaft*vec3(.045,.063,.045)*(1.0-h)*clamp(1.1-vUV.x,0.0,1.0);
      gl_FragColor=vec4(haze,1.0);
    }`;

  class Water {
    constructor(gravel) {
      this.canvas=document.createElement("canvas");
      this.soft=document.createElement("canvas");
      this.softContext=this.soft.getContext("2d");
      this.gravel=canvasTexture(gravel);
      const gl=makeContext(this.canvas);
      if(!gl) return;
      try {
        this.gl=gl;
        this.p=program(gl,waterVertex,waterFragment);
        const quad=gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER,quad);
        gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),gl.STATIC_DRAW);
        const point=gl.getAttribLocation(this.p,"aPoint");
        gl.enableVertexAttribArray(point);
        gl.vertexAttribPointer(point,2,gl.FLOAT,false,0,0);
        this.tex=texture(gl,gravel);
        this.u=Object.fromEntries(["uEye","uPitch","uWindow","uGravel","uTime","uSurface","uHorizon","uPan","uBed"]
          .map(name=>[name,gl.getUniformLocation(this.p,name)]));
        this.canvas.addEventListener("webglcontextlost",e=>{e.preventDefault();this.gl=null;});
      } catch { this.gl=null; }
    }

    draw(g,c,time,surface,horizon,pan) {
      const {width:w,height:h}=c;
      if(this.gl) {
        const gl=this.gl,u=this.u;
        const dpr=Math.min(devicePixelRatio || 1,1.35,Math.sqrt(1150000/(w*h)));
        const width=Math.max(1,Math.round(w*dpr)), height=Math.max(1,Math.round(h*dpr));
        if(this.canvas.width!==width || this.canvas.height!==height) {
          this.canvas.width=width; this.canvas.height=height;
        }
        gl.viewport(0,0,width,height);
        gl.useProgram(this.p);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D,this.tex);
        gl.uniform1i(u.uGravel,0);
        gl.uniform3fv(u.uEye,c.eye);
        gl.uniform2f(u.uPitch,c.sp,c.cp);
        gl.uniform3f(u.uWindow,w/c.focal,h/c.focal,c.cy/h);
        gl.uniform1f(u.uTime,time%1000);
        gl.uniform1f(u.uSurface,Number(surface));
        gl.uniform1f(u.uHorizon,horizon);
        gl.uniform1f(u.uPan,pan);
        gl.uniform1f(u.uBed,c.bed);
        gl.drawArrays(gl.TRIANGLES,0,3);
        g.drawImage(this.canvas,0,0,w,h);
      } else {
        this.drawSoft(g,c,time,surface,horizon,pan);
      }
    }

    drawSoft(g,c,time,surface,horizon,pan) {
      const {width:w,height:h,eye,cp,sp,focal,cy}=c;
      const cap=surface?112000:165000;
      const ratio=Math.min(1,Math.sqrt(cap/(w*h)));
      const width=Math.max(1,Math.round(w*ratio)),height=Math.max(1,Math.round(h*ratio));
      if(!this.pixels || this.soft.width!==width || this.soft.height!==height) {
        this.soft.width=width;this.soft.height=height;
        this.pixels=this.softContext.createImageData(width,height);
      }
      const out=this.pixels.data,gravel=this.gravel;
      const step=(w/width)/focal, left=-w/(2*focal);
      const [eyeX,eyeY,eyeZ]=eye;
      for(let y=0;y<height;y++) {
        const hf=y/height;
        const fv=(cy-hf*h)/focal,dy=-sp+fv*cp,dz=cp+fv*sp;
        const from=y*width*4;
        if(surface) {
          const below=hf-horizon;
          if(below<=0) {out.fill(0,from,from+width*4);continue;}
          const taper=clamp((below-.018)*7,0,1);
          const range=1/Math.max(.047,below);
          const zz=range*12.0;
          const dx=range*w/focal*8.1/width;
          let xx=pan*11-dx*width*.5;
          for(let x=0,i=from;x<width;x++,i+=4,xx+=dx) {
            const ridges=sine(zz*1.7+xx*1.2+time*3.4+sine(xx*2.4-time*1.55)*.86)+
              sine(zz*2.6-xx*1.43+time*2.35)*.57+sine(xx*2.73+zz*.69-time*1.08+1.57)*.29;
            const hi=Math.max(0,(ridges-.27)*.64),lo=Math.max(0,-ridges*.57);
            const light=hi*hi*hi,dim=lo*lo*lo;
            const a=Math.min(1,light*2.3);
            out[i]=15+a*130;out[i+1]=32+a*160;out[i+2]=41+a*165;
            out[i+3]=(light*.83+dim*.32)*taper*255;
          }
          continue;
        }
        const bed=dy<0;
        const dist=bed?(c.bed-eyeY)/Math.min(dy,-.001):-eyeY/Math.max(dy,.001);
        const travel=Math.min(45,dist);
        const fade=bed?clamp((dist-1.8)/22,0,1):clamp((dist-.4)/16,0,1);
        const zz=eyeZ+travel*dz, xStep=step*travel, row=(Math.floor(zz*120)&255)<<8;
        let xx=eyeX+left*travel;
        const hazeR=38-hf*16,hazeG=99-hf*28,hazeB=88-hf*21;
        const sineZ=sine(zz*2.14-time*.82)*1.3+time*.87;
        for(let x=0,i=from;x<width;x++,i+=4,xx+=xStep) {
          const sweep=sine(xx*2.46+sineZ);
          const cross=sine(zz*3.20+sine(xx*1.93+time*.76)*1.6-time*1.06);
          const level=sweep*sweep*cross*cross;
          const light=clamp((level-.63)*4,0,1)*.38;
          let r,g,b;
          if(bed) {
            const at=(row+(Math.floor(xx*120)&255))<<2;
            const field=.90+.12*sine(xx*.44+zz*.34)+.07*sine(zz*.89+xx*.48);
            r=gravel[at]*.73*field+light*81;
            g=gravel[at+1]*.91*field+light*105;
            b=gravel[at+2]*.70*field+light*58;
          } else {
            const rip=sine(xx*4.64+zz*3.66+time*2.8);
            const high=Math.max(0,rip);
            const gloss=clamp((high-.81)*7,0,1)*.57;
            r=47+gloss*50+light*72;
            g=110+gloss*67+light*80;
            b=93+gloss*52+light*70;
          }
          out[i]=mix(r,hazeR,fade);out[i+1]=mix(g,hazeG,fade);out[i+2]=mix(b,hazeB,fade);out[i+3]=255;
        }
      }
      this.softContext.putImageData(this.pixels,0,0);
      g.drawImage(this.soft,0,0,w,h);
    }
  }

  const fishVertex=`
    attribute vec3 aPosition;
    attribute vec3 aNormal;
    attribute vec2 aUV;
    attribute float aFin;
    varying vec2 vUV;
    varying vec3 vNormal;
    uniform float uYaw;
    uniform float uPitch;
    uniform float uTime;
    uniform float uPower;
    uniform float uBite;
    vec3 rotate(vec3 p){
      float cy=cos(uYaw),sy=sin(uYaw),cp=cos(uPitch),sp=sin(uPitch);
      vec3 y=vec3(p.x*cy+p.z*sy,p.y,-p.x*sy+p.z*cy);
      return vec3(y.x,y.y*cp-y.z*sp,y.y*sp+y.z*cp);
    }
    void main(){
      vec3 p=aPosition;
      float tail=smoothstep(-.22,.50,p.x);
      float flutter=sin(uTime-p.x*2.7)*tail*tail*(.08+uPower*.19);
      p.z+=flutter;
      p.y-=uBite*(1.0-smoothstep(-.58,-.25,p.x))*(1.0-smoothstep(-.09,.012,p.y))*.039;
      vec3 c=rotate(p);
      vUV=aUV;
      vNormal=rotate(aNormal);
      gl_Position=vec4(c.x*1.42,c.y*2.27,c.z*.69,1.0+c.z*.13);
    }`;
  const fishFragment=`
    precision mediump float;
    varying vec2 vUV;
    varying vec3 vNormal;
    uniform sampler2D uSkin;
    void main(){
      vec4 skin=texture2D(uSkin,vUV);
      if(skin.a<.10) discard;
      vec3 n=normalize(vNormal);
      float light=max(0.0,dot(n,normalize(vec3(.30,.71,-.69))));
      float band=.53+step(.26,light)*.25+step(.60,light)*.34;
      float value=dot(skin.rgb,vec3(.22,.68,.10));
      float tone=floor(value*11.0+.48)/11.0;
      vec3 color=(vec3(tone)+(skin.rgb-value)*1.48)*vec3(1.07,1.17,.97)*band;
      color+=step(.87,light)*vec3(.12,.14,.081);
      float rim=1.0-smoothstep(.11,.26,abs(n.z));
      color=mix(color,vec3(.072,.137,.112),rim*.83);
      gl_FragColor=vec4(color,skin.a);
    }`;

  class Fish {
    constructor(skin,atlas,model=window.RiverFishModel) {
      this.model=model;
      this.atlas=atlas;
      this.frameWidth=atlas.width/10;
      this.frameHeight=atlas.height/36;
      this.canvas=document.createElement("canvas");
      this.canvas.width=336;
      this.canvas.height=210;
      const gl=makeContext(this.canvas);
      if(!gl) return;
      try {
        this.gl=gl;
        this.p=program(gl,fishVertex,fishFragment);
        const vertices=gl.createBuffer(), indices=gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER,vertices);
        gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(model.vertices),gl.STATIC_DRAW);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,indices);
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,new Uint16Array(model.indices),gl.STATIC_DRAW);
        for(const [name,size,offset] of [["aPosition",3,0],["aNormal",3,12],["aUV",2,24],["aFin",1,32]]) {
          const attr=gl.getAttribLocation(this.p,name);
          if(attr<0) continue;
          gl.enableVertexAttribArray(attr);
          gl.vertexAttribPointer(attr,size,gl.FLOAT,false,36,offset);
        }
        this.tex=texture(gl,skin);
        this.u=Object.fromEntries(["uYaw","uPitch","uTime","uPower","uBite","uSkin"].map(name=>[name,gl.getUniformLocation(this.p,name)]));
        this.count=model.indices.length;
        this.canvas.addEventListener("webglcontextlost",event=>{event.preventDefault();this.gl=null;});
      } catch { this.gl=null; }
    }

    view(angle,pitch) {
      if(this.gl) return {yaw:wrap(angle),pitch};
      const heading=Math.round(wrap(angle)*40/TAU)%40;
      const level=clamp(Math.round(pitch/.43)+1,0,2);
      return {yaw:heading*TAU/40,pitch:(level-1)*.43,frame:level*40+heading};
    }

    mouth(x,y,length,view,roll) {
      const model=this.model;
      const [nose,lip]=model.lip??[-.613,-.050];
      const depth=-nose*Math.sin(view.yaw);
      const upright=lip*Math.cos(view.pitch)-depth*Math.sin(view.pitch);
      const z=lip*Math.sin(view.pitch)+depth*Math.cos(view.pitch);
      const scale=length/(1+z*(this.gl?.13:.10));
      const dx=nose*Math.cos(view.yaw)*scale*(this.gl?.71:.685);
      const dy=-upright*scale*(this.gl?1.135*model.height/model.width:.685);
      const c=Math.cos(roll),s=Math.sin(roll);
      return [x+dx*c-dy*s,y+dx*s+dy*c];
    }

    draw(g,x,y,length,view,roll,stroke,power,bite=0) {
      const model=this.model;
      const height=length*model.height/model.width;
      g.save();
      g.translate(x,y);
      g.rotate(roll);
      if(this.gl) {
        const gl=this.gl,u=this.u;
        gl.viewport(0,0,this.canvas.width,this.canvas.height);
        gl.clearColor(0,0,0,0);
        gl.enable(gl.DEPTH_TEST);
        gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
        gl.useProgram(this.p);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D,this.tex);
        gl.uniform1i(u.uSkin,0);
        gl.uniform1f(u.uYaw,view.yaw);
        gl.uniform1f(u.uPitch,view.pitch);
        gl.uniform1f(u.uTime,stroke);
        gl.uniform1f(u.uPower,power);
        gl.uniform1f(u.uBite,bite);
        gl.drawElements(gl.TRIANGLES,this.count,gl.UNSIGNED_SHORT,0);
        g.drawImage(this.canvas,-length*.5,-height*.5,length,height);
      } else {
        const beat=Math.sin(stroke-1.2);
        const strokeFrame=beat<-.39?0:beat>.39?2:1;
        const frame=view.frame+strokeFrame*120;
        const sw=this.frameWidth,sh=this.frameHeight;
        const sx=(frame%10)*sw,sy=Math.floor(frame/10)*sh;
        g.drawImage(this.atlas,sx,sy,sw,sh,-length*.5,-height*.5,length,height);
      }
      g.restore();
    }
  }

  function shape(g,points,fill) {
    g.beginPath();
    g.moveTo(points[0][0],points[0][1]);
    for(const p of points.slice(1)) g.lineTo(p[0],p[1]);
    g.closePath();g.fillStyle=fill;g.fill();
  }

  class Props {
    constructor() {
      this.coverCache=new WeakMap();
      this.rocks=[];
      this.grass=[];
      this.piles=[];
      const rand=seeded(8654201);
      for(let i=0;i<112;i++) {
        const x=-20+rand()*40,z=1+rand()*35;
        const wide=.16+rand()*.57, high=wide*(.33+rand()*.55);
        this.rocks.push(this.rock(x,z,wide,high,rand));
      }
      for(const [side,start] of [[-7.5,5],[1.4,7],[10.7,5]]) {
        for(let i=0;i<11;i++) {
          const z=start+i*1.4,x=side+(rand()-.5)*4.7;
          const wide=.24+rand()*.92;
          if(i%3===0) this.rocks.push(this.rock(x,z,wide,wide*(.38+rand()*.27),rand));
          this.grass.push([x,z,.38+rand()*1.08,rand()*TAU,.46+rand()*.29]);
          this.grass.push([x+.53,z+.68,.34+rand()*.84,rand()*TAU,.50+rand()*.29]);
          if(i%3===0) this.grass.push([x-1.02,z+.38,.58+rand()*.80,rand()*TAU,.54+rand()*.33]);
        }
      }
      for(let z=5.8;z<18;z+=2.05) for(const x of [11.8,13.5]) this.piles.push([x,z]);
      this.particles=Array.from({length:128},()=>[-22+rand()*44,-.22-rand()*3.12,rand()*43,rand(),rand()]);
    }

    rock(x,z,r,h,rng,mound=false) {
      const ring=[];
      const top=[x+r*.22,BED+h,z-r*.07];
      const base=[];
      for(let i=0;i<7;i++) {
        const a=i*TAU/7+rng()*.25, grain=.74+rng()*.41;
        const tx=Math.cos(a)*r*grain,tz=Math.sin(a)*r*(.51+rng()*.42);
        base.push([x+tx*.91,BED+.013,z+tz*.91]);
        ring.push([x+tx,BED+h*(.37+rng()*.38),z+tz]);
      }
      const triangles=[];
      for(let i=0;i<7;i++) {
        const n=(i+1)%7, bright=.65+rng()*.22;
        triangles.push([top,ring[n],ring[i],bright]);
        triangles.push([ring[i],base[i],base[n],bright*.72],[ring[i],base[n],ring[n],bright*.74]);
      }
      return {x,z,h,r,triangles,mound,span:.72+rng()*.28};
    }

    coverArt(cover) {
      if(this.coverCache.has(cover))return this.coverCache.get(cover);
      const rand=seeded(918721);
      const rocks=[],grass=[],wood=[];
      for(const site of cover) {
        if(site.type==="timber"){wood.push(site);continue;}
        if(site.type!=="weeds") {
          rocks.push(this.rock(site.x,site.z,site.r,site.h,rand,site.type==="mound"));
          if(site.type==="rock") {
            rocks.push(this.rock(site.x+site.r*1.3,site.z+.38,site.r*.51,site.h*.64,rand));
            continue;
          }
        }
        const count=site.type==="weeds"?9:3;
        for(let i=0;i<count;i++) {
          const angle=rand()*TAU,radius=site.r*(.33+rand()*.63);
          grass.push([site.x+Math.cos(angle)*radius,site.z+Math.sin(angle)*radius,.43+rand()*site.h,angle,.57+rand()*.30]);
        }
      }
      const art={rocks,grass,wood};
      this.coverCache.set(cover,art);
      return art;
    }

    queue(camera,time,area,cover) {
      const delta=camera.bed-BED;
      const c={...camera,project:([x,y,z])=>camera.project([x,y+delta,z])};
      const out=[],{project,eye,width,height}=c;
      const {rocks,grass,wood}=this.coverArt(cover);
      for(const rock of [...this.rocks,...rocks]) {
        if(Math.abs(rock.x-eye[0])>14 || rock.z<eye[2]-.9) continue;
        const p=project([rock.x,BED+rock.h*.43,rock.z]);
        if(!p || p[2]>27 || p[0]<-300 || p[0]>width+300 || p[1]<-30 || p[1]>height+170) continue;
        out.push({depth:p[2],draw:g=>this.drawRock(g,c,rock,p)});
      }
      for(const [index,blade] of [...grass,...this.grass].entries()) {
        if(area==="channel" && index>=grass.length && index%7!==0)continue;
        const [x,z,b]=blade;
        if(Math.abs(x-eye[0])>12 || z<eye[2]-.5)continue;
        const p=project([x,BED+b*.4,z]);
        if(!p||p[2]>23||p[0]<-160||p[0]>width+160||p[1]<-30||p[1]>height+150) continue;
        out.push({depth:p[2],draw:g=>this.drawGrass(g,c,blade,p,time)});
      }
      for(const site of wood) {
        const p=project([site.x,BED+site.h*.68,site.z]);
        if(p && p[2]<27 && p[0]>-420 && p[0]<width+420 && p[1]<height+220) {
          out.push({depth:p[2],draw:g=>this.drawTimber(g,c,site)});
        }
      }
      for(const [x,z] of ["narrows","cottage"].includes(area)?this.piles:[]) {
        const p=project([x,-1.6,z]);
        if(!p||p[2]>20||p[0]<-110||p[0]>width+110)continue;
        out.push({depth:p[2],draw:g=>this.drawPile(g,c,x,z,p)});
      }
      return out;
    }

    drawRock(g,c,rock,p) {
      const base=c.project([rock.x,BED+.02,rock.z]);
      if(base) {
        g.beginPath();g.ellipse(base[0],base[1],rock.r*p[3]*1.15,rock.r*p[3]*.49,0,0,TAU);
        g.fillStyle="#17352838";g.fill();
      }
      const faces=[];
      for(const tri of rock.triangles) {
        const points=tri.slice(0,3).map(v=>c.project(v));
        if(points.some(p=>!p))continue;
        const [a,b,d]=points;
        faces.push([points,tri[3],(a[2]+b[2]+d[2])/3]);
      }
      faces.sort((a,b)=>b[2]-a[2]);
      const dist=clamp((p[2]-2)/29,0,.70);
      const palette=rock.mound?[119,110,65]:[95,116,101];
      for(const [points,light] of faces) {
        const lightBand=Math.round(light*5)/5;
        const highlight=!rock.mound && light>.75 && p[2]<10 ? 15 : 0;
        const tone=palette.map((v,i)=>Math.round(v*lightBand+(i===1?25:16)-dist*30+highlight));
        shape(g,points,"rgb("+tone.join(",")+")");
      }
    }

    drawTimber(g,c,site) {
      const ux=Math.cos(site.angle),uz=Math.sin(site.angle);
      const point=(along,height,side=0)=>c.project([
        site.x+ux*along-uz*side,BED+height,site.z+uz*along+ux*side]);
      const {r,h}=site;
      const log=(a,b,diameter)=>{
        if(!a||!b)return;
        const start=Math.max(.8,diameter*a[3]),end=Math.max(.6,diameter*b[3]);
        const dx=b[0]-a[0],dy=b[1]-a[1],length=Math.hypot(dx,dy)||1;
        const nx=dy/length,ny=-dx/length;
        const offset=(p,width)=>[p[0]+nx*width,p[1]+ny*width];
        shape(g,[offset(a,start*.53),offset(b,end*.53),offset(b,-end*.53),offset(a,-start*.53)],"#453e30");
        shape(g,[offset(a,start*.44),offset(b,end*.44),offset(b,end*.06),offset(a,start*.06)],"#7a6950");
        shape(g,[offset(a,-start*.16),offset(b,-end*.16),offset(b,-end*.31),offset(a,-start*.31)],"#595543");
      };
      log(point(-r,h*.55),point(r,h*.46),h*.91);
      log(point(-r*.43,h*.62),point(-r*.76,h*1.88,.38),h*.30);
      log(point(r*.22,h*.68),point(r*.55,h*1.53,-.44),h*.27);
      log(point(r*.51,h*.39),point(r*.80,h*.24,.64),h*.27);
    }

    drawGrass(g,c,blade,p,time) {
      const [x,z,h,phase,width]=blade;
      const fade=clamp(1-p[2]/34,.40,.94);
      g.save();g.globalAlpha=fade;
      for(let i=0;i<4;i++) {
        const a=phase+i*2.40, length=h*(.58+i*.21), s=Math.sin(a);
        const root=c.project([x,BED+.02,z]);
        const tip=c.project([x+Math.cos(a)*length*.54+sine(time*1.47+i+a)*length*.18,BED+length,z+s*length*.48]);
        const mid=c.project([x+Math.cos(a)*length*.15+sine(time*1.47+a+i)*length*.037,BED+length*.59,z+s*length*.15]);
        if(!root || !tip || !mid) continue;
        const leaf=Math.max(.55,width*length*mid[3]*.091);
        g.beginPath();g.moveTo(root[0]-leaf*.20,root[1]);
        g.bezierCurveTo(mid[0]-leaf*1.5,mid[1]+leaf*1.07,mid[0]-leaf*.7,mid[1]-leaf*1.46,tip[0],tip[1]);
        g.bezierCurveTo(mid[0]+leaf*.69,mid[1]-leaf*.40,mid[0]+leaf*.68,mid[1]+leaf*1.39,root[0]+leaf*.26,root[1]);
        const shade=g.createLinearGradient(root[0],root[1],tip[0],tip[1]);
        shade.addColorStop(0,"#264936");
        shade.addColorStop(.31,"#264936");
        shade.addColorStop(.32,i%2?"#628547":"#507a43");
        shade.addColorStop(.76,i%2?"#628547":"#507a43");
        shade.addColorStop(.77,"#a2ae65");
        shade.addColorStop(1,"#a2ae65");
        g.fillStyle=shade;g.fill();
        if(p[2]<8){
          g.beginPath();g.moveTo(root[0],root[1]);
          g.quadraticCurveTo(mid[0]+leaf*.14,mid[1],tip[0],tip[1]);
          g.strokeStyle="#b0bd6f4a";g.lineWidth=Math.min(1.16,leaf*.11);g.stroke();
        }
      }
      g.restore();
    }

    drawPile(g,c,x,z,p) {
      const near=.11;
      const points=[[x-near,BED,z-near],[x+near,BED,z-near],[x+near,.04,z-near],[x-near,.04,z-near]].map(c.project);
      if(points.some(q=>!q))return;
      const grade=g.createLinearGradient(points[0][0],points[0][1],points[1][0],points[1][1]);
      grade.addColorStop(0,"#4e5139");grade.addColorStop(.63,"#867c53");grade.addColorStop(1,"#3b493b");
      shape(g,points,grade);
      g.strokeStyle="rgba(58,113,94,"+clamp(p[2]/20,.08,.67)+")";g.stroke();
    }

    motes(g,c,time) {
      const {project,eye,width,height}=c;
      for(const [x,y,z,s,phase] of this.particles) {
        if(Math.abs(x-eye[0])>11||z<eye[2]-.25)continue;
        const p=project([x+sine(time*.37+phase*TAU)*.15,y+sine(time*.42+phase*TAU)*.19,z+sine(time*.24+phase*TAU)*.17]);
        if(!p||p[2]>17||p[0]<0||p[0]>width||p[1]<0||p[1]>height)continue;
        g.fillStyle=p[2]<3?"#cbe9b754":"#cceac73a";
        const size=clamp(p[3]*(.004+s*.009),.4,2.3);
        g.beginPath();g.arc(p[0],p[1],size,0,TAU);g.fill();
      }
    }
  }

  return {camera, Water, Fish, Props, coverAt, coverDistance};
})();
