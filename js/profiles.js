// Rest proportions in model units. Pitch is additive to tracking, relaxed on a bite.
import {plate} from './sculpt.js';
import {mixHex} from './anatomy.js';
import {Geo} from './engine/geom.js';
const profiles={
  rex: {mass:1, na:1.714,nl:1.201,hl:2.18,hw:.787,hh:.944,bw:1.031,bh:1.133,bl:2.39,tr:.851,tl:5.44,al:1.074,pitch:.704,root:.73,foot:1.13},
  giga: {mass:.79,na:1.425,nl:1.15,hl:2.39,hw:.731,hh:.845,tr:.95,bw:1.145,pitch:.385,root:.706,foot:1.07},
  acro: {mass:.68,na:1.34,bw:.93,tr:.763,hl:1.68,hh:.64,pitch:.314,hump:.242,foot:1.04},
  allo: {mass:.39,na:1.21,nl:.93,hl:1.42,hh:.542,bw:.72,pitch:.279,root:.68},
  carno: {mass:.53,na:1.35,nl:.627,hl:.766,hw:.398,hh:.5,tl:3.51,tr:.483,al:.235,pitch:.343,root:.65},
  cerato: {mass:.38,na:1.27,hl:1.08,hw:.357,hh:.48,pitch:.295},
  spino: {mass:.29,na:1.28,nl:1.47,hl:2.15,hh:.41,bh:1.013,bl:2.46,tl:5.54,tr:.681,al:1.246,pitch:.21,river:true},
  bary: {na:1.17,hl:1.279,hw:.233,al:.97,tr:.414,pitch:.195,river:true},
  raptor: {na:1.055,nl:.571,bl:.756,bw:.273,bh:.305,hl:.527,hh:.17,tr:.189,al:.549,tl:2.081,foot:1.08,pitch:.203},
  deinon: {na:1.076,nl:.62,hl:.642,hh:.221,bw:.335,al:.671,tl:2.24,pitch:.23,foot:1.11},
  dilo: {na:.85,nl:.632,bw:.242,hl:.49,hh:.164,pitch:.14},
  parasaur: {na:.514,nl:1.07,hl:.8,hw:.288,hh:.319,bl:1.32,bw:.594,bh:.708,al:1.06,tr:.425,pitch:.201},
  theri: {na:.37,nl:2.055,bw:1.022,bh:1.248,al:2.12,hl:.566,hh:.274,pitch:.155},
  iguano: {na:1.011,nl:.775,bh:.764,tr:.477,al:1.248,pitch:.208},
  trike: {na:1.85,nl:.519,hl:1.223,hw:.627,hh:.616,bl:2.18,bw:1.084,bh:.977,lr:.286,tr:.604,hump:.132,pitch:.159},
  styraco: {na:1.768,nl:.527,hw:.52,bh:.817,bw:.976,lr:.218,tr:.479,pitch:.119,hump:.109},
  stego: {na:2.076,nl:1.05,hl:.52,hw:.23,hh:.226,bh:1.087,bw:.974,tl:3.43,tr:.513,lr:.234,pitch:.126},
  kentro: {na:1.992,nl:.667,hl:.413,bw:.645,tl:2.75,tr:.398,lr:.159,pitch:.111},
  ankylo: {na:1.948,nl:.519,bw:1.213,bh:.605,hw:.429,hl:.719,lr:.201,tl:2.29,tr:.361,pitch:.119},
  pachyrh: {na:1.78,lr:.209,bw:.917,tr:.497,pitch:.12}
};
export function shapeFor(id,p){return profiles[id]?{...p,...profiles[id],species:id}:p;}

