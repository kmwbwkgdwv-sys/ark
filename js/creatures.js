import {acquire,groupAlert,habitat,groupSize,provoke,rememberKill,roomFor,selectThreat} from './ecology.js';
import {clearJaw} from './profiles.js';
import {footChase, impact, chaseSpeed, outrun} from './pursuit.js';
import {walkBody,canStep} from './passage.js';
import { humanStride, animalStride } from './motion.js';
// 生物：AI・テイム・騎乗・繁殖・ボス・同期
import { G } from './state.js';
import {land,visible,sense,browse,recruit} from './wildlife.js';
import { SPECIES, calcStats, wildLevelPoints, tameFoodValue, canEat, PALETTE, MAX_TAME_LV, tameXpNeed, STAT_KEYS, PATTERN, canLevel, weightMul, speeds, incubRange, comfortFoods, growthStage } from './data/species.js';
import { ITEMS, item, ENGRAMS } from './data/items.js';
import { buildCreature, Rig, shade, buildMisc } from './models.js';
import { MP } from './creatureModels.js';
import { MOVES, KDUR, rideSet } from './rideAtk.js';
import { withDetail, Geo } from './engine/geom.js';
import { m4, m4Compose, m4Mul, m4Invert, clamp, lerp, rnd, rndi, pick, angDiff, uid, TAU, hexToRgb } from './engine/math.js';
import { Mixer, twoBoneIK, qAxis, qRot } from './glb.js';
import { SEA, WS, B, NODE, biomeKey, ABYSS, inAbyssW, BOUND } from './world.js';
import { CF, NARROW_R } from './caveGen.js';
const CAVE_OK = new Set(['bary', 'thyla', 'direwolf', 'megalania', 'saber', 'raptor', 'otter']); // v12.5：洞窟に入れる中型（狭い抜け道も通れる）
import * as Inv from './inventory.js';
import { ABIL, crWeight, dmgMul, takenMul, spdMul, abilTick, onBite, radarActive, isThreat, riderSpecialS } from './abilities.js';

const FOODVAL = { berry: 25, rawmeat: 50, prime: 60, cookmeat: 30, cookprime: 45, spoiled: 15, kib: 90, wyv_milk: 70 };
const EGG_ITEM = { s: 'egg_s', m: 'egg_m', l: 'egg_l' };
// v11.9：ネットが効かない大型の生き物（ボス・ワイバーンも効かない）
const NET_IMMUNE = new Set(['rex', 'giga', 'spino', 'yuty', 'acro', 'bronto', 'diplo', 'brachio', 'mammoth', 'paracer', 'quetz', 'mosa', 'plesio', 'basilo', 'krono', 'theri', 'megather']);
const NOCT = new Set(['bat', 'spider', 'thyla', 'direwolf', 'saber', 'scorp', 'troodon']); // 夜行性：夜は好戦的、昼はおとなしく眠りがち
const SCAV = new Set(['argent', 'compy', 'dimorph', 'dilo', 'ptera', 'troodon', 'hyaeno', 'rhampho']); // 腐肉食：近くで生き物が死ぬと集まってくる（v12：ディロ・プテラ・トロオドン・ヒアエノドン・ランフォも）
// v12：突進する角・頭突きの生き物／尾を武器にする生き物
const CHARGE = new Set(['trike', 'kentro', 'pachy', 'pachyrh', 'styraco', 'rhino', 'mammoth', 'chalico', 'daeodon', 'andrew']);
const TAILW = new Set(['stego', 'ankylo', 'kentro', 'saurope', 'doed', 'bronto', 'diplo', 'brachio']);
// v12：襲う前の威嚇（0咆哮・1身を低く構える・2襟巻きを震わせる・3足踏み・4金切り声・5顎を鳴らす・6シューッ）
export const WARN_N = ['roar', 'crouch', 'frill', 'stomp', 'screech', 'jaw', 'hiss'];
function warnStyle(c, sz) { const s = SPECIES[c.sp], sh = (MP[c.sp] || {}).shape; if (!s || s.boss) return -1;
  if (s.swim) return 5; if (sh === 'spider' || sh === 'scorpion') return 6; if (c.sp === 'dilo') return 2;
  if (s.fly) return sh === 'dragon' && c.sp !== 'griffin' ? 0 : 4; if (s.diet === 'herb') return 3; return sz >= 1.25 ? 0 : 1; }
