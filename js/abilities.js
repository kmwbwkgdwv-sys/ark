// v8：生き物の役割と固有能力（戦闘・資源採取・移動・特殊能力）
// ・騎乗中に「特技」（キーボード X ／ スマホは右下の特技ボタン）
// ・乗っていなくても働く常時の能力（水辺で強くなる・正面に強い・素材を軽くする・索敵・肩乗せの保温など）
// ・野生の個体も特技を使う（ラプトルの飛びかかり、ティラノの咆哮、ユウティの恐怖の咆哮、アロの出血、バリオの回転）
import { G } from './state.js';
import { SPECIES, calcStats } from './data/species.js';
import { item } from './data/items.js';
import { SEA } from './world.js';

export const ABIL = {
  // ① 肉食（戦闘・護衛・ボス戦）
  rex: { role: '戦闘の主力', sp: { k: 'roar', n: '威嚇の咆哮', cd: 14, r: 34, fear: 9, size: 0.6 }, desc: '圧倒的な体力と攻撃力。咆哮で周りの小さな生き物を怯えさせて追い払う' },
  spino: { role: '戦闘（水陸両用）', water: { spd: 1.45, dmg: 1.4, t: 10 }, desc: '水に触れると10秒間、移動速度×1.45・攻撃力×1.4' },
  yuty: { role: '戦闘・味方の強化', sp: { k: 'courage', n: '勇気と恐怖の咆哮', cd: 40, r: 34, fear: 10, buff: 30, size: 0.85 }, desc: '咆哮で味方（自分と仲間の恐竜）の攻撃力+25%・受けるダメージ-20%（30秒）。野生の相手は怯えて逃げる' },
  allo: { role: '戦闘（群れ）', pack: { n: 3, dmg: 1.25, bleed: true }, desc: '3頭以上の群れで攻撃力+25%。群れのリーダーのかみつきは出血（じわじわダメージ）' },
  bary: { role: '戦闘・洞窟攻略', sp: { k: 'spin', n: '回転攻撃', cd: 6, r: 6.5, stun: 3, water: true }, cave: true, desc: '水の中で回転攻撃：まわりの相手を3秒動けなくする。洞窟にも乗って入れる' },
  raptor: { role: '狩り', sp: { k: 'pounce', n: '飛びかかり', cd: 7, dist: 9, pin: 3, size: 1.15 }, desc: '素早い飛びかかりで小さめの相手を押さえ込む（3秒動けない）' },
  // ② 草食（資源採取・運搬）
  trike: { role: '序盤の相棒・ベリー採取', sp: { k: 'charge', n: '突進', cd: 9, dist: 14, dmg: 2.2 }, front: 0.45, desc: '突進攻撃。正面から受けるダメージを45%軽減。ベリーとわらをたくさん採る' },
  ankylo: { role: '鉱石の採掘', wr: { metal: 0.25, crystal: 0.25, obsidian: 0.25, stone: 0.5, flint: 0.5, abyssite: 0.5 }, desc: '尻尾のハンマーで金属・水晶・黒曜石を大量に採掘。持ち物の鉱石の重さを75%軽減' },
  doed: { role: '石の採取・高速移動', sp: { k: 'roll', n: '転がる（切り替え）', cd: 0.6 }, roll: 2.2, wr: { stone: 0.25, flint: 0.5 }, desc: '体を丸めて高速で転がる（移動速度×2.2）。石を大量に採り、石の重さを75%軽減' },
  theri: { role: '木材・繊維の採取', desc: '巨大な爪で木材・繊維・レアフラワーを最高効率で採る。ふだんは温厚だが、近づきすぎると襲ってくる' },
  parasaur: { role: '索敵・荷物運び', radar: 70, sp: { k: 'scare', n: '威嚇の鳴き声', cd: 12, r: 26, fear: 8, size: 0.75, carnOnly: true }, desc: '乗る・連れていると、70m以内の敵対的な生き物が赤く光って見える。鳴き声で小型の肉食を追い払う' },
  // ③ 飛行（空の移動・輸送・空中戦）
  ptera: { role: '序盤の高速飛行', sp: { k: 'barrel', n: 'バレルロール', cd: 3.5, fly: true }, desc: '速く飛べるが、スタミナと積載量は少ない。空中でバレルロール：一瞬だけ攻撃を受けず、まわりを攻撃' },
  argent: { role: '空の輸送', wr: { metal: 0.5, stone: 0.5, wood: 0.5, ingot: 0.5, obsidian: 0.5, crystal: 0.5, thatch: 0.5, fiber: 0.5, rawmeat: 0.5, hide: 0.5, flint: 0.5 }, desc: '高い積載量で、素材の重さを50%軽減。小〜中型の生き物を足でつかんで運べる' },
  // ④ 海・洞窟
  mega: { role: '海の捕食者', desc: '外洋の速いハンター。テイムすると海の移動の主力になる' },
  mosa: { role: '深海探索の主力', deep: true, desc: '深海に生きる巨大な海生爬虫類。深い海の水圧も平気' },
  basilo: { role: '深海探索の要', deep: true, immune: ['shock'], desc: '深い海の水圧ダメージを受けず、電気ウナギなどの電撃も効かない' },
  scorp: { role: '洞窟の危険生物', desc: '毒針で気絶値を上げる' },
  spider: { role: '洞窟の危険生物', desc: '毒のかみつきで気絶値を上げる' },
  arthro: { role: '洞窟の危険生物', desc: '酸を吐いて防具の耐久度を大きく削る' },
  bat: { role: '洞窟の危険生物', desc: '暗い洞窟に群れで潜む' },
  // ⑤ v11.7：追加の恐竜
  acro: { role: '戦闘の主力（中盤）', sp: { k: 'roar', n: '威嚇の咆哮', cd: 16, r: 28, fear: 7, size: 0.55 }, desc: '背中の高い棘が目印の大型肉食恐竜。咆哮で小さな生き物を追い払う' },
  cerato: { role: '戦闘（沼地）', desc: '鼻の角が特徴の肉食恐竜。沼地や川辺に棲む' },
  deinon: { role: '狩り（雪山）', sp: { k: 'pounce', n: '飛びかかり', cd: 6, dist: 11, pin: 3, size: 1.3 }, desc: 'ラプトルより大きく、寒い山に群れで棲む。飛びかかって押さえ込む' },
  troodon: { role: '夜の狩人', desc: '夜行性の小さな肉食恐竜。かみつきで気絶値を上げてくる。夜は特に危険' },
  ovirap: { role: '小さな相棒', desc: '卵が大好きな小型恐竜。臆病ですぐに逃げる' },
  maia: { role: 'ベリー・わらの採取', desc: '草食の子育て上手。ベリーとわらをたくさん集める' },
  gastor: { role: '速い地上の移動', desc: '飛べない巨大な鳥。足が速く、平原を駆け回る' },
  pachyrh: { role: '序盤の相棒（寒冷地）', sp: { k: 'charge', n: '突進', cd: 9, dist: 12, dmg: 2.0 }, front: 0.35, desc: '鼻のこぶとフリルで正面からの攻撃に強い。突進攻撃' },
  styraco: { role: '序盤の相棒（突進）', sp: { k: 'charge', n: '突進', cd: 8, dist: 15, dmg: 2.3 }, front: 0.4, desc: 'トゲのフリルと長い鼻の角。突進攻撃が強く、正面からのダメージを軽減' },
  brachio: { role: '巨大な運搬役', desc: '首が高い巨大な草食恐竜。木材・ベリー・わらを大量に採り、たくさん運べる' },
  proto: { role: '小さな草食恐竜', desc: '海岸や草原で群れる小さなフリルの恐竜。おとなしい' },
  dimetro: { role: '保温・沼の番人', desc: '背中の帆で体温を調節する単弓類。沼地に棲む' },
  saurope: { role: '防御の要', front: 0.3, desc: '肩のトゲとよろいで守りが固い。正面からのダメージを軽減' },
  chalico: { role: 'ベリー・わらの採取', desc: '長い前足のかぎ爪で枝を引き寄せる大型の哺乳類' },
  andrew: { role: '戦闘（哺乳類）', desc: '巨大な頭を持つ肉食の哺乳類。かみつきが強い' },
  direbear: { role: '戦闘・ベリー採取', desc: '雪山や森に棲む大きな熊。戦いにも採取にも強い' },
  hyaeno: { role: '群れの狩人', desc: '群れで獲物を追い回す小型の肉食哺乳類' },
  phiomia: { role: '序盤の運搬', desc: 'おとなしい小さな象の仲間。序盤から乗れて荷物を運べる' },
  terator: { role: '空の移動（中盤）', desc: '大きな翼の鳥。スタミナが多く長く飛べる' },
  rhampho: { role: '海辺の小さな翼竜', desc: '海辺や川辺を飛び回る小さな翼竜' },
  helico: { role: '海の狩人', desc: 'ぐるぐる巻きの歯をもつ古代のサメの仲間' },
  krono: { role: '海の戦闘の主力', desc: '巨大な頭の海生爬虫類。モササウルスに次ぐ海の強者' },
  griffin: { role: '空の狩人・運び手', desc: '速く飛ぶ。右で急降下キック（大きく吹き飛ばす）。味方や中型までの生き物を足でつかんで運べる（F／🦅）' }, // v12.3
  snowowl: { role: '雪原の癒やし手・運び手', desc: 'C の鳴き声でまわりの仲間とテイム恐竜の体力を回復。味方や小型の生き物をつかんで運べる（右／F）' },
  otter: { role: '肩乗せ・保温', shoulder: { hypo: 25, hyper: 25 }, desc: '肩に乗せると、寒さと暑さに強くなる（耐寒+25・耐暑+25）' },
};
export const specialOf = (sp) => ABIL[sp] && ABIL[sp].sp || null;
export function abilityInfo(sp) { const a = ABIL[sp]; if (!a) return null; return { role: a.role, desc: a.desc, sp: a.sp ? a.sp.n : null }; }

