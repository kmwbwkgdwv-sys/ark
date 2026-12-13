// 自然物・植生・ランドマークのモデル
import { Geo, noise3, MAT, M } from './engine/geom.js';
import { mulberry32 } from './engine/math.js';
import { shade } from './creatureModels.js';
import { buildTree, TREE_P } from './treeGen.js';

const PI = Math.PI, H = PI / 2;
const arc = (n, f) => Array.from({ length: n }, (_, i) => f(i / (n - 1), i));
const LEAF = [0x3f7a2c, 0x4a8a34, 0x356a26, 0x5a9a3c, 0x2e5e22];

function trunk(g, h, r0, r1, col, bend = 0.3, seed = 1) {
  const R = mulberry32(seed); const pts = arc(6, t => [Math.sin(t * 2.1 + seed) * bend * t, t * h, Math.cos(t * 1.7 + seed) * bend * t * 0.6]);
  const pm = g.mat; g.mat = M(MAT.BARK, 0.5);
  g.tube(pts, arc(6, t => r0 + (r1 - r0) * Math.pow(t, 0.7)), col, null, 0, 9, shade(col, 0.8));
  // 地面に張り出す根（太い根＋細い根）
  const nr = Geo.detail >= 1.4 ? 7 : 4;
  for (let k = 0; k < nr; k++) { const a = k / nr * PI * 2 + R() * 0.6, L = (1.8 + R() * 1.4) * r0, th = r0 * (0.38 + R() * 0.15); g.tube([[0, h * 0.07, 0], [Math.cos(a) * L * 0.55, 0.12, Math.sin(a) * L * 0.55], [Math.cos(a + 0.2) * L, -0.02, Math.sin(a + 0.2) * L], [Math.cos(a + 0.35) * L * 1.35, -0.18, Math.sin(a + 0.35) * L * 1.35]], [th, th * 0.65, th * 0.35, th * 0.08], shade(col, 0.88), null, 0, 6); }
  g.mat = pm;
  return pts;
}
// 葉の板（外向き法線で「葉の塊」として自然に陰影がつく）
function leaves(g, cx, cy, cz, rx, ry, rz, col, R, dens = 1) {
  const cnt = Math.max(10, Math.min(110, Math.round(rx * rz * 20 * (Geo.detail - 0.4) * dens)));
  const base = [((col >> 16) & 255) / 255, ((col >> 8) & 255) / 255, (col & 255) / 255];
  for (let k = 0; k < cnt; k++) {
    let ux = R() * 2 - 1, uy = R() * 1.6 - 0.5, uz = R() * 2 - 1; const ul = Math.hypot(ux, uy, uz) || 1; ux /= ul; uy /= ul; uz /= ul;
    const f = 0.86 + R() * 0.17, px = cx + ux * rx * f, py = cy + uy * ry * f, pz = cz + uz * rz * f;
    let ax = R() - 0.5, ay = R() - 0.5, az = R() - 0.5; let t1x = uy * az - uz * ay, t1y = uz * ax - ux * az, t1z = ux * ay - uy * ax; const tl = Math.hypot(t1x, t1y, t1z) || 1; t1x /= tl; t1y /= tl; t1z /= tl;
    const t2x = uy * t1z - uz * t1y, t2y = uz * t1x - ux * t1z, t2z = ux * t1y - uy * t1x;
    const sz = Math.max(0.11, Math.min(0.32, rx * 0.17)) * (0.75 + R() * 0.5), w = sz * 0.6, lift = sz * 0.16;
    const q = (0.78 + R() * 0.34) * (0.85 + Math.max(0, uy) * 0.25); const c = [base[0] * q, base[1] * q * (0.96 + R() * 0.08), base[2] * q, 0];
    const cd = [c[0] * 0.75, c[1] * 0.8, c[2] * 0.75, 0];
    const s0 = g.vcount;
    g._push(px - t1x * sz, py - t1y * sz, pz - t1z * sz, ux, uy, uz, cd, 0, null);
    g._push(px + t2x * w + ux * lift, py + t2y * w + uy * lift, pz + t2z * w + uz * lift, ux, uy, uz, c, 0, null);
    g._push(px + t1x * sz, py + t1y * sz, pz + t1z * sz, ux, uy, uz, c, 0, null);
    g._push(px - t2x * w + ux * lift, py - t2y * w + uy * lift, pz - t2z * w + uz * lift, ux, uy, uz, c, 0, null);
    g.i.push(s0, s0 + 1, s0 + 2, s0, s0 + 2, s0 + 3);
  }
}
function canopyBlob(g, x, y, z, r, cols, seed, n = 6, flat = 0.75, ld = 1) {
  const R = mulberry32(seed); g.fol = 1;
  for (let k = 0; k < n; k++) {
    const a = R() * PI * 2, d = R() * r * 0.55, rr = r * (0.45 + R() * 0.35); const c = cols[Math.floor(R() * cols.length)];
    const bx = x + Math.cos(a) * d, by = y + (R() - 0.3) * r * 0.45, bz = z + Math.sin(a) * d;
    g.ellipsoid(rr, rr * flat, rr, c, { x: bx, y: by, z: bz }, 0, 8, 6, 0, shade(c, 0.7), 0.22, 0.3);
    if (Geo.detail >= 1.4) leaves(g, bx, by, bz, rr, rr * flat, rr, c, R, ld);
  }
  g.fol = 0;
}
// 上向きの面に苔・土の色をのせる
function tintTop(g, v0, col, thr = 0.55, amt = 0.75, sc = 1.3) {
  const c = [((col >> 16) & 255) / 255, ((col >> 8) & 255) / 255, (col & 255) / 255];
  for (let q = v0; q < g.vcount; q++) {
    const ny = g.n[q * 3 + 1]; if (ny < thr - 0.2) continue;
    const k = Math.min(1, Math.max(0, (ny - thr) / 0.3)) * Math.min(1, Math.max(0, noise3(g.p[q * 3] * sc, g.p[q * 3 + 1] * sc, g.p[q * 3 + 2] * sc) * 2.2 - 0.55)) * amt;
    for (let j = 0; j < 3; j++) g.c[q * 4 + j] += (c[j] - g.c[q * 4 + j]) * k;
  }
}

