// 島の生成・地形・資源ノード・洞窟・アリーナ
import { ridges,mask } from './ridges.js';
import { makeNoise } from './engine/noise.js';
import { Geo, noise3, MAT, M } from './engine/geom.js';
import { clamp, smooth, mulberry32, m4Compose, hexToRgb, lerp } from './engine/math.js';
import { buildNode, buildMisc, buildLandmark } from './models.js';
import { TREE_VAR } from './treeGen.js';
import { NOTES } from './data/notes.js';
import { genCaveLayout, buildCaveGeo, buildCaveGeoGen, caveFloor, caveWater, caveCeil, caveCell, CF, STEP, NARROW_R, THEME_N, CAVE_THEME } from './caveGen.js';
import { G } from './state.js';

export const SEA = 0;
const mixHexW = (a, b, t) => { const c = (sh) => Math.round(((a >> sh) & 255) * (1 - t) + ((b >> sh) & 255) * t); return (c(16) << 16) | (c(8) << 8) | c(0); };
export const WS = 1.8, HS = 1.3;        // 島の広さの倍率・山の高さの倍率
// v11：地形の範囲を一辺2倍に広げた（±3600m＝約7.2km四方）。本島は以前の陸地をまったく同じ形・同じ資源・同じ洞窟のまま残し、
// そのまわりの海を新しい陸地にして島を外側へ広げた（expandMain）
export const MAIN_HALF = 1000 * WS;     // 本島の範囲 ±1800m（以前の地形範囲）
export const HALF = 2000 * WS;          // 地形範囲 ±3600m
const N = 1152, CELL = HALF * 2 / N;    // 約6.25m グリッド（以前と同じ間隔。本島の格子点は以前と同じ位置）
const MN = 576, MOFF = (HALF - MAIN_HALF) / CELL; // 本島の格子は大きい格子の MOFF〜MOFF+MN
// 歩いて・乗って行ける範囲（東の端の外は洞窟の空間なので、少し手前で止める）
// v11：広げた陸地の方角（a＝真南からの角度。x＝東・z＝南）と、西の第二の火山（設計座標）
const RING_SEC = [{ id: 's', a: 0 }, { id: 'se', a: Math.PI / 4 }, { id: 'e', a: Math.PI / 2 }, { id: 'ne', a: Math.PI * 3 / 4 }, { id: 'n', a: Math.PI }, { id: 'nw', a: -Math.PI * 3 / 4 }, { id: 'w', a: -Math.PI / 2 }, { id: 'sw', a: -Math.PI / 4 }];
const RING_VOLC = { x: -1180, z: 80 };
export const BOUND = { x0: -HALF + 50, x1: 2950, z0: -HALF + 50, z1: HALF - 50 };
export const B = { OCEAN: 0, BEACH: 1, GRASS: 2, FOREST: 3, SWAMP: 4, SNOW: 5, VOLCANO: 6, MOUNTAIN: 7, CAVE: 8, ARENA: 9 };
export const BIOME_N = ['海', '海岸', '草原', '森林', '湿地', '雪山', '火山', '山岳', '洞窟', '守護者の間'];
// 地域（バイオーム内の細かい区分。生息する生物が変わる）
export const REGION_N = { hills: 'なだらかな丘陵', redwood: 'レッドウッドの森', river: '大河のほとり', abyss: '深淵の島' };
// 深淵の島（v7）：本土から遠く離れた外洋の最難関エリア（設計座標）
export const ABYSS = { x: 885, z: -885, r: 125 };
export const inAbyssW = (x, z, pad = 0) => Math.hypot(x / WS - ABYSS.x, z / WS - ABYSS.z) < ABYSS.r + 40 + pad;
const BIOME_KEY = ['ocean', 'beach', 'grass', 'forest', 'swamp', 'snow', 'volcano', 'mountain', 'cave', 'arena'];
export const biomeKey = (b) => BIOME_KEY[b];
const BASE_TEMP = [20, 27, 24, 21, 29, -4, 36, 12, 16, 22];

// ノード種別
export const NODE = {
  oak: { n: '木', kind: 'tree', hits: 22, r: 0.5, h: 6 },
  redwood: { n: 'レッドウッド', kind: 'tree', hits: 60, r: 1.2, h: 22, big: 2.5 },
  palm: { n: 'ヤシの木', kind: 'tree', hits: 16, r: 0.35, h: 7 },
  pine: { n: '針葉樹', kind: 'tree', hits: 20, r: 0.4, h: 7 },
  swamptree: { n: '湿地の木', kind: 'tree', hits: 30, r: 0.9, h: 8 },
  bush: { n: '茂み', kind: 'bush', hits: 4, r: 0, h: 1.2 },
  rock: { n: '岩', kind: 'rock', hits: 18, r: 1.4, h: 1.5 },
  metal: { n: '鉄鉱石の岩（ツルハシで採掘）', kind: 'metal', hits: 22, r: 1.5, h: 1.8 },
  obsidian: { n: '黒曜石の岩', kind: 'obsidian', hits: 14, r: 1.2, h: 1.6 },
  crystal: { n: '結晶', kind: 'crystal', hits: 10, r: 0.8, h: 1.8 },
  abyssite: { n: '深淵鉱石の岩（ツルハシで採掘）', kind: 'abyssite', hits: 30, r: 1.3, h: 2.0 },
  oil: { n: '原油の岩', kind: 'oil', hits: 10, r: 1.2, h: 1.0 },
  pebble: { n: '小石', kind: 'pebble', hits: 1, r: 0, h: 0.4 },
  fiberplant: { n: '草むら', kind: 'fiber', hits: 2, r: 0, h: 0.9 },
  birch: { n: '白樺', kind: 'tree', hits: 18, r: 0.3, h: 7 },
  deadtree: { n: '枯れ木', kind: 'tree', hits: 12, r: 0.35, h: 5 },
};

