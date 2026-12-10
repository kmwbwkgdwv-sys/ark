// スマホのボタン配置・サイズの調整（⚙️ 設定 →「ボタン配置・サイズ」）
import { G } from './state.js';

const NAMES = { attack: '⚔️ 攻撃', use: '✋ アクション', jump: '⤴️ ジャンプ', sprint: '🏃 ダッシュ', crouch: '🧎 しゃがみ', reload: '🔁 弾薬', rotate: '🔄 回転', cam: '👁 視点', whistle: '📣 口笛', grab: '🦅 つかむ', special: '✨ 特技（第3アクション）', atk2: '💥 重撃（サブ攻撃）' };
const $ = (s) => document.querySelector(s);
const save = () => { try { localStorage.setItem('primal_settings', JSON.stringify(G.settings)); } catch { } };

// 保存済みの配置を画面に反映（起動時・画面サイズ変更時）
export function applyLayout() {
  const L = G.settings.btnLayout || {}, gs = G.settings.btnScale || 1;
  for (const el of document.querySelectorAll('#tbtns .tb')) {
    const k = el.dataset.btn, o = L[k], s = gs * ((o && o.s) || 1);
    if (o && o.x != null) { el.style.left = (o.x * 100) + '%'; el.style.top = (o.y * 100) + '%'; el.style.right = 'auto'; el.style.bottom = 'auto'; el.style.transform = `translate(-50%,-50%) scale(${s})`; }
    else { el.style.left = el.style.top = el.style.right = el.style.bottom = ''; el.style.transform = s !== 1 ? `scale(${s})` : ''; }
  }
  const jb = $('#joy'); if (jb) { const js = G.settings.joyScale || 1; jb.style.width = jb.style.height = (120 * js) + 'px'; const k = $('#joyKnob'); if (k) { k.style.width = k.style.height = (50 * js) + 'px'; k.style.left = k.style.top = (35 * js) + 'px'; } }
}

export function openLayoutEditor(onDone) {
  const body = document.body; body.classList.add('layoutEditing'); G.input.layoutEdit = true; G.input.uiBlock = true;
  const zone = $('#touch'); const prevDisp = zone.style.display; zone.style.display = 'block';
  const L = G.settings.btnLayout = G.settings.btnLayout || {}; let sel = 'attack';
  const box = document.createElement('div'); box.id = 'layoutEd';
  box.innerHTML = `<div class="leh"><b>🎮 ボタン配置・サイズ</b><span class="dim">ボタンをドラッグして好きな場所へ。タップで選択</span></div>
    <label>全体の大きさ <input type="range" id="leAll" min="0.6" max="1.6" step="0.05"><span id="leAllV"></span></label>
    <label><span id="leSelN"></span> の大きさ <input type="range" id="leOne" min="0.6" max="1.8" step="0.05"><span id="leOneV"></span></label>
    <label>移動スティックの大きさ <input type="range" id="leJoy" min="0.7" max="1.6" step="0.05"><span id="leJoyV"></span></label>
    <div class="row"><button id="leReset" class="mini">初期配置に戻す</button><button id="leDone">完了</button></div>`;
  document.getElementById('hud').appendChild(box);
  const all = box.querySelector('#leAll'), one = box.querySelector('#leOne'), joy = box.querySelector('#leJoy');
  const refresh = () => {
    all.value = G.settings.btnScale || 1; box.querySelector('#leAllV').textContent = Math.round(all.value * 100) + '%';
    one.value = (L[sel] && L[sel].s) || 1; box.querySelector('#leOneV').textContent = Math.round(one.value * 100) + '%'; box.querySelector('#leSelN').textContent = NAMES[sel] || sel;
    joy.value = G.settings.joyScale || 1; box.querySelector('#leJoyV').textContent = Math.round(joy.value * 100) + '%';
    for (const el of document.querySelectorAll('#tbtns .tb')) el.classList.toggle('leSel', el.dataset.btn === sel);
    applyLayout();
  };
  all.oninput = () => { G.settings.btnScale = +all.value; refresh(); };
  one.oninput = () => { (L[sel] = L[sel] || {}).s = +one.value; refresh(); };
  joy.oninput = () => { G.settings.joyScale = +joy.value; refresh(); const jb = $('#joy'); jb.style.display = 'block'; jb.style.left = '60px'; jb.style.top = (innerHeight - 60 - 120 * joy.value) + 'px'; clearTimeout(joy._t); joy._t = setTimeout(() => { if (!G.input.joy) jb.style.display = 'none'; }, 900); };
  // ドラッグ
  let drag = null;
  const down = (e) => {
    const el = e.target.closest('#tbtns .tb'); if (!el) return; e.preventDefault(); e.stopPropagation();
    sel = el.dataset.btn; const r = el.getBoundingClientRect(); drag = { el, dx: e.clientX - (r.left + r.width / 2), dy: e.clientY - (r.top + r.height / 2), moved: false }; refresh();
    try { el.setPointerCapture(e.pointerId); } catch { }
  };
  const move = (e) => {
    if (!drag) return; e.preventDefault(); drag.moved = true;
    const x = Math.min(0.98, Math.max(0.02, (e.clientX - drag.dx) / innerWidth)), y = Math.min(0.98, Math.max(0.04, (e.clientY - drag.dy) / innerHeight));
    const o = L[drag.el.dataset.btn] = L[drag.el.dataset.btn] || {}; o.x = +x.toFixed(4); o.y = +y.toFixed(4); applyLayout();
  };
  const up = () => { drag = null; };
  const tb = $('#tbtns'); tb.addEventListener('pointerdown', down, true); addEventListener('pointermove', move, { passive: false }); addEventListener('pointerup', up);
  const block = (e) => { if (e.target.closest('#layoutEd')) return; e.stopPropagation(); }; // ゲーム側のタッチ操作を止める
  for (const ev of ['touchstart', 'touchmove', 'touchend']) zone.addEventListener(ev, block, true);
  box.querySelector('#leReset').onclick = () => { G.settings.btnLayout = {}; for (const k of Object.keys(L)) delete L[k]; G.settings.btnScale = 1; G.settings.joyScale = 1; refresh(); };
  box.querySelector('#leDone').onclick = () => {
    tb.removeEventListener('pointerdown', down, true); removeEventListener('pointermove', move); removeEventListener('pointerup', up);
    for (const ev of ['touchstart', 'touchmove', 'touchend']) zone.removeEventListener(ev, block, true);
    for (const el of document.querySelectorAll('#tbtns .tb')) el.classList.remove('leSel');
    G.settings.btnLayout = L; save(); box.remove(); body.classList.remove('layoutEditing'); G.input.layoutEdit = false; G.input.uiBlock = false;
    if (!G.input.touch) zone.style.display = prevDisp || 'none'; applyLayout(); onDone && onDone();
  };
  refresh();
}
