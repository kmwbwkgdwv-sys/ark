// 建築：スナップ設置・衝突・ステーション処理・コンテナ・ドロップ
import { TROPHY_SP } from './data/items.js';
import { G } from './state.js';
import { MATS, RECIPES, item, stationMatch, STATION_SPEED } from './data/items.js';
import { buildStructure, buildMisc } from './models.js';
import { m4, m4Compose, rotXZ, clamp, uid, hexToRgb, rnd } from './engine/math.js';
import * as Inv from './inventory.js';
import { buildItemModel } from './itemModels.js';
import { SPECIES } from './data/species.js';
const SPECIES_INCUB = (sp) => !!(SPECIES[sp] && SPECIES[sp].incub);
import { withDetail } from './engine/geom.js';

const WALLK = ['wall', 'doorframe', 'window'];
const STATION_T = { campfire: 'campfire', mortar: 'mortar', cookpot: 'cookpot', forge: 'forge', smithy: 'smithy', fab: 'fab' };
// v12.2：恐竜に壊されない建物（ベッド・寝袋・収納箱）。置いた時に pfw（protectedFromWild）を付けて保存・同期。古い建物も種類で判定
export const WILDPROOF = new Set(['bed', 'bag', 'box_s', 'box_l', 'fridge', 'vault']);
export const isWildProof = (s) => !!s && (!!s.pfw || WILDPROOF.has(s.t));
export const CONTAINER = { box_s: 25, box_l: 60, campfire: 8, mortar: 30, cookpot: 20, forge: 30, smithy: 60, fab: 60, bin: 20, fridge: 40, compost: 12, crop: 10, trough: 40, igrill: 60, gen: 10, iforge: 100, chem: 60, turret: 20, replicator: 120, tekport: 10 };
// v11：電気。発電機のまわり30mの電気機器はガソリンなしで動く（配線は自動）。NEEDPOW は電気がないと動かない
export const ELEC = new Set(['fridge', 'fab', 'ac', 'lamp', 'iforge', 'chem', 'turret', 'igrill']);
export const NEEDPOW = new Set(['lamp', 'chem', 'turret']);
export const POW_R = 30;
const FUEL = { campfire: ['wood', 'thatch', 'spark'], cookpot: ['wood', 'thatch', 'spark'], forge: ['wood', 'thatch', 'spark'], fab: ['gas'], fridge: ['gas'], gen: ['gas'], iforge: ['gas'], igrill: ['gas'] };
export const OBJ_N = { campfire: '焚き火', torchstand: '松明立て', bag: '革の寝袋', bed: 'シンプルベッド', box_s: '小型収納箱', box_l: '大型収納箱', mortar: 'すり鉢とすりこぎ', cookpot: '料理鍋', forge: '精錬炉', smithy: '鍛冶台', fab: 'ファブリケーター', bin: '保存箱', fridge: '冷蔵庫', compost: 'コンポスト箱', crop: '小さな畑', trough: 'エサ箱', igrill: '工業用グリル', gen: '発電機', lamp: '電灯', iforge: '工業用精錬炉', chem: '化学実験台', turret: '自動タレット', replicator: 'TEKレプリケーター', c4: 'C4爆薬', tekport: 'TEKテレポーター' };
// ローカル衝突ボックス [x0,x1,y0,y1,z0,z1]
export function boxesOf(t, s) {
  const part = t.includes('_') && MATS[t.split('_')[0]] ? t.split('_')[1] : t;
  switch (part) {
    case 'found': return [[-1.5, 1.5, -1.6, 0, -1.5, 1.5]];
    case 'wall': return [[-1.5, 1.5, 0, 3, -0.15, 0.15]];
    case 'window': return [[-1.5, 1.5, 0, 1, -0.15, 0.15], [-1.5, 1.5, 2.2, 3, -0.15, 0.15], [-1.5, -0.6, 1, 2.2, -0.15, 0.15], [0.6, 1.5, 1, 2.2, -0.15, 0.15]];
    case 'doorframe': return [[-1.5, -0.6, 0, 3, -0.15, 0.15], [0.6, 1.5, 0, 3, -0.15, 0.15], [-0.6, 0.6, 2.4, 3, -0.15, 0.15]];
    case 'door': return s && s.open ? [] : [[-0.6, 0.6, 0, 2.4, -0.07, 0.07]];
    case 'ceil': return [[-1.5, 1.5, 0, 0.25, -1.5, 1.5]];
    case 'pillar': return [[-0.2, 0.2, 0, 3, -0.2, 0.2]];
    case 'gateway': return [[-3.6, -3.0, 0, 6.35, -0.4, 0.4], [3.0, 3.6, 0, 6.35, -0.4, 0.4], [-3.6, 3.6, 5.65, 6.35, -0.4, 0.4]];
    case 'gate': return s && s.open ? [] : [[-3, 3, 0, 5.6, -0.15, 0.15]];
    case 'ramp': return [];
    case 'torchstand': return [[-0.1, 0.1, 0, 2.4, -0.1, 0.1]];
    case 'bed': return [[-0.6, 0.6, 0, 0.6, -1.1, 1.1]];
    case 'box_s': return [[-0.5, 0.5, 0, 0.7, -0.35, 0.35]];
    case 'box_l': return [[-0.9, 0.9, 0, 1.17, -0.5, 0.5]];
    case 'cookpot': return [[-0.7, 0.7, 0, 1.0, -0.7, 0.7]];
    case 'forge': return [[-0.9, 0.9, 0, 1.2, -0.8, 0.8]];
    case 'smithy': return [[-1.1, 1.1, 0, 1.0, -0.5, 0.5]];
    case 'fab': return [[-0.9, 0.9, 0, 1.7, -0.6, 0.6]];
    case 'bin': return [[-0.5, 0.5, 0, 0.76, -0.4, 0.4]];
    case 'fridge': return [[-0.5, 0.5, 0, 1.9, -0.4, 0.4]];
    case 'compost': return [[-0.6, 0.6, 0, 0.9, -0.6, 0.6]];
    case 'crop': return [[-1.2, 1.2, 0, 0.35, -1.2, 1.2]];
    case 'trough': return [[-1.1, 1.1, 0, 0.65, -0.5, 0.5]];
    case 'mortar': return [[-0.45, 0.45, 0, 0.4, -0.45, 0.45]];
    case 'igrill': return [[-0.9, 0.9, 0, 1.1, -0.6, 0.6]];
    case 'gen': return [[-0.8, 0.8, 0, 1.0, -0.5, 0.5]];
    case 'lamp': return [[-0.12, 0.12, 0, 2.2, -0.12, 0.12]];
    case 'iforge': return [[-1.4, 1.4, 0, 2.4, -1.2, 1.2]];
    case 'chem': return [[-1.0, 1.0, 0, 1.1, -0.5, 0.5]];
    case 'turret': return [[-0.5, 0.5, 0, 1.3, -0.5, 0.5]];
    case 'replicator': return [[-1.4, 1.4, 0, 2.6, -1.0, 1.0]];
    case 'c4': return [];
    case 'tekport': return [[-3.0, 3.0, 0, 0.32, -3.0, 3.0]];
    default: if (part.startsWith('trophy_')) return [[-0.5, 0.5, 0, 1.0, -0.5, 0.5]]; return [];
  }
}
export const partOf = (t) => t.includes('_') && MATS[t.split('_')[0]] ? t.split('_')[1] : t;
// v11：重ねて置ける収納（最大3段）
export const STACKABLE = new Set(['box_s', 'box_l', 'bin']);
export const STACK_MAX = 3;
const topOf = (t) => { const b = boxesOf(t)[0]; return b ? b[3] : 0; };
export const matOf = (t) => t.includes('_') && MATS[t.split('_')[0]] ? t.split('_')[0] : null;
export const structName = (t) => { const m = matOf(t); if (m) return item(`st_${t}`).n; if (t.startsWith('trophy_')) return `アルファ・${TROPHY_SP[t.slice(7)] || ''}のトロフィー`; return OBJ_N[t] || t; };

