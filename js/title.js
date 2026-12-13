// v8：タイトル画面のリアルタイム3D背景
// ・霧のジャングルと古代の神殿（オベリスクの台座）。遠くの空には巨大な光の柱（オベリスク）
// ・木々が風に揺れ、木漏れ日の光の筋が差し込み、光の粒やホコリが舞う
// ・翼竜の群れが空を横切り、森の奥を大型恐竜がゆっくり歩く
// ・カメラは遺跡とオベリスクを見上げながら、ゆっくり横移動・ズームし続ける
// ・ワールドを選ぶと、神殿の祭壇の上に自分のキャラクター（いまの装備）が立つ
// 描画はゲーム本編と同じレンダラー・モデル・シェーダーを使う
import { G } from './state.js';
import { Renderer } from './engine/gl.js';
import { Geo, withDetail } from './engine/geom.js';
import { m4Compose, clamp, lerp, hexToRgb, mulberry32 } from './engine/math.js';
import { buildNode, buildDecor, buildLandmark, buildMisc, Rig, buildPlayer, humanBones, normLook } from './models.js';
import { Creatures, creatureModel, humanAnim } from './creatures.js';
import { SPECIES } from './data/species.js';
import { ITEMS } from './data/items.js';

// ---- 地形（なだらかな起伏＋神殿の小高い丘＋奥の尾根） ----
const hsh = (x, z) => { const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453; return s - Math.floor(s); };
const vn = (x, z) => { const xi = Math.floor(x), zi = Math.floor(z), xf = x - xi, zf = z - zi, u = xf * xf * (3 - 2 * xf), v = zf * zf * (3 - 2 * zf);
  const a = hsh(xi, zi), b = hsh(xi + 1, zi), c = hsh(xi, zi + 1), d = hsh(xi + 1, zi + 1); return lerp(lerp(a, b, u), lerp(c, d, u), v) * 2 - 1; };
const fbm = (x, z) => vn(x, z) * 0.55 + vn(x * 2.1 + 7, z * 2.1 - 3) * 0.28 + vn(x * 4.3 - 11, z * 4.3 + 5) * 0.17;
const sm = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
function H(x, z) {
  const r = Math.hypot(x, z * 1.15);
  let h = fbm(x * 0.012, z * 0.012) * 6 + fbm(x * 0.045, z * 0.045) * 0.9;
  h += 3.2 * Math.exp(-((r / 34) ** 2)); // 神殿の小高い丘
  h += Math.max(0, -z - 70) * 0.32 * (0.7 + 0.3 * fbm(x * 0.02, 3)) + Math.max(0, Math.abs(x) - 120) * 0.25; // 奥と左右の尾根（霧の中のシルエット）
  h -= sm(10, 40, z) * 1.6 * sm(60, 10, Math.abs(x)); // 手前はゆるい谷
  const flat = sm(15, 10, Math.hypot(x, z)); // 神殿の足元は平ら
  return lerp(h, H0, flat);
}
const H0 = (() => { let h = fbm(0, 0) * 6 + fbm(0, 0) * 0.9 + 3.2; return h; })();

const HUMAN_PAT = [0, 0, 0, [0, 0, 0]];
const norm = (v) => { const l = Math.hypot(...v); return v.map(a => a / l); };

