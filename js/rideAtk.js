// v12.1：騎乗中の3系統の攻撃（左クリック＝メイン／右クリック＝サブ・特殊／C＝第3アクション）
// ・種族ごとに違う動き（噛みつき・ひっかき・角・尻尾・踏みつけ・ブレス・つかむ…）
// ・攻撃の「当たる瞬間」（顎が閉じる・尻尾が振り抜かれる）に合わせて当たり判定を出す
import { SPECIES } from './data/species.js';

// 動き（アニメーション）の番号と長さ
// 0噛みつき 1尾のなぎ払い 2突進 3踏みつけ・頭突き 4連続ひっかき 5飛びかかり 6回転 7バレル 8ブレス 9爪の薙ぎ払い 11突き上げ 12デスロール
export const KDUR = { 0: 0.45, 1: 0.55, 2: 0.5, 3: 0.8, 4: 0.75, 5: 0.5, 6: 0.8, 7: 0.7, 8: 0.45, 9: 0.65, 11: 0.5, 12: 0.85 };

// hit＝当たる瞬間（秒・複数なら連続攻撃）、arc＝当たる角度（片側）、rng＝届く距離の倍率、dmg＝攻撃力の倍率、kb＝吹き飛ばし、stun＝動けなくする秒、
// bleed＝出血、meat＝死体からの剥ぎ取り倍率、gath＝採取の倍率、gk＝得意な採取、aoe＝周囲、back＝尾（横と後ろ）、cd＝クールタイム、st＝スタミナ（最大値の割合）
export const MOVES = {
  // ---- メイン（左） ----
  bite: { n: '噛みつき', k: 0, hit: [0.2], arc: 0.85, dmg: 1 },
  hbite: { n: '強力バイト', k: 0, hit: [0.24], arc: 0.8, rng: 1.15, dmg: 1.35, kb: 3, meat: 1.8, lunge: true, shake: 0.12 },
  qbite: { n: '素早い噛みつき', k: 0, hit: [0.13], arc: 0.9, dmg: 0.8, cdm: 0.65 },
  claw2: { n: '前足の連続斬り', k: 4, hit: [0.16, 0.38], arc: 0.95, rng: 0.95, dmg: 0.6, cdm: 0.9, bleed: true },
  peck: { n: 'くちばしでつつく', k: 0, hit: [0.15], arc: 0.95, dmg: 0.9, cdm: 0.8 },
  horn: { n: '角で突き上げ', k: 11, hit: [0.25], arc: 0.8, rng: 1.05, dmg: 1.05, kb: 5 },
  tusk: { n: '牙で振り払う', k: 11, hit: [0.25], arc: 1.0, rng: 1.05, dmg: 1.0, kb: 5 },
  slash: { n: '爪で薙ぎ払い', k: 9, hit: [0.3], arc: 1.2, rng: 1.05, dmg: 1.0, gath: 1.2 },
  tailA: { n: '尾のトゲ', k: 1, hit: [0.28], arc: 2.4, rng: 1.1, dmg: 1.0, back: true, kb: 3 },
  stompA: { n: '踏みつけ', k: 3, hit: [0.45], aoe: 0.9, dmg: 0.9, kb: 6, shake: 0.2 },
  // ---- サブ（右） ----
  stomp: { n: '踏みつけ・頭突き', k: 3, hit: [0.42], aoe: 1, dmg: 1.5, kb: 11, stun: 0.8, cd: 5, st: 0.08, shake: 0.35 },
  claws: { n: '両前足の連続ひっかき', k: 4, hit: [0.15, 0.33, 0.52], arc: 0.95, dmg: 0.6, bleed: true, cd: 5, st: 0.07 },
  tailS: { n: '尻尾なぎ払い', k: 1, hit: [0.3], arc: 2.6, rng: 1.25, dmg: 1.2, kb: 8, cd: 5, st: 0.07, back: true },
  smash: { n: 'テイルスマッシュ', k: 1, hit: [0.32], arc: 2.6, rng: 1.3, dmg: 1.4, kb: 9, cd: 2.5, st: 0.05, back: true, gath: 2.5, gk: 'rock', shake: 0.15 },
  mace: { n: 'トゲ球の叩きつけ', k: 1, hit: [0.32], arc: 2.2, rng: 1.25, dmg: 1.3, kb: 7, cd: 2.5, st: 0.05, back: true, gath: 2.5, gk: 'stone', shake: 0.15 },
  reap: { n: '繊細採取・重斬撃', k: 9, hit: [0.3], arc: 1.4, rng: 1.2, dmg: 1.6, pierce: true, cd: 2.5, st: 0.05, gath: 2.5, gk: 'plant' },
  droll: { n: 'デスロール', k: 12, hit: [0.35, 0.62], arc: 0.85, rng: 1.05, dmg: 0.85, stun: 1.5, cd: 6, st: 0.08 },
  headb: { n: '頭突き', k: 11, hit: [0.25], arc: 0.85, rng: 1.1, dmg: 1.5, kb: 10, stun: 0.6, cd: 5, st: 0.07 },
  pounce: { n: '飛びかかり拘束・出血爪', k: 5, sp: { k: 'pounce', cd: 7, dist: 9, pin: 2.5, size: 1.15, bleed: true }, st: 0.1 },
  charge: { n: '角突き突進', k: 2, sp: { k: 'charge', cd: 8, dist: 13, dmg: 2.2, kb: 12 }, st: 0.12 },
  trikeC: { n: 'チャージ突撃', k: 2, sp: { k: 'charge', cd: 8, dist: 15, dmg: 2.4, kb: 13 }, st: 0.12 },
  spin: { n: '水中スピンテール', k: 6, sp: { k: 'spin', cd: 6, r: 6.5, stun: 3, water: true }, st: 0.08, alt: 'tailS' },
  barrel: { n: 'バレルスピン', k: 7, sp: { k: 'barrel', cd: 3.5, fly: true }, st: 0.1 },
  grab: { n: 'つかむ・放す', grab: true },
  breath: { n: 'エレメントブレス（長押し）', k: 8, breath: true, st: 0.16 },
  // ---- 第3アクション（C） ----
  roarBig: { n: '圧倒的威嚇咆哮', sp: { k: 'roar', cd: 14, r: 34, fear: 9, size: 0.6 }, shake: 0.5 },
  roar: { n: '威嚇の咆哮', sp: { k: 'roar', cd: 14, r: 24, fear: 7, size: 0.5 }, shake: 0.25 },
  courage: { n: '勇気と恐怖の咆哮', sp: { k: 'courage', cd: 40, r: 34, fear: 10, buff: 30, size: 0.85 }, shake: 0.4 },
  bellow: { n: '威嚇の鳴き声', sp: { k: 'scare', cd: 12, r: 22, fear: 7, size: 0.6, carnOnly: true } },
  pscare: { n: '威嚇の鳴き声（索敵）', sp: { k: 'scare', cd: 12, r: 26, fear: 8, size: 0.75, carnOnly: true } },
  screech: { n: '金切り声', sp: { k: 'scare', cd: 12, r: 22, fear: 6, size: 0.45 } },
  thrum: { n: '威嚇の脈動', sp: { k: 'scare', cd: 12, r: 22, fear: 6, size: 0.5 } },
  rollT: { n: '体を丸めて転がる', sp: { k: 'roll', cd: 0.6 } },
  // v12.3：グリフィン・スノーアウル
  swoop: { n: '急降下キック', k: 5, hit: [0.25], arc: 1.0, rng: 1.3, dmg: 1.8, kb: 10, stun: 0.6, cd: 6, st: 0.1, lunge: true, air: true, shake: 0.2 },
  talon: { n: '鉤爪の連続斬り', k: 4, hit: [0.16, 0.38], arc: 0.95, rng: 1.0, dmg: 0.7, cdm: 0.9, bleed: true },
  heal: { n: '癒やしの鳴き声', sp: { k: 'heal', cd: 30, r: 22, amt: 0.15 } },
};

