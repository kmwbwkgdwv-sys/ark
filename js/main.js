// 起動：タイトル → 引き継ぎコード発行 → 同期 → 名前 → 開始
import { G } from './state.js';
import { Net, fmtCode, cleanCode, MAX_PLAYERS } from './net.js';
import { FIREBASE_CONFIG } from './config.js';
import { Game } from './game.js';
import { Player } from './player.js';
import { UI } from './ui.js';
import { Input } from './input.js';
import { Audio } from './fx.js';
import { openLookEditor } from './charEditor.js';
import { TitleScene } from './title.js';
import { TitleMusic, uiHover, uiSelect } from './titleMusic.js';
import { pict } from './pict.js';
import { WEATHER } from './weather.js';

const $ = (s) => document.querySelector(s);
const show = (id) => { $('#title').classList.toggle('dawn',id==='sTitle'); document.querySelectorAll('.tscreen').forEach(e => e.classList.toggle('hidden', e.id !== id)); };
const CODE_KEY = 'primal_code';

async function boot() {
  // 初回のみ。既存のセーブ・画質設定を尊重する。
  G.settings.quality = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window ? 1 : 3;
  try { Object.assign(G.settings, JSON.parse(localStorage.getItem('primal_settings') || '{}')); } catch { }
  G.net = new Net(); G.audio = new Audio();
  // v8：タイトルのリアルタイム3D背景（ゲーム本編と同じ描画で作る。動かない端末は今までの背景）
  try { T.scene = new TitleScene($('#cv')); if (/debug/.test(location.search)) window.__T = T; T.scene.onRoar = () => T.music && T.music.roarNow(0.7); frame(); } catch (e) { console.warn('title 3D', e); $('#title').classList.add('no3d'); }
  $('#tStatus').textContent = '接続中…';
  const online = await G.net.init(FIREBASE_CONFIG);
  $('#tStatus').innerHTML = (online ? 'オンライン（Firebaseと同期）' : `オフライン（この端末のみに保存）${G.net.lastErr ? `<br><small>${G.net.lastErr}</small>` : ''}`) + '　<span class="dim">v12.21</span>';
  const saved = localStorage.getItem(CODE_KEY); T.code = saved;
  if (saved) { $('#btnCont').classList.remove('hidden'); $('#contCode').textContent = '引き継ぎコード ' + fmtCode(saved); preloadChar(saved); } else $('#contCode').textContent = 'はじめての人は「新規ワールド作成」から';
  $('#btnNew').onclick = () => newGame();
  $('#btnCont').onclick = () => continueGame(saved);
  $('#btnRestore').onclick = () => show('sRestore');
  $('#btnRestoreGo').onclick = () => restore();
  document.querySelectorAll('[data-back]').forEach(b => b.onclick = () => { show('sTitle'); });
  // メニュー（触れると光って右へずれ、軽い電子音）
  for (const b of document.querySelectorAll('#tMenu .tmi')) {
    b.addEventListener('pointerenter', () => { if (!b.classList.contains('on')) uiHover(); });
    b.addEventListener('click', () => { uiSelect(); menu(b.dataset.m); });
  }
  $('#btnByeBack').onclick = () => { $('#tBye').classList.add('hidden'); };
  // 描画が止まって自動で再読み込みした時は、そのまま続きから再開する（v7.1）
  try { const rs = sessionStorage.getItem('primal_resume'); if (rs) { sessionStorage.removeItem('primal_resume'); if (saved && rs === saved) { setTimeout(() => continueGame(saved), 50); show('sTitle'); return; } } } catch { }
  show('sTitle');
  // 「画面をタップしてはじめる」：ブラウザは触れるまで音を鳴らせないので、最初のタップで音楽と環境音を始める
  $('#title').classList.add('tapping'); $('#tTap').classList.remove('hidden');
  const go = () => { removeEventListener('pointerdown', go, true); removeEventListener('keydown', go, true); $('#title').classList.remove('tapping'); $('#tTap').classList.add('hidden'); startTitleAudio(); };
  addEventListener('pointerdown', go, true); addEventListener('keydown', go, true);
}
// ---------- タイトル画面（v8） ----------
const T = { scene: null, music: null, code: null, ch: null, name: null, acc: null, worlds: null, sel: undefined };
function startTitleAudio() { G.audio.init(); if (!G.audio.ctx || T.music || G.started || G.booting) return; T.music = new TitleMusic(G.audio); T.music.start(); }
function stopTitle() { if (T.music) { T.music.stop(); T.music = null; } if (T.scene) { T.scene.stop(); T.scene = null; } }
async function loadChar(code) {
  const acc = await G.net.loadAccount(code).catch(() => null);
  let local = null; try { local = JSON.parse(localStorage.getItem('primal_char_' + code) || 'null'); } catch { }
  let ch = acc && acc.char ? acc.char : local;
  if (acc && acc.char && local) { const lt = local.svAt || 0, at = acc.char.svAt || 0, lp = local.playT || 0, ap = acc.char.playT || 0; if (lt && at ? lt > at && lp >= ap - 1 : lp > ap) ch = local; }
  return { acc, ch, name: (acc && acc.name) || (ch && ch.name) || null };
}
async function preloadChar(code) { try { const r = await loadChar(code); Object.assign(T, r); if (T.scene && r.ch) T.scene.setCharacter(r.ch); } catch (e) { console.warn(e); } }
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
function frame() { if (!T.scene) return; const wide = innerWidth >= 1100; T.scene.frameIdle = wide ? 0.22 : 0.3; T.scene.frameFocus = wide ? -0.02 : -0.36; }
addEventListener('resize', frame);
function panel(html) { const p = $('#tPanel'); p.innerHTML = html; p.classList.remove('hidden'); $('#title').classList.add('tpOpen'); frame(); p.querySelectorAll('.x').forEach(x => x.onclick = () => closePanel()); return p; }
function closePanel() { $('#tPanel').classList.add('hidden'); $('#title').classList.remove('tpOpen'); document.querySelectorAll('#tMenu .tmi').forEach(b => b.classList.remove('on')); T.sel = undefined; T.scene && T.scene.setFocus(false); }
function menu(m) {
  document.querySelectorAll('#tMenu .tmi').forEach(b => b.classList.toggle('on', b.dataset.m === m));
  if (m === 'play') { if (!T.code) { newGame(); return; } worldPanel(); }
  else if (m === 'new') { closePanel(); newGame(); }
  else if (m === 'char') settingsPanel();
  else if (m === 'quit') { closePanel(); if (T.music) T.music.setVol(0.0001); $('#tBye').classList.remove('hidden'); try { window.close(); } catch { } setTimeout(() => T.music && T.music.setVol(G.settings.music ?? 0.8), 400); }
}
const WIC = { clear: 'w_clear', cloudy: 'w_cloudy', rain: 'w_rain', storm: 'w_storm', fog: 'w_fog' };
async function worldPanel() {
  const p = panel(`<div class="tph">ワールドを選ぶ <small>SELECT WORLD</small><button class="x">閉じる</button></div>
    <div class="tpb"><div class="tset troom"><h4>友達の島に入る（サーバーコード）</h4>
      <div class="row"><input id="tRoomIn" maxlength="7" placeholder="6文字のコード" autocomplete="off" autocapitalize="characters"><button id="btnRoomJoin">参加</button></div>
      <div class="row"><small class="dim" id="tRoomMsg">${G.net.online ? '友達の「サーバーコード」（6文字）を入れてください。友達はゲーム内の ⚙メニューで自分のコードを見られます' : '<b style="color:#ffb070">オフラインです。</b>友達の島に入るには、全員がオンライン（Firebase）で遊んでいる必要があります' + (G.net.lastErr ? `<br>（${esc(G.net.lastErr)}）` : '')}</small></div></div>
      <div id="twList" style="display:flex;flex-direction:column;gap:8px"><div class="twr"><b>読み込み中…</b></div></div></div>
    <div class="tpf"><div class="who" id="twWho"></div><button class="btnJoin" id="btnJoin" disabled>参加（JOIN）</button></div>`);
  $('#btnRoomJoin').onclick = () => { uiSelect(); joinByRoom(); }; $('#tRoomIn').onkeydown = (e) => { e.stopPropagation(); if (e.key === 'Enter') joinByRoom(); };
  if (!T.ch && T.code) await preloadChar(T.code);
  $('#twWho').innerHTML = T.name ? `<b>${esc(T.name)}</b>${T.ch ? `　Lv ${T.ch.lvl || 1}` : ''}<br><small>選んだ島の神殿にあなたが立ちます</small>` : '';
  const code = T.code, acc = T.acc; const list = [{ wid: null, n: '自分の島', owner: true }];
  for (const [w, v] of acc && acc.servers ? Object.entries(acc.servers) : []) if (w !== code) list.push({ wid: w, n: `${v.n || '仲間'} の島`, owner: false });
  const rows = await Promise.all(list.map(async (r) => { const wid = r.wid || code; let live = 0, member = r.owner, meta = null;
    try { meta = await G.net.db.get('worlds/' + wid + '/meta'); const rc = await G.net.db.get('worlds/' + wid + '/room'); const m = rc ? await G.net.db.get('rooms/' + rc + '/meta') : null; if (m && !m.closed && G.net.now() - (m.hb || 0) < 20000) live = Object.keys(await G.net.db.get('rooms/' + rc + '/mem') || {}).length; if (!r.owner) { const ms = await G.net.db.get('worlds/' + wid + '/members') || {}; member = !!ms[code]; } } catch { }
    return { ...r, live, member, day: meta && meta.day || 1, w: meta && meta.w || 'clear' }; }));
  T.worlds = rows.filter(r => r.member);
  if (G.net.online) { try { const inv = await G.net.inviteCode(code, T.name); const own = T.worlds.find(r => r.owner); if (own && inv) own.inv = inv; } catch { } }
  const box = $('#twList'); if (!box) return;
  box.innerHTML = T.worlds.map((r, i) => { const wx = WEATHER[r.w] || WEATHER.clear;
    return `<button class="twr" data-i="${i}"><b>${esc(r.n)}</b><span class="wx">${pict(WIC[r.w] || 'w_clear')}<span>${esc(wx.n)}</span></span><span class="wm"><span class="${r.live ? 'live' : 'sleep'}">${r.live ? `オンライン ${r.live}/${MAX_PLAYERS}人` : 'だれもいない（スリープ中）'}</span><span>${r.day}日目</span>${r.owner ? '<span>持ち主：あなた</span>' : '<span>メンバー</span>'}${r.inv ? `<span>サーバーコード <b style="color:#9ff8ff;letter-spacing:.1em">${r.inv}</b></span>` : ''}</span></button>`; }).join('') || '<div class="twr"><b>まだ島がありません</b></div>';
  box.querySelectorAll('.twr[data-i]').forEach(b => { b.addEventListener('pointerenter', () => uiHover()); b.onclick = () => { uiSelect(); selectWorld(+b.dataset.i); }; });
  if (T.worlds.length) selectWorld(0);
}
function selectWorld(i) {
  const r = T.worlds && T.worlds[i]; if (!r) return; T.sel = r.wid;
  document.querySelectorAll('#twList .twr').forEach(b => b.classList.toggle('on', +b.dataset.i === i));
  if (T.scene) { if (T.ch) T.scene.setCharacter(T.ch); T.scene.setFocus(true); }
  const j = $('#btnJoin'); j.disabled = false; j.textContent = r.live ? '合流（JOIN）' : '参加（JOIN）';
  const who = $('#twWho'); let hb = who && who.querySelector('.hostOpt'); if (who && !hb) { hb = document.createElement('label'); hb.className = 'hostOpt'; hb.innerHTML = '<input type="checkbox" id="tHost" checked> サーバーを開いて仲間を呼ぶ'; who.appendChild(hb); }
  if (hb) hb.style.display = r.owner && G.net.online ? '' : 'none';
  j.onclick = () => { uiSelect(); AFTER.host = !!(r.owner && $('#tHost') && $('#tHost').checked); continueGame(T.code, r.wid); };
}
// ルームコードで友達の島へ：先にコードを確かめてから、自分のキャラで起動してそのまま参加
const AFTER = { room: null, host: false };
async function joinByRoom() {
  const msg = $('#tRoomMsg'), rc = cleanCode($('#tRoomIn').value);
  if (!T.code) { msg.innerHTML = '<b style="color:#ffb070">先に「新規ワールド作成」でキャラクターを作ってください。</b>そのあとゲーム内のメニュー「パーティー」からも参加できます'; return; }
  if (rc.length !== 6) { msg.textContent = '6文字のルームコードを入れてください'; return; }
  if (!G.net.online) { msg.innerHTML = '<b style="color:#ffb070">オフラインのため参加できません。</b>Firebase の設定（js/config.js）と、Authentication の「匿名」ログインが有効か確認してください'; return; }
  msg.textContent = '確認中…';
  let m = null; try { m = await G.net.db.get('rooms/' + rc + '/meta'); } catch (e) { msg.textContent = '確認できませんでした：' + e.message; return; }
  if (!m) { msg.innerHTML = '<b style="color:#ffb070">コードが見つかりません。</b>打ち間違いか、相手がまだ一度もサーバーを開いていない可能性があります（相手はゲーム内の ⚙メニュー →「パーティー」でサーバーを開けます）'; return; }
  if (m.wid === T.code) { msg.textContent = 'これは自分の島のコードです。下の「自分の島」から参加してください'; return; }
  const live = !m.closed && G.net.now() - (m.hb || 0) < 20000;
  msg.textContent = live ? `${m.hostName || '友達'} の島に参加します…` : `${m.hostName || '友達'} の島はだれもいないので、あなたが起動して入ります…`; AFTER.room = rc; continueGame(T.code, null);
}
function settingsPanel() {
  const st = G.settings, q = st.lite ? 'lite' : String(st.quality ?? 1);
  const p = panel(`<div class="tph">キャラクター・設定 <small>SURVIVOR</small><button class="x">閉じる</button></div><div class="tpb">
    <div class="tset"><h4>キャラクター</h4><div class="row">${T.name ? `<b>${esc(T.name)}</b>${T.ch ? `　Lv ${T.ch.lvl || 1}` : ''}` : 'まだキャラクターがいません'}</div>
      <div class="row">${T.ch ? '<button data-s="look">見た目を変える</button>' : ''}<button data-s="restore">引き継ぎコードで復元</button></div></div>
    ${T.code ? `<div class="tset"><h4>引き継ぎコード</h4><div class="row"><span class="code">${fmtCode(T.code)}</span><button data-s="copy">コピー</button></div><div class="row"><small class="dim">別の端末で続きを遊ぶ時に使います。必ず控えてください。</small></div></div>` : ''}
    <div class="tset"><h4>画質</h4><div class="row">${[['lite', '軽い'], ['0', '低'], ['1', '標準'], ['2', '高'], ['3', '最高']].map(([k, n]) => `<button data-q="${k}" class="${q === k ? 'on' : ''}">${n}</button>`).join('')}</div></div>
    <div class="tset"><h4>描画解像度</h4><div class="row"><button data-dyn="1" class="${st.dynamic ? 'on' : ''}">自動</button><button data-dyn="0" class="${st.dynamic ? '' : 'on'}">固定</button></div>
    <div class="row"><small class="dim">本編の開始時に反映。固定は選択した画質の上限で描画します。スマホは標準・自動を推奨します。</small></div></div>
    <div class="tset"><h4>音量</h4><div class="row">効果音・環境音 <input type="range" min="0" max="1" step="0.05" value="${st.sound ?? 0.6}" data-v="sound"></div><div class="row">音楽　　　　 <input type="range" min="0" max="1" step="0.05" value="${st.music ?? 0.8}" data-v="music"></div></div>
  </div>`);
  const save = () => { try { localStorage.setItem('primal_settings', JSON.stringify(G.settings)); } catch { } };
  p.querySelectorAll('[data-q]').forEach(b => b.onclick = () => { const k = b.dataset.q; if (k === 'lite') G.settings.lite = true; else { G.settings.lite = false; G.settings.quality = +k; } save(); uiSelect(); settingsPanel(); });
  p.querySelectorAll('[data-dyn]').forEach(b => b.onclick = () => { st.dynamic = b.dataset.dyn === '1'; save(); uiSelect(); settingsPanel(); });
  p.querySelectorAll('[data-v]').forEach(r => r.oninput = () => { const v = +r.value; G.settings[r.dataset.v] = v; save(); if (r.dataset.v === 'sound') G.audio.setVol(v); else if (T.music) T.music.setVol(v); });
  const b = (k) => p.querySelector(`[data-s="${k}"]`);
  if (b('restore')) b('restore').onclick = () => { closePanel(); show('sRestore'); };
  if (b('copy')) b('copy').onclick = () => { navigator.clipboard && navigator.clipboard.writeText(fmtCode(T.code)); b('copy').textContent = 'コピーしました'; };
  if (b('look')) b('look').onclick = () => { closePanel(); openLookEditor({ title: `${T.name || ''} の見た目を変える`, look: T.ch && T.ch.look, cancelText: 'もどる', onCancel: () => show('sTitle'), onDone: async (look) => {
    T.ch.look = look; T.ch.svAt = Date.now(); try { localStorage.setItem('primal_char_' + T.code, JSON.stringify(T.ch)); } catch { } try { await G.net.saveChar(T.code, T.ch); } catch (e) { console.warn(e); }
    if (T.scene) T.scene.setCharacter(T.ch); show('sTitle'); } }); };
}

