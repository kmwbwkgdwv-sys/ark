// Ridged keratin plates, bone bosses and tapered muscle bands in local bone space.
import {Geo} from './engine/geom.js';
import {hexToRgb} from './engine/math.js';
const unit=v=>{const s=Math.hypot(...v)||1;return v.map(x=>x/s)};
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
export function plate(g,b,xyz,n,wide,long,tall,color,seed,lean=.28){
  const N=unit(n),X=unit(cross(N,Math.abs(N[2])>.92?[1,0,0]:[0,0,1])),Z=cross(X,N);
  const sides=Geo.detail<1.25?6:8, start=g.vcount, rgb=Array.isArray(color)?color:hexToRgb(color);
  const points=Geo.detail>=1.25?[[1,-.26],[.89,.31],[.38,.85]]:[[1,-.26],[.72,.54]];
  function vertex(x,z,y,c){
    const pos=xyz.map((q,i)=>q+wide*X[i]*x+long*Z[i]*(z-y*lean)+tall*N[i]*y);
    const normal=unit(N.map((v,i)=>v+1.44*x*X[i]+1.16*z*Z[i]));
    g._push(...pos,...normal,[...rgb.map(a=>a*c),0],b,null);
  }
  for(let j=0;j<points.length;j++){
    const [r,h]=points[j];
    for(let a=0;a<sides;a++){
      const t=(a+seed*.19)*2*Math.PI/sides,u=Math.cos(t),v=Math.sin(t);
      const noise=.092*Math.sin(43.2*a+seed*2.71);
      vertex((r+noise)*u,(r+noise)*v,h+noise,.59+.4*(h+.2)+.1*u);
      if(j){const k=start+j*sides+a,l=start+j*sides+(a+1)%sides;g.i.push(k-sides,k,l,k-sides,l,l-sides)}
    }
  }
  const top=g.vcount;vertex(0,0,1,1.12);
  for(let a=0;a<sides;a++)g.i.push(top,top-sides+a,top-sides+(a+1)%sides);
}
export function knuckles(g,b,x,y,z,lr,c){
  for(let i=1;i<=3;i++){
    const t=i*.242,r=lr*(.32-.05*t);
    g.ellipsoid(r,r*.83,r*1.26,c,{x:x*t,y:y-lr*.134*t,z:z[0]+z[1]*t,ry:Math.atan2(x,z[1])},b,7,4);
    if(Geo.detail>.8)plate(g,b,[x*t,y+r*.64-lr*.13*t,z[0]+z[1]*t],[0,1,0],r*.91,r*.92,r*.43,c,i,.05);
  }
}
export function forelimb(g,b,side,r,L,c,d){
  const s=side*r;
  g.tube([[0,.12*L,.06*L],[s*.28,-L*.12,-L*.035],[s*.48,-L*.23,-L*.086],
    [s*.55,-L*.39,-L*.13],[s*.58,-L*.46,-L*.12],[s*.65,-L*.54,-L*.046],
    [s*.59,-L*.62,L*.079],[s*.41,-L*.754,L*.25],[s*.4,-L*.818,L*.3]],
    [1.1,1.64,1.55,.89,1.04,1.21,1.07,.59,.77].map(t=>[t*r,t*r*1.14]),c,null,b,11,d);
  for(const f of [-1,1]){
    g.tube([[s*.55,-L*.016,f*.62*r],[s*1.21,-L*.205,-L*.07+f*.78*r],
      [s*.75,-L*.366,-L*.13+f*.44*r],[s*.58,-L*.44,-L*.13]],
      [r*.38,r*.65,r*.41,r*.07],c,null,b,7);
    g.tube([[s*1.15,-L*.46,-L*.09+f*.55*r],[s*1.47,-L*.57,.036*L+f*.49*r],
      [s*.89,-L*.719,L*.21+f*.3*r],[s*.46,-L*.793,L*.28+f*.23*r]],[.17*r,.34*r,.16*r,.047*r],c,null,b,6);
  }
}
