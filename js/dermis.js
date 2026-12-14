import {plate} from './sculpt.js';
import {Geo} from './engine/geom.js';
import {hexToRgb,smooth} from './engine/math.js';

// Bind-space origin for each joint. Keep markings fixed on the hide as it bends.
export function restOrigins(bones) {
  const a=new Float32Array(28*3);
  for(let i=0;i<bones.length;i++){
    for(let b=i;b>=0;b=bones[b].p)for(let k=0;k<3;k++)a[3*i+k]+=bones[b].o[k];
  }
  return a;
}
const bell=(x,w)=>Math.exp(-(x*x)/(w*w));
const mix=(a,b,t)=>a+(b-a)*t;
const sat=x=>Math.min(1,Math.max(0,x));

// One indexed surface spanning the tail, pelvis, rib cage, shoulders and throat.
// Cross-sections live in rest space, then convert to local coordinates after smoothing.
export function mantle(g,p,bones,base,belly){
  if(!p.tl||!p.tr||p.nl<.2||p.sauropod||p.fluffy||p.plumage||p.fur||p.shell||
    p.shape!=='biped'&&p.shape!=='quad')return false;
  const quad=p.shape==='quad',H=p.bh,W=p.bw,L=p.bl;
  const origin=restOrigins(bones),[_,ty,tz]=bones[4].o,[,ny,nz]=bones[1].o;
  const [__,dy,dz]=bones[2].o;
  const ochre=hexToRgb(base),pale=hexToRgb(belly);
  const hi=Geo.detail>=1.35,low=Geo.detail<.85, count=hi?44:low?20:28;
  const v0=g.vcount,i0=g.i.length,weights=[],anchors=[];
  const carn=!p.herb&&!quad, heavy=!!(p.brow||p.osteo||p.horns||p.horns3||p.armor);
  const rough=!(p.feathers||p.bird||p.beaver);
  const mass=p.mass||0;
  const power=heavy?1:carn?.81:.64;
  let prev=-1;
  function ring(y,z,width,depth,tilt,b,weight,part,t){
    const v=g.vcount, sn=Math.sin(tilt), cs=Math.cos(tilt);
    const rib=part===1?smooth(.33,.57,t)*(1-smooth(.74,.88,t)):0;
    const shoulder=part===1?bell(t-.865,.098):0;
    const pelvis=part===1?bell(t-.29,.145):0;
    const neck=part===2?Math.sin(Math.PI*t):0;
    weights.push([v,b,weight]);
    for(let i=0;i<count;i++){
      const a=i*Math.PI*2/count, x=Math.sin(a), h=Math.cos(a),side=x*x;
      const wave=Math.sin(61*t+2.6*h+1.3*h*h);
      const ribs=rib*side*(.019*wave-.025*bell(h+.31,.16));
      const blade=part===1?side*power*(.205*bell(t-.818+h*.093,.078)*bell(h-.29,.51)
        -.079*bell(t-.72+h*.08,.042)*bell(h-.21,.56)+.107*shoulder*bell(h+.31,.29)):0;
      const girdle=part===1?power*(.145*bell(t-.806,.119)*Math.max(0,h)
        +.078*bell(t-.324,.104)*Math.max(0,h)-.159*bell(t-.424,.119)*Math.max(0,-h)):0;
      const haunch=pelvis*side*(.142*bell(h,.47)-.057*bell(h-.58,.12)+.07*bell(h-.68,.17));
      const keel=part===1?.081*power*bell(t-.725,.16)*bell(x,.31)*Math.max(0,-h):0;
      const spine=bell(x,.205)*Math.max(0,h)*((part===1?.078:.04)+
        (heavy?.063:.032)*(.5+.5*Math.cos(2*Math.PI*t*(part===1?13:6))));
      const crease=neck*Math.max(0,-h)*Math.sin(35*t+x*x*3);
      const throat=neck*Math.max(0,-h)*.18+.064*crease;
      const tendon=neck*(.122*bell(h-.34+t*.28,.18)-.047*bell(h+.12+t*.28,.13)+.079*bell(h+.53,.17));
      const arch=part===1 ? (p.hump||0)*Math.max(0,h)*bell(t-(p.horns3?.794:.53),.31):0;
      const folds=part===1?mass*bell(t-.618,.216)*bell(h+.616,.248)*(.036*Math.sin(35*h-6*t+.55*Math.sin(14*t))+.067):0;
      const r=1+1.44*ribs+blade*(1-.32*mass)+haunch+spine*(1-.59*mass)+throat*(1-.554*mass)+tendon+girdle*(1-.73*mass)+keel+arch+folds;
      const d=depth*h*r;
      const light=smooth(.21,.89,-h+.056*Math.sin(7*z/L+4*x))*.84;
      const shade=1+folds*.45-.19*Math.max(0,h)-.13*throat+1.1*ribs-.145*shoulder*bell(h+.3,.33)
        +.09*crease-.093*neck*bell(h+.28,.16)+.14*tendon;
      const col=ochre.map((c,j)=>mix(c,pale[j],light)*shade);
      g._push(width*x*r,y+d*cs,z-d*sn,x,h*cs,-h*sn,[...col,0],b,null);
      if(p.armor && part===1 && h>-.022){
        const row=weights.length,line=Math.min(i,count-i),k=Math.round(line*28/count);
        if(line===Math.round(k*count/28)&&((low?i%2===0:k%2===0||k===7))&&row%(low?3:hi?6:4)===0){
          anchors.push([v+i,b,weight,H*(k===7?.253:.264),H*(k===7?.736:.212),row,col,k===7]);
        }
      }else if(rough&&h>.4&&!p.plates&&!p.sail){
        const row=weights.length, line=Math.min(i,count-i);
        const ridge=line===0&&row%2===0;
        const lateral=heavy&&line===Math.round(count*.086)&&row%3===1;
        const sidePlate=mass>.53&&part===1&&line===Math.round(count*.146)&&row%(hi?5:3)===1;
        const scattered=hi&&line===Math.round(count*.158)&&row%3===0;
        if((ridge||lateral||scattered||sidePlate)&&!(part===0&&t>.78)&&!(part===2&&t>.81)){
          const size=part===0?Math.min(depth*.27,H*.102):part===2?H*.082:H*.113;
          const sc=size*(.89+.17*Math.sin(row*1.87+i))*(ridge?1:sidePlate?1.104:lateral?.87:.53);
          const height=sc*(ridge?(heavy?1.22:.74):.59)*(1-mass*(part===2?.085:ridge?.39:.12));
          anchors.push([v+i,b,weight,sc*(1+mass*(ridge?.151:.679)),height,row,col,ridge]);
        }
      }
      if(prev>=0){
        const a=prev+i, a1=prev+(i+1)%count,b0=v+i,b1=v+(i+1)%count;
        g.i.push(a,b0,a1,b0,b1,a1);
      }
    }
    prev=v;
  }
  const r0=Math.min(p.tr*(heavy?1.16:1.07),W*.99),tip=low?4:hi?9:6;
  for(let j=4*tip;j>=1;j--){
    const t=j/(4*tip), k=Math.ceil(j/tip)-1, r=r0*(.016+.984*Math.pow(1-t,1.592)*(1+.084*Math.sin(9*t)));
    const rise=p.armor?-.18*t:p.plates||p.spikes?-.202*t:p.sickle?-.035*t:mass?
      -.392*mass*smooth(0,.68,t)-.358*t-.466*smooth(.77,1,t):
      (quad?-.52:-.315)*smooth(0,.85,t)+.129*smooth(.56,1,t)+.052*Math.sin(t*7.8);
    ring(ty+H*rise,tz-t*p.tl,r,r*(1.07-.19*t+(p.river?.545*Math.sin(Math.PI*t):0)),0,4+k,1-smooth(0,.88,j/tip-k),0,t);
  }
  // Position, centre height, half-width and half-depth.
  const profile=[[0,ty/H,r0/W,1.07*r0/H],[.13,.07,.87,.83],[.3,.012,1.005,.966],
    [.44,.024,.91,quad?.982:.899],[.64,-.065,1.02,quad?1.051:1.072],[.78,.047,1.005,1.027],
    [.91,.17,.9,.882],[1,ny/H,quad ? .685:.74,quad ? .657:.716]];
  if(mass){
    profile[1][3]+=.079*mass;profile[2][3]+=.035*mass;
    profile[3][3]+=.111*mass;profile[4][3]-=.058*mass;
    profile[5][3]-=.098*mass;profile[6][3]-=.059*mass;
    profile[7][2]+=.092*mass;profile[7][3]+=.01*mass;
  }
  if(p.plates||p.spikes){
    profile[2][1]+=.126;profile[3][1]+=.114;
    profile[5][1]-=.062;profile[6][1]-=.145;
    profile[6][2]=.648;profile[6][3]=.614;profile[7][2]=.444;profile[7][3]=.406;
  }
  const sample=(t,col)=>{
    let i=0;while(i<profile.length-2&&profile[i+1][0]<t)i++;
    const a=profile[Math.max(0,i-1)][col], b=profile[i][col], c=profile[i+1][col], d=profile[Math.min(profile.length-1,i+2)][col];
    const f=(t-profile[i][0])/(profile[i+1][0]-profile[i][0]);
    return b+.5*f*((c-a)+f*(2*a-5*b+4*c-d+f*(3*b-a-3*c+d)));
  };
  const chest=low?24:hi?56:38, angle=Math.atan2(dy,dz);
  for(let i=0;i<=chest;i++){
    const t=i/chest;
    ring(sample(t,1)*H,mix(tz,nz,t),sample(t,2)*W,sample(t,3)*H,
      -.11*Math.sin(t*6.28)+angle*.44*smooth(.68,1,t),0,0,1,t);
  }
  const sections=low?9:hi?22:15;
  for(let i=1;i<=sections;i++){
    const t=i/sections,u=smooth(0,1,t),arc=Math.sin(t*Math.PI);
    const radius=mix(profile.at(-1)[2]*W,p.hw*.78,u)+.132*W*arc;
    const depth=mix(profile.at(-1)[3]*H,p.hh*.68,u)+.104*H*arc;
    const head=t>.76;
    ring(ny+t*dy+H*(mass*.196-.056)*arc,nz+t*dz+.035*L*arc,radius,depth,
      angle*(.44+.38*arc),head?2:1,head?1-.62*smooth(.76,1,t):1-smooth(0,.68,t),2,t);
  }
  g.smoothRange(v0,i0);
  for(const [v,b] of weights) for(let i=v;i<v+count;i++) for(let k=0;k<3;k++)g.p[i*3+k]-=origin[3*b+k]-origin[k];
  for(const [v,b,w,size,height,row,col,ridge] of anchors){
    const at=v*3, N=g.n.slice(at,at+3),basePos=g.p.slice(at,at+3).map((x,j)=>x-N[j]*.062*size);
    const first=g.vcount;
    plate(g,b,basePos,N,size*(ridge?.94:1.02),size*1.42,height,col.map(c=>c*(heavy?1.16:1.04)),row,ridge?.61:.35);
    weights.push([first,b,w,g.vcount-first]);
  }
  g.mantle={weights,count};return true;
}
export function attach(g,bones){
  const {weights,count}=g.mantle;
  for(const [v,b,w,n=count] of weights){
    if(!b)continue;
    const [x,y,z]=bones[b].o;
    for(let i=v;i<v+n;i++){
      const k=i*4;g.blend[k]=x;g.blend[k+1]=y;g.blend[k+2]=z;g.blend[k+3]=bones[b].p+sat(w)*.99999;
    }
  }
  delete g.mantle;
}

