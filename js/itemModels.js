import {resource} from './resources.js';
// アイテムの3Dモデル（手に持った見た目・アイコン画像の両方に使う）
// 素材ごとの質感（木目・樹皮・石・金属とサビ・革・縄など）はシェーダーで描く。M(素材, 使い込み度)
import { Geo, MAT, M } from './engine/geom.js';
import { shade } from './creatureModels.js';
import { buildStructure } from './models.js';
import { ITEMS } from './data/items.js';

const PI = Math.PI, H = PI / 2;
const arc = (n, f) => Array.from({ length: n }, (_, i) => f(i / (n - 1), i));
const WOOD = 0x7a5534, DWOOD = 0x5a3c22, STONE = 0x8a8680, FLINT = 0x4a4844, IRON = 0x8a8c8e, DIRON = 0x55585c, LEATH = 0x6e4a2c, ROPE = 0xa88c5a, BONE = 0xe2d6b8;

// ---- 部品 ----
// 木の柄（手元に革を巻く）。z0〜z1 の向き（+z が先端）
function handle(g, z0, z1, r = 0.0135, wear = 0.6) { // 握り：直径2.7cm前後（指がちょうど巻きつく太さ）
  g.mat = M(MAT.WOODZ, wear); g.tube([[0, 0, z0], [0.004, 0, (z0 + z1) / 2], [0, 0, z1]], [r * 1.12, r, r * 0.92], WOOD, null, 0, 8);
  g.ellipsoid(r * 1.35, r * 1.35, r * 0.9, DWOOD, { z: z0 }, 0, 8, 5);
  g.mat = M(MAT.LEATHER, 0.7); g.tube([[0, 0, -0.085], [0, 0, 0.085]], [r * 1.1, r * 1.1], LEATH, null, 0, 8);
  lash(g, -0.095, r * 1.18, 2); lash(g, 0.095, r * 1.18, 2); g.mat = 0;
  // 柄の下側（握りより先）は少し太い
  g.mat = M(MAT.WOODZ, wear); g.tube([[0, 0, 0.12], [0, 0, z1 * 0.5 + 0.06]], [r * 1.05, r * 1.4], WOOD, null, 0, 8, null, false); g.mat = 0;
}
// 縄・革ひもの巻き（z の位置に輪を n 本）
function lash(g, z, r, n = 3, col = ROPE) {
  const pm = g.mat; g.mat = M(MAT.ROPE, 0.6);
  for (let k = 0; k < n; k++) { const zz = z + (k - (n - 1) / 2) * r * 0.55; g.tube(arc(11, t => [Math.cos(t * PI * 2) * r, Math.sin(t * PI * 2) * r, zz + t * r * 0.3]), arc(11, () => r * 0.22), col, null, 0, 5); }
  g.mat = pm;
}
// 縛った結び目
function knot(g, x, y, z, s = 0.02) { const pm = g.mat; g.mat = M(MAT.ROPE, 0.6); g.ellipsoid(s, s * 0.8, s * 1.1, ROPE, { x, y, z }, 0, 6, 4, 0, null, 0.2); g.tube([[x, y, z], [x + s * 0.4, y - s * 2.5, z + s * 0.6]], [s * 0.35, s * 0.25], ROPE, null, 0, 4); g.tube([[x, y, z], [x - s * 0.5, y - s * 2.2, z - s * 0.4]], [s * 0.35, s * 0.25], ROPE, null, 0, 4); g.mat = pm; }
function rivet(g, x, y, z, s = 0.008, col = DIRON) { const pm = g.mat; g.mat = M(MAT.METAL, 0.8); g.ellipsoid(s, s, s, col, { x, y, z }, 0, 5, 3); g.mat = pm; }
// 打ち欠いた石（ギザギザ）
function knapped(g, rx, ry, rz, col, o, wear = 0.6) { const pm = g.mat; g.mat = M(MAT.STONE, wear); g.ellipsoid(rx, ry, rz, col, o, 0, 9, 6, 0, shade(col, 0.8), 0.28, 0.6); g.mat = pm; }
function bottle(g, col, label = 0xd8c8a0) {
  g.mat = 0; g.ellipsoid(0.055, 0.07, 0.055, col, { y: 0.07 }, 0, 12, 8, 0.05); g.tube([[0, 0.12, 0], [0, 0.17, 0]], [0.022, 0.018], col, null, 0, 8);
  g.mat = M(MAT.WOODY, 0.5); g.cyl(0.02, 0.017, 0.03, 0x8a6a48, { y: 0.18 }, 0, 8); g.mat = M(MAT.CLOTH, 0.5); g.tube([[0, 0.055, 0], [0, 0.09, 0]], [0.058, 0.058], label, null, 0, 12); g.mat = 0; lash(g, 0, 0.0, 0);
}
function pouch(g, col, tie = ROPE) { g.mat = M(MAT.LEATHER, 0.6); g.ellipsoid(0.08, 0.075, 0.07, col, { y: 0.07 }, 0, 10, 7, 0, shade(col, 0.8), 0.12, 0.4); g.tube([[0, 0.13, 0], [0, 0.17, 0]], [0.03, 0.045], col, null, 0, 8); g.mat = 0; lash(g, 0, 0, 0); const pm = g.mat; g.mat = M(MAT.ROPE, 0.5); g.tube(arc(9, t => [Math.cos(t * PI * 2) * 0.034, 0.135, Math.sin(t * PI * 2) * 0.034]), arc(9, () => 0.006), tie, null, 0, 4); g.mat = pm; knot(g, 0.034, 0.135, 0, 0.008); }
function berries(g, col) {
  const R = [[0, 0, 0], [0.03, 0.01, 0.02], [-0.028, 0.012, 0.018], [0.01, 0.018, -0.03], [-0.02, -0.01, -0.02], [0.035, -0.012, -0.015], [0, 0.04, 0.005]];
  for (const [x, y, z] of R) { g.ellipsoid(0.022, 0.023, 0.022, shade(col,1.06+x*5), { x, y: y + 0.03, z }, 0, 8, 6, 0, shade(col, 0.7)); g.ellipsoid(0.004, 0.004, 0.004, 0x2a3018, { x, y: y + 0.053, z }, 0, 4, 2); }
  g.tube([[0, 0.07, 0], [0.01, 0.1, 0.01], [0.03, 0.115, 0]], [0.004, 0.003, 0.002], 0x4a5a28, null, 0, 4); g.fol = 1; g.blade(.024,.049,0x658a31,{x:.012,y:.095,rz:1.26,ry:-.5},0,.31); g.blade(0.022, 0.039, 0x4a7a30, { x: 0.02, y: 0.105, rz: -0.9 }, 0, 0.2); g.fol = 0;
}
function meat(g, col, fat = 0xf0d8c8, cooked = false) {
  g.mat = 0; g.ellipsoid(0.11, 0.04, 0.08, col, { y: 0.04 }, 0, 12, 7, 0, shade(col, cooked ? 0.6 : 0.75), 0.12, 0.3);
  g.tube(arc(8, t => [Math.cos(t * PI) * 0.1, 0.045, Math.sin(t * PI) * 0.075 + 0.005]), arc(8, () => 0.015), cooked ? 0x9a6a3a : fat, null, 0, 5);
  g.mat = M(MAT.BONE, 0.3); g.tube([[0.07, 0.05, -0.01], [0.17, 0.06, -0.02]], [0.012, 0.011], BONE, null, 0, 6); g.ellipsoid(0.02, 0.018, 0.018, BONE, { x: 0.175, y: 0.06, z: -0.02 }, 0, 6, 4); g.mat = 0;
}
function egg(g, col, s, spots = 0x6a5a40) { g.ellipsoid(0.07 * s, 0.095 * s, 0.07 * s, col, { y: 0.095 * s }, 0, 12, 9, 0, shade(col, 0.9)); for (let k = 0; k < 18; k++) { const a = k * 2.4, y = 0.05 + (k % 4) * 0.035; g.ellipsoid((.004+.002*(k%5))*s, .007*s, .005*s, spots, { x: Math.cos(a) * 0.068 * s * Math.sin(y / 0.19 * PI), y: y * s, z: Math.sin(a) * 0.068 * s * Math.sin(y / 0.19 * PI), ry: H-a }, 0, 7, 5); } }
function kibble(g, col) { for (let k = 0; k < 5; k++) { const a = k * 1.3; g.ellipsoid(0.03, 0.016, 0.03, shade(col, 0.9 + (k % 2) * 0.15), { x: Math.cos(a) * 0.035 * (k ? 1 : 0), y: 0.016 + (k % 3) * 0.012, z: Math.sin(a) * 0.035 * (k ? 1 : 0), rz: k * 0.4 }, 0, 8, 5, 0, shade(col, 0.7), 0.1, 0.5); } }
function bundle(g, col, mat, len = 0.3, n = 14, w = 0.006) { g.mat = M(mat, 0.4); for (let k = 0; k < n; k++) { const a = k * 2.4, r = 0.012 + (k % 4) * 0.008; g.tube([[Math.cos(a) * r, Math.sin(a) * r, -len / 2], [Math.cos(a) * r * 0.6, Math.sin(a) * r * 0.6, 0], [Math.cos(a) * r * 1.1, Math.sin(a) * r * 1.1, len / 2]], [w, w, w * 0.7], shade(col, 0.85 + (k % 3) * 0.12), null, 0, 4); } g.mat = 0; lash(g, 0, 0.034, 2); }
function crystalCluster(g, col, n = 5, s = 1) { for (let k = 0; k < n; k++) { const a = k * 2.2, t = k ? 0.4 : 0; g.cyl(0.02 * s, 0.003, (0.11 - k * 0.012) * s, col, { x: Math.cos(a) * 0.02 * s * (k ? 1 : 0), y: 0, z: Math.sin(a) * 0.02 * s * (k ? 1 : 0), rx: Math.sin(a) * t, rz: Math.cos(a) * t }, 0, 6, 0.35); } }
// 防具
function armorPiece(g, slot, mt) {
  const C = { asc: [0x2e333a, MAT.METAL], cloth: [0xb8a888, MAT.CLOTH], hide: [0x7a5232, MAT.LEATHER], fur: [0xd8d0c4, MAT.LEATHER], chitin: [0x3a3a30, MAT.BONE], flak: [0x7a7e80, MAT.METAL], haz: [0xd8b830, MAT.CLOTH], tek: [0x1e242c, MAT.METAL] }[mt] || [0x888888, MAT.CLOTH];
  const [col, mat] = C; g.mat = M(mat, 0.6); const fur = mt === 'fur';
  switch (slot) {
    case 'head':
      g.ellipsoid(0.13, 0.11, 0.14, col, { y: 0.06 }, 0, 14, 8, 0, shade(col, 0.8), fur ? 0.12 : 0.02, 0.4);
      if (mt === 'gasmask' || mt === 'scuba') { // v12.6：マスクの形（ゴーグル・吸収缶／シュノーケル）
        const sc = mt === 'scuba'; g.mat = M(MAT.METAL, 0.3); for (const s of [-1, 1]) { g.cyl(0.035, 0.035, 0.03, 0x2a2c30, { x: s * 0.05, y: 0.07, z: 0.13, rx: Math.PI / 2 }, 0, 12); g.cyl(0.028, 0.028, 0.006, sc ? [0.5, 0.8, 0.95] : [0.35, 0.55, 0.4], { x: s * 0.05, y: 0.07, z: 0.158, rx: Math.PI / 2 }, 0, 12, 0.3); }
        if (sc) { g.ellipsoid(0.1, 0.06, 0.035, [0.55, 0.75, 0.85], { y: 0.06, z: 0.14 }, 0, 12, 6, 0.15); g.mat = M(MAT.LEATHER, 0.3); g.tube([[0.09, 0.0, 0.1], [0.12, 0.12, 0.06], [0.11, 0.26, 0.0]], [0.014, 0.014, 0.013], 0xe0a020, null, 0, 6); }
        else { g.mat = M(MAT.LEATHER, 0.4); g.ellipsoid(0.07, 0.06, 0.06, 0x2a2e30, { y: -0.02, z: 0.13 }, 0, 10, 6); g.mat = M(MAT.METAL, 0.5); for (const s of [-1, 1]) g.cyl(0.032, 0.032, 0.06, 0x4a5a3a, { x: s * 0.07, y: -0.04, z: 0.15, rz: s * 1.1, rx: 0.4 }, 0, 10); }
        g.mat = 0; }
      else if (mt === 'flak' || mt === 'chitin') { g.box(0.2, 0.04, 0.03, shade(col, 0.7), { y: 0.04, z: 0.14 }); for (const s of [-1, 1]) rivet(g, s * 0.1, 0.06, 0.13); g.ellipsoid(0.02, 0.06, 0.12, shade(col, 0.85), { y: 0.15 }, 0, 6, 4); }
      else if (mt === 'cloth') { g.tube([[0, -0.01, -0.13], [0, -0.06, -0.18]], [0.03, 0.015], col, null, 0, 6); }
      else { g.ellipsoid(0.15, 0.035, 0.16, shade(col, 0.85), { y: 0.0 }, 0, 12, 4); if (fur) for (const s of [-1, 1]) g.ellipsoid(0.05, 0.06, 0.04, col, { x: s * 0.13, y: -0.02 }, 0, 6, 4, 0, null, 0.2); }
      break;
    case 'chest':
      // 胴（縦向きチューブの半径は [奥行き, 幅]）＋袖＋襟ぐり
      g.tube([[0, -0.22, 0], [0, -0.05, 0.005], [0, 0.12, 0.01], [0, 0.2, 0]], [[0.1, 0.15], [0.095, 0.155], [0.105, 0.18], [0.08, 0.16]], col, null, 0, 14, shade(col, 0.85), false);
      for (const s of [-1, 1]) { g.ellipsoid(0.065, 0.06, 0.07, shade(col, 0.97), { x: s * 0.165, y: 0.17 }, 0, 9, 6, 0, null, fur ? 0.15 : 0.02); g.tube([[s * 0.17, 0.17, 0], [s * 0.24, 0.07, 0.005], [s * 0.27, -0.0, 0.01]], [0.058, 0.052, 0.05], col, null, 0, 10, shade(col, 0.85), false); g.tube([[s * 0.265, 0.005, 0.01], [s * 0.27, -0.01, 0.01]], [0.051, 0.051], shade(col, 0.6), null, 0, 10); }
      g.tube(arc(11, t => [Math.cos(t * PI * 2) * 0.07, 0.205, 0.02 + Math.sin(t * PI * 2) * 0.05]), arc(11, () => 0.012), shade(col, 0.7), null, 0, 5); g.ellipsoid(0.065, 0.006, 0.045, 0x1a1410, { y: 0.2, z: 0.02 }, 0, 10, 3);
      if (mt === 'flak' || mt === 'chitin') for (let k = 0; k < 3; k++) { g.box(0.3, 0.07, 0.03, shade(col, 0.8 + k * 0.05), { y: -0.1 + k * 0.1, z: 0.11 }); rivet(g, -0.13, -0.1 + k * 0.1, 0.13); rivet(g, 0.13, -0.1 + k * 0.1, 0.13); }
      if (mt === 'hide' || mt === 'fur') { g.mat = M(MAT.ROPE, 0.6); for (let k = 0; k < 4; k++) g.tube([[-0.03, 0.12 - k * 0.07, 0.115], [0.03, 0.09 - k * 0.07, 0.115]], [0.004, 0.004], ROPE, null, 0, 4); }
      if (mt === 'cloth') { g.mat = M(MAT.LEATHER, 0.6); g.tube(arc(9, t => [Math.cos(t * PI * 2) * 0.13, -0.17, Math.sin(t * PI * 2) * 0.1]), arc(9, () => 0.012), LEATH, null, 0, 4); }
      break;
    case 'hands':
      for (const s of [-1, 1]) { g.ellipsoid(0.045, 0.028, 0.055, col, { x: s * 0.07 }, 0, 8, 5, 0, null, fur ? 0.12 : 0.02); for (let k = 0; k < 4; k++) g.tube([[s * 0.07 + (k - 1.5) * 0.018, 0.005, 0.045], [s * 0.07 + (k - 1.5) * 0.02, -0.01, 0.085], [s * 0.07 + (k - 1.5) * 0.02, -0.03, 0.1]], [0.009, 0.008, 0.007], col, null, 0, 5); g.tube([[s * 0.07, 0, -0.05], [s * 0.07, 0, -0.1]], [0.04, 0.045], shade(col, 0.85), null, 0, 8); if (mt === 'flak') rivet(g, s * 0.07, 0.03, 0.0); }
      break;
    case 'legs':
      g.tube([[0, 0.2, 0], [0, 0.17, 0]], [[0.14, 0.1], [0.14, 0.1]], shade(col, 0.85), null, 0, 10);
      for (const s of [-1, 1]) g.tube([[s * 0.07, 0.17, 0], [s * 0.08, -0.05, 0.01], [s * 0.085, -0.25, 0]], [0.07, 0.058, 0.05], col, null, 0, 9, shade(col, 0.85));
      if (mt === 'flak' || mt === 'chitin') for (const s of [-1, 1]) { g.ellipsoid(0.05, 0.06, 0.03, shade(col, 0.8), { x: s * 0.08, y: -0.05, z: 0.055 }, 0, 8, 5); rivet(g, s * 0.08, -0.05, 0.085); }
      g.mat = M(MAT.LEATHER, 0.6); g.tube(arc(9, t => [Math.cos(t * PI * 2) * 0.145, 0.19, Math.sin(t * PI * 2) * 0.105]), arc(9, () => 0.012), LEATH, null, 0, 4); rivet(g, 0, 0.19, 0.11, 0.012, 0x8a7a5a);
      break;
    case 'feet':
      for (const s of [-1, 1]) { g.tube([[s * 0.07, 0.14, -0.02], [s * 0.07, 0.04, -0.01]], [0.042, 0.045], col, null, 0, 8, null, false); g.ellipsoid(0.045, 0.035, 0.09, col, { x: s * 0.07, y: 0.03, z: 0.03 }, 0, 9, 6, 0, shade(col, 0.75), fur ? 0.12 : 0.02); g.mat = M(MAT.LEATHER, 0.8); g.ellipsoid(0.048, 0.012, 0.095, 0x3a2a1c, { x: s * 0.07, y: 0.005, z: 0.03 }, 0, 9, 3); g.mat = M(mat, 0.6); }
      break;
  }
  g.mat = 0;
}
function saddle(g, sp) {
  const big = { bronto: 1.6, diplo: 1.3, paracer: 1.5, mammoth: 1.3, rex: 1.3, giga: 1.4, spino: 1.3, quetz: 1.5, mosa: 1.4, basilo: 1.4, theri: 1.3, megather: 1.2, yuty: 1.25, stego: 1.2, trike: 1.15 }[sp] || 1;
  const s = big * 0.9;
  g.mat = M(MAT.LEATHER, 0.55); g.tube(arc(7, t => [0, 0.06 * s - Math.sin(t * PI) * 0.035 * s, (t - 0.5) * 0.5 * s]), arc(7, t => [0.17 * s, 0.05 * s]), 0x7a4e2c, null, 0, 10, 0x5a3820);
  g.ellipsoid(0.12 * s, 0.07 * s, 0.05 * s, 0x6a4426, { y: 0.1 * s, z: -0.24 * s }, 0, 10, 6); g.ellipsoid(0.07 * s, 0.07 * s, 0.05 * s, 0x6a4426, { y: 0.1 * s, z: 0.24 * s }, 0, 8, 6);
  g.mat = M(MAT.CLOTH, 0.6); g.tube(arc(7, t => [0, 0.03 * s - Math.sin(t * PI) * 0.03 * s, (t - 0.5) * 0.6 * s]), arc(7, () => [0.22 * s, 0.02 * s]), 0x8a3a2a, null, 0, 10, 0x6a2a1e);
  g.mat = M(MAT.LEATHER, 0.7); for (const x of [-1, 1]) { g.tube([[x * 0.2 * s, 0.03 * s, 0.05 * s], [x * 0.22 * s, -0.12 * s, 0.05 * s], [x * 0.2 * s, -0.26 * s, 0.04 * s]], [0.012 * s, 0.012 * s, 0.012 * s], 0x4a3018, null, 0, 4); g.mat = M(MAT.METAL, 0.7); g.tube(arc(9, t => [x * 0.205 * s, -0.27 * s + Math.sin(t * PI * 2) * 0.035 * s, 0.04 * s + Math.cos(t * PI * 2) * 0.035 * s]), arc(9, () => 0.006 * s), DIRON, null, 0, 4); g.mat = M(MAT.LEATHER, 0.7); }
  for (const z of [-0.18, 0.18]) for (const x of [-1, 1]) rivet(g, x * 0.13 * s, 0.075 * s, z * s, 0.009 * s, 0x9a8a5a);
  g.mat = 0;
}

