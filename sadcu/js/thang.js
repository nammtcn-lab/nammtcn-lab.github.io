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
  return { v: 'mb', ar: 'd', dn: 0, nf: 0, hw: 0, n1: 0, t: ki === 'tc' ? 0 : 100, op: 'g', ft: 30, fr: 15, fv: 15, nose: 15, z0: null, cut: ki !== 'tc', lp: ST_DEF[ki].lp || ST_DEF[ki].w, g: 100, ...ST_DEF[ki], ...(st || {}), ki };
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
// đường đi lên: chấm ở đầu, mũi tên đặc ở cuối; ar = 'r' là đầu tam giác rỗng như 5D (không chấm). Xuống (dn) thì đi ngược lại
function arrow(pts, u, ar) {
  const out = [], n = pts.length; if (n < 2) return out;
  const rz = ar === 'r', a = pts[n - 2], b = pts[n - 1], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1, ux = dx / l, uy = dy / l, AL = rz ? 3.6 * u : 3 * u, AW = rz ? 1.3 * u : 0.9 * u;
  const bx = b[0] - ux * Math.min(AL, l * 0.8), by = b[1] - uy * Math.min(AL, l * 0.8);
  out.push(P([...pts.slice(0, -1), [bx, by]], false, { m: 1 }));
  out.push(P([b, [bx - uy * AW, by + ux * AW], [bx + uy * AW, by - ux * AW]], true, rz ? { m: 1 } : { m: 1, sf: 1, hatch: 'SOLID' }));
  if (rz) return out;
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
  const lab = (x, y) => ({ t: 'text', p: [x, y], h: th, a: 0, s: s.dn ? 'XUỐNG' : 'LÊN', at: 'ml' });
  const way = (pts) => { // đường đi + chữ: lên thì chữ cạnh đầu dưới, xuống thì mũi tên chỉ xuống, chữ cạnh đầu trên
    if (!s.dn) return [...arrow(pts, u, s.ar), lab(pts[0][0] + 1.4 * u, pts[0][1])];
    const q = pts.slice().reverse(), [x, y] = q[0], [x1, y1] = q[1], v = Math.abs(x1 - x) < 1e-6;
    return [...arrow(q, u, s.ar), v ? lab(x + 1.4 * u, y) : { ...lab(x, y + 1.2 * u), at: x1 > x ? 'bl' : 'br' }];
  };
  const s0 = Math.min(b * 0.5, Math.max(b * 0.25, 2 * u));
  const cutK = (nn) => { if (!s.cut || nn < 3) return -1; const k = Math.ceil(1200 / c.h); return k >= 1 && k < nn - 0 ? k : -1; };
  if (s.ki === 'tc' || s.ki === 'i') {
    const run = c.run;
    for (let i = 0; i < c.n; i++) o.push(L(-hw, i * b, hw, i * b));
    if (run > 0) o.push(L(-hw, 0, -hw, run), L(hw, 0, hw, run));
    const k = s.ki === 'i' ? cutK(c.n) : -1; if (k > 0) o.push(cutLine(-hw, hw, (k - 0.5) * b, u));
    const y1 = run > 0 ? run - Math.min(b * 0.3, 1.5 * u) : 4 * u;
    o.push(...way([[0, s0], [0, Math.max(y1, s0 + 3.5 * u)]]));
    return o;
  }
  if (s.ki === 'l') {
    for (let i = 0; i < n1; i++) o.push(L(-hw, i * b, hw, i * b));
    const yt = run1 + w, xs = hw;
    for (let j = 0; j < n2; j++) o.push(L(xs + j * b, run1, xs + j * b, yt));
    o.push(L(-hw, 0, -hw, yt), L(-hw, yt, xs + run2, yt), L(hw, 0, hw, run1), L(hw, run1, xs + run2, run1));
    const k = cutK(n1); if (k > 0) o.push(cutLine(-hw, hw, (k - 0.5) * b, u));
    const ym = run1 + hw, xe = xs + Math.max(run2 - Math.min(b * 0.3, 1.5 * u), 3 * u);
    o.push(...way([[0, s0], [0, ym], [xe, ym]]));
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
  o.push(...way([[0, s0], [0, ym], [xc, ym], [xc, Math.min(ye, run1 - 3 * u)]]));
  return o;
}
// răng cưa bậc từ (x0, y0), đi theo hướng dx (1 hoặc -1), nn cổ bậc
const saw = (x0, y0, dx, nn, b, h) => { const p = [[x0, y0]]; for (let i = 0; i < nn; i++) { const x = x0 + dx * i * b, y = y0 + (i + 1) * h; p.push([x, y]); if (i < nn - 1) p.push([x + dx * b, y]); } return p; };
// mặt cắt chi tiết theo mẫu bậc thang điển hình Nam gửi (12/12/2026): mặt bậc ốp dày ft có mũi bậc bo nhô ra nose,
// cổ bậc ốp dày fr, lớp vữa trát fv dưới lớp ốp, bậc xây gạch, bản thang BTCT dày t, đáy thang trát vữa fv.
// Răng cưa ngoài cùng là mặt hoàn thiện đúng cao bậc h, rộng bậc b (mép cổ bậc).
// kiểu ốp mặt bậc (Nam 12/12/2026): g = tấm ốp 30 mũi bo tròn cả đầu; dv = đá tự nhiên 20 mũi mài vát 5; dr = đá tự nhiên 20 mũi mài tròn R5
export const ST_OP = [['g', 'Ốp mũi bo', { ft: 30, fr: 15 }], ['dv', 'Đá 20 vát', { ft: 20, fr: 20 }], ['dr', 'Đá 20 R5', { ft: 20, fr: 20 }]];
const lay = (s) => ({ op: s.op || 'g', ft: Math.max(0, s.ft), fr: Math.max(0, s.fr), fv: Math.max(0, s.fv), nose: Math.max(0, s.nose) });
// các lớp hoàn thiện của một vế: ốp mặt bậc (mũi bo), ốp cổ bậc, vữa trát. dE: mép xa của chiếu nghỉ / sàn trên (tính từ chân vế)
// lớp ốp đá / tấm ốp mặt bậc, cổ bậc có hatch gạch chéo dày cho nổi bật (Nam chốt 18/12/2026)
const DA = { hatch: 'ANSI37', hs: 0.3 };
function finishes(o, x0, y0, dx, nn, b, h, s, dE) {
  const { op, ft, fr, fv, nose } = lay(s), X = (d) => x0 + dx * d, Ht = y0 + nn * h;
  const tread = (d0, d1, yt) => { // tấm ốp mặt bậc, đầu mũi bo tròn bán kính ft/2
    if (ft <= 0) return; const xf = d0 - nose, yb = yt - ft;
    let v;
    if (op === 'g') { const r = ft / 2; v = [[X(xf + r), yt, dx, 0], [X(xf + r), yb, 0, 0]]; } // mũi bo nửa tròn
    else { const c = Math.min(5, ft / 3), k = op === 'dr' ? dx * Math.tan(Math.PI / 8) : 0; // mài vát 5 hoặc mài tròn R5 hai cạnh mũi
      v = [[X(xf + c), yt, k, 0], [X(xf), yt - c, 0, 0], [X(xf), yb + c, k, 0], [X(xf + c), yb, 0, 0]]; }
    o.push({ t: 'pl', cl: true, v: [[X(d1), yt, 0, 0], ...v, [X(d1), yb, 0, 0]], ...DA });
  };
  for (let i = 0; i < nn; i++) {
    const yt = y0 + (i + 1) * h, yb = y0 + i * h;
    if (fr > 0) o.push(P([[X(i * b), yb], [X(i * b), yt - ft], [X(i * b + fr), yt - ft], [X(i * b + fr), yb]], true, DA)); // ốp cổ bậc
    tread(i * b, i < nn - 1 ? (i + 1) * b + fr : dE, yt);
  }
  if (fv > 0) { // vữa trát dưới lớp ốp
    const a = [[X(fr), y0]], q = [[X(fr + fv), y0]];
    for (let i = 0; i < nn; i++) {
      const yt = y0 + (i + 1) * h; a.push([X(i * b + fr), yt - ft]); q.push([X(i * b + fr + fv), yt - ft - fv]);
      if (i < nn - 1) { a.push([X((i + 1) * b + fr), yt - ft]); q.push([X((i + 1) * b + fr + fv), yt - ft - fv]); }
    }
    o.push(P([...a, [X(dE), Ht - ft], [X(dE), Ht - ft - fv], ...q.reverse()], true, { hatch: 'AR-SAND' }));
  }
  return { ft: ft + fv, fr: fr + fv, Ht }; // mặt kết cấu (xây, bê tông) lùi vào chừng này
}
function flightD(o, x0, y0, dx, nn, c, s, dEnd) {
  const { b, h } = c, t = Math.max(40, s.t || 100), cs = Math.hypot(b, h) / b, tv = t * cs, fvv = lay(s).fv * cs;
  const X = (d) => x0 + dx * d, dE0 = Math.max(dEnd, (nn - 1) * b + 50);
  const F = finishes(o, x0, y0, dx, nn, b, h, s, dE0), ft = F.ft, fr = F.fr, Ht = F.Ht, dE = Math.max(dE0, (nn - 1) * b + fr + 50);
  const T = (d) => y0 - ft + (d - fr) * h / b; // mặt trên bản (qua các góc trong của bậc xây)
  const dBot = fr + (Ht - y0 - t + tv) * b / h, dF = fr + (tv - t) * b / h, d6 = Math.min(dBot, dE);
  const p6 = [X(d6), Math.min(Ht - ft - t, T(d6) - tv)], p7 = [X(dF), y0 - ft - t];
  o.push(P([[X(fr), y0 - ft], [X((nn - 1) * b + fr), T((nn - 1) * b + fr)], [X((nn - 1) * b + fr), Ht - ft], [X(dE), Ht - ft], [X(dE), Ht - ft - t], p6, p7, [X(fr), y0 - ft - t]], true, { hatch: 'AR-CONC' }));
  for (let i = 0; i < nn - 1; i++) { const a = i * b + fr, yt = y0 + (i + 1) * h - ft; o.push(P([[X(a), y0 + i * h - ft], [X(a), yt], [X(a + b), yt]], true, { hatch: 'ANSI31' })); } // bậc xây gạch
  if (fvv > 0) { // trát đáy thang, đáy chiếu nghỉ
    o.push(P([p7, p6, [p6[0], p6[1] - fvv], [p7[0], p7[1] - fvv]], true, { hatch: 'AR-SAND' }));
    if (d6 < dE - 1) o.push(P([p6, [X(dE), Ht - ft - t], [X(dE), Ht - ft - t - lay(s).fv], [p6[0], p6[1] - lay(s).fv]], true, { hatch: 'AR-SAND' }));
  }
  return { dE, Ht };
}
function secGeo(c, s, u) {
  const { b, h } = c, o = [], ft = lay(s).ft + lay(s).fv, fr = lay(s).fr + lay(s).fv;
  if (s.ki === 'tc') { // tam cấp: lót bê tông 100, thân xây gạch, vữa trát, ốp mặt bậc (mũi bo) và cổ bậc, lấn lên sảnh 300
    const dE = c.run + 300, F = finishes(o, 0, 0, 1, c.n, b, h, s, dE), inn = [];
    for (let i = 0; i < c.n; i++) { const a = i * b + F.fr, yt = (i + 1) * h - F.ft; inn.push([a, yt]); if (i < c.n - 1) inn.push([a + b, yt]); }
    o.push(P([[F.fr, -F.ft - 100], [dE, -F.ft - 100], [dE, -F.ft], [F.fr, -F.ft]], true, { hatch: 'AR-CONC' }));
    o.push(P([[F.fr, -F.ft], ...inn, [dE, c.H - F.ft], [dE, -F.ft]], true, { hatch: 'ANSI31' }));
    return o;
  }
  if (s.ki === 'i') { flightD(o, 0, 0, 1, c.n, c, s, (c.n - 1) * b + 300); return o; }
  const H1 = c.n1 * h, r1 = c.run1, tv = Math.max(40, s.t || 100) * Math.hypot(b, h) / b, t = Math.max(40, s.t || 100);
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
const KEYS = ['ki', 'v', 'ar', 'dn', 'H', 'b', 'w', 'nf', 'hw', 'n1', 'lp', 'g', 't', 'ft', 'fr', 'fv', 'nose', 'z0', 'cut', 'op', 'vm', 'vc'];
export function stPack(e) { const s = stFull(e.st), o = {}; for (const k of KEYS) if (s[k] != null) o[k] = typeof s[k] === 'boolean' ? (s[k] ? 1 : 0) : s[k]; o.mx = e.mx === -1 ? 1 : 0; o.u = e.u; o.th = e.th; return 'THANG:' + JSON.stringify(o); }
export function stUnpack(str) {
  if (!/^THANG:/.test(str || '')) return null;
  try { const o = JSON.parse(str.slice(6)); if (!ST_DEF[o.ki]) return null; const { mx, u, th, ...st } = o; st.cut = !!st.cut; return { st, mx: mx ? -1 : 1, u, th }; } catch { return null; }
}
