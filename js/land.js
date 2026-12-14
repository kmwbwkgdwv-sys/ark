// Terre­strial frame proportions, individual crests, snouts and weight distribution.
import {body,skull,mix,tone,PI,S,arc,bone,ring,spike,globe,loft} from './surface.js';
import {plate,forelimb} from './sculpt.js';
import {legHide} from './dermis.js';
import {hindFoot,sail} from './profiles.js';
import {wings} from './sky.js';
const anatomy={
 dodo:{lr:.077,bl:.413,bw:.297,bh:.31,nl:.304,na:.733,hl:.32,hw:.147,hh:.159,tl:.231,al:.178,collar:.502,bend:.128,hookBill:true,eye:.164,pitch:.064},
 gastor:{bl:.871,bw:.522,bh:.628,nl:.716,na:.592,hl:.639,hw:.237,hh:.302,tl:.49,al:.322,hookBill:true,eye:.168,back:.14,pitch:.13},
 compy:{na:.878,nl:.311,hl:.207,hh:.072,tr:.064,al:.191,tl:.691,pitch:.145,bend:.132},
 galli:{na:.514,nl:1.315,hl:.399,hh:.137,tl:2.19,bw:.336,bl:.879,al:.649,bend:.327,bill:true,eye:.216,collar:.447,pitch:.119},
 pachy:{na:1.183,nl:.545,hl:.54,hw:.252,hh:.289,tl:2.016,tr:.319,bh:.518,bl:.883,bw:.425,al:.373,bill:true,back:.094,pitch:.226},
 yuty:{na:1.445,nl:1.15,hw:.535,hl:1.536,hh:.66,tl:4.633,tr:.667,bw:.883,bh:1.052,al:.772,chest:1.108,collar:.744,mass:.667,pitch:.407},
 ovirap:{na:.734,nl:.578,hh:.204,hw:.163,hl:.325,tl:1.198,al:.514,bill:true,hookBill:true,eye:.206,collar:.566,bend:.138,pitch:.155},
 troodon:{na:1.018,nl:.531,hl:.395,hh:.149,hw:.135,tl:1.322,al:.432,eye:.21,pitch:.191},
 maia:{na:1.044,nl:.969,bh:.761,bl:1.549,bw:.718,tr:.476,tl:2.982,hl:.82,hw:.305,hh:.344,al:1.104,back:.109,pitch:.186},
 bronto:{na:.91,nl:7.451,hl:1.146,hw:.493,hh:.478,tl:10.44,tr:1.325,lr:.652,back:.119,haunch:1.076,collar:.572,bend:.615,gut:1.08,pitch:.32},
 diplo:{na:1.262,nl:7.12,hl:.916,hw:.356,hh:.309,tl:11.78,tr:.933,lr:.412,back:-.057,haunch:1.138,collar:.512,bend:-.327,gut:1.044,pitch:.303},
 brachio:{na:.417,nl:8.64,hl:1.219,hw:.508,hh:.514,tl:5.86,tr:1.135,lr:.673,back:.436,haunch:.922,collar:.626,bend:.448,chest:1.142,browSize:1.212,pitch:.281},
 sarco:{bl:2.024,bh:.438,nl:.361,hl:1.812,hw:.39,hh:.247,tr:.44,tl:3.421,na:1.67,collar:.771,lr:.145,depth:.318,snout:.476,eye:.101},
 kapro:{nl:.377,na:1.478,hl:1.068,hw:.241,hh:.197,tr:.331,tl:2.142,lr:.109,collar:.771,depth:.375,snout:.606,eye:.117},
 megalania:{nl:.628,na:1.301,hl:.629,hw:.309,tl:2.864,tr:.371,lr:.112,collar:.582,depth:.345,snout:.462,pitch:.17},
 dimetro:{nl:.384,na:1.406,hl:.837,hh:.317,hw:.289,lr:.137,tl:2.202,collar:.728,depth:.455,snout:.496,pitch:.156},
 lystro:{nl:.189,na:1.55,hl:.318,hh:.188,hw:.169,tl:.195,tr:.088,lr:.083,collar:.681,browSize:1.24,pitch:.203},
 moschops:{na:1.666,nl:.349,hl:.511,hw:.325,hh:.33,back:.298,chest:1.123,collar:.756,tr:.219,tl:.611,lr:.203,pitch:.245},
 doed:{nl:.329,na:1.796,hl:.49,hw:.223,hh:.236,bh:.79,tl:1.824,tr:.25,lr:.202,collar:.488,chest:1.056,gut:1.083,haunch:1.06,pitch:.115},
 proto:{nl:.246,na:1.68,hl:.432,hw:.23,hh:.22,tl:.813,tr:.145,lr:.103,back:.217,pitch:.217},
 saurope:{bl:1.918,nl:.478,na:1.902,hl:.61,hw:.353,hh:.284,tl:2.466,tr:.418,lr:.184,collar:.542,back:.111,pitch:.109},
 mammoth:{hip:2.26,bl:2.27,hw:.773,hh:.917,hl:1.166,nl:.716,na:1.783,lr:.432,back:.474,chest:1.077,gut:1.049,collar:.672,drop:.244,eye:.089},
 phiomia:{nl:.442,na:1.613,hh:.417,hl:.634,lr:.199,collar:.712,back:.197,drop:.354},
 saber:{na:1.377,nl:.433,hl:.529,hw:.352,hh:.353,lr:.157,back:.218,chest:1.124,tr:.113,drop:.498,eye:.148,toothed:true,pitch:.137},
 direwolf:{bl:1.094,nl:.617,na:1.138,hl:.643,hw:.263,hh:.289,lr:.117,back:.197,collar:.756,gut:.881,chest:1.129,tl:1.003,tr:.169,drop:1.063,toothed:true,pitch:.253},
 rhino:{nl:.541,na:1.92,hl:1.028,hh:.477,hw:.489,lr:.269,back:.364,collar:.753,browSize:1.155,snout:.741,pitch:.301},
 megalo:{nl:.898,na:.594,hl:.594,lr:.098,back:.179,gut:.944,drop:.167,pitch:.394},
 daeodon:{nl:.522,na:1.714,hl:.946,hw:.366,hh:.445,chest:1.108,back:.348,haunch:.863,collar:.745,pitch:.255,snout:.474},
 thyla:{nl:.44,na:1.24,hw:.293,hh:.32,back:.191,gut:.941,tl:1.083,tr:.154,drop:.772,toothed:true,pitch:.207},
 castor:{hl:.54,hw:.356,hh:.296,tl:1.162,lr:.146,back:.167,drop:.855,collar:.729,snout:.778},
 equus:{nl:1.081,na:.716,hw:.214,hl:.713,hh:.268,lr:.099,tl:.923,tr:.109,drop:1.659,back:.181,collar:.579,snout:.514,pitch:.607},
 ovis:{nl:.372,na:.817,hl:.363,hw:.175,hh:.216,lr:.083,back:.132,collar:.61,pitch:.331},
 paracer:{nl:1.938,na:.625,hl:1.249,hh:.582,hw:.516,lr:.393,back:.396,chest:1.09,collar:.706,pitch:.414},
 megather:{nl:.624,na:1.288,hl:.726,lr:.307,tl:1.229,tr:.479,back:.214,collar:.636,pitch:.236},
 chalico:{nl:.823,na:.841,hl:.699,hw:.272,lr:.225,back:.442,haunch:.812,collar:.618,pitch:.312},
 andrew:{hip:1.399,na:1.53,nl:.613,hl:1.143,hh:.429,lr:.213,back:.294,collar:.712,snout:.551,toothed:true,pitch:.163},
 direbear:{nl:.549,na:1.51,hl:.743,hh:.416,hw:.427,lr:.266,bear:true,back:.343,collar:.755,chest:1.119,drop:.22,toothed:true,pitch:.253},
 hyaeno:{nl:.445,na:1.213,hl:.483,hw:.196,hh:.226,lr:.087,back:.379,haunch:.769,tl:.484,drop:.972,toothed:true,pitch:.238},
 otter:{nl:.173,na:1.047,tl:.492,tr:.09,hl:.151,hw:.092,hh:.086,lr:.041,drop:.877,eye:.127},
 dragon:{nl:2.22,na:.939,hl:1.41,hw:.536,hh:.491,lr:.361,back:.196,collar:.622,toothed:true,pitch:.194},
 wyv_fire:{nl:1.838,na:.99,hl:1.03,hw:.337,hh:.36,tl:4.018,lr:.199,back:.181,toothed:true,pitch:.201},
 wyv_light:{nl:1.962,na:.934,hl:1.109,hw:.291,hh:.291,tl:4.519,tr:.28,lr:.187,ws:6.258,toothed:true,pitch:.16},
 wyv_poison:{nl:1.754,na:1.176,hl:.971,hw:.437,hh:.358,bw:.667,tr:.366,lr:.207,tl:3.927,toothed:true,pitch:.21},
 griffin:{na:.765,nl:.862,hl:.617,hw:.295,hh:.308,tl:1.86,lr:.196,bill:true,hookBill:true,chest:1.112,pitch:.196}
};
function ornament(g,p,c,d,a){
 const {id,hw:w,hh:h,hl:l}=p,ivory=0xe6d2a6;
 const P=(x,y,z)=>[x*w,y*h,z*l];
 const horn=(path,r,col=ivory)=>spike(g,2,path.map(q=>P(...q)),r*w,col,.79);
 if(p.dome||id==='ovirap'||id==='maia'||id==='brachio'){
  const tall=p.dome?1.698:id==='ovirap'?1.676:id==='maia'?1.185:1.446;
  const wide=p.dome?1.032:id==='ovirap'?.347:.709;
  loft(g,2,[[-.417,.655,.033,.044],[-.297,.667,.732,.366],[-.106,.886,1,tall-.886],[.123,.957,.978,tall-.958],[.313,.74,.692,.382],[.414,.568,.073,.069]].map(([z,y,r,v])=>[l*z,h*y,w*r*wide,h*v]),id==='brachio'?c:mix(a,ivory,.21),c,.883);
 }
 if(p.trunk){
  const length=id==='mammoth'?2.17:.558;
  const path=arc(21,t=>[w*.123*Math.sin(6*t),-h*.086-length*(1.38*t-.465*t**5),l*(.785+.277*Math.sin(4.71*t)+.818*t**4)]);
  ring(g,2,path,arc(21,t=>w*(.49-.372*t+.034*Math.cos(20*PI*t))),tone(c,.856),d,12);
  for(let i=3;i<19;i+=2)ring(g,2,[path[i-1],path[i],path[i+1]],[.94,1.09,.91].map(r=>r*w*(.497-.372*i/20)),tone(c,.714),null,10);
 }
 if(p.nose){
  horn([[0,.023,.747],[0,.769,.801],[0,1.62,.77],[0,2.304,.659],[0,2.869,.487]],.417,0xa18b69);
  horn([[0,.341,.442],[0,.928,.427],[0,1.334,.333]],.292,0x9a8464);
 }
 if(p.sail)sail(g,p,c,a);
 if(p.shell){
  const H=p.bh;
  globe(g,7,[0,-H*.126,-p.tl*.239],[H*.31,H*.286,H*.334],tone(c,.866));
  for(let i=0;i<9;i++){const u=i*PI*2/9;plate(g,7,[H*.204*Math.cos(u),H*(.204*Math.sin(u)-.126),-p.tl*.239],[Math.cos(u),Math.sin(u),0],H*.144,H*.231,H*.338,a,i)}
 }
 if(id==='proto'){
  for(let i=0;i<=24;i++){
   const u=i*PI/24,pt=[w*Math.cos(u)*1.13,h*(.26+Math.sin(u)*1.174),-.089*l];
   ring(g,2,[[0,0,0],[pt[0]*.83,pt[1]*.857,-.156*l],pt],[w*.27,w*.202,w*.162],mix(c,a,.275+.183*Math.sin(u*6)),null,6);
   if(i%2===0)plate(g,2,pt,[Math.cos(u),Math.sin(u),.16],w*.157,w*.158,w*.158,d,i);
  }
 }
 for(const s of S){
  if(p.trunk){
   const L=id==='mammoth'?1:.383;
   spike(g,2,arc(13,t=>[s*w*(.55+L*1.254*Math.sin(PI*.926*t)),h*(-.23-L*.941*Math.sin(PI*t)+L*.721*t**3),l*(.51+L*(1.808*t+.244*Math.sin(PI*t)))]),w*.247,ivory,.722);
  }
  if(p.antlers){
   const pt=t=>P(s*(.586+3.12*t),.754+2.175*t+.375*Math.sin(t*6.13),-.026-.873*t);
   spike(g,2,arc(11,pt),w*.214,ivory,.51);
   for(let i=0;i<6;i++){
    const t=.13+i*.132,[x,y,z]=pt(t);
    spike(g,2,[[x,y,z],[x+s*w*.137,y+h*.563,z+l*.114],[x+s*w*.26,y+h*(1.17+.512*Math.sin(i)),z+l*(.25-.066*i)]],w*.132,ivory);
   }
  }
  if(p.curl)spike(g,2,arc(20,t=>P(s*(.671+.856*t),.273+.861*Math.sin(t*5.82)*(1-t*.44),-.338-.52*Math.cos(t*5.82)*(1-t*.5))),w*.361,0x947556,.585);
  if(p.dome)for(let k=0;k<5;k++)horn([[s*.71,.633-k*.123,-.15],[s*1.116,.66-k*.122,-.303],[s*(1.425-k*.066),.846-k*.144,-.57]],.153);
  if(id==='yuty'||id==='troodon')for(let k=0;k<6;k++)plate(g,2,P(.682*s,.722+.084*Math.sin(k),-.126+.069*k),[s*.57,.883,0],w*.132,l*.079,w*(id==='yuty'?.37:.25),mix(c,a,.57),k);
  if(p.horns){
   const len=id==='wyv_light'?1.67:id==='wyv_poison'?.773:1.22;
   for(let k=0;k<3;k++)horn([[s*.632,.651-.377*k,.07],[s*.97,1.112-.427*k,-.169],[s*(1.21+.236*k),1.276-.645*k,-.431],[s*1.08,1.761-.81*k,-len*(1-.21*k)]],.251,mix(a,ivory,.371));
  }
  if(p.armor){
   for(let k=0;k<4;k++){
    const H=p.bh,W=p.bw;
    spike(g,0,[[s*.644*W,H*.254,p.bl*(.675-k*.178)],[s*W,H*.553,p.bl*(.607-k*.178)],[s*W*(1.89-.17*k),H*(1.19-.166*k),p.bl*(.217-k*.116)]],H*.208,ivory);
   }
  }
  if(p.mane||id==='hyaeno')for(let k=0;k<15;k++){
    const t=k/15;
    spike(g,1,[[s*.024,p.nl*t*Math.cos(p.na),p.nl*t*Math.sin(p.na)],[s*.065,p.nl*t*Math.cos(p.na)+p.bh*.529,p.nl*t*Math.sin(p.na)-p.bw*.553],[s*.125,p.nl*t*Math.cos(p.na)+p.bh*.586,p.nl*t*Math.sin(p.na)-p.bw*.916]],p.bw*.127,tone(a,.648));
  }
 }
}
// Pad and claws are children of the ankle. Use outward elbows for sprawling animals.
function foot(g,p,b,r,c,s,front){
 const hoof=p.deer||p.boar,cat=p.cat||p.wolf||p.bear,thick=p.sauropod||p.trunk||p.nose;
 const n=thick?(front?5:4):hoof?2:cat||p.sprawl?4:3;
 const dark=mix(c,0x28211d,.477);
 const width=hoof?.813:thick?1.154:1.031;
 const depth=thick?1.097:hoof?.874:1.181;
 ring(g,b,[[0,.397*r,0],[0,.071*r,0],[0,-.245*r,.156*r],[0,-.408*r,.223*r],[0,-.489*r,.223*r]],
 [[.76,.82],[.83,.884],[width,depth],[width,depth],[width*.838,depth*.842]].map(v=>v.map(q=>q*r)),hoof?dark:c,dark,10);
 for(let i=0;i<n;i++){
  const u=(i/(n-1)-.5)*1.73, y=-.229*r, z=(depth-.292*u*u)*r;
  if(thick){
    const a=u*1.117;
    g.pat=0;
    globe(g,b,[r*width*.967*Math.sin(a),-.297*r,r*(.186+depth*.983*Math.cos(a))],
     [r*.213,r*.183,r*.122],mix(dark,0xc4ac85,.558),{ry:a});
    g.pat=1;
    continue;
  }
  const len=p.sprawl?r*1.184:cat?r*.596:r*.365;
  const pt=(t,h)=>[r*u*width*(.704+.426*t),y+h*r,z+len*t];
  const rad=hoof?.422:thick?.286:.303;
  ring(g,b,[pt(-.589,.164),pt(.052,.022),pt(.608,.013),pt(1,-.111)],[.951,1,.814,.485].map(v=>v*rad*r),hoof?0x3e342b:dark,null,7);
  if(!hoof)spike(g,b,[pt(.449,.102),pt(.943,.092),pt(p.sloth&&front?3.415:1.291,-.179)],r*.149,0x453832);
 }
}
function reptileLeg(g,p,bones,u,f,s,front,r,c,d,L){
 const b=u+1,tip=bones[b].o;
 const pt=(t,q)=>[s*t*L,-q*L,(front?-.311:.254)*t*L];
 ring(g,u,[pt(-.26,-.268),pt(.108,-.149),pt(.514,.006),pt(.756,.166),tip],[1.3,1.455,1.307,.91,.812].map(a=>a*r),c,d,10);
 const end=bones[f].o;
 ring(g,b,[[0,r*.46,0],[s*.13*L,-.123*L,.07*L],[s*.127*L,-.322*L,.126*L],end],[.823,1.05,.91,.617].map(a=>a*r),c,d,10);
}
export function land(g,id,src,cols,theropod){
 const cfg=anatomy[id];if(!cfg)throw Error('Missing land profile '+id);
 const stature={sarco:.528,kapro:.472,megalania:.568,dimetro:.552,mammoth:2.51,bronto:3.86,diplo:2.96,brachio:4.31,saber:1.04,rhino:1.39,doed:.915,lystro:.397,moschops:.966,proto:.488,saurope:.831,castor:.797,otter:.191,phiomia:1.125,direbear:1.35};
 const p={...src,...cfg,id,hip:stature[id]??cfg.hip??src.hip},[c,d,a]=cols,{hip,bl:L,bh:H,bw:W,nl:N,na,tl}=p;
 const two=p.shape==='biped',dragon=p.shape==='dragon',long=p.sauropod;
 const bones=[bone(-1,0,hip,0),bone(0,0,H*p.back||H*.208,L*(two?.759:.812)),null,bone(2,0,-p.hh*.3,p.hl*.12),
 bone(0,0,H*(p.shape==='mammal'?.23:.1),-L*(two?.736:.822))];
 for(let i=5;i<8;i++)bones.push(bone(i-1,0,0,-tl*.25));
 let neck=[1],parent=1;
 if(long){parent=16;neck.push(16);bones[16]=bone(1,0,Math.cos(na)*N*.5,Math.sin(na)*N*.5)}
 bones[2]=bone(parent,0,Math.cos(na)*N/neck.length,Math.sin(na)*N/neck.length);
 const map={neck,head:2,jaw:3,tail:[4,5,6,7],legs:[],[two?'biped':'quad']:true};
 const len=hip-H*(two?.15:.3),lr=p.lr||W*(p.bird?.355:p.sickle?.317:.297);
 if(two){
  for(const [i,s] of [[8,1],[11,-1]]){
   bones[i]=bone(0,s*W*.66,-.15*H,-.119*L);
   bones[i+1]=bone(i,0,-.45*len,len*.08);
   bones[i+2]=bone(i+1,0,-.4*len,-len*.12);
   bones[i===8?14:15]=bone(0,s*W*.83,-H*.196,L*.588);
   map.legs.push({u:i,l:i+1,f:i+2,ph:i===8?0:PI});
  }
  map.arms=[14,15];
 }else{
  const first=long?17:16;
  // Reserve the ankle pad height before solving the leg. Columnar limbs bend less than running limbs.
  const column=long||p.trunk||p.nose||id==='paracer';
  p.column=!!column;
  p.strut=Math.max(.77,(column?.964:.986)-.508*lr/len);
  for(let i=0;i<4;i++){
   const u=8+i*2,s=i%2?-1:1,front=i<2,f=first+i;
   bones[u]=bone(0,s*W*(p.sprawl?.732:.671),-.3*H,L*(front?.59:-.542));
   bones[u+1]=p.sprawl?bone(u,s*.842*len,-.285*len,(front?-.207:.207)*len):bone(u,0,-len*p.strut*.52,len*(front?-.069:.086)*(column?.25:1));
   bones[f]=bone(u+1,p.sprawl?s*.088*len:0,p.sprawl?-(.626*len-.431*lr):-p.strut*.48*len,p.sprawl?-bones[u+1].o[2]:-bones[u+1].o[2]);
   map.legs.push({u,l:u+1,f,ph:i===0||i===3?0:PI});
  }
  if(dragon){
   map.wings=[];
   for(const s of [1,-1]){
    const u=bones.length;
    bones.push(bone(0,s*W*.676,H*.506,L*.317),bone(u,s*p.ws*.45,0,0));
    map.wings.push([u,u+1,s]);
   }
  }
 }
 g.pat=1;body(g,p,bones,map,c,d);
 if(id==='yuty'||id==='compy'||id==='troodon')theropod(g,p,c,d,a);
 else skull(g,p,map,bones,c,d,a);
 ornament(g,p,c,d,a);
 for(const {u,l,f} of map.legs){
  const s=Math.sign(bones[u].o[0]),front=!two&&u<12;
  const r=lr*(front?(p.sloth?1.191:p.cat?1.073:1):p.sprawl?1.14:1);
  if(p.sprawl)reptileLeg(g,p,bones,u,f,s,front,r,c,d,len);
  else legHide(g,bones,u,l,two?len:len*p.strut,r,c,!two,p.mass||0,two?null:p);
  if(two)hindFoot(g,f,len,r,c,s,p.sickle);
  else foot(g,p,f,r,c,s,front);
 }
 if(two)for(const b of map.arms){
   const s=b===14?1:-1, r=lr*(p.armBig?.593:p.bird?.52:.403),al=p.al;
   forelimb(g,b,s,r,al,c,d);
   if(!p.bird)for(let k=-1;k<=1;k++){
    const tip=(y,z)=>[(.47*s+k*.54)*r,y*al,z*al];
    ring(g,b,[tip(-.729,.244),tip(-.817,.321),tip(-.85,.418)],[r*.341,r*.307,r*.211],c);
    spike(g,b,[tip(-.849,.411),tip(-.929,.49),tip(-.99,.452),tip(-1.02,.375)],r*.231,0x392e23,.738);
   }
   if(p.feathers||p.bird){
    g.pat=0;
    for(let i=0;i<9;i++)g.feather(.223*al,(.521-.02*i)*al,i%2?a:c,{x:s*r,y:-al*(.193+.058*i),z:al*(-.1+.053*i),rx:-2.101,ry:s*.244},b,.037*al);
    g.pat=1;
   }
 }
 if(dragon)wings(g,p,map.wings,c,d,a);
 if(p.feathers||p.bird||p.griffin){
  g.pat=0;
  for(let i=-5;i<=5;i++)g.feather(p.bl*.179,p.bl*(.799-.06*Math.abs(i)),i%2?a:c,{y:-H*.101,z:-tl*.074,rx:-1.564,ry:i*.092},7,H*.112);
  g.pat=1;
 }
 return {bones,p,meta:{map,seat:[0,hip+H*(two?.864:.942),L*.103],head:2,mouth:[0,0,p.hl]}};
}
export function primate(g,id,src,cols,bones){
 const [c,d,a]=cols,p={...src,id,fur:true},dark=tone(c,.559);
 g.pat=1;
 ring(g,1,[[0,-.235,0],[0,.054,.026],[0,.198,.04],[0,.407,.032],[0,.506,.012],[0,.592,.067]],[[.178,.173],[.231,.215],[.257,.216],[.351,.273],[.329,.241],[.189,.156]],c,d,17);
 bones[2].o=[0,.513,.212];
 for(const s of S){
  // Trapezius and pectoral planes on the forward-leaning shoulder girdle.
  ring(g,1,[[0,.512,.024],[s*.153,.505,.033],[s*.257,.438,.041],[s*.331,.359,.053]], [.094,.163,.204,.128],c,d,14);
  globe(g,1,[s*.156,.325,.202],[.169,.144,.113],tone(c,.866),{rz:s*.127});
 }
 for(const s of S){
  const b=s===1?4:6,k=s===1?8:10;
  bones[b].o=[s*.298,.42,.039];bones[b+1].o=[s*.043,-.423,.037];
  ring(g,b,[[0,.124,0],[s*.054,-.029,0],[s*.063,-.219,.009],bones[b+1].o],[.127,.19,.145,.102],c,d,11);
  ring(g,b+1,[[0,.093,0],[0,-.084,.029],[s*.036,-.37,.104],[s*.03,-.504,.118]],[.099,.134,.084,.112],tone(c,.81),d,11);
  for(let i=-2;i<=2;i++)ring(g,b+1,[[s*.05,-.465,.121+i*.039],[s*.04,-.622,.143+i*.041],[0,-.669,.139+i*.036]],[.036,.034,.02],dark,null,6);
  ring(g,k,[[0,.137,0],[0,-.086,0],[0,-.269,.022],[0,-.453,0]],[.092,.153,.142,.086],c,d,11);
  ring(g,k+1,[[0,.056,0],[0,-.141,-.032],[0,-.359,0],[0,-.412,.112],[0,-.411,.213]],[.092,.109,.076,.087,.041],dark,d,10);
 }
 g.pat=0;
 loft(g,2,[[-.194,.059,.086,.097],[-.082,.104,.196,.222],[.061,.08,.192,.202],[.154,.018,.133,.155],[.215,-.057,.139,.081],[.246,-.083,.057,.045]],dark,c);
 for(const s of S){
  globe(g,2,[s*.068,.082,.174],[.031,.023,.024],0xa97027);
  globe(g,2,[s*.068,.082,.193],[.016,.016,.015],0x0f0b09);
  ring(g,2,[[0,.124,.159],[s*.094,.149,.153],[s*.174,.088,.09]],[.028,.047,.021],c);
  globe(g,2,[s*.039,.006,.209],[.026,.017,.019],0x120f0d);
  spike(g,2,[[s*.084,-.044,.191],[s*.087,-.14,.206],[s*.072,-.201,.199]],.023,0xd4b783);
 }
 return {p,bones,meta:{seat:[0,1.864,0],head:2,mouth:[0,0,.244],map:{human:true}}};
}
