// 天候と環境の生き物（鳥・蛍・蝶・落ち葉・湯気・火の粉）
import { G } from './state.js';
import { B, SEA, WS, ABYSS } from './world.js';
import { Geo } from './engine/geom.js';
import { Rig } from './models.js';
import { m4Compose, rnd, clamp, lerp } from './engine/math.js';

export const WEATHER = {
  clear: { n: '晴れ', ic: '☀️', cloud: 0.32, sun: 1, fog: 1, temp: 0, pr: 0, wind: 0.6 },
  cloudy: { n: 'くもり', ic: '☁️', cloud: 0.72, sun: 0.62, fog: 0.85, temp: -1, pr: 0, wind: 0.9 },
  rain: { n: '雨', ic: '🌧️', cloud: 0.92, sun: 0.35, fog: 0.6, temp: -4, pr: 0.75, wind: 1.3 },
  storm: { n: '嵐', ic: '⛈️', cloud: 1.0, sun: 0.2, fog: 0.45, temp: -6, pr: 1, wind: 2.0 },
  fog: { n: '霧', ic: '🌫️', cloud: 0.6, sun: 0.55, fog: 0.22, temp: -2, pr: 0, wind: 0.3 },
};

// バイオームの天気の目標値（dT：気温の上下）
const REGW = {
  squall: { cloud: 0.96, sun: 0.3, fog: 0.5, pr: 1.0, wind: 1.7, dT: -3 },
  swampfog: { cloud: 0.7, sun: 0.5, fog: 0.16, pr: 0, wind: 0.25, dT: -1 },
  blizzard: { cloud: 1.0, sun: 0.22, fog: 0.2, pr: 1.0, wind: 2.6, dT: -12 },
  heat: { cloud: 0.55, sun: 1.0, fog: 0.42, pr: 0.9, wind: 0.8, dT: 8 },
  gale: { cloud: 0.8, sun: 0.6, fog: 0.7, pr: 0.1, wind: 2.8, dT: -4 },
};
export class Weather {
  constructor() { this.type = 'clear'; this.cur = { ...WEATHER.clear }; this.timer = 200; this.flash = 0; this.thunder = []; this.windDir = 0.6; }
  hostTick(dt) {
    this.timer -= dt; if (this.timer > 0) return;
    const r = Math.random(); this.set(r < 0.42 ? 'clear' : r < 0.66 ? 'cloudy' : r < 0.84 ? 'rain' : r < 0.93 ? 'storm' : 'fog');
    this.timer = rnd(300, 720); this.windDir += rnd(-1, 1);
  }
  set(t) { if (!WEATHER[t]) return; if (t !== this.type && G.started && G.ui) G.ui.notify(`${WEATHER[t].ic} 天気が「${WEATHER[t].n}」に変わった`); this.type = t; }
  update(dt) {
    const tg = WEATHER[this.type], c = this.cur, k = Math.min(1, dt * 0.08);
    for (const key of ['cloud', 'sun', 'fog', 'temp', 'pr', 'wind']) c[key] += (tg[key] - c[key]) * k;
    this.flash = Math.max(0, this.flash - dt * 3);
    // 深淵の島のまわりの異常気象（全員同じになるよう、時刻から決める）：酸性雨・熱波・濃霧・つかの間の静けさ
    { const p = G.player, d = p ? Math.hypot(p.pos.x / WS - ABYSS.x, p.pos.z / WS - ABYSS.z) : 1e9; this.abyssNear = d < 560 ? Math.min(1, (560 - d) / 220) : 0;
      const slot = G.game && G.game.now ? Math.floor(G.game.now() / 140000) : 0, hsh = Math.abs(Math.sin(slot * 12.9898) * 43758.5453) % 1, next = d < ABYSS.r + 60 ? ['acid', 'heat', 'fog', 'acid', 'calm', 'fog'][Math.floor(hsh * 6)] : null;
      if (next !== this.abyss) { if (next && next !== 'calm' && G.ui) G.ui.notify({ acid: '深淵の島に酸性雨が降り始めた！ 良い防具でないと体がとける', heat: '深淵の島を熱波が襲う！ 耐暑の防具が必要', fog: '視界を奪う濃霧が立ちこめた' }[next], 'warn'); this.abyss = next; }
      if (this.abyss === 'acid' && this.type === 'clear') this.cur.cloud = Math.max(this.cur.cloud, 0.85); }
    // v8：バイオームごとの天気（同じ時刻なら全員同じ）：熱帯のスコール・沼地の濃霧・雪山の吹雪・火山の熱波と灰・山の強風
    { const L = this.local(); let kind = null;
      if (!L.zone && G.game && G.game.now) { const slot = Math.floor(G.game.now() / 180000), hh = (k) => Math.abs(Math.sin(slot * 12.9898 + k * 78.233) * 43758.5453) % 1;
        if (L.b === B.BEACH || L.b === B.FOREST) kind = hh(1) < 0.3 ? 'squall' : null; else if (L.b === B.SWAMP) kind = hh(2) < 0.65 ? 'swampfog' : null;
        else if (L.b === B.SNOW) kind = hh(3) < 0.5 ? 'blizzard' : null; else if (L.b === B.VOLCANO) kind = hh(4) < 0.45 ? 'heat' : null; else if (L.b === B.MOUNTAIN) kind = hh(5) < 0.3 ? 'gale' : null; }
      if (this.abyssNear > 0.3) kind = null;
      const R = this.reg || (this.reg = { kind: null, k: 0 });
      if (kind !== R.kind) { if (kind && G.ui && G.started) G.ui.notify({ squall: 'スコールが降ってきた！', swampfog: '沼地に濃い霧が立ちこめた', blizzard: '吹雪だ！ 毛皮の防具がないと凍える', heat: '熱波と火山灰！ 水分をこまめにとろう', gale: '山の強風が吹き荒れる' }[kind], 'warn'); if (kind || R.k <= 0.02) R.kind = kind; }
      R.k = clamp(R.k + ((kind && kind === R.kind ? 1 : 0) - R.k) * Math.min(1, dt * 0.25), 0, 1);
      const RT = REGW[R.kind]; if (RT && R.k > 0) for (const key of Object.keys(RT)) if (key in c) c[key] = lerp(c[key], RT[key], R.k * Math.min(1, dt * 2)); }
    if (this.type === 'storm' && c.pr > 0.6 && Math.random() < dt * 0.12) { this.flash = 1; this.thunder.push(rnd(0.4, 2.5)); }
    if (this.reg && this.reg.kind === 'squall' && this.reg.k > 0.7 && Math.random() < dt * 0.05) { this.flash = 0.8; this.thunder.push(rnd(0.6, 2.2)); }
    for (let i = this.thunder.length - 1; i >= 0; i--) { this.thunder[i] -= dt; if (this.thunder[i] <= 0) { this.thunder.splice(i, 1); G.audio && G.audio.play('thunder'); } }
  }
  local() { const p = G.player; if (!p) return { b: B.GRASS, zone: null }; return { b: G.world.biomeAt(p.pos.x, p.pos.z), zone: p.zone, y: p.pos.y }; }
  localPrecip() {
    const L = this.local(); if (L.zone) return { kind: null, i: 0 };
    if (this.abyss === 'acid') return { kind: 'rain', i: 0.95, acid: true };
    let i = this.cur.pr; const rg = this.reg; if (rg && rg.k > 0 && REGW[rg.kind]) i = Math.max(i, (REGW[rg.kind].pr || 0) * rg.k); if (G.player && G.build.sheltered(G.player.pos.x, G.player.pos.y, G.player.pos.z)) i *= 0.15;
    if (L.b === B.VOLCANO) return { kind: 'ash', i: Math.max(0.3, i) };
    if (L.b === B.SNOW || (L.y || 0) > 95) return { kind: 'snow', i };
    return { kind: 'rain', i };
  }
  windVec() { const w = this.cur.wind; return [Math.cos(this.windDir) * w * 2, Math.sin(this.windDir) * w * 2]; }
  tempDelta() { const L = this.local(); if (L.zone) return 0; const rg = this.reg, rt = rg && REGW[rg.kind] ? (REGW[rg.kind].dT || 0) * rg.k : 0; return this.cur.temp * (L.b === B.SNOW ? 1.3 : 1) + rt; }
  render(R) { const P = this.localPrecip(); if (P.kind) R.drawPrecip(P.kind, P.i * (G.game && G.game.lite ? 0.35 : 1), this.windVec()); }
}

