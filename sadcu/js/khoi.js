// Gộp / trừ / giao / tách hình kín (kiểu Solid Tools của SketchUp, làm trên mặt phẳng).
// Cung tròn được rải điểm để tính, xong thì nhận lại thành cung (bulge) nếu các điểm còn nằm trên cung gốc.
import './polygon-clipping.min.js';
import * as G from './hinh.js';
const PC = () => globalThis.polygonClipping;
const STEP = Math.PI / 36; // 5°

export const isClosed = (e) => e && (e.t === 'rect' || e.t === 'circle' || (e.t === 'pl' && e.cl && e.v.length >= 3));

// trả về { ring: [[x,y]...], arcs: [{c,r}] }
function toRing(e) {
  const ring = [], arcs = [];
  if (e.t === 'circle') {
    const n = 72; for (let i = 0; i < n; i++) { const t = i / n * 2 * Math.PI; ring.push([e.c[0] + e.r * Math.cos(t), e.c[1] + e.r * Math.sin(t)]); }
    arcs.push({ c: e.c, r: e.r }); return { ring, arcs };
  }
  const s = G.shapeOf(e), pts = s.pts, n = pts.length;
  for (let i = 0; i < n; i++) {
    const p = pts[i], q = pts[(i + 1) % n], b = p[2] || 0;
    ring.push([p[0], p[1]]);
    if (Math.abs(b) > 1e-9) {
      const A = G.bulgeArc(p, q, b), th = 4 * Math.atan(b), k = Math.max(2, Math.ceil(Math.abs(th) / STEP));
      arcs.push({ c: A.c, r: A.r });
      const a0 = Math.atan2(p[1] - A.c[1], p[0] - A.c[0]);
      for (let j = 1; j < k; j++) { const t = a0 + th * j / k; ring.push([A.c[0] + A.r * Math.cos(t), A.c[1] + A.r * Math.sin(t)]); }
    }
  }
  return { ring, arcs };
}
const poly = (r) => [[...r.ring.map((p) => [p[0], p[1]]), [r.ring[0][0], r.ring[0][1]]]];

// nhận lại cung: các cạnh liền nhau mà cả 2 đầu nằm trên cùng một cung gốc, dây ngắn → gộp thành 1 cung
function rebuild(ring, arcs) {
  const pts = ring.slice(0, -1); const n = pts.length; if (n < 3) return null;
  const tolR = 0.05;
  const onArc = (p) => arcs.findIndex((a) => Math.abs(Math.hypot(p[0] - a.c[0], p[1] - a.c[1]) - a.r) < tolR);
  const edgeArc = (i) => { const p = pts[i], q = pts[(i + 1) % n]; for (let k = 0; k < arcs.length; k++) { const a = arcs[k]; if (Math.abs(Math.hypot(p[0] - a.c[0], p[1] - a.c[1]) - a.r) < tolR && Math.abs(Math.hypot(q[0] - a.c[0], q[1] - a.c[1]) - a.r) < tolR && Math.hypot(q[0] - p[0], q[1] - p[1]) <= 2 * a.r * Math.sin(STEP / 2) * 1.02 + 1e-6) return k; } return -1; };
  const ea = pts.map((_, i) => edgeArc(i));
  // cả vòng trên 1 cung → hình tròn
  if (ea.every((k) => k >= 0 && k === ea[0])) { const a = arcs[ea[0]]; return { t: 'circle', c: [a.c[0], a.c[1]], r: a.r }; }
  // bắt đầu từ một cạnh thẳng hoặc chỗ đổi cung
  let s0 = ea.findIndex((k, i) => k !== ea[(i - 1 + n) % n]); if (s0 < 0) s0 = 0;
  const v = []; let i = 0;
  while (i < n) {
    const idx = (s0 + i) % n, k = ea[idx], p = pts[idx];
    if (k < 0) { v.push([p[0], p[1], 0]); i++; continue; }
    let j = i, sw = 0; const c = arcs[k].c;
    while (j < n && ea[(s0 + j) % n] === k) { const a = pts[(s0 + j) % n], b = pts[(s0 + j + 1) % n]; let d = Math.atan2(b[1] - c[1], b[0] - c[0]) - Math.atan2(a[1] - c[1], a[0] - c[0]); while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; sw += d; j++; }
    // cung dài quá 180° thì chia đôi cho bulge gọn
    const m = j - i, parts = Math.abs(sw) > Math.PI * 0.99 ? 2 : 1;
    if (parts === 1) v.push([p[0], p[1], Math.tan(sw / 4)]);
    else { const h = Math.floor(m / 2); let sw1 = 0; for (let t = i; t < i + h; t++) { const a = pts[(s0 + t) % n], b = pts[(s0 + t + 1) % n]; let d = Math.atan2(b[1] - c[1], b[0] - c[0]) - Math.atan2(a[1] - c[1], a[0] - c[0]); while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; sw1 += d; } const pm = pts[(s0 + i + h) % n]; v.push([p[0], p[1], Math.tan(sw1 / 4)]); v.push([pm[0], pm[1], Math.tan((sw - sw1) / 4)]); }
    i = j;
  }
  // bỏ đỉnh thừa nằm giữa 2 cạnh thẳng thẳng hàng
  const out = [];
  for (let t = 0; t < v.length; t++) {
    const a = v[(t - 1 + v.length) % v.length], b = v[t], c = v[(t + 1) % v.length];
    if (!a[2] && !b[2]) { const cr = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]); const L = Math.hypot(c[0] - a[0], c[1] - a[1]); if (Math.abs(cr) / (L || 1) < 0.01) continue; }
    out.push(b);
  }
  const r2 = (x) => Math.round(x * 100) / 100;
  return { t: 'pl', cl: true, v: out.map((p) => p[2] ? [r2(p[0]), r2(p[1]), p[2]] : [r2(p[0]), r2(p[1])]) };
}

