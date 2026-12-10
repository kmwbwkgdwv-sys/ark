// インベントリ操作（スタック配列）
import { ITEMS, item } from './data/items.js';

// スタック: { id, q, d(耐久 0-1), s(腐敗タイマー秒), x(追加データ), u(固有ID) }
let uidc = 0; const nuid = () => (Date.now() % 1e8).toString(36) + (uidc++).toString(36) + Math.floor(Math.random() * 1296).toString(36);
export function norm(inv) { if (!inv) return []; const a = (Array.isArray(inv) ? inv : Object.values(inv)).filter(Boolean); for (const st of a) if (!st.u) st.u = nuid(); return a; } // v12.2：同期で届いた中身にも目印（u）を付ける（収納箱のマスをつかめるように）
export function newStack(id, q = 1, o = {}) {
  const it = item(id), s = { id, q, u: nuid() };
  if (it.dur && (it.cat === 'tool' || it.cat === 'ranged' || it.cat === 'armor' || it.cat === 'water' || it.cat === 'throw')) { s.d = 1; if (it.cat === 'water') s.d = 0; }
  if (it.cat === 'saddle') s.d = 1;
  if (it.sp) s.s = it.sp;
  if (it.mag) s.am = 0;
  return Object.assign(s, o);
}
export function count(inv, id) { let n = 0; for (const s of inv) if (s.id === id) n += s.q; return n; }
export function addItem(inv, id, q, o = {}) {
  const it = item(id); let left = q;
  if (it.st > 1 && !o.x) for (const s of inv) { if (left <= 0) break; if (s.id === id && s.q < it.st && !s.x) { const add = Math.min(it.st - s.q, left); s.q += add; left -= add; } }
  while (left > 0) { const n = Math.min(it.st, left); inv.push(newStack(id, n, o)); left -= n; }
  return q;
}
export function addStack(inv, st) { // 既存スタック（耐久など保持）を追加
  const it = item(st.id);
  if (it.st > 1 && st.d == null && !st.x) { addItem(inv, st.id, st.q); return; }
  inv.push({ ...st, u: st.u || nuid() });
}
export function removeItem(inv, id, q) {
  let left = q;
  for (let i = inv.length - 1; i >= 0 && left > 0; i--) { const s = inv[i]; if (s.id !== id) continue; const take = Math.min(s.q, left); s.q -= take; left -= take; if (s.q <= 0) inv.splice(i, 1); }
  return q - left;
}
export function removeStack(inv, u, q = null) {
  const i = inv.findIndex(s => s.u === u); if (i < 0) return null; const s = inv[i];
  if (q == null || q >= s.q) { inv.splice(i, 1); return s; }
  s.q -= q; return { ...s, q, u: nuid() };
}
export function hasAll(inv, req, mult = 1) { for (const [id, q] of Object.entries(req)) if (count(inv, id) < q * mult) return false; return true; }
export function weight(inv) { let w = 0; for (const s of inv) w += item(s.id).w * s.q; return w; }
export function sortInv(inv) {
  const order = { tool: 0, ranged: 1, throw: 1, water: 2, armor: 3, saddle: 4, struct: 5, ammo: 6, food: 7, egg: 8, res: 9, special: 10 };
  inv.sort((a, b) => (order[item(a.id).cat] ?? 11) - (order[item(b.id).cat] ?? 11) || a.id.localeCompare(b.id) || b.q - a.q);
}
// 腐敗の進行 rate=1 通常, 0.25 保存箱
export function spoilTick(inv, dt, rate = 1, salted = false) {
  let changed = false;
  for (let i = inv.length - 1; i >= 0; i--) {
    const s = inv[i]; const it = ITEMS[s.id]; if (!it || !it.sp) continue;
    if (s.s == null) s.s = it.sp; s.s -= dt * (it.noFridge ? (salted ? 0.08 : 1) : rate); // ワイバーンミルクは保存箱でも遅くならない（塩があれば長持ち）
    while (s.s <= 0 && s.q > 0) { s.q--; s.s += it.sp; changed = true; if (it.to) addItem(inv, it.to, 1); }
    if (s.q <= 0) { inv.splice(i, 1); changed = true; }
  }
  return changed;
}
export function serialize(inv) { return inv.map(s => { const o = { id: s.id, q: s.q }; if (s.d != null) o.d = +s.d.toFixed(3); if (s.s != null) o.s = Math.round(s.s); if (s.x) o.x = s.x; if (s.am) o.am = s.am; return o; }); }
export function deserialize(a) { return norm(a).map(s => ({ ...s, u: nuid() })); }