// ---------------- 環境の生き物 ----------------
function birdGeo(col) { const g = new Geo(); g.ellipsoid(0.12, 0.1, 0.28, col, {}, 0, 6, 4); g.ellipsoid(0.07, 0.07, 0.08, col, { z: 0.26, y: 0.04 }, 0, 5, 3); g.cyl(0.03, 0.0, 0.08, 0xd0a030, { z: 0.33, y: 0.03, rx: Math.PI / 2 }, 0, 4); g.box(0.45, 0.02, 0.16, col, { x: 0.25 }, 1); g.box(0.45, 0.02, 0.16, col, { x: -0.25 }, 2); g.box(0.14, 0.02, 0.18, col, { z: -0.3 }, 0); return g; }

export class Life {
  constructor(R) {
    this.R = R; this.flocks = []; this.flies = []; this.bflies = []; this.mat = new Float32Array(16); this.t = 0;
    this.meshes = { gull: R.mesh(birdGeo(0xf0f0ec)), crow: R.mesh(birdGeo(0x2a2622)), hawk: R.mesh(birdGeo(0x6a4a2a)) };
    this.rig = new Rig([{ p: -1, o: [0, 0, 0] }, { p: 0, o: [0.05, 0.02, 0] }, { p: 0, o: [-0.05, 0.02, 0] }]);
  }
  update(dt) { if (G.game && G.game.lite) { this.flocks.length = 0; this.flies.length = 0; this.bflies.length = 0; return; }
    const p = G.player; if (!p) return; this.t += dt; const W = G.world, zone = p.zone, night = G.game.night;
    // 鳥の群れ
    if (!zone && night < 0.6) {
      while (this.flocks.length < 3) { const b = W.biomeAt(p.pos.x, p.pos.z); const kind = b === B.BEACH || b === B.OCEAN ? 'gull' : b === B.MOUNTAIN || b === B.SNOW ? 'hawk' : 'crow'; const n = kind === 'hawk' ? 2 : 5 + Math.floor(Math.random() * 4); this.flocks.push({ kind, cx: p.pos.x + rnd(-120, 120), cz: p.pos.z + rnd(-120, 120), y: Math.max(W.terrainH(p.pos.x, p.pos.z), SEA) + rnd(30, 60), r: rnd(25, 60), a: rnd(0, 6.28), sp: rnd(0.15, 0.3) * (Math.random() < 0.5 ? 1 : -1), birds: Array.from({ length: n }, () => ({ ox: rnd(-6, 6), oy: rnd(-2, 2), oz: rnd(-6, 6), ph: rnd(0, 6) })), life: rnd(60, 160) }); }
      for (let i = this.flocks.length - 1; i >= 0; i--) { const f = this.flocks[i]; f.a += f.sp * dt; f.life -= dt; f.cx += Math.cos(f.a * 0.3) * dt * 2; if (f.life <= 0 || Math.hypot(f.cx - p.pos.x, f.cz - p.pos.z) > 300) this.flocks.splice(i, 1); }
    } else this.flocks.length = 0;
    // 蛍（夜・草原/森/湿地）
    const b = zone ? -1 : W.biomeAt(p.pos.x, p.pos.z);
    const wantFlies = night > 0.55 && (b === B.GRASS || b === B.FOREST || b === B.SWAMP) ? 45 : 0;
    while (this.flies.length < wantFlies) { const x = p.pos.x + rnd(-28, 28), z = p.pos.z + rnd(-28, 28); this.flies.push({ x, z, y: W.terrainH(x, z) + rnd(0.4, 2.5), ph: rnd(0, 6), sp: rnd(0.5, 1.2) }); }
    if (this.flies.length > wantFlies) this.flies.length = wantFlies;
    for (const f of this.flies) { f.ph += dt * f.sp; f.x += Math.sin(f.ph * 1.3) * dt * 0.6; f.z += Math.cos(f.ph) * dt * 0.6; if (Math.hypot(f.x - p.pos.x, f.z - p.pos.z) > 34) { f.x = p.pos.x + rnd(-25, 25); f.z = p.pos.z + rnd(-25, 25); f.y = W.terrainH(f.x, f.z) + rnd(0.4, 2.5); } }
    // 蝶（昼・草原）
    const wantB = night < 0.3 && b === B.GRASS && G.weather.cur.pr < 0.2 ? 14 : 0;
    while (this.bflies.length < wantB) { const x = p.pos.x + rnd(-20, 20), z = p.pos.z + rnd(-20, 20); this.bflies.push({ x, z, y: W.terrainH(x, z) + rnd(0.3, 1.5), ph: rnd(0, 6), col: [[1, 0.85, 0.2], [1, 1, 1], [0.6, 0.7, 1], [1, 0.5, 0.2]][Math.floor(Math.random() * 4)] }); }
    if (this.bflies.length > wantB) this.bflies.length = wantB;
    for (const f of this.bflies) { f.ph += dt * 3; f.x += Math.cos(f.ph * 0.37) * dt * 1.2; f.z += Math.sin(f.ph * 0.29) * dt * 1.2; f.y += Math.sin(f.ph * 0.9) * dt * 0.4; const gy = W.terrainH(f.x, f.z); f.y = clamp(f.y, gy + 0.2, gy + 2); if (Math.hypot(f.x - p.pos.x, f.z - p.pos.z) > 26) { f.x = p.pos.x + rnd(-18, 18); f.z = p.pos.z + rnd(-18, 18); f.y = W.terrainH(f.x, f.z) + 0.8; } }
    // 粒子：落ち葉・湯気・火の粉・滝の霧
    if (!zone) {
      if (b === B.FOREST && Math.random() < dt * 4) G.fx.p(p.pos.x + rnd(-15, 15), p.pos.y + rnd(6, 12), p.pos.z + rnd(-15, 15), rnd(-0.5, 0.5), -0.8, rnd(-0.5, 0.5), 9, Math.random() < 0.5 ? [0.45, 0.6, 0.2] : [0.75, 0.6, 0.2], 0.9, 0.12, false, 0);
      for (const s of W.springs) if (Math.hypot(s.x - p.pos.x, s.z - p.pos.z) < 90 && Math.random() < dt * 8) G.fx.p(s.x + rnd(-3, 3), s.y + 0.2, s.z + rnd(-3, 3), rnd(-0.2, 0.2), rnd(0.8, 1.5), rnd(-0.2, 0.2), 3, [0.9, 0.92, 0.95], 0.25, rnd(0.8, 1.6));
      for (const f of W.falls) if (Math.hypot(f.x - p.pos.x, f.z - p.pos.z) < 120 && Math.random() < dt * 14) G.fx.p(f.x + rnd(-2.5, 2.5), f.y + 0.4, f.z + 2 + rnd(-1, 2), rnd(-1, 1), rnd(0.5, 2), rnd(0, 1.5), 1.6, [0.92, 0.96, 1], 0.35, rnd(0.5, 1.2));
      if (b === B.VOLCANO && Math.random() < dt * 10) { const x = p.pos.x + rnd(-30, 30), z = p.pos.z + rnd(-30, 30); if (W.lavaAt(x, z, 0)) G.fx.p(x, W.terrainH(x, z) + 0.3, z, rnd(-0.3, 0.3), rnd(1.5, 3.5), rnd(-0.3, 0.3), rnd(1, 2.5), [1, 0.5, 0.1], 1, 0.12, true, -0.3); }
      if (night < 0.4 && Math.random() < dt * 2) G.fx.p(p.pos.x + rnd(-8, 8), p.pos.y + rnd(0.5, 3), p.pos.z + rnd(-8, 8), rnd(-0.1, 0.1), rnd(-0.05, 0.05), rnd(-0.1, 0.1), 4, [1, 0.97, 0.85], 0.25, 0.04, true);
    }
  }
  render(R) {
    const rig = this.rig;
    for (const f of this.flocks) for (const bd of f.birds) {
      const a = f.a + bd.ox * 0.01, x = f.cx + Math.cos(a) * f.r + bd.ox, z = f.cz + Math.sin(a) * f.r + bd.oz, y = f.y + bd.oy + Math.sin(this.t + bd.ph) * 0.6;
      const yaw = Math.atan2(-Math.sin(a) * f.sp, Math.cos(a) * f.sp); rig.reset(); const fl = Math.sin(this.t * (f.kind === 'hawk' ? 3 : 9) + bd.ph) * (f.kind === 'hawk' ? 0.25 : 0.8); rig.rot[1 * 3 + 2] = fl; rig.rot[2 * 3 + 2] = -fl;
      m4Compose(this.mat, x, y, z, 0, yaw, 0, f.kind === 'hawk' ? 3 : 1.5); R.drawSkinned(this.meshes[f.kind], this.mat, rig.compute(), null);
    }
  }
  renderPoints(R) {
    if (this.flies.length) { const pts = this.flies.map(f => ({ x: f.x, y: f.y + Math.sin(f.ph * 2) * 0.2, z: f.z, r: 0.75, g: 1, b: 0.35, a: 0.5 + 0.5 * Math.max(0, Math.sin(f.ph * 2.7)), s: 0.14 })); R.drawPoints(pts, true); }
    if (this.bflies.length) { const pts = this.bflies.map(f => ({ x: f.x, y: f.y, z: f.z, r: f.col[0], g: f.col[1], b: f.col[2], a: 0.95, s: 0.08 + Math.abs(Math.sin(f.ph * 5)) * 0.07 })); R.drawPoints(pts, false); }
  }
}
