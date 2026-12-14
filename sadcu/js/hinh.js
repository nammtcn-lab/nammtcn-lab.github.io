// SADCU · hình học: điểm, bo góc, offset, giao điểm, biến đổi đối tượng.
// Toạ độ thế giới tính bằng mm, trục Y hướng lên như CAD.
export const TAU = Math.PI * 2;
export const EPS = 1e-9;

export const add = (a, b) => [a[0] + b[0], a[1] + b[1]];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1]];
export const mul = (a, k) => [a[0] * k, a[1] * k];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1];
export const crs = (a, b) => a[0] * b[1] - a[1] * b[0];
export const len = (a) => Math.hypot(a[0], a[1]);
export const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
export const norm = (a) => { const l = Math.hypot(a[0], a[1]) || 1; return [a[0] / l, a[1] / l]; };
export const perp = (a) => [-a[1], a[0]];
export const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
export const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
export const ang = (a) => Math.atan2(a[1], a[0]);
export const dir = (t) => [Math.cos(t), Math.sin(t)];
export const rotP = (p, c, t) => { const s = Math.sin(t), k = Math.cos(t), x = p[0] - c[0], y = p[1] - c[1]; return [c[0] + x * k - y * s, c[1] + x * s + y * k]; };
export function reflP(p, a, b) { // đối xứng p qua đường thẳng ab
  const d = norm(sub(b, a)), v = sub(p, a), t = dot(v, d);
  const f = add(a, mul(d, t));
  return [2 * f[0] - p[0], 2 * f[1] - p[1]];
}
export const normAng = (t) => { t %= TAU; return t < 0 ? t + TAU : t; };

// ---------- cung từ bulge ----------
export function bulgeArc(p, q, b) {
  const th = 4 * Math.atan(b), c = dist(p, q);
  const r = c / (2 * Math.sin(Math.abs(th) / 2));
  const m = mid(p, q), d = norm(sub(q, p));
  const h = r * Math.cos(th / 2) * Math.sign(b); // từ trung điểm dây tới tâm
  const cen = add(m, mul(perp(d), h));
  const a0 = ang(sub(p, cen)), a1 = ang(sub(q, cen));
  return { c: cen, r: Math.abs(r), a0, a1, ccw: b > 0 };
}
export function arcMidPt(p, q, b) {
  const m = mid(p, q), d = norm(sub(q, p)), s = dist(p, q) / 2 * b;
  return add(m, mul(perp(d), -s));
}
// góc t có nằm trong cung (a0 → a1 theo chiều ccw?) không
export function inSweep(t, a0, a1, ccw) {
  if (!ccw) [a0, a1] = [a1, a0];
  const sw = normAng(a1 - a0), dt = normAng(t - a0);
  return dt <= sw + 1e-9 || dt >= TAU - 1e-9; // điểm ngay đầu cung (lệch số lẻ một chút về phía trước a0) vẫn tính là nằm trên cung
}

// ---------- hình chữ nhật (tham số) → đỉnh ----------
export function rectCorners(e) {
  const u = dir(e.a || 0), v = perp(u), o = e.o, k = e.k || 0;
  const p1 = add(o, mul(u, e.w));
  const p2 = add(add(p1, mul(v, e.h)), mul(u, k));
  const p3 = add(add(o, mul(v, e.h)), mul(u, k));
  return [o, p1, p2, p3];
}

