// 起動：タイトル → 引き継ぎコード発行 → 同期 → 名前 → 開始
import { G } from './state.js';
import { Net, fmtCode, cleanCode } from './net.js';
import { FIREBASE_CONFIG } from './config.js';
import { Game } from './game.js';
import { Player } from './player.js';
import { UI } from './ui.js';
import { Input } from './input.js';
import { Audio } from './fx.js';
import { openLookEditor } from './charEditor.js';

const $ = (s) => document.querySelector(s);
const show = (id) => { document.querySelectorAll('.tscreen').forEach(e => e.classList.toggle('hidden', e.id !== id)); };
const CODE_KEY = 'primal_code';

async function boot() {
  try { Object.assign(G.settings, JSON.parse(localStorage.getItem('primal_settings') || '{}')); } catch { }
  G.net = new Net(); G.audio = new Audio();
  $('#tStatus').textContent = '接続中…';
  const online = await G.net.init(FIREBASE_CONFIG);
  $('#tStatus').innerHTML = online ? '🟢 オンライン（Firebaseと同期）' : `🟠 オフライン（この端末のみに保存）${G.net.lastErr ? `<br><small>${G.net.lastErr}</small>` : ''}`;
  const saved = localStorage.getItem(CODE_KEY);
  if (saved) { $('#btnCont').classList.remove('hidden'); $('#contCode').textContent = fmtCode(saved); }
  $('#btnNew').onclick = () => newGame();
  $('#btnCont').onclick = () => continueGame(saved);
  // 描画が止まって自動で再読み込みした時は、そのまま続きから再開する（v7.1）
  try { const rs = sessionStorage.getItem('primal_resume'); if (rs) { sessionStorage.removeItem('primal_resume'); if (saved && rs === saved) setTimeout(() => continueGame(saved), 50); } } catch { }
  $('#btnRestore').onclick = () => show('sRestore');
  $('#btnRestoreGo').onclick = () => restore();
  document.querySelectorAll('[data-back]').forEach(b => b.onclick = () => show('sTitle'));
  show('sTitle');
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

async function continueGame(code) {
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
  div.innerHTML = `<button data-w="">自分の島<small>あなたが持ち主の島</small></button>` + rows.filter(r => r.member).map(r => `<button data-w="${r.wid}">${r.n.replace(/[<>&]/g, '')} の島<small>${r.live ? `仲間がプレイ中（${r.live}人）— 合流する` : 'スリープ中 — あなたが起動して遊べる'}</small></button>`).join('');
  box.appendChild(div);
  return await new Promise(res => div.querySelectorAll('button').forEach(b => b.onclick = () => { div.remove(); if (sp) sp.style.display = ''; res(b.dataset.w || null); }));
}
function start(code, name, ch, look, wid = null) {
  if (G.booting) return; G.booting = true; // 二重に起動しない（連打・二重タップで描画ループが2つ動き、重く・ちらつくのを防ぐ）
  show('sLoad'); $('#loadMsg').textContent = '島を生成中…';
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
{ const setH = () => { const h = (window.visualViewport && visualViewport.height) || innerHeight; document.documentElement.style.setProperty('--ah', h + 'px'); document.documentElement.style.setProperty('--vh', (h / 100) + 'px'); };
  setH(); addEventListener('resize', setH); addEventListener('orientationchange', () => setTimeout(setH, 250)); if (window.visualViewport) visualViewport.addEventListener('resize', setH); }
