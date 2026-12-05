"use strict";

window.FrenchRiver = (() => {
  const W=1600,H=2360,cell=4,cols=W/cell,rows=H/cell;
  const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
  const mix=(a,b,t)=>a+(b-a)*t;
  const paths=[
    [[740,100,64],[775,260,107],[665,470,136],[798,670,99],[976,867,142],[884,1107,101],[811,1270,142],[1010,1488,93],[889,1675,131],[686,1835,146],[744,2050,132],[872,2245,85]],
    [[705,355,80],[541,374,59],[405,473,50],[298,439,70],[242,322,45]],
    [[803,624,76],[1002,595,47],[1160,614,89],[1304,558,54],[1433,446,32]],
    [[925,814,83],[1165,839,66],[1234,972,58],[1163,1119,73],[969,1133,56]],
    [[892,1098,70],[688,1009,65],[561,1055,54],[412,1126,74],[254,1071,67],[188,950,35]],
    [[792,1259,74],[651,1356,47],[503,1391,62],[405,1545,95],[294,1619,40]],
    [[1027,1490,86],[1180,1465,52],[1326,1542,74],[1432,1672,43]],
    [[904,1685,89],[1096,1754,51],[1160,1852,56],[1091,1992,64],[798,2037,65]],
    [[718,1787,78],[554,1742,53],[408,1856,84],[266,1869,55],[174,1780,35]],
    [[780,2110,96],[628,2170,53],[458,2162,69],[326,2234,45]]
  ];
  const islands=[[1133,982,31,63],[899,916,38,48],[897,1261,29,49],[797,1874,30,53],[1077,1877,25,43],[422,1512,29,49],[676,2040,24,44]];
  const cottage={name:"Paul’s Cottage",area:"cottage",x:585,z:279,houseX:551,houseZ:258};
  const sites=[
    cottage,
    {name:"Granite Bend",area:"narrows",x:742,z:265},
    {name:"Lily Pad Bay",area:"lilies",x:382,z:452},
    {name:"Black Pine Reach",area:"channel",x:767,z:625},
    {name:"Beaver Inlet",area:"cove",x:1179,z:611},
    {name:"Echo Channel",area:"channel",x:956,z:911},
    {name:"Needle Island",area:"narrows",x:1203,z:984},
    {name:"Otter Cove",area:"cove",x:409,z:1115},
    {name:"Cedar Flats",area:"lilies",x:388,z:1553},
    {name:"Granite Narrows",area:"narrows",x:1077,z:1490},
    {name:"Jackfish Bay",area:"lilies",x:1310,z:1544},
    {name:"West Arm",area:"channel",x:685,z:1812},
    {name:"Hemlock Pocket",area:"cove",x:371,z:1853},
    {name:"Pike Run",area:"lilies",x:1107,z:1881},
    {name:"Bluewater Reach",area:"channel",x:743,z:2057},
    {name:"Portage Inlet",area:"cove",x:485,z:2165}
  ];
  const start={x:cottage.x,z:cottage.z,heading:.78,speed:0};
  const distances=new Float32Array(cols*rows).fill(-120);
  const main=new Float32Array(cols*rows).fill(-120);

  const hash=(x,z)=>{const n=Math.imul(x|0,0x45d9f3b)^Math.imul(z|0,0x27d4eb2d);return ((n^(n>>>16))>>>0)/4294967295;};
  function curve(a,b,c,d,t) {
    return .5*((2*b)+(-a+c)*t+(2*a-5*b+4*c-d)*t*t+(-a+3*b-3*c+d)*t*t*t);
  }
  paths.forEach((path,k)=>{
    for(let i=0;i<path.length-1;i++) {
      const p=path[Math.max(0,i-1)],q=path[i],r=path[i+1],s=path[Math.min(path.length-1,i+2)];
      const steps=Math.ceil(Math.hypot(r[0]-q[0],r[1]-q[1])/9);
      for(let j=0;j<=steps;j++){
        const t=j/steps,[x,z,radius]=q.map((v,d)=>curve(p[d],v,r[d],s[d],t));
        const spread=radius+36;
        for(let y=Math.max(0,Math.floor((z-spread)/cell));y<Math.min(rows,Math.ceil((z+spread)/cell));y++){
          for(let xCell=Math.max(0,Math.floor((x-spread)/cell));xCell<Math.min(cols,Math.ceil((x+spread)/cell));xCell++) {
            const index=y*cols+xCell,dx=xCell*cell,dz=y*cell;
            const ragged=Math.sin(dx*.037+dz*.020)*3.7+Math.sin(dz*.091-dx*.063)*2;
            const coast=radius-Math.hypot(x-dx,z-dz)+ragged;
            if(coast>distances[index])distances[index]=coast;
            if(k===0 && coast>main[index])main[index]=coast;
          }
        }
      }
    }
  });
  for(const [x,z,rx,rz] of islands) {
    for(let j=Math.floor((z-rz-14)/cell);j<Math.ceil((z+rz+14)/cell);j++){
      for(let i=Math.floor((x-rx-14)/cell);i<Math.ceil((x+rx+14)/cell);i++){
        const d=(Math.hypot((i*cell-x)/rx,(j*cell-z)/rz)-1)*Math.min(rx,rz)
          +Math.sin(i*.68+j*.74)*1.8;
        if(d<12)distances[j*cols+i]=Math.min(distances[j*cols+i],d);
      }
    }
  }

  // The cottage sits on the tip of the rocky headland, with a sheltered cut
  // behind it and room to turn into the main reach out front.
  const cottageCoast=[
    [.49,-.10],[.481,.046],[.498,.099],[.513,.134],[.480,.163],[.389,.170],[.310,.202],[.279,.251],
    [.290,.295],[.279,.321],[.273,.347],[.282,.373],[.253,.414],[.222,.439],[.182,.470],[.159,.520],
    [.127,.573],[.104,.623],[.123,.626],[.163,.576],[.213,.550],[.261,.507],[.283,.469],[.319,.451],
    [.356,.440],[.380,.432],[.407,.414],[.433,.419],[.457,.427],[.467,.456],[.476,.493],[.499,.523],
    [.506,.571],[.527,.619],[.520,.676],[.493,.758],[.468,.798],[.414,.844],[.346,.880],[.280,.905],
    [.216,.908],[.155,.899],[.084,.923],[-.11,.975],[-.11,1.14],[1.16,1.14],[1.16,-.10]
  ].map(([u,v])=>[cottage.houseX+(u-.448)*440,cottage.houseZ+(.437-v)*322]);
  function shorelineDistance(x,z) {
    let inside=false,distance=Infinity;
    for(let i=0,j=cottageCoast.length-1;i<cottageCoast.length;j=i++) {
      const [a,b]=cottageCoast[i],[c,d]=cottageCoast[j],dx=c-a,dz=d-b;
      const ratio=clamp(((x-a)*dx+(z-b)*dz)/(dx*dx+dz*dz),0,1);
      distance=Math.min(distance,Math.hypot(x-(a+dx*ratio),z-(b+dz*ratio)));
      if((b>z)!==(d>z) && x<(c-a)*(z-b)/(d-b)+a)inside=!inside;
    }
    return inside?distance:-distance;
  }
  for(let z=20;z<402;z+=cell) {
    for(let x=328;x<788;x+=cell) {
      const u=(x-cottage.houseX)/440+.448,v=.437+(cottage.houseZ-z)/322;
      const blend=clamp(Math.min((u+.07)*9,(1.01-u)*16,(v+.04)*9,(1.16-v)*8),0,1);
      const index=z/cell*cols+x/cell;
      const ragged=Math.sin(z*.29+x*.32)*.82+Math.sin(z*.143-x*.109)*1.2;
      const rock=Math.hypot((x-605)*.76,z-350)-9;
      const coast=Math.min(shorelineDistance(x,z)+ragged,rock);
      distances[index]=mix(distances[index],coast,blend);
    }
  }

  function local(x,z) {
    if(x<0 || x>=W || z<0 || z>=H)return {shore:-120,channel:false,depth:0};
    const i=Math.min(rows-1,Math.round(z/cell))*cols+Math.min(cols-1,Math.round(x/cell));
    const shore=distances[i],channel=main[i]>35 && shore>28;
    const flow=(Math.sin(z*.013+x*.008)+1)*.5;
    const depth=shore<=0?0:clamp(.48+shore*(channel?.103:.044)+flow*.52,.55,13.8);
    return {shore,channel,depth};
  }

  function spot(x,z) {
    const {shore,channel,depth}=local(x,z);
    const landmark=sites.reduce((best,p)=>Math.hypot(x-p.x,z-p.z)<Math.hypot(x-best.x,z-best.z)?p:best,sites[0]);
    if(landmark===cottage && Math.hypot(x-cottage.x,z-cottage.z)<85) {
      return {name:cottage.name,area:cottage.area,depth,shore};
    }
    const area=channel&&depth>4.75?"channel":shore<29&&landmark.area!=="narrows"?"lilies":
      ["channel","cottage"].includes(landmark.area)?"narrows":landmark.area;
    return {name:landmark===cottage?"Cottage Inlet":landmark.name,area,depth,shore};
  }

  function navigate(boat,dt,steer,throttle) {
    const desired=throttle>0?21.5:throttle<0?-5.4:0;
    boat.speed=mix(boat.speed,desired,1-Math.exp(-dt*(throttle?1.95:2.3)));
    boat.heading+=steer*dt*(.58+Math.min(1,Math.abs(boat.speed)/9)*.77)*(boat.speed<-.6?-1:1);
    const x=boat.x+Math.sin(boat.heading)*boat.speed*dt,z=boat.z+Math.cos(boat.heading)*boat.speed*dt;
    const dockClear=Math.hypot(x-(cottage.houseX+15),z-(cottage.houseZ+4))>5.2;
    if(dockClear && local(x,z).shore>3) {boat.x=x;boat.z=z;boat.grounding=false;}
    else {boat.speed*=.15;boat.grounding=true;}
  }

  const tileSize=120,materialSize=256;
  function overview(){
    const canvas=document.createElement("canvas");
    canvas.width=cols;canvas.height=rows;
    const g=canvas.getContext("2d"),image=g.createImageData(cols,rows);
    for(let i=0;i<distances.length;i++) {
      const d=distances[i],deep=clamp(d/96,0,1);
      image.data.set(d>0?[mix(75,29,deep),mix(129,74,deep),mix(116,98,deep),255]:
        d>-8?[139,141,119,255]:[44+(i%9)*2,64+(i%11)*2,46+i%12,255],i*4);
    }
    g.putImageData(image,0,0);
    return canvas;
  }

  function materialPixels(image){
    const canvas=document.createElement("canvas");
    canvas.width=canvas.height=materialSize*2;
    const ctx=canvas.getContext("2d",{willReadFrequently:true});
    ctx.drawImage(image,0,0,canvas.width,canvas.height);
    return ctx.getImageData(0,0,canvas.width,canvas.height).data;
  }

  function terrainTile(materials,left,top){
    const resolution=144;
    const canvas=document.createElement("canvas");
    canvas.width=canvas.height=resolution;
    const ctx=canvas.getContext("2d"),img=ctx.createImageData(resolution,resolution),pixels=img.data;
    for(let py=0;py<resolution;py++) {
      const z=top+(py+.5)/resolution*tileSize,iz=Math.floor(z/cell);
      const fz=z/cell-iz, row=iz*cols;
      for(let px=0;px<resolution;px++){
        const x=left+(px+.5)/resolution*tileSize,ix=Math.floor(x/cell),fx=x/cell-ix;
        const k=row+ix;
        const inside=ix>=0&&ix<cols-1&&iz>=0&&iz<rows-1;
        const coast=inside?mix(mix(distances[k],distances[k+1],fx),mix(distances[k+cols],distances[k+cols+1],fx),fz):-100;
        const broad=Math.sin(x*.074+Math.sin(z*.321)*1.8)*Math.sin(z*.110)+Math.sin(z*.051+x*.093)*.54;
        const d=coast+broad*1.55, mainRiver=inside&&main[k]>24;
        let c;
        const sample=(tile,rate)=>{
          const u=((x*rate)|0)&255,v=((z*rate)|0)&255;
          const offset=(((tile>>1)*materialSize+v)*materialSize*2+(tile%2)*materialSize+u)*4;
          return [materials[offset],materials[offset+1],materials[offset+2]];
        };
        if(d>0){
          const deep=clamp((d+(mainRiver?17:0))/88,0,1);
          const water=sample(2,2.65);
          const shallow=clamp((1-d/36)*(broad+.46)*.88,0,.8);
          const weed=shallow>.03&&!mainRiver?sample(3,3.7):water;
          const green=mainRiver?0:shallow;
          c=water.map((n,j)=>{
            const hues=[mix(31,13,deep),mix(83,40,deep),mix(62,53,deep)];
            return mix(n,weed[j],green)*(.70+.21*(1-deep))+hues[j]*.35;
          });
          if(d<2.2)c=c.map((v,j)=>mix(v,[132,143,112][j],(1-d/2.2)*.43));
        }else{
          const rock=sample(1,4.7),wood=sample(0,2.2);
          const treeCover=clamp((-d-3+broad*2.5)/8,0,1);
          const light=1+Math.sin(x*.029-z*.016)*.115;
          c=rock.map((v,i)=>mix(v*.78,wood[i]*.89,treeCover)*light);
        }
        const i=(py*resolution+px)*4;
        const light=(c[0]*.24+c[1]*.59+c[2]*.17)/255;
        const band=Math.round(light*14)/14;
        const edge=d>0 && d<1.8;
        pixels[i]=edge?32:(band*255+(c[0]-light*255)*1.25);
        pixels[i+1]=edge?68:(band*255+(c[1]-light*255)*1.42);
        pixels[i+2]=edge?66:(band*255+(c[2]-light*255)*1.22);
        pixels[i+3]=255;
      }
    }
    ctx.putImageData(img,0,0);
    return canvas;
  }

  class BoatView {
    constructor(){
      this.chart=null;this.wake=[];this.wakeTimer=0;
      this.tiles=new Map();this.revision=0;
    }
    setArt(materials,boat,house){this.source=materials;this.boat=boat;this.house=house;}
    drawTerrain(ctx,project,w,h,boat,zoom,tilt){
      this.materials??=materialPixels(this.source);
      this.revision++;
      const radius=Math.hypot(w*.50,h*.68/tilt)/zoom+tileSize;
      for(let z=Math.floor((boat.z-radius)/tileSize)*tileSize;z<boat.z+radius;z+=tileSize) {
        for(let x=Math.floor((boat.x-radius)/tileSize)*tileSize;x<boat.x+radius;x+=tileSize) {
          const corners=[project(x,z),project(x+tileSize,z),project(x,z+tileSize),project(x+tileSize,z+tileSize)];
          if(corners.every(p=>p[0]<0)||corners.every(p=>p[0]>w)||corners.every(p=>p[1]<0)||corners.every(p=>p[1]>h))continue;
          const key=x+":"+z;
          if(!this.tiles.has(key))this.tiles.set(key,{image:terrainTile(this.materials,x,z)});
          const tile=this.tiles.get(key);
          tile.used=this.revision;
          ctx.drawImage(tile.image,x-boat.x,z-boat.z,tileSize+.025,tileSize+.025);
        }
      }
      if(this.tiles.size>48) {
        for(const [key,tile] of this.tiles) {
          if(this.tiles.size<=44)break;
          if(tile.used<this.revision-10)this.tiles.delete(key);
        }
      }
    }
    reset(){ this.wake=[];this.wakeTimer=0; }
    draw(ctx,w,h,boat,time,dt){
      const zoom=clamp(Math.min(w,h)/248,1.15,3.95),c=Math.cos(boat.heading),s=Math.sin(boat.heading);
      const baseX=w*.5,baseY=h*.67,tilt=.78;
      const project=(x,z)=>[baseX+((x-boat.x)*c-(z-boat.z)*s)*zoom,
        baseY-((x-boat.x)*s+(z-boat.z)*c)*zoom*tilt];
      ctx.fillStyle="#263d32";ctx.fillRect(0,0,w,h);
      ctx.save();
      ctx.translate(baseX,baseY);ctx.scale(zoom,-zoom*tilt);
      ctx.rotate(boat.heading);ctx.imageSmoothingQuality="medium";
      this.drawTerrain(ctx,project,w,h,boat,zoom,tilt);
      if(Math.hypot(boat.x-cottage.houseX,boat.z-cottage.houseZ)<530){
        const width=39,height=width*this.house.height/this.house.width;
        ctx.save();
        ctx.translate(cottage.houseX-boat.x,cottage.houseZ-boat.z);
        ctx.rotate(Math.PI*.58);
        ctx.scale(1,-1);
        ctx.drawImage(this.house,-width*.5,-height*.5,width,height);
        ctx.restore();
      }
      ctx.restore();

      // Advect glints in world coordinates while the camera follows the hull.
      ctx.lineCap="round";ctx.lineWidth=1;
      for(let i=0;i<226;i++) {
        const gx=Math.floor(boat.x/17)+(i%19)-9,gz=Math.floor(boat.z/18)+Math.floor(i/19)-5;
        const x=gx*17+hash(gx,gz)*16,z=gz*18+hash(gz,gx)*17;
        if(local(x,z).shore<6)continue;
        const wave=(.5+Math.sin(time*1.8+i*.73)*.5)**2;
        if(wave<.23)continue;
        const [a,b]=project(x,z),[u,v]=project(x+3+wave*4,z+.23);
        ctx.strokeStyle="rgba(177,228,211,"+wave*.20+")";
        ctx.beginPath();ctx.moveTo(a,b);ctx.quadraticCurveTo((a+u)*.5,(b+v)*.5-1.4,u,v);ctx.stroke();
      }
      this.wakeTimer+=dt;
      if(Math.abs(boat.speed)>1.4 && this.wakeTimer>.067){
        this.wakeTimer=0;
        this.wake.unshift({x:boat.x-s*2.2,z:boat.z-c*2.2,s,c,age:0,force:Math.min(1,Math.abs(boat.speed)/12)});
      }
      for(const trail of this.wake) {
        trail.age+=dt;
        const span=.48+trail.age*(2.2+trail.force*.91);
        const [x,y]=project(trail.x,trail.z),[a,b]=project(trail.x+trail.c*span,trail.z-trail.s*span);
        const [u,v]=project(trail.x-trail.c*span,trail.z+trail.s*span);
        ctx.strokeStyle="rgba(220,245,232,"+Math.max(0,1-trail.age/2.35)*.37*trail.force+")";ctx.lineWidth=1+2.1*trail.force;
        ctx.beginPath();ctx.moveTo(a,b);ctx.quadraticCurveTo(x,y+6,u,v);ctx.stroke();
        ctx.strokeStyle="rgba(236,250,229,"+Math.max(0,1-trail.age/1.65)*.22*trail.force+")";
        ctx.beginPath();ctx.moveTo(x-2.1,y+2);ctx.quadraticCurveTo(x,y+4.5,x+2.1,y+2);ctx.stroke();
      }
      this.wake=this.wake.filter(p=>p.age<2.35);
      const height=clamp(Math.min(w,h)*.167,78,146);
      const width=height*this.boat.width/this.boat.height;
      ctx.save();
      ctx.shadowColor="#001421b0";ctx.shadowBlur=11;ctx.shadowOffsetY=5;
      ctx.drawImage(this.boat,baseX-width*.5,baseY-height*.53+Math.sin(time*2.4)*1.3,width,height);
      ctx.restore();
      const vignette=ctx.createLinearGradient(0,0,0,h);
      vignette.addColorStop(0,"#0a1a21aa");vignette.addColorStop(.33,"#16282c00");vignette.addColorStop(.78,"#10232000");vignette.addColorStop(1,"#0d181bd0");
      ctx.fillStyle=vignette;ctx.fillRect(0,0,w,h);
      if(Math.hypot(boat.x-cottage.houseX,boat.z-cottage.houseZ)<180) {
        const [x,y]=project(cottage.houseX,cottage.houseZ);
        if(x>80&&x<w-80&&y>100&&y<h-37){
          ctx.font="700 13px system-ui";ctx.textAlign="center";ctx.textBaseline="middle";
          ctx.fillStyle="#132821ed";ctx.beginPath();ctx.roundRect(x-52,y-57,104,23,5);ctx.fill();
          ctx.fillStyle="#eef1b1";ctx.fillText(cottage.name,x,y-45);
        }
      }
    }

    map(canvas,boat){
      this.chart??=overview();
      const g=canvas.getContext("2d"),w=canvas.width,h=canvas.height,scale=Math.min(w/W,h/H);
      const x=(w-W*scale)*.5,z=(h-H*scale)*.5;
      g.fillStyle="#142927";g.fillRect(0,0,w,h);
      g.drawImage(this.chart,x,z,W*scale,H*scale);
      for(const site of sites){
        if(site===cottage)continue;
        g.fillStyle=site.area==="channel"?"#a6ddd1":site.area==="lilies"?"#dce386":"#b1bcab";
        g.beginPath();g.arc(x+site.x*scale,z+site.z*scale,2.2,0,Math.PI*2);g.fill();
      }
      g.strokeStyle="#11251b";g.fillStyle="#fee1a0";g.lineWidth=1.5;
      const dockX=x+cottage.x*scale,dockZ=z+cottage.z*scale;
      g.beginPath();g.moveTo(dockX,dockZ-5);g.lineTo(dockX+5,dockZ);
      g.lineTo(dockX,dockZ+5);g.lineTo(dockX-5,dockZ);g.closePath();g.stroke();g.fill();
      const bx=x+boat.x*scale,bz=z+boat.z*scale;
      g.save();g.translate(bx,bz);g.rotate(-boat.heading);
      g.strokeStyle="#111f16";g.lineWidth=2;g.fillStyle="#f1ee9f";
      g.beginPath();g.moveTo(0,7);g.lineTo(-4.2,-4);g.lineTo(4.2,-4);g.closePath();g.stroke();g.fill();g.restore();
    }
  }
  return {start,sites,local,spot,navigate,BoatView};
})();