async function newGame() {
  G.audio.init();
  const saved = localStorage.getItem(CODE_KEY);
  if (saved && !confirm('この端末には既にデータがあります。新しく始めると新しい引き継ぎコードが発行されます（古いデータはコードで復元できます）。続けますか？')) return;
  show('sIssue'); $('#issueCode').textContent = '発行中…'; $('#syncSt').textContent = ''; $('#btnIssueNext').disabled = true;
  try {
    const code = await G.net.issueCode();
    $('#issueCode').textContent = fmtCode(code); $('#syncSt').textContent = '⏳ 同期中…';
    localStorage.setItem(CODE_KEY, code);
    const check = await G.net.loadAccount(code);
    $('#syncSt').textContent = check ? (G.net.online ? '✅ サーバーと同期しました' : '✅ この端末に保存しました（オフライン）') : '⚠️ 同期に失敗しました';
    $('#btnCopy').onclick = () => { navigator.clipboard && navigator.clipboard.writeText(fmtCode(code)); $('#btnCopy').textContent = 'コピーしました'; };
    $('#btnIssueNext').disabled = false;
    $('#btnIssueNext').onclick = () => askName(code);
  } catch (e) { $('#issueCode').textContent = 'エラー'; $('#syncSt').textContent = e.message; }
}

