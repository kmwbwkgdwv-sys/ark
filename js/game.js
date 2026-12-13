// ゲーム本体：ループ・カメラ・環境・ターゲット・同期・ボス・補給物資・セーブ
import { graphics } from './graphics.js';
import { G } from './state.js';
import { Renderer } from './engine/gl.js';
import { withDetail, Geo } from './engine/geom.js';
import { m4, m4Compose, m4Mul, clamp, lerp, rnd, rndi, pick, uid, angDiff, hexToRgb, smooth } from './engine/math.js';
import { World, SEA, NODE, B, BIOME_N, biomeKey, HALF } from './world.js';
import { Player, nodeYield } from './player.js';
import { Creatures, humanAnim, swingPose } from './creatures.js';
import { Build, partOf, structName, CONTAINER, boxesOf } from './building.js';
import { FX } from './fx.js';
import { Rig, humanBones, buildPlayer, buildHeld, buildMisc } from './models.js';
import { SPECIES, calcStats } from './data/species.js';
import { loadModels } from './glb.js';
import { ITEMS, item, ENGRAMS } from './data/items.js';
import { NOTES } from './data/notes.js';
import { Decor } from './decor.js';
import { Weather, Life, WEATHER } from './weather.js';
import { applyLayout } from './layoutEditor.js';
import { iconTick } from './icons.js';
import { applySpecial } from './abilities.js';
import { furCoat } from './anatomy.js';
import { buildHeldItem } from './itemModels.js';
import * as Inv from './inventory.js';
import { Pins } from './pins.js';
import { CF, buildIcicle } from './caveGen.js';

const HUMAN_PAT = [0, 0, 0, [0, 0, 0]];
export const BOSS_REQ = {
  queen: { art_fang: 1, art_pack: 1, trib_claw: 5, trib_sarco: 3 },
  ape: { art_wis: 1, art_rock: 1, trib_saber: 3, trib_mega: 3 },
  dragon: { art_fire: 1, art_abyss: 1, crest_queen: 1, crest_ape: 1, trib_rex: 3, trib_spino: 3 },
};
export const BOSS_REWARD = { queen: 'crest_queen', ape: 'crest_ape', dragon: 'heart_dragon' };
const LOOT = {
  0xffffff: [['thatch', 40], ['wood', 30], ['stone', 30], ['cloth_chest', 1], ['spear', 1], ['torch', 2], ['mejo', 30], ['arrow_s', 10], ['narco', 20]],
  0x40ff40: [['hide_chest', 1], ['hide_legs', 1], ['bow', 1], ['arrow_s', 20], ['narcotic', 8], ['waterskin', 1], ['kib_b', 3], ['saddle_parasaur', 1], ['saddle_raptor', 1], ['sling', 1]],
  0x40a0ff: [['chitin_chest', 1], ['chitin_head', 1], ['xbow', 1], ['arrow_t', 15], ['pick_m', 1], ['axe_m', 1], ['medbrew', 3], ['saddle_trike', 1], ['saddle_stego', 1], ['ingot', 20]],
  0xc060ff: [['pistol', 1], ['bullet_s', 20], ['fur_chest', 1], ['fur_legs', 1], ['dart_t', 10], ['saddle_carno', 1], ['saddle_mammoth', 1], ['narcotic', 20], ['kib_q', 3]],
  0xffe040: [['rifle', 1], ['dart_t', 20], ['flak_chest', 1], ['flak_head', 1], ['saddle_rex', 1], ['saddle_spino', 1], ['bullet_r', 20], ['paste', 30], ['kib_p', 2]],
  0xb060ff: [['bp_asc', 1], ['bp_sword_a', 1], ['bp_pick_a', 1], ['abyssite', 20], ['polymer', 20], ['crystal', 30], ['bullet_a', 80], ['medbrew', 6], ['salt', 15]], // 深淵：アセンダントの設計図
  0xff4040: [['ar', 1], ['bullet_a', 60], ['flak_legs', 1], ['flak_feet', 1], ['saddle_rex', 1], ['elec', 10], ['crystal', 20], ['saddle_bronto', 1]],
};
const TIER_OF = { beach: [0xffffff, 0x40ff40], grass: [0xffffff, 0x40ff40], forest: [0x40ff40, 0x40a0ff], swamp: [0x40a0ff, 0xc060ff], volcano: [0xc060ff, 0xffe040], mountain: [0xc060ff, 0xffe040], snow: [0xffe040, 0xff4040] };

