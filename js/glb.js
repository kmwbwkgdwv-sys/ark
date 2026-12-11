// v12.7：.glb（glTF 2.0 のバイナリ）を読み込んで、恐竜を差し替える仕組み
// - assets/models/models.json に「どの種類の恐竜に、どのファイルを使うか」を書く（ファイルを置かなければ今までの手作りモデルのまま）
// - 骨（スキン）・4本までの骨の重み・色／法線／粗さ・金属の画像に対応。Draco 圧縮・KTX2 画像には対応しない
// - アニメーションミキサー：歩く・走る・吠える・噛みつく…のクリップを、なめらかに混ぜて切り替える（クロスフェード）。歩く速さに合わせて再生速度も変える
// - 再生した上から、首・頭を相手に向ける（注視）と、足を地面の高さに合わせる2関節IKを足す
import { G } from './state.js';

const qMul = (a, b, o = new Float32Array(4)) => { const ax = a[0], ay = a[1], az = a[2], aw = a[3], bx = b[0], by = b[1], bz = b[2], bw = b[3];
  o[0] = aw * bx + ax * bw + ay * bz - az * by; o[1] = aw * by - ax * bz + ay * bw + az * bx; o[2] = aw * bz + ax * by - ay * bx + az * bw; o[3] = aw * bw - ax * bx - ay * by - az * bz; return o; };
const qConj = (a, o = new Float32Array(4)) => { o[0] = -a[0]; o[1] = -a[1]; o[2] = -a[2]; o[3] = a[3]; return o; };
const qAxis = (x, y, z, ang, o = new Float32Array(4)) => { const l = Math.hypot(x, y, z) || 1, s = Math.sin(ang / 2) / l; o[0] = x * s; o[1] = y * s; o[2] = z * s; o[3] = Math.cos(ang / 2); return o; };
const qRot = (q, v, o = [0, 0, 0]) => { const x = v[0], y = v[1], z = v[2], qx = q[0], qy = q[1], qz = q[2], qw = q[3]; const ix = qw * x + qy * z - qz * y, iy = qw * y + qz * x - qx * z, iz = qw * z + qx * y - qy * x, iw = -qx * x - qy * y - qz * z;
  o[0] = ix * qw + iw * -qx + iy * -qz - iz * -qy; o[1] = iy * qw + iw * -qy + iz * -qx - ix * -qz; o[2] = iz * qw + iw * -qz + ix * -qy - iy * -qx; return o; };
const qNorm = (q) => { const l = Math.hypot(q[0], q[1], q[2], q[3]) || 1; q[0] /= l; q[1] /= l; q[2] /= l; q[3] /= l; return q; };
function compose(o, t, r, s) { const [x, y, z, w] = r, x2 = x + x, y2 = y + y, z2 = z + z, xx = x * x2, xy = x * y2, xz = x * z2, yy = y * y2, yz = y * z2, zz = z * z2, wx = w * x2, wy = w * y2, wz = w * z2;
  o[0] = (1 - (yy + zz)) * s[0]; o[1] = (xy + wz) * s[0]; o[2] = (xz - wy) * s[0]; o[3] = 0; o[4] = (xy - wz) * s[1]; o[5] = (1 - (xx + zz)) * s[1]; o[6] = (yz + wx) * s[1]; o[7] = 0;
  o[8] = (xz + wy) * s[2]; o[9] = (yz - wx) * s[2]; o[10] = (1 - (xx + yy)) * s[2]; o[11] = 0; o[12] = t[0]; o[13] = t[1]; o[14] = t[2]; o[15] = 1; return o; }
