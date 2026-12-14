import {body,skull,eye,mix,tone,PI,S,arc,bone,ring,spike,globe,loft} from './surface.js';
import {plate} from './sculpt.js';
import {Geo} from './engine/geom.js';
const aquatic={
 mega:{bl:3.991,bw:1.062,bh:1.085,hl:1.718,tl:2.298,hw:.978,hh:.784,shark:true,collar:.764,snout:.446,depth:.349,eye:.071},
 ichthy:{bl:2.321,bw:.518,bh:.516,hl:1.137,tl:1.159,hw:.416,hh:.387,collar:.693,snout:.21,depth:.213,eye:.213,toothed:true},
 eel:{bl:2.286,bw:.176,bh:.193,hl:.376,tl:2.044,hw:.172,hh:.158,collar:.838,snout:.788,depth:.437,eye:.098},
 piranha:{bl:.927,bw:.258,bh:.508,hl:.43,tl:.381,hw:.242,hh:.323,collar:.642,snout:.742,eye:.197,toothed:true},
 dunkle:{bl:2.97,bw:.918,bh:1.013,hl:1.24,tl:1.408,hw:.842,hh:.774,collar:.862,snout:.768,browSize:1.152,eye:.121,toothed:true},
 helico:{bl:2.689,bw:.639,bh:.679,hl:1.078,tl:1.56,hw:.589,hh:.426,shark:true,collar:.719,eye:.111,snout:.51},
 mosa:{bl:7.199,bw:1.281,bh:1.224,hl:2.552,tl:5.688,hw:.932,hh:.729,nl:.561,collar:.774,eye:.112,depth:.419,snout:.46},
 krono:{bl:4.452,bw:1.264,bh:1.051,hl:2.459,tl:2.684,hw:1.024,hh:.721,nl:.585,collar:.891,snout:.616,eye:.109,depth:.436},
 plesio:{bl:3.14,bw:1.089,bh:.881,hl:.769,tl:1.643,hw:.268,hh:.227,nl:4.388,collar:.505,croc:true,eye:.192,bend:.447},
 basilo:{bl:6.83,bw:.926,bh:.952,hl:1.839,tl:4.675,hw:.744,hh:.577,nl:.397,collar:.792,toothed:true,eye:.081,snout:.41}
};
// A swept, tapered fin. Chord and camber change independently along the span.
function fin(g,b,c,o,dir,span,chord,sweep,camber=.12){
 const f=g.vcount,idx=g.i.length,steps=Geo.detail<.85?6:12,n=10;
 for(let j=0;j<=steps;j++){
  const t=j/steps,w=chord*(.02+(1-t)**.638),mid=o[2]-sweep*(1.791*t-.791*t*t);
  for(let i=0;i<n;i++){
   const a=i*2*PI/n,x=Math.cos(a),z=Math.sin(a),d=w*x*camber*(1+.327*z);
   const v=g.vcount,u=f+j*n+(i+1)%n;
   g._push(o[0]+dir[0]*t*span+dir[1]*d,o[1]+dir[1]*t*span-dir[0]*d,mid+w*z,dir[1]*x,-dir[0]*x,z,g._col(tone(c,.854+.216*t+.058*z)),b,null);
   if(j)g.i.push(v-n,v,u,v-n,u,u-n);
  }
 }
 g.smoothRange(f,idx);
}
export function sea(g,id,src,cols){
 const p={...src,...aquatic[id],id},[c,d,a]=cols,{bl:L,bw:W,bh:H,tl:T,hl:l,hw:w,hh:h}=p;
 const fish=p.shape==='fish',eel=id==='eel',long=id==='plesio',m=id==='mosa',n=fish?2:3;
 p.tr=W*(eel?.86:.61);
 const bones=[bone(-1,0,0,0),bone(0,0,H*.031,L*.466)],map={fish,marine:!fish,head:fish?1:2,jaw:fish?2:3,neck:fish?[]:[1],tail:[],fins:[]};
 if(!fish)bones.push(bone(long?11:1,0,long?p.nl*.277:0,p.nl*(long?.433:1)));
 bones.push(bone(map.head,0,-h*.3,l*.12));
 for(let i=0;i<n;i++){
  map.tail.push(bones.length);
  bones.push(bone(i?bones.length-1:0,0,0,i?-T/n:-L*.457));
 }
 for(let i=0;i<(fish?2:4);i++){
   map.fins.push(bones.length);
   bones.push(bone(0,(i%2?-1:1)*W*.706,-H*.34,L*(i<2?.255:-.298)));
 }
 if(long){bones.push(bone(1,0,p.nl*.171,p.nl*.455));map.neck.push(11)}
 g.pat=1;body(g,p,bones,map,c,d);skull(g,p,map,bones,c,d,a);
 const tail=map.tail.at(-1),y=H*.058*Math.sin(5.1),B=map.head;
 if(!eel){
  if(!long&&id!=='krono')fin(g,0,c,[0,H*.746,L*.004],[0,1],H*(p.shark?1.335:m?.585:.922),L*.167,L*.196);
  for(const s of S){
   if(!long&&id!=='krono')fin(g,tail,tone(c,.874),[0,y,-T/n*.912],p.whale?[s,0]:[0,s],(p.whale?W*1.523:H*(s>0?1.359:.911)),.135*L,.191*L);
   if(fish)fin(g,0,c,[s*W*.341,-H*.57,-L*.26],[s*.55,-.589],H*.888,L*.088,L*.151);
  }
 }else{
  for(const b of map.tail)ring(g,b,arc(9,t=>[0,-H*(b===3?.819:.547)*(1-.404*t),-t*T/n]),arc(9,t=>[W*.064,H*(.401-.117*t)]),mix(a,c,.458),d);
 }
 for(let i=0;i<map.fins.length;i++){
   const s=i%2?-1:1;
   fin(g,map.fins[i],tone(c,.921),[0,0,0],[s,-.207],W*(fish?1.761:long?2.224:p.whale&&i>=2?.41:1.877),L*(fish?.097:.099),L*(fish?.22:.185));
 }
 if(fish&&!eel){
  for(const s of S)for(let i=0;i<5;i++){
    const z=L*(.158+i*.047),x=s*W*(.967-.155*i/5);
    ring(g,0,arc(5,t=>[x*(1-.244*(t-.5)**2),H*(.342-.718*t),z-.031*L*Math.sin(t*PI)]),[.004,.014,.014,.011,.003].map(r=>W*r),tone(c,.396),null,5);
  }
 }
 if(p.armorHead)for(const s of S)for(let k=0;k<5;k++){
   const t=k*.238;
   plate(g,B,[s*w*(.91-.62*t),h*(.213+.727*t),l*.054],[s*(1-t),t,.28],w*.361,l*.592,w*.191,mix(a,c,.693),k);
 }
 if(id==='helico'){
   const o=[0,-h*.506,l*.662];
   ring(g,2,arc(19,t=>[0,o[1]+h*.671*Math.sin(t*PI*2),o[2]+l*.236*Math.cos(t*PI*2)]),arc(19,t=>w*(.081+.064*t)),0xb3996e,null,7);
   for(let k=0;k<12;k++){
    const phi=PI*(.795+1.119*k/11),pt=t=>[0,o[1]+h*t*Math.sin(phi),o[2]+l*.374*t*Math.cos(phi)];
    spike(g,2,[pt(.639),pt(.854),pt(.991)],.087*w,0xeadfc8);
   }
 }
 return {p,bones,meta:{seat:[0,H,L*.128],head:B,mouth:[0,0,l],map}};
}
export function carapace(g,id,src,cols){
 const p={...src,id},[c,d,a]=cols,sc=id==='scorp',centi=id==='arthro',Q=p.queen;
 const {bw:W,bh:H,bl:L,ll:R}=p, ht=sc?.433:centi?.309:.538;
 const bones=[bone(-1,0,ht,0)],map=sc?{scorp:true,legs6:[9,15]}:{spider:true,legs8:[3,11]},count=sc?6:8;
 const face=sc?1:2;
 g.pat=1;
 if(sc){
  bones.push(bone(0,0,0,L*.802),bone(0,W*.69,0,L*.61),bone(0,-W*.69,0,L*.61));
  const T=p.tl/4;
  bones.push(bone(0,0,.043,-.851*L),bone(4,0,T*.66,-T*.763),bone(5,0,T,-T*.175),bone(6,0,T*.782,T*.537),bone(7,0,T*.228,T*.842));
  for(let k=4;k<=7;k++){
    const end=bones[k+1].o,r=W*(.349-.036*(k-4));
    ring(g,k,arc(7,t=>end.map(x=>x*t)),[.761,.974,1.102,1.08,.92,.736,.669].map(x=>x*r),k%2?c:tone(c,.872),d);
  }
  globe(g,8,[0,0,.067],[.104,.11,.179],a);
  spike(g,8,[[0,0,.092],[0,-.021,.266],[0,-.133,.348],[0,-.32,.344]],.077,0x271c16);
  for(const s of S){
   const b=s===1?2:3;
   ring(g,b,[[0,0,0],[s*.348,-.146,.171],[s*.414,-.095,.477],[s*.352,.029,.739],[s*.29,.046,.898],[s*.25,.027,1.17]],[.107,.09,.098,.191,.146,.026],c,d);
   spike(g,b,[[s*.304,.065,.804],[s*.131,.133,.927],[s*.127,.08,1.122]],.116,a);
  }
 }else bones.push(bone(0,0,centi?0:H*.431,-L*.691),bone(0,0,-H*.116,L*.853));
 if(centi||sc){
  const n=centi?19:8;
  for(let i=0;i<n;i++){
   const t=i/(n-1),z=L*(.79-1.72*t),w=W*(.83+.192*Math.sin(PI*t)),b=centi&&t>.62?1:0,k=z+(b?L*.691:0);
   loft(g,b,[[-1.438,.016,.815,.65],[-.767,.023,.998,.925],[.054,.014,1,1],[1.351,0,.821,.821]].map(([u,y,x,h])=>[k+L*u/n,y,w*x,H*h]),i%2?c:tone(c,.88),d,.617,12);
   for(const s of S){
    plate(g,b,[s*w*.74,H*.435,k],[s,.782,0],H*.47,L*1.197/n,H*.448,a,i);
    if(centi)ring(g,b,[[s*w*.662,0,k],[s*w*1.262,-.047,k-.088],[s*w*1.435,-ht*.747,k-.17],[s*w*1.662,-ht,k-.219]],[.046,.049,.027,.006],c,d,6);
   }
  }
 }else{
  loft(g,0,[[-L*.91,0,.108,.116],[-L*.23,.038,W,H],[L*.544,.047,W*.93,H*.872],[L,.003,W*.467,H*.571]],c,d);
  const ab=p.ab;
  loft(g,1,[[-ab*1.489,.12,.099,.114],[-ab*1.038,.197,W*1.153,H*1.263],[-ab*.463,.134,W*1.316,H*1.325],[ab*.26,.037,W*.714,H*.763],[ab*.43,0,.04,.071]],tone(c,.892),d);
  for(const s of S)for(let k=0;k<7;k++){
    const t=k/6;
    plate(g,1,[s*W*.668,H*(1.111+.514*Math.sin(t*PI)),-ab*t*1.096],[s,.7,0],W*.293,ab*.179,H*(Q?.772:.268),mix(c,a,.563),k);
  }
 }
 for(const s of S){
  for(let i=0;i<(sc?2:4);i++)globe(g,face,[s*W*(.109+i*.135),H*(.349-.056*i),.126-.012*i],[.047,.048,.038],i===0?a:0x110d0b);
  spike(g,face,[[s*.106,0,.02],[s*.143,-.05,.223],[s*.116,-.153,.247],[s*.036,-.233,.178]],.074,0x35231a,.688);
 }
 const base=bones.length;
 for(let i=0;i<count;i++){
   const s=i<count/2?1:-1,t=(i%(count/2))/(count/2-1),z=L*(.589-t*1.115);
   bones[base+i]=bone(0,s*W*.641,0,z);
   const len=R*(centi?.44:1),q=.634-t*1.246,b=base+i;
   const knee=[s*len*.79,len*.491,len*q],r=sc?.067:.079;
   bones[base+count+i]=bone(b,...knee);
   ring(g,b,[[0,0,0],[s*len*.274,len*.157,len*q*.54],[s*len*.57,len*.391,len*q*.81],knee],[r*1.41,r*.84,r*.766,r],c,d,8);
   ring(g,b+count,[[0,.014,0],[s*len*.092,-len*.109,len*q*.027],[s*len*.349,-len*.412-ht*.471,len*q*.282],[s*len*.422,-len*.491-ht,len*q*.392]],
     [r*.987,r*.834,r*.472,r*.097],tone(c,.876),d,8);
   plate(g,b+count,[0,.001,0],[s,1,.1],r,r,r*(Q?2:1.07),a,i);
 }
 return {bones,p,meta:{head:face,mouth:[0,0,L*.369],seat:[0,ht+H,0],map}};
}
