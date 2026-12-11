// プロシージャルモデル（恐竜・人・構造物・資源）
import { Geo, MAT, M } from './engine/geom.js';
import { m4, m4Compose, m4Mul, mulberry32, hexToRgb } from './engine/math.js';
import { MATS } from './data/items.js';
import { shade, MP } from './creatureModels.js';
export { buildCreature, humanBones, buildHumanoid, buildPlayer, buildPerson, normLook, LOOK_OPT, DEFAULT_LOOK, shade, MP as MODEL_PARAMS } from './creatureModels.js';
export { buildNode, buildDecor, buildLandmark } from './nature.js';

const PI = Math.PI, H = PI / 2;

// ==================== リグ ====================
export class Rig {
  constructor(bones) { // bones: [{p, o:[x,y,z]}]
    this.b = bones; this.n = bones.length; this.rot = new Float32Array(this.n * 3); this.off = new Float32Array(this.n * 3);
    this.mats = new Float32Array(Math.max(this.n, 1) * 16); this._l = m4(); this._w = m4();
    const depth = (i) => { let d = 0, q = i; while (bones[q].p >= 0 && d < 64) { q = bones[q].p; d++; } return d; };
    this.order = bones.map((_, i) => i).sort((a, b) => depth(a) - depth(b));
  }
  reset() { this.rot.fill(0); this.off.fill(0); }
  compute() {
    const L = this._l, M = this.mats;
    for (let j = 0; j < this.n; j++) {
      const i = this.order[j], bn = this.b[i], r = this.rot, o = this.off;
      m4Compose(L, bn.o[0] + o[i * 3], bn.o[1] + o[i * 3 + 1], bn.o[2] + o[i * 3 + 2], r[i * 3], r[i * 3 + 1], r[i * 3 + 2]);
      if (bn.p < 0) M.set(L, i * 16); else { m4Mul(this._w, M.subarray(bn.p * 16, bn.p * 16 + 16), L); M.set(this._w, i * 16); }
    }
    return M;
  }
  bone(i) { return this.mats.subarray(i * 16, i * 16 + 16); }
}

// ==================== 恐竜モデル ====================
export function buildHeld(mdl) {
  const g = new Geo(), wood = 0x7a5232, st = 0x8d8d88, mt = 0x9aa3aa;
  const handle = (len = 0.7) => g.box(0.05, 0.05, len, wood, { z: len / 2 - 0.1 });
  switch (mdl) {
    case 'pick': handle(); g.box(0.06, 0.08, 0.5, st, { z: 0.55, ry: 0, rx: 0, y: 0 }).box(0.5, 0.07, 0.07, st, { z: 0.55 }); break;
    case 'pickm': handle(); g.box(0.55, 0.06, 0.06, mt, { z: 0.55 }); break;
    case 'axe': handle(); g.box(0.04, 0.22, 0.18, st, { z: 0.55, y: 0.08 }); break;
    case 'axem': handle(); g.box(0.04, 0.26, 0.2, mt, { z: 0.55, y: 0.1 }); break;
    case 'sickle': handle(0.4); g.box(0.03, 0.04, 0.35, mt, { z: 0.35, y: 0.15, rx: -1.0 }); break;
    case 'torch': handle(0.6); g.ellipsoid(0.07, 0.09, 0.07, 0x3a2a1a, { z: 0.5 }); break;
    case 'spear': g.box(0.04, 0.04, 1.8, wood, { z: 0.5 }); g.cyl(0.05, 0.0, 0.25, st, { z: 1.4, rx: H }, 0, 4); break;
    case 'club': g.cyl(0.04, 0.09, 0.8, wood, { z: -0.1, rx: H }, 0, 6); break;
    case 'sword': g.box(0.12, 0.04, 0.04, 0x5a3a20, { z: 0.05 }); g.box(0.07, 0.015, 0.9, mt, { z: 0.55 }); break;
    case 'skin': g.ellipsoid(0.1, 0.14, 0.08, 0x8b5a2b, { z: 0.1 }); break;
    case 'sling': g.box(0.03, 0.2, 0.03, wood, { z: 0.05, y: 0.08 }).box(0.2, 0.03, 0.03, wood, { z: 0.05, y: 0.18 }); break;
    case 'bow': for (let k = -3; k <= 3; k++) g.box(0.03, 0.18, 0.03, wood, { y: k * 0.17, z: 0.1 + Math.cos(k / 3 * 1.2) * 0.12 - 0.05, rx: -k * 0.12 }); break;
    case 'xbow': g.box(0.07, 0.07, 0.7, wood, { z: 0.25 }).box(0.7, 0.04, 0.05, mt, { z: 0.5 }); break;
    case 'pistol': g.box(0.05, 0.14, 0.06, wood, { y: -0.05 }).box(0.05, 0.06, 0.3, mt, { z: 0.12, y: 0.04 }); break;
    case 'rifle': g.box(0.06, 0.08, 1.2, wood, { z: 0.3 }).box(0.04, 0.04, 0.6, mt, { z: 0.7, y: 0.05 }).box(0.05, 0.05, 0.25, 0x222222, { y: 0.11, z: 0.3 }); break;
    case 'ar': g.box(0.07, 0.12, 0.8, 0x2a2a2a, { z: 0.25 }).box(0.06, 0.2, 0.08, 0x2a2a2a, { y: -0.12, z: 0.2 }).box(0.04, 0.04, 0.4, 0x444444, { z: 0.75, y: 0.03 }); break;
    case 'bola': g.ellipsoid(0.06, 0.06, 0.06, st, { z: 0.1 }); break;
    case 'struct': g.box(0.25, 0.25, 0.25, 0xa08060, { z: 0.15 }); break;
    case 'food': g.ellipsoid(0.08, 0.08, 0.08, 0xa03030, { z: 0.1 }); break;
    default: return null;
  }
  return g;
}