function askName(code) {
  show('sName'); const inp = $('#nameIn'); inp.value = ''; setTimeout(() => inp.focus(), 50);
  $('#btnStart').onclick = async () => {
    const name = inp.value.trim().slice(0, 12); if (!name) { $('#nameErr').textContent = '名前を入力してください'; return; }
    $('#nameErr').textContent = '';
    openLookEditor({ title: `${name} の見た目を決めよう`, onCancel: () => show('sName'), onDone: async (look) => {
      show('sLoad'); $('#loadMsg').textContent = '同期中…';
      try { await G.net.saveName(code, name); } catch (e) { console.warn(e); }
      start(code, name, null, look);
    } });
  };
  inp.onkeydown = (e) => { if (e.key === 'Enter') $('#btnStart').click(); };
}

async function continueGame(code, pickWid) {
  if (G.contBusy) return; G.contBusy = true; setTimeout(() => { G.contBusy = false; }, 4000);
  G.audio.init(); show('sLoad'); $('#loadMsg').textContent = 'データを同期中…';
  let acc = null; try { acc = await G.net.loadAccount(code); } catch { }
  let local = null; try { local = JSON.parse(localStorage.getItem('primal_char_' + code) || 'null'); } catch { }
  let ch = acc && acc.char ? acc.char : local;
  // 端末側の保存が新しければそちらを使う（v7.1：サーバーへの保存が間に合わずに固まった・閉じた時の巻き戻りを防ぐ。以前は30秒以上新しい時だけだった）
  if (acc && acc.char && local) { const lt = local.svAt || 0, at = acc.char.svAt || 0, lp = local.playT || 0, ap = acc.char.playT || 0;
    if (lt && at ? lt > at && lp >= ap - 1 : lp > ap) ch = local; }
  const name = (acc && acc.name) || (ch && ch.name);
  if (!name) { askName(code); return; }
  // 共有ワールド（v7）：メンバーになっている仲間の島があれば、どの島で遊ぶか選べる（誰もいない島は自分が起動できる）
  if (pickWid !== undefined) { start(code, name, ch, null, pickWid); return; } // タイトルのワールド一覧で選んだ島
  const sv = acc && acc.servers ? Object.entries(acc.servers).filter(([w]) => w !== code) : [];
  if (sv.length) { const wid = await chooseWorld(code, sv); start(code, name, ch, null, wid); return; }
  start(code, name, ch);
}

