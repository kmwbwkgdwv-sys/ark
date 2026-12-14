// 入力：キーボード・マウス・タッチ
import { G } from './state.js';
import { clamp } from './engine/math.js';

export class Input {
  constructor(canvas) {
    this.c = canvas; this.keys = new Set(); this.I = { mx: 0, mz: 0, camYaw: 0, camPitch: -0.2, jump: false, jumpPressed: false, sprint: false, crouch: false, attack: false, attackPressed: false, interactPressed: false, reloadPressed: false, rotatePressed: false, hotPressed: null };
    this.touch = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window; this.locked = false; this.joy = null; this.look = null; this.crouchToggle = false; this.sprintToggle = false; this.btnHeld = new Set();
    this.press = new Set(); this.uiBlock = false;
    addEventListener('keydown', e => this.kd(e)); addEventListener('keyup', e => this.keys.delete(e.code));
    // v11.3：パソコンはボタンを押さなくてもマウスを動かすだけで視点が回る（クリックでマウスを固定。固定できない環境でも動かすだけで回る）
    this.mouse = matchMedia('(any-pointer: fine)').matches || !this.touch; this.lastTouch = 0; this.lockFail = false; this.mx0 = null;
    addEventListener('touchstart', () => { this.lastTouch = performance.now(); }, { passive: true, capture: true });
    const mouseOK = () => this.mouse && performance.now() - this.lastTouch > 900; // タッチ直後の「なりすましマウス」は無視
    const fail = () => { if (!this.lockPending) return; this.lockPending = false; this.lockErr = (this.lockErr || 0) + 1; if (this.lockErr >= 3) this.lockFail = true; }; // 3回続けて固定できなければ、固定せずに遊ぶ
    const lock = () => { if (this.lockFail || !canvas.requestPointerLock) return false; this.lockPending = true; this.lockReqT = performance.now(); try { const r = canvas.requestPointerLock(); if (r && r.catch) r.catch(fail); } catch { this.lockFail = true; this.lockPending = false; return false; } return true; };
    this.lockMouse = () => { if (mouseOK() && !this.locked && !this.uiBlock && G.started) lock(); };
    canvas.addEventListener('mousedown', e => { if (!mouseOK()) return; G.audio && G.audio.init(); if (this.lockPending && !this.locked && performance.now() - this.lockReqT > 1500) fail(); if (!this.locked && !this.uiBlock && !this.lockFail && (!this.lockReqT || performance.now() - this.lockReqT > 1500)) { if (lock()) return; } if (e.button === 0) { this.I.attack = true; this.press.add('attack'); } if (e.button === 2) { this.aim = true; this.rHeld = true; this.press.add('attack2'); } if (e.button === 1) { e.preventDefault(); this.press.add('mmb'); } }); // v9：中クリックでピン
    addEventListener('mouseup', e => { if (e.button === 0) this.I.attack = false; if (e.button === 2) { this.aim = false; this.rHeld = false; } });
    canvas.addEventListener('contextmenu', e => e.preventDefault());
    document.addEventListener('pointerlockchange', () => { this.locked = document.pointerLockElement === canvas; if (this.locked) { this.lockReqT = 0; this.lockErr = 0; this.lockPending = false; } });
    document.addEventListener('pointerlockerror', fail);
    document.addEventListener('mouseleave', () => { this.mOver = false; });
    addEventListener('mousemove', e => { this.mx0 = e.clientX; this.my0 = e.clientY; this.mOver = e.target === canvas;
      if (!this.locked) { if (!mouseOK() || this.uiBlock || !G.started || e.target !== canvas || this.layoutEdit) return; if (Math.abs(e.movementX) > 200 || Math.abs(e.movementY) > 200) return; } // 固定していない時：画面の上でマウスを動かすだけで視点を回す
      const s = 0.0024 * G.settings.sens * (G.lookMul || 1); this.I.camYaw -= e.movementX * s; this.I.camPitch = clamp(this.I.camPitch - e.movementY * s * (G.settings.invert ? -1 : 1), -1.45, 1.3); });
    addEventListener('wheel', e => { if (this.uiBlock || !G.started) return; const p = G.player; if (!p) return; this.I.hotPressed = ((p.sel + (e.deltaY > 0 ? 1 : -1)) + 10) % 10; }, { passive: true });
    if (this.touch) this.setupTouch();
    addEventListener('blur', () => { this.keys.clear(); this.I.attack = false; this.rHeld = false; });
  }
  kd(e) {
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
    if (!this.keys.has(e.code)) this.press.add(e.code); this.keys.add(e.code); G.audio && G.audio.init();
    if (['Tab', 'Space'].includes(e.code)) e.preventDefault();
  }
  setupTouch() {
    const zone = document.getElementById('touch'); zone.style.display = 'block';
    const jb = document.getElementById('joy'), jk = document.getElementById('joyKnob');
    // v7.1：指が離れた知らせ（touchend）が届かず「スライドが効かない」状態が残るのを防ぐ。
    // いま画面にある指の一覧と照らし合わせて、もう無い指の操作は終わらせる
    const endJoy = () => { this.joy = null; this.I.mx = this.I.mz = 0; jb.style.display = 'none'; this.joySprint = false; };
    const alive = (e) => { const ids = new Set(); for (const t of e.touches) ids.add(t.identifier);
      if (this.joy && !ids.has(this.joy.id)) endJoy(); if (this.look && !ids.has(this.look.id)) this.look = null;
      if (this.btnTouch) for (const [id, b] of [...this.btnTouch]) if (!ids.has(id)) { this.btnUp(b); this.btnTouch.delete(id); document.querySelectorAll(`[data-btn="${b}"]`).forEach(x => x.classList.remove('on')); if (b === 'attack') this.atkLook = null; } };
    this.resetTouches = () => { if (this.joy) endJoy(); this.look = null; if (this.btnTouch) { for (const b of this.btnTouch.values()) this.btnUp(b); this.btnTouch.clear(); } this.atkLook = null; document.querySelectorAll('[data-btn].on').forEach(x => { if (!['sprint', 'crouch'].includes(x.dataset.btn)) x.classList.remove('on'); }); };
    addEventListener('touchstart', alive, { passive: true, capture: true });
    addEventListener('blur', () => this.resetTouches()); document.addEventListener('visibilitychange', () => { if (document.hidden) this.resetTouches(); });
    const ts = (e) => {
      G.audio && G.audio.init(); if (this.layoutEdit) return; alive(e);
      for (const t of e.changedTouches) {
        const el = document.elementFromPoint(t.clientX, t.clientY); const btn = el && el.closest('[data-btn]');
        if (btn) { const b = btn.dataset.btn; this.btnDown(b, t.identifier); btn.classList.add('on'); e.preventDefault(); continue; }
        if (el && el.closest('.panel,.hud-click,#hotbar,.modal')) continue;
        if (t.clientX < innerWidth * 0.42 && !this.joy) { this.joy = { id: t.identifier, x: t.clientX, y: t.clientY }; const js = G.settings.joyScale || 1; jb.style.display = 'block'; jb.style.left = (t.clientX - 60 * js) + 'px'; jb.style.top = (t.clientY - 60 * js) + 'px'; jk.style.transform = 'translate(0,0)'; e.preventDefault(); }
        else if (!this.look) { this.look = { id: t.identifier, x: t.clientX, y: t.clientY }; e.preventDefault(); }
      }
    };
    const tm = (e) => {
      if (!this.joy && !this.look && !(this.btnTouch && this.btnTouch.size)) return;
      for (const t of e.changedTouches) {
        if (this.joy && t.identifier === this.joy.id) { let dx = t.clientX - this.joy.x, dy = t.clientY - this.joy.y; const l = Math.hypot(dx, dy), m = 55 * (G.settings.joyScale || 1); if (l > m) { dx = dx / l * m; dy = dy / l * m; } jk.style.transform = `translate(${dx}px,${dy}px)`; this.I.mx = dx / m; this.I.mz = -dy / m; this.joySprint = false; }
        else if (this.look && t.identifier === this.look.id) { const s = 0.0055 * G.settings.sens * (G.lookMul || 1); this.I.camYaw -= (t.clientX - this.look.x) * s; this.I.camPitch = clamp(this.I.camPitch - (t.clientY - this.look.y) * s * (G.settings.invert ? -1 : 1), -1.45, 1.3); this.look.x = t.clientX; this.look.y = t.clientY; }
        else if (this.btnTouch && this.btnTouch.get(t.identifier) === 'attack') { const s = 0.004 * G.settings.sens * (G.lookMul || 1); const lp = this.atkLook || (this.atkLook = { x: t.clientX, y: t.clientY }); this.I.camYaw -= (t.clientX - lp.x) * s; this.I.camPitch = clamp(this.I.camPitch - (t.clientY - lp.y) * s, -1.45, 1.3); lp.x = t.clientX; lp.y = t.clientY; }
      }
    };
    const te = (e) => {
      for (const t of e.changedTouches) {
        if (this.joy && t.identifier === this.joy.id) { this.joy = null; this.I.mx = this.I.mz = 0; jb.style.display = 'none'; this.joySprint = false; }
        if (this.look && t.identifier === this.look.id) this.look = null;
        if (this.btnTouch && this.btnTouch.has(t.identifier)) { const b = this.btnTouch.get(t.identifier); this.btnUp(b); this.btnTouch.delete(t.identifier); document.querySelectorAll(`[data-btn="${b}"]`).forEach(x => x.classList.remove('on')); if (b === 'attack') this.atkLook = null; }
      }
    };
    // v7.1：画面（3D）とボタンの上で始まった指だけを受け持つ。メニューやインベントリの上の指はブラウザにそのまま任せるので、
    // 一覧のスクロールがゲームの処理待ちで引っかからない（以前はゲーム全体で受けて、スクロールのたびに処理待ちが入っていた）
    this.c.addEventListener('touchstart', ts, { passive: false }); zone.addEventListener('touchstart', ts, { passive: false });
    // v11.5：スティックを押したまま、ほかの指で上のボタン（持ち物・地図など）・ホットバー・ミニマップを押せるように。
    // 2本目の指のタップはブラウザが「クリック」にしてくれないことがあるので、指が触れた瞬間に反応させる（クリックの二重発動はしない）
    const hudTap = (e) => {
      if (this.layoutEdit || !G.started) return;
      for (const t of e.changedTouches) {
        const el = document.elementFromPoint(t.clientX, t.clientY); if (!el || el.closest('.panel,.modal,#title')) continue;
        const tg = el.closest('[data-ui]') || el.closest('#hotbar [data-hot]') || el.closest('#minimap'); if (!tg) continue;
        if (e.cancelable) e.preventDefault(); tg.classList.add('tapOn'); setTimeout(() => tg.classList.remove('tapOn'), 160); tg.click();
      }
    };
    addEventListener('touchstart', hudTap, { passive: false, capture: true });
    addEventListener('touchmove', tm, { passive: true }); addEventListener('touchend', te); addEventListener('touchcancel', te);
  }
  btnDown(b, id) {
    (this.btnTouch || (this.btnTouch = new Map())).set(id, b); this.btnHeld.add(b);
    if (b === 'attack') { this.I.attack = true; this.press.add('attack'); }
    else if (b === 'jump') { this.I.jump = true; this.press.add('Space'); }
    else if (b === 'crouch') { this.crouchToggle = !this.crouchToggle; }
    else if (b === 'sprint') { this.sprintToggle = !this.sprintToggle; }
    else this.press.add('btn:' + b);
  }
  btnUp(b) { this.btnHeld.delete(b); if (b === 'attack') this.I.attack = false; if (b === 'jump') this.I.jump = false; }
  // 毎フレーム：押下状態から入力をまとめる
  poll() {
    const I = this.I, k = this.keys, p = this.press;
    { const now = performance.now(), dt = Math.min(0.05, (now - (this.pT || now)) / 1000); this.pT = now; // マウスを固定していない時：画面の端にカーソルを置くと、その方向へ回り続ける
      if (!this.locked && this.mouse && this.mOver && this.mx0 != null && !this.uiBlock && G.started && now - this.lastTouch > 900) { const w = innerWidth, e = Math.max(12, w * 0.025), sp = 1.6 * G.settings.sens * (G.lookMul || 1) * dt;
        if (this.mx0 < e) I.camYaw += sp; else if (this.mx0 > w - e) I.camYaw -= sp; } }
    if (!this.touch || !this.joy) { if (!this.touch || k.size) { I.mx = (k.has('KeyD') ? 1 : 0) - (k.has('KeyA') ? 1 : 0); I.mz = (k.has('KeyW') ? 1 : 0) - (k.has('KeyS') ? 1 : 0); } }
    if (this.uiBlock) { I.mx = I.mz = 0; }
    I.jump = k.has('Space') || this.btnHeld.has('jump'); I.jumpPressed = p.has('Space');
    if (this.sprintToggle && G.player && G.player.exh) this.sprintToggle = false; // スタミナ切れで自動的に解除
    I.sprint = k.has('ShiftLeft') || k.has('ShiftRight') || this.sprintToggle; // スマホはダッシュボタンで切り替えた時だけ本気ダッシュ
    const mounted = !!(G.player && G.player.mount); // v12.1：騎乗中の C は第3アクション（しゃがみではない）
    if (p.has('ControlLeft') || (p.has('KeyC') && !mounted)) this.crouchToggle = !this.crouchToggle; I.crouch = this.crouchToggle;
    I.attackPressed = p.has('attack'); if (this.uiBlock) { I.attack = false; I.attackPressed = false; }
    I.interactPressed = p.has('KeyE') || p.has('btn:use'); I.useHeld = k.has('KeyE') || this.btnHeld.has('use'); I.tHeld = k.has('KeyT') || this.btnHeld.has('whistle'); // v11：T／📣の長押し＝個別の命令ホイール // v11：長押し（蘇生） I.reloadPressed = p.has('KeyR') || p.has('btn:reload'); I.rotatePressed = p.has('KeyQ') || p.has('btn:rotate') || (p.has('KeyR') && G.player && G.player.heldItem() && G.player.heldItem().cat === 'struct');
    I.hotPressed = I.hotPressed ?? null; for (let i = 0; i < 10; i++) if (p.has('Digit' + ((i + 1) % 10))) I.hotPressed = i;
    I.aim = this.aim && !mounted; I.attack2Pressed = p.has('attack2') || p.has('btn:atk2'); I.attack2 = !!this.rHeld || this.btnHeld.has('atk2'); if (this.uiBlock) { I.attack2 = false; I.attack2Pressed = false; }
    const ui = { inv: p.has('KeyI') || p.has('Tab') || p.has('btn:inv'), map: p.has('KeyM') || p.has('btn:map'), scope: p.has('KeyZ'), tp: p.has('KeyO'), journal: p.has('KeyJ'), skills: p.has('KeyK'), party: p.has('KeyP') || p.has('btn:party'), menu: p.has('Escape') || p.has('btn:menu'), chat: p.has('Enter') || p.has('btn:chat'), pin: p.has('KeyB') || p.has('mmb') || p.has('btn:pin'), cam: p.has('KeyV') || p.has('btn:cam'), drop: p.has('KeyG'), whistle: p.has('KeyX'), nv: p.has('KeyN') || p.has('btn:nv'), giveup: p.has('btn:giveup'), wStay: p.has('KeyH'), wAttack: p.has('KeyU') };
    I.grabPressed = p.has('KeyF') || p.has('btn:grab');
    I.specialPressed = p.has('KeyX') || p.has('btn:special') || (mounted && p.has('KeyC')); // v8：騎乗中の特技 → v12.1：C（第3アクション）
    p.clear(); const out = { ...I, ui }; I.hotPressed = null; return out;
  }
}
