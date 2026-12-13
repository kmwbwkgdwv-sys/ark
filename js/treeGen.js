// v12.7：木の自動生成（EZ-Tree の考え方）
// 幹の長さ・太さ・細り方・曲がり、枝分かれの段数・本数・角度・長さと太さの比、上へ伸びる力／垂れる力、葉の種類・大きさ・密度を
// 種類ごとのパラメータで決めて、枝を再帰的に伸ばす。葉は「GPU で描いた葉の束の画像」を切り抜いた板を小枝に付ける。
// 近景（Geo.detail が大きい）は枝の段を1つ多く・分割を細かく、遠景は枝を減らして葉の板を大きくする（シルエットは同じ）
import { Geo, MAT, M, noise3 } from './engine/geom.js';
import { mulberry32 } from './engine/math.js';

const nrm = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const rot = (v, k, a) => { const c = Math.cos(a), s = Math.sin(a), d = dot(k, v), x = cross(k, v); return [v[0] * c + x[0] * s + k[0] * d * (1 - c), v[1] * c + x[1] * s + k[1] * d * (1 - c), v[2] * c + x[2] * s + k[2] * d * (1 - c)]; };
const perp = (d) => nrm(cross(d, Math.abs(d[1]) < 0.92 ? [0, 1, 0] : [1, 0, 0]));
const hexRgb = (h) => [((h >> 16) & 255) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255];

// 葉の画像の番号（gl.js の FOL_FS と同じ順。頂点には番号＋1 を入れる）
export const FOL = { BROAD: 1, SMALL: 2, NEEDLE: 3, REDWOOD: 4, LONG: 5, MOSS: 6 };
// 種類ごとのバリエーションの数（同じ種類でも枝ぶりの違う木が混ざる）
export const TREE_VAR = { oak: 3, birch: 2, pine: 2, redwood: 2, swamptree: 2, deadtree: 2, palm: 2 };

