// v9：スポットピン（仲間と「ここに危険な恐竜」「ここに鉱石」をすぐ共有する光るマーカー）
// ・種類：危険（赤）／資源（緑）／目的地・拠点（青）／恐竜・テイム（黄）
// ・パーティー中はFirebase（rooms/{部屋}/pins）で全員に同期。ひとりの時は自分の画面だけ
// ・8分で自動で消える。置いた本人が同じ場所をもう一度指すと消せる。1人5本まで（古い順に消える）
import { G } from './state.js';
import { m4Compose, uid } from './engine/math.js';
import { buildMisc } from './models.js';

export const PIN = {
  danger: { n: '危険', ic: '⚠️', col: '#ff4a3a', hex: 0xff4a3a },
  res: { n: '資源', ic: '⛏️', col: '#4ade6a', hex: 0x4ade6a },
  dest: { n: '目的地・拠点', ic: '🚩', col: '#4aa8ff', hex: 0x4aa8ff },
  dino: { n: '恐竜・テイム', ic: '🦖', col: '#ffd23a', hex: 0xffd23a },
};
export const PIN_LIFE = 8 * 60000, PIN_MAX = 5;

export class Pins {
  constructor() { this.map = new Map(); this.mat = new Float32Array(16); this.meshes = {}; }
  clear() { this.map.clear(); }
  // パーティーに入ったとき（game.subRoom から）
  sub(net) {
    this.clear();
    net.sub(net.rp('pins'), { add: (k, v) => this.onSet(k, v, true), chg: (k, v) => this.onSet(k, v, false), rem: (k) => this.map.delete(k) });
  }
  onSet(k, v, isNew) {
    if (!v || !PIN[v.k]) return; this.map.set(k, v);
    if (isNew && v.by !== G.code && G.started && G.game.now() - (v.t || 0) < 20000) {
      const d = G.player ? Math.round(Math.hypot(v.x - G.player.pos.x, v.z - G.player.pos.z)) : 0;
      const m = `📍 ${v.n || '仲間'} が「${PIN[v.k].n}」のピンを置いた${v.lb ? `（${v.lb}）` : ''} ${d}m`;
      G.ui.notify(m); G.ui.chatSys && G.ui.chatSys(m); G.audio && G.audio.play('whistle', 0.35);
    }
  }
  mine() { return [...this.map.entries()].filter(([, v]) => v.by === G.code); }
  // 照準の先（地形・水面・恐竜）を探す。見つからなければ視線の先200mの地面
  aimPoint() {
    const ray = G.game.aimRay(), W = G.world, o = ray.o, d = ray.d;
    const t = G.game.pickTarget(ray, 160, true);
    if (t && t.k === 'cr' && t.o && !t.o.dead) { const c = t.o, s = c.sp; return { x: c.x, y: c.y + 1, z: c.z, lb: `${(G.cr.label ? G.cr.label(c) : s)}`, cr: true }; }
    const hit = W.raycast(o[0], o[1], o[2], d[0], d[1], d[2], 600, 0.8);
    if (hit) { const tt = hit.t ?? hit; if (typeof tt === 'number') return { x: o[0] + d[0] * tt, y: o[1] + d[1] * tt, z: o[2] + d[2] * tt }; if (hit.x != null) return { x: hit.x, y: hit.y, z: hit.z }; }
    if (d[1] < -0.02) { const tt = (o[1] - 0) / -d[1]; if (tt < 900) return { x: o[0] + d[0] * tt, y: Math.max(0, W.groundH(o[0] + d[0] * tt, o[2] + d[2] * tt)), z: o[2] + d[2] * tt }; }
    const x = o[0] + d[0] * 200, z = o[2] + d[2] * 200; return { x, y: W.groundH(x, z), z };
  }
  // 自分のピンが近く（8m）にあれば、そのID
  ownNear(x, z, r = 8) { let best = null, bd = r; for (const [id, v] of this.map) { if (v.by !== G.code) continue; const q = Math.hypot(v.x - x, v.z - z); if (q < bd) { bd = q; best = id; } } return best; }
  place(k, at) {
    if (!PIN[k] || !at) return; const now = G.game.now();
    const mine = this.mine().sort((a, b) => (a[1].t || 0) - (b[1].t || 0)); while (mine.length >= PIN_MAX) this.remove(mine.shift()[0]);
    const id = 'p' + uid(8), v = { k, by: G.code, n: G.player.name, x: +at.x.toFixed(1), y: +(at.y ?? G.world.groundH(at.x, at.z)).toFixed(1), z: +at.z.toFixed(1), t: now, exp: now + PIN_LIFE, ...(at.lb ? { lb: String(at.lb).slice(0, 40) } : {}) };
    if (G.net.room) G.net.db.set(G.net.rp('pins/' + id), v).catch(() => this.map.set(id, v)); else this.map.set(id, v);
    this.map.set(id, v); G.audio && G.audio.play('click');
    const d = Math.round(Math.hypot(v.x - G.player.pos.x, v.z - G.player.pos.z));
    G.ui.notify(`📍 「${PIN[k].n}」のピンを置いた（${d}m・8分で消える）`);
    if (G.net.room && G.ui.chatSys) G.ui.chatSys(`📍 ${G.player.name}：${PIN[k].n}${v.lb ? `（${v.lb}）` : ''} ${d}m`);
  }
  remove(id) { if (!this.map.has(id)) return; this.map.delete(id); if (G.net.room) G.net.db.remove(G.net.rp('pins/' + id)).catch(() => { }); }
  removeMine() { for (const [id] of this.mine()) this.remove(id); }
  // 期限切れを片付ける（置いた本人かホストがデータベースからも消す）
  tick() {
    const now = G.game.now();
    for (const [id, v] of [...this.map]) if (now > (v.exp || 0)) { this.map.delete(id); if (G.net.room && (v.by === G.code || G.net.isHost)) G.net.db.remove(G.net.rp('pins/' + id)).catch(() => { }); }
  }
  // 3D：空まで届く色つきの光の柱（脈打つ）＋地面の輪
  render(R) {
    if (!this.map.size || !G.player) return; const pp = G.player.pos, t = G.t;
    for (const v of this.map.values()) {
      const P = PIN[v.k]; if (!P) continue; const d = Math.hypot(v.x - pp.x, v.z - pp.z); if (d > 2500 || G.player.zone) continue;
      if (!this.meshes[v.k]) this.meshes[v.k] = R.mesh(buildMisc('beam', P.hex));
      const pu = 0.7 + 0.3 * Math.sin(t * 3.2 + v.x), w = Math.max(0.35, Math.min(3, d / 120));
      m4Compose(this.mat, v.x, v.y, v.z, 0, 0, 0, 0.3 * w, 1, 0.3 * w); R.draw(this.meshes[v.k], this.mat, { alpha: 0.5 * pu, emit: [0.35, 0.35, 0.35] }); // 芯は色がはっきり見えるように普通の半透明
      m4Compose(this.mat, v.x, v.y, v.z, 0, 0, 0, 0.6 * w, 1, 0.6 * w); R.draw(this.meshes[v.k], this.mat, { alpha: 0.3 * pu, add: true });
      m4Compose(this.mat, v.x, v.y, v.z, 0, 0, 0, 1.6 * w, 1, 1.6 * w); R.draw(this.meshes[v.k], this.mat, { alpha: 0.14 * pu, add: true });
    }
  }
}
