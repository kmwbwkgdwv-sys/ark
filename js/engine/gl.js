// WebGL2 レンダラー v2：リアルタイム影・トーンマップ照明・地形ディテール・水・雲・草・降水
import { m4, m4Mul, m4Perspective, m4LookAt, m4Invert, m4Ortho, frustumFromVP, sphereInFrustum } from './math.js';

import { Resolve } from './resolve.js';

const NOISE = `
float hash12(vec2 p){ vec3 p3 = fract(vec3(p.xyx)*0.1031); p3 += dot(p3, p3.yzx+33.33); return fract((p3.x+p3.y)*p3.z); }
float vnoise(vec2 p){ vec2 i=floor(p), f=fract(p); vec2 u=f*f*(3.0-2.0*f); return mix(mix(hash12(i),hash12(i+vec2(1.0,0.0)),u.x), mix(hash12(i+vec2(0.0,1.0)),hash12(i+vec2(1.0,1.0)),u.x), u.y); }
float fbm(vec2 p){ float s=0.0,a=0.5; for(int i=0;i<4;i++){ s+=a*vnoise(p); p=p*2.03+vec2(17.1,9.3); a*=0.5; } return s; }
vec3 meadow(vec2 wp){ float a = fbm(wp*0.018+vec2(3.1,7.7)); float b = vnoise(wp*0.11);
  vec3 t = mix(vec3(1.0), vec3(1.15,1.07,0.68), smoothstep(0.56,0.76,a)*0.6);
  t = mix(t, vec3(0.80,0.96,0.82), smoothstep(0.42,0.24,a)*0.5); return t*(0.9+0.2*b); }
vec3 aces(vec3 x){ x *= 0.62; return clamp((x*(2.51*x+0.03))/(x*(2.43*x+0.59)+0.14),0.0,1.0); }
`;

const FOG = `
// v12.6：空気感：高さで濃さが変わる霧（低い所ほど濃い）と、太陽の方向が明るく色づく光の散乱
float fogAmount(vec3 wp, vec3 cam, vec2 fg){ float d = length(wp - cam), dd = max(d - fg.x, 0.0), dens = 3.0/max(fg.y - fg.x, 1.0);
  float hk = 0.014, h0 = exp(-hk*max(cam.y - 3.0, 0.0)), h1 = exp(-hk*max(wp.y - 3.0, 0.0)); float hav = mix(0.62, 1.0, 0.5*(h0 + h1));
  float haze=smoothstep(120.,430.,fg.y)*max(d-9.,0.)*.00165;
  return 1.0 - exp(-(dens*dd+haze)*hav); }
vec3 fogColor(vec3 fogCol, vec3 v, vec3 sunDir, vec3 sunCol){ float sd = max(dot(-v, sunDir), 0.0); float sl = length(sunCol);
  return fogCol + normalize(sunCol + 1e-4)*sl*(pow(sd, 8.0)*0.16 + pow(sd, 2.0)*0.05) + vec3(1.0,0.86,0.62)*pow(sd, 32.0)*sl*0.12; }
`;

const VS = `#version 300 es
precision highp float;
layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNrm; layout(location=2) in vec4 aCol; layout(location=3) in float aBone;
layout(location=4) in vec4 aI0; layout(location=5) in vec4 aI1; layout(location=6) in vec4 aI2; layout(location=7) in vec4 aI3; layout(location=8) in vec3 aUV;
uniform mat4 uVP; uniform mat4 uModel; uniform float uTime; uniform float uWind; uniform mat4 uShadowVP; uniform vec3 uCam; uniform float uGrassR; uniform float uFlut;
#ifdef SKIN
out vec3 vRestN; uniform mat4 uBones[28]; uniform vec4 uRest[28]; uniform vec4 uJig;
#endif
#ifdef GLB
layout(location=9) in vec4 aJ; layout(location=10) in vec4 aWt; layout(location=11) in vec2 aTex;
uniform highp sampler2D uBoneTex; uniform float uSkinOn; out vec2 vTex;
mat4 boneM(float i){ int y = int(i + 0.5); return mat4(texelFetch(uBoneTex, ivec2(0, y), 0), texelFetch(uBoneTex, ivec2(1, y), 0), texelFetch(uBoneTex, ivec2(2, y), 0), texelFetch(uBoneTex, ivec2(3, y), 0)); }
#endif
out vec3 vW; out vec3 vN; out vec4 vC; out vec4 vSh; out vec3 vL; out vec3 vP; out float vMask; out float vVar; out vec2 vFq; out vec3 vUV;
#ifdef GRASS
${NOISE}
uniform sampler2D uHMap; uniform vec4 uHInfo; uniform vec4 uPush[8]; uniform int uNP;
float hAt(vec2 p){ vec2 uv = (p - uHInfo.xy)/uHInfo.z; uv = uv*((uHInfo.w-1.0)/uHInfo.w) + 0.5/uHInfo.w; return textureLod(uHMap, uv, 0.0).r; }
#endif
float h1(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); }
void main(){
  mat4 M = uModel; vMask = 0.0; vVar = 0.5; vFq = vec2(0.0); vUV = aUV;
#ifdef GLB
  vTex = aTex; if(uSkinOn > 0.5) M = M * (boneM(aJ.x)*aWt.x + boneM(aJ.y)*aWt.y + boneM(aJ.z)*aWt.z + boneM(aJ.w)*aWt.w); // v12.7：読み込んだモデルの骨（4本まで混ぜる）
#endif
#ifdef INST
  M = M * mat4(aI0,aI1,aI2,aI3); vVar = h1(floor(aI3.xz*3.0));
#endif
#ifdef SKIN
  float bi = floor(aBone*0.5+0.01); vMask = aBone - bi*2.0;
  mat4 B = uBones[int(bi)];
  vec4 bind = uRest[int(bi)];
  vRestN=aNrm;float compression=0.,strain=0.;
  if(bind.w>0. && fract(aI1.w)>.0001){
    mat3 rel=transpose(mat3(uBones[int(aI1.w)]))*mat3(B);
    vec3 axis=normalize(aI1.xyz+vec3(1.e-6));
    float bend=max(0.,1.-dot(axis,rel*axis));
    strain=dot(aNrm,rel*axis-axis)*sin(fract(aI1.w)*3.14159);
    compression=smoothstep(.006,.38,bend)*sin(fract(aI1.w)*3.14159)*clamp(.6+strain,.04,1.);
  }
  if(fract(aI1.w)>.0001){
    mat4 parent=uBones[int(aI1.w)];
    parent[3].xyz+=mat3(parent)*aI1.xyz;
    float wt=fract(aI1.w); B=B*(1.-wt)+parent*wt;
  } vL = (B*vec4(aPos,1.0)).xyz; M = M * B; vP = aPos + vec3(bi*7.13, bi*3.71, bi*5.29); vFq = aI0.xy; // v10：羽の座標
  vec3 pos = aPos;
  if(bind.w>0. && vMask>.6){
    vP=aPos+bind.xyz; vVar=bind.w;
    vUV.xy=vec2(compression,bi);
    float pleat=sin(dot(vP,vec3(3.,29.,23.))+strain*2.);
    pos+=aNrm*((.023+.013*pleat)*compression+.008*strain)*min(1.3,length(aI1.xyz));
  }
  if(vMask > 0.28 && vMask < 0.46 && uFlut > 0.0){ // 羽毛・毛先の揺れ（歩き・呼吸・風）
    float fl = (vMask - 0.3)/0.12, ph = uTime*(2.2 + uFlut*30.0) + aPos.x*41.0 + aPos.y*23.0 + aPos.z*37.0;
    pos += (vec3(sin(ph), sin(ph*1.31 + 1.7)*0.5 + sin(uTime*1.25)*0.6, cos(ph*0.87)) * fl * uFlut);
  }
  if(uJig.w > 0.0 && bi < 0.5){ // v12.7：お腹（胴の下側）ほど大きく揺れる
    float m = clamp(-aPos.y/(uJig.w*0.9), 0.0, 1.0); m = m*m*(3.0 - 2.0*m); float fl2 = clamp(abs(aPos.x)/max(uJig.w, 0.05), 0.0, 1.0)*0.35;
    pos += vec3(uJig.y, uJig.x, uJig.z)*(m + fl2*(1.0 - m));
  }
#else
  vL = aPos; vP = aPos;
#endif
#ifdef SKIN
  vec4 w = M * vec4(pos,1.0);
#else
  vec4 w = M * vec4(aPos,1.0);
#endif
#ifdef INST
#ifdef GRASS
  float ph = uTime*1.7 + w.x*0.13 + w.z*0.11;
  float hh = max(aPos.y,0.0);
  float gust = 0.55 + 0.9*vnoise(w.xz*0.035 - vec2(uTime*0.55, uTime*0.3));   // 草原を渡る風の波
  w.x += (sin(ph)*0.22 + sin(ph*2.7)*0.07) * hh * uWind * gust; w.z += (cos(ph*0.83)*0.14 + 0.08*gust)*hh*uWind;
  if(aCol.a < -0.6){
    // 敷物の草：1本ずつ地形の高さに合わせ、距離で背を低くして消す
    float gy = hAt(w.xz); float isc = length(aI1.xyz); float dd = length(w.xz - uCam.xz); float s2 = 1.0 - smoothstep(uGrassR*0.55, uGrassR, dd);
    if(gy < 0.08) s2 = 0.0; w.y = s2 < 0.02 ? -2000.0 : gy - 0.02 + aPos.y*isc*s2; // v10.1：見えないほど縮んだ草は地面のすぐ下に残さず遠くへ（遠くで地面と重なってちらついていた）
  } else {
    float dd = length(aI3.xz - uCam.xz); float s = 1.0 - smoothstep(uGrassR*0.65, uGrassR, dd);
    w.xyz = aI3.xyz + (w.xyz - aI3.xyz)*s;
  }
  // v12.7：踏み分け：プレイヤーや恐竜の足元の草は外へ押し倒される
  if(uNP > 0){ float hb = max(w.y - (aCol.a < -0.6 ? hAt(w.xz) : aI3.y), 0.0);
    for(int i=0;i<8;i++){ if(i>=uNP) break; vec2 d = w.xz - uPush[i].xy; float dl = length(d), r = uPush[i].z; if(dl < r*1.7){ float k = (1.0 - smoothstep(r*0.35, r*1.7, dl))*uPush[i].w; vec2 dr = dl > 1e-3 ? d/dl : vec2(0.7, 0.7); w.xz += dr*k*hb*0.85; w.y -= k*hb*0.6; } } }
#else
  // v12.7：木の揺れ：幹は高さの2乗でしなり（突風の波が森を渡る）、枝は幹から離れるほど、葉はさらに細かくそよぐ
  float hy = max(aPos.y - 0.8, 0.0), rr = length(aPos.xz);
  float gust = 0.55 + 0.45*sin(uTime*0.41 + aI3.x*0.012 + aI3.z*0.009)*sin(uTime*0.27 + aI3.z*0.015) + 0.25*sin(uTime*1.7 + aI3.x*0.05);
  float sw = hy*min(hy, 10.0)*0.0042*uWind*gust;
  w.x += sin(uTime*1.3 + aI3.z*0.05 + aI3.x*0.03)*sw; w.z += cos(uTime*1.1 + aI3.x*0.05)*sw*0.7;
  float br = rr*min(hy, 6.0)*0.012*uWind*(0.5 + gust); float ph2 = uTime*2.1 + dot(aPos, vec3(0.9, 0.5, 1.1)) + aI3.x;
  w.y += sin(ph2)*br*0.5; w.xz += vec2(cos(ph2*0.8), sin(ph2*0.7))*br*0.35;
  if(aCol.a < -0.25){ float ph3 = uTime*6.3 + dot(floor(aPos*3.0), vec3(1.31, 0.77, 1.13))*3.0; w.xyz += vec3(sin(ph3), cos(ph3*1.3)*0.6, sin(ph3*0.7))*0.022*uWind*min(hy, 3.0)*(0.6 + gust*0.5); }
#endif
#endif
  vW = w.xyz; vN = mat3(M)*aNrm; vC = aCol;
#ifndef SHADOWPASS
  vSh = uShadowVP * vec4(w.xyz + normalize(vN)*0.047, 1.0);
#endif
  gl_Position = uVP * w;
}`;