export class Build {
  constructor() {
    this.st = new Map(); this.grid = new Map(); this.inst = new Map(); this.dirty = new Set(); this.geo = new Map(); this.meshes = new Map(); this.ghostRot = 0; this.ghost = null;
    this.drops = new Map(); this.procT = 0; this.mat = m4();
  }
  // ---------- データ ----------
  set(id, d) {
    if (!d || !d.t) return; // 種類のない半端なデータ（消えた建物への更新など）は無視
    const old = this.st.get(id); if (old) this._ungrid(id, old);
    d.inv = Inv.norm(d.inv); this.st.set(id, d); this._grid(id, d); this.dirty.add(d.t); if (old && old.t !== d.t) this.dirty.add(old.t); if (!old && G.decor && partOf(d.t) === 'found') G.decor.dirtyAt(d.x, d.z);
  }
  del(id) { const s = this.st.get(id); if (!s) return; this._ungrid(id, s); this.st.delete(id); this.dirty.add(s.t); if (G.decor && partOf(s.t) === 'found') G.decor.dirtyAt(s.x, s.z); }
  _cells(d) { const r = partOf(d.t) === 'gateway' || partOf(d.t) === 'gate' ? 4 : 2.3, out = []; for (let x = Math.floor((d.x - r) / 8); x <= Math.floor((d.x + r) / 8); x++) for (let z = Math.floor((d.z - r) / 8); z <= Math.floor((d.z + r) / 8); z++) out.push(x + ',' + z); return out; }
  _grid(id, d) { for (const k of this._cells(d)) { if (!this.grid.has(k)) this.grid.set(k, new Set()); this.grid.get(k).add(id); } }
  _ungrid(id, d) { for (const k of this._cells(d)) { const g = this.grid.get(k); if (g) g.delete(id); } }
  near(x, z, r) { const out = new Set(); for (let gx = Math.floor((x - r) / 8); gx <= Math.floor((x + r) / 8); gx++) for (let gz = Math.floor((z - r) / 8); gz <= Math.floor((z + r) / 8); gz++) { const g = this.grid.get(gx + ',' + gz); if (g) for (const id of g) out.add(id); } return [...out].map(id => [id, this.st.get(id)]).filter(a => a[1]); }
  // ---------- 物理 ----------
  groundAt(x, z, y) {
    let best = -1e9;
    for (const [, s] of this.near(x, z, 0.5)) {
      const dx = x - s.x, dz = z - s.z, c = Math.cos(s.r), sn = Math.sin(s.r), lx = c * dx - sn * dz, lz = sn * dx + c * dz;
      if (partOf(s.t) === 'ramp') { if (Math.abs(lx) <= 1.5 && Math.abs(lz) <= 1.5) { const h = s.y + (1.5 - lz); if (h <= y + 0.9 && h > best) best = h; } continue; }
      for (const b of boxesOf(s.t, s)) { if (lx < b[0] - 0.05 || lx > b[1] + 0.05 || lz < b[4] - 0.05 || lz > b[5] + 0.05) continue; const top = s.y + b[3]; if (top <= y + 0.65 && top > best) best = top; }
    }
    return best;
  }
  collide(pos, r, y0, y1, isDino = false) {
    for (const [, s] of this.near(pos.x, pos.z, r + 1)) {
      const p = partOf(s.t); if (p === 'ramp') continue;
      for (const b of boxesOf(s.t, s)) {
        const by0 = s.y + b[2], by1 = s.y + b[3]; if (y1 <= by0 || y0 >= by1 - 0.02) continue;
        const dx = pos.x - s.x, dz = pos.z - s.z, c = Math.cos(s.r), sn = Math.sin(s.r); let lx = c * dx - sn * dz, lz = sn * dx + c * dz;
        const cx = clamp(lx, b[0], b[1]), cz = clamp(lz, b[4], b[5]); let ddx = lx - cx, ddz = lz - cz; const d = Math.hypot(ddx, ddz);
        if (d >= r) continue;
        if (d > 1e-4) { lx = cx + ddx / d * r; lz = cz + ddz / d * r; }
        else { const pen = [lx - b[0], b[1] - lx, lz - b[4], b[5] - lz]; const m = Math.min(...pen); if (m === pen[0]) lx = b[0] - r; else if (m === pen[1]) lx = b[1] + r; else if (m === pen[2]) lz = b[4] - r; else lz = b[5] + r; }
        pos.x = s.x + c * lx + sn * lz; pos.z = s.z - sn * lx + c * lz;
      }
    }
  }
  raycast(ox, oy, oz, dx, dy, dz, max) {
    let best = null;
    const steps = Math.ceil(max / 0.4);
    for (let i = 0; i <= steps; i++) {
      const t = i * 0.4, x = ox + dx * t, y = oy + dy * t, z = oz + dz * t;
      for (const [id, s] of this.near(x, z, 0.3)) {
        const ddx = x - s.x, ddz = z - s.z, c = Math.cos(s.r), sn = Math.sin(s.r), lx = c * ddx - sn * ddz, lz = sn * ddx + c * ddz, ly = y - s.y;
        const bx = partOf(s.t) === 'ramp' ? [[-1.5, 1.5, 0, 1.5 - lz, -1.5, 1.5]] : boxesOf(s.t, s);
        for (const b of bx) if (lx >= b[0] && lx <= b[1] && ly >= b[2] && ly <= b[3] && lz >= b[4] && lz <= b[5]) { best = { id, s, t, x, y, z }; break; }
        if (best) return best;
      }
    }
    return null;
  }
  sheltered(x, y, z) { for (const [, s] of this.near(x, z, 0.5)) { const p = partOf(s.t); if (p !== 'ceil' && p !== 'found') continue; if (s.y < y + 1.5 || s.y > y + 9) continue; const dx = x - s.x, dz = z - s.z, c = Math.cos(s.r), sn = Math.sin(s.r), lx = c * dx - sn * dz, lz = sn * dx + c * dz; if (Math.abs(lx) < 1.5 && Math.abs(lz) < 1.5) return true; } return false; }
  // ワイバーンの卵用：焚き火は1つ +5.5℃（4.5m以内）、エアコンは1台 +20℃（7m以内）。上限なしで足し合わせる
  eggHeat(x, y, z) {
    let h = 0; for (const [, s] of this.near(x, z, 9)) { const d = Math.hypot(s.x - x, s.y - y, s.z - z); if (s.t === 'campfire' && s.on && d < 4.5) h += 5.5; else if (s.t === 'ac' && d < 7) h += 20; else if (s.on && d < 6 && (s.t === 'forge' || s.t === 'cookpot')) h += 4; }
    return h;
  }
  heatAt(x, y, z) {
    let h = 0; for (const [, s] of this.near(x, z, 9)) {
      if (!s.on && s.t !== 'ac') continue; const d = Math.hypot(s.x - x, s.y - y, s.z - z); const H = { campfire: [22, 9], torchstand: [8, 5], forge: [18, 9], cookpot: [14, 7], ac: [14, 7] }[s.t]; if (!H) continue;
      if (d < H[1]) h += H[0] * (1 - d / H[1]);
    }
    return Math.min(h, 30);
  }
  lights(cx, cz, out) {
    for (const [, s] of this.near(cx, cz, 70)) {
      if (!s.on) continue; const L = { campfire: [1.0, 0.55, 0.2, 16, 0.6], torchstand: [1.0, 0.6, 0.25, 14, 2.4], forge: [1.0, 0.45, 0.15, 12, 1.2], cookpot: [1.0, 0.5, 0.2, 10, 0.5], lamp: [1.0, 0.96, 0.85, 22, 1.9], iforge: [1.0, 0.5, 0.2, 14, 1.4], igrill: [1.0, 0.5, 0.2, 9, 1.0] }[s.t];
      if (!L) continue; if (s.t === 'lamp' && !this.powered(s)) continue; const fl = s.t === 'lamp' ? 1 : 0.85 + Math.sin(G.t * 9 + s.x) * 0.08 + Math.sin(G.t * 23 + s.z) * 0.05;
      out.push({ x: s.x, y: s.y + L[4] + 0.5, z: s.z, r: L[3], c: [L[0] * fl, L[1] * fl, L[2] * fl], d: (s.x - cx) ** 2 + (s.z - cz) ** 2 });
    }
  }
  // ---------- 描画 ----------
  meshOf(t) { let m = this.meshes.get(t); if (!m) { const g = buildStructure(t); this.geo.set(t, g); m = G.R.mesh(g); this.meshes.set(t, m); } return m; }
  rebuild(t) { const t0 = performance.now(); try { return this._rebuild(t); } finally { G.perf && G.perf.tag('建物の作り直し', performance.now() - t0); } }
  _rebuild(t) {
    const R = G.R; if (!this.geo.has(t)) this.meshOf(t); const list = [...this.st.values()].filter(s => s.t === t);
    let I = this.inst.get(t); if (!I) { I = R.inst(this.geo.get(t), Math.max(16, list.length * 2)); this.inst.set(t, I); }
    if (list.length > I.max) R.instResize(I, list.length * 2);
    list.forEach((s, i) => {
      const m = I.data.subarray(i * 16, i * 16 + 16); const p = partOf(t);
      if (p === 'door') { const [hx, hz] = rotXZ(-0.6, 0, s.r); m4Compose(m, s.x + hx, s.y, s.z + hz, 0, s.r + (s.open ? -1.6 : 0), 0); }
      else if (p === 'gate') m4Compose(m, s.x, s.y + (s.open ? 5.3 : 0), s.z, 0, s.r, 0);
      else m4Compose(m, s.x, s.y, s.z, 0, s.r, 0);
    });
    I.count = list.length; I.dirty = true;
  }
  render(R) {
    for (const t of this.dirty) this.rebuild(t); this.dirty.clear();
    for (const I of this.inst.values()) R.drawInst(I, { wind: 0 });
    // v11：発電機から電気機器への配線（近くだけ描く。電気が流れている線はうっすら光る）
    if (G.player) { const pp = G.player.pos; let cm = null;
      for (const [, g] of this.near(pp.x, pp.z, 70)) { if (g.t !== 'gen' || Math.abs(g.x - pp.x) > 70 || Math.abs(g.z - pp.z) > 70) continue; const live = g.on && (g.fuelT || 0) > 0;
        for (const [, d] of this.near(g.x, g.z, POW_R)) { if (!ELEC.has(d.t) || Math.hypot(d.x - g.x, d.z - g.z) > POW_R || Math.abs(d.y - g.y) > 20) continue;
          cm = cm || this.cableMesh || (this.cableMesh = R.mesh(buildMisc('cable')));
          const ax = g.x, ay = g.y + 1.05, az = g.z, bx = d.x, by = d.y + (d.t === 'lamp' ? 0.1 : 0.25), bz = d.z, L = Math.hypot(bx - ax, bz - az), mx = (ax + bx) / 2, mz = (az + bz) / 2, my = Math.max(G.world.groundH(mx, mz) + 0.05, (ay + by) / 2 - L * 0.06);
          for (const [x0, y0, z0, x1, y1, z1] of [[ax, ay, az, mx, my, mz], [mx, my, mz, bx, by, bz]]) { const dx = x1 - x0, dy = y1 - y0, dz = z1 - z0, l = Math.hypot(dx, dy, dz) || 0.01; m4Compose(this.mat, x0, y0, z0, -Math.atan2(dy, Math.hypot(dx, dz)), Math.atan2(dx, dz), 0, 1, 1, l); R.draw(cm, this.mat, live ? { emit: [0.05, 0.12, 0.2] } : null); } } } }
    // ドロップ
    if (!this.dropMesh) this.dropMesh = { bag: R.mesh(buildMisc('sack')), item: R.mesh(buildMisc('sack')), nest: R.mesh(buildMisc('nest')), supply: R.mesh(buildMisc('crate', 0xffffff)), beam: {}, egg: R.mesh(buildMisc('egg', 0xe8e0c8)) };
    const now = G.game.now();
    for (const d0 of this.drops.values()) {
      let d = d0; const el = d0.t0 && d0.fy != null ? (now - d0.t0) / 1000 : 9; // v9：落下と小さな跳ね返り
      if (el < 0.85) { let x = d0.x, y = d0.y, z = d0.z; if (el < 0.5) { const k = Math.max(0, el) / 0.5; x = d0.fx + (d0.x - d0.fx) * k; z = d0.fz + (d0.z - d0.fz) * k; y = d0.y + (d0.fy - d0.y) * (1 - k * k) + Math.sin(k * Math.PI) * 0.25; } else y = d0.y + Math.sin((el - 0.5) / 0.35 * Math.PI) * 0.12;
        if (!d0.landed && el >= 0.5) { d0.landed = true; if (G.player && Math.hypot(d0.x - G.player.pos.x, d0.z - G.player.pos.z) < 30) G.audio && G.audio.play('pickup', 0.35); } d = { ...d0, x, y, z }; }
      if (d.kind === 'nest' && d.wyn != null) { // v10：ワイバーンの巨大な巣と、属性で光る有精卵（オーラ・粒子）
        if (!this.dropMesh.wnest) { this.dropMesh.wnest = R.mesh(buildMisc('wnest')); this.dropMesh.aura = R.mesh(buildMisc('egg', 0xffffff)); }
        m4Compose(this.mat, d.x, d.y, d.z, 0, d.ry || 0, 0, 1); R.draw(this.dropMesh.wnest, this.mat);
        const eg = (d.items || []).find(q => q && q.id && q.id.startsWith('wegg_'));
        if (eg) { const EL = { wegg_f: [1, 0.42, 0.1], wegg_l: [0.45, 0.72, 1], wegg_p: [0.55, 1, 0.3] }[eg.id] || [1, 1, 1], pu = 0.6 + 0.4 * Math.sin(G.t * 2.5 + d.x), m = this.itemDropMesh(R, eg.id);
          if (m) { m4Compose(this.mat, d.x, d.y + 0.3, d.z, 0, G.t * 0.15, 0, 2.6); R.draw(m, this.mat, { emit: EL.map(v => v * 0.3 * pu) }); }
          m4Compose(this.mat, d.x, d.y - 0.05, d.z, 0, 0, 0, 3.2, 2.9, 3.2); R.draw(this.dropMesh.aura, this.mat, { alpha: 0.16 + 0.1 * pu, add: true, tint: EL });
          if (!this.dropMesh.beam[0xffffff]) this.dropMesh.beam[0xffffff] = R.mesh(buildMisc('beam', 0xffffff)); m4Compose(this.mat, d.x, d.y, d.z, 0, 0, 0, 0.5, 0.15, 0.5); R.draw(this.dropMesh.beam[0xffffff], this.mat, { alpha: 0.18 * pu, add: true, tint: EL });
          const pp = G.player && G.player.pos; if (pp && Math.abs(pp.x - d.x) < 120 && Math.abs(pp.z - d.z) < 120 && Math.random() < 0.6) { const a = Math.random() * 6.28, r0 = 0.3 + Math.random() * 0.5, light = eg.id === 'wegg_l';
            G.fx.p(d.x + Math.cos(a) * r0, d.y + 0.4 + Math.random() * 0.6, d.z + Math.sin(a) * r0, (Math.random() - 0.5) * (light ? 4 : 0.6), light ? (Math.random() - 0.3) * 3 : 0.6 + Math.random() * 0.8, (Math.random() - 0.5) * (light ? 4 : 0.6), light ? 0.25 : 1.1, EL, 0.8, light ? 0.12 : 0.22, true, eg.id === 'wegg_p' ? -0.1 : -0.3); } }
        continue; }
      if (d.kind === 'item' && d.items && d.items.length > 1 && new Set(d.items.map(q => q && q.id)).size > 1) { // まとめたバッグは革袋で表示（中身の一部をそばに置く）
        m4Compose(this.mat, d.x, d.y, d.z, 0, d.ry || 0, 0, 0.85 + (d0.bump && now - d0.bump < 300 ? Math.sin((now - d0.bump) / 300 * Math.PI) * 0.15 : 0)); R.draw(this.dropMesh.bag, this.mat);
        const id0 = d.items[0] && d.items[0].id, m = id0 && this.itemDropMesh(R, id0); if (m) { m4Compose(this.mat, d.x + Math.cos(d.ry || 0) * 0.45, d.y + 0.005, d.z + Math.sin(d.ry || 0) * 0.45, 0, (d.ry || 0) + 1, 0, 0.8); R.draw(m, this.mat); } continue; }
      if (d.kind === 'item' && d.items && d.items.length) { // 落ちているアイテムは、そのものの3Dモデル（石ころ・丸太・わらの束・肉塊など）を地面に置く
        const ids = [...new Set(d.items.filter(Boolean).map(x => x.id))].slice(0, 3);
        ids.forEach((id, k) => { const m = this.itemDropMesh(R, id); if (!m) return; const a = (d.ry || 0) + k * 2.1, r = k ? 0.32 : 0; m4Compose(this.mat, d.x + Math.cos(a) * r, d.y + 0.005, d.z + Math.sin(a) * r, 0, (d.ry || 0) + k * 1.3, 0, 1); R.draw(m, this.mat); });
        if (ids.length) continue; }
      m4Compose(this.mat, d.x, d.y, d.z, 0, (d.ry || 0), 0, d.kind === 'item' ? 0.7 : 1);
      R.draw(this.dropMesh[d.kind === 'chest' ? 'stash' : d.kind] || this.dropMesh.item, this.mat, d.kind === 'supply' ? { tint: hexToRgb(d.col || 0xffffff).map(c => 0.6 + c * 0.4) } : null);
      const bc = d.kind === 'bag' ? 0x38ff6a : d.kind === 'stash' ? 0x6ab8ff : d.kind === 'supply' ? d.col || 0xffffff : d.kind === 'loot' ? 0xffc83a : d.kind === 'chest' ? 0xffa64a : null; // v12.2：収納箱の中身はオレンジの光の柱
      if (bc != null) {
        if (!this.dropMesh.beam[bc]) this.dropMesh.beam[bc] = R.mesh(buildMisc('beam', bc));
        if (d.kind === 'bag' || d.kind === 'chest') { // 遺体バッグ・収納箱の中身：脈打つ緑の光の柱（芯＋ぼんやりした外側）
          const pu = 0.75 + 0.25 * Math.sin(G.t * 3 + d.x);
          m4Compose(this.mat, d.x, d.y, d.z, 0, 0, 0, 0.32, 1, 0.32); R.draw(this.dropMesh.beam[bc], this.mat, { alpha: 0.42 * pu, add: true });
          m4Compose(this.mat, d.x, d.y, d.z, 0, 0, 0, 1.3, 1, 1.3); R.draw(this.dropMesh.beam[bc], this.mat, { alpha: 0.13 * pu, add: true });
        } else if (d.kind === 'loot') { const pu = 0.7 + 0.3 * Math.sin(G.t * 4 + d.z); m4Compose(this.mat, d.x, d.y, d.z, 0, 0, 0, 0.25, 0.06, 0.25); R.draw(this.dropMesh.beam[bc], this.mat, { alpha: 0.55 * pu, add: true }); } // v10：戦利品は低い金色の光
        else { m4Compose(this.mat, d.x, d.y, d.z, 0, 0, 0, 1.6, 1, 1.6); R.draw(this.dropMesh.beam[bc], this.mat, { alpha: 0.28, add: true }); }
      }
    }
    this.renderGhost(R);
  }
  // ---------- 設置 ----------
  rotateGhost() { this.ghostRot = (this.ghostRot + Math.PI / 4) % (Math.PI * 2); }
  hideGhost() { if (this.ghost) this.ghost.show = false; }
  sockets(s) {
    const out = [], p = partOf(s.t);
    const P = (lx, ly, lz, rr, kinds) => { const [wx, wz] = rotXZ(lx, lz, s.r); out.push({ x: s.x + wx, y: s.y + ly, z: s.z + wz, r: s.r + rr, kinds }); };
    if (p === 'found') { for (const [lx, lz] of [[3, 0], [-3, 0], [0, 3], [0, -3]]) P(lx, 0, lz, 0, ['found']); P(0, 0, 1.5, 0, WALLK.concat('gateway')); P(0, 0, -1.5, 0, WALLK); P(1.5, 0, 0, Math.PI / 2, WALLK); P(-1.5, 0, 0, Math.PI / 2, WALLK); for (const [lx, lz] of [[1.5, 1.5], [-1.5, 1.5], [1.5, -1.5], [-1.5, -1.5]]) P(lx, 0, lz, 0, ['pillar']); P(0, 0, 0, 0, ['ramp']); }
    if (WALLK.includes(p)) { P(0, 3, 0, 0, WALLK); P(0, 3, 1.5, 0, ['ceil']); P(0, 3, -1.5, 0, ['ceil']); if (p === 'doorframe') P(0, 0, 0, 0, ['door']); }
    if (p === 'ceil') { for (const [lx, lz] of [[3, 0], [-3, 0], [0, 3], [0, -3]]) P(lx, 0, lz, 0, ['ceil']); P(0, 0.25, 1.5, 0, WALLK); P(0, 0.25, -1.5, 0, WALLK); P(1.5, 0.25, 0, Math.PI / 2, WALLK); P(-1.5, 0.25, 0, Math.PI / 2, WALLK); for (const [lx, lz] of [[1.5, 1.5], [-1.5, 1.5], [1.5, -1.5], [-1.5, -1.5]]) P(lx, 0.25, lz, 0, ['pillar']); P(0, 0.25, 0, 0, ['ramp']); }
    if (p === 'pillar') { for (const [lx, lz] of [[1.5, 1.5], [-1.5, 1.5], [1.5, -1.5], [-1.5, -1.5]]) P(lx, 3, lz, 0, ['ceil']); P(0, 3, 0, 0, ['pillar']); }
    if (p === 'gateway') P(0, 0, 0, 0, ['gate']);
    return out;
  }
  aimPoint() {
    const ray = G.game.aimRay(); const pl = G.player; const maxT = G.game.camDist + 9;
    const th = G.world.raycast(ray.o[0], ray.o[1], ray.o[2], ray.d[0], ray.d[1], ray.d[2], maxT, 0.25);
    const sh = this.raycast(ray.o[0], ray.o[1], ray.o[2], ray.d[0], ray.d[1], ray.d[2], maxT);
    let hit = th; if (sh && (!th || sh.t < th.t)) hit = { ...sh, onStruct: true };
    if (!hit) { const t = maxT; hit = { x: ray.o[0] + ray.d[0] * t, y: ray.o[1] + ray.d[1] * t, z: ray.o[2] + ray.d[2] * t, air: true }; }
    const dx = hit.x - pl.pos.x, dz = hit.z - pl.pos.z, d = Math.hypot(dx, dz); if (d > 10) { hit.x = pl.pos.x + dx / d * 10; hit.z = pl.pos.z + dz / d * 10; hit.far = true; }
    return hit;
  }
  updateGhost(pl, it) {
    const t = it.s, p = partOf(t), aim = this.aimPoint(); const g = this.ghost || (this.ghost = {}); g.t = t; g.show = true; g.ok = false; g.msg = ''; g.convert = null;
    // v11.6：ドア（出入口）を置いてある壁にねらって置くと、その壁が出入口＋ドアに変わる
    if (p === 'door' || p === 'doorframe') { let w = aim.onStruct && aim.s && partOf(aim.s.t) === 'wall' ? [aim.id, aim.s] : null;
      if (!w) { let bd2 = 1.7; for (const [id, q] of this.near(aim.x, aim.z, 2.5)) { if (partOf(q.t) !== 'wall' || aim.y < q.y - 0.5 || aim.y > q.y + 3.5) continue; const [lx, lz] = rotXZ(aim.x - q.x, aim.z - q.z, -q.r); if (Math.abs(lz) > 1.2) continue; const d = Math.abs(lx) * 0.6 + Math.abs(lz); if (Math.abs(lx) < 1.7 && d < bd2) { bd2 = d; w = [id, q]; } } }
      if (w) { const [wid, q] = w; if (G.world.noBuild(q.x, q.z)) { g.msg = 'ここには建築できません'; return; } if (Math.hypot(q.x - pl.pos.x, q.z - pl.pos.z) > 11) { g.x = q.x; g.y = q.y; g.z = q.z; g.r = q.r; g.msg = '遠すぎます'; return; }
        g.x = q.x; g.y = q.y; g.z = q.z; g.r = q.r; g.snap = true; g.stack = null; g.convert = wid; g.msg = p === 'door' ? 'この壁をドアにする' : 'この壁を出入口にする'; g.ok = true; return; } }
    // ソケット
    let best = null, bd = 2.8;
    for (const [, s] of this.near(aim.x, aim.z, 10)) for (const so of this.sockets(s)) { if (!so.kinds.includes(p)) continue; const d = Math.hypot(so.x - aim.x, so.z - aim.z) + Math.abs(so.y - aim.y) * 0.4; if (d < bd) { bd = d; best = so; } }
    // 土台・天井を狙っている時は、視線方向の隣へスナップ
    if (!best && (p === 'found' || p === 'ceil') && aim.onStruct && partOf(aim.s.t) === p) {
      const f = G.game.camF, s0 = aim.s; let bd2 = -1e9;
      for (const so of this.sockets(s0)) { if (!so.kinds.includes(p)) continue; const dx = so.x - s0.x, dz = so.z - s0.z; const sc = (dx * f[0] + dz * f[2]) / 3 + ((aim.x - s0.x) * dx + (aim.z - s0.z) * dz) / 4; if (sc > bd2) { bd2 = sc; best = so; } }
    }
    g.stack = null;
    /* v11：収納箱を狙っている時は、その上にぴったり重ねる（最大3段） */
    if (!best && STACKABLE.has(t) && aim.onStruct && STACKABLE.has(aim.s.t)) {
      let base = aim.s; for (let k = 0; k < STACK_MAX; k++) { const up = this.stackAbove(base); if (!up) break; base = up; }
      g.x = base.x; g.z = base.z; g.y = base.y + topOf(base.t); g.r = base.r; g.snap = true; g.stack = base;
      if (this.stackDepth(base) + 1 >= STACK_MAX) { g.msg = `${STACK_MAX}段までしか重ねられません`; return; }
    }
    else if (best) { g.x = best.x; g.y = best.y; g.z = best.z; g.r = best.r + (p === 'ramp' || p === 'found' ? Math.round(this.ghostRot / (Math.PI / 2)) * Math.PI / 2 : 0); g.snap = true; }
    else {
      g.snap = false; g.x = aim.x; g.z = aim.z; g.r = pl.yaw + Math.PI + this.ghostRot;
      if (['wall', 'doorframe', 'window', 'ceil', 'door', 'gate'].includes(p)) { g.y = aim.y; g.msg = p === 'door' ? '出入口にスナップさせてください' : p === 'gate' ? 'ゲート枠にスナップさせてください' : '土台や壁にスナップさせてください'; return; }
      if (p === 'found') { const W = G.world; let mx = -1e9, mn = 1e9; for (const [lx, lz] of [[-1.5, -1.5], [1.5, -1.5], [-1.5, 1.5], [1.5, 1.5], [0, 0]]) { const [wx, wz] = rotXZ(lx, lz, g.r); const h = W.groundH(g.x + wx, g.z + wz); mx = Math.max(mx, h); mn = Math.min(mn, h); } g.y = mx + 0.15; if (mx - mn > 1.5) { g.msg = '地面が傾きすぎています'; return; } }
      else g.y = aim.y;
      if (aim.air) { g.msg = '地面を狙ってください'; return; }
    }
    if (G.world.noBuild(g.x, g.z)) { g.msg = 'ここには建築できません'; return; }
    if (Math.hypot(g.x - pl.pos.x, g.z - pl.pos.z) > 11) { g.msg = '遠すぎます'; return; }
    const cat = (q) => WALLK.includes(q) || q === 'gateway' ? 'wall' : q;
    for (const [, s] of this.near(g.x, g.z, 4)) {
      const sp = partOf(s.t), same = cat(sp) === cat(p);
      if (same && Math.hypot(s.x - g.x, s.z - g.z) < 0.4 && Math.abs(s.y - g.y) < 0.5) { g.msg = '既に設置されています'; return; }
      if (p === 'found' && sp === 'found' && !g.snap && Math.hypot(s.x - g.x, s.z - g.z) < 2.9 && Math.abs(s.y - g.y) < 1.4) { g.msg = '他の土台と重なっています'; return; }
      if (!matOf(t) && !matOf(s.t) && Math.hypot(s.x - g.x, s.z - g.z) < 0.9) {
        /* v11：高さの範囲が重なる時だけ「重なっています」（積み重ねは上下に並ぶので可） */
        const h0 = Math.max(0.3, topOf(t)), h1 = Math.max(0.3, topOf(s.t));
        if (g.stack ? (g.y < s.y + h1 - 0.05 && s.y < g.y + h0 - 0.05) : Math.abs(s.y - g.y) < 1) { g.msg = '重なっています'; return; }
      }
    }
    g.ok = true;
  }
  // v11：真上に積まれている収納箱（同じ柱の上）
  stackAbove(s0) { const h = topOf(s0.t); for (const [, s] of this.near(s0.x, s0.z, 0.5)) if (s !== s0 && STACKABLE.has(s.t) && Math.hypot(s.x - s0.x, s.z - s0.z) < 0.3 && Math.abs(s.y - (s0.y + h)) < 0.08) return s; return null; }
  stackBelow(s0) { for (const [, s] of this.near(s0.x, s0.z, 0.5)) if (s !== s0 && STACKABLE.has(s.t) && Math.hypot(s.x - s0.x, s.z - s0.z) < 0.3 && Math.abs(s.y + topOf(s.t) - s0.y) < 0.08) return s; return null; }
  // v11：積んだ箱の下の段が無くなったら、上の段を下ろす
  settleAbove(s0) {
    if (!STACKABLE.has(s0.t)) return; const drop = topOf(s0.t); let cur = s0; const chain = [];
    for (let k = 0; k < 6; k++) { const h = topOf(cur.t); let nx = null; for (const [id, s] of this.near(cur.x, cur.z, 0.5)) if (s !== cur && STACKABLE.has(s.t) && Math.hypot(s.x - cur.x, s.z - cur.z) < 0.3 && Math.abs(s.y - (cur.y + h)) < 0.08) { nx = [id, s]; break; } if (!nx) break; chain.push(nx); cur = nx[1]; }
    for (const [id, s] of chain) G.game.netStructUpdate(id, { y: +(s.y - drop).toFixed(3) });
  }
  stackDepth(s0) { let n = 0, s = s0; while (n < 6 && (s = this.stackBelow(s))) n++; return n; }
  renderGhost(R) {
    const g = this.ghost; if (!g || !g.show || G.player.mount) return;
    const m = this.meshOf(g.t); const p = partOf(g.t);
    if (p === 'door') { const [hx, hz] = rotXZ(-0.6, 0, g.r); m4Compose(this.mat, g.x + hx, g.y, g.z + hz, 0, g.r, 0); } else m4Compose(this.mat, g.x, g.y, g.z, 0, g.r, 0);
    R.draw(m, this.mat, { tint: g.ok ? [0.4, 1.6, 0.5] : [1.8, 0.4, 0.3], alpha: 0.5, emit: g.ok ? [0, 0.15, 0] : [0.2, 0, 0] });
  }
  placeGhost(pl, st, it) {
    const g = this.ghost; if (!g || !g.show) return; if (!g.ok) { G.ui.notify(g.msg || '設置できません'); return; }
    const t = it.s, id = 's' + uid(9), mat = matOf(t);
    if (g.convert) { const w = this.st.get(g.convert); if (!w || partOf(w.t) !== 'wall') { G.ui.notify('壁が見つかりません'); return; } // v11.6：壁を出入口に作りかえて、ドアをはめる
      const oldT = w.t; G.game.netStructUpdate(g.convert, { t: `${matOf(w.t)}_doorframe` }); this.dirty.add(oldT); Inv.removeStack(pl.inv, st.u, 1);
      if (partOf(t) === 'door') G.game.netStruct(id, { t, x: w.x, y: w.y, z: w.z, r: w.r, hp: mat ? MATS[mat].hp : 600, pt: G.game.now(), by: G.code });
      pl.addXp(1.5); G.game.saveSoon(); G.audio && G.audio.play('build'); G.ui.notify(partOf(t) === 'door' ? '🚪 壁をドアにした（✋／Eで開け閉め）' : '🚪 壁を出入口にした'); return; }
    const d = { t, x: +g.x.toFixed(3), y: +g.y.toFixed(3), z: +g.z.toFixed(3), r: +g.r.toFixed(4), hp: mat ? MATS[mat].hp : 600, pt: G.game.now(), by: G.code };
    if (CONTAINER[t]) d.inv = []; if (t === 'lamp') d.on = true; if (WILDPROOF.has(t)) d.pfw = 1;
    if (t === 'bag' || t === 'bed') d.name = `${G.player.name}の${t === 'bag' ? '寝袋' : 'ベッド'}`; if (t === 'tekport') d.name = `${G.player.name}のテレポーター${[...this.st.values()].filter(q => q.t === 'tekport').length + 1}`;
    Inv.removeStack(pl.inv, st.u, 1); G.game.netStruct(id, d); pl.addXp(1.5); G.game.saveSoon(); G.audio && G.audio.play('build');
  }
  demolish(id) {
    const s = this.st.get(id); if (!s) return; const r = RECIPES.find(x => x.out === 'st_' + s.t); if (s.t === 'c4') G.player.give('c4', 1);
    if (r) { for (const [k, q] of Object.entries(r.req)) { const n = Math.floor(q * 0.5); if (n > 0) G.player.give(k, n); } }
    if (s.inv && s.inv.length) this.scatterItems(s.x, s.y, s.z, s.inv); // v12.2：中身はまわりに散らばる（消えない）
    this.settleAbove(s); G.game.netStructRemove(id); G.audio && G.audio.play('break');
  }
  damage(id, dmg, size, src = null) {
    const s = this.st.get(id); if (!s || s._gone) return; if ((src === 'wild' || src === 'dino') && isWildProof(s)) return; // v12.2：ベッド・寝袋・収納箱は恐竜（野生も味方も）では壊れない
    const mat = matOf(s.t); const tier = mat ? MATS[mat].tier : 0;
    const canHurt = tier === 0 || (tier === 1 && size > 0.9) || (tier === 2 && size > 2.0) || (tier === 3 && size > 4.5);
    if (!canHurt) return; s.hp -= dmg; if (s.hp <= 0) { s._gone = true; if (s.inv && s.inv.length) this.scatterItems(s.x, s.y, s.z, s.inv); this.settleAbove(s); G.game.netStructRemove(id); G.game.broadcastNote(`🏚️ ${structName(s.t)} が破壊された`, s.x, s.z); } else G.game.netStructUpdate(id, { hp: Math.round(s.hp) });
  }
  blockingStruct(c, tp) {
    const dx = tp.x - c.x, dz = tp.z - c.z, l = Math.hypot(dx, dz) || 1; const x = c.x + dx / l * 3, z = c.z + dz / l * 3;
    let best = null, bd = 6; for (const [id, s] of this.near(x, z, 4)) { const p = partOf(s.t); if (p === 'found' || p === 'ceil' || isWildProof(s)) continue; /* ベッド・収納箱は狙わない */ const d = Math.hypot(s.x - x, s.z - z); if (d < bd) { bd = d; best = id; } } return best;
  }
  toggleDoor(id) { const s = this.st.get(id); if (!s) return; G.game.netStructUpdate(id, { open: !s.open }); G.audio && G.audio.play('door'); }
  // ---------- ステーション ----------
  // ===== v11：作業台のクラフト（ホストが進める・全員に同期） =====
  // 動いているか：鍛冶台・すり鉢・TEKレプリケーターは常に／料理鍋は火が必要／ファブリケーター・工業用精錬炉は電源オン＋ガソリンか電気／化学実験台は電気
  stationState(s) {
    const t = s.t; if (t === 'smithy' || t === 'mortar' || t === 'replicator') return { run: true };
    const pw = ELEC.has(t) && this.powered(s);
    if (t === 'chem') return pw ? (s.on ? { run: true } : { run: false, why: '電源がオフ' }) : { run: false, why: '電気が来ていない（30m以内に動いている発電機）' };
    if (!s.on) return { run: false, why: t === 'cookpot' ? '火が点いていない' : '電源がオフ' };
    if (pw || (s.fuelT || 0) > 0 || this.hasFuel(s)) return { run: true, pw };
    return { run: false, why: t === 'cookpot' ? '燃料（木材・わら）がない' : '燃料（ガソリン）か電気がない' };
  }
  // 素材：作業台の中を先に使い、足りない分は作る人の持ち物から（paid＝その人が先に出した分）
  hostCraftReq(e) {
    const s = this.st.get(e.id), r = RECIPES[e.ri], paid = e.paid || {}, refund = (o) => { const list = Object.entries(o).filter(([, q]) => q > 0); if (!list.length) return; if (e.from === G.code) for (const [id, q] of list) G.player.give(id, q); else G.game.sendTo(e.from, { t: 'refund', items: o }); };
    if (!s || !r || !stationMatch(s.t, r)) { refund(paid); return; }
    { const stt = this.stationState(s); if (!stt.run) { refund(paid); const m = `⏸ 設備が止まっているので作れない：${stt.why}`; if (e.from === G.code) G.ui.notify(m); else G.game.sendTo(e.from, { t: 'note', m }); return; } } // v12.2：燃料・電気が動いている時だけ
    let n = Math.max(0, Math.min(99, e.n | 0)); for (const [id, q] of Object.entries(r.req)) n = Math.min(n, Math.floor((Inv.count(s.inv, id) + (paid[id] || 0)) / q));
    const back = { ...paid };
    if (n > 0) for (const [id, q] of Object.entries(r.req)) { const need = q * n, fromSt = Math.min(need, Inv.count(s.inv, id)), fromP = need - fromSt; if (fromSt) Inv.removeItem(s.inv, id, fromSt); back[id] = (back[id] || 0) - fromP; }
    refund(back); if (!n) { if (e.from === G.code) G.ui.notify('素材が足りません'); else G.game.sendTo(e.from, { t: 'note', m: '素材が足りません' }); return; }
    const T = Math.max(0.5, r.t / Math.max(0.2, e.mul || 1) / (STATION_SPEED[s.t] || 1));
    (s.cq || (s.cq = [])).push({ ri: e.ri, out: r.out, n, t: T, T, by: e.from, xp: r.xp || 0 });
    G.game.netStructUpdate(e.id, { inv: Inv.serialize(s.inv), cq: s.cq });
  }
  // 取り消し：まだ作っていない分の素材は作業台の中へ戻す
  hostCraftCancel(e) {
    const s = this.st.get(e.id); if (!s || !s.cq || !s.cq[e.k]) return; const q = s.cq.splice(e.k, 1)[0], r = RECIPES[q.ri];
    if (r) for (const [id, n] of Object.entries(r.req)) { const tot = n * q.n; const full = s.inv.length >= (CONTAINER[s.t] || 60) && !s.inv.some(x => x.id === id); if (full) this.dropItems(s.x, s.y + 1, s.z, [Inv.newStack(id, tot)], 'item'); else Inv.addItem(s.inv, id, tot); }
    G.game.netStructUpdate(e.id, { inv: Inv.serialize(s.inv), cq: s.cq });
  }
  // できあがり：作業台の中へ（いっぱいなら作業台の前に袋で落とす）。経験値は作った人へ
  craftDone(id, s, q) {
    const r = RECIPES[q.ri]; if (!r) return; const full = s.inv.length >= (CONTAINER[s.t] || 60) && !s.inv.some(x => x.id === r.out && x.q + r.q <= (item(r.out).st || 1));
    if (full) this.dropItems(s.x + Math.sin(s.r || 0) * 1.4, s.y + 1, s.z + Math.cos(s.r || 0) * 1.4, [Inv.newStack(r.out, r.q)], 'item'); else Inv.addItem(s.inv, r.out, r.q);
    if (q.by === G.code) G.player.addXp(q.xp); else if (q.by) G.game.sendTo(q.by, { t: 'craftXp', xp: q.xp, out: r.out });
    G.game.netFx('craftDone', { x: s.x, y: s.y + 1.2, z: s.z }, [r.out]);
  }
  addToStation(id, out, q) { const s = this.st.get(id); if (!s) { G.player.give(out, q); return; } Inv.addItem(s.inv, out, q); G.game.netStructUpdate(id, { inv: Inv.serialize(s.inv) }); }
  canLight(s) { return !!FUEL[s.t] || s.t === 'torchstand' || NEEDPOW.has(s.t); }
  // v11：30m以内に、動いている発電機があるか（クライアントでも同期された on/fuelT で判定できる）
  powered(s0) { if (!ELEC.has(s0.t)) return false; for (const [, g] of this.near(s0.x, s0.z, POW_R)) if (g.t === 'gen' && g.on && (g.fuelT || 0) > 0 && Math.hypot(g.x - s0.x, g.z - s0.z) < POW_R && Math.abs(g.y - s0.y) < 20) return true; return false; }
  hasFuel(s) { const f = FUEL[s.t]; if (!f) return true; return (s.fuelT || 0) > 0 || s.inv.some(x => f.includes(x.id)); }
  stationOn(s) { return s.t === 'mortar' || s.t === 'smithy' ? true : !!s.on; }
  // v11：動いている作業台・炉の演出（炎・火花・光・作業の音）。近く（45m）だけ
  fxTick(dt) {
    const p = G.player; if (!p) return; this.fxT = (this.fxT || 0) + dt; if (this.fxT < 0.12) return; const step = this.fxT; this.fxT = 0;
    for (const [, s] of this.near(p.pos.x, p.pos.z, 45)) {
      const busy = s.cq && s.cq.length && !s.idle, d = Math.hypot(s.x - p.pos.x, s.z - p.pos.z); if (d > 45) continue; s._sT = (s._sT || 0) - step; const snd = (k, every, v = 0.7) => { if (s._sT <= 0) { s._sT = every; G.audio && G.audio.play3d && G.audio.play3d(k, s.x, s.y + 1, s.z, v); } };
      const top = (boxesOf(s.t)[0] || [0, 0, 0, 1])[3];
      if ((s.t === 'iforge' || s.t === 'forge') && s.on && ((s.fuelT || 0) > 0 || s.pw)) { for (let k = 0; k < (s.t === 'iforge' ? 3 : 1); k++) G.fx.p(s.x + rnd(-0.5, 0.5), s.y + top, s.z + rnd(-0.5, 0.5), rnd(-0.2, 0.2), rnd(1.5, 3), rnd(-0.2, 0.2), rnd(1.5, 3), [0.3, 0.29, 0.28], 0.35, rnd(0.4, 0.8), false, -0.2); if (Math.random() < 0.5) G.fx.p(s.x + rnd(-0.3, 0.3), s.y + 0.7, s.z + (s.t === 'iforge' ? 1.25 : 0.6), rnd(-0.5, 0.5), rnd(0.5, 1.6), rnd(0.2, 0.8), 0.5, [1, 0.6, 0.15], 1, 0.06, true, 3); snd('furnace', s.t === 'iforge' ? 2.2 : 3.2, 0.6); }
      else if (s.t === 'igrill' && s.on && ((s.fuelT || 0) > 0 || s.pw)) { if (Math.random() < 0.6) G.fx.p(s.x + rnd(-0.7, 0.7), s.y + 0.95, s.z + rnd(-0.4, 0.4), 0, rnd(0.6, 1.2), 0, 1.2, [0.85, 0.85, 0.85], 0.25, 0.3, false, -0.2); snd('sizzle', 2.6, 0.5); }
      else if (s.t === 'gen' && s.on && (s.fuelT || 0) > 0) { if (Math.random() < 0.5) G.fx.p(s.x + 0.55, s.y + 1.35, s.z - 0.2, rnd(-0.1, 0.1), rnd(0.8, 1.4), rnd(-0.1, 0.1), 1.4, [0.35, 0.35, 0.35], 0.3, 0.25, false, -0.2); snd('hum', 1.4, 0.35); }
      else if (s.t === 'tekport' && (s.tpVt || 0) > G.game.now()) { const rem = s.tpVt - G.game.now(); if (rem < 15000) { const f = Math.max(0.12, Math.min(1, rem / 11000)); // v11.3：転送後の排熱（v11.6：見た目だけ・15秒）
          for (let k = 0; k < 6; k++) { if (Math.random() > 0.35 + f * 0.5) continue; const a = k / 6 * Math.PI * 2; G.fx.p(s.x + Math.sin(a) * 2.85, s.y + 1.8, s.z + Math.cos(a) * 2.85, Math.sin(a) * rnd(0.2, 0.8), rnd(1.5, 3.5) * f + 0.5, Math.cos(a) * rnd(0.2, 0.8), rnd(1, 2), [0.88, 0.92, 0.96], 0.35 * f + 0.1, rnd(0.25, 0.55)); }
          if (Math.random() < 0.3 * f) G.fx.p(s.x + rnd(-2, 2), s.y + 0.4, s.z + rnd(-2, 2), 0, rnd(0.3, 0.8), 0, 0.6, [1, 0.55, 0.25], 0.8, 0.06, true); if (rem > 11000) snd('tpvent', 8, 0.7); } }
      if (!busy) continue;
      if (s.t === 'smithy') { if (s._sT <= 0) for (let k = 0; k < 6; k++) G.fx.p(s.x + rnd(-0.2, 0.2), s.y + top + 0.05, s.z + rnd(-0.2, 0.2), rnd(-1.5, 1.5), rnd(1, 2.5), rnd(-1.5, 1.5), 0.35, [1, 0.75, 0.3], 1, 0.05, true, 6); snd('anvil', 0.95, 0.75); }
      else if (s.t === 'fab' || s.t === 'replicator') { const c = s.t === 'fab' ? [0.4, 0.85, 1] : [0.45, 1, 1]; for (let k = 0; k < 2; k++) G.fx.p(s.x + rnd(-0.5, 0.5), s.y + rnd(0.4, top), s.z + rnd(-0.4, 0.4), rnd(-0.6, 0.6), rnd(0.2, 1), rnd(-0.6, 0.6), 0.4, c, 1, 0.05, true); snd('hum', 1.6, 0.55); }
      else if (s.t === 'chem' || s.t === 'mortar' || s.t === 'cookpot') { if (Math.random() < 0.7) G.fx.p(s.x + rnd(-0.6, 0.6), s.y + top + 0.1, s.z + rnd(-0.2, 0.2), 0, rnd(0.3, 0.8), 0, 0.9, s.t === 'chem' ? [0.5, 1, 0.6] : [0.9, 0.9, 0.85], 0.6, rnd(0.04, 0.09), s.t === 'chem', -0.1); snd(s.t === 'mortar' ? 'grind' : 'bubble', 1.5, 0.5); }
    }
  }
  // v11：自動タレット（ホスト）。電気が来ていて弾があれば、40m以内の敵を0.3秒ごとに撃つ
  turretTick(dt) {
    this.turT = (this.turT || 0) + dt; if (this.turT < 0.3) return; this.turT = 0;
    for (const [, s] of this.st) {
      if (s.t !== 'turret' || !s.on || !s.pw) continue; const am = s.inv.find(x => x.id === 'bullet_a'); if (!am) continue;
      let best = null, bd = 40;
      for (const c of G.cr.list.values()) { if (c.tamed || c.dead || c.ko || c.boss || c.area !== 's') continue; const S = SPECIES[c.sp]; if (S.temper !== 'aggressive' && !(c.target && c.target.k)) continue; const d = Math.hypot(c.x - s.x, c.z - s.z); if (d < bd && Math.abs(c.y - s.y) < 30) { bd = d; best = c; } }
      if (!best) continue; const S = SPECIES[best.sp], ty = best.y + S.h * G.cr.scaleOf(best) * 0.5;
      Inv.removeStack(s.inv, am.u, 1); s._tDirty = true; s.aim = Math.atan2(best.x - s.x, best.z - s.z);
      G.cr.damage(best, 42, 0, { p: s.by, fx: s.x, fz: s.z });
      G.game.netFx('tracer', { x: s.x, y: s.y + 1.05, z: s.z }, [+best.x.toFixed(1), +ty.toFixed(1), +best.z.toFixed(1)]);
    }
  }
  tickStations(dt) { // ホスト
    this.turretTick(dt);
    this.procT += dt; if (this.procT < 1) return; const step = this.procT; this.procT = 0;
    for (const [id, s] of this.st) {
      const p = s.t; if (!CONTAINER[p] && p !== 'torchstand') continue;
      let ch = false;
      // 腐る速さ：収納箱1.0／保存箱0.25／冷蔵庫（ガソリンで動いている間）0.06（恐竜の持ち物は0.5、プレイヤーは1.0）
      const pw = ELEC.has(p) && this.powered(s); if (pw !== !!s.pw) { s.pw = pw; ch = true; } if (s._tDirty) { s._tDirty = false; ch = true; }
      if (s.cq && s.cq.length) { const q = s.cq[0]; const stt = this.stationState(s); if (stt.run) { q.t -= step; ch = true; let guard = 0; while (q.t <= 0 && guard++ < 20) { this.craftDone(id, s, q); q.n--; if (q.n > 0) q.t += q.T; else { s.cq.shift(); break; } } } if (!!s.idle !== !stt.run) { s.idle = !stt.run; ch = true; } }
      if (s.inv.length) { const cold = p === 'fridge' && s.on && ((s.fuelT || 0) > 0 || pw), spoilRate = p === 'bin' ? 0.25 : cold ? 0.06 : 1, salted = (p === 'bin' || cold) && s.inv.some(q => q.id === 'salt'); if (Inv.spoilTick(s.inv, step, spoilRate, salted)) ch = true; }
      if (this.slowProc(s, p, step)) ch = true; // v9：干し肉・肥料・畑
      if (s.on && FUEL[p] && !pw) {
        s.fuelT = (s.fuelT || 0) - step * (p === 'fridge' ? 0.25 : p === 'gen' ? 0.5 : 1); // 冷蔵庫はガソリン1つで約20分・発電機は約10分
        if (s.fuelT <= 0) { const f = s.inv.find(x => FUEL[p].includes(x.id)); if (f) { s.fuelT += item(f.id).fuel || 20; Inv.removeStack(s.inv, f.u, 1); if (f.id === 'wood' && (p === 'campfire' || p === 'cookpot')) Inv.addItem(s.inv, 'charcoal', 1); ch = true; } else { s.on = false; s.fuelT = 0; ch = true; } }
      }
      if (s.on && (FUEL[p] || NEEDPOW.has(p)) && (pw || (FUEL[p] && (s.fuelT || 0) > 0))) {
        s.prog = (s.prog || 0) + step;
        // v11：工業用精錬炉は5倍・工業用グリルは4倍の速さで、まとめて加工
        const fast = p === 'iforge' ? 5 : p === 'igrill' ? 4 : 1, fp = p === 'iforge' ? 'forge' : p === 'igrill' ? 'campfire' : p;
        const proc = fp === 'forge' ? [['metal', 2, 'ingot', 1, 5], ['oil', 3, 'gas', 5, 8]] : (fp === 'campfire' || fp === 'cookpot') ? [['rawmeat', 1, 'cookmeat', 1, 8], ['prime', 1, 'cookprime', 1, 12]] : [];
        for (const [inp, n, out, q, t] of proc) { if (inp === 'oil' && Inv.count(s.inv, 'hide') < 6) continue; if (Inv.count(s.inv, inp) >= n && s.prog >= t / fast) { const batch = fp === 'forge' ? Math.min(4 * fast, Math.floor(Inv.count(s.inv, inp) / n)) : Math.min(3 * fast, Inv.count(s.inv, inp)); if (inp === 'oil') { const b2 = Math.min(batch, Math.floor(Inv.count(s.inv, 'hide') / 6)); if (b2 <= 0) continue; Inv.removeItem(s.inv, inp, n * b2); Inv.removeItem(s.inv, 'hide', 6 * b2); Inv.addItem(s.inv, out, q * b2); } else { Inv.removeItem(s.inv, inp, n * batch); Inv.addItem(s.inv, out, q * batch); } s.prog = 0; ch = true; } }
      }
      if (ch) G.game.netStructUpdate(id, { inv: Inv.serialize(s.inv), on: !!s.on, fuelT: Math.round(s.fuelT || 0), pw: !!s.pw, ...(s.cq ? { cq: s.cq.map(q => ({ ...q, t: Math.round(q.t * 10) / 10 })), idle: !!s.idle } : {}), ...(p === 'crop' ? { grow: s.grow || 0, fz: s.fz || 0 } : {}) });
    }
    // ドロップの期限
    const now = G.game.now(); for (const [id, d] of this.drops) if (d.exp && now > d.exp) G.game.netDropRemove(id);
  }
  // ---------- ドロップ ----------
  // 地面に置くアイテムのモデル：底を地面に合わせ、小さすぎる物は見つけやすい大きさまで少し大きくする
  itemDropMesh(R, id) {
    this.itemDrops = this.itemDrops || new Map(); if (this.itemDrops.has(id)) return this.itemDrops.get(id);
    let m = null;
    try { const g = withDetail(0.9, () => buildItemModel(id)); if (g && g.vcount) {
      const mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9]; for (let i = 0; i < g.vcount; i++) for (let a = 0; a < 3; a++) { const v = g.p[i * 3 + a]; if (v < mn[a]) mn[a] = v; if (v > mx[a]) mx[a] = v; }
      const size = Math.max(mx[0] - mn[0], mx[1] - mn[1], mx[2] - mn[2]) || 0.1, it = item(id), tgt = it.cat === 'struct' ? 0.7 : clamp(size * 1.6, 0.32, 1.1), s = tgt / size;
      for (let i = 0; i < g.vcount; i++) { g.p[i * 3] = (g.p[i * 3] - (mn[0] + mx[0]) / 2) * s; g.p[i * 3 + 1] = (g.p[i * 3 + 1] - mn[1]) * s; g.p[i * 3 + 2] = (g.p[i * 3 + 2] - (mn[2] + mx[2]) / 2) * s; }
      m = R.mesh(g); } } catch (e) { console.warn('drop model', id, e); }
    this.itemDrops.set(id, m); return m;
  }
  // v9：時間で進む加工（燃料いらず）。保存箱：焼いた肉＋保存塩→干し肉／コンポスト箱：腐った肉2＋わら4→肥料／畑：肥料でベリーが育つ
  slowProc(s, p, step) {
    if (p !== 'bin' && p !== 'compost' && p !== 'crop') return false; const C = Inv.count; s.prog2 = (s.prog2 || 0) + step;
    if (p === 'bin') { if (s.prog2 < 40) return false; s.prog2 = 0; for (const [inp, out] of [['cookprime', 'primejerky'], ['cookmeat', 'jerky']]) if (C(s.inv, inp) >= 1 && C(s.inv, 'salt') >= 1 && C(s.inv, 'fiber') >= 1) { Inv.removeItem(s.inv, inp, 1); Inv.removeItem(s.inv, 'salt', 1); Inv.removeItem(s.inv, 'fiber', 1); Inv.addItem(s.inv, out, out === 'jerky' ? 2 : 1); return true; } return false; }
    if (p === 'compost') { if (s.prog2 < 45) return false; s.prog2 = 0; if (C(s.inv, 'spoiled') >= 2 && C(s.inv, 'thatch') >= 4) { Inv.removeItem(s.inv, 'spoiled', 2); Inv.removeItem(s.inv, 'thatch', 4); Inv.addItem(s.inv, 'fertilizer', 1); return true; } return false; }
    if (p === 'crop') { if (s.prog2 < 60) return false; s.prog2 = 0; if (!(s.fz > 0)) { if (C(s.inv, 'fertilizer') < 1) { if (s.grow) { s.grow = 0; return true; } return false; } Inv.removeItem(s.inv, 'fertilizer', 1); s.fz = 4; }
      if (s.inv.length >= CONTAINER.crop) return false; s.fz--; s.grow = 1; for (let k = 0; k < 3; k++) Inv.addItem(s.inv, ['mejo', 'mejo', 'tinto', 'amar', 'azul'][Math.floor(Math.random() * 5)], 2 + Math.floor(Math.random() * 3)); return true; }
    return false;
  }
  // v9：近く（2m以内）にある自分のアイテムバッグに入れてまとめる
  mergeDrop(x, z, stacks, owner, exclude = null) {
    let best = null, bd = 2; for (const [id, d] of this.drops) { if (d.kind !== 'item' || d.own !== owner || !d.items || id === exclude) continue; const q = Math.hypot(d.x - x, d.z - z); if (q < bd) { bd = q; best = id; } }
    if (!best) return false; const d = this.drops.get(best); for (const st of stacks) Inv.addStack(d.items, st);
    d.exp = Math.max(d.exp || 0, G.game.now() + 600000); d.bump = G.game.now(); G.net.db.update(G.net.wp('drops/' + best), { items: Inv.serialize(d.items), exp: d.exp, bump: d.bump }); G.audio && G.audio.play('pickup', 0.6); return true;
  }
  // v12.2：収納箱が壊れた・解体された時、中身を消さずにまわり（1.5〜3m）へ散らばらせる（30分残る）。20枠以上はまとめて回収できる光る袋も
  scatterItems(x, y, z, stacks) {
    const list = stacks.filter(s => s && s.q > 0); if (!list.length) return; const LIFE = 1800000;
    const loose = list.length >= 20 ? list.slice(0, 6) : list, rest = list.length >= 20 ? list.slice(6) : [], n = loose.length;
    loose.forEach((st, i) => { const a = (i / n) * Math.PI * 2 + rnd(-0.3, 0.3), r = rnd(1.5, 3); this.dropItems(x + Math.sin(a) * r, y + 0.2, z + Math.cos(a) * r, [st], 'item', '', '', { from: [x, y + 1.1, z], life: LIFE }); });
    if (rest.length) this.dropItems(x, y + 0.2, z, rest, 'chest', '収納箱の中身', '', { from: [x, y + 1.3, z], life: LIFE });
  }
  dropItems(x, y, z, stacks, kind = 'item', name = '', owner = '', o = null) {
    const isEgg = (s) => kind !== 'nest' && (s.id === 'fegg' || (item(s.id) || {}).fert); const eggs = stacks.filter(isEgg); const rest = stacks.filter(s => !isEgg(s));
    for (const e of eggs) if (e.x) { G.game.placeEgg({ ...e.x, owner: e.x.owner || G.code, x, y: G.player.groundAt(x, z, y + 1), z }); if (e.x.size === 'l' && SPECIES_INCUB(e.x.sp)) G.ui.notify(`${item(e.id).n}を置いた：80〜90℃で孵化します（焚き火10〜15個かエアコンで囲む）`); }
    if (!rest.length) return;
    const id = 'd' + uid(9); const gy = Math.max(G.world.groundH(x, z), this.groundAt(x, z, y + 0.5));
    const life = o && o.life ? o.life : kind === 'bag' ? 1800000 : kind === 'stash' ? 6 * 3600000 : kind === 'supply' ? 900000 : kind === 'nest' ? 1200000 : 600000;
    // v9：落とした瞬間は手元（や死んだ場所の少し上）から重力で落ちて、地面で小さく跳ねる（見た目だけ。位置は最初から着地点）
    const from = o && o.from ? { fx: +o.from[0].toFixed(2), fy: +o.from[1].toFixed(2), fz: +o.from[2].toFixed(2) } : kind === 'bag' || kind === 'chest' || kind === 'stash' || kind === 'item' || kind === 'loot' ? { fx: +x.toFixed(2), fy: +(gy + 1.3).toFixed(2), fz: +z.toFixed(2) } : {};
    G.game.netDrop(id, { x: +x.toFixed(2), y: +gy.toFixed(2), z: +z.toFixed(2), kind, name, ...(owner ? { own: owner } : {}), items: Inv.serialize(rest), exp: G.game.now() + life, ry: Math.random() * 6, t0: G.game.now(), ...from, ...(o && o.lay && !eggs.length ? { lay: o.lay } : {}) });
  }
}