// v7：鍾乳石・石筍（何本かが重なり、したたりの輪があり、先端は細く垂れる）
function dripstone(g, x, y, z, L, r0, dir, col, rng) {
  const n = L > 0.8 ? 2 + Math.floor(rng() * 3) : 1;
  for (let k = 0; k < n; k++) { const s = k ? 0.45 + rng() * 0.4 : 1, ox = k ? (rng() - 0.5) * r0 * 2.6 : 0, oz = k ? (rng() - 0.5) * r0 * 2.6 : 0, l = L * s, r = r0 * (k ? 0.75 : 1), P = [], R = [];
    for (let q = 0; q <= 5; q++) { const t = q / 5, wob = Math.sin(t * 7 + k * 3) * r * 0.25; P.push([ox + wob * (rng() - 0.5), dir * (t * l - (dir < 0 ? -0.2 : 0.1)), oz + wob * (rng() - 0.5)]); R.push(Math.max(0.006, r * (1.5 - t * 1.35) * (1 + (q % 2) * 0.12 * (q < 5 ? 1 : 0)))); }
    g.tube(P, R, col, { x, y, z }, 0, 7, null, true);
    for (let q = 1; q < 4; q++) if (rng() < 0.6) { const t = q / 5 + rng() * 0.08; g.ellipsoid(r * (1.25 - t), r * 0.28, r * (1.25 - t), col, { x: x + ox, y: y + dir * t * l, z: z + oz }, 0, 8, 3); } }
}
// v7：発光キノコ（湿った柄・裏のひだ・傘の斑点。光るのは傘の裏と斑点）
function glowMush(g, x, y, z, h, cr, col, rng) {
  const bend = (rng() - 0.5) * 0.12, pm = g.mat, cc = hexToRgb(col);
  g.mat = M(MAT.SKIN, 0.2); g.tube([[x, y, z], [x + bend * 0.5, y + h * 0.55, z], [x + bend, y + h, z + bend * 0.3]], [0.02 + cr * 0.16, 0.016 + cr * 0.12, 0.014 + cr * 0.1], [0.78, 0.84, 0.8], null, 0, 7, null, false);
  g.mat = 0; const top = [x + bend, y + h, z + bend * 0.3];
  g.ellipsoid(cr * 0.92, cr * 0.16, cr * 0.92, cc.map(v => v * 0.9), { x: top[0], y: top[1] - cr * 0.06, z: top[2] }, 0, 14, 3, 0.75); // 裏のひだ（強く光る）
  g.mat = M(MAT.SKIN, 0.35); g.ellipsoid(cr, cr * 0.5, cr, cc.map(v => v * 0.45 + 0.06), { x: top[0], y: top[1] + cr * 0.12, z: top[2] }, 0, 14, 7); g.mat = 0; // 傘（落ち着いた色）
  for (let k = 0; k < 5; k++) { const a = k * 2.4 + rng(), rr = cr * (0.25 + rng() * 0.45); g.ellipsoid(cr * 0.12, cr * 0.05, cr * 0.12, cc.map(v => Math.min(1, v * 0.8 + 0.25)), { x: top[0] + Math.cos(a) * rr, y: top[1] + cr * 0.12 + cr * 0.48 * Math.sqrt(1 - (rr / cr) ** 2), z: top[2] + Math.sin(a) * rr }, 0, 6, 3, 0.65); }
  g.mat = pm;
}
export class World {
  constructor(seed = 77123) {
    this.seed = seed; this.nz = makeNoise(seed); this.N = N; this.CELL = CELL;
    this.h = new Float32Array((N + 1) * (N + 1)); this.b = new Uint8Array((N + 1) * (N + 1));
    for (let z = 0; z <= N; z++) for (let x = 0; x <= N; x++) {
      const wx = -HALF + x * CELL, wz = -HALF + z * CELL, h = this.rawH(wx, wz);
      this.h[z * (N + 1) + x] = h;
    }
    // 山岳部をなめらかに（尖りすぎた峰を侵食したような形に）
    for (let pass = 0; pass < 2; pass++) {
      const W = N + 1, src = this.h.slice();
      for (let z = 1; z < N; z++) for (let x = 1; x < N; x++) {
        const i = z * W + x, h = src[i]; if (h < 16 * HS) continue; const w = clamp((h - 16 * HS) / (45 * HS), 0, 1) * 0.8;
        const avg = (src[i - 1] + src[i + 1] + src[i - W] + src[i + W] + (src[i - W - 1] + src[i - W + 1] + src[i + W - 1] + src[i + W + 1]) * 0.7 + h) / 6.8;
        this.h[i] = h + (avg - h) * w;
      }
    }
    for (let z = 0; z <= N; z++) for (let x = 0; x <= N; x++) { const wx = -HALF + x * CELL, wz = -HALF + z * CELL; this.b[z * (N + 1) + x] = this.calcBiome(wx, wz, this.h[z * (N + 1) + x]); }
    this.genSpecial(); Geo.detail = (G.detail && G.detail.lm) || 1; this.genLandmarks(); Geo.detail = 1; this.genLava(); this.genNodes(); this.genCaves(); this.genArenas(); this.applyRelief(); this.relocateSpawns();
    const offsets=this.noteOffsets=this.notes.map(o=>o.y-this.terrainH(o.x,o.z));
    ridges(this);
    this.notes.forEach((o,i)=>{if(Number.isFinite(offsets[i]))o.y=this.terrainH(o.x,o.z)+offsets[i]});
  }
  // ===== v12.8：起伏を足す（なだらかな丘・台地のふちの崖）。木・岩の位置や洞窟・遺跡・オベリスクは以前のまま =====
  // 海岸の近く・湿地・火山・深淵の島・遺跡や洞窟の入口のまわりは足さない（境目はなめらかに）。足す前の高さ h0 を残しておき、
  // 以前から拠点のある場所は protect() で元の高さに戻す（建物が埋まったり浮いたりしないように）
  applyRelief() {
    const W1 = N + 1, n = this.nz, h = this.h, h0 = this.h0 = h.slice();
    // 地帯ごとの強さ（草原・森は強く、山・雪は弱く、海岸・湿地・火山は0）を少しぼかして、境目に段ができないように
    const BW = { [B.GRASS]: 1, [B.FOREST]: 0.9, [B.MOUNTAIN]: 0.45, [B.SNOW]: 0.3 }; let w = new Float32Array(W1 * W1);
    for (let k = 0; k < w.length; k++) w[k] = (BW[this.b[k]] || 0) * smooth(2, 14, h0[k]);
    for (const [mx, mz, mr] of [...(this.landmarks || []).map(l => [l.x, l.z, (l.r || 15) + 25]), ...(this.obelisks || []).map(o => [o.x, o.z, 55]), ...(this.caveEntrances || []).map(c => [c.x, c.z, 115])]) {
      const R2 = mr + 45, i0 = Math.max(0, Math.floor((mx - R2 + HALF) / CELL)), i1 = Math.min(N, Math.ceil((mx + R2 + HALF) / CELL)), j0 = Math.max(0, Math.floor((mz - R2 + HALF) / CELL)), j1 = Math.min(N, Math.ceil((mz + R2 + HALF) / CELL));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const d = Math.hypot(-HALF + i * CELL - mx, -HALF + j * CELL - mz); if (d < R2) w[j * W1 + i] *= smooth(mr, R2, d); } }
    for (let pass = 0; pass < 2; pass++) { const t = new Float32Array(w.length), R = 3; // 横・縦にぼかす
      for (let j = 0; j <= N; j++) { let acc = 0; for (let i = -R; i <= R; i++) acc += w[j * W1 + Math.max(0, Math.min(N, i))]; for (let i = 0; i <= N; i++) { t[j * W1 + i] = acc / (2 * R + 1); acc += w[j * W1 + Math.min(N, i + R + 1)] - w[j * W1 + Math.max(0, i - R)]; } }
      for (let i = 0; i <= N; i++) { let acc = 0; for (let j = -R; j <= R; j++) acc += t[Math.max(0, Math.min(N, j)) * W1 + i]; for (let j = 0; j <= N; j++) { w[j * W1 + i] = acc / (2 * R + 1); acc += t[Math.min(N, j + R + 1) * W1 + i] - t[Math.max(0, j - R) * W1 + i]; } } }
    // 形の元になる場（粗い格子で計算して補間：丘の高さ・崖の等高線・崖か坂か）
    const C2 = 2, CW = N / C2 + 1, FH = new Float32Array(CW * CW), FD = new Float32Array(CW * CW), FM = new Float32Array(CW * CW), FC = new Float32Array(CW * CW);
    for (let j = 0; j < CW; j++) for (let i = 0; i < CW; i++) { const k = j * W1 * C2 + i * C2; if (w[k] <= 0.001 && w[Math.min(w.length - 1, k + C2)] <= 0.001 && w[Math.min(w.length - 1, k + C2 * W1)] <= 0.001) continue;
      const x = -HALF + i * C2 * CELL, z = -HALF + j * C2 * CELL, c = j * CW + i;
      FH[c] = n.fbm(x * 0.003 + 31, z * 0.003 - 17, 3); FD[c] = n.fbm(x * 0.012 - 5, z * 0.012 + 8, 2);
      const qx = x + n.fbm(x * 0.0028 + 2, z * 0.0028 + 9, 2) * 210, qz = z + n.fbm(x * 0.0028 + 7, z * 0.0028 - 3, 2) * 210;
      FM[c] = n.fbm(qx * 0.00125 - 13, qz * 0.00125 + 21, 3); FC[c] = smooth(-0.1, 0.3, n.fbm(x * 0.0035 + 50, z * 0.0035 - 40, 2)); }
    const bil = (F, i, j) => { const fi = i / C2, fj = j / C2, i0 = Math.min(CW - 2, Math.floor(fi)), j0 = Math.min(CW - 2, Math.floor(fj)), ti = fi - i0, tj = fj - j0, a = F[j0 * CW + i0], b = F[j0 * CW + i0 + 1], c = F[(j0 + 1) * CW + i0], d = F[(j0 + 1) * CW + i0 + 1]; return (a + (b - a) * ti) * (1 - tj) + (c + (d - c) * ti) * tj; };
    for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) { const k = j * W1 + i, wk = w[k]; if (wk <= 0.001) continue;
      const hill = Math.max(0, bil(FH, i, j) + 0.2) * 19 + bil(FD, i, j) * 3, m = bil(FM, i, j), cw = 0.07 - 0.055 * bil(FC, i, j);
      const cliff = smooth(0, cw, m) * 11 + smooth(0.3, 0.3 + cw, m) * 8; // 台地のふち（2段）。切り立った崖の所と、ゆるい坂で登れる所がある
      h[k] = h0[k] + Math.max(0, hill + cliff - 4) * HS * wk; }
    this.hR = h.slice(); this.ringSync();
    // 高さが変わった所に置いてある物を合わせる（資源・ノート・内陸の目覚める場所）
    const at = (A, x, z) => { const fx = (x + HALF) / CELL, fz = (z + HALF) / CELL; if (fx < 0 || fz < 0 || fx >= N || fz >= N) return 0; const ix = Math.floor(fx), iz = Math.floor(fz), tx = fx - ix, tz = fz - iz, a = A[iz * W1 + ix], b = A[iz * W1 + ix + 1], c = A[(iz + 1) * W1 + ix], d = A[(iz + 1) * W1 + ix + 1]; return tx + tz < 1 ? a + (b - a) * tx + (c - a) * tz : d + (c - d) * (1 - tx) + (b - d) * (1 - tz); };
    const dl = (x, z) => this.terrainH(x, z) - at(h0, x, z);
    for (const nd of this.nodes) if (nd.cave == null) nd.y = this.terrainH(nd.x, nd.z);
    for (const o of [...(this.notes || []), ...(this.spawns || [])]) if (o && o.y != null) o.y += dl(o.x, o.z);
  }
  h0At(x, z) { const A = this.h0 || this.h, W1 = N + 1, fx = (x + HALF) / CELL, fz = (z + HALF) / CELL; if (fx < 0 || fz < 0 || fx >= N || fz >= N) return -40; const ix = Math.floor(fx), iz = Math.floor(fz), tx = fx - ix, tz = fz - iz, a = A[iz * W1 + ix], b = A[iz * W1 + ix + 1], c = A[(iz + 1) * W1 + ix], d = A[(iz + 1) * W1 + ix + 1]; return tx + tz < 1 ? a + (b - a) * tx + (c - a) * tz : d + (c - d) * (1 - tx) + (b - d) * (1 - tz); }
  ringSync() { if (this.ringIdx) for (let q = 0; q < this.ringIdx.length; q++) this.ringNewH[q] = this.h[this.ringIdx[q]]; } // 広げた陸地の「今の高さ」の控え（崖の岩を並べる時に入れ替えるので）
  // v12.8：以前から拠点のある場所（[x, z, 半径] の並び）は、起伏を足す前の高さに戻す。地形のメッシュ・水の高さの画像・崖の岩・資源の高さも作り直す
  protect(list, bases=[]) {
    const legacy=bases.length?mask(this,bases):null;
    if (!this.h0 || !this.hR) return 0; const W1 = N + 1, kw = new Float32Array(W1 * W1);
    for (const z of list || []) { const zx = +z[0], zz = +z[1], zr = +z[2] || 12, R2 = zr + 20; if (!isFinite(zx) || !isFinite(zz)) continue;
      const i0 = Math.max(0, Math.floor((zx - R2 + HALF) / CELL)), i1 = Math.min(N, Math.ceil((zx + R2 + HALF) / CELL)), j0 = Math.max(0, Math.floor((zz - R2 + HALF) / CELL)), j1 = Math.min(N, Math.ceil((zz + R2 + HALF) / CELL));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const d = Math.hypot(-HALF + i * CELL - zx, -HALF + j * CELL - zz), t = smooth(R2, zr, d), k = j * W1 + i; if (t > kw[k]) kw[k] = t; } }
    this.keepN = (list || []).length; const changed = []; for (let k = 0; k < kw.length; k++) { const base=legacy?lerp(this.hR[k],this.h14[k],legacy[k]):this.hR[k], nh=lerp(base,this.h0[k],kw[k]); if (Math.abs(nh - this.h[k]) > 1e-3) { this.h[k] = nh; changed.push(k); } }
    if (!changed.length) return 0; this.ringSync();
    if (this.R && this.chunks) { const cs = N / 24, dirty = new Set();
      for (const k of changed) { const i = k % W1, j = (k / W1) | 0; for (const di of [-1, 0, 1]) for (const dj of [-1, 0, 1]) dirty.add(Math.floor(Math.max(0, Math.min(N - 1, i + di)) / cs) + ',' + Math.floor(Math.max(0, Math.min(N - 1, j + dj)) / cs)); }
      for (const ch of this.chunks) { if (!ch.built || !dirty.has((ch.x0 / cs) + ',' + (ch.z0 / cs))) continue; this.freeChunk(ch); this.buildChunk(ch); }
      this.R.setHeightmap(this.h, N + 1, N + 1, -HALF, -HALF, HALF * 2);
      if (this.cliffInst) { for (const I of this.cliffInst) try { this.R.gl.deleteVertexArray(I.vao); this.R.gl.deleteBuffer(I.ibuf); } catch { } this.buildCliffs(this.R); } }
    for (const nd of this.nodes) if (nd.cave == null) { const y = this.terrainH(nd.x, nd.z); if (Math.abs(y - nd.y) > 0.01) { nd.y = y; if (nd.inst) { this.setNodeMatrix(nd, false); nd.inst.dirty = true; } } }
    this.notes.forEach((o,i)=>{const h=this.noteOffsets[i];if(Number.isFinite(h))o.y=this.terrainH(o.x,o.z)+h});
    this.nearDirty = true; return changed.length;
  }
  // ---- 地形関数 ----
  // 設計座標（D）で地形を作り、WS倍に引き伸ばして広い島にする
  landD(x, z) { const n = this.nz; let d = Math.hypot(x, z * 1.08) / 840; d += n.fbm(x * 0.0018 + 11, z * 0.0018 - 7, 3) * 0.2; return smooth(1.04, 0.74, d); }
  volcD(x, z) { const d = Math.hypot(x + 470, z + 120); return Math.exp(-(d * d) / (2 * 150 * 150)); }
  swampD(x, z) { const d = Math.hypot(x - 450, z - 170) + this.nz.fbm(x * 0.01, z * 0.01, 2) * 40; return smooth(270, 130, d); }
  riverXD(z) { return 70 * Math.sin(z * 0.0065 + 0.8) + 30 + 25 * Math.sin(z * 0.017); }
  hillsD(x, z) { const d = Math.hypot(x - 260, z - 60) + this.nz.fbm(x * 0.006, z * 0.006, 2) * 60; return smooth(300, 120, d); }
  land(x, z) { return this.landD(x / WS, z / WS); }
  volc(x, z) { return this.volcD(x / WS, z / WS); }
  swamp(x, z) { return this.swampD(x / WS, z / WS); }
  riverX(z) { return this.riverXD(z / WS) * WS; }
  rawH(x, z) {
    x /= WS; z /= WS;
    // v11：本島から遠い外洋は、本島の計算をしても必ず -40 になる（ここで省いて広い地図でも軽く）。その上に外側の島を足す
    if (Math.hypot(x, z * 1.08) / 840 > 1.32) { let h = -40; h = this.abyssH(x, z, h); return h > 0 ? h * HS : h; }
    const n = this.nz, land = this.landD(x, z);
    let h = -40 * Math.pow(1 - land, 1.5) + 6 * land;
    const inl = smooth(0.82, 0.99, land);
    h += n.fbm(x * 0.006, z * 0.006, 4) * 6 * inl;
    h += Math.max(0, n.fbm(x * 0.0032 + 5, z * 0.0032 + 3, 4)) * 42 * inl;
    const north = smooth(-60, -520, z);
    const r = n.ridge(x * 0.0035 + 3, z * 0.0035 - 2, 5); h += r * r * 190 * north * inl;
    const vd = Math.hypot(x + 470, z + 120); h += Math.exp(-(vd * vd) / (2 * 150 * 150)) * 160 * land - Math.exp(-(vd * vd) / (2 * 24 * 24)) * 60;
    // 丘陵地帯：なだらかに波打つ丘
    const hl = this.hillsD(x, z) * inl * (1 - smooth(0.3, 0.6, this.volcD(x, z))); h += hl * (Math.max(0, n.fbm(x * 0.012 + 9, z * 0.012 - 4, 3) + 0.25) * 22);
    const sw = this.swampD(x, z) * land; h = h * (1 - sw) + (1.0 + n.fbm(x * 0.02, z * 0.02, 2) * 2.6) * sw;
    // 川
    if (z > -440) { const dx = Math.abs(x - this.riverXD(z)); const rm = smooth(30, 9, dx) * smooth(-440, -360, z) * land; h = lerp(h, -3.2, rm * 0.95); }
    // 中央の湖
    const ld = Math.hypot(x - 180, z - 380); const lm = smooth(70, 30, ld) * land; h = lerp(h, -4, lm * 0.9);
    h = this.abyssH(x, z, h);
    return h > 0 ? h * HS : h;
  }
  // 深淵の島：黒い火山岩の山・火口・島を横切る深い渓谷（ワイバーンの谷）
  abyssH(x, z, h) {
    const n = this.nz, ad = Math.hypot(x - ABYSS.x, z - ABYSS.z);
    if (ad < 230) {
      const isl = smooth(170, 112, ad + n.fbm(x * 0.02 + 3, z * 0.02 - 5, 3) * 24), rg = n.ridge(x * 0.012 + 7, z * 0.012 - 3, 4);
      let ih = 3 + 64 * Math.exp(-((ad / 64) ** 2)) + rg * rg * 36 * smooth(120, 50, ad) + n.fbm(x * 0.03, z * 0.03, 3) * 6 - Math.exp(-((ad / 15) ** 2)) * 30;
      const tr = Math.abs((x - ABYSS.x) * 0.6 + (z - ABYSS.z) * 0.8 - 10 + n.fbm(x * 0.02, z * 0.02, 2) * 14); ih -= smooth(16, 4, tr) * 26 * smooth(118, 70, ad);
      const hi = -44 * (1 - isl) + ih * isl; if (hi > h) h = hi;
    }
    return h;
  }
  calcBiome(x, z, h) {
    if (h < -1.2) return B.OCEAN;
    x /= WS; z /= WS; h = h > 0 ? h / HS : h;
    if (Math.hypot(x - ABYSS.x, z - ABYSS.z) < 200) return h > 22 || h < 3.5 ? B.VOLCANO : B.FOREST; // 深淵の島：黒い火山岩と、胞子の舞うジャングル
    if (this.ringM) { const gx = Math.round((x * WS + HALF) / CELL), gz = Math.round((z * WS + HALF) / CELL); if (gx >= 0 && gz >= 0 && gx <= N && gz <= N && this.ringM[gz * (N + 1) + gx]) return this.ringBiome(x, z, h); } // v11：広げた陸地
    const land = this.landD(x, z), v = this.volcD(x, z);
    if (v > 0.3 && h > 10) return B.VOLCANO;
    if ((z < -360 && h > 45) || h > 115) return B.SNOW;
    if (h > 58) return B.MOUNTAIN;
    if (this.swampD(x, z) > 0.45) return B.SWAMP;
    if (h < 4.2 && land < 0.97) return B.BEACH;
    if (this.nz.fbm(x * 0.0042 + 40, z * 0.0042 - 20, 3) > 0.06 || (z < -150 && z > -400)) return B.FOREST;
    return B.GRASS;
  }
  gridBiome(x, z) { const fx = Math.round((x + HALF) / CELL), fz = Math.round((z + HALF) / CELL); if (fx < 0 || fz < 0 || fx > N || fz > N) return B.OCEAN; return this.b[fz * (N + 1) + fx]; }
  // ===== v11：本島を外へ広げる =====
  // 以前の陸地は1マスも変えない。以前の海（高さ0.6未満・以前の海岸より外）だけを、新しい陸地に置きかえる。
  // 方角ごとに地形と危険度が変わる：南＝草原（★1）・南東/南西＝森と川（★2）・東＝沼（★3）・北東＝巨木の森（★3、深淵の島のまわりは湾のまま）・北/北西＝雪山（★4）・西＝第二の火山と灰の台地（★4）
  ringSector(x, z) { const n = this.nz, th = Math.atan2(x, z) + n.fbm(x * 0.0016 + 21, z * 0.0016 - 4, 2) * 0.45; const w = []; let sum = 0;
    for (let k = 0; k < 8; k++) { const c = Math.cos(th - RING_SEC[k].a); const v = c > 0 ? c ** 8 : 0; w.push(v); sum += v; } for (let k = 0; k < 8; k++) w[k] /= sum || 1; return w; }
  ringH(x, z) { // 設計座標
    const n = this.nz; let d = Math.hypot(x, z * 1.08) / 840 + n.fbm(x * 0.0018 + 11, z * 0.0018 - 7, 3) * 0.2; // 本島と同じものさし（以前の海岸≒0.84）
    const D2 = 1.74 + n.fbm(x * 0.0012 - 3, z * 0.0012 + 5, 3) * 0.24; // 新しい海岸
    let landR = smooth(D2, D2 - 0.13, d);
    // 深淵の島は北東の湾に残す（島のまわりは深い海のまま）
    const al = (x - z) * 0.7071, pr = Math.abs(x + z) * 0.7071, bw = 250 + Math.max(0, al - 900) * 0.5;
    landR *= 1 - (1 - smooth(bw - 90, bw + 40, pr)) * smooth(620, 820, al); landR *= smooth(330, 430, Math.hypot(x - ABYSS.x, z - ABYSS.z));
    landR *= smooth(1610, 1520, x) * smooth(-1880, -1790, x) * smooth(1880, 1790, z) * smooth(-1880, -1790, z); // 地図の端（東は洞窟の空間の手前まで）
    if (landR <= 0) return -40;
    const t = clamp((d - 0.86) / Math.max(0.2, D2 - 0.86), 0, 1), rise = smooth(0.02, 0.38, t), w = this.ringSector(x, z);
    const f1 = n.fbm(x * 0.004 + 3, z * 0.004 - 9, 3), f2 = n.fbm(x * 0.0022 - 7, z * 0.0022 + 1, 3), rg = n.ridge(x * 0.0038 + 5, z * 0.0038 - 2, 4);
    const T = [2 + Math.max(0, f2) * 18 + f1 * 2, 4 + f1 * 5 + Math.max(0, f2) * 22, 1.4 + f1 * 1.2, 7 + f1 * 7 + Math.max(0, f2) * 26,
      20 + rg * rg * 85 * smooth(0.15, 0.6, t) + Math.max(0, f2) * 20 + f1 * 5, 16 + rg * rg * 70 * smooth(0.15, 0.6, t) + Math.max(0, f2) * 16 + f1 * 4, 16 + Math.max(0, f2) * 22 + rg * rg * 18, 3 + Math.max(0, f2) * 24 + f1 * 3];
    let top = 0; for (let k = 0; k < 8; k++) top += w[k] * T[k];
    // 西の第二の火山（火口つき）
    const vd = Math.hypot(x - RING_VOLC.x, z - RING_VOLC.z); top += Math.exp(-((vd / 100) ** 2)) * 135 - Math.exp(-((vd / 17) ** 2)) * 55;
    let h = 0.9 + top * rise + n.fbm(x * 0.03, z * 0.03, 2) * 0.6 * rise;
    // 大河をそのまま新しい海岸までのばす
    if (z > -440) { const rm = smooth(30, 9, Math.abs(x - this.riverXD(z))) * smooth(-440, -360, z); h = h + (-3.2 - h) * rm; }
    // 難破船のまわりは入り江のまま
    for (const l of this.landmarks) if (l.type === 'ship') { const sd = Math.hypot(x - l.x / WS, z - l.z / WS); if (sd < 70) h = Math.min(h, lerp(-2.5, h, smooth(28, 70, sd))); }
    return -40 * Math.pow(1 - landR, 1.5) + h * landR;
  }
  ringBiome(x, z, h) { // 設計座標・HSで割った高さ
    const w = this.ringSector(x, z); let k = 0; for (let q = 1; q < 8; q++) if (w[q] > w[k]) k = q;
    if (h < 1.7 || (h < 3.8 && this.ringCoast && this.ringCoast(x, z))) return B.BEACH;
    const f = this.nz.fbm(x * 0.0042 + 40, z * 0.0042 - 20, 3), vd = Math.hypot(x - RING_VOLC.x, z - RING_VOLC.z);
    switch (RING_SEC[k].id) {
      case 's': return f > 0.12 ? B.FOREST : B.GRASS;
      case 'se': case 'sw': return f > -0.06 ? B.FOREST : B.GRASS;
      case 'e': return h < 9 ? B.SWAMP : B.FOREST;
      case 'ne': return h > 60 ? B.MOUNTAIN : B.FOREST;
      case 'n': case 'nw': return h > 30 ? B.SNOW : h > 14 ? B.MOUNTAIN : B.FOREST;
      case 'w': return vd < 150 && h > 10 ? B.VOLCANO : h > 15 ? B.MOUNTAIN : B.GRASS;
    }
    return B.GRASS;
  }
  expandMain() {
    const W1 = N + 1, M = this.ringM = new Uint8Array(W1 * W1), idx = [], oh = [], ob = [];
    for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) {
      const k = j * W1 + i, h0 = this.h[k]; if (h0 >= 0.6) continue; const x = (-HALF + i * CELL) / WS, z = (-HALF + j * CELL) / WS;
      if (Math.hypot(x, z * 1.08) / 840 < 0.74) continue; // 以前の島の内側（川・湖・沼）はさわらない
      if (Math.hypot(x - ABYSS.x, z - ABYSS.z) < 240) continue;
      let h = this.ringH(x, z); h = h > 0 ? h * HS : h; if (h <= h0 + 0.05) continue;
      M[k] = 1; idx.push(k); oh.push(h0); ob.push(this.b[k]); this.h[k] = h;
    }
    // 高い山はなめらかに（本島と同じやり方。広げたマスだけ）
    for (let pass = 0; pass < 2; pass++) { const src = this.h.slice(); for (const i of idx) { const h = src[i]; if (h < 16 * HS) continue; const zz = Math.floor(i / W1), xx = i % W1; if (xx < 1 || zz < 1 || xx >= N || zz >= N) continue; const wv = clamp((h - 16 * HS) / (45 * HS), 0, 1) * 0.8; const avg = (src[i - 1] + src[i + 1] + src[i - W1] + src[i + W1] + (src[i - W1 - 1] + src[i - W1 + 1] + src[i + W1 - 1] + src[i + W1 + 1]) * 0.7 + h) / 6.8; this.h[i] = h + (avg - h) * wv; } }
    this.ringCoast = (x, z) => { const d = Math.hypot(x, z * 1.08) / 840; return d > 1.3; };
    for (const i of idx) { const x = -HALF + (i % W1) * CELL, z = -HALF + Math.floor(i / W1) * CELL; this.b[i] = this.calcBiome(x, z, this.h[i]); }
    this.ringIdx = Int32Array.from(idx); this.ringOldH = Float32Array.from(oh); this.ringOldB = Uint8Array.from(ob);
    this.ringNewH = new Float32Array(idx.length); this.ringNewB = new Uint8Array(idx.length); for (let q = 0; q < idx.length; q++) { this.ringNewH[q] = this.h[idx[q]]; this.ringNewB[q] = this.b[idx[q]]; }
  }
  // 以前の高さに一時的に戻す（true）／広げた高さに戻す（false）
  ringSwap(old) { if (!this.ringIdx) return; const H = old ? this.ringOldH : this.ringNewH, Bb = old ? this.ringOldB : this.ringNewB; for (let q = 0; q < this.ringIdx.length; q++) { this.h[this.ringIdx[q]] = H[q]; this.b[this.ringIdx[q]] = Bb[q]; } }
  // ---- 問い合わせ ----
  terrainH(x, z) {
    const fx = (x + HALF) / CELL, fz = (z + HALF) / CELL;
    if (fx < 0 || fz < 0 || fx >= N || fz >= N) return -40;
    const ix = Math.floor(fx), iz = Math.floor(fz), tx = fx - ix, tz = fz - iz, W = N + 1, h = this.h;
    const a = h[iz * W + ix], b = h[iz * W + ix + 1], c = h[(iz + 1) * W + ix], d = h[(iz + 1) * W + ix + 1];
    // 三角形分割に合わせた補間
    if (tx + tz < 1) return a + (b - a) * tx + (c - a) * tz;
    return d + (c - d) * (1 - tx) + (b - d) * (1 - tz);
  }
  // 地域キー（丘陵・レッドウッド・川辺など）。該当しなければバイオームのキー
  regionAt(x, z, b = this.biomeAt(x, z)) {
    const bk = BIOME_KEY[b]; if (b !== B.OCEAN && inAbyssW(x, z)) return 'abyss';
    if (b === B.GRASS || b === B.FOREST || b === B.BEACH) { const dz = z / WS; if (dz > -440 && Math.abs(x / WS - this.riverXD(dz)) < 36 && this.terrainH(x, z) < 16) return 'river'; }
    if ((b === B.GRASS || b === B.FOREST || b === B.MOUNTAIN) && this.hillsD(x / WS, z / WS) > 0.5) return 'hills';
    if (b === B.FOREST && z < -150 * WS) return 'redwood';
    return bk;
  }
  regionName(x, z) { const b = this.biomeAt(x, z); const r = this.regionAt(x, z, b); return REGION_N[r] || BIOME_N[b]; }
  biomeAt(x, z) {
    const zone = this.zoneAt(x, z); if (zone) return zone.kind === 'cave' ? B.CAVE : B.ARENA;
    const fx = Math.round((x + HALF) / CELL), fz = Math.round((z + HALF) / CELL);
    if (fx < 0 || fz < 0 || fx > N || fz > N) return B.OCEAN; return this.b[fz * (N + 1) + fx];
  }
  // 地面の高さ（洞窟・アリーナ含む）
  groundH(x, z) {
    const zone = this.zoneAt(x, z); if (zone) return zone.kind === 'cave' && zone.fh ? caveFloor(zone, x, z) : zone.y;
    return this.terrainH(x, z);
  }
  zoneAt(x, z) {
    if (x > 2950) { if (!this.caves) return null; for (const c of this.caves) if (x >= c.x0 - 2 && x <= c.x1 + 2 && z >= c.z0 - 2 && z <= c.z1 + 2) return c; return null; } // v11：歩ける範囲（BOUND.x1）より東だけが洞窟の空間
    if (x < -3700) { if (!this.arenas) return null; for (const a of this.arenas) if (Math.hypot(x - a.x, z - a.z) < a.r + 40) return a; return null; } // 守護者の間は地図の西の外
    return null;
  }
  normal(x, z) { const e = 1.5, hl = this.terrainH(x - e, z), hr = this.terrainH(x + e, z), hd = this.terrainH(x, z - e), hu = this.terrainH(x, z + e); const nx = hl - hr, nz = hd - hu, ny = 2 * e, l = Math.hypot(nx, ny, nz); return [nx / l, ny / l, nz / l]; }
  slope(x, z) { return 1 - this.normal(x, z)[1]; }
  waterDepth(x, z) { const zone = this.zoneAt(x, z); if (zone) { const w = this.waterY(x, z, zone); return w > -1e8 ? w - this.groundH(x, z) : 0; } return SEA - this.terrainH(x, z); }
  // v12.5：水面の高さ（外は海面、洞窟の中は地底湖の水面、なければ -1e9）
  waterY(x, z, zone = this.zoneAt(x, z)) { if (!zone) return SEA; return zone.kind === 'cave' && zone.fl ? caveWater(zone, x, z) : -1e9; }
  caveFlags(x, z, zone = this.zoneAt(x, z)) { if (!zone || zone.kind !== 'cave' || !zone.fl) return 0; const i = caveCell(zone, x, z); return i >= 0 && zone.grid[i] ? zone.fl[i] : 0; }
  caveCeilAt(x, z, zone = this.zoneAt(x, z)) { return zone && zone.kind === 'cave' && zone.ceil ? caveCeil(zone, x, z) : 1e9; }
  caveLavaY(x, z, zone = this.zoneAt(x, z)) { if (!zone || !zone.fl) return -1e9; const i = caveCell(zone, x, z); return i >= 0 && zone.grid[i] && zone.fl[i] & CF.LAVA ? zone.y + zone.wl[i] : -1e9; }
  // 進む先が登れない岩棚か（クライミングピック・つる）：{ top, vine }
  caveCliffAhead(pos, dx, dz, zone = this.zoneAt(pos.x, pos.z)) {
    if (!zone || zone.kind !== 'cave' || !zone.fh) return null; const i0 = caveCell(zone, pos.x, pos.z); if (i0 < 0 || !zone.grid[i0]) return null;
    for (const k of [0.75, 1.3]) { const j = caveCell(zone, pos.x + dx * k, pos.z + dz * k); if (j < 0 || j === i0 || !zone.grid[j]) continue; const top = zone.y + zone.fh[j]; if (top > pos.y + STEP && top < pos.y + 12) return { top, vine: !!((zone.fl[i0] | zone.fl[j]) & CF.VINE) }; }
    return null; }
  // 気温（°C）
  temperature(x, y, z, dayHeat) {
    const zone = this.zoneAt(x, z);
    if (zone) { if (zone.kind !== 'cave') return zone.temp ?? 25; let t = zone.temp ?? 14; const f = this.caveFlags(x, z, zone); if (f & CF.COLD) t -= 28; if (f & CF.LAVA || (zone.theme === 'magma' && this.caveLavaNear(x, z, zone))) t += 10; if (f & CF.WATER && y < this.waterY(x, z, zone) - 0.8) t -= zone.theme === 'ice' ? 22 : 4; return t; }
    const b = this.biomeAt(x, z); let t = BASE_TEMP[b];
    if (b !== B.VOLCANO) t -= Math.max(0, y / HS - 15) * 0.11; else { const d = Math.hypot(x / WS + 470, z / WS + 120); if (d < 60) t += 14; }
    if (b === B.SNOW) t -= Math.max(0, -z / WS - 400) * 0.02;
    t += dayHeat; // 昼:+4 夜:-7
    if (b === B.VOLCANO && this.lavaAt(x, z, 10)) t += 18;
    if (b === B.SNOW || b === B.MOUNTAIN) { const sp = this.springAt(x, z); if (sp) t += sp; }
    if (inAbyssW(x, z)) t += 4 + (G.weather && G.weather.abyss === 'heat' ? 18 : 0); // 深淵の島は暑く、熱波ではさらに灼熱
    return t;
  }
  // 地形レイキャスト
  raycast(ox, oy, oz, dx, dy, dz, max = 200, step = 0.5) {
    let px = ox, py = oy, pz = oz;
    for (let t = 0; t < max; t += step) {
      px = ox + dx * t; py = oy + dy * t; pz = oz + dz * t;
      if (py <= this.groundH(px, pz)) { // 二分探索
        let a = t - step, b2 = t; for (let k = 0; k < 6; k++) { const m = (a + b2) / 2; if (oy + dy * m <= this.groundH(ox + dx * m, oz + dz * m)) b2 = m; else a = m; }
        return { t: b2, x: ox + dx * b2, y: oy + dy * b2, z: oz + dz * b2 };
      }
      if (t > 20) step = 1;
    }
    return null;
  }

  // ---- 特殊地点 ----
  // 崖のふもとを探す：急斜面から下り方向へたどり、背後に高い崖がそびえる平らな地点（洞窟の入口は崖の外側を向く）
  findCliff(tx, tz, rng) {
    const grad = (x, z) => { const e = 2; return [(this.terrainH(x + e, z) - this.terrainH(x - e, z)) / (2 * e), (this.terrainH(x, z + e) - this.terrainH(x, z - e)) / (2 * e)]; };
    let best = null, bs = -1e9;
    for (let k = 0; k < 2600; k++) {
      const r = 8 + k * 0.16, a = rng() * Math.PI * 2, x = tx + Math.cos(a) * r, z = tz + Math.sin(a) * r, h = this.terrainH(x, z);
      if (h < 4 || this.slope(x, z) < 0.3) continue;
      const g = grad(x, z), gl = Math.hypot(g[0], g[1]); if (gl < 0.4) continue; const dx = -g[0] / gl, dz = -g[1] / gl;
      let bx = x, bz = z, ok = false; for (let s = 0; s < 40; s++) { bx += dx; bz += dz; if (this.slope(bx, bz) < 0.12) { ok = true; break; } }
      if (!ok) continue; const by = this.terrainH(bx, bz); if (by < 2.5) continue;
      const rise = this.terrainH(bx - dx * 12, bz - dz * 12) - by, front = this.slope(bx + dx * 6, bz + dz * 6);
      if (rise < 6 || front > 0.2) continue;
      const sc = Math.min(rise, 18) * 3 - r * 0.15; if (sc > bs) { bs = sc; best = { x: bx, z: bz, y: by, ry: Math.atan2(dx, dz), rise }; }
      if (best && k > 600) break;
    }
    if (best) return best;
    const p = this.findLand(tx, tz, rng, { slope: 0.25, minH: 3 }); return { ...p, ry: Math.atan2(-p.x, -p.z), rise: 0 };
  }
  findLand(tx, tz, rng, opt = {}) { // 目標近くの条件を満たす地点
    for (let k = 0; k < 400; k++) {
      const r = k * 0.8, a = rng() * Math.PI * 2, x = tx + Math.cos(a) * r, z = tz + Math.sin(a) * r, h = this.terrainH(x, z);
      if (h < (opt.minH ?? 2) || h > (opt.maxH ?? 999)) continue;
      if (this.slope(x, z) > (opt.slope ?? 0.15)) continue;
      if (opt.biome != null && this.calcBiome(x, z, h) !== opt.biome) continue;
      return { x, z, y: h };
    }
    return { x: tx, z: tz, y: Math.max(this.terrainH(tx, tz), 1) };
  }
  // v7.2：まわりに崖がない（どの方向へ歩いて降りても落下で死なない）場所か
  safeSpot(x, z, R = 16) {
    const h0 = this.terrainH(x, z); if (this.slope(x, z) > 0.14) return false;
    for (let k = 0; k < 12; k++) { const a = k / 12 * Math.PI * 2, cx = Math.cos(a), cz = Math.sin(a); let prev = h0;
      for (let d = 3; d <= R; d += 3) { const h = Math.max(this.terrainH(x + cx * d, z + cz * d), SEA - 1); if (Math.abs(h - prev) > 2.6) return false; prev = h; } }
    return true;
  }
  // 目覚める場所のまわりで、崖でない所をさがす（見つからなければ中心）
  safeAround(c, R = 15) { for (let k = 0; k < 48; k++) { const a = Math.random() * Math.PI * 2, d = Math.sqrt(Math.random()) * R * (k < 32 ? 1 : 0.5), x = c.x + Math.cos(a) * d, z = c.z + Math.sin(a) * d, h = this.terrainH(x, z);
      if (h > 0.8 && this.safeSpot(x, z, 10)) return { x, z, y: this.groundH(x, z) }; } return { x: c.x, z: c.z, y: this.groundH(c.x, c.z) }; }
  // v11.6：島を広げたので、海岸の目覚める場所を新しい外側の海岸へ移す（生成の途中では元の場所を使うので、資源や地形は変わらない）
  relocateSpawns() {
    const ANG = [0.05, 0.75, -0.7, 1.45, -2.3], RK = { beach: 1, grass: 1, river: 1.5, hills: 2, forest: 2, ocean: 1, swamp: 3, redwood: 3, mountain: 4, snow: 4, volcano: 4 };
    const risk = (x, z) => { let t = 0; for (let k = 0; k < 8; k++) { const a = k / 8 * Math.PI * 2; for (const d of [70, 140]) { const qx = x + Math.cos(a) * d, qz = z + Math.sin(a) * d; t += RK[this.regionAt(qx, qz, this.biomeAt(qx, qz))] ?? 2; } } return t / 16; };
    this.spawns0 = this.spawns.map(q => ({ ...q }));
    for (let i = 0; i < ANG.length && i < this.spawns.length; i++) {
      const sp = this.spawns[i]; let best = null, bs = 1e9;
      for (let da = -0.6; da <= 0.6001; da += 0.04) { const a = ANG[i] + da;
        for (let r = 3500; r > 1500; r -= 4) { const x = Math.sin(a) * r, z = Math.cos(a) * r; if (x < BOUND.x0 + 120 || x > BOUND.x1 - 120 || z < BOUND.z0 + 120 || z > BOUND.z1 - 120) continue; if (this.terrainH(x, z) < 1) continue;
          for (let k = 0; k < 10; k++) { const rr = r - k * 4, xx = Math.sin(a) * rr, zz = Math.cos(a) * rr, hh = this.terrainH(xx, zz); if (hh < 1 || hh > 5) continue;
            const sl = this.slope(xx, zz); if (sl > 0.15 || this.volc(xx, zz) > 0.2 || inAbyssW(xx, zz, 120) || this.zoneAt(xx, zz) || !this.safeSpot(xx, zz)) continue;
            const sc = Math.abs(da) * 1.6 + sl * 4 + (risk(xx, zz) - 1) * (sp.diff <= 1 ? 2.2 : 1.2); if (sc < bs) { bs = sc; best = { x: xx, z: zz, y: hh }; } break; }
          break; } }
      if (best) Object.assign(sp, best);
    }
  }
  coastPoint(angle) { // 外側から内へ進み、最初の砂浜を探す
    for (let da = 0; da < 1.2; da += 0.05) for (const sg of [1, -1]) {
      const a = angle + da * sg;
      for (let r = 990 * WS; r > 250 * WS; r -= 3) { const x = Math.sin(a) * r, z = Math.cos(a) * r, h = this.terrainH(x, z); if (h < 1.0) continue; if (h < 4 && this.slope(x, z) < 0.18 && this.volc(x, z) < 0.2 && this.safeSpot(x, z)) return { x, z, y: h }; break; }
    }
    return { x: 0, z: 600 * WS, y: 3 };
  }
  genSpecial() {
    const rng = mulberry32(this.seed + 5);
    // 目覚める場所（diff 1:やさしい 2:ふつう 3:むずかしい 4:とてもむずかしい）。3以上は肉食恐竜の縄張りでリスポーン狩りが起きる
    this.spawns = [
      { n: '南の海岸', diff: 1, ...this.coastPoint(0.05) }, { n: '南東の海岸', diff: 1, ...this.coastPoint(0.75) }, { n: '南西の海岸', diff: 2, ...this.coastPoint(-0.7) },
      { n: '東の海岸', diff: 2, ...this.coastPoint(1.45) }, { n: '北西の海岸', diff: 3, ...this.coastPoint(-2.3) },
    ];
    const OB = [{ id: 'green', n: '緑のオベリスク', col: 0x40ff90, tx: -430, tz: 420, boss: 'queen' }, { id: 'blue', n: '青のオベリスク', col: 0x40a0ff, tx: 560, tz: -170, boss: 'ape' }, { id: 'red', n: '赤のオベリスク', col: 0xff4040, tx: 30, tz: -330, boss: 'dragon' }];
    this.obelisks = OB.map(o => ({ ...o, ...this.findLand(o.tx * WS, o.tz * WS, rng, { slope: 0.12, minH: 3 }) }));
    const CV = [
      { id: 0, n: '狩人の洞窟', tx: -130, tz: 250, art: 'art_fang', diff: 1, col: 0xffb040 },
      { id: 1, n: '群れの洞窟', tx: 390, tz: 260, art: 'art_pack', diff: 2, col: 0x60ff60 },
      { id: 2, n: '叡智の洞窟', tx: 300, tz: -560, art: 'art_wis', diff: 2, col: 0x60c0ff },
      { id: 3, n: '氷の洞窟', tx: -200, tz: -620, art: 'art_rock', diff: 3, col: 0x9ae8ff, ice: true }, // v8：雪山の氷の洞窟
      { id: 4, n: '溶岩の洞窟', tx: -390, tz: -10, art: 'art_fire', diff: 4, col: 0xff6020 },
      // 崖の中の小さなダンジョン（アーティファクトなし・お宝の補給物資と洞窟の生き物）
      { id: 5, n: 'こだまの洞窟', tx: 120, tz: 430, diff: 1, col: 0x9ad870 },
      { id: 6, n: '苔むした洞窟', tx: -300, tz: 120, diff: 2, col: 0x70e0a0 },
      { id: 7, n: '骨の洞窟', tx: 470, tz: -300, diff: 3, col: 0xe0d0a0 },
      { id: 8, n: '冷たい風穴', tx: 60, tz: -560, diff: 3, col: 0xa0e0ff },
    ];
    CV.push({ id: 9, n: '深淵の洞窟', tx: ABYSS.x - 30, tz: ABYSS.z + 55, art: 'art_abyss', diff: 5, col: 0xb060ff, abyss: true }); // 島の最深部の洞窟（最高ランクの設計図とアーティファクト）
    this.caveEntrances = CV.map(c => { const p = this.findCliff(c.tx * WS, c.tz * WS, rng); return { ...c, ...p }; });
    // ワイバーンの巣：深淵の島の渓谷の岩棚（急な斜面の上）に点在
    this.wyvNests = []; for (let k = 0; k < 4000 && this.wyvNests.length < 7; k++) { const a = rng() * Math.PI * 2, r = (20 + rng() * 95) * WS, x = ABYSS.x * WS + Math.cos(a) * r, z = ABYSS.z * WS + Math.sin(a) * r, h = this.terrainH(x, z);
      if (h < 14 || this.slope(x, z) > 0.25) continue; let steep = 0; for (let q = 0; q < 8; q++) { const b = q / 8 * Math.PI * 2; if (h - this.terrainH(x + Math.cos(b) * 9, z + Math.sin(b) * 9) > 6) steep++; } if (steep < 2) continue;
      if (this.wyvNests.some(o => Math.hypot(o.x - x, o.z - z) < 40)) continue; this.wyvNests.push({ id: this.wyvNests.length, x, z, y: h, el: ['f', 'l', 'p'][this.wyvNests.length % 3] }); }
    // 深淵の遺跡（島の火口のふち）
    { const a = 0.7, x = ABYSS.x * WS + Math.cos(a) * 34 * WS, z = ABYSS.z * WS + Math.sin(a) * 34 * WS; this.abyssRuin = { x, z, y: this.terrainH(x, z) }; }
    this.raiseCaveCliffs();
    // ノート
    const keyToB = { beach: B.BEACH, grass: B.GRASS, forest: B.FOREST, swamp: B.SWAMP, snow: B.SNOW, volcano: B.VOLCANO, mountain: B.MOUNTAIN };
    this.notes = NOTES.map((nt, i) => {
      for (let k = 0; k < 4000; k++) { const x = (rng() * 2 - 1) * 880 * WS, z = (rng() * 2 - 1) * 880 * WS, h = this.terrainH(x, z); if (h < 2) continue; if (this.calcBiome(x, z, h) !== keyToB[nt.biome]) continue; if (this.slope(x, z) > 0.2) continue; return { id: nt.id, x, z, y: h }; }
      return { id: nt.id, ...this.findLand(0, 600 * WS, rng) };
    });
  }
  noBuild(x, z) {
    for (const o of this.obelisks) if (Math.hypot(x - o.x, z - o.z) < 35) return true;
    if (this.landmarks) for (const l of this.landmarks) if (Math.hypot(x - l.x, z - l.z) < l.r) return true;
    for (const c of this.caveEntrances) if (Math.hypot(x - c.x, z - c.z) < 25) return true;
    return !!this.zoneAt(x, z);
  }
  // ---- 資源ノード ----
  genNodes() {
    const rng = mulberry32(this.seed + 11); const nodes = []; this.nodes = nodes;
    const add = (type, x, z, s = 1) => { const y = this.terrainH(x, z); nodes.push({ id: nodes.length, t: type, x, y, z, ry: rng() * 6.28, s, dead: 0 }); };
    const tries = Math.round(95000 * WS * WS * 0.9);
    let rng2 = null; const one = (x, z, R) => { const h = this.terrainH(x, z); if (h < 0.6) return; const rng = R;
      const b = this.gridBiome(x, z), sl = this.slope(x, z), r = rng();
      if (this.noBuild(x, z) && r < 0.9) return; if (this.landmarks.some(l => Math.hypot(x - l.x, z - l.z) < l.r + 3)) return; if (this.lavaAt(x, z, 3)) return;
      if (inAbyssW(x, z)) { // 深淵の島：深淵鉱石・黒曜石・鉄・結晶が豊富。下の方は枯れ木と湿地の木のジャングル
        if (b === B.VOLCANO) { if (r < 0.012) add('abyssite', x, z, 0.8 + rng() * 0.6); else if (r < 0.035) add('obsidian', x, z); else if (r < 0.06) add('metal', x, z, 0.9 + rng() * 0.6); else if (r < 0.075) add('crystal', x, z); else if (r < 0.085) add('deadtree', x, z); }
        else if (r < 0.06) add('swamptree', x, z, 0.9 + rng() * 0.5); else if (r < 0.09) add('deadtree', x, z, 1 + rng() * 0.4); else if (r < 0.12) add('bush', x, z); else if (r < 0.13) add('abyssite', x, z, 0.7);
        return; }
      const dense = this.nz.fbm(x * 0.01 + 7, z * 0.01, 2);
      // 丘の上・岩場の小さな鉄鉱脈（序盤でも見つけやすい）
      if ((b === B.GRASS || b === B.FOREST || b === B.BEACH) && h > 13 * HS && sl > 0.06 && r > 0.986) { add('metal', x, z, 0.55 + rng() * 0.3); return; }
      switch (b) {
        case B.BEACH: if (r < 0.07) add('palm', x, z, 0.8 + rng() * 0.5); else if (r < 0.09) add('pebble', x, z); else if (r < 0.1) add('rock', x, z, 0.6 + rng() * 0.5); else if (r < 0.115) add('bush', x, z); break;
        case B.GRASS: if (r < 0.012) add('birch', x, z, 0.8 + rng() * 0.4); else if (r < 0.06 + dense * 0.06) add('oak', x, z, 0.8 + rng() * 0.6); else if (r < 0.14) add('bush', x, z, 0.8 + rng() * 0.5); else if (r < 0.17) add('rock', x, z, 0.6 + rng() * 0.8); else if (r < 0.2) add('pebble', x, z); else if (r < 0.23) add('fiberplant', x, z); break;
        case B.FOREST: if (z < -150 * WS && r < 0.09) add('redwood', x, z, 0.8 + rng() * 0.5); else if (r < 0.04) add('birch', x, z, 0.8 + rng() * 0.5); else if (r < 0.2 + dense * 0.08) add('oak', x, z, 0.9 + rng() * 0.6); else if (r < 0.27) add('bush', x, z); else if (r < 0.29) add('rock', x, z, 0.7 + rng() * 0.6); else if (r < 0.31) add('pebble', x, z); else if (r < 0.33) add('fiberplant', x, z); break;
        case B.SWAMP: if (r < 0.13) add('swamptree', x, z, 0.8 + rng() * 0.5); else if (r < 0.2) add('bush', x, z); else if (r < 0.215) add('oil', x, z); else if (r < 0.24) add('fiberplant', x, z); break;
        case B.SNOW: if (r < 0.008) add('deadtree', x, z, 0.7 + rng() * 0.4); else if (r < 0.06 && h < 130 * HS) add('pine', x, z, 0.8 + rng() * 0.6); else if (r < 0.09) add('rock', x, z, 0.8 + rng()); else if (r < 0.12 && sl < 0.4) add('metal', x, z, 0.8 + rng() * 0.5); else if (r < 0.13 && h > 100 * HS) add('crystal', x, z); else if (r < 0.135 && h < 70 * HS) add('oil', x, z); break;
        case B.VOLCANO: if (r < 0.015 && !this.lavaAt(x, z, 4)) add('deadtree', x, z, 0.8 + rng() * 0.5); else if (r < 0.06) add('metal', x, z, 0.8 + rng() * 0.6); else if (r < 0.09) add('obsidian', x, z); else if (r < 0.12) add('rock', x, z, 0.8 + rng()); break;
        case B.MOUNTAIN: if (r < 0.06) add('rock', x, z, 0.8 + rng()); else if (r < 0.11) add('metal', x, z, 0.8 + rng() * 0.6); else if (r < 0.125) add('crystal', x, z); else if (r < 0.15) add('pine', x, z, 0.7 + rng() * 0.4); break;
      }
    };
    // 本島（以前と同じ順番で乱数を使うので、木や岩の位置も以前と同じ）
    for (let k = 0; k < tries; k++) { const x = (rng() * 2 - 1) * 960 * WS, z = (rng() * 2 - 1) * 960 * WS; one(x, z, rng); }
    // v11：ここで島を外へ広げる（上の本島の資源は、広げる前の地形で置いたので以前と同じ）。広げた陸地には別の乱数で資源を置く
    this.expandMain();
    rng2 = mulberry32(this.seed + 1011); const dens = tries / (1920 * 1920) * 0.6, RE = 1720, n2 = Math.round(dens * (RE * 2) ** 2), W1 = N + 1; // 軽さのため本島の6割の密度
    for (let k = 0; k < n2; k++) { const x = (rng2() * 2 - 1) * RE * WS, z = (rng2() * 2 - 1) * RE * WS; const gx = Math.round((x + HALF) / CELL), gz = Math.round((z + HALF) / CELL); if (gx < 0 || gz < 0 || gx > N || gz > N || !this.ringM[gz * W1 + gx]) continue; one(x, z, rng2); }
    // 空間グリッド
    this.ngrid = new Map(); const G = 16;
    for (const n of nodes) { const key = Math.floor(n.x / G) + ',' + Math.floor(n.z / G); if (!this.ngrid.has(key)) this.ngrid.set(key, []); this.ngrid.get(key).push(n); }
    this.NG = G;
  }
  // v12.7：木の揺れ（叩かれる・大きな恐竜が押し分ける・尾が当たる）：押された向きにしなって、減衰しながら何度か揺れ戻す
  shakeNode(n, dx, dz, k) { if (!n || n.dead || NODE[n.t].kind !== 'tree') return; const l = Math.hypot(dx, dz) || 1; n.shk = { t0: G.t, dx: dx / l, dz: dz / l, k: Math.min(0.16, k) }; (this.shaking || (this.shaking = new Set())).add(n); }
  shakeTick() {
    if (!this.shaking || !this.shaking.size) return;
    for (const n of this.shaking) { const age = G.t - n.shk.t0; if (age > 4 || n.dead) { n.tilt = null; n.shk = null; this.shaking.delete(n); this.setNodeMatrix(n); continue; }
      const H = Math.max(2, NODE[n.t].h * n.s), a = n.shk.k * Math.exp(-age * 1.6) * Math.cos(age * 7 / Math.sqrt(H / 5)), phi = Math.atan2(n.shk.dx, n.shk.dz) - n.ry;
      n.tilt = [a * Math.cos(phi), -a * Math.sin(phi)]; this.setNodeMatrix(n); }
  }
  damageNode(n, amt = 1) {
    if (n.dead) return; n.left = (n.left ?? NODE[n.t].hits) - amt;
    if (NODE[n.t].kind === 'tree' && G.player) { const p = G.player.pos, d = Math.hypot(n.x - p.x, n.z - p.z); this.shakeNode(n, d < 12 ? n.x - p.x : Math.random() - 0.5, d < 12 ? n.z - p.z : Math.random() - 0.5, 0.035); }
    if (n.left <= 0) { this.killNode(n, G.game ? G.game.now() + 600000 : Date.now() + 600000); G.game && G.game.netNodeDead(n); }
  }
  killNode(n, until) { n.dead = 1; n.resp = until; n.left = NODE[n.t].hits; this.setNodeMatrix(n); }
  reviveNode(n) { if (!n.dead) return; n.dead = 0; n.resp = 0; n.left = NODE[n.t].hits; this.setNodeMatrix(n); this.nearDirty = true; }
  updateNodes(now) { for (const n of this.nodes) if (n.dead && n.resp && now > n.resp) this.reviveNode(n); }
  nodesNear(x, z, r) {
    const G = this.NG, out = [], x0 = Math.floor((x - r) / G), x1 = Math.floor((x + r) / G), z0 = Math.floor((z - r) / G), z1 = Math.floor((z + r) / G);
    for (let gx = x0; gx <= x1; gx++) for (let gz = z0; gz <= z1; gz++) { const l = this.ngrid.get(gx + ',' + gz); if (l) for (const n of l) if (!n.dead && (n.x - x) ** 2 + (n.z - z) ** 2 < r * r) out.push(n); }
    return out;
  }
  // ---- 洞窟（グリッド迷路） ----
  // v7：洞窟の入口の後ろに大きな岩山・崖をそびえさせ、入口がその裾野に口を開けている形にする（平らな草原に岩がぽつんと置かれた見た目をなくす）
  raiseCaveCliffs() {
    const W = N + 1, nz = this.nz;
    for (const c of this.caveEntrances) {
      const fx = Math.sin(c.ry), fz = Math.cos(c.ry), y0 = c.y, Ht = (24 + (c.diff || 1) * 3) * (0.9 + 0.2 * ((c.id * 0.618) % 1)), R = 110;
      const gx0 = Math.max(0, Math.floor((c.x - R + HALF) / CELL)), gx1 = Math.min(N, Math.ceil((c.x + R + HALF) / CELL)), gz0 = Math.max(0, Math.floor((c.z - R + HALF) / CELL)), gz1 = Math.min(N, Math.ceil((c.z + R + HALF) / CELL));
      for (let gz = gz0; gz <= gz1; gz++) for (let gx = gx0; gx <= gx1; gx++) {
        const wx = -HALF + gx * CELL, wz = -HALF + gz * CELL, dx = wx - c.x, dz = wz - c.z, v = dx * fx + dz * fz, u = dx * fz - dz * fx, b = -v, i = gz * W + gx;
        const halfW = 24 + Math.max(0, b) * 0.6 + nz.fbm(wx * 0.02 + c.id, wz * 0.02, 2) * 9, lat = Math.exp(-Math.pow(Math.abs(u) / Math.max(8, halfW), 3));
        const face = smooth(1.5, 10, b), tail = 1 - smooth(50, 95, b), rough = nz.fbm(wx * 0.035, wz * 0.035, 3) * 6;
        const target = y0 + (Ht + rough) * face * tail * lat; if (target > this.h[i]) this.h[i] = target;
        if (b > -14 && b < 8.5 && Math.abs(u) < 11) { const k = (1 - smooth(5.5, 11, Math.abs(u))) * (1 - smooth(-9, -14, b)) * (b > 6 ? 1 - smooth(6, 8.5, b) : 1); this.h[i] = lerp(this.h[i], b > 0.5 ? Math.min(this.h[i], y0 - 1.5) : y0, k * 0.95); } // 入口前の平地と、トンネル部分のくぼみ
      }
      c.y = this.terrainH(c.x, c.z);
    }
  }
  genCaves() {
    this.caves = [];
    for (const e of this.caveEntrances) {
      // v12.5：入口の外の地形に合わせた入口（崖の割れ目／滝の裏／大樹の根／氷の穴）
      const b = this.biomeAt(e.x, e.z), th0 = e.abyss ? 'magma' : CAVE_THEME[e.id]; e.style = b === B.SNOW || th0 === 'ice' ? 'ice' : th0 === 'crystal' ? 'waterfall' : th0 === 'magma' ? 'crack' : (b === B.FOREST || b === B.SWAMP || th0 === 'swamp') ? 'roots' : e.id % 2 ? 'waterfall' : 'crack';
      const L = genCaveLayout(e, this.seed), C = L.C, ox = 3000 + e.id * 600, oz = 0, y = -200;
      const cave = { kind: 'cave', id: e.id, ent: e, ...L, ox, oz, y, x0: ox, z0: oz, x1: ox + L.W * C, z1: oz + L.Hh * C,
        temp: e.id === 4 ? 40 : e.id === 9 ? 38 : e.ice ? -10 : e.id === 2 || e.id === 8 ? 2 : 14, height: 10, themeN: THEME_N[L.theme] };
      const W2 = (cx, cz) => ({ x: ox + cx * C, z: oz + cz * C });
      cave.start = W2(L.startCell[0] + 0.5, L.startCell[1] + 0.5); cave.exitPos = W2(L.exitCell[0], L.exitCell[1]);
      const ap = W2(L.altarP[0], L.altarP[1]); cave.altar = { ...ap, y: caveFloor(cave, ap.x, ap.z) }; cave.artPos = { x: ap.x, z: ap.z, y: cave.altar.y + 1.15 };
      if (L.ledgeHint) { const lp = W2(L.ledgeHint[0], L.ledgeHint[1] + 0.5); cave.ledge = { ...lp, y: caveFloor(cave, lp.x, lp.z) }; }
      const cw = (i) => ({ x: ox + ((i % L.W) + 0.5) * C, z: oz + (((i / L.W) | 0) + 0.5) * C });
      cave.crateSpots = L.spots.crates.map(o => ({ ...cw(o.i), col: o.col, why: o.why }));
      cave.spawnPts = L.spots.spawn.map(o => ({ ...cw(o.i), k: o.k, room: o.room, deep: o.deep }));
      cave.icicles = [...new Set(L.spots.icicles)].map(i => { const p = cw(i); return { x: p.x + (Math.random() - 0.5) * 0.01, z: p.z, y: caveCeil(cave, p.x, p.z), st: 0, t: 0 }; });
      if (L.spots.boss != null) cave.bossPt = cw(L.spots.boss);
      this.caves.push(cave);
    }
    this.genCaveNodes();
  }
  // v12.5：洞窟の中の資源（光る結晶・鉄鉱石・黒曜石・原油・深淵鉱石）。全員の画面で同じ場所になるように決まった乱数で、島の資源の後ろに足す
  genCaveNodes() {
    if (!this.nodes) return; const rng = mulberry32(this.seed + 4242);
    const pickT = { crystal: [['crystal', 0.7], ['metal', 0.3]], ice: [['crystal', 0.5], ['metal', 0.5]], magma: [['obsidian', 0.5], ['metal', 0.4], ['crystal', 0.1]], swamp: [['metal', 0.4], ['crystal', 0.3], ['oil', 0.3]], moss: [['metal', 0.6], ['crystal', 0.4]] };
    for (const cv of this.caves) for (const o of cv.spots.nodes) {
      const tab = pickT[cv.theme] || pickT.moss; let r = rng(), t = tab[0][0]; for (const [k, w] of tab) { r -= w; if (r <= 0) { t = k; break; } } if (cv.ent.abyss && rng() < 0.35) t = 'abyssite';
      const x = cv.ox + ((o.i % cv.W) + 0.2 + rng() * 0.6) * cv.C, z = cv.oz + (((o.i / cv.W) | 0) + 0.2 + rng() * 0.6) * cv.C;
      const n = { id: this.nodes.length, t, x, y: caveFloor(cv, x, z), z, ry: rng() * 6.28, s: 0.8 + rng() * 0.5, dead: 0, cave: cv.id };
      this.nodes.push(n); const key = Math.floor(n.x / this.NG) + ',' + Math.floor(n.z / this.NG); if (!this.ngrid.has(key)) this.ngrid.set(key, []); this.ngrid.get(key).push(n);
    }
  }
  caveLavaNear(x, z, zone) { for (const [dx, dz] of [[4, 0], [-4, 0], [0, 4], [0, -4]]) if (this.caveFlags(x + dx, z + dz, zone) & CF.LAVA) return true; return false; }
  caveSolid(c, x, z) { const gx = Math.floor((x - c.ox) / c.C), gz = Math.floor((z - c.oz) / c.C); if (gx < 0 || gz < 0 || gx >= c.W || gz >= c.Hh) return true; return !c.grid[gz * c.W + gx]; }
  genArenas() {
    this.arenas = [
      { kind: 'arena', id: 'queen', x: -4000, z: 0, y: 300, r: 60, temp: 18, sky: [0.05, 0.02, 0.06], col: 0x3a2e3a },
      { kind: 'arena', id: 'ape', x: -4700, z: 0, y: 300, r: 65, temp: 22, sky: [0.45, 0.55, 0.75], col: 0x8a8070 },
      { kind: 'arena', id: 'dragon', x: -5400, z: 0, y: 300, r: 75, temp: 38, sky: [0.35, 0.08, 0.04], col: 0x3a2a26 },
    ];
  }
  // 円とブロックの衝突（ノード・洞窟・アリーナ）
  // ---- ランドマーク ----
  footY(x, z, r) { let m = this.terrainH(x, z); for (let k = 0; k < 6; k++) { const a = k / 6 * Math.PI * 2; m = Math.min(m, this.terrainH(x + Math.cos(a) * r, z + Math.sin(a) * r)); } return m; }
  genLandmarks() {
    const rng = mulberry32(this.seed + 23); const L = this.landmarks = []; this.statics = []; this.sgrid = new Map(); this.dgrid = new Map();
    const add = (type, x, z, ry, o = {}) => {
      const y = o.y ?? this.footY(x, z, o.fr ?? 5) - 0.2; const seed = L.length * 13 + 7; const lm = buildLandmark(type, seed);
      const l = { type, x, y, z, ry, seed, r: o.r || 10, geo: lm.g, n: o.n || '' }; L.push(l);
      const c = Math.cos(ry), sn = Math.sin(ry);
      // 上に乗れる床（神殿の段・祭壇など）。16m のマス目ごとに登録して、足元の高さを調べる時に使う
      for (const q of lm.decks || []) { const wx = x + c * q.x + sn * q.z, wz = z - sn * q.x + c * q.z, rr = Math.hypot(q.hx, q.hz); const dk = { x: wx, z: wz, c, sn, hx: q.hx, hz: q.hz, top: y + q.top };
        for (let gx = Math.floor((wx - rr) / 16); gx <= Math.floor((wx + rr) / 16); gx++) for (let gz = Math.floor((wz - rr) / 16); gz <= Math.floor((wz + rr) / 16); gz++) { const kk = gx + ',' + gz; if (!this.dgrid.has(kk)) this.dgrid.set(kk, []); this.dgrid.get(kk).push(dk); } }
      for (const q of lm.cols) { const wx = x + c * q.x + sn * q.z, wz = z - sn * q.x + c * q.z; const st = { x: wx, z: wz, r: q.r, y0: y - 1, y1: y + q.h }; this.statics.push(st); const k = Math.floor(wx / 16) + ',' + Math.floor(wz / 16); for (let gx = -1; gx <= 1; gx++) for (let gz = -1; gz <= 1; gz++) { const kk = (Math.floor(wx / 16) + gx) + ',' + (Math.floor(wz / 16) + gz); if (!this.sgrid.has(kk)) this.sgrid.set(kk, []); this.sgrid.get(kk).push(st); } }
      return l;
    };
    if (this.abyssRuin) { const r = this.abyssRuin; add('temple', r.x, r.z, 0.4, { n: '深淵の遺跡', r: 12 }); add('circle', r.x + 22, r.z - 12, 1.1, { n: '深淵の遺跡', r: 9 }); add('arch', r.x - 16, r.z + 14, 2.2, { n: '深淵の遺跡', r: 6 }); }
    { const cand = []; for (let k = 0; k < 6000; k++) { const x = (rng() * 2 - 1) * MAIN_HALF * 0.9, z = (rng() * 2 - 1) * MAIN_HALF * 0.9, h = this.terrainH(x, z); if (h < 6 || this.calcBiome(x, z, h) !== B.SNOW) continue; const sl = this.slope(x, z); if (sl < 0.1 && this.slope(x + 10, z) < 0.16 && this.slope(x - 10, z) < 0.16 && this.slope(x, z + 10) < 0.16 && this.slope(x, z - 10) < 0.16) cand.push({ x, z, sl }); }
      cand.sort((a, b) => a.sl - b.sl); const picked = []; for (const c of cand) { if (picked.length >= 3) break; if (picked.some(q => Math.hypot(q.x - c.x, q.z - c.z) < 160)) continue; if (this.spawns.some(q => Math.hypot(q.x - c.x, q.z - c.z) < 40)) continue; picked.push(c); }
      for (const c of picked) add('icelake', c.x, c.z, rng() * 6, { r: 22, fr: 14, n: '凍った湖' }); } // v8：雪山の凍った湖（平らな雪原を選ぶ）
    for (const [tx, tz] of [[-360, 470], [-160, -260], [600, -110], [380, 60], [-520, 80]]) { const p = this.findLand(tx * WS, tz * WS, rng, { slope: 0.08, minH: 4 }); add('temple', p.x, p.z, rng() * Math.PI, { r: 14, fr: 9, n: '古代の神殿' }); }
    for (const [tx, tz] of [[320, 430], [-620, 260], [60, -150], [520, 120], [-250, 360]]) { const p = this.findLand(tx * WS, tz * WS, rng, { slope: 0.12, minH: 3 }); add('arch', p.x, p.z, rng() * Math.PI, { r: 6, n: '古代の門' }); }
    for (const [tx, tz] of [[90, 160], [240, -500], [300, 40]]) { const p = this.findLand(tx * WS, tz * WS, rng, { slope: 0.1, minH: 3 }); add('circle', p.x, p.z, 0, { r: 11, fr: 8, n: '環状列石' }); }
    for (const ang of [2.7, -2.45]) { const c = this.coastPoint(ang); const l = Math.hypot(c.x, c.z); add('ship', c.x + c.x / l * 6, c.z + c.z / l * 6, Math.atan2(c.x, c.z) + Math.PI / 2 + 0.3, { r: 11, y: this.terrainH(c.x + c.x / l * 6, c.z + c.z / l * 6) - 0.6, n: '難破船' }); }
    for (const [tx, tz] of [[-290, 140], [470, 320], [120, 520], [-450, 380], [200, -260]]) { const p = this.findLand(tx * WS, tz * WS, rng, { slope: 0.12, minH: 2 }); add('skeleton', p.x, p.z, rng() * Math.PI * 2, { r: 10, fr: 6, n: '巨獣の骨' }); }
    for (const ang of [0.45, 1.95, -1.15, 2.2]) { const c = this.coastPoint(ang); const l = Math.hypot(c.x, c.z); let x = c.x, z = c.z; for (let k = 0; k < 40 && this.terrainH(x, z) > -2.5; k++) { x += c.x / l * 2; z += c.z / l * 2; } add('rockarch', x, z, Math.atan2(c.x, c.z) + Math.PI / 2, { r: 8, y: this.terrainH(x, z) - 1.5 }); }
    for (let k = 0; k < 12; k++) { const ang = k * 0.53 + 0.3 + rng() * 0.2; const c = this.coastPoint(ang); const l = Math.hypot(c.x, c.z); let x = c.x, z = c.z; for (let q = 0; q < 60 && this.terrainH(x, z) > -4 - rng() * 4; q++) { x += c.x / l * 2; z += c.z / l * 2; } x += (rng() - 0.5) * 20; z += (rng() - 0.5) * 20; add('seastack', x, z, rng() * 6, { r: 4, y: this.terrainH(x, z) - 2 }); }
    { // 大河の源流の滝：川沿いで一番落差の大きい場所（滝の裏が崖になる所）に置く
      let best = null; for (let dz = -440; dz < -250; dz += 2) { const z = dz * WS, x = this.riverX(z), h0 = this.terrainH(x, z), h1 = this.terrainH(this.riverX(z - 14), z - 14); const drop = h1 - h0; if (h0 > 1 && drop > 9 && (!best || Math.abs(drop - 15) < Math.abs(best.drop - 15))) best = { x, z, h0, drop }; }
      if (!best) { const z = -380 * WS, x = this.riverX(z); best = { x, z, h0: this.terrainH(x, z) }; }
      const ry = Math.atan2(this.riverX(best.z + 10) - best.x, 10);
      add('falls', best.x, best.z, ry, { r: 9, n: '滝', y: best.h0 - 0.5 }); this.falls = [{ x: best.x, y: best.h0, z: best.z + 0.4, ry }];
    }
    { const p = this.findLand(180 * WS, 318 * WS, rng, { slope: 0.5, minH: 2 }); add('falls', p.x, p.z, Math.atan2(180 * WS - p.x, 380 * WS - p.z), { r: 9, n: '滝', y: p.y - 0.5 }); this.falls.push({ x: p.x, y: p.y, z: p.z, ry: Math.atan2(180 * WS - p.x, 380 * WS - p.z) }); }
    // 山の崖に追加の滝
    for (const [tx, tz] of [[-300, -380], [420, -330], [-560, -250], [220, -420], [-120, -520], [60, -600]]) { const p = this.findLand(tx * WS, tz * WS, rng, { slope: 0.55, minH: 25 }); if (this.slope(p.x, p.z) < 0.25) continue; const n0 = this.normal(p.x, p.z); const ry = Math.atan2(n0[0], n0[2]); add('falls', p.x, p.z, ry, { r: 9, n: '滝', y: p.y - 0.5 }); this.falls.push({ x: p.x, y: p.y, z: p.z, ry }); }
    // 北の海の氷山
    for (let k = 0; k < 14; k++) { const ang = Math.PI + (rng() - 0.5) * 2.2; for (let q = 0; q < 30; q++) { const r = (900 + rng() * 300) * WS; const x = Math.sin(ang) * r, z = Math.cos(ang) * r; if (this.terrainH(x, z) < -12) { add('iceberg', x, z, rng() * 6.28, { r: 14 + rng() * 10, y: -1.5 - rng(), n: '氷山' }); break; } } }
    this.springs = [];
    for (const [tx, tz] of [[150, -640], [-60, -700], [380, -470]]) { const p = this.findLand(tx * WS, tz * WS, rng, { slope: 0.1, minH: 20, biome: B.SNOW }); add('spring', p.x, p.z, 0, { r: 6, n: '温泉', y: p.y - 0.15 }); this.springs.push({ x: p.x, y: p.y, z: p.z }); }
    for (const i of [0, 1, 3]) { const s0 = this.spawns[i]; const l = Math.hypot(s0.x, s0.z) || 1; const p = this.findLand(s0.x - s0.x / l * 40, s0.z - s0.z / l * 40, rng, { slope: 0.12, minH: 2 }); add('camp', p.x, p.z, rng() * 6, { r: 6, n: '野営地跡' }); }
    // ノートをランドマークへ
    const by = (t, i) => L.filter(l => l.type === t)[i];
    const place = { 1: ['camp', 0, 0, 2], 3: ['ship', 0, 4, 0], 5: ['temple', 0, 0, 5.5, 2.8], 12: ['temple', 1, 0, 5.5, 2.8], 16: ['temple', 2, 0, 5.5, 2.8], 18: ['ship', 1, 4, 0], 9: ['circle', 1, 0, 3], 13: ['spring', 0, 5, 0], 6: ['camp', 1, 0, 2], 14: ['camp', 2, 0, 2], 2: ['circle', 0, 0, 3], 11: ['skeleton', 0, 4, 4] };
    this.notePlace = place; this.lmBy = by;
    for (const n of this.notes) { const pl = place[n.id]; if (!pl) continue; const l = by(pl[0], pl[1]); if (!l) continue; const c = Math.cos(l.ry), sn = Math.sin(l.ry); const x = l.x + c * pl[2] + sn * pl[3], z = l.z - sn * pl[2] + c * pl[3]; n.x = x; n.z = z; n.y = pl[4] != null ? l.y + pl[4] : Math.max(this.terrainH(x, z), SEA + 0.2); n.lm = l.n; }
  }
  staticsNear(x, z) { return this.sgrid.get(Math.floor(x / 16) + ',' + Math.floor(z / 16)) || []; }
  // 遺跡の床の高さ（y より step 以上高い床には乗らない＝段差として登れる高さまで）
  deckAt(x, z, y, step = 0.8) { const L = this.dgrid && this.dgrid.get(Math.floor(x / 16) + ',' + Math.floor(z / 16)); if (!L) return -1e9; let best = -1e9;
    for (const d of L) { const dx = x - d.x, dz = z - d.z, lx = d.c * dx - d.sn * dz, lz = d.sn * dx + d.c * dz; if (Math.abs(lx) > d.hx || Math.abs(lz) > d.hz) continue; if (d.top <= y + step && d.top > best) best = d.top; } return best; }
  genLava() {
    this.lava = []; const cx = -470 * WS, cz = -120 * WS, rng = mulberry32(this.seed + 41);
    for (let k = 0; k < 7; k++) {
      const a = k / 7 * Math.PI * 2 + rng() * 0.5; let x = cx + Math.cos(a) * 78 * WS, z = cz + Math.sin(a) * 78 * WS; const pts = [];
      for (let s = 0; s < 110; s++) { const h = this.terrainH(x, z); pts.push([x, h, z]); if (h < 40 * HS || (s > 10 && Math.abs(pts[s - 8][1] - h) < 0.4)) break; const e = 2, gx = this.terrainH(x + e, z) - this.terrainH(x - e, z), gz = this.terrainH(x, z + e) - this.terrainH(x, z - e); const l = Math.hypot(gx, gz) || 1; const m = this.nz.n2(x * 0.03 + k, z * 0.03) * 0.7; const nx = -gx / l, nz = -gz / l, ca = Math.cos(m), sa = Math.sin(m); x += (nx * ca - nz * sa) * 3; z += (nx * sa + nz * ca) * 3; }
      if (pts.length > 8) { const xs = pts.map(p => p[0]), zs = pts.map(p => p[2]); this.lava.push({ pts, w: 2.6 + rng() * 2, x0: Math.min(...xs) - 6, x1: Math.max(...xs) + 6, z0: Math.min(...zs) - 6, z1: Math.max(...zs) + 6 }); }
    }
    this.crater = { x: cx, z: cz, y: this.terrainH(cx, cz) + 1.2, r: 18 * WS };
    { // 内陸の目覚める場所（むずかしい）
      const pick = (pred, tx, tz) => { let best = null, bd = 1e9; for (let k = 0; k < 4000; k++) { const x = (rng() * 2 - 1) * 900 * WS, z = (rng() * 2 - 1) * 900 * WS; const h = this.terrainH(x, z); if (h < 3 || this.slope(x, z) > 0.14 || !pred(x, z)) continue; let d = Math.hypot(x - tx, z - tz); if (d >= bd) continue; if (!this.safeSpot(x, z)) { d += 5000; if (d >= bd) continue; } bd = d; best = { x, z, y: h }; } return best; }; // 崖のない所を優先
      const rw = pick((x, z) => this.regionAt(x, z) === 'redwood', 0, -700 * WS); if (rw) this.spawns.push({ n: 'レッドウッドの森', diff: 3, ...rw });
      const sn = pick((x, z) => this.biomeAt(x, z) === B.SNOW, 0, -900 * WS); if (sn) this.spawns.push({ n: '雪原のふもと', diff: 3, ...sn });
      const vo = pick((x, z) => this.biomeAt(x, z) === B.VOLCANO && Math.hypot(x - cx, z - cz) > 140 && !this.lavaAt(x, z, 6), cx + 220, cz + 220); if (vo) this.spawns.push({ n: '火山のふもと', diff: 4, ...vo });
    }
  }
  lavaAt(x, z, pad = 0) {
    if (!this.lava) return false;
    if (this.crater && Math.hypot(x - this.crater.x, z - this.crater.z) < this.crater.r + pad) return true;
    for (const f of this.lava) { if (x < f.x0 - pad || x > f.x1 + pad || z < f.z0 - pad || z > f.z1 + pad) continue; for (let i = 0; i < f.pts.length - 1; i++) { const a = f.pts[i], b = f.pts[i + 1]; const vx = b[0] - a[0], vz = b[2] - a[2], wx = x - a[0], wz = z - a[2]; const t = clamp((wx * vx + wz * vz) / (vx * vx + vz * vz || 1), 0, 1); if (Math.hypot(wx - vx * t, wz - vz * t) < f.w * 0.5 + pad) return true; } }
    return false;
  }
  springAt(x, z) { if (!this.springs) return 0; for (const s of this.springs) { const d = Math.hypot(x - s.x, z - s.z); if (d < 4.2) return 22; if (d < 9) return 22 * (1 - (d - 4.2) / 4.8) * 0.6; } return 0; }
  buildLandmarkMeshes(R) {
    for (const l of this.landmarks) { l.mesh = R.mesh(l.geo); if (l.type === 'falls') l.water = R.mesh(buildLandmark('fallsWater', 1).g); l.geo = null; }
    const g = new Geo();
    for (const f of this.lava) {
      const P = f.pts, n = P.length, s0 = g.vcount;
      for (let i = 0; i < n; i++) {
        const a = P[Math.max(0, i - 1)], b = P[Math.min(n - 1, i + 1)]; let tx = b[0] - a[0], tz = b[2] - a[2]; const tl = Math.hypot(tx, tz) || 1; tx /= tl; tz /= tl;
        const w = f.w * (0.6 + 0.4 * Math.sin(i * 0.7) ** 2) * (i === n - 1 ? 0.3 : 1);
        for (const [side, k, em] of [[-1.25, 0.2, 0.25], [-0.6, 0.9, 1], [0, 1, 1], [0.6, 0.9, 1], [1.25, 0.2, 0.25]]) {
          const x = P[i][0] - tz * side * w * 0.5, z = P[i][2] + tx * side * w * 0.5, y = this.terrainH(x, z) + 0.18 + (Math.abs(side) < 1 ? 0.05 : 0);
          const hot = k * (0.85 + 0.15 * Math.sin(i * 1.3 + side * 3));
          g._push(x, y, z, 0, 1, 0, [0.3, 0.1, 0.05, M(MAT.LAVA, Math.abs(side) < 1 ? 0.75 : 0.15)], 0, null, true);
        }
      }
      for (let i = 0; i < n - 1; i++) for (let k = 0; k < 4; k++) { const a = s0 + i * 5 + k, b = a + 5; g.i.push(a, b, a + 1, b, b + 1, a + 1); }
    }
    const c = this.crater; g.mat = M(MAT.LAVA, 0.85); g.cyl(c.r, c.r, 0.3, [0.3, 0.1, 0.05], { x: c.x, y: c.y, z: c.z }, 0, 20, 0); g.mat = 0;
    this.lavaMesh = R.mesh(g);
  }
  collide(pos, r, bigR = 0) {
    const zone = this.zoneAt(pos.x, pos.z);
    if (zone && zone.kind === 'cave') {
      const lvl = (pos.y ?? zone.y) - zone.y, big = bigR > NARROW_R; // v12.5：登れない段差（1.45mより高い）と、大型が通れない狭い抜け道も壁として扱う
      for (let it = 0; it < 3; it++) for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
        const gx = Math.floor((pos.x - zone.ox) / zone.C) + dx, gz = Math.floor((pos.z - zone.oz) / zone.C) + dz;
        if (gx >= 0 && gz >= 0 && gx < zone.W && gz < zone.Hh) { const j = gz * zone.W + gx, g = zone.grid[j];
          const columns=zone.pillars?.get(j);
          if(columns)for(const a of columns){
            if(pos.y>a.y+a.h||pos.y+1.8<a.y)continue;
            const x=pos.x-a.x,z=pos.z-a.z,d=Math.hypot(x,z);
            if(d<r+a.r){pos.x=a.x+(d?x/d:1)*(r+a.r);pos.z=a.z+(d?z/d:0)*(r+a.r)}
          }
          if (g && !(g === 2 && big) && ((dx === 0 && dz === 0) || !zone.fh || zone.fh[j] <= lvl + STEP)) continue; }
        const bx0 = zone.ox + gx * zone.C, bz0 = zone.oz + gz * zone.C, nx = clamp(pos.x, bx0, bx0 + zone.C), nz = clamp(pos.z, bz0, bz0 + zone.C);
        const ddx = pos.x - nx, ddz = pos.z - nz, d = Math.hypot(ddx, ddz);
        if (d < r) { if (d > 1e-4) { pos.x = nx + ddx / d * r; pos.z = nz + ddz / d * r; } else {
            const exits=[[pos.x-bx0,-1,0],[bx0+zone.C-pos.x,1,0],[pos.z-bz0,0,-1],[bz0+zone.C-pos.z,0,1]].sort((a,b)=>a[0]-b[0]);
            for(const [gap,X,Z] of exits)if(!this.caveSolid(zone,pos.x+X*(gap+r),pos.z+Z*(gap+r))){pos.x+=X*(gap+r);pos.z+=Z*(gap+r);break}
          } }
      }
      return;
    }
    if (zone && zone.kind === 'arena') { const dx = pos.x - zone.x, dz = pos.z - zone.z, d = Math.hypot(dx, dz); if (d > zone.r - r) { pos.x = zone.x + dx / d * (zone.r - r); pos.z = zone.z + dz / d * (zone.r - r); } return; }
    for (const c of this.staticsNear(pos.x, pos.z)) {
      if (pos.y > c.y1 || (pos.y + 1.6) < c.y0) continue;
      const dx = pos.x - c.x, dz = pos.z - c.z, d = Math.hypot(dx, dz), m = c.r + r;
      if (d < m && d > 1e-4) { pos.x = c.x + dx / d * m; pos.z = c.z + dz / d * m; }
    }
    if (bigR > 2.2) return; // 大型生物は木を押し分ける
    for (const n of this.nodesNear(pos.x, pos.z, r + 2)) {
      const nr = NODE[n.t].r * n.s; if (nr <= 0) continue;
      if (pos.y > n.y + NODE[n.t].h * n.s * (NODE[n.t].kind === 'tree' ? 3 : 0.8)) continue;
      const dx = pos.x - n.x, dz = pos.z - n.z, d = Math.hypot(dx, dz), m = nr + r;
      if (d < m && d > 1e-4) { pos.x = n.x + dx / d * m; pos.z = n.z + dz / d * m; }
    }
  }

  // ==================== 描画用メッシュ ====================
  buildMeshes(R) {
    this.R = R; const C = 24, cs = N / C; this.chunks = []; // v11：48マス（300m）四方のチャンクが24×24。本島の12×12は最初に作り、外側は近づいた時に作る（深い海は作らない）
    const nz = this.nz, W = N + 1;
    const BCOL = [0x2a4a5a, 0xd0bc88, 0x4a7834, 0x375d26, 0x4f5937, 0xeef2f5, 0x4a3a32, 0x7f776a];
    const colAt = (x, z, h, b, nrmY) => {
      let c = hexToRgb(BCOL[b]); const v = nz.n2(x * 0.05, z * 0.05) * 0.06 + nz.n2(x * 0.2, z * 0.2) * 0.03;
      if (b === B.OCEAN) { const t = clamp(-h / 30, 0, 1); c = [lerp(0.78, 0.18, t), lerp(0.7, 0.32, t), lerp(0.5, 0.38, t)]; }
      if (b === B.GRASS && h > 30) c = [c[0] * 1.05, c[1] * 0.95, c[2] * 0.9];
      if (b === B.VOLCANO) { const d = Math.hypot(x + 470, z + 120); if (d < 40) c = [0.55, 0.18, 0.08]; }
      if (inAbyssW(x, z)) { c = b === B.FOREST ? [0.17 + v, 0.22, 0.19] : [0.16, 0.145, 0.15]; if (b === B.FOREST && nz.n2(x * 0.03, z * 0.03) > 0.25) c = [0.24, 0.17, 0.26]; } // 黒い岩と、紫がかった暗いジャングル
      if (nrmY < 0.75 && b !== B.SNOW && b !== B.OCEAN) { const t = clamp((0.75 - nrmY) * 4, 0, 1); c = [lerp(c[0], 0.48, t), lerp(c[1], 0.45, t), lerp(c[2], 0.41, t)]; }
      if (b === B.SNOW && nrmY < 0.7) c = [0.62, 0.64, 0.66];
      if (h > -1.2 && h < 1.0 && b !== B.SWAMP) c = [lerp(c[0], 0.72, 0.6), lerp(c[1], 0.64, 0.6), lerp(c[2], 0.45, 0.6)];
      return [clamp(c[0] + v, 0, 1), clamp(c[1] + v, 0, 1), clamp(c[2] + v * 0.8, 0, 1)];
    };
    const vert = (x, z) => {
      const wx = -HALF + x * CELL, wz = -HALF + z * CELL, h = this.h[z * W + x];
      const hl = this.h[z * W + Math.max(x - 1, 0)], hr = this.h[z * W + Math.min(x + 1, N)], hd = this.h[Math.max(z - 1, 0) * W + x], hu = this.h[Math.min(z + 1, N) * W + x];
      let nx = hl - hr, ny = 2 * CELL, nzz = hd - hu; const l = Math.hypot(nx, ny, nzz); nx /= l; ny /= l; nzz /= l;
      return { wx, wz, h, nx, ny, nz: nzz, c: colAt(wx, wz, h, this.b[z * W + x], ny), b: this.b[z * W + x] / 10 };
    };
    let VC = new Map(); const V = (x, z) => { const k = z * W + x; let v = VC.get(k); if (!v) { v = vert(x, z); VC.set(k, v); } return v; };
    const chunkGeo = (x0, z0, step, drop) => {
      const g = new Geo(), n = cs / step, R1 = n + 1;
      const push = (v, dy) => { g.p.push(v.wx, v.h - dy, v.wz); g.n.push(v.nx, v.ny, v.nz); g.c.push(v.c[0], v.c[1], v.c[2], v.b); g.b.push(0); };
      for (let z = 0; z <= n; z++) for (let x = 0; x <= n; x++) push(V(x0 + x * step, z0 + z * step), 0);
      for (let z = 0; z < n; z++) for (let x = 0; x < n; x++) { const a = z * R1 + x; g.i.push(a, a + R1, a + 1, a + 1, a + R1, a + R1 + 1); }
      // スカート（LOD境界の隙間を隠す）
      const edge = []; for (let k = 0; k <= n; k++) edge.push([k, 0]); for (let k = 1; k <= n; k++) edge.push([n, k]); for (let k = n - 1; k >= 0; k--) edge.push([k, n]); for (let k = n - 1; k >= 1; k--) edge.push([0, k]);
      const sb = g.vcount; for (const [x, z] of edge) push(V(x0 + x * step, z0 + z * step), drop);
      for (let k = 0; k < edge.length; k++) { const k2 = (k + 1) % edge.length; const a = edge[k][1] * R1 + edge[k][0], b2 = edge[k2][1] * R1 + edge[k2][0]; g.i.push(a, b2, sb + k, b2, sb + k2, sb + k); }
      return g;
    };
    const mc0 = MOFF / cs, mc1 = (MOFF + MN) / cs;
    this.buildChunk = (ch) => { const t0 = performance.now(); VC = new Map(); ch.m = R.mesh(chunkGeo(ch.x0, ch.z0, 1, 2)); ch.lo = R.mesh(chunkGeo(ch.x0, ch.z0, 2, 5)); VC = null; ch.built = true; const b = ch.m.b; ch.cy = b.cy; ch.r = Math.max(ch.r, b.r); return performance.now() - t0; };
    this.freeChunk = (ch) => { R.disposeMesh(ch.m); R.disposeMesh(ch.lo); ch.m = ch.lo = null; ch.built = false; };
    for (let cz = 0; cz < C; cz++) for (let cx = 0; cx < C; cx++) {
      const x0 = cx * cs, z0 = cz * cs; let mx = -1e9, mn = 1e9; for (let z = z0; z <= z0 + cs; z += 2) for (let x = x0; x <= x0 + cs; x += 2) { const h = this.h[z * W + x]; if (h > mx) mx = h; if (h < mn) mn = h; }
      const main = cx >= mc0 && cx < mc1 && cz >= mc0 && cz < mc1, half = cs * CELL / 2;
      if (!main && mx < -24) continue; // 深い海だけのチャンクは作らない（海底は下の大きな板で見せる）
      const ch = { x0, z0, main, cx: -HALF + (x0 + cs / 2) * CELL, cz: -HALF + (z0 + cs / 2) * CELL, cy: (mx + mn) / 2, r: Math.hypot(half, half, (mx - mn) / 2) + 2, built: false, m: null, lo: null };
      if (main) { VC = this._VC || (this._VC = new Map()); ch.m = R.mesh(chunkGeo(x0, z0, 1, 2)); ch.lo = R.mesh(chunkGeo(x0, z0, 2, 5)); ch.built = true; }
      this.chunks.push(ch);
    }
    this._VC = null; VC = null;
    R.setHeightmap(this.h, N + 1, N + 1, -HALF, -HALF, HALF * 2);
    this.buildLandmarkMeshes(R);
    // スカート（島の外側の海底）
    const sk = new Geo(); const s = 5000; sk.box(s * 2, 1, s * 2, 0x203848, { y: -42 }); this.skirt = R.mesh(sk);
    // ノードのインスタンス
    // v12.7：木は枝ぶりの違うものを数種類ずつ作り、場所で選ぶ（同じ形の木が並ばない）
    Geo.folCards = !!R.folOn; const nv = (t) => Geo.folCards ? (TREE_VAR[t] || 1) : 1; for (const n of this.nodes) { const k = nv(n.t); n.vk = n.t + '~' + (k > 1 ? (Math.abs(Math.floor(n.x * 7.31 + n.z * 13.7)) % k) : 0); }
    Geo.detail = 1; this.nodeGeo = {}; for (const t of Object.keys(NODE)) for (let v = 0; v < nv(t); v++) this.nodeGeo[t + '~' + v] = buildNode(t, v);
    const D = G.detail || {}; this.nearInst = {}; this.nearR = D.near || 0; this.nearSet = new Set(); this.nearPos = { x: 1e9, z: 1e9 };
    if (this.nearR) { Geo.detail = D.hi; for (const t of Object.keys(NODE)) for (let v = 0; v < nv(t); v++) { const I = R.inst(buildNode(t, v), 64); I.t = t; I.wind = NODE[t].kind === 'tree' ? 1 : 0; this.nearInst[t + '~' + v] = I; } Geo.detail = 1; }
    const NC = 12, ncs = HALF * 2 / NC; this.ninst = []; const byKey = new Map();
    for (const n of this.nodes) { const k = n.vk + '|' + Math.floor((n.x + HALF) / ncs) + '|' + Math.floor((n.z + HALF) / ncs); if (!byKey.has(k)) byKey.set(k, []); byKey.get(k).push(n); }
    for (const [k, list] of byKey) {
      const [vk, gx, gz] = k.split('|'), t = vk.split('~')[0]; const I = R.inst(this.nodeGeo[vk], list.length); I.count = list.length;
      I.cx = -HALF + (+gx + 0.5) * ncs; I.cz = -HALF + (+gz + 0.5) * ncs; I.cy = 40; I.r = ncs * 0.75 + 30; I.t = t; I.wind = NODE[t].kind === 'tree' ? 1 : 0;
      if (list[0].cave != null) { I.cave = list[0].cave; I.cy = list[0].y; I.r = ncs * 0.75 + 60; } // v12.5：洞窟の中の資源
      list.forEach((n, i) => { n.inst = I; n.ii = i; this.setNodeMatrix(n, false); });
      I.dirty = true; this.ninst.push(I);
    }
    this.buildCliffs(R);
    // 特殊メッシュ
    Geo.detail = D.lm || 1;
    this.mesh = {
      obelisk: {}, terminal: {}, beam: {}, cave: {}, caveDeco: {}, caveFall: {}, note: R.mesh(buildMisc('note')), portal: R.mesh(buildMisc('portal')), pedestal: {}, artifact: {},
      stalag: R.mesh(buildMisc('stalag')),
    };
    for (const o of this.obelisks) { this.mesh.obelisk[o.id] = R.mesh(buildMisc('obelisk', o.col)); this.mesh.terminal[o.id] = R.mesh(buildMisc('terminal', o.col)); this.mesh.beam[o.id] = R.mesh(buildMisc('beam', o.col)); }
    for (const c of this.caveEntrances) { this.mesh.caveDeco[c.id] = R.mesh(buildMisc('caveDeco', c.col, c.style || 'crack')); if (c.style === 'waterfall') this.mesh.caveFall[c.id] = R.mesh(buildMisc('caveFall')); this.mesh.cave[c.id] = R.mesh(buildMisc('cave', c.col, c.id)); this.mesh.pedestal[c.id] = R.mesh(buildMisc('pedestal', c.col)); this.mesh.artifact[c.id] = R.mesh(buildMisc('artifact', c.col)); }
    this.buildCaveMeshes(R); this.buildArenaMeshes(R); Geo.detail = 1;
  }
  // v11：外側のチャンクを近づいた時に作り（1フレーム1つまで）、遠く離れたら捨てる（メモリを軽く）
  streamChunks(px, pz, lim) {
    if (!this.chunks || !this.buildChunk) return; let best = null, bd = 1e9;
    for (const ch of this.chunks) { if (ch.main) continue; const d = Math.hypot(ch.cx - px, ch.cz - pz) - ch.r;
      if (ch.built) { if (d > lim + 700) this.freeChunk(ch); continue; } if (d < lim + 150 && d < bd) { bd = d; best = ch; } }
    if (best) { const ms = this.buildChunk(best); if (G.perf && ms > 30) G.perf.note && G.perf.note('chunk', ms); }
  }
  // v11：テレポート先のまわりの地形を先に作る（1回にn個まで）。残りの数を返す
  preloadAround(x, z, r, n = 4) { if (!this.chunks || !this.buildChunk) return 0; let left = 0, k = 0; for (const ch of this.chunks) { if (ch.built || Math.hypot(ch.cx - x, ch.cz - z) - ch.r > r) continue; if (k < n) { this.buildChunk(ch); k++; } else left++; } return left; }
  setNodeMatrix(n, upload = true) {
    const I = n.inst; if (!I) return; const m = I.data.subarray(n.ii * 16, n.ii * 16 + 16);
    const hide = n.dead || n.near; if (n.near || this.nearSet && this.nearSet.has(n)) this.nearDirty = true;
    const s = hide ? 0.0001 : n.s, tl = n.tilt; m4Compose(m, n.x, n.y - (hide ? 50 : 0.1), n.z, tl ? tl[0] : 0, n.ry, tl ? tl[1] : 0, s);
    if (upload && this.R) this.R.instUpdateOne(I, n.ii);
  }
  // 近くの資源だけ高精細モデルで描く
  updateNear(px, pz) {
    if (!this.nearR) return;
    if (!this.nearDirty && Math.hypot(px - this.nearPos.x, pz - this.nearPos.z) < 6) return;
    this.nearDirty = false; this.nearPos = { x: px, z: pz };
    const nw = new Set(this.nodesNear(px, pz, this.nearR)), old = this.nearSet; this.nearSet = nw;
    for (const n of old) if (!nw.has(n)) { n.near = false; this.setNodeMatrix(n); }
    for (const n of nw) if (!old.has(n)) { n.near = true; this.setNodeMatrix(n); }
    this.nearDirty = false;
    const cnt = {}; for (const t in this.nearInst) cnt[t] = 0;
    for (const n of nw) { const vk = n.vk || n.t + '~0', I = this.nearInst[vk]; if (!I) continue; if (cnt[vk] >= I.max) this.R.instResize(I, I.max * 2); const tl = n.tilt; m4Compose(I.data.subarray(cnt[vk] * 16, cnt[vk] * 16 + 16), n.x, n.y - 0.1, n.z, tl ? tl[0] : 0, n.ry, tl ? tl[1] : 0, n.s); cnt[vk]++; }
    for (const t in this.nearInst) { const I = this.nearInst[t]; I.count = cnt[t]; I.dirty = true; }
  }
  // ---- 断崖：急斜面に地層の重なった角ばった岩棚・岩塊を張り付け、崖の足元にはガレ場（崩れた岩と土砂）を置く ----
  buildCliffs(R) {
    const rng = mulberry32(this.seed * 7 + 99), H_ = this.h, N1 = N + 1, dens = G.detail && G.detail.lm <= 1 ? 0.45 : 1; // 軽量モードは半分以下
    const gH = (i, j) => H_[Math.max(0, Math.min(N, j)) * N1 + Math.max(0, Math.min(N, i))];
    const stone = M(MAT.STONE, 0.55), tones = [[0x7a7266, 0x6a6359], [0x857a6a, 0x73695b], [0x6e6a64, 0x5e5a54]];
    // 形のバリエーション（+Z＝崖の外側、Y＝上。原点より下は斜面に埋まる）
    const mk = (fn) => { const g = new Geo(); g.mat = stone; fn(g, mulberry32(Math.floor(rng() * 1e6))); g.mat = 0; return g; };
    const slab = (g, r, w, h, d, x, y, z, ry, rz, col) => g.box(w, h, d, col, { x, y, z, ry, rz, rx: (r() - 0.5) * 0.06 });
    const V = [
      mk((g, r) => { // 地層の岩棚：薄い層が少しずつ奥へ下がって積み重なる
        const [a, b] = tones[Math.floor(r() * 3)]; let y = -2.2;
        for (let i = 0; i < 6; i++) { const h = 0.55 + r() * 0.75, w = 5 + r() * 2.4, d = 3.2 + r() * 1.2; slab(g, r, w, h, d, (r() - 0.5) * 0.7, y + h / 2, -i * 0.32 + (r() - 0.5) * 0.25, (r() - 0.5) * 0.08, (r() - 0.5) * 0.05, i % 2 ? a : b); y += h * (0.96 + r() * 0.06);
          if (r() < 0.5) slab(g, r, 0.6 + r() * 1.2, h * (0.6 + r() * 0.4), 0.6 + r() * 0.8, (r() - 0.5) * w * 0.8, y - h * 0.4, -i * 0.32 + d * 0.5 + 0.1, r() * 0.6, (r() - 0.5) * 0.3, mixHexW(a, 0x4a443c, 0.3)); }
      }),
      mk((g, r) => { // 角ばった岩塊：大きな塊が割れて重なり、上に層状のかぶり岩
        const [a, b] = tones[Math.floor(r() * 3)];
        for (let i = 0; i < 4; i++) { const sz = 1.6 + r() * 1.8; g.box(sz * (1 + r() * 0.6), sz * (0.8 + r() * 0.7), sz * (0.9 + r() * 0.5), i % 2 ? a : b, { x: (r() - 0.5) * 3, y: -0.6 + r() * 2, z: (r() - 0.5) * 1.6, ry: r() * 1.2, rx: (r() - 0.5) * 0.35, rz: (r() - 0.5) * 0.35 }); }
        slab(g, r, 4.5, 0.6, 3.2, 0, 2.6, -0.4, r() * 0.3, 0.04, mixHexW(b, 0x9a9080, 0.2));
      }),
      mk((g, r) => { // 柱状の岩（柱状節理）：六角柱が寄り集まった崖
        const [a, b] = tones[Math.floor(r() * 3)];
        for (let i = 0; i < 9; i++) { const rr = 0.45 + r() * 0.35, h = 2.5 + r() * 3.2; g.cyl(rr, rr * 0.96, h, i % 2 ? a : b, { x: (i % 3 - 1) * 0.85 + (r() - 0.5) * 0.25, y: -2, z: (Math.floor(i / 3) - 1) * 0.75 - (Math.floor(i / 3)) * 0.2, rx: (r() - 0.5) * 0.08, rz: (r() - 0.5) * 0.08 }, 0, 6, 0, true); }
      }),
    ];
    const topE = V.map(g => g.bounds().max[1]);
    const scree = mk((g, r) => { // ガレ場：崩れ落ちた角ばった岩と土砂
      const [a, b] = tones[Math.floor(r() * 3)];
      g.mat = M(MAT.STONE, 0.75); g.ellipsoid(4.2, 0.45, 3.6, 0x6e6250, { y: -0.18 }, 0, 12, 5, 0, 0x5a5044, 0.3, 0.2); g.mat = stone; // 土砂の盛り上がり
      for (let i = 0; i < 16; i++) { const sz = 0.18 + r() * r() * 1.1, an = r() * Math.PI * 2, d = r() * 3.6; g.box(sz * (1 + r() * 0.7), sz * (0.5 + r() * 0.5), sz * (0.8 + r() * 0.6), r() < 0.5 ? a : b, { x: Math.cos(an) * d, y: sz * 0.22 - d * 0.04, z: Math.sin(an) * d, ry: r() * 6, rx: (r() - 0.5) * 0.7, rz: (r() - 0.5) * 0.7 }); }
    });
    // 置き場所：地形の格子（約6m）で急斜面を探す
    const items = [], scr = [], caveNear = (x, z) => this.caveEntrances.some(c => Math.hypot(x - c.x, z - c.z) < 14);
    const cell = (i, j, rng) => {
      const h = gH(i, j); if (h < 2.5) return;
      const gx = (gH(i + 1, j) - gH(i - 1, j)) / (2 * CELL), gz = (gH(i, j + 1) - gH(i, j - 1)) / (2 * CELL), gr = Math.hypot(gx, gz);
      const x = -HALF + (i + rng()) * CELL, z = -HALF + (j + rng()) * CELL;
      if (gr > 0.85) {
        if (rng() > Math.min(0.55, (gr - 0.85) * 0.9 + 0.12) * dens) return;
        if (this.landmarks.some(l => Math.hypot(x - l.x, z - l.z) < l.r + 4) || caveNear(x, z) || this.lavaAt(x, z, 4)) return;
        const ry = Math.atan2(-gx, -gz), sc = 0.8 + rng() * 0.9 + Math.min(0.8, (gr - 0.85) * 0.6);
        const v = gr > 1.6 && rng() < 0.3 ? 2 : rng() < 0.62 ? 0 : 1, ux = gx / gr, uz = gz / gr; let top = h; for (let dj = -2; dj <= 2; dj++) for (let di = -2; di <= 2; di++) top = Math.max(top, gH(i + di, j + dj)); for (const k of [3]) top = Math.max(top, gH(Math.round(i + ux * k), Math.round(j + uz * k))); // v12.8：崖の上のふちより上へ岩が突き出さないように
        items.push({ v, x, z, y: Math.min(this.terrainH(x, z) - 0.6 * sc, top + 0.25 - (topE[v] || 3) * sc), ry: ry + (rng() - 0.5) * 0.5, rx: (rng() - 0.5) * 0.12, rz: (rng() - 0.5) * 0.12, s: sc });
      } else if (gr < 0.38 && rng() < 0.3 * dens) {
        // 崖の足元：上り側 2〜3マス先が急なら、ガレ場を置く
        const ux = -gx / (gr || 1), uz = -gz / (gr || 1); let steep = false;
        for (const k of [2, 3]) { const ii = Math.round(i - ux * k), jj = Math.round(j - uz * k); const ax = (gH(ii + 1, jj) - gH(ii - 1, jj)) / (2 * CELL), az = (gH(ii, jj + 1) - gH(ii, jj - 1)) / (2 * CELL); if (Math.hypot(ax, az) > 0.95) steep = true; }
        if (!steep || this.landmarks.some(l => Math.hypot(x - l.x, z - l.z) < l.r + 4) || this.noBuild(x, z)) return;
        scr.push({ x, z, y: this.terrainH(x, z), ry: rng() * 6, s: 0.6 + rng() * 0.8 });
      }
    };
    // v11：本島の格子を以前と同じ順番でたどる（同じ乱数の並び＝同じ岩の配置）→ そのあと広げた陸地を別の乱数で
    const M0 = MOFF + 2, M1 = MOFF + MN - 2;
    // 広げた陸地のマスは、本島の分を数える間だけ「広げる前の高さ」に戻しておく（以前の岩と同じ並びにするため）
    this.ringSwap(true);
    for (let j = M0; j < M1; j++) for (let i = M0; i < M1; i++) cell(i, j, rng);
    this.ringSwap(false);
    { const rngO = mulberry32(this.seed * 7 + 1999), W1 = N + 1; for (let j = 2; j < N - 2; j++) for (let i = 2; i < N - 2; i++) { if (!this.ringM[j * W1 + i] || rngO() < 0.35) continue; cell(i, j, rngO); } } // 広げた陸地の岩は少なめ（軽さ）
    // 洞窟の入口のまわり：背後の崖に地層の岩棚、入口の左右にガレ場
    for (const c of this.caveEntrances) {
      const fx = Math.sin(c.ry), fz = Math.cos(c.ry), sx = fz, sz = -fx;
      for (let k = 0; k < 10; k++) { const lat = (k % 5 - 2) * 6.5 + (rng() - 0.5) * 2, back = 9 + Math.floor(k / 5) * 7 + rng() * 3, x = c.x - fx * back + sx * lat, z = c.z - fz * back + sz * lat;
        items.push({ v: rng() < 0.7 ? 0 : 1, x, z, y: this.terrainH(x, z) - 1.2, ry: c.ry + (rng() - 0.5) * 0.4, rx: 0, rz: (rng() - 0.5) * 0.1, s: 1.1 + rng() * 0.7 }); }
      for (const sd of [-1, 1]) { const x = c.x + fx * 6 + sx * sd * 9, z = c.z + fz * 6 + sz * sd * 9; scr.push({ x, z, y: this.terrainH(x, z), ry: rng() * 6, s: 1.1 }); }
    }
    // 10×10 の区画ごとにインスタンス化（遠い区画は描かない）
    const CC = 20, cs = HALF * 2 / CC; this.cliffInst = [];
    const put = (list, geoOf) => { const byK = new Map(); for (const o of list) { const k = (geoOf === null ? o.v : 9) + '|' + Math.floor((o.x + HALF) / cs) + '|' + Math.floor((o.z + HALF) / cs); if (!byK.has(k)) byK.set(k, []); byK.get(k).push(o); }
      for (const [k, L] of byK) { const [v, gx, gz] = k.split('|'); const I = R.inst(geoOf || V[+v], L.length); I.count = L.length; I.cx = -HALF + (+gx + 0.5) * cs; I.cz = -HALF + (+gz + 0.5) * cs; I.cy = 40; I.r = cs * 0.75 + 20;
        L.forEach((o, n) => m4Compose(I.data.subarray(n * 16, n * 16 + 16), o.x, o.y, o.z, o.rx || 0, o.ry, o.rz || 0, o.s)); I.dirty = true; this.cliffInst.push(I); } };
    put(items, null); put(scr, scree);
    this.cliffCount = items.length + scr.length;
  }
  buildCaveMeshes(R) { this.caveR = R; for (const c of this.caves) { c.mesh = null; c.lights = []; } } // 中に入った時に作る（重いので）
  // 洞窟の内部（v12.5：caveGen.js で作る）：岩壁・床の段差・崖・水面・溶岩・毒ガス・祭壇・入口の光
  // v12.5.1：入口に近づいたら、1フレームに数ミリ秒ずつ先に作っておく（入った瞬間に何秒も固まらないように）
  prebuildCave(c, ms = 6) {
    if (c.mesh) return true; const det = Math.min(1.4, Math.max(0.8, G.detail ? G.detail.lm || 1 : 1));
    if (!c._gen) c._gen = buildCaveGeoGen(c, { det, dripstone, glowMush });
    const t0 = performance.now(); let r; do { r = c._gen.next(); } while (!r.done && performance.now() - t0 < ms);
    if (r.done) { c._gen = null; this.finishCave(c, r.value); return true; } return false;
  }
  ensureCave(c) {
    if (c.mesh) return c;
    if (c._gen) { let r; do { r = c._gen.next(); } while (!r.done); c._gen = null; return this.finishCave(c, r.value); }
    const det = Math.min(1.4, Math.max(0.8, G.detail ? G.detail.lm || 1 : 1));
    return this.finishCave(c, buildCaveGeo(c, { det, dripstone, glowMush }));
  }
  finishCave(c, o) {
    const R = this.caveR || G.R; const g = o.g, fl = o.flr, bk = o.bk, op = o.op, sh = o.sh; c.mistMesh = o.mist;
    // 作った洞窟は最大2つまで保持（スマホのメモリ対策）
    this.caveBuilt = (this.caveBuilt || []).filter(q => q !== c); if (this.caveBuilt.length >= 2) { const q = this.caveBuilt.shift(); for (const k of ['mesh', 'floor', 'back', 'opening', 'shafts', 'mist', 'water', 'lava', 'gas']) { if (q[k] && R.disposeMesh) R.disposeMesh(q[k]); q[k] = null; } }
    c.mesh = R.mesh(g); c.floor = R.mesh(fl); c.back = R.mesh(bk); c.opening = R.mesh(op); c.shafts = R.mesh(sh); c.mist = R.mesh(c.mistMesh); c.mistMesh = null;
    c.water = o.wat ? R.mesh(o.wat) : null; c.lava = o.lav ? R.mesh(o.lav) : null; c.gas = o.gas ? R.mesh(o.gas) : null; this.caveBuilt.push(c);
    return c;
  }
  buildArenaMeshes(R) {
    for (const a of this.arenas) {
      const g = new Geo();
      for (let k = 0; k < 28; k++) { const ang = k / 28 * Math.PI * 2; g.box(14, 30 + (k % 3) * 6, 4, a.col, { x: a.x + Math.cos(ang) * (a.r + 4), y: a.y + 14, z: a.z + Math.sin(ang) * (a.r + 4), ry: -ang + Math.PI / 2 }); }
      for (let k = 0; k < 6; k++) { const ang = k / 6 * Math.PI * 2 + 0.3; g.cyl(2.5, 3, 30, 0x5a5650, { x: a.x + Math.cos(ang) * (a.r * 0.75), y: a.y, z: a.z + Math.sin(ang) * (a.r * 0.75) }, 0, 8); }
      const fl = new Geo(); fl.cyl(a.r + 6, a.r + 6, 2, a.col, { x: a.x, y: a.y - 2, z: a.z }, 0, 32);
      if (a.id === 'dragon') for (let k = 0; k < 10; k++) { const ang = k * 2.1, r = 20 + (k * 13) % 40; fl.cyl(3 + k % 3, 3 + k % 3, 0.1, 0xff5010, { x: a.x + Math.cos(ang) * r, y: a.y + 0.02, z: a.z + Math.sin(ang) * r }, 0, 12, 1); }
      a.mesh = R.mesh(g); a.floor = R.mesh(fl);
    }
  }
}
