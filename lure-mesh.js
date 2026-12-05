"use strict";

window.RiverLures = (() => {
  const TAU=Math.PI*2;
  const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
  const lerp=(a,b,t)=>a+(b-a)*t;
  const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
  const subtract=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]];
  function unit(v) {
    const scale=Math.hypot(...v) || 1;
    return [v[0]/scale,v[1]/scale,v[2]/scale];
  }

  const colors={
    brass:{base:[121,135,91],shine:.68},
    steel:{base:[144,176,170],shine:.92},
    hook:{base:[61,91,95],shine:1.15},
    olive:{base:[111,138,62],shine:.34},
    softBack:{base:[126,79,34],shine:.16},
    softSide:{base:[207,152,71],shine:.23},
    softBelly:{base:[235,190,111],shine:.26},
    rib:{base:[148,99,47],shine:.19},
    dark:{base:[30,43,40],shine:.29},
    gold:{base:[202,187,123],shine:.58},
    pupil:{base:[22,28,27],shine:.49},
    green:{base:[50,94,82],shine:.35},
    silver:{base:[181,211,194],shine:.61},
    pearl:{base:[224,223,182],shine:.51},
    throat:{base:[211,121,65],shine:.30},
    gill:{base:[90,138,113],shine:.41},
    clear:{base:[157,219,213],shine:.89,alpha:.71}
  };
  const radial=(y,on)=>y>.50?on[0]:y>-.50?on[1]:on[2];

  class Mesh {
    constructor(anchor,hold) {
      this.anchor=anchor;
      this.hold=hold;
      this.vertices=[];
      this.faces=[];
      this.pivots={};
    }
    point(v,group="body") {
      this.vertices.push({v,group});
      return this.vertices.length-1;
    }
    face(a,b,c,material){this.faces.push([a,b,c,colors[material]]);}
    quad(a,b,c,d,material){this.face(a,b,c,material);this.face(a,c,d,material);}
    profile(sections,material,sides=12,group="body"){
      const rings=sections.map(([x,y,z,ry,rz])=>Array.from({length:sides},(_,j)=>{
        const phi=j/sides*TAU;
        return this.point([x,y+Math.sin(phi)*ry,z+Math.cos(phi)*rz],group);
      }));
      for(let i=0;i<rings.length-1;i++){
        for(let j=0;j<sides;j++) {
          const k=(j+1)%sides;
          const color=typeof material==="function"?material(Math.sin((j+.5)/sides*TAU),i):material;
          this.quad(rings[i][j],rings[i+1][j],rings[i+1][k],rings[i][k],color);
        }
      }
      for(const [i,reversed] of [[0,false],[rings.length-1,true]]) {
        const ring=rings[i];
        const [x,y,z]=sections[i];
        const center=this.point([x,y,z],group), color=typeof material==="function"?material(0,i):material;
        for(let j=0;j<sides;j++) this.face(center,ring[reversed?(j+1)%sides:j],ring[reversed?j:(j+1)%sides],color);
      }
    }
    ball([x,y,z],[rx,ry,rz],mat,sides=10,group="body"){
      const rows=Array.from({length:6},(_,i)=>{
        const a=i/5*Math.PI;
        return[x-Math.cos(a)*rx,y,z,Math.max(.001,Math.sin(a)*ry),Math.max(.001,Math.sin(a)*rz)];
      });
      this.profile(rows,mat,sides,group);
    }
    tube(points,r,mat,group="body"){
      const rings=points.map((point,j)=>{
        const tangent=unit(subtract(points[Math.min(j+1,points.length-1)],points[Math.max(0,j-1)]));
        const side=unit(cross(tangent,Math.abs(tangent[2])>.87?[0,1,0]:[0,0,1]));
        const up=cross(tangent,side);
        const radius=Array.isArray(r)?r[j]:r;
        return Array.from({length:5},(_,i)=>{
          const a=i/5*TAU;
          return this.point(point.map((p,k)=>p+(side[k]*Math.cos(a)+up[k]*Math.sin(a))*radius),group);
        });
      });
      for(let i=0;i<rings.length-1;i++) for(let j=0;j<5;j++){
        const k=(j+1)%5;
        this.quad(rings[i][j],rings[i][k],rings[i+1][k],rings[i+1][j],mat);
      }
    }
    eye(x,y,z,r){
      const side=Math.sign(z);
      this.ball([x,y,z],[r,r,r*.40],"dark",8);
      this.ball([x,y,z+side*r*.29],[r*.81,r*.80,r*.30],"gold",8);
      this.ball([x-r*.12,y+r*.04,z+side*r*.54],[r*.47,r*.46,r*.18],"pupil",8);
    }
    ring(x,y,z,r,plane,group="body"){
      const loops=Array.from({length:10},(_,i)=>{
        const a=i/9*TAU;
        return plane==="xz"?[x+Math.cos(a)*r,y,z+Math.sin(a)*r]:[x+Math.cos(a)*r,y+Math.sin(a)*r,z];
      });
      this.tube(loops,.0055,"steel",group);
    }
    treble(x,y,group) {
      this.pivots[group]=[x,y,0];
      this.ring(x,y-.015,0,.025,"xy",group);
      for(let i=0;i<3;i++) {
        const alpha=i*TAU/3, edge=(r,dy)=>[x+Math.cos(alpha)*r,y+dy,Math.sin(alpha)*r];
        this.tube([edge(0,-.030),edge(.007,-.119),edge(.035,-.173),edge(.085,-.187),
          edge(.111,-.156),edge(.107,-.113),edge(.087,-.094)], [.0073,.0071,.007,.0065,.006,.0048,.0018],"hook",group);
        this.tube([edge(.103,-.117),edge(.080,-.128)], [.004,.0015],"steel",group);
      }
    }
  }

  function paddleMesh(){
    const mesh=new Mesh([-.557,.128,0],[-.493,.011,0]);
    mesh.ball([-.508,0,0],[.131,.104,.103],"olive",12);
    for(const side of [-1,1])mesh.eye(-.568,.018,side*.080,.030);
    mesh.ring(-.557,.128,0,.029,"xy");
    const body=[
      [-.432,-.008,0,.082,.075],[-.38,-.008,0,.091,.079],[-.31,-.008,0,.093,.081],
      [-.22,-.012,0,.083,.072],[-.135,-.013,0,.071,.066],[-.049,-.019,0,.062,.056],
      [.06,-.020,0,.056,.044],[.15,-.012,0,.046,.038],[.24,-.008,0,.039,.030],
      [.33,-.004,0,.028,.023],[.45,.002,0,.021,.019],[.56,.007,0,.017,.016],
      [.626,.008,0,.014,.016]
    ];
    mesh.profile(body,(y,i)=>i===10?"rib":radial(y,["softBack","softSide","softBelly"]),14,"soft");
    for(let i=0;i<10;i++){
      const x=-.337+i*.061,y=-.013,w=lerp(.082,.043,i/10);
      const curve=Array.from({length:8},(_,j)=>{
        const a=.075+j/7*Math.PI*1.86;
        return[x+Math.sin(a)*.016,y+Math.sin(a)*w,Math.cos(a)*w*.86];
      });
      mesh.tube(curve,.0041,"rib","soft");
    }
    mesh.profile([[.58,.009,0,.017,.017],[.634,.018,0,.103,.067],[.69,.015,0,.110,.075],
      [.705,.014,0,.079,.052]], y=>radial(y,["softBack","softSide","softBelly"]),12,"soft");
    mesh.tube([[-.42,.048,0],[-.35,.117,0],[-.19,.175,0],[.035,.168,0],
      [.13,.129,0],[.131,.103,0],[.064,.091,0]], [.010,.010,.009,.009,.008,.006,.0016],"hook");
    mesh.tube([[.104,.111,0],[.133,.083,0]],[.005,.0014],"steel");
    return mesh;
  }

  function jerkMesh(){
    const mesh=new Mesh([-.689,-.003,0],[-.539,-.016,0]);
    mesh.profile([
      [-.631,-.012,0,.018,.015],[-.579,-.010,0,.061,.044],[-.51,-.003,0,.085,.058],
      [-.395,.004,0,.105,.073],[-.24,.011,0,.109,.077],[-.076,.017,0,.102,.073],
      [.10,.017,0,.092,.064],[.25,.017,0,.075,.052],[.401,.014,0,.049,.038],
      [.522,.003,0,.024,.020],[.58,-.004,0,.013,.013]
    ],(y,i)=>y>.49?"green":y>.01?"silver":y>-.90?"pearl":i<4?"throat":"pearl",16);
    for(const side of [-1,1]){
      mesh.eye(-.502,.023,side*.052,.038);
      mesh.tube([[-.38,.071,side*.058],[-.333,.031,side*.069],[-.321,-.027,side*.070],[-.366,-.067,side*.058]],.0045,"gill");
      for(let i=0;i<5;i++){
        const x=-.28+i*.121;
        mesh.tube([[x,.086-i*.005,side*(.064-i*.003)],[x+.023,.036,side*(.076-i*.004)],
          [x+.046,.008,side*(.078-i*.004)]],.0047,"gill");
      }
    }
    const bill=[[-.56,-.058,-.055],[-.56,-.058,.055],[-.775,-.163,.082],[-.811,-.177,.050],[-.811,-.177,-.050],[-.775,-.163,-.082]]
      .map(point=>mesh.point(point));
    for(let i=1;i<bill.length-1;i++)mesh.face(bill[0],bill[i],bill[i+1],"clear");
    mesh.ring(-.689,-.003,0,.027,"xy");
    mesh.treble(-.170,-.092,"bellyHook");
    mesh.treble(.543,-.020,"tailHook");
    return mesh;
  }

  function bladeJig(){
    const mesh=new Mesh([-.62,.118,0],[-.43,.027,0]);
    mesh.ring(-.62,.118,0,.032,"xy");
    mesh.ball([-.48,-.01,0],[.15,.098,.104],"silver");
    mesh.ball([-.522,.024,.079],[.031,.031,.022],"dark",8);
    mesh.ball([-.522,.024,-.079],[.031,.031,.022],"dark",8);
    mesh.pivots.blade=[-.566,.075,0];
    mesh.profile([[-.724,.14,0,.041,.036],[-.654,.107,0,.095,.084],[-.575,.074,0,.081,.093],
      [-.521,.054,0,.021,.040]],"steel",9,"blade");
    mesh.profile([[-.37,-.022,0,.083,.09],[-.09,-.02,0,.065,.07],[.20,-.032,0,.036,.05],
      [.53,-.045,0,.016,.018],[.62,-.042,0,.041,.063]],"pearl",10,"soft");
    mesh.tube([[-.36,.021,0],[-.16,.12,0],[.06,.16,0],[.206,.134,0],[.155,.085,0]],.010,"hook");
    return mesh;
  }

  function spinner(){
    const mesh=new Mesh([-.413,.157,0],[-.13,-.083,0]);
    mesh.ring(-.413,.157,0,.026,"xy");
    mesh.tube([[-.41,.157,0],[-.229,-.108,0],[.085,-.102,0]],.0072,"steel");
    mesh.tube([[-.41,.157,0],[-.075,.304,0],[.531,.254,0]],.0072,"steel");
    mesh.pivots.spinner=[.368,.252,0];
    mesh.ball([.379,.258,0],[.20,.033,.083],"gold",11,"spinner");
    mesh.ball([-.242,-.09,0],[.158,.11,.106],"olive");
    for(let i=0;i<11;i++){
      const t=i/11*TAU;
      mesh.tube([[-.16,-.09+Math.cos(t)*.065,Math.sin(t)*.078],
        [.12,-.108+Math.cos(t)*.099,Math.sin(t)*.10],[.32+i*.02,-.13+Math.cos(t)*.062,Math.sin(t)*.063]],
        [.017,.013,.004],i%3?"pearl":"olive","soft");
    }
    mesh.tube([[-.13,-.067,0],[.25,-.08,0],[.401,-.050,0],[.386,.026,0],[.306,.059,0]],.011,"hook");
    return mesh;
  }

  function spoon(){
    const mesh=new Mesh([-.642,.04,0],[-.54,.019,0]);
    mesh.ring(-.642,.04,0,.035,"xy");
    mesh.profile([[-.604,.020,0,.026,.03],[-.44,.015,0,.044,.12],[-.23,-.032,0,.035,.17],
      [.037,-.048,0,.030,.18],[.29,-.023,0,.040,.127],[.46,.036,0,.019,.031]],
      y=>y>.19?"silver":y>-.2?"gold":"throat",12);
    mesh.treble(.491,.028,"tailHook");
    return mesh;
  }

  class Renderer {
    constructor(){
      this.meshes=[paddleMesh(),jerkMesh(),bladeJig(),spinner(),spoon()];
    }

    draw(g,x,y,width,lure,pose) {
      const mesh=this.meshes[Number(lure)];
      const {yaw=0,pitch=0,roll=0,time=0,speed=0,held=false}=pose;
      const cosY=Math.cos(yaw),sinY=Math.sin(yaw),cosP=Math.cos(pitch),sinP=Math.sin(pitch);
      const cosR=Math.cos(roll),sinR=Math.sin(roll);
      function rotate([px,py,pz]){
        const ry=py*cosR-pz*sinR,rz=py*sinR+pz*cosR;
        const ax=px*cosP-ry*sinP,ay=px*sinP+ry*cosP;
        return[ax*cosY+rz*sinY,ay,-ax*sinY+rz*cosY];
      }
      const anchor=rotate(held?mesh.hold:mesh.anchor), zoom=width*.88;
      const anchorScale=zoom/(1+anchor[2]*.16);
      const originX=x-anchor[0]*anchorScale,originY=y+anchor[1]*anchorScale;
      const points=mesh.vertices.map(({v,group})=>{
        let [px,py,pz]=v;
        if(group==="soft" && px>.11){
          const tail=clamp((px-.11)/.60,0,1);
          const wag=Math.sin(time*(9+speed*16)-px*9);
          pz+=tail*tail*wag*(.080+speed*.252);
          py+=tail*.030*Math.cos(time*(8+speed*13)-px*11);
          px-=Math.abs(wag)*tail*tail*.023;
        }
        const pivot=mesh.pivots[group];
        if(pivot){
          const hinge=group==="spinner"?time*(2+speed*34):
            Math.sin(time*(group==="blade"?29:9.5)+(group==="bellyHook"?0:1))*(.17+speed*.13)+pitch*.45;
          const ty=py-pivot[1], tz=pz-pivot[2], c=Math.cos(hinge),s=Math.sin(hinge);
          py=ty*c-tz*s+pivot[1];pz=ty*s+tz*c+pivot[2];
        }
        const point=rotate([px,py,pz]), s=zoom/(1+point[2]*.16);
        return {p:point,x:originX+point[0]*s,y:originY-point[1]*s};
      });
      const faces=[];
      for(const [a,b,c,mat] of mesh.faces) {
        const A=points[a],B=points[b],C=points[c];
        const area=(B.x-A.x)*(C.y-A.y)-(B.y-A.y)*(C.x-A.x);
        if(mat.alpha?Math.abs(area)<.1:area<.12)continue;
        faces.push({A,B,C,mat,z:(A.p[2]+B.p[2]+C.p[2])/3});
      }
      faces.sort((a,b)=>b.z-a.z);
      for(const {A,B,C,mat} of faces){
        const n=unit(cross(subtract(B.p,A.p),subtract(C.p,A.p)));
        const d=n[0]*-.32+n[1]*.59+n[2]*-.74;
        const diffuse=Math.abs(d)>.66?1.11:Math.abs(d)>.33?.92:.69;
        const spec=(Math.abs(d)>.85?1:0)*mat.shine*53;
        const [r,gc,b]=mat.base.map((u,i)=>clamp((u*diffuse+spec)*(i===2?1.01:1),0,255)|0);
        g.fillStyle=mat.alpha?`rgba(${r},${gc},${b},${mat.alpha})`:`rgb(${r},${gc},${b})`;
        g.beginPath();g.moveTo(A.x,A.y);g.lineTo(B.x,B.y);g.lineTo(C.x,C.y);g.closePath();
        g.fill();
        // Paint shared edges in the same shade to prevent antialias seams at small sizes.
        if(!mat.alpha){g.strokeStyle=g.fillStyle;g.lineWidth=.52;g.stroke();}
      }
      if(held){
        const tie=rotate(mesh.anchor),scale=zoom/(1+tie[2]*.16);
        return [originX+tie[0]*scale,originY-tie[1]*scale];
      }
    }
  }
  return Renderer;
})();
