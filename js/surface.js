// v12.19 — dimensions in rig space. Unlisted properties inherit species gameplay scale.
import {Geo} from './engine/geom.js';
import {mixHex} from './anatomy.js';
import {restOrigins} from './dermis.js';
import {plate} from './sculpt.js';
export const PI=Math.PI,S=[-1,1], mix=mixHex;
export const tone=(c,t)=>mix(c,t>1?0xe3dabb:0x070809,Math.min(1,t>1?(t-1)*.55:1-t));
export const arc=(n,fn)=>Array.from({length:n},(_,i)=>fn(i/(n-1),i));
const bell=(a,w)=>Math.exp(-a*a/(w*w));
const smooth=t=>t*t*(3-2*t);
export const bone=(p,x,y,z)=>({p,o:[x,y,z]});
export const ring=(g,b,path,rs,c,d=null,n=9)=>g.tube(path,rs,c,null,b,n,d);
export function spike(g,b,path,r,c,curve=1){
 const old=g.pat;g.pat=0;
 ring(g,b,path,arc(path.length,t=>r*(.015+Math.pow(1-t,curve))),c,tone(c,.66),8);
 g.pat=old;
}
export function globe(g,b,pt,rr,c,rot={}){
 g.ellipsoid(...rr,c,{x:pt[0],y:pt[1],z:pt[2],...rot},b,10,7);
}
export function eye(g,b,pt,r,s,c,iris=0xb77b31,front=.24){
 const [x,y,z]=pt,save=g.pat,material=g.mat;
 g.pat=0;globe(g,b,pt,[r*.83,r*1.13,r*1.44],tone(c,.39));
 const at=t=>[x+s*r*t*(1-.54*front),y,z+r*t*front];
 g.mat=18;
 globe(g,b,at(.47),[r*.69,r*.88,r*.92],0x171514);
 globe(g,b,at(.96),[r*.31,r*.64,r*.59],iris);
 globe(g,b,at(1.14),[r*.23,r*.476,r*.336],0x0b0b0a);
 const v=at(1.34);v[1]+=r*.285;globe(g,b,v,[r*.086,r*.107,r*.094],0xfff3d5);
 g.mat=material;g.pat=save;
 ring(g,b,arc(6,t=>[x+s*r*(.27+.48*Math.sin(PI*t)),y+r*(.39+.66*Math.sin(PI*t)-.36*t),z+r*(t*3.16-1.51)]),
 [.21,.41,.434,.347,.28,.04].map(q=>q*r),tone(c,.837),null,7);
}
// Cubic sections [forward, centre height, lateral radius, vertical radius].
// Separate normal and visual-detail sampling so that low detail keeps the outline.
function sample(rows,t){
 let j=Math.min(rows.length-2,Math.floor(t)),u=t-j;
 const a=rows[Math.max(j-1,0)],b=rows[j],c=rows[j+1],d=rows[Math.min(j+2,rows.length-1)];
 return b.map((v,i)=>v+u*.5*(c[i]-a[i]+u*(2*a[i]-5*v+4*c[i]-d[i]+u*(3*(v-c[i])+d[i]-a[i]))));
}
export function loft(g,b,rows,c,d,power=.85,n=16){
 const v=g.vcount,i0=g.i.length,N=Math.max(10,Math.round(Geo.detail>.86?n:Math.ceil(n*.7))), steps=(rows.length-1)*(Geo.detail>1.32?3:Geo.detail>.75?2:1);
 for(let j=0;j<=steps;j++){
  const [z,y,w,h]=sample(rows,j*(rows.length-1)/steps);
  const start=g.vcount;
  for(let k=0;k<N;k++){
   const a=k*2*PI/N,x=Math.sin(a),f=Math.cos(a),q=u=>Math.sign(u)*Math.pow(Math.abs(u),power);
   const col=mix(c,d,Math.min(.96,Math.max(0,-f+.025))**1.55);
   g._push(q(x)*Math.max(.0001,w),y+q(f)*Math.max(.0001,h),z,x,f,0,g._col(tone(col,1-.146*Math.max(0,f)+.045*Math.cos(a*4))),b,null);
   if(j){const A=start+k,B=start+(k+1)%N;g.i.push(A-N,A,B-N,A,B,B-N)}
  }
 }
 g.smoothRange(v,i0);
}
// Variable section body from tail tip to skull. The second influence is a parent
// in bind space. Neck curves are described along the spine, not vertical cylinders.
export function body(g,p,bones,map,c,d){
 const H=p.bh,W=p.bw,L=p.bl,id=p.id,high=Geo.detail>=1.35, lite=Geo.detail<.84;
 const family=p.shape,mammal=family==='mammal',water=map.fish||map.marine;
 const n=high?36:lite?16:24,oo=restOrigins(bones),v0=g.vcount,i0=g.i.length;
 const weights=[],anchors=[],starts=[],origin=i=>oo.slice(i*3,i*3+3).map((x,k)=>x-oo[k]);
 const armoured=p.armor||p.shell||p.croc,heavy=p.sauropod||armoured||p.trunk||p.bear;
 const skin=!(mammal||p.bird||p.feathers||p.bat||water||p.griffin);
 let prev=-1;
 function cross(y,z,w,h,a,b,blend,t,part){
  const st=g.vcount,cos=Math.cos(a),sin=Math.sin(a);
  starts.push([st,b]);weights.push([st,b,blend]);
  for(let k=0;k<n;k++){
   const angle=k*2*PI/n,x=Math.sin(angle),f=Math.cos(angle),s=x*x;
   const ribs=part===1?bell(t-.57,.213)*s:0;
   const scapula=part===1?bell(t-.797+f*.097,.082)*s:0;
   const loin=part===1?bell(t-.194,.125):0;
   const throat=part===2?Math.sin(t*PI):0;
   const ripple=throat*(.025*Math.cos(42*t+3*x*x)+.082*bell(f-.09+t*.38,.16)-.034*bell(f+.127,.064));
   const tendon=(p.sauropod?.139:.087)*throat*bell(f-.29,.153);
   const folds=throat*Math.max(0,-f)*(.116+.034*Math.sin(t*(p.sauropod?66:21)-f*4));
   const groove=bell(x,.174)*Math.max(0,f)*(water?.017:skin?.058:.025);
   const bulge=water?1:1+scapula*.151+ribs*.023*Math.cos(t*61+f*2)+loin*.109*s+groove+folds+ripple+tendon;
   const Y=f*h*bulge,X=x*w*bulge;
   let tint=mix(c,d,Math.min(.89,Math.max(0,-f+.03*Math.sin(5*z/L))**1.43));
   tint=tone(tint,1-.191*Math.max(0,f)+.078*scapula+.127*ripple+.052*ribs*Math.cos(61*t+f*2)-.051*throat);
   g._push(X,y+Y*cos,z-Y*sin,x,f*cos,-f*sin,g._col(tint),b,null);
   if(prev>=0){const A=prev+k,B=prev+(k+1)%n;g.i.push(A,st+k,B,st+k,st+(k+1)%n,B)}
   const i=Math.min(k,n-k),row=starts.length;
   if(skin && (part!==0||t<.84) && (part!==2||t<.83)){
    const ridge=i===0&&row%2===0, side=i===Math.round(n*.094)&&row%3===0;
    if(armoured&&part===1&&f>-.13&&row%(lite?2:high?4:3)===1&&i%Math.max(1,Math.round(n/14))===0){
      const size=Math.min(W,H*1.4)*.238;
      anchors.push([st+k,b,blend,size,size*(p.armor&&f<.48?2.26:.56),row,tint]);
    }else if((ridge||side)&&!(p.sail&&part===1)&&!p.shell){
      const size=Math.min(h*.195,H*(p.sauropod?.067:.101));
      anchors.push([st+k,b,blend,size,size*(p.spines?2.21:p.croc?1.27:ridge?.866:.44),row,tint]);
    }
   }
  }
  prev=st;
 }
 const [_,ty,tz]=origin(map.tail[0]),head=map.head,first=map.neck?.[0]??head;
 const [,ny,nz]=origin(first);
 const segN=map.tail.length, tailL=p.tl||p.bl*.46,ns=high?9:lite?4:6;
 const root=p.tr||W*.41;
 for(let j=ns*segN;j>0;j--){
   const t=j/(ns*segN),i=Math.ceil(j/ns)-1,u=j/ns-i,b=map.tail[i];
   const taper=water?.138+.862*(1-t)**1.34:.023+.977*(1-t)**(p.sauropod?1.82:1.35);
   const tailWave=water?.058*Math.sin(5.1*t):p.sprawl?-.29*t:mammal?-(p.drop||.56)*smooth(t):p.sauropod?-.65*smooth(t)+.125*Math.sin(7*t):-.174*t+.073*Math.sin(7*t);
   const w=root*taper+(p.beaver?W*.29:p.bushy?W*.166:p.mane?W*.104:0)*Math.sin(t*PI);
   const height=p.beaver?.47:p.croc||water?1.31:p.mane?1.48:1.06;
   cross(ty+H*tailWave,tz-tailL*t,w,w*height,0,b,1-smooth(u),t,0);
 }
 const chest=p.chest??1.017,back=p.back??.085,gut=p.gut??1.014,hip=p.haunch??.94;
 const profile=[[tz,ty,root,root*(p.croc||water?1.31:1.06)],
  [tz*.794,H*.032,W*.799,H*hip*.84],[tz*.53,H*.083,W*.955,H*hip],
  [tz*.192,H*.041,W*.913,H*gut*.943],[.092*nz,-H*.028,W,H*gut],
  [nz*.484,H*back*.44,W*chest,H*chest],[nz*.753,H*back,W*.887*chest,H*.91*chest],
  [nz,ny,W*(p.collar||.602),H*(p.collar||.602)]];
 const count=high?46:lite?21:33;
 const neckSlope=Math.atan2(bones[map.neck?.[1]??head].o[1],Math.max(.01,bones[map.neck?.[1]??head].o[2]));
 for(let i=0;i<=count;i++){
  const t=i/count,[z,y,w,h]=sample(profile,t*7);
  cross(y,z,w,h,neckSlope*.335*smooth(Math.max(0,t-.69)/.31),0,0,t,1);
 }
 const neck=map.neck||[],parts=neck.length,sections=parts*(p.sauropod?(high?34:lite?14:24):(high?17:10));
 for(let j=1;j<=sections;j++){
  const t=j/sections,i=Math.ceil(t*parts)-1,u=t*parts-i,b=neck[i],next=neck[i+1]??head;
  const [,y0,z0]=origin(b),[,dy,dz]=bones[next].o,q=Math.sin(t*PI);
  const arcH=H*(p.bend??.067);
  const sl=Math.atan2(dy+arcH*PI*Math.cos(t*PI)/parts,dz);
  const taper=p.sauropod?(1-t)**2.28:1-smooth(t);
  const w=p.hw*(p.endNeck||.776),h=p.hh*(p.endNeck||.776);
  let axis=b,weight=1-smooth(Math.min(1,u/.697));
  if(i===parts-1&&u>.78){axis=head;weight=1-.49*smooth((u-.78)/.22)}
  cross(y0+dy*u+arcH*q,z0+dz*u,w+(profile[7][2]-w)*taper+.049*W*q,
    h+(profile[7][3]-h)*taper+.047*H*q,sl*(.335+.665*smooth(Math.min(1,t*3.3))),axis,weight,t,2);
 }
 g.smoothRange(v0,i0);
 for(const [v,b] of starts){const o=origin(b);for(let j=v;j<v+n;j++)for(let k=0;k<3;k++)g.p[j*3+k]-=o[k]}
 for(const [v,b,w,r,h,seed,col] of anchors){
  const a=3*v,N=g.n.slice(a,a+3),st=g.vcount;
  plate(g,b,g.p.slice(a,a+3),N,r*1.03,r*(armoured?1.51:1.25),h,tone(col,1.086),seed,armoured?.33:.58);
  weights.push([st,b,w,g.vcount-st]);
 }
 g.mantle={weights,count:n};
}
// Skull, palate and dentary are independent meshes on the original bite joints.
export function skull(g,p,map,bones,c,d,accent){
 const {hw:w,hh:h,hl:l,id}=p,b=map.head,j=map.jaw,o=bones[j].o;
 const long=p.croc||p.lizard||p.river, mammal=p.shape==='mammal',avian=p.bird||p.crest||p.duck||p.bill;
 const narrow=p.wolf||p.sauropod||p.deer||id==='galli'||p.sloth;
 const snout=p.snout??(long?.547:avian?.352:p.cat?.57:narrow?.443:.63);
 const nose=p.noseY??(long?-.085:avian?-.083:p.cat?-.146:-.225);
 const depth=p.depth??(long?.343:avian?.253:p.trunk?.471:.392);
 const brow=p.browSize||1, jawY=nose-depth*.86;
 const sn=snout,q=p.shark?.952:.853;
 const profile=p.shark?
  [[-.44,0,.44,.521],[-.201,.016,.883,.884],[0,.021,1,1.006],[.212,.062,.968,.874],
   [.391,.119,.882,.659],[.593,.186,.738,.458],[.79,.18,.583,.309],[.917,.148,.408,.201],[1.011,.1,.036,.057]]:
  [[-.435,.124,.065,.105],[-.34,.149,.632,.645],[-.159,.146,.96,.886*brow],
  [.045,.116,1.015,.886*brow],[.158,.133,.94,.798],[.248,.103,q,.648],
  [.36,.04,.758,.587],[.48,nose*.38,sn*1.046,.501],[.68,nose*.815,sn*.94,depth*.979],
  [.854,nose,sn,depth],[.971,nose-.054,sn*.91,depth*.781],[1.008,nose-.1,.07,.04]];
 const scale=rows=>rows.map(([z,y,x,v])=>[z*l,y*h,w*x,h*v]);
 loft(g,b,scale(profile),c,mix(c,d,.62),long||p.shark?.64:.789,20);
 const lower=p.shark?
  [[-.22,-.34,.731,.54],[.083,-.439,.923,.459],[.286,-.456,.878,.357],[.454,-.435,.786,.269],[.627,-.393,.606,.234],[.768,-.346,.416,.163],[.818,-.312,.02,.02]]:
  [[-.19,-.322,.533,.189],[-.058,-.431,.928,.428],[.156,-.497,.914,.385],[.335,-.537,.756,.263],
   [.568,jawY*.955,sn*.9,depth*.473],[.794,jawY-.073,sn*.861,depth*.495],[.946,jawY-.078,sn*.778,depth*.376],[.987,jawY-.08,.018,.014]];
 const local=r=>[r[0]-o[2],r[1]-o[1],r[2],r[3]];
 loft(g,j,scale(lower).map(local),mix(c,d,.362),d,.697,16);
 if((p.toothed||long)&&!p.shark){
   g.mat=20;g.pat=0;
   loft(g,j,scale([[.066,-.343,.571,.142],[.423,jawY+.033,.54,.106],[.782,jawY+.032,sn*.74,.103],[.97,jawY,.059,.016]]).map(local),0x853d35,0x4e2722);
   g.mat=0;g.pat=1;
 }
 for(const s of S){
  const P=(x,y,z)=>[s*x*w,y*h,z*l],J=(x,y,z)=>[s*x*w,y*h-o[1],z*l-o[2]];
  const iris=p.iris??(mammal?0x663a19:0xad7328);
  const r=w*(p.eye??(p.sauropod?.144:p.trunk?.091:p.bird?.187:.138));
  eye(g,b,p.shark?P(.841,.156,.455):P(.897,.29,.191),r,s,c,iris,p.cat?.471:.188);
  if(!p.shark)ring(g,b,[P(.734,.452,-.231),P(.935,.24,-.09),P(1,-.023,.039),P(.925,-.16,.215),P(.666,-.27,.417)],
    [.143,.207,.178,.102,.024].map(a=>a*w),tone(c,.909),null,9);
  if(!p.trunk&&!p.shark){
   const mat=g.mat;g.mat=19;g.pat=0;
   globe(g,b,P(sn*.917,nose+depth*.419,.869),[w*.058,h*.081,l*.044],0x211b15,{ry:-s*.232});
   g.mat=mat;g.pat=1;
  }
  if(long||p.toothed||p.shark||p.fangs){
   const count=p.shark?12:long?16:9;
   g.pat=0;
   for(let k=0;k<count;k++){
    const t=k/(count-1),z=p.shark?.351+.426*t:.378+.548*t,x=p.shark?.864-.32*t:sn+(.727-sn)*(1-t)**3-.037*Math.sin(t*PI);
    const y=p.shark?-.466+.367*t-.03*Math.sin(t*PI):-.364*(1-t)+jawY*t+.045*Math.sin(2*PI*t);
    const L=(p.shark?.222:long?.362:.245)*(.87+.172*Math.cos(21*t)+(k===3?.47:0));
    const rad=Math.min(w*.077,l*.245/count);
    if(p.shark){
      const a=g.vcount;
      g._push(...P(x,y+.085,z-.021),s,0,0,g._col(0xe0cfa9),b,null);
      g._push(...P(x,y+.085,z+.024),s,0,0,g._col(0xf1ebc9),b,null);
      g._push(...P(x-.038,y-L,z-.01),s,0,0,g._col(0xb4a487),b,null);
      if(s>0)g.i.push(a,a+1,a+2);else g.i.push(a,a+2,a+1);
    }else spike(g,b,[P(x,y+.102,z),P(x,y-.049,z),P(x*.929,y-L,z-.015)],rad,0xe6d8b1,.72);
    if(k%2===0)spike(g,j,[J(x*.922,y-.205,z+.016),J(x*.937,y-.071,z+.016),J(x*.866,y+.093,z+.01)],rad*.91,0xe5d5ac,.76);
   }
   g.pat=1;
  }
  if(p.fangs)spike(g,b,[P(.649,-.235,.559),P(.704,-.716,.594),P(.724,-1.322,.564),P(.691,-1.914,.42)],w*.142,0xe9d6b4,.63);
  if(p.tusks&&!p.trunk||p.boar||id==='kapro'){
    spike(g,j,[J(.532,-.688,.644),J(.74,-.501,.764),J(.872,-.04,.857),J(.911,.31,.749)],w*.143,0xdbc296,.814);
  }
  if(mammal){
    const ear=p.ears||w*.36;
    const pointed=p.wolf||id==='equus'||p.deer&&!p.wool;
    ring(g,b,[P(.619,.573,-.127),P(.881,.729,-.174),[s*(w*.871+ear*.64),h*.779+ear*.481,-.187*l],
      [s*(w*.912+ear*.72),h*.839+ear*(pointed?1.245:.744),-.155*l]],
      [[.5,.49],[.72,.55],[.586,.352],[pointed?.038:.276,.074]].map(v=>v.map(q=>ear*q)),c,tone(c,.62),9);
    globe(g,b,[s*(w*.821+ear*.248),h*.751+ear*.415,-.102*l],[ear*.319,ear*(pointed?.52:.38),ear*.107],mix(c,0x974c3e,.477),{rz:-s*.433});
  }
  if(p.croc||p.sauropod||p.lizard){
    for(let k=0;k<6;k++)plate(g,b,P(.713-.066*k,.61-.107*k,.014+k*.099),[s,.68,0],w*.137,l*.092,w*.125,c,k);
  }
 }
 if(mammal&&!p.trunk&&!p.deer&&!p.nose){
   g.pat=0;g.mat=19;
   globe(g,b,[0,h*nose,l*.961],[w*sn*.899,h*depth*.804,l*.104],0x241e1b);
   g.mat=0;g.pat=1;
 }
 if((avian&&p.shape!=="flyer")||p.bird||p.herb&&p.frill){
  const bc=p.beak||mix(accent,0xae8a55,.316),flat=p.duck||id==='pela';
  const hook=p.hookBill?.596:flat?.077:.306;
  g.pat=0;
  loft(g,b,scale([[.371,.036,.647,.46],[.503,.012,.709,.478],[.779,-.037,flat?.829:.498,.356],
   [.983,-.103,flat?.911:.328,.291],[1.082,-.215,flat?.635:.201,.214],[1.099,-.247-hook,.033,.023]]),bc,tone(bc,.574),.744);
  loft(g,j,scale([[.382,-.483,.511,.157],[.692,-.511,flat?.698:.476,.177],[.993,-.485,flat?.813:.226,.107],[1.068,-.416,.049,.026]]).map(local),tone(bc,.713),tone(bc,.537),.67);
  g.pat=1;
 }
}