// ---- 重さ（素材を軽くする能力） ----
export function crWeight(c) {
  const wr = ABIL[c.sp] && ABIL[c.sp].wr; let w = 0;
  for (const s of c.inv || []) { const it = item(s.id); w += (it.w || 0) * s.q * (wr && wr[s.id] != null ? wr[s.id] : 1); } return w;
}
// ---- 攻撃力・受けるダメージ・速さの倍率 ----
export function dmgMul(c) {
  const a = ABIL[c.sp]; let m = 1;
  if (c.courageT > G.t) m *= 1.25;
  if (a && a.water && c.wetT > 0) m *= a.water.dmg;
  if (a && a.pack && c.tamed) { let n = 0; for (const o of G.cr.list.values()) if (o.sp === c.sp && o.tamed && !o.dead && o.owner === c.owner && Math.abs(o.x - c.x) < 25 && Math.abs(o.z - c.z) < 25) n++; if (n >= a.pack.n) m *= a.pack.dmg; }
  return m;
}
export function takenMul(c, ax, az) {
  const a = ABIL[c.sp]; let m = 1;
  if (c.courageT > G.t) m *= 0.8;
  if (c.barrelT > G.t) return 0; // バレルロール中は当たらない
  if (a && a.front && ax != null) { const dx = ax - c.x, dz = az - c.z, l = Math.hypot(dx, dz) || 1; if ((Math.sin(c.ry) * dx + Math.cos(c.ry) * dz) / l > 0.35) m *= 1 - a.front; }
  return m;
}
export function spdMul(c) { const a = ABIL[c.sp]; let m = 1; if (a && a.water && c.wetT > 0) m *= a.water.spd; if (a && a.roll && c.rolling) m *= a.roll; return m; }
const inWater = (c) => { const W = G.world; return !c.zone && (c.swimming || (W.terrainH && W.terrainH(c.x, c.z) < SEA - 0.4)); };
const sizeOf = (c) => SPECIES[c.sp].r * G.cr.scaleOf(c);

