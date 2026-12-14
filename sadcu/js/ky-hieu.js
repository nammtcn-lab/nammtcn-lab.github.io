// Bộ ký hiệu bản vẽ (theo mẫu ký hiệu Nam gửi): cao độ, trục, mũi tên, tag, ký hiệu mặt cắt / chi tiết, khung tên…
// u = 1 mm giấy theo tỷ lệ bản vẽ (block tự to nhỏ theo 1/50, 1/100…). Chữ sửa được: e.s, nhiều chữ cách nhau bằng "|".
// Kid có sf = tô đặc bằng màu nét (xuất DXF là HATCH SOLID); text có b = chữ đậm.
import { cloudVerts } from './hinh.js';
const TAU = Math.PI * 2;
const L = (x0, y0, x1, y1, lt) => ({ t: 'line', a: [x0, y0], b: [x1, y1], ...(lt ? { lt } : {}) });
const C = (x, y, r) => ({ t: 'circle', c: [x, y], r });
const P = (pts, cl = true, f) => ({ t: 'pl', v: pts.map(([x, y]) => [x, y, 0, 0]), cl, ...(f ? { sf: 1, hatch: 'SOLID' } : {}) });
const Rc = (x0, y0, x1, y1, f, r = 0) => ({ t: 'rect', o: [Math.min(x0, x1), Math.min(y0, y1)], w: Math.abs(x1 - x0), h: Math.abs(y1 - y0), a: 0, k: 0, r, ...(f ? { sf: 1, hatch: 'SOLID' } : {}) });
const T = (x, y, h, s, at, b) => ({ t: 'text', p: [x, y], h, a: 0, s, at, ...(b ? { b: 1 } : {}) });
const arc = (cx, cy, r, a0, a1, n = 10) => Array.from({ length: n + 1 }, (_, i) => { const t = a0 + (a1 - a0) * i / n; return [cx + r * Math.cos(t), cy + r * Math.sin(t)]; });
const pie = (cx, cy, r, a0, a1) => P([[cx, cy], ...arc(cx, cy, r, a0, a1)], true, true);
const poly = (n, r, a0 = Math.PI / 2, cx = 0, cy = 0) => Array.from({ length: n }, (_, i) => [cx + r * Math.cos(a0 + i * TAU / n), cy + r * Math.sin(a0 + i * TAU / n)]);
const S = (e, k) => { const d = DEF[k] || ''; const v = (e.s != null ? String(e.s) : d).split('|'), dv = d.split('|'); return dv.map((x, i) => v[i] != null ? v[i] : x); };
// mốc cao độ: tròn có 2 góc tô đen
const moc = (x, y, r) => [C(x, y, r), pie(x, y, r, 0, Math.PI / 2), pie(x, y, r, Math.PI, Math.PI * 1.5)];
// bong bóng chia đôi: chữ trên / chữ dưới
const bub2 = (x, y, r, a, b, u) => [C(x, y, r), L(x - r, y, x + r, y), T(x, y + r * 0.42, 2.6 * u, a, 'mc'), T(x, y - r * 0.45, 2 * u, b, 'mc')];
// tam giác 45° tiếp tuyến vòng tròn bán kính r (đỉnh trên); tô phần nằm ngoài vòng
const tp = (r, t) => [r * Math.cos(t), r * Math.sin(t)], Q4 = Math.PI / 4;
const giot = (r, f) => f ? P([tp(r, 3 * Q4), [0, Math.SQRT2 * r], tp(r, Q4), ...arc(0, 0, r, Q4, 3 * Q4, 8)], true, true) : P([tp(r, 3 * Q4), [0, Math.SQRT2 * r], tp(r, Q4)], false);
const lineTo = (R, ang, k = Q4 * 0.62) => [tp(R / Math.cos(Q4 - k), ang - k), tp(Math.SQRT2 * R, ang), tp(R / Math.cos(Q4 - k), ang + k)]; // mũi chỉ hướng: 2 cạnh tiếp tuyến vòng R, cắt ngắn ở ±k
const goc = (r) => { const q = Math.SQRT2 * r; return [P([[-q, 0], tp(r, 3 * Q4), ...arc(0, 0, r, 3 * Q4, Math.PI, 6)], true, true), P([[q, 0], ...arc(0, 0, r, 0, Q4, 6)], true, true)]; };

