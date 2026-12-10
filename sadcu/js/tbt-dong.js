// Đổi cây hình của "Tập bố trí" (rect, line, circle, ellipse, path, text, g + transform) thành nét SADCU.
// Gốc ở tâm món đồ, đơn vị mm. SVG có Y hướng xuống nên lật Y.
import { rM } from './tbt-ve.js';

const R = (v) => Math.round(v * 10) / 10;
const mul = (A, B) => [A[0] * B[0] + A[2] * B[1], A[1] * B[0] + A[3] * B[1], A[0] * B[2] + A[2] * B[3], A[1] * B[2] + A[3] * B[3], A[0] * B[4] + A[2] * B[5] + A[4], A[1] * B[4] + A[3] * B[5] + A[5]];
const I = [1, 0, 0, 1, 0, 0];
function parseTf(s) {
  let M = I; if (!s) return M;
  for (const m of String(s).matchAll(/(translate|scale|rotate)\(([^)]*)\)/g)) {
    const a = m[2].trim().split(/[\s,]+/).map(Number);
    if (m[1] === 'translate') M = mul(M, [1, 0, 0, 1, a[0] || 0, a[1] || 0]);
    else if (m[1] === 'scale') M = mul(M, [a[0], 0, 0, a.length > 1 ? a[1] : a[0], 0, 0]);
    else { const t = (a[0] || 0) * Math.PI / 180, c = Math.cos(t), s2 = Math.sin(t); const r = [c, s2, -s2, c, 0, 0]; if (a.length >= 3) M = mul(mul(mul(M, [1, 0, 0, 1, a[1], a[2]]), r), [1, 0, 0, 1, -a[1], -a[2]]); else M = mul(M, r); }
  }
  return M;
}
const ap = (M, x, y) => [M[0] * x + M[2] * y + M[4], M[1] * x + M[3] * y + M[5]];
const out = (M) => (x, y) => { const p = ap(M, x, y); return [R(p[0]), R(-p[1])]; };