const FS = `#version 300 es
precision highp float;
in vec3 vW; in vec3 vN; in vec4 vC; in vec4 vSh; in vec3 vL; in vec3 vP; in float vMask; in float vVar; in vec2 vFq; in vec3 vUV;
#ifdef SKIN
in vec3 vRestN;
uniform highp sampler2D uHide;
uniform float uHasHide, uDamp;
#endif
uniform highp sampler2DArray uFA; uniform float uFolSz;
#ifdef GLB
in vec2 vTex; uniform sampler2D uAlb; uniform sampler2D uNrmT; uniform sampler2D uMRT; uniform vec4 uBaseF; uniform vec4 uMatF; uniform float uAlbOn; uniform float uCut;
#endif
uniform vec3 uSunDir; uniform vec3 uSunCol; uniform vec3 uSky; uniform vec3 uGnd;
uniform vec3 uFogCol; uniform vec2 uFog; uniform vec3 uCam; uniform vec4 uTint; uniform vec3 uEmit; uniform float uTime;
uniform int uNL; uniform vec4 uLP[8]; uniform vec3 uLC[8];
uniform highp sampler2DShadow uShadow; uniform vec2 uShOn; uniform float uSpec; uniform vec4 uPat; uniform vec3 uPatCol; uniform float uExpo; uniform float uWet; uniform vec4 uSkin; uniform float uMatOn; uniform float uMist; uniform float uClipY;
out vec4 o;
${NOISE}
#ifdef SKIN
vec3 hash33(vec3 p){ p = fract(p*vec3(0.1031,0.1030,0.0973)); p += dot(p, p.yxz+33.33); return fract((p.xxy+p.yxx)*p.zyx); }
vec2 cell3(vec3 p){ vec3 i = floor(p), f = fract(p); float d1 = 8.0, d2 = 8.0;
  for(int z=-1;z<=1;z++) for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ vec3 g = vec3(float(x),float(y),float(z)); vec3 r = g + hash33(i+g)*0.85 - f; float d = dot(r,r); if(d<d1){ d2=d1; d1=d; } else if(d<d2) d2=d; }
  return vec2(sqrt(d1), sqrt(d2)); }
#endif
// ---- 素材（頂点αに素材番号＋使い込み度）：木目・樹皮・石・金属とサビ・革・縄・骨・布・わら・焦げ ----
float h3(vec3 p){ p = fract(p*0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y)*p.z); }
float n3(vec3 p){ vec3 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); // 本当の3Dノイズ（曲面でも縞模様にならない）
  return mix(mix(mix(h3(i), h3(i+vec3(1.0,0.0,0.0)), f.x), mix(h3(i+vec3(0.0,1.0,0.0)), h3(i+vec3(1.0,1.0,0.0)), f.x), f.y),
             mix(mix(h3(i+vec3(0.0,0.0,1.0)), h3(i+vec3(1.0,0.0,1.0)), f.x), mix(h3(i+vec3(0.0,1.0,1.0)), h3(i+vec3(1.0,1.0,1.0)), f.x), f.y), f.z); }
float vn3(vec3 p){ return n3(p); } // 曲面でも縞（モアレ）にならないよう本物の3Dノイズを使う
vec3 bumpN(vec3 n, float h, float k){ vec3 dpx = dFdx(vW), dpy = dFdy(vW); float hx = dFdx(h), hy = dFdy(h); vec3 r1 = cross(dpy, n), r2 = cross(n, dpx); float det = dot(dpx, r1); if(abs(det) < 1e-10) return n; return normalize(n - (hx*r1 + hy*r2)/det*k); }
float gEm = 0.0; float gSSS = 0.0; // 肌の皮下散乱（material で 1 にする）
float gRough = -1.0, gMetal = 0.0, gAO = 1.0; // v12.6：PBR の粗さ・金属度・すき間の暗さ（-1 は spec から決める）
#ifdef TERRAIN
uniform highp sampler2DArray uTA; uniform highp sampler2DArray uTN; uniform float uTexOn;
#endif
float gFea = 0.0, gFeaU = 0.0, gFeaV = 0.0; vec3 gFeaT = vec3(0.0, 1.0, 0.0); // v10：羽（羽軸に沿った向き＝異方性の艶）
void material(float mat, float wear, inout vec3 base, inout vec3 n, inout float spec){
  vec3 p = vP; vec3 an = abs(normalize(vN)); float fw = length(fwidth(p)); float aa = 1.0 - smoothstep(0.02, 0.09, fw); float h = 0.0;
  if(mat < 4.5){ // 木（2=Z方向の木目 3=Y 4=X）
    vec3 q = mat < 2.5 ? p.xyz : mat < 3.5 ? p.xzy : p.zyx; // q.z が木目の向き
    float rg = length(q.xy)*38.0 + vnoise(q.xy*6.0 + q.z*0.7)*5.0 + q.z*0.6;
    float grain = 0.5 + 0.5*sin(rg) ; float fib = vnoise(vec2(q.x*90.0 + q.y*70.0, q.z*4.0));
    float knot = smoothstep(0.82, 0.97, vnoise(q.xy*3.0 + q.z*2.2 + 11.0));
    h = (grain*0.55 + fib*0.45)*aa - knot*0.6;
    base *= (0.74 + 0.32*mix(0.6, grain, aa) + 0.12*(fib-0.5)*aa) * (1.0 - knot*0.45);
    spec *= 0.6; spec += 0.05; gRough = 0.68 + 0.1*fib;
    float dirt = smoothstep(0.55, 0.9, vnoise(p.xz*7.0 + p.y*5.0)) * wear; base *= 1.0 - dirt*0.35;
    n = bumpN(n, h, 0.004*aa + 0.0015);
  } else if(mat < 5.5){ // 樹皮（深い縦溝）
    float ang = atan(p.z, p.x); float u = ang*5.0 + vnoise(vec2(ang*2.0, p.y*0.35))*2.6; float v = p.y*1.2;
    float gr = abs(sin(u*1.6 + vnoise(vec2(u*0.7, v*0.5))*2.2)); float cr = smoothstep(0.0, 0.25, abs(fract(v*0.6 + vnoise(vec2(u, v*0.2))*0.8) - 0.5));
    h = gr*cr; float fade = 1.0 - smoothstep(0.08, 0.4, fw);
    base *= mix(1.0, 0.55 + 0.6*h, fade) * (0.9 + 0.2*vnoise(vec2(u*3.0, v*3.0)));
    base = mix(base, base*vec3(0.75,0.95,0.6), smoothstep(0.6, 0.9, vnoise(vec2(u*0.8, v*0.4)+5.0))*smoothstep(0.0, 1.0, vN.y+0.6)*0.5); // 苔
    spec *= 0.3; gRough = 0.9; n = bumpN(n, h*fade, 0.06);
  } else if(mat < 6.5){ // 石（ゴツゴツ・ひび・斑点）
    vec3 q = p*3.2; float r1 = vn3(q)*0.6 + vn3(q*2.7+3.1)*0.3 + vn3(q*7.3+7.7)*0.1*aa;
    float crk = 1.0 - smoothstep(0.0, 0.03, abs(vn3(q*0.9+1.7)-0.5)); h = r1 - crk*0.5;
    base *= (0.78 + 0.34*r1) * (1.0 - crk*0.4*aa); base *= 0.92 + 0.16*step(0.86, hash12(floor(p.xz*60.0+p.y*40.0)))*aa;
    base = mix(base, base*vec3(0.72,0.86,0.55), smoothstep(0.62,0.85,vn3(p*1.3+9.0))*smoothstep(0.2,0.9,vN.y)*0.55*wear);
    float grit = vn3(q*13.8+1.4);
    float vein = smoothstep(.63,.78,vn3(q*1.4+grit*.22));
    base *= (.66 + .63*r1) * mix(1.,.83+.34*grit,aa);
    base = mix(base, base*vec3(1.35,1.24,1.16), vein);
    gAO = 1.-crk*.36*aa;
    spec = 0.06 + 0.1*r1; gRough = 0.86 - 0.12*r1; n = bumpN(n,h+grit*.09*aa,.032);
  } else if(mat < 7.5){ // 金属（鍛造の凹み・擦れ・サビ）
    float dent = vn3(p*9.0); float scr = smoothstep(0.93, 1.0, vnoise(vec2(dot(p.xz, vec2(31.0, 7.0)), p.y*240.0)))*aa;
    float rust = smoothstep(0.5, 0.72, fbm(p.xz*3.5 + p.y*2.4) + (vn3(p*12.0)-0.5)*0.35) * wear;
    base *= 0.82 + 0.25*dent; base += scr*0.18;
    base = mix(base, vec3(0.42,0.21,0.09)*(0.8+0.4*vn3(p*20.0)), rust);
    spec = mix(0.95 + scr*1.5, 0.08, rust); h = dent*0.6 - rust*0.4; n = bumpN(n, h, 0.006);
    gMetal = 1.0 - rust; gRough = mix(0.34 - scr*0.14 + dent*0.08, 0.88, rust); base = mix(base, base*1.25 + 0.04, gMetal); // 金属：まわりを映す（さびは映さない）
  } else if(mat < 8.5){ // 革
    float g = vn3(p*60.0)*aa; float cr = smoothstep(0.75, 0.95, vn3(p*14.0+2.0));
    base *= (0.85 + 0.2*g) * (1.0 - cr*0.18) * (1.0 - wear*0.25*smoothstep(0.4,0.8,vn3(p*5.0))); spec = 0.18 + 0.15*(1.0-cr); gRough = 0.62 - 0.12*(1.0-cr); n = bumpN(n, g*0.5 + cr*0.3, 0.004);
  } else if(mat < 9.5){ // 縄・繊維の巻き（Z軸まわり）
    float a = atan(p.y, p.x); float st = 0.5 + 0.5*sin(a*3.0 + p.z*140.0); float fib = vnoise(vec2(a*20.0, p.z*400.0))*aa;
    h = st*aa; base *= (0.62 + 0.5*mix(0.6, st, aa)) * (0.9 + 0.2*fib); spec = 0.04; gRough = 0.92; n = bumpN(n, h, 0.003);
  } else if(mat < 10.5){ // 骨・角
    float g = vn3(p*25.0); base *= 0.9 + 0.15*g; base = mix(base, base*vec3(0.85,0.78,0.62), smoothstep(0.5,0.9,vn3(p*4.0))*0.5); spec = 0.35; gRough = 0.48; n = bumpN(n, g*0.3, 0.003);
  } else if(mat < 11.5){ // 布（織り目）
    vec2 uv = (an.x > an.z ? p.zy : p.xy)*700.0; float wv = (0.5+0.5*sin(uv.x))*(0.5+0.5*sin(uv.y)); float fw2 = 1.0 - smoothstep(0.004, 0.012, fw); wv = mix(0.5, wv, fw2);
    float slub = vnoise(vec2(dot(p, vec3(40.0, 3.0, 7.0)), dot(p, vec3(5.0, 60.0, 9.0)))); base *= (0.9 + 0.16*wv) * (0.92 + 0.14*slub); base *= 1.0 - wear*0.3*smoothstep(0.5,0.9,vn3(p*6.0)); spec = 0.03; gRough = 0.95; n = bumpN(n, wv*fw2 + slub*0.3, 0.0008);
  } else if(mat < 12.5){ // わら（束）
    float st = vnoise(vec2((p.x+p.z)*80.0, p.y*3.0)); base *= 0.7 + 0.55*mix(0.5, st, aa); base = mix(base, base*vec3(0.75,0.85,0.6), vn3(p*3.0)*0.4); spec = 0.05; gRough = 0.88; n = bumpN(n, st*aa, 0.004);
  } else if(mat > 16.5){ // 溶岩：ひび割れて冷え固まった黒い溶岩の隙間で、流れる赤橙のマグマが強く光る
    vec3 q = p*0.9; float t = uTime*0.12;
    float c1 = n3(q + vec3(t, 0.0, t*0.7)), c2 = n3(q*2.3 - vec3(t*1.3, 0.0, -t));
    float cell = abs(n3(q*0.55 + 3.0) - 0.5) + abs(n3(q*1.4 + 7.0) - 0.5)*0.5;
    float crack = 1.0 - smoothstep(0.03, 0.1 + wear*0.06, cell);
    float molten = clamp(crack + smoothstep(0.66, 0.84, c1)*0.5*wear, 0.0, 1.0);
    vec3 crust = vec3(0.075,0.065,0.06)*(0.65 + 0.6*c2) + vec3(0.25,0.05,0.0)*smoothstep(0.25, 0.0, cell)*0.6;
    vec3 hot = mix(vec3(1.0,0.26,0.03), vec3(1.0,0.72,0.22), smoothstep(0.35, 0.85, c1*c2*1.7));
    base = mix(crust, hot, molten);
    gEm = molten*(0.8 + 0.2*sin(uTime*1.7 + c1*9.0));
    spec = 0.06 + (1.0 - molten)*0.3; gRough = mix(0.82, 0.45, molten); n = bumpN(n, cell*1.6 - molten*0.9, 0.05);
  } else if(mat > 15.5){ // 鉱物の結晶：縁は周りを映し、中心は内側からほのかに光る。内部の亀裂が視線に合わせてずれて見える（屈折の代わり）
    vec3 vv = normalize(uCam - vW); float ndv = max(dot(n, vv), 0.0), fr = pow(1.0 - ndv, 3.0);
    vec3 ip = p*3.2 - vv*0.45*(1.0 + n3(p*2.0));
    float fl = 1.0 - smoothstep(0.0, 0.045, abs(n3(ip) - 0.5)), fl2 = 1.0 - smoothstep(0.0, 0.03, abs(n3(ip*2.2 + 4.0) - 0.5));
    float depth = 0.3 + 0.7*ndv;
    base = mix(base*0.3, base*1.12, depth) + vec3(0.8,0.94,1.0)*(fl*0.5 + fl2*0.28)*depth + vec3(0.7,0.85,1.0)*fr*0.35;
    gEm = (0.12 + 0.42*depth*depth + fl*0.25)*(0.55 + 0.45*wear);
    spec = 1.8 + fr*2.4; gRough = 0.06; n = normalize(n + (vec3(n3(p*6.0), n3(p*6.0 + 2.0), n3(p*6.0 + 5.0)) - 0.5)*0.06);
  } else if(mat > 14.5){ // 濡れた洞窟の岩：ゴツゴツ・ひび・地層・したたる水の筋。暗く沈んだ色に鋭いハイライト
    vec3 q = p*1.3; float r1 = n3(q)*0.5 + n3(q*2.9+3.1)*0.3 + n3(q*7.7+7.7)*0.2*aa;
    float crk = (1.0 - smoothstep(0.0, 0.022, abs(n3(q*0.45+1.7)-0.5)))*smoothstep(0.45, 0.7, n3(q*0.3+9.0)); float band = 0.5 + 0.5*sin(p.y*2.4 + n3(q*0.35)*4.0);
    float streak = smoothstep(0.5, 0.78, n3(vec3(p.x*2.4, p.y*0.22, p.z*2.4) + 5.0)) * (1.0 - smoothstep(0.6, 0.95, abs(vN.y)));
    float w = clamp(wear*1.05 + streak*0.55, 0.0, 1.0);
    float seam=smoothstep(.79,.98,band)*smoothstep(.28,.68,r1);
    base=mix(base,vec3(.36,.31,.24),.24*seam);
    base*=mix(vec3(1.),vec3(.57,.81,.73),streak*.78);
    base *= (0.7 + 0.45*r1) * (0.86 + 0.22*band) * (1.0 - crk*mix(0.55, 0.3, abs(vN.y)));
    base = mix(base, base*vec3(0.55,0.58,0.62), w*0.55);
    spec = 0.05 + w*1.05*(0.5 + 0.5*r1); gRough = mix(0.85, 0.16, w); gAO = 1.0 - crk*0.4; n = bumpN(n, r1 - crk*0.8 + band*0.15, 0.035);
  } else if(mat > 13.5){ // 肌：毛穴・細かなキメ・赤みのむら・少しの汚れ。ツヤは広く柔らかい
    float pa = 1.0 - smoothstep(0.35, 1.0, fw*240.0), fa = 1.0 - smoothstep(0.35, 1.0, fw*60.0);
    float por = n3(p*240.0), fine = n3(p*60.0 + 3.0), blot = n3(p*5.0 + 5.0);
    base *= 0.94 + 0.1*blot;
    base = mix(base, base*vec3(1.07,0.9,0.88), smoothstep(0.55, 0.85, n3(p*2.6 + 11.0))*0.4);
    base *= 1.0 - wear*0.3*smoothstep(0.62, 0.9, fbm(p.xz*3.0 + p.y*2.0));
    spec = 0.14 + 0.08*fine*fa; gRough = 0.52 - 0.08*fine*fa; n = bumpN(n, (1.0 - por)*0.55*pa + fine*0.45*fa, 0.0011);
    gSSS = 1.0;
  } else { // 焦げ（松明の先など）
    float g = vn3(p*30.0); float emb = smoothstep(0.78, 0.95, vn3(p*12.0 + vec3(0.0, uTime*0.3, 0.0))); base = mix(vec3(0.05,0.04,0.035), vec3(0.18,0.12,0.08), g); spec = 0.02; base += vec3(1.0,0.35,0.05)*emb*0.6; gRough = 0.95; n = bumpN(n, g, 0.004);
  }
}
// v12.6：やわらかい影：回した Poisson 円盤の12点で影の縁をぼかす（ハードウェアの比較フィルタつき）
const vec2 POI[12] = vec2[12](vec2(-0.326,-0.406), vec2(-0.840,-0.074), vec2(-0.696,0.457), vec2(-0.203,0.621), vec2(0.962,-0.195), vec2(0.473,-0.480), vec2(0.519,0.767), vec2(0.185,-0.893), vec2(0.507,0.064), vec2(0.896,0.412), vec2(-0.322,-0.933), vec2(-0.792,-0.598));
float shadowF(){
  if(uShOn.x < 0.5) return 1.0;
  vec3 p = vSh.xyz/vSh.w*0.5+0.5;
  if(p.x<0.0||p.x>1.0||p.y<0.0||p.y>1.0||p.z>1.0) return 1.0;
  float ts = uShOn.y; p.z -= 0.000026 + ts*0.063;
  float ang = 6.2832*fract(52.9829189*fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))); float ca = cos(ang), sa = sin(ang);
  float s = 0.0; for(int i=0;i<12;i++){ vec2 o = POI[i]; o = vec2(o.x*ca - o.y*sa, o.x*sa + o.y*ca)*ts*1.6; s += texture(uShadow, vec3(p.xy + o, p.z)); }
  s /= 12.0; vec2 e = abs(p.xy-0.5)*2.0; return mix(s, 1.0, smoothstep(0.8,1.0,max(e.x,e.y)));
}
// v12.6：PBR（GGX の反射分布・Smith の遮へい・Schlick のフレネル）と、空・地面の映り込みの近似（スマホでも軽い式）
vec3 envBRDF(vec3 F0, float r, float ndv){ const vec4 c0 = vec4(-1.0, -0.0275, -0.572, 0.022); const vec4 c1 = vec4(1.0, 0.0425, 1.04, -0.04); vec4 rr = r*c0 + c1; float a004 = min(rr.x*rr.x, exp2(-9.28*ndv))*rr.x + rr.y; vec2 AB = vec2(-1.04, 1.04)*a004 + rr.zw; return F0*AB.x + AB.y; }
vec3 ggx(vec3 n, vec3 v, vec3 l, float r, vec3 F0){ vec3 h = normalize(l + v + vec3(1e-5, 2e-5, 0.0)); float ndl = max(dot(n,l),0.0), ndv = max(dot(n,v),1e-3), ndh = max(dot(n,h),0.0), vdh = max(dot(v,h),0.0);
  float a = max(r*r, 0.002), a2 = a*a, dd = ndh*ndh*(a2 - 1.0) + 1.0, D = a2/(3.14159*dd*dd); float k = (r + 1.0)*(r + 1.0)*0.125, G = ndv/(ndv*(1.0-k)+k) * ndl/(ndl*(1.0-k)+k);
  vec3 F = F0 + (1.0 - F0)*pow(1.0 - vdh, 5.0); return D*G*F/max(4.0*ndv*ndl, 1e-3)*ndl*3.14159; }
${FOG}
void main(){
  float clipE = vW.y - uClipY - (hash12(floor(vW.xz*14.0) + floor(vW.y*14.0)*7.31) - 0.5)*0.22; if(clipE < 0.0) discard; // v11.3：転送の分解（下から上へ粒子になって消える）
  vec3 n = normalize(vN); float fol = step(vC.a, -0.25);
  // 楕円体などは頂点の並びと外向き法線が一致しない場合がある。
#ifndef TERRAIN
  if(fol < 0.5 && dot(n,uCam-vW)<0.0) n=-n;
#endif
  vec3 base = vC.rgb*uTint.rgb;
#ifndef TERRAIN
  if(vUV.z > 0.5){ // v12.7：葉の束の板：GPU で描いた葉の画像で切り抜く（遠くでも葉が痩せないよう、縮小の段に合わせて少し濃くする）
    vec4 ft = texture(uFA, vec3(vUV.xy, vUV.z - 1.0)); vec2 dx = dFdx(vUV.xy*uFolSz), dy = dFdy(vUV.xy*uFolSz); float lod = 0.5*log2(max(max(dot(dx,dx), dot(dy,dy)), 1e-6));
    if(ft.a*(1.0 + max(lod, 0.0)*0.3) < 0.5) discard; base *= ft.rgb*2.0; }
#endif
#ifdef GLB
  { // v12.7：読み込んだモデルの素材：色の画像・粗さ／金属の画像・法線の画像（接線はスクリーン微分で求める）
    vec4 tb = uAlbOn > 0.5 ? texture(uAlb, vTex) : vec4(1.0); if(tb.a*uBaseF.a < uCut) discard; base = tb.rgb*uBaseF.rgb*uTint.rgb;
    float rgh = uMatF.y, mtl = uMatF.x; if(uMatF.w > 0.5){ vec4 mr = texture(uMRT, vTex); rgh *= mr.g; mtl *= mr.b; } gRough = clamp(rgh, 0.05, 1.0); gMetal = clamp(mtl, 0.0, 1.0);
    if(uMatF.z > 0.5){ vec3 tn = texture(uNrmT, vTex).xyz*2.0 - 1.0; vec3 dp1 = dFdx(vW), dp2 = dFdy(vW); vec2 du1 = dFdx(vTex), du2 = dFdy(vTex); vec3 q2 = cross(dp2, n), q1 = cross(n, dp1); vec3 Tt = q2*du1.x + q1*du2.x, Bt = q2*du1.y + q1*du2.y; float im = inversesqrt(max(max(dot(Tt,Tt), dot(Bt,Bt)), 1e-12)); n = normalize(mat3(Tt*im, Bt*im, n)*tn); } }
#endif
  float emis = vC.a < 1.5 ? max(vC.a, 0.0) : 0.0; float spec = uSpec; float caustic = 0.0;
#ifndef TERRAIN
  gEm = 0.0; if(vC.a > 1.5 && vC.a < 17.99 && uMatOn > 0.5){ float mat = floor(vC.a + 0.001); material(mat, (vC.a - mat)*1.1, base, n, spec); emis = max(emis, gEm); }
#endif
#ifdef SKIN
  // 毛・羽毛の1本1本（0.3〜0.42）：先端ほど細かく抜いて、毛先が透けるやわらかい輪郭にする
  float strand = (vMask > 0.28 && vMask < 0.46) ? clamp((vMask - 0.3)/0.12, 0.0, 1.0) : -1.0;
  if(vFq.x > 0.5){ // ===== v10：羽のマイクロディテール（羽軸・羽枝の切れ込み・縁の毛羽立ち・擦れ・根元マット／先端の艶・色むら） =====
    float u = clamp(vFq.x - 1.0, 0.0, 1.0), sv = vFq.y, av = abs(sv);
    float dq = length(fwidth(vec2(u*46.0, av*16.0))), dfade = 1.0 - smoothstep(0.45, 1.25, dq); // 遠くでは細部をぼかす（ちらつき防止）
    float rnd1 = fract(sin(dot(vec2(floor(u*70.0), floor(sv*9.0) + floor(vP.x*13.0)), vec2(12.9898, 78.233)))*43758.5453);
    float edgeN = 0.84 + 0.12*rnd1 - 0.1*smoothstep(0.75, 1.0, u); // 縁の毛羽立ち（細かく不規則に抜く）
    float notch = smoothstep(0.78, 0.86, n3(vec3(u*7.0, sign(sv)*3.0, vP.x*5.0 + vP.z*3.0)))*step(0.55, av); // 擦れて裂けた所
    if(av > edgeN + 0.06*dfade - 0.08*(1.0 - dfade) || notch > 0.5) discard;
    float rach = 1.0 - smoothstep(0.035, 0.07 + 0.08*(1.0 - dfade), av); // 羽軸
    float barb = 0.5 + 0.5*sin((u*46.0 - av*16.0 + rnd1*0.15)*6.2832); barb = mix(0.55, barb, dfade); // 羽枝：羽軸から外・先へ斜めに走る筋
    float vane = smoothstep(0.0, 0.25, av)*(1.0 - smoothstep(0.75, 1.0, av)); // 羽弁（羽軸と縁の間）
    base *= mix(1.0, 0.8 + 0.32*barb, 0.85*(1.0 - rach)) * (0.92 + 0.16*n3(vec3(u*5.0, sv*2.0, vP.z*3.0 + vP.x*2.0))); // 色むら
    base = mix(base, base*1.3 + vec3(0.06), rach*0.65); // 明るい羽軸
    base *= mix(1.06, 0.82, u*u); base = mix(base, base*vec3(0.92, 0.88, 0.84), smoothstep(0.85, 1.0, av)*0.6); // 先ほど少し濃く、縁はわずかに擦れた色
    n = bumpN(n, barb*0.7*vane + rach*0.9, 0.0022*dfade + 0.0006);
    spec = mix(0.04, 0.36, u*u) * (0.55 + 0.45*barb); // 根元はマット、先の風切り羽は硬く艶がある
    vec3 dpx = dFdx(vW), dpy = dFdy(vW); float ux = dFdx(u), uy = dFdy(u); vec3 T = dpx*ux + dpy*uy; float tl = length(T); if(tl > 1e-6) gFeaT = T/tl;
    gFea = 1.0; gFeaU = u; gFeaV = av;
  } else if(strand > 0.6){ float hs = fract(sin(dot(floor(gl_FragCoord.xy), vec2(12.9898, 78.233)))*43758.5453); if(hs < (strand - 0.6)*1.15) discard; } // v7.1：抜く量を控えめに（スマホの低解像度で網目模様が重なって見えないように）
  if(uPat.x > 0.5 && vMask > 0.25){
    float k = 0.0; vec3 q = (vVar>1. ? vP : vL)*uPat.y;
    if(uPat.x < 1.5) k = smoothstep(0.35,0.6, sin(q.z*6.0 + vnoise(q.xy*3.0)*2.5)*0.5+0.5) * smoothstep(-0.2,0.4,n.y+0.3);
    else if(uPat.x < 2.5) k = smoothstep(0.62,0.72, vnoise(q.xz*5.0+q.y*3.0));
    else if(uPat.x < 3.5) k = smoothstep(0.1,0.6,n.y) * smoothstep(0.3,0.7,vnoise(q.xz*2.0)+0.3);
    else k = smoothstep(0.45,0.75,fbm(q.xz*3.0+q.y*2.0));
    base = mix(base, uPatCol, k*uPat.z*(vVar>1. ? .77 : 1.));
  }
  if(uPat.y > 0.0){
    vec3 markPos=vVar>1. ? vP : vL;
    float width=length(fwidth(markPos))*34.;
    base *= 1.+.16*(vnoise(markPos.xz*34.+markPos.y*21.)-.5)*(1.-smoothstep(.25,1.,width));
  }
  // 鱗（セル模様＋微分バンプ）と背側を濃くする保護色
  if(vMask > 0.25 && gFea < 0.5){
    // vMask: 0.5＝毛・羽毛／1＝ウロコ（間は補間されて自然に移り変わる）
    float scl = smoothstep(0.62, 0.92, vMask), fur = 1.0 - scl;
    base *= mix(1.0, 0.84, smoothstep(0.35, 0.95, n.y)*step(0.5, uPat.y));
    if(uSkin.x > 0.0){
      // 毛：体の流れに沿った細い筋と、毛束のふくらみによる柔らかい陰影（ツヤは控えめ）
      if(fur > 0.01){
        vec3 fq = vP*uSkin.x*1.7; float ff = length(fwidth(fq)); float ffade = 1.0 - smoothstep(0.25, 0.7, ff);
        float st = vnoise(vec2((fq.x + fq.y)*6.0, fq.z*0.8))*0.6 + vnoise(vec2((fq.x - fq.y)*14.0, fq.z*1.9))*0.4;
        float clump = vnoise(fq.xz*1.3 + fq.y*0.9);
        base *= mix(1.0, (0.74 + 0.4*st)*(0.88 + 0.24*clump), fur*ffade*(strand >= 0.0 ? 0.3 : 1.0));
        spec *= 1.0 - 0.8*fur;
      }
      // Keep large markings visible at distance. Filter individual scales below two pixels.
      vec3 sp=vP*uSkin.x;
      float fw=length(fwidth(sp));
      float reptile=step(1.1,vVar), head=step(2.9,vVar);
      float fade=(1.-smoothstep(.105,.46,fw))*scl;
      if(scl>.015 && reptile>.5){
        float pigment=n3(sp*.123+13.2);
        float saddle=n3(sp*vec3(.063,.082,.147)+pigment*.83);
        float freckles=smoothstep(.52,.76,saddle)*smoothstep(.28,.74,pigment);
        base*=mix(vec3(.77,.72,.66),vec3(1.16,1.14,1.08),pigment)*(1.-.26*freckles);
        float flank=n3(sp*vec3(.09,.38,.11)+saddle);
        float stripes=n3(sp*vec3(.069,.034,.142)+vec3(.33*flank,.57*saddle,.36*pigment));
        base*=mix(vec3(.70,.67,.62),vec3(1.13,1.10,1.02),smoothstep(.24,.67,stripes))*(.91+.17*flank);
        float ridges=smoothstep(.56,.84,flank)*smoothstep(.26,.73,stripes);
        base+=vec3(.116,.082,.042)*ridges;
        gAO*=.96-.12*freckles;
        gRough=.73;
      }
      if(fade>.012){
        float tissue=vn3(sp*.18);
        float grain=vn3(sp*vec3(.69,1.87,.76)+tissue);
        vec3 cells=sp*vec3(1.,1.26,.92)*(1.+head*.23);
        cells+=.27*vec3(grain,tissue,grain)+vec3(.31,.29,.45)*tissue;
        vec2 cc=cell3(cells);
        float groove=cc.y-cc.x;
        float plate=smoothstep(.018,.26,groove);
        float seam=1.-smoothstep(.015,.165,groove);
        float dome=plate*(1.-.56*cc.x*cc.x);
        float pores=0.;
        if(fw<.22)pores=(n3(cells*4.6)-.5)*(1.-smoothstep(.065,.22,fw));
        float wrinkle=sin(dot(sp,vec3(.31,.77,1.42))+grain*2.+tissue*5.);
        float fold=pow(.5+.5*wrinkle,4.)*(.14+.78*vUV.x)*reptile;
        float h=dome+.24*grain+pores*.37-fold;
        n=bumpN(n,h,(.115-.041*reptile)*uSkin.y*fade/uSkin.x);
        base*=mix(1.,(.74+.36*tissue+.21*grain+.17*pores)*(1.-seam*.147-.23*fold),fade);
        base*=mix(1.-uSkin.z,1.,mix(.7,plate,fade));
        spec+=uSkin.w*dome*fade;
        gAO*=1.-(.18*seam+.16*fold)*fade;
        gRough=mix(.77,.565+.21*seam+.085*grain,fade);
        // Project the baked normals, occlusion and relief in bind space.
        // World-space derivatives rotate the surface gradient with the bones.
        if(reptile>.5 && uHasHide>.5){
          vec3 uvw=sp*(.058+.012*head);
          vec3 w=vRestN*vRestN;w*=w;w/=max(.00001,w.x+w.y+w.z);
          vec4 tx=texture(uHide,uvw.yz),ty=texture(uHide,uvw.zx),tz=texture(uHide,uvw.xy);
          vec2 detail=tx.ba*w.x+ty.ba*w.y+tz.ba*w.z;
          vec3 grad=w.x*vec3(0.,tx.rg*2.-1.)+w.y*vec3(ty.g*2.-1.,0.,ty.r*2.-1.)+w.z*vec3(tz.rg*2.-1.,0.);
          vec3 dx=dFdx(vW),dy=dFdy(vW),r1=cross(dy,n),r2=cross(n,dx);
          float det=dot(dx,r1);
          vec3 slope=sign(det)*(r1*dot(grad,dFdx(vP))+r2*dot(grad,dFdy(vP)))/max(abs(det),1.e-10);
          n=normalize(n+.69*fade*uSkin.y*slope/max(1.,length(slope)));
          gAO*=mix(1.,detail.x,fade*.86);
          base*=mix(1.,(.84+.33*detail.y)*(.75+.25*detail.x),fade);
          gRough+=fade*(.14-.24*detail.y);
        }
      }
      // 野生の汚れ：泥はね・こびりついた土（腹側ほど多い）
      vec3 dq = vP*uSkin.x*0.08; float dn = fbm(dq.xz*1.0 + dq.y*0.7 + 7.0), dirt = (smoothstep(0.56, 0.84, dn)*0.38 + smoothstep(-0.15, -0.85, n.y)*0.22)*step(uSkin.w, 0.45);
      base = mix(base, vec3(0.29,0.24,0.18)*(0.75 + 0.5*vnoise(vP.xy*11.0)), clamp(dirt, 0.0, 0.55));
      spec *= 1.0 - dirt*0.6;
    }
  }
#endif
#ifdef INST
  base *= mix(vec3(0.88,0.95,0.82), vec3(1.1,1.04,0.96), vVar);
#ifdef GRASS
  if(fol > .5){
    base *= meadow(vW.xz) * (0.85 + 0.3*vnoise(vW.xz*0.9)); spec += 0.1*clamp(vL.y,0.0,1.0);
    base *= 0.65 + 0.35*clamp(vL.y*1.6,0.0,1.0);
  }
#endif
#endif
#ifdef TERRAIN
  // ===== v12.6：地面のテクスチャ（GPUで描いた岩・草・砂・土・雪などの画像）を、地帯・高さ・傾きと各テクスチャの凹凸で自然に混ぜる =====
  vec2 wp = vW.xz; float n1 = vnoise(wp*0.31), n2 = vnoise(wp*1.6), n3 = vnoise(wp*6.5);
  float bio = floor(vC.a*10.0 + 0.5 + (fbm(wp*0.11) - 0.5)*0.9 + (n2 - 0.5)*0.35); emis = 0.0;
  float slope0 = 1.0 - n.y; float camD = length(vW - uCam); float macro = fbm(wp*0.021 + 5.0);
  vec3 n0 = n; float rgh = 0.85, aoT = 1.0;
  if(uTexOn > 0.5){
    vec2 wq = wp + (vec2(n1, vnoise(wp*0.27 + 9.0)) - 0.5)*1.1; // 継ぎ目の繰り返しが目立たないよう少しゆがめる
    // 地帯ごとの 主・副・第三 のテクスチャ（0草 1枯れ草 2林床 3砂 4岩 5雪 6泥 7火山灰 8小石）
    float LP = 0.0, LS = 1.0, LT = 2.0, wS = 0.0, wT = 0.0;
    float dryN = smoothstep(0.42, 0.78, macro + (n1 - 0.5)*0.25), path = 1.0 - smoothstep(0.0, 0.05, abs(fbm(wp*0.012 + 17.0) - 0.5));
    float patchN = smoothstep(0.6, 0.78, fbm(wp*0.06 + 3.0) + (n2 - 0.5)*0.3);
    if(bio < 0.5){ LP = 3.0; LS = 8.0; wS = smoothstep(0.55, 0.75, n1)*0.8; LT = 4.0; wT = 0.0; }
    else if(bio < 1.5){ LP = 3.0; LS = 8.0; wS = smoothstep(.54,.78,.5*macro + .5*n1 + (n2-.5)*.42)*.88; LT = 0.0; wT = 0.0; }
    else if(bio < 2.5){ LP = 0.0; LS = 1.0; wS = dryN*0.85; LT = 2.0; wT = max(patchN*0.55, path*0.8); }
    else if(bio < 3.5){ LP = 2.0; LS = 0.0; wS = smoothstep(0.48, 0.7, macro)*0.75; LT = 8.0; wT = patchN*0.35; }
    else if(bio < 4.5){ LP = 6.0; LS = 0.0; wS = smoothstep(0.5, 0.72, macro + (n1-0.5)*0.4)*0.7; LT = 2.0; wT = patchN*0.5; }
    else if(bio < 5.5){ LP = 5.0; LS = 8.0; wS = smoothstep(0.7, 0.85, macro)*0.4; LT = 4.0; wT = 0.0; }
    else if(bio < 6.5){ LP = 7.0; LS = 4.0; wS = smoothstep(0.5, 0.7, macro)*0.6; LT = 8.0; wT = patchN*0.5; }
    else { LP = 4.0; LS = 8.0; wS = smoothstep(0.45, 0.68, macro)*0.6; LT = 0.0; wT = smoothstep(0.12, 0.0, slope0)*smoothstep(0.4, 0.62, n1)*0.8; }
    float wR = smoothstep(0.14, 0.39, slope0)*(bio > 0.5 ? 1.0 : 0.0); if(LP > 3.5 && LP < 4.5) wR = max(wR, 0.65); // 急な斜面・山は岩肌
    float scP = LP == 4.0 ? 7.0 : LP == 5.0 ? 6.0 : LP == 3.0 ? 4.2 : 3.2, scS = LS == 8.0 ? 2.6 : LS == 4.0 ? 7.0 : 3.4, scT = LT == 8.0 ? 2.6 : LT == 4.0 ? 7.0 : 3.0;
    vec4 aP = texture(uTA, vec3(wq/scP, LP)), nP = texture(uTN, vec3(wq/scP, LP));
    vec4 aS = vec4(0.0), nS = vec4(0.5,0.5,0.8,1.0), aT = vec4(0.0), nT = vec4(0.5,0.5,0.8,1.0), aR = vec4(0.0), nR = vec4(0.5,0.5,0.8,1.0); vec3 rN = n0;
    bool isFar = camD > 160.0;
    float nearMix=1.-smoothstep(105.,160.,camD);
    wS*=nearMix; wT*=nearMix;
    if(wS > 0.01 && !isFar){ aS = texture(uTA, vec3(wq/scS + 0.37, LS)); nS = texture(uTN, vec3(wq/scS + 0.37, LS)); }
    if(wT > 0.01 && !isFar){ aT = texture(uTA, vec3(wq/scT + 0.61, LT)); nT = texture(uTN, vec3(wq/scT + 0.61, LT)); }
    if(wR > 0.01){ // 岩は三方向から投影（崖でも引き伸ばされない）
      vec3 bw = pow(abs(n0), vec3(4.0)); bw /= dot(bw, vec3(1.0)); float sr = 7.0;
      vec4 ax = texture(uTA, vec3(vW.zy/sr, 4.0)), ay = texture(uTA, vec3(vW.xz/sr, 4.0)), az = texture(uTA, vec3(vW.xy/sr, 4.0));
      vec4 nx = texture(uTN, vec3(vW.zy/sr, 4.0)), ny = texture(uTN, vec3(vW.xz/sr, 4.0)), nz = texture(uTN, vec3(vW.xy/sr, 4.0));
      aR = ax*bw.x + ay*bw.y + az*bw.z; nR = nx*bw.x + ny*bw.y + nz*bw.z;
      vec2 tx = nx.xy*2.0-1.0, ty = ny.xy*2.0-1.0, tz = nz.xy*2.0-1.0; vec3 sn = sign(n0);
      vec3 tX = vec3(tx + n0.zy, abs(n0.x)), tY = vec3(ty + n0.xz, abs(n0.y)), tZ = vec3(tz + n0.xy, abs(n0.z));
      rN = normalize(tX.zyx*vec3(sn.x,1.0,1.0)*bw.x + tY.xzy*vec3(1.0,sn.y,1.0)*bw.y + tZ.xyz*vec3(1.0,1.0,sn.z)*bw.z);
    }
    // 凹凸の高さを使って混ぜる（境目が石のすき間や草の根元から自然に入れかわる）
    float wP = 1.0 - max(wS, wT)*0.5; float hP = aP.a + wP, hS = aS.a + wS, hT = aT.a + wT, hR = aR.a*0.6 + wR*1.25;
    float mx = max(max(hP, hS), max(hT, hR)) - 0.22;
    float bP = max(hP - mx, 0.0), bS = wS > 0.01 ? max(hS - mx, 0.0) : 0.0, bT = wT > 0.01 ? max(hT - mx, 0.0) : 0.0, bR = wR > 0.01 ? max(hR - mx, 0.0) : 0.0;
    float bs = bP + bS + bT + bR + 1e-4; bP /= bs; bS /= bs; bT /= bs; bR /= bs;
    vec3 alb = aP.rgb*bP + aS.rgb*bS + aT.rgb*bT + aR.rgb*bR;
    vec4 nm = nP*bP + nS*bS + nT*bT + nR*bR;
    // 地帯ごとの色合い・草地のむら・遠くの大きな濃淡
    if(LP < 0.5 || LS < 0.5){ vec3 md = meadow(wp); alb = mix(alb, alb*md, (LP < 0.5 ? bP : 0.0) + (LS < 0.5 ? bS : 0.0)); }
    if(bio > 4.5 && bio < 5.5) alb = mix(alb, alb*vec3(1.05,1.08,1.15) + 0.06, bR*0.6); // 雪山の岩は霜で白っぽく
    if(bio > 5.5 && bio < 6.5) alb *= mix(vec3(1.0), vec3(0.55,0.5,0.5), bR);       // 火山の岩は黒く
    alb *= 0.86 + 0.28*macro; alb *= 0.94 + 0.12*n1;
    if(LP==3.){
      float stain=fbm(wp*.33+vec2(2.8,4.6));
      alb*=mix(vec3(.79,.75,.69),vec3(1.04,1.035,1.),smoothstep(.24,.62,stain+.13*(n3-.5)));
      alb*=.88+.22*n2;
    }
    // 足元の粒子と小さな凹凸。主模様と違う縮尺・角度で反復を隠す。
    if(camD<20.){
      vec2 uv2=mat2(.8,.6,-.6,.8)*wp*.83;
      vec4 micro=texture(uTA,vec3(uv2,LP));
      float k=(1.-smoothstep(6.,20.,camD))*(1.-bR);
      alb*=1.+(micro.a-.5)*.26*k;
      vec2 fineN=texture(uTN,vec3(uv2,LP)).xy-.5;
      nm.xy+=mat2(.8,-.6,.6,.8)*fineN*.32*k;
    }
    base = alb; rgh = nm.b; aoT = mix(1.0, nm.a, 0.85);
    // 法線：平らな投影はワールドのX・Zを接線に。岩は三方向のブレンド
    vec3 tn = vec3(nm.xy*2.0 - 1.0, 0.0); float fadeN = 1.0 - smoothstep(60.0, 140.0, camD); tn.xy *= fadeN; tn.z = sqrt(max(1.0 - dot(tn.xy, tn.xy), 0.0));
    vec3 T = normalize(vec3(1.0,0.0,0.0) - n0*n0.x), Bt = normalize(cross(T, n0));
    vec3 pn = normalize(T*tn.x + Bt*tn.y + n0*tn.z);
    n = normalize(mix(pn, rN, bR));
  } else {
    vec3 pal = bio < 1.5 ? vec3(0.8,0.71,0.52) : bio < 2.5 ? vec3(0.4,0.53,0.24) : bio < 3.5 ? vec3(0.29,0.41,0.2) : bio < 4.5 ? vec3(0.32,0.35,0.22) : bio < 5.5 ? vec3(0.88,0.9,0.94) : bio < 6.5 ? vec3(0.28,0.26,0.25) : vec3(0.47,0.45,0.42);
    base = mix(base, pal*(0.86 + 0.28*n1), 0.5)*(0.86 + 0.28*macro);
    vec3 rock = vec3(0.46,0.44,0.41)*(0.82+0.3*n3); base = mix(base, rock, smoothstep(0.14,0.39,slope0)*(bio>0.5?1.0:0.0));
    n = normalize(n + vec3(n2-0.5, 0.0, n3-0.5)*0.35);
  }
  // 水ぎわ：波が寄せる所は濡れて暗く、つやが出る
  if(vW.y < 1.4 && vW.y > -0.6){ float wl = 0.55 + 0.35*sin(uTime*0.55 + wp.x*0.031 + wp.y*0.027) + (n2-0.5)*0.3; float wet = smoothstep(wl+0.35, wl-0.25, vW.y) * (bio < 1.5 ? 1.0 : 0.6); base *= mix(1.0, 0.62, wet); rgh = mix(rgh, 0.12, wet); }
  if(vW.y < 0.15){ float dep = max(-vW.y,0.0); vec2 cp = wp*0.42;
    float ca = abs(vnoise(cp + vec2(uTime*0.23, uTime*0.17)) - vnoise(cp*1.37 - vec2(uTime*0.19, -uTime*0.21)));
    caustic = pow(1.0 - smoothstep(0.0, 0.16, ca), 3.0) * exp(-dep*0.11) * smoothstep(0.05, 0.9, dep);
    base *= mix(vec3(1.0), vec3(0.6,0.84,0.86), clamp(dep*0.1,0.0,0.7)); }
  if(bio > 4.5 && bio < 5.5){ float sp = step(0.985, hash12(floor(wp*14.0))); spec += sp*4.0; if(sp > 0.5) rgh = 0.05; } // 雪のきらめき
  // Cliff strata use the solid terrain triangles, with no separate floating geometry.
  float ledge=smoothstep(.12,.43,slope0);
  if(bio>.5 && bio<7.5 && ledge>.001){
    float phase=vW.y*.64+macro*2.6+dot(wp,vec2(.043,-.026))+.24*n1+.045*n2;
    float closeRock=1.-smoothstep(46.,135.,camD);
    float joint=0.;
    if(camD<135.){
      vec2 seam=vec2(wp.x*.44+wp.y*.28, vW.y*.106+wp.y*.095);
      float crack=vnoise(seam+vec2(.17*n1,.06*n2));
      joint=(1.-smoothstep(.004,.039,abs(crack-.47)))*closeRock;
    }
    float edge=abs(fract(phase)-.5);
    float groove=(1.-smoothstep(.006,.08,edge))*closeRock;
    float ripple=sin(phase*6.28318);
    vec3 strata=mix(vec3(.86,.88,.89),vec3(1.11,1.03,.91),.5+.5*sin(phase*1.63+n1));
    base*=mix(vec3(1.),strata*(.98+.054*ripple-.25*groove-.19*joint+.087*(n3-.5)),ledge);
    vec3 uphill=vec3(0.,1.,0.)-n0*n0.y;
    n=normalize(n+ledge*closeRock*(.09*ripple+.21*groove-.14*joint)*uphill);
    rgh=mix(rgh,.91,ledge*.47);
  }
  if(bio>.5 && bio<5.5){
    base=mix(base,base*vec3(.68,1.05,.46),smoothstep(4.,12.,vW.y)*(1.-ledge)*(1.-smoothstep(1.5,2.,bio)));
  }
  if(bio > 5.5 && bio < 6.5){ float cr = 1.0 - smoothstep(0.0,0.022,abs(vnoise(wp*0.19)-0.5)); cr *= smoothstep(0.55,0.75,vnoise(wp*0.035)) * smoothstep(0.25,0.05,slope0); emis = cr*0.85; base = mix(base, vec3(1.0,0.32,0.05), cr); }
  if(bio > 3.5 && bio < 4.5){ float pd = smoothstep(0.62,0.7,vnoise(wp*0.08)); base = mix(base, base*0.55, pd); rgh = mix(rgh, 0.08, pd); n = normalize(mix(n, n0, pd)); } // 沼の水たまり
  gRough = rgh; gAO = aoT;
#endif
#ifdef SKIN
  if(vVar>1. && vMask>.6){
    float soaked=clamp(max(uDamp,uWet*(.69+.31*n.y)),0.,1.);
    base*=mix(vec3(1.),vec3(.755,.79,.818),soaked);
    gRough=mix(max(.64,gRough),.265,soaked);
    spec=mix(spec*.74,.83,soaked);
  }
  if(vC.a>17.99){
    gRough=vC.a<18.5?.118:(vC.a<19.5?.33:.233);
    spec=vC.a<18.5?1.05:.64;
  }
#endif
  vec3 c = base*base;
  float sh = shadowF();
  vec3 v = normalize(uCam - vW);
  // ---- v12.6：PBR ----
  float rough = gRough >= 0.0 ? gRough : clamp(0.92 - 0.5*sqrt(max(spec, 0.0)), 0.08, 0.95);
  rough = mix(rough, rough*0.4, uWet*smoothstep(0.1, 0.7, n.y)); // 雨で濡れると艶が出る
  float metal = gMetal, ndv = max(dot(n, v), 1e-3);
  vec3 F0 = mix(vec3(0.04), c, metal), Fv = F0 + (max(vec3(1.0 - rough), F0) - F0)*pow(1.0 - ndv, 5.0);
  float ndl = mix(max(dot(n,uSunDir),0.0), max((dot(n,uSunDir)+0.45)/1.45,0.0), fol);
  vec3 amb = mix(uGnd, uSky, n.y*0.5+0.5);
  vec3 kd = (1.0 - Fv*0.6)*(1.0 - metal);
  vec3 L = amb*gAO*mix(vec3(.83,.89,.98),vec3(1.),sh) + uSunCol*(ndl*sh + caustic*0.9*(0.4+0.6*sh));
  if(gSSS > 0.5){ // 光が回り込む明暗の境目を赤みがかった柔らかい光で埋める（血の通った肌）
    float nd = dot(n,uSunDir), wr = max((nd + 0.45)/1.45, 0.0); L += uSunCol*max(wr - max(nd,0.0), 0.0)*vec3(0.95,0.36,0.24)*(0.3 + 0.7*sh);
    L += amb*vec3(0.12,0.02,0.0); }
  vec3 spL = vec3(0.0);
  for(int i=0;i<8;i++){ if(i>=uNL) break; vec3 Lv = uLP[i].xyz - vW; float ds = length(Lv); float a = clamp(1.0-ds/uLP[i].w,0.0,1.0); a*=a; vec3 ld = Lv/max(ds,0.001); L += uLC[i]*a*(max(dot(n,ld),0.0)*0.7+0.3)*1.6;
    spL += uLC[i]*a*1.6*ggx(n, v, ld, max(rough, 0.12), F0); } // 松明や入口の光が濡れた岩・金属・肌に映る
  vec3 col = c*L*kd;
  if(fol > 0.5){ float tr = pow(max(dot(-v,uSunDir),0.0),4.0)*0.7 + max(dot(-n,uSunDir),0.0)*0.25; col += c*uSunCol*tr*sh*vec3(0.95,1.05,0.55); }
  // 太陽の照り返し（GGX）と、空・地面の映り込み（粗いほどぼやける）
  vec3 sunS = ggx(n, v, uSunDir, rough, F0)*uSunCol*sh;
  if(gSSS > 0.5) sunS *= 0.7;
  vec3 r = reflect(-v, n); float ry = r.y*0.5 + 0.5; vec3 envS = mix(mix(uGnd, uSky, smoothstep(0.25, 0.75, ry)) * (1.0 + 0.6*pow(max(r.y, 0.0), 0.5)), amb, rough*rough);
  envS += normalize(uSunCol + 1e-4)*length(uSunCol)*pow(max(dot(r, uSunDir), 0.0), mix(6.0, 1.5, rough))*0.12*(1.0 - rough)*sh;
  float so = clamp(gAO*(0.55 + 0.45*sh) + (1.0 - rough)*0.25, 0.0, 1.0); // 映り込みの遮へい（影の中・すき間は弱く）
#ifdef SKIN
  if(vVar>1. && vMask>.6){envS*=.58;sunS*=.73;}
#endif
  col += sunS + envS*envBRDF(F0, rough, ndv)*so + spL;
  float sp2 = spec + uWet*0.4;
#ifdef SKIN
  col += c*(uSky*1.2+uSunCol*0.15)*pow(1.0-max(dot(n,v),0.0),3.0)*(gSSS > 0.5 ? 0.16 : gFea > 0.5 ? 0.25 : 0.45);
  if(gFea > 0.5){ // v10：羽の光：逆光で薄い縁がほんのり透ける（表面下散乱）＋羽軸に沿った艶（異方性反射）＋角度でわずかに色が変わる
    float thin = mix(0.35, 1.0, smoothstep(0.35, 1.0, gFeaV))*mix(0.55, 1.0, gFeaU);
    float tr = pow(max(dot(-v, uSunDir), 0.0), 3.0)*0.85 + max(dot(-n, uSunDir), 0.0)*0.35;
    col += c*uSunCol*tr*thin*(0.35 + 0.65*sh)*vec3(1.08, 0.94, 0.72)*0.85;
    vec3 hv = normalize(uSunDir + v); float th = dot(gFeaT, hv); float an = pow(sqrt(max(0.0, 1.0 - th*th)), 70.0);
    col += uSunCol*an*spec*sh*0.55*mix(vec3(1.0, 0.97, 0.9), vec3(0.85, 0.95, 1.1), pow(1.0 - max(dot(n, v), 0.0), 2.0));
  }
  if(vMask > 0.28 && vMask < 0.7){ // 毛先のやわらかさ：縁がふわっと明るく、逆光で透ける
    float fr = pow(1.0-max(dot(n,v),0.0), 2.0); col += c*(uSunCol*0.22 + uSky*0.25)*fr*(strand >= 0.0 ? 0.4 + 0.6*strand : 0.4);
    col += c*uSunCol*max(dot(-v, uSunDir), 0.0)*0.18*fr; }
#endif
  col = mix(col, c*2.2, emis) + uEmit*uEmit*2.0;
  if(uClipY > -1e8){ float cb = 1.0 - smoothstep(0.0, 0.35, clipE); col += vec3(0.55, 0.95, 1.4)*cb*2.4 + vec3(0.2,0.5,0.7)*0.25; }
  col = mix(vec3(dot(col, vec3(0.3,0.59,0.11))), col, 0.9);
  col = aces(col*uExpo);
  col = sqrt(col);
  float fd = length(vW-uCam);
  float f = fogAmount(vW, uCam, uFog);
  // 低い所にたまる霧（朝もや・湿地・雨）：遠くほど、低いほど濃い
  if(uMist > 0.001){ float mh = exp(-max(vW.y - 0.5, 0.0)*0.07) * (0.75 + 0.5*vnoise(vW.xz*0.012 + uTime*0.01)); f = max(f, (1.0 - exp(-fd*0.0045*uMist))*mh*0.92); }
  vec3 fc = fogColor(uFogCol, v, uSunDir, uSunCol);
  o = vec4(mix(col, fc, f), uTint.a);
}`;
const FS_SHADOW = `#version 300 es
precision mediump float; in vec3 vUV; uniform highp sampler2DArray uFA; out vec4 o; void main(){ if(vUV.z > 0.5 && texture(uFA, vec3(vUV.xy, vUV.z - 1.0)).a < 0.5) discard; o = vec4(1.0); }`;

