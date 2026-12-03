// 生物：AI・テイム・騎乗・繁殖・ボス・同期
import { G } from './state.js';
import { SPECIES, calcStats, wildLevelPoints, tameFoodValue, canEat, PALETTE, MAX_TAME_LV, tameXpNeed, STAT_KEYS, PATTERN } from './data/species.js';
import { ITEMS, item } from './data/items.js';
import { buildCreature, Rig, shade } from './models.js';
import { withDetail, Geo } from './engine/geom.js';
import { m4, m4Compose, clamp, lerp, rnd, rndi, pick, angDiff, uid, TAU, hexToRgb } from './engine/math.js';
import { SEA, WS, B, NODE, biomeKey, ABYSS, inAbyssW } from './world.js';
import * as Inv from './inventory.js';
import { ABIL, crWeight, dmgMul, takenMul, spdMul, abilTick, onBite, radarActive, isThreat } from './abilities.js';

const FOODVAL = { berry: 25, rawmeat: 50, prime: 60, cookmeat: 30, cookprime: 45, spoiled: 15, kib: 90, wyv_milk: 70 };
const EGG_ITEM = { s: 'egg_s', m: 'egg_m', l: 'egg_l' };
const NOCT = new Set(['bat', 'spider', 'thyla', 'direwolf', 'saber', 'scorp']); // 夜行性：夜は好戦的、昼はおとなしく眠りがち
const SCAV = new Set(['argent', 'compy', 'dimorph']); // 腐肉食：近くで生き物が死ぬと集まってくる
const NEST = new Set(['raptor', 'dilo', 'carno', 'trike', 'pachy', 'parasaur', 'compy', 'galli', 'iguano', 'kentro', 'yuty']); // 野生の巣を作る
const MAT_TIME = { s: 1500, m: 2400, l: 3600, n: 2400 };
const sx = (c) => SPECIES[c.sp];

