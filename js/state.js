// 共有ゲーム状態
export const G = {
  R: null, world: null, player: null, cr: null, build: null, net: null, ui: null, input: null, fx: null, audio: null, game: null,
  t: 0, dt: 0, tod: 0.3, day: 1, isHost: true, code: null, name: '', worldId: null, started: false,
  remote: new Map(), // code -> 他プレイヤー
  settings: { sens: 1, fov: 70, quality: 1, dynamic: true, view: 3, invert: false, sound: 0.6, fpv: true, lite: false, mix: true },
  DAY_LEN: 2400, // 1日 = 40分
  XP_MULT: 2, TAME_MULT: 1, HARVEST_MULT: 1.5, BREED_MULT: 1,
};
export function log(...a) { if (G.debug) console.log(...a); }

// v10.1：固まった（処理が長くかかった）時の記録。⚙メニューで見られる。何が重かったかを調べるため
G.perf = { tags: [], log: [], frames: 0, slow: 0,
  tag(name, ms) { if (ms >= 12) this.tags.push([name, Math.round(ms)]); },
  time(name, fn) { const t0 = performance.now(); try { return fn(); } finally { this.tag(name, performance.now() - t0); } },
  frame(ms, upd, ren, gap) { this.frames++; if (ms > 120 || gap > 700) { this.slow++; const d = new Date(); this.log.push({ at: `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}:${String(d.getSeconds()).padStart(2, '0')}`, ms: Math.round(Math.max(ms, gap)), upd: Math.round(upd), ren: Math.round(ren), gap: Math.round(gap), tags: this.tags.slice(0, 5) }); if (this.log.length > 12) this.log.shift(); } this.tags.length = 0; } };