function mul(o, a, b) { const r = new Float32Array(16); for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) r[j * 4 + i] = a[i] * b[j * 4] + a[4 + i] * b[j * 4 + 1] + a[8 + i] * b[j * 4 + 2] + a[12 + i] * b[j * 4 + 3]; o.set(r); return o; }
// 行列から回転（四元数）を取り出す（拡大縮小は列の長さで割る）
function matQuat(m, o = new Float32Array(4)) { const sx = Math.hypot(m[0], m[1], m[2]) || 1, sy = Math.hypot(m[4], m[5], m[6]) || 1, sz = Math.hypot(m[8], m[9], m[10]) || 1;
  const a = m[0] / sx, b = m[4] / sy, c = m[8] / sz, d = m[1] / sx, e = m[5] / sy, f = m[9] / sz, g = m[2] / sx, h = m[6] / sy, i = m[10] / sz, tr = a + e + i;
  if (tr > 0) { const s = 0.5 / Math.sqrt(tr + 1); o[3] = 0.25 / s; o[0] = (h - f) * s; o[1] = (c - g) * s; o[2] = (d - b) * s; }
  else if (a > e && a > i) { const s = 2 * Math.sqrt(1 + a - e - i); o[3] = (h - f) / s; o[0] = 0.25 * s; o[1] = (b + d) / s; o[2] = (c + g) / s; }
  else if (e > i) { const s = 2 * Math.sqrt(1 + e - a - i); o[3] = (c - g) / s; o[0] = (b + d) / s; o[1] = 0.25 * s; o[2] = (f + h) / s; }
  else { const s = 2 * Math.sqrt(1 + i - a - e); o[3] = (d - b) / s; o[0] = (c + g) / s; o[1] = (f + h) / s; o[2] = 0.25 * s; } return qNorm(o); }

const CT = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array }, NC = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
const NORM = { 5120: 127, 5121: 255, 5122: 32767, 5123: 65535 };

export async function fetchGLB(url) {
  const r = await fetch(url); if (!r.ok) throw new Error('not found: ' + url); const buf = await r.arrayBuffer(); const dv = new DataView(buf);
  if (dv.getUint32(0, true) !== 0x46546C67) throw new Error('glb ではありません: ' + url);
  let off = 12, json = null, bin = null; while (off < buf.byteLength) { const len = dv.getUint32(off, true), type = dv.getUint32(off + 4, true); if (type === 0x4E4F534A) json = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, off + 8, len))); else if (type === 0x004E4942) bin = new Uint8Array(buf, off + 8, len); off += 8 + len; }
  if (!json) throw new Error('glb の中身が読めません'); if ((json.extensionsRequired || []).length) throw new Error('対応していない拡張: ' + json.extensionsRequired.join(','));
  return { json, bin };
}

// アクセサ（数値の並び）を Float32Array（または添字配列）で取り出す
function accessor(gl, i, asFloat = true) {
  const { json, bin } = gl, a = json.accessors[i], bv = json.bufferViews[a.bufferView], T = CT[a.componentType], nc = NC[a.type], n = a.count * nc;
  const stride = bv.byteStride || 0, es = T.BYTES_PER_ELEMENT, base = (bv.byteOffset || 0) + (a.byteOffset || 0);
  let src; if (!stride || stride === nc * es) src = new T(bin.buffer.slice(bin.byteOffset + base, bin.byteOffset + base + n * es)); else { src = new T(n); const dv = new DataView(bin.buffer, bin.byteOffset); const get = { 1: (o) => T === Int8Array ? dv.getInt8(o) : dv.getUint8(o), 2: (o) => T === Int16Array ? dv.getInt16(o, true) : dv.getUint16(o, true), 4: (o) => T === Float32Array ? dv.getFloat32(o, true) : dv.getUint32(o, true) }[es]; for (let k = 0; k < a.count; k++) for (let c = 0; c < nc; c++) src[k * nc + c] = get(base + k * stride + c * es); }
  if (!asFloat) return src; if (T === Float32Array) return src; const out = new Float32Array(n), nm = a.normalized ? NORM[a.componentType] : 1; for (let k = 0; k < n; k++) out[k] = src[k] / nm; return out;
}