const warnDur = (k, sz) => k === 0 ? 1.5 + Math.min(0.5, Math.max(0, sz - 1.25) * 0.35) : k === 1 ? 1.25 + Math.min(0.3, sz * 0.2) : k === 3 ? 1.7 : k === 2 ? 1.6 : 1.4; // 1.2〜2.0秒（同じ値をホストとゲストで計算）
const hid = (id) => { id = String(id); let h = 7; for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) | 0; return h >>> 0; };
const NEST = new Set(['raptor', 'dilo', 'carno', 'trike', 'pachy', 'parasaur', 'compy', 'galli', 'iguano', 'kentro', 'yuty']); // 野生の巣を作る
const MAT_TIME = { s: 1500, m: 2400, l: 3600, n: 2400 };
export const eggTime = (e) => MAT_TIME[e.size || 'm'] * 0.12 / (G.BREED_MULT || 1); // 卵が孵るまでの秒数（適温のとき）
const sx = (c) => SPECIES[c.sp];
// Wild primary hits, before individual melee points, herd and environmental bonuses.
// Riding, skills and tamed combat retain the island's companion balance.
export const WILD_DAMAGE=Object.freeze({
  rex:62,raptor:15,allo:35,stego:42,ankylo:50,dilo:10,direwolf:33,theri:52,
  mammoth:48,megather:32,daeodon:29,deinon:30,dimorph:23,direbear:50,
  trike:32,argent:25,mega:40,spino:40,giga:1000,bronto:60,carno:35,
  compy:4,bary:35,sarco:35,saber:29,castor:28,megalania:10,kapro:25,
  yuty:55,arthro:18,scorp:15,piranha:22,spider:10,thyla:40
});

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
      id, sp, lv, sex: o.sex || (Math.random() < 0.5 ? 'M' : 'F'), col: o.col || this.rollColors(sp), alpha: !!o.alpha, elite: !!o.elite,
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
    if (s.swim) { const wy = G.world.waterY(x, z); c.y = Math.min(wy - 2, Math.max(G.world.groundH(x, z) + 1.5, wy - 6)); }
    this.list.set(id, c); return c;
  }
  // v7.1：野生の色は種ごとに6パターンまで（毎回ちがう色だと、湧くたびに新しい3Dモデルを作ってスマホが固まり、メモリも増え続けるため）
  // v11：エリート（Lv160〜200）の特別な色：白金の体に紫の模様、金色の差し色（種ごとに1パターンだけ＝モデルを増やしすぎない）
  eliteColors(sp) { const b = SPECIES[sp].col; const mix = (h, t, k) => { const c = (sh) => Math.round(((h >> sh) & 255) * (1 - k) + ((t >> sh) & 255) * k); return (c(16) << 16) | (c(8) << 8) | c(0); }; return [mix(b[0], 0xeee2c0, 0.7), mix(b[1], 0x4a2f6e, 0.75), 0xffcc3a]; }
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
  // v11：危険度ランク（1〜5）。境界は周りの数か所の平均でなだらかに変わる（ホストだけが計算。50m単位でキャッシュ）
  rankPt(x, z) {
    const W = G.world, b = W.biomeAt(x, z);
    if (b === B.OCEAN) { if (inAbyssW(x, z, 200)) return 5; const h = W.terrainH(x, z); return h < -40 ? 5 : h < -24 ? 4 : 2; }
    const r = W.regionAt(x, z, b); return RANK[r] ?? RANK[biomeKey(b)] ?? 2;
  }
  rankAt(x, z) {
    const key = Math.round(x / 50) + ',' + Math.round(z / 50), m = this.rankC || (this.rankC = new Map()); const hit = m.get(key); if (hit != null) return hit;
    let s = this.rankPt(x, z) * 2, n = 2; for (let k = 0; k < 6; k++) { const a = k / 6 * TAU; s += this.rankPt(x + Math.cos(a) * 75, z + Math.sin(a) * 75); n++; }
    const v = Math.round(s / n * 100) / 100; if (m.size > 6000) m.clear(); m.set(key, v); return v;
  }
  // v11：レベル帯（ランク1：1〜30／2：15〜60／3：30〜100／4：60〜150／5：100〜150、ワイバーンは190まで）。3〜5%で「驚きの高レベル」
  wildLevel(rf, s, o = {}) {
    rf = clamp(rf || 1, 1, 5); const i = Math.floor(rf), f = rf - i, A = LV_BAND[i], Bn = LV_BAND[Math.min(5, i + 1)];
    let lo = A[0] + (Bn[0] - A[0]) * f, hi = A[1] + (Bn[1] - A[1]) * f; if (s.wyvern) { lo = Math.max(lo, 100); hi = 190; }
    let lv = lo + Math.pow(Math.random(), 1.5) * (hi - lo); lv = Math.max(1, 5 * Math.round(lv / 5)); lv = Math.min(lv, s.wyvern ? 190 : 150);
    if (!s.boss && Math.random() < (o.surp ?? SURP)) { if (rf < 3.5 && !o.cave) return { lv: 5 * rndi(20, 30), surp: true }; return { lv: 5 * rndi(32, 40), elite: true }; }
    return { lv };
  }
  // v11：その場所のランクに合わない種類は出にくく（1つ上のランクの種は少しだけ／2つ以上上は出ない）。ランク1には大型の肉食は出ない
  rankWeight(k, rf) {
    const S = SPECIES[k], mr = SP_RANK[k] ?? 2, d = mr - rf; let w = d <= 0 ? (d > -1 ? 1.25 : 1) : d < 1 ? 1 - d * 0.82 : d < 2 ? 0.18 * (2 - d) : 0;
    if (rf < 1.6 && S.diet === 'carn' && (S.temper === 'aggressive') && S.me >= 25) w = 0;
    if (k === 'theri') w *= 0.4; return w;
  }
  spawnPack(x, z, bk, area = 's', home = null, safe = false, deep = 0, budget=Infinity, forced=null) {
    let opts = this.biomeSpecies(bk);
    if (area !== 's') { const cv = G.world.caves[+area.slice(1)], th = cv && cv.theme, TW = { swamp: { spider: 1.6, arthro: 1.5, bat: 0.8 }, magma: { scorp: 1.7, arthro: 1.4, spider: 0.6 }, ice: { megalania: 1.5, bat: 1.4, scorp: 0.6 }, crystal: { bat: 1.4, spider: 1.2 }, moss: { spider: 1.3, megalania: 1.2 } }[th] || {}; opts = opts.map(([k, w]) => [k, w * (TW[k] || 1)]); }
    const rf = area === 's' ? (bk.startsWith('abyss') ? 5 : this.rankAt(x, z)) : 3;
    if (area === 's') opts = opts.map(([k, w]) => [k, w * this.rankWeight(k, rf)]).filter(o => o[1] > 0.001);
    // v9：拠点のまわり（建物から25m以内）には、敵対する恐竜は新しく湧かない
    if (safe) opts = opts.filter(([k]) => { const t = SPECIES[k].temper; return t !== 'aggressive' && t !== 'territorial' && (safe !== 'base' || SPECIES[k].diet !== 'carn'); }); // 近く・背後は敵対しない種類だけ。v12.2：拠点（建物から30m）は肉食も湧かない（v12.4：近くの湧きまで肉食を外していたのを直した）
    // v9：夜は肉食・夜行性の生き物が少し出やすい（視界の悪さと合わせて夜の緊張感）
    const nt = G.game && G.game.night || 0; if (nt > 0.55 && area === 's') opts = opts.map(([k, w]) => { const S = SPECIES[k]; return [k, w * (NOCT.has(k) ? 2 : S.diet === 'carn' && S.temper === 'aggressive' ? 1.45 : 1)]; });
    if(forced)opts=opts.filter(([id])=>id===forced);
    if(area==='s')opts=habitat(this,x,z,bk,opts);
    if (!opts.length) return 0; let tot = 0; for (const o of opts) tot += o[1]; let r = Math.random() * tot, sp = opts[0][0];
    for (const [k, w] of opts) { r -= w; if (r <= 0) { sp = k; break; } }
    const s=SPECIES[sp],surface=area==='s';
    const pack=surface?groupSize[sp]||s.pack:s.pack;
    const cap=surface?opts.find(q=>q[0]===sp)[2]:Infinity;
    if(surface&&budget<pack[0]&&groupSize[sp])return 0;
    const n=Math.min(cap,budget,rndi(...pack)),players=surface?this.surfacePlayers():[];
    let made=0;
    if (area === 's' && s.temper === 'aggressive' && s.me >= 25) for (const sp0 of G.world.spawns) if ((sp0.diff || 1) <= 1 && Math.hypot(sp0.x - x, sp0.z - z) < 260) return 0; // やさしい海岸を守る
    if (s.deep && G.world.terrainH(x, z) > -20) return 0;
    let lead = null;
    for (let k = 0; k < n; k++) {
      let px,pz;
      if(surface){
        const radius=Math.max(6,s.r*s.sc*3.6);
        let valid=false;
        for(let attempt=0;attempt<6&&!valid;attempt++){
          const a=rnd(0,TAU),r=k===0&&attempt===0?0:rnd(2,radius);
          px=x+r*Math.cos(a);pz=z+r*Math.sin(a);
          valid=roomFor(this,sp,px,pz,players,SPN.min);
        }
        if(!valid)continue;
      }else{px=x+rnd(-5,5);pz=z+rnd(-5,5)}
      const cvD = area === 's' ? 0 : G.world.caves[+area.slice(1)].ent.diff;
      const LV = area === 's' ? this.wildLevel(rf, s) : this.wildLevel(clamp(2.2 + cvD * 0.6 + deep * 0.8, 1, 5), s, { cave: true }); let lv = LV.lv; // v12.5：洞窟の奥ほど高レベル
      // v7.2：アルファは危険な地域だけ・まれに（草原や海岸のような平地では出ない。以前はどこでも3%で、近くに湧かせる仕組みと重なって多すぎた）
      const alpha = area === 's' && s.temper === 'aggressive' && !s.cave && Math.random() < ALPHA_P[dangerOf(bk)] && !G.world.spawns.some(q => (q.diff || 1) <= 2 && Math.hypot(q.x - x, q.z - z) < 400);
      const ab = area === 's' && bk.startsWith('abyss'), cvA = area !== 's' && G.world.caves[+area.slice(1)] && G.world.caves[+area.slice(1)].ent.abyss, alphaA = alpha || (ab || cvA) && !lead && s.temper === 'aggressive' && Math.random() < 0.18;
      const elite = !!LV.elite && !alphaA && !cvA;
      const c = this.make(sp, px, pz, { lv: alphaA ? Math.min(Math.min(lv, 150) * 2 + 30, 300) : cvA ? 5 * rndi(26, 40) : lv, alpha: alphaA, elite, col: elite ? this.eliteColors(sp) : undefined, area, home: home || { x, z }, y: area !== 's' ? G.world.groundH(px, pz) + (s.fly ? 3 : 0) : undefined });
      if (ab || cvA) { c.abyss = true; if (Math.random() < 0.32) { c.vr = 'abyss'; c.col = [shade(c.col[0], 0.45), shade(c.col[1], 0.5), 0x9a40ff]; c.hp = calcStats(c).hp; } } // 深淵の変異種：黒っぽく紫に光り、強く、噛まれると毒
      if (n > 1) { if (!lead) lead = c; else c.herd = lead.id; }
      c.dng = area === 's' ? dangerOf(bk) : 2;
      if (area !== 's' && !c.alpha) { const zc = G.world.zoneAt(c.x, c.z), room = zc ? G.world.caveCeilAt(c.x, c.z, zc) - G.world.groundH(c.x, c.z) : 0, R = Math.random(); // v12.5：待ち伏せ
        if ((c.sp === 'spider' || c.sp === 'megalania') && room > 4.5 && R < 0.55) c.amb = 'ceil'; else if (c.sp === 'bat' && room > 4 && R < 0.75) c.amb = 'roost'; else if ((c.sp === 'scorp' || c.sp === 'arthro') && R < 0.45) c.amb = 'bury';
        if (c.amb === 'bury') c.y = G.world.groundH(c.x, c.z) - s.h * this.scaleOf(c) * 0.9; else if (c.amb) { c.y = G.world.caveCeilAt(c.x, c.z, zc) - 0.05; c.flying = false; } }
      this.announce(c);made++;
    }
    return made;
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
  // v9：島全体に何百体も置くのはやめて、プレイヤーのまわりだけに湧かせる（スマホの負荷と通信量を減らす）
  initialSpawn() {
    for (let k = 0; k < 10; k++) this.playerSpawnTick(true);
    for (const c of G.world.caves) this.spawnCave(c);
  }
  // v12.5：洞窟の生き物：部屋ごとの暗がり・天井・地面の中に潜んで待ち伏せる高レベルの生き物、地底湖の魚、ドームの主（狭い抜け道は通れない大物）
  spawnCave(cv) {
    const pts = cv.spawnPts || []; if (!pts.length) return; const area = 'c' + cv.id;
    if (cv.bossPt && ![...this.list.values()].some(c => c.guard && c.area === area && !c.dead)) this.spawnGuardian(cv);
    const land = pts.filter(p => p.k === 'land'), water = pts.filter(p => p.k === 'water'), nL = Math.min(land.length, 3 + cv.ent.diff * 2);
    const sh = land.slice().sort(() => Math.random() - 0.5); for (let k = 0; k < nL; k++) { const p = sh[k]; this.spawnPack(p.x, p.z, 'cave', area, { x: p.x, z: p.z }, false, p.deep); }
    for (const p of water.slice(0, 2 + cv.ent.diff)) this.spawnWaterPack(cv, p);
  }
  spawnWaterPack(cv, p) {
    const th = cv.theme, sp = th === 'crystal' && Math.random() < 0.35 ? 'eel' : th === 'swamp' || th === 'moss' ? (Math.random() < 0.3 ? 'sarco' : 'piranha') : 'piranha', S = SPECIES[sp]; if (!S) return;
    const n = sp === 'sarco' ? 1 : rndi(S.pack[0], S.pack[1]), LV = this.wildLevel(clamp(2.4 + cv.ent.diff * 0.6 + (p.deep || 0) * 0.6, 1, 5), S, { cave: true }); let lead = null;
    for (let k = 0; k < n; k++) { const x = p.x + rnd(-2, 2), z = p.z + rnd(-2, 2), W = G.world; if (W.caveSolid(cv, x, z)) continue;
      const c = this.make(sp, x, z, { lv: LV.lv, area: 'c' + cv.id, home: { x: p.x, z: p.z }, y: S.swim ? W.waterY(x, z) - 1.5 : W.groundH(x, z) }); c.dng = 2; if (!lead) lead = c; else c.herd = lead.id; this.announce(c); }
  }
  spawnGuardian(cv) {
    const th = cv.theme, sp = th === 'magma' || th === 'swamp' ? 'arthro' : th === 'moss' && cv.id % 2 ? 'arthro' : 'megalania', S = SPECIES[sp]; if (!S) return; const p = cv.bossPt;
    const lv = Math.min(300, 5 * rndi(24, 34) + cv.ent.diff * 20);
    const c = this.make(sp, p.x, p.z, { lv, alpha: true, area: 'c' + cv.id, home: { x: p.x, z: p.z }, y: G.world.groundH(p.x, p.z) }); c.guard = true; c.sc = S.sc * 1.45; c.hp = calcStats(c).hp; c.dng = 3; this.announce(c);
  }
  // 洞窟に入れる大きさ（ティラコレオ・バリオニクス・ダイアウルフ・メガラニアなどは少し大きくても入れる）
  caveFit(c) { const s = SPECIES[c.sp]; return s.r * this.scaleOf(c) <= ((ABIL[c.sp] && ABIL[c.sp].cave) || CAVE_OK.has(c.sp) ? 1.6 : 1.0); }
  // 待ち伏せ：天井にぶら下がる・地面に潜る。プレイヤーが近づくと落ちてくる／飛び出す
  ambushTick(c, dt, players, s) {
    const W = G.world, zone = W.zoneAt(c.x, c.z); if (!zone || zone.kind !== 'cave') { c.amb = null; return false; }
    const h = s.h * this.scaleOf(c);
    if (c.ambE > 0) { c.ambE += dt; const k = Math.min(1, c.ambE / 0.7), g = W.groundH(c.x, c.z); c.y = g - h * 0.9 * (1 - k); c.vx = c.vz = 0; if (Math.random() < dt * 20) G.fx && G.fx.p(c.x + rnd(-0.8, 0.8), g + 0.1, c.z + rnd(-0.8, 0.8), rnd(-1, 1), rnd(1, 3), rnd(-1, 1), 0.8, [0.45, 0.4, 0.34], 0.8, rnd(0.1, 0.25), false, 6); if (k >= 1) { c.amb = null; c.ambE = 0; c.y = g; return false; } return true; }
    const trig = c.amb === 'bury' ? 4.6 : c.amb === 'roost' ? 12 : 6.5; let tp = null;
    for (const p of players) { if (p.dead || p.area !== c.area) continue; if (Math.hypot(p.x - c.x, p.z - c.z) < trig && Math.abs(p.y - (c.amb === 'bury' ? c.y + h : W.groundH(c.x, c.z))) < 6) { tp = p; break; } }
    if (c.amb === 'bury') c.y = W.groundH(c.x, c.z) - h * 0.9; else c.y = W.caveCeilAt(c.x, c.z, zone) - 0.05;
    c.vx = c.vz = 0; c.spdNow = 0; c.flying = false;
    if (tp || c.ambHit) { this.ambushGo(c, tp); return c.amb === 'bury'; }
    return true;
  }
  ambushGo(c, tp) {
    const k = c.amb; c.ambHit = false; const s = sx(c);
    if (k === 'bury') { c.ambE = 0.0001; } else { c.amb = null; c.vy = -2; if (k === 'roost') c.flying = true; }
    if (tp) { c.target = tp.mt && this.get(tp.mt) ? { k: 'c', id: tp.mt } : { k: 'p', id: tp.code }; c.state = 'chase'; c.hadTarget = true; c.warnT = 0; }
    G.game.netFx('rroar', { x: c.x, y: c.y, z: c.z }, [+(s.r * this.scaleOf(c)).toFixed(1), c.sp === 'bat' ? 2 : c.sp === 'megalania' ? 5 : 4]); // 威嚇の声（全員の画面で）
    if (G.fx) for (let q = 0; q < 10; q++) G.fx.p(c.x + rnd(-1, 1), c.y + (k === 'bury' ? 0.2 : -0.3), c.z + rnd(-1, 1), rnd(-1, 1), k === 'bury' ? rnd(1, 3) : rnd(-2, 0), rnd(-1, 1), 1, [0.5, 0.45, 0.38], 0.7, rnd(0.12, 0.3), false, 6);
    void s;
  }
  // ホストを引き継いだとき：遠くの野生の恐竜を補充
  fillSpawn() { for (let k = 0; k < 6; k++) this.playerSpawnTick(true); } // 引き継いだ野生の恐竜（位置・体力・気絶値）はそのまま。足りない分だけ足す
  // ===== v9：マルチプレイ対応の湧き（セッションホストだけが全員の位置を見て計算し、結果を同期） =====
  // ・各プレイヤーのまわり25〜130mのドーナツ型の範囲にだけ湧く（目の前に急に出ない）
  // ・1人のまわり最大18体（軽量モード15体）・島全体で最大80体。近くにいる仲間とは湧き枠を共有（重ねて数える）
  // ・全員から180m以上離れた野生の生き物は消える（気絶中・テイム中・テイム済み・ボスは消えない）
  surfacePlayers(alive = true) { return G.game.playerPositions().filter(p => p.area === 's' && (!alive || !p.dead)); }
  nearestDist(x, z, pls) { let d = 1e9; for (const p of pls) { const q = Math.hypot(p.x - x, p.z - z); if (q < d) d = q; } return d; }
  // v11.4：湧きの設定（ホストの画質に合わせる）。近く（25〜130m）は今までより少し多め＋遠く（130m〜見える距離の手前）にも群れを置いて、遠くにも恐竜が見えるように
  spnCfg() { const st = G.settings || {}, q = st.lite ? 0 : clamp((st.quality ?? 1) + 1, 1, 3); const far = [170, 210, 250, 290][q];
    return { far, farN: [10, 15, 20, 26][q], nearN: [20, 26, 30, 34][q], world: [120, 160, 200, 240][q], despawn: far + 60 }; } // v12.4：湧く数を増やした
  // v11.5：プレイヤーが見ている方向の背後（後ろ約130°）か。背後や近く（60m以内）には敵対する恐竜を湧かせない（後ろからの奇襲を減らす）
  behindOf(pl, x, z) { const vy = pl.vy ?? pl.ry; if (vy == null) return false; const dx = x - pl.x, dz = z - pl.z, d = Math.hypot(dx, dz) || 1; return (Math.sin(vy) * dx + Math.cos(vy) * dz) / d < -0.42; }
  behindAny(x, z, pls, R = 260) { for (const p of pls) if (Math.abs(p.x - x) < R && Math.abs(p.z - z) < R && Math.hypot(p.x - x, p.z - z) < R && this.behindOf(p, x, z)) return true; return false; }
  inSpawnRange(x, z, pls) { const d = this.nearestDist(x, z, pls); return d >= SPN.min && d <= this.spnCfg().far; }
  // v10：2点の間が地形でさえぎられているか（岩陰に隠れる判定）
  losBlocked(x0, y0, z0, x1, y1, z1) { for (let k = 1; k < 8; k++) { const t = k / 8, x = x0 + (x1 - x0) * t, z = z0 + (z1 - z0) * t, y = y0 + (y1 - y0) * t; if (G.world.terrainH(x, z) > y + 1) return true; } return false; }
  nearBase(x, z, r = SPN.safe) { for (const id of G.build.near(x, z, r)) { const s = G.build.st.get(id); if (s && Math.hypot(s.x - x, s.z - z) < r) return true; } return false; }
  despawnTick() {
    const pls = this.surfacePlayers(false); const D = this.spnCfg().despawn;
    for (const c of [...this.list.values()]) {
      if (c.tamed || c.boss || c.ko || c.tame || c.carriedBy || c.rider || c.area !== 's') continue;
      let near = false; for (const p of pls) if (Math.abs(p.x - c.x) < D && Math.abs(p.z - c.z) < D && Math.hypot(p.x - c.x, p.z - c.z) < D) { near = true; break; }
      if (!near) this.remove(c.id);
    }
  }
  playerSpawnTick(fast = false) {
    const W = G.world, pls = this.surfacePlayers(); if (!pls.length) return;
    const cf = this.spnCfg(), per = cf.nearN + cf.farN, worldCap = Math.min(cf.world, Math.max(per + 6, per * pls.length));
    let tot = 0; for (const c of this.list.values()) if (!c.tamed && !c.boss && !c.dead && c.area === 's') tot++;
    // Rotate first pick so the host cannot monopolise the shared population budget.
    const offset=(this.spawnTurn||0)%pls.length;
    this.spawnTurn=offset+1;
    for (const pl of pls.slice(offset).concat(pls.slice(0,offset))) {
      if (tot >= worldCap) return;
      let near = 0, far = 0, sea = 0; for (const c of this.list.values()) { if (c.tamed || c.boss || c.dead || c.area !== 's') continue; const dx = c.x - pl.x, dz = c.z - pl.z; if (Math.abs(dx) > cf.far || Math.abs(dz) > cf.far) continue; const d = Math.hypot(dx, dz); if (d > cf.far) continue; if (sx(c).swim) sea++; else if (d < SPN.near) near++; else far++; }
      // 近く・遠くのそれぞれで、足りなければ群れを出す（少ない時は一度に2〜3つ）
      let pN = near >= cf.nearN ? 0 : fast || near < cf.nearN * 0.7 ? 3 : 2, pF = far >= cf.farN ? 0 : fast || far < cf.farN * 0.7 ? 2 : 1, pS = sea < SPN.ocean ? 1 : 0;
      for (let k = 0; k < 30 && (pN > 0 || pF > 0 || pS > 0) && tot < worldCap; k++) {
        const ring = pN > 0 && (pF <= 0 || k % 2 === 0) ? 0 : 1, r0 = ring ? SPN.near : SPN.min, r1 = ring ? cf.far : SPN.near;
        const a = Math.random() * TAU, r = Math.sqrt(rnd(r0 * r0, r1 * r1)), x = pl.x + Math.cos(a) * r, z = pl.z + Math.sin(a) * r;
        if (x < BOUND.x0 + 30 || x > BOUND.x1 - 30 || z < BOUND.z0 + 30 || z > BOUND.z1 - 30 || W.zoneAt(x, z) || !this.inSpawnRange(x, z, pls)) continue;
        const h = W.terrainH(x, z);
        const behind = this.behindAny(x, z, pls, cf.far + 10); if (behind && Math.random() < (ring ? 0.3 : 0.5)) continue; // 背後には少なめ（湧いても敵対しない種類だけ）
        const calm = behind || this.nearestDist(x, z, pls) < 60;
        if (h < -6) { if (pS <= 0 || h < -39) continue; const n = this.spawnPack(x,z,'ocean','s',null,calm,0,Math.min(worldCap-tot,SPN.ocean-sea)); if (n) { tot += n; sea += n; pS--; } continue; }
        if ((ring ? pF : pN) <= 0) continue;
        if (h < 0.8 || W.noBuild(x, z) || W.slope(x, z) > 0.4) continue;
        const n = this.spawnPack(x, z, this.spawnKey({ x, z, b: W.biomeAt(x, z) }), 's', null, this.nearBase(x, z) ? 'base' : calm,0,Math.min(worldCap-tot,ring?cf.farN-far:cf.nearN-near)); if (n) { tot += n; if (ring) { far += n; pF=far>=cf.farN?0:pF-1; } else { near += n; pN=near>=cf.nearN?0:pN-1; } }
      }
    }
  }
  wildCount() { let s = 0, o = 0; for (const c of this.list.values()) if (!c.tamed && !c.boss && c.area === 's') { if (sx(c).swim) o++; else s++; } return { s, o }; }
  // むずかしい目覚める場所のまわりには肉食恐竜が集まる（リスポーン狩り）
  denTick() {
    const pls = this.surfacePlayers(); if (!pls.length) return;
    const DEN = { grass: ['raptor', 'carno', 'dilo'], beach: ['raptor', 'dilo', 'carno'], forest: ['raptor', 'thyla', 'carno', 'allo'], redwood: ['thyla', 'raptor', 'allo'], snow: ['direwolf', 'saber', 'yuty'], volcano: ['carno', 'raptor', 'rex', 'allo'], mountain: ['raptor', 'carno', 'allo'], swamp: ['raptor', 'kapro', 'carno'] };
    for (const sp0 of G.world.spawns) {
      if ((sp0.diff || 1) < 3) continue; const want = sp0.diff >= 4 ? 8 : 5; let k = 0;
      for (const c of this.list.values()) if (!c.tamed && !c.dead && c.area === 's' && sx(c).temper === 'aggressive' && sx(c).diet === 'carn' && Math.hypot(c.x - sp0.x, c.z - sp0.z) < 170) k++;
      if (k >= want) continue;
      const a = Math.random() * Math.PI * 2, r = 60 + Math.random() * 80, x = sp0.x + Math.cos(a) * r, z = sp0.z + Math.sin(a) * r; if (!this.inSpawnRange(x, z, pls) || this.nearBase(x, z) || this.nearestDist(x, z, pls) < 60 || this.behindAny(x, z, pls)) continue;
      const b = G.world.biomeAt(x, z); if (b === B.OCEAN) continue; const reg = G.world.regionAt(x, z, b); const list = DEN[reg] || DEN[biomeKey(b)] || DEN.grass; const spn = list[Math.floor(Math.random() * list.length)];
      const cf=this.spnCfg(),cap=Math.min(cf.world,Math.max(cf.farN+cf.nearN+6,(cf.farN+cf.nearN)*pls.length));
      const live=[...this.list.values()].filter(o=>!o.dead&&!o.boss&&!o.tamed&&o.area==='s').length;
      if(live>=cap)break;
      this.spawnPack(x,z,this.spawnKey({x,z,b}), 's', null,false,0,Math.min(want-k,cap-live),spn);
    }
  }
  // ---- 深淵の島（v7）：海峡の凶暴な海の生き物・ワイバーンと巣・アルファのワイバーン。誰も近くにいなければ何もしない ----
  abyssTick() {
    const W = G.world; if (!W.wyvNests) return; const AX = ABYSS.x * WS, AZ = ABYSS.z * WS, pls = G.game.playerPositions().filter(p => p.area === 's' && !p.dead);
    if (!pls.some(p => Math.hypot(p.x - AX, p.z - AZ) < 1250)) return;
    let sea = 0, wy = {}, alphaW = 0; for (const c of this.list.values()) { if (c.tamed || c.dead) continue; if (c.abyssSea) sea++; if (sx(c).wyvern) { if (c.alpha) alphaW++; if (c.nest != null) wy[c.nest] = (wy[c.nest] || 0) + 1; } }
    if (sea < 22) for (let k = 0; k < 24; k++) { const a = Math.random() * Math.PI * 2, r = (150 + Math.random() * 430) * WS, x = AX + Math.cos(a) * r, z = AZ + Math.sin(a) * r, h = W.terrainH(x, z); if (h > -9 || !this.inSpawnRange(x, z, pls)) continue;
      const q = Math.random(), sp = q < 0.42 ? 'eel' : q < 0.78 ? 'mega' : 'mosa', S = SPECIES[sp]; if (!S || (S.deep && h > -20)) continue; const n = sp === 'eel' ? rndi(4, 8) : sp === 'mega' ? rndi(2, 4) : 1; let lead = null;
      for (let i = 0; i < n; i++) { const c = this.make(sp, x + rnd(-6, 6), z + rnd(-6, 6), { lv: 5 * rndi(20, 30), area: 's', home: { x, z }, y: h * 0.45 }); c.abyssSea = true; c.abyss = true; if (!lead) lead = c; else c.herd = lead.id; this.announce(c); } break; }
    for (const n of W.wyvNests) {
      const nd = this.nearestDist(n.x, n.z, pls); if ((wy[n.id] || 0) < 2 && nd > 60 && nd < this.spnCfg().despawn - 15) { const sp = { f: 'wyv_fire', l: 'wyv_light', p: 'wyv_poison' }[n.el]; const c = this.make(sp, n.x + rnd(-12, 12), n.z + rnd(-12, 12), { lv: 5 * rndi(20, 38), area: 's', home: { x: n.x, z: n.z }, sex: (wy[n.id] || 0) === 0 ? 'F' : undefined }); c.nest = n.id; c.abyss = true; wy[n.id] = (wy[n.id] || 0) + 1; this.announce(c); }
      // 巣：時々、受精卵が産み落とされる（Lvと属性つき）
      let has = null; for (const [id, d] of G.build.drops) if (d.wyn === n.id) has = d; const now = G.game.now();
      if (!has && now > (n.next || 0)) { n.next = now + rnd(10, 15) * 60000; /* v10：盗まれた後は10〜15分で、どこかの巣に新しい卵 */ const sp = { f: 'wyv_fire', l: 'wyv_light', p: 'wyv_poison' }[n.el], egg = Math.random() < 0.7;
        const st = [Inv.newStack('wood', 6)]; if (egg) { const lv = 5 * rndi(10, 38), /* v10：Lv50〜190 */ e = Inv.newStack('wegg_' + n.el, 1); e.x = { sp, lv, w: wildLevelPoints(lv), col: this.rollColors(sp), mut: 0, size: 'l' }; st.push(e); }
        G.build.dropItems(n.x, n.y, n.z, st, 'nest', 'ワイバーンの巣'); const id = [...G.build.drops.keys()].pop(), d = G.build.drops.get(id); if (d) { d.sp = sp; d.wyn = n.id; d.exp = now + 3600000; G.game.netDrop(id, d); } }
    }
    if (alphaW < 1) { const n = W.wyvNests[Math.floor(Math.random() * W.wyvNests.length)]; if (n && this.nearestDist(n.x, n.z, pls) > 90 && this.nearestDist(n.x, n.z, pls) < this.spnCfg().despawn - 10) { const sp = pick(['wyv_fire', 'wyv_light', 'wyv_poison']); const a = this.make(sp, n.x, n.z, { lv: 190, alpha: true, area: 's', home: { x: n.x, z: n.z }, sex: 'F' }); a.abyss = true; this.announce(a); } }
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
    this.despawnTick(); this.playerSpawnTick(); this.abyssTick();
    this.denT = (this.denT || 0) + 1; if (this.denT % 4 === 0) { this.denTick(); this.packTick(); } if (this.denT % 6 === 3) this.nestTick();
    for (const cv of G.world.caves) { let k = 0; for (const c of this.list.values()) if (c.area === 'c' + cv.id && !c.tamed) k++; if (k < 4 + cv.ent.diff * 2 && this.farFromPlayers(cv.start.x, cv.start.z, 200) && this.farFromPlayers(cv.ox + cv.W * 1.5, cv.oz + cv.Hh * 1.5, 260)) this.spawnCave(cv); }
  }
  // ---------- ホスト：更新 ----------
  updateHost(dt) {
    const players = G.game.playerPositions(); const now = G.game.now(); this._pls = players; this.protTick(); // v12.2
    for (const c of [...this.list.values()]) {
      if (c.remoteRide) { if (c.fireT > 0) this.breathTick(c, dt); continue; } // v12.1：ほかの人が乗っているワイバーンのブレス
      let near = false; for (const p of players) { const d = Math.abs(p.x - c.x) + Math.abs(p.z - c.z); if (d < 380) { near = true; break; } }
      if (c.tamed || c.boss) near = true;
      if (!near) { c.sleep = true; continue; } c.sleep = false;
      if (c.carriedBy && this.tickCarried(c)) continue;
      if (c.cmd === 'shoulder' && c.tamed && !c.dead) { const o = players.find(p => p.code === c.owner); if (o && !o.dead) { const ry = o.ry ?? 0, sx2 = Math.cos(ry) * 0.24, sz2 = -Math.sin(ry) * 0.24; c.x = o.x + sx2 - Math.sin(ry) * 0.05; c.z = o.z + sz2 - Math.cos(ry) * 0.05; c.y = o.y + 1.46; c.ry = ry; c.vx = c.vz = 0; c.spdNow = 0; c.state = 'idle'; c.target = null; continue; } c.cmd = 'follow'; } // v8：肩乗せ
      this.tickCreature(c, dt, players, now);
    }
    for (const e of this.eggs.values()) this.tickEgg(e, dt);
    this.spawnT -= dt; if (this.spawnT <= 0) { this.spawnT = 2; this.respawnTick(); } // v12.4：3秒→2秒ごと
    abilTick(dt); // v8：固有能力（水辺の強化・出血・野生の特技）
  }
  tickCreature(c, dt, players, now) {
    const s = sx(c), st = calcStats(c);
    c.atkCd -= dt; c.atkT = Math.max(0, c.atkT - dt); c.hitT = Math.max(0, (c.hitT || 0) - dt);
    if (c.brCd > 0) c.brCd -= dt; if (c.fireT > 0 && !s.boss) this.breathTick(c, dt);
    if (s.atk.breath && !c.dead && !c.ko && c.target && !(c.brCd > 0) && !(c.fireT > 0)) { const tp = this.targetPos(c.target); if (tp) { const d = Math.hypot(tp.x - c.x, tp.z - c.z); if (d < 24 && d > 3) { c.ry = Math.atan2(tp.x - c.x, tp.z - c.z); c.fireT = 1.5; c.brCd = 6 + Math.random() * 3; c.breathK = s.atk.breath; } } } // 離れていてもブレスを吐く
    if (c.dead) { c.deadT = (c.deadT || 0) + dt; if (c.deadT > (c.tamed ? 300 : 180) || (c.carcass != null && c.carcass <= 0)) this.remove(c.id); return; }
    // 気絶値
    if (c.netU) { if (c.ko || c.dead) c.netU = 0; else if (G.t >= c.netU) { c.netU = 0; c.netImmU = G.t + 30; G.game.netFx('netbreak', { x: +c.x.toFixed(1), y: +(c.y + 0.5).toFixed(1), z: +c.z.toFixed(1) }); } // v11.9：時間切れでネットが破れる（30秒はネットを警戒）
      else { c.bolaT = Math.max(c.bolaT, 0.25); c.flying = false; c.vx = c.vz = 0; c.atkCd = Math.max(c.atkCd, 0.6); c.state = 'idle'; } } // 気絶するとネットは自動で外れる
    if (c.ko) { c.warnT = 0; c.warnOn = false; this.tickKO(c, dt, st); return; }
    if ((c.amb || c.ambE > 0) && !c.tamed && this.ambushTick(c, dt, players, s)) return; // v12.5：天井・地面で待ち伏せ中
    if (c.area !== 's' && !c.flying && G.world.caveLavaY(c.x, c.z) > c.y - 0.4) { this.damage(c, 35 * dt, 0, { lava: true, fx: c.x + Math.sin(c.ry), fz: c.z + Math.cos(c.ry) }); } // 洞窟の溶岩
    if (c.tor > 0) c.tor = Math.max(0, c.tor - st.tor * 0.03 * dt);
    if (c.bolaT > 0) { c.bolaT -= dt; if (!(c.kbU > G.t)) { c.vx = c.vz = 0; } } // v12.1：吹き飛ばされている間は止めない
    if (c.stunU > G.t) { c.vx = c.vz = 0; } // v9：スタミナ切れで無理に攻撃し続けて気絶値が限界に（テイム済み）
    if (c.roarT > 0) c.roarT -= dt; if (c.roarCd > 0) c.roarCd -= dt; if (c.graze > 0) c.graze -= dt;
    if (c.warnCd > 0) c.warnCd -= dt; if (c.warnT > 0) { c.warnT -= dt; if (c.warnT <= 0 || !c.target) this.endWarn(c, st); } else if (c.warnOn) c.warnOn = false; // v12：威嚇の時間
    if (c.chargeU && c.chargeU < G.t) c.chargeU = 0;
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
    if (s.swim) c.y = Math.max(G.world.groundH(c.x, c.z) + 1, Math.min(c.y, G.world.waterY(c.x, c.z) - 1.5));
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
    // v10：赤ちゃんは飼い主がログアウト中なら成長も空腹も止まる（トライブ共有で出ていても勝手に餓死しない）
    const paused = c.baby && c.owner && !G.game.ownerOnline(c.owner); if (paused) { if (c.dirty) this.saveTame(c); return; }
    // 食事
    const drain = st.fd / (c.baby ? 1800 : 7200); c.fd -= drain * dt;
    if (c.fd < st.fd * 0.85) { const f = this.bestFood(c); if (f) { const it = item(f.id); const v = it.kib ? FOODVAL.kib : it.berry ? FOODVAL.berry : FOODVAL[f.id] || 20; c.fd = Math.min(st.fd, c.fd + v * (c.baby ? 3 : 1)); if (this.isFav(c, f.id)) c.hp = Math.min(st.hp, c.hp + st.hp * 0.06); Inv.removeStack(c.inv, f.u, 1); c.dirty = true; } }
    // v10：エサ箱：幼年（成長10%）以上なら、近く（25m）のエサ箱から自分で食べる（ベビーは手渡し＝自分の持ち物のみ）
    if (c.fd < st.fd * 0.85 && (!c.baby || c.baby.mat >= 0.1) && (c.trT = (c.trT || 0) - dt) <= 0) { c.trT = 3; if (!this.bestFood(c)) this.eatFromTrough(c, st); }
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
      if (!b.by) b.by = c.owner; b.impT -= dt; if (b.impT <= 0 && !b.want && b.imp < 1) this.newWant(c);
      if (b.want === 'walk' && c.cmd === 'follow' && c.spdNow > 1) { b.walk += c.spdNow * dt; if (b.walk > 40) this.imprintDone(c); }
      if (b.mat >= 1) { c.imp = b.imp; c.impBy = b.by || c.owner; c.baby = null; G.game.sendTo(c.owner, { t: 'note', m: `🦖 ${c.name} が成体になった！（刷り込み ${Math.round(c.imp * 100)}%）` }); }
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
  eatFromTrough(c, st) {
    for (const [id, t] of G.build.near(c.x, c.z, 25)) { if (t.t !== 'trough' || !t.inv || !t.inv.length || Math.hypot(t.x - c.x, t.z - c.z) > 25) continue;
      let best = null; for (const f of t.inv) if (canEat(c.sp, f.id, ITEMS, c) && (!best || (item(f.id).kib ? 1 : 0) > (item(best.id).kib ? 1 : 0))) best = f; if (!best) continue;
      const it = item(best.id), v = it.kib ? FOODVAL.kib : it.berry ? FOODVAL.berry : FOODVAL[best.id] || (it.fd || 20); let n = 0;
      while (c.fd < st.fd * 0.95 && n < 4 && best.q > 0) { c.fd = Math.min(st.fd, c.fd + v * (c.baby ? 3 : 1)); Inv.removeStack(t.inv, best.u, 1); n++; if (!t.inv.includes(best)) break; }
      if (n) { G.game.netStructUpdate(id, { inv: Inv.serialize(t.inv) }); c.dirty = true; } return true; }
    return false;
  }
  // v10：お世話のおねだり（なでる／散歩／好物）。育ての親（卵を産ませた・拾った人）だけが応えられる
  newWant(c) { const b = c.baby; b.want = pick(['cuddle', 'walk', 'food']); b.walk = 0; b.food = b.want === 'food' ? pick(comfortFoods(c.sp)) : null;
    const m = b.want === 'cuddle' ? 'なでて（近づいてE／✋）' : b.want === 'walk' ? 'お散歩したい（「ついてこい」で一緒に歩く）' : `${item(b.food).n}が食べたい（ホットバーに入れて渡す）`;
    G.game.sendTo(b.by || c.owner, { t: 'note', m: `🍼 ${c.name} が「${m}」と言っている` }); c.dirty = true; }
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
    const [lo, hi] = incubRange(e.sp); const ok = T >= lo && T <= hi; e.temp = Math.round(T);
    // v10：適温の間だけ孵化が進む。少し外れるだけなら止まるだけ、大きく（4℃以上）外れると卵が傷む（ワイバーンの卵は低すぎても止まるだけ）
    if (ok) { e.inc += dt / eggTime(e); e.hp = Math.min(1, e.hp + dt / 900); } else if (hot ? T > hi + 2 : (T < lo - 4 || T > hi + 4)) e.hp -= dt / (hot ? 150 : 200);
    e.dirtyT = (e.dirtyT || 0) + dt; if (e.dirtyT > 3) { e.dirtyT = 0; G.game.netEgg(e); }
    if (e.hp <= 0) { this.eggs.delete(e.id); G.game.netEgg(e, true); G.game.sendTo(e.owner, { t: 'note', m: `💔 卵が温度管理に失敗して割れてしまった…（${lo}〜${hi}℃が必要）` }); G.game.netFx('hatch', { x: e.x, y: e.y, z: e.z }, [0.6, 0.55, 0.45]); return; }
    if (e.inc >= 1) { this.eggs.delete(e.id); G.game.netEgg(e, true); this.hatch(e); }
  }
  hatch(e) {
    const s = SPECIES[e.sp]; const c = this.make(e.sp, e.x, e.z, { tamed: true, owner: e.owner, lv: e.lv, w: e.w, col: e.col, mut: e.mut, name: `赤ちゃん${s.n}`, cmd: 'follow', baby: { mat: 0, imp: 0, impT: 60, want: null, by: e.owner } });
    c.fd = calcStats(c).fd * 0.3; c.y = e.y; G.game.netFx('hatch', { x: e.x, y: e.y, z: e.z }); /* v10：殻が割れて飛び散る */ G.game.tribeLog('birth', `🐣 ${G.game.nameOf(c.owner)}の ${s.n} の赤ちゃんが生まれた！ すぐに持ち物へエサを入れてあげよう（ベビーは手渡しのみ）`); c.dirty = true; this.saveTame(c, true);
  }
  birth(mo) { const d = mo.pf; if (!d) return; mo.pf = null; this.hatch({ ...d, x: mo.x + 1, y: mo.y, z: mo.z + 1 }); }
  // ---------- AI ----------
  // 索敵：生き物ごとの気づく距離。しゃがむ・背後から近づくと気づかれにくい。近さと相手の弱り具合で獲物を選ぶ
  // ===== v12.2：拠点待機保護（ホストが全員の位置を見て判断） =====
  // 守られる：乗られていない・ついて来ていない・自分から野生に手を出していない・45m以内に仲間（プレイヤー）が一人もいない
  tameProtected(o) {
    if (!o || !o.tamed || o.dead) return false; if (o.rider || o.remoteRide || o.carriedBy || o.cmd === 'follow' || o.cmd === 'shoulder' || o.atkOrder) return false; if (o.provU > G.t) return false;
    for (const p of this._pls || G.game.playerPositions()) { if (p.dead) continue; const dx = p.x - o.x, dz = p.z - o.z; if (Math.abs(dx) < 45 && Math.abs(dz) < 45 && dx * dx + dz * dz < 2025) return false; }
    return true;
  }
  canTargetTame(c, o) { return !o.tamed || c.provU > G.t || !this.tameProtected(o); }
  // 野生が通る時は、留守番中の恐竜とベッドを少し迂回して歩く（すり抜けたり、上に乗って引っかかったりしない）
  protTick() {
    if (this._psT && G.t - this._psT < 0.5) return; this._psT = G.t; const sp = this.protSpots = [];
    for (const o of this.list.values()) if (o.tamed && !o.dead && o.area === 's' && this.tameProtected(o)) sp.push({ x: o.x, z: o.z, r: sx(o).r * this.scaleOf(o) + 2, id: o.id });
    for (const s of G.build.st.values()) if (s.t === 'bed' || s.t === 'bag') sp.push({ x: s.x, z: s.z, r: 1.4, id: null });
  }
  avoidSpots(c, tx, tz, scale) {
    const mr = sx(c).r * scale; let ax = 0, az = 0;
    for (const p of this.protSpots) { if (c.target && p.id && c.target.id === p.id) continue; const dx = c.x - p.x, dz = c.z - p.z, R = p.r + mr + 2.5; if (Math.abs(dx) > R + 8 || Math.abs(dz) > R + 8) continue; const d = Math.hypot(dx, dz) || 0.01; if (d > R + 8) continue;
      const w = clamp((R + 8 - d) / 8, 0, 1.5) * (d < R ? 2.2 : 1); ax += dx / d * w; az += dz / d * w;
      if (c.goal) { const gd = Math.hypot(c.goal.x - p.x, c.goal.z - p.z); if (gd < R) { const k = (R + 1) / (gd || 0.01); c.goal = { x: p.x + (c.goal.x - p.x) * k, z: p.z + (c.goal.z - p.z) * k }; } } }
    if (!ax && !az) return null; const vx = tx - c.x, vz = tz - c.z, L = Math.hypot(vx, vz) || 1; return [c.x + vx / L * 6 + ax * 6, c.z + vz / L * 6 + az * 6];
  }
  nearestPlayerTarget(c, range) {
    let best = null, bs = 1e9; const s = sx(c), fx = Math.sin(c.ry || 0), fz = Math.cos(c.ry || 0);
    for (const p of G.game.playerPositions()) {
      if (p.dead || p.downed || p.area !== c.area) continue; const dx = p.x - c.x, dz = p.z - c.z, d = Math.hypot(dx, dz); if (d >= range) continue;
      if (c.restUntil>G.t && c.restFrom===p.code && d>s.r+2) continue;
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
    if (t.k === 'p') { const p = G.game.playerPositions().find(q => q.code === t.id); return p && !p.dead && !(p.downed && p.dnT > 2.5) ? { x: p.x, y: p.y, z: p.z, area:p.area, r: 0.4 } : null; } // v11：ダウンした人には少しで興味をなくす
    const o = this.get(t.id); return o && !o.dead ? { x: o.x, y: o.y, z: o.z, area:o.area, r: sx(o).r * this.scaleOf(o), c: o } : null;
  }
  think(c, players, st) {
    const s = sx(c);
    if (c.tamed) {
      // 攻撃性
      if (c.target) { const tp = this.targetPos(c.target); if (!tp || (tp.c && tp.c.tamed && !c.boss) || Math.hypot(tp.x - c.x, tp.z - c.z) > (c.atkOrder || c.defending ? 160 : 60)) { c.target = null; c.defending = false; }
        else if (c.cmd === 'stay' && c.home && !c.atkOrder && Math.hypot(c.x - c.home.x, c.z - c.home.z) > 40) c.target = null; } // v9：「ここで待て」中の反撃は待機位置から40mまで
      if (!c.target && c.aggr === 'aggressive' && !this.tameProtected(c)) { let best = null, bd = 18; /* v12.2：仲間が近くにいない留守番中は、自分からは野生にけんかを売らない */ for (const o of this.list.values()) { if (o.tamed || o.dead || o.ko || o.area !== c.area) continue; const d = Math.hypot(o.x - c.x, o.z - c.z); if (d < bd && (sx(o).temper === 'aggressive' || o.boss)) { bd = d; best = o; } } if (best) c.target = { k: 'c', id: best.id }; }
      if (!c.target) c.atkOrder = false;
      if (c.aggr === 'passive' && !c.atkOrder) c.target = null;
      if (c.target) { c.state = 'chase'; return; }
      if (c.cmd === 'follow') { const own = players.find(p => p.code === c.follow); if (own && !own.dead) { const d = Math.hypot(own.x - c.x, own.z - c.z), fd = 3 + s.r * this.scaleOf(c) * 2; if (d > fd) { c.goal = { x: own.x, z: own.z }; c.state = d > 15 ? 'run' : 'walk'; if (d > 250 && own.area === c.area) { c.x = own.x + rnd(-3, 3); c.z = own.z + rnd(-3, 3); c.y = G.world.groundH(c.x, c.z) + (s.fly ? 2 : 0); } } else c.state = 'idle'; return; } }
      if (c.cmd === 'wander') { this.wander(c, 25); return; }
      // v9：「ここで待て」：戦いが終わったら元の待機位置へ戻る
      if (c.cmd === 'stay' && c.home && c.area === (c.homeArea || c.area)) { const d = Math.hypot(c.x - c.home.x, c.z - c.home.z); if (d > 2.5 + s.r * this.scaleOf(c)) { c.goal = { x: c.home.x, z: c.home.z }; c.state = d > 12 ? 'run' : 'walk'; return; } }
      c.state = 'idle'; return;
    }
    // 野生
    if (c.fedT > 0) c.fedT -= 0.3; if (c.fledOnce && c.hp > st.hp * 0.5) c.fledOnce = false; if (c.tiredT > 0) c.tiredT -= 0.3;
    // v12：空腹度（肉食）：時間とともにお腹がすき、空腹ほど遠くの獲物を狙う。食べた直後（満腹）は狩りをせず、のんびり歩く
    if (s.diet !== 'herb') { if (c.hunger == null) c.hunger = rnd(0.3, 0.9); if (!(c.fedT > 0)) c.hunger = Math.min(1, c.hunger + 0.3 / 300); }
    if(c.target?.k==='p'&&!(c.rage>0)){
      const rider=players.find(p=>p.code===c.target.id);
      if(rider?.mt&&this.get(rider.mt)){
        c.threat?.delete('p:'+rider.code);
        c.target={k:'c',id:rider.mt};c.lastSight=null;
      }
    }
    if(c.target && this.targetPos(c.target)?.area!==c.area){
      c.target=null;c.search=null;c.calmT=null;c.hadTarget=false;c.warnT=0;c.warnOn=false;
    }
    if(c.fleeT>0){c.fleeT-=.3;c.state='flee';return}
    selectThreat(this,c);
    if(sense(this,c))return;
    const hungerMul = c.fedT > 0 ? 0.3 : s.diet === 'herb' ? 1 : c.hunger < 0.35 ? 0.65 : c.hunger > 0.8 ? 1.15 : 1;
    const night = G.game.night || 0, noct = NOCT.has(c.sp), nightMul = noct ? (night > 0.6 ? 1.6 : 0.6) : night > 0.75 ? 0.85 : 1;
    if (c.target) {
      const tp = this.targetPos(c.target); const leash = c.rage > 0 ? 1e9 : c.area === 's' ? (c.vr || c.abyss ? 260 : 90) : 35; if (c.rage > 0) c.rage -= 0.3;
      // 追跡をあきらめる：遠くまで逃げ切られた・深い水や崖の上で届かない状態が数秒続く
      let wyChase = false; if (tp && c.rage > 0 && s.wyvern && c.target.k === 'p') { wyChase = true; // v10：卵を盗まれたワイバーンの追跡：引き離す（300m）・岩陰に隠れる・拠点（建物20m以内）に逃げ込むと、やがてあきらめる
        const d = Math.hypot(tp.x - c.x, tp.z - c.z), far = d > 300, base = this.nearBase(tp.x, tp.z, 20), hid = d > 25 && this.losBlocked(c.x, c.y + 3, c.z, tp.x, (tp.y || 0) + 1.2, tp.z);
        c.lostT = far ? (c.lostT || 0) + 0.3 : hid ? (c.lostT || 0) + 0.2 : base ? (c.lostT || 0) + 0.15 : Math.max(0, (c.lostT || 0) - 0.6); // 4秒・6秒・8秒で振り切れる
        if (c.lostT > 4) { c.rage = 0; c.calmT = null; c.lostT = 5; if (!this.shookT || G.t - this.shookT > 5) { this.shookT = G.t; G.game.sendTo(c.target.id, { t: 'note', m: `🐉 ${s.n}を振り切った！（${far ? '引き離した' : hid ? '岩陰に隠れた' : '拠点に逃げ込んだ'}）` }); } } }
      if (tp && !wyChase) { const d = Math.hypot(tp.x - c.x, tp.z - c.z), far = d > Math.max(40, (16 + s.r * 5) * 2.2), wet = !s.swim && !s.amph && !s.fly && G.world.terrainH(tp.x, tp.z) < -2.5, high = !s.fly && (tp.y || 0) - c.y > 6 + s.h * 0.5;
        c.lostT = (far || wet || high) && !(c.rage > 0) ? (c.lostT || 0) + (c.vr || c.abyss ? 0.12 : 0.3) : 0; }
      // v12.2：拠点待機保護：仲間が誰も近く（45m）にいない留守番中の恐竜は狙わない（先に手を出された時は別）
      if (c.target.k === 'c') { const o = this.get(c.target.id); if (o && o.tamed && !this.canTargetTame(c, o)) { c.target = null; c.hadTarget = false; c.warnT = 0; c.warnOn = false; c.state = 'wander'; c.goal = null; } }
      if (!c.target) { /* 留守番の恐竜から離れる */ } else
      // v12：20〜30秒追っても一度も攻撃が届かなければ、あきらめて縄張りへ戻る（しばらくは近くでないと狙わない）
      if (tp && !s.boss && !(c.rage > 0) && c.lostT <= 4) { c.huntT = (c.huntT || 0) + 0.3; if (c.huntT > (c.giveAt || 25) && G.t - (c.hitAt ?? -99) > 12) { const who = c.target; c.target = null; c.hadTarget = false; c.huntT = 0; c.threat=null; c.tiredT = 30; c.chaseT = 0; c.lostT = 0; c.state = 'return'; c.goal = { ...c.home };
        if (who.k === 'p' && Math.hypot(tp.x - c.x, tp.z - c.z) < 90) G.game.sendTo(who.id, { t: 'note', m: `😮‍💨 ${s.n}は追うのをあきらめた` }); else if (who.k === 'c') { const o = this.get(who.id); if (o && o.tamed && o.rider && Math.hypot(tp.x - c.x, tp.z - c.z) < 90) G.game.sendTo(o.rider, { t: 'note', m: `😮‍💨 ${s.n}は追うのをあきらめた` }); } } }
      if (!c.target) { /* あきらめた */ }
      else if (!tp || c.lostT > 4 || Math.hypot(c.x - c.home.x, c.z - c.home.z) > leash || (s.swim && c.target.k === 'p' && !(players.find(p => p.code === c.target.id) || {}).inWater)) { c.target = null; c.threat=null;c.lostT = 0; c.chaseT = 0; c.state = 'return'; c.goal = { ...c.home }; }
    }
    if (s.temper === 'skittish' && !c.target) { for (const p of players) { if (p.area !== c.area || p.dead) continue; if (Math.hypot(p.x - c.x, p.z - c.z) < 11 && !p.crouch && visible(c,p)) { c.fleeFrom = { x: p.x, z: p.z }; c.fleeT = 5; c.state = 'flee'; return; } } }
    // 食事：仕留めた獲物や見つけた死体のところへ行って食べ、体力を回復。食べ終わると満腹でしばらくおとなしい
    if (c.eatAt && !c.target) {
      const d = Math.hypot(c.eatAt.x - c.x, c.eatAt.z - c.z), scv = SCAV.has(c.sp);
      // v12：腐肉食は、大きな肉食が食べている間はまわりで待つ（飛ぶものは上空を旋回）
      if (scv && !c.eating) { const big = this.bigEaterAt(c); if (big) { const a = (hid(c.id) % 628) / 100 + G.t * (s.fly ? 0.25 : 0.03), R = 7 + sx(big).r * this.scaleOf(big) * 2 + (s.fly ? 6 : 0);
        c.goal = { x: c.eatAt.x + Math.sin(a) * R, z: c.eatAt.z + Math.cos(a) * R }; c.state = Math.hypot(c.goal.x - c.x, c.goal.z - c.z) > 3 ? 'walk' : 'idle'; if (c.state === 'idle') c.goal = null; if ((c.eatGo = (c.eatGo || 0) + 0.3) > 75) c.eatAt = null; return; } }
      if (d > 2.2 + s.r * this.scaleOf(c)) { c.goal = { x: c.eatAt.x, z: c.eatAt.z }; c.state = scv ? 'run' : 'walk'; if ((c.eatGo = (c.eatGo || 0) + 0.3) > (scv ? 60 : 40)) c.eatAt = null; return; }
      // 食事：頭を下げて引きちぎる（体力が回復）。食べ終わると満腹でしばらく狩りをしない
      c.state = 'idle'; c.goal = null; c.graze = 0.6; c.eating = true; c.eatT -= 0.3; c.hp = Math.min(st.hp, c.hp + st.hp * (c.eatHeal || 0.025));
      if (c.eatT <= 0) { c.eatAt = null; c.eating = false; c.eatGo = 0; c.fedT = 180; c.hunger = 0; c.eatHeal = 0; } return;
    }
    if(!c.target&&!s.boss){
      const scale=hungerMul*(c.tiredT>0?.3:1)*nightMul*(c.vr||c.abyss?1.9:1);
      c.target=acquire(this,c,players,scale);
    }
    if (c.calmT != null) { c.calmT -= 0.3; if (c.calmT <= 0) { c.calmT = null; c.target = null; } }
    if(c.target&&!s.boss&&!(c.rage>0)){
      const p=this.targetPos(c.target);
      if(!p)c.target=null;
      else{c.lastSight={x:p.x,z:p.z,id:c.target.id};recruit(this,c)}
    }
    if (c.target) { if (!c.hadTarget && !c.tamed && !(c.roarT > 0)) this.startWarn(c); c.hadTarget = true; c.state = 'chase'; return; } // v12：見つけたら必ず威嚇してから襲う
    c.hadTarget = false;
    if (c.state === 'return' && Math.hypot(c.x - c.home.x, c.z - c.home.z) > 6) return;
    if(browse(this,c))return;
    if (c.herd) { const L = this.get(c.herd); if (L && !L.dead && !L.tamed && L.area === c.area) { c.home = { x: L.x, z: L.z }; if (L.fleeT > 0 && !(c.fleeT > 0)) { c.fleeT = L.fleeT; c.fleeFrom = L.fleeFrom; } if (L.sleeping && !c.sleeping && Math.random() < 0.3) { c.sleeping = true; c.sleepT = 2; return; }
        // v12.7：群れで移動：リーダーが歩き出すと、それぞれ決まった位置（後ろ・斜め後ろ）について一緒に歩く（整列・結束）
        if ((L.spdNow || 0) > 0.7 && !(c.graze > 0) && !c.eating) { const k = hid(c.id), off = ((k % 7) - 3) * 0.42, dist = 3 + sx(L).r * this.scaleOf(L) * 1.6 + (k % 3) * 1.6 + s.r * this.scaleOf(c);
          const gx = L.x - Math.sin(L.ry + off) * dist + Math.sin(L.ry) * 2, gz = L.z - Math.cos(L.ry + off) * dist + Math.cos(L.ry) * 2, dd = Math.hypot(gx - c.x, gz - c.z);
          if (dd > 1.5 && this.okPos(c, gx, gz)) { c.goal = { x: gx, z: gz }; c.state = dd > 10 || (L.spdNow || 0) > s.spd[0] * 1.3 ? 'run' : 'walk'; return; } } } else c.herd = null; }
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
    if (zone && zone.kind === 'cave') { if (W.caveSolid(zone, x, z)) return false; if (c.tamed) return true; const f = W.caveFlags(x, z, zone); // v12.5：野生は溶岩・裂け目へ入らない。魚は湖の中だけ
      if (s.swim) return W.waterY(x, z, zone) - W.groundH(x, z) > 1.6; if (s.fly) return true; if (f & (CF.LAVA | CF.PIT)) return false; if (f & CF.WATER && !s.amph && W.waterY(x, z, zone) - W.groundH(x, z) > 1.2) return false; return true; }
    if (zone) return true; const h = W.terrainH(x, z);
    if (s.swim) return h < -5; if (s.fly) return true; if (s.amph) return h > -15; return h > -1.5 || c.tamed;
  }
  move(c, dt, st) {
    const s = sx(c), W = G.world; const scale = this.scaleOf(c);
    let tx = null, tz = null, spd = 0, wantY = null;
    if (!footChase(c,s) || c.target.id!==c.trackHit) { c.trackHit=null; c.recoil=0; c.chaseT=0; }
    if (c.state === 'chase' && c.target) {
      const tp = this.targetPos(c.target); if (tp && tp.area===c.area) {
        tx = tp.x; tz = tp.z; spd = s.spd[1] * st.sp * (c.baby ? 0.6 : 1); const d = Math.hypot(tp.x - c.x, tp.z - c.z); const reach = s.atk.r * scale + (tp.r || 0.5);
        const warn = c.warnT > 0, ang = Math.atan2(tp.x - c.x, tp.z - c.z), rel = Math.abs(angDiff(c.ry, ang));
        // v12：群れの狩り：リーダー以外は左右に回り込んで挟み撃ち（最大6秒・近づいたら直接）
        if (!warn && !c.tamed && c.herd && s.diet === 'carn' && d > reach + 3 && d < 35 && (c.flankT = (c.flankT || 0) + dt) < 6) { const L = this.get(c.herd);
          if (L && !L.dead && L.target && L.target.id === c.target.id) { const side = hid(c.id) & 1 ? 1 : -1, aL = Math.atan2(L.x - tp.x, L.z - tp.z), des = aL + side * 1.22, R = clamp(d * 0.7, reach + 2, 9 * s.r * scale + 4);
            const fx2 = tp.x + Math.sin(des) * R, fz2 = tp.z + Math.cos(des) * R; if (Math.hypot(fx2 - c.x, fz2 - c.z) > 2.5) { tx = fx2; tz = fz2; } } }
        if (footChase(c,s) && !warn && outrun(c,s,d,reach,dt,G.t)) {
          G.game.sendTo(c.restFrom,{t:'note',m:s.n+'を振り切った！'});
          return;
        }
        if (s.fly) wantY = warn ? Math.max(tp.y + 6, Math.min(c.y, tp.y + 14)) : tp.y + 1.5; // 威嚇中の飛行生物は上でホバリング
        if (s.swim && tp.y > G.world.waterY(c.x, c.z) - 0.5) wantY = G.world.waterY(c.x, c.z) - 1.5;
        if (d < reach * 0.8) spd = 0;
        if (warn) spd = c.warnS === 1 && d > reach * 1.6 ? s.spd[0] * st.sp * 0.3 : c.warnS === 5 ? s.spd[0] * st.sp * 0.5 : 0; // v12：威嚇中は攻撃しない（低く構えた小型はじりじり近づく）
        else {
          const tailOk = this.canTail(c) && rel > 1.75 && d < reach + s.r * scale * 0.9; // 横・後ろの相手は尾でなぎ払う
          if ((d < reach + 0.5 || tailOk) && c.atkCd <= 0 && Math.abs((tp.y || 0) - c.y) < reach + s.h * scale) this.attack(c, tp, st);
          if (s.atk.spit && d > reach + 2 && d < 22 && c.atkCd <= 0 && Math.random() < 0.5 && visible(c,tp)) this.spit(c, tp, st);
          if (CHARGE.has(c.sp) && !c.tamed && !(footChase(c,s) && c.trackHit===c.target.id) && d > 6 && d < 16 && c.atkCd <= 0 && !(c.chargeCd > G.t) && !(c.leapT > G.t) && rel < 0.4 && Math.random() < dt * 0.9) this.startCharge(c, st, ang, d); // 角・頭突きの突進
        }
        // 構造物に阻まれたら壊す
        if (c.stuckT > 1.5 && !c.tamed) { const sid = G.build.blockingStruct(c, tp); if (sid) G.build.damage(sid, s.me * st.me * 2, s.r * scale, 'wild'); c.stuckT = 0; }
      }
    } else if (c.state === 'flee') { const f = c.fleeFrom || c.home; const dx = c.x - f.x, dz = c.z - f.z, l = Math.hypot(dx, dz) || 1; tx = c.x + dx / l * 10; tz = c.z + dz / l * 10; spd = s.spd[1] * st.sp; if (!this.okPos(c, tx, tz)) { tx = c.x - dz / l * 10; tz = c.z + dx / l * 10; } }
    else if ((c.state === 'wander' || c.state === 'walk' || c.state === 'run' || c.state === 'return') && c.goal) { tx = c.goal.x; tz = c.goal.z; spd = c.state === 'run' || c.state === 'return' ? s.spd[1] * 0.75 * st.sp : s.spd[0] * st.sp * (c.fedT > 0 && !c.tamed ? 0.75 : 1); if (Math.hypot(tx - c.x, tz - c.z) < 1.5) { c.goal = null; if (c.state !== 'return') c.state = 'idle'; else c.state = 'idle'; spd = 0; } }
    // ARK式スタミナ：走る・飛ぶと減り、0で息切れ（歩きのみ／飛行生物は着地して休む）
    if (!c.rider) {
      const run = spd > s.spd[0] * st.sp * 1.25, air = s.fly && c.flying;
      if (run) c.st -= st.st / (s.boss ? 400 : 30) * dt; if (air) c.st -= st.st / (c.tamed ? 120 : 75) * dt;
      if (!run && !air) c.st = Math.min(st.st, c.st + st.st / 18 * dt);
      if (c.st <= 0) { c.st = 0; if (!c.exh) { c.exh = true; if (air && c.tamed) G.game.broadcastNote(`😮‍💨 ${c.name || s.n} が疲れて地上に降りた`, c.x, c.z); } }
      if (c.exh && c.st >= st.st * (s.fly ? 0.7 : 0.35)) c.exh = false;
      if (c.exh) { spd = Math.min(spd, s.spd[0] * st.sp); if (s.fly) { c.flying = false; wantY = null; } }
    }
    if (!c.tamed && tx != null && this.protSpots && this.protSpots.length && c.area === 's') { const av = this.avoidSpots(c, tx, tz, scale); if (av) { tx = av[0]; tz = av[1]; } } // v12.2：留守番の恐竜・ベッドを迂回
    if (tx != null && !c.rider && !c.flying && !s.swim && !(c.leapT > G.t)) { const st2 = this.steer(c, s, scale, tx, tz, spd, dt); tx = st2[0]; tz = st2[1]; spd = st2[2]; } // v12.7：先読み追跡・到着で減速・障害物よけ
    spd *= spdMul(c); if (c.leapT > G.t) { spd = c.leapSpd; tx = null; } // 水辺のスピノ・飛びかかり・突進
    if (footChase(c,s) && !(c.leapT>G.t)) spd=chaseSpeed(c,spd,dt);
    if (c.bolaT > 0 || c.roarT > 0.3 || c.sleeping || c.stunU > G.t) spd = 0;
    if (c.tamed && c.invW) spd *= weightMul(c.invW, st.wt); // v9：重いほど遅く、上限を超えると動けない
    if (c.swimming && !s.swim && !s.fly) spd = Math.min(spd, speeds(c.sp).swim * st.sp);
    // 旋回と移動
    if (tx != null && spd > 0) { const want = Math.atan2(tx - c.x, tz - c.z); c.ry += angDiff(c.ry, want) * Math.min(1, dt * 4 / Math.sqrt(scale * s.r)); }
    else if (tx != null && c.state === 'chase' && !(c.leapT > G.t)) { const want = Math.atan2(tx - c.x, tz - c.z); c.ry += angDiff(c.ry, want) * Math.min(1, dt * 5 / Math.sqrt(Math.max(1, scale * s.r))); } // v12：大きいほどゆっくり足踏みで向きを変える
    if (c.eating && c.eatAt && spd < 0.5) c.ry += angDiff(c.ry, Math.atan2(c.eatAt.x - c.x, c.eatAt.z - c.z)) * Math.min(1, dt * 2.5); // 獲物の方を向いて食べる
    const fx = Math.sin(c.ry), fz = Math.cos(c.ry);
    const heavy = Math.sqrt(Math.max(1, s.h * scale / 2.5)); // 大きいほど加速・減速がゆっくり
    c.vx += (fx * spd - c.vx) * Math.min(1, dt * 3 / heavy); c.vz += (fz * spd - c.vz) * Math.min(1, dt * 3 / heavy);
    const ox = c.x, oz = c.z; let nx = c.x + c.vx * dt, nz = c.z + c.vz * dt;
    if (!this.okPos(c, nx, nz) && !c.tamed) { nx = c.x; nz = c.z; c.vx *= -0.5; c.vz *= -0.5; c.goal = null; c.state = 'idle'; }
    if(s.swim||canStep(W,c,nx,nz)){c.x=nx;c.z=nz}else{c.vx=c.vz=0;c.goal=null}
    const pos = { x: c.x, y: c.y, z: c.z }; W.collide(pos, s.r * scale * 0.6, s.r * scale); G.build.collide(pos, s.r * scale * 0.6, c.y + 0.3, c.y + s.h * scale, c.tamed);
    if (s.r * scale > 1.1 && (c.spdNow || 0) > 1 && c.area === 's' && !c.flying && W.shakeNode) for (const n of W.nodesNear(c.x, c.z, s.r * scale * 0.9 + 1.5)) { // v12.7：大きな恐竜が木を押し分ける・ぶつかると木が揺れる
      if (NODE[n.t].kind !== 'tree' || n.shkT > G.t) continue; const nr = NODE[n.t].r * n.s; if (Math.hypot(n.x - c.x, n.z - c.z) > s.r * scale * 0.75 + nr + 0.4) continue; n.shkT = G.t + 1.5; W.shakeNode(n, n.x - c.x + c.vx * 0.3, n.z - c.z + c.vz * 0.3, Math.min(0.14, 0.03 + s.r * scale * 0.025 + (c.spdNow || 0) * 0.006)); }
    this.separate(c, pos, s.r * scale * 0.7); c.x = pos.x; c.z = pos.z;
    const moved = Math.hypot(c.x - ox, c.z - oz); c.spdNow = moved / Math.max(dt, 1e-3);
    c.stuckT = spd > 1 && moved < spd * dt * 0.25 ? (c.stuckT || 0) + dt : 0;
    // 高さ
    const gnd = Math.max(W.groundH(c.x, c.z), G.build.groundAt(c.x, c.z, c.y + 1));
    if (s.fly && c.bolaT > 0) { c.flying = false; c.vy = (c.vy || 0) - 18 * dt; c.y = Math.max(gnd, c.y + c.vy * dt); if (c.y <= gnd) c.vy = 0; } // ボーラで墜落
    else if (s.fly && !c.exh && (c.flying || !c.tamed)) { if (!c.tamed) c.flying = !(c.eating && c.y < gnd + 0.5);
      if (!c.tamed && c.eatAt && !c.target && wantY == null) { const de = Math.hypot(c.eatAt.x - c.x, c.eatAt.z - c.z); if (c.eating || (de < 18 && !this.bigEaterAt(c))) wantY = gnd + Math.max(0, de - 3) * 0.8; else if (de < 30) wantY = gnd + 9; } // v12：死体に舞い降りる（大きな肉食が食べている間は上空で待つ）
      const zone = W.zoneAt(c.x, c.z); const cruise = zone ? gnd + 3 : gnd + 22 + Math.sin(c.x * 0.01 + c.z * 0.01) * 6;
      const ty = wantY != null ? wantY : c.state === 'idle' && c.tamed ? gnd : cruise; c.y += (ty - c.y) * Math.min(1, dt * 1.2); if (c.y < gnd) c.y = gnd;
      if (zone && zone.kind === 'cave') c.y = Math.min(c.y, W.caveCeilAt(c.x, c.z, zone) - 1.2);
    } else if (s.fly && c.exh && c.y > gnd + 0.3) { c.y = Math.max(gnd, c.y - 6 * dt); c.vy = 0; } // 疲れた飛行生物は滑空して着地
    else if (s.swim) { const cz = c.area !== 's', wy = W.waterY(c.x, c.z), fl = W.groundH(c.x, c.z) + (cz ? 0.5 : 1); const ty = wantY != null ? wantY : wy - (cz ? 1.6 : 3) - Math.sin(c.x * 0.05) * (cz ? 0.6 : 1.5); c.y += (clamp(ty, fl, wy - (cz ? 0.6 : 1.2)) - c.y) * Math.min(1, dt * 2); c.swimming = true; }
    else {
      c.vy -= 22 * dt; c.y += c.vy * dt; const wyL = W.waterY(c.x, c.z), depth = wyL - W.groundH(c.x, c.z);
      if (depth > s.h * scale * 0.7) { c.y = Math.max(c.y, wyL - s.h * scale * 0.6); c.vy = Math.max(0, c.vy); c.swimming = true; } else c.swimming = false;
      if (c.y <= gnd) { c.y = gnd; c.vy = 0; }
    }
  }
  // ===== v12.7：自然な動き（Yuka の操舵行動の考え方） =====
  // 先読み追跡：逃げる相手の速さと向きから、少し先の位置へ回り込む／到着：目的地の手前で減速する／障害物よけ：前方の「触角」に入った木・岩・建物を、近いほど強く左右へよける
  steer(c, s, scale, tx, tz, spd, dt) {
    const W = G.world, out = this._st || (this._st = [0, 0, 0]);
    if (c.state === 'chase' && c.target) { const tp = this.targetPos(c.target); if (tp) { const pv = c.tpv || (c.tpv = { x: tp.x, z: tp.z, vx: 0, vz: 0 });
      const ivx = (tp.x - pv.x) / Math.max(dt, 1e-3), ivz = (tp.z - pv.z) / Math.max(dt, 1e-3); if (Math.abs(ivx) < 40 && Math.abs(ivz) < 40) { pv.vx += (ivx - pv.vx) * Math.min(1, dt * 3); pv.vz += (ivz - pv.vz) * Math.min(1, dt * 3); } pv.x = tp.x; pv.z = tp.z;
      const d = Math.hypot(tp.x - c.x, tp.z - c.z), reach = s.atk.r * scale + (tp.r || 0.5); if (d > reach * 2.2 && Math.abs(tx - tp.x) < 0.01 && Math.abs(tz - tp.z) < 0.01) { const T = clamp(d / Math.max(spd, 1.5), 0, 1.5); tx = tp.x + pv.vx * T; tz = tp.z + pv.vz * T; } } }
    else if (c.goal && c.state !== 'flee') { const dg = Math.hypot(tx - c.x, tz - c.z); spd *= clamp(dg / (1.2 + s.r * scale * 1.4), 0.35, 1); }
    const R0 = s.r * scale; if (spd > 0.3 && c.area === 's') {
      const dx = tx - c.x, dz = tz - c.z, dl = Math.hypot(dx, dz) || 1, hx = dx / dl, hz = dz / dl, look = Math.min(dl, 2 + spd * 0.75 + R0), myR = R0 * 0.6; let steer = 0;
      if(land(c)&&look>1&&Math.abs(W.terrainH(c.x+hx*look,c.z+hz*look)-c.y)>look*.95){
        const side=q=>Math.abs(W.terrainH(c.x+hz*look*q,c.z-hx*look*q)-c.y);
        steer=side(1)<side(-1)?1.3:-1.3;
      }
      if (R0 <= 2.2) for (const n of W.nodesNear(c.x + hx * look * 0.5, c.z + hz * look * 0.5, look * 0.5 + 3)) { const nr = NODE[n.t].r * n.s; if (nr <= 0) continue;
        const ox = n.x - c.x, oz = n.z - c.z, al = ox * hx + oz * hz; if (al < -0.2 || al > look) continue; const lat = ox * hz - oz * hx, clr = nr + myR + 0.35; if (Math.abs(lat) >= clr) continue;
        steer += (lat > 0 ? -1 : 1) * (1 - Math.max(0, al) / look) * (1.2 - Math.abs(lat) / clr); }
      if ((!c.tamed || c.state !== 'chase') && G.build.st && G.build.st.size) for (const [, st] of G.build.near(c.x + hx * look * 0.5, c.z + hz * look * 0.5, look * 0.5 + 2)) { if (st.y > c.y + s.h * scale || st.y + 3 < c.y) continue; // 建物（土台・壁など）も避ける
        const ox = st.x - c.x, oz = st.z - c.z, al = ox * hx + oz * hz; if (al < 0 || al > look) continue; const lat = ox * hz - oz * hx, clr = 1.6 + myR; if (Math.abs(lat) >= clr) continue; steer += (lat > 0 ? -1 : 1) * (1 - al / look) * 0.8; }
      if (steer) { const a = Math.atan2(dx, dz) + clamp(steer, -1.3, 1.3) * 1.05; const L = Math.max(dl, look); tx = c.x + Math.sin(a) * L; tz = c.z + Math.cos(a) * L; }
    }
    out[0] = tx; out[1] = tz; out[2] = spd; return out;
  }
  separate(c, pos, r) {
    for (const o of this.list.values()) { if (o === c || o.dead || o.area !== c.area) continue; const dx = pos.x - o.x, dz = pos.z - o.z; if (Math.abs(dx) > 12 || Math.abs(dz) > 12) continue; const orr = sx(o).r * this.scaleOf(o) * 0.7, d = Math.hypot(dx, dz), m = r + orr; if (d < m && d > 1e-3) { const push = (m - d) * (orr / (r + orr)); pos.x += dx / d * push; pos.z += dz / d * push; } }
  }
  pushOut(p, r) { // プレイヤーを生物から押し出す
    for (const o of this.list.values()) { if (o.dead || o.rider === G.code) continue; const dx = p.x - o.x, dz = p.z - o.z; if (Math.abs(dx) > 15 || Math.abs(dz) > 15) continue; const sc = this.scaleOf(o), orr = sx(o).r * sc * 0.7; if (p.y > o.y + sx(o).h * sc || p.y + 1.8 < o.y) continue; const d = Math.hypot(dx, dz), m = r + orr; if (d < m && d > 1e-3) { p.x = o.x + dx / d * m; p.z = o.z + dz / d * m; } }
  }
  attack(c, tp, st) {
    if (c.netU > G.t || !visible(c,tp)) return;
    const s = sx(c); c.atkCd = s.atk.cd * (c.alpha ? 0.8 : 1); c.atkT = 0.45; c.atkFlag = true;
    const group=c.packLead?1.3:c.packBuff?(c.sp==='allo'?1.25:1.15):1;
    const base=c.tamed||s.boss?s.me:(WILD_DAMAGE[c.sp]??s.me);
    let dmg=base*st.me*group*dmgMul(c); if (c.baby) dmg *= 0.3; // 群れのボーナス・固有能力
    const t = c.target; if (!t) return;
    // v12：攻撃の種類：噛みつき／尾のなぎ払い（横・後ろの相手）／突進・頭突き
    { const rel = angDiff(c.ry, Math.atan2(tp.x - c.x, tp.z - c.z)); c.atkSide = rel >= 0 ? 1 : -1;
      c.atkK = c.chargeU > G.t ? 2 : this.canTail(c) && !s.atk.aoe && (Math.abs(rel) > 1.75 || (TAILW.has(c.sp) && Math.abs(rel) > 0.9 && Math.random() < 0.5)) ? 1 : 0;
      if (c.atkK === 2) { c.chargeU = 0; c.leapT = 0; dmg *= 1.35; c.atkCd *= 1.3; c.atkT = 0.5; } else if (c.atkK === 1) { dmg *= 0.85; c.atkT = 0.55; } }
    c.hitAt = G.t; impact(c,s);
    { const sz = s.r * this.scaleOf(c); if ((sz > 1.4 || c.atkK === 1) && G.audio && G.audio.play3d) G.audio.play3d('swoosh', c.x, c.y + sz * 0.5, c.z, Math.min(1.4, sz * 0.25 + (c.atkK === 1 ? 0.4 : 0)), c.atkK === 1 ? 0.8 : 1); }
    if (c.vr) dmg *= 1.45;
    if (s.atk.breath && (c.brCd || 0) <= 0 && Math.hypot(tp.x - c.x, tp.z - c.z) < 26) { c.fireT = 1.5; c.brCd = 6 + Math.random() * 3; c.breathK = s.atk.breath; }
    if (s.atk.aoe || s.boss) {
      if(!c.tamed&&tp.c&&!tp.c.tamed&&!s.boss)this.dealTo(c,t,dmg,0);
      this.aoe(c, tp.x, tp.z, (s.atk.aoe || 4) * this.scaleOf(c) * 0.5 + 2, dmg); return; }
    this.dealTo(c, t, dmg, (s.atk.tor || 0) + (s.atk.shock || 0), s.atk.shock ? 'shock' : s.atk.acid ? 'acid' : c.vr ? 'poison' : onBite(c, t));
  }
  aoe(c, x, z, r, dmg, fx = null, tor = 0) {
    if (!c.tamed) for (const p of G.game.playerPositions()) if (!p.dead && !p.mt && p.area === c.area && Math.hypot(p.x - x, p.z - z) < r + 0.5 && visible(c,p)) this.dealTo(c, { k: 'p', id: p.code }, dmg, tor, fx); // v12.1：味方のブレスで仲間は焼けない
    for (const o of this.list.values()) if (o !== c && !o.dead && o.area === c.area && (c.tamed ? !o.tamed : (o.tamed || o.rider) && this.canTargetTame(c, o)) && Math.hypot(o.x - x, o.z - z) < r + sx(o).r * this.scaleOf(o) && visible(c,o)) this.damage(o, dmg, 0, { cr: c.id });
  }
  dealTo(c, t, dmg, tor, fx = null) {
    const s = sx(c); const nm = this.label(c);
    if (t.k === 'p') {
      const o = { from: [c.x, c.z], boss: !!s.boss, sz: s.r * this.scaleOf(c), km: c.atkK === 2 ? 2.2 : c.atkK === 1 ? 1.7 : 1 }; // v12：尾・突進は大きく吹き飛ばす
      if (t.id === G.code) { G.player.hurt(dmg, tor, nm, false, o); if (fx) G.player.addFx(fx); } else G.game.sendTo(t.id, { t: 'dmg', a: dmg, tor, n: nm, fx, kb: o.from, bs: o.boss ? 1 : 0, sz: +o.sz.toFixed(1), km: o.km }); if (!c.tamed) this.defendOwner(t.id, c); }
    else { const o = this.get(t.id); if (o) { this.damage(o, dmg, tor, { cr: c.id }); this.bloodAt(o, c, dmg); if (!c.tamed && o.tamed) { if (o.rider) this.defendOwner(o.rider, c); this.defendOwner(o.owner, c); } } } // v11.6：乗っている恐竜・自分の恐竜が襲われても仲間が反撃
  }
  // 飼い主が襲われたら、その人の恐竜が攻撃した相手に向かう（「受動」は何もしない）
  // v11.6：ついてきている恐竜は120m以内・それ以外は50m以内から駆けつける。乗っている恐竜や仲間の恐竜が襲われた時も同じ
  defendOwner(code, attacker) {
    if (!code || !attacker || attacker.tamed || attacker.dead) return;
    for (const o of this.list.values()) {
      if (!o.tamed || o.dead || o.ko || o.rider || o.baby || o.aggr === 'passive' || o === attacker || o.area !== attacker.area) continue;
      const fol = o.cmd === 'follow' && o.follow === code; if (o.owner !== code && !fol) continue;
      if (o.target && o.target.k === 'c' && o.target.id === attacker.id) continue;
      const d = Math.hypot(o.x - attacker.x, o.z - attacker.z); if (d > (fol ? 120 : 50)) continue;
      if (o.cmd === 'stay' && o.home && Math.hypot(attacker.x - o.home.x, attacker.z - o.home.z) > 45) continue; // 「ここで待て」は待機位置のまわりだけ
      o.target = { k: 'c', id: attacker.id }; o.defending = true; o.state = 'chase';
    }
  }
  // ===== v12：威嚇（発見→威嚇→攻撃）。ホストで始め、スナップショットで全員に伝わる =====
  startWarn(c) {
    const s = sx(c), sz = s.r * this.scaleOf(c), ws = warnStyle(c, sz); if (ws < 0 || c.warnCd > 0 || !c.target) return;
    const t = c.target, to = t.k === 'c' ? this.get(t.id) : null, pl = t.k === 'p' || !!(to && (to.tamed || to.rider));
    c.warnS = ws; c.warnDur = warnDur(ws, sz); c.warnT = c.warnDur; c.warnT0 = G.t; c.warnOn = true; c.warnP = pl; c.warnCd = 16; c.flankT = 0; c.huntT = 0; c.giveAt = rnd(20, 30); if (ws === 0) c.roarCd = 25; c.spCd = Math.max(c.spCd || 0, G.t + c.warnDur + 3); /* 威嚇の直後に特技（咆哮など）を重ねない */
    this.warnFx(c);
    // 草食はパニック：大きな咆哮のまわりと、狙われた獲物の群れは逃げる（大きな角竜などは群れで立ち向かう）
    const tp = this.targetPos(t);
    for (const o of this.list.values()) { if (o === c || o.tamed || o.dead || o.ko || o.area !== c.area || o.rider) continue; const os = sx(o); if (os.diet !== 'herb' || os.temper === 'aggressive') continue;
      const prey = !!(tp && tp.c && (o === tp.c || (o.sp === tp.c.sp && Math.hypot(o.x - tp.c.x, o.z - tp.c.z) < 25))), dC = Math.hypot(o.x - c.x, o.z - c.z);
      if (!(prey || (ws === 0 && dC < 30 && os.temper !== 'territorial'))) continue;
      if (prey && os.temper === 'territorial' && os.r * this.scaleOf(o) >= sz * 0.7) { if (!o.target) { o.target = { k: 'c', id: c.id }; o.calmT = 14; } continue; }
      o.fleeFrom = { x: c.x, z: c.z }; o.fleeT = Math.max(o.fleeT || 0, rnd(5, 8)); o.graze = 0; o.sleeping = false; }
  }
  endWarn(c, st) {
    c.warnT = 0; c.warnOn = false; const s = sx(c), tp = c.target && this.targetPos(c.target); if (!tp || c.netU > G.t || c.bolaT > 0) return;
    const d = Math.hypot(tp.x - c.x, tp.z - c.z), ang = Math.atan2(tp.x - c.x, tp.z - c.z);
    if (c.warnS === 1 && !s.fly && !s.swim && d < 13 && d > 2) { c.ry = ang; c.leapT = G.t + 0.4; c.leapSpd = s.spd[1] * st.sp * 1.5; c.vx = Math.sin(ang) * c.leapSpd; c.vz = Math.cos(ang) * c.leapSpd; c.vy = 3.5; c.atkCd = Math.min(c.atkCd, 0); } // 低い構えから一気に飛びかかる
    else if (c.warnS === 3 && CHARGE.has(c.sp) && d > 4 && d < 18) this.startCharge(c, st, ang, d); // 足踏みのあと角を下げて突進
  }
  startCharge(c, st, ang, d = 10) { const s = sx(c); c.ry = ang; c.leapSpd = s.spd[1] * st.sp * 1.3; const T = clamp((d - s.atk.r * this.scaleOf(c) * 0.5) / c.leapSpd + 0.2, 0.5, 1.5); c.leapT = G.t + T; c.chargeU = G.t + T + 0.35; c.chargeCd = G.t + 7; c.vx = Math.sin(ang) * c.leapSpd * 0.6; c.vz = Math.cos(ang) * c.leapSpd * 0.6; } // 相手に届くまで突っ込む
  canTail(c) { if (c._tail == null) { const s = sx(c), sh = (MP[c.sp] || {}).shape; c._tail = TAILW.has(c.sp) || (c.sp !== 'griffin' && (sh === 'biped' || sh === 'quad' || sh === 'dragon') && s.r * this.scaleOf(c) >= 1.2 && !s.fly); } return c._tail; }
  bigEaterAt(c) { const s = sx(c), mine = s.r * this.scaleOf(c); for (const o of this.list.values()) { if (o === c || !o.eating || !o.eatAt || o.tamed || o.dead || SCAV.has(o.sp)) continue; if (Math.hypot(o.eatAt.x - c.eatAt.x, o.eatAt.z - c.eatAt.z) > 5) continue; if (sx(o).r * this.scaleOf(o) > mine * 1.3) return o; } return null; }
  // 自分が狙われている威嚇か（ホストは標的、ゲストは体の向きで判断）
  warnsMe(c) { const p = G.player; if (!p || p.dead) return false; if (G.isHost && c.target) return (c.target.k === 'p' && c.target.id === G.code) || (c.target.k === 'c' && !!p.mount && c.target.id === p.mount); const d = Math.hypot(p.pos.x - c.x, p.pos.z - c.z); return d < 60 && Math.abs(angDiff(c.ry, Math.atan2(p.pos.x - c.x, p.pos.z - c.z))) < (d < 12 ? 0.9 : 0.55); }
  // 威嚇の音と演出（各自の画面で）：種ごとの威嚇音（優先バス・3D）・環境音を下げる・近くの大型の咆哮は画面の揺れ・砂ぼこり・ぶれ
  warnFx(c) {
    if (!G.player || !G.audio) return; const s = sx(c), sc = this.scaleOf(c), sz = s.r * sc, pp = G.player.pos, d = Math.hypot(c.x - pp.x, c.z - pp.z); if (d > 200) return;
    const k = c.warnS, dur = c.warnDur || 1.5, hy = c.y + s.h * sc * 0.75, pitch = clamp(1.7 / Math.sqrt(sz + 0.3), 0.45, 2.4), delay = k === 0 ? dur * 0.18 : k === 3 ? 0 : 0.08;
    setTimeout(() => { if (c.dead || c.ko) return; G.audio.warnSnd && G.audio.warnSnd(WARN_N[k], c.x, hy, c.z, sz, pitch); }, delay * 1000);
    if (d < 120 && (c.warnP || d < 40)) G.audio.duck && G.audio.duck(dur + 0.5, d < 50 ? 0.25 : 0.55);
    if (k === 0 && sz >= 1.25 && d < 45) setTimeout(() => { if (c.dead || c.ko) return; const q = 1 - d / 45;
      if (d < 20) { const k2 = 1 - d / 20; G.game.shake = Math.max(G.game.shake || 0, 0.25 + k2 * 0.45); G.ui && G.ui.roarBlur && G.ui.roarBlur(0.45 + k2 * 0.55); try { navigator.vibrate && navigator.vibrate([110, 40, 170]); } catch { } }
      else G.game.shake = Math.max(G.game.shake || 0, 0.1 * q);
      this.dustRing(c, sz, 0.6 + q * 0.6); }, (delay + 0.12) * 1000);
  }
  dustRing(c, sz, k = 1) { const gy = G.world.groundH(c.x, c.z); if (c.y > gy + 1) return; const n = Math.round(Math.min(22, 8 + sz * 5) * k), r0 = sz * 0.8;
    for (let i = 0; i < n; i++) { const a = i / n * TAU + rnd(-0.15, 0.15), v = rnd(2.5, 4.5) * (0.6 + sz * 0.2); G.fx.p(c.x + Math.sin(a) * r0, gy + 0.25, c.z + Math.cos(a) * r0, Math.sin(a) * v, rnd(0.3, 1.1), Math.cos(a) * v, rnd(1.0, 1.8), [0.56, 0.5, 0.42], 0.32, rnd(0.6, 1.1) * (0.5 + sz * 0.3), false, 0.45); } }
  linkPack(c,tgt){groupAlert(this,c,tgt)}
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
    if (SPECIES[e.sp] && SPECIES[e.sp].wyvern) { // v10：取った場所から200m以内の野生ワイバーンが一斉に咆哮して猛追。300m以上引き離す・岩陰に隠れる・拠点に逃げ込むと振り切れる
      let n = 0; for (const o of this.list.values()) { if (!sx(o).wyvern || o.tamed || o.dead || o.ko || Math.hypot(o.x - e.x, o.z - e.z) > 200) continue; o.target = { k: 'p', id: code }; o.rage = 160; o.calmT = 160; o.fledOnce = false; o.lostT = 0; o.roarT = 1.4; o.roarCd = 20; o.roarFlag = true; this.roarSnd(o); n++; }
      const W = G.world, now = G.game.now(); if (W.wyvNests) { let near = null, bd = 40; for (const q of W.wyvNests) { const d = Math.hypot(q.x - e.x, q.z - e.z); if (d < bd) { bd = d; near = q; } } if (near) { near.next = now + rnd(25, 35) * 60000; const others = W.wyvNests.filter(q => q !== near && ![...G.build.drops.values()].some(d => d.wyn === q.id)); if (others.length) { const q = pick(others); q.next = Math.min(q.next || 0, now + rnd(10, 15) * 60000); } } }
      G.game.sendTo(code, { t: 'note', m: n ? `⚠️ ワイバーンの卵を奪った！ まわりのワイバーン${n}頭が激怒して追ってくる！ 300m以上引き離すか、岩陰・拠点に隠れて振り切れ` : '🥚 ワイバーンの卵を手に入れた（80〜90℃でないと孵らない）' }); return; }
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
    if (c.netU > G.t) return; // v11.9：ネットに絡まっている間は攻撃できない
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
    if (e.net) { const s = sx(c), say = (m) => { if (e.from) G.game.sendTo(e.from, { t: 'note', m }); }; // v11.9→v11.10：ボス以外のすべてに効く
      if (c.tamed && c.owner === e.from) return;
      if (s.boss) { say(`🕸️ ${s.n} にはネットが効かない（ボス）`); G.game.netFx('netbreak', { x: +c.x.toFixed(1), y: +(c.y + s.h * this.scaleOf(c) * 0.5).toFixed(1), z: +c.z.toFixed(1) }); return; }
      if (c.ko) { say(`🕸️ ${s.n} はもう気絶している`); return; }
      if (c.netImmU > G.t) { say(`🕸️ ${s.n} は縄が切れたばかり：あと${Math.ceil(c.netImmU - G.t)}秒は再捕獲できない`); return; }
      if (c.netU > G.t) { say(`🕸️ ${s.n} はもう拘束中（あと${Math.ceil(c.netU - G.t)}秒）`); return; }
      const T = c.tamed ? 20 : 50; c.netU = G.t + T; c.netT0 = G.t; c.netMax = T; c.vx = c.vz = 0; c.bolaT = Math.max(c.bolaT, 0.3); c.atkCd = Math.max(c.atkCd, 1); c.dirty = true; if (!c.rider) c.flying = false;
      if (c.rider) G.game.sendTo(c.rider, { t: 'netMount', id: c.id, T, from: e.from }); // 乗っている人の画面で動けなく（飛んでいれば墜落）
      say(`🕸️ ${c.tamed ? (c.name || s.n) : s.n}（Lv${c.lv}）をネットで拘束した！ 約${T}秒${s.fly && !c.rider ? '・墜落させた' : ''}${c.tamed ? '' : '（麻酔矢・麻酔弾で気絶させよう）'}`); return; }
    if (e.bola) { const s = sx(c); if ((s.r * this.scaleOf(c) < 1.9 || (s.fly && s.r < 2.5)) && !s.boss && !(c.alpha && s.r > 1.2)) { c.bolaT = s.fly ? 10 : 8; c.target = c.target || (e.from ? { k: 'p', id: e.from } : null); G.game.netFx('bola', { x: c.x, y: c.y, z: c.z }); if (e.from) G.game.sendTo(e.from, { t: 'note', m: `🪀 ${s.n} をボーラで拘束した！${s.fly ? '（墜落）' : ''}` }); } else if (e.from) G.game.sendTo(e.from, { t: 'note', m: `🪀 ${s.n} は大きすぎてボーラが効かない` }); return; }
    this.damage(c, e.dmg || 0, e.tor || 0, { p: e.from, fx: e.fx, fz: e.fz });
  }
  damage(c, dmg, tor, src) {
    if (c.dead) return; const s = sx(c), st = calcStats(c); if (c.amb) c.ambHit = true; // v12.5：待ち伏せ中に撃たれたら飛び出す
    if (src.p && c.tamed && !c.boss) return; // 味方の恐竜は攻撃しない
    if (src.cr) { const a = this.get(src.cr); if (a && a.tamed && c.tamed) return; }
    if (c.packLead) dmg *= 0.8; // 群れのリーダーは打たれ強い
    if (c.tamed && c.rider && c.imp && c.rider === (c.impBy || c.owner)) dmg *= 1 - 0.3 * c.imp; // v10：育ての親が乗っている間は受けるダメージが最大-30%
    { let ax = src.fx, az = src.fz; if (ax == null && src.cr) { const a = this.get(src.cr); if (a) { ax = a.x; az = a.z; } } if (ax == null && src.p) { const pl = G.game.playerPositions().find(p => p.code === src.p); if (pl) { ax = pl.x; az = pl.z; } }
      const k = takenMul(c, ax, az); if (k <= 0) return; dmg *= src.pierce ? Math.max(1, k) : k; } // v12.1：テリジノの重斬撃は守りを貫く // 正面に強い（トリケラ）・勇気の咆哮・バレルロール
    c.hp -= dmg; c.hitT = 0.25; c.dirty = c.tamed; c.sleeping = false; c.graze = 0; c.lastDmgT = G.t; c.eatAt = null; c.eating = false; if (c.warnT > 0.35) c.warnT = 0.35; // 威嚇中に攻撃されたら、すぐに襲いかかる
    if (c.ko && c.tame) { c.tame.eff = Math.max(0.1, c.tame.eff - dmg / st.hp * 0.8); }
    if (tor && !c.alpha && (s.tameable || s.wyvern)) { c.tor += tor; if (!c.ko && c.tor >= st.tor && !c.tamed) { c.ko = true; c.threat=null;c.search=null;c.tor = st.tor; c.tame = s.wyvern ? null : { prog: 0, eff: 1, eatT: 3, by: src.p }; c.target = null; c.state = 'ko'; c.vx = c.vz = 0; c.flying = false; G.game.broadcastNote(`💤 ${s.n}（Lv${c.lv}）が気絶した！ Eでテイム用の食料を入れよう`, c.x, c.z); } c.tor = Math.min(c.tor, st.tor * 1.05); }
    if (src.p) c.lastHitBy = src.p;
    if (!c.tamed && (src.p || (src.cr && (this.get(src.cr) || {}).tamed))) { c.provU = G.t + 30; const a = src.cr && this.get(src.cr); if (a) a.provU = G.t + 30; } // v12.2：先に手を出された野生は、30秒は待機中の恐竜も狙える
    if (!c.ko) {
      if (c.tamed) {
        // テイム済み：受動以外は襲ってきた野生の恐竜に反撃。騎乗中なら飼い主が襲われた扱いで周りの仲間が助けに来る
        const a = src.cr ? this.get(src.cr) : null;
        if (a && !a.tamed && !a.dead) { if (c.rider) this.defendOwner(c.rider, a); else if (!c.baby && c.aggr !== 'passive' && !c.target) c.target = { k: 'c', id: a.id }; }
      } else if (s.temper === 'passive' || s.temper === 'skittish') { if (src.fx != null) c.fleeFrom = { x: src.fx, z: src.fz }; else { const a = this.get(src.cr); c.fleeFrom = a ? { x: a.x, z: a.z } : c.home; } c.fleeT = 6; c.target = null; }
      else if(src.p||src.cr){
        const rider=src.p&&G.game.playerPositions().find(p=>p.code===src.p);
        const id=src.cr||rider?.mt;
        const attacker=id?{k:'c',id}:{k:'p',id:src.p};
        if(c.boss)c.target=attacker;
        else provoke(this,c,attacker,dmg+.23*(tor||0));
      }
      if (!c.tamed && !c.boss) {
        const ax = src.fx ?? (src.cr ? (this.get(src.cr) || c.home).x : (G.game.playerPositions().find(p => p.code === src.p) || c.home).x), az = src.fz ?? (src.cr ? (this.get(src.cr) || c.home).z : (G.game.playerPositions().find(p => p.code === src.p) || c.home).z);
        // 瀕死・気絶寸前は、好戦的な肉食でも背を向けて逃げ出す
        if ((c.hp < st.hp * (c.alpha ? 0.16 : 0.25) || c.tor > st.tor * 0.8) && !(c.fledOnce) && c.hp > 0) { c.fledOnce = true; c.threat=null;c.search=null;c.fleeFrom = { x: ax, z: az }; c.fleeT = rnd(8, 11); c.target = null; c.calmT = null; c.warnT = 0; c.warnOn = false; } // v12：体力25%未満で背を向けて退く
        // 群れの仲間が攻撃されると、近くの同じ種類も一斉に敵対する
        else if (c.target && s.temper !== 'passive' && s.temper !== 'skittish') this.linkPack(c, c.target);
        else if (s.temper === 'passive' || s.temper === 'skittish') for (const o of this.list.values()) { if (o === c || o.tamed || o.dead || o.ko || o.area !== c.area) continue; const os = sx(o), dd = Math.hypot(o.x - c.x, o.z - c.z); if ((o.sp === c.sp && dd < 24) || (src.cr && os.diet === 'herb' && (os.temper === 'passive' || os.temper === 'skittish') && dd < 18)) { o.fleeFrom = { x: ax, z: az }; o.fleeT = Math.max(o.fleeT || 0, 6); o.graze = 0; o.sleeping = false; } } // v12：肉食に襲われると、まわりの草食も一斉に逃げる
      }
    }
    if (c.hp <= 0) this.die(c, src);
  }
  label(c) { const s = sx(c); return c.tamed ? `${G.game.nameOf(c.owner)}の${c.name || s.n}（${s.n} Lv${c.lv}）` : `${c.vr ? '深淵の変異種・' : ''}${c.alpha ? 'アルファ・' : c.elite ? '✨エリート・' : c.packLead ? '群れのリーダー・' : c.vr ? '' : '野生の'}${s.n}（Lv${c.lv}）`; }
  die(c, src, cause) {
    const s = sx(c); if (s.wyvern && c.alpha && !c.tamed) G.build.dropItems(c.x, c.y, c.z, [Inv.newStack('wyv_milk', rndi(10, 16)), Inv.newStack('abyssite', rndi(4, 8)), Inv.newStack('element', rndi(3, 6))], 'item'); // アルファ・ワイバーンは大量のミルクを落とす
    rememberKill(this,c);
    c.dead = true; c.hp = 0; c.ko = false; c.rider = null; c.deadT = 0; c.target = null; c.vx = c.vz = 0; c.flying = false;
    let tot = 0; for (const [, [a, b]] of Object.entries(s.drop || {})) tot += (a + b) / 2; c.carcass = Math.max(4, Math.round(tot * (c.alpha ? 2 : 1) * this.scaleOf(c) / (s.sc || 1) * 1.2));
    const killer = src && src.p ? src.p : src && src.cr ? (this.get(src.cr) || {}).owner || null : null;
    { const kc = src && src.cr ? this.get(src.cr) : null; // 仕留めた肉食恐竜はその場で獲物を食べる
      if (kc && !kc.tamed && !kc.dead && sx(kc).diet !== 'herb') { kc.eatAt = { x: c.x, z: c.z }; kc.eatT = rnd(6, 10); kc.eatHeal = 0.25 * 0.3 / kc.eatT; kc.eatGo = 0; kc.target = null; kc.calmT = null; kc.huntT = 0; } // v12：6〜10秒かけて食べ、体力が25%回復
      if (!c.tamed || c.dead) for (const o of this.list.values()) if (SCAV.has(o.sp) && !o.tamed && !o.dead && !o.target && !o.eatAt && o.area === c.area && o !== c && Math.hypot(o.x - c.x, o.z - c.z) < 160) { o.eatAt = { x: c.x + rnd(-1.5, 1.5), z: c.z + rnd(-1.5, 1.5) }; o.eatT = 12; o.eatHeal = 0.025; o.eatGo = 0; } }
    if (killer) {
      this.awardXp(killer, (s.xp + c.lv * 0.6) * (c.alpha ? 4 : c.elite ? 2.5 : 1));
      G.game.sendTo(killer, { t: 'kill', sp: c.sp, lv: c.lv });
    }
    if (src && src.cr) { const a = this.get(src.cr); if (a && a.tamed) this.tameXp(a, s.xp * 4 + c.lv); }
    // v10：戦利品は死体のインベントリ（金色の光の柱つき。全員が調べて取れる・10分で消える）
    if (!c.tamed && !s.boss && killer) { const loot = this.lootFor(c); if (loot.length) { G.build.dropItems(c.x, c.y, c.z, loot, 'loot', `${c.alpha ? 'アルファ・' : ''}${s.n}`, ''); if (killer) G.game.sendTo(killer, { t: 'note', m: `💰 ${s.n}の死体に戦利品がある（近づいて調べる）` }); } }
    if (c.tamed) {
      const by = src && src.p ? G.game.nameOf(src.p) : src && src.cr ? (this.get(src.cr) ? this.label(this.get(src.cr)) : '何者か') : cause || '不明な原因';
      G.game.tribeLog('cdeath', `☠️ ${G.game.nameOf(c.owner)}の ${c.name}（${s.n} Lv${c.lv}）が ${by} ${cause && !(src && (src.p || src.cr)) ? 'で死亡しました' : 'に殺されました！'}`); G.game.netTameRemove(c.id);
      if (c.inv && c.inv.length) { G.build.dropItems(c.x, c.y, c.z, c.inv.slice(), 'bag', c.name || s.n, c.owner); c.inv = []; } // v9：テイム済み恐竜の持ち物は遺品バッグ（緑の光の柱・30分）になる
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
  applyCarcass(e) { const c = this.get(e.id); if (!c || !c.dead) return; c.carcass = (c.carcass ?? 10) - e.n; if (c.carcass <= 0) { G.game.netFx('bones', { x: c.x, y: c.y, z: c.z }, [+(sx(c).r * this.scaleOf(c)).toFixed(2), +c.ry.toFixed(2)]); this.remove(c.id); } } // v10：採り尽くすと骨だけが残って、やがて消える
  // ===== v10：戦利品テーブル（肉食・大型・アルファ・ワイバーンなど）：トロフィー素材・防具・武器・設計図 =====
  lootFor(c) {
    const s = sx(c), lv = c.lv || 1, out = [], sz = s.r * this.scaleOf(c), big = sz >= 1.5 || !!s.wyvern || c.alpha || !!c.vr, carn = s.diet === 'carn' || s.diet === 'pisc';
    const R = Math.random; if (c.elite && ITEMS.element) out.push(Inv.newStack('element', rndi(1, 3))); /* v11：エリートはエレメントを落とす */ else if ((c.abyss || c.vr) && R() < 0.15) out.push(Inv.newStack('element', 1));
    if (!carn && !big && !c.elite) return out;
    if (s.trib && (c.alpha || R() < s.trib[1] + (big ? 0.1 : 0))) out.push(Inv.newStack(s.trib[0], c.alpha ? 2 : 1));
    if (c.alpha) { if (ALPHAS[c.sp]) out.push(Inv.newStack('st_trophy_' + c.sp, 1)); out.push(Inv.newStack('ingot', rndi(8, 20)), Inv.newStack('crystal', rndi(4, 10)), Inv.newStack('hide', rndi(15, 30))); }
    if (s.wyvern) { out.push(Inv.newStack('hide', rndi(10, 25))); if (ITEMS.abyssite && R() < 0.5) out.push(Inv.newStack('abyssite', rndi(1, 4))); }
    // 防具（レベルが高いほど上の素材）
    if (R() < 0.1 + lv / 700 + (c.alpha ? 0.6 : 0) + (big ? 0.08 : 0)) { const tier = lv < 30 ? ['cloth', 'hide'] : lv < 70 ? ['hide', 'fur', 'chitin'] : lv < 120 ? ['chitin', 'fur', 'flak'] : ['flak', 'chitin']; const id = `${pick(tier)}_${pick(['head', 'chest', 'hands', 'legs', 'feet'])}`; if (ITEMS[id]) out.push(Inv.newStack(id, 1, { d: +rnd(0.35, 0.9).toFixed(2) })); }
    // 武器（使い込まれて耐久が減っている）
    if (R() < 0.07 + lv / 900 + (c.alpha ? 0.35 : 0)) { const W = lv < 30 ? ['spear', 'club', 'bow', 'sling'] : lv < 80 ? ['bow', 'sword', 'xbow', 'pick_m', 'axe_m'] : ['sword', 'xbow', 'pistol', 'rifle']; const id = pick(W); if (ITEMS[id]) out.push(Inv.newStack(id, 1, { d: +rnd(0.3, 0.85).toFixed(2) })); }
    // 設計図：使うと、その道具・防具・鞍の作り方をすぐ覚える
    if (R() < 0.05 + lv / 1500 + (c.alpha ? 0.5 : 0)) { const cap = Math.min(80, Math.floor(lv / 2) + 15), C = ENGRAMS.filter(r => r.lv > 1 && r.lv <= cap && ITEMS[r.out] && ['tool', 'ranged', 'armor', 'saddle'].includes(ITEMS[r.out].cat));
      if (C.length) { const r = pick(C); out.push(Inv.newStack('bp_any', 1, { x: { bp: [r.out], n: `設計図：${item(r.out).n}` } })); } }
    return out;
  }
  // ---------- 騎乗 ----------
  seatPos(c) { const m = this.modelFor(c, true); const sc = this.scaleOf(c); const st = m.meta.seat; const s = Math.sin(c.ry), co = Math.cos(c.ry); const sy = st[1] * sc - 0.95 + (c.anim ? c.anim.bob || 0 : 0); return { x: c.x + s * st[2] * sc, y: c.y + sy, z: c.z + co * st[2] * sc }; }
  // ---------- 飛行恐竜でつかむ（ARK風：プテラノドン・アルゲンタヴィス・ケツァルコアトルスなど） ----------
  clawPos(f) { const sc = this.scaleOf(f); return { x: f.x + Math.sin(f.ry) * 0.2 * sc, y: f.y + 0.05 * sc, z: f.z + Math.cos(f.ry) * 0.2 * sc }; }
  canCarry(f, o) { const lim = CARRY[f.sp]; if (!lim) return false; if (!o) return true; const so = sx(o); return !so.boss && !o.rider && !o.carry && so.r * this.scaleOf(o) <= lim * this.scaleOf(f) && !so.swim; }
  toggleGrab(f) {
    if (!CARRY[f.sp]) return;
    const guest = G.net.room && !G.net.isHost;
    if (f.carry) { // v12.2：高い所（地面から15m以上）で味方を放す時は、もう一度押して確認（放された味方はパラシュートでゆっくり降りる）
      const hg = f.y - G.world.groundH(f.x, f.z); if (f.carry.k === 'p' && hg > 15 && !(f.relAsk && G.t - f.relAsk < 1.8)) { f.relAsk = G.t; G.ui.notify(`⚠️ 高さ${Math.round(hg)}m：もう一度押すと放す（パラシュートでゆっくり降りる）`); return; }
      f.relAsk = 0; G.net.ev({ t: 'grab', id: f.id, rel: true, from: G.code }, (e) => this.applyGrab(e)); if (guest) f.carry = null; return; }
    const cp = this.clawPos(f), reach = 3 + sx(f).r * this.scaleOf(f); let best = null, bd = reach;
    for (const o of this.list.values()) { if (o === f || o.dead || !this.canCarry(f, o)) continue; const so = sx(o), d = Math.hypot(o.x - cp.x, o.z - cp.z, (o.y + so.h * this.scaleOf(o) * 0.5 - cp.y) * 0.6); if (d < bd) { bd = d; best = { tk: 'c', tid: o.id }; } }
    for (const q of G.game.playerPositions()) { if (q.code === G.code || q.dead || q.mt) continue; const d = Math.hypot(q.x - cp.x, q.z - cp.z, (q.y + 0.9 - cp.y) * 0.6); if (d < bd) { bd = d; best = { tk: 'p', tid: q.code }; } }
    if (!best) { G.ui.notify('🦅 つかめる相手が近くにいない（真上まで近づいて）'); return; }
    G.net.ev({ t: 'grab', id: f.id, ...best, from: G.code }, (e) => this.applyGrab(e)); if (guest) f.carry = { k: best.tk, id: best.tid };
  }
  applyGrab(e) {
    const f = this.get(e.id); if (!f) return;
    if (e.rel) { const k = f.carry; if (!k) return; if (e.self && !(k.k === 'p' && k.id === e.from)) return; f.carry = null; const para = f.y - G.world.groundH(f.x, f.z) > 6 ? 1 : 0;
      if (k.k === 'c') { const o = this.get(k.id); if (o) { o.carriedBy = null; o.vy = 0; if (o.tamed) o.home = { x: o.x, z: o.z }; } } else if (!e.self) G.game.sendTo(k.id, { t: 'dropped', para });
      if (e.self) { if (f.rider) G.game.sendTo(f.rider, { t: 'note', m: `🦅 ${G.game.nameOf(e.from)} が自分で降りた` }); } else G.game.sendTo(e.from, { t: 'note', m: '🦅 放した' }); return; }
    if (f.carry) return;
    if (e.tk === 'c') { const o = this.get(e.tid); if (!o || !this.canCarry(f, o)) return; f.carry = { k: 'c', id: o.id }; o.carriedBy = f.id; o.state = 'idle'; o.target = null; o.goal = null; G.game.sendTo(e.from, { t: 'note', m: `🦅 ${o.tamed ? o.name : sx(o).n} をつかんだ（もう一度で放す）` }); }
    else { f.carry = { k: 'p', id: e.tid }; G.game.sendTo(e.tid, { t: 'grabbed', by: f.id, n: f.name || sx(f).n }); G.game.sendTo(e.from, { t: 'note', m: `🦅 ${G.game.nameOf(e.tid)} をつかんだ（もう一度で放す）` }); }
  }
  // つかまれている恐竜を足元に固定（ホスト）
  tickCarried(c) {
    const f = this.get(c.carriedBy); if (!f || f.dead || !f.carry || f.carry.id !== c.id) { c.carriedBy = null; return false; }
    const cp = this.clawPos(f), so = sx(c), h = so.h * this.scaleOf(c); c.x = cp.x; c.z = cp.z; c.y = Math.max(G.world.groundH(c.x, c.z), cp.y - h * 0.95); c.ry = f.ry; c.vx = c.vz = c.vy = 0; c.spdNow = 0; c.flying = false; return true;
  }
  hasSaddle(c) { return !!sx(c).wyvern || c.inv.some(s => s.id === 'saddle_' + c.sp); } // v11：ワイバーンは鞍なしで乗れる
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
  // ===== v12.1：騎乗中の3系統の攻撃（乗っている人の端末で動き・当たる瞬間・手応え、ホストでダメージ） =====
  riderAttack(c, pl) { this.rideAction(c, pl, 'a'); }
  inWaterC(c) { return c.swimming || G.world.groundH(c.x, c.z) < G.world.waterY(c.x, c.z) - 0.4; }
  rideCost(c, pl, frac, slot) {
    const st = calcStats(c), cost = Math.max(3, st.st * frac);
    if (slot === 'a') { // v9：攻撃でもスタミナを使う。0のまま無理に攻撃し続けると、恐竜の気絶値が上がる
      if (pl.mst > 1) { pl.mst = Math.max(0, pl.mst - cost); pl.mrest = Math.max(pl.mrest || 0, 0.8); }
      else { G.net.ev({ t: 'strain', id: c.id, from: G.code }, (e) => this.applyStrain(e)); if (!pl.strN || G.t - pl.strN > 3) { pl.strN = G.t; G.ui.notify(`😵‍💫 スタミナ切れで無理に攻撃している！ ${c.name || sx(c).n} の気絶値が上がっていく`); } }
      return true; }
    if ((pl.mst ?? st.st) < cost) { if (!pl.stN || G.t - pl.stN > 1.5) { pl.stN = G.t; G.ui.notify('😮‍💨 スタミナが足りない'); } return false; }
    pl.mst = Math.max(0, (pl.mst ?? st.st) - cost); pl.mrest = Math.max(pl.mrest || 0, 1); return true;
  }
  rideAction(c, pl, slot) {
    const set = rideSet(c.sp); let key = set[slot === 'a' ? 0 : slot === 'b' ? 1 : 2], mv = MOVES[key]; if (!mv) return;
    const ck = slot === 'b' ? 'myBCd' : 'mySpCd';
    if (slot === 'a') { if (pl.cd > 0) return; }
    else if ((c[ck] || 0) > G.t) { if (!c.cdNoteT || G.t - c.cdNoteT > 1.2) { c.cdNoteT = G.t; G.ui.notify(`「${mv.n}」はあと${Math.ceil(c[ck] - G.t)}秒`); } return; }
    if (mv.grab) { if (this.canCarry(c)) this.toggleGrab(c); c.myBCd = G.t + 0.35; c.myBCd0 = 0.35; return; }
    if (mv.breath) return; // ブレスは長押しで出し続ける（rideBreath）
    if (mv.sp) {
      const S = mv.sp;
      if (S.water && !this.inWaterC(c)) { if (mv.alt) { key = mv.alt; mv = MOVES[key]; } else { G.ui.notify(`「${mv.n}」は水の中でしか使えない`); return; } }
      else if (S.fly && !c.flying) { G.ui.notify(`「${mv.n}」は飛んでいる時だけ使える`); return; }
      else { if (!this.rideCost(c, pl, mv.st || 0.05, slot)) return; c[ck] = G.t + S.cd; c[ck + '0'] = S.cd;
        if (mv.k != null) { c.atkK = mv.k; c.atkT = KDUR[mv.k] || 0.5; c.atkFlag = true; G.net.ev({ t: 'rideAnim', id: c.id, k: mv.k, sd: 1, ry: +c.ry.toFixed(2) }, (e) => this.applyRideAnim(e)); }
        if ((S.k === 'roar' || S.k === 'courage') && mv.shake) G.game.shake = Math.max(G.game.shake || 0, mv.shake);
        riderSpecialS(c, pl, S); return; }
    }
    this.rideMelee(c, pl, slot, mv, key);
  }
  rideMelee(c, pl, slot, mv, key) {
    const s = sx(c), sc = this.scaleOf(c);
    if (slot === 'a') { pl.cd = s.atk.cd * 0.9 * (mv.cdm || 1); pl.cd0 = pl.cd; pl.atkT = 0.3; this.rideCost(c, pl, 0.035, 'a'); }
    else { if (!this.rideCost(c, pl, mv.st || 0.06, slot)) return; const ck = slot === 'b' ? 'myBCd' : 'mySpCd'; c[ck] = G.t + (mv.cd || 4); c[ck + '0'] = mv.cd || 4; }
    const I = G.input.I, rel = clamp(angDiff(c.ry, I.camYaw ?? c.ry), -1.1, 1.1);
    if (!mv.back) c.ry += rel * 0.45; // カメラを向けた方へ首と体を回して攻撃する
    c.atkK = mv.k; c.atkT = KDUR[mv.k] || 0.45; c.atkSide = rel >= 0 ? 1 : -1; c.atkFlag = true;
    if (mv.lunge && (!c.flying || mv.air)) pl.mountDash = { t: 0.16, spd: 5 + s.r * sc * 1.5 }; // 前に踏み込みながら噛みつく
    G.net.ev({ t: 'rideAnim', id: c.id, k: mv.k, sd: c.atkSide, ry: +c.ry.toFixed(2) }, (e) => this.applyRideAnim(e));
    { const sz = s.r * sc; if ((sz > 1.2 || mv.back) && G.audio && G.audio.play3d) G.audio.play3d('swoosh', c.x, c.y + sz * 0.5, c.z, Math.min(1.4, 0.4 + sz * 0.25), mv.back ? 0.8 : 1); }
    mv.hit.forEach((h, i) => setTimeout(() => { if (pl.mount !== c.id || c.dead || pl.dead) return; this.rideStrike(c, pl, mv, key, i); }, h * 1000));
  }
  strikeReach(c, mv) { return sx(c).atk.r * this.scaleOf(c) * (mv.rng || 1) + 1.2; }
  // 当たり判定：正面の扇形（噛みつき・角）／横と後ろ（尾）／前方の円（踏みつけ）
  inStrike(c, mv, ay, o) {
    const s = sx(c), sc = this.scaleOf(c), os = sx(o), osc = this.scaleOf(o), orr = os.r * osc, reach = this.strikeReach(c, mv);
    if (Math.abs((o.y + os.h * osc * 0.5) - (c.y + s.h * sc * 0.5)) > reach + s.h * sc) return false;
    if (mv.aoe) { const fx = c.x + Math.sin(ay) * reach * 0.4, fz = c.z + Math.cos(ay) * reach * 0.4; return Math.hypot(o.x - fx, o.z - fz) < reach * 0.6 * mv.aoe + orr; }
    const dx = o.x - c.x, dz = o.z - c.z, d = Math.hypot(dx, dz); if (d > reach + orr) return false;
    return Math.abs(angDiff(mv.back ? ay + Math.PI : ay, Math.atan2(dx, dz))) < (mv.arc || 0.85) + Math.atan2(orr, Math.max(d, 0.5));
  }
  // 当たる瞬間：手応え（ヒットストップ・打撃音・砂ぼこり・火花・葉っぱ）を先に出し、ダメージはホストへ
  rideStrike(c, pl, mv, key, i) {
    const s = sx(c), sc = this.scaleOf(c), I = G.input.I, ay = c.ry + clamp(angDiff(c.ry, I.camYaw ?? c.ry), -1.1, 1.1), reach = this.strikeReach(c, mv);
    const dir = mv.back ? ay + Math.PI : ay, cx = c.x + Math.sin(dir) * reach * 0.55, cz = c.z + Math.cos(dir) * reach * 0.55;
    let hit = null; for (const o of this.list.values()) { if (o === c || o.dead || o.area !== c.area || o.carriedBy === c.id || (o.tamed && !o.boss)) continue; if (this.inStrike(c, mv, ay, o)) { hit = o; break; } }
    const node = s.gather && i === 0 ? this.rideGather(c, pl, cx, cz, reach, mv) : null, gy = G.world.groundH(cx, cz);
    if (hit || node) {
      G.game.hitStop && G.game.hitStop(mv.dmg >= 1.3 || mv.k === 3 ? 0.05 : 0.035);
      const P = hit ? { x: hit.x + (c.x - hit.x) * 0.25, y: hit.y + sx(hit).h * this.scaleOf(hit) * 0.5, z: hit.z + (c.z - hit.z) * 0.25 } : { x: cx, y: gy + 1, z: cz };
      if (hit && G.audio && G.audio.play3d) G.audio.play3d('hit', P.x, P.y, P.z, 1.2, clamp(1.2 / Math.sqrt(s.r * sc), 0.5, 1.2));
      if (node === 'tree' || node === 'bush') for (let k = 0; k < 14; k++) G.fx.p(P.x + rnd(-1, 1), P.y + rnd(0, 2), P.z + rnd(-1, 1), rnd(-2, 2), rnd(0.5, 3), rnd(-2, 2), rnd(1, 1.8), [rnd(0.25, 0.4), rnd(0.45, 0.62), rnd(0.15, 0.25)], 0.85, rnd(0.12, 0.25), false, 2.5); // 葉っぱ
      if (node === 'rock' || node === 'ore') for (let k = 0; k < 12; k++) G.fx.p(P.x, P.y, P.z, rnd(-5, 5), rnd(1, 5), rnd(-5, 5), rnd(0.2, 0.45), [1, rnd(0.6, 0.85), 0.3], 0.95, rnd(0.06, 0.12), true, 9); // 火花
      if (node) for (let k = 0; k < 8; k++) G.fx.p(P.x + rnd(-0.6, 0.6), P.y - 0.5, P.z + rnd(-0.6, 0.6), rnd(-1.5, 1.5), rnd(0.3, 1.5), rnd(-1.5, 1.5), rnd(0.8, 1.4), [0.55, 0.5, 0.42], 0.35, rnd(0.4, 0.8), false, 0.4);
      G.game.shake = Math.max(G.game.shake || 0, (mv.shake || 0.06) + 0.05);
    }
    if (mv.aoe || mv.k === 3) { for (let k = 0; k < 16; k++) { const a = k / 16 * TAU, v = rnd(2.5, 4.5); G.fx.p(cx + Math.sin(a) * 0.8, gy + 0.2, cz + Math.cos(a) * 0.8, Math.sin(a) * v, rnd(0.3, 1), Math.cos(a) * v, rnd(0.9, 1.5), [0.56, 0.5, 0.42], 0.32, rnd(0.5, 1) * (0.6 + s.r * sc * 0.25), false, 0.45); }
      G.game.shake = Math.max(G.game.shake || 0, mv.shake || 0.2); G.audio && G.audio.play3d && G.audio.play3d('stomp', cx, gy, cz, Math.min(1.2, 0.6 + s.r * sc * 0.15), clamp(1.3 / Math.sqrt(s.r * sc), 0.4, 1.2)); }
    G.net.ev({ t: 'rideAtk', id: c.id, x: +c.x.toFixed(2), y: +c.y.toFixed(2), z: +c.z.toFixed(2), ry: +c.ry.toFixed(3), ay: +ay.toFixed(3), mv: key, i, from: G.code }, (e) => this.applyRideAtk(e));
  }
  // 資源の採取（乗っている人の端末）：mv.gath 倍・得意な資源（rock＝岩・鉱石、stone＝石、plant＝木・茂み）は特に多く
  rideGather(c, pl, hx, hz, reach, mv) {
    const s = sx(c); if (!s.gather) return null; const gm = mv.gath || 1, gk = mv.gk; let kind = null;
    const nodes = G.world.nodesNear(hx, hz, reach * (s.atk.aoe || mv.gath ? 1.1 : 0.7)); const got = {};
    const mel = calcStats(c).me;
    for (const n of nodes.slice(0, s.atk.aoe || mv.gath ? 6 : 2)) {
      const tree = !!(NODE[n.t] && NODE[n.t].kind === 'tree'), bush = n.t === 'bush' || n.t === 'fiberplant', ore = n.t === 'metal' || n.t === 'obsidian' || n.t === 'crystal' || n.t === 'oil', rock = n.t === 'rock' || n.t === 'pebble';
      const boost = (gk === 'plant' && (tree || bush)) || (gk === 'rock' && (rock || ore)) || (gk === 'stone' && rock) ? gm : Math.min(gm, 1.2), n0 = Object.keys(got).length;
      const add = (id, q) => { if (q > 0) got[id] = (got[id] || 0) + q * boost; };
      const g = s.gather; const lm = mel; // v9：近接攻撃力（％）が高いほど1回で採れる量が多い
      if (tree) { add('wood', (g.wood || 0) * 4 * lm); add('thatch', (g.thatch || 0) * 3 * lm); if (g.fiber) add('fiber', g.fiber * lm); }
      else if (bush) { if (g.berry) { for (let q = 0; q < g.berry * 3; q++) add(pick(['mejo', 'mejo', 'tinto', 'amar', 'azul']), 1); } add('fiber', (g.fiber || g.thatch || 0) * 2 * lm); if (g.rare && Math.random() < 0.35 * g.rare * boost) add('rareflower', 1); }
      else if (rock) { add('stone', (g.stone || 0) * 4 * lm); add('flint', (g.flint || 0) * 3 * lm); if (gk === 'rock' && g.crystal && Math.random() < 0.3) add('crystal', g.crystal); if (gk === 'rock' && g.metal && Math.random() < 0.35) add('metal', g.metal); }
      else if (n.t === 'metal') { add('metal', (g.metal || 0) * 3 * lm); add('stone', (g.stone || 0) * 2); }
      else if (n.t === 'obsidian') add('obsidian', (g.obsidian || 0) * 2); else if (n.t === 'crystal') add('crystal', (g.crystal || 0) * 2); else if (n.t === 'oil') add('oil', (g.stone || 0));
      if (Object.keys(got).length > n0 || (Object.keys(got).length && !kind)) { G.world.damageNode(n, Math.max(1, mel) * (boost > 1.2 ? 1.5 : 1)); kind = kind || (tree ? 'tree' : bush ? 'bush' : ore ? 'ore' : 'rock'); }
    }
    const items = Object.entries(got).map(([id, q]) => ({ id, q: Math.max(1, Math.round(q * G.HARVEST_MULT)) }));
    if (items.length) { G.net.ev({ t: 'dinoGive', id: c.id, items }, (e) => this.applyDinoGive(e)); G.ui.pickupMany(items, c.name); pl.addXp(1); G.audio && G.audio.play(kind === 'rock' || kind === 'ore' ? 'mine' : 'chop'); }
    return kind;
  }
  // ブレス（長押し）：スタミナを使いながら口から炎・雷・毒を放射
  rideBreath(c, pl, dt) {
    const st = calcStats(c); if ((pl.mst ?? st.st) <= 1) { if (!pl.stN || G.t - pl.stN > 1.5) { pl.stN = G.t; G.ui.notify('😮‍💨 スタミナが足りない'); } return; }
    pl.mst = Math.max(0, (pl.mst ?? st.st) - st.st * 0.16 * dt); pl.mrest = Math.max(pl.mrest || 0, 1);
    c.breathU = G.t + 0.3; c.atkK = 8; c.atkT = Math.max(c.atkT || 0, 0.3);
    c.brSend = (c.brSend || 0) - dt; if (c.brSend <= 0) { c.brSend = 0.2; const I = G.input.I, ay = c.ry + clamp(angDiff(c.ry, I.camYaw ?? c.ry), -0.9, 0.9);
      G.net.ev({ t: 'rbreath', id: c.id, ry: +c.ry.toFixed(3), ay: +ay.toFixed(3), from: G.code }, (e) => this.applyRBreath(e)); G.audio && G.audio.play3d && G.audio.play3d('flame', c.x, c.y + 2, c.z, 0.9, 1); }
  }
  applyRBreath(e) { const c = this.get(e.id); if (!c || c.dead) return; const s = sx(c); c.fireT = Math.max(c.fireT || 0, 0.32); c.breathK = s.atk.breath || 'fire'; c.brYaw = e.ay; c.brOn = G.t + 0.35; c.atkK = 8; if (e.from !== G.code) c.ry = e.ry; }
  applyRideAnim(e) { const c = this.get(e.id); if (!c) return; c.atkK = e.k; c.atkT = KDUR[e.k] || 0.45; c.atkSide = e.sd || 1; c.atkFlag = true; if (c.rider !== G.code && e.ry != null) c.ry = e.ry; if (e.k === 7) c.barrelT = G.t + 0.7; }
  // v9：スタミナ0での無理な攻撃 → 気絶値が上がり、限界で10秒気を失う（テイム済みは昏睡しない）
  applyStrain(e) { const c = this.get(e.id); if (!c || c.dead) return; const st = calcStats(c); c.tor = Math.min(st.tor, (c.tor || 0) + st.tor * 0.09);
    if (c.tor >= st.tor * 0.97) { c.tor = st.tor * 0.55; c.stunU = G.t + 10; G.game.sendTo(e.from, { t: 'stun', id: c.id, s: 10 }); } c.dirty = c.tamed; }
  applyDinoGive(e) { const c = this.get(e.id); if (!c) return; for (const it of e.items) Inv.addItem(c.inv, it.id, it.q); c.dirty = true; }
  applyRideAtk(e) {
    const c = this.get(e.id); if (!c) return; if (e.from !== G.code) { c.x = e.x; c.y = e.y; c.z = e.z; c.ry = e.ry; }
    const s = sx(c), st = calcStats(c), sc = this.scaleOf(c), mv = MOVES[e.mv] || MOVES.bite, ay = e.ay ?? c.ry, first = !e.i; if (e.mv == null) { c.atkT = 0.45; c.atkFlag = true; } // 古い版との互換
    const multi = !!(mv.aoe || mv.back || (mv.arc || 0) >= 1.2 || s.atk.aoe), meatM = mv.meat || 1;
    const ib = c.imp && c.rider && c.rider === (c.impBy || c.owner) ? c.imp : 0, dmg = s.me * st.me * (1 + ib * 0.3) * dmgMul(c) * (mv.dmg || 1); let hp = null; // v10：育ての親が乗っている時だけ、刷り込み率に応じて最大+30%
    let hitN = 0;
    for (const o of this.list.values()) {
      if (o === c || o.area !== c.area || (o.tamed && !o.boss) || o.carriedBy === c.id) continue;
      if (!this.inStrike(c, mv, ay, o)) continue;
      if (o.dead) { if (!first) continue; // 死体から採取（強力バイトは多く剥ぎ取る）
        const g = s.gather || {}; if (g.meat || g.hide) { const items = []; const os = sx(o); if (os.drop.meat) items.push({ id: 'rawmeat', q: Math.round((g.meat || 0.5) * 6) }); if (os.drop.hide) items.push({ id: 'hide', q: Math.round((g.hide || 0.5) * 6) }); if (os.drop.prime && g.prime) items.push({ id: 'prime', q: Math.round(g.prime * 2) }); if (os.drop.pelt) items.push({ id: 'pelt', q: Math.round((g.pelt || 0.5) * 4) }); if (os.drop.chitin) items.push({ id: 'chitin', q: 4 }); if (os.drop.keratin) items.push({ id: 'keratin', q: 3 }); for (const it of items) if (it.q > 0) Inv.addItem(c.inv, it.id, Math.max(1, Math.round(it.q * meatM))); c.dirty = true; o.carcass -= 2; if (o.carcass <= 0) this.remove(o.id); if (e.from) G.game.sendTo(e.from, { t: 'note', m: `${c.name} が死体から採取した` }); }
        continue;
      }
      this.damage(o, dmg, 0, { cr: c.id, pierce: !!mv.pierce }); this.bloodAt(o, c, dmg); hitN++; hp = hp || o;
      const so = sx(o), osz = so.r * this.scaleOf(o), msz = s.r * sc; // v12.1：吹き飛ばし・動けなくする・出血
      if (mv.kb && !so.boss && !o.dead) { o.kbU = G.t + 0.4; const dx = o.x - c.x, dz = o.z - c.z, l = Math.hypot(dx, dz) || 1, k = mv.kb * clamp(msz / Math.max(0.3, osz), 0.3, 1.6); o.vx = (o.vx || 0) + dx / l * k; o.vz = (o.vz || 0) + dz / l * k; if (!so.fly && !so.swim) o.vy = Math.max(o.vy || 0, k * 0.25); }
      if (mv.stun && !so.boss && !o.dead && osz <= msz * 1.3) o.bolaT = Math.max(o.bolaT || 0, mv.stun);
      if (mv.bleed && !so.boss && !o.dead) { o.bleedT = 8; o.bleedBy = { cr: c.id }; }
      if (!multi) break;
    }
    { const r = this.strikeReach(c, mv) * 0.6, dir = mv.back ? ay + Math.PI : ay; G.game.netFx('ratk', hp ? { x: hp.x, y: hp.y + sx(hp).h * this.scaleOf(hp) * 0.5, z: hp.z } : { x: c.x + Math.sin(dir) * r, y: c.y + 1, z: c.z + Math.cos(dir) * r }, [hitN, mv.k ?? 0]); }
  }
  // ---------- テイム・飼育のコマンド ----------
  feed(c, stacks) { // プレイヤー → 生物インベントリ
    for (const st of stacks) Inv.removeStack(G.player.inv, st.u, st.q);
    G.net.ev({ t: 'feed', id: c.id, items: Inv.serialize(stacks), from: G.code }, (e) => this.applyFeed(e));
  }
  applyFeed(e) { const c = this.get(e.id); if (!c) return; // v9：持てるのは重量の上限の2倍まで（入りきらない分は返す）
    const cap = c.tamed ? calcStats(c).wt * 2 : Infinity; let w = crWeight(c); const back = [];
    for (const s of Inv.deserialize(e.items)) { const iw = item(s.id).w || 0; if (iw > 0 && w + iw * s.q > cap) { const fit = Math.max(0, Math.floor((cap - w) / iw)); if (fit > 0) { Inv.addStack(c.inv, { ...s, q: fit }); w += iw * fit; } if (s.q - fit > 0) back.push({ ...s, q: s.q - fit }); continue; } Inv.addStack(c.inv, s); w += iw * s.q; }
    if (back.length) G.game.giveTo(e.from, Inv.serialize(back), `🏋️ ${c.name || sx(c).n} はこれ以上持てません（重量の上限の2倍まで）`); if (c.ko && c.tame) { c.tame.by = c.tame.by || e.from; c.lastFeeder = e.from; } c.dirty = c.tamed; }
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
      case 'lvl': if ((c.pend || 0) > 0 && canLevel(c.sp, e.val)) { c.pend--; c.t[e.val] = (c.t[e.val] || 0) + 1; c.lv++; const st = calcStats(c); if (e.val === 'hp') c.hp += st.hp * 0.05; } break;
      case 'cuddle': if (c.baby && c.baby.want === 'cuddle' && (!c.baby.by || c.baby.by === e.from)) this.imprintDone(c); break;
      case 'kibble': if (c.baby && c.baby.want === 'kibble') this.imprintDone(c); break;
      case 'impFood': if (c.baby && (c.baby.want === 'food' || c.baby.want === 'kibble') && (!c.baby.by || c.baby.by === e.from)) { const st = calcStats(c); c.fd = Math.min(st.fd, c.fd + 40); this.imprintDone(c); } break; // v10：好物を手渡し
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
    if (!(c.fireT > 0)) return; const s = sx(c); c.fireT -= dt; c.atkFlag = true; const yaw = c.brOn > G.t && c.brYaw != null ? c.brYaw : c.ry, fx = Math.sin(yaw), fz = Math.cos(yaw), sc = this.scaleOf(c), k = c.breathK || 'fire', boss = !!s.boss;
    const dmg = boss ? s.atk.fire * 0.5 : (s.atk.bd || 12) * (c.alpha ? 1.6 : 1), len = boss ? 30 : 22;
    for (let d = 3; d < len; d += 4.5) { const x = c.x + fx * d * 1.2, z = c.z + fz * d * 1.2; if (Math.random() < dt * 4) this.aoe(c, x, z, boss ? 4 : 3 + d * 0.1, k === 'poison' ? dmg * 0.6 : k === 'light' ? dmg * 0.8 : dmg, k === 'poison' ? 'poison' : k === 'light' ? 'shock' : k === 'fire' && !boss ? 'burn' : null, k === 'light' ? 18 : 0); }
    G.game.netFx(k === 'light' ? 'zap' : k === 'poison' ? 'gas' : 'fire', { x: c.x + fx * (boss ? 6 * sc / 4 : 3 * sc), y: c.y + (boss ? 5 : 2.6 * sc), z: c.z + fz * (boss ? 6 * sc / 4 : 3 * sc) }, [fx, -0.2, fz]);
  }
  // ---------- 永続化（ホスト） ----------
  tameData(c) {
    return { sp: c.sp, lv: c.lv, sex: c.sex, col: c.col, w: c.w, t: c.t, tl: c.tl, xp: Math.round(c.xp), owner: c.owner, name: c.name, cmd: c.cmd, aggr: c.aggr, inv: Inv.serialize(c.inv),
      x: +c.x.toFixed(1), y: +c.y.toFixed(1), z: +c.z.toFixed(1), ry: +c.ry.toFixed(2), hp: Math.round(c.hp), st: Math.round(c.st), fd: Math.round(c.fd), mate: c.mate, mateCd: Math.round(c.mateCd || 0), mateP: +(c.mateP || 0).toFixed(2), baby: c.baby, imp: c.imp, area: c.area, follow: c.follow, home: c.home, pend: c.pend || 0, shared: c.shared || false, layEggs: c.layEggs, gest: Math.round(c.gest || 0), pf: c.pf || null, mut: c.mut || 0, rider: c.rider || null, sad: this.hasSaddle(c), impBy: c.impBy || null, elite: c.elite || undefined };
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
      Object.assign(c, { lv: d.lv, sex: d.sex, col: d.col, w: d.w, t: d.t || {}, tl: d.tl, xp: d.xp, owner: d.owner, name: d.name, cmd: d.cmd, aggr: d.aggr, mate: d.mate, baby: d.baby, imp: d.imp, pend: d.pend, layEggs: d.layEggs, mut: d.mut, fd: d.fd, hp: d.hp, mateP: d.mateP, mateCd: d.mateCd, gest: d.gest, impBy: d.impBy });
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
      { const wOn = !!(fl & 2048); if (wOn && !c.warnOn) { c.warnS = (fl >> 12) & 7; c.warnP = !!(fl & 65536); c.warnDur = warnDur(c.warnS, sx(c).r * this.scaleOf(c)); c.warnT0 = G.t; c.warnOn = true; this.warnFx(c); } else if (!wOn) c.warnOn = false; // v12：威嚇が始まった瞬間に各自の画面で音と演出
        c.amb = fl & 16777216 ? 'ceil' : fl & 33554432 ? 'bury' : null; c.eating = !!(fl & 32768); c.chargeU = fl & 262144 ? G.t + 0.35 : 0; if (fl & 4) { c.atkK = (fl >> 20) & 15 || (fl & 262144 ? 2 : 0); c.atkSide = fl & 524288 ? 1 : -1; c.atkT = KDUR[c.atkK] || 0.45; if (c.atkK === 8) c.breathU = G.t + 0.35; if (c.atkK === 7) c.barrelT = G.t + 0.7; } }
      c.hpPct = +a[7] / 100; c.lastSeen = t; c.lv = a[8] ? +a[8] : c.lv; c.torPct = a[9] ? +a[9] / 100 : 0; { const nl = a[10] ? +a[10] : 0, im = a[11] ? +a[11] : 0; if (nl && !(c.netU > G.t)) { c.netT0 = G.t; c.netMax = nl > 25 ? 50 : 20; } c.netU = nl ? G.t + nl : 0; c.netImmU = im ? G.t + im : 0; } // v11.9：ネットの残り時間・再捕獲できない残り時間
    }
    for (const c of this.list.values()) if (!seen.has(c.id) && c.rider !== G.code && t - (c.lastSeen || 0) > 3000 && !c.tamed) this.list.delete(c.id);
  }
  snapshot(players) {
    const out = [];
    for (const c of this.list.values()) {
      let near = false; for (const p of players) if (Math.abs(p.x - c.x) + Math.abs(p.z - c.z) < 330) { near = true; break; }
      if (!near) continue; const st = calcStats(c);
      const fl = (c.ko ? 1 : 0) | (c.dead ? 2 : 0) | (c.atkFlag ? 4 : 0) | (c.flying ? 8 : 0) | (c.swimming ? 16 : 0) | (c.rider ? 32 : 0) | (c.bolaT > 0 ? 64 : 0) | (c.sleeping ? 128 : 0) | (c.graze > 0 ? 256 : 0) | (c.roarFlag ? 512 : 0) | (c.packLead ? 1024 : 0) | (c.warnOn ? 2048 | ((c.warnS & 7) << 12) | (c.warnP ? 65536 : 0) : 0) | (c.eating ? 32768 : 0) | (c.chargeU > G.t ? 262144 : 0) | (c.atkFlag && c.atkK ? ((c.atkK & 15) << 20) | (c.atkSide > 0 ? 524288 : 0) : 0) | (c.amb === 'ceil' || c.amb === 'roost' ? 16777216 : 0) | (c.amb === 'bury' ? 33554432 : 0); c.atkFlag = false; c.roarFlag = false; // v12：威嚇（種類・プレイヤーを狙うか）・食事・突進・尾の攻撃
      out.push(`${c.id},${c.x.toFixed(1)},${c.y.toFixed(1)},${c.z.toFixed(1)},${Math.round(c.ry * 100)},${Math.round(Math.min(c.spdNow, 99) * 10)},${fl},${Math.round(clamp(c.hp / st.hp, 0, 1) * 100)},${c.lv}${c.tor > 0 || c.netU > G.t || c.netImmU > G.t ? ',' + Math.round(clamp(c.tor / st.tor, 0, 1) * 100) + ',' + (c.netU > G.t ? Math.ceil(c.netU - G.t) : 0) + ',' + (c.netImmU > G.t ? Math.ceil(c.netImmU - G.t) : 0) : ''}`);
    }
    return out.join(';');
  }
  interpolate(dt) {
    for (const c of this.list.values()) {
      if (!c.net || c.rider === G.code) continue; const k = Math.min(1, dt * 8);
      c.x += (c.net.x - c.x) * k; c.y += (c.net.y - c.y) * k; c.z += (c.net.z - c.z) * k; c.ry += angDiff(c.ry, c.net.ry) * k;
      c.atkT = Math.max(0, c.atkT - dt); if (c.roarT > 0) c.roarT -= dt; if (c.warnOn && G.t - (c.warnT0 || 0) > (c.warnDur || 2) + 0.8) c.warnOn = false;
    }
  }
  // ---------- 描画 ----------
  // v7.1：モデル作りは重い（スマホで数百ms）。遠くの恐竜は1フレームに作り過ぎないよう間隔をあけ、できるまでは同じ種の別の色のモデルで代用する
  modelFor(c, force = false) {
    const sad = c.tamed && (c.inv ? this.hasSaddle(c) : false) || c.sadFlag;
    const key = c.sp + '|' + c.col.join(',') + '|' + (sad ? 1 : 0);
    let m = this.models.get(key);
    if (!m && !force) {
      const cam = G.R && G.R.cam, must = c.rider || c.ko, near = cam && (c.x - cam[0]) ** 2 + (c.z - cam[2]) ** 2 < 45 * 45, now = performance.now(), touch = G.input && G.input.touch;
      // v10.1：近くでも1度に何体も作らない（新しく湧いた群れが近くに来ると、続けて作って画面が固まっていた）。できるまでは同じ種の別の色のモデルで代用
      if (!must && now - (this.buildAt || 0) < (near ? (touch ? 140 : 45) : (touch ? 260 : 90))) { // 作るのは少し後回し
        const sub = this.spModel && this.spModel.get(c.sp + '|' + (sad ? 1 : 0)) || this.spModel && this.spModel.get(c.sp + '|' + (sad ? 0 : 1)); if (sub && this.models.has(sub.key)) { sub.used = G.t; return sub; }
        return null; }
    }
    if (!m) { this.buildAt = performance.now();
      { const t0 = performance.now(); m = creatureModel(G.R, c.sp, c.col, sad, G.detail && G.detail.cr); G.perf && G.perf.tag('恐竜のモデル作成：' + sx(c).n, performance.now() - t0); }
      m.key = key; this.models.set(key, m); (this.spModel || (this.spModel = new Map())).set(c.sp + '|' + (sad ? 1 : 0), m);
    }
    m.used = G.t; return m;
  }
  // 長く使っていないモデルは GPU から消す（ずっと遊んでいるとメモリがあふれて固まる・落ちるのを防ぐ）
  trimModels() {
    const touch = G.input && G.input.touch; if (this.models.size < (touch ? 32 : 48)) return; const inUse = new Set(); for (const c of this.list.values()) if (c.rigKey) inUse.add(c.rigKey);
    for (const [k, m] of this.models) if (!inUse.has(m) && G.t - (m.used || 0) > (touch ? 150 : 300)) { /* v10.1：湧いて消えてを繰り返しても、すぐに作り直さないよう長めに残す */ try { G.R.disposeMesh(m.mesh); } catch { } this.models.delete(k); if (this.spModel) for (const [sk, sm] of this.spModel) if (sm === m) this.spModel.delete(sk); }
  }
  // 毎フレーム1回：アニメーションと行列を計算（影パス・本描画で共用）
  prepare(cam, dt) {
    const T = G.t; const list = this.drawList = []; this.trimT = (this.trimT || 0) - dt; if (this.trimT <= 0) { this.trimT = 15; this.trimModels(); }
    for (const c of this.list.values()) {
      const sc = this.scaleOf(c);
      const dd = (c.x - cam[0]) ** 2 + (c.z - cam[2]) ** 2; const maxD = Math.max(G.game.viewDist * 1.2 + 60 * sc, G.player?.scope ? (G.player.scope>4?500:300) : 0); if (dd > maxD * maxD) continue;
      const m = this.modelFor(c); if (!m) continue;
      if (!c.rig || c.rigKey !== m) { if (c.rig && c.rigKey && c.rigSp === c.sp && c.rigKey.bones.length === m.bones.length) c.rigKey = m; // 代用モデル→本物：骨は同じなのでアニメはそのまま
        else { c.rig = new Rig(m.bones); c.rigKey = m; c.rigSp = c.sp; c.anim = { ph: Math.random() * 6, bob: 0, graze: 0, sleep: 0, st: [] }; c.mat = new Float32Array(16); } }
      this.animate(c, m, dt, T);
      // 地面の傾きに体を合わせる
      const A = c.anim; let pt = 0, dy = 0, srl = 0;
      if (!c.flying && !c.swimming && !c.amb && (c.area === 's' || c.area[0] === 'c') && m.shape !== 'fish' && m.shape !== 'marine' && !(c.y > G.world.groundH(c.x, c.z) + 0.6)) {
        const s0 = sx(c), L = Math.max(0.4, (m.p.bl || s0.r) * sc * (m.shape === 'quad' || m.shape === 'mammal' || m.shape === 'dragon' ? 0.85 : 0.5)), fx = Math.sin(c.ry), fz = Math.cos(c.ry);
        const hf = G.world.groundH(c.x + fx * L, c.z + fz * L), hb = G.world.groundH(c.x - fx * L, c.z - fz * L), ikOn = dd < 3600 && !!(m.meta.map || {}).legs;
        pt = clamp(Math.atan2(hf - hb, 2 * L), -0.45, 0.45) * (M_BIPED.has(m.shape) ? 0.45 : 0.9); dy = -Math.abs(hf - hb) * (ikOn ? 0.06 : 0.18);
        // v12：横向きの斜面では体を傾ける（左右の地面の高さ）
        if (dd < 6400 && !M_BIPED.has(m.shape) && m.shape !== 'spider' && m.shape !== 'scorpion') { const W2 = Math.max(0.3, (m.p.bw || s0.r * 0.5) * sc * 0.9), rx = Math.cos(c.ry), rz = -Math.sin(c.ry); const hr = G.world.groundH(c.x + rx * W2, c.z + rz * W2), hl = G.world.groundH(c.x - rx * W2, c.z - rz * W2); srl = clamp(Math.atan2(hr - hl, 2 * W2), -0.35, 0.35) * 0.6; }
      }
      A.pitch = (A.pitch || 0) + (pt - (A.pitch || 0)) * Math.min(1, dt * 5); A.dy = (A.dy || 0) + (dy - (A.dy || 0)) * Math.min(1, dt * 5); A.sroll = (A.sroll || 0) + (srl - (A.sroll || 0)) * Math.min(1, dt * 5);
      // v8：特技の動き（バレルロール・回転攻撃・転がる）
      const T2 = G.t, br = c.barrelT > T2 ? (1 - (c.barrelT - T2) / 0.7) * TAU : 0, sp2 = c.spinT > T2 ? (1 - (c.spinT - T2) / 0.8) * TAU : 0, rl = c.rolling && (c.spdNow || 0) > 0.5;
      const nj = c.netU > G.t && !c.dead && !c.ko ? 1 : 0; // v11.9：網の中でもがく
      A.hangK = (A.hangK || 0) + (((c.amb === 'ceil' || c.amb === 'roost') && !c.dead ? 1 : 0) - (A.hangK || 0)) * Math.min(1, dt * (c.amb ? 20 : 7)); // v12.5：天井に逆さにぶら下がる（落ちる時に体をひねって起き上がる）
      m4Compose(c.mat, c.x, c.y + (A.y || 0) + A.dy - (rl ? sx(c).h * sc * 0.22 : 0) + nj * Math.abs(Math.sin(T2 * 9)) * 0.06 * sc, c.z, -A.pitch + nj * Math.sin(T2 * 7.3) * 0.08, c.ry + sp2 + (A.swy || 0) + nj * Math.sin(T2 * 11) * 0.16, (A.hangK || 0) * Math.PI + (A.roll || 0) + (A.sroll || 0) + (A.droll || 0) + br + (rl ? Math.sin(T2 * 16) * 0.14 : 0) + nj * Math.sin(T2 * 13.7) * 0.12, sc); c.rig.compute(); c.dist2 = dd;
      const gm = G.glb && G.glb.get(c.sp); c.glbOn = false; if (gm) this.glbPrepare(c, gm, dt, dd); // v12.7：読み込んだモデル（.glb）
      else if (dd < 2500 && !c.dead) this.tailCollide(c, m, dt); // v12.7：尾の当たり判定
      if (rl && Math.random() < 0.5) G.fx.p(c.x + rnd(-1, 1), c.y + 0.2, c.z + rnd(-1, 1), rnd(-1, 1), rnd(0.5, 1.5), rnd(-1, 1), 0.8, [0.55, 0.5, 0.42], 0.6, 0.25);
      list.push(c);
    }
  }
  render(R, cam, dt, shadow = false) {
    if (!this.drawList) this.prepare(cam, dt);
    const radar = !shadow && radarActive(); // v8：パラサウロロフスの索敵
    for (const c of this.drawList) {
      if (!this.list.has(c.id)) continue;
      if (!shadow && G.player.scope && (G.player.mount===c.id || G.player.ride2===c.id)) continue;
      const s = sx(c), sc = this.scaleOf(c), m = c.rigKey;
      if (shadow && c.dist2 > 150 * 150) continue;
      if (!R.visible(c.x, c.y + s.h * sc * 0.5, c.z, s.h * sc + s.r * sc * 2)) continue;
      const tint = shadow ? null : c.hitT > 0 ? [1.6, 0.7, 0.7] : c.alpha ? [1.15, 0.85, 0.85] : null;
      if (!shadow && c.netU > G.t && !c.dead && !c.ko) { const nm = this.netMesh || (this.netMesh = G.R.mesh(withDetail(1, () => buildMisc('netMesh')))), M2 = this.netM || (this.netM = new Float32Array(16)); // v11.9：体に合わせた3Dの網（残り8秒で点滅して緩む）
        const left = c.netU - G.t, k = clamp((G.t - (c.netT0 || 0)) / 0.3, 0, 1), sp = (0.35 + 0.65 * k * (2 - k)) * (left < 8 ? 1 + (8 - left) / 8 * 0.14 : 1), rr = (s.r * sc * 1.15 + 0.3) * sp, hh = (s.h * sc * 1.0 + 0.25) * sp, ln = (s.fly ? s.r * sc * 1.5 : s.r * sc * 1.55 + 0.3) * sp;
        if (!(left < 8 && Math.floor(G.t * (left < 3 ? 9 : 5)) % 2)) { m4Compose(M2, c.x, c.y - 0.05, c.z, 0, c.ry + Math.sin(G.t * 13) * 0.04, 0, rr, hh, ln); R.draw(nm, M2); } }
      else if (!shadow && c.bolaT > 0 && !c.dead) { if (!this.bolaMesh) { const g = new Geo(); const pts = Array.from({ length: 17 }, (_, i) => { const a = i / 16 * Math.PI * 2; return [Math.cos(a), Math.sin(a * 3) * 0.08, Math.sin(a)]; }); g.tube(pts, 0.06, 0x8a6a3a, null, 0, 6, null, false); for (const a of [0, 2.1, 4.2]) g.ellipsoid(0.12, 0.12, 0.12, 0x7a7872, { x: Math.cos(a) * 1.05, z: Math.sin(a) * 1.05 }, 0, 6, 4); this.bolaMesh = G.R.mesh(g); }
        const bm = this.bolaM || (this.bolaM = new Float32Array(16)); const rr = s.r * sc * 0.55; m4Compose(bm, c.x, G.world.groundH(c.x, c.z) + Math.min(0.8, s.h * sc * 0.18), c.z, 0, c.ry + G.t * 0.2, 0, rr, 1, rr); R.draw(this.bolaMesh, bm); }
      if (!shadow && c.alpha && !c.dead && c.dist2 < 110 * 110 && Math.random() < 0.6) { const r0 = s.r * sc; G.fx.p(c.x + rnd(-r0, r0), c.y + rnd(0.2, s.h * sc), c.z + rnd(-r0, r0), rnd(-0.3, 0.3), rnd(0.6, 1.6), rnd(-0.3, 0.3), rnd(0.8, 1.5), [1, 0.18, 0.06], 0.85, rnd(0.25, 0.5) * Math.max(1, sc * 0.6), true, -0.2); }
      if (!shadow && c.elite && !c.dead && !c.tamed && c.dist2 < 120 * 120 && Math.random() < 0.7) { const r0 = s.r * sc; G.fx.p(c.x + rnd(-r0, r0), c.y + rnd(0.1, s.h * sc * 1.1), c.z + rnd(-r0, r0), rnd(-0.2, 0.2), rnd(0.8, 1.9), rnd(-0.2, 0.2), rnd(0.9, 1.6), Math.random() < 0.5 ? [1, 0.82, 0.3] : [0.75, 0.5, 1], 0.9, rnd(0.18, 0.4) * Math.max(1, sc * 0.6), true, -0.25); }
      const tpe = G.game && G.game.tpE && G.game.tpE.size ? G.game.tpE.get('c:' + c.id) : null; if (tpe && tpe.mode === 'hide') continue; const tpc = tpe ? (tpe.mode === 'out' ? c.y - 0.3 + (tpe.h + 0.6) * clamp((performance.now() - tpe.t0) / 900, 0, 1) : c.y + tpe.h + 0.3 - (tpe.h + 0.6) * clamp((performance.now() - tpe.t0) / 900, 0, 1)) : null; // v11.3：転送の分解・再構成
      if(!shadow && (c.swimming || G.world.waterY(c.x,c.z)>c.y+.03))c.dampUntil=G.t+14;
      const damp=clamp(((c.dampUntil||0)-G.t)/14,0,1);
      this.drawCr(R, c, m, { clipY: tpc, tint, damp, emit: c.elite && !c.tamed ? [0.2 + Math.sin(G.t * 2.4 + c.x) * 0.07, 0.15 + Math.sin(G.t * 2.4 + c.x) * 0.05, 0.05] : c.alpha ? [0.3 + Math.sin(G.t * 3 + c.x) * 0.08, 0.02, 0.0] : c.packLead ? [0.16 + Math.sin(G.t * 2.5 + c.x) * 0.06, 0.01, 0.0] : c.boss ? [0.12, 0.04, 0.04] : null, pat: m.pat, spec: m.spec, skin: m.skin, jig: c.jigV, flut: m.fur ? SPECIES[c.sp].h * this.scaleOf(c) * (0.0025 + Math.min(1, Math.hypot(c.vx || 0, c.vz || 0) / 10) * 0.004) : 0 });
      if (!shadow && !c.glbOn && c.elite && !c.dead && !c.tamed && c.dist2 < 90 * 90) { const k = 0.16 + Math.sin(G.t * 3 + c.z) * 0.06, rm = this.eliM || (this.eliM = new Float32Array(16)); rm.set(c.mat); for (let q = 0; q < 12; q++) if (q % 4 !== 3) rm[q] *= 1.06; R.drawSkinned(m.mesh, rm, c.rig.mats, { alpha: k, add: true, tint: [0, 0, 0], emit: [1.2, 0.95, 0.35] }); } // v11：エリートの金色のオーラ
      if (!shadow && !c.glbOn && G.game && (G.game.cmdTgt === c || G.game.tpMark.has('c:' + c.id))) { const k = 0.22 + Math.sin(G.t * 6) * 0.08, rm = this.tgM || (this.tgM = new Float32Array(16)); rm.set(c.mat); for (let q = 0; q < 12; q++) if (q % 4 !== 3) rm[q] *= 1.05; R.drawSkinned(m.mesh, rm, c.rig.mats, { alpha: k, add: true, tint: [0, 0, 0], emit: [0.3, 0.95, 1.2] }); } // v11：照準を合わせた自分の恐竜を水色に光らせる
      if (radar && !c.glbOn && isThreat(c) && c.dist2 < 70 * 70) { const k = 0.45 + Math.sin(G.t * 5) * 0.15, rm = this.radM || (this.radM = new Float32Array(16)); rm.set(c.mat); const e2 = 1.05; for (let q = 0; q < 12; q++) if (q % 4 !== 3) rm[q] *= e2; R.drawSkinned(m.mesh, rm, c.rig.mats, { alpha: k, add: true, tint: [0, 0, 0], emit: [1.3, 0.08, 0.04] }); }
    }
  }
  roarSnd(c) { const s = sx(c); const sz = s.r * this.scaleOf(c); G.audio && G.audio.play3d && G.audio.play3d('roar', c.x, c.y, c.z, 1, clamp(1.7 / Math.sqrt(sz + 0.3), 0.45, 2.4)); }
  animate(c, m, dt, T) {
    const rig = c.rig, R = rig.rot, O = rig.off, A = c.anim, M = m.meta.map || {}; rig.reset(); const p = m.p || {}; const shape = m.shape;
    const s = sx(c); const sc = this.scaleOf(c); const spd = c.spdNow || 0;
    // 体が大きいほど歩幅が大きく、足の運びはゆっくり（重量感）
    const legLen = p.hip || 1; const stride = Math.max(0.35, legLen * 1.9) * sc * (1 + Math.max(0, s.h * sc - 3) * 0.04);
    const run = spd > s.spd[0] * 1.4;
    const walk = (M.biped || M.quad) && !M.wings && (!p.sprawl || p.id) && !c.swimming && !c.flying && !c.rolling && M.legs?.every(L=>L.sole>0);
    const seed = A.seed ??= (hid(c.id) % 1000) * .00628;
    const blend=1-Math.exp(-dt*9);
    const gait=clamp((spd-s.spd[0])/Math.max(.5,s.spd[1]-s.spd[0]),0,1);
    A.gait=(A.gait??gait)*(1-blend)+gait*blend;
    const drive=Math.min(1,spd/Math.max(.25,s.spd[0]*.65));
    A.drive=(A.drive??drive)*(1-blend)+drive*blend;
    if (walk) {
      A.length = (p.hip-p.bh*(M.biped ? .15 : .3))*(p.id&&p.sprawl?.803+A.gait*.427:M.biped?1.21+A.gait*1.19:1.06+A.gait*.64);
      A.ph += dt*Math.min(19,spd*2*Math.PI / Math.max(.14, A.length*sc));
    } else A.ph += dt*spd/stride*2.4;
    let amp = Math.min(1, spd / Math.max(0.4, s.spd[0] * 0.8)) * (run ? 0.85 : 0.55);
    if (c.atkT > (A.atkPrev || 0) + 0.01) A.aMax = Math.max(0.45, c.atkT); A.atkPrev = c.atkT;
    const ap = c.atkT > 0 ? clamp(1 - c.atkT / (A.aMax || 0.45), 0, 1) : 0, atk = c.atkT > 0 ? Math.sin(ap * Math.PI) : 0, aK = atk > 0 ? c.atkK || 0 : 0;
    A.swy = aK === 1 ? -(c.atkSide || 1) * atk * 0.8 : 0; // v12：尾のなぎ払い（体ごと振り回す）
    // v12.1：騎乗の攻撃の動き（踏みつけ・頭突き／連続ひっかき／飛びかかり／ブレス／爪の薙ぎ払い／角の突き上げ／デスロール）
    const kUp = aK === 3 ? (ap < 0.5 ? Math.sin(ap / 0.5 * Math.PI / 2) : Math.max(0, 1 - (ap - 0.5) / 0.12)) : 0, kSlam = aK === 3 && ap >= 0.5 ? Math.sin(clamp((ap - 0.5) / 0.5, 0, 1) * Math.PI) : 0;
    const kClaw = aK === 4 ? Math.sin(ap * Math.PI) : 0, kSw = aK === 4 ? Math.sin(ap * 3 * Math.PI) : 0, kPo = aK === 5 ? atk : 0, kSl = aK === 9 ? atk : 0;
    const kHorn = aK === 11 ? (ap < 0.4 ? Math.sin(ap / 0.4 * Math.PI / 2) : -Math.sin(clamp((ap - 0.4) / 0.6, 0, 1) * Math.PI)) : 0;
    A.br = (A.br || 0) + ((c.breathU > G.t || c.fireT > 0 ? 1 : 0) - (A.br || 0)) * Math.min(1, dt * 8); const kBr = A.br > 0.02 ? A.br : 0;
    A.droll = aK === 12 ? (c.atkSide || 1) * Math.sin(ap * Math.PI) * 2.2 : 0; if (aK === 9) A.swy = (c.atkSide || 1) * atk * 0.35;
    const bt = aK === 0 || aK === 5 || aK === 12 || aK === 2 ? atk : atk * 0.25; // 噛みつく動きの強さ
    // v12：威嚇のポーズ（0咆哮・1低く構える・2襟巻き・3足踏み・4金切り声・5顎・6シューッ）
    const wOn = !!c.warnOn && !c.dead && !c.ko; if (wOn) { A.wk = c.warnS; A.wp = clamp((G.t - (c.warnT0 ?? G.t)) / (c.warnDur || 1.5), 0, 1); } A.wv = (A.wv || 0) + ((wOn ? 1 : 0) - (A.wv || 0)) * Math.min(1, dt * 7);
    const WV = A.wv > 0.01 ? A.wv : 0, WK = A.wk, WP = A.wp || 0;
    const wRoar = WV && (WK === 0 || WK === 4) ? WV * Math.sin(clamp((WP - 0.12) / 0.8, 0, 1) * Math.PI) : 0;
    const roar = Math.max(c.roarT > 0 ? Math.sin(clamp((1.4 - c.roarT) / 1.4, 0, 1) * Math.PI) : 0, wRoar);
    const sky = WK === 0 && (hid(c.id) & 2) && !s.fly ? 1 : 0; // 空に向かって吠える個体と、正面に吠える個体
    const crch = WV && WK === 1 ? WV : 0, coil = crch * clamp((WP - 0.7) / 0.3, 0, 1), frill = WV && WK === 2 ? WV : 0, stmp = WV && WK === 3 ? WV : 0, hiss = WV && WK === 6 ? WV : 0, snap = WV && WK === 5 ? WV : 0;
    A.chg = (A.chg || 0) + ((c.chargeU > G.t ? 1 : 0) - (A.chg || 0)) * Math.min(1, dt * 6); // 突進：角を低く構える
    // v12：食事：頭を下げて引っぱり、引きちぎる（流血の表現はしない）
    A.eat = (A.eat || 0) + ((c.eating && spd < 0.6 ? 1 : 0) - (A.eat || 0)) * Math.min(1, dt * 2.5);
    let tug = 0; if (A.eat > 0.02) { const ph = T * 0.75 + (hid(c.id) % 100) * 0.1; tug = Math.pow(Math.max(0, Math.sin((ph % 1) * TAU)), 3) * A.eat; const n = Math.floor(ph); if (n !== A.tugN) { A.tugN = n; if (A.eat > 0.6 && (c.dist2 ?? 1e9) < 1600 && G.audio && G.audio.play3d) G.audio.play3d('chomp', c.x, c.y + 0.5, c.z, 0.7, clamp(1.4 / Math.sqrt(s.r * sc + 0.3), 0.5, 1.6)); } }
    // v12：慣性：動き出しは踏み込んで前傾、止まるときは踏ん張って体を起こす
    const acc = (spd - (A.spdPrev ?? spd)) / Math.max(dt, 1e-3); A.spdPrev = spd; A.acc = (A.acc || 0) + (clamp(acc, -30, 30) - (A.acc || 0)) * Math.min(1, dt * 5);
    const lean = c.flying || M.fish || M.marine || c.dead || c.ko ? 0 : clamp(A.acc * 0.011, -0.15, 0.12), brake = Math.max(0, -lean), push = Math.max(0, lean);
    const k2 = Math.min(1, dt * 2);
    A.graze += ((c.graze > 0 && spd < 0.3 && !c.eating ? 1 : 0) - A.graze) * k2; A.sleep += ((c.sleeping ? 1 : 0) - A.sleep) * Math.min(1, dt * 1.2);
    const breath = Math.sin(T * (1.1 + 0.6 / (legLen + 0.5)) / Math.sqrt(Math.max(1, sc)) + seed) * 0.03;
    const n = rig.n; const set = (b, x, y = 0, z = 0) => { if (b != null && b < n) { R[b * 3] += x; R[b * 3 + 1] += y; R[b * 3 + 2] += z; } };
    A.y = 0; A.bob = 0;
    const root0 = m.bones[0].o[1];
    const down = c.dead || c.ko; A.dn = (A.dn ?? (down ? 1 : 0)) + ((down ? 1 : 0) - (A.dn ?? 0)) * Math.min(1, dt * 3.2);
    if (!down && A.dn < 0.05) A.rag = null;
    if (A.dn > 0.02 || A.sleep > 0.02) {
      const isDown = A.dn >= A.sleep; let k = isDown ? A.dn * A.dn * (3 - 2 * A.dn) : A.sleep, rw = 0, rs = 1;
      // v12.7：倒れる物理：重心が支点を越えると重力で加速して横倒しになり、地面に当たって小さく跳ね返り、首・尾・脚が遅れて揺れて落ち着く（大きいほどゆっくり重々しい）
      if (isDown && down && M.legs && !M.human) { const Rg = A.rag || (A.rag = this.ragStart(c, A, s, sc)); this.ragStep(c, Rg, s, sc, dt); k = Rg.th / (Math.PI / 2); rw = Rg.wob; rs = Rg.side; } else if (isDown && A.rag) rs = A.rag.side;
      if (shape === 'fish' || shape === 'marine' || shape === 'flyer' || shape === 'spider' || shape === 'scorpion') { if (isDown) { set(0, 0, 0, Math.PI * k); O[1] = -root0 * 0.2 * k; } else { O[1] = -root0 * 0.5 * k; if (M.fwings) for (const [a, b, sd] of M.fwings) { set(a, 0, sd * 0.9 * k, -sd * 0.9 * k); set(b, 0, sd * 1.2 * k, 0); } } }
      else if (M.human) { if (isDown) { R[0] -= 1.5 * k; O[1] = -0.75 * k; } else { set(8, -1.4 * k); set(9, 2.2 * k); set(10, -1.4 * k); set(11, 2.2 * k); O[1] = -0.5 * k; set(1, 0.4 * k); } }
      else if (isDown) {
        set(0, 0, 0, rs * Math.PI / 2 * k); O[1] = (-root0 + (p.bw || 0.5) * 0.95) * Math.min(1, k);
        (M.legs || []).forEach((L, li) => { const ph = li * 1.7; set(L.u, (0.25 + (L.ph ? 0.15 : 0)) * k + rw * 0.55 * Math.sin(ph + 1), rw * 0.2 * Math.cos(ph)); set(L.l, 0.3 * k + rw * 0.4 * Math.sin(ph + 2.2)); });
        if (M.neck) M.neck.forEach((b, i) => set(b, (0.25 / M.neck.length + (c.ko ? Math.sin(T * 0.8) * 0.03 : 0)) * k + rw * 0.18, rs * 0.12 * k * (i + 1) / M.neck.length - rw * rs * 0.25));
        if (M.head != null && c.dead) set(M.head, rw * 0.3, rs * 0.25 * k);
        if (M.tail) M.tail.forEach((b, i) => set(b, rw * 0.1 * (i + 1) / M.tail.length, (0.08 + rs * 0.07 * i / M.tail.length) * k - rw * rs * 0.35 * (i + 1) / M.tail.length));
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
    // v12：その場で向きを変えるときは足踏みする（滑らない）
    const tStep = spd < 1.2 && M.legs && !c.flying && !c.swimming ? clamp((Math.abs(A.turn) - 0.2) * 1.4, 0, 1) : 0;
    if (tStep > 0) { A.ph += dt * tStep * 3.4 / Math.sqrt(Math.max(1, sc * s.r)); amp = Math.max(amp, tStep * 0.38); }
    // v12：陸の生き物が深い水に入ると泳ぐ（体と尾を左右にうねらせ、脚は後ろへ引いてかく）
    A.sw = (A.sw || 0) + ((c.swimming && !M.fish && !M.marine && !c.flying ? 1 : 0) - (A.sw || 0)) * Math.min(1, dt * 2); const SW = A.sw > 0.02 ? A.sw : 0, lw = 1 - SW * 0.8;
    const track = walk && !SW && !down && A.dn < .02 && A.sleep < .02;
    if (M.legs) {
      const big = s.r * sc >= 1.3; const WALK4 = [Math.PI * 0.5, Math.PI * 1.5, 0, Math.PI];
      M.legs.forEach((L, li) => {
        const lph = M.quad ? lerp(WALK4[li] ?? L.ph, L.ph, runK) : L.ph;
        const ph = A.ph + lph, sw = Math.sin(ph) * amp * lw, cw = Math.cos(ph) * amp * lw;
        if (!track) {
        if (M.biped) { set(L.u, -sw * 0.95 - (run ? 0.1 : 0)); set(L.l, Math.max(0, cw) * 0.95 + 0.06); set(L.f, -Math.max(0, cw) * 0.45 - sw * 0.25); }
        else { set(L.u, -sw * 0.62); set(L.l, Math.max(0, cw) * 0.6); }
        if (big && amp > 0.2 && !SW) { const stp = Math.floor(ph / Math.PI); if (A.st[li] !== stp) { A.st[li] = stp; if (li === 0 || (M.quad && li === 2)) this.stomp(c); } }
        }
        // v12：威嚇・突進・食事・踏ん張り・泳ぎの脚
        const front = !!M.quad && li < 2;
        if (crch) { if (M.biped) { set(L.u, -0.45 * crch - 0.18 * coil); set(L.l, 0.85 * crch + 0.32 * coil); set(L.f, -0.42 * crch - 0.1 * coil); } else { set(L.u, -(front ? 0.25 : 0.42) * crch - (front ? 0 : 0.2) * coil); set(L.l, (front ? 0.45 : 0.7) * crch + (front ? 0 : 0.3) * coil); } }
        if (stmp && li === 0) { const sp3 = (WP * 3) % 1, lift = sp3 < 0.62 ? Math.sin(sp3 / 0.62 * Math.PI) : 0; set(L.u, -0.75 * lift * stmp); set(L.l, 0.95 * lift * stmp); }
        if (brake > 0.01) { set(L.u, -brake * (front || M.biped ? 1.3 : 0.7)); set(L.l, brake * 0.45); }
        if (A.eat > 0.02) { set(L.u, (front ? -0.12 : 0.1) * A.eat - tug * 0.12); set(L.l, 0.16 * A.eat); }
        if (SW) { const pp = T * 3 + lph; set(L.u, (0.55 + Math.sin(pp) * 0.35) * SW); set(L.l, (0.4 + Math.max(0, Math.cos(pp)) * 0.4) * SW); }
        if (kUp > 0.01 && (li === 0 || front)) { set(L.u, -0.8 * kUp * (M.biped ? 1 : 0.75)); set(L.l, 1.0 * kUp); } // 片足（前足）を振り上げて踏みつける
        if (kClaw && !M.arms && front) { const sw2 = li === 0 ? Math.max(0, kSw) : Math.max(0, -kSw); set(L.u, -1.1 * sw2 * kClaw - 0.3 * kClaw); set(L.l, 0.5 * sw2); } // 腕のない哺乳類は前足でひっかく
        if (kPo) { if (M.biped) { set(L.u, -0.7 * kPo); set(L.l, 1.1 * kPo); } else set(L.u, (front ? -0.9 : 0.6) * kPo); }
        if (kSl && !M.arms && front) set(L.u, -0.9 * kSl);
      });
      if (stmp > 0.5) { const n = Math.floor(WP * 3 + 0.38); if (n !== A.stN) { A.stN = n; if (n >= 1) this.hoofDust(c, m, sc, M.legs[0]); } } else A.stN = 0;
    }
    if (track) { O[1]+=breath*.18*legLen; }
    else if (M.biped) { O[1] += Math.abs(Math.sin(A.ph)) * 0.05 * legLen * amp + breath * 0.3; set(0, run ? 0.07 : 0, 0, Math.sin(A.ph) * amp * 0.04); }
    else if (M.quad) { O[1] += Math.abs(Math.sin(A.ph * 2)) * 0.03 * legLen * amp + breath * 0.3; set(0, 0, 0, Math.sin(A.ph) * amp * 0.025); }
    // v12：体全体（慣性の前傾と踏ん張り・威嚇・突進・食事で踏ん張る・泳ぎのうねり）
    if (M.legs) {
      set(0, push * 0.9 - brake * 0.8 + (WK === 0 ? (sky ? -0.14 : 0.05) * roar : 0) + crch * 0.06 + A.chg * 0.12 - tug * 0.07 - SW * 0.06 - kUp * 0.22 + kSlam * 0.14 - kClaw * 0.12 + kPo * 0.12 + kHorn * 0.06 + (aK === 0 ? bt * 0.06 : 0), SW ? Math.sin(T * 2.6 + c.x) * 0.09 * SW : 0, coil * Math.sin(T * 15) * 0.045);
      O[1] += -push * 0.35 * legLen - crch * legLen * (M.biped ? 0.24 : 0.2) - coil * legLen * 0.07 + (WK === 0 ? roar * 0.05 * legLen : 0) - A.eat * legLen * 0.05 + kUp * 0.12 * legLen + kClaw * 0.05 * legLen; if (aK === 0) O[2] += bt * 0.15 * legLen;
      // v12：足のIK：斜面・段差でそれぞれの足を地面に合わせる（近くの生き物だけ）
      if(atk>0 && (M.biped||M.quad) && !c.swimming){
        const load=Math.sin(Math.min(1,ap/.32)*Math.PI), drive=Math.sin(clamp((ap-.19)/.61,0,1)*Math.PI);
        const thrust=drive-.5*load, swing=c.sp==='trike'||c.sp==='stego';
        O[2]+=legLen*.115*thrust; O[1]-=legLen*.048*load;
        R[0]+=.09*thrust; R[1]+=(swing ? .28 : .085)*Math.sin(ap*Math.PI*2);
        if(M.head!=null) R[M.head*3]+=(swing?-.32:.19)*thrust;
        if(M.jaw!=null && s.diet==='carn')R[M.jaw*3]+=.23*load-.12*drive;
        for(const i of M.tail||[]) R[i*3+1]-=.09*Math.sin(ap*6.28);
      }
      if (track) animalStride(c, m, sc, dt, G.world, tStep, () => { if(s.r*sc>=1.3) this.stomp(c); });
      else if (!c.flying && !c.swimming && !SW && c.area === 's' && (c.dist2 ?? 1e9) < 3600 && !(c.y > G.world.groundH(c.x, c.z) + 0.4)) {
        const cy = Math.cos(c.ry), sy = Math.sin(c.ry), pit = A.pitch || 0, rol = A.sroll || 0, base = c.y + (A.dy || 0), Lg = Math.max(0.2, legLen * sc * 0.9);
        const ikW = (1 - Math.min(0.75, spd / Math.max(1, s.spd[1]))) * (crch ? 0.5 : 1); let minD = 0; const dh = A.ikd || (A.ikd = []), ik = A.ik || (A.ik = []);
        M.legs.forEach((L, li) => { const o = m.bones[L.u].o, lx = o[0] * sc, lz = o[2] * sc, gh = G.world.groundH(c.x + lx * cy + lz * sy, c.z - lx * sy + lz * cy); dh[li] = gh - (base + lz * Math.sin(pit) + lx * Math.sin(rol)); if (dh[li] < minD) minD = dh[li]; });
        const drop = Math.max(minD, -0.3 * Lg); A.ikDrop = (A.ikDrop || 0) + (drop - (A.ikDrop || 0)) * Math.min(1, dt * 8); O[1] += A.ikDrop / sc * ikW;
        M.legs.forEach((L, li) => { const want = clamp(dh[li] - drop, 0, 0.45 * Lg); ik[li] = (ik[li] || 0) + (want - (ik[li] || 0)) * Math.min(1, dt * 8); const a = Math.acos(clamp(1 - ik[li] / Lg, 0.2, 1)) * ikW; if (a > 0.004) { set(L.u, -a); set(L.l, 2 * a); if (L.f != null) set(L.f, -a); } });
        // v12.7：足の裏を地面の傾きに合わせる（坂の上り下りで、つま先・かかとが浮いたり沈んだりしない）
        if (M.biped || M.quad) { const fa = A.fa || (A.fa = []); M.legs.forEach((L, li) => { const o = m.bones[L.u].o, lx = o[0] * sc, lz = o[2] * sc, x = c.x + lx * cy + lz * sy, z = c.z - lx * sy + lz * cy, e = Math.max(0.25, 0.35 * sc);
          const sl = Math.atan2(G.world.groundH(x + sy * e, z + cy * e) - G.world.groundH(x - sy * e, z - cy * e), 2 * e) - pit; fa[li] = (fa[li] || 0) + (clamp(sl, -0.6, 0.6) - (fa[li] || 0)) * Math.min(1, dt * 6);
          const st2 = Math.max(0, -Math.sin(A.ph + (M.quad ? L.ph : L.ph))) * (amp > 0.1 ? 1 : 0); const w2 = ikW * (1 - st2 * 0.6); if (L.f != null) set(L.f, -fa[li] * w2); else set(L.l, -fa[li] * 0.35 * w2); }); }
      } else if (A.ikDrop) A.ikDrop = 0;
    }
    A.bob = O[1] * sc;
    // v12.7：筋肉・脂肪の揺れ：体の上下動・加速・旋回・被弾の勢いで、お腹と脇腹がばねのように遅れて揺れる（大きいほどゆっくり大きく）
    if ((M.biped || M.quad) && !M.human && (c.dist2 ?? 1e9) < 6400) {
      const J = A.jg || (A.jg = { y: 0, vy: 0, x: 0, vx: 0, z: 0, vz: 0, yb: O[1], vyb: 0 }), bh = Math.max(0.1, p.bh || 0.5), big = s.h * sc;
      const vyb = (O[1] - J.yb) / Math.max(dt, 1e-3); const ayb = clamp((vyb - J.vyb) / Math.max(dt, 1e-3), -60, 60); J.yb = O[1]; J.vyb = vyb;
      const alat = clamp((A.turn || 0) * spd / sc, -30, 30), alon = clamp((A.acc || 0) / sc, -30, 30); if (c.hitT > 0 && !(J.hit > 0)) { J.vy -= 0.6 * bh; J.vx += (Math.random() - 0.5) * 0.8 * bh; } J.hit = c.hitT;
      const f = 3.4 / Math.sqrt(Math.max(0.6, big * 0.55)), K = (TAU * f) ** 2, D = 2 * 0.2 * TAU * f, n = Math.min(8, Math.ceil(dt / 0.008)), h = dt / n;
      for (let i = 0; i < n; i++) { J.vy += (-K * J.y - D * J.vy - ayb) * h; J.y += J.vy * h; J.vx += (-K * J.x - D * J.vx - alat * 0.5) * h; J.x += J.vx * h; J.vz += (-K * J.z - D * J.vz - alon * 0.5) * h; J.z += J.vz * h; }
      J.y = clamp(J.y, -0.09 * bh, 0.09 * bh); J.x = clamp(J.x, -0.07 * bh, 0.07 * bh); J.z = clamp(J.z, -0.07 * bh, 0.07 * bh);
      c.jigV = c.jigV || new Float32Array(4); c.jigV[0] = J.y * 1.6; c.jigV[1] = J.x * 1.4; c.jigV[2] = J.z; c.jigV[3] = bh;
    } else if (c.jigV) c.jigV[3] = 0;
    // 尾（旋回時は外へ振れ、遅れてついてくる）
    const aquatic = !!(M.fish || M.marine);
    // v12：尾は旋回に遅れてしなる。低く構えると先だけ小刻みに震え、なぎ払いでは鞭のように振れる。泳ぐときは大きくうねる
    const whip = aK === 1 ? (c.atkSide || 1) * Math.sin(ap * TAU) * 0.38 : 0;
    if (M.tail) M.tail.forEach((b, i) => set(b, aquatic ? 0 : Math.sin(T * 1.1 - i * 0.7 + seed) * 0.03 - (M.biped && run ? 0.03 : 0) + (A.idle === 'flick' ? Math.sin(A.idleT * 9 - i) * 0.12 * (i + 1) / 4 : 0) + crch * 0.04 - (WK === 0 ? roar * 0.05 : 0) + A.chg * 0.05,
      (Math.sin(T * (aquatic ? 3 : 1.3) - i * 0.75 + seed) * (aquatic ? 0.18 + amp * 0.2 : 0.09) * (1 - crch * 0.7) + Math.sin(A.ph - i * 0.72) * amp * (walk ? .052 : .12)) * (1 + i * 0.25) - A.turn * 0.1 * (i + 1) * 0.6
      + crch * Math.sin(T * 11 - i) * 0.05 * (i + 1) / M.tail.length + whip * (1 + i * 0.3) + (SW ? Math.sin(T * 2.6 - (i + 1) * 0.9 + c.x) * 0.24 * SW * (1 + i * 0.35) : 0)));
    // 待機中のしぐさ（頭を振る・地面を嗅ぐ・あくび・尾を振る）
    if (spd < 0.3 && !c.target && !(c.graze > 0) && !c.eating && !WV && !c.rider && !c.riddenBy && !M.fish && !M.marine && !M.legs8 && !M.legs6) {
      A.idleT = (A.idleT ?? rnd(4, 10)) - dt;
      if (A.idleT <= 0) { if (A.idle) { A.idle = null; A.idleT = rnd(5, 14); } else { A.idle = ['shake', 'sniff', 'yawn', 'flick', 'sniff', 'scan', 'sniffair', 'scan'][Math.floor(Math.random() * 8)]; A.idleT = A.idle === 'shake' ? 0.9 : A.idle === 'yawn' ? 2.2 : A.idle === 'scan' ? 3.2 : A.idle === 'sniffair' ? 1.8 : 1.6; } }
    } else if (A.idle) { A.idle = null; A.idleT = rnd(3, 8); }
    const iT = A.idle ? A.idleT : 0, yawn = A.idle === 'yawn' ? Math.sin(clamp(1 - iT / 2.2, 0, 1) * Math.PI) : 0, sniff = A.idle === 'sniff' ? Math.sin(clamp(1 - iT / 1.6, 0, 1) * Math.PI) : 0, shake = A.idle === 'shake' ? Math.sin(iT * 26) * Math.sin(clamp(iT / 0.9, 0, 1) * Math.PI) * 0.35 : 0;
    const scan = A.idle === 'scan' ? Math.sin(clamp(1 - iT / 3.2, 0, 1) * Math.PI) : 0, scanL = A.idle === 'scan' ? Math.sin(clamp(1 - iT / 3.2, 0, 1) * TAU) * 0.9 : 0, sAir = A.idle === 'sniffair' ? Math.sin(clamp(1 - iT / 1.8, 0, 1) * Math.PI) : 0; // v12：あたりを見回す・空気の匂いを嗅ぐ
    // 首・頭（見回し・採食・咆哮・攻撃・注視）
    let look = Math.sin(T * 0.33 + c.x * 0.1) * 0.35 * (spd < 0.3 ? 1 : 0.15) + Math.sin(T * 1.7 + c.z) * 0.05 * (spd < 0.3 ? 1 : 0), lookAt = null;
    if (c.target && c.state === 'chase') { const tp = this.targetPos(c.target); if (tp) look = clamp(angDiff(c.ry, Math.atan2(tp.x - c.x, tp.z - c.z)), -0.7, 0.7); }
    else if (c.eating && c.eatAt) look = clamp(angDiff(c.ry, Math.atan2(c.eatAt.x - c.x, c.eatAt.z - c.z)), -0.5, 0.5) * 0.5;
    else if (c.warnOn && G.player && !G.player.dead && Math.hypot(G.player.pos.x - c.x, G.player.pos.z - c.z) < 60) { const pp = G.player.pos, a = angDiff(c.ry, Math.atan2(pp.x - c.x, pp.z - c.z)); if (Math.abs(a) < 1.5) look = clamp(a, -0.7, 0.7); } // 威嚇中は相手をにらむ
    else if (c.rider || c.riddenBy) { let yaw = null; if (c.rider === G.code) yaw = G.input && G.input.I.camYaw; else for (const r of G.remote.values()) if (r.mt === c.id) { yaw = r.vy; break; } if (yaw != null) look = clamp(angDiff(c.ry, yaw), -0.75, 0.75) * 0.85; } // v12：乗っている人の見ている方へ首を向ける
    else if (scanL) look = scanL;
    else if (G.player && !G.player.dead && spd < 2) { const pp = G.player.pos, d = Math.hypot(pp.x - c.x, pp.z - c.z); if (d < 14 && d > 1.5) { const a = angDiff(c.ry, Math.atan2(pp.x - c.x, pp.z - c.z)); if (Math.abs(a) < 1.6) { look = clamp(a, -0.8, 0.8); lookAt = pp; } } }
    // v12.7：見ている相手の高さにも首と頭を向ける（崖の上・乗り物の上・足元の小さな相手）。頭が先に向き、首は少し遅れてついてくる
    let lp = 0; if (!lookAt && c.target && c.state === 'chase') lookAt = this.targetPos(c.target); else if (!lookAt && c.warnOn && G.player && !G.player.dead) lookAt = G.player.pos;
    if (lookAt && M.head != null) { const hy = c.y + (s.h * sc) * 0.85, ty = (lookAt.y ?? c.y) + (lookAt.c ? sx(lookAt.c).h * this.scaleOf(lookAt.c) * 0.6 : 1.5), dd2 = Math.max(1, Math.hypot(lookAt.x - c.x, lookAt.z - c.z)); lp = clamp(Math.atan2(ty - hy, dd2), -0.55, 0.6); }
    A.lookP = (A.lookP || 0) + (lp - (A.lookP || 0)) * Math.min(1, dt * 2.5);
    A.lookF = (A.lookF ?? look) + (look - (A.lookF ?? look)) * Math.min(1, dt * 8);
    A.look = (A.look ?? look) + (look - (A.look ?? look)) * Math.min(1, dt * 3); const lead = (A.lookF - A.look) * 0.85; look = A.look + shake;
    const gz = A.graze * (p.sauropod ? 1.5 : 1.0) + sniff * 0.6;
    // v12：首→頭の順に動く（旋回では首が先に向き、胴・尾が遅れてついてくる）
    const fr = frill && WP > 0.15 ? frill : 0;
    const neckP = gz * (c.sp==="parasaur"?1.42:.95) - roar * (sky ? 0.85 : 0.2) - yawn * 0.35 + bt * (aK === 2 ? -0.6 : 0.45) + breath - kUp * 0.25 + kSlam * 0.5 + kHorn * 0.45 - kPo * 0.1 - kBr * 0.15 - kClaw * 0.1 + crch * 0.3 - frill * 0.35 + stmp * 0.38 + A.chg * 0.42 + A.eat * 0.95 - tug * 0.5 - scan * 0.18 - sAir * 0.35 - SW * 0.15;
    const neckY = look + A.turn * 0.45 + fr * Math.sin(T * 26) * 0.12 + (A.eat > 0.02 ? Math.sin(T * 13) * 0.18 * tug : 0) - (SW ? Math.sin(T * 2.6 + c.x) * 0.1 * SW : 0);
    if (M.neck && M.neck.length) { const nn = M.neck.length; for (const b of M.neck) set(b, (neckP - A.lookP * 0.65) / nn, neckY / nn); }
    if (M.head != null && !M.fish) set(M.head, -A.lookP * 0.4 - gz * 0.2 + Math.sin(T * 7) * 0.05 * (A.graze + sniff) - roar * (sky ? 0.45 : 0.05) - yawn * 0.3 + bt * 0.12 - crch * 0.22 + stmp * 0.12 - sAir * 0.3 + Math.sin(T * 12) * 0.03 * sAir + A.chg * 0.1 + kSlam * 0.15 + kHorn * 0.2, look * 0.35 + lead + A.turn * 0.12 + fr * Math.sin(T * 31) * 0.2, shake * 0.5 + roar * Math.sin(T * 17) * 0.05 + kBr * Math.sin(T * 20) * 0.04);
    if (M.jaw != null) set(M.jaw, bt * 0.6 + kBr * 0.95 + kClaw * 0.3 + (aK === 12 ? 0.25 : 0) + roar * 0.85 + yawn * 0.85 + A.graze * Math.max(0, Math.sin(T * 6)) * 0.15 + Math.max(0, breath) * 0.5 + crch * (0.26 + Math.sin(T * 33) * 0.03) + frill * 0.6 + snap * Math.abs(Math.sin(T * 6.5)) * 0.6 + A.eat * Math.max(0, Math.sin(T * 9)) * 0.35 + stmp * 0.1);
    if (M.arms) M.arms.forEach((b, i) => set(b, 0.2 + Math.sin(A.ph + i * Math.PI) * 0.2 * amp + bt * 0.6 + roar * 0.3 + frill * 0.5 + crch * 0.35 + kClaw * 0.5 + (i ? Math.max(0, kSw) : Math.max(0, -kSw)) * 1.1 * kClaw + kSl * 0.9 + kPo * 0.8, (i ? -1 : 1) * kSl * 0.9, (i ? -1 : 1) * (roar * 0.3 + frill * 0.25 + kSl * 0.4)));
    if(p.pitch && M.head!=null){
      // Lower the skull at rest, keeping the muzzle clear during bites and grazing.
      const relax=clamp(1-1.37*atk-.96*roar-.86*gz-.77*crch-.45*A.chg,0,1);
      const hang=p.pitch*relax*(1-.47*A.drive-.49*SW);
      set(M.head,hang);
      if(p.mass && M.neck?.length)set(M.neck[0],-.049*A.drive-.071*roar);
    }
    if (M.wings || M.fwings) this.flightAnim(c, m, A, M, s, sc, dt, T, set, O, p, spd); // v9：飛行のアニメーション
    if (M.fish) { if (M.fins) M.fins.forEach((b, i) => set(b, 0, 0, (i ? -1 : 1) * Math.sin(T * 2 + c.x) * 0.2)); set(0, 0, Math.sin(T * 3 + c.x) * 0.05 * (0.5 + amp)); }
    if (M.marine && M.fins) M.fins.forEach((b, i) => set(b, Math.sin(T * 2.2 + (i < 2 ? 0 : 1.5)) * 0.5 * (0.4 + amp), 0, 0));
    if (M.legs8) { for (let k = 0; k < 8; k++) { const ph = A.ph * 1.6 + (k % 2 ? Math.PI : 0) + (k >= 4 ? Math.PI : 0); set(M.legs8[0] + k, Math.sin(ph) * 0.35 * Math.max(amp, 0.06), Math.cos(ph) * 0.25 * amp); } set(1, breath * 2); set(2, atk * 0.8);
      if (hiss) { set(0, -0.24 * hiss); for (const [k, sd, q] of [[0, 1, 0.7], [4, -1, 0.7], [1, 1, 0.35], [5, -1, 0.35]]) set(M.legs8[0] + k, -0.2 * hiss, 0, sd * q * hiss * (1 + Math.sin(T * 9 + k) * 0.15)); set(2, 0.3 * hiss * Math.abs(Math.sin(T * 8))); } } // v12：前脚を振り上げて威嚇
    if (M.legs6) { for (let k = 0; k < 6; k++) { const ph = A.ph * 1.5 + (k % 2 ? Math.PI : 0) + (k >= 3 ? Math.PI : 0); set(M.legs6[0] + k, Math.sin(ph) * 0.3 * Math.max(amp, 0.06), Math.cos(ph) * 0.2 * amp); } set(4, -0.3 - atk * 0.6); set(5, -0.4 - atk * 0.6 + breath); set(6, -0.3 - atk * 0.5); set(2, 0, -0.3 + atk * 0.4); set(3, 0, 0.3 - atk * 0.4);
      if (hiss) { set(0, -0.18 * hiss); set(4, -0.25 * hiss); set(5, -0.2 * hiss + Math.sin(T * 10) * 0.05 * hiss); set(2, 0, -0.35 * hiss); set(3, 0, 0.35 * hiss); } }
    if (m.meta.jawSamples && !c.swimming && (atk>0 || gz>.01 || crch>.01 || A.eat>.01 || A.chg>.01 || A.lookP<-.15)) clearJaw(rig,m.meta,p);
    if (M.human) humanAnim(rig, A.ph, amp, atk + roar * 0.6, T, spd > 0.3, {ape:true});
  }
  // ===== v9：飛行生物（翼竜・鳥・コウモリ・ワイバーン）の羽ばたき・滑空・急降下・ホバリング・離着陸・旋回のバンク =====
  // 高さと上下の速さは位置の変化から求める（ホスト・ゲスト・乗っている本人で同じ見た目になる）
  flightAnim(c, m, A, M, s, sc, dt, T, set, O, p, spd) {
    const Rr = c.rig.rot, n = c.rig.n, wings = M.fwings || M.wings, isDragon = !M.fwings, span = Math.max(0.8, (p.ws || 3) * sc);
    const put = (b, x) => { if (b != null && b < n) Rr[b * 3] = x; }, h01 = (x) => clamp(x, 0, 1);
    const gy = Math.max(G.world.groundH(c.x, c.z), G.build && G.build.groundAt ? G.build.groundAt(c.x, c.z, c.y + 0.5) : -1e9), hAG = c.y - gy;
    const yv = (c.y - (A.yPrev ?? c.y)) / Math.max(dt, 1e-3); A.yPrev = c.y; A.vy = (A.vy || 0) + (clamp(yv, -40, 40) - (A.vy || 0)) * Math.min(1, dt * 6);
    const air = !c.dead && !c.ko && !(c.bolaT > 0) && !c.sleeping && (hAG > 0.35 || (c.flying && !c.tamed && !!s.fly));
    if (A.wasAir != null) { if (air && !A.wasAir) { A.tk = 1.1; this.flightBurst(c, sc, span, gy, hAG, 'takeoff'); } else if (!air && A.wasAir && !c.dead) { A.ld = 0.55; this.flightBurst(c, sc, span, gy, hAG, 'land'); } }
    A.wasAir = air; A.tk = Math.max(0, (A.tk || 0) - dt); A.ld = Math.max(0, (A.ld || 0) - dt);
    A.air = (A.air ?? (air ? 1 : 0)) + ((air ? 1 : 0) - (A.air ?? 0)) * Math.min(1, dt * (air ? 5 : 2.2)); const ak = A.air, vy = A.vy;
    const hover = ak * h01(1 - spd / 3.2), dive = ak * h01((-vy - 4.5) / 6) * h01(spd / 6), climb = ak * h01(vy / 3);
    const land = air && hAG < 4.5 && hAG > 0.2 && vy < -0.8 && dive < 0.3 ? h01((4.5 - hAG) / 3) : 0;
    // 滑空：十分な速さで水平〜下降中は、翼をピンと広げたまま風に乗る（ときどき2回だけ羽ばたいて高度を保つ）
    const glideT = ak * (1 - hover) * (1 - climb) * (1 - dive) * h01((spd - s.spd[0] * 1.1) / 4) * (vy < 1.2 ? 1 : 0) * (A.tk > 0 ? 0 : 1);
    A.gl = (A.gl || 0) + (glideT - (A.gl || 0)) * Math.min(1, dt * 1.6);
    A.burstT = (A.burstT ?? rnd(3, 7)) - dt; if (A.burstT <= 0) { A.burstT = rnd(4, 8); A.burst = 2; }
    A.dv = (A.dv || 0) + (dive - (A.dv || 0)) * Math.min(1, dt * 3); A.hv = (A.hv || 0) + (hover - (A.hv || 0)) * Math.min(1, dt * 3); A.ldk = (A.ldk || 0) + (land - (A.ldk || 0)) * Math.min(1, dt * 4);
    let flap = ak * (1 - A.gl * (A.burst > 0 ? 0.1 : 0.92)) * (1 - A.dv * 0.88); flap = Math.max(flap, A.tk > 0 ? ak : 0, A.ldk);
    // 大きい翼ほどゆったり重く、小さいほど速く軽快に（翼幅から周波数を決める）
    const hz = clamp(2.9 / Math.sqrt(span), 0.55, 3.4), fm = 1 + A.hv * 0.4 + climb * 0.25 + (A.tk > 0 ? 0.55 : 0) + A.ldk * 0.45;
    A.fph = (A.fph || Math.random() * 6) + dt * hz * TAU * fm * (0.35 + 0.65 * Math.max(flap, 0.15));
    const ph = A.fph - 0.35 * Math.sin(A.fph), w = Math.sin(ph), wOut = Math.sin(ph - 0.55); // 打ち下ろしは速く、打ち上げはゆっくり。翼の先は少し遅れてしなる
    const stroke = Math.floor((A.fph - Math.PI / 2) / TAU); if (stroke !== A.stk) { A.stk = stroke; if (flap > 0.35 && ak > 0.5) { if (A.burst > 0) A.burst--; this.flapEvent(c, sc, span, flap, hAG, gy); } }
    const amp = (0.62 + (A.tk > 0 ? 0.25 : 0) + 0.2 * A.ldk + 0.1 * A.hv) * flap;
    // 旋回では曲がる方向へ大きく傾く（バンク）。上昇・急降下・ホバリング・着地前で機首の角度が変わる
    const bankT = ak * clamp(-(A.turn || 0) * Math.max(spd, 3) * 0.085, -0.8, 0.8); A.bank = (A.bank || 0) + (bankT - (A.bank || 0)) * Math.min(1, dt * 3);
    const pitchT = ak * clamp(clamp(-Math.atan2(vy, Math.max(spd, 2.5)) * 0.5, -0.45, 0.6) + A.dv * 0.4 - A.hv * 0.4 - A.ldk * 0.4, -0.62, 0.8); A.pit = (A.pit || 0) + (pitchT - (A.pit || 0)) * Math.min(1, dt * 3);
    set(0, A.pit, 0, A.bank);
    // 胴体の上下：打ち下ろしの瞬間に持ち上がり、打ち上げで沈む（空気をつかんで飛ぶ重み）
    const bob = -w * amp * 0.07 * Math.sqrt(span) * (1 - A.hv * 0.3);
    if (ak > 0.02) O[1] = O[1] * (1 - ak) + (bob + Math.sin(T * 1.3 + c.x) * 0.03 * A.gl) * ak;
    if (A.ld > 0) O[1] -= Math.sin((1 - A.ld / 0.55) * Math.PI) * 0.06 * Math.sqrt(span); // 着地の衝撃を脚を曲げて吸収
    // 翼：地上では背中・体の横にきれいにたたみ、空中では羽ばたき／滑空／急降下（後ろにすぼめる）
    const fold = 1 - ak, FD = G.__fold || (isDragon ? DFOLD : p.bird ? BFOLD : PFOLD), fIn = FD[0], fOut = FD[1];
    for (const [a, b, sd] of wings) {
      const gIn = 0.1 + Math.sin(T * 1.2 + c.z) * 0.035, gOut = -0.04 + Math.sin(T * 1.2 + c.z - 0.4) * 0.03;
      let inZ = w * amp + gIn * A.gl * (1 - flap), outZ = wOut * amp * 0.65 + gOut * A.gl * (1 - flap);
      inZ = inZ * (1 - A.dv * 0.6) + 0.05 * A.dv; outZ = outZ * (1 - A.dv * 0.5) - 0.25 * A.dv;
      const sweep = A.dv * 0.75 - A.ldk * 0.15, sweepO = A.dv * 0.7;
      set(a, fIn[0] * fold, sd * (fIn[1] * fold + sweep * ak), sd * (fIn[2] * fold + inZ * ak));
      set(b, fOut[0] * fold, sd * (fOut[1] * fold + sweepO * ak), sd * (fOut[2] * fold + outZ * ak));
    }
    // 脚：空中は後ろにたたむ／ホバリングは下に垂らす／着地前は前へ突き出す（ブレーキ）／離陸の瞬間は地面を蹴る
    const legAir = 1.15 * (1 - A.hv) * (1 - A.ldk) + 0.25 * A.hv - 0.75 * A.ldk + (A.tk > 0.7 ? -0.6 * (A.tk - 0.7) / 0.4 : 0);
    if (M.flegs) M.flegs.forEach((b, i) => { const walk = Math.sin(A.ph + i * Math.PI) * Math.min(1, spd / Math.max(0.4, s.spd[0] * 0.8)) * 0.55; put(b, walk * fold + legAir * ak); });
    if (isDragon && M.legs) for (const L of M.legs) { if (L.u < n) Rr[L.u * 3] = Rr[L.u * 3] * fold + legAir * 0.55 * ak; if (L.l != null && L.l < n) Rr[L.l * 3] = Rr[L.l * 3] * fold + (0.4 + 0.3 * A.ldk) * ak; }
    // 首と頭が先に曲がる方向を向き、胴体と翼、最後に尾が遅れてバランスを取る
    if (ak > 0.02) {
      if (M.neck && M.neck.length) for (const b of M.neck) set(b, -A.pit * 0.45 / M.neck.length, (A.turn || 0) * 0.3 * ak / M.neck.length, -A.bank * 0.3 / M.neck.length);
      if (M.head != null) set(M.head, -A.pit * 0.3, (A.turn || 0) * 0.12 * ak, -A.bank * 0.25);
      if (M.tail) M.tail.forEach((b, i) => set(b, A.pit * 0.2 + w * amp * 0.06, -(A.turn || 0) * 0.22 * ak * (i + 1) / M.tail.length, A.bank * 0.15));
    }
    if (A.dv > 0.45 && (c.dist2 ?? 0) < 90 * 90 && Math.random() < 0.7) this.windTrail(c, span); // 急降下：翼の先から風の筋
  }
  // 地面・水面の材質（風圧で舞うもの）
  surfAt(x, z, gy) { const W = G.world, wy = W.waterY(x, z); if (W.groundH(x, z) < wy - 0.3 && gy <= wy + 0.2) return 'water'; const b = W.biomeAt(x, z); return b === B.SNOW ? 'snow' : b === B.BEACH ? 'sand' : b === B.GRASS || b === B.FOREST || b === B.SWAMP ? 'grass' : 'dirt'; }
  // 打ち下ろし1回ごと：低い「バサッ！」と、低空なら足元の砂煙・草・水しぶき
  flapEvent(c, sc, span, flap, hAG, gy) {
    const pp = G.player && G.player.pos; if (!pp) return; const d = Math.hypot(c.x - pp.x, c.z - pp.z);
    const mine = c.rider === G.code, nowP = performance.now(); if (!mine && (d > 80 || nowP - (this.flapSnd || 0) < 150)) { /* v10.1：野生の群れの羽ばたき音は間引く（音の部品を作りすぎて引っかかる） */ } else if (G.audio && G.audio.play3d) { this.flapSnd = nowP; G.audio.play3d('flap', c.x, c.y, c.z, Math.min(1.3, 0.3 + span * 0.08) * flap * (mine ? 1.2 : 1), clamp(1.9 / Math.sqrt(span), 0.4, 1.6)); }
    if (hAG < 8 && d < 80) this.downwash(c, span, gy, (1 - hAG / 8) * flap, 1);
    if (span > 8 && hAG < 6 && d < 40) G.game.shake = Math.max(G.game.shake || 0, 0.12 * (1 - d / 40));
  }
  downwash(c, span, gy, k, mul) {
    const surf = this.surfAt(c.x, c.z, gy), y0 = Math.max(gy, surf === 'water' ? G.world.waterY(c.x, c.z) : gy) + 0.1, n = Math.round(Math.min(16, 3 + span * 1.3) * k * mul * (G.settings && G.settings.lite ? 0.4 : G.input && G.input.touch ? 0.6 : 1));
    const C = { water: [0.86, 0.93, 1], snow: [0.95, 0.97, 1], sand: [0.78, 0.7, 0.52], grass: [0.42, 0.55, 0.28], dirt: [0.52, 0.46, 0.38] }[surf], r0 = span * 0.35;
    for (let i = 0; i < n; i++) { const a = Math.random() * TAU, r = r0 * (0.3 + Math.random() * 0.7), sp = 2 + span * 0.5; G.fx.p(c.x + Math.cos(a) * r, y0, c.z + Math.sin(a) * r, Math.cos(a) * sp * rnd(0.6, 1.2), surf === 'water' ? rnd(1.5, 3.5) : rnd(0.3, 1.2), Math.sin(a) * sp * rnd(0.6, 1.2), rnd(0.6, 1.2), C, surf === 'water' ? 0.55 : 0.35, rnd(0.35, 0.8) * (0.6 + span * 0.08), false, surf === 'water' ? 3 : 0.4); }
  }
  // 離陸（地面を蹴って砂煙）・着地（ドスン＋砂煙）
  flightBurst(c, sc, span, gy, hAG, kind) {
    const pp = G.player && G.player.pos; if (!pp || Math.hypot(c.x - pp.x, c.z - pp.z) > 90) return;
    this.downwash(c, span, gy, 1, kind === 'takeoff' ? 1.6 : 1.2);
    if (kind === 'land' && G.audio && G.audio.play3d) G.audio.play3d('stomp', c.x, c.y, c.z, Math.min(1, 0.25 + span * 0.05), clamp(1.6 / Math.sqrt(span), 0.5, 1.4));
  }
  windTrail(c, span) {
    const f = [Math.sin(c.ry), Math.cos(c.ry)], r = [Math.cos(c.ry), -Math.sin(c.ry)], sp = c.spdNow || 10;
    for (const sd of [-1, 1]) G.fx.p(c.x + r[0] * span * 0.48 * sd - f[0] * 0.3, c.y + 0.4, c.z + r[1] * span * 0.48 * sd - f[1] * 0.3, -f[0] * sp * 0.25, 0, -f[1] * sp * 0.25, 0.32, [0.88, 0.94, 1], 0.38, 0.22 + span * 0.02, true, 0);
  }
  // v12：足踏み威嚇の一撃（前足の下に砂ぼこり・近くでは地面が揺れる）
  hoofDust(c, m, sc, L) {
    if (!G.player) return; const o = m.bones[L.u].o, cy = Math.cos(c.ry), sy = Math.sin(c.ry), x = c.x + o[0] * sc * cy + o[2] * sc * sy, z = c.z - o[0] * sc * sy + o[2] * sc * cy, gy = G.world.groundH(x, z), sz = sx(c).r * sc;
    for (let k = 0; k < 7; k++) G.fx.p(x + rnd(-0.3, 0.3) * sz, gy + 0.15, z + rnd(-0.3, 0.3) * sz, rnd(-1.6, 1.6), rnd(0.4, 1.3), rnd(-1.6, 1.6), rnd(0.8, 1.4), [0.55, 0.49, 0.41], 0.32, rnd(0.45, 0.8) * (0.5 + sz * 0.3), false, 0.5);
    const pp = G.player.pos, d = Math.hypot(x - pp.x, z - pp.z); if (d < 25) G.game.shake = Math.max(G.game.shake || 0, 0.08 * (1 - d / 25) * Math.min(2, sz));
    if (d < 110 && G.audio && G.audio.play3d) G.audio.play3d('stomp', x, gy, z, Math.min(1.1, 0.5 + sz * 0.2), clamp(1.3 / Math.sqrt(sz), 0.5, 1.3));
  }
  drawCr(R, c, m, o) { if (c.glbOn) this.glbRender(R, c, o); else R.drawSkinned(m.mesh, c.mat, c.rig.mats, o); }
  // ===== v12.7：読み込んだモデル（.glb）：状態に合ったクリップをなめらかに切り替えて再生し、その上から足のIK・首と頭の注視を足す =====
  glbPrepare(c, gm, dt, dd) {
    const s = sx(c), sc = this.scaleOf(c), A = c.anim, cfg = gm.cfg; const mx = c.mixer && c.mixer.m === gm ? c.mixer : (c.mixer = new Mixer(gm));
    const spd = c.spdNow || 0; let want = 'idle', speed = 1, loop = true, fade = 0.3;
    if (c.dead) { want = 'die'; loop = false; fade = 0.2; } else if (c.ko || c.sleeping) want = 'sleep';
    else if (c.atkT > 0) { want = 'attack'; loop = false; fade = 0.12; } else if (c.roarT > 0 || (c.warnOn && (c.warnS === 0 || c.warnS === 4))) { want = 'roar'; loop = false; fade = 0.2; }
    else if (c.eating) want = 'eat'; else if (c.swimming) want = 'swim';
    else if (spd > s.spd[0] * 1.35) { want = 'run'; speed = spd / (cfg.runSpeed || s.spd[1]); } else if (spd > 0.3) { want = 'walk'; speed = spd / (cfg.walkSpeed || s.spd[0]); }
    const FB = { run: ['run', 'walk', 'idle'], walk: ['walk', 'idle'], attack: ['attack', 'bite', 'roar', 'idle'], roar: ['roar', 'attack', 'idle'], eat: ['eat', 'idle'], sleep: ['sleep', 'rest', 'idle'], swim: ['swim', 'walk', 'idle'], die: ['die', 'death', 'dead'], idle: ['idle', 'walk'] };
    let name = null; for (const k of FB[want]) { name = gm.clipName(k); if (name) break; } if (!name && want !== 'die') name = gm.clips.keys().next().value || null;
    const atkNew = c.atkT > (A.gAtk || 0) + 0.01; A.gAtk = c.atkT; const sp2 = clamp(speed, 0.35, 2.5);
    if (name) mx.play(name, fade, { loop, speed: sp2, restart: want === 'attack' && atkNew }); if (want === 'walk' || want === 'run') mx.setSpeed(sp2);
    mx.update(Math.min(dt, 0.1));
    // 体の行列：地面の傾きに合わせ、モデルの一番下を地面に。死んだ時の倒れるクリップが無ければ、倒れる物理で横倒しにする
    const H = (gm.bmax[1] - gm.bmin[1]) || 1, fit = (cfg.scale || s.h / H) * sc, noDie = !gm.clipName('die') && !gm.clipName('death'), roll = (c.dead || c.ko) && noDie && A.rag ? A.rag.side * A.rag.th : 0;
    const M = c.glbMat || (c.glbMat = new Float32Array(16)); m4Compose(M, c.x, c.y + (A.dy || 0), c.z, -(A.pitch || 0), c.ry, (A.sroll || 0) + roll, fit);
    const ry = (cfg.rotY || 0) * Math.PI / 180; if (ry) { const cs = Math.cos(ry), sn = Math.sin(ry); for (let k = 0; k < 3; k++) { const a = M[k], b = M[8 + k]; M[k] = a * cs - b * sn; M[8 + k] = a * sn + b * cs; } }
    const oy = -gm.bmin[1] + (cfg.y || 0) / fit; M[12] += M[4] * oy; M[13] += M[5] * oy; M[14] += M[6] * oy;
    // 足のIK（近くで、地上を歩いている時）
    if (!gm._legs) gm._legs = (cfg.legs || []).map(L => L.map(nm => gm.node(nm))).filter(L => L.length === 3 && L.every(i => i >= 0));
    if (gm._legs.length && dd < 3600 && !c.dead && !c.ko && !c.swimming && !c.flying && c.area === 's') {
      const wp = (p) => [M[0] * p[0] + M[4] * p[1] + M[8] * p[2] + M[12], M[1] * p[0] + M[5] * p[1] + M[9] * p[2] + M[13], M[2] * p[0] + M[6] * p[1] + M[10] * p[2] + M[14]];
      const ik = A.gik || (A.gik = []); let minD = 0; const feet = gm._legs.map((L, li) => { const f = wp(mx.pos(L[2])), gh = G.world.groundH(f[0], f[2]); ik[li] = (ik[li] ?? 0) + (gh - c.y - (ik[li] ?? 0)) * Math.min(1, dt * 10); if (ik[li] < minD) minD = ik[li]; return f; });
      const a0 = mx.pos(gm._legs[0][0]), b0 = mx.pos(gm._legs[0][1]), c0 = mx.pos(gm._legs[0][2]), Lg = (Math.hypot(a0[0] - b0[0], a0[1] - b0[1], a0[2] - b0[2]) + Math.hypot(b0[0] - c0[0], b0[1] - c0[1], b0[2] - c0[2])) * fit;
      const drop = Math.max(minD, -0.35 * Lg); M[13] += drop; const inv = this._gInv || (this._gInv = new Float32Array(16)); m4Invert(inv, M);
      gm._legs.forEach((L, li) => { const f = feet[li], ty = f[1] + Math.min(0.45 * Lg, ik[li] - drop) + drop; const t = [f[0], ty, f[2]];
        const tm = [inv[0] * t[0] + inv[4] * t[1] + inv[8] * t[2] + inv[12], inv[1] * t[0] + inv[5] * t[1] + inv[9] * t[2] + inv[13], inv[2] * t[0] + inv[6] * t[1] + inv[10] * t[2] + inv[14]]; twoBoneIK(mx, L[0], L[1], L[2], tm); });
    }
    // 首と頭を見ている相手へ（左右と上下。首に少しずつ、頭に残りを）
    if (gm._head == null) { gm._head = gm.node(cfg.head || ['Head', 'head']); if (gm._head < 0) for (const [k, v] of gm.byName) if (/head/i.test(k) && !/end|top|nub/i.test(k)) { gm._head = v; break; }
      gm._neck = (cfg.neck || []).map(n => gm.node(n)).filter(i => i >= 0); if (!gm._neck.length) for (const [k, v] of gm.byName) if (/neck/i.test(k) && !/end|nub/i.test(k) && gm._neck.length < 3) gm._neck.push(v); gm._neck.sort((a, b) => gm.order.indexOf(a) - gm.order.indexOf(b)); }
    const yaw = clamp(A.look || 0, -1, 1), pit = A.lookP || 0; if (!c.dead && !c.ko && gm._head >= 0 && (Math.abs(yaw) > 0.01 || Math.abs(pit) > 0.01)) {
      const rx = Math.cos(-ry), rz = -Math.sin(-ry), nn = gm._neck.length; const turn = (i, k) => { const q1 = qAxis(0, 1, 0, yaw * k), q2 = qAxis(rx, 0, rz, -pit * k); const q = new Float32Array(4); const a = q1, b = q2; q[0] = a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1]; q[1] = a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0]; q[2] = a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3]; q[3] = a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]; mx.addGlobalRot(i, q); mx.globals(); };
      for (const i of gm._neck) turn(i, 0.6 / nn); turn(gm._head, nn ? 0.4 : 1); }
    mx.jointMatrices(); c.glbOn = true;
  }
  glbRender(R, c, o) {
    const mx = c.mixer, gm = mx && mx.m; if (!gm || !c.glbMat) return; const tmp = this._gm || (this._gm = new Float32Array(16));
    for (const P of gm.prims) { let model = c.glbMat; if (!P.skinned) { m4Mul(tmp, c.glbMat, mx.glob.subarray(P.node * 16, P.node * 16 + 16)); model = tmp; } R.drawGLB(P, model, mx.J, gm.joints.length, gm, o); }
  }
  // ===== v12.7：倒れる物理（ラグドールの代わりの軽い剛体計算） =====
  ragStart(c, A, s, sc) {
    // 倒れる向き：近くの攻撃者（自分・仲間）から遠ざかる側へ。いなければ斜面の下側、それもなければ個体ごとに決まった側
    let side = hid(c.id) & 1 ? 1 : -1; const P = G.player && !G.player.dead ? G.player.pos : null;
    if (P && Math.hypot(P.x - c.x, P.z - c.z) < 40) { const rx = Math.cos(c.ry), rz = -Math.sin(c.ry); side = (P.x - c.x) * rx + (P.z - c.z) * rz > 0 ? 1 : -1; }
    else if (Math.abs(A.sroll || 0) > 0.04) side = A.sroll > 0 ? -1 : 1;
    return { th: (A.dn || 0) > 0.5 ? Math.PI / 2 : 0.03, w: 0.25 + Math.random() * 0.2, side, wob: 0, wobT: 9, hit: (A.dn || 0) > 0.5, imp: (A.dn || 0) > 0.5, bounce: 0 };
  }
  ragStep(c, Rg, s, sc, dt) {
    const H = Math.max(0.5, s.h * sc), g = 9.8 / (H * 0.75); dt = Math.min(dt, 0.05);
    if (!Rg.hit) { // 倒れはじめはゆっくり、傾くほど速く（倒立振子）
      for (let i = 0; i < 4; i++) { const h = dt / 4; Rg.w += g * Math.sin(Rg.th + 0.12) * h; Rg.th += Rg.w * h;
        if (Rg.th >= Math.PI / 2) { Rg.th = Math.PI / 2; Rg.w = -Rg.w * (Rg.bounce ? 0.12 : 0.26); Rg.bounce++; Rg.wobT = 0;
          if (!Rg.imp) { Rg.imp = true; this.fallImpact(c, s, sc); }
          if (Math.abs(Rg.w) < 0.35 || Rg.bounce > 2) { Rg.hit = true; Rg.w = 0; break; } } }
    } else Rg.th += (Math.PI / 2 - Rg.th) * Math.min(1, dt * 6);
    Rg.wobT += dt; const f = 9 / Math.sqrt(H); Rg.wob = Rg.wobT < 2.5 ? Math.exp(-Rg.wobT * 3.2) * Math.sin(Rg.wobT * f) : 0;
  }
  fallImpact(c, s, sc) { // 地面に当たった瞬間：体の長さに沿って土ぼこり・地響き・音
    const sz = s.r * sc; if (!G.player || (c.dist2 ?? 1e9) > 140 * 140) return; const fx = Math.sin(c.ry), fz = Math.cos(c.ry), gy = G.world.groundH(c.x, c.z);
    const n = Math.min(26, 6 + sz * 6); for (let k = 0; k < n; k++) { const t = rnd(-1, 1) * sz; G.fx.p(c.x + fx * t + rnd(-0.5, 0.5) * sz * 0.5, gy + 0.2, c.z + fz * t + rnd(-0.5, 0.5) * sz * 0.5, rnd(-1.8, 1.8), rnd(0.5, 1.8), rnd(-1.8, 1.8), rnd(1.0, 2.0), [0.53, 0.48, 0.41], 0.35, rnd(0.5, 1.1) * (0.5 + sz * 0.35), false, 0.45); }
    const d = Math.sqrt(c.dist2 || 0); if (sz > 0.9 && d < 60) G.game.shake = Math.max(G.game.shake || 0, Math.min(0.6, sz * 0.14) * (1 - d / 60));
    if (G.audio && G.audio.play3d) G.audio.play3d('stomp', c.x, gy, c.z, Math.min(1.3, 0.55 + sz * 0.2), clamp(1.1 / Math.sqrt(sz + 0.2), 0.35, 1.2));
  }
  // ===== v12.7：尾の当たり判定：木・岩に当たると曲がって避け、地面にめり込まないよう持ち上がる。勢いよく当たった木は揺れる =====
  tailCollide(c, m, dt) {
    const M = m.meta.map || {}, T = M.tail; if (!T || !T.length || c.flying || c.swimming || c.area !== 's') return;
    const A = c.anim, rig = c.rig, W = G.world, sc = this.scaleOf(c), s = sx(c), n = T.length, mt = c.mat, mats = rig.mats;
    const tp = A.tailP || (A.tailP = new Float32Array(n * 2)), wy = A.tailW || (A.tailW = new Float32Array(n * 2)); wy.fill(0);
    const wp = (b, out) => { const o = b * 16, x = mats[o + 12], y = mats[o + 13], z = mats[o + 14]; out[0] = mt[0] * x + mt[4] * y + mt[8] * z + mt[12]; out[1] = mt[1] * x + mt[5] * y + mt[9] * z + mt[13]; out[2] = mt[2] * x + mt[6] * y + mt[10] * z + mt[14]; return out; };
    const P0 = this._tp0 || (this._tp0 = [0, 0, 0]), P1 = this._tp1 || (this._tp1 = [0, 0, 0]);
    wp(T[0], P0); const reach = Math.hypot(P0[0] - c.x, P0[2] - c.z) + (m.p.tl || 0.3) * sc * 1.4 + 1;
    const obs = W.nodesNear(c.x, c.z, reach + 2.5); const busy = obs.length || tp.some(v => Math.abs(v) > 0.005); if (!busy && !(A.pitch < -0.12)) return;
    const negX = [-Math.cos(c.ry), 0, Math.sin(c.ry)], whip = Math.abs(A.turn || 0) > 1.2 || (c.atkK === 1 && c.atkT > 0);
    for (let i = 0; i < n; i++) {
      const b = T[i]; wp(b, P0); if (i + 1 < n) wp(T[i + 1], P1); else { const o = b * 16, L = Math.hypot(...m.bones[b].o) * sc || 0.3; P1[0] = P0[0] - (mt[0] * mats[o + 8] + mt[4] * mats[o + 9] + mt[8] * mats[o + 10]) * L / sc; P1[1] = P0[1] - (mt[1] * mats[o + 8] + mt[5] * mats[o + 9] + mt[9] * mats[o + 10]) * L / sc; P1[2] = P0[2] - (mt[2] * mats[o + 8] + mt[6] * mats[o + 9] + mt[10] * mats[o + 10]) * L / sc; }
      const seg = Math.max(0.15, Math.hypot(P1[0] - P0[0], P1[2] - P0[2])), tr = Math.max(0.06, (m.p.bw || s.r * 0.4) * sc * 0.35 * (1 - i / n * 0.65));
      for (const o of obs) { const nr = NODE[o.t].r * o.s; if (nr <= 0 || P1[1] > o.y + NODE[o.t].h * o.s * 2) continue; const dx = P1[0] - o.x, dz = P1[2] - o.z, d = Math.hypot(dx, dz), mn = nr + tr; if (d >= mn) continue;
        const sgn = (dx * negX[0] + dz * negX[2]) >= 0 ? 1 : -1; wy[i * 2] += sgn * Math.min(0.9, (mn - d) / seg * 1.1);
        if (whip && !(o.shkT > G.t) && NODE[o.t].kind === 'tree') { o.shkT = G.t + 1.2; W.shakeNode && W.shakeNode(o, -dx, -dz, 0.04 + Math.min(0.08, s.r * sc * 0.03)); } }
      const gh = W.groundH(P1[0], P1[2]); if (P1[1] < gh + tr * 0.8) wy[i * 2 + 1] = Math.min(0.8, (gh + tr * 0.8 - P1[1]) / seg);
    }
    let any = false; for (let i = 0; i < n * 2; i++) { const w = clamp(wy[i], -0.9, 0.9); tp[i] += (w - tp[i]) * Math.min(1, dt * (Math.abs(w) > Math.abs(tp[i]) ? 14 : 3.5)); if (Math.abs(tp[i]) > 0.002) any = true; }
    if (!any) return; const R = rig.rot; for (let i = 0; i < n; i++) { R[T[i] * 3 + 1] += tp[i * 2]; R[T[i] * 3] += tp[i * 2 + 1]; } rig.compute();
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
export const CARRY = { ptera: 0.5, argent: 1.2, quetz: 1.3, pela: 0.35, tape: 0.45, griffin: 1.0, snowowl: 0.75, wyv_fire: 1.0, wyv_light: 1.0, wyv_poison: 1.0 }; // v12.1：アルゲンはアンキロサウルスくらいまで運べる。v12.2：タペヤラ・ワイバーンも（味方プレイヤーもつかめる） // ×飛行生物の大きさ
// 恐竜の3Dモデル（メッシュ・骨・模様）を作る。ゲーム内とタイトル画面で共用（v8）
export function creatureModel(R, sp, col, sad = false, detail = 1) {
  const r = withDetail(detail || 1, () => buildCreature(sp, col, { saddle: sad, herb: SPECIES[sp].diet === 'herb' })); const pt = PATTERN[sp];
      let pat = null;
      if (pt && pt[0]) { const base = col[0], acc = col[2]; const pc = pt[3] === 'accent' ? acc : pt[3] === 'light' ? shade(base, 1.55) : shade(base, 0.5); pat = [pt[0], pt[1], pt[2], hexToRgb(pc)]; }
      const P = r.p || {};
      const chit = r.shape === 'spider' || r.shape === 'scorpion', soft = P.fur || P.fluffy || r.shape === 'human' || r.shape === 'ape';
      const sf = clamp(1 / (Math.max(0.3, P.hip || P.bl || 1) * 0.022), 8, 72) * (r.shape === 'fish' ? 1.6 : P.feathers ? 1.4 : 1);
      const skin = chit || r.shape === 'human' || r.shape === 'ape' ? null : soft || r.shape === 'mammal' ? [sf, 0.6, 0.12, 0.04] : [sf, P.osteo || P.armor || P.croc ? 1.25 : 0.85, P.osteo || P.croc ? 0.22 : 0.15, r.shape === 'fish' || r.shape === 'marine' ? 0.5 : 0.18];
  return { mesh: R.mesh(r.geo), bones: r.bones, meta: r.meta, shape: r.shape, p: P, pat, skin, fur: !!(P.feathers || P.plumage || P.fluffy || P.fur || P.wool || r.shape === 'mammal' || r.shape === 'flyer'), spec: chit ? 0.55 : soft || P.feathers ? 0.06 : r.shape === 'fish' || r.shape === 'marine' ? 0.6 : 0.2 };
}
export const ALPHAS = { raptor: 2, carno: 1, rex: 2, allo: 1, spino: 1, giga: 1, saber: 1, direwolf: 2, sarco: 1, mega: 2, mosa: 1, thyla: 1, bary: 1, yuty: 1, dunkle: 1, acro: 1, cerato: 1, deinon: 2, andrew: 1, krono: 1 };
// 地域の危なさ（0：平地・海岸 … 3：雪山・火山）。アルファの出やすさに使う
const DANGER = { beach: 0, grass: 0, hills: 0, ocean: 1, river: 1, forest: 1, swamp: 2, redwood: 2, mountain: 2, snow: 3, volcano: 3, abyss: 3 };
const ALPHA_P = [0, 0.004, 0.012, 0.022];
// v11：危険度ランク（1：南の海岸・草原 … 5：ワイバーンの谷・深海・孤島）。外周の島の地域キーもここで決める
const RANK = { beach: 1, grass: 1, hills: 2, river: 2, forest: 2, ocean: 2, swamp: 3, redwood: 3, cave: 3, mountain: 4, snow: 4, volcano: 4, abyss: 5 };
const LV_BAND = [null, [1, 30], [15, 60], [30, 100], [60, 150], [100, 150]];
const SURP = 0.04; // 驚きの高レベルが混ざる確率（3〜5%）
// 種ごとの「本来のランク」。これより低いランクの場所には出にくい
const SP_RANK = { dodo: 1, parasaur: 1, trike: 1, ptera: 1, dilo: 1, galli: 1, lystro: 1, moschops: 1, compy: 1, dimorph: 1, otter: 1, pela: 1, ovis: 1, equus: 1, diplo: 1, castor: 1, megalo: 1, ichthy: 1, paracer: 1,
  stego: 2, iguano: 2, raptor: 2, theri: 2, sarco: 2, pachy: 2, bronto: 2, mega: 2,
  carno: 3, thyla: 3, bary: 3, megather: 3, argent: 3, snowowl: 3, griffin: 4, kapro: 3, spino: 3, kentro: 3, daeodon: 3, tape: 3, scorp: 3, spider: 3, bat: 3, megalania: 3, arthro: 3, dunkle: 3,
  rex: 4, yuty: 4, mammoth: 4, direwolf: 4, ankylo: 4, doed: 4, quetz: 4, saber: 4, rhino: 4, allo: 4, plesio: 4, basilo: 4,
  giga: 5, mosa: 5, wyv_fire: 5, wyv_light: 5, wyv_poison: 5,
  ovirap: 1, proto: 1, phiomia: 1, rhampho: 1, maia: 2, gastor: 2, pachyrh: 2, styraco: 2, chalico: 2, hyaeno: 2, troodon: 2, terator: 2, helico: 2, // v11.7
  cerato: 3, deinon: 3, dimetro: 3, saurope: 3, brachio: 3, acro: 4, andrew: 4, direbear: 4, krono: 4 };
const DFOLD = [[0, 1.1, 0.5], [0, 1.5, -0.6]], PFOLD = [[0, 0.9, -0.9], [0, 1.2, 0]], BFOLD = [[0, 1.45, -0.15], [0, 1.5, 0.2]]; // 鳥は翼を背中に沿ってたたむ // 地上で翼をたたんだ形（ワイバーン／翼竜・鳥）
const SPN = { min: 25, max: 130, near: 130, despawn: 180, safe: 30, per: 18, perLite: 15, ocean: 6, world: 80 }; // v9：湧きの範囲（m）と上限（v11.4：画質に合わせて spnCfg で広げる）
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
  const person = rig.n >= 20 && !opts.ape;
  if (person) humanStride(rig, ph, amp, T, dt, opts, cr, hold, 1 - Math.max(si, swm, ko, opts.hang ? 1 : 0));
  else {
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
  }
  // 持つ・攻撃・構え
  R[6 * 3] += -0.35 * hold; R[7 * 3] += -0.6 * hold;
  // 指：普段は力を抜いて少し丸め、物を持つと握り込む（右手 14/15、左手 12/13）
  if (rig.n >= 16) {
    const fist = opts.fist ? 1 : 0, relax = 0.19 + amp*.37 + Math.sin(T * 0.7) * 0.03, gR = Math.max(hold * 0.85, fist * 1.25, relax), gL = Math.max(fist * 1.25, relax + (opts.twoHand ? hold * 0.9 : 0));
    R[14 * 3 + 2] += gR; R[15 * 3 + 1] += -0.55 * Math.min(1, gR); R[15 * 3 + 2] += 0.3 * Math.min(1, gR);
    R[12 * 3 + 2] += -gL; R[13 * 3 + 1] += 0.55 * Math.min(1, gL); R[13 * 3 + 2] += -0.3 * Math.min(1, gL);
  }
  if (opts.swing != null && opts.swing > 0) { const [sh, sp, el, tw, ln] = swingPose(opts.swing); set(6, sh, 0, -0.1 + sp); set(7, el); set(1, ln, tw); set(2, -ln * 0.4, -tw * 0.3); set(4, -0.25 * Math.abs(tw), 0, 0.12); set(0, ln * 0.3, tw * 0.4); }
  else if (atk > 0) { set(6, -1.6 * atk - (opts.aim ? 0 : 0.4 * (1 - atk)), 0, -0.1); set(7, -0.5 * atk); set(1, 0.05 * atk, -0.35 * atk); }
  if (aim > 0.01) { R[18] = lerp(R[18], -1.45, aim); R[21] = lerp(R[21], 0, aim); R[12] = lerp(R[12], -1.3, aim); R[14] = lerp(R[14], -0.5, aim); }
  // v12.2：飛行恐竜につかまれて吊られている：片手で上の脚をつかみ、もう片手で武器を構える。脚はぶら下がり、羽ばたき・旋回で体が揺れる
  const hg = sm('_hg', opts.hang ? 1 : 0, 6);
  if (hg > 0.01) { const w1 = Math.sin(T * 1.3), w2 = Math.sin(T * 0.9 + 1); R[12] = lerp(R[12], -2.8, hg); R[13] = lerp(R[13], 0, hg); R[14] = lerp(R[14], 0.15, hg); R[15] = lerp(R[15], -0.2, hg);
    if (aim < 0.5) R[18] = lerp(R[18], hold > 0.5 ? -0.9 : -0.3, hg);
    set(8, (0.2 + w1 * 0.1) * hg); set(10, (0.08 - w1 * 0.1) * hg); set(9, 0.35 * hg); set(11, 0.25 * hg); set(0, (w2 * 0.05) * hg, 0, (w1 * 0.06 + (opts.swayR || 0)) * hg); }
  // 泳ぐ
  if (swm > 0.01) { set(1, 0.9 * swm); set(8, (0.3 + s * 0.5) * swm); set(10, (0.3 - s * 0.5) * swm); set(4, (-2.4 + Math.sin(T * 3) * 0.5) * swm); set(6, (-2.4 - Math.sin(T * 3) * 0.5) * swm); }
  // 座る（騎乗）
  if (si > 0.01) { R[24] = lerp(R[24], -1.4, si); R[30] = lerp(R[30], -1.4, si); R[27] = lerp(R[27], 1.3, si); R[33] = lerp(R[33], 1.3, si); R[26] = lerp(R[26], 0.4, si); R[32] = lerp(R[32], -0.4, si); }
  // しゃがむ
  if (!person && cr > 0.01) { set(8, -0.9 * cr); set(10, -0.9 * cr); set(9, 1.4 * cr); set(11, 1.4 * cr); set(1, 0.35 * cr); O[1] += -0.35 * cr; }
  // v11：口笛（左手を口もとへ）
  { const wh = sm('_wh', opts.wh ? 1 : 0, 14); if (wh > 0.01) { set(4, -2.05 * wh, 0.35 * wh, 0.35 * wh); set(5, -2.2 * wh); set(2, -0.12 * wh, 0, 0); } }
  // 気絶
  if (ko > 0.01) { R[0] = lerp(R[0], -1.5, ko); O[1] += -0.75 * ko; }
}