// ---------- bo góc: [x,y,bulge,r] → danh sách đỉnh [x,y,bulge] ----------
export function expand(verts, closed) {
  const n = verts.length;
  if (n < 2) return verts.map((v) => [v[0], v[1], v[2] || 0]);
  const t = new Array(n).fill(0), tb = new Array(n).fill(0), D1 = [], D2 = [];
  let any = false;
  for (let i = 0; i < n; i++) {
    const r = verts[i][3] || 0;
    if (r <= 0 || (!closed && (i === 0 || i === n - 1))) continue;
    const pv = verts[(i - 1 + n) % n], nx = verts[(i + 1) % n], v = verts[i];
    if ((pv[2] || 0) !== 0 || (v[2] || 0) !== 0) continue;
    const d1 = sub(v, pv), d2 = sub(nx, v), l1 = len(d1), l2 = len(d2);
    if (l1 < EPS || l2 < EPS) continue;
    const u1 = mul(d1, 1 / l1), u2 = mul(d2, 1 / l2);
    const turn = Math.atan2(crs(u1, u2), dot(u1, u2));
    if (Math.abs(turn) < 1e-6 || Math.abs(Math.abs(turn) - Math.PI) < 1e-6) continue;
    const half = (Math.PI - Math.abs(turn)) / 2;
    t[i] = r / Math.tan(half); tb[i] = Math.tan(turn / 4); D1[i] = u1; D2[i] = u2; any = true;
  }
  if (!any) return verts.map((v) => [v[0], v[1], v[2] || 0]);
  // không cho hai góc bo chồng lên nhau trên cùng một cạnh
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n; if (!closed && j === 0) break;
    const L = dist(verts[i], verts[j]), s = t[i] + t[j];
    if (s > L && s > 0) { const k = L / s; t[i] *= k; t[j] *= k; }
  }
  const out = [];
  for (let i = 0; i < n; i++) {
    const v = verts[i];
    if (t[i] > 0) {
      const a = sub(v, mul(D1[i], t[i])), b = add(v, mul(D2[i], t[i]));
      out.push([a[0], a[1], tb[i]], [b[0], b[1], v[2] || 0]);
    } else out.push([v[0], v[1], v[2] || 0]);
  }
  // góc bo kéo tới tận đỉnh kề (hoặc 2 góc gặp nhau giữa cạnh): bỏ đoạn dài 0 còn sót
  const q = out.filter((p, k) => k === out.length - 1 ? true : dist(p, out[k + 1]) > 1e-6 || (p[2] || 0) !== 0);
  if (closed && q.length > 2 && dist(q[q.length - 1], q[0]) <= 1e-6 && !(q[q.length - 1][2] || 0)) q.pop();
  return q.length >= 2 ? q : out;
}
// bán kính bo thực tế sau khi bị giới hạn (để hiện số)