export class GlbModel {
  constructor(R, data, cfg) {
    this.R = R; this.cfg = cfg; const json = data.json; this.json = json; this.data = data; this.ok = false;
    const nodes = (json.nodes || []).map((n, i) => ({ i, name: n.name || ('node' + i), kids: n.children || [], t: Float32Array.from(n.translation || [0, 0, 0]), r: Float32Array.from(n.rotation || [0, 0, 0, 1]), s: Float32Array.from(n.scale || [1, 1, 1]), m: n.matrix ? Float32Array.from(n.matrix) : null, mesh: n.mesh, skin: n.skin, p: -1 }));
    for (const n of nodes) { if (n.m) { n.t.set([n.m[12], n.m[13], n.m[14]]); matQuat(n.m, n.r); n.s.set([Math.hypot(n.m[0], n.m[1], n.m[2]), Math.hypot(n.m[4], n.m[5], n.m[6]), Math.hypot(n.m[8], n.m[9], n.m[10])]); } for (const k of n.kids) nodes[k].p = n.i; }
    this.nodes = nodes; this.byName = new Map(nodes.map(n => [n.name, n.i]));
    const order = []; const visit = (i) => { order.push(i); for (const k of nodes[i].kids) visit(k); }; for (const n of nodes) if (n.p < 0) visit(n.i); this.order = order;
    // 骨（スキンは最初の1つを使う）
    const sk = json.skins && json.skins[0]; this.joints = sk ? sk.joints : []; this.ibm = sk && sk.inverseBindMatrices != null ? accessor(data, sk.inverseBindMatrices) : new Float32Array(this.joints.length * 16).map((_, k) => k % 5 === 0 ? 1 : 0);
    // 画像・素材
    const imgs = []; this.tex = []; const gl = R.gl;
    this.loadImages = Promise.all((json.images || []).map(async (im, k) => { try { let blob; if (im.bufferView != null) { const bv = json.bufferViews[im.bufferView]; blob = new Blob([data.bin.slice(bv.byteOffset || 0, (bv.byteOffset || 0) + bv.byteLength)], { type: im.mimeType || 'image/png' }); } else if (im.uri) { const r2 = await fetch(new URL(im.uri, cfg.base).href); blob = await r2.blob(); } else return;
      const bmp = await createImageBitmap(blob, { imageOrientation: 'none', premultiplyAlpha: 'none', colorSpaceConversion: 'none' }); imgs[k] = bmp; } catch (e) { console.warn('glb image', e); } }))
      .then(() => { this.tex = (json.textures || []).map(t => { const bmp = imgs[t.source]; if (!bmp) return null; const tx = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tx); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, bmp); gl.generateMipmap(gl.TEXTURE_2D);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT); return tx; }); });
    this.mats = (json.materials || []).map(m => { const pb = m.pbrMetallicRoughness || {}; return { base: pb.baseColorFactor || [1, 1, 1, 1], bt: pb.baseColorTexture ? pb.baseColorTexture.index : -1, metal: pb.metallicFactor ?? 1, rough: pb.roughnessFactor ?? 1, mrt: pb.metallicRoughnessTexture ? pb.metallicRoughnessTexture.index : -1, nt: m.normalTexture ? m.normalTexture.index : -1, cut: m.alphaMode === 'MASK' ? (m.alphaCutoff ?? 0.5) : -1, ds: !!m.doubleSided }; });
    // メッシュ（三角形のプリミティブごとに GPU へ）
    this.prims = []; let mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9];
    for (const n of nodes) { if (n.mesh == null) continue; const me = json.meshes[n.mesh];
      for (const pr of me.primitives) { if ((pr.mode ?? 4) !== 4 || pr.attributes.POSITION == null) continue; const A = pr.attributes;
        const pos = accessor(data, A.POSITION), nrm = A.NORMAL != null ? accessor(data, A.NORMAL) : null, uv = A.TEXCOORD_0 != null ? accessor(data, A.TEXCOORD_0) : null, jn = A.JOINTS_0 != null ? accessor(data, A.JOINTS_0, false) : null, wt = A.WEIGHTS_0 != null ? accessor(data, A.WEIGHTS_0) : null;
        const idx = pr.indices != null ? accessor(data, pr.indices, false) : Uint32Array.from({ length: pos.length / 3 }, (_, k) => k);
        const P = { node: n.i, skinned: !!(jn && wt && n.skin != null), mat: this.mats[pr.material ?? -1] || { base: [0.6, 0.6, 0.6, 1], bt: -1, metal: 0, rough: 0.8, mrt: -1, nt: -1, cut: -1 }, n: idx.length };
        P.vao = R.glbMesh(pos, nrm || this.flatNormals(pos, idx), uv, jn ? Float32Array.from(jn) : null, wt, idx); P.bufs = P.vao.bufs; this.prims.push(P);
        for (let k = 0; k < pos.length; k += 3) for (let c = 0; c < 3; c++) { mn[c] = Math.min(mn[c], pos[k + c]); mx[c] = Math.max(mx[c], pos[k + c]); } } }
    // クリップ
    this.clips = new Map(); for (const an of json.animations || []) { const ch = []; let dur = 0;
      for (const c of an.channels) { const sm = an.samplers[c.sampler], tin = accessor(data, sm.input), tout = accessor(data, sm.output), path = c.target.path; if (c.target.node == null || path === 'weights') continue;
        dur = Math.max(dur, tin[tin.length - 1] || 0); ch.push({ node: c.target.node, path, tin, tout, nc: path === 'rotation' ? 4 : 3, interp: sm.interpolation || 'LINEAR' }); }
      this.clips.set(an.name || ('clip' + this.clips.size), { ch, dur: Math.max(dur, 1e-3) }); }
    this.bmin = mn; this.bmax = mx; this.jointMats = new Float32Array(Math.max(1, this.joints.length) * 16); this.ok = this.prims.length > 0;
  }
  flatNormals(pos, idx) { const n = new Float32Array(pos.length); for (let k = 0; k < idx.length; k += 3) { const a = idx[k] * 3, b = idx[k + 1] * 3, c = idx[k + 2] * 3; const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2], vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2]; const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; for (const q of [a, b, c]) { n[q] += nx; n[q + 1] += ny; n[q + 2] += nz; } } for (let k = 0; k < n.length; k += 3) { const l = Math.hypot(n[k], n[k + 1], n[k + 2]) || 1; n[k] /= l; n[k + 1] /= l; n[k + 2] /= l; } return n; }
  node(name) { if (name == null) return -1; if (Array.isArray(name)) { for (const nm of name) { const i = this.node(nm); if (i >= 0) return i; } return -1; } const i = this.byName.get(name); if (i != null) return i; const lo = String(name).toLowerCase(); for (const [k, v] of this.byName) if (k.toLowerCase() === lo) return v; return -1; }
  clipName(want) { const c = (this.cfg.clips || {})[want]; if (c && this.clips.has(c)) return c; const lo = want.toLowerCase(); for (const k of this.clips.keys()) if (k.toLowerCase().includes(lo)) return k; return null; }
}

