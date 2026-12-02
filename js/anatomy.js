// 生物の解剖学的ディテール
// ・立体的な毛並み／羽毛（1本1本のカードを体表に植えて重ねる）
// ・肋骨の凹凸、関節のシワ
// ・部位ごとの質感マスク（0＝なし／0.5＝毛・羽毛／1＝ウロコ）
import { Geo } from './engine/geom.js';
import { mulberry32 } from './engine/math.js';

export const MUD = 0x4a3c2c;
const rgb = (h) => [((h >> 16) & 255) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255];
export const mixHex = (a, b, t) => { const A = rgb(a), B = rgb(b); const c = (i) => Math.round((A[i] + (B[i] - A[i]) * t) * 255); return (c(0) << 16) | (c(1) << 8) | c(2); };
export const seedOf = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };

// チューブ（z昇順の点列）の z における断面
export function tubeAt(pts, rads, z) {
  let i = 0; while (i < pts.length - 2 && pts[i + 1][2] < z) i++;
  const a = pts[i], b = pts[i + 1], t = Math.max(0, Math.min(1, (z - a[2]) / ((b[2] - a[2]) || 1)));
  const ra = Array.isArray(rads[i]) ? rads[i] : [rads[i], rads[i]], rb = Array.isArray(rads[i + 1]) ? rads[i + 1] : [rads[i + 1], rads[i + 1]];
  return { y: a[1] + (b[1] - a[1]) * t, rx: ra[0] + (rb[0] - ra[0]) * t, ry: ra[1] + (rb[1] - ra[1]) * t };
}

// 肋骨：脇腹に沿って弧を描く細い盛り上がり（下ほど後ろへ傾く）
export function ribs(g, pts, rads, z0, z1, n, col, bone, thick, slant) {
  for (let k = 0; k < n; k++) {
    const z = z0 + (z1 - z0) * k / (n - 1), sec = tubeAt(pts, rads, z), th0 = (k === 0 || k === n - 1) ? 0.6 : 1;
    for (const s of [-1, 1]) {
      const P = [], R = [];
      for (let j = 0; j < 5; j++) { const th = -1.0 + j * 0.34; P.push([s * Math.cos(th) * sec.rx * 0.985, sec.y + Math.sin(th) * sec.ry * 0.985, z - (1 - j / 4) * slant]); R.push(thick * th0 * (j === 0 ? 0.35 : j === 4 ? 0.45 : 1)); }
      g.tube(P, R, col, null, bone, 5, null, false);
    }
  }
}

// 関節のシワ：手足や首にまとわりつく細いひだ（円盤を少しずつずらして重ねる）
export function rings(g, n, r, gap, col, t, bone, off = null) {
  for (let k = 0; k < n; k++) {
    const d = (k - (n - 1) / 2) * gap, cy = Math.cos(t.rx || 0), sy = Math.sin(t.rx || 0);
    const ox = off ? off[0] : 0, oy = off ? off[1] : 0, oz = off ? off[2] : 0;
    const f = 1.07 - Math.abs(k - (n - 1) / 2) * 0.035;
    g.ellipsoid(r * f, r * 0.07, r * f, col,
      { x: (t.x || 0) + ox, y: (t.y || 0) + d * cy + oy, z: (t.z || 0) + d * sy + oz, rx: (t.rx || 0) + (k % 2 ? 0.07 : -0.05), rz: (t.rz || 0) + (k % 2 ? -0.06 : 0.05) }, bone, 10, 3);
  }
}

// ウロコ(1)の頂点を、fn(bone, x, y, z) が返す値（0.5＝毛）に置き換える
export function setMask(g, v0, fn) {
  const P = g.p, B = g.b;
  for (let v = v0; v < g.vcount; v++) {
    const b = B[v], bi = Math.floor(b * 0.5 + 0.01), k = b - bi * 2; if (k < 0.9) continue;
    const m = fn(bi, P[v * 3], P[v * 3 + 1], P[v * 3 + 2]); if (m != null) B[v] = bi * 2 + m;
  }
}