// ---------- đường bao của đối tượng: danh sách đoạn ----------
// {k:'L', a, b} | {k:'A', c, r, a0, a1, ccw, p, q}
export function segsOfVerts(pts, closed) {
  const s = [], n = pts.length;
  const m = closed ? n : n - 1;
  for (let i = 0; i < m; i++) {
    const p = pts[i], q = pts[(i + 1) % n], b = p[2] || 0;
    if (Math.abs(b) < 1e-9) s.push({ k: 'L', a: [p[0], p[1]], b: [q[0], q[1]] });
    else { const A = bulgeArc(p, q, b); s.push({ k: 'A', ...A, p: [p[0], p[1]], q: [q[0], q[1]] }); }
  }
  if (closed && n > 3) for (const i of twinIdx(pts)) if (s[i] && s[i].k === 'L') s[i].tw = 1;
  return s;
}
// ---------- vòng kín có "đường nối ẩn" (tường bao quanh phòng: lỗ phòng ghép vào vòng ngoài bằng một khe rộng 0) ----------
// cạnh i (đỉnh i → i+1) là cạnh đôi nếu vòng có cạnh j đi ngược đúng lại (cả 2 thẳng): không vẽ nét, hatch chẵn lẻ tự triệt
const TWK = (p) => Math.round(p[0] * 100) + ',' + Math.round(p[1] * 100);
export function twinIdx(pts) {
  const n = pts.length, m = new Map(), out = [];
  for (let i = 0; i < n; i++) { const p = pts[i], q = pts[(i + 1) % n]; if (Math.abs(p[2] || 0) > 1e-9) continue; m.set(TWK(p) + '>' + TWK(q), i); }
  if (m.size < 2) return out;
  for (let i = 0; i < n; i++) { const p = pts[i], q = pts[(i + 1) % n]; if (Math.abs(p[2] || 0) > 1e-9 || TWK(p) === TWK(q)) continue; if (m.has(TWK(q) + '>' + TWK(p))) out.push(i); }
  return out;
}
// tách vòng có khe thành các vòng sạch (vòng ngoài + lỗ), bỏ cạnh đôi. pts: [[x,y,b]] → [[[x,y,b]...]...]
export function splitRings(pts) {
  const n = pts.length, tw = new Set(twinIdx(pts)); if (!tw.size) return [pts.map((p) => [p[0], p[1], p[2] || 0])];
  const left = new Set(); for (let i = 0; i < n; i++) if (!tw.has(i)) left.add(i);
  const from = new Map(); for (const i of left) { const k = TWK(pts[i]); if (!from.has(k)) from.set(k, []); from.get(k).push(i); }
  const rings = [];
  while (left.size) {
    const i0 = left.values().next().value; const ring = []; let i = i0;
    for (let g = 0; g <= n && i != null && left.has(i); g++) {
      left.delete(i); ring.push([pts[i][0], pts[i][1], pts[i][2] || 0]);
      const k = TWK(pts[(i + 1) % n]), c = (from.get(k) || []).filter((j) => left.has(j)); i = c.length ? c[0] : null;
    }
    if (ring.length >= 2) rings.push(ring);
  }
  return rings;
}
const ringA = (r) => { let A = 0; for (let i = 0; i < r.length; i++) { const a = r[i], b = r[(i + 1) % r.length]; A += a[0] * b[1] - b[0] * a[1]; } return A / 2; };
// đảo chiều vòng có bulge
const revRing = (r) => { const n = r.length; return r.map((_, j) => { const o = r[n - 1 - j], prev = r[(2 * n - 2 - j) % n]; return [o[0], o[1], -(prev[2] || 0)]; }); };
const inRing = (p, r) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const a = r[i], b = r[j]; if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; };
const segX = (a, b, c, d) => { // 2 đoạn cắt nhau thật (không tính chạm đầu mút)
  const d1 = crs(sub(b, a), sub(c, a)), d2 = crs(sub(b, a), sub(d, a)), d3 = crs(sub(d, c), sub(a, c)), d4 = crs(sub(d, c), sub(b, c)), e = 1e-7;
  return ((d1 > e && d2 < -e) || (d1 < -e && d2 > e)) && ((d3 > e && d4 < -e) || (d3 < -e && d4 > e));
};
// ghép các lỗ vào vòng ngoài bằng khe rộng 0 (đường nối ẩn) để thành 1 polyline kín, hatch đúng, không vết nét
export function bridgeHoles(outer, holes) {
  let M = outer.map((p) => [p[0], p[1], p[2] || 0]); const sgn = Math.sign(ringA(M)) || 1;
  let H = holes.map((h) => { const r = h.map((p) => [p[0], p[1], p[2] || 0]); return Math.sign(ringA(r)) === sgn ? revRing(r) : r; });
  while (H.length) {
    let best = null;
    const edges = (r) => r.map((p, i) => [p, r[(i + 1) % r.length]]);
    const all = [...edges(M), ...H.flatMap(edges)];
    const used = new Map(); for (const p of M) { const k = TWK(p); used.set(k, (used.get(k) || 0) + 1); }
    for (let h = 0; h < H.length; h++) for (let j = 0; j < H[h].length; j++) for (let i = 0; i < M.length; i++) {
      if (used.get(TWK(M[i])) > 1) continue; // đỉnh đã là đầu khe
      const a = M[i], b = H[h][j], d = dist(a, b); if (best && d >= best.d) continue;
      if (all.some(([c, e]) => segX(a, b, c, e))) continue;
      const m = mid(a, b); if (!inRing(m, outer) || holes.some((r) => inRing(m, r))) { if (d > 1e-9) continue; }
      best = { d, h, i, j };
    }
    if (!best) return null;
    const { h, i, j } = best, R = H[h], k = R.length;
    const rot = Array.from({ length: k }, (_, t) => R[(j + t) % k]);
    const pre = M.slice(0, i), Mi = M[i];
    M = [...pre, [Mi[0], Mi[1], 0], ...rot, [rot[0][0], rot[0][1], 0], [Mi[0], Mi[1], Mi[2] || 0], ...M.slice(i + 1)];
    H.splice(h, 1);
  }
  return M;
}
export function shapeOf(e) { // trả về {pts:[[x,y,b]], closed} cho pl/rect
  if (e.t === 'rect') {
    const c = rectCorners(e);
    return { pts: expand(c.map((p) => [p[0], p[1], 0, e.r || 0]), true), closed: true };
  }
  if (e.t === 'pl') return { pts: expand(e.v, e.cl), closed: !!e.cl };
  return null;
}
export function segsOf(e) {
  switch (e.t) {
    case 'line': return [{ k: 'L', a: e.a, b: e.b }];
    case 'pl': case 'rect': { const s = shapeOf(e); return segsOfVerts(s.pts, s.closed); }
    case 'circle': return [{ k: 'C', c: e.c, r: e.r }];
    case 'arc': return [{ k: 'A', c: e.c, r: e.r, a0: e.a0, a1: e.a1, ccw: true, p: add(e.c, mul(dir(e.a0), e.r)), q: add(e.c, mul(dir(e.a1), e.r)) }];
    default: return [];
  }
}

