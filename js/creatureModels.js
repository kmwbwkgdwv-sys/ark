import {shapeFor, hindFoot, foldedArm, sail, dorsalPlates, jawSamples} from './profiles.js';
import {plate as boss,knuckles,forelimb} from './sculpt.js';
import {legHide,mantle,attach,restOrigins} from './dermis.js';
import {soften} from './contours.js';
// 生物の詳細モデル（チューブ構造・目・歯・爪・模様）と人型
import { Geo, MAT, M } from './engine/geom.js';
import { furCoat, setMask, ribs, rings, tubeAt, mixHex, MUD, seedOf, sculpt, prof, surfPt, folds, hemRing, stitches, plate } from './anatomy.js';
import { m4Compose } from './engine/math.js';

const PI = Math.PI, H = PI / 2;
const hexToRgbL = (h) => [((h >> 16) & 255) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255];
export const shade = (c, f) => { const r = Math.min(255, ((c >> 16) & 255) * f), g = Math.min(255, ((c >> 8) & 255) * f), b = Math.min(255, (c & 255) * f); return (r << 16) | (g << 8) | b; };
const mixc = (a, b, t) => { const f = (s) => [(s >> 16) & 255, (s >> 8) & 255, s & 255]; const A = f(a), B = f(b); return (Math.round(A[0] + (B[0] - A[0]) * t) << 16) | (Math.round(A[1] + (B[1] - A[1]) * t) << 8) | Math.round(A[2] + (B[2] - A[2]) * t); };
const TOOTH = 0xf2ecd6, CLAW = 0x2b2622, HORN = 0xe8dcc0, BLACK = 0x0a0806;

// ---------- 部品 ----------
// lid: { c: 皮膚の色, rept: 爬虫類の鋭い目（上まぶたが前下がり＋眉の骨の張り出し） }
function eyes(g, x, y, z, r, iris, bone, lid = null) {
  const pp = g.pat; g.pat = 0;
  for (const s of [-1, 1]) {
    g.ellipsoid(r * 1.15, r * 0.75, r * 1.1, 0x000000, { x: s * x * 0.97, y: y + r * 0.1, z }, bone, 6, 4); // まぶた影
    const prev=g.mat;g.mat=18;
    g.ellipsoid(r, r, r * 0.95, iris, { x: s * x, y, z }, bone, 9, 7);
    g.ellipsoid(r * 0.62, r * 0.62, r * 0.4, shade(iris, 0.55), { x: s * (x + r * 0.62), y, z: z + r * 0.05 }, bone, 8, 5); // 虹彩の縁
    g.ellipsoid(r * 0.24, r * (lid && lid.rept ? 0.86 : 0.5), r * 0.26, BLACK, { x: s * (x + r * 0.84), y, z: z + r * 0.08 }, bone, 6, 4); // 瞳（爬虫類は縦長のスリット）
    g.box(r * 0.2, r * 0.2, r * 0.2, 0xffffff, { x: s * (x + r * 0.9), y: y + r * 0.36, z: z + r * 0.3 }, bone, 1.2);
    g.mat=prev;
    if (lid) {
      g.pat = 1; const lc = lid.c, lc2 = shade(lid.c, 0.78);
      if (lid.rept) {
        g.ellipsoid(r * 1.22, r * 0.6, r * 1.28, lc, { x: s * x * 0.99, y: y + r * 0.86, z: z - r * 0.05, rx: 0.34, rz: -s * 0.18 }, bone, 9, 6, 0, lc2); // 上まぶた（前が下がって睨む）
        g.ellipsoid(r * 1.16, r * 0.5, r * 1.18, lc, { x: s * x * 0.99, y: y - r * 0.8, z, rx: -0.12 }, bone, 9, 6, 0, lc2); // 下まぶた
        g.ellipsoid(r * 0.95, r * 0.55, r * 2.0, shade(lid.c, 0.86), { x: s * x * 0.9, y: y + r * 1.28, z: z + r * 0.35, rx: 0.22 }, bone, 8, 5, 0, null, 0.22, 0.2); // 眉の骨の張り出し
      } else {
        g.ellipsoid(r * 1.18, r * 0.55, r * 1.2, lc, { x: s * x * 0.99, y: y + r * 0.95, z, rx: 0.12 }, bone, 9, 6, 0, lc2);
        g.ellipsoid(r * 1.1, r * 0.42, r * 1.1, lc, { x: s * x * 0.99, y: y - r * 0.9, z }, bone, 8, 5, 0, lc2);
      }
      g.pat = 0;
    }
  }
  g.pat = pp;
}
function teeth(g, x, y, z0, z1, n, len, up, bone) { const pp = g.pat; g.pat = 0; for (let k = 0; k < n; k++) { const t = n > 1 ? k / (n - 1) : 0, z = z0 + (z1 - z0) * t, xx = x * (1 - t * 0.35); for (const s of [-1, 1]) g.cyl(len * 0.3, 0.003, len * (0.8 + 0.4 * Math.sin(k * 2.3) ** 2), TOOTH, { x: s * xx, y, z, rx: up ? 0.15 : PI - 0.15 }, bone, 4, 0, false); } g.pat = pp; }
function claw(g, x, y, z, len, rx, bone, col = CLAW) { const pp = g.pat; g.pat = 0; g.cyl(len * 0.28, 0.004, len, col, { x, y, z, rx }, bone, 5); g.pat = pp; }
function nostrils(g, x, y, z, r, bone) { const pp = g.pat; g.pat = 0; for (const s of [-1, 1]) g.ellipsoid(r, r * 0.6, r * 0.8, 0x1a1210, { x: s * x, y, z }, bone, 5, 3); g.pat = pp; }
function bumps(g, pts, r, col, bone, n = 1) { for (const p of pts) g.ellipsoid(r, r * 0.6, r, col, { x: p[0], y: p[1], z: p[2] }, bone, 5, 3); }
function membrane(g, pts, col, bone) { // 平面ポリゴン（両面）
  const c = g._col(col), s = g.vcount; const [a, b] = [pts[0], pts[1]]; const cc = pts[2];
  const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = cc[0] - a[0], vy = cc[1] - a[1], vz = cc[2] - a[2]; let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1;
  for (const p of pts) g._push(p[0], p[1], p[2], nx / l, ny / l, nz / l, c, bone, null);
  for (let k = 1; k < pts.length - 1; k++) g.i.push(s, s + k, s + k + 1);
}
const arc = (n, f) => Array.from({ length: n }, (_, i) => f(i / (n - 1), i));

// ---------- パラメータ ----------
export const MP = {
  // 二足
  dodo: { shape: 'biped', hip: 0.42, bl: 0.38, bw: 0.32, bh: 0.34, nl: 0.25, na: 0.4, hl: 0.3, hw: 0.14, hh: 0.16, tl: 0.15, tr: 0.1, al: 0, beak: 0xd8a83a, fluffy: true, iris: 0xd8b040, bird: true },
  parasaur: { shape: 'biped', hip: 1.45, bl: 1.2, bw: 0.55, bh: 0.62, nl: 0.9, na: 0.75, hl: 0.75, hw: 0.26, hh: 0.3, tl: 2.6, tr: 0.35, al: 0.9, crest: true, duck: true, armBig: true, herb: true },
  dilo: { shape: 'biped', hip: 0.8, bl: 0.55, bw: 0.26, bh: 0.3, nl: 0.55, na: 0.6, hl: 0.42, hw: 0.14, hh: 0.17, tl: 1.2, tr: 0.18, al: 0.35, frill: true, twin: true },
  raptor: { shape: 'biped', hip: 0.95, bl: 0.7, bw: 0.3, bh: 0.33, nl: 0.5, na: 0.75, hl: 0.5, hw: 0.16, hh: 0.2, tl: 1.88, tr: 0.212, al: 0.48, feathers: true, sickle: true, iris: 0xd8a020 },
  carno: { shape: 'biped', hip: 1.7, bl: 1.5, bw: 0.62, bh: 0.72, nl: 0.6, na: 0.9, hl: 0.9, hw: 0.34, hh: 0.42, tl: 3.2, tr: 0.42, al: 0.3, horns: true, osteo: true, iris: 0xe0a010 },
  rex: { shape: 'biped', hip: 3.04, bl: 2.52, bw: .94, bh: 1.09, nl: 0.9, na: 0.85, hl: 1.7, hw: 0.62, hh: 0.72, tl: 5.85, tr: 0.79, al: 0.76, brow: true, osteo: true, iris: 0xd09020 },
  spino: { shape: 'biped', hip: 2.6, bl: 2.3, bw: 0.85, bh: 0.95, nl: 1.3, na: 0.8, hl: 1.9, hw: 0.4, hh: 0.45, tl: 5.0, tr: 0.55, al: 0.9, sail: true, croc: true },
  allo: { shape: 'biped', hip: 2.1, bl: 1.9, bw: 0.75, bh: 0.85, nl: 0.8, na: 0.85, hl: 1.3, hw: 0.42, hh: 0.5, tl: 4.2, tr: 0.55, al: 0.7, browHorn: true, osteo: true },
  giga: { shape: 'biped', hip: 3.4, bl: 2.9, bw: 1.1, bh: 1.3, nl: 1.0, na: 0.85, hl: 2.2, hw: 0.6, hh: 0.75, tl: 6.5, tr: 0.8, al: 0.6, brow: true, spines: true, osteo: true, iris: 0xff4020 },
  compy: { shape: 'biped', hip: 0.32, bl: 0.25, bw: 0.11, bh: 0.13, nl: 0.25, na: 0.6, hl: 0.18, hw: 0.06, hh: 0.08, tl: 0.55, tr: 0.07, al: 0.15, feathers: true },
  galli: { shape: 'biped', hip: 1.5, bl: 0.7, bw: 0.35, bh: 0.4, nl: 1.1, na: 0.45, hl: 0.35, hw: 0.12, hh: 0.14, tl: 1.7, tr: 0.22, al: 0.55, beak: 0x6a5a40, feathers: true, herb: true, iris: 0x302010 },
  pachy: { shape: 'biped', hip: 1.0, bl: 0.8, bw: 0.38, bh: 0.45, nl: 0.45, na: 0.7, hl: 0.45, hw: 0.22, hh: 0.3, tl: 1.6, tr: 0.25, al: 0.35, dome: true, herb: true },
  theri: { shape: 'biped', hip: 2.4, bl: 1.4, bw: 0.9, bh: 1.1, nl: 1.8, na: 0.5, hl: 0.5, hw: 0.2, hh: 0.24, tl: 2.2, tr: 0.45, al: 1.8, beak: 0x5a4a30, feathers: true, bigClaws: true, herb: true },
  // 四足
  trike: { shape: 'quad', hip: 1.43, bl: 2.09, bw: 0.95, bh: 0.88, lr: .238, nl: 0.4, na: 1.3, hl: 1.1, hw: 0.55, hh: 0.55, tl: 2.24, tr: 0.52, frill: true, horns3: true, beak: 0x4a4036, herb: true },
  stego: { shape: 'quad', hip: 1.45, fh: 0.95, bl: 2.1, bw: 0.95, bh: 1.05, nl: 0.7, na: 1.6, hl: 0.6, hw: 0.25, hh: 0.27, tl: 2.6, tr: 0.45, plates: true, beak: 0x5e5038, herb: true },
  ankylo: { shape: 'quad', hip: 0.75, bl: 1.9, bw: 1.15, bh: 0.7, nl: 0.35, na: 1.5, hl: 0.6, hw: 0.4, hh: 0.3, tl: 2.0, tr: 0.35, armor: true, club: true, beak: 0x5e5038, herb: true },
  bronto: { shape: 'quad', hip: 3.4, bl: 3.6, bw: 1.9, bh: 2.0, nl: 7.5, na: 0.55, hl: 1.0, hw: 0.4, hh: 0.45, tl: 9, tr: 1.1, lr: 0.6, sauropod: true, herb: true },
  diplo: { shape: 'quad', hip: 2.6, bl: 2.8, bw: 1.3, bh: 1.4, nl: 6.5, na: 0.95, hl: 0.8, hw: 0.3, hh: 0.3, tl: 10, tr: 0.8, lr: 0.42, sauropod: true, herb: true },
  sarco: { shape: 'quad', hip: 0.45, bl: 1.9, bw: 0.65, bh: 0.45, nl: 0.25, na: 1.55, hl: 1.6, hw: 0.32, hh: 0.24, tl: 2.6, tr: 0.35, croc: true, sprawl: true, osteo: true, iris: 0xc0b020 },
  lystro: { shape: 'quad', hip: 0.35, bl: 0.45, bw: 0.3, bh: 0.28, nl: 0.12, na: 1.4, hl: 0.28, hw: 0.16, hh: 0.15, tl: 0.12, tr: 0.05, lr: 0.08, tusks: true, beak: 0x5e5038, herb: true },
  mammoth: { shape: 'mammal', hip: 2.0, bl: 1.9, bw: 1.35, bh: 1.55, nl: 0.4, na: 1.1, hl: 1.0, hw: 0.65, hh: 0.8, tl: 0.5, tr: 0.15, lr: 0.42, trunk: true, fur: true, tusks: true, ears: 0.35, herb: true },
  saber: { shape: 'mammal', hip: 0.95, bl: 1.05, bw: 0.48, bh: 0.5, nl: 0.35, na: 1.2, hl: 0.5, hw: 0.32, hh: 0.3, tl: 0.35, tr: 0.1, lr: 0.16, fangs: true, cat: true, ears: 0.1, iris: 0xc8d040 },
  direwolf: { shape: 'mammal', hip: 0.95, bl: 0.95, bw: 0.4, bh: 0.45, nl: 0.4, na: 1.1, hl: 0.55, hw: 0.26, hh: 0.26, tl: 0.8, tr: 0.13, lr: 0.14, wolf: true, fur: true, ears: 0.14, bushy: true, iris: 0xd0b040 },
  rhino: { shape: 'mammal', hip: 1.1, bl: 1.6, bw: 0.8, bh: 0.85, nl: 0.35, na: 1.4, hl: 0.8, hw: 0.38, hh: 0.4, tl: 0.3, tr: 0.08, lr: 0.25, fur: true, nose: true, ears: 0.12, herb: true },
  megalo: { shape: 'mammal', hip: 1.4, bl: 1.1, bw: 0.45, bh: 0.55, nl: 0.7, na: 0.6, hl: 0.5, hw: 0.2, hh: 0.22, tl: 0.2, tr: 0.06, lr: 0.1, antlers: true, deer: true, ears: 0.12, herb: true },
  wyv_fire: { shape: 'dragon', hip: 1.15, bl: 1.25, bw: 0.55, bh: 0.62, nl: 1.7, na: 0.8, hl: 0.85, hw: 0.3, hh: 0.3, tl: 3.6, tr: 0.32, lr: 0.2, ws: 5.8, horns: true, spines: true, iris: 0xffc020 },
  get wyv_light() { return this.wyv_fire; }, get wyv_poison() { return this.wyv_fire; },
  eel: { shape: 'fish', bl: 2.4, bw: 0.17, bh: 0.22, hl: 0.35 },
  piranha: { shape: 'fish', bl: 0.95, bw: 0.24, bh: 0.55, hl: 0.38 },
  dragon: { shape: 'dragon', hip: 1.6, bl: 1.8, bw: 0.9, bh: 0.95, nl: 2.0, na: 0.7, hl: 1.2, hw: 0.45, hh: 0.45, tl: 4.5, tr: 0.5, lr: 0.32, ws: 6, horns: true, spines: true, iris: 0xffc020 },
  // 飛行
  ptera: { shape: 'flyer', bl: 0.55, bw: 0.3, bh: 0.32, nl: 0.45, hl: 0.9, hw: 0.14, hh: 0.18, ws: 3.4, crest: true },
  dimorph: { shape: 'flyer', bl: 0.3, bw: 0.16, bh: 0.17, nl: 0.15, hl: 0.35, hw: 0.12, hh: 0.16, ws: 1.1, bigHead: true },
  // v12.3：グリフィン（ライオンの体＋ワシの頭と羽の翼）とスノーアウル（大きな白いフクロウ）
  griffin: { shape: 'dragon', griffin: true, hip: 1.0, bl: 1.1, bw: 0.5, bh: 0.55, nl: 0.75, na: 0.65, hl: 0.55, hw: 0.25, hh: 0.27, tl: 1.7, tr: 0.11, lr: 0.16, ws: 4.8, fur: true, cat: true, iris: 0xffb020 },
  snowowl: { shape: 'flyer', bl: 0.62, bw: 0.5, bh: 0.52, nl: 0.1, hl: 0.42, hw: 0.36, hh: 0.34, ws: 4.0, bird: true, owl: true },
  argent: { shape: 'flyer', bl: 0.7, bw: 0.4, bh: 0.45, nl: 0.35, hl: 0.45, hw: 0.2, hh: 0.22, ws: 3.6, bird: true },
  bat: { shape: 'flyer', bl: 0.35, bw: 0.25, bh: 0.25, nl: 0.1, hl: 0.25, hw: 0.14, hh: 0.14, ws: 1.2, bat: true },
  // 海
  mega: { shape: 'fish', bl: 3.2, bw: 0.85, bh: 1.0, hl: 1.3 },
  ichthy: { shape: 'fish', bl: 2.2, bw: 0.45, bh: 0.55, hl: 0.9, dolphin: true },
  mosa: { shape: 'marine', bl: 7.0, bw: 1.1, bh: 1.2, hl: 2.2, nl: 0, croc: true },
  plesio: { shape: 'marine', bl: 2.6, bw: 1.0, bh: 0.8, hl: 0.6, nl: 4.0 },
  // 節足
  spider: { shape: 'spider', bl: 0.45, bw: 0.42, bh: 0.32, ab: 0.65, ll: 1.0 },
  queen: { shape: 'spider', bl: 0.45, bw: 0.42, bh: 0.32, ab: 0.7, ll: 1.05, queen: true },
  scorp: { shape: 'scorpion', bl: 0.8, bw: 0.45, bh: 0.25, ll: 0.6, tl: 1.4 },
  ape: { shape: 'ape' },
  // ---- 地域固有種 ----
  iguano: { shape: 'biped', hip: 1.55, bl: 1.35, bw: 0.58, bh: 0.66, nl: 0.62, na: 0.8, hl: 0.72, hw: 0.23, hh: 0.29, tl: 2.8, tr: 0.4, al: 1.0, beak: 0x5e5038, armBig: true, thumb: true, herb: true, iris: 0x4a3018 },
  bary: { shape: 'biped', hip: 1.5, bl: 1.3, bw: 0.48, bh: 0.55, nl: 0.75, na: 0.7, hl: 1.15, hw: 0.21, hh: 0.21, tl: 2.9, tr: 0.36, al: 0.8, croc: true, hook: true, osteo: true, iris: 0xd0c040 },
  yuty: { shape: 'biped', hip: 2.3, bl: 2.0, bw: 0.8, bh: 0.9, nl: 0.85, na: 0.85, hl: 1.35, hw: 0.44, hh: 0.52, tl: 4.2, tr: 0.58, al: 0.5, feathers: true, plumage: true, iris: 0xe0a020 },
  kentro: { shape: 'quad', hip: 1.0, bl: 1.45, bw: 0.68, bh: 0.72, nl: 0.5, na: 1.5, hl: 0.45, hw: 0.2, hh: 0.21, tl: 2.4, tr: 0.36, spikes: true, beak: 0x5e5038, herb: true },
  moschops: { shape: 'quad', hip: 0.85, bl: 1.0, bw: 0.62, bh: 0.62, nl: 0.25, na: 1.3, hl: 0.42, hw: 0.3, hh: 0.29, tl: 0.35, tr: 0.13, lr: 0.16, herb: true, brow: true, iris: 0x302010 },
  doed: { shape: 'quad', hip: 0.75, bl: 1.35, bw: 0.95, bh: 0.8, nl: 0.2, na: 1.45, hl: 0.42, hw: 0.27, hh: 0.25, tl: 1.5, tr: 0.28, lr: 0.22, shell: true, club: true, herb: true, iris: 0x201008 },
  kapro: { shape: 'quad', hip: 0.42, bl: 1.3, bw: 0.42, bh: 0.32, nl: 0.2, na: 1.55, hl: 0.85, hw: 0.2, hh: 0.17, tl: 1.9, tr: 0.25, croc: true, sprawl: true, osteo: true, iris: 0xd0a020 },
  megalania: { shape: 'quad', hip: 0.55, bl: 1.5, bw: 0.5, bh: 0.38, nl: 0.45, na: 1.35, hl: 0.55, hw: 0.24, hh: 0.19, tl: 2.4, tr: 0.3, sprawl: true, lizard: true, iris: 0xe0c030 },
  daeodon: { shape: 'mammal', hip: 1.15, bl: 1.25, bw: 0.6, bh: 0.78, nl: 0.35, na: 1.25, hl: 0.75, hw: 0.32, hh: 0.36, tl: 0.3, tr: 0.06, lr: 0.17, boar: true, fur: true, ears: 0.12, iris: 0x302010 },
  thyla: { shape: 'mammal', hip: 0.9, bl: 0.95, bw: 0.42, bh: 0.48, nl: 0.3, na: 1.2, hl: 0.48, hw: 0.3, hh: 0.28, tl: 0.75, tr: 0.11, lr: 0.15, cat: true, ears: 0.09, iris: 0xd8c040 },
  otter: { shape: 'mammal', hip: 0.16, bl: 0.42, bw: 0.15, bh: 0.15, nl: 0.12, na: 1.15, hl: 0.15, hw: 0.08, hh: 0.075, tl: 0.42, tr: 0.055, lr: 0.035, fur: true, sleek: true, ears: 0.014, iris: 0x100804 },
  arthro: { shape: 'spider', bl: 1.5, bw: 0.32, bh: 0.2, ab: 0.4, ll: 0.55, centi: true },
  castor: { shape: 'mammal', hip: 0.7, bl: 1.0, bw: 0.62, bh: 0.62, nl: 0.2, na: 1.25, hl: 0.45, hw: 0.3, hh: 0.28, tl: 0.9, tr: 0.16, lr: 0.14, fur: true, beaver: true, ears: 0.05, iris: 0x201008 },
  equus: { shape: 'mammal', hip: 1.35, bl: 1.05, bw: 0.42, bh: 0.55, nl: 0.8, na: 0.55, hl: 0.62, hw: 0.2, hh: 0.24, tl: 0.5, tr: 0.09, lr: 0.1, deer: true, mane: true, ears: 0.1, iris: 0x201008 },
  ovis: { shape: 'mammal', hip: 0.62, bl: 0.55, bw: 0.36, bh: 0.4, nl: 0.25, na: 1.0, hl: 0.3, hw: 0.15, hh: 0.17, tl: 0.12, tr: 0.06, lr: 0.07, deer: true, wool: true, curl: true, ears: 0.07, iris: 0x302010 },
  paracer: { shape: 'mammal', hip: 3.3, bl: 2.2, bw: 1.15, bh: 1.45, nl: 1.5, na: 0.55, hl: 1.0, hw: 0.4, hh: 0.48, tl: 0.5, tr: 0.12, lr: 0.38, ears: 0.22, deer: true, iris: 0x201008 },
  megather: { shape: 'mammal', hip: 1.9, bl: 1.5, bw: 0.95, bh: 1.15, nl: 0.45, na: 1.0, hl: 0.6, hw: 0.36, hh: 0.38, tl: 0.9, tr: 0.32, lr: 0.3, fur: true, sloth: true, ears: 0.06, iris: 0x201008 },
  // ---- v11.7：追加の22種 ----
  ovirap: { shape: 'biped', hip: 0.8, bl: 0.55, bw: 0.26, bh: 0.3, nl: 0.5, na: 0.6, hl: 0.3, hw: 0.13, hh: 0.18, tl: 1.0, tr: 0.16, al: 0.4, beak: 0x3a3028, feathers: true, crest: true, iris: 0xd0a020 },
  troodon: { shape: 'biped', hip: 0.6, bl: 0.45, bw: 0.2, bh: 0.24, nl: 0.42, na: 0.7, hl: 0.34, hw: 0.12, hh: 0.15, tl: 1.1, tr: 0.14, al: 0.32, feathers: true, sickle: true, iris: 0xffd030 },
  maia: { shape: 'biped', hip: 1.5, bl: 1.3, bw: 0.6, bh: 0.68, nl: 0.8, na: 0.75, hl: 0.7, hw: 0.25, hh: 0.3, tl: 2.5, tr: 0.38, al: 0.95, duck: true, armBig: true, herb: true, brow: true, iris: 0x4a3018 },
  acro: { shape: 'biped', hip: 2.5, bl: 2.2, bw: 0.85, bh: 0.95, nl: 0.85, na: 0.85, hl: 1.5, hw: 0.48, hh: 0.58, tl: 4.8, tr: 0.62, al: 0.55, spines: true, osteo: true, brow: true, iris: 0xe08020 },
  cerato: { shape: 'biped', hip: 1.8, bl: 1.6, bw: 0.62, bh: 0.7, nl: 0.65, na: 0.85, hl: 1.0, hw: 0.34, hh: 0.42, tl: 3.6, tr: 0.44, al: 0.35, horns: true, browHorn: true, osteo: true, iris: 0xd0a010 },
  deinon: { shape: 'biped', hip: 1.1, bl: 0.85, bw: 0.36, bh: 0.4, nl: 0.55, na: 0.75, hl: 0.58, hw: 0.19, hh: 0.23, tl: 1.9, tr: 0.24, al: 0.55, feathers: true, sickle: true, plumage: true, iris: 0xe0c020 },
  gastor: { shape: 'biped', hip: 1.35, bl: 0.72, bw: 0.46, bh: 0.56, nl: 0.62, na: 0.5, hl: 0.52, hw: 0.21, hh: 0.27, tl: 0.35, tr: 0.2, al: 0.08, beak: 0xd8b030, fluffy: true, bird: true, iris: 0xe0c020 },
  pachyrh: { shape: 'quad', hip: 1.05, bl: 1.8, bw: 0.95, bh: 0.9, nl: 0.4, na: 1.3, hl: 1.0, hw: 0.5, hh: 0.5, tl: 1.8, tr: 0.42, frill: true, nose: true, beak: 0x4a4036, herb: true },
  styraco: { crown:true, shape: 'quad', hip: 1.05, bl: 1.75, bw: 0.92, bh: 0.88, nl: 0.4, na: 1.3, hl: 1.0, hw: 0.5, hh: 0.5, tl: 1.8, tr: 0.42, frill: true, horns3: true, beak: 0x4a4036, herb: true },
  brachio: { shape: 'quad', hip: 3.8, fh: 1.25, bl: 3.2, bw: 1.7, bh: 1.9, nl: 8.5, na: 0.4, hl: 1.0, hw: 0.4, hh: 0.45, tl: 5.5, tr: 0.9, lr: 0.62, sauropod: true, herb: true },
  proto: { shape: 'quad', hip: 0.42, bl: 0.6, bw: 0.32, bh: 0.32, nl: 0.15, na: 1.3, hl: 0.38, hw: 0.18, hh: 0.18, tl: 0.6, tr: 0.12, lr: 0.09, frill: true, beak: 0x4a4036, herb: true },
  dimetro: { shape: 'quad', hip: 0.5, bl: 1.5, bw: 0.5, bh: 0.45, nl: 0.25, na: 1.5, hl: 0.75, hw: 0.25, hh: 0.22, tl: 1.8, tr: 0.26, sprawl: true, lizard: true, sail: true, iris: 0xe0b020 },
  saurope: { shape: 'quad', hip: 0.72, bl: 1.8, bw: 1.05, bh: 0.68, nl: 0.4, na: 1.45, hl: 0.5, hw: 0.3, hh: 0.26, tl: 1.9, tr: 0.35, armor: true, spikes: true, beak: 0x5e5038, herb: true },
  chalico: { shape: 'mammal', hip: 1.7, bl: 1.3, bw: 0.7, bh: 0.9, nl: 0.6, na: 0.75, hl: 0.6, hw: 0.28, hh: 0.32, tl: 0.3, tr: 0.08, lr: 0.24, fur: true, sloth: true, mane: true, ears: 0.1, herb: true, iris: 0x201008 },
  andrew: { shape: 'mammal', hip: 1.3, bl: 1.5, bw: 0.7, bh: 0.85, nl: 0.4, na: 1.2, hl: 1.1, hw: 0.36, hh: 0.36, tl: 0.6, tr: 0.1, lr: 0.2, wolf: true, fur: true, ears: 0.08, iris: 0xd0a020 },
  direbear: { shape: 'mammal', hip: 1.2, bl: 1.45, bw: 0.8, bh: 0.9, nl: 0.35, na: 1.15, hl: 0.62, hw: 0.36, hh: 0.36, tl: 0.2, tr: 0.1, lr: 0.26, fur: true, bushy: true, ears: 0.1, iris: 0x201008 },
  hyaeno: { shape: 'mammal', hip: 0.6, bl: 0.7, bw: 0.28, bh: 0.32, nl: 0.3, na: 1.1, hl: 0.4, hw: 0.18, hh: 0.18, tl: 0.4, tr: 0.07, lr: 0.09, wolf: true, fur: true, ears: 0.08, iris: 0xc0a030 },
  phiomia: { shape: 'mammal', hip: 1.0, bl: 1.1, bw: 0.62, bh: 0.72, nl: 0.3, na: 1.1, hl: 0.6, hw: 0.32, hh: 0.38, tl: 0.3, tr: 0.07, lr: 0.2, trunk: true, tusks: true, ears: 0.18, herb: true },
  terator: { shape: 'flyer', bl: 0.62, bw: 0.35, bh: 0.4, nl: 0.32, hl: 0.42, hw: 0.19, hh: 0.21, ws: 3.9, bird: true },
  rhampho: { shape: 'flyer', bl: 0.28, bw: 0.14, bh: 0.15, nl: 0.2, hl: 0.4, hw: 0.1, hh: 0.12, ws: 1.5 },
  helico: { shape: 'fish', bl: 2.4, bw: 0.55, bh: 0.65, hl: 1.0 },
  krono: { shape: 'marine', bl: 4.5, bw: 1.1, bh: 1.0, hl: 2.0, nl: 0, croc: true },
  quetz: { shape: 'flyer', bl: 1.1, bw: 0.55, bh: 0.6, nl: 1.6, hl: 1.7, hw: 0.24, hh: 0.3, ws: 9, crest: true },
  pela: { shape: 'flyer', bl: 0.5, bw: 0.3, bh: 0.32, nl: 0.3, hl: 0.5, hw: 0.13, hh: 0.15, ws: 3.4, bird: true },
  tape: { shape: 'flyer', bl: 0.45, bw: 0.25, bh: 0.27, nl: 0.35, hl: 0.55, hw: 0.14, hh: 0.18, ws: 3.0, sailCrest: true },
  dunkle: { shape: 'fish', bl: 2.6, bw: 0.85, bh: 0.95, hl: 1.1, armorHead: true },
  basilo: { shape: 'marine', bl: 6.0, bw: 0.85, bh: 0.9, hl: 1.6, nl: 0, whale: true },
};

