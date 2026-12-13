// World units per second for wild, on-foot pursuit. Mount, foraging, aquatic,
// aerial, boss and wild-on-wild speeds use the species' other movement stats.
export const BASE_SPRINT = 7.7;
export const PURSUIT = Object.freeze({
  dodo:3.6, parasaur:7.1, trike:6.45, stego:5.95, ankylo:5.35, bronto:5.05,
  dilo:6.75, raptor:8.55, carno:8.05, rex:7.05, spino:7.2, mammoth:6.1,
  saber:8.25, direwolf:8.4, sarco:5.85, scorp:6.3, spider:6.65, allo:7.35,
  giga:7.25, compy:6.85, galli:7.4, pachy:6.9, theri:6.95, diplo:5.6,
  lystro:3.5, rhino:6.55, megalo:7.35, iguano:7.1, bary:7.15, yuty:6.85,
  kentro:6.2, moschops:4.8, doed:5.05, kapro:6.4, megalania:6.3, daeodon:6.8,
  thyla:7.4, castor:6.15, equus:7.4, ovis:4.9, paracer:5.85, megather:6.25,
  ovirap:7.15, troodon:7.3, maia:6.85, acro:7.1, cerato:7.25, deinon:8.8,
  gastor:7.1, pachyrh:6.4, styraco:6.65, brachio:5.15, proto:6.35, dimetro:5.8,
  saurope:5.75, chalico:6.25, andrew:7.15, direbear:7.25, hyaeno:7.3,
  phiomia:6.05, otter:5.7, arthro:5.9
});
export function footChase(c,s){
  return c.state==='chase' && c.target?.k==='p' && !c.tamed && !c.rider &&
    !s.boss && !s.fly && !s.swim && !c.swimming;
}
export function impact(c,s){
  if(!footChase(c,s))return;
  const quick=PURSUIT[c.sp]>BASE_SPRINT;
  // End even a running pounce on contact. Preserve the hit and its animation.
  c.leapT=0; c.chargeU=0;
  c.vx*=quick ? .55:.24; c.vz*=quick ? .55:.24;
  c.recoil=quick ? .2:.47;
  c.trackHit=c.target.id; c.chaseT=0;
}
export function chaseSpeed(c,desired,dt){
  const pace=PURSUIT[c.sp]??6.85;
  if(c.recoil>0){
    c.recoil=Math.max(0,c.recoil-dt);
    const k=c.recoil/(pace>BASE_SPRINT ? .2:.47);
    return Math.min(desired,pace*(.15+.85*(1-k)**2));
  }
  return Math.min(desired,pace);
}
// A sustained lead makes normal predators break off before base stamina runs out.
export function outrun(c,s,d,reach,dt,now){
  if(c.trackHit!==c.target.id || PURSUIT[c.sp]>BASE_SPRINT || c.rage>0)return false;
  c.chaseT=d>reach+1 ? (c.chaseT||0)+dt : 0;
  if(c.chaseT<7 || d<reach+4.2)return false;
  c.restFrom=c.target.id; c.restUntil=now+12;
  c.target=null; c.hadTarget=false;c.lastSight=null;c.search=null;
  c.warnT=0;c.warnOn=false;c.chaseT=0;c.huntT=0;c.tiredT=12;c.lostT=0;
  c.goal={...c.home}; c.state='return';c.trackHit=null;
  return true;
}
