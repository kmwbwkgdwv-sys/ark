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
  G.audio.init(); show('sLoad'); $('#loadMsg').textContent = 'データを同期中…';
  let acc = null; try { acc = await G.net.loadAccount(code); } catch { }
  let local = null; try { local = JSON.parse(localStorage.getItem('primal_char_' + code) || 'null'); } catch { }
  let ch = acc && acc.char ? acc.char : local;
  if (acc && acc.char && local && (local.playT || 0) > (acc.char.playT || 0) + 30) ch = local; // 端末側が新しい
  const name = (acc && acc.name) || (ch && ch.name);
  if (!name) { askName(code); return; }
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

function start(code, name, ch, look) {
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
      G.ui.notify(`ようこそ、${name}。引き継ぎコードはメニュー（⚙️）でいつでも確認できます`, 'lv');
      if (!ch) setTimeout(() => G.ui.notify('まずは素手で木を叩いて「わら」と「木材」を集めよう（I でエングラム）'), 2500);
      else if (!ch.look) setTimeout(() => G.ui.notify('👤 ⚙️メニューの「見た目を変更」でキャラクターの見た目を選べます'), 4000);
    } catch (e) { console.error(e); $('#loadMsg').textContent = '起動に失敗しました：' + e.message; }
  }, 30);
}

window.addEventListener('error', (e) => { const el = document.getElementById('loadMsg'); if (el && !G.started) el.textContent = 'エラー：' + e.message; });
if (location.search.includes('debug')) window.__G = G;
boot();