// 角竜の襟飾り。頭の骨に沿った湾曲面と縁取り、左右で対をなす角。
function ceratopsian(g,p,c0,c1,c2) {
  const {hw:w,hh:h,hl:l}=p, fine=Geo.detail>=1.4;
  const n=fine?64:32, rows=fine?12:6;
  const rim=mixHex(c0,c2,.36), warm=mixHex(c0,c2,.73);
  const point=(t,r)=>{
    const a=-.52+t*(PI+1.04), x=Math.cos(a), y=Math.sin(a);
    const rr=r*(1+.054*Math.cos(t*32*PI)*r*r-.127*Math.exp(-x*x*32));
    return [w*2.02*x*rr,h*(.12+2.14*y*rr),l*(.06-.57*rr+.31*x*x*rr-.084*Math.sin(r*PI)+.042*rr*Math.cos(32*t*PI))];
  };
  const start=g.vcount, i0=g.i.length; g.pat=1;
  for(let j=0;j<=rows;j++)for(let i=0;i<=n;i++){
    const t=i/n,r=.12+.88*j/rows, v=point(t,r);
    const streak=.5+.5*Math.cos(PI*t*32);
    const patch=Math.exp(-((Math.abs(t-.5)-.21)**2*260+(r-.68)**2*56));
    let col=mixHex(c0,warm,Math.max(0,1-Math.abs(.67-r)*2.35));
    col=mixHex(col,shade(c0,.52),patch);
    if(j===rows) col=mixHex(rim,HORN,.3);
    g._push(...v,0,.42,1,hexToRgbL(shade(col,.82+.21*streak)).concat(0),2,null);
    if(i&&j){const k=start+j*(n+1)+i;g.i.push(k-n-2,k-n-1,k,k-n-2,k,k-1);}
  }
  g.smoothRange(start,i0);
  const edge=arc(n+1,t=>point(t,1));
  g.tube(edge,edge.map((_,i)=>w*(.103+.019*Math.cos(i*PI*32/n))),rim,null,2,5);
  for(let k=1;k<16;k++){
    const t=k/16;
    const rib=arc(7,u=>{const v=point(t,.24+.76*u); v[2]-=.022*l;return v});
    g.tube(rib,[.044,.101,.129,.116,.083,.099,.085].map(r=>w*r),mixHex(rim,c0,.57),null,2,7);
    boss(g,2,point(t,.93),[.45*Math.cos(PI*t),.24,1],w*.168,w*.148,w*.139,rim,k);
  }
  const mat=g.mat;g.mat=M(MAT.BONE,.35); g.pat=0;
  for(let i=0;i<=16;i++){
    const t=i/16, p0=point(t,.965), long=p.crown&&i>=3&&i<=13&&i%2===1,
      p1=point(t,(long?1.57:1.163)+.054*Math.sin(13*t));
    p1[2]-=(long?.31:.074)*l;
    const px=p0.map((v,k)=>v*.56+p1[k]*.44+(k===2?.045*l:0));
    g.tube([p0,px,p1],[w*(long?.208:.16),w*.096,.003],mixHex(rim,HORN,.66),null,2,5);
  }
  for(const side of [-1,1]){
    const count=fine?27:13;
    const p0=arc(count,u=>{
      const t=u*(p.crown?.32:1);
      return [side*w*(.56+.68*t-.36*t*t),h*(.57+2.77*t-1.42*t*t+.15*t**5),l*(.17+.91*t+.22*t*t)];
    });
    g.tube(p0,arc(count,t=>w*(.384*(1-t)**1.14*(1+.059*Math.cos(t*PI*count))+.004)),mixHex(HORN,c0,.13),null,2,10,shade(HORN,.73));
  }
  g.tube(arc(5,t=>[0,h*(.05+(p.crown?1.64:.87)*t),l*(.76+.32*t-.11*t*t)]),arc(5,t=>w*.33*(1-t)+.004),HORN,null,2,8);
  g.mat=mat; g.pat=1;
  for(const s of [-1,1]){
    const pt=(x,y,z)=>[w*x*s,h*y,l*z];
    g.tube([pt(.61,.61,.02),pt(.94,.64,.18),pt(1,.525,.31),pt(.8,.36,.46),pt(.47,.22,.62)],
      [.21,.26,.156,.142,.052].map(x=>w*x),shade(c0,.91),null,2,8);
    g.tube([pt(.74,-.04,.32),pt(1,-.123,.24),pt(1.23,-.31,.11),pt(1.5,-.435,-.04)],
      [.34,.263,.157,.005].map(x=>w*x),mixHex(c0,HORN,.32),null,2,8);
    for(let j=0;j<4;j++)boss(g,2,pt(.89+.061*Math.sin(j),.65-j*.062,.145+j*.066),[s,.91,.3],w*.121,l*.075,w*.134,rim,j);
    g.ellipsoid(w*.38,h*.34,l*.24,shade(c0,.89),{x:s*w*.54,y:h*.62,z:l*.22,rz:-s*.3},2,9,6,0,null,.04);
    g.ellipsoid(w*.42,h*.53,l*.27,c0,{x:s*w*.63,y:-h*.23,z:l*.11},2,9,6,0,c1,.09);
  }
  g.tube([[0,0,l*.27],[0,-h*.09,l*.54],[0,-h*.19,l*.8],[0,-h*.3,l*.99]],
    [[w*.83,h*.71],[w*.69,h*.65],[w*.49,h*.47],[w*.28,h*.28]],c0,null,2,11,c1);
  g.mat=19; nostrils(g,w*.45,-h*.14,l*.8,w*.085,2);
  g.mat=mat; g.pat=0;
  g.tube([[0,-h*.23,l*.85],[0,-h*.33,l*1.01],[0,-h*.49,l*1.111],[0,-h*.77,l*1.087]],
    [[w*.37,h*.34],[w*.302,h*.267],[w*.191,h*.195],[w*.032,h*.016]],p.beak,null,2,9);
  g.pat=1;
}

// ---------- 頭部（二足・四足共通） ----------
// 獣脚類の頭蓋。高さと幅を断面ごとに変え、上下顎を別々に動かす。
function theropod(g,p,base,belly,accent) {
  const {hw:w,hh:h,hl:l}=p, dark=shade(base,.52), bone=0xe0c998;
  const rows=[[-.35,.12,.26,-.2],[-.27,.68,.68,-.5],[-.13,1.041,.93,-.684],[-.031,1.098,1.021,-.665],[.05,1.069,.98,-.574],
    [.15,1.032,.96,-.455],[.235,.913,.911,-.318],[.317,.84,.768,-.245],[.39,.782,.66,-.214],[.475,.688,.576,-.257],[.532,.676,.534,-.313],
    [.61,.64,.46,-.35],[.72,.6,.43,-.39],[.81,.61,.46,-.36],[.9,.57,.43,-.32],
    [.964,.52,.371,-.351],[.996,.42,.265,-.32],[1.006,.25,.082,-.256],[1.01,.01,-.04,-.06]];
  const lean=p.sickle||p.browHorn, n=4*Math.ceil(Geo.seg(25,16)/4);
  for(const lower of [false,true]){
    const start=g.vcount,idx=g.i.length;
    for(let i=0;i<rows.length;i++){
      const [z,width,top,lip]=rows[i];
      const lo=lower?lip-(.302+.139*(p.mass||0)+.27*Math.max(0,1-z*1.59)+.052*Math.exp(-((z-.83)**2)*121))*Math.min(1,(1.01-z)*19):lip;
      const hi=lower?lip-.075:top*(lean ? .83 : 1);
      for(let j=0;j<n;j++){
        const a=j*2*PI/n, sn=Math.sin(a), cs=Math.cos(a);
        const curve=q=>Math.sign(q)*Math.pow(Math.abs(q),lower?.505:.55);
        const u=(curve(sn)+1)*.5;
        const orbit=Math.exp(-(((z-.23)/.12)**2+((u-.6)/.18)**2));
        const bossing=Math.exp(-(((z-.106)/.23)**2+((u-.275)/.144)**2));
        const hollow=Math.exp(-(((z-.486)/.159)**2+((u-.536)/.246)**2));
        const x=curve(cs)*width*(lower ? .879 : 1-.104*u-.219*orbit+.101*bossing-.121*hollow);
        const y=lo+(hi-lo)*u+(lower?0:.064*Math.cos(z*31)*Math.abs(cs)*u**4);
        const col=(lower?u>.96:u<.035)?0x401f1a:lower?mixHex(base,belly,.25+.45*(1-u)):shade(base,.91+.16*u-.26*orbit);
        g._push(x*w,(y+(lower ? .3 : 0))*h,(z-(lower ? .12 : 0))*l,cs,sn,0,g._col(col),lower?3:2,null);
        if(i){const v=start+(i-1)*n+j,b=start+(i-1)*n+(j+1)%n;g.i.push(v,b,v+n,b,b+n,v+n);}
      }
    }
    g.smoothRange(start,idx);
  }
  g.pat=0;
  g.mat=20;
  // Soft palate and jaw hinge. Hide the daylight gap behind the last tooth.
  g.tube([[0,-.35*h,.093*l],[0,-.433*h,.192*l],[0,-.399*h,.246*l],[0,-.341*h,.315*l]],
    [[w*.743,h*.246],[w*.769,h*.235],[w*.733,h*.165],[w*.46,h*.083]],0x351817,null,2,9);
  g.ellipsoid(.45*w,.085*h,.41*l,0x843b3a,{y:-.12*h,z:.39*l},3,12,6);
  for(const s of [-1,1]){
    const point=(x,y,z)=>[s*w*x,h*y,l*z];
    const eyeY=lean ? .276 : .33;
    g.mat=0;g.ellipsoid(.11*w,.187*h,.116*l,dark,{x:s*.855*w,y:eyeY*h,z:.226*l,ry:-s*.28},2,11,8);
    g.mat=18;g.ellipsoid(.077*w,.103*h,.056*l,0x1c130c,{x:s*.929*w,y:eyeY*h,z:.227*l},2,12,8);
    g.ellipsoid(.048*w,.072*h,.034*l,p.iris||0xad7021,{x:s*.979*w,y:eyeY*h,z:.238*l},2,12,8);
    g.ellipsoid(.022*w,.054*h,.015*l,0x110c09,{x:s*1.013*w,y:eyeY*h,z:.242*l},2,10,6);
    g.ellipsoid(.011*w,.017*h,.008*l,0xffefcf,{x:s*1.033*w,y:(eyeY+.026)*h,z:.247*l},2,6,4,.25);
    g.mat=0;g.pat=1;
    if(p.mass){
      const k=p.mass;
      g.tube([point(.831,.61,-.155),point(1.022,.46,-.052),point(1.095,.179,.038),point(1.136,-.162,.089),point(.963,-.482,.123)],
        [.18,.259,.217,.142,.046].map(x=>x*w*k),shade(base,.917),null,2,10,dark);
      for(let j=0;j<4;j++)boss(g,2,point(.71,.72-j*.106,-.098-j*.022),[s,.53,.11],w*.223,l*.114,w*.237*k,base,j);
    }
    const arch=mixHex(base,accent,.245);
    g.tube([point(.69,.59,-.128),point(.84,.7,.01),point(.949,eyeY+.326,.138),point(.986,eyeY+.176,.226),
      point(.85,eyeY+.129,.318),point(.695,eyeY+.097,.405),point(.53,.363,.59)],
      [.085,.217,.239,.172,.153,.121,.021].map(q=>q*w),arch,null,2,10,dark);
    for(let k=0;k<7;k++){
      const t=k/6;
      boss(g,2,point(.81+.174*Math.sin(t*PI)-.146*t*t,eyeY+.436-.265*t,.018+.367*t),
        [s*.72,1,.32],w*(.221-.099*t),l*.081,w*(.282-.12*t+.066*Math.sin(5*k)),arch,k,.56);
    }
    for(let k=0;k<6;k++){
      const t=k/5;
      boss(g,2,point(.416-.135*t,.52-.126*t,.451+.44*t),[s*.41,1,.08],.136*w,.064*l,w*(.131+.043*Math.sin(k*7)),base,k);
    }
    g.tube([point(.79,-.41,-.146),point(1.066,-.312,-.011),point(1.133,-.148,.116),point(.95,.087,.241),point(.73,.071,.396)],
      [.175,.237,.159,.095,.014].map(q=>w*q),base,null,2,9,dark);
    g.tube([point(.773,-.35,-.23),point(.956,-.53,-.096),point(.843,-.549,.071),point(.688,-.311,.238),point(.522,-.348,.473)],
      [.169,.166,.132,.094,.012].map(q=>w*q),mixHex(base,belly,.25),null,3,8);
    if(p.horns&&!p.browHorn)g.tube([point(.72,.778,.1),point(1.04,.96,.148),point(1.44,1.14,.077)],[w*.302,w*.186,w*.012],mixHex(arch,HORN,.46),null,2,9);
    if(p.species==='cerato')boss(g,2,point(.014,.462,.78),[0,1,.026],w*.217,l*.136,h*.485,accent,2,.51);
    if(p.browHorn)g.tube([point(.83,.41,.26),point(.86,.64,.28),point(.85,.78,.22)],[.14*w,.091*w,.005*w],accent,null,2,8);
    g.pat=0;
    // Inset nasal cavity with a fleshy rim, plus folds radiating from the orbit.
    g.mat=19;g.ellipsoid(.044*w,.061*h,.051*l,0x130f09,{x:s*.57*w,y:.175*h,z:.849*l,ry:-s*.17,rx:-.22},2,15,9);
    g.pat=1;
    g.tube([point(.5,.157,.92),point(.59,.134,.877),point(.606,.10,.83),point(.58,.12,.78)],
      [.008*w,.021*w,.027*w,.006*w],shade(base,.71),null,2,7);
    for(let j=0;j<3;j++){
      const d=j*.039;
      g.tube([point(.87,eyeY-.012-d,.19),point(.984,eyeY-.045-d,.129),point(.991,eyeY-.106-d,.06),point(.955,eyeY-.18-d,-.04)],
        [.006*w,.021*w,.018*w,.005*w],shade(base,.69+.09*j),null,2,6);
    }
    g.tube([point(.91,eyeY-.024,.164),point(.98,eyeY-.082,.21),point(.968,eyeY-.077,.25),point(.856,eyeY-.025,.297)],
      [.012*w,.031*w,.022*w,.007*w],shade(base,.7),null,2,8);
    g.pat=0;
    g.tube([point(.55,.24,.79),point(.56,.265,.86),point(.498,.18,.935)],[.022*w,.046*w,.016*w],shade(base,.91),null,2,7);
    g.mat=0;const gum=[];
    for(let k=0;k<13;k++){
      const z=.298+.055*k;
      const i=rows.findIndex(r=>r[0]>=z),a=rows[i-1],b=rows[i],t=(z-a[0])/(b[0]-a[0]);
      const x=.859*(a[1]+t*(b[1]-a[1])), y=a[3]+t*(b[3]-a[3]);
      const len=(.158+.128*Math.sin(k*.27)+.046*Math.sin(k*2.4)+(k===7?.041:0))*h*(1-.36*(p.mass||0));
      const r=w*(.051+.008*Math.sin(k*.83));
      gum.push(point(x*.95,y+.036,z));
      g.tube([point(x,y+.035,z),point(x*.988,y-.015,z),point(x*1.031,y-.47*len/h,z-.003),point(x*1.046,y-.764*len/h,z-.009),point(x*1.038,y-len/h,z-.021)],[r*.962,r,r*.675,r*.353,.0004],shade(bone,.9+.08*Math.sin(3.6*k)),null,2,9);
      if(k<12)g.tube([point(x*.861,y+.151,z-.093),point(x*.94,y+.252,z-.093),point(x*.926,y+.297,z-.095),point(x*.914,y+.334,z-.103)],[r*.82,r*.76,r*.39,.001],bone,null,3,6);
    }
    g.mat=20;g.tube(gum,gum.map((_,i)=>w*(.034+.006*Math.sin(i*.71))),0x652f2b,null,2,8);g.mat=0;
  }
  g.pat=1;
}

function buildHead(g, p, c0, c1, c2, HB, JB) {
  const hl = p.hl, hw = p.hw, hh = p.hh, iris = p.iris || 0xb08030;
  g.pat = 1;
  if (p.beak || p.duck) {
    g.ellipsoid(hw, hh, hl * 0.42, c0, { y: hh * 0.1, z: hl * 0.2 }, HB, 10, 7, 0, c1);
    const bc = p.duck ? shade(c1, 0.9) : p.beak;
    g.pat = 0; g.tube(arc(4, t => [0, hh * (0.05 - t * 0.25), hl * (0.35 + t * 0.6)]), arc(4, t => [hw * (0.65 - t * 0.35), hh * (0.45 - t * 0.35)]), bc, null, HB, 8);
    g.tube(arc(3, t => [0, -hh * 0.1, hl * (0.3 + t * 0.55)]), arc(3, t => [hw * (0.55 - t * 0.3), hh * (0.25 - t * 0.15)]), bc, null, JB, 7);
    g.pat = 1;
  } else if (p.croc) {
    g.ellipsoid(hw * 1.1, hh, hl * 0.3, c0, { y: hh * 0.15, z: hl * 0.12 }, HB, 10, 7, 0, c1);
    g.tube(arc(4, t => [0, hh * (0.1 - t * 0.12), hl * (0.25 + t * 0.75)]), arc(4, t => [hw * (0.8 - t * 0.35), hh * (0.5 - t * 0.2)]), c0, null, HB, 9, c1);
    g.tube(arc(4, t => [0, -hh * 0.05, hl * (0.15 + t * 0.78)]), arc(4, t => [hw * (0.7 - t * 0.3), hh * (0.28 - t * 0.1)]), c1, null, JB, 8);
    teeth(g, hw * 0.55, -hh * 0.18, hl * 0.35, hl * 0.95, 8, hh * 0.22, false, HB); teeth(g, hw * 0.5, hh * 0.08, hl * 0.3, hl * 0.9, 7, hh * 0.2, true, JB);
    nostrils(g, hw * 0.15, hh * 0.25, hl * 0.97, hw * 0.07, HB);
  } else {
    // 獣脚類・一般の頭
    g.ellipsoid(hw, hh, hl * 0.38, c0, { y: hh * 0.15, z: hl * 0.12 }, HB, 12, 8, 0, c1);
    g.tube(arc(4, t => [0, hh * (0.15 - t * 0.22), hl * (0.2 + t * 0.78)]), arc(4, t => [hw * (0.92 - t * 0.42), hh * (0.72 - t * 0.32)]), c0, null, HB, 10, c1);
    g.tube(arc(4, t => [0, -hh * 0.02 - t * hh * 0.05, hl * (0.08 + t * 0.8)]), arc(4, t => [hw * (0.85 - t * 0.4), hh * (0.32 - t * 0.12)]), c1, null, JB, 9);
    if (!p.herb) { teeth(g, hw * 0.62, -hh * 0.22, hl * 0.35, hl * 0.95, 7, hh * 0.26, false, HB); teeth(g, hw * 0.58, hh * 0.1, hl * 0.3, hl * 0.86, 6, hh * 0.22, true, JB); }
    nostrils(g, hw * 0.25, hh * 0.28, hl * 0.93, hw * 0.08, HB);
  }
  eyes(g, hw * (p.horns3 ? .965 : .78), hh * (p.horns3 ? .31 : .42), hl * (p.croc ? 0.2 : 0.3), Math.max(hw * (p.horns3 ? .15 : .17), 0.025), iris, HB, { c: c0, rept: !p.fluffy && !p.bird });
  // 頬・あごの筋肉とシワ（ゴツゴツした顔）
  if (!p.beak && !p.duck && hl > 0.3) { for (const s of [-1, 1]) { g.ellipsoid(hw * 0.42, hh * 0.45, hl * 0.2, shade(c0, 1.03), { x: s * hw * 0.62, y: -hh * 0.05, z: hl * 0.02 }, HB, 8, 6, 0, c1, 0.05); g.ellipsoid(hw * 0.3, hh * 0.3, hl * 0.16, shade(c0, 0.95), { x: s * hw * 0.55, y: -hh * 0.35, z: hl * 0.05 }, JB, 7, 5, 0, c1, 0.06); } }
  if (p.brow) { g.pat = 0; for (const s of [-1, 1]) g.ellipsoid(hw * 0.25, hh * 0.12, hl * 0.12, shade(c0, 0.8), { x: s * hw * 0.62, y: hh * 0.6, z: hl * 0.32 }, HB, 6, 4, 0, null, 0.2); g.pat = 1; }
  if (p.browHorn) { g.pat = 0; for (const s of [-1, 1]) g.cyl(hw * 0.14, 0.01, hh * 0.45, shade(c2, 0.9), { x: s * hw * 0.55, y: hh * 0.55, z: hl * 0.38, rx: -0.3 }, HB, 5); for (let k = 0; k < 4; k++) g.ellipsoid(hw * 0.08, hh * 0.08, hl * 0.06, shade(c0, 0.85), { y: hh * 0.45, z: hl * (0.45 + k * 0.12) }, HB, 5, 3); g.pat = 1; }
  if (p.horns) { g.pat = 0; for (const s of [-1, 1]) g.tube(arc(4, t => [s * (hw * 0.5 + t * hw * 0.5), hh * (0.55 + t * 0.35), hl * (0.25 - t * 0.05)]), arc(4, t => hw * (0.2 - t * 0.17)), HORN, null, HB, 6); g.pat = 1; }
  if(p.crest){
    const path=arc(12,t=>[0,hh*(.52+1.98*t-1.13*t*t),hl*(.35-1.53*t)]);
    g.tube(path,arc(12,t=>[hw*(.491-.292*t),hh*(.436-.235*t)]),mixHex(c0,c2,.62),null,HB,10,shade(c0,.78));
    g.tube(arc(9,t=>[0,hh*(.64+2.22*t-1.245*t*t),hl*(.35-1.53*t)]),arc(9,t=>hw*(.391-.24*t)),c2,null,HB,8);
  }
  if (p.twin) { g.pat = 0; for (const s of [-1, 1]) g.box(0.02, hh * 0.55, hl * 0.6, c2, { x: s * hw * 0.3, y: hh * 0.75, z: hl * 0.45, rz: s * 0.15 }, HB); g.pat = 1; }
  if (p.frill && p.shape === 'biped') { g.pat = 0; for (const s of [-1, 1]) membrane(g, arc(5, (t) => [s * (hw * 0.9 + Math.sin(t * PI) * hh * 1.6), -hh * 0.6 + t * hh * 2.2, hl * 0.05 - Math.sin(t * PI) * 0.06]).concat([[s * hw * 0.8, -hh * 0.3, hl * 0.12]]), c2, HB); g.pat = 1; }
  if (p.dome) { g.ellipsoid(hw * 1.15, hh * 0.75, hl * 0.32, shade(c2, 1.05), { y: hh * 0.75, z: hl * 0.05 }, HB, 12, 8); g.pat = 0; for (let k = 0; k < 10; k++) { const a = k / 10 * PI * 2; g.cyl(hw * 0.08, 0.005, hh * 0.18, HORN, { x: Math.cos(a) * hw * 1.0, y: hh * 0.6, z: hl * 0.05 + Math.sin(a) * hl * 0.25, rz: -Math.cos(a) * 0.9 }, HB, 4); } g.pat = 1; }
  if (p.feathers && !p.beak) { g.pat = 0; for (let k = 0; k < 5; k++) g.feather(hw * 0.5, hh * 0.9, c2, { y: hh * 0.6, z: hl * (0.15 - k * 0.1), rx: -1.1 - k * 0.1 }, HB, -0.1); g.pat = 1; }
}