// 道具・武器（握る位置が原点、+z が先端）
function tool(g, mdl) {
  switch (mdl) {
    case 'pick': handle(g, -0.16, 0.6); knapped(g, 0.045, 0.04, 0.05, STONE, { z: 0.56 }); knapped(g, 0.16, 0.03, 0.035, FLINT, { x: 0.12, z: 0.56, rz: -0.15 }); knapped(g, 0.12, 0.028, 0.032, FLINT, { x: -0.1, z: 0.56, rz: 0.2 }); lash(g, 0.54, 0.032, 3); lash(g, 0.6, 0.03, 2); knot(g, 0.03, -0.02, 0.5); break;
    case 'axe': handle(g, -0.16, 0.55); knapped(g, 0.03, 0.11, 0.09, FLINT, { y: 0.07, z: 0.5 }); g.mat = M(MAT.STONE, 0.4); g.box(0.012, 0.16, 0.012, 0x6a6864, { y: 0.11, z: 0.585 }); g.mat = 0; lash(g, 0.47, 0.032, 3); knot(g, 0.03, -0.02, 0.44); break;
    case 'pickm': handle(g, -0.16, 0.6, 0.0135, 0.5); g.mat = M(MAT.METAL, 0.4); // v12.6：鍛えた鉄のつるはし（とがった先とノミの先、柄を通す目、くさび、刃先は磨かれて光る）
      g.tube([[0, 0.014, 0.57], [0.1, 0.008, 0.572], [0.19, -0.014, 0.567], [0.26, -0.046, 0.559]], [0.033, 0.027, 0.016, 0.003], IRON, null, 0, 7);
      g.tube([[0, 0.014, 0.57], [-0.1, 0.008, 0.572], [-0.18, -0.012, 0.567], [-0.235, -0.036, 0.561]], [0.033, 0.029, 0.024, 0.012], IRON, null, 0, 7);
      g.box(0.004, 0.034, 0.03, 0xc8ccd0, { x: -0.24, y: -0.038, z: 0.561, rz: 0.35 }); // ノミ先の磨かれた刃
      g.box(0.07, 0.066, 0.085, DIRON, { z: 0.57, y: 0.004 }); g.box(0.078, 0.012, 0.09, 0x4a4d50, { z: 0.57, y: 0.04 }); g.box(0.078, 0.012, 0.09, 0x4a4d50, { z: 0.57, y: -0.032 });
      g.mat = M(MAT.METAL, 0.05); g.cyl(0.012, 0.002, 0.03, 0xd8dce0, { x: 0.25, y: -0.042, z: 0.559, rz: 1.35 }, 0, 6); g.mat = M(MAT.WOODZ, 0.5); g.box(0.008, 0.03, 0.03, DWOOD, { z: 0.57, y: 0.045 }); // 先の光る所・頭の上のくさび
      for (const s of [-1, 1]) rivet(g, 0, s * 0.036, 0.57, 0.01); g.mat = 0; break;
    case 'axem': handle(g, -0.16, 0.56, 0.0135, 0.5); g.mat = M(MAT.METAL, 0.45); // v12.6：鉄の斧（ひげのある刃・背の頭・磨かれた刃先・くさび）
      g.tube([[0, 0.0, 0.53], [0, 0.07, 0.545], [0, 0.13, 0.555]], [[0.012, 0.035], [0.008, 0.07], [0.004, 0.1]], IRON, null, 0, 8);
      g.mat = M(MAT.METAL, 0.04); g.tube([[0, 0.128, 0.465], [0, 0.136, 0.555], [0, 0.128, 0.645]], [0.0032, 0.0036, 0.0032], 0xdadee2, null, 0, 5); g.mat = M(MAT.METAL, 0.5); // 研いだ刃先
      g.box(0.055, 0.06, 0.07, DIRON, { z: 0.54, y: -0.01 }); g.box(0.05, 0.035, 0.05, 0x4c4f52, { z: 0.54, y: -0.055 }); // 柄の目と背の頭
      rivet(g, 0.03, 0, 0.54, 0.009); rivet(g, -0.03, 0, 0.54, 0.009); g.mat = M(MAT.WOODZ, 0.5); g.box(0.008, 0.02, 0.03, DWOOD, { z: 0.57, y: -0.01 }); g.mat = 0; break;
    case 'sickle': handle(g, -0.12, 0.28, 0.013, 0.5); g.mat = M(MAT.METAL, 0.55); g.tube(arc(8, t => [0, Math.sin(t * PI * 0.9) * 0.16, 0.28 + Math.sin(t * PI * 0.55) * 0.2 - t * t * 0.08]), arc(8, t => [0.004, 0.02 * (1 - t * 0.85)]), IRON, null, 0, 6); rivet(g, 0.02, 0, 0.27); rivet(g, -0.02, 0, 0.27); g.mat = 0; break;
    case 'torch': g.mat = M(MAT.WOODZ, 0.7); g.tube([[0, 0, -0.15], [0, 0, 0.1], [0, 0, 0.42]], [0.014, 0.015, 0.024], DWOOD, null, 0, 8); g.mat = M(MAT.CLOTH, 0.9); g.tube([[0, 0, 0.36], [0, 0, 0.5]], [0.04, 0.035], 0x7a6a50, null, 0, 9, null, true); g.mat = M(MAT.CHAR, 0); g.ellipsoid(0.042, 0.042, 0.05, 0x1a120c, { z: 0.5 }, 0, 9, 6, 0, null, 0.15, 0.5); g.mat = 0; lash(g, 0.38, 0.042, 2); break;
    case 'spear': g.mat = M(MAT.WOODZ, 0.6); g.tube([[0, 0, -0.55], [0.004, 0, 0.4], [0, 0, 1.3]], [0.0135, 0.016, 0.0145], WOOD, null, 0, 8); knapped(g, 0.03, 0.012, 0.11, FLINT, { z: 1.39 }); lash(g, 1.29, 0.024, 4); g.mat = M(MAT.LEATHER, 0.7); g.tube([[0, 0, -0.1], [0, 0, 0.12]], [0.015, 0.015], LEATH, null, 0, 8); g.mat = 0; g.fol = 1; for (let k = 0; k < 2; k++) g.blade(0.02, 0.08, 0x9a2a1a, { y: -0.02, z: 1.24, rx: PI - 0.4 + k * 0.4, ry: k }, 0, 0.1); g.fol = 0; break;
    case 'club': g.mat = M(MAT.WOODZ, 0.75); g.tube([[0, 0, -0.14], [0, 0, 0.1], [0.005, 0.005, 0.3], [0, 0.01, 0.55]], [0.015, 0.016, 0.042, 0.065], WOOD, null, 0, 9, DWOOD); g.ellipsoid(0.065, 0.068, 0.06, WOOD, { z: 0.56 }, 0, 9, 6, 0, null, 0.12, 0.5); for (let k = 0; k < 4; k++) g.ellipsoid(0.02, 0.018, 0.022, DWOOD, { x: Math.cos(k * 1.7) * 0.05, y: Math.sin(k * 1.7) * 0.05, z: 0.38 + k * 0.05 }, 0, 6, 4); g.mat = M(MAT.LEATHER, 0.7); g.tube([[0, 0, -0.1], [0, 0, 0.1]], [0.0165, 0.0165], LEATH, null, 0, 8); g.mat = 0; lash(g, 0.11, 0.019, 2); break;
    case 'sword': g.mat = M(MAT.METAL, 0.3); // v12.6：鉄の剣（樋の溝・研いだ刃・反った鍔・革を巻いた握り・柄頭）
      g.tube([[0, 0, 0.1], [0, 0, 0.5], [0, 0, 0.86], [0, 0, 0.95]], [[0.006, 0.026], [0.006, 0.024], [0.005, 0.02], [0.002, 0.002]], IRON, null, 0, 6);
      g.box(0.003, 0.006, 0.6, 0x45484c, { x: 0.006, z: 0.42 }); g.box(0.003, 0.006, 0.6, 0x45484c, { x: -0.006, z: 0.42 }); // 樋
      g.mat = M(MAT.METAL, 0.04); for (const s2 of [-1, 1]) g.tube([[0, s2 * 0.025, 0.12], [0, s2 * 0.023, 0.5], [0, s2 * 0.019, 0.86], [0, s2 * 0.002, 0.95]], [0.0018, 0.0018, 0.0016, 0.001], 0xdfe3e7, null, 0, 4); // 研いだ刃
      g.mat = M(MAT.METAL, 0.45); g.tube([[0, -0.085, 0.07], [0, -0.04, 0.095], [0, 0, 0.1], [0, 0.04, 0.095], [0, 0.085, 0.07]], [0.009, 0.011, 0.013, 0.011, 0.009], DIRON, null, 0, 6); // 反った鍔
      for (const s2 of [-1, 1]) g.ellipsoid(0.012, 0.012, 0.012, DIRON, { y: s2 * 0.087, z: 0.068 }, 0, 6, 4);
      g.mat = M(MAT.LEATHER, 0.7); g.tube([[0, 0, -0.11], [0, 0, 0.085]], [0.0138, 0.0135], 0x4a3018, null, 0, 8); g.mat = 0; for (let k = 0; k < 7; k++) lash(g, -0.1 + k * 0.03, 0.0148, 1, 0x3a2412); // 握りの革ひも
      g.mat = M(MAT.METAL, 0.4); g.cyl(0.024, 0.02, 0.022, DIRON, { z: -0.135, rx: Math.PI / 2 }, 0, 10); g.ellipsoid(0.02, 0.02, 0.016, 0x6a6d70, { z: -0.15 }, 0, 8, 5); g.mat = 0; break;
    case 'climbp': // v12.6：クライミングピック（反った刃にギザギザ、背は平たい手斧、下には石突き、手首を通す革ひも）
      g.mat = M(MAT.METAL, 0.45); g.tube([[0, 0, -0.2], [0, 0, 0.1], [0.005, 0, 0.38]], [0.016, 0.015, 0.014], 0x3c5a7a, null, 0, 8); // 青い金属の柄
      g.mat = M(MAT.LEATHER, 0.6); g.tube([[0, 0, -0.16], [0, 0, 0.0]], [0.018, 0.018], 0x2a2a2a, null, 0, 8); g.mat = 0; for (let k = 0; k < 5; k++) lash(g, -0.15 + k * 0.035, 0.019, 1, 0x1a1a1a);
      g.mat = M(MAT.METAL, 0.35); g.tube([[0, 0.0, 0.4], [0.07, 0.0, 0.41], [0.15, 0.0, 0.39], [0.21, 0.0, 0.35], [0.25, 0.0, 0.3]], [0.014, 0.012, 0.009, 0.006, 0.0015], IRON, null, 0, 6);
      for (let k = 0; k < 4; k++) g.cyl(0.006, 0.0005, 0.014, 0x7a7c7e, { x: 0.08 + k * 0.035, y: 0, z: 0.395 - k * 0.012 - k * k * 0.003, rx: Math.PI }, 0, 4); // 刃の下のギザギザ
      g.tube([[0, 0, 0.4], [-0.06, 0, 0.405], [-0.1, 0, 0.4]], [[0.006, 0.014], [0.004, 0.018], [0.002, 0.022]], IRON, null, 0, 6); // 背の手斧
      g.box(0.04, 0.03, 0.06, DIRON, { z: 0.395 }); g.mat = M(MAT.METAL, 0.3); g.cyl(0.014, 0.002, 0.06, 0x707274, { z: -0.26 }, 0, 6, 0, false); g.mat = 0; // 石突き
      g.mat = M(MAT.LEATHER, 0.6); g.tube([[0, 0.012, -0.05], [0.04, 0.03, -0.11], [0.02, 0.05, -0.2], [-0.02, 0.03, -0.13], [0, 0.012, -0.07]], [0.005, 0.005, 0.005, 0.005, 0.005], 0x8a2a22, null, 0, 4); g.mat = 0; break;
    case 'skin': g.mat = M(MAT.LEATHER, 0.6); g.ellipsoid(0.09, 0.13, 0.065, 0x8b5a2b, { y: -0.06, z: 0.06 }, 0, 12, 9, 0, 0x6a4020, 0.08, 0.4); g.tube([[0, 0.06, 0.06], [0, 0.12, 0.06]], [0.03, 0.022], 0x7a4a22, null, 0, 8); g.mat = M(MAT.WOODY, 0.5); g.cyl(0.02, 0.018, 0.035, 0x8a6a48, { y: 0.13, z: 0.06 }, 0, 8); g.mat = 0; lash(g, 0, 0, 0); { const pm = g.mat; g.mat = M(MAT.ROPE, 0.6); g.tube([[0, 0.1, 0.06], [0.08, 0.03, 0.06], [0.1, -0.12, 0.06]], [0.005, 0.005, 0.005], ROPE, null, 0, 4); g.mat = pm; } break;
    case 'sling': g.mat = M(MAT.LEATHER, 0.6); g.ellipsoid(0.04, 0.015, 0.05, LEATH, { y: -0.18, z: 0.03 }, 0, 8, 4); g.mat = M(MAT.ROPE, 0.5); g.tube([[0, 0, 0], [0.03, -0.1, 0.02], [0.035, -0.18, 0.03]], [0.004, 0.004, 0.004], ROPE, null, 0, 4); g.tube([[0, 0, 0], [-0.03, -0.1, 0.02], [-0.035, -0.18, 0.03]], [0.004, 0.004, 0.004], ROPE, null, 0, 4); g.mat = 0; knapped(g, 0.025, 0.022, 0.024, STONE, { y: -0.17, z: 0.03 }); break;
    case 'bow': { g.mat = M(MAT.WOODY, 0.55); const L = arc(9, t => [0, (t - 0.5) * 1.1, 0.12 - Math.pow(Math.abs(t - 0.5) * 2, 1.6) * 0.16]); g.tube(L, arc(9, t => 0.012 + (1 - Math.abs(t - 0.5) * 2) * 0.01), WOOD, null, 0, 7, DWOOD); g.mat = M(MAT.LEATHER, 0.7); g.tube([[0, -0.07, 0.12], [0, 0.07, 0.12]], [0.024, 0.024], LEATH, null, 0, 8); g.mat = M(MAT.ROPE, 0.3); g.tube([[0, -0.55, -0.04], [0, 0, -0.03], [0, 0.55, -0.04]], [0.003, 0.003, 0.003], 0xe0d8c0, null, 0, 4); g.mat = 0; lash(g, 0, 0, 0); break; }
    case 'xbow': g.mat = M(MAT.WOODZ, 0.55); g.box(0.05, 0.06, 0.62, WOOD, { z: 0.18, y: 0.0 }); g.box(0.045, 0.12, 0.06, WOOD, { z: -0.1, y: -0.06, rx: 0.4 }); g.mat = M(MAT.METAL, 0.5); g.tube([[-0.34, 0, 0.42], [-0.15, 0, 0.47], [0, 0, 0.48], [0.15, 0, 0.47], [0.34, 0, 0.42]], [0.008, 0.012, 0.014, 0.012, 0.008], IRON, null, 0, 6); g.box(0.03, 0.03, 0.06, DIRON, { y: -0.04, z: 0.05 }); rivet(g, 0.028, 0, 0.45); rivet(g, -0.028, 0, 0.45); g.mat = M(MAT.ROPE, 0.3); g.tube([[-0.34, 0, 0.42], [0, 0.0, 0.2], [0.34, 0, 0.42]], [0.003, 0.003, 0.003], 0xe0d8c0, null, 0, 4); g.mat = 0; break;
    case 'pistol': g.mat = M(MAT.WOODZ, 0.6); g.tube([[0, -0.11, -0.03], [0, -0.03, 0.0], [0, 0.01, 0.04]], [[0.018, 0.026], [0.016, 0.024], [0.016, 0.022]], DWOOD, null, 0, 8); g.mat = M(MAT.METAL, 0.55); g.tube([[0, 0.025, 0.0], [0, 0.03, 0.3]], [0.014, 0.012], DIRON, null, 0, 8); g.box(0.03, 0.04, 0.08, IRON, { y: 0.015, z: 0.04 }); g.box(0.01, 0.035, 0.015, DIRON, { y: 0.05, z: 0.0, rx: -0.4 }); g.tube(arc(7, t => [0, -0.01 - Math.sin(t * PI) * 0.03, 0.02 + t * 0.06]), arc(7, () => 0.003), DIRON, null, 0, 4); g.mat = 0; break;
    case 'rifle': g.mat = M(MAT.WOODZ, 0.55); g.box(0.045, 0.06, 0.75, WOOD, { z: 0.2 }); g.tube([[0, -0.02, -0.15], [0, -0.07, -0.42]], [[0.025, 0.05], [0.025, 0.08]], WOOD, null, 0, 8); g.mat = M(MAT.METAL, 0.5); g.tube([[0, 0.045, 0.0], [0, 0.045, 1.0]], [0.014, 0.012], DIRON, null, 0, 8); for (const z of [0.35, 0.55]) g.tube([[0, 0.02, z], [0, 0.02, z + 0.03]], [[0.032, 0.05], [0.032, 0.05]], IRON, null, 0, 8); g.box(0.035, 0.05, 0.12, IRON, { y: 0.04, z: 0.02 }); g.cyl(0.006, 0.006, 0.05, IRON, { x: 0.03, y: 0.05, z: 0.04, rz: -1.2 }, 0, 5); g.mat = 0; break;
    case 'ar': g.mat = M(MAT.METAL, 0.3); g.box(0.05, 0.09, 0.5, 0x2e3032, { z: 0.15 }); g.box(0.045, 0.12, 0.05, 0x2a2a2a, { y: -0.08, z: 0.0, rx: 0.3 }); g.box(0.04, 0.15, 0.06, 0x2e3032, { y: -0.12, z: 0.2, rx: -0.2 }); g.tube([[0, 0.02, 0.4], [0, 0.02, 0.72]], [0.012, 0.011], 0x1e2022, null, 0, 8); g.box(0.04, 0.06, 0.28, 0x2e3032, { y: -0.01, z: -0.2 }); g.box(0.03, 0.035, 0.12, 0x1e2022, { y: 0.065, z: 0.15 }); g.mat = 0; break;
    // v11
    case 'spyglass': g.mat = M(MAT.METAL, 0.35); g.tube([[0, 0, -0.12], [0, 0, 0.06], [0, 0, 0.2]], [0.022, 0.026, 0.03], 0xb08a3a, null, 0, 12); g.tube([[0, 0, 0.2], [0, 0, 0.34]], [0.034, 0.036], 0x8a6a2a, null, 0, 12); g.mat = M(MAT.LEATHER, 0.5); g.tube([[0, 0, -0.02], [0, 0, 0.12]], [0.028, 0.028], LEATH, null, 0, 10); g.mat = 0; g.cyl(0.03, 0.03, 0.004, 0x9ad8ff, { z: 0.343, rx: H }, 0, 10, 0.4); break;
    case 'binoc': g.mat = M(MAT.METAL, 0.3); for (const x of [-0.045, 0.045]) { g.tube([[x, 0, -0.06], [x, 0, 0.1]], [0.026, 0.032], 0x2e3236, null, 0, 10); g.cyl(0.028, 0.028, 0.004, 0x7ac8ff, { x, z: 0.102, rx: H }, 0, 10, 0.4); } g.box(0.06, 0.03, 0.06, 0x3a3e42, { y: 0.01, z: 0.02 }); g.mat = 0; break;
    case 'gps': g.mat = M(MAT.METAL, 0.3); g.box(0.07, 0.13, 0.025, 0x2a3a2a, {}); g.box(0.055, 0.06, 0.004, 0x60e0a0, { y: 0.025, z: 0.013 }, 0, 0.8); g.cyl(0.006, 0.006, 0.07, 0x1a1a1a, { x: 0.025, y: 0.09 }, 0, 6); g.mat = 0; break;
    case 'det': g.mat = M(MAT.METAL, 0.4); g.box(0.07, 0.11, 0.04, 0x3a3e42, {}); g.cyl(0.004, 0.004, 0.09, 0x1a1a1a, { x: 0.02, y: 0.09 }, 0, 5); g.mat = 0; g.cyl(0.018, 0.018, 0.012, 0xe02010, { y: 0.02, z: 0.024, rx: H }, 0, 8, 0.5); break;
    case 'shotgun': g.mat = M(MAT.WOODZ, 0.5); g.tube([[0, -0.02, -0.12], [0, -0.06, -0.4]], [[0.024, 0.05], [0.026, 0.07]], DWOOD, null, 0, 8); g.mat = M(MAT.METAL, 0.45); g.box(0.045, 0.07, 0.3, 0x3a3e42, { z: 0.05 }); g.tube([[0, 0.025, 0.1], [0, 0.025, 0.78]], [0.016, 0.015], 0x2a2c2e, null, 0, 8); g.tube([[0, -0.012, 0.2], [0, -0.012, 0.72]], [0.013, 0.013], 0x3a3c3e, null, 0, 8); g.mat = M(MAT.WOODZ, 0.5); g.tube([[0, -0.012, 0.32], [0, -0.012, 0.5]], [0.024, 0.024], WOOD, null, 0, 8); g.mat = 0; break;
    case 'netgun': g.mat = M(MAT.METAL, 0.45); g.tube([[0, 0.04, -0.4], [0, 0.04, 0.42]], [0.05, 0.05], 0x4a4a42, null, 0, 10); g.tube([[0, 0.04, 0.42], [0, 0.04, 0.62]], [0.06, 0.13], 0x3a3a34, null, 0, 12); g.mat = M(MAT.ROPE, 0.6); g.ellipsoid(0.1, 0.1, 0.06, 0xb89868, { y: 0.04, z: 0.6 }); g.mat = M(MAT.WOOD, 0.4); g.box(0.04, 0.14, 0.05, 0x5a3a22, { y: -0.07, z: -0.05, rx: 0.25 }); g.box(0.05, 0.08, 0.3, 0x5a3a22, { y: -0.02, z: -0.42 }); g.mat = M(MAT.METAL, 0.45); g.box(0.035, 0.1, 0.04, 0x2a2c2e, { y: -0.06, z: 0.2 }); g.mat = 0; break; // v11.9：ネットガン
    case 'rocketl': g.mat = M(MAT.METAL, 0.45); g.tube([[0, 0.04, -0.55], [0, 0.04, 0.6]], [0.07, 0.07], 0x4a5a3a, null, 0, 12); g.tube([[0, 0.04, 0.6], [0, 0.04, 0.66]], [0.08, 0.085], 0x2a2c2e, null, 0, 12); g.box(0.04, 0.14, 0.05, 0x2a2c2e, { y: -0.06, z: 0.0, rx: 0.2 }); g.box(0.04, 0.12, 0.05, 0x2a2c2e, { y: -0.06, z: 0.22 }); g.box(0.04, 0.05, 0.12, 0x2a2c2e, { x: -0.07, y: 0.1, z: 0.1 }); g.mat = 0; break;
    case 'tekrifle': g.mat = M(MAT.METAL, 0.15); g.box(0.05, 0.09, 0.6, 0x1e242c, { z: 0.15 }); g.box(0.045, 0.13, 0.06, 0x1e242c, { y: -0.08, rx: 0.3 }); g.box(0.04, 0.06, 0.3, 0x2a323c, { y: -0.01, z: -0.25 }); g.tube([[0, 0.02, 0.45], [0, 0.02, 0.8]], [0.02, 0.016], 0x2a323c, null, 0, 8); g.mat = 0; g.box(0.052, 0.012, 0.5, 0x40f0ff, { y: 0.05, z: 0.15 }, 0, 1); g.box(0.012, 0.03, 0.3, 0x40f0ff, { x: 0.028, z: 0.1 }, 0, 1); g.ellipsoid(0.02, 0.02, 0.02, 0x80f8ff, { y: 0.02, z: 0.81 }, 0, 6, 4, 1); break;
    case 'bola': for (let k = 0; k < 3; k++) { const a = k / 3 * PI * 2; knapped(g, 0.03, 0.03, 0.03, STONE, { x: Math.cos(a) * 0.16, y: Math.sin(a) * 0.16, z: 0.08 }); g.mat = M(MAT.ROPE, 0.5); g.tube([[0, 0, 0.06], [Math.cos(a) * 0.08, Math.sin(a) * 0.08, 0.07], [Math.cos(a) * 0.15, Math.sin(a) * 0.15, 0.08]], [0.005, 0.005, 0.005], ROPE, null, 0, 4); g.mat = 0; } knot(g, 0, 0, 0.06, 0.012); break;
  }
}

