// v12.5：本格的な洞窟（ARKのアーティファクト洞窟のような探索のワクワク感と緊張感）
// レイアウト：入口の広間 → 外の光がだんだん届かなくなる通路 → テーマごとの難所（地底湖／天然の橋がかかる裂け目／溶岩の川／毒ガスの窪地／吹雪の広間）
//   → 狭い抜け道（大型は通れない）→ 巨大なドーム（壁ぞいのらせんの坂で上の段へ）→ 上の段の部屋（崖で二段になった部屋）
//   → 最深部の古代の祭壇の間 → 入口近くの広間へ飛び降りる一方通行の近道。途中に分かれ道の小部屋（お宝・資源。崖の上はクライミングピックで）
// セルごとに床の高さ（なめらかな坂・登れない段差・崖）、狭い通路、水・溶岩・毒ガス・吹雪・つる（素手で登れる崖）の印を持つ
import { clamp, mulberry32, hexToRgb } from './engine/math.js';
import { Geo, noise3, MAT, M } from './engine/geom.js';
import { buildMisc } from './models.js';

export const CF = { WATER: 1, LAVA: 2, GAS: 4, BRIDGE: 8, PIT: 16, VINE: 32, COLD: 64, LEDGE: 128 };
export const CAVE_THEME = ['moss', 'swamp', 'crystal', 'ice', 'magma', 'crystal', 'swamp', 'moss', 'ice', 'magma'];
export const THEME_N = { moss: '苔と鍾乳石の洞窟', swamp: '毒ガスの沼の洞窟', crystal: '結晶と地底湖の洞窟', ice: '氷とつららの洞窟', magma: '溶岩と黒曜石の洞窟' };
export const STEP = 1.45, SMOOTH = 1.55, NARROW_R = 1.65;
const TAU = Math.PI * 2;