// ---------- 二足 ----------
// 足裏の高さはモデルごとに足首より下にある頂点から取得
function soleHeight(g, legs) {
  for(const L of legs) if(L.f!=null) {
    L.sole=0;
    for(let i=0;i<g.vcount;i++) if((g.b[i]>>1)===L.f) L.sole=Math.max(L.sole,-g.p[3*i+1]);
  }
}
function buildBiped(g, p, c0, c1, c2, opt) {
  const legLen = p.hip - p.bh * 0.15, tl = p.tl || 0.2, seg = tl / 4, lr = Math.max(p.bw * 0.3 * (p.foot||1), 0.035);
  const bones = [
    { p: -1, o: [0, p.hip, 0] }, { p: 0, o: [0, p.bh * 0.25, p.bl * 0.78] }, { p: 1, o: [0, Math.cos(p.na) * p.nl, Math.sin(p.na) * p.nl] }, { p: 2, o: [0, -p.hh * 0.3, p.hl * 0.12] },
    { p: 0, o: [0, p.bh * 0.1, -p.bl * 0.7] }, { p: 4, o: [0, 0, -seg] }, { p: 5, o: [0, 0, -seg] }, { p: 6, o: [0, 0, -seg] },
    { p: 0, o: [p.bw * (p.root||.6), -p.bh * 0.15, -p.bl * (p.mass?.231:.05)] }, { p: 8, o: [0, -legLen * 0.45, legLen * (0.08+.066*(p.mass||0))] }, { p: 9, o: [0, -legLen * 0.4, -legLen * (.12+.095*(p.mass||0))] },
    { p: 0, o: [-p.bw * (p.root||.6), -p.bh * 0.15, -p.bl * (p.mass?.231:.05)] }, { p: 11, o: [0, -legLen * 0.45, legLen * (0.08+.066*(p.mass||0))] }, { p: 12, o: [0, -legLen * 0.4, -legLen * (.12+.095*(p.mass||0))] },
    { p: 0, o: [p.bw * (p.mass?.936:.715), -p.bh * (p.mass?.083:.265), p.bl * .67] }, { p: 0, o: [-p.bw * (p.mass?.936:.715), -p.bh * (p.mass?.083:.265), p.bl * .67] },
  ];
  g.pat = 1;
  // 胴体
  const belly = p.theri || p.bigClaws ? 1.25 : 1;
  const BP = [[0, p.bh * 0.05, -p.bl * 0.85], [0, 0, -p.bl * 0.35], [0, -p.bh * 0.05 * belly, p.bl * 0.15], [0, p.bh * 0.1, p.bl * 0.6], [0, p.bh * 0.28, p.bl * 0.9]];
  const BR = [[p.bw * 0.55, p.bh * 0.6], [p.bw * 0.95, p.bh * 0.95], [p.bw * belly, p.bh * belly], [p.bw * 0.85, p.bh * 0.85], [p.bw * 0.55, p.bh * 0.6]];
  const continuous=mantle(g,p,bones,c0,c1);
  if(!continuous)g.tube(BP, BR, c0, null, 0, 12, c1, false);
  if (p.fluffy) { g.pat = 0.5; g.ellipsoid(p.bw * 1.1, p.bh * 1.05, p.bl * 1.1, c0, { y: 0.0 }, 0, 10, 7, 0, c1, 0.12, 0.2); for (const s of [-1, 1]) g.ellipsoid(0.07, 0.13, 0.22, shade(c0, 0.7), { x: s * p.bw * 0.95, y: 0.03, z: -0.03, rz: s * 0.3 }, 14 + (s < 0 ? 1 : 0), 6, 4); g.ellipsoid(0.12, 0.14, 0.09, c1, { y: 0.12, z: -p.bl * 0.95 }, 0, 6, 4, 0, null, 0.3); g.pat = 1; }
  // 背中の装飾
  if(p.sail)sail(g,p,c0,c2);
  if (!continuous && (p.spines || p.osteo)) { g.pat = 0; for (let k = 0; k < 10; k++) { const z = p.bl * (0.85 - k * 0.19); g.cyl(p.bw * (p.spines ? 0.1 : 0.06), 0.01, p.bh * (p.spines ? 0.3 : 0.12), shade(c0, 0.75), { y: p.bh * 0.92 - Math.abs(z / p.bl) * p.bh * 0.15, z }, 0, 4); } g.pat = 1; }
  if (p.plumage) { g.pat = 0; g.ellipsoid(p.bw * 1.08, p.bh * 1.02, p.bl * 0.95, shade(c0, 1.06), { y: p.bh * 0.1, z: p.bl * 0.05 }, 0, 12, 8, 0, c1, 0.14, 0.22); g.ellipsoid(p.bw * 0.9, p.bh * 0.8, p.bl * 0.4, shade(c1, 0.95), { y: p.bh * 0.25, z: p.bl * 0.75 }, 0, 10, 6, 0, null, 0.16, 0.25); g.pat = 1; }
  if (p.feathers && p.bl > 0.3) { g.pat = 0; for (let k = 0; k < 6; k++) g.feather(p.bw * 0.6, p.bh * 0.7, c2, { y: p.bh * 0.85, z: p.bl * (0.6 - k * 0.25), rx: -1.2 }, 0, -0.1); g.pat = 1; }
  // 首
  const nr0 = Math.min(p.bh * 0.62, p.bw * 0.9), nr1 = Math.max(p.hh * 0.75, p.hw * 0.8);
  const dir = [0, Math.cos(p.na), Math.sin(p.na)];
  if(!continuous) g.tube(arc(5, t => [0, dir[1] * p.nl * t - Math.sin(t * PI) * p.nl * 0.06 - p.bh * 0.1 * (1 - t), dir[2] * p.nl * t + Math.sin(t * PI) * p.nl * 0.05 - p.bl * 0.1 * (1 - t)]), arc(5, t => [nr0 + (nr1 - nr0) * t, (nr0 + (nr1 - nr0) * t) * 1.08]), c0, null, 1, 10, c1, false);
  if (p.feathers && p.nl > 0.4) { g.pat = 0; for (let k = 0; k < 4; k++) g.feather(nr0 * 0.8, nr0 * 1.1, c2, { y: dir[1] * p.nl * (k / 4) + nr0 * 0.6, z: dir[2] * p.nl * (k / 4), rx: -1.4 }, 1, -0.1); g.pat = 1; }
  if (p.brow || p.sickle || p.browHorn || p.horns) theropod(g,p,c0,c1,c2);
  else buildHead(g, p, c0, c1, c2, 2, 3);
  // 尾
  if(!continuous)for(let i=0;i<4;i++){
    const t=k=>(i+k)/4, radius=k=>(p.tr||.16)*(.032+.89*Math.pow(1-t(k),1.11));
    g.tube(arc(6,k=>[0,0,-seg*k]),arc(6,k=>[radius(k),radius(k)*(1.05-.08*t(k))]),c0,null,4+i,14,c1,i===3);
  }
  if (p.feathers) { g.pat = 0; for (let k = 0; k < 5; k++) for (const s of [-1, 1]) g.feather(seg*.23,seg*(.66-k*.057),c2,{x:s*.01,y:continuous?-p.bh*.027:0,z:-seg*(.12+k*.14),ry:s*(.58-k*.091),rx:-1.5},7,.04); g.pat = 1; }
  // 脚
  for (const [b1, b2, b3] of [[8, 9, 10], [11, 12, 13]]) {
    if(continuous)legHide(g,bones,b1,b2,legLen,lr,c0,false,p.mass||0);
    else {
    g.tube([[0,.15*legLen,-.055*legLen],[0,-.04*legLen,-.026*legLen],[0,-.2*legLen,.024*legLen],[0,-.37*legLen,.068*legLen],[0,-.455*legLen,.08*legLen]],[[lr*1.17,lr*1.52],[lr*1.58,lr*2.18],[lr*1.55,lr*2.02],[lr*1.19,lr*1.32],[lr*.91,lr*.89]],c0,null,b1,13,c1,true);
    g.ellipsoid(lr,lr*.91,lr,shade(c0,.96),{y:-legLen*.45,z:legLen*.08},b1,10,7);
    g.ellipsoid(lr*.61,lr*.61,lr*.65,mixHex(c0,MUD,.25),{},b3,9,6);
    g.tube([[0, 0.02, 0], [0, -legLen * 0.2, -legLen * 0.06], [0, -legLen * 0.42, -legLen * 0.12]], [lr * 0.95, lr * 0.75, lr * 0.55], c0, null, b2, 8, mixHex(c0, MUD, 0.3), false);
    }
    if(p.species){
      hindFoot(g,b3,legLen,lr,c0,b1===8?1:-1,p.sickle);
      continue;
    }
    g.tube([[0, 0.02, -0.01], [0, -legLen * 0.15, legLen * 0.05]], [lr * 0.55, lr * 0.45], mixHex(c0, MUD, 0.32), null, b3, 7, mixHex(c0, MUD, 0.5), false);
    const fy = -legLen * 0.15 + lr * 0.25, fz = legLen * 0.05;
    for (const a of p.bird || p.beak ? [-0.45, 0, 0.45] : [-0.38, 0, 0.38]) { const tlen = lr * (a === 0 ? 3.0 : 2.4); const tx = Math.sin(a) * tlen, tz = Math.cos(a) * tlen; if(continuous)knuckles(g,b3,tx,fy,[fz,tz],lr,shade(c0,.89)); g.tube([[0, fy, fz], [tx * 0.5, fy - lr * 0.1, fz + tz * 0.5], [tx, fy - lr * 0.2, fz + tz]], [lr * 0.32, lr * 0.26, lr * 0.18], mixHex(shade(c0, 0.85), MUD, 0.45), null, b3, 6); claw(g, tx * 1.02, fy - lr * 0.18, fz + tz * 1.02, lr * 0.6, 1.9, b3); }
    if (p.sickle) claw(g, lr * 0.25, fy + lr * 0.4, fz + lr * 0.6, lr * 1.4, 0.6, b3);
  }
  // 腕
  if (p.al) for (const [b, s] of [[14, 1], [15, -1]]) {
    const al = p.al, ar = lr * (p.armBig ? 0.55 : p.bigClaws || p.hook ? 0.5 : 0.32);
    if(p.mass && !p.river && !p.browHorn && !p.horns){
      foldedArm(g,b,s,ar*1.267,al,c0,c1);continue;
    }
    if(continuous)forelimb(g,b,s,ar,al,c0,c1);else g.tube([[0, 0, 0], [s * ar * 0.55, -al * 0.44, -al * 0.08], [s * ar * 0.6, -al * 0.57, al * 0.04], [s * ar * 0.4, -al * 0.8, al * 0.3]], [ar * 1.36, ar, ar*.98, ar * 0.68], c0, null, b, 7, c1);
    const nc = p.bigClaws ? 3 : p.brow || p.horns ? 2 : 3; for (let k = 0; k < nc; k++) claw(g, s * ar * 0.4 + (k - 1) * ar * 0.4, -al * 0.82, al * 0.32, p.bigClaws ? al * 0.55 : p.hook && k === 1 ? al * 0.42 : ar * 1.4, p.bigClaws ? 2.3 : 2.0, b, p.bigClaws ? 0xd8ccb0 : CLAW);
    if (p.thumb) { const pp = g.pat; g.pat = 0; g.cyl(ar * 0.45, 0.004, ar * 1.5, HORN, { x: s * ar * 0.1, y: -al * 0.72, z: al * 0.36, rx: 0.9, rz: -s * 0.4 }, b, 5); g.pat = pp; }
    if (p.feathers) { g.pat = 0; for (let k = 0; k < 4; k++) g.feather(al * 0.22, al * 0.55, c2, { x: s * ar, y: -al * (0.3 + k * 0.15), z: al * 0.1, rz: s * 1.6, rx: 0.5 }, b, 0.1); g.pat = 1; }
  }
  anatomyBiped(g, p, c0, c1, legLen, lr, seg, BP, BR, dir, nr0, nr1);
  const meta = { seat: [0, p.hip + p.bh * 0.85, p.bl * 0.1], head: 2, mouth: [0, 0, p.hl], map: { neck: [1], head: 2, jaw: 3, tail: [4, 5, 6, 7], legs: [{ u: 8, l: 9, f: 10, ph: 0 }, { u: 11, l: 12, f: 13, ph: PI }], arms: [14, 15], biped: true } };
  if (opt.saddle) { g.pat = 0; g.tube([[0, p.bh * 0.85, -p.bl * 0.2], [0, p.bh * 0.95, p.bl * 0.1], [0, p.bh * 0.85, p.bl * 0.4]], [[p.bw * 0.8, 0.08], [p.bw * 0.85, 0.12], [p.bw * 0.8, 0.08]], 0x5a3a20, null, 0, 8); g.box(p.bw * 2.15, 0.06, 0.14, 0x2a1a10, { y: p.bh * 0.3, z: p.bl * 0.1 }, 0); g.box(0.05, 0.4, 0.05, 0x8a8a80, { x: p.bw * 0.95, y: p.bh * 0.5, z: p.bl * 0.1 }, 0); g.box(0.05, 0.4, 0.05, 0x8a8a80, { x: -p.bw * 0.95, y: p.bh * 0.5, z: p.bl * 0.1 }, 0); }
  soleHeight(g, meta.map.legs);
  return { bones, meta };
}

// ---------- 四足（恐竜・哺乳類・竜） ----------
function buildQuad(g, p, c0, c1, c2, opt) {
  const tl = p.tl || 0.3, seg = tl / 4, lr = p.lr || p.bw * 0.22, hip = p.hip, legLen = hip - p.bh * 0.3;
  const longNeck = !!p.sauropod; const nl = p.nl;
  const bones = [
    { p: -1, o: [0, hip, 0] }, { p: 0, o: [0, p.bh * 0.3, p.bl * 0.85] }, null, null,
    { p: 0, o: [0, p.bh * 0.2, -p.bl * 0.85] }, { p: 4, o: [0, 0, -seg] }, { p: 5, o: [0, 0, -seg] }, { p: 6, o: [0, 0, -seg] },
    { p: 0, o: [p.bw * 0.62, -p.bh * 0.3, p.bl * 0.6] }, { p: 8, o: [0, -legLen * 0.5, 0] }, { p: 0, o: [-p.bw * 0.62, -p.bh * 0.3, p.bl * 0.6] }, { p: 10, o: [0, -legLen * 0.5, 0] },
    { p: 0, o: [p.bw * 0.62, -p.bh * 0.3, -p.bl * 0.6] }, { p: 12, o: [0, -legLen * 0.5, 0] }, { p: 0, o: [-p.bw * 0.62, -p.bh * 0.3, -p.bl * 0.6] }, { p: 14, o: [0, -legLen * 0.5, 0] },
  ];
  const dir = [0, Math.cos(p.na), Math.sin(p.na)];
  let neckBones = [1];
  if (longNeck) { bones.push({ p: 1, o: [0, dir[1] * nl * 0.5, dir[2] * nl * 0.5] }); neckBones = [1, 16]; bones[2] = { p: 16, o: [0, dir[1] * nl * 0.5, dir[2] * nl * 0.5] }; }
  else bones[2] = { p: 1, o: [0, dir[1] * nl, dir[2] * nl] };
  bones[3] = { p: 2, o: [0, -p.hh * 0.3, p.hl * 0.1] };
  let wingBase = bones.length; if (p.shape === 'dragon') bones.push({ p: 0, o: [p.bw * 0.5, p.bh * 0.6, p.bl * 0.3] }, { p: wingBase, o: [p.ws * 0.5, 0, 0] }, { p: 0, o: [-p.bw * 0.5, p.bh * 0.6, p.bl * 0.3] }, { p: wingBase + 2, o: [-p.ws * 0.5, 0, 0] });
  g.pat = 1;
  // 胴
  const hump = p.trunk ? 1.12 : p.horns3 ? 1.08 : 1;
  const BP = [[0, p.bh * 0.15, -p.bl * 1.0], [0, p.bh * 0.02, -p.bl * 0.55], [0, -p.bh * 0.05, 0], [0, p.bh * 0.08 * hump, p.bl * 0.55], [0, p.bh * 0.25, p.bl * 0.98]];
  const BR = [[p.bw * 0.55, p.bh * 0.6], [p.bw * 0.95, p.bh * 0.95], [p.bw, p.bh], [p.bw * 0.95, p.bh * 0.97 * hump], [p.bw * 0.6, p.bh * 0.65]];
  const continuous=mantle(g,p,bones,c0,c1);
  if(!continuous)g.tube(BP, BR, c0, null, 0, 14, c1, false);
  if (p.fur) { g.pat = 0.5; g.ellipsoid(p.bw * 1.05, p.bh * 0.7, p.bl * 0.95, shade(c0, 0.88), { y: -p.bh * 0.32 }, 0, 12, 7, 0, null, 0.18, 0.25); g.ellipsoid(p.bw * 0.98, p.bh * 0.95, p.bl * 0.55, shade(c0, 1.08), { y: p.bh * 0.2, z: p.bl * 0.45 }, 0, 12, 7, 0, null, 0.12, 0.2); g.pat = 1; }
  if (p.wool) { g.pat = 0.5; g.ellipsoid(p.bw * 1.25, p.bh * 1.15, p.bl * 1.12, shade(c0, 1.02), { y: p.bh * 0.08 }, 0, 14, 9, 0, shade(c0, 0.92), 0.22, 0.35); g.pat = 1; }
  if(p.plates)dorsalPlates(g,p,c0,c2);
  if (p.spikes) { g.pat = 0; for (let k = 0; k < 9; k++) { const z = p.bl * (0.85 - k * 0.2); if (k < 4) { const s2 = 0.28 + k * 0.05; for (const sx of [-1, 1]) membrane(g, [[sx * 0.08, p.bh * 0.85, z - 0.16 * s2 / 0.3 * 0.5 + sx * 0.05], [sx * 0.12, p.bh * 0.85 + 0.55 * s2 / 0.3 * 0.55, z + sx * 0.05], [sx * 0.08, p.bh * 0.85, z + 0.16 * s2 / 0.3 * 0.5 + sx * 0.05]], k % 2 ? c2 : shade(c2, 0.82), 0); } else for (const sx of [-1, 1]) g.cyl(0.06, 0.004, 0.42 + (k - 4) * 0.04, HORN, { x: sx * 0.1, y: p.bh * 0.9, z, rz: -sx * 0.35, rx: -0.35 }, 0, 5); }
    for (const sx of [-1, 1]) g.cyl(0.08, 0.005, 0.7, HORN, { x: sx * p.bw * 0.85, y: p.bh * 0.15, z: -p.bl * 0.35, rz: -sx * 1.25, rx: -0.5 }, 0, 5); g.pat = 1; }
  // v11.7：四足の背中の帆（ディメトロドン）
  if (p.sail) { g.pat = 0; const n = 11; for (let k = 0; k < n; k++) { const z = p.bl * (0.8 - k * 0.16), hgt = p.bh * (0.9 + Math.sin((k + 0.5) / n * PI) * 2.2); g.cyl(0.035, 0.012, hgt, shade(c2, 0.6), { y: p.bh * 0.75, z }, 0, 4); }
    membrane(g, [[0, p.bh * 0.85, p.bl * 0.9], ...arc(9, t => [0, p.bh * (0.85 + 0.15 + Math.sin(t * PI) * 2.05), p.bl * (0.82 - t * 1.66)]), [0, p.bh * 0.85, -p.bl * 0.92]], c2, 0); g.pat = 1; }
  if (p.shell) { g.pat = 0; const sc0 = shade(c2, 1.1), sc1 = shade(c2, 0.85); g.ellipsoid(p.bw * 1.22, p.bh * 1.12, p.bl * 1.08, sc0, { y: p.bh * 0.12 }, 0, 18, 12, 0, sc1, 0.03, 0.3);
    for (let r = 0; r < 5; r++) for (let k = 0; k < 9; k++) { const a = (r - 2) * 0.42, z = p.bl * (0.82 - k * 0.205), sh = Math.sqrt(Math.max(0, 1 - (z / (p.bl * 1.08)) ** 2)); g.ellipsoid(0.11, 0.05, 0.11, (r + k) % 2 ? sc1 : shade(c2, 0.95), { x: Math.sin(a) * p.bw * 1.2 * sh, y: p.bh * 0.12 + Math.cos(a) * p.bh * 1.1 * sh, z, rz: -a }, 0, 6, 3); }
    g.ellipsoid(p.hw * 1.05, p.hh * 0.45, p.hl * 0.35, sc0, { y: p.hh * 0.55, z: p.hl * 0.15 }, 2, 8, 5); g.pat = 1; }
  if (p.armor&&!continuous) { g.pat = 0; for (let r = 0; r < 4; r++) for (let k = 0; k < 7; k++) { const a = (r - 1.5) * 0.45, z = p.bl * (0.75 - k * 0.25); g.cyl(0.09, 0.01, 0.2 + (r === 0 || r === 3 ? 0.15 : 0), shade(c2, 0.9 + (k % 2) * 0.1), { x: Math.sin(a) * p.bw * 0.95, y: p.bh * (0.5 + Math.cos(a) * 0.4), z, rz: -a * 1.4 }, 0, 5); } for (const s of [-1, 1]) for (let k = 0; k < 6; k++) g.cyl(0.1, 0.01, 0.4, HORN, { x: s * p.bw * 1.0, y: -p.bh * 0.05, z: p.bl * (0.7 - k * 0.28), rz: -s * 1.4 }, 0, 5); g.pat = 1; }
  if (!continuous && (p.spines || p.osteo)) { g.pat = 0; for (let k = 0; k < 10; k++) { const z = p.bl * (0.9 - k * 0.2); g.cyl(p.bw * 0.08, 0.01, p.bh * (p.spines ? 0.35 : 0.14), shade(c0, 0.75), { y: p.bh * 0.95, z }, 0, 4); } if (p.croc) for (const s of [-1, 1]) for (let k = 0; k < 8; k++) g.ellipsoid(0.08, 0.05, 0.12, shade(c0, 0.8), { x: s * p.bw * 0.45, y: p.bh * 0.9, z: p.bl * (0.8 - k * 0.22) }, 0, 5, 3); g.pat = 1; }
  // 首
  const nr0 = longNeck ? p.bw * 0.5 : Math.min(p.bh * 0.7, p.bw * 0.8), nr1 = longNeck ? p.hw * 0.95 : Math.max(p.hh * 0.8, p.hw * 0.85);
  if (!continuous && nl > 0.2) {
    if (longNeck) { for (let i = 0; i < 2; i++) { const a0 = i * 0.5, r0 = nr0 + (nr1 - nr0) * a0, r1 = nr0 + (nr1 - nr0) * (a0 + 0.5); g.tube(arc(4, t => [0, dir[1] * nl * 0.5 * t - (i === 0 ? p.bh * 0.15 * (1 - t) : 0), dir[2] * nl * 0.5 * t - (i === 0 ? p.bl * 0.1 * (1 - t) : 0)]), arc(4, t => [r0 + (r1 - r0) * t, (r0 + (r1 - r0) * t) * 1.15]), c0, null, neckBones[i], 10, c1, false); } }
    else g.tube(arc(4, t => [0, dir[1] * nl * t - p.bh * 0.2 * (1 - t), dir[2] * nl * t - p.bl * 0.12 * (1 - t)]), arc(4, t => [nr0 + (nr1 - nr0) * t, (nr0 + (nr1 - nr0) * t) * 1.1]), p.fur ? shade(c0, 1.05) : c0, null, 1, 10, c1, false);
  }
  if (p.mane) { g.pat = 0; for (let k = 0; k < 8; k++) { const t = k / 7; g.blade(nr0 * 0.55, nr0 * 1.2, k % 2 ? c2 : shade(c2, 0.85), { y: dir[1] * nl * t + nr0 * (0.95 - t * 0.2) - p.bh * 0.2 * (1 - t), z: dir[2] * nl * t - p.bl * 0.12 * (1 - t) - 0.04, rx: -1.0 - t * 0.3 }, 1, -0.12); } g.pat = 1; }
  if (p.fur && p.trunk) { g.pat = 0.5; g.ellipsoid(p.bw * 0.7, p.bh * 0.6, p.bl * 0.35, shade(c0, 1.1), { y: p.bh * 0.55, z: p.bl * 0.7 }, 0, 10, 6, 0, null, 0.2, 0.2); g.pat = 1; }
  // 頭
  if (p.shape === 'mammal') {
    const hc = p.wool ? c1 : c0;
    g.pat = 1; g.ellipsoid(p.hw, p.hh, p.hl * 0.45, hc, { y: p.hh * 0.05, z: p.hl * 0.2 }, 2, 12, 8, 0, c1, p.fur ? 0.1 : 0);
    const snoutL = p.wolf ? 0.75 : p.cat ? 0.45 : p.boar ? 0.8 : p.mane ? 0.95 : p.deer ? 0.7 : p.nose ? 0.7 : 0.5;
    g.tube(arc(4, t => [0, -p.hh * (0.05 + t * 0.12), p.hl * (0.3 + t * snoutL)]), arc(4, t => [p.hw * (0.7 - t * 0.35), p.hh * (0.6 - t * 0.3)]), hc, null, 2, 9, c1);
    g.tube(arc(3, t => [0, -p.hh * 0.05, p.hl * (0.2 + t * snoutL * 0.85)]), arc(3, t => [p.hw * (0.5 - t * 0.2), p.hh * (0.2 - t * 0.08)]), c1, null, 3, 7);
    g.pat = 0; g.ellipsoid(p.hw * 0.22, p.hh * 0.15, p.hw * 0.15, 0x161010, { y: -p.hh * 0.02, z: p.hl * (0.3 + snoutL) }, 2, 6, 4); g.pat = 1;
    eyes(g, p.hw * 0.62, p.hh * 0.3, p.hl * 0.42, Math.max(p.hw * 0.13, 0.025), p.iris || 0x4a3018, 2, { c: hc, rept: false });
    if (p.ears) { g.pat = 0; for (const s of [-1, 1]) { if (p.trunk) g.ellipsoid(0.06, p.ears * 1.4, p.ears * 1.1, shade(c0, 0.9), { x: s * p.hw * 0.9, y: 0, z: p.hl * 0.05, rz: s * 0.2 }, 2, 6, 4); else g.cyl(p.ears * 0.6, 0.01, p.ears * 1.3, shade(c0, 0.9), { x: s * p.hw * 0.55, y: p.hh * 0.7, z: 0, rz: -s * 0.35 }, 2, 5); } g.pat = 1; }
    if (p.trunk) { g.pat = 1; g.tube(arc(6, t => [0, -p.hh * 0.2 - t * p.hl * 1.0, p.hl * (0.7 + Math.sin(t * 1.6) * 0.35)]), arc(6, t => p.hw * (0.32 - t * 0.17)), c0, null, 2, 8); g.pat = 0; for (const s of [-1, 1]) g.tube(arc(5, t => [s * p.hw * (0.45 + t * 0.25), -p.hh * (0.4 + t * 0.6) + t * t * p.hh * 1.2, p.hl * (0.55 + t * 0.9)]), arc(5, t => 0.1 - t * 0.07), 0xf3eedf, null, 2, 7); g.pat = 1; }
    if (p.fangs) { g.pat = 0; for (const s of [-1, 1]) g.tube(arc(3, t => [s * p.hw * 0.3, -p.hh * (0.25 + t * 0.6), p.hl * (0.7 - t * 0.05)]), [0.04, 0.03, 0.005], TOOTH, null, 2, 5); g.pat = 1; }
    if (p.nose) { g.pat = 0; g.tube(arc(4, t => [0, p.hh * (0.0 + t * 0.7), p.hl * (0.95 + t * 0.3 - t * t * 0.25)]), arc(4, t => 0.14 - t * 0.13), HORN, null, 2, 7); g.cyl(0.07, 0.005, 0.25, HORN, { y: p.hh * 0.35, z: p.hl * 0.65, rx: -0.3 }, 2, 5); g.pat = 1; }
    if (p.antlers) { g.pat = 0; for (const s of [-1, 1]) { const base = [s * p.hw * 0.4, p.hh * 0.75, p.hl * 0.15]; g.tube([base, [s * 0.35, p.hh + 0.35, 0.05], [s * 0.85, p.hh + 0.55, -0.1], [s * 1.25, p.hh + 0.75, -0.05]], [0.05, 0.04, 0.03, 0.02], 0xd8c8a0, null, 2, 5); for (let k = 0; k < 4; k++) { const x0 = s * (0.4 + k * 0.25), y0 = p.hh + 0.4 + k * 0.08; g.tube([[x0, y0, 0], [x0 + s * 0.05, y0 + 0.35, 0.1 - k * 0.05]], [0.025, 0.01], 0xd8c8a0, null, 2, 4); } membrane(g, [[s * 0.5, p.hh + 0.45, -0.02], [s * 1.2, p.hh + 0.72, -0.06], [s * 1.0, p.hh + 0.95, 0.0], [s * 0.6, p.hh + 0.8, 0.02]], 0xcfbf98, 2); } g.pat = 1; }
    if (p.boar) { g.pat = 0; for (const s of [-1, 1]) { g.ellipsoid(p.hw * 0.32, p.hh * 0.45, p.hl * 0.22, shade(c0, 0.9), { x: s * p.hw * 0.72, y: -p.hh * 0.45, z: p.hl * 0.35 }, 3, 7, 5); g.ellipsoid(p.hw * 0.2, p.hh * 0.25, p.hl * 0.15, shade(c0, 0.85), { x: s * p.hw * 0.55, y: -p.hh * 0.2, z: p.hl * 0.75 }, 2, 6, 4); g.cyl(0.035, 0.004, p.hh * 0.45, TOOTH, { x: s * p.hw * 0.3, y: -p.hh * 0.2, z: p.hl * 1.05, rz: -s * 0.25, rx: -0.2 }, 3, 4); }
      for (let k = 0; k < 8; k++) g.blade(0.12, 0.22, shade(c0, 0.6), { y: p.hh * 0.6 + 0.05, z: -k * 0.12 + 0.1, rx: -1.2 }, 2, -0.05); g.pat = 1; }
    if (p.beaver) { g.pat = 0; for (const s of [-1, 1]) g.box(p.hw * 0.16, p.hh * 0.32, 0.03, 0xd88a2a, { x: s * p.hw * 0.09, y: -p.hh * 0.32, z: p.hl * 0.92 }, 2, 0.3); g.pat = 1; }
    if (p.mane) { g.pat = 0; for (let k = 0; k < 5; k++) g.blade(p.hw * 0.6, p.hh * 0.9, c2, { y: p.hh * 0.85, z: -k * 0.1 + 0.05, rx: -1.15 }, 2, -0.08); g.pat = 1; }
    if (p.curl) { g.pat = 0; for (const s of [-1, 1]) g.tube(arc(7, t => { const a = t * PI * 1.6; return [s * (p.hw * 0.7 + Math.sin(a) * 0.04 + t * 0.06), p.hh * 0.55 + Math.cos(a) * 0.12 - 0.04, -0.02 - Math.sin(a) * 0.1 + t * 0.04]; }), arc(7, t => 0.045 - t * 0.03), 0xb8a888, null, 2, 6); g.pat = 1; }
    if (p.wolf || p.cat) { teeth(g, p.hw * 0.3, -p.hh * 0.18, p.hl * (0.4), p.hl * (0.3 + snoutL * 0.9), 4, p.hh * 0.12, false, 2); }
  } else if (p.shape === 'dragon' && p.griffin) { // ワシの頭：白い羽毛・黄色い曲がったくちばし・鋭い目
    const WH = 0xf2efe6, BK = 0xe8b838; g.pat = 0;
    g.ellipsoid(p.hw, p.hh, p.hl * 0.55, WH, { z: p.hl * 0.1 }, 2, 10, 7, 0, shade(WH, 0.9), 0.05);
    g.ellipsoid(p.hw * 1.1, p.hh * 1.05, p.hl * 0.4, WH, { y: -p.hh * 0.15, z: -p.hl * 0.25 }, 2, 9, 6); // 首まわりの羽毛
    for (let k = 0; k < 6; k++) g.feather(p.hw * 0.55, p.hh * 1.3, shade(WH, 0.92 + (k % 2) * 0.05), { x: (k - 2.5) * p.hw * 0.25, y: p.hh * 0.2, z: -p.hl * 0.2, rx: -2.2, rz: (k - 2.5) * 0.12 }, 2, -0.08, WH, { asym: 0, curl: 0.03 });
    g.tube(arc(5, t => [0, p.hh * (0.25 - t * 0.55) - t * t * p.hh * 0.35, p.hl * (0.45 + t * 0.55 - t * t * 0.12)]), arc(5, t => [p.hw * (0.42 - t * 0.38), p.hh * (0.42 - t * 0.38)]), BK, null, 2, 8); // 上のくちばし（先が下に曲がる）
    g.tube(arc(3, t => [0, -p.hh * 0.08, p.hl * (0.4 + t * 0.38)]), arc(3, t => [p.hw * (0.32 - t * 0.28), p.hh * 0.12]), shade(BK, 0.9), null, 3, 6); // 下のくちばし
    g.ellipsoid(p.hw * 0.72, p.hh * 0.18, p.hl * 0.12, shade(WH, 0.8), { y: p.hh * 0.42, z: p.hl * 0.38 }, 2, 6, 3); // 目の上の張り出し
    eyes(g, p.hw * 0.62, p.hh * 0.22, p.hl * 0.36, p.hw * 0.17, p.iris || 0xffb020, 2); g.pat = 1;
  } else if (p.shape === 'dragon') {
    buildHead(g, { ...p, croc: false }, c0, c1, c2, 2, 3);
  } else {
    buildHead(g, p, c0, c1, c2, 2, 3);
    if(p.frill && p.horns3) ceratopsian(g,p,c0,c1,c2);
    if (p.tusks) { g.pat = 0; for (const s of [-1, 1]) g.cyl(0.03, 0.005, p.hh * 0.6, HORN, { x: s * p.hw * 0.45, y: -p.hh * 0.25, z: p.hl * 0.75, rx: PI - 0.3 }, 2, 4); g.pat = 1; }
    if (p.lizard) { g.pat = 0; for (const s of [-1, 1]) g.cyl(0.012, 0.004, p.hl * 0.35, 0xa02030, { x: s * 0.025, y: -p.hh * 0.12, z: p.hl * 1.05, rx: H - 0.1, rz: s * 0.25 }, 3, 4); for (let k = 0; k < 7; k++) g.ellipsoid(0.05, 0.03, 0.07, shade(c0, 0.75), { y: p.bh * 0.92, z: p.bl * (0.8 - k * 0.25) }, 0, 5, 3); g.pat = 1; }
  }
  // 尾
  if(!continuous)for(let i=0;i<4;i++){
    const t=k=>(i+k)/4, radius=k=>(p.tr||.16)*(.032+.89*Math.pow(1-t(k),1.11));
    g.tube(arc(6,k=>[0,0,-seg*k]),arc(6,k=>[radius(k),radius(k)*(1.05-.08*t(k))]),c0,null,4+i,14,c1,i===3);
  }
  if (p.bushy) { g.pat = 0.5; g.ellipsoid(p.tr * 1.8, p.tr * 1.8, seg * 2.2, shade(c0, 1.05), { z: -seg * 0.6 }, 6, 8, 5, 0, null, 0.25, 0.2); g.pat = 1; }
  if(p.armor && p.club && !p.shell){
    const mid=-seg, y=-p.bh*.18;
    g.tube([[0,y*.75,0],[0,y,-seg*.51],[0,y,mid],[0,y,-seg*1.29]], [.14,.141,.235,.163],shade(c0,.8),null,7,9);
    for(const s of [-1,1])boss(g,7,[s*.077,y,mid],[s,.19,0],.285,.42,.336,c2,4,0);
    boss(g,7,[0,y+.06,mid],[0,1,0],.346,.405,.184,shade(c2,.87),2,0);
  } else if (p.club) { g.pat = 0; g.ellipsoid(0.38, 0.24, 0.34, c2, { z: -seg }, 7, 8, 6, 0, null, 0.15); if (p.shell) for (let k = 0; k < 8; k++) { const a = k / 8 * PI * 2; g.cyl(0.06, 0.004, 0.32, HORN, { x: Math.cos(a) * 0.3, y: Math.sin(a) * 0.2, z: -seg, rz: a - H }, 7, 4); } g.pat = 1; }

  if (p.beaver) { g.pat = 0; g.ellipsoid(0.3, 0.05, seg * 1.3, 0x2e2420, { z: -seg * 0.6 }, 6, 10, 4, 0, null, 0.02, 0.4); g.pat = 1; }
  if (p.mane) { g.pat = 0; for (let k = 0; k < 7; k++) g.blade(0.06, tl * 2.6, k % 2 ? c2 : shade(c2, 0.8), { x: (k - 3) * 0.02, z: -0.02, rx: -2.55 - (k % 3) * 0.08, rz: (k - 3) * 0.06 }, 4, 0.12); g.pat = 1; }
  if(p.plates||p.spikes){
    g.pat=0;
    for(const side of [-1,1])for(const [b,t] of p.plates?[[7,.24],[7,.693]]:[[5,.52],[6,.49],[7,.466],[7,.858]]){
      const y=-p.bh*.202*(b-4+t)/4,z=-seg*t,L=p.bh*(p.plates?.774:.902);
      const color=mixHex(HORN,c0,.41);
      g.tube([[0,y,z],[side*.156*L,y+.106*L,z-.082*L],[side*.542*L,y+.272*L,z-.255*L],[side*.838*L,y+.42*L,z-.516*L]],
        [.129*L,.115*L,.066*L,.004*L],color,null,b,8,shade(color,.65));
    }
    g.pat=1;
  }
  // 脚
  const ankles = {};
  const legs = [[8, 9, 1], [10, 11, -1], [12, 13, 1], [14, 15, -1]];
  for (const [b1, b2, s] of legs) {
    if (p.sprawl) { g.tube([[0, 0, 0], [s * legLen * 0.55, -legLen * 0.25, 0]], [lr * 1.1, lr * 0.85], c0, null, b1, 7); g.tube([[s * legLen * 0.55, -legLen * 0.25, 0], [s * legLen * 0.6, -legLen * 0.95, 0.05]], [lr * 0.8, lr * 0.6], c0, null, b2, 6); for (const a of [-0.5, 0, 0.5]) claw(g, s * legLen * 0.6 + Math.sin(a) * lr, -legLen * 0.97, 0.05 + Math.cos(a) * lr * 1.5, lr * 0.6, 1.8, b2); continue; }
    if(continuous)legHide(g,bones,b1,b2,legLen,lr,c0,true);
    else {
    g.ellipsoid(lr*.96,lr*.93,lr*1.03,c0,{y:-legLen*.486},b1,10,7);
    g.ellipsoid(lr * 1.35, legLen * 0.358, lr * 1.45, p.fur ? shade(c0, 0.92) : c0, { y: -legLen * 0.18 }, b1, 9, 6, 0, c1, p.fur ? 0.15 : 0);
    { const lc = p.wool ? c1 : p.fur ? shade(c0, 0.85) : c0; g.tube([[0, 0.05, 0], [0, -legLen * 0.25, lr * 0.05], [0, -legLen * 0.47, 0]], [lr * 0.95, lr * 0.82, lr * 0.78], lc, null, b2, 9, mixHex(lc, MUD, 0.42), false); }
    }
    const startFoot=g.vcount;
    if (p.sloth && b1 < 12) { g.ellipsoid(lr * 1.2, lr * 0.5, lr * 1.3, shade(c0, 0.85), { y: -legLen * 0.48, z: lr * 0.2 }, b2, 7, 4); for (const a of [-0.35, 0, 0.35]) claw(g, a * lr * 2.2, -legLen * 0.47, lr * 1.0, lr * 1.6, 2.2, b2, 0xd8ccb0); continue; }
    if (p.deer) { g.pat = 0; g.cyl(lr * 0.8, lr * 0.9, lr * 0.6, 0x2a2018, { y: -legLen * 0.5 }, b2, 6); g.pat = 1; }
    else if (p.cat || p.wolf) { g.ellipsoid(lr * 1.1, lr * 0.5, lr * 1.4, shade(c0, 0.9), { y: -legLen * 0.48, z: lr * 0.4 }, b2, 7, 4); for (const a of [-0.3, -0.1, 0.1, 0.3]) claw(g, a * lr * 2.5, -legLen * 0.5, lr * 1.6, lr * 0.4, 1.9, b2); }
    else if(continuous && !p.sprawl){
      const pad=mixHex(c0,MUD,.68),y=-legLen*.464;
      g.tube([[0,y+.83*lr,0],[0,y+.376*lr,.021*lr],[0,y,.112*lr],[0,y-.346*lr,.153*lr]],
        [[lr*.766,lr*.751],[lr*.972,lr*.934],[lr*1.141,lr*1.243],[lr*1.051,lr*1.12]],pad,null,b2,11,shade(pad,.59));
      for(const a of [-.579,0,.579]){
        const x=Math.sin(a)*lr,z=Math.cos(a)*lr;
        g.tube([[x*.68,y,.58*z],[x,y+.019*lr,.941*z],[x*1.129,y-.119*lr,z*1.22],[x*1.206,y-.243*lr,1.368*z]],
          [.384*lr,.414*lr,.33*lr,.148*lr],shade(pad,.91),null,b2,7);
        g.pat=0;
        g.tube([[x,y+.031*lr,z],[x*1.253,y-.066*lr,z*1.266],[x*1.414,y-.30*lr,z*1.505]],
          [[.283*lr,.196*lr],[.274*lr,.207*lr],[.162*lr,.053*lr]],0x746349,null,b2,7,0x382f26);
        g.pat=1;
      }
    }
    else { g.ellipsoid(lr * 1.15, lr * 0.45, lr * 1.2, mixHex(shade(c0, 0.8), MUD, 0.45), { y: -legLen * 0.48, z: lr * 0.15 }, b2, 8, 4); g.pat = 0; for (const a of [-0.45, 0, 0.45]) g.ellipsoid(lr * 0.28, lr * 0.2, lr * 0.25, HORN, { x: Math.sin(a) * lr * 1.05, y: -legLen * 0.48, z: lr * 0.15 + Math.cos(a) * lr * 1.1 }, b2, 5, 3); g.pat = 1; }
    if (!p.sloth && p.shape!=='dragon') {
      const f=ankles[b1]=bones.length;
      bones.push({p:b2,o:[0,-legLen*.43,0]});
      for(let v=startFoot;v<g.vcount;v++){ g.p[v*3+1]+=legLen*.43; g.b[v]+=2*(f-b2); }
    }
  }
  if (p.shape === 'dragon' && p.griffin) { g.pat = 0; for (const [b1, b2, sx] of [[wingBase, wingBase + 1, 1], [wingBase + 2, wingBase + 3, -1]]) { // 羽の翼（雨覆・次列風切・初列風切）
      g.tube([[0, 0, 0], [sx * p.ws * 0.5, 0, 0]], [0.13, 0.07], c0, null, b1, 6); g.tube([[0, 0, 0], [sx * p.ws * 0.45, 0.05, -0.1]], [0.07, 0.03], c0, null, b2, 6);
      for (let k = 0; k < 9; k++) { const t = k / 8; g.feather(p.ws * 0.075, p.ws * (0.42 - t * 0.05), k % 2 ? c2 : shade(c2, 0.9), { x: sx * p.ws * (0.03 + t * 0.46), y: -0.01 * k, z: 0.05, rx: -H, ry: sx * (0.04 + t * 0.06) }, b1, 0.06, shade(c2, 1.1), { asym: 0.15, curl: 0.02 }); }
      for (let k = 0; k < 8; k++) { const t = k / 7; g.feather(p.ws * (0.07 - t * 0.012), p.ws * (0.5 - t * 0.17), k % 2 ? shade(c2, 0.95) : shade(c2, 0.8), { x: sx * p.ws * (0.02 + t * 0.42), y: -0.01 * k, z: 0.03, rx: -H - 0.04, ry: sx * (0.15 + t * 0.6) }, b2, 0.08, shade(c2, 1.05), { asym: 0.4, curl: 0.02 }); }
      for (let k = 0; k < 10; k++) { const t = k / 9; g.feather(p.ws * 0.06, p.ws * 0.2, shade(c1, 0.92 + 0.08 * (k % 2)), { x: sx * p.ws * (0.03 + t * 0.46), y: 0.05, z: 0.09, rx: -H + 0.08, ry: sx * 0.05 }, b1, 0.03, c1, { asym: 0.05, curl: 0.02 }); } } g.pat = 1; }
  else if (p.shape === 'dragon') { g.pat = 0; for (const [b1, b2, sx] of [[wingBase, wingBase + 1, 1], [wingBase + 2, wingBase + 3, -1]]) { g.tube([[0, 0, 0], [sx * p.ws * 0.5, 0, 0]], [0.14, 0.1], c0, null, b1, 6); g.tube([[0, 0, 0], [sx * p.ws * 0.5, 0.1, -0.2]], [0.1, 0.04], c0, null, b2, 6); membrane(g, [[0, 0, 0.1], [sx * p.ws * 0.5, 0, 0], [sx * p.ws * 0.45, -0.1, -p.ws * 0.55], [sx * p.ws * 0.1, -0.2, -p.ws * 0.4]], c2, b1); membrane(g, [[0, 0, 0], [sx * p.ws * 0.5, 0.1, -0.2], [sx * p.ws * 0.2, -0.1, -p.ws * 0.5], [-sx * 0.05, -0.1, -p.ws * 0.55]], shade(c2, 0.85), b2); } g.pat = 1; }
  anatomyQuad(g, p, c0, c1, legLen, lr, seg, BP, BR, longNeck, nl, dir, nr0, nr1);
  const legMap = [{ u: 8, l: 9, ph: 0 }, { u: 10, l: 11, ph: PI }, { u: 12, l: 13, ph: PI }, { u: 14, l: 15, ph: 0 }];
  for(const L of legMap) if(ankles[L.u]) L.f=ankles[L.u];
  const meta = { seat: [0, hip + p.bh * 0.92, p.bl * (longNeck ? 0.1 : 0.15)], head: 2, mouth: [0, 0, p.hl], map: { neck: neckBones, head: 2, jaw: 3, tail: [4, 5, 6, 7], legs: legMap, quad: true, wings: p.shape === 'dragon' ? [[wingBase, wingBase + 1, 1], [wingBase + 2, wingBase + 3, -1]] : null } };
  if (opt.saddle) { g.pat = 0; const sz = Math.min(p.bl * 0.7, 1.6); g.tube([[0, p.bh * 0.92, meta.seat[2] - sz * 0.5], [0, p.bh * 1.02, meta.seat[2]], [0, p.bh * 0.92, meta.seat[2] + sz * 0.5]], [[p.bw * 0.75, 0.08], [p.bw * 0.8, 0.13], [p.bw * 0.75, 0.08]], 0x5a3a20, null, 0, 8); g.box(p.bw * 2.1, 0.07, 0.14, 0x2a1a10, { y: p.bh * 0.2, z: meta.seat[2] }, 0); if (longNeck) { g.box(3.0, 0.2, 3.4, 0x6a4a28, { y: p.bh * 1.1 }, 0); for (const [x, z] of [[1.4, 1.6], [-1.4, 1.6], [1.4, -1.6], [-1.4, -1.6]]) g.box(0.1, 0.8, 0.1, 0x4a3018, { x, y: p.bh * 1.1 + 0.4, z }, 0); } }
  soleHeight(g, meta.map.legs);
  return { bones, meta };
}