export function buildNode(type, variant = 0) {
  if (Geo.folCards && (TREE_P[type] || type === 'palm')) return buildTree(type, variant); // v12.7：枝分かれから自動生成した木（葉の画像が使えない時は以前の形）
  const g = new Geo();
  switch (type) {
    case 'oak': { trunk(g, 4.2, 0.4, 0.22, 0x6a4a2e, 0.35, 3); for (let k = 0; k < 4; k++) { const a = k * 1.7; g.tube([[0, 3.0, 0], [Math.cos(a) * 1.2, 4.0, Math.sin(a) * 1.2], [Math.cos(a) * 1.9, 4.6, Math.sin(a) * 1.9]], [0.16, 0.1, 0.05], 0x5a3e26, null, 0, 5); } canopyBlob(g, 0, 5.0, 0, 2.6, LEAF, 11, 9); break; }
    case 'redwood': { trunk(g, 22, 1.15, 0.35, 0x7a3f22, 0.5, 7); for (let k = 0; k < 8; k++) { const y = 10 + k * 1.6, a = k * 2.3, L = 3.2 - k * 0.25; g.tube([[0, y, 0], [Math.cos(a) * L, y + 0.6, Math.sin(a) * L]], [0.18, 0.05], 0x5a3020, null, 0, 4); canopyBlob(g, Math.cos(a) * L * 0.8, y + 0.8, Math.sin(a) * L * 0.8, 2.2 - k * 0.12, [0x2f5e2a, 0x386b30, 0x2a5426], 20 + k, 4, 0.45, 0.3); } canopyBlob(g, 0, 22.5, 0, 2.0, [0x2f5e2a, 0x386b30], 9, 4, 0.8); break; }
    case 'palm': { const pts = arc(7, t => [Math.sin(t * 1.4) * 1.3 * t, t * 7, 0]); for (let i = 0; i < 6; i++) g.tube([pts[i], pts[i + 1]], [0.26 - i * 0.015, 0.25 - i * 0.015], i % 2 ? 0x8a6a42 : 0x7a5a36, null, 0, 7, null, false); const top = pts[6];
      g.fol = 1; for (let k = 0; k < 9; k++) { const a = k / 9 * PI * 2; let px = top[0], py = top[1], pz = top[2]; for (let s = 0; s < 4; s++) { const dx = Math.cos(a) * 0.75, dz = Math.sin(a) * 0.75, dy = 0.25 - s * 0.32; g.blade(0.55 - s * 0.08, 0.85, s % 2 ? 0x5a9a3a : 0x4e8c34, { x: px, y: py, z: pz, ry: -a + H, rx: H - 0.2 - s * 0.3 }, 0, 0.05); px += dx; py += dy; pz += dz; } } g.fol = 0;
      for (let k = 0; k < 4; k++) g.ellipsoid(0.16, 0.18, 0.16, 0x5a3a1a, { x: top[0] + Math.cos(k * 1.6) * 0.3, y: top[1] - 0.35, z: top[2] + Math.sin(k * 1.6) * 0.3 }, 0, 6, 4); break; }
    case 'pine': { g.mat = M(MAT.BARK, 0.5); g.tube([[0, -0.2, 0], [0, 8.5, 0]], [0.32, 0.08], 0x5a3e28, null, 0, 7); g.mat = 0; g.fol = 1; const L = Geo.detail >= 1.4 ? 9 : 6; for (let k = 0; k < L; k++) { const t = k / (L - 1), y = 1.5 + t * 5.9, r = 2.35 - t * 1.85; g.cyl(r, 0.12, 1.7 - t * 0.3, k % 2 ? 0x2c5a3a : 0x264f34, { y, ry: k * 0.7 }, 0, 11); g.cyl(r * 0.9, 0.1, 0.5, 0xeef2f6, { y: y + 0.85, ry: k * 0.7 }, 0, 11); } g.fol = 0; g.cyl(0.4, 0.02, 1.0, 0xeef2f6, { y: 8.3 }, 0, 8); break; }
    case 'birch': { trunk(g, 6.5, 0.24, 0.1, 0xe8e4dc, 0.25, 5); for (let k = 0; k < 7; k++) g.box(0.26, 0.06, 0.26, 0x2a2622, { y: 0.8 + k * 0.8, ry: k }); canopyBlob(g, 0, 6.6, 0, 1.9, [0x9ab84a, 0x8aa83c, 0xa8c05a], 13, 7, 0.9); break; }
    case 'deadtree': { trunk(g, 5, 0.35, 0.08, 0x3a3028, 0.45, 9); for (let k = 0; k < 5; k++) { const a = k * 1.3, y = 2 + k * 0.6; g.tube([[0, y, 0], [Math.cos(a) * 1.2, y + 0.9, Math.sin(a) * 1.2], [Math.cos(a) * 1.9, y + 1.1, Math.sin(a) * 1.9]], [0.12, 0.06, 0.02], 0x3a3028, null, 0, 4); } break; }
    case 'swamptree': { g.tube(arc(5, t => [Math.sin(t * 2) * 0.3, 1.2 + t * 6.5, 0]), arc(5, t => 0.75 - t * 0.4), 0x4a3a26, null, 0, 9, 0x3a2a18); for (let k = 0; k < 7; k++) { const a = k / 7 * PI * 2; g.tube([[0, 2.0, 0], [Math.cos(a) * 1.2, 1.4, Math.sin(a) * 1.2], [Math.cos(a) * 2.0, -0.3, Math.sin(a) * 2.0]], [0.2, 0.15, 0.1], 0x4a3a26, null, 0, 5); }
      canopyBlob(g, 0, 8.2, 0, 3.6, [0x3e5a28, 0x4a6a30, 0x35502a], 17, 8, 0.55); g.fol = 1; for (let k = 0; k < 10; k++) { const a = k * 2.2, d = 1.5 + (k % 3); g.blade(0.25, 2.2, 0x6a7a50, { x: Math.cos(a) * d, y: 7.6, z: Math.sin(a) * d, rx: PI, ry: a }, 0, 0.1, 0x8a9a70); } g.fol = 0; break; }
    case 'bush': { const R = mulberry32(5); g.fol = 1; for (let k = 0; k < 6; k++) { const a = R() * 6.28, d = R() * 0.5, rx = 0.55 + R() * 0.3, ry = 0.45 + R() * 0.2, rz = 0.55 + R() * 0.3, bx = Math.cos(a) * d, by = 0.45 + R() * 0.25, bz = Math.sin(a) * d; g.ellipsoid(rx, ry, rz, LEAF[k % 5], { x: bx, y: by, z: bz }, 0, 7, 5, 0, shade(LEAF[k % 5], 0.7), 0.2, 0.3); if (Geo.detail >= 1.4) leaves(g, bx, by, bz, rx, ry, rz, LEAF[k % 5], R, 1.6); } g.fol = 0;
      for (let k = 0; k < 16; k++) { const a = k * 2.4, h = 0.35 + (k % 4) * 0.15, r = 0.75 + (k % 3) * 0.1; const col = [0x3050c0, 0xc03040, 0x6040a0, 0xe08020][k % 4]; g.ellipsoid(0.07, 0.07, 0.07, col, { x: Math.cos(a) * r, y: h, z: Math.sin(a) * r }, 0, 5, 3); } break; }
    case 'rock': { g.mat = M(MAT.STONE, 0.7); g.ellipsoid(1.45, 0.95, 1.2, 0x86837c, { y: 0.3, ry: 0.4 }, 0, 11, 8, 0, 0x6a6760, 0.26, 0.25); g.ellipsoid(0.9, 0.7, 0.9, 0x96938a, { x: 0.9, y: 0.25, z: 0.3 }, 0, 9, 6, 0, null, 0.24, 0.2); g.ellipsoid(0.5, 0.35, 0.45, 0x7e7b74, { x: -1.1, y: 0.05, z: 0.6 }, 0, 7, 5, 0, null, 0.25, 0.2); tintTop(g, 0, 0x4f6e32, 0.55, 0.85); break; }
    case 'metal': { // 鉄鉱石：黒っぽい岩に赤さびの筋と銀色に光る鉱脈
      g.mat = M(MAT.STONE, 0.4); const v0 = g.vcount; g.ellipsoid(1.55, 1.15, 1.35, 0x4e4a46, { y: 0.4 }, 0, 12, 9, 0, 0x3a3634, 0.26, 0.2); g.ellipsoid(0.85, 0.65, 0.75, 0x48443f, { x: -1.2, y: 0.2, z: 0.4 }, 0, 9, 7, 0, null, 0.25, 0.2);
      for (let q = v0; q < g.vcount; q++) { const x = g.p[q * 3], y = g.p[q * 3 + 1], z = g.p[q * 3 + 2]; const r = noise3(x * 1.6 + 3, y * 2.2, z * 1.6); if (r > 0.6) { const k = Math.min(1, (r - 0.6) * 4); g.c[q * 4] += (0.62 - g.c[q * 4]) * k; g.c[q * 4 + 1] += (0.3 - g.c[q * 4 + 1]) * k; g.c[q * 4 + 2] += (0.14 - g.c[q * 4 + 2]) * k; } }
      g.mat = M(MAT.METAL, 0.55); for (let k = 0; k < 14; k++) { const a = k * 2.4, yy = 0.2 + (k % 4) * 0.3; const rr = 1.38 * Math.sqrt(Math.max(0.05, 1 - ((yy - 0.4) / 1.15) ** 2)); g.ellipsoid(0.16 + (k % 3) * 0.05, 0.1, 0.2, k % 3 ? 0xc8ccd4 : 0xe0b060, { x: Math.sin(a) * rr, y: yy, z: Math.cos(a) * rr * 0.88, ry: a, rx: 0.4 }, 0, 6, 4, 0.35); }
      break; }
    case 'abyssite': { // 深淵鉱石：黒い岩から紫に光る結晶が突き出す
      g.mat = M(MAT.STONE, 0.6); g.ellipsoid(1.3, 0.85, 1.2, 0x1c1a20, { y: 0.3 }, 0, 8, 5, 0, null, 0.28); g.ellipsoid(0.8, 0.6, 0.9, 0x24202a, { x: 0.6, y: 0.5, z: -0.3 }, 0, 7, 4, 0, null, 0.25);
      for (let k = 0; k < 9; k++) { const a = k * 2.4, t = 0.2 + (k % 3) * 0.22; g.mat = M(MAT.CRYSTAL, 0.85); g.cyl(0.16 + (k % 2) * 0.06, 0.02, 0.9 + (k % 4) * 0.4, k % 3 ? 0x9a50e8 : 0xc080ff, { x: Math.cos(a) * 0.5, y: 0.6, z: Math.sin(a) * 0.5, rx: Math.sin(a) * t, rz: -Math.cos(a) * t }, 0, 6, 0); }
      g.mat = 0; break; }
    case 'obsidian': { g.mat = M(MAT.STONE, 0.7); g.ellipsoid(1.2, 0.8, 1.1, 0x2a2622, { y: 0.3 }, 0, 7, 5, 0, null, 0.25); for (let k = 0; k < 6; k++) g.cyl(0.25, 0.02, 1.2 + (k % 3) * 0.3, 0x0e0e14, { x: (k - 2.5) * 0.35, y: 0.4, z: Math.sin(k) * 0.3, rz: (k - 2.5) * 0.25, rx: Math.cos(k) * 0.2 }, 0, 5); break; }
    case 'crystal': { g.ellipsoid(0.9, 0.45, 0.9, 0x6a6a72, { y: 0.1 }, 0, 7, 4, 0, null, 0.2); for (let k = 0; k < 8; k++) g.cyl(0.18, 0.02, 1.0 + (k % 3) * 0.55, k % 2 ? 0x7fe8ff : 0xa0f0ff, { x: Math.sin(k) * 0.4, z: Math.cos(k * 1.7) * 0.4, rz: Math.sin(k * 2) * 0.45, rx: Math.cos(k) * 0.45 }, 0, 6, 0.6); break; }
    case 'oil': { g.mat = M(MAT.STONE, 0.7); g.ellipsoid(1.2, 0.6, 1.0, 0x3a3430, { y: 0.2 }, 0, 8, 5, 0, null, 0.2); g.cyl(1.5, 1.5, 0.05, 0x050505, { y: 0.02 }, 0, 14); g.ellipsoid(0.3, 0.05, 0.3, 0x3a2a5a, { x: 0.6, y: 0.06 }, 0, 6, 3, 0.2); break; }
    case 'pebble': { g.mat = M(MAT.STONE, 0.7); g.ellipsoid(0.32, 0.18, 0.28, 0x8a8882, { y: 0.08 }, 0, 8, 5, 0, null, 0.2); g.ellipsoid(0.18, 0.12, 0.2, 0x9a978f, { x: 0.3, y: 0.05, z: 0.1 }, 0, 5, 3, 0, null, 0.2); break; }
    case 'fiberplant': { for (let k = 0; k < 12; k++) g.blade(0.12, 1.1 + (k % 3) * 0.25, k % 2 ? 0x7aa040 : 0x6a9a3a, { ry: k * 0.52, rx: 0.15 }, 0, 0.35); for (let k = 0; k < 4; k++) g.ellipsoid(0.05, 0.12, 0.05, 0xc8b070, { x: Math.cos(k * 1.6) * 0.1, y: 1.4, z: Math.sin(k * 1.6) * 0.1 }, 0, 4, 3); break; }
  }
  return g;
}

