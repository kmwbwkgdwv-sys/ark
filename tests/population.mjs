import {World} from '../js/world.js';
import {G} from '../js/state.js';
import {SPECIES as S} from '../js/data/species.js';
import {Build} from '../js/building.js';
import {Creatures} from '../js/creatures.js';
import assert from 'node:assert/strict';
let seed=202601;
Math.random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
G.t=50; const w=G.world=new World();
G.build=new Build();
let players=[];
G.game={night:.1,playerPositions:()=>players,netCreatureInfo(){},now:()=>0};
const all=w.spawns.map((q,i)=>({...q,area:'s',code:String(i),ry:.5}));
function run(pls){
 players=pls;const cr=G.cr=new Creatures();
 for(let i=0;i<14;i++)cr.playerSpawnTick(true);
 cr.denTick();
 let predators=0;
 for(const c of cr.list.values()){
  const d=cr.nearestDist(c.x,c.z,players);
  const s=S[c.sp],angry=['aggressive','territorial'].includes(s.temper);
  if(angry)predators++;
  assert(d>=(angry?60:25));
  if(s.swim)assert(w.terrainH(c.x,c.z)<=-6);
  else assert(w.terrainH(c.x,c.z)>=.8);
  if(angry&&s.me>=25)assert(w.spawns.every(o=>o.diff>1||Math.hypot(o.x-c.x,o.z-c.z)>=260));
 }
 const linked=[...cr.list.values()].filter(c=>c.herd);
 assert.equal(new Set(linked.map(c=>c.herd)).size,linked.length);
 for(const c of linked)assert(cr.get(c.herd)&&!cr.get(c.herd).herd);
 console.log('solo',cr.list.size-2*linked.length,'pairs',linked.length,'players',players.map(p=>p.code).join(','),'wild',cr.list.size,'predators',predators,'species',new Set([...cr.list.values()].map(c=>c.sp)).size);
 assert(cr.list.size>5 && cr.list.size<=cr.spnCfg().world)
}
for(const p of all)run([p]);run(all)