// lv：枝の段ごとの設定  n 本数 / start 親のどこから生えるか / ang 親からの開き角 / len 親に対する長さ / rad 太さの比 / up 上へ伸びる力（負で垂れる） / prof 長さの分布（round 丸い樹冠・cone 円すい）
export const TREE_P = {
  oak: { len: 4.2, r0: 0.42, taper: 0.5, gnarl: 0.2, lean: 0.1, sec: 7, sides: 10, roots: 6, bark: 0x6a4a2e, bark2: 0x4a3420, leader: 0.85,
    lv: [{ n: 5, start: 0.48, ang: [0.75, 1.1], len: 0.8, rad: 0.62, up: 0.16, gnarl: 0.28, prof: 'round' },
      { n: 4, start: 0.25, ang: [0.6, 1.0], len: 0.55, rad: 0.62, up: 0.1, gnarl: 0.32, prof: 'round' },
      { n: 3, start: 0.3, ang: [0.55, 0.95], len: 0.55, rad: 0.62, up: 0.05, gnarl: 0.3, prof: 'round' }],
    leaf: { tex: FOL.BROAD, on: [2, 3], size: 1.15, per: [1.4, 4.0], from: 0.22, cross: true, cols: [0x3a7228, 0x44822f, 0x346624, 0x4e8a36], mode: 'out' } },
  birch: { len: 6.6, r0: 0.24, taper: 0.72, gnarl: 0.08, lean: 0.14, sec: 7, sides: 8, roots: 4, bark: 0xe8e4dc, bark2: 0xc8c2b6, birch: true,
    lv: [{ n: 7, start: 0.38, ang: [0.42, 0.72], len: 0.42, rad: 0.5, up: 0.28, gnarl: 0.15, prof: 'round' },
      { n: 5, start: 0.2, ang: [0.7, 1.1], len: 0.55, rad: 0.55, up: -0.45, gnarl: 0.2, prof: 'round' }],
    leaf: { tex: FOL.SMALL, on: [2], size: 1.0, per: [4.2], from: 0.2, cross: true, cols: [0x9ab84a, 0x8aa83c, 0xa8c05a], mode: 'out' } },
  pine: { len: 8.6, r0: 0.32, taper: 0.9, gnarl: 0.03, lean: 0.03, sec: 8, sides: 8, roots: 5, bark: 0x5a3e28, bark2: 0x40301e, snow: true,
    lv: [{ n: 20, start: 0.14, ang: [1.3, 1.55], len: 0.36, rad: 0.3, up: -0.08, gnarl: 0.08, prof: 'cone', whorl: true },
      { n: 3, start: 0.25, ang: [0.6, 0.9], len: 0.45, rad: 0.6, up: 0.02, gnarl: 0.1, prof: 'round' }],
    leaf: { tex: FOL.NEEDLE, on: [1, 2], size: 1.15, per: [3.4, 2.4], from: 0.08, cross: true, cols: [0x2c5a3a, 0x264f34, 0x2f6040], mode: 'flat' } },
  redwood: { len: 22, r0: 1.15, taper: 0.72, gnarl: 0.03, lean: 0.02, sec: 12, sides: 12, roots: 7, bark: 0x7a3f22, bark2: 0x5a2c18, leader: 0.12,
    lv: [{ n: 26, start: 0.42, ang: [1.2, 1.5], len: 0.2, rad: 0.22, up: -0.12, gnarl: 0.12, prof: 'cone', whorl: true },
      { n: 4, start: 0.2, ang: [0.5, 0.9], len: 0.5, rad: 0.6, up: 0.0, gnarl: 0.15, prof: 'round' }],
    leaf: { tex: FOL.REDWOOD, on: [1, 2], size: 1.6, per: [2.6, 1.8], from: 0.12, cross: true, cols: [0x2f5e2a, 0x386b30, 0x2a5426], mode: 'flat' } },
  swamptree: { len: 7, r0: 0.72, taper: 0.62, gnarl: 0.3, lean: 0.12, sec: 8, sides: 10, roots: 0, props: 7, bark: 0x4a3a26, bark2: 0x3a2a18, base: 1.0,
    lv: [{ n: 6, start: 0.5, ang: [0.9, 1.3], len: 0.62, rad: 0.5, up: 0.02, gnarl: 0.3, prof: 'round' },
      { n: 4, start: 0.25, ang: [0.6, 1.0], len: 0.5, rad: 0.6, up: -0.05, gnarl: 0.32, prof: 'round' }],
    leaf: { tex: FOL.LONG, on: [2], size: 2.0, per: [3.4], from: 0.3, cols: [0x3e5a28, 0x4a6a30, 0x55703a], mode: 'hang' },
    moss: { tex: FOL.MOSS, on: [1, 2], size: 2.4, per: [1.3, 0.9], cols: [0x7a8a60, 0x8a9a70, 0x6e7a58] } },
  deadtree: { len: 5, r0: 0.35, taper: 0.75, gnarl: 0.4, lean: 0.15, sec: 7, sides: 8, roots: 5, bark: 0x3a3028, bark2: 0x2a2018, broken: true,
    lv: [{ n: 5, start: 0.35, ang: [0.6, 1.2], len: 0.55, rad: 0.55, up: 0.1, gnarl: 0.45, prof: 'round' },
      { n: 3, start: 0.3, ang: [0.5, 1.0], len: 0.5, rad: 0.55, up: 0.05, gnarl: 0.45, prof: 'round' }],
    leaf: null },
};