// ---------- 飛行 ----------
function buildFlyer(g, p, c0, c1, c2, opt) {
  const bones = [{ p: -1, o: [0, p.bh * 0.6 + 0.4, 0] }, { p: 0, o: [0, p.bh * 0.3, p.bl * 0.8] }, { p: 1, o: [0, p.nl * 0.6, p.nl * 0.8] }, { p: 2, o: [0, -p.hh * 0.2, p.hl * 0.1] },
    { p: 0, o: [0, 0, -p.bl * 0.8] }, { p: 0, o: [p.bw * 0.7, p.bh * 0.3, p.bl * 0.2] }, { p: 5, o: [p.ws * 0.45, 0, 0] }, { p: 0, o: [-p.bw * 0.7, p.bh * 0.3, p.bl * 0.2] }, { p: 7, o: [-p.ws * 0.45, 0, 0] },
    { p: 0, o: [p.bw * 0.4, -p.bh * 0.6, -p.bl * 0.3] }, { p: 0, o: [-p.bw * 0.4, -p.bh * 0.6, -p.bl * 0.3] }];
  g.pat = 1;
  g.ellipsoid(p.bw, p.bh, p.bl, c0, {}, 0, 11, 8, 0, c1, p.bird ? 0.08 : 0, p.bird ? 0.2 : 0);
  g.tube(arc(3, t => [0, p.nl * 0.6 * t, p.nl * 0.8 * t]), arc(3, t => p.bh * (0.4 - t * 0.15)), c0, null, 1, 8, c1, false);
  g.ellipsoid(p.hw, p.hh, p.hl * (p.owl ? 0.62 : p.bigHead ? 0.4 : 0.3), c0, { z: p.hl * 0.15 }, 2, 9, 6, 0, c1);
  if (p.bat) { g.pat = 0; for (const s of [-1, 1]) g.cyl(0.07, 0.01, 0.22, c0, { x: s * 0.08, y: p.hh * 0.6 }, 2, 4); teeth(g, 0.04, -0.03, 0.12, 0.2, 2, 0.05, false, 2); g.pat = 1; }
  else if (p.owl) { g.pat = 0; const FD = 0xfbfaf6; // フクロウ：顔の皿・短く曲がったくちばし・正面を向いた大きな黄色い目
    g.ellipsoid(p.hw * 0.9, p.hh * 0.84, 0.07, FD, { y: -p.hh * 0.02, z: p.hl * 0.72 }, 2, 12, 6);
    g.tube(arc(3, t => [0, p.hh * (0.02 - t * 0.28) - t * t * p.hh * 0.1, p.hl * (0.76 + t * 0.14)]), arc(3, t => [p.hw * (0.14 - t * 0.12), p.hh * (0.14 - t * 0.12)]), 0x3a3634, null, 2, 6);
    for (const sx of [-1, 1]) { const ex = sx * p.hw * 0.36, ey = p.hh * 0.16, ez = p.hl * 0.79, r = p.hw * 0.2; g.ellipsoid(r * 1.2, r * 0.9, r * 0.5, 0x1a1410, { x: ex, y: ey + r * 0.15, z: ez - 0.01 }, 2, 8, 4); g.ellipsoid(r, r, r * 0.5, 0xffd21e, { x: ex, y: ey, z: ez + r * 0.08 }, 2, 10, 6); g.ellipsoid(r * 0.34, r * 0.34, r * 0.2, BLACK, { x: ex, y: ey, z: ez + r * 0.4 }, 2, 8, 5); g.ellipsoid(r * 0.14, r * 0.14, r * 0.1, 0xffffff, { x: ex + r * 0.2, y: ey + r * 0.22, z: ez + r * 0.42 }, 2, 5, 3); }
    g.ellipsoid(p.bw * 0.7, p.bh * 0.6, 0.18, 0xfbfaf6, { y: -p.bh * 0.12, z: -0.02 }, 1, 8, 5); g.pat = 1; }
  else if (p.bird) { g.pat = 0; g.tube(arc(4, t => [0, -t * p.hh * 0.4 + t * t * p.hh * 0.1, p.hl * (0.2 + t * 0.7)]), arc(4, t => [p.hw * (0.5 - t * 0.45), p.hh * (0.6 - t * 0.5)]), 0xe0c040, null, 2, 7); g.ellipsoid(p.bw * 0.6, p.bh * 0.5, 0.15, 0xf0f0f0, { y: -p.bh * 0.1, z: -0.05 }, 1, 8, 5); g.pat = 1; }
  else { g.pat = 0; g.tube(arc(4, t => [0, -p.hh * 0.05 * t, p.hl * (0.2 + t * (p.bigHead ? 0.5 : 0.9))]), arc(4, t => [p.hw * (0.6 - t * 0.55), p.hh * (0.6 - t * 0.55)]), c1, null, 2, 7); if (p.bigHead) teeth(g, p.hw * 0.4, -p.hh * 0.2, p.hl * 0.25, p.hl * 0.6, 4, 0.05, false, 2); g.pat = 1; }
  if (p.crest) { g.pat = 0; g.tube(arc(4, t => [0, p.hh * (0.3 + t * 0.3), -p.hl * (0.05 + t * 0.85)]), arc(4, t => [0.02, p.hh * (0.35 - t * 0.3)]), c2, null, 2, 6); g.pat = 1; }
  if (p.sailCrest) { g.pat = 0; membrane(g, [[0, p.hh * 0.3, p.hl * 0.35], [0, p.hh * 1.2, p.hl * 0.4], [0, p.hh * 3.4, p.hl * 0.05], [0, p.hh * 2.6, -p.hl * 0.35], [0, p.hh * 0.4, -p.hl * 0.25]], c2, 2); g.cyl(0.015, 0.004, p.hh * 3.0, shade(c2, 0.6), { y: p.hh * 0.4, z: p.hl * 0.1, rx: -0.12 }, 2, 4); g.pat = 1; }
  if (!p.owl) eyes(g, p.hw * 0.7, p.hh * 0.3, p.hl * 0.2, Math.max(p.hw * 0.2, 0.02), p.bird ? 0x302010 : 0xc09020, 2, p.bird ? null : { c: c0, rept: true });
  g.tube([[0, 0, 0], [0, 0, -p.bl * 0.7]], [p.bw * 0.3, 0.01], c0, null, 4, 6);
  if (p.bird) { g.pat = 0; for (let k = 0; k < 9; k++) { const q = (k - 4) / 4; g.feather(0.11 + 0.02 * (1 - Math.abs(q)), p.bl * (0.85 - Math.abs(q) * 0.12), shade(c0, 0.78 + 0.08 * (k % 2)), { x: q * 0.17, y: 0.012 * (4 - Math.abs(k - 4)), z: -p.bl * 0.2, rx: -H - 0.12 - 0.015 * Math.abs(k - 4), rz: q * 0.42 }, 4, 0.05, shade(c0, 0.95), { asym: q * 0.3, curl: 0.02 }); } g.pat = 1; } // v10：尾羽（扇形に重なる）
  g.pat = 0;
  for (const [b1, b2, sx] of [[5, 6, 1], [7, 8, -1]]) {
    g.tube([[0, 0, 0], [sx * p.ws * 0.45, 0, 0.05]], [p.bw * 0.22, 0.04], c0, null, b1, 6); g.tube([[0, 0, 0.05], [sx * p.ws * 0.45, 0, -0.05]], [0.045, 0.015], c0, null, b2, 5);
    if (p.bird) { // v10：多層の翼（次列風切・初列風切の上に、大雨覆・小雨覆・初列雨覆が何層にも重なる）
      const dk = Geo.detail < 0.9 ? 0.6 : 1, Wf = (n, f) => Math.max(3, Math.round(n * dk * f)), cTip = shade(c2, 0.8), cMid = shade(c2, 0.95);
      const nS = Wf(9, 1); for (let k = 0; k < nS; k++) { const t = k / (nS - 1); g.feather(p.ws * 0.075, p.bl * (1.12 + 0.06 * Math.sin(t * 3)), k % 2 ? c2 : shade(c2, 0.9), { x: sx * p.ws * (0.03 + t * 0.4), y: -0.008 * k, z: 0.02, rx: -H, ry: sx * (0.05 + t * 0.06) }, b1, 0.05, shade(c2, 1.08), { asym: 0.15, curl: 0.02 }); } // 次列風切（v10.1：1枚ずつ少しずらして重ね、重なった所がちらつかないように）
      const nP = Wf(9, 1); for (let k = 0; k < nP; k++) { const t = k / (nP - 1); g.feather(p.ws * (0.07 - t * 0.012), p.bl * (1.28 - t * 0.38), k % 2 ? cMid : cTip, { x: sx * p.ws * (0.02 + t * 0.4), y: -0.009 * k, z: 0.03 + t * 0.04, rx: -H - 0.04, ry: sx * (0.16 + t * 0.62) }, b2, 0.07, shade(c2, 0.95), { asym: 0.42, curl: 0.02 }); } // 初列風切（先ほど外へ広がる）
      const nG = Wf(10, 0.9); for (let k = 0; k < nG; k++) { const t = k / (nG - 1); g.feather(p.ws * 0.06, p.bl * 0.62, shade(c1, 0.9 + 0.1 * (k % 2)), { x: sx * p.ws * (0.03 + t * 0.4), y: 0.04 - 0.005 * k, z: 0.06, rx: -H + 0.05, ry: sx * 0.06 }, b1, 0.03, c1, { asym: 0.1, curl: 0.02 }); } // 大雨覆
      const nL = Wf(11, 0.8); for (let k = 0; k < nL; k++) { const t = k / (nL - 1); g.feather(p.ws * 0.05, p.bl * 0.34, shade(c0, 0.95 + 0.08 * (k % 2)), { x: sx * p.ws * (0.03 + t * 0.4), y: 0.075 - 0.004 * k, z: 0.1, rx: -H + 0.1, ry: sx * 0.04 }, b1, 0.02, c0, { asym: 0, curl: 0.02 }); } // 小雨覆
      const nC = Wf(6, 0.9); for (let k = 0; k < nC; k++) { const t = k / (nC - 1); g.feather(p.ws * 0.055, p.bl * 0.5, shade(c1, 0.85), { x: sx * p.ws * (0.03 + t * 0.3), y: 0.04 - 0.005 * k, z: 0.07, rx: -H + 0.05, ry: sx * (0.2 + t * 0.3) }, b2, 0.03, c1, { asym: 0.2, curl: 0.02 }); } // 初列雨覆
    }
    else { membrane(g, [[0, 0, p.bl * 0.3], [sx * p.ws * 0.45, 0, 0.05], [sx * p.ws * 0.4, -0.02, -p.bl * 0.4], [0, -0.05, -p.bl * 0.9]], c2, b1); membrane(g, [[0, 0, 0.05], [sx * p.ws * 0.45, 0, -0.05], [0, -0.02, -p.bl * 0.4]], shade(c2, 0.85), b2); }
  }
  for (const b of [9, 10]) { g.tube([[0, 0, 0], [0, -0.35, 0.05]], p.owl ? [0.09, 0.06] : [0.05, 0.03], p.owl ? 0xf4f2ec : p.bird ? 0xd0b040 : shade(c0, 0.7), null, b, 5); /* フクロウは羽毛の生えた足 */ for (const a of [-0.4, 0, 0.4]) claw(g, Math.sin(a) * 0.08, -0.37, 0.05 + Math.cos(a) * 0.08, 0.06, 1.8, b); }
  const meta = { seat: [0, p.bh * 1.5 + 0.4, 0], head: 2, mouth: [0, 0, p.hl * 0.6], map: { neck: [1], head: 2, jaw: 3, tail: [4], fwings: [[5, 6, 1], [7, 8, -1]], flegs: [9, 10] } };
  if (opt.saddle) g.box(p.bw * 1.6, 0.15, p.bl * 0.9, 0x5a3a20, { y: p.bh * 0.85 }, 0);
  return { bones, meta };
}