// ==================== 資源ノード ====================
const TROPHY_SZ = { raptor: 0.7, carno: 0.9, rex: 1.15, allo: 1.0, spino: 1.1, giga: 1.25, saber: 0.75, direwolf: 0.7, sarco: 0.95, mega: 1.0, mosa: 1.2, thyla: 0.72, bary: 0.95, yuty: 1.1, dunkle: 1.05 };
function buildTrophy(g, sp) {
  const k = TROPHY_SZ[sp] || 1, gold = 0xc9a03a, bone = 0xe9dfc4, wood = 0x5a3a20;
  g.cyl(0.5, 0.55, 0.35, 0x4a4640, { y: 0.17 }, 0, 18); g.cyl(0.42, 0.45, 0.1, gold, { y: 0.39 }, 0, 18); g.cyl(0.14, 0.2, 0.25, wood, { y: 0.56 }, 0, 12);
  const y = 0.72; // 頭骨
  if (sp === 'saber' || sp === 'direwolf') {
    g.ellipsoid(0.2 * k, 0.17 * k, 0.24 * k, bone, { y: y + 0.12 * k }, 0, 16, 12); g.tube([[0, y + 0.08 * k, 0.12 * k], [0, y + 0.04 * k, 0.38 * k]], [0.13 * k, 0.07 * k], bone, null, 0, 12);
    for (const s of [-1, 1]) { g.ellipsoid(0.05 * k, 0.045 * k, 0.03 * k, 0x1a1410, { x: s * 0.1 * k, y: y + 0.17 * k, z: 0.16 * k }, 0, 10, 8); if (sp === 'saber') g.tube([[s * 0.06 * k, y, 0.3 * k], [s * 0.065 * k, y - 0.22 * k, 0.32 * k]], [0.025 * k, 0.004], bone, null, 0, 8); }
  } else if (sp === 'mega' || sp === 'mosa') {
    g.ellipsoid(0.22 * k, 0.2 * k, 0.32 * k, 0x8a9aa0, { y: y + 0.15 * k }, 0, 16, 12); g.ellipsoid(0.2 * k, 0.07 * k, 0.24 * k, 0xe8e4dc, { y: y + 0.02 * k, z: 0.1 * k }, 0, 16, 8);
    for (let i = 0; i < 9; i++) { const a = (i / 8 - 0.5) * 2.4; g.cyl(0.022 * k, 0.002, 0.08 * k, 0xffffff, { x: Math.sin(a) * 0.17 * k, y: y + 0.07 * k, z: 0.1 * k + Math.cos(a) * 0.2 * k, rx: Math.PI }, 0, 6); }
  } else {
    g.ellipsoid(0.17 * k, 0.2 * k, 0.24 * k, bone, { y: y + 0.18 * k, z: -0.05 * k }, 0, 16, 12, 0, null, 0.06);
    g.tube([[0, y + 0.16 * k, 0.1 * k], [0, y + 0.1 * k, 0.32 * k], [0, y + 0.06 * k, 0.5 * k]], [[0.15 * k, 0.15 * k], [0.13 * k, 0.11 * k], [0.08 * k, 0.07 * k]], bone, null, 0, 14);
    g.tube([[0, y + 0.0, 0.0], [0, y - 0.03 * k, 0.25 * k], [0, y - 0.04 * k, 0.45 * k]], [[0.13 * k, 0.05 * k], [0.11 * k, 0.04 * k], [0.06 * k, 0.03 * k]], bone, null, 0, 12);
    for (const s of [-1, 1]) { g.ellipsoid(0.055 * k, 0.06 * k, 0.05 * k, 0x1a1410, { x: s * 0.12 * k, y: y + 0.24 * k, z: 0.06 * k }, 0, 10, 8); g.ellipsoid(0.04 * k, 0.05 * k, 0.07 * k, 0x2a2018, { x: s * 0.1 * k, y: y + 0.16 * k, z: 0.27 * k }, 0, 10, 8);
      for (let i = 0; i < 6; i++) g.cyl(0.018 * k, 0.002, 0.07 * k, 0xfff8e8, { x: s * (0.1 - i * 0.01) * k, y: y + 0.04 * k, z: (0.14 + i * 0.065) * k, rx: Math.PI }, 0, 6); }
    if (sp === 'carno') for (const s of [-1, 1]) g.tube([[s * 0.1 * k, y + 0.32 * k, 0.02 * k], [s * 0.2 * k, y + 0.45 * k, 0.0]], [0.04 * k, 0.006], bone, null, 0, 8);
    if (sp === 'spino') g.ellipsoid(0.03 * k, 0.1 * k, 0.14 * k, 0xa8442a, { y: y + 0.36 * k, z: 0.05 * k }, 0, 10, 8);
  }
  g.ellipsoid(0.42, 0.012, 0.42, gold, { y: 0.345 }, 0, 18, 3, 0.4);
}
export function buildStructure(t) {
  const g = new Geo(); if (t.startsWith('trophy_')) { buildTrophy(g, t.slice(7)); return g; }
  const [mat, part] = t.includes('_') ? t.split('_') : [null, t];
  if (mat && MATS[mat]) {
    const c = MATS[mat].col, d = shade(c, 0.78), l = shade(c, 1.12);
    const SM = { wood: M(MAT.WOODX, 0.55), stone: M(MAT.STONE, 0.6), metal: M(MAT.METAL, 0.45), thatch: M(MAT.THATCH, 0.4) };
    const rnd = (k) => { const x = Math.sin(k * 127.1 + w0 * 3.7) * 43758.5; return x - Math.floor(x); }; let w0 = 1;
    // 板・石積み・金属パネル・わら束を「重ならない部品」で組む（面が重なってチラつかないように）
    const plank = (w, h, d2, o) => {
      const oy = o.y || 0, ox = o.x || 0; w0 += w * 3 + h; g.mat = SM[mat];
      if (mat === 'wood') {
        const n = Math.max(1, Math.round(h / 0.42)), ph = h / n; g.box(w * 0.97, h * 0.985, d2 * 0.8, shade(c, 0.6), o);
        for (let k = 0; k < n; k++) g.box(w * (0.99 + rnd(k) * 0.01), ph - 0.03, d2 * (0.9 + rnd(k + 9) * 0.1), shade(c, 0.88 + rnd(k + 3) * 0.2), { ...o, y: oy - h / 2 + (k + 0.5) * ph });
        g.mat = M(MAT.WOODY, 0.6); for (const sx of [-1, 1]) if (w > 1.5) g.box(0.14, h * 0.995, d2 * 1.12, shade(c, 0.75), { ...o, x: ox + sx * (w / 2 - 0.12) });
        g.mat = M(MAT.METAL, 0.8); if (w > 1.5) for (const sx of [-1, 1]) for (let k = 0; k < n; k += 2) for (const sz of [-1, 1]) g.cyl(0.03, 0.025, 0.03, 0x3a3634, { ...o, x: ox + sx * (w / 2 - 0.12), y: oy - h / 2 + (k + 0.5) * ph, z: (o.z || 0) + sz * d2 * 0.56, rx: Math.PI / 2 * sz }, 0, 5);
      } else if (mat === 'stone') {
        const n = Math.max(1, Math.round(h / 0.45)), ph = h / n; g.box(w * 0.98, h * 0.99, d2 * 0.82, 0x6e6a62, o);
        for (let r = 0; r < n; r++) { const cols = Math.max(1, Math.round(w / 0.7)), bw = w / cols, off = r % 2 ? bw * 0.5 : 0; for (let k = -1; k <= cols; k++) { let x0 = -w / 2 + k * bw + off, x1 = x0 + bw; x0 = Math.max(x0, -w / 2); x1 = Math.min(x1, w / 2); if (x1 - x0 < 0.12) continue; g.box(x1 - x0 - 0.035, ph - 0.035, d2 * (0.92 + rnd(r * 9 + k) * 0.1), shade(c, 0.85 + rnd(r * 5 + k) * 0.28), { ...o, x: ox + (x0 + x1) / 2, y: oy - h / 2 + (r + 0.5) * ph }); } }
      } else if (mat === 'metal') {
        g.box(w, h, d2 * 0.9, shade(c, 0.92), o);
        for (const sz of [-1, 1]) { const z = (o.z || 0) + sz * d2 * 0.47; g.box(w * 0.98, 0.1, 0.04, l, { ...o, y: oy + h / 2 - 0.08, z }); g.box(w * 0.98, 0.1, 0.04, l, { ...o, y: oy - h / 2 + 0.08, z }); if (h > 1.5) g.box(w * 0.98, 0.08, 0.04, l, { ...o, z });
          for (let k = 0; k < Math.round(w / 0.5); k++) for (const yy of [oy + h / 2 - 0.08, oy - h / 2 + 0.08]) g.ellipsoid(0.03, 0.03, 0.02, 0x8a8a88, { ...o, x: ox - w / 2 + (k + 0.5) * w / Math.round(w / 0.5), y: yy, z: z + sz * 0.025 }, 0, 5, 3); }
      } else { // わら
        g.box(w * 0.97, h * 0.98, d2 * 0.7, shade(c, 0.75), o); const n = Math.max(1, Math.round(h / 0.32)), ph = h / n;
        for (let k = 0; k < n; k++) for (const sz of [-1, 1]) g.tube([[-w / 2, 0, 0], [w / 2, 0, 0]].map(([x]) => [ox + x * 0.99, oy - h / 2 + (k + 0.5) * ph, (o.z || 0) + sz * d2 * 0.32]), [ph * 0.55, ph * 0.55], shade(c, 0.9 + rnd(k) * 0.2), null, 0, 6);
      }
      g.mat = 0;
    };
    const deck = (y) => { // 床・天井の表面
      g.mat = SM[mat];
      if (mat === 'wood') { g.mat = M(MAT.WOODZ, 0.55); for (let k = 0; k < 10; k++) g.box(0.29, 0.1, 2.99, shade(c, 0.86 + rnd(k) * 0.22), { x: -1.5 + (k + 0.5) * 0.3, y: y - 0.05 }); }
      else if (mat === 'stone') { for (let i = 0; i < 4; i++) for (let k = 0; k < 4; k++) g.box(0.72, 0.1 + rnd(i * 4 + k) * 0.02, 0.72, shade(c, 0.86 + rnd(i * 7 + k) * 0.25), { x: -1.125 + i * 0.75, y: y - 0.055, z: -1.125 + k * 0.75 }); }
      else if (mat === 'metal') { g.box(3, 0.1, 3, shade(c, 0.95), { y: y - 0.05 }); for (const t of [-1, 0, 1]) { g.box(3, 0.03, 0.08, l, { y: y + 0.012, z: t * 1.0 }); for (let k = 0; k < 6; k++) g.ellipsoid(0.03, 0.02, 0.03, 0x8a8a88, { x: -1.25 + k * 0.5, y: y + 0.03, z: t * 1.0 }, 0, 5, 3); } }
      else { g.box(3, 0.1, 3, c, { y: y - 0.05 }); for (let k = 0; k < 9; k++) g.tube([[-1.5, y + 0.01, -1.33 + k * 0.33], [1.5, y + 0.01, -1.33 + k * 0.33]], [0.09, 0.09], shade(c, 0.9 + rnd(k) * 0.2), null, 0, 5); }
      g.mat = 0;
    };
    switch (part) {
      case 'found': g.mat = mat === 'wood' ? M(MAT.WOODY, 0.7) : SM[mat]; g.box(3, 1.5, 3, d, { y: -0.85 }); g.mat = 0; deck(0); break;
      case 'wall': plank(3, 3, 0.3, { y: 1.5 }); break;
      case 'window': plank(3, 1.0, 0.3, { y: 0.5 }); plank(3, 0.8, 0.3, { y: 2.6 }); plank(0.9, 1.2, 0.3, { x: -1.05, y: 1.6 }); plank(0.9, 1.2, 0.3, { x: 1.05, y: 1.6 }); break;
      case 'doorframe': plank(0.9, 3, 0.3, { x: -1.05, y: 1.5 }); plank(0.9, 3, 0.3, { x: 1.05, y: 1.5 }); plank(1.2, 0.6, 0.3, { y: 2.7 }); break;
      case 'door': { g.mat = mat === 'wood' || mat === 'thatch' ? M(MAT.WOODY, 0.5) : SM[mat]; for (let k = 0; k < 4; k++) g.box(0.29, 2.4, 0.1, shade(c, 0.88 + rnd(k) * 0.2), { x: 0.15 + k * 0.3, y: 1.2 }); g.mat = M(MAT.WOODX, 0.6); for (let k = 0; k < 3; k++) g.box(1.16, 0.12, 0.05, d, { x: 0.6, y: 0.4 + k * 0.8, z: 0.075 }); g.mat = M(MAT.METAL, 0.7); g.cyl(0.04, 0.04, 0.14, 0x3a3634, { x: 1.04, y: 1.2, z: 0.1, rx: Math.PI / 2 }, 0, 6); g.ellipsoid(0.06, 0.06, 0.04, 0x4a4644, { x: 1.04, y: 1.2, z: 0.17 }, 0, 6, 4); for (const y of [0.4, 2.0]) g.box(0.25, 0.08, 0.13, 0x3a3634, { x: 0.12, y }); g.mat = 0; break; }
      case 'ceil': g.mat = mat === 'wood' ? M(MAT.WOODX, 0.6) : SM[mat]; for (const z of [-1.2, 0, 1.2]) g.box(3, 0.12, 0.2, d, { y: 0.06, z }); g.mat = 0; deck(0.25); break;
      case 'ramp': { g.mat = mat === 'wood' ? M(MAT.WOODX, 0.6) : SM[mat]; g.wedge(3, 3, 3, d); for (let k = 0; k < 6; k++) g.box(2.9, 0.12, 0.42, shade(c, 0.9 + rnd(k) * 0.18), { y: (k + 0.5) / 6 * 3 + 0.08, z: 1.5 - (k + 0.5) / 6 * 3, rx: -0.785 }); g.mat = 0; break; }
      case 'pillar': g.mat = mat === 'wood' ? M(MAT.WOODY, 0.6) : SM[mat]; g.box(0.4, 2.85, 0.4, c, { y: 1.425 }); g.box(0.5, 0.15, 0.5, d, { y: 2.925 }); g.box(0.5, 0.12, 0.5, d, { y: 0.06 }); g.mat = 0; break;
      case 'gateway': plank(0.6, 6, 0.8, { x: -3.3, y: 3 }); plank(0.6, 6, 0.8, { x: 3.3, y: 3 }); plank(6.0, 0.7, 0.8, { y: 5.65 }); break;
      case 'gate': { g.mat = mat === 'wood' ? M(MAT.WOODY, 0.55) : SM[mat]; for (let k = 0; k < 20; k++) g.box(0.29, 5.6 - (k % 2) * 0.1, 0.22, shade(c, 0.86 + rnd(k) * 0.2), { x: -2.85 + k * 0.3, y: 2.8 }); g.mat = mat === 'wood' ? M(MAT.WOODX, 0.6) : SM[mat]; for (const y of [0.8, 2.8, 4.8]) for (const sz of [-1, 1]) g.box(5.95, 0.3, 0.08, d, { y, z: sz * 0.15 }); g.mat = M(MAT.METAL, 0.8); for (const y of [0.8, 2.8, 4.8]) for (let k = 0; k < 8; k++) for (const sz of [-1, 1]) g.ellipsoid(0.04, 0.04, 0.03, 0x3a3634, { x: -2.6 + k * 0.75, y, z: sz * 0.2 }, 0, 5, 3); g.mat = 0; break; }
    }
    return g;
  }
  switch (t) {
    case 'campfire': for (let k = 0; k < 8; k++) { const a = k / 8 * PI * 2; g.ellipsoid(0.18, 0.13, 0.18, 0x7a7872, { x: Math.cos(a) * 0.6, y: 0.08, z: Math.sin(a) * 0.6 }, 0, 5, 3); } g.box(0.9, 0.12, 0.14, 0x5a3a22, { y: 0.12, ry: 0.5 }).box(0.9, 0.12, 0.14, 0x5a3a22, { y: 0.15, ry: -0.6 }).box(0.9, 0.12, 0.14, 0x4a2a18, { y: 0.18, ry: 1.6 }); break;
    case 'torchstand': g.cyl(0.08, 0.06, 2.2, 0x6a4a2e, {}, 0, 6); g.cyl(0.25, 0.12, 0.25, 0x5a5a58, { y: 2.2 }, 0, 7); break;
    case 'bag': g.box(0.9, 0.12, 2.0, 0x6a7a4a, { y: 0.06 }).box(0.6, 0.12, 0.35, 0xd8d0b0, { y: 0.15, z: -0.75 }); break;
    case 'bed': g.box(1.2, 0.35, 2.2, 0x6a4a2e, { y: 0.18 }).box(1.1, 0.18, 2.1, 0xb8a878, { y: 0.44 }).box(0.8, 0.12, 0.4, 0xeae4d0, { y: 0.58, z: -0.8 }).box(1.2, 0.8, 0.12, 0x6a4a2e, { y: 0.4, z: -1.1 }); break;
    case 'box_s': g.box(1.0, 0.65, 0.7, 0x8a6036, { y: 0.32 }).box(1.04, 0.08, 0.74, 0x5a3a20, { y: 0.66 }).box(0.1, 0.14, 0.04, 0xc0a030, { y: 0.55, z: 0.37 }); break;
    case 'box_l': g.box(1.8, 1.1, 1.0, 0x7a5430, { y: 0.55 }).box(1.84, 0.1, 1.04, 0x4a3018, { y: 1.12 }).box(0.14, 0.2, 0.04, 0xc0a030, { y: 0.9, z: 0.52 }); break;
    case 'mortar': g.cyl(0.35, 0.45, 0.4, 0x8d8d88, {}, 0, 8).cyl(0.06, 0.08, 0.6, 0x9a9890, { y: 0.3, rz: 0.5 }, 0, 5); break;
    case 'cookpot': for (let k = 0; k < 6; k++) { const a = k / 6 * PI * 2; g.ellipsoid(0.2, 0.15, 0.2, 0x7a7872, { x: Math.cos(a) * 0.7, y: 0.1, z: Math.sin(a) * 0.7 }, 0, 5, 3); } g.cyl(0.55, 0.65, 0.7, 0x3a3a3c, { y: 0.25 }, 0, 10); g.cyl(0.62, 0.62, 0.06, 0x2a2a2c, { y: 0.95 }, 0, 10); break;
    case 'forge': g.box(1.8, 1.2, 1.6, 0x77736a, { y: 0.6 }).box(0.9, 0.6, 0.05, 0x1a0a05, { y: 0.55, z: 0.81 }).cyl(0.35, 0.3, 1.6, 0x6a665e, { y: 1.2, z: -0.3 }, 0, 6); break;
    case 'smithy': g.box(2.2, 0.9, 1.0, 0x6a4a2e, { y: 0.45 }).box(0.7, 0.3, 0.35, 0x4a4e52, { x: 0.5, y: 1.05 }).box(0.25, 0.1, 0.5, 0x4a4e52, { x: 0.5, y: 1.25 }).box(0.06, 0.06, 0.5, 0x6a4a2e, { x: -0.5, y: 0.95, rx: 0.2 }); break;
    case 'fab': g.box(1.8, 1.6, 1.2, 0x5a6268, { y: 0.8 }).box(0.9, 0.5, 0.05, 0x40e0ff, { y: 1.1, z: 0.61 }, 0, 0.9).box(1.6, 0.1, 1.0, 0x30363a, { y: 1.65 }); break;
    case 'bin': g.box(1.0, 0.7, 0.8, 0x7a8a8a, { y: 0.35 }).box(1.04, 0.08, 0.84, 0x4a5a5a, { y: 0.72 }); break;
    // v9：冷蔵庫・コンポスト箱・小さな畑
    case 'fridge': { g.mat = M(MAT.METAL, 0.3); g.box(1.0, 1.85, 0.8, 0xe6eaec, { y: 0.93 }); g.box(0.98, 0.02, 0.02, 0x9aa2a8, { y: 1.22, z: 0.41 }); g.box(0.04, 0.5, 0.05, 0x8a9298, { x: 0.38, y: 1.55, z: 0.43 }); g.box(0.04, 0.38, 0.05, 0x8a9298, { x: 0.38, y: 0.85, z: 0.43 }); g.mat = 0; g.box(0.12, 0.05, 0.02, 0x40c8ff, { x: -0.3, y: 1.7, z: 0.41 }, 0, 0.9); break; }
    case 'compost': { g.mat = M(MAT.WOODY, 0.3); for (let k = 0; k < 4; k++) { const a = k * PI / 2; for (let j = 0; j < 4; j++) g.box(1.2, 0.16, 0.06, j % 2 ? 0x7a5634 : 0x6a4a2a, { x: Math.sin(a) * 0.57, y: 0.12 + j * 0.22, z: Math.cos(a) * 0.57, ry: a }); } g.mat = 0; g.box(1.08, 0.1, 1.08, 0x3a2a1a, { y: 0.72 }); for (let k = 0; k < 7; k++) g.ellipsoid(0.14, 0.06, 0.1, k % 2 ? 0xc9a85a : 0x4a5a2a, { x: Math.sin(k * 2.3) * 0.35, y: 0.79, z: Math.cos(k * 1.7) * 0.35 }, 0, 5, 3); break; }
    case 'trough': { g.mat = M(MAT.WOODY, 0.3); g.box(2.2, 0.1, 1.0, 0x6a4a2a, { y: 0.15 }); for (const sx of [-1, 1]) { g.box(2.2, 0.5, 0.08, 0x7a5634, { y: 0.4, z: sx * 0.46 }); g.box(0.08, 0.5, 1.0, 0x7a5634, { x: sx * 1.06, y: 0.4 }); g.box(0.12, 0.3, 0.12, 0x5a3a20, { x: sx * 0.95, y: 0.1, z: 0.4 }); g.box(0.12, 0.3, 0.12, 0x5a3a20, { x: sx * 0.95, y: 0.1, z: -0.4 }); } g.mat = 0;
      for (let k = 0; k < 9; k++) g.ellipsoid(0.12, 0.06, 0.1, k % 3 ? 0xa02a2a : 0x3a4ab0, { x: -0.8 + k * 0.2, y: 0.24, z: Math.sin(k * 2.3) * 0.2 }, 0, 6, 3); break; } // v10：エサ箱
    case 'crop': { g.mat = M(MAT.WOODY, 0.3); for (const [x, z, r] of [[0, 1.15, 0], [0, -1.15, 0], [1.15, 0, PI / 2], [-1.15, 0, PI / 2]]) g.box(2.4, 0.3, 0.12, 0x6a4a2a, { x, y: 0.15, z, ry: r }); g.mat = 0; g.box(2.2, 0.22, 2.2, 0x3a2818, { y: 0.11 });
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const x = i * 0.7, z = j * 0.7; g.cyl(0.03, 0.02, 0.35, 0x4a7a2a, { x, y: 0.22, z }, 0, 4); g.ellipsoid(0.22, 0.16, 0.22, 0x3f7a30, { x, y: 0.5, z }, 0, 6, 4); for (let b = 0; b < 3; b++) g.ellipsoid(0.04, 0.04, 0.04, [0x3050c8, 0xc02838, 0xe08a20][(i + j + b + 6) % 3], { x: x + Math.sin(b * 2.1) * 0.15, y: 0.52 + b * 0.04, z: z + Math.cos(b * 2.1) * 0.15 }, 0, 4, 3); } break; }
    case 'ac': { g.mat = M(MAT.METAL, 0.35); g.box(1.0, 1.1, 0.7, 0xb8bcc0, { y: 0.55 }); g.box(1.04, 0.06, 0.74, 0x6a6e72, { y: 1.12 }); for (let k = 0; k < 7; k++) g.box(0.8, 0.03, 0.02, 0x3a3e42, { y: 0.3 + k * 0.1, z: 0.36 }); g.cyl(0.28, 0.28, 0.03, 0x2a2e32, { y: 0.75, z: 0.36, rx: Math.PI / 2 }, 0, 16); g.mat = 0; g.box(0.08, 0.04, 0.01, 0x40ff80, { x: 0.38, y: 1.0, z: 0.36 }, 0, 1); break; }
    // ---- v11：電気と工業設備 ----
    case 'igrill': { g.mat = M(MAT.METAL, 0.45); g.box(1.8, 0.8, 1.2, 0x5a5e62, { y: 0.4 }); g.box(1.7, 0.06, 1.1, 0x2a2a2c, { y: 0.83 }); for (let k = 0; k < 9; k++) g.box(0.04, 0.03, 1.0, 0x8a8e92, { x: -0.8 + k * 0.2, y: 0.88 }); g.box(1.8, 0.25, 0.08, 0x4a4e52, { y: 1.0, z: -0.56 }); g.mat = 0; g.box(1.2, 0.06, 0.02, 0xff6a20, { y: 0.55, z: 0.61 }, 0, 0.8); g.box(0.1, 0.06, 0.02, 0x40ff80, { x: 0.75, y: 0.7, z: 0.61 }, 0, 1); break; }
    case 'gen': { g.mat = M(MAT.METAL, 0.5); g.box(1.5, 0.7, 0.9, 0xb03a20, { y: 0.4 }); g.box(1.6, 0.08, 1.0, 0x3a3a3c, { y: 0.06 }); g.cyl(0.25, 0.25, 0.8, 0x8a8e92, { x: -0.4, y: 0.9, rz: PI / 2 }, 0, 10); g.box(0.5, 0.25, 0.6, 0x2a2e32, { x: 0.35, y: 0.9 }); g.cyl(0.05, 0.05, 0.35, 0x2a2a2a, { x: 0.55, y: 1.15, z: -0.2 }, 0, 6); for (const sx of [-0.7, 0.7]) for (const sz of [-0.42, 0.42]) g.box(0.08, 0.8, 0.08, 0x3a3a3c, { x: sx, y: 0.45, z: sz }); g.mat = 0; g.box(0.08, 0.05, 0.02, 0x40ff80, { x: 0.35, y: 0.7, z: 0.46 }, 0, 1); break; }
    case 'lamp': { g.mat = M(MAT.METAL, 0.4); g.cyl(0.18, 0.22, 0.08, 0x3a3e42, { y: 0.04 }, 0, 10); g.cyl(0.04, 0.04, 2.0, 0x5a5e62, { y: 1.0 }, 0, 8); g.box(0.4, 0.06, 0.12, 0x4a4e52, { x: 0.15, y: 2.02 }); g.mat = 0; g.ellipsoid(0.14, 0.09, 0.14, 0xfff4d8, { x: 0.3, y: 1.94 }, 0, 10, 6, 1); break; }
    case 'iforge': { g.mat = M(MAT.METAL, 0.5); g.box(2.8, 1.6, 2.4, 0x4a4e52, { y: 0.8 }); g.box(2.9, 0.12, 2.5, 0x2a2e32, { y: 1.62 }); g.cyl(0.45, 0.4, 1.6, 0x5a5e62, { x: -0.7, y: 2.3, z: -0.5 }, 0, 10); g.cyl(0.3, 0.28, 1.2, 0x5a5e62, { x: 0.8, y: 2.1, z: -0.6 }, 0, 10); g.mat = 0; g.box(1.4, 0.7, 0.05, 0xff5a10, { y: 0.7, z: 1.21 }, 0, 0.9); for (let k = 0; k < 5; k++) g.box(1.3, 0.04, 0.06, 0x1a1a1c, { y: 0.45 + k * 0.13, z: 1.24 }); break; }
    case 'chem': { g.mat = M(MAT.METAL, 0.35); g.box(2.0, 0.9, 1.0, 0xd8dcdc, { y: 0.45 }); g.box(2.04, 0.06, 1.04, 0x3a3e42, { y: 0.93 }); g.mat = 0; for (let k = 0; k < 4; k++) { const x = -0.7 + k * 0.45; g.cyl(0.08, 0.06, 0.26, [0x40d0ff, 0x80ff60, 0xff60c0, 0xffd040][k], { x, y: 1.09, z: 0.15 }, 0, 8, 0.5); g.cyl(0.025, 0.025, 0.12, 0xe0e8e8, { x, y: 1.28, z: 0.15 }, 0, 6); } g.box(0.5, 0.4, 0.3, 0x2a2e32, { x: 0.6, y: 1.16, z: -0.25 }); g.box(0.36, 0.2, 0.02, 0x40e0ff, { x: 0.6, y: 1.2, z: -0.09 }, 0, 0.9); break; }
    case 'turret': { g.mat = M(MAT.METAL, 0.4); g.cyl(0.45, 0.5, 0.3, 0x3a3e42, { y: 0.15 }, 0, 10); g.cyl(0.18, 0.2, 0.55, 0x4a4e52, { y: 0.55 }, 0, 8); g.box(0.6, 0.38, 0.7, 0x5a6066, { y: 1.0 }); g.cyl(0.05, 0.05, 0.75, 0x1e2022, { x: 0.12, y: 1.02, z: 0.6, rx: PI / 2 }, 0, 8); g.cyl(0.05, 0.05, 0.75, 0x1e2022, { x: -0.12, y: 1.02, z: 0.6, rx: PI / 2 }, 0, 8); g.mat = 0; g.box(0.16, 0.06, 0.02, 0xff3020, { y: 1.12, z: 0.36 }, 0, 1); break; }
    case 'replicator': { g.mat = M(MAT.METAL, 0.2); g.box(2.8, 0.3, 2.0, 0x1e242c, { y: 0.15 }); for (const sx of [-1.2, 1.2]) g.box(0.35, 2.4, 1.8, 0x2a323c, { x: sx, y: 1.4 }); g.box(2.8, 0.35, 2.0, 0x1e242c, { y: 2.45 }); g.mat = 0; g.box(2.0, 0.04, 1.6, 0x40f0ff, { y: 0.33 }, 0, 1); g.box(0.06, 2.0, 0.06, 0x40f0ff, { x: -1.0, y: 1.4, z: 0.92 }, 0, 1); g.box(0.06, 2.0, 0.06, 0x40f0ff, { x: 1.0, y: 1.4, z: 0.92 }, 0, 1); g.ellipsoid(0.3, 0.3, 0.3, 0x80f8ff, { y: 1.3 }, 0, 10, 8, 0.9); break; }
    case 'tekport': { g.mat = M(MAT.METAL, 0.2); g.cyl(3.0, 3.1, 0.3, 0x1e242c, { y: 0.15 }, 0, 24); g.cyl(2.6, 2.6, 0.04, 0x2a323c, { y: 0.32 }, 0, 24); for (let k = 0; k < 6; k++) { const a = k / 6 * PI * 2; g.box(0.35, 1.6, 0.35, 0x2a323c, { x: Math.sin(a) * 2.85, y: 1.0, z: Math.cos(a) * 2.85, ry: a }); } g.mat = 0;
      g.cyl(2.75, 2.75, 0.03, 0x40f0ff, { y: 0.35 }, 0, 24, 0.9); g.cyl(2.1, 2.1, 0.035, 0x1e242c, { y: 0.355 }, 0, 24); g.cyl(1.2, 1.2, 0.04, 0x40f0ff, { y: 0.36 }, 0, 20, 0.8); g.cyl(0.9, 0.9, 0.045, 0x1e242c, { y: 0.365 }, 0, 20);
      for (let k = 0; k < 6; k++) { const a = k / 6 * PI * 2; g.box(0.12, 1.2, 0.04, 0x40f0ff, { x: Math.sin(a) * 2.66, y: 1.0, z: Math.cos(a) * 2.66, ry: a }, 0, 1); } break; }
    case 'c4': { g.box(0.32, 0.12, 0.2, 0xd8c8a0, { y: 0.06 }); g.box(0.34, 0.02, 0.05, 0x2a2a2a, { y: 0.1, z: 0.05 }); g.box(0.34, 0.02, 0.05, 0x2a2a2a, { y: 0.1, z: -0.05 }); g.box(0.1, 0.04, 0.07, 0x2a2e32, { y: 0.14 }); g.box(0.03, 0.02, 0.03, 0xff2010, { x: 0.03, y: 0.17 }, 0, 1); break; }
  }
  return g;
}