// ===== アニメーションミキサー（1体ごと） =====
export class Mixer {
  constructor(model) { this.m = model; this.acts = []; const N = model.nodes.length; this.T = new Float32Array(N * 3); this.Rq = new Float32Array(N * 4); this.S = new Float32Array(N * 3); this.WT = new Float32Array(N); this.WR = new Float32Array(N); this.WS = new Float32Array(N); this.glob = new Float32Array(N * 16); this.gq = new Float32Array(N * 4); this.loc = new Float32Array(16); }
  // クリップに切り替える（fade 秒かけて前のクリップと混ぜる）。同じクリップなら速さだけ変える
  play(name, fade = 0.25, o = {}) {
    if (!name) return; const cur = this.acts.find(a => a.name === name && a.wt > 0);
    if (cur) { if (o.speed != null) cur.speed = o.speed; if (o.restart) cur.t = 0; return; }
    for (const a of this.acts) { a.wt = 0; a.fade = fade; } const clip = this.m.clips.get(name); if (!clip) return;
    const old = this.acts.find(a => a.name === name); if (old) { old.wt = 1; old.fade = fade; if (o.restart !== false) old.t = 0; old.speed = o.speed ?? old.speed; old.loop = o.loop !== false; return; }
    this.acts.push({ name, clip, t: 0, w: this.acts.length ? 0 : 1, wt: 1, fade, speed: o.speed ?? 1, loop: o.loop !== false });
  }
  setSpeed(s) { for (const a of this.acts) if (a.wt > 0) a.speed = s; }
  current() { const a = this.acts.find(x => x.wt > 0); return a ? a.name : null; }
  done() { const a = this.acts.find(x => x.wt > 0); return !a || (!a.loop && a.t >= a.clip.dur - 1e-3); }
  update(dt) {
    const M = this.m, nodes = M.nodes, N = nodes.length, T = this.T, Rq = this.Rq, S = this.S; T.fill(0); Rq.fill(0); S.fill(0); this.WT.fill(0); this.WR.fill(0); this.WS.fill(0);
    for (const a of this.acts) { a.t += dt * a.speed; if (a.loop) a.t = ((a.t % a.clip.dur) + a.clip.dur) % a.clip.dur; else a.t = Math.min(Math.max(a.t, 0), a.clip.dur); const k = a.fade > 0 ? dt / a.fade : 1; a.w += Math.sign(a.wt - a.w) * Math.min(Math.abs(a.wt - a.w), k); }
    this.acts = this.acts.filter(a => a.w > 0.001 || a.wt > 0);
    let tw = 0; for (const a of this.acts) tw += a.w; const norm = tw > 1 ? 1 / tw : 1;
    for (const a of this.acts) { if (a.w <= 0) continue; for (const c of a.clip.ch) this.sample(c, a.t, a.w * norm); }
    for (let i = 0; i < N; i++) { const n = nodes[i], o3 = i * 3, o4 = i * 4; // クリップが動かさない分は静止姿勢で埋める
      const rt = Math.max(0, 1 - this.WT[i]), rs = Math.max(0, 1 - this.WS[i]), rr = Math.max(0, 1 - this.WR[i]), dt3 = Math.max(1, this.WT[i]), ds3 = Math.max(1, this.WS[i]);
      for (let c = 0; c < 3; c++) { T[o3 + c] = (T[o3 + c] + n.t[c] * rt) / dt3; S[o3 + c] = (S[o3 + c] + n.s[c] * rs) / ds3; }
      if (rr > 0) { const d = n.r[0] * Rq[o4] + n.r[1] * Rq[o4 + 1] + n.r[2] * Rq[o4 + 2] + n.r[3] * Rq[o4 + 3], sg = d < 0 ? -1 : 1; for (let c = 0; c < 4; c++) Rq[o4 + c] += n.r[c] * rr * sg; }
      const l = Math.hypot(Rq[o4], Rq[o4 + 1], Rq[o4 + 2], Rq[o4 + 3]) || 1; for (let c = 0; c < 4; c++) Rq[o4 + c] /= l; }
    this.globals();
  }
  sample(c, t, w) {
    const ti = c.tin, n = ti.length, nc = c.nc; let i = 0; if (t <= ti[0]) i = 0; else if (t >= ti[n - 1]) i = n - 1; else { let lo = 0, hi = n - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (ti[m] <= t) lo = m; else hi = m; } i = lo; }
    const j = Math.min(n - 1, i + 1), f = j > i && c.interp !== 'STEP' ? Math.min(1, Math.max(0, (t - ti[i]) / Math.max(1e-6, ti[j] - ti[i]))) : 0, cs = c.interp === 'CUBICSPLINE' ? 3 : 1, off = cs === 3 ? nc : 0;
    const A = c.tout, ia = i * nc * cs + off, ib = j * nc * cs + off;
    if (c.path === 'rotation') { const o4 = c.node * 4, R = this.Rq; const d = A[ia] * A[ib] + A[ia + 1] * A[ib + 1] + A[ia + 2] * A[ib + 2] + A[ia + 3] * A[ib + 3], sb = d < 0 ? -1 : 1;
      let x = A[ia] + (A[ib] * sb - A[ia]) * f, y = A[ia + 1] + (A[ib + 1] * sb - A[ia + 1]) * f, z = A[ia + 2] + (A[ib + 2] * sb - A[ia + 2]) * f, q = A[ia + 3] + (A[ib + 3] * sb - A[ia + 3]) * f; const l = Math.hypot(x, y, z, q) || 1;
      const acc = R[o4] * x + R[o4 + 1] * y + R[o4 + 2] * z + R[o4 + 3] * q, s2 = (acc < 0 ? -w : w) / l; R[o4] += x * s2; R[o4 + 1] += y * s2; R[o4 + 2] += z * s2; R[o4 + 3] += q * s2; this.WR[c.node] += w; }
    else { const o3 = c.node * 3, tr = c.path === 'translation', D = tr ? this.T : this.S; for (let k = 0; k < 3; k++) D[o3 + k] += (A[ia + k] + (A[ib + k] - A[ia + k]) * f) * w; (tr ? this.WT : this.WS)[c.node] += w; }
  }
  // 位置・回転・大きさ → 親から順にかけて、各骨の全体の行列と回転を作る
  globals() { const M = this.m, nodes = M.nodes, G = this.glob, L = this.loc, gq = this.gq;
    for (const i of M.order) { const n = nodes[i]; compose(L, this.T.subarray(i * 3, i * 3 + 3), this.Rq.subarray(i * 4, i * 4 + 4), this.S.subarray(i * 3, i * 3 + 3));
      if (n.p < 0) { G.set(L, i * 16); gq.set(this.Rq.subarray(i * 4, i * 4 + 4), i * 4); } else { const pg = G.subarray(n.p * 16, n.p * 16 + 16); mul(G.subarray(i * 16, i * 16 + 16), pg, L); gq.set(qNorm(qMul(gq.subarray(n.p * 4, n.p * 4 + 4), this.Rq.subarray(i * 4, i * 4 + 4))), i * 4); } } }
  jointMatrices() { const M = this.m, J = this.J || (this.J = new Float32Array(Math.max(1, M.joints.length) * 16)), G = this.glob, ib = M.ibm; for (let k = 0; k < M.joints.length; k++) mul(J.subarray(k * 16, k * 16 + 16), G.subarray(M.joints[k] * 16, M.joints[k] * 16 + 16), ib.subarray(k * 16, k * 16 + 16)); return J; }
  // 骨の回転に「全体の向きでの回転 D」を足す（親の回転で割り戻してその骨の回転へ）
  addGlobalRot(i, D) { const n = this.m.nodes[i], gq = this.gq.subarray(i * 4, i * 4 + 4); const ng = qNorm(qMul(D, gq)); const pq = n.p < 0 ? [0, 0, 0, 1] : this.gq.subarray(n.p * 4, n.p * 4 + 4); const loc = qNorm(qMul(qConj(pq), ng)); this.Rq.set(loc, i * 4); }
  pos(i, out = [0, 0, 0]) { const G = this.glob, o = i * 16; out[0] = G[o + 12]; out[1] = G[o + 13]; out[2] = G[o + 14]; return out; }
}

