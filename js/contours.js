// Vertices are bone-local. Transform a second copy in the parent's rest frame.
export function soften(g,bones,human=false){
  const data=new Float32Array(g.vcount*4);
  for(let i=0;i<g.vcount;i++){
    const b=Math.floor(g.b[i]*.5+.01), joint=bones[b];
    if(!joint||joint.p<0|| (human ? b>11||b===2||b===3 : b===2||b===3))continue;
    const [x,y,z]=joint.o, radius=human?(b===1?.15:b>=8?.115:.083):Math.min(.85,Math.hypot(x,y,z)*.53);
    if(radius<.01)continue;
    const u=g.p[3*i],v=g.p[3*i+1],w=g.p[3*i+2];
    const f=1-Math.hypot(u,v,w)/radius;
    const tail=!human&&b>=4&&b<=7&&z<0&&y===0&&x===0;
    if(f<=0&&!tail)continue;
    const k=i*4;data[k]=x;data[k+1]=y;data[k+2]=z;const t=tail?Math.max(0,Math.min(1,1-w/z)):f;
    data[k+3]=joint.p+(tail?.99999:.46)*t*t*(3-2*t);
  }
  g.blend=data;
}