function toEnts(mp, arcs, from) {
  const out = [];
  const keep0 = () => { const keep = { ...from }; for (const k of ['t', 'o', 'w', 'h', 'a', 'k', 'r', 'c', 'v', 'cl', 'id', 'lk']) delete keep[k]; return keep; };
  // hình có hatch (tường) mà có lỗ (phòng giữa các tường): ghép lỗ vào vòng ngoài bằng đường nối ẩn, khỏi tô hatch kín cả phòng
  if (from && (from.hatch || from.fill || from.sf)) {
    const rest = [];
    for (const pg of mp) {
      if (pg.length < 2) { rest.push(pg); continue; }
      const gs = pg.map((r) => rebuild(r, arcs));
      const B = gs.every((g) => g && g.t === 'pl') ? G.bridgeHoles(gs[0].v, gs.slice(1).map((g) => g.v)) : null;
      if (!B) { rest.push(pg); continue; }
      out.push({ ...keep0(), t: 'pl', cl: true, v: B.map((p) => p[2] ? [p[0], p[1], p[2]] : [p[0], p[1]]) });
    }
    mp = rest;
  }
  for (const pg of mp) for (const ring of pg) {
    const g = rebuild(ring, arcs); if (!g) continue;
    const keep = { ...from }; for (const k of ['t', 'o', 'w', 'h', 'a', 'k', 'r', 'c', 'v', 'cl', 'id', 'lk']) delete keep[k];
    const e = { ...keep, ...g };
    out.push(e);
  }
  return out;
}

// phần hình kín e nằm trong vòng ring (đa giác [[x,y]...]): trả về các vòng điểm (dùng cho hatch của bản trích chi tiết)
export function clipRings(e, ring) {
  if (!isClosed(e) || !PC()) return [];
  try { return PC().intersection(poly(toRing(e)), [[...ring.map((p) => [p[0], p[1]]), [ring[0][0], ring[0][1]]]]).map((pg) => pg[0].slice(0, -1)); } catch { return []; }
}

// 2 hình có đè / chạm nhau không (gộp lại thành 1 khối)
const memo = new WeakMap();
export function canBool(a, b) {
  if (!isClosed(a) || !isClosed(b) || !PC()) return false;
  let m = memo.get(a); if (!m) { m = new WeakMap(); memo.set(a, m); }
  if (m.has(b)) return m.get(b);
  let ok = false; try { ok = PC().union(poly(toRing(a)), poly(toRing(b))).length === 1; } catch { ok = false; }
  m.set(b, ok); return ok;
}

// a: vật chọn trước (dao), b: vật chọn sau. Trả về { del:[ids], add:[ents] }
export function boolOp(kind, a, b) {
  const A = toRing(a), B = toRing(b), arcs = [...A.arcs, ...B.arcs], pa = poly(A), pb = poly(B), P = PC();
  if (kind === 'union') return { del: [a.id, b.id], add: toEnts(P.union(pa, pb), arcs, b) };
  if (kind === 'subtract') return { del: [a.id, b.id], add: toEnts(P.difference(pb, pa), arcs, b) };
  if (kind === 'trim') return { del: [b.id], add: toEnts(P.difference(pb, pa), arcs, b) };
  if (kind === 'intersect') return { del: [a.id, b.id], add: toEnts(P.intersection(pa, pb), arcs, b) };
  if (kind === 'split') return { del: [a.id, b.id], add: [...toEnts(P.difference(pa, pb), arcs, a), ...toEnts(P.difference(pb, pa), arcs, b), ...toEnts(P.intersection(pa, pb), arcs, b)] };
  return null;
}

// Gộp nhiều hình kín một lượt (vẽ tường bằng hình chữ nhật): nét giao bên trong mất, cạnh thẳng hàng nối thành một nét.
// from: thuộc tính giữ cho hình mới (layer, hatch…). Có hatch thì lỗ (phòng) ghép vào vòng ngoài bằng đường nối ẩn.
const ringA = (r) => { let s = 0; for (let i = 0; i < r.length - 1; i++) s += r[i][0] * r[i + 1][1] - r[i + 1][0] * r[i][1]; return Math.abs(s) / 2; };
export function unionAll(es, from) {
  const rs = es.filter(isClosed).map(toRing); if (!rs.length || !PC()) return [];
  const arcs = rs.flatMap((r) => r.arcs);
  // làm tròn 0,01 ly cho các cạnh trùng nhau khít hẳn (khỏi ra mảnh vụn)
  const ps = rs.map((r) => [[...r.ring.map((p) => [Math.round(p[0] * 100) / 100, Math.round(p[1] * 100) / 100]), [Math.round(r.ring[0][0] * 100) / 100, Math.round(r.ring[0][1] * 100) / 100]]]);
  let mp = PC().union(...ps);
  mp = mp.filter((pg) => ringA(pg[0]) > 1).map((pg) => [pg[0], ...pg.slice(1).filter((h) => ringA(h) > 1)]);
  return toEnts(mp, arcs, from || {});
}
// diện tích phần chồng nhau của 2 hình kín (0 nếu chỉ chạm cạnh)
export function overlapArea(a, b) {
  if (!isClosed(a) || !isClosed(b) || !PC()) return 0;
  try { return PC().intersection(poly(toRing(a)), poly(toRing(b))).reduce((s, pg) => s + ringA(pg[0]) - pg.slice(1).reduce((t, h) => t + ringA(h), 0), 0); } catch { return 0; }
}
