// プロシージャル形状ビルダー（頂点色・ボーン番号・模様フラグつき）
import { m4Compose, hexToRgb } from './math.js';

function xf(t) {
  if (!t) return null;
  return m4Compose(new Float32Array(16), t.x || 0, t.y || 0, t.z || 0, t.rx || 0, t.ry || 0, t.rz || 0,
    t.sx ?? t.s ?? 1, t.sy ?? t.s ?? 1, t.sz ?? t.s ?? 1);
}
const hash3 = (x, y, z) => { const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return s - Math.floor(s); };
// なめらかな3Dノイズ（分割数に依存しない凹凸 → LOD間で形が一致）
function vn3(x, y, z) {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z), fx = x - ix, fy = y - iy, fz = z - iz;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy), w = fz * fz * (3 - 2 * fz);
  const h = (a, b, c) => hash3(ix + a, iy + b, iz + c);
  const l = (a, b, t) => a + (b - a) * t;
  return l(l(l(h(0, 0, 0), h(1, 0, 0), u), l(h(0, 1, 0), h(1, 1, 0), u), v), l(l(h(0, 0, 1), h(1, 0, 1), u), l(h(0, 1, 1), h(1, 1, 1), u), v), w);
}
export const noise3 = (x, y, z) => vn3(x * 1.7, y * 1.7, z * 1.7) * 0.62 + vn3(x * 3.9 + 7, y * 3.9, z * 3.9) * 0.28 + vn3(x * 8.3, y * 8.3 + 3, z * 8.3) * 0.1;
// Catmull-Rom で経路を細分化
function crSub(pts, rads, sub) {
  const n = pts.length; if (n < 3 || sub < 2) return [pts, rads];
  const P = [], Rr = [], g = (i) => pts[Math.max(0, Math.min(n - 1, i))];
  const lerpR = (a, b, t) => Array.isArray(a) ? [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t] : a + (b - a) * t;
  for (let i = 0; i < n - 1; i++) for (let k = 0; k < sub; k++) {
    const t = k / sub, t2 = t * t, t3 = t2 * t, p0 = g(i - 1), p1 = g(i), p2 = g(i + 1), p3 = g(i + 2);
    P.push([0, 1, 2].map(j => 0.5 * ((2 * p1[j]) + (-p0[j] + p2[j]) * t + (2 * p0[j] - 5 * p1[j] + 4 * p2[j] - p3[j]) * t2 + (-p0[j] + 3 * p1[j] - 3 * p2[j] + p3[j]) * t3)));
    Rr.push(lerpR(rads[i], rads[i + 1], t));
  }
  P.push(pts[n - 1]); Rr.push(rads[n - 1]); return [P, Rr];
}

