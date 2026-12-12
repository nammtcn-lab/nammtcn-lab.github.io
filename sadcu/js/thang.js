// Tam cấp và cầu thang có tham số (kiểu HJ của YQArch): gõ chênh cao, bề rộng bậc là tự chia số bậc theo 2h + b ≈ 600–640.
// Đối tượng là block { t: 'blk', k: 'thang', p, a, mx, u, th, st }; hình vẽ sinh lại từ st nên kéo grip, sửa số là tự chia lại.
// st = { ki: 'tc' tam cấp | 'i' 1 vế | 'l' chữ L | 'u' chữ U, v: 'mb' mặt bằng | 'mc' mặt cắt, H: chênh cao, b: rộng bậc,
//        w: rộng vế, nf: số bậc gõ tay (0 = tự), hw: cao bậc mong muốn (0 = tự), n1: số bậc vế 1 (0 = chia đôi), lp: sâu chiếu nghỉ (U),
//        g: khe giữa 2 vế (U), t: dày bản thang, z0: cao độ đáy (m, null = tự: tam cấp đỉnh ±0.000, thang đáy ±0.000), cut: nét cắt }
// Toạ độ riêng (mm): gốc ở giữa mép bậc đầu tiên. Mặt bằng: thang đi lên theo +Y, vế 2 của L, U rẽ sang +X (lật mx là rẽ trái).
// Mặt cắt: X theo chiều đi, Y là cao độ.
export const ST_KINDS = [['tc', 'Tam cấp'], ['i', '1 vế'], ['l', 'Chữ L'], ['u', 'Chữ U']];
export const ST_DEF = {
  tc: { H: 770, b: 350, w: 1500 },
  i: { H: 3300, b: 280, w: 1100 },
  l: { H: 3300, b: 280, w: 1100 },
  u: { H: 3300, b: 280, w: 1100, lp: 1200, g: 100 },
};
export const H_MAX = 180; // bậc cao hơn là báo
const F0 = 600, F1 = 640, FC = 620; // 2h + b

export function stFull(st, k) {
  const ki = (st && st.ki) || (k === 'tam-cap' ? 'tc' : 'i');
  return { v: 'mb', nf: 0, hw: 0, n1: 0, t: ki === 'tc' ? 0 : 120, ft: 30, fr: 20, z0: null, cut: ki !== 'tc', lp: ST_DEF[ki].lp || ST_DEF[ki].w, g: 100, ...ST_DEF[ki], ...(st || {}), ki };
}
// chọn số bậc: gõ số bậc thì theo số đó; gõ cao bậc thì chia gần cao đó; tự thì lấy 2h + b gần 620 nhất mà bậc không cao quá 180
export function stPickN(H, b, nf, hw) {
  if (nf > 0) return Math.min(200, Math.round(nf));
  if (hw > 0) return Math.max(1, Math.min(200, Math.round(H / hw)));
  let best = 0, bs = Infinity;
  for (let n = 2; n <= 200; n++) {
    const h = H / n; if (h > H_MAX + 1e-9) continue; if (h < 60) break;
    const s = Math.abs(2 * h + b - FC); if (s < bs - 1e-9) { bs = s; best = n; }
  }
  return best || Math.max(2, Math.ceil(H / H_MAX));
}
export function stCalc(st) {
  const s = stFull(st), H = Math.max(1, s.H), b = Math.max(1, s.b);
  const n = Math.max(1, stPickN(H, b, s.nf, s.hw)), h = H / n, f = 2 * h + b;
  const two = s.ki === 'l' || s.ki === 'u';
  let n1 = n, n2 = 0;
  if (two) { n1 = s.n1 > 0 ? Math.max(1, Math.min(n - 1, Math.round(s.n1))) : Math.ceil(n / 2); n2 = n - n1; if (n < 2) { n1 = n; n2 = 0; } }
  const run1 = Math.max(0, n1 - 1) * b, run2 = Math.max(0, n2 - 1) * b;
  const warn = [];
  if (h > H_MAX + 1e-9) warn.push(`bậc cao ${fx(h)} > ${H_MAX}`);
  if (f < F0 - 0.5 || f > F1 + 0.5) warn.push(`2h+b = ${fx(f)}, nên ${F0}–${F1}`);
  const z0 = s.z0 != null ? s.z0 : s.ki === 'tc' ? -H / 1000 : 0;
  return { s, H, b, n, h, f, n1, n2, run: two ? run1 : Math.max(0, n - 1) * b, run1, run2, ok: !warn.length, warn, z0, z1: z0 + H / 1000, w: s.w, lp: s.ki === 'l' ? s.w : s.lp, g: s.ki === 'u' ? Math.max(0, s.g) : 0 };
}
export const fx = (v) => { const r = Math.round(v * 10) / 10; return Math.abs(r - Math.round(r)) < 1e-9 ? String(Math.round(r)) : r.toFixed(1).replace('.', ','); };
// tóm tắt cho thanh nhắc: "6 bậc × 128,3 · rộng 350 · 2h+b 607"
export function stSum(st) { const c = stCalc(st); return `${c.n} bậc × ${fx(c.h)} · rộng ${fx(c.b)} · 2h+b ${fx(c.f)}${c.ok ? ' ✓' : ''}`; }