// ---- 毎フレーム（ホスト） ----
export function abilTick(dt) {
  for (const c of G.cr.list.values()) {
    if (c.dead) continue; const a = ABIL[c.sp];
    if (a && a.water) { if (inWater(c)) c.wetT = a.water.t; else if (c.wetT > 0) c.wetT -= dt; }
    if (c.bleedT > 0) { c.bleedT -= dt; const st = calcStats(c); c.hp -= st.hp * 0.012 * dt; if (c.hp <= 0 && !c.dead) G.cr.damage(c, 1, 0, c.bleedBy || {}); }
    if (a && a.sp && !c.tamed && !c.ko && !c.sleeping && c.target && !(c.warnT > 0) && !(c.netU > G.t) && (c.spCd || 0) <= G.t) wildSpecial(c, a); // v12：威嚇が終わるまで特技は使わない
    if (c.rolling && !c.rider) c.rolling = false;
  }
}
// 野生の個体の特技
function wildSpecial(c, a) {
  const tp = G.cr.targetPos(c.target); if (!tp) return; const d = Math.hypot(tp.x - c.x, tp.z - c.z), k = a.sp.k;
  if (k === 'pounce' && d < 8 && d > 2.5) { c.spCd = G.t + 12; applySpecial({ id: c.id, k, x: c.x, z: c.z, ry: Math.atan2(tp.x - c.x, tp.z - c.z), wild: true }); }
  else if ((k === 'roar' || k === 'courage') && d < 30) { c.spCd = G.t + (k === 'roar' ? 30 : 45); applySpecial({ id: c.id, k, x: c.x, z: c.z, ry: c.ry, wild: true }); }
  else if (k === 'spin' && d < 6 && inWater(c)) { c.spCd = G.t + 10; applySpecial({ id: c.id, k, x: c.x, z: c.z, ry: c.ry, wild: true }); }
  else if (k === 'charge' && d < 13 && d > 4) { c.spCd = G.t + 14; applySpecial({ id: c.id, k, x: c.x, z: c.z, ry: Math.atan2(tp.x - c.x, tp.z - c.z), wild: true }); }
  else c.spCd = G.t + 1;
}
// 群れのリーダー（野生のアロサウルス）のかみつきは出血
export function onBite(c, t) {
  const a = ABIL[c.sp]; if (!(a && a.pack && a.pack.bleed && (c.packLead || (c.tamed && dmgMul(c) > 1)))) return null;
  if (t.k === 'c') { const o = G.cr.get(t.id); if (o) { o.bleedT = 8; o.bleedBy = { cr: c.id }; } return null; }
  return 'bleed';
}