// ===== v12.6：地面のテクスチャをGPUで描く（つなぎ目のない画像：色＋凹凸の高さ／法線＋粗さ＋すき間の暗さ） =====
const GEN_VS = `#version 300 es
layout(location=0) in vec2 aP; out vec2 vUV; void main(){ vUV = aP*0.5 + 0.5; gl_Position = vec4(aP, 0.0, 1.0); }`;
const GEN_FS = `#version 300 es
precision highp float; in vec2 vUV; uniform int uL; uniform float uSz;
layout(location=0) out vec4 oA; layout(location=1) out vec4 oN;
float hp(vec2 i, vec2 P){ i = mod(i, P); vec3 p3 = fract(vec3(i.xyx)*0.1031); p3 += dot(p3, p3.yzx+33.33); return fract((p3.x+p3.y)*p3.z); }
vec2 hp2(vec2 i, vec2 P){ i = mod(i, P); vec3 p3 = fract(vec3(i.xyx)*vec3(0.1031,0.1030,0.0973)); p3 += dot(p3, p3.yzx+33.33); return fract((p3.xx+p3.yz)*p3.zy); }
float vn(vec2 p, vec2 P){ vec2 i = floor(p), f = fract(p); vec2 u = f*f*(3.0-2.0*f); return mix(mix(hp(i,P), hp(i+vec2(1.0,0.0),P), u.x), mix(hp(i+vec2(0.0,1.0),P), hp(i+vec2(1.0,1.0),P), u.x), u.y); }
float fb(vec2 uv, float F, int oct){ float s = 0.0, a = 0.5, t = 0.0; for(int k=0;k<7;k++){ if(k>=oct) break; s += a*vn(uv*F + float(k)*vec2(7.3, 3.1)*F, vec2(F)); t += a; F *= 2.0; a *= 0.5; } return s/t; }
vec3 wor(vec2 uv, float F){ vec2 p = uv*F, i = floor(p), f = fract(p); float d1 = 8.0, d2 = 8.0, id = 0.0;
  for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ vec2 g = vec2(float(x), float(y)); vec2 r = g + hp2(i+g, vec2(F))*0.9 + 0.05 - f; float d = dot(r,r); if(d < d1){ d2 = d1; d1 = d; id = hp(i+g+vec2(17.0,5.0), vec2(F)); } else if(d < d2) d2 = d; }
  return vec3(sqrt(d1), sqrt(d2), id); }
vec2 warp(vec2 uv, float F, float k){ return vec2(fb(uv, F, 3), fb(uv + 0.5, F, 3))*k; }
// 草の葉：いろいろな向きの細長い筋を重ねる（斜めは (u+v, u-v) の格子で、つなぎ目が出ない）
float blades(vec2 uv, float d){ vec2 w = warp(uv, 6.0, 3.0); float b = 0.0;
  b = max(b, vn(vec2(uv.x*128.0, uv.y*14.0) + w*vec2(9.0, 1.0), vec2(128.0, 14.0)));
  b = max(b, vn(vec2(uv.y*112.0, uv.x*12.0) + w.yx*vec2(9.0, 1.0) + 3.0, vec2(112.0, 12.0)));
  b = max(b, vn(vec2((uv.x+uv.y)*80.0, (uv.x-uv.y)*10.0) + w*vec2(7.0, 1.0) + 7.0, vec2(80.0, 10.0)));
  b = max(b, vn(vec2((uv.x-uv.y)*76.0, (uv.x+uv.y)*9.0) + w.yx*vec2(7.0, 1.0) + 11.0, vec2(76.0, 9.0)));
  return smoothstep(0.35 + d, 0.95, b); }
void layer(int L, vec2 uv, out vec3 c, out float h, out float r){
  float m = fb(uv, 3.0, 4), m2 = fb(uv + 0.31, 7.0, 4), fine = hp(floor(uv*uSz), vec2(uSz));
  if(L == 0){ // 草地：濃い緑と明るい葉先、ところどころ白・黄色の小さな花
    float b = blades(uv, 0.0); vec3 lo = vec3(0.09,0.16,0.04), hi = mix(vec3(0.36,0.52,0.14), vec3(0.5,0.6,0.2), m2);
    c = mix(lo, hi, b)*(0.82 + 0.36*m); vec3 w = wor(uv, 28.0); float fl = step(0.94, w.z)*smoothstep(0.13, 0.06, w.x); c = mix(c, w.z > 0.97 ? vec3(0.95,0.85,0.25) : vec3(0.92,0.92,0.88), fl);
    h = b*0.8 + m*0.2 + fl*0.4; r = 0.82 - b*0.12; }
  else if(L == 1){ // 枯れ草
    float b = blades(uv, 0.05); vec3 lo = vec3(0.2,0.17,0.08), hi = mix(vec3(0.62,0.55,0.3), vec3(0.55,0.56,0.26), m2);
    c = mix(lo, hi, b)*(0.85 + 0.3*m); h = b*0.8 + m*0.2; r = 0.88; }
  else if(L == 2){ // 林床：黒っぽい土に落ち葉・小枝・苔
    vec3 soil = vec3(0.2,0.14,0.09)*(0.75 + 0.5*m2); vec3 w = wor(uv + warp(uv, 4.0, 0.03), 16.0); float leaf = smoothstep(0.44, 0.3, w.x + (fine - 0.5)*0.06);
    vec3 lc = w.z < 0.35 ? vec3(0.45,0.27,0.12) : w.z < 0.6 ? vec3(0.6,0.38,0.14) : w.z < 0.8 ? vec3(0.36,0.3,0.14) : vec3(0.28,0.34,0.12);
    float vein = 1.0 - smoothstep(0.0, 0.03, abs(w.x*0.0 + fract(w.z*7.0 + (uv.x+uv.y)*3.0) - 0.5) - 0.0);
    float twig = 1.0 - smoothstep(0.0, 0.018, abs(vn(vec2((uv.x+uv.y)*30.0, (uv.x-uv.y)*3.0), vec2(30.0, 3.0)) - 0.5));
    float moss = smoothstep(0.55, 0.72, m);
    c = mix(soil, lc*(0.8 + 0.3*fine), leaf); c = mix(c, vec3(0.3,0.22,0.13), twig*0.8); c = mix(c, vec3(0.2,0.3,0.1)*(0.8 + 0.4*fine), moss*0.7*(1.0 - leaf)); c *= 1.0 - vein*0.05;
    h = leaf*0.55 + twig*0.3 + m2*0.3; r = mix(0.9, 0.7, leaf); }
  else if(L == 3){ // 砂：細かい粒と風紋
    vec2 w = warp(uv, 3., 1.55);
    float rip=.5+.5*sin((uv.y*14.+uv.x*3.+w.x+m2*.45)*6.2832);
    float grit=vn(uv*128.,vec2(128.));
    vec3 p=wor(uv+warp(uv,9.,.008),55.);
    float peb=(1.-smoothstep(.07,.26,p.x)) * smoothstep(.51,.84,p.z);
    float ridges=rip*smoothstep(.36,.69,m);
    c=mix(vec3(.53,.42,.31),vec3(.86,.77,.59),.27+.68*m2);
    c*=(.86+.2*fine+.095*grit)*(.93+.09*ridges);
    c=mix(c,mix(vec3(.25,.21,.17),vec3(.89,.83,.72),fract(p.z*23.)),peb);
    h=.18*ridges+.24*m+.31*m2+.075*fine+.09*grit+peb*.32; r=.86-.16*peb; }
  else if(L == 4){ // 岩：大きくゆがめた凹凸、ところどころに細いひび、うすい地層、地衣類
    vec2 w = warp(uv, 3.0, 0.22) + warp(uv + 0.2, 8.0, 0.05); float f = fb(uv + w, 3.0, 7); float g2 = fb(uv + w*1.7, 9.0, 4);
    vec3 cr = wor(uv + w*1.4, 4.0); float edge = cr.y - cr.x; float crack = (1.0 - smoothstep(0.0, 0.022, edge))*smoothstep(0.45, 0.62, fb(uv + 0.4, 5.0, 3));
    vec3 cr2 = wor(uv + w*2.3, 10.0); float crack2 = (1.0 - smoothstep(0.0, 0.016, cr2.y - cr2.x))*smoothstep(0.55, 0.7, fb(uv + 0.8, 6.0, 3));
    float strata = 0.5 + 0.5*sin((uv.y*4.0 + f*2.2 + uv.x*0.0)*6.2832);
    vec3 base = mix(vec3(0.38,0.36,0.33), vec3(0.56,0.54,0.5), smoothstep(0.25, 0.75, f)) * mix(vec3(1.05,1.0,0.94), vec3(0.94,0.98,1.04), smoothstep(0.3, 0.7, g2));
    float lich = smoothstep(0.63, 0.76, fb(uv + 0.7, 9.0, 4))*0.8;
    c = base*(0.9 + 0.1*strata)*(0.9 + 0.2*fine*fine)*(1.0 - crack*0.6)*(1.0 - crack2*0.35); c = mix(c, mix(vec3(0.55,0.56,0.3), vec3(0.62,0.6,0.5), fine), lich*0.5);
    h = f*0.7 + g2*0.2 + strata*0.06 - crack*0.4 - crack2*0.15 + 0.1; r = 0.78 - lich*0.05 + crack*0.1; }
  else if(L == 5){ // 雪
    float f = fb(uv, 3.0, 5); vec2 w = warp(uv, 3.0, 0.6); float rip = 0.5 + 0.5*sin((uv.x*6.0 + uv.y*3.0 + w.x)*6.2832); // 風が作った雪の波
    c = mix(vec3(0.7,0.76,0.86), vec3(0.86,0.88,0.92), smoothstep(0.3, 0.7, f*0.7 + rip*0.3)) * (0.97 + 0.03*fine); h = f*0.65 + rip*0.35; r = 0.55 - fine*0.05; }
  else if(L == 6){ // 泥：黒っぽい湿った土と水たまり
    float f = fb(uv, 3.0, 5); float pud = smoothstep(0.42, 0.34, f); c = vec3(0.22,0.17,0.11)*(0.8 + 0.4*m2)*(0.9 + 0.15*fine); c = mix(c, vec3(0.1,0.09,0.06), pud*0.8); h = f*0.8 + m2*0.2 - pud*0.2; r = mix(0.55, 0.06, pud); }
  else if(L == 7){ // 火山灰と軽石
    vec3 w = wor(uv, 18.0); float pore = smoothstep(0.16, 0.04, w.x); float f = fb(uv, 5.0, 5); c = mix(vec3(0.13,0.12,0.12), vec3(0.24,0.21,0.2), f)*(1.0 - pore*0.6); c = mix(c, c*vec3(1.3,0.85,0.75), smoothstep(0.6, 0.8, m)*0.5);
    h = f*0.7 - pore*0.4 + 0.2; r = 0.92; }
  else { // 小石・砂利
    vec2 w = warp(uv, 4.0, 0.04); vec3 p = wor(uv + w, 11.0); float dome = sqrt(clamp(1.0 - (p.x/0.46)*(p.x/0.46), 0.0, 1.0)); float peb = smoothstep(0.0, 0.18, dome);
    vec3 pc = p.z < 0.3 ? vec3(0.5,0.48,0.45) : p.z < 0.55 ? vec3(0.58,0.52,0.44) : p.z < 0.8 ? vec3(0.4,0.39,0.38) : vec3(0.66,0.62,0.56);
    c = mix(vec3(0.3,0.26,0.2)*(0.8 + 0.4*fine), pc*(0.85 + 0.25*m2)*(0.8 + 0.25*dome), peb); h = dome*0.85 + fine*0.05; r = mix(0.9, 0.45, peb); }
}
void main(){
  vec2 uv = vUV; vec3 c; float h, r; layer(uL, uv, c, h, r);
  oA = vec4(c, clamp(h, 0., 1.));
  oN = vec4(clamp(h,0.,1.),clamp(r,.02,1.),0.,1.);
}`;