// 立体的な毛並み・羽毛：毛マスク(0.5)の面に、根元が暗く先が明るい細長いカードを流れに沿って植える
// o: { seed, n, wr:幅/長さ, cov:重なり, lift, messy, feather, flow(bi,x,y,z), len(bi,x,y,z), accent:[hex, 割合] }
export function furCoat(g, o) {
  const P = g.p, N = g.n, C = g.c, B = g.b, I = g.i, tris = [], cum = []; let tot = 0;
  const furB = (v) => { const b = B[v], bi = Math.floor(b * 0.5 + 0.01), k = b - bi * 2; return k > 0.3 && k < 0.7 ? bi : -1; };
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t], b = I[t + 1], c = I[t + 2], ba = furB(a); if (ba < 0 || furB(b) !== ba || furB(c) !== ba) continue;
    if (o.len(ba, P[a * 3], P[a * 3 + 1], P[a * 3 + 2]) <= 0) continue;
    const ux = P[b * 3] - P[a * 3], uy = P[b * 3 + 1] - P[a * 3 + 1], uz = P[b * 3 + 2] - P[a * 3 + 2], vx = P[c * 3] - P[a * 3], vy = P[c * 3 + 1] - P[a * 3 + 1], vz = P[c * 3 + 2] - P[a * 3 + 2];
    const ar = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) * 0.5; if (ar < 1e-10) continue;
    tot += ar; tris.push(t); cum.push(tot);
  }
  if (!tris.length) return 0;
  const rnd = mulberry32(o.seed), n = Math.max(30, Math.round(o.n * Math.min(1.3, Math.max(0.3, (Geo.detail - 0.4) * 0.9)))); // 軽量モード(1.0)は約半分、標準(1.6)は約1.1倍
  const baseH = Math.sqrt((o.cov || 2.4) * tot / ((o.wr || 0.25) * n)) * (o.hMul || 1);
  const acc = o.accent ? rgb(o.accent[0]) : null, accP = o.accent ? o.accent[1] : 0;
  const pp = g.pat; g.pat = 0.5; let made = 0;
  for (let k = 0; k < n; k++) {
    const u = rnd() * tot; let lo = 0, hi = cum.length - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (cum[m] < u) lo = m + 1; else hi = m; }
    const t = tris[lo], a = I[t], b = I[t + 1], c = I[t + 2]; let r1 = rnd(), r2 = rnd(); if (r1 + r2 > 1) { r1 = 1 - r1; r2 = 1 - r2; } const r0 = 1 - r1 - r2;
    const L = (arr, i) => arr[a * 3 + i] * r0 + arr[b * 3 + i] * r1 + arr[c * 3 + i] * r2;
    const px = L(P, 0), py = L(P, 1), pz = L(P, 2); let nx = L(N, 0), ny = L(N, 1), nz = L(N, 2); const nl = Math.hypot(nx, ny, nz) || 1; nx /= nl; ny /= nl; nz /= nl;
    const bi = Math.floor(B[a] * 0.5 + 0.01), lm = o.len(bi, px, py, pz, nx, ny, nz); if (lm <= 0) continue;
    // 流れの向きを接平面に投影
    let [fx, fy, fz] = o.flow(bi, px, py, pz); const d0 = fx * nx + fy * ny + fz * nz; fx -= d0 * nx; fy -= d0 * ny; fz -= d0 * nz;
    let fl = Math.hypot(fx, fy, fz); if (fl < 1e-3) { fx = -nz; fy = 0; fz = nx; fl = Math.hypot(fx, fz) || 1; } fx /= fl; fy /= fl; fz /= fl;
    // 乱れ：少しずつ向きをずらし、たまに大きく逆立つ毛
    const messy = rnd() < (o.messy ?? 0.08), ang = (rnd() - 0.5) * (messy ? 2.2 : 0.55), ca = Math.cos(ang), sa = Math.sin(ang);
    const cx = ny * fz - nz * fy, cy = nz * fx - nx * fz, cz = nx * fy - ny * fx;
    const gx = fx * ca + cx * sa, gy = fy * ca + cy * sa, gz = fz * ca + cz * sa;
    const wx = ny * gz - nz * gy, wy = nz * gx - nx * gz, wz = nx * gy - ny * gx; // 幅の方向
    const lift = (o.lift ?? 0.3) + rnd() * 0.22 + (messy ? 0.45 : 0), cl = Math.cos(lift), sl = Math.sin(lift);
    const h = baseH * lm * (0.6 + rnd() * 0.75), w = h * (o.wr || 0.25) * (0.75 + rnd() * 0.5);
    // 色：その場所の体色（腹側の色や模様の境目も引き継ぐ）＋ばらつき、時々アクセント色
    const LC = (i) => C[a * 4 + i] * r0 + C[b * 4 + i] * r1 + C[c * 4 + i] * r2; let cr = LC(0), cg = LC(1), cb = LC(2); if (acc && rnd() < accP) { const q = 0.55 + rnd() * 0.35; cr = cr * (1 - q) + acc[0] * q; cg = cg * (1 - q) + acc[1] * q; cb = cb * (1 - q) + acc[2] * q; }
    const vr = o.vary ?? 0.26, vv = 1 - vr / 2 + rnd() * vr, tipB = (o.tip ?? 1.12) * vv, rootB = o.root ?? 0.42;
    const root = [cr * rootB, cg * rootB, cb * rootB, 0], mid = [cr * vv * 0.86, cg * vv * 0.86, cb * vv * 0.86, 0], tip = [Math.min(1, cr * tipB), Math.min(1, cg * tipB), Math.min(1, cb * tipB), 0];
    const sink = h * (o.puff ? -o.puff : 0.1), bx = px - nx * sink, by = py - ny * sink, bz = pz - nz * sink; // puff：下の綿毛の上に浮かせる
    const dx = gx * cl + nx * sl, dy = gy * cl + ny * sl, dz = gz * cl + nz * sl;
    const mw = o.feather ? 0.56 : 0.36, mx = bx + dx * h * 0.5, my = by + dy * h * 0.5, mz = bz + dz * h * 0.5;
    const droop = o.feather ? 0.35 : 0.55, tx = bx + (gx * 0.95 + nx * sl * droop) * h, ty = by + (gy * 0.95 + ny * sl * droop) * h, tz = bz + (gz * 0.95 + nz * sl * droop) * h;
    const mnx = nx * 0.8 + dx * 0.2, mny = ny * 0.8 + dy * 0.2, mnz = nz * 0.8 + dz * 0.2, tnx = nx * 0.65 + gx * 0.35, tny = ny * 0.65 + gy * 0.35, tnz = nz * 0.65 + gz * 0.35;
    const s = g.vcount;
    g._push(bx - wx * w * 0.5, by - wy * w * 0.5, bz - wz * w * 0.5, nx, ny, nz, root, bi, null);
    g._push(bx + wx * w * 0.5, by + wy * w * 0.5, bz + wz * w * 0.5, nx, ny, nz, root, bi, null);
    g._push(mx + wx * w * mw, my + wy * w * mw, mz + wz * w * mw, mnx, mny, mnz, mid, bi, null);
    g._push(mx - wx * w * mw, my - wy * w * mw, mz - wz * w * mw, mnx, mny, mnz, mid, bi, null);
    if (o.feather) { // 羽毛は先が丸い：先端の手前に肩を作る
      const qx = bx + (dx * 0.55 + (tx - bx) / h * 0.45) * h * 0.85, qy = by + (dy * 0.55 + (ty - by) / h * 0.45) * h * 0.85, qz = bz + (dz * 0.55 + (tz - bz) / h * 0.45) * h * 0.85, sw = w * 0.36;
      g._push(qx + wx * sw, qy + wy * sw, qz + wz * sw, tnx, tny, tnz, tip, bi, null); g._push(qx - wx * sw, qy - wy * sw, qz - wz * sw, tnx, tny, tnz, tip, bi, null);
      g._push(tx, ty, tz, tnx, tny, tnz, tip, bi, null);
      I.push(s, s + 1, s + 2, s, s + 2, s + 3, s + 3, s + 2, s + 4, s + 3, s + 4, s + 5, s + 5, s + 4, s + 6);
      B[s + 2] = B[s + 3] = bi * 2 + 0.56; B[s + 4] = B[s + 5] = bi * 2 + 0.62; B[s + 6] = bi * 2 + 0.65;
    } else {
      g._push(tx, ty, tz, tnx, tny, tnz, tip, bi, null);
      I.push(s, s + 1, s + 2, s, s + 2, s + 3, s + 3, s + 2, s + 4);
      B[s + 2] = B[s + 3] = bi * 2 + 0.575; B[s + 4] = bi * 2 + 0.65; // 先端ほど揺れる（シェーダーで使う）
    }
    made++;
  }
  g.pat = pp; return made;
}