export const DEF = {
  'cao-do-tang': 'LEVEL 1|±0.000', 'cote-ffl': 'FFL|±0.000', 'cote-fcl': 'FCL', 'cao-do-tran': '300', 'cao-do-moc': '±0.000',
  'truc-doc': '1', 'truc-ngang': 'A', 'bong-truc': '1', 'cl': '', 'ghi-chu-vung': 'Notes',
  'tag-tron': '01', 'tag-so': '1', 'tag-luc-giac': '01', 'tag-ghim': '01', 'tag-thoi': '01', 'tag-vuong': '01', 'tag-tam-giac': '01', 'tag-vien': '01', 'tag-luc-dai': '01', 'tag-bo-goc': '01', 'tag-rev': '1',
  'mc-mui': 'A|A.XX', 'mc-bon-huong': 'A.XX|1|2|3|4', 'mc-tron': 'A|A.XX', 'mc-co': '1', 'mc-tam-giac': '1|A.XX', 'mc-goc-trai': 'A|A.XX', 'mc-goc-phai': 'A|A.XX', 'mc-typ': '1|A.XX', 'mc-co-2': '1',
  'ten-trang': 'A|PAGE NAME 1|SCALE: 1/100', 'ten-chi-tiet': '1|A.69|DETAIL 1|NAME OF DETAIL', 'ten-ban-ve': 'DRAWING TITLE|MAIN TITLE', 'o-phong': 'ROOM|101|69.96',
  'ct-khung': '1|-', 'huong-doc': 'LÊN',
};
// callout trích chi tiết: bán kính bo góc của khung (kiểu 'b'), dùng chung cho khung trên bản gốc và bản trích
export const ctR = (ct) => ct && ct.sh === 'b' ? Math.min(ct.w, ct.h) * 0.15 : 0;