// ---------- 海の生物 ----------
function buildFish(g, p, c0, c1, c2, opt) {
  const bones = [{ p: -1, o: [0, 0, 0] }, { p: 0, o: [0, 0, p.bl * 0.4] }, { p: 1, o: [0, -p.bh * 0.25, 0.1] }, { p: 0, o: [0, 0, -p.bl * 0.35] }, { p: 3, o: [0, 0, -p.bl * 0.3] }, { p: 0, o: [p.bw * 0.8, -p.bh * 0.3, p.bl * 0.15] }, { p: 0, o: [-p.bw * 0.8, -p.bh * 0.3, p.bl * 0.15] }];
  g.pat = 1;
  g.tube([[0, 0, -p.bl * 0.45], [0, 0.02, -p.bl * 0.1], [0, 0.05, p.bl * 0.2], [0, 0.02, p.bl * 0.42]], [[p.bw * 0.5, p.bh * 0.5], [p.bw * 0.95, p.bh * 0.95], [p.bw, p.bh], [p.bw * 0.85, p.bh * 0.85]], c0, null, 0, 14, c1, false);
  if (p.dolphin) { g.tube(arc(4, t => [0, 0.05 - t * 0.1, p.hl * (0.1 + t * 0.95)]), arc(4, t => [p.bw * (0.85 - t * 0.7), p.bh * (0.85 - t * 0.72)]), c0, null, 1, 10, c1); g.tube(arc(3, t => [0, -0.04, p.hl * (0.2 + t * 0.8)]), arc(3, t => [p.bw * (0.2 - t * 0.12), 0.05]), c1, null, 2, 6); teeth(g, 0.06, -0.05, p.hl * 0.6, p.hl * 1.0, 5, 0.04, true, 2); }
  else { g.tube(arc(4, t => [0, 0.05 - t * 0.12, p.hl * (0.0 + t * 0.6)]), arc(4, t => [p.bw * (0.85 - t * 0.45), p.bh * (0.85 - t * 0.5)]), c0, null, 1, 12, c1); g.tube(arc(3, t => [0, 0, p.hl * (0.05 + t * 0.45)]), arc(3, t => [p.bw * (0.7 - t * 0.3), p.bh * 0.22]), c1, null, 2, 8); teeth(g, p.bw * 0.55, -p.bh * 0.12, p.hl * 0.1, p.hl * 0.55, 8, p.bh * 0.12, false, 1); teeth(g, p.bw * 0.5, p.bh * 0.12, p.hl * 0.08, p.hl * 0.45, 7, p.bh * 0.1, true, 2); g.pat = 0; for (const s of [-1, 1]) for (let k = 0; k < 5; k++) g.box(0.02, p.bh * 0.5, 0.04, shade(c0, 0.6), { x: s * p.bw * 0.82, y: 0, z: -p.hl * 0.1 - k * 0.12 }, 1); g.pat = 1; }
  if (p.armorHead) { g.pat = 0; const ac = shade(c0, 0.7); g.ellipsoid(p.bw * 1.04, p.bh * 0.98, p.hl * 0.55, ac, { y: 0.06, z: p.hl * 0.12 }, 1, 12, 8, 0, shade(c1, 0.8), 0.02, 0.4); g.ellipsoid(p.bw * 0.9, p.bh * 0.35, p.hl * 0.45, ac, { y: -p.bh * 0.25, z: p.hl * 0.15 }, 2, 10, 6);
    for (const s of [-1, 1]) { g.box(0.05, p.bh * 0.25, p.hl * 0.3, 0xd8d0b8, { x: s * p.bw * 0.3, y: -p.bh * 0.05, z: p.hl * 0.45 }, 2, 0.4); g.box(0.05, p.bh * 0.22, p.hl * 0.25, 0xd8d0b8, { x: s * p.bw * 0.32, y: p.bh * 0.08, z: p.hl * 0.45 }, 1, 0.4); }
    for (let k = 0; k < 4; k++) g.ellipsoid(p.bw * 0.5, 0.04, 0.1, shade(ac, 0.8), { y: p.bh * 0.75, z: p.hl * (0.4 - k * 0.12) }, 1, 6, 3); g.pat = 1; }
  eyes(g, p.bw * 0.68, p.bh * 0.25, p.hl * (p.dolphin ? 0.15 : 0.25), Math.max(p.bw * 0.1, 0.03), 0x101010, 1);
  g.pat = 0;
  membrane(g, [[0, p.bh * 0.9, p.bl * 0.15], [0, p.bh * 2.0, -p.bl * 0.05], [0, p.bh * 0.85, -p.bl * 0.15]], shade(c0, 0.9), 0);
  g.tube([[0, 0, 0.1], [0, 0, -p.bl * 0.32]], [[p.bw * 0.5, p.bh * 0.5], [p.bw * 0.2, p.bh * 0.25]], c0, null, 3, 8);
  if (p.dolphin) membrane(g, [[0, 0, 0], [p.bw * 1.6, 0, -p.bl * 0.25], [p.bw * 0.4, 0, -p.bl * 0.08], [-p.bw * 0.4, 0, -p.bl * 0.08], [-p.bw * 1.6, 0, -p.bl * 0.25]], c0, 4);
  else membrane(g, [[0, 0, 0.05], [0, p.bh * 2.0, -p.bl * 0.22], [0, p.bh * 0.2, -p.bl * 0.06], [0, -p.bh * 1.3, -p.bl * 0.18]], c0, 4);
  for (const [b, s] of [[5, 1], [6, -1]]) membrane(g, [[0, 0, 0.15], [s * p.bw * 1.6, -p.bh * 0.3, -p.bl * 0.12], [0, 0, -p.bl * 0.06]], shade(c0, 0.9), b);
  const meta = { seat: [0, p.bh * 1.0, p.bl * 0.15], head: 1, mouth: [0, 0, p.hl * 0.6], map: { fish: true, head: 1, jaw: 2, tail: [3, 4], fins: [5, 6] } };
  if (opt.saddle) g.box(p.bw * 1.5, 0.2, 1.4, 0x5a3a20, { y: p.bh * 0.95, z: p.bl * 0.15 }, 0);
  return { bones, meta };
}
function buildMarine(g, p, c0, c1, c2, opt) { // モササウルス・プレシオサウルス
  const plesio = p.nl > 0; const tl = plesio ? p.bl * 0.7 : p.bl * 0.55, seg = tl / 3;
  const bones = [{ p: -1, o: [0, 0, 0] }, { p: 0, o: [0, p.bh * 0.1, p.bl * 0.5] }, null, null, { p: 0, o: [0, 0, -p.bl * 0.45] }, { p: 4, o: [0, 0, -seg] }, { p: 5, o: [0, 0, -seg] },
    { p: 0, o: [p.bw * 0.8, -p.bh * 0.4, p.bl * 0.3] }, { p: 0, o: [-p.bw * 0.8, -p.bh * 0.4, p.bl * 0.3] }, { p: 0, o: [p.bw * 0.8, -p.bh * 0.4, -p.bl * 0.3] }, { p: 0, o: [-p.bw * 0.8, -p.bh * 0.4, -p.bl * 0.3] }];
  let neckB = [];
  if (plesio) { bones.push({ p: 1, o: [0, p.nl * 0.25, p.nl * 0.4] }); neckB = [1, 11]; bones[2] = { p: 11, o: [0, p.nl * 0.25, p.nl * 0.45] }; } else bones[2] = { p: 1, o: [0, 0, 0.05] };
  bones[3] = { p: 2, o: [0, -p.hl * 0.12, p.hl * 0.05] };
  g.pat = 1;
  g.tube([[0, 0, -p.bl * 0.5], [0, 0.05, -p.bl * 0.15], [0, 0.08, p.bl * 0.15], [0, 0.05, p.bl * 0.52]], [[p.bw * 0.6, p.bh * 0.55], [p.bw, p.bh], [p.bw, p.bh * 0.95], [p.bw * 0.65, p.bh * 0.6]], c0, null, 0, 14, c1, false);
  if (plesio) { g.tube(arc(4, t => [0, p.nl * 0.25 * t, p.nl * 0.4 * t - 0.2 * (1 - t)]), arc(4, t => [p.bw * (0.55 - t * 0.2), p.bh * (0.55 - t * 0.2)]), c0, null, 1, 9, c1, false); g.tube(arc(4, t => [0, p.nl * 0.25 * t, p.nl * 0.45 * t]), arc(4, t => [p.bw * (0.35 - t * 0.15), p.bh * (0.35 - t * 0.15)]), c0, null, 11, 9, c1, false); }
  buildHead(g, { ...p, hw: plesio ? 0.16 : p.bw * 0.55, hh: plesio ? 0.16 : p.bh * 0.45, croc: true, iris: 0xd0c040 }, c0, c1, c2, 2, 3);
  for (let i = 0; i < 3; i++) { const r0 = p.bw * (0.6 - i * 0.17), r1 = p.bw * (0.6 - (i + 1) * 0.17) + 0.03; g.tube([[0, 0, seg * 0.1], [0, 0, -seg * 1.05]], [[r0, r0 * 1.15], [r1, r1 * 1.2]], c0, null, 4 + i, 9, c1, false); }
  g.pat = 0;
  if (p.whale) { membrane(g, [[0, 0, 0], [p.bw * 2.0, 0, -seg * 0.9], [p.bw * 0.4, 0, -seg * 0.45], [-p.bw * 0.4, 0, -seg * 0.45], [-p.bw * 2.0, 0, -seg * 0.9]], shade(c0, 0.85), 6); membrane(g, [[0, p.bh * 0.9, p.bl * 0.0], [0, p.bh * 1.5, -p.bl * 0.08], [0, p.bh * 0.85, -p.bl * 0.15]], shade(c0, 0.85), 0); }
  else if (!plesio) membrane(g, [[0, 0, 0], [0, p.bh * 1.2, -seg * 0.9], [0, 0, -seg * 0.4], [0, -p.bh * 0.8, -seg * 0.7]], shade(c0, 0.85), 6);
  for (const [b, s, f] of [[7, 1, 1], [8, -1, 1], [9, 1, 0.8], [10, -1, 0.8]]) membrane(g, [[0, 0, p.bl * 0.05], [s * p.bw * 1.9 * f, -0.1, -p.bl * 0.1], [s * p.bw * 1.6 * f, -0.12, -p.bl * 0.2], [0, 0, -p.bl * 0.08]], shade(c0, 0.85), b);
  const meta = { seat: [0, p.bh * 1.0, p.bl * 0.1], head: 2, mouth: [0, 0, p.hl], map: { marine: true, neck: neckB, head: 2, jaw: 3, tail: [4, 5, 6], fins: [7, 8, 9, 10] } };
  if (opt.saddle) g.box(p.bw * 1.5, 0.2, 1.6, 0x5a3a20, { y: p.bh * 0.95, z: p.bl * 0.1 }, 0);
  return { bones, meta };
}

// ---------- 節足 ----------
function buildSpider(g, p, c0, c1, c2) {
  const ll = p.ll; const bones = [{ p: -1, o: [0, 0.55, 0] }, { p: 0, o: [0, 0.1, -p.bl * 0.7] }, { p: 0, o: [0, -0.05, p.bl * 0.9] }];
  for (let k = 0; k < 8; k++) { const side = k < 4 ? 1 : -1, i = k % 4; bones.push({ p: 0, o: [side * p.bw * 0.7, 0.05, p.bl * (0.5 - i * 0.33)] }); }
  for (let k = 0; k < 8; k++) { const side = k < 4 ? 1 : -1; bones.push({ p: 3 + k, o: [side * ll * 0.55, ll * 0.35, 0] }); }
  if (p.centi) { // v8：巨大ムカデ（アースロプレウラ）：平たい節が長く連なり、たくさんの短い脚
    bones[0].o = [0, 0.32, 0]; g.pat = 1; const n = 13;
    for (let k = 0; k < n; k++) { const t = k / (n - 1), z = p.bl * (0.95 - t * 2.2), w = p.bw * (1.05 - Math.abs(t - 0.35) * 0.5), bi = t < 0.55 ? 0 : 1, zz = bi ? z + p.bl * 0.7 : z;
      g.ellipsoid(w, p.bh, p.bl * 0.11, k % 2 ? c0 : shade(c0, 1.12), { z: zz, y: 0.02 }, bi, 10, 6, 0, shade(c1, 0.9), 0.04, 0.25);
      g.pat = 0; g.box(w * 1.9, 0.035, p.bl * 0.05, c2, { z: zz - p.bl * 0.06, y: p.bh * 0.55 }, bi, 0.5); g.pat = 1;
      for (const sd of [-1, 1]) g.tube([[sd * w * 0.8, 0, zz], [sd * (w + 0.2), 0.05, zz + 0.03], [sd * (w + 0.32), -0.28, zz + 0.06]], [0.04, 0.03, 0.012], shade(c1, 0.8), null, bi, 4); }
    for (const sd of [-1, 1]) g.tube(arc(5, t => [sd * (0.1 + t * 0.35), 0.05 + Math.sin(t * 3) * 0.08, p.bl * (0.98 + t * 0.55)]), arc(5, t => 0.03 - t * 0.022), shade(c0, 0.7), null, 2, 4); // 触角
  } else {
  g.pat = 1; g.ellipsoid(p.bw, p.bh, p.bl, c0, {}, 0, 10, 7, 0, null, 0.08, 0.2);
  g.ellipsoid(p.ab, p.ab * 0.85, p.ab * 1.2, c1, { z: -p.ab * 0.9, y: 0.15 }, 1, 12, 8, 0, null, 0.06, 0.25);
  g.pat = 0; for (let k = 0; k < 5; k++) g.box(p.ab * 0.5 - k * 0.04, 0.03, 0.06, c2, { y: p.ab * 0.98 - k * 0.02, z: -p.ab * (0.5 + k * 0.22) }, 1, 0.5);
  for (let k = 0; k < 6; k++) g.ellipsoid(0.04, 0.04, 0.03, 0xff3020, { x: (k % 3 - 1) * 0.07, y: p.bh * 0.55 + Math.floor(k / 3) * 0.05, z: p.bl * 0.92 }, 0, 5, 3, 0.9);
  }
  for (const s of [-1, 1]) g.tube([[s * 0.07, 0, 0], [s * 0.08, -0.12, 0.08], [s * 0.05, -0.22, 0.03]], [0.05, 0.035, 0.005], 0x101010, null, 2, 5);
  g.pat = 1; for (let k = 0; k < 8; k++) { const side = k < 4 ? 1 : -1; g.tube([[0, 0, 0], [side * ll * 0.3, ll * 0.25, 0], [side * ll * 0.55, ll * 0.35, 0]], [0.07, 0.06, 0.05], c0, null, 3 + k, 6); g.tube([[0, 0, 0], [side * ll * 0.08, -ll * 0.45, 0], [side * ll * 0.12, -ll * 0.92, 0]], [0.05, 0.035, 0.015], c0, null, 11 + k, 5); }
  if (p.queen) { g.pat = 0; for (let k = 0; k < 6; k++) g.cyl(0.12, 0.01, 0.5, c2, { x: (k - 2.5) * 0.12, y: p.bh * 0.8, z: p.bl * 0.3 - k * 0.05, rx: -0.6 }, 0, 5, 0.5); }
  return { bones, meta: { seat: [0, 0.55 + p.bh, 0], head: 0, mouth: [0, 0, p.bl], map: { spider: true, legs8: [3, 11] } } };
}
function buildScorpion(g, p, c0, c1, c2, opt) {
  const bones = [{ p: -1, o: [0, 0.45, 0] }, { p: 0, o: [0, 0, p.bl * 0.8] }, { p: 0, o: [p.bw * 0.7, 0, p.bl * 0.8] }, { p: 0, o: [-p.bw * 0.7, 0, p.bl * 0.8] }];
  const ts = p.tl / 4; bones.push({ p: 0, o: [0, 0.05, -p.bl * 0.9] }, { p: 4, o: [0, ts * 0.7, -ts * 0.7] }, { p: 5, o: [0, ts, -0.1] }, { p: 6, o: [0, ts * 0.8, ts * 0.4] }, { p: 7, o: [0, 0.1, ts * 0.6] });
  for (let k = 0; k < 6; k++) { const side = k < 3 ? 1 : -1, i = k % 3; bones.push({ p: 0, o: [side * p.bw * 0.8, 0, p.bl * (0.4 - i * 0.4)] }); }
  for (let k = 0; k < 6; k++) { const side = k < 3 ? 1 : -1; bones.push({ p: 9 + k, o: [side * p.ll * 0.5, p.ll * 0.2, 0] }); }
  g.pat = 1; for (let k = 0; k < 5; k++) g.ellipsoid(p.bw * (1 - k * 0.05), p.bh, p.bl * 0.25, c0, { z: p.bl * (0.7 - k * 0.35) }, 0, 10, 6, 0, c1);
  g.ellipsoid(p.bw * 0.6, p.bh * 0.8, 0.25, c0, { z: 0.05 }, 1, 8, 5);
  g.pat = 0; for (let k = 0; k < 2; k++) g.ellipsoid(0.03, 0.03, 0.03, 0x101010, { x: (k - 0.5) * 0.1, y: p.bh * 0.7, z: 0.15 }, 1, 4, 3, 0.4); g.pat = 1;
  for (const [b, sx] of [[2, 1], [3, -1]]) { g.tube([[0, 0, 0], [sx * 0.1, 0, 0.3], [0, 0, 0.5]], [0.07, 0.06, 0.08], c0, null, b, 6); g.ellipsoid(0.15, 0.09, 0.22, c2, { z: 0.65, x: sx * 0.03 }, b, 7, 5); g.cyl(0.04, 0.005, 0.25, c2, { x: sx * 0.07, z: 0.8, rx: H }, b, 4); g.cyl(0.04, 0.005, 0.22, c2, { x: -sx * 0.03, z: 0.78, rx: H + 0.3 }, b, 4); }
  for (let k = 4; k < 8; k++) g.ellipsoid(0.14 - (k - 4) * 0.015, 0.14 - (k - 4) * 0.015, ts * 0.6, c0, {}, k, 7, 5);
  g.pat = 0; g.ellipsoid(0.1, 0.1, 0.12, 0xc0a030, {}, 8, 6, 4); g.cyl(0.04, 0.005, 0.3, 0x201810, { z: 0.05, rx: 0.6 }, 8, 4); g.pat = 1;
  for (let k = 0; k < 6; k++) { const side = k < 3 ? 1 : -1; g.tube([[0, 0, 0], [side * p.ll * 0.5, p.ll * 0.2, 0]], [0.05, 0.04], c0, null, 9 + k, 5); g.tube([[0, 0, 0], [side * p.ll * 0.05, -p.ll * 0.95, 0]], [0.04, 0.015], c0, null, 15 + k, 5); }
  const meta = { seat: [0, 0.45 + p.bh * 1.2, 0], head: 1, mouth: [0, 0, 0.4], map: { scorp: true, legs6: [9, 15] } };
  if (opt.saddle) g.box(p.bw * 1.4, 0.12, p.bl * 0.9, 0x5a3a20, { y: p.bh * 0.9 }, 0);
  return { bones, meta };
}

// ---------- 公開 ----------
// ---------- 解剖学ディテール（筋肉の盛り上がり・肋骨・関節のシワ） ----------
function anatomyBiped(g, p, c0, c1, legLen, lr, seg, BP, BR, dir, nr0, nr1) {
  const furry = p.feathers || p.plumage || p.fluffy, pp = g.pat, mc = shade(c0, 1.04), dk = shade(c0, 0.76); g.pat = 1;
  if (p.bl < 0.3) { g.pat = pp; return; }
  // 太もも：前の大腿四頭筋・後ろのハムストリング・外側の張り。膝と足首にシワ
  for (const [b, s] of [[8, 1], [11, -1]]) {
    if(g.mantle)continue;
    g.ellipsoid(lr * 1.05, legLen * 0.2, lr * 1.0, mc, { x: s * lr * 0.2, y: -legLen * 0.1, z: lr * 1.05, rx: -0.25 }, b, 9, 6, 0, c1, 0.04);
    g.ellipsoid(lr * 0.95, legLen * 0.24, lr * 0.85, shade(c0, 0.97), { x: s * lr * 0.15, y: -legLen * 0.21, z: -lr * 0.95, rx: 0.15 }, b, 9, 6, 0, c1, 0.04);
    g.ellipsoid(lr * 0.7, legLen * 0.26, lr * 1.2, mc, { x: s * lr * 0.95, y: -legLen * 0.15, z: lr * 0.1 }, b, 9, 6, 0, c1, 0.04);
    rings(g, 3, lr * 0.9, lr * 0.17, dk, { y: -legLen * 0.02 }, b + 1);
    rings(g, 3, lr * 0.52, lr * 0.11, shade(dk, 0.9), { y: 0.0 }, b + 2);
  }
  // 尾の付け根の大きな筋肉（太ももを後ろへ引く筋肉）と、尾の両脇の筋肉の筋
  if(!g.mantle)for (const s of [-1, 1]) g.ellipsoid(p.bw * 0.42, p.bh * 0.5, p.bl * 0.42, mc, { x: s * p.bw * 0.5, y: -p.bh * 0.18, z: -p.bl * 0.5 }, 0, 10, 7, 0, c1, 0.04);
  if(!g.mantle)for (let i = 0; i < 3; i++) { const r = (p.tr || 0.2) * (1 - i * 0.24); for (const s of [-1, 1]) g.ellipsoid(r * .28, r * .37, seg * .59, mc, { x: s * r * .49, y: r * .25, z: -seg * .45 }, 4 + i, 9, 6, 0, c0, .01); }
  // 肩と上腕の盛り上がり
  if (p.al) { const ar = lr * (p.armBig ? 0.55 : p.bigClaws || p.hook ? 0.5 : 0.32);
    for (const [b, s] of [[14, 1], [15, -1]]) { g.ellipsoid(p.bw * 0.27, p.bh * 0.39, p.bl * 0.173, mc, { x: s * p.bw * 0.63, y: -p.bh * 0.06, z: p.bl * 0.62, rz: s * 0.25 }, 0, 11, 8, 0, c0, 0.01); g.ellipsoid(ar * 1.5, p.al * 0.2, ar * 1.4, mc, { x: s * ar * 0.25, y: -p.al * 0.18, z: p.al * 0.07 }, b, 8, 5, 0, c1, 0.04); } }
  // 肋骨の凹凸（羽毛の種類は羽で隠れるので省略）
  if (!g.mantle&&!furry) ribs(g, BP, BR, -p.bl * 0.12, p.bl * 0.5, 6, shade(c0, 0.97), 0, p.bw * 0.019, p.bl * 0.08);
  // 首：付け根のシワと喉のひだ、首の両脇の筋肉
  if (!g.mantle && !furry && p.nl > 0.3) {
    const throat = [0, -dir[2], dir[1]];
    for (const t of [0.6, 0.7, 0.8, 0.9]) { const r = nr0 + (nr1 - nr0) * t; rings(g, 1, r * .89, 0, shade(c0,.87), { y: dir[1] * p.nl * t - Math.sin(t * Math.PI) * p.nl * 0.06, z: dir[2] * p.nl * t + Math.sin(t * Math.PI) * p.nl * 0.05, rx: p.na }, 1, [0, throat[1] * r * 0.065, throat[2] * r * 0.065]); }
    rings(g, 2, nr0 * 0.98, nr0 * 0.18, dk, { y: -p.bh * 0.06, z: -p.bl * 0.06, rx: p.na }, 1);
    for (const s of [-1, 1]) g.ellipsoid(nr0 * 0.42, nr0 * 0.5, p.nl * 0.36, mc, { x: s * nr0 * 0.58, y: dir[1] * p.nl * 0.35, z: dir[2] * p.nl * 0.35, rx: p.na - Math.PI / 2 }, 1, 8, 5, 0, c1, 0.04);
  }
  g.pat = pp;
}
function anatomyQuad(g, p, c0, c1, legLen, lr, seg, BP, BR, longNeck, nl, dir, nr0, nr1) {
  const mam = p.shape === 'mammal', pp = g.pat, mc = shade(c0, 1.04), dk = shade(c0, 0.76); g.pat = 1;
  if (p.bl < 0.5) { g.pat = pp; return; }
  // 肩甲骨・肩の筋肉、腰と太ももの付け根
  for (const s of [-1, 1]) {
    g.ellipsoid(p.bw * 0.34, p.bh * 0.48, p.bl * 0.2, mc, { x: s * p.bw * 0.66, y: p.bh * 0.02, z: p.bl * 0.58, rx: -0.25, rz: s * 0.12 }, 0, 10, 7, 0, c1, 0.04);
    g.ellipsoid(p.bw * 0.38, p.bh * 0.52, p.bl * 0.26, mc, { x: s * p.bw * 0.64, y: -p.bh * 0.08, z: -p.bl * 0.58 }, 0, 10, 7, 0, c1, 0.04);
  }
  // 脚：前脚の後ろ側（上腕三頭筋）／後脚の前側（大腿四頭筋）、ひじ・ひざのシワ
  if (!g.mantle&&!p.sprawl) for (const [b1, s, front] of [[8, 1, 1], [10, -1, 1], [12, 1, 0], [14, -1, 0]]) {
    g.ellipsoid(lr * 1.0, legLen * 0.2, lr * 0.95, mc, { x: s * lr * 0.2, y: -legLen * 0.12, z: (front ? -1 : 1) * lr * 0.85 }, b1, 8, 5, 0, c1, 0.04);
    if (!mam) rings(g, 3, lr * 0.9, lr * 0.16, dk, { y: 0.03 }, b1 + 1);
  }
  if (!mam) {
    // 尾の付け根と尾の両脇の筋肉
    if(!g.mantle)for (let i = 0; i < 3; i++) { const r = (p.tr || 0.15) * (1 - i * 0.23); for (const s of [-1, 1]) g.ellipsoid(r * 0.33, r * 0.41, seg * 0.53, mc, { x: s * r * 0.55, y: r * 0.25, z: -seg * 0.48 }, 4 + i, 8, 5, 0, c1, 0.04); }
    // 肋骨（甲羅・装甲の種類は省略）
    if (!g.mantle && !p.shell && !p.armor && !p.horns3) ribs(g, BP, BR, -p.bl * 0.05, p.bl * 0.46, 6, shade(c0, 0.97), 0, p.bw * 0.018, p.bl * 0.07);
    // 首のシワ：竜脚類は首の下側にたくさんのひだ
    if (nl > 0.2) {
      const throat = [0, -dir[2], dir[1]];
      if (longNeck) { for (let k = 0; k < 7; k++) { const t = 0.12 + k * 0.12, r = nr0 + (nr1 - nr0) * t * 0.5; rings(g, 1, r * 1.0, 0, dk, { y: dir[1] * nl * 0.5 * t - p.bh * 0.15 * (1 - t), z: dir[2] * nl * 0.5 * t - p.bl * 0.1 * (1 - t), rx: p.na }, 1, [0, throat[1] * r * 0.15, throat[2] * r * 0.15]); } }
      else if(!g.mantle)rings(g, 3, nr0 * 0.95, nr0 * 0.16, dk, { y: dir[1] * nl * 0.25 - p.bh * 0.15, z: dir[2] * nl * 0.25 - p.bl * 0.09, rx: p.na }, 1);
    }
  }
  g.pat = pp;
}
// 毛・羽毛の生え方（種類ごと）
function furStyle(p) {
  if (p.shape === 'biped' && (p.feathers || p.plumage || p.fluffy)) return 'feather';
  if (p.shape === 'mammal') return 'fur';
  if (p.shape === 'flyer') return p.bird ? 'bird' : p.bat ? 'fur' : 'fuzz';
  return null;
}
function applyCoat(g, sp, p, c2) {
  const st = furStyle(p); if (!st) return;
  const NA = p.na ?? 0.8, neckF = [0, -Math.cos(NA), -Math.sin(NA)];
  if (st === 'feather') {
    // v7：首・背中・腕・尾は「細い綿毛の下毛＋体に沿って後ろへ流れる長い羽毛」。腹側とのどは暗い色のウロコ肌のままにし、
    // ウロコ → 短い産毛 → 長い羽毛と少しずつ移り変わる。羽毛の上に羽毛を植えない（バラバラに刺さらない）
    const FB = new Set([0, 1, 4, 5, 6, 7, 8, 11, 14, 15]), hl = p.hl || 0.3, hip = p.hip || 1, vBody = g.vcount;
    const N = g.n, B = g.b, C = g.c;
    for (let v = 0; v < vBody; v++) { const b = B[v], bi = Math.floor(b * 0.5 + 0.01), k = b - bi * 2; if (k < 0.9) continue; const x = g.p[v * 3], y = g.p[v * 3 + 1], z = g.p[v * 3 + 2], ny = N[v * 3 + 1];
      const on = FB.has(bi) ? ny > -0.5 || bi === 4 || bi === 5 || bi === 6 || bi === 7 : bi === 2 ? z < hl * 0.18 && ny > -0.3 : (bi === 9 || bi === 12) ? y > -hip * 0.14 : false; if (on) B[v] = bi * 2 + 0.5; }
    const fade = (bi, x, y, z) => bi === 2 ? 0.3 * Math.min(1, Math.max(0.12, (hl * 0.18 - z) / (hl * 0.4))) : bi === 9 || bi === 12 ? 0.45 * Math.min(1, Math.max(0.08, (y + hip * 0.14) / (hip * 0.14))) : 1;
    const under = (ny) => Math.min(1, Math.max(0, (ny + 0.5) / 0.45)); // 下向きの面ほど 0（短い産毛へ）
    const LEN = { 0: 1.2, 1: 1.75, 4: 1.0, 5: 0.9, 6: 0.85, 7: 0.75, 8: 0.95, 11: 0.95, 14: 1.7, 15: 1.7, 2: 1, 9: 1, 12: 1 };
    const len = (bi, x, y, z, nx, ny) => (LEN[bi] || 0) * fade(bi, x, y, z) * (0.35 + 0.65 * under(ny));
    const back = [0, -0.22, -1], flow = (bi) => bi === 1 ? [neckF[0], neckF[1] - 0.1, neckF[2]] : bi >= 4 && bi <= 7 ? [0, -0.25, -1] : bi === 8 || bi === 11 || bi === 9 || bi === 12 ? [0, -1, -0.35] : bi === 14 || bi === 15 ? [0, -0.08, -1] : bi === 2 ? [0, -0.2, -1] : back;
    const big = p.plumage ? 1.15 : 1;
    // 下層：細くやわらかい綿毛（空気を含んでふっくら）
    furCoat(g, { seed: seedOf(sp) + 1, n: p.fluffy ? 2000 : 2600, wr: 0.15, cov: 2.6, lift: 0.22, liftR: 0.16, jit: 0.4, messy: 0.015, feather: false, hMul: 0.22 * big, root: 0.55, tip: 1.2, vary: 0.12, flow, len });
    // 上層：細長い羽毛を体に沿って後ろへ寝かせ、少しずつ重ねる（先端は丸く、透ける）
    furCoat(g, { seed: seedOf(sp), n: p.fluffy ? 1700 : 2200, wr: 0.2, cov: 2.5, lift: 0.05, liftR: 0.08, jit: 0.16, messy: 0, feather: true, hMul: 0.5 * big, puff: 0.06, accent: [c2, 0.1], tip: 1.12, root: 0.6, vary: 0.1, flow,
      len: (bi, x, y, z, nx, ny) => bi === 2 || bi === 9 || bi === 12 || ny < -0.3 ? 0 : len(bi, x, y, z, nx, ny) });
    // 羽毛の下の肌は暗く（すき間からピンクが見えない）、腹・のどのウロコは暗い保護色に
    for (let v = 0; v < vBody; v++) { const b = B[v], bi = Math.floor(b * 0.5 + 0.01), k = b - bi * 2; if (k > 0.45 && k < 0.55) { for (let q = 0; q < 3; q++) C[v * 4 + q] *= 0.5; }
      else if (k > 0.9 && (FB.has(bi) || bi === 2 || bi === 3)) { const ny = N[v * 3 + 1], t = Math.min(1, Math.max(0, (0.3 - ny) / 0.7)) * 0.82; const dk = [0.17, 0.15, 0.13]; for (let q = 0; q < 3; q++) C[v * 4 + q] = C[v * 4 + q] * (1 - t) + dk[q] * t; } }
  } else if (st === 'fur') {
    setMask(g, 0, () => 0.5);
    const shaggy = p.fur && (p.trunk || p.sloth || p.nose || p.bl > 1.4), sleek = !p.fur && !p.wool, ruff = p.wolf || p.mane || p.bushy;
    const k = shaggy ? 0.85 : sleek ? 0.36 : p.wool ? 0.5 : 0.55;
    furCoat(g, { seed: seedOf(sp), n: shaggy ? 1900 : sleek ? 1100 : 1600, wr: p.wool ? 0.4 : 0.2, cov: 2.6, lift: sleek ? 0.05 : p.wool ? 0.4 : shaggy ? 0.07 : 0.1, messy: p.wool ? 0.2 : shaggy ? 0.07 : sleek ? 0.01 : 0.04, hMul: k, root: 0.5,
      flow: (bi, x, y, z) => bi === 0 ? [0, -0.4, -1] : bi === 1 || bi === 16 ? neckF : bi === 2 || bi === 3 ? [0, -0.15, -1] : bi >= 4 && bi <= 7 ? [0, -0.1, -1] : bi >= 8 && bi <= 15 ? [0, -1, 0] : [0, -1, -0.3],
      len: (bi) => bi === 0 ? 1.0 : bi === 1 || bi === 16 ? (ruff ? 1.9 : 1.3) : bi === 2 ? 0.35 : bi === 3 ? 0.28 : bi >= 4 && bi <= 7 ? (p.bushy ? 1.5 : 1.1) : bi === 8 || bi === 10 || bi === 12 || bi === 14 ? 0.8 : bi >= 9 && bi <= 15 ? 0.45 : 0 });
  } else {
    const FB = new Set(st === 'bird' ? [0, 1, 4] : [0, 1]); setMask(g, 0, (bi) => FB.has(bi) ? 0.5 : null);
    furCoat(g, { seed: seedOf(sp), n: st === 'bird' ? 700 : 600, wr: st === 'bird' ? 0.38 : 0.16, cov: 2.4, lift: st === 'fuzz' ? 0.15 : 0.1, messy: 0.04, feather: st === 'bird', hMul: st === 'fuzz' ? 0.4 : 0.62,
      flow: (bi) => bi === 1 ? [0, -0.6, -0.8] : [0, -0.2, -1], len: (bi) => bi === 1 ? 1.3 : 1.0 });
  }
}

