// アイテムのアイコン画像：3Dモデルを小さな画面で撮影して画像にする（少しずつ裏で作る）
import { Renderer } from './engine/gl.js';
import { m4 } from './engine/math.js';
import { withDetail } from './engine/geom.js';
import { buildItemModel, geoBounds } from './itemModels.js';
import { ITEMS } from './data/items.js';
import { G } from './state.js';

const S = globalThis.matchMedia?.('(pointer:coarse)').matches ? 128 : 160; let R = null, cv = null, c2 = null, ok = true;
const cache = new Map(), queue = [], queued = new Set();
// 作ったアイコンは端末に保存（IndexedDB）。次回からは一瞬で表示。モデルを変えたら ICON_VER を上げる
const ICON_VER = 'v12.15-'+S; let db = null; // v12.6：PBR の光で撮り直す
try {
  const rq = indexedDB.open('primal-icons', 1);
  rq.onupgradeneeded = () => rq.result.createObjectStore('i');
  rq.onsuccess = () => { db = rq.result; try { const st = db.transaction('i').objectStore('i'), cur = st.openCursor(); cur.onsuccess = () => { const c = cur.result; if (!c) return; const [ver, id] = String(c.key).split('|'); if (ver === ICON_VER && !cache.has(id)) { cache.set(id, c.value); const qi = queue.indexOf(id); if (qi >= 0) queue.splice(qi, 1); for (const el of document.querySelectorAll(`i.ii[data-ic="${id}"]`)) el.innerHTML = `<img src="${c.value}" alt="" draggable="false">`; } c.continue(); }; } catch { } };
} catch { }
const save = (id, u) => { if (!db || !u) return; try { db.transaction('i', 'readwrite').objectStore('i').put(u, ICON_VER + '|' + id); } catch { } };
const IDENT = m4();

function init() {
  if (R || !ok) return !!R;
  try {
    cv = document.createElement('canvas'); cv.width = cv.height = S;
    R = new Renderer(cv, { pixelRatio: 1, aa: true, shadow: 0, minimal: true });
    R.resize = function () { cv.width = cv.height = S; this.gl.viewport(0, 0, S, S); this.aspect = 1; }; R.resize();
    c2 = document.createElement('canvas'); c2.width = c2.height = S;
  } catch (e) { ok = false; R = null; console.warn('icon renderer', e); }
  return !!R;
}

