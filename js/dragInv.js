// v12.2：長押しスライドでアイテムを移動（インベントリ・ホットバー・収納箱・作業台・恐竜の持ち物）
// ・スマホ：約0.3秒の長押しでつかむ（すぐには一覧のスクロールを奪わない）。PC：長押し、または押したまま少し動かすとつかむ
// ・つかんでいる間は指／カーソルに半透明のアイコンが付いてくる。元のマスは薄く表示
// ・重なっているマスを光らせ、離したマスへ：空き＝移動／同じ物＝まとめる（余りは元へ）／違う物＝入れ替え／ホットバー＝登録
// ・何もない所で離すと元へ戻る（捨てるのは「🗑 捨てる」に落とした時だけ）
// ・収納箱・作業台・恐竜とのやりとりは、今までの同期の仕組み（ホスト・Firebase）をそのまま使う
import { G } from './state.js';
import * as Inv from './inventory.js';
import { item } from './data/items.js';
import { CONTAINER } from './building.js';
import { iconHTML } from './icons.js';

const LP_MS = 300, MOVE_TOL_TOUCH = 10, MOVE_TOL_MOUSE = 6;

export class DragInv {
  constructor() {
    this.p = null; this.active = false; this.eatUntil = 0; this.over = null; this.lastOverKey = '';
    const doc = document;
    // マウス
    doc.addEventListener('mousedown', (e) => { if (e.button !== 0) return; this.down(e.target, e.clientX, e.clientY, 'mouse'); }, true);
    addEventListener('mousemove', (e) => this.move(e.clientX, e.clientY, 'mouse'));
    addEventListener('mouseup', (e) => { if (e.button === 0) this.up(e.clientX, e.clientY, 'mouse'); });
    // タッチ（つかんだ後だけスクロールを止める）
    doc.addEventListener('touchstart', (e) => { if (e.touches.length !== 1) { this.cancel(); return; } const t = e.touches[0]; this.down(e.target, t.clientX, t.clientY, 'touch'); }, { passive: true, capture: true });
    doc.addEventListener('touchmove', (e) => { const t = e.touches[0]; if (!t) return; if (this.active && e.cancelable) e.preventDefault(); this.move(t.clientX, t.clientY, 'touch'); }, { passive: false, capture: true });
    doc.addEventListener('touchend', (e) => { const t = e.changedTouches[0]; if (this.active && e.cancelable) e.preventDefault(); this.up(t ? t.clientX : this.x, t ? t.clientY : this.y, 'touch'); }, { passive: false, capture: true });
    doc.addEventListener('touchcancel', () => this.cancel(), true);
    // つかんだ直後のクリック（選択・ホットバー切り替え）を食べる
    doc.addEventListener('click', (e) => { if (performance.now() < this.eatUntil) { e.stopPropagation(); e.preventDefault(); } }, true);
    doc.addEventListener('contextmenu', (e) => { if (this.p || this.active) e.preventDefault(); }, true);
  }
  get busy() { return !!(this.p || this.active); }
  // ---- 押した：つかめる物か調べて長押しタイマー ----
  down(target, x, y, kind) {
    if (this.active || !G.started || !target || !target.closest) return; if (G.input && G.input.layoutEdit) return;
    const cell = target.closest('.panel .cell[data-u]'), hot = !cell && target.closest('#hotbar [data-hot]');
    let src = null;
    if (cell) src = { k: cell.dataset.src === 'p' ? 'p' : 'c', u: cell.dataset.u };
    else if (hot) { const i = +hot.dataset.hot, u = G.player && G.player.hot[i]; if (!u || !G.player.inv.some(s => s.u === u)) return; src = { k: 'h', i, u }; }
    if (!src) return;
    this.cancel(); this.p = { src, x0: x, y0: y, kind, t0: performance.now() }; this.x = x; this.y = y;
    const el = this.srcEl(); if (el) el.classList.add('lp');
    this.p.timer = setTimeout(() => this.start(), LP_MS);
  }
  srcEl() { const s = this.p && this.p.src || this.d && this.d.src; if (!s) return null; return s.k === 'h' ? document.querySelector(`#hotbar [data-hot="${s.i}"]`) : document.querySelector(`.panel .cell[data-u="${s.u}"][data-src="${s.k === 'p' ? 'p' : 'c'}"]`); }
  move(x, y, kind) {
    this.x = x; this.y = y;
    if (this.p && !this.active) { const d = Math.hypot(x - this.p.x0, y - this.p.y0);
      if (kind === 'touch' && d > MOVE_TOL_TOUCH) this.cancel(); // スクロールしたい指の動き
      else if (kind === 'mouse' && d > MOVE_TOL_MOUSE) this.start(); return; } // PCは押したまま動かせばすぐつかむ
    if (!this.active) return;
    this.ghost.style.transform = `translate(${x - this.gw / 2}px,${y - this.gw * 0.75}px) scale(1.15)`;
    this.hover(x, y); this.autoScroll(y);
  }
  up(x, y, kind) {
    if (this.p && !this.active) { this.cancel(); return; }
    if (!this.active) return; this.drop(x, y);
  }
  cancel() { if (this.p) { clearTimeout(this.p.timer); const el = this.srcEl(); if (el) el.classList.remove('lp'); } this.p = null; }
  // ---- つかんだ ----
  start() {
    const P = this.p; if (!P || this.active) return; clearTimeout(P.timer); const el = this.srcEl(); if (!el) { this.cancel(); return; }
    const st = this.stackOf(P.src); if (!st) { this.cancel(); return; }
    el.classList.remove('lp'); this.d = { src: P.src, st, id: st.id }; this.p = null; this.active = true; this.over = null; this.lastOverKey = '';
    el.classList.add('dragSrc');
    const r = el.getBoundingClientRect(); this.gw = Math.max(44, r.width);
    const g = this.ghost = document.createElement('div'); g.id = 'dragGhost'; g.className = 'cell'; g.style.width = this.gw + 'px'; g.style.height = Math.max(44, r.height) + 'px';
    g.innerHTML = `<span class="ic">${iconHTML(st.id)}</span>${st.q > 1 ? `<span class="q">${st.q}</span>` : ''}`;
    document.body.append(g); g.style.transform = `translate(${this.x - this.gw / 2}px,${this.y - this.gw * 0.75}px) scale(1.15)`;
    this.showBar(); document.body.classList.add('dragging');
    G.ui && G.ui.hideTip && G.ui.hideTip();
    try { navigator.vibrate && navigator.vibrate(18); } catch { }
    G.audio && G.audio.play('uiPick', 1);
    this.hover(this.x, this.y);
  }
  stackOf(s) { const p = G.player; if (!p) return null; if (s.k === 'p' || s.k === 'h') return p.inv.find(x => x.u === s.u) || null; const inv = G.ui.contInv(); return inv ? inv.find(x => x.u === s.u) || null : null; }
  // つかんでいる間だけ出す：ホットバー10マスと「捨てる」
  showBar() {
    const p = G.player, s = this.d.src; if (this.bar) this.bar.remove();
    const b = this.bar = document.createElement('div'); b.id = 'dragBar';
    const hotOk = s.k === 'p' || s.k === 'h' || (s.k === 'c' && this.contSync());
    let h = '';
    if (hotOk) h += `<div class="dbHot">${[1, 2, 3, 4, 5, 6, 7, 8, 9, 0].map((n, i) => { const u = p.hot[i], hs = u ? p.inv.find(x => x.u === u) : null; return `<div class="dbs" data-dh="${i}"><small>${n}</small>${hs ? iconHTML(hs.id) : ''}</div>`; }).join('')}</div>`;
    if (s.k === 'p') h += `<div class="dbTrash" data-dtrash="1">🗑<small>捨てる</small></div>`;
    b.innerHTML = h; document.body.append(b);
  }
  contSync() { const c = G.ui.open && G.ui.open.cont; return !!c && (c.k === 'st' || c.k === 'drop'); }
  // ---- 重なっている所 ----
  targetAt(x, y) {
    const el = document.elementFromPoint(x, y); if (!el) return null;
    const dh = el.closest('#dragBar [data-dh]'); if (dh) return { k: 'hot', i: +dh.dataset.dh, el: dh };
    const tr = el.closest('#dragBar [data-dtrash]'); if (tr) return { k: 'trash', el: tr };
    const hb = el.closest('#hotbar [data-hot]'); if (hb) return { k: 'hot', i: +hb.dataset.hot, el: hb };
    const hs = el.closest('.panel .hsl[data-i]'); if (hs) return { k: 'hot', i: +hs.dataset.i, el: hs };
    if (!el.closest('.panel')) return null;
    const cell = el.closest('.cell[data-u]'); if (cell) return { k: cell.dataset.src === 'p' ? 'p' : 'c', u: cell.dataset.u, el: cell };
    const left = el.closest('.c3l'); if (left) return { k: 'pa', el: left.querySelector('.grid') || left };
    const right = el.closest('.c3r'); if (right && G.ui.open && G.ui.open.cont && G.ui.tab !== 'craft') return { k: 'ca', el: right };
    return null;
  }
  valid(t) {
    if (!t) return false; const s = this.d.src;
    if (s.k === 'h') return t.k === 'hot' ? t.i !== s.i : t.k === 'pa' || t.k === 'p';
    if (t.k === 'trash') return s.k === 'p';
    if (t.k === 'hot') return s.k === 'p' || this.contSync();
    if (t.k === 'p') return s.k === 'c' || t.u !== s.u;
    if (t.k === 'pa') return true;
    if (t.k === 'c') return s.k === 'p' || (t.u !== s.u && this.contSync());
    if (t.k === 'ca') return s.k === 'p';
    return false;
  }
  hover(x, y) {
    const t = this.targetAt(x, y), ok = this.valid(t) ? t : null; const key = ok ? ok.k + (ok.u || ok.i || '') : '';
    if (this.over && this.over.el && (!ok || this.over.el !== ok.el)) this.over.el.classList.remove('dropHi');
    if (ok) ok.el.classList.add('dropHi'); this.over = ok;
    if (key && key !== this.lastOverKey) { G.audio && G.audio.play('uiTick', 0.7); }
    this.lastOverKey = key;
  }
  autoScroll(y) {
    const g = document.querySelector('.panel .c3l .grid'), r = this.over && this.over.k === 'ca' || (this.over && this.over.k === 'c') ? document.querySelector('.panel .c3r') : g; if (!r) return;
    const b = r.getBoundingClientRect(), edge = 36; if (y < b.top + edge && y > b.top - 20) r.scrollTop -= 8; else if (y > b.bottom - edge && y < b.bottom + 20) r.scrollTop += 8;
  }
  // ---- 離した ----
  drop(x, y) {
    const t = this.targetAt(x, y), ok = this.valid(t) ? t : null; let done = false;
    try { if (ok) done = this.apply(ok); } catch (e) { console.error(e); }
    this.finish(done);
  }
  finish(done) {
    const el = this.srcEl(); if (el) el.classList.remove('dragSrc', 'lp'); if (this.over && this.over.el) this.over.el.classList.remove('dropHi');
    const g = this.ghost; this.ghost = null; this.active = false; this.d = null; this.over = null; this.eatUntil = performance.now() + 450;
    document.body.classList.remove('dragging'); if (this.bar) { this.bar.remove(); this.bar = null; }
    if (g) { if (done) g.remove(); else { // 元のマスへ戻る
      const r = el && el.getBoundingClientRect(); if (r) { g.style.transition = 'transform .18s ease-in,opacity .18s'; g.style.transform = `translate(${r.left + r.width / 2 - this.gw / 2}px,${r.top + r.height / 2 - this.gw * 0.5}px) scale(1)`; g.style.opacity = '0.2'; setTimeout(() => g.remove(), 200); } else g.remove(); } }
    G.audio && G.audio.play(done ? 'uiDrop' : 'uiBack', 1);
    if (G.ui) { if (G.ui.open) G.ui.render(); G.ui.renderHotbar(true); }
  }
  // 実際の移動。成功したら true
  apply(t) {
    const p = G.player, ui = G.ui, s = this.d.src, cont = ui.open && ui.open.cont;
    // ホットバーから
    if (s.k === 'h') {
      if (t.k === 'hot') { const a = p.hot[s.i]; p.hot[s.i] = p.hot[t.i]; p.hot[t.i] = a; if (p.sel === s.i) p.sel = t.i; else if (p.sel === t.i) p.sel = s.i; return true; }
      p.hot[s.i] = null; ui.notify('ホットバーから外した'); return true;
    }
    // 自分の持ち物から
    if (s.k === 'p') {
      const st = p.inv.find(x => x.u === s.u); if (!st) return false;
      if (t.k === 'hot') { p.setHot(t.i, st.u); return true; }
      if (t.k === 'trash') { p.drop(st.u, null); if (ui.sel && ui.sel.u === st.u) ui.sel = null; return true; }
      if (t.k === 'p') return this.mergeOrSwap(p.inv, st, t.u, () => {});
      if (t.k === 'pa') { const i = p.inv.indexOf(st); if (i === p.inv.length - 1) return false; p.inv.splice(i, 1); p.inv.push(st); return true; }
      if ((t.k === 'c' || t.k === 'ca') && cont) {
        if (cont.k === 'st') { const S = G.build.st.get(cont.id); if (!S) return false; const tg = t.k === 'c' ? S.inv.find(x => x.u === t.u) : null;
          if (tg && this.canMerge(st, tg)) { const n = Math.min(st.q, item(st.id).st - tg.q); tg.q += n; if (n >= st.q) Inv.removeStack(p.inv, st.u); else st.q -= n; G.game.netStructUpdate(cont.id, { inv: Inv.serialize(S.inv) }); return true; }
          if (S.inv.length >= CONTAINER[S.t] && !S.inv.some(x => x.id === st.id)) { ui.notify('いっぱいです'); return false; }
          const m = Inv.removeStack(p.inv, st.u); Inv.addStack(S.inv, m); G.game.netStructUpdate(cont.id, { inv: Inv.serialize(S.inv) }); return true; }
        ui.sel = { u: st.u, src: 'p' }; ui.quickMove(); return true; // 恐竜・テイム中の恐竜・落ちている袋は今までの仕組みで
      }
      return false;
    }
    // 収納箱・恐竜の持ち物から
    if (s.k === 'c' && cont) {
      const inv = ui.contInv(), st = inv && inv.find(x => x.u === s.u); if (!st) return false;
      if (t.k === 'c' && this.contSync()) { const ok = this.mergeOrSwap(inv, st, t.u); if (ok) this.syncCont(cont, inv); return ok; }
      if (t.k === 'p' || t.k === 'pa' || t.k === 'hot') {
        const id = st.id; ui.sel = { u: st.u, src: 'c' }; ui.quickMove();
        if (t.k === 'hot' && this.contSync()) { const ns = p.inv.find(x => x.id === id); if (ns) p.setHot(t.i, ns.u); }
        return true; }
    }
    return false;
  }
  canMerge(a, b) { const it = item(a.id); return a.id === b.id && it.st > 1 && b.q < it.st && a.d == null && b.d == null && !a.x && !b.x; }
  // 同じ物はまとめる（余りは元へ）、違う物は入れ替え
  mergeOrSwap(inv, st, tu) {
    const tg = inv.find(x => x.u === tu); if (!tg || tg === st) return false;
    if (this.canMerge(st, tg)) { const n = Math.min(st.q, item(st.id).st - tg.q); tg.q += n; st.q -= n; if (st.q <= 0) inv.splice(inv.indexOf(st), 1); if (st.q > 0) G.ui.notify(`${item(st.id).n} をまとめた（${st.q}個は元の場所）`); return true; }
    const i = inv.indexOf(st), j = inv.indexOf(tg); inv[i] = tg; inv[j] = st; return true;
  }
  syncCont(cont, inv) { if (cont.k === 'st') G.game.netStructUpdate(cont.id, { inv: Inv.serialize(inv) }); else if (cont.k === 'drop') G.game.netDropUpdate(cont.id, inv); }
}
