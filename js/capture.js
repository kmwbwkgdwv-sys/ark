import {G} from './state.js';
import {SPECIES} from './data/species.js';
import {clearView} from './observation.js';

export function touchCapture(){
  const i=G.input;
  return !!(i?.touch && (!i.mouse || (i.lastTouch>0 && performance.now()-i.lastTouch<900)));
}
export function canBind(c,scale){
  const s=SPECIES[c.sp];
  return (s.r*scale<1.9 || (s.fly && s.r<2.5)) && !s.boss && !(c.alpha && s.r>1.2);
}
export function unobstructed(o,x,y,z,area){
  const dx=x-o[0],dy=y-o[1],dz=z-o[2],l=Math.hypot(dx,dy,dz);
  return !l || clearView(o,[dx/l,dy/l,dz/l],l,area);
}
// Only the initial touch selection is assisted. Never follow an animal in flight.
export function captureTarget(p,{o,d},range=30){
  const area=G.game.areaOf(p.pos.x,p.pos.z);
  const hand=[p.pos.x,p.pos.y+1.6,p.pos.z];
  let score=Infinity,best=null;
  for(const c of G.cr.list.values()){
    if(c.dead || c.rider===G.code || c.id===p.carriedBy || c.amb==='bury' || c.area!==area)continue;
    const x=c.x-o[0],z=c.z-o[2],s=SPECIES[c.sp],sc=G.cr.scaleOf(c);
    const cy=c.y+s.h*sc*.5,y=cy-o[1];
    const t=x*d[0]+y*d[1]+z*d[2];
    if(t<=(G.game.camDist||0)+.3)continue;
    const r=Math.max(s.r,s.h*.45)*sc,margin=Math.min(1.25,.32+t*.065);
    const offset=Math.sqrt(Math.max(0,x*x+y*y+z*z-t*t));
    if(offset>r+margin)continue;
    const eligible=!c.tamed && !c.ko && canBind(c,sc);
    if(!eligible && offset>r)continue;
    // A direct sighting takes precedence, even if it cannot be captured.
    const rank=offset<=r ? t-Math.sqrt(r*r-offset*offset) : 100+(offset-r)/margin+t*.007;
    if(rank>=score || Math.hypot(c.x-hand[0],cy-hand[1],c.z-hand[2])>range)continue;
    if(!unobstructed(o,c.x,cy,c.z,area) || !unobstructed(hand,c.x,cy,c.z,area))continue;
    score=rank;
    best=eligible ? {c,x:c.x,y:cy,z:c.z} : null;
  }
  return best;
}
