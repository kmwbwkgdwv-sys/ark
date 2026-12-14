// Run with node tests/field.mjs. Deterministic sight, combat and spawn scenarios.
import assert from 'node:assert/strict';
import {G} from '../js/state.js';
import {Creatures} from '../js/creatures.js';
import {SPECIES,calcStats} from '../js/data/species.js';
import {Player} from '../js/player.js';
import {Game} from '../js/game.js';
import {UI} from '../js/ui.js';
import {Input} from '../js/input.js';
import {Build} from '../js/building.js';
import {acquire,habitat,rememberKill,selectThreat} from '../js/ecology.js';
import {observe} from '../js/observation.js';
import {sense} from '../js/wildlife.js';

let seed=2341;
Math.random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
const ray={o:[0,1.5,0],d:[0,0,1]};
const A={code:'A',area:'s',x:0,y:0,z:9,hpf:1},B={...A,code:'B',x:2};
let players=[A,B],wall=false;
G.t=1;G.code='A';G.started=true;
G.game={night:0,playerPositions:()=>players,netCreatureInfo(){},sendTo(){},aimRay:()=>ray,areaOf:()=>'s'};
G.build=new Build();
G.world={zoneAt:()=>null,groundH:()=>0,terrainH:()=>2,slope:()=>.1,waterY:()=>-10,noBuild:()=>false,
  spawns:[],nodesNear:()=>[],raycast:(x,y,z,dx,dy,dz,t)=>wall&&t>2?{t:2}:null};
const cr=G.cr=new Creatures(),p=G.player=new Player();
p.pos={x:0,y:0,z:0};p.dead=false;
const spawn=(sp,id,x=0,z=0,extra={})=>cr.make(sp,x,z,{id,ry:0,lv:1,sex:'F',...extra});
const rex=spawn('rex','r',0,32,{lv:145});
const obs=()=>observe(ray,300,'s',p)?.c;
assert.equal(obs(),rex);
const near=spawn('trike','t',0,15);assert.equal(obs(),near);
near.ko=true;assert.equal(obs(),near);
p.mount=near.id;assert.equal(obs(),rex);p.mount=null;
near.dead=true;assert.equal(obs(),rex);
wall=true;assert(!obs());wall=false;
G.build.set('wall',{x:0,y:0,z:8,t:'stone_wall',r:0});
assert(!obs());G.build.st.clear();G.build.grid.clear();
rex.z=301;assert(!obs());rex.z=32;rex.area='c2';assert(!obs());rex.area='s';
const elements=new Map();
function element(sel){
  if(!elements.has(sel)){
    const classes=new Set(['hidden']);
    elements.set(sel,{dataset:{},classList:{toggle:(k,v)=>v?classes.add(k):classes.delete(k),contains:k=>classes.has(k)},
      setAttribute(k,v){this[k]=v},getAttribute(k){return this[k]}});
  }
  return elements.get(sel);
}
globalThis.document={querySelector:element,body:element('body')};
const ui=G.ui=Object.assign(Object.create(UI.prototype),{modal:element('#modal'),notify(){}});
const input=G.input=Object.assign(Object.create(Input.prototype),{I:{camYaw:0,camPitch:0},press:new Set(['KeyZ']),keys:new Set(),btnHeld:new Set()});
const press=()=>ui.handleKeys(input.poll().ui);
press();assert.equal(p.scope,4);
let fov;
Game.prototype.updateCamera.call({R:{setCamera(...args){fov=args[6]}},world:G.world,fp:false});
assert(Math.abs(fov-G.settings.fov*Math.PI/720)<1e-5);
ui.scopeHud(p);assert.match(element('#scopeInfo').innerHTML,/メス.*Lv 145/);
G.isHost=false;rex.sex='M';G.t+=.1;ui.scopeHud(p);assert.match(element('#scopeInfo').innerHTML,/オス.*Lv 145/);G.isHost=true;
p.updateActions(.016,{});assert.equal(p.scope,4);
ui.handleKeys({scope:true});assert.equal(p.scope,0);
p.mount=near.id;ui.handleKeys({scope:true});assert.equal(p.scope,4);ui.handleKeys({menu:true});assert(!p.scope);p.mount=null;
console.log('PASS: quick scope, Z, 4x, sex, level, guest, occlusion, mount, knockout, range');