// ===== 2関節IK（太もも→すね→足首）：足首を目標の位置へ。曲がる向きは今の膝の向きのまま =====
export function twoBoneIK(mx, a, b, c, target) {
  const A = mx.pos(a), B = mx.pos(b), C = mx.pos(c); const sub = (p, q) => [p[0] - q[0], p[1] - q[1], p[2] - q[2]], len = (v) => Math.hypot(v[0], v[1], v[2]), dot = (u, v) => u[0] * v[0] + u[1] * v[1] + u[2] * v[2], nrm = (v) => { const l = len(v) || 1; return [v[0] / l, v[1] / l, v[2] / l]; }, cr = (u, v) => [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  const lab = len(sub(B, A)), lcb = len(sub(C, B)), lat = Math.min(Math.max(len(sub(target, A)), 0.01), (lab + lcb) * 0.999);
  const ac = nrm(sub(C, A)), ab = nrm(sub(B, A)), ba = nrm(sub(A, B)), bc = nrm(sub(C, B)), at = nrm(sub(target, A));
  const ac_ab0 = Math.acos(Math.max(-1, Math.min(1, dot(ac, ab)))), ba_bc0 = Math.acos(Math.max(-1, Math.min(1, dot(ba, bc))));
  const ac_ab1 = Math.acos(Math.max(-1, Math.min(1, (lcb * lcb - lab * lab - lat * lat) / (-2 * lab * lat)))), ba_bc1 = Math.acos(Math.max(-1, Math.min(1, (lat * lat - lab * lab - lcb * lcb) / (-2 * lab * lcb))));
  let ax0 = cr(ac, ab); if (len(ax0) < 1e-5) ax0 = [1, 0, 0]; ax0 = nrm(ax0); const ax1 = cr(ac, at), l1 = len(ax1);
  mx.addGlobalRot(a, qAxis(ax0[0], ax0[1], ax0[2], ac_ab1 - ac_ab0)); mx.globals();
  mx.addGlobalRot(b, qAxis(ax0[0], ax0[1], ax0[2], ba_bc1 - ba_bc0)); mx.globals();
  if (l1 > 1e-6) { mx.addGlobalRot(a, qAxis(ax1[0], ax1[1], ax1[2], Math.acos(Math.max(-1, Math.min(1, dot(ac, at)))))); mx.globals(); }
}
export { qAxis, qRot };

// ===== 設定ファイルを読んで、全部の .glb を読み込む（無ければ何もしない） =====
export async function loadModels(R) {
  const out = new Map(); let cfgAll;
  try { const r = await fetch('assets/models/models.json', { cache: 'no-cache' }); if (!r.ok) return out; cfgAll = await r.json(); } catch { return out; }
  for (const [sp, cfg] of Object.entries(cfgAll || {})) { if (sp.startsWith('_') || !cfg || !cfg.file || cfg.off) continue;
    try { const base = new URL('assets/models/', location.href).href; const data = await fetchGLB(base + cfg.file); const m = new GlbModel(R, data, { ...cfg, base }); await m.loadImages; if (m.ok) { out.set(sp, m); console.log(`glb: ${sp} ← ${cfg.file}（クリップ: ${[...m.clips.keys()].join(', ') || 'なし'}）`); } }
    catch (e) { console.warn('glb の読み込みに失敗:', sp, e && e.message); } }
  return out;
}