// ================= レイアウト =================
export function genCaveLayout(e, seed) {
  const rng = mulberry32(((seed | 0) * 7 + e.id * 1013 + 12) >>> 0), R = (a, b) => a + rng() * (b - a), RI = (a, b) => a + Math.floor(rng() * (b - a + 1));
  const theme = e.abyss ? 'magma' : CAVE_THEME[e.id] || 'moss', d = clamp(e.diff || 1, 1, 5);
  const nS = d <= 1 ? 1 : d <= 3 ? 2 : 3, nN = d <= 2 ? 1 : d <= 4 ? 2 : 3;
  const zS = 47, zN = 16, Hh = 63;
  const T0 = { moss: ['lake', 'chasm'], crystal: ['lake', 'chasm'], magma: ['lavariver', 'chasm'], ice: ['blizzard', 'chasm'], swamp: ['gas', 'chasm'] }[theme];
  // ---- 部屋の位置（南の列は西→東、北の列は祭壇から東へ。両方の東の端に巨大なドーム）
  const harm = () => [R(0.04, 0.1), R(0.03, 0.08), R(0.02, 0.05), R(0, TAU), R(0, TAU), R(0, TAU)];
  const r0 = { type: 'entry', cx: 6, cz: zS, rx: 3, rz: 3, lv: 0, ceilH: 7.5 };
  const r1 = { type: 'hall', cz: zS + R(-1, 1), rx: R(5, 6), rz: R(4.5, 5.2), lv: -1.5, ceilH: 9, row: 's', land: true }; r1.cx = 9 + RI(5, 6) + r1.rx;
  let right = r1.cx + r1.rx, lv = r1.lv; const south = [r1];
  for (let k = 0; k < nS; k++) {
    const type = k === 0 ? T0[0] : k === nS - 1 ? T0[1] : 'hall', big = type !== 'hall';
    const r = { type, rx: big ? R(6.2, 7.5) : R(5, 6.5), rz: big ? R(5.4, 6.6) : R(4.5, 6), cz: zS + R(-2.5, 2.5), row: 's', ceilH: big ? 10.5 : 9 };
    r.cx = right + RI(5, 8) + r.rx; right = r.cx + r.rx; lv -= R(2.4, 3.4); r.lv = lv; south.push(r);
  }
  const alt = { type: 'altar', cx: 14, cz: zN + R(-0.5, 1), rx: R(6, 6.8), rz: R(5.2, 5.8), ceilH: 12.5, row: 'n' };
  const north = []; let nr = alt.cx + alt.rx; const NT = ['cliff', 'hall', 'cliff'];
  for (let k = 0; k < nN; k++) { const r = { type: NT[k % 3], rx: R(5.6, 7), rz: R(4.6, 5.6), cz: zN + R(-2, 2.5), row: 'n', ceilH: 9.5 }; r.cx = nr + RI(5, 8) + r.rx; nr = r.cx + r.rx; north.push(r); }
  const dome = { type: 'dome', rx: R(9.5, 11), rz: R(12.6, 13.6), cz: 32, row: 'd' }; dome.cx = Math.max(right, nr) + RI(6, 8) + dome.rx;
  dome.lv = lv - R(1.6, 2.4); dome.rise = R(8, 10); dome.ceilH = 11;
  let nl = dome.lv + dome.rise; const northP = north.slice().reverse();
  for (const r of northP) { nl += R(-0.5, 1.8); r.lv = nl; if (r.type === 'cliff') nl += 4.6; }
  alt.lv = nl + R(0, 1.2);
  const rooms = [r0, ...south, dome, ...northP, alt]; for (const r of rooms) { r.h6 = harm(); r.bump = r.type === 'entry' ? 0 : 1; }
  const W = Math.ceil(dome.cx + dome.rx + 4);
  // ---- 配列
  const N = W * Hh, grid = new Uint8Array(N), fh = new Float32Array(N), fl = new Uint8Array(N), wl = new Float32Array(N).fill(NaN), tag = new Int16Array(N).fill(-1), ceil = new Float32Array(N);
  const inb = (x, z) => x > 0 && z > 0 && x < W - 1 && z < Hh - 1, ix = (x, z) => z * W + x;
  const norm = (r, x, z) => { const dx = (x + 0.5 - r.cx) / r.rx, dz = (z + 0.5 - r.cz) / r.rz, th = Math.atan2(dz, dx), h = r.h6; const lim = 1 + r.bump * (h[0] * Math.sin(2 * th + h[3]) + h[1] * Math.sin(3 * th + h[4]) + h[2] * Math.sin(5 * th + h[5])); return Math.hypot(dx, dz) / lim; };
  const cellsOf = (ri) => { const out = []; for (let i = 0; i < N; i++) if (grid[i] && tag[i] === ri) out.push(i); return out; };
  // ---- 部屋を掘る
  rooms.forEach((r, ri) => {
    if (r.type === 'entry') { for (let z = zS - 3; z < zS + 3; z++) for (let x = 3; x < 9; x++) { const i = ix(x, z); grid[i] = 1; fh[i] = 0; tag[i] = ri; } r.x = 3; r.z = zS - 3; r.w = 6; r.h = 6; return; }
    for (let z = Math.floor(r.cz - r.rz - 2); z <= Math.ceil(r.cz + r.rz + 2); z++) for (let x = Math.floor(r.cx - r.rx - 2); x <= Math.ceil(r.cx + r.rx + 2); x++) {
      if (!inb(x, z) || norm(r, x, z) >= 1) continue; const i = ix(x, z); if (grid[i]) continue; grid[i] = 1; fh[i] = r.lv; tag[i] = ri; }
    r.x = Math.floor(r.cx - r.rx); r.z = Math.floor(r.cz - r.rz); r.w = Math.ceil(r.rx * 2); r.h = Math.ceil(r.rz * 2);
  });
  const spots = { crates: [], nodes: [], spawn: [], icicles: [], vents: [] }; let altarP = null, ledgeHint = null;
  const ri = (r) => rooms.indexOf(r);
  // 水深：岸から遠いほど深い（岸のまわりは浅瀬なので歩いて上がれる）
  const shoreDepth = (cells, lvl, deep) => { const set = new Set(cells), D = new Map(), q = [];
    for (const i of cells) { const x = i % W, z = (i / W) | 0; let edge = false; for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (!set.has(ix(x + dx, z + dz))) edge = true; if (edge) { D.set(i, 1); q.push(i); } }
    for (let h = 0; h < q.length; h++) { const i = q[h], x = i % W, z = (i / W) | 0; for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const j = ix(x + dx, z + dz); if (set.has(j) && !D.has(j)) { D.set(j, D.get(i) + 1); q.push(j); } } }
    for (const i of cells) { const k = D.get(i) || 1; fh[i] = lvl - [0, 1.1, 2.4, 3.7][Math.min(3, k)] - Math.max(0, k - 3) * 1.3 * deep; } return D; };
  // ---- 部屋の仕掛け（テーマ別）
  for (const r of rooms) {
    const id = ri(r), cells = cellsOf(id), cx = r.cx, cz = r.cz;
    if (r.type === 'lake' || (r.type === 'dome' && theme === 'crystal')) { // 地底湖（深い・中央に小島）
      const dm = r.type === 'dome', lcx = cx + R(-0.6, 0.6), lcz = dm ? cz + R(-1, 1) : cz + r.rz * 0.22, lrx = dm ? r.rx * 0.45 : r.rx * 0.78, lrz = dm ? r.rz * 0.4 : r.rz * 0.6;
      const lake = cells.filter(i => { const x = i % W, z = (i / W) | 0; return Math.hypot((x + 0.5 - lcx) / lrx, (z + 0.5 - lcz) / lrz) < 1 + Math.sin(x * 1.3 + z * 0.7) * 0.08; });
      const isl = lrx >= 4.2 ? lake.filter(i => { const x = i % W, z = (i / W) | 0; return Math.hypot((x + 0.5 - lcx) / lrx, (z + 0.5 - lcz) / lrz) < 0.24; }) : [];
      const water = lake.filter(i => !isl.includes(i)); for (const i of water) { fl[i] |= CF.WATER; wl[i] = r.lv - 0.45; } shoreDepth(water, r.lv, 1);
      for (const i of isl) fh[i] = r.lv + 0.2; // 小島は水面よりはっきり高く（水面と床が重なって見えないように） if (isl.length) spots.crates.push({ i: isl[0], col: d >= 3 ? 0xffe040 : 0x40a0ff, why: 'island' });
      r.pin = [cx - r.rx * 0.82, cz - r.rz * 0.5]; r.pout = [cx + r.rx * 0.82, cz - r.rz * 0.5];
    }
    if (r.type === 'chasm') { // 裂け目と天然の橋
      const hw = R(1.4, 1.9), zb = Math.round(cz + R(-1.2, 1.2)), wide = theme === 'magma' ? 1 : 2;
      const band = cells.filter(i => { const x = i % W, z = (i / W) | 0; return Math.abs(x + 0.5 - (cx + Math.sin(z * 0.55) * 0.7)) < hw; });
      const bridge = band.filter(i => { const z = (i / W) | 0; return z >= zb && z < zb + wide; }), pit = band.filter(i => !bridge.includes(i));
      for (const i of pit) { fl[i] |= CF.PIT; if (theme === 'magma') { fh[i] = r.lv - 7.5; fl[i] |= CF.LAVA; wl[i] = fh[i] + 0.45; } else if (theme === 'crystal') { fh[i] = r.lv - 10; fl[i] |= CF.WATER; wl[i] = r.lv - 5.5; } else if (theme === 'swamp') { fh[i] = r.lv - 6.5; fl[i] |= CF.GAS | CF.WATER; wl[i] = fh[i] + 0.4; } else { fh[i] = r.lv - 9; if (theme === 'ice') fl[i] |= CF.COLD; } }
      for (const i of bridge) { fl[i] |= CF.BRIDGE; fh[i] = r.lv; }
      // 落ちても登れる「つる」（溶岩の裂け目では少しだけ）
      // 橋で分かれた裂け目のそれぞれに、少なくとも1か所は登れるつる
      const pset = new Set(pit), seen = new Set();
      for (const s0 of pit) { if (seen.has(s0)) continue; const comp = [s0], q = [s0]; seen.add(s0); for (let h = 0; h < q.length; h++) { const x = q[h] % W, z = (q[h] / W) | 0; for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const j = ix(x + dx, z + dz); if (pset.has(j) && !seen.has(j)) { seen.add(j); q.push(j); comp.push(j); } } }
        const edgeP = comp.filter(i => { const x = i % W, z = (i / W) | 0; return [[1, 0], [-1, 0]].some(([dx]) => { const j = ix(x + dx, z); return grid[j] && !(fl[j] & CF.PIT); }); });
        for (let k = 0; k < (theme === 'magma' ? 1 : 2) && edgeP.length; k++) fl[edgeP.splice(Math.floor(rng() * edgeP.length), 1)[0]] |= CF.VINE; }
      r.pin = [cx - r.rx * 0.85, zb + wide / 2]; r.pout = [cx + r.rx * 0.85, zb + wide / 2]; r.bridgeZ = zb;
    }
    if (r.type === 'lavariver' || (r.type === 'dome' && theme === 'magma')) { // 溶岩の川（踏み石と細い天然の橋）／ドームの中央の溶岩だまり
      const dm = r.type === 'dome', hw = dm ? 0 : R(1.2, 1.7), zb = Math.round(cz + R(-1.5, 1.5));
      const lav = cells.filter(i => { const x = i % W, z = (i / W) | 0; return dm ? Math.hypot((x + 0.5 - cx) / (r.rx * 0.36), (z + 0.5 - cz) / (r.rz * 0.3)) < 1 : Math.abs(x + 0.5 - (cx + Math.sin(z * 0.45 + 1) * 1.1)) < hw; });
      for (const i of lav) { const z = (i / W) | 0; if (!dm && z === zb) { fl[i] |= CF.BRIDGE; continue; } if (!dm && rng() < 0.18) { fh[i] = r.lv - 0.3; continue; } fl[i] |= CF.LAVA; fh[i] = r.lv - 1.0; wl[i] = r.lv - 0.62; }
      if (!dm) { r.pin = [cx - r.rx * 0.85, zb + 0.5]; r.pout = [cx + r.rx * 0.85, zb + 0.5]; }
    }
    if (r.type === 'gas' || (r.type === 'dome' && theme === 'swamp')) { // 毒ガスがたまる窪地（沼）と、北の壁ぞいの安全な岩棚（つるで登る）
      const dm = r.type === 'dome', k0 = dm ? 0.45 : 0.68;
      for (const i of cells) { const x = i % W, z = (i / W) | 0, q = Math.hypot((x + 0.5 - cx) / r.rx, (z + 0.5 - cz) / r.rz); if (q >= k0) continue; const dep = 1.6 * Math.pow(1 - q / k0, 0.7); fh[i] = r.lv - dep; if (dep > 0.3) fl[i] |= CF.GAS; if (dep > 1.5) { fl[i] |= CF.WATER; wl[i] = r.lv - 1.2; } }
      if (!dm) { const led = cells.filter(i => { const x = i % W, z = (i / W) | 0; return z + 0.5 < cz - r.rz * 0.5 && Math.abs(x + 0.5 - cx) < r.rx * 0.75; });
        for (const i of led) { fh[i] = r.lv + 4.2; fl[i] &= ~(CF.GAS | CF.WATER); wl[i] = NaN; }
        const below = cells.filter(i => { const x = i % W, z = (i / W) | 0; return !led.includes(i) && led.includes(ix(x, z - 1)) && Math.abs(x + 0.5 - cx) > r.rx * 0.45; }); for (const i of below.slice(0, 2)) fl[i] |= CF.VINE; if (below.length > 2) fl[below[below.length - 1]] |= CF.VINE;
        if (led.length) spots.crates.push({ i: led[Math.floor(led.length / 2)], col: d >= 3 ? 0xffe040 : 0xc060ff, why: 'ledge' }); }
    }
    if (r.type === 'blizzard') { for (const i of cells) fl[i] |= CF.COLD; for (let k = 0; k < 9; k++) { const i = cells[Math.floor(rng() * cells.length)]; spots.icicles.push(i); } }
    if (theme === 'ice' && r.type !== 'blizzard' && r.type !== 'entry') for (let k = 0; k < (r.type === 'dome' ? 7 : 2); k++) spots.icicles.push(cells[Math.floor(rng() * cells.length)]);
    if (r.type === 'hall' && r !== r1) { // 一段高い岩棚（つる、またはクライミングピックで登る）とその上のお宝。石柱
      const side = r.row === 's' ? -1 : 1, H = R(3.8, 5);
      const led = cells.filter(i => { const x = i % W, z = (i / W) | 0; return (z + 0.5 - cz) * side > r.rz * 0.32 && Math.abs(x + 0.5 - cx) < r.rx * 0.62; });
      for (const i of led) fh[i] = r.lv + H;
      if (rng() < 0.55) { const below = cells.filter(i => { const x = i % W, z = (i / W) | 0; return !led.includes(i) && led.includes(ix(x, z + side)); }); if (below.length) fl[below[Math.floor(rng() * below.length)]] |= CF.VINE; }
      if (led.length) spots.crates.push({ i: led[Math.floor(led.length / 2)], col: d >= 4 ? 0xffe040 : d >= 2 ? 0xc060ff : 0x40a0ff, why: 'ledge' });
    }
    if (r.type === 'cliff') { // 崖で二段になった部屋：東（入口側）が下、西（出口側）が上。北の壁ぞいに坂
      const H = 4.6, top = cz - r.rz * 0.42;
      for (const i of cells) { const x = i % W, z = (i / W) | 0, xc = x + 0.5, upper = xc < cx - 0.3 + Math.sin(z * 0.7) * 0.6;
        if (z + 0.5 < top && xc > cx - 2.6 && xc < cx + 3.6) fh[i] = r.lv + H * clamp((cx + 3.6 - xc) / 6.2, 0, 1); else if (upper) fh[i] = r.lv + H; }
      r.pin = [cx + r.rx * 0.8, cz + R(-1, 1)]; r.pout = [cx - r.rx * 0.8, cz + R(-1, 1)]; r.lvOut = r.lv + H;
    }
    if (r.type === 'dome') { // 壁ぞいのらせんの坂（南→東→北へ上り、北西で上の段の通路へ）。中央の地形と石柱
      const t0 = Math.PI - 0.55, rin = 1 - 2.3 / Math.min(r.rx, r.rz);
      for (const i of cells) { const x = i % W, z = (i / W) | 0, q = norm(r, x, z), th = Math.atan2((z + 0.5 - cz) / r.rz, (x + 0.5 - cx) / r.rx);
        if (q >= rin && Math.abs(th) <= t0) { fh[i] = r.lv + r.rise * clamp((t0 - th) / (2 * t0), 0, 1); fl[i] &= ~(CF.WATER | CF.LAVA | CF.GAS); wl[i] = NaN; } }
      r.pin = [cx + Math.cos(t0) * r.rx * 0.92, cz + Math.sin(t0) * r.rz * 0.92]; r.pout = [cx + Math.cos(-t0) * r.rx * 0.92, cz + Math.sin(-t0) * r.rz * 0.92]; r.lvOut = r.lv + r.rise;
      // 石柱（天井まで届く岩の柱）
      for (let k = 0; k < 3; k++) { const a = R(-1.2, 1.2) + (k % 2 ? Math.PI * 0.5 : -Math.PI * 0.5) * (k ? 1 : 0), q = R(0.5, 0.64), px = cx + Math.cos(a) * r.rx * q, pz = cz + Math.sin(a) * r.rz * q, pr = R(0.8, 1.4);
        for (const i of cells) { const x = i % W, z = (i / W) | 0; if (Math.hypot(x + 0.5 - px, z + 0.5 - pz) < pr && !(fl[i] & (CF.WATER | CF.LAVA))) { grid[i] = 0; tag[i] = -1; } } }
      if (theme === 'moss' || theme === 'ice') for (const i of cells) { const x = i % W, z = (i / W) | 0; if (Math.hypot(x + 0.5 - cx, z + 0.5 - cz) < 1.2) { grid[i] = 0; tag[i] = -1; } } // 中央の巨大な石柱
      if (theme === 'ice') for (const i of cells) { if (!grid[i]) continue; const x = i % W, z = (i / W) | 0; if (Math.hypot((x + 0.5 - cx) / r.rx, (z + 0.5 - cz) / r.rz) < 0.5) fl[i] |= CF.COLD; }
      spots.boss = cells.find(i => grid[i] && !(fl[i] & (CF.WATER | CF.LAVA)) && Math.abs(fh[i] - r.lv) < 0.1 && Math.hypot((i % W) + 0.5 - (cx - r.rx * 0.3), ((i / W) | 0) + 0.5 - cz) < 3) ?? cells.find(i => grid[i] && Math.abs(fh[i] - r.lv) < 0.1);
    }
    if (r.type === 'altar') { // 最深部：段になった祭壇の台座、左右にお宝の箱
      for (const i of cells) { const x = i % W, z = (i / W) | 0; if (Math.hypot((x + 0.5 - cx) / r.rx, (z + 0.5 - cz) / r.rz) < 0.3) fh[i] = r.lv + 0.9; }
      altarP = [cx, cz]; const ci = (x, z) => ix(Math.floor(x), Math.floor(z));
      spots.crates.push({ i: ci(cx - r.rx * 0.5, cz + 0.5), col: e.abyss ? 0xb060ff : 0xff4040, why: 'altar' }, { i: ci(cx + r.rx * 0.5, cz - 0.5), col: e.abyss ? 0xff4040 : 0xffe040, why: 'altar' });
    }
  }
  // ---- 通路（曲がりくねる。途中に狭い抜け道。床の高さは前後の部屋の間をなめらかにつなぐ）
  let pk = 0;
  const carve1 = (x, z, lvl, o, narrow) => { if (!inb(x, z)) return; const i = ix(x, z); if (grid[i]) return; grid[i] = narrow ? 2 : 1; fh[i] = lvl; tag[i] = o.tag; fl[i] |= o.flags || 0; };
  const carvePath = (pts, o) => {
    const P = [pts[0], ...pts, pts[pts.length - 1]], S = [];
    for (let k = 1; k < P.length - 2; k++) { const p0 = P[k - 1], p1 = P[k], p2 = P[k + 1], p3 = P[k + 2], n = Math.max(2, Math.ceil(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / 0.3));
      for (let q = 0; q < n; q++) { const t = q / n, t2 = t * t, t3 = t2 * t, f = (a, b, c, e2) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - e2) * t2 + (-a + 3 * b - 3 * c + e2) * t3); S.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]); } }
    S.push(pts[pts.length - 1]); const sL = [0]; for (let k = 1; k < S.length; k++) sL.push(sL[k - 1] + Math.hypot(S[k][0] - S[k - 1][0], S[k][1] - S[k - 1][1]));
    const inR = (p, rr) => { const x = Math.floor(p[0]), z = Math.floor(p[1]); if (!inb(x, z)) return false; const i = ix(x, z); return grid[i] && tag[i] === rr; };
    let a = 0; while (a < S.length - 1 && inR(S[a], o.src)) a++; let b = S.length - 1; while (b > a && inR(S[b], o.dst)) b--;
    // 通路の高さは、実際に部屋から出るセル・部屋へ入るセルの床の高さに合わせる（岩棚や二段の部屋で段差の罠にならないように）
    const cellAt = (p) => { const x = Math.floor(p[0]), z = Math.floor(p[1]); return inb(x, z) ? ix(x, z) : -1; };
    if (!o.keepL0 && a > 0) { const i = cellAt(S[a - 1]); if (i >= 0 && grid[i] && tag[i] === o.src && !(fl[i] & (CF.WATER | CF.LAVA | CF.PIT))) o.l0 = fh[i]; }
    if (!o.keepL1 && b < S.length - 1) { const i = cellAt(S[b + 1]); if (i >= 0 && grid[i] && tag[i] === o.dst && !(fl[i] & (CF.WATER | CF.LAVA | CF.PIT))) o.l1 = fh[i]; }
    const sa = sL[a], sb = Math.max(sa + 0.01, sL[b] - (o.flatEnd || 0)), len = sL[b] - sa; let nar = null;
    if (o.narrow && len > 4) { const hw2 = Math.max(0.12, 2 / len); nar = [clamp(o.narrow - hw2, 0.08, 0.9), clamp(o.narrow + hw2, 0.1, 0.92)]; }
    let prev = null; o.tag = -2 - (pk++); const best = new Map(); // セル → いちばん近い点の高さ（坂がなめらかになる）
    const put = (x, z, dd, lvl, narrow) => { if (!inb(x, z)) return; const i = ix(x, z); if (grid[i]) return; const b0 = best.get(i); if (!b0 || dd < b0[0]) best.set(i, [dd, lvl, narrow || (b0 && b0[2])]); else if (narrow) b0[2] = true; };
    for (let k = 0; k < S.length; k++) { const [px, pz] = S[k], t = clamp((sL[k] - sa) / (sb - sa), 0, 1), lvl = o.l0 + (o.l1 - o.l0) * t;
      if (nar && t >= nar[0] && t <= nar[1]) { const x = Math.floor(px), z = Math.floor(pz); if (prev && prev[0] !== x && prev[1] !== z) put(x, prev[1], 0.6, lvl, true); put(x, z, Math.hypot(x + 0.5 - px, z + 0.5 - pz), lvl, true); prev = [x, z]; }
      else { const hw = o.w / 2; prev = [Math.floor(px), Math.floor(pz)]; for (let z = Math.floor(pz - hw - 1); z <= Math.ceil(pz + hw); z++) for (let x = Math.floor(px - hw - 1); x <= Math.ceil(px + hw); x++) { const dd = Math.hypot(x + 0.5 - px, z + 0.5 - pz); if (dd <= hw + 0.02) put(x, z, dd, lvl, false); } } }
    for (const [i, [, lvl, narrow]] of best) carve1(i % W, (i / W) | 0, lvl, o, narrow);
    return S;
  };
  const wind = (A, B, amp) => { const dx = B[0] - A[0], dz = B[1] - A[1], L = Math.hypot(dx, dz) || 1, px = -dz / L, pz = dx / L, out = [A];
    const n = L > 16 ? 2 : 1; for (let k = 1; k <= n; k++) { const t = k / (n + 1), o = R(-amp, amp); out.push([clamp(A[0] + dx * t + px * o, 2, W - 3), clamp(A[1] + dz * t + pz * o, 2, Hh - 3)]); } out.push(B); return out; };
  for (let k = 0; k < rooms.length - 1; k++) {
    const A = rooms[k], B = rooms[k + 1], pa = A.pout || [A.cx, A.cz], pb = B.pin || [B.cx, B.cz];
    const toDome = B.type === 'dome', fromDome = A.type === 'dome', narrow = toDome ? 0.62 : fromDome ? 0.38 : k > 0 && rng() < 0.4 ? R(0.35, 0.65) : 0;
    carvePath(wind(pa, pb, k === 0 ? 0.8 : 2.6), { w: k === 0 ? 2.6 : R(2.4, 3.2), l0: A.lvOut ?? A.lv, l1: B.lv, src: k, dst: k + 1, narrow, keepL0: fromDome, keepL1: toDome });
  }
  // ---- 近道：最深部（祭壇の間）から入口近くの広間の上の岩棚へ。飛び降りると戻れる（下からは登れない＝一方通行）
  { const x1 = Math.round(r1.cx + R(-1.5, 1.5)); let zTop = Hh; for (let z = 0; z < Hh; z++) if (grid[ix(x1, z)] && tag[ix(x1, z)] === 1) { zTop = z; break; }
    const Lg = r1.lv + 4.6, S = [alt.cx + R(-1, 1), alt.cz + alt.rz * 0.6], E = [x1 + 0.5, zTop - 1.2];
    carvePath(wind(S, E, 1.6), { w: 2.2, l0: alt.lv, l1: Lg, src: rooms.length - 1, dst: -99, flatEnd: 2.5 });
    for (let x = x1 - 1; x <= x1 + 1; x++) { const i = ix(x, zTop - 1); if (!grid[i]) { grid[i] = 1; fh[i] = Lg; tag[i] = -99; } }
    for (let z = zTop - 4; z < zTop; z++) for (let x = x1 - 3; x <= x1 + 3; x++) { const i = ix(x, z); if (inb(x, z) && grid[i] && tag[i] !== 1 && Math.abs(fh[i] - Lg) < 0.6) fl[i] |= CF.LEDGE; }
    ledgeHint = [x1 + 0.5, zTop - 1]; }
  // ---- 分かれ道の小部屋（行き止まりのお宝・資源。崖の上はピックかつるで）
  const alcoves = []; const nAl = Math.min(4, 1 + Math.floor(d / 2) + (theme === 'crystal' ? 1 : 0));
  const srcRooms = rooms.filter(r => r.type !== 'entry' && r.type !== 'altar' && r !== r1 && r.type !== 'dome');
  for (let tries = 0; tries < 60 && alcoves.length < nAl && srcRooms.length; tries++) {
    const r = srcRooms[Math.floor(rng() * srcRooms.length)], toMid = r.row === 's' ? -1 : 1, sgn = rng() < 0.7 ? toMid : -toMid, ang = Math.PI / 2 * sgn + R(-0.5, 0.5);
    const rr = R(2.4, 3.2), dist = (Math.abs(Math.sin(ang)) * r.rz + Math.abs(Math.cos(ang)) * r.rx) + R(4, 6.5) + rr, acx = r.cx + Math.cos(ang) * dist, acz = r.cz + Math.sin(ang) * dist;
    let ok = acx - rr > 2 && acx + rr < W - 3 && acz - rr > 2 && acz + rr < Hh - 3;
    for (let z = Math.floor(acz - rr - 2); ok && z <= Math.ceil(acz + rr + 2); z++) for (let x = Math.floor(acx - rr - 2); x <= Math.ceil(acx + rr + 2); x++) if (!inb(x, z) || grid[ix(x, z)]) { ok = false; break; }
    // 通路が他の部屋・通路を横切らないか
    for (let t = 0.15; ok && t < 0.9; t += 0.05) { const px = r.cx + (acx - r.cx) * t, pz = r.cz + (acz - r.cz) * t, x = Math.floor(px), z = Math.floor(pz); if (!inb(x, z)) { ok = false; break; } const i = ix(x, z); if (grid[i] && tag[i] !== ri(r)) ok = false; }
    if (!ok) continue;
    const kind = rng() < 0.45 ? 'high' : rng() < 0.5 ? 'low' : 'flat', base = r.lvOut != null && r.type === 'cliff' ? r.lv : r.lv, la = kind === 'high' ? base + R(4.5, 5.4) : kind === 'low' ? base - R(2, 3.2) : base;
    const al = { type: 'alcove', cx: acx, cz: acz, rx: rr, rz: rr * R(0.85, 1.1), lv: la, ceilH: 6.5, h6: [R(0.05, 0.12), R(0.04, 0.09), 0.03, R(0, 6), R(0, 6), R(0, 6)], bump: 1, kind, row: 'a' };
    rooms.push(al); const aid = rooms.length - 1;
    for (let z = Math.floor(acz - rr - 2); z <= Math.ceil(acz + rr + 2); z++) for (let x = Math.floor(acx - rr - 2); x <= Math.ceil(acx + rr + 2); x++) { if (!inb(x, z) || norm(al, x, z) >= 1) continue; const i = ix(x, z); grid[i] = 1; fh[i] = la; tag[i] = aid; }
    al.x = Math.floor(acx - rr); al.z = Math.floor(acz - al.rz); al.w = Math.ceil(rr * 2); al.h = Math.ceil(al.rz * 2);
    const po = { w: 2.1, l0: base, l1: kind === 'high' ? base : la, src: ri(r), dst: aid, keepL1: kind === 'high' }; const S = carvePath(wind([r.cx, r.cz], [acx, acz], 1.2), po);
    if (kind === 'high') { for (let i = 0; i < N; i++) if (tag[i] === -2 - (pk - 1)) fh[i] = po.l0; const H2 = R(4.5, 5.4); for (let i = 0; i < N; i++) if (tag[i] === aid) fh[i] = po.l0 + H2; al.lv = po.l0 + H2; }
    if (kind === 'high' && rng() < 0.45) { const cand = []; for (let i = 0; i < N; i++) if (grid[i] && tag[i] <= -2 && tag[i] === -2 - (pk - 1)) { const x = i % W, z = (i / W) | 0; if ([[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dz]) => tag[ix(x + dx, z + dz)] === aid)) cand.push(i); } if (cand.length) fl[cand[0]] |= CF.VINE; }
    alcoves.push(al); spots.crates.push({ i: ix(Math.floor(acx), Math.floor(acz)), col: kind === 'high' ? (d >= 3 ? 0xffe040 : 0xc060ff) : d >= 4 ? 0xc060ff : 0x40a0ff, why: 'alcove' });
    void S;
  }
  // ---- 壁の中のセルの高さ（念のため：となりの床の高さ）
  for (let z = 0; z < Hh; z++) for (let x = 0; x < W; x++) { const i = ix(x, z); if (grid[i]) continue; let m = -1e9; for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) { const xx = x + dx, zz = z + dz; if (xx < 0 || zz < 0 || xx >= W || zz >= Hh) continue; const j = ix(xx, zz); if (grid[j] && fh[j] > m) m = fh[j]; } fh[i] = m > -1e8 ? m : 0; }
  // ---- 天井の高さ（部屋ごと＋通路。なめらかにして、床から最低3.4m）
  const fmax3 = new Float32Array(N);
  for (let z = 0; z < Hh; z++) for (let x = 0; x < W; x++) { const i = ix(x, z); let m = fh[i]; for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) { const xx = x + dx, zz = z + dz; if (xx < 0 || zz < 0 || xx >= W || zz >= Hh) continue; const j = ix(xx, zz); if (grid[j] && fh[j] > m) m = fh[j]; } fmax3[i] = m; }
  const rmax = rooms.map(() => -1e9); for (let i = 0; i < N; i++) if (grid[i] && tag[i] >= 0) rmax[tag[i]] = Math.max(rmax[tag[i]], fh[i]);
  for (let i = 0; i < N; i++) { if (!grid[i]) { ceil[i] = fh[i] + 4; continue; } const t = tag[i]; ceil[i] = t >= 0 ? rmax[t] + rooms[t].ceilH : fh[i] + (grid[i] === 2 ? 3.7 : 4.7); }
  { const tmp = new Float32Array(N); for (let it = 0; it < 4; it++) { tmp.set(ceil); for (let z = 1; z < Hh - 1; z++) for (let x = 1; x < W - 1; x++) { const i = ix(x, z); if (!grid[i]) continue; let s = 0, n = 0; for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const j = ix(x + dx, z + dz); if (grid[j]) { s += tmp[j]; n++; } } if (n) ceil[i] = tmp[i] * 0.5 + s / n * 0.5; } } }
  for (let i = 0; i < N; i++) ceil[i] = Math.max(ceil[i], fmax3[i] + 3.4);
  // ---- 生き物・資源の場所
  const dist = distField(grid, W, Hh);
  rooms.forEach((r, k) => { if (r.type === 'entry') return; const cells = cellsOf(k); if (!cells.length) return;
    const land = cells.filter(i => !(fl[i] & (CF.WATER | CF.LAVA | CF.PIT)) && dist[i] >= 1.4), deep = cells.filter(i => (fl[i] & CF.WATER) && wl[i] - fh[i] > 2.3);
    const nL = r.type === 'dome' ? 5 : r.type === 'alcove' ? 1 : r === r1 ? 1 : 3; for (let q = 0; q < nL && land.length; q++) spots.spawn.push({ i: land[Math.floor(rng() * land.length)], k: 'land', room: k, deep: k / rooms.length });
    if (deep.length) for (let q = 0; q < 2; q++) spots.spawn.push({ i: deep[Math.floor(rng() * deep.length)], k: 'water', room: k, deep: k / rooms.length });
    const wallish = cells.filter(i => !(fl[i] & (CF.WATER | CF.LAVA | CF.PIT | CF.BRIDGE)) && dist[i] < 1.6);
    const nN2 = r.type === 'alcove' ? 3 : r.type === 'dome' ? 4 : r.type === 'altar' ? 2 : 2; for (let q = 0; q < nN2 && wallish.length; q++) spots.nodes.push({ i: wallish.splice(Math.floor(rng() * wallish.length), 1)[0], room: k });
  });
  const startCell = [6, zS];
  // ---- 入ったら出られない所（小さなくぼみなど）をなくす：戻れる所に面した段差につるを付ける
  { const tmp = { W, Hh, grid, fh, fl, wl, startCell }; for (let it = 0; it < 4; it++) { const rc = caveReach(tmp); if (!rc.trap) break; let add = 0;
    for (let i = 0; i < N; i++) { if (!rc.fwd[i] || rc.back[i] || !grid[i]) continue; const x = i % W, z = (i / W) | 0; for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const j = ix(x + dx, z + dz); if (rc.back[j] && fh[j] > fh[i] + STEP) { fl[i] |= CF.VINE; add++; break; } } }
    if (!add) break; } }
  return { theme, W, Hh, C: 3, grid, fh, fl, wl, tag, ceil, fmax3, rooms, spots, altarP, ledgeHint, startCell, exitCell: [4, zS], dist };
}