function special(g, id) {
  const ART = { art_fang: 0x60d0ff, art_pack: 0xff7040, art_wis: 0xc080ff, art_rock: 0xa0e070, art_fire: 0xff4020, art_abyss: 0xb060ff };
  if (id.startsWith('bp_')) { // 設計図：古びた羊皮紙の巻物を、金属の留め具でとめたもの
    g.mat = M(MAT.LEATHER, 0.55); g.tube([[-0.13, 0, 0], [0.13, 0, 0]], [0.034, 0.034], 0xc8b48a, null, 0, 12); g.ellipsoid(0.012, 0.036, 0.036, 0xa89068, { x: 0.135 }, 0, 8, 6); g.ellipsoid(0.012, 0.036, 0.036, 0xa89068, { x: -0.135 }, 0, 8, 6);
    g.box(0.2, 0.004, 0.09, 0xd6c49a, { y: -0.03, z: 0.05, rx: 0.25 }); g.mat = M(MAT.METAL, 0.4); g.tube(arc(13, t => [0.03, Math.cos(t * PI * 2) * 0.037, Math.sin(t * PI * 2) * 0.037]), arc(13, () => 0.006), 0x6a3aa0, null, 0, 4); g.mat = 0; g.ellipsoid(0.014, 0.014, 0.006, 0xb060ff, { x: 0.03, z: 0.04 }, 0, 6, 4, 0.8); return; }
  if (ART[id]) { const c = ART[id]; g.mat = M(MAT.STONE, 0.3); g.cyl(0.07, 0.09, 0.04, 0x4a4e58, {}, 0, 8); g.mat = 0; crystalCluster(g, c, 6, 1.3); g.ellipsoid(0.03, 0.03, 0.03, c, { y: 0.06 }, 0, 6, 4, 1); return; }
  if (id === 'heart_dragon') { g.ellipsoid(0.09, 0.1, 0.08, 0xa01818, { y: 0.1 }, 0, 12, 9, 0.5, 0x600808, 0.08, 0.6); g.tube([[0.02, 0.17, 0], [0.04, 0.24, 0.02]], [0.025, 0.018], 0x801010, null, 0, 6); g.tube([[-0.03, 0.17, 0], [-0.05, 0.23, -0.02]], [0.02, 0.015], 0x801010, null, 0, 6); return; }
  if (id.startsWith('crest_')) { g.mat = M(MAT.METAL, 0.2); g.cyl(0.1, 0.1, 0.02, id === 'crest_queen' ? 0xc9a03a : 0x8a8c90, { rx: H }, 0, 16); g.ellipsoid(0.05, 0.05, 0.02, id === 'crest_queen' ? 0x40ff60 : 0xff4040, { z: 0.012 }, 0, 8, 4, 0.8); g.mat = 0; return; }
  if (id.startsWith('trib_')) { g.mat = M(MAT.BONE, 0.5); if (id === 'trib_claw') g.tube(arc(6, t => [0, Math.sin(t * 1.4) * 0.16, t * 0.12 - t * t * 0.1]), arc(6, t => 0.035 * (1 - t * 0.9)), BONE, null, 0, 7); else if (id === 'trib_mega' || id === 'trib_sarco') g.cyl(0.04, 0.003, 0.14, 0xf4f0e4, {}, 0, 6); else { g.tube(arc(6, t => [0, t * 0.2, Math.sin(t * 1.2) * 0.04]), arc(6, t => 0.03 * (1 - t * 0.9)), id === 'trib_rex' ? 0xf0ead8 : BONE, null, 0, 7); g.ellipsoid(0.035, 0.03, 0.035, 0x8a7a5a, {}, 0, 6, 4); } g.mat = 0; return; }
}