// 隣の高さを読み直して法線を作る。重い素材計算は1画素に1回。
const NORMAL_FS = `#version 300 es
precision highp float;
in vec2 vUV;
uniform highp sampler2D uHeights;
uniform float uSz;
uniform int uL;
out vec4 oN;
void main(){
  vec2 dx=vec2(1./uSz,0.), dy=dx.yx;
  vec2 hr=texture(uHeights,vUV).rg;
  float h=hr.r,r=hr.g;
  float hx=texture(uHeights,vUV+dx).r,hx2=texture(uHeights,vUV-dx).r;
  float hy=texture(uHeights,vUV+dy).r,hy2=texture(uHeights,vUV-dy).r;
  float k = uL == 4 ? 5.5 : uL == 8 ? 6.0 : uL == 2 ? 4.0 : uL == 5 ? 2.4 : uL == 3 ? 2.2 : 3.0; k *= sqrt(uSz/512.0);
  vec3 nn = normalize(vec3(-(hx - hx2)*k, -(hy - hy2)*k, 1.0)); float ao = clamp(0.55 + h*0.6, 0.0, 1.0);
  oN = vec4(nn.xy*0.5 + 0.5, clamp(r, 0.02, 1.0), ao);
}`;

// ===== v12.7：葉の束の画像を GPU で描く（広葉・白樺の小さな葉・松の針葉・レッドウッドの平たい葉・細長く垂れる葉・垂れ下がる苔） =====
// 板の縦（v）が小枝の向き（0＝付け根）。色は 0.5 が「頂点色そのまま」、a は葉のある所
const FOL_FS = `#version 300 es
precision highp float; in vec2 vUV; uniform int uL; uniform float uSz; out vec4 o;
float hh(float n){ return fract(sin(n*91.3458)*47453.5453); }
float h2(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233)))*43758.5453); }
float vn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(h2(i),h2(i+vec2(1.0,0.0)),f.x), mix(h2(i+vec2(0.0,1.0)),h2(i+vec2(1.0,1.0)),f.x), f.y); }
float PX = 0.004;
float seg(vec2 p, vec2 a, vec2 b, out float t){ vec2 pa = p-a, ba = b-a; t = clamp(dot(pa,ba)/dot(ba,ba), 0.0, 1.0); return length(pa - ba*t); }
float segS(vec2 p, vec2 a, vec2 b, out float t){ vec2 pa = p-a, ba = b-a; float L = length(ba); t = dot(pa,ba)/(L*L); return (pa.x*ba.y - pa.y*ba.x)/L; } // 符号つきの横の距離（t はそのまま）
// 葉1枚：付け根 b・向き a（v軸からの角度）・長さ L・幅 W（長さに対する比）・形 sh（0 卵形／1 三角／2 細長い）・ぎざぎざ ser
vec3 leafC(vec2 p, vec2 b, float a, float L, float W, float sh, float ser, float id, out float cov){
  vec2 d = vec2(sin(a), cos(a)), q = p - b; float s = dot(q, d)/L, w = dot(q, vec2(d.y, -d.x))/L, sc = clamp(s, 0.0, 1.0);
  float pr = sh < 0.5 ? pow(max(sin(3.14159*pow(sc, 0.8)), 0.0), 0.85) : sh < 1.5 ? pow(sc, 0.35)*pow(1.0 - sc, 0.9)*1.9 : pow(max(sin(3.14159*sc), 0.0), 0.7)*(1.0 - 0.3*sc);
  float hw = W*0.5*pr*(1.0 - ser*(0.5 + 0.5*sin(s*46.0 + id*3.0)));
  cov = (s > 0.0 && s < 1.0) ? smoothstep(-PX, PX, (hw - abs(w))*L) : 0.0;
  float lum = 0.43 + 0.15*hh(id*7.1 + 1.3), yl = (hh(id*3.7 + 9.1) - 0.5)*0.12;
  vec3 c = vec3(lum + yl, lum + yl*0.4, lum - yl*0.6);
  c *= 1.0 + (1.0 - smoothstep(0.0, 0.016 + 0.01*(1.0 - sc), abs(w)))*0.2; // 中央の葉脈（明るい）
  c *= 1.0 - (1.0 - smoothstep(0.0, 0.06, abs(fract((s - abs(w)*1.4)*7.0) - 0.5)))*0.09*step(0.04, abs(w)); // 側脈
  c *= mix(1.0, 0.8, smoothstep(hw*0.5, hw, abs(w))); // 縁は少し濃い
  c = mix(c, vec3(0.6, 0.47, 0.27), smoothstep(0.8, 0.86, vn(vec2(s, w)*9.0 + id*5.0))*0.55); // 斑点・枯れた所
  return c*(0.84 + 0.16*sc);
}
// 針葉の帯：小枝 a→b の両側に、斜め前へ向いた細い針を並べる
void needles(vec2 p, vec2 a, vec2 b, float Ln, float gap, float fill, float id, inout vec3 col, inout float A){
  float t; float dd = segS(p, a, b, t); float Lt = length(b - a); if(t < -0.02 || t > 1.04) return;
  float ln = Ln*(1.0 - 0.45*clamp(t, 0.0, 1.0)) + 0.012, ad = abs(dd); if(ad > ln) return;
  float ph = (t*Lt - ad*0.75)/gap, f = fract(ph), k = ad/ln; float wdt = fill*(1.0 - 0.6*k);
  float cv = smoothstep(wdt + 0.08, wdt - 0.08, abs(f - 0.5)*2.0) * smoothstep(1.0, 0.85, k);
  if(cv > 0.01){ float r = h2(vec2(floor(ph), id + sign(dd))); vec3 c = vec3(0.40 + 0.12*r) * (0.82 + 0.3*k) + vec3(0.03, 0.05, -0.02)*k; col = mix(col, c, cv); A = max(A, cv); }
  float tw = smoothstep(PX, -PX, seg(p, a, b, t) - 0.006); if(tw > 0.0){ col = mix(col, vec3(0.6, 0.38, 0.32), tw); A = max(A, tw); }
}
void main(){
  PX = 1.4/uSz; vec2 p = vUV; vec3 col = vec3(0.5); float A = 0.0, cv, t; vec3 lc;
  vec3 twigC = vec3(0.62, 0.38, 0.34);
  if(uL == 0){ // 広葉樹：3本の小枝に互い違いの葉（全部で24枚）
    vec2 T0a = vec2(0.5, 0.0), T0b = vec2(0.53, 0.9), T1a = vec2(0.5, 0.16), T1b = vec2(0.17, 0.72), T2a = vec2(0.51, 0.3), T2b = vec2(0.84, 0.8);
    float tw = smoothstep(PX, -PX, min(min(seg(p, T0a, T0b, t) - mix(0.013, 0.005, t), seg(p, T1a, T1b, t) - 0.006), seg(p, T2a, T2b, t) - 0.006)); col = mix(col, twigC, tw); A = tw;
    for(int i = 0; i < 24; i++){ float fi = float(i); int w = i - 3*(i/3); float k = floor(fi/3.0); float side = mod(k + float(w), 2.0) < 0.5 ? -1.0 : 1.0;
      vec2 a0 = w == 0 ? T0a : w == 1 ? T1a : T2a, a1 = w == 0 ? T0b : w == 1 ? T1b : T2b; vec2 dv = a1 - a0; float base = atan(dv.x, dv.y);
      float tt = k > 6.5 ? 0.97 : 0.16 + k*0.12 + hh(fi)*0.04; float a = k > 6.5 ? base + (hh(fi + 1.0) - 0.5)*0.3 : base + side*(0.75 + (hh(fi*3.1) - 0.5)*0.5);
      lc = leafC(p, a0 + dv*tt, a, 0.15 + hh(fi + 4.0)*0.05 - k*0.004, 0.52, 0.0, 0.08, fi + 1.0, cv); if(cv > 0.001){ col = mix(col, lc, cv); A = max(A, cv); } }
  } else if(uL == 1){ // 白樺：垂れた小枝に三角っぽい小さな葉
    vec2 T0a = vec2(0.5, 0.0), T0b = vec2(0.5, 0.95), T1a = vec2(0.5, 0.28), T1b = vec2(0.24, 0.78), T2a = vec2(0.5, 0.44), T2b = vec2(0.77, 0.88);
    float tw = smoothstep(PX, -PX, min(min(seg(p, T0a, T0b, t), seg(p, T1a, T1b, t)), seg(p, T2a, T2b, t)) - 0.005); col = mix(col, twigC, tw); A = tw;
    for(int i = 0; i < 18; i++){ float fi = float(i); int w = i - 3*(i/3); float k = floor(fi/3.0); float tt = 0.12 + k*0.15 + hh(fi)*0.04; float side = mod(k + float(w), 2.0) < 0.5 ? -1.0 : 1.0;
      vec2 a0 = w == 0 ? T0a : w == 1 ? T1a : T2a, a1 = w == 0 ? T0b : w == 1 ? T1b : T2b; vec2 dv = a1 - a0; float base = atan(dv.x, dv.y);
      lc = leafC(p, a0 + dv*tt, base + side*(0.85 + (hh(fi + 2.0) - 0.5)*0.4), 0.14 + hh(fi + 7.0)*0.035, 0.72, 1.0, 0.1, fi + 20.0, cv); if(cv > 0.001){ col = mix(col, lc, cv); A = max(A, cv); } }
  } else if(uL == 2){ // 松：枝の両側に針葉（小枝が6本）
    for(int k = 0; k < 6; k++){ float fk = float(k), side = mod(fk, 2.0) < 0.5 ? -1.0 : 1.0, v0 = 0.1 + fk*0.13;
      needles(p, vec2(0.5, v0), vec2(0.5 + side*0.3*(1.0 - fk*0.08), v0 + 0.22), 0.085, 0.022, 0.42, fk + 3.0, col, A); }
    needles(p, vec2(0.5, 0.0), vec2(0.5, 0.98), 0.11, 0.022, 0.42, 1.0, col, A);
  } else if(uL == 3){ // レッドウッド：平たく重なる短い葉の小枝
    for(int k = 0; k < 8; k++){ float fk = float(k), side = mod(fk, 2.0) < 0.5 ? -1.0 : 1.0, v0 = 0.06 + fk*0.1;
      needles(p, vec2(0.5, v0), vec2(0.5 + side*0.36*(1.0 - fk*0.07), v0 + 0.16), 0.05, 0.014, 0.62, fk + 9.0, col, A); }
    needles(p, vec2(0.5, 0.0), vec2(0.5, 0.97), 0.06, 0.014, 0.62, 2.0, col, A);
  } else if(uL == 4){ // 湿地の木：細長く垂れる葉
    float tw = smoothstep(PX, -PX, seg(p, vec2(0.5, 0.0), vec2(0.5, 0.2), t) - 0.008); col = mix(col, twigC, tw); A = tw;
    for(int i = 0; i < 9; i++){ float fi = float(i); lc = leafC(p, vec2(0.5 + (hh(fi)-0.5)*0.06, 0.1 + hh(fi + 1.0)*0.1), (fi/8.0 - 0.5)*0.75 + (hh(fi + 3.0) - 0.5)*0.2, 0.42 + hh(fi + 5.0)*0.45, 0.14, 2.0, 0.0, fi + 40.0, cv);
      if(cv > 0.001){ col = mix(col, lc, cv); A = max(A, cv); } }
  } else { // 垂れ下がる苔：細い糸の束（先ほど細く、長さはまちまち）
    for(int i = 0; i < 34; i++){ float fi = float(i); float x0 = 0.06 + hh(fi*1.7)*0.88, hl = hh(fi*2.3 + 1.0), len = 0.22 + 0.72*hl*hl;
      if(p.y > len) continue; float x = x0 + 0.03*sin(p.y*14.0 + fi) + 0.015*sin(p.y*33.0 + fi*2.0); float wd = 0.008*(1.0 - p.y/len*0.75);
      float c2 = smoothstep(wd + PX, wd - PX, abs(p.x - x)); if(c2 > 0.01){ col = mix(col, vec3(0.42 + 0.14*hh(fi*5.0))*(0.85 + 0.25*p.y/len), c2); A = max(A, c2); } }
    float tuft = smoothstep(0.62, 0.5, vn(p*vec2(18.0, 8.0))) * smoothstep(0.16, 0.0, p.y); if(tuft > 0.01){ col = mix(col, vec3(0.45), tuft); A = max(A, tuft); }
  }
  o = vec4(col, A);
}`;
const SKY_VS = `#version 300 es
layout(location=0) in vec2 aP; out vec2 vP; void main(){ vP=aP; gl_Position=vec4(aP,0.9999,1.0); }`;
const SKY_FS = `#version 300 es
precision highp float; in vec2 vP; uniform mat4 uInvVP; uniform vec3 uTop; uniform vec3 uHor; uniform vec3 uSunDir; uniform vec3 uSunCol; uniform float uNight; uniform vec3 uMoonDir; uniform float uIndoor; uniform float uTime; uniform float uCloud; uniform vec3 uCloudCol;
out vec4 o;
${NOISE}
uniform float uOpenSky;
uniform float uLite;

// Stereographic sky coordinates have no seam overhead. Keep point cores visible
// when the dynamic resolution scaler switches to a smaller framebuffer.
vec3 starlight(vec2 uv,float density,float pixel,float seed){
  vec2 tile=uv*density+seed;
  vec2 cell=floor(tile);
  float id=hash12(cell);
  if(id<.81)return vec3(0.);
  vec2 offset=vec2(hash12(cell+1.71),hash12(cell+59.7));
  vec2 delta=fract(tile)-.22-.56*offset;
  float hot=pow(max(0.,(id-.81)/.19),6.);
  float r=min(.168,max(.036,pixel*density)*(.51+.39*hot));
  float rr=dot(delta,delta)/(r*r);
  float core=exp2(-rr*1.45);
  float glow=exp2(-rr*.155)*.105*hot;
  float pulse=.89+.11*sin(uTime*(1.1+offset.x*1.93)+id*420.);
  vec3 tint=mix(vec3(.57,.79,1.),vec3(1.,.84,.67),smoothstep(.3,.93,offset.y));
  return tint*pulse*(core+glow)*(.29+hot*1.03);
}

// Sample each hanging curtain along a circle rather than on the screen.
// Slow broad folds carry much finer, independently drifting rays.
vec3 veil(vec2 h,float alt,float shift,float base,float size){
  float time=uTime*.052+shift;
  vec2 flow=h*3.2+vec2(.38*sin(time),time*.24);
  float fold=vnoise(flow)-.5;
  float pleat=vnoise(flow*3.1+fold*1.7+time*.24)-.5;
  float foot=base+size*(.36*fold+.11*pleat+.026*sin(pleat*11.+fold*13.+time)+.085*h.y);
  float y=(alt-foot)/size;
  float opacity=smoothstep(-.052,.021,y)*exp2(-max(y,0.)*7.8);
  float haze=exp2(-abs(y)*9.)*.15;
  vec2 uv=flow*7.3+pleat*2.5+time*.78;
  float shafts=vnoise(uv)*.58+vnoise(uv*4.82+time)*.42;
  float light=.21+.79*smoothstep(.15,.87,vnoise(flow*.6+shift+1.9));
  float ray=.33+shafts*shafts*1.76;
  float curl=smoothstep(.07,.33,y+.06*pleat);
  vec3 low=mix(vec3(.12,.95,.56),vec3(.0,.84,.91),smoothstep(-.37,.55,fold+.45*h.x));
  vec3 color=mix(low,vec3(.58,.29,1.08),curl);
  return color*light*(opacity*ray+haze);
}

vec3 polarSky(vec3 d,float pixel){
  vec2 plane=d.xz/(1.+d.y);
  float scale=pixel/(1.+d.y);
  vec3 stars=starlight(plane,91.,scale,14.74);
  if(uLite<.5)stars+=starlight(plane,172.,scale,1.24)*.61;
  vec3 axis=normalize(vec3(.58,-.74,.34));
  float lat=dot(axis,d);
  vec2 lane=vec2(dot(d,vec3(.51,0.,-.86)),lat);
  float dust=fbm(lane*vec2(6.,11.)+3.6);
  float band=exp2(-37.*lat*lat);
  vec3 galaxy=mix(vec3(.12,.24,.48),vec3(.56,.37,.51),dust)*band*
    (.037+smoothstep(.18,.79,dust)*.4);
  galaxy*=1.-.78*exp2(-1750.*pow(abs(lat-.13*(dust-.47)),2.));
  vec3 lights=vec3(0.);
  if(d.y<.97){
    vec2 h=normalize(d.xz);
    lights=veil(h,d.y,1.4,.32,.8);
    if(uLite<.5)lights+=veil(h,d.y,22.8,.53,1.02)*.62;
    lights*=1.-smoothstep(.80,.97,d.y);
  }
  return stars*(.83+.46*band)+galaxy+lights*(.83+.13*sin(uTime*.097));
}

void main(){
  vec4 a=uInvVP*vec4(vP,1.,1.), b=uInvVP*vec4(vP,-1.,1.);
  vec3 d=normalize(a.xyz/a.w-b.xyz/b.w);
  float pixel=length(dFdy(d));
  if(uIndoor>.99){o=vec4(.02,.02,.025,1.);return;}
  float t=clamp(d.y,0.,1.);
  vec3 c=mix(uHor,uTop,pow(t,.58));
  if(d.y<0.)c=mix(uHor,uHor*.7,clamp(-d.y*3.,0.,1.));
  float s=clamp(dot(d,uSunDir),0.,1.);
  float day=1.-uNight;
  float clearSky=1.-smoothstep(.39,.98,uCloud);
  float warm=(1.-smoothstep(.01,.48,abs(uSunDir.y)))*clearSky;
  vec3 sunTint=uSunCol*mix(vec3(1.,1.07,1.24),vec3(1.16,.74,.51),warm);
  c=mix(c,uHor*1.04+vec3(.02),(1.-smoothstep(0.,.24,abs(d.y)))*.26*day);
  c+=sunTint*(smoothstep(.99978,.99991,s)*2.25+pow(s,517.)*.53+pow(s,59.)*.24+pow(s,6.)*.134);
  c+=vec3(.34,.096,.036)*pow(s,3.2)*warm*(1.-smoothstep(.04,.57,t))*day*uOpenSky;
  float dark=smoothstep(.65,1.,uNight)*uOpenSky;
  if(dark>.001 && d.y>.005){
    vec3 moon=normalize(uMoonDir);
    float m=clamp(dot(d,moon),0.,1.);
    float edge=length(d-moon)/.031;
    float disc=1.-smoothstep(.945,1.02,edge);
    float view=dark*smoothstep(.005,.17,d.y);
    if(clearSky>.005)c+=polarSky(d,pixel)*view*clearSky*(1.-disc);
    c+=vec3(.33,.52,.92)*view*(pow(m,38.)*.16+pow(m,540.)*.25);
    if(disc>0.){
      vec2 uv=(d-moon).xy+vec2(.51,-.77)*(d.z-moon.z);
      float sea=fbm(uv*78.+9.5);
      float shade=1.08-.21*smoothstep(.33,.71,sea)-.085*edge*edge;
      c=mix(c,vec3(.85,.931,1.)*shade,disc*view);
    }
  }
  if(d.y>-.02 && uCloud>.01){
    vec2 cp=d.xz/(d.y+.12)*1.3+vec2(uTime*.006,uTime*.0025);
    float shape=fbm(cp*1.4);
    float detail=fbm(cp*4.3+uTime*.001);
    float n=shape+.26*detail;
    if(uLite<.5)n+=.115*(fbm(cp*12.+uTime*.002)-.47);
    float thick=n+.674*uCloud;
    float cover=smoothstep(.903,1.098,thick);
    float facing=shape-vnoise(cp*1.4+uSunDir.xz*.21)*.53-.217;
    float silver=4.*cover*(1.-cover);
    float deep=smoothstep(.942,1.29,thick);
    float lit=.948+.57*facing-.39*deep+.035*t;
    vec3 cc=uCloudCol*lit*mix(vec3(.80,.889,1.03),vec3(1.),1.-deep*day);
    cc+=sunTint*(.085*pow(s,4.)+silver*(.06+.265*pow(s,8.)));
    if(day>.01 && uLite<.5){
      vec2 high=mat2(1.1,-.37,.37,1.1)*cp;
      float cirrus=smoothstep(.51,.78,fbm(high*vec2(.66,4.2)+vec2(2.,uTime*.003)));
      c=mix(c,uCloudCol,day*.19*cirrus*smoothstep(.08,.56,t));
    }
    c=mix(c,cc,cover*smoothstep(-.02,.15,d.y)*mix(.96,.83,uNight));
  }
  o=vec4(mix(c,vec3(.02,.02,.025),uIndoor),1.);
}
`;