cr.list.clear();
const trike=spawn('trike','t'),buddy=spawn('trike','b',5),far=spawn('trike','far',50);
assert.equal(acquire(cr,trike,players,1),null);
cr.damage(trike,45,0,{p:'A'});
assert.equal(trike.target.id,'A');assert.equal(buddy.target.id,'A');assert(!far.target);
cr.damage(trike,1,0,{p:'B'});assert.equal(trike.target.id,'A');
cr.damage(trike,98,0,{p:'B'});assert.equal(trike.target.id,'B');
G.t+=18;selectThreat(cr,trike);assert.equal(trike.threat.size,0);
cr.list.clear();
const hunter=spawn('raptor','h'),prey=spawn('dodo','d',0,3);
assert.equal(acquire(cr,hunter,players,1).id,'d');prey.dead=true;
assert.equal(acquire(cr,hunter,players,1).id,'A');
hunter.target={k:'p',id:'A'};sense(cr,hunter);
wall=true;assert(sense(cr,hunter));assert(hunter.search&&!hunter.target);
G.t+=5;assert(sense(cr,hunter));assert(!hunter.search&&!hunter.target);wall=false;
const mount=spawn('bronto','big',0,8,{tamed:true,rider:'A'});
A.mt='big';assert(!acquire(cr,hunter,[A],1));delete A.mt;
const compy=spawn('compy','co',0,1);
assert(!acquire(cr,compy,[A],1));spawn('compy','co2');spawn('compy','co3');assert(acquire(cr,compy,[A],1));
cr.list.clear();
const attack=spawn('rex','rex',0,0,{w:{me:0}});attack.target={k:'p',id:'A'};attack.dng=0;
let dealt=0;p.hurt=d=>{dealt=d};p.addFx=()=>{};
cr.attack(attack,cr.targetPos(attack.target),calcStats(attack));assert.equal(dealt,62);
attack.w.me=4;cr.attack(attack,cr.targetPos(attack.target),calcStats(attack));assert(Math.abs(dealt-74.4)<.001);
console.log('PASS: neutral herd, aggro switching/decay, small prey, mount size, lost sight, group threshold, base damage and melee scaling');
cr.list.clear();players=[];
const pack=spawn('rex','a',70);
const choice=()=>habitat(cr,0,0,'forest',[['rex',1],['dodo',1]]);
assert(!choice().some(([id])=>id==='rex'));
pack.x=0;rememberKill(cr,pack);cr.list.clear();assert(!choice().length);G.t+=101;assert(choice().length);
cr.rankAt=()=>3;
const n=cr.spawnPack(0,0,'forest','s',null,false,0,3,'raptor');
assert(n>=1&&n<=2);assert.equal(cr.list.size,n);
for(const c of cr.list.values())for(const o of cr.list.values())if(c!==o)assert(Math.hypot(c.x-o.x,c.z-o.z)>=1.8);
assert.equal(cr.spawnPack(0,0,'forest','s',null,false,0,3,'raptor'),0);
console.log('PASS: local population, spawn spacing, pack budget, delayed repopulation');

// Sight along the animated head joint of a long-necked herbivore.
const {Rig}=await import('../js/models.js');
const {creatureModel}=await import('../js/creatures.js');
const {m4,m4Compose}=await import('../js/engine/math.js');
cr.list.clear();
const long=spawn('brachio','neck',0,38);
const model=long.rigKey=creatureModel({mesh:g=>g},long.sp,long.col,false,1);
long.mat=m4();m4Compose(long.mat,0,0,38,0,0,0,long.sc,long.sc,long.sc);
const rig=long.rig=new Rig(model.bones);
rig.rot[3]=-.24;rig.compute();
const head=model.meta.head*16;
const hY=rig.mats[head+13]*long.sc-1.5,hZ=38+rig.mats[head+14]*long.sc;
const len=Math.hypot(hY,hZ);
assert.equal(observe({o:ray.o,d:[0,hY/len,hZ/len]},300,'s',p)?.c,long);
console.log('PASS: animated brachiosaur head');