// ---- 1本の枝（再帰） ----
function grow(ctx, level, o, d, L, r0, tipR) {
  const { P, R, g, far, cards } = ctx; const cfg = level ? P.lv[level - 1] : P;
  const q = far ? 0.6 : Math.min(1.25, Geo.detail / 1.6);
  const sec = Math.max(2, Math.round((level ? (level === 1 ? 5 : level === 2 ? 4 : 3) : P.sec) * q * (L > 6 ? 1.3 : 1)));
  const sides = Math.max(3, Math.round((level ? Math.max(3, (P.sides || 8) - level * 2 - 1) : P.sides) * (far ? 0.6 : Math.min(1.2, Geo.detail / 1.6))));
  const gn = level ? cfg.gnarl : P.gnarl, up = level ? cfg.up : 0;
  const pts = [o], dirs = [d], rads = []; let p = o, dd = d;
  for (let i = 1; i <= sec; i++) {
    const t = i / sec, st = 1 / sec;
    dd = nrm([dd[0] + (R() - 0.5) * gn * 2 * st * 2.2, dd[1] + (R() - 0.5) * gn * st * 2 + up * st * 2.2, dd[2] + (R() - 0.5) * gn * 2 * st * 2.2]);
    p = [p[0] + dd[0] * L / sec, p[1] + dd[1] * L / sec, p[2] + dd[2] * L / sec]; pts.push(p); dirs.push(dd);
  }
  const rAt = (t) => { let r = r0 + (tipR - r0) * Math.pow(t, 0.85); if (!level) r *= 1 + 0.42 * Math.exp(-t * 16) * (P.base || 1); return Math.max(0.006, r); };
  for (let i = 0; i <= sec; i++) rads.push(rAt(i / sec));
  // 幹・枝の筒（樹皮の素材）
  const pm = g.mat, od = Geo.detail; g.mat = M(MAT.BARK, level ? 0.35 : 0.55); Geo.detail = 1; const v0 = g.vcount;
  g.tube(pts, rads, level >= 2 ? (P.bark2 ?? P.bark) : P.bark, null, 0, sides, P.bark2 ?? P.bark, level > 0 || P.broken, 1);
  Geo.detail = od; g.mat = pm;
  if (P.birch && level <= 1) for (let k = v0; k < g.vcount; k++) { // 白樺の黒い横じま・根元の黒ずみ
    const x = g.p[k * 3], y = g.p[k * 3 + 1], z = g.p[k * 3 + 2]; const n = noise3(x * 2.2, y * 5.5, z * 2.2), base = Math.max(0, 1 - y / 1.4);
    const k2 = n > 0.6 ? 0.22 : base > 0 ? 1 - base * 0.6 : 1; g.c[k * 4] *= k2; g.c[k * 4 + 1] *= k2; g.c[k * 4 + 2] *= k2;
  }
  const at = (t) => { const f = t * sec, i = Math.min(sec - 1, Math.floor(f)), u = f - i; const a = pts[i], b = pts[i + 1], da = dirs[i], db = dirs[i + 1];
    return [[a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u], nrm([da[0] + (db[0] - da[0]) * u, da[1] + (db[1] - da[1]) * u, da[2] + (db[2] - da[2]) * u]), rAt(t)]; };
  // 葉の板
  const lf = P.leaf, maxLv = ctx.maxLv;
  const addCards = (spec, mode, perK) => {
    const pl = (l) => { const i = spec.on.indexOf(l); return i < 0 ? 0 : spec.per[Math.min(i, spec.per.length - 1)]; };
    let per = pl(level); if (far && level === maxLv) for (let l = level + 1; l <= P.lv.length; l++) per += pl(l) * P.lv[l - 1].n * 0.5; // 遠景：省いた細い枝の葉をここにまとめる
    if (!per) return; per *= perK * L / Math.max(0.6, ctx.refL[level] || L); let n = Math.floor(per) + (R() < per % 1 ? 1 : 0); if (!n) return;
    for (let k = 0; k < n; k++) { const t = (spec.from ?? 0.3) + (1 - (spec.from ?? 0.3)) * (n === 1 ? 0.7 + R() * 0.3 : (k + R() * 0.8) / n); const [cp, cd] = at(Math.min(1, t));
      cards.push({ p: cp, d: cd, tex: spec.tex, sz: spec.size * (far ? 1.35 : 1) * (0.8 + R() * 0.4), mode, roll: R() * Math.PI * 2, col: spec.cols[Math.floor(R() * spec.cols.length)], br: 0.86 + R() * 0.24, cross: spec.cross && (!far || mode === 'flat'), R: R() }); }
  };
  if (lf) addCards(lf, lf.mode, 1);
  if (P.moss) addCards(P.moss, 'hang', 1);
  // 子の枝
  if (level < maxLv) {
    const c = P.lv[level]; const n = Math.max(1, Math.round(c.n * (far ? (level >= 1 ? 0.8 : c.whorl ? 0.65 : 1) : 1))); const ax0 = perp(d);
    for (let k = 0; k < n; k++) {
      const t = c.whorl ? c.start + (1 - c.start) * (k + 0.2 * R()) / n : c.start + (1 - c.start) * (k + 0.3 + 0.4 * R()) / n;
      const [cp, cd, cr] = at(Math.min(0.98, t)); const az = k * 2.39996 + R() * 0.7 + level * 1.3; const ax = rot(ax0, cd, az);
      const ang = c.ang[0] + (c.ang[1] - c.ang[0]) * R(); let nd = rot(cd, ax, ang);
      const prof = c.prof === 'cone' ? Math.pow(Math.max(0, 1 - t), 0.85) * 1.05 + 0.1 : 1 - 0.45 * t;
      const cl = L * c.len * prof * (0.85 + R() * 0.3); const cr0 = Math.min(cr * 0.92, cr * c.rad * 1.6, Math.max(0.012, cr * c.rad));
      grow(ctx, level + 1, cp, nd, cl, cr0, cr0 * (level + 1 >= maxLv ? 0.25 : 0.4));
    }
    if (P.leader && level === 0) { const [cp, cd, cr] = at(1); grow(ctx, 1, cp, nrm([cd[0] + (R() - 0.5) * 0.2, cd[1] + 0.3, cd[2] + (R() - 0.5) * 0.2]), L * c.len * P.leader, cr * 0.9, cr * 0.3); }
  }
}

