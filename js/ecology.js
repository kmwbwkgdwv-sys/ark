import {G} from './state.js';
import {SPECIES as S} from './data/species.js';
import {visible} from './wildlife.js';

// Counts apply to the local habitat, not to the entire island or to each player.
const apex=new Set(['giga','rex','spino','acro','mosa','krono','yuty']);
const packHunters=new Set(['raptor','direwolf','allo','deinon','troodon','compy','hyaeno','piranha']);
const banks=new Set(['spino','bary','sarco','kapro','castor','otter']);
const neutral=new Set(['trike','stego','ankylo','bronto','mammoth','pachy','rhino','paracer','dimorph','maia','pachyrh','styraco','brachio','saurope','megather','castor','basilo','dimetro']);
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const key=t=>t.k+':'+t.id;
const densityBands={raptor:[2,4],direwolf:[3,5],allo:[3,3],deinon:[2,4],compy:[2,5],parasaur:[2,4],dodo:[2,5],galli:[2,5],trike:[1,3],stego:[1,3],mammoth:[2,3],piranha:[3,5]};
// Local density limits are independent of how many animals travel together.
export function roamingCount(id,random=Math.random){
  const band=densityBands[id]||S[id].pack;
  return !apex.has(id)&&band?.[1]>1&&random()<.09?2:1;
}
export function rememberKill(cr,c){
  if(c.tamed||c.boss||c.area!=='s')return;
  const recent=cr.recentKills??=[];
  recent.push({x:c.x,z:c.z,until:G.t+(apex.has(c.sp)?100:42),r:apex.has(c.sp)?55:28});
  if(recent.length>96)recent.shift();
}
export function habitat(cr,x,z,bk,options){
  const q={x,z},W=G.world,ocean=bk==='ocean';
  cr.recentKills=(cr.recentKills||[]).filter(p=>p.until>G.t);
  if(cr.recentKills.some(p=>distance(p,q)<p.r))return [];
  const counts={},limits={},height=W.terrainH(x,z);
  let hunters=0,big=0,local=0;
  for(const c of cr.list.values()){
    if(c.area!=='s'||c.tamed||c.boss||c.dead||!!S[c.sp].swim!==ocean)continue;
    const d=distance(c,q);
    if(d<Math.max(12,S[c.sp].r*c.sc+8))return [];
    if(d<155&&apex.has(c.sp))big++;
    if(d>94)continue;
    local++;counts[c.sp]=(counts[c.sp]||0)+1;
    if(S[c.sp].temper==='aggressive'&&!neutral.has(c.sp))hunters++;
  }
  if(local>=20)return [];
  const wet=/river|swamp|beach/.test(bk)||height<3||
    [14,-14].some(d=>W.terrainH(x+d,z)<.2||W.terrainH(x,z+d)<.2);
  const out=[];
  for(const [id,base] of options){
    const s=S[id],group=densityBands[id]||s.pack;
    if(!!s.swim!==ocean||s.deep&&height>-20)continue;
    if(apex.has(id)&&big>=(bk.startsWith('abyss')?2:1))continue;
    const predator=s.temper==='aggressive'&&!neutral.has(id);
    const quota=apex.has(id)?1:predator?Math.max(2,group[1]):Math.max(3,group[1]+1);
    const present=counts[id]||0;
    limits[id]=Math.min(quota-present,20-local,predator?(ocean?10:7)-hunters:20);
    if(limits[id]<1)continue;
    let weight=base*(1-present/quota);
    if(banks.has(id))weight*=wet?2.3:.06;
    if(predator&&!ocean)weight*=hunters>=3 ? .32 : 1;
    if(!predator&&bk.includes('beach'))weight*=1.45;
    if(apex.has(id)&&local>=4)weight*=1.27;
    if(weight>0)out.push([id,weight,limits[id]]);
  }
  return out;
}
export function roomFor(cr,id,x,z,players,minDistance){
  const s=S[id],W=G.world,aggressive=s.temper==='aggressive'||s.temper==='territorial';
  if(W.zoneAt(x,z)||cr.nearBase(x,z,30))return false;
  const height=W.terrainH(x,z);
  if(s.swim ? height>(s.deep?-20:-6) : height<.8||W.noBuild(x,z)||W.slope(x,z)>.42)return false;
  if(cr.nearestDist(x,z,players)<(aggressive?60:minDistance))return false;
  if(aggressive&&cr.behindAny(x,z,players,cr.spnCfg().far+10))return false;
  if(aggressive&&s.me>=25&&W.spawns.some(a=>(a.diff||1)<=1&&Math.hypot(x-a.x,z-a.z)<260))return false;
  for(const c of cr.list.values()){
    if(c.area!=='s'||c.dead)continue;
    if(Math.hypot(x-c.x,z-c.z)<Math.max(1.8,s.r*s.sc+S[c.sp].r*c.sc+.65))return false;
  }
  return !cr.recentKills?.some(p=>p.until>G.t&&Math.hypot(p.x-x,p.z-z)<p.r);
}