// 壁からの距離（セル単位）
export function distField(grid, W, H) {
  const open = (x, z) => x >= 0 && z >= 0 && x < W && z < H && grid[z * W + x];
  const dist = new Float32Array(W * H).fill(0), q = [];
  for (let z = 0; z < H; z++) for (let x = 0; x < W; x++) { if (!grid[z * W + x]) continue; let edge = false; for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (!open(x + dx, z + dz)) edge = true; if (edge) { dist[z * W + x] = 0.5; q.push(z * W + x); } else dist[z * W + x] = 1e9; }
  for (let h = 0; h < q.length; h++) { const k = q[h], x = k % W, z = (k / W) | 0; for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const nx = x + dx, nz = z + dz; if (!open(nx, nz)) continue; const nk = nz * W + nx; if (dist[nk] > dist[k] + 1) { dist[nk] = dist[k] + 1; q.push(nk); } } }
  return dist;
}

// ================= 高さ・水面・天井の問い合わせ =================
// セル i から見た床の高さ（なめらかな坂でつながったとなりのセルとだけ補間。崖ははっきり段になる）
export function blendFloor(c, i, fx, fz) {
  const W = c.W, H = c.Hh, h0 = c.fh[i], u = fx - 0.5, v = fz - 0.5, x0 = Math.floor(u), z0 = Math.floor(v), tx = u - x0, tz = v - z0; let s = 0;
  for (let dz = 0; dz < 2; dz++) for (let dx = 0; dx < 2; dx++) { const x = x0 + dx, z = z0 + dz; let h = h0;
    if (x >= 0 && z >= 0 && x < W && z < H) { const j = z * W + x; if (c.grid[j] && Math.abs(c.fh[j] - h0) <= SMOOTH) h = c.fh[j]; }
    s += h * (dx ? tx : 1 - tx) * (dz ? tz : 1 - tz); }
  return s;
}
export function caveCell(c, x, z) { const gx = Math.floor((x - c.ox) / c.C), gz = Math.floor((z - c.oz) / c.C); if (gx < 0 || gz < 0 || gx >= c.W || gz >= c.Hh) return -1; return gz * c.W + gx; }
export function caveFloor(c, x, z) { const i = caveCell(c, x, z); if (i < 0) return c.y; return c.y + blendFloor(c, i, (x - c.ox) / c.C, (z - c.oz) / c.C); }
export function caveWater(c, x, z) { const i = caveCell(c, x, z); if (i < 0 || !c.grid[i] || !(c.fl[i] & CF.WATER)) return -1e9; return c.y + c.wl[i]; }
export function caveCeil(c, x, z) { const fx = (x - c.ox) / c.C - 0.5, fz = (z - c.oz) / c.C - 0.5, x0 = Math.floor(fx), z0 = Math.floor(fz), tx = fx - x0, tz = fz - z0; let s = 0;
  for (let dz = 0; dz < 2; dz++) for (let dx = 0; dx < 2; dx++) { const x = clamp(x0 + dx, 0, c.W - 1), z = clamp(z0 + dz, 0, c.Hh - 1); s += c.ceil[z * c.W + x] * (dx ? tx : 1 - tx) * (dz ? tz : 1 - tz); }
  return c.y + s; }
