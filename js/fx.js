// エフェクト・投射物・サウンド
import {canBind,unobstructed} from './capture.js';
import { G } from './state.js';
import { SPECIES } from './data/species.js';
import { buildMisc } from './models.js';
import { Geo } from './engine/geom.js';
import { m4, m4Compose, rnd, hexToRgb, clamp } from './engine/math.js';
import { SEA } from './world.js';

export class FX {
  constructor() { this.parts = []; this.add = []; this.proj = []; this.mat = m4(); this.meshes = {}; this.texts = []; this.splats = []; this.stick = []; }
  // 血しぶき：飛び散る血の粒と、地面に残る血だまり（数秒で消える）
  blood(pos, dir = null, n = 14, big = 1) {
    if (G.settings.lite) n = Math.ceil(n * 0.5);
    const dx = dir ? dir[0] : 0, dz = dir ? dir[2] : 0;
    for (let k = 0; k < n; k++) {
      const sp = rnd(1.5, 4.5) * Math.sqrt(big), dk = rnd(0.35, 0.95), col = [rnd(0.38, 0.62), rnd(0.01, 0.05), rnd(0.01, 0.04)];
      const P = { x: pos.x, y: pos.y, z: pos.z, vx: dx * sp * dk + rnd(-1.6, 1.6), vy: rnd(0.4, 3.2), vz: dz * sp * dk + rnd(-1.6, 1.6), life: rnd(0.7, 1.4), max: 1.4, r: col[0], g: col[1], b: col[2], a0: 0.95, a: 0.95, s: rnd(0.035, 0.11) * Math.sqrt(big), grav: 11, blood: true };
      this.parts.push(P);
    }
    // 霧状のしぶき
    for (let k = 0; k < Math.ceil(n / 3); k++) this.p(pos.x, pos.y, pos.z, dx * 1.5 + rnd(-0.8, 0.8), rnd(0, 1), dz * 1.5 + rnd(-0.8, 0.8), rnd(0.25, 0.45), [0.5, 0.02, 0.02], 0.55, rnd(0.18, 0.32) * big, false, 2);
    if (this.parts.length > 1500) this.parts.splice(0, this.parts.length - 1500);
    G.audio && G.audio.play('splat', 0.7);
  }
  splatMesh() { if (!this.meshes.splat) { const g = new Geo(); g.ellipsoid(0.5, 0.012, 0.5, [0.32, 0.02, 0.02], { y: 0.005 }, 0, 12, 3, 0, [0.22, 0.01, 0.01], 0.35, 0.9); for (let k = 0; k < 5; k++) { const a = k * 1.3; g.ellipsoid(0.12, 0.01, 0.09, [0.36, 0.02, 0.02], { x: Math.cos(a) * 0.62, y: 0.004, z: Math.sin(a) * 0.55 }, 0, 6, 2); } this.meshes.splat = G.R.mesh(g); } return this.meshes.splat; }
  addSplat(x, y, z, r) { this.splats.push({ x, y, z, r, ry: Math.random() * 6.28, t: 0, life: 14 }); if (this.splats.length > 40) this.splats.shift(); }
  mesh(k) { if (!this.meshes[k]) this.meshes[k] = G.R.mesh(buildMisc(k)); return this.meshes[k]; }
  p(x, y, z, vx, vy, vz, life, col, a, s, add = false, grav = 0) { const P = { x, y, z, vx, vy, vz, life, max: life, r: col[0], g: col[1], b: col[2], a0: a, a, s, grav }; (add ? this.add : this.parts).push(P); if (this.parts.length > 1500) this.parts.shift(); if (this.add.length > 1200) this.add.shift(); }
  burst(pos, col, n = 8, spd = 3) { for (let k = 0; k < n; k++) this.p(pos.x, pos.y, pos.z, rnd(-spd, spd), rnd(0, spd * 1.3), rnd(-spd, spd), rnd(0.3, 0.7), col, 0.9, rnd(0.08, 0.18), false, 9); }
  fire(x, y, z, k = 1) { for (let i = 0; i < k; i++) { this.p(x + rnd(-0.2, 0.2), y, z + rnd(-0.2, 0.2), rnd(-0.2, 0.2), rnd(1, 2), rnd(-0.2, 0.2), rnd(0.4, 0.8), [1, rnd(0.35, 0.6), 0.1], 0.8, rnd(0.25, 0.45), true); if (Math.random() < 0.2) this.p(x, y + 0.6, z, rnd(-0.3, 0.3), rnd(0.8, 1.4), rnd(-0.3, 0.3), rnd(1.2, 2.4), [0.3, 0.3, 0.3], 0.35, rnd(0.4, 0.8)); } }
  hearts(c) { const s = SPECIES[c.sp]; this.p(c.x, c.y + s.h * (c.sc || 1), c.z, rnd(-0.3, 0.3), 1, rnd(-0.3, 0.3), 1.5, [1, 0.3, 0.5], 1, 0.35, true); }
  dmgText(pos, v, col = '#ffd36a') { G.ui && G.ui.floatText(pos, Math.round(v), col); }
  projectile(o) { o.life = 6; o.age = 0; this.proj.push(o); }
  // v11：爆発の見た目（火の玉・煙・破片・閃光）。ダメージは explode() で撃った人だけが計算する
  boomFx(p, r = 6) {
    for (let i = 0; i < 42; i++) { const a = Math.random() * 6.28, e = Math.random() * 1.4, sp = rnd(4, 11) * r / 6; this.p(p.x, p.y + 0.4, p.z, Math.cos(a) * Math.cos(e) * sp, Math.sin(e) * sp + 2, Math.sin(a) * Math.cos(e) * sp, rnd(0.4, 0.9), [1, rnd(0.35, 0.7), 0.08], 1, rnd(0.6, 1.4) * r / 6, true, -1); }
    for (let i = 0; i < 24; i++) this.p(p.x + rnd(-r, r) * 0.4, p.y + rnd(0, r * 0.5), p.z + rnd(-r, r) * 0.4, rnd(-1.5, 1.5), rnd(1.5, 4), rnd(-1.5, 1.5), rnd(2.2, 4), [0.22, 0.2, 0.18], 0.55, rnd(1.4, 2.6) * r / 6, false, -0.4);
    for (let i = 0; i < 18; i++) this.p(p.x, p.y + 0.3, p.z, rnd(-9, 9), rnd(4, 12), rnd(-9, 9), rnd(0.8, 1.6), [0.35, 0.3, 0.25], 0.9, rnd(0.06, 0.14), false, 14);
    this.p(p.x, p.y + 1, p.z, 0, 0, 0, 0.18, [1, 0.95, 0.8], 1, r * 1.3, true);
    G.audio && G.audio.play3d && G.audio.play3d('boom', p.x, p.y, p.z, 1);
    if (G.player && G.game) { const d = Math.hypot(p.x - G.player.pos.x, p.z - G.player.pos.z); if (d < 60) G.game.shake = Math.max(G.game.shake || 0, (1 - d / 60) * 0.9); }
  }
  remoteFx(k, p, d) {
    if (k === 'netshot') { this.projectile({ x: p.x, y: p.y, z: p.z, vx: d[0], vy: d[1], vz: d[2], g: 9.8, dmg: 0, tor: 0, owner: '', kind: 'netP', visual: true, life: 4 }); G.audio && G.audio.play3d && G.audio.play3d('netgun', p.x, p.y, p.z, 1, 0.8); return; } // v11.9
    if (k === 'heal') { const R = (d && d[0]) || 15; for (let i = 0; i < 26; i++) { const a = i / 26 * Math.PI * 2, r = Math.random() * Math.min(R, 8); this.p(p.x + Math.cos(a) * r, p.y + Math.random(), p.z + Math.sin(a) * r, 0, 1.2 + Math.random(), 0, 1.2 + Math.random() * 0.6, [0.45, 1, 0.55], 0.7, 0.2 + Math.random() * 0.15, true, -0.4); } return; } // v12.3：癒やしの光
    if (k === 'rroar') { // v12.1：騎乗中・野生の咆哮／鳴き声（みんなの画面で音・揺れ・砂ぼこり）
      const sz = d && d[0] || 1, sk = d && d[1] || 0, pitch = Math.max(0.45, Math.min(2.4, 1.7 / Math.sqrt(sz + 0.3))); G.audio && G.audio.warnSnd && G.audio.warnSnd(['roar', 'stomp', 'screech', 'jaw', 'hiss', 'crouch'][sk] || 'roar', p.x, p.y, p.z, sz, pitch);
      let best = null, bd = 6; for (const c of G.cr.list.values()) { const dd = Math.hypot(c.x - p.x, c.z - p.z); if (dd < bd) { bd = dd; best = c; } } if (best && !(best.roarT > 0)) best.roarT = 1.4;
      const pp = G.player && G.player.pos; if (pp && sk === 0) { const dd = Math.hypot(pp.x - p.x, pp.z - p.z), R = 20 + sz * 8; if (dd < R) { G.game.shake = Math.max(G.game.shake || 0, (0.15 + Math.min(0.4, sz * 0.12)) * (1 - dd / R)); if (dd < 20 && sz >= 1.25) G.ui && G.ui.roarBlur && G.ui.roarBlur(0.4 + (1 - dd / 20) * 0.5); }
        if (best && G.cr.dustRing) G.cr.dustRing(best, sz, 0.8); }
      return; }
    if (k === 'netpop') { this.netBurst(p); G.audio && G.audio.play3d && G.audio.play3d('nethit', p.x, p.y, p.z, 1, 1); return; }
    if (k === 'netbreak') { this.netBurst(p, 0.7, true); G.audio && G.audio.play3d && G.audio.play3d('netbreak', p.x, p.y, p.z, 1, 1); return; }
    if (k === 'tpIn') { G.game && G.game.tpArrive && G.game.tpArrive(p, d); return; } // v11.3：転送の到着（光の柱＋再構成）
    if (k === 'tpOut') { G.game && G.game.tpLeave && G.game.tpLeave(p, d); return; }
    if (k === 'spit') this.projectile({ x: p.x, y: p.y, z: p.z, vx: d[0], vy: d[1], vz: d[2], g: 6, dmg: 0, tor: 0, owner: 'x', kind: 'spit', hostile: true, visual: true });
    else if (k === 'fire') { for (let i = 0; i < 6; i++) { const sp = rnd(10, 18); this.p(p.x, p.y, p.z, d[0] * sp + rnd(-2, 2), d[1] * sp + rnd(-1, 2), d[2] * sp + rnd(-2, 2), rnd(0.6, 1.2), [1, rnd(0.3, 0.6), 0.05], 0.9, rnd(0.8, 1.6), true); } }
    else if (k === 'zap') { for (let i = 0; i < 7; i++) { const sp = rnd(12, 22); this.p(p.x, p.y, p.z, d[0] * sp + rnd(-3, 3), d[1] * sp + rnd(-2, 2), d[2] * sp + rnd(-3, 3), rnd(0.25, 0.5), [0.55, 0.8, 1], 0.9, rnd(0.3, 0.7), true); } }
    else if (k === 'gas') { for (let i = 0; i < 6; i++) { const sp = rnd(6, 12); this.p(p.x, p.y, p.z, d[0] * sp + rnd(-2, 2), d[1] * sp + rnd(-1, 1.5), d[2] * sp + rnd(-2, 2), rnd(0.9, 1.6), [0.45, 0.85, 0.25], 0.55, rnd(1.2, 2.2), true); } }
    else if (k === 'slam') { for (let i = 0; i < 40; i++) { const a = i / 40 * 6.28; this.p(p.x + Math.cos(a) * 3, p.y + 0.3, p.z + Math.sin(a) * 3, Math.cos(a) * 14, rnd(1, 4), Math.sin(a) * 14, 0.8, [0.6, 0.55, 0.45], 0.8, 0.6, false, 6); } G.audio && G.audio.play('hit'); }
    else if (k === 'ratk') { this.burst(p, [0.8, 0.8, 0.8], 5, 2); if (d && d[0] > 0) { this.blood(p, null, 10, 1.2); for (let i = 0; i < 6; i++) this.p(p.x, p.y, p.z, rnd(-3, 3), rnd(0.5, 3), rnd(-3, 3), rnd(0.25, 0.5), [1, 0.95, 0.8], 0.8, rnd(0.08, 0.16), true, 4); } } // v12.1：当たった瞬間の白い閃光
    else if (k === 'blood') this.blood(p, d && d.length === 3 ? d : null, 12, 1);
    else if (k === 'bola') this.burst(p, [0.6, 0.4, 0.2], 10, 2);
    else if (k === 'bones') { G.game.addBones(p, d); this.burst(p, [0.85, 0.82, 0.74], 8, 1.5); }
    else if (k === 'hatch') { for (let i = 0; i < 18; i++) this.p(p.x, p.y + 0.3, p.z, rnd(-2.5, 2.5), rnd(1, 4), rnd(-2.5, 2.5), rnd(0.6, 1.1), d && d.length === 3 ? d : [0.92, 0.88, 0.76], 0.9, rnd(0.12, 0.25), false, 6); for (let i = 0; i < 14; i++) this.p(p.x + rnd(-0.4, 0.4), p.y + rnd(0.2, 0.9), p.z + rnd(-0.4, 0.4), rnd(-0.4, 0.4), rnd(0.5, 1.4), rnd(-0.4, 0.4), rnd(0.8, 1.5), [1, 0.92, 0.6], 0.8, rnd(0.15, 0.3), true, -0.3); G.audio && G.audio.play('craft', 0.7); } // v10：殻が割れて飛び散る＋きらめき
    else if (k === 'tracer') { if (!d) return; const dx = d[0] - p.x, dy = d[1] - p.y, dz = d[2] - p.z; for (let i = 0; i < 10; i++) { const t = i / 10; this.p(p.x + dx * t, p.y + dy * t, p.z + dz * t, 0, 0, 0, 0.09, [1, 0.85, 0.4], 0.9, 0.07, true); } this.p(p.x, p.y, p.z, 0, 0, 0, 0.08, [1, 0.8, 0.3], 1, 0.4, true); this.burst({ x: d[0], y: d[1], z: d[2] }, [0.7, 0.1, 0.1], 4, 2); G.audio && G.audio.play3d && G.audio.play3d('turret', p.x, p.y, p.z, 0.9); }
    else if (k === 'boom') this.boomFx(p, d && d[0] || 6);
    else if (k === 'tekshot') { if (!d) return; this.projectile({ x: p.x, y: p.y, z: p.z, vx: d[0], vy: d[1], vz: d[2], g: 0, dmg: 0, tor: 0, owner: 'x', kind: d[3] ? 'rocket' : 'tek', visual: true, boomV: !!d[3] }); G.audio && G.audio.play3d && G.audio.play3d(d[3] ? 'gun' : 'tek', p.x, p.y, p.z, 0.8); }
    else if (k === 'whistle') { G.audio && G.audio.play3d && G.audio.play3d('whistle2', p.x, p.y, p.z, 0.8); for (let i = 0; i < 6; i++) this.p(p.x, p.y + 1.7, p.z, rnd(-0.3, 0.3), rnd(0.6, 1.2), rnd(-0.3, 0.3), 0.8, [1, 1, 0.8], 0.6, 0.08, true); }
    else if (k === 'warp') { const out = !d || d[0] === 0; for (let i = 0; i < 40; i++) { const a = Math.random() * 6.28, r = out ? rnd(0.2, 0.8) : rnd(0.1, 0.5), up = rnd(0, 2.4); this.p(p.x + Math.cos(a) * r, p.y + up, p.z + Math.sin(a) * r, Math.cos(a) * rnd(1, 4), rnd(0.5, 3), Math.sin(a) * rnd(1, 4), rnd(0.5, 1), Math.random() < 0.5 ? [0.5, 0.95, 1] : [1, 1, 1], 1, rnd(0.05, 0.12), true); }
      this.p(p.x, p.y + 1.1, p.z, 0, 0, 0, 0.35, [0.6, 0.95, 1], 1, 2.6, true); G.audio && G.audio.play3d && G.audio.play3d('warp', p.x, p.y + 1, p.z, 0.9, out ? 1 : 1.25); }
    else if (k === 'craftDone') { for (let i = 0; i < 10; i++) this.p(p.x + rnd(-0.4, 0.4), p.y, p.z + rnd(-0.4, 0.4), rnd(-0.6, 0.6), rnd(0.6, 1.6), rnd(-0.6, 0.6), 0.6, [1, 0.95, 0.6], 1, 0.07, true); G.audio && G.audio.play3d && G.audio.play3d('pickup', p.x, p.y, p.z, 0.6); }
    else if (k === 'cmdIcon') { const c = d && G.cr.get(d[0]); if (!c) return; c.cmdIcon = { t: G.t + 2.4, txt: d[1] || '' }; const S = SPECIES[c.sp], sz = S.r * G.cr.scaleOf(c); G.audio && G.audio.play3d && G.audio.play3d('roar', c.x, c.y, c.z, 0.28, clamp(2.2 / Math.sqrt(sz + 0.3), 0.8, 2.6)); for (let i = 0; i < 6; i++) this.p(c.x, c.y + S.h * G.cr.scaleOf(c) + 0.6, c.z, rnd(-0.6, 0.6), rnd(0.5, 1.3), rnd(-0.6, 0.6), 0.7, [0.5, 0.95, 1], 0.8, 0.1, true); }
    else if (k === 'level') for (let i = 0; i < 30; i++) this.p(p.x, p.y, p.z, rnd(-2, 2), rnd(2, 5), rnd(-2, 2), 1.2, [1, 0.9, 0.3], 1, 0.2, true, 3);
  }
  update(dt) {
    for (const L of [this.parts, this.add]) for (let i = L.length - 1; i >= 0; i--) { const P = L[i]; P.life -= dt; if (P.life <= 0) { L.splice(i, 1); continue; } P.vy -= P.grav * dt; P.x += P.vx * dt; P.y += P.vy * dt; P.z += P.vz * dt; P.a = P.a0 * Math.min(1, P.life / P.max * 1.6);
      if (P.blood && P.vy < 0) { const gy = G.world.groundH(P.x, P.z); if (P.y <= gy + 0.02) { if (Math.random() < 0.22 && P.s > 0.06) this.addSplat(P.x, gy, P.z, P.s * rnd(3, 6)); L.splice(i, 1); } } }
    for (let i = this.splats.length - 1; i >= 0; i--) { const S = this.splats[i]; S.t += dt; if (S.t > S.life) this.splats.splice(i, 1); }
    for (let i = this.proj.length - 1; i >= 0; i--) { const o = this.proj[i]; if (this.stepProj(o, dt)) this.proj.splice(i, 1); }
  }
  stepProj(o, dt) {
    o.age += dt; if (o.age > o.life) return true;
    const sub = Math.max(1, Math.ceil(Math.hypot(o.vx, o.vy, o.vz) * dt / (o.hitR ? 0.4 : 0.8))); const h = dt / sub;
    for (let k = 0; k < sub; k++) {
      o.vy -= o.g * h; o.x += o.vx * h; o.y += o.vy * h; o.z += o.vz * h;
      if (o.kind === 'spit' || o.kind === 'fireball') { if (Math.random() < 0.3) this.p(o.x, o.y, o.z, 0, 0, 0, 0.3, o.kind === 'spit' ? [0.5, 1, 0.3] : [1, 0.5, 0.1], 0.6, 0.15, true); }
      if (o.kind === 'rocket' && Math.random() < 0.6) { this.p(o.x, o.y, o.z, rnd(-0.3, 0.3), rnd(-0.3, 0.3), rnd(-0.3, 0.3), 0.25, [1, 0.6, 0.15], 0.9, 0.3, true); this.p(o.x, o.y, o.z, rnd(-0.3, 0.3), rnd(0.2, 0.6), rnd(-0.3, 0.3), 1.2, [0.5, 0.48, 0.45], 0.35, 0.5, false, -0.3); }
      if (o.kind === 'tek' && Math.random() < 0.5) this.p(o.x, o.y, o.z, 0, 0, 0, 0.18, [0.4, 0.95, 1], 0.8, 0.12, true);
      const gnd = G.world.groundH(o.x, o.z); if (o.y <= gnd) { if (o.net) this.netBurst({ x: o.x, y: gnd + 0.2, z: o.z }, 0.5); if (o.boom) this.explodeAt(o, gnd); else if (!o.boomV) this.burst({ x: o.x, y: gnd + 0.1, z: o.z }, [0.5, 0.45, 0.35], 4, 1.5); return true; }
      if (o.y < SEA && !G.world.zoneAt(o.x, o.z)) { o.vx *= 0.9; o.vy *= 0.9; o.vz *= 0.9; }
      // 構造物
      if (G.build.raycast(o.x, o.y, o.z, 0, 0, 0, 0)) { if (o.boom) this.explodeAt(o, o.y); return true; }
      if (o.visual) continue;
      if (o.hostile) { // 生物の攻撃 → プレイヤー
        if (!G.isHost) continue;
        for (const p of G.game.playerPositions()) { if (p.dead) continue; if (Math.hypot(p.x - o.x, p.z - o.z) < 0.8 && o.y > p.y && o.y < p.y + 2) { if (p.code === G.code) G.player.hurt(o.dmg, o.tor, '毒液'); else G.game.sendTo(p.code, { t: 'dmg', a: o.dmg, tor: o.tor, n: '毒液', blur: 1 }); { const sh = G.cr.get(o.owner); if (sh && !sh.tamed) G.cr.defendOwner(p.code, sh); } if (p.code === G.code) G.ui.blur(); return true; } }
        continue;
      }
      if (o.owner !== G.code) continue;
      if (o.net) for (const q of G.game.playerPositions()) { if (q.code === G.code || q.dead || q.mt) continue; if (Math.hypot(q.x - o.x, q.z - o.z) < 0.75 + o.hitR * 0.5 && o.y > q.y - 0.2 && o.y < q.y + 2.1) { // v11.10：プレイヤーにもネット
          G.game.sendTo(q.code, { t: 'netP', T: 15, from: G.code }); this.netBurst({ x: o.x, y: o.y, z: o.z }); G.game.netFx('netpop', { x: +o.x.toFixed(1), y: +o.y.toFixed(1), z: +o.z.toFixed(1) }, null, true); G.audio && G.audio.play('nethit'); return true; } }
      for (const c of G.cr.list.values()) {
        if (c.dead || c.rider === G.code || (G.player && c.id === G.player.carriedBy)) continue; if (o.net && c.tamed && c.owner === G.code) continue; /* v12.2：自分をつかんでいる恐竜は矢・弾が通り抜ける */ const s = SPECIES[c.sp], sc = G.cr.scaleOf(c); // 自分の恐竜はネットが通り抜ける
        const assist=o.touchCatch && !c.tamed && !c.ko && canBind(c,sc);
        const cy = c.y + s.h * sc * 0.5, rad = Math.max(s.r, s.h * 0.45) * sc + (assist ? 1.25 : (o.hitR || 0)); // ボーラ・ネットは広がるので当たりやすい
        const dx = o.x - c.x, dy = o.y - cy, dz = o.z - c.z; if (dx * dx + dy * dy + dz * dz > rad * rad) continue;
        if (o.touchCatch && (c.amb==='bury' || c.area!==G.game.areaOf(o.x,o.z) || !unobstructed([o.x,o.y,o.z],c.x,cy,c.z,c.area))) continue;
        if (o.boom) { this.explodeAt(o, o.y); return true; }
        if (c.tamed && !c.boss && !o.net) return true;
        if (o.net) { G.cr.hit(c.id, { dmg: 0, tor: 0, from: G.code, net: true }); this.netBurst({ x: o.x, y: o.y, z: o.z }); G.game.netFx('netpop', { x: +o.x.toFixed(1), y: +o.y.toFixed(1), z: +o.z.toFixed(1) }, null, true); G.audio && G.audio.play('nethit'); return true; } // v11.9：ネット弾
        G.cr.hit(c.id, { dmg: o.dmg * (o.bola ? 0 : 1), tor: o.tor, from: G.code, fx: G.player.pos.x, fz: G.player.pos.z, bola: !!o.bola });
        if (o.bola || !(o.dmg > 0)) this.burst({ x: o.x, y: o.y, z: o.z }, [0.7, 0.1, 0.1], 8); else { const l = Math.hypot(o.vx, o.vz) || 1; this.blood({ x: o.x, y: o.y, z: o.z }, [o.vx / l, 0, o.vz / l], 10); } if (!o.bola) this.dmgText({ x: o.x, y: o.y, z: o.z }, o.dmg, o.tor ? '#7fd0ff' : '#ffd36a');
        G.audio && G.audio.play('hit'); return true;
      }
    }
    return false;
  }
  // v11.9：網が広がる（命中）・破れる時のロープの切れ端
  netBurst(p, k = 1, brk = false) { for (let i = 0; i < 26 * k; i++) { const a = Math.random() * 6.283, sp = rnd(2, 6) * k; this.p(p.x, p.y, p.z, Math.cos(a) * sp, rnd(0.5, 3.5) * (brk ? 1.3 : 1), Math.sin(a) * sp, rnd(0.4, 0.9), brk ? [0.62, 0.5, 0.32] : [0.75, 0.62, 0.42], 1, rnd(0.05, 0.11), false, 6); } }
  explodeAt(o, y) { if (o.owner === G.code && G.game.explode) G.game.explode(o.x, y + 0.3, o.z, o.boom, o.dmg); }
  render(R, dt) {
    if (this.splats.length) { const m = this.splatMesh(); for (const S of this.splats) { const k = Math.min(1, S.t * 6); m4Compose(this.mat, S.x, S.y + 0.02, S.z, 0, S.ry, 0, S.r * (0.4 + 0.6 * k)); R.draw(m, this.mat, { alpha: 0.85 * Math.min(1, (S.life - S.t) / 4), spec: 0.9, noShadow: true }); } }
    for (const o of this.proj) {
      const yaw = Math.atan2(o.vx, o.vz), pitch = -Math.atan2(o.vy, Math.hypot(o.vx, o.vz));
      m4Compose(this.mat, o.x, o.y, o.z, pitch, yaw, 0); R.draw(this.mesh(o.kind === 'bullet' ? 'bullet' : o.kind === 'dart' ? 'dart' : o.kind), this.mat, o.kind === 'tek' ? { add: true, alpha: 0.9 } : null);
    }
  }
  renderPoints(R) { R.drawPoints(this.parts, false); R.drawPoints(this.add, true); }
}

// ---------------- サウンド：映画的な合成音は sound.js に分離 ----------------
export { Audio } from './sound.js';
