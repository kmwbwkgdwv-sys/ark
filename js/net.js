// オンライン同期：Firebase Realtime Database / ローカル（オフライン・同一端末の複数タブ）
import { G } from './state.js';
export const MAX_PLAYERS = 8;
export const PARTY_FULL = `パーティーが満員です（最大${MAX_PLAYERS}人）`;
const ISLAND_FULL = `この島のメンバーは最大${MAX_PLAYERS}人です（持ち主を含む）`;
// Both ledgers use the backend transaction so simultaneous joins compete for one seat.
// The persistent ledger reserves one place for the owner even when they're offline.
export async function reserveSeat(db,path,code,name,owner=null){
  try {
    const result=await db.transaction(path, entries=>{
      const m=entries||{};
      const used=Object.keys(m).length+(owner&&!m[owner]?1:0);
      if(!m[code] && code!==owner && used>=MAX_PLAYERS)return undefined;
      m[code]={n:name,t:m[code]?.t??db.now()};
      return m;
    });
    return result.committed ? {ok:true} : {ok:false,msg:owner?ISLAND_FULL:PARTY_FULL};
  } catch {
    return {ok:false,msg:'参加人数を確認できません。通信状態を確認してもう一度お試しください。'};
  }
}
const FB_VER = '10.12.2';
const ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const genCode = (n) => { let s = ''; const a = new Uint32Array(n); crypto.getRandomValues(a); for (let i = 0; i < n; i++) s += ALPHA[a[i] % ALPHA.length]; return s; };
export const fmtCode = (c) => c ? c.replace(/(.{4})(?=.)/g, '$1-') : '';
export const cleanCode = (c) => (c || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
const clone = (v) => v === undefined ? null : JSON.parse(JSON.stringify(v));
const split = (p) => p.split('/').filter(Boolean);

// ---------------- ローカルバックエンド ----------------
class LocalBackend {
  constructor() {
    this.kind = 'local'; this.tree = {}; this.ls = []; this.disc = []; this.key = 'primal_isle_db_v1';
    try { this.tree = JSON.parse(localStorage.getItem(this.key) || '{}') || {}; } catch { this.tree = {}; }
    delete this.tree.rooms; this.tree.rooms = {};
    // v7.1：画面を閉じる・裏に回す時は、待たずにすぐ端末へ書き込む（固まって閉じた時の巻き戻り対策）
    const flush = () => { if (this._st) this._save(true); }; addEventListener('pagehide', flush); document.addEventListener('visibilitychange', () => { if (document.hidden) flush(); });
    try {
      this.bc = new BroadcastChannel('primal_isle_db');
      this.bc.onmessage = (e) => this._remote(e.data);
      this.bc.postMessage({ op: 'hello' });
    } catch { this.bc = null; }
    const bye = () => { for (const d of this.disc) d(); this.disc = []; this._save(true); };
    addEventListener('pagehide', bye); addEventListener('beforeunload', bye);
  }
  async init() { return true; }
  now() { return Date.now(); }
  _get(path) { let n = this.tree; for (const k of split(path)) { if (n == null || typeof n !== 'object') return null; n = n[k]; } return n === undefined ? null : n; }
  _write(path, val) {
    const ks = split(path); if (!ks.length) { this.tree = val || {}; return; }
    let n = this.tree; for (let i = 0; i < ks.length - 1; i++) { if (n[ks[i]] == null || typeof n[ks[i]] !== 'object') n[ks[i]] = {}; n = n[ks[i]]; }
    const last = ks[ks.length - 1];
    if (val === null || val === undefined) delete n[last]; else n[last] = val;
    // 空のオブジェクトを掃除
    for (let i = ks.length - 1; i > 0; i--) { const par = this._get(ks.slice(0, i).join('/')); if (par && typeof par === 'object' && !Object.keys(par).length) { const gp = i > 1 ? this._get(ks.slice(0, i - 1).join('/')) : this.tree; if (gp) delete gp[ks[i - 1]]; } else break; }
  }
  _apply(path, val, broadcast) {
    const P = split(path).join('/');
    const rel = this.ls.filter(l => l.path === P || P.startsWith(l.path + '/') || l.path.startsWith(P + '/') || P === '' || l.path === '');
    const before = rel.map(l => {
      if (l.type === 'value') return null;
      if (P.startsWith(l.path + '/')) { const ck = split(P)[split(l.path).length]; return { ck, old: clone(this._get(l.path + '/' + ck)) }; }
      return { all: clone(this._get(l.path)) || {} };
    });
    this._write(P, clone(val));
    rel.forEach((l, i) => {
      if (l.dead) return;
      if (l.type === 'value') { l.cb(clone(this._get(l.path))); return; }
      const b = before[i];
      const diff = (k, o, n) => { if (o == null && n != null) l.h.add && l.h.add(k, n); else if (o != null && n == null) l.h.rem && l.h.rem(k, o); else if (o != null && n != null && JSON.stringify(o) !== JSON.stringify(n)) l.h.chg && l.h.chg(k, n); };
      if (b.ck != null) diff(b.ck, b.old, clone(this._get(l.path + '/' + b.ck)));
      else { const now = this._get(l.path) || {}; const keys = new Set([...Object.keys(b.all), ...Object.keys(now)]); for (const k of keys) diff(k, b.all[k], clone(now[k])); }
    });
    if (broadcast && this.bc) this.bc.postMessage({ op: 'w', path: P, val: clone(val) });
    if (!P.startsWith('rooms')) this._save();
  }
  _remote(m) {
    if (m.op === 'w') this._apply(m.path, m.val, false);
    else if (m.op === 'hello') { if (this.bc) this.bc.postMessage({ op: 'sync', tree: this.tree }); }
    else if (m.op === 'sync') { // 他タブの最新データのうち、手元に無いものを取り込む
      const walk = (path, remote, depth) => { for (const [k, v] of Object.entries(remote || {})) { const pp = path ? path + '/' + k : k; const mine = this._get(pp); if (mine == null) this._apply(pp, v, false); else if (depth < 3 && v && typeof v === 'object' && typeof mine === 'object') walk(pp, v, depth + 1); } };
      walk('', m.tree, 0);
    }
  }
  flush() { if (this._st) this._save(true); }
  _save(now) {
    if (now) { clearTimeout(this._st); this._st = null; const t0 = performance.now(); try { const t = { ...this.tree }; delete t.rooms; localStorage.setItem(this.key, JSON.stringify(t)); } catch (e) { console.warn('save failed', e); } G.perf && G.perf.tag('セーブ（島・端末）', performance.now() - t0); return; }
    if (this._st) return; this._st = setTimeout(() => this._save(true), 2500); // v10.1：島全体の書き込みは重いので間隔をあける（閉じる・裏に回る時はすぐ書く）
  }
  async get(p) { return clone(this._get(p)); }
  async set(p, v) { this._apply(p, v, true); }
  async update(p, o) { for (const [k, v] of Object.entries(o)) this._apply(p + '/' + k, v, true); }
  async remove(p) { this._apply(p, null, true); }
  push(p, v) { const k = Date.now().toString(36) + genCode(5); this._apply(p + '/' + k, v, true); return k; }
  onValue(p, cb) { const l = { path: split(p).join('/'), type: 'value', cb }; this.ls.push(l); setTimeout(() => !l.dead && cb(clone(this._get(l.path))), 0); return () => { l.dead = true; this.ls = this.ls.filter(x => x !== l); }; }
  onChild(p, h) { const l = { path: split(p).join('/'), type: 'child', h }; this.ls.push(l); setTimeout(() => { if (l.dead) return; const v = this._get(l.path) || {}; for (const [k, x] of Object.entries(v)) h.add && h.add(k, clone(x)); }, 0); return () => { l.dead = true; this.ls = this.ls.filter(x => x !== l); }; }
  onDisconnectRemove(p) { this.disc.push(() => this._apply(p, null, true)); }
  onDisconnectSet(p, v) { this.disc.push(() => this._apply(p, v, true)); }
  async transaction(p, fn) { const cur = clone(this._get(p)); const nv = fn(cur); if (nv === undefined) return { committed: false, val: cur }; this._apply(p, nv, true); return { committed: true, val: nv }; }
  onConnected(cb) { setTimeout(() => cb(true), 0); }
}

// ---------------- Firebase バックエンド ----------------
class FirebaseBackend {
  constructor(cfg) { this.kind = 'firebase'; this.cfg = cfg; this.off = 0; }
  async init() {
    const base = `https://www.gstatic.com/firebasejs/${FB_VER}/`;
    const [A, Au, D] = await Promise.all([import(base + 'firebase-app.js'), import(base + 'firebase-auth.js'), import(base + 'firebase-database.js')]);
    this.D = D; const app = A.initializeApp(this.cfg); const auth = Au.getAuth(app);
    await Au.signInAnonymously(auth); this.uid = auth.currentUser && auth.currentUser.uid;
    this.db = D.getDatabase(app);
    D.onValue(D.ref(this.db, '.info/serverTimeOffset'), s => { this.off = s.val() || 0; });
    await D.get(D.ref(this.db, 'accounts/AAAAAAAAAAAA/created')).catch(e => { if (String(e).includes('ermission')) throw new Error('データベースのルールを確認してください（permission denied）'); });
    return true;
  }
  now() { return Date.now() + this.off; }
  r(p) { return this.D.ref(this.db, p); }
  async get(p) { const s = await this.D.get(this.r(p)); return s.val(); }
  set(p, v) { return this.D.set(this.r(p), clone(v)); }
  update(p, o) { return this.D.update(this.r(p), clone(o)); }
  remove(p) { return this.D.remove(this.r(p)); }
  push(p, v) { const r = this.D.push(this.r(p)); this.D.set(r, clone(v)); return r.key; }
  onValue(p, cb) { return this.D.onValue(this.r(p), s => cb(s.val())); }
  onChild(p, h) {
    const D = this.D, q = this.r(p), u = [];
    if (h.add) u.push(D.onChildAdded(q, s => h.add(s.key, s.val())));
    if (h.chg) u.push(D.onChildChanged(q, s => h.chg(s.key, s.val())));
    if (h.rem) u.push(D.onChildRemoved(q, s => h.rem(s.key, s.val())));
    return () => u.forEach(f => f());
  }
  onDisconnectRemove(p) { this.D.onDisconnect(this.r(p)).remove(); }
  onDisconnectSet(p, v) { this.D.onDisconnect(this.r(p)).set(v); }
  async transaction(p, fn) { const r = await this.D.runTransaction(this.r(p), fn); return { committed: r.committed, val: r.snapshot.val() }; }
  onConnected(cb) { this.D.onValue(this.D.ref(this.db, '.info/connected'), s => cb(!!s.val())); }
}

// ---------------- セッション ----------------
export class Net {
  constructor() { this.db = null; this.online = false; this.room = null; this.isHost = true; this.subs = []; this.roomSubs = []; this.lastErr = ''; }
  async init(cfg) {
    const valid = cfg && cfg.apiKey && !String(cfg.apiKey).includes('YOUR') && cfg.databaseURL;
    if (valid) {
      try {
        const fb = new FirebaseBackend(cfg);
        await Promise.race([fb.init(), new Promise((_, rej) => setTimeout(() => rej(new Error('接続タイムアウト')), 12000))]);
        this.db = fb; this.online = true; return true;
      } catch (e) { console.warn('Firebase init failed', e); this.lastErr = e.message || String(e); }
    }
    this.db = new LocalBackend(); await this.db.init(); this.online = false; return false;
  }
  now() { return this.db.now(); }
  // ---- アカウント（引き継ぎコード） ----
  async issueCode() {
    for (let k = 0; k < 10; k++) {
      const code = genCode(12); const ex = await this.db.get('accounts/' + code + '/created');
      if (ex) continue; await this.db.set('accounts/' + code, { created: this.now(), name: '', upd: this.now() }); return code;
    }
    throw new Error('コードの発行に失敗しました');
  }
  async loadAccount(code) { return await this.db.get('accounts/' + code); }
  async saveName(code, name) { await this.db.update('accounts/' + code, { name, upd: this.now() }); }
  async saveChar(code, ch) { await this.db.update('accounts/' + code, { char: ch, name: ch.name, upd: this.now() }); }
  // ---- ワールド ----
  wp(sub) { return `worlds/${this.wid}/${sub}`; }
  // ---- ルーム ----
  rp(sub) { return `rooms/${this.room}/${sub}`; }
  // v8.2：島ごとの「サーバーコード」（6文字・ずっと同じ）。友達は毎回同じコードで入れる
  async inviteCode(wid, name) {
    // コードからどの島かを引けるように、まだサーバーを開いていなくても「閉じたルーム」の目印を置いておく
    const stub = (c) => this.db.set('rooms/' + c + '/meta', { wid, host: wid, hostName: name || (this.me && this.me.name) || '', closed: true, created: this.now(), hb: 0 }).catch(() => { });
    let rc = null; try { rc = await this.db.get('worlds/' + wid + '/invite'); } catch { }
    if (rc) { const m = await this.db.get('rooms/' + rc + '/meta').catch(() => null); if (!m) { await stub(rc); return rc; } if (m.wid === wid) return rc; } // 他の島に使われていなければそのまま
    for (let k = 0; k < 10; k++) { const c = genCode(6); const ex = await this.db.get('rooms/' + c + '/meta').catch(() => null); if (ex) continue; try { await this.db.set('worlds/' + wid + '/invite', c); } catch { } await stub(c); return c; }
    return null;
  }
  async createRoom(code, name, wid) {
    const inv = await this.inviteCode(wid, name).catch(() => null);
    for (let k = 0; k < 10; k++) {
      const rc = k === 0 && inv ? inv : genCode(6); const ex = await this.db.get('rooms/' + rc + '/meta'); if (ex && !ex.closed && !(rc === inv && this.now() - (ex.hb || 0) > 60000)) continue; // 固定コードは、前のルームが閉じた・止まっていれば使い回す
      // host=島の持ち主（データはこの島に保存）、sim=いま世界を動かしている人（持ち主が落ちたら他の人が引き継ぐ）
      await this.db.set('rooms/' + rc, { meta: { host: code, hostName: name, wid, sim: code, simName: name, hb: this.now(), created: this.now(), tod: 0.3 }, mem: { [code]: { n: name, t: this.now() } } });
      this.room = rc; this.isHost = true; this.me = { code, name };
      // 切断してもルームは閉じない（ホストが落ちても他の人は遊び続けられる）
      this.db.onDisconnectRemove('rooms/' + rc + '/mem/' + code); this.db.onDisconnectRemove('rooms/' + rc + '/p/' + code);
      try { await this.db.set('worlds/' + wid + '/room', rc); } catch { }
      return rc;
    }
    throw new Error('ルーム作成に失敗しました');
  }
  async joinRoom(rc, code, name) {
    const meta = await this.db.get('rooms/' + rc + '/meta');
    if (!meta || meta.closed) return { ok: false, msg: this.online ? 'ルームが見つかりません（コードの打ち間違いか、相手がルームを閉じた）' : 'オフラインのため、友達の島には入れません（Firebase の設定と「匿名」ログインを確認）' };
    if (meta.hb && this.now() - meta.hb > 60000) return { ok: false, msg: 'このルームのホストがいません（ホストがいるときに参加できます）' };
    const seat = await reserveSeat(this.db, 'rooms/' + rc + '/mem', code, name);
    if (!seat.ok) return seat;
    this.room = rc; this.isHost = false; this.me = { code, name }; this.db.onDisconnectRemove('rooms/' + rc + '/mem/' + code); this.db.onDisconnectRemove('rooms/' + rc + '/p/' + code);
    return { ok: true, meta };
  }
  // dissolve=true：全員を解散。false：自分だけ抜ける（自分が世界を動かしていたら残りの人に引き継ぐ）
  async leaveRoom(code, dissolve = false) {
    if (!this.room) return; const rc = this.room;
    this.roomSubs.forEach(f => f()); this.roomSubs = []; this.unsubRole();
    try {
      if (dissolve) await this.db.update('rooms/' + rc + '/meta', { closed: true });
      else if (this.isHost) {
        const mem = await this.db.get('rooms/' + rc + '/mem') || {}; const others = Object.entries(mem).filter(([k]) => k !== code).sort((a, b) => (a[1].t || 0) - (b[1].t || 0));
        if (others.length) await this.db.transaction('rooms/' + rc + '/meta', (m) => { if (!m || m.closed || m.sim !== code) return undefined; m.sim = others[0][0]; m.simName = others[0][1].n || ''; m.hb = this.now(); return m; });
        else await this.db.update('rooms/' + rc + '/meta', { closed: true });
      }
      await this.db.remove('rooms/' + rc + '/mem/' + code); await this.db.remove('rooms/' + rc + '/p/' + code);
    } catch { }
    this.room = null; this.isHost = true;
  }
  // ホストの引き継ぎ（ホストが落ちた・応答がないとき）。old が今の sim のままなら自分に交代
  async claimSim(code, name, old) {
    const r = await this.db.transaction('rooms/' + this.room + '/meta', (m) => { if (!m || m.closed || m.sim !== old) return undefined; m.sim = code; m.simName = name; m.hb = this.now(); return m; });
    return r.committed;
  }
  // 再接続したら自分の参加情報を書き直す
  watchPresence(onRejected) {
    if (this._pw) return; this._pw = true;
    this.db.onConnected(async on => {
      this.connected = on;
      if (!on || !this.room || !this.me) return;
      const rc=this.room, who=this.me, path='rooms/'+rc+'/mem';
      const seat=await reserveSeat(this.db,path,who.code,who.name);
      if(rc!==this.room || who!==this.me || !this.connected)return;
      if(!seat.ok){ if(onRejected)await onRejected(seat.msg); return; }
      this.db.onDisconnectRemove(path+'/'+who.code);
      this.db.onDisconnectRemove('rooms/'+rc+'/p/'+who.code);
    });
  }
  subRole(path, h) { const f = h.cb ? this.db.onValue(path, h.cb) : this.db.onChild(path, h); (this.roleSubs = this.roleSubs || []).push(f); return f; }
  unsubRole() { (this.roleSubs || []).forEach(f => f()); this.roleSubs = []; }
  sub(path, h) { const f = h.cb ? this.db.onValue(path, h.cb) : this.db.onChild(path, h); this.roomSubs.push(f); return f; }
  subWorld(path, h) { const f = h.cb ? this.db.onValue(path, h.cb) : this.db.onChild(path, h); this.subs.push(f); return f; }
  unsubWorld() { this.subs.forEach(f => f()); this.subs = []; }
  // ホストへイベント送信（ホスト自身ならローカル処理）
  ev(e, localHandler) { if (!this.room || this.isHost) { localHandler && localHandler(e); return; } this.db.push(this.rp('ev'), e); }
  to(code, msg) { if (!this.room) return false; this.db.push(this.rp('to/' + code), msg); return true; }
}