export const KY_HIEU = {
  // thước tỷ lệ 0 – 5 – 10 m, kích thước thật (đo được trên bản vẽ)
  'thuoc-tl': (w, d, e) => { const u = e.u, h = 1.6 * u, o = [Rc(0, 0, 10000, -h)]; for (let i = 0; i < 5; i++) o.push(Rc(i * 1000, i % 2 ? -h / 2 : 0, (i + 1) * 1000, i % 2 ? -h : -h / 2, true)); o.push(Rc(5000, 0, 10000, -h, true)); for (const [x, s] of [[0, '0'], [5000, '5'], [10000, '10']]) o.push(T(x, 1.2 * u, 3 * u, s, 'bc', 1)); return o; },
  'la-ban': (w, d, e) => { const u = e.u, r = 11 * u; return [C(0, 0, r), L(-r, 0, r, 0), L(0, -r, 0, 0), Rc(-0.9 * u, 0, 0.9 * u, r, true), T(4.4 * u, 3 * u, 5 * u, 'N', 'mc', 1)]; },
  'moc-cao-do': (w, d, e) => moc(0, 0, 2.2 * e.u),
  'cao-do-tang': (w, d, e) => { const u = e.u, [a, b] = S(e, 'cao-do-tang'); return [...moc(0, 0, 1.4 * u), L(-2.2 * u, 0, 2.2 * u, 0), L(0, -2.2 * u, 0, 2.2 * u), L(2.6 * u, 0, 30 * u, 0, 'dash'), T(2.6 * u, 1.2 * u, 2.2 * u, a, 'bl', 1), T(2.6 * u, -1.2 * u, 2 * u, b, 'tl')]; },
  'cote-ffl': (w, d, e) => { const u = e.u, [a, b] = S(e, 'cote-ffl'); return [P([[0, 0], [-1.6 * u, 2.4 * u], [1.6 * u, 2.4 * u]]), L(-1.6 * u, 0, 28 * u, 0, 'dash'), T(-1.6 * u, 3.4 * u, 2 * u, a, 'bl', 1), T(4.5 * u, 3.4 * u, 2 * u, b, 'bl')]; },
  'cote-fcl': (w, d, e) => { const u = e.u, [a] = S(e, 'cote-fcl'); return [L(-2.4 * u, 0, 2.4 * u, 0), P([[0, 0], [-1.6 * u, -2.4 * u], [1.6 * u, -2.4 * u]]), T(0, -3.4 * u, 2 * u, a, 'tc', 1)]; },
  'cao-do-tran': (w, d, e) => { const u = e.u, [a] = S(e, 'cao-do-tran'), r = 1.6 * u; return [L(-r * 1.6, 0, r * 2, 0), P([...arc(0, 0, r, Math.PI, TAU)], true, true), T(r * 1.4, 0.8 * u, 2.2 * u, a, 'bl')]; },
  'cao-do-moc': (w, d, e) => { const u = e.u, [a] = S(e, 'cao-do-moc'); return [...moc(0, 0, 1.8 * u), T(3 * u, 0, 2.2 * u, a, 'ml')]; },
  'truc-doc': (w, d, e) => { const u = e.u, [a] = S(e, 'truc-doc'), r = 4.5 * u; return [C(0, 0, r), T(0, 0, 3.4 * u, a, 'mc'), L(0, -r, 0, -r - 40 * u, 'center')]; },
  'bong-truc': (w, d, e) => { const u = e.u, [a] = S(e, 'bong-truc'), r = 4.5 * u; return [C(0, 0, r), T(0, 0, (a.length > 2 ? 2.6 : 3.4) * u, a, 'mc')]; }, // bóng số của lưới trục (lệnh Lưới trục)
  'truc-ngang': (w, d, e) => { const u = e.u, [a] = S(e, 'truc-ngang'), r = 4.5 * u; return [C(0, 0, r), T(0, 0, 3.4 * u, a, 'mc'), L(-r, 0, -r - 40 * u, 0, 'center')]; },
  'chi-huong': (w, d, e) => { const u = e.u; return [P([[0, 0], [-2.4 * u, 2.6 * u], [2.4 * u, 2.6 * u]], true, true)]; },
  'cl': (w, d, e) => { const u = e.u; return [T(-0.6 * u, 0.4 * u, 6 * u, 'C', 'mc', 1), T(0.9 * u, -0.8 * u, 6 * u, 'L', 'mc', 1), L(0, 5 * u, 0, 22 * u, 'center'), L(0, -5 * u, 0, -22 * u, 'center')]; },
  'net-gay': (w, d, e) => { const u = e.u; return [P([[-20 * u, 0], [-1.2 * u, 0], [-0.4 * u, 1.6 * u], [0.4 * u, -1.6 * u], [1.2 * u, 0], [20 * u, 0]], false)]; },
  'mat-dat': (w, d, e) => { const u = e.u, o = [L(-16 * u, 0, 16 * u, 0), P([[6 * u, 0], [4.4 * u, 2.4 * u], [7.6 * u, 2.4 * u]]), L(6 * u, 2.4 * u, 6 * u, 3.6 * u)]; for (let x = -15 * u; x < 16 * u; x += 1.6 * u) o.push(L(x, 0, Math.max(x - 3 * u, -16 * u), x - 3 * u < -16 * u ? -(x + 16 * u) : -3 * u)); return o; },
  'mui-ten': (w, d, e) => { const u = e.u; return [L(0, 0, 24 * u, 0), P([[0, 0], [2.8 * u, 0.9 * u], [2.8 * u, -0.9 * u]], true, true)]; },
  'mui-ten-cham': (w, d, e) => { const u = e.u; return [L(0, 0, 24 * u, 0), P([[24 * u, 0], [21.2 * u, 0.9 * u], [21.2 * u, -0.9 * u]], true, true), P(arc(0, 0, 0.5 * u, 0, TAU, 12), true, true)]; },
  'mui-ten-2': (w, d, e) => { const u = e.u; return [L(0, 0, 24 * u, 0), P([[0, 0], [2.8 * u, 0.9 * u], [2.8 * u, -0.9 * u]], true, true), P([[24 * u, 0], [21.2 * u, 0.9 * u], [21.2 * u, -0.9 * u]], true, true)]; },
  'cham-cham': (w, d, e) => { const u = e.u; return [L(0, 0, 24 * u, 0), P(arc(0, 0, 0.5 * u, 0, TAU, 12), true, true), P(arc(24 * u, 0, 0.5 * u, 0, TAU, 12), true, true)]; },
  // mũi tên hướng đi bậc thang, chiều dốc (ram dốc, sàn thoát nước, mái): đường thẳng từ gốc (0, 0) dài e.hd.l theo +X, đầu tam giác rỗng như 5D
  // (e.hd.f = 1 là tô đặc), chữ LÊN / XUỐNG / i=2% (e.s) đứng giữa thân phía trên, luôn đọc xuôi
  'huong-doc': (w, d, e) => {
    const u = e.u || 10, hd = e.hd || { l: 30 * u }, l = Math.max(hd.l || 30 * u, 3 * u), th = e.th || 2.5 * u, AL = Math.min(3.6 * u, l * 0.45), AW = 1.3 * u;
    const o = [L(0, 0, l - AL, 0), P([[l, 0], [l - AL, AW], [l - AL, -AW]], true, !!hd.f)];
    const [s] = S(e, 'huong-doc');
    if (s) {
      const A = (((e.a || 0) + (e.mx === -1 ? Math.PI : 0)) % TAU + TAU) % TAU, c = Math.cos(A), flip = c < -1e-6 || (Math.abs(c) <= 1e-6 && Math.sin(A) < 0);
      const x = (l - AL) / 2, y = Math.max(0.9 * u, th * 0.35);
      o.push(flip ? { ...T(x, -y, th, s, 'bc'), a: Math.PI } : T(x, y, th, s, 'bc')); // mũi tên chỉ sang trái, xuống: lật chữ sang phía kia cho vẫn nằm trên nét, đọc xuôi
    }
    return o;
  },
  'ucs': (w, d, e) => { const u = e.u; return [C(0, 0, 1.2 * u), L(0, 1.2 * u, 0, 8 * u), P([[0, 9.4 * u], [-0.8 * u, 7 * u], [0.8 * u, 7 * u]], true, true), L(1.2 * u, 0, 8 * u, 0), P([[9.4 * u, 0], [7 * u, 0.8 * u], [7 * u, -0.8 * u]], true, true)]; },
  'ghi-chu-vung': (w, d, e) => { const u = e.u, [a] = S(e, 'ghi-chu-vung'); return [{ ...Rc(-6 * u, -5 * u, 6 * u, 5 * u, false, 2 * u), lt: 'dash' }, L(6 * u, 0, 16 * u, 0), P([[6 * u, 0], [8.4 * u, 0.8 * u], [8.4 * u, -0.8 * u]], true, true), T(17 * u, 0, 2.2 * u, a, 'ml')]; },
  // tag
  // số tròn đánh dấu 1, 2, 3… (nút Số tròn trên thanh công cụ, giống Quick Note): vòng tròn, số to giữa vòng
  // sh: '' tròn, 'v' vuông bo góc (hợp chữ a, b, c), 'b' chữ nhật bo góc (hợp số nhiều chữ số; dài ra theo số chữ số). Tròn, vuông: số hàng chục, hàng trăm co chữ lại cho vừa trong khung
  'tag-so': (w, d, e) => {
    const u = e.u, s = S(e, 'tag-so')[0], n = Math.max(1, [...s].length), r = 3 * u, cw = 0.6; // cw: bề rộng một chữ số so với cao chữ
    if (e.sh === 'b') { const h = 2.9 * u, W = Math.max(2 * r, cw * h * n + 2.6 * u); return [Rc(-W / 2, -r, W / 2, r, false, 1.8 * u), T(0, 0.08 * h, h, s, 'mc')]; } // chữ số không có phần đuôi dưới: nhích lên cho cân giữa khung
    const room = e.sh === 'v' ? 3.9 * u : 3.3 * u, h = Math.min(3 * u, room / (cw * n)); // vùng chữ trong khung: vuông rộng hơn tròn
    return [e.sh === 'v' ? Rc(-r, -r, r, r, false, 1.5 * u) : C(0, 0, r), T(0, 0.08 * h, h, s, 'mc')];
  },
  'tag-tron': (w, d, e) => { const u = e.u; return [C(0, 0, 3.4 * u), T(0, 0, 2.2 * u, S(e, 'tag-tron')[0], 'mc')]; },
  'tag-luc-giac': (w, d, e) => { const u = e.u; return [P(poly(6, 3.6 * u, 0)), T(0, 0, 2.2 * u, S(e, 'tag-luc-giac')[0], 'mc')]; },
  'tag-ghim': (w, d, e) => { const u = e.u, r = 3.2 * u; return [P([[-r, r], [r, r], [r, -r * 0.5], [0, -r * 1.2], [-r, -r * 0.5]]), L(0, -r * 1.2, 0, -r * 3.6), T(0, r * 0.15, 2.2 * u, S(e, 'tag-ghim')[0], 'mc')]; },
  'tag-thoi': (w, d, e) => { const u = e.u, r = 4.2 * u; return [P(poly(4, r)), L(0, -r, 0, -r * 2.4), T(0, 0, 2.2 * u, S(e, 'tag-thoi')[0], 'mc')]; },
  'tag-vuong': (w, d, e) => { const u = e.u, r = 2.8 * u; return [Rc(-r, -r, r, r), T(0, 0, 2.2 * u, S(e, 'tag-vuong')[0], 'mc')]; },
  'tag-tam-giac': (w, d, e) => { const u = e.u, r = 4.4 * u; return [P(poly(3, r, -Math.PI / 2)), T(0, r * 0.18, 2 * u, S(e, 'tag-tam-giac')[0], 'mc')]; },
  'tag-vien': (w, d, e) => { const u = e.u; return [Rc(-4.6 * u, -2.6 * u, 4.6 * u, 2.6 * u, false, 2.6 * u), T(0, 0, 2.2 * u, S(e, 'tag-vien')[0], 'mc')]; },
  'tag-luc-dai': (w, d, e) => { const u = e.u, a = 4.8 * u, b = 2.4 * u, c = 2.6 * u; return [P([[-a, 0], [-a + b, c], [a - b, c], [a, 0], [a - b, -c], [-a + b, -c]]), T(0, 0, 2.2 * u, S(e, 'tag-luc-dai')[0], 'mc')]; },
  'tag-bo-goc': (w, d, e) => { const u = e.u; return [Rc(-3.4 * u, -3 * u, 3.4 * u, 3 * u, false, 1.4 * u), T(0, 0, 2.2 * u, S(e, 'tag-bo-goc')[0], 'mc')]; },
  'tag-rev': (w, d, e) => { const u = e.u, r = 3.6 * u; return [P(poly(3, r, Math.PI / 2)), T(0, -r * 0.12, 2.2 * u, S(e, 'tag-rev')[0], 'mc')]; }, // tam giác revision Δ1 (kèm đám mây ghi chú)
  'dam-may': (w, d, e) => { const u = e.u; return [{ t: 'pl', cl: true, v: cloudVerts({ b: [[-12 * u, -7 * u], [12 * u, -7 * u], [12 * u, 7 * u], [-12 * u, 7 * u]], cl: 1, L: 5 * u }) }]; }, // hình mẫu trong thư viện: chạm là vào lệnh Đám mây
  // ký hiệu mặt cắt / mặt đứng / chi tiết
  'mc-mui': (w, d, e) => { const u = e.u, r = 5 * u, [a, b] = S(e, 'mc-mui'), q = Math.SQRT2 * r; return [...bub2(0, 0, r, a, b, u), giot(r, true), ...goc(r), L(-q, 0, -r, 0), L(r, 0, q + 16 * u, 0)]; },
  'mc-bon-huong': (w, d, e) => { const u = e.u, r = 5 * u, R = 5.6 * u, [m, n1, n2, n3, n4] = S(e, 'mc-bon-huong'), o = [C(0, 0, r), T(0, 0, 2.2 * u, m, 'mc')];
    for (const [ang, s] of [[Math.PI / 2, n3], [0, n2], [-Math.PI / 2, n4], [Math.PI, n1]]) {
      const lab = tp(Math.SQRT2 * R + 2.4 * u, ang);
      o.push(P([...lineTo(R, ang), ...arc(0, 0, R, ang + Q4 * 0.62, ang - Q4 * 0.62, 8)], true, true), T(lab[0], lab[1], 2.6 * u, s, 'mc', 1));
    } return o; },
  'mc-tron': (w, d, e) => { const u = e.u, r = 5 * u, [a, b] = S(e, 'mc-tron'); return [...bub2(0, 0, r, a, b, u), L(r, 0, r + 16 * u, 0)]; },
  'mc-co': (w, d, e) => { const u = e.u, [a] = S(e, 'mc-co'); return [P([[0, 4 * u], [-8 * u, 0], [0, -4 * u]]), L(0, 6 * u, 0, -6 * u), T(-2.6 * u, 0, 2.2 * u, a, 'mc')]; },
  'mc-co-2': (w, d, e) => { const u = e.u, [a] = S(e, 'mc-co-2'); return [P([[0, 4 * u], [-8 * u, 0], [0, -4 * u]]), L(-8 * u, 0, -16 * u, 0), T(-2.6 * u, 0, 2.2 * u, a, 'mc')]; },
  'mc-tam-giac': (w, d, e) => { const u = e.u, r = 5 * u, [a, b] = S(e, 'mc-tam-giac'), q = Math.SQRT2 * r; return [...bub2(0, 0, r, a, b, u), P([[-q, 0], [0, q], [q, 0]], false), L(-q, 0, -r, 0), L(r, 0, q + 16 * u, 0)]; },
  'mc-goc-trai': (w, d, e) => { const u = e.u, r = 5 * u, [a, b] = S(e, 'mc-goc-trai'); return [...bub2(0, 0, r, a, b, u), giot(r, true)]; },
  'mc-goc-phai': (w, d, e) => { const u = e.u, r = 5 * u, [a, b] = S(e, 'mc-goc-phai'); return [...bub2(0, 0, r, a, b, u), giot(r, false)]; },
  'mc-typ': (w, d, e) => { const u = e.u, r = 5 * u, [a, b] = S(e, 'mc-typ'); return [T(-r - 1.4 * u, 0, 2 * u, 'TYP.', 'mr'), ...bub2(0, 0, r, a, b, u), L(r, 0, r + 16 * u, 0)]; },
  // khung tên
  'ten-trang': (w, d, e) => { const u = e.u, [a, b, c] = S(e, 'ten-trang'), r = 5 * u; return [C(0, 0, r), T(0, 0, 3.4 * u, a, 'mc'), T(r + 3 * u, 1.4 * u, 4 * u, b, 'bl', 1), L(r + 3 * u, 0, r + 50 * u, 0), T(r + 3 * u, -1.4 * u, 2.4 * u, c, 'tl')]; },
  'ten-chi-tiet': (w, d, e) => { const u = e.u, [a, b, c, n] = S(e, 'ten-chi-tiet'), r = 5 * u; return [...bub2(0, 0, r, a, b, u), T(r + 3 * u, 1.4 * u, 3.4 * u, c, 'bl', 1), L(r + 3 * u, 0, r + 40 * u, 0), T(r + 3 * u, -1.4 * u, 2.4 * u, n, 'tl')]; },
  'ten-ban-ve': (w, d, e) => { const u = e.u, [a, b] = S(e, 'ten-ban-ve'), W = 30 * u; return [Rc(-W, 0, W, 6 * u), Rc(-W, -16 * u, W, 0), T(0, 3 * u, 3 * u, a, 'mc', 1), T(0, -8 * u, 5 * u, b, 'mc', 1)]; },
  // callout trích chi tiết trên bản vẽ gốc: khung nét đứt (chữ nhật, bo góc, tròn) + nét dẫn + bóng số chi tiết / số tờ. e.ct = { w, h, sh: 'r' | 'b' | 'c', b: [x, y] tâm bóng so với tâm khung }
  'ct-khung': (w, d, e) => {
    const u = e.u, R = 5 * u, ct = e.ct || { w: 30 * u, h: 20 * u, sh: 'b', b: [27 * u, 17 * u] }, [a, b] = S(e, 'ct-khung'), hw = ct.w / 2, hh = ct.h / 2, rr = ctR(ct), o = [];
    o.push(ct.sh === 'c' ? { ...C(0, 0, hw), lt: 'dash' } : { ...Rc(-hw, -hh, hw, hh, false, rr), lt: 'dash' });
    const [bx, by] = ct.b || [hw + 2 * R, hh + 2 * R]; let q = null;
    if (ct.sh === 'c') { const l = Math.hypot(bx, by); if (l > hw) q = [bx * hw / l, by * hw / l]; }
    else if (Math.abs(bx) > hw || Math.abs(by) > hh) {
      q = [Math.max(-hw, Math.min(hw, bx)), Math.max(-hh, Math.min(hh, by))];
      const cx = Math.sign(q[0]) * (hw - rr), cy = Math.sign(q[1]) * (hh - rr);
      if (rr > 0 && Math.abs(q[0]) > hw - rr && Math.abs(q[1]) > hh - rr) { const v = [bx - cx, by - cy], l = Math.hypot(v[0], v[1]) || 1; q = [cx + v[0] / l * rr, cy + v[1] / l * rr]; }
    }
    if (q) { const l = Math.hypot(bx - q[0], by - q[1]); if (l > R) o.push(L(q[0], q[1], bx - (bx - q[0]) / l * R, by - (by - q[1]) / l * R)); }
    o.push(...bub2(bx, by, R, a, b, u)); return o;
  },
  'o-phong': (w, d, e) => { const u = e.u, [a, b, c] = S(e, 'o-phong'), W = e.ow || 9 * u, h = e.oh || 4.4 * u, f = Math.min(h / (4.4 * u), W / (9 * u) * 1.15); return [Rc(-W, -h, W, h), L(-W, 0, W, 0), L(0, -h, 0, 0), T(0, h / 2, 2.4 * u * f, a, 'mc', 1), T(-W / 2, -h / 2, 2.2 * u * f, b, 'mc'), T(W / 2, -h / 2, 2.2 * u * f, c, 'mc')]; }, // e.ow, e.oh: nửa rộng, nửa cao ô (kéo nút góc ô), chữ to nhỏ theo ô
};