// 歩いて行き来できるか（テスト用）：入口から行ける所・入口へ戻れる所
export function caveReach(c) {
  const W = c.W, H = c.Hh, s0 = c.startCell[1] * W + c.startCell[0], fwd = new Uint8Array(W * H), back = new Uint8Array(W * H);
  const ok = (i) => c.grid[i] && !(c.fl[i] & CF.LAVA);
  const run = (arr, rev) => { const q = [s0]; arr[s0] = 1; for (let h = 0; h < q.length; h++) { const i = q[h], x = i % W, z = (i / W) | 0; for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const xx = x + dx, zz = z + dz; if (xx < 0 || zz < 0 || xx >= W || zz >= H) continue; const j = zz * W + xx; if (arr[j] || !ok(j)) continue;
    const a = rev ? j : i, b = rev ? i : j, climb = c.fl[a] & CF.VINE || ((c.fl[a] & CF.WATER) && c.fh[b] <= c.wl[a] - 1.45 + STEP); if (c.fh[b] > c.fh[a] + STEP && !climb) continue; arr[j] = 1; q.push(j); } } };
  run(fwd, false); run(back, true); let reach = 0, trap = 0, open = 0; const traps = [];
  for (let i = 0; i < W * H; i++) { if (!ok(i)) continue; open++; if (fwd[i]) reach++; if (fwd[i] && !back[i]) { trap++; if (traps.length < 20) traps.push([i % W, (i / W) | 0, +c.fh[i].toFixed(1), c.fl[i]]); } }
  return { open, reach, trap, traps, fwd, back };
}

// ================= 見た目 =================
const PAL = {
  moss: { wall: 0x5a554e, moss: 0x4c5a36, glow: [0x2fb0ff, 0x45d0ff, 0x30e0d0], mush: [0x2ad8ff, 0x30ffb0, 0xb070ff], vein: 0x40d8ff, water: [0.06, 0.16, 0.18], fog: [0.015, 0.016, 0.02] },
  swamp: { wall: 0x4e5646, moss: 0x58702e, glow: [0x7aff40, 0x30ffb0], mush: [0x9aff30, 0x50ff90, 0xd0ff40], vein: 0x80ff40, water: [0.12, 0.16, 0.05], fog: [0.03, 0.05, 0.02] },
  crystal: { wall: 0x66707e, moss: 0x3e5a5a, glow: [0x2fb0ff, 0x45d0ff, 0x5a7cff, 0x30e0d0, 0xc070ff], mush: [0x2ad8ff, 0x7a9aff], vein: 0x50c8ff, water: [0.05, 0.3, 0.38], fog: [0.01, 0.025, 0.04] },
  ice: { wall: 0x9fb8c8, moss: 0xc8dce8, glow: [0x9ae8ff, 0x7fd8ff], mush: [0xbff4ff, 0x7fd8ff], vein: 0x9af0ff, water: [0.16, 0.3, 0.4], fog: [0.04, 0.05, 0.065] },
  magma: { wall: 0x52302a, moss: 0x2a2220, glow: [0xff6a20, 0xff9a30], mush: [0xff8a20, 0xffb040], vein: 0xff5a10, water: [0.2, 0.08, 0.04], fog: [0.12, 0.03, 0.01] },
};
export function cavePalette(c) { const p = { ...PAL[c.theme] || PAL.moss }; if (c.id === 7) p.wall = 0x6a6050; if (c.id === 6) p.wall = 0x4e5646; if (c.ent && c.ent.abyss) { p.wall = 0x3e2c3a; p.glow = [0xb060ff, 0xff6a20, 0xc070ff]; p.vein = 0xb060ff; p.mush = [0xb070ff, 0xff8a20]; } return p; }