// ---------- 人体の彫刻チューブ ----------
// 縦の軸まわりの楕円断面に、筋肉や骨の膨らみ（ガウス形）を足して「1枚のなめらかな面」を作る。
// 部品をくっつけないので継ぎ目ができず、膨らみの縁や筋肉の間のくぼみには自然な陰影を焼き込む。
// 角度 th：0=+x、π/2=+z（前）、-π/2=後ろ
// o: { y0, y1, rx(y), rz(y), cx(y), cz(y), bumps:[{y,a,wy,th,wt}], bk, add, col, bone, na, step, capTop, capBot, cav, occ(bone,x,y,z,r) }
export function prof(rows) { // [[y, v], ...]（y 昇順）をなめらかに補間する関数
  const n = rows.length;
  return (y) => {
    if (y <= rows[0][0]) return rows[0][1]; if (y >= rows[n - 1][0]) return rows[n - 1][1];
    let i = 0; while (i < n - 2 && rows[i + 1][0] < y) i++;
    const p0 = rows[Math.max(0, i - 1)], p1 = rows[i], p2 = rows[i + 1], p3 = rows[Math.min(n - 1, i + 2)], t = (y - p1[0]) / (p2[0] - p1[0]);
    const m1 = (p2[1] - p0[1]) / ((p2[0] - p0[0]) || 1) * (p2[0] - p1[0]), m2 = (p3[1] - p1[1]) / ((p3[0] - p1[0]) || 1) * (p2[0] - p1[0]);
    const t2 = t * t, t3 = t2 * t; return (2 * t3 - 3 * t2 + 1) * p1[1] + (t3 - 2 * t2 + t) * m1 + (-2 * t3 + 3 * t2) * p2[1] + (t3 - t2) * m2;
  };
}
export function sculpt(g, o) {
  const TAU = Math.PI * 2, det = Math.min(1.5, Math.max(0.7, Geo.detail));
  const na = Math.max(12, Math.round((o.na || 20) * det)), ny = Math.max(6, Math.ceil(Math.abs(o.y1 - o.y0) / (o.step || 0.013) * Math.min(1.3, det)));
  const add = o.add || 0, bk = o.bk ?? 1, bumps = o.bumps || [], zero = () => 0;
  const cx = o.cx || zero, cz = o.cz || zero;
  const ang = (a, b) => { let d = (a - b) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; };
  // 膨らみの量 B[j][i]（メートル）と位置
  const Bm = [], X = [], Y = [], Z = [], RR = [];
  for (let j = 0; j <= ny; j++) {
    const y = o.y0 + (o.y1 - o.y0) * j / ny, rx = Math.max(0.002, o.rx(y) + add), rz = Math.max(0.002, o.rz(y) + add), x0 = cx(y), z0 = cz(y);
    RR.push((rx + rz) / 2);
    for (let i = 0; i < na; i++) {
      const th = i / na * TAU, c = Math.cos(th), s = Math.sin(th);
      let b = 0; for (const m of bumps) { const dy = (y - m.y) / m.wy; if (dy > 3 || dy < -3) continue; const dt = ang(th, m.th) / m.wt; b += m.a * Math.exp(-dy * dy - dt * dt); }
      b *= bk;
      let nx = c / rx, nz = s / rz; const nl = Math.hypot(nx, nz) || 1; nx /= nl; nz /= nl;
      // 端（すぼまる所）では膨らみを抑える
      const taper = Math.min(1, Math.min(rx, rz) / 0.025); b *= taper;
      Bm.push(b); X.push(x0 + c * rx + nx * b); Y.push(y); Z.push(z0 + s * rz + nz * b);
    }
  }
  const id = (j, i) => j * na + ((i + na) % na);
  const base = g._col(o.col), s0 = g.vcount, hy = Math.abs(o.y1 - o.y0) / ny, kc = o.cav ?? 0.013;
  for (let j = 0; j <= ny; j++) for (let i = 0; i < na; i++) {
    const k = id(j, i), ju = Math.min(ny, j + 1), jd = Math.max(0, j - 1);
    // 法線（格子の差分）
    const ax = X[id(ju, i)] - X[id(jd, i)], ay = Y[id(ju, i)] - Y[id(jd, i)], az = Z[id(ju, i)] - Z[id(jd, i)];
    const bx = X[id(j, i + 1)] - X[id(j, i - 1)], by = Y[id(j, i + 1)] - Y[id(j, i - 1)], bz = Z[id(j, i + 1)] - Z[id(j, i - 1)];
    let nx = ay * bz - az * by, ny_ = az * bx - ax * bz, nz = ax * by - ay * bx; const l = Math.hypot(nx, ny_, nz) || 1; nx /= l; ny_ /= l; nz /= l;
    const ox = X[k] - cx(Y[k]), oz = Z[k] - cz(Y[k]); if (nx * ox + nz * oz < 0) { nx = -nx; ny_ = -ny_; nz = -nz; }
    // くぼみ＝膨らみの凹（ラプラシアン正）を暗く、山を少し明るく
    const hs = RR[j] * TAU / na, b0 = Bm[k];
    const lap = (j > 0 && j < ny ? (Bm[id(ju, i)] + Bm[id(jd, i)] - 2 * b0) / (hy * hy) : 0) + (Bm[id(j, i + 1)] + Bm[id(j, i - 1)] - 2 * b0) / (hs * hs);
    const f = 1 - Math.min(0.3, Math.max(0, lap * kc)) + Math.min(0.05, Math.max(0, -lap * kc * 0.25));
    g._push(X[k], Y[k], Z[k], nx, ny_, nz, [base[0] * f, base[1] * f, base[2] * f * 0.985, base[3]], o.bone, null);
  }
  const up = o.y1 > o.y0; // 外から見て反時計回り（裏面だと法線が反転して暗くなる）
  for (let j = 0; j < ny; j++) for (let i = 0; i < na; i++) { const a = s0 + id(j, i), b = s0 + id(j, i + 1), c = s0 + id(j + 1, i), d = s0 + id(j + 1, i + 1); if (up) g.i.push(a, c, b, b, c, d); else g.i.push(a, b, c, b, d, c); }
  const cap = (j, top) => { const y = Y[id(j, 0)], dy = (top ? 1 : -1) * 0.004, ctr = g._push(cx(y), y + dy, cz(y), 0, top ? 1 : -1, 0, base, o.bone, null); for (let i = 0; i < na; i++) { const a = s0 + id(j, i), b = s0 + id(j, i + 1); if (top) g.i.push(b, a, ctr); else g.i.push(a, b, ctr); } };
  if (o.capTop) cap(o.y1 > o.y0 ? ny : 0, true); if (o.capBot) cap(o.y1 > o.y0 ? 0 : ny, false);
  if (o.occ) for (let j = 0; j <= ny; j += 2) { const y = Y[id(j, 0)]; o.occ(o.bone, cx(y), y, cz(y), Math.min(o.rx(y), o.rz(y)) * 0.92); }
}