function render(id) {
  const it = ITEMS[id]; const g = withDetail(1.4, () => buildItemModel(id)); if (!g || !g.vcount) return null;
  // 細長い道具・武器は画面の対角線に沿うように傾けて大きく見せる
  if (it.mdl) { const rz = { pick: -Math.PI / 2, pickm: -Math.PI / 2, climbp: -Math.PI / 2 }[it.mdl]; if (rz) { const c = Math.cos(rz), sn = Math.sin(rz); for (const arr of [g.p, g.n]) for (let i = 0; i < g.vcount; i++) { const x = arr[i * 3], y = arr[i * 3 + 1]; arr[i * 3] = x * c - y * sn; arr[i * 3 + 1] = x * sn + y * c; } } }
  if (it.mdl) { const a = -0.78, c0 = Math.cos(a), s0 = Math.sin(a); for (const arr of [g.p, g.n]) for (let i = 0; i < g.vcount; i++) { const y = arr[i * 3 + 1], z = arr[i * 3 + 2]; arr[i * 3 + 1] = y * c0 - z * s0; arr[i * 3 + 2] = y * s0 + z * c0; } }
  const b = geoBounds(g), mesh = R.mesh(g), fov = 0.5;
  let d = it.mdl ? [1, 0.12, -0.3] : it.cat === 'struct' ? [0.8, 0.62, 1.0] : it.cat === 'armor' ? [0.35, 0.3, 1] : [0.62, 0.78, 0.9]; const l = Math.hypot(...d); d = d.map(v => v / l);
  // 外接球ではなく、カメラから見た幅・高さに合わせて距離を決める
  const ex = [b.mx[0] - b.mn[0], b.mx[1] - b.mn[1], b.mx[2] - b.mn[2]]; const right = [d[2], 0, -d[0]], rl = Math.hypot(...right) || 1; const up = [-d[1] * right[2] / rl, (d[2] * right[0] - d[0] * right[2]) / rl, d[1] * right[0] / rl];
  const span = (v) => Math.abs(v[0]) * ex[0] + Math.abs(v[1]) * ex[1] + Math.abs(v[2]) * ex[2];
  const half = Math.max(span(right.map(v => v / rl)), span(up)) * 0.5, depth = span(d) * 0.5;
  const c=b.c, tan=Math.tan(fov/2);
  let dist=.001;
  for(let j=0;j<g.p.length;j+=3){
    const x=g.p[j]-c[0],y=g.p[j+1]-c[1],z=g.p[j+2]-c[2];
    const a=Math.abs((right[0]*x+right[2]*z)/rl),v=Math.abs(up[0]*x+up[1]*y+up[2]*z);
    dist=Math.max(dist,x*d[0]+y*d[1]+z*d[2]+Math.max(a,v)*1.105/tan);
  }
  dist=Math.max(dist,depth*1.06);
  R.resize(); R.setCamera(c[0] + d[0] * dist, c[1] + d[1] * dist, c[2] + d[2] * dist, c[0], c[1], c[2], fov, dist * 0.05, dist * 4);
  const sd = [-0.18, 0.9, 0.68], sl = Math.hypot(...sd), sun = sd.map(v => v / sl);
  R.begin({ sunDir: sun, sunVis: sun, sunCol: [1.75, 1.65, 1.5], sunDiscCol: [0, 0, 0], sky: [0.55, 0.58, 0.65], gnd: [0.28, 0.25, 0.22], fogCol: [0, 0, 0], fogNear: 1e5, fogFar: 2e5, skyTop: [0, 0, 0], skyHor: [0, 0, 0], night: 0, moonDir: [0, 1, 0], time: 3, lights: [], indoor: 0, cloud: 0, cloudCol: [0, 0, 0], expo: 1.35, wet: 0, wind: 0, grassR: 0, wave: 0 });
  // 黒背景と白背景で2回描き、その差から透明度を正確に求める
  const gl = R.gl, A = new Uint8Array(S * S * 4), B = new Uint8Array(S * S * 4);
  gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); R.draw(mesh, IDENT, { spec: 0.25 }); R.flushTransparent(); gl.readPixels(0, 0, S, S, gl.RGBA, gl.UNSIGNED_BYTE, A);
  gl.clearColor(1, 1, 1, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); R.draw(mesh, IDENT, { spec: 0.25 }); R.flushTransparent(); gl.readPixels(0, 0, S, S, gl.RGBA, gl.UNSIGNED_BYTE, B);
  R.disposeMesh(mesh);
  const ctx = c2.getContext('2d'), img = ctx.createImageData(S, S);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const si = ((S - 1 - y) * S + x) * 4, di = (y * S + x) * 4;
    const al = 255 - ((B[si] - A[si]) + (B[si + 1] - A[si + 1]) + (B[si + 2] - A[si + 2])) / 3; const a = Math.max(0, Math.min(255, al));
    const k = a > 0 ? 255 / a : 0; img.data[di] = Math.min(255, A[si] * k); img.data[di + 1] = Math.min(255, A[si + 1] * k); img.data[di + 2] = Math.min(255, A[si + 2] * k); img.data[di + 3] = a;
  }
  ctx.putImageData(img, 0, 0); return c2.toDataURL('image/png');
}

// アイコンのURL（まだなら作成待ちに入れて null）
export function iconURL(id) {
  const u = cache.get(id); if (u !== undefined) return u;
  if (!queued.has(id) && ITEMS[id]) { queued.add(id); queue.unshift(id); } // 画面に出ているものから先に作る
  return null;
}
// 絵文字は使わない。作成待ちの間は、うっすら光る読み込み枠を出す
export function iconHTML(id, fallback) {
  const u = iconURL(id); return `<i class="ii" data-ic="${id}">${u ? `<img src="${u}" alt="" draggable="false">` : (fallback ?? '<span class="iload"></span>')}</i>`;
}
// 少しずつ作る（1回に1〜2個）
// v7.1：個数ではなく「時間」で区切る（スマホで1個に数十msかかっても、プレイ中の画面が固まらないように）
export function iconTick(budget = 8) {
  if (!queue.length || !budget) return; if (!R && (!G.started || G.t < 2)) return; if (!init()) return;
  const t0 = performance.now();
  for (let k = 0; queue.length && (k === 0 || performance.now() - t0 < budget); k++) {
    const id = queue.shift(); let u = null; try { u = render(id); } catch (e) { console.warn('icon', id, e); }
    cache.set(id, u); if (!u) continue; save(id, u);
    for (const el of document.querySelectorAll(`i.ii[data-ic="${id}"]`)) el.innerHTML = `<img src="${u}" alt="" draggable="false">`;
  }
}
// よく使うものから先に作っておく
export function warmIcons(ids) { for (const id of ids) iconURL(id); }