async function restore() {
  const code = cleanCode($('#restoreIn').value); $('#restoreErr').textContent = '';
  if (code.length !== 12) { $('#restoreErr').textContent = '12文字のコードを入力してください'; return; }
  $('#restoreErr').textContent = '確認中…';
  const acc = await G.net.loadAccount(code).catch(() => null);
  if (!acc) { $('#restoreErr').textContent = G.net.online ? 'コードが見つかりません' : 'オフラインです。Firebaseを設定してください'; return; }
  localStorage.setItem(CODE_KEY, code); $('#restoreErr').textContent = '';
  if (!acc.name) { askName(code); return; }
  start(code, acc.name, acc.char || null);
}

async function chooseWorld(code, list) {
  const box = $('#sLoad'); show('sLoad'); $('#loadMsg').textContent = 'どの島で遊びますか？';
  const rows = await Promise.all(list.map(async ([wid, v]) => { let live = 0, member = false; try { const rc = await G.net.db.get('worlds/' + wid + '/room'); const m = rc ? await G.net.db.get('rooms/' + rc + '/meta') : null; if (m && !m.closed && G.net.now() - (m.hb || 0) < 20000) { const mem = await G.net.db.get('rooms/' + rc + '/mem') || {}; live = Object.keys(mem).length; } const ms = await G.net.db.get('worlds/' + wid + '/members') || {}; member = !!ms[code]; } catch { } return { wid, n: v.n || '仲間', live, member }; }));
  const sp = box.querySelector('.spin'); if (sp) sp.style.display = 'none';
  const div = document.createElement('div'); div.className = 'wchoose';
  div.innerHTML = `<button data-w="">自分の島<small>あなたが持ち主の島</small></button>` + rows.filter(r => r.member).map(r => `<button data-w="${r.wid}">${r.n.replace(/[<>&]/g, '')} の島<small>${r.live ? `仲間がプレイ中（${r.live}/${MAX_PLAYERS}人）— 合流する` : 'スリープ中 — あなたが起動して遊べる'}</small></button>`).join('');
  box.appendChild(div);
  return await new Promise(res => div.querySelectorAll('button').forEach(b => b.onclick = () => { div.remove(); if (sp) sp.style.display = ''; res(b.dataset.w || null); }));
}
function start(code, name, ch, look, wid = null) {
  if (G.booting) return; G.booting = true; // 二重に起動しない（連打・二重タップで描画ループが2つ動き、重く・ちらつくのを防ぐ）
  show('sLoad'); $('#loadMsg').textContent = '島を生成中…'; $('#tPanel').classList.add('hidden');
  stopTitle(); // タイトルの3Dと音楽を止めて、メモリを本編にゆずる
  setTimeout(async () => {
    try {
      G.code = code; G.name = name;
      const canvas = $('#cv');
      G.input = new Input(canvas); new UI();
      const game = new Game(canvas);
      const p = new Player(); if (ch) p.load(ch); p.name = name; if (look) p.look = look;
      $('#title').classList.add('hidden'); $('#hud').classList.remove('hidden');
      if (G.input.touch) document.body.classList.add('touchdev');
      await game.start(p);
      if (wid) { const r = await game.joinServer(wid).catch(e => ({ ok: false, msg: String(e) })); if (r && !r.ok) G.ui.notify(r.msg); }
      if (AFTER.room) { const rc = AFTER.room; AFTER.room = null; const r = await game.joinByCode(rc).catch(e => ({ ok: false, msg: String(e.message || e) })); if (r && !r.ok) { G.ui.notify(r.msg, 'warn'); G.ui.openPanel('party'); } } // タイトルでルームコードを入れた
      else if (AFTER.host && G.net.online && !G.net.room) { AFTER.host = false; try { await game.createParty(); G.ui.openPanel('party'); } catch (e) { G.ui.notify('ルームを作れませんでした：' + e.message, 'warn'); } } // 仲間を呼ぶ
      G.ui.notify(`ようこそ、${name}。引き継ぎコードはメニュー（⚙️）でいつでも確認できます`, 'lv');
      if (!ch) setTimeout(() => G.ui.notify('まずは素手で木を叩いて「わら」と「木材」を集めよう（I でエングラム）'), 2500);
      else if (!ch.look) setTimeout(() => G.ui.notify('👤 ⚙️メニューの「見た目を変更」でキャラクターの見た目を選べます'), 4000);
    } catch (e) { console.error(e); G.booting = false; $('#loadMsg').textContent = '起動に失敗しました：' + e.message; }
  }, 30);
}

