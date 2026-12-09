// WebGL2 レンダラー v2：リアルタイム影・トーンマップ照明・地形ディテール・水・雲・草・降水
import { m4, m4Mul, m4Perspective, m4LookAt, m4Invert, m4Ortho, frustumFromVP, sphereInFrustum } from './math.js';

const NOISE = `
float hash12(vec2 p){ vec3 p3 = fract(vec3(p.xyx)*0.1031); p3 += dot(p3, p3.yzx+33.33); return fract((p3.x+p3.y)*p3.z); }
float vnoise(vec2 p){ vec2 i=floor(p), f=fract(p); vec2 u=f*f*(3.0-2.0*f); return mix(mix(hash12(i),hash12(i+vec2(1.0,0.0)),u.x), mix(hash12(i+vec2(0.0,1.0)),hash12(i+vec2(1.0,1.0)),u.x), u.y); }
float fbm(vec2 p){ float s=0.0,a=0.5; for(int i=0;i<4;i++){ s+=a*vnoise(p); p=p*2.03+vec2(17.1,9.3); a*=0.5; } return s; }
vec3 meadow(vec2 wp){ float a = fbm(wp*0.018+vec2(3.1,7.7)); float b = vnoise(wp*0.11);
  vec3 t = mix(vec3(1.0), vec3(1.15,1.07,0.68), smoothstep(0.56,0.76,a)*0.6);
  t = mix(t, vec3(0.80,0.96,0.82), smoothstep(0.42,0.24,a)*0.5); return t*(0.9+0.2*b); }
vec3 aces(vec3 x){ x *= 0.62; return clamp((x*(2.51*x+0.03))/(x*(2.43*x+0.59)+0.14),0.0,1.0); }
`;

const VS = `#version 300 es
precision highp float;
layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNrm; layout(location=2) in vec4 aCol; layout(location=3) in float aBone;
layout(location=4) in vec4 aI0; layout(location=5) in vec4 aI1; layout(location=6) in vec4 aI2; layout(location=7) in vec4 aI3;
uniform mat4 uVP; uniform mat4 uModel; uniform float uTime; uniform float uWind; uniform mat4 uShadowVP; uniform vec3 uCam; uniform float uGrassR; uniform float uFlut;
#ifdef SKIN
uniform mat4 uBones[28];
#endif
out vec3 vW; out vec3 vN; out vec4 vC; out vec4 vSh; out vec3 vL; out vec3 vP; out float vMask; out float vVar; out vec2 vFq;
#ifdef GRASS
${NOISE}
uniform sampler2D uHMap; uniform vec4 uHInfo;
float hAt(vec2 p){ vec2 uv = (p - uHInfo.xy)/uHInfo.z; uv = uv*((uHInfo.w-1.0)/uHInfo.w) + 0.5/uHInfo.w; return textureLod(uHMap, uv, 0.0).r; }
#endif
float h1(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); }
void main(){
  mat4 M = uModel; vMask = 0.0; vVar = 0.5; vFq = vec2(0.0);
#ifdef INST
  M = M * mat4(aI0,aI1,aI2,aI3); vVar = h1(floor(aI3.xz*3.0));
#endif
#ifdef SKIN
  float bi = floor(aBone*0.5+0.01); vMask = aBone - bi*2.0;
  mat4 B = uBones[int(bi)]; vL = (B*vec4(aPos,1.0)).xyz; M = M * B; vP = aPos + vec3(bi*7.13, bi*3.71, bi*5.29); vFq = aI0.xy; // v10：羽の座標
  vec3 pos = aPos;
  if(vMask > 0.28 && vMask < 0.46 && uFlut > 0.0){ // 羽毛・毛先の揺れ（歩き・呼吸・風）
    float fl = (vMask - 0.3)/0.12, ph = uTime*(2.2 + uFlut*30.0) + aPos.x*41.0 + aPos.y*23.0 + aPos.z*37.0;
    pos += (vec3(sin(ph), sin(ph*1.31 + 1.7)*0.5 + sin(uTime*1.25)*0.6, cos(ph*0.87)) * fl * uFlut);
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
#else
  float sw = max(aPos.y-1.5,0.0)*uWind;
  w.x += sin(uTime*1.3 + w.z*0.05 + w.x*0.03)*sw*0.045; w.z += cos(uTime*1.1 + w.x*0.05)*sw*0.03;
#endif
#endif
  vW = w.xyz; vN = mat3(M)*aNrm; vC = aCol;
#ifndef SHADOWPASS
  vSh = uShadowVP * vec4(w.xyz + normalize(vN)*0.12, 1.0);
#endif
  gl_Position = uVP * w;
}`;