// 種族ごとの [メイン, サブ, 第3]
const SET = {
  rex: ['hbite', 'stomp', 'roarBig'], giga: ['hbite', 'stomp', 'roarBig'], acro: ['hbite', 'stomp', 'roarBig'], yuty: ['hbite', 'stomp', 'courage'], allo: ['hbite', 'tailS', 'roar'], spino: ['hbite', 'claws', 'roarBig'],
  raptor: ['qbite', 'pounce', 'roar'], deinon: ['qbite', 'pounce', 'roar'], thyla: ['claw2', 'pounce', 'roar'], saber: ['qbite', 'pounce', 'roar'], troodon: ['qbite', 'pounce', 'roar'],
  carno: ['qbite', 'charge', 'roar'], cerato: ['qbite', 'charge', 'roar'], bary: ['qbite', 'spin', 'roar'],
  sarco: ['bite', 'droll', 'roar'], kapro: ['bite', 'droll', 'roar'], megalania: ['bite', 'droll', 'roar'],
  direwolf: ['qbite', 'claws', 'roar'], hyaeno: ['qbite', 'claws', 'roar'], andrew: ['hbite', 'headb', 'roar'], daeodon: ['bite', 'headb', 'roar'], direbear: ['claw2', 'claws', 'roar'],
  trike: ['horn', 'trikeC', 'bellow'], pachyrh: ['horn', 'trikeC', 'bellow'], styraco: ['horn', 'trikeC', 'bellow'], rhino: ['horn', 'trikeC', 'bellow'], pachy: ['horn', 'headb', 'bellow'],
  stego: ['tailA', 'tailS', 'bellow'], kentro: ['tailA', 'tailS', 'bellow'], saurope: ['tailA', 'tailS', 'bellow'], ankylo: ['bite', 'smash', 'bellow'], doed: ['tailA', 'mace', 'rollT'], theri: ['slash', 'reap', 'bellow'],
  mammoth: ['tusk', 'stomp', 'bellow'], megather: ['slash', 'claws', 'bellow'], chalico: ['slash', 'headb', 'bellow'],
  bronto: ['stompA', 'tailS', 'bellow'], diplo: ['stompA', 'tailS', 'bellow'], brachio: ['stompA', 'tailS', 'bellow'], paracer: ['stompA', 'headb', 'bellow'],
  parasaur: ['bite', 'tailS', 'pscare'],
  ptera: ['peck', 'barrel', 'screech'], tape: ['peck', 'barrel', 'screech'], terator: ['peck', 'barrel', 'screech'], rhampho: ['peck', 'barrel', 'screech'], dimorph: ['peck', 'barrel', 'screech'],
  argent: ['peck', 'grab', 'screech'], griffin: ['talon', 'swoop', 'screech'], snowowl: ['peck', 'grab', 'heal'], quetz: ['peck', 'grab', 'screech'], pela: ['peck', 'grab', 'screech'],
  wyv_fire: ['bite', 'breath', 'roar'], wyv_light: ['bite', 'breath', 'roar'], wyv_poison: ['bite', 'breath', 'roar'],
};
export function rideSet(sp) {
  if (SET[sp]) return SET[sp]; const s = SPECIES[sp] || {};
  if (s.swim) return ['bite', 'droll', 'thrum'];
  if (s.fly) return ['peck', 'barrel', 'screech'];
  return s.diet === 'herb' ? ['bite', 'headb', 'bellow'] : ['bite', 'headb', 'roar'];
}
export const rideMove = (sp, slot) => MOVES[rideSet(sp)[slot === 'a' ? 0 : slot === 'b' ? 1 : 2]];
