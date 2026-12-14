import {clearView} from './observation.js';
import {SPECIES as S} from './data/species.js';
import {G} from './state.js';
export const land=c=>!c.tamed&&!c.boss&&c.area==='s'&&!S[c.sp].fly&&!S[c.sp].swim;
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
export function visible(c,p){
  if(!p)return false;
  if(c.boss||c.tamed)return true;
  if(p.area && c.area!==p.area)return false;
  const a=S[c.sp],b=p.c||p;
  const y=c.y+(a.swim?0:a.h*c.sc*.69);
  const ty=p.y+(b.sp?(S[b.sp].swim?0:S[b.sp].h*b.sc*.52):p.t?0.3:1.02);
  const ray=[p.x-c.x,ty-y,p.z-c.z],len=Math.hypot(...ray);
  if(len<.2)return true;
  if(G.world.raycast)return clearView([c.x,y,c.z],ray.map(q=>q/len),len-.1,c.area);
  // Small terrain-only simulation worlds.
  for(let i=1;i<len;i+=1.5)if(G.world.terrainH(c.x+ray[0]*i/len,c.z+ray[2]*i/len)>y+ray[1]*i/len+.25)return false;
  return true;
}
export function sense(cr,c){
  if(c.boss||c.tamed||c.rage>0)return false;
  const s=S[c.sp];
  if(c.target){
    c.browse=null;
    const p=cr.targetPos(c.target);
    if(!p)return false;
    if(visible(c,p)){c.lastSight={id:c.target.id,x:p.x,z:p.z};return false}
    if(c.lastSight?.id===c.target.id){c.search={...c.lastSight,until:G.t+4.6,ref:c.target};}
    c.target=null;c.warnT=0;c.hadTarget=false;
  }
  if(c.search){
    const q=c.search,p=cr.targetPos(q.ref);
    if(p&&p.area===c.area&&distance(c,p)<90&&visible(c,p)){c.target=q.ref;c.search=null;return false}
    if(G.t<q.until&&p){c.goal=q;c.state=distance(c,q)>2?'run':'idle';return true}
    c.search=null;c.lastSight=null;c.threat=null;c.state='return';c.goal={...c.home};return true;
  }
  if(!land(c)||s.diet!=='herb'||c.fleeT>0||G.t<(c.scanAt||0))return false;
  c.scanAt=G.t+.6+Math.random()*.4;
  for(const o of cr.list.values()){
    if(o.dead||o.ko||o.sleeping||!land(o)||S[o.sp].diet!=='carn'||S[o.sp].temper!=='aggressive')continue;
    const d=distance(c,o);
    if(d>13+S[o.sp].r*5||(!o.target&&o.fedT>0)||S[o.sp].r<s.r*.38||!visible(c,o))continue;
    c.graze=0;c.browse=null;
    if(s.temper==='territorial'){
      const a=Math.atan2(o.x-c.x,o.z-c.z);
      c.ry+=Math.atan2(Math.sin(a-c.ry),Math.cos(a-c.ry))*.65;
      if(d<6+s.r*2||o.target?.id===c.id){c.target={k:'c',id:o.id};cr.startWarn(c);c.state='chase'}
      else {c.state='idle';c.goal=null}
      c.scanAt=G.t+.25;return true;
    }
    for(const b of cr.list.values())if(b.sp===c.sp&&land(b)&&!b.dead&&!b.ko&&distance(c,b)<24){
      b.fleeFrom={x:o.x,z:o.z};b.fleeT=4+Math.random()*3;b.sleeping=false;b.browse=null;b.graze=0;b.state='flee';
    }
    return true;
  }
  return false;
}
export function browse(cr,c){
  if(!land(c)||S[c.sp].diet!=='herb'||c.graze>0)return false;
  if(!c.browse&&G.t>=(c.nextFeed||0)){
    c.nextFeed=G.t+13+Math.random()*20;
    let r=15;
    for(const b of G.world.nodesNear(c.x,c.z,r)){
      const d=distance(c,b);
      if((b.t==='bush'||b.t==='fiberplant')&&!b.dead&&d<r&&Math.abs(b.y-c.y)<d*.6+.4&&visible(c,b)){
        r=d;c.browse=b;c.until=G.t+8;
      }
    }
  }
  const b=c.browse;if(!b)return false;
  if(b.dead||G.t>c.until){c.browse=null;return false}
  if(distance(c,b)>Math.max(1.65,S[c.sp].r*c.sc*1.9)){c.state='walk';c.goal={x:b.x,z:b.z}}
  else{c.graze=3+Math.random()*3;c.state='idle';c.goal=null;c.browse=null}
  return true;
}
export function recruit(cr,c){
  if(!land(c)||!['raptor','direwolf','allo','deinon','troodon','compy','hyaeno'].includes(c.sp)||c.hadTarget)return;
  const p=cr.targetPos(c.target);
  for(const b of cr.list.values())if(b!==c&&b.sp===c.sp&&land(b)&&!b.dead&&!b.ko&&!b.target&&!b.sleeping&&!(b.fedT>0)&&distance(b,c)<22&&p&&!(b.restUntil>G.t&&b.restFrom===c.target.id)&&visible(b,p)){
    b.target={...c.target};b.state='chase';b.hadTarget=true;cr.startWarn(b);
  }
}