// ---- 騎乗中の特技（乗っている人の端末） ----
export function riderSpecial(c, pl) {
  const a = ABIL[c.sp]; if (!a || !a.sp) return false; const S = a.sp;
  if ((c.mySpCd || 0) > G.t) { G.ui.notify(`特技「${S.n}」はあと${Math.ceil(c.mySpCd - G.t)}秒`); return true; }
  if (S.water && !inWater(c)) { G.ui.notify(`「${S.n}」は水の中でしか使えない`); return true; }
  if (S.fly && !c.flying) { G.ui.notify(`「${S.n}」は飛んでいる時だけ`); return true; }
  c.mySpCd = G.t + S.cd;
  if (S.k === 'roll') { c.rolling = !c.rolling; G.ui.notify(c.rolling ? '体を丸めて転がる！（もう一度で戻る）' : '転がるのをやめた'); G.net.ev({ t: 'special', id: c.id, k: 'roll', on: c.rolling, from: G.code }, applySpecial); return true; }
  if (S.k === 'pounce' || S.k === 'charge') pl.mountDash = { t: S.k === 'charge' ? 0.7 : 0.38, spd: S.k === 'charge' ? 19 : 24 };
  if (S.k === 'barrel') c.barrelT = G.t + 0.7;
  const fx = Math.sin(c.ry), fz = Math.cos(c.ry), ahead = S.dist ? S.dist * 0.8 : 0;
  G.net.ev({ t: 'special', id: c.id, k: S.k, x: c.x + fx * ahead, z: c.z + fz * ahead, ry: c.ry, from: G.code }, applySpecial);
  G.ui.notify(`特技：${S.n}`); return true;
}
// v12.1：騎乗の3系統の攻撃から使う特技（種族の表にない特技も、内容をいっしょに送る）
export function riderSpecialS(c, pl, S) {
  if (S.k === 'roll') { c.rolling = !c.rolling; G.ui.notify(c.rolling ? '体を丸めて転がる！（もう一度Cで戻る）' : '転がるのをやめた'); G.net.ev({ t: 'special', id: c.id, k: 'roll', on: c.rolling, S, from: G.code }, applySpecial); return; }
  if (S.k === 'pounce' || S.k === 'charge') pl.mountDash = { t: S.k === 'charge' ? 0.7 : 0.38, spd: S.k === 'charge' ? 19 : 24 };
  if (S.k === 'barrel') c.barrelT = G.t + 0.7;
  const fx = Math.sin(c.ry), fz = Math.cos(c.ry), ahead = S.dist ? S.dist * 0.8 : 0;
  G.net.ev({ t: 'special', id: c.id, k: S.k, x: c.x + fx * ahead, z: c.z + fz * ahead, ry: c.ry, S, from: G.code }, applySpecial);
}
// ---- 特技の効果（ホストで計算） ----
export function applySpecial(e) {
  const C = G.cr, c = C.get(e.id); if (!c || c.dead) return; const a = ABIL[c.sp]; const S = e.S || (a && a.sp); if (!S) return; const s = SPECIES[c.sp], st = calcStats(c), me = sizeOf(c);
  const foes = (r, x = c.x, z = c.z) => { const out = []; for (const o of C.list.values()) { if (o === c || o.dead || o.area !== c.area || o.boss || o.carriedBy) continue; if (c.tamed ? (o.tamed && o.owner === c.owner) || o.rider : !(o.tamed || o.rider)) continue; if (Math.hypot(o.x - x, o.z - z) < r + sizeOf(o)) out.push(o); } return out; };
  const people = (r, x = c.x, z = c.z) => c.tamed ? [] : G.game.playerPositions().filter(p => !p.dead && p.area === c.area && Math.hypot(p.x - x, p.z - z) < r);
  const scare = (o, t) => { o.fleeFrom = { x: c.x, z: c.z }; o.fleeT = t; o.target = null; o.calmT = null; o.state = 'flee'; };
  c.roarT = 0;
  if (S.k === 'roll') { c.rolling = !!e.on; return; }
  if (S.k === 'heal') { // v12.3：スノーアウルの癒やしの鳴き声：まわりのテイム恐竜（同じ持ち主）とプレイヤーの体力を回復
    let n = 0; for (const o of C.list.values()) { if (o.dead || !o.tamed || o.owner !== c.owner || o.area !== c.area || Math.hypot(o.x - c.x, o.z - c.z) > S.r) continue; const os = calcStats(o); o.hp = Math.min(os.hp, o.hp + os.hp * S.amt); o.dirty = true; n++; }
    for (const p of G.game.playerPositions()) { if (p.dead || Math.hypot(p.x - c.x, p.z - c.z) > S.r) continue; if (p.code === G.code) G.player.hp = Math.min(G.player.maxHp, G.player.hp + G.player.maxHp * S.amt); else G.game.sendTo(p.code, { t: 'healp', f: S.amt }); n++; }
    G.game.netFx('rroar', { x: c.x, y: c.y + 1.5, z: c.z }, [+me.toFixed(1), 2]); G.game.netFx('heal', { x: c.x, y: c.y + 1, z: c.z }, [S.r]); if (e.from) G.game.sendTo(e.from, { t: 'note', m: `💚 癒やしの鳴き声：${n}体・人を回復した` }); return; }
  if (S.k === 'roar' || S.k === 'courage' || S.k === 'scare') {
    c.roarT = e.wild ? 2.4 : 1.4; G.game.netFx('rroar', { x: c.x, y: c.y + SPECIES[c.sp].h * G.cr.scaleOf(c) * 0.7, z: c.z }, [+me.toFixed(1), S.k !== 'scare' ? 0 : s.fly ? 2 : s.swim ? 3 : 1]); // v12.1：咆哮の音と揺れはみんなの画面で
    for (const o of foes(S.r)) { const os = SPECIES[o.sp]; if (S.carnOnly && os.diet !== 'carn') continue; if (sizeOf(o) <= me * S.size) scare(o, o.tamed ? 3 : S.fear); }
    if (S.k === 'courage') { // 味方を強化
      const until = G.t + S.buff;
      for (const o of C.list.values()) if (!o.dead && o.area === c.area && Math.hypot(o.x - c.x, o.z - c.z) < S.r && (c.tamed ? o.tamed && o.owner === c.owner : !o.tamed)) o.courageT = until;
      if (c.tamed) for (const p of G.game.playerPositions()) if (!p.dead && Math.hypot(p.x - c.x, p.z - c.z) < S.r) { if (p.code === G.code) G.player.courageT = G.t + S.buff; else G.game.sendTo(p.code, { t: 'buff', k: 'courage', d: S.buff }); }
    }
    return;
  }
  const dmg = s.me * st.me * dmgMul(c);
  if (S.k === 'pounce') {
    if (e.wild) { // 野生のラプトル：プレイヤーや小さな恐竜に飛びかかる
      const fx = Math.sin(e.ry), fz = Math.cos(e.ry); c.ry = e.ry; c.leapT = G.t + 0.35; c.leapSpd = 18; c.atkT = 0.45; c.atkFlag = true;
      const hx = c.x + fx * 6, hz = c.z + fz * 6;
      for (const p of people(3.2, hx, hz)) { if (p.mt) continue; if (!c.tamed) C.defendOwner(p.code, c); if (p.code === G.code) { G.player.hurt(dmg * 1.3, 0, C.label(c)); G.player.pinT = G.t + 1.4; G.ui.notify('ラプトルに押さえ込まれた！'); } else G.game.sendTo(p.code, { t: 'dmg', a: dmg * 1.3, tor: 0, n: C.label(c), pin: 1.4 }); }
      for (const o of foes(3, hx, hz)) if (sizeOf(o) <= me * S.size) { o.bolaT = 2; C.damage(o, dmg * 1.3, 0, { cr: c.id }); }
      return;
    }
    let best = null, bd = 4.5; for (const o of foes(4.5, e.x, e.z)) { const d = Math.hypot(o.x - e.x, o.z - e.z); if (d < bd) { bd = d; best = o; } }
    if (best) { C.damage(best, dmg * 1.5, 0, { cr: c.id, fx: c.x, fz: c.z }); if (sizeOf(best) <= me * S.size) best.bolaT = S.pin; if (S.bleed && !best.dead) { best.bleedT = 8; best.bleedBy = { cr: c.id }; } c.atkT = 0.45; c.atkFlag = true; G.game.netFx('ratk', { x: best.x, y: best.y + 1, z: best.z }, [1, 5]); }
    return;
  }
  if (S.k === 'charge') {
    const fx = Math.sin(e.ry), fz = Math.cos(e.ry); c.atkT = 0.6; c.atkFlag = true;
    if (e.wild) { c.ry = e.ry; c.leapT = G.t + 0.6; c.leapSpd = 15; c.chargeU = G.t + 0.6; c.atkK = 2; } // v12：角を下げた突進の姿勢・大きく吹き飛ばす
    const hx = e.wild ? c.x + fx * 8 : e.x, hz = e.wild ? c.z + fz * 8 : e.z;
    for (const o of foes(4.5, hx, hz)) { C.damage(o, dmg * S.dmg, 0, { cr: c.id, fx: c.x, fz: c.z }); scare(o, 1.2); if (S.kb && !o.dead) { o.kbU = G.t + 0.4; const dx = o.x - c.x, dz = o.z - c.z, l = Math.hypot(dx, dz) || 1, k = S.kb * Math.min(1.6, me / Math.max(0.3, sizeOf(o))); o.vx = (o.vx || 0) + dx / l * k; o.vz = (o.vz || 0) + dz / l * k; if (!SPECIES[o.sp].fly && !SPECIES[o.sp].swim) o.vy = Math.max(o.vy || 0, k * 0.3); } } // v12.1：大きく吹き飛ばす
    for (const p of people(4, hx, hz)) { if (p.mt) continue; if (!c.tamed) C.defendOwner(p.code, c); const kb = { from: [c.x, c.z], sz: +sizeOf(c).toFixed(1), km: 2.2 }; if (p.code === G.code) G.player.hurt(dmg * S.dmg, 0, C.label(c), false, kb); else G.game.sendTo(p.code, { t: 'dmg', a: dmg * S.dmg, tor: 0, n: C.label(c), kb: kb.from, sz: kb.sz, km: kb.km }); }
    return;
  }
  if (S.k === 'spin') {
    c.spinT = G.t + 0.8; c.atkT = 0.6; c.atkFlag = true;
    for (const o of foes(S.r)) { C.damage(o, dmg * 1.2, 0, { cr: c.id, fx: c.x, fz: c.z }); o.bolaT = S.stun; }
    for (const p of people(S.r)) { if (p.mt) continue; if (!c.tamed) C.defendOwner(p.code, c); if (p.code === G.code) { G.player.hurt(dmg, 25, C.label(c)); G.player.pinT = G.t + 1.5; } else G.game.sendTo(p.code, { t: 'dmg', a: dmg, tor: 25, n: C.label(c), pin: 1.5 }); }
    return;
  }
  if (S.k === 'barrel') { c.barrelT = G.t + 0.7; for (const o of foes(4)) C.damage(o, dmg * 0.8, 0, { cr: c.id }); }
}