export class Creatures {
  constructor() {
    this.list = new Map(); this.models = new Map(); this.eggs = new Map(); this.nid = 1; this.snapT = 0; this.saveT = 0; this.spawnT = 0; this.tmT = 0;
    this.mat = m4(); this.pendingInfo = new Map(); this.tm = new Map(); this.lastSnap = 0;
  }
  get(id) { return this.list.get(id); }
  // ---------- 生成 ----------
  make(sp, x, z, o = {}) {
    const s = SPECIES[sp]; const id = o.id || ((o.tamed ? 't' : 'w') + uid(8));
    const lv = o.lv || 1; const c = {
      id, sp, lv, sex: o.sex || (Math.random() < 0.5 ? 'M' : 'F'), col: o.col || this.rollColors(sp), alpha: !!o.alpha,
      x, y: o.y ?? G.world.groundH(x, z), z, ry: o.ry ?? Math.random() * TAU, vx: 0, vz: 0, vy: 0, spdNow: 0,
      w: o.w || wildLevelPoints(lv), t: o.t || {}, tl: o.tl || 0, xp: o.xp || 0, tamed: !!o.tamed, owner: o.owner || null, name: o.name || '',
      cmd: o.cmd || 'stay', aggr: o.aggr || 'neutral', inv: o.inv ? Inv.deserialize(o.inv) : [], ko: false, dead: false, tor: 0,
      mate: !!o.mate, mateP: 0, mateCd: o.mateCd || 0, eggCd: o.eggCd ?? rnd(300, 900), baby: o.baby || null, imp: o.imp || 0,
      home: o.home || { x, z }, area: o.area || 's', state: 'idle', target: null, atkCd: 0, atkT: 0, thinkT: Math.random(), goal: null, bolaT: 0,
      sc: s.sc * (o.alpha ? 1.3 : 1), rider: null, boss: !!s.boss, follow: o.follow || o.owner, flying: !!s.fly && !o.tamed, layEggs: o.layEggs ?? true, gest: o.gest || 0,
      nameShown: true, mut: o.mut || 0,
    };
    const st = calcStats(c); c.hp = o.hp ?? st.hp; c.st = o.st ?? st.st; c.fd = o.fd ?? st.fd * 0.9;
    if (s.fly && !c.tamed && !s.boss) c.y += 18 + Math.random() * 15;
    if (s.swim) c.y = Math.min(SEA - 2, Math.max(G.world.terrainH(x, z) + 1.5, SEA - 6));
    this.list.set(id, c); return c;
  }
  // v7.1：野生の色は種ごとに6パターンまで（毎回ちがう色だと、湧くたびに新しい3Dモデルを作ってスマホが固まり、メモリも増え続けるため）
  rollColors(sp) { const b = SPECIES[sp].col, k = Math.random() < 0.34 ? 0 : 1 + Math.floor(Math.random() * 5); if (!k) return [b[0], b[1], b[2]];
    let sd = k * 7919; for (const ch of sp) sd = (sd * 31 + ch.charCodeAt(0)) >>> 0; const rr = () => { sd = (sd * 1664525 + 1013904223) >>> 0; return sd / 4294967296; };
    const v = (h) => { if (rr() < 0.45) return h; const r = ((h >> 16) & 255) * (0.8 + rr() * 0.4), g = ((h >> 8) & 255) * (0.8 + rr() * 0.4), bl = (h & 255) * (0.8 + rr() * 0.4); return (clamp(Math.round(r), 0, 255) << 16) | (clamp(Math.round(g), 0, 255) << 8) | clamp(Math.round(bl), 0, 255); };
    return [v(b[0]), v(b[1]), v(b[2])]; }
  scaleOf(c) { let s = c.sc || 1; if (c.baby) s *= 0.25 + 0.75 * c.baby.mat; return s; }
  // ---------- 野生の湧き ----------
  // bk は 'grass' のようなバイオームキー、または 'hills|grass' のような「地域|バイオーム」
  biomeSpecies(bk) {
    const [r, b] = bk.split('|'); const out = [];
    if (r === 'abyss') return [['rex', 1.2], ['allo', 1.1], ['spino', 0.8], ['carno', 1.0], ['raptor', 1.5], ['thyla', 0.6], ['megalania', 0.6], ['yuty', 0.5], ['giga', 0.12], ['scorp', 0.7], ['spider', 0.5], ['sarco', 0.3]].filter(([k]) => SPECIES[k]); // 深淵の島：肉食ばかり
    for (const [k, s] of Object.entries(SPECIES)) { if (!s.biome || s.boss) continue; const w = b ? (s.biome[r] || 0) + (s.biome[b] || 0) * 0.3 : (s.biome[r] || 0); if (w > 0) out.push([k, w]); }
    return out;
  }
  spawnKey(p) { const bk = biomeKey(p.b), r = G.world.regionAt(p.x, p.z, p.b); return r === bk ? bk : r + '|' + bk; }
  // v8：地域の危なさでレベル帯を分ける（海岸・草原は低く、雪山・火山は高い）
  wildLevel(bk, s) { if (bk && bk.startsWith('abyss')) return 5 * rndi(24, 39); const d = dangerOf(bk), [lo, hi] = [[1, 40], [5, 80], [20, 120], [40, 150]][d];
    let lv = lo + Math.pow(Math.random(), 1.6) * (hi - lo); lv = Math.max(1, 5 * Math.round(lv / 5)); return Math.min(lv, s.lvCap || 150); }
  spawnPack(x, z, bk, area = 's', home = null) {
    const opts = this.biomeSpecies(bk); if (!opts.length) return 0; let tot = 0; for (const o of opts) tot += o[1]; let r = Math.random() * tot, sp = opts[0][0];
    for (const [k, w] of opts) { r -= w; if (r <= 0) { sp = k; break; } }
    const s = SPECIES[sp]; const n = rndi(s.pack[0], s.pack[1]);
    if (area === 's' && s.temper === 'aggressive' && s.me >= 25) for (const sp0 of G.world.spawns) if ((sp0.diff || 1) <= 1 && Math.hypot(sp0.x - x, sp0.z - z) < 260) return 0; // やさしい海岸を守る
    if (s.deep && G.world.terrainH(x, z) > -20) return 0;
    let lead = null;
    for (let k = 0; k < n; k++) {
      const px = x + rnd(-5, 5), pz = z + rnd(-5, 5); const lv = area === 's' ? this.wildLevel(bk, s) : Math.min(150, 15 * (G.world.caves[+area.slice(1)].ent.diff) + rndi(0, 6) * 5);
      // v7.2：アルファは危険な地域だけ・まれに（草原や海岸のような平地では出ない。以前はどこでも3%で、近くに湧かせる仕組みと重なって多すぎた）
      const alpha = area === 's' && s.temper === 'aggressive' && !s.cave && Math.random() < ALPHA_P[dangerOf(bk)] && !G.world.spawns.some(q => (q.diff || 1) <= 2 && Math.hypot(q.x - x, q.z - z) < 400);
      const ab = area === 's' && bk.startsWith('abyss'), cvA = area !== 's' && G.world.caves[+area.slice(1)] && G.world.caves[+area.slice(1)].ent.abyss, alphaA = alpha || (ab || cvA) && !lead && s.temper === 'aggressive' && Math.random() < 0.18;
      const c = this.make(sp, px, pz, { lv: alphaA ? Math.min(lv * 2 + 30, 300) : cvA ? 5 * rndi(26, 40) : lv, alpha: alphaA, area, home: home || { x, z }, y: area !== 's' ? G.world.groundH(px, pz) + (s.fly ? 3 : 0) : undefined });
      if (ab || cvA) { c.abyss = true; if (Math.random() < 0.32) { c.vr = 'abyss'; c.col = [shade(c.col[0], 0.45), shade(c.col[1], 0.5), 0x9a40ff]; c.hp = calcStats(c).hp; } } // 深淵の変異種：黒っぽく紫に光り、強く、噛まれると毒
      if (n > 1) { if (!lead) lead = c; else c.herd = lead.id; }
      this.announce(c);
    }
    return n;
  }
  randomLand(bkWant = null) {
    const W = G.world; for (let k = 0; k < 60; k++) {
      const x = rnd(-900, 900) * WS, z = rnd(-900, 900) * WS, h = W.terrainH(x, z); const b = W.biomeAt(x, z);
      if (bkWant === 'ocean') { if (h < -6 && h > -39 && Math.hypot(x, z) < 980 * WS) return { x, z, b }; continue; }
      if (h < 0.8) continue; if (W.noBuild(x, z)) continue; return { x, z, b };
    }
    return null;
  }
  alphaTick() {
    const cnt = {}; for (const c of this.list.values()) if (c.alpha && !c.dead && !c.tamed) cnt[c.sp] = (cnt[c.sp] || 0) + 1;
    for (const [sp, want] of Object.entries(ALPHAS)) {
      if ((cnt[sp] || 0) >= Math.round(want * 1.5)) continue; const S = SPECIES[sp]; if (!S) continue;
      for (let k = 0; k < 40; k++) {
        const q = this.randomLand(S.swim ? 'ocean' : null); if (!q) continue;
        if (S.deep && G.world.terrainH(q.x, q.z) > -20) continue;
        if (!S.swim && !(S.biome && (S.biome[biomeKey(q.b)] > 0 || S.biome[G.world.regionAt(q.x, q.z, q.b)] > 0))) continue;
        if (G.world.spawns.some(o => Math.hypot(o.x - q.x, o.z - q.z) < 450)) continue; if (!this.farFromPlayers(q.x, q.z, 160)) continue;
        if (!S.swim && dangerOf(this.spawnKey(q)) < 2) continue; // 平地（草原・丘・海岸）にはアルファを置かない
        const lv = Math.min(rndi(30, 60) * 3, 180) + 30;
        const a = this.make(sp, q.x, q.z, { lv, alpha: true, area: 's', home: { x: q.x, z: q.z }, y: S.swim ? G.world.terrainH(q.x, q.z) + 4 : undefined }); this.announce(a);
        const pack = S.pack && S.pack[1] > 1 ? rndi(2, Math.max(2, S.pack[1] + 1)) : 0;
        for (let i = 0; i < pack; i++) { const f = this.make(sp, q.x + rnd(-5, 5), q.z + rnd(-5, 5), { lv: Math.round(lv * 0.4), area: 's', home: { x: q.x, z: q.z }, y: S.swim ? G.world.terrainH(q.x, q.z) + 4 : undefined }); f.herd = a.id; this.announce(f); }
        break;
      }
    }
  }
  farFromPlayers(x, z, d) { for (const p of G.game.playerPositions()) if (Math.hypot(p.x - x, p.z - z) < d) return false; return true; }
  initialSpawn() {
    let n = 0; for (let k = 0; k < 1200 && n < 190 * WS * WS * 0.8; k++) { const p = this.randomLand(); if (!p) continue; if (!this.farFromPlayers(p.x, p.z, 40)) continue; n += this.spawnPack(p.x, p.z, this.spawnKey(p)); }
    for (let k = 0; k < 30 * WS * 1.6; k++) { const p = this.randomLand('ocean'); if (p) this.spawnPack(p.x, p.z, 'ocean'); }
    for (const c of G.world.caves) this.spawnCave(c);
  }
  spawnCave(cv) {
    const W = G.world; const n = 4 + cv.ent.diff * 3;
    for (let k = 0; k < n; k++) {
      const r = cv.rooms[1 + Math.floor(Math.random() * (cv.rooms.length - 1))];
      const x = cv.ox + (r.x + 1 + Math.random() * (r.w - 2)) * cv.C, z = cv.oz + (r.z + 1 + Math.random() * (r.h - 2)) * cv.C;
      if (W.caveSolid(cv, x, z)) continue; this.spawnPack(x, z, 'cave', 'c' + cv.id, { x, z });
    }
  }
  // ホストを引き継いだとき：遠くの野生の恐竜を補充
  fillSpawn() {
    for (let k = 0; k < 600 && this.wildCount().s < 180 * WS * WS * 0.8; k++) { const p = this.randomLand(); if (p && this.farFromPlayers(p.x, p.z, 90)) this.spawnPack(p.x, p.z, this.spawnKey(p)); }
    for (let k = 0; k < 120 && this.wildCount().o < 22 * WS * 1.6; k++) { const p = this.randomLand('ocean'); if (p && this.farFromPlayers(p.x, p.z, 90)) this.spawnPack(p.x, p.z, 'ocean'); }
  }
  wildCount() { let s = 0, o = 0; for (const c of this.list.values()) if (!c.tamed && !c.boss && c.area === 's') { if (sx(c).swim) o++; else s++; } return { s, o }; }
  // むずかしい目覚める場所のまわりには肉食恐竜が集まる（リスポーン狩り）
  denTick() {
    const DEN = { grass: ['raptor', 'carno', 'dilo'], beach: ['raptor', 'dilo', 'carno'], forest: ['raptor', 'thyla', 'carno', 'allo'], redwood: ['thyla', 'raptor', 'allo'], snow: ['direwolf', 'saber', 'yuty'], volcano: ['carno', 'raptor', 'rex', 'allo'], mountain: ['raptor', 'carno', 'allo'], swamp: ['raptor', 'kapro', 'carno'] };
    for (const sp0 of G.world.spawns) {
      if ((sp0.diff || 1) < 3) continue; const want = sp0.diff >= 4 ? 8 : 5; let k = 0;
      for (const c of this.list.values()) if (!c.tamed && !c.dead && c.area === 's' && sx(c).temper === 'aggressive' && sx(c).diet === 'carn' && Math.hypot(c.x - sp0.x, c.z - sp0.z) < 170) k++;
      if (k >= want) continue;
      const a = Math.random() * Math.PI * 2, r = 60 + Math.random() * 80, x = sp0.x + Math.cos(a) * r, z = sp0.z + Math.sin(a) * r; if (!this.farFromPlayers(x, z, 55)) continue;
      const b = G.world.biomeAt(x, z); if (b === B.OCEAN) continue; const reg = G.world.regionAt(x, z, b); const list = DEN[reg] || DEN[biomeKey(b)] || DEN.grass; const spn = list[Math.floor(Math.random() * list.length)];
      const S = SPECIES[spn]; const n = S.pack[1] > 1 ? rndi(Math.max(2, S.pack[0]), S.pack[1] + 1) : 1; let lead = null;
      for (let q = 0; q < n; q++) { const c = this.make(spn, x + rnd(-5, 5), z + rnd(-5, 5), { lv: Math.min(120, rndi(5, 18) * 5 + (sp0.diff - 3) * 15), area: 's', home: { x: sp0.x, z: sp0.z } }); if (!lead) lead = c; else c.herd = lead.id; this.announce(c); }
    }
  }
  // ---- 深淵の島（v7）：海峡の凶暴な海の生き物・ワイバーンと巣・アルファのワイバーン。誰も近くにいなければ何もしない ----
  abyssTick() {
    const W = G.world; if (!W.wyvNests) return; const AX = ABYSS.x * WS, AZ = ABYSS.z * WS, pls = G.game.playerPositions().filter(p => p.area === 's' && !p.dead);
    if (!pls.some(p => Math.hypot(p.x - AX, p.z - AZ) < 1250)) return;
    let sea = 0, wy = {}, alphaW = 0; for (const c of this.list.values()) { if (c.tamed || c.dead) continue; if (c.abyssSea) sea++; if (sx(c).wyvern) { if (c.alpha) alphaW++; if (c.nest != null) wy[c.nest] = (wy[c.nest] || 0) + 1; } }
    if (sea < 22) for (let k = 0; k < 24; k++) { const a = Math.random() * Math.PI * 2, r = (150 + Math.random() * 430) * WS, x = AX + Math.cos(a) * r, z = AZ + Math.sin(a) * r, h = W.terrainH(x, z); if (h > -9 || !this.farFromPlayers(x, z, 70)) continue;
      const q = Math.random(), sp = q < 0.42 ? 'eel' : q < 0.78 ? 'mega' : 'mosa', S = SPECIES[sp]; if (!S || (S.deep && h > -20)) continue; const n = sp === 'eel' ? rndi(4, 8) : sp === 'mega' ? rndi(2, 4) : 1; let lead = null;
      for (let i = 0; i < n; i++) { const c = this.make(sp, x + rnd(-6, 6), z + rnd(-6, 6), { lv: 5 * rndi(22, 36), area: 's', home: { x, z }, y: h * 0.45 }); c.abyssSea = true; c.abyss = true; if (!lead) lead = c; else c.herd = lead.id; this.announce(c); } break; }
    for (const n of W.wyvNests) {
      if ((wy[n.id] || 0) < 2 && this.farFromPlayers(n.x, n.z, 90)) { const sp = { f: 'wyv_fire', l: 'wyv_light', p: 'wyv_poison' }[n.el]; const c = this.make(sp, n.x + rnd(-12, 12), n.z + rnd(-12, 12), { lv: 5 * rndi(26, 38), area: 's', home: { x: n.x, z: n.z }, sex: (wy[n.id] || 0) === 0 ? 'F' : undefined }); c.nest = n.id; c.abyss = true; wy[n.id] = (wy[n.id] || 0) + 1; this.announce(c); }
      // 巣：時々、受精卵が産み落とされる（Lvと属性つき）
      let has = null; for (const [id, d] of G.build.drops) if (d.wyn === n.id) has = d; const now = G.game.now();
      if (!has && now > (n.next || 0)) { n.next = now + 600000; const sp = { f: 'wyv_fire', l: 'wyv_light', p: 'wyv_poison' }[n.el], egg = Math.random() < 0.55;
        const st = [Inv.newStack('wood', 6)]; if (egg) { const lv = 5 * rndi(20, 38), e = Inv.newStack('wegg_' + n.el, 1); e.x = { sp, lv, w: wildLevelPoints(lv), col: this.rollColors(sp), mut: 0, size: 'l' }; st.push(e); }
        G.build.dropItems(n.x, n.y, n.z, st, 'nest', 'ワイバーンの巣'); const id = [...G.build.drops.keys()].pop(), d = G.build.drops.get(id); if (d) { d.sp = sp; d.wyn = n.id; d.exp = now + 3600000; G.game.netDrop(id, d); } }
    }
    if (alphaW < 1) { const n = W.wyvNests[Math.floor(Math.random() * W.wyvNests.length)]; if (n && this.farFromPlayers(n.x, n.z, 160)) { const sp = pick(['wyv_fire', 'wyv_light', 'wyv_poison']); const a = this.make(sp, n.x, n.z, { lv: 190, alpha: true, area: 's', home: { x: n.x, z: n.z }, sex: 'F' }); a.abyss = true; this.announce(a); } }
  }
  // 気絶したメスのワイバーンからミルクを搾る（1回の気絶につき1度）
  milkWyvern(id, code) {
    const c = this.get(id); if (!c || !sx(c).wyvern || !c.ko || c.tamed || c.sex !== 'F' || c.milked) { G.game.sendTo(code, { t: 'note', m: '気絶したメスのワイバーンからしか搾れません（1回の気絶につき1度）' }); return; }
    c.milked = true; const q = rndi(2, 4); G.game.giveTo(code, [{ id: 'wyv_milk', q }], `ワイバーンミルクを${q}個搾った`);
  }
  // プレイヤーのまわりがいつも生き物でにぎやかになるように：近く（170m以内）の野生の陸の生き物が少なければ、見えにくい距離（70〜150m）に群れを出す
  localTick() {
    const W = G.world, want = G.settings.lite ? 9 : 13;
    // 島全体の数が多くなりすぎたら、誰からも遠くで眠っている野生の生き物から片付ける
    const cap = 180 * WS * WS * 0.8, cnt = this.wildCount().s; if (cnt > cap * 1.12) { const pls = G.game.playerPositions(); let k = 0; for (const c of this.list.values()) { if (k >= 4) break; if (c.tamed || c.boss || c.ko || c.dead || c.area !== 's' || !c.sleep || c.tame) continue; if (pls.some(p => Math.hypot(p.x - c.x, p.z - c.z) < 450)) continue; this.remove(c.id); k++; } }
    for (const pl of G.game.playerPositions()) {
      if (pl.dead || pl.area !== 's') continue; let n = 0;
      for (const c of this.list.values()) if (!c.tamed && !c.dead && c.area === 's' && !sx(c).swim && Math.abs(c.x - pl.x) < 170 && Math.abs(c.z - pl.z) < 170 && Math.hypot(c.x - pl.x, c.z - pl.z) < 170) n++;
      if (n >= want) continue;
      for (let k = 0; k < 12; k++) { const a = Math.random() * Math.PI * 2, r = 70 + Math.random() * 80, x = pl.x + Math.cos(a) * r, z = pl.z + Math.sin(a) * r; if (Math.abs(x) > 980 * WS || Math.abs(z) > 980 * WS) continue;
        const h = W.terrainH(x, z); if (h < 0.8 || W.noBuild(x, z) || W.slope(x, z) > 0.35) continue; if (!this.farFromPlayers(x, z, 60)) continue;
        this.spawnPack(x, z, this.spawnKey({ x, z, b: W.biomeAt(x, z) })); break; }
    }
  }
  respawnTick() {
    this.localTick(); this.abyssTick();
    this.denT = (this.denT || 0) + 1; if (this.denT % 4 === 0) { this.denTick(); this.packTick(); } if (this.denT % 6 === 3) this.nestTick();
    const cnt = this.wildCount();
    if (cnt.s < 180 * WS * WS * 0.8) { const p = this.randomLand(); if (p && this.farFromPlayers(p.x, p.z, 110)) this.spawnPack(p.x, p.z, this.spawnKey(p)); }
    if (cnt.o < 22 * WS * 1.6) { const p = this.randomLand('ocean'); if (p && this.farFromPlayers(p.x, p.z, 110)) this.spawnPack(p.x, p.z, 'ocean'); }
    for (const cv of G.world.caves) { let k = 0; for (const c of this.list.values()) if (c.area === 'c' + cv.id && !c.tamed) k++; if (k < 2 + cv.ent.diff * 2 && this.farFromPlayers(cv.start.x, cv.start.z, 200)) this.spawnCave(cv); }
  }
  // ---------- ホスト：更新 ----------
  updateHost(dt) {
    const players = G.game.playerPositions(); const now = G.game.now();
    for (const c of [...this.list.values()]) {
      if (c.remoteRide) continue;
      let near = false; for (const p of players) { const d = Math.abs(p.x - c.x) + Math.abs(p.z - c.z); if (d < 380) { near = true; break; } }
      if (c.tamed || c.boss) near = true;
      if (!near) { c.sleep = true; continue; } c.sleep = false;
      if (c.carriedBy && this.tickCarried(c)) continue;
      if (c.cmd === 'shoulder' && c.tamed && !c.dead) { const o = players.find(p => p.code === c.owner); if (o && !o.dead) { const ry = o.ry ?? 0, sx2 = Math.cos(ry) * 0.24, sz2 = -Math.sin(ry) * 0.24; c.x = o.x + sx2 - Math.sin(ry) * 0.05; c.z = o.z + sz2 - Math.cos(ry) * 0.05; c.y = o.y + 1.46; c.ry = ry; c.vx = c.vz = 0; c.spdNow = 0; c.state = 'idle'; c.target = null; continue; } c.cmd = 'follow'; } // v8：肩乗せ
      this.tickCreature(c, dt, players, now);
    }
    for (const e of this.eggs.values()) this.tickEgg(e, dt);
    this.spawnT -= dt; if (this.spawnT <= 0) { this.spawnT = 4; this.respawnTick(); }
    this.alphaT = (this.alphaT ?? 8) - dt; if (this.alphaT <= 0) { this.alphaT = 40; this.alphaTick(); }
    abilTick(dt); // v8：固有能力（水辺の強化・出血・野生の特技）
  }
  tickCreature(c, dt, players, now) {
    const s = sx(c), st = calcStats(c);
    c.atkCd -= dt; c.atkT = Math.max(0, c.atkT - dt); c.hitT = Math.max(0, (c.hitT || 0) - dt);
    if (c.brCd > 0) c.brCd -= dt; if (c.fireT > 0 && !s.boss) this.breathTick(c, dt);
    if (s.atk.breath && !c.dead && !c.ko && c.target && !(c.brCd > 0) && !(c.fireT > 0)) { const tp = this.targetPos(c.target); if (tp) { const d = Math.hypot(tp.x - c.x, tp.z - c.z); if (d < 24 && d > 3) { c.ry = Math.atan2(tp.x - c.x, tp.z - c.z); c.fireT = 1.5; c.brCd = 6 + Math.random() * 3; c.breathK = s.atk.breath; } } } // 離れていてもブレスを吐く
    if (c.dead) { c.deadT = (c.deadT || 0) + dt; if (c.deadT > (c.tamed ? 300 : 180) || (c.carcass != null && c.carcass <= 0)) this.remove(c.id); return; }
    // 気絶値
    if (c.ko) { this.tickKO(c, dt, st); return; }
    if (c.tor > 0) c.tor = Math.max(0, c.tor - st.tor * 0.03 * dt);
    if (c.bolaT > 0) { c.bolaT -= dt; c.vx = c.vz = 0; }
    if (c.roarT > 0) c.roarT -= dt; if (c.roarCd > 0) c.roarCd -= dt; if (c.graze > 0) c.graze -= dt;
    if (c.alpha && !c.ko && G.t - (c.lastDmgT || -99) > 12) { const mx = calcStats(c).hp; if (c.hp < mx) c.hp = Math.min(mx, c.hp + mx * 0.015 * dt); }
    if (c.sleeping) { c.spdNow = 0; c.sleepT = (c.sleepT || 0) - dt; if (c.sleepT <= 0) { c.sleepT = 1; if (G.game.night < 0.5 || c.tamed) c.sleeping = false; else for (const p of players) if (p.area === c.area && !p.dead && Math.hypot(p.x - c.x, p.z - c.z) < (p.crouch ? 4 : 10)) { c.sleeping = false; if (sx(c).temper !== 'aggressive') { c.fleeT = 3; c.fleeFrom = { x: p.x, z: p.z }; } } } if (c.sleeping) return; }
    // 飼育
    if (c.tamed) this.tickTame(c, dt, st);
    if (c.rider) { // ライダー操作中
      if (c.rider !== G.code) { const rp = G.remote.get(c.rider); if (!rp || rp.mt !== c.id) c.rider = null; }
      return;
    }
    c.thinkT -= dt; if (c.thinkT <= 0) { c.thinkT = 0.25 + Math.random() * 0.15; this.think(c, players, st); }
    this.move(c, dt, st);
    if (s.boss) this.bossTick(c, dt, st, players);
  }
  tickKO(c, dt, st) {
    const s = sx(c); c.vx = c.vz = 0; c.spdNow = 0;
    if (!s.fly || true) c.y = Math.max(G.world.groundH(c.x, c.z), G.build.groundAt(c.x, c.z, c.y + 1), c.zone ? -1e9 : G.world.deckAt(c.x, c.z, c.y, 1.0)) - (s.swim ? 0 : 0);
    if (s.swim) c.y = Math.max(G.world.terrainH(c.x, c.z) + 1, Math.min(c.y, SEA - 1.5));
    c.tor -= st.tor * s.tame.td * dt;
    if (s.wyvern) { if (c.tor <= 0) { c.ko = false; c.tor = 0; c.tame = null; c.milked = false; c.state = 'idle'; G.game.broadcastNote(`${s.n} が目を覚ました！`, c.x, c.z); } return; } // ワイバーンは食べ物を与えてもテイムされない
    const tm = c.tame || (c.tame = { prog: 0, eff: 1, eatT: 2 });
    tm.eatT -= dt;
    if (tm.eatT <= 0) {
      tm.eatT = s.tame.ei; let best = null, bv = 0;
      for (const it of c.inv) { const v = tameFoodValue(c.sp, it.id, ITEMS); if (v > bv) { bv = v; best = it; } }
      if (best) {
        Inv.removeStack(c.inv, best.u, 1); const need = s.tame.u * (1 + c.lv * 0.04) / G.TAME_MULT;
        tm.prog += bv / need; tm.eff = Math.max(0.2, tm.eff * (1 - 0.012 / bv)); c.dirty = true;
        if (tm.prog >= 1) { this.completeTame(c); return; }
      }
    }
    if (c.tor <= 0) { c.ko = false; c.tor = 0; c.tame = null; c.state = 'idle'; G.game.broadcastNote(`${s.n} が目を覚ました！`, c.x, c.z); if (s.temper !== 'passive' && s.temper !== 'skittish') c.target = this.nearestPlayerTarget(c, 30); }
  }
  completeTame(c) {
    const s = sx(c), tm = c.tame; const bonus = Math.floor(c.lv * 0.5 * tm.eff);
    const add = wildLevelPoints(bonus + 1); for (const k of Object.keys(add)) c.w[k] = (c.w[k] || 0) + add[k];
    c.lv += bonus; c.tamed = true; c.ko = false; c.tor = 0; c.tame = null; c.owner = tm.by || c.lastFeeder || G.code; c.follow = c.owner;
    c.name = s.n; c.cmd = 'stay'; c.aggr = 'neutral'; c.home = { x: c.x, z: c.z }; c.flying = false; const st = calcStats(c); c.hp = st.hp; c.fd = st.fd * 0.5; c.st = st.st;
    const oldId = c.id; this.list.delete(oldId); c.id = 't' + uid(8); this.list.set(c.id, c); G.game.netCreatureGone(oldId); G.game.saveSoon();
    G.game.tribeLog('tame', `🎉 ${G.game.nameOf(c.owner)} が ${s.n}（Lv${c.lv}）のテイムに成功！ 効率 ${Math.round(tm.eff * 100)}%`);
    this.awardXp(c.owner, (s.xp + c.lv) * 3); G.game.sendTo(c.owner, { t: 'tamed', sp: c.sp, id: c.id });
    c.dirty = true; this.saveTame(c, true);
  }
  tickTame(c, dt, st) {
    const s = sx(c);
    // 食事
    const drain = st.fd / (c.baby ? 1800 : 7200); c.fd -= drain * dt;
    if (c.fd < st.fd * 0.85) { const f = this.bestFood(c); if (f) { const it = item(f.id); const v = it.kib ? FOODVAL.kib : it.berry ? FOODVAL.berry : FOODVAL[f.id] || 20; c.fd = Math.min(st.fd, c.fd + v * (c.baby ? 3 : 1)); if (this.isFav(c, f.id)) c.hp = Math.min(st.hp, c.hp + st.hp * 0.06); Inv.removeStack(c.inv, f.u, 1); c.dirty = true; } }
    // 好物：持ち物に入っていると、体力が減ったとき勝手に食べて回復する
    c.favT = (c.favT || 0) - dt;
    if (c.favT <= 0 && c.hp < st.hp * 0.75 && c.fd > 0) { c.favT = 4; const f = c.inv.find(x => this.isFav(c, x.id)); if (f) { c.hp = Math.min(st.hp, c.hp + st.hp * 0.12); c.fd = Math.min(st.fd, c.fd + 30); Inv.removeStack(c.inv, f.u, 1); c.dirty = true; c.healFx = G.t; } }
    // 餓死：満腹度が少なくなると飼い主に通知
    const fp = c.fd / st.fd;
    if (fp < 0.12 && !c.hungryW) { c.hungryW = 1; this.ownerAlert(c, `🍖 ${c.name || s.n} がお腹を空かせています！ 持ち物に食料を入れてあげよう`); }
    if (c.fd <= 0 && c.hungryW < 2) { c.hungryW = 2; this.ownerAlert(c, `⚠️ ${c.name || s.n}（${s.n}）が飢えて体力が減っています！ このままだと餓死します`, true); }
    if (fp > 0.25) c.hungryW = 0;
    if (c.fd <= 0) { c.fd = 0; c.hp -= st.hp * (c.baby ? 0.01 : 0.004) * dt; if (c.hp <= 0) { this.die(c, null, '飢え'); return; } }
    else if (c.hp < st.hp) c.hp = Math.min(st.hp, c.hp + st.hp * 0.003 * dt);
    // 重量：能力値（重量）を超えると動けない
    c.wtT = (c.wtT || 0) - dt; if (c.wtT <= 0) { c.wtT = 0.5; c.invW = crWeight(c); const ow = c.invW > st.wt; if (ow && !c.owW) this.ownerAlert(c, `🏋️ ${c.name || s.n} の持ち物が重すぎて動けません（${Math.round(c.invW)}/${Math.round(st.wt)}）`); c.owW = ow; }
    if (c.st < st.st && !c.rider) c.st = Math.min(st.st, c.st + st.st * 0.05 * dt);
    // ダエオドン：満腹度を消費して周囲の仲間の恐竜を回復
    if (s.heal && !c.baby && c.fd > st.fd * 0.1 && (c.healT = (c.healT || 0) + dt) > 1) {
      c.healT = 0; let used = 0;
      for (const o of this.list.values()) { if (o === c || !o.tamed || o.dead || Math.hypot(o.x - c.x, o.z - c.z) > 16) continue; const os = calcStats(o); if (o.hp >= os.hp) continue; const h = Math.min(os.hp - o.hp, os.hp * 0.01 + 5); o.hp += h; used += h * 0.15; o.dirty = true; }
      if (used) { c.fd = Math.max(0, c.fd - used); c.dirty = true; }
    }
    Inv.spoilTick(c.inv, dt * 0.5);
    // 赤ちゃん
    if (c.baby) {
      const b = c.baby, mt = MAT_TIME[s.egg || 'n'] / G.BREED_MULT; b.mat = Math.min(1, b.mat + dt / mt);
      b.impT -= dt; if (b.impT <= 0 && !b.want && b.imp < 1) { b.want = pick(['cuddle', 'cuddle', 'kibble', 'walk']); b.walk = 0; G.game.sendTo(c.owner, { t: 'note', m: `🍼 ${c.name} が「${{ cuddle: 'なでて', kibble: 'キブルがほしい', walk: '散歩したい' }[b.want]}」と言っている` }); c.dirty = true; }
      if (b.want === 'walk' && c.cmd === 'follow' && c.spdNow > 1) { b.walk += c.spdNow * dt; if (b.walk > 120) this.imprintDone(c); }
      if (b.mat >= 1) { c.imp = b.imp; c.baby = null; G.game.sendTo(c.owner, { t: 'note', m: `🦖 ${c.name} が成体になった！（刷り込み ${Math.round(c.imp * 100)}%）` }); }
      c.dirty = true;
    }
    // 交配
    if (c.mateCd > 0) c.mateCd -= dt;
    if (c.gest > 0) { c.gest -= dt; if (c.gest <= 0) this.birth(c); }
    if (c.mate && !c.baby && c.sex === 'F' && c.mateCd <= 0 && c.gest <= 0) {
      const m = this.findMate(c); if (m) { c.mateP += dt / 25; if (Math.random() < dt * 2) G.fx && G.fx.hearts(c); if (c.mateP >= 1) { c.mateP = 0; c.mateCd = 900 / G.BREED_MULT; if (s.egg) this.layFertilized(c, m); else { c.gest = 300 / G.BREED_MULT; c.pf = this.childData(c, m); G.game.sendTo(c.owner, { t: 'note', m: `🤰 ${c.name} が妊娠した` }); } } c.dirty = true; }
      else c.mateP = Math.max(0, c.mateP - dt / 50);
    }
    // 無精卵
    if (s.egg && c.sex === 'F' && !c.baby && c.layEggs) { c.eggCd -= dt; if (c.eggCd <= 0) { c.eggCd = rnd(500, 900); G.build.dropItems(c.x, c.y, c.z, [Inv.newStack(EGG_ITEM[s.egg], 1)], 'item'); } }
    if (c.dirty) this.saveTame(c);
  }
  imprintDone(c) { const b = c.baby; if (!b || !b.want) return; b.imp = Math.min(1, b.imp + 1 / 6); b.want = null; b.impT = (MAT_TIME[sx(c).egg || 'n'] / G.BREED_MULT) / 7; c.dirty = true; G.game.sendTo(c.owner, { t: 'note', m: `💗 刷り込み ${Math.round(b.imp * 100)}%` }); }
  // 好物＝テイムに一番効く食べ物（その恐竜に合うキブル、草食はメホベリー、肉食は霜降り肉）
  isFav(c, id) { return canEat(c.sp, id, ITEMS, c) && id !== 'wyv_milk' && tameFoodValue(c.sp, id, ITEMS) >= 2.5; }
  ownerAlert(c, m, log) { if (!c.owner) return; if (log) G.game.tribeLog('starve', m); else G.game.sendTo(c.owner, { t: 'note', m }); }
  bestFood(c) { let best = null, bv = -Infinity; for (const it of c.inv) { if (!canEat(c.sp, it.id, ITEMS, c)) continue; const v = item(it.id).kib ? -1e12 : -(it.s ?? 1e6); if (v > bv) { bv = v; best = it; } } return best; }
  findMate(c) { for (const o of this.list.values()) if (o !== c && o.tamed && o.sp === c.sp && o.sex === 'M' && o.mate && !o.baby && !o.dead && !o.ko && Math.hypot(o.x - c.x, o.z - c.z) < 6 + sx(c).r * 2) return o; return null; }
  childData(mo, fa) {
    const w = {}; let mut = (mo.mut || 0) + (fa.mut || 0) > 40 ? 0 : 0; const col = [...mo.col];
    for (const k of ['hp', 'st', 'fd', 'wt', 'me']) { const a = mo.w[k] || 0, b = fa.w[k] || 0; w[k] = Math.random() < 0.55 ? Math.max(a, b) : Math.min(a, b); }
    for (let r = 0; r < 2; r++) if (Math.random() < 0.025 * 2) { const k = pick(['hp', 'st', 'fd', 'wt', 'me']); w[k] += 2; const ci = rndi(0, 2); col[ci] = pick(PALETTE); mut++; }
    for (let i = 0; i < 3; i++) if (Math.random() < 0.5) col[i] = fa.col[i];
    let lv = 1; for (const k in w) lv += w[k];
    return { sp: mo.sp, w, col, lv, mut: (mo.mut || 0) + (fa.mut || 0) + mut, owner: mo.owner, newMut: mut > 0 };
  }
  layFertilized(mo, fa) {
    const d = this.childData(mo, fa); const id = 'e' + uid(8);
    const e = { id, ...d, x: mo.x + rnd(-1, 1), y: G.world.groundH(mo.x, mo.z), z: mo.z + rnd(-1, 1), inc: 0, hp: 1, size: sx(mo).egg };
    e.y = Math.max(e.y, G.build.groundAt(e.x, e.z, mo.y + 1));
    this.eggs.set(id, e); G.game.netEgg(e); G.game.sendTo(mo.owner, { t: 'note', m: `🥚 ${mo.name} が受精卵を産んだ！${d.newMut ? '（突然変異！）' : ''}` });
  }
  tickEgg(e, dt) {
    const S0 = SPECIES[e.sp] || {}, hot = !!S0.incub, T = G.world.temperature(e.x, e.y, e.z, G.game.dayHeat()) + (hot ? G.build.eggHeat(e.x, e.y, e.z) : G.build.heatAt(e.x, e.y, e.z, null));
    const [lo, hi] = S0.incub || [18, 36]; const ok = T >= lo && T <= hi; e.temp = T;
    if (ok) e.inc += dt / (MAT_TIME[e.size || 'm'] * 0.12 / G.BREED_MULT); else if (!hot || T > hi) e.hp -= dt / (hot ? 150 : 240); // ワイバーンの卵：低すぎると止まるだけ、高すぎると傷む
    e.dirtyT = (e.dirtyT || 0) + dt; if (e.dirtyT > 3) { e.dirtyT = 0; G.game.netEgg(e); }
    if (e.hp <= 0) { this.eggs.delete(e.id); G.game.netEgg(e, true); G.game.sendTo(e.owner, { t: 'note', m: `卵が温度管理に失敗して駄目になった…（${lo}〜${hi}℃が必要）` }); return; }
    if (e.inc >= 1) { this.eggs.delete(e.id); G.game.netEgg(e, true); this.hatch(e); }
  }
  hatch(e) {
    const s = SPECIES[e.sp]; const c = this.make(e.sp, e.x, e.z, { tamed: true, owner: e.owner, lv: e.lv, w: e.w, col: e.col, mut: e.mut, name: `赤ちゃん${s.n}`, cmd: 'follow', baby: { mat: 0, imp: 0, impT: 60, want: null } });
    c.fd = calcStats(c).fd * 0.3; c.y = e.y; G.game.tribeLog('birth', `🐣 ${G.game.nameOf(c.owner)}の ${s.n} の赤ちゃんが生まれた！ 食料をインベントリに入れてあげよう`); c.dirty = true; this.saveTame(c, true);
  }
  birth(mo) { const d = mo.pf; if (!d) return; mo.pf = null; this.hatch({ ...d, x: mo.x + 1, y: mo.y, z: mo.z + 1 }); }
  // ---------- AI ----------
  // 索敵：生き物ごとの気づく距離。しゃがむ・背後から近づくと気づかれにくい。近さと相手の弱り具合で獲物を選ぶ
  nearestPlayerTarget(c, range) {
    let best = null, bs = 1e9; const s = sx(c), fx = Math.sin(c.ry || 0), fz = Math.cos(c.ry || 0);
    for (const p of G.game.playerPositions()) {
      if (p.dead || p.area !== c.area) continue; const dx = p.x - c.x, dz = p.z - c.z, d = Math.hypot(dx, dz); if (d >= range) continue;
      if (s.swim && !p.inWater) continue;
      if (!s.swim && !s.amph && !s.fly && p.inWater && !p.mt && G.world.terrainH(p.x, p.z) < -2.5) continue; // 深い水の中までは追えない
      const behind = (dx * fx + dz * fz) / (d || 1) < -0.25;
      if (p.crouch && d > range * (behind ? 0.28 : 0.45)) continue;
      if (behind && d > range * 0.62) continue;
      let tgt = { k: 'p', id: p.code }; if (p.mt) { const m = this.get(p.mt); if (m) tgt = { k: 'c', id: m.id }; }
      const sc = d * (0.55 + 0.45 * (p.hpf ?? 1));
      if (sc < bs) { bs = sc; best = tgt; }
    }
    return best;
  }