// ---- 根（地面に張り出す）と、湿地の木の支柱根 ----
function roots(g, P, R) {
  const pm = g.mat; g.mat = M(MAT.BARK, 0.5); const od = Geo.detail, sides = Geo.detail >= 1.4 ? 6 : 4; Geo.detail = 1; const r0 = P.r0, col = P.bark2 ?? P.bark;
  for (let k = 0; k < (P.roots || 0); k++) { const a = k / P.roots * Math.PI * 2 + R() * 0.6, L = (1.8 + R() * 1.4) * r0, th = r0 * (0.38 + R() * 0.15);
    g.tube([[0, 0.35 * r0, 0], [Math.cos(a) * L * 0.55, 0.12, Math.sin(a) * L * 0.55], [Math.cos(a + 0.2) * L, -0.02, Math.sin(a + 0.2) * L], [Math.cos(a + 0.35) * L * 1.35, -0.18, Math.sin(a + 0.35) * L * 1.35]], [th, th * 0.65, th * 0.35, th * 0.08], col, null, 0, sides); }
  for (let k = 0; k < (P.props || 0); k++) { const a = k / P.props * Math.PI * 2 + R() * 0.4, d = 1.6 + R() * 0.8, y0 = 1.6 + R() * 0.8;
    g.tube([[0, y0, 0], [Math.cos(a) * d * 0.55, y0 * 0.75, Math.sin(a) * d * 0.55], [Math.cos(a) * d, 0.25, Math.sin(a) * d], [Math.cos(a) * d * 1.08, -0.3, Math.sin(a) * d * 1.08]], [0.2, 0.16, 0.12, 0.1], col, null, 0, sides); }
  Geo.detail = od; g.mat = pm;
}