// 素材番号（シェーダーで木目・石・金属などを描く）。M(素材, 使い込み0〜1)
export const MAT = { WOODZ: 2, WOODY: 3, WOODX: 4, BARK: 5, STONE: 6, METAL: 7, LEATHER: 8, ROPE: 9, BONE: 10, CLOTH: 11, THATCH: 12, CHAR: 13, SKIN: 14, WET: 15, CRYSTAL: 16, LAVA: 17 };
export const M = (id, wear = 0) => id + Math.min(0.9, Math.max(0, wear) * 0.9);
export class Geo {
  static detail = 1;   // 分割数の倍率（品質・LODで変更）
  constructor() { this.p = []; this.n = []; this.c = []; this.b = []; this.i = []; this.pat = 0; this.fol = 0; }
  static seg(s, min = 3) { return Math.max(min, Math.round(s * Geo.detail)); }
  // 指定範囲の法線を三角形から再計算（同位置の頂点は溶接して継ぎ目を消す）
  smoothRange(v0, i0) {
    const v1 = this.vcount, P = this.p, acc = new Float32Array((v1 - v0) * 3);
    for (let k = i0; k < this.i.length; k += 3) {
      const a = this.i[k], b = this.i[k + 1], c = this.i[k + 2]; if (a < v0 || b < v0 || c < v0) continue;
      const ux = P[b * 3] - P[a * 3], uy = P[b * 3 + 1] - P[a * 3 + 1], uz = P[b * 3 + 2] - P[a * 3 + 2], vx = P[c * 3] - P[a * 3], vy = P[c * 3 + 1] - P[a * 3 + 1], vz = P[c * 3 + 2] - P[a * 3 + 2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      for (const q of [a, b, c]) { const o = (q - v0) * 3; acc[o] += nx; acc[o + 1] += ny; acc[o + 2] += nz; }
    }
    const key = (q) => Math.round(P[q * 3] * 1e3) + ',' + Math.round(P[q * 3 + 1] * 1e3) + ',' + Math.round(P[q * 3 + 2] * 1e3);
    const W = new Map();
    for (let q = v0; q < v1; q++) { const k = key(q), o = (q - v0) * 3; const e = W.get(k); if (e) { e[0] += acc[o]; e[1] += acc[o + 1]; e[2] += acc[o + 2]; } else W.set(k, [acc[o], acc[o + 1], acc[o + 2]]); }
    for (let q = v0; q < v1; q++) {
      const e = W.get(key(q)); let nx = e[0], ny = e[1], nz = e[2]; const l = Math.hypot(nx, ny, nz); if (l < 1e-9) continue;
      nx /= l; ny /= l; nz /= l; const on = this.n; const d = on[q * 3] * nx + on[q * 3 + 1] * ny + on[q * 3 + 2] * nz;
      if (d < 0) { nx = -nx; ny = -ny; nz = -nz; }
      on[q * 3] = nx; on[q * 3 + 1] = ny; on[q * 3 + 2] = nz;
    }
    return this;
  }
  get vcount() { return this.p.length / 3; }
  _col(color, emit = 0) { const a = emit || this.mat || 0; if (Array.isArray(color)) return [color[0], color[1], color[2], a]; const c = hexToRgb(color); return [c[0], c[1], c[2], a]; }
  _push(px, py, pz, nx, ny, nz, col, bone, m, raw = false) {
    if (m) {
      const x = m[0] * px + m[4] * py + m[8] * pz + m[12], y = m[1] * px + m[5] * py + m[9] * pz + m[13], z = m[2] * px + m[6] * py + m[10] * pz + m[14];
      let ax = m[0] * nx + m[4] * ny + m[8] * nz, ay = m[1] * nx + m[5] * ny + m[9] * nz, az = m[2] * nx + m[6] * ny + m[10] * nz;
      const l = Math.hypot(ax, ay, az) || 1; px = x; py = y; pz = z; nx = ax / l; ny = ay / l; nz = az / l;
    }
    this.p.push(px, py, pz); this.n.push(nx, ny, nz); this.c.push(col[0], col[1], col[2], this.fol && col[3] <= 0 ? -0.5 : col[3]); this.b.push(raw ? bone : (bone || 0) * 2 + this.pat);
    if (this.fq) this.fq.push(this._fu || 0, this._fv || 0); // v10：羽の座標（羽軸に沿った位置＋1、左右の位置）
    if (this.uv) this.uv.push(this._u || 0, this._v || 0, this._l || 0); // v12.7：葉の板の画像の座標（u, v, 画像の番号＋1）
    return this.vcount - 1;
  }
  box(w, h, d, color, t, bone = 0, emit = 0) {
    const m = xf(t), col = this._col(color, emit), x = w / 2, y = h / 2, z = d / 2;
    const F = [
      [[1, 0, 0], [[x, -y, -z], [x, y, -z], [x, y, z], [x, -y, z]]], [[-1, 0, 0], [[-x, -y, z], [-x, y, z], [-x, y, -z], [-x, -y, -z]]],
      [[0, 1, 0], [[-x, y, -z], [-x, y, z], [x, y, z], [x, y, -z]]], [[0, -1, 0], [[-x, -y, z], [-x, -y, -z], [x, -y, -z], [x, -y, z]]],
      [[0, 0, 1], [[x, -y, z], [x, y, z], [-x, y, z], [-x, -y, z]]], [[0, 0, -1], [[-x, -y, -z], [-x, y, -z], [x, y, -z], [x, -y, -z]]],
    ];
    for (const [nn, vs] of F) { const s = this.vcount; for (const v of vs) this._push(v[0], v[1], v[2], nn[0], nn[1], nn[2], col, bone, m); this.i.push(s, s + 1, s + 2, s, s + 2, s + 3); }
    return this;
  }
  // 楕円体（jit で有機的な凹凸、cj で色ゆらぎ）
  ellipsoid(rx, ry, rz, color, t, bone = 0, seg = 8, ring = 6, emit = 0, color2 = null, jit = 0, cj = 0) {
    seg = Geo.seg(seg); ring = Geo.seg(ring, 2);
    const m = xf(t), col = this._col(color, emit), col2 = color2 != null ? this._col(color2, emit) : null, s = this.vcount, i0 = this.i.length, seed = rx * 13.1 + ry * 7.7 + rz * 3.3, so = (seed * 0.37) % 50;
    for (let r = 0; r <= ring; r++) {
      const v = r / ring, phi = v * Math.PI, sp = Math.sin(phi), cp = Math.cos(phi);
      for (let k = 0; k <= seg; k++) {
        const th = (k % seg) / seg * Math.PI * 2, x = Math.cos(th) * sp, z = Math.sin(th) * sp, y = cp;
        let f = 1; if (jit) f = 1 + (noise3(x + so, y, z - so) - 0.5) * 2.4 * jit;
        let c = col2 ? (y < -0.15 ? col2 : y < 0.15 ? [(col[0] + col2[0]) / 2, (col[1] + col2[1]) / 2, (col[2] + col2[2]) / 2, col[3]] : col) : col;
        if (cj) { const q = 1 + (hash3(x * 9 + seed, y * 9, z * 9) - 0.5) * cj; c = [c[0] * q, c[1] * q, c[2] * q, c[3]]; }
        this._push(x * rx * f, y * ry * f, z * rz * f, x / rx, y / ry, z / rz, c, bone, m);
      }
    }
    for (let r = 0; r < ring; r++) for (let k = 0; k < seg; k++) { const a = s + r * (seg + 1) + k, b = a + seg + 1; this.i.push(a, b, a + 1, b, b + 1, a + 1); }
    if (jit) this.smoothRange(s, i0);
    return this;
  }
  cyl(rb, rt, h, color, t, bone = 0, seg = 7, emit = 0, cap = true, rbz = null, rtz = null) {
    seg = Geo.seg(seg);
    const m = xf(t), col = this._col(color, emit), s = this.vcount;
    rbz = rbz ?? rb; rtz = rtz ?? rt; const slope = (rb - rt) / h;
    for (let k = 0; k <= seg; k++) { const th = k / seg * Math.PI * 2, c = Math.cos(th), sn = Math.sin(th), l = Math.hypot(1, slope); this._push(c * rb, 0, sn * rbz, c / l, slope / l, sn / l, col, bone, m); this._push(c * rt, h, sn * rtz, c / l, slope / l, sn / l, col, bone, m); }
    for (let k = 0; k < seg; k++) { const a = s + k * 2; this.i.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    if (cap) {
      if (rt > 0.001) { const c0 = this._push(0, h, 0, 0, 1, 0, col, bone, m); const st = this.vcount; for (let k = 0; k <= seg; k++) { const th = k / seg * Math.PI * 2; this._push(Math.cos(th) * rt, h, Math.sin(th) * rtz, 0, 1, 0, col, bone, m); } for (let k = 0; k < seg; k++) this.i.push(c0, st + k + 1, st + k); }
      if (rb > 0.001) { const c0 = this._push(0, 0, 0, 0, -1, 0, col, bone, m); const st = this.vcount; for (let k = 0; k <= seg; k++) { const th = k / seg * Math.PI * 2; this._push(Math.cos(th) * rb, 0, Math.sin(th) * rbz, 0, -1, 0, col, bone, m); } for (let k = 0; k < seg; k++) this.i.push(c0, st + k, st + k + 1); }
    }
    return this;
  }
  // 経路に沿ったチューブ（首・尾・幹・枝）。pts:[[x,y,z],...] rads:[r or [rx,ry]] cols: 色 or 色配列(下面色)
  tube(pts, rads, color, t, bone = 0, seg = 8, color2 = null, capEnd = true, flat = 1) {
    seg = Geo.seg(seg); if (Geo.detail > 1.2 && pts.length >= 3) [pts, rads] = crSub(pts, rads, Geo.detail >= 1.8 ? 3 : 2);
    const m = xf(t), col = this._col(color), col2 = color2 != null ? this._col(color2) : col, n = pts.length, s0 = this.vcount;
    const frames = []; let prevN = [0, 1, 0];
    for (let i = 0; i < n; i++) {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)]; let tx = b[0] - a[0], ty = b[1] - a[1], tz = b[2] - a[2]; const tl = Math.hypot(tx, ty, tz) || 1; tx /= tl; ty /= tl; tz /= tl;
      // 法線 = prevN を接線に直交化
      let nx = prevN[0], ny = prevN[1], nz = prevN[2]; const d = nx * tx + ny * ty + nz * tz; nx -= d * tx; ny -= d * ty; nz -= d * tz; let nl = Math.hypot(nx, ny, nz);
      if (nl < 1e-3) { nx = 1; ny = 0; nz = 0; const d2 = tx; nx -= d2 * tx; ny -= d2 * ty; nz -= d2 * tz; nl = Math.hypot(nx, ny, nz) || 1; }
      nx /= nl; ny /= nl; nz /= nl; const bx = ty * nz - tz * ny, by = tz * nx - tx * nz, bz = tx * ny - ty * nx; prevN = [nx, ny, nz]; frames.push([nx, ny, nz, bx, by, bz]);
    }
    for (let i = 0; i < n; i++) {
      const [nx, ny, nz, bx, by, bz] = frames[i], p = pts[i]; const r = rads[i], ru = Array.isArray(r) ? r[1] : r * flat, rs = Array.isArray(r) ? r[0] : r;
      for (let k = 0; k <= seg; k++) {
        const th = (k % seg) / seg * Math.PI * 2, c = Math.cos(th), sn = Math.sin(th);
        const ox = nx * c * ru + bx * sn * rs, oy = ny * c * ru + by * sn * rs, oz = nz * c * ru + bz * sn * rs;
        const qx = nx * c + bx * sn, qy = ny * c + by * sn, qz = nz * c + bz * sn;
        this._push(p[0] + ox, p[1] + oy, p[2] + oz, qx, qy, qz, c < -0.2 ? col2 : col, bone, m);
      }
    }
    for (let i = 0; i < n - 1; i++) for (let k = 0; k < seg; k++) { const a = s0 + i * (seg + 1) + k, b = a + seg + 1; this.i.push(a, b, a + 1, b, b + 1, a + 1); }
    if (capEnd) { const p = pts[n - 1], q = pts[Math.max(0, n - 2)]; let ax = p[0] - q[0], ay = p[1] - q[1], az = p[2] - q[2]; const al = Math.hypot(ax, ay, az) || 1; // 先端の法線＝チューブの向き（0だと陰影がノイズ状に乱れる）
      const tip = this._push(p[0], p[1], p[2], ax / al, ay / al, az / al, col, bone, m); const st = s0 + (n - 1) * (seg + 1); for (let k = 0; k < seg; k++) this.i.push(st + k, st + k + 1, tip); }
    return this;
  }
  // 草・葉の板（両面）
  blade(w, h, color, t, bone = 0, bend = 0.2, color2 = null) {
    const m = xf(t), col = this._col(color), c2 = color2 != null ? this._col(color2) : [col[0] * 0.6, col[1] * 0.6, col[2] * 0.6, 0], s = this.vcount;
    this._push(-w / 2, 0, 0, 0, 0.3, 1, c2, bone, m); this._push(w / 2, 0, 0, 0, 0.3, 1, c2, bone, m); this._push(w * 0.3, h * 0.55, bend * 0.4, 0, 0.3, 1, col, bone, m); this._push(-w * 0.3, h * 0.55, bend * 0.4, 0, 0.3, 1, col, bone, m); this._push(0, h, bend, 0, 0.3, 1, col, bone, m);
    this.i.push(s, s + 1, s + 2, s, s + 2, s + 3, s + 3, s + 2, s + 4);
    return this;
  }
  // v10：1枚の羽（羽軸に沿って5段×左右）。羽の座標を頂点に持たせ、シェーダーで羽軸・羽枝・毛羽立ち・透け・艶を描く。先端ほど風でたわむ
  feather(w, h, color, t, bone = 0, bend = 0.2, color2 = null, o = {}) {
    if (!this.fq) this.fq = new Array(this.vcount * 2).fill(0);
    const m = xf(t), col = this._col(color), c2 = color2 != null ? this._col(color2) : col, s = this.vcount, rows = 5, asym = o.asym ?? 0.25, curl = o.curl ?? 0.06;
    for (let k = 0; k < rows; k++) {
      const u = k / (rows - 1), half = w / 2 * (u < 0.15 ? 0.35 + u / 0.15 * 0.65 : u > 0.8 ? Math.max(0.12, 1 - (u - 0.8) / 0.2 * 0.88) : 1), y = h * u, z = bend * u * u;
      const cc = [c2[0] + (col[0] - c2[0]) * u, c2[1] + (col[1] - c2[1]) * u, c2[2] + (col[2] - c2[2]) * u, col[3]], mk = bone * 2 + 0.3 + 0.07 * u;
      for (const v of [-1, 0, 1]) { this._fu = 1 + u; this._fv = v; const hw = half * (v < 0 ? 1 - asym : v > 0 ? 1 + asym * 0.4 : 0); this._push(v * hw, y, z + (v === 0 ? 0.004 * w : -Math.abs(v) * curl * w), 0, 0.3, 1, cc, mk, m, true); }
    }
    this._fu = 0; this._fv = 0;
    for (let k = 0; k < rows - 1; k++) { const a = s + k * 3, b = a + 3; this.i.push(a, a + 1, b, a + 1, b + 1, b, a + 1, a + 2, b + 1, a + 2, b + 2, b + 1); }
    return this;
  }
  wedge(w, h, d, color, t, bone = 0) {
    const m = xf(t), col = this._col(color), x = w / 2, z = d / 2;
    const tri = (a, b, c) => { const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2]; let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l; const s = this.vcount; for (const p of [a, b, c]) this._push(p[0], p[1], p[2], nx, ny, nz, col, bone, m); this.i.push(s, s + 1, s + 2); };
    const A = [-x, 0, z], B = [x, 0, z], C = [x, 0, -z], D = [-x, 0, -z], E = [x, h, -z], F = [-x, h, -z];
    tri(A, E, B); tri(A, F, E); tri(D, C, E); tri(D, E, F); tri(A, B, C); tri(A, C, D); tri(B, E, C); tri(A, D, F);
    return this;
  }
  merge(g, t = null, boneOverride = null) {
    const m = xf(t), s = this.vcount;
    for (let k = 0; k < g.vcount; k++) {
      const col = [g.c[k * 4], g.c[k * 4 + 1], g.c[k * 4 + 2], g.c[k * 4 + 3]], raw = g.b[k];
      if (g.fq && !this.fq) this.fq = new Array(this.vcount * 2).fill(0); if (this.fq) { this._fu = g.fq ? g.fq[k * 2] : 0; this._fv = g.fq ? g.fq[k * 2 + 1] : 0; }
      if (g.uv && !this.uv) this.uv = new Array(this.vcount * 3).fill(0); if (this.uv) { this._u = g.uv ? g.uv[k * 3] : 0; this._v = g.uv ? g.uv[k * 3 + 1] : 0; this._l = g.uv ? g.uv[k * 3 + 2] : 0; }
      this._push(g.p[k * 3], g.p[k * 3 + 1], g.p[k * 3 + 2], g.n[k * 3], g.n[k * 3 + 1], g.n[k * 3 + 2], col, boneOverride != null ? boneOverride * 2 + (raw % 2) : raw, m, true);
    }
    this._fu = 0; this._fv = 0; this._u = this._v = this._l = 0; for (const ix of g.i) this.i.push(ix + s);
    return this;
  }
  bounds() {
    let mnx = 1e9, mny = 1e9, mnz = 1e9, mxx = -1e9, mxy = -1e9, mxz = -1e9;
    for (let k = 0; k < this.p.length; k += 3) { const x = this.p[k], y = this.p[k + 1], z = this.p[k + 2]; if (x < mnx) mnx = x; if (y < mny) mny = y; if (z < mnz) mnz = z; if (x > mxx) mxx = x; if (y > mxy) mxy = y; if (z > mxz) mxz = z; }
    const cx = (mnx + mxx) / 2, cy = (mny + mxy) / 2, cz = (mnz + mxz) / 2;
    return { cx, cy, cz, r: Math.hypot(mxx - cx, mxy - cy, mxz - cz), min: [mnx, mny, mnz], max: [mxx, mxy, mxz] };
  }
}
export function withDetail(d, fn) { const o = Geo.detail; Geo.detail = d || 1; try { return fn(); } finally { Geo.detail = o; } }