// path d → danh sách nét [{pts, cl}]
function pathPolys(d) {
  const tk = String(d).match(/[MLHVCSQTAZmlhvcsqtaz]|-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/g) || [];
  const res = []; let i = 0, cmd = '', x = 0, y = 0, sx = 0, sy = 0, cur = null, lc = null, lq = null;
  const num = () => Number(tk[i++]);
  const push = (px, py) => cur.push([px, py]);
  const start = () => { if (cur && cur.length > 1) res.push({ pts: cur, cl: false }); cur = [[x, y]]; };
  const N = 8;
  while (i < tk.length) {
    if (/[A-Za-z]/.test(tk[i])) cmd = tk[i++];
    const rel = cmd === cmd.toLowerCase(), C = cmd.toUpperCase();
    if (C === 'Z') { if (cur) { if (cur.length > 2) res.push({ pts: cur, cl: true }); cur = null; } x = sx; y = sy; lc = lq = null; continue; }
    if (C === 'M') { let nx = num(), ny = num(); if (rel) { nx += x; ny += y; } x = sx = nx; y = sy = ny; start(); cmd = rel ? 'l' : 'L'; lc = lq = null; continue; }
    if (!cur) cur = [[x, y]];
    if (C === 'L') { let nx = num(), ny = num(); if (rel) { nx += x; ny += y; } x = nx; y = ny; push(x, y); lc = lq = null; }
    else if (C === 'H') { let nx = num(); if (rel) nx += x; x = nx; push(x, y); lc = lq = null; }
    else if (C === 'V') { let ny = num(); if (rel) ny += y; y = ny; push(x, y); lc = lq = null; }
    else if (C === 'C' || C === 'S') {
      let x1, y1; if (C === 'C') { x1 = num(); y1 = num(); if (rel) { x1 += x; y1 += y; } } else { x1 = lc ? 2 * x - lc[0] : x; y1 = lc ? 2 * y - lc[1] : y; }
      let x2 = num(), y2 = num(), ex = num(), ey = num(); if (rel) { x2 += x; y2 += y; ex += x; ey += y; }
      for (let k = 1; k <= N; k++) { const t = k / N, u = 1 - t; push(u * u * u * x + 3 * u * u * t * x1 + 3 * u * t * t * x2 + t * t * t * ex, u * u * u * y + 3 * u * u * t * y1 + 3 * u * t * t * y2 + t * t * t * ey); }
      lc = [x2, y2]; lq = null; x = ex; y = ey;
    } else if (C === 'Q' || C === 'T') {
      let x1, y1; if (C === 'Q') { x1 = num(); y1 = num(); if (rel) { x1 += x; y1 += y; } } else { x1 = lq ? 2 * x - lq[0] : x; y1 = lq ? 2 * y - lq[1] : y; }
      let ex = num(), ey = num(); if (rel) { ex += x; ey += y; }
      for (let k = 1; k <= N; k++) { const t = k / N, u = 1 - t; push(u * u * x + 2 * u * t * x1 + t * t * ex, u * u * y + 2 * u * t * y1 + t * t * ey); }
      lq = [x1, y1]; lc = null; x = ex; y = ey;
    } else if (C === 'A') {
      let rx = Math.abs(num()), ry = Math.abs(num()); const ph = num() * Math.PI / 180, fa = num(), fs = num(); let ex = num(), ey = num(); if (rel) { ex += x; ey += y; }
      if (!rx || !ry) { push(ex, ey); } else {
        const cp = Math.cos(ph), sp = Math.sin(ph), dx = (x - ex) / 2, dy = (y - ey) / 2, x1 = cp * dx + sp * dy, y1 = -sp * dx + cp * dy;
        let lam = x1 * x1 / (rx * rx) + y1 * y1 / (ry * ry); if (lam > 1) { rx *= Math.sqrt(lam); ry *= Math.sqrt(lam); }
        const sg = fa === fs ? -1 : 1, nu = rx * rx * ry * ry - rx * rx * y1 * y1 - ry * ry * x1 * x1, co = sg * Math.sqrt(Math.max(0, nu / (rx * rx * y1 * y1 + ry * ry * x1 * x1)));
        const cxp = co * rx * y1 / ry, cyp = -co * ry * x1 / rx, cx = cp * cxp - sp * cyp + (x + ex) / 2, cy = sp * cxp + cp * cyp + (y + ey) / 2;
        const an = (ux, uy, vx, vy) => Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy);
        const t1 = an(1, 0, (x1 - cxp) / rx, (y1 - cyp) / ry); let dt = an((x1 - cxp) / rx, (y1 - cyp) / ry, (-x1 - cxp) / rx, (-y1 - cyp) / ry);
        if (!fs && dt > 0) dt -= 2 * Math.PI; if (fs && dt < 0) dt += 2 * Math.PI;
        const n = Math.max(4, Math.ceil(Math.abs(dt) / (Math.PI / 18)));
        for (let k = 1; k <= n; k++) { const t = t1 + dt * k / n; push(cx + rx * Math.cos(t) * cp - ry * Math.sin(t) * sp, cy + rx * Math.cos(t) * sp + ry * Math.sin(t) * cp); }
      }
      x = ex; y = ey; lc = lq = null;
    } else i++;
  }
  if (cur && cur.length > 1) res.push({ pts: cur, cl: false });
  return res;
}