window.addEventListener('error', (e) => { const el = document.getElementById('loadMsg'); if (el && !G.started) el.textContent = 'エラー：' + e.message; });
if (location.search.includes('debug')) window.__G = G;
boot();

// スマホのブラウザは 100vh が「見えている高さ」より大きいので、実際の高さを CSS 変数にする（画面が切れて戻れない問題の対策）
// v12.8：画面の高さ。キーボードを閉じた後・回転の後・アプリに戻った時に小さいまま残ると、画面の下が黒く切れていた。
// 高さは「画面の要素の高さ・ウィンドウの高さ」の大きい方を使い、回転・復帰のあとは何回か測り直す（さらに1.5秒ごとに確認）
{ let last = ''; const setH = () => { const de = document.documentElement, g = document.getElementById('game'); const h = Math.max(innerHeight || 0, de.clientHeight || 0, g ? g.clientHeight : 0, (window.visualViewport && visualViewport.height) || 0);
    const v = h + 'px'; if (v === last) return; last = v; de.style.setProperty('--ah', v); de.style.setProperty('--vh', (h / 100) + 'px'); try { G.game && G.game.R && G.game.R.resize(); } catch { } dispatchEvent(new Event('resize')); };
  const later = () => { for (const t of [60, 250, 600, 1200]) setTimeout(setH, t); };
  setH(); addEventListener('resize', () => setTimeout(setH, 0)); addEventListener('orientationchange', later); addEventListener('pageshow', later); addEventListener('focusout', later);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) later(); }); if (window.visualViewport) visualViewport.addEventListener('resize', () => setTimeout(setH, 0)); setInterval(setH, 1500); }