// ==================== その他 ====================
const mixHexM = (a, b, t) => { const c = (sh) => Math.round(((a >> sh) & 255) * (1 - t) + ((b >> sh) & 255) * t); return (c(16) << 16) | (c(8) << 8) | c(0); };
export function buildMisc(type, color = 0xffffff, variant = 0) {
  const g = new Geo();
  switch (type) {
    case 'beam': g.cyl(0.6, 0.6, 400, color, {}, 0, 8, 1, false); break;
    case 'tpdome': { const N = 10; for (let i = 0; i < N; i++) { const a0 = i / N * PI / 2, a1 = (i + 1) / N * PI / 2, f = i / N; const c = [0.85 + (0.2 - 0.85) * f, 0.98 + (0.6 - 0.98) * f, 1].map(v => v * (i % 2 ? 0.8 : 1)); g.cyl(Math.cos(a0), Math.cos(a1), Math.sin(a1) - Math.sin(a0), c, { y: Math.sin(a0) }, 0, 40, 1, false); } break; } // v11.3：転送の光のドーム（半径1）
    case 'tpband': g.cyl(1, 1, 1, 0xe8feff, {}, 0, 48, 1, false); break; // v11.3：光の輪・柱
    case 'obelisk': g.cyl(7, 7, 90, 0x3a3e48, {}, 0, 6); for (let k = 0; k < 6; k++) { const a = k / 6 * PI * 2; g.box(0.5, 90, 0.5, color, { x: Math.cos(a) * 7, y: 45, z: Math.sin(a) * 7 }, 0, 1); } g.cyl(7, 0.1, 10, 0x3a3e48, { y: 90 }, 0, 6); g.cyl(0.1, 7, 10, 0x3a3e48, { y: -10 }, 0, 6); for (let k = 0; k < 4; k++) g.cyl(7.3, 7.3, 1.2, color, { y: 15 + k * 20 }, 0, 6, 0.9, false); break;
    case 'terminal': g.cyl(9, 10, 1.2, 0x4a4e58, {}, 0, 6); g.cyl(1.2, 1.5, 1.6, 0x3a3e48, { y: 1.2 }, 0, 6); g.box(1.6, 0.2, 1.0, color, { y: 2.9, rx: -0.5 }, 0, 1); for (let k = 0; k < 6; k++) { const a = k / 6 * PI * 2; g.box(0.6, 0.15, 0.6, color, { x: Math.cos(a) * 7.5, y: 0.7, z: Math.sin(a) * 7.5 }, 0, 1); } break;
    case 'cave': { // 崖に口を開けた洞窟（+Z が外側）：岩のアーチ・崖に溶け込む岩盤・崩れた岩・鍾乳石・奥の暗闇
      const r = mulberry32(977 + variant * 131), R = (a, b) => a + r() * (b - a);
      const rockA = 0x6c675f, rockB = 0x534e47, moss = 0x4a5634;
      g.mat = M(MAT.STONE, 0.45);
      for (let i = 0; i <= 12; i++) { const a = Math.PI * i / 12, s = R(1.35, 2.0), x = Math.cos(a) * 4.5 * R(1.08, 1.2), y = Math.sin(a) * 6.3 + 0.2;
        g.ellipsoid(s * R(0.95, 1.35), s * R(0.85, 1.2), s * R(1.2, 1.7), r() < 0.3 && y > 3 ? moss : rockA, { x, y, z: R(-1.4, 0.3), rx: R(-0.4, 0.4), ry: R(-0.5, 0.5), rz: R(-0.6, 0.6) }, 0, 10, 8, 0, rockB, R(0.18, 0.3), 0.25); }
      for (const sx of [-1, 1]) {
        g.ellipsoid(R(2.6, 3.4), R(2.4, 3.2), R(2.8, 3.6), rockB, { x: sx * R(5.8, 6.6), y: R(0.4, 1.0), z: R(0.6, 1.6), ry: R(0, 3) }, 0, 10, 8, 0, rockB, 0.28, 0.25);
        g.ellipsoid(R(2.2, 3.0), R(4.0, 5.0), R(2.4, 3.0), rockA, { x: sx * R(10.5, 12), y: 1.5, z: R(-1, 0.5), rz: sx * 0.2 }, 0, 10, 8, 0, rockB, 0.25, 0.25);
      }
      // v7：断崖の岩肌：地層ごとに積み重なった角ばった岩盤（崖の岩と同じ質感）。入口の穴をよけて積み、上の段ほど奥へ下がって山の斜面に溶け込む
      g.mat = M(MAT.STONE, 0.35);
      { const tones = [[0x928a7c, 0x7e776b], [0x9a8e7c, 0x877c6c], [0x87837c, 0x76726b]], [ta, tb] = tones[variant % 3], dark = 0x5a544a;
        const holeW = (y) => { const t = (y - 2.6) / 4.3; return t > -1 && t < 1 ? 4.9 * Math.sqrt(1 - t * t) : 0; };
        let y = -2.2, layer = 0, H = R(16, 21);
        while (y < H) { const h = R(0.55, 1.35), yc = y + h / 2, back = Math.max(0, (y - 7) / (H - 7)) * 7.5, hw = holeW(yc) + (holeW(yc) > 0 ? 0.35 : 0);
          let x = -15 + R(0, 1.5);
          while (x < 15) { const w = R(2.2, 5.2), x0 = x, x1 = Math.min(15, x + w); x = x1 + R(0, 0.25);
            let a = x0, b = x1; if (hw > 0) { if (a > -hw && b < hw) continue; if (a < -hw && b > -hw && b < hw) b = -hw; else if (a > -hw && a < hw && b > hw) a = hw; else if (a < -hw && b > hw) { // 穴をまたぐ段は左右に分ける
                const xm = (a - hw) / 2; g.box(-hw - a, h, R(3, 4.2), layer % 2 ? ta : tb, { x: (a - hw) / 2, y: yc, z: -1.4 - back + Math.pow(Math.abs(xm) / 15, 2) * 6 + R(-0.3, 0.3), ry: R(-0.04, 0.04), rz: R(-0.03, 0.03) }); a = hw; } }
            const xc = (a + b) / 2, z = -1.4 - back + Math.pow(Math.abs(xc) / 15, 2) * 6 + R(-0.35, 0.35) + (r() < 0.15 ? R(0.3, 0.9) : 0);
            g.box(b - a, h, R(3, 4.2), r() < 0.12 ? mixHexM(ta, dark, 0.35) : layer % 2 ? ta : tb, { x: xc, y: yc, z, ry: R(-0.05, 0.05), rz: R(-0.035, 0.035), rx: R(-0.03, 0.03) });
            if (r() < 0.22) g.box(R(0.5, 1.2), h * R(0.5, 0.9), R(0.5, 1.0), mixHexM(ta, dark, 0.3), { x: R(a, b), y: yc - h * 0.3, z: z + 1.8, ry: R(0, 1), rz: R(-0.3, 0.3) }); // 崩れかけた岩
          }
          y += h * R(1.0, 1.03); layer++; } // v7.1：上下の段を重ねない（重なった面がチラついて二重に見えるのを防ぐ）
        // 入口のアーチ：角ばった大岩を穴のふちに沿って並べる
        for (let k = 0; k <= 10; k++) { const a = Math.PI * k / 10, s = R(0.9, 1.6), x = Math.cos(a) * 5.0, yy = 2.6 + Math.sin(a) * 4.4 - (k === 0 || k === 10 ? 2.6 : 0); g.box(s * R(1.2, 1.8), s * R(0.9, 1.3), s * R(1.4, 2.0), k % 2 ? ta : mixHexM(tb, dark, 0.2), { x, y: yy, z: R(0.2, 0.9), ry: R(-0.4, 0.4), rz: a - Math.PI / 2 + R(-0.25, 0.25), rx: R(-0.2, 0.2) }); }
        // 上の縁：草と土がかぶさる（山の斜面へつながる）
        g.mat = M(MAT.STONE, 0.2); for (let k = 0; k < 9; k++) g.ellipsoid(R(2.5, 4.5), R(0.5, 0.9), R(2.5, 3.5), r() < 0.6 ? moss : 0x5a6a3a, { x: R(-13, 13), y: H + R(-0.4, 0.3), z: -1.4 - 7.5 + R(-1, 2), ry: R(0, 3) }, 0, 10, 5, 0, 0x3c4824, 0.2, 0.3);
        g.mat = M(MAT.STONE, 0.55); }
      // 崖の足元のガレ場：崩れ落ちた角ばった岩と土砂の盛り上がり
      for (const sd of [-1, 1]) { g.mat = M(MAT.STONE, 0.75); g.ellipsoid(R(5, 7), R(1.0, 1.6), R(3.5, 5), 0x6a5e4c, { x: sd * R(8.5, 11), y: -0.3, z: R(1.5, 3.5) }, 0, 12, 6, 0, 0x564c40, 0.25, 0.2); g.mat = M(MAT.STONE, 0.5);
        for (let k = 0; k < 14; k++) { const sz = R(0.2, 1.2) * R(0.5, 1); g.box(sz * R(1, 1.7), sz * R(0.5, 1), sz * R(0.8, 1.4), r() < 0.5 ? 0x6c655a : 0x7b7366, { x: sd * R(5.5, 13), y: sz * 0.25 + R(0, 0.6), z: R(0.5, 6.5), ry: R(0, 6), rx: R(-0.5, 0.5), rz: R(-0.5, 0.5) }); } }
      g.ellipsoid(R(5, 6), R(2.2, 2.8), R(3, 3.6), moss, { x: R(-2, 2), y: 12.6, z: -2.4 }, 0, 12, 8, 0, rockA, 0.25, 0.25);
      for (let i = 0; i < 9; i++) { const s = R(0.35, 1.15), sd = r() < 0.5 ? -1 : 1; g.ellipsoid(s * R(1, 1.5), s * 0.75, s, r() < 0.3 ? moss : rockB, { x: sd * R(2.2, 7), y: s * 0.25, z: R(0.8, 5.5), ry: R(0, 6) }, 0, 8, 6, 0, rockB, 0.3, 0.3); }
      g.mat = M(MAT.STONE, 0.15);
      for (let i = 0; i < 7; i++) { const x = R(-3.2, 3.2), h = R(0.7, 1.9); g.cyl(R(0.2, 0.34), 0.03, h, 0x5c564e, { x, y: 6.4 - x * x * 0.11, z: R(-0.6, 0.6), rx: Math.PI, rz: R(-0.12, 0.12) }, 0, 6); }
      g.mat = 0;
      // v7：入口の奥へ続く岩のトンネル。外の光が届く手前は岩肌と床が見え、奥へ行くほど暗くなる（ただの黒い穴にしない）
      { g.mat = M(MAT.STONE, 0.4); const nR = 12, nA = 16, s0 = g.vcount, P = [];
        for (let j = 0; j <= nR; j++) { const t = j / nR, w = 4.9 - t * 1.8, h = 6.6 - t * 3.0, zc = -1.6 - t * 16, fy = -t * 2.6, lt = 0.03 + 1.25 * Math.pow(1 - t, 1.5);
          for (let i = 0; i <= nA; i++) { const a = Math.PI * i / nA, nn = (Math.sin(i * 2.7 + j * 1.9 + variant) * 0.5 + Math.sin(i * 7.3 - j * 3.1) * 0.3) * 0.22; const x = Math.cos(a) * w * (1 + nn), y = fy + 0.15 + Math.sin(a) * h * (1 + nn * 0.8);
            const layer = Math.floor((y + 3) / 0.9) & 3, c = hexToRgb([0x6c655a, 0x5e584f, 0x766d60, 0x57524a][layer]), k = lt * (0.8 + 0.35 * Math.sin(i * 1.7 + j * 2.3));
            P.push([x, y, zc + Math.sin(i * 3.3 + j) * 0.25, c[0] * k, c[1] * k, c[2] * k]); } }
        for (let j = 0; j <= nR; j++) for (let i = 0; i <= nA; i++) { const q = P[j * (nA + 1) + i], a = Math.PI * i / nA; g._push(q[0], q[1], q[2], -Math.cos(a), -Math.sin(a), 0.08, [q[3], q[4], q[5], g.mat], 0, null); }
        for (let j = 0; j < nR; j++) for (let i = 0; i < nA; i++) { const A = s0 + j * (nA + 1) + i, B = A + 1, C = A + nA + 1, D = C + 1; g.i.push(A, B, C, B, D, C); }
        // 床：土と小石、奥へ下っていく
        const f0 = g.vcount; for (let j = 0; j <= nR; j++) { const t = j / nR, w = (4.9 - t * 1.8) * 1.05, zc = -1.6 - t * 16, fy = -t * 2.6, lt = 0.03 + 1.3 * Math.pow(1 - t, 1.5); for (let i = 0; i <= 6; i++) { const x = -w + 2 * w * i / 6, bump = Math.sin(i * 2.1 + j * 1.3) * 0.12; g._push(x, fy + 0.12 + bump, zc, 0, 1, 0, [0.36 * lt, 0.31 * lt, 0.25 * lt, g.mat], 0, null); } }
        for (let j = 0; j < nR; j++) for (let i = 0; i < 6; i++) { const A = f0 + j * 7 + i, B = A + 1, C = A + 7, D = C + 1; g.i.push(A, C, B, B, C, D); }
        g.ellipsoid(3.4, 4.0, 0.6, 0x020202, { y: -0.8, z: -17.8 }, 0, 12, 8); // いちばん奥の闇
        g.mat = M(MAT.STONE, 0.6); for (let k = 0; k < 10; k++) { const t = R(0.05, 0.8), x = R(-2.8, 2.8) * (1 - t * 0.3), s = R(0.15, 0.55), lt = 0.1 + 0.8 * Math.pow(1 - t, 1.7); g.box(s * R(1, 1.6), s * R(0.5, 0.9), s, [0.42 * lt, 0.39 * lt, 0.35 * lt], { x, y: -t * 2.6 + 0.2 + s * 0.3, z: -1.0 - t * 16, ry: R(0, 6), rx: R(-0.4, 0.4) }); } }
      // ツタ：アーチの上から垂れ下がる
      g.fol = 1; for (let k = 0; k < 14; k++) { const x = R(-4.6, 4.6), y0 = 6.6 - x * x * 0.1 + R(-0.2, 0.4), L = R(1.2, 4.2), z0 = R(0.2, 1.0), pts = [], rad = [];
        for (let q = 0; q <= 5; q++) { const t = q / 5; pts.push([x + Math.sin(t * 3 + k) * 0.18, y0 - L * t, z0 + t * 0.25]); rad.push(0.025 * (1 - t * 0.6)); }
        g.mat = M(MAT.BARK, 0.5); g.tube(pts, rad, 0x3a4a22, null, 0, 4); g.mat = 0;
        for (let q = 1; q <= 5; q++) { const p0 = pts[q]; g.blade(R(0.12, 0.2), R(0.16, 0.26), r() < 0.5 ? 0x3f6a28 : 0x4c7a30, { x: p0[0] + R(-0.08, 0.08), y: p0[1], z: p0[2] + 0.05, rz: R(-1.2, 1.2), ry: R(-0.6, 0.6) }, 0, 0.3); } }
      // シダと苔：岩の根元に密集させて草地となじませる
      for (let c = 0; c < 9; c++) { const sd = c % 2 ? 1 : -1, cx = sd * R(4.8, 11), cz = R(0.8, 5.5), n = 6 + Math.floor(r() * 5);
        for (let q = 0; q < n; q++) { const a = q / n * Math.PI * 2 + R(-0.2, 0.2); g.blade(R(0.22, 0.32), R(0.7, 1.2), r() < 0.5 ? 0x3e6a2a : 0x557d34, { x: cx + Math.cos(a) * 0.12, y: 0.05, z: cz + Math.sin(a) * 0.12, ry: -a + Math.PI / 2, rx: R(0.7, 1.1) }, 0, 0.45); } }
      g.fol = 0; g.mat = M(MAT.STONE, 0.3);
      for (let k = 0; k < 12; k++) { const sd = r() < 0.5 ? -1 : 1, s = R(0.6, 1.6); g.ellipsoid(s * 1.4, s * 0.18, s, r() < 0.6 ? 0x4c5a30 : 0x5a6838, { x: sd * R(3.5, 12), y: R(0, 0.25), z: R(-0.5, 5.5), ry: R(0, 6) }, 0, 10, 4, 0, 0x3c4824, 0.2, 0.4); }
      g.mat = 0;
      for (const sx of [-1, 1]) for (let k = 0; k < 3; k++) g.ellipsoid(0.12 + k * 0.04, 0.42 + k * 0.12, 0.12 + k * 0.04, color, { x: sx * (3.5 + k * 0.35), y: 0.5 + k * 0.1, z: 1.0 + k * 0.3, rz: sx * (0.25 + k * 0.2) }, 0, 6, 4, 0.9);
      break; }
    case 'caveDeco': { // v12.5：入口の外の地形に合わせた飾り（+Z が外側。アーチの穴は幅約±4.9m・高さ約7m）
      const r = mulberry32(431 + (typeof variant === 'string' ? variant.length * 17 : variant)), R = (a, b) => a + r() * (b - a), sty = variant;
      if (sty === 'roots') { // 崖の上の大樹と、入口をつかむように垂れる太い根
        g.mat = M(MAT.BARK, 0.8); g.tube([[0, 13, -7], [0.3, 18, -7.3], [-0.2, 24, -7.6], [0.2, 29, -7.8]], [2.2, 1.7, 1.4, 1.0], 0x5a4632, null, 0, 12);
        for (let k = 0; k < 9; k++) { const sd = k % 2 ? 1 : -1, x1 = sd * R(3.8, 9), pts = [[sd * R(0.5, 1.5), 13.5, -6], [sd * R(2, 4), R(11, 12.5), R(-2.5, -1)], [x1 * 0.8, R(6.5, 8.5), R(0.4, 1.4)], [x1, R(2.5, 4), R(0.8, 1.8)], [x1 * 1.08, -0.3, R(0.8, 2.2)]];
          if (Math.abs(x1) < 5.4) { pts[3][0] = sd * R(5.4, 6.2); pts[4][0] = sd * R(5.6, 6.6); } g.tube(pts, [0.75, 0.62, 0.48, 0.36, 0.28], r() < 0.5 ? 0x5e4a34 : 0x4e3e2c, null, 0, 9); }
        for (let k = 0; k < 12; k++) { const x = R(-4.2, 4.2), y0 = 6.8 - x * x * 0.1, L = R(1.2, 3.4), pts = []; for (let q = 0; q <= 4; q++) pts.push([x + Math.sin(q + k) * 0.15, y0 - L * q / 4, R(0.4, 1.2)]); g.tube(pts, [0.12, 0.09, 0.07, 0.05, 0.03], 0x4a3a28, null, 0, 5); }
        g.mat = M(MAT.STONE, 0.2); g.fol = 1; for (let k = 0; k < 14; k++) { const a = r() * Math.PI * 2, rr = R(2, 9); g.ellipsoid(R(3, 5.5), R(2, 3.4), R(3, 5.5), r() < 0.5 ? 0x3c6a2c : 0x4a7a34, { x: Math.cos(a) * rr, y: R(27, 33), z: -7.8 + Math.sin(a) * rr * 0.7 }, 0, 9, 6, 0, 0x2e5222, 0.3, 0.3); } g.fol = 0; g.mat = 0; }
      else if (sty === 'ice') { // 氷の穴：雪がかぶり、アーチから青白いつららが下がる
        g.mat = M(MAT.STONE, 0.15); for (let k = 0; k < 9; k++) { const yy = R(7.5, 16), back = Math.max(0, (yy - 7) / 10) * 7.5; g.ellipsoid(R(2, 3.8), R(0.35, 0.7), R(1.4, 2.4), 0xf2f6fa, { x: R(-12, 12), y: yy, z: -1.4 - back + R(0.6, 1.6), ry: r() * 3 }, 0, 10, 5, 0, 0xdde8f0, 0.2, 0.15); } // 岩の段に積もった雪
        for (const sd of [-1, 1]) for (let k = 0; k < 3; k++) g.ellipsoid(R(2, 3.5), R(0.5, 0.9), R(1.6, 2.6), 0xf0f4f8, { x: sd * R(6, 12), y: 0, z: R(0.5, 4) }, 0, 10, 5, 0, 0xdde8f0, 0.2, 0.15); // ふもとの雪だまり
        for (let k = 0; k <= 10; k++) { const a = Math.PI * k / 10, x = Math.cos(a) * 5.1, y = 2.6 + Math.sin(a) * 4.6; g.ellipsoid(R(0.7, 1.2), R(0.4, 0.7), R(0.8, 1.2), 0xeef4fa, { x, y: y + 0.4, z: R(0.6, 1.2), rz: a - Math.PI / 2 }, 0, 8, 5); }
        g.mat = M(MAT.CRYSTAL, 0.85); for (let k = 0; k < 22; k++) { const x = R(-4.4, 4.4), y0 = 6.9 - x * x * 0.105, L = R(0.5, 2.2); g.cyl(0.01, R(0.08, 0.22), L, [0.78, 0.9, 1.0], { x, y: y0 - L, z: R(0.7, 1.3) }, 0, 5, 0, false); }
        for (const sd of [-1, 1]) for (let k = 0; k < 5; k++) g.cyl(R(0.25, 0.5), 0.02, R(1.2, 3.2), [0.7, 0.88, 1.0], { x: sd * R(5.5, 9), y: -0.2, z: R(0.5, 3), rx: R(-0.3, 0.3), rz: R(-0.3, 0.3) }, 0, 6, 0.25); g.mat = 0; }
      else if (sty === 'waterfall') { // 滝の裏の入口：上の岩棚と、滝つぼの水たまり・岩（水のカーテンは別に描く）
        g.mat = M(MAT.WET, 0.8); g.box(10, 1.2, 3.2, 0x6c665c, { y: 15.4, z: 1.2 }); g.ellipsoid(6.5, 0.5, 3.6, [0.2, 0.42, 0.5], { y: 0.28, z: 4.2 }, 0, 18, 6, 0.12);
        for (let k = 0; k < 12; k++) { const a = Math.PI * (k / 11), s2 = R(0.5, 1.2); g.ellipsoid(s2 * 1.3, s2 * 0.7, s2, 0x5a5650, { x: Math.cos(a) * 6.6, y: s2 * 0.2, z: 4.2 + Math.sin(a) * 3.8 }, 0, 8, 6, 0, 0x4a4640, 0.25, 0.2); }
        g.mat = 0; g.fol = 1; for (let k = 0; k < 10; k++) { const x = R(-6, 6); g.blade(R(0.4, 0.7), R(1, 2.2), 0x3e6a2a, { x, y: R(14, 15.8), z: R(1.5, 2.8), rx: R(2.4, 2.9), ry: R(-0.4, 0.4) }, 0, 0.3); } g.fol = 0; }
      else { // 崖の割れ目：入口の上に縦の深い亀裂、斜めにもたれかかる岩の板
        g.mat = M(MAT.STONE, 0.5); g.box(1.4, 9, 2.4, 0x141210, { y: 11.5, z: -0.2, rz: 0.06, ry: 0.22, rx: -0.07 }); g.box(0.8, 5, 2.4, 0x181614, { x: 0.4, y: 17.5, z: -0.6, rz: -0.12, ry: -0.18, rx: -0.05 }); // v12.5.1：岩の段の面と平行にならないよう少し傾ける（重なってチラつくのを防ぐ）
        for (const sd of [-1, 1]) { g.box(2.2, 8.5, 1.6, sd < 0 ? 0x7a7266 : 0x6e675c, { x: sd * 5.4, y: 4, z: 1.2, rz: sd * 0.32, ry: sd * 0.1 }); g.box(1.6, 5.5, 1.4, 0x857d70, { x: sd * 7.2, y: 2.4, z: 2.1, rz: sd * 0.45 }); }
        for (let k = 0; k < 10; k++) { const s2 = R(0.3, 1.0); g.box(s2 * 1.5, s2, s2 * 1.2, r() < 0.5 ? 0x6c655a : 0x7b7366, { x: R(-8, 8), y: s2 * 0.3, z: R(2, 7), ry: r() * 6, rx: R(-0.4, 0.4) }); } g.mat = 0; }
      break; }
    case 'caveFall': { // 滝の水のカーテン（縦の筋。半透明で描く）
      const n = 40, s0 = g.vcount, r = mulberry32(77), st = Array.from({ length: n + 1 }, () => 0.7 + r() * 0.45); for (let j = 0; j <= 14; j++) for (let i = 0; i <= n; i++) { const t = i / n, f = j / 14, y = 15.6 - f * 15.6, x = (t - 0.5) * 8 * (1 + f * 0.08), z = 2.0 + Math.sqrt(Math.max(0, 1 - f * 3)) * 0.6 + f * 0.5, k = st[i] * (0.85 + 0.15 * Math.sin(i * 1.7 + j * 0.9)) + (f > 0.85 ? 0.25 : 0); // 岩棚から弧を描いて落ちる。縦の筋ごとに明るさを変え、下は白く泡立つ
        g._push(x, y, z, 0, 0, 1, [Math.min(1, 0.8 * k), Math.min(1, 0.9 * k), Math.min(1, 0.98 * k), 0.3 + (f > 0.85 ? 0.3 : 0)], 0, null); }
      for (let j = 0; j < 14; j++) for (let i = 0; i < n; i++) { const A = s0 + j * (n + 1) + i, B = A + 1, C = A + n + 1, D = C + 1; g.i.push(A, C, B, B, C, D, A, B, C, B, D, C); }
      for (let k = 0; k < 18; k++) g.ellipsoid(0.5 + r() * 0.7, 0.25 + r() * 0.35, 0.5 + r() * 0.6, [0.92, 0.96, 1.0], { x: (r() - 0.5) * 8.5, y: 0.1, z: 2.6 + r() * 1.6 }, 0, 8, 5, 0.35); // 滝つぼの白い泡
      break; }
    case 'nest': { // 野生の巣：小枝と草を編んだ輪に卵
      const r = mulberry32(55); for (let i = 0; i < 26; i++) { const a = i / 26 * Math.PI * 2 + r() * 0.2, rr = 0.55 + r() * 0.12; g.cyl(0.025, 0.02, 0.5 + r() * 0.3, r() < 0.5 ? 0x6a5236 : 0x8a7048, { x: Math.cos(a) * rr, y: 0.08 + r() * 0.1, z: Math.sin(a) * rr, rz: Math.PI / 2, ry: -a + 0.3 + r() * 0.4, rx: (r() - 0.5) * 0.3 }, 0, 4); }
      g.ellipsoid(0.6, 0.08, 0.6, 0x5a4a30, { y: 0.03 }, 0, 10, 4); for (let k = 0; k < 3; k++) g.ellipsoid(0.11, 0.15, 0.11, 0xe8e0c8, { x: Math.cos(k * 2.1) * 0.16, y: 0.16, z: Math.sin(k * 2.1) * 0.16, rx: 0.6, ry: k }, 0, 8, 6); break; }
    case 'portal': g.box(1, 7, 1, 0x5a5650, { x: -3.5, y: 3.5 }).box(1, 7, 1, 0x5a5650, { x: 3.5, y: 3.5 }).box(8, 1, 1, 0x5a5650, { y: 7.5 }); g.box(6, 6.5, 0.2, 0x2a6a9a, { y: 3.3 }, 0, 0.5); break;
    case 'note': g.cyl(0.35, 0.45, 1.0, 0x8a8478, {}, 0, 6); g.box(0.5, 0.08, 0.38, 0xe8d8a0, { y: 1.05, rx: -0.3 }, 0, 0.3); g.box(0.52, 0.03, 0.4, 0x7a2a1a, { y: 1.0, rx: -0.3 }); break;
    case 'pedestal': g.cyl(0.8, 1.0, 1.2, 0x4a4e58, {}, 0, 6); g.cyl(0.9, 0.9, 0.1, color, { y: 1.2 }, 0, 6, 1); break;
    case 'artifact': g.ellipsoid(0.4, 0.6, 0.4, color, {}, 0, 4, 2, 0.9); break;
    case 'crate': g.box(1.4, 1.2, 1.4, 0x6a5a40, { y: 0.6 }); for (const y of [0.15, 1.05]) g.box(1.44, 0.12, 1.44, 0x8a8a80, { y }); g.box(1.44, 0.2, 0.2, color, { y: 0.6 }, 0, 1); break;
    case 'wnest': { // v10：ワイバーンの巨大な巣（太い枝・獲物の骨・岩を組んだ輪＋わらの寝床）
      const r = mulberry32(91); g.ellipsoid(1.9, 0.12, 1.9, 0x5a4630, { y: 0.06 }, 0, 12, 4);
      for (let i = 0; i < 34; i++) { const a = i / 34 * Math.PI * 2 + r() * 0.15, rr = 1.75 + r() * 0.35; g.cyl(0.09 + r() * 0.05, 0.06, 1.6 + r() * 0.9, r() < 0.5 ? 0x4a3826 : 0x6a5236, { x: Math.cos(a) * rr, y: 0.2 + r() * 0.35, z: Math.sin(a) * rr, rz: Math.PI / 2, ry: -a + 0.4 + r() * 0.5, rx: (r() - 0.5) * 0.5 }, 0, 5); }
      for (let i = 0; i < 9; i++) { const a = r() * Math.PI * 2, rr = 1.5 + r() * 0.8; g.ellipsoid(0.35 + r() * 0.3, 0.25 + r() * 0.2, 0.3 + r() * 0.3, r() < 0.5 ? 0x4a4642 : 0x5e5a54, { x: Math.cos(a) * rr, y: 0.15, z: Math.sin(a) * rr, ry: r() * 3 }, 0, 6, 4, 0, null, 0.08); }
      for (let i = 0; i < 6; i++) { const a = r() * Math.PI * 2, rr = 1.3 + r() * 0.6, bx = Math.cos(a) * rr, bz = Math.sin(a) * rr; g.tube([[bx - 0.4, 0.2, bz], [bx, 0.75, bz + 0.1], [bx + 0.4, 0.25, bz]], [0.05, 0.045, 0.035], 0xd8d0b8, null, 0, 5, null, false); }
      g.ellipsoid(0.32, 0.26, 0.4, 0xd8d0b8, { x: 1.4, y: 0.3, z: -0.9, ry: 0.7 }, 0, 7, 5); for (let i = 0; i < 16; i++) { const a = r() * Math.PI * 2, rr = r() * 1.3; g.cyl(0.01, 0.01, 0.6 + r() * 0.4, 0xc9a85a, { x: Math.cos(a) * rr, y: 0.16, z: Math.sin(a) * rr, rz: Math.PI / 2, ry: r() * 3 }, 0, 3); } break; }
    case 'bones': { const B = 0xe4dcc6, B2 = 0xc8bea4; // v10：採り尽くした死体の骨（背骨・肋骨・頭骨）
      g.tube([[0, 0.12, -1.1], [0, 0.18, -0.4], [0, 0.2, 0.3], [0, 0.16, 0.9]], [0.05, 0.06, 0.06, 0.04], B, null, 0, 6);
      for (let k = 0; k < 7; k++) { const z = -0.5 + k * 0.16, r = 0.36 - Math.abs(k - 3) * 0.04; for (const sx of [-1, 1]) g.tube([[0, 0.2, z], [sx * r * 0.8, 0.28, z], [sx * r, 0.06, z + 0.05]], [0.022, 0.02, 0.016], k % 2 ? B : B2, null, 0, 4, null, false); }
      g.ellipsoid(0.16, 0.13, 0.28, B, { y: 0.14, z: 1.15 }, 0, 8, 6); g.ellipsoid(0.04, 0.035, 0.05, 0x2a2420, { x: 0.09, y: 0.19, z: 1.25 }, 0, 5, 4); g.ellipsoid(0.04, 0.035, 0.05, 0x2a2420, { x: -0.09, y: 0.19, z: 1.25 }, 0, 5, 4);
      for (const sx of [-1, 1]) g.cyl(0.03, 0.025, 0.55, B2, { x: sx * 0.3, y: 0.04, z: -0.7, rz: Math.PI / 2, ry: sx * 0.6 }, 0, 4); break; }
    case 'sack': g.ellipsoid(0.35, 0.4, 0.3, 0x6a5030, { y: 0.35 }).cyl(0.12, 0.08, 0.2, 0x5a4020, { y: 0.7 }); break;
    case 'egg': g.ellipsoid(0.22, 0.3, 0.22, color, { y: 0.3 }, 0, 8, 6); break;
    case 'arrow': g.box(0.03, 0.03, 0.8, 0x7a5232, { z: -0.3 }).cyl(0.04, 0, 0.12, 0x8d8d88, { z: 0.1, rx: H }, 0, 4); break;
    case 'bullet': g.box(0.05, 0.05, 0.4, 0xffe080, {}, 0, 1); break;
    case 'tek': g.box(0.07, 0.07, 0.9, 0x60f8ff, {}, 0, 1); break;
    case 'pellet': g.box(0.03, 0.03, 0.25, 0xffd060, {}, 0, 1); break;
    case 'rocket': g.cyl(0.07, 0.07, 0.6, 0x5a6a4a, { rx: H }, 0, 8).cyl(0.07, 0.0, 0.18, 0x3a3a3a, { z: 0.38, rx: H }, 0, 8).box(0.25, 0.02, 0.1, 0x3a3a3a, { z: -0.25 }).box(0.02, 0.25, 0.1, 0x3a3a3a, { z: -0.25 }).cyl(0.06, 0.1, 0.25, 0xffa030, { z: -0.42, rx: H }, 0, 8, 1); break;
    case 'cable': g.box(0.035, 0.035, 1, 0x1a1a1c, { z: 0.5 }); break;
    case 'dart': g.box(0.04, 0.04, 0.3, 0x50c0ff, {}, 0, 1); break;
    case 'stoneProj': g.ellipsoid(0.08, 0.08, 0.08, 0x8d8d88); break;
    case 'spit': g.ellipsoid(0.15, 0.15, 0.25, 0x80ff40, {}, 0, 6, 4, 1); break;
    case 'fireball': g.ellipsoid(0.6, 0.6, 0.8, 0xff7020, {}, 0, 6, 4, 1); break;
    case 'netP': g.ellipsoid(0.22, 0.2, 0.22, 0xb89868).ellipsoid(0.08, 0.08, 0.08, 0x5a5a52, { y: 0.18 }); break; // v11.9：たたんだネット弾
    case 'netMesh': { const R = 0xa88a58; // v11.9：生き物にかぶせる網（半径1・高さ1）
      for (let i = 1; i <= 6; i++) { const a = i / 7 * Math.PI / 2, rr = Math.cos(a), y = Math.sin(a); g.tube(Array.from({ length: 25 }, (_, k) => { const t = k / 24 * Math.PI * 2; return [Math.cos(t) * rr, y + Math.sin(t * 5 + i) * 0.015, Math.sin(t) * rr]; }), Array(25).fill(0.022), R, null, 0, 4); }
      for (let k = 0; k < 16; k++) { const t = k / 16 * Math.PI * 2; g.tube(Array.from({ length: 9 }, (_, i) => { const a = i / 8 * Math.PI / 2; return [Math.cos(t) * Math.cos(a) * 1.02, Math.sin(a) * 1.02 - 0.05, Math.sin(t) * Math.cos(a) * 1.02]; }), Array(9).fill(0.022), R, null, 0, 4); }
      for (let k = 0; k < 16; k++) { const t = k / 16 * Math.PI * 2; g.ellipsoid(0.06, 0.06, 0.06, 0x6a6a62, { x: Math.cos(t) * 1.02, y: -0.04, z: Math.sin(t) * 1.02 }); } break; }
    case 'bolaP': g.ellipsoid(0.1, 0.1, 0.1, 0x8d8d88).box(0.9, 0.03, 0.03, 0x8b5a2b); break;
    case 'bolaWrap': g.cyl(1.0, 1.0, 0.15, 0x8b5a2b, { y: 0.5 }, 0, 10, 0, false).cyl(1.0, 1.0, 0.15, 0x8b5a2b, { y: 1.2 }, 0, 10, 0, false); break;
    case 'ring': g.cyl(1, 1, 0.08, color, {}, 0, 24, 1, false); break;
    case 'stalag': g.cyl(0.6, 0.02, 2.5, 0x5a554e, {}, 0, 6); break;
    case 'cavecrystal': { // 六角柱の結晶の群れ：根元は岩に埋まって暗く、先端ほど明るく光る（白飛びしない程度の発光）
      const c0 = hexToRgb(color), body = c0.map(v => v * 0.62 + 0.12), tip = c0.map(v => Math.min(1, v * 0.7 + 0.28)), rock = [0.15, 0.15, 0.17];
      g.ellipsoid(0.62, 0.2, 0.55, rock, { y: 0.03 }, 0, 9, 4); g.ellipsoid(0.3, 0.16, 0.34, rock, { x: 0.45, y: 0.02, z: -0.2 }, 0, 7, 3);
      for (let k = 0; k < 9; k++) { const ang = k * 2.39996, tl = k === 0 ? 0.05 : 0.25 + (k % 3) * 0.2, len = k === 0 ? 1.9 : 0.45 + ((k * 37) % 11) / 11 * 1.2, r = 0.06 + len * 0.055,
          px = k ? Math.sin(ang) * (0.12 + (k % 4) * 0.08) : 0, pz = k ? Math.cos(ang) * (0.12 + (k % 4) * 0.08) : 0, rx = Math.cos(ang) * tl, rz = -Math.sin(ang) * tl;
        const ux = -Math.sin(rz), uy = Math.cos(rx) * Math.cos(rz), uz = Math.sin(rx) * Math.cos(rz), L = len * 0.78;
        g.mat = M(MAT.CRYSTAL, 0.7); g.cyl(r, r * 0.9, L, body, { x: px, y: -0.05, z: pz, rx, rz }, 0, 6, 0);
        g.mat = M(MAT.CRYSTAL, 0.95); g.cyl(r * 0.9, 0.006, len * 0.22 + r, tip, { x: px + ux * L, y: -0.05 + uy * L, z: pz + uz * L, rx, rz }, 0, 6, 0, false); g.mat = 0; }
      break; }
    case 'lava': g.cyl(1, 1, 0.1, 0xff5010, {}, 0, 16, 1); break;
    case 'pillarArena': g.cyl(2.5, 3, 30, color, {}, 0, 8); break;
  }
  return g;
}
