import {touchCapture,captureTarget} from './capture.js';
import {BASE_SPRINT} from './pursuit.js';
import {walkBody,canStep} from './passage.js';
import { humanCycle } from './motion.js';
// プレイヤー：サバイバルステータス・移動・採取・戦闘・クラフト・騎乗
import { G } from './state.js';
import { ABIL, crWeight, spdMul, riderSpecial, shoulderInsul } from './abilities.js';
import { rideMove } from './rideAtk.js';
import { ITEMS, item, RECIPES, SLOTS, STARTER_ENGRAMS, ENGRAMS, PREREQ, STATIONS } from './data/items.js';
import { SPECIES, calcStats, speeds, weightMul } from './data/species.js';
import { clamp, lerp, rnd, rndi, angDiff, pick } from './engine/math.js';
import { SEA, NODE, B, biomeKey, inAbyssW, BOUND } from './world.js';
import * as Inv from './inventory.js';
import { CF } from './caveGen.js';
export const INV_SLOTS = 80; // v10：所持品の枠の数

export const xpNeed = (L) => Math.round(8 * Math.pow(L, 1.7) + 20);
export const epFor = (L) => 8 + Math.floor(L / 10) * 4;
export const MAX_LV = 150;
// v11：ダウン（瀕死）。出血で死ぬまでの秒数・仲間の蘇生にかかる秒数・その場で即死する原因
export const DOWN_T = 60, REV_T = 4.5;
const INSTANT = new Set(['溶岩', '落下', '溺れ', '水圧', '飢え', '脱水', '寒さ', '暑さ']); // v11：150まで
export const PSTAT = { hp: ['体力', 10], st: ['スタミナ', 10], o2: ['酸素', 20], fd: ['食料', 10], wa: ['水分', 10], wt: ['重量', 10], me: ['近接攻撃', 5], sp: ['移動速度', 2], fo: ['不屈', 2], cr: ['クラフトスキル', 10] };

const YIELD = {
  tree: { hand: { thatch: [1, 2], wood: [0, 1] }, pick: { thatch: [3, 5], wood: [0, 1] }, axe: { wood: [3, 5], thatch: [0, 1] }, sickle: { thatch: [2, 3] } },
  bush: { hand: { _berry: [2, 4], fiber: [1, 3] }, sickle: { fiber: [8, 12], _berry: [1, 2] } },
  fiber: { hand: { fiber: [3, 6] }, sickle: { fiber: [10, 16] } },
  rock: { hand: { stone: [0, 1] }, pick: { flint: [2, 4], stone: [0, 1] }, axe: { stone: [3, 5], flint: [0, 1] } },
  metal: { hand: { stone: [0, 1] }, pick: { metal: [2, 4], stone: [0, 1] }, axe: { stone: [2, 4] } },
  obsidian: { hand: {}, pick: { obsidian: [1, 2], stone: [0, 1] }, axe: { stone: [1, 2] } },
  crystal: { hand: {}, pick: { crystal: [1, 2] }, axe: { stone: [1, 2] } },
  oil: { hand: {}, pick: { oil: [1, 2], stone: [0, 1] }, axe: { stone: [1, 2] } },
  pebble: { hand: { stone: [1, 3], flint: [0, 1] } },
  abyssite: { hand: {}, pick: { abyssite: [1, 2], obsidian: [0, 1], crystal: [0, 1] }, axe: { stone: [1, 2] } },
};
function berryFor(bk) {
  const t = bk === 'swamp' ? ['narco', 'narco', 'stim', 'stim', 'mejo', 'tinto'] : ['mejo', 'mejo', 'mejo', 'tinto', 'tinto', 'amar', 'azul', 'narco', 'stim'];
  return pick(t);
}
export function nodeYield(n, hv, mult) {
  const kind = NODE[n.t].kind, tab = YIELD[kind]; if (!tab) return [];
  const y = tab[hv] || (hv === 'sickle' ? tab.hand : tab.hand) || {}; const out = [], big = NODE[n.t].big || 1;
  for (const [id, [a, b]] of Object.entries(y)) {
    let q = rnd(a, b + 0.99) * mult * big * G.HARVEST_MULT; q = Math.floor(q + Math.random() * 0.5);
    if (q <= 0) continue;
    if (id === '_berry') { const bk = biomeKey(G.world.biomeAt(n.x, n.z)); for (let k = 0; k < q; k++) out.push([berryFor(bk), 1]); } else out.push([id, q]);
    if ((kind === 'rock' || kind === 'pebble') && id === 'stone' && Math.random() < 0.35 && biomeKey(G.world.biomeAt(n.x, n.z)) === 'beach') out.push(['salt', 1]); // 海岸の岩から保存塩
  }
  return out;
}

// v11.9：重力のある弾を、ねらった点に届かせる初速（届かない遠さなら45°で最大まで飛ばす）
export function ballistic(o, tp, v, g) { const dx = tp.x - o.x, dy = tp.y - o.y, dz = tp.z - o.z, d = Math.hypot(dx, dz) || 0.001; const v2 = v * v, disc = v2 * v2 - g * (g * d * d + 2 * dy * v2);
  const ang = disc >= 0 ? Math.atan((v2 - Math.sqrt(disc)) / (g * d)) : Math.PI / 4, c = Math.cos(ang); return [dx / d * v * c, v * Math.sin(ang), dz / d * v * c]; }
export class Player {
  constructor() {
    this.name = 'サバイバー'; this.look = null; this.lvl = 1; this.xp = 0; this.pts = 0; this.ep = 6;
    this.sl = { hp: 0, st: 0, o2: 0, fd: 0, wa: 0, wt: 0, me: 0, sp: 0, fo: 0, cr: 0 };
    this.inv = []; this.hot = Array(10).fill(null); this.sel = 0; this.eq = { head: null, chest: null, hands: null, legs: null, feet: null };
    this.eng = new Set(STARTER_ENGRAMS); this.notes = new Set(); this.boss = {}; this.queue = []; this.ammoSel = {};
    this.pos = { x: 0, y: 5, z: 0 }; this.vel = { x: 0, y: 0, z: 0 }; this.yaw = 0; this.pitch = 0;
    this.onGround = false; this.swim = false; this.under = false; this.crouch = false; this.sprint = false; this.moving = 0;
    this.dead = true; this.ko = false; this.mount = null; this.atkT = 0; this.cd = 0; this.reloadT = 0; this.stamDelay = 0; this.temp = 22; this.ambient = 22;
    this.reset(); this.spT = 0; this.hurtT = 0; this.bolaT = 0; this.zone = null; this.playT = 0; this.kills = 0; this.tames = 0; this.hpRegenBuf = 0;
    this.knownSpawn = null; this.walkPh = 0;
  }
  reset() { this.hp = this.maxHp; this.st = this.maxSt; this.fd = this.maxFd * 0.8; this.wa = this.maxWa * 0.8; this.o2 = this.maxO2; this.tor = 0; }
  get maxHp() { return 100 + 10 * this.sl.hp; } get maxSt() { return 100 + 10 * this.sl.st; } get maxO2() { return 100 + 20 * this.sl.o2; }
  get maxFd() { return 100 + 10 * this.sl.fd; } get maxWa() { return 100 + 10 * this.sl.wa; } get maxWt() { return 100 + 10 * this.sl.wt; }
  get meleeMul() { return 1 + 0.05 * this.sl.me; } get speedMul() { return 1 + 0.02 * this.sl.sp; } get fort() { return 2 * this.sl.fo; }
  get craftMul() { return 1 + 0.1 * this.sl.cr; } get maxTor() { return 200 + 12 * (this.lvl - 1) + this.fort * 2; }
  get weight() { let w = Inv.weight(this.inv); for (const s of SLOTS) if (this.eq[s]) w += item(this.eq[s].id).w; return w; }
  get armor() { let a = 0; for (const s of SLOTS) { const e = this.eq[s]; if (e && e.d > 0) a += item(e.id).arm; } return a; }
  get insul() { let h = 0, c = 0; for (const s of SLOTS) { const e = this.eq[s]; if (e && e.d > 0) { h += item(e.id).hypo; c += item(e.id).hyper; } } const sh = shoulderInsul(); if (sh) { h += sh.hypo; c += sh.hyper; } return { hypo: h, hyper: c }; } // 肩のカワウソで保温（v8）
  held() { const u = this.hot[this.sel]; if (!u) return null; const s = this.inv.find(x => x.u === u); if (!s) { this.hot[this.sel] = null; return null; } return s; }
  heldItem() { const s = this.held(); return s ? item(s.id) : null; }
  // v11：ファストトラベル用：持ち物と装備をすべて外して返す（元のベッドの足元に荷物袋として残す）
  stripAll() { const items = [...this.inv]; for (const sl of SLOTS) if (this.eq[sl]) { items.push(this.eq[sl]); this.eq[sl] = null; } this.inv = []; this.hot.fill(null); this.scope = 0; this.nvOn = false; return items; }
  equipColors() { const o = {}, m = {}; for (const s of SLOTS) if (this.eq[s] && this.eq[s].d > 0) { o[s] = item(this.eq[s].id).col; m[s] = this.eq[s].id.split('_')[0]; } if (Object.keys(m).length) o.m = m; return o; }

