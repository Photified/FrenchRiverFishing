"use strict";

window.BassScene = (() => {
  const cottagePhoto="water-cottage-dock";
  const TAU = Math.PI * 2;
  const clamp = (n, low, high) => Math.min(high, Math.max(low, n));
  const lerp = (a, b, t) => a + (b - a) * t;
  const ease = n => n * n * (3 - 2 * n);
  const TAU_HALF = Math.PI;
  const poses = {
    "ready":{hip:[0.369,.958],grip:[0.892,0.404],mask:[.066,.048]},
    "aim":{hip:[0.375,.958],grip:[0.901,0.528],mask:[.066,.048]},
    "load":{hip:[0.486,.958],grip:[0.806,0.301],mask:[.066,.048]},
    "back":{hip:[0.62,.958],grip:[0.164,0.226],mask:[.066,.048]},
    "swing":{hip:[0.387,.958],grip:[0.888,0.183],mask:[.066,.048]},
    "release":{hip:[0.403,.958],grip:[0.891,0.098],mask:[.066,.048]},
    "settle":{hip:[0.326,.958],grip:[0.92,0.495],mask:[.066,.048]},
    "lip":{hip:[0.272,.958]},
    "lift":{hip:[0.243,.958]},
    "show":{hip:[0.297,.958]},
    "hold":{hip:[0.338,.958]},
    "perch-lift":{hip:[0.287,.958]},
    "perch-show":{hip:[0.284,.958]},
    "walleye-lift":{hip:[0.286,.958]},
    "walleye-show":{hip:[0.268,.958]},
    "pike-lift":{hip:[0.293,.958]},
    "pike-show":{hip:[0.249,.958]}
  };
  const poseNames=Object.keys(poses);
  const landingPoses={smallmouth:["lip","lift","hold","show"],
    perch:["perch-lift","perch-show"],walleye:["walleye-lift","walleye-show"],pike:["pike-lift","pike-show"]};
  function castPose(state){
    if(state.phase==="splash")return "settle";
    if(state.phase==="cast"){
      const t=state.castSwing;
      return t<.12?"back":t<.23?"swing":t<.47?"release":t<.83?"settle":"aim";
    }
    if(state.charge>.61)return "back";
    if(state.charge>.20)return "load";
    if(state.charge>.08 || Math.abs(state.rod)>.28)return "aim";
    return "ready";
  }
  function catchPose(species,age) {
    const frames=landingPoses[species];
    return frames?.[Math.min(frames.length-1,Math.floor(age*frames.length))];
  }
  const waterHorizon = .466;
  // The front edge of dry land in each backdrop, in normalized image coordinates.
  const banks={
    narrows:[[0,.632],[.16,.606],[.31,.58],[.45,.548],[.52,.537],[.61,.553],[.77,.589],[1,.625]],
    channel:[[0,.666],[.16,.644],[.32,.6],[.46,.554],[.65,.545],[.80,.561],[1,.565]],
    lilies:[[0,.87],[.18,.749],[.29,.64],[.40,.553],[.67,.55],[.80,.648],[1,.84]],
    cove:[[0,.785],[.15,.716],[.30,.638],[.45,.56],[.56,.543],[.72,.556],[1,.582]],
    cottage:[[0,.76],[.18,.747],[.43,.735],[.60,.72],[.69,.744],[.76,.773],[.845,.758],[.88,.656],[1,.62]]
  };

  function fileTextures() {
    // File URLs give images opaque origins. Canvas pixel reads and WebGL texture
    // uploads need origin-clean images, so load those textures as data URLs.
    return new Promise((resolve,reject) => {
      const script = document.createElement("script");
      script.src = "./file-textures.js";
      script.onload = () => resolve(window.RiverFileTextures);
      script.onerror = () => reject(new Error("Could not load file-textures.js"));
      document.head.append(script);
    });
  }

  function load(file,textures) {
    const image = new Image();
    image.decoding = "async";
    return new Promise((resolve,reject) => {
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error("Could not load " + file));
      const ext=file.startsWith("paul-")?".png":".webp";
      image.src = textures?.[file] ?? "./art/" + file + ext;
    });
  }

  function poly(g, points, fill, stroke, width = 1) {
    g.beginPath();
    g.moveTo(...points[0]);
    for (const point of points.slice(1)) g.lineTo(...point);
    g.closePath();
    if (fill) { g.fillStyle = fill; g.fill(); }
    if (stroke) { g.strokeStyle = stroke; g.lineWidth = width; g.stroke(); }
  }

  function ellipse(g,x,y,rx,ry,color,stroke = false) {
    g.beginPath();
    g.ellipse(x,y,rx,ry,0,0,TAU);
    if (stroke) { g.strokeStyle = color; g.stroke(); }
    else { g.fillStyle = color; g.fill(); }
  }

  function curve(g,start,bend,end,color,width) {
    g.strokeStyle = color;
    g.lineWidth = width;
    g.beginPath();
    g.moveTo(...start);
    g.quadraticCurveTo(...bend,...end);
    g.stroke();
  }

  function weathered(seed) {
    const points = [];
    for (let i=0;i<190;i++) {
      seed = (1664525 * seed + 1013904223) >>> 0;
      points.push(seed / 4294967296);
    }
    return points;
  }

  class Scene {
    constructor(canvas) {
      this.canvas = canvas;
      this.g = canvas.getContext("2d",{alpha:false});
      this.images = null;
      this.lures=new window.RiverLures();
      this.boatView=new window.FrenchRiver.BoatView();
      this.lureMemory=null;
      this.launch=null;
      this.waterPan = 0;
      this.wetEye = null;
      this.grain = weathered(6852);
      this.reduceMotion=matchMedia("(prefers-reduced-motion: reduce)");
      this.lastWelcomeFrame=-Infinity;
      const textures = window.RiverFileTextures ?? (location.protocol === "file:" ? fileTextures() : undefined);
      const places=["channel","lilies","cove","narrows"];
      const species=Object.keys(window.RiverSpeciesModels);
      const files = ["smallmouth","smallmouth-swim","river-gravel","boat-materials","boat-hull",
        "cottage-overhead",cottagePhoto,"paul-welcome","paul-guide","paul-weigh-in","paul-celebrate",
        ...poseNames.map(name => "angler-"+name),...places.map(name=>"water-"+name),
        ...species.flatMap(name=>[name+"-skin",name+"-swim"])];
      this.ready = Promise.resolve(textures)
        .then(art => Promise.all(files.map(async name => [name,await load(name,art)])))
        .then(images => {
          const art=Object.fromEntries(images);
          this.fish={smallmouth:new window.RiverGraphics.Fish(art.smallmouth,art["smallmouth-swim"])};
          for(const name of species){
            this.fish[name]=new window.RiverGraphics.Fish(art[name+"-skin"],art[name+"-swim"],
              window.RiverSpeciesModels[name]);
          }
          this.water = new window.RiverGraphics.Water(art["river-gravel"]);
          this.props = new window.RiverGraphics.Props();
          this.boatView.setArt(art["boat-materials"],art["boat-hull"],art["cottage-overhead"]);
          this.images=art;
        });
    }

    resetBoat(){this.boatView.reset();}

    render(state,time,dt) {
      const {canvas,g} = this;
      const w = canvas.clientWidth, h = canvas.clientHeight;
      if (!w || !h) return null;
      const pixelRatio = Math.min(devicePixelRatio || 1,1.65,Math.sqrt(1500000/(w*h)));
      const width = Math.round(w*pixelRatio), height = Math.round(h*pixelRatio);
      const resized=canvas.width!==width || canvas.height!==height;
      if (resized) {
        canvas.width=width; canvas.height=height;
      }
      g.setTransform(pixelRatio,0,0,pixelRatio,0,0);
      g.lineCap="round"; g.lineJoin="round";
      if (!this.images) { g.fillStyle="#152522";g.fillRect(0,0,w,h); return null; }
      if(state.home){
        const motion=this.reduceMotion.matches?0:time;
        if(resized || !this.wasHome || motion-this.lastWelcomeFrame>=1/32) {
          this.cottageWelcome(w,h,motion);
          this.lastWelcomeFrame=motion;
        }
        this.wasHome=true;
        return null;
      }
      this.wasHome=false;
      if(state.boat){this.boatView.draw(g,w,h,state.boat,time,dt);return null;}
      if (state.underwater && state.lure) {
        this.underwater(state,time,dt,w,h);
        return null;
      }
      return this.surface(state,time,dt,w,h);
    }

    cottageWelcome(w,h,time) {
      const {g}=this;
      const art=this.images[cottagePhoto];
      const portrait=w<h*.87;
      const frameWidth=1448,frameHeight=1086;
      const scale=Math.max(w/(frameWidth*(portrait?.64:.83)),h/(frameHeight*(portrait?.80:.64)));
      const sourceWidth=w/scale,sourceHeight=h/scale;
      const sourceX=clamp(frameWidth*.70-sourceWidth*(portrait?.67:.77),0,frameWidth-sourceWidth);
      const sourceY=clamp(frameHeight*.675-sourceHeight*(portrait?.77:.69),0,frameHeight-sourceHeight);
      g.save();
      g.translate(-sourceX*scale,-sourceY*scale);
      g.scale(scale,scale);
      g.drawImage(art,0,0,frameWidth,frameHeight);
      if(!this.reduceMotion.matches){
        // The bands distort the illustrated reflections while keeping the dock solid.
        for(let y=788;y<frameHeight;y+=12) {
          const rows=Math.min(13,frameHeight-y);
          const wave=(y-788)/298;
          const dx=Math.sin(y*.062-time*2.8)*(1+wave*11)+Math.cos(y*.029+time*1.62)*wave*4;
          const dy=Math.sin(y*.105+time*2.1)*wave*2.3;
          g.drawImage(art,14,clamp(y+dy,0,frameHeight-rows),frameWidth-28,rows,14+dx,y,frameWidth-28,rows);
        }
        // Bend visible branches around their trunks with a small pivot.
        for(const [x,y,rx,ry,px,py,pace] of [
          [132,260,108,101,126,310,1.24],[430,269,117,81,442,330,1.6],
          [984,306,85,107,996,396,1.39],[1282,475,79,81,1304,535,1.5]
        ]) {
          g.save();
          g.beginPath();g.ellipse(x,y,rx,ry,0,0,TAU);g.clip();
          g.translate(px,py);
          g.rotate(Math.sin(time*pace+px)*.016+Math.sin(time*2.9+py)*.006);
          g.drawImage(art,-px,-py,frameWidth,frameHeight);
          g.restore();
        }
        // Warp only the few pixels around the flag, with movement increasing from the hoist.
        for(let x=825;x<869;x+=2) {
          const edge=(x-825)/44, shift=Math.sin(time*5.8-edge*4.3)*edge*5.4;
          g.drawImage(art,x,373,2,67,x,373+shift,2.4,67);
        }
        for(let index=0;index<8;index++) {
          const age=(time*.50+index/8)%1;
          const x=698+age*84+Math.sin(age*9+index)*4,y=401-age*85;
          const opacity=Math.sin(age*Math.PI)*.18;
          ellipse(g,x,y,4+age*16,3+age*5,"rgba(227,241,221,"+opacity+")");
        }
      }
      g.restore();
    }

    surfacePlate(photo,w,h,{zoom=1,pan=0,pitch=0,time=0,waterline=waterHorizon,focusX=.5,focusY=.5,bank}={}) {
      const {g}=this;
      const magnify=Math.max(w/photo.width,h/photo.height)*zoom;
      const sw=w/magnify,sh=h/magnify;
      const sx=clamp((photo.width-sw)*focusX+pan*photo.width,0,photo.width-sw);
      const sy=clamp((photo.height-sh)*focusY+pitch*photo.height,0,photo.height-sh);
      g.drawImage(photo,sx,sy,sw,sh,0,0,w,h);
      const horizon=clamp((photo.height*waterline-sy)/sh,.30,.81);
      const first=Math.round((horizon+.037)*h), strip=Math.max(7,Math.round(h/60));
      const zoomX=sw/w, zoomY=sh/h;
      const edge=bank.map(([u,v])=>[(photo.width*u-sx)/zoomX,(photo.height*v-sy)/zoomY]);
      const clipWater=()=>{
        g.beginPath();
        g.moveTo(...edge[0]);
        for(const point of edge.slice(1))g.lineTo(...point);
        g.lineTo(edge.at(-1)[0],h+1);
        g.lineTo(edge[0][0],h+1);
        g.closePath();
        g.clip();
      };
      const bankY=x=>{
        const right=edge.findIndex(point=>point[0]>=x);
        if(right<=0)return edge[right===0?0:edge.length-1][1];
        const [leftX,leftY]=edge[right-1], [rightX,rightY]=edge[right];
        return lerp(leftY,rightY,(x-leftX)/(rightX-leftX));
      };
      // Move reflections without warping dry rock, reeds or the dock.
      g.save();
      clipWater();
      for(let y=first;y<h;y+=strip) {
        const distance=(y-first)/Math.max(1,h-first);
        const amplitude=Math.pow(distance,1.02)*Math.min(w*.016,18);
        const phase=y*.078-time*2.66;
        const dx=amplitude*(Math.sin(phase)*.67+Math.cos(y*.039+time*1.73)*.28);
        const dy=amplitude*Math.cos(phase+.67)*.23;
        const rows=Math.min(h-y,strip+1);
        const sourceX=clamp(sx+dx*zoomX,0,photo.width-sw);
        const sourceY=clamp(sy+(y+dy)*zoomY,0,photo.height-rows*zoomY);
        g.drawImage(photo,sourceX,sourceY,sw,rows*zoomY,0,y,w,rows);
      }
      g.restore();
      return {horizon,bankY,clipWater};
    }

    deck(w,h,actorX,bob) {
      const {g}=this;
      const x=actorX, y=h*.795+bob;
      const size=Math.min(w,h);
      const edge=[[Math.max(-w*.3,x-size*.47),h+10],[x-size*.28,y+size*.07],[x+size*.03,y],
        [x+size*.28,y+size*.04],[x+size*.49,h+10]];
      const rim=g.createLinearGradient(0,y,0,h);
      rim.addColorStop(0,"#ded7c5");rim.addColorStop(.18,"#737778");rim.addColorStop(.40,"#343b3c");rim.addColorStop(1,"#121918");
      poly(g,edge,rim,"#293738",Math.max(2,size*.006));
      const carpet=[[x-size*.425,h+10],[x-size*.263,y+size*.086],[x+size*.034,y+size*.020],
        [x+size*.246,y+size*.058],[x+size*.441,h+10]];
      const shade=g.createLinearGradient(x,y,x+size*.25,h);
      shade.addColorStop(0,"#6b6a64");shade.addColorStop(.4,"#444747");shade.addColorStop(1,"#242a2b");
      poly(g,carpet,shade,"#171e1e",2);
      g.save();
      g.clip();
      for(let i=0;i<95;i++) {
        const px=x+(this.grain[i]-.5)*size*.9,py=y+this.grain[i+95]*(h-y);
        g.fillStyle=i%3?"#d0ccae1a":"#0d101144";
        g.fillRect(px,py,1+this.grain[i]*3,1);
      }
      g.restore();
      const lid=[[x-size*.099,y+size*.11],[x+size*.16,y+size*.09],[x+size*.228,y+size*.225],[x-size*.152,y+size*.244]];
      poly(g,lid,"#4a4c49","#212824",2);
      curve(g,[x+size*.092,y+size*.134],[x+size*.128,y+size*.121],[x+size*.161,y+size*.134],"#202627",Math.max(size*.012,3));
      const cleatX=x+size*.263,cleatY=y+size*.042;
      curve(g,[cleatX-14,cleatY],[cleatX,cleatY-7],[cleatX+14,cleatY],"#3c494a",4);
      curve(g,[cleatX-11,cleatY-1],[cleatX,cleatY-6],[cleatX+11,cleatY-1],"#c2c8bf",1.3);
    }

    angler(state,w,h,time,target) {
      const {g}=this;
      const catching=state.phase==="landing" || state.phase==="landed";
      const name=catching?catchPose(state.catchSpecies,state.landingAge):castPose(state);
      const t=clamp(state.castSwing,0,1);
      const cast=state.phase==="cast" || state.phase==="splash";
      const drift=cast?Math.sin(t*Math.PI)*w*.012:catching?Math.sin(state.landingAge*2.8)*w*.003:state.rod*w*.003;
      const x=w*(w<h?.25:.257)+drift;
      const bob=Math.sin(time*1.17)*h*.005;
      this.deck(w,h,x,bob);
      if(!name)return null;
      const pose=poses[name],image=this.images["angler-"+name];
      const y=h*1.005+bob;
      const size=Math.min(h*(catching?.625:.61),w*(catching?.84:.80));
      const lean=cast?Math.sin(t*Math.PI)*.045:catching?Math.sin(time*1.5)*.011:state.rod*.032+Math.sin(time*1.83)*.011;
      const width=size*image.width/image.height;
      const ox=-width*pose.hip[0],oy=-size*pose.hip[1];
      g.save();g.translate(x,y);g.rotate(lean);
      g.drawImage(image,ox,oy,width,size);
      if(catching){g.restore();return null;}

      const hand=[ox+width*pose.grip[0],oy+size*pose.grip[1]];
      const c=Math.cos(lean),s=Math.sin(lean);
      const offsetX=target[0]-x,offsetY=target[1]-y;
      const dx=offsetX*c+offsetY*s-hand[0],dy=-offsetX*s+offsetY*c-hand[1];
      const overhead=dy-h*.28;
      const swing=Math.atan2(overhead,dx);
      const steady=Math.max(-2.03,Math.atan2(Math.min(-size*.28,dy-size*.20),dx))+state.rod*.07;
      let angle=steady;
      if(cast) {
        if(t<state.castRelease) angle=lerp(-2.66,swing,ease(t/state.castRelease));
        else angle=lerp(swing,steady,ease(clamp((t-state.castRelease)/.38,0,1)));
      } else if(state.charge>.08) {
        angle=lerp(steady,-2.48,ease(clamp((state.charge-.08)/.75,0,1)));
      }
      const length=lerp(size*.71,Math.min(size*.71,Math.hypot(dx,overhead)*.58),
        cast?clamp(1-Math.abs(t-state.castRelease)*2.7,0,1):0);
      const tangent=[Math.cos(angle),Math.sin(angle)];
      const lateral=[-tangent[1],tangent[0]];
      const bow=state.charge*.16+(cast?.16*Math.sin(Math.PI*clamp(t/state.castRelease,0,1))+.04*Math.sin(Math.PI*t):0);
      const tip=[hand[0]+tangent[0]*length,hand[1]+tangent[1]*length+length*bow];
      const mid=[lerp(hand[0],tip[0],.52)+lateral[0]*length*bow*.20,
        lerp(hand[1],tip[1],.52)-length*bow*.58];
      function at(f){
        const d=1-f;
        return[d*d*hand[0]+2*d*f*mid[0]+f*f*tip[0],d*d*hand[1]+2*d*f*mid[1]+f*f*tip[1]];
      }
      const butt=[hand[0]-tangent[0]*size*.075,hand[1]-tangent[1]*size*.075];
      curve(g,butt,butt,at(.033),"#5e4d37",Math.max(3,size*.015));
      curve(g,butt,butt,[lerp(butt[0],hand[0],.62),lerp(butt[1],hand[1],.62)],"#827058",Math.max(2,size*.009));
      for(let i=0;i<20;i++){
        const from=at(i/20),to=at((i+1)/20);
        curve(g,from,from,to,i%4===0?"#405552":"#142525",Math.max(.92,size*(.010-i*.00038)));
      }
      for(const f of [.29,.48,.68,.86,.99]){
        const p=at(f), radius=Math.max(1,size*(.006-f*.0039));
        g.save();g.translate(p[0],p[1]);g.rotate(angle);
        g.lineWidth=Math.max(.68,size*.0016);
        ellipse(g,0,radius*.75,radius,radius*.63,"#a7b7a9",true);
        g.restore();
      }

      const reel=[hand[0]+lateral[0]*size*.048-tangent[0]*size*.026,
        hand[1]+lateral[1]*size*.048-tangent[1]*size*.026];
      curve(g,hand,hand,reel,"#263536",Math.max(2.2,size*.009));
      g.save();g.translate(...reel);g.rotate(angle);
      const r=Math.max(6,size*.021);
      const shade=g.createLinearGradient(0,-r,0,r);
      shade.addColorStop(0,"#aebfba");shade.addColorStop(.42,"#425658");shade.addColorStop(.72,"#203435");shade.addColorStop(1,"#132323");
      ellipse(g,0,0,r*1.15,r*.75,shade);
      ellipse(g,r*.46,-r*.08,r*.63,r*.56,"#151f23");
      ellipse(g,r*.54,-r*.11,r*.41,r*.45,"#839795");
      ellipse(g,r*.57,-r*.15,r*.27,r*.34,"#d2dbbf");
      curve(g,[-r*.34,0],[-r*.71,r*.48],[-r*1.0,r*.96],"#9eb6aa",Math.max(1,r*.14));
      ellipse(g,-r*1.00,r*.96,r*.37,r*.18,"#152829");
      g.restore();

      // Composite the original fingers over the grip so the shaft passes through the hand.
      g.save();
      g.beginPath();g.ellipse(hand[0],hand[1],width*pose.mask[0],size*pose.mask[1],.07,0,TAU);g.clip();
      g.drawImage(image,ox,oy,width,size);
      g.restore();
      g.restore();
      return {tip:[x+tip[0]*c-tip[1]*s,y+tip[0]*s+tip[1]*c],angle:angle+lean};
    }

    surface(state,time,dt,w,h) {
      const {g}=this;
      const direction=clamp(state.aim[0]/110,-.085,.085);
      this.waterPan=lerp(this.waterPan,direction,1-Math.exp(-5*Math.max(.012,dt)));
      const cottage=state.area==="cottage",backdrop=this.images[cottage?cottagePhoto:"water-"+state.area];
      const {horizon,bankY,clipWater}=this.surfacePlate(backdrop,w,h,{
        zoom:1.10,pan:this.waterPan*(cottage?.40:1),pitch:-.016+Math.sin(time*.5)*.003,time,
        waterline:cottage?.724:waterHorizon,focusX:cottage&&w<h?.84:.5,focusY:cottage?.93:.5,bank:banks[state.area]
      });
      const waterPoint=(worldX,z)=>{
        const x=w*(.53+clamp(worldX/43,-.34,.34));
        const range=h*clamp(horizon+.103+(18-z)*.006,horizon+.035,cottage?.93:.78);
        const margin=Math.max(10,h*.027);
        return [x,clamp(Math.max(range,bankY(x)+margin),0,h-margin)];
      };
      const marker=waterPoint(...state.aim);
      this.wetEye=null;
      this.lureMemory=null;
      const view=window.RiverGraphics.camera([0,2,0],.16,w,h);
      g.save();
      clipWater();
      this.water.draw(g,view,time,true,horizon,this.waterPan);
      g.restore();
      if(state.phase==="ready") {
        for(const bass of state.school ?? []) {
          if(bass.position[1]<-1.35 || bass.position[2]>25)continue;
          const [bx,by]=waterPoint(bass.position[0],bass.position[2]);
          const shade=g.createRadialGradient(bx,by,0,bx,by,13);
          shade.addColorStop(0,"#192e2d42");shade.addColorStop(1,"#192e2d00");
          ellipse(g,bx,by,13,3,shade);
        }
      }
      const castWorld=state.castTarget??[state.aim[0],0,state.aim[1]];
      const impact=waterPoint(castWorld[0],castWorld[2]);
      if(state.ripple && state.ripple[2]<1.2) this.splash(...impact,state.ripple[2],Math.min(w,h)*.19);
      const rod=this.angler(state,w,h,time,state.castTarget?impact:marker);
      if (!rod) return marker;
      const {tip,angle}=rod;
      const phase=state.phase;
      let lure,slack;
      const flying=phase==="cast"&&state.castSwing>=state.castRelease;
      if(flying || phase==="splash") {
        if(!this.launch) {
          const arc=Math.min(h*.31,Math.hypot(impact[0]-tip[0],impact[1]-tip[1])*.98+h*.079);
          this.launch={tip:[...tip],control:[tip[0]+Math.cos(angle)*arc,tip[1]+Math.sin(angle)*arc]};
        }
        const travel=phase==="splash"?1:state.flightProgress;
        const {tip:start,control}=this.launch;
        lure=impact.map((p,i)=>(1-travel)**2*start[i]+2*travel*(1-travel)*control[i]+travel**2*p);
        slack=Math.sin(travel*Math.PI)*h*.018;
      } else {
        this.launch=null;
        const windup=phase==="cast"?clamp(1-state.castSwing/state.castRelease,0,1):1;
        const sway=Math.sin(time*3.8)*Math.min(w,h)*.007+Math.cos(angle)*h*.065*windup;
        lure=[tip[0]+sway*windup,tip[1]+h*.094*windup];
        slack=h*.009;
      }
      curve(g,tip,[(tip[0]+lure[0])*.5,(tip[1]+lure[1])*.5+slack],lure,"#edf3dcb5",1.1);
      if(phase!=="splash") this.lures.draw(g,lure[0],lure[1],Math.max(5,h*.031*(1-state.flightProgress*.70)),state.lureIndex,{
        yaw:flying?state.flightProgress*4.1:.60+Math.sin(time*2.9)*.47,
        pitch:flying?-.37+state.flightProgress*1.51:-1.29+Math.sin(time*3.8)*.14,
        roll:flying?state.flightProgress*3.30:Math.sin(time*4.4)*.11,
        time,speed:flying?.62:.04
      });
      return marker;
    }

    splash(x,y,age,size) {
      const {g}=this;
      const fade=clamp(1-age/1.2,0,1);
      g.lineWidth=1+fade*1.3;
      for (let i=0;i<3;i++) {
        const radius=Math.max(1,size*(.05+age*.49-i*.08));
        ellipse(g,x,y,radius,radius*.23,"rgba(230,248,241,"+fade*(.78-i*.16)+")",true);
      }
      if (age>.63) return;
      for(let i=0;i<16;i++) {
        const v=this.grain[i],f=2.3+i*.712;
        const px=x+Math.cos(f)*age*size*(.35+v);
        const py=y+Math.sin(f)*age*size*.32-Math.sin(age/.63*Math.PI)*size*v*.32;
        ellipse(g,px,py,1+v*2.6,1+v*.66,"rgba(228,246,240,"+(1-age/.63)*.76+")");
      }
    }

    lurePose(state,time,dt) {
      const position=state.lure;
      const jerk=state.lureIndex===1,spoon=state.lureIndex===4;
      const last=this.lureMemory;
      const speed=clamp(state.retrieveSpeed/2.35,0,1);
      const twitch=clamp(state.twitch/.34,0,1);
      const dart=Math.sin(twitch*TAU_HALF)*state.twitchSide;
      const dx=last ? position[0]-last.position[0] : 0;
      const dy=last ? position[1]-last.position[1] : 0;
      const dz=last ? position[2]-last.position[2] : 0;
      const travel=Math.hypot(dx,dz);
      const sinking=state.phase==="retrieve" && speed<.19;
      const suspended=jerk && sinking;
      const moving=travel>.008 ? Math.atan2(dz,-dx) : -1.47;
      let direction=lerp(moving,-.44+state.rod*.79,sinking?.81:.24);
      direction+=dart*(jerk?1.66:1.08)+state.rod*.31+
        Math.sin(time*(jerk?10.2:7.6))*(.09+speed*(jerk?.21:.30));
      const previous=last?.yaw??direction;
      const difference=Math.atan2(Math.sin(direction-previous),Math.cos(direction-previous));
      const yaw=previous+difference*(1-Math.exp(-(6.9+twitch*17)*dt));
      const pitch=clamp(Math.atan2(-dy,Math.max(.04,travel))*.56+
        (sinking&&!suspended?.22:-.035)+dart*.20,-.55,.62);
      const roll=Math.sin(time*(jerk?14:spoon?9:17.5))*(spoon?.89:suspended?.085:.08+speed*(jerk?.27:.18))+
        dart*.59;
      this.lureMemory={position:[...position],yaw};
      return {yaw,pitch,roll,time,speed:Math.max(.04,speed,twitch*.8)};
    }

    underwater(state,time,dt,w,h) {
      const {g}=this;
      const fighting=state.phase==="fight";
      const hasBait=fighting || state.contact;
      const focus=fighting && state.fish[0] ? state.fish[0].position : state.lure;
      const side=w<h ? -.14 : -.22;
      const desiredEye=[focus[0]+side,Math.min(-.26,focus[1]+.58),focus[2]-(fighting?3.85:3.06)];
      if(!this.wetEye) this.wetEye=[...desiredEye];
      else this.wetEye=this.wetEye.map((value,k)=>lerp(value,desiredEye[k],1-Math.exp(-(k===0?3.3:k===1?6.4:6.1)*dt)));
      const pitch=.187+(fighting?.026:0);
      const camera=window.RiverGraphics.camera(this.wetEye,pitch,w,h,-state.bedDepth);
      this.water.draw(g,camera,time,false,0,0);
      const objects=this.props.queue(camera,time,state.area,state.cover);
      const lineIn=[w*(.27+state.rod*.15),-h*.07];
      const slack=hasBait?clamp(.57-state.tension,0,.45)*h*.17:state.phase==="snag"?(1-state.tension)*h*.024:h*.057;
      const drawLine=(ctx,x,y)=>curve(ctx,lineIn,
        [lerp(lineIn[0],x,.52),lerp(lineIn[1],y,.49)+slack],
        [x,y],"#e2f2dcaa",Math.max(.9,w*.00118));
      let mouth=null;
      for(let i=0;i<state.fish.length;i++){
        const bass=state.fish[i];
        const point=camera.project(bass.position);
        if(!point||point[2]>18||point[0]<-130||point[0]>w+130||point[1]<-100||point[1]>h+100)continue;
        const length=clamp(point[3]*bass.length,12,Math.min(w*.64,h*.63));
        const held=i===0 && hasBait;
        const stroke=(bass.stroke??0)+bass.phase;
        const effort=clamp((bass.swimSpeed??0)/4,.12,1);
        const tailBeat=Math.sin(stroke);
        const yaw=bass.angle+Math.atan2(this.wetEye[0]-bass.position[0],bass.position[2]-this.wetEye[2])*.52
          +(held?0:tailBeat*(.055+effort*.18));
        const roll=(bass.bank??0)+tailBeat*(held?.055:.025+effort*.07);
        const tilt=clamp((bass.dive || 0)+pitch*.40+(held?0:Math.cos(stroke*.7)*effort*.135),-.59,.59);
        const rig=this.fish[bass.kind.id];
        const view=rig.view(yaw,tilt);
        const eye=held?rig.mouth(point[0],point[1],length,view,roll):null;
        if(held) mouth=eye;
        objects.push({depth:point[2],draw:ctx=>{
          const fade=clamp(1-(point[2]-2.1)*.039,.32,1);
          if(held) {
            // The eye stays at the lip while the body extends between the jaws.
            // Drawing the bass over the bait occludes the swallowed section.
            ctx.save();
            ctx.globalAlpha=fade;
            ctx.translate(...eye);
            ctx.rotate(roll);
            const [tieX,tieY]=this.lures.draw(ctx,0,0,length*(state.lureIndex===1?.32:.28),state.lureIndex,
              {yaw:view.yaw,pitch:.08,roll:0,time,speed:.04,held:true});
            ctx.restore();
            const c=Math.cos(roll),s=Math.sin(roll);
            drawLine(ctx,eye[0]+tieX*c-tieY*s,eye[1]+tieX*s+tieY*c);
          }
          ctx.save();ctx.globalAlpha=fade;
          rig.draw(ctx,point[0],point[1],length,view,roll,stroke,effort,
            held ? (fighting?.63:.98) : state.phase==="strike" && i===0 ? .52 : 0);
          ctx.restore();
        }});
      }
      if(!hasBait) {
        const point=camera.project(state.lure);
        if(point) {
          const [x,y,depth,scale]=point;
          const width=clamp(scale*(state.lureIndex===1?.35:.30),19,h*.126);
          const pose=this.lurePose(state,time,dt);
          objects.push({depth,draw:ctx=>{
            drawLine(ctx,x,y);
            this.lures.draw(ctx,x,y,width,state.lureIndex,pose);
          }});
        }
      }
      objects.sort((a,b)=>b.depth-a.depth);
      for(const object of objects) object.draw(g);
      this.props.motes(g,camera,time);

      if(hasBait) {
        this.lureMemory=null;
        if(mouth && state.contact) this.splash(...mouth,state.contactAge,Math.min(w,h)*.14);
        if(mouth && fighting && state.burstAge<.39) this.splash(...mouth,state.burstAge*.88,Math.min(w,h)*.16);
        return;
      }
    }
  }

  return Scene;
})();