  targetPos(t) {
    if (!t) return null;
    if (t.k === 'p') { const p = G.game.playerPositions().find(q => q.code === t.id); return p && !p.dead ? { x: p.x, y: p.y, z: p.z, r: 0.4 } : null; }
    const o = this.get(t.id); return o && !o.dead ? { x: o.x, y: o.y, z: o.z, r: sx(o).r * this.scaleOf(o), c: o } : null;
  }
  think(c, players, st) {
    const s = sx(c);
    if (c.tamed) {
      // 攻撃性
      if (c.target) { const tp = this.targetPos(c.target); if (!tp || (tp.c && tp.c.tamed && !c.boss) || Math.hypot(tp.x - c.x, tp.z - c.z) > 60) c.target = null; }
      if (!c.target && c.aggr === 'aggressive') { let best = null, bd = 18; for (const o of this.list.values()) { if (o.tamed || o.dead || o.ko || o.area !== c.area) continue; const d = Math.hypot(o.x - c.x, o.z - c.z); if (d < bd && (sx(o).temper === 'aggressive' || o.boss)) { bd = d; best = o; } } if (best) c.target = { k: 'c', id: best.id }; }
      if (!c.target) c.atkOrder = false;
      if (c.aggr === 'passive' && !c.atkOrder) c.target = null;
      if (c.target) { c.state = 'chase'; return; }
      if (c.cmd === 'follow') { const own = players.find(p => p.code === c.follow); if (own && !own.dead) { const d = Math.hypot(own.x - c.x, own.z - c.z), fd = 3 + s.r * this.scaleOf(c) * 2; if (d > fd) { c.goal = { x: own.x, z: own.z }; c.state = d > 15 ? 'run' : 'walk'; if (d > 250 && own.area === c.area) { c.x = own.x + rnd(-3, 3); c.z = own.z + rnd(-3, 3); c.y = G.world.groundH(c.x, c.z) + (s.fly ? 2 : 0); } } else c.state = 'idle'; return; } }
      if (c.cmd === 'wander') { this.wander(c, 25); return; }
      c.state = 'idle'; return;
    }
    // 野生
    if (c.fedT > 0) c.fedT -= 0.3; if (c.fledOnce && c.hp > st.hp * 0.5) c.fledOnce = false;
    const night = G.game.night || 0, noct = NOCT.has(c.sp), nightMul = noct ? (night > 0.6 ? 1.6 : 0.6) : night > 0.75 ? 0.85 : 1;
    if (c.target) {
      const tp = this.targetPos(c.target); const leash = c.rage > 0 ? 1e9 : c.area === 's' ? (c.vr || c.abyss ? 260 : 90) : 35; if (c.rage > 0) c.rage -= 0.3;
      // 追跡をあきらめる：遠くまで逃げ切られた・深い水や崖の上で届かない状態が数秒続く
      if (tp) { const d = Math.hypot(tp.x - c.x, tp.z - c.z), far = d > Math.max(40, (16 + s.r * 5) * 2.2), wet = !s.swim && !s.amph && !s.fly && G.world.terrainH(tp.x, tp.z) < -2.5, high = !s.fly && (tp.y || 0) - c.y > 6 + s.h * 0.5;
        c.lostT = (far || wet || high) && !(c.rage > 0) ? (c.lostT || 0) + (c.vr || c.abyss ? 0.12 : 0.3) : 0; }
      if (!tp || c.lostT > 4 || Math.hypot(c.x - c.home.x, c.z - c.home.z) > leash || (s.swim && c.target.k === 'p' && !(players.find(p => p.code === c.target.id) || {}).inWater)) { c.target = null; c.lostT = 0; c.state = 'return'; c.goal = { ...c.home }; }
    }
    if (c.fleeT > 0) { c.fleeT -= 0.3; c.state = 'flee'; return; }
    if (s.temper === 'skittish' && !c.target) { for (const p of players) { if (p.area !== c.area || p.dead) continue; if (Math.hypot(p.x - c.x, p.z - c.z) < 11 && !p.crouch) { c.fleeFrom = { x: p.x, z: p.z }; c.fleeT = 5; c.state = 'flee'; return; } } }
    // 食事：仕留めた獲物や見つけた死体のところへ行って食べ、体力を回復。食べ終わると満腹でしばらくおとなしい
    if (c.eatAt && !c.target) {
      const d = Math.hypot(c.eatAt.x - c.x, c.eatAt.z - c.z);
      if (d > 2.2 + s.r * this.scaleOf(c)) { c.goal = { x: c.eatAt.x, z: c.eatAt.z }; c.state = SCAV.has(c.sp) ? 'run' : 'walk'; if ((c.eatGo = (c.eatGo || 0) + 0.3) > 40) c.eatAt = null; return; }
      c.state = 'idle'; c.goal = null; c.graze = 0.6; c.eating = true; c.eatT -= 0.3; c.hp = Math.min(st.hp, c.hp + st.hp * 0.025);
      if (c.eatT <= 0) { c.eatAt = null; c.eating = false; c.eatGo = 0; c.fedT = 150; } return;
    }
    if (s.temper === 'aggressive' && !c.target) { c.target = this.nearestPlayerTarget(c, (16 + s.r * 5 + (c.alpha ? 15 : 0) + (c.packLead ? 8 : 0)) * (c.fedT > 0 ? 0.35 : 1) * nightMul * (c.vr || c.abyss ? 1.9 : 1));
      // 肉食の野生恐竜は他の恐竜（テイム済みも）を狩る（満腹のあいだは狩らない）
      if (!c.target && s.diet === 'carn' && !(c.fedT > 0) && Math.random() < 0.12 * nightMul) { let best = null, bd = 26 + s.r * 4; for (const o of this.list.values()) { if (o === c || o.dead || o.ko || o.area !== c.area || o.sp === c.sp || o.boss) continue; const os = sx(o); if (!(o.tamed || (os.diet === 'herb' && os.r * this.scaleOf(o) < s.r * this.scaleOf(c) * 1.4) || (os.diet === 'carn' && os.r * this.scaleOf(o) < s.r * this.scaleOf(c) * 0.6))) continue; const d = Math.hypot(o.x - c.x, o.z - c.z); if (d < bd) { bd = d; best = o; } } if (best) c.target = { k: 'c', id: best.id }; } }
    if (s.temper === 'territorial' && !c.target) { for (const p of players) { if (p.area !== c.area || p.dead) continue; if (Math.hypot(p.x - c.x, p.z - c.z) < 5 + s.r * 2) { c.target = p.mt ? { k: 'c', id: p.mt } : { k: 'p', id: p.code }; c.calmT = 10; break; } } }
    if (c.calmT != null) { c.calmT -= 0.3; if (c.calmT <= 0) { c.calmT = null; c.target = null; } }
    if (c.target) { if (!c.hadTarget && !c.tamed && s.diet !== 'herb' && s.r * this.scaleOf(c) >= 0.7 && !(c.roarCd > 0)) { c.roarT = 1.4; c.roarCd = 25; c.roarFlag = true; this.roarSnd(c); } c.hadTarget = true; c.state = 'chase'; return; }
    c.hadTarget = false;
    if (c.state === 'return' && Math.hypot(c.x - c.home.x, c.z - c.home.z) > 6) return;
    if (c.herd) { const L = this.get(c.herd); if (L && !L.dead && !L.tamed && L.area === c.area) { c.home = { x: L.x, z: L.z }; if (L.fleeT > 0 && !(c.fleeT > 0)) { c.fleeT = L.fleeT; c.fleeFrom = L.fleeFrom; } if (L.sleeping && !c.sleeping && Math.random() < 0.3) { c.sleeping = true; c.sleepT = 2; return; } } else c.herd = null; }
    if (c.state === 'idle' && s.diet === 'herb' && !s.fly && !s.swim && Math.random() < 0.25) c.graze = rnd(3, 8);
    if (((G.game.night > 0.75 && !noct && s.temper !== 'aggressive') || (noct && night < 0.3)) && c.state === 'idle' && !s.fly && !s.swim && c.area === 's' && Math.random() < 0.08) { let near = false; for (const p of players) if (Math.hypot(p.x - c.x, p.z - c.z) < 25) near = true; if (!near) { c.sleeping = true; c.sleepT = 2; return; } }
    if (c.graze > 0) { c.state = 'idle'; c.goal = null; return; }
    this.wander(c, c.herd ? 10 : c.area === 's' ? 45 : 14);
  }
  wander(c, r) {
    if (c.state === 'wander' && c.goal && Math.hypot(c.goal.x - c.x, c.goal.z - c.z) > 2) return;
    if (Math.random() < 0.35) { c.state = 'idle'; c.goal = null; return; }
    for (let k = 0; k < 6; k++) { const gx = c.home.x + rnd(-r, r), gz = c.home.z + rnd(-r, r); if (this.okPos(c, gx, gz)) { c.goal = { x: gx, z: gz }; c.state = 'wander'; return; } }
  }
  okPos(c, x, z) {
    const s = sx(c), W = G.world; const zone = W.zoneAt(x, z);
    if (zone && zone.kind === 'cave') return !W.caveSolid(zone, x, z);
    if (zone) return true; const h = W.terrainH(x, z);
    if (s.swim) return h < -5; if (s.fly) return true; if (s.amph) return h > -15; return h > -1.5 || c.tamed;
  }
  move(c, dt, st) {
    const s = sx(c), W = G.world; const scale = this.scaleOf(c);
    let tx = null, tz = null, spd = 0, wantY = null;
    if (c.state === 'chase' && c.target) {
      const tp = this.targetPos(c.target); if (tp) {
        tx = tp.x; tz = tp.z; spd = s.spd[1] * st.sp * (c.baby ? 0.6 : 1); const d = Math.hypot(tp.x - c.x, tp.z - c.z); const reach = s.atk.r * scale + (tp.r || 0.5);
        if (s.fly) wantY = tp.y + 1.5;
        if (s.swim && tp.y > SEA - 0.5) wantY = SEA - 1.5;
        if (d < reach * 0.8) spd = 0;
        if (d < reach + 0.5 && c.atkCd <= 0 && Math.abs((tp.y || 0) - c.y) < reach + s.h * scale) this.attack(c, tp, st);
        if (s.atk.spit && d > reach + 2 && d < 22 && c.atkCd <= 0 && Math.random() < 0.5) this.spit(c, tp, st);
        // 構造物に阻まれたら壊す
        if (c.stuckT > 1.5 && !c.tamed) { const sid = G.build.blockingStruct(c, tp); if (sid) G.build.damage(sid, s.me * st.me * 2, s.r * scale); c.stuckT = 0; }
      }
    } else if (c.state === 'flee') { const f = c.fleeFrom || c.home; const dx = c.x - f.x, dz = c.z - f.z, l = Math.hypot(dx, dz) || 1; tx = c.x + dx / l * 10; tz = c.z + dz / l * 10; spd = s.spd[1] * st.sp; if (!this.okPos(c, tx, tz)) { tx = c.x - dz / l * 10; tz = c.z + dx / l * 10; } }
    else if ((c.state === 'wander' || c.state === 'walk' || c.state === 'run' || c.state === 'return') && c.goal) { tx = c.goal.x; tz = c.goal.z; spd = c.state === 'run' || c.state === 'return' ? s.spd[1] * 0.75 * st.sp : s.spd[0] * st.sp; if (Math.hypot(tx - c.x, tz - c.z) < 1.5) { c.goal = null; if (c.state !== 'return') c.state = 'idle'; else c.state = 'idle'; spd = 0; } }
    // ARK式スタミナ：走る・飛ぶと減り、0で息切れ（歩きのみ／飛行生物は着地して休む）
    if (!c.rider) {
      const run = spd > s.spd[0] * st.sp * 1.25, air = s.fly && c.flying;
      if (run) c.st -= st.st / (s.boss ? 400 : 30) * dt; if (air) c.st -= st.st / (c.tamed ? 120 : 75) * dt;
      if (!run && !air) c.st = Math.min(st.st, c.st + st.st / 18 * dt);
      if (c.st <= 0) { c.st = 0; if (!c.exh) { c.exh = true; if (air && c.tamed) G.game.broadcastNote(`😮‍💨 ${c.name || s.n} が疲れて地上に降りた`, c.x, c.z); } }
      if (c.exh && c.st >= st.st * (s.fly ? 0.7 : 0.35)) c.exh = false;
      if (c.exh) { spd = Math.min(spd, s.spd[0] * st.sp); if (s.fly) { c.flying = false; wantY = null; } }
    }
    spd *= spdMul(c); if (c.leapT > G.t) { spd = c.leapSpd; tx = null; } // 水辺のスピノ・飛びかかり・突進
    if (c.bolaT > 0 || c.roarT > 0.3 || c.sleeping || (c.tamed && c.owW)) spd = 0;
    // 旋回と移動
    if (tx != null && spd > 0) { const want = Math.atan2(tx - c.x, tz - c.z); c.ry += angDiff(c.ry, want) * Math.min(1, dt * 4 / Math.sqrt(scale * s.r)); }
    else if (tx != null && c.state === 'chase') { const want = Math.atan2(tx - c.x, tz - c.z); c.ry += angDiff(c.ry, want) * Math.min(1, dt * 5); }
    const fx = Math.sin(c.ry), fz = Math.cos(c.ry);
    const heavy = Math.sqrt(Math.max(1, s.h * scale / 2.5)); // 大きいほど加速・減速がゆっくり
    c.vx += (fx * spd - c.vx) * Math.min(1, dt * 3 / heavy); c.vz += (fz * spd - c.vz) * Math.min(1, dt * 3 / heavy);
    const ox = c.x, oz = c.z; let nx = c.x + c.vx * dt, nz = c.z + c.vz * dt;
    if (!this.okPos(c, nx, nz) && !c.tamed) { nx = c.x; nz = c.z; c.vx *= -0.5; c.vz *= -0.5; c.goal = null; c.state = 'idle'; }
    c.x = nx; c.z = nz;
    const pos = { x: c.x, y: c.y, z: c.z }; W.collide(pos, s.r * scale * 0.6, s.r * scale); G.build.collide(pos, s.r * scale * 0.6, c.y + 0.3, c.y + s.h * scale, c.tamed);
    this.separate(c, pos, s.r * scale * 0.7); c.x = pos.x; c.z = pos.z;
    const moved = Math.hypot(c.x - ox, c.z - oz); c.spdNow = moved / Math.max(dt, 1e-3);
    c.stuckT = spd > 1 && moved < spd * dt * 0.25 ? (c.stuckT || 0) + dt : 0;
    // 高さ
    const gnd = Math.max(W.groundH(c.x, c.z), G.build.groundAt(c.x, c.z, c.y + 1));
    if (s.fly && c.bolaT > 0) { c.flying = false; c.vy = (c.vy || 0) - 18 * dt; c.y = Math.max(gnd, c.y + c.vy * dt); if (c.y <= gnd) c.vy = 0; } // ボーラで墜落
    else if (s.fly && !c.exh && (c.flying || !c.tamed)) { if (!c.tamed) c.flying = true;
      const zone = W.zoneAt(c.x, c.z); const cruise = zone ? gnd + 3 : gnd + 22 + Math.sin(c.x * 0.01 + c.z * 0.01) * 6;
      const ty = wantY != null ? wantY : c.state === 'idle' && c.tamed ? gnd : cruise; c.y += (ty - c.y) * Math.min(1, dt * 1.2); if (c.y < gnd) c.y = gnd;
      if (zone && zone.kind === 'cave') c.y = Math.min(c.y, zone.y + zone.height - 1.5);
    } else if (s.fly && c.exh && c.y > gnd + 0.3) { c.y = Math.max(gnd, c.y - 6 * dt); c.vy = 0; } // 疲れた飛行生物は滑空して着地
    else if (s.swim) { const fl = W.terrainH(c.x, c.z) + 1; const ty = wantY != null ? wantY : SEA - 3 - Math.sin(c.x * 0.05) * 1.5; c.y += (clamp(ty, fl, SEA - 1.2) - c.y) * Math.min(1, dt * 2); c.swimming = true; }
    else {
      c.vy -= 22 * dt; c.y += c.vy * dt; const depth = W.zoneAt(c.x, c.z) ? 0 : SEA - W.terrainH(c.x, c.z);
      if (depth > s.h * scale * 0.7) { c.y = Math.max(c.y, SEA - s.h * scale * 0.6); c.vy = Math.max(0, c.vy); c.swimming = true; } else c.swimming = false;
      if (c.y <= gnd) { c.y = gnd; c.vy = 0; }
    }
  }
  separate(c, pos, r) {
    for (const o of this.list.values()) { if (o === c || o.dead || o.area !== c.area) continue; const dx = pos.x - o.x, dz = pos.z - o.z; if (Math.abs(dx) > 12 || Math.abs(dz) > 12) continue; const orr = sx(o).r * this.scaleOf(o) * 0.7, d = Math.hypot(dx, dz), m = r + orr; if (d < m && d > 1e-3) { const push = (m - d) * (orr / (r + orr)); pos.x += dx / d * push; pos.z += dz / d * push; } }
  }
  pushOut(p, r) { // プレイヤーを生物から押し出す
    for (const o of this.list.values()) { if (o.dead || o.rider === G.code) continue; const dx = p.x - o.x, dz = p.z - o.z; if (Math.abs(dx) > 15 || Math.abs(dz) > 15) continue; const sc = this.scaleOf(o), orr = sx(o).r * sc * 0.7; if (p.y > o.y + sx(o).h * sc || p.y + 1.8 < o.y) continue; const d = Math.hypot(dx, dz), m = r + orr; if (d < m && d > 1e-3) { p.x = o.x + dx / d * m; p.z = o.z + dz / d * m; } }
  }
  attack(c, tp, st) {
    const s = sx(c); c.atkCd = s.atk.cd * (c.alpha ? 0.8 : 1); c.atkT = 0.45; c.atkFlag = true;
    let dmg = s.me * st.me * rnd(0.85, 1.15) * (c.packLead ? 1.3 : c.packBuff ? 1.15 : 1) * dmgMul(c); if (c.baby) dmg *= 0.3; // 群れのボーナス・固有能力
    const t = c.target; if (!t) return;
    { const sz = s.r * this.scaleOf(c); if (sz > 1.4 && G.audio && G.audio.play3d) G.audio.play3d('swoosh', c.x, c.y + sz * 0.5, c.z, Math.min(1.3, sz * 0.25), 1); }
    if (c.vr) dmg *= 1.45;
    if (s.atk.breath && (c.brCd || 0) <= 0 && Math.hypot(tp.x - c.x, tp.z - c.z) < 26) { c.fireT = 1.5; c.brCd = 6 + Math.random() * 3; c.breathK = s.atk.breath; }
    if (s.atk.aoe || s.boss) { this.aoe(c, tp.x, tp.z, (s.atk.aoe || 4) * this.scaleOf(c) * 0.5 + 2, dmg); return; }
    this.dealTo(c, t, dmg, (s.atk.tor || 0) + (s.atk.shock || 0), s.atk.shock ? 'shock' : s.atk.acid ? 'acid' : c.vr ? 'poison' : onBite(c, t));
  }
  aoe(c, x, z, r, dmg, fx = null, tor = 0) {
    for (const p of G.game.playerPositions()) if (!p.dead && !p.mt && p.area === c.area && Math.hypot(p.x - x, p.z - z) < r + 0.5) this.dealTo(c, { k: 'p', id: p.code }, dmg, tor, fx);
    for (const o of this.list.values()) if (o !== c && !o.dead && o.area === c.area && (c.tamed ? !o.tamed : (o.tamed || o.rider)) && Math.hypot(o.x - x, o.z - z) < r + sx(o).r * this.scaleOf(o)) this.damage(o, dmg, 0, { cr: c.id });
  }
  dealTo(c, t, dmg, tor, fx = null) {
    const s = sx(c); const nm = this.label(c);
    if (t.k === 'p') { if (t.id === G.code) { G.player.hurt(dmg, tor, nm); if (fx) G.player.addFx(fx); } else G.game.sendTo(t.id, { t: 'dmg', a: dmg, tor, n: nm, fx }); if (!c.tamed) this.defendOwner(t.id, c); }
    else { const o = this.get(t.id); if (o) { this.damage(o, dmg, tor, { cr: c.id }); this.bloodAt(o, c, dmg); } }
  }
  // 飼い主が襲われたら、近く（35m）にいるその人の恐竜だけが攻撃した相手に向かう（「受動」は何もしない）
  defendOwner(code, attacker) {
    for (const o of this.list.values()) {
      if (!o.tamed || o.dead || o.ko || o.rider || o.baby || o.aggr === 'passive' || o.owner !== code || o.area !== attacker.area) continue;
      if (o.target && o.target.k === 'c' && o.target.id === attacker.id) continue;
      if (Math.hypot(o.x - attacker.x, o.z - attacker.z) < 35) { o.target = { k: 'c', id: attacker.id }; o.defending = true; }
    }
  }
  linkPack(c, tgt) {
    for (const o of this.list.values()) { if (o === c || o.sp !== c.sp || o.tamed || o.dead || o.ko || o.area !== c.area || o.target || o.fleeT > 0) continue; if (Math.hypot(o.x - c.x, o.z - c.z) < 26) { o.target = { ...tgt }; o.calmT = 15; } }
  }
  // 群れ（3頭以上）の中で一番レベルの高い1頭がリーダー：赤いオーラをまとい、群れ全体の攻撃力が上がる
  packTick() {
    const groups = new Map();
    for (const c of this.list.values()) { c.packLead = false; c.packBuff = false; }
    for (const c of this.list.values()) { if (c.tamed || c.dead || !c.herd) continue; const L = this.get(c.herd); if (!L || L.dead || L.tamed || Math.hypot(L.x - c.x, L.z - c.z) > 40) continue; if (!groups.has(L.id)) groups.set(L.id, [L]); groups.get(L.id).push(c); }
    for (const all of groups.values()) { if (all.length < 3 || sx(all[0]).temper === 'passive') continue; const top = all.reduce((a, b) => b.lv > a.lv ? b : a); top.packLead = true; for (const m of all) m.packBuff = true; }
  }
  // 野生の巣：卵を産む群れの近くにときどき巣ができる。卵を取ると親たちが遠くからでも一斉に襲ってくる
  nestTick() {
    let n = 0; for (const d of G.build.drops.values()) if (d.kind === 'nest') n++; if (n >= 10) return;
    for (const c of this.list.values()) { if (c.tamed || c.dead || c.baby || c.area !== 's' || !NEST.has(c.sp) || !c.herd || Math.random() > 0.02) continue; const s = sx(c); if (!s.egg) continue;
      const x = c.x + rnd(-4, 4), z = c.z + rnd(-4, 4); if (G.world.terrainH(x, z) < 1) continue;
      G.build.dropItems(x, c.y, z, [Inv.newStack(EGG_ITEM[s.egg], rndi(1, 3))], 'nest', s.n + 'の巣'); const id = [...G.build.drops.keys()].pop(); const d = G.build.drops.get(id); if (d) { d.sp = c.sp; d.exp = G.game.now() + 1200000; G.net.db.update(G.net.wp('drops/' + id), { sp: c.sp }); } return; }
  }
  eggTheft(e, code) {
    if (SPECIES[e.sp] && SPECIES[e.sp].wyvern) { let n = 0; for (const o of this.list.values()) { if (!sx(o).wyvern || o.tamed || o.dead || o.ko || Math.hypot(o.x - e.x, o.z - e.z) > 650) continue; o.target = { k: 'p', id: code }; o.rage = 160; o.calmT = 160; o.fledOnce = false; n++; }
      G.game.sendTo(code, { t: 'note', m: `⚠️ ワイバーンの卵を奪った！ まわりのワイバーン${n}頭が激怒して、どこまでも追ってくる！` }); return; }
    let n = 0; for (const o of this.list.values()) { if (o.sp !== e.sp || o.tamed || o.dead || o.ko || o.area !== 's' || Math.hypot(o.x - e.x, o.z - e.z) > 110) continue; o.target = { k: 'p', id: code }; o.calmT = 40; o.fledOnce = false; n++; }
    if (n) G.game.sendTo(code, { t: 'note', m: `⚠️ 卵を取ったので、${SPECIES[e.sp].n}の親たちが怒って追ってくる！` });
  }
  // 恐竜同士の戦いの血しぶき（ホストで出して、仲間にも少し間引いて送る）
  bloodAt(o, from, dmg) {
    if (!(dmg > 2)) return; const so = sx(o), sc = this.scaleOf(o); const l = Math.hypot(o.x - from.x, o.z - from.z) || 1; const dir = [(o.x - from.x) / l, 0, (o.z - from.z) / l];
    const p = { x: o.x - dir[0] * so.r * sc * 0.6, y: o.y + so.h * sc * 0.55, z: o.z - dir[2] * so.r * sc * 0.6 }; const big = Math.min(2.2, 0.8 + dmg / 60);
    { const pp = G.player.pos; if (Math.hypot(pp.x - p.x, pp.z - p.z) < 120) G.fx.blood(p, dir, 12, big); }
    if (G.net.room && G.t - (this.bloodNetT || 0) > 0.3) { this.bloodNetT = G.t; G.game.netFx('blood', p, dir.map(v => +v.toFixed(2))); }
  }
  spit(c, tp, st) {
    const s = sx(c); c.atkCd = s.atk.cd * 1.6; c.atkT = 0.4; c.atkFlag = true; const sc = this.scaleOf(c);
    const o = { x: c.x + Math.sin(c.ry) * s.r * sc, y: c.y + s.h * sc * 0.7, z: c.z + Math.cos(c.ry) * s.r * sc };
    const dx = tp.x - o.x, dy = tp.y + 1 - o.y, dz = tp.z - o.z, l = Math.hypot(dx, dy, dz) || 1;
    G.fx.projectile({ ...o, vx: dx / l * 22, vy: dy / l * 22 + 2, vz: dz / l * 22, g: 6, dmg: s.atk.spit, tor: c.sp === 'dilo' ? 10 : 0, owner: c.id, kind: 'spit', hostile: true, area: c.area });
    G.game.netFx('spit', o, [dx / l * 22, dy / l * 22 + 2, dz / l * 22]);
  }
  // ---------- ダメージ（ホスト） ----------
  hit(id, h) { G.net.ev({ t: 'hit', id, ...h }, (e) => this.applyHit(e)); }
  applyHit(e) {
    const c = this.get(e.id); if (!c || c.dead) return;
    if (e.bola) { const s = sx(c); if ((s.r * this.scaleOf(c) < 1.9 || (s.fly && s.r < 2.5)) && !s.boss && !(c.alpha && s.r > 1.2)) { c.bolaT = s.fly ? 10 : 8; c.target = c.target || (e.from ? { k: 'p', id: e.from } : null); G.game.netFx('bola', { x: c.x, y: c.y, z: c.z }); if (e.from) G.game.sendTo(e.from, { t: 'note', m: `🪀 ${s.n} をボーラで拘束した！${s.fly ? '（墜落）' : ''}` }); } else if (e.from) G.game.sendTo(e.from, { t: 'note', m: `🪀 ${s.n} は大きすぎてボーラが効かない` }); return; }
    this.damage(c, e.dmg || 0, e.tor || 0, { p: e.from, fx: e.fx, fz: e.fz });
  }
  damage(c, dmg, tor, src) {
    if (c.dead) return; const s = sx(c), st = calcStats(c);
    if (src.p && c.tamed && !c.boss) return; // 味方の恐竜は攻撃しない
    if (src.cr) { const a = this.get(src.cr); if (a && a.tamed && c.tamed) return; }
    if (c.packLead) dmg *= 0.8; // 群れのリーダーは打たれ強い
    { let ax = src.fx, az = src.fz; if (ax == null && src.cr) { const a = this.get(src.cr); if (a) { ax = a.x; az = a.z; } } if (ax == null && src.p) { const pl = G.game.playerPositions().find(p => p.code === src.p); if (pl) { ax = pl.x; az = pl.z; } }
      const k = takenMul(c, ax, az); if (k <= 0) return; dmg *= k; } // 正面に強い（トリケラ）・勇気の咆哮・バレルロール
    c.hp -= dmg; c.hitT = 0.25; c.dirty = c.tamed; c.sleeping = false; c.graze = 0; c.lastDmgT = G.t; c.eatAt = null; c.eating = false;
    if (c.ko && c.tame) { c.tame.eff = Math.max(0.1, c.tame.eff - dmg / st.hp * 0.8); }
    if (tor && !c.alpha && (s.tameable || s.wyvern)) { c.tor += tor; if (!c.ko && c.tor >= st.tor && !c.tamed) { c.ko = true; c.tor = st.tor; c.tame = s.wyvern ? null : { prog: 0, eff: 1, eatT: 3, by: src.p }; c.target = null; c.state = 'ko'; c.vx = c.vz = 0; c.flying = false; G.game.broadcastNote(`💤 ${s.n}（Lv${c.lv}）が気絶した！ Eでテイム用の食料を入れよう`, c.x, c.z); } c.tor = Math.min(c.tor, st.tor * 1.05); }
    if (src.p) c.lastHitBy = src.p;
    if (!c.ko) {
      if (c.tamed) {
        // テイム済み：受動以外は襲ってきた野生の恐竜に反撃。騎乗中なら飼い主が襲われた扱いで周りの仲間が助けに来る
        const a = src.cr ? this.get(src.cr) : null;
        if (a && !a.tamed && !a.dead) { if (c.rider) this.defendOwner(c.rider, a); else if (!c.baby && c.aggr !== 'passive' && !c.target) c.target = { k: 'c', id: a.id }; }
      } else if (s.temper === 'passive' || s.temper === 'skittish') { if (src.fx != null) c.fleeFrom = { x: src.fx, z: src.fz }; else { const a = this.get(src.cr); c.fleeFrom = a ? { x: a.x, z: a.z } : c.home; } c.fleeT = 6; c.target = null; }
      else { if (src.p) { const pl = G.game.playerPositions().find(p => p.code === src.p); c.target = pl && pl.mt ? { k: 'c', id: pl.mt } : { k: 'p', id: src.p }; } else if (src.cr) c.target = { k: 'c', id: src.cr }; c.calmT = 15; }
      if (!c.tamed && !c.boss) {
        const ax = src.fx ?? (src.cr ? (this.get(src.cr) || c.home).x : (G.game.playerPositions().find(p => p.code === src.p) || c.home).x), az = src.fz ?? (src.cr ? (this.get(src.cr) || c.home).z : (G.game.playerPositions().find(p => p.code === src.p) || c.home).z);
        // 瀕死・気絶寸前は、好戦的な肉食でも背を向けて逃げ出す
        if ((c.hp < st.hp * 0.16 || c.tor > st.tor * 0.8) && !(c.fledOnce) && c.hp > 0) { c.fledOnce = true; c.fleeFrom = { x: ax, z: az }; c.fleeT = 8; c.target = null; c.calmT = null; }
        // 群れの仲間が攻撃されると、近くの同じ種類も一斉に敵対する
        else if (c.target && s.temper !== 'passive' && s.temper !== 'skittish') this.linkPack(c, c.target);
        else if (s.temper === 'passive' || s.temper === 'skittish') for (const o of this.list.values()) if (o !== c && o.sp === c.sp && !o.tamed && !o.dead && o.area === c.area && Math.hypot(o.x - c.x, o.z - c.z) < 24) { o.fleeFrom = { x: ax, z: az }; o.fleeT = 6; }
      }
    }
    if (c.hp <= 0) this.die(c, src);
  }
  label(c) { const s = sx(c); return c.tamed ? `${G.game.nameOf(c.owner)}の${c.name || s.n}（${s.n} Lv${c.lv}）` : `${c.vr ? '深淵の変異種・' : ''}${c.alpha ? 'アルファ・' : c.packLead ? '群れのリーダー・' : c.vr ? '' : '野生の'}${s.n}（Lv${c.lv}）`; }
  die(c, src, cause) {
    const s = sx(c); if (s.wyvern && c.alpha && !c.tamed) G.build.dropItems(c.x, c.y, c.z, [Inv.newStack('wyv_milk', rndi(10, 16)), Inv.newStack('abyssite', rndi(4, 8))], 'item'); // アルファ・ワイバーンは大量のミルクを落とす
    c.dead = true; c.hp = 0; c.ko = false; c.rider = null; c.deadT = 0; c.target = null; c.vx = c.vz = 0; c.flying = false;
    let tot = 0; for (const [, [a, b]] of Object.entries(s.drop || {})) tot += (a + b) / 2; c.carcass = Math.max(4, Math.round(tot * (c.alpha ? 2 : 1) * this.scaleOf(c) / (s.sc || 1) * 1.2));
    const killer = src && src.p ? src.p : src && src.cr ? (this.get(src.cr) || {}).owner || null : null;
    { const kc = src && src.cr ? this.get(src.cr) : null; // 仕留めた肉食恐竜はその場で獲物を食べる
      if (kc && !kc.tamed && !kc.dead && sx(kc).diet !== 'herb') { kc.eatAt = { x: c.x, z: c.z }; kc.eatT = 9; kc.eatGo = 0; kc.target = null; kc.calmT = null; }
      if (!c.tamed || c.dead) for (const o of this.list.values()) if (SCAV.has(o.sp) && !o.tamed && !o.dead && !o.target && !o.eatAt && o.area === c.area && o !== c && Math.hypot(o.x - c.x, o.z - c.z) < 160) { o.eatAt = { x: c.x + rnd(-2, 2), z: c.z + rnd(-2, 2) }; o.eatT = 12; o.eatGo = 0; } }
    if (killer) {
      this.awardXp(killer, (s.xp + c.lv * 0.6) * (c.alpha ? 4 : 1));
      const drops = []; if (s.trib && (c.alpha || Math.random() < s.trib[1])) drops.push({ id: s.trib[0], q: c.alpha ? 2 : 1 });
      if (c.alpha && !c.tamed) { if (ALPHAS[c.sp]) drops.push({ id: 'st_trophy_' + c.sp, q: 1 }); drops.push({ id: 'ingot', q: rndi(8, 20) }, { id: 'crystal', q: rndi(4, 10) }, { id: 'hide', q: rndi(15, 30) }); }
      if (drops.length) G.game.giveTo(killer, drops, `${s.n}から戦利品`);
      G.game.sendTo(killer, { t: 'kill', sp: c.sp, lv: c.lv });
    }
    if (src && src.cr) { const a = this.get(src.cr); if (a && a.tamed) this.tameXp(a, s.xp * 4 + c.lv); }
    if (c.tamed) {
      const by = src && src.p ? G.game.nameOf(src.p) : src && src.cr ? (this.get(src.cr) ? this.label(this.get(src.cr)) : '何者か') : cause || '不明な原因';
      G.game.tribeLog('cdeath', `☠️ ${G.game.nameOf(c.owner)}の ${c.name}（${s.n} Lv${c.lv}）が ${by} ${cause && !(src && (src.p || src.cr)) ? 'で死亡しました' : 'に殺されました！'}`); G.game.netTameRemove(c.id);
    }
    if (c.alpha && killer && !c.tamed) G.game.tribeLog('alpha', `🏆 ${G.game.nameOf(killer)} が アルファ・${s.n}（Lv${c.lv}）を倒した！`);
    if (s.boss) G.game.bossDefeated(c);
  }
  tameXp(c, n) { c.xp += n; let lvUp = false; while (c.tl < MAX_TAME_LV && c.xp >= tameXpNeed(c.tl)) { c.xp -= tameXpNeed(c.tl); c.tl++; c.pend = (c.pend || 0) + 1; lvUp = true; } if (lvUp) { c.dirty = true; G.game.sendTo(c.owner, { t: 'note', m: `⬆️ ${c.name} がレベルアップ可能になった` }); } }
  awardXp(code, n) { if (!code) return; if (code === G.code) G.player.addXp(n); else G.game.sendTo(code, { t: 'xp', n }); }
  remove(id) { const c = this.list.get(id); this.list.delete(id); G.game.netCreatureGone(id); if (c && c.tamed && !c.dead) G.game.netTameRemove(id); }
  // ---------- 死体の採取 ----------
  harvestCarcass(c, hv, mult, pl) {
    const s = sx(c); const out = []; const sc = this.scaleOf(c) / (s.sc || 1);
    for (const [id, [a, b]] of Object.entries(s.drop || {})) {
      let w = id === 'meat' ? (hv === 'pick' || hv === 'hand' ? 1.3 : 0.6) : id === 'hide' || id === 'pelt' ? (hv === 'axe' ? 1.6 : hv === 'hand' ? 0.4 : 0.7) : id === 'prime' ? 0.35 : 0.8;
      let q = Math.floor(rnd(0, (a + b) / 6 + 1) * w * mult * Math.max(1, sc) * G.HARVEST_MULT); if (q <= 0) continue;
      out.push([id === 'meat' ? 'rawmeat' : id, q]);
    }
    for (const [id, q] of out) pl.give(id, q);
    if (out.length) pl.addXp(0.5);
    G.net.ev({ t: 'carcass', id: c.id, n: 1 }, (e) => this.applyCarcass(e));
  }
  applyCarcass(e) { const c = this.get(e.id); if (!c || !c.dead) return; c.carcass = (c.carcass ?? 10) - e.n; if (c.carcass <= 0) this.remove(c.id); }
  // ---------- 騎乗 ----------
  seatPos(c) { const m = this.modelFor(c, true); const sc = this.scaleOf(c); const st = m.meta.seat; const s = Math.sin(c.ry), co = Math.cos(c.ry); const sy = st[1] * sc - 0.95 + (c.anim ? c.anim.bob || 0 : 0); return { x: c.x + s * st[2] * sc, y: c.y + sy, z: c.z + co * st[2] * sc }; }
  // ---------- 飛行恐竜でつかむ（ARK風：プテラノドン・アルゲンタヴィス・ケツァルコアトルスなど） ----------
  clawPos(f) { const sc = this.scaleOf(f); return { x: f.x + Math.sin(f.ry) * 0.2 * sc, y: f.y + 0.05 * sc, z: f.z + Math.cos(f.ry) * 0.2 * sc }; }
  canCarry(f, o) { const lim = CARRY[f.sp]; if (!lim) return false; if (!o) return true; const so = sx(o); return !so.boss && !o.rider && !o.carry && so.r * this.scaleOf(o) <= lim * this.scaleOf(f) && !so.swim; }
  toggleGrab(f) {
    if (!CARRY[f.sp]) return;
    const guest = G.net.room && !G.net.isHost;
    if (f.carry) { G.net.ev({ t: 'grab', id: f.id, rel: true, from: G.code }, (e) => this.applyGrab(e)); if (guest) f.carry = null; return; }
    const cp = this.clawPos(f), reach = 3 + sx(f).r * this.scaleOf(f); let best = null, bd = reach;
    for (const o of this.list.values()) { if (o === f || o.dead || !this.canCarry(f, o)) continue; const so = sx(o), d = Math.hypot(o.x - cp.x, o.z - cp.z, (o.y + so.h * this.scaleOf(o) * 0.5 - cp.y) * 0.6); if (d < bd) { bd = d; best = { tk: 'c', tid: o.id }; } }
    for (const q of G.game.playerPositions()) { if (q.code === G.code || q.dead || q.mt) continue; const d = Math.hypot(q.x - cp.x, q.z - cp.z, (q.y + 0.9 - cp.y) * 0.6); if (d < bd) { bd = d; best = { tk: 'p', tid: q.code }; } }
    if (!best) { G.ui.notify('🦅 つかめる相手が近くにいない（真上まで近づいて）'); return; }
    G.net.ev({ t: 'grab', id: f.id, ...best, from: G.code }, (e) => this.applyGrab(e)); if (guest) f.carry = { k: best.tk, id: best.tid };
  }
  applyGrab(e) {
    const f = this.get(e.id); if (!f) return;
    if (e.rel) { const k = f.carry; f.carry = null; if (!k) return; if (k.k === 'c') { const o = this.get(k.id); if (o) { o.carriedBy = null; o.vy = 0; } } else G.game.sendTo(k.id, { t: 'dropped' }); G.game.sendTo(e.from, { t: 'note', m: '🦅 放した' }); return; }
    if (f.carry) return;
    if (e.tk === 'c') { const o = this.get(e.tid); if (!o || !this.canCarry(f, o)) return; f.carry = { k: 'c', id: o.id }; o.carriedBy = f.id; o.state = 'idle'; o.target = null; o.goal = null; G.game.sendTo(e.from, { t: 'note', m: `🦅 ${o.tamed ? o.name : sx(o).n} をつかんだ（もう一度で放す）` }); }
    else { f.carry = { k: 'p', id: e.tid }; G.game.sendTo(e.tid, { t: 'grabbed', by: f.id, n: f.name || sx(f).n }); G.game.sendTo(e.from, { t: 'note', m: `🦅 ${G.game.nameOf(e.tid)} をつかんだ（もう一度で放す）` }); }
  }
  // つかまれている恐竜を足元に固定（ホスト）
  tickCarried(c) {
    const f = this.get(c.carriedBy); if (!f || f.dead || !f.carry || f.carry.id !== c.id) { c.carriedBy = null; return false; }
    const cp = this.clawPos(f), so = sx(c), h = so.h * this.scaleOf(c); c.x = cp.x; c.z = cp.z; c.y = Math.max(G.world.groundH(c.x, c.z), cp.y - h * 0.95); c.ry = f.ry; c.vx = c.vz = c.vy = 0; c.spdNow = 0; c.flying = false; return true;
  }
  hasSaddle(c) { return c.inv.some(s => s.id === 'saddle_' + c.sp); }
  tryMount(c) {
    const s = sx(c); if (!c.tamed) return G.ui.notify('テイムしていない'); if (!s.ride) return G.ui.notify('この生物には乗れない'); if (c.baby) return G.ui.notify('赤ちゃんには乗れない');
    if (!this.hasSaddle(c)) return G.ui.notify(`鞍が必要です（${item('saddle_' + c.sp).n} をこの恐竜のインベントリへ）`);
    if (c.rider && c.rider !== G.code) return G.ui.notify('他のプレイヤーが乗っている');
    if (G.player.zone && G.player.zone.kind === 'cave' && s.r * this.scaleOf(c) > 1.0) return G.ui.notify('洞窟内では大きな恐竜に乗れない');
    G.net.ev({ t: 'mount', id: c.id, from: G.code }, (e) => this.applyMount(e));
    if (!G.net.room || G.net.isHost) G.player.mountTo(c); else { c.rider = G.code; G.player.mountTo(c); }
  }
  applyMount(e) { const c = this.get(e.id); if (!c) return; c.rider = e.from; c.target = null; c.state = 'ridden'; }
  sendDismount(c, mst) { G.net.ev({ t: 'dismount', id: c.id, x: c.x, y: c.y, z: c.z, ry: c.ry, st: mst }, (e) => this.applyDismount(e)); }
  applyDismount(e) { const c = this.get(e.id); if (!c) return; c.rider = null; c.x = e.x; c.y = e.y; c.z = e.z; c.ry = e.ry; if (e.st != null) c.st = e.st; c.state = 'idle'; c.cmd = c.cmd === 'follow' ? 'follow' : 'stay'; c.home = { x: c.x, z: c.z }; c.flying = false; c.remoteRide = false; c.dirty = true; }
  riderAttack(c, pl) {
    const s = sx(c), sc = this.scaleOf(c); c.atkT = 0.45; c.atkFlag = true; G.audio && G.audio.play('roar', 0.3);
    // 資源の採取
    const fx = Math.sin(c.ry), fz = Math.cos(c.ry), reach = s.atk.r * sc + 1.5; const hx = c.x + fx * reach * 0.7, hz = c.z + fz * reach * 0.7;
    if (s.gather) {
      const nodes = G.world.nodesNear(hx, hz, reach * (s.atk.aoe ? 1.2 : 0.7)); const got = {};
      for (const n of nodes.slice(0, s.atk.aoe ? 6 : 2)) {
        const add = (id, q) => { if (q > 0) got[id] = (got[id] || 0) + Math.round(q); };
        const g = s.gather; const lm = 1 + c.lv * 0.01;
        if (NODE[n.t] && NODE[n.t].kind === 'tree') { add('wood', (g.wood || 0) * 4 * lm); add('thatch', (g.thatch || 0) * 3 * lm); if (g.fiber) add('fiber', g.fiber * lm); }
        else if (n.t === 'bush' || n.t === 'fiberplant') { if (g.berry) { for (let q = 0; q < g.berry * 3; q++) add(pick(['mejo', 'mejo', 'tinto', 'amar', 'azul']), 1); } add('fiber', (g.fiber || g.thatch || 0) * 2 * lm); if (g.rare && Math.random() < 0.35 * g.rare) add('rareflower', 1); }
        else if (n.t === 'rock' || n.t === 'pebble') { add('stone', (g.stone || 0) * 4 * lm); add('flint', (g.flint || 0) * 3 * lm); }
        else if (n.t === 'metal') { add('metal', (g.metal || 0) * 3 * lm); add('stone', (g.stone || 0) * 2); }
        else if (n.t === 'obsidian') add('obsidian', (g.obsidian || 0) * 2); else if (n.t === 'crystal') add('crystal', (g.crystal || 0) * 2); else if (n.t === 'oil') add('oil', (g.stone || 0));
        if (Object.keys(got).length) G.world.damageNode(n, 1);
      }
      const items = Object.entries(got).map(([id, q]) => ({ id, q: Math.max(1, Math.round(q * G.HARVEST_MULT)) }));
      if (items.length) { G.net.ev({ t: 'dinoGive', id: c.id, items }, (e) => this.applyDinoGive(e)); G.ui.pickupMany(items, c.name); pl.addXp(1); G.audio && G.audio.play('chop'); }
    }
    G.net.ev({ t: 'rideAtk', id: c.id, x: c.x, y: c.y, z: c.z, ry: c.ry, from: G.code }, (e) => this.applyRideAtk(e));
  }
  applyDinoGive(e) { const c = this.get(e.id); if (!c) return; for (const it of e.items) Inv.addItem(c.inv, it.id, it.q); c.dirty = true; }
  applyRideAtk(e) {
    const c = this.get(e.id); if (!c) return; if (e.from !== G.code) { c.x = e.x; c.y = e.y; c.z = e.z; c.ry = e.ry; }
    const s = sx(c), st = calcStats(c), sc = this.scaleOf(c); c.atkT = 0.45; c.atkFlag = true;
    const fx = Math.sin(c.ry), fz = Math.cos(c.ry), reach = s.atk.r * sc + 1; const hx = c.x + fx * reach * 0.6, hz = c.z + fz * reach * 0.6;
    const dmg = s.me * st.me * (1 + (c.imp || 0) * 0.3) * dmgMul(c);
    let hitN = 0;
    for (const o of this.list.values()) {
      if (o === c || o.area !== c.area || (o.tamed && !o.boss)) continue; const orr = sx(o).r * this.scaleOf(o);
      const d = Math.hypot(o.x - hx, o.z - hz); if (d > reach * 0.6 + orr) continue;
      if (o.dead) { // 死体から採取
        const g = s.gather || {}; if (g.meat || g.hide) { const items = []; const os = sx(o); if (os.drop.meat) items.push({ id: 'rawmeat', q: Math.round((g.meat || 0.5) * 6) }); if (os.drop.hide) items.push({ id: 'hide', q: Math.round((g.hide || 0.5) * 6) }); if (os.drop.prime && g.prime) items.push({ id: 'prime', q: Math.round(g.prime * 2) }); if (os.drop.pelt) items.push({ id: 'pelt', q: Math.round((g.pelt || 0.5) * 4) }); if (os.drop.chitin) items.push({ id: 'chitin', q: 4 }); if (os.drop.keratin) items.push({ id: 'keratin', q: 3 }); for (const it of items) if (it.q > 0) Inv.addItem(c.inv, it.id, it.q); c.dirty = true; o.carcass -= 2; if (o.carcass <= 0) this.remove(o.id); if (e.from) G.game.sendTo(e.from, { t: 'note', m: `${c.name} が死体から採取した` }); }
        continue;
      }
      this.damage(o, dmg, 0, { cr: c.id }); this.bloodAt(o, c, dmg); hitN++; if (!s.atk.aoe) break;
    }
    G.game.netFx('ratk', { x: hx, y: c.y + 1, z: hz }, [hitN]);
  }
  // ---------- テイム・飼育のコマンド ----------
  feed(c, stacks) { // プレイヤー → 生物インベントリ
    for (const st of stacks) Inv.removeStack(G.player.inv, st.u, st.q);
    G.net.ev({ t: 'feed', id: c.id, items: Inv.serialize(stacks), from: G.code }, (e) => this.applyFeed(e));
  }
  applyFeed(e) { const c = this.get(e.id); if (!c) return; for (const s of Inv.deserialize(e.items)) Inv.addStack(c.inv, s); if (c.ko && c.tame) { c.tame.by = c.tame.by || e.from; c.lastFeeder = e.from; } c.dirty = c.tamed; }
  take(c, idx, q) { G.net.ev({ t: 'take', id: c.id, idx, q, from: G.code }, (e) => this.applyTake(e)); }
  applyTake(e) { const c = this.get(e.id); if (!c) return; const s = c.inv[e.idx]; if (!s) return; const taken = Inv.removeStack(c.inv, s.u, e.q); if (!taken) return; G.game.giveTo(e.from, Inv.serialize([taken]), null, true); c.dirty = c.tamed; }
  forceFeed(c, id) { const st = G.player.inv.find(s => s.id === id); if (!st) return G.ui.notify('持っていない'); Inv.removeStack(G.player.inv, st.u, 1); G.net.ev({ t: 'narc', id: c.id, item: id }, (e) => this.applyNarc(e)); }
  applyNarc(e) { const c = this.get(e.id); if (!c || !c.ko) return; const st = calcStats(c); c.tor = Math.min(st.tor, c.tor + (e.item === 'narcotic' ? st.tor * 0.1 + 40 : st.tor * 0.025 + 7.5)); }
  command(c, cmd, val) { G.net.ev({ t: 'cmd', id: c.id, cmd, val, from: G.code }, (e) => this.applyCmd(e)); }
  applyCmd(e) {
    const c = this.get(e.id); if (!c || !c.tamed) return; const s = sx(c);
    switch (e.cmd) {
      case 'follow': c.cmd = 'follow'; c.follow = e.from; break;
      case 'shoulder': if (sx(c).id === 'otter' || (ABIL[c.sp] && ABIL[c.sp].shoulder)) { if (c.owner !== e.from) break; for (const o of this.list.values()) if (o !== c && o.cmd === 'shoulder' && o.owner === e.from) { o.cmd = 'follow'; o.follow = e.from; } c.cmd = 'shoulder'; c.follow = e.from; } break; // v8：肩に乗せる（1匹まで）
      case 'stay': c.cmd = 'stay'; c.home = { x: c.x, z: c.z }; c.goal = null; c.state = 'idle'; break;
      case 'wander': c.cmd = 'wander'; c.home = { x: c.x, z: c.z }; break;
      case 'aggr': c.aggr = e.val; if (e.val === 'passive') { c.target = null; c.atkOrder = false; } break;
      case 'attack': { const o = this.get(e.val); if (o && !o.dead && !o.tamed && o.id !== c.id) { c.target = { k: 'c', id: o.id }; c.atkOrder = true; c.state = 'chase'; } break; }
      case 'name': c.name = String(e.val || '').slice(0, 16) || s.n; break;
      case 'shared': c.shared = e.val === true || e.val === 'true'; c.dirty = true; this.saveTame(c, true); break;
      case 'mate': c.mate = !!e.val; break;
      case 'eggs': c.layEggs = !!e.val; break;
      case 'lvl': if ((c.pend || 0) > 0 && STAT_KEYS.includes(e.val)) { c.pend--; c.t[e.val] = (c.t[e.val] || 0) + 1; c.lv++; const st = calcStats(c); if (e.val === 'hp') c.hp += st.hp * 0.05; } break;
      case 'cuddle': if (c.baby && c.baby.want === 'cuddle') this.imprintDone(c); break;
      case 'kibble': if (c.baby && c.baby.want === 'kibble') this.imprintDone(c); break;
      case 'release': c.tamed = false; c.owner = null; c.name = ''; c.cmd = 'stay'; c.area = c.area || 's'; G.game.netTameRemove(c.id); { const nid = 'w' + uid(8); this.list.delete(c.id); G.game.netCreatureGone(c.id); c.id = nid; this.list.set(nid, c); this.announce(c); } return;
      case 'teleport': c.x = e.val.x; c.y = e.val.y; c.z = e.val.z; c.home = { x: c.x, z: c.z }; c.area = e.val.area || 's'; break;
    }
    c.dirty = true;
  }
  // ---------- ボス ----------
  bossTick(c, dt, st, players) {
    const s = sx(c); c.skT = (c.skT || 6) - dt;
    if (c.skT <= 0) {
      c.skT = 7 + Math.random() * 4; const tp = this.targetPos(c.target);
      if (s.atk.summon) { for (let k = 0; k < (c.sp === 'queen' ? 4 : 3); k++) { const m = this.make(s.atk.summon, c.x + rnd(-8, 8), c.z + rnd(-8, 8), { lv: 60, area: c.area, home: { x: c.x, z: c.z } }); m.y = G.world.groundH(m.x, m.z); m.target = this.nearestPlayerTarget(m, 200); this.announce(m); } G.game.broadcastNote(`${s.n} が手下を呼んだ！`, c.x, c.z, true); }
      if (s.atk.slam && tp) { c.atkT = 0.8; c.atkFlag = true; setTimeout(() => { if (!c.dead) { this.aoe(c, c.x, c.z, s.atk.slam, s.me * 1.4); G.game.netFx('slam', { x: c.x, y: c.y, z: c.z }); } }, 500); }
      if (s.atk.fire && tp) { c.fireT = 2.5; }
      if (s.atk.spit && tp) this.spit(c, tp, st);
    }
    this.breathTick(c, dt);
    if (!c.target) c.target = this.nearestPlayerTarget(c, 200); if (!c.target) { let best = null, bd = 200; for (const o of this.list.values()) if (o.tamed && !o.dead && o.area === c.area) { const d = Math.hypot(o.x - c.x, o.z - c.z); if (d < bd) { bd = d; best = o; } } if (best) c.target = { k: 'c', id: best.id }; }
  }
  // ブレス（炎竜・ワイバーン）：前方に扇状に広がる。炎＝大ダメージ、雷＝ダメージ＋気絶値とスタミナ、毒＝ダメージ＋毒
  breathTick(c, dt) {
    if (!(c.fireT > 0)) return; const s = sx(c); c.fireT -= dt; c.atkFlag = true; const fx = Math.sin(c.ry), fz = Math.cos(c.ry), sc = this.scaleOf(c), k = c.breathK || 'fire', boss = !!s.boss;
    const dmg = boss ? s.atk.fire * 0.5 : (s.atk.bd || 12) * (c.alpha ? 1.6 : 1), len = boss ? 30 : 22;
    for (let d = 3; d < len; d += 4.5) { const x = c.x + fx * d * 1.2, z = c.z + fz * d * 1.2; if (Math.random() < dt * 4) this.aoe(c, x, z, boss ? 4 : 3 + d * 0.1, k === 'poison' ? dmg * 0.6 : k === 'light' ? dmg * 0.8 : dmg, k === 'poison' ? 'poison' : k === 'light' ? 'shock' : k === 'fire' && !boss ? 'burn' : null, k === 'light' ? 18 : 0); }
    G.game.netFx(k === 'light' ? 'zap' : k === 'poison' ? 'gas' : 'fire', { x: c.x + fx * (boss ? 6 * sc / 4 : 3 * sc), y: c.y + (boss ? 5 : 2.6 * sc), z: c.z + fz * (boss ? 6 * sc / 4 : 3 * sc) }, [fx, -0.2, fz]);
  }
  // ---------- 永続化（ホスト） ----------
  tameData(c) {
    return { sp: c.sp, lv: c.lv, sex: c.sex, col: c.col, w: c.w, t: c.t, tl: c.tl, xp: Math.round(c.xp), owner: c.owner, name: c.name, cmd: c.cmd, aggr: c.aggr, inv: Inv.serialize(c.inv),
      x: +c.x.toFixed(1), y: +c.y.toFixed(1), z: +c.z.toFixed(1), ry: +c.ry.toFixed(2), hp: Math.round(c.hp), st: Math.round(c.st), fd: Math.round(c.fd), mate: c.mate, mateCd: Math.round(c.mateCd || 0), mateP: +(c.mateP || 0).toFixed(2), baby: c.baby, imp: c.imp, area: c.area, follow: c.follow, home: c.home, pend: c.pend || 0, shared: c.shared || false, layEggs: c.layEggs, gest: Math.round(c.gest || 0), pf: c.pf || null, mut: c.mut || 0, rider: c.rider || null, sad: this.hasSaddle(c) };
  }
  saveTame(c, now = false) { c.saveDue = now ? 0 : Math.min(c.saveDue ?? 2, 2); }
  flushTames(dt) {
    for (const c of this.list.values()) { if (!c.tamed || c.dead) continue; if (c.saveDue != null) { c.saveDue -= dt; if (c.saveDue <= 0) { c.saveDue = null; c.dirty = false; G.game.netTame(c, this.tameData(c)); } } }
    this.saveT -= dt; if (this.saveT <= 0) { this.saveT = 30; for (const c of this.list.values()) if (c.tamed && !c.dead) G.game.netTame(c, this.tameData(c)); }
  }
  loadTame(id, d) {
    let c = this.get(id);
    if (!c) { c = this.make(d.sp, d.x, d.z, { ...d, id, tamed: true, y: d.y }); c.y = d.y; c.ry = d.ry || 0; }
    else if (!G.net.isHost || !G.net.room) { // クライアント：情報だけ更新
      Object.assign(c, { lv: d.lv, sex: d.sex, col: d.col, w: d.w, t: d.t || {}, tl: d.tl, xp: d.xp, owner: d.owner, name: d.name, cmd: d.cmd, aggr: d.aggr, mate: d.mate, baby: d.baby, imp: d.imp, pend: d.pend, layEggs: d.layEggs, mut: d.mut, fd: d.fd, hp: d.hp, mateP: d.mateP, mateCd: d.mateCd, gest: d.gest });
      c.inv = Inv.deserialize(d.inv);
    }
    c.tamed = true; c.sadFlag = d.sad; return c;
  }
  announce(c) { if (G.game) G.game.netCreatureInfo(c); }
  // ---------- クライアント：スナップショット適用 ----------
  applySnapshot(str, t) {
    const seen = new Set();
    for (const row of str.split(';')) {
      if (!row) continue; const a = row.split(','); const id = a[0]; seen.add(id); let c = this.get(id);
      if (!c) { const info = this.pendingInfo.get(id); if (!info) continue; c = this.make(info.sp, +a[1], +a[3], { ...info, id, y: +a[2] }); }
      if (c.rider === G.code) continue;
      const fl = +a[6];
      c.net = { x: +a[1], y: +a[2], z: +a[3], ry: +a[4] / 100, t };
      if (c.netPrev == null) { c.x = c.net.x; c.y = c.net.y; c.z = c.net.z; c.ry = c.net.ry; }
      c.netPrev = true; c.spdNow = +a[5] / 10; c.ko = !!(fl & 1); c.dead = !!(fl & 2); if (fl & 4) c.atkT = 0.45; c.flying = !!(fl & 8); c.swimming = !!(fl & 16); c.riddenBy = fl & 32 ? 1 : 0; c.bolaT = fl & 64 ? 1 : 0; c.sleeping = !!(fl & 128); c.graze = fl & 256 ? 1 : 0; c.packLead = !!(fl & 1024); if (fl & 512 && !(c.roarT > 0)) { c.roarT = 1.4; this.roarSnd(c); }
      c.hpPct = +a[7] / 100; c.lastSeen = t; c.lv = a[8] ? +a[8] : c.lv;
    }
    for (const c of this.list.values()) if (!seen.has(c.id) && c.rider !== G.code && t - (c.lastSeen || 0) > 3000 && !c.tamed) this.list.delete(c.id);
  }
  snapshot(players) {
    const out = [];
    for (const c of this.list.values()) {
      let near = false; for (const p of players) if (Math.abs(p.x - c.x) + Math.abs(p.z - c.z) < 330) { near = true; break; }
      if (!near) continue; const st = calcStats(c);
      const fl = (c.ko ? 1 : 0) | (c.dead ? 2 : 0) | (c.atkFlag ? 4 : 0) | (c.flying ? 8 : 0) | (c.swimming ? 16 : 0) | (c.rider ? 32 : 0) | (c.bolaT > 0 ? 64 : 0) | (c.sleeping ? 128 : 0) | (c.graze > 0 ? 256 : 0) | (c.roarFlag ? 512 : 0) | (c.packLead ? 1024 : 0); c.atkFlag = false; c.roarFlag = false;
      out.push(`${c.id},${c.x.toFixed(1)},${c.y.toFixed(1)},${c.z.toFixed(1)},${Math.round(c.ry * 100)},${Math.round(Math.min(c.spdNow, 99) * 10)},${fl},${Math.round(clamp(c.hp / st.hp, 0, 1) * 100)},${c.lv}`);
    }
    return out.join(';');
  }
  interpolate(dt) {
    for (const c of this.list.values()) {
      if (!c.net || c.rider === G.code) continue; const k = Math.min(1, dt * 8);
      c.x += (c.net.x - c.x) * k; c.y += (c.net.y - c.y) * k; c.z += (c.net.z - c.z) * k; c.ry += angDiff(c.ry, c.net.ry) * k;
      c.atkT = Math.max(0, c.atkT - dt); if (c.roarT > 0) c.roarT -= dt;
    }
  }
  // ---------- 描画 ----------
  // v7.1：モデル作りは重い（スマホで数百ms）。遠くの恐竜は1フレームに作り過ぎないよう間隔をあけ、できるまでは同じ種の別の色のモデルで代用する
  modelFor(c, force = false) {
    const sad = c.tamed && (c.inv ? this.hasSaddle(c) : false) || c.sadFlag;
    const key = c.sp + '|' + c.col.join(',') + '|' + (sad ? 1 : 0);
    let m = this.models.get(key);
    if (!m && !force) {
      const cam = G.R && G.R.cam, near = c.rider || c.ko || (cam && (c.x - cam[0]) ** 2 + (c.z - cam[2]) ** 2 < 45 * 45), now = performance.now();
      if (!near && now - (this.buildAt || 0) < (G.input && G.input.touch ? 260 : 90)) { // 作るのは少し後回し
        const sub = this.spModel && this.spModel.get(c.sp + '|' + (sad ? 1 : 0)) || this.spModel && this.spModel.get(c.sp + '|' + (sad ? 0 : 1)); if (sub && this.models.has(sub.key)) { sub.used = G.t; return sub; }
        return null; }
    }
    if (!m) { this.buildAt = performance.now();
      m = creatureModel(G.R, c.sp, c.col, sad, G.detail && G.detail.cr);
      m.key = key; this.models.set(key, m); (this.spModel || (this.spModel = new Map())).set(c.sp + '|' + (sad ? 1 : 0), m);
    }
    m.used = G.t; return m;
  }
  // 長く使っていないモデルは GPU から消す（ずっと遊んでいるとメモリがあふれて固まる・落ちるのを防ぐ）
  trimModels() {
    if (this.models.size < 24) return; const inUse = new Set(); for (const c of this.list.values()) if (c.rigKey) inUse.add(c.rigKey);
    for (const [k, m] of this.models) if (!inUse.has(m) && G.t - (m.used || 0) > 90) { try { G.R.disposeMesh(m.mesh); } catch { } this.models.delete(k); if (this.spModel) for (const [sk, sm] of this.spModel) if (sm === m) this.spModel.delete(sk); }
  }
  // 毎フレーム1回：アニメーションと行列を計算（影パス・本描画で共用）
  prepare(cam, dt) {
    const T = G.t; const list = this.drawList = []; this.trimT = (this.trimT || 0) - dt; if (this.trimT <= 0) { this.trimT = 15; this.trimModels(); }
    for (const c of this.list.values()) {
      const sc = this.scaleOf(c);
      const dd = (c.x - cam[0]) ** 2 + (c.z - cam[2]) ** 2; const maxD = G.game.viewDist * 1.2 + 60 * sc; if (dd > maxD * maxD) continue;
      const m = this.modelFor(c); if (!m) continue;
      if (!c.rig || c.rigKey !== m) { if (c.rig && c.rigKey && c.rigSp === c.sp && c.rigKey.bones.length === m.bones.length) c.rigKey = m; // 代用モデル→本物：骨は同じなのでアニメはそのまま
        else { c.rig = new Rig(m.bones); c.rigKey = m; c.rigSp = c.sp; c.anim = { ph: Math.random() * 6, bob: 0, graze: 0, sleep: 0, st: [] }; c.mat = new Float32Array(16); } }
      this.animate(c, m, dt, T);
      // 地面の傾きに体を合わせる
      const A = c.anim; let pt = 0, dy = 0;
      if (!c.flying && !c.swimming && c.area === 's' && m.shape !== 'fish' && m.shape !== 'marine' && !(c.y > G.world.groundH(c.x, c.z) + 0.6)) {
        const s0 = sx(c), L = Math.max(0.4, (m.p.bl || s0.r) * sc * (m.shape === 'quad' || m.shape === 'mammal' || m.shape === 'dragon' ? 0.85 : 0.5)), fx = Math.sin(c.ry), fz = Math.cos(c.ry);
        const hf = G.world.groundH(c.x + fx * L, c.z + fz * L), hb = G.world.groundH(c.x - fx * L, c.z - fz * L);
        pt = clamp(Math.atan2(hf - hb, 2 * L), -0.45, 0.45) * (M_BIPED.has(m.shape) ? 0.45 : 0.9); dy = -Math.abs(hf - hb) * 0.18;
      }
      A.pitch = (A.pitch || 0) + (pt - (A.pitch || 0)) * Math.min(1, dt * 5); A.dy = (A.dy || 0) + (dy - (A.dy || 0)) * Math.min(1, dt * 5);
      // v8：特技の動き（バレルロール・回転攻撃・転がる）
      const T2 = G.t, br = c.barrelT > T2 ? (1 - (c.barrelT - T2) / 0.7) * TAU : 0, sp2 = c.spinT > T2 ? (1 - (c.spinT - T2) / 0.8) * TAU : 0, rl = c.rolling && (c.spdNow || 0) > 0.5;
      m4Compose(c.mat, c.x, c.y + (A.y || 0) + A.dy - (rl ? sx(c).h * sc * 0.22 : 0), c.z, -A.pitch, c.ry + sp2, (A.roll || 0) + br + (rl ? Math.sin(T2 * 16) * 0.14 : 0), sc); c.rig.compute(); c.dist2 = dd;
      if (rl && Math.random() < 0.5) G.fx.p(c.x + rnd(-1, 1), c.y + 0.2, c.z + rnd(-1, 1), rnd(-1, 1), rnd(0.5, 1.5), rnd(-1, 1), 0.8, [0.55, 0.5, 0.42], 0.6, 0.25);
      list.push(c);
    }
  }
  render(R, cam, dt, shadow = false) {
    if (!this.drawList) this.prepare(cam, dt);
    const radar = !shadow && radarActive(); // v8：パラサウロロフスの索敵
    for (const c of this.drawList) {
      if (!this.list.has(c.id)) continue;
      const s = sx(c), sc = this.scaleOf(c), m = c.rigKey;
      if (shadow && c.dist2 > 150 * 150) continue;
      if (!R.visible(c.x, c.y + s.h * sc * 0.5, c.z, s.h * sc + s.r * sc * 2)) continue;
      const tint = shadow ? null : c.hitT > 0 ? [1.6, 0.7, 0.7] : c.alpha ? [1.15, 0.85, 0.85] : null;
      if (!shadow && c.bolaT > 0 && !c.dead) { if (!this.bolaMesh) { const g = new Geo(); const pts = Array.from({ length: 17 }, (_, i) => { const a = i / 16 * Math.PI * 2; return [Math.cos(a), Math.sin(a * 3) * 0.08, Math.sin(a)]; }); g.tube(pts, 0.06, 0x8a6a3a, null, 0, 6, null, false); for (const a of [0, 2.1, 4.2]) g.ellipsoid(0.12, 0.12, 0.12, 0x7a7872, { x: Math.cos(a) * 1.05, z: Math.sin(a) * 1.05 }, 0, 6, 4); this.bolaMesh = G.R.mesh(g); }
        const bm = this.bolaM || (this.bolaM = new Float32Array(16)); const rr = s.r * sc * 0.55; m4Compose(bm, c.x, G.world.groundH(c.x, c.z) + Math.min(0.8, s.h * sc * 0.18), c.z, 0, c.ry + G.t * 0.2, 0, rr, 1, rr); R.draw(this.bolaMesh, bm); }
      if (!shadow && c.alpha && !c.dead && c.dist2 < 110 * 110 && Math.random() < 0.6) { const r0 = s.r * sc; G.fx.p(c.x + rnd(-r0, r0), c.y + rnd(0.2, s.h * sc), c.z + rnd(-r0, r0), rnd(-0.3, 0.3), rnd(0.6, 1.6), rnd(-0.3, 0.3), rnd(0.8, 1.5), [1, 0.18, 0.06], 0.85, rnd(0.25, 0.5) * Math.max(1, sc * 0.6), true, -0.2); }
      R.drawSkinned(m.mesh, c.mat, c.rig.mats, { tint, emit: c.alpha ? [0.3 + Math.sin(G.t * 3 + c.x) * 0.08, 0.02, 0.0] : c.packLead ? [0.16 + Math.sin(G.t * 2.5 + c.x) * 0.06, 0.01, 0.0] : c.boss ? [0.12, 0.04, 0.04] : null, pat: m.pat, spec: m.spec, skin: m.skin, flut: m.fur ? SPECIES[c.sp].h * this.scaleOf(c) * (0.0025 + Math.min(1, Math.hypot(c.vx || 0, c.vz || 0) / 10) * 0.004) : 0 });
      if (radar && isThreat(c) && c.dist2 < 70 * 70) { const k = 0.45 + Math.sin(G.t * 5) * 0.15, rm = this.radM || (this.radM = new Float32Array(16)); rm.set(c.mat); const e2 = 1.05; for (let q = 0; q < 12; q++) if (q % 4 !== 3) rm[q] *= e2; R.drawSkinned(m.mesh, rm, c.rig.mats, { alpha: k, add: true, tint: [0, 0, 0], emit: [1.3, 0.08, 0.04] }); }
    }
  }
  roarSnd(c) { const s = sx(c); const sz = s.r * this.scaleOf(c); G.audio && G.audio.play3d && G.audio.play3d('roar', c.x, c.y, c.z, 1, clamp(1.7 / Math.sqrt(sz + 0.3), 0.45, 2.4)); }
  animate(c, m, dt, T) {
    const rig = c.rig, R = rig.rot, O = rig.off, A = c.anim, M = m.meta.map || {}; rig.reset(); const p = m.p || {}; const shape = m.shape;
    const s = sx(c); const sc = this.scaleOf(c); const spd = c.spdNow || 0;
    // 体が大きいほど歩幅が大きく、足の運びはゆっくり（重量感）
    const legLen = p.hip || 1; const stride = Math.max(0.35, legLen * 1.9) * sc * (1 + Math.max(0, s.h * sc - 3) * 0.04);
    A.ph += dt * spd / stride * 2.4; const run = spd > s.spd[0] * 1.4;
    const amp = Math.min(1, spd / Math.max(0.4, s.spd[0] * 0.8)) * (run ? 0.85 : 0.55);
    const atk = c.atkT > 0 ? Math.sin(clamp(1 - c.atkT / 0.45, 0, 1) * Math.PI) : 0;
    const roar = c.roarT > 0 ? Math.sin(clamp((1.4 - c.roarT) / 1.4, 0, 1) * Math.PI) : 0;
    const k2 = Math.min(1, dt * 2);
    A.graze += ((c.graze > 0 && spd < 0.3 ? 1 : 0) - A.graze) * k2; A.sleep += ((c.sleeping ? 1 : 0) - A.sleep) * Math.min(1, dt * 1.2);
    const breath = Math.sin(T * (1.1 + 0.6 / (legLen + 0.5)) / Math.sqrt(Math.max(1, sc)) + c.x) * 0.03;
    const n = rig.n; const set = (b, x, y = 0, z = 0) => { if (b != null && b < n) { R[b * 3] += x; R[b * 3 + 1] += y; R[b * 3 + 2] += z; } };
    A.y = 0; A.bob = 0;
    const root0 = m.bones[0].o[1];
    const down = c.dead || c.ko; A.dn = (A.dn ?? (down ? 1 : 0)) + ((down ? 1 : 0) - (A.dn ?? 0)) * Math.min(1, dt * 3.2);
    if (A.dn > 0.02 || A.sleep > 0.02) {
      const isDown = A.dn >= A.sleep, k = isDown ? A.dn * A.dn * (3 - 2 * A.dn) : A.sleep;
      if (shape === 'fish' || shape === 'marine' || shape === 'flyer' || shape === 'spider' || shape === 'scorpion') { if (isDown) { set(0, 0, 0, Math.PI * k); O[1] = -root0 * 0.2 * k; } else { O[1] = -root0 * 0.5 * k; if (M.fwings) for (const [a, b, sd] of M.fwings) { set(a, 0, sd * 0.9 * k, -sd * 0.9 * k); set(b, 0, sd * 1.2 * k, 0); } } }
      else if (M.human) { if (isDown) { R[0] -= 1.5 * k; O[1] = -0.75 * k; } else { set(8, -1.4 * k); set(9, 2.2 * k); set(10, -1.4 * k); set(11, 2.2 * k); O[1] = -0.5 * k; set(1, 0.4 * k); } }
      else if (isDown) {
        set(0, 0, 0, Math.PI / 2 * k); O[1] = (-root0 + (p.bw || 0.5) * 0.95) * k;
        for (const L of M.legs || []) { set(L.u, (0.25 + (L.ph ? 0.15 : 0)) * k); set(L.l, 0.3 * k); }
        if (M.neck) M.neck.forEach(b => set(b, (0.25 / M.neck.length + (c.ko ? Math.sin(T * 0.8) * 0.03 : 0)) * k));
        if (M.tail) M.tail.forEach((b, i) => set(b, 0, 0.08 * k));
        if (M.wings) for (const [a, b, sd] of M.wings) { set(a, 0, 0, sd * 0.4 * k); set(b, 0, 0, sd * 0.3 * k); }
      } else {
        O[1] = (-root0 + (p.bh || 0.5) * 0.9) * k + breath * 0.5;
        for (const L of M.legs || []) { set(L.u, -1.25 * k); set(L.l, 2.1 * k); if (L.f != null) set(L.f, -0.85 * k); }
        if (M.neck) { const nn = M.neck.length, nk = p.sauropod ? 1.25 : 0.45; M.neck.forEach(b => set(b, nk * k / nn, 0.7 * k / nn)); }
        if (M.head != null) set(M.head, 0.2 * k, 0.2 * k);
        if (M.tail) M.tail.forEach((b, i) => set(b, 0.06 * k, -0.22 * k));
        if (M.arms) M.arms.forEach(b => set(b, 0.6 * k));
        if (M.wings) for (const [a, b, sd] of M.wings) { set(a, 0, 0, sd * 0.5 * k); set(b, 0, 0, sd * 0.5 * k); }
      }
      if (!c.dead && M.jaw != null) set(M.jaw, Math.max(0, breath));
      A.bob = O[1] * sc;
      if (k > 0.97 || down || c.sleeping) return;
    }
    // 脚（歩行・走行サイクル）
    // 旋回の角速度（体をしならせる）
    const turn = clamp(angDiff(A.ryPrev ?? c.ry, c.ry) / Math.max(dt, 1e-3), -3, 3); A.ryPrev = c.ry; A.turn = (A.turn || 0) + (turn - (A.turn || 0)) * Math.min(1, dt * 4);
    A.roll = M.biped || M.quad ? -A.turn * Math.min(1, spd / 8) * 0.06 : 0;
    const runK = clamp((spd - s.spd[0]) / Math.max(0.5, s.spd[0] * 0.8), 0, 1);
    if (M.legs) {
      const big = s.r * sc >= 1.6; const WALK4 = [Math.PI * 0.5, Math.PI * 1.5, 0, Math.PI];
      M.legs.forEach((L, li) => {
        const lph = M.quad ? lerp(WALK4[li] ?? L.ph, L.ph, runK) : L.ph;
        const ph = A.ph + lph, sw = Math.sin(ph) * amp, cw = Math.cos(ph) * amp;
        if (M.biped) { set(L.u, -sw * 0.95 - (run ? 0.1 : 0)); set(L.l, Math.max(0, cw) * 0.95 + 0.06); set(L.f, -Math.max(0, cw) * 0.45 - sw * 0.25); }
        else { set(L.u, -sw * 0.62); set(L.l, Math.max(0, cw) * 0.6); }
        if (big && amp > 0.2) { const stp = Math.floor(ph / Math.PI); if (A.st[li] !== stp) { A.st[li] = stp; if (li === 0 || (M.quad && li === 2)) this.stomp(c); } }
      });
    }
    if (M.biped) { O[1] += Math.abs(Math.sin(A.ph)) * 0.05 * legLen * amp + breath * 0.3; set(0, run ? 0.07 : 0, 0, Math.sin(A.ph) * amp * 0.04); }
    else if (M.quad) { O[1] += Math.abs(Math.sin(A.ph * 2)) * 0.03 * legLen * amp + breath * 0.3; set(0, 0, 0, Math.sin(A.ph) * amp * 0.025); }
    A.bob = O[1] * sc;
    // 尾（旋回時は外へ振れ、遅れてついてくる）
    const aquatic = !!(M.fish || M.marine);
    if (M.tail) M.tail.forEach((b, i) => set(b, aquatic ? 0 : Math.sin(T * 1.1 - i * 0.7 + c.z) * 0.03 - (M.biped && run ? 0.03 : 0) + (A.idle === 'flick' ? Math.sin(A.idleT * 9 - i) * 0.12 * (i + 1) / 4 : 0), (Math.sin(T * (aquatic ? 3 : 1.3) - i * 0.75 + c.x) * (aquatic ? 0.18 + amp * 0.2 : 0.09) + Math.sin(A.ph - i * 0.6) * amp * 0.12) * (1 + i * 0.25) - A.turn * 0.07 * (i + 1) * 0.6));
    // 待機中のしぐさ（頭を振る・地面を嗅ぐ・あくび・尾を振る）
    if (spd < 0.3 && !c.target && !(c.graze > 0) && !M.fish && !M.marine && !M.legs8 && !M.legs6) {
      A.idleT = (A.idleT ?? rnd(4, 10)) - dt;
      if (A.idleT <= 0) { if (A.idle) { A.idle = null; A.idleT = rnd(5, 14); } else { A.idle = ['shake', 'sniff', 'yawn', 'flick', 'sniff'][Math.floor(Math.random() * 5)]; A.idleT = A.idle === 'shake' ? 0.9 : A.idle === 'yawn' ? 2.2 : 1.6; } }
    } else if (A.idle) { A.idle = null; A.idleT = rnd(3, 8); }
    const iT = A.idle ? A.idleT : 0, yawn = A.idle === 'yawn' ? Math.sin(clamp(1 - iT / 2.2, 0, 1) * Math.PI) : 0, sniff = A.idle === 'sniff' ? Math.sin(clamp(1 - iT / 1.6, 0, 1) * Math.PI) : 0, shake = A.idle === 'shake' ? Math.sin(iT * 26) * Math.sin(clamp(iT / 0.9, 0, 1) * Math.PI) * 0.35 : 0;
    // 首・頭（見回し・採食・咆哮・攻撃・注視）
    let look = Math.sin(T * 0.33 + c.x * 0.1) * 0.35 * (spd < 0.3 ? 1 : 0.15) + Math.sin(T * 1.7 + c.z) * 0.05 * (spd < 0.3 ? 1 : 0);
    if (c.target && c.state === 'chase') { const tp = this.targetPos(c.target); if (tp) look = clamp(angDiff(c.ry, Math.atan2(tp.x - c.x, tp.z - c.z)), -0.7, 0.7); }
    else if (G.player && !G.player.dead && spd < 2) { const pp = G.player.pos, d = Math.hypot(pp.x - c.x, pp.z - c.z); if (d < 14 && d > 1.5) { const a = angDiff(c.ry, Math.atan2(pp.x - c.x, pp.z - c.z)); if (Math.abs(a) < 1.6) look = clamp(a, -0.8, 0.8); } }
    A.look = (A.look ?? look) + (look - (A.look ?? look)) * Math.min(1, dt * 3); look = A.look + shake;
    const gz = A.graze * (p.sauropod ? 1.5 : 1.0) + sniff * 0.6;
    if (M.neck && M.neck.length) { const nn = M.neck.length; for (const b of M.neck) set(b, (gz * 0.95 - roar * 0.45 - yawn * 0.35 + atk * 0.45 + breath) / nn, (look + A.turn * 0.35) / nn); }
    if (M.head != null && !M.fish) set(M.head, -gz * 0.2 + Math.sin(T * 7) * 0.05 * (A.graze + sniff) - roar * 0.25 - yawn * 0.3 + atk * 0.12, look * 0.35 + A.turn * 0.12, shake * 0.5);
    if (M.jaw != null) set(M.jaw, atk * 0.6 + roar * 0.75 + yawn * 0.85 + A.graze * Math.max(0, Math.sin(T * 6)) * 0.15 + Math.max(0, breath) * 0.5);
    if (M.arms) M.arms.forEach((b, i) => set(b, 0.2 + Math.sin(A.ph + i * Math.PI) * 0.2 * amp + atk * 0.6 + roar * 0.3, 0, (i ? -1 : 1) * roar * 0.3));
    if (M.wings) { const flap = c.flying ? Math.sin(T * 4.2) * 0.75 : 0; for (const [a, b, sd] of M.wings) { if (c.flying) { set(a, 0, 0, -sd * flap); set(b, 0, 0, -sd * flap * 0.5); } else { set(a, 0, sd * 0.3, sd * 0.9); set(b, 0, 0, sd * 1.4); } } if (c.flying && M.legs) for (const L of M.legs) set(L.u, 0.6); }
    if (M.fwings) {
      const fly = c.flying || (s.fly && !c.tamed && !(c.bolaT > 0)) || c.y > G.world.groundH(c.x, c.z) + 1.5;
      const glide = s.r > 1.2 && Math.sin(T * 0.4 + c.z) > 0.3;
      for (const [a, b, sd] of M.fwings) {
        if (fly) { const f = glide ? 0.08 + Math.sin(T * 2) * 0.04 : Math.sin(T * (s.r < 0.8 ? 13 : 5.5) + c.x) * 0.7; set(a, 0, 0, sd * f); set(b, 0, 0, sd * f * 0.6); }
        else { set(a, 0, sd * 0.9, -sd * 0.9); set(b, 0, sd * 1.2, 0); }
      }
      if (M.flegs) M.flegs.forEach((b, i) => set(b, fly ? 1.2 : Math.sin(A.ph + i * Math.PI) * amp));
      if (fly) { O[1] = Math.sin(T * 5) * 0.08; set(0, -0.08 * Math.min(1, spd / 6), 0, angDiff(c.ryPrev ?? c.ry, c.ry) * -8); }
      c.ryPrev = c.ry;
    }
    if (M.fish) { if (M.fins) M.fins.forEach((b, i) => set(b, 0, 0, (i ? -1 : 1) * Math.sin(T * 2 + c.x) * 0.2)); set(0, 0, Math.sin(T * 3 + c.x) * 0.05 * (0.5 + amp)); }
    if (M.marine && M.fins) M.fins.forEach((b, i) => set(b, Math.sin(T * 2.2 + (i < 2 ? 0 : 1.5)) * 0.5 * (0.4 + amp), 0, 0));
    if (M.legs8) { for (let k = 0; k < 8; k++) { const ph = A.ph * 1.6 + (k % 2 ? Math.PI : 0) + (k >= 4 ? Math.PI : 0); set(M.legs8[0] + k, Math.sin(ph) * 0.35 * Math.max(amp, 0.06), Math.cos(ph) * 0.25 * amp); } set(1, breath * 2); set(2, atk * 0.8); }
    if (M.legs6) { for (let k = 0; k < 6; k++) { const ph = A.ph * 1.5 + (k % 2 ? Math.PI : 0) + (k >= 3 ? Math.PI : 0); set(M.legs6[0] + k, Math.sin(ph) * 0.3 * Math.max(amp, 0.06), Math.cos(ph) * 0.2 * amp); } set(4, -0.3 - atk * 0.6); set(5, -0.4 - atk * 0.6 + breath); set(6, -0.3 - atk * 0.5); set(2, 0, -0.3 + atk * 0.4); set(3, 0, 0.3 - atk * 0.4); }
    if (M.human) humanAnim(rig, A.ph, amp, atk + roar * 0.6, T, spd > 0.3);
  }
  stomp(c) {
    if (!G.player || c.flying || c.swimming) return;
    const s = sx(c), sz = s.r * this.scaleOf(c); const pp = G.player.pos; const d = Math.hypot(c.x - pp.x, c.z - pp.z); if (d > 120) return;
    const gy = G.world.groundH(c.x, c.z); if (c.y > gy + 0.5) return;
    const fx = Math.sin(c.ry), fz = Math.cos(c.ry);
    for (let k = 0; k < Math.min(8, 2 + sz * 1.5); k++) G.fx.p(c.x + fx * sz * 0.5 + rnd(-sz, sz) * 0.6, gy + 0.2, c.z + fz * sz * 0.5 + rnd(-sz, sz) * 0.6, rnd(-1.2, 1.2), rnd(0.4, 1.4), rnd(-1.2, 1.2), rnd(0.9, 1.7), [0.52, 0.47, 0.4], 0.3, rnd(0.5, 1.0) * (0.5 + sz * 0.3), false, 0.5);
    if (d < 70) G.game.shake = Math.max(G.game.shake || 0, Math.min(0.5, (sz - 1.2) * 0.1) * (1 - d / 70));
    if (d < 120) G.audio && G.audio.play3d && G.audio.play3d('stomp', c.x, c.y, c.z, Math.min(1.2, 0.5 + sz * 0.12), clamp(1.4 / Math.sqrt(sz), 0.4, 1.2));
  }
}

