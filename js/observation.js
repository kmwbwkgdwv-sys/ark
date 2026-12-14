// The same terrain and structure tests are used by observation and wildlife.
import {G} from './state.js';
import {SPECIES} from './data/species.js';
export function clearView(o,d,length,area){
  const W=G.world;
  if(length<=0)return true;
  if(W.raycast?.(...o,...d,length,.56))return false;
  if(area?.startsWith('c')){
    const cave=W.caves?.[Number(area.slice(1))];
    if(cave)for(let t=.45;t<length;t+=.66){
      const x=o[0]+d[0]*t,y=o[1]+d[1]*t,z=o[2]+d[2]*t;
      if(W.caveSolid(cave,x,z)||W.caveCeilAt(x,z,cave)<y)return false;
    }
  }
  return !G.build?.st?.size || !G.build.raycast?.(...o,...d,length);
}
export function observe(ray,range,area,p){
  const {o,d}=ray;
  let best=null,first=Infinity;
  for(const c of G.cr.list.values()){
    if(c.dead||c.id===p.mount||c.id===p.ride2||c.rider===G.code||c.area!==area||c.amb==='bury')continue;
    const s=SPECIES[c.sp],sc=G.cr.scaleOf(c);
    const x=c.x-o[0],z=c.z-o[2],h=s.h*sc;
    const y=c.y+(s.swim?.04:.5)*h-o[1];
    const dist=Math.hypot(x,y,z);
    if(dist>range)continue;
    // Intersect a vertical ellipsoid. Use the near surface when animals overlap.
    const r=Math.max(s.r*sc,h*.24,.16)+dist*.0022;
    const v=Math.max(h*.52,r*.55,.17)+dist*.0022;
    function test(dx,dy,dz,width,height){
      const k=width*width/(height*height),a=d[0]**2+k*d[1]**2+d[2]**2;
      const b=dx*d[0]+k*dy*d[1]+dz*d[2],disc=b*b-a*(dx*dx+k*dy*dy+dz*dz-width*width);
      if(b<=0||disc<0)return;
      const t=Math.max(.01,(b-Math.sqrt(disc))/a);
      if(t<first){first=t;best={c,dist}}
    }
    test(x,y,z,r,v);
    // Follow animated neck joints, skull and snout in model space, including on slopes.
    const model=c.rigKey,bones=c.rig?.mats,m=c.mat,head=model?.meta?.head;
    if(c.glbOn||!bones||!m||head==null||dist>first+h*3+10)continue;
    const {hw,hh,hl}=model.p;
    if(!hw||!hh||!hl)continue;
    function joint(b,forward=0){
      const j=b*16;
      const X=bones[j+12]+bones[j+8]*forward,Y=bones[j+13]+bones[j+9]*forward,Z=bones[j+14]+bones[j+10]*forward;
      return [0,1,2].map(i=>X*m[i]+Y*m[i+4]+Z*m[i+8]+m[i+12]-o[i]);
    }
    let last=null;
    const headR=Math.max(hw,hh)*sc+dist*.002;
    for(const b of [...(model.meta.map?.neck||[]),head]){
      const next=joint(b);
      if(last){
        const n=Math.min(24,Math.ceil(Math.hypot(...last.map((q,i)=>q-next[i]))/headR));
        for(let j=0;j<n;j++)test(...last.map((q,i)=>q+(next[i]-q)*j/n),headR,headR);
      }
      last=next;
    }
    for(const t of [0,.4,.78])test(...joint(head,hl*t),headR,headR*(1-.35*t));
  }
  return best&&clearView(o,d,first,area)?best:null;
}
