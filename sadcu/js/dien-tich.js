// Đo diện tích: rải cạnh thành đoạn thẳng, tìm vùng kín quanh một điểm (kiểu BOUNDARY của AutoCAD)
const TAU = Math.PI * 2;
const normAng = (t) => { t %= TAU; return t < 0 ? t + TAU : t; };

// cạnh {k:'L'|'A'|'C'} → các đoạn [ax, ay, bx, by]. Cung rải mịn (≤ 1°) cho diện tích sát số thật
export function flatSegs(segs, out = []) {
  for (const g of segs) {
    if (g.k === 'L') { out.push([g.a[0], g.a[1], g.b[0], g.b[1]]); continue; }
    let a0, sw, P, Q;
    if (g.k === 'C') { a0 = 0; sw = TAU; }
    else if (g.k === 'A') { sw = normAng(g.ccw ? g.a1 - g.a0 : g.a0 - g.a1) || TAU; if (!g.ccw) sw = -sw; a0 = g.a0; P = g.p; Q = g.q; }
    else continue;
    const n = Math.max(2, Math.min(720, Math.ceil(Math.abs(sw) / (Math.PI / 180))));
    let px = P ? P[0] : g.c[0] + g.r * Math.cos(a0), py = P ? P[1] : g.c[1] + g.r * Math.sin(a0);
    for (let i = 1; i <= n; i++) {
      let x, y;
      if (i === n && Q) { x = Q[0]; y = Q[1]; } else { const t = a0 + sw * i / n; x = g.c[0] + g.r * Math.cos(t); y = g.c[1] + g.r * Math.sin(t); }
      out.push([px, py, x, y]); px = x; py = y;
    }
  }
  return out;
}
// chiều dài thật của cạnh (cung tính đúng theo bán kính)
export function segsLen(segs) {
  let s = 0;
  for (const g of segs) {
    if (g.k === 'L') s += Math.hypot(g.b[0] - g.a[0], g.b[1] - g.a[1]);
    else if (g.k === 'C') s += TAU * g.r;
    else if (g.k === 'A') s += g.r * (normAng(g.ccw ? g.a1 - g.a0 : g.a0 - g.a1) || TAU);
  }
  return s;
}
export function ringArea(R) { let a = 0; for (let i = 0; i < R.length; i++) { const p = R[i], q = R[(i + 1) % R.length]; a += p[0] * q[1] - q[0] * p[1]; } return a / 2; }
export function ringPerim(R) { let s = 0; for (let i = 0; i < R.length; i++) { const p = R[i], q = R[(i + 1) % R.length]; s += Math.hypot(q[0] - p[0], q[1] - p[1]); } return s; }
export function inRing(p, R) { let c = false; for (let i = 0, j = R.length - 1; i < R.length; j = i++) { const a = R[i], b = R[j]; if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; }
// trọng tâm vùng (để đặt nhãn); lệch ra ngoài vùng (chữ L, chữ U) thì trả null
export function ringCentroid(R) {
  let A = 0, x = 0, y = 0;
  for (let i = 0; i < R.length; i++) { const p = R[i], q = R[(i + 1) % R.length], c = p[0] * q[1] - q[0] * p[1]; A += c; x += (p[0] + q[0]) * c; y += (p[1] + q[1]) * c; }
  if (Math.abs(A) < 1e-9) return null; const g = [x / (3 * A), y / (3 * A)];
  return inRing(g, R) ? g : null;
}

// S: các đoạn [ax, ay, bx, by]; p: điểm chạm. Trả về vùng kín nhỏ nhất bao p
// {ring:[[x,y]...] ngược kim đồng hồ, area (mm²), perim (mm), bb}, hoặc null.
// Đồ nằm lọt trong phòng (bàn, tủ đứng riêng) là đảo: bỏ qua, diện tích phòng tính cả chỗ đồ đứng.
export function findFace(S, p, tol = 0.5) {
  const n = S.length; if (!n) return null;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const s of S) { x0 = Math.min(x0, s[0], s[2]); y0 = Math.min(y0, s[1], s[3]); x1 = Math.max(x1, s[0], s[2]); y1 = Math.max(y1, s[1], s[3]); }
  const G = Math.max(1, Math.min(200, Math.ceil(Math.sqrt(n)))), cs = Math.max(x1 - x0, y1 - y0, 1) / G * 1.0001;
  const cell = new Map();
  const ci = (v, o) => Math.max(0, Math.min(G, Math.floor((v - o) / cs)));
  for (let k = 0; k < n; k++) {
    const s = S[k], i0 = ci(Math.min(s[0], s[2]) - tol, x0), i1 = ci(Math.max(s[0], s[2]) + tol, x0), j0 = ci(Math.min(s[1], s[3]) - tol, y0), j1 = ci(Math.max(s[1], s[3]) + tol, y0);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) { const key = i * 1000 + j; let L = cell.get(key); if (!L) cell.set(key, (L = [])); L.push(k); }
  }
  // điểm cắt: giao nhau, hoặc đầu nét chạm (lệch dưới tol) vào thân nét kia (chữ T, nét chồng nhau)
  const T = S.map(() => [0, 1]), seen = new Set();
  const onSeg = (k, x, y) => {
    const s = S[k], rx = s[2] - s[0], ry = s[3] - s[1], L2 = rx * rx + ry * ry; if (L2 < 1e-12) return;
    const t = ((x - s[0]) * rx + (y - s[1]) * ry) / L2, L = Math.sqrt(L2), tt = tol / L;
    if (t < -tt || t > 1 + tt) return;
    const d = Math.abs((x - s[0]) * ry - (y - s[1]) * rx) / L; if (d > tol) return;
    T[k].push(Math.min(1, Math.max(0, t)));
  };
  for (const L of cell.values()) {
    for (let a = 0; a < L.length; a++) for (let b = a + 1; b < L.length; b++) {
      const i = L[a], j = L[b], key = i < j ? i * n + j : j * n + i; if (seen.has(key)) continue; seen.add(key);
      const A = S[i], B = S[j];
      const rx = A[2] - A[0], ry = A[3] - A[1], sx = B[2] - B[0], sy = B[3] - B[1], den = rx * sy - ry * sx;
      const lr = Math.hypot(rx, ry), ls = Math.hypot(sx, sy);
      if (Math.abs(den) > 1e-9 * lr * ls) {
        const qx = B[0] - A[0], qy = B[1] - A[1], t = (qx * sy - qy * sx) / den, u = (qx * ry - qy * rx) / den;
        if (t >= -tol / lr && t <= 1 + tol / lr && u >= -tol / ls && u <= 1 + tol / ls) { T[i].push(Math.min(1, Math.max(0, t))); T[j].push(Math.min(1, Math.max(0, u))); }
      }
      onSeg(i, B[0], B[1]); onSeg(i, B[2], B[3]); onSeg(j, A[0], A[1]); onSeg(j, A[2], A[3]);
    }
  }
  // gộp điểm gần nhau thành một nút
  const nx = [], ny = [], nh = new Map();
  const node = (x, y) => {
    const gx = Math.round(x / tol), gy = Math.round(y / tol);
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) { const L = nh.get((gx + dx) + ',' + (gy + dy)); if (L) for (const id of L) if (Math.abs(nx[id] - x) <= tol && Math.abs(ny[id] - y) <= tol) return id; }
    const id = nx.length; nx.push(x); ny.push(y); const k = gx + ',' + gy; const L = nh.get(k); if (L) L.push(id); else nh.set(k, [id]); return id;
  };
  const adj = [], ekeys = new Set();
  const addE = (u, v) => { if (u === v) return; const k = u < v ? u + ',' + v : v + ',' + u; if (ekeys.has(k)) return; ekeys.add(k); (adj[u] || (adj[u] = [])).push(v); (adj[v] || (adj[v] = [])).push(u); };
  for (let k = 0; k < n; k++) {
    const s = S[k], ts = [...new Set(T[k])].sort((a, b) => a - b); let prev = null;
    for (const t of ts) { const id = node(s[0] + (s[2] - s[0]) * t, s[1] + (s[3] - s[1]) * t); if (prev !== null) addE(prev, id); prev = id; }
  }
  // bỏ nét cụt (đầu nét không chạm gì)
  const N = nx.length, alive = new Array(N).fill(true), deg = new Array(N).fill(0);
  for (let u = 0; u < N; u++) deg[u] = adj[u] ? adj[u].length : 0;
  const stack = []; for (let u = 0; u < N; u++) if (deg[u] <= 1) stack.push(u);
  while (stack.length) { const u = stack.pop(); if (!alive[u]) continue; alive[u] = false; for (const v of adj[u] || []) if (alive[v] && --deg[v] <= 1) stack.push(v); }
  const out = [];
  for (let u = 0; u < N; u++) { if (!alive[u]) { out[u] = []; continue; } out[u] = adj[u].filter((v) => alive[v]).map((v) => ({ v, a: Math.atan2(ny[v] - ny[u], nx[v] - nx[u]) })).sort((a, b) => a.a - b.a); }
  const idx = new Map(); for (let u = 0; u < N; u++) out[u].forEach((h, i) => idx.set(u * N + h.v, i));
  // tia từ p sang phải: cạnh nào cắt thì dò vùng phía p của cạnh đó
  const hits = [], px = p[0], py = p[1];
  for (let u = 0; u < N; u++) for (const h of out[u]) {
    const v = h.v; if (v < u) continue;
    if ((ny[u] > py) === (ny[v] > py)) continue;
    const x = nx[u] + (py - ny[u]) * (nx[v] - nx[u]) / (ny[v] - ny[u]); if (x <= px) continue;
    hits.push(ny[v] > ny[u] ? [x, u, v] : [x, v, u]);
  }
  hits.sort((a, b) => a[0] - b[0]);
  const done = new Set();
  for (const [, u0, v0] of hits) {
    if (done.has(u0 * N + v0)) continue;
    const ring = []; let u = u0, v = v0, ok = false;
    for (let step = 0; step < 4 * N + 8; step++) {
      done.add(u * N + v); ring.push([nx[u], ny[u]]);
      const L = out[v], k = idx.get(v * N + u), w = L[(k - 1 + L.length) % L.length].v;
      u = v; v = w; if (u === u0 && v === v0) { ok = true; break; }
    }
    if (!ok || ring.length < 3) continue;
    const area = ringArea(ring); if (area <= 1e-6 || !inRing(p, ring)) continue; // đảo (đồ đứng riêng) hoặc vùng không chứa p
    const bb = [Infinity, Infinity, -Infinity, -Infinity]; for (const q of ring) { bb[0] = Math.min(bb[0], q[0]); bb[1] = Math.min(bb[1], q[1]); bb[2] = Math.max(bb[2], q[0]); bb[3] = Math.max(bb[3], q[1]); }
    return { ring, area, perim: ringPerim(ring), bb };
  }
  return null;
}