// ---------- khoảng cách điểm → đoạn ----------
export function distSeg(p, s) {
  if (s.k === 'L') {
    const d = sub(s.b, s.a), L2 = dot(d, d);
    let t = L2 ? dot(sub(p, s.a), d) / L2 : 0; t = Math.max(0, Math.min(1, t));
    return dist(p, add(s.a, mul(d, t)));
  }
  if (s.k === 'C') return Math.abs(dist(p, s.c) - s.r);
  const t = ang(sub(p, s.c));
  if (inSweep(t, s.a0, s.a1, s.ccw)) return Math.abs(dist(p, s.c) - s.r);
  return Math.min(dist(p, s.p), dist(p, s.q));
}
export function nearestOnSeg(p, s) {
  if (s.k === 'L') {
    const d = sub(s.b, s.a), L2 = dot(d, d);
    let t = L2 ? dot(sub(p, s.a), d) / L2 : 0; t = Math.max(0, Math.min(1, t));
    return add(s.a, mul(d, t));
  }
  const t = ang(sub(p, s.c));
  if (s.k === 'C' || inSweep(t, s.a0, s.a1, s.ccw)) return add(s.c, mul(dir(t), s.r));
  return dist(p, s.p) < dist(p, s.q) ? s.p : s.q;
}
export function perpFoot(p, s) { // chân đường vuông góc (nếu nằm trên đoạn)
  if (s.k === 'L') {
    const d = sub(s.b, s.a), L2 = dot(d, d); if (!L2) return null;
    const t = dot(sub(p, s.a), d) / L2; if (t < -1e-6 || t > 1 + 1e-6) return null;
    return add(s.a, mul(d, t));
  }
  const t = ang(sub(p, s.c));
  if (s.k === 'C' || inSweep(t, s.a0, s.a1, s.ccw)) return add(s.c, mul(dir(t), s.r));
  return null;
}

// ---------- giao điểm ----------
function lineLine(a, b, c, d, seg = true) {
  const r = sub(b, a), s = sub(d, c), den = crs(r, s);
  if (Math.abs(den) < 1e-12) return [];
  const t = crs(sub(c, a), s) / den, u = crs(sub(c, a), r) / den;
  if (seg && (t < -1e-9 || t > 1 + 1e-9 || u < -1e-9 || u > 1 + 1e-9)) return [];
  return [add(a, mul(r, t))];
}
function lineCircle(a, b, c, R) {
  const d = sub(b, a), f = sub(a, c);
  const A = dot(d, d), B = 2 * dot(f, d), C = dot(f, f) - R * R;
  let disc = B * B - 4 * A * C; if (disc < 0 && disc > -1e-12 * (B * B + Math.abs(4 * A * C))) disc = 0; // tiếp xúc: số lẻ làm âm chút xíu
  if (disc < 0 || !A) return [];
  disc = Math.sqrt(disc);
  const out = [];
  for (const t of [(-B - disc) / (2 * A), (-B + disc) / (2 * A)]) if (t >= -1e-9 && t <= 1 + 1e-9) out.push(add(a, mul(d, t)));
  return out;
}
function circCirc(c1, r1, c2, r2) {
  const d = dist(c1, c2), e = 1e-9 * Math.max(1, r1, r2); if (d < 1e-12 || d > r1 + r2 + e || d < Math.abs(r1 - r2) - e) return [];
  const a = (r1 * r1 - r2 * r2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, r1 * r1 - a * a));
  const u = norm(sub(c2, c1)), m = add(c1, mul(u, a));
  return [add(m, mul(perp(u), h)), sub(m, mul(perp(u), h))];
}
const onArc = (p, s) => s.k !== 'A' || inSweep(ang(sub(p, s.c)), s.a0, s.a1, s.ccw);
export function intersect(s1, s2) {
  let pts;
  if (s1.k === 'L' && s2.k === 'L') return lineLine(s1.a, s1.b, s2.a, s2.b);
  if (s1.k === 'L') pts = lineCircle(s1.a, s1.b, s2.c, s2.r).filter((p) => onArc(p, s2));
  else if (s2.k === 'L') pts = lineCircle(s2.a, s2.b, s1.c, s1.r).filter((p) => onArc(p, s1));
  else pts = circCirc(s1.c, s1.r, s2.c, s2.r).filter((p) => onArc(p, s1) && onArc(p, s2));
  return pts;
}
export const lineX = (a, b, c, d) => lineLine(a, b, c, d, false)[0] || null;