const WATER_VS = `#version 300 es
precision highp float; layout(location=0) in vec3 aPos; uniform mat4 uVP; uniform vec3 uOff; uniform float uTime; uniform float uWave; uniform vec3 uCam; out vec3 vW;
void main(){ vec3 p = aPos+uOff; float t = uTime; float fade = 1.0 - smoothstep(120.0, 420.0, length(p.xz-uCam.xz));
  float w = sin(dot(p.xz,vec2(0.08,0.03))+t*1.2)*0.2 + sin(dot(p.xz,vec2(-0.05,0.09))+t*0.95)*0.18 + sin(dot(p.xz,vec2(0.13,0.11))+t*1.9)*0.07 + sin(dot(p.xz,vec2(-0.21,0.05))+t*2.6)*0.035;
  p.y += w*uWave*fade; vW=p; gl_Position=uVP*vec4(p,1.0); }`;
const WATER_FS = `#version 300 es
precision highp float; in vec3 vW; uniform vec3 uCam; uniform vec3 uSunDir; uniform vec3 uSunCol; uniform vec3 uSky; uniform vec3 uTop; uniform vec3 uFogCol; uniform vec2 uFog; uniform float uTime; uniform vec3 uDeep; uniform float uLevel;
uniform sampler2D uHMap; uniform vec4 uHInfo; uniform float uExpo; uniform float uWave;
uniform sampler2D uScene; uniform vec2 uScr; uniform float uRefr; uniform float uCloud; uniform vec3 uCloudCol; uniform vec4 uRip[12]; uniform int uNR; uniform float uRain;
out vec4 o;
${NOISE}
${FOG}
float th(vec2 p){ vec2 uv = (p - uHInfo.xy)/uHInfo.z; if(uv.x<0.0||uv.y<0.0||uv.x>1.0||uv.y>1.0) return -40.0; uv = uv*((uHInfo.w-1.0)/uHInfo.w) + 0.5/uHInfo.w; return texture(uHMap, uv).r; }
vec2 wgrad(vec2 p, float t){
  return vec2(0.08,0.03)*cos(dot(p,vec2(0.08,0.03))+t*1.2)*0.2 + vec2(-0.05,0.09)*cos(dot(p,vec2(-0.05,0.09))+t*0.95)*0.18
       + vec2(0.13,0.11)*cos(dot(p,vec2(0.13,0.11))+t*1.9)*0.07 + vec2(-0.21,0.05)*cos(dot(p,vec2(-0.21,0.05))+t*2.6)*0.035; }
float hn(vec2 p){ return vnoise(p)*0.6 + vnoise(p*2.3+7.0)*0.3 + vnoise(p*5.1-3.0)*0.1; }
vec2 ngrad(vec2 p){ const float e = 0.12; float a = hn(p); return vec2(hn(p+vec2(e,0.0))-a, hn(p+vec2(0.0,e))-a)/e; }
void main(){
  float t = uTime; vec2 p = vW.xz; float depth = uLevel - th(p);
  vec3 v = normalize(uCam - vW); float dist = length(uCam - vW); float under = step(uCam.y, uLevel);
  float det = 1.0 - smoothstep(25.0, 156.0, dist);
  vec2 g = wgrad(p, t)*uWave;
  g += ngrad(p*0.32 + vec2(t*0.05, t*0.032))*0.075*det*(0.55+uWave*0.45);
  g += ngrad(p*1.15 - vec2(t*0.09, -t*0.07))*0.03*det;
  g *= mix(0.3, 1.0, smoothstep(0.0, 3.5, depth));
  // v12.7：波紋：泳ぐ・水の中を歩く・飛び込むと輪が広がる。雨の日は雨粒の小さな輪が無数に
  float ripF = 0.0;
  for(int i=0;i<12;i++){ if(i>=uNR) break; vec4 R = uRip[i]; float age = t - R.z; if(age < 0.0 || age > 4.5) continue; vec2 dv = p - R.xy; float d = length(dv); float x = d - (0.25 + age*1.6); if(abs(x) > 1.4) continue;
    float e = exp(-x*x*3.2)*exp(-age*0.85)*R.w*smoothstep(0.0, 0.12, age); g += (dv/max(d, 0.01))*cos(x*8.5)*e*0.6; ripF += smoothstep(0.55, 0.95, cos(x*8.5))*e*smoothstep(0.6, 0.0, age)*0.6; }
  if(uRain > 0.02 && dist < 70.0){ vec2 q = p*0.85, ci = floor(q); float rk = uRain*(1.0 - smoothstep(30.0, 70.0, dist));
    for(int yy=-1;yy<=1;yy++) for(int xx=-1;xx<=1;xx++){ vec2 c = ci + vec2(float(xx), float(yy)); float h = hash12(c); vec2 cp = c + vec2(h, hash12(c + 7.3))*0.8 + 0.1; float tt = fract(t*0.85 + h*7.0); float d = length(q - cp); float x = d - tt*0.9;
      float e = exp(-x*x*90.0)*(1.0 - tt)*rk; g += ((q - cp)/max(d, 0.001))*cos(x*34.0)*e*0.45; } }
  vec3 n = normalize(vec3(-g.x, 1.0, -g.y)); if(under > 0.5) n = -n;
  float ndv = max(dot(n,v),0.0);
  float fr = 0.02 + 0.98*pow(1.0-ndv,5.0);
  float light = clamp(length(uSunCol)*0.42 + dot(uSky, vec3(0.33))*0.9, 0.05, 1.2);
  // 散乱光（浅いほど明るい青緑）
  vec3 scat = mix(vec3(.115,.54,.49), uDeep, smoothstep(.45, 11.0, depth)) * light;
  float sss = pow(clamp(dot(v, -normalize(uSunDir + n*0.5)), 0.0, 1.0), 3.0) * (0.25 + clamp((1.0-n.y)*6.0, 0.0, 1.0));
  scat += vec3(0.08,0.42,0.36)*length(uSunCol)*sss*0.28;
  // 反射（空と太陽）
  vec3 r = reflect(-v, n); float ry = clamp(r.y, 0.0, 1.0);
  vec3 sky = mix(uSky, uTop, pow(ry, 0.5));
  if(uCloud > 0.01 && r.y > 0.0 && under < 0.5){ // v12.7：雲が水面に映る（空と同じ雲の式を、反射した向きで求める）
    vec2 cp = r.xz/(r.y + 0.12)*1.3 + vec2(t*0.006, t*0.0025); float cn = fbm(cp*1.4) + fbm(cp*4.3)*0.25; float cov = smoothstep(.924-uCloud*.68, 1.106-uCloud*.68, cn);
    sky = mix(sky, uCloudCol*(0.78 + 0.3*fbm(cp*1.4 + uSunDir.xz*0.25)), cov*smoothstep(-0.02, 0.18, r.y)*0.85); }
  vec3 sunr = uSunCol*(pow(max(dot(r,uSunDir),0.0), 900.0)*14.0 + pow(max(dot(r,uSunDir),0.0), 80.0)*0.35);
  vec3 c = mix(scat, sky, fr*mix(.5,1.,det)) + sunr*(1.0-under)*mix(.46,1.,det);
  // 岸の泡
  float shore = smoothstep(2.4, 0.0, depth);
  float band = sin(depth*4.2 - t*1.5 + hn(p*0.25)*5.0);
  float ftex = smoothstep(0.3, 0.75, hn(p*1.6 + vec2(t*0.14, -t*0.09)));
  float lace = vnoise(p*6.5+g*8.+vec2(t*.21,-t*.26));
  float foam = smoothstep(.60,1.,band+(lace-.5)*.42)*shore*.78
             + (1.-smoothstep(.01,.46,depth))*(.3+.55*ftex+.26*lace);
  foam += smoothstep(0.58, 0.78, hn(p*0.18 + t*0.04))*max(uWave-1.25, 0.0)*0.8*det;
  foam = clamp(foam*(0.45 + ftex*0.75) + ripF, 0.0, 1.0) * smoothstep(-0.3, 0.08, depth);
  c = mix(c, vec3(0.93,0.96,0.98)*light*1.1, foam);
  vec3 col = aces(c*c*uExpo*1.15); col = sqrt(col);
  float f = max(fogAmount(vW, uCam, uFog),smoothstep(125.,650.,dist)*.76);
  col = mix(col, fogColor(uFogCol, v, uSunDir, uSunCol), f);
  float path = max(depth, 0.0)/max(abs(v.y), 0.12);
  float alpha = clamp(1.0 - exp(-path*0.22) + fr*0.55 + foam, 0.0, 1.0);
  if(under > 0.5) alpha = 0.85;
  if(uRefr > 0.5 && under < 0.5){ // v12.7：屈折：水の下の景色を波でゆがめて透かし、深いほど青緑に沈める
    vec2 suv = gl_FragCoord.xy*uScr; vec2 off = n.xz*0.055*clamp(depth*0.35, 0.0, 1.0)*(1.0 - smoothstep(25.0, 140.0, dist));
    vec3 bg = texture(uScene, clamp(suv + off, vec2(0.002), vec2(0.998))).rgb * mix(vec3(1.0), vec3(0.6, 0.84, 0.86), clamp(depth*0.28, 0.0, 1.0));
    o = vec4(mix(bg, col, mix(alpha, 1.0, f)), 1.0); return; }
  o = vec4(col, mix(alpha, 1.0, f));
}`;