function convert(node, M, prims) {
  if (node == null || node === false || node === true || typeof node === 'string' || typeof node === 'number') return;
  if (Array.isArray(node)) { for (const n of node) convert(n, M, prims); return; }
  const { t, p = {} } = node;
  if (t === 'F') { convert(p.children, M, prims); return; }
  if (typeof t === 'function') { convert(t(p), M, prims); return; }
  const cls = ' ' + (p.className || '') + ' ';
  if (cls.includes(' kh-vung ')) return;
  if (cls.includes(' kh-sk-nen ') && !cls.includes(' kh-sk ')) return; // nền tô, không có nét
  if (p.stroke === 'none' && t !== 'text') return;
  const m = p.transform ? mul(M, parseTf(p.transform)) : M;
  const T = out(m), dash = cls.includes(' kh-dut ') || (p.strokeDasharray && p.strokeDasharray !== 'none') ? { dash: 1 } : {};
  const rot = Math.abs(m[1]) > 1e-9 || Math.abs(m[2]) > 1e-9, sx = Math.hypot(m[0], m[1]), sy = Math.hypot(m[2], m[3]);
  const n0 = (v) => Number(v) || 0;
  if (t === 'g') { convert(p.children, m, prims); return; }
  if (t === 'line') { prims.push({ t: 'line', a: T(n0(p.x1), n0(p.y1)), b: T(n0(p.x2), n0(p.y2)), ...dash }); return; }
  if (t === 'rect') {
    const x = n0(p.x), y = n0(p.y), w = n0(p.width), h = n0(p.height); if (w <= 0 || h <= 0) return; const rx = Math.min(n0(p.rx || p.ry), w / 2, h / 2);
    if (!rot) { const A = T(x, y), B = T(x + w, y + h); prims.push({ t: 'rect', o: [Math.min(A[0], B[0]), Math.min(A[1], B[1])], w: R(Math.abs(B[0] - A[0])), h: R(Math.abs(B[1] - A[1])), r: R(rx * Math.min(sx, sy)), ...dash }); return; }
    const pts = []; const cr = [[x + w - rx, y + rx, -90], [x + w - rx, y + h - rx, 0], [x + rx, y + h - rx, 90], [x + rx, y + rx, 180]];
    for (const [cx, cy, a0] of cr) { if (rx > 0) for (let k = 0; k <= 4; k++) { const t2 = (a0 + k * 22.5) * Math.PI / 180; pts.push(T(cx + rx * Math.cos(t2), cy + rx * Math.sin(t2))); } else pts.push(T(cx, cy)); }
    prims.push({ t: 'pl', v: pts, cl: true, ...dash }); return;
  }
  if (t === 'circle' || t === 'ellipse') {
    const cx = n0(p.cx), cy = n0(p.cy), rx = t === 'circle' ? n0(p.r) : n0(p.rx), ry = t === 'circle' ? n0(p.r) : n0(p.ry); if (rx <= 0 || ry <= 0) return;
    if (t === 'circle' && Math.abs(sx - sy) < 1e-6 * sx) { prims.push({ t: 'circle', c: T(cx, cy), r: R(rx * sx), ...dash }); return; }
    const pts = []; for (let k = 0; k < 48; k++) { const a = k / 48 * 2 * Math.PI; pts.push(T(cx + rx * Math.cos(a), cy + ry * Math.sin(a))); }
    prims.push({ t: 'pl', v: pts, cl: true, ...dash }); return;
  }
  if (t === 'path') { for (const s of pathPolys(p.d)) { const v = s.pts.map(([x, y]) => T(x, y)).filter((q, k, a) => k === 0 || Math.hypot(q[0] - a[k - 1][0], q[1] - a[k - 1][1]) > 0.3); if (v.length > 1) prims.push({ t: 'pl', v, cl: s.cl, ...dash }); } return; }
  if (t === 'text') { const s = [].concat(p.children).filter((c) => typeof c === 'string' || typeof c === 'number').join(''); if (!s) return; const h = n0(p.fontSize) || 40; const c = T(n0(p.x), n0(p.y) + (p.dominantBaseline === 'central' ? h * 0.35 : 0)); prims.push({ t: 'text', p: c, h: R(h * 0.75 * sy), s }); }
}

const memo = new Map();
// hình món đồ ở kích thước w × d (mm), theo đúng luật vẽ của Tập bố trí
export function veDo(props) {
  const key = JSON.stringify(props); if (memo.has(key)) return memo.get(key);
  const prims = []; convert(rM(props), I, prims);
  if (memo.size > 400) memo.clear(); memo.set(key, prims); return prims;
}
