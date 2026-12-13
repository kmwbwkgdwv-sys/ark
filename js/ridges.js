// Height field in metres. Keep the old grid and all world-space resource IDs.
import {smooth} from './engine/math.js';
export function mask(w, spots) {
  const N=w.N, step=w.CELL, half=N*step/2, a=new Float32Array(w.h.length);
  for(const [x,z,r,fade=45] of spots){
    const R=r+fade, u=(x+half)/step,v=(z+half)/step;
    for(let j=Math.max(0,Math.floor(v-R/step));j<=Math.min(N,v+R/step);j++)
      for(let i=Math.max(0,Math.floor(u-R/step));i<=Math.min(N,u+R/step);i++){
        const k=j*(N+1)+i;
        a[k]=Math.max(a[k],1-smooth(r,R,step*Math.hypot(i-u,j-v)));
      }
  }
  return a;
}
export function ridges(w){
  const {N,CELL,h,nz,spawns}=w, south=spawns[0];
  const safe=mask(w, [...spawns.map(p=>[p.x,p.z,34]),...w.landmarks.map(p=>[p.x,p.z,(p.r||15)+26]),
    ...w.obelisks.map(p=>[p.x,p.z,58]), ...w.caveEntrances.map(p=>[p.x,p.z,120])]);
  w.h14=h.slice();
  for(let j=0;j<=N;j++)for(let i=0;i<=N;i++){
    const k=j*(N+1)+i;
    if(h[k]<=1.7||safe[k]>=1||w.b[k]===4||w.b[k]===6)continue;
    const x=(i-N/2)*CELL,z=(j-N/2)*CELL,u=x-south.x,v=south.z-z;
    const f=nz.fbm(x*.003+16,z*.003-7,3), detail=nz.fbm(x*.013,z*.013,2);
    const edge=f+.12*detail, pass=smooth(-.2,.24,nz.fbm(x*.002-5,z*.002+7,2));
    let rise=15*smooth(-.38,.39,f)+pass*(23*smooth(.05,.115,edge)+13*smooth(.28,.34,edge));
    // A winding walkable valley inland from South Beach, flanked by two scarps.
    const local=(1-smooth(185,360,Math.abs(u)))*(1-smooth(275,480,Math.abs(v)));
    if(local>0){
      const lateral=Math.abs(u-9*Math.sin(v*.03)), d=lateral+detail*16+Math.sin(v*.04)*6;
      const wall=smooth(28,44,d)*22+smooth(71,83,d)*14+smooth(35,155,d)*(12+detail*9);
      const valley=smooth(65,240,v)*6+wall*smooth(62,105,v+u*.17+detail*24);
      rise+=local*(valley-rise);
    }
    h[k]+=rise*(1-safe[k])*smooth(1.7,3.8,h[k])*(1-.74*smooth(70,230,h[k]));
  }
  w.hR=h.slice();w.ringSync();
  for(const n of w.nodes)if(n.cave==null)n.y=w.terrainH(n.x,n.z);
}