const PT_VS = `#version 300 es
precision highp float; layout(location=0) in vec3 aPos; layout(location=1) in vec4 aCol; layout(location=2) in float aSize; uniform mat4 uVP; uniform float uScale; out vec4 vC;
void main(){ vec4 p = uVP*vec4(aPos,1.0); gl_Position=p; gl_PointSize = clamp(aSize*uScale/max(p.w,0.1),1.0,160.0); vC=aCol; }`;
const PT_FS = `#version 300 es
precision highp float; in vec4 vC; out vec4 o; void main(){ vec2 q=gl_PointCoord*2.0-1.0; float d=dot(q,q); if(d>1.0) discard; o=vec4(vC.rgb, vC.a*(1.0-d)); }`;

const PR_VS = `#version 300 es
precision highp float; layout(location=0) in vec2 aC; layout(location=1) in vec3 aS;
uniform mat4 uVP; uniform vec3 uCam; uniform float uTime; uniform vec4 uP; uniform vec3 uRight; uniform vec2 uWindXZ; out float vA;
void main(){
  float R = uP.x, span = R*1.4;
  vec3 p; p.x = uCam.x - R + mod(aS.x*2.0*R - (uCam.x - R), 2.0*R); p.z = uCam.z - R + mod(aS.z*2.0*R - (uCam.z - R), 2.0*R);
  float fy = fract(aS.y - uTime*uP.y/span + aS.x*7.0); p.y = uCam.y - span*0.45 + fy*span;
  p.xz += uWindXZ*fy*1.5;
  if(uP.y < 5.0) p.xz += vec2(sin(uTime*1.3+aS.x*40.0), cos(uTime*1.1+aS.z*40.0))*0.5;
  vec3 up = normalize(vec3(-uWindXZ.x*0.12, 1.0, -uWindXZ.y*0.12));
  vec3 w = p + uRight*aC.x*uP.z + up*aC.y*uP.w;
  vA = (1.0 - smoothstep(R*0.55, R, length(p.xz-uCam.xz))) * smoothstep(0.0,0.08,fy) * (1.0-smoothstep(0.92,1.0,fy));
  gl_Position = uVP*vec4(w,1.0);
}`;
const PR_FS = `#version 300 es
precision highp float; in float vA; uniform vec4 uCol; out vec4 o; void main(){ o = vec4(uCol.rgb, uCol.a*vA); }`;