export function buildCreature(sp, cols, opt = {}) {
  const p = shapeFor(sp,MP[sp]); const [c0, c1, c2] = cols; const g = new Geo(); let r;
  if (p.shape === 'biped') r = buildBiped(g, p, c0, c1, c2, opt);
  else if (p.shape === 'quad' || p.shape === 'mammal' || p.shape === 'dragon') r = buildQuad(g, p, c0, c1, c2, opt);
  else if (p.shape === 'flyer') r = buildFlyer(g, p, c0, c1, c2, opt);
  else if (p.shape === 'fish') r = buildFish(g, p, c0, c1, c2, opt);
  else if (p.shape === 'marine') r = buildMarine(g, p, c0, c1, c2, opt);
  else if (p.shape === 'spider') r = buildSpider(g, p, c0, c1, c2);
  else if (p.shape === 'scorpion') r = buildScorpion(g, p, c0, c1, c2, opt);
  else { const bones = humanBones(); g.pat = 1; buildHumanoid(g, { skin: c1, body: c0, legs: c0, hands: shade(c0, 0.8), feet: shade(c0, 0.6), fur: true, face: c1 }); r = { bones, meta: { seat: [0, 1.9, 0], head: 2, mouth: [0, 0, 0.3], map: { human: true } } }; }
  g.pat = 0;
  // 部位ごとの質感（顔・足先はウロコ、背中・首は毛や羽毛）と、立体的な毛並み
  if (Geo.detail >= 0.5) applyCoat(g, sp, p, cols[2]); else { const st = furStyle(p); if (st === 'fur') setMask(g, 0, () => 0.5); }
  if(r.meta.map?.quad||r.meta.map?.biped){
    soften(g,r.bones);
    if(g.mantle)attach(g,r.bones);
    if(p.shape==='biped'||p.shape==='quad'){
      const rest=restOrigins(r.bones);g.rest=new Float32Array(28*4);
      for(let i=0;i<r.bones.length;i++){
        g.rest.set(rest.subarray(i*3,i*3+3),i*4);
        g.rest[4*i+3]=i===2||i===3?3:2;
      }
    }
  }
  if(p.species)r.meta.jawSamples=jawSamples(g);
  return { geo: g, bones: r.bones, meta: r.meta, shape: p.shape, p };
}