export class TitleScene {
  constructor(canvas) {
    this.cv = canvas; this.touch = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
    this.R = new Renderer(canvas, { pixelRatio: Math.min(window.devicePixelRatio || 1, this.touch ? 1.4 : 1.75), maxPixels: this.touch ? 1200000 : 3700000, terrTex: this.touch ? 256 : 512, aa: !this.touch, shadow: this.touch ? 1024 : 2048, refr: !this.touch, folTex: this.touch ? 256 : 512 }); // v12.8：影・水の屈折も本編と同じに
    this.R.skinDetail = !this.touch || !G.settings?.lite;
    this.t = 0; this.last = performance.now(); this.focus = 0; this.focusTo = 0; this.char = null; this.mat = new Float32Array(16); this.meshes = [];
    this.prevWorld = G.world; if (!G.world) G.world = { groundH: H, terrainH: H, biomeAt: () => 3 }; // 恐竜のアニメが足元の高さを見るため（本編が始まると置き換わる）
    this.build(); this.running = true; requestAnimationFrame((t) => this.loop(t));
  }
  mesh(g) { const m = this.R.mesh(g); this.meshes.push(m); return m; }
  build() {
    const R = this.R, rng = mulberry32(7);
    // 地形：本編と同じ地面のシェーダー（森のバイオーム）
    const N = 120, S = 300, step = S / N, x0 = -S / 2; const W = N + 1, hm = new Float32Array(W * W);
    for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) hm[j * W + i] = H(x0 + i * step, x0 + j * step);
    const g = new Geo();
    for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) {
      const x = x0 + i * step, z = x0 + j * step, h = hm[j * W + i];
      const hl = hm[j * W + Math.max(i - 1, 0)], hr = hm[j * W + Math.min(i + 1, N)], hd = hm[Math.max(j - 1, 0) * W + i], hu = hm[Math.min(j + 1, N) * W + i];
      let nx = hl - hr, ny = 2 * step, nz = hd - hu; const l = Math.hypot(nx, ny, nz); nx /= l; ny /= l; nz /= l;
      const v = fbm(x * 0.05, z * 0.05), d = fbm(x * 0.11 + 4, z * 0.11 - 2); let c = [0.19 + v * 0.03, 0.29 + v * 0.05, 0.13];
      if (d > 0.25) c = [lerp(c[0], 0.32, 0.6), lerp(c[1], 0.26, 0.6), lerp(c[2], 0.17, 0.6)]; // 土の地面
      if (ny < 0.8) { const t = clamp((0.8 - ny) * 4, 0, 1); c = [lerp(c[0], 0.42, t), lerp(c[1], 0.4, t), lerp(c[2], 0.36, t)]; } // 斜面は岩
      const rr = Math.hypot(x, z); if (rr < 16) { const t = sm(16, 9, rr) * 0.5; c = [lerp(c[0], 0.4, t), lerp(c[1], 0.38, t), lerp(c[2], 0.33, t)]; } // 神殿まわりの踏み固められた石畳の土
      { const px = Math.abs(x - Math.sin(z * 0.04) * 4), t = sm(3.2, 1.2, px) * sm(-2, 8, z) * 0.75; c = [lerp(c[0], 0.36, t), lerp(c[1], 0.3, t), lerp(c[2], 0.2, t)]; } // 神殿へ続く獣道
      { const m = fbm(x * 0.03 - 9, z * 0.03 + 4); if (m > 0.2) { const t = clamp((m - 0.2) * 3, 0, 0.7); c = [lerp(c[0], 0.1, t), lerp(c[1], 0.2, t), lerp(c[2], 0.08, t)]; } } // 濃い苔
      g.p.push(x, h, z); g.n.push(nx, ny, nz); g.c.push(c[0], c[1], c[2], 0.3); g.b.push(0);
    }
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const a = j * W + i; g.i.push(a, a + W, a + 1, a + 1, a + W, a + W + 1); }
    this.ground = this.mesh(g); R.setHeightmap(hm, W, W, x0, x0, S); this.Hm = hm;
    // 神殿（オベリスクの台座）と、まわりの遺跡
    const lm = (type, x, z, ry, seed) => { const b = buildLandmark(type, seed); return { m: this.mesh(b.g), x, y: H(x, z) - 0.2, z, ry }; };
    this.temple = lm('temple', 0, 0, 0, 7); this.temple.y = H0 - 0.2;
    this.ruins = [this.temple, lm('circle', -27, 8, 0.4, 20), lm('arch', 21, -9, 0.3, 33), lm('arch', -12, -30, 1.4, 41)];
    // キャラクターが立つ台座（神殿の正面の段の上・古代文字の光る輪）
    { const pg = new Geo(); pg.cyl(1.25, 1.45, 0.9, [0.5, 0.5, 0.47], { y: 0.45 }, 0, 18); pg.cyl(1.32, 1.32, 0.12, [0.42, 0.42, 0.4], { y: 0.86 }, 0, 18); pg.cyl(1.55, 1.6, 0.18, [0.4, 0.4, 0.38], { y: 0.09 }, 0, 18);
      for (let k = 0; k < 12; k++) { const a = k / 12 * Math.PI * 2; pg.box(0.18, 0.05, 0.05, [0.3, 0.85, 1.0], { x: Math.cos(a) * 1.3, y: 0.6, z: Math.sin(a) * 1.3, ry: -a }, 0, 0.9); }
      this.ped = this.mesh(pg); this.P = { x: 0, y: H0 - 0.2 + 1.4, z: 5.5 }; this.P.top = this.P.y + 0.92; }
    // 台座を囲む光の輪
    { const gg = new Geo(); gg.cyl(1.5, 1.5, 0.04, [0.3, 0.9, 1.0], {}, 0, 32, 1, false); this.ring = this.mesh(gg); const g2 = new Geo(); g2.cyl(0.9, 0.2, 6, [0.4, 0.95, 1.0], { y: 3 }, 0, 16, 1, false); this.ringBeam = this.mesh(g2); }
    // オベリスク（巨大な光の柱）：青は神殿の奥、赤と緑は左右の遠く
    this.obel = [[0x40a0ff, 40, -240, 1.0], [0xff4040, -200, -200, 0.8], [0x40ff90, 230, -150, 0.8]].map(([col, x, z, s]) => ({ col, x, z, s, y: H(x, z), m: this.mesh(buildMisc('obelisk', col)), beam: this.mesh(buildMisc('beam', col)) }));
    // 木（風で揺れる）と下草
    const inst = (geo, list, wind, grass) => { const I = R.inst(geo, list.length); I.count = list.length; list.forEach((o, k) => m4Compose(I.data.subarray(k * 16, k * 16 + 16), o.x, o.y, o.z, 0, o.ry, 0, o.s)); I.dirty = true; I.wind = wind; I.grass = grass; return I; };
    const clear = (x, z) => Math.hypot(x, z) < 16 || (z > 4 && z < 48 && Math.abs(x) < 11 + Math.max(0, z - 16) * 0.25) || (z < -18 && z > -150 && Math.abs(x - 10 - (-z - 18) * 0.06) < 9 + (-z) * 0.06); // 神殿・カメラの通り道・オベリスクへの見通し
    this.waterL = -2.6; const dry = (x, z) => H(x, z) > this.waterL + 0.35; // v12.8：神殿の前と奥の低い所に池（水の中には木を置かない）
    const pts = (n, rMin, rMax, ok = () => true) => { const out = []; for (let k = 0; k < n * 6 && out.length < n; k++) { const a = rng() * Math.PI * 2, d = rMin + Math.sqrt(rng()) * (rMax - rMin), x = Math.sin(a) * d, z = Math.cos(a) * d; if (clear(x, z) || !ok(x, z) || !dry(x, z)) continue; out.push({ x, z, y: H(x, z) - 0.1, ry: rng() * 6.28, s: 0.85 + rng() * 0.5 }); } return out; };
    this.trees = [];
    Geo.folCards = !!R.folOn;
    { // v12.8：近くの木は枝・葉の細かい形、遠くは軽い形
      const k = this.touch ? 0.65 : 1, N = (n) => Math.round(n * k), nearD = this.touch ? 1.4 : 1.8, two = (type, list, v = 0) => { const near = list.filter(o => Math.hypot(o.x, o.z) < 70), far = list.filter(o => Math.hypot(o.x, o.z) >= 70);
        if (near.length) this.trees.push(inst(withDetail(nearD, () => buildNode(type, v)), near, 1)); if (far.length) this.trees.push(inst(withDetail(1, () => buildNode(type, v)), far, 1)); };
      const rw = pts(N(34), 26, 160), oak = pts(N(46), 15, 130), sw = pts(N(28), 16, 120), pa = pts(N(36), 14, 100, (x, z) => z > -50);
      two('redwood', rw.filter((_, i) => i % 2), 0); two('redwood', rw.filter((_, i) => !(i % 2)), 1); two('oak', oak.filter((_, i) => i % 3 === 0), 0); two('oak', oak.filter((_, i) => i % 3 === 1), 1); two('oak', oak.filter((_, i) => i % 3 === 2), 2);
      two('swamptree', sw, 0); two('palm', pa.filter((_, i) => i % 2), 0); two('palm', pa.filter((_, i) => !(i % 2)), 1); }
    withDetail(this.touch ? 0.8 : 1, () => {
      const k = this.touch ? 0.65 : 1, N = (n) => Math.round(n * k);
      this.trees.push(inst(buildNode('bush'), pts(N(90), 12, 100), 0.6));
      // 手前の大きな葉で画面のふちを縁取る（映画のような奥行き）
      const front = []; for (const [x, z, s0] of [[-17, 30, 3.4], [-21, 22, 2.8], [-13, 38, 3.0], [17, 31, 3.2], [22, 23, 2.6], [12, 40, 2.8], [-26, 14, 3.0], [27, 12, 2.6], [-9, 46, 2.4], [8, 48, 2.6]]) if (dry(x, z)) front.push({ x, z, y: H(x, z) - 0.1, ry: rng() * 6.28, s: s0 });
      this.trees.push(inst(buildDecor('fern'), front, 1, false)); this.trees.push(inst(buildNode('palm'), front.filter((_, i) => i % 3 === 0).map(o => ({ ...o, x: o.x * 1.25, s: 1.1 })), 1));
      const dn = (t, n, a, b, s = 1) => { const L = pts(n, a, b); L.forEach(o => o.s *= s); this.trees.push(inst(buildDecor(t), L, 1, true)); };
      dn('fern', N(360), 9, 70, 2.0); dn('grassTall', N(300), 9, 70, 1.4); dn('mossrock', 40, 12, 80, 2.4); dn('log', 12, 16, 70, 1.4); dn('deadleaves', 80, 9, 50, 1.5); dn('mushroom', 40, 10, 50, 1.5); dn('flowerY', 50, 10, 60, 1.3); dn('shrub', N(70), 12, 80, 1.6); dn('sapling', N(40), 12, 70, 1.6);
    });
    // 木漏れ日の光の筋
    { const gg = new Geo(); gg.cyl(0.55, 0.22, 1, [1.0, 0.92, 0.7], { y: 0 }, 0, 10, 1, false); this.shaft = this.mesh(gg); }
    this.shafts = Array.from({ length: this.touch ? 9 : 16 }, (_, k) => { const x = -34 + k / 15 * 68 + (rng() - 0.5) * 6, z = -6 - rng() * 30 + Math.abs(x) * 0.2; return { x, z, y: H(x, z) - 0.3, w: 1.2 + rng() * 3.2, L: 40 + rng() * 30, ph: rng() * 6 }; });
    // 空中のホコリ・光の粒
    this.dust = Array.from({ length: this.touch ? 110 : 200 }, () => ({ x: (rng() - 0.5) * 36, y: H0 + rng() * 10, z: -8 + rng() * 30, ph: rng() * 6.28, sp: 0.2 + rng() * 0.5, s: 0.05 + rng() * 0.08, r: 1, g: 0.93, b: 0.75, a: 0.35 }));
    // 生き物：翼竜の群れ・森の奥を歩く大型恐竜
    this.fake = { scaleOf: (c) => c.sc || 1, stomp: () => { }, targetPos: () => null, flightAnim: Creatures.prototype.flightAnim, flapEvent: () => { }, flightBurst: () => { }, windTrail: () => { } }; // v9：飛行のアニメーションも使う（音や砂煙はなし）
    const mk = (sp, x, y, z, ry, o = {}) => { const S0 = SPECIES[sp]; const m = creatureModel(R, sp, S0.col, false, this.touch ? 0.8 : 1.1); this.meshes.push(m.mesh); return { sp, x, y, z, ry, sc: o.sc || S0.sc || 1, spdNow: o.spd || 0, flying: !!o.fly, m, rig: new Rig(m.bones), anim: { ph: Math.random() * 6, bob: 0, graze: 0, sleep: 0, st: [] }, mat: new Float32Array(16), ...o }; };
    const pc = SPECIES.ptera ? 'ptera' : null; this.flock = [];
    if (pc) for (let k = 0; k < 6; k++) this.flock.push(mk(pc, 0, 0, 0, 0, { fly: true, spd: 14, off: [((k % 2) * 2 - 1) * (2 + k * 3.2), -k * 1.2, -k * 4.5] }));
    this.flockT = 0;
    const big = SPECIES.bronto ? 'bronto' : SPECIES.diplo ? 'diplo' : null; this.giant = big ? mk(big, -170, 0, -98, Math.PI / 2, { spd: 2.2 }) : null;
    const rex = SPECIES.rex ? mk('rex', 70, 0, -82, -0.9, { spd: 0 }) : null; this.rex = rex; this.rexT = 14;
  }
  // 自分のキャラクター（保存データの見た目と装備）を祭壇に立たせる
  setCharacter(ch) {
    if (this.char) { this.R.disposeMesh(this.char.mesh); this.char = null; }
    if (!ch) return; const eq = {}, mm = {};
    for (const [s, st] of Object.entries(ch.eq || {})) if (st && st.id && ITEMS[st.id] && (st.d == null || st.d > 0)) { eq[s] = ITEMS[st.id].col; mm[s] = st.id.split('_')[0]; }
    if (Object.keys(mm).length) eq.m = mm;
    const look = normLook(ch.look || {}); const g = withDetail(this.touch ? 1.2 : 1.6, () => buildPlayer(eq, look));
    this.char = { mesh: this.R.mesh(g), rig: new Rig(humanBones()), sc: look.h || 1 };
  }
  setFocus(on) { this.focusTo = on ? 1 : 0; }
  stop() {
    this.running = false; const R = this.R;
    for (const m of this.meshes) try { R.disposeMesh(m); } catch { }
    if (this.char) try { R.disposeMesh(this.char.mesh); } catch { }
    for (const I of this.trees || []) try { R.gl.deleteVertexArray(I.vao); R.gl.deleteBuffer(I.ibuf); } catch { }
    for (const tex of [R.hideTex,R.tA,R.tN,R.folTex,R.scTex,R.hTex,R.shTex]) if(tex) R.gl.deleteTexture(tex);
    if(R.shFbo) R.gl.deleteFramebuffer(R.shFbo);
    if (G.world && G.world.terrainH === H) G.world = this.prevWorld || null;
  }
  animCreature(c, dt) {
    Creatures.prototype.animate.call(this.fake, c, c.m, dt, this.t);
    const A = c.anim; m4Compose(c.mat, c.x, c.y + (A.y || 0), c.z, -(A.pitch || 0), c.ry, A.roll || 0, c.sc); c.rig.compute();
  }
  loop(now) {
    if (!this.running) return; requestAnimationFrame((t) => this.loop(t));
    if (document.hidden || document.querySelector('#title.dawn:not(.tpOpen)')) { this.last = now; return; }
    let dt = Math.min(0.05, (now - this.last) / 1000); this.last = now; this.t += dt; const T = this.t;
    this.focus += (this.focusTo - this.focus) * Math.min(1, dt * 1.6); const f = sm(0, 1, this.focus);
    const R = this.R; R.resize();
    // カメラ：遺跡とオベリスクを見上げる角度で、ゆっくり横移動・ズーム
    // 画面の中で主役（神殿／キャラクター）を置く横位置（-1：左端〜1：右端）。左のメニュー・右のパネルを避ける
    const a = 0.1 + 0.34 * Math.sin(T * 0.045) + 0.1 * Math.sin(T * 0.017), rad = 25 + 4 * Math.sin(T * 0.031);
    const ix = Math.sin(a) * rad, iz = Math.cos(a) * rad, iy = H(ix, iz) + 1.5 + 1.0 * Math.sin(T * 0.05 + 1);
    const P = this.P, ty = P.top, fa = 0.16 + Math.sin(T * 0.12) * 0.07, fd = 8.4 + Math.sin(T * 0.09) * 0.3, fx = P.x + Math.sin(fa) * fd, fz = P.z + Math.cos(fa) * fd, fy = ty + 0.55; // 少し下から見上げる（凛々しく）
    const ex = lerp(ix, fx, f), ey = lerp(iy, fy, f), ez = lerp(iz, fz, f);
    const sx0 = lerp(0, P.x, f), sy0 = lerp(H0 + 7 + 1.5 * Math.sin(T * 0.03), ty + 1.05, f), sz0 = lerp(-6, P.z, f); // 主役の位置
    const fov = lerp(1.0, 0.62, f), asp = R.aspect || 1.8, place = lerp(this.frameIdle ?? 0.3, this.frameFocus ?? -0.3, f);
    { const fx2 = sx0 - ex, fz2 = sz0 - ez, l = Math.hypot(fx2, fz2) || 1, rx2 = -fz2 / l, rz2 = fx2 / l, k = l * place * Math.tan(fov / 2) * asp;
      const lift = lerp(6 + 2 * Math.sin(T * 0.04), 0, f); // 待機中は見上げる（オベリスクの光の柱が入るように）
      R.setCamera(ex, ey, ez, sx0 - rx2 * k, sy0 + lift, sz0 - rz2 * k, fov, 0.2, 1400); }
    // 光と霧（朝もやのジャングル、神殿の奥から差す逆光）
    const sd = norm([0.7, 0.44, -0.56]); /* v12.8：斜め後ろからの朝の光（神殿の右側に日が当たり、影が手前へ長く伸びる） */ const lights = [{ x: P.x, y: ty + 1, z: P.z, r: 9, c: [0.25 * (0.6 + f), 0.85 * (0.6 + f), 1.0 * (0.6 + f)], d: 0 }];
    for (const o of this.obel) lights.push({ x: o.x, y: o.y + 6, z: o.z, r: 40, c: hexToRgb(o.col).map(v => v * 0.6), d: 1e5 });
    const env = { sunDir: sd, sunVis: sd, sunCol: [1.75, 1.45, 1.05], sunDiscCol: [2.0, 1.7, 1.25], sky: [0.5, 0.6, 0.66], gnd: [0.16, 0.17, 0.12], fogCol: [0.52, 0.6, 0.6], fogNear: 16, fogFar: 300,
      skyTop: [0.2, 0.33, 0.45], skyHor: [0.62, 0.68, 0.66], night: 0, moonDir: [0, 1, 0], time: T, lights, indoor: 0, cloud: 0.55, cloudCol: [0.8, 0.82, 0.8], expo: 1.06, wet: 0.2, wind: 0.75 + Math.sin(T * 0.3) * 0.25, grassR: 80, wave: 0.25, mist: 0.62 };
    // v12.8：影（神殿のまわり）：木・遺跡・恐竜・キャラクターの影が地面に落ちる
    if (R.shSize && R.beginShadow(P.x * 0.5, H0, P.z - 6, sd, this.touch ? 55 : 70)) { R.drawTerrain(this.ground); for (const I of this.trees) if (!I.grass) R.drawInst(I, { wind: I.wind });
      for (const l of this.ruins) { m4Compose(this.mat, l.x, l.y, l.z, 0, l.ry, 0); R.draw(l.m, this.mat); } m4Compose(this.mat, this.P.x, this.P.y, this.P.z, 0, 0, 0); R.draw(this.ped, this.mat);
      if (this.rex) R.drawSkinned(this.rex.m.mesh, this.rex.mat, this.rex.rig.mats, {}); if (this.char && f > 0.02 && this.charBones) R.drawSkinned(this.char.mesh, this.charMat, this.charBones, {}); R.endShadow(); }
    R.begin(env);
    R.drawTerrain(this.ground);
    for (const I of this.trees) R.drawInst(I, { wind: I.wind, grass: I.grass });
    for (const l of this.ruins) { m4Compose(this.mat, l.x, l.y, l.z, 0, l.ry, 0); R.draw(l.m, this.mat); }
    for (const o of this.obel) { m4Compose(this.mat, o.x, o.y + 40 + Math.sin(T * 0.5 + o.x) * 1.5, o.z, 0, T * 0.04, 0, o.s); R.draw(o.m, this.mat, { emit: hexToRgb(o.col).map(v => v * 0.05) }); }
    m4Compose(this.mat, this.P.x, this.P.y, this.P.z, 0, 0, 0); R.draw(this.ped, this.mat);
    // 生き物
    this.flockT += dt; const cyc = 46, fu = (this.flockT % cyc) / cyc, lap = Math.floor(this.flockT / cyc);
    const fz0 = -70 - (lap % 3) * 25, fy0 = H0 + 46 + (lap % 2) * 10, dir = lap % 2 ? -1 : 1;
    for (const c of this.flock) { c.x = dir * lerp(-260, 260, fu) + c.off[0]; c.z = fz0 + c.off[2] + Math.sin(fu * 6 + c.off[0]) * 3; c.y = fy0 + c.off[1] + Math.sin(T * 0.9 + c.off[0]) * 1.5; c.ry = dir > 0 ? Math.PI / 2 : -Math.PI / 2; this.animCreature(c, dt); R.drawSkinned(c.m.mesh, c.mat, c.rig.mats, { pat: c.m.pat, spec: c.m.spec, skin: c.m.skin, flut: 0.02 }); }
    if (this.giant) { const c = this.giant; c.x += Math.sin(c.ry) * c.spdNow * dt; if (c.x > 190) { c.x = -190; } c.z = -98 + Math.sin(c.x * 0.01) * 6; c.y = H(c.x, c.z); this.animCreature(c, dt); R.drawSkinned(c.m.mesh, c.mat, c.rig.mats, { pat: c.m.pat, spec: c.m.spec, skin: c.m.skin }); }
    if (this.rex) { const c = this.rex; c.y = H(c.x, c.z); this.rexT -= dt; if (this.rexT <= 0) { this.rexT = 22 + Math.random() * 16; c.roarT = 2.6; this.onRoar && this.onRoar(); } if (c.roarT > 0) c.roarT -= dt; this.animCreature(c, dt); R.drawSkinned(c.m.mesh, c.mat, c.rig.mats, { pat: c.m.pat, spec: c.m.spec, skin: c.m.skin }); }
    // 祭壇の上のキャラクター（ワールドを選んだ時だけ）
    if (this.char && f > 0.02) {
      const A = this.char.rig; A.reset(); humanAnim(A, 0, 0, 0, T, false, { hold: false });
      const ry = Math.atan2(ex - P.x, ez - P.z) * 0.85; m4Compose(this.mat, P.x, ty, P.z, 0, ry, 0, this.char.sc); const bones = A.compute(); this.charMat = this.charMat || new Float32Array(16); this.charMat.set(this.mat); this.charBones = bones;
      R.drawSkinned(this.char.mesh, this.mat, bones, { pat: HUMAN_PAT, spec: 0.12 });
    }
    R.refrWant = true; R.drawWater(this.waterL, [0.04, 0.15, 0.17]); // v12.8：池（空・雲・光の柱が映り、底が透ける）
    // 加算：光の柱・祭壇の光・木漏れ日
    for (const o of this.obel) { m4Compose(this.mat, o.x, o.y + 105, o.z, 0, 0, 0, 5.5 * o.s, 1, 5.5 * o.s); R.draw(o.beam, this.mat, { alpha: 0.6, add: true, emit: hexToRgb(o.col).map(v => v * 1.2) }); m4Compose(this.mat, o.x, o.y + 105, o.z, 0, 0, 0, 14 * o.s, 1, 14 * o.s); R.draw(o.beam, this.mat, { alpha: 0.14, add: true, emit: hexToRgb(o.col).map(v => v * 0.8) }); }
    { const pulse = 0.55 + Math.sin(T * 2.2) * 0.15; m4Compose(this.mat, P.x, ty + 0.02, P.z, 0, T * 0.3, 0); R.draw(this.ring, this.mat, { alpha: (0.25 + 0.5 * f) * pulse, add: true, emit: [0.2, 0.8, 1.0] }); m4Compose(this.mat, P.x, ty, P.z, 0, 0, 0, 1, 0.4 + 0.6 * f, 1); R.draw(this.ringBeam, this.mat, { alpha: 0.05 + 0.13 * f, add: true, emit: [0.2, 0.7, 1.0] }); }
    const rx = Math.acos(Math.min(1, sd[1])), ryS = Math.atan2(sd[0], sd[2]);
    for (const s of this.shafts) { m4Compose(this.mat, s.x, s.y, s.z, rx, ryS, 0, s.w, s.L, s.w); R.draw(this.shaft, this.mat, { alpha: 0.085 * (0.7 + 0.3 * Math.sin(T * 0.4 + s.ph)) * (1 - f * 0.4), add: true, emit: [0.55, 0.48, 0.32], noShadow: true }); }
    R.flushTransparent();
    for (const d of this.dust) { d.x += Math.sin(T * d.sp + d.ph) * dt * 0.25; d.y += Math.sin(T * d.sp * 0.7 + d.ph * 2) * dt * 0.12 + dt * 0.05; d.z += Math.cos(T * d.sp * 0.8 + d.ph) * dt * 0.2; if (d.y > H0 + 14) d.y = H0 + 0.5; d.a = 0.22 + 0.18 * Math.sin(T * 1.3 + d.ph); }
    R.drawPoints(this.dust, true);
  }
}