// Continuous thigh and shin. Transfer the lower rings to the shin around the knee,
// leaving the toe and ankle rig free for ground contact.
export function legHide(g,bones,upper,lower,len,r,col,quad,mass=0,anatomy=null){
  const n=Geo.detail<.85?14:Geo.detail>=1.35?28:20, nodules=[];
  const a=g.vcount,i0=g.i.length, color=hexToRgb(col);
  const [dx,dy,dz]=bones[lower].o, outside=Math.sign(bones[upper].o[0]);
  const u=anatomy?.52:quad ? .5:.45, end=anatomy?1:quad ? .975:.86;
  const rows=quad?[[0,.83,.98],[.13,1.41,1.54],[.32,1.288,1.42],[.44,.98,1.07],[.5,1,.99],[.57,.88,.87],[.7,.93,.99],[.85,.78,.8],[.94,.84,.85],[end,.77,.81]]:
    [[0,1.22,1.63],[.09,1.818,2.48],[.22,1.688,2.154],[.31,1.51,1.812],[.39,1.17,1.25],[.45,.99,1.02],[.51,.91,.96],[.59,.83,1.04],[.68,.72,.85],[.78,.564,.612],[end,.566,.579]];
  if(anatomy){
    const column=anatomy.column,front=upper<12;
    const widths=column?[1.04,1.21,1.08,.976,.93,.872,.851,.79,.806,.81]:[1.02,1.35,1.14,.88,.84,.78,.719,.553,.597,.648];
    rows.forEach((a,i)=>{
      a[1]=widths[i]*(front&&i<3?.94:1);
      a[2]=a[1]*(column?1.055:i<4?1.31:i<7?1.176:1.09);
    });
  }
  const start=anatomy?-.39:quad?-.18:-.155-.294*mass;
  if(mass){
    const widths=[1.622,1.742,1.694,1.625,1.424,1.286,1.145,1.033,.827,.639,.612];
    const depths=[2.196,2.243,2.139,1.872,1.558,1.303,1.233,1.196,.997,.675,.672];
    rows.forEach((a,i)=>{a[1]=mix(a[1],widths[i],mass);a[2]=mix(a[2],depths[i],mass)});
  }
  rows.unshift([start,.45,.5],[start*.74,.86+.26*mass,quad?1.08:1.15+.387*mass],
    [start*.434,1.03+.455*mass,quad?1.13:1.386+.653*mass]);
  if(Geo.detail>=.85)for(let i=rows.length-1;i>0;i--){
    rows.splice(i,0,rows[i].map((q,k)=>(q+rows[i-1][k])*.5));
  }
  for(let j=0;j<rows.length;j++){
    const [t,wr,dr]=rows[j],joint=t>=u-.07?lower:upper;
    const z=anatomy?dz*(t<u?t/u:(1-t)/(1-u)):quad ? .05*r*Math.sin(t*6.28):t<=u?dz*(t/u):dz+bones[lower+1].o[2]*(t-u)/.4;
    const blend=joint===upper ? .76*(1-smooth(start,.215,t)):1-smooth(u-.07,u+.11,t);
    const v=g.vcount;
    g.mantle.weights.push([v,joint,blend,n]);
    for(let k=0;k<n;k++){
      const ang=k*2*Math.PI/n, x=Math.cos(ang), f=Math.sin(ang);
      const tendon=bell(f+.18+1.3*(t-.25),.17)*Math.max(0,x*outside)*bell(t-.28,.25);
      const out=Math.max(0,x*outside), quadri=bell(t-.185,.185), calf=bell(t-u-.137,.085);
      const biceps=out*(.238*bell(f-.49+t*.75,.29)+.148*bell(f+.62,.27)-.104*bell(f+.18+t*.18,.16));
      const mantle=mass*bell(t-.012,.275), hock=mass*bell(t-.776,.201);
      const muscle=1+quadri*(.105+biceps*.77)+mantle*.204+hock*.188-.118*tendon+calf*(.145+.165*Math.max(0,-f)+.139*out)
        -.084*bell(t-u+.038,.047)-.079*bell(t-end+.079,.053)+.087*bell(t-u,.05)*Math.max(0,f);
      if(mass>.48&&t<.21&&t>-.285&&out>.8&&j%2===0&&k%2===0&&Geo.detail>.8){
        nodules.push([g.vcount,joint,blend,r*mass*(.214+.09*Math.cos(j+k)),j+k]);
      }
      const tone=1-.225*smooth(.55,.96,t)-.27*tendon-.135*bell(t-u,.043)-.18*Math.max(0,-x*outside)
        +quadri*biceps*.23-.09*calf*bell(f,.26);
      const cap=mass*bell(t+.134,.268);
      const depth=r*dr*(muscle+.28*cap+.042*mass);
      g._push(x*r*wr*(muscle+.056*cap)+outside*r*(.194*quadri+.426*cap),-t*len,z+f*depth+r*(.16*bell(t-u,.07)-.117*calf-.504*mantle),x,0,f,[...color.map(v=>v*tone),0],joint,null);
      if(j){
        const A=v+k,B=v+(k+1)%n;
        g.i.push(A-n,A,B-n,A,B,B-n);
      }
    }
  }
  g.smoothRange(a,i0);
  for(let v=a;v<g.vcount;v++)if((g.b[v]>>1)===lower){
    g.p[v*3]-=dx;g.p[v*3+1]-=dy;g.p[v*3+2]-=dz;
  }
  for(const [v,b,w,size,seed] of nodules){
    const origin=g.p.slice(v*3,v*3+3),N=g.n.slice(v*3,v*3+3);
    const start=g.vcount;
    plate(g,b,origin,N,size*1.29,size,size*.26,color,seed,.18);
    g.mantle.weights.push([start,b,w,g.vcount-start]);
  }
}