const FS = `#version 300 es
precision highp float;
in vec3 vW; in vec3 vN; in vec4 vC; in vec4 vSh; in vec3 vL; in vec3 vP; in float vMask; in float vVar; in vec2 vFq;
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
    spec *= 0.6; spec += 0.05;
    float dirt = smoothstep(0.55, 0.9, vnoise(p.xz*7.0 + p.y*5.0)) * wear; base *= 1.0 - dirt*0.35;
    n = bumpN(n, h, 0.004*aa + 0.0015);
  } else if(mat < 5.5){ // 樹皮（深い縦溝）
    float ang = atan(p.z, p.x); float u = ang*5.0 + vnoise(vec2(ang*2.0, p.y*0.35))*2.6; float v = p.y*1.2;
    float gr = abs(sin(u*1.6 + vnoise(vec2(u*0.7, v*0.5))*2.2)); float cr = smoothstep(0.0, 0.25, abs(fract(v*0.6 + vnoise(vec2(u, v*0.2))*0.8) - 0.5));
    h = gr*cr; float fade = 1.0 - smoothstep(0.08, 0.4, fw);
    base *= mix(1.0, 0.55 + 0.6*h, fade) * (0.9 + 0.2*vnoise(vec2(u*3.0, v*3.0)));
    base = mix(base, base*vec3(0.75,0.95,0.6), smoothstep(0.6, 0.9, vnoise(vec2(u*0.8, v*0.4)+5.0))*smoothstep(0.0, 1.0, vN.y+0.6)*0.5); // 苔
    spec *= 0.3; n = bumpN(n, h*fade, 0.06);
  } else if(mat < 6.5){ // 石（ゴツゴツ・ひび・斑点）
    vec3 q = p*3.2; float r1 = vn3(q)*0.6 + vn3(q*2.7+3.1)*0.3 + vn3(q*7.3+7.7)*0.1*aa;
    float crk = 1.0 - smoothstep(0.0, 0.03, abs(vn3(q*0.9+1.7)-0.5)); h = r1 - crk*0.5;
    base *= (0.78 + 0.34*r1) * (1.0 - crk*0.4*aa); base *= 0.92 + 0.16*step(0.86, hash12(floor(p.xz*60.0+p.y*40.0)))*aa;
    base = mix(base, base*vec3(0.72,0.86,0.55), smoothstep(0.62,0.85,vn3(p*1.3+9.0))*smoothstep(0.2,0.9,vN.y)*0.55*wear);
    spec = 0.06 + 0.1*r1; n = bumpN(n, h, 0.02);
  } else if(mat < 7.5){ // 金属（鍛造の凹み・擦れ・サビ）
    float dent = vn3(p*9.0); float scr = smoothstep(0.93, 1.0, vnoise(vec2(dot(p.xz, vec2(31.0, 7.0)), p.y*240.0)))*aa;
    float rust = smoothstep(0.5, 0.72, fbm(p.xz*3.5 + p.y*2.4) + (vn3(p*12.0)-0.5)*0.35) * wear;
    base *= 0.82 + 0.25*dent; base += scr*0.18;
    base = mix(base, vec3(0.42,0.21,0.09)*(0.8+0.4*vn3(p*20.0)), rust);
    spec = mix(0.95 + scr*1.5, 0.08, rust); h = dent*0.6 - rust*0.4; n = bumpN(n, h, 0.006);
  } else if(mat < 8.5){ // 革
    float g = vn3(p*60.0)*aa; float cr = smoothstep(0.75, 0.95, vn3(p*14.0+2.0));
    base *= (0.85 + 0.2*g) * (1.0 - cr*0.18) * (1.0 - wear*0.25*smoothstep(0.4,0.8,vn3(p*5.0))); spec = 0.18 + 0.15*(1.0-cr); n = bumpN(n, g*0.5 + cr*0.3, 0.004);
  } else if(mat < 9.5){ // 縄・繊維の巻き（Z軸まわり）
    float a = atan(p.y, p.x); float st = 0.5 + 0.5*sin(a*3.0 + p.z*140.0); float fib = vnoise(vec2(a*20.0, p.z*400.0))*aa;
    h = st*aa; base *= (0.62 + 0.5*mix(0.6, st, aa)) * (0.9 + 0.2*fib); spec = 0.04; n = bumpN(n, h, 0.003);
  } else if(mat < 10.5){ // 骨・角
    float g = vn3(p*25.0); base *= 0.9 + 0.15*g; base = mix(base, base*vec3(0.85,0.78,0.62), smoothstep(0.5,0.9,vn3(p*4.0))*0.5); spec = 0.35; n = bumpN(n, g*0.3, 0.003);
  } else if(mat < 11.5){ // 布（織り目）
    vec2 uv = (an.x > an.z ? p.zy : p.xy)*700.0; float wv = (0.5+0.5*sin(uv.x))*(0.5+0.5*sin(uv.y)); float fw2 = 1.0 - smoothstep(0.004, 0.012, fw); wv = mix(0.5, wv, fw2);
    float slub = vnoise(vec2(dot(p, vec3(40.0, 3.0, 7.0)), dot(p, vec3(5.0, 60.0, 9.0)))); base *= (0.9 + 0.16*wv) * (0.92 + 0.14*slub); base *= 1.0 - wear*0.3*smoothstep(0.5,0.9,vn3(p*6.0)); spec = 0.03; n = bumpN(n, wv*fw2 + slub*0.3, 0.0008);
  } else if(mat < 12.5){ // わら（束）
    float st = vnoise(vec2((p.x+p.z)*80.0, p.y*3.0)); base *= 0.7 + 0.55*mix(0.5, st, aa); base = mix(base, base*vec3(0.75,0.85,0.6), vn3(p*3.0)*0.4); spec = 0.05; n = bumpN(n, st*aa, 0.004);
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
    spec = 0.06 + (1.0 - molten)*0.3; n = bumpN(n, cell*1.6 - molten*0.9, 0.05);
  } else if(mat > 15.5){ // 鉱物の結晶：縁は周りを映し、中心は内側からほのかに光る。内部の亀裂が視線に合わせてずれて見える（屈折の代わり）
    vec3 vv = normalize(uCam - vW); float ndv = max(dot(n, vv), 0.0), fr = pow(1.0 - ndv, 3.0);
    vec3 ip = p*3.2 - vv*0.45*(1.0 + n3(p*2.0));
    float fl = 1.0 - smoothstep(0.0, 0.045, abs(n3(ip) - 0.5)), fl2 = 1.0 - smoothstep(0.0, 0.03, abs(n3(ip*2.2 + 4.0) - 0.5));
    float depth = 0.3 + 0.7*ndv;
    base = mix(base*0.3, base*1.12, depth) + vec3(0.8,0.94,1.0)*(fl*0.5 + fl2*0.28)*depth + vec3(0.7,0.85,1.0)*fr*0.35;
    gEm = (0.12 + 0.42*depth*depth + fl*0.25)*(0.55 + 0.45*wear);
    spec = 1.8 + fr*2.4; n = normalize(n + (vec3(n3(p*6.0), n3(p*6.0 + 2.0), n3(p*6.0 + 5.0)) - 0.5)*0.06);
  } else if(mat > 14.5){ // 濡れた洞窟の岩：ゴツゴツ・ひび・地層・したたる水の筋。暗く沈んだ色に鋭いハイライト
    vec3 q = p*1.3; float r1 = n3(q)*0.5 + n3(q*2.9+3.1)*0.3 + n3(q*7.7+7.7)*0.2*aa;
    float crk = (1.0 - smoothstep(0.0, 0.022, abs(n3(q*0.45+1.7)-0.5)))*smoothstep(0.45, 0.7, n3(q*0.3+9.0)); float band = 0.5 + 0.5*sin(p.y*2.4 + n3(q*0.35)*4.0);
    float streak = smoothstep(0.5, 0.78, n3(vec3(p.x*2.4, p.y*0.22, p.z*2.4) + 5.0)) * (1.0 - smoothstep(0.6, 0.95, abs(vN.y)));
    float w = clamp(wear*1.05 + streak*0.55, 0.0, 1.0);
    base *= (0.7 + 0.45*r1) * (0.86 + 0.22*band) * (1.0 - crk*mix(0.55, 0.3, abs(vN.y)));
    base = mix(base, base*vec3(0.55,0.58,0.62), w*0.55);
    spec = 0.05 + w*1.05*(0.5 + 0.5*r1); n = bumpN(n, r1 - crk*0.8 + band*0.15, 0.035);
  } else if(mat > 13.5){ // 肌：毛穴・細かなキメ・赤みのむら・少しの汚れ。ツヤは広く柔らかい
    float pa = 1.0 - smoothstep(0.35, 1.0, fw*240.0), fa = 1.0 - smoothstep(0.35, 1.0, fw*60.0);
    float por = n3(p*240.0), fine = n3(p*60.0 + 3.0), blot = n3(p*5.0 + 5.0);
    base *= 0.94 + 0.1*blot;
    base = mix(base, base*vec3(1.07,0.9,0.88), smoothstep(0.55, 0.85, n3(p*2.6 + 11.0))*0.4);
    base *= 1.0 - wear*0.3*smoothstep(0.62, 0.9, fbm(p.xz*3.0 + p.y*2.0));
    spec = 0.14 + 0.08*fine*fa; n = bumpN(n, (1.0 - por)*0.55*pa + fine*0.45*fa, 0.0011);
    gSSS = 1.0;
  } else { // 焦げ（松明の先など）
    float g = vn3(p*30.0); float emb = smoothstep(0.78, 0.95, vn3(p*12.0 + vec3(0.0, uTime*0.3, 0.0))); base = mix(vec3(0.05,0.04,0.035), vec3(0.18,0.12,0.08), g); spec = 0.02; base += vec3(1.0,0.35,0.05)*emb*0.6; n = bumpN(n, g, 0.004);
  }
}
float shadowF(){
  if(uShOn.x < 0.5) return 1.0;
  vec3 p = vSh.xyz/vSh.w*0.5+0.5;
  if(p.x<0.0||p.x>1.0||p.y<0.0||p.y>1.0||p.z>1.0) return 1.0;
  float ts = uShOn.y*1.15; p.z -= 0.0008;
  float s = 0.0;
  for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ float w = (x==0&&y==0)?0.2:((x==0||y==0)?0.12:0.08); s += w*texture(uShadow, vec3(p.xy+vec2(float(x),float(y))*ts, p.z)); } vec2 e = abs(p.xy-0.5)*2.0; return mix(s, 1.0, smoothstep(0.8,1.0,max(e.x,e.y)));
}
void main(){
  float clipE = vW.y - uClipY - (hash12(floor(vW.xz*14.0) + floor(vW.y*14.0)*7.31) - 0.5)*0.22; if(clipE < 0.0) discard; // v11.3：転送の分解（下から上へ粒子になって消える）
  vec3 n = normalize(vN); float fol = step(vC.a, -0.25);
  if(!gl_FrontFacing && fol < 0.5) n = -n;
  vec3 base = vC.rgb*uTint.rgb; float emis = vC.a < 1.5 ? max(vC.a, 0.0) : 0.0; float spec = uSpec; float caustic = 0.0;
#ifndef TERRAIN
  gEm = 0.0; if(vC.a > 1.5 && uMatOn > 0.5){ float mat = floor(vC.a + 0.001); material(mat, (vC.a - mat)*1.1, base, n, spec); emis = max(emis, gEm); }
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
    float k = 0.0; vec3 q = vL*uPat.y;
    if(uPat.x < 1.5) k = smoothstep(0.35,0.6, sin(q.z*6.0 + vnoise(q.xy*3.0)*2.5)*0.5+0.5) * smoothstep(-0.2,0.4,n.y+0.3);
    else if(uPat.x < 2.5) k = smoothstep(0.62,0.72, vnoise(q.xz*5.0+q.y*3.0));
    else if(uPat.x < 3.5) k = smoothstep(0.1,0.6,n.y) * smoothstep(0.3,0.7,vnoise(q.xz*2.0)+0.3);
    else k = smoothstep(0.45,0.75,fbm(q.xz*3.0+q.y*2.0));
    base = mix(base, uPatCol, k*uPat.z);
  }
  if(uPat.y > 0.0) base *= 0.9 + 0.2*vnoise(vL.xz*34.0 + vL.y*21.0);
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
      vec3 sp = vP*uSkin.x; float fw = length(fwidth(sp)); float fade = (1.0 - smoothstep(0.1, 0.3, fw))*scl;
      if(fade > 0.02){
        vec2 cc = cell3(sp); float h = smoothstep(0.0, 0.32, cc.y - cc.x) * (0.75 + 0.25*(1.0-cc.x));
        vec3 dpx = dFdx(vW), dpy = dFdy(vW); float hx = dFdx(h), hy = dFdy(h);
        vec3 r1 = cross(dpy, n), r2 = cross(n, dpx); float det = dot(dpx, r1);
        if(abs(det) > 1e-10){ vec3 gr = (hx*r1 + hy*r2)/det; n = normalize(n - gr*(uSkin.y*0.11*fade/uSkin.x)); }
        base *= mix(1.0 - uSkin.z, 1.0, mix(0.7, h, fade)); spec += uSkin.w*h*fade;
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
  base *= meadow(vW.xz) * (0.85 + 0.3*vnoise(vW.xz*0.9)); spec += 0.1*clamp(vL.y,0.0,1.0);
  base *= 0.6 + 0.4*clamp(vL.y*1.6,0.0,1.0);
#endif
#endif
#ifdef TERRAIN
  vec2 wp = vW.xz; float n1 = vnoise(wp*0.31), n2 = vnoise(wp*1.6), n3 = vnoise(wp*6.5);
  // 地帯の境目をノイズでギザギザにして、砂・土・草が自然に入り混じるように
  float bio = floor(vC.a*10.0 + 0.5 + (fbm(wp*0.11) - 0.5)*0.9 + (n2 - 0.5)*0.35); emis = 0.0;
  float det = n1*0.5+n2*0.32+n3*0.18; float slope0 = 1.0 - n.y; float camD = length(vW - uCam);
  base *= 0.8 + 0.4*det;
  // v7：頂点色の補間でできる直線の境目をなくす。ノイズでゆがめた地帯ごとの色を混ぜ、草地は乾いた草・濃い草のむら、小石、土の筋を入れる
  if(bio > 0.5 && bio < 7.5 && vW.y > -0.4){
    vec3 pal = bio < 1.5 ? vec3(0.8,0.71,0.52) : bio < 2.5 ? vec3(0.4,0.53,0.24) : bio < 3.5 ? vec3(0.29,0.41,0.2) : bio < 4.5 ? vec3(0.32,0.35,0.22) : bio < 5.5 ? vec3(0.88,0.9,0.94) : bio < 6.5 ? vec3(0.28,0.26,0.25) : vec3(0.47,0.45,0.42);
    base = mix(base, pal*(0.86 + 0.28*n1), 0.5);
    if(bio > 1.5 && bio < 3.5){
      float dry = smoothstep(0.42, 0.78, fbm(wp*0.021 + 5.0) + (n1 - 0.5)*0.25); base = mix(base, base*vec3(1.28,1.08,0.68), dry*0.42);
      base *= 0.84 + 0.32*vnoise(wp*0.85 + n2);
      float path = 1.0 - smoothstep(0.0, 0.05, abs(fbm(wp*0.012 + 17.0) - 0.5)); base = mix(base, vec3(0.45,0.36,0.26)*(0.8 + 0.35*n3), path*0.55);
      float pb = smoothstep(0.86, 0.94, vnoise(wp*7.5 + 31.0)*0.75 + vnoise(wp*23.0)*0.25)*smoothstep(28.0, 4.0, camD); base = mix(base, vec3(0.52,0.5,0.47)*(0.7 + 0.5*n3), pb*0.85);
    }
  }
  // 土の露出・小石まじり（草地と森）
  if(bio > 1.5 && bio < 3.5){ float dp = smoothstep(0.62, 0.78, fbm(wp*0.06 + 3.0) + (n2-0.5)*0.3); vec3 dirt = vec3(0.42,0.33,0.23)*(0.8+0.35*n3); base = mix(base, dirt, dp*(bio > 2.5 ? 0.75 : 0.5)); }
  if(bio > 0.5 && bio < 1.5){ float pb = smoothstep(0.8, 0.9, vnoise(wp*6.0 + 13.0)*0.7 + vnoise(wp*17.0)*0.3)*smoothstep(50.0, 8.0, camD); base = mix(base, base*vec3(0.68,0.64,0.6), pb*0.6); }
  if(bio > 1.5 && bio < 3.5){ base *= meadow(wp); base = mix(base, base*vec3(0.72,0.86,0.62), smoothstep(0.62,0.82,vnoise(wp*0.09+7.0))*0.4); base *= 0.93 + 0.14*vnoise(wp*4.3+n1); }
  if(vW.y < 1.4 && vW.y > -0.6){ float wl = 0.55 + 0.35*sin(uTime*0.55 + wp.x*0.031 + wp.y*0.027) + (n2-0.5)*0.3; float wet = smoothstep(wl+0.35, wl-0.25, vW.y) * (bio < 1.5 ? 1.0 : 0.6); base *= mix(1.0, 0.64, wet); spec += wet*0.8; }
  if(vW.y < 0.15){ float dep = max(-vW.y,0.0); vec2 cp = wp*0.42;
    float ca = abs(vnoise(cp + vec2(uTime*0.23, uTime*0.17)) - vnoise(cp*1.37 - vec2(uTime*0.19, -uTime*0.21)));
    caustic = pow(1.0 - smoothstep(0.0, 0.16, ca), 3.0) * exp(-dep*0.11) * smoothstep(0.05, 0.9, dep);
    base *= mix(vec3(1.0), vec3(0.6,0.84,0.86), clamp(dep*0.1,0.0,0.7)); }
  if(bio > 0.5 && bio < 1.5){ base *= 0.94 + 0.08*sin(wp.x*1.7+wp.y*0.9+n2*4.0); }
  if(bio > 4.5 && bio < 5.5){ float sp = step(0.985, hash12(floor(wp*14.0))); spec += sp*4.0; base = mix(base, vec3(0.88,0.92,0.98), 0.25); }
  if(bio > 5.5 && bio < 6.5){ float cr = 1.0 - smoothstep(0.0,0.022,abs(vnoise(wp*0.19)-0.5)); cr *= smoothstep(0.55,0.75,vnoise(wp*0.035)) * smoothstep(0.25,0.05,slope0); emis = cr*0.85; base = mix(base, vec3(1.0,0.32,0.05), cr); }
  if(bio > 3.5 && bio < 4.5){ float pd = smoothstep(0.62,0.7,vnoise(wp*0.08)); base = mix(base, base*0.55, pd); spec += pd*1.5; }
  float slope = 1.0 - n.y;
  float strata = sin(vW.y*0.85 + n1*3.5 + vnoise(wp*0.05)*6.0); vec3 rock = vec3(0.46,0.44,0.41)*(0.9 + 0.08*strata + 0.06*n2) * (0.82+0.3*n3) * (1.0 - 0.25*smoothstep(0.6,0.95,vnoise(wp*0.7+vW.y*0.4)));
  if(bio > 4.5 && bio < 5.5) rock = vec3(0.55,0.57,0.6)*(0.8+0.3*n3);
  base = mix(base, rock, smoothstep(0.28,0.5,slope)*(bio>0.5?1.0:0.0));
  n = normalize(n + vec3(n2-0.5, 0.0, n3-0.5)*0.35);
  // 近くの地面の細かな凹凸（でこぼこ・小石・土の盛り上がり）
  { float fade = smoothstep(45.0, 6.0, camD); if(fade > 0.01){ float hh = fbm(wp*1.7)*0.6 + vnoise(wp*7.0)*0.3 + vnoise(wp*19.0)*0.1; n = bumpN(n, hh, (bio > 0.5 && bio < 1.5 ? 0.1 : bio > 4.5 && bio < 5.5 ? 0.15 : 0.35)*fade); base *= 0.93 + 0.14*hh*fade + (1.0-fade)*0.07; } }
#endif
  vec3 c = base*base;
  float sh = shadowF();
  float ndl = mix(max(dot(n,uSunDir),0.0), max((dot(n,uSunDir)+0.45)/1.45,0.0), fol);
  vec3 amb = mix(uGnd, uSky, n.y*0.5+0.5);
  vec3 L = amb + uSunCol*(ndl*sh + caustic*0.9*(0.4+0.6*sh));
  if(gSSS > 0.5){ // 光が回り込む明暗の境目を赤みがかった柔らかい光で埋める（血の通った肌）
    float nd = dot(n,uSunDir), wr = max((nd + 0.45)/1.45, 0.0); L += uSunCol*max(wr - max(nd,0.0), 0.0)*vec3(0.95,0.36,0.24)*(0.3 + 0.7*sh);
    L += amb*vec3(0.12,0.02,0.0); }
  vec3 v = normalize(uCam - vW); vec3 spL = vec3(0.0);
  for(int i=0;i<8;i++){ if(i>=uNL) break; vec3 Lv = uLP[i].xyz - vW; float ds = length(Lv); float a = clamp(1.0-ds/uLP[i].w,0.0,1.0); a*=a; vec3 ld = Lv/max(ds,0.001); L += uLC[i]*a*(max(dot(n,ld),0.0)*0.7+0.3)*1.6;
    spL += uLC[i]*a*pow(max(dot(n, normalize(ld + v)), 0.0), 40.0)*step(0.0, dot(n, ld)); } // 松明や入口の光が濡れた岩・肌に映る
  vec3 col = c*L;
  if(fol > 0.5){ float tr = pow(max(dot(-v,uSunDir),0.0),4.0)*0.7 + max(dot(-n,uSunDir),0.0)*0.25; col += c*uSunCol*tr*sh*vec3(0.95,1.05,0.55); }
  float sp2 = spec + uWet*0.4; col += spL*sp2*0.6;
  if(sp2 > 0.0){ vec3 hv = normalize(uSunDir+v); float nh = max(dot(n,hv),0.0); col += uSunCol*(gSSS > 0.5 ? pow(nh, 22.0)*0.45 + pow(nh, 70.0)*0.5 : pow(nh, 48.0))*sp2*sh*0.6; }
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
  float f = clamp((fd-uFog.x)/(uFog.y-uFog.x),0.0,1.0); f = f*f*(3.0-2.0*f);
  float hf = exp(-max(vW.y-2.0,0.0)*0.012); f = clamp(f*(0.75+0.25*hf),0.0,1.0);
  // 低い所にたまる霧（朝もや・湿地・雨）：遠くほど、低いほど濃い
  if(uMist > 0.001){ float mh = exp(-max(vW.y - 0.5, 0.0)*0.07) * (0.75 + 0.5*vnoise(vW.xz*0.012 + uTime*0.01)); f = max(f, (1.0 - exp(-fd*0.0045*uMist))*mh*0.92); }
  vec3 fc = uFogCol + vec3(1.0,0.85,0.6)*pow(max(dot(-v,uSunDir),0.0),6.0)*0.25*length(uSunCol)*0.3;
  o = vec4(mix(col, fc, f), uTint.a);
}`;
const FS_SHADOW = `#version 300 es
precision mediump float; out vec4 o; void main(){ o = vec4(1.0); }`;