// ---------- khung bao ----------
export function bboxSegs(segs, bb = [Infinity, Infinity, -Infinity, -Infinity]) {
  const ext = (p) => { if (p[0] < bb[0]) bb[0] = p[0]; if (p[1] < bb[1]) bb[1] = p[1]; if (p[0] > bb[2]) bb[2] = p[0]; if (p[1] > bb[3]) bb[3] = p[1]; };
  for (const s of segs) {
    if (s.k === 'L') { ext(s.a); ext(s.b); }
    else if (s.k === 'C') { ext([s.c[0] - s.r, s.c[1] - s.r]); ext([s.c[0] + s.r, s.c[1] + s.r]); }
    else { ext(s.p); ext(s.q); for (let k = 0; k < 4; k++) { const t = k * Math.PI / 2; if (inSweep(t, s.a0, s.a1, s.ccw)) ext(add(s.c, mul(dir(t), s.r))); } }
  }
  return bb;
}

// ---------- biến đổi đối tượng ----------
// f: hàm biến điểm; kind: 'move'|'rot'|'mir'|'scale'; info: {d, c, t, a, b, k}
export function transform(e, kind, o) {
  const n = structuredClone(e);
  const P = (p) => {
    if (kind === 'move') return add(p, o.d);
    if (kind === 'rot') return rotP(p, o.c, o.t);
    if (kind === 'mir') return reflP(p, o.a, o.b);
    return add(o.c, mul(sub(p, o.c), o.k));
  };
  const axis = kind === 'mir' ? ang(sub(o.b, o.a)) : 0;
  const A = (t) => kind === 'rot' ? t + o.t : kind === 'mir' ? 2 * axis - t : t;
  switch (n.t) {
    case 'line': n.a = P(n.a); n.b = P(n.b); break;
    case 'pl':
      if (n.rv && isCloud(e)) { n.rv = cloudXf(n.rv, P, kind, kind === 'scale' ? o.k : 1); n.v = cloudVerts(n.rv); break; } // đám mây: biến đổi đường gốc rồi chia cung lại
      if (n.rv) delete n.rv;
      n.v = n.v.map((v) => { const p = P(v); return [p[0], p[1], kind === 'mir' ? -(v[2] || 0) : (v[2] || 0), (v[3] || 0) * (kind === 'scale' ? o.k : 1)]; });
      break;
    case 'rect':
      n.o = P(n.o); n.a = A(n.a || 0);
      if (kind === 'mir') n.h = -n.h;
      if (kind === 'scale') { n.w *= o.k; n.h *= o.k; n.k = (n.k || 0) * o.k; n.r = (n.r || 0) * o.k; }
      break;
    case 'circle': n.c = P(n.c); if (kind === 'scale') n.r *= o.k; break;
    case 'arc':
      n.c = P(n.c); if (kind === 'scale') n.r *= o.k;
      if (kind === 'rot') { n.a0 += o.t; n.a1 += o.t; }
      if (kind === 'mir') { const a0 = 2 * axis - n.a1, a1 = 2 * axis - n.a0; n.a0 = a0; n.a1 = a1; }
      break;
    case 'text':
      n.p = P(n.p); if (kind === 'rot') n.a = (n.a || 0) + o.t; if (kind === 'scale') { n.h *= o.k; if (n.tw) n.tw *= o.k; }
      if (n.ld) { // leader: vai luôn nằm ngang, chữ đứng thẳng, đặt lại chữ theo phía của vai
        n.ld = n.ld.map(P); n.a = 0; const [, k, en] = n.ld; en[1] = k[1];
        const right = en[0] >= k[0]; n.at = right ? 'tl' : 'tr'; n.p = [en[0] + (right ? 1 : -1) * n.h * 0.4, en[1] + n.h * 0.65];
        break;
      }
      if (kind === 'mir') { // giữ chữ đọc xuôi
        const t = normAng(A(n.a || 0) + Math.PI), e = 1e-6; n.a = t > Math.PI / 2 + e && t <= 3 * Math.PI / 2 + e ? t - Math.PI : t; if (Math.abs(n.a - 2 * Math.PI) < e || Math.abs(n.a) < e) n.a = 0; // chữ đứng thì đọc từ dưới lên
      }
      break;
    case 'blk': // block thư viện: gốc + góc + lật
      n.p = P(n.p);
      if (kind === 'rot') n.a = (n.a || 0) + o.t;
      if (kind === 'mir') { n.a = 2 * axis - (n.a || 0) + Math.PI; n.mx = (n.mx === -1 ? 1 : -1); }
      if (n.k === 'huong-doc' && n.mx === -1) { n.a = (n.a || 0) + Math.PI; delete n.mx; } // mũi tên hướng, dốc: lật là đổi hướng, chữ vẫn đọc xuôi
      n.a = (((n.a || 0) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI); if (Math.abs(n.a - 2 * Math.PI) < 1e-9 || Math.abs(n.a) < 1e-9) n.a = 0;
      if (kind === 'scale') { if (n.w) n.w *= o.k; if (n.d) n.d *= o.k; if (n.u) n.u *= o.k; if (n.th) n.th *= o.k; 
        if (n.ct && n.k === 'ct-khung') n.ct = { ...n.ct, w: n.ct.w * o.k, h: n.ct.h * o.k, b: [n.ct.b[0] * o.k, n.ct.b[1] * o.k] }; // khung callout: to nhỏ theo
        if (n.hd) n.hd = { ...n.hd, l: n.hd.l * o.k };
        if (n.ct && n.k === 'ct-xem') n.ct = { ...n.ct, f: n.ct.f * o.k }; } // bản trích chi tiết: scale là đổi tỷ lệ phóng
      break;
    case 'dim':
      for (const k of ['p1', 'p2', 'p3', 'p4', 'c', 'q']) if (n[k]) n[k] = P(n[k]);
      if (n.k) { if (kind === 'scale' && n.r) n.r *= o.k; } else n.an = A(n.an || 0);
      break;
  }
  if ((n.hatch || n.fill) && (n.po || n.pa)) { // gốc, góc mẫu hatch đi theo hình (dời, xoay, lật; scale giữ cỡ viên thật)
    if (n.po) n.po = P(n.po);
    if (kind === 'rot') n.pa = (n.pa || 0) + o.t; else if (kind === 'mir') n.pa = 2 * axis - (n.pa || 0);
  }
  return n;
}

// ---------- offset ----------
function offsetVerts(pts, closed, d) {
  // pts: [x,y,b,(r)] — d > 0: lệch về bên trái chiều đi
  const n = pts.length, segs = [];
  const m = closed ? n : n - 1;
  for (let i = 0; i < m; i++) {
    const p = pts[i], q = pts[(i + 1) % n], b = p[2] || 0;
    if (Math.abs(b) < 1e-9) {
      const nv = mul(perp(norm(sub(q, p))), d);
      segs.push({ k: 'L', a: add(p, nv), b: add(q, nv), b0: 0 });
    } else {
      const A = bulgeArc(p, q, b);
      const R = A.r + (A.ccw ? -d : d);
      if (R <= 1e-6) return null;
      const a = add(A.c, mul(dir(A.a0), R)), bb = add(A.c, mul(dir(A.a1), R));
      segs.push({ k: 'A', a, b: bb, b0: b, c: A.c, R });
    }
  }
  const out = [];
  const join = (s1, s2) => {
    if (s1.k === 'L' && s2.k === 'L') return lineX(s1.a, s1.b, s2.a, s2.b) || mid(s1.b, s2.a);
    if (dist(s1.b, s2.a) < 1e-6) return s1.b;
    // nối thẳng cung với đoạn: lấy giao điểm nếu có
    const L = s1.k === 'L' ? s1 : s2.k === 'L' ? s2 : null, C = s1.k === 'A' ? s1 : s2;
    if (L) {
      const d2 = sub(L.b, L.a), f = sub(L.a, C.c), A = dot(d2, d2), B = 2 * dot(f, d2), Cc = dot(f, f) - C.R * C.R, disc = B * B - 4 * A * Cc;
      if (disc >= 0 && A) {
        const r = Math.sqrt(disc), cand = [(-B - r) / (2 * A), (-B + r) / (2 * A)].map((t) => add(L.a, mul(d2, t)));
        const ref = s1.b; return dist(cand[0], ref) < dist(cand[1], ref) ? cand[0] : cand[1];
      }
    }
    return mid(s1.b, s2.a);
  };
  for (let i = 0; i < segs.length; i++) {
    const s = segs[i];
    let start;
    if (i === 0) start = closed ? join(segs[segs.length - 1], s) : s.a;
    else start = join(segs[i - 1], s);
    out.push([start[0], start[1], 0, 0]);
  }
  if (!closed) { const l = segs[segs.length - 1]; out.push([l.b[0], l.b[1], 0, 0]); }
  // tính lại bulge cho cung (góc chắn giữ nguyên)
  for (let i = 0; i < segs.length; i++) if (segs[i].k === 'A') out[i][2] = segs[i].b0;
  return out;
}
// d > 0 = lệch về phía điểm side
export function offsetEntity(e, d, side) {
  if (e.t === 'line') {
    const u = norm(sub(e.b, e.a)), nv = perp(u), s = Math.sign(dot(sub(side, e.a), nv)) || 1;
    const o = mul(nv, d * s); return { ...structuredClone(e), id: undefined, a: add(e.a, o), b: add(e.b, o) };
  }
  if (e.t === 'circle' || e.t === 'arc') {
    const out = dist(side, e.c) > e.r; const r = e.r + (out ? d : -d);
    if (r <= 0) return null; return { ...structuredClone(e), id: undefined, r };
  }
  if (e.t === 'rect') {
    const inside = pointInPoly(side, rectCorners(e));
    const s = inside ? -1 : 1, dd = d * s;
    // dịch gốc ra ngoài theo hai pháp tuyến; với hình bị xiên dùng offset tổng quát
    const sign = Math.sign(e.w * e.h) || 1;
    if (!(e.k)) {
      const u = dir(e.a || 0), v = perp(u), sw = Math.sign(e.w) || 1, sh = Math.sign(e.h) || 1;
      const w = e.w + 2 * dd * sw, h = e.h + 2 * dd * sh; if (w * e.w <= 0 || h * e.h <= 0) return null;
      const o = sub(sub(e.o, mul(u, dd * sw)), mul(v, dd * sh));
      return { ...structuredClone(e), id: undefined, o, w, h, r: Math.max(0, (e.r || 0) + (e.r ? dd : 0)) };
    }
    const c = rectCorners(e).map((p) => [p[0], p[1], 0, e.r || 0]);
    const vv = offsetVerts(c, true, -dd * sign);
    if (!vv) return null;
    return { t: 'pl', L: e.L, lt: e.lt, v: vv.map((p) => [p[0], p[1], 0, Math.max(0, (e.r || 0) + (e.r ? dd : 0))]), cl: true };
  }
  if (e.t === 'pl') {
    // tìm bên: so khoảng cách
    const segs = segsOf(e);
    let best = null, bd = Infinity;
    for (let i = 0; i < segs.length; i++) { const dd = distSeg(side, segs[i]); if (dd < bd) { bd = dd; best = i; } }
    const s = segs[best];
    let sgn;
    if (s.k === 'L') sgn = Math.sign(crs(sub(s.b, s.a), sub(side, s.a))) || 1;
    else sgn = (dist(side, s.c) < s.r) === s.ccw ? 1 : -1;
    // dùng đỉnh gốc (chưa bo) để offset, sau đó chỉnh bán kính bo
    const turnSign = e.cl ? Math.sign(polyArea(e.v)) : 0;
    const vv = offsetVerts(e.v, e.cl, d * sgn);
    if (!vv) return null;
    vv.forEach((p, i) => { const r = e.v[i][3] || 0; if (r) { const inner = turnSign ? (sgn === turnSign) : false; p[3] = Math.max(0, inner ? r - d : r + d); } });
    return { ...structuredClone(e), id: undefined, v: vv };
  }
  return null;
}
export function polyArea(v) { let a = 0; for (let i = 0; i < v.length; i++) { const p = v[i], q = v[(i + 1) % v.length]; a += p[0] * q[1] - q[0] * p[1]; } return a / 2; }
export function pointInPoly(p, poly) {
  let ins = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j];
    if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0]) ins = !ins;
  }
  return ins;
}
// khoảng cách có hướng từ điểm tới đối tượng (dùng cho offset kéo tay)
export function distEntity(p, e) {
  const s = segsOf(e); let d = Infinity;
  for (const g of s) d = Math.min(d, distSeg(p, g));
  return d;
}

