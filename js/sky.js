import {Geo} from './engine/geom.js';
import {body,skull,eye,mix,tone,S,PI,arc,bone,ring,spike,globe,loft} from './surface.js';
const plan={
 ptera:{bl:.631,bh:.304,nl:.536,hl:1.021,hw:.164,hh:.19,ws:3.578,bill:true,snout:.214,depth:.194,tl:.369,collar:.481,pitch:.07},
 quetz:{bl:1.438,bh:.622,nl:1.984,hl:2.114,hw:.275,hh:.314,ws:8.872,bill:true,snout:.252,depth:.257,tl:.871,collar:.462,bend:-.203,pitch:.156},
 tape:{bl:.531,nl:.44,hl:.661,hw:.164,hh:.203,ws:3.174,bill:true,tl:.352,collar:.51,pitch:.158},
 dimorph:{bl:.33,bh:.187,nl:.181,hl:.394,hw:.145,hh:.173,ws:1.188,tl:.712,toothed:true,eye:.186},
 rhampho:{bl:.351,nl:.251,hl:.492,hh:.124,ws:1.501,tl:1.113,toothed:true,snout:.267,depth:.235,eye:.187},
 argent:{bl:.822,bw:.467,bh:.461,nl:.442,hl:.552,hw:.239,hh:.275,ws:3.812,tl:.57,hookBill:true,eye:.164,back:.116},
 terator:{bl:.768,nl:.482,hl:.523,hw:.211,ws:4.163,tl:.564,hookBill:true,eye:.159},
 pela:{bl:.581,nl:.424,hl:.714,hw:.151,ws:3.671,tl:.44,eye:.126,depth:.169},
 snowowl:{bl:.738,nl:.245,hl:.428,hw:.434,hh:.418,ws:3.877,tl:.536,hookBill:true,collar:.773},
 bat:{bl:.418,bw:.237,bh:.24,nl:.136,hl:.237,hw:.166,hh:.171,ws:1.281,tl:.309,toothed:true,eye:.154}
};
// A cambered skin supported by a leading spar and folded finger rays.
export function wings(g,p,wingMap,c,d,a){
 const L=p.bl,span=p.ws,W=p.bw,bird=p.bird||p.griffin,thin=Geo.detail<.87;
 for(const [base,tip,s] of wingMap){
  const inner=span*.45, chord=Math.min(span*.44,L*(p.bat?1.128:p.shape==='dragon'?1.349:1.56));
  for(let section=0;section<2;section++){
   const b=section?tip:base, rows=thin?12:24,n=thin?6:11;
   function pos(t,v){
    const q=(section+t)/2;
    const rise=L*(.144*Math.sin(q*PI*2)+.196*q*q);
    const edge=L*(.262*Math.sin(q*PI)-.432*q*q);
    const taper=(1-.953*q**2.08)*(.953+.037*Math.cos(q*PI*12));
    const camber=Math.sin(v*PI)*chord*taper*(.131+.015*Math.cos(12*q*PI));
    return [s*t*inner,rise+camber-.107*v*chord*taper,edge-v*chord*taper];
   }
   g.pat=1;const st=g.vcount,idx=g.i.length;
   for(let i=0;i<=rows;i++)for(let k=0;k<=n;k++){
    const t=i/rows,v=k/n,q=(t+section)*.5,r=g.vcount;
    const pigment=tone(mix(c,bird?d:a,.167+v*.582),.94+.119*Math.cos(q*12*PI)-.28*v**4);
    g._push(...pos(t,v),0,1,0,g._col(pigment),b,null);
    if(i&&k)g.i.push(r-n-2,r-1,r,r-n-2,r,r-n-1);
   }
   g.smoothRange(st,idx);
   ring(g,b,arc(9,t=>pos(t,.016)),arc(9,t=>W*(.026+.274*(1-(section+t)/2)**1.6)),c,d,9);
   if(!bird){
    for(let j=0;j<3;j++){
     const t=(j+.152)/3;
     ring(g,b,arc(7,v=>pos(t+v*.196,v)),arc(7,v=>W*(.068-.054*v)),tone(c,.794),null,6);
    }
    if(section)spike(g,b,[[0,0,.151*L],[s*W*.206,W*.256,.326*L],[s*W*.042,W*.188,.429*L]],W*.119,0x433328);
   }else{
    g.pat=0;
    for(let tier=0;tier<3;tier++){
     const amount=[12,15,19][tier];
     for(let j=0;j<amount;j++){
      const t=(j+.5)/amount,q=(section+t)*.5;
      const [x,y,z]=pos(t,[.662,.393,.139][tier]);
      const h=chord*(.783-.11*tier)*(.925+.168*Math.sin(PI*q)-.436*q*q);
      g.feather(span*(.064-.009*tier),h,mix(c,a,.245+.211*(j%2)),{x,y:y+W*(.033+.034*tier),z,rx:-1.666,ry:-s*(.046+q**3*1.12)},b,.05*L,tone(c,.646));
     }
    }
    g.pat=1;
   }
  }
 }
}
export function sky(g,id,src,cols){
 const p={...src,...plan[id],id},[c,d,a]=cols,{bl:L,bw:W,bh:H,nl:N,ws,hh:h,hl:l,hw:w}=p;
 p.tr=W*(p.bird?.486:.315);
 const elev=id==='quetz'?.759:p.bat?.179:.448;
 const root=H*.6+.4;
 const bones=[bone(-1,0,root,0),bone(0,0,H*.291,L*.759),bone(1,0,N*elev,N*Math.sqrt(1-elev**2)),bone(2,0,-h*.3,l*.12),bone(0,0,0,-L*.811),
   bone(0,W*.623,H*.227,L*.169),bone(5,.45*ws,0,0),bone(0,-W*.623,H*.227,L*.169),bone(7,-.45*ws,0,0),bone(0,W*.437,-H*.586,-L*.269),bone(0,-W*.437,-H*.586,-L*.269)];
 const map={neck:[1],head:2,jaw:3,tail:[4],fwings:[[5,6,1],[7,8,-1]],flegs:[9,10]};
 g.pat=1;body(g,p,bones,map,c,d);
 if(p.owl){
  loft(g,2,[[-.45*l,0,.38*w,.45*h],[0,.13*h,w,h],[.425*l,.09*h,1.03*w,.97*h],[.709*l,.05*h,.793*w,.856*h],[.768*l,0,.02*w,.04*h]],c,d);
  for(const s of S){
   globe(g,2,[s*.451*w,0,l*.651],[.529*w,.69*h,.159*l],tone(d,1.177));
   eye(g,2,[s*.331*w,h*.167,l*.679],w*.193,s,c,0xe5a321,1);
  }
  spike(g,2,[[0,0,l*.713],[0,-h*.133,l*.94],[0,-h*.464,l*.881]],w*.166,0x2a2116);
 }else skull(g,p,map,bones,c,d,a);
 if(p.crest||p.sailCrest){
  const tape=p.sailCrest, length=id==='quetz'?.472:1.137;
  const P=t=>[0,h*(.671+t*(tape?2.285:.94)-t*t*.193),l*(.214-length*t*(tape?.56:1))];
  ring(g,2,arc(9,P),arc(9,t=>[w*(.116+.262*(1-t)),h*(.512+.267*Math.sin(PI*t))*(1-t**3)+.014]),mix(c,a,.786),d,11);
 }
 if(id==='rhampho')loft(g,4,[[-p.tl*1.163,-H*.131,.001,.003],[-p.tl,-H*.13,.023,H*.648],[-p.tl*.829,-H*.114,.001,.003]],a,d);
 if(p.bat)for(const s of S)ring(g,2,[[s*w*.479,h*.51,0],[s*w*.878,h*1.27,.017],[s*w*.918,h*2.131,-l*.19]],[w*.359,w*.402,w*.038],c,tone(d,.609),9);
 wings(g,p,map.fwings,c,d,a);
 if(p.bird){
  g.pat=0;for(let i=-7;i<=7;i++)g.feather(W*.47,L*(1.036-.03*Math.abs(i)),i%2?c:a,{x:i*W*.044,y:-H*.077,z:-L*.295,rx:-1.508,ry:i*.061},4,L*.046);
 }
 g.pat=1;
 for(const [b,s] of [[9,1],[10,-1]]){
  const ll=root-H*.586;
  ring(g,b,[[0,.206*ll,0],[s*.137*W,-ll*.369,-L*.175],[s*.09*W,-ll*.88,.017]],[W*.281,W*.158,W*.105],c,d);
  for(let i=-1;i<=1;i++)spike(g,b,[[s*.09*W,-ll*.843,.017],[W*i*.25,-ll*.891,.256*L],[W*i*.304,-ll,.288*L]],W*.109,0x4d3926);
 }
 return {p,bones,meta:{seat:[0,root+H*.904,0],head:2,mouth:[0,0,l],map}};
}