// Three load-bearing toes with a common heel, knuckle pads and hooked terminal claws.
export function hindFoot(g,b,L,r,c,side,sickle){
  const first=g.vcount;
  const sole=-L*.15, ankle=sole+.46*r, skin=mixHex(c,0x433e35,.36), nail=0x322e28;
  g.tube([[0,r*.37,0],[0,-.036*L,0],[0,sole*.63,.022*L],[0,ankle,.053*L],[0,sole+.16*r,.062*L]],
    [[.61*r,.68*r],[.67*r,.61*r],[.52*r,.596*r],[.856*r,.824*r],[.79*r,.74*r]],skin,null,b,10);
  for(let i=-1;i<=1;i++){
    const inner=i===-side&&sickle, t=i===0?3.28:inner?1.71:2.67;
    const pt=(u,v)=>[i*r*(.37+.981*u),sole+r*v,L*.052+r*t*u];
    const row=[pt(0,.512),pt(.22,.485),pt(.37,.371),pt(.55,.401),pt(.732,.317),pt(.87,.32),pt(1,inner?.65:.267)];
    g.tube(row,[.47,.481,.37,.401,.317,.325,.245].map(v=>[r*v*1.03,r*v]),skin,null,b,9);
    for(const u of [.24,.55,.835])plate(g,b,pt(u,.715-u*.172),[0,1,.1],r*.324,r*.4,r*.152,c,9*u);
    g.pat=0;
    const tip=inner?[pt(.951,.573),pt(1.11,1.09),pt(1.43,1.29),pt(1.613,.87)]:[pt(.922,.293),pt(1.034,.32),pt(1.16,.237),pt(1.26,.039)];
    g.tube(tip,[.228*r,.23*r,.132*r,.008*r],nail,null,b,8);
    g.pat=1;
  }
  for(let i=first;i<g.vcount;i++){
    const y=3*i+1;
    g.p[y]=Math.max(sole,g.p[y]);
  }
}
export function foldedArm(g,b,s,r,L,c,belly){
  const at=(x,y,z)=>[s*x*r,y*L,z*L];
  const path=[at(0,.127,.026),at(.34,-.08,-.053),at(.88,-.269,-.129),at(1,-.433,-.192),at(1.12,-.49,-.143),at(1.24,-.508,-.028),at(1.17,-.478,.197),at(.991,-.545,.324),at(.84,-.682,.367),at(.796,-.739,.39)];
  g.tube(path,[1.41,1.82,1.634,1.119,1.03,1.265,.927,.66,.772,.612].map(q=>q*r),c,null,b,12,belly);
  for(const k of [-1,1]){
    const point=(y,z)=>at(.844+k*.428,y,z);
    g.tube([point(-.65,.348),point(-.776,.428),point(-.832,.504)],[.465*r,.38*r,.272*r],c,null,b,7);
    g.pat=0;
    g.tube([point(-.805,.478),point(-.897,.504),point(-.947,.462),point(-.962,.392)],[.307*r,.272*r,.163*r,.004*r],0x302d28,null,b,7);
    g.pat=1;
  }
}