const SKY_VS = `#version 300 es
layout(location=0) in vec2 aP; out vec2 vP; void main(){ vP=aP; gl_Position=vec4(aP,0.9999,1.0); }`;
const SKY_FS = `#version 300 es
precision highp float; in vec2 vP; uniform mat4 uInvVP; uniform vec3 uTop; uniform vec3 uHor; uniform vec3 uSunDir; uniform vec3 uSunCol; uniform float uNight; uniform vec3 uMoonDir; uniform float uIndoor; uniform float uTime; uniform float uCloud; uniform vec3 uCloudCol;
out vec4 o;
${NOISE}
float h3(vec3 p){ p=fract(p*0.3183099+0.1); p*=17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
void main(){
  vec4 a = uInvVP*vec4(vP,1.0,1.0); vec4 b = uInvVP*vec4(vP,-1.0,1.0);
  vec3 d = normalize(a.xyz/a.w - b.xyz/b.w);
  float t = clamp(d.y,0.0,1.0);
  vec3 c = mix(uHor,uTop,pow(t,0.55));
  if(d.y<0.0) c = mix(uHor,uHor*0.7,clamp(-d.y*3.0,0.0,1.0));
  float s = max(dot(d,uSunDir),0.0);
  c += uSunCol*(smoothstep(0.9994,0.9997,s)*2.5 + pow(s,180.0)*0.6 + pow(s,8.0)*0.14 + pow(s,2.5)*0.07*(1.0-t));
  c = mix(c, uHor*1.06+vec3(0.03), smoothstep(0.25,0.0,abs(d.y))*0.35*(1.0-uNight));
  float m = max(dot(d,uMoonDir),0.0); c += vec3(0.85,0.88,1.0)*(smoothstep(0.9990,0.9994,m))*uNight + vec3(0.3,0.35,0.5)*pow(m,60.0)*0.3*uNight;
  if(uNight>0.01 && d.y>0.0){ vec3 q = floor(d*240.0); float st = step(0.9962,h3(q)); float tw = 0.6+0.4*sin(uTime*3.0+h3(q+1.0)*40.0); c += vec3(st*tw)*uNight*t*0.95; c += vec3(0.25,0.22,0.35)*uNight*smoothstep(0.55,0.0,abs(dot(d,normalize(vec3(0.6,0.3,-0.75)))))*0.12*fbm(d.xz*8.0); }
  if(d.y > -0.02 && uCloud > 0.01){
    vec2 cp = d.xz/(d.y+0.12)*1.3 + vec2(uTime*0.006, uTime*0.0025);
    float cn = fbm(cp*1.4) + fbm(cp*4.3)*0.25;
    float cov = smoothstep(1.05-uCloud*0.75, 1.3-uCloud*0.75, cn);
    float lit = 0.75 + 0.35*fbm(cp*1.4+uSunDir.xz*0.25);
    vec3 cc = uCloudCol*lit + uSunCol*pow(s,4.0)*0.35;
    c = mix(c, cc, cov*smoothstep(-0.02,0.18,d.y)*0.92);
  }
  c = mix(c, vec3(0.02,0.02,0.025), uIndoor);
  o = vec4(c,1.0);
}`;