// ---------- đám mây ghi chú (REVCLOUD của AutoCAD) ----------
// Đám mây là polyline có cung (bulge) nên lưu DXF ra LWPOLYLINE, mở AutoCAD thấy y vậy.
// e.rv = { b: [[x,y,bulge]…] đường gốc, cl: kín, L: dài cung (mm bản vẽ), iv: đảo cung, rc: gốc là chữ nhật, ci: {c, r} gốc là đường tròn, f: vẽ tay }
// Vẽ tay thì rải cung đều theo cả đường; còn lại rải theo từng cạnh cho đỉnh rơi đúng góc.
export const CLOUD_BU = 0.55; // độ phồng mỗi cung (góc ở tâm khoảng 115°)
export function cloudBase(rv) {
  if (rv.ci) { const { c, r } = rv.ci; return { pts: [[c[0] + r, c[1], 1], [c[0] - r, c[1], 1]], closed: true }; }
  return { pts: rv.b.map((p) => [p[0], p[1], p[2] || 0]), closed: !!rv.cl };
}
const segLen = (s) => s.k === 'L' ? dist(s.a, s.b) : s.r * (s.ccw ? normAng(s.a1 - s.a0) : normAng(s.a0 - s.a1));
const segAt = (s, t) => { // điểm cách đầu đoạn một khoảng t
  if (s.k === 'L') { const l = dist(s.a, s.b) || 1; return lerp(s.a, s.b, t / l); }
  return add(s.c, mul(dir(s.a0 + (s.ccw ? 1 : -1) * t / s.r), s.r));
};
export function cloudVerts(rv) {
  const { pts, closed } = cloudBase(rv);
  const segs = segsOfVerts(pts, closed).filter((s) => segLen(s) > 1e-6);
  const L = Math.max(rv.L || 100, 1e-3), out = [];
  if (!segs.length) return [];
  const tot = segs.reduce((a, s) => a + segLen(s), 0);
  const cap = Math.max(1, Math.round(tot / L)) > 3000 ? tot / 3000 : L; // tối đa 3000 cung cho khỏi treo máy
  if (rv.f) { // vẽ tay: rải đều theo cả đường
    const n = Math.max(closed ? 3 : 1, Math.round(tot / cap)), st = tot / n; let i = 0, acc = 0;
    for (let k = 0; k < (closed ? n : n + 1); k++) {
      const t = k * st; while (i < segs.length - 1 && acc + segLen(segs[i]) < t - 1e-9) { acc += segLen(segs[i]); i++; }
      out.push(segAt(segs[i], Math.min(t - acc, segLen(segs[i]))));
    }
  } else {
    for (const s of segs) { const l = segLen(s), n = Math.max(1, Math.round(l / cap)); for (let k = 0; k < n; k++) out.push(segAt(s, l * k / n)); }
    if (!closed) { const s = segs[segs.length - 1]; out.push(segAt(s, segLen(s))); }
  }
  let sg = 1;
  if (closed) { let a = 0; for (let i = 0; i < out.length; i++) { const p = out[i], q = out[(i + 1) % out.length]; a += p[0] * q[1] - q[0] * p[1]; } sg = a >= 0 ? 1 : -1; } // cung luôn lồi ra ngoài
  if (rv.iv) sg = -sg;
  return out.map((p, i) => [p[0], p[1], !closed && i === out.length - 1 ? 0 : sg * CLOUD_BU, 0]);
}
// đám mây còn sống: nét polyline vẫn đúng như sinh ra từ đường gốc (Trim, bo góc… sửa nét thì thành polyline thường)
const CLOUD_OK = new WeakMap();
export function isCloud(e) {
  if (!e || e.t !== 'pl' || !e.rv) return false;
  if (CLOUD_OK.has(e) && CLOUD_OK.get(e).v === e.v) return CLOUD_OK.get(e).ok;
  const g = cloudVerts(e.rv), v = e.v, tol = 1e-3 * Math.max(1, e.rv.L || 1);
  let ok = g.length === v.length && !!e.cl === !!cloudBase(e.rv).closed;
  if (ok) for (let i = 0; i < v.length && ok; i += Math.max(1, Math.floor(v.length / 7))) ok = dist(g[i], v[i]) < tol && Math.abs((g[i][2] || 0) - (v[i][2] || 0)) < 1e-6;
  CLOUD_OK.set(e, { v: e.v, ok }); return ok;
}
// biến đổi đường gốc của đám mây (move, xoay, lật, scale, stretch) rồi sinh lại nét
export function cloudXf(rv, P, kind, k = 1) {
  const n = { ...rv };
  if (rv.ci) n.ci = { c: P(rv.ci.c), r: rv.ci.r * k };
  else n.b = rv.b.map((p) => { const q = P(p); return [q[0], q[1], kind === 'mir' ? -(p[2] || 0) : (p[2] || 0)]; });
  if (kind === 'mir' && !rv.cl && !rv.ci) n.iv = !rv.iv; // đám mây hở: lật thì giữ cung về phía cũ
  n.L = (rv.L || 100) * k;
  return n;
}
