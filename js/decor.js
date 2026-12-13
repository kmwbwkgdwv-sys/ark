// 足元の植生：プレイヤー周辺に草・花・シダ・葦などを動的に配置（見た目のみ）
import { G } from './state.js';
import { buildDecor } from './models.js';
import { m4Compose } from './engine/math.js';
import { B, SEA } from './world.js';

const RULES = {
  [B.BEACH]: [['shell', 0.7], ['stick', 0.12], ['smallrock', 0.35], ['dune', 1.35], ['fern', .45], ['shrub', .29], ['dryg', .38], ['log', .045]],
  [B.GRASS]: [['turf', 1], ['grass', 1.4], ['grassW', 0.9], ['clover', 1.0], ['flowerY', 0.5], ['flowerR', 0.28], ['flowerW', 0.4], ['flowerP', 0.2], ['smallrock', 0.12], ['fern', 0.1], ['log', 0.01], ['shrub', 0.07], ['mossrock', 0.03]],
  [B.FOREST]: [['turfF', 1], ['fern', 2.6], ['grass', 1.0], ['clover', 0.8], ['mushroom', 0.3], ['smallrock', 0.15], ['flowerW', 0.14], ['log', 0.09], ['shrub', 0.85], ['deadleaves', 0.7], ['branch', 0.25], ['stump', 0.05], ['mossrock', 0.12], ['sapling', 0.14]],
  [B.SWAMP]: [['reed', 1.7], ['grass', 1.6], ['fern', 1.0], ['mushroom', 0.45], ['lily', 0.7], ['log', 0.07], ['shrub', 0.35], ['branch', 0.2], ['stump', 0.07]],
  [B.SNOW]: [['snowgrass', 1.2], ['smallrock', 0.3]],
  [B.VOLCANO]: [['darkrock', 0.9], ['dryg', 0.7]],
  [B.MOUNTAIN]: [['turfF', 0.55], ['grass', 1.0], ['grassW', 0.5], ['smallrock', 0.6], ['flowerP', 0.12], ['dryg', 0.45], ['mossrock', 0.22], ['shrub', 0.12]],
};
const TYPES = ['dune', 'turf', 'turfF', 'grass', 'grassW', 'clover', 'grassTall', 'snowgrass', 'dryg', 'flowerR', 'flowerY', 'flowerW', 'flowerP', 'fern', 'reed', 'mushroom', 'shell', 'stick', 'smallrock', 'darkrock', 'lily', 'log', 'shrub', 'stump', 'branch', 'mossrock', 'sapling', 'deadleaves'];
const hash = (i, j, k) => { let h = (i * 374761393 + j * 668265263 + k * 2147483647) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16; return (h >>> 0) / 4294967296; };