function compile(gl, vs, fs, defs = '') {
  const mk = (type, src) => {
    const s = gl.createShader(type); src = src.replace('#version 300 es', '#version 300 es\n' + defs);
    gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) + '\n' + defs);
    return s;
  };
  const p = gl.createProgram(); gl.attachShader(p, mk(gl.VERTEX_SHADER, vs)); gl.attachShader(p, mk(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
  const u = {}; const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
  for (let k = 0; k < n; k++) { const info = gl.getActiveUniform(p, k); const name = info.name.replace('[0]', ''); u[name] = gl.getUniformLocation(p, info.name); }
  return { p, u };
}

export class Renderer {
  constructor(canvas, opts = {}) {
    this.canvas = canvas;
    const gl = canvas.getContext('webgl2', { antialias: opts.aa ?? true, powerPreference: 'high-performance', alpha: false });
    if (!gl) throw new Error('WebGL2 未対応の端末です');
    this.maxPixels = opts.maxPixels || Infinity;
    this.maxSide = Math.min(gl.getParameter(gl.MAX_TEXTURE_SIZE),gl.getParameter(gl.MAX_RENDERBUFFER_SIZE));
    this.aniso = opts.aniso || 4;
    if (opts.post) {
      try { this.post = new Resolve(gl, compile, SKY_VS, opts.ultra); }
      catch (e) { console.warn('resolve disabled', e); }
    }
    this.gl = gl; this.pixelRatio = opts.pixelRatio || Math.min(window.devicePixelRatio || 1, 1.5);
    try { this.depthBits = gl.getParameter(gl.DEPTH_BITS); this.depthLow = this.depthBits > 0 && this.depthBits < 24; } catch { this.depthLow = false; } // 奥行きバッファが16bitの端末
    this.progBase = compile(gl, VS, FS, '');
    if (opts.minimal) { // アイコン撮影用：必要なシェーダーだけ
      this.progInst = this.progSkin = this.progTerr = this.progGrass = this.progBase; this.progSky = compile(gl, SKY_VS, SKY_FS);
      this.shBase = this.shInst = this.shSkin = this.progBase; this.progWater = this.progPt = this.progPr = null;
    } else {
    this.progInst = compile(gl, VS, FS, '#define INST\n');
    this.progSkin = compile(gl, VS, FS, '#define SKIN\n');
    this.progTerr = compile(gl, VS, FS, '#define TERRAIN\n');
    this.progGrass = compile(gl, VS, FS, '#define INST\n#define GRASS\n');
    this.shBase = compile(gl, VS, FS_SHADOW, '#define SHADOWPASS\n');
    this.shInst = compile(gl, VS, FS_SHADOW, '#define SHADOWPASS\n#define INST\n');
    this.shSkin = compile(gl, VS, FS_SHADOW, '#define SHADOWPASS\n#define SKIN\n');
    this.progSky = compile(gl, SKY_VS, SKY_FS);
    this.progWater = compile(gl, WATER_VS, WATER_FS);
    this.progPt = compile(gl, PT_VS, PT_FS);
    this.progPr = compile(gl, PR_VS, PR_FS);
    }
    this.vp = m4(); this.view = m4(); this.proj = m4(); this.invVP = m4(); this.planes = new Float32Array(24);
    this.shVP = m4(); this.shView = m4(); this.shProj = m4(); this.savedVP = m4(); this.savedPlanes = new Float32Array(24);
    this.cam = [0, 0, 0]; this.env = null; this.ident = m4(); this.transparent = []; this.stats = { calls: 0, sh: 0 }; this.inShadow = false; this.wet = 0;
    // sky quad
    this.skyVao = gl.createVertexArray(); gl.bindVertexArray(this.skyVao);
    const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    this.water = this._waterGrid(opts.ultra ? 206 : opts.post ? 154 : 110, 2400);
    // particles
    this.ptMax = 4000; this.ptData = new Float32Array(this.ptMax * 8); this.ptVao = gl.createVertexArray(); gl.bindVertexArray(this.ptVao);
    this.ptBuf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, this.ptBuf); gl.bufferData(gl.ARRAY_BUFFER, this.ptData.byteLength, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 32, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 32, 12);
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 1, gl.FLOAT, false, 32, 28);
    // precipitation
    this.prN = 2600; this.prVao = gl.createVertexArray(); gl.bindVertexArray(this.prVao);
    const qb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, qb); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-0.5, 0, 0.5, 0, 0.5, 1, -0.5, 0, 0.5, 1, -0.5, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    const seeds = new Float32Array(this.prN * 3); for (let i = 0; i < seeds.length; i++) seeds[i] = Math.random();
    const sb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, sb); gl.bufferData(gl.ARRAY_BUFFER, seeds, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 0, 0); gl.vertexAttribDivisor(1, 1);
    gl.bindVertexArray(null);
    // heightmap（水用）
    this.hTex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, this.hTex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, 1, 1, 0, gl.RED, gl.FLOAT, new Float32Array([-40]));
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    this.hInfo = [-1000, -1000, 2000, 0];
    this.hideTex=gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D,this.hideTex);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA8,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array([128,128,255,128]));
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
    this.hasHide=false;
    if(!opts.minimal && typeof fetch==='function'){
      fetch(new URL('../../assets/dermis.rgba',import.meta.url)).then(r=>r.ok?r.arrayBuffer():null).then(buf=>{
        if(buf?.byteLength===512*512*4)this.hideBytes=new Uint8Array(buf);
      }).catch(()=>{}); // The analytic scale shader also works without the texture.
    }
    this.initShadow(Math.min(this.maxSide, opts.shadow || 0));
    if (opts.shadow > 2048 && !this.shSize) {
      gl.deleteFramebuffer(this.shFbo); gl.deleteTexture(this.shTex); this.initShadow(2048);
    }
    this.texOn = 0; if (!opts.minimal && opts.terrTex !== 0) { try { this.initTerrainTex(opts.terrTex || 512); } catch (e) {
      gl.bindFramebuffer(gl.FRAMEBUFFER,null);
      gl.deleteTexture(this.tA); gl.deleteTexture(this.tN);
      this.texOn = 0;
      if (opts.terrTex > 512) { try { this.initTerrainTex(512); } catch { gl.bindFramebuffer(gl.FRAMEBUFFER,null); } }
      console.warn('terrain tex', e);
    } }
    this.refrOn = !!opts.refr; this.folOn = 0; if (!opts.minimal) { try { this.initFoliage(opts.folTex || 256); } catch (e) { gl.bindFramebuffer(gl.FRAMEBUFFER,null); console.warn('foliage tex', e); this.folOn = 0; } }
    gl.enable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE);
    this.resize();
  }
  initShadow(size) {
    const gl = this.gl; this.shSize = size; const s = Math.max(size, 1);
    this.shTex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, this.shTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, s, s, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
    if (size) { this.shFbo = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, this.shFbo); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, this.shTex, 0); gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE);
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) { this.shSize = 0; } gl.bindFramebuffer(gl.FRAMEBUFFER, null); }
    this.shOn = false;
  }
  // v12.6：地面のテクスチャを GPU で描いて、テクスチャ配列（9種類）に入れる
  initTerrainTex(S) {
    const gl = this.gl, NL = 9, lv = Math.floor(Math.log2(S)) + 1;
    const mk = () => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D_ARRAY, t); gl.texStorage3D(gl.TEXTURE_2D_ARRAY, lv, gl.RGBA8, S, S, NL);
      gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.REPEAT); gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.REPEAT); return t; };
    this.tA = mk(); this.tN = mk();
    const P=compile(gl,GEN_VS,GEN_FS), N=compile(gl,GEN_VS,NORMAL_FS);
    const fb=gl.createFramebuffer(), tmp=gl.createTexture();
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D,tmp);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA8,S,S,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.NEAREST);
    try {
      gl.bindFramebuffer(gl.FRAMEBUFFER,fb); gl.viewport(0,0,S,S);
      gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.bindVertexArray(this.skyVao);
      for (const program of [P,N]) {
        gl.useProgram(program.p); gl.uniform1f(program.u.uSz,S);
      }
      gl.uniform1i(N.u.uHeights,0);
      for(let L=0;L<NL;L++){
        gl.bindTexture(gl.TEXTURE_2D,null);
        gl.framebufferTextureLayer(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,this.tA,0,L);
        gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT1,gl.TEXTURE_2D,tmp,0);
        gl.drawBuffers([gl.COLOR_ATTACHMENT0,gl.COLOR_ATTACHMENT1]);
        if(!L && gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE) throw Error('terrain color');
        gl.useProgram(P.p); gl.uniform1i(P.u.uL,L); gl.drawArrays(gl.TRIANGLES,0,3);
        gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT1,gl.TEXTURE_2D,null,0);
        gl.framebufferTextureLayer(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,this.tN,0,L);
        gl.drawBuffers([gl.COLOR_ATTACHMENT0]);
        if(!L && gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE) throw Error('terrain normals');
        gl.bindTexture(gl.TEXTURE_2D,tmp);
        gl.useProgram(N.p); gl.uniform1i(N.u.uL,L); gl.drawArrays(gl.TRIANGLES,0,3);
      }
    } finally {
      gl.bindFramebuffer(gl.FRAMEBUFFER,null); gl.deleteFramebuffer(fb); gl.deleteTexture(tmp);
      gl.deleteProgram(P.p); gl.deleteProgram(N.p); gl.bindVertexArray(null); gl.enable(gl.DEPTH_TEST);
    }
    const an = gl.getExtension('EXT_texture_filter_anisotropic');
    for (const t of [this.tA, this.tN]) { gl.bindTexture(gl.TEXTURE_2D_ARRAY, t); gl.generateMipmap(gl.TEXTURE_2D_ARRAY); if (an) gl.texParameterf(gl.TEXTURE_2D_ARRAY, an.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(this.aniso, gl.getParameter(an.MAX_TEXTURE_MAX_ANISOTROPY_EXT))); }
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, null); this.texOn = 1; this.texSize = S;
  }
  // v12.7：葉の束の画像（6種類）を GPU で描く
  initFoliage(S) {
    const gl = this.gl, NL = 6, lv = Math.floor(Math.log2(S)) + 1; const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D_ARRAY, t); gl.texStorage3D(gl.TEXTURE_2D_ARRAY, lv, gl.RGBA8, S, S, NL);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const P = compile(gl, GEN_VS, FOL_FS), fb = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.useProgram(P.p); gl.uniform1f(P.u.uSz, S); gl.viewport(0, 0, S, S);
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.bindVertexArray(this.skyVao); gl.drawBuffers([gl.COLOR_ATTACHMENT0]);
    for (let L = 0; L < NL; L++) { gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, t, 0, L); if (L === 0 && gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error('fbo'); gl.uniform1i(P.u.uL, L); gl.drawArrays(gl.TRIANGLES, 0, 3); }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.deleteFramebuffer(fb); gl.deleteProgram(P.p); gl.bindVertexArray(null); gl.enable(gl.DEPTH_TEST);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, t); gl.generateMipmap(gl.TEXTURE_2D_ARRAY); gl.bindTexture(gl.TEXTURE_2D_ARRAY, null);
    this.folTex = t; this.folSz = S; this.folOn = 1;
  }
  setHeightmap(data, w, h, minX, minZ, size) {
    const gl = this.gl; gl.bindTexture(gl.TEXTURE_2D, this.hTex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, w, h, 0, gl.RED, gl.FLOAT, data); this.hInfo = [minX, minZ, size, w];
  }
  resize() {
    const cw = Math.max(1,this.canvas.clientWidth), ch = Math.max(1,this.canvas.clientHeight);
    this.ratioLimit = Math.min(this.maxSide / Math.max(cw,ch), Math.sqrt(this.maxPixels/(cw*ch)));
    const ratio = Math.min(this.pixelRatio,this.ratioLimit);
    const w = Math.max(1, Math.floor(cw*ratio)), h = Math.max(1, Math.floor(ch*ratio));
    if (this.canvas.width !== w || this.canvas.height !== h) { this.canvas.width = w; this.canvas.height = h; }
    this.gl.viewport(0, 0, w, h); this.aspect = w / Math.max(h, 1);
  }
  _waterGrid(n, size) {
    const gl = this.gl, p = [], idx = [];
    for (let z = 0; z <= n; z++) for (let x = 0; x <= n; x++) {
      const fx = x / n * 2 - 1, fz = z / n * 2 - 1;
      const sx = Math.sign(fx) * Math.pow(Math.abs(fx), 2.0), sz = Math.sign(fz) * Math.pow(Math.abs(fz), 2.0);
      p.push(sx * size, 0, sz * size);
    }
    for (let z = 0; z < n; z++) for (let x = 0; x < n; x++) { const a = z * (n + 1) + x; idx.push(a, a + n + 1, a + 1, a + 1, a + n + 1, a + n + 2); }
    const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
    const pb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, pb); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(p), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    const ib = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(idx), gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    return { vao, n: idx.length };
  }
  mesh(geo) {
    const gl = this.gl; gl.bindVertexArray(null); const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
    const bufs = []; const buf = (data, loc, size, type = gl.FLOAT) => { const b = gl.createBuffer(); bufs.push(b); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, size, type, false, 0, 0); return b; };
    buf(new Float32Array(geo.p), 0, 3); buf(new Float32Array(geo.n), 1, 3); buf(new Float32Array(geo.c), 2, 4); buf(new Float32Array(geo.b), 3, 1);
    if(geo.blend)buf(geo.blend,5,4);
    if (geo.fq && geo.fq.length === geo.p.length / 3 * 2) buf(new Float32Array(geo.fq), 4, 2); // v10：羽の座標（骨つきメッシュでは使われていない場所4番を使う）
    if (geo.uv && geo.uv.length === geo.p.length) buf(new Float32Array(geo.uv), 8, 3); // v12.7：葉の板の画像の座標と番号
    const big = geo.p.length / 3 > 65535; const ib = gl.createBuffer(); bufs.push(ib); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, big ? new Uint32Array(geo.i) : new Uint16Array(geo.i), gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    const bd = geo.bounds();
    return { vao, rest:geo.rest, n: geo.i.length, it: big ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT, b: bd, bufs };
  }
  disposeMesh(m) { if (m && m.vao) { this.gl.deleteVertexArray(m.vao); for (const b of m.bufs || []) this.gl.deleteBuffer(b); m.vao = null; m.bufs = []; } }
  inst(geo, max) {
    const gl = this.gl; gl.bindVertexArray(null);
    if (!geo._gpu) {
      const mk = (d) => { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, d, gl.STATIC_DRAW); return b; };
      const big = geo.p.length / 3 > 65535; const ib = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, big ? new Uint32Array(geo.i) : new Uint16Array(geo.i), gl.STATIC_DRAW);
      geo._gpu = { p: mk(new Float32Array(geo.p)), n: mk(new Float32Array(geo.n)), c: mk(new Float32Array(geo.c)), uv: geo.uv && geo.uv.length === geo.p.length ? mk(new Float32Array(geo.uv)) : null, ib, n_: geo.i.length, it: big ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT };
    }
    const G = geo._gpu, vao = gl.createVertexArray(); gl.bindVertexArray(vao);
    const at = (b, loc, size) => { gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0); };
    at(G.p, 0, 3); at(G.n, 1, 3); at(G.c, 2, 4); gl.disableVertexAttribArray(3); gl.vertexAttrib1f(3, 0); if (G.uv) at(G.uv, 8, 3);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, G.ib);
    const data = new Float32Array(max * 16), ibuf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, ibuf); gl.bufferData(gl.ARRAY_BUFFER, data.byteLength, gl.DYNAMIC_DRAW);
    for (let k = 0; k < 4; k++) { gl.enableVertexAttribArray(4 + k); gl.vertexAttribPointer(4 + k, 4, gl.FLOAT, false, 64, k * 16); gl.vertexAttribDivisor(4 + k, 1); }
    gl.bindVertexArray(null);
    return { vao, mesh: { n: G.n_, it: G.it }, data, ibuf, count: 0, max, dirty: true, cx: 0, cy: 0, cz: 0, r: 1e9 };
  }
  instResize(I, max) {
    const gl = this.gl; gl.bindVertexArray(null); const nd = new Float32Array(max * 16); nd.set(I.data.subarray(0, Math.min(I.data.length, nd.length))); I.data = nd; I.max = max;
    gl.bindBuffer(gl.ARRAY_BUFFER, I.ibuf); gl.bufferData(gl.ARRAY_BUFFER, nd.byteLength, gl.DYNAMIC_DRAW); I.dirty = true;
  }
  instUpload(I) { const gl = this.gl; gl.bindVertexArray(null); gl.bindBuffer(gl.ARRAY_BUFFER, I.ibuf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, I.data, 0, I.count * 16); I.dirty = false; }
  instUpdateOne(I, k) { const gl = this.gl; gl.bindVertexArray(null); gl.bindBuffer(gl.ARRAY_BUFFER, I.ibuf); gl.bufferSubData(gl.ARRAY_BUFFER, k * 64, I.data, k * 16, 16); }

  setCamera(ex, ey, ez, tx, ty, tz, fov, near = 0.15, far = 2500) {
    m4Perspective(this.proj, fov, this.aspect, near, far); m4LookAt(this.view, ex, ey, ez, tx, ty, tz);
    m4Mul(this.vp, this.proj, this.view); m4Invert(this.invVP, this.vp); frustumFromVP(this.vp, this.planes); this.cam = [ex, ey, ez];
  }
  visible(x, y, z, r) { return sphereInFrustum(this.planes, x, y, z, r); }
  project(x, y, z) {
    const m = this.vp; const cx = m[0] * x + m[4] * y + m[8] * z + m[12], cy = m[1] * x + m[5] * y + m[9] * z + m[13], cw = m[3] * x + m[7] * y + m[11] * z + m[15];
    if (cw <= 0.1) return null; return [(cx / cw * 0.5 + 0.5) * this.canvas.clientWidth, (1 - (cy / cw * 0.5 + 0.5)) * this.canvas.clientHeight, cw];
  }
  // ---------- 影 ----------
  beginShadow(cx, cy, cz, sd, ext) {
    if (!this.shSize) { this.shOn = false; return false; }
    const gl = this.gl, D = 400;
    m4LookAt(this.shView, cx + sd[0] * D, cy + sd[1] * D, cz + sd[2] * D, cx, cy, cz);
    const v = this.shView, texel = ext * 2 / this.shSize;
    const rx = v[0] * cx + v[4] * cy + v[8] * cz, uy = v[1] * cx + v[5] * cy + v[9] * cz;
    const dx = Math.floor(rx / texel) * texel - rx, dy = Math.floor(uy / texel) * texel - uy;
    const ncx = cx + v[0] * dx + v[1] * dy, ncy = cy + v[4] * dx + v[5] * dy, ncz = cz + v[8] * dx + v[9] * dy;
    m4LookAt(this.shView, ncx + sd[0] * D, ncy + sd[1] * D, ncz + sd[2] * D, ncx, ncy, ncz);
    m4Ortho(this.shProj, -ext, ext, -ext, ext, 1, D * 2.2); m4Mul(this.shVP, this.shProj, this.shView);
    this.savedVP.set(this.vp); this.savedPlanes.set(this.planes); this.vp.set(this.shVP); frustumFromVP(this.vp, this.planes);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shFbo); gl.viewport(0, 0, this.shSize, this.shSize); gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.22, 3.0); gl.disable(gl.BLEND); gl.depthMask(true);
    if (this.folTex) { gl.activeTexture(gl.TEXTURE5); gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.folTex); gl.activeTexture(gl.TEXTURE0); }
    for (const P of [this.shBase, this.shInst, this.shSkin, this.shGLB]) { if (!P) continue; gl.useProgram(P.p); gl.uniformMatrix4fv(P.u.uVP, false, this.shVP); gl.uniform1f(P.u.uTime, this.time || 0); gl.uniform1f(P.u.uWind, 1); if (P.u.uFA) gl.uniform1i(P.u.uFA, 5); }
    this.curProg = null; this.inShadow = true; this.stats.sh = 0; return true;
  }
  endShadow() {
    const gl = this.gl; if (!this.inShadow) return; this.inShadow = false; gl.disable(gl.POLYGON_OFFSET_FILL);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); this.vp.set(this.savedVP); this.planes.set(this.savedPlanes); this.resize(); this.shOn = true; this.curProg = null;
  }
  _setCommon(P) {
    const gl = this.gl, e = this.env, u = P.u;
    gl.useProgram(P.p);
    if (u.uMist) gl.uniform1f(u.uMist, e.mist || 0);
    if (u.uClipY) gl.uniform1f(u.uClipY, -1e9);
    if (u.uMatOn) gl.uniform1f(u.uMatOn, e.mat == null ? 1 : e.mat);
    gl.uniformMatrix4fv(u.uVP, false, this.vp); gl.uniform3fv(u.uSunDir, e.sunDir); gl.uniform3fv(u.uSunCol, e.sunCol);
    gl.uniform3fv(u.uSky, e.sky); gl.uniform3fv(u.uGnd, e.gnd); gl.uniform3fv(u.uFogCol, e.fogCol); gl.uniform2f(u.uFog, e.fogNear, e.fogFar);
    gl.uniform3fv(u.uCam, this.cam); gl.uniform1f(u.uTime, e.time); gl.uniform1f(u.uWind, e.wind ?? 1.0); gl.uniform1f(u.uExpo, e.expo ?? 1); gl.uniform1f(u.uWet, e.wet || 0);
    gl.uniform1f(u.uGrassR, e.grassR || 40); if (u.uHMap) { gl.uniform1i(u.uHMap, 2); gl.uniform4fv(u.uHInfo, this.hInfo || [0, 0, 1, 2]); } gl.uniform1f(u.uSpec, 0); gl.uniform4f(u.uPat, 0, 1, 0, 0);
    gl.uniformMatrix4fv(u.uShadowVP, false, this.shVP); gl.uniform2f(u.uShOn, this.shOn && !e.indoor ? 1 : 0, 1 / Math.max(this.shSize, 1));
    gl.uniform1i(u.uShadow, 1);
    if (u.uTA) { gl.uniform1i(u.uTA, 3); gl.uniform1i(u.uTN, 4); gl.uniform1f(u.uTexOn, this.texOn ? 1 : 0); }
    if(u.uHide){gl.uniform1i(u.uHide,11); gl.uniform1f(u.uHasHide,this.hasHide?1:0);}
    if (u.uFA) { gl.uniform1i(u.uFA, 5); gl.uniform1f(u.uFolSz, this.folSz || 256); }
    const L = e.lights || []; const n = Math.min(L.length, 8); gl.uniform1i(u.uNL, n);
    if (n) { const lp = new Float32Array(32), lc = new Float32Array(24); for (let k = 0; k < n; k++) { lp.set([L[k].x, L[k].y, L[k].z, L[k].r], k * 4); lc.set(L[k].c, k * 3); } gl.uniform4fv(u.uLP, lp); gl.uniform3fv(u.uLC, lc); }
  }
  begin(env) {
    const gl = this.gl; this.env = env; this.time = env.time; this.stats.calls = 0; this.transparent.length = 0;
    if (this.post) {
      try { this.post.bind(this.canvas.width,this.canvas.height); }
      catch(e) { this.post.dispose(); this.post = null; console.warn('resolve disabled',e); }
    } else gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.clearColor(env.fogCol[0], env.fogCol[1], env.fogCol[2], 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.disable(gl.BLEND); gl.depthMask(true);
    gl.activeTexture(gl.TEXTURE11);gl.bindTexture(gl.TEXTURE_2D,this.hideTex);
    if(this.hideBytes){
      gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA8,512,512,0,gl.RGBA,gl.UNSIGNED_BYTE,this.hideBytes);
      gl.generateMipmap(gl.TEXTURE_2D);this.hideBytes=null;this.hasHide=true;
    }
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.shTex); gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, this.hTex);
    if (this.texOn) { gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.tA); gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.tN); } if (this.folTex) { gl.activeTexture(gl.TEXTURE5); gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.folTex); } gl.activeTexture(gl.TEXTURE0);
    const S = this.progSky; gl.useProgram(S.p); gl.depthMask(false);
    gl.uniformMatrix4fv(S.u.uInvVP, false, this.invVP); gl.uniform3fv(S.u.uTop, env.skyTop); gl.uniform3fv(S.u.uHor, env.skyHor);
    gl.uniform3fv(S.u.uSunDir, env.sunVis || env.sunDir); gl.uniform3fv(S.u.uSunCol, env.sunDiscCol || env.sunCol); gl.uniform1f(S.u.uNight, env.night || 0);
    gl.uniform1f(S.u.uOpenSky, env.openSky ?? 0); gl.uniform1f(S.u.uLite, env.skyLite ? 1 : 0);
    gl.uniform3fv(S.u.uMoonDir, env.moonDir || [0, 1, 0]); gl.uniform1f(S.u.uIndoor, env.indoor || 0); gl.uniform1f(S.u.uTime, env.time); gl.uniform1f(S.u.uCloud, env.cloud ?? 0.4); gl.uniform3fv(S.u.uCloudCol, env.cloudCol || [0.9, 0.92, 0.95]);
    gl.bindVertexArray(this.skyVao); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.depthMask(true);
    for (const P of [this.progBase, this.progInst, this.progSkin, this.progTerr, this.progGrass, this.progGLB]) if (P) this._setCommon(P);
    this.curProg = null;
  }
  _use(P) { if (this.curProg !== P) { this.gl.useProgram(P.p); this.curProg = P; } }
  _opts(P, o) {
    const gl = this.gl, t = o && o.tint || [1, 1, 1], a = o && o.alpha != null ? o.alpha : 1;
    gl.uniform4f(P.u.uTint, t[0], t[1], t[2], a); const e = o && o.emit || [0, 0, 0]; gl.uniform3f(P.u.uEmit, e[0], e[1], e[2]);
    gl.uniform1f(P.u.uSpec, o && o.spec || 0);
    if (P.u.uPat) { const pt = o && o.pat; if (pt) { gl.uniform4f(P.u.uPat, pt[0], pt[1], pt[2], 0); gl.uniform3fv(P.u.uPatCol, pt[3]); } else gl.uniform4f(P.u.uPat, 0, 1, 0, 0); }
    if (P.u.uClipY) gl.uniform1f(P.u.uClipY, o && o.clipY != null ? o.clipY : -1e9);
    if(P.u.uDamp)gl.uniform1f(P.u.uDamp,o?.damp||0);
    if (P.u.uSkin) { const k = o && o.skin; if (k && this.skinDetail) gl.uniform4f(P.u.uSkin, k[0], k[1], k[2], k[3]); else gl.uniform4f(P.u.uSkin, 0, 0, 0, 0); }
  }
  draw(mesh, model, o) {
    if (this.inShadow) { if (o && (o.alpha != null && o.alpha < 1 || o.noShadow || o.clipY != null)) return; const P = this.shBase; this._use(P); this.gl.uniformMatrix4fv(P.u.uModel, false, model || this.ident); this.gl.bindVertexArray(mesh.vao); this.gl.drawElements(this.gl.TRIANGLES, mesh.n, mesh.it, 0); this.stats.sh++; return; }
    if (o && o.alpha != null && o.alpha < 1 && !o._t) { this.transparent.push({ k: 0, mesh, model: new Float32Array(model || this.ident), o: { ...o, _t: 1 } }); return; }
    const gl = this.gl, P = this.progBase; this._use(P); gl.uniformMatrix4fv(P.u.uModel, false, model || this.ident); this._opts(P, o);
    gl.bindVertexArray(mesh.vao); gl.drawElements(gl.TRIANGLES, mesh.n, mesh.it, 0); this.stats.calls++;
  }
  drawTerrain(mesh) {
    const gl = this.gl;
    if (this.inShadow) { const P = this.shBase; this._use(P); gl.uniformMatrix4fv(P.u.uModel, false, this.ident); gl.bindVertexArray(mesh.vao); gl.drawElements(gl.TRIANGLES, mesh.n, mesh.it, 0); this.stats.sh++; return; }
    const P = this.progTerr; this._use(P); gl.uniformMatrix4fv(P.u.uModel, false, this.ident); this._opts(P, null);
    gl.bindVertexArray(mesh.vao); gl.drawElements(gl.TRIANGLES, mesh.n, mesh.it, 0); this.stats.calls++;
  }
  drawInst(I, o) {
    if (!I.count) return; if (I.dirty) this.instUpload(I);
    const gl = this.gl;
    if (this.inShadow) { const P = this.shInst; this._use(P); gl.uniformMatrix4fv(P.u.uModel, false, this.ident); gl.uniform1f(P.u.uWind, o && o.wind != null ? o.wind : 1); gl.bindVertexArray(I.vao); gl.drawElementsInstanced(gl.TRIANGLES, I.mesh.n, I.mesh.it, 0, I.count); this.stats.sh++; return; }
    const P = o && o.grass ? this.progGrass : this.progInst; this._use(P); gl.uniformMatrix4fv(P.u.uModel, false, this.ident); this._opts(P, o);
    if (P.u.uNP) { const n = this.nPush || 0; gl.uniform1i(P.u.uNP, n); if (n) gl.uniform4fv(P.u.uPush, this.push); }
    gl.uniform1f(P.u.uWind, (o && o.wind != null ? o.wind : 1) * (this.env.wind ?? 1));
    gl.bindVertexArray(I.vao); gl.drawElementsInstanced(gl.TRIANGLES, I.mesh.n, I.mesh.it, 0, I.count); this.stats.calls++;
  }
  drawSkinned(mesh, model, bones, o) {
    const gl = this.gl;
    const jg = o && o.jig; if (this.inShadow) { if (o && (o.alpha != null && o.alpha < 1 || o.clipY != null)) return; const P = this.shSkin; this._use(P); gl.uniformMatrix4fv(P.u.uModel, false, model); gl.uniformMatrix4fv(P.u.uBones, false, bones); if(P.u.uRest) gl.uniform4fv(P.u.uRest,mesh.rest||(this.emptyRest??=new Float32Array(112))); if (P.u.uJig) { if (jg) gl.uniform4fv(P.u.uJig, jg); else gl.uniform4f(P.u.uJig, 0, 0, 0, 0); } gl.bindVertexArray(mesh.vao); gl.drawElements(gl.TRIANGLES, mesh.n, mesh.it, 0); this.stats.sh++; return; }
    if (o && o.alpha != null && o.alpha < 1 && !o._t) { this.transparent.push({ k: 1, mesh, model: new Float32Array(model), bones: new Float32Array(bones), o: { ...o, _t: 1 } }); return; }
    const P = this.progSkin; this._use(P); gl.uniformMatrix4fv(P.u.uModel, false, model); gl.uniformMatrix4fv(P.u.uBones, false, bones); if(P.u.uRest) gl.uniform4fv(P.u.uRest,mesh.rest||(this.emptyRest??=new Float32Array(112))); this._opts(P, o); if (P.u.uJig) { if (jg) gl.uniform4fv(P.u.uJig, jg); else gl.uniform4f(P.u.uJig, 0, 0, 0, 0); } if (P.u.uFlut) gl.uniform1f(P.u.uFlut, (o && o.flut) || 0);
    gl.bindVertexArray(mesh.vao); gl.drawElements(gl.TRIANGLES, mesh.n, mesh.it, 0); this.stats.calls++;
  }
  // v12.7：読み込んだモデル（.glb）のメッシュ（位置・法線・骨の番号・骨の重み・画像の座標）
  glbMesh(pos, nrm, uv, joints, weights, idx) {
    const gl = this.gl; if (!this.progGLB) { this.progGLB = compile(gl, VS, FS, '#define GLB\n'); this.shGLB = compile(gl, VS, FS_SHADOW, '#define SHADOWPASS\n#define GLB\n'); if (this.env) this._setCommon(this.progGLB); this.curProg = null; }
    gl.bindVertexArray(null); const vao = gl.createVertexArray(); gl.bindVertexArray(vao); const bufs = [];
    const buf = (data, loc, size) => { const b = gl.createBuffer(); bufs.push(b); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0); };
    buf(pos, 0, 3); buf(nrm, 1, 3); if (uv) buf(uv, 11, 2); if (joints && weights) { buf(joints, 9, 4); buf(weights, 10, 4); }
    const big = pos.length / 3 > 65535; const ib = gl.createBuffer(); bufs.push(ib); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, big ? Uint32Array.from(idx) : Uint16Array.from(idx), gl.STATIC_DRAW);
    gl.bindVertexArray(null); return { vao, it: big ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT, bufs };
  }
  drawGLB(prim, model, joints, nJ, mdl, o) {
    const gl = this.gl, sh = this.inShadow, P = sh ? this.shGLB : this.progGLB; if (!P) return; if (sh && o && (o.alpha != null && o.alpha < 1)) return;
    this._use(P); gl.uniformMatrix4fv(P.u.uModel, false, model);
    if (prim.skinned && joints) { const H = Math.max(64, 1 << Math.ceil(Math.log2(Math.max(1, nJ))));
      if (!this.boneTex || this.boneH < H) { if (this.boneTex) gl.deleteTexture(this.boneTex); this.boneTex = gl.createTexture(); gl.activeTexture(gl.TEXTURE10); gl.bindTexture(gl.TEXTURE_2D, this.boneTex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, 4, H, 0, gl.RGBA, gl.FLOAT, null); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST); this.boneH = H; }
      gl.activeTexture(gl.TEXTURE10); gl.bindTexture(gl.TEXTURE_2D, this.boneTex); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 4, nJ, gl.RGBA, gl.FLOAT, joints); gl.activeTexture(gl.TEXTURE0);
      gl.uniform1i(P.u.uBoneTex, 10); gl.uniform1f(P.u.uSkinOn, 1); } else gl.uniform1f(P.u.uSkinOn, 0);
    gl.vertexAttrib4f(2, 1, 1, 1, 0); gl.vertexAttrib1f(3, 0);
    if (!sh) { this._opts(P, o); const m = prim.mat, T = mdl.tex || [], tA = m.bt >= 0 ? T[m.bt] : null, tN = m.nt >= 0 ? T[m.nt] : null, tM = m.mrt >= 0 ? T[m.mrt] : null;
      gl.activeTexture(gl.TEXTURE7); gl.bindTexture(gl.TEXTURE_2D, tA); gl.activeTexture(gl.TEXTURE8); gl.bindTexture(gl.TEXTURE_2D, tN); gl.activeTexture(gl.TEXTURE9); gl.bindTexture(gl.TEXTURE_2D, tM); gl.activeTexture(gl.TEXTURE0);
      gl.uniform1i(P.u.uAlb, 7); gl.uniform1i(P.u.uNrmT, 8); gl.uniform1i(P.u.uMRT, 9); gl.uniform1f(P.u.uAlbOn, tA ? 1 : 0); gl.uniform4fv(P.u.uBaseF, m.base); gl.uniform4f(P.u.uMatF, m.metal, m.rough, tN ? 1 : 0, tM ? 1 : 0); gl.uniform1f(P.u.uCut, m.cut); }
    gl.bindVertexArray(prim.vao.vao); gl.drawElements(gl.TRIANGLES, prim.n, prim.vao.it, 0); if (sh) this.stats.sh++; else this.stats.calls++;
  }
  drawWater(level, deep) {
    const gl = this.gl, P = this.progWater, e = this.env; gl.useProgram(P.p); this.curProg = P;
    gl.uniformMatrix4fv(P.u.uVP, false, this.vp); gl.uniform3f(P.u.uOff, Math.round(this.cam[0] / 8) * 8, level, Math.round(this.cam[2] / 8) * 8);
    gl.uniform1f(P.u.uTime, e.time); gl.uniform3fv(P.u.uCam, this.cam); gl.uniform3fv(P.u.uSunDir, e.sunVis || e.sunDir); gl.uniform3fv(P.u.uSunCol, e.sunCol);
    gl.uniform3fv(P.u.uSky, e.skyHor); gl.uniform3fv(P.u.uTop, e.skyTop); gl.uniform3fv(P.u.uFogCol, e.fogCol); gl.uniform2f(P.u.uFog, e.fogNear, e.fogFar); gl.uniform3fv(P.u.uDeep, deep);
    gl.uniform1f(P.u.uLevel, level); gl.uniform1i(P.u.uHMap, 2); gl.uniform4fv(P.u.uHInfo, this.hInfo); gl.uniform1f(P.u.uExpo, e.expo ?? 1); gl.uniform1f(P.u.uWave, e.wave ?? 1);
    gl.uniform1f(P.u.uCloud, e.cloud ?? 0); gl.uniform3fv(P.u.uCloudCol, e.cloudCol || [0.9, 0.92, 0.95]); gl.uniform1f(P.u.uRain, e.rain || 0);
    const nr = this.nRip || 0; gl.uniform1i(P.u.uNR, nr); if (nr) gl.uniform4fv(P.u.uRip, this.rip);
    let refr = 0; // v12.7：屈折用に、ここまで描いた画面を写し取る
    if (this.refrOn && this.refrWant !== false) { const w = this.canvas.width, h = this.canvas.height;
      if (!this.scTex || this.scW !== w || this.scH !== h) { if (!this.scTex) this.scTex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, this.scTex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, w, h, 0, gl.RGB, gl.UNSIGNED_BYTE, null);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); this.scW = w; this.scH = h; this.scChk = 1; }
      gl.activeTexture(gl.TEXTURE6); gl.bindTexture(gl.TEXTURE_2D, this.scTex); gl.copyTexSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 0, 0, w, h); gl.activeTexture(gl.TEXTURE0);
      if (this.scChk) { this.scChk = 0; if (gl.getError() !== gl.NO_ERROR) { this.refrOn = false; console.warn('refraction off'); } }
      if (this.refrOn) { refr = 1; gl.uniform1i(P.u.uScene, 6); gl.uniform2f(P.u.uScr, 1 / w, 1 / h); } }
    gl.uniform1f(P.u.uRefr, refr);
    gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
    gl.bindVertexArray(this.water.vao); gl.drawElements(gl.TRIANGLES, this.water.n, gl.UNSIGNED_INT, 0);
    gl.depthMask(true); gl.disable(gl.BLEND);
  }
  drawPrecip(kind, intensity, wind) {
    if (intensity <= 0.01) return; const gl = this.gl, P = this.progPr; gl.useProgram(P.p); this.curProg = P;
    const v = this.view; const right = [v[0], v[4], v[8]];
    const cfg = kind === 'rain' ? [28, 22, 0.025, 0.9, [0.7, 0.75, 0.85, 0.35]] : kind === 'snow' ? [26, 2.2, 0.09, 0.09, [1, 1, 1, 0.85]] : [26, 1.6, 0.07, 0.07, [0.35, 0.33, 0.3, 0.7]];
    gl.uniformMatrix4fv(P.u.uVP, false, this.vp); gl.uniform3fv(P.u.uCam, this.cam); gl.uniform1f(P.u.uTime, this.env.time); gl.uniform4f(P.u.uP, cfg[0], cfg[1], cfg[2], cfg[3]);
    gl.uniform3fv(P.u.uRight, right); gl.uniform2f(P.u.uWindXZ, wind[0], wind[1]); gl.uniform4fv(P.u.uCol, cfg[4]);
    gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
    gl.bindVertexArray(this.prVao); gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, Math.floor(this.prN * Math.min(1, intensity)));
    gl.depthMask(true); gl.disable(gl.BLEND);
  }
  flushTransparent() {
    const gl = this.gl; if (!this.transparent.length) return;
    const c = this.cam; this.transparent.sort((a, b) => { const da = (a.model[12] - c[0]) ** 2 + (a.model[14] - c[2]) ** 2, db = (b.model[12] - c[0]) ** 2 + (b.model[14] - c[2]) ** 2; return db - da; });
    gl.enable(gl.BLEND); gl.depthMask(false);
    for (const t of this.transparent) {
      gl.blendFunc(gl.SRC_ALPHA, t.o.add ? gl.ONE : gl.ONE_MINUS_SRC_ALPHA);
      if (t.k === 0) this.draw(t.mesh, t.model, t.o); else this.drawSkinned(t.mesh, t.model, t.bones, t.o);
    }
    gl.depthMask(true); gl.disable(gl.BLEND); this.transparent.length = 0;
  }
  drawPoints(list, additive) {
    const n = Math.min(list.length, this.ptMax); if (!n) return; const gl = this.gl, d = this.ptData;
    for (let k = 0; k < n; k++) { const p = list[k], o = k * 8; d[o] = p.x; d[o + 1] = p.y; d[o + 2] = p.z; d[o + 3] = p.r; d[o + 4] = p.g; d[o + 5] = p.b; d[o + 6] = p.a; d[o + 7] = p.s; }
    const P = this.progPt; gl.useProgram(P.p); this.curProg = P; gl.uniformMatrix4fv(P.u.uVP, false, this.vp); gl.uniform1f(P.u.uScale, this.canvas.height * 0.9);
    gl.bindVertexArray(this.ptVao); gl.bindBuffer(gl.ARRAY_BUFFER, this.ptBuf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, d, 0, n * 8);
    gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, additive ? gl.ONE : gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
    gl.drawArrays(gl.POINTS, 0, n); gl.depthMask(true); gl.disable(gl.BLEND);
  }
}