export class Game {
  constructor(canvas) {
    G.game = this; this.canvas = canvas;
    const preset = this.graphics = graphics(G.settings, !!G.input?.touch);
    const {q, lite, mobile} = preset;
    this.lite = lite;
    // スマホは高解像度でも遠くのオブジェクト数を抑える
    const lod = mobile ? Math.min(q, 2) : q;
    G.detail = [
      {cr:1, hi:0, lm:1, near:0, tlod:140},
      {cr:1.6, hi:1.6, lm:1.6, near:70, tlod:230},
      {cr:2, hi:2, lm:2, near:110, tlod:340},
      {cr:2.2, hi:2.1, lm:2, near:124, tlod:400}
    ][lod];
    if (mobile) { G.detail.cr = Math.min(G.detail.cr, 1.3); furCoat.k = 0.6; }
    this.R = G.R = new Renderer(canvas, preset);
    this.shCfg = [this.R.shSize, preset.extent]; this.grassR = preset.grass;
    this.world = G.world = new World(); this.world.buildMeshes(this.R);
    G.decor = new Decor(this.R); G.weather = new Weather(); G.life = new Life(this.R); this.shake = 0; this.R.skinDetail = q >= 1; this.resolutionMode();
    G.cr = new Creatures(); G.build = new Build(); G.fx = new FX(); G.pins = new Pins(); // v9：スポットピン
    G.glb = new Map(); loadModels(this.R).then(m => { G.glb = m; }).catch(() => { }); // v12.7：assets/models の .glb（あれば）
    this.mat = m4(); this.mat2 = m4(); this.camDist = 4.2; this.fp = G.settings.fpv !== false; this.target = null; this.night = 0; this.saveT = 4; this.netSaveT = 8; this.netT = 0; this.snapT = 0; this.metaT = 0; this.supplyT = 240; this.lastTime = 0; this.arts = {}; this.boss = null; this.tmT = 0; this.crateT = 30;
    this.pRig = new Rig(humanBones()); this.pModel = null; this.heldMesh = {}; this.remoteModels = new Map(); this.viewDist = G.settings.lite ? 210 : [260, 380, 520, 610][lod] || 380;
    this.farDist = G.settings.lite ? 430 : [620, 860, 1150, 1400][lod] || 860; // 地形・遠景の描画距離（広い島を見渡せるように）
    this.fadeT = 0; this.labels = []; this.tps = new Map(); this.tpE = new Map(); this.tpMark = new Set(); this.tpPil = [];
    addEventListener('resize', () => { this.R.resize(); applyLayout(); }); applyLayout();
  }
  now() { return G.net.now(); }
  // ---------- 起動 ----------
  async start(player) {
    G.player = player; this.refreshPlayerModel(true); G.started = true;
    await this.enterWorld(G.code, true); G.net.watchPresence();
    await this.rejoinOwnRoom(); this.restoreWpos(G.code);
    // 共有ワールド：メンバーがいる島は、持ち主が遊び始めた時点でルームを開いて、メンバーがいつでも合流できるようにする
    if (!G.net.room && G.net.online) { try { const ms = await G.net.db.get('worlds/' + G.code + '/members'); if (ms && Object.keys(ms).some(k => k !== G.code)) await this.createParty(); } catch { } }
    const z0 = this.world.zoneAt(player.pos.x, player.pos.z);
    if (player.dead) G.ui.showSpawn(true); else if (z0 && z0.kind === 'arena') { const o = this.world.obelisks[0]; player.pos = { x: o.x, y: o.y + 1, z: o.z + 15 }; }
    // 裏に回す・閉じる・ブラウザに凍結される時は、その場で保存して端末にも即書き込む
    const hideSave = () => { this.save(false, true); try { G.net.db.flush && G.net.db.flush(); } catch { } };
    document.addEventListener('visibilitychange', () => { if (document.hidden) hideSave(); }); addEventListener('pagehide', hideSave); document.addEventListener('freeze', hideSave);
    // v7.1：スマホでメモリ不足などにより描画（WebGL）が失われたら、固まったままにせず、保存して自動で再読み込み→続きから
    this.canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); if (this.ctxLost) return; this.ctxLost = true; hideSave();
      try { sessionStorage.setItem('primal_resume', G.code); } catch { }
      const d = document.createElement('div'); d.id = 'ctxLost'; d.textContent = '描画が止まったため、保存して再読み込みしています…'; document.body.appendChild(d);
      setTimeout(() => location.reload(), 1500); }, false);
    this.last = performance.now(); requestAnimationFrame((t) => this.loop(t));
    // ホストのタブが裏に回っても（rAFが止まっても）パーティーの世界が止まらないように、低頻度でシミュレーションだけ進める
    setInterval(() => this.bgTick(), 250);
    { let k = 0; setInterval(() => { k++; iconTick(document.hidden ? 0 : G.ui && G.ui.open ? 22 : k % 6 === 0 ? 4 : 0); }, 50); } // アイテムのアイコン画像を少しずつ作る（パネルを開いている時は速く・遊んでいる間はゆっくり）
  }
  async enterWorld(wid, host) {
    const net = G.net; net.unsubWorld(); net.wid = wid; G.worldId = wid; G.isHost = host; G.player.lastWid = wid;
    G.cr.list.clear(); G.cr.eggs.clear(); for (const id of [...G.build.st.keys()]) G.build.del(id); G.build.drops.clear(); this.arts = {};
    for (const n of this.world.nodes) if (n.dead) this.world.reviveNode(n);
    const meta = await net.db.get(net.wp('meta')); if (meta) { G.tod = meta.tod ?? 0.3; G.day = meta.day || 1; } else { G.tod = 0.3; G.day = 1; }
    await this.terrainSync();
    if (host) { const wt = meta && meta.w && WEATHER[meta.w] ? meta.w : 'clear'; G.weather.type = wt; Object.assign(G.weather.cur, WEATHER[wt]); G.weather.timer = rnd(200, 500); }
    this.logList = []; this.joinT = this.now();
    this.subWorldData(host);
    if (host) { await this.loadHostWorld(); G.cr.initialSpawn(); }
  }
  // v12.8：起伏を足した地形。以前からある拠点（この版で初めて入った時に建っていた建物）のまわりは、建物が埋まったり浮いたりしないよう元の高さのまま。
  // その場所の一覧は島のデータ（terr）に保存して、仲間全員が同じ地形になるようにする
  async terrainSync() {
    const net = G.net, W = this.world; if (!W.protect) return; let tr = null;
    tr = await net.db.get(net.wp('terr'));
    if (tr?.ridgeVersion !== 1) { const st = await net.db.get(net.wp('st'));
      const cells = new Map(); for (const v of Object.values(st || {})) { if (!v || !isFinite(v.x) || !isFinite(v.z) || W.zoneAt(v.x, v.z) || Math.abs(v.x) > HALF || Math.abs(v.z) > HALF) continue; const cx = Math.round(v.x / 12) * 12, cz = Math.round(v.z / 12) * 12, k = cx + ',' + cz; if (!cells.has(k)) cells.set(k, [cx, cz, 15]); }
      tr = { v: 2, keep: tr?.v===2 ? (tr.keep||[]) : [...cells.values()], ridgeVersion:1, bases:[...cells.values()], at: this.now() }; await net.db.set(net.wp('terr'), tr); }
    const n = W.protect(Object.values(tr.keep || {}),Object.values(tr.bases||{})); if (n) { if (G.ui) { G.ui.mapCv = null; } } if (G.decor) { G.decor.cache.clear(); G.decor.key = ''; }
  }
  // 島のデータ（建物・落とし物・ログ・アーティファクト、ゲストはテイム・卵も）を購読
  subWorldData(host) {
    const net = G.net; net.unsubWorld();
    net.subWorld(net.wp('st'), { add: (k, v) => G.build.set(k, v), chg: (k, v) => G.build.set(k, v), rem: (k) => G.build.del(k) });
    net.subWorld(net.wp('drops'), { add: (k, v) => G.build.drops.set(k, { ...v, items: Inv.norm(v.items) }), chg: (k, v) => G.build.drops.set(k, { ...v, items: Inv.norm(v.items) }), rem: (k) => G.build.drops.delete(k) });
    net.subWorld(net.wp('log'), { add: (k, v) => this.onLog(k, v) });
    net.subWorld(net.wp('arts'), { add: (k, v) => this.arts[k] = v, chg: (k, v) => this.arts[k] = v, rem: (k) => delete this.arts[k] });
    if (!host) {
      this.dormant = new Map(); const tl = (k, v) => { if (!this.tameVisible(v)) { this.dormant.set(k, v); G.cr.list.delete(k); return; } this.dormant.delete(k); G.cr.loadTame(k, v); };
      net.subWorld(net.wp('tames'), { add: tl, chg: tl, rem: (k) => { G.cr.list.delete(k); this.dormant.delete(k); } });
      net.subWorld(net.wp('eggs'), { add: (k, v) => G.cr.eggs.set(k, v), chg: (k, v) => G.cr.eggs.set(k, v), rem: (k) => G.cr.eggs.delete(k) });
    }
  }
  async loadHostWorld() {
    const net = G.net;
    const tames = await net.db.get(net.wp('tames')) || {}; this.dormant = new Map();
    for (const [id, d] of Object.entries(tames)) { if (!this.tameVisible(d)) { this.dormant.set(id, d); continue; } const c = G.cr.loadTame(id, d); if (c.rider !== G.code) { c.rider = null; c.remoteRide = false; } }
    const eggs = await net.db.get(net.wp('eggs')) || {}; G.cr.eggs.clear(); for (const [id, e] of Object.entries(eggs)) G.cr.eggs.set(id, e);
  }
  // ---------- パーティー ----------
  async createParty() {
    if (G.net.room) return; const rc = await G.net.createRoom(G.code, G.player.name, G.worldId); this.roomMeta = null; this.members = new Map(); this.subRoom(true);
    for (const c of G.cr.list.values()) if (!c.tamed) this.netCreatureInfo(c);
    G.ui.notify(`サーバーを開きました。サーバーコード：${rc}（友達に教えると入れます）`, 'lv'); return rc;
  }
  async joinParty(rc) {
    const pre = await G.net.db.get('rooms/' + rc + '/meta').catch(() => null);
    if (pre && pre.wid && pre.wid !== G.code) { const mres = await G.net.db.transaction('worlds/' + pre.wid + '/members', (m) => { m = m || {}; const owner = pre.wid; const n = Object.keys(m).filter(k => k !== owner).length + 1; if (!m[G.code] && n >= 4) return undefined; m[G.code] = { n: G.player.name, t: this.now() }; return m; }).catch(() => ({ committed: true }));
      if (!mres.committed) return { ok: false, msg: 'この島のメンバーは最大4人です（持ち主を含む）' }; }
    const res = await G.net.joinRoom(rc, G.code, G.player.name); if (!res.ok) return res;
    if (G.player.mount) G.player.dismount(true); this.saveWpos(); // v12.9：いまの島の場所を覚えてから移る
    this.roomMeta = res.meta; this.members = new Map();
    await this.enterWorld(res.meta.wid, false); this.subRoom(false);
    // v12.9：その島で前にいた場所があればそこから（以前は毎回ホストの横に出ていた）。初めて入る島だけホストの横へ
    const q = G.player.wpos && G.player.wpos[res.meta.wid];
    if (q && !G.player.dead) this.restoreWpos(res.meta.wid);
    else { const hp = await G.net.db.get(G.net.rp('p/' + (res.meta.sim || res.meta.host))); if (hp && !G.player.dead) { G.player.pos = { x: hp.x + 2, y: hp.y + 1, z: hp.z + 2 }; G.player.zone = this.world.zoneAt(hp.x, hp.z); } }
    G.tod = res.meta.tod ?? G.tod; if (res.meta.wid !== G.code) G.ui.notify(`${res.meta.hostName} の島に参加しました`, 'lv'); this.saveSoon();
    try { await G.net.db.set('accounts/' + G.code + '/servers/' + res.meta.wid, { n: res.meta.hostName, rc, t: this.now() }); } catch { }
    return res;
  }
  // v8.2：サーバーコード（またはルームコード）で入る。だれかが遊んでいれば合流、だれもいなければメンバーになって自分が島を起動する
  async joinByCode(rc) {
    const net = G.net; if (net.room) return { ok: false, msg: '先にいまのパーティーを抜けてください' };
    const m = await net.db.get('rooms/' + rc + '/meta').catch(() => null);
    if (!m) return { ok: false, msg: net.online ? 'コードが見つかりません（打ち間違いか、まだ一度もサーバーを開いていない島）' : 'オフラインのため、友達の島には入れません' };
    if (m.wid === G.code) return { ok: false, msg: 'これは自分の島のコードです' };
    if (!m.closed && this.now() - (m.hb || 0) < 20000) return await this.joinParty(rc);
    const mres = await net.db.transaction('worlds/' + m.wid + '/members', (x) => { x = x || {}; const n = Object.keys(x).filter(k => k !== m.wid).length + 1; if (!x[G.code] && n >= 4) return undefined; x[G.code] = { n: G.player.name, t: this.now() }; return x; });
    if (!mres.committed) return { ok: false, msg: 'この島のメンバーは最大4人です（持ち主を含む）' };
    try { await net.db.set('accounts/' + G.code + '/servers/' + m.wid, { n: m.hostName || m.simName || '仲間', rc, t: this.now() }); } catch { }
    return await this.wakeShared(m.wid);
  }
  // dissolve：島の持ち主が「解散」したとき（全員が自分の島へ戻る）
  async leaveParty(silent, dissolve = false) {
    if (!G.net.room) return; const inOwn = G.worldId === G.code; if (G.player.mount) G.player.dismount(true);
    await this.save(false, true); // v12.9：抜ける前に、自分のデータとこの島の場所（島を動かしていればテイムの位置・持ち物も全部）を保存
    await G.net.leaveRoom(G.code, dissolve); G.remote.clear(); G.cr.pendingInfo.clear(); G.cr.tm.clear(); this.roomMeta = null; G.pins.clear();
    if (!inOwn) { await this.enterWorld(G.code, true); this.restoreWpos(G.code); if (!silent) G.ui.notify('自分の島に戻りました'); if (G.player.dead) G.ui.showSpawn(false); this.saveSoon(); }
    else { if (!G.isHost) { G.isHost = true; G.net.isHost = true; await this.enterWorld(G.code, true); } if (!silent) G.ui.notify(dissolve ? 'パーティーを解散しました' : 'パーティーを抜けました'); }
  }
  // 起動時：自分の島で仲間がまだ遊んでいたら、そのパーティーに合流（世界を二重に動かさない）
  async rejoinOwnRoom() {
    const net = G.net; let rc = null; try { rc = await net.db.get('worlds/' + G.code + '/room'); } catch { }
    let m = rc ? await net.db.get('rooms/' + rc + '/meta') : null;
    if ((!m || m.closed || this.now() - (m.hb || 0) > 15000) && net.db.kind === 'local') { // オフライン（同じブラウザの別タブ）：仲間が起動した新しいルームを探す
      await new Promise(r => setTimeout(r, 600)); const all = await net.db.get('rooms') || {}; for (const [k, v] of Object.entries(all)) if (v && v.meta && !v.meta.closed && v.meta.wid === G.code && this.now() - (v.meta.hb || 0) < 15000) { rc = k; m = v.meta; } }
    if (!rc || !m || m.closed) return;
    const fresh = this.now() - (m.hb || 0) < 15000, mem = await net.db.get('rooms/' + rc + '/mem').catch(() => null) || {}, others = Object.keys(mem).filter(k => k !== G.code);
    if ((fresh && m.sim !== G.code) || (!fresh && others.length && this.now() - (m.hb || 0) < 60000)) { const r = await this.joinParty(rc); if (r && r.ok) { G.ui.notify('あなたの島で仲間が遊んでいたので合流しました', 'lv'); return; } }
    if (!fresh) { try { await net.db.update('rooms/' + rc + '/meta', { closed: true }); } catch { } }
  }
  async loadServers() {
    try { const v = await G.net.db.get('accounts/' + G.code + '/servers') || {}; this.servers = Object.entries(v).filter(([w]) => w !== G.code).map(([wid, o]) => ({ wid, ...o })).sort((a, b) => (b.t || 0) - (a.t || 0)).slice(0, 8); } catch { this.servers = []; }
    // 共有ワールドの状態（だれか遊んでいるか・自分がメンバーか）
    await Promise.all(this.servers.map(async (v) => { try { const rc = await G.net.db.get('worlds/' + v.wid + '/room'); const m = rc ? await G.net.db.get('rooms/' + rc + '/meta') : null; v.live = 0; if (m && !m.closed && this.now() - (m.hb || 0) < 20000) v.live = Object.keys(await G.net.db.get('rooms/' + rc + '/mem') || {}).length; const ms = await G.net.db.get('worlds/' + v.wid + '/members') || {}; v.member = !!ms[G.code]; } catch { } }));
  }
  // 参加したことのある島へ：その島のホストがルームを開いているときだけ入れる
  async joinServer(wid) {
    const net = G.net; if (net.room) return { ok: false, msg: '先にいまのパーティーを抜けてください' };
    const rc = await net.db.get('worlds/' + wid + '/room'); let fresh = false;
    if (rc) { const m = await net.db.get('rooms/' + rc + '/meta').catch(() => null); fresh = !!(m && !m.closed && this.now() - (m.hb || 0) < 20000); }
    if (fresh) return await this.joinParty(rc);
    // 誰もいない（スリープ中）：メンバーなら最新のデータを読み込んで、自分がセッションホストとして島を起動する
    const mem = await net.db.get('worlds/' + wid + '/members').catch(() => null) || {}; if (!mem[G.code] && wid !== G.code) return { ok: false, msg: 'この島のメンバーではありません' };
    return await this.wakeShared(wid);
  }
  // 共有ワールドを起こす：最初に入った人がセッションホスト（恐竜AI・環境の計算担当）になり、ルームを開いて仲間が合流できるようにする
  async wakeShared(wid) {
    const net = G.net; if (G.player.mount) G.player.dismount(true); this.saveWpos();
    await this.enterWorld(wid, true); G.net.isHost = true; G.isHost = true;
    const owner = (await net.db.get('accounts/' + wid + '/name').catch(() => null)) || '仲間';
    try { const rc = await net.createRoom(G.code, G.player.name, wid); await net.db.update('rooms/' + rc + '/meta', { owner: wid, hostName: owner }); this.roomMeta = null; this.members = new Map(); this.subRoom(true); } catch (e) { console.warn(e); }
    this.restoreWpos(wid); G.ui.notify(`${owner} の島を起動しました（あなたがセッションホスト）。メンバーはいつでも合流できます`, 'lv'); return { ok: true };
  }
  // 島ごとに最後にいた場所を覚えておく（プレイヤーの持ち物・レベルなどはアカウントごとに保存）
  saveWpos() { const p = G.player; if (!p || !G.worldId || p.dead) return; p.wpos = p.wpos || {}; p.wpos[G.worldId] = { x: +p.pos.x.toFixed(1), y: +p.pos.y.toFixed(1), z: +p.pos.z.toFixed(1) }; }
  restoreWpos(wid) { const p = G.player, q = p.wpos && p.wpos[wid]; if (q && !p.dead) { p.pos = { ...q }; p.vel = { x: 0, y: 0, z: 0 }; p.zone = this.world.zoneAt(q.x, q.z); } }
  // 飼い主がオフラインのテイム恐竜は出さない（食料・体力・攻撃を受けることもすべて止まる）。トライブ共有の恐竜は、誰か1人でもいれば出る
  ownerOnline(code) { return code === G.code || !!(G.net.room && this.members && this.members.has(code)); }
  tameVisible(d) { return !d || !d.owner || d.shared || this.ownerOnline(d.owner); }
  sleepTames(code) {
    const host = G.net.isHost; this.dormant = this.dormant || new Map();
    for (const c of [...G.cr.list.values()]) { if (!c.tamed || c.owner !== code || c.shared || c.dead) continue; const d = G.cr.tameData(c); if (host) this.netTame(c, d); this.dormant.set(c.id, d); G.cr.list.delete(c.id); this.netCreatureGone(c.id); }
  }
  wakeTames(code) {
    if (!this.dormant) return; for (const [id, d] of [...this.dormant]) { if (d.owner !== code && !d.shared) continue; this.dormant.delete(id); const c = G.cr.loadTame(id, d); if (c) { c.rider = null; c.remoteRide = false; } }
  }
  // ---------- 口笛（ARK風の一斉命令） ----------
  whistle(cmd, all = false) {
    const p = G.player; if (p.dead) return; const N = { follow: 'ついてこい', stay: '止まれ（待機）', wander: 'うろつけ', attack: '攻撃しろ', aggressive: '攻撃的', neutral: '中立', passive: '受動' };
    const ok = (c) => c && c.tamed && !c.dead && !c.ko && c.rider == null && !c.baby;
    const t = p.mount || all ? null : this.aimCr(this.cmdRange(), true); let list = [];
    if (t && ok(t)) list = [t];
    else for (const c of G.cr.list.values()) if (ok(c) && c.id !== p.mount && Math.hypot(c.x - p.pos.x, c.z - p.pos.z) < (cmd === 'follow' ? 150 : 120)) list.push(c); // v11.6：口笛は120m（ついてこいは150m）まで届く
    if (p.mount && cmd !== 'follow') { const m = G.cr.get(p.mount); if (m && !list.includes(m) && ['aggressive', 'neutral', 'passive'].includes(cmd)) list.push(m); }
    if (!list.length) { G.ui.notify('📣 命令を聞く恐竜がいない（120m以内）'); return; }
    let val = null;
    if (cmd === 'attack') { const o = (this.wTgt && !this.wTgt.dead && G.cr.get(this.wTgt.id)) || this.aimCr(this.cmdRange(), false); if (!o || o.tamed || o.dead) { G.ui.notify('⚔️ 攻撃させたい相手に照準を合わせてから命令してください'); return; } this.atkTarget(o); return; }
    for (const c of list) { if (['aggressive', 'neutral', 'passive'].includes(cmd)) G.cr.command(c, 'aggr', cmd); else G.cr.command(c, cmd, val); }
    G.ui.notify(`📣 ${list.length === 1 ? (list[0].name || SPECIES[list[0].sp].n) : list.length + '体'}に「${N[cmd]}」`); G.audio && G.audio.play('whistle');
  }
  // ===== v11.3：SF風の転送（スキャン円 → 30秒カウントダウン → 分解 → 光のトンネル → 再構成） =====
  // 転送は「セッション」としてルームに書き込み、全員が同じ円・カウントダウン・分解を見る。0になった瞬間に円の中にいる人が各自で飛ぶ
  tpBusy(src) { const now = this.now(); for (const s of this.tps.values()) if (s.src === src && now < s.t0 + s.D) return s; return null; } // v11.6：クールタイムなし（転送シーケンス中だけ重ねて始められない）
  tpLeft(s) { return fmtCd(s.t0 + s.D - this.now()); }
  tpStart(s) {
    const p = G.player, now = this.now(); if (this.warp || p.dead || p.downed) return false;
    Object.assign(s, { id: 'tp' + uid(7), by: G.code, bn: p.name || '', t0: Math.round(now + 350), D: TP_D, x: +s.x.toFixed(2), y: +s.y.toFixed(2), z: +s.z.toFixed(2) });
    for (const k of Object.keys(s)) if (s[k] === undefined) s[k] = null;
    this.tps.set(s.id, s); if (G.net.room) G.net.db.set(G.net.rp('tps/' + s.id), s).catch(() => { });
    G.ui.close && G.ui.open && G.ui.close(); G.ui.notify(`🌀 転送シーケンス開始：光の円の中で30秒待つと、円の中の全員が転送されます（空中の人は転送されません）`, 'lv'); return true;
  }
  tpOn(k, v) { if (!v) return; const o = this.tps.get(k); if (o) Object.assign(o, v); else this.tps.set(k, { ...v, id: k }); }
  tpOff(k) { const s = this.tps.get(k); if (s && this.now() < s.t0 + s.D + 2500) return; if (s) this.tpDispose(s); this.tps.delete(k); }
  tpDispose(s) { if (s._hex) { for (const m of s._hex) G.R.disposeMesh(m); s._hex = null; } }
  // 円の中にいるか（高さもだいたい同じ所）
  tpIn2(s, x, y, z, pad = 0) { return Math.hypot(x - s.x, z - s.z) <= s.r + pad && Math.abs(y - s.y) < 6 + s.r * 0.5; }
  tpInside(s) { const p = G.player; if (p.dead || p.downed || p.zone || this.warp || this.airborne(4)) return false; return this.tpIn2(s, p.pos.x, p.pos.y, p.pos.z, p.mount ? 1.2 : 0.3); } // 空を飛んでいる人は乗れない
  tpTick(dt) {
    const p = G.player, pc = performance.now(); let ov = null; this.tpMark.clear();
    if (this.tps.size) {
      const now = this.now();
      for (const s of [...this.tps.values()]) {
        const el = now - s.t0, end = s.t0 + s.D + Math.max(s.cd || 0, 4000);
        if (now > end + 1500) { this.tps.delete(s.id); this.tpDispose(s); if (G.net.room && (s.by === G.code || G.isHost)) G.net.db.remove(G.net.rp('tps/' + s.id)).catch(() => { }); continue; }
        const dd = Math.hypot(p.pos.x - s.x, p.pos.z - s.z);
        if (el < s.D) {
          const k = clamp(el / s.D, 0, 1), inside = this.tpInside(s);
          if (dd < 120) { const left = s.D - el; if (!s._snd && left < 5300 && left > 3500) { s._snd = 1; G.audio && G.audio.play3d && G.audio.play3d('tpcharge', s.x, s.y + 1, s.z, 1, 1); } else if (left > 5300 && pc - (s._hum || 0) > 3900) { s._hum = pc; G.audio && G.audio.play3d && G.audio.play3d('tphum', s.x, s.y + 1, s.z, 1, 0.6 + k * 0.5); } } // 待っている間は低いうなり、最後の5秒で充電音
          if (dd < s.r + 30) { if (dd < s.r + 6) this.shake = Math.max(this.shake, (0.02 + k * k * 0.45) * (inside ? 1 : 0.5)); if (!ov || inside) ov = { s, inside, n: Math.max(1, Math.ceil((s.D - Math.max(0, el)) / 1000)) }; }
          if (dd < 220) { // 円の中の対象を水色に光らせる
            if (inside) this.tpMark.add('me');
            for (const [code, r] of G.remote) if (!r.dead && this.tpIn2(s, r.x, r.y, r.z, 0.3)) this.tpMark.add('p:' + code);
            for (const c of G.cr.list.values()) { if (!c.tamed || c.dead || Math.abs(c.x - s.x) > s.r + 8 || Math.abs(c.z - s.z) > s.r + 8) continue; const S = SPECIES[c.sp]; if (this.tpIn2(s, c.x, c.y, c.z, S.r * G.cr.scaleOf(c) * 0.5)) this.tpMark.add('c:' + c.id); }
            const n = (this.lite ? 1 : 2) + Math.floor(k * (this.lite ? 3 : 7)); for (let i = 0; i < n; i++) { const a = Math.random() * 6.283, rr = Math.sqrt(Math.random()) * s.r; G.fx.p(s.x + Math.cos(a) * rr, s.y + 0.1, s.z + Math.sin(a) * rr, 0, rnd(1.2, 3.5) * (1 + k), 0, rnd(0.7, 1.4), Math.random() < 0.3 ? [0.85, 1, 1] : [0.3, 0.75, 1], 0.9, rnd(0.06, 0.14) * (0.8 + s.r * 0.04), true); }
          }
        } else if (!s._f) { s._f = 1; this.tpFire(s); }
        if (s._f && G.isHost && !s._mv && el >= s.D + 900) { s._mv = 1; this.tpHostMove(s); }
        // 転送後：排熱（オベリスク・ビーコン。TEKテレポーターは建物側で）
        if (s.vent && el > s.D + 1200 && el < s.D + (s.cd || 0) && dd < 200) { const f = clamp(1 - (el - s.D - 1200) / 12000, 0.08, 1);
          if (!s._vs) { s._vs = 1; G.audio && G.audio.play3d && G.audio.play3d('tpvent', s.x, s.y + 1, s.z, 1, 1); }
          if (Math.random() < f) for (let v = 0; v < 6; v++) { if (Math.random() > 0.5) continue; const a = v / 6 * 6.283 + 0.3, rr = Math.min(s.r, s.pf || s.r) * 0.92; G.fx.p(s.x + Math.cos(a) * rr, s.y + 0.3, s.z + Math.sin(a) * rr, Math.cos(a) * rnd(0.3, 1), rnd(2, 4.5) * f + 0.6, Math.sin(a) * rnd(0.3, 1), rnd(1.2, 2.4), [0.86, 0.9, 0.95], 0.45 * f + 0.1, rnd(0.35, 0.8)); } }
      }
    }
    this.tpOverlay(ov); this.tpFxTick(pc);
  }
  // 0になった瞬間：見えている仲間・恐竜は分解を始め、自分が円の中なら飛ぶ
  tpFire(s) {
    const p = G.player, pc = performance.now(), inside = this.tpInside(s), dd = Math.hypot(p.pos.x - s.x, p.pos.z - s.z);
    if (dd < s.r + 60) { G.audio && G.audio.play3d && G.audio.play3d('warp', s.x, s.y + 1, s.z, 1, 0.85); this.tpFlashT = pc; s._fl = pc; }
    for (const [code, r] of G.remote) if (!r.dead && this.tpIn2(s, r.x, r.y, r.z, 0.3) && !this.tpE.has('p:' + code)) this.tpE.set('p:' + code, { mode: 'out', t0: pc, x0: r.x, z0: r.z, y0: r.y, h: 1.9 });
    s._cap = [];
    for (const c of G.cr.list.values()) { if (!c.tamed || c.dead) continue; const S = SPECIES[c.sp], sc = G.cr.scaleOf(c); if (!this.tpIn2(s, c.x, c.y, c.z, S.r * sc * 0.5)) continue;
      this.tpE.set('c:' + c.id, { mode: 'out', t0: pc, x0: c.x, z0: c.z, y0: c.y, h: S.h * sc, cr: 1 }); if (!c.rider && c.id !== p.mount) s._cap.push(c.id); }
    if (inside) this.tpGoSelf(s);
  }
  tpGoSelf(s) {
    const p = G.player, f = s.k === 'tek' ? 1 : 0.5; let ox = (p.pos.x - s.x) * f, oz = (p.pos.z - s.z) * f, d = s.dest, note = '';
    if (s.k === 'boss') { const ar = this.world.arenas && this.world.arenas.find(a => a.id === s.boss); if (!ar) return; d = { x: ar.x, y: ar.y, z: ar.z + ar.r * 0.6 }; ox = clamp(ox, -6, 6); oz = clamp(oz, -3, 3); }
    if (!d) return;
    if (s.k === 'bed') { const items = p.stripAll(); if (items.length) { const a = s.ry || 0; G.build.dropItems(s.x + Math.sin(a) * 1.4, s.y, s.z + Math.cos(a) * 1.4, items, 'stash', p.name, G.code); note = '（持ち物は元のベッドの足元の青い荷物袋に）'; } this.refreshPlayerModel(); this.saveSoon();
      if (s.by === G.code) this.tribeLog('travel', `🛏️ ${p.name} が ${s.nm || 'ベッド'} へファストトラベル`); }
    const ic = { tek: '🌀', bed: '🛏️', ob: '🗿', nav: '🌀' }[s.k] || '🌀', who = s.by !== G.code && s.bn ? `${s.bn} の転送で ` : '';
    const msg = s.k === 'boss' ? `⚔️ ${(SPECIES[s.boss] || {}).n || '守護者'} との戦いが始まった！（制限時間20分）` : `${ic} ${who}${s.nm || '行き先'} へ転送した${note}`;
    this.warpTo({ x: d.x + ox, y: d.y, z: d.z + oz }, { keepMount: true, msg, tp: 1 });
  }
  // ホスト：円の中にいた恐竜を行き先へ（乗られている恐竜は乗り手といっしょに動く）。守護者の召喚・寝袋の片付けもホストが行う
  tpHostMove(s) {
    const ids = (s._cap || []).filter(id => { const c = G.cr.get(id); return c && c.tamed && !c.dead && !c.rider; }).slice(0, s.k === 'boss' ? 20 : 30);
    if (s.k === 'boss') { this.startBoss(s.boss, s.ob, s.by, true); const ar = this.world.arenas.find(a => a.id === s.boss); if (ar && ids.length) this.hostTpTames({ ids, x: ar.x, z: ar.z + ar.r * 0.6, y: ar.y, area: 'a' + s.boss, from: s.by }); }
    else if (ids.length && s.dest) { if (s.k === 'tek') this.hostTpTames({ ids, dx: s.dest.x - s.x, dz: s.dest.z - s.z, x: s.dest.x, z: s.dest.z, y: s.dest.y, from: s.by }); else this.hostTpTames({ ids, x: s.dest.x, z: s.dest.z, y: s.dest.y, from: s.by }); }
    if (s.bag && s.dst && G.build.st.get(s.dst)) this.netStructRemove(s.dst);
  }
  // 分解・非表示・再構成の進み具合（下から上へ消え、上から下へ現れる）
  tpFxTick(pc) {
    for (const [key, e] of this.tpE) {
      const k = (pc - e.t0) / 900;
      if (e.mode === 'out') { if (k >= 1) { e.mode = 'hide'; e.t0 = pc; } }
      else if (e.mode === 'hide') {
        if (e.cr) { const c = G.cr.get(key.slice(2)); if (!c || c.dead) { this.tpE.delete(key); continue; } if (Math.hypot(c.x - e.x0, c.z - e.z0) > 12) { e.mode = 'in'; e.t0 = pc; this.tpPillar(c.x, c.y, c.z, false); } }
        if (pc - e.t0 > 7000) { e.mode = 'in'; e.t0 = pc; }
      } else if (k >= 1) { this.tpE.delete(key); continue; }
      // 境目から光の粒
      if (e.mode !== 'hide' && Math.random() < 0.85) { let x, y, z; if (e.cr) { const c = G.cr.get(key.slice(2)); if (!c) continue; x = c.x; y = c.y; z = c.z; } else { const r = G.remote.get(key.slice(2)); if (!r) continue; x = r.x; y = r.y; z = r.z; }
        const cy = e.mode === 'out' ? y - 0.3 + (e.h + 0.6) * k : y + e.h + 0.3 - (e.h + 0.6) * k, w = Math.max(0.5, e.h * 0.45);
        for (let i = 0; i < 3; i++) { const a = Math.random() * 6.283, rr = rnd(0.2, 1) * w; if (e.mode === 'out') G.fx.p(x + Math.cos(a) * rr, cy, z + Math.sin(a) * rr, Math.cos(a) * rnd(0.3, 1.5), rnd(1.5, 4), Math.sin(a) * rnd(0.3, 1.5), rnd(0.5, 1), [0.6, 0.95, 1], 1, 0.07, true);
          else G.fx.p(x + Math.cos(a) * rr * 2.5, cy + rnd(0.5, 2), z + Math.sin(a) * rr * 2.5, -Math.cos(a) * rr * 3, rnd(-2.5, -1), -Math.sin(a) * rr * 3, 0.45, [0.7, 1, 1], 1, 0.07, true); } }
    }
  }
  // 人の描画オプション（転送中の分解・非表示・円の中の水色の縁取り）。null＝描かない
  tpHuman(key, y, opts) {
    let clip = null;
    if (key === 'me') { const w = this.warp; if (w) { if (w.st === 'load') return null; const k = clamp(w.t / 0.9, 0, 1); clip = w.st === 'out' ? y - 0.3 + 2.4 * k : y + 2.1 - 2.4 * k; } }
    else { const e = this.tpE.get(key); if (e) { if (e.mode === 'hide') return null; const k = clamp((performance.now() - e.t0) / 900, 0, 1); clip = e.mode === 'out' ? y - 0.3 + 2.4 * k : y + 2.1 - 2.4 * k; } }
    const mark = this.tpMark.has(key); if (clip == null && !mark) return opts || null;
    return { ...(opts || {}), clipY: clip, mark };
  }
  // ほかの人の到着（光の柱と再構成）
  tpArrive(p, d) { const code = d && d[0]; this.tpPillar(p.x, p.y, p.z, true); if (code && code !== G.code) { const e = this.tpE.get('p:' + code); if (!e || e.mode !== 'in') this.tpE.set('p:' + code, { mode: 'in', t0: performance.now(), x0: p.x, z0: p.z, y0: p.y, h: 1.9 }); } }
  tpLeave(p, d) { const code = d && d[0]; if (!code || code === G.code || this.tpE.has('p:' + code)) return; this.tpE.set('p:' + code, { mode: 'out', t0: performance.now(), x0: p.x, z0: p.z, y0: p.y, h: 1.9 }); }
  tpPillar(x, y, z, snd) { this.tpPil.push({ x, y, z, t0: performance.now() }); if (this.tpPil.length > 12) this.tpPil.shift(); if (snd) G.audio && G.audio.play3d && G.audio.play3d('tpland', x, y + 1, z, 1, 1); for (let i = 0; i < 26; i++) { const a = Math.random() * 6.283, r = rnd(1.5, 3.5); G.fx.p(x + Math.cos(a) * r, y + rnd(0.2, 2.6), z + Math.sin(a) * r, -Math.cos(a) * r * 1.8, rnd(-0.5, 0.5), -Math.sin(a) * r * 1.8, 0.55, [0.7, 1, 1], 1, 0.09, true); } }
  // カウントダウン・閃光・光のトンネル（画面の重ね絵）
  tpOverlay(ov) {
    const el = this._tpEl || (this._tpEl = { c: document.getElementById('tpCount'), f: document.getElementById('tpFlash'), t: document.getElementById('tpTunnel') }); if (!el.c) return;
    if (ov) { const s = ov.s, key = `${ov.n}|${ov.inside}|${s.id}`; if (this._tpKey !== key) { this._tpKey = key;
        el.c.className = 'tpCount ' + (ov.inside ? 'in' : 'out');
        el.c.innerHTML = `<div class="tpDest">🌀 転送先：${esc(s.k === 'boss' ? '守護者の間（' + ((SPECIES[s.boss] || {}).n || '') + '）' : s.nm || '')}</div><div class="tpNum" style="animation:none">${ov.n}</div><div class="tpMsg">この範囲内の全員が転送されます</div>${ov.n > 5 ? '<div class="tpSt">⏳ 光の円の中で待ってください</div>' : ''}<div class="tpSt">${ov.inside ? '🟢 転送範囲内（円から出ると転送されません）' : '⚠️ 範囲外：円の中に入ると一緒に転送されます'}</div>${s.k === 'bed' && ov.inside ? '<div class="tpSt warn">🎒 持ち物と装備はこのベッドに残ります</div>' : ''}`;
        const nm = el.c.querySelector('.tpNum'); if (nm) { void nm.offsetWidth; nm.style.animation = ''; } if (ov.inside && (ov.n <= 10 || ov.n % 5 === 0)) G.audio && G.audio.play('beep', ov.n <= 5 ? 0.6 : 0.35); } }
    else if (this._tpKey) { this._tpKey = null; el.c.className = 'tpCount hidden'; }
    const pc = performance.now(), fk = this.tpFlashT ? 1 - (pc - this.tpFlashT) / 700 : 0; el.f.style.opacity = fk > 0 ? Math.min(1, fk * 1.4).toFixed(3) : 0;
    const w = this.warp; let tk = 0; if (w) tk = w.st === 'out' ? clamp((w.t - 0.55) / 0.35, 0, 1) : w.st === 'load' ? 1 : clamp(1 - w.t / 0.55, 0, 1);
    if(el.t.dataset.phase!==(w?.st||'')){
      el.t.dataset.phase=w?.st||'';
      el.t.dataset.label=({out:'転送開始',load:'移動先を読み込み中',in:'転送完了'})[w?.st]||'';
    }
    if (tk !== this._tunK) { this._tunK = tk; el.t.style.opacity = tk.toFixed(3); el.t.classList.toggle('on', tk > 0); }
  }
  // ===== テレポートの実体（分解 → 光のトンネルの間に行き先を読み込む → 光の柱の中で再構成して操作を戻す） =====
  warpTo(dest, o = {}) {
    const p = G.player; if (this.warp || p.dead) return; if (!o.keepMount && p.mount) p.dismount(true); p.ride2 = null; p.scope = 0;
    this.warp = { st: 'out', t: 0, t0: performance.now(), dest, o }; G.input.uiBlock = true; G.ui.close && G.ui.open && G.ui.close();
    if (!o.tp) { this.tpFlashT = performance.now(); G.audio && G.audio.play3d && G.audio.play3d('warp', p.pos.x, p.pos.y + 1, p.pos.z, 1, 0.9); }
    if (p.mount && !this.tpE.has('c:' + p.mount)) { const c = G.cr.get(p.mount); if (c) { const S = SPECIES[c.sp], sc = G.cr.scaleOf(c); this.tpE.set('c:' + c.id, { mode: 'out', t0: performance.now(), x0: c.x, z0: c.z, y0: c.y, h: S.h * sc, cr: 1 }); } }
    this.netFx('tpOut', { x: p.pos.x, y: p.pos.y, z: p.pos.z }, [G.code], true);
  }
  warpTick(dt, p) {
    const w = this.warp; w.t = (performance.now() - w.t0) / 1000; // 実時間で進める（重い端末でも止まらない）
    if (w.st === 'out') { for (let k = 0; k < 3; k++) { const a = Math.random() * 6.28, r = rnd(0.3, 0.8), y = p.pos.y - 0.3 + 2.4 * Math.min(1, w.t / 0.9); G.fx.p(p.pos.x + Math.cos(a) * r, y, p.pos.z + Math.sin(a) * r, Math.cos(a) * r * 2, rnd(1.5, 4), Math.sin(a) * r * 2, 0.7, [0.55, 0.95, 1], 1, 0.08, true); }
      if (w.t > 0.9) { w.st = 'load'; w.t0 = performance.now(); w.t = 0; const d = w.dest, mt = w.o.keepMount && p.mount ? G.cr.get(p.mount) : null;
        const zone = this.world.zoneAt(d.x, d.z); let gy = zone ? d.y : this.world.groundH(d.x, d.z); if (!zone) gy = Math.max(gy, G.build.groundAt(d.x, d.z, (d.y ?? gy) + 1)); if (d.y != null && !zone && d.y > gy && d.y - gy < 4) gy = d.y; if (zone && d.y == null) gy = this.world.groundH(d.x, d.z);
        if (mt) { mt.x = d.x; mt.z = d.z; mt.y = gy + (mt.flying ? 3 : 0.3); mt.vx = mt.vz = 0; mt.home = { x: d.x, z: d.z }; const sp = G.cr.seatPos(mt); p.pos = { x: sp.x, y: sp.y, z: sp.z }; }
        else p.pos = { x: d.x, y: gy + 0.6, z: d.z }; p.vel = { x: 0, y: 0, z: 0 }; p.zone = zone; p.ifrU = G.t + 3; } }
    else if (w.st === 'load') { const d = w.dest; const left = this.world.preloadAround ? this.world.preloadAround(d.x, d.z, 420, 4) : 0; p.vel = { x: 0, y: 0, z: 0 };
      if ((!left && w.t > 1.2) || w.t > 3.5) { w.st = 'in'; w.t0 = performance.now(); w.t = 0; this.netFx('tpIn', { x: p.pos.x, y: p.pos.y - (p.mount ? 0 : 0.6), z: p.pos.z }, [G.code]); if (p.mount) { const e = this.tpE.get('c:' + p.mount); if (e) { e.mode = 'in'; e.t0 = performance.now(); } } if (w.o.msg) G.ui.notify(w.o.msg, 'lv'); } }
    else if (w.st === 'in') { p.vel.y = Math.max(p.vel.y, -2); if (w.t > 0.9) { this.warp = null; G.input.uiBlock = false; if (G.isHost) for (let k = 0; k < 3; k++) G.cr.playerSpawnTick(true); } }
  }
  // 恐竜もいっしょに：ホストが動かす（dx,dz で相対移動、または x,z のまわりに並べる）
  hostTpTames(e) { let k = 0; for (const id of e.ids || []) { const c = G.cr.get(id); if (!c || !c.tamed || c.dead) continue; if (c.rider && c.rider !== e.from) continue;
      let x, z; if (e.dx != null) { x = c.x + e.dx; z = c.z + e.dz; } else { const a = k * 2.399, r = 5 + Math.sqrt(k) * 4; x = e.x + Math.cos(a) * r; z = e.z + Math.sin(a) * r; } k++;
      const S = SPECIES[c.sp], zn = this.world.zoneAt(x, z); let gy = this.world.groundH(x, z); if (zn && e.y != null) gy = e.y; else if (!zn && e.y != null) gy = Math.max(gy, G.build.groundAt(x, z, e.y + 1));
      c.x = x; c.z = z; c.y = gy + (S.fly && c.flying ? 3 : 0); c.vx = c.vz = 0; c.home = { x, z }; c.area = e.area || (zn ? c.area : 's'); c.dirty = true; c.target = null; if (e.area) { c.rider = null; c.remoteRide = false; } }
    if (k && e.x != null) this.netFx('tpIn', { x: e.x, y: e.y ?? this.world.groundH(e.x, e.z), z: e.z }, null, true); }
  // 自分（または共有）の、ついてきている恐竜（r以内・最大n体）
  followTames(x, z, r = 40, n = 12) { const p = G.player; return [...G.cr.list.values()].filter(c => c.tamed && !c.dead && c.id !== p.mount && !c.rider && (c.owner === G.code || c.shared) && c.cmd === 'follow' && c.follow === G.code && Math.hypot(c.x - x, c.z - z) < r).slice(0, n).map(c => c.id); }
  // ベッド・寝袋のファストトラベル：ベッドのまわりに転送の円。円の中の人は体だけが移動（持ち物は元のベッドの足元の荷物袋に）。円の中の恐竜もいっしょ
  fastTravel(srcId, dstId, sz = 0) {
    const p = G.player, B = G.build, src = B.st.get(srcId), dst = B.st.get(dstId), now = this.now();
    if (this.warp) return; if (!src || !dst || srcId === dstId) return G.ui.notify('行き先が見つかりません'); if (p.dead || p.downed) return; if (p.zone) return G.ui.notify('洞窟や守護者の間からは使えません');
    if (Math.hypot(src.x - p.pos.x, src.z - p.pos.z) > 8) return G.ui.notify('ベッドのそばで使ってください');
    if (this.tpBusy(srcId)) return G.ui.notify(`このベッドは転送シーケンス中（あと${this.tpLeft(this.tpBusy(srcId))}）`);
    const r = TP_SIZES.bed[sz] || TP_SIZES.bed[0], a = (dst.r || 0) + Math.PI / 2;
    const ok = this.tpStart({ k: 'bed', src: srcId, dst: dstId, bag: dst.t === 'bag' ? 1 : 0, x: src.x, y: src.y, z: src.z, ry: src.r || 0, r, pf: 0, nm: dst.name || structName(dst.t), dest: { x: +(dst.x + Math.sin(a) * 1.6).toFixed(2), y: +(dst.y + 0.6).toFixed(2), z: +(dst.z + Math.cos(a) * 1.6).toFixed(2) } });
    if (!ok) return;
  }
  // TEKテレポーター：パッドのまわりに円（小・中・大でエレメント1・2・3）。円の中の人・恐竜をまとめて転送。転送後は排熱しながら充電（45秒）
  tekTeleport(srcId, dstId, sz = 0) {
    const p = G.player, B = G.build, src = B.st.get(srcId), dst = B.st.get(dstId), now = this.now();
    if (this.warp) return; if (!src || !dst || srcId === dstId) return G.ui.notify('行き先が見つかりません'); if (p.dead || p.downed) return;
    const r = TP_SIZES.tek[sz] || TP_SIZES.tek[0], cost = sz + 1;
    if (Math.hypot(src.x - p.pos.x, src.z - p.pos.z) > r + 6) return G.ui.notify('テレポーターのそばで操作してください');
    { const b = this.tpBusy(srcId) || this.tpBusy(dstId); if (b) return G.ui.notify(`転送シーケンス中（あと${this.tpLeft(b)}）`); }
    const have = Inv.count(src.inv || [], 'element') + Inv.count(p.inv, 'element'); if (have < cost) return G.ui.notify(`エレメントが${cost}つ必要です（テレポーターの中か持ち物に）`);
    let need = cost; const inS = Math.min(need, Inv.count(src.inv || [], 'element')); if (inS > 0) { Inv.removeItem(src.inv, 'element', inS); need -= inS; this.netStructUpdate(srcId, { inv: Inv.serialize(src.inv) }); } if (need > 0) Inv.removeItem(p.inv, 'element', need);
    const ok = this.tpStart({ k: 'tek', src: srcId, dst: dstId, x: src.x, y: src.y + 0.32, z: src.z, r, pf: 3.0, nm: dst.name || 'テレポーター', dest: { x: +dst.x.toFixed(2), y: +(dst.y + 0.32).toFixed(2), z: +dst.z.toFixed(2) } });
    if (!ok) return; const t = now + 350 + TP_D; this.netStructUpdate(srcId, { tpVt: t + 15000 }); this.netStructUpdate(dstId, { tpVt: t + 15000 }); this.saveSoon(); // 転送後15秒は排熱（見た目だけ）
  }
  // v11.8：🌀テレポート（右上のボタン）。行き先＝目覚める場所（1〜8）から見た東西南北の少し先（海・崖・洞窟の入口は避けて近くの安全な陸地）
  navDest(i, dir) {
    const W = this.world, sp = W.spawns[i]; if (!sp) return null; const D = { n: [0, -1], e: [1, 0], s: [0, 1], w: [-1, 0] }[dir] || [1, 0], base = Math.atan2(D[0], D[1]);
    for (const da of [0, 0.18, -0.18, 0.36, -0.36, 0.55, -0.55]) { const a = base + da, dx = Math.sin(a), dz = Math.cos(a);
      for (const d of [600, 520, 680, 440, 760, 360, 300, 240, 180]) { /* v11.11：約600m先（東西南北ではっきり違う場所に） */ const x = sp.x + dx * d, z = sp.z + dz * d; if (x < -HALF + 120 || x > 2900 || z < -HALF + 120 || z > HALF - 120) continue;
        if (W.zoneAt(x, z) || W.terrainH(x, z) < 1 || W.slope(x, z) > 0.32 || W.noBuild(x, z) || !W.safeSpot(x, z)) continue;
        return { x: +x.toFixed(2), y: +W.groundH(x, z).toFixed(2), z: +z.toFixed(2), d }; } }
    return null;
  }
  // 空中にいるか（ジャンプ中・落下中・空を飛んでいる恐竜の上）
  airborne(lim = 1.6) { const p = G.player, W = this.world; if (p.mount) { const c = G.cr.get(p.mount); if (!c) return false; if (c.flying) return true; return c.y - Math.max(W.groundH(c.x, c.z), SEA) > lim + 1; }
    if (p.swim || p.onGround) return false; const gy = Math.max(W.groundH(p.pos.x, p.pos.z), G.build.groundAt(p.pos.x, p.pos.z, p.pos.y + 0.3)); return p.pos.y - gy > lim; }
  navTp(i, dir, sz = 1) {
    const p = G.player, W = this.world; if (this.warp || p.dead || p.downed) return; if (p.zone) return G.ui.notify('洞窟や守護者の間の中からはテレポートできません');
    if (this.airborne()) return G.ui.notify('🌀 空中ではテレポートできません（地面か水の上で）');
    const busy = this.tpBusy('p:' + G.code); if (busy) return G.ui.notify(`🌀 転送シーケンス中（あと${this.tpLeft(busy)}）`);
    const dest = this.navDest(i, dir); if (!dest) return G.ui.notify('その方角は海や崖で転送できません');
    const dn = { n: '北', e: '東', s: '南', w: '西' }[dir] || '', sp = W.spawns[i], r = TP_SIZES.nav[sz] ?? TP_SIZES.nav[1];
    const gy = Math.max(W.groundH(p.pos.x, p.pos.z), G.build.groundAt(p.pos.x, p.pos.z, p.pos.y + 0.5)), cy = p.swim ? Math.max(gy, SEA) : gy;
    this.tpStart({ k: 'nav', src: 'p:' + G.code, x: p.pos.x, y: cy, z: p.pos.z, r, pf: 0, nm: `${i + 1}. ${sp.n}の${dn}側`, dest });
  }
  // オベリスク・ビーコンの転送ネットワーク（円の中の人・恐竜）。深淵の島への遠征はLv50から。使ったオベリスクは1分の充電
  obTravel(fromPos, key, sz = 0) {
    if (this.warp) return; const p = G.player; if (p.dead || p.downed) return;
    const src = 'ob:' + (fromPos.id || 'x'), busy = this.tpBusy(src); if (busy) return G.ui.notify(`転送シーケンス中（あと${this.tpLeft(busy)}）`);
    let d = null, nm = ''; if (key === 'abyss') { if (p.lvl < 50) return G.ui.notify('深淵の島への遠征はLv50から'); const b = this.beacons()[0]; if (!b) return; d = { x: b.x, y: b.y, z: b.z + 8 }; nm = '深淵の島'; }
    else { const o = this.world.obelisks.find(q => q.id === key); if (!o) return; d = { x: o.x, y: o.y + 0.8, z: o.z + 14 }; nm = o.n; }
    const isOb = fromPos.id !== 'abyss', r = TP_SIZES.ob[sz] || TP_SIZES.ob[0];
    this.tpStart({ k: 'ob', src, x: fromPos.x, y: isOb ? fromPos.y + 0.8 : fromPos.y, z: fromPos.z, r, pf: isOb ? 9.5 : 0, cd: 15000, vent: 1, nm, dest: { x: +d.x.toFixed(2), y: +d.y.toFixed(2), z: +d.z.toFixed(2) } });
  }
  // 深淵の島のビーコン（帰り道）
  beacons() { if (this._bc) return this._bc; const r = this.world.abyssRuin; if (!r) return (this._bc = []); const x = r.x - 14, z = r.z + 26; return (this._bc = [{ id: 'abyss', n: '深淵の島のビーコン', x, z, y: this.world.groundH(x, z), col: 0x9a6aff }]); }
  // ===== v11：遠くの1体への個別命令 =====
  // 照準の先にいる自分（または共有）の恐竜／野生の生き物：v11.6で250m（望遠鏡・双眼鏡でのぞいている時は450m）。遠くの小さな恐竜も狙いやすいよう、照準のまわり少しまで拾う
  aimCr(range, mine, any = false) {
    const ray = this.aimRay(), p = G.player, cd = this.camDist || 0, o = ray.o, dv = ray.d; let best = null, bs = 1e9;
    for (const c of G.cr.list.values()) { if (c.dead || (c.rider && !any) || c.id === p.mount) continue; if (any ? c.tamed && c.owner === G.code : mine ? !(c.tamed && (c.owner === G.code || c.shared)) : c.tamed || c.boss) continue;
      const s = SPECIES[c.sp], sc = G.cr.scaleOf(c), vx = c.x - o[0], vy = c.y + s.h * sc * 0.5 - o[1], vz = c.z - o[2], t = vx * dv[0] + vy * dv[1] + vz * dv[2]; if (t < 0 || t > range + cd) continue;
      const px = vx - dv[0] * t, py = vy - dv[1] * t, pz = vz - dv[2] * t, perp = Math.hypot(px, py, pz), R = Math.max(s.r, s.h * 0.45) * sc * 1.1 + 0.25 + t * 0.022; if (perp > R) continue;
      const sc2 = perp / R + t / ((range + cd) * 3); if (sc2 < bs) { bs = sc2; best = c; } }
    this._aimSc = bs; return best;
  }
  // v11.10：照準の先のプレイヤー（ネットガン用）
  aimPlayer(range) { const ray = this.aimRay(), o = ray.o, dv = ray.d, cd = this.camDist || 0; let best = null, bt = 1e9; for (const r of G.remote.values()) { if (r.dead) continue; const vx = r.x - o[0], vy = r.y + 1 - o[1], vz = r.z - o[2], t = vx * dv[0] + vy * dv[1] + vz * dv[2]; if (t < 0 || t > range + cd) continue; const perp = Math.hypot(vx - dv[0] * t, vy - dv[1] * t, vz - dv[2] * t); if (perp < 0.7 + t * 0.015 && t < bt) { bt = t; best = r; } } return best; }
  cmdRange() { return G.player.scope ? 450 : 250; }
  // v11.6：ねらった自分の恐竜を呼んで、近くに来たら自動で乗る（遠くの恐竜をねらって ✋／E でも）
  callRide(c) { const s = SPECIES[c.sp]; if (!s.ride || c.baby) return false; G.cr.command(c, 'follow'); if (!G.cr.hasSaddle(c)) { this.cmdFx(c, 'こっちに来い'); G.ui.notify(`📣 ${c.name || s.n}を呼んだ（乗るには鞍が必要）`); return true; } this.callRideId = c.id; this.callRideT = G.t + 90; this.cmdFx(c, 'こっちに来い'); G.ui.notify(`📣 ${c.name || s.n}を呼んだ（そばに来たら自動で乗る）`); return true; }
  callRideTick() { if (!this.callRideId) return; const p = G.player, c = G.cr.get(this.callRideId); if (!c || c.dead || c.ko || p.dead || p.downed || p.mount || G.t > this.callRideT) { this.callRideId = null; return; }
    const s = SPECIES[c.sp], d = Math.hypot(c.x - p.pos.x, c.z - p.pos.z); if (d < s.r * G.cr.scaleOf(c) + 4.5 && Math.abs(c.y - p.pos.y) < 6) { this.callRideId = null; G.cr.tryMount(c); } }
  cmdFx(c, txt) { const p = G.player; p.whT = G.t + 0.75; this.netFx('whistle', { x: p.pos.x, y: p.pos.y, z: p.pos.z }); if (c) this.netFx('cmdIcon', { x: c.x, y: c.y, z: c.z }, [c.id, txt]); }
  // Tを短く押す：ねらった1体を呼び戻す／野生の生き物をねらっていれば、ついてきている仲間に攻撃させる／何もねらっていなければ近くの全員を呼ぶ
  whistleTap() {
    const p = G.player; if (p.dead || p.downed) return; let tg = this.cmdTgt;
    if (tg && !p.mount) { tg = this.aimCr(this.cmdRange(), true); const s1 = this._aimSc, w0 = this.aimCr(this.cmdRange(), false); if (w0 && this._aimSc < s1) { this.atkTarget(w0); return; } } // 自分の恐竜と野生が両方照準の近くにいる時は、照準の中心に近い方
    if (tg) { G.cr.command(tg, 'follow'); this.cmdFx(tg, 'こっちに来い'); G.ui.notify(`📣 ${tg.name || SPECIES[tg.sp].n}（Lv${tg.lv}）：こっちに来い（${Math.round(Math.hypot(tg.x - p.pos.x, tg.z - p.pos.z))}m）`); return; }
    const w = p.mount ? null : this.aimCr(this.cmdRange(), false);
    if (w) { this.atkTarget(w); return; }
    this.whistle('follow'); this.cmdFx(null);
  }
  // v11.6：ねらった野生の生き物を攻撃させる（ついてきている恐竜は150m以内、待機・うろつき中の自分の恐竜は60m以内）
  atkTarget(w) {
    const p = G.player, list = [...G.cr.list.values()].filter(c => { if (!c.tamed || c.dead || c.ko || c.baby || c.rider != null) return false; const fol = c.cmd === 'follow' && c.follow === G.code; if (!fol && c.owner !== G.code && !c.shared) return false; const d = Math.hypot(c.x - p.pos.x, c.z - p.pos.z); return fol ? d < 150 : d < 60; });
    if (!list.length) { G.ui.notify('⚔️ 命令を聞く仲間がいない（ついてきている恐竜150m・それ以外60m以内）'); return; }
    for (const c of list) { G.cr.command(c, 'attack', w.id); this.netFx('cmdIcon', { x: c.x, y: c.y, z: c.z }, [c.id, '攻撃！']); } this.cmdFx(w, 'ねらえ！');
    G.ui.notify(`⚔️ ${list.length}体に「${SPECIES[w.sp].n}（Lv${w.lv}）を攻撃」`);
  }
  remoteCmdTick(dt) {
    const p = G.player, I = G.input.I; this.rcT = (this.rcT || 0) - dt;
    if (this.rcT <= 0) { this.rcT = 0.1; this.cmdTgt = p.dead || p.downed || p.mount || G.ui.open ? null : this.aimCr(this.cmdRange(), true); this.callRideTick(); }
    const busy = G.ui.open || !G.ui.modal.classList.contains('hidden');
    if (I.tHeld && !busy && !p.dead && !p.downed) { this.tT = (this.tT || 0) + dt; if (this.tT > 0.38 && !this.tWheel) { this.tWheel = true; const c = this.cmdTgt; if (c) { G.ui.showRemoteWheel(c); this.cmdFx(null); } else { this.wTgt = p.mount ? null : this.aimCr(this.cmdRange(), false); G.ui.showWhistle(this.wTgt); } } }
    else if (this.tT > 0) { if (!this.tWheel && !busy) this.whistleTap(); this.tT = 0; this.tWheel = false; }
  }
  // ---------- ホストの引き継ぎ ----------
  onRoomMeta(m) {
    if (!m || !G.net.room) return; this.roomMeta = m;
    if (m.closed) { G.ui.notify('パーティーが解散されました'); this.leaveParty(true); return; }
    if (m.sim === G.code && !G.net.isHost) { this.promote(); return; }
    if (m.sim !== G.code && G.net.isHost) { this.demote(m); return; }
    if (!G.net.isHost) {
      if (m.tod != null && Math.abs(angDiff(G.tod * 6.28, m.tod * 6.28)) > 0.05) G.tod = m.tod; G.day = m.day || G.day; this.boss = m.boss || null;
      if (m.w) { G.weather.set(m.w); if (m.wd != null) G.weather.windDir = m.wd; }
    }
  }
  electionTick(dt) {
    const net = G.net, m = this.roomMeta; if (!net.room || net.isHost || !m || m.closed || this.claiming) return;
    this.elT = (this.elT || 0) - dt; if (this.elT > 0) return; this.elT = 1;
    const now = this.now(), mem = this.members || new Map(), simHere = mem.has(m.sim);
    if (simHere) this.simGoneT = 0; else if (!this.simGoneT) this.simGoneT = now;
    const stale = now - (m.hb || now) > 9000 || (!simHere && now - this.simGoneT > 4000); if (!stale) return;
    const cands = [...mem.keys()].filter(k => k !== m.sim).sort(), late = now - (m.hb || now) > 20000;
    if (cands[0] !== G.code && !late) return;
    this.claiming = true; net.claimSim(G.code, G.player.name, m.sim).then(ok => { this.claiming = false; if (ok) { this.roomMeta = { ...m, sim: G.code, simName: G.player.name, hb: this.now() }; this.promote(); } }).catch(() => { this.claiming = false; });
  }
  // ゲスト → ホスト：落ちたホストの代わりに世界を動かす（データは島の持ち主の島に保存され続ける）
  async promote() {
    if (this.promoting || G.net.isHost) return; this.promoting = true; const net = G.net, old = this.roomMeta && this.roomMeta.hostName;
    try {
      net.isHost = true; G.isHost = true; net.unsubRole(); this.subRole(true); this.subWorldData(true);
      await this.loadHostWorld();
      for (const c of G.cr.list.values()) { if (c.tamed) continue; c.net = null; c.netPrev = null; const st = calcStats(c); c.hp = st.hp * (c.hpPct ?? 1); c.tor = st.tor * (c.torPct || 0); c.state = 'idle'; c.target = null; if (c.ko) { c.tor = st.tor * Math.max(0.35, c.torPct ?? 0.6); if (!c.tame) c.tame = { prog: 0, eff: 1, eatT: 0, by: null }; } this.netCreatureInfo(c); }
      G.cr.tm.clear(); G.cr.pendingInfo.clear(); G.cr.fillSpawn && G.cr.fillSpawn();
      this.netT = 0; this.snapT = 0; this.hbT = 0; this.metaT = 0;
      G.ui.notify(`👑 ${old && this.roomMeta.sim !== this.roomMeta.host ? 'ホスト' : old || 'ホスト'}の通信が途切れたため、あなたがホストを引き継ぎました（ゲームは続きます）`, 'lv');
    } finally { this.promoting = false; }
  }
  // ホスト → ゲスト：自分が落ちている間に他の人が引き継いでいたとき
  demote(m) {
    const net = G.net; net.isHost = false; G.isHost = false; net.unsubRole(); this.subRole(false); this.subWorldData(false);
    for (const c of [...G.cr.list.values()]) if (!c.tamed) G.cr.list.delete(c.id);
    G.ui.notify(`📶 通信が途切れていた間に ${m.simName || '仲間'} がホストを引き継ぎました。そのまま遊べます`, 'lv');
  }
  subRole(host) {
    const net = G.net;
    if (host) net.subRole(net.rp('ev'), { add: (k, v) => { this.onEv(v); net.db.remove(net.rp('ev/' + k)); } });
    else {
      net.subRole(net.rp('ci'), { add: (k, v) => G.cr.pendingInfo.set(k, { sp: v.sp, lv: v.lv, sex: v.sx, col: v.col, alpha: v.al, elite: v.el, area: v.ar, w: v.w || undefined }), chg: (k, v) => { G.cr.pendingInfo.set(k, { sp: v.sp, lv: v.lv, sex: v.sx, col: v.col, alpha: v.al, elite: v.el, area: v.ar, w: v.w || undefined }); const c = G.cr.get(k); if (c && !c.tamed && v.w) { c.w = v.w; c.lv = v.lv; } }, rem: (k) => { G.cr.pendingInfo.delete(k); const c = G.cr.get(k); if (c && !c.tamed) G.cr.list.delete(k); } });
      net.subRole(net.rp('cr'), { cb: (v) => v && !net.isHost && G.cr.applySnapshot(v.s || '', performance.now()) });
      net.subRole(net.rp('tm'), { add: (k, v) => G.cr.tm.set(k, v), chg: (k, v) => G.cr.tm.set(k, v), rem: (k) => G.cr.tm.delete(k) });
    }
  }
  subRoom(host) {
    const net = G.net, me = G.code; this.members = this.members || new Map();
    net.sub(net.rp('p'), { add: (k, v) => k !== me && this.remoteUpdate(k, v), chg: (k, v) => k !== me && this.remoteUpdate(k, v), rem: (k) => { G.remote.delete(k); const m = this.remoteModels.get(k); if (m) this.remoteModels.delete(k); for (const c of G.cr.list.values()) if (c.rider === k) { c.rider = null; c.remoteRide = false; } } });
    net.sub(net.rp('pi'), { add: (k, v) => this.remoteInfo(k, v), chg: (k, v) => this.remoteInfo(k, v) });
    net.sub(net.rp('mem'), { add: (k, v) => { this.members.set(k, v); if (k !== me && G.started) G.ui.notify(`👋 ${v.n} が参加しました`); this.wakeTames(k); G.ui.refreshParty(); }, chg: (k, v) => this.members.set(k, v), rem: (k, v) => { this.members.delete(k); if (k !== me) this.sleepTames(k); if (k !== me) G.ui.notify(`${(v && v.n) || 'プレイヤー'} が${this.roomMeta && this.roomMeta.sim === k ? '落ちました' : '退出しました'}`); G.ui.refreshParty(); } });
    // v9：チャットは直近40件だけデータベースに残す（古いものはホストが消す）
    this.chatKeys = []; G.ui.chat = [];
    net.sub(net.rp('chat'), { add: (k, v) => { this.chatKeys.push(k); if (this.chatKeys.length > 40) { const old = this.chatKeys.shift(); if (G.net.isHost) net.db.remove(net.rp('chat/' + old)).catch(() => { }); } G.ui.chatMsg(v); } });
    G.pins.sub(net);
    net.sub(net.rp('nd'), { add: (k, v) => this.nodeNet(k, v), chg: (k, v) => this.nodeNet(k, v) });
    net.sub(net.rp('fx'), { add: (k, v) => { if (v.by !== me) G.fx.remoteFx(v.k, v.p, v.d); } });
    net.sub(net.rp('tps'), { add: (k, v) => this.tpOn(k, v), chg: (k, v) => this.tpOn(k, v), rem: (k) => this.tpOff(k) }); // v11.3：転送セッション
    net.sub(net.rp('to/' + me), { add: (k, v) => { this.onMsg(v); net.db.remove(net.rp('to/' + me + '/' + k)); } });
    net.sub(net.rp('meta'), { cb: (m) => this.onRoomMeta(m) });
    this.subRole(host);
  }
  remoteUpdate(k, v) {
    let r = G.remote.get(k); if (!r) { r = { code: k, x: v.x, y: v.y, z: v.z, ry: v.r || 0, name: '...', rig: new Rig(humanBones()), ph: 0 }; G.remote.set(k, r); }
    // 受信スナップショットを時刻つきで蓄積（少し遅らせて補間 → 他プレイヤーがなめらかに動く）
    const lt = performance.now(), st = v.t ?? lt, d = lt - st; r.off = r.off == null || d < r.off ? d : r.off + (d - r.off) * 0.02;
    const T0 = st + r.off; r.buf = r.buf || []; if (r.buf.length && Math.hypot(v.x - r.buf[r.buf.length - 1].x, v.z - r.buf[r.buf.length - 1].z) > 40) r.buf.length = 0;
    if (!r.buf.length || T0 > r.buf[r.buf.length - 1].t) r.buf.push({ t: T0, x: v.x, y: v.y, z: v.z, r: v.r || 0 }); if (r.buf.length > 30) r.buf.shift();
    r.tx = v.x; r.ty = v.y; r.tz = v.z; r.tr = v.r; r.vy = v.c ?? v.r; r.a = v.a || 0; r.h = v.h || ''; r.mt = v.m ? v.m[0] : null; r.area = v.ar || 's'; r.dead = !!(r.a & 32); r.crouch = !!(r.a & 4); r.inWater = !!(r.a & 8); r.t = performance.now();
    { const dn = !!(r.a & 128); if (dn && !r.downed) { r.dnSince = G.t; if (G.ui && G.player && !G.player.dead) { G.ui.notify(`🆘 ${this.nameOf(k)} がダウン！ そばで✋（E）を長押しして蘇生`, 'death'); G.audio && G.audio.play('heart', 1); } } r.downed = dn; r.dn = dn ? v.dn || [60, 0] : null; }
    if (G.isHost && v.m) { const c = G.cr.get(v.m[0]); if (c && c.tamed) { c.x = v.m[1]; c.y = v.m[2]; c.z = v.m[3]; c.ry = v.m[4]; c.rider = k; c.remoteRide = true; c.spdNow = v.m[5] || 0; c.flying = !!v.m[6]; } }
    if (G.isHost && !v.m) for (const c of G.cr.list.values()) if (c.rider === k) { c.rider = null; c.remoteRide = false; }
  }
  remoteInfo(k, v) { if (k === G.code) return; const r = G.remote.get(k) || { code: k, x: 0, y: -999, z: 0, ry: 0, rig: new Rig(humanBones()), ph: 0 }; r.name = v.n; r.lvl = v.l; r.eq = v.e || {}; r.look = v.a || null; r.mkey = JSON.stringify(r.eq) + JSON.stringify(r.look); G.remote.set(k, r); }
  nodeNet(k, v) { const n = this.world.nodes[+k]; if (!n) return; if (v > this.now()) { if (!n.dead) this.world.killNode(n, v); } else this.world.reviveNode(n); }
  // ---------- ネットワーク補助 ----------
  playerPositions() {
    const p = G.player, out = [];
    if (p) out.push({ code: G.code, hpf: p.hp / (p.maxHp || 100), x: p.pos.x, y: p.pos.y, z: p.pos.z, ry: p.yaw, vy: G.input.I.camYaw, dead: p.dead, mt: p.mount, crouch: p.crouch, area: this.areaOf(p.pos.x, p.pos.z), inWater: p.swim || p.under || (p.mount && (G.cr.get(p.mount) || {}).swimming), downed: !!p.downed, dnT: p.downed ? G.t - p.downed.t0 : 0 });
    for (const r of G.remote.values()) if (r.ty > -900) out.push({ code: r.code, x: r.tx ?? r.x, y: r.ty ?? r.y, z: r.tz ?? r.z, ry: r.ry, vy: r.vy ?? r.tr ?? r.ry, dead: r.dead, mt: r.mt, crouch: r.crouch, area: r.area, inWater: r.inWater, downed: !!r.downed, dnT: r.downed ? G.t - (r.dnSince ?? G.t) : 0 });
    return out;
  }
  areaOf(x, z) { const zn = this.world.zoneAt(x, z); if (!zn) return 's'; return zn.kind === 'cave' ? 'c' + zn.id : 'a' + zn.id; }
  sendTo(code, msg) { if (!code) return; if (code === G.code) { this.onMsg(msg); return; } G.net.to(code, msg); }
  giveTo(code, items, msg, raw = false) { this.sendTo(code, { t: 'give', items, m: msg }); }
  // ---------- 部族ログ（ARK風：死亡・テイム・アルファ討伐などをパーティー全員に通知して記録） ----------
  tribeLog(k, m) {
    const e = { k, m, d: G.day, h: +G.tod.toFixed(3), t: this.now() };
    try { G.net.db.push(G.net.wp('log'), e); } catch { this.onLog('l' + uid(6), e); }
  }
  onLog(key, e) {
    if (!e || !e.m) return; if (this.logList.some(x => x.key === key)) return; this.logList.push({ ...e, key }); this.logList.sort((a, b) => a.t - b.t);
    if (e.t >= (this.joinT || 0) - 3000) { G.ui.notify(e.m, e.k === 'pdeath' || e.k === 'cdeath' ? 'death' : e.k === 'alpha' || e.k === 'boss' || e.k === 'tame' ? 'lv' : ''); if (e.k === 'pdeath' || e.k === 'cdeath') G.audio && G.audio.play('hurt'); }
    if (this.logList.length > 120) { const old = this.logList.splice(0, this.logList.length - 100); if (G.isHost) for (const o of old) try { G.net.db.remove(G.net.wp('log/' + o.key)); } catch { } }
    G.ui.refreshParty && G.ui.refreshParty();
  }
  static logTime(e) { const t = ((e.h ?? 0) * 24) % 24; return `${e.d || 1}日目 ${String(Math.floor(t)).padStart(2, '0')}:${String(Math.floor((t % 1) * 60)).padStart(2, '0')}`; }
  nameOf(code) { if (code === G.code) return G.player.name; const r = G.remote.get(code); return r && r.name || 'だれか'; }
  broadcastNote(m, x, z, important) {
    const me = G.player.pos; if (important || Math.hypot(me.x - x, me.z - z) < 120) G.ui.notify(m, important ? 'lv' : '');
    if (G.net.room && G.net.isHost) for (const r of G.remote.values()) if (important || Math.hypot(r.x - x, r.z - z) < 120) G.net.to(r.code, { t: 'note', m });
  }
  onMsg(v) {
    const p = G.player;
    switch (v.t) {
      case 'dmg': p.hurt(v.a, v.tor || 0, v.n, false, v.kb ? { from: v.kb, boss: !!v.bs, sz: v.sz || 1, km: v.km || 1 } : null); if (v.fx) p.addFx(v.fx); if (v.blur) G.ui.blur(); if (v.pin) { p.pinT = G.t + v.pin; G.ui.notify('押さえ込まれて動けない！'); } break;
      case 'buff': if (v.k === 'courage') { p.courageT = G.t + v.d; G.ui.notify('勇気の咆哮：攻撃力アップ・受けるダメージダウン'); } break;
      case 'xp': p.addXp(v.n, false); break;
      case 'give': for (const s of Inv.deserialize(v.items)) p.giveStack(s); if (v.m) G.ui.notify(v.m); break;
      case 'stun': { const c = G.cr.get(v.id); if (c) c.stunU = G.t + v.s; break; }
      case 'note': G.ui.notify(v.m, v.lv ? 'lv' : ''); break;
      case 'tp': this.warpTo({ x: v.x, y: v.y, z: v.z }, { msg: v.m }); break;
      case 'tpGo': if (!p.dead && !p.downed) this.warpTo({ x: v.x, y: v.y, z: v.z }, { msg: v.m, keepMount: true }); break; // v11：TEKテレポーターのパッドに一緒に乗っていた
      case 'tamed': p.tames++; G.audio && G.audio.play('tame'); if (v.id) setTimeout(() => G.ui.showNameTame(v.id, SPECIES[v.sp] ? SPECIES[v.sp].n : ''), 600); break;
      case 'grabbed': p.carriedBy = v.by; if (p.mount) p.dismount(true); G.ui.notify(`🦅 ${v.n} につかまれた！`); break;
      case 'healp': p.hp = Math.min(p.maxHp, p.hp + p.maxHp * (v.f || 0.1)); G.ui.notify('💚 スノーアウルの鳴き声で回復した'); break; // v12.3
      case 'dropped': p.carriedBy = null; p.vel.y = 0; if (v.para) { p.chuteU = G.t + 40; G.ui.notify('🦅 放された：🪂 パラシュートでゆっくり降りる'); } else G.ui.notify('🦅 放された'); break;
      case 'kill': p.kills++; break;
      case 'bossWin': this.bossReward(v.boss); break;
      case 'mountFail': if (p.mount) { p.mount = null; G.ui.notify(v.m || '乗れませんでした'); } break;
      case 'revping': p.onRevivePing(v.from, v.med); break;
      case 'netP': { if (p.dead) break; if (p.netImmU > G.t) { this.sendTo(v.from, { t: 'note', m: `🕸️ ${p.name} は縄が切れたばかり：あと${Math.ceil(p.netImmU - G.t)}秒は再捕獲できない` }); break; } if (p.netU > G.t) break; // v11.10：プレイヤーへのネット
        p.netU = G.t + (v.T || 15); p.netT0 = G.t; p.netMax = v.T || 15; G.ui.notify(`🕸️ ${this.nameOf(v.from)} のネットに捕まった！（${v.T || 15}秒動けない・仲間に✋長押しで切ってもらえる）`, 'death'); G.audio && G.audio.play('nethit'); this.sendTo(v.from, { t: 'note', m: `🕸️ ${p.name} をネットで拘束した（${v.T || 15}秒）` }); break; }
      case 'netcut': if (p.netU > G.t) { p.netU = 0; p.netImmU = G.t + 30; G.ui.notify(`🕸️ ${this.nameOf(v.by)} がネットを切ってくれた`); } break;
      case 'netMount': { const c = G.cr.get(v.id); if (c && p.mount === c.id) { c.netU = G.t + (v.T || 20); c.netT0 = G.t; c.netMax = v.T || 20; G.ui.notify(`🕸️ 乗っている${c.name || SPECIES[c.sp].n}がネットに捕まった！（${v.T || 20}秒動けない）`, 'death'); } break; }
      case 'refund': for (const [id, q] of Object.entries(v.items || {})) if (q > 0) p.give(id, q); break;
      case 'craftXp': p.addXp(v.xp || 0); break;
      case 'note': G.ui.notify(v.m || ''); break;
      case 'revived': { if (v.med) { const m = p.inv.find(q => q.id === 'medbrew'); if (m) Inv.removeStack(p.inv, m.u, 1); } G.ui.notify(`💚 ${this.nameOf(v.by)} を蘇生した！${v.med ? '（医療用ブリューを1つ使った）' : ''}`, 'lv'); p.addXp(25); break; }
      case 'cryoData': { const st = p.inv.find(q => q.id === 'cryopod' && q.x && q.x.pend === v.id); if (!st) break; if (!v.d) { st.x = null; G.ui.notify('冷凍できませんでした'); break; } st.x = { cr: v.d, n: `クライオポッド（${v.d.name || SPECIES[v.d.sp].n} Lv${v.d.lv}）` }; G.ui.notify(`❄️ ${v.d.name || SPECIES[v.d.sp].n} をクライオポッドに入れた`); this.saveSoon(); break; }
    }
  }
  onEv(e) { // ホスト：クライアントからのイベント
    const C = G.cr;
    switch (e.t) {
      case 'milk': G.cr.milkWyvern(e.id, e.from); break;
      case 'eggTheft': C.eggTheft(e, e.from); break;
      case 'hit': C.applyHit(e); break; case 'carcass': C.applyCarcass(e); break; case 'feed': C.applyFeed(e); break; case 'take': C.applyTake(e); break; case 'narc': C.applyNarc(e); break;
      case 'cmd': C.applyCmd(e); break; case 'mount': { const c = C.get(e.id); if (!c || (c.rider && c.rider !== e.from) || !C.hasSaddle(c)) this.sendTo(e.from, { t: 'mountFail' }); else C.applyMount(e); break; }
      case 'dismount': C.applyDismount(e); break; case 'grab': C.applyGrab(e); break; case 'rideAtk': C.applyRideAtk(e); break; case 'grabRel': C.applyGrab({ ...e, rel: true, self: true }); break; case 'rideAnim': C.applyRideAnim(e); break; case 'rbreath': C.applyRBreath(e); break; case 'special': applySpecial(e); break; case 'dinoGive': C.applyDinoGive(e); break; case 'strain': C.applyStrain(e); break;
      case 'summon': this.startBoss(e.boss, e.ob, e.from); break;
      case 'egg': this.hostPlaceEgg(e.e); break; case 'takeEgg': this.hostTakeEgg(e.id, e.from); break;
      case 'netCut': this.hostNetCut(e); break; // v11.9
      case 'cryoIn': this.hostCryoIn(e); break; case 'cryoOut': this.hostCryoOut(e); break;
      case 'tpTames': this.hostTpTames(e); break; // v11：テレポートで恐竜も一緒に
      case 'craftReq': G.build.hostCraftReq(e); break; case 'craftCancel': G.build.hostCraftCancel(e); break; // v11：作業台のクラフト
    }
  }
  // ---- v11：C4・起爆装置・クライオポッド ----
  placeC4(held) {
    const p = G.player; const a = G.build.aimPoint(); if (!a || a.air || Math.hypot(a.x - p.pos.x, a.z - p.pos.z) > 6.5) { G.ui.notify('もっと近く（6m以内）の地面や建物をねらってください'); return; }
    if (G.world.noBuild(a.x, a.z)) { G.ui.notify('ここには仕掛けられません'); return; }
    const id = 's' + uid(9); this.netStruct(id, { t: 'c4', x: +a.x.toFixed(2), y: +a.y.toFixed(2), z: +a.z.toFixed(2), r: +(p.yaw + Math.PI).toFixed(3), hp: 600, pt: this.now(), by: G.code });
    Inv.removeStack(p.inv, held.u, 1); G.audio && G.audio.play('beep'); G.ui.notify('🧨 C4を仕掛けた（起爆装置を持って攻撃ボタンで爆発）');
  }
  detonate() {
    const p = G.player, list = []; for (const [id, s] of G.build.st) if (s.t === 'c4' && s.by === G.code && Math.hypot(s.x - p.pos.x, s.z - p.pos.z) < 300) list.push([id, s]);
    if (!list.length) { G.ui.notify('300m以内に、自分のC4がありません'); return; }
    G.audio && G.audio.play('beep'); list.forEach(([id, s], i) => setTimeout(() => { if (!G.build.st.has(id)) return; this.netStructRemove(id); this.explode(s.x, s.y + 0.2, s.z, 7, 900); }, 250 + i * 160));
  }
  useCryo(held) {
    const p = G.player, x = held.x || {};
    if (x.pend) { G.ui.notify('冷凍中…'); return; }
    if (x.cr) { // 出す
      const a = G.build.aimPoint(); const ok = a && !a.air && Math.hypot(a.x - p.pos.x, a.z - p.pos.z) < 12 && (G.world.groundH(a.x, a.z) > SEA - 0.5 || (SPECIES[x.cr.sp] && SPECIES[x.cr.sp].swim));
      if (!ok) { G.ui.notify('出したい場所（12m以内の地面）をねらってください'); return; }
      if (this.zone && this.zone.kind === 'cave' && SPECIES[x.cr.sp].r > 1.0) { G.ui.notify('洞窟の中では大きな恐竜を出せません'); return; }
      const d = x.cr; held.x = null; G.net.ev({ t: 'cryoOut', d, x: a.x, z: a.z, from: G.code }, (e) => this.hostCryoOut(e)); G.fx.burst({ x: a.x, y: a.y + 1, z: a.z }, [0.6, 0.95, 1], 24, 3); G.audio && G.audio.play('tame'); G.ui.notify(`❄️ ${d.name || SPECIES[d.sp].n} を出した`); return;
    }
    const t = this.pickTarget(this.aimRay(), 12, true), c = t && t.k === 'cr' ? t.o : null;
    if (!c || !c.tamed || c.dead) { G.ui.notify('自分の恐竜をねらってください（12m以内）'); return; }
    if (c.owner !== G.code && !c.shared) { G.ui.notify('他の人の恐竜は入れられません'); return; }
    if (c.rider) { G.ui.notify('誰かが乗っている恐竜は入れられません'); return; }
    held.x = { pend: c.id, n: 'クライオポッド（冷凍中…）' }; G.net.ev({ t: 'cryoIn', id: c.id, from: G.code }, (e) => this.hostCryoIn(e)); G.fx.burst({ x: c.x, y: c.y + 1, z: c.z }, [0.6, 0.95, 1], 24, 3); G.audio && G.audio.play('equip');
  }
  hostCryoIn(e) { const C = G.cr, c = C.get(e.id); if (!c || !c.tamed || c.dead || c.rider || (c.owner !== e.from && !c.shared)) { this.sendTo(e.from, { t: 'cryoData', id: e.id, d: null }); return; }
    const d = C.tameData(c); d.rider = null; C.list.delete(c.id); this.netTameRemove(c.id); this.netFx('bola', { x: c.x, y: c.y, z: c.z }); this.sendTo(e.from, { t: 'cryoData', id: e.id, d }); }
  hostCryoOut(e) { const d = e.d; if (!d || !SPECIES[d.sp]) return; const id = 't' + uid(8), S = SPECIES[d.sp]; const y = S.swim ? Math.min(SEA - 1.5, this.world.terrainH(e.x, e.z) + 2) : this.world.groundH(e.x, e.z);
    const c = G.cr.loadTame(id, { ...d, x: e.x, y, z: e.z, rider: null, cmd: 'stay', home: { x: e.x, z: e.z } }); if (c) { c.cmd = 'stay'; this.netTame(c, G.cr.tameData(c)); } }
  gpsText() { const p = G.player; const lat = (50 + p.pos.z / (HALF * 2) * 100).toFixed(1), lon = (50 + p.pos.x / (HALF * 2) * 100).toFixed(1); const deg = ((-p.yaw * 180 / Math.PI) % 360 + 540) % 360; const dir = ['北', '北東', '東', '南東', '南', '南西', '西', '北西'][Math.round(deg / 45) % 8]; return `🛰️ 緯度 ${lat}　経度 ${lon}　向き ${dir}`; }
  netCreatureInfo(c) { if (!G.net.room || !G.net.isHost || c.tamed) return; G.net.db.set(G.net.rp('ci/' + c.id), { sp: c.sp, lv: c.lv, sx: c.sex, col: c.col, al: c.alpha ? 1 : 0, el: c.elite ? 1 : 0, ar: c.area, w: c.w }); } // v9：野生ポイントも送る（ホストが替わっても同じ能力値のまま）
  netCreatureGone(id) { if (G.net.room && G.net.isHost) G.net.db.remove(G.net.rp('ci/' + id)); }
  netTame(c, d) { if (!G.isHost) return; G.net.db.set(G.net.wp('tames/' + c.id), d); }
  netTameRemove(id) { if (!G.isHost) return; G.net.db.remove(G.net.wp('tames/' + id)); }
  netStruct(id, d) { G.build.set(id, { ...d }); G.net.db.set(G.net.wp('st/' + id), d); }
  netStructUpdate(id, patch) { const s = G.build.st.get(id); if (s) { Object.assign(s, patch); if (patch.inv) s.inv = Inv.norm(patch.inv); G.build.set(id, s); } G.net.db.update(G.net.wp('st/' + id), patch); }
  netStructRemove(id) { G.build.del(id); G.net.db.remove(G.net.wp('st/' + id)); }
  netDrop(id, d) { G.build.drops.set(id, { ...d, items: Inv.norm(d.items) }); G.net.db.set(G.net.wp('drops/' + id), d); }
  netDropRemove(id) { G.build.drops.delete(id); G.net.db.remove(G.net.wp('drops/' + id)); }
  netDropUpdate(id, items) { const d = G.build.drops.get(id); if (!d) return; if (d.kind === 'nest' && d.sp) G.net.ev({ t: 'eggTheft', sp: d.sp, x: d.x, z: d.z, from: G.code }, (e) => G.cr.eggTheft(e, G.code)); /* 巣の卵を取った */ if (!items.length) return this.netDropRemove(id); d.items = items; G.net.db.update(G.net.wp('drops/' + id), { items: Inv.serialize(items) }); }
  netEgg(e, removed) { if (!G.isHost) return; if (removed) G.net.db.remove(G.net.wp('eggs/' + e.id)); else G.net.db.set(G.net.wp('eggs/' + e.id), { sp: e.sp, w: e.w, col: e.col, lv: e.lv, mut: e.mut || 0, owner: e.owner, x: e.x, y: e.y, z: e.z, inc: +e.inc.toFixed(3), hp: +e.hp.toFixed(3), size: e.size, temp: Math.round(e.temp || 0) }); }
  placeEgg(d) { G.net.ev({ t: 'egg', e: d }, (e) => this.hostPlaceEgg(e.e)); }
  hostPlaceEgg(d) { const id = 'e' + uid(8); const e = { ...d, id, inc: d.inc || 0, hp: d.hp ?? 1 }; G.cr.eggs.set(id, e); this.netEgg(e); }
  hostTakeEgg(id, from) { const e = G.cr.eggs.get(id); if (!e) return; G.cr.eggs.delete(id); this.netEgg(e, true); const data = { sp: e.sp, w: e.w, col: e.col, lv: e.lv, mut: e.mut, owner: e.owner, inc: e.inc, hp: e.hp, size: e.size }; this.giveTo(from, [{ id: 'fegg', q: 1, x: data }], `${SPECIES[e.sp].n}の受精卵を拾った`); }
  netFx(k, p, d, noLocal = false) { if (G.net.room) { const key = G.net.db.push(G.net.rp('fx'), { k, p: { x: +p.x.toFixed(1), y: +p.y.toFixed(1), z: +p.z.toFixed(1) }, d: d || null, by: G.code }); setTimeout(() => G.net.db.remove(G.net.rp('fx/' + key)), 3000); } if (!noLocal) G.fx.remoteFx(k, p, d); }
  // v11：爆発（ロケット弾・C4）。撃った人が計算する：野生の生き物と建物にダメージ（味方の恐竜とほかのプレイヤーには当たらない。自分は巻き込まれる）
  explode(x, y, z, r, dmg) {
    this.netFx('boom', { x, y, z }, [r]);
    for (const c of G.cr.list.values()) { if (c.dead || c.tamed) continue; const s = SPECIES[c.sp], sc = G.cr.scaleOf(c), rad = Math.max(s.r, s.h * 0.4) * sc; const d = Math.hypot(c.x - x, c.y + s.h * sc * 0.5 - y, c.z - z) - rad; if (d > r) continue; const k = clamp(1 - Math.max(0, d) / r, 0.25, 1); G.cr.hit(c.id, { dmg: dmg * k, from: G.code, fx: x, fz: z }); G.fx.dmgText({ x: c.x, y: c.y + s.h * sc, z: c.z }, dmg * k, '#ff9a3a'); }
    for (const [id, s] of [...G.build.near(x, z, r + 2)]) { if (s.t === 'c4') continue; const d = Math.hypot(s.x - x, s.y + 1 - y, s.z - z); if (d > r + 1.5) continue; const k = clamp(1 - d / (r + 1.5), 0.3, 1); G.build.damage(id, dmg * 6 * k, 6); }
    const p = G.player, dp = Math.hypot(p.pos.x - x, p.pos.y + 1 - y, p.pos.z - z); if (dp < r && !p.dead) p.hurt(dmg * 0.45 * (1 - dp / r), 0, '爆発', false, { from: [x, z], sz: 4 });
  }
  addBones(p, d) { (this.bonePiles || (this.bonePiles = [])).push({ x: p.x, y: this.world.groundH(p.x, p.z), z: p.z, s: Math.max(0.5, (d && d[0]) || 1), ry: (d && d[1]) || 0, t0: performance.now() }); if (this.bonePiles.length > 12) this.bonePiles.shift(); }
  netNodeDead(n) { if (G.net.room) G.net.db.set(G.net.rp('nd/' + n.id), n.resp); }
  shareXp() { }
  saveSoon() { this.saveT = Math.min(this.saveT, 1.5); this.saveNow = true; }
  // final：タイトルへ戻る・島を抜ける・アプリを閉じる時。テイムは変わっていなくても全部（位置・持ち物）書き、サーバーへ届くのを少し待つ
  async save(localOnly = false, final = false) {
    if (!G.code || !G.player) return; const t0 = performance.now(); this.saveWpos(); const d = G.player.serialize(); d.svAt = Date.now();
    try { localStorage.setItem('primal_char_' + G.code, JSON.stringify(d)); } catch { } G.perf && G.perf.tag('セーブ（端末）', performance.now() - t0);
    if (localOnly) return; this.netSig = this.invSig(); const ps = [];
    ps.push(G.net.saveChar(G.code, d).catch(e => console.warn('save failed', e)));
    if (G.isHost && G.worldId) { try { ps.push(G.net.db.set(G.net.wp('meta'), { tod: +G.tod.toFixed(4), day: G.day, upd: this.now(), w: G.weather.type })); for (const c of G.cr.list.values()) if (c.tamed && !c.dead && (final || c.saveDue != null)) { c.saveDue = null; ps.push(G.net.db.set(G.net.wp('tames/' + c.id), G.cr.tameData(c))); } } catch { } }
    const all = Promise.all(ps.map(p => Promise.resolve(p).catch(() => { }))); if (final) await Promise.race([all, new Promise(r => setTimeout(r, 4000))]); else await all;
  }
  // 持ち物・装備・ホットバーの「しるし」（変わったら早めにサーバーへ保存する）
  invSig() { const p = G.player; if (!p) return ''; let n = 0, q = 0; for (const s of p.inv) { n++; q += (s.q || 1) * 7 + (s.id ? s.id.length : 0) + Math.round((s.dur ?? 0) / 10); } let e = ''; for (const k in p.eq) e += p.eq[k] ? p.eq[k].id : '-'; return n + ':' + q + ':' + e + ':' + p.hot.join(',') + ':' + p.lvl; }
  // ---------- テレポート ----------
  teleport(x, y, z, msg) { const p = G.player; if (p.mount) p.dismount(true); p.pos = { x, y: y + 0.5, z }; p.vel = { x: 0, y: 0, z: 0 }; p.zone = this.world.zoneAt(x, z); this.fadeT = 1; if (msg) G.ui.notify(msg, 'lv'); }
  hitStop(s) { this.hitStopU = Math.max(this.hitStopU || 0, performance.now() + s * 1000); }
  // ---------- ループ ----------
  loop(t) {
    if (this.ctxLost) return; requestAnimationFrame((tt) => this.loop(tt)); this.lastLoop = performance.now();
    let dt = (t - this.last) / 1000; this.last = t; if (!(dt > 0)) dt = 0.016;
    if (dt > 1.2 && !document.hidden && G.started) this.saveSoon(); // 長く固まった直後は早めに保存しておく
    if (dt < 1.2 && this.adaptive) this.adapt(Math.min(dt, 0.15));
    dt = Math.min(dt, 0.05); if (this.hitStopU && performance.now() < this.hitStopU) dt *= 0.12; // v12.1：当たった瞬間のわずかなヒットストップ
    G.dt = dt; G.t += dt;
    const pf0 = performance.now(), gap = pf0 - (this._pfEnd || pf0); let pf1 = pf0;
    try { this.update(dt); pf1 = performance.now(); this.render(dt); } catch (e) { console.error(e); this.lastErr = String(e && e.message || e).slice(0, 120); if (!this.errShown) { this.errShown = true; G.ui.notify('エラー: ' + e.message); } }
    const pf2 = performance.now(); this._pfEnd = pf2; if (G.perf && G.started && !document.hidden) G.perf.frame(pf2 - pf0, pf1 - pf0, pf2 - pf1, gap > 0 && gap < 30000 ? gap : 0);
  }
  bgTick() {
    if (!G.isHost || !G.net.room) return; const now = performance.now(); if (now - (this.lastLoop || 0) < 400 || now - this.last < 200) return; // 描画ループが止まっている/極端に遅いときだけ
    const dt = Math.min((now - this.last) / 1000, 0.5); this.last = now; const n = Math.ceil(dt / 0.05);
    try { for (let k = 0; k < n; k++) { G.dt = dt / n; G.t += dt / n; this.update(dt / n); } } catch (e) { console.warn(e); }
  }
  resolutionMode() {
    this.adaptive = G.settings.dynamic !== false && !/debug/.test(location.search);
    this.R.pixelRatio = this.graphics.pixelRatio;
    this.shCfg[0] = this.R.shSize;
    this.grassR = this.graphics.grass;
    this.ft = null; this.adT = 0;
    this.R.resize();
  }
  // 最初の読み込みを除き、混雑が続いたときだけ下げる。回復時には影と草も復帰。
  adapt(dt) {
    if (document.hidden || G.t < 3) return;
    this.ft = this.ft == null ? dt : this.ft * 0.94 + dt * 0.06;
    this.adT += dt;
    if (this.adT < 2) return;
    this.adT = 0;
    const R = this.R, g = this.graphics;
    const max = Math.min(g.pixelRatio, R.ratioLimit), min = Math.min(g.minRatio, max);
    const current = Math.min(R.pixelRatio, max);
    if (this.ft > (g.mobile ? 0.035 : 0.027)) {
      if (current > min + 0.01) R.pixelRatio = Math.max(min, current - 0.1);
      else if (this.grassR > 14) this.grassR = Math.round(this.grassR * 0.75);
      else if (this.ft > 0.044 && g.q < 2) this.shCfg[0] = 0;
    } else if (this.ft < (g.mobile ? 0.024 : 0.019)) {
      if (R.shSize && !this.shCfg[0]) this.shCfg[0] = R.shSize;
      else if (current < max) R.pixelRatio = Math.min(max, current + 0.08);
      else this.grassR = Math.min(this.grassR + 5, g.grass);
    }
  }
  update(dt) {
    const inp = G.input.poll(); const p = G.player;
    G.ui.handleKeys(inp.ui);
    if (inp.ui.cam) { this.fp = !this.fp; G.settings.fpv = this.fp; try { localStorage.setItem('primal_settings', JSON.stringify(G.settings)); } catch { } G.ui.notify(this.fp ? '👁️ 一人称視点' : '🎥 三人称視点'); }
    if (inp.ui.drop) { const h = p.held(); if (h) p.drop(h.u, item(h.id).st > 1 ? 1 : null); }
    // 時間
    if (G.isHost) { G.tod += dt / G.DAY_LEN; if (G.tod >= 1) { G.tod -= 1; G.day++; } } else G.tod = (G.tod + dt / G.DAY_LEN) % 1;
    if (this.warp) this.warpTick(dt, p); else p.update(dt, inp); this.tpTick(dt); this.threatTick(dt); // v11：ワープ中は操作できない
    // 生物
    if (G.isHost) { G.cr.updateHost(dt); G.cr.flushTames(dt); G.build.tickStations(dt); this.hostTick(dt); }
    else G.cr.interpolate(dt);
    this.world.nodeT = (this.world.nodeT || 0) + dt; if (this.world.nodeT > 3) { this.world.nodeT = 0; this.world.updateNodes(this.now()); G.pins.tick(); }
    // 他プレイヤー補間
    const rt = performance.now() - 140;
    for (const r of G.remote.values()) {
      if (r.tx == null) continue; const B = r.buf || []; let tx = r.tx, ty = r.ty, tz = r.tz, tr = r.tr || 0;
      if (B.length >= 2) {
        let i = B.length - 1; while (i > 0 && B[i - 1].t > rt) i--;
        const a = B[Math.max(0, i - 1)], b = B[i];
        if (rt <= b.t && b.t > a.t) { const f = clamp((rt - a.t) / (b.t - a.t), 0, 1); tx = lerp(a.x, b.x, f); ty = lerp(a.y, b.y, f); tz = lerp(a.z, b.z, f); tr = a.r + angDiff(a.r, b.r) * f; }
        else { const L = B[B.length - 1], P = B[B.length - 2], ex = clamp((rt - L.t) / Math.max(1, L.t - P.t), 0, 2.5); tx = L.x + (L.x - P.x) * ex; ty = L.y + (L.y - P.y) * ex; tz = L.z + (L.z - P.z) * ex; tr = L.r; }
      }
      const px = r.x, pz = r.z, k = Math.min(1, dt * 18); r.x += (tx - r.x) * k; r.y += (ty - r.y) * k; r.z += (tz - r.z) * k; r.ry += angDiff(r.ry, tr) * Math.min(1, dt * 12);
      const sp = Math.hypot(r.x - px, r.z - pz) / Math.max(dt, 1e-3); r.spd = (r.spd || 0) + (Math.min(sp, 14) - (r.spd || 0)) * Math.min(1, dt * 6);
      r.ph += dt * r.spd * 1.6;
    }
    if (G.isHost) G.weather.hostTick(dt);
    G.weather.update(dt); G.life.update(dt);
    G.decor.update(p.pos.x, p.pos.z, p.zone ? 0 : this.grassR);
    this.rippleTick(dt);
    { // v12.7：草を押し倒すもの（自分・仲間・近くの恐竜）を近い順に8つまで
      const L = this.pushL || (this.pushL = []); L.length = 0; const R = this.R, lim = (this.grassR || 0) + 6;
      if (lim > 6) { const add = (x, z, y, r, k) => { const d = Math.hypot(x - p.pos.x, z - p.pos.z); if (d < lim && y - G.world.groundH(x, z) < Math.max(0.8, r)) L.push([d, x, z, r, k]); };
        if (!p.dead) add(p.pos.x, p.pos.z, p.pos.y, 0.55, 1); for (const r of G.remote.values()) if (!r.dead) add(r.x, r.z, r.y, 0.55, 1);
        for (const c of G.cr.list.values()) { if (c.flying || c.swimming) continue; const s = SPECIES[c.sp]; if (!s) continue; const sc = G.cr.scaleOf(c); add(c.x, c.z, c.y, Math.max(0.4, s.r * sc * 0.85), c.dead ? 0.8 : 1); }
        L.sort((a, b) => a[0] - b[0]); }
      const n = Math.min(8, L.length), A = R.push || (R.push = new Float32Array(32)); for (let i = 0; i < n; i++) A.set([L[i][1], L[i][2], L[i][3], L[i][4]], i * 4); R.nPush = n;
    }
    this.world.shakeTick(); this.world.updateNear(p.pos.x, p.pos.z); // v12.5.1：洞窟の中の資源も近くは高精細で（v12.7：揺れている木も）
    // アルファ接近の警告
    this.alphaChk = (this.alphaChk || 0) - dt; if (this.alphaChk <= 0 && !p.dead) { this.alphaChk = 1; this.alphaWarn = this.alphaWarn || {};
      for (const c of G.cr.list.values()) if (c.elite && !c.dead && !c.tamed && Math.hypot(c.x - p.pos.x, c.z - p.pos.z) < 90 && G.t - (this.alphaWarn[c.id] || -999) > 180) { this.alphaWarn[c.id] = G.t; G.ui.notify(`✨ エリート・${SPECIES[c.sp].n}（Lv${c.lv}）がいる！ 金色のオーラ＝とても強い`, 'lv'); } /* v11 */
      for (const c of G.cr.list.values()) if (c.alpha && !c.dead && !c.tamed && Math.hypot(c.x - p.pos.x, c.z - p.pos.z) < 75 && G.t - (this.alphaWarn[c.id] || -999) > 180) { this.alphaWarn[c.id] = G.t; G.ui.notify(`⚠️ アルファ・${SPECIES[c.sp].n}（Lv${c.lv}）が近くにいる！ 赤いオーラに注意`, 'death'); G.audio && G.audio.play3d && G.audio.play3d('roar', c.x, c.y, c.z, 1, 0.6); } }
    G.fx.update(dt);
    this.updateEffects(dt);
    this.shake = Math.max(0, this.shake - dt * 1.5);
    this.netTick(dt); this.electionTick(dt);
    // 応答のない他プレイヤー（通信が切れた人）を片付ける
    this.ghostT = (this.ghostT || 0) - dt; if (this.ghostT <= 0) { this.ghostT = 2; const now = performance.now(); for (const [k, r] of G.remote) if (r.t && now - r.t > 15000) { G.remote.delete(k); if (this.members) this.members.delete(k); for (const c of G.cr.list.values()) if (c.rider === k) { c.rider = null; c.remoteRide = false; } } }
    this.reviveTick(dt, p); this.remoteCmdTick(dt); this.netCutTick(dt, p);
    if (p.scope && !p.mount && !this.fpSave) { this.fpSave = { fp: this.fp }; this.fp = true; } else if ((!p.scope || p.mount) && this.fpSave) { this.fp = this.fpSave.fp; this.fpSave = null; } // v11：のぞいている間は一人称
    // ターゲット
    this.target = p.dead || p.ko || p.mount || p.downed || this.revTgt ? null : this.pickTarget(this.aimRay(), 3.2, false);
    // 保存
    if (this.pDirty > 0 && performance.now() >= this.pDirty) this.refreshPlayerModel(true);
    // v7.1：こまめに保存（端末への保存は軽いので4秒ごと、サーバーへは12秒ごと）。固まって再読み込みしても巻き戻りは数秒だけ
    { const now = performance.now(); if (!this.svClock) this.svClock = now; this.saveT -= Math.min(1, (now - this.svClock) / 1000); this.svClock = now; } // 実時間で数える（重くてフレームが遅い時も間隔が延びない）
    if ((this.sigT = (this.sigT || 0) - dt) <= 0) { this.sigT = 1; if (this.netSig != null && this.invSig() !== this.netSig) this.saveSoon(); } // v12.9：持ち物が変わったら1.5秒以内にサーバーへ
    if (this.saveT <= 0) { this.saveT = 4; this.netSaveT = (this.netSaveT ?? 0) - 4; const net = this.netSaveT <= 0 || this.saveNow; if (net) { this.netSaveT = 8; this.saveNow = false; } this.save(!net); }
    if (this.fadeT > 0) this.fadeT -= dt * 1.5;
    this.caveWalkTick(); this.caveTick(dt);
    if (!G.player.zone) { const pp = G.player.pos; for (const e of this.world.caveEntrances) if (Math.abs(pp.x - e.x) < 70 && Math.abs(pp.z - e.z) < 70) { this.world.prebuildCave(this.world.caves[e.id], 5); break; } } // v12.5.1：入口の近くで、中を少しずつ先に作る
    G.ui.update(dt);
  }
  // v12.5：洞窟の中の仕掛け（各自の画面で）：落ちてくるつらら・近道の岩棚の案内・入った部屋の雰囲気の案内
  caveTick(dt) {
    const p = G.player, zone = p.zone; if (!zone || zone.kind !== 'cave' || !zone.icicles) return; const W = this.world;
    { if (!zone.seen) zone.seen = new Uint8Array(zone.W * zone.Hh); const gx = Math.floor((p.pos.x - zone.ox) / zone.C), gz = Math.floor((p.pos.z - zone.oz) / zone.C); for (let dz = -4; dz <= 4; dz++) for (let dx = -4; dx <= 4; dx++) { const x = gx + dx, z = gz + dz; if (x >= 0 && z >= 0 && x < zone.W && z < zone.Hh && dx * dx + dz * dz <= 18) zone.seen[z * zone.W + x] = 1; } } // 地図：歩いて見た所
    for (const ic of zone.icicles) {
      if (ic.st === 0) { if (!p.dead && Math.abs(p.pos.x - ic.x) < 2.6 && Math.abs(p.pos.z - ic.z) < 2.6 && p.pos.y < ic.y - 2) { ic.st = 1; ic.t = 0; G.audio && G.audio.play3d && G.audio.play3d('icecrack', ic.x, ic.y - 1, ic.z, 1, 1); for (let k = 0; k < 6; k++) G.fx.p(ic.x + rnd(-0.3, 0.3), ic.y - 0.3, ic.z + rnd(-0.3, 0.3), rnd(-0.3, 0.3), rnd(-1, 0), rnd(-0.3, 0.3), 1.2, [0.85, 0.92, 1], 0.7, 0.06, false, 9); } }
      else if (ic.st === 1) { ic.t += dt; if (ic.t > 0.75) { ic.st = 2; ic.t = 0; ic.fy = ic.y; ic.vy = 0; } }
      else if (ic.st === 2) { ic.vy -= 22 * dt; ic.fy += ic.vy * dt; const gy = W.groundH(ic.x, ic.z) + 2.2; if (ic.fy <= gy) { ic.st = 3; ic.t = 0; G.audio && G.audio.play3d && G.audio.play3d('iceshatter', ic.x, gy - 2, ic.z, 1, 1); G.fx.burst({ x: ic.x, y: gy - 1.9, z: ic.z }, [0.85, 0.93, 1], 16, 3.5);
          if (!p.dead && Math.hypot(p.pos.x - ic.x, p.pos.z - ic.z) < 1.7 && Math.abs(p.pos.y - (gy - 2.2)) < 2.5) { p.hurt(28, 0, 'つらら'); this.shake = Math.max(this.shake, 0.5); G.ui.notify('🧊 つららが落ちてきた！'); } } }
      else if (ic.st === 3) { ic.t += dt; if (ic.t > 90) { ic.st = 0; } }
    }
    // 近道の岩棚：はじめて立った時に案内
    if (zone.ledge && !p.mount && !(this.ledgeTip && this.ledgeTip[zone.id]) && Math.hypot(p.pos.x - zone.ledge.x, p.pos.z - zone.ledge.z) < 8 && Math.abs(p.pos.y - zone.ledge.y) < 1.5) { (this.ledgeTip = this.ledgeTip || {})[zone.id] = 1; G.ui.notify('↓ 近道：ここから飛び降りると入口近くの広間へ戻れる（下からは登れない）', 'lv'); }
    const f = W.caveFlags(p.pos.x, p.pos.z, zone), tipK = f & CF.GAS ? 'gas' : f & CF.COLD ? 'cold' : null;
    if (f & CF.COLD) { this.blizT = (this.blizT || 0) + dt; const wd = Math.sin(this.blizT * 0.4) > 0 ? 1 : -1; for (let k = 0; k < 3; k++) G.fx.p(p.pos.x + rnd(-9, 9), p.pos.y + rnd(0.2, 5), p.pos.z + rnd(-9, 9), wd * rnd(4, 8), rnd(-0.6, 0.3), rnd(-1.5, 1.5), rnd(1, 2), [0.92, 0.95, 1], 0.7, rnd(0.03, 0.07), false, 0.2); } // 吹雪の広間：横殴りの雪
    if (f & CF.GAS && Math.random() < dt * 3) G.fx.p(p.pos.x + rnd(-5, 5), W.groundH(p.pos.x, p.pos.z) + 0.3, p.pos.z + rnd(-5, 5), 0, rnd(0.3, 0.8), 0, rnd(2, 3.5), [0.45, 0.7, 0.2], 0.5, rnd(0.3, 0.6), true, -0.05); // 沼から湧く泡とガス
    if (tipK && !(this.caveTips && this.caveTips[tipK])) { (this.caveTips = this.caveTips || {})[tipK] = 1; G.ui.notify(tipK === 'gas' ? '☠️ 毒ガスがたまっている！ ガスマスク（スキューバマスク・ハザードスーツのマスク）があれば平気' : '🥶 吹雪の広間：とても寒い。毛皮の防具で寒さに備えよう'); }
  }
  // v11：近く（2m）でダウンしている仲間がいれば、✋（E）長押しで蘇生（0.3秒ごとに合図を送る。相手側で進みを数える）
  // v11.9：ネットに絡まった生き物のそばで ✋／E を長押し（1.5秒）＝ネットを切って解放する
  netCutTick(dt, p) {
    const t = this.target, c = t && t.k === 'cr' ? t.o : null; this.netCutTgt = null; this.netCutP = null;
    if ((!c || !(c.netU > G.t)) && !p.dead && !p.downed && !p.mount && !(p.netU > G.t)) { let best = null, bd = 2.6; for (const r of G.remote.values()) { if (!(r.a & 512) || r.dead) continue; const d = Math.hypot(r.x - p.pos.x, r.z - p.pos.z); if (d < bd && Math.abs(r.y - p.pos.y) < 2) { bd = d; best = r; } } // ネットに捕まった仲間を助ける
      if (best) { this.netCutP = best; if (G.input.I.useHeld && !G.ui.open) { this.netCut = (this.netCut || 0) + dt; if (this.netCut >= 1.5) { this.netCut = 0; this.sendTo(best.code, { t: 'netcut', by: G.code }); G.audio && G.audio.play('netbreak'); G.ui.notify(`🕸️ ${this.nameOf(best.code)} のネットを切った`); } } else this.netCut = 0; return; } }
    if (!c || !(c.netU > G.t) || c.ko || c.dead || p.dead || p.downed || p.mount) { this.netCut = 0; return; }
    const s = SPECIES[c.sp], d = Math.hypot(c.x - p.pos.x, c.z - p.pos.z); if (d > s.r * G.cr.scaleOf(c) + 4) { this.netCut = 0; return; } this.netCutTgt = c;
    if (G.input.I.useHeld && !G.ui.open) { this.netCut = (this.netCut || 0) + dt; if (this.netCut >= 1.5) { this.netCut = 0; G.net.ev({ t: 'netCut', id: c.id, from: G.code }, (e) => this.hostNetCut(e)); G.audio && G.audio.play('netbreak'); } } else this.netCut = 0;
  }
  hostNetCut(e) { const c = G.cr.get(e.id); if (!c || !(c.netU > G.t)) return; c.netU = 0; c.netImmU = G.t + 30; c.bolaT = 0; this.netFx('netbreak', { x: +c.x.toFixed(1), y: +(c.y + 0.5).toFixed(1), z: +c.z.toFixed(1) }); if (e.from) this.sendTo(e.from, { t: 'note', m: `🕸️ ${SPECIES[c.sp].n} のネットを切って解放した` }); }
  reviveTick(dt, p) {
    this.revTgt = null; if (p.dead || p.downed || p.mount || p.ko) return;
    let best = null, bd = 2.3; for (const r of G.remote.values()) { if (!r.downed || r.dead) continue; const d = Math.hypot(r.x - p.pos.x, r.z - p.pos.z); if (d < bd && Math.abs(r.y - p.pos.y) < 2) { bd = d; best = r; } }
    if (!best) { this.revHold = 0; return; } this.revTgt = best;
    const I = G.input.I; if (I.useHeld && !G.ui.open) { this.revHold = (this.revHold || 0) + dt; this.revPing = (this.revPing || 0) - dt; if (this.revPing <= 0) { this.revPing = 0.25; const med = p.inv.some(q => q.id === 'medbrew'); this.sendTo(best.code, { t: 'revping', from: G.code, med }); } p.crouch = true; }
    else this.revHold = 0;
  }
  hostTick(dt) {
    // 補給物資
    this.supplyT -= dt; if (this.supplyT <= 0) { this.supplyT = rnd(360, 600); this.spawnSupply(); }
    this.crateT -= dt; if (this.crateT <= 0) { this.crateT = 300; this.caveCrates(); }
    // ボス戦の監視
    if (this.boss) this.bossTick(dt);
  }
  spawnSupply(x, z, col) {
    if (x == null) { const p = G.cr.randomLand(); if (!p) return; x = p.x; z = p.z; const tiers = TIER_OF[biomeKey(p.b)] || [0xffffff]; col = pick(tiers); }
    const items = []; const tab = LOOT[col]; for (let k = 0; k < 4; k++) { const [id, q] = pick(tab); const it = item(id); items.push(Inv.newStack(id, it.st > 1 ? Math.max(1, Math.round(q * rnd(0.5, 1.2))) : 1)); }
    const id = 'd' + uid(9); const y = this.world.groundH(x, z); this.netDrop(id, { x, y, z, kind: 'supply', col, items: Inv.serialize(items), exp: this.now() + 900000, ry: Math.random() * 6 });
  }
  caveCrates() {
    { const r = this.world.abyssRuin; if (r) { let has = false; for (const d of G.build.drops.values()) if (d.kind === 'supply' && Math.hypot(d.x - r.x, d.z - r.z) < 14) has = true; if (!has) this.spawnSupply(r.x + 4, r.z + 3, 0xb060ff); } } // 深淵の遺跡の奥のお宝
    // v12.5：洞窟だけの補給物資（祭壇の赤・黄色の箱は上質な設計図と装備。分かれ道の小部屋・岩棚・湖の小島にも）
    for (const cv of this.world.caves) for (const o of cv.crateSpots || []) {
      let has = false; for (const d of G.build.drops.values()) if (d.kind === 'supply' && Math.hypot(d.x - o.x, d.z - o.z) < 4) has = true; if (has) continue;
      this.spawnCaveCrate(cv, o);
    }
  }
  spawnCaveCrate(cv, o) {
    const d = cv.ent.diff, items = [], tab = LOOT[o.col] || LOOT[0xffe040], n = o.why === 'altar' ? 5 : 3;
    for (let k = 0; k < n; k++) { const [id, q] = pick(tab); const it = item(id); items.push(Inv.newStack(id, it.st > 1 ? Math.max(1, Math.round(q * rnd(0.7, 1.3))) : 1, it.dur && it.st === 1 && it.cat !== 'water' ? { d: +rnd(0.85, 1).toFixed(2) } : undefined)); }
    // 上質な設計図（洞窟の難しさ・箱の色ほど上のランク）
    const nb = o.why === 'altar' ? (o.col === 0xff4040 || o.col === 0xb060ff ? 2 : 1) : Math.random() < 0.5 ? 1 : 0, lo = 10 + d * 8, hi = Math.min(90, 30 + d * 14 + (o.col === 0xff4040 ? 12 : 0));
    const C = ENGRAMS.filter(r => r.lv >= lo && r.lv <= hi && ITEMS[r.out] && ['tool', 'ranged', 'armor', 'saddle', 'gadget'].includes(ITEMS[r.out].cat));
    for (let k = 0; k < nb && C.length; k++) { const r = pick(C); items.push(Inv.newStack('bp_any', 1, { x: { bp: [r.out], n: `設計図：${item(r.out).n}` } })); }
    if (o.why === 'altar' && Math.random() < 0.5) items.push(Inv.newStack(pick(['climbpick', 'gasmask_head', 'scuba_head']), 1));
    if (o.why === 'altar') items.push(Inv.newStack('crystal', rndi(8, 20)), Inv.newStack('ingot', rndi(10, 25)));
    const id = 'd' + uid(9), y = this.world.groundH(o.x, o.z); this.netDrop(id, { x: o.x, y, z: o.z, kind: 'supply', col: o.col, items: Inv.serialize(items), exp: this.now() + 1800000, ry: Math.random() * 6 });
  }
  netTick(dt) {
    const net = G.net; if (!net.room) return; const p = G.player;
    this.netT -= dt;
    if (this.netT <= 0) {
      this.netT = 0.1; const h = p.heldItem();
      const a = (p.moving > 0.5 ? (p.sprint ? 2 : 1) : 0) | (p.crouch ? 4 : 0) | (p.swim || p.under ? 8 : 0) | (p.atkT > 0 ? 16 : 0) | (p.dead ? 32 : 0) | (p.ko || p.downed ? 64 : 0) | (p.downed ? 128 : 0) | ((p.whT || 0) > G.t ? 256 : 0) | (p.netU > G.t ? 512 : 0) | (p.carriedBy || p.climbing ? 1024 : 0); // v12.2（v12.5：崖をよじ登る時も同じ姿勢）：飛行恐竜につかまれて吊られている
      const st = { x: +p.pos.x.toFixed(2), y: +p.pos.y.toFixed(2), z: +p.pos.z.toFixed(2), r: +p.yaw.toFixed(2), c: +(G.input.I.camYaw || 0).toFixed(2), a, h: h ? h.id : '', ar: this.areaOf(p.pos.x, p.pos.z) }; // c：見ている方向（ホストが背後に湧かせないため）
      if (p.downed) st.dn = [Math.ceil(p.downed.t), Math.round(p.downed.prog * 100)]; /* v11：ダウン中の残り秒数と蘇生の進み */
      if (p.mount) { const c = G.cr.get(p.mount); if (c) st.m = [c.id, +c.x.toFixed(2), +c.y.toFixed(2), +c.z.toFixed(2), +c.ry.toFixed(2), +(c.spdNow || 0).toFixed(1), c.flying ? 1 : 0]; }
      const js = JSON.stringify(st); if (js !== this.lastSent || (this.sentT || 0) > 1) { st.t = Math.round(performance.now()); net.db.set(net.rp('p/' + G.code), st); this.lastSent = js; this.sentT = 0; } else this.sentT = (this.sentT || 0) + 0.1;
      const info = { n: p.name, l: p.lvl, e: p.equipColors(), a: p.look || null }; const ij = JSON.stringify(info); if (ij !== this.lastInfo) { net.db.set(net.rp('pi/' + G.code), info); this.lastInfo = ij; }
    }
    // ホストの生存確認（2秒ごと）。止まったら仲間が自動で引き継ぐ
    if (net.isHost) { this.hbT = (this.hbT || 0) - dt; if (this.hbT <= 0 || this.lastW !== G.weather.type) { this.hbT = 2; this.lastW = G.weather.type; net.db.update(net.rp('meta'), { hb: this.now(), tod: +G.tod.toFixed(4), day: G.day, boss: this.boss || null, w: G.weather.type, wd: +G.weather.windDir.toFixed(2) }); } }
    if (net.isHost && G.remote.size) {
      this.snapT -= dt; if (this.snapT <= 0) { this.snapT = 0.2; const pls = this.playerPositions().filter(q => q.code !== G.code); if (pls.length) net.db.set(net.rp('cr'), { s: G.cr.snapshot(pls) }); }
      this.tmT -= dt; if (this.tmT <= 0) { this.tmT = 1; for (const c of G.cr.list.values()) if (c.ko && c.tame) { const st = calcStats(c); net.db.set(net.rp('tm/' + c.id), { tor: Math.round(c.tor), tm: Math.round(st.tor), pr: +c.tame.prog.toFixed(3), ef: +c.tame.eff.toFixed(3), inv: Inv.serialize(c.inv) }); c.tmSent = true; } else if (c.tmSent) { c.tmSent = false; net.db.remove(net.rp('tm/' + c.id)); } }
    }
  }
  // ---------- 環境 ----------
  dayHeat() { const sunY = Math.sin((G.tod - 0.25) * Math.PI * 2); return lerp(-7, 4, clamp(sunY * 1.5 + 0.5, 0, 1)); }
  env() {
    const a = (G.tod - 0.25) * Math.PI * 2, sy = Math.sin(a), sx = Math.cos(a);
    const sun = [sx * 0.85, sy, 0.35]; const l = Math.hypot(...sun); sun[0] /= l; sun[1] /= l; sun[2] /= l;
    const day = clamp(sy * 3 + 0.35, 0, 1), dusk = clamp(1 - Math.abs(sy) * 4, 0, 1) * (sy > -0.25 ? 1 : 0); this.night = 1 - day;
    const W = G.weather, wc = W.cur, cloud = wc.cloud, overcast = clamp((cloud - 0.35) / 0.65, 0, 1), flash = W.flash;
    const mix3 = (a1, b1, t) => [lerp(a1[0], b1[0], t), lerp(a1[1], b1[1], t), lerp(a1[2], b1[2], t)];
    let skyTop = mix3([0.015, 0.025, 0.07], [0.085, 0.32, 0.59], day), skyHor = mix3([0.04, 0.06, 0.12], [0.75, 0.855, 0.91], day);
    skyHor = mix3(skyHor, [1.0, 0.56, 0.3], dusk * 0.7 * (1 - overcast * 0.7)); skyTop = mix3(skyTop, [0.32, 0.3, 0.5], dusk * 0.35);
    const grey = (c, k) => { const m = (c[0] + c[1] + c[2]) / 3; return mix3(c, [m, m, m * 1.04], k); };
    skyTop = grey(skyTop, overcast * 0.85).map(v => v * (1 - overcast * 0.35)); skyHor = grey(skyHor, overcast * 0.8).map(v => v * (1 - overcast * 0.25));
    const moon = [-sun[0], -sun[1], 0.35];
    const sunUp = clamp(sy * 4, 0, 1);
    let sunCol = sy > 0 ? mix3([1.5, 0.75, 0.38], [1.78, 1.58, 1.31], clamp(sy * 2.5, 0, 1)).map(v => v * sunUp) : [0.25, 0.34, 0.52].map(v => v * clamp(-sy * 3, 0, 1));
    sunCol = sunCol.map(v => v * wc.sun);
    const lightDir = sy > 0 ? sun : [moon[0], Math.max(.25,moon[1]), moon[2]];
    let skyA = mix3([0.132, 0.17, 0.258], [0.34, 0.435, 0.57], day), gnd = mix3([0.078, 0.086, 0.102], [0.22, 0.2, 0.16], day);
    skyA = mix3(skyA, [0.6, 0.45, 0.4], dusk * 0.25); skyA = grey(skyA, overcast * 0.6).map(v => v * (1 + overcast * 0.2 * day));
    let fogCol = skyHor, fogNear = this.viewDist * 0.5, fogFar = this.farDist, indoor = 0, expo = lerp(1.68, 1.0, day);
    const p = G.player, zone = p ? this.world.zoneAt(p.pos.x, p.pos.z) : null;
    const camY = this.cam ? this.cam[1] : 10;
    let cloudCol = mix3([0.08, 0.09, 0.14], [0.96, 0.96, 0.98], day); cloudCol = mix3(cloudCol, [1, 0.62, 0.42], dusk * 0.6); cloudCol = cloudCol.map(v => v * (1 - overcast * 0.4));
    let wet = 0, wind = wc.wind, wave = 0.8 + wc.wind * 0.6;
    if (zone && zone.kind === 'cave') { this.world.ensureCave(zone); indoor = 1; sunCol = [0, 0, 0];
      // 入口近くは外の光が回り込み、奥へ進むほど真っ暗に近づく（光と闇のコントラスト）
      const en = zone.entrance, de = en && p ? Math.hypot(p.pos.x - en.x, p.pos.z - en.z) : 99, k = 1 - Math.min(1, Math.max(0, (de - 4) / 34));
      skyA = mix3([0.12, 0.146, 0.163], [0.37, 0.39, 0.42], k * k); gnd = mix3([0.06, 0.05, 0.05], [0.13, 0.12, 0.11], k * k); fogCol = mix3([0.015, 0.015, 0.02], [0.09, 0.1, 0.11], k * k); fogNear = 5; fogFar = 62; expo = 1.15 + (1 - k) * 0.2; if (zone.id === 4) { fogCol = [0.12, 0.03, 0.01]; skyA = [0.25, 0.1, 0.06]; }
      // v12.5：洞窟のテーマごとの空気の色（結晶＝青緑、氷＝青白、溶岩＝赤、沼＝緑）、毒ガス・地底湖の中・吹雪
      const th = zone.theme, tf = th === 'crystal' ? [0.012, 0.03, 0.05] : th === 'ice' ? [0.05, 0.065, 0.085] : th === 'magma' ? [0.11, 0.035, 0.012] : th === 'swamp' ? [0.03, 0.05, 0.02] : null; if (tf) fogCol = mix3(fogCol, tf, 1 - k * 0.6);
      if (th === 'ice') skyA = mix3(skyA, [0.16, 0.19, 0.24], 0.5); if (th === 'crystal') skyA = mix3(skyA, [0.08, 0.13, 0.18], 0.45);
      if (p) { const f = this.world.caveFlags(p.pos.x, p.pos.z, zone), wy = this.world.waterY(this.cam ? this.cam[0] : p.pos.x, this.cam ? this.cam[2] : p.pos.z, zone);
        if (f & CF.GAS && p.pos.y < this.world.groundH(p.pos.x, p.pos.z) + 2.6) { const m = p.gasProt && p.gasProt(); fogCol = mix3(fogCol, [0.08, 0.12, 0.03], 0.85); fogNear = 0.5; fogFar = m ? 22 : 12; }
        if (f & CF.COLD) { fogCol = mix3(fogCol, [0.55, 0.6, 0.68], 0.55); fogNear = 1; fogFar = 32; }
        if (camY < wy - 0.15) { fogCol = th === 'crystal' ? [0.03, 0.16, 0.2] : th === 'swamp' ? [0.08, 0.1, 0.03] : [0.03, 0.08, 0.1]; fogNear = 0.5; fogFar = th === 'crystal' ? 26 : 14; } } }
    else if (zone && zone.kind === 'arena') { skyTop = zone.sky; skyHor = zone.sky.map(v => v * 1.5 + 0.05); fogCol = skyHor; fogNear = 80; fogFar = 300; sunCol = [1.6, 1.4, 1.2]; skyA = [0.45, 0.42, 0.48]; expo = 1; }
    else {
      fogNear *= lerp(1, wc.fog, 0.9); fogFar *= wc.fog; fogCol = grey(fogCol, (1 - wc.fog) * 0.8);
      if (W.type === 'fog') { fogNear = 4; }
      const P = W.localPrecip(); this.rainK = P.kind === 'rain' ? P.i : 0; if (P.kind === 'rain') wet = P.i; else if (wc.pr > 0.3 && P.kind !== 'snow' && P.kind !== 'ash') wet = wc.pr * 0.4;
      const b = p ? this.world.biomeAt(p.pos.x, p.pos.z) : 0;
      if (b === B.VOLCANO) { fogCol = mix3(fogCol, [0.42, 0.3, 0.25], 0.5); fogNear *= 0.6; fogFar *= 0.75; skyHor = mix3(skyHor, [0.5, 0.33, 0.25], 0.4); }
      if (b === B.SWAMP) { fogCol = mix3(fogCol, [0.42, 0.48, 0.38], 0.35); fogNear *= 0.5; fogFar *= 0.8; }
      if (flash > 0) { expo += flash * 2.2; skyTop = skyTop.map(v => v + flash * 0.5); skyHor = skyHor.map(v => v + flash * 0.4); fogCol = fogCol.map(v => v + flash * 0.3); }
      { const an = W.abyssNear || 0; if (an > 0) { const dense = W.abyss === 'fog' ? 1 : 0.55; fogCol = mix3(fogCol, W.abyss === 'acid' ? [0.36, 0.4, 0.3] : [0.42, 0.42, 0.46], an * 0.7); fogNear *= 1 - an * 0.85 * dense; fogFar *= 1 - an * (W.abyss === 'fog' ? 0.86 : 0.6); wave *= 1 + an * 1.6; } } // 深淵の島：荒れた海と濃い霧
      { const rg = W.reg; if (rg && rg.k > 0.01) { const k = rg.k; // v8：バイオームの天気（スコール・沼の濃霧・吹雪・熱波と灰・強風）の見た目
        if (rg.kind === 'swampfog') { fogCol = mix3(fogCol, [0.5, 0.56, 0.48], k * 0.6); fogNear *= 1 - k * 0.9; fogFar *= 1 - k * 0.78; }
        else if (rg.kind === 'blizzard') { fogCol = mix3(fogCol, [0.8, 0.84, 0.9], k * 0.8); skyHor = mix3(skyHor, [0.75, 0.8, 0.86], k * 0.6); fogNear *= 1 - k * 0.93; fogFar *= 1 - k * 0.84; }
        else if (rg.kind === 'heat') { fogCol = mix3(fogCol, [0.58, 0.34, 0.2], k * 0.65); skyHor = mix3(skyHor, [0.66, 0.38, 0.22], k * 0.55); skyTop = mix3(skyTop, [0.38, 0.24, 0.18], k * 0.5); fogFar *= 1 - k * 0.55; }
        else if (rg.kind === 'squall') { fogFar *= 1 - k * 0.45; fogCol = grey(fogCol, k * 0.4); }
        else if (rg.kind === 'gale') { fogFar *= 1 - k * 0.25; } } }
      if (camY < SEA - 0.2) { fogCol = [0.04, 0.18, 0.26]; fogNear = 1; fogFar = 45; }
    }
    if (p && p.nvOn) { expo = expo * 1.5 + (1 - day) * 2.6; skyA = skyA.map(v => v + 0.1 + (1 - day) * 0.12); gnd = gnd.map(v => v + 0.06 + (1 - day) * 0.08); fogFar *= 1.3; } // v11：TEKの暗視
    // ライト
    const lights = []; const cx = p ? p.pos.x : 0, cz = p ? p.pos.z : 0;
    G.build.lights(cx, cz, lights);
    const h = p && p.heldItem(); if (h && h.light && !p.dead) lights.push({ x: p.pos.x, y: p.pos.y + 1.8, z: p.pos.z, r: 18, c: [1.1, 0.62, 0.26].map(v => v * (0.9 + Math.sin(G.t * 11) * 0.06)), d: 0 });
    for (const r of G.remote.values()) if (r.h === 'torch') lights.push({ x: r.x, y: r.y + 1.8, z: r.z, r: 16, c: [1.1, 0.62, 0.26], d: (r.x - cx) ** 2 + (r.z - cz) ** 2 });
    if (zone && zone.kind === 'cave') for (const L of zone.lights) lights.push({ ...L, d: (L.x - cx) ** 2 + (L.z - cz) ** 2 });
    if (zone && zone.kind === 'cave') lights.push({ x: cx, y: p.pos.y + 3, z: cz, r: 12, c: [0.3, 0.29, 0.33], d: 0.1 });
    for (const c of G.cr.list.values()) if ((c.alpha || c.packLead) && !c.dead && (c.x - cx) ** 2 + (c.z - cz) ** 2 < 3600) lights.push({ x: c.x, y: c.y + 2, z: c.z, r: 9 + SPECIES[c.sp].r * 3, c: [1.3, 0.2, 0.05].map(v => v * (0.8 + Math.sin(G.t * 3) * 0.2)), d: (c.x - cx) ** 2 + (c.z - cz) ** 2 });
    for (const o of this.world.obelisks) lights.push({ x: o.x, y: o.y + 4, z: o.z, r: 26, c: hexToRgb(o.col).map(v => v * 0.6), d: (o.x - cx) ** 2 + (o.z - cz) ** 2 });
    if (!zone) { const cr = this.world.crater; if (cr) lights.push({ x: cr.x, y: cr.y + 6, z: cr.z, r: 60, c: [1.4, 0.45, 0.1], d: (cr.x - cx) ** 2 + (cr.z - cz) ** 2 }); for (const s of this.world.springs) lights.push({ x: s.x, y: s.y + 1, z: s.z, r: 6, c: [0.1, 0.2, 0.25], d: (s.x - cx) ** 2 + (s.z - cz) ** 2 + 400 }); }
    lights.sort((a1, b1) => a1.d - b1.d); lights.length = Math.min(lights.length, 8);
    // 低くたまる霧：夜明け前後・雨・湿地で濃くなる
    const dawn = Math.max(0, 1 - Math.abs(G.tod - 0.255) / 0.07), wt = G.weather.type, inSwamp = this.world.biomeAt(G.player.pos.x, G.player.pos.z) === B.SWAMP;
    const mist = G.player.zone ? 0 : Math.min(1.4, dawn * 1.0 + (wt === 'rain' || wt === 'storm' ? 0.45 : wt === 'fog' ? 1.0 : wt === 'cloudy' ? 0.12 : 0) + (inSwamp ? 0.4 : 0) + 0.06);
    return { mist: G.settings.lite ? mist * 0.5 : mist, mat: G.settings.lite ? 0 : 1, sunDir: lightDir, sunVis: sun, sunCol, sunDiscCol: sy > -0.05 ? [1, 0.85, 0.6].map(v => v * (1 - overcast * 0.9)) : [0, 0, 0], sky: skyA, gnd, fogCol, fogNear, fogFar, skyTop, skyHor, night: this.night, moonDir: moon, time: G.t, lights, indoor, cloud: zone ? 0 : cloud, cloudCol, expo, wet, wind, grassR: this.grassR, wave, sunUp: sy > 0 ? sunUp : clamp(-sy * 3, 0, 1) * 0.5, rain: this.rainK || 0 };
  }
  updateEffects(dt) {
    const p = G.player; G.build.fxTick(dt);
    for (const [, s] of G.build.near(p.pos.x, p.pos.z, 40)) { if (!s.on) continue; if (s.t === 'campfire') G.fx.fire(s.x, s.y + 0.2, s.z, 1); else if (s.t === 'torchstand') G.fx.fire(s.x, s.y + 2.35, s.z, Math.random() < 0.5 ? 1 : 0); else if (s.t === 'forge' && Math.random() < 0.3) G.fx.fire(s.x, s.y + 1.0, s.z + 0.6, 1); }
    const h = p.heldItem(); if (h && h.light && !p.dead && this.handPos) G.fx.fire(this.handPos[0], this.handPos[1], this.handPos[2], Math.random() < 0.6 ? 1 : 0);
    if (p.under && Math.random() < dt * 3) G.fx.p(p.pos.x, p.pos.y + 1.6, p.pos.z, 0, 1.2, 0, 1.5, [0.8, 0.9, 1], 0.5, 0.08, true);
    if (p.zone && p.zone.id === 'dragon' && Math.random() < 0.5) G.fx.p(p.pos.x + rnd(-40, 40), p.zone.y, p.pos.z + rnd(-40, 40), 0, rnd(2, 5), 0, 2, [1, 0.4, 0.1], 0.8, 0.2, true);
  }
  // ---------- カメラ・照準 ----------
  updateCamera() {
    const p = G.player, I = G.input.I; let tx = p.pos.x, ty = p.pos.y + (p.crouch ? 1.1 : 1.6), tz = p.pos.z; let dist = this.camDist;
    if (p.mount) { const c = G.cr.get(p.mount); if (c) { const s = SPECIES[c.sp], sc = G.cr.scaleOf(c); dist = 3 + s.h * sc * 1.2 + s.r * sc; ty = p.pos.y + 1.2; } }
    else dist = p.carriedBy ? 3.4 : G.settings.view === 1 ? 2.6 : G.settings.view === 3 ? 4.2 : 6; // v12.2：吊られている時は近めの肩越し
    if (p.ko || p.dead) dist = 5;
    const yaw = I.camYaw, pitch = I.camPitch; const fx = Math.sin(yaw) * Math.cos(pitch), fy = Math.sin(pitch), fz = Math.cos(yaw) * Math.cos(pitch);
    let ex, ey, ez;
    const zone = p.zone;
    if (this.fp && !p.mount) { ex = tx + fx * 0.25; ey = ty + 0.1; ez = tz + fz * 0.25; this.camDist = 0; }
    else {
      const rx = -Math.cos(yaw) * 0.55, rz = Math.sin(yaw) * 0.55; tx += rx; tz += rz;
      let d = dist; for (let s = 0.4; s <= dist; s += 0.3) { const x = tx - fx * s, y = ty - fy * s, z = tz - fz * s; const g = this.world.groundH(x, z) + 0.25; if (y < g || (zone && zone.kind === 'cave' && (y > this.world.caveCeilAt(x, z, zone) - 0.9 || this.world.caveSolid(zone, x + 1.5, z) || this.world.caveSolid(zone, x - 1.5, z) || this.world.caveSolid(zone, x, z + 1.5) || this.world.caveSolid(zone, x, z - 1.5)))) { d = s - 0.3; break; } } // 洞窟：ゴツゴツした壁と低い天井の中にカメラが入らないように
      ex = tx - fx * d; ey = ty - fy * d; ez = tz - fz * d; this.camDist = d; this.camHit = d < dist - 0.05;
      if (p.carriedBy && ey > ty + 0.2) { const ov = ey - (ty + 0.2), hl = Math.hypot(fx, fz) || 1; ey = ty + 0.2; ex -= fx / hl * ov * 0.6; ez -= fz / hl * ov * 0.6; } // v12.2：つかんでいる恐竜の体で前が見えなくならないよう、カメラは頭の高さより上に行かない
    }
    if (this.shake > 0.005) { const k = this.shake * 0.35; ex += Math.sin(G.t * 53) * k; ey += Math.sin(G.t * 61 + 1) * k; ez += Math.cos(G.t * 47) * k; }
    this.cam = [ex, ey, ez]; this.camF = [fx, fy, fz];
    G.audio && G.audio.listen && G.audio.listen(this.cam, this.camF);
    const fov = (G.settings.fov + (p.sprint ? 6 : 0)) * Math.PI / 180 / (p.scope && !p.mount ? p.scope : 1); G.lookMul = p.scope && !p.mount ? 1 / Math.sqrt(p.scope * 2) : 1;
    // v7.1：手前の描画範囲（near）を三人称では少し奥に。奥行きの精度が上がり、遠くの面が重なってチラつく（二重に見える）のを減らす
    // v10.1：カメラの手前の面（ニア面）を、何もぶつかっていない三人称ではもっと奥に置く＝奥行きの精度が上がり、遠くの面が重なってちらつく（二重に見える）のを減らす
    this.R.setCamera(ex, ey, ez, ex + fx, ey + fy, ez + fz, fov, (this.fp && !p.mount ? 0.15 : this.camHit || zone ? 0.22 : 0.4) * (this.R.depthLow ? 1.8 : 1), zone && zone.kind === 'cave' ? 200 : 2600);
  }
  aimRay() { if (!this.cam) return { o: [G.player.pos.x, G.player.pos.y + 1.6, G.player.pos.z], d: [Math.sin(G.player.yaw), 0, Math.cos(G.player.yaw)] }; return { o: this.cam, d: this.camF }; }
  aimPoint(ray, max) {
    const W = this.world; const hit = W.raycast(ray.o[0], ray.o[1], ray.o[2], ray.d[0], ray.d[1], ray.d[2], max, 0.5);
    let best = hit ? hit.t : max;
    for (const c of G.cr.list.values()) { if (c.rider === G.code || c.dead || c.id === G.player.carriedBy) continue; const s = SPECIES[c.sp], sc = G.cr.scaleOf(c); const t = raySphere(ray, c.x, c.y + s.h * sc * 0.5, c.z, Math.max(s.r, s.h * 0.45) * sc); if (t != null && t > this.camDist + 0.3 && t < best) best = t; }
    return { x: ray.o[0] + ray.d[0] * best, y: ray.o[1] + ray.d[1] * best, z: ray.o[2] + ray.d[2] * best };
  }
  pickTarget(ray, reach, attack) {
    const p = G.player, pp = p.mount ? G.cr.seatPos(G.cr.get(p.mount) || { x: p.pos.x, y: p.pos.y, z: p.pos.z, ry: 0, sp: 'dodo', col: [0, 0, 0] }) : p.pos, cands = [];
    const add = (k, o, x, y, z, r, label) => { const d = Math.hypot(x - pp.x, z - pp.z) - r; if (d > reach || Math.abs(y - pp.y) > reach + r + 2.5) return null; const c = { k, o, p: { x, y, z }, r, label, d }; cands.push(c); return c; };
    const area = this.areaOf(pp.x, pp.z);
    for (const c of G.cr.list.values()) { if (c.rider === G.code || c.id === G.player.carriedBy) continue; if (this.areaOf(c.x, c.z) !== area) continue; const s = SPECIES[c.sp], sc = G.cr.scaleOf(c); add('cr', c, c.x, c.y + s.h * sc * 0.5, c.z, Math.max(s.r, s.h * 0.4) * sc, c.name || s.n); }
    for (const n of this.world.nodesNear(pp.x, pp.z, reach + 3)) { const N = NODE[n.t]; if (!attack && !['bush', 'pebble', 'fiber'].includes(N.kind)) continue; add('node', n, n.x, n.y + Math.min(N.h * n.s, 2.5) * 0.5, n.z, Math.max(N.r * n.s, 0.6), N.n); }
    if (!attack) {
      for (const [id, s] of G.build.near(pp.x, pp.z, reach + 2)) { const pt = partOf(s.t); if (['found', 'ceil', 'pillar', 'ramp', 'wall'].includes(pt) || pt === 'window') continue;
        /* v11：家具・収納は実際の箱の形で当たりを取る（積んだ箱の真ん中も選べる） */
        const bx = pt === 'door' || pt === 'gate' || pt === 'gateway' ? null : boxesOf(s.t, s);
        if (bx && bx.length) { const b = bx[0], cy = s.y + (b[2] + b[3]) / 2; const cd = add('st', { id, s }, s.x, cy, s.z, Math.max(0.35, Math.min(1.0, Math.max(b[1] - b[0], b[5] - b[4]) / 2)), structName(s.t)); if (cd) cd.box = bx; continue; }
        add('st', { id, s }, s.x, s.y + (pt === 'door' || pt === 'gate' ? 1.2 : 0.6), s.z, pt === 'gateway' || pt === 'gate' ? 3 : 1.0, structName(s.t)); }
      for (const [id, d] of G.build.drops) add('drop', { id, d }, d.x, d.y + 0.4, d.z, 0.8, d.kind === 'bag' ? `${d.name || ''}の遺体バッグ` : d.kind === 'stash' ? `🧳 ${d.name || ''}の荷物（ファストトラベル）` : d.kind === 'loot' ? `💰 ${d.name || ''}の戦利品` : d.kind === 'chest' ? '📦 収納箱の中身（まとめて回収）' : d.kind === 'supply' ? '補給物資' : d.kind === 'nest' ? `${d.name || '巣'}（卵を取ると親が怒る）` : d.items && d.items.length > 1 ? 'アイテムバッグ' : (item((d.items[0] || {}).id) || {}).n || 'アイテム');
      for (const e of G.cr.eggs.values()) add('egg', e, e.x, e.y + 0.3, e.z, 0.5, `${SPECIES[e.sp].n}の受精卵`);
      for (const n of this.world.notes) if (!p.notes.has(n.id)) add('note', n, n.x, n.y + 1, n.z, 0.8, 'エクスプローラーノート');
      for (const o of this.world.obelisks) add('ob', o, o.x, o.y + 2, o.z, 3, o.n);
      for (const b of this.beacons()) add('beacon', b, b.x, b.y + 1.5, b.z, 2.5, b.n); // v11
      for (const c of this.world.caveEntrances) add('cave', c, c.x, c.y + 3, c.z, 4, c.n);
      for (const cv of this.world.caves) { add('exit', cv, cv.exitPos.x, cv.y + 3, cv.exitPos.z, 3, '洞窟の出口'); if (cv.ent.art) add('art', cv, cv.artPos.x, cv.artPos.y + 1.9, cv.artPos.z, 1.2, item(cv.ent.art).n); }
      for (const a of this.world.arenas) if (this.boss && this.boss.won) add('arenaExit', a, a.x, a.y + 1, a.z, 4, '帰還の光');
    }
    if (!cands.length) return null;
    let best = null, bt = 1e9;
    for (const c of cands) { const t = c.box ? rayStructBox(ray, c.o.s, c.box, 0.05) : raySphere(ray, c.p.x, c.p.y, c.p.z, c.r + 0.35); if (t != null && t < bt) { bt = t; best = c; } }
    if (best) return best;
    const fx = Math.sin(p.yaw), fz = Math.cos(p.yaw); let bd = 1e9;
    for (const c of cands) { const dx = c.p.x - pp.x, dz = c.p.z - pp.z, l = Math.hypot(dx, dz) || 1; if ((dx * fx + dz * fz) / l < 0.35 && c.d > 0.5) continue;
      /* v11：同じ場所に積んだ箱は、視線の高さに近い段を優先 */
      let sc = c.d; if (c.box) { const tt = Math.max(0, (c.p.x - ray.o[0]) * ray.d[0] + (c.p.y - ray.o[1]) * ray.d[1] + (c.p.z - ray.o[2]) * ray.d[2]); sc += Math.abs(ray.o[1] + ray.d[1] * tt - c.p.y) * 0.6; }
      if (sc < bd && c.d < reach * 0.85) { bd = sc; best = c; } }
    return best;
  }
  doInteract(t) {
    const p = G.player;
    switch (t.k) {
      case 'node': { const n = t.o; const yl = nodeYield(n, 'hand', 1); for (const [id, q] of yl) p.give(id, q); this.world.damageNode(n, NODE[n.t].kind === 'pebble' ? 99 : 1); p.addXp(0.5); G.audio && G.audio.play('pickup', 1, 1, { mat: NODE[n.t].kind === 'pebble' ? 'stone' : NODE[n.t].kind === 'tree' ? 'wood' : 'cloth' }); break; }
      case 'cr': { const c = t.o; if (c.dead) { let lt = null; for (const [id, d] of G.build.drops) if (d.kind === 'loot' && Math.hypot(d.x - c.x, d.z - c.z) < 3 + SPECIES[c.sp].r * G.cr.scaleOf(c)) lt = id; if (lt) { G.ui.openDrop(lt); break; } G.ui.notify('武器や道具（または肉食恐竜）で攻撃すると、肉・皮などを採取できます'); break; } /* v10：死体を調べると戦利品 */ if (c.ko && !c.tamed) { G.ui.openTaming(c); break; } if (c.tamed && c.sp === 'quetz' && c.rider && c.rider !== G.code && (G.isHost ? G.cr.hasSaddle(c) : c.sadFlag !== false)) { p.ride2 = c.id; p.ride2k = Math.random() < 0.5 ? 1 : -1; G.ui.notify('🦅 プラットフォームサドルに乗った（Eで降りる）'); break; } if (c.tamed) { if (c.baby && c.baby.want && c.baby.want !== 'walk' && (c.baby.by || c.owner) === G.code && G.ui.careBaby(c)) break; G.ui.showDinoWheel(c); break; } G.ui.notify(`${SPECIES[c.sp].n}（Lv${c.lv}）`); break; }
      case 'st': { const { id, s } = t.o; const pt = partOf(s.t); if (pt === 'door' || pt === 'gate') G.build.toggleDoor(id); else G.ui.openStruct(id); break; }
      case 'drop': G.ui.openDrop(t.o.id); break;
      case 'egg': G.net.ev({ t: 'takeEgg', id: t.o.id, from: G.code }, (e) => this.hostTakeEgg(e.id, e.from)); break;
      case 'note': { const n = t.o; p.notes.add(n.id); const nt = NOTES.find(x => x.id === n.id); p.addXp(40 + n.id * 8); G.ui.showNote(nt); this.saveSoon(); break; }
      case 'ob': G.ui.openObelisk(t.o); break;
      case 'beacon': G.ui.openPanel('beacon', { beacon: true }); break;
      case 'cave': break;
      case 'exit': break;
      case 'art': this.pickArtifact(t.o); break;
      case 'arenaExit': this.returnFromArena(); break;
    }
  }
  bringFollowers(x, y, z, area, smallOnly) {
    for (const c of G.cr.list.values()) { if (!c.tamed || c.cmd !== 'follow' || c.follow !== G.code || c.dead) continue; if (Math.hypot(c.x - G.player.pos.x, c.z - G.player.pos.z) > 40) continue; if (smallOnly && !G.cr.caveFit(c)) continue; G.cr.command(c, 'teleport', { x: x + rnd(-2, 2), y, z: z + rnd(-2, 2), area }); }
  }
  // v12.5：洞窟へ入る（ボタン、または入口のトンネルへ歩いて入る）。中は入口の広間から始まり、奥へ進むほど暗くなる
  enterCave(id) {
    const cv = this.world.caves[id], p = G.player; if (!cv) return; if (p.mount) { const c = G.cr.get(p.mount); if (c && !G.cr.caveFit(c)) { if (G.t - (this.bigNoteT || -9) > 4) { this.bigNoteT = G.t; G.ui.notify('大きな恐竜は洞窟に入れません（入れるのはサーベルタイガー・ダイアウルフ・ティラコレオ・バリオニクスくらいの大きさまで）'); } return; } }
    this.caveT = G.t; this.caveArm = false; this.bringFollowers(cv.start.x, cv.y, cv.start.z, 'c' + cv.id, true); this.teleport(cv.start.x, cv.y, cv.start.z, `${cv.ent.n}に入った ─ ${cv.themeN || ''}`); this.fadeT = 0.16; this.faceYaw(Math.PI / 2); // 洞窟の奥（東）を向く
    if (!this.caveTip) { this.caveTip = 1; setTimeout(() => G.ui.notify('💡 奥へ進むほど暗い。たいまつを持とう。崖の上の岩棚はクライミングピックで登れる（つるのある所は素手でも）'), 2500); }
  }
  exitCave(cv) { const e = cv.ent; this.caveT = G.t; this.caveArm = false; this.bringFollowers(e.x + Math.sin(e.ry) * 10, e.y, e.z + Math.cos(e.ry) * 10, 's', true); this.teleport(e.x + Math.sin(e.ry) * 8, e.y, e.z + Math.cos(e.ry) * 8, '地上へ戻った'); this.fadeT = 0.16; this.faceYaw(e.ry); } // 洞窟に背を向ける
  // v12.5.1：向きはカメラの向き（camYaw）で決まるので、両方を変える（以前は p.yaw だけ変えていたため、前に進み続けると入口と出口を行ったり来たりして固まった）
  faceYaw(a) { const p = G.player, I = G.input && G.input.I; p.yaw = a; if (I) I.camYaw = a; if (p.mount) { const c = G.cr.get(p.mount); if (c) c.ry = a; } }
  // 入口・出口のトンネルへ歩いて入ると、そのまま切り替わる（ボタンを押さなくてよい）
  caveWalkTick() {
    const p = G.player, W = this.world, zone = p.zone; if (p.dead || p.carriedBy || this.warp) return;
    // 入ったり出たりした直後は、いったん入口・出口から離れる（または立ち止まる）まで自動では切り替えない
    if (!this.caveArm) { const mv0 = p.mount ? G.cr.get(p.mount) : null, sp0 = mv0 ? Math.hypot(mv0.vx || 0, mv0.vz || 0) : Math.hypot(p.vel.x, p.vel.z); let far = true;
      if (!zone) { for (const e of W.caveEntrances) if (Math.hypot(p.pos.x - e.x, p.pos.z - e.z) < 7) far = false; } else if (zone.kind === 'cave') { if (p.pos.x - zone.exitPos.x < 5 && Math.abs(p.pos.z - zone.exitPos.z) < 6) far = false; }
      if (G.t-(this.caveT??-9)>((far||sp0<.3) ? .45 : 1.1)) this.caveArm = true; return; }
    if (G.t - (this.caveT ?? -9) < .65) return; const mv = p.mount ? G.cr.get(p.mount) : null, sp = mv ? Math.hypot(mv.vx || 0, mv.vz || 0) : Math.hypot(p.vel.x, p.vel.z); if (sp < 0.35) return;
    const vx = mv ? mv.vx : p.vel.x, vz = mv ? mv.vz : p.vel.z;
    if (!zone) { for (const e of W.caveEntrances) { const dx = p.pos.x - e.x, dz = p.pos.z - e.z; if (Math.abs(dx) > 6 || Math.abs(dz) > 6) continue; const fx = Math.sin(e.ry), fz = Math.cos(e.ry), along = dx * fx + dz * fz, side = Math.abs(dx * fz - dz * fx); if (Math.abs(p.pos.y-e.y)<5.6 && along < 3.25 && along > -3 && side < 3.85 && (vx * fx + vz * fz) < -0.18 * sp) { this.enterCave(e.id); return; } } } // v12.8：入口の幅いっぱい・少し手前から、歩いて入れる
    else if (zone.kind === 'cave') { const ex = zone.exitPos; if (p.pos.x - ex.x < 3.3 && Math.abs(p.pos.z - ex.z) < 4.2 && vx < -0.3 * sp) this.exitCave(zone); }
  }
  async pickArtifact(cv) {
    const now = this.now(); const ra = this.arts[cv.id] || 0; if (now < ra) { G.ui.notify(`アーティファクトは再生成中です（あと${Math.ceil((ra - now) / 60000)}分）`); return; }
    const res = await G.net.db.transaction(G.net.wp('arts/' + cv.id), (v) => { if (v && v > now) return undefined; return now + 20 * 60000; });
    if (!res.committed) return G.ui.notify('他の誰かが先に取った'); this.arts[cv.id] = res.val; G.player.give(cv.ent.art, 1); G.player.addXp(300 * cv.ent.diff); G.ui.notify(`✨ ${item(cv.ent.art).n} を手に入れた！`, 'lv'); G.audio && G.audio.play('level'); this.saveSoon();
  }
  // ---------- ボス戦 ----------
  // v11.3：守護者の間へ：オベリスクに転送の円（円の中の仲間・恐竜（最大20体）がいっしょに飛ぶ）。0になった時にホストが守護者を呼び出す
  summon(ob, sz = 0) {
    const req = BOSS_REQ[ob.boss], p = G.player; if (!Inv.hasAll(p.inv, req)) return G.ui.notify('捧げ物が足りません');
    if (this.boss && !this.boss.done) return G.ui.notify('既に守護者との戦いが行われています'); if (this.warp || p.dead || p.downed) return;
    const src = 'ob:' + ob.id, busy = this.tpBusy(src); if (busy) return G.ui.notify(`オベリスクは転送シーケンス中（あと${this.tpLeft(busy)}）`);
    for (const [id, q] of Object.entries(req)) Inv.removeItem(p.inv, id, q); this.saveSoon();
    this.tpStart({ k: 'boss', src, boss: ob.boss, ob: ob.id, x: ob.x, y: ob.y + 0.8, z: ob.z, r: TP_SIZES.ob[sz] || TP_SIZES.ob[0], pf: 9.5, cd: 15000, vent: 1, nm: SPECIES[ob.boss].n, dest: null });
  }
  startBoss(bossId, obId, from, noTp = false) {
    if (this.boss && !this.boss.done) return; const ob = this.world.obelisks.find(o => o.id === obId); const ar = this.world.arenas.find(a => a.id === bossId);
    this.boss = { id: bossId, ob: obId, start: this.now(), end: this.now() + 20 * 60000, won: false, done: false, by: from };
    const c = G.cr.make(bossId, ar.x, ar.z - ar.r * 0.45, { lv: 120 + G.remote.size * 30, area: 'a' + bossId, home: { x: ar.x, z: ar.z } }); c.y = ar.y + (SPECIES[bossId].fly ? 6 : 0); c.ry = 0; c.flying = !!SPECIES[bossId].fly;
    const st = calcStats(c); c.hp = st.hp * (1 + G.remote.size * 0.5); c.hpMax = c.hp; this.bossCr = c.id; this.netCreatureInfo(c);
    // 転送：オベリスク付近のプレイヤーと恐竜（最大20体）
    let n = 0; const entry = { x: ar.x, y: ar.y, z: ar.z + ar.r * 0.6 };
    if (noTp) { this.broadcastNote(`🗿 ${ob.n} が起動した！ 守護者の間への転送が始まった`, ob.x, ob.z, true); return; }
    for (const pl of this.playerPositions()) { if (pl.dead || Math.hypot(pl.x - ob.x, pl.z - ob.z) > 50) continue; this.sendTo(pl.code, { t: 'tp', x: entry.x + rnd(-4, 4), y: entry.y, z: entry.z + rnd(-2, 2), m: `⚔️ ${SPECIES[bossId].n} との戦いが始まった！（制限時間20分）` });
      for (const t of G.cr.list.values()) { if (n >= 20) break; if (!t.tamed || t.dead || t.baby || t.owner !== pl.code) continue; if (Math.hypot(t.x - ob.x, t.z - ob.z) > 60) continue; if (t.cmd !== 'follow' && !t.rider) continue; t.x = entry.x + rnd(-14, 14); t.z = entry.z + rnd(-6, 6); t.y = ar.y; t.area = 'a' + bossId; t.home = { x: t.x, z: t.z }; t.rider = null; t.remoteRide = false; n++; } }
    this.broadcastNote(`🗿 ${ob.n} が起動した！ 恐竜 ${n} 体が転送された`, ob.x, ob.z, true);
  }
  bossTick(dt) {
    const b = this.boss; if (b.done) return; const ar = this.world.arenas.find(a => a.id === b.id); const now = this.now();
    const inArena = this.playerPositions().filter(p => !p.dead && this.areaOf(p.x, p.z) === 'a' + b.id);
    if (!b.won) { if (now > b.end || (!inArena.length && now - b.start > 15000)) { b.fail = (b.fail || 0) + dt; if (b.fail > 8) this.endBoss(false); } else b.fail = 0; }
    else if (now > b.wonT + 60000) this.endBoss(true);
  }
  bossDefeated(c) {
    const b = this.boss; if (!b || b.won) return; b.won = true; b.wonT = this.now();
    for (const p of this.playerPositions()) if (this.areaOf(p.x, p.z) === 'a' + b.id) this.sendTo(p.code, { t: 'bossWin', boss: b.id });
    for (const m of G.cr.list.values()) if (m.area === 'a' + b.id && !m.tamed && !m.dead) G.cr.die(m, null);
    this.tribeLog('boss', `👑 ${SPECIES[b.id].n} を倒した！ 島の守護者に勝利しました`);
  }
  bossReward(id) {
    const p = G.player; p.boss[id] = (p.boss[id] || 0) + 1; p.give(BOSS_REWARD[id], 1); { const ne = { queen: 20, ape: 30, dragon: 45 }[id] || 15; p.give('element', ne); G.ui.notify(`✨ エレメント ×${ne} を手に入れた（TEK装備の素材）`, 'lv'); } p.addXp(SPECIES[id].xp, false); G.audio && G.audio.play('level');
    G.ui.notify(`🏆 ${SPECIES[id].n} を討伐した！ 中央の光から帰還できます`, 'lv'); this.saveSoon();
    if (id === 'dragon') setTimeout(() => G.ui.showEnding(), 4000);
  }
  endBoss(won) {
    const b = this.boss; if (!b) return; b.done = true; const ob = this.world.obelisks.find(o => o.id === b.ob);
    for (const p of this.playerPositions()) if (this.areaOf(p.x, p.z) === 'a' + b.id) this.sendTo(p.code, { t: 'tp', x: ob.x + rnd(-10, 10), y: ob.y, z: ob.z + 14 + rnd(-3, 3), m: won ? '島へ帰還した' : '💀 守護者との戦いに敗れた…' });
    for (const c of [...G.cr.list.values()]) if (c.area === 'a' + b.id) { if (c.tamed && !c.dead) { c.x = ob.x + rnd(-14, 14); c.z = ob.z + 18 + rnd(-6, 6); c.y = this.world.groundH(c.x, c.z); c.area = 's'; c.home = { x: c.x, z: c.z }; c.dirty = true; } else G.cr.remove(c.id); }
    this.boss = null;
  }
  returnFromArena() { const b = this.boss; const ob = b ? this.world.obelisks.find(o => o.id === b.ob) : this.world.obelisks[0]; this.teleport(ob.x + rnd(-6, 6), ob.y, ob.z + 14, '島へ帰還した'); for (const c of G.cr.list.values()) if (c.tamed && c.follow === G.code && c.area.startsWith('a')) G.cr.command(c, 'teleport', { x: ob.x + rnd(-10, 10), y: ob.y, z: ob.z + 18, area: 's' }); }
  // ---------- プレイヤーモデル ----------
  // v7.1：装備を続けて付け替えても毎回作り直さない（少し待ってから1回だけ）。作った形はインベントリの立ち絵にも使い回す
  refreshPlayerModel(now = false) { if (!G.player) return; if (!now && this.pModel) { this.pDirty = performance.now() + 250; return; } this.pDirty = 0; const eq = G.player.equipColors(), look = G.player.look;
    const g = withDetail(Math.max(1.3, G.detail.cr), () => buildPlayer(eq, look)); this.pGeo = g; this.pGeoKey = JSON.stringify([eq, look]); if (this.pModel) G.R.disposeMesh(this.pModel); this.pModel = G.R.mesh(g); this.lastInfo = null; }
  heldMeshFor(mdl) { if (!mdl) return null; if (this.heldMesh[mdl] === undefined) { const g = ITEMS[mdl] ? withDetail(1.3, () => buildHeldItem(mdl)) : buildHeld(mdl); this.heldMesh[mdl] = g ? G.R.mesh(g) : null; } return this.heldMesh[mdl]; }
  drawHuman(R, rig, mesh, x, y, z, ry, held, opts, sc = 1) {
    m4Compose(this.mat, x, y, z, 0, ry, 0, sc); const bones = rig.compute(); const clipY = opts && opts.clipY != null ? opts.clipY : null; R.drawSkinned(mesh, this.mat, bones, { tint: opts && opts.tint, pat: HUMAN_PAT, spec: 0.12, clipY });
    if (opts && opts.net && !R.inShadow && !(opts.net < 4 && Math.floor(G.t * 8) % 2)) { const nm = G.cr.netMesh || (G.cr.netMesh = G.R.mesh(withDetail(1, () => buildMisc('netMesh')))), M2 = this.netPM || (this.netPM = new Float32Array(16)); m4Compose(M2, x, y - 0.05, z, 0, ry + Math.sin(G.t * 12) * 0.05, 0, 0.6 * sc, 2.05 * sc, 0.6 * sc); R.draw(nm, M2); } // v11.10：ネットに捕まったプレイヤー
    if (opts && opts.mark && !R.inShadow) { const rm = this.tpMM || (this.tpMM = new Float32Array(16)); rm.set(this.mat); for (let q = 0; q < 12; q++) if (q % 4 !== 3) rm[q] *= 1.07; R.drawSkinned(mesh, rm, bones, { alpha: 0.24 + Math.sin(G.t * 6) * 0.08, add: true, tint: [0, 0, 0], emit: [0.3, 0.95, 1.2] }); } // v11.3：転送の円の中の人を水色に縁取り
    if (rig === this.pRig) { m4Mul(this.mat2, this.mat, rig.bone(7)); this.dbgHand = [this.mat2[12] + this.mat2[4] * -0.36, this.mat2[13] + this.mat2[5] * -0.36, this.mat2[14] + this.mat2[6] * -0.36]; m4Mul(this.mat2, this.mat, rig.bone(5)); this.dbgHandL = [this.mat2[12] + this.mat2[4] * -0.36, this.mat2[13] + this.mat2[5] * -0.36, this.mat2[14] + this.mat2[6] * -0.36]; }
    if (held) { const hm = this.heldMeshFor(held); if (hm) { m4Mul(this.mat2, this.mat, rig.bone(7)); const off = m4(); m4Compose(off, 0.032, -0.352, 0.004, 0.3, 0, 0); const o2 = m4(); m4Mul(o2, this.mat2, off); R.draw(hm, o2, clipY != null ? { clipY } : undefined); return [o2[12], o2[13], o2[14]]; } }
    return null;
  }
  // 一人称：自分の腕と手に持った道具を画面手前に描く
  drawViewModel(R) {
    const p = G.player, it = p.heldItem(), I = G.input.I; if (!this.pModel) return;
    const A = this.fpRig || (this.fpRig = new Rig(humanBones())); A.reset();
    const atk = p.atkT > 0 ? Math.sin((1 - p.atkT / Math.max(0.3, (it && it.spd) || 0.5)) * Math.PI) : 0, aim = !!(it && it.cat === 'ranged' && (I.aim || p.atkT > 0));
    humanAnim(A, 0, 0, 0, G.t, false, { hold: !!it, fist: !it && p.atkT > 0 });
    const Rr = A.rot, mv = Math.min(1, p.moving / 4), bob = Math.cos(p.walkPh * 2 - .55) * mv + .26*Math.sin(G.t*1.53), sw = Math.cos(p.walkPh - .07) * mv;
    // 右腕：前下へ伸ばし肘を曲げて手を画面右下に。攻撃で振りかぶって振り下ろす
    const melee = !aim && (!it || !['ranged', 'throw', 'food', 'water'].includes(it.cat)), prog = p.atkT > 0 ? 1 - p.atkT / Math.max(0.3, (it && it.spd) || 0.55) : 0;
    const [sh, sp, el] = melee && p.atkT > 0 ? swingPose(prog) : [0, 0, 0];
    Rr[18] = (it ? -0.8 : -0.62) + sh * 0.45 + bob * 0.04 - (aim ? 0.55 : 0) + (!melee ? atk * 0.35 : 0); Rr[19] = 0.18 + sp * 0.8 - (!melee ? atk * 0.25 : 0); Rr[20] = 0; Rr[21] = (it ? -1.05 : -0.8) + el * 0.55 + (aim ? 0.75 : 0) + (!melee ? atk * 0.6 : 0);
    Rr[12] = -0.62 + sw * 0.04 - (aim ? 0.6 : 0); Rr[13] = -0.18 + (aim ? 0.35 : 0); Rr[14] = 0; Rr[15] = -0.8 + (aim ? 0.6 : 0);
    if (!aim && !atk) { Rr[18] -= sw*(it ? .025 : .082); Rr[12] += sw*.052; Rr[15] -= .045*bob; Rr[21] -= .034*bob; }
    const bones = A.compute(); for (const b of [0, 1, 2, 3, 8, 9, 10, 11, 16, 17, 18, 19]) bones.fill(0, b * 16, b * 16 + 16);
    if (it && !aim && it.cat !== 'ranged' && !(it.cat === 'melee' && it.two)) { bones.fill(0, 4 * 16, 4 * 16 + 16); bones.fill(0, 5 * 16, 5 * 16 + 16); bones.fill(0,12*16,14*16); }
    const yaw = I.camYaw, pitch = I.camPitch, sc = (p.look && p.look.h) || 1;
    const M1 = this.vmM1 || (this.vmM1 = m4()), T = this.vmT || (this.vmT = m4()), M = this.vmM || (this.vmM = m4());
    m4Compose(M1, this.cam[0], this.cam[1] - bob * 0.012 - atk * 0.02, this.cam[2], -pitch, yaw, sw * 0.012, 1);
    m4Compose(T, 0.0, -1.6 * sc, 0.02 * sc, 0, 0, 0, sc); m4Mul(M, M1, T);
    const gl = R.gl; gl.clear(gl.DEPTH_BUFFER_BIT);
    R.drawSkinned(this.pModel, M, bones, { pat: HUMAN_PAT, spec: 0.12 });
    if (it) { const held = it.id; const hm = held && this.heldMeshFor(held); if (hm) { m4Mul(this.mat2, M, A.bone(7)); const off = m4(); m4Compose(off, 0.032, -0.352, 0.004, 0.95, 0, 0); const o2 = m4(); m4Mul(o2, this.mat2, off); R.draw(hm, o2); this.handPos = [o2[12], o2[13], o2[14]]; } }
  }
  // ---------- 描画 ----------
  preparePeople() {
    const p = G.player, cam = this.cam, vd = this.viewDist; const out = this.people = [];
    if (!p.dead && !(this.fp && !p.mount)) {
      const it = p.heldItem(); const A = this.pRig; A.reset(); const moving = p.moving; p.walkPh = p.walkPh || 0;
      const atk = p.atkT > 0 ? Math.sin((1 - p.atkT / Math.max(0.3, (it && it.spd) || 0.5)) * Math.PI) : 0;
      const melee = !p.mount && (!it || !['ranged', 'throw', 'food', 'water'].includes(it.cat)), swing = melee && p.atkT > 0 ? 1 - p.atkT / Math.max(0.3, (it && it.spd) || 0.55) : null;
      humanAnim(A, p.walkPh, Math.min(1, moving / 2.3), atk, G.t, moving > 0.3, { body: p, aim: it && (it.cat === 'ranged') && (G.input.I.aim || p.atkT > 0), hold: !!it, swim: p.swim, sit: !!p.mount, crouch: p.crouch && !p.mount && !p.carriedBy, hang: !!p.carriedBy || !!p.climbing, swayR: p.carriedBy ? -clamp(((G.cr.get(p.carriedBy) || {}).anim || {}).turn || 0, -2, 2) * 0.12 : 0, ko: p.ko || !!p.downed, wh: (p.whT || 0) > G.t, swing, fist: !it && p.atkT > 0 });
      const myN = p.netU > G.t, myY = p.pos.y + (p.mount ? -0.55 : 0), myO = this.tpHuman('me', myY, p.hurtT > 0 || myN ? { ...(p.hurtT > 0 ? { tint: [1.5, 0.7, 0.7] } : {}), ...(myN ? { net: p.netU - G.t } : {}) } : null);
      if (myO !== null || !(this.warp && this.warp.st === 'load')) out.push({ me: true, rig: A, mesh: this.pModel, x: p.pos.x, y: myY, z: p.pos.z, ry: p.mount ? (G.cr.get(p.mount) || {}).ry || p.yaw : p.yaw, sc: p.look && p.look.h || 1, held: it ? it.id : null, opts: myO });
    }
    for (const r of G.remote.values()) {
      if (r.dead || r.y < -900) continue; if (Math.hypot(r.x - cam[0], r.z - cam[2]) > vd) continue;
      let m = this.remoteModels.get(r.code); if (!m || m.key !== r.mkey && performance.now() - (this.rmBuildAt || 0) > 400) { if (m) G.R.disposeMesh(m.mesh); this.rmBuildAt = performance.now(); m = { key: r.mkey, mesh: G.R.mesh(withDetail(Math.max(1.3, G.detail.cr), () => buildPlayer(r.eq || {}, r.look))) }; this.remoteModels.set(r.code, m); }
      // 他プレイヤーの攻撃：攻撃フラグが立った瞬間から振りかぶり〜振り下ろしを再生
      const atkOn = !!(r.a & 16); if (atkOn && !r.wasAtk && !r.mt) r.swT = 0.0001; r.wasAtk = atkOn; if (r.swT > 0) { r.swT += (G.dt || 0.016) / 0.6; if (r.swT >= 1) r.swT = 0; }
      const rIt = r.h ? ITEMS[r.h] : null, rRanged = rIt && ['ranged', 'throw'].includes(rIt.cat);
      r.rig.reset(); humanAnim(r.rig, r.ph * 3.2, r.mt ? 0 : clamp((r.spd || 0) / 2.3, 0, 1), rRanged && atkOn ? 0.8 : 0, G.t, (r.spd || 0) > 0.4, { body: r, remote: true, hold: !!r.h, sit: !!r.mt, crouch: !!(r.a & 4), hang: !!(r.a & 1024), swim: !!(r.a & 8) && !r.mt, ko: !!(r.a & 64), wh: !!(r.a & 256), aim: rRanged && atkOn, swing: !rRanged && r.swT > 0 ? r.swT : null });
      let x = r.x, y = r.y, z = r.z, ry = r.ry; if (r.mt) { const c = G.cr.get(r.mt); if (c) { const s = G.cr.seatPos(c); x = s.x; y = s.y - 0.55; z = s.z; ry = c.ry; } }
      const ro = this.tpHuman('p:' + r.code, y, r.a & 512 ? { net: 99 } : null); if (ro === null && this.tpE.has('p:' + r.code)) continue;
      out.push({ rig: r.rig, mesh: m.mesh, x, y, z, ry, held: r.h || null, opts: ro, sc: r.look && r.look.h || 1 });
    }
  }
  drawPeople(R) {
    const p = G.player; let hand = null;
    for (const e of this.people) { const hp = this.drawHuman(R, e.rig, e.mesh, e.x, e.y, e.z, e.ry, e.held, e.opts, e.sc); if (e.me) hand = hp; }
    if (!R.inShadow) this.handPos = this.fp && !p.mount ? [p.pos.x + Math.sin(p.yaw) * 0.5, p.pos.y + 1.4, p.pos.z + Math.cos(p.yaw) * 0.5] : hand;
  }
  drawWorld(R, shadow) {
    const cam = this.cam, vd = this.viewDist, W = this.world, zone = G.player.zone;
    const sc = shadow ? this.shC : cam, lim = shadow ? this.shCfg[1] * 1.6 : this.farDist + 60, nlim = shadow ? lim : vd * 1.45, llim = shadow ? lim : this.farDist;
    if (!zone) {
      if (!shadow) W.streamChunks(sc[0], sc[2], lim);
      for (const ch of W.chunks) { if (!ch.built) continue; const d = Math.hypot(ch.cx - sc[0], ch.cz - sc[2]) - ch.r; if (d > lim) continue; if (!R.visible(ch.cx, ch.cy, ch.cz, ch.r)) continue; R.drawTerrain(!shadow && d > G.detail.tlod ? ch.lo : ch.m); }
      if (!shadow) R.draw(W.skirt, null);
      for (const I of W.ninst) { const d = Math.hypot(I.cx - sc[0], I.cz - sc[2]) - I.r; if (d > nlim) continue; if (!R.visible(I.cx, I.cy, I.cz, I.r + 40)) continue; R.drawInst(I, { wind: I.wind }); }
      for (const t in W.nearInst) { const I = W.nearInst[t]; if (I.count) R.drawInst(I, { wind: I.wind }); }
      if (W.cliffInst) { const cl = shadow ? lim : Math.min(this.farDist, this.lite ? 480 : 900); for (const I of W.cliffInst) { const d = Math.hypot(I.cx - sc[0], I.cz - sc[2]) - I.r; if (d > cl) continue; if (!R.visible(I.cx, I.cy, I.cz, I.r + 40)) continue; R.drawInst(I, { wind: 0 }); } } // 断崖の岩棚・ガレ場
      for (const l of W.landmarks) { if (!l.mesh) continue; const d = Math.hypot(l.x - sc[0], l.z - sc[2]) - l.r * 2; if (d > llim) continue; if (!R.visible(l.x, l.y + 5, l.z, l.r * 2 + 10)) continue; if (!l.mat) { l.mat = m4(); m4Compose(l.mat, l.x, l.y, l.z, 0, l.ry, 0); } R.draw(l.mesh, l.mat); if (l.water && !shadow) R.draw(l.water, l.mat, { alpha: 0.72, emit: [0.12, 0.14, 0.16] }); }
      if (!shadow) { if (W.lavaMesh) R.draw(W.lavaMesh, null, { emit: [0.25 + Math.sin(G.t * 1.7) * 0.05, 0.06, 0] }); G.decor.render(R); this.renderSpecial(R); }
    } else if (zone.kind === 'cave') { if (!shadow) { this.world.ensureCave(zone); R.draw(zone.back, null); R.draw(zone.mesh, null); R.draw(zone.floor, null);
      for (const I of W.ninst) if (I.cave === zone.id) R.drawInst(I, { wind: 0 }); for (const t in W.nearInst) { const I = W.nearInst[t]; if (I.count) R.drawInst(I, { wind: 0 }); } // v12.5：洞窟の中の資源
      this.renderCave(R, zone); } }
    else { R.draw(zone.floor, null); R.draw(zone.mesh, null); }
    G.build.render(R); if (!shadow) { G.pins.render(R); this.renderTp(R); }
    if (this.bonePiles && this.bonePiles.length) { if (!this.boneMesh) this.boneMesh = R.mesh(buildMisc('bones')); const now = performance.now(); this.bonePiles = this.bonePiles.filter(b => now - b.t0 < 45000);
      for (const b of this.bonePiles) { const k = (now - b.t0) / 45000, sink = k > 0.75 ? (k - 0.75) / 0.25 : 0; m4Compose(this.mat, b.x, b.y - sink * 0.5 * b.s, b.z, 0, b.ry, 0, b.s); R.draw(this.boneMesh, this.mat); } } // v10：採り尽くした死体の骨
    for (const e of G.cr.eggs.values()) { if (!this.eggMesh) this.eggMesh = {}; const k = e.col ? e.col[0] : 0xe8e0c8; if (!this.eggMesh[k]) this.eggMesh[k] = R.mesh(buildMisc('egg', k)); m4Compose(this.mat, e.x, e.y, e.z, 0, 0, 0, e.size === 'l' ? 1.6 : e.size === 's' ? 0.8 : 1.2); R.draw(this.eggMesh[k], this.mat); }
    G.cr.render(R, cam, 0, shadow);
    this.drawPeople(R);
  }
  render(dt) {
    const R = this.R, p = G.player; R.resize(); this.updateCamera();
    const env = this.env(); const cam = this.cam; const zone = p.zone;
    G.cr.prepare(cam, dt); this.preparePeople();
    // 影パス
    R.shOn = false;
    if (this.shCfg[0] && !(zone && zone.kind === 'cave') && env.sunUp > 0.05) {
      const ext = this.shCfg[1]; const f = this.camF; this.shC = [p.pos.x + f[0] * ext * 0.45, p.pos.y, p.pos.z + f[2] * ext * 0.45];
      if (R.beginShadow(this.shC[0], this.shC[1], this.shC[2], env.sunDir, ext)) { this.drawWorld(R, true); R.endShadow(); }
    }
    R.begin(env);
    this.drawWorld(R, false);
    G.life.render(R);
    G.fx.render(R, dt);
    if (!zone && this.cam[1] > -300) { R.refrWant = this.waterInView(); R.drawWater(SEA, [0.03, 0.2, 0.3]); }
    if (!zone) this.drawSunShafts(R, env);
    // ビーム類（加算）
    if (!zone) for (const o of this.world.obelisks) { m4Compose(this.mat, o.x, o.y + 105, o.z, 0, 0, 0, 2.2, 1, 2.2); R.draw(this.world.mesh.beam[o.id], this.mat, { alpha: 0.22, add: true }); }
    if (!zone) for (const b of this.beacons()) { const bm = this.world.mesh.beam[this.world.obelisks[0].id]; m4Compose(this.mat, b.x, b.y + 60, b.z, 0, 0, 0, 0.9, 0.58, 0.9); R.draw(bm, this.mat, { alpha: 0.3, add: true, tint: [0.6, 0.42, 1] }); m4Compose(this.mat, b.x, b.y + 1.6, b.z, 0, G.t * 0.6, 0, 1.6, 0.008, 1.6); R.draw(bm, this.mat, { alpha: 0.45 + Math.sin(G.t * 2) * 0.1, add: true, tint: [0.7, 0.5, 1] }); } // v11：深淵の島のビーコン
    R.flushTransparent();
    // 腕の直前に深度が消えるため、先に島の陰影を計算する。
    const hands = this.fp && !p.mount && !p.dead && !p.scope && this.pModel;
    if (hands) { R.post?.draw(R); this.drawViewModel(R); }
    if (!zone || zone.kind !== 'cave') G.weather.render(R);
    G.fx.renderPoints(R); G.life.renderPoints(R);
    if (!hands) R.post?.draw(R);
  }
  // v12.7：画面に水が映っていそうか（見ている向きの扇形に地形の高さを調べる）。映っていない時は屈折用の画面の写し取りを省く
  waterInView() {
    const c = this.cam, f = this.camF; if (!f) return true; if (c[1] < SEA + 0.5) return true; const W = this.world, a0 = Math.atan2(f[0], f[2]);
    for (const d of [6, 18, 45, 100, 200, 380]) for (let k = -3; k <= 3; k++) { const a = a0 + k * 0.28, x = c[0] + Math.sin(a) * d, z = c[2] + Math.cos(a) * d; if (W.terrainH(x, z) < SEA + 0.3) return true; }
    return false;
  }
  // v12.7：水面の波紋：泳ぐ・水の中を歩く人や恐竜のまわりに輪が広がる（新しい順に12個まで水のシェーダーへ）
  rippleTick(dt) {
    const W = this.world, R = this.R, T = G.t, L = this.rips || (this.rips = []), p = G.player;
    const add = (o, x, y, z, spd, size, key) => { if (Math.abs(y - SEA) > size * 1.2 + 0.6 || W.zoneAt(x, z) || W.groundH(x, z) > SEA - 0.15) { o[key] = 0; return; }
      const wasIn = o[key + 'In']; o[key + 'In'] = 1; const gap = spd > 0.4 ? clamp(0.5 - spd * 0.03, 0.22, 0.5) * Math.sqrt(Math.max(0.5, size)) : 1.6;
      if (!wasIn && spd > 1.5) L.push({ x, z, t: T, s: Math.min(2.2, 0.8 + size * 0.6) }); // 飛び込んだ・駆け込んだ水しぶきの大きな輪
      if ((o[key] = (o[key] || 0) - dt) <= 0) { o[key] = gap; L.push({ x, z, t: T, s: clamp(size * (spd > 0.4 ? 0.55 : 0.25), 0.2, 1.8) }); } };
    if (!p.dead && !p.zone) add(p, p.pos.x, p.pos.y + (p.swim ? 0 : 0.5), p.pos.z, Math.hypot(p.vel.x, p.vel.z), 0.6, '_rip');
    for (const r of G.remote.values()) if (!r.dead) add(r, r.x, r.y + 0.5, r.z, r.spd || 0, 0.6, '_rip');
    for (const c of G.cr.list.values()) { if (c.flying || (c.dist2 ?? 1e9) > 90 * 90) continue; const s = SPECIES[c.sp]; if (!s) continue; const sc = G.cr.scaleOf(c), sz = s.r * sc, top = c.y + s.h * sc * 0.8; if (top < SEA - 1.0) { c._rip = 0; continue; } add(c, c.x, c.swimming ? SEA : c.y + Math.min(s.h * sc * 0.4, 1.2), c.z, c.spdNow || 0, sz, '_rip'); }
    while (L.length && T - L[0].t > 4.5) L.shift(); while (L.length > 12) L.shift();
    const A = R.rip || (R.rip = new Float32Array(48)); L.forEach((q, i) => A.set([q.x, q.z, q.t, q.s], i * 4)); R.nRip = L.length;
  }
  // 木漏れ日の光の筋（森の中・晴れた昼）：太陽の方向に伸びる淡い光の柱
  drawSunShafts(R, env) {
    if (G.settings.lite) return; const sd = env.sunVis || env.sunDir; if (!sd || sd[1] < 0.12) return;
    const sunK = (G.weather.cur && G.weather.cur.sun != null ? G.weather.cur.sun : 1); if (sunK < 0.5) return;
    const p = G.player, W = this.world, b = W.biomeAt(p.pos.x, p.pos.z); if (b !== B.FOREST && b !== B.SWAMP) return;
    if (!this.shaftMesh) { const g = new Geo(); g.cyl(0.55, 0.22, 1, [1.0, 0.92, 0.7], { y: 0 }, 0, 10, 1, false); this.shaftMesh = R.mesh(g); }
    const rx = Math.acos(Math.min(1, sd[1])), ry = Math.atan2(sd[0], sd[2]), S = 9, ci = Math.floor(p.pos.x / S), cj = Math.floor(p.pos.z / S);
    const a0 = 0.05 * Math.min(1, (sd[1] - 0.12) * 4) * (sunK - 0.4) * 1.6;
    for (let i = ci - 4; i <= ci + 4; i++) for (let j = cj - 4; j <= cj + 4; j++) {
      const h = Math.abs(Math.sin(i * 127.1 + j * 311.7) * 43758.5) % 1; if (h > 0.22) continue;
      const x = (i + 0.2 + h * 2.7) * S, z = (j + 0.6 - h * 1.9) * S, d = Math.hypot(x - p.pos.x, z - p.pos.z); if (d > 38 || d < 3) continue;
      if (W.biomeAt(x, z) !== b) continue; const y = W.groundH(x, z) - 0.2, L = 26 + h * 40, w = 0.6 + h * 2.2;
      m4Compose(this.mat, x, y, z, rx, ry, 0, w, L, w); R.draw(this.shaftMesh, this.mat, { alpha: a0 * (1 - d / 40) * (0.6 + h * 1.8), add: true, emit: [0.5, 0.45, 0.32], noShadow: true });
    }
  }
  // v11.5：自分を狙って近づいてくる敵（画面の外・背後）を画面の端の赤い矢印で知らせる。背後から迫ると心音（スマホは振動）
  threatTick(dt) {
    this.thT = (this.thT || 0) - dt; if (this.thT > 0) return; this.thT = 0.2;
    const el = this._thEl || (this._thEl = document.getElementById('threat')); if (!el) return;
    const p = G.player, yaw = G.input.I.camYaw || 0, out = [], now = performance.now();
    if (!p.dead && !this.warp) for (const c of G.cr.list.values()) {
      if (c.tamed || c.dead || c.ko) { c._pd = null; continue; } const S = SPECIES[c.sp], wn = !!(c.warnOn && c.warnP); if (!S || S.boss || (!wn && S.temper !== 'aggressive')) continue;
      const dx = c.x - p.pos.x, dz = c.z - p.pos.z, lim = wn ? 70 : 55; if (Math.abs(dx) > lim || Math.abs(dz) > lim) { c._pd = null; continue; } const d = Math.hypot(dx, dz); if (d > lim) { c._pd = null; continue; }
      const tg = c.target, me = wn && G.cr.warnsMe(c), hunt = me || (G.isHost ? !!tg && ((tg.k === 'p' && tg.id === G.code) || (tg.k === 'c' && tg.id === p.mount)) : c._pd != null && c._pd - d > 0.18 && (c.spdNow || 0) > 2.2); // ホスト以外は「近づいてくる速さ」で判断
      c._pd = d; if (!hunt) continue; let rel = Math.atan2(dx, dz) - yaw; rel = Math.atan2(Math.sin(rel), Math.cos(rel));
      // v12：自分に向けた威嚇：画面のふちを赤く光らせて振動（音を消していても気づける）
      if (me && c._wf !== c.warnT0 && d < 55) { c._wf = c.warnT0; G.ui.warnFlash(rel); try { navigator.vibrate && navigator.vibrate([80, 50, 80]); } catch { } if (Math.abs(rel) > 1.9 && now - (c._warn || 0) > 15000) { c._warn = now; G.audio && G.audio.play('heart', 1); } }
      if (Math.abs(rel) < (me ? 0.7 : 0.9)) continue; out.push({ c, d, rel, w: me });
    }
    out.sort((a, b) => (b.w ? 1 : 0) - (a.w ? 1 : 0) || a.d - b.d); const key = out.slice(0, 3).map(o => o.c.id + ':' + Math.round(o.rel * 10) + ':' + Math.round(o.d / 5) + (o.w ? 'w' : '')).join('|'); if (key === this._thKey) return; this._thKey = key;
    el.innerHTML = out.slice(0, 3).map(o => { const sx = -Math.sin(o.rel), sy = Math.cos(o.rel), op = clamp(1.25 - o.d / 55, 0.35, 1), sc = clamp(1.5 - o.d / 60, 0.8, 1.4); return `<div class="th${Math.abs(o.rel) > 2.2 ? ' back' : ''}${o.w ? ' wn' : ''}" style="left:${(50 + sx * 36).toFixed(1)}%;top:${(48 - sy * 31).toFixed(1)}%;opacity:${op.toFixed(2)};transform:translate(-50%,-50%) rotate(${(-o.rel).toFixed(3)}rad) scale(${sc.toFixed(2)})"><i></i><b style="transform:rotate(${o.rel.toFixed(3)}rad)">${o.w ? '！' : ''}${Math.round(o.d)}m</b></div>`; }).join(''); // 文字は回さずに読みやすく
    const back = out.find(o => Math.abs(o.rel) > 1.9 && o.d < 40 && now - (o.c._warn || 0) > 15000);
    if (back) { back.c._warn = now; G.audio && G.audio.play('heart', 1); try { navigator.vibrate && navigator.vibrate([60, 60, 60]); } catch { } if (!this._thNote || now - this._thNote > 30000) { this._thNote = now; G.ui.notify(`⚠️ 後ろから ${(SPECIES[back.c.sp] || {}).n || '敵'} が迫っている！`, 'death'); } }
  }
  // v11.3：転送の円（光のドーム・走査リング・六角形の床・到着の光の柱）
  tpHexBuild(s) {
    const K = 6, sz = s.r / (K * 1.732 + 0.6), gs = Array.from({ length: K + 1 }, () => new Geo());
    for (let q = -K; q <= K; q++) for (let rr = -K; rr <= K; rr++) { const d = (Math.abs(q) + Math.abs(rr) + Math.abs(q + rr)) / 2; if (d > K) continue;
      const x = sz * 1.5 * q, z = sz * 1.732 * (rr + q / 2), dc = Math.hypot(x, z); if (dc > s.r - sz * 0.3) continue;
      const wx = s.x + x, wz = s.z + z; let y = this.world.groundH(wx, wz); y = Math.max(y, G.build.groundAt(wx, wz, s.y + 0.6)); if (s.pf && dc < s.pf) y = Math.max(y, s.y); if (Math.abs(y - s.y) > 5) y = s.y;
      gs[d].cyl(sz * 0.84, sz * 0.84, 0.02, d % 2 ? 0x4ab8ff : 0x8ae4ff, { x, y: y - s.y + (s.pf && dc < s.pf ? 0.1 : 0.06), z }, 0, 6, 1, true); gs[d].cyl(sz * 0.6, sz * 0.6, 0.02, 0x1a6aff, { x, y: y - s.y + (s.pf && dc < s.pf ? 0.11 : 0.07), z }, 0, 6, 1, true); }
    return gs.map(g => g.p.length ? G.R.mesh(g) : null);
  }
  renderTp(R) {
    const pc = performance.now(), cam = this.cam, mt = this.tpMat || (this.tpMat = m4());
    if (!this.tps.size && !this.tpPil.length) return;
    const M = this.tpM || (this.tpM = withDetail(1, () => ({ dome: R.mesh(buildMisc('tpdome')), band: R.mesh(buildMisc('tpband')) }))), A = (v) => Math.max(0, Math.min(0.97, v));
    if (this.tps.size) { const now = this.now();
      for (const s of this.tps.values()) {
        const el = now - s.t0; if (el > s.D + 2600 || Math.hypot(s.x - cam[0], s.z - cam[2]) > 420) continue;
        const k = clamp(el / s.D, 0, 1), rise = clamp((el + 350) / 900, 0, 1), e = rise * rise * (3 - 2 * rise), r = s.r;
        let fade = 1, fl = 0; if (el > s.D) { const q = (el - s.D) / 2600; fade = Math.max(0, 1 - q * 1.25); fl = Math.max(0, 1 - (el - s.D) / 550); }
        m4Compose(mt, s.x, s.y - 0.05, s.z, 0, G.t * 0.15, 0, r, r * e * (el > s.D ? 1 + (el - s.D) / 2600 * 0.35 : 1), r);
        R.draw(M.dome, mt, { alpha: A((0.2 + 0.16 * k + Math.sin(G.t * 9) * 0.02 + fl * 0.6) * fade), add: true, tint: [0.3, 0.7, 1] });
        m4Compose(mt, s.x, s.y - 0.2, s.z, 0, 0, 0, r, (0.5 + 0.6 * k) * e, r); R.draw(M.band, mt, { alpha: A((0.3 + 0.3 * k) * fade), add: true, tint: [0.4, 0.85, 1] });
        for (let i = 0; i < 2; i++) { const ph = (G.t * (0.4 + k * 1.1) + i * 0.5) % 1, hy = (i ? 1 - ph : ph) * 0.96 * e, rr = Math.sqrt(Math.max(0, 1 - hy * hy)) * r;
          m4Compose(mt, s.x, s.y + hy * r, s.z, 0, 0, 0, rr, 0.1 + r * 0.008, rr); R.draw(M.band, mt, { alpha: A(0.45 * fade * e), add: true, tint: [0.6, 0.95, 1] }); }
        const hex = s._hex || (s._hex = withDetail(1, () => this.tpHexBuild(s))), K = hex.length; m4Compose(mt, s.x, s.y, s.z, 0, 0, 0);
        for (let i = 0; i < K; i++) { if (!hex[i]) continue; const lit = clamp(k * (K + 0.5) - (K - 1 - i), 0, 1), wave = 0.5 + 0.5 * Math.sin(G.t * (5 + k * 12) + i * 1.3); // 外側から中心へ順に光る
          R.draw(hex[i], mt, { alpha: A((0.06 + lit * 0.22 + wave * 0.12 * lit + fl * 0.4) * fade * e), add: true, tint: [0.18, 0.62, 1] }); }
        if (fl > 0) { m4Compose(mt, s.x, s.y, s.z, 0, 0, 0, r * 0.97, r * 0.9, r * 0.97); R.draw(M.dome, mt, { alpha: A(fl * 0.75), add: true, tint: [1, 1, 1] }); }
      } }
    if (this.tpPil.length) { this.tpPil = this.tpPil.filter(q => pc - q.t0 < 1700);
      for (const q of this.tpPil) { const t = (pc - q.t0) / 1700, a = t < 0.15 ? t / 0.15 : 1 - (t - 0.15) / 0.85, w = 1.4 * (1 - t * 0.5);
        m4Compose(mt, q.x, q.y - 0.5, q.z, 0, 0, 0, w, 45, w); R.draw(M.band, mt, { alpha: A(a * 0.85), add: true, tint: [0.85, 1, 1] });
        m4Compose(mt, q.x, q.y - 0.5, q.z, 0, 0, 0, w * 2.2, 28, w * 2.2); R.draw(M.band, mt, { alpha: A(a * 0.25), add: true, tint: [0.35, 0.8, 1] });
        m4Compose(mt, q.x, q.y + 0.05, q.z, 0, 0, 0, 1 + t * 6, 0.3, 1 + t * 6); R.draw(M.band, mt, { alpha: A((1 - t) * 0.6), add: true, tint: [0.7, 1, 1] }); } }
  }
  renderSpecial(R) {
    const W = this.world, M = W.mesh, cam = this.cam;
    for (const o of W.obelisks) { m4Compose(this.mat, o.x, o.y + 18 + Math.sin(G.t * 0.5) * 0.8, o.z, 0, G.t * 0.05, 0); R.draw(M.obelisk[o.id], this.mat); m4Compose(this.mat, o.x, o.y - 0.4, o.z, 0, 0, 0); R.draw(M.terminal[o.id], this.mat); }
    for (const c of W.caveEntrances) { const dc = Math.hypot(c.x - cam[0], c.z - cam[2]); if (dc > this.viewDist) continue; m4Compose(this.mat, c.x, c.y - 0.6, c.z, 0, c.ry, 0); R.draw(M.cave[c.id], this.mat); if (M.caveDeco[c.id]) R.draw(M.caveDeco[c.id], this.mat);
      if (M.caveFall[c.id]) { R.draw(M.caveFall[c.id], this.mat, { alpha: 0.6 + Math.sin(G.t * 9 + c.id) * 0.06, emit: [0.12, 0.14, 0.16] }); if (dc < 70 && Math.random() < 0.7) { const s = Math.sin(c.ry), co = Math.cos(c.ry), lx = rnd(-4, 4), lz = rnd(2, 3.2); G.fx.p(c.x + co * lx + s * lz, c.y + rnd(-0.2, 0.6), c.z - s * lx + co * lz, rnd(-0.6, 0.6), rnd(0.5, 1.8), rnd(-0.6, 0.6), rnd(0.8, 1.6), [0.85, 0.92, 1], 0.45, rnd(0.25, 0.6), false, 2); } } } // v12.5：入口の飾り（大樹の根・氷・滝・割れ目）
    for (const n of W.notes) { if (G.player.notes.has(n.id) || Math.hypot(n.x - cam[0], n.z - cam[2]) > 220) continue; m4Compose(this.mat, n.x, n.y, n.z, 0, n.id, 0); R.draw(M.note, this.mat, { emit: [0.05, 0.08, 0.12] }); if (Math.random() < 0.05) G.fx.p(n.x, n.y + 1.2, n.z, 0, 0.6, 0, 1.5, [0.5, 0.8, 1], 0.7, 0.12, true); }
  }
  renderCave(R, cv) {
    const M = this.world.mesh;
    // 入口のまぶしい開口部と、差し込む光の筋（ほこりが舞う）
    if (cv.opening) { R.draw(cv.opening, null); R.draw(cv.shafts, null, { alpha: 0.05 + Math.sin(G.t * 0.7) * 0.01, add: true }); if (cv.mist) R.draw(cv.mist, null, { alpha: 0.1 + Math.sin(G.t * 0.4) * 0.025, add: true }); const en = cv.entrance; if (en && Math.random() < 0.35) G.fx.p(en.x + 1 + Math.random() * 8, en.y - 1 + Math.random() * 3, en.z + (Math.random() - 0.5) * 4, 0.05, (Math.random() - 0.5) * 0.08, (Math.random() - 0.5) * 0.08, 4, [1, 0.95, 0.8], 0.35, 0.05, true); }
    // v12.5：地底湖の水面・溶岩の川・毒ガスの層・落ちてくるつらら
    if (cv.water) R.draw(cv.water, null, { alpha: cv.theme === 'swamp' ? 0.86 : 0.7, emit: cv.theme === 'crystal' ? [0.04, 0.16 + Math.sin(G.t * 0.8) * 0.02, 0.2] : [0.02, 0.03, 0.035] });
    if (cv.lava) { R.draw(cv.lava, null, { emit: [0.22 + Math.sin(G.t * 1.7) * 0.05, 0.05 + Math.sin(G.t * 2.3 + 1) * 0.015, 0.0] }); const p = G.player; if (Math.random() < 0.5) { const a = Math.random() * 6.28, r = rnd(2, 16), x = p.pos.x + Math.cos(a) * r, z = p.pos.z + Math.sin(a) * r, ly = this.world.caveLavaY(x, z, cv); if (ly > -1e8) G.fx.p(x, ly + 0.1, z, rnd(-0.2, 0.2), rnd(0.8, 2), rnd(-0.2, 0.2), rnd(0.8, 1.6), [1, rnd(0.35, 0.6), 0.1], 0.9, rnd(0.04, 0.09), true, -0.5); } }
    if (cv.gas) R.draw(cv.gas, null, { alpha: 0.22 + Math.sin(G.t * 0.6) * 0.05, add: true });
    if (cv.icicles && cv.icicles.length) { if (!this.icicleMesh) this.icicleMesh = R.mesh(buildIcicle()); for (const ic of cv.icicles) { if (ic.st === 3) continue; const y = ic.st === 2 ? ic.fy : ic.y + 0.05, sh = ic.st === 1 ? Math.sin(G.t * 60) * 0.04 : 0; m4Compose(this.mat, ic.x + sh, y, ic.z, sh, ic.x * 3, 0); R.draw(this.icicleMesh, this.mat); } }
    if (!cv.ent.art) return;
    const ay = cv.artPos.y; m4Compose(this.mat, cv.artPos.x, ay, cv.artPos.z, 0, 0, 0); R.draw(M.pedestal[cv.id], this.mat);
    if (this.now() >= (this.arts[cv.id] || 0)) { m4Compose(this.mat, cv.artPos.x, ay + 1.9 + Math.sin(G.t * 2) * 0.15, cv.artPos.z, 0, G.t, 0); R.draw(M.artifact[cv.id], this.mat, { emit: hexToRgb(cv.ent.col).map(v => v * (0.35 + Math.sin(G.t * 3) * 0.1)) }); if (Math.random() < 0.3) G.fx.p(cv.artPos.x + rnd(-0.4, 0.4), ay + 1.6, cv.artPos.z + rnd(-0.4, 0.4), rnd(-0.3, 0.3), rnd(0.4, 1.3), rnd(-0.3, 0.3), 1.4, hexToRgb(cv.ent.col), 0.8, 0.12, true); }
  }
}
// v11：テレポートのクールタイム（ベッド4分・TEKテレポーター10秒）と、残り時間の表示
const TP_D = 30000; // v11.6：転送は円の中で30秒待つ（クールタイムなし）
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const TP_SIZES = { tek: [3.3, 6, 10], ob: [6, 12, 20], bed: [3, 6, 10], nav: [5, 9, 14] };
export const fmtCd = (ms) => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
// v11：建物の衝突ボックス（回転つき）と視線の交差。最初に当たる距離を返す
function rayStructBox(ray, s, boxes, pad = 0) {
  const c = Math.cos(s.r), sn = Math.sin(s.r), dx = ray.o[0] - s.x, dz = ray.o[2] - s.z;
  const o = [c * dx - sn * dz, ray.o[1] - s.y, sn * dx + c * dz], d = [c * ray.d[0] - sn * ray.d[2], ray.d[1], sn * ray.d[0] + c * ray.d[2]];
  let best = null;
  for (const b of boxes) {
    const lo = [b[0] - pad, b[2], b[4] - pad], hi = [b[1] + pad, b[3], b[5] + pad]; /* 上下には広げない（積んだ箱の境目で隣の段を拾わない） */ let t0 = 0, t1 = 1e9, ok = true;
    for (let k = 0; k < 3; k++) { if (Math.abs(d[k]) < 1e-8) { if (o[k] < lo[k] || o[k] > hi[k]) { ok = false; break; } continue; } let a = (lo[k] - o[k]) / d[k], bb = (hi[k] - o[k]) / d[k]; if (a > bb) { const q = a; a = bb; bb = q; } t0 = Math.max(t0, a); t1 = Math.min(t1, bb); if (t0 > t1) { ok = false; break; } }
    if (ok && (best == null || t0 < best)) best = t0;
  }
  return best;
}
function raySphere(ray, cx, cy, cz, r) {
  const ox = ray.o[0] - cx, oy = ray.o[1] - cy, oz = ray.o[2] - cz, d = ray.d;
  const b = ox * d[0] + oy * d[1] + oz * d[2], c = ox * ox + oy * oy + oz * oz - r * r, h = b * b - c; if (h < 0) return null; const t = -b - Math.sqrt(h); return t >= 0 ? t : (-b + Math.sqrt(h) >= 0 ? 0 : null);
}
