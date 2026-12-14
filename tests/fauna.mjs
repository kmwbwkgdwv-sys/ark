// Run with node tests/fauna.mjs from the game root. No graphics context required.
import assert from 'node:assert/strict';
import {Creatures,creatureModel} from '../js/creatures.js';
import {SPECIES} from '../js/data/species.js';
import {shapeFor} from '../js/profiles.js';
import {MP} from '../js/creatureModels.js';
import {G} from '../js/state.js';
import {Rig} from '../js/models.js';

G.world={terrainH:()=>0,groundH:()=>0,waterY:()=>-8};
G.game={night:0};
G.fx={p(){}};
const creatures=new Creatures();
creatures.stomp=()=>{};
creatures.flightBurst=()=>{};
const ids=Object.keys(SPECIES).filter(id=>!shapeFor(id,MP[id]).species);
assert.equal(ids.length,69);
let frames=0;
for(const id of ids){
  const s=SPECIES[id];
  for(const quality of [.7,1.46]){
    const m=creatureModel({mesh:g=>g},id,s.col,quality<1,quality);
    const g=m.mesh;
    assert.equal(m.p.id,id);
    assert(m.bones.length<=28 && m.bones.length>0,id);
    assert(g.vcount>0 && g.i.length%3===0 && g.i.every(i=>i>=0&&i<g.vcount),id);
    assert(g.b.every(b=>b>=0&&(b>>1)<m.bones.length),id);
    for(const a of [g.p,g.n,g.c,g.rest,g.blend,g.fq])if(a)assert(a.every(Number.isFinite),id);
    if(g.blend)for(let i=3;i<g.blend.length;i+=4)assert(g.blend[i]>=0&&g.blend[i]<m.bones.length,id);
    if(quality<1)continue;
    const c=creatures.make(id,0,0,{id,col:s.col});
    c.anim={ph:0,st:[],graze:0,bob:0,sleep:0,idleT:100};
    c.rig=new Rig(m.bones);
    c.dist2=55;
    if(s.fly){c.flying=true;c.y=14;c.anim.air=1}
    for(let i=0;i<=144;i++){
      G.t=i/24;
      c.spdNow=s.fly?7:i<36?0:i<106?Math.min(s.spd[1],6.3):0;
      c.atkT=i>112&&i<127?(127-i)/24:0;
      creatures.animate(c,m,1/24,G.t);
      const mat=c.rig.compute();
      assert(mat.every(Number.isFinite),id+' frame '+i);
      if(m.meta.jawSamples && c.atkT>0 && !c.flying){
        for(let v=0;v<g.vcount;v++){
          const b=g.b[v]>>1;
          if(b!==2 && b!==3)continue;
          const t=b*16;
          const y=mat[t+13]+mat[t+1]*g.p[3*v]+mat[t+5]*g.p[3*v+1]+mat[t+9]*g.p[3*v+2];
          assert(y>=-.002,id+' head at '+i+' height '+y);
        }
      }
      frames++;
    }
  }
}
console.log('PASS: '+ids.length+' species, '+frames+' poses');