const WATER_VS = `#version 300 es
precision highp float; layout(location=0) in vec3 aPos; uniform mat4 uVP; uniform vec3 uOff; uniform float uTime; uniform float uWave; uniform vec3 uCam; out vec3 vW;
void main(){ vec3 p = aPos+uOff; float t = uTime; float fade = 1.0 - smoothstep(120.0, 420.0, length(p.xz-uCam.xz));
  float w = sin(dot(p.xz,vec2(0.08,0.03))+t*1.2)*0.2 + sin(dot(p.xz,vec2(-0.05,0.09))+t*0.95)*0.18 + sin(dot(p.xz,vec2(0.13,0.11))+t*1.9)*0.07 + sin(dot(p.xz,vec2(-0.21,0.05))+t*2.6)*0.035;
  p.y += w*uWave*fade; vW=p; gl_Position=uVP*vec4(p,1.0); }`;
const WATER_FS = `#version 300 es
precision highp float; in vec3 vW; uniform vec3 uCam; uniform vec3 uSunDir; uniform vec3 uSunCol; uniform vec3 uSky; uniform vec3 uTop; uniform vec3 uFogCol; uniform vec2 uFog; uniform float uTime; uniform vec3 uDeep; uniform float uLevel;
uniform sampler2D uHMap; uniform vec4 uHInfo; uniform float uExpo; uniform float uWave;
out vec4 o;
${NOISE}
float th(vec2 p){ vec2 uv = (p - uHInfo.xy)/uHInfo.z; if(uv.x<0.0||uv.y<0.0||uv.x>1.0||uv.y>1.0) return -40.0; uv = uv*((uHInfo.w-1.0)/uHInfo.w) + 0.5/uHInfo.w; return texture(uHMap, uv).r; }
vec2 wgrad(vec2 p, float t){
  return vec2(0.08,0.03)*cos(dot(p,vec2(0.08,0.03))+t*1.2)*0.2 + vec2(-0.05,0.09)*cos(dot(p,vec2(-0.05,0.09))+t*0.95)*0.18
       + vec2(0.13,0.11)*cos(dot(p,vec2(0.13,0.11))+t*1.9)*0.07 + vec2(-0.21,0.05)*cos(dot(p,vec2(-0.21,0.05))+t*2.6)*0.035; }
float hn(vec2 p){ return vnoise(p)*0.6 + vnoise(p*2.3+7.0)*0.3 + vnoise(p*5.1-3.0)*0.1; }
vec2 ngrad(vec2 p){ const float e = 0.12; float a = hn(p); return vec2(hn(p+vec2(e,0.0))-a, hn(p+vec2(0.0,e))-a)/e; }
void main(){
  float t = uTime; vec2 p = vW.xz; float depth = uLevel - th(p);
  vec3 v = normalize(uCam - vW); float dist = length(uCam - vW); float under = step(uCam.y, uLevel);
  float det = 1.0 - smoothstep(35.0, 240.0, dist);
  vec2 g = wgrad(p, t)*uWave;
  g += ngrad(p*0.32 + vec2(t*0.05, t*0.032))*0.075*det*(0.55+uWave*0.45);
  g += ngrad(p*1.15 - vec2(t*0.09, -t*0.07))*0.03*det;
  g *= mix(0.3, 1.0, smoothstep(0.0, 3.5, depth));
  vec3 n = normalize(vec3(-g.x, 1.0, -g.y)); if(under > 0.5) n = -n;
  float ndv = max(dot(n,v),0.0);
  float fr = 0.02 + 0.98*pow(1.0-ndv,5.0);
  float light = clamp(length(uSunCol)*0.42 + dot(uSky, vec3(0.33))*0.9, 0.05, 1.2);
  // 散乱光（浅いほど明るい青緑）
  vec3 scat = mix(vec3(0.13,0.42,0.44), uDeep, smoothstep(1.5, 16.0, depth)) * light;
  float sss = pow(clamp(dot(v, -normalize(uSunDir + n*0.5)), 0.0, 1.0), 3.0) * (0.25 + clamp((1.0-n.y)*6.0, 0.0, 1.0));
  scat += vec3(0.08,0.42,0.36)*length(uSunCol)*sss*0.28;
  // 反射（空と太陽）
  vec3 r = reflect(-v, n); float ry = clamp(r.y, 0.0, 1.0);
  vec3 sky = mix(uSky, uTop, pow(ry, 0.5));
  vec3 sunr = uSunCol*(pow(max(dot(r,uSunDir),0.0), 900.0)*14.0 + pow(max(dot(r,uSunDir),0.0), 80.0)*0.35);
  vec3 c = mix(scat, sky, fr) + sunr*(1.0-under);
  // 岸の泡
  float shore = smoothstep(2.4, 0.0, depth);
  float band = sin(depth*4.2 - t*1.5 + hn(p*0.25)*5.0);
  float ftex = smoothstep(0.3, 0.75, hn(p*1.6 + vec2(t*0.14, -t*0.09)));
  float foam = smoothstep(0.7, 1.0, band)*shore*0.85 + smoothstep(0.5, 0.0, depth)*(0.55 + 0.45*ftex);
  foam += smoothstep(0.58, 0.78, hn(p*0.18 + t*0.04))*max(uWave-1.25, 0.0)*0.8*det;
  foam = clamp(foam*(0.45 + ftex*0.75), 0.0, 1.0) * smoothstep(-0.3, 0.08, depth);
  c = mix(c, vec3(0.93,0.96,0.98)*light*1.1, foam);
  vec3 col = aces(c*c*uExpo*1.15); col = sqrt(col);
  float f = clamp((dist-uFog.x)/(uFog.y-uFog.x),0.0,1.0); f = f*f*(3.0-2.0*f);
  col = mix(col, uFogCol, f);
  float path = max(depth, 0.0)/max(abs(v.y), 0.12);
  float alpha = clamp(1.0 - exp(-path*0.22) + fr*0.55 + foam, 0.0, 1.0);
  if(under > 0.5) alpha = 0.85;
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
    this.water = this._waterGrid(110, 2400);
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
    this.initShadow(opts.shadow || 0);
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
  setHeightmap(data, w, h, minX, minZ, size) {
    const gl = this.gl; gl.bindTexture(gl.TEXTURE_2D, this.hTex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, w, h, 0, gl.RED, gl.FLOAT, data); this.hInfo = [minX, minZ, size, w];
  }
  resize() {
    const w = Math.floor(this.canvas.clientWidth * this.pixelRatio), h = Math.floor(this.canvas.clientHeight * this.pixelRatio);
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
    if (geo.fq && geo.fq.length === geo.p.length / 3 * 2) buf(new Float32Array(geo.fq), 4, 2); // v10：羽の座標（骨つきメッシュでは使われていない場所4番を使う）
    const big = geo.p.length / 3 > 65535; const ib = gl.createBuffer(); bufs.push(ib); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, big ? new Uint32Array(geo.i) : new Uint16Array(geo.i), gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    const bd = geo.bounds();
    return { vao, n: geo.i.length, it: big ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT, b: bd, bufs };
  }
  disposeMesh(m) { if (m && m.vao) { this.gl.deleteVertexArray(m.vao); for (const b of m.bufs || []) this.gl.deleteBuffer(b); m.vao = null; m.bufs = []; } }
  inst(geo, max) {
    const gl = this.gl; gl.bindVertexArray(null);
    if (!geo._gpu) {
      const mk = (d) => { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, d, gl.STATIC_DRAW); return b; };
      const big = geo.p.length / 3 > 65535; const ib = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, big ? new Uint32Array(geo.i) : new Uint16Array(geo.i), gl.STATIC_DRAW);
      geo._gpu = { p: mk(new Float32Array(geo.p)), n: mk(new Float32Array(geo.n)), c: mk(new Float32Array(geo.c)), ib, n_: geo.i.length, it: big ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT };
    }
    const G = geo._gpu, vao = gl.createVertexArray(); gl.bindVertexArray(vao);
    const at = (b, loc, size) => { gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0); };
    at(G.p, 0, 3); at(G.n, 1, 3); at(G.c, 2, 4); gl.disableVertexAttribArray(3); gl.vertexAttrib1f(3, 0);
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
    gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.6, 3.0); gl.disable(gl.BLEND); gl.depthMask(true);
    for (const P of [this.shBase, this.shInst, this.shSkin]) { gl.useProgram(P.p); gl.uniformMatrix4fv(P.u.uVP, false, this.shVP); gl.uniform1f(P.u.uTime, this.time || 0); gl.uniform1f(P.u.uWind, 1); }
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
    const L = e.lights || []; const n = Math.min(L.length, 8); gl.uniform1i(u.uNL, n);
    if (n) { const lp = new Float32Array(32), lc = new Float32Array(24); for (let k = 0; k < n; k++) { lp.set([L[k].x, L[k].y, L[k].z, L[k].r], k * 4); lc.set(L[k].c, k * 3); } gl.uniform4fv(u.uLP, lp); gl.uniform3fv(u.uLC, lc); }
  }
  begin(env) {
    const gl = this.gl; this.env = env; this.time = env.time; this.stats.calls = 0; this.transparent.length = 0;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.clearColor(env.fogCol[0], env.fogCol[1], env.fogCol[2], 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.disable(gl.BLEND); gl.depthMask(true);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.shTex); gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, this.hTex); gl.activeTexture(gl.TEXTURE0);
    const S = this.progSky; gl.useProgram(S.p); gl.depthMask(false);
    gl.uniformMatrix4fv(S.u.uInvVP, false, this.invVP); gl.uniform3fv(S.u.uTop, env.skyTop); gl.uniform3fv(S.u.uHor, env.skyHor);
    gl.uniform3fv(S.u.uSunDir, env.sunVis || env.sunDir); gl.uniform3fv(S.u.uSunCol, env.sunDiscCol || env.sunCol); gl.uniform1f(S.u.uNight, env.night || 0);
    gl.uniform3fv(S.u.uMoonDir, env.moonDir || [0, 1, 0]); gl.uniform1f(S.u.uIndoor, env.indoor || 0); gl.uniform1f(S.u.uTime, env.time); gl.uniform1f(S.u.uCloud, env.cloud ?? 0.4); gl.uniform3fv(S.u.uCloudCol, env.cloudCol || [0.9, 0.92, 0.95]);
    gl.bindVertexArray(this.skyVao); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.depthMask(true);
    for (const P of [this.progBase, this.progInst, this.progSkin, this.progTerr, this.progGrass]) this._setCommon(P);
    this.curProg = null;
  }
  _use(P) { if (this.curProg !== P) { this.gl.useProgram(P.p); this.curProg = P; } }
  _opts(P, o) {
    const gl = this.gl, t = o && o.tint || [1, 1, 1], a = o && o.alpha != null ? o.alpha : 1;
    gl.uniform4f(P.u.uTint, t[0], t[1], t[2], a); const e = o && o.emit || [0, 0, 0]; gl.uniform3f(P.u.uEmit, e[0], e[1], e[2]);
    gl.uniform1f(P.u.uSpec, o && o.spec || 0);
    if (P.u.uPat) { const pt = o && o.pat; if (pt) { gl.uniform4f(P.u.uPat, pt[0], pt[1], pt[2], 0); gl.uniform3fv(P.u.uPatCol, pt[3]); } else gl.uniform4f(P.u.uPat, 0, 1, 0, 0); }
    if (P.u.uClipY) gl.uniform1f(P.u.uClipY, o && o.clipY != null ? o.clipY : -1e9);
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
    gl.uniform1f(P.u.uWind, (o && o.wind != null ? o.wind : 1) * (this.env.wind ?? 1));
    gl.bindVertexArray(I.vao); gl.drawElementsInstanced(gl.TRIANGLES, I.mesh.n, I.mesh.it, 0, I.count); this.stats.calls++;
  }
  drawSkinned(mesh, model, bones, o) {
    const gl = this.gl;
    if (this.inShadow) { if (o && (o.alpha != null && o.alpha < 1 || o.clipY != null)) return; const P = this.shSkin; this._use(P); gl.uniformMatrix4fv(P.u.uModel, false, model); gl.uniformMatrix4fv(P.u.uBones, false, bones); gl.bindVertexArray(mesh.vao); gl.drawElements(gl.TRIANGLES, mesh.n, mesh.it, 0); this.stats.sh++; return; }
    if (o && o.alpha != null && o.alpha < 1 && !o._t) { this.transparent.push({ k: 1, mesh, model: new Float32Array(model), bones: new Float32Array(bones), o: { ...o, _t: 1 } }); return; }
    const P = this.progSkin; this._use(P); gl.uniformMatrix4fv(P.u.uModel, false, model); gl.uniformMatrix4fv(P.u.uBones, false, bones); this._opts(P, o); if (P.u.uFlut) gl.uniform1f(P.u.uFlut, (o && o.flut) || 0);
    gl.bindVertexArray(mesh.vao); gl.drawElements(gl.TRIANGLES, mesh.n, mesh.it, 0); this.stats.calls++;
  }
  drawWater(level, deep) {
    const gl = this.gl, P = this.progWater, e = this.env; gl.useProgram(P.p); this.curProg = P;
    gl.uniformMatrix4fv(P.u.uVP, false, this.vp); gl.uniform3f(P.u.uOff, Math.round(this.cam[0] / 8) * 8, level, Math.round(this.cam[2] / 8) * 8);
    gl.uniform1f(P.u.uTime, e.time); gl.uniform3fv(P.u.uCam, this.cam); gl.uniform3fv(P.u.uSunDir, e.sunVis || e.sunDir); gl.uniform3fv(P.u.uSunCol, e.sunCol);
    gl.uniform3fv(P.u.uSky, e.skyHor); gl.uniform3fv(P.u.uTop, e.skyTop); gl.uniform3fv(P.u.uFogCol, e.fogCol); gl.uniform2f(P.u.uFog, e.fogNear, e.fogFar); gl.uniform3fv(P.u.uDeep, deep);
    gl.uniform1f(P.u.uLevel, level); gl.uniform1i(P.u.uHMap, 2); gl.uniform4fv(P.u.uHInfo, this.hInfo); gl.uniform1f(P.u.uExpo, e.expo ?? 1); gl.uniform1f(P.u.uWave, e.wave ?? 1);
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