// ---------- 人型 ----------
export function humanBones() {
  return [
    { p: -1, o: [0, 0.95, 0] }, { p: 0, o: [0, 0.12, 0] }, { p: 1, o: [0, 0.55, 0] }, { p: 2, o: [0, -0.05, 0.05] },
    { p: 1, o: [0.203, 0.454, 0] }, { p: 4, o: [0, -0.3, 0] }, { p: 1, o: [-0.203, 0.454, 0] }, { p: 6, o: [0, -0.3, 0] },
    { p: 0, o: [0.11, -0.02, 0] }, { p: 8, o: [0, -0.45, 0] }, { p: 0, o: [-0.11, -0.02, 0] }, { p: 10, o: [0, -0.45, 0] },
    // 指（12:左手の4本指 13:左親指 14:右手の4本指 15:右親指）。指の付け根の関節が原点
    { p: 5, o: [0, -0.352, 0] }, { p: 5, o: [-0.012, -0.302, 0.03] }, { p: 7, o: [0, -0.352, 0] }, { p: 7, o: [0.012, -0.302, 0.03] },
    { p: 9, o: [0, -.395, 0] }, { p: 11, o: [0, -.395, 0] },
    { p: 2, o: [0, 0, 0] }, { p: 2, o: [0, 0, 0] },
  ];
}
// bones: 0腰 1胴 2頭 3顎 4左上腕 5左前腕 6右上腕 7右前腕 8左腿 9左脛 10右腿 11右脛
export function buildHumanoid(g, c) {
  const F = c.fur, pp = g.pat;
  // 胴
  g.tube([[0, -0.02, 0], [0, 0.18, 0.01], [0, 0.38, 0.02], [0, 0.5, 0.0]], [[0.15, 0.1], [0.16, 0.11], [0.19, 0.12], [0.14, 0.09]], c.body, null, 1, 10, null, false);
  g.tube([[0, -0.1, 0], [0, 0.04, 0]], [[0.16, 0.11], [0.15, 0.1]], c.legs, null, 0, 10, null, false);
  g.tube([[0, 0.0, 0], [0, 0.03, 0], [0, 0.06, 0]], [[0.165, 0.115], [0.17, 0.12], [0.165, 0.115]], 0x3a2a18, null, 0, 12, null, false);
  for (const sx of [-1, 1]) g.tube([[0, 0.47, -0.005], [sx * 0.1, 0.475, -0.005], [sx * 0.2, 0.455, 0]], [[0.06, 0.075], [0.065, 0.07], [0.068, 0.062]], c.body, null, 1, 9, null, false);
  g.tube([[0, 0.46, 0], [0, 0.58, 0.01]], [0.055, 0.05], c.skin, null, 1, 7, null, false);
  if (F) { g.ellipsoid(0.24, 0.32, 0.17, c.body, { y: 0.28 }, 1, 10, 7, 0, null, 0.15, 0.25); }
  // 頭
  g.pat = 0; g.ellipsoid(0.105, 0.13, 0.115, c.skin, { y: 0.13 }, 2, 12, 9);
  g.ellipsoid(0.045, 0.03, 0.03, c.skin, { y: 0.11, z: 0.11 }, 2, 6, 4);
  for (const s of [-1, 1]) { g.ellipsoid(0.017, 0.013, 0.008, 0xffffff, { x: s * 0.04, y: 0.15, z: 0.098 }, 2, 6, 4); g.ellipsoid(0.009, 0.01, 0.006, 0x2a1a10, { x: s * 0.04, y: 0.15, z: 0.104 }, 2, 5, 3); g.box(0.035, 0.008, 0.01, shade(c.hair ?? 0x2a1c10, 1), { x: s * 0.042, y: 0.175, z: 0.104 }, 2); g.ellipsoid(0.015, 0.025, 0.02, c.skin, { x: s * 0.105, y: 0.13, z: 0 }, 2, 5, 3); }
  g.box(0.04, 0.008, 0.01, 0x8a4a3a, { y: 0.075, z: 0.105 }, 2);
  if (c.helm) g.ellipsoid(0.122, 0.09, 0.13, c.helm, { y: 0.19 }, 2, 10, 6, 0, null, 0.05);
  else g.ellipsoid(0.112, 0.085, 0.122, c.hair ?? 0x2a1c10, { y: 0.19, z: -0.01 }, 2, 10, 6, 0, null, 0.1, 0.2);
  if (F) { g.ellipsoid(0.15, 0.16, 0.15, c.body, { y: 0.15, z: -0.02 }, 2, 9, 6, 0, null, 0.15, 0.2); g.ellipsoid(0.1, 0.08, 0.06, c.face, { y: 0.1, z: 0.1 }, 2, 8, 5); }
  g.pat = pp;
  // 腕
  for (const [u, l, s] of [[4, 5, 1], [6, 7, -1]]) {
    g.ellipsoid(0.07, 0.06, 0.065, c.body, { x: s * 0.01, y: 0 }, u, 7, 5);
    g.tube([[0, 0, 0], [0, -0.15, 0], [0, -0.3, 0]], [0.055, 0.05, 0.045], c.body, null, u, 7, null, false);
    g.tube([[0, 0, 0], [0, -0.14, 0.005], [0, -0.27, 0.01]], [0.045, 0.04, 0.035], c.skinArm ?? c.skin, null, l, 7, null, false);
    g.ellipsoid(0.04, 0.055, 0.03, c.hands, { y: -0.31, z: 0.01 }, l, 6, 4);
  }
  // 脚
  for (const [u, l] of [[8, 9], [10, 11]]) {
    g.tube([[0, 0.02, 0], [0, -0.22, 0.005], [0, -0.45, 0]], [0.075, 0.068, 0.058], c.legs, null, u, 8, null, false);
    g.tube([[0, 0, 0], [0, -0.2, -0.01], [0, -0.38, 0]], [0.058, 0.05, 0.045], c.legs, null, l, 8, null, false);
    g.tube([[0, -0.36, -0.03], [0, -0.42, 0.04], [0, -0.44, 0.13]], [[0.055, 0.05], [0.06, 0.045], [0.05, 0.03]], c.feet, null, l, 7);
  }
}
// ---------- プレイヤーの見た目 ----------
export const LOOK_OPT = {
  skin: [0xf6d8c0, 0xedc3a2, 0xdcab84, 0xc48f63, 0xa47048, 0x7e5236, 0x593823],
  hairCol: [0x1c130c, 0x3b2516, 0x6b4426, 0xa67638, 0xdcbc7c, 0xbab3ab, 0x8e2c1c, 0x2e3e70],
  eye: [0x4a2e18, 0x22160e, 0x3d6eaa, 0x4d7d3a, 0x8a6a36, 0x6e7078],
  hair: ['坊主', 'ショート', 'くせ毛', 'ロング', 'ポニーテール', 'おだんご', 'モヒカン', '三つ編み'],
  beard: ['なし', '無精ひげ', 'あごひげ', 'ヤギひげ'],
  paint: ['なし', '赤い戦化粧', '青い点描', '黒い隈取り'],
};
export const DEFAULT_LOOK = { sx: 'm', skin: 2, hair: 1, hc: 1, eye: 0, beard: 0, h: 1, b: 0.5, paint: 0 };
export function normLook(l) {
  const L = { ...DEFAULT_LOOK, ...(l || {}) }; const ci = (v, n) => Math.max(0, Math.min(n - 1, Math.round(+v || 0)));
  return { sx: L.sx === 'f' ? 'f' : 'm', skin: ci(L.skin, LOOK_OPT.skin.length), hair: ci(L.hair, LOOK_OPT.hair.length), hc: ci(L.hc, LOOK_OPT.hairCol.length), eye: ci(L.eye, LOOK_OPT.eye.length), beard: ci(L.beard, LOOK_OPT.beard.length), h: Math.max(0.9, Math.min(1.1, +L.h || 1)), b: Math.max(0, Math.min(1, L.b ?? 0.5)), paint: ci(L.paint, LOOK_OPT.paint.length) };
}
// なめらかな人体（骨は humanBones と同じ）。服・防具は体の上に重ねる「殻」で表現
export function buildPerson(g, look, eq = {}) {
  const L = normLook(look), F = L.sx === 'f', B = L.b, skin = LOOK_OPT.skin[L.skin], hair = LOOK_OPT.hairCol[L.hc], iris = LOOK_OPT.eye[L.eye];
  const skinD = shade(skin, 0.86), lip = F ? mixc(shade(skin, 0.82), 0xb05a5a, 0.3) : shade(skin, 0.82);
  const cloth = 0x6e5236, top = 0x7a5a3c;
  const chest = eq.chest, legs = eq.legs, hands = eq.hands, feet = eq.feet, helm = eq.head;
  const armK = (F ? 0.86 : 1) * (0.84 + B * 0.36), chK = (F ? 0.9 : 1) * (0.93 + B * 0.14), thK = (F ? 1.06 : 1) * (0.9 + B * 0.2);
  const SH = 0.011; // 殻の厚み（服の下の肌は作らない：面が重なってチラつくのを防ぐ）
  const EM = eq.m || {}, MK = { cloth: MAT.CLOTH, hide: MAT.LEATHER, fur: MAT.LEATHER, chitin: MAT.BONE, flak: MAT.METAL };
  const wear = (slot) => { g.mat = M(MK[EM[slot]] || MAT.CLOTH, 0.55); };
  const S = 16, pp = g.pat, v0 = g.vcount; g.pat = 0;
  // ---- 解剖学的な体づくりの道具 ----
  // 肌は MAT.SKIN（毛穴・皮下散乱）。服の下の肌は作らず、服は筋肉の形に沿った「殻」にする
  const SK = M(MAT.SKIN, 0.25); const bare = () => { g.mat = SK; };
  const SKIN = { c: skin, add: 0, set: bare, bare: true }, cov = (item, slot) => item ? { c: item, add: SH, set: () => wear(slot), bare: false } : SKIN;
  const mK = (F ? 0.6 : 1) * (0.72 + B * 0.56); // 筋肉量（体格スライダー）
  // 筋肉の間にできる溝・くぼみの陰影（後でまとめて頂点に焼き込む）
  const BO = (() => { const hb = humanBones(), o = []; hb.forEach(b => { const q = b.p < 0 ? [0, 0, 0] : o[b.p]; o.push([q[0] + b.o[0], q[1] + b.o[1], q[2] + b.o[2]]); }); return o; })();
  const OCC = [], TM = new Float32Array(16);
  const occ = (bone, x, y, z, r) => OCC.push({ b: bone, x: x + BO[bone][0], y: y + BO[bone][1], z: z + BO[bone][2], r });
  const mus = (d, rx, ry, rz, t, bone, seg = 12, ring = 9) => {
    if (!d) return; d.set(); g.ellipsoid(rx + d.add, ry + d.add, rz + d.add, d.c, t, bone, seg, ring);
    const R = [rx, ry, rz], k = R.indexOf(Math.max(rx, ry, rz)), sm = (rx + ry + rz - R[k]) / 2; m4Compose(TM, 0, 0, 0, t.rx || 0, t.ry || 0, t.rz || 0);
    const L = R[k] - sm, n = L > sm * 0.25 ? Math.ceil(L / sm) + 1 : 1;
    for (let i = 0; i < n; i++) { const q = n > 1 ? -L + 2 * L * i / (n - 1) : 0; occ(bone, (t.x || 0) + TM[k * 4] * q, (t.y || 0) + TM[k * 4 + 1] * q, (t.z || 0) + TM[k * 4 + 2] * q, sm * 0.95); }
  };
  const limb = (d, P, R, bone, seg = S, cap = false) => {
    if (!d) return; d.set(); g.tube(P, R.map(r => [r[0] + d.add, r[1] + d.add]), d.c, null, bone, seg, null, cap);
    for (let i = 0; i < P.length; i++) { occ(bone, P[i][0], P[i][1], P[i][2], Math.min(R[i][0], R[i][1]) * 0.95); if (i) occ(bone, (P[i][0] + P[i - 1][0]) / 2, (P[i][1] + P[i - 1][1]) / 2, (P[i][2] + P[i - 1][2]) / 2, Math.min(R[i][0], R[i][1], R[i - 1][0], R[i - 1][1]) * 0.95); }
  };
  const rowsT = (rows) => [rows.map(r => [0, r[0], r[3] || 0]), rows.map(r => [r[2], r[1]])]; // [y, 幅, 奥行き, z] → 点列と [奥行き, 幅]
  // 彫刻チューブ：d＝肌か服（服は筋肉の形に沿った殻）、bumps＝筋肉・骨の膨らみ
  const BMP = (y, a, wy, th, wt) => ({ y, a, wy, th, wt });
  const TH = (out, front, sx = 1) => Math.atan2(front, out * sx); // 外側(+)/内側(-)・前(+)/後ろ(-) から角度へ
  const FR = Math.PI / 2, BK = -Math.PI / 2;
  const part = (d, o) => { if (!d) return null; d.set(); const so = { ...o, col: d.c, add: (o.add || 0) + d.add, bk: d.bare ? 1 : (d.bk ?? 0.55), cf: o.cf || d.cf, occ }; sculpt(g, so); return so; };
  // ---- 服（v7）：肌に近い順に「下着・シャツ／ズボン」→「ベスト・防具の板」→「ベルト・ひも」と重ねる。布は筋肉の凹凸を少しだけ拾い、関節にしわ、端に厚みのある縁 ----
  const MT = (slot) => eq[slot] ? (EM[slot] === 'asc' ? 'flak' : EM[slot] || 'cloth') : null; const mC = MT('chest'), mL = MT('legs'), mH = MT('hands'), mF = MT('feet'); // アセンダントはフラックの形で黒鉄色
  const UND = { hide: 0x9a8a6c, fur: 0x6e5034, chitin: 0x3e3b35, flak: 0x5c5a4c };
  const lay = (col, mat, add, bk, wr = 0.62, cf = null) => ({ c: col, add, bk, bare: false, set: () => { g.mat = M(mat, wr); }, cf });
  const dirtLow = (yEnd, w = 0.06, k = 0.16) => (y) => 1 - k * Math.exp(-(((y - yEnd) / w) ** 2)); // 裾・袖口ほど汚れて暗い
  const LEA = 0x4a3020, METAL_C = 0x8c9094, BRASS = 0x9a7a40, THREAD = 0x2a2018;
  const matOf = (mt) => ({ cloth: MAT.CLOTH, hide: MAT.LEATHER, fur: MAT.LEATHER, chitin: MAT.BONE, flak: MAT.METAL })[mt] || MAT.CLOTH;
  const shirt = chest ? lay(mC === 'cloth' ? chest : UND[mC], mC === 'fur' ? MAT.LEATHER : MAT.CLOTH, SH, 0.3, 0.66) : null;
  const pantsCol = legs ? (mL === 'cloth' || mL === 'hide' ? legs : mL === 'fur' ? 0x6a4a2e : UND[mL]) : null;
  const pants = legs ? lay(pantsCol, mL === 'hide' || mL === 'fur' ? MAT.LEATHER : MAT.CLOTH, SH, 0.3, 0.7) : null;
  const angD = (a, b) => { let d = (a - b) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return d; };
  const bust = F ? (y, th) => [1.0, 2.14].reduce((v, a) => v + 0.03 * Math.exp(-(((y - 0.33) / 0.062) ** 2) - ((angD(th, a) / 0.42) ** 2)), 0) : null;
  const rivets = (pl, list, r = 0.0042, col = 0x6a6c6e) => { const pm = g.mat; g.mat = M(MAT.METAL, 0.85); for (const [fy, fa] of list) { const q = pl.at(fy, fa, 0.0005); g.ellipsoid(r, r, r, col, { x: q[0], y: q[1], z: q[2] }, pl.o.bone, 6, 4); } g.mat = pm; };
  const edgeRiv = (pl, n = 5) => { const L = []; for (let k = 0; k < n; k++) { const f = (k + 0.5) / n; L.push([0.1, f], [0.9, f]); } return L; };
  const furTrim = (o, y, r, col, n = 30) => { const pm = g.mat; g.mat = M(MAT.LEATHER, 0.3); n = Math.round(n * 2.2); for (let i = 0; i < n; i++) { const th = i / n * Math.PI * 2 + Math.sin(i * 7.1) * 0.06, q = surfPt(o, y + Math.sin(i * 2.3) * r * 0.45, th, r * 0.45), rr = r * (1.05 + 0.3 * Math.sin(i * 3.7)); g.ellipsoid(rr * 0.75, rr * (0.95 + 0.25 * Math.sin(i * 1.3)), rr * 0.6, shade(col, 0.82 + 0.18 * (0.5 + 0.5 * Math.sin(i * 5.3))), { x: q[0], y: q[1], z: q[2], ry: -th + Math.PI / 2, rz: Math.sin(i * 2.9) * 0.6 }, o.bone, 6, 4, 0, null, 0.15, 0.6); } g.mat = pm; };
  const mb = (list, k) => list.map(m => ({ ...m, a: m.a * (m.a > 0 ? k : 1) }));
  // --- 骨盤（0）：お尻と腰まわり（腰布／ズボン）
  const PD = pants || { c: cloth, add: SH * 1.5, set: () => { g.mat = M(MAT.CLOTH, 0.7); }, bare: false };
  const hipW = (F ? 1.08 : 1) * chK;
  const PO = part(PD, { bone: 0, y0: -0.175, y1: 0.13, na: 22, disp: legs ? folds([{ y: -0.12, wy: 0.04, amp: 0.004, lam: 0.03, th: FR, wt: 0.6, slant: 3, seed: 2 }, { y: 0.1, wy: 0.03, amp: 0.0025, lam: 0.015, seed: 5 }]) : null, rx: prof([[-0.175, 0.11], [-0.13, 0.15], [-0.05, 0.163], [0.04, 0.158], [0.13, 0.148]].map(r => [r[0], r[1] * hipW])), rz: prof([[-0.175, 0.075], [-0.13, 0.1], [-0.05, 0.11], [0.04, 0.108], [0.13, 0.104]]), cz: prof([[-0.175, -0.01], [0.13, 0]]),
    bumps: [...[-1, 1].map(sx => BMP(-0.075, 0.026 * (F ? 1.25 : 1), 0.06, TH(0.5, -1, sx), 0.5)), BMP(-0.11, -0.012, 0.05, BK, 0.12)], capBot: true });
  // --- 胴（1）：胸郭の逆三角形、厚い胸板、背中の広がり、腹筋の割れ目、背骨の溝
  const T = F ? { w: [[-0.06, 0.148], [0.0, 0.132], [0.07, 0.126], [0.16, 0.134], [0.26, 0.148], [0.34, 0.156], [0.4, 0.155], [0.44, 0.15], [0.47, 0.134], [0.5, 0.096], [0.53, 0.068]],
                  d: [[-0.06, 0.102], [0.0, 0.094], [0.07, 0.09], [0.16, 0.095], [0.26, 0.1], [0.34, 0.102], [0.4, 0.097], [0.44, 0.09], [0.47, 0.078], [0.5, 0.06], [0.53, 0.054]] }
              : { w: [[-0.06, 0.144], [0.0, 0.141], [0.07, 0.132], [0.16, 0.146], [0.26, 0.171], [0.34, 0.18], [0.4, 0.192], [0.44, 0.189], [0.47, 0.162], [0.5, 0.112], [0.53, 0.076]],
                  d: [[-0.06, 0.101], [0.0, 0.099], [0.07, 0.098], [0.16, 0.105], [0.26, 0.114], [0.34, 0.118], [0.4, 0.111], [0.44, 0.101], [0.47, 0.086], [0.5, 0.066], [0.53, 0.058]] };
  const cw = (y, v) => v * (y > 0.12 ? chK : 1 + (chK - 1) * Math.max(0, y) / 0.12), cd = (y, v) => v * (y > 0.12 ? 0.95 + B * 0.1 : 1);
  const tK = mK;
  const torsoB = [
    ...[-1, 1].flatMap(sx => [
      BMP(0.352, 0.017 * tK, 0.052, TH(0.55, 0.78, sx), 0.42), BMP(0.322, 0.007 * tK, 0.024, TH(0.55, 0.8, sx), 0.4), // 大胸筋（下の縁がくっきり）
      BMP(0.055, 0.009 * tK, 0.05, TH(1, 0.28, sx), 0.42), // 腹斜筋
      ...[0.238, 0.27, 0.302].map(y => BMP(y, 0.004 * tK, 0.012, TH(1, 0.4, sx), 0.16)), // 前鋸筋
      BMP(0.29, 0.02 * tK, 0.09, TH(1, -0.55, sx), 0.5), // 広背筋
      BMP(0.375, 0.011 * tK, 0.06, TH(0.45, -1, sx), 0.3), // 肩甲骨
      BMP(0.1, 0.008 * tK, 0.1, BK + sx * 0.26, 0.13), // 脊柱起立筋
      BMP(0.462, 0.016 * tK, 0.034, TH(1, -0.4, sx), 0.5), BMP(0.5, 0.012 * tK, 0.026, TH(0.7, -0.3, sx), 0.45), // 僧帽筋
      BMP(0.47, 0.0045, 0.017, TH(0.5, 0.8, sx), 0.4), // 鎖骨
      BMP(0.455, 0.022 * tK, 0.035, TH(1, -0.05, sx), 0.32), // 肩：三角筋へなめらかにつなぐ
      ...(F ? [] : [0.236, 0.17, 0.104, 0.036].map(y => BMP(y, 0.0055 * tK, 0.021, FR + sx * 0.2, 0.13))), // 腹直筋（割れた腹筋）
    ]),
    BMP(0.34, -0.005, 0.07, FR, 0.12), BMP(0.14, F ? -0.001 : -0.0035, 0.12, FR, 0.07), BMP(0.2, -0.008, 0.22, BK, 0.1), // 胸骨・正中線・背骨の溝
  ];
  const TD = shirt || SKIN;
  const torsoFold = folds([{ y: 0.0, wy: 0.045, amp: 0.0045, lam: 0.026, seed: 1 }, ...[0, Math.PI].map((a, k) => ({ y: 0.37, wy: 0.05, amp: 0.0045, lam: 0.022, th: a, wt: 0.45, slant: 2.5, seed: 2 + k })), { y: 0.2, wy: 0.12, amp: 0.0018, lam: 0.05, th: BK, wt: 0.8, seed: 3 }]);
  const TOs = part(TD, { bone: 1, y0: -0.06, y1: 0.535, na: 28, step: 0.012, rx: (y) => cw(y, prof(T.w)(y)), rz: (y) => cd(y, prof(T.d)(y)), cz: prof([[-0.06, 0], [0.07, 0.004], [0.26, 0.012], [0.36, 0.014], [0.45, 0.0], [0.535, 0.002]]), bumps: torsoB,
    disp: chest ? (bust ? (y, th) => torsoFold(y, th) + bust(y, th) * 0.4 : torsoFold) : null, cf: chest ? dirtLow(-0.06, 0.07, 0.12) : null });
  if (!chest && !F) { for (const sx of [-1, 1]) { g.mat = 0; g.ellipsoid(0.0075, 0.0065, 0.004, mixc(skin, 0x7a3a2a, 0.35), { x: sx * 0.09 * chK, y: 0.326, z: 0.14 * (0.95 + B * 0.1) }, 1, 8, 5); } } // 乳首
  if (!chest) { g.mat = 0; g.ellipsoid(0.007, 0.009, 0.0045, shade(skin, 0.55), { y: 0.0, z: 0.1035 }, 1, 8, 5); } // へそ
  if (F) { if (chest) shirt.set(); else g.mat = M(MAT.CLOTH, 0.6); for (const sx of [-1, 1]) g.ellipsoid(0.066 + (chest ? SH : 0), 0.062 + (chest ? SH : 0), 0.056, chest ? shirt.c : top, { x: sx * 0.064, y: 0.33, z: 0.07 * chK }, 1, 14, 10);
    if (!chest) { g.mat = M(MAT.CLOTH, 0.6); sculpt(g, { bone: 1, y0: 0.26, y1: 0.4, na: 26, rx: (y) => cw(y, prof(T.w)(y)) + SH, rz: (y) => cd(y, prof(T.d)(y)) + SH, cz: prof([[0.26, 0.012], [0.4, 0.012]]), col: top }); } }
  if (chest) { // シャツの縁（襟・裾）と脇・肩の縫い目
    const hc = shade(TD.c, 0.82); g.mat = M(mC === 'fur' ? MAT.LEATHER : MAT.CLOTH, 0.7);
    hemRing(g, { ...TOs, y: 0.497, r: 0.0055, col: hc, out: 0.001 }); hemRing(g, { ...TOs, y: -0.054, r: 0.006, col: hc, out: 0.002, fray: mC === 'cloth' ? 0.0015 : 0, sag: 0.002 });
    for (const a of [0, Math.PI]) stitches(g, TOs, [[-0.05, a], [0.2, a], [0.42, a + (a ? -0.25 : 0.25)]], THREAD);
    stitches(g, TOs, [[0.47, FR - 0.9], [0.5, FR - 0.5]], THREAD); stitches(g, TOs, [[0.47, FR + 0.9], [0.5, FR + 0.5]], THREAD);
    const outer = (mt) => {
      const C = chest, base = { ...TOs, bk: 0.25, disp: bust ? (y, th) => bust(y, th) * 1.05 : null }, wr = mt === 'flak' ? 0.75 : 0.68;
      if (mt === 'hide' || mt === 'fur') { // 革のベスト：前身ごろ2枚＋後ろ身ごろ。前はひもで編み上げ、縁にステッチ
        g.mat = M(MAT.LEATHER, wr); const vO = { ...base, add: TOs.add + 0.005 }, vc = mt === 'fur' ? 0x8a6a48 : C;
        const pl = [plate(g, { ...vO, y0: -0.03, y1: 0.45, a0: FR + 0.13, a1: FR + 1.78, t: 0.0035, col: vc, rim: 0.7, na: 12, ny: 10 }), plate(g, { ...vO, y0: -0.03, y1: 0.45, a0: FR - 1.78, a1: FR - 0.13, t: 0.0035, col: vc, rim: 0.7, na: 12, ny: 10 }), plate(g, { ...vO, y0: 0.0, y1: 0.46, a0: BK - 1.5, a1: BK + 1.5, t: 0.0035, col: shade(vc, 0.95), rim: 0.7, na: 14, ny: 10 })];
        for (const P of pl) stitches(g, P.o, [[P.o.y0 + 0.012, P.o.a0 + 0.06], [P.o.y1 - 0.012, P.o.a0 + 0.06]], 0xd8c8a0, 0.012, 0.005);
        g.mat = M(MAT.ROPE, 0.6); for (let y = 0.04; y < 0.4; y += 0.05) { const a = surfPt(vO, y, FR - 0.15, 0.004), b = surfPt(vO, y + 0.035, FR + 0.15, 0.004), c = surfPt(vO, y, FR + 0.15, 0.004), d = surfPt(vO, y + 0.035, FR - 0.15, 0.004); g.tube([a.slice(0, 3), b.slice(0, 3)], [0.0014, 0.0014], 0x3a2a1a, null, 1, 4); g.tube([c.slice(0, 3), d.slice(0, 3)], [0.0014, 0.0014], 0x3a2a1a, null, 1, 4); }
        g.mat = M(MAT.LEATHER, wr); for (const sx of [-1, 1]) { const f = surfPt(vO, 0.44, FR + sx * 0.75, 0.004), m = surfPt(vO, 0.505, sx > 0 ? 0.45 : Math.PI - 0.45, 0.006), b = surfPt(vO, 0.44, BK - sx * 0.75, 0.004); g.tube([f.slice(0, 3), m.slice(0, 3), b.slice(0, 3)], [[0.004, 0.014], [0.004, 0.016], [0.004, 0.014]], shade(vc, 0.85), null, 1, 6); } // 肩ひも
        if (mt === 'fur') { furTrim(TOs, 0.47, 0.016, C, 34); for (const P of pl.slice(0, 2)) for (let k = 0; k < 22; k++) { const q = P.at(k / 21, P.o.a0 < FR ? 0.97 : 0.03, 0.007); g.mat = M(MAT.LEATHER, 0.3); g.ellipsoid(0.014, 0.019, 0.012, shade(C, 0.8 + 0.2 * (0.5 + 0.5 * Math.sin(k * 4.1))), { x: q[0], y: q[1], z: q[2], rz: Math.sin(k * 2.7) * 0.7 }, 1, 6, 4, 0, null, 0.15, 0.6); } }
      } else if (mt === 'chitin') { // 甲殻の板：胸・腹の帯（重なり合う）・背中
        g.mat = M(MAT.BONE, wr); const cO = { ...base, add: TOs.add + 0.006 };
        plate(g, { ...cO, y0: 0.17, y1: 0.46, a0: FR - 1.25, a1: FR + 1.25, t: 0.006, lip: 0.003, col: C, rim: 0.65, dome: (fy, fa) => 0.006 * Math.exp(-(((fa - 0.5) / 0.08) ** 2)) * Math.sin(fy * Math.PI) });
        [[0.105, 0.172, 0.0], [0.045, 0.11, 0.002], [-0.03, 0.05, 0.004]].forEach(([y0, y1, dd]) => plate(g, { ...cO, add: cO.add - dd, y0, y1, a0: FR - 1.12, a1: FR + 1.12, t: 0.005, lip: 0.003, col: shade(C, 0.92), rim: 0.6 }));
        plate(g, { ...cO, y0: 0.05, y1: 0.46, a0: BK - 1.3, a1: BK + 1.3, t: 0.006, lip: 0.003, col: shade(C, 0.95), rim: 0.65, dome: (fy, fa) => 0.005 * Math.exp(-(((fa - 0.5) / 0.07) ** 2)) });
      } else if (mt === 'flak') { // 金属の胸当て・腹当て・背当て＋リベット、脇の革ベルト、首当て
        g.mat = M(MAT.METAL, 0.42); const fO = { ...base, add: TOs.add + 0.008 };
        const fp = plate(g, { ...fO, y0: 0.1, y1: 0.46, a0: FR - 1.3, a1: FR + 1.3, t: 0.005, lip: 0.003, col: C, rim: 1.25, ny: 10, na: 14 }); rivets(fp, edgeRiv(fp, 6).concat([[0.08, 0.1], [0.08, 0.9], [0.92, 0.1], [0.92, 0.9]]));
        const ap = plate(g, { ...fO, add: fO.add - 0.002, y0: -0.035, y1: 0.105, a0: FR - 1.1, a1: FR + 1.1, t: 0.005, lip: 0.003, col: shade(C, 0.95), rim: 1.2 }); rivets(ap, [[0.5, 0.08], [0.5, 0.92]]);
        const bp = plate(g, { ...fO, y0: 0.04, y1: 0.46, a0: BK - 1.35, a1: BK + 1.35, t: 0.005, lip: 0.003, col: shade(C, 0.93), rim: 1.2, ny: 10, na: 14 }); rivets(bp, edgeRiv(bp, 5));
        g.mat = M(MAT.LEATHER, 0.75); for (const a of [0, Math.PI]) for (const y of [0.16, 0.32]) { const q0 = surfPt(fO, y, a + (a ? -0.3 : 0.3), 0.004), q1 = surfPt(fO, y, a, 0.003), q2 = surfPt(fO, y, a + (a ? 0.3 : -0.3), 0.004); g.tube([q0.slice(0, 3), q1.slice(0, 3), q2.slice(0, 3)], [[0.003, 0.011], [0.003, 0.011], [0.003, 0.011]], LEA, null, 1, 6); }
        g.mat = M(MAT.METAL, 0.42); hemRing(g, { ...TOs, y: 0.485, r: 0.011, col: shade(C, 0.9), out: 0.006, n: 24 });
      }
    };
    if (mC !== 'cloth') outer(mC);
  }
  // ベルト（服や防具を着ている時）：ズボン／シャツの上に巻く。バックルと小物入れ
  if (chest && mC !== 'cloth' || legs && mL !== 'cloth') { const bO = { ...(PO || {}), bone: 0, rx: (y) => PO.rx(y), rz: (y) => PO.rz(y), cz: PO.cz, add: (chest ? SH + 0.014 : PO.add) + 0.007, bk: 0, disp: null, bumps: [] };
    g.mat = M(MAT.LEATHER, 0.75); sculpt(g, { ...bO, y0: 0.068, y1: 0.108, na: 26, col: LEA }); hemRing(g, { ...bO, y: 0.068, r: 0.0022, col: shade(LEA, 0.7) }); hemRing(g, { ...bO, y: 0.108, r: 0.0022, col: shade(LEA, 0.7) });
    const bq = surfPt(bO, 0.088, FR, 0.003); g.mat = M(MAT.METAL, 0.6); g.box(0.042, 0.034, 0.006, BRASS, { x: bq[0], y: bq[1], z: bq[2] }, 0); g.box(0.03, 0.022, 0.008, shade(BRASS, 0.6), { x: bq[0], y: bq[1], z: bq[2] + 0.001 }, 0);
    const pq = surfPt(bO, 0.07, TH(1, -0.45, 1), 0.02); g.mat = M(MAT.LEATHER, 0.7); g.ellipsoid(0.03, 0.04, 0.022, 0x5a3a22, { x: pq[0], y: pq[1] - 0.02, z: pq[2] }, 0, 10, 7); g.box(0.058, 0.012, 0.04, shade(0x5a3a22, 0.85), { x: pq[0], y: pq[1] + 0.012, z: pq[2] }, 0); }
  bare();
  // 首：胸鎖乳突筋（耳の後ろから鎖骨の内側へ斜め）・のどぼとけ
  const nk = (F ? 0.86 : 1) * (0.92 + B * 0.16);
  part(SKIN, { bone: 1, y0: 0.44, y1: 0.635, na: 20, rx: prof([[0.44, 0.074 * nk], [0.5, 0.064 * nk], [0.56, 0.057 * nk], [0.635, 0.053 * nk]]), rz: prof([[0.44, 0.066 * nk], [0.5, 0.058 * nk], [0.56, 0.054 * nk], [0.635, 0.052 * nk]]), cz: prof([[0.44, -0.004], [0.635, 0.012]]),
    bumps: [...[-1, 1].flatMap(sx => [BMP(0.575, 0.008 * nk, 0.03, TH(1, 0.2, sx), 0.4), BMP(0.505, 0.008 * nk, 0.028, TH(0.4, 0.85, sx), 0.32)]), ...(F ? [] : [BMP(0.548, 0.008, 0.014, FR, 0.22)]), BMP(0.5, -0.004, 0.04, FR, 0.16)] });
  // --- 頭（2）
  const hs = F ? 0.95 : 1; bare(); const hv0 = g.vcount;
  // 鼻梁、頬骨、顎、眼窩と唇を一続きの面として成形する
  const profile = [
    [0, 9, 61, 51],[6,27,90,22],[15,42,102,-6],[28,56,105,-22],
    [44,69,100,-35],[55,73,101,-46],[61,75,102,-51],[66,76,103,-55],
    [69,77,104,-58],[73,78,104,-63],[79,81,103,-69],[86,83,102,-77],
    [92,85,101,-84],[97,87,101,-91],[102,89,100,-97],[109,91,99,-103],
    [117,92,98,-107],[125,92,97,-111],[132,92,96,-114],[140,92,96,-116],
    [148,92,96,-118],[155,93,96,-119],[162,94,97,-120],[171,95,97,-120],
    [183,96,96,-119],[201,95,93,-115],[219,90,86,-108],[235,80,72,-98],
    [249,63,54,-83],[260,43,32,-60],[266,19,8,-36],[268,0,-14,-14]
  ];
  const N=Geo.seg(56,44), startI=g.i.length;
  for (let j=0;j<profile.length;j++) {
    const [y,w,front,back]=profile[j];
    for(let k=0;k<N;k++){
      const a=k*2*PI/N, q=Math.cos(a), r=Math.sin(a);
      const x=r*w*(F?(y<65 ? .88 : .955):y<65 ? .95 : 1), ax=Math.abs(x);
      const bell=(cx,cy,sx,sy)=>Math.exp(-(((ax-cx)/sx)**2+((y-cy)/sy)**2));
      const socket=bell(36,140,21,13), brow=bell(33,158,28,9);
      const cheek=bell(52,114,25,17), bridge=bell(0,125,11,32);
      let z=(front+back)*.5+q*(front-back)*.5;
      let tone=1;
      if(q>0){
        z+=q*(8*cheek-7*socket+7*brow+16*bridge+17*bell(0,102,12,10)+11*bell(13,98,7,7)
          +4*bell(0,114,8,16)+3*bell(9,74,15,4)+5*bell(0,62,18,4)-2*bell(0,53,19,4)
          -3*bell(32,74,6,16)+6*bell(45,43,26,30));
        tone+=.035*cheek-.24*socket-.08*bell(0,92,19,4)-.09*bell(0,54,19,4)-.08*bell(38,130,22,6);
      }
      const tint=q>0&&y>=61&&y<=74&&ax<30?mixHex(lip,0x983a34,.38):skin;
      // フェイスペイントは顔の頂点に沿わせ、目元の動きを妨げない
      let pigment=tint;
      if (q>0 && L.paint) {
        const line=y-(ax-49)*.25;
        if (L.paint===1 && ax>27 && ax<81 && Math.min(Math.abs(line-101),Math.abs(line-117))<5.5) pigment=0xa81e1e;
        if (L.paint===2 && Math.max(bell(49,109,7,7),bell(63,101,7,7),bell(75,93,7,7))>.36) pigment=0x2a5ab0;
        if (L.paint===3 && bell(40,140,33,16)>.29) pigment=0x251d19;
      }
      g._push(x*.001,y*.001,z*.001,r,0,q,g._col(shade(pigment,tone)),2,null);
      if(j) {const v=hv0+(j-1)*N+k,b=hv0+(j-1)*N+(k+1)%N; g.i.push(v,b,v+N,b,b+N,v+N);}
    }
  }
  g.smoothRange(hv0,startI);
  g.mat=0;
  g.tube([[-.027,.067,.099],[-.013,.069,.1045],[0,.068,.105],[.013,.069,.1045],[.027,.067,.099]],[.0005,.0012,.0015,.0012,.0005],shade(lip,.48),null,2,6);
  for (const sx of [-1,1]){
    const x=sx*.035;
    g.ellipsoid(.0046,.0017,.0036,shade(skin,.43),{x:.011*sx,y:.095,z:.112,rz:sx*.19},2,8,4);
    g.ellipsoid(.017,.0078,.009,0xd7c9b6,{x,y:.14,z:.084,ry:sx*.28},2,12,8);
    g.ellipsoid(.0067,.0067,.0028,mixHex(iris,0x291b12,.44),{x,y:.14,z:.092},19,12,7);
    g.ellipsoid(.0035,.0036,.0016,0x110c09,{x,y:.14,z:.094},19,10,6);
    g.ellipsoid(.0013,.0013,.0007,0xfff7e3,{x:x+.0021,y:.142,z:.0954},19,6,4,.22);
    bare();
    const line=(a,y,z)=>[x+sx*a,y,z];
    g.tube([line(-.018,.139,.091),line(-.009,.146,.094),line(0,.147,.093),line(.01,.145,.089),line(.018,.142,.081)],[.002,.0033,.003,.003,.002],skinD,null,18,8);
    g.ellipsoid(.018,.009,.007,skin,{x,y:.153,z:.0908,ry:sx*.32},18,12,7);
    g.tube([line(-.017,.139,.09),line(0,.134,.091),line(.014,.138,.085)],[.002,.003,.003],skinD,null,2,8);
    g.mat=0;
    g.tube([line(-.018,.157,.101),line(-.007,.16,.1),line(.008,.162,.094),line(.019,.16,.087),line(.028,.154,.077)],[.002,.0048,.0045,.0033,.0008],mixHex(hair,0x1b1512,.2),null,2,8);
    bare(); g.ellipsoid(.013,.03,.019,skin,{x:sx*.094*hs,y:.126,z:-.002,rz:-sx*.18},2,12,8);
    g.ellipsoid(.006,.019,.013,shade(skin,.8),{x:sx*.101*hs,y:.127,z:.004,rz:-sx*.18},2,9,6);
    g.mat=0;
  }
  // ひげ
  // v7.1：ひげは「顔の上にもう1枚かぶせる」のをやめ、顔の肌そのものを色付け（＋あごひげは少し盛り上げる）。
  // 2枚の面がほぼ重なってチラチラする（二重に見える）のを防ぐ
  if (!F && L.beard) {
    const bc = hexToRgbL(L.beard === 1 ? mixc(skin, hair, 0.55) : hair), sk = hexToRgbL(skin), C = g.c, P = g.p, N = g.n, B2 = g.b, v1 = g.vcount;
    const ss = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
    for (let v = hv0; v < v1; v++) { if (Math.floor(B2[v] * 0.5 + 0.01) !== 2) continue; const o = v * 4; if (Math.abs(C[o] - sk[0]) + Math.abs(C[o + 1] - sk[1]) + Math.abs(C[o + 2] - sk[2]) > 0.09) continue; // 肌の頂点だけ
      const x = P[v * 3], y = P[v * 3 + 1], z = P[v * 3 + 2], ax = Math.abs(x);
      let w = ss(-0.035, 0.015, z) * ss(-0.03, 0.004, y);
      if (L.beard === 3) w *= ss(0.045, 0.026, ax) * ss(0.08, 0.06, y) + ss(0.034, 0.02, ax) * ss(0.093, 0.084, y) * ss(0.07, 0.078, y); // ヤギひげ：あご先＋口ひげ
      else w *= ss(ax > 0.05 ? 0.108 : 0.094, ax > 0.05 ? 0.092 : 0.082, y) + (ax < 0.034 ? ss(0.093, 0.085, y) * ss(0.074, 0.08, y) : 0); // ほお下〜あご＋口ひげ
      const mo = Math.hypot(x / 1.5, (y - 0.068) * 1.2); w *= ss(0.016, 0.03, mo) + (y > 0.078 ? 1 : 0); w = Math.min(1, w); if (w <= 0.01) continue;
      const nz = (Math.sin(x * 311 + y * 173) * Math.sin(z * 229 - x * 97)) * 0.5 + 0.5, k = w * (L.beard === 1 ? 0.62 + nz * 0.3 : 0.88 + nz * 0.12);
      C[o] += (bc[0] - C[o]) * k; C[o + 1] += (bc[1] - C[o + 1]) * k; C[o + 2] += (bc[2] - C[o + 2]) * k;
      const lift = L.beard === 2 ? 0.009 * w * (0.7 + nz * 0.6) : L.beard === 3 ? 0.005 * w : 0.0008 * w; P[v * 3] += N[v * 3] * lift; P[v * 3 + 1] += N[v * 3 + 1] * lift; P[v * 3 + 2] += N[v * 3 + 2] * lift; }
    g.mat = 0; const hb = L.beard === 1 ? null : hair;
    if (L.beard === 2) { g.ellipsoid(0.05, 0.042, 0.038, hb, { y: 0.008, z: 0.084 }, 2, 12, 8, 0, shade(hair, 0.8), 0.18, 0.2); } // あご先の毛のふくらみ（あごと斜めに交わるだけで、重ならない）
    if (L.beard === 3) g.ellipsoid(0.022, 0.03, 0.022, hb, { y: 0.0, z: 0.09 }, 2, 10, 7, 0, shade(hair, 0.8), 0.15, 0.2);
  }
  // 髪
  if (helm) { // 帽子・兜：素材ごとに形を変え、縁の厚み・縫い目・リベット
    const hm = MT('head'), hO = { bone: 2, rx: () => 0.106 * hs, rz: () => 0.118 * hs, cz: () => -0.014, add: 0.01, bk: 0, bumps: [] };
    if (hm === 'flak') { g.mat = M(MAT.METAL, 0.42); g.ellipsoid(0.124 * hs, 0.108, 0.136 * hs, helm, { y: 0.19, z: -0.014 }, 2, 20, 12); hemRing(g, { ...hO, add: 0.018, y: 0.148, r: 0.0085, col: shade(helm, 1.1), n: 30 }); g.mat = M(MAT.METAL, 0.85); for (const a of [0.4, 1.2, 1.94, 2.74, 3.5, 5.0, 5.9]) { const q = surfPt({ ...hO, add: 0.02 }, 0.165, a); g.ellipsoid(0.004, 0.004, 0.004, 0x6a6c6e, { x: q[0], y: q[1], z: q[2] }, 2, 6, 4); } g.mat = M(MAT.LEATHER, 0.7); for (const sx of [-1, 1]) g.tube([[sx * 0.11, 0.15, 0.0], [sx * 0.085, 0.07, 0.035], [0, 0.015, 0.06]], [0.004, 0.004, 0.004], LEA, null, 2, 5); }
    else if (hm === 'chitin') { g.mat = M(MAT.BONE, 0.65); g.ellipsoid(0.122 * hs, 0.104, 0.134 * hs, helm, { y: 0.19, z: -0.014 }, 2, 20, 12); g.tube([[0, 0.3, 0.06], [0, 0.31, -0.03], [0, 0.27, -0.13]], [0.012, 0.016, 0.01], shade(helm, 0.8), null, 2, 6); hemRing(g, { ...hO, add: 0.016, y: 0.15, r: 0.007, col: shade(helm, 0.75) }); }
    else if (hm === 'fur') { g.mat = M(MAT.LEATHER, 0.5); g.ellipsoid(0.12 * hs, 0.102, 0.132 * hs, helm, { y: 0.195, z: -0.014 }, 2, 18, 12, 0, null, 0.08, 0.3); furTrim(hO, 0.152, 0.02, helm, 30); }
    else if (hm === 'gasmask' || hm === 'scuba') { const scu = hm === 'scuba'; // v12.5：ガスマスク（フードと2つの吸収缶）／スキューバマスク（ゴーグルとシュノーケル）
      if (!scu) { g.mat = M(MAT.CLOTH, 0.5); g.ellipsoid(0.116 * hs, 0.1, 0.128 * hs, helm, { y: 0.19, z: -0.016 }, 2, 16, 10); }
      g.mat = M(MAT.LEATHER, 0.6); g.ellipsoid(0.113 * hs, 0.012, 0.124 * hs, 0x202020, { y: 0.135, z: -0.01 }, 2, 16, 3);
      g.mat = M(MAT.METAL, 0.3); for (const sx of [-1, 1]) { g.cyl(0.03, 0.03, 0.022, 0x303438, { x: sx * 0.04, y: 0.135, z: 0.098, rx: Math.PI / 2 }, 2, 10); g.cyl(0.024, 0.024, 0.006, scu ? [0.5, 0.8, 0.95] : [0.35, 0.55, 0.4], { x: sx * 0.04, y: 0.135, z: 0.118, rx: Math.PI / 2 }, 2, 10, 0.3); }
      if (scu) { g.ellipsoid(0.08, 0.05, 0.028, [0.55, 0.75, 0.85], { y: 0.125, z: 0.108 }, 2, 12, 6, 0.15); g.mat = M(MAT.LEATHER, 0.3); g.tube([[0.07, 0.06, 0.07], [0.095, 0.15, 0.045], [0.09, 0.27, 0.0]], [0.012, 0.012, 0.011], 0xe0a020, null, 2, 6); }
      else { g.mat = M(MAT.LEATHER, 0.4); g.ellipsoid(0.06, 0.05, 0.05, 0x2a2e30, { y: 0.06, z: 0.1 }, 2, 10, 6); g.mat = M(MAT.METAL, 0.5); for (const sx of [-1, 1]) g.cyl(0.026, 0.026, 0.05, 0x4a5a3a, { x: sx * 0.05, y: 0.045, z: 0.115, rz: sx * 1.1, rx: 0.4 }, 2, 10); }
      g.mat = 0; }
    else if (hm === 'hide') { g.mat = M(MAT.LEATHER, 0.7); g.ellipsoid(0.118 * hs, 0.1, 0.13 * hs, helm, { y: 0.19, z: -0.014 }, 2, 18, 12); for (const sx of [-1, 1]) g.ellipsoid(0.014, 0.045, 0.034, shade(helm, 0.92), { x: sx * 0.108, y: 0.12, z: -0.01 }, 2, 10, 8); hemRing(g, { ...hO, add: 0.014, y: 0.152, r: 0.0055, col: shade(helm, 0.75) }); stitches(g, { ...hO, add: 0.0125 }, [[0.155, FR], [0.21, FR], [0.27, FR - 0.01]], 0xd8c8a0); }
    else { g.mat = M(MAT.CLOTH, 0.7); g.ellipsoid(0.114 * hs, 0.098, 0.126 * hs, helm, { y: 0.19, z: -0.016 }, 2, 18, 12, 0, null, 0.04, 0.2); hemRing(g, { ...hO, add: 0.008, y: 0.15, r: 0.0065, col: shade(helm, 0.85), fray: 0.0012 }); }
    g.mat = 0; }
  else if (L.hair > 0) {
    const cap = (j) => {
      const v0=g.vcount, i0=g.i.length, n=Geo.seg(52,36);
      for(let k=0;k<=14;k++) for(let i=0;i<n;i++){
        const a=i*2*PI/n, f=Math.cos(a), side=Math.sin(a), t=k/14;
        const edge=.082+.116*Math.pow(Math.max(0,f),.48)+.014*Math.abs(side)+.004*Math.sin(a*7)+.002*Math.sin(a*19);
        const theta=Math.acos((edge-.162)/.117)*t;
        const ridge=(.003+.032*j)*Math.sin(a*16+theta*3.9)+.003*Math.sin(a*9+theta);
        const rad=Math.sin(theta)*(1+ridge*7);
        const x=.104*hs*rad*side-.014*(1-t),z=.123*rad*f-.012;
        const y=.162+.117*Math.cos(theta)+.012*(1-t)+ridge*t*(1-t);
        g._push(x,y,z,side,1-t,f,g._col(shade(hair,.95+ridge*29)),2,null);
        if(k){const v=v0+(k-1)*n+i,b=v0+(k-1)*n+(i+1)%n;g.i.push(v,v+n,b,b,v+n,b+n);}
      }
      g.smoothRange(v0,i0);
      for(let i=-16;i<=16;i++){
        const a=i/17, v=Math.sqrt(1-a*a), x=a*.094*hs;
        const d=.012*Math.sin(i*5.2), sweep=.024*(1-a*a);
        g.tube([[x-.024,.259-.056*a*a,.021],[x-sweep,.24-.042*a*a+d*.3,.072*v],[x,.209-.022*a*a+d*.5,.094*v],[x+sweep,.197-.017*a*a+d,.097*v-.005*a]],
          [.003,.005,.003,.00035],shade(hair,1+.19*Math.sin(i*5)),null,2,5);
      }
    };
    if(L.hair!==6) for(const s of [-1,1]) for(let i=0;i<6;i++){
      const x=s*hs*(.088+i*.0014), z=.053-i*.006;
      g.tube([[x,.192,z],[x,.159,z-.01],[x,.119+Math.sin(i)*.006,z-.012]],[.007,.006,.0007],shade(hair,.95+i*.035),null,2,6);
    }
    switch (L.hair) {
      case 1: cap(0.05); break;
      case 2: cap(0.14); g.ellipsoid(0.085, 0.034, 0.05, hair, { x: 0.02, y: 0.232, z: 0.06, rz: -0.25, rx: 0.3 }, 2, 14, 8, 0, null, 0.2); break;
      case 3: cap(0.06); g.tube([[0, 0.2, -0.06], [0, 0.08, -0.1], [0, -0.04, -0.1], [0, -0.13, -0.085]], [[0.105, 0.06], [0.11, 0.05], [0.1, 0.04], [0.085, 0.025]], hair, null, 2, 16, null, true); for (const sx of [-1, 1]) g.tube([[sx * 0.09, 0.18, 0.02], [sx * 0.1, 0.08, 0.0], [sx * 0.095, -0.02, -0.02]], [[0.022, 0.03], [0.022, 0.03], [0.015, 0.02]], hair, null, 2, 10); break;
      case 4: cap(0.04); g.tube([[0, 0.2, -0.11], [0, 0.14, -0.15], [0, 0.04, -0.16], [0, -0.06, -0.14]], [0.03, 0.034, 0.026, 0.012], hair, null, 2, 12); g.ellipsoid(0.02, 0.014, 0.02, 0x7a2a2a, { y: 0.2, z: -0.118 }, 2, 10, 6); break;
      case 5: cap(0.04); g.ellipsoid(0.052, 0.046, 0.052, hair, { y: 0.25, z: -0.085 }, 2, 14, 10, 0, null, 0.08); break;
      case 6: for (let k = 0; k < 7; k++) { const a = -0.9 + k * 0.32; g.ellipsoid(0.016, 0.045, 0.03, hair, { y: 0.15 + Math.cos(a) * 0.118, z: -0.01 + Math.sin(a) * 0.12, rx: a }, 2, 8, 6); } g.ellipsoid(0.104 * hs, 0.086, 0.116 * hs, mixc(skin, hair, 0.25), { y: 0.18, z: -0.016 }, 2, 16, 10); break;
      case 7: cap(0.05); for (const sx of [-1, 1]) { g.tube([[sx * 0.085, 0.14, -0.04], [sx * 0.1, 0.05, -0.03], [sx * 0.095, -0.05, 0.0], [sx * 0.09, -0.13, 0.02]], [0.026, 0.024, 0.02, 0.014], hair, null, 2, 10, null, true, 0); g.ellipsoid(0.014, 0.012, 0.014, 0x7a2a2a, { x: sx * 0.09, y: -0.12, z: 0.018 }, 2, 8, 5); } break;
    }
  }
  // --- 腕（4,5 / 6,7）：丸い肩（三角筋）、力こぶ、馬蹄形の上腕三頭筋、肘の骨、前腕の筋肉、細くなる手首
  const aK = (F ? .9 : 1) * (.94 + B * .24); // v7：腕を太くがっしりと
  for (const [u, l, sx] of [[4, 5, 1], [6, 7, -1]]) {
    const ak = (rows) => prof(rows.map(r => [r[0], r[1] * aK]));
    const outA = sx > 0 ? 0 : Math.PI, inA = sx > 0 ? Math.PI : 0;
    const UAo = part(shirt || SKIN, { bone: u, y0: 0.047, y1: -0.315, na: 22, capTop: true, disp: shirt ? folds([{ y: -0.275, wy: 0.035, amp: 0.0042, lam: 0.018, seed: 4 + sx }, { y: -0.29, wy: 0.03, amp: 0.0035, lam: 0.014, th: FR, wt: 0.7, seed: 5 }, { y: -0.012, wy: 0.04, amp: 0.0035, lam: 0.02, th: inA, wt: 0.6, slant: 1.5, seed: 6 }]) : null,
      rx: ak([[-0.315, 0.038], [-0.27, 0.041], [-0.22, 0.046], [-0.16, 0.05], [-0.11, 0.053], [-0.07, 0.06], [-0.03, 0.068], [0.0, 0.068], [0.022, 0.057], [0.038, 0.035], [0.047, 0.008]]),
      rz: ak([[-0.315, 0.039], [-0.27, 0.043], [-0.22, 0.048], [-0.16, 0.052], [-0.11, 0.055], [-0.07, 0.061], [-0.03, 0.07], [0.0, 0.07], [0.022, 0.059], [0.038, 0.037], [0.047, 0.008]]),
      cx: prof([[-0.315, 0], [-0.1, sx * 0.004], [0.0, sx * 0.008], [0.047, sx * 0.004]]), cz: prof([[-0.315, -0.002], [-0.15, 0.003], [0.047, 0]]),
      cav: 0.02, bumps: mb([BMP(-0.055, 0.012, 0.04, TH(0.4, 1, sx), 0.45), BMP(-0.055, 0.012, 0.04, TH(0.4, -1, sx), 0.45), BMP(-0.105, -0.0045, 0.018, TH(1, 0, sx), 1.1), // 三角筋の前後と、腕との境目のくびれ
        BMP(-0.178, 0.02, 0.055, FR, 0.5), BMP(-0.125, 0.016, 0.062, TH(0.7, -0.8, sx), 0.45), BMP(-0.15, 0.015, 0.068, TH(-0.5, -0.8, sx), 0.4), // 力こぶ・上腕三頭筋
        BMP(-0.225, 0.009, 0.045, TH(1, 0.2, sx), 0.45), BMP(-0.16, 0.008, 0.05, TH(-1, 0.6, sx), 0.4), BMP(-0.18, -0.003, 0.08, TH(1, -0.1, sx), 0.18)], mK) });
    // 前腕（手袋をしていれば手首側は手袋）
    const FA = { rx: ak([[-0.292, 0.021], [-0.26, 0.023], [-0.22, 0.027], [-0.16, 0.034], [-0.1, 0.042], [-0.04, 0.047], [0.01, 0.043], [0.032, 0.032]]), rz: ak([[-0.292, 0.027], [-0.26, 0.029], [-0.22, 0.032], [-0.16, 0.039], [-0.1, 0.046], [-0.04, 0.051], [0.01, 0.045], [0.032, 0.034]]),
      cz: prof([[-0.292, 0.01], [-0.1, 0.008], [0.032, -0.004]]),
      cav: 0.02, bumps: mb([BMP(-0.05, 0.015, 0.05, TH(0.6, 0.8, sx), 0.5), BMP(-0.06, 0.01, 0.05, TH(1, 0.3, sx), 0.45), BMP(-0.07, 0.011, 0.06, TH(-1, -0.2, sx), 0.6), BMP(-0.08, 0.01, 0.06, TH(0.6, -0.6, sx), 0.45), BMP(0.0, 0.009, 0.018, BK, 0.32),
        BMP(-0.15, 0.002, 0.1, BK, 0.2), BMP(-0.255, 0.005, 0.012, TH(0.2, -1, sx), 0.35), BMP(-0.262, 0.003, 0.012, TH(1, 0.6, sx), 0.4)], mK) };
    if (shirt) stitches(g, UAo, [[0.02, inA], [-0.3, inA]], THREAD);
    // 肩当て（防具）：革の肩当て／毛皮のケープ／重なる甲殻／リベット留めの金属
    if (chest && mC !== 'cloth') { const pO = { ...UAo, bk: 0.2, disp: null }, C = chest;
      if (mC === 'hide' || mC === 'fur') { g.mat = M(MAT.LEATHER, 0.68); const pl = plate(g, { ...pO, add: UAo.add + 0.005, y0: 0.03, y1: -0.075, a0: outA - 1.7, a1: outA + 1.7, t: 0.0035, col: mC === 'fur' ? 0x8a6a48 : C, rim: 0.7, na: 12, ny: 6 }); stitches(g, pl.o, [[-0.065, outA - 1.5], [-0.065, outA + 1.5]], 0xd8c8a0, 0.012, 0.005); if (mC === 'fur') furTrim({ ...UAo, add: UAo.add + 0.004 }, -0.072, 0.012, C, 16); }
      else if (mC === 'chitin') { g.mat = M(MAT.BONE, 0.68); [[0.03, -0.03, 0.009], [-0.015, -0.07, 0.006], [-0.055, -0.11, 0.003]].forEach(([y0, y1, ad]) => plate(g, { ...pO, add: UAo.add + ad, y0, y1, a0: outA - 1.75, a1: outA + 1.75, t: 0.005, lip: 0.003, col: shade(C, 1 - ad * 6), rim: 0.65, na: 12, ny: 5 })); }
      else if (mC === 'flak') { g.mat = M(MAT.METAL, 0.42); const pd = plate(g, { ...pO, add: UAo.add + 0.008, y0: 0.035, y1: -0.1, a0: outA - 1.85, a1: outA + 1.85, t: 0.005, lip: 0.003, col: C, rim: 1.25, na: 14, ny: 7, dome: (fy, fa) => 0.012 * Math.sin(Math.min(1, fy * 1.6) * Math.PI * 0.5) * Math.sin(fa * Math.PI) }); rivets(pd, [[0.25, 0.2], [0.25, 0.8], [0.8, 0.5]]); } }
    // 前腕：シャツの袖（手袋がなければ袖をまくって折り返し）→ 素肌 → 手袋
    const sleeveEnd = hands ? -0.06 : -0.125;
    if (shirt) { const so = part(shirt, { ...FA, bone: l, y0: 0.032, y1: sleeveEnd, na: 18, capTop: true, disp: folds([{ y: 0.004, wy: 0.035, amp: 0.0045, lam: 0.018, seed: 7 + sx }]), cf: dirtLow(sleeveEnd, 0.04, 0.18) });
      if (!hands) { g.mat = M(mC === 'fur' ? MAT.LEATHER : MAT.CLOTH, 0.7); hemRing(g, { ...so, y: sleeveEnd + 0.004, r: 0.0085, col: shade(shirt.c, 0.86), out: 0.004 }); hemRing(g, { ...so, y: sleeveEnd + 0.017, r: 0.007, col: shade(shirt.c, 0.92), out: 0.003 }); } }
    if (!hands) part(SKIN, { ...FA, bone: l, y0: shirt ? sleeveEnd + 0.03 : 0.032, y1: -0.292, na: 18, capTop: !shirt });
    else { if (!shirt) part(SKIN, { ...FA, bone: l, y0: 0.032, y1: -0.09, na: 18, capTop: true });
      const GL = lay(hands, mH === 'flak' || mH === 'chitin' ? MAT.LEATHER : matOf(mH), SH * 1.7, 0.35, 0.72), go = part(GL, { ...FA, bone: l, y0: -0.065, y1: -0.292, na: 18, disp: folds([{ y: -0.27, wy: 0.02, amp: 0.003, lam: 0.012, seed: 3 }]) });
      g.mat = M(MAT.LEATHER, 0.72); if (mH === 'fur') furTrim(go, -0.068, 0.011, hands, 16); else hemRing(g, { ...go, y: -0.067, r: 0.0065, col: shade(hands, 0.8), out: 0.003 });
      if (mH === 'chitin' || mH === 'flak') { g.mat = M(mH === 'flak' ? MAT.METAL : MAT.BONE, mH === 'flak' ? 0.42 : 0.72); const br = plate(g, { ...go, bk: 0.2, disp: null, add: go.add + 0.004, y0: -0.085, y1: -0.25, a0: outA - 1.6, a1: outA + 1.6, t: 0.004, lip: 0.0025, col: mH === 'flak' ? METAL_C : hands, rim: mH === 'flak' ? 1.25 : 0.7, na: 10, ny: 6 }); if (mH === 'flak') rivets(br, [[0.15, 0.2], [0.15, 0.8], [0.85, 0.2], [0.85, 0.8]], 0.0035); }
      else { g.mat = M(MAT.ROPE, 0.6); for (let k = 0; k < 4; k++) { const a = surfPt(go, -0.12 - k * 0.035, inA - 0.35, 0.002), b = surfPt(go, -0.137 - k * 0.035, inA + 0.35, 0.002); g.tube([a.slice(0, 3), b.slice(0, 3)], [0.0012, 0.0012], 0x3a2a1a, null, l, 3); } } }
    if (!hands) bare(); buildHand(g, hands || skin, l, sx, !!hands, F);
  }
  // --- 脚（8,9 / 10,11）：太もも（外側広筋・内側広筋の涙型・大腿直筋・ハムストリング・内転筋）、膝の皿、ふくらはぎの二つの膨らみ、アキレス腱とくるぶし
  const lK = (F ? 1.04 : 1) * (0.96 + B * 0.26); // v7：脚もがっしり
  for (const [u, l, sx] of [[8, 9, 1], [10, 11, -1]]) {
    const lk = (rows) => prof(rows.map(r => [r[0], r[1] * lK]));
    const outA = sx > 0 ? 0 : Math.PI, inA = sx > 0 ? Math.PI : 0;
    const THo = part(pants || SKIN, { bone: u, y0: 0.055, y1: -0.455, na: 22, disp: legs ? folds([{ y: 0.0, wy: 0.05, amp: 0.0035, lam: 0.03, th: inA, wt: 0.6, slant: 2.5, seed: 7 }, { y: -0.41, wy: 0.04, amp: 0.0045, lam: 0.02, th: BK, wt: 0.9, seed: 8 }, { y: -0.4, wy: 0.035, amp: 0.0025, lam: 0.022, seed: 9 }]) : null,
      rx: lk([[-0.455, 0.052], [-0.42, 0.056], [-0.36, 0.067], [-0.28, 0.078], [-0.18, 0.089], [-0.08, 0.096], [0.0, 0.094], [0.055, 0.087]]),
      rz: lk([[-0.455, 0.052], [-0.42, 0.055], [-0.36, 0.067], [-0.28, 0.08], [-0.18, 0.091], [-0.08, 0.098], [0.0, 0.096], [0.055, 0.09]]), cav: 0.018,
      cz: prof([[-0.455, 0.004], [-0.3, 0.012], [-0.15, 0.012], [0.055, 0]]),
      bumps: mb([BMP(-0.22, 0.015, 0.1, TH(1, 0.2, sx), 0.55), BMP(-0.355, 0.017, 0.045, TH(-0.55, 0.85, sx), 0.45), BMP(-0.18, 0.011, 0.12, FR, 0.4), BMP(-0.2, 0.012, 0.1, BK, 0.55), BMP(-0.27, -0.003, 0.07, BK, 0.1),
        BMP(-0.09, 0.01, 0.07, TH(-1, -0.1, sx), 0.5), BMP(-0.25, -0.003, 0.14, TH(1, -0.15, sx), 0.12), BMP(-0.29, -0.0025, 0.12, TH(-0.3, 0.9, sx), 0.12)], mK) });
    if (!legs) { g.mat = M(MAT.CLOTH, 0.7); sculpt(g, { bone: u, y0: 0.06, y1: -0.15, na: 22, col: cloth, rx: lk([[-0.15, 0.093], [-0.08, 0.1], [0.0, 0.098], [0.06, 0.092]]), rz: lk([[-0.15, 0.095], [-0.08, 0.102], [0.0, 0.1], [0.06, 0.096]]), cz: prof([[-0.15, 0.012], [0.06, 0]]), add: SH * 2 + 0.008 * mK }); bare(); } // 腰布
    const SH_ = { cav: 0.018, rx: lk([[-0.392, 0.028], [-0.34, 0.027], [-0.28, 0.033], [-0.2, 0.045], [-0.12, 0.053], [-0.06, 0.055], [0.0, 0.054], [0.045, 0.05]]), rz: lk([[-0.392, 0.032], [-0.34, 0.029], [-0.28, 0.034], [-0.2, 0.047], [-0.12, 0.056], [-0.05, 0.057], [0.0, 0.056], [0.045, 0.052]]),
      cz: prof([[-0.392, 0.0], [-0.25, -0.006], [-0.1, -0.008], [0.045, 0.004]]),
      bumps: mb([BMP(0.0, 0.011, 0.024, FR, 0.36), BMP(-0.05, 0.004, 0.02, FR, 0.2), ...[-1, 1].map(s2 => BMP(0.008, 0.004, 0.03, TH(s2, 0.15), 0.4)), BMP(-0.11, 0.018, 0.055, TH(-0.7, -0.75, sx), 0.5), BMP(-0.09, 0.015, 0.05, TH(0.7, -0.75, sx), 0.45), BMP(-0.2, 0.006, 0.06, BK, 0.7),
        BMP(-0.15, 0.002, 0.12, TH(-0.15, 0.9, sx), 0.12), BMP(-0.12, 0.004, 0.08, TH(0.55, 0.75, sx), 0.3), BMP(-0.33, 0.004, 0.045, BK, 0.25), ...[-1, 1].map(s2 => BMP(-0.34, -0.003, 0.03, BK + s2 * 0.65, 0.25)), BMP(-0.365, 0.007, 0.014, TH(-1, 0.05, sx), 0.35), BMP(-0.38, 0.007, 0.014, TH(1, -0.15, sx), 0.35)], mK) };
    if (legs) stitches(g, THo, [[0.05, outA], [-0.44, outA]], THREAD);
    // すね：ズボン（ブーツがなければ足首で裾）→ ブーツ
    const pEnd = feet ? -0.2 : -0.365;
    if (legs) { const po = part(pants, { ...SH_, bone: l, y0: 0.045, y1: pEnd, na: 20, disp: folds([{ y: 0.02, wy: 0.035, amp: 0.004, lam: 0.02, th: BK, wt: 0.9, seed: 11 }, { y: pEnd + 0.04, wy: 0.04, amp: 0.005, lam: 0.018, seed: 12 }]), cf: dirtLow(pEnd, 0.08, 0.22) });
      stitches(g, po, [[0.04, outA], [pEnd + 0.01, outA]], THREAD);
      if (!feet) { g.mat = M(mL === 'hide' || mL === 'fur' ? MAT.LEATHER : MAT.CLOTH, 0.75); hemRing(g, { ...po, y: pEnd + 0.004, r: 0.006, col: shade(pants.c, 0.8), out: 0.003, fray: mL === 'cloth' ? 0.0015 : 0, sag: 0.002 }); part(SKIN, { ...SH_, bone: l, y0: pEnd + 0.02, y1: -0.392, na: 20 }); }
      // ひざ当て・すね当て・ももの板
      const kO = { ...po, bk: 0.2, disp: null }, kA = TH(0.35, 1, sx);
      if (mL === 'hide') { g.mat = M(MAT.LEATHER, 0.8); const kp = plate(g, { ...kO, add: po.add + 0.002, y0: 0.055, y1: -0.045, a0: kA - 0.85, a1: kA + 0.85, t: 0.0025, lip: 0.001, col: shade(legs, 0.78), rim: 0.75, na: 8, ny: 5 }); stitches(g, kp.o, [[0.05, kA - 0.8], [-0.04, kA - 0.8], [-0.04, kA + 0.8], [0.05, kA + 0.8]], 0xd8c8a0, 0.011, 0.005); }
      else if (mL === 'fur') { g.mat = M(MAT.LEATHER, 0.4); plate(g, { ...THo, bk: 0.2, disp: null, add: THo.add + 0.006, y0: 0.02, y1: -0.38, a0: TH(1, 0.6, sx) - 1.2, a1: TH(1, 0.6, sx) + 1.2, t: 0.008, lip: 0.004, col: legs, rim: 0.85, na: 12, ny: 10, dome: (fy, fa) => 0.004 * Math.sin(fy * 23 + fa * 9) }); furTrim(po, pEnd + 0.01, 0.012, legs, 18); }
      else if (mL === 'chitin' || mL === 'flak') { const fl = mL === 'flak', C = legs; g.mat = M(fl ? MAT.METAL : MAT.BONE, fl ? 0.42 : 0.72);
        const tp = plate(g, { ...THo, bk: 0.2, disp: null, add: THo.add + 0.006, y0: -0.06, y1: -0.33, a0: TH(0.6, 1, sx) - 1.05, a1: TH(0.6, 1, sx) + 1.05, t: 0.005, lip: 0.003, col: C, rim: fl ? 1.25 : 0.65, na: 10, ny: 8 });
        const kp = plate(g, { ...kO, add: po.add + 0.008, y0: 0.06, y1: -0.045, a0: FR - 1.0, a1: FR + 1.0, t: 0.005, lip: 0.003, col: shade(C, 1.05), rim: fl ? 1.3 : 0.65, na: 10, ny: 6, dome: (fy, fa) => 0.012 * Math.sin(fy * Math.PI) * Math.sin(fa * Math.PI) });
        const sp = plate(g, { ...kO, add: po.add + 0.006, y0: -0.06, y1: pEnd + (feet ? 0.0 : 0.03), a0: FR - 1.15, a1: FR + 1.15, t: 0.005, lip: 0.003, col: shade(C, 0.95), rim: fl ? 1.25 : 0.65, na: 10, ny: 6 });
        if (fl) { rivets(tp, [[0.12, 0.15], [0.12, 0.85], [0.88, 0.15], [0.88, 0.85]]); rivets(kp, [[0.5, 0.12], [0.5, 0.88]]); g.mat = M(MAT.LEATHER, 0.75); for (const y of [-0.12, -0.25]) hemRing(g, { ...THo, add: THo.add + 0.004, y, r: 0.004, col: LEA, n: 22 }); } } }
    else if (!feet) part(SKIN, { ...SH_, bone: l, y0: 0.045, y1: -0.392, na: 20 });
    else part(SKIN, { ...SH_, bone: l, y0: 0.045, y1: -0.19, na: 20 });
    if (feet) { // ブーツ：折り返した履き口・靴ひも・厚い靴底
      const BT = lay(feet, mF === 'flak' || mF === 'chitin' ? MAT.LEATHER : matOf(mF), SH * 1.8 + 0.005, 0.3, 0.75), bo = part(BT, { ...SH_, bone: l, y0: -0.17, y1: -0.392, na: 20, disp: folds([{ y: -0.36, wy: 0.025, amp: 0.003, lam: 0.012, th: FR, wt: 0.8, seed: 13 }]), cf: dirtLow(-0.392, 0.07, 0.25) });
      g.mat = M(MAT.LEATHER, 0.75); if (mF === 'fur') furTrim(bo, -0.174, 0.013, feet, 20); else { hemRing(g, { ...bo, y: -0.174, r: 0.009, col: shade(feet, 0.85), out: 0.005 }); hemRing(g, { ...bo, y: -0.19, r: 0.0055, col: shade(feet, 0.75), out: 0.003 }); }
      if (mF === 'flak' || mF === 'chitin') { g.mat = M(mF === 'flak' ? MAT.METAL : MAT.BONE, mF === 'flak' ? 0.42 : 0.72); plate(g, { ...bo, bk: 0.2, disp: null, add: bo.add + 0.004, y0: -0.2, y1: -0.37, a0: FR - 0.9, a1: FR + 0.9, t: 0.004, lip: 0.002, col: mF === 'flak' ? METAL_C : feet, rim: mF === 'flak' ? 1.25 : 0.7, na: 8, ny: 6 }); }
      else { g.mat = M(MAT.ROPE, 0.6); for (let k = 0; k < 5; k++) { const y = -0.215 - k * 0.032, a = surfPt(bo, y, FR - 0.32, 0.002), b = surfPt(bo, y - 0.02, FR + 0.32, 0.002), c = surfPt(bo, y, FR + 0.32, 0.002), d = surfPt(bo, y - 0.02, FR - 0.32, 0.002); g.tube([a.slice(0, 3), b.slice(0, 3)], [0.0013, 0.0013], 0x2a2018, null, l, 3); g.tube([c.slice(0, 3), d.slice(0, 3)], [0.0013, 0.0013], 0x2a2018, null, l, 3); } } }
    // 足
    const fc = feet || skin, footStart=g.vcount;
    if (feet) wear('feet'); else bare();
    g.ellipsoid(0.036 + (feet ? 0.008 : 0), 0.032, 0.043, fc, { y: -0.41, z: -0.012 }, l, 10, 8);
    g.tube([[0, -0.4, -0.02], [0, -0.425, 0.04], [0, -0.438, 0.11], [0, -0.442, 0.155]], [[0.034, 0.03], [0.042, 0.026], [0.044, 0.02], [0.036, 0.014]], fc, null, l, 12, null, true);
    if (feet) { g.mat = M(MAT.LEATHER, 0.8); g.tube([[0, -0.446, -0.03], [0, -0.452, 0.06], [0, -0.452, 0.16]], [[0.038, 0.006], [0.046, 0.006], [0.037, 0.006]], shade(feet, 0.55), null, l, 10, null, true); }
    else for (let j=0;j<5;j++) g.ellipsoid(.010-j*.0006,.012-j*.0007,.026-j*.002,fc,{x:(j-2)*.016*(l===9?1:-1),y:-.444,z:.159-j*.004},l,7,5);
    g.ellipsoid(feet ? .045 : .035,.049,.046,fc,{y:-.386},l,10,7);
    for(let j=footStart;j<g.vcount;j++){g.p[j*3+1]+=.395;g.b[j]+=2*((l===9?16:17)-l);}
    bare();
  }
  g.mat = 0;
  bakeCreases(g, v0, OCC, BO);
  soften(g,humanBones(),true);
  g.pat = pp;
}
// 筋肉どうしの境目・くぼみに落ちる影を頂点色に焼き込む（球の遮蔽を近似した簡易アンビエントオクルージョン）
// 同じ部位（胴／左腕／右腕／左脚／右脚）の中だけで計算し、手足を動かしても不自然な影が残らないようにする
const GRP = [0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 1, 1, 2, 2, 3, 4, 0, 0];
function bakeCreases(g, v0, OCC, BO) {
  const P = g.p, N = g.n, C = g.c, B = g.b;
  for (let v = v0; v < g.vcount; v++) {
    const bi = Math.floor(B[v] * 0.5 + 0.01), gr = GRP[bi] ?? 0, o = BO[bi] || [0, 0, 0];
    const px = P[v * 3] + o[0], py = P[v * 3 + 1] + o[1], pz = P[v * 3 + 2] + o[2], nx = N[v * 3], ny = N[v * 3 + 1], nz = N[v * 3 + 2];
    let a = 0;
    for (const s of OCC) {
      if (GRP[s.b] !== gr && !(s.b === 0 && gr >= 3)) continue;
      const dx = s.x - px, dy = s.y - py, dz = s.z - pz, d2 = dx * dx + dy * dy + dz * dz, r2 = s.r * s.r; if (d2 < r2 * 0.97 || d2 > r2 * 16) continue;
      const d = Math.sqrt(d2), c = (dx * nx + dy * ny + dz * nz) / d; if (c <= 0.05) continue;
      a += c * r2 / d2;
    }
    const k = 1 - 0.5 * Math.min(1, a * 0.9) ** 0.85;
    C[v * 4] *= k; C[v * 4 + 1] *= k; C[v * 4 + 2] *= k * 0.97;
  }
}
// 手：手のひら（厚み）・手の甲の骨と腱・指の関節のしわ・爪。指は少し内側に丸まり、小指ほど深く曲がる
// sx=+1 は左手（+x 側）。手のひらは体の内側（-sx）を向き、親指は前（+z）
const FINGERS = [[0.025, 0.068, 0.0096, 0.3], [0.0085, 0.075, 0.0099, 0.4], [-0.008, 0.071, 0.0092, 0.5], [-0.0235, 0.057, 0.0081, 0.6]]; // [z, 長さ, 太さ, 関節ごとの曲がり]
function buildHand(g, col, l, sx, glove, F) {
  const fb = l === 5 ? 12 : 14, tb = fb + 1, k = F ? 0.92 : 1, nail = mixc(col, 0xf0c8b8, glove ? 0 : 0.45), crease = shade(col, 0.82);
  const pm = g.mat; if (glove) g.mat = M(MAT.LEATHER, 0.6);
  // 手のひら（厚みあり）と手の甲
  g.ellipsoid(0.019 * k, 0.047 * k, 0.04 * k, col, { x: -sx * 0.004, y: -0.312, z: 0.002 }, l, 12, 9);
  g.ellipsoid(0.011, 0.034 * k, 0.03 * k, shade(col, 0.97), { x: -sx * 0.014, y: -0.318, z: -0.006 }, l, 10, 7); // 手のひら側の膨らみ（小指球）
  g.ellipsoid(0.012, 0.024, 0.016, shade(col, 0.97), { x: -sx * 0.012, y: -0.306, z: 0.026 }, l, 8, 6); // 母指球
  // 手の甲の腱と指の付け根の骨（ナックル）
  for (const [z] of FINGERS) { g.tube([[sx * 0.012, -0.286, z * 0.55], [sx * 0.015, -0.322, z * 0.85], [sx * 0.011, -0.348, z]], [0.0035, 0.0035, 0.003], shade(col, 1.04), null, l, 5); g.ellipsoid(0.0085 * k, 0.0075, 0.0082 * k, shade(col, 1.03), { x: sx * 0.008, y: -0.351, z }, l, 7, 5); }
  // 4本の指（それぞれ関節で曲げる。骨 fb の原点＝付け根の関節）
  for (const [z, len, r, cv] of FINGERS) {
    const L = len * k, seg = [0.46, 0.3, 0.24], pts = [[0, 0, z]]; let a = 0, x = 0, y = 0;
    for (let i = 0; i < 3; i++) { a += cv * (i === 0 ? 0.6 : 1); x += -sx * Math.sin(a) * L * seg[i]; y += -Math.cos(a) * L * seg[i]; pts.push([x, y, z + (i + 1) * z * 0.04]); }
    g.tube(pts, [r * k, r * 0.92 * k, r * 0.84 * k, r * 0.7 * k], col, null, fb, 8, null, true);
    // 関節のしわ（手の甲側）と指先の腹
    for (let i = 1; i < 3; i++) g.ellipsoid(r * 0.9 * k, 0.0022, r * 0.75 * k, crease, { x: pts[i][0] + sx * r * 0.45, y: pts[i][1], z: pts[i][2] }, fb, 6, 3);
    // 爪
    const tp = pts[3], pv = pts[2], dx = tp[0] - pv[0], dy = tp[1] - pv[1], dl = Math.hypot(dx, dy) || 1;
    g.ellipsoid(r * 0.62 * k, 0.0016, r * 0.75 * k, nail, { x: tp[0] - dx / dl * r * 0.9 + sx * r * 0.62 * Math.cos(a), y: tp[1] - dy / dl * r * 0.9 + r * 0.62 * Math.sin(a), z: tp[2], rz: sx * a }, fb, 7, 3);
  }
  // 親指（骨 tb）
  { const pts = [[0, 0, 0], [-sx * 0.008, -0.022, 0.014], [-sx * 0.017, -0.04, 0.022], [-sx * 0.026, -0.054, 0.024]];
    g.tube(pts, [0.0125 * k, 0.0108 * k, 0.0098 * k, 0.0082 * k], col, null, tb, 8, null, true);
    g.ellipsoid(0.0055, 0.0016, 0.0065, nail, { x: -sx * 0.021 + sx * 0.007, y: -0.05, z: 0.03, rz: sx * 0.6, rx: -0.3 }, tb, 7, 3);
    g.ellipsoid(0.009, 0.0022, 0.008, crease, { x: -sx * 0.012 + sx * 0.008, y: -0.031, z: 0.024 }, tb, 6, 3); }
  g.mat = pm;
}
export function buildPlayer(equip, look) { const g = new Geo(); buildPerson(g, look, equip || {}); return g; }