  // ---------- 経験値・レベル ----------
  addXp(n, share = true) {
    if (n <= 0 || this.lvl >= MAX_LV) return; this.xp += n * G.XP_MULT;
    while (this.lvl < MAX_LV && this.xp >= xpNeed(this.lvl)) { this.xp -= xpNeed(this.lvl); this.lvl++; this.pts++; this.ep += epFor(this.lvl); G.game && G.game.saveSoon(); G.ui.notify(`⭐ レベル ${this.lvl} に上がった！ 能力ポイント+1 / スキルポイント+${epFor(this.lvl)}（⭐ボタン / Kキー）`, 'lv'); G.audio && G.audio.play('level'); G.ui.levelBanner && G.ui.levelBanner(this.lvl); }
    if (share && G.game) G.game.shareXp(n);
  }
  learnableCount() { if (this._lcT === G.t) return this._lc; let n = 0; for (const r of ENGRAMS) if (!this.eng.has(r.out) && this.lvl >= r.lv && this.ep >= r.ep && (PREREQ[r.out] || []).every(q => this.eng.has(q))) n++; this._lcT = G.t; this._lc = n; return n; }
  levelStat(k) { if (this.pts <= 0) return; this.pts--; this.sl[k]++; if (k === 'hp') this.hp += 10; if (k === 'st') this.st += 10; if (k === 'fd') this.fd += 10; if (k === 'wa') this.wa += 10; if (k === 'o2') this.o2 += 20; }
  learn(out) {
    const r = RECIPES.find(x => x.out === out); if (!r || this.eng.has(out)) return false;
    if (this.lvl < r.lv) { G.ui.notify(`レベル${r.lv}が必要です`); return false; }
    const miss = (PREREQ[out] || []).filter(q => !this.eng.has(q)); if (miss.length) { G.ui.notify(`先に「${miss.map(q => item(q).n).join('」「')}」の習得が必要です`); return false; }
    if (this.ep < r.ep) { G.ui.notify('エングラムポイントが足りません'); return false; }
    this.ep -= r.ep; this.eng.add(out); G.ui.notify(`「${item(out).n}」の設計図を習得した`); G.audio && G.audio.play('unlock'); G.game && G.game.saveSoon(); return true;
  }
  // v11：ハザードスーツの数・TEK防具（壊れていない・欠片がある）
  toggleNV() { if (!this.tekOn('head')) { G.ui.notify(this.tekOn('head', true) ? 'エレメントの欠片がありません' : 'TEKの兜を装備すると暗視が使えます'); this.nvOn = false; return; } this.nvOn = !this.nvOn; G.audio && G.audio.play('beep'); G.ui.notify(this.nvOn ? '👁️ 暗視オン' : '👁️ 暗視オフ'); }
  hazN() { let n = 0; for (const sl of SLOTS) { const e = this.eq[sl]; if (e && e.d > 0 && item(e.id).haz) n++; } return n; }
  tekOn(sl, noCost = false) { const e = this.eq[sl]; return !!(e && e.d > 0 && item(e.id).tek && (noCost || Inv.count(this.inv, 'eshard') > 0)); }
  tekUse(k) { this.tekAcc = (this.tekAcc || 0) + k; if (this.tekAcc >= 1) { if (Inv.count(this.inv, 'eshard') <= 0) { if (!this.tekWarn || G.t - this.tekWarn > 10) { this.tekWarn = G.t; G.ui.notify('TEK防具の動力（エレメントの欠片）がありません'); } return false; } this.tekAcc -= 1; Inv.removeItem(this.inv, 'eshard', 1); } return true; }
  knows(r) { return r.ep === 0 && (r.st === 'campfire' || r.st === 'forge' || r.st === 'replicator') ? true : this.eng.has(r.out); }

  // ---------- アイテム ----------
  // v10：持てるのは「80枠」かつ「重量の上限の2倍」まで。採取・クラフト・拾った物で入りきらない分は、足元のドロップバッグへ自動で落とす
  roomFor(id, q, solo = false) {
    const it = item(id), w = it.w || 0; let n = q;
    if (w > 0) n = Math.min(n, Math.floor((this.maxWt * 2 - this.weight) / w + 1e-6));
    const st = solo ? 1 : it.st || 1; let cap = (INV_SLOTS - this.inv.length) * st; if (st > 1) for (const s of this.inv) if (s.id === id && !s.x && s.d == null) cap += Math.max(0, st - s.q);
    return Math.max(0, Math.min(n, cap));
  }
  overflow(stacks) {
    if (!stacks.length || !G.build) return; const x = this.pos.x, z = this.pos.z, ex = G.ui.open && G.ui.open.cont && G.ui.open.cont.k === 'drop' ? G.ui.open.cont.id : null;
    if (!G.build.mergeDrop(x, z, stacks, G.code, ex)) G.build.dropItems(x, this.pos.y, z, stacks, 'item', '', G.code, { from: [x, this.pos.y + 1.1, z] });
    if (!this.ovN || G.t - this.ovN > 4) { this.ovN = G.t; G.ui.notify('🎒 持ちきれない分を足元のバッグに落とした（重量の上限の2倍・80枠まで）'); }
  }
  give(id, q, o = {}, silent = false) {
    if (q <= 0) return; const fit = o && o.x ? (this.roomFor(id, 1, true) >= 1 ? q : 0) : this.roomFor(id, q);
    if (fit > 0) { Inv.addItem(this.inv, id, fit, o); if (!silent) G.ui.pickup(id, fit); const it = item(id); if (['tool', 'ranged', 'throw', 'water', 'struct'].includes(it.cat)) this.autoHot(id); }
    if (q - fit > 0) this.overflow([Inv.newStack(id, q - fit, o || {})]);
  }
  giveStack(st) {
    const it = item(st.id), solo = !!(st.x || st.d != null || (it.st || 1) <= 1), fit = this.roomFor(st.id, st.q, solo);
    if (fit < st.q) { if (fit > 0 && !solo) this.giveStack({ ...st, q: fit }); else if (fit > 0) { Inv.addStack(this.inv, { ...st, q: fit }); G.ui.pickup(st.id, fit); } this.overflow([{ ...st, q: st.q - fit }]); return; }
    Inv.addStack(this.inv, st); G.ui.pickup(st.id, st.q); if (['tool', 'ranged', 'throw', 'water'].includes(it.cat)) this.autoHot(st.id);
  }
  autoHot(id) {
    const st = [...this.inv].reverse().find(s => s.id === id); if (!st) return;
    if (this.hot.includes(st.u)) return; if (this.hot.some(u => u && (this.inv.find(s => s.u === u) || {}).id === id) && item(id).st > 1) return;
    const i = this.hot.findIndex(u => !u || !this.inv.some(s => s.u === u)); if (i >= 0) this.hot[i] = st.u;
  }
  setHot(i, u) { const j = this.hot.indexOf(u); if (j >= 0) this.hot[j] = null; this.hot[i] = u; }
  // v11.6：自分の遺品バッグを全部拾った時、死ぬ前と同じ装備・持ち物の並び・ホットバーに戻す（中身が変わっていたら普通に拾う）
  restoreFromBag(items, lay) {
    if (!lay || !items || lay.ids !== items.map(s => s.id).join(',')) return false;
    const arr = Inv.deserialize(Inv.serialize(items)), inv = arr.slice(0, lay.n), eqs = arr.slice(lay.n), extra = [];
    (lay.eq || []).forEach((sl, k) => { const st = eqs[k]; if (!st) return; if (!SLOTS.includes(sl)) { inv.push(st); return; } const cur = this.eq[sl]; this.eq[sl] = st; if (cur) extra.push(cur); });
    this.inv = [...inv, ...this.inv, ...extra];
    this.hot = this.hot.map((u, i) => { const k = lay.hot ? lay.hot[i] : -1; return k != null && k >= 0 && arr[k] ? arr[k].u : u; });
    if (lay.sel != null) this.sel = lay.sel; G.game.refreshPlayerModel(); G.game.saveSoon(); G.audio && G.audio.play('equip');
    return true;
  }
  equip(u) {
    const s = this.inv.find(x => x.u === u); if (!s) return; const it = item(s.id);
    if (it.cat !== 'armor') return; const old = this.eq[it.slot]; Inv.removeStack(this.inv, u); this.eq[it.slot] = s;
    if (old) this.inv.push(old); G.game.refreshPlayerModel(); G.audio && G.audio.play('equip');
  }
  unequip(slot) { const e = this.eq[slot]; if (!e) return; this.eq[slot] = null; this.inv.push(e); G.game.refreshPlayerModel(); }
  // 状態異常（v7）：毒・やけど・感電
  addFx(k) { if (k === 'bleed') { this.bleedT = Math.min(16, (this.bleedT || 0) + 8); return; } if (k === 'acid') { for (const s of SLOTS) { const e = this.eq[s]; if (e && e.d > 0) { e.d = Math.max(0, e.d - 6); if (e.d <= 0) G.ui.notify(`${item(e.id).n} が酸で溶けて壊れた`); } } this.poisonT = Math.min(24, (this.poisonT || 0) + 3); return; }
    if (k === 'poison') this.poisonT = Math.min(24, (this.poisonT || 0) + 7); else if (k === 'burn') this.burnT = Math.min(8, (this.burnT || 0) + 3); else if (k === 'shock') { this.st = Math.max(0, this.st - 22); this.shockT = 1.2; } }
  // 深淵の島の過酷な環境：酸性雨・胞子・（熱波は温度で）。良い防具ほど耐えられる
  abyssHazard(dt) {
    const W = G.world; if (this.zone || this.dead || !inAbyssW(this.pos.x, this.pos.z)) { this.sporeT = 0; this.acid = false; return; }
    const eqm = SLOTS.map(s => this.eq[s] && this.eq[s].d > 0 ? this.eq[s].id.split('_')[0] : null), asc = eqm.filter(m => m === 'asc').length, hard = eqm.filter(m => m === 'flak' || m === 'chitin' || m === 'asc').length;
    const wx = G.weather && G.weather.abyss; this.acid = wx === 'acid' && !this.mount && !this.under;
    if (this.acid) { const res = Math.min(0.92, asc * 0.17 + hard * 0.08 + this.armor / 400 + this.hazN() * 0.15); this.hurt(2.4 * (1 - res) * dt, 0, '酸性雨', true); }
    const jungle = W.biomeAt(this.pos.x, this.pos.z) === B.FOREST, mask = ['flak', 'chitin', 'asc'].includes(eqm[0]);
    if (jungle && !mask) { this.sporeT = (this.sporeT || 0) + dt; if (this.sporeT > 6) { this.sporeT = 0; this.tor = Math.min(this.maxTor * 1.2, this.tor + 9); this.hurt(3, 0, '有毒な胞子', true); } } else this.sporeT = 0;
  }
  consume(st) {
    const it = item(st.id); if (it.cat !== 'food') return false;
    if (it.fd) this.fd = clamp(this.fd + it.fd, 0, this.maxFd);
    if (it.wt) this.wa = clamp(this.wa + it.wt, 0, this.maxWa);
    if (it.hp) { if (it.hp > 0) this.hpRegenBuf += it.hp; else this.hurt(-it.hp, 0, null, true); }
    if (it.hpRegen) this.hpRegenBuf += it.hpRegen;
    if (it.sta) this.st = clamp(this.st + it.sta, 0, this.maxSt);
    if (it.tor) this.tor = clamp(this.tor + it.tor * (1 - this.fort * 0.005), 0, this.maxTor * 1.2);
    if (it.stam) this.st = clamp(this.st + it.stam, 0, this.maxSt);
    Inv.removeStack(this.inv, st.u, 1); G.audio && G.audio.play('eat'); return true;
  }
  drop(u, q) {
    const s = Inv.removeStack(this.inv, u, q); if (!s) return;
    if (this.mount) return;
    // v9：向いている方向の約1m先に、手元から放り投げるように落とす。2m以内に自分が落としたバッグがあれば、そこにまとめる（バッグを増やさない）
    const x = this.pos.x + Math.sin(this.yaw) * 1.0, z = this.pos.z + Math.cos(this.yaw) * 1.0;
    if (G.build.mergeDrop(x, z, [s], G.code)) return;
    G.build.dropItems(x, this.pos.y, z, [s], 'item', '', G.code, { from: [this.pos.x + Math.sin(this.yaw) * 0.4, this.pos.y + 1.2, this.pos.z + Math.cos(this.yaw) * 0.4] });
  }

