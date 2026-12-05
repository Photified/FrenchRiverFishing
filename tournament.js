"use strict";

window.FishingTournament = (() => {
  const sessionLength=300;
  const species={
    smallmouth:{id:"smallmouth",name:"Smallmouth",minWeight:.62,weightRange:5.45,trophy:5.1,size:.99,runForce:1.0,preferred:[0,1,3],depth:2.0},
    perch:{id:"perch",name:"Yellow Perch",minWeight:.18,weightRange:1.61,trophy:1.42,size:.74,runForce:.71,preferred:[2,4,0],depth:2.25},
    walleye:{id:"walleye",name:"Walleye",minWeight:1.02,weightRange:8.05,trophy:7.0,size:1.1,runForce:1.06,preferred:[2,4,0],bottomClearance:.48},
    pike:{id:"pike",name:"Northern Pike",minWeight:1.28,weightRange:14.8,trophy:12.5,size:1.28,runForce:1.18,preferred:[3,1,0],depth:2.35}
  };
  const habitats={
    channel:{name:"Deep channel",weights:{walleye:67,perch:19,pike:9,smallmouth:5}},
    lilies:{name:"Weeds and lily pads",weights:{smallmouth:52,pike:32,perch:14,walleye:2}},
    cove:{name:"Sheltered cove",weights:{perch:55,pike:23,smallmouth:18,walleye:4}},
    narrows:{name:"Rock and timber",weights:{smallmouth:47,walleye:26,pike:15,perch:12}},
    cottage:{name:"Dock and granite",weights:{smallmouth:51,perch:32,pike:12,walleye:5}}
  };
  const competitors=[
    {name:"Maya Chen",pace:3,skill:1.09},{name:"Cole Fraser",pace:3,skill:1.03},
    {name:"Ren Beaulieu",pace:2,skill:.98},{name:"Jamie Hart",pace:2,skill:.84}
  ];
  const best=entries=>[...entries].sort((a,b)=>b.weight-a.weight).slice(0,3);
  const weight=entries=>best(entries).reduce((total,fish)=>total+fish.weight,0);
  function choose(weights,random=Math.random) {
    let ticket=random()*Object.values(weights).reduce((sum,n)=>sum+n,0);
    for(const [key,value] of Object.entries(weights)) {
      ticket-=value;
      if(ticket<0)return species[key];
    }
    return species.smallmouth;
  }

  class Tournament {
    constructor(target,random=Math.random) {
      this.target=species[target]?target:"open";
      this.random=random;
      this.session=0;
      this.history=[];
      this.next();
    }
    next() {
      this.session++;
      this.player=[];
      this.field=competitors.map(angler=>{
        const plan=[];
        const opportunities=angler.pace+(this.random()>.73?1:0);
        for(let i=0;i<opportunities;i++){
          const kind=species[this.target]??choose({smallmouth:36,perch:34,walleye:18,pike:12},this.random);
          const weight=Math.max(kind.minWeight,kind.minWeight+this.random()**2.45*kind.weightRange*angler.skill);
          const time=46+i*(225/opportunities)+this.random()*41;
          plan.push({kind:kind.id,weight:Math.round(weight*100)/100,time});
        }
        return {name:angler.name,plan,catches:[]};
      });
    }
    get label(){return this.target==="open"?"Open species":species[this.target].name;}
    qualifies(kind){return this.target==="open"||this.target===kind;}
    record(entry) {
      if(!this.qualifies(entry.kind))return false;
      this.player.push(entry);
      return best(this.player).includes(entry);
    }
    advance(seconds) {
      for(const angler of this.field) {
        while(angler.plan.length && angler.plan[0].time<=seconds)angler.catches.push(angler.plan.shift());
      }
    }
    standings() {
      const standings=[{name:"You",player:true,weight:weight(this.player)},...this.field.map(a=>({name:a.name,weight:weight(a.catches)}))];
      for(const angler of standings) for(const past of this.history) angler.weight+=past.totals[angler.name]??0;
      return standings.sort((a,b)=>b.weight-a.weight);
    }
    finish() {
      this.advance(sessionLength);
      const session={fish:best(this.player),weight:weight(this.player),standings:this.standings(),
        totals:Object.fromEntries([["You",weight(this.player)],...this.field.map(a=>[a.name,weight(a.catches)])])};
      this.history.push(session);
      return session;
    }
  }
  return {Tournament,species,habitats,choose,sessionLength,best,weight};
})();
