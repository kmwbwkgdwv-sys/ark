import {touchCapture,captureTarget} from './capture.js';
import {observe} from './observation.js';
import {PURSUIT,BASE_SPRINT} from './pursuit.js';
// UI：HUD・インベントリ・クラフト・エングラム・テイム・恐竜メニュー・地図・パーティー・設定
import { G } from './state.js';
import { openLookEditor } from './charEditor.js';
const WEATHER_IC = { cloudy: '☁️', rain: '🌧️', storm: '⛈️', fog: '🌫️' };
import { ITEMS, item, RECIPES, ENGRAMS, PREREQ, SLOTS, SLOT_N, STATIONS, STATION_SPEED, stationMatch, STATION_TIER } from './data/items.js';
import { SPECIES, calcStats, STAT_KEYS, STAT_N, tameFoodValue, canEat, MAX_TAME_LV, tameXpNeed, speeds, statMul, canLevel, GW, GT, growthStage, incubRange } from './data/species.js';
import { eggTime } from './creatures.js';
import { NOTES } from './data/notes.js';
import { xpNeed, PSTAT, MAX_LV, INV_SLOTS } from './player.js';
import { BOSS_REQ, fmtCd, TP_SIZES } from './game.js';
import { partOf, structName, CONTAINER, ELEC, NEEDPOW } from './building.js';
import { BIOME_N, HALF, SEA, MAIN_HALF, WS } from './world.js';
import { fmtCode, MAX_PLAYERS } from './net.js';
import * as Inv from './inventory.js';
import { pict, PICT } from './pict.js';
import { portraitURL } from './icons.js';
import { buildPlayer, humanBones } from './creatureModels.js';
const PICT_KEYS = new Set(Object.keys(PICT));
const GATHER_N = { wood: '木材', thatch: 'わら', berry: 'ベリー', stone: '石', flint: '火打石', metal: '鉄鉱石', obsidian: '黒曜石', crystal: '水晶', meat: '肉', hide: '皮', prime: '上質な肉', pelt: '毛皮' };
function abilityText(s, sp) {
  const a = []; const ai = sp && abilityInfo(sp); // v8：役割と固有能力
  if (ai) { a.push(`<b>役割：${ai.role}</b>`); a.push(ai.desc); if (ai.sp) a.push(`特技（乗って X／特技ボタン）：${ai.sp}`); }
  if (s.gather) a.push('得意な採取: ' + Object.entries(s.gather).sort((x, y) => y[1] - x[1]).slice(0, 3).map(e => GATHER_N[e[0]] || e[0]).join('・'));
  if (s.heal) a.push('周りの仲間の恐竜を回復'); if (s.fly) a.push('飛行'); if (s.swim) a.push('水中'); if (s.amph) a.push('水陸両用'); if (s.atk && s.atk.tor) a.push('攻撃で気絶させる');
  return a.join(' ／ ');
}
import { openLayoutEditor, applyLayout } from './layoutEditor.js';
import { ABIL, abilityInfo, specialOf } from './abilities.js';
import { MOVES, rideSet } from './rideAtk.js';
import { DragInv } from './dragInv.js';
import { iconHTML } from './icons.js';
import { PIN } from './pins.js';
import { clamp, lerp, hexToRgb } from './engine/math.js';

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pct = (a, b) => clamp(b ? a / b * 100 : 0, 0, 100).toFixed(1) + '%';
const stackName = (s) => (s && s.x && s.x.n) || item(s.id).n; // v10：設計図などは中身の名前
const fmtT = (s) => s >= 3600 ? `${Math.floor(s / 3600)}時間${Math.floor(s % 3600 / 60)}分` : s >= 60 ? `${Math.floor(s / 60)}分${Math.floor(s % 60)}秒` : `${Math.ceil(s)}秒`;

