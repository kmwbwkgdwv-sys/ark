// Run with node tests/poses.mjs. Exercise the game rig and skinning on flat ground.
import assert from 'node:assert/strict';
import {Creatures,creatureModel} from '../js/creatures.js';
import {SPECIES} from '../js/data/species.js';
import {shapeFor} from '../js/profiles.js';
import {MP} from '../js/creatureModels.js';
import {G} from '../js/state.js';
import {Rig} from '../js/models.js';
G.world={terrainH:()=>0,groundH:()=>0,waterY:()=>-8};
G.game={night:0};
const animals=new Creatures();
animals.stomp=()=>{};
const species=Object.keys(SPECIES).filter(k=>shapeFor(k,MP[k])?.species);
assert.equal(species.length,20);
let frames=0;
for(const id of species){
  const m=creatureModel({mesh:g=>g},id,SPECIES[id].col,false,1.3);
  const c=animals.make(id,0,0,{id,col:SPECIES[id].col});
  c.anim={ph:0,st:[],graze:0,bob:0,sleep:0};c.rig=new Rig(m.bones);c.dist2=55;
  for(let i=0;i<144;i++){
    G.t=i/24;
    c.spdNow=i<36?0:i<106?6.9:0;
    c.atkT=i>112&&i<127?(127-i)/24:0;
    animals.animate(c,m,1/24,G.t);
    const matrices=c.rig.compute();
    assert(matrices.every(Number.isFinite),id+' frame '+i);
    if(i===0 && id==='rex')assert(c.rig.rot[6]>.5);
    if(c.atkT>0){
      const g=m.mesh;
      for(let j=0;j<g.vcount;j++){
        const bone=g.b[j]>>1;
        if(bone!==2&&bone!==3)continue;
        const k=bone*16;
        const height=matrices[k+13]+matrices[k+1]*g.p[3*j]+matrices[k+5]*g.p[3*j+1]+matrices[k+9]*g.p[3*j+2];
        if(height<-.002)assert.fail(id+' head below floor at '+i+': '+height);
      }
    }
    frames++;
  }
}
console.log('PASS: '+species.length+' species, '+frames+' poses');