// 足元の植生（インスタンス・草シェーダー）
export function buildDecor(type) {
  const g = new Geo(); if (['grass', 'grassTall', 'snowgrass', 'dryg', 'fern', 'reed'].includes(type)) g.fol = 1;
  switch (type) {
    case 'turf': case 'turfF': { // 地面に沿って生える細かい草の敷物（4m四方・法線は上向きで地面となじむ）
      const R = mulberry32(type === 'turf' ? 11 : 23), n = type === 'turf' ? 230 : 95;
      const cb = type === 'turf' ? [0.25, 0.42, 0.17] : [0.2, 0.33, 0.14], ct = type === 'turf' ? [0.5, 0.66, 0.3] : [0.4, 0.55, 0.26];
      for (let k = 0; k < n; k++) {
        const x = (R() * 2 - 1) * 2.1, z = (R() * 2 - 1) * 2.1, h = 0.16 + R() * R() * 0.5, w = 0.028 + R() * 0.022, fa = R() * PI, la = R() * PI * 2, lean = (R() - 0.3) * 0.45;
        const px = -Math.sin(fa), pz = Math.cos(fa), dx = Math.cos(la) * lean * h, dz = Math.sin(la) * lean * h, v = 0.85 + R() * 0.3, y2 = R() < 0.25 ? 1.12 : 1;
        const B = [cb[0] * v, cb[1] * v, cb[2] * v, -0.75], M = [(cb[0] + ct[0]) * 0.5 * v, (cb[1] + ct[1]) * 0.5 * v, (cb[2] + ct[2]) * 0.5 * v * 0.95, -0.75], T = [ct[0] * v * y2, ct[1] * v, ct[2] * v, -0.75];
        const s0 = g.vcount, nx = px * 0.12, nz = pz * 0.12;
        g._push(x - px * w, 0, z - pz * w, nx, 1, nz, B, 0, null); g._push(x + px * w, 0, z + pz * w, nx, 1, nz, B, 0, null);
        g._push(x - px * w * 0.7 + dx * 0.45, h * 0.55, z - pz * w * 0.7 + dz * 0.45, nx, 1, nz, M, 0, null); g._push(x + px * w * 0.7 + dx * 0.45, h * 0.55, z + pz * w * 0.7 + dz * 0.45, nx, 1, nz, M, 0, null);
        g._push(x + dx, h, z + dz, nx, 1, nz, T, 0, null);
        g.i.push(s0, s0 + 1, s0 + 3, s0, s0 + 3, s0 + 2, s0 + 2, s0 + 3, s0 + 4);
      }
      break; }
    case 'dune': {
      const R=mulberry32(862); g.fol=1;
      for(let k=0;k<34;k++) {
        const a=k*2.39996, r=.23*Math.sqrt(R()), dry=R()<.23;
        g.blade(.022+R()*.037,.18+.42*R(),dry?0xbda15c:shade(0x899449,.85+R()*.42),
          {x:Math.sin(a)*r,z:Math.cos(a)*r,ry:a,rx:.1+1.6*r},0,.08+R()*.26,dry?0x84622c:0x3b5022);
      }
      break;
    }
    case 'grass': for (let k = 0; k < 9; k++) { const a = k / 9 * PI * 2; g.blade(0.09, 0.45 + (k % 3) * 0.15, 0x6aa040, { x: Math.cos(a) * 0.12, z: Math.sin(a) * 0.12, ry: a, rx: 0.25 }, 0, 0.18, 0x3a6024); } break;
    case 'grassW': for (let k = 0; k < 8; k++) { const a = k / 8 * PI * 2 + 0.3, h = 0.75 + (k % 4) * 0.18; g.blade(0.05, h, 0xa4b058, { x: Math.cos(a) * 0.09, z: Math.sin(a) * 0.09, ry: a, rx: 0.12 + (k % 3) * 0.08 }, 0, 0.25, 0x5a7030); if (k % 2) g.ellipsoid(0.022, 0.07, 0.022, 0xc8b878, { x: Math.cos(a) * (0.09 + h * 0.15), y: h * 0.98, z: Math.sin(a) * (0.09 + h * 0.15) }, 0, 4, 3); } break;
    case 'clover': g.fol = 1; for (let k = 0; k < 14; k++) { const a = k * 2.4, d = 0.05 + (k % 5) * 0.06; g.blade(0.16, 0.12, k % 3 ? 0x4e8a34 : 0x5a9a3c, { x: Math.cos(a) * d, z: Math.sin(a) * d, ry: a, rx: 1.25 }, 0, 0.02, 0x3a6a26); } break;
    case 'grassTall': for (let k = 0; k < 7; k++) { const a = k / 7 * PI * 2; g.blade(0.1, 0.9 + (k % 3) * 0.25, 0x8aa848, { x: Math.cos(a) * 0.1, z: Math.sin(a) * 0.1, ry: a, rx: 0.2 }, 0, 0.3, 0x4a6a28); } break;
    case 'snowgrass': for (let k = 0; k < 6; k++) { const a = k / 6 * PI * 2; g.blade(0.07, 0.35 + (k % 2) * 0.1, 0xb8c0a0, { x: Math.cos(a) * 0.08, z: Math.sin(a) * 0.08, ry: a, rx: 0.3 }, 0, 0.12, 0x8a907a); } break;
    case 'dryg': for (let k = 0; k < 6; k++) { const a = k / 6 * PI * 2; g.blade(0.07, 0.4, 0x8a7a50, { x: Math.cos(a) * 0.08, z: Math.sin(a) * 0.08, ry: a, rx: 0.4 }, 0, 0.15, 0x5a4a30); } break;
    case 'flowerR': case 'flowerY': case 'flowerW': case 'flowerP': {
      const col = { flowerR: 0xe03040, flowerY: 0xf0c830, flowerW: 0xf0f0f0, flowerP: 0xa050d0 }[type];
      for (let f = 0; f < 3; f++) { const x = (f - 1) * 0.18, z = Math.sin(f * 2) * 0.12, h = 0.35 + f * 0.1; g.cyl(0.012, 0.01, h, 0x4a8a30, { x, z }, 0, 4, 0, false); for (let k = 0; k < 5; k++) { const a = k / 5 * PI * 2; g.ellipsoid(0.05, 0.015, 0.03, col, { x: x + Math.cos(a) * 0.045, y: h, z: z + Math.sin(a) * 0.045, ry: -a }, 0, 5, 3); } g.ellipsoid(0.025, 0.02, 0.025, 0xe0a020, { x, y: h + 0.01, z }, 0, 5, 3); g.blade(0.08, 0.2, 0x4a8a30, { x, z, ry: f, rx: 0.8 }, 0, 0.05); }
      break; }
    case 'fern': {
      // 根元から弧を描く葉軸と左右の小葉。先端に向かって細くする。
      const R = mulberry32(368);
      for(let k=0;k<8;k++){
        const angle=k*2.39996, x=Math.cos(angle), z=Math.sin(angle);
        const reach=.34+.52*R(), height=.35+.31*R(), bend=.16+.25*reach;
        const pt=(t,w=0,drop=0)=>[x*reach*t-z*w,height*1.68*t-bend*t*t*1.65-drop,z*reach*t+x*w];
        const col=k%2 ? [.26,.46,.16] : [.37,.55,.21];
        const push=(p,v)=>g._push(...p,-x*.27,.92,-z*.27,[col[0]*v,col[1]*v,col[2]*v,0],0,null);
        for(let j=0;j<=6;j++){
          const t=j/6, i=g.vcount, v=.36+.55*t;
          push(pt(t,-.012),v); push(pt(t,.012),v);
          if(j) g.i.push(i-2,i,i-1,i-1,i,i+1);
        }
        for(let j=1;j<=6;j++)for(const sign of [-1,1]){
          const t=j*.138, i=g.vcount, len=(.055+.14*Math.sin(t*PI))*sign;
          push(pt(t-.075),.38+.48*t);push(pt(t+.1),.49+.53*t);
          push(pt(t+.2,len*.73,.03),.84+.15*t);push(pt(t+.19,len,.075),.98+.08*t);
          g.i.push(i,i+1,i+2,i,i+2,i+3);
        }
      }
      break;
    }
    case 'reed': for (let k = 0; k < 6; k++) { const x = Math.cos(k * 2.3) * 0.2, z = Math.sin(k * 2.3) * 0.2, h = 1.3 + (k % 3) * 0.3; g.blade(0.07, h, 0x6a8a3a, { x, z, ry: k, rx: 0.08 }, 0, 0.15); if (k % 2) g.cyl(0.035, 0.035, 0.22, 0x5a3a20, { x, y: h * 0.85, z }, 0, 5); } break;
    case 'mushroom': for (let k = 0; k < 3; k++) { const x = (k - 1) * 0.15, z = Math.cos(k * 2) * 0.1, h = 0.12 + k * 0.05, col = k % 2 ? 0xc84030 : 0xd8b890; g.cyl(0.025, 0.02, h, 0xe8e0d0, { x, z }, 0, 5, 0, false); g.ellipsoid(0.07 + k * 0.01, 0.04, 0.07 + k * 0.01, col, { x, y: h, z }, 0, 7, 4); } break;
    case 'shell': g.ellipsoid(0.08, 0.03, 0.06, 0xf0e0d0, { y: 0.01 }, 0, 6, 3); g.ellipsoid(0.05, 0.025, 0.07, 0xe8b8a0, { x: 0.15, y: 0.01, z: 0.05, ry: 1 }, 0, 6, 3); break;
    case 'stick': g.mat = M(MAT.BARK, 0.5); g.tube([[-0.5, 0.05, 0], [0, 0.07, 0.05], [0.55, 0.04, -0.05]], [0.05, 0.045, 0.03], 0xa8987a, null, 0, 5); break;
    case 'smallrock': g.mat = M(MAT.STONE, 0.6); g.ellipsoid(0.22, 0.12, 0.18, 0x8a8780, { y: 0.03 }, 0, 6, 4, 0, null, 0.25, 0.2); g.ellipsoid(0.12, 0.08, 0.1, 0x7a7770, { x: 0.22, y: 0.02 }, 0, 5, 3, 0, null, 0.25); break;
    case 'darkrock': g.mat = M(MAT.STONE, 0.3); g.ellipsoid(0.25, 0.14, 0.2, 0x3a3430, { y: 0.03 }, 0, 6, 4, 0, null, 0.3, 0.2); break;
    case 'lily': for (let k = 0; k < 3; k++) { g.cyl(0.35 - k * 0.08, 0.35 - k * 0.08, 0.02, 0x3a7a30, { x: (k - 1) * 0.6, z: Math.sin(k * 2) * 0.4 }, 0, 10); } g.ellipsoid(0.08, 0.06, 0.08, 0xf0b0d0, { y: 0.05 }, 0, 6, 4); break;
    // 下草・倒木など（原生林の密度を出す）
    case 'shrub': { const R = mulberry32(13); g.fol = 1; for (let k = 0; k < 5; k++) { const a = R() * 6.28, d = R() * 0.35, rx = 0.32 + R() * 0.2, ry = 0.26 + R() * 0.15, bx = Math.cos(a) * d, bz = Math.sin(a) * d, by = 0.25 + R() * 0.25, col = LEAF[(k + 1) % 5]; g.ellipsoid(rx * 0.7, ry * 0.7, rx * 0.75, shade(col, 0.8), { x: bx, y: by, z: bz }, 0, 7, 5, 0, shade(col, 0.55), 0.3, 0.5); for (let q = 0; q < 16; q++) { const aa = R() * 6.28; g.blade(0.09, 0.2, shade(col, 0.9 + R() * 0.2), { x: bx + Math.cos(aa) * rx * 0.9, y: by + (R() - 0.3) * ry, z: bz + Math.sin(aa) * rx * 0.9, ry: -aa + H, rx: 0.9 + R() * 0.6 }, 0, 0.1); } } g.fol = 0; g.mat = M(MAT.BARK, 0.5); for (let k = 0; k < 3; k++) g.tube([[0, 0, 0], [Math.cos(k * 2) * 0.12, 0.25, Math.sin(k * 2) * 0.12]], [0.025, 0.012], 0x4a3626, null, 0, 5); g.mat = 0; break; }
    case 'stump': { g.mat = M(MAT.BARK, 0.7); g.tube([[0, -0.1, 0], [0.02, 0.35, 0], [0.03, 0.62, 0.01]], [0.42, 0.37, 0.34], 0x5a4030, null, 0, 10, 0x4a3020, false); for (let k = 0; k < 6; k++) { const a = k / 6 * PI * 2 + 0.3, L = 0.9 + (k % 3) * 0.25; g.tube([[0, 0.25, 0], [Math.cos(a) * 0.45, 0.1, Math.sin(a) * 0.45], [Math.cos(a + 0.2) * L, -0.05, Math.sin(a + 0.2) * L]], [0.17, 0.1, 0.03], 0x5a4030, null, 0, 6); }
      g.mat = M(MAT.WOODY, 0.8); g.cyl(0.33, 0.33, 0.03, 0xb08a5a, { y: 0.62 }, 0, 12); g.mat = 0; g.ellipsoid(0.3, 0.05, 0.25, 0x4a7a30, { x: 0.1, y: 0.42, z: 0.32 }, 0, 6, 3, 0, null, 0.3); for (let k = 0; k < 3; k++) g.ellipsoid(0.04, 0.025, 0.04, 0xd8b890, { x: -0.3 + k * 0.05, y: 0.2 + k * 0.06, z: 0.3 }, 0, 6, 3); break; }
    case 'branch': { g.mat = M(MAT.BARK, 0.7); g.tube([[-1.1, 0.06, 0], [-0.2, 0.08, 0.1], [0.9, 0.05, -0.05]], [0.07, 0.06, 0.03], 0x4a3828, null, 0, 6); for (let k = 0; k < 4; k++) { const x = -0.7 + k * 0.45, s2 = k % 2 ? 1 : -1; g.tube([[x, 0.07, 0], [x + 0.25, 0.12, s2 * 0.35], [x + 0.4, 0.1, s2 * 0.55]], [0.025, 0.015, 0.006], 0x4a3828, null, 0, 4); } g.mat = 0; g.fol = 1; for (let k = 0; k < 5; k++) g.blade(0.07, 0.12, 0x7a6a2a, { x: -0.5 + k * 0.3, y: 0.1, z: (k % 2 - 0.5) * 0.4, rx: H, ry: k }, 0, 0); g.fol = 0; break; }
    case 'mossrock': { g.mat = M(MAT.STONE, 0.9); g.ellipsoid(0.55, 0.35, 0.45, 0x7a776e, { y: 0.12, ry: 0.4 }, 0, 9, 6, 0, 0x5a5850, 0.25, 0.3); g.ellipsoid(0.32, 0.22, 0.3, 0x86837a, { x: 0.5, y: 0.05, z: 0.2 }, 0, 7, 5, 0, null, 0.25, 0.3); tintTop(g, 0, 0x4f6e32, 0.45, 0.9); g.mat = 0; break; }
    case 'sapling': { g.mat = M(MAT.BARK, 0.4); g.tube([[0, 0, 0], [0.04, 0.9, 0.02], [0.02, 1.6, 0]], [0.035, 0.025, 0.012], 0x6a5038, null, 0, 6); g.mat = 0; g.fol = 1; const R = mulberry32(21); for (let k = 0; k < 14; k++) { const a = R() * 6.28, y = 0.9 + R() * 0.8; g.blade(0.12, 0.2, LEAF[k % 5], { x: Math.cos(a) * 0.18, y, z: Math.sin(a) * 0.18, ry: -a + H, rx: 0.6 + R() * 0.6 }, 0, 0.1); } g.fol = 0; break; }
    case 'deadleaves': { g.fol = 1; const R = mulberry32(31); for (let k = 0; k < 18; k++) { const a = R() * 6.28, d = R() * 1.0, col = [0x7a5a2a, 0x8a6a30, 0x5a4a28, 0x6a7a30][k % 4]; g.blade(0.06, 0.09, col, { x: Math.cos(a) * d, y: 0.012, z: Math.sin(a) * d, rx: H - 0.1, ry: R() * 6.28 }, 0, 0); } g.fol = 0; break; }
    case 'log': g.mat = M(MAT.BARK, 0.8); g.tube([[-1.6, 0.25, 0], [0, 0.28, 0.1], [1.7, 0.22, -0.05]], [0.28, 0.26, 0.24], 0x5a4030, null, 0, 8, 0x4a3020); g.ellipsoid(0.9, 0.12, 0.3, 0x4a7a30, { y: 0.48 }, 0, 6, 3, 0, null, 0.3); break;
  }
  return g;
}