// ---- インベントリ中央の3Dキャラクター（装備が変わるたびに撮影し直す） ----
const PW = 240, PH = 360; let pc2 = null; const pcache = new Map();
export function portraitURL(key, buildGeo, bones) {
  if (pcache.has(key)) return pcache.get(key);
  try {
    // v7.1：アイコン用と同じ WebGL を使い回す（スマホは WebGL を何個も作るとメモリ不足で固まる・落ちるため）
    if (!init()) return null; const PR = R; if (!pc2) { pc2 = document.createElement('canvas'); pc2.width = PW; pc2.height = PH; }
    const sizeP = () => { cv.width = PW; cv.height = PH; PR.gl.viewport(0, 0, PW, PH); PR.aspect = PW / PH; };
    const g = withDetail(1.5, buildGeo);
    // 骨ごとの位置（立ち姿）を足して、そのまま描ける形にする
    const O = []; bones.forEach(b => { const q = b.p < 0 ? [0, 0, 0] : O[b.p]; O.push([q[0] + b.o[0], q[1] + b.o[1], q[2] + b.o[2]]); });
    for (let v = 0; v < g.vcount; v++) { const bi = Math.floor(g.b[v] * 0.5 + 0.01), o = O[bi] || [0, 0, 0]; g.p[v * 3] += o[0]; g.p[v * 3 + 1] += o[1]; g.p[v * 3 + 2] += o[2]; }
    const mesh = PR.mesh(g); sizeP();
    const yaw = 0.42, d = 3.3, cy = 0.98; PR.setCamera(Math.sin(yaw) * d, cy + 0.12, Math.cos(yaw) * d, 0, cy, 0, 0.62, 0.1, 20);
    const sd = [0.45, 0.8, 0.55], sl = Math.hypot(...sd), sun = sd.map(v => v / sl);
    PR.begin({ sunDir: sun, sunVis: sun, sunCol: [1.7, 1.6, 1.45], sunDiscCol: [0, 0, 0], sky: [0.5, 0.56, 0.62], gnd: [0.22, 0.2, 0.18], fogCol: [0, 0, 0], fogNear: 1e5, fogFar: 2e5, skyTop: [0, 0, 0], skyHor: [0, 0, 0], expo: 1.25, lights: [{ x: -2, y: 1.6, z: -1.5, r: 6, c: [0.35, 0.7, 0.85] }] });
    const gl = PR.gl, A = new Uint8Array(PW * PH * 4), B = new Uint8Array(PW * PH * 4);
    gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); PR.draw(mesh, IDENT, { spec: 0.2 }); gl.readPixels(0, 0, PW, PH, gl.RGBA, gl.UNSIGNED_BYTE, A);
    gl.clearColor(1, 1, 1, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); PR.draw(mesh, IDENT, { spec: 0.2 }); gl.readPixels(0, 0, PW, PH, gl.RGBA, gl.UNSIGNED_BYTE, B);
    PR.disposeMesh(mesh); R.resize();
    const ctx = pc2.getContext('2d'), img = ctx.createImageData(PW, PH);
    for (let y = 0; y < PH; y++) for (let x = 0; x < PW; x++) { const si = ((PH - 1 - y) * PW + x) * 4, di = (y * PW + x) * 4; const a = Math.max(0, Math.min(255, 255 - ((B[si] - A[si]) + (B[si + 1] - A[si + 1]) + (B[si + 2] - A[si + 2])) / 3)), k = a > 0 ? 255 / a : 0;
      img.data[di] = Math.min(255, A[si] * k); img.data[di + 1] = Math.min(255, A[si + 1] * k); img.data[di + 2] = Math.min(255, A[si + 2] * k); img.data[di + 3] = a; }
    ctx.putImageData(img, 0, 0); const u = pc2.toDataURL('image/png'); pcache.clear(); pcache.set(key, u); return u;
  } catch (e) { console.warn('portrait', e); try { R && R.resize(); } catch { } pcache.set(key, null); return null; }
}
