// 高画質の本編用。色と深度だけで接触部の陰影と輪郭を処理する。
const resolveFS = `#version 300 es
precision highp float;
uniform highp sampler2D uColor;
uniform highp sampler2D uDepth;
uniform vec2 uPixel;
uniform vec4 uProj;
out vec4 o;
vec3 rgb(vec2 p){return textureLod(uColor,p,0.).rgb;}
float luma(vec3 c){return dot(c,vec3(.2126,.7152,.0722));}
vec3 viewAt(vec2 p){
  float z=uProj.w/(2.*textureLod(uDepth,p,0.).r-1.+uProj.z);
  return vec3((2.*p-1.)*z/uProj.xy,-z);
}
float contact(vec2 uv){
  vec3 p=viewAt(uv);
  if(p.z < -65. || p.z > -.18)return 1.;
  vec2 dx=vec2(uPixel.x,0.), dy=vec2(0.,uPixel.y);
  vec3 xp=viewAt(uv+dx)-p,xm=p-viewAt(uv-dx);
  vec3 yp=viewAt(uv+dy)-p,ym=p-viewAt(uv-dy);
  vec3 n=cross(abs(xp.z)<abs(xm.z)?xp:xm,abs(yp.z)<abs(ym.z)?yp:ym);
  n*=inversesqrt(max(1e-18,dot(n,n)));
  float occ=0., radius=clamp(-.27*uProj.y/(p.z*uPixel.y),3.,52.);
  float phi=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))*1.4;
  vec2 d=vec2(cos(phi),sin(phi));
  for(int i=0;i<TAPS;i++){
    float k=(float(i)+.5)/float(TAPS);
    vec3 v=viewAt(uv+round(d*(1.+radius*k*k))*uPixel)-p;
    float r2=dot(v,v);
    occ+=max(0.,(dot(n,v)-.003)*inversesqrt(r2+1e-6)-.095)*max(0.,1.-r2*1.8);
    d=mat2(-.737369,.67549,-.67549,-.737369)*d;
  }
  return 1.-min(.37,occ*(1.38/float(TAPS)))*(1.-smoothstep(30.,65.,-p.z));
}
void main(){
  vec2 uv=gl_FragCoord.xy*uPixel;
  vec2 x=vec2(uPixel.x,0.), y=vec2(0.,uPixel.y);
  vec3 c=rgb(uv),a=rgb(uv+x),b=rgb(uv-x),d=rgb(uv+y),e=rgb(uv-y);
  float l=luma(c),lx=luma(a),rx=luma(b),ty=luma(d),by=luma(e);
  float lo=min(l,min(min(lx,rx),min(ty,by))),hi=max(l,max(max(lx,rx),max(ty,by)));
  // 強い輪郭ではエッジに沿って標本を取り、緩やかな明暗のみ鮮明にする。
  if(hi-lo>max(.085,hi*.2)){
    float nw=luma(rgb(uv-x+y)),ne=luma(rgb(uv+x+y)),sw=luma(rgb(uv-x-y)),se=luma(rgb(uv+x-y));
    vec2 dir=vec2(sw+se-nw-ne,nw+sw-ne-se);
    dir=clamp(dir/(min(abs(dir.x),abs(dir.y))+.03+.025*(nw+ne+sw+se)),vec2(-6.),vec2(6.))*uPixel;
    vec3 m=.5*(rgb(uv+dir/6.)+rgb(uv-dir/6.));
    vec3 w=m*.5+.25*(rgb(uv+dir*.5)+rgb(uv-dir*.5));
    c=mix(c,luma(w)<lo||luma(w)>hi?m:w,.64);
  }else{
    c+=clamp((c-.25*(a+b+d+e))*.38,vec3(-.026),vec3(.026));
  }
  c*=contact(uv);
  o=vec4(c,1.);
}`;

export class Resolve {
  constructor(gl, compile, vs, ultra) {
    this.gl = gl;
    this.shader = compile(gl, vs, resolveFS, '#define TAPS ' + (ultra ? 16 : 10) + '\n');
    this.fb = gl.createFramebuffer();
    this.color = gl.createTexture();
    this.depth = gl.createTexture();
  }
  bind(w,h) {
    const g=this.gl;
    g.bindFramebuffer(g.FRAMEBUFFER,this.fb);
    if(this.w===w && this.h===h) return;
    g.activeTexture(g.TEXTURE0);
    for(const tex of [this.color,this.depth]) {
      const z=tex===this.depth, filter=z?g.NEAREST:g.LINEAR;
      g.bindTexture(g.TEXTURE_2D,tex);
      g.texParameteri(g.TEXTURE_2D,g.TEXTURE_MIN_FILTER,filter);
      g.texParameteri(g.TEXTURE_2D,g.TEXTURE_MAG_FILTER,filter);
      g.texParameteri(g.TEXTURE_2D,g.TEXTURE_WRAP_S,g.CLAMP_TO_EDGE);
      g.texParameteri(g.TEXTURE_2D,g.TEXTURE_WRAP_T,g.CLAMP_TO_EDGE);
      g.texImage2D(g.TEXTURE_2D,0,z?g.DEPTH_COMPONENT24:g.RGBA8,w,h,0,z?g.DEPTH_COMPONENT:g.RGBA,z?g.UNSIGNED_INT:g.UNSIGNED_BYTE,null);
      g.framebufferTexture2D(g.FRAMEBUFFER,z?g.DEPTH_ATTACHMENT:g.COLOR_ATTACHMENT0,g.TEXTURE_2D,tex,0);
    }
    g.bindTexture(g.TEXTURE_2D,null);
    if(g.checkFramebufferStatus(g.FRAMEBUFFER)!==g.FRAMEBUFFER_COMPLETE) throw Error('scene framebuffer');
    this.w=w; this.h=h;
  }
  draw(R) {
    const g=this.gl, {p,u}=this.shader, M=R.proj;
    g.bindFramebuffer(g.FRAMEBUFFER,null);
    g.disable(g.BLEND); g.disable(g.DEPTH_TEST); g.useProgram(p);
    g.activeTexture(g.TEXTURE0); g.bindTexture(g.TEXTURE_2D,this.color);
    g.activeTexture(g.TEXTURE6); g.bindTexture(g.TEXTURE_2D,this.depth);
    g.uniform1i(u.uColor,0); g.uniform1i(u.uDepth,6);
    g.uniform2f(u.uPixel,1/this.w,1/this.h); g.uniform4f(u.uProj,M[0],M[5],M[10],M[14]);
    g.bindVertexArray(R.skyVao); g.drawArrays(g.TRIANGLES,0,3);
    g.bindTexture(g.TEXTURE_2D,null); g.activeTexture(g.TEXTURE0); g.bindTexture(g.TEXTURE_2D,null);
    g.enable(g.DEPTH_TEST); g.depthMask(true); R.curProg=null;
  }
  dispose() {
    const g=this.gl;
    g.bindFramebuffer(g.FRAMEBUFFER,null);
    g.deleteTexture(this.depth); g.deleteTexture(this.color);
    g.deleteFramebuffer(this.fb); g.deleteProgram(this.shader.p);
  }
}