// アイテムの素材（動かした時の音を変える）
const itemMat = (id) => !id ? 'cloth' : /metal|ingot|pick_m|axe_m|sword|pistol|rifle|^ar$|bullet|flak|sickle|xbow|gas|elec|polymer|crest|trib|art_/.test(id) ? 'metal' : /stone|flint|obsidian|crystal|keratin|chitin|charcoal|spark|gunpowder|paste|pick_s|axe_s|egg/.test(id) ? 'stone' : /wood|thatch|torch|spear|club|bow|arrow|st_box|st_bed|saddle/.test(id) ? 'wood' : 'cloth';
export class UI {
  constructor() {
    setTimeout(() => { // メニューとタッチボタンも絵文字をやめてピクトグラムに
      const set = (sel, k) => { const el = document.querySelector(sel); if (!el) return; const badge = el.querySelector('span'); el.innerHTML = pict(k); if (badge) el.append(badge); };
      set('[data-btn="whistle"]', 'whistle'); set('[data-ui="inv"]', 'inv'); set('[data-ui="skills"]', 'm_sk'); set('[data-ui="map"]', 'm_map'); set('[data-ui="scope"]','m_scope'); set('[data-ui="journal"]', 'm_note'); set('[data-ui="party"]', 'm_party'); set('[data-ui="menu"]', 'm_menu'); set('[data-ui="cam"]', 'b_cam');
      set('[data-btn="attack"]', 'b_atk'); set('[data-btn="use"]', 'stay'); set('[data-btn="jump"]', 'b_jump'); set('[data-btn="sprint"]', 'b_sprint'); set('[data-btn="crouch"]', 'b_crouch'); set('[data-btn="reload"]', 'b_reload'); set('[data-btn="rotate"]', 'b_rotate'); set('[data-btn="cam"]', 'b_cam'); set('[data-btn="grab"]', 'b_grab');
    }, 0);
    G.ui = this; G.drag = new DragInv(); this.open = null; // v12.2：長押しスライドでアイテム移動
    this.open = null; this.sel = null; this.tab = 'inv'; this.hudT = 0; this.floats = []; this.noteQ = []; this.chat = []; this.craftFilter = '';
    this.panel = $('#panel'); this.modal = $('#modal');
    { const P = this.panel; this.panelTouch = 0; // パネルに触れている指の数と、最後にスクロールした時刻
      P.addEventListener('touchstart', (e) => { this.panelTouch = e.touches.length; }, { passive: true });
      const tEnd = (e) => { this.panelTouch = Math.max(0, e.touches.length); this.scrollAt = performance.now(); }; P.addEventListener('touchend', tEnd, { passive: true }); P.addEventListener('touchcancel', tEnd, { passive: true });
      P.addEventListener('scroll', () => { this.scrollAt = performance.now(); }, { passive: true, capture: true });
      P.addEventListener('wheel', () => { this.scrollAt = performance.now(); }, { passive: true }); }
    this.panel.addEventListener('input', (e) => { if (e.target.id === 'engSearch') { this.engQ = e.target.value; const pos = e.target.selectionStart; this.render(); const i = $('#engSearch'); if (i) { i.focus(); i.setSelectionRange(pos, pos); } return; } if (e.target.id !== 'invSearch') return; this.q = e.target.value; const pos = e.target.selectionStart; this.render(); const i = $('#invSearch'); if (i) { i.focus(); i.setSelectionRange(pos, pos); } });
    // カーソルを合わせると詳細ウィンドウ
    // v11.6：説明のポップアップはマウスの時だけ（スマホでタップすると出たまま残り、恐竜に渡すボタンを隠していた）
    this.panel.addEventListener('mouseover', (e) => { if (G.input && (performance.now() - (G.input.lastTouch || 0) < 1500 || (G.input.touch && !G.input.mouse))) return this.hideTip(); const c = e.target.closest('.cell[data-u], .eqc.on'); if (!c) return this.hideTip(); this.showTip(c, e); });
    this.panel.addEventListener('mouseleave', () => this.hideTip()); this.panel.addEventListener('touchstart', () => this.hideTip(), { passive: true }); this.panel.addEventListener('click', () => { if (G.input && performance.now() - (G.input.lastTouch || 0) < 1500) this.hideTip(); });
    this.panel.addEventListener('mouseleave', () => this.hideTip());
    this.panel.addEventListener('click', (e) => this.onClick(e));
    this.panel.addEventListener('pointerover', (e) => { if (e.pointerType !== 'mouse') return; const t = e.target.closest('.egT'); const info = this.panel.querySelector('.egInfo'); if (!info) return; const id = t ? t.dataset.o : null; if (id === (this.engHover || null)) return; this.engHover = id; info.innerHTML = this.engInfo(id || this.engSel); this.engLinks(); });
    this.panel.addEventListener('dblclick', (e) => { const t = e.target.closest('.egT'); if (!t) return; const r = ENGRAMS.find(x => x.out === t.dataset.o); if (r && this.engState(r) === 'c' && G.player.learn(r.out)) { this.engFx = r.out; this.engSel = r.out; this.render(); } }); this.modal.addEventListener('click', (e) => this.onClick(e));
    $('#hotbar').addEventListener('click', (e) => { const s = e.target.closest('[data-hot]'); if (s) { G.player.sel = +s.dataset.hot; this.renderHotbar(true); } });
    document.querySelectorAll('[data-ui]').forEach(b => b.addEventListener('click', (e) => { e.stopPropagation(); if (b.dataset.ui === 'cam') { G.input && G.input.press.add('btn:cam'); return; } this.handleKeys({ [b.dataset.ui]: true }); }));
    // スマホ：どの画面からでも必ず戻れる「閉じる」ボタンと、端末の戻る操作
    { const mc = document.getElementById('mClose'); if (mc) mc.addEventListener('click', (e) => { e.stopPropagation(); this.closeAll(); }); }
    addEventListener('popstate', () => { if (this._ignorePop) { this._ignorePop = false; return; } if (this.open || !this.modal.classList.contains('hidden')) this.closeAll(true); });
    const mm = $('#minimap'); if (mm) { mm.addEventListener('click', (e) => { e.stopPropagation(); if (!(this.open && this.open.kind === 'map')) this.openPanel('map'); }); mm.addEventListener('touchstart', (e) => { e.stopPropagation(); }, { passive: true }); }
    this.buildHotbar(); this.setupChatHud();
  }
  // ---------- v9：チャット窓（ARK風のすりガラス＋シアンの細枠。左下に常に表示・古い行は消えていく） ----------
  setupChatHud() {
    const inp = $('#chatHud'), send = $('#chatSend'), x = $('#chatX'); if (!inp) return;
    inp.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); this.sendChatHud(); } else if (e.key === 'Escape') { e.preventDefault(); this.closeChatHud(); } });
    send && send.addEventListener('click', (e) => { e.stopPropagation(); this.sendChatHud(); }); x && x.addEventListener('click', (e) => { e.stopPropagation(); this.closeChatHud(); });
    const box = $('#chatBox'); box && box.addEventListener('touchstart', (e) => { if (box.classList.contains('open')) e.stopPropagation(); }, { passive: true });
    setInterval(() => this.fadeChat(), 1000);
  }
  openChatHud() { const box = $('#chatBox'), inp = $('#chatHud'); if (!box || !inp) return; box.classList.add('open'); $('#chatBar').classList.remove('hidden'); if (document.pointerLockElement) document.exitPointerLock(); G.input.uiBlock = true; this.chatOpen = true; this.renderChatHud(); setTimeout(() => inp.focus(), 30); }
  closeChatHud() { const box = $('#chatBox'), inp = $('#chatHud'); if (!box) return; box.classList.remove('open'); $('#chatBar').classList.add('hidden'); if (inp) inp.blur(); this.chatOpen = false; if (!this.open && this.modal.classList.contains('hidden')) G.input.uiBlock = false; this.fadeChat(); }
  sendChatHud() { const i = $('#chatHud'); if (!i) return; const m = i.value.trim().slice(0, 80); i.value = ''; if (!m) { this.closeChatHud(); return; } this.postChat(m); if (G.input.touch) this.closeChatHud(); }
  postChat(m) {
    if (G.net.room) G.net.db.push(G.net.rp('chat'), { n: G.player.name, m, t: G.net.now() });
    else { this.chatMsg({ n: G.player.name, m, t: Date.now() }); this.chatSys('（パーティーに入っていないので、自分にだけ表示されています）'); }
  }
  chatSys(m) { this.chatMsg({ n: '', m, t: Date.now(), sys: 1 }, true); }
  renderChatHud() {
    const el = $('#chatLines'); if (!el) return; const L = this.chat.slice(-(this.chatOpen ? 30 : 8));
    el.innerHTML = L.map(v => `<div class="cl${v.sys ? ' sys' : ''}" data-at="${v.at || 0}">${v.sys ? '' : `<b>${esc(v.n)}</b>`}<span>${esc(v.m)}</span></div>`).join(''); el.scrollTop = 1e9; this.fadeChat();
  }
  fadeChat() { const el = $('#chatLines'); if (!el) return; const now = performance.now(); for (const d of el.children) d.classList.toggle('old', !this.chatOpen && now - (+d.dataset.at || 0) > 25000); }
  // v10：赤ちゃんのお世話（育ての親だけ）
  babyWantText(c) { const b = c.baby; if (!b || !b.want) return null; return b.want === 'cuddle' ? '🤲 なでて' : b.want === 'walk' ? `🚶 お散歩したい（ついてこいで ${Math.min(40, Math.round(b.walk || 0))}/40m）` : `🍖 ${item(b.food || 'kib_b').n}が食べたい`; }
  careBaby(c) {
    const b = c.baby; if (!b || !b.want) return false; if (b.by && b.by !== G.code) { this.notify(`お世話できるのは育ての親（${G.game.nameOf(b.by)}）だけです`); return true; }
    if (b.want === 'cuddle') { G.cr.command(c, 'cuddle'); this.notify(`🤲 ${c.name} をなでた`); G.audio && G.audio.play('tame', 0.6); return true; }
    if (b.want === 'food' || b.want === 'kibble') { const p = G.player, want = b.food || null; const st = p.hot.map(u => p.inv.find(s => s.u === u)).find(s => s && (want ? s.id === want : item(s.id).kib));
      if (!st) { this.notify(`🍖 ${want ? item(want).n : 'キブル'}をホットバーに入れてから渡してね`); return true; }
      Inv.removeStack(p.inv, st.u, 1); G.cr.command(c, 'impFood', st.id); this.notify(`🍖 ${c.name} に${item(st.id).n}をあげた`); G.audio && G.audio.play('eat', 0.6); this.buildHotbar && this.buildHotbar(); return true; }
    return false;
  }
  // v9：急降下の速度線（騎乗中の本人の画面だけ）
  // v11：望遠鏡・双眼鏡でのぞいている時：丸い視界と、ねらった生き物の情報（種類・性別・レベル・体力・気絶値）
  scopeHud(p) {
    const o=$('#scopeO'),btn=$('[data-ui="scope"]'),on=!!p.scope;
    o.classList.toggle('on',on);
    document.body.classList.toggle('scoped',on);
    if(btn && btn.getAttribute('aria-pressed')!==String(on)){
      btn.setAttribute('aria-pressed',String(on));btn.dataset.text=on?'戻る':'望遠鏡';
    }
    if(!on){this.scopeAt=0;return}
    if(this.scopeAt>G.t && this.scopeAt-G.t<.12)return;
    this.scopeAt=G.t+.075;
    const it=p.quickScope?null:p.heldItem(),rng=it?.orng||300;
    const hit=observe(G.game.aimRay(),rng,G.game.areaOf(p.pos.x,p.pos.z),p);
    const el=$('#scopeInfo');
    if(!hit){
      el.innerHTML=`<div class="scopeHint">${esc(it?.n||'望遠鏡')}　×${p.scope}　${rng} m</div><small>中央の印を生き物に合わせる</small>`;
      return;
    }
    const {c,dist}=hit,s=SPECIES[c.sp],st=calcStats(c),hp=G.isHost?c.hp/(c.hpMax||st.hp):(c.hpPct??1),tor=G.isHost?c.tor/st.tor:(c.torPct??0),d=Math.round(dist);
    const tag = c.tamed ? `<b class="tm">${esc(G.game.nameOf(c.owner))}の${esc(c.name || s.n)}</b>` : c.alpha ? '<b class="al">アルファ</b>' : c.elite ? '<b class="el">✨エリート</b>' : '野生';
    const sex=c.sex==='M'?'<span class="m">♂ オス</span>':c.sex==='F'?'<span class="f">♀ メス</span>':'性別不明';
    el.innerHTML = `<div class="sn"><strong>${esc(s.n)}</strong> ${sex} <b>Lv ${c.lv}</b></div><div class="scopeMeta">${tag} · ${d} m　×${p.scope}</div><div class="sb"><label>体力</label><i><u style="width:${Math.round(clamp(hp, 0, 1) * 100)}%"></u></i><span>${Math.round(hp * (c.hpMax||st.hp))} / ${Math.round(c.hpMax||st.hp)}</span></div><div class="sb tor"><label>気絶値</label><i><u style="width:${Math.round(clamp(tor, 0, 1) * 100)}%"></u></i><span>${Math.round(tor * st.tor)} / ${Math.round(st.tor)}</span></div>`;
  }
  // v11：ダウン中の画面（残り秒数・蘇生の進み・あきらめるボタン）と、仲間を蘇生する時の表示
  downHud(p) {
    let o = $('#downO'); if (!o) { o = document.createElement('div'); o.id = 'downO'; o.innerHTML = `<div class="dt"></div><div class="dsub"></div><div class="dbar"><i></i></div><div class="dbtns"><button class="gu">🏳️ あきらめる（長押し）<i></i></button><span class="gc"><b>本当にあきらめますか？</b><button class="yes">あきらめる</button><button class="no">やめる</button></span></div>`; $('#hud') ? $('#hud').appendChild(o) : document.body.appendChild(o);
      const gu = o.querySelector('.gu'), gc = o.querySelector('.gc'); let t0 = 0, raf = 0, moved = false;
      const stop = () => { cancelAnimationFrame(raf); raf = 0; gu.querySelector('i').style.width = '0'; };
      const step = () => { const k = (performance.now() - t0) / 1500; gu.querySelector('i').style.width = Math.min(100, k * 100) + '%'; if (k >= 1) { stop(); G.player.giveUp(); return; } raf = requestAnimationFrame(step); };
      gu.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); t0 = performance.now(); moved = false; stop(); raf = requestAnimationFrame(step); });
      gu.addEventListener('pointerup', (e) => { e.stopPropagation(); const short = performance.now() - t0 < 400; stop(); if (short) gc.classList.add('on'); });
      gu.addEventListener('pointerleave', stop); gu.addEventListener('pointercancel', stop);
      o.querySelector('.yes').addEventListener('click', (e) => { e.stopPropagation(); gc.classList.remove('on'); G.player.giveUp(); });
      o.querySelector('.no').addEventListener('click', (e) => { e.stopPropagation(); gc.classList.remove('on'); }); }
    const d = p.downed; o.classList.toggle('on', !!d); document.body.classList.toggle('downed', !!d); if (!d) { o.querySelector('.gc').classList.remove('on'); }
    if (d) { const n = Object.keys(d.revs).length; o.querySelector('.dt').textContent = `🩸 ダウン中　残り ${Math.max(0, Math.ceil(d.t))} 秒`; o.querySelector('.dsub').textContent = n ? `💚 ${Object.keys(d.revs).map(k => G.game.nameOf(k)).join('・')} が蘇生中…${n >= 2 ? '（2人で1.5倍）' : ''}` : 'はって移動できる。仲間がそばで✋（E）長押しで蘇生（その間タイマー停止）'; o.querySelector('.dbar i').style.width = Math.round(d.prog * 100) + '%'; }
    const rt = G.game.revTgt, rp = $('#revP') || (() => { const e = document.createElement('div'); e.id = 'revP'; e.innerHTML = '<span></span><div class="dbar"><i></i></div>'; ($('#hud') || document.body).appendChild(e); return e; })();
    rp.classList.toggle('on', !!rt); if (rt) { const pr = rt.dn ? rt.dn[1] : 0; rp.querySelector('span').textContent = `💚 ${rt.name || ''} を蘇生：✋（E）を長押し${p.inv.some(q => q.id === 'medbrew') ? '（医療用ブリューで体力50%）' : ''}`; rp.querySelector('.dbar i').style.width = pr + '%'; }
  }
  gpsHud(p) { const el = $('#gpsHud'); if (!el) return; const on = Inv.count(p.inv, 'gps') > 0; el.style.display = on ? '' : 'none'; if (on) el.textContent = G.game.gpsText(); }
  speedFx(k) { const el = this._sfx || (this._sfx = $('#speedfx')); if (!el) return; const v = k < 0.05 ? 0 : Math.min(1, k); if (Math.abs((this._sfxV || 0) - v) < 0.03) return; this._sfxV = v; el.style.opacity = v.toFixed(2); }
  // ---------- v9：スポットピン ----------
  showPinMenu(at = null, fromMap = false) {
    if (!G.player || G.player.dead) return; at = at || G.pins.aimPoint(); if (!at) return; this.pinAt = at;
    const own = G.pins.ownNear(at.x, at.z, fromMap ? 30 : 8), mine = G.pins.mine().length, d = Math.round(Math.hypot(at.x - G.player.pos.x, at.z - G.player.pos.z));
    const L = Object.entries(PIN).map(([k, v]) => ({ ic: v.ic, n: v.n, cls: 'pin_' + k, attr: `data-a="pin" data-k="${k}"` }));
    if (own) L.push({ ic: '🗑️', n: 'このピンを消す', attr: `data-a="pin" data-k="del" data-id="${own}"` }); else if (mine) L.push({ ic: '🧹', n: `自分のピンを全部消す（${mine}）`, attr: `data-a="pin" data-k="delAll"` });
    const h = this.wheelHtml('📍 ピン', `${fromMap ? '地図の場所' : '照準の先'} ${d}m${at.lb ? `<br>${esc(at.lb)}` : ''}`, L);
    this.modalHtml(`<div class="arkWheelBox">${h}<p class="sub">仲間全員の画面に光る柱が出ます（8分で消える・1人5本まで）　PC：B／中クリック</p><button data-a="modalClose" class="mini">閉じる</button></div>`); this.modal.firstChild.classList.add('wheelModal');
  }
  // ---------- 通知 ----------
  levelBanner(lv) { const b = $('#lvBanner'); if (!b) return; b.innerHTML = `<div class="lvb1">LEVEL UP!</div><div class="lvb2">レベル ${lv}</div><div class="lvb3">⭐ で能力を割り振り・スキルボードで新しいアイテムを習得</div>`; b.classList.remove('hidden', 'go'); void b.offsetWidth; b.classList.add('go'); clearTimeout(this._lvbT); this._lvbT = setTimeout(() => b.classList.add('hidden'), 4200); }
  notify(msg, type = '') {
    if (!type) type = /倒した|撃破|討伐|死んだ|やられた/.test(msg) ? 'kill' : /テイム|懐い|仲間になった|孵化/.test(msg) ? 'tame' : /レベル|Lv ?\d|習得/.test(msg) ? 'lvl' : '';
    const box = $('#notes'); const d = document.createElement('div'); d.className = 'note ' + type; d.textContent = msg; box.prepend(d);
    while (box.children.length > 4) box.lastChild.remove(); setTimeout(() => d.classList.add('fade'), type === 'lv' ? 6000 : 3800); setTimeout(() => d.remove(), type === 'lv' ? 7000 : 4800);
  }
  // 採取ログ：枠なし・アイコン＋個数＋名前（最大4行、2.5秒でなめらかに消える）
  pickup(id, q) {
    const it = item(id), box = $('#pickups'), fill = (el) => { el.innerHTML = `${iconHTML(id)}<b>+${el.dataset.q}</b><span>${esc(it.n)}</span>`; }, life = (el) => { clearTimeout(el._t); clearTimeout(el._f); el.classList.remove('out'); el._f = setTimeout(() => el.classList.add('out'), 2100); el._t = setTimeout(() => el.remove(), 2700); };
    const ex = [...box.children].find(x => x.dataset.id === id); if (ex) { ex.dataset.q = +ex.dataset.q + q; fill(ex); life(ex); return; }
    const d = document.createElement('div'); d.dataset.id = id; d.dataset.q = q; fill(d); box.append(d); while (box.children.length > 4) box.firstChild.remove(); life(d);
  }
  pickupMany(items, who) { for (const i of items) this.pickup(i.id, i.q); }
  // v12：威嚇の画面演出：狙われた方向のふちが赤く光る／近くの大型の咆哮で画面がぶれる（音を消していても分かる）
  warnFlash(rel) { const el = $('#warnFlash'); if (!el) return; el.style.setProperty('--cx', (50 + Math.sin(rel) * 22).toFixed(1) + '%'); el.style.setProperty('--cy', (50 + Math.cos(rel) * 22).toFixed(1) + '%'); el.classList.remove('on'); void el.offsetWidth; el.classList.add('on'); }
  roarBlur(k = 1) { const el = $('#roarBlur'); if (!el) return; el.style.setProperty('--k', clamp(k, 0.2, 1).toFixed(2)); el.classList.remove('on'); void el.offsetWidth; el.classList.add('on'); }
  hurtFlash() { const h = $('#hurt'); h.style.opacity = 0.55; clearTimeout(this._ht); this._ht = setTimeout(() => h.style.opacity = 0, 160); }
  blur() { const b = $('#blur'); b.classList.add('fxOn'); b.style.opacity = 1; clearTimeout(this._bt); this._bt = setTimeout(() => { b.style.opacity = 0; setTimeout(() => { if (b.style.opacity === '0') b.classList.remove('fxOn'); }, 1600); }, 2500); }
  floatText(pos, v, col) { const d = document.createElement('div'); d.className = 'float'; d.textContent = v; d.style.color = col; $('#floats').appendChild(d); this.floats.push({ d, x: pos.x, y: pos.y, z: pos.z, t: 0 }); }
  // ---------- キー ----------
  handleKeys(k) {
    if (!k) return; const p = G.player; if (!G.started) return;
    if (k.scope) {
      if(p && !this.open && !this.chatOpen && this.modal.classList.contains('hidden')) p.toggleScope();
      return;
    }
    if(p?.scope && (k.menu||k.inv||k.map||k.journal||k.party||k.skills||k.tp||k.chat)){
      p.closeScope();
      if(k.menu)return;
    }
    if (k.menu) { if (this.open) this.close(); else this.openPanel('menu'); return; }
    if (p && p.dead) return;
    if (k.inv) { if (this.open && this.open.kind === 'inv') this.close(); else this.openPanel('inv'); }
    if (k.map) { if (this.open && this.open.kind === 'map') this.close(); else this.openPanel('map'); }
    if (k.journal) { if (this.open && this.open.kind === 'journal') this.close(); else this.openPanel('journal'); }
    if (k.party) { if (this.open && this.open.kind === 'party') this.close(); else this.openPanel('party'); }
    if (k.tp) { if (!this.modal.classList.contains('hidden') && this.modal.querySelector('.tpNums')) { this.modal.classList.add('hidden'); G.input.uiBlock = false; } else { if (this.open) this.close(); this.showTpNav(); } } // v11.8：🌀テレポート
    if (!this.open && this.modal.classList.contains('hidden')) { if (k.whistle) this.showWhistle(); if (k.nv) G.player.toggleNV(); if (k.wStay) G.game.whistle('stay'); if (k.wAttack) G.game.whistle('attack'); }
    if (k.skills) { if (this.open && this.open.kind === 'inv' && (this.tab === 'eng' || this.tab === 'stat')) this.close(); else this.openPanel('inv', { tab: G.player.pts > 0 ? 'stat' : 'eng' }); }
    if (k.chat && !this.open) { if (this.chatOpen) this.closeChatHud(); else this.openChatHud(); } // v9：画面の左下のチャット窓
    if (k.pin && this.modal.classList.contains('hidden')) { if (this.open && this.open.kind === 'map') { this.notify('地図の上をタップすると、その場所にピンを置けます'); } else if (!this.open) this.showPinMenu(); }
  }
  openPanel(kind, data = {}) {
    if (G.player && G.player.downed && ['inv', 'creature'].includes(kind)) { this.notify('ダウン中は持ち物を開けません'); return; } // v11
    this._wasOpen = !!this.open; this.open = { kind, ...data }; document.body.classList.add('panelOpen'); if (!this._hist) { try { history.pushState({ p: 1 }, ''); this._hist = true; } catch { } } this.sel = null; if (kind === 'inv' && !data.keepTab) this.tab = data.tab || 'inv';
    this.panel.classList.remove('hidden'); G.input.uiBlock = true; if (document.pointerLockElement) document.exitPointerLock();
    this.render(); G.audio && G.audio.play(this._wasOpen ? 'tab' : 'uiOpen');
  }
  closeAll(fromBack = false) { this._fromBack = fromBack; if (!this.modal.classList.contains('hidden') && !this.open) { this.modal.classList.add('hidden'); this.modal.innerHTML = ''; document.body.classList.remove('panelOpen'); } else this.close(); this._fromBack = false; }
  close() { this.hideTip(); if (this.open) G.audio && G.audio.play('uiClose'); document.body.classList.remove('panelOpen'); if (this._hist && !this._fromBack) { this._hist = false; this._ignorePop = true; try { history.back(); } catch { } } this._hist = false; this.open = null; this.panel.classList.add('hidden'); this.panel.innerHTML = ''; this.modal.classList.add('hidden'); G.input.uiBlock = false; this.sel = null; }
  // 選んでいるアイテムの素材に合わせた音
  itemSnd(v = 1) { if (!G.audio) return; const st = this.selStack ? this.selStack() : null; G.audio.play('item', v, 1, { mat: itemMat(st && st.id) }); }
  openTaming(c) {
    const S = SPECIES[c.sp]; if (S && S.wyvern) { // ワイバーンは直接テイムできない：メスならミルクを搾れる
      this.modalHtml(`<h3>${esc(G.cr.label(c))}</h3><p>ワイバーンは気絶させてもテイムできません。<br>巣から受精卵を奪い、80〜90℃で孵して育てましょう。</p>${c.sex === 'F' ? `<p>${c.milked ? 'このメスからはもう搾りました。' : 'メスなので、ワイバーンミルクを搾れます（2〜4個）。'}</p>` : '<p>オスなのでミルクは搾れません。</p>'}<div class="mrow" style="justify-content:center">${c.sex === 'F' && !c.milked ? `<button data-m="milk" data-id="${c.id}" class="primary">ミルクを搾る</button>` : ''}<button data-m="close">閉じる</button></div>`);
      this.modal.querySelectorAll('[data-m]').forEach(b => b.onclick = () => { if (b.dataset.m === 'milk') G.net.ev({ t: 'milk', id: b.dataset.id, from: G.code }, (e) => G.cr.milkWyvern(e.id, e.from)); this.modal.classList.add('hidden'); this.modal.innerHTML = ''; G.input.uiBlock = false; });
      return; }
    this.openPanel('inv', { cont: { k: 'tame', id: c.id }, tab: 'cont' }); }
  openCreature(c) { this.openPanel('creature', { id: c.id }); }
  openStruct(id) { const s = G.build.st.get(id); if (!s) return; if (CONTAINER[s.t]) this.openPanel('inv', { cont: { k: 'st', id }, tab: 'cont' }); else this.openPanel('struct', { id }); }
  openDrop(id) { this.openPanel('inv', { cont: { k: 'drop', id }, tab: 'cont' }); }
  openObelisk(o) { this.openPanel('obelisk', { ob: o.id }); }
  showNote(nt) { this.modalHtml(`<div class="noteTxt"><h2>📜 ${esc(nt.t)}</h2><div class="by">${esc(nt.by)}</div><p>${esc(nt.txt)}</p><div class="sub">エクスプローラーノート ${G.player.notes.size}/${NOTES.length}</div><button data-a="modalClose">閉じる</button></div>`); }
  modalHtml(h) { this.modal.innerHTML = `<div class="modalBox">${h}</div>`; this.modal.classList.remove('hidden'); G.input.uiBlock = true; if (document.pointerLockElement) document.exitPointerLock(); }
  showDeath(msg) { this.close(); this.modalHtml(`<h2 class="dead">☠️ ${esc(msg)}</h2><p>持ち物はすべて（装備も含めて）遺体バッグとしてその場に落ちました。<b style="color:#5f8">緑の光の柱</b>が目印です。たどり着いて拾えば全部取り戻せます（30分で消滅）。レベルと習得済みエングラムは引き継がれます。</p><button data-a="spawnSel">リスポーン地点を選ぶ</button>`); }
  // 口笛メニュー（ARK風の一斉命令）
  // 円形の命令ホイール（ARK風）
  wheelHtml(title, sub, opts) {
    const n = opts.length; let h = `<div class="wheel"><div class="wring"></div><div class="wcenter"><b>${title}</b><small>${sub}</small></div>`;
    opts.forEach((o, i) => { const a = i / n * Math.PI * 2; h += `<button class="wopt${o.on ? ' on' : ''}${o.cls ? ' ' + o.cls : ''}" style="left:${(50 + Math.sin(a) * 37).toFixed(1)}%;top:${(50 - Math.cos(a) * 37).toFixed(1)}%" ${o.attr}>${PICT_KEYS.has(o.ic) ? pict(o.ic) : `<span>${o.ic}</span>`}<em>${o.n}</em></button>`; });
    return h + `</div>`;
  }
  showWhistle(tg = null) {
    const B = [['follow', 'follow', 'ついてこい'], ['stay', 'stay', '待機'], ['attack', 'attack', tg ? `${SPECIES[tg.sp].n}を攻撃` : '攻撃しろ'], ['wander', 'wander', 'うろつけ'], ['aggressive', 'aggressive', '攻撃的'], ['neutral', 'neutral', '中立'], ['passive', 'passive', '受動']];
    const h = this.wheelHtml('口笛', tg ? `ねらい：${esc(SPECIES[tg.sp].n)} Lv${tg.lv}<br>${Math.round(Math.hypot(tg.x - G.player.pos.x, tg.z - G.player.pos.z))}m先` : '120m以内の仲間全員', B.map(([c, ic, n]) => ({ ic, n, on: tg && c === 'attack', attr: `data-a="whistle" data-c="${c}"` })));
    this.modalHtml(`<div class="arkWheelBox">${h}<p class="sub">T／📣を短く押す＝ねらった自分の恐竜を呼ぶ（野生をねらえば仲間が攻撃）・長押し＝命令ホイール／遠くの自分の恐竜をねらって ✋／E＝呼んで乗る／PC：H＝待機／U＝攻撃／X＝このホイール</p><button data-a="modalClose" class="mini">閉じる</button></div>`); this.modal.firstChild.classList.add('wheelModal');
  }
  // v11：遠くの1体への個別の命令ホイール（T／📣の長押し）
  showRemoteWheel(c) {
    const s = SPECIES[c.sp]; const o = (ic, n, c2, v, on) => ({ ic, n, on, attr: `data-a="wh1" data-rm="1" data-id="${c.id}" data-c="${c2}"${v != null ? ` data-v="${v}"` : ''}` });
    const L = [o('follow', 'こっちに来い', 'follow', null, c.cmd === 'follow')]; if (s.ride && !c.baby) L.push(o('ride', '呼んで乗る', 'callRide'));
    L.push(o('stay', 'ここで待て', 'stay', null, c.cmd === 'stay'), o('wander', 'うろつく', 'wander', null, c.cmd === 'wander'));
    if (!c.baby) L.push(o('attack', 'そばの敵を攻撃', 'atkNear'));
    L.push(o('passive', '受動', 'aggr', 'passive', c.aggr === 'passive'), o('neutral', '中立', 'aggr', 'neutral', c.aggr === 'neutral'), o('aggressive', '攻撃的', 'aggr', 'aggressive', c.aggr === 'aggressive'));
    const d = Math.round(Math.hypot(c.x - G.player.pos.x, c.z - G.player.pos.z));
    const h = this.wheelHtml(`📣 ${esc(c.name || s.n)}`, `${s.n} Lv${c.lv}<br>${d}m先`, L);
    this.modalHtml(`<div class="arkWheelBox">${h}<p class="sub">ねらった1体だけに命令（T／📣：短く押す＝こっちに来い・長押し＝このホイール／✋・E＝呼んで乗る）</p><button data-a="modalClose" class="mini">閉じる</button></div>`); this.modal.firstChild.classList.add('wheelModal');
  }
  // 自分の恐竜を調べたとき：ARKの長押しメニューのような命令ホイール
  showDinoWheel(c) {
    const s = SPECIES[c.sp]; const o = (ic, n, c2, v, on, cls) => ({ ic, n, on, cls, attr: `data-a="wh1" data-id="${c.id}" data-c="${c2}"${v != null ? ` data-v="${v}"` : ''}` });
    const L = [];
    if (s.ride && !c.baby) L.push(o('ride', '乗る', 'ride'));
    L.push(o('follow', 'ついてこい', 'follow', null, c.cmd === 'follow'), o('stay', 'ここで待て', 'stay', null, c.cmd === 'stay'), o('wander', 'うろつく', 'wander', null, c.cmd === 'wander'));
    if (!c.baby) L.push(o('attack', '近くの敵を攻撃', 'atkNear')); // v9：個体ごとの攻撃命令
    L.push(o('passive', '受動', 'aggr', 'passive', c.aggr === 'passive'), o('neutral', '中立', 'aggr', 'neutral', c.aggr === 'neutral'), o('aggressive', '攻撃的', 'aggr', 'aggressive', c.aggr === 'aggressive'));
    L.push(o('inv', '持ち物', 'inv'), o('stats', `能力値${(c.pend || 0) > 0 ? ' +' + c.pend : ''}`, 'stat', null, false, (c.pend || 0) > 0 ? 'hot' : ''), o('name', '名前', 'name'));
    if (!c.baby) L.push(o('mate', `交配${c.mate ? 'ON' : 'OFF'}`, 'mate', String(!c.mate), c.mate));
    if (c.owner === G.code) L.push(o('m_party', `トライブ共有${c.shared ? 'ON' : 'OFF'}`, 'shared', String(!c.shared), !!c.shared)); // ONにすると、自分がいなくても仲間が遊んでいる間は出てくる（拠点の防衛・誰でも乗れる）
    if (ABIL[c.sp] && ABIL[c.sp].shoulder && !c.baby) L.push(o('stay', c.cmd === 'shoulder' ? '肩から降ろす' : '肩に乗せる', c.cmd === 'shoulder' ? 'follow' : 'shoulder', null, c.cmd === 'shoulder')); // v8：肩乗せ
    if (c.baby && c.baby.want === 'cuddle') L.push(o('cuddle', 'なでる', 'care', null, true, 'hot')); if (c.baby && (c.baby.want === 'food' || c.baby.want === 'kibble')) L.push(o('kibble', `${item(c.baby.food || 'kib_b').n}をあげる`, 'care', null, true, 'hot')); // v10：お世話
    const st = calcStats(c), hp = G.isHost ? c.hp / st.hp : (c.hpPct ?? c.hp / st.hp);
    const h = this.wheelHtml(esc(c.name || s.n), `${s.n} Lv${c.lv}<br>❤️${Math.round(hp * 100)}%　🍖${Math.round(c.fd / st.fd * 100)}%${c.baby ? `<br>${growthStage(c).n} ${Math.floor(c.baby.mat * 100)}%　💗${Math.round(c.baby.imp * 100)}%<br>${this.babyWantText(c) || `次のおねだりまで ${fmtT(Math.max(0, c.baby.impT || 0))}`}` : ''}`, L);
    this.modalHtml(`<div class="arkWheelBox">${h}<p class="sub">中央の外をタップで閉じる</p><button data-a="modalClose" class="mini">閉じる</button></div>`); this.modal.firstChild.classList.add('wheelModal');
  }
  // テイム成功：名前をつける（ARK風）
  showNameTame(id, spn) {
    if (!G.started) return; this.nameTameId = id;
    this.modalHtml(`<h2>🎉 テイム成功！</h2><p>${esc(spn)} に名前をつけよう</p><div class="row"><input id="tameNameIn" maxlength="16" value="${esc(spn)}" autocomplete="off"></div><div class="row"><button data-a="tameNameOk" class="big">決定</button><button data-a="modalClose" class="mini">あとで</button></div>`);
    setTimeout(() => { const i = $('#tameNameIn'); if (i) { i.focus(); i.select(); i.onkeydown = (e) => { if (e.key === 'Enter') this.onClick({ target: $('[data-a="tameNameOk"]') }); e.stopPropagation(); }; } }, 50);
  }
  // v7.2：目覚める場所は「地図の上のどこか」を番号つきで見せる（一覧の番号と地図の番号が同じ）
  showSpawn(first) {
    const W = G.world; let h = `<h2>${first ? '島のどこで目覚める？' : 'どこで目覚める？'}</h2><div class="spawnWrap"><div class="spawnMap"><canvas id="spawnC" width="480" height="480"></canvas><div class="smLeg"><span><i class="d1"></i>やさしい</span><span><i class="d2"></i>ふつう</span><span><i class="d3"></i>むずかしい</span><span><i class="d4"></i>とてもむずかしい</span><span><i class="bd"></i>ベッド・寝袋</span></div></div><div class="spawnList">`;
    const DF = [null, ['やさしい', '#7fd87f', '草食恐竜が多く、大型の肉食恐竜は近寄らない'], ['ふつう', '#e0d060', 'ラプトルなどの小型の肉食恐竜が出る'], ['むずかしい', '#f09040', '肉食恐竜の縄張り。目覚めた直後に襲われることも'], ['とてもむずかしい', '#ff5050', '肉食恐竜の巣窟。リスポーン狩りに注意']];
    const marks = [];
    W.spawns.forEach((s, i) => { const d = DF[s.diff || 1]; marks.push({ key: 'r' + i, x: s.x, z: s.z, n: String(i + 1), col: d[1] });
      h += `<button data-a="spawn" data-i="r${i}" class="spw" data-mk="r${i}"><b><span class="snum" style="background:${d[1]}">${i + 1}</span>${esc(s.n)}</b><span class="dif" style="color:${d[1]}">${'★'.repeat(s.diff || 1)}${'☆'.repeat(4 - (s.diff || 1))} ${d[0]}</span><small>${d[2]}</small></button>`; });
    let bi = 0; for (const [id, s] of G.build.st) if (s.t === 'bed' || s.t === 'bag') { const left = s.t === 'bag' ? (s.uses ?? 3) : null; bi++; marks.push({ key: id, x: s.x, z: s.z, n: 'B' + bi, col: '#ffd36a', bed: true });
      h += `<button data-a="spawn" data-i="${id}" class="bed spw" data-mk="${id}"><b><span class="snum bed">B${bi}</span>${esc(s.name || structName(s.t))}</b><small>${left != null ? `あと${left}回使うと壊れる` : '何度でも使える'}</small></button>`; }
    h += `</div></div>${first ? '<p class="sub">★が多いほど危険です。最初は「やさしい」海岸がおすすめ。素手で木を叩いて「わら」と「木材」、茂みでEを押して「繊維」と「ベリー」を集めよう。</p>' : '<p class="sub">持ち物は倒れた場所のバッグ（緑の光）に残っています。</p>'}`;
    this.modalHtml(h); this.spawnMarks = marks; this.spawnHi = null;
    const box = this.modal.querySelector('.spawnList'); if (box) { const hi = (e) => { const b = e.target.closest('[data-mk]'); this.spawnHi = b ? b.dataset.mk : null; this.drawSpawnMap(); }; box.addEventListener('pointerover', hi); box.addEventListener('focusin', hi); box.addEventListener('touchstart', hi, { passive: true }); }
    const cv = this.modal.querySelector('#spawnC'); if (cv) cv.addEventListener('click', (e) => { const SH = this.spawnSH(), r = cv.getBoundingClientRect(), S = cv.width, sc = S / (SH * 2), mx = (e.clientX - r.left) / r.width * S, my = (e.clientY - r.top) / r.height * S; let best = null, bd = 26;
      for (const m of this.spawnMarks) { const d = Math.hypot((m.x + SH) * sc - mx, (m.z + SH) * sc - my); if (d < bd) { bd = d; best = m; } }
      if (best) { this.spawnHi = best.key; this.drawSpawnMap(); const b = this.modal.querySelector(`[data-mk="${best.key}"]`); if (b) { b.scrollIntoView({ block: 'nearest' }); b.classList.add('pick'); setTimeout(() => b.classList.remove('pick'), 900); } } });
    const step = () => { if (!this.modal.querySelector('#spawnC')) return; const more = this.mapBlocks == null || this.mapBlocks.length > 0; this.mapCanvas(); this.drawSpawnMap(); if (more) requestAnimationFrame(step); }; step(); // 地図は少しずつ描き上がる
  }
  // v11：目覚める場所の地図は、外側の島にベッドがなければ本島のまわりだけを大きく映す
  spawnSH() { const M = MAIN_HALF * 1.12; return (this.spawnMarks || []).some(m => Math.abs(m.x) > M * 0.95 || Math.abs(m.z) > M * 0.95) ? HALF : M; }
  drawSpawnMap() {
    const cv = this.modal.querySelector('#spawnC'); if (!cv || !this.spawnMarks) return; const ctx = cv.getContext('2d'), S = cv.width, SH = this.spawnSH(), sc = S / (SH * 2);
    if (this.mapCv) { const ms = this.mapCv.width, k = ms / (HALF * 2), sx0 = (HALF - SH) * k, sw = SH * 2 * k; ctx.drawImage(this.mapCv, sx0, sx0, sw, sw, 0, 0, S, S); }
    ctx.font = 'bold 15px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (const m of this.spawnMarks) { const x = (m.x + SH) * sc, y = (m.z + SH) * sc, hi = m.key === this.spawnHi, r = hi ? 22 : 16;
      if (hi) { ctx.beginPath(); ctx.arc(x, y, r + 7, 0, Math.PI * 2); ctx.strokeStyle = 'rgba(255,255,255,.85)'; ctx.lineWidth = 2; ctx.stroke(); }
      ctx.beginPath(); if (m.bed) ctx.rect(x - r, y - r, r * 2, r * 2); else ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fillStyle = m.col; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = '#0b1a20'; ctx.stroke();
      ctx.fillStyle = '#0b1a20'; ctx.font = `bold ${m.n.length > 1 ? 15 : 20}px sans-serif`; ctx.fillText(m.n, x, y + 1); }
    ctx.fillStyle = 'rgba(230,250,255,.9)'; ctx.font = 'bold 18px sans-serif'; ctx.fillText('北', S / 2, 14);
  }
  showEnding() {
    const nt = NOTES.find(n => n.id === 20);
    this.modalHtml(`<div class="noteTxt ending"><h2>🌸 揺籃の開花</h2><p>${esc(nt.txt)}</p><p class="sub">炎竜ヴォルカノスを討伐した。島そのものが、生命を運ぶ巨大な種子だった――。<br>おめでとう、サバイバー。冒険はまだ続けられます。</p><button data-a="modalClose">島へ戻る</button></div>`);
  }
  // ---------- クリック ----------
  onClick(e) {
    const b = e.target.closest('[data-a]'); const cell = e.target.closest('.cell[data-u]');
    if (cell && !b) { const src = cell.dataset.src; this.sel && this.sel.u === cell.dataset.u && this.sel.src === src ? (this.itemSnd(), this.quickMove()) : (this.sel = { u: cell.dataset.u, src }, this.itemSnd(0.6)); this.render(); return; }
    if (!b) { if (e.target === this.modal || (e.target.classList && e.target.classList.contains('arkWheelBox'))) { if (this.modal.querySelector('.wheel')) { this.modal.classList.add('hidden'); if (!this.open) G.input.uiBlock = false; } } return; }
    const a = b.dataset.a, d = b.dataset, p = G.player, o = this.open;
    if (['move', 'moveAll', 'takeAll', 'takeType', 'moveN', 'hot', 'drop', 'unequip', 'use', 'feed', 'feedId', 'sort'].includes(a)) this.itemSnd(); else if (a === 'tab') G.audio && G.audio.play('tab'); else if (a !== 'close' && a !== 'craft') G.audio && G.audio.play('click');
    const cont = o && o.cont;
    switch (a) {
      case 'close': this.close(); return;
      case 'modalClose': this.modal.classList.add('hidden'); if (!this.open) G.input.uiBlock = false; return;
      case 'wh1': { const c = G.cr.get(d.id); this.modal.classList.add('hidden'); if (!this.open) G.input.uiBlock = false; if (!c) return; if (d.rm) G.game.cmdFx(c, { follow: 'ついてこい', stay: '待て', wander: 'うろつけ', atkNear: '攻撃！', aggr: { passive: '受動', neutral: '中立', aggressive: '攻撃的' }[d.v] }[d.c] || '');
        if (d.c === 'callRide') { G.game.callRide(c); return; }
        if (d.c === 'ride') G.cr.tryMount(c); else if (d.c === 'inv') this.openPanel('inv', { cont: { k: 'dino', id: c.id }, tab: 'cont' }); else if (d.c === 'stat') this.openCreature(c);
        else if (d.c === 'name') { const n = prompt('名前を入力', c.name); if (n != null) G.cr.command(c, 'name', n); }
        else if (d.c === 'care') { this.careBaby(c); return; }
        else if (d.c === 'atkNear') { // v9：プレイヤーの近く（35m）で、こちらを狙っている／好戦的な野生の生き物のうち一番近いもの
          const pp = d.rm ? { x: c.x, z: c.z } : G.player.pos; let best = null, bd = d.rm ? 45 : 35; // v11.6：遠くの1体への命令は、その恐竜のまわりの敵 for (const o of G.cr.list.values()) { if (o.tamed || o.dead || o.ko || o.boss) continue; const S = SPECIES[o.sp], q = Math.hypot(o.x - pp.x, o.z - pp.z); if ((S.temper === 'aggressive' || S.temper === 'territorial' || (o.target && o.target.id === G.code)) && q < bd) { bd = q; best = o; } }
          if (!best) { this.notify('⚔️ 近く（35m）に攻撃する相手がいない'); return; } G.cr.command(c, 'attack', best.id); this.notify(`${c.name}：${SPECIES[best.sp].n}（Lv${best.lv}）を攻撃！`); return; }
        else if (d.c === 'aggr' || d.c === 'mate') G.cr.command(c, d.c, d.v === 'true' ? true : d.v === 'false' ? false : d.v); else G.cr.command(c, d.c);
        if (['follow', 'stay', 'wander', 'aggr', 'shoulder'].includes(d.c)) this.notify(`${c.name}：${{ follow: 'ついてこい', stay: '待機', wander: 'うろつく', shoulder: '肩に乗った（寒さ・暑さに強くなる）' }[d.c] || { passive: '受動', neutral: '中立', aggressive: '攻撃的' }[d.v]}`);
        return; }
      case 'whistle': this.modal.classList.add('hidden'); if (!this.open) G.input.uiBlock = false; G.game.whistle(d.c, true); return;
      case 'care': { const c = G.cr.get(this.open && this.open.id); if (c) { this.careBaby(c); setTimeout(() => this.render(), 300); } return; }
      case 'pin': this.modal.classList.add('hidden'); if (!this.open) G.input.uiBlock = false; if (d.k === 'del') G.pins.remove(d.id); else if (d.k === 'delAll') G.pins.removeMine(); else G.pins.place(d.k, this.pinAt); if (this.open && this.open.kind === 'map') this.drawMap(); return;
      case 'tameNameOk': { const v = ($('#tameNameIn') || {}).value || ''; const id = this.nameTameId; if (id && v.trim()) G.net.ev({ t: 'cmd', id, cmd: 'name', val: v.trim().slice(0, 16), from: G.code }, (e) => G.cr.applyCmd(e)); this.modal.classList.add('hidden'); if (!this.open) G.input.uiBlock = false; if (v.trim()) this.notify(`🦖 「${v.trim().slice(0, 16)}」と名付けた`); return; }
      case 'tab': this.tab = d.t; this.sel = null; break;
      case 'goPanel': this.openPanel(d.k); return;
      case 'engF': this.engF = d.f; break;
      case 'engOnly': this.engTab = this.engTab === 'can' ? 'all' : 'can'; break;
      case 'engTab': this.engTab = d.t; break;
      case 'mapZoom': this.mapZ = this.mapZ === 2 ? 1 : 2; break;
      case 'travelGo': this.modal.classList.add('hidden'); G.input.uiBlock = false; G.game.fastTravel(d.s, d.d, this.tpSize || 0); return;
      case 'tekGo': if (cont) G.game.tekTeleport(cont.id, d.d, this.tpSize || 0); return;
      case 'tpSize': this.tpSize = +d.d || 0; if (d.m === 'nav') { this.showTpNav(); return; } break; // v11.3：転送の範囲（小・中・大）
      case 'keys': this.close(); this.showKeys(); return;
      case 'tpNav': { const t = this.tpNav || (this.tpNav = { i: 0, d: 'e' }); if (d.i != null) t.i = +d.i; if (d.d) t.d = d.d; this.showTpNav(); return; }
      case 'tpNavGo': { const t = this.tpNav || { i: 0, d: 'e' }; this.modal.classList.add('hidden'); G.input.uiBlock = false; G.game.navTp(t.i, t.d, this.tpSize ?? 1); return; }
      case 'obTp': { const o = this.open || {}; const pos = o.beacon ? G.game.beacons()[0] : G.world.obelisks.find(x => x.id === o.ob); if (!pos || Math.hypot(pos.x - p.pos.x, pos.z - p.pos.z) > 40) { this.notify('オベリスク（ビーコン）のそばで使ってください'); return; } this.close(); G.game.obTravel(pos, d.d, this.tpSize || 0); return; }
      case 'rename': { const id = (cont && cont.id) || (this.open && this.open.id), v = ($('#renIn') || {}).value; const s2 = G.build.st.get(id); if (!s2 || !v) break; const nm = v.trim().slice(0, 16); if (!nm) break; G.game.netStructUpdate(id, { name: nm }); this.notify(`名前を「${nm}」にした`); break; }
      case 'use': { const s = this.selStack(); if (!s) break; const it = item(s.id), bp = it.bp || (s.x && s.x.bp); if (bp) { for (const o of bp) p.eng.add(o); Inv.removeStack(p.inv, s.u, 1); this.notify(`設計図を使った：${bp.map(o => item(o).n).join('・')}を作れるようになった`, 'lv'); G.audio && G.audio.play('unlock'); } else if (it.cat === 'armor') p.equip(s.u); else if (it.cat === 'food') p.consume(s); else if (it.cat === 'water') { if (s.d > 0.05) { s.d = Math.max(0, s.d - 0.25); p.wa = Math.min(p.maxWa, p.wa + 25); } } break; }
      case 'hot': { const s = this.selStack(); if (s && this.sel.src === 'p') p.setHot(+d.i, s.u); this.renderHotbar(true); break; }
      case 'drop': { const s = this.selStack(); if (s && this.sel.src === 'p') { p.drop(s.u, d.all ? null : 1); if (!p.inv.find(x => x.u === s.u)) this.sel = null; } break; }
      case 'unequip': p.unequip(d.s); break;
      case 'move': this.quickMove(d.all ? null : 1); break;
      case 'moveAll': this.moveAll(); break;
      case 'takeAll': this.takeAll(); break;
      case 'takeType': this.moveType(d.id || (this.selStack() || {}).id, d.dir === 'in' ? 'in' : 'out'); break; /* v11：1つの種類だけ出し入れ */
      case 'moveN': this.quickMove(+d.n); break;
      case 'sort': Inv.sortInv(p.inv); break;
      case 'lockT': this.lockOpen = !this.lockOpen; this.render(); return;
      case 'craft': { const r = RECIPES[+d.r]; const n = d.n === 'max' ? 999 : +d.n; if (cont && cont.k === 'st') { const s = G.build.st.get(cont.id); if (!s) break; this.stationCraft(cont.id, s, +d.r, n); } else p.craft(r, n); break; }
      case 'craftCancel': { if (cont && cont.k === 'st') G.net.ev({ t: 'craftCancel', id: cont.id, k: +d.k, from: G.code }, (e) => G.build.hostCraftCancel(e)); else { const k = +d.k, q = p.queue[k]; if (q) { p.queue.splice(k, 1); for (const [id, c] of Object.entries(q.r.req)) p.give(id, c); } } break; }
      case 'learn': if (p.learn(d.o)) { this.engFx = d.o; this.engSel = d.o; } break;
      case 'engSel': if (this.engSel === d.o && this._engTap && performance.now() - this._engTap < 380 && this.engState(ENGRAMS.find(r => r.out === d.o) || {}) === 'c') { if (p.learn(d.o)) this.engFx = d.o; } this.engSel = d.o; this.engHover = null; this._engTap = performance.now(); break;
      case 'stat': p.levelStat(d.k); break;
      case 'toggleOn': { const s = G.build.st.get(cont ? cont.id : o.id); if (!s) break; const pwd = G.build.powered(s); if (!s.on && NEEDPOW.has(s.t) && !pwd) this.notify('⚡ 電気が来ていません（30m以内に動いている発電機が必要）。電気が来たら動きます'); if (!s.on && !NEEDPOW.has(s.t) && !pwd && !G.build.hasFuel(s)) { this.notify('燃料がありません（' + (['fab', 'fridge', 'gen', 'iforge', 'igrill'].includes(s.t) ? 'ガソリン' : '木材・わら・スパークパウダー') + '）'); break; } G.game.netStructUpdate(cont ? cont.id : o.id, { on: !s.on }); break; }
      case 'demolish': if (confirm('取り壊しますか？（素材の半分が戻ります）')) { G.build.demolish(cont ? cont.id : o.id); this.close(); return; } break;
      case 'feed': { const c = G.cr.get(cont.id); const s = this.selStack(); if (c && s && this.sel.src === 'p') { if (d.all) G.cr.feed(c, p.inv.filter(x => x.id === s.id).map(x => ({ ...x }))); else G.cr.feed(c, [{ ...s, q: 1, u: s.u }]); } break; } // v11.6：全部＝その種類をすべて
      case 'feedId': { const c = G.cr.get(cont.id); const st = p.inv.find(x => x.id === d.id); if (c && st) { if (d.all) G.cr.feed(c, p.inv.filter(x => x.id === d.id).map(x => ({ ...x }))); else G.cr.feed(c, [{ ...st, q: 1 }]); } break; }
      case 'narc': { const c = G.cr.get(cont.id); if (c) G.cr.forceFeed(c, d.id); break; }
      case 'cmd': { const c = G.cr.get(o.id || (cont && cont.id)); if (c) { if (d.c === 'name') { const n = prompt('名前を入力', c.name); if (n != null) G.cr.command(c, 'name', n); } else if (d.c === 'release') { if (confirm(`${c.name} を野生に返しますか？`)) { G.cr.command(c, 'release'); this.close(); return; } } else if (d.c === 'kibble') { const k = p.inv.find(x => item(x.id).kib); if (!k) { this.notify('キブルを持っていません'); break; } Inv.removeStack(p.inv, k.u, 1); G.cr.command(c, 'kibble'); } else G.cr.command(c, d.c, d.v === 'true' ? true : d.v === 'false' ? false : d.v); } break; }
      case 'ride': { const c = G.cr.get(o.id); if (c) { this.close(); G.cr.tryMount(c); return; } break; }
      case 'dinoInv': this.openPanel('inv', { cont: { k: 'dino', id: o.id }, tab: 'cont' }); return;
      case 'back': { const c = cont && G.cr.get(cont.id); if (c) { this.openCreature(c); return; } break; }
      case 'summon': { const ob = G.world.obelisks.find(x => x.id === o.ob); G.game.summon(ob, this.tpSize || 0); return; }
      case 'spawnSel': this.showSpawn(false); return;
      case 'spawn': { const i = d.i; let sp; if (i[0] === 'r' && i.length < 4) { sp = G.world.safeAround(G.world.spawns[+i.slice(1)]); /* 崖の上や崖の途中で目覚めないように */ } else { const s = G.build.st.get(i); if (!s) break; sp = { x: s.x + 1.5, y: s.y, z: s.z }; if (s.t === 'bag') { const left = (s.uses ?? 3) - 1; if (left <= 0) { G.game.netStructRemove(i); this.notify('🛏️ 簡易ベッドが壊れた'); } else { const { _k, ...d } = s; G.game.netStruct(i, { ...d, uses: left }); this.notify(`🛏️ 簡易ベッド：あと${left}回`); } } }
        p.respawn(sp); this.modal.classList.add('hidden'); G.input.uiBlock = false; G.input.I.camYaw = Math.atan2(-sp.x, -sp.z); this.notify('目を覚ました…ここはどこだ？'); if (G.isHost) setTimeout(() => { for (let k = 0; k < 4; k++) G.cr.playerSpawnTick(true); }, 300); return; } // v9：目覚めた場所のまわりにすぐ生き物を出す
      case 'createParty': G.game.createParty().then(() => this.render()).catch(err => this.notify(err.message)); return;
      case 'joinParty': { const v = ($('#roomIn').value || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); if (v.length !== 6) { this.notify('6文字のコードを入力'); return; } G.game.joinByCode(v).then(r => { if (!r.ok) this.notify(r.msg); this.render(); }); return; }
      case 'leaveParty': G.game.leaveParty().then(() => this.render()); return;
      case 'dissolveParty': G.game.leaveParty(false, true).then(() => this.render()); return;
      case 'joinServer': G.game.joinServer(d.v).then(r => { if (r && !r.ok) this.notify(r.msg); this.render(); }); return;
      case 'sendChat': this.sendChat(); return;
      case 'layout': { this.close(); try { document.exitPointerLock && document.exitPointerLock(); } catch { } openLayoutEditor(() => this.notify('ボタン配置を保存しました')); return; }
      case 'look': { this.close(); G.input.uiBlock = true; try { document.exitPointerLock && document.exitPointerLock(); } catch { }
        openLookEditor({ title: '見た目を変更', look: G.player.look, equip: G.player.equipColors(), cancelText: 'キャンセル', onCancel: () => { G.input.uiBlock = false; }, onDone: (l) => { G.player.look = l; G.game.refreshPlayerModel(); G.input.uiBlock = false; G.game.saveSoon(); this.notify('👤 見た目を変更しました'); } }); return; }
      case 'copy': navigator.clipboard && navigator.clipboard.writeText(d.v).then(() => this.notify('コピーしました')); return;
      case 'set': { const k = d.k; let v = d.v; if (v === 'true' || v === 'false') { G.settings[k] = v === 'true'; try { localStorage.setItem('primal_settings', JSON.stringify(G.settings)); } catch { } if (k === 'dynamic') G.game.resolutionMode(); if (k === 'lite') this.notify('再読み込み後に反映されます'); if (k === 'fpv') G.game.fp = !!G.settings.fpv; if (k === 'invert') { } if (k === 'mix') G.audio && G.audio.applySession(); break; } if (k === 'sound') { G.settings.sound = +v; G.audio && G.audio.setVol(+v); } else G.settings[k] = isNaN(+v) ? v : +v; if (k === 'quality') G.settings.lite = false; try { localStorage.setItem('primal_settings', JSON.stringify(G.settings)); } catch { } if (k === 'quality' || k === 'lite') this.notify('再読み込み後に反映されます'); if (k === 'fpv') G.game.fp = !!G.settings.fpv; if (k === 'mix') G.audio && G.audio.applySession(); break; }
      case 'saveQuit': { const b = $('[data-a="saveQuit"]'); if (b) { b.disabled = true; b.textContent = '💾 保存中…'; } G.game.save(false, true).then(() => G.net.leaveRoom && G.net.room ? G.net.leaveRoom(G.code, false).catch(() => { }) : null).finally(() => location.reload()); return; } // v12.9：全部保存してからパーティーも抜けて戻る
      case 'help': this.modalHtml(HELP); return;
      case 'rename': { const n = prompt('名前（12文字まで）', p.name); if (n) { p.name = n.slice(0, 12); G.net.saveName(G.code, p.name); } break; }
      case 'fullscreen': try { document.documentElement.requestFullscreen && document.documentElement.requestFullscreen(); screen.orientation && screen.orientation.lock && screen.orientation.lock('landscape').catch(() => { }); } catch { } return;
    }
    this.render(); this.renderHotbar(true);
  }
  selStack() { if (!this.sel) return null; const inv = this.sel.src === 'p' ? G.player.inv : this.contInv(); return inv ? inv.find(x => x.u === this.sel.u) : null; }
  contInv() {
    const c = this.open && this.open.cont; if (!c) return null;
    if (c.k === 'st') { const s = G.build.st.get(c.id); return s ? s.inv : null; }
    if (c.k === 'drop') { const d = G.build.drops.get(c.id); return d ? d.items : null; }
    if (c.k === 'dino' || c.k === 'tame') { const cr = G.cr.get(c.id); if (!cr) return null; if (c.k === 'tame' && !G.isHost) { const tm = G.cr.tm.get(c.id); if (tm) return Inv.deserialize(tm.inv); } return cr.inv; }
    return null;
  }
  quickMove(q = null) {
    const c = this.open && this.open.cont; if (!c || !this.sel) return; const p = G.player; const s = this.selStack(); if (!s) return;
    if (this.sel.src === 'p') { // プレイヤー → コンテナ
      if (c.k === 'dino' || c.k === 'tame') { const cr = G.cr.get(c.id); if (cr) G.cr.feed(cr, [{ ...s, q: q || s.q }]); }
      else if (c.k === 'st') { const st = G.build.st.get(c.id); if (!st) return; if (st.inv.length >= CONTAINER[st.t] && !st.inv.some(x => x.id === s.id)) { this.notify('いっぱいです'); return; } const moved = Inv.removeStack(p.inv, s.u, q); Inv.addStack(st.inv, moved); G.game.netStructUpdate(c.id, { inv: Inv.serialize(st.inv) }); }
      else if (c.k === 'drop') { const dr = G.build.drops.get(c.id); if (!dr) return; const moved = Inv.removeStack(p.inv, s.u, q); dr.items.push(moved); G.game.netDropUpdate(c.id, dr.items); }
    } else { // コンテナ → プレイヤー
      if (c.k === 'dino' || c.k === 'tame') { const cr = G.cr.get(c.id); const inv = this.contInv(); const idx = inv.findIndex(x => x.u === s.u); if (cr && idx >= 0) G.cr.take(cr, idx, q || s.q); }
      else if (c.k === 'st') { const st = G.build.st.get(c.id); const moved = Inv.removeStack(st.inv, s.u, q); if (moved) { p.giveStack(moved); G.game.netStructUpdate(c.id, { inv: Inv.serialize(st.inv) }); } }
      else if (c.k === 'drop') { const dr = G.build.drops.get(c.id); const moved = Inv.removeStack(dr.items, s.u, q); if (moved) { p.giveStack(moved); G.game.netDropUpdate(c.id, dr.items); } }
    }
    this.sel = null;
  }
  takeAll() {
    const c = this.open && this.open.cont; if (!c) return; const p = G.player; const inv = this.contInv(); if (!inv) return;
    if (c.k === 'st') { const st = G.build.st.get(c.id); for (const s of [...st.inv]) p.giveStack(s); st.inv = []; G.game.netStructUpdate(c.id, { inv: [] }); }
    else if (c.k === 'drop') { const dr = G.build.drops.get(c.id); if (dr.kind === 'bag' && dr.own === G.code && dr.lay && p.restoreFromBag(dr.items, dr.lay)) this.notify('🎒 死ぬ前と同じ装備・持ち物の並びに戻した'); else for (const s of [...dr.items]) p.giveStack(s); G.game.netDropUpdate(c.id, []); this.close(); }
    else { const cr = G.cr.get(c.id); if (cr) for (let i = inv.length - 1; i >= 0; i--) G.cr.take(cr, i, inv[i].q); }
  }
  // v11：同じ種類のアイテムだけを、まとめて取り出す（out）／入れる（in）
  moveType(id, dir = 'out') {
    const c = this.open && this.open.cont; if (!c || !id) return; const p = G.player; let n = 0;
    if (dir === 'out') {
      const inv = this.contInv(); if (!inv) return;
      if (c.k === 'st') { const st = G.build.st.get(c.id); if (!st) return; for (const s of st.inv.filter(x => x.id === id)) { const m = Inv.removeStack(st.inv, s.u); if (m) { n += m.q; p.giveStack(m); } } G.game.netStructUpdate(c.id, { inv: Inv.serialize(st.inv) }); }
      else if (c.k === 'drop') { const dr = G.build.drops.get(c.id); if (!dr) return; for (const s of dr.items.filter(x => x.id === id)) { const m = Inv.removeStack(dr.items, s.u); if (m) { n += m.q; p.giveStack(m); } } G.game.netDropUpdate(c.id, dr.items); if (!dr.items.length) { this.close(); } }
      else { const cr = G.cr.get(c.id); if (cr) for (let i = inv.length - 1; i >= 0; i--) if (inv[i].id === id) { n += inv[i].q; G.cr.take(cr, i, inv[i].q); } }
    } else {
      const list = p.inv.filter(x => x.id === id); if (!list.length) return;
      if (c.k === 'st') { const st = G.build.st.get(c.id); if (!st) return; for (const s of list) { if (st.inv.length >= CONTAINER[st.t] && !st.inv.some(x => x.id === s.id)) { this.notify('いっぱいです'); break; } const m = Inv.removeStack(p.inv, s.u); if (m) { n += m.q; Inv.addStack(st.inv, m); } } G.game.netStructUpdate(c.id, { inv: Inv.serialize(st.inv) }); }
      else if (c.k === 'dino') { const cr = G.cr.get(c.id); if (cr) { n = list.reduce((a, s) => a + s.q, 0); G.cr.feed(cr, list.map(s => ({ ...s }))); } }
      else if (c.k === 'drop') { const dr = G.build.drops.get(c.id); if (!dr) return; for (const s of list) { const m = Inv.removeStack(p.inv, s.u); if (m) { n += m.q; dr.items.push(m); } } G.game.netDropUpdate(c.id, dr.items); }
    }
    if (n) this.notify(`${item(id).n} ×${n} を${dir === 'out' ? '取り出した' : '入れた'}`);
    this.sel = null;
  }
  moveAll() {
    const c = this.open && this.open.cont; if (!c) return; const p = G.player;
    const movable = p.inv.filter(s => !p.hot.includes(s.u)); if (!movable.length) return;
    if (c.k === 'st') { const st = G.build.st.get(c.id); for (const s of movable) { if (st.inv.length >= CONTAINER[st.t]) break; Inv.removeStack(p.inv, s.u); Inv.addStack(st.inv, s); } G.game.netStructUpdate(c.id, { inv: Inv.serialize(st.inv) }); }
    else if (c.k === 'dino') { const cr = G.cr.get(c.id); if (cr) G.cr.feed(cr, movable.map(s => ({ ...s }))); }
  }
  // ---------- パネル描画 ----------
  render() {
    const o = this.open; if (!o) return; let h = '';
    try {
      if (o.kind === 'inv') h = this.rInv(); else if (o.kind === 'creature') h = this.rCreature(); else if (o.kind === 'struct') h = this.rStruct(); else if (o.kind === 'map') h = this.rMap(); else if (o.kind === 'beacon') h = this.rBeacon(); else if (o.kind === 'journal') h = this.rJournal(); else if (o.kind === 'party') h = this.rParty(); else if (o.kind === 'menu') h = this.rMenu(); else if (o.kind === 'obelisk') h = this.rObelisk();
    } catch (e) { console.error(e); h = `<div class="phead"><b>エラー</b><button data-a="close" class="x">✕</button></div><p>${esc(e.message)}</p>`; }
    const sc = this.panel.querySelector('.scrollKeep'); const top = sc ? sc.scrollTop : 0; const sc2 = this.panel.querySelector('.scrollKeep2'); const top2 = sc2 ? sc2.scrollTop : 0;
    const ae = document.activeElement; const keepChat = ae && ae.id === 'chatIn' ? ae.value : null;
    this.panel.innerHTML = h; this.panel.dataset.kind = o.kind;
    const ns = this.panel.querySelector('.scrollKeep'); if (ns) ns.scrollTop = top; const ns2 = this.panel.querySelector('.scrollKeep2'); if (ns2) ns2.scrollTop = top2;
    if (keepChat != null) { const i = $('#chatIn'); if (i) { i.value = keepChat; i.focus(); } }
    if (o.kind === 'map') { this.fitMap(); this.drawMap(); const mc = $('#mapC'); if (mc) mc.onclick = (e) => { const r = mc.getBoundingClientRect(), V = this.mapView(), x = V.cx + ((e.clientX - r.left) / r.width * 2 - 1) * V.vh, z = V.cz + ((e.clientY - r.top) / r.height * 2 - 1) * V.vh; this.showPinMenu({ x, y: G.world.groundH(x, z), z }, true); }; } // v9：地図をタップしてピン
    if (this.panel.querySelector('.egGrid')) { this.engHover = null; const pk = this.panel.querySelector('.egT.sel') || this.panel.querySelector('.egT[data-pick]'); if (pk && pk.dataset.pick) pk.classList.add('sel'); requestAnimationFrame(() => this.engLinks()); }
    if (o.kind === 'party') { const i = $('#chatIn'); if (i) i.onkeydown = (e) => { if (e.key === 'Enter') this.sendChat(); }; const cl = $('#chatLog'); if (cl) cl.scrollTop = 1e9; }
  }
  cell(s, src) {
    const it = item(s.id), sel = this.sel && this.sel.u === s.u && this.sel.src === src; const hot = src === 'p' ? G.player.hot.indexOf(s.u) : -1;
    const dur = s.d != null && it.cat !== 'water' ? `<i class="dur" style="width:${(s.d * 100).toFixed(0)}%;background:${s.d < 0.25 ? '#e44' : '#6c6'}"></i>` : it.cat === 'water' ? `<i class="dur" style="width:${(s.d * 100).toFixed(0)}%;background:#4af"></i>` : '';
    const spoil = s.s != null && it.sp ? `<i class="spoil" style="width:${(s.s / it.sp * 100).toFixed(0)}%"></i>` : '';
    return `<div class="cell${sel ? ' sel' : ''}" data-u="${s.u}" data-src="${src}" title="${esc(stackName(s))}"><span class="ic">${iconHTML(s.id)}</span>${s.q > 1 ? `<span class="q">${s.q}</span>` : ''}${s.am ? `<span class="am">${s.am}</span>` : ''}${hot >= 0 ? `<span class="hk">${(hot + 1) % 10}</span>` : ''}${dur}${spoil}</div>`;
  }
  // インベントリ：左＝所持品（検索）／右＝収納箱・恐竜の持ち物 or クラフト（装備はステータス画面）
  rInv() {
    const p = G.player, o = this.open, cont = o.cont; const W = p.weight, MW = p.maxWt;
    const tabs = cont ? [['cont', this.contTitle()], ['craft', 'クラフト']] : [['inv', 'インベントリ'], ['eng', `スキルボード${G.player.learnableCount() ? ' ●' : ''}`], ['stat', `ステータス${G.player.pts ? ' +' + G.player.pts : ''}`]];
    if (cont && cont.k !== 'st') tabs.pop(); if (cont && cont.k === 'st') { const st = G.build.st.get(cont.id); if (!st || st.t === 'campfire' || st.t === 'forge' || st.t === 'igrill' || !RECIPES.some(r => stationMatch(st.t, r) && r.ep >= 0)) tabs.pop(); }
    if (this.tab === 'craft' && !cont) this.tab = 'inv';
    if (!tabs.some(t => t[0] === this.tab)) this.tab = tabs[0][0];
    const q = (this.q || '').trim().toLowerCase(), three = this.tab !== 'eng' && this.tab !== 'stat';
    let h = `<div class="phead">${tabs.map(([k, n]) => `<button data-a="tab" data-t="${k}" class="${this.tab === k ? 'on' : ''}">${n}</button>`).join('')}${three ? `<input id="invSearch" class="isearch" placeholder="🔍 検索" value="${esc(this.q || '')}" autocomplete="off">` : ''}${cont && (cont.k === 'dino') ? '<button data-a="back">◀ 戻る</button>' : ''}<button data-a="close" class="x">✕</button></div>`;
    if (!three) { h += `<div class="pbody ${this.tab === 'eng' ? 'engFull' : 'two'}">`; if (this.tab === 'stat') h += `<div class="col">${this.rCharCol()}</div><div class="col right scrollKeep2">${this.rStats()}</div>`; else h += this.rEng(); return h + `</div>`; }
    const inv = q ? p.inv.filter(s => item(s.id).n.toLowerCase().includes(q)) : p.inv;
    /* v11：装備欄はステータス画面だけに表示（インベントリは所持品＋クラフト/収納の2列） */
    h += `<div class="pbody three inv2"><div class="col c3l"><div class="ctitle">所持品 <span class="${W > MW ? 'bad' : ''}">${W.toFixed(1)} / ${MW} kg</span><span class="dim" title="80枠・重量の上限の2倍を超えた分は足元のバッグへ"> ${p.inv.length}/${INV_SLOTS}枠</span><button data-a="sort" class="mini">整理</button></div><div class="grid scrollKeep">${inv.map(s => this.cell(s, 'p')).join('') || `<div class="empty">${q ? '見つかりません' : '空っぽ'}</div>`}</div>${this.actionBar()}</div>`;
    h += `<div class="col c3r scrollKeep2">${cont ? (this.tab === 'craft' ? this.rCraft() : this.rCont()) : this.rCraft()}</div></div>`;
    return h;
  }
  // 中央：3Dキャラクターと装備スロット・主なステータス
  rCharCol() {
    const p = G.player, key = JSON.stringify([p.equipColors(), p.look]);
    const gg = G.game; let url = portraitURL(key, () => { if (gg && gg.pGeoKey !== key && gg.pDirty > 0) gg.refreshPlayerModel(true); const g0 = gg && gg.pGeo && gg.pGeoKey === key ? gg.pGeo : null; if (!g0) return buildPlayer(p.equipColors(), p.look); // ゲーム内の体の形を写して使う（作り直さない）
      const q = Object.create(Object.getPrototypeOf(g0)); Object.assign(q, g0); q.p = g0.p.slice(); return q; }, humanBones());
    const slot = (s) => { const e = p.eq[s]; return `<div class="eqc${e ? ' on' : ''}" ${e ? `data-a="unequip" data-s="${s}" title="${esc(item(e.id).n)}（タップで外す）"` : `title="${SLOT_N[s]}"`}>${e ? `${iconHTML(e.id)}<i class="dur" style="width:${Math.round(e.d * 100)}%"></i>` : `<span class="dim">${SLOT_N[s]}</span>`}</div>`; };
    const ins = p.insul;
    return `<div class="pchar"><div class="eqcol">${['head', 'chest', 'hands'].map(slot).join('')}</div><div class="pimg">${url ? `<img src="${url}" alt="">` : '<div class="dim">…</div>'}</div><div class="eqcol">${['legs', 'feet', 'shield'].filter(s => SLOTS.includes(s)).map(slot).join('')}</div></div>
      <div class="pname">${esc(p.name)} <span class="tgL">Lv ${p.lvl}</span></div>
      <div class="psum"><span>${pict('hp')}${Math.round(p.hp)}/${p.maxHp}</span><span>${pict('st')}${Math.round(p.st)}/${p.maxSt}</span><span>${pict('fd')}${Math.round(p.fd)}/${p.maxFd}</span><span>${pict('wa')}${Math.round(p.wa)}/${p.maxWa}</span><span>${pict('passive')}防御 ${p.armor}</span><span>${pict('cold')}耐寒 ${ins.hypo}</span><span>${pict('heat')}耐暑 ${ins.hyper}</span><span>${pict('wt')}${p.weight.toFixed(0)}/${p.maxWt}</span></div>`;
  }
  contTitle() { const c = this.open.cont; if (c.k === 'st') { const s = G.build.st.get(c.id); return s ? structName(s.t) : '収納'; } if (c.k === 'drop') return '中身'; const cr = G.cr.get(c.id); return cr ? (c.k === 'tame' ? 'テイム' : cr.name || SPECIES[cr.sp].n) : '—'; }
  actionBar() {
    const s = this.selStack(); if (!s) return `<div class="abar hint">アイテムをタップで選択${this.open.cont ? '／もう一度タップで移動' : ''}／長押ししてスライドで移動・入れ替え</div>`;
    const p = G.player, it = item(s.id), src = this.sel.src, cont = this.open.cont; let h = `<div class="abar"><div class="iname">${iconHTML(s.id)} ${esc(stackName(s))}${s.d != null && it.cat !== 'water' ? ` <small>耐久${Math.round(s.d * 100)}%</small>` : ''}${s.q > 1 ? ' ×' + s.q : ''} <small>${it.w ? (it.w * s.q).toFixed(1) + 'kg' : ''}${it.arm ? ` 防御${it.arm}` : ''}${it.hypo ? ` 耐寒${it.hypo}` : ''}${it.hyper ? ` 耐暑${it.hyper}` : ''}${it.dmg && it.cat === 'tool' ? ` 攻撃${it.dmg}` : ''}${it.fd ? ` 食料+${it.fd}` : ''}${s.s != null && it.sp ? ` 腐敗まで${fmtT(s.s)}` : ''}</small></div>`;
    if (src === 'p') {
      const bpx = it.bp || (s.x && s.x.bp); if (['food', 'armor', 'water'].includes(it.cat) || bpx) h += `<button data-a="use">${bpx ? '設計図を使う' : it.cat === 'armor' ? '装備' : it.cat === 'water' ? '飲む' : '食べる'}</button>`;
      const dino = cont && cont.k === 'dino', totP = Inv.count(p.inv, s.id);
      if (dino) h += `<button data-a="takeType" data-dir="in" data-id="${s.id}" class="give">🦖 全部渡す（${totP}）</button><button data-a="move" data-all="1">この山だけ（${s.q}）</button>${s.q > 1 ? '<button data-a="move">1個渡す</button>' : ''}${s.q > 10 ? '<button data-a="moveN" data-n="10">10個渡す</button>' : ''}`; // v11.6：選んだ物を一気に全部渡す
      else if (cont) { if (cont.k === 'tame') h += `<button data-a="feed" data-all="1" class="give">🍖 全部あげる（${totP}）</button><button data-a="feed">1個あげる</button>`; else { const tot = Inv.count(p.inv, s.id); h += `<button data-a="move" data-all="1">移す</button>${s.q > 1 ? '<button data-a="move">1個移す</button>' : ''}${s.q > 10 ? '<button data-a="moveN" data-n="10">10個移す</button>' : ''}${tot > s.q ? `<button data-a="takeType" data-dir="in" data-id="${s.id}">この種類を全部（${tot}）</button>` : ''}`; } }
      // v7.1：ホットバーの10マスをそのまま並べ、タップした所に入れる（入っている物のアイコンも見える）（恐竜に渡す画面では、渡すボタンが隠れないよう出さない）
      if (!dino && !(cont && cont.k === 'tame')) h += `<div class="hotsel"><span class="hl">ホットバーに入れる（マスをタップ）</span><div class="hrow">${[1, 2, 3, 4, 5, 6, 7, 8, 9, 0].map((n, i) => { const hu = p.hot[i], hs = hu ? p.inv.find(x => x.u === hu) || Object.values(p.eq).find(x => x && x.u === hu) : null;
        return `<button data-a="hot" data-i="${i}" class="hsl${hu && hu === s.u ? ' on' : ''}"><small>${n}</small>${hs ? iconHTML(hs.id) : ''}</button>`; }).join('')}</div></div>`;
      if ((it.cat === 'food' || it.cat === 'water') && !cont) h += `<div class="ahint">${it.cat === 'food' ? '食べ物' : '飲み物'}はここの「${it.cat === 'water' ? '飲む' : '食べる'}」か、ホットバーに入れて選び、攻撃ボタン（右下の大きいボタン）を押しても${it.cat === 'water' ? '飲め' : '食べられ'}ます${it.cookTo ? '。生のままより、たき火で焼くと回復が多く腐りにくい' : ''}</div>`;
      h += `<button data-a="drop" class="mini">1個捨てる</button><button data-a="drop" data-all="1" class="mini">全部捨てる</button>`;
    } else { const tot = Inv.count(this.contInv() || [], s.id); h += `<button data-a="move" data-all="1">この山を取る</button>${s.q > 1 ? '<button data-a="move">1個取る</button>' : ''}${s.q > 10 ? '<button data-a="moveN" data-n="10">10個</button>' : ''}${s.q > 3 ? `<button data-a="moveN" data-n="${Math.floor(s.q / 2)}">半分</button>` : ''}${tot > s.q ? `<button data-a="takeType" data-id="${s.id}">この種類を全部（${tot}）</button>` : ''}`; }
    return h + '</div>';
  }
  rEquip() {
    const p = G.player; let h = `<div class="ctitle">装備</div><div class="equip">`;
    for (const s of SLOTS) { const e = p.eq[s]; h += `<div class="eslot">${SLOT_N[s]}<div>${e ? `${iconHTML(e.id)} ${esc(item(e.id).n)} <small>${Math.round(e.d * 100)}%</small> <button data-a="unequip" data-s="${s}" class="mini">外す</button>` : '<span class="dim">なし</span>'}</div></div>`; }
    const ins = p.insul; h += `</div><div class="sumline">🛡️ 防御 ${p.armor}　❄️ 耐寒 ${ins.hypo}　🔥 耐暑 ${ins.hyper}　🌡️ 体感 ${p.ambient.toFixed(0)}℃</div>`;
    h += `<div class="ctitle">ヒント</div><div class="tips">・アイテムを選んで「ホットバー」の数字を押すと手に持てます<br>・持っている道具で攻撃（左クリック／⚔️ボタン）すると採取・攻撃<br>・E（✋ボタン）で茂みの採取・物を開く・恐竜のメニュー<br>・水辺でEを押すと水を飲む／水袋に補給</div>`;
    return h;
  }
  // v11：作業台・手持ちのクラフト。作れる物を明るく、足りない素材は赤で「あと○個」。1個／5個／最大
  // 作業台では、素材は作業台の中を先に使い、足りない分は自分の持ち物から。できた物は作業台の中へ（全員に同期）
  stationCraft(id, s, ri, n) {
    const p = G.player, r = RECIPES[ri]; if (!r || !p.knows(r)) return;
    if (!stationMatch(s.t, r)) { this.notify(`🔒 このアイテムは『${STATIONS[r.st] || '別の設備'}』でのみ作成できます`); return; } // v12.2：設備とレシピの確認
    { const stt = G.build.stationState(s); if (!stt.run) { this.notify(`⏸ ${STATIONS[s.t] || '設備'}が止まっているので作れない：${stt.why}`); return; } }
    const have = (k) => Inv.count(s.inv, k) + Inv.count(p.inv, k); let mx = 99; for (const [k, q] of Object.entries(r.req)) mx = Math.min(mx, Math.floor(have(k) / q));
    n = Math.min(n, mx); if (n <= 0) { this.notify('素材が足りません'); return; }
    const paid = {}; for (const [k, q] of Object.entries(r.req)) { const need = q * n, fromP = Math.max(0, need - Inv.count(s.inv, k)); if (fromP > 0) { Inv.removeItem(p.inv, k, fromP); paid[k] = fromP; } }
    G.net.ev({ t: 'craftReq', id, ri, n, paid, from: G.code, mul: p.craftMul || 1 }, (e) => G.build.hostCraftReq(e));
    G.audio && G.audio.play('item'); const stt = G.build.stationState(s); this.notify(`🔨 ${item(r.out).n} ×${n * r.q} を作り始めた${stt.run ? '' : `（⏸ ${stt.why}）`}`);
  }
  rCraft() {
    const p = G.player, cont = this.open.cont; let st = null, stType = null;
    if (cont && cont.k === 'st') { st = G.build.st.get(cont.id); stType = st ? st.t : null; }
    const have = (k) => Inv.count(p.inv, k) + (st ? Inv.count(st.inv, k) : 0), maxOf = (r) => Math.min(...Object.entries(r.req).map(([k, q]) => Math.floor(have(k) / q)));
    const q = (this.q || '').trim().toLowerCase(); let list = RECIPES.map((r, i) => ({ r, i })).filter(({ r }) => stationMatch(stType, r) && p.knows(r) && (!q || item(r.out).n.toLowerCase().includes(q)));
    const seen = new Set(); list = list.filter(({ r }) => { const k = r.out + JSON.stringify(r.req); if (seen.has(k)) return false; seen.add(k); return true; });
    list = list.map(o => ({ ...o, mx: maxOf(o.r) })); list.sort((a, b) => (b.mx > 0) - (a.mx > 0));
    let h = '';
    if (st) { const stt = G.build.stationState(st), sp = STATION_SPEED[stType];
      h += `<div class="ctitle">🛠️ ${STATIONS[stType]}${STATION_TIER[stType] ? `<small class="tier">${STATION_TIER[stType]}</small>` : ''}${sp ? `<small class="tier">作る速さ×${sp}</small>` : ''}</div>`;
      h += `<div class="cstate ${stt.run ? 'run' : 'stop'}">${stt.run ? (st.cq && st.cq.length ? '⚙️ 稼働中' : '✅ 使えます') + (stt.pw ? '（⚡電気）' : '') : '⏸ 止まっています：' + stt.why}</div>`;
      const cq = st.cq || []; if (cq.length) h += `<div class="cq">${cq.map((e, k) => { const it = item(e.out); const pr = k === 0 ? clamp(1 - e.t / e.T, 0, 1) : 0; return `<div class="cqi">${iconHTML(e.out)}<span>${esc(it.n)} ×${e.n * (RECIPES[e.ri] ? RECIPES[e.ri].q : 1)}${e.by && e.by !== G.code ? `<small>（${esc(G.game.nameOf(e.by))}）</small>` : ''}</span>${k === 0 ? `<i class="cbar2"><u style="width:${Math.round(pr * 100)}%"></u></i><small>${Math.ceil(e.t)}秒</small>` : '<small>待ち</small>'}<button data-a="craftCancel" data-k="${k}" class="mini" title="取り消して素材を戻す">✕</button></div>`; }).join('')}</div>`;
      h += `<div class="sub small">素材は<b>この中</b>を先に使い、足りない分は<b>あなたの持ち物</b>から。できた物はこの中に入ります（みんなで共有）</div>`;
    } else {
      h += `<div class="ctitle">✋ 手持ちで作る<small class="tier">サバイバルの基本だけ（それ以外は作業台などで）</small></div>`;
      if (p.queue.length) h += `<div class="cq">${p.queue.slice(0, 6).map((e, k) => `<div class="cqi">${iconHTML(e.r.out)}<span>${esc(item(e.r.out).n)}</span>${k === 0 ? `<i class="cbar2"><u style="width:${Math.round(clamp(1 - e.left / Math.max(0.1, e.r.t / (p.craftMul || 1)), 0, 1) * 100)}%"></u></i><small>${e.left.toFixed(1)}秒</small>` : '<small>待ち</small>'}<button data-a="craftCancel" data-k="${k}" class="mini">✕</button></div>`).join('')}${p.queue.length > 6 ? `<small>ほか${p.queue.length - 6}個</small>` : ''}</div>`;
    }
    if (!list.length) h += `<div class="empty">作れるものがありません。${stType ? 'この設備のエングラムを習得しよう' : 'エングラムを習得しよう'}</div>`;
    for (const { r, i, mx } of list) {
      const can = mx > 0, it = item(r.out);
      h += `<div class="recipe${can ? ' can' : ' no'}"><div class="rn">${iconHTML(r.out)} ${esc(it.n)}${r.q > 1 ? ' ×' + r.q : ''}${can ? `<small class="mx">あと${mx}回作れる</small>` : ''}</div><div class="req">${Object.entries(r.req).map(([k, n]) => { const hv = have(k); return `<span class="${hv >= n ? 'ok' : 'bad'}">${iconHTML(k)}${esc(item(k).n)} ${hv}/${n}${hv < n ? `<b>（あと${n - hv}）</b>` : ''}</span>`; }).join(' ')}</div><div class="rb"><button data-a="craft" data-r="${i}" data-n="1" ${can ? '' : 'disabled'}>1個</button><button data-a="craft" data-r="${i}" data-n="5" ${mx >= 2 ? '' : 'disabled'} class="mini">×5</button><button data-a="craft" data-r="${i}" data-n="max" ${mx >= 2 ? '' : 'disabled'} class="mini">最大${mx >= 2 ? `(${mx})` : ''}</button></div></div>`;
    }
    // v12.2：手持ちでは作れない（設備専用の）レシピ：ボタンなしで、どこで作れるかだけ表示
    if (!st) { const seen2 = new Set(), lock = RECIPES.filter(r => r.st && p.knows(r) && (!q || item(r.out).n.toLowerCase().includes(q)) && !seen2.has(r.out) && seen2.add(r.out));
      if (lock.length) { h += `<button data-a="lockT" class="lockT">🔒 設備でしか作れないレシピ（${lock.length}）${this.lockOpen ? '▲' : '▼'}</button>`;
        if (this.lockOpen) { const byS = {}; for (const r of lock) (byS[r.st] || (byS[r.st] = [])).push(r);
          for (const [k, L] of Object.entries(byS)) h += `<div class="lockG"><div class="lockH">🔒 ※このアイテムは『${STATIONS[k] || k}』でのみ作成できます</div>${L.map(r => `<span class="lockI">${iconHTML(r.out)}${esc(item(r.out).n)}</span>`).join('')}</div>`; } } }
    return h;
  }
  // ---- スキルボード（エングラム）：上部にレベル・EP・検索・分類、中央にレベル別のグリッド、右に詳細と「習得」 ----
  engCat(r) { const it = item(r.out), id = r.out; if (it.cat === 'saddle') return 'saddle'; if (it.cat === 'armor') return 'armor'; if (['spear', 'club', 'sword', 'det'].includes(id) || ['melee', 'ranged', 'throw', 'ammo', 'c4'].includes(it.cat)) return 'weapon'; if (['tool', 'water', 'optic', 'gadget', 'cryo'].includes(it.cat)) return 'tool'; if (it.cat === 'food') return 'cook'; if (it.cat === 'struct') return /^st_(thatch|wood|stone|metal)_/.test(id) ? 'build' : 'station'; return 'misc'; }
  engState(r) { const p = G.player; if (p.eng.has(r.out)) return 'k'; if (p.lvl < r.lv) return 'l'; if ((PREREQ[r.out] || []).some(q => !p.eng.has(q))) return 'q'; return p.ep >= r.ep ? 'c' : 'p'; }
  rEng() {
    const p = G.player, f = this.engF || 'all', tab = this.engTab || 'all', q = (this.engQ || '').trim().toLowerCase();
    const CATS = [['all', 'すべて', 'c_all'], ['tool', '道具', 'c_tool'], ['weapon', '武器', 'c_weapon'], ['armor', '防具', 'c_armor'], ['build', '建築', 'c_build'], ['station', '設備', 'c_station'], ['saddle', 'サドル', 'c_saddle'], ['cook', '料理・薬', 'c_cook'], ['misc', '素材', 'c_misc']];
    const all = [...ENGRAMS].sort((a, b) => a.lv - b.lv || a.ep - b.ep);
    const canN = all.filter(r => this.engState(r) === 'c').length;
    let h = `<div class="egHead"><div class="egNum"><small>LEVEL</small><b>${p.lvl}</b></div><div class="egNum ep"><small>ENGRAM POINTS</small><b>${p.ep}</b><i>EP</i></div>${canN ? `<div class="egCanN">習得可能 <b>${canN}</b></div>` : ''}
      <div class="egTools"><label class="egSearch">${pict('c_search')}<input id="engSearch" placeholder="設計図を検索" value="${esc(this.engQ || '')}" autocomplete="off"></label>
      <div class="egCats">${CATS.map(([k, n, ic]) => `<button data-a="engF" data-f="${k}" class="${f === k ? 'on' : ''}" title="${n}">${pict(ic)}<span>${n}</span></button>`).join('')}</div></div><div class="egTabs">${[['known', '習得済み', all.filter(r => p.eng.has(r.out)).length], ['can', '習得可能', canN], ['all', 'すべて', all.length]].map(([k, n, c]) => `<button data-a="engTab" data-t="${k}" class="${tab === k ? 'on' : ''}">${n}<small>${c}</small></button>`).join('')}</div></div>`;
    let rows = '', curLv = -1, tiles = ''; const vis = [];
    const flush = () => { if (tiles) rows += `<div class="egRow"><div class="egRl"><small>Lv.</small>${curLv}</div><div class="egTiles">${tiles}</div></div>`; tiles = ''; };
    for (const r of all) {
      if (f !== 'all' && this.engCat(r) !== f) continue; if (q && !item(r.out).n.toLowerCase().includes(q)) continue; const st = this.engState(r); if (tab === 'can' && st !== 'c') continue; if (tab === 'known' && st !== 'k') continue; vis.push(r);
      if (r.lv !== curLv) { flush(); curLv = r.lv; }
      const badge = st === 'k' ? '' : st === 'l' ? `<div class="egLock">${pict('c_lock')}<span>Lv.${r.lv}で解放</span></div>` : st === 'q' ? `<em class="egEp bad">${pict('c_link')}</em>` : `<em class="egEp${st === 'p' ? ' bad' : ''}">${r.ep} EP</em>`;
      tiles += `<div class="egT s${st}${this.engSel === r.out ? ' sel' : ''}${this.engFx === r.out ? ' fx' : ''}" data-a="engSel" data-o="${r.out}" title="${esc(item(r.out).n)}"><div class="egI">${iconHTML(r.out)}</div><div class="egN">${esc(item(r.out).n)}</div>${badge}</div>`;
    }
    flush();
    if (!this.engSel || !vis.some(r => r.out === this.engSel)) { const d = vis.find(r => this.engState(r) === 'c') || vis.find(r => this.engState(r) !== 'k') || vis[0]; this.engSel = d ? d.out : null; rows = rows.replace(`data-o="${this.engSel}"`, `data-o="${this.engSel}" data-pick="1"`); }
    h += `<div class="egBody"><div class="egGrid scrollKeep2"><svg class="egLinks"></svg>${rows || '<div class="empty">該当する設計図がありません</div>'}</div><div class="egInfo">${this.engInfo(this.engSel)}</div></div>`;
    this.engFx = null; return h;
  }
  engInfo(out) {
    const p = G.player, r = ENGRAMS.find(x => x.out === out); if (!r) return '<div class="empty">設計図を選んでください</div>';
    const it = item(r.out), st = this.engState(r), pre = PREREQ[r.out] || [], cat = { tool: '道具', weapon: '武器', armor: '防具', build: '建築', station: '設備', saddle: 'サドル', cook: '料理・薬', misc: '素材' }[this.engCat(r)];
    let h = `<div class="eiHead"><div class="eiBig">${iconHTML(r.out)}</div><div><div class="eiCat">${cat}</div><div class="eiName">${esc(it.n)}</div><div class="eiSt s${st}">${{ k: '習得済み', c: '習得できます', p: 'ポイント不足', l: `レベル${r.lv}で解放`, q: '前提の設計図が必要' }[st]}</div></div></div>`;
    h += `<div class="eiSec"><div class="eiRow"><span>必要レベル</span><b class="${p.lvl >= r.lv ? 'ok' : 'bad'}">Lv.${r.lv}</b></div><div class="eiRow"><span>消費ポイント</span><b class="${st === 'k' || p.ep >= r.ep ? 'ok' : 'bad'}">${r.ep} EP</b></div><div class="eiRow"><span>作る場所</span><b>${r.st ? STATIONS[r.st] : 'インベントリ'}</b></div></div>`;
    if (it.desc) h += `<div class="eiSec"><div class="eiLbl">説明</div><div class="eiDesc">${esc(it.desc)}</div></div>`;
    if (pre.length) h += `<div class="eiSec"><div class="eiLbl">前提条件</div>${pre.map(q => `<div class="eiPre${p.eng.has(q) ? ' ok' : ''}" data-a="engSel" data-o="${q}">${iconHTML(q)}<em>${esc(item(q).n)}</em><b>${p.eng.has(q) ? '習得済み' : '未習得'}</b></div>`).join('')}</div>`;
    h += `<div class="eiSec"><div class="eiLbl">必要な素材</div><div class="eiReq">${Object.entries(r.req).map(([k, n]) => `<span>${iconHTML(k)}<em>${esc(item(k).n)}</em><b>×${n}</b></span>`).join('')}</div></div>`;
    h += st === 'k' ? `<div class="eiDone">${pict('c_can')} 習得済み — クラフトできます</div>` : `<button data-a="learn" data-o="${r.out}" class="eiLearn s${st}" ${st === 'c' ? '' : 'disabled'}><b>${st === 'c' ? '習得する' : st === 'l' ? `レベル${r.lv}で解放` : st === 'q' ? '前提の設計図が未習得' : 'ポイントが足りません'}</b><small>${st === 'c' ? `UNLOCK — ${r.ep} EP` : 'LOCKED'}</small></button>`;
    return h;
  }
  // 選んだ設計図と、その前提・次に解放されるものを細いシアンの線でつなぐ
  engLinks() {
    const grid = this.panel.querySelector('.egGrid'), svg = grid && grid.querySelector('.egLinks'); if (!svg) return;
    const out = this.engHover || this.engSel; const tiles = grid.querySelectorAll('.egT'); tiles.forEach(t => t.classList.remove('pre', 'nxt'));
    if (!out) { svg.innerHTML = ''; return; }
    const pre = PREREQ[out] || [], nxt = Object.keys(PREREQ).filter(k => PREREQ[k].includes(out)), gr = grid.getBoundingClientRect();
    const pos = (id) => { const el = grid.querySelector(`.egT[data-o="${id}"]`); if (!el) return null; const b = el.getBoundingClientRect(); return { el, x: b.left - gr.left + grid.scrollLeft + b.width / 2, t: b.top - gr.top + grid.scrollTop, b: b.bottom - gr.top + grid.scrollTop }; };
    const me = pos(out); svg.setAttribute('width', grid.scrollWidth); svg.setAttribute('height', grid.scrollHeight); if (!me) { svg.innerHTML = ''; return; }
    let d = '', dn = '';
    for (const q of pre) { const a = pos(q); if (!a) continue; a.el.classList.add('pre'); const y0 = a.b, y1 = me.t, m = (y0 + y1) / 2; d += `M${a.x} ${y0}C${a.x} ${m} ${me.x} ${m} ${me.x} ${y1}`; }
    for (const q of nxt) { const a = pos(q); if (!a) continue; a.el.classList.add('nxt'); const y0 = me.b, y1 = a.t, m = (y0 + y1) / 2; dn += `M${me.x} ${y0}C${me.x} ${m} ${a.x} ${m} ${a.x} ${y1}`; }
    svg.innerHTML = (d ? `<path class="lp" d="${d}"/>` : '') + (dn ? `<path class="ln" d="${dn}"/>` : '');
  }

  // ARK風の行：アイコン・名前・現在値/最大値・バー・＋ボタン
  arkRow(ic, n, sub, val, frac, col, btn, desc) { return `<div class="ast"><span class="sic">${ic}</span><div class="am"><div class="at"><span>${n}${sub ? ` <small>${sub}</small>` : ''}</span><b>${val}</b></div><i class="astbar"><i style="width:${frac == null ? 0 : Math.max(0, Math.min(100, frac * 100)).toFixed(1)}%;background:${col}"></i></i>${desc ? `<div class="adesc">${desc}</div>` : ''}</div>${btn || ''}</div>`; }
  rStats() {
    const p = G.player; const need = xpNeed(p.lvl);
    let h = `<div class="arkHead"><div class="alv"><small>レベル</small><b>${p.lvl}</b></div><div class="axp"><div class="anm">${esc(p.name)}${p.lvl >= MAX_LV ? '（最大）' : ''}</div><div class="xpb"><i style="width:${pct(p.xp, need)}"></i><span>${Math.floor(p.xp)} / ${need} XP</span></div></div></div>`;
    h += `<div class="arkPts"><span class="${p.pts ? 'hot' : ''}">⭐ 能力値ポイント <b>${p.pts}</b></span><span>🔷 スキルボードポイント <b>${p.ep}</b></span></div>`;
    if (p.pts > 0) h += `<div class="ptsBanner">＋を押して能力を上げよう（スキルボードのポイントとは別です）</div>`;
    const cur = { hp: `${Math.round(p.hp)} / ${p.maxHp}`, st: `${Math.round(p.st)} / ${p.maxSt}`, o2: `${Math.round(p.o2)} / ${p.maxO2}`, fd: `${Math.round(p.fd)} / ${p.maxFd}`, wa: `${Math.round(p.wa)} / ${p.maxWa}`, wt: `${p.weight.toFixed(0)} / ${p.maxWt}`, me: `${Math.round(p.meleeMul * 100)}%`, sp: `${Math.round(p.speedMul * 100)}%`, fo: `${p.fort}`, cr: `${Math.round(p.craftMul * 100)}%` };
    const IC = Object.fromEntries(Object.keys(PSTAT).map(k => [k, pict(k)])), GAIN = { hp: '+10', st: '+10', o2: '+20', fd: '+10', wa: '+10', wt: '+10', me: '+5%', sp: '+2%', fo: '+2', cr: '+10%' };
    // v7.1：それぞれの能力値の説明（いまの値で「どれくらい持つか」も出す）
    const mins = (v, r) => { const m = v / r / 60; return m >= 10 ? `約${Math.round(m)}分` : `約${m.toFixed(1)}分`; };
    const DESC = {
      hp: `体力の上限。0になると死んでしまう。食料と水分が残っていれば少しずつ回復する（1ポイント：上限+10）`,
      st: `走る・ジャンプ・攻撃・速く泳ぐと減る。多いほど長く走れる。0になると上限の1/4まで回復するまで走れない（1ポイント：上限+10）`,
      o2: `水の中で息が続く長さ。いまは約${Math.round(p.maxO2 / 5)}秒。なくなると溺れてダメージを受ける（1ポイント：+4秒）`,
      fd: `おなかの上限。満腹から空になるまで、いまは${mins(p.maxFd, 0.055)}（走ると早く、寒いとさらに早く減る）。0になると飢えでダメージ（1ポイント：上限+10）`,
      wa: `水分の上限。満タンから空になるまで、いまは${mins(p.maxWa, 0.085)}（走ると早く、暑いとさらに早く減る）。0になると脱水でダメージ（1ポイント：上限+10）`,
      wt: `持てる重さ（kg）。8割を超えると歩くのが遅くなり、超えると動けなくなる（1ポイント：+10kg）`,
      me: `素手と近接武器（斧・剣・槍など）で与えるダメージと気絶値。弓や銃は変わらない（1ポイント：+5%）`,
      sp: `歩く・走る・泳ぐ速さ。恐竜に乗っている時の速さは変わらない（1ポイント：+2%）`,
      fo: `寒さ・暑さへの強さ（いまは平気な温度が上下に${p.fort * 0.5}℃広い）と、気絶のしにくさ（気絶値のたまり方-${p.fort * 0.5}%、気絶値の上限+${p.fort * 2}）（1ポイント：±1℃・-1%・上限+4）`,
      cr: `クラフトにかかる時間が短くなる（いまは${Math.round(p.craftMul * 100)}%の速さ）（1ポイント：+10%）`,
    };
    const COL = { hp: '#e5534b', st: '#e8c547', o2: '#5ec8ff', fd: '#d9913a', wa: '#3fa8ff', wt: '#b08a5a', me: '#ff7a5a', sp: '#8ae06a', fo: '#9aa6b8', cr: '#c58aff' };
    const fr = { hp: [p.hp, p.maxHp], st: [p.st, p.maxSt], o2: [p.o2, p.maxO2], fd: [p.fd, p.maxFd], wa: [p.wa, p.maxWa], wt: [p.weight, p.maxWt], me: [p.meleeMul, 3], sp: [p.speedMul, 2], fo: [p.fort, 100], cr: [p.craftMul, 4] };
    h += `<div class="arkStats">`;
    for (const [k, [n]] of Object.entries(PSTAT)) { const b = fr[k]; h += this.arkRow(`<span style="color:${COL[k]}">${IC[k]}</span>`, n, `+${p.sl[k]}`, cur[k], b ? b[0] / b[1] : null, COL[k], `<button data-a="stat" data-k="${k}" ${p.pts > 0 ? '' : 'disabled'} class="aplus" title="${GAIN[k]}">＋<small>${GAIN[k]}</small></button>`, DESC[k]); }
    h += `</div><div class="sumline">気絶値 ${Math.round(p.tor)}/${p.maxTor}　テイム数 ${p.tames}　討伐数 ${p.kills}　プレイ時間 ${fmtT(p.playT)}<br><small class="dim">※一度振った能力値ポイントは戻せません</small></div>`;
    return h;
  }
  rCont() {
    const c = this.open.cont, p = G.player; let h = '';
    if (c.k === 'tame') {
      const cr = G.cr.get(c.id); if (!cr || !cr.ko || cr.tamed) { if (cr && cr.tamed) { this.openCreature(cr); return ''; } return '<div class="empty">目を覚ました…</div>'; }
      const s = SPECIES[cr.sp], st = calcStats(cr); const tm = G.isHost ? (cr.tame ? { tor: cr.tor, tm: st.tor, pr: cr.tame.prog, ef: cr.tame.eff } : null) : G.cr.tm.get(cr.id);
      h += `<div class="ctitle">💤 ${s.n} Lv${cr.lv} ${cr.sex === 'M' ? '♂' : '♀'}</div>`;
      if (tm) h += `<div class="bar2"><label>テイム</label><div class="b"><i style="width:${pct(tm.pr, 1)};background:#e9c44a"></i></div><span>${Math.floor(tm.pr * 100)}%</span></div><div class="bar2"><label>気絶値</label><div class="b"><i style="width:${pct(tm.tor, tm.tm)};background:#a676ff"></i></div><span>${Math.round(tm.tor)}</span></div><div class="sumline">テイム効率 ${Math.round(tm.ef * 100)}%（攻撃すると下がる・好物ほど下がりにくい）　完了ボーナス +${Math.floor(cr.lv * 0.5 * tm.ef)}Lv（最大で野生Lvの50%）</div>`;
      const foods = {}; for (const it of p.inv) { const v = tameFoodValue(cr.sp, it.id, ITEMS); if (v > 0) foods[it.id] = (foods[it.id] || 0) + it.q; }
      h += `<div class="ctitle">好物を入れる <small>${s.diet === 'herb' ? '草食：キブル＞メジョベリー＞他のベリー' : '肉食：キブル＞極上の生肉＞生肉'}</small></div><div class="foods">${Object.entries(foods).sort((a, b) => tameFoodValue(cr.sp, b[0], ITEMS) - tameFoodValue(cr.sp, a[0], ITEMS)).map(([id, q]) => `<div>${iconHTML(id)} ${item(id).n} ×${q} <button data-a="feedId" data-id="${id}" class="mini">1個</button><button data-a="feedId" data-id="${id}" data-all="1" class="mini">全部</button></div>`).join('') || '<span class="dim">対応する食料を持っていない</span>'}</div>`;
      h += `<div class="ctitle">麻酔（気絶値を回復）</div><div class="foods"><div>🍇 ナルコベリー ×${Inv.count(p.inv, 'narco')} <button data-a="narc" data-id="narco" class="mini">与える</button></div><div>💊 麻酔薬 ×${Inv.count(p.inv, 'narcotic')} <button data-a="narc" data-id="narcotic" class="mini">与える</button></div></div>`;
    } else if (c.k === 'dino') { const cr = G.cr.get(c.id); if (!cr) return '<div class="empty">—</div>'; const st = calcStats(cr); const w = Inv.weight(this.contInv() || []); h += `<div class="ctitle">${esc(cr.name)} のインベントリ <span>⚖️ ${w.toFixed(1)}/${Math.round(st.wt)}</span></div><div class="sumline">鞍（${item('saddle_' + cr.sp).n}）や食料を入れてください</div>`; }
    else if (c.k === 'st') {
      const s = G.build.st.get(c.id); if (!s) return '<div class="empty">—</div>';
      h += `<div class="ctitle">${s.t === 'tekport' ? `🌀 ${esc(s.name || structName(s.t))}` : structName(s.t)} <small>${s.inv.length}/${CONTAINER[s.t]}枠</small></div>`;
      if (s.t === 'tekport') h += `<div class="sumline dim">🌀 TEKテレポーターでの転送はなくなりました。テレポートは右上の🌀ボタンから、いつでもできます</div>`; // v11.8
      const elec = ELEC.has(s.t) || s.t === 'gen', pwd = G.build.powered(s);
      if (G.build.canLight(s)) h += `<div class="sumline"><button data-a="toggleOn" class="${s.on ? 'on' : ''}">${s.on ? (elec ? '⏻ 電源オフ' : '🔥 消す') : (elec ? '⚡ 電源オン' : '🔥 火を点ける')}</button> ${s.t === 'campfire' ? '生肉を入れると焼ける。木材は木炭になる' : s.t === 'forge' ? '金属鉱石→インゴット／原油3+皮6→ガソリン' : s.t === 'iforge' ? '精錬炉の5倍の速さ（金属鉱石→インゴット／原油3+皮6→ガソリン）' : s.t === 'igrill' ? '生肉・極上の生肉を4倍の速さでまとめて焼く' : s.t === 'gen' ? 'ガソリン1つで約10分。まわり30mの電気機器に自動で配線' : s.t === 'turret' ? '高度なライフル弾を入れておくと、40m以内の敵を自動で撃つ' : s.t === 'chem' ? 'すり鉢のレシピを3倍の速さで作れる' : s.t === 'fab' ? '燃料：ガソリン' : s.t === 'fridge' ? '燃料：ガソリン（1つで約20分）' : '燃料：木材・わら'}</div>`;
      if (ELEC.has(s.t)) h += `<div class="sumline">${pwd ? '⚡ 発電機から電気が来ています（燃料いらず）' : NEEDPOW.has(s.t) ? '⚠️ 電気が来ていません（30m以内に動いている発電機が必要）' : '🔌 発電機の近く（30m以内）に置くと、ガソリンなしで動きます'}</div>`;
      // v9：腐敗の速さと、時間で進む加工の説明
      const SPN = { bin: '🧂 中の食べ物は腐りにくい（1/4の速さ）。焼いた肉＋保存塩＋繊維を入れておくと、40秒ごとに干し肉ができる', fridge: s.on && ((s.fuelT || 0) > 0 || pwd) ? '❄️ 冷えています：中の食べ物はほとんど腐らない（1/16の速さ）' : '⚠️ 電源が入っていない（ガソリンを入れて電源オン）。今は普通の速さで腐る', compost: '♻️ 腐った肉2＋わら4 → 約45秒で肥料1つ', trough: '🥣 幼年（成長10%）以上の恐竜は、まわり25mからここの食べ物を自分で食べにくる（ベビーは持ち物へ手渡しのみ）。肉食は肉・干し肉、草食はベリー、キブルはどちらも', crop: `🌱 肥料1つでベリーが4回とれる（約1分ごと）${s.fz > 0 ? `　残り${s.fz}回` : ''}`, box_s: '中の食べ物は普通の速さで腐る（恐竜の持ち物は1/2、冷蔵庫は1/16）', box_l: '中の食べ物は普通の速さで腐る（恐竜の持ち物は1/2、冷蔵庫は1/16）' };
      if (SPN[s.t]) h += `<div class="sumline">${SPN[s.t]}</div>`;
    } else if (c.k === 'drop') { const d = G.build.drops.get(c.id); h += `<div class="ctitle">${d && d.kind === 'supply' ? '📦 補給物資' : d && d.kind === 'bag' ? '💀 遺体バッグ' : d && d.kind === 'stash' ? `🧳 ${esc(d.name || '')}の荷物（ファストトラベルで置いていった物）` : d && d.kind === 'loot' ? `💰 ${esc(d.name || '')}の戦利品` : d && d.kind === 'chest' ? '📦 収納箱の中身（「全部取る」でまとめて回収）' : '👜 アイテム'}</div>`; }
    const inv = this.contInv() || [];
    /* v11：種類ごとの一覧。「取る」で、その種類だけを全部取り出せる */
    const kinds = new Map(); if (c.k !== 'tame') for (const s of inv) kinds.set(s.id, (kinds.get(s.id) || 0) + s.q);
    const ksel = this.sel && this.sel.src === 'c' ? this.selStack() : null;
    h += `<div class="grid">${inv.map(s => this.cell(s, 'c')).join('') || '<div class="empty">空っぽ</div>'}</div>`;
    if (ksel) h += `<div class="cbar">${iconHTML(ksel.id)} <b>${esc(stackName(ksel))}</b>${ksel.q > 1 ? ' ×' + ksel.q : ''} <button data-a="move" data-all="1">取る</button>${ksel.q > 1 ? '<button data-a="move" class="mini">1個</button>' : ''}${ksel.q > 10 ? '<button data-a="moveN" data-n="10" class="mini">10個</button>' : ''}${ksel.q > 3 ? `<button data-a="moveN" data-n="${Math.floor(ksel.q / 2)}" class="mini">半分</button>` : ''}</div>`;
    if (kinds.size > 1) h += `<div class="ctitle small">種類ごとに取り出す</div><div class="kinds">${[...kinds].map(([id, q]) => `<button data-a="takeType" data-id="${id}" class="kind" title="${esc(item(id).n)}をすべて取る">${iconHTML(id)}<span>${esc(item(id).n)}</span><b>×${q}</b></button>`).join('')}</div>`;
    const myBag = c.k === 'drop' && (() => { const dr = G.build.drops.get(c.id); return dr && dr.kind === 'bag' && dr.own === G.code && dr.lay; })();
    h += `<div class="rb-sep"></div><div class="rb"><button data-a="takeAll"${myBag ? ' class="give"' : ''}>${myBag ? '🎒 全部拾う（死ぬ前の装備・並びに戻す）' : 'すべて取る'}</button>${c.k === 'st' || c.k === 'dino' ? '<button data-a="moveAll">すべて移す（ホットバー以外）</button>' : ''}${c.k === 'st' ? '<button data-a="demolish" class="danger mini">取り壊す</button>' : ''}</div>`;
    return h;
  }
  rCreature() {
    const c = G.cr.get(this.open.id); if (!c) { this.close(); return ''; } const s = SPECIES[c.sp], st = calcStats(c); const mine = true;
    const hpPct = G.isHost ? c.hp / st.hp : (c.hpPct ?? c.hp / st.hp);
    let h = `<div class="phead"><b>${s.ride ? '🦖' : '🐾'} ${esc(c.name)}</b><span class="dim">${s.n} Lv${c.lv} ${c.sex === 'M' ? '♂' : '♀'}${c.mut ? ` 変異${c.mut}` : ''}</span><button data-a="close" class="x">✕</button></div><div class="pbody two"><div class="col">`;
    const pend = c.pend || 0, need = tameXpNeed(c.tl);
    h += `<div class="arkHead"><div class="alv"><small>レベル</small><b>${c.lv}</b></div><div class="axp"><div class="anm">${esc(c.name)} <small class="dim">テイム後 ${c.tl}/${MAX_TAME_LV}</small></div><div class="xpb"><i style="width:${pct(c.xp, need)}"></i><span>${Math.floor(c.xp)} / ${need} XP</span></div></div></div>`;
    h += `<div class="arkPts"><span class="${pend ? 'hot' : ''}">⭐ 能力値ポイント <b>${pend}</b></span><span class="dim">恐竜のレベルが上がるごとに1ポイント</span></div>`;
    if (pend > 0) h += `<div class="ptsBanner">＋で能力値を上げよう。<b>一度振ったポイントは戻せません</b></div>`;
    { const ab = abilityText(s, c.sp); if (ab) h += `<div class="abil">${ab}</div>`; }
    const w = c.invW ?? Inv.weight(c.inv || []);
    // v9：ARK式「種族の基礎値（Lv1・100%） × 倍率（％）」で表示
    const CUR = { hp: [hpPct * st.hp, st.hp], st: [c.st ?? st.st, st.st], fd: [c.fd, st.fd], wt: [w, st.wt], me: [st.me, 4], sp: [st.sp, 2.5] }, IC = { hp: pict('hp'), st: pict('st'), fd: pict('fd'), wt: pict('wt'), me: pict('me'), sp: pict('sp') }, COL = { hp: '#e5534b', st: '#e8c547', fd: '#d9913a', wt: w > st.wt ? '#ff4a3a' : '#b08a5a', me: '#ff7a5a', sp: '#8ae06a' };
    const BASE = { hp: s.hp, st: s.st, fd: s.fd, wt: s.wt }, SPD = speeds(c.sp), mul = (k) => Math.round(statMul(c, k) * 100);
    const TDESC = { hp: `体力の上限。0になると死んでしまう。基礎 ${s.hp}（野生1pt：+${GW.hp * 100}%／テイム後1pt：+${(GT.hp * 100).toFixed(1)}%）`, st: `走る・飛ぶ・泳ぐ・攻撃で減る。0だと走れず、飛ぶ恐竜は着地。0のまま攻撃し続けると気絶値が上がる。基礎 ${s.st}（1pt：+${GT.st * 100}%）`,
      fd: `おなかの上限。持ち物の食料を自分で食べる。0になると体力が減り、餓死することもある。基礎 ${s.fd}（1pt：+${GT.fd * 100}%）`, wt: `持てる重さ。上限の6割を超えると遅くなり、超えると動けない（持てるのは2倍まで）。基礎 ${s.wt}（1pt：+${GT.wt * 100}%）`,
      me: `実ダメージ＝技の基礎ダメージ ${s.me} × この％。採取量も増える（野生1pt：+${GW.me * 100}%／テイム後1pt：+${(GT.me * 100).toFixed(1)}%）`, sp: s.fly ? `飛行生物は速さを上げられない（100%固定）。歩き ${SPD.walk}・飛行 ${SPD.fly.toFixed(1)} m/秒` : `野生では常に100%（野生の速度ポイントは効かない）。テイム後だけ1pt：+${GT.sp * 100}%。歩き ${SPD.walk}・走り ${SPD.sprint}・泳ぎ ${SPD.swim.toFixed(1)} m/秒` };
    h += `<div class="arkStats">`; for (const k of STAT_KEYS) { const [a, b] = CUR[k]; const v = k === 'me' || k === 'sp' ? Math.round(st[k] * 100) + '%' : `${Math.round(a)} / ${Math.round(b)}`;
      const sub = `${BASE[k] ? `${BASE[k]}×${mul(k)}%　` : ''}野生${c.w[k] || 0}${k === 'sp' && (c.w.sp || 0) ? '(無効)' : ''}+${c.t[k] || 0}`, can = canLevel(c.sp, k);
      h += this.arkRow(`<span style="color:${COL[k]}">${IC[k]}</span>`, STAT_N[k], sub, v, a / b, COL[k], pend > 0 ? (can ? `<button data-a="cmd" data-c="lvl" data-v="${k}" class="aplus">＋</button>` : `<button class="aplus off" disabled title="飛行生物は速度を上げられない">🔒</button>`) : '', TDESC[k]); }
    { const tor = G.isHost ? c.tor || 0 : (c.torPct || 0) * st.tor; h += this.arkRow(`<span style="color:#a676ff">${pict('tor') || '💤'}</span>`, '気絶値', `基礎 ${s.tor}×${Math.round(st.tor / s.tor * 100)}%（Lvで自動）`, `${Math.round(tor)} / ${Math.round(st.tor)}`, tor / st.tor, '#a676ff', '', '打撃・麻酔で上がり、上限で気絶（野生はテイムできる状態）。レベルが高いほど上限が高い。ポイントでは上げられない'); }
    h += `</div>${w > st.wt ? `<div class="sumline bad">🏋️ 重量オーバー：持ち物を減らすか重量を上げるまで動けません</div>` : ''}${c.imp ? `<div class="sumline">刷り込み ${Math.round(c.imp * 100)}%</div>` : ''}`;
    if (c.baby) { const b = c.baby, g = growthStage(c), by = b.by || c.owner; // v10：成長段階・お世話
      h += `<div class="sumline">🍼 <b>${g.n}</b>（成長 ${(b.mat * 100).toFixed(1)}%）　💗 刷り込み ${Math.round(b.imp * 100)}%　育ての親：${esc(G.game.nameOf(by))}<br>${this.babyWantText(c) ? `<b class="ok">おねだり：${this.babyWantText(c)}</b>` : `次のおねだりまで ${fmtT(Math.max(0, b.impT || 0))}`}<br>${g.k === 'baby' ? 'ベビー：持ち物に直接エサを入れないと食べられない（体が小さく、少ししか持てない）' : 'まわり25mのエサ箱からも自分で食べる'}。成長10%で幼年・50%で青年・100%で成体（乗る・交配ができる）。飼い主がいない間は成長も空腹も止まる<br>刷り込み100%で体力・近接・重量・速さ+20%、育ての親が乗ると攻撃+30%・被ダメージ-30%</div>`; }
    if (c.gest > 0) h += `<div class="sumline">🤰 妊娠中：あと${fmtT(c.gest)}</div>`;
    if (c.mate && c.mateP > 0) h += `<div class="sumline">💕 交配中 ${Math.floor(c.mateP * 100)}%</div>`; else if (c.mateCd > 0 && c.sex === 'F') h += `<div class="sumline">交配クールダウン ${fmtT(c.mateCd)}</div>`;
    h += `</div><div class="col right"><div class="cmds">`;
    if (s.ride && !c.baby) h += `<button data-a="ride" class="big">🐎 乗る</button>`;
    h += `<button data-a="dinoInv">🎒 インベントリ</button><button data-a="cmd" data-c="name">✏️ 名前</button>`;
    h += `<div class="cg"><span>命令</span>${[['follow', 'ついてこい'], ['stay', '待機'], ['wander', 'うろつく']].map(([k, n]) => `<button data-a="cmd" data-c="${k}" class="${c.cmd === k ? 'on' : ''}">${n}</button>`).join('')}</div>`;
    h += `<div class="cg"><span>攻撃性</span>${[['passive', '受動'], ['neutral', '中立'], ['aggressive', '攻撃的']].map(([k, n]) => `<button data-a="cmd" data-c="aggr" data-v="${k}" class="${c.aggr === k ? 'on' : ''}">${n}</button>`).join('')}</div>`;
    h += `<div class="cg"><span>繁殖</span><button data-a="cmd" data-c="mate" data-v="${!c.mate}" class="${c.mate ? 'on' : ''}">交配${c.mate ? 'ON' : 'OFF'}</button>${s.egg && c.sex === 'F' ? `<button data-a="cmd" data-c="eggs" data-v="${!c.layEggs}" class="${c.layEggs ? 'on' : ''}">無精卵${c.layEggs ? 'ON' : 'OFF'}</button>` : ''}</div>`;
    if (c.baby && c.baby.want && c.baby.want !== 'walk') h += `<div class="cg"><span>お世話</span><button data-a="care">${c.baby.want === 'cuddle' ? '🤲 なでる' : `🍖 ${esc(item(c.baby.food || 'kib_b').n)}をあげる`}</button></div>`;
    h += `<button data-a="cmd" data-c="release" class="danger mini">野生に返す</button></div><div class="tips">・交配：オスとメス両方を「交配ON」にして近くに置く<br>・受精卵は18〜36℃で孵化（焚き火のそばが◎）<br>・子は両親の良い能力を受け継ぎやすい／まれに突然変異<br>・鞍をインベントリに入れると騎乗できる</div></div></div>`;
    return h;
  }
  // v11：ベッド・テレポーターの名前を変える
  renameHtml(s) { return `<div class="renm"><input id="renIn" maxlength="16" value="${esc(s.name || '')}" placeholder="名前"><button data-a="rename" class="mini">名前を変える</button></div>`; }
  // v11.3：転送の範囲（小・中・大）の選択
  tpSizeHtml(kind, modal = '') { const sz = this.tpSize || 0, R = TP_SIZES[kind]; return `<div class="tpSize">${['小', '中', '大'].map((n, i) => `<button data-a="tpSize" data-d="${i}" ${modal ? `data-m="${modal}"` : ''} class="${i === sz ? 'on' : ''}">${n}<small>半径${R[i]}m${kind === 'tek' ? `・エレメント${i + 1}` : ''}</small></button>`).join('')}</div>`; }
  tpCoord(x, z) { return `${(50 + z / (HALF * 2) * 100).toFixed(1)}, ${(50 + x / (HALF * 2) * 100).toFixed(1)}`; }
  // v11：TEKテレポーター：行き先の一覧（コンソール）
  tekHtml(id, s) {
    const p = G.player, now = G.game.now(), cd = 0, el = Inv.count(s.inv, 'element') + Inv.count(p.inv, 'element'), sz = this.tpSize || 0, cost = sz + 1, busy = G.game.tpBusy(id);
    let h = `<div class="ctitle">🌀 転送コンソール</div><div class="sumline">光の円の中にいる全員（仲間・乗っている恐竜・テイムした恐竜）を、円の中で30秒待つとまとめて転送します（いつでも使えます・クールタイムなし）。円から出ると転送されません。今：エレメント ${el}${cd > 0 ? `・⏳充電中 ${fmtCd(cd)}` : ''}${busy ? `・転送シーケンス中（あと${G.game.tpLeft(busy)}）` : ''}</div>`;
    h += `<div class="sumline dim">転送サイズ</div>${this.tpSizeHtml('tek')}${this.renameHtml(s)}`;
    const list = [...G.build.st].filter(([k, q]) => q.t === 'tekport' && k !== id);
    if (!list.length) h += '<div class="empty">ほかのTEKテレポーターがありません（行き先にもう1台置こう）</div>';
    for (const [k, q] of list) { const qc = 0, qb = G.game.tpBusy(k); h += `<div class="tpRow"><b>🌀 ${esc(q.name || 'テレポーター')}</b><small class="co">📍${this.tpCoord(q.x, q.z)}</small><small>${esc(G.game.nameOf(q.by))}・${Math.round(Math.hypot(q.x - s.x, q.z - s.z))}m</small><button data-a="tekGo" data-d="${k}" class="mini" ${qb || el < cost || busy ? 'disabled' : ''}>${qb ? '転送中' : el < cost ? `エレメント${cost}` : '転送開始'}</button></div>`; }
    return h;
  }
  // v11.8：パソコンのキー操作の一覧（メニュー → 操作）
  showKeys() {
    const K = [
      ['移動・視点', [['W A S D', '移動'], ['マウス', '視点を回す（動かすだけで回る）。クリックでマウスを固定、Escで解除'], ['Space', 'ジャンプ／泳いでいる時は上へ／空を飛ぶ恐竜は飛び立つ・上昇'], ['Shift', 'ダッシュ'], ['C・左Ctrl', 'しゃがむ（切り替え）。空を飛ぶ恐竜に乗っている時は左Ctrlで下降'], ['V', '視点の切り替え（1人称・3人称）']]],
      ['行動', [['Z', '望遠鏡をのぞく・戻る（装備不要）'], ['左クリック', '攻撃・道具を使う・建物を置く'], ['右クリック（押している間）', 'ねらう（望遠鏡・双眼鏡・スコープはズーム）'], ['E', '調べる・拾う・開ける・恐竜に乗る／降りる・水を飲む'], ['E（長押し）', '倒れた仲間を起こす'], ['1〜0・ホイール', 'ホットバーの切り替え'], ['R', 'リロード（建物を持っている時は回転）'], ['Q', '建物を回転'], ['G', '持っている物を落とす'], ['F', '恐竜に乗っている時：生き物をつかむ／はなす'], ['X', '乗っていない時：口笛ホイール'], ['N', '暗視ゴーグルのオン・オフ']]],
      ['恐竜に乗って戦う', [['左クリック（長押しで連続）', 'メイン攻撃（噛みつき・ひっかき・角突きなど）'], ['右クリック', 'サブ攻撃・特殊攻撃（尻尾なぎ払い・踏みつけ・突進・飛びかかり・つかむ。ワイバーンは長押しでブレス）'], ['C（X）', '第3アクション（威嚇咆哮・転がるなど）'], ['カメラの向き', '向けた方へ首と体を回して攻撃する（斜め前・横の相手にも当たる）']]],
      ['恐竜への命令', [['T（短く押す）', 'ねらった自分の恐竜に「こっちに来い」／野生をねらうと仲間がその相手を攻撃'], ['T（長押し）', '命令ホイール（ねらった1体、または口笛で全員）'], ['H', '待機（ここで待て）'], ['U', '攻撃しろ（ねらった相手）'], ['遠くの自分の恐竜をねらって E', '呼んで、そばに来たら自動で乗る']]],
      ['画面', [['I・Tab', 'インベントリ'], ['K', '能力・スキルボード'], ['M', '地図'], ['O', '🌀 テレポート'], ['J', 'ノート'], ['P', 'パーティー'], ['B・中クリック', 'ピンを置く'], ['Enter', 'チャット'], ['Esc', 'メニュー（マウスの固定も解除）']]],
    ];
    let h = `<h2>⌨️ パソコンのキー操作</h2><div class="keysWrap">`;
    for (const [t, L] of K) h += `<div class="keysCol"><div class="ctitle">${t}</div><table class="keys">${L.map(([k, d]) => `<tr><td><kbd>${esc(k)}</kbd></td><td>${esc(d)}</td></tr>`).join('')}</table></div>`;
    h += `</div><div class="rb"><button data-a="modalClose">閉じる</button></div>`; this.modalHtml(h);
  }
  // v11.8：🌀テレポート（右上のボタン）：目覚める場所1〜8から見た東西南北へ。光の円の中で30秒待つと、円の中の全員（仲間・テイムした恐竜も）が移動
  showTpNav() {
    const W = G.world, p = G.player, t = this.tpNav || (this.tpNav = { i: 0, d: 'e' }); if (this.tpSize == null) this.tpSize = 1;
    const DIR = [['n', '北'], ['e', '東'], ['s', '南'], ['w', '西']], dn = (DIR.find(q => q[0] === t.d) || DIR[1])[1], dest = G.game.navDest(t.i, t.d), sp = W.spawns[t.i] || W.spawns[0];
    const marks = [{ key: 'me', x: p.pos.x, z: p.pos.z, n: '今', col: '#ff8a6a' }];
    W.spawns.forEach((q, i) => marks.push({ key: 'r' + i, x: q.x, z: q.z, n: String(i + 1), col: i === t.i ? '#7fe0ff' : '#b8c8d0' }));
    if (dest) marks.push({ key: 'dest', x: dest.x, z: dest.z, n: '◎', col: '#3affd0' });
    let h = `<h2>🌀 テレポート</h2><div class="spawnWrap"><div class="spawnMap"><canvas id="spawnC" width="480" height="480"></canvas></div><div class="spawnList tpNavL">`;
    h += `<div class="sub small">目覚める場所の番号と方角を選ぶと、その場所から見てその方角へ約600m先に転送します（海や崖なら少しずらします）。あなたのまわりに光の円が出て、<b>円の中で30秒待つと円の中の全員（仲間・テイムした恐竜も）</b>がいっしょに移動します。<b>空中では使えません</b>。</div>`;
    h += `<div class="sumline dim">① 行き先の番号</div><div class="tpNums">${W.spawns.map((q, i) => `<button data-a="tpNav" data-i="${i}" class="${i === t.i ? 'on' : ''}"><b>${i + 1}</b><small>${esc(q.n)}</small></button>`).join('')}</div>`;
    h += `<div class="sumline dim">② 方角（${t.i + 1}の場所から見て）</div><div class="tpDirs">${DIR.map(([k, n]) => `<button data-a="tpNav" data-d="${k}" class="${k === t.d ? 'on' : ''}">${n}</button>`).join('')}</div>`;
    h += `<div class="sumline dim">③ 転送の範囲（円の大きさ）</div>${this.tpSizeHtml('nav', 'nav')}`;
    h += dest ? `<div class="sumline">行き先：<b>${t.i + 1}. ${esc(sp.n)}</b> の${dn}側 約${Math.round(dest.d)}m（ここから${Math.round(Math.hypot(dest.x - p.pos.x, dest.z - p.pos.z))}m）</div>` : `<div class="sumline bad">その方角は海や崖で転送できません。ほかの方角を選んでください</div>`;
    h += `</div></div><div class="rb"><button data-a="tpNavGo" class="big give" ${dest ? '' : 'disabled'}>🌀 転送開始（30秒）</button><button data-a="modalClose">やめる</button></div>`;
    const keep = this.modal.querySelector('.tpNavL') ? ['.spawnList', '.spawnWrap', '.modalBox'].map(q => { const e = this.modal.querySelector(q); return [q, e ? e.scrollTop : 0]; }).concat([['', this.modal.scrollTop]]) : null; // v11.9：選ぶたびに画面が上に戻らないように
    this.modalHtml(h); this.spawnMarks = marks; this.spawnHi = dest ? 'dest' : 'r' + t.i; if (keep) for (const [q, y] of keep) { const e = q ? this.modal.querySelector(q) : this.modal; if (e) e.scrollTop = y; }
    const step = () => { if (!this.modal.querySelector('#spawnC')) return; const more = this.mapBlocks == null || this.mapBlocks.length > 0; this.mapCanvas(); this.drawSpawnMap(); if (more) requestAnimationFrame(step); }; step();
  }
  rStruct() {
    const s = G.build.st.get(this.open.id); if (!s) { this.close(); return ''; }
    let h = `<div class="phead"><b>${structName(s.t)}</b><button data-a="close" class="x">✕</button></div><div class="pbody">`;
    const mat = s.t.split('_')[0]; h += `<div class="sumline">耐久 ${Math.round(s.hp)}</div>`;
    if (s.t === 'bed' || s.t === 'bag') { const cd = 0;
      h += `<div class="sumline">死亡時にここから目覚められます${s.t === 'bag' ? '（寝袋は3回で壊れる）' : ''}</div>`;
      h += `<div class="sumline">${s.by ? `持ち主：${esc(G.game.nameOf(s.by))}` : ''}</div>${this.renameHtml(s)}`;
      if (s.t === 'bed') h += `<div class="sumline dim">死んだ時にここで目覚められます（ベッドへのテレポートはできません。テレポートは右上の🌀から）</div>`; }
    if (s.t === 'torchstand') h += `<button data-a="toggleOn">${s.on ? '消す' : '点ける'}</button>`;
    if (s.t === 'lamp') h += `<div class="sumline">${G.build.powered(s) ? '⚡ 電気が来ています' : '⚠️ 電気が来ていません（30m以内に動いている発電機が必要）'}</div><button data-a="toggleOn">${s.on ? '💡 消す' : '💡 点ける'}</button>`;
    if (s.t === 'c4') h += `<div class="sumline">🧨 起爆装置を持って攻撃ボタンで爆発。取り壊すとC4が戻ります</div>`;
    h += `<div class="rb"><button data-a="demolish" class="danger">取り壊す（素材50%返却）</button></div></div>`; return h;
  }
  rObelisk() {
    const o = G.world.obelisks.find(x => x.id === this.open.ob); const req = BOSS_REQ[o.boss], p = G.player, bs = SPECIES[o.boss], busy = G.game.tpBusy('ob:' + o.id), cd = busy ? busy.t0 + busy.D - G.game.now() : 0;
    let h = `<div class="phead"><b>🗿 ${o.n}　転送ターミナル</b><button data-a="close" class="x">✕</button></div><div class="pbody"><div class="sumline">オベリスクのまわりに光の円が出て、<b>円の中で30秒待つと円の中の全員（仲間・テイムした恐竜も）</b>が転送されます。円から出ると転送されません。${cd > 0 ? `<b>⏳充電中 ${fmtCd(cd)}</b>` : ''}</div>`;
    h += `<div class="sumline dim">転送サイズ</div>${this.tpSizeHtml('ob')}`;
    h += `<div class="tpOpt"><div class="ctitle">⚔️ BOSSアリーナ挑戦：${bs.n}</div><div class="sumline dim">捧げ物を使って守護者の間へ（恐竜は最大20体）。制限時間20分</div><div class="foods">`;
    for (const [id, q] of Object.entries(req)) { const have = Inv.count(p.inv, id); h += `<div class="${have >= q ? 'ok' : 'bad'}">${iconHTML(id)} ${item(id).n} ${have}/${q}</div>`; }
    const can = Inv.hasAll(p.inv, req) && cd <= 0; const b = G.game.boss;
    h += `</div>${b && !b.done ? `<div class="sumline bad">現在 ${SPECIES[b.id].n} と戦闘中</div>` : ''}<button data-a="summon" class="big" ${can && !(b && !b.done) ? '' : 'disabled'}>⚔️ 守護者の間へ転送</button><div class="sumline dim">討伐記録：${p.boss[o.boss] ? '✓ ' + p.boss[o.boss] + '回' : 'なし'}</div></div>`;
    h += `${this.obNetHtml(o.id, cd)}</div>`; return h;
  }
  // v11.3：オベリスク・ビーコンの転送ネットワーク（円の中の全員）
  obNetHtml(fromId, cd = 0) {
    const p = G.player; if (fromId === 'abyss') { const busy = G.game.tpBusy('ob:abyss'); cd = busy ? busy.t0 + busy.D - G.game.now() : 0; }
    let h = '';
    if (fromId !== 'abyss') h += `<div class="tpOpt"><div class="ctitle">🌋 高難度エリアへ移動：深淵の島 ★5</div><div class="sumline dim">${p.lvl < 50 ? '操作する人がLv50から' : 'ワイバーンとLv100〜の野生が棲む島'}</div><button data-a="obTp" data-d="abyss" class="big" ${cd > 0 || p.lvl < 50 ? 'disabled' : ''}>🌋 深淵の島へ転送</button></div>`;
    h += `<div class="ctitle">🌀 転送ネットワーク${cd > 0 ? `<small class="tier">⏳${fmtCd(cd)}</small>` : ''}</div><div class="sumline dim">クールタイムなし・いつでも使えます</div>`;
    for (const o of G.world.obelisks) if (o.id !== fromId) h += `<div class="tpRow"><b style="color:#${o.col.toString(16).padStart(6, '0')}">🗿 ${esc(o.n)}</b><small class="co">📍${this.tpCoord(o.x, o.z)}</small><small>${Math.round(Math.hypot(o.x - p.pos.x, o.z - p.pos.z))}m</small><button data-a="obTp" data-d="${o.id}" class="mini" ${cd > 0 ? 'disabled' : ''}>転送開始</button></div>`;
    return h;
  }
  rBeacon() { const b = G.game.beacons()[0]; return `<div class="phead"><b>🌀 ${b ? esc(b.n) : 'ビーコン'}</b><button data-a="close" class="x">✕</button></div><div class="pbody"><div class="sumline">深淵の島に立つ転送ビーコン。光の円の中の全員を島のオベリスクへ帰します。</div><div class="sumline dim">転送サイズ</div>${this.tpSizeHtml('ob')}${this.obNetHtml('abyss')}</div>`; }
  rMap() { return `<div class="phead"><b>🗺️ 地図</b><span class="dim">${G.day}日目</span><button data-a="mapZoom" class="mini">${this.mapZ === 2 ? '🌐 全体を見る' : '🔍 自分のまわりを拡大'}</button><button data-a="close" class="x">✕</button></div><div class="mapWrap"><canvas id="mapC" width="720" height="720"></canvas><div class="legend">🟡あなた 🔵仲間 🟢恐竜 🛏️ベッド 🗿オベリスク 🕳️洞窟 📜ノート 📦補給　<span class="dim">細い線＝等高線（10mごと・太い線は50m）／濃い茶色＝崖</span>　<b id="mapAlt"></b>　<b>地図をタップするとピンを置けます</b></div></div>`; }
  // 島の地図画像（陰影つき）を少しずつ生成
  mapCanvas() {
    if (!this.mapCv) { const S = 1280; /* v11：地図が広くなったので解像度を上げ、1回に描く行を減らす */ this.mapCv = document.createElement('canvas'); this.mapCv.width = this.mapCv.height = S; this.mapCtx = this.mapCv.getContext('2d'); this.mapCtx.fillStyle = '#123848'; this.mapCtx.fillRect(0, 0, S, S); this.mapS = S; this.mapBlocks = Array.from({ length: S / 32 }, (_, i) => i * 32); }
    if (this.mapBlocks.length) {
      const S = this.mapS, W = G.world, sc = S / (HALF * 2), pr = G.player ? (G.player.pos.z + HALF) * sc : S / 2;
      this.mapBlocks.sort((a, b) => Math.abs(a + 16 - pr) - Math.abs(b + 16 - pr)); this.mapRow = this.mapBlocks.shift();
      const rows = 32; const img = this.mapCtx.createImageData(S, rows);
      const BC = { 1: [222, 204, 150], 2: [96, 142, 62], 3: [58, 102, 46], 4: [88, 98, 62], 5: [236, 240, 244], 6: [92, 70, 60], 7: [140, 132, 118] };
      for (let yy = 0; yy < rows; yy++) {
        const y = this.mapRow + yy, wz = -HALF + (y + 0.5) / sc;
        for (let x = 0; x < S; x++) {
          const wx = -HALF + (x + 0.5) / sc, h = W.terrainH(wx, wz); let c;
          if (h < 0) { const t = clamp(-h / 32, 0, 1); c = [lerp(70, 18, t), lerp(170, 64, t), lerp(170, 104, t)]; if (h > -1.2) c = [lerp(c[0], 200, 0.35), lerp(c[1], 225, 0.35), lerp(c[2], 215, 0.35)]; }
          else {
            // v12.8：高低差がわかる地図：高さで色を変え（低い所は濃く、高い所ほど明るい土色）、北西から光を当てた陰影、10mごとの等高線（50mごとは太め）、崖は濃い茶色
            const b = W.biomeAt(wx, wz); c = (BC[b] || [120, 120, 110]).slice();
            if (W.lavaAt && b === 6 && W.lavaAt(wx, wz, 0)) c = [255, 110, 30];
            const h1 = W.terrainH(wx + 3, wz), h2 = W.terrainH(wx - 3, wz), h3 = W.terrainH(wx, wz + 3), h4 = W.terrainH(wx, wz - 3), hx = h1 - h2, hz = h3 - h4, gr = Math.hypot(hx, hz) / 6;
            if (b !== 5) { const t = clamp((h - 12) / 150, 0, 0.55); c = [lerp(c[0], 214, t), lerp(c[1], 196, t), lerp(c[2], 152, t)]; const lo = clamp(1 - h / 40, 0, 1) * 0.12; c = [c[0] * (1 - lo), c[1] * (1 - lo * 0.6), c[2] * (1 - lo)]; }
            if (gr > 0.85) { const t = clamp((gr - 0.85) * 1.6, 0, 0.7); c = [lerp(c[0], 112, t), lerp(c[1], 92, t), lerp(c[2], 74, t)]; }
            const nx = -hx / 6, nz = -hz / 6, nl = Math.hypot(nx, 1, nz), dl = (nx * -0.6 + 1.1 + nz * -0.6) / (nl * 1.383);
            const shd = clamp(0.38 + dl * 0.78, 0.45, 1.3); c = [c[0] * shd, c[1] * shd, c[2] * shd];
            const fl = (v) => Math.floor(Math.max(0, v) / 10), q = fl(h); if (h > 1 && (fl(h1) !== q || fl(h2) !== q || fl(h3) !== q || fl(h4) !== q)) { const idx = [h1, h2, h3, h4].some(v => Math.floor(Math.max(0, v) / 50) !== Math.floor(h / 50)); const k2 = idx ? 0.55 : 0.74; c = [c[0] * k2, c[1] * k2 * 0.96, c[2] * k2 * 0.9]; }
          }
          const i = (yy * S + x) * 4; img.data[i] = c[0]; img.data[i + 1] = c[1]; img.data[i + 2] = c[2]; img.data[i + 3] = 255;
        }
      }
      this.mapCtx.putImageData(img, 0, this.mapRow);
    }
    return this.mapCv;
  }
  mapMarkers(ctx, P, k, R) { const P2 = P;
    const W = G.world, dot = (x, z, col, r = 4, txt) => { const [a, b] = P(x, z); if (a < -20 || b < -20 || a > R + 20 || b > R + 20) return; ctx.fillStyle = col; ctx.beginPath(); ctx.arc(a, b, r * k, 0, 7); ctx.fill(); ctx.strokeStyle = 'rgba(0,0,0,.6)'; ctx.lineWidth = 1; ctx.stroke(); if (txt) { ctx.font = `${Math.round(12 * k + 1)}px sans-serif`; ctx.fillText(txt, a + 5 * k, b + 4 * k); } };
    for (const o of W.obelisks) dot(o.x, o.z, '#' + o.col.toString(16).padStart(6, '0'), 6, '🗿');
    for (const v of G.pins.map.values()) { const P = PIN[v.k]; if (!P) continue; const [a, b] = P2(v.x, v.z); ctx.save(); ctx.translate(a, b); ctx.rotate(Math.PI / 4); ctx.fillStyle = P.col; ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5; const r = 5.5 * k; ctx.fillRect(-r, -r, r * 2, r * 2); ctx.strokeRect(-r, -r, r * 2, r * 2); ctx.restore(); } // v9：ピン
    for (const c of W.caveEntrances) dot(c.x, c.z, '#222', 4, k > 0.8 ? '🕳️' : '');
    for (const n of W.notes) if (G.player.notes.has(n.id)) dot(n.x, n.z, '#9cf', 2.5);
    { const now = G.game.now(); for (const [, s] of G.build.st) if (s.t === 'bed' || s.t === 'bag') { const cd = 0; dot(s.x, s.z, cd > 0 ? '#999' : '#fff', 3, k > 0.8 ? '🛏️' + (cd > 0 ? '⏳' + fmtCd(cd) : '') : ''); } else if (s.t === 'tekport') dot(s.x, s.z, '#40f0ff', 4, k > 0.8 ? '🌀' : ''); }
    for (const b of G.game.beacons()) dot(b.x, b.z, '#9a6aff', 5, '🌀');
    for (const d of G.build.drops.values()) if (d.kind === 'supply' && d.x < HALF) dot(d.x, d.z, '#' + (d.col || 0xffffff).toString(16).padStart(6, '0'), 4, k > 0.8 ? '📦' : ''); else if (d.kind === 'bag' && d.x < HALF) dot(d.x, d.z, '#3f6', d.own === G.code ? 6 : 4, '💀');
    for (const c of G.cr.list.values()) if (c.tamed && c.x < HALF && c.x > -HALF) dot(c.x, c.z, '#4e4', 3);
    const pp = G.player.pos; for (const c of G.cr.list.values()) if (c.alpha && !c.dead && !c.tamed && c.area === 's' && Math.hypot(c.x - pp.x, c.z - pp.z) < 300) dot(c.x, c.z, '#ff2a1a', 4.5, '☠️');
    for (const r of G.remote.values()) if (r.x < HALF && r.x > -HALF) dot(r.x, r.z, '#48f', 5, k > 0.8 ? r.name : '');
    const p = G.player.pos; if (p.x < HALF && p.x > -HALF) { const [a, b] = P(p.x, p.z); const y = G.input && G.input.I ? G.input.I.camYaw : G.player.yaw;
      ctx.fillStyle = 'rgba(255,240,150,.18)'; ctx.beginPath(); ctx.moveTo(a, b); ctx.arc(a, b, 34 * k, Math.PI / 2 - y - 0.55, Math.PI / 2 - y + 0.55); ctx.closePath(); ctx.fill();
      const py = G.player.yaw; ctx.fillStyle = '#ffd400'; ctx.strokeStyle = '#000'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(a + Math.sin(py) * 10 * k, b + Math.cos(py) * 10 * k); ctx.lineTo(a + Math.sin(py + 2.5) * 7 * k, b + Math.cos(py + 2.5) * 7 * k); ctx.lineTo(a + Math.sin(py - 2.5) * 7 * k, b + Math.cos(py - 2.5) * 7 * k); ctx.closePath(); ctx.fill(); ctx.stroke(); }
  }
  // v11：地図の見える範囲（全体／自分のまわり2倍）。中心 cx,cz と半分の幅 vh（ワールド座標）
  mapView() { if (this.mapZ !== 2 || !G.player) return { cx: 0, cz: 0, vh: HALF }; const vh = HALF / 2.2, p = G.player.pos; return { cx: clamp(p.x, -HALF + vh, HALF - vh), cz: clamp(p.z, -HALF + vh, HALF - vh), vh }; }
  // v11：画面の高さに合わせて地図の大きさを決める（スマホの横向きでも下が切れない）
  fitMap() { const cv = $('#mapC'); if (!cv) return; const w = cv.parentElement, lg = w.querySelector('.legend'); cv.style.maxHeight = 'none'; cv.style.width = cv.style.height = '40px';
    const s = Math.floor(Math.min(w.clientWidth - 12, w.clientHeight - (lg ? lg.offsetHeight + 4 : 0) - 12)); cv.style.width = cv.style.height = Math.max(120, s) + 'px';
    if (!this._mapRs) { this._mapRs = true; addEventListener('resize', () => setTimeout(() => this.open && this.open.kind === 'map' && this.fitMap(), 120)); } }
  // v12.5：洞窟の中の地図（歩いて見た所だけ。高さで明るさ、水・溶岩・毒ガスは色で）
  drawCaveMap(ctx, S, zone, span) {
    const p = G.player.pos, seen = zone.seen; ctx.fillStyle = '#0c0a09'; ctx.fillRect(0, 0, S, S); if (!seen) return;
    const C = zone.C, k = S / span, x0 = p.x - span / 2, z0 = p.z - span / 2, gx0 = Math.max(0, Math.floor((x0 - zone.ox) / C)), gz0 = Math.max(0, Math.floor((z0 - zone.oz) / C)), gx1 = Math.min(zone.W - 1, Math.ceil((x0 + span - zone.ox) / C)), gz1 = Math.min(zone.Hh - 1, Math.ceil((z0 + span - zone.oz) / C));
    for (let gz = gz0; gz <= gz1; gz++) for (let gx = gx0; gx <= gx1; gx++) { const i = gz * zone.W + gx; if (!seen[i] || !zone.grid[i]) continue; const f = zone.fl[i], h = zone.fh[i], b = Math.max(40, Math.min(200, 120 + h * 7));
      ctx.fillStyle = f & 2 ? '#e8601c' : f & 1 ? '#2a6a8a' : f & 4 ? '#5a7a2a' : zone.grid[i] === 2 ? `rgb(${b * 0.8},${b * 0.6},${b * 0.4})` : `rgb(${b},${b * 0.95},${b * 0.88})`;
      ctx.fillRect((zone.ox + gx * C - x0) * k, (zone.oz + gz * C - z0) * k, C * k + 0.6, C * k + 0.6); }
    const dot = (x, z, col, r, t) => { const X = (x - x0) * k, Z = (z - z0) * k; if (X < -10 || Z < -10 || X > S + 10 || Z > S + 10) return; ctx.fillStyle = col; ctx.beginPath(); ctx.arc(X, Z, r, 0, 6.29); ctx.fill(); if (t) { ctx.font = `${Math.round(r * 2.4)}px sans-serif`; ctx.textAlign = 'center'; ctx.fillText(t, X, Z - r - 2); ctx.textAlign = 'left'; } };
    const si = (x, z) => { const i = Math.floor((z - zone.oz) / C) * zone.W + Math.floor((x - zone.ox) / C); return i >= 0 && seen[i]; };
    dot(zone.exitPos.x, zone.exitPos.z, '#8fd0ff', 4, '出口'); if (si(zone.altar.x, zone.altar.z)) dot(zone.altar.x, zone.altar.z, '#ffd060', 5, '祭壇'); if (zone.ledge && si(zone.ledge.x, zone.ledge.z)) dot(zone.ledge.x, zone.ledge.z, '#60ffb0', 3);
    const yaw = G.player.yaw, X = S / 2, Z = S / 2; ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.moveTo(X + Math.sin(yaw) * 7, Z + Math.cos(yaw) * 7); ctx.lineTo(X + Math.sin(yaw + 2.5) * 5, Z + Math.cos(yaw + 2.5) * 5); ctx.lineTo(X + Math.sin(yaw - 2.5) * 5, Z + Math.cos(yaw - 2.5) * 5); ctx.fill();
  }
  drawMap() {
    const cv0 = $('#mapC'), zn = G.player && G.player.zone; if (cv0 && zn && zn.kind === 'cave') { this.drawCaveMap(cv0.getContext('2d'), cv0.width, zn, 160); return; }
    const cv = $('#mapC'); if (!cv) return; const ctx = cv.getContext('2d'), S = cv.width, V = this.mapView(), sc = S / (V.vh * 2);
    const mc = this.mapCanvas(), k = mc.width / (HALF * 2); ctx.fillStyle = '#123848'; ctx.fillRect(0, 0, S, S);
    ctx.imageSmoothingEnabled = true; ctx.drawImage(mc, (V.cx - V.vh + HALF) * k, (V.cz - V.vh + HALF) * k, V.vh * 2 * k, V.vh * 2 * k, 0, 0, S, S);
    this.mapMarkers(ctx, (x, z) => [(x - V.cx + V.vh) * sc, (z - V.cz + V.vh) * sc], this.mapZ === 2 ? 1.2 : 1, S);
    const ma = $('#mapAlt'); if (ma && G.player && !G.player.zone) ma.textContent = `現在地の標高 ${Math.round(G.world.terrainH(G.player.pos.x, G.player.pos.z))}m`;
  }
  drawMinimap() {
    const cv = $('#mmC'); if (!cv || !G.player) return; const ctx = cv.getContext('2d'), S = cv.width, p = G.player.pos, zone = G.player.zone;
    const mc = this.mapCanvas(), ms = this.mapS, span = 300, k = ms / (HALF * 2), src = span * k;
    if (zone && zone.kind === 'cave' && zone.seen) { this.drawCaveMap(ctx, S, zone, 70); return; }
    if (zone) { ctx.fillStyle = zone.kind === 'cave' ? '#1a1512' : '#2a1a28'; ctx.fillRect(0, 0, S, S); ctx.fillStyle = '#ddd'; ctx.font = 'bold 22px sans-serif'; ctx.textAlign = 'center'; ctx.fillText(zone.kind === 'cave' ? '洞窟の中' : '決戦の地', S / 2, S / 2 + 8); ctx.textAlign = 'left'; return; }
    ctx.fillStyle = '#123848'; ctx.fillRect(0, 0, S, S);
    const sx = (p.x + HALF) * k - src / 2, sz = (p.z + HALF) * k - src / 2;
    ctx.imageSmoothingEnabled = true; ctx.drawImage(mc, sx, sz, src, src, 0, 0, S, S);
    const scale=S/span,mid=S/2,angle=Math.PI/2-(G.input?.I?.camYaw??G.player.yaw);
    ctx.save();ctx.translate(mid,mid);
    ctx.strokeStyle='#eaffff99';ctx.lineWidth=1.6;ctx.setLineDash([5,6]);
    for(const r of [50,100]){ctx.beginPath();ctx.arc(0,0,r*scale,0,Math.PI*2);ctx.stroke()}
    ctx.setLineDash([]);ctx.beginPath();ctx.moveTo(0,0);ctx.arc(0,0,mid*.74,angle-.47,angle+.47);ctx.closePath();ctx.fillStyle='#fff9c244';ctx.fill();
    for(const e of G.world.caveEntrances){
      const x=(e.x-p.x)*scale,y=(e.z-p.z)*scale;
      if(Math.abs(x)>mid||Math.abs(y)>mid)continue;
      ctx.fillStyle='#092226';ctx.strokeStyle='#ffd475';ctx.lineWidth=3;ctx.beginPath();ctx.arc(x,y,11,0,Math.PI*2);ctx.fill();ctx.stroke();
    }
    ctx.restore();
    const sc = S / span; this.mapMarkers(ctx, (x, z) => [(x - p.x) * sc + S / 2, (z - p.z) * sc + S / 2], 1.15, S);
    const g = ctx.createRadialGradient(S / 2, S / 2, S * 0.35, S / 2, S / 2, S * 0.72); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,.45)'); ctx.fillStyle = g; ctx.fillRect(0, 0, S, S);
    ctx.save();ctx.fillStyle='#03191ede';ctx.fillRect(8,S-37,82,30);ctx.fillStyle='white';ctx.textAlign='center';ctx.font='bold 20px sans-serif';ctx.fillText('50 m',49,S-15);
    ctx.fillRect(49-25*scale,S-39,50*scale,4);ctx.restore();
  }
  rJournal() {
    const p = G.player; let h = `<div class="phead"><b>📜 エクスプローラーノート ${p.notes.size}/${NOTES.length}</b><button data-a="close" class="x">✕</button></div><div class="pbody scrollKeep">`;
    for (const n of NOTES) h += p.notes.has(n.id) ? `<div class="jn"><b>${esc(n.t)}</b> <small>${esc(n.by)}</small><p>${esc(n.txt)}</p></div>` : `<div class="jn dim">？？？（未発見）</div>`;
    return h + '</div>';
  }
  rParty() {
    const net = G.net; let h = `<div class="phead"><b>👥 パーティー（最大${MAX_PLAYERS}人）</b><button data-a="close" class="x">✕</button></div><div class="pbody two"><div class="col">`;
    if (!net.online) h += `<div class="sumline bad">オフラインモードです。Firebaseを設定すると別の端末と遊べます（同じブラウザの別タブ同士ならオフラインでも試せます）。</div>`;
    if (!net.room) {
      h += `<div class="ctitle">あなたの島のサーバーコード</div><div class="code big" id="invCode">${G.game.invite || '…'}${G.game.invite ? ` <button data-a="copy" data-v="${G.game.invite}" class="mini">コピー</button>` : ''}</div><div class="sumline">このコードを友達に教えると、友達はタイトルの「島で遊ぶ・仲間と合流」→「友達の島に入る」から入れます（いつも同じコード）。下のボタンでサーバーを開くと、すぐ合流できます。</div>`;
      if (G.game.invite === undefined && net.online) { G.game.invite = null; net.inviteCode(G.code, G.player.name).then(c => { G.game.invite = c; this.refreshParty(); }).catch(() => { }); }
      h += `<button data-a="createParty" class="big">🏝️ 自分の島のサーバーを開く（仲間を呼ぶ）</button><div class="ctitle">友達の島に入る（サーバーコード）</div><div class="row"><input id="roomIn" maxlength="6" placeholder="6文字のコード" autocomplete="off"><button data-a="joinParty">参加</button></div><div class="tips">・参加中は相手の島で遊びます（自分のレベル・持ち物はそのまま）<br>・恐竜や建築物は島の持ち主（ホスト）の島に保存されます<br>・ほかの人の島にはホストのルームからだけ入れます<br>・ホストの通信が切れても、残った人が自動でホストを引き継いで遊び続けられます</div>`;
      const sv = G.game.servers; if (sv === undefined) { G.game.loadServers().then(() => this.refreshParty()); }
      else if (sv.length) { h += `<div class="ctitle">共有ワールド（メンバーの島・最大${MAX_PLAYERS}人）</div><div class="sumline">誰もいない島はスリープ中（時間も止まっています）。メンバーなら、あなたが起動して遊べます。持ち主がいない間、その人の恐竜は出てきません（トライブ共有にした恐竜を除く）</div>`; for (const v of sv) h += `<div class="row srvrow"><span>${esc(v.n || '？')} の島 <small class="dim">${v.live ? `プレイ中 ${v.live}/${MAX_PLAYERS}人` : v.member ? 'スリープ中' : ''}</small></span><button data-a="joinServer" data-v="${v.wid}" class="mini">${v.live ? '合流' : v.member ? '起動して遊ぶ' : '参加'}</button></div>`; }
    } else { // パーティー中：コードを大きく表示
      h += `<div class="ctitle">サーバーコード（友達はこのコードで入れます）</div><div class="code big">${net.room} <button data-a="copy" data-v="${net.room}" class="mini">コピー</button></div><div class="sumline">${(() => { const m = G.game.roomMeta || {}; const own = G.worldId === G.code; return (own ? 'あなたの島です' : `${esc(m.hostName || '')} の島に参加中`) + '／' + (net.isHost ? 'あなたが世界を動かしています（ホスト）' : `ホスト：${esc(m.simName || m.hostName || '')}`); })()}</div><div class="ctitle">参加中 ${this.partyCount()}/${MAX_PLAYERS}人</div><div class="members">${this.memberList()}</div>${G.worldId === G.code ? `<button data-a="dissolveParty" class="danger">解散する（全員が自分の島へ戻る）</button><div class="tips">ゲームを閉じたり通信が切れたりしても、仲間は遊び続けられます（次に起動すると自動で合流）</div>` : `<button data-a="leaveParty" class="danger">退出する</button>`}`;
    }
    const LG = G.game.logList || []; h += `<div class="ctitle">📜 部族ログ</div><div id="tribeLog">${LG.length ? LG.slice(-60).reverse().map(e => `<div class="lg ${e.k}"><span class="dim">${G.game.constructor.logTime(e)}</span> ${esc(e.m)}</div>`).join('') : '<div class="dim">まだ記録はありません</div>'}</div>`;
    h += `</div><div class="col right"><div class="ctitle">チャット <small class="dim">（画面の左下の💬・PCはEnterでも話せます）</small></div><div id="chatLog">${this.chat.map(m => m.sys ? `<div class="dim">${esc(m.m)}</div>` : `<div><b>${esc(m.n)}</b>: ${esc(m.m)}</div>`).join('')}</div><div class="row"><input id="chatIn" maxlength="80" placeholder="メッセージ" ${net.room ? '' : 'disabled'}><button data-a="sendChat" ${net.room ? '' : 'disabled'}>送信</button></div></div></div>`;
    return h;
  }
  partyCount() {
    const mem=G.game.members;
    return mem ? mem.size+(mem.has(G.code)?0:1) : G.remote.size+1;
  }
  memberList() {
    let h = `<div>🟡 ${esc(G.player.name)} Lv${G.player.lvl}（あなた）</div>`;
    for(const [id,m] of G.game.members||[]){
      if(id===G.code)continue;
      const r=G.remote.get(id);
      h+=`<div>🔵 ${esc(r?.name||m.n||'...')} Lv${r?.lvl||'?'}</div>`;
    }
    return h;
  }
  refreshParty() { if (this.open && this.open.kind === 'party') this.render(); }
  sendChat() { const i = $('#chatIn'); if (!i || !i.value.trim()) return; this.postChat(i.value.trim().slice(0, 80)); i.value = ''; }
  chatMsg(v, sys = false) { if (!v) return; this.chat.push({ ...v, at: performance.now() }); if (this.chat.length > 60) this.chat.shift(); this.renderChatHud(); if (!sys && v.n !== (G.player && G.player.name) && !this.chatOpen) G.audio && G.audio.play('click'); if (this.open && this.open.kind === 'party') this.render(); }
  rMenu() {
    const S = G.settings, net = G.net; const opt = (k, vals) => vals.map(([v, n]) => `<button data-a="set" data-k="${k}" data-v="${v}" class="mini ${String(S[k]) === String(v) ? 'on' : ''}">${n}</button>`).join('');
    let h = `<div class="phead"><b>⚙️ メニュー</b><button data-a="close" class="x">✕</button></div><div class="pbody two"><div class="col">`;
    h += `<div class="ctitle">サーバーコード（友達を呼ぶ）</div><div class="code big">${G.net.room || G.game.invite || '—'} ${(G.net.room || G.game.invite) ? `<button data-a="copy" data-v="${G.net.room || G.game.invite}" class="mini">コピー</button>` : ''}</div><div class="sumline">友達に教えるのはこちら（引き継ぎコードは教えないで）。${G.net.room ? 'いまサーバーが開いています。' : '<button data-a="goPanel" data-k="party" class="mini">パーティー画面でサーバーを開く</button>'}</div>`;
    if (G.game.invite === undefined && G.net.online) { G.game.invite = null; G.net.inviteCode(G.code, G.player.name).then(c => { G.game.invite = c; if (this.open && this.open.kind === 'menu') this.render(); }).catch(() => { }); }
    h += `<div class="ctitle">ノート・パーティー</div><div class="mrow"><button data-a="goPanel" data-k="journal">${pict('m_note')} エクスプローラーノート</button><button data-a="goPanel" data-k="party">${pict('m_party')} パーティー・チャット</button></div>`;
    h += `<div class="ctitle">キャラクター</div><button data-a="look">👤 見た目を変更</button>`;
    h += `<div class="ctitle">操作</div><button data-a="layout">🎮 ボタン配置・サイズを調整</button><button data-a="keys">⌨️ パソコンのキー操作</button>`;
    h += `<div class="ctitle">引き継ぎコード</div><div class="code big">${fmtCode(G.code)} <button data-a="copy" data-v="${fmtCode(G.code)}" class="mini">コピー</button></div><div class="sumline">別の端末で「引き継ぎコードで復元」に入力すると続きから遊べます。他人に教えないでください。</div>`;
    h += `<div class="sumline">${net.online ? '🟢 オンライン（Firebase同期中）' : '🟠 オフライン（この端末のみに保存）' + (net.lastErr ? '<br><small>' + esc(net.lastErr) + '</small>' : '')}</div>`;
    h += `<div class="row"><span>名前：${esc(G.player.name)}</span><button data-a="rename" class="mini">変更</button></div>`;
    { const P = G.perf || { log: [] }, R = G.R || {}, info = `奥行き${R.depthBits || '?'}bit・描画 ${R.canvas.width}×${R.canvas.height}・画質${G.game.lite ? '軽量' : ['低', '標準', '高', '最高'][G.game.graphics.q] || '中'}・恐竜モデル${G.cr.models.size}・粒${G.fx.parts.length + G.fx.add.length}${G.game.lastErr ? '・エラー：' + G.game.lastErr : ''}`;
      const L = P.log.slice().reverse().map(e => `${e.at} ${(e.ms / 1000).toFixed(2)}秒（処理${e.upd}・描画${e.ren}ms）${e.tags.length ? '：' + e.tags.map(t => `${t[0]} ${t[1]}ms`).join('、') : ''}`);
      h += `<div class="ctitle">動作の記録（固まった時）</div><div class="sumline">${L.length ? L.map(esc).join('<br>') : 'まだ記録はありません（0.12秒以上止まった時に記録）'}<br><small class="dim">${esc(info)}</small></div>${L.length ? `<button data-a="copy" data-v="${esc([info, ...L].join(' / '))}" class="mini">記録をコピー</button>` : ''}`; } // v10.1
    h += `<div class="rb"><button data-a="help">❓ 遊び方・操作</button><button data-a="fullscreen">⛶ 全画面</button><button data-a="saveQuit" class="danger">💾 セーブしてタイトルへ</button></div></div><div class="col right">`;
    h += `<div class="ctitle">設定</div><div class="setrow">視点感度 ${opt('sens', [[0.5, '低'], [1, '中'], [1.6, '高'], [2.4, '最高']])}</div><div class="setrow">カメラ距離 ${opt('view', [[1, '近い'], [3, '普通'], [5, '遠い']])}</div><div class="setrow">視野角 ${opt('fov', [[60, '60'], [70, '70'], [85, '85']])}</div><div class="setrow">視点 ${opt('fpv', [[true, '一人称'], [false, '三人称']])}<small class="dim"> （V キー/📷でも切替）</small></div><div class="setrow">画質 ${opt('quality', [[0, '低'], [1, '標準'], [2, '高'], [3, '最高']])}</div><div class="setrow">描画解像度 ${opt('dynamic', [[true, '自動'], [false, '固定']])}</div><div class="sumline dim">現在 ${G.R.canvas.width} × ${G.R.canvas.height} px　画質変更は次回起動時に反映。固定は画質ごとの上限を維持します。</div><div class="setrow">🪶 軽量化モード ${opt('lite', [[false, 'OFF'], [true, 'ON']])}</div><div class="sumline dim">軽量化モード：解像度・描画距離を下げ、影・足元の草・鳥や蛍などの演出を省略して動きを軽くします（再読み込みで反映）</div><div class="setrow">他のアプリの音楽と同時再生 ${opt('mix', [[true, 'ON'], [false, 'OFF']])}</div><div class="sumline dim">ON：Spotifyなどを流したままゲームの音も鳴ります（iPhoneはマナーモード中はゲーム音が消えます）</div><div class="setrow">音量 ${opt('sound', [[0, 'OFF'], [0.3, '小'], [0.6, '中'], [1, '大']])}</div><div class="setrow">上下反転 ${opt('invert', [[false, 'OFF'], [true, 'ON']])}</div>`;
    h += `<div class="sumline dim">${G.day}日目　バージョン v12.22</div></div></div>`; return h;
  }
  // ---------- HUD ----------
  buildHotbar() { const hb = $('#hotbar'); hb.innerHTML = Array.from({ length: 10 }, (_, i) => `<div class="hs" data-hot="${i}"><span class="k">${(i + 1) % 10}</span><span class="ic"></span><span class="q"></span><i class="dur"></i></div>`).join(''); }
  renderHotbar(force) {
    const p = G.player; if (!p) return; const els = $('#hotbar').children;
    for (let i = 0; i < 10; i++) {
      const u = p.hot[i], s = u ? p.inv.find(x => x.u === u) : null, el = els[i]; const it = s ? item(s.id) : null;
      el.classList.toggle('sel', p.sel === i);
      const hid = it ? it.id : ''; if (el.children[1].dataset.hid !== hid) { el.children[1].dataset.hid = hid; el.children[1].innerHTML = it ? iconHTML(it.id) : ''; }
      const q = s ? (it.mag ? `${s.am || 0}/${Inv.count(p.inv, s.at || (p.ammoSel[it.id]) || it.ammo[0]) + (s.am || 0)}` : it.st > 1 ? Inv.count(p.inv, s.id) : '') : ''; if (el.children[2].textContent !== String(q)) el.children[2].textContent = q;
      el.children[3].style.width = s && s.d != null ? (s.d * 100) + '%' : '0';
    }
  }
  // v11.10：ネットガンを持ってねらうと、照準の下に「捕獲できる／拘束中／縄が切れたばかり（あと○秒は再捕獲できない）／ボスには効かない」
  netAimHud(p) {
    const el = $('#netAim') || (() => { const e = document.createElement('div'); e.id = 'netAim'; ($('#hud') || document.body).appendChild(e); return e; })();
    const h = p.heldItem && p.heldItem();
    const active=h && !p.mount && !p.dead && !p.scope && !this.open && this.modal.classList.contains('hidden');
    if(active && h.bola && touchCapture()){
      const now=performance.now();
      if(this._catchT && now-this._catchT<90)return;
      this._catchT=now;
      const hit=captureTarget(p,G.game.aimRay(),h.rng);
      el.style.display=hit?'':'none';
      if(hit){
        el.className='ok';
        const label=SPECIES[hit.c.sp].n+'　照準補助中';
        if(el.textContent!==label)el.textContent=label;
      }
      return;
    }
    this._catchT=0;
    if (!active || h.id !== 'netgun') { if (el.style.display !== 'none') el.style.display = 'none'; return; }
    const now = performance.now(); if (this._naT && now - this._naT < 150) return; this._naT = now;
    const c = G.game.aimCr(45, false, true), r = c ? null : G.game.aimPlayer(45); let txt = '', cls = '';
    if (c) { const s = SPECIES[c.sp], nm = c.tamed ? (c.name || s.n) : s.n, d = Math.round(Math.hypot(c.x - p.pos.x, c.z - p.pos.z));
      if (s.boss) { txt = `🕸️ ${nm}：ボスにはネットが効かない`; cls = 'no'; } else if (c.ko) { txt = `${nm}：気絶している`; cls = 'no'; }
      else if (c.netU > G.t) { txt = `🕸️ ${nm}：拘束中（あと${Math.ceil(c.netU - G.t)}秒）`; cls = 'on'; } else if (c.netImmU > G.t) { txt = `🕸️ ${nm}：縄が切れたばかり あと${Math.ceil(c.netImmU - G.t)}秒は再捕獲できない`; cls = 'no'; }
      else { txt = `🕸️ ${nm} Lv${c.lv}：捕獲できる（${d}m）${d > 38 ? '・遠いので届かないかも' : ''}`; cls = 'ok'; } }
    else if (r) { const d = Math.round(Math.hypot(r.x - p.pos.x, r.z - p.pos.z)); txt = r.a & 512 ? `🕸️ ${G.game.nameOf(r.code)}：拘束中` : `🕸️ ${G.game.nameOf(r.code)}（プレイヤー）：捕獲できる（${d}m）`; cls = r.a & 512 ? 'on' : 'ok'; }
    el.style.display = txt ? '' : 'none'; if (txt && el.textContent !== txt) el.textContent = txt; el.className = cls;
  }
  showTip(el, e) {
    const p = G.player; let s = null;
    if (el.classList.contains('eqc')) s = p.eq[el.dataset.s]; else if (el.dataset.src === 'p') s = p.inv.find(x => x.u === el.dataset.u); else { const inv = this.contInv(); s = inv && inv.find(x => x.u === el.dataset.u); }
    if (!s) return this.hideTip(); const it = item(s.id); let t = $('#itip'); if (!t) { t = document.createElement('div'); t.id = 'itip'; document.body.appendChild(t); }
    const CAT = { res: '素材', food: '食べ物', tool: '道具', weapon: '武器', armor: '防具', struct: '建築', water: '水', ammo: '弾薬', egg: '卵', misc: 'その他', saddle: 'サドル', kibble: 'キブル' };
    const rows = [];
    if (it.dmg) rows.push(['攻撃力', it.dmg]); if (it.tor) rows.push(['気絶', it.tor]); if (it.arm) rows.push(['防御', it.arm]); if (it.hypo) rows.push(['耐寒', it.hypo]); if (it.hyper) rows.push(['耐暑', it.hyper]);
    if (it.fd) rows.push(['食料', '+' + it.fd]); if (it.wt && it.cat === 'food') rows.push(['水分', '+' + it.wt]); if (it.hp) rows.push(['体力', (it.hp > 0 ? '+' : '') + it.hp]);
    if (s.d != null) rows.push([it.cat === 'water' ? '水の量' : '耐久', Math.round(s.d * 100) + '%']); if (s.s != null && it.sp) rows.push(['腐るまで', fmtT(s.s)]);
    rows.push(['重さ', ((it.w || 0) * s.q).toFixed(1) + ' kg']);
    t.innerHTML = `<div class="itH">${iconHTML(s.id)}<div><b>${esc(it.n)}</b>${s.q > 1 ? ` <span class="tgL">×${s.q}</span>` : ''}<div class="itC">${CAT[it.cat] || it.cat || ''}</div></div></div>${rows.map(([a, b]) => `<div class="itR"><span>${a}</span><b>${b}</b></div>`).join('')}${it.desc ? `<div class="itD">${esc(it.desc)}</div>` : ''}`;
    const r = el.getBoundingClientRect(); t.style.display = 'block'; const tw = t.offsetWidth, th = t.offsetHeight; let x = r.right + 8, y = r.top; if (x + tw > innerWidth - 6) x = r.left - tw - 8; if (y + th > innerHeight - 6) y = innerHeight - th - 6; t.style.left = Math.max(6, x) + 'px'; t.style.top = Math.max(6, y) + 'px';
  }
  hideTip() { const t = $('#itip'); if (t) t.style.display = 'none'; }
  // 視界演出：常に薄いビネット、瀕死は暗い赤の縁が心拍に合わせて脈動、極寒はレンズの霜、猛暑は陽炎と光のにじみ、気絶寸前はぼやけて外側から暗転
  screenFx(p) {
    if (!this.frostMade) { this.frostMade = true; try { const c = document.createElement('canvas'), W = 512, H = 320; c.width = W; c.height = H; const x = c.getContext('2d'); x.strokeStyle = 'rgba(235,248,255,0.55)'; x.lineCap = 'round';
      const branch = (px, py, a, len, d) => { if (d > 4 || len < 3) return; const ex = px + Math.cos(a) * len, ey = py + Math.sin(a) * len; x.lineWidth = Math.max(0.4, 1.6 - d * 0.35); x.beginPath(); x.moveTo(px, py); x.lineTo(ex, ey); x.stroke();
        for (let k = 1; k <= 3; k++) { const t = k / 4, bx = px + (ex - px) * t, by = py + (ey - py) * t; branch(bx, by, a + 0.9 + Math.random() * 0.3, len * 0.42, d + 1); branch(bx, by, a - 0.9 - Math.random() * 0.3, len * 0.42, d + 1); } };
      for (let i = 0; i < 70; i++) { const side = i % 4, t = Math.random(); const px = side === 0 ? t * W : side === 1 ? W : side === 2 ? t * W : 0, py = side === 0 ? 0 : side === 1 ? t * H : side === 2 ? H : t * H; const a = Math.atan2(H / 2 - py, W / 2 - px) + (Math.random() - 0.5) * 0.9; branch(px, py, a, 30 + Math.random() * 60, 0); }
      $('#frost').style.backgroundImage = `url(${c.toDataURL()})`; } catch (e) { } }
    const hpF = p.hp / (p.maxHp || 100), tor = p.tor / (p.maxTor || 100), cold = p.cold ? Math.min(1, Math.max(0.25, (8 - p.ambient) / 22)) : 0, heat = p.heat ? Math.min(1, Math.max(0.25, (p.ambient - 32) / 18)) : 0;
    const lh = $('#lowhp'), dying = hpF < 0.35 && !p.dead; lh.style.opacity = dying ? (0.35 + (0.35 - hpF) / 0.35 * 0.65).toFixed(2) : 0; lh.style.animationDuration = (0.55 + hpF * 1.6).toFixed(2) + 's'; lh.classList.toggle('on', dying);
    { const vis = (el, v) => { el.style.opacity = v.toFixed(2); const on = v > 0.01; if (el._on !== on) { el._on = on; el.classList.toggle('fxOn', on); } }; vis($('#frost'), cold); vis($('#heatfx'), heat); } // 見えない間はぼかし処理ごと止める
    const tf = $('#torfx'), tv = tor > 0.35 ? Math.min(1, (tor - 0.35) / 0.6) : 0; tf.style.opacity = tv.toFixed(2); if (tf._on !== tv > 0.01) { tf._on = tv > 0.01; tf.classList.toggle('fxOn', tf._on); } tf.style.setProperty('--tb', (2 + tv * 7).toFixed(1) + 'px');
    // v10.1：3D画面（canvas）にCSSフィルターをかけると、毎フレーム画面全体を作り直すのでスマホでは極端に重くなり、陽炎のゆがみで絵が二重に見えた。スマホでは使わず、上に重ねた色の膜だけで表す
    const cv = $('#cv'), want = G.input.touch ? '' : (heat > 0.55 && !G.settings.lite && G.settings.quality >= 2 ? 'url(#heatwave) ' : '') + (heat > 0 ? `brightness(${(1 + heat * 0.08).toFixed(2)}) saturate(${(1 + heat * 0.12).toFixed(2)})` : '') + (tv > 0.5 ? ` blur(${((tv - 0.5) * 3).toFixed(1)}px)` : '');
    if (cv.style.filter !== want) cv.style.filter = want;
  }
  // ステータス：アイコン自体がゲージ（中の色が水位のように上下）。少ないと赤く点滅
  hudGauges(p) {
    const box = $('#gauges'); if (!box) return;
    const L = [['hp', p.hp, p.maxHp, '体力', true], ['st', p.st, p.maxSt, 'スタミナ', true], ['fd', p.fd, p.maxFd, '食料', true], ['wa', p.wa, p.maxWa, '水分', true], ['wt', p.weight, p.maxWt, '重量', true], ['tor', p.tor, p.maxTor, '気絶値', p.tor > 1], ['o2', p.o2, p.maxO2, '酸素', p.under || p.o2 < p.maxO2 - 1]];
    if (!box.children.length) box.innerHTML = L.map(([k, , , n]) => `<div class="gauge" id="g_${k}" title="${n}">${pict(k, 'ge')}${pict(k, 'gf')}</div>`).join('');
    for (const [k, v, m, n, show] of L) {
      const el = $('#g_' + k); el.style.display = show ? '' : 'none'; if (!show) continue; let f = clamp(v / (m || 1), 0, 1);
      const low = k === 'wt' ? v > m : k === 'tor' ? f > 0.6 : f < 0.22; if (k === 'wt' || k === 'tor') f = clamp(v / (m || 1), 0, 1);
      el.style.setProperty('--f', f.toFixed(3)); el.classList.toggle('low', low); el.classList.toggle('exh', k === 'st' && !!p.exh); el.title = `${n} ${Math.round(v)}/${Math.round(m)}`;
    }
    // 状態異常：ひし形（六角形）の枠にピクトグラム。バフ＝シアン／注意＝オレンジ／危険＝赤（ゆっくり点滅）。効果時間はリングで
    const E = [];
    if (p.hpRegenBuf > 0) { p.regenMax = Math.max(p.regenMax || 0, p.hpRegenBuf); E.push(['regen', 'buff', '回復中', p.hpRegenBuf / p.regenMax]); } else p.regenMax = 0;
    if (p.cold) E.push(['cold', p.ambient < -8 ? 'danger' : 'warn', '寒い']); if (p.heat) E.push(['heat', p.ambient > 42 ? 'danger' : 'warn', '暑い']);
    if (p.hp < p.maxHp * 0.25) E.push(['bleed', 'danger', '重傷']);
    if (p.fd < p.maxFd * 0.08) E.push(['hunger', 'danger', '飢え']); else if (p.fd < p.maxFd * 0.2) E.push(['hunger', 'warn', '空腹']);
    if (p.wa < p.maxWa * 0.08) E.push(['thirst', 'danger', '脱水']); else if (p.wa < p.maxWa * 0.2) E.push(['thirst', 'warn', 'のどの渇き']);
    if (p.exh) E.push(['exh', 'warn', 'スタミナ切れ']); if (p.weight > p.maxWt) E.push(['weight', 'danger', '重量オーバー']);
    if (p.bleedT > 0) E.push(['bleed', 'danger', '出血']); if (p.pinT > G.t) E.push(['exh', 'danger', '押さえ込まれた']); if (p.courageT > G.t) E.push(['regen', 'buff', '勇気の咆哮']); if (p.mount) { const m = G.cr.get(p.mount); if (m && m.imp > 0 && (m.impBy || m.owner) === G.code) E.push(['regen', 'buff', `刷り込みボーナス 攻撃+${Math.round(m.imp * 30)}%・被ダメ-${Math.round(m.imp * 30)}%`]); } // v10
    if (p.poisonT > 0) E.push(['bleed', 'danger', '毒']); if (p.burnT > 0) E.push(['heat', 'danger', 'やけど']); if (p.acid) E.push(['thirst', 'danger', '酸性雨']); if (p.sporeT > 1) E.push(['torpor', 'warn', '有毒な胞子（兜で防げる）']);
    if (p.tor > p.maxTor * 0.3) E.push(['torpor', p.tor > p.maxTor * 0.7 ? 'danger' : 'warn', '意識もうろう']);
    if (p.netU > G.t) E.push(['net', 'warn', `ネット ${Math.ceil(p.netU - G.t)}秒`, (p.netU - G.t) / (p.netMax || 15)]); else if (p.bolaT > 0) { p.bolaMax = Math.max(p.bolaMax || 0, p.bolaT); E.push(['net', 'warn', '拘束', p.bolaT / p.bolaMax]); } else p.bolaMax = 0;
    const key = E.map(e => e[0] + e[1]).join('|'), eb = $('#effects');
    if (eb.dataset.k !== key) { eb.dataset.k = key; eb.innerHTML = E.map(([k, c, n]) => `<div class="eff ${c}" data-e="${k}" title="${n}"><svg class="hex" viewBox="0 0 40 40"><path d="M20 2 36 11v18L20 38 4 29V11z"/><circle class="ring" cx="20" cy="20" r="15.5"/></svg>${pict(k)}</div>`).join(''); }
    for (const e of E) { const el = eb.querySelector(`[data-e="${e[0]}"] .ring`); if (el) { const C = 97.4; el.style.strokeDasharray = e[3] != null ? `${(C * clamp(e[3], 0, 1)).toFixed(1)} ${C}` : '0 100'; } }
  }
  update(dt) {
    // 浮遊テキスト・ラベル（毎フレーム）
    const R = G.R;
    for (let i = this.floats.length - 1; i >= 0; i--) { const f = this.floats[i]; f.t += dt; const s = R.project(f.x, f.y + f.t * 1.2, f.z); if (!s || f.t > 1) { f.d.remove(); this.floats.splice(i, 1); continue; } f.d.style.transform = `translate(${s[0]}px,${s[1]}px)`; f.d.style.opacity = 1 - f.t; }
    this.labelsT = (this.labelsT || 0) + dt; if (this.labelsT > 0.033) { this.labelsT = 0; this.renderLabels(); }
    this.hudT -= dt; if (this.hudT > 0) return; this.hudT = 0.1;
    { const p = G.player, n = (p.pts || 0) + (p.learnableCount() ? 1 : 0), b = $('#skBadge'); if (b) { b.textContent = p.pts ? p.pts : '!'; b.style.display = n ? '' : 'none'; } }
    this.mmT = (this.mmT || 0) + 1; if (this.mmT % 2 === 0 || (this.mapBlocks && this.mapBlocks.length)) this.drawMinimap();
    // v11：地図を開いている間は、まだ描けていない所を急いで描き、0.5秒ごとに描き直す（開いた直後に一部しか映らないのを防ぐ）
    if (this.open && this.open.kind === 'map') { for (let q = 0; q < 3 && this.mapBlocks && this.mapBlocks.length; q++) this.mapCanvas(); this.mapRT = (this.mapRT || 0) - 0.1; if (this.mapRT <= 0) { this.mapRT = 0.5; this.drawMap(); } }
    const p = G.player; if (!p) return;
    this.hudGauges(p);
    const tt = $('#temp'); tt.textContent = `${p.ambient.toFixed(0)}°`; tt.className = p.cold ? 'cold' : p.heat ? 'hot' : '';
    const hrs = G.tod * 24; $('#clock').textContent = `${G.day}日目 ${String(Math.floor(hrs)).padStart(2, '0')}:${String(Math.floor(hrs % 1 * 60)).padStart(2, '0')} ${G.weather && G.weather.type !== 'clear' ? G.weather.cur && WEATHER_IC[G.weather.type] : hrs > 6 && hrs < 18 ? '☀️' : '🌙'}`;
    const zone = p.zone; $('#zone').textContent = zone ? (zone.kind === 'cave' ? zone.ent.n : SPECIES[zone.id].n + 'の間') : `${G.world.regionName(p.pos.x, p.pos.z)}　▲${Math.max(0, Math.round(G.world.terrainH(p.pos.x, p.pos.z)))}m`; // v12.8：標高
    $('#lvl').textContent = `Lv ${p.lvl}`; $('#xpb i').style.width = pct(p.xp, xpNeed(p.lvl)); $('#pts').style.display = p.pts > 0 ? '' : 'none'; $('#pts').textContent = `+${p.pts}`;
    $('#netst').textContent = G.net.room ? `👥 ${G.net.room}（${this.partyCount()}/${MAX_PLAYERS}人）` : G.net.online ? '🟢' : '🟠オフライン';
    this.renderHotbar();
    // 騎乗中
    { // 状況に応じて出すボタン（弾の装填・建築の回転・口笛）。普段は5つだけ
      const it = p.heldItem && p.heldItem(), show = (sel, on) => { const el = $(sel); if (el) el.classList.toggle('show', !!on); };
      show('[data-btn="reload"]', it && (it.cat === 'ranged' || it.ammo)); show('[data-btn="rotate"]', it && it.cat === 'struct');
      if (!this._tameT || G.t - this._tameT > 2) { this._tameT = G.t; let n = 0; for (const c of G.cr.list.values()) if (c.tamed && c.owner === G.code && !c.dead) { n = 1; break; } this._hasTame = n; } show('[data-btn="whistle"]', this._hasTame);
      const I = G.input; if (I) { const sb = $('[data-btn="sprint"]'), cb = $('[data-btn="crouch"]'); if (sb) sb.classList.toggle('on', !!I.sprintToggle); if (cb) cb.classList.toggle('on', !!I.crouchToggle); } }
    { const m = p.mount && G.cr.get(p.mount), sb = $('[data-btn="special"]'), ab = $('[data-btn="atk2"]'), rh = $('#rideHud'); // v12.1：騎乗の3系統の攻撃（ボタンと右下の操作ガイド・クールタイム）
      const mv = m ? [0, 1, 2].map(i => MOVES[rideSet(m.sp)[i]]) : null;
      if (sb) { sb.classList.toggle('show', !!mv); if (mv) { sb.classList.toggle('cd', (m.mySpCd || 0) > G.t); if (sb.dataset.k !== m.sp) { sb.dataset.k = m.sp; sb.innerHTML = pict('b_special') + `<small>${mv[2].n}</small>`; } } }
      if (ab) { ab.classList.toggle('show', !!mv); if (mv) { ab.classList.toggle('cd', (m.myBCd || 0) > G.t); if (ab.dataset.k !== m.sp) { ab.dataset.k = m.sp; ab.innerHTML = pict('b_atk') + `<small>${mv[1].n.replace('（長押し）', '')}</small>`; } } }
      if (rh) { if (!mv) { if (rh.style.display !== 'none') rh.style.display = 'none'; } else { if (rh.style.display === 'none') rh.style.display = '';
        const tch = G.input && G.input.touch, keys = tch ? ['攻撃', '重撃', '特技'] : ['左', '右', 'C'], sig = m.sp + (tch ? 't' : 'k');
        if (rh.dataset.k !== sig) { rh.dataset.k = sig; rh.innerHTML = mv.map((v, i) => `<div class="rh ${'abc'[i]}"><b>${keys[i]}</b><span>${v.n}</span><em></em><i></i></div>`).join(''); }
        const rows = rh.children, cds = [[p.cd || 0, p.cd0 || 1], [(m.myBCd || 0) - G.t, m.myBCd0 || 1], [(m.mySpCd || 0) - G.t, m.mySpCd0 || 1]];
        for (let i = 0; i < 3 && i < rows.length; i++) { const [l, T] = cds[i], on = l > 0.05, el = rows[i]; el.classList.toggle('cd', on); const bar = el.lastChild, em = el.children[2]; const w = on ? clamp(l / T, 0, 1) * 100 : 0; bar.style.width = w.toFixed(0) + '%'; const tx = on && i > 0 ? Math.ceil(l) + '秒' : i === 1 && mv[1].breath ? '長押し' : i === 2 && m.rolling ? 'ON' : ''; if (em.textContent !== tx) em.textContent = tx; } } } }
    { const gb = $('[data-btn="grab"]'); if (gb) { const m = p.mount && G.cr.get(p.mount); const can = !!(m && G.cr.canCarry(m)); gb.classList.toggle('hidden', !can); if (can) { const k = m.carry ? 'b_drop' : 'b_grab'; if (gb.dataset.k !== k) { gb.dataset.k = k; gb.innerHTML = pict(k); } } } }
    const mb = $('#mountbar'); if (p.mount) { const c = G.cr.get(p.mount); if (c) { const st = calcStats(c); mb.style.display = ''; const hpv = G.isHost ? c.hp : (c.hpPct ?? 1) * st.hp; mb.innerHTML = `<b>${esc(c.name)}</b> Lv${c.lv}<div class="mb"><i style="width:${pct(hpv, st.hp)};background:#e55"></i></div><div class="mb${p.mexh ? ' exh' : ''}"><i style="width:${pct(p.mst ?? st.st, st.st)};background:#5c5"></i></div><small>${SPECIES[c.sp].fly ? 'ジャンプ:離陸・上昇 Ctrl/しゃがみ:下降 カメラを下に向けて前進:急降下' : ''}${G.cr.canCarry(c) ? ' F/🦅:つかむ・放す' : ''} E/✋:降りる</small>`; } } else mb.style.display = 'none';
    this.downHud(p); this.scopeHud(p); this.gpsHud(p); { const nb = $('[data-btn="nv"]'); if (nb) { nb.classList.toggle('show', p.tekOn('head', true)); nb.classList.toggle('on', !!p.nvOn); } const nf = $('#nvfx'); if (nf) nf.classList.toggle('on', !!p.nvOn); }
    this.netAimHud(p); // v11.10：ネットガンでねらった相手の状態
    // ターゲット
    const t = G.game.target, tg = $('#target'), pr = $('#prompt');
    if (t) {
      let ph = '', th = '';
      if (t.k === 'cr') {
        const c = t.o, s = SPECIES[c.sp], st = calcStats(c); const hp = G.isHost ? c.hp / st.hp : (c.hpPct ?? 1);
        th = `<div class="tgN"><b>${esc(c.tamed ? c.name : s.n)}</b><span class="tgL">Lv ${c.lv}</span></div><div class="tgS">${c.tamed ? esc(s.n) + '・' : ''}${c.sex === 'M' ? '♂' : '♀'}${c.alpha ? ' <span class="alpha">アルファ</span>' : c.packLead ? ' <span class="alpha">群れのリーダー</span>' : ''}${c.tamed ? ' <span class="tgT">テイム済み</span>' : ''}</div>${c.tamed ? `<div class="tb"><i style="width:${pct(hp, 1)}"></i></div>` : ''}`; // v7.2：ARK と同じく野生の体力は見せない（テイムした仲間だけ）
        if(!c.tamed&&!c.ko&&!c.dead&&PURSUIT[c.sp]>BASE_SPRINT){
          th+='<div class="tgS" style="color:#ffd38e;font-weight:700">高速追跡　'+PURSUIT[c.sp].toFixed(2)+' m/s</div>';
        }
        if (c.ko && !c.tamed) { const tm = G.isHost ? (c.tame ? { tor: c.tor, tm: st.tor, pr: c.tame.prog, ef: c.tame.eff } : null) : G.cr.tm.get(c.id); if (tm) th += `<div class="tb"><i style="width:${pct(tm.tor, tm.tm)};background:#a676ff"></i></div><div class="tb"><i style="width:${pct(tm.pr, 1)};background:#e9c44a"></i></div><small>テイム ${Math.floor(tm.pr * 100)}% 効率 ${Math.round(tm.ef * 100)}%</small>`; ph = 'E：テイム（食料を入れる）'; }
        else if (c.dead) ph = '攻撃：肉や皮を剥ぐ'; else if (c.tamed) ph = 'E：メニュー（乗る・命令）';
        if (c.netU > G.t && !c.ko && !c.dead) { const left = c.netU - G.t; th += `<div class="tb"><i style="width:${pct(left, c.netMax || 50)};background:#c8a060"></i></div><small>🕸️ ネットで拘束中 あと${Math.ceil(left)}秒</small>`; if (G.game.netCutTgt === c) ph = `${G.input.touch ? '✋' : 'E'}長押し：ネットを切って解放する${G.game.netCut > 0 ? ' ' + '▮'.repeat(Math.ceil(G.game.netCut / 1.5 * 6)) + '▯'.repeat(6 - Math.ceil(G.game.netCut / 1.5 * 6)) : ''}`; } // v11.9
      } else if (t.k === 'node') ph = `E：${t.label}を採取`;
      else if (t.k === 'st') { const pt = partOf(t.o.s.t); ph = pt === 'door' || pt === 'gate' ? `E：${t.o.s.open ? '閉める' : '開ける'}` : `E：${t.label}を開く`; }
      else if (t.k === 'drop') { const d = t.o && t.o.d, left = d && d.exp ? Math.max(0, (d.exp - G.game.now()) / 1000) : null; ph = `${G.input.touch ? '✋' : 'E'}：${t.label}を開く${left != null ? `（残り ${fmtT(left)}）` : ''}`; } else if (t.k === 'egg') { const e = t.o, [lo, hi] = incubRange(e.sp), T = e.temp, ok = T != null && T >= lo && T <= hi; ph = `${G.input.touch ? '✋' : 'E'}：拾う｜孵化 ${Math.floor((e.inc || 0) * 100)}%（残り ${fmtT((1 - (e.inc || 0)) * eggTime(e))}）｜${T != null ? T + '℃ ' : ''}${T == null ? '' : ok ? '✅適温' : T < lo ? '❄️寒すぎる' : '🔥暑すぎる'}（適温 ${lo}〜${hi}℃）｜卵の体力 ${Math.round((e.hp ?? 1) * 100)}%`; } // v10
      else if (t.k === 'note') ph = 'E：ノートを読む'; else if (t.k === 'ob') ph = 'E：オベリスクを調べる'; else if (t.k === 'cave') ph = `🕳️ ${t.label}：奥へ歩いて入る`; else if (t.k === 'exit') ph = '出口へ歩いて地上へ'; else if (t.k === 'art') ph = 'E：アーティファクトを取る'; else if (t.k === 'arenaExit') ph = 'E：島へ帰還';
      tg.innerHTML = th; tg.style.display = th ? '' : 'none'; pr.textContent = ph; pr.style.display = ph ? '' : 'none';
    } else { tg.style.display = 'none'; const wt = p.nearWater && p.nearWater(); pr.textContent = wt ? 'E：水を飲む／水袋に補給' : ''; pr.style.display = wt ? '' : 'none'; }
    if (!t && G.game.netCutP) { const n = G.game.netCut || 0; pr.textContent = `${G.input.touch ? '✋' : 'E'}長押し：${G.game.nameOf(G.game.netCutP.code)} のネットを切る${n > 0 ? ' ' + '▮'.repeat(Math.ceil(n / 1.5 * 6)) + '▯'.repeat(6 - Math.ceil(n / 1.5 * 6)) : ''}`; pr.style.display = ''; } // v11.10
    const gh = G.build.ghost; if (gh && gh.show && gh.msg && !t) { pr.textContent = '⚠️ ' + gh.msg; pr.style.display = ''; }
    else if (gh && gh.show && gh.ok && !t) { pr.textContent = '攻撃ボタンで設置／回転：Q・🔄'; pr.style.display = ''; }
    // ボス
    const bb = $('#bossbar'); const bid = G.game.boss && !G.game.boss.done ? G.game.boss.id : null; const bc = bid ? [...G.cr.list.values()].find(c => c.sp === bid && !c.dead) : null;
    if (bc) { const st = calcStats(bc); const hp = G.isHost ? bc.hp / (bc.hpMax || st.hp) : (bc.hpPct ?? 1); bb.style.display = ''; bb.innerHTML = `<b>${SPECIES[bid].n}</b><div class="tb"><i style="width:${pct(hp, 1)};background:#c22"></i></div><small>残り ${fmtT(Math.max(0, (G.game.boss.end - G.game.now()) / 1000))}</small>`; } else bb.style.display = 'none';
    this.screenFx(p);
    $('#underwater').style.opacity = p.under ? 0.5 : 0; $('#fade').style.opacity = Math.max(0, G.game.fadeT); $('#koShade').style.opacity = p.ko ? 0.85 : 0; $('#koShade').textContent = p.ko ? '💫 気絶中…' : '';
    const party = $('#party'); if (G.net.room) party.innerHTML = [...G.remote.values()].map(r => `<div>🔵 ${esc(r.name || '...')}</div>`).join(''); else party.innerHTML = '';
    // 開いているパネルの定期更新
    // v7.1：一覧をスライド中（指が触れている・慣性で動いている間）は作り直さない。作り直すとスクロールが途中で止まって「引っかかる」ため
    // （以前は「フレーム数」で数えていたので、速い端末では1秒に10回も作り直していた → 実時間で0.6秒ごとに）
    const nowP = performance.now(); if (this.open && nowP - (this.panelAt || 0) > 600 && !['map', 'menu', 'party', 'journal'].includes(this.open.kind)) {
      const busy = (G.drag && G.drag.busy) || this.panelTouch > 0 || performance.now() - (this.scrollAt || 0) < 900 || document.activeElement && document.activeElement.tagName === 'INPUT';
      const sig = this.open.kind === 'inv' && this.tab === 'eng' ? `${p.lvl}|${p.ep}|${p.eng.size}|${p.pts}` : null; // スキルボードは中身が変わった時だけ
      if (!busy && (sig === null || sig !== this.engSig)) { this.panelAt = nowP; this.engSig = sig; this.render(); } }
    // 近すぎる場合は閉じる
    if (this.open && this.open.cont) { const c = this.open.cont; let pos = null; if (c.k === 'st') pos = G.build.st.get(c.id); else if (c.k === 'drop') pos = G.build.drops.get(c.id); else pos = G.cr.get(c.id); if (!pos || Math.hypot(pos.x - p.pos.x, pos.z - p.pos.z) > 12) this.close(); }
  }
  renderLabels() {
    const R = G.R, box = $('#labels'), p = G.player; const out = [];
    for (const c of G.cr.list.values()) {
      const al = c.alpha && !c.tamed && !c.dead; if (!c.tamed && !c.ko && !c.boss && !al) continue; const d = Math.hypot(c.x - p.pos.x, c.z - p.pos.z); if (d > (al ? 90 : 45) || c.rider === G.code) continue;
      const s = SPECIES[c.sp], sc = G.cr.scaleOf(c); const sp = R.project(c.x, c.y + s.h * sc + 0.6, c.z); if (!sp) continue; out.push([sp, al && !c.ko ? `☠️ アルファ・${s.n} Lv${c.lv}` : `${c.tamed ? '🐾' : '💤'}${c.tamed ? c.name : (c.alpha ? 'アルファ・' : '') + s.n} Lv${c.lv}`, al && !c.ko ? 'a' : c.tamed ? 't' : 'k']);
    }
    for (const r of G.remote.values()) { if (r.dead) continue; const d = Math.hypot(r.x - p.pos.x, r.z - p.pos.z);
      if (r.downed && !p.zone) { // v11：ダウンした仲間の赤いSOS（壁ごしでも・遠くからでも距離と残り秒数。画面の外なら端に矢印）
        let sp = R.project(r.x, r.y + Math.min(20, 1.6 + d * 0.03), r.z), arrow = ''; if (!sp || sp[0] < 0 || sp[0] > innerWidth) { const rel = Math.atan2(r.x - p.pos.x, r.z - p.pos.z) - (G.input.I.camYaw || 0), sr = Math.sin(rel); sp = [innerWidth / 2 + sr * (innerWidth / 2 - 80), innerHeight * 0.36, 0]; arrow = Math.cos(rel) < 0 ? (sr >= 0 ? ' ↘' : ' ↙') : sr >= 0 ? ' →' : ' ←'; }
        sp[0] = clamp(sp[0], 80, innerWidth - 80); sp[1] = clamp(sp[1], 60, innerHeight - 20); const [t, pr] = r.dn || [60, 0]; out.push([sp, `🆘 ${r.name || ''} ダウン ${t}秒 ${Math.round(d)}m${arrow}${pr > 0 ? ` 💚${pr}%` : ''}`, 'sos', 1 - t / 60]); continue; }
      if (d > 120) continue; const sp = R.project(r.x, r.y + 2.2, r.z); if (sp) out.push([sp, `${r.name || ''} Lv${r.lvl || '?'}`, 'p']); }
    // 自分の遺体バッグは遠くからでも距離つきで表示
    for (const d of G.build.drops.values()) { if (d.kind !== 'bag' || (d.own && d.own !== G.code) || (!d.own && d.name !== p.name)) continue; const dd = Math.hypot(d.x - p.pos.x, d.z - p.pos.z); if (dd > 2500 || p.zone) continue; let sp = R.project(d.x, d.y + Math.min(30, 2 + dd * 0.05), d.z), arrow = '';
      if (!sp || sp[0] < 0 || sp[0] > innerWidth) { const rel = Math.atan2(d.x - p.pos.x, d.z - p.pos.z) - (G.input.I.camYaw || 0), sr = Math.sin(rel); sp = [innerWidth / 2 + sr * (innerWidth / 2 - 70), innerHeight * 0.3, 0]; arrow = Math.cos(rel) < 0 ? (sr >= 0 ? ' ↘' : ' ↙') : sr >= 0 ? ' →' : ' ←'; if (Math.cos(rel) < 0 && Math.abs(sr) < 0.3) { sp[1] = innerHeight - 110; arrow = ' ↓'; } }
      sp[0] = clamp(sp[0], 70, innerWidth - 70); sp[1] = clamp(sp[1], 60, innerHeight - 20); out.push([sp, `💀 遺体バッグ ${Math.round(dd)}m${arrow}`, 'g']); }
    // v10：近くの受精卵：孵化の進み具合と温度（適温か）
    for (const e of G.cr.eggs.values()) { const dd = Math.hypot(e.x - p.pos.x, e.z - p.pos.z); if (dd > 14) continue; const sp = R.project(e.x, e.y + 0.9, e.z); if (!sp) continue; const [lo, hi] = incubRange(e.sp), T = e.temp, ok = T != null && T >= lo && T <= hi;
      out.push([sp, `🥚 ${Math.floor((e.inc || 0) * 100)}%${T != null ? ` ${T}℃${ok ? '✅' : T < lo ? '❄️' : '🔥'}` : ''}${(e.hp ?? 1) < 0.99 ? ` 💔${Math.round((e.hp ?? 1) * 100)}%` : ''}`, ok ? 't' : 'k']); }
    // v12：威嚇中の生き物の頭上に赤い「！」（プレイヤーや仲間の恐竜を狙っているとき）
    for (const c of G.cr.list.values()) { if (!c.warnOn || !c.warnP || c.dead || c.ko) continue; const d = Math.hypot(c.x - p.pos.x, c.z - p.pos.z); if (d > 90) continue; const s = SPECIES[c.sp], sp = R.project(c.x, c.y + s.h * G.cr.scaleOf(c) + 0.9 + Math.min(2, d * 0.02), c.z); if (sp) out.push([sp, '!', 'wn']); }
    // v11：照準の先の自分の恐竜（遠くでも）と、命令を受けた恐竜の頭上アイコン
    { const tc = G.game.cmdTgt; if (tc && !tc.dead) { const s = SPECIES[tc.sp], sp = R.project(tc.x, tc.y + s.h * G.cr.scaleOf(tc) + 1.0, tc.z); if (sp) out.push([sp, `[ターゲット中] ${tc.name || s.n}(Lv${tc.lv}) ${Math.round(Math.hypot(tc.x - p.pos.x, tc.z - p.pos.z))}m`, 'tgt']); } }
    for (const c of G.cr.list.values()) { if (!c.cmdIcon || c.cmdIcon.t < G.t || c.dead) continue; const s = SPECIES[c.sp], sp = R.project(c.x, c.y + s.h * G.cr.scaleOf(c) + 1.6, c.z); if (sp) out.push([sp, `📣 ${c.cmdIcon.txt}`, 'cmdi']); }
    // 赤ちゃんのおねだり（頭の上に表示）
    for (const c of G.cr.list.values()) { if (!c.tamed || !c.baby || !c.baby.want || c.dead) continue; const dd = Math.hypot(c.x - p.pos.x, c.z - p.pos.z); if (dd > 30) continue; const s = SPECIES[c.sp], sp = R.project(c.x, c.y + s.h * G.cr.scaleOf(c) + 1.1, c.z); if (sp) out.push([sp, `🍼 ${this.babyWantText(c)}`, 'g']); }
    // v9：ピン（遠くからでも距離つき・画面の外なら端に矢印）
    if (!p.zone) for (const v of G.pins.map.values()) { const P = PIN[v.k]; if (!P) continue; const dd = Math.hypot(v.x - p.pos.x, v.z - p.pos.z); if (dd > 2500) continue; let sp = R.project(v.x, v.y + Math.min(26, 3 + dd * 0.04), v.z), arrow = '';
      if (!sp || sp[0] < 0 || sp[0] > innerWidth) { const rel = Math.atan2(v.x - p.pos.x, v.z - p.pos.z) - (G.input.I.camYaw || 0), sr = Math.sin(rel); sp = [innerWidth / 2 + sr * (innerWidth / 2 - 80), innerHeight * 0.24, 0]; arrow = Math.cos(rel) < 0 ? (sr >= 0 ? ' ↘' : ' ↙') : sr >= 0 ? ' →' : ' ←'; if (Math.cos(rel) < 0 && Math.abs(sr) < 0.3) { sp[1] = innerHeight - 130; arrow = ' ↓'; } }
      sp[0] = clamp(sp[0], 80, innerWidth - 80); sp[1] = clamp(sp[1], 60, innerHeight - 20); out.push([sp, `${P.ic} ${P.n}${v.by !== G.code ? '・' + (v.n || '') : ''} ${Math.round(dd)}m${arrow}`, 'pin pin_' + v.k]); }
    while (box.children.length < out.length) { const d = document.createElement('div'); d.className = 'lbl'; box.appendChild(d); }
    for (let i = 0; i < box.children.length; i++) { const el = box.children[i]; if (i >= out.length) { el.style.display = 'none'; continue; } const [s, txt, k, g] = out[i]; el.style.display = ''; if (el.textContent !== txt) el.textContent = txt; el.className = 'lbl ' + k; if (g != null) el.style.setProperty('--g', (g * 100).toFixed(0) + '%'); el.style.transform = `translate(${s[0]}px,${s[1]}px) translate(-50%,-100%)`; }
  }
}