const L = (x0, y0, x1, y1, m) => ({ t: 'line', a: [x0, y0], b: [x1, y1], ...(m ? { m: 1 } : {}) });
const P = (pts, cl, x) => ({ t: 'pl', v: pts.map(([a, b]) => [a, b, 0, 0]), cl: !!cl, ...(x || {}) });

// hình con theo toạ độ riêng (chưa lật, xoay, dời)
export function stLocal(e) {
  const c = stCalc(e.st || { ki: e.k === 'tam-cap' ? 'tc' : 'i' }), s = c.s, u = e.u || 10, th = e.th || 3.5 * u;
  return s.v === 'mc' ? secGeo(c, s, u) : planGeo(c, s, u, th);
}
function arrow(pts, u) { // đường đi lên: chấm ở đầu, mũi tên đặc ở cuối
  const out = [], n = pts.length; if (n < 2) return out;
  const a = pts[n - 2], b = pts[n - 1], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1, ux = dx / l, uy = dy / l, AL = 3 * u, AW = 0.9 * u;
  const bx = b[0] - ux * Math.min(AL, l * 0.8), by = b[1] - uy * Math.min(AL, l * 0.8);
  out.push(P([...pts.slice(0, -1), [bx, by]], false, { m: 1 }));
  out.push(P([b, [bx - uy * AW, by + ux * AW], [bx + uy * AW, by - ux * AW]], true, { m: 1, sf: 1, hatch: 'SOLID' }));
  const r = 0.7 * u, [sx, sy] = pts[0];
  out.push({ t: 'circle', c: [sx, sy], r, m: 1, sf: 1, hatch: 'SOLID' });
  return out;
}
// nét cắt chữ Z ngang qua vế ở cao độ khoảng 1,2 m
function cutLine(x0, x1, y, u) {
  const w = x1 - x0, m = (x0 + x1) / 2, k = Math.min(w * 0.18, 4 * u), z = 1.6 * u;
  return P([[x0 - 1.5 * u, y - k], [m - z * 0.6, y - k * 0.1], [m + z * 0.2, y + z], [m - z * 0.2, y - z], [m + z * 0.6, y + k * 0.1], [x1 + 1.5 * u, y + k]], false, { m: 1 });
}
function planGeo(c, s, u, th) {
  const { b, w, n1, n2, run1, run2 } = c, hw = w / 2, o = [];
  const lab = (x, y) => ({ t: 'text', p: [x, y], h: th, a: 0, s: 'LÊN', at: 'ml' });
  const s0 = Math.min(b * 0.5, Math.max(b * 0.25, 2 * u));
  const cutK = (nn) => { if (!s.cut || nn < 3) return -1; const k = Math.ceil(1200 / c.h); return k >= 1 && k < nn - 0 ? k : -1; };
  if (s.ki === 'tc' || s.ki === 'i') {
    const run = c.run;
    for (let i = 0; i < c.n; i++) o.push(L(-hw, i * b, hw, i * b));
    if (run > 0) o.push(L(-hw, 0, -hw, run), L(hw, 0, hw, run));
    const k = s.ki === 'i' ? cutK(c.n) : -1; if (k > 0) o.push(cutLine(-hw, hw, (k - 0.5) * b, u));
    const y1 = run > 0 ? run - Math.min(b * 0.3, 1.5 * u) : 4 * u;
    o.push(...arrow([[0, s0], [0, Math.max(y1, s0 + 3.5 * u)]], u), lab(1.4 * u, s0));
    return o;
  }
  if (s.ki === 'l') {
    for (let i = 0; i < n1; i++) o.push(L(-hw, i * b, hw, i * b));
    const yt = run1 + w, xs = hw;
    for (let j = 0; j < n2; j++) o.push(L(xs + j * b, run1, xs + j * b, yt));
    o.push(L(-hw, 0, -hw, yt), L(-hw, yt, xs + run2, yt), L(hw, 0, hw, run1), L(hw, run1, xs + run2, run1));
    const k = cutK(n1); if (k > 0) o.push(cutLine(-hw, hw, (k - 0.5) * b, u));
    const ym = run1 + hw, xe = xs + Math.max(run2 - Math.min(b * 0.3, 1.5 * u), 3 * u);
    o.push(...arrow([[0, s0], [0, ym], [xe, ym]], u), lab(1.4 * u, s0));
    return o;
  }
  // chữ U: vế 1 đi lên, chiếu nghỉ, vế 2 đi xuống phía bên phải, cách khe g
  const g = c.g, lp = c.lp, x2 = hw + g, xR = x2 + w, yt = run1 + lp, yb2 = run1 - run2;
  for (let i = 0; i < n1; i++) o.push(L(-hw, i * b, hw, i * b));
  for (let j = 0; j < n2; j++) o.push(L(x2, run1 - j * b, xR, run1 - j * b));
  o.push(L(-hw, 0, -hw, yt), L(-hw, yt, xR, yt), L(xR, yt, xR, yb2), L(hw, 0, hw, run1), L(x2, yb2, x2, run1));
  if (g > 0) o.push(L(hw, run1, x2, run1));
  const k = cutK(n1); if (k > 0) o.push(cutLine(-hw, hw, (k - 0.5) * b, u));
  const ym = run1 + lp / 2, xc = x2 + hw, ye = yb2 + Math.min(b * 0.3, 1.5 * u);
  o.push(...arrow([[0, s0], [0, ym], [xc, ym], [xc, Math.min(ye, run1 - 3 * u)]], u), lab(1.4 * u, s0));
  return o;
}
// răng cưa bậc từ (x0, y0), đi theo hướng dx (1 hoặc -1), nn cổ bậc
const saw = (x0, y0, dx, nn, b, h) => { const p = [[x0, y0]]; for (let i = 0; i < nn; i++) { const x = x0 + dx * i * b, y = y0 + (i + 1) * h; p.push([x, y]); if (i < nn - 1) p.push([x + dx * b, y]); } return p; };
// mặt cắt chi tiết (Nam chốt 12/12/2026): bản thang BTCT, bậc xây gạch, lớp ốp mặt bậc (ft) và cổ bậc (fr).
// Răng cưa ngoài cùng là mặt hoàn thiện đúng cao bậc h, rộng bậc b; kết cấu lùi vào ft (mặt bậc), fr (cổ bậc).
function flightD(o, x0, y0, dx, nn, c, s, dEnd, landT) {
  const { b, h } = c, ft = Math.max(0, s.ft), fr = Math.max(0, s.fr), t = Math.max(40, s.t || 120), tv = t * Math.hypot(b, h) / b;
  const X = (d) => x0 + dx * d, Ht = y0 + nn * h;
  // mặt trên bản (đường qua các góc trong của bậc xây) và mặt dưới bản, theo khoảng cách d tính từ chân vế
  const T = (d) => y0 - ft + (d - fr) * h / b;
  const dBot = fr + (Ht - y0 - t + tv) * b / h; // chỗ mặt dưới bản chạm đáy bản chiếu nghỉ / sàn trên
  const dE = Math.max(dEnd, (nn - 1) * b + fr + 50), dF = fr + (tv - t) * b / h;
  // bản thang + chiếu nghỉ (sàn trên) bê tông
  o.push(P([[X(fr), y0 - ft], [X((nn - 1) * b + fr), T((nn - 1) * b + fr)], [X((nn - 1) * b + fr), Ht - ft], [X(dE), Ht - ft], [X(dE), Ht - ft - (landT || t)], [X(Math.min(dBot, dE)), Math.min(Ht - ft - (landT || t), T(Math.min(dBot, dE)) - tv)], [X(dF), y0 - ft - t], [X(fr), y0 - ft - t]], true, { hatch: 'AR-CONC' }));
  // bậc xây gạch: tam giác giữa mặt bản và bậc kết cấu
  for (let i = 0; i < nn - 1; i++) { const a = i * b + fr, yt = y0 + (i + 1) * h - ft; o.push(P([[X(a), y0 + i * h - ft], [X(a), yt], [X(a + b), yt]], true, { hatch: 'ANSI31' })); }
  // lớp ốp: răng cưa hoàn thiện ra ngoài, răng cưa kết cấu vào trong
  const out = saw(x0, y0, dx, nn, b, h), inn = [[X(fr), y0]];
  for (let i = 0; i < nn; i++) { const a = i * b + fr, yt = y0 + (i + 1) * h - ft; inn.push([X(a), yt]); if (i < nn - 1) inn.push([X(a + b), yt]); }
  o.push(P([...out, [X(dE), Ht], [X(dE), Ht - ft], ...inn.reverse()], true));
  return { dE, Ht };
}
function secGeo(c, s, u) {
  const { b, h } = c, o = [], ft = Math.max(0, s.ft), fr = Math.max(0, s.fr);
  if (s.ki === 'tc') { // tam cấp: lót bê tông 100, thân xây gạch, ốp mặt bậc và cổ bậc, lấn lên sảnh 300
    const dE = c.run + 300, X = (d) => d, inn = [[fr, 0]];
    for (let i = 0; i < c.n; i++) { const a = i * b + fr, yt = (i + 1) * h - ft; inn.push([a, yt]); if (i < c.n - 1) inn.push([a + b, yt]); }
    o.push(P([[X(fr), -ft - 100], [X(dE), -ft - 100], [X(dE), -ft], [X(fr), -ft]], true, { hatch: 'AR-CONC' }));
    o.push(P([[fr, -ft], ...inn.slice(1), [dE, c.H - ft], [dE, -ft]], true, { hatch: 'ANSI31' }));
    o.push(P([...saw(0, 0, 1, c.n, b, h), [dE, c.H], [dE, c.H - ft], ...inn.reverse()], true));
    return o;
  }
  if (s.ki === 'i') { flightD(o, 0, 0, 1, c.n, c, s, (c.n - 1) * b + 300); return o; }
  const H1 = c.n1 * h, r1 = c.run1, tv = Math.max(40, s.t || 120) * Math.hypot(b, h) / b, t = Math.max(40, s.t || 120);
  flightD(o, 0, 0, 1, c.n1, c, s, r1 + (s.ki === 'u' ? c.lp : c.w));
  if (s.ki === 'u') {
    if (c.n2 > 0) { // vế 2 nhìn thấy: mặt hoàn thiện + mặt dưới bản
      const xe = r1 - c.run2; o.push(P(saw(r1, H1, -1, c.n2, b, h), false));
      const bot = (x) => H1 - ft + (r1 + fr - x) * h / b - tv, xa = r1 + fr - (tv - t) * b / h;
      o.push(L(xa, H1 - ft - t, xe, bot(xe)), L(xe, bot(xe), xe, c.H - h));
    }
    return o;
  }
  // chữ L: vế 2 đi ngang hướng nhìn, thấy các cổ bậc thành vạch ngang
  const w = c.w;
  if (c.n2 > 0) { o.push(P([[r1, H1], [r1, c.H], [r1 + w, c.H], [r1 + w, H1]], false)); for (let j = 1; j < c.n2; j++) o.push(L(r1, H1 + j * h, r1 + w, H1 + j * h)); }
  return o;
}
// điểm mốc cố định (số điểm không đổi khi chia lại bậc) để dim liên kết chạy theo
export function stAnchorsLocal(e) {
  const c = stCalc(e.st), s = c.s, hw = c.w / 2;
  if (s.v === 'mc') {
    if (s.ki === 'tc') return [[0, 0], [c.run, c.H], [c.run, 0]];
    if (s.ki === 'i') return [[0, 0], [c.run, c.H]];
    const H1 = c.n1 * c.h;
    if (s.ki === 'u') return [[0, 0], [c.run1, H1], [c.run1 + c.lp, H1], [c.run1 - c.run2, c.H]];
    return [[0, 0], [c.run1, H1], [c.run1 + c.w, H1], [c.run1 + c.w, c.H]];
  }
  if (s.ki === 'tc' || s.ki === 'i') return [[-hw, 0], [0, 0], [hw, 0], [-hw, c.run], [0, c.run], [hw, c.run]];
  if (s.ki === 'l') { const yt = c.run1 + c.w, xe = hw + c.run2; return [[-hw, 0], [0, 0], [hw, 0], [-hw, c.run1], [hw, c.run1], [-hw, yt], [xe, c.run1], [xe, yt]]; }
  const x2 = hw + c.g, xR = x2 + c.w, yt = c.run1 + c.lp, yb = c.run1 - c.run2;
  return [[-hw, 0], [0, 0], [hw, 0], [-hw, c.run1], [hw, c.run1], [-hw, yt], [xR, yt], [x2, c.run1], [xR, c.run1], [x2, yb], [xR, yb]];
}
// toạ độ riêng ↔ toạ độ bản vẽ
export function stToW(e, q) { let x = q[0], y = q[1]; if (e.mx === -1) x = -x; const a = e.a || 0, c = Math.cos(a), s = Math.sin(a); return [e.p[0] + x * c - y * s, e.p[1] + x * s + y * c]; }
export function stToL(e, p) { const a = e.a || 0, c = Math.cos(a), s = Math.sin(a), dx = p[0] - e.p[0], dy = p[1] - e.p[1]; let x = dx * c + dy * s; const y = -dx * s + dy * c; if (e.mx === -1) x = -x; return [x, y]; }
export const stAnchors = (e) => stAnchorsLocal(e).map((q) => stToW(e, q));
// lưu gọn vào DXF (XDATA của INSERT)
const KEYS = ['ki', 'v', 'H', 'b', 'w', 'nf', 'hw', 'n1', 'lp', 'g', 't', 'ft', 'fr', 'z0', 'cut'];
export function stPack(e) { const s = stFull(e.st), o = {}; for (const k of KEYS) if (s[k] != null) o[k] = typeof s[k] === 'boolean' ? (s[k] ? 1 : 0) : s[k]; o.mx = e.mx === -1 ? 1 : 0; o.u = e.u; o.th = e.th; return 'THANG:' + JSON.stringify(o); }
export function stUnpack(str) {
  if (!/^THANG:/.test(str || '')) return null;
  try { const o = JSON.parse(str.slice(6)); if (!ST_DEF[o.ki]) return null; const { mx, u, th, ...st } = o; st.cut = !!st.cut; return { st, mx: mx ? -1 : 1, u, th }; } catch { return null; }
}