// ランドマーク（地点ごとに乱数で変化）
export function buildLandmark(type, seed = 1) {
  const g = new Geo(), R = mulberry32(seed), cols = [];
  const stone = (b = 1) => [0.62 * b, 0.6 * b, 0.55 * b];
  const moss = (c) => [c[0] * 0.75, c[1] * 0.9, c[2] * 0.6];
  const col = (x, z, r, h) => cols.push({ x, z, r, h });
  const decks = [], deck = (x, z, hx, hz, top) => decks.push({ x, z, hx, hz, top }); // v7.2：上に乗れる床（神殿の段など）
  switch (type) {
    case 'temple': {
      for (let k = 0; k < 4; k++) { g.box(20 - k * 3.2, 0.7, 16 - k * 3.2, stone(0.9 + k * 0.04), { y: 0.35 + k * 0.7 }); deck(0, 0, (20 - k * 3.2) / 2, (16 - k * 3.2) / 2, 0.7 * (k + 1)); }
      const top = 2.8;
      for (let i = 0; i < 6; i++) for (const s of [-1, 1]) { const x = (i - 2.5) * 2.4, z = s * 3.6, broken = R() < 0.35, h = broken ? 1.5 + R() * 2 : 6; for (let k = 0; k < (broken ? 2 : 4); k++) g.cyl(0.55, 0.5, h / (broken ? 2 : 4), k % 2 ? stone(0.95) : stone(1.02), { x, y: top + k * h / (broken ? 2 : 4), z }, 0, 10); g.box(1.4, 0.35, 1.4, stone(0.85), { x, y: top + 0.17, z }); if (!broken) g.box(1.3, 0.4, 1.3, stone(0.9), { x, y: top + h, z }); col(x, z, 0.6, top + h); }
      g.box(12.5, 0.6, 1.4, stone(1.0), { y: top + 6.3, z: 3.6 }); g.box(5, 0.6, 1.4, stone(0.95), { x: -3.5, y: top + 6.3, z: -3.6 });
      for (let k = 0; k < 8; k++) { const x = (R() - 0.5) * 22, z = (R() - 0.5) * 18; g.box(1 + R(), 0.6 + R() * 0.6, 1 + R(), stone(0.8 + R() * 0.2), { x, y: 0.3, z, ry: R() * 3, rz: (R() - 0.5) * 0.4 }); }
      g.cyl(0.55, 0.5, 5, stone(0.9), { x: 8, y: 0.6, z: 6.5, rz: H, ry: 0.4 }, 0, 10);
      for (let k = 0; k < 14; k++) g.ellipsoid(0.6 + R(), 0.15, 0.6 + R(), moss(stone(1)), { x: (R() - 0.5) * 16, y: 2.85, z: (R() - 0.5) * 9 }, 0, 6, 3, 0, null, 0.3);
      g.box(3, 1.2, 2, stone(0.8), { y: top + 0.6 }); g.box(2.4, 0.15, 1.4, [0.35, 0.75, 0.9], { y: top + 1.25 }, 0, 0.5); deck(0, 0, 1.5, 1.0, top + 1.2);
      break;
    }
    case 'icelake': { // v8：凍った湖（雪山）：青白い氷の板・ひび・雪の吹きだまり・氷の破片。上を歩ける
      const R0 = 15 + R() * 6, ice = [0.74, 0.88, 0.97], deep = [0.45, 0.66, 0.82];
      g.cyl(R0, R0 * 1.02, 0.3, ice, { y: 0.05 }, 0, 40); g.cyl(R0 * 0.62, R0 * 0.62, 0.02, deep, { y: 0.215 }, 0, 32);
      for (let k = 0; k < 22; k++) { const a = R() * 6.28, L = 2 + R() * 7, d = R() * R0 * 0.8; g.box(L, 0.012, 0.05, [0.35, 0.5, 0.62], { x: Math.cos(a) * d, y: 0.215, z: Math.sin(a) * d, ry: R() * 3 }); }
      for (let k = 0; k < 30; k++) { const a = k / 30 * 6.28 + R() * 0.2, rr = R0 * (0.98 + R() * 0.1); g.ellipsoid(1.4 + R() * 2.4, 0.4 + R() * 0.5, 1.2 + R() * 1.8, [0.94, 0.96, 0.99], { x: Math.cos(a) * rr, y: 0.05, z: Math.sin(a) * rr, ry: -a }, 0, 8, 5, 0, null, 0.2); }
      for (let k = 0; k < 7; k++) { const a = R() * 6.28, rr = R0 * (0.7 + R() * 0.3); g.cyl(0.5 + R() * 0.6, 0.05, 1.2 + R() * 2.2, [0.8, 0.93, 1.0], { x: Math.cos(a) * rr, y: 0.3, z: Math.sin(a) * rr, rx: (R() - 0.5) * 0.6, rz: (R() - 0.5) * 0.6 }, 0, 5); }
      deck(0, 0, R0 * 0.7, R0 * 0.7, 0.35); break; }
    case 'arch': { for (const s of [-1, 1]) { g.box(1.6, 7, 1.6, stone(0.9), { x: s * 3, y: 3.5 }); col(s * 3, 0, 1.0, 7); } g.box(8, 1.4, 1.8, stone(0.95), { y: 7.5 }); g.box(2.2, 0.6, 2.2, stone(0.8), { y: 8.5 }); for (let k = 0; k < 5; k++) g.blade(0.4, 3 + R() * 2, 0x3e6a2a, { x: (R() - 0.5) * 7, y: 8, z: 0.95, rx: PI }, 0, 0.1); for (let k = 0; k < 4; k++) g.box(1.2, 0.8, 1.2, stone(0.8), { x: (R() - 0.5) * 9, y: 0.3, z: (R() - 0.5) * 4, ry: R() * 3 }); break; }
    case 'circle': { const n = 9; for (let k = 0; k < n; k++) { const a = k / n * PI * 2, x = Math.cos(a) * 9, z = Math.sin(a) * 9, h = 3.5 + R() * 2.5, fallen = R() < 0.2; if (fallen) g.box(1.3, 0.9, h, stone(0.8), { x, y: 0.45, z, ry: a + R() }); else { g.box(1.4, h, 0.9, stone(0.85 + R() * 0.15), { x, y: h / 2 - 0.3, z, ry: -a + H, rz: (R() - 0.5) * 0.15 }); col(x, z, 0.8, h); } } g.cyl(1.6, 1.8, 0.8, stone(0.75), { y: 0 }, 0, 10); g.cyl(1.2, 1.2, 0.05, [0.4, 0.8, 1.0], { y: 0.82 }, 0, 10, 0.6); deck(0, 0, 1.3, 1.3, 0.8); break; }
    case 'ship': {
      const wood = 0x6a4a2e, dark = 0x4a3018; const L = 18;
      for (let k = 0; k < 9; k++) { const z = (k / 8 - 0.5) * L, w = 3.2 * Math.sin((k + 0.5) / 9 * PI) + 0.6; for (const s of [-1, 1]) g.tube(arc(5, t => [s * w * Math.sin(t * H + 0.2), 4 - t * 4.2 + (k === 4 ? 0 : 0), z]), arc(5, () => 0.15), dark, null, 0, 5); }
      for (let r = 0; r < 6; r++) for (const s of [-1, 1]) { if (s > 0 && r > 3 && R() < 0.7) continue; const y = 0.4 + r * 0.6; g.tube(arc(7, t => [s * (3.4 * Math.sin((t + 0.03) * PI) * Math.sin((y + 0.5) / 5 * H + 0.4)), y, (t - 0.5) * L * 1.02]), arc(7, () => [0.08, 0.28]), r % 2 ? wood : shade(wood, 0.9), null, 0, 4, null, false); }
      g.tube([[0, 0, 4], [0.4, 6, 4.5], [1.6, 9, 5]], [0.35, 0.28, 0.2], dark, null, 0, 7); g.tube([[0, 0.3, -6], [5, 0.6, -9]], [0.3, 0.25], dark, null, 0, 6);
      g.box(5, 0.15, 4, 0xd8d0b0, { x: 1.2, y: 6.5, z: 6.5, rz: 0.4, rx: 0.3 });
      for (let k = 0; k < 4; k++) g.box(0.9, 0.8, 0.9, 0x8a6036, { x: (R() - 0.5) * 3, y: 0.6, z: (R() - 0.5) * 10, ry: R() * 3 });
      col(0, -5, 3, 4); col(0, 0, 3.2, 4); col(0, 5, 3, 4); break;
    }
    case 'skeleton': {
      const bone = 0xe8dcc0, L = 22;
      g.tube(arc(12, t => [Math.sin(t * 3) * 0.8, 3.2 + Math.sin(t * PI) * 1.5 - (t > 0.75 ? (t - 0.75) * 10 : 0), (t - 0.4) * L]), arc(12, t => 0.35 - t * 0.2), bone, null, 0, 6);
      for (let k = 0; k < 12; k++) { const z = (k / 11 - 0.4) * L * 0.5, h = 3.5 + Math.sin(k / 11 * PI) * 1.5; for (const s of [-1, 1]) if (R() > 0.12) g.tube(arc(5, t => [s * Math.sin(t * PI * 0.75) * (2.4 + Math.sin(k / 11 * PI)), h - t * h, z + t * 0.4]), arc(5, t => 0.16 - t * 0.08), bone, null, 0, 5); }
      g.tube(arc(8, t => [0, 0.9 + t * 0.4, (0.6 + t * 0.45) * L * 0.6 + 2]), arc(8, () => 0.2), bone, null, 0, 5);
      g.ellipsoid(1.0, 0.8, 1.4, bone, { x: 0.5, y: 0.7, z: L * 0.65 + 2.8, rz: 0.4 }, 0, 8, 6, 0, null, 0.2);
      g.ellipsoid(0.25, 0.25, 0.2, 0x201a14, { x: 1.2, y: 1.0, z: L * 0.65 + 3.1 }, 0, 5, 4);
      for (let k = 0; k < 4; k++) g.tube([[(k < 2 ? 1 : -1) * 2, 0.3, (k % 2 ? 3 : -4)], [(k < 2 ? 1 : -1) * 2.8, 0.25, (k % 2 ? 4.5 : -2.5)]], [0.35, 0.3], bone, null, 0, 6);
      col(0, 0, 4, 5); col(0, 6, 3, 5); col(0, -6, 3, 4); break;
    }
    case 'rockarch': { const c = 0x7a7466; const pts = arc(9, t => [Math.cos(t * PI) * 9, Math.sin(t * PI) * 11, 0]); for (let k = 0; k < 9; k++) g.ellipsoid(3.2 - Math.sin(k / 8 * PI) * 1.2, 2.6, 2.6, k % 2 ? c : shade(c, 1.1), { x: pts[k][0], y: pts[k][1], z: 0 }, 0, 8, 6, 0, shade(c, 0.8), 0.25, 0.25); for (const s of [-1, 1]) col(s * 9, 0, 3, 8); g.ellipsoid(3, 0.6, 2, 0x5a7a3a, { y: 13.2 }, 0, 7, 4, 0, null, 0.3); break; }
    case 'iceberg': { // 氷山：青白い氷の塊。水面下にも広がる
      const ice = 0xe8f4fa, blue = 0xa8d8ec, deep = 0x6ab0d0; const n = 4 + Math.floor(R() * 3), H = 9 + R() * 14;
      g.ellipsoid(14, 6, 12, deep, { y: -4 }, 0, 14, 8, 0, null, 0.25, 0.2);
      for (let k = 0; k < n; k++) { const a = R() * 6.28, d = R() * 6, hh = H * (0.45 + R() * 0.6); g.ellipsoid(5 + R() * 4, hh, 4 + R() * 4, k % 2 ? ice : blue, { x: Math.cos(a) * d, y: hh * 0.35, z: Math.sin(a) * d, rz: (R() - 0.5) * 0.4, rx: (R() - 0.5) * 0.3 }, 0, 12, 9, 0.04, blue, 0.32, 0.15); col(Math.cos(a) * d, Math.sin(a) * d, 5, hh); }
      g.ellipsoid(10, 1.2, 9, 0xffffff, { y: 1.0 }, 0, 14, 6, 0.05, null, 0.3);
      break; }
    case 'seastack': { const c = 0x8a8070, h = 14 + R() * 10; for (let k = 0; k < 5; k++) g.ellipsoid(3.2 - k * 0.35, h / 4, 3 - k * 0.3, k % 2 ? c : shade(c, 1.08), { x: (R() - 0.5), y: k * h / 5, z: (R() - 0.5) }, 0, 8, 6, 0, shade(c, 0.75), 0.22, 0.2); g.ellipsoid(2.6, 0.6, 2.4, 0x5a7a3a, { y: h - 0.5 }, 0, 7, 4, 0, null, 0.3); col(0, 0, 3.2, h); break; }
    case 'falls': {
      const c = 0x6e685c; for (let k = 0; k < 7; k++) g.ellipsoid(4 + R() * 2, 5 + R() * 3, 3.5, k % 2 ? c : shade(c, 1.1), { x: (k - 3) * 4.5, y: 6 + R() * 4, z: -3 }, 0, 8, 6, 0, shade(c, 0.8), 0.25, 0.25);
      for (let k = 0; k < 3; k++) g.ellipsoid(4, 1.2, 3, 0x4a7a32, { x: (k - 1) * 9, y: 14, z: -3 }, 0, 7, 4, 0, null, 0.3);
      for (let k = 0; k < 5; k++) g.ellipsoid(1 + R(), 0.6, 1 + R(), 0x7a7466, { x: (R() - 0.5) * 10, y: 0, z: 3 + R() * 4 }, 0, 6, 4, 0, null, 0.3);
      col(0, -3, 10, 16); break;
    }
    case 'fallsWater': { for (let k = 0; k < 3; k++) g.box(4.2 - k * 0.6, 15, 0.1, [0.75, 0.9, 1.0], { x: (k - 1) * 0.3, y: 7, z: 0.2 + k * 0.15 }, 0, 0.35); g.cyl(5, 5.5, 0.3, [0.85, 0.95, 1.0], { y: 0.05, z: 2.5 }, 0, 14, 0.5); break; }
    case 'spring': { for (let k = 0; k < 14; k++) { const a = k / 14 * PI * 2; g.ellipsoid(0.9 + R() * 0.5, 0.5, 0.8, 0x8a8478, { x: Math.cos(a) * 4.2, y: 0.1, z: Math.sin(a) * 3.6 }, 0, 6, 4, 0, null, 0.3); } g.cyl(4.0, 4.0, 0.1, [0.3, 0.75, 0.75], { y: 0.05 }, 0, 16, 0.35); g.cyl(3.0, 3.0, 0.11, [0.45, 0.85, 0.8], { y: 0.06 }, 0, 16, 0.45); break; }
    case 'camp': {
      g.wedge(2.6, 1.8, 3.2, 0xb8a888, { ry: 0, x: 2 }); g.wedge(2.6, 1.8, 3.2, 0xa89878, { ry: PI, x: 2, z: -3.2 }); g.tube([[2, 1.8, -3.4], [2, 1.85, 1.8]], [0.06, 0.06], 0x5a3a20, null, 0, 5);
      for (let k = 0; k < 6; k++) { const a = k / 6 * PI * 2; g.ellipsoid(0.2, 0.14, 0.2, 0x6a6862, { x: -2 + Math.cos(a) * 0.6, y: 0.1, z: Math.sin(a) * 0.6 }, 0, 5, 3); } g.box(0.9, 0.12, 0.15, 0x1a1410, { x: -2, y: 0.1, ry: 0.5 }); g.box(0.9, 0.12, 0.15, 0x1a1410, { x: -2, y: 0.12, ry: -0.7 });
      g.tube([[-4.5, 0.25, -1.5], [-4.5, 0.25, 1.5]], [0.28, 0.28], 0x5a4030, null, 0, 7); g.box(1, 0.8, 0.8, 0x8a6036, { x: 0.5, y: 0.4, z: 2.5, ry: 0.3 }); g.box(0.7, 0.6, 0.7, 0x7a5030, { x: 1.2, y: 0.3, z: 3.3, ry: 0.9 });
      col(2, -0.8, 1.6, 2); break;
    }
  }
  // v12.8：石の遺跡に石の質感（ひび・風化）と、上を向いた面の苔
  if (type === 'temple' || type === 'arch' || type === 'circle') { for (let k = 0; k < g.vcount; k++) if (g.c[k * 4 + 3] === 0) g.c[k * 4 + 3] = M(MAT.STONE, 0.55 + 0.3 * ((k * 0.618) % 1)); tintTop(g, 0, 0x4a6432, 0.72, 0.55, 2.2); }
  return { g, cols, decks };
}