const BS = 16, C = 4;   // ブロック16m（4mセル×4）
export class Decor {
  constructor(R) {
    this.R = R; this.inst = {}; this.cache = new Map(); this.radius = 0; this.cx = 1e9; this.cz = 1e9; this.key = '';
    for (const t of TYPES) { const g = buildDecor(t); this.inst[t] = R.inst(g, 512); }
  }
  dirtyAt(x, z) { const bi = Math.floor(x / BS), bj = Math.floor(z / BS); for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) this.cache.delete((bi + a) + ',' + (bj + b)); this.key = ''; }
  // 毎フレーム：足りないブロックを少しずつ計算（カクつき防止）→ 並べ直し
  update(px, pz, radius) {
    if (radius <= 0 || G.world.zoneAt(px, pz)) { if (this.radius) { for (const t of TYPES) this.inst[t].count = 0; this.radius = 0; this.key = ''; } return; }
    this.radius = radius; const r = radius + 4, b0 = Math.floor((px - r) / BS), b1 = Math.floor((px + r) / BS), c0 = Math.floor((pz - r) / BS), c1 = Math.floor((pz + r) / BS);
    const want = []; for (let i = b0; i <= b1; i++) for (let j = c0; j <= c1; j++) { const cx = (i + 0.5) * BS, cz = (j + 0.5) * BS, d = Math.hypot(cx - px, cz - pz); if (d < r + BS * 0.71) want.push([i, j, d]); }
    want.sort((a, b) => a[2] - b[2]);
    let budget = this.radius && this.key === '' ? 40 : 5, computed = 0;
    for (const [i, j] of want) { const k = i + ',' + j; if (this.cache.has(k)) continue; if (computed >= budget) break; this.cache.set(k, this.block(i, j)); computed++; }
    const key = b0 + ',' + b1 + ',' + c0 + ',' + c1 + ',' + this.cache.size;
    if (computed || key !== this.key) { this.key = key; this.assemble(want); }
    if (this.cache.size > 900) { for (const [k] of this.cache) { const [i, j] = k.split(',').map(Number); if (Math.hypot((i + 0.5) * BS - px, (j + 0.5) * BS - pz) > r + 120) this.cache.delete(k); } }
  }
  assemble(want) {
    const cnt = {}; for (const t of TYPES) cnt[t] = 0;
    for (const [i, j] of want) { const b = this.cache.get(i + ',' + j); if (b) for (const t in b) cnt[t] += b[t].length / 16; }
    for (const t of TYPES) { const I = this.inst[t]; if (cnt[t] > I.max) this.R.instResize(I, Math.ceil(cnt[t] * 1.3)); I.count = 0; }
    for (const [i, j] of want) { const b = this.cache.get(i + ',' + j); if (!b) continue; for (const t in b) { const I = this.inst[t]; I.data.set(b[t], I.count * 16); I.count += b[t].length / 16; } }
    for (const t of TYPES) this.inst[t].dirty = true;
  }
  block(bi, bj) {
    const W = G.world, out = {}, tmp = {};
    for (let ci = 0; ci < BS / C; ci++) for (let cj = 0; cj < BS / C; cj++) {
      const i = bi * (BS / C) + ci, j = bj * (BS / C) + cj, ccx = (i + 0.5) * C, ccz = (j + 0.5) * C;
      const b = W.biomeAt(ccx, ccz); const rules = RULES[b]; if (!rules) continue;
      const dens = 0.55 + 0.9 * hash(i >> 3, j >> 3, 77);
      let k = 0;
      for (const [t, d] of rules) {
        const fm = t.startsWith('flower') ? (hash(i >> 2, j >> 2, 91 + t.length) < 0.3 ? 3.2 : 0.25) : 1;
        const n = Math.floor(d * fm * (t === 'grass' || t === 'fern' || t === 'grassW' ? dens : 1) + hash(i, j, k * 31 + 1));
        for (let q = 0; q < n; q++, k++) {
          const tf = t === 'turf' || t === 'turfF';
          const x = tf ? (i + 0.5) * C : i * C + hash(i, j, k * 7 + 2) * C, z = tf ? (j + 0.5) * C : j * C + hash(i, j, k * 7 + 3) * C;
          const h = W.terrainH(x, z); let y = h;
          // 砂丘の植生は潮位より高い場所に群生させ、波打ち際を空ける。
          if (b === B.BEACH && ['dune','fern','shrub','dryg'].includes(t)) {
            const cover=.53*hash(i>>1,j>>1,208)+.47*hash(i,j,304);
            if(h<.83 || cover < (t==='dune' ? .39 : .54)) continue;
          }
          if (t === 'lily') { if (h > SEA - 0.3 || h < SEA - 1.8) continue; y = SEA + 0.03; }
          else { if (h < SEA + 0.15 && t !== 'reed') continue; if (t === 'reed' && h < SEA - 0.8) continue; }
          if (t !== 'smallrock' && t !== 'darkrock' && t !== 'mossrock' && W.slope(x, z) > 0.42) continue;
          if (b === B.VOLCANO && W.lavaAt(x, z, 1)) continue;
          if (G.build.groundAt(x, z, h + 4) > h + 0.2) continue;
          const s = tf ? 0.92 + hash(i, j, k * 7 + 4) * 0.16 : 0.7 + hash(i, j, k * 7 + 4) * 0.65, ry = hash(i, j, k * 7 + 5) * 6.283;
          const m = new Float32Array(16); m4Compose(m, x, y - (t === 'stump' || t === 'mossrock' ? 0.08 : 0.02), z, 0, ry, 0, t === 'log' || t === 'stump' ? 0.8 + s * 0.5 : t === 'mossrock' ? 0.6 + s * 0.9 : s);
          (tmp[t] || (tmp[t] = [])).push(m);
        }
      }
    }
    for (const t in tmp) { const L = tmp[t], a = new Float32Array(L.length * 16); L.forEach((m, q) => a.set(m, q * 16)); out[t] = a; }
    return out;
  }
  render(R) { for (const t of TYPES) { const I = this.inst[t]; if (I.count) R.drawInst(I, { grass: true, wind: t === 'log' || t.includes('rock') || t === 'shell' || t === 'stick' || t === 'lily' || t === 'stump' || t === 'branch' || t === 'deadleaves' ? 0 : t === 'shrub' || t === 'sapling' ? 0.4 : 1 }); } }
}