export const KY_HIEU_LIST = [
  ['la-ban', 'La bàn'], ['thuoc-tl', 'Thước tỷ lệ 10 m'], ['moc-cao-do', 'Mốc cao độ'], ['cao-do-tang', 'Cao độ tầng'], ['cote-ffl', 'Cote sàn FFL'], ['cote-fcl', 'Cote trần FCL'],
  ['cao-do-tran', 'Cao độ trần'], ['cao-do-moc', 'Cao độ có mốc'], ['truc-doc', 'Trục đứng'], ['truc-ngang', 'Trục ngang'], ['chi-huong', 'Tam giác chỉ'], ['cl', 'Đường tâm CL'],
  ['net-gay', 'Nét gãy'], ['mat-dat', 'Mặt đất'], ['mui-ten', 'Mũi tên'], ['mui-ten-cham', 'Mũi tên chấm'], ['mui-ten-2', 'Mũi tên 2 đầu'], ['cham-cham', 'Hai đầu chấm'], ['huong-doc', 'Hướng lên, dốc'],
  ['ucs', 'Trục toạ độ'], ['ghi-chu-vung', 'Ghi chú vùng'],
  ['tag-tron', 'Tag tròn'], ['tag-so', 'Số tròn 1, 2, 3'], ['tag-luc-giac', 'Tag lục giác'], ['tag-ghim', 'Tag ghim'], ['tag-thoi', 'Tag thoi'], ['tag-vuong', 'Tag vuông'], ['tag-tam-giac', 'Tag tam giác'], ['tag-vien', 'Tag viên'], ['tag-luc-dai', 'Tag lục giác dài'], ['tag-bo-goc', 'Tag bo góc'], ['dam-may', 'Đám mây ghi chú'], ['tag-rev', 'Tam giác revision'],
  ['mc-mui', 'Mặt cắt mũi'], ['mc-bon-huong', 'Mặt đứng 4 hướng'], ['mc-tron', 'Ký hiệu chi tiết'], ['mc-co', 'Cờ mặt cắt'], ['mc-tam-giac', 'Mặt cắt tam giác'], ['mc-goc-trai', 'Hướng nhìn tô đặc'], ['mc-goc-phai', 'Hướng nhìn nét'], ['mc-typ', 'Chi tiết TYP.'], ['mc-co-2', 'Cờ mặt cắt 2'],
  ['ten-trang', 'Tên trang'], ['ten-chi-tiet', 'Tên chi tiết'], ['ct-khung', 'Callout chi tiết'], ['ten-ban-ve', 'Khung tên bản vẽ'], ['o-phong', 'Ô tên phòng'],
];