  // ---------- クラフト ----------
  canCraft(r, src, n = 1) { return Inv.hasAll(src, r.req, n); }
  craft(r, n = 1, src = this.inv, dest = 'p', spd = 1) {
    if (!this.knows(r)) return false; if (r.requiredStation !== 'hand' || r.st) { G.ui.notify(`🔒 このアイテムは『${STATIONS[r.st] || '作業台'}』でのみ作成できます`); return false; } let made = 0; // v12.2：手持ちで作れるのは hand のレシピだけ（ロジック側でも確認）
    for (let k = 0; k < n; k++) { if (!Inv.hasAll(src, r.req)) break; for (const [id, q] of Object.entries(r.req)) Inv.removeItem(src, id, q); made++; }
    if (!made) { G.ui.notify('素材が足りません'); return false; }
    for (let k = 0; k < made; k++) this.queue.push({ r, left: r.t / this.craftMul / spd, dest });
    return made;
  }
  updateCraft(dt) {
    if (!this.queue.length) return; const q = this.queue[0]; q.left -= dt;
    if (q.left <= 0) {
      this.queue.shift(); const r = q.r;
      if (q.dest === 'p') this.give(r.out, r.q); else G.build.addToStation(q.dest, r.out, r.q);
      this.addXp(r.xp); G.audio && G.audio.play('craft'); if (!this.queue.length) G.game.saveSoon();
    }
  }

  // ---------- 被ダメージ ----------
  hurt(amt, tor = 0, src = null, raw = false, o = null) {
    if (this.dead) return;
    if (this.downed) { if (INSTANT.has(src) && raw) { this.downed = null; this.die(src); return; } if (!raw && this.ifrU > G.t) return; if (!raw) { amt *= 100 / (100 + this.armor * 1.4); this.ifrU = G.t + 0.5; } this.downHurt(amt, src); return; }
    if (!raw && this.ifrU > G.t) return; // v9：被弾直後の短い無敵時間（連続ヒットで一瞬で溶けない）
    if (this.courageT > G.t) amt *= 0.8; // 勇気の咆哮
    if (!raw) { const a = this.armor; amt *= 100 / (100 + a * 1.4); /* v9：防具の防御力で大きく軽減（布の一式で約2割、フラックで約6割カット） */ for (const s of SLOTS) { const e = this.eq[s]; if (e && e.d > 0) { e.d = Math.max(0, e.d - amt / (item(e.id).dur * 20)); if (e.d <= 0) G.ui.notify(`${item(e.id).n} が壊れた`); } } }
    // v9：根性ガード：体力が7割以上ある状態から一撃で倒されそうなときは、必ず少し（1〜10）残る（ボスや溶岩などの特殊な即死は除く）
    if (!raw && !(o && o.boss) && this.hp >= this.maxHp * 0.7 && amt >= this.hp) { amt = Math.max(0, this.hp - rndi(1, 10)); G.ui.notify('💢 根性で踏みとどまった！ 今のうちに逃げろ'); }
    this.hp -= amt; this.tor = clamp(this.tor + tor * (1 - this.fort * 0.005), 0, this.maxTor * 1.2);
    if (!raw) { this.ifrU = G.t + 0.5; // 無敵時間と軽いノックバック（体勢を立て直して逃げられる）
      if (o && o.from && !this.mount && !this.swim) { const km = o.km || 1, dx = this.pos.x - o.from[0], dz = this.pos.z - o.from[1], l = Math.hypot(dx, dz) || 1, k = (5 + Math.min(4, (o.sz || 1) * 1.3)) * km; this.vel.x = dx / l * k; this.vel.z = dz / l * k; if (this.onGround) this.vel.y = Math.max(this.vel.y, 3.2 + (km - 1) * 2.5); this.kbU = G.t + 0.28 + (km - 1) * 0.25; }
      // v12：大型の一撃は重い衝撃音と画面の揺れ
      if (o && (o.sz || 0) >= 1.25) { const q = Math.min(1, (o.sz - 1) / 2) * Math.sqrt(o.km || 1); G.game.shake = Math.max(G.game.shake || 0, 0.2 + q * 0.45); G.audio && G.audio.play('heavyhit', 0.6 + q * 0.5); try { navigator.vibrate && navigator.vibrate(90 + Math.round(q * 120)); } catch { } } }
    this.hurtT = 0.4; G.ui.hurtFlash(); G.audio && G.audio.play('hurt');
    if (src && amt > 2 && !raw) G.fx.blood({ x: this.pos.x, y: this.pos.y + 1.15, z: this.pos.z }, null, 6 + Math.min(10, amt / 4), 0.7);
    if (this.hp <= 0) { if (this.canGoDown(src)) this.goDown(src); else this.die(src); }
  }
  // ===== v11：ダウン（瀕死）と蘇生 =====
  // 仲間がオンラインの時だけ。溶岩・高い所からの落下・溺れなどの環境による死は、その場で死亡
  canGoDown(src) { if (this.downed || this.dead) return false; if (!G.net.room || !G.remote.size) return false; if (INSTANT.has(src)) return false; if (this.zone && this.zone.kind === 'arena' && G.game.boss && G.game.boss.done) return false; return true; }
  goDown(src) {
    if (this.mount) this.dismount(true); this.ride2 = null; this.scope = 0; this.nvOn = false;
    this.hp = 1; this.downed = { t: DOWN_T, pool: this.maxHp * 0.4, src, t0: G.t, prog: 0, revs: {} }; this.sprint = false; this.ko = false; this.tor = 0;
    G.ui.close && G.ui.open && G.ui.open.kind === 'inv' && G.ui.close();
    G.ui.notify(`🩸 ダウンした！ ${DOWN_T}秒以内に仲間に蘇生してもらおう（その場でダメージを受けすぎると死亡）`, 'death'); G.audio && G.audio.play('heart', 1.2);
    G.game.tribeLog('down', `🆘 ${this.name} がダウン！（${src || '何者か'}）`); G.game.saveSoon();
  }
  downHurt(amt, src) { const d = this.downed; d.pool -= amt; this.hurtT = 0.4; G.ui.hurtFlash(); if (d.pool <= 0) { this.downed = null; this.die(src || '追い打ち'); } }
  giveUp() { if (!this.downed) return; const src = this.downed.src; this.downed = null; this.die(src ? `${src}（あきらめた）` : null); }
  // 仲間からの蘇生の合図（0.3秒ごと）。2人なら1.5倍の速さ
  onRevivePing(from, med) { const d = this.downed; if (!d) return; d.revs[from] = { t: G.t, med: !!med }; }
  tickDowned(dt) {
    const d = this.downed; if (!d) return; let n = 0, med = null; for (const [k, r] of Object.entries(d.revs)) { if (G.t - r.t > 1.6) { delete d.revs[k]; continue; } /* 通信の遅れで合図が途切れても、すぐには止めない */ n++; if (r.med && !med) med = k; }
    if (n) { d.prog += dt / REV_T * (n >= 2 ? 1.5 : 1); if (d.prog >= 1) { const by = Object.keys(d.revs); this.downed = null; this.hp = this.maxHp * (med ? 0.5 : 0.3); this.ifrU = G.t + 2; G.audio && G.audio.play('level'); G.fx.burst({ x: this.pos.x, y: this.pos.y + 1, z: this.pos.z }, [0.6, 1, 0.6], 18, 2);
      const nm = by.map(k => G.game.nameOf(k)).join('・'); G.ui.notify(`💚 ${nm} に蘇生してもらった！（体力${med ? 50 : 30}%）`, 'lv'); for (const k of by) G.game.sendTo(k, { t: 'revived', by: G.code, med: k === med }); G.game.tribeLog('revive', `💚 ${nm} が ${this.name} を蘇生した`); G.game.saveSoon(); return; } }
    else { d.t -= dt; d.prog = Math.max(0, d.prog - dt * 0.15); if (d.t <= 0) { this.downed = null; this.die(d.src ? `${d.src}（出血）` : '出血'); } }
  }
  die(src) {
    if (this.dead) return; this.dead = true; this.hp = 0; this.downed = null;
    if (this.mount) this.dismount(true);
    const items = [...this.inv], eqS = SLOTS.filter(sl => this.eq[sl]); for (const sl of eqS) { items.push(this.eq[sl]); this.eq[sl] = null; }
    // v11.6：死ぬ前の装備・持ち物の並び・ホットバーを覚えておく（自分の遺品バッグを全部拾うと元どおりに戻る）
    const idx = new Map(items.map((st, i) => [st.u, i])), lay = { n: this.inv.length, eq: eqS, hot: this.hot.map(u => u && idx.has(u) ? idx.get(u) : -1), ids: items.map(st => st.id).join(','), sel: this.sel || 0 };
    if (items.length) G.build.dropItems(this.pos.x, this.pos.y, this.pos.z, items, 'bag', this.name, G.code, { lay });
    this.inv = []; this.hot.fill(null); this.queue = []; G.game.refreshPlayerModel();
    G.ui.showDeath(src ? `${src}に倒された` : 'あなたは死亡した'); G.game.saveSoon();
    const cause = { 溶岩: '溶岩に焼かれて', 寒さ: '寒さで', 暑さ: '暑さで', 溺れ: '溺れて', 飢え: '飢えで', 脱水: '脱水で', 落下: '高所から落ちて' }[src];
    G.game.tribeLog('pdeath', cause ? `💀 ${this.name}（Lv${this.lvl}）が ${cause}死亡しました` : `💀 ${this.name}（Lv${this.lvl}）が ${src || '何者か'} に倒されました！`);
  }
  respawn(sp) {
    this.dead = false; this.ko = false; this.reset(); this.fd = this.maxFd * 0.85; this.wa = this.maxWa * 0.85; this.vel = { x: 0, y: 0, z: 0 };
    this.pos = { x: sp.x, y: sp.y + 1, z: sp.z }; this.zone = null; G.game.saveSoon();
  }