// ---- 索敵（パラサウロロフス） ----
let radarAt = 0, radarOn = false;
export function radarActive() {
  const now = performance.now() / 1000; if (now - radarAt < 0.7) return radarOn; radarAt = now; radarOn = false; const p = G.player; if (!p) return false;
  const m = p.mount && G.cr.get(p.mount); if (m && ABIL[m.sp] && ABIL[m.sp].radar) return (radarOn = true);
  for (const c of G.cr.list.values()) if (c.tamed && !c.dead && c.owner === G.code && ABIL[c.sp] && ABIL[c.sp].radar && Math.hypot(c.x - p.pos.x, c.z - p.pos.z) < 25) return (radarOn = true);
  return false;
}
export const isThreat = (c) => !c.tamed && !c.dead && !c.ko && SPECIES[c.sp].temper === 'aggressive';

// ---- 肩乗せ（カワウソ） ----
let shAt = 0, shPet = null;
export function shoulderPet() {
  const now = performance.now() / 1000; if (now - shAt < 0.4) return shPet; shAt = now; shPet = null;
  for (const c of G.cr.list.values()) if (c.tamed && !c.dead && c.cmd === 'shoulder' && c.owner === G.code) { shPet = c; break; } return shPet;
}
export function shoulderInsul() { const c = shoulderPet(); const a = c && ABIL[c.sp] && ABIL[c.sp].shoulder; return a || null; }