// A double-sided, ribbed sail with finite thickness, supported by neural spines.
export function sail(g,p,skin,accent) {
  const rows=Geo.detail>=1.35?12:7, steps=Geo.detail>=1.35?56:28;
  const {bl:L,bh:H}=p;
  const edge=[.05,.22,.57,.73,.91,1,.971,.82,.732,.815,.772,.607,.425,.18,.04];
  function at(t,u,side){
    const q=t*14,i=Math.min(13,Math.floor(q)), a=q-i, rail=Math.cos(q*2*Math.PI);
    const e=edge[i]*(1-a)+edge[i+1]*a;
    return [side*H*((.102+.032*rail)*(1-u)+.009+.014*rail*rail),H*(.657+.147*t+u*(.34+1.493*e+.026*rail)),L*(.83-1.54*t-.094*u)];
  }
  const start=g.vcount,i0=g.i.length;
  for(const side of [-1,1])for(let i=0;i<=steps;i++)for(let j=0;j<=rows;j++){
    const t=i/steps,u=j/rows,rail=Math.cos(t*28*Math.PI);
    const tone=mixHex(skin,accent,Math.min(.94,.18+.568*u+.146*rail));
    const v=g.vcount,a=v-rows-1;
    g._push(...at(t,u,side),side,0,0,g._col(mixHex(tone,0x2e211a,(1-rail)*.108+.28*u**6)),0,null);
    if(i&&j)g.i.push(...(side===1?[a-1,a,v,a-1,v,v-1]:[a-1,v,a,a-1,v-1,v]));
    if(side===1&&j===rows&&i){const d=(steps+1)*(rows+1);g.i.push(a-d,v-d,v,a-d,v,a);}
  }
  g.smoothRange(start,i0);
  const top=Array.from({length:steps+1},(_,i)=>at(i/steps,1,0));
  g.tube(top,top.map(()=>.033*H),mixHex(skin,accent,.371),null,0,6);
}
export function dorsalPlates(g,p,c,accent){
  const H=p.bh,L=p.bl;
  for(let j=0;j<15;j++){
    const t=j/14,s=j%2?1:-1,f=.36+.722*Math.sin(Math.PI*t)**.78;
    const z=L*(.77-t*1.47),y=H*(.487+.367*Math.sin(Math.PI*t)+.054*(1-t));
    const n=Geo.detail>1.2?12:8,start=g.vcount,i0=g.i.length;
    const levels=[[0,.027,.061,.042],[.33,.034,.132,.103],[.698,-.006,.157,.087],[.913,-.034,.135,.065],
      [1.13,-.048,.079,.041],[1.243,-.072,.032,.021],[1.267,-.078,.002,.003]];
    for(let r=0;r<levels.length;r++){
      const [u,shift,breadth,thick]=levels[r];
      for(let a=0;a<n;a++){
        const ang=a*2*Math.PI/n,ca=Math.cos(ang),sa=Math.sin(ang);
        const x=H*(s*(.102+.134*u)+ca*thick*(1+.132*Math.sin(ang*7)));
        const pos=z+(shift+sa*breadth)*L*f;
        const tone=mixHex(c,accent,Math.min(.98,.26+.48*u+.19*Math.abs(ca)));
        const v=g.vcount,w=start+r*n+(a+1)%n;
        g._push(x,y+H*u*f,pos,ca,u*.24,sa,g._col(tone),0,null);
        if(r)g.i.push(v-n,v,w,v-n,w,w-n);
      }
    }
    g.smoothRange(start,i0);
  }
}

// Precompute a small set of support points from the actual skull and lower jaw.
// This keeps the runtime clearance check independent of mesh resolution.
export function jawSamples(g){
  const pts=[];
  for(const bone of [2,3]){
    const best=Array(20).fill(Infinity), indices=new Set(), hits=[];
    const axes=best.map((_,i)=>[Math.cos(i*.157-.31),-Math.sin(i*.157-.31)]);
    for(let j=0;j<g.vcount;j++){
      if((g.b[j]>>1)!==bone)continue;
      const y=g.p[3*j+1],z=g.p[3*j+2];
      for(let k=0;k<axes.length;k++){
        const d=y*axes[k][0]+z*axes[k][1];
        if(d<best[k]){best[k]=d;hits[k]=j;}
      }
    }
    for(const j of hits)indices.add(j);
    for(const j of indices) pts.push(bone*16,Math.abs(g.p[j*3]),g.p[j*3+1],g.p[j*3+2]);
  }
  return Float32Array.from(pts);
}
export function clearJaw(rig,meta,p){
  const samples=meta.jawSamples;
  if(!samples?.length)return;
  const neck=meta.map.neck[0], margin=p.hip*.028;
  for(let pass=0;pass<4;pass++){
    const matrices=rig.compute();
    let low=Infinity;
    for(let i=0;i<samples.length;i+=4){
      const k=samples[i];
      const h=matrices[k+13]-Math.abs(matrices[k+1])*samples[i+1]+matrices[k+5]*samples[i+2]+matrices[k+9]*samples[i+3];
      low=Math.min(h,low);
    }
    if(low>margin-.001)return;
    const up=Math.min(.41,(margin-low)/(.783*p.nl+.478*p.hl));
    rig.rot[neck*3]-=up;
    rig.rot[meta.map.head*3]-=up*.174;
  }
}