  // ---------- 毎フレーム ----------
  update(dt, I) {
    if (this.netU > G.t) I = { ...I, mx: 0, mz: 0, jump: false, jumpPressed: false, attack: false, attackPressed: false, sprint: false, specialPressed: false, reloadPressed: false, grabPressed: false, attack2: false, attack2Pressed: false }; // v11.10：ネットに捕まっている間は動けない・攻撃できない
    this.playT += dt; this.cd = Math.max(0, this.cd - dt); this.atkT = Math.max(0, this.atkT - dt); this.hurtT = Math.max(0, this.hurtT - dt);
    if (this.pendingHit) { this.pendingHit.t -= dt; if (this.pendingHit.t <= 0) { const h = this.pendingHit; this.pendingHit = null; this.meleeHit(h.held, h.it); } }
    if (this.dead) return;
    this.updateCraft(dt);
    this.spT += dt; if (this.spT > 1) { Inv.spoilTick(this.inv, this.spT); this.spT = 0; }
    this.yaw = I.camYaw;
    // 気絶
    if (this.tor >= this.maxTor && !this.ko) { this.ko = true; if (this.mount) this.dismount(true); G.ui.notify('💫 気絶した…'); }
    if (this.ko) { this.tor = Math.max(0, this.tor - dt * 4); if (this.tor < this.maxTor * 0.35) { this.ko = false; G.ui.notify('意識が戻った'); } }
    else this.tor = Math.max(0, this.tor - dt * 1.5);
    if (this.bolaT > 0) this.bolaT -= dt;
    if (this.netU) { if (this.dead || G.t >= this.netU) { this.netU = 0; this.netImmU = G.t + 30; G.game.netFx('netbreak', { x: +this.pos.x.toFixed(1), y: +(this.pos.y + 1).toFixed(1), z: +this.pos.z.toFixed(1) }); if (!this.dead) G.ui.notify('🕸️ ネットが破れて動けるようになった'); } else this.bolaT = Math.max(this.bolaT, 0.2); }
    if (this.carriedBy && I.jumpPressed && !this.ko && !this.dead) { // v12.2：ジャンプで自分から降りる（高ければパラシュート）
      const f = G.cr.get(this.carriedBy), hg = f ? f.y - G.world.groundH(f.x, f.z) : 0; G.net.ev({ t: 'grabRel', id: this.carriedBy, from: G.code }, (e) => G.cr.applyGrab({ ...e, rel: true, self: true }));
      this.carriedBy = null; this.vel.y = 0; I.jumpPressed = false; if (hg > 6) { this.chuteU = G.t + 40; G.ui.notify('🪂 手を離した：パラシュートでゆっくり降りる'); } else G.ui.notify('手を離した'); }
    if (this.carriedBy) { // 飛行恐竜につかまれて運ばれている
      const f = G.cr.get(this.carriedBy); if (!f || f.dead) this.carriedBy = null;
      else { const cp = G.cr.clawPos(f); this.pos.x = cp.x; this.pos.z = cp.z; this.pos.y = Math.max(G.world.groundH(cp.x, cp.z), cp.y - 1.75); this.vel.x = this.vel.y = this.vel.z = 0; this.moving = 0; this.onGround = false; this.zone = G.world.zoneAt(this.pos.x, this.pos.z); }
    }
    if (this.ride2) { // v11：ケツァルのプラットフォームサドルに同乗（Eで降りる）
      const c = G.cr.get(this.ride2); if (!c || c.dead || !c.tamed || I.interactPressed || this.ko || this.downed) { this.ride2 = null; this.vel.x = this.vel.z = 0; this.vel.y = 0; if (c) G.ui.notify('背中から降りた'); I.interactPressed = false; }
      else { const sp = G.cr.seatPos(c), k = this.ride2k || 1, sn = Math.sin(c.ry), co = Math.cos(c.ry); this.pos.x = sp.x + co * 1.1 * k - sn * 1.2; this.pos.z = sp.z - sn * 1.1 * k - co * 1.2; this.pos.y = sp.y + 0.15; this.vel.x = this.vel.y = this.vel.z = 0; this.moving = 0; this.onGround = true; this.zone = null; }
    }
    if (this.carriedBy || this.ride2) { } else if (this.mount) this.updateMount(dt, I); else this.updateWalk(dt, I);
    if (this.mount && I.grabPressed) { const c = G.cr.get(this.mount); if (c && G.cr.canCarry(c)) G.cr.toggleGrab(c); }
    this.updateStats(dt);
    if (this.downed) { this.tickDowned(dt); if (I.ui && I.ui.giveup) this.giveUp(); } else if (!this.ko) this.updateActions(dt, I);
  }
  updateWalk(dt, I) {
    const W = G.world, p = this.pos, v = this.vel;
    const wcap = this.weight / this.maxWt; let mult = this.speedMul * (wcap > 1 ? lerp(0.55, 0.2, clamp(wcap - 1, 0, 1)) : wcap > 0.8 ? lerp(1, 0.55, (wcap - 0.8) / 0.2) : 1); /* v11：重量オーバー（上限の2倍まで）はとても遅く歩ける */
    if (this.ko || this.bolaT > 0 || this.pinT > G.t) mult = 0;
    const ground0 = this.groundAt(p.x, p.z, p.y);
    const wy = W.waterY(p.x, p.z, this.zone), wdepth = this.zone ? wy - W.groundH(p.x, p.z) : SEA - W.terrainH(p.x, p.z); // v12.5：洞窟の地底湖でも泳げる
    this.swim = wdepth > 1.4 && p.y < wy - 1.0;
    this.under = p.y + 1.55 < wy;
    this.crouch = I.crouch && !this.swim;
    // ARK式スタミナ：使い切ると息切れ（25%回復するまで走れない・少し遅くなる）
    if (this.st <= 0.5 && !this.exh) { this.exh = true; G.ui.notify('😮‍💨 スタミナ切れ！ 少し休むまで走れない'); }
    if (this.exh && this.st >= this.maxSt * 0.25) this.exh = false;
    this.sprint = I.sprint && !this.exh && this.st > 1 && !this.crouch && I.mz > 0.3 && mult > 0.5 && !this.swim && !this.downed && wcap <= 1;
    if (this.downed) { mult = Math.min(mult, 0.5); this.crouch = true; } // v11：ダウン中は這うだけ（ジャンプ・ダッシュ不可）
    let spd = this.swim ? (I.sprint && !this.exh ? 4.2 : 2.8) : this.crouch ? 1.8 : this.sprint ? BASE_SPRINT : this.exh ? 3.0 : 4.3;
    /* v11：TEKの脚甲＝ダッシュがさらに速い（欠片を少し使う） */ if (this.sprint && this.tekOn('legs') && this.tekUse(dt / 12)) { spd *= 1.55; if (Math.random() < dt * 20) G.fx.p(p.x, p.y + 0.2, p.z, rnd(-0.5, 0.5), rnd(0.2, 0.6), rnd(-0.5, 0.5), 0.3, [0.4, 0.95, 1], 0.7, 0.12, true); }
    this.jetting = !this.swim && !this.onGround && I.jump && this.tekOn('chest') && mult > 0.3 && this.tekUse(dt / 7); if (this.jetting) spd *= 1.45; spd *= mult;
    if (this.swim && I.sprint && !this.exh && this.moving > 0.5) { this.st -= 6 * dt; this.stamDelay = 1; }
    const s = Math.sin(this.yaw), c = Math.cos(this.yaw);
    let dx = I.mx * -c + I.mz * s, dz = I.mx * s + I.mz * c; const dl = Math.hypot(dx, dz); if (dl > 1) { dx /= dl; dz /= dl; }
    const acc = (this.onGround || this.swim ? 14 : 3) * (this.kbU > G.t ? 0.1 : 1); // ノックバック中は少しだけ操作が効きにくい
    v.x += (dx * spd - v.x) * Math.min(1, acc * dt); v.z += (dz * spd - v.z) * Math.min(1, acc * dt);
    this.moving = Math.hypot(v.x, v.z); const walkX = p.x, walkZ = p.z;
    if (this.sprint && this.moving > 1) { this.st = Math.max(0, this.st - 9 * dt); this.stamDelay = 1; }
    // v12.5：クライミングピック（持ち物にあれば）・つるで、洞窟の岩棚をよじ登る（進みながらジャンプ長押し）
    const cl = !this.downed && !this.ko && dl > 0.3 && I.mz > 0.2 && this.zone ? W.caveCliffAhead(p, dx / (dl || 1), dz / (dl || 1), this.zone) : null; // 水の中からでも（裂け目の地底湖から）
    const canCl = cl && (cl.vine || Inv.count(this.inv, 'climbpick') > 0) && this.st > 1 && !this.exh;
    if (cl && !canCl && I.jump && G.t - (this.clN || -9) > 6) { this.clN = G.t; G.ui.notify(Inv.count(this.inv, 'climbpick') ? '😮‍💨 スタミナが足りなくて登れない' : '🧗 この崖はクライミングピックがあれば登れる（つるのある所は素手でも登れる）'); }
    this.climbing = !!(canCl && (I.jump || this.climbing)); if (this.climbing) { this.chuteU = 0; }
    if (this.climbing) {
      v.y = 3.0 * Math.max(0.5, mult); this.st = Math.max(0, this.st - 5 * dt); this.stamDelay = 1; this.clSnd = (this.clSnd || 0) - dt; if (this.clSnd <= 0) { this.clSnd = 0.42; G.audio && G.audio.play('pick', 0.35, 1.4); }
      if (p.y > cl.top - 0.2) { v.y = 2.6; this.climbing = false; v.x += dx * 1.5; v.z += dz * 1.5; }
    } else if (this.swim) {
      const target = wy - 1.45; let vy = (target - p.y) * 2;
      if (I.jump) vy = 3; if (I.crouch) vy = -3.2; if (this.under && !I.crouch && !I.jump) vy = Math.max(vy, 0.8);
      v.y += (vy - v.y) * Math.min(1, 5 * dt);
    } else {
      v.y -= 22 * dt;
      if (I.jumpPressed && this.onGround && this.st > 6 && !this.exh && mult > 0.3 && !this.downed) { v.y = 7.2; this.st -= 6; this.stamDelay = 1; this.onGround = false; }
      if (this.jetting) { v.y = Math.min(6.5, v.y + 38 * dt); for (let k = 0; k < 2; k++) G.fx.p(p.x - Math.sin(this.yaw) * 0.25, p.y + 1.1, p.z - Math.cos(this.yaw) * 0.25, rnd(-0.4, 0.4), rnd(-5, -3), rnd(-0.4, 0.4), 0.25, Math.random() < 0.5 ? [0.4, 0.95, 1] : [1, 1, 1], 0.8, rnd(0.1, 0.22), true); if (Math.random() < dt * 12) G.audio && G.audio.play('swoosh', 0.25, 1.6); } /* v11：TEKの胸当て＝ジェット */
    }
    walkBody(this,dt);
    const gr = this.groundAt(p.x, p.z, p.y);
    if (this.chuteU > G.t && !this.onGround && !this.swim) { v.y = Math.max(v.y, -3.6); v.x *= 0.995; v.z *= 0.995; } // v12.2：パラシュート（放された・自分で降りた時）
    if (p.y <= gr) { if (v.y < -15 && !this.tekOn('chest', true)) this.hurt((-v.y - 15) * 6, 0, '落下', true); if (this.chuteU) this.chuteU = 0; p.y = gr; v.y = 0; this.onGround = true; }
    else this.onGround = gr > p.y - 0.15 && v.y <= 0;
    if (!this.zone) { p.x = clamp(p.x, BOUND.x0, BOUND.x1); p.z = clamp(p.z, BOUND.z0, BOUND.z1); } // v11：広くなった地図の端（以前の±1200mの見えない壁は撤去）
    const distance = Math.min(this.moving * dt, Math.hypot(p.x-walkX,p.z-walkZ));
    const beat = Math.floor(this.walkPh / Math.PI);
    this.walkPh += distance * 2*Math.PI / humanCycle(this.moving, this.look?.h || 1, this.crouch);
    if (this.onGround && !this.swim && this.moving > .8 && Math.floor(this.walkPh / Math.PI) !== beat) G.audio?.step?.(this);
    this.zone = W.zoneAt(p.x, p.z);
  }
  groundAt(x, z, y) { return Math.max(G.world.groundH(x, z), G.build.groundAt(x, z, y), this.zone ? -1e9 : G.world.deckAt(x, z, y)); }
  gasProt() { const e = this.eq.head; if (!e || !(e.d > 0)) return false; const it = item(e.id); return !!(it.gas || it.haz); } // v12.5：ガスマスク・スキューバマスク・ハザードスーツのマスク
  updateStats(dt) {
    const W = G.world, p = this.pos;
    // 気温
    const heat = G.game.dayHeat(); let T = W.temperature(p.x, p.y, p.z, heat);
    if (this.swim || this.under) T -= 6;
    T += G.build.heatAt(p.x, p.y, p.z, this.zone);
    const held = this.heldItem(); if (held && held.light) T += 3;
    const shel = G.build.sheltered(p.x, p.y, p.z);
    if (G.weather && !this.zone) { T += G.weather.tempDelta(); if (!shel) { const P = G.weather.localPrecip(); if (P.kind === 'rain') T -= 2 * P.i; } }
    if (shel) T = T * 0.55 + 23 * 0.45;
    // 溶岩
    if (this.zone && this.zone.kind === 'cave' && !this.dead && this.zone.fl) { // v12.5：洞窟の溶岩の川・毒ガス
      const z0 = this.zone, f = W.caveFlags(p.x, p.z, z0), feet = this.mount ? p.y - 1.2 : p.y;
      if (f & CF.LAVA && feet < W.caveLavaY(p.x, p.z, z0) + 0.5) { this.hurt((this.mount ? 18 : 45) * dt, 0, '溶岩', true); this.burnT = Math.max(this.burnT || 0, 2); if (Math.random() < dt * 14) G.fx.p(p.x + rnd(-0.4, 0.4), p.y + 0.3, p.z + rnd(-0.4, 0.4), 0, rnd(1, 2.5), 0, 0.8, [1, 0.5, 0.1], 0.9, 0.18, true); if (!this.lvN || G.t - this.lvN > 4) { this.lvN = G.t; G.ui.notify('🔥 溶岩！ すぐに離れて！'); } }
      if (f & CF.GAS && p.y < W.groundH(p.x, p.z) + 2.6 && !this.gasProt()) { this.hurt(4.5 * dt, 0, '毒ガス', true); this.gasT = (this.gasT || 0) - dt; if (this.gasT <= 0) { this.gasT = 1.6; G.audio && G.audio.play('cough', 0.8); } }
    }
    if (!this.zone && !this.mount && !this.dead && W.lava && W.biomeAt(p.x, p.z) === B.VOLCANO && p.y < W.terrainH(p.x, p.z) + 0.7 && W.lavaAt(p.x, p.z, -0.3)) { this.hurt(28 * dt, 0, '溶岩', true); if (Math.random() < dt * 20) G.fx.fire(p.x + rnd(-0.4, 0.4), p.y + 0.2, p.z + rnd(-0.4, 0.4), 1); if (!this.lavaWarn) { this.lavaWarn = true; G.ui.notify('🔥 溶岩に触れている！'); setTimeout(() => this.lavaWarn = false, 4000); } }
    this.ambient = T;
    const ins = this.insul, coldB = 8 - ins.hypo * 0.15 - this.fort * 0.5, hotB = 32 + ins.hyper * 0.15 + this.fort * 0.5;
    this.temp = T; this.cold = T < coldB ? coldB - T : 0; this.heat = T > hotB ? T - hotB : 0;
    if (this.bleedT > 0) { this.bleedT -= dt; this.hurt(1.3 * dt, 0, '出血', true); if (Math.random() < dt * 3) G.fx && G.fx.blood && G.fx.blood({ x: this.pos.x, y: this.pos.y + 1, z: this.pos.z }, [0, -1, 0], 2, 0.4); }
    { const depth = SEA - this.pos.y, m = this.mount && G.cr.get(this.mount), deepOk = m && ABIL[m.sp] && ABIL[m.sp].deep; // 深海の水圧（v8）：バシロサウルス・モササウルスなら平気
      if (!this.zone && this.under && depth > 55 && !deepOk) { this.hurt((depth - 50) * 0.18 * dt, 0, '水圧', true); if (!this.prN || G.t - this.prN > 8) { this.prN = G.t; G.ui.notify('深海の水圧で体が締めつけられる！（深海はバシロサウルスかモササウルスで）'); } } }
    if (this.poisonT > 0) { this.poisonT -= dt; this.hurt(1.6 * dt * (1 - 0.15 * this.hazN()), 0, '毒', true); } if (this.burnT > 0) { this.burnT -= dt; this.hurt(2.6 * dt, 0, 'やけど', true); } if (this.shockT > 0) this.shockT -= dt;
    if (this.nvOn) { if (!this.tekOn('head') || !this.tekUse(dt / 60)) { this.nvOn = false; G.ui.notify('👁️ 暗視が切れた'); } } /* v11：TEKの兜＝暗視（1分ごとに欠片1つ） */
    this.abyssHT = (this.abyssHT || 0) + dt; if (this.abyssHT > 0.5) { this.abyssHazard(this.abyssHT); this.abyssHT = 0; }
    let fdr = 0.055 * (1 + this.cold * 0.08), war = 0.085 * (1 + this.heat * 0.12);
    if (this.sprint) { fdr += 0.04; war += 0.05; }
    this.fd = Math.max(0, this.fd - fdr * dt); this.wa = Math.max(0, this.wa - war * dt);
    if (this.cold > 12) this.hurt(0.4 * dt * (this.cold - 11), 0, '寒さ', true);
    if (this.heat > 10) this.hurt(0.4 * dt * (this.heat - 9), 0, '暑さ', true);
    // スタミナ
    this.stamDelay -= dt; if (this.stamDelay <= 0 && this.st < this.maxSt) { this.st = Math.min(this.maxSt, this.st + 9 * dt); this.wa -= 0.01 * dt; }
    // 酸素
    if (this.under) { this.o2 -= 5 * dt * (this.eq.head && this.eq.head.d > 0 && item(this.eq.head.id).scuba ? 0.25 : 1); if (this.o2 <= 0) { this.o2 = 0; this.hurt(10 * dt, 0, '溺れ', true); } } else this.o2 = Math.min(this.maxO2, this.o2 + 25 * dt);
    // 空腹・脱水
    if (this.fd <= 0) this.hurt(1.2 * dt, 0, '飢え', true);
    if (this.wa <= 0) this.hurt(1.6 * dt, 0, '脱水', true);
    // 体力回復
    if (this.hpRegenBuf > 0) { const r = Math.min(this.hpRegenBuf, 6 * dt); this.hpRegenBuf -= r; this.hp = Math.min(this.maxHp, this.hp + r); }
    if (this.fd > 0 && this.wa > 0 && this.hp < this.maxHp) { this.hp = Math.min(this.maxHp, this.hp + this.maxHp * 0.004 * dt); this.fd -= 0.02 * dt; }
    // 松明の耐久
    if (held && held.light) { const s = this.held(); s.d -= dt / held.dur; if (s.d <= 0) { Inv.removeStack(this.inv, s.u); G.ui.notify('松明が燃え尽きた'); } }
  }