// ---- 葉の板を作る（向き・法線・色） ----
function emitCards(g, cards, P) {
  if (!cards.length) return; if (!g.uv) g.uv = new Array(g.vcount * 3).fill(0);
  let cx = 0, cy = 0, cz = 0; for (const c of cards) { cx += c.p[0]; cy += c.p[1]; cz += c.p[2]; } cx /= cards.length; cy /= cards.length; cz /= cards.length;
  let ex = 0.5, ey = 0.5, ez = 0.5; for (const c of cards) { ex = Math.max(ex, Math.abs(c.p[0] - cx)); ey = Math.max(ey, Math.abs(c.p[1] - cy)); ez = Math.max(ez, Math.abs(c.p[2] - cz)); }
  g.fol = 1; const pm = g.mat; g.mat = 0;
  const quad = (b, dir, side, sz, nrmF, col, tex) => {
    const s0 = g.vcount, w = sz * 0.5; const corners = [[-1, 0, 0, 0], [1, 0, 1, 0], [1, 1, 1, 1], [-1, 1, 0, 1]];
    for (const [sx, sv, u, v] of corners) { const p = [b[0] + side[0] * w * sx + dir[0] * sz * sv, b[1] + side[1] * w * sx + dir[1] * sz * sv, b[2] + side[2] * w * sx + dir[2] * sz * sv]; const nn = nrmF(p);
      g._u = u; g._v = v; g._l = tex; g._push(p[0], p[1], p[2], nn[0], nn[1], nn[2], [col[0], col[1], col[2], 0], 0, null); }
    g.i.push(s0, s0 + 1, s0 + 2, s0, s0 + 2, s0 + 3);
  };
  for (const c of cards) {
    let dir, face;
    if (c.mode === 'hang') { dir = nrm([(c.R - 0.5) * 0.3, -1, (c.roll / 6.28 - 0.5) * 0.3]); const rad = nrm([c.p[0] - cx + 1e-3, 0, c.p[2] - cz]); face = rad; }
    else if (c.mode === 'flat') { const h = nrm([c.d[0], c.d[1] * 0.3 - 0.08, c.d[2]]); dir = rot(h, [0, 1, 0], (c.R - 0.5) * 0.9); face = nrm(cross(dir, nrm(cross([0, 1, 0], dir)))); if (face[1] < 0) face = [-face[0], -face[1], -face[2]]; face = rot(face, dir, (c.roll / 6.28 - 0.5) * 1.1); }
    else { const out = nrm([c.p[0] - cx, (c.p[1] - cy) * 0.6, c.p[2] - cz]); dir = nrm([c.d[0] + out[0] * 0.7 + (c.R - 0.5) * 0.6, c.d[1] + out[1] * 0.5 + 0.15, c.d[2] + out[2] * 0.7 + (c.roll / 6.28 - 0.5) * 0.6]); face = rot(perp(dir), dir, c.roll); }
    const side = nrm(cross(dir, face));
    // 樹冠の中心から外向きの法線（葉の塊として柔らかく陰影がつく）。内側の葉は少し暗い（自分の影）
    const nrmF = c.mode === 'hang' ? (p) => nrm([p[0] - cx, 0.25 * ey, p[2] - cz]) : c.mode === 'flat' ? (p) => nrm([(p[0] - cx) / ex * 0.6, 0.9, (p[2] - cz) / ez * 0.6]) : (p) => nrm([(p[0] - cx) / ex, (p[1] - cy) / ey + 0.35, (p[2] - cz) / ez]);
    const depth = Math.min(1, Math.hypot((c.p[0] - cx) / ex, (c.p[1] - cy) / ey, (c.p[2] - cz) / ez)); const ao = c.mode === 'out' ? 0.66 + 0.34 * depth : 0.85 + 0.15 * depth;
    let col = hexRgb(c.col).map(v => v * c.br * ao);
    if (P.snow && c.p[1] > 1.6) { const k = 0.38 * Math.min(1, (c.p[1] - 1.6) / 5); col = col.map(v => v + (0.93 - v) * k); } // 雪の積もった針葉
    const b = [c.p[0] - dir[0] * c.sz * 0.06, c.p[1] - dir[1] * c.sz * 0.06, c.p[2] - dir[2] * c.sz * 0.06];
    quad(b, dir, side, c.sz, nrmF, col, c.tex);
    if (c.cross) quad(b, dir, c.mode === 'flat' ? nrm(rot(side, dir, 1.05)) : nrm(cross(dir, side)), c.sz * 0.92, nrmF, col.map(v => v * 0.94), c.tex);
  }
  g._u = g._v = g._l = 0; g.fol = 0; g.mat = pm;
}

