// 共有ゲーム状態
export const G = {
  R: null, world: null, player: null, cr: null, build: null, net: null, ui: null, input: null, fx: null, audio: null, game: null,
  t: 0, dt: 0, tod: 0.3, day: 1, isHost: true, code: null, name: '', worldId: null, started: false,
  remote: new Map(), // code -> 他プレイヤー
  settings: { sens: 1, fov: 70, quality: 1, view: 3, invert: false, sound: 0.6, fpv: true, lite: false, mix: true },
  DAY_LEN: 2400, // 1日 = 40分
  XP_MULT: 2, TAME_MULT: 1, HARVEST_MULT: 1.5, BREED_MULT: 1,
};
export function log(...a) { if (G.debug) console.log(...a); }