  // ---------- 行動 ----------
  closeScope() { this.scope=0; this.quickScope=false; }
  toggleScope(){
    if(this.scope){this.closeScope();return}
    if(this.dead||this.ko||this.downed||G.game.warp)return;
    this.quickScope=true;
    this.scope=4;
    G.audio?.play('equip');
  }
  updateActions(dt, I) {
    if(this.quickScope && this.scope){
      if(I.hotPressed!=null || I.interactPressed)this.closeScope();
      else {
        G.build.hideGhost();
        if(I.attackPressed){this.closeScope();this.cd=Math.max(.28,this.cd||0)}
        return;
      }
    }
    if (I.hotPressed != null && I.hotPressed !== this.sel) { this.sel = I.hotPressed; this.reloadT = 0; }
    if (this.scope) { const hi = this.heldItem(); if (!hi || hi.cat !== 'optic' || this.mount) this.scope = 0; }
    if (I.interactPressed) this.interact();
    if (I.reloadPressed) this.cycleAmmo();
    const held = this.held(), it = held ? item(held.id) : null;
    if (this.reloadT > 0) { this.reloadT -= dt; if (this.reloadT <= 0) this.finishReload(); }
    if (it && it.cat === 'struct' && !this.mount) G.build.updateGhost(this, it); else G.build.hideGhost();
    if (I.rotatePressed && it && it.cat === 'struct') G.build.rotateGhost();
    if (this.mount && (G.cr.get(this.mount) || {}).netU > G.t) { /* ネットで動けない恐竜は特技・攻撃もできない */ } else if (this.mount) { const c = G.cr.get(this.mount); if (c) { // v12.1：騎乗中の3系統の攻撃（左＝メイン・右＝サブ・C＝第3アクション）
        const mvB = rideMove(c.sp, 'b');
        if (I.specialPressed) G.cr.rideAction(c, this, 'c');
        if (mvB && mvB.breath) { if (I.attack2) G.cr.rideBreath(c, this, dt); } else if (I.attack2Pressed) G.cr.rideAction(c, this, 'b');
        if (I.attack && this.cd <= 0) G.cr.rideAction(c, this, 'a'); } return; }
    const fire = it && it.auto ? I.attack : I.attackPressed || (I.attack && (!it || it.cat === 'tool'));
    if (!fire || this.cd > 0) return;
    if (!it || it.cat === 'tool') return this.melee(held, it);
    if (it.cat === 'ranged') return this.shoot(held, it);
    if (it.cat === 'throw') return this.throwItem(held, it);
    if (it.cat === 'food') { this.cd = 0.5; this.consume(held); return; }
    if (it.cat === 'water') { this.cd = 0.6; if (held.d > 0.05) { held.d = Math.max(0, held.d - 0.25); this.wa = Math.min(this.maxWa, this.wa + 25); G.audio && G.audio.play('drink'); } else G.ui.notify('水袋が空です。水辺でEで補給'); return; }
    if (it.cat === 'struct') { this.cd = 0.35; G.build.placeGhost(this, held, it); return; }
    // v11：望遠鏡・双眼鏡（のぞく／戻る）、GPS、C4と起爆装置、クライオポッド
    if (it.cat === 'optic') { this.cd = 0.25; this.quickScope=false; this.scope = this.scope ? 0 : it.zoom; G.audio && G.audio.play('equip'); return; }
    if (it.cat === 'gadget') { this.cd = 0.5; if (it.det) G.game.detonate(); else if (it.gps) G.ui.notify(G.ui.gpsText()); return; }
    if (it.cat === 'c4') { this.cd = 0.8; G.game.placeC4(held); return; }
    if (it.cat === 'cryo') { this.cd = 1; G.game.useCryo(held); return; }
    if (it.cat === 'armor') { this.equip(held.u); this.cd = 0.3; return; }
  }
  aimRay() { return G.game.aimRay(); }
  melee(held, it) {
    if (this.st < 3) { G.ui.notify('スタミナが足りない'); this.cd = 0.4; return; }
    const spd = it ? it.spd : 0.55; this.cd = spd; this.atkT = spd; this.st -= 3; this.stamDelay = 0.8;
    G.audio && G.audio.play('swing');
    // 振りかぶって振り下ろした瞬間に当たる（見た目と当たりを合わせる）
    this.pendingHit = { t: spd * 0.42, held, it };
  }
  meleeHit(held, it) {
    if (held && !this.inv.includes(held)) return; if (this.dead || this.ko) return;
    const reach = (it && it.range) || 2.6; const ray = this.aimRay(); const hv = it ? it.hv || null : 'hand', hm = it ? it.hvm || 1 : 1;
    const tgt = G.game.pickTarget(ray, reach, true);
    const useDur = () => { if (held && it && it.dur) { held.d -= 1 / it.dur; if (held.d <= 0) { Inv.removeStack(this.inv, held.u); G.ui.notify(`${it.n} が壊れた`); G.audio && G.audio.play('break'); } } };
    if (!tgt) return;
    if (tgt.k === 'node') {
      const n = tgt.o; const yl = nodeYield(n, hv || 'hand', hm);
      for (const [id, q] of yl) this.give(id, q); if (yl.length) this.addXp(0.6 + yl.length * 0.3);
      G.world.damageNode(n, hv && hv !== 'hand' ? 1 : 1); G.fx.burst(tgt.p, n.t.includes('tree') || n.t === 'oak' || n.t === 'redwood' || n.t === 'palm' || n.t === 'pine' || n.t === 'swamptree' ? [0.5, 0.35, 0.2] : [0.6, 0.6, 0.6], 8); if (G.audio) { const kd0 = NODE[n.t].kind; G.audio.play(kd0 === 'tree' ? 'chop' : kd0 === 'bush' || kd0 === 'fiber' ? 'rustle' : 'mine', hv && hv !== 'hand' ? 1 : 0.55); }
      if (!yl.length && !hv) this.hurt(1, 0, null, true);
      const kd = NODE[n.t].kind; if ((kd === 'metal' || kd === 'crystal' || kd === 'obsidian' || kd === 'oil') && hv !== 'pick' && G.t - (this.pickHintT || -99) > 40) { this.pickHintT = G.t; G.ui.notify(`⛏️ ${NODE[n.t].n.replace(/（.*）/, '')} はツルハシで掘ると${kd === 'metal' ? '鉄鉱石' : kd === 'crystal' ? '結晶' : kd === 'obsidian' ? '黒曜石' : '石油'}が採れる`); }
      useDur(); return;
    }
    if (tgt.k === 'cr') {
      const c = tgt.o; const dmg = (it ? it.dmg : 8) * this.meleeMul * rnd(0.9, 1.1) * (this.courageT > G.t ? 1.25 : 1), tor = (it ? it.tor || 0 : 6) * this.meleeMul;
      const dir = [ray.d[0], 0, ray.d[2]];
      if (c.dead) { G.cr.harvestCarcass(c, hv || 'hand', hm, this); G.fx.blood(tgt.p, dir, 12, 0.9); useDur(); return; }
      G.cr.hit(c.id, { dmg, tor, from: G.code, fx: this.pos.x, fz: this.pos.z }); if (dmg > 3) G.fx.blood(tgt.p, dir, 10 + Math.min(14, dmg / 3), it && (it.hv === 'axe' || it.mdl === 'sword' || it.mdl === 'spear') ? 1.3 : 1); else G.fx.burst(tgt.p, [0.7, 0.1, 0.1], 6); G.fx.dmgText(tgt.p, dmg); useDur(); G.audio && G.audio.play('hit'); return;
    }
    if (tgt.k === 'st') { G.audio && G.audio.play('chop'); return; }
  }
  cycleAmmo() {
    const held = this.held(), it = held ? item(held.id) : null; if (!it || !it.ammo || it.ammo.length < 2) return;
    const cur = this.ammoSel[it.id] || it.ammo[0]; const ni = (it.ammo.indexOf(cur) + 1) % it.ammo.length; this.ammoSel[it.id] = it.ammo[ni];
    if (held.am > 0 && held.at !== it.ammo[ni]) { this.give(held.at, held.am, {}, true); held.am = 0; }
    G.ui.notify(`弾薬：${item(it.ammo[ni]).n}`);
  }
  ammoFor(it) { if (!it || !it.ammo) return null; const pref = this.ammoSel[it.id]; if (pref && Inv.count(this.inv, pref) > 0) return pref; return it.ammo.find(a => Inv.count(this.inv, a) > 0) || null; }
  finishReload() { const held = this.held(); if (!held) return; const it = item(held.id); if (!it.ammo) return; const a = this.ammoFor(it); if (!a) return; const n = Math.min(it.mag, Inv.count(this.inv, a)); Inv.removeItem(this.inv, a, n); held.am = n; held.at = a; }
  shoot(held, it) {
    if (this.reloadT > 0) return;
    if (!held.am || held.am <= 0 || (held.at && Inv.count(this.inv, held.at) === 0 && held.am <= 0)) {
      const a = this.ammoFor(it); if (!a) { G.ui.notify('弾薬がありません'); this.cd = 0.5; return; }
      this.reloadT = it.gun ? 1.6 : 0.5; G.audio && G.audio.play('reload'); return;
    }
    const ammo = item(held.at); held.am--; this.cd = it.cd; this.atkT = 0.3;
    const ray = this.aimRay(); const hand = { x: this.pos.x + Math.cos(this.yaw) * -0.3, y: this.pos.y + 1.45, z: this.pos.z + Math.sin(this.yaw) * 0.3 };
    const tp = G.game.aimPoint(ray, 300); let dx = tp.x - hand.x, dy = tp.y - hand.y, dz = tp.z - hand.z; const l = Math.hypot(dx, dy, dz) || 1;
    const sp = it.rng || 60; const spread = it.spread || (it.auto ? 0.012 : 0.004);
    if (it.net) { // v11.9：ネットガン：重みのある放物線（ねらった所に落ちるよう角度を自動で上げる）
      const v = ballistic(hand, tp, 34, 9.8); G.fx.projectile({ x: hand.x, y: hand.y, z: hand.z, vx: v[0], vy: v[1], vz: v[2], g: 9.8, dmg: 0, tor: 0, owner: G.code, kind: 'netP', net: true, hitR: 0.9, life: 4 });
      G.game.netFx('netshot', hand, v.map(q => +q.toFixed(2)), true); G.audio && G.audio.play('netgun'); G.game.shake = Math.max(G.game.shake || 0, 0.08);
      held.d -= 1 / it.dur; if (held.d <= 0) { Inv.removeStack(this.inv, held.u); G.ui.notify(`${it.n} が壊れた`); } return; }
    if (it.pellets || it.boom || it.tek) { // v11：ショットガン（散弾）・ロケット弾（爆発）・TEKライフル（光線）
      const n = it.pellets || 1; dx /= l; dy /= l; dz /= l;
      for (let k = 0; k < n; k++) { const ex = dx + rnd(-spread, spread), ey = dy + rnd(-spread, spread), ez = dz + rnd(-spread, spread);
        G.fx.projectile({ x: hand.x, y: hand.y, z: hand.z, vx: ex * sp, vy: ey * sp, vz: ez * sp, g: it.boom ? 1.5 : it.tek ? 0 : 2, dmg: ammo.dmg * it.dmg, tor: 0, owner: G.code, kind: it.boom ? 'rocket' : it.tek ? 'tek' : 'pellet', boom: it.boom || 0 }); }
      if (it.boom || it.tek) G.game.netFx('tekshot', hand, [+(dx * sp).toFixed(1), +(dy * sp).toFixed(1), +(dz * sp).toFixed(1), it.boom ? 1 : 0], true);
      G.audio && G.audio.play(it.pellets ? 'shotgun' : it.tek ? 'tek' : 'gun'); if (it.boom) G.game.shake = Math.max(G.game.shake || 0, 0.25);
      held.d -= 1 / it.dur; if (held.d <= 0) { Inv.removeStack(this.inv, held.u); G.ui.notify(`${it.n} が壊れた`); } return;
    }
    dx = dx / l + rnd(-spread, spread); dy = dy / l + rnd(-spread, spread); dz = dz / l + rnd(-spread, spread);
    const isStone = held.at === 'stone';
    G.fx.projectile({ x: hand.x, y: hand.y, z: hand.z, vx: dx * sp, vy: dy * sp, vz: dz * sp, g: it.gun ? 2 : 9.8, dmg: (isStone ? it.dmg : ammo.dmg * it.dmg) * (it.gun ? 1 : 1), tor: (isStone ? it.tor : ammo.tor || 0), owner: G.code, kind: it.gun ? (held.at === 'dart_t' ? 'dart' : 'bullet') : isStone ? 'stoneProj' : 'arrow', drop: held.at === 'arrow_s' || held.at === 'arrow_t' ? held.at : null });
    G.audio && G.audio.play(it.gun ? 'gun' : 'bow');
    held.d -= 1 / it.dur; if (held.d <= 0) { Inv.removeStack(this.inv, held.u); G.ui.notify(`${it.n} が壊れた`); }
    if (held.am <= 0 && this.ammoFor(it) && !it.gun) this.reloadT = 0.45;
  }
  throwItem(held, it) {
    this.cd = it.cd; this.atkT = 0.3; const ray = this.aimRay(); const touchCatch = !!it.bola && touchCapture();
    const tp = (touchCatch && captureTarget(this,ray,it.rng)) || G.game.aimPoint(ray, 60);
    const o = { x: this.pos.x, y: this.pos.y + 1.6, z: this.pos.z }, v = ballistic(o, tp, 30, 9.8); // v11.9：ねらった所にちゃんと届くよう、距離に合わせて角度を決める
    G.fx.projectile({ ...o, vx: v[0], vy: v[1], vz: v[2], g: 9.8, dmg: it.dmg, tor: 0, owner: G.code, kind: 'bolaP', bola: true, touchCatch, hitR: 0.7 });
    Inv.removeStack(this.inv, held.u, 1);
  }
  // ---------- インタラクト ----------
  interact() {
    if (G.game.revTgt) return; // v11：蘇生中（長押し）は他の物を調べない
    if (this.mount) { this.dismount(); return; }
    const t = G.game.target; if (!t) { const c = G.game.cmdTgt; if (c && SPECIES[c.sp].ride && !c.baby) { G.game.callRide(c); return; } if (this.nearWater()) this.drinkWater(); return; } // v11.6：遠くの自分の恐竜をねらって ✋／E＝呼んで乗る
    G.game.doInteract(t);
  }
  nearWater() { const p = this.pos; if (this.zone) { if (this.swim) return true; const W = G.world, ax = p.x + Math.sin(this.yaw) * 1.6, az = p.z + Math.cos(this.yaw) * 1.6; return W.waterY(ax, az, this.zone) > W.groundH(ax, az) + 0.2 && p.y < W.waterY(ax, az, this.zone) + 1.6; } return this.swim || G.world.terrainH(p.x + Math.sin(this.yaw) * 1.5, p.z + Math.cos(this.yaw) * 1.5) < SEA - 0.3 && p.y < SEA + 1.5; }
  drinkWater() {
    const ws = this.inv.find(s => s.id === 'waterskin' && s.d < 1);
    if (ws) { ws.d = 1; G.ui.notify('💧 水袋を満たした'); } else { this.wa = Math.min(this.maxWa, this.wa + 18); G.ui.notify('💧 水を飲んだ'); }
    G.audio && G.audio.play('drink');
  }
  // ---------- 騎乗 ----------
  mountTo(c) { this.mount = c.id; c.rider = G.code; this.mst = c.st ?? calcStats(c).st; G.ui.notify(`${c.name || SPECIES[c.sp].n} に乗った`); G.game.refreshPlayerModel(); }
  dismount(force = false) { G.ui.speedFx && G.ui.speedFx(0);
    const c = G.cr.get(this.mount); this.mount = null;
    if (c) { c.rider = null; const off = (c.r || 1) * (c.sc || 1) + 0.8; this.pos.x = c.x + Math.cos(c.ry) * off; this.pos.z = c.z - Math.sin(c.ry) * off; this.pos.y = Math.max(c.y, this.groundAt(this.pos.x, this.pos.z, c.y + 2)); G.cr.sendDismount(c, this.mst); }
    this.vel = { x: 0, y: 0, z: 0 };
  }
  updateMount(dt, I) {
    const c = G.cr.get(this.mount); if (!c || c.dead || c.ko) { this.mount = null; return; }
    if (c.stunU > G.t) { G.ui.notify(`😵 ${c.name || SPECIES[c.sp].n} が疲れ果てて気を失った！（気絶値が限界）`); this.dismount(true); return; }
    const sp = SPECIES[c.sp], st = calcStats(c), W = G.world; const scale = c.sc || 1;
    // 騎乗中の恐竜のスタミナ（ダッシュ・飛行で減り、0になると息切れ：走れない／飛べずに着地）
    if (this.mst <= 0.5 && !this.mexh) { this.mexh = true; G.ui.notify(sp.fly && c.flying ? `😮‍💨 ${c.name || sp.n} のスタミナが切れた！ 地上に降ります` : `😮‍💨 ${c.name || sp.n} のスタミナが切れた！ 休ませると回復します`); }
    if (this.mexh && this.mst >= st.st * 0.3) this.mexh = false;
    const dash = I.sprint && !this.mexh && this.mst > 1;
    // v9：種族ごとの4つの基礎速度（歩き・走り・泳ぎ・飛行）× 移動速度の倍率（％）
    const SPD = speeds(c.sp), air = sp.fly && c.flying, wet = !sp.swim && !sp.fly && c.swimming;
    if (c.netU && G.t >= c.netU) { c.netU = 0; G.ui.notify('🕸️ 恐竜のネットが破れた'); } const nt = c.netU > G.t; // v11.10：乗っている恐竜がネットに捕まると動けない（飛んでいれば墜落）
    let spd = (air ? (dash ? SPD.fly * 1.35 : SPD.fly) : wet ? SPD.swim * (dash ? 1.25 : 1) : dash ? SPD.sprint : SPD.walk * (this.mexh ? 1 : 1.3)) * st.sp * spdMul(c); if (c.baby || nt) spd = 0;
    const cw = crWeight(c); spd *= weightMul(cw, st.wt); if (cw > st.wt) { spd = 0; if (!this.mowN || G.t - this.mowN > 6) { this.mowN = G.t; G.ui.notify(`🏋️ ${c.name || sp.n} は重量オーバーで動けない（${Math.round(cw)}/${Math.round(st.wt)}）`); } }
    const moving = Math.abs(I.mz) + Math.abs(I.mx) > 0.2, big = Math.sqrt(Math.max(1, sp.r * scale));
    if (dash && moving && !air) { this.mst = Math.max(0, this.mst - (st.st / 26) * dt); this.mrest = 1.2; }
    else if (!(sp.fly && c.flying)) { this.mrest = (this.mrest || 0) - dt; if (this.mrest <= 0) this.mst = Math.min(st.st, this.mst + (st.st / 16) * dt); }
    c.st = this.mst;
    const want = I.mz > 0.15 ? 1 : I.mz < -0.15 ? -0.5 : 0;
    // カメラ方向へ旋回
    const camY = I.camYaw; let targetYaw = camY + (I.mx !== 0 ? -I.mx * 0.9 * Math.sign(want || 1) : 0);
    if (Math.abs(I.mz) > 0.15 || Math.abs(I.mx) > 0.15) c.ry += angDiff(c.ry, targetYaw) * Math.min(1, dt * (3.5 / Math.sqrt(scale * (sp.r || 1))));
    const fx = Math.sin(c.ry), fz = Math.cos(c.ry); let move = want !== 0 ? want : (Math.abs(I.mx) > 0.15 ? 0.5 : 0);
    const heavy = Math.sqrt(Math.max(1, (sp.h || 2) * scale / 2.5)); // 大型ほど重くゆっくり加速
    // v9：空中は慣性が大きい（加速はゆっくり、減速はもっとゆっくり＝空気抵抗）。カメラを下に向けて前進すると急降下して加速する
    const effP = (I.camPitch ?? -0.2) + 0.22, diving = air && want > 0 && !this.mexh && (effP < -0.38 || (I.crouch && moving));
    c.diveK = (c.diveK || 0) + ((diving ? 1 : 0) - (c.diveK || 0)) * Math.min(1, dt * 1.5);
    if (air) { const tv = spd * move * (1 + 0.75 * c.diveK), cur = Math.hypot(c.vx || 0, c.vz || 0), k = Math.min(1, dt * (tv > cur ? 1.7 : move ? 0.55 : 1.1) / heavy);
      c.vx = (c.vx || 0) + (fx * tv - (c.vx || 0)) * k; c.vz = (c.vz || 0) + (fz * tv - (c.vz || 0)) * k; }
    else { c.vx = (c.vx || 0) + (fx * spd * move - (c.vx || 0)) * Math.min(1, dt * 4 / heavy); c.vz = (c.vz || 0) + (fz * spd * move - (c.vz || 0)) * Math.min(1, dt * 4 / heavy); }
    if (this.mountDash) { const md = this.mountDash; md.t -= dt; c.vx = fx * md.spd; c.vz = fz * md.spd; if (md.t <= 0) this.mountDash = null; } // 飛びかかり・突進
    if(sp.swim||canStep(W,c,c.x+c.vx*dt,c.z+c.vz*dt)){c.x+=c.vx*dt;c.z+=c.vz*dt}else c.vx=c.vz=0; c.spdNow = Math.hypot(c.vx, c.vz); if (!this.zone) { c.x = clamp(c.x, BOUND.x0, BOUND.x1); c.z = clamp(c.z, BOUND.z0, BOUND.z1); } // v11：地図の端
    const gnd = Math.max(W.groundH(c.x, c.z), G.build.groundAt(c.x, c.z, c.y));
    if (sp.fly) {
      // 離陸：脚で地面を蹴り、翼を大きく広げて上昇（最初の2〜3回は激しく羽ばたく：アニメーション側）
      if (!c.flying && I.jump && !this.mexh && !nt && this.mst > 5 && !c.baby) { c.flying = true; c.vy = 8.5 / Math.sqrt(heavy); this.mst = Math.max(0, this.mst - st.st * 0.03); }
      if (c.flying) {
        const hsp = Math.hypot(c.vx, c.vz); let tvy;
        if (nt) tvy = -14; else if (this.mexh) tvy = -6.5; // スタミナ切れ：滑空しながら強制着陸（ネットなら墜落）
        else if (I.jump) tvy = 7.5 / Math.sqrt(heavy); else if (I.crouch) tvy = -9 - 7 * c.diveK;
        else if (want > 0 && Math.abs(effP) > 0.12) tvy = clamp(Math.sin(effP) * Math.max(hsp, 4) * 1.05, -24, 8); // カメラの上下の向きへ飛ぶ
        else if (!moving) tvy = 0; else tvy = -0.35; // ホバリング／ゆるい滑空
        c.vy = (c.vy || 0) + (tvy - (c.vy || 0)) * Math.min(1, dt * 2.2 / Math.sqrt(heavy));
        const hg = c.y - gnd; if (hg < 3.5 && c.vy < -2.5 && c.diveK < 0.6 && !this.mexh) c.vy = Math.max(c.vy, -2.5 - hg * 0.8); /* 着地前は減速（ブレーキの羽ばたき） */ else if (hg < 2.5 && c.vy < -6) c.vy = -6; // 急降下のまま地面に近づいたら少しだけ引き起こす
        c.y += c.vy * dt; c.y = Math.min(c.y, 320);
        if (c.y <= gnd + 0.05) { c.y = gnd; if (!I.jump || this.mexh || nt) { c.flying = false; c.vy = 0; c.diveK = 0; } else c.vy = Math.max(0, c.vy); }
        // 飛んでいる間のスタミナ：上昇・ホバリングは多く、滑空は少なく、急降下はほぼ使わない
        const drain = c.diveK > 0.5 ? st.st / 400 : I.jump ? st.st / 45 : !moving ? st.st / 55 : dash ? st.st / 28 : st.st / 140;
        this.mst = Math.max(0, this.mst - (drain + (c.carry ? st.st / 160 : 0)) * dt); // v12.2：何かをつかんでいる間は少し多く使う
        // 急降下：風切り音と速度線
        const dk = c.diveK * clamp(hsp / 18, 0, 1); G.ui.speedFx && G.ui.speedFx(dk); if (dk > 0.35) { this.dwT = (this.dwT || 0) - dt; if (this.dwT <= 0) { this.dwT = 0.6; G.audio && G.audio.play('divewind', dk); } }
      } else { c.y = gnd; c.vy = 0; G.ui.speedFx && G.ui.speedFx(0); }
    } else if (sp.swim) {
      const depth = SEA - W.terrainH(c.x, c.z); if (depth < 2.5 && !W.zoneAt(c.x, c.z)) { c.x -= c.vx * dt * 1.5; c.z -= c.vz * dt * 1.5; }
      c.y += ((I.crouch ? -6 : I.jump ? 0 : -1.5) + SEA - 1.5 - c.y) * Math.min(1, dt * 2); c.y = clamp(c.y, W.terrainH(c.x, c.z) + 1, SEA - 1.2);
    } else {
      c.vy = (c.vy || 0) - 22 * dt; if (I.jumpPressed && c.y <= gnd + 0.1 && ['raptor', 'saber', 'direwolf', 'parasaur', 'carno', 'equus', 'thyla', 'iguano', 'megalo'].includes(c.sp) && this.mst > 10 && !this.mexh) { c.vy = 8; this.mst -= 10; }
      c.y += c.vy * dt; const wyC = W.waterY(c.x, c.z), depth = wyC - (this.zone ? W.groundH(c.x, c.z) : W.terrainH(c.x, c.z));
      if (depth > (sp.h || 2) * scale * 0.7) { c.y = Math.max(c.y, wyC - (sp.h || 2) * scale * 0.6); c.vy = Math.max(c.vy, 0); c.swimming = true; } else c.swimming = false;
      if (c.y <= gnd) { c.y = gnd; c.vy = 0; }
    }
    const pos = { x: c.x, y: c.y, z: c.z }; W.collide(pos, (sp.r || 1) * scale * 0.7, (sp.r || 1) * scale); G.build.collide(pos, (sp.r || 1) * scale * 0.7, c.y + 0.4, c.y + (sp.h || 2) * scale, true); c.x = pos.x; c.z = pos.z;
    c.y=Math.max(c.y,W.groundH(c.x,c.z));
    const seat = G.cr.seatPos(c); this.pos.x = seat.x; this.pos.y = seat.y; this.pos.z = seat.z; this.vel.x = c.vx; this.vel.z = c.vz; this.moving = 0;
    this.zone = W.zoneAt(c.x, c.z); this.swim = false; this.under = this.pos.y + 1.2 < W.waterY(c.x, c.z, this.zone);
    if (this.zone && this.zone.kind === 'cave' && !G.cr.caveFit(c)) { G.ui.notify('この恐竜は洞窟に入れない'); this.dismount(true); }
  }
  mountAttack() {
    const c = G.cr.get(this.mount); if (!c) return; return G.cr.rideAction(c, this, 'a'); // v12.1：種族ごとの攻撃へ const sp = SPECIES[c.sp]; this.cd = sp.atk.cd * 0.9; this.atkT = 0.3;
    // v9：攻撃でもスタミナを使う。0のまま無理に攻撃し続けると、恐竜の気絶値が上がる（限界で気を失い振り落とされる）
    const st = calcStats(c), cost = Math.max(3, st.st * 0.035);
    if (this.mst > 1) { this.mst = Math.max(0, this.mst - cost); this.mrest = Math.max(this.mrest || 0, 0.8); }
    else { G.net.ev({ t: 'strain', id: c.id, from: G.code }, (e) => G.cr.applyStrain(e)); if (!this.strN || G.t - this.strN > 3) { this.strN = G.t; G.ui.notify(`😵‍💫 スタミナ切れで無理に攻撃している！ ${c.name || sp.n} の気絶値が上がっていく`); } }
    G.cr.riderAttack(c, this);
  }
  // ---------- セーブ ----------
  serialize() {
    const eq = {}; for (const s of SLOTS) if (this.eq[s]) eq[s] = Inv.serialize([this.eq[s]])[0];
    const hot = this.hot.map(u => { const i = this.inv.findIndex(s => s.u === u); return i; });
    return { name: this.name, look: this.look || null, lvl: this.lvl, xp: Math.round(this.xp), pts: this.pts, ep: this.ep, sl: this.sl, hp: Math.round(this.hp), st: Math.round(this.st), fd: Math.round(this.fd), wa: Math.round(this.wa), tor: Math.round(this.tor),
      inv: Inv.serialize(this.inv), hot, eq, eng: [...this.eng], notes: [...this.notes], boss: this.boss, cv: 125, pos: { x: +this.pos.x.toFixed(1), y: +this.pos.y.toFixed(1), z: +this.pos.z.toFixed(1) }, dead: this.dead, wid: this.lastWid || null, wpos: this.wpos || null, playT: Math.round(this.playT), kills: this.kills, tames: this.tames };
  }
  load(d) {
    if (!d) return; this.name = d.name || this.name; this.look = d.look || this.look || null; this.lvl = d.lvl || 1; this.xp = d.xp || 0; this.pts = d.pts || 0; this.ep = d.ep ?? 6; this.sl = { ...this.sl, ...(d.sl || {}) };
    this.inv = Inv.deserialize(d.inv); this.hot = Array(10).fill(null); (d.hot || []).forEach((i, k) => { if (k < 10 && i >= 0 && this.inv[i]) this.hot[k] = this.inv[i].u; });
    for (const s of SLOTS) this.eq[s] = d.eq && d.eq[s] ? Inv.deserialize([d.eq[s]])[0] : null;
    this.eng = new Set([...(d.eng || []), ...STARTER_ENGRAMS]); this.notes = new Set(d.notes || []); this.boss = d.boss || {};
    this.hp = d.hp ?? this.maxHp; this.st = d.st ?? this.maxSt; this.fd = d.fd ?? this.maxFd; this.wa = d.wa ?? this.maxWa; this.tor = d.tor || 0;
    if (d.pos) this.pos = { ...d.pos }; this.dead = !!d.dead || !d.pos; this.lastWid = d.wid; this.wpos = d.wpos || {}; this.playT = d.playT || 0; this.kills = d.kills || 0; this.tames = d.tames || 0;
    if (this.hp <= 0) this.dead = true;
    // v12.5：洞窟の中で保存していたら：洞窟の形が新しくなったので、岩の中・崖の上などにいないよう入口の広間へ戻す
    if (this.pos && G.world) { const z = G.world.zoneAt(this.pos.x, this.pos.z); if (z && z.kind === 'cave' && (d.cv !== 125 || G.world.caveSolid(z, this.pos.x, this.pos.z))) { this.pos = { x: z.start.x, y: z.y + 0.5, z: z.start.z }; } }
  }
}