// 人型アニメーション（プレイヤー・猿）
const M_BIPED = new Set(['biped', 'human', 'ape']);
// アルファ（ARK風）：島に常に一定数いる強化個体。赤いオーラ・高い攻撃力・回復・群れのリーダー
// 飛行恐竜がつかめる相手の大きさ（半径）
export const CARRY = { ptera: 0.5, argent: 0.75, quetz: 1.0, pela: 0.35 }; // ×飛行生物の大きさ
// 恐竜の3Dモデル（メッシュ・骨・模様）を作る。ゲーム内とタイトル画面で共用（v8）
export function creatureModel(R, sp, col, sad = false, detail = 1) {
  const r = withDetail(detail || 1, () => buildCreature(sp, col, { saddle: sad, herb: SPECIES[sp].diet === 'herb' })); const pt = PATTERN[sp];
      let pat = null;
      if (pt && pt[0]) { const base = col[0], acc = col[2]; const pc = pt[3] === 'accent' ? acc : pt[3] === 'light' ? shade(base, 1.55) : shade(base, 0.5); pat = [pt[0], pt[1], pt[2], hexToRgb(pc)]; }
      const P = r.p || {};
      const chit = r.shape === 'spider' || r.shape === 'scorpion', soft = P.fur || P.fluffy || r.shape === 'human' || r.shape === 'ape';
      const sf = clamp(1 / (Math.max(0.3, P.hip || P.bl || 1) * 0.05), 5, 45) * (r.shape === 'fish' ? 1.6 : P.feathers ? 1.4 : 1);
      const skin = chit || r.shape === 'human' || r.shape === 'ape' ? null : soft || r.shape === 'mammal' ? [sf, 0.6, 0.12, 0.04] : [sf, P.osteo || P.armor || P.croc ? 1.25 : 0.85, P.osteo || P.croc ? 0.22 : 0.15, r.shape === 'fish' || r.shape === 'marine' ? 0.5 : 0.18];
  return { mesh: R.mesh(r.geo), bones: r.bones, meta: r.meta, shape: r.shape, p: P, pat, skin, fur: !!(P.feathers || P.plumage || P.fluffy || P.fur || P.wool || r.shape === 'mammal' || r.shape === 'flyer'), spec: chit ? 0.55 : soft || P.feathers ? 0.06 : r.shape === 'fish' || r.shape === 'marine' ? 0.6 : 0.2 };
}
export const ALPHAS = { raptor: 2, carno: 1, rex: 2, allo: 1, spino: 1, giga: 1, saber: 1, direwolf: 2, sarco: 1, mega: 2, mosa: 1, thyla: 1, bary: 1, yuty: 1, dunkle: 1 };
// 地域の危なさ（0：平地・海岸 … 3：雪山・火山）。アルファの出やすさに使う
const DANGER = { beach: 0, grass: 0, hills: 0, ocean: 1, river: 1, forest: 1, swamp: 2, redwood: 2, mountain: 2, snow: 3, volcano: 3, abyss: 3 };
const ALPHA_P = [0, 0.004, 0.01, 0.018];
function dangerOf(bk) { if (!bk) return 0; let d = 0; for (const k of bk.split('|')) d = Math.max(d, DANGER[k] ?? 1); return d; }
// 振りかぶり→振り下ろし→戻しのキーフレーム（t:0〜1）。値は [肩の前後, 肩の開き, 肘, 胴のひねり, 胴の前傾]
const SWING_K = [[0, 0, 0, 0, 0, 0], [0.36, -2.75, 0.25, -1.55, 0.42, -0.14], [0.47, -1.6, 0.1, -0.7, 0.05, 0.12], [0.56, -0.45, -0.15, -0.18, -0.42, 0.3], [0.72, -0.62, -0.08, -0.35, -0.3, 0.2], [1, 0, 0, 0, 0, 0]];
export function swingPose(t) {
  t = clamp(t, 0, 1); let i = 0; while (i < SWING_K.length - 2 && t > SWING_K[i + 1][0]) i++;
  const a = SWING_K[i], b = SWING_K[i + 1], u = (t - a[0]) / (b[0] - a[0]), e = u * u * (3 - 2 * u);
  return [1, 2, 3, 4, 5].map(k => a[k] + (b[k] - a[k]) * e);
}
export function humanAnim(rig, ph, amp, atk, T, moving, opts = {}) {
  const R = rig.rot, O = rig.off; const set = (b, x, y = 0, z = 0) => { R[b * 3] += x; R[b * 3 + 1] += y; R[b * 3 + 2] += z; };
  const dt = Math.min(0.1, Math.max(0, T - (rig._t ?? T))); rig._t = T;
  const sm = (n, v, sp = 7) => (rig[n] = rig[n] == null ? v : rig[n] + (v - rig[n]) * Math.min(1, dt * sp));
  amp = sm('_amp', amp, 7); const cr = sm('_cr', opts.crouch ? 1 : 0), si = sm('_si', opts.sit ? 1 : 0, 9), swm = sm('_sw', opts.swim ? 1 : 0, 5), ko = sm('_ko', opts.ko ? 1 : 0, 4), hold = sm('_hd', opts.hold ? 1 : 0, 9), aim = sm('_aim', opts.aim ? 1 : 0, 12);
  const run = clamp((amp - 0.55) / 0.45, 0, 1), s = Math.sin(ph), c = Math.cos(ph), idle = 1 - Math.min(1, amp * 3);
  // 脚：振り出しで膝を曲げる
  const legA = amp * (0.72 + run * 0.38) * (1 - si) * (1 - swm * 0.7);
  set(8, -s * legA); set(10, s * legA);
  set(9, (Math.max(0, c) * (0.55 + run * 0.95) + 0.06) * amp * (1 - si)); set(11, (Math.max(0, -c) * (0.55 + run * 0.95) + 0.06) * amp * (1 - si));
  // 腰の上下・ひねり、上半身の逆ひねり、走ると前傾
  O[1] += (Math.abs(c) - 0.6) * 0.035 * amp * (1 - si);
  set(0, run * 0.1 * amp, s * 0.09 * amp, 0); set(1, 0.06 * run, -s * 0.13 * amp, 0); set(2, -0.06 * run, s * 0.05 * amp, 0);
  // 腕：脚と逆に振り、走ると肘を曲げる
  const armA = amp * (0.5 + run * 0.55);
  set(4, s * armA, 0, 0.07 + run * 0.06); set(6, -s * armA, 0, -0.07 - run * 0.06);
  set(5, -0.16 - run * 1.0 * amp - Math.max(0, s) * 0.25 * amp); set(7, -0.16 - run * 1.0 * amp - Math.max(0, -s) * 0.25 * amp);
  // 待機：呼吸・重心移動・視線
  const br = Math.sin(T * 1.4);
  set(1, br * 0.015); set(4, 0, 0, br * 0.02 * idle); set(6, 0, 0, -br * 0.02 * idle);
  set(0, 0, 0, Math.sin(T * 0.33) * 0.03 * idle); set(8, 0, 0, Math.sin(T * 0.33) * 0.03 * idle); set(10, 0, 0, Math.sin(T * 0.33) * 0.03 * idle);
  set(2, Math.sin(T * 0.47) * 0.035 * idle, Math.sin(T * 0.23) * 0.14 * idle, 0);
  // 持つ・攻撃・構え
  R[6 * 3] += -0.35 * hold; R[7 * 3] += -0.6 * hold;
  // 指：普段は力を抜いて少し丸め、物を持つと握り込む（右手 14/15、左手 12/13）
  if (rig.n >= 16) {
    const fist = opts.fist ? 1 : 0, relax = 0.12 + Math.sin(T * 0.7) * 0.03, gR = Math.max(hold * 0.85, fist * 1.25, relax), gL = Math.max(fist * 1.25, relax + (opts.twoHand ? hold * 0.9 : 0));
    R[14 * 3 + 2] += gR; R[15 * 3 + 1] += -0.55 * Math.min(1, gR); R[15 * 3 + 2] += 0.3 * Math.min(1, gR);
    R[12 * 3 + 2] += -gL; R[13 * 3 + 1] += 0.55 * Math.min(1, gL); R[13 * 3 + 2] += -0.3 * Math.min(1, gL);
  }
  if (opts.swing != null && opts.swing > 0) { const [sh, sp, el, tw, ln] = swingPose(opts.swing); set(6, sh, 0, -0.1 + sp); set(7, el); set(1, ln, tw); set(2, -ln * 0.4, -tw * 0.3); set(4, -0.25 * Math.abs(tw), 0, 0.12); set(0, ln * 0.3, tw * 0.4); }
  else if (atk > 0) { set(6, -1.6 * atk - (opts.aim ? 0 : 0.4 * (1 - atk)), 0, -0.1); set(7, -0.5 * atk); set(1, 0.05 * atk, -0.35 * atk); }
  if (aim > 0.01) { R[18] = lerp(R[18], -1.45, aim); R[21] = lerp(R[21], 0, aim); R[12] = lerp(R[12], -1.3, aim); R[14] = lerp(R[14], -0.5, aim); }
  // 泳ぐ
  if (swm > 0.01) { set(1, 0.9 * swm); set(8, (0.3 + s * 0.5) * swm); set(10, (0.3 - s * 0.5) * swm); set(4, (-2.4 + Math.sin(T * 3) * 0.5) * swm); set(6, (-2.4 - Math.sin(T * 3) * 0.5) * swm); }
  // 座る（騎乗）
  if (si > 0.01) { R[24] = lerp(R[24], -1.4, si); R[30] = lerp(R[30], -1.4, si); R[27] = lerp(R[27], 1.3, si); R[33] = lerp(R[33], 1.3, si); R[26] = lerp(R[26], 0.4, si); R[32] = lerp(R[32], -0.4, si); }
  // しゃがむ
  if (cr > 0.01) { set(8, -0.9 * cr); set(10, -0.9 * cr); set(9, 1.4 * cr); set(11, 1.4 * cr); set(1, 0.35 * cr); O[1] += -0.35 * cr; }
  // 気絶
  if (ko > 0.01) { R[0] = lerp(R[0], -1.5, ko); O[1] += -0.75 * ko; }
}