// 洞窟のメッシュを作る（H = { det, dripstone, glowMush }）。床・天井・岩壁・崖の段差・水面・溶岩・毒ガス・装飾・光源
// v12.5.1：少しずつ作れるようにジェネレーターにした（入口に近づいた時から数フレームに分けて作り、入った瞬間に固まらない）
export function buildCaveGeo(c, H) { const it = buildCaveGeoGen(c, H); let r; while (!(r = it.next()).done); return r.value; }
export function* buildCaveGeoGen(c, H) { let YC = 0;
  const det = H.det || 1, C = c.C, W = c.W, Hh = c.Hh, rng = mulberry32(c.id * 31 + 7), sd = c.id * 17.3, pal = cavePalette(c), wc = hexToRgb(pal.wall), th = c.theme;
  const open = (x, z) => x >= 0 && z >= 0 && x < W && z < Hh && c.grid[z * W + x], ix = (x, z) => z * W + x, fl = c.fl;
  const dist = c.dist || distField(c.grid, W, Hh);
  const dAt = (px, pz) => { const fx = (px - c.ox) / C - 0.5, fz = (pz - c.oz) / C - 0.5, x0 = Math.floor(fx), z0 = Math.floor(fz); let s2 = 0, w2 = 0; for (let dz = 0; dz < 2; dz++) for (let dx = 0; dx < 2; dx++) { const x = x0 + dx, z = z0 + dz; const v = open(x, z) ? dist[z * W + x] : 0; const w = (dx ? fx - x0 : 1 - fx + x0) * (dz ? fz - z0 : 1 - fz + z0); s2 += v * w; w2 += w; } return w2 ? s2 / w2 : 0; };
  const bil = (arr, px, pz) => { const fx = (px - c.ox) / C - 0.5, fz = (pz - c.oz) / C - 0.5, x0 = Math.floor(fx), z0 = Math.floor(fz), tx = fx - x0, tz = fz - z0; let s = 0; for (let dz = 0; dz < 2; dz++) for (let dx = 0; dx < 2; dx++) { const x = clamp(x0 + dx, 0, W - 1), z = clamp(z0 + dz, 0, Hh - 1); s += arr[z * W + x] * (dx ? tx : 1 - tx) * (dz ? tz : 1 - tz); } return s; };
  const sm01 = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const fLoc = (i, px, pz) => c.y + blendFloor(c, i, (px - c.ox) / C, (pz - c.oz) / C) + (noise3(px * 0.7 + sd, pz * 0.7, 1) - 0.5) * 0.12;
  const CH = new Map(), ceilH = (px, pz) => { const key = Math.round(px * 8) * 100003 + Math.round(pz * 8); let v = CH.get(key); if (v === undefined) { v = ceilH0(px, pz); CH.set(key, v); } return v; };
  const ceilH0 = (px, pz) => { const lo = c.y + bil(c.fmax3, px, pz) + 3.0, hi = c.y + bil(c.ceil, px, pz), k = 0.3 + 0.7 * sm01(0, 4.5, dAt(px, pz)), amp = Math.min(1, (hi - lo) / 8);
    return Math.max(lo - 0.2, lo + (hi - lo) * k + ((noise3(px * 0.18 + sd, pz * 0.18, 3) - 0.5) * 2.6 + (noise3(px * 0.6, pz * 0.6 + sd, 7) - 0.5) * 0.7) * (0.5 + amp * 0.7)); };
  const wetM = (w) => M(MAT.WET, w);
  const g = new Geo(), flr = new Geo(), bk = new Geo(), wat = new Geo(), lav = new Geo(), gas = new Geo(), mist = new Geo(); c.lights = []; const ST = c.stats = {}, mark = (k) => { ST[k] = g.i.length - (ST._last || 0); ST._last = g.i.length; };
  // --- 床と天井（1.5m の格子。床はセルごとの高さ、天井はアーチ状）
  const S2 = C / 2, floorCol = [wc[0] * 0.72, wc[1] * 0.68, wc[2] * 0.64], ceilCol = [wc[0] * 0.6, wc[1] * 0.58, wc[2] * 0.58, wetM(0.45)];
  const tint = (i) => { const f = fl[i]; if (f & CF.LAVA) return [[0.09, 0.06, 0.05], M(MAT.STONE, 0.6)]; if (f & CF.WATER) return [floorCol.map(v => v * 0.55), wetM(0.9)]; if (f & CF.GAS) return [[floorCol[0] * 0.8, floorCol[1] * 1.05, floorCol[2] * 0.55], wetM(0.7)]; if (f & CF.COLD || th === 'ice') return [[Math.min(1, floorCol[0] * 1.25 + 0.12), Math.min(1, floorCol[1] * 1.25 + 0.14), Math.min(1, floorCol[2] * 1.2 + 0.18)], wetM(0.85)]; if (th === 'magma') return [[0.16, 0.12, 0.11], M(MAT.STONE, 0.4)]; return [floorCol, wetM(0.55)]; };
  for (let z = 0; z < Hh; z++) for (let x = 0; x < W; x++) { if (++YC % 40 === 0) yield 0;
    if (!open(x, z)) continue; const i = ix(x, z), [col0, mm] = tint(i);
    const V = []; for (let dj = 0; dj <= 2; dj++) for (let di = 0; di <= 2; di++) { const px = c.ox + (x + di / 2) * C, pz = c.oz + (z + dj / 2) * C; V.push([px, fLoc(i, px, pz), pz]); }
    const s0 = flr.vcount;
    for (const P of V) { const e = 0.45, hx = fLoc(i, P[0] + e, P[2]) - fLoc(i, P[0] - e, P[2]), hz = fLoc(i, P[0], P[2] + e) - fLoc(i, P[0], P[2] - e), l = Math.hypot(hx, 2 * e, hz), sh = 0.82 + 0.34 * noise3(P[0] * 0.5, P[1] * 0.5, P[2] * 0.5);
      const mossK = (th === 'moss' || th === 'swamp' || th === 'crystal') && dist[i] < 1.6 ? Math.max(0, noise3(P[0] * 0.25, 3, P[2] * 0.25) - 0.45) * 2.2 : 0, mc = hexToRgb(pal.moss);
      const wetK = mm > 15 && mm < 16 && dist[i] > 1 ? clamp((noise3(P[0] * 0.33 + 4, 9, P[2] * 0.33) - 0.62) * 6, 0, 1) : 0, dk = 1 - wetK * 0.45; // 水たまり（床の色とつやで）
      flr._push(P[0], P[1], P[2], -hx / l, 2 * e / l, -hz / l, [(col0[0] * (1 - mossK) + mc[0] * 0.7 * mossK) * sh * dk, (col0[1] * (1 - mossK) + mc[1] * 0.7 * mossK) * sh * dk, (col0[2] * (1 - mossK) + mc[2] * 0.7 * mossK) * sh * dk, wetK > 0 ? wetM(0.55 + wetK * 0.43) : mm], 0, null); }
    for (let dj = 0; dj < 2; dj++) for (let di = 0; di < 2; di++) { const A = s0 + dj * 3 + di; flr.i.push(A, A + 4, A + 1, A, A + 3, A + 4); }
    for (let dj = 0; dj < 2; dj++) for (let di = 0; di < 2; di++) { const q0 = g.vcount; for (const [a, b] of [[0, 0], [1, 0], [1, 1], [0, 1]]) { const px = c.ox + (x + (di + a) / 2) * C, pz = c.oz + (z + (dj + b) / 2) * C, y = ceilH(px, pz), sh = 0.82 + 0.34 * noise3(px * 0.5, y * 0.5, pz * 0.5); g._push(px, y, pz, 0, -1, 0, [ceilCol[0] * sh, ceilCol[1] * sh, ceilCol[2] * sh, ceilCol[3]], 0, null); } g.i.push(q0, q0 + 1, q0 + 2, q0, q0 + 2, q0 + 3); }
    // 水面・溶岩の面・毒ガスの層
    let wl0 = fl[i] & CF.WATER ? c.wl[i] : NaN; if (isNaN(wl0)) for (let dz = -1; dz <= 1 && isNaN(wl0); dz++) for (let dx = -1; dx <= 1; dx++) { if (!open(x + dx, z + dz)) continue; const j = ix(x + dx, z + dz); if (fl[j] & CF.WATER && c.fh[i] > c.wl[j] + 0.15 && c.fh[i] < c.wl[j] + 1.5) { wl0 = c.wl[j]; break; } } // 岸のセルにも水面を広げて、岸の線を床の形に合わせる
    if (!isNaN(wl0)) { const y = c.y + wl0, q0 = wat.vcount, wcl = pal.water; for (const [a, b] of [[0, 0], [1, 0], [1, 1], [0, 1]]) { const px = c.ox + (x + a) * C, pz = c.oz + (z + b) * C, n = noise3(px * 0.3, 1, pz * 0.3); wat._push(px, y, pz, 0, 1, 0, [wcl[0] * (0.8 + n * 0.4), wcl[1] * (0.8 + n * 0.4), wcl[2] * (0.8 + n * 0.4), th === 'crystal' ? 0.25 : 0], 0, null); } wat.i.push(q0, q0 + 2, q0 + 1, q0, q0 + 3, q0 + 2); }
    let lv0 = fl[i] & CF.LAVA ? c.wl[i] : NaN; if (isNaN(lv0)) for (let dz = -1; dz <= 1 && isNaN(lv0); dz++) for (let dx = -1; dx <= 1; dx++) { if (!open(x + dx, z + dz)) continue; const j = ix(x + dx, z + dz); if (fl[j] & CF.LAVA && c.fh[i] > c.wl[j] + 0.15 && c.fh[i] < c.wl[j] + 1.5) { lv0 = c.wl[j]; break; } }
    if (!isNaN(lv0)) { const y = c.y + lv0; // 溶岩：1.5mの格子。冷えて黒くなった皮（光らない）と、その割れ目から見える赤〜橙の溶岩
      for (let dj = 0; dj < 2; dj++) for (let di = 0; di < 2; di++) { const q0 = lav.vcount; for (const [a, b] of [[0, 0], [1, 0], [1, 1], [0, 1]]) { const px = c.ox + (x + (di + a) / 2) * C, pz = c.oz + (z + (dj + b) / 2) * C, n = noise3(px * 0.32, 2, pz * 0.32), cr = noise3(px * 0.8 + 5, 7, pz * 0.8), crust = clamp((cr - 0.5) * 4, 0, 1) * 0.85;
          const m = [0.95, 0.22 + n * 0.3, 0.03 + n * 0.05], k = [0.1, 0.05, 0.035]; lav._push(px, y + (n - 0.5) * 0.08 + crust * 0.05, pz, 0, 1, 0, [m[0] * (1 - crust) + k[0] * crust, m[1] * (1 - crust) + k[1] * crust, m[2] * (1 - crust) + k[2] * crust, crust > 0.6 ? M(MAT.STONE, 0.5) : 0.6 + n * 0.3], 0, null); }
        lav.i.push(q0, q0 + 2, q0 + 1, q0, q0 + 3, q0 + 2); }
      if (fl[i] & CF.LAVA && rng() < 0.12) c.lights.push({ x: c.ox + (x + 0.5) * C, y: c.y + c.wl[i] + 1.2, z: c.oz + (z + 0.5) * C, r: 14, c: [1.4, 0.45, 0.1] }); }
    if (fl[i] & CF.GAS && rng() < 0.45) for (let L = 0; L < 2; L++) { // 毒ガス：やわらかい緑のもや（中心が濃く、ふちは消える円盤を重ねる）
      const gx = c.ox + (x + 0.2 + rng() * 0.6) * C, gz = c.oz + (z + 0.2 + rng() * 0.6) * C, gy = c.y + c.fh[i] + 0.45 + L * (0.7 + rng() * 0.6), rr = 2.6 + rng() * 2.2, s0 = gas.vcount, nn = 14, br = 0.28 + rng() * 0.12;
      gas._push(gx, gy, gz, 0, 1, 0, [0.45 * br, 0.75 * br, 0.16 * br, 0], 0, null); for (let q = 0; q <= nn; q++) { const t = q / nn * TAU; gas._push(gx + Math.cos(t) * rr, gy - 0.25 + Math.sin(t * 3) * 0.12, gz + Math.sin(t) * rr * 0.85, 0, 1, 0, [0, 0, 0, 0], 0, null); }
      for (let q = 0; q < nn; q++) gas.i.push(s0, s0 + 1 + q, s0 + 2 + q, s0, s0 + 2 + q, s0 + 1 + q); }
  }
  mark('ceil');
  // --- 岩壁：開いたセルと岩の境目ごとに、凹凸のある縦の格子（地層・亀裂・上へ行くほど内側へ倒れて天井とつながる）
  const wd = (px, py, pz) => { const a = noise3(px * 0.35 + sd, py * 0.35, pz * 0.35), b = noise3(px * 1.1, py * 1.1 + sd, pz * 1.1), st = Math.sin(py * 2.4 + a * 4) * 0.5 + 0.5;
    const crack = Math.max(0, 1 - Math.abs(noise3(px * 0.5 + 3, py * 0.22, pz * 0.5 + sd) - 0.5) / 0.025); return 0.15 + a * 0.55 + b * 0.18 + st * 0.12 - crack * 0.3; };
  const wallCol = (px, py, pz) => { const a = noise3(px * 0.4 + 9, py * 0.9, pz * 0.4), band = Math.sin(py * 2.4 + noise3(px * 0.35 + sd, py * 0.35, pz * 0.35) * 4) * 0.5 + 0.5; const k = (0.75 + 0.35 * a) * (0.86 + 0.2 * band); return [wc[0] * k, wc[1] * k, wc[2] * k * 0.98, wetM(0.35 + 0.3 * noise3(px * 2, py * 0.3, pz * 2))]; };
  const nU = Math.max(3, Math.round(4 * det)), veinC = hexToRgb(pal.vein), veinP = { crystal: 0.3, magma: 0.28, ice: 0.22, swamp: 0.14, moss: 0.12 }[th] || 0.12;
  const r0 = c.rooms[0], exitZ = c.exitPos.z;
  const mossBase = (px, y, pz, nx, nz) => { // 壁の根元：苔・シダ・小さなキノコ・崩れた石
    if (th === 'magma') { if (rng() < 0.35) { g.mat = M(MAT.STONE, 0.95); const s = 0.15 + rng() * 0.35; g.box(s * 0.6, s * 2.2, s * 0.5, [0.05, 0.045, 0.06], { x: px + nx * 0.3, y: y + s * 0.8, z: pz + nz * 0.3, ry: rng() * 3, rz: (rng() - 0.5) * 0.6, rx: (rng() - 0.5) * 0.5 }); g.mat = 0; } return; } // 黒曜石の破片
    if (th === 'ice') { if (rng() < 0.4) { g.mat = wetM(0.95); const rr = 0.5 + rng() * 0.6; g.ellipsoid(rr, rr * 0.5, rr * 0.85, [0.88, 0.93, 0.98], { x: px + nx * 0.5, y: y - rr * 0.2, z: pz + nz * 0.5, ry: rng() * 6 }, 0, 8, 5); g.mat = 0; } return; } // 雪だまり
    const mc = hexToRgb(pal.moss);
    if (rng() < 0.4) { g.mat = wetM(0.3); const rr = 0.3 + rng() * 0.35; g.ellipsoid(rr, rr * 0.7, rr * 0.9, mc.map(v => v * (0.8 + rng() * 0.3)), { x: px + nx * 0.45, y: y - rr * 0.25, z: pz + nz * 0.45, ry: rng() * 6 }, 0, 9, 5, 0, null, 0.3, 0.3); g.mat = 0; } // 苔のかたまり（平たい円盤は床とチラつくので、こんもりした形に）
    if (rng() < 0.35) { g.fol = 1; const n = 4 + Math.floor(rng() * 4), fx = px + nx * 0.55, fz = pz + nz * 0.55; for (let q = 0; q < n; q++) { const a = q / n * TAU + rng() * 0.3; g.blade(0.16 + rng() * 0.1, 0.45 + rng() * 0.45, th === 'swamp' ? 0x4c6a24 : 0x3e6a3a, { x: fx + Math.cos(a) * 0.08, y: y + 0.03, z: fz + Math.sin(a) * 0.08, ry: -a + Math.PI / 2, rx: 0.8 + rng() * 0.4 }, 0, 0.45); } g.fol = 0; }
    if (rng() < 0.22) { const n = 2 + Math.floor(rng() * 4); for (let q = 0; q < n; q++) { const ox = px + nx * 0.4 + (rng() - 0.5) * 0.8, oz = pz + nz * 0.4 + (rng() - 0.5) * 0.8, h = 0.06 + rng() * 0.14; g.mat = M(MAT.SKIN, 0.3); g.cyl(0.012 + h * 0.08, 0.01, h, [0.82, 0.78, 0.7], { x: ox, y, z: oz }, 0, 5); g.ellipsoid(0.03 + h * 0.3, 0.02 + h * 0.12, 0.03 + h * 0.3, th === 'swamp' ? [0.55, 0.45, 0.25] : [0.62, 0.42, 0.3], { x: ox, y: y + h, z: oz }, 0, 7, 3); g.mat = 0; } }
    if (rng() < 0.4) { g.mat = M(MAT.STONE, 0.6); const s = 0.12 + rng() * 0.3; g.box(s * 1.4, s * 0.7, s, [wc[0] * 0.7, wc[1] * 0.68, wc[2] * 0.66], { x: px + nx * (0.5 + rng() * 0.6), y: y + s * 0.3, z: pz + nz * (0.5 + rng() * 0.6), ry: rng() * 6, rx: (rng() - 0.5) * 0.4 }); g.mat = 0; } // 崩れた石
  };
  const vein = (PT, nUq, nVq, nrm) => { // 光る鉱脈：壁の面にそって上へのびる細い筋
    const iu0 = 1 + Math.floor(rng() * (nUq - 1)); let iu = iu0; const pts = [], rad = []; const j0 = 1 + Math.floor(rng() * Math.max(1, nVq - 5)), j1 = Math.min(nVq - 1, j0 + 3 + Math.floor(rng() * 4));
    for (let jv = j0; jv <= j1; jv++) { const P = PT[jv * (nUq + 1) + iu]; pts.push([P[0] + nrm[0] * 0.06, P[1], P[2] + nrm[2] * 0.06]); rad.push(0.03 + rng() * 0.025); if (rng() < 0.5) iu = clamp(iu + (rng() < 0.5 ? -1 : 1), 0, nUq); }
    if (pts.length < 2) return; g.mat = 0.85; g.tube(pts, rad, veinC.map(v => Math.min(1, v * 0.9 + 0.1)), null, 0, 4, null, false); g.mat = 0;
    if (rng() < 0.3) { const m = pts[Math.floor(pts.length / 2)]; c.lights.push({ x: m[0] + nrm[0] * 0.8, y: m[1], z: m[2] + nrm[2] * 0.8, r: 7, c: veinC.map(v => v * 0.5) }); } };
  for (let z = 0; z < Hh; z++) for (let x = 0; x < W; x++) { if (++YC % 40 === 0) yield 0;
    if (!open(x, z)) continue; const i = ix(x, z), cxw = c.ox + (x + 0.5) * C, czw = c.oz + (z + 0.5) * C;
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      if (open(x + dx, z + dz)) continue;
      const atDoor = dx === -1 && x === r0.x && Math.abs(czw - exitZ) < 4.6; // 入口の開口部は岩でふさがない
      const ex = cxw + dx * C * 0.5, ez = czw + dz * C * 0.5, tx = -dz, tz = dx;
      const bots = [], tops = []; for (let iu = 0; iu <= nU; iu++) { const u = (iu / nU - 0.5) * C, px = ex + tx * u, pz = ez + tz * u; bots.push(fLoc(i, px - dx * 0.05, pz - dz * 0.05) - 0.35); tops.push(ceilH(px - dx * 0.4, pz - dz * 0.4) + 0.3); }
      const hMax = Math.max(...tops.map((t, k) => t - bots[k])), yc = (Math.min(...bots) + Math.max(...tops)) / 2;
      bk.box(dx ? 1.2 : C - 0.04, hMax * 1.3 + 3, dz ? 1.2 : C - 0.04, [wc[0] * 0.3, wc[1] * 0.3, wc[2] * 0.3], { x: cxw + dx * (C * 0.5 + 0.75), y: yc, z: czw + dz * (C * 0.5 + 0.75) }); // v12.5.1：となりのセルへはみ出さない（角で岩肌と重なってチラつくのを防ぐ）
      if (atDoor) continue;
      const nV = clamp(Math.round(hMax / 1.45 * det), 5, 14), s0 = g.vcount, PT = [], WD = [];
      for (let jv = 0; jv <= nV; jv++) for (let iu = 0; iu <= nU; iu++) {
        const u = (iu / nU - 0.5) * C, px0 = ex + tx * u, pz0 = ez + tz * u, y = bots[iu] + (tops[iu] - bots[iu]) * jv / nV;
        const lean = Math.pow(jv / nV, 2.2) * 1.1, w0 = wd(px0, y, pz0); WD.push(w0); const dd = Math.min(w0 + lean, 1.4) * (jv === 0 ? 0.4 : 1);
        PT.push([px0 - dx * dd, y, pz0 - dz * dd]); }
      const id = (jv, iu) => jv * (nU + 1) + iu;
      for (let jv = 0; jv <= nV; jv++) for (let iu = 0; iu <= nU; iu++) {
        const P = PT[id(jv, iu)], a = PT[id(Math.min(nV, jv + 1), iu)], b = PT[id(Math.max(0, jv - 1), iu)], l = PT[id(jv, Math.min(nU, iu + 1))], r = PT[id(jv, Math.max(0, iu - 1))];
        const ux = a[0] - b[0], uy = a[1] - b[1], uz = a[2] - b[2], vx = l[0] - r[0], vy = l[1] - r[1], vz = l[2] - r[2];
        let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const ln = Math.hypot(nx, ny, nz) || 1; nx /= ln; ny /= ln; nz /= ln; if (nx * -dx + nz * -dz < 0) { nx = -nx; ny = -ny; nz = -nz; }
        const col = wallCol(P[0], P[1], P[2]); if (WD[id(jv, iu)] < 0.04) { col[0] *= 0.5; col[1] *= 0.5; col[2] *= 0.5; }
        if (th === 'ice') { col[0] = col[0] * 0.8 + 0.18; col[1] = col[1] * 0.85 + 0.15; col[2] = Math.min(1, col[2] * 0.9 + 0.14); }
        g._push(P[0], P[1], P[2], nx, ny, nz, col, 0, null); }
      for (let jv = 0; jv < nV; jv++) for (let iu = 0; iu < nU; iu++) { const A = s0 + id(jv, iu), Bq = s0 + id(jv, iu + 1), Cq = s0 + id(jv + 1, iu), D = s0 + id(jv + 1, iu + 1); g.i.push(A, Bq, Cq, Bq, D, Cq); }
      if (rng() < veinP) vein(PT, nU, nV, [-dx, 0, -dz]);
      if (rng() < 0.4) { const u = (rng() - 0.5) * C, sz = 0.5 + rng() * 1.1; g.mat = wetM(0.4); g.ellipsoid(sz * (1 + rng() * 0.6), sz * (0.6 + rng() * 0.5), sz * (0.9 + rng() * 0.5), [wc[0] * 0.8, wc[1] * 0.78, wc[2] * 0.76], { x: ex + tx * u - dx * sz * 0.4, y: fLoc(i, ex + tx * u - dx * 0.6, ez + tz * u - dz * 0.6) + sz * 0.15, z: ez + tz * u - dz * sz * 0.4, ry: rng() * 6, rz: (rng() - 0.5) * 0.4 }, 0, 8, 6, 0, null, 0.28, 0.25); g.mat = 0; }
      if (!(fl[i] & (CF.WATER | CF.LAVA))) { const u = (rng() - 0.5) * C * 0.8, px = ex + tx * u - dx * 0.5, pz = ez + tz * u - dz * 0.5; mossBase(px, fLoc(i, px, pz), pz, -dx, -dz); }
    }
  }
  mark('walls');
  // --- 段差・崖の面：高さの違う開いたセルの境目（低い方へ向いた岩肌。つるのあるセルはツタが垂れる）
  for (let z = 0; z < Hh; z++) for (let x = 0; x < W; x++) { if (++YC % 40 === 0) yield 0;
    if (!open(x, z)) continue; const i = ix(x, z);
    for (const [dx, dz] of [[1, 0], [0, 1]]) { if (!open(x + dx, z + dz)) continue; const j = ix(x + dx, z + dz);
      const ex = c.ox + (x + 0.5 + dx * 0.5) * C, ez = c.oz + (z + 0.5 + dz * 0.5) * C, tx = -dz, tz = dx, A = [], B = []; let dMax = 0;
      for (let iu = 0; iu <= nU; iu++) { const u = (iu / nU - 0.5) * C, px = ex + tx * u, pz = ez + tz * u, hi = fLoc(i, px, pz), hj = fLoc(j, px, pz); A.push(hi); B.push(hj); dMax = Math.max(dMax, Math.abs(hi - hj)); }
      if (dMax < 0.04) continue; const lowI = A.reduce((s, v, k) => s + v - B[k], 0) < 0, lo = lowI ? i : j, sx = lowI ? dx : -dx, sz = lowI ? dz : -dz; // (sx,sz)：低い側から高い側への向き
      const nV = clamp(Math.round(dMax / 0.9 * det), 1, 14), s0 = g.vcount, PT = [];
      if ((fl[i] | fl[j]) & CF.BRIDGE && dMax > 3) { g.mat = wetM(0.5); for (let k = 0; k < 2; k++) { const u = (rng() - 0.5) * C * 0.8, sz2 = 0.35 + rng() * 0.5, top = Math.max(...A, ...B); g.ellipsoid(sz2 * 1.4, sz2 * 0.7, sz2, [wc[0] * 0.8, wc[1] * 0.78, wc[2] * 0.76], { x: ex + tx * u, y: top + sz2 * 0.1, z: ez + tz * u, ry: rng() * 6 }, 0, 8, 5, 0, null, 0.3, 0.25); } g.mat = 0; } // 橋のふちの岩
      for (let jv = 0; jv <= nV; jv++) for (let iu = 0; iu <= nU; iu++) { const u = (iu / nU - 0.5) * C, px0 = ex + tx * u, pz0 = ez + tz * u, yl = Math.min(A[iu], B[iu]) - 0.15, yh = Math.max(A[iu], B[iu]) + 0.02, y = yl + (yh - yl) * jv / nV;
        const tv = jv / nV, ins = jv === 0 || jv === nV || dMax < 0.6 ? 0 : clamp(wd(px0, y, pz0) * (dMax > 3 ? 0.95 : 0.5) + (dMax > 3 ? (1 - tv) * 0.35 : 0), 0, dMax > 3 ? 1.1 : 0.5); PT.push([px0 + sx * ins, y, pz0 + sz * ins]); }
      const id = (jv, iu) => jv * (nU + 1) + iu;
      for (let jv = 0; jv <= nV; jv++) for (let iu = 0; iu <= nU; iu++) { const P = PT[id(jv, iu)], col = wallCol(P[0], P[1], P[2]); if (th === 'ice') { col[0] = col[0] * 0.8 + 0.18; col[1] = col[1] * 0.85 + 0.15; col[2] = Math.min(1, col[2] * 0.9 + 0.14); } g._push(P[0], P[1], P[2], -sx, 0.15, -sz, col, 0, null); }
      for (let jv = 0; jv < nV; jv++) for (let iu = 0; iu < nU; iu++) { const a = s0 + id(jv, iu), b = s0 + id(jv, iu + 1), cc = s0 + id(jv + 1, iu), dd = s0 + id(jv + 1, iu + 1); if (sx + sz > 0) g.i.push(a, b, cc, b, dd, cc); else g.i.push(a, cc, b, b, cc, dd); }
      if (dMax > 2 && rng() < veinP * 0.8) vein(PT, nU, nV, [-sx, 0, -sz]);
      if (fl[lo] & CF.VINE && dMax > 1.4) { g.mat = M(MAT.BARK, 0.5); for (let k = 0; k < 6; k++) { const u = (k / 5 - 0.5) * C * 0.85, px = ex + tx * u - sx * 0.08, pz = ez + tz * u - sz * 0.08, top = Math.max(...A, ...B) + 0.2, L = dMax + 0.2, pts = [], rad = []; for (let q = 0; q <= 6; q++) { const t = q / 6; pts.push([px + Math.sin(t * 5 + k) * 0.1, top - L * t, pz + Math.cos(t * 4 + k) * 0.06]); rad.push(0.035); } g.tube(pts, rad, 0x3a4a22, null, 0, 4, null, false);
          g.fol = 1; for (let q = 1; q < 6; q += 1) { const p0 = pts[q]; g.blade(0.16, 0.22, rng() < 0.5 ? 0x3f6a28 : 0x4c7a30, { x: p0[0] - sx * 0.05, y: p0[1], z: p0[2] - sz * 0.05, rz: (rng() - 0.5) * 2, ry: Math.atan2(-sx, -sz) }, 0, 0.3); } g.fol = 0; } g.mat = 0; }
    }
  }
  mark('cliffs');
  c.pillars=new Map();
  // --- 鍾乳石・石筍・石柱・水たまり
  const cone = (x, y, z, L, r0, dir, col) => { if (dir < 0) g.cyl(0.008, r0, L, col, { x, y: y - L, z }, 0, 5, 0, false); else g.cyl(r0, 0.008, L, col, { x, y, z }, 0, 5, 0, false); }; // 小さな鍾乳石は軽い円すいで
  const drip = [Math.min(1, wc[0] * 1.15 + 0.08), Math.min(1, wc[1] * 1.12 + 0.07), Math.min(1, wc[2] * 1.1 + 0.06)], dripI = [0.82, 0.92, 1.0];
  for (let z = 0; z < Hh; z++) for (let x = 0; x < W; x++) { if (++YC % 40 === 0) yield 0;
    if (!open(x, z)) continue; const i = ix(x, z), dd = dist[i], room = c.tag[i] >= 0 ? c.rooms[c.tag[i]] : null, isDome = room && room.type === 'dome';
    const n = rng() < (isDome ? 0.48 : 0.32) ? 1 + Math.floor(rng() * (th === 'ice' ? 3 : 2)) : 0;
    for (let k = 0; k < n; k++) { const px = c.ox + (x + rng()) * C, pz = c.oz + (z + rng()) * C, top = ceilH(px, pz), room2 = top - fLoc(i, px, pz), big = isDome && rng() < 0.18, L = big ? 3 + rng() * Math.min(6, room2 * 0.35) : Math.min(room2 * 0.4, 0.3 + rng() * rng() * 2.4), r0d = big ? 0.3 + L * 0.12 : 0.05 + L * (0.06 + rng() * 0.05);
      g.mat = wetM(0.85); if (L < 0.9 && !big) cone(px, top + 0.15, pz, L + 0.15, r0d, -1, th === 'ice' ? dripI : drip); else H.dripstone(g, px, top, pz, L, r0d, -1, th === 'ice' ? dripI : drip, rng); g.mat = 0; }
    if (fl[i] & (CF.WATER | CF.LAVA)) continue;
    if ((dd < 1.6 || (isDome && rng() < 0.04)) && rng() < 0.3) { const px = c.ox + (x + rng()) * C, pz = c.oz + (z + rng()) * C, y0 = fLoc(i, px, pz), big = isDome && rng() < 0.3, L = big ? 1.5 + rng() * 4 : 0.3 + rng() * rng() * 2.2, r0d = big ? 0.35 + L * 0.13 : 0.1 + L * 0.12;
      const blockers=[];c.pillars.set(i,blockers);
      if(L>.56)blockers.push({x:px,z:pz,y:y0,h:L,r:r0d*.92});
      g.mat = wetM(0.6); if (L < 0.8 && !big) cone(px, y0 - 0.1, pz, L, r0d * 1.1, 1, th === 'ice' ? dripI : drip); else H.dripstone(g, px, y0 - 0.1, pz, L, r0d * 1.1, 1, th === 'ice' ? dripI : drip, rng); g.mat = 0;
      if (rng() < 0.1) { const top = ceilH(px, pz); blockers.push({x:px,z:pz,y:y0,h:top-y0,r:.39}); g.mat = wetM(0.7); g.tube([[0, y0 - 0.1, 0], [0, y0 + (top - y0) * 0.35, 0], [0, y0 + (top - y0) * 0.7, 0], [0, top + 0.2, 0]].map(q => [q[0], q[1] - y0, q[2]]), [0.5, 0.22, 0.24, 0.55], drip, { x: px, y: y0, z: pz }, 0, 8, null, false); g.mat = 0; } }
  }
  mark('drip');
  // --- 結晶・発光キノコ（目印になる光）。部屋の奥ほど多い
  const glowC = pal.glow, wallPt = (r) => { for (let t = 0; t < 24; t++) { const x = r.x + Math.floor(rng() * (r.w + 1)), z = r.z + Math.floor(rng() * (r.h + 1)); if (!open(x, z)) continue; const i = ix(x, z); if (dist[i] > 1.6 || fl[i] & (CF.WATER | CF.LAVA | CF.PIT)) continue; const px = c.ox + (x + 0.2 + rng() * 0.6) * C, pz = c.oz + (z + 0.2 + rng() * 0.6) * C; return { x: px, z: pz, y: fLoc(i, px, pz), i }; } return null; };
  for (const [ri2, r] of c.rooms.entries()) { yield 0;
    const deep = ri2 / Math.max(1, c.rooms.length - 1), nC = (th === 'crystal' ? 4 : 2) + Math.floor(deep * 3) + (r.type === 'dome' ? 4 : 0);
    for (let k = 0; k < nC; k++) { const P = wallPt(r); if (!P) continue; const col = glowC[Math.floor(rng() * glowC.length)], s = (th === 'crystal' ? 0.9 : 0.7) + rng() * (r.type === 'dome' ? 1.8 : 0.9);
      g.merge(buildMisc('cavecrystal', col), { x: P.x, y: P.y - 0.05, z: P.z, ry: rng() * 6, s }); c.lights.push({ x: P.x, y: P.y + 1.4, z: P.z, r: 9 + s * 3, c: hexToRgb(col).map(q => q * 0.7) }); }
    for (let k = 0; k < 2 + Math.floor(deep * 3); k++) { const P = wallPt(r); if (!P) continue; const n = 2 + Math.floor(rng() * 4), cc = pal.mush[Math.floor(rng() * pal.mush.length)];
      for (let m = 0; m < n; m++) { const ox = P.x + (rng() - 0.5) * 1.6, oz = P.z + (rng() - 0.5) * 1.6, h = 0.12 + rng() * 0.45, cr = 0.06 + h * 0.4 + rng() * 0.08; H.glowMush(g, ox, P.y, oz, h, cr, cc, rng); }
      if (rng() < 0.6) c.lights.push({ x: P.x, y: P.y + 0.6, z: P.z, r: 7, c: hexToRgb(cc).map(q => q * 0.55) }); }
    if (deep > 0.25 && r.type !== 'alcove') for (let k = 0; k < 2; k++) { const x0 = c.ox + (r.x + rng() * r.w) * C, z0 = c.oz + (r.z + rng() * r.h) * C, i0 = caveCell(c, x0, z0); if (i0 < 0 || !c.grid[i0]) continue;
      const y0 = c.y + c.fh[i0], rr = 5 + rng() * 6, s0 = mist.vcount, nn = 16, br = 0.35 + deep * 0.6, mc = th === 'swamp' ? [0.55, 0.8, 0.45] : th === 'magma' ? [0.9, 0.5, 0.35] : [0.7, 0.8, 0.95];
      mist._push(x0, y0 + 0.5 + rng() * 0.6, z0, 0, 1, 0, [br * mc[0], br * mc[1], br * mc[2], 0], 0, null); for (let q = 0; q <= nn; q++) { const t = q / nn * TAU; mist._push(x0 + Math.cos(t) * rr, y0 + 0.3, z0 + Math.sin(t) * rr * 0.8, 0, 1, 0, [0, 0, 0, 0], 0, null); } for (let q = 0; q < nn; q++) mist.i.push(s0, s0 + 1 + q, s0 + 2 + q); }
 }
  mark('crystal');
  // --- 巨大なクモの巣（苔・沼・結晶の洞窟）
  if (th !== 'magma' && th !== 'ice') for (let k = 0; k < 2 + c.ent.diff; k++) {
    const r = c.rooms[1 + Math.floor(rng() * (c.rooms.length - 1))] || c.rooms[0], P = wallPt(r); if (!P) continue;
    const top = ceilH(P.x, P.z), cy = Math.min(top - 1.2, P.y + 3 + rng() * 2.5), R0 = 1.6 + rng() * 2.2, ry = rng() * Math.PI, web = 0xd8dcd8, fw = Math.cos(ry), fz = Math.sin(ry);
    const pt = (a, rr) => [P.x + Math.cos(a) * rr * fw, cy + Math.sin(a) * rr, P.z + Math.cos(a) * rr * fz];
    const thread = (A, Bp, tk = 0.012) => { const dx = Bp[0] - A[0], dy = Bp[1] - A[1], dz = Bp[2] - A[2], L = Math.hypot(dx, dy, dz); g.box(tk, L, tk, web, { x: (A[0] + Bp[0]) / 2, y: (A[1] + Bp[1]) / 2, z: (A[2] + Bp[2]) / 2, ry: Math.atan2(dx, dz), rx: Math.acos(Math.max(-1, Math.min(1, dy / (L || 1)))) }, 0, 0.18); };
    const NS = 10; for (let q = 0; q < NS; q++) thread(pt(0, 0), pt(q / NS * TAU, R0 * (0.85 + rng() * 0.3)));
    for (let ring = 1; ring <= 6; ring++) for (let q = 0; q < NS; q++) { const rr = R0 * ring / 6.5; if (rng() < 0.12) continue; thread(pt(q / NS * TAU, rr * (0.95 + rng() * 0.1)), pt((q + 1) / NS * TAU, rr * (0.95 + rng() * 0.1)), 0.008); }
    for (let q = 0; q < 4; q++) thread(pt(q * 1.6, R0), [P.x + (rng() - 0.5) * 3, top - 0.2, P.z + (rng() - 0.5) * 3], 0.01);
    if (rng() < 0.5) g.ellipsoid(0.22, 0.32, 0.22, 0xe6e8e2, { x: P.x + (rng() - 0.5), y: cy - R0 * 0.7, z: P.z }, 0, 8, 6, 0.12);
  }
  mark('web');
  // --- 沼の洞窟：天井から垂れる根／骨の洞窟：散らばる骨
  if (th === 'swamp') for (let k = 0; k < 40; k++) { const x = Math.floor(rng() * W), z = Math.floor(rng() * Hh); if (!open(x, z)) continue; const px = c.ox + (x + rng()) * C, pz = c.oz + (z + rng()) * C, top = ceilH(px, pz), L = 1 + rng() * 3, pts = [], rad = []; for (let q = 0; q <= 5; q++) { const t = q / 5; pts.push([px + Math.sin(t * 4 + k) * 0.25, top + 0.2 - L * t, pz + Math.cos(t * 3 + k) * 0.2]); rad.push(0.06 * (1 - t * 0.7)); } g.mat = M(MAT.BARK, 0.6); g.tube(pts, rad, 0x4a3a28, null, 0, 5); g.mat = 0; }
  if (c.id === 7) for (let k = 0; k < 30; k++) { const x = Math.floor(rng() * W), z = Math.floor(rng() * Hh); if (!open(x, z) || fl[ix(x, z)] & (CF.WATER | CF.LAVA)) continue; const px = c.ox + (x + rng()) * C, pz = c.oz + (z + rng()) * C, y = fLoc(ix(x, z), px, pz); g.mat = M(MAT.BONE, 0.5); if (rng() < 0.3) g.ellipsoid(0.32, 0.26, 0.38, 0xd8cfb0, { x: px, y: y + 0.18, z: pz, ry: rng() * 6, rz: (rng() - 0.5) * 0.6 }, 0, 9, 6); for (let q = 0; q < 3; q++) g.cyl(0.04, 0.035, 0.6 + rng() * 0.8, 0xe0d8c0, { x: px + (rng() - 0.5), y: y + 0.05, z: pz + (rng() - 0.5), rz: Math.PI / 2, ry: rng() * 6 }, 0, 5); g.mat = 0; }
  // --- 最深部の古代の祭壇：三段の八角形の台座、光る紋様、四隅の石柱と光る結晶
  if (c.altar) { const ax = c.altar.x, az = c.altar.z, ay = c.altar.y, colA = hexToRgb(c.ent.col || 0x60c0ff); g.mat = M(MAT.STONE, 0.7);
    g.cyl(3.2, 3.4, 0.4, 0x5e5a50, { x: ax, y: ay - 0.05, z: az }, 0, 8); g.cyl(2.4, 2.6, 0.4, 0x6a665a, { x: ax, y: ay + 0.35, z: az }, 0, 8); g.cyl(1.5, 1.7, 0.4, 0x76705f, { x: ax, y: ay + 0.75, z: az }, 0, 8); g.mat = 0;
    for (const [rr, yy] of [[3.32, 0.36], [2.52, 0.76], [1.62, 1.16]]) g.cyl(rr, rr, 0.05, colA.map(v => v * 0.9 + 0.1), { x: ax, y: ay + yy, z: az }, 0, 8, 0.9, false); // 光る紋様の帯
    for (let k = 0; k < 4; k++) { const a = k / 4 * TAU + Math.PI / 4, px = ax + Math.cos(a) * 5.2, pz = az + Math.sin(a) * 5.2, pi0 = caveCell(c, px, pz), py = pi0 >= 0 && c.grid[pi0] ? c.y + c.fh[pi0] : ay; g.mat = M(MAT.STONE, 0.8); g.box(1.0, 0.4, 1.0, 0x5a5648, { x: px, y: py + 0.1, z: pz, ry: a }); g.cyl(0.42, 0.38, 4.2, 0x7a7462, { x: px, y: py + 0.3, z: pz }, 0, 8); for (let b = 1; b < 4; b++) g.cyl(0.45, 0.45, 0.07, 0x5a5648, { x: px, y: py + 0.3 + b * 1.05, z: pz }, 0, 8); g.mat = 0;
      g.merge(buildMisc('cavecrystal', c.ent.col || 0x60c0ff), { x: px, y: py + 4.45, z: pz, ry: a, s: 0.55 }); c.lights.push({ x: px, y: py + 5.2, z: pz, r: 10, c: colA.map(v => v * 0.8) }); }
    c.lights.push({ x: ax, y: ay + 3, z: az, r: 18, c: colA.map(v => v * 1.1) });
    // 倒れた古い柱と彫刻の石材
    const st = 0x8c866e, st2 = 0x6f6a58, moss = hexToRgb(pal.moss); g.mat = M(MAT.STONE, 0.8);
    for (let k = 0; k < 6; k++) { const a = rng() * TAU, rr = 6.5 + rng() * 3, px = ax + Math.cos(a) * rr, pz = az + Math.sin(a) * rr, i0 = caveCell(c, px, pz); if (i0 < 0 || !c.grid[i0]) continue; const y = c.y + c.fh[i0], sz = 0.5 + rng() * 0.6; if (rng() < 0.5) g.cyl(0.4, 0.4, 1.4 + rng(), st, { x: px, y: y + 0.4, z: pz, rz: Math.PI / 2, ry: rng() * 3 }, 0, 10); else g.box(sz * 1.6, sz, sz, rng() < 0.5 ? st : st2, { x: px, y: y + sz * 0.45, z: pz, ry: rng() * 3, rz: (rng() - 0.5) * 0.3 }); }
    g.mat = 0; }
  // --- 近道の岩棚の目印：積み石と光るキノコ
  if (c.ledge) { const { x: lx, z: lz, y: ly } = c.ledge; g.mat = M(MAT.STONE, 0.5); let yy = ly; for (let k = 0; k < 4; k++) { const s = 0.38 - k * 0.07; g.ellipsoid(s, s * 0.55, s * 0.9, 0x7a7466, { x: lx + (rng() - 0.5) * 0.08, y: yy + s * 0.5, z: lz, ry: rng() * 3 }, 0, 9, 6); yy += s * 0.95; } g.mat = 0;
    for (let m = 0; m < 6; m++) H.glowMush(g, lx + (rng() - 0.5) * 1.6, ly, lz + (rng() - 0.5) * 1.6, 0.15 + rng() * 0.3, 0.1 + rng() * 0.1, 0x60ffb0, rng); c.lights.push({ x: lx, y: ly + 1, z: lz, r: 8, c: [0.25, 0.7, 0.45] }); }
  mark('altar');
  // --- 入口：外の光（まぶしい開口部・光の筋・強い光源）。奥へ行くほど暗い
  const wx = c.ox + r0.x * C, ez = exitZ, ey = c.y;
  c.entrance = { x: wx + 0.4, y: ey + 3.2, z: ez };
  const op = new Geo(); [[3.2, 0, 3.0, 2.3], [2.2, 0.8, 2.2, 1.8], [4.3, -0.6, 1.6, 1.6], [1.4, -0.5, 1.5, 1.6]].forEach(([oy, oz, sy, sz], k) => op.ellipsoid(0.25, sy, sz, [1.0, 0.98, 0.92], { x: wx - 0.05 - k * 0.06, y: ey + oy, z: ez + oz }, 0, 12, 8, 1.0)); // 少しずつ奥へずらして重ならないように
  const sty = c.ent.style || 'crack', skyC = sty === 'ice' ? [0.82, 0.9, 1.0] : [0.66, 0.82, 1.0], gndC = sty === 'ice' ? [0.86, 0.9, 0.95] : sty === 'waterfall' ? [0.55, 0.72, 0.8] : null;
  for (let v = 0; v < op.vcount; v++) { const y = op.p[v * 3 + 1] - ey, zz = op.p[v * 3 + 2] - ez, t = Math.max(0, Math.min(1, (y - 0.6) / 5.2)), nz = noise3(zz * 0.9, y * 0.9, c.id) * 0.5 + 0.5;
    const hor = [0.98, 0.95, 0.85], gnd = gndC || [0.42 + nz * 0.14, 0.56 + nz * 0.1, 0.32], k = t < 0.35 ? t / 0.35 : (t - 0.35) / 0.65, A = t < 0.35 ? gnd : hor, B = t < 0.35 ? hor : skyC;
    for (let q = 0; q < 3; q++) op.c[v * 4 + q] = A[q] + (B[q] - A[q]) * k; op.c[v * 4 + 3] = 0.5 + t * 0.12; }
  const sh = new Geo(); for (let k = 0; k < 7; k++) { const a = (k - 3) * 0.16, L = 7 + (k % 3) * 2.5, rA = 0.35 + (k % 2) * 0.25, rB = 1.0 + (k % 3) * 0.5, y0 = ey + 2.6 + (k % 3) * 0.7, dy = -0.32 - (k % 2) * 0.08, dz = a * 0.6, nn = 10, s0 = sh.vcount;
    for (let e = 0; e < 2; e++) for (let q = 0; q <= nn; q++) { const t = q / nn * TAU, r = e ? rB : rA, br = e ? 0 : 1; sh._push(wx + 0.3 + e * L, y0 + e * L * dy + Math.sin(t) * r, ez + a * 2.2 + e * L * dz + Math.cos(t) * r, 0, 1, 0, [br, br * 0.95, br * 0.82, 0], 0, null); }
    for (let q = 0; q < nn; q++) sh.i.push(s0 + q, s0 + q + 1, s0 + nn + 1 + q, s0 + q + 1, s0 + nn + 2 + q, s0 + nn + 1 + q); }
  { const s0 = sh.vcount, nn = 24; sh._push(wx + 0.25, ey + 3.2, ez, 1, 0, 0, [2.2, 2.1, 1.9, 0], 0, null); for (let q = 0; q <= nn; q++) { const t = q / nn * TAU; sh._push(wx + 0.25, ey + 3.2 + Math.sin(t) * 5.5, ez + Math.cos(t) * 5, 1, 0, 0, [0, 0, 0, 0], 0, null); } for (let q = 0; q < nn; q++) sh.i.push(s0, s0 + 1 + q, s0 + 2 + q); }
  // 入口の内側の飾り（外の地形に合わせる：大樹の根／つらら／滝のしぶき）
  if (sty === 'roots') for (let k = 0; k < 10; k++) { const pz = ez + (rng() - 0.5) * 9, px = wx + 0.5 + rng() * 7, top = ceilH(px, pz), L = 1.5 + rng() * 3.5, pts = [], rad = []; for (let q = 0; q <= 6; q++) { const t = q / 6; pts.push([px + Math.sin(t * 3 + k) * 0.4, top + 0.3 - L * t, pz + Math.cos(t * 2 + k) * 0.3]); rad.push(0.16 * (1 - t * 0.75)); } g.mat = M(MAT.BARK, 0.7); g.tube(pts, rad, 0x5a4530, null, 0, 6); g.mat = 0; }
  if (sty === 'ice') for (let k = 0; k < 16; k++) { const pz = ez + (rng() - 0.5) * 9, px = wx + 0.5 + rng() * 8, top = ceilH(px, pz); g.mat = wetM(0.95); H.dripstone(g, px, top, pz, 0.6 + rng() * 1.6, 0.08 + rng() * 0.1, -1, dripI, rng); g.mat = 0; }
  c.lights.unshift({ x: wx + 3, y: ey + 4, z: ez, r: 26, c: sty === 'ice' ? [1.2, 1.25, 1.35] : [1.25, 1.2, 1.05] }, { x: wx + 9, y: ey + 1.5, z: ez, r: 14, c: [0.32, 0.34, 0.38] });
  return { g, flr, bk, op, sh, mist, wat: wat.vcount ? wat : null, lav: lav.vcount ? lav : null, gas: gas.vcount ? gas : null };
}
// つらら（落ちてくる）
export function buildIcicle() { const g = new Geo(); g.mat = M(MAT.CRYSTAL, 0.85); g.cyl(0.015, 0.32, 2.2, [0.8, 0.9, 1.0], { y: -2.2 }, 0, 6, 0, false); g.cyl(0.01, 0.12, 1.2, [0.85, 0.94, 1.0], { x: 0.26, y: -1.2 }, 0, 5, 0, false); g.cyl(0.01, 0.1, 0.9, [0.85, 0.94, 1.0], { x: -0.2, z: 0.15, y: -0.9 }, 0, 5, 0, false); g.mat = 0; return g; }
