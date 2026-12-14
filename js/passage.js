// Sweep short increments, then slide along the free axis. Retest after creature push.
import {G} from './state.js';
export function walkBody(player,dt){
  const W=G.world,p=player.pos,v=player.vel,z=player.zone, h=player.crouch?1.36:1.84;
  const steps=Math.max(1,Math.ceil(Math.hypot(v.x,v.y,v.z)*dt/.21)),t=dt/steps;
  const allowed=(x,y,z2,d)=>{
    if(z?.kind==='cave'){
      if(W.caveSolid(z,x,z2)||W.caveCeilAt(x,z2,z)<y+h-.02)return false;
      return player.climbing||W.groundH(x,z2)<=y+1.45;
    }
    if(z)return true;
    const floor=W.terrainH(x,z2);
    if(floor>y+Math.max(.018,d*1.08))return false;
    // Probe the leading edge of the body on steep faces. Keep downhill exits open.
    if(d>.00001 && floor>W.terrainH(p.x,p.z)+.001){
      const k=.39/d;
      const front=W.terrainH(x+(x-p.x)*k,z2+(z2-p.z)*k);
      if(front>Math.max(y,floor)+.48)return false;
    }
    return true;
  };
  for(let i=0;i<steps;i++){
    const x=p.x,b=p.z, dx=v.x*t,dz=v.z*t, r=.39;
    if(allowed(x+dx,p.y,b+dz,Math.hypot(dx,dz))){p.x+=dx;p.z+=dz}
    else if(allowed(x+dx,p.y,b,Math.abs(dx)))p.x+=dx;
    else if(allowed(x,p.y,b+dz,Math.abs(dz)))p.z+=dz;
    p.y+=v.y*t;
    W.collide(p,r);G.build.collide(p,r,p.y+.23,p.y+h);
    if(i===steps-1){G.cr.pushOut(p,.42);W.collide(p,r);G.build.collide(p,r,p.y+.23,p.y+h)}
    if(z?.kind==='cave'&&W.caveSolid(z,p.x,p.z)){p.x=x;p.z=b}
    if(z?.kind==='cave'){
      const top=W.caveCeilAt(p.x,p.z,z)-h;
      if(p.y>top){p.y=top;v.y=Math.min(0,v.y)}
    }
    if(i<steps-1)p.y=Math.max(p.y,player.groundAt(p.x,p.z,p.y));
  }
}
export function canStep(W,c,nx,nz){
  if(c.flying||c.swimming)return true;
  const z=W.zoneAt(c.x,c.z);
  if(z?.kind==='cave')return !W.caveSolid(z,nx,nz)&&W.groundH(nx,nz)<=c.y+1.45;
  return z||W.terrainH(nx,nz)<=c.y+Math.max(.18,Math.hypot(nx-c.x,nz-c.z)*1.25);
}