// アイテムIDから3Dモデルを作る（アイコン・手に持った見た目）
export function buildItemModel(id) {
  const it = ITEMS[id]; if (!it) return null; const g = new Geo();
  if(resource(g,id))return g;
  if (it.mdl) { tool(g, it.mdl); return g; }
  if (id.startsWith('saddle_')) { saddle(g, id.slice(7)); return g; }
  if (it.cat === 'armor') { const [mt, slot] = id.split('_'); armorPiece(g, slot, mt); return g; }
  if (it.cat === 'struct' && it.s) return buildStructure(it.s);
  if (it.cat === 'special') { special(g, id); return g; }
  switch (id) {
    // 資源
    case 'wood': g.mat = M(MAT.BARK, 0.6); g.tube([[0, 0, -0.18], [0, 0.005, 0.18]], [0.07, 0.065], 0x5a4028, null, 0, 10, null, false); g.mat = M(MAT.WOODY, 0.3); g.cyl(0.066, 0.066, 0.004, 0xc8a070, { z: 0.18, rx: H }, 0, 12); g.cyl(0.071, 0.071, 0.004, 0xc8a070, { z: -0.18, rx: -H }, 0, 12); g.mat = M(MAT.BARK, 0.6); g.tube([[0.04, 0.03, 0.05], [0.1, 0.07, 0.09]], [0.015, 0.008], 0x5a4028, null, 0, 5); g.mat = 0; break;
    case 'thatch': bundle(g, 0xc9a85a, MAT.THATCH, 0.32, 18, 0.005); break;
    case 'fiber': bundle(g, 0x7a9a40, MAT.THATCH, 0.3, 16, 0.004); break;
    case 'stone': knapped(g, 0.09, 0.065, 0.075, STONE, { y: 0.06 }); knapped(g, 0.05, 0.04, 0.05, 0x9a968e, { x: 0.08, y: 0.03, z: 0.04 }); break;
    case 'flint': knapped(g, 0.06, 0.03, 0.045, FLINT, { y: 0.03, rz: 0.3 }, 0.2); knapped(g, 0.045, 0.025, 0.035, 0x3a3836, { x: 0.06, y: 0.02, z: 0.03, rz: -0.4 }, 0.2); knapped(g, 0.035, 0.02, 0.03, 0x5a5650, { x: -0.05, y: 0.02, z: 0.03 }, 0.2); break;
    case 'metal': knapped(g, 0.08, 0.06, 0.07, 0x4e4a46, { y: 0.05 }, 0.3); g.mat = M(MAT.METAL, 0.8); for (let k = 0; k < 6; k++) g.ellipsoid(0.018, 0.01, 0.02, k % 2 ? 0xb8bcc0 : 0x8a4a28, { x: Math.cos(k * 2.2) * 0.065, y: 0.05 + (k % 3) * 0.02, z: Math.sin(k * 2.2) * 0.055 }, 0, 5, 3); g.mat = 0; break;
    case 'ingot': g.mat = M(MAT.METAL, 0.35); g.tube([[0, 0.02, -0.1], [0, 0.02, 0.1]], [[0.05, 0.035], [0.05, 0.035]], 0x9a9ea2, null, 0, 4); g.box(0.07, 0.01, 0.17, 0xa8acb0, { y: 0.058 }); g.mat = 0; break;
    case 'hide': g.mat = M(MAT.LEATHER, 0.6); g.ellipsoid(0.16, 0.018, 0.12, 0x8a6040, { y: 0.02 }, 0, 12, 4, 0, 0x6a4428, 0.15, 0.6); g.ellipsoid(0.13, 0.016, 0.1, 0x7a5236, { y: 0.045, rz: 0.1, ry: 0.4 }, 0, 12, 4, 0, null, 0.15, 0.6); g.mat = 0; break;
    case 'pelt': g.mat = M(MAT.LEATHER, 0.4); g.ellipsoid(0.15, 0.04, 0.11, 0xd8d0c0, { y: 0.03 }, 0, 12, 6, 0, 0xb0a898, 0.25, 0.8); g.ellipsoid(0.12, 0.035, 0.09, 0xc8c0b0, { y: 0.065, ry: 0.5 }, 0, 10, 6, 0, null, 0.25, 0.8); g.mat = 0; break;
    case 'chitin': g.mat = M(MAT.BONE, 0.4); for (let k = 0; k < 3; k++) g.ellipsoid(0.08, 0.02, 0.06, k % 2 ? 0x3a3a30 : 0x4a4a3a, { y: 0.02 + k * 0.025, x: k * 0.02, rz: 0.2, ry: k }, 0, 10, 5, 0, 0x2a2a20); g.mat = 0; break;
    case 'keratin': g.mat = M(MAT.BONE, 0.5); for (let k = 0; k < 3; k++) g.tube(arc(5, t => [k * 0.04 - 0.04, t * 0.1, Math.sin(t * 1.5) * 0.03]), arc(5, t => 0.02 * (1 - t * 0.85)), 0xc8b890, null, 0, 6); g.mat = 0; break;
    case 'crystal': crystalCluster(g, 0x9ff0ff, 7, 1.4); break;
    case 'obsidian': g.mat = 0; for (let k = 0; k < 3; k++) g.ellipsoid(0.05, 0.035, 0.04, 0x141418, { x: (k - 1) * 0.05, y: 0.03, z: (k % 2) * 0.03, rz: k }, 0, 6, 4, 0, 0x2a2a3a, 0.3, 0.6); break;
    case 'oil': bottle(g, 0x1a1612); break;
    case 'charcoal': g.mat = M(MAT.CHAR, 0); for (let k = 0; k < 4; k++) g.box(0.05, 0.04, 0.09, 0x1a1612, { x: (k % 2) * 0.05 - 0.025, y: 0.02 + (k > 1 ? 0.04 : 0), z: (k % 2) * 0.02, ry: k * 0.6 }); g.mat = 0; break;
    case 'spark': pouch(g, 0x8a7a5a); g.ellipsoid(0.03, 0.01, 0.03, 0xd0c8b0, { y: 0.17 }, 0, 6, 3); break;
    case 'gunpowder': pouch(g, 0x3a3430); g.ellipsoid(0.03, 0.01, 0.03, 0x2a2a2a, { y: 0.17 }, 0, 6, 3); break;
    case 'paste': g.mat = M(MAT.STONE, 0.4); g.cyl(0.08, 0.06, 0.05, 0x8a7a6a, {}, 0, 12); g.mat = 0; g.ellipsoid(0.07, 0.03, 0.07, 0x9a9a92, { y: 0.05 }, 0, 10, 5, 0, null, 0.1, 0.6); break;
    case 'polymer': g.box(0.14, 0.03, 0.1, 0x5a6a80, { y: 0.015 }, 0, 0.0); g.box(0.12, 0.025, 0.08, 0x6a7a90, { y: 0.04, ry: 0.3 }); break;
    case 'elec': g.box(0.14, 0.008, 0.1, 0x1a6a3a, { y: 0.004 }); g.mat = M(MAT.METAL, 0.2); for (let k = 0; k < 4; k++) g.box(0.025, 0.012, 0.025, 0x2a2a2a, { x: -0.045 + k * 0.03, y: 0.014, z: 0.02 }); for (let k = 0; k < 6; k++) g.box(0.1, 0.002, 0.003, 0xc9a03a, { y: 0.009, z: -0.035 + k * 0.008 }); g.mat = 0; break;
    case 'gas': g.mat = M(MAT.METAL, 0.6); g.tube([[0, 0, 0], [0, 0.18, 0]], [0.05, 0.05], 0xc04020, null, 0, 12); g.ellipsoid(0.05, 0.03, 0.05, 0xc04020, { y: 0.18 }, 0, 12, 5); g.cyl(0.015, 0.015, 0.04, DIRON, { y: 0.22 }, 0, 8); g.mat = 0; break;
    // 食べ物
    case 'mejo': berries(g, 0x3a3a9a); break; case 'tinto': berries(g, 0xc02030); break; case 'amar': berries(g, 0xe0b020); break; case 'azul': berries(g, 0x2a70d0); break; case 'narco': berries(g, 0x1a1a22); break; case 'stim': berries(g, 0xe8e8e0); break;
    case 'rareflower': { // v8：レアフラワー（細い茎に、光沢のある赤紫の花びら）
      g.tube([[0, 0, 0], [0.01, 0.08, 0.005], [0, 0.16, 0]], [0.008, 0.007, 0.006], 0x3a6a2a, null, 0, 5);
      for (let k = 0; k < 2; k++) g.ellipsoid(0.035, 0.006, 0.014, 0x4a8a34, { x: (k ? -1 : 1) * 0.03, y: 0.06 + k * 0.03, rz: (k ? 1 : -1) * 0.5 }, 0, 6, 3);
      for (let k = 0; k < 6; k++) { const a = k / 6 * Math.PI * 2; g.ellipsoid(0.03, 0.007, 0.016, k % 2 ? 0xc8307a : 0xe04a90, { x: Math.cos(a) * 0.026, y: 0.165, z: Math.sin(a) * 0.026, ry: -a, rz: 0.35 }, 0, 7, 3); }
      g.ellipsoid(0.012, 0.012, 0.012, 0xf0d040, { y: 0.172 }, 0, 6, 4, 0.3); break; }
    case 'rawmeat': meat(g, 0xb02828); break; case 'cookmeat': meat(g, 0x7a4020, 0, true); break; case 'prime': meat(g, 0xc8384a, 0xf8e8e8); break; case 'cookprime': meat(g, 0x8a4a28, 0, true); break; case 'spoiled': meat(g, 0x5a6a3a, 0x8a8a6a); break; case 'jerky': case 'primejerky': { const c0 = id === 'jerky' ? 0x6a3018 : 0x8a2a20; for (let k = 0; k < 4; k++) g.box(0.05, 0.012, 0.26 - k * 0.02, k % 2 ? c0 : 0x5a2814, { x: (k - 1.5) * 0.055, y: 0.008 + (k % 2) * 0.01, z: 0, ry: (k - 1.5) * 0.12 }); g.box(0.24, 0.006, 0.02, 0x9a8a5a, { y: 0.022 }); break; }
    case 'fertilizer': pouch(g, 0x6a4a2a); g.ellipsoid(0.04, 0.015, 0.04, 0x3a2a1a, { y: 0.17 }, 0, 6, 3); break;
    case 'wegg_f': egg(g, 0x8a3a20, 1.35, 0xe0a040); break; case 'wegg_l': egg(g, 0x3a5a8a, 1.35, 0xd8e8ff); break; case 'wegg_p': egg(g, 0x4a6a2a, 1.35, 0xa060c0); break;
    case 'wyv_milk': bottle(g, 0xe8e4d8, 0x8a6a48); break; case 'salt': pouch(g, 0xd8d0c0); g.ellipsoid(0.03, 0.012, 0.03, 0xf4f2ec, { y: 0.17 }, 0, 6, 3); break;
    case 'abyssite': knapped(g, 0.07, 0.05, 0.06, 0x1e1a24, { y: 0.04 }, 0.4); g.mat = M(MAT.CRYSTAL, 0.85); crystalCluster(g, 0xa060f0, 5, 1.0); g.mat = 0; break;
    case 'egg_s': egg(g, 0xe8e0c8, 0.6); break; case 'egg_m': egg(g, 0xd8e0c0, 0.85); break; case 'egg_l': egg(g, 0xe0d0b0, 1.1); break; case 'fegg': egg(g, 0xc8d8a0, 1.2, 0x4a6a30); break;
    case 'kib_b': kibble(g, 0xb89060); break; case 'kib_q': kibble(g, 0x7a9a50); break; case 'kib_p': kibble(g, 0x9a5aa0); break;
    case 'medbrew': bottle(g, 0xa01828); break; case 'narcotic': bottle(g, 0x2a2030); break; case 'stimulant': bottle(g, 0x80c060); break;
    // 弾
    case 'arrow_s': case 'arrow_t': for (let k = 0; k < 3; k++) { const x = (k - 1) * 0.022; g.mat = M(MAT.WOODZ, 0.4); g.tube([[x, 0, -0.3], [x, 0, 0.32]], [0.006, 0.006], WOOD, null, 0, 5); g.mat = 0; if (id === 'arrow_t') g.ellipsoid(0.012, 0.012, 0.03, 0x40a0ff, { x, z: 0.34 }, 0, 6, 4, 0.4); else knapped(g, 0.012, 0.005, 0.03, FLINT, { x, z: 0.35 }); g.fol = 1; for (let f = 0; f < 3; f++) g.blade(0.02, 0.06, f ? 0xe8e0d0 : 0xa02020, { x, z: -0.27, rx: -H, ry: f * 2.1 }, 0, 0); g.fol = 0; } lash(g, 0, 0.04, 2); break;
    case 'bullet_s': g.mat = M(MAT.METAL, 0.5); for (let k = 0; k < 6; k++) g.ellipsoid(0.012, 0.012, 0.012, 0x6a6a6a, { x: Math.cos(k) * 0.025 * (k ? 1 : 0), y: 0.012 + (k > 3 ? 0.02 : 0), z: Math.sin(k) * 0.025 * (k ? 1 : 0) }, 0, 6, 4); g.mat = 0; break;
    case 'bullet_r': case 'bullet_a': for (let k = 0; k < 4; k++) { g.mat = M(MAT.METAL, 0.2); g.tube([[k * 0.02 - 0.03, 0, -0.03], [k * 0.02 - 0.03, 0, 0.03]], [0.0075, 0.0075], 0xc9a03a, null, 0, 8); g.ellipsoid(0.0075, 0.0075, 0.015, id === 'bullet_a' ? 0x8a6a4a : 0x9a7a5a, { x: k * 0.02 - 0.03, z: 0.04 }, 0, 6, 4); g.mat = 0; } break;
    case 'dart_t': for (let k = 0; k < 3; k++) { g.mat = M(MAT.METAL, 0.3); g.tube([[k * 0.025 - 0.025, 0, -0.06], [k * 0.025 - 0.025, 0, 0.05]], [0.007, 0.007], 0x8a8a8a, null, 0, 6); g.mat = 0; g.ellipsoid(0.008, 0.008, 0.02, 0x40c0ff, { x: k * 0.025 - 0.025, z: -0.02 }, 0, 6, 4, 0.5); g.cyl(0.002, 0.001, 0.03, 0xdddddd, { x: k * 0.025 - 0.025, z: 0.06, rx: H }, 0, 4); } break;
    // v11
    case 'element': g.mat = M(MAT.CRYSTAL, 0.9); crystalCluster(g, 0x60e8ff, 6, 1.2); g.mat = 0; g.ellipsoid(0.04, 0.04, 0.04, 0xb0f8ff, { y: 0.05 }, 0, 8, 6, 1); break;
    case 'eshard': for (let k = 0; k < 4; k++) g.cyl(0.015, 0.002, 0.07, 0x70f0ff, { x: (k - 1.5) * 0.03, y: 0.01, rz: 0.4 + k * 0.3 }, 0, 5, 0.8); break;
    case 'shell': for (let k = 0; k < 4; k++) { g.mat = M(MAT.CLOTH, 0.4); g.tube([[k * 0.026 - 0.04, 0, -0.03], [k * 0.026 - 0.04, 0, 0.04]], [0.011, 0.011], 0xb02020, null, 0, 8); g.mat = M(MAT.METAL, 0.3); g.tube([[k * 0.026 - 0.04, 0, -0.045], [k * 0.026 - 0.04, 0, -0.03]], [0.012, 0.012], 0xc8a040, null, 0, 8); } g.mat = 0; break;
    case 'rocket': g.mat = M(MAT.METAL, 0.4); g.tube([[0, 0, -0.2], [0, 0, 0.16]], [0.04, 0.04], 0x5a6a4a, null, 0, 10); g.cyl(0.04, 0.0, 0.1, 0x3a3a3a, { z: 0.21, rx: H }, 0, 10); g.box(0.12, 0.01, 0.05, 0x3a3a3a, { z: -0.18 }); g.box(0.01, 0.12, 0.05, 0x3a3a3a, { z: -0.18 }); g.mat = 0; break;
    case 'c4': g.box(0.2, 0.08, 0.13, 0xd8c8a0, { y: 0.04 }); g.box(0.21, 0.015, 0.03, 0x2a2a2a, { y: 0.07, z: 0.03 }); g.box(0.21, 0.015, 0.03, 0x2a2a2a, { y: 0.07, z: -0.03 }); g.box(0.06, 0.03, 0.05, 0x2a2e32, { y: 0.095 }); g.box(0.02, 0.015, 0.02, 0xff2010, { x: 0.02, y: 0.115 }, 0, 1); break;
    case 'cryopod': g.mat = M(MAT.METAL, 0.2); g.cyl(0.05, 0.05, 0.03, 0x2a323c, {}, 0, 12); g.cyl(0.05, 0.05, 0.03, 0x2a323c, { y: 0.17 }, 0, 12); g.mat = 0; g.cyl(0.042, 0.042, 0.14, 0x80e8ff, { y: 0.085 }, 0, 12, 0.6); break;
    default: g.mat = M(MAT.CLOTH, 0.5); g.box(0.12, 0.1, 0.12, 0xa08060, { y: 0.05 }); g.mat = 0;
  }
  return g;
}
// 手に持つときの見た目：道具は握り位置そのまま、その他は手のひらに収まる大きさに
export function buildHeldItem(id) {
  const it = ITEMS[id]; if (!it) return null; const g = buildItemModel(id); if (!g) return null;
  // 握ったとき、ツルハシの先・斧の刃が振り下ろす向き（-y）を向くように回す
  if (it.mdl) { const a = { pick: -H, pickm: -H, axe: PI, axem: PI, sickle: PI }[it.mdl]; if (a) { const c = Math.cos(a), sn = Math.sin(a); for (const arr of [g.p, g.n]) for (let i = 0; i < g.vcount; i++) { const x = arr[i * 3], y = arr[i * 3 + 1]; arr[i * 3] = x * c - y * sn; arr[i * 3 + 1] = x * sn + y * c; } } return g; }
  // 大きさを測って 0.22m 程度に縮め、手のひらの上に置く
  let mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9]; for (let i = 0; i < g.vcount; i++) for (let a = 0; a < 3; a++) { const v = g.p[i * 3 + a]; if (v < mn[a]) mn[a] = v; if (v > mx[a]) mx[a] = v; }
  const size = Math.max(mx[0] - mn[0], mx[1] - mn[1], mx[2] - mn[2]); const s = Math.min(1, (it.cat === 'struct' ? 0.26 : 0.24) / Math.max(size, 0.01));
  const cx = (mn[0] + mx[0]) / 2, cy = (mn[1] + mx[1]) / 2, cz = (mn[2] + mx[2]) / 2;
  for (let i = 0; i < g.vcount; i++) { g.p[i * 3] = (g.p[i * 3] - cx) * s; g.p[i * 3 + 1] = (g.p[i * 3 + 1] - cy) * s + 0.02; g.p[i * 3 + 2] = (g.p[i * 3 + 2] - cz) * s + 0.07; }
  return g;
}
// 1つ目のアイテムモデルの外接（アイコンのカメラ合わせ）
export function geoBounds(g) {
  let mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9]; for (let i = 0; i < g.vcount; i++) for (let a = 0; a < 3; a++) { const v = g.p[i * 3 + a]; if (v < mn[a]) mn[a] = v; if (v > mx[a]) mx[a] = v; }
  return { c: [(mn[0] + mx[0]) / 2, (mn[1] + mx[1]) / 2, (mn[2] + mx[2]) / 2], r: Math.hypot(mx[0] - mn[0], mx[1] - mn[1], mx[2] - mn[2]) / 2, mn, mx };
}