// Host-only, short-lived attention records. Never put these in a save or snapshot.
export function provoke(cr,c,t,amount,shared=false){
  if(!t||c.ko||c.dead||c.tamed||c.boss||c.rage>0)return;
  const table=c.threat??=new Map(),id=key(t),old=table.get(id);
  const now=G.t;
  const score=Math.min(260,(old?decay(old):0)+(shared?15:30)+Math.min(105,Math.max(0,amount)));
  table.delete(id);
  table.set(id,{ref:{...t},score,at:now});
  if(table.size>12)table.delete(table.keys().next().value);
  if(!shared){
    if(c.restFrom===t.id)c.restUntil=0;
    c.tiredT=0;c.search=null;c.browse=null;
  }
  selectThreat(cr,c);
}
function decay(e){return e.score*Math.pow(.5,(G.t-e.at)/5)}
export function selectThreat(cr,c){
  const table=c.threat;
  if(!table?.size||c.rage>0||c.fleeT>0||c.ko||c.tamed||c.boss)return;
  let best=null,high=c.target?13:0;
  for(const [id,e] of table){
    const p=cr.targetPos(e.ref);
    if(!p||G.t-e.at>16||p.area!==c.area||p.c?.tamed&&!cr.canTargetTame(c,p.c)||
      (e.ref.k==='p'&&c.restFrom===e.ref.id&&c.restUntil>G.t)){
      table.delete(id);continue;
    }
    const d=distance(c,p);
    if(d>98||!visible(c,p))continue;
    const bias=c.target&&key(c.target)===id?1.21:1;
    const value=decay(e)*bias/(1+d/35);
    if(value>high){high=value;best=e.ref}
  }
  if(!best)return;
  if(c.target&&key(best)===key(c.target)){
    c.calmT=Math.max(c.calmT||0,1);
    return;
  }
  c.target={...best};c.huntT=0;c.lostT=0;c.calmT=16;c.search=null;c.lastSight=null;
  c.flankT=0;c.state='chase';c.thinkT=0;
}
export function groupAlert(cr,c,t){
  const range=packHunters.has(c.sp)?32:neutral.has(c.sp)?21:14;
  const p=cr.targetPos(t);
  if(!p)return;
  for(const o of cr.list.values()){
    if(o===c||o.sp!==c.sp||o.tamed||o.dead||o.ko||o.area!==c.area||o.fleeT>0||distance(o,c)>range)continue;
    if(o.restFrom===t.id&&o.restUntil>G.t||!visible(o,p))continue;
    o.sleeping=false;o.graze=0;
    provoke(cr,o,t,6,true);
  }
}
export function acquire(cr,c,players,mult){
  const s=S[c.sp],size=s.r*cr.scaleOf(c);
  if(neutral.has(c.sp)||c.fleeT>0||c.state==='return'&&distance(c,c.home)>15)return null;
  if(s.temper!=='aggressive'&&s.temper!=='territorial')return null;
  const territorial=s.temper==='territorial'&&c.sp!=='argent'||c.sp==='kentro';
  if(c.sp==='compy'&&!c.packBuff){
    let n=0;
    for(const o of cr.list.values())if(o.sp===c.sp&&!o.tamed&&!o.ko&&!o.dead&&o.area===c.area&&distance(o,c)<16)n++;
    if(n<3)return null;
  }
  const range=territorial?5+size*2:(16+size*5+(c.alpha?15:0)+(c.packLead?8:0))*mult;
  const fx=Math.sin(c.ry||0),fz=Math.cos(c.ry||0);
  let best=null,high=0;
  function consider(o,ref,player){
    if(!o||o===c||o.dead||o.downed||o.area!==c.area||o.amb==='bury')return;
    const d=distance(c,o);
    if(d>=range||ref.id===c.restFrom&&c.restUntil>G.t&&d>s.r+2)return;
    if(s.swim&&!(player?o.inWater:S[o.sp].swim||o.swimming))return;
    if(!s.swim&&!s.amph&&!s.fly){
      if(!player&&S[o.sp].swim||o.inWater&&G.world.terrainH(o.x,o.z)<-2.5)return;
      if(o.y-c.y>6+s.h*.5)return;
    }
    const rear=(o.x-c.x)*fx+(o.z-c.z)*fz<-.25*d;
    if(d>range*(rear?.63:1)*(o.crouch?.44:1))return;
    const prey=player ? .46 : S[o.sp].r*cr.scaleOf(o);
    if(!player&&!territorial&&!c.alpha&&!apex.has(c.sp)&&prey>size*(c.packBuff?2.4:1.73))return;
    const hunger=player||o.tamed?1:1.05+.31*(c.hunger||0);
    const score=hunger*(o.ko?1.13:1)*(player?1.15-.3*(o.hpf??1):1)/(3+d+prey*1.6);
    if(score<=high||!visible(c,o))return;
    best=ref;high=score;
  }
  for(const p of players){
    if(p.dead||p.downed||p.area!==c.area)continue;
    const mount=p.mt&&cr.get(p.mt);
    if(mount)consider(mount,{k:'c',id:mount.id},false);
    else consider(p,{k:'p',id:p.code},true);
  }
  if(!territorial&&s.diet==='carn'&&!(c.fedT>0||c.tiredT>0)){
    for(const o of cr.list.values()){
      if(o.sp===c.sp&&!o.tamed||o.boss||o.dead||o.ko||o.area!==c.area||Math.abs(o.x-c.x)>range||Math.abs(o.z-c.z)>range)continue;
      if(o.tamed?!cr.canTargetTame(c,o):S[o.sp].diet==='carn'&&!apex.has(c.sp))continue;
      if(!o.tamed&&S[o.sp].diet==='carn'&&S[o.sp].r*o.sc>size*.61)continue;
      consider(o,{k:'c',id:o.id},false);
    }
  }
  if(best&&territorial)c.calmT=10;
  return best;
}