const HELP = `<div class="help"><h2>❓ 遊び方</h2>
<p><b>目的</b>：裸一貫で謎の島を生き抜き、恐竜をテイムし、拠点を築き、5つの洞窟でアーティファクトを集めてオベリスクの守護者を倒そう。最後は赤のオベリスクの炎竜。</p>
<p><b>サバイバル</b>：体力・スタミナ・食料・水分・重量・気絶値・酸素・体温を管理。寒い場所では食料、暑い場所では水分の消費が増える。防具の耐寒・耐暑、焚き火、屋根の下で体温を保とう。重量オーバーだと動けない。</p>
<p><b>序盤</b>：素手で木を叩く→わら・木材、茂みでE→ベリー・繊維、小石でE→石。エングラム（Iキー→エングラム）で石のピッケル・斧・焚き火・槍・寝袋・わらの建築物を習得。</p>
<p><b>アイテムの移動</b>：持ち物・ホットバー・収納箱のマスを長押し（PCは押したまま少し動かす）でつかみ、スライドして離すと移動・入れ替え・まとめる。上に出るホットバーの枠で登録、「🗑 捨てる」に落とすと捨てる（何もない所で離すと元に戻る）。</p>
<p><b>クラフトの場所</b>：手持ちで作れるのはサバイバルの基本（石の道具・たいまつ・槍・弓と矢・わら/木の建築・ベッド・寝袋・布/革の防具・すり鉢・焚き火・小型収納箱・精錬炉・鍛冶台など）だけ。サドル・金属の道具・銃・弾薬などは鍛冶台やファブリケーターで。</p>
<p><b>望遠鏡（Z）</b>　右上の望遠鏡で4倍に拡大します。生き物の胴や頭に中央の印を合わせると、性別・レベル・距離が分かります。装備は不要です。「戻る」で通常の視点に戻ります。</p>
<p><b>野生の群れ</b>　仲間を攻撃されると周囲の個体が加勢します。身を隠したら、最後に見られた場所から離れてください。大型の肉食に近づく前に、防具と逃げ道を確認しましょう。</p>
<p><b>拠点の安全</b>：仲間が誰も45m以内にいない「待機」中の恐竜は、野生に狙われにくい（先に手を出した時は別）。ベッド・寝袋・収納箱は恐竜に壊されず、建物から30m以内には肉食恐竜が湧かない。収納箱が壊れた・解体した時は中身がまわりに散らばる（30分残る）。</p>
<p><b>味方を運ぶ</b>：アルゲンタヴィス・プテラノドン・タペヤラ・グリフィン・スノーアウル・ワイバーンなどに乗って、仲間の真上で「つかむ」（F／🦅）。つかまれた仲間はぶら下がったまま武器を切り替え・リロード・ねらって撃てる（つかんでいる恐竜には当たらない）。ジャンプで自分から降りられ、高い所ではパラシュートでゆっくり降りる。</p>
<p><b>恐竜に乗って戦う</b>：左クリック（攻撃ボタン）＝メイン攻撃、右クリック（重撃ボタン）＝サブ・特殊攻撃、C（特技ボタン）＝咆哮などの第3アクション。技は恐竜ごとに違い、右下（スマホは下）に表示される。カメラを向けた方へ攻撃する。</p>
<p><b>威嚇に注意</b>：肉食恐竜などは襲う前に咆哮・身を低く構える・足踏みなどで威嚇する（頭上と画面端に赤い「！」、画面のふちが赤く光る）。威嚇のあいだに距離をとるか、迎え撃つ準備をしよう。20〜30秒逃げ切れば、たいていはあきらめる。</p>
<p><b>テイム</b>：棍棒・パチンコ・麻酔矢などで気絶値を溜めて気絶させる→Eで好物を入れる（草食はベリー、肉食は生肉。キブルが最高）。目覚めそうならナルコベリー/麻酔薬を与える。攻撃するとテイム効率が下がる。</p>
<p><b>テイムした恐竜</b>：Eで命令ホイール（乗る・ついてこい・待機・うろつく・受動/中立/攻撃的・持ち物・能力値）。命令しないと基本その場で待機。中立は自分が襲われた時と<b>飼い主が襲われた時（近く35m）</b>だけ反撃、受動は何もしない、攻撃的は近くの敵に向かう。好物（合うキブル／草食はメジョベリー／肉食は極上の生肉）を持ち物に入れると、ケガをした時に勝手に食べて回復。食料が無いと飢えて死ぬ（その前に通知）。重量を超える荷物を持たせると動けない。死んだ恐竜は生き返らない。恐竜のレベルが上がるとポイントがもらえ、能力値に振れる（リセット不可）。</p>
<p><b>スポーンと死亡</b>：死ぬたびにスポーン地点を選べる。場所ごとに難易度があり、北や火山のふもとは肉食恐竜が多い。ベッド／簡易ベッド（3回で壊れる）を置くとそこからも復活できる。死ぬと持ち物はすべて遺体バッグとして落ち、緑の光の柱が目印。拾えば全部取り戻せる。</p>
<p><b>崖の洞窟</b>：崖のふもとに口を開けた洞窟はダンジョン。アーティファクトの洞窟が5つ、お宝（補給物資）だけの洞窟が4つ。中は強い生き物がうろついている。</p>
<p><b>洞窟の探索（v12.5）</b>：入口（崖の割れ目・滝の裏・大樹の根・氷の穴）へ歩いて入るとそのまま中へ。奥へ進むほど暗くなるので、たいまつを。洞窟ごとにテーマがある：<b>結晶と地底湖</b>（深い湖にメガピラニア・デンキウナギ）、<b>溶岩と黒曜石</b>（溶岩の川は大やけど）、<b>氷とつらら</b>（吹雪の広間・落ちてくるつらら）、<b>毒ガスの沼</b>（緑の霧の中は体力が減る。<b>ガスマスク</b>・<b>スキューバマスク</b>・ハザードスーツのマスクで防げる）。</p>
<p>中は高低差がある：なめらかな坂・飛び降りられる段差・天然の橋のかかった裂け目・巨大なドーム（壁ぞいのらせんの坂で上の段へ）。<b>狭い抜け道</b>は大型の生き物が通れない（ドームの主から逃げ込める）。登れない崖は<b>クライミングピック</b>（鍛冶台）を持っていれば、崖に向かって進みながらジャンプ長押しでよじ登れる（<b>つる</b>の垂れた所は素手でも）。崖の上や分かれ道の小部屋・湖の小島にはお宝の箱。</p>
<p>天井や暗がり・地面の中に<b>待ち伏せ</b>する生き物がいる（アラネオ・メガラニアは天井から落ちてくる、オニコニクテリスは天井から飛び立つ、サソリ・アースロプレウラは地面から飛び出す）。いちばん奥の<b>古代の祭壇</b>にはアーティファクトと、洞窟だけの<b>赤・黄色の補給物資</b>（上質な設計図・装備）。祭壇の間からの<b>近道</b>を進むと、入口近くの広間へ飛び降りて戻れる（一方通行）。地図（🗺️）には歩いた所が描かれる。</p>
<p><b>騎乗・繁殖</b>：鞍を作って恐竜のインベントリへ。オスとメスを交配ONで並べると卵（哺乳類は妊娠）。卵は18〜36℃で孵化。赤ちゃんは食料をインベントリに入れて育て、要求に応えると刷り込みで強くなる。</p>
<p><b>建築</b>：土台→壁/出入口/窓→天井と自動でスナップ。Q/🔄で回転。わら＜木＜石＜金属の順に丈夫。焚き火・精錬炉は燃料を入れて点火。ベッドで復活地点を固定。</p>
<p><b>ボス</b>：洞窟の奥のアーティファクト＋強い恐竜の戦利品をオベリスクに捧げると守護者戦（最大20体の恐竜と転送）。</p>
<h3>操作（PC）</h3><p>WASD移動 / マウス視点 / 左クリック攻撃・使用 / E アクション / Space ジャンプ / Shift ダッシュ / C しゃがみ / 1〜0 ホットバー / R 弾薬切替 / Q 建築回転 / G 手持ちを捨てる / I インベントリ / M 地図 / J ノート / P パーティー / Enter チャット / V 一人称切替 / B・中クリック ピン（地図をクリックでも） / Enter チャット / Esc メニュー</p>
<h3>操作（スマホ・横画面）</h3><p>左側ドラッグ：移動（奥まで倒すとダッシュ） / 右側ドラッグ：視点 / ⚔️攻撃・使用（押しながらドラッグで照準） / ✋アクション / ⤴️ジャンプ / 🏃ダッシュ切替 / 🧎しゃがみ / 🎒インベントリ / 💬チャット / 📍ピン（照準の先や地図の場所に、仲間と共有する光の柱を立てる）</p>
<button data-a="modalClose">閉じる</button><p><b>v11.8：テレポート</b>：右上の🌀ボタン（PCはO）で、目覚める場所の番号（1〜8）と方角（東西南北）を選ぶと、その場所から見てその方角へ約600m先に転送できます。あなたのまわりに光の円が出て、円の中で30秒待つと、円の中の仲間とテイムした恐竜もいっしょに移動します。空中では使えません。ベッドへのテレポートはできません（死んだ時はベッドで目覚められます）。</p><p><b>v11.3の新要素</b>：オベリスクの転送は、コンソールで行き先と<b>転送サイズ（小・中・大）</b>を選ぶと光のドームが現れ、<b>5秒のカウントダウン後に円の中の全員（仲間・テイムした恐竜も）</b>が転送されます。円から出ると転送されません。パソコンはマウスを動かすだけで視点が回ります（クリックで固定・Escで解除）。</p><p><b>v11の新要素</b>：仲間がいる時は体力0で<b>ダウン</b>（60秒以内に仲間がそばで✋/Eを長押しで蘇生）。<b>T／📣</b>を短く押すと照準の先の自分の恐竜を呼び戻し、長押しでその1体の命令ホイール。望遠鏡・双眼鏡で生き物のレベルや体力をのぞける。収納箱は3段まで積めて、種類ごとに取り出せる。島はまわりの海まで広がった（南は草原、北は雪山、西は第二の火山など。奥ほど危険）。作業台では、素材は作業台の中→足りない分は自分の持ち物から使い、みんなで同じ作業台を使える。シンプルベッドからほかのベッドへファストトラベル（体と恐竜だけ。持ち物は元のベッドに残る）。</p></div>`;