// ---- ヤシ：輪のある幹と、小葉の並ぶ羽状の葉 ----
function palm(g, R, far) {
  const arc = (n, f) => Array.from({ length: n }, (_, i) => f(i / (n - 1)));
  const bend = 1.1 + R() * 0.5, ht = 6.6 + R() * 0.8; const pts = arc(7, t => [Math.sin(t * 1.4) * bend * t, t * ht, 0]);
  const od = Geo.detail; Geo.detail = 1; const pm = g.mat; g.mat = M(MAT.BARK, 0.6);
  for (let i = 0; i < 6; i++) g.tube([pts[i], pts[i + 1]], [0.27 - i * 0.016, 0.255 - i * 0.016], i % 2 ? 0x8a6a42 : 0x7a5a36, null, 0, far ? 6 : 9, null, false);
  g.mat = pm; Geo.detail = od; const top = pts[6];
  if (!far) for (let k = 0; k < 4; k++) g.ellipsoid(0.16, 0.18, 0.16, 0x5a3a1a, { x: top[0] + Math.cos(k * 1.6) * 0.3, y: top[1] - 0.35, z: top[2] + Math.sin(k * 1.6) * 0.3 }, 0, 6, 4);
  g.fol = 1; const NF = far ? 11 : 17, NS = far ? 6 : 19;
  for (let f = 0; f < NF; f++) {
    // 羽状葉をらせん状に配置。新しい葉は上へ、古い葉ほど外側に垂れ下がる。
    const a = f * 2.39996 + R() * .29, age = (f+.5)/NF;
    const el = 1.44 - age*1.18 + (R()-.5)*.23, curl = 1.1 + age*.74;
    const L = (3.45 + R()*.88) * (.72 + .28*Math.sin(Math.PI*age));
    const sideV = [-Math.sin(a),0,Math.cos(a)], rach = [top];
    let d;
    for (let s = 1; s <= NS; s++) {
      const t = (s-.5)/NS, pitch = el - curl*t*t, yaw = a+.12*t;
      d = [Math.cos(yaw)*Math.cos(pitch), Math.sin(pitch), Math.sin(yaw)*Math.cos(pitch)];
      rach.push(rach[s-1].map((v,i)=>v + d[i]*L/NS));
    }
    const od2 = Geo.detail; Geo.detail = 1; g.tube(rach, rach.map((_, i) => 0.045 * (1 - i / rach.length) + 0.008), 0x6a7a3a, null, 0, 3, null, false); Geo.detail = od2;
    for (let s = 1; s < rach.length; s++) { const t = s / rach.length, b = rach[s], ln = (.32+.72*Math.pow(Math.sin(t*3.14159),.7))*(.86+R()*.23); const cc = hexRgb(age>.9 ? 0x807137 : age<.28 ? 0x749338 : s%2 ? 0x427528 : 0x38662c).map(v => v * (0.85 + R() * 0.25));
      d = nrm(b.map((v,i)=>v-rach[s-1][i]));
      for (const sd of [-1, 1]) { const ld = nrm([sideV[0] * sd * 0.85 + d[0] * 0.45, d[1]*.36 - .18 - t*.24-R()*.15, sideV[2] * sd * 0.85 + d[2] * 0.45]), w = (far ? .35 : .133) * (1 - t * .36); const nn = nrm(cross(ld, nrm(cross([0, 1, 0], ld)))); const up = nn[1] < 0 ? [-nn[0], -nn[1], -nn[2]] : nn; const sw = nrm(cross(ld, up));
        const s0 = g.vcount; const tip = [b[0] + ld[0] * ln, b[1] + ld[1] * ln - ln * 0.12, b[2] + ld[2] * ln];
        for (const [pp, c2] of [[[b[0] - sw[0] * w * 0.75, b[1], b[2] - sw[2] * w * 0.75], 0.7], [[b[0] + sw[0] * w * 0.3, b[1], b[2] + sw[2] * w * 0.3], 0.7], [[b[0] + ld[0] * ln * 0.5 + sw[0] * w, b[1] + ld[1] * ln * 0.5 - ln * 0.03, b[2] + ld[2] * ln * 0.5 + sw[2] * w], 1], [tip, 1.05], [[b[0] + ld[0] * ln * 0.5 - sw[0] * w, b[1] + ld[1] * ln * 0.5 - ln * 0.03, b[2] + ld[2] * ln * 0.5 - sw[2] * w], 1]])
          g._push(pp[0], pp[1], pp[2], up[0] * 0.8 + ld[0] * 0.2, up[1], up[2] * 0.8 + ld[2] * 0.2, [cc[0] * c2, cc[1] * c2, cc[2] * c2, 0], 0, null);
        g.i.push(s0, s0 + 1, s0 + 2, s0, s0 + 2, s0 + 4, s0 + 4, s0 + 2, s0 + 3); }
    }
  }
  g.fol = 0;
}

export function buildTree(type, variant = 0) {
  const g = new Geo(), far = Geo.detail < 1.3, seedBase = { oak: 11, birch: 23, pine: 37, redwood: 41, swamptree: 53, deadtree: 67, palm: 79 }[type] || 5;
  const R = mulberry32(seedBase * 131 + variant * 977 + 7);
  if (type === 'palm') { palm(g, R, far); return g; }
  const P = TREE_P[type]; if (!P) return g;
  const maxLv = far ? Math.min(P.lv.length, 2) : P.lv.length; const cards = [];
  const refL = [P.len]; let Lr = P.len; for (const c of P.lv) { Lr *= c.len * 0.75; refL.push(Lr); }
  const la = R() * Math.PI * 2, d0 = nrm([Math.cos(la) * P.lean, 1, Math.sin(la) * P.lean]);
  const ctx = { P, R, g, far, cards, maxLv, refL };
  roots(g, P, R);
  grow(ctx, 0, [0, -0.15, 0], d0, P.len * (0.92 + R() * 0.16), P.r0, P.r0 * (1 - P.taper));
  emitCards(g, cards, P);
  return g;
}
