// キャラクターの見た目エディタ（3Dプレビューつき）：新規作成時と設定から開く
import { Renderer } from './engine/gl.js';
import { m4Compose, clamp } from './engine/math.js';
import { Geo, withDetail } from './engine/geom.js';
import { Rig, humanBones, buildPlayer, normLook, LOOK_OPT, DEFAULT_LOOK } from './models.js';
import { humanAnim } from './creatures.js';

let R = null, el = null, raf = 0, state = null;
const hex = (c) => '#' + c.toString(16).padStart(6, '0');
const PAT0 = [0, 0, 0, [0, 0, 0]];

function ensureDom() {
  if (el) return el;
  el = document.createElement('div'); el.id = 'lookEd'; el.className = 'hidden';
  el.innerHTML = `<div class="leBox"><div class="lePrev"><canvas id="leCv"></canvas><div class="leHint">ドラッグで回転</div><div class="leZoom"><button data-z="0" class="on">全身</button><button data-z="1">顔</button></div></div><div class="leCtl"><h2 id="leTitle"></h2><div id="leRows"></div><div class="leBtns"><button id="leRand">🎲 おまかせ</button><button id="leCancel">戻る</button><button id="leOk" class="primary">決定</button></div></div></div>`;
  document.body.appendChild(el);
  return el;
}
function rowsHtml(L) {
  const sw = (k, arr) => arr.map((c, i) => `<button class="sw${L[k] === i ? ' on' : ''}" data-k="${k}" data-v="${i}" style="background:${hex(c)}"></button>`).join('');
  const ch = (k, arr) => arr.map((n, i) => `<button class="chip${L[k] === i ? ' on' : ''}" data-k="${k}" data-v="${i}">${n}</button>`).join('');
  return `
  <div class="leRow"><label>性別</label><div><button class="chip${L.sx === 'm' ? ' on' : ''}" data-k="sx" data-v="m">男性</button><button class="chip${L.sx === 'f' ? ' on' : ''}" data-k="sx" data-v="f">女性</button></div></div>
  <div class="leRow"><label>肌の色</label><div>${sw('skin', LOOK_OPT.skin)}</div></div>
  <div class="leRow"><label>髪型</label><div>${ch('hair', LOOK_OPT.hair)}</div></div>
  <div class="leRow"><label>髪の色</label><div>${sw('hc', LOOK_OPT.hairCol)}</div></div>
  <div class="leRow"><label>目の色</label><div>${sw('eye', LOOK_OPT.eye)}</div></div>
  ${L.sx === 'm' ? `<div class="leRow"><label>ひげ</label><div>${ch('beard', LOOK_OPT.beard)}</div></div>` : ''}
  <div class="leRow"><label>化粧</label><div>${ch('paint', LOOK_OPT.paint)}</div></div>
  <div class="leRow"><label>身長 <b>${Math.round(L.h * 100)}%</b></label><div><input type="range" min="90" max="110" value="${Math.round(L.h * 100)}" data-k="h"></div></div>
  <div class="leRow"><label>体格 <b>${L.b < 0.34 ? '細身' : L.b > 0.66 ? '筋肉質' : '標準'}</b></label><div><input type="range" min="0" max="100" value="${Math.round(L.b * 100)}" data-k="b"></div></div>`;
}
export function openLookEditor({ title = 'キャラクターを作成', look = null, equip = {}, onDone, onCancel, cancelText = '戻る' } = {}) {
  ensureDom(); el.classList.remove('hidden');
  const L = normLook(look || DEFAULT_LOOK);
  state = { L, equip, mesh: null, key: '', yaw: 0.15, zoom: 0, t0: performance.now(), drag: null, rig: new Rig(humanBones()) };
  el.querySelector('#leTitle').textContent = title; el.querySelector('#leCancel').textContent = cancelText;
  const rows = el.querySelector('#leRows');
  const redraw = () => { rows.innerHTML = rowsHtml(state.L); };
  redraw();
  rows.onclick = (e) => { const b = e.target.closest('button[data-k]'); if (!b) return; const k = b.dataset.k; state.L[k] = k === 'sx' ? b.dataset.v : +b.dataset.v; if (k === 'sx' && b.dataset.v === 'f') state.L.beard = 0; redraw(); };
  rows.oninput = (e) => { const r = e.target; if (!r.dataset || !r.dataset.k) return; const v = +r.value; if (r.dataset.k === 'h') state.L.h = v / 100; else state.L.b = v / 100; const lab = r.closest('.leRow').querySelector('b'); if (lab) lab.textContent = r.dataset.k === 'h' ? v + '%' : (v < 34 ? '細身' : v > 66 ? '筋肉質' : '標準'); };
  el.querySelector('.leZoom').onclick = (e) => { const b = e.target.closest('button'); if (!b) return; state.zoom = +b.dataset.z; state.yaw = 0.15; el.querySelectorAll('.leZoom button').forEach(x => x.classList.toggle('on', x === b)); };
  el.querySelector('#leRand').onclick = () => {
    const r = (n) => Math.floor(Math.random() * n), L2 = state.L; L2.sx = Math.random() < 0.5 ? 'm' : 'f'; L2.skin = r(LOOK_OPT.skin.length); L2.hair = r(LOOK_OPT.hair.length); L2.hc = r(LOOK_OPT.hairCol.length); L2.eye = r(LOOK_OPT.eye.length);
    L2.beard = L2.sx === 'm' ? r(LOOK_OPT.beard.length) : 0; L2.paint = Math.random() < 0.6 ? 0 : r(LOOK_OPT.paint.length); L2.h = 0.92 + Math.random() * 0.16; L2.b = Math.random(); redraw();
  };
  const close = () => { cancelAnimationFrame(raf); raf = 0; el.classList.add('hidden'); };
  el.querySelector('#leOk').onclick = () => { const out = normLook(state.L); close(); onDone && onDone(out); };
  el.querySelector('#leCancel').onclick = () => { close(); onCancel && onCancel(); };
  // プレビュー
  const cv = el.querySelector('#leCv');
  if (!R) { try { R = new Renderer(cv, { pixelRatio: Math.min(devicePixelRatio || 1, 1.5) }); R.ground = R.mesh(new Geo().ellipsoid(0.75, 0.06, 0.75, 0x6a6458, { y: -0.03 }, 0, 32, 6, 0, 0x4a463e).ellipsoid(0.82, 0.03, 0.82, 0x3f5a2e, { y: -0.06 }, 0, 32, 4)); } catch (e) { console.warn(e); } }
  cv.onpointerdown = (e) => { state.drag = { x: e.clientX, yaw: state.yaw }; cv.setPointerCapture(e.pointerId); };
  cv.onpointermove = (e) => { if (state.drag) state.yaw = state.drag.yaw - (e.clientX - state.drag.x) * 0.012; };
  cv.onpointerup = cv.onpointercancel = () => { state.drag = null; };
  const frame = () => {
    raf = requestAnimationFrame(frame); if (!R) return;
    const key = JSON.stringify(state.L);
    if (key !== state.key) { state.key = key; if (state.mesh) R.disposeMesh(state.mesh); state.mesh = R.mesh(withDetail(1.6, () => buildPlayer(state.equip, state.L))); }
    const T = (performance.now() - state.t0) / 1000; if (!state.drag) state.yaw += 0.0025;
    R.resize(); const h = state.L.h, z = state.zoom; const ty = z ? 1.74 * h : 1.0 * h, d = z ? 1.05 : 3.0;
    R.setCamera(Math.sin(state.yaw) * d, ty + (z ? 0.02 : 0.25), Math.cos(state.yaw) * d, 0, ty, 0, z ? 0.6 : 0.75, 0.05, 60);
    const sd = [0.45, 0.8, 0.55], sl = Math.hypot(...sd); const sun = sd.map(v => v / sl);
    R.begin({ sunDir: sun, sunVis: sun, sunCol: [1.55, 1.45, 1.3], sunDiscCol: [0, 0, 0], sky: [0.45, 0.5, 0.6], gnd: [0.2, 0.18, 0.15], fogCol: [0.5, 0.6, 0.68], fogNear: 30, fogFar: 80, skyTop: [0.18, 0.32, 0.55], skyHor: [0.58, 0.68, 0.78], night: 0, moonDir: [0, 1, 0], time: T, lights: [], indoor: 0, cloud: 0.35, cloudCol: [0.95, 0.95, 0.97], expo: 1.05, wet: 0, wind: 0.2, grassR: 0, wave: 1 });
    const M = new Float32Array(16); m4Compose(M, 0, 0, 0, 0, 0, 0); R.draw(R.ground, M);
    const rig = state.rig; rig.reset(); humanAnim(rig, 0, 0, 0, T, false, {});
    m4Compose(M, 0, 0, 0, 0, 0, 0, h); R.drawSkinned(state.mesh, M, rig.compute(), { pat: PAT0, spec: 0.14 });
    R.flushTransparent();
  };
  if (!raf) frame();
}
export function lookEditorOpen() { return !!(el && !el.classList.contains('hidden')); }
