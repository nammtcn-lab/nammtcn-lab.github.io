// Thư viện block của SADCU: đồ nội thất 2D và ký hiệu bản vẽ.
// Mỗi block là 1 đối tượng {t:'blk', k, p, a, mx, w, d, u, s, th}; hình vẽ sinh lại từ tham số,
// nên co kéo, xoay, lật, copy vẫn gọn như 1 đối tượng. Toạ độ mm, gốc ở tâm, trục Y hướng lên (phía lưng / tường).
import { transform } from './hinh.js';
import { TBT } from './thu-vien-tbt.js';
import { Rn } from './tbt-ve.js';
import { veDo } from './tbt-dong.js';
import { KY_HIEU, KY_HIEU_LIST, DEF as KH_DEF, ctR } from './ky-hieu.js';
import { CAD } from './thu-vien-cad.js';
import { stLocal } from './thang.js';
export { KH_DEF, ctR };

const H = Math.PI / 2;
const R = (x0, y0, x1, y1, r = 0) => ({ t: 'rect', o: [Math.min(x0, x1), Math.min(y0, y1)], w: Math.abs(x1 - x0), h: Math.abs(y1 - y0), a: 0, k: 0, r: Math.min(r, Math.abs(x1 - x0) / 2, Math.abs(y1 - y0) / 2) });
const L = (x0, y0, x1, y1) => ({ t: 'line', a: [x0, y0], b: [x1, y1] });
const C = (x, y, r) => ({ t: 'circle', c: [x, y], r });
const A = (x, y, r, a0, a1) => ({ t: 'arc', c: [x, y], r, a0, a1 });
const P = (pts, cl = true) => ({ t: 'pl', v: pts.map(([x, y]) => [x, y, 0, 0]), cl });
// tay nắm gạt 2 mặt cánh: cánh đứng từ x a→b, đầu tự do ở y = c; đế (hoa hồng) 35×45 sát mặt cánh, cần gạt 160×20 quay về phía bản lề
const tayNam = (a, b, c) => [R(b, c - 72, b + 45, c - 38), R(b + 45, c - 196, b + 65, c - 36), R(a - 45, c - 72, a, c - 38), R(a - 65, c - 196, a - 45, c - 36)];
// nét mảnh (chi tiết bên trong) / nét đứt
const M = (e, dash) => Object.assign(e, { m: 1 }, dash ? { lt: 'dash' } : {});
const T = (x, y, h, s, at) => ({ t: 'text', p: [x, y], h, a: 0, s, at });
// đặt nhóm hình con tại (x, y), xoay t (rad)
const at = (list, x, y, t = 0) => list.map((e) => { let n = t ? transform(e, 'rot', { c: [0, 0], t }) : e; return transform(n, 'move', { d: [x, y] }); });

// ---------- từng món ----------
function bed(w, d, n) {
  const out = [R(-w / 2, -d / 2, w / 2, d / 2), R(-w / 2, d / 2 - 60, w / 2, d / 2)];
  const g = 70, pw = (w - 2 * g - (n - 1) * g) / n, top = d / 2 - 60 - 70;
  for (let i = 0; i < n; i++) { const x = -w / 2 + g + i * (pw + g); out.push(R(x, top - 360, x + pw, top, 70)); }
  const yb = d / 2 - 620; out.push(L(-w / 2, yb, w / 2, yb), L(-w / 2, yb - 110, w / 2, yb - 110), L(w / 2 - 420, -d / 2, w / 2, -d / 2 + 420));
  return out;
}
function chair(w = 450, d = 450) { return [R(-w / 2, -d / 2, w / 2, d / 2, 40), R(-w / 2, d / 2 - 90, w / 2, d / 2, 30)]; }
function sofa(w, d) {
  const b = d * 0.25, ar = d * 0.18, out = [R(-w / 2, -d / 2, w / 2, d / 2, 40), R(-w / 2, d / 2 - b, w / 2, d / 2), R(-w / 2, -d / 2, -w / 2 + ar, d / 2 - b), R(w / 2 - ar, -d / 2, w / 2, d / 2 - b)];
  const n = Math.max(1, Math.round((w - 2 * ar) / 620));
  for (let i = 1; i < n; i++) { const x = -w / 2 + ar + (w - 2 * ar) * i / n; out.push(L(x, -d / 2 + 40, x, d / 2 - b)); }
  return out;
}
function diningSet(w, d, nx, ends) {
  const out = [R(-w / 2, -d / 2, w / 2, d / 2, 20)], cy = d / 2 + 225 - 120;
  for (let i = 0; i < nx; i++) { const x = -w / 2 + w * (i + 0.5) / nx; out.push(...at(chair(), x, cy), ...at(chair(), x, -cy, Math.PI)); }
  if (ends) { const cx = w / 2 + 225 - 120; out.push(...at(chair(), cx, 0, -H), ...at(chair(), -cx, 0, H)); }
  return out;
}

const GEO = {
  'giuong-doi': (w, d) => bed(w, d, 2),
  'giuong-don': (w, d) => bed(w, d, 1),
  'tu-ao': (w, d) => { const o = [R(-w / 2, -d / 2, w / 2, d / 2), L(-w / 2 + 40, 0, w / 2 - 40, 0), L(-w / 2, -d / 2 + 30, w / 2, -d / 2 + 30)]; for (let x = -w / 2 + 110; x < w / 2 - 60; x += 130) o.push(L(x - 45, -d * 0.3, x + 45, d * 0.3)); return o; },
  'tab': (w, d) => { const r = Math.min(w, d) * 0.26; return [R(-w / 2, -d / 2, w / 2, d / 2, 20), C(0, 0, r), L(-r * 1.3, 0, r * 1.3, 0), L(0, -r * 1.3, 0, r * 1.3)]; },
  'ban-trang-diem': (w, d) => [R(-w / 2, -d / 2, w / 2, d / 2, 20), R(-w * 0.32, d / 2 - 30, w * 0.32, d / 2), C(0, -d / 2 - 200, 170)],
  'sofa-3': sofa, 'sofa-1': sofa,
  'sofa-l': (w, d) => { const sd = 850; return [...at(sofa(w, sd), 0, d / 2 - sd / 2), R(w / 2 - sd, -d / 2, w / 2, d / 2 - sd, 30), R(w / 2 - sd * 0.18, -d / 2, w / 2, d / 2 - sd)]; },
  'ban-tra': (w, d) => [R(-w / 2, -d / 2, w / 2, d / 2, 40), R(-w / 2 + 60, -d / 2 + 60, w / 2 - 60, d / 2 - 60, 20)],
  'ke-tv': (w, d) => [R(-w / 2, -d / 2, w / 2, d / 2), R(-w * 0.34, d / 2 - 70, w * 0.34, d / 2 - 25), L(-w / 6, -d / 2, -w / 6, d / 2 - 70), L(w / 6, -d / 2, w / 6, d / 2 - 70)],
  'ban-an-4': (w, d) => diningSet(w, d, 2, false),
  'ban-an-6': (w, d) => diningSet(w, d, 2, true),
  'ban-tron': (w) => { const o = [C(0, 0, w / 2)], rr = w / 2 + 225 - 120; for (let i = 0; i < 4; i++) { const t = i * H; o.push(...at(chair(), rr * Math.cos(t + H), rr * Math.sin(t + H), t)); } return o; },
  'ghe': (w, d) => chair(w, d),
  'bep-tu': (w, d) => { const r = Math.min(120, w / 6.4, d * 0.36); return [R(-w / 2, -d / 2, w / 2, d / 2, 20), C(-w / 4, 0, r), C(w / 4, 0, r), C(-w / 4, 0, r * 0.45), C(w / 4, 0, r * 0.45)]; },
  'chau-rua': (w, d) => [R(-w / 2, -d / 2, w / 2, d / 2, 20), R(-w / 2 + 40, -d / 2 + 40, -15, d / 2 - 80, 40), R(15, -d / 2 + 40, w / 2 - 40, d / 2 - 80, 40), C(-w / 4 - 4, -10, 25), C(w / 4 + 4, -10, 25), C(0, d / 2 - 40, 18), L(0, d / 2 - 40, 0, d / 2 - 140)],
  'tu-lanh': (w, d) => [R(-w / 2, -d / 2, w / 2, d / 2), L(-w / 2, -d / 2 + 60, w / 2, -d / 2 + 60), L(-w / 2 + 60, d / 2 - 60, w / 2 - 60, -d / 2 + 120)],
  'may-giat': (w, d) => { const r = Math.min(w, d) * 0.34; return [R(-w / 2, -d / 2, w / 2, d / 2, 30), L(-w / 2, d / 2 - 90, w / 2, d / 2 - 90), C(0, -40, r), C(0, -40, r * 0.72)]; },
  'bon-cau': (w, d) => [R(-w / 2, d / 2 - 180, w / 2, d / 2, 30), R(-w / 2 + 20, -d / 2, w / 2 - 20, d / 2 - 200, (w - 40) / 2), R(-w / 2 + 70, -d / 2 + 50, w / 2 - 70, d / 2 - 250, (w - 140) / 2)],
  'lavabo': (w, d) => [R(-w / 2, -d / 2, w / 2, d / 2, 60), R(-w / 2 + 50, -d / 2 + 50, w / 2 - 50, d / 2 - 100, 110), C(0, d / 2 - 60, 18), C(0, -20, 18)],
  'sen-tam': (w, d) => [R(-w / 2, -d / 2, w / 2, d / 2), L(-w / 2, -d / 2, w / 2, d / 2), L(-w / 2, d / 2, w / 2, -d / 2), C(0, 0, 45)],
  'bon-tam': (w, d) => [R(-w / 2, -d / 2, w / 2, d / 2, 40), R(-w / 2 + 70, -d / 2 + 70, w / 2 - 70, d / 2 - 70, 200), C(w / 2 - 220, 0, 28)],
  // cửa đi / cửa sổ: nét lấy theo cửa trong file CAD của Nam (khuôn có gân chặn, cánh có khối bản lề, cung mở nét đứt), co giãn theo rộng w và tường dày e.tk
  // tường nằm ở phía y âm; cánh mở về phía y dương
  'cua-1': (w, d, e) => {
    const t = (e && e.tk) || 120, x0 = -w / 2, x1 = w / 2, f = Math.min(50, w / 8), xl = x0 + f - 10, c = w - 2 * (f - 10);
    const kh = (s) => P([[s * f, -Math.min(35, t / 2)], [s * (f - 10), -Math.min(35, t / 2)], [s * (f - 10), 0], [0, 0], [0, -t], [s * f, -t]]);
    return [at([kh(1)], x0, 0)[0], at([kh(-1)], x1, 0)[0], R(xl, 0, xl + 35, c), ...tayNam(xl, xl + 35, c, -1), M(A(xl, 0, c, 0, H), 1), M(L(xl, 0, xl + c, 0), 1)];
  },
  'cua-2': (w, d, e) => {
    const t = (e && e.tk) || 120, x0 = -w / 2, x1 = w / 2, f = Math.min(50, w / 10), r = f - 10, c = (w - 2 * r) / 2, q = Math.min(35, t / 2);
    const kh = (s) => P([[s * f, -q], [s * r, -q], [s * r, 0], [0, 0], [0, -t], [s * f, -t]]);
    return [at([kh(1)], x0, 0)[0], at([kh(-1)], x1, 0)[0], R(x0 + r, 0, x0 + r + 40, c), R(x1 - r - 40, 0, x1 - r, c), ...tayNam(x0 + r, x0 + r + 40, c, -1), ...tayNam(x1 - r - 40, x1 - r, c, -1),
      M(A(x0 + r, 0, c, 0, H), 1), M(A(x1 - r, 0, c, H, Math.PI), 1), M(R(x0 + r, -q, 0, 0), 1), M(R(0, -q, x1 - r, 0), 1)];
  },
  // cửa sổ: lỗ tường + 2 khung chữ nhật 40×80 ở 2 đầu + 2 nét mảnh khung nhôm nối giữa 2 khung; d = tường dày
  'cua-so': (w, d) => { const F = Math.min(40, d / 2 - 10), E = Math.min(40, w / 6), x0 = -w / 2, x1 = w / 2;
    return [R(x0, -d / 2, x1, d / 2), R(x0, -F, x0 + E, F), R(x1 - E, -F, x1, F), M(L(x0 + E, F, x1 - E, F)), M(L(x0 + E, -F, x1 - E, -F))]; },
  // cửa xếp trượt (theo file cua xep.dxf Nam gửi 13/12/2026): ray nét đứt chạy giữa bề dày tường, 2 trụ 40×40 ở 2 đầu, 4 cánh 600 xếp gọn sát trụ trái (gấp chữ V mở vào phòng).
  // Kéo dài (nút rộng, thả vào ô) chỉ giãn ray nét đứt, chia đoạn ~600; bó cánh giữ nguyên
  'cua-xep': (w, d, e) => {
    const t = (e && e.tk) || 120, y0 = -t / 2 - 20, x0 = -w / 2, x1 = w / 2, Lt = Math.max(1, w - 80), n = Math.max(1, Math.round(Lt / 600)), sg = Lt / n, o = [R(x0, y0, x0 + 40, y0 + 40), R(x1 - 40, y0, x1, y0 + 40)];
    for (let i = 0; i < n; i++) o.push(M(R(x0 + 40 + i * sg, y0, x0 + 40 + (i + 1) * sg, y0 + 40), 1));
    const V = [[[79.4, 33.2], [182, 624.4], [142.6, 631.2], [40, 40]], [[284.5, 33.2], [182, 624.4], [221.4, 631.2], [323.9, 40]], [[363.3, 33.2], [465.9, 624.4], [426.5, 631.2], [323.9, 40]], [[568.4, 33.2], [465.9, 624.4], [505.3, 631.2], [607.9, 40]]];
    for (const v of V) o.push(P(v.map(([x, y]) => [x0 + Math.min(x, w - 40), y0 + y])));
    return o;
  },
  // lan can lô gia, ban công (mặt bằng): 2 nét song song tay vịn + nét chặn 2 đầu, nằm giữa bề dày ô tường; d = dày tường
  // (Nam chốt 13/12/2026 theo ảnh mẫu): 2 nét ngoài là bậu gạch bờ ban công, trùng 2 mặt tường (d = dày tường); giữa là 2 nét lan can mảnh,
  // 2 nét lan can cùng vị trí, khoảng cách với 2 nét khung nhôm của cửa sổ (±min(40, d/2 − 10), Nam chốt 13/12/2026); e.lm: 0 giữa tường, 1 / -1 ăn mép ngoài phía y dương / âm. Không hatch
  'lan-can': (w, d, e) => { const x0 = -w / 2, x1 = w / 2, h = d / 2, r = Math.max(5, Math.min(40, h - 10)), m = (e && e.lm) || 0, c = m ? m * (h - r) : 0;
    return [L(x0, -h, x1, -h), L(x0, h, x1, h), M(L(x0, c - r, x1, c - r)), M(L(x0, c + r, x1, c + r))]; },
  'cay': (w) => { const r = w / 2, o = [C(0, 0, r), C(0, 0, r * 0.22)]; for (let i = 0; i < 10; i++) { const t = i * Math.PI / 5; o.push(L(r * 0.22 * Math.cos(t), r * 0.22 * Math.sin(t), r * 0.92 * Math.cos(t + 0.25), r * 0.92 * Math.sin(t + 0.25))); } return o; },
  // ký hiệu: u = 1mm giấy theo tỷ lệ bản vẽ, th = cỡ chữ (mm thật)
  'hoa-gio': (w, d, e) => { const u = e.u, th = e.th || 3 * u; return [C(0, 0, 7 * u), P([[0, 6.6 * u], [2.6 * u, -4.6 * u], [0, -2.6 * u], [-2.6 * u, -4.6 * u]]), L(0, 6.6 * u, 0, -2.6 * u), T(0, 8 * u, th, 'N', 'bc')]; },
  'cote': (w, d, e) => { const u = e.u, th = e.th || 2.5 * u, y = 2.4 * u; return [P([[0, 0], [-1.6 * u, y], [1.6 * u, y]]), L(-1.6 * u, y, 15 * u, y), T(2.2 * u, y + 0.8 * u, th, e.s || '±0.000', 'bl')]; },
};

// đồ nội thất lấy nguyên hình từ "Tập bố trí cùng Nam" (nhóm Người cũ bỏ khỏi thư viện, thay bằng hình người từ file CAD; bản vẽ cũ vẫn hiện); cửa và ký hiệu bản vẽ là của SADCU
const CATS = ['Phòng ngủ', 'Phòng khách', 'Bếp – ăn', 'Vệ sinh – giặt', 'Trang trí', 'Rèm', 'Gym', 'Xe', 'Người'];
export const LIB = [
  ...CATS.map((cat) => ({ cat, items: [...Rn.filter((it) => it.nhom === cat && it.kieu !== 'khoi' && cat !== 'Người').map((it) => [it.id, it.ten, it.w, it.d]), ...TBT.filter((it) => it.cat === cat && cat !== 'Người').map((it) => [it.k, it.name, it.w, it.d]), ...CAD.filter((it) => it.cat === cat).map((it) => [it.k, it.n, it.w, it.d])] })).filter((g) => g.items.length),
  { cat: 'Cửa, thang', items: [['cua-1', 'Cửa 1 cánh', 900, 900], ['cua-2', 'Cửa 2 cánh', 1400, 700], ['cua-so', 'Cửa sổ', 1200, 200], ['cua-xep', 'Cửa xếp trượt', 2400, 640], ['lan-can', 'Lan can', 2000, 100], ['tam-cap', 'Tam cấp', 0, 0, true], ['thang', 'Cầu thang', 0, 0, true]] },
  { cat: 'Ký hiệu', items: [['cote', 'Cote cao độ', 0, 0, true], ['bang-tk', 'Bảng thống kê', 0, 0, true], ...KY_HIEU_LIST.map(([k, n]) => [k, n, 0, 0, true])] },
];
/* hình Tập bố trí → đối tượng SADCU, co giãn theo rộng w, sâu d */
function tbtGeo(it) {
  return (w, d) => {
    const kx = w / it.w, ky = d / it.d, km = Math.min(kx, ky), S = ([x, y]) => [x * kx, y * ky];
    return it.p.map((q) => {
      const lt = q.dash ? { lt: 'dash' } : {};
      if (q.t === 'line') return { t: 'line', a: S(q.a), b: S(q.b), ...lt };
      if (q.t === 'circle') return { t: 'circle', c: S(q.c), r: q.r * km };
      if (q.t === 'rect') return { t: 'rect', o: S(q.o), w: q.w * kx, h: q.h * ky, a: 0, k: 0, r: (q.r || 0) * km, ...lt };
      if (q.t === 'pl') return { t: 'pl', v: q.v.map((v) => [...S(v), 0, 0]), cl: !!q.cl, ...lt };
      if (q.t === 'text') return { t: 'text', p: S(q.p), h: q.h * km, a: 0, s: q.s, at: 'bc' };
      return null;
    }).filter(Boolean);
  };
}
for (const it of TBT) GEO[it.k] = tbtGeo(it);
Object.assign(GEO, KY_HIEU);
// tam cấp, cầu thang: hình sinh lại từ tham số e.st (tự chia bậc)
GEO.thang = (w, d, e) => stLocal(e || { k: 'thang' });
GEO['tam-cap'] = (w, d, e) => stLocal({ ...(e || {}), k: 'tam-cap', st: { ki: 'tc' } });
// polyline 4 đỉnh vuông góc mà file CAD gốc mất cờ kín (thiếu cạnh thứ 4: tủ bếp, bếp, lavabo…): coi là chữ nhật kín
const rect4 = (v) => { if (v.length !== 8) return false; const P = [[v[0], v[1]], [v[2], v[3]], [v[4], v[5]], [v[6], v[7]]], d = (a, b) => [b[0] - a[0], b[1] - a[1]], a = d(P[0], P[1]), b = d(P[1], P[2]), c = d(P[2], P[3]), L = (x) => Math.hypot(x[0], x[1]);
  if (L(a) < 1 || L(b) < 1) return false; return Math.abs((a[0] * b[0] + a[1] * b[1]) / L(a) / L(b)) < 0.02 && Math.abs(a[0] + c[0]) < 0.02 * L(a) + 0.5 && Math.abs(a[1] + c[1]) < 0.02 * L(a) + 0.5; };
// block từ file CAD: co giãn theo rộng w, sâu d; nét chi tiết (m) vẽ thành nét mảnh
for (const it of CAD) GEO[it.k] = (w, d) => {
  const kx = w / it.w, ky = d / it.d;
  return it.p.map((q) => { const v = []; for (let i = 0; i < q.v.length; i += 2) v.push([q.v[i] * kx, q.v[i + 1] * ky, 0, 0]); const o = { t: 'pl', v, cl: !!q.c || rect4(q.v) }; if (q.m) o.m = 1; if (q.d) o.lt = 'dash'; return o; });
};
// block động: vẽ lại theo đúng luật của Tập bố trí ở kích thước mới (giường đổi mẫu theo bề rộng, tủ áo tự chia cánh…)
const ONE = (p) => tbtGeo({ w: 1, d: 1, p })(1, 1);
for (const it of Rn) GEO[it.id] = (w, d) => ONE(veDo({ kieu: it.kieu, mau: it.id, w, d, lua: it.lua }));
// sofa chữ L: ô góc thiếu tựa lưng phía ngoài (Nam báo 13/12/2026) → kéo nét tựa lưng của nhánh dọc lên tới tựa lưng nhánh ngang
{ const f = GEO.sofaL; GEO.sofaL = (w, d) => { const o = f(w, d), r = o.find((e) => e.t === 'rect'); if (!r) return o;
  const y0 = r.o[1], yS = o.filter((e) => e.t === 'line' && e.a[1] === e.b[1] && Math.abs(e.b[0] - e.a[0]) > r.w * 0.9).map((e) => e.a[1])[0];
  const v = o.find((e) => e.t === 'line' && e.a[0] === e.b[0] && Math.abs(e.a[1] - y0) < 1 && e.b[1] < y0 && e.a[0] > r.o[0] + r.w / 2);
  if (yS != null && v) o.push({ t: 'line', a: [v.a[0], yS], b: [v.a[0], y0] });
  return o; }; }
// tên ngắn cho ô thư viện (nhìn hình đã hiểu, chữ gọn để hiện được nhiều ô)
const SHORT = { 'Tủ bếp chữ I': 'Bếp chữ I', 'Tủ bếp có chậu': 'Tủ chậu', 'Tủ bếp có bếp nấu': 'Tủ bếp nấu', 'Tủ bếp rời': 'Tủ bếp', 'Tủ lạnh 2 cánh': 'Tủ lạnh đôi', 'Đảo bếp có chậu': 'Đảo chậu',
  'Tab đầu giường': 'Tab', 'Tủ áo cánh mở': 'Tủ áo mở', 'Tủ áo cửa lùa': 'Tủ áo lùa', 'Bàn trang điểm': 'Bàn phấn', 'Ghế đuôi giường': 'Ghế đuôi', 'Tủ đảo phụ kiện': 'Tủ đảo', 'Kệ / tủ trang trí': 'Kệ trang trí',
  'Sofa văng có gối': 'Sofa gối', 'Sofa góc chữ L': 'Sofa chữ L', 'Lavabo treo tường': 'Lavabo treo', 'Lavabo chậu âm bàn': 'Chậu âm bàn', 'Tủ lavabo chậu tròn': 'Tủ chậu tròn', 'Tủ chậu bán âm tròn': 'Tủ bán âm',
  'Lavabo chậu bán âm': 'Chậu bán âm', 'Vách kính vát góc': 'Kính vát góc', 'Tủ lavabo đôi': 'Tủ chậu đôi', 'Bồn tắm đặt rời': 'Bồn tắm rời',
  'Ghế thư giãn + đôn': 'Ghế + đôn', 'Ghế thư giãn + bàn tròn': 'Ghế + bàn', 'Ghế + bàn đèn': 'Ghế + đèn', 'Ghế + bàn đèn 2': 'Ghế + đèn 2', 'Ghế + bàn tròn': 'Ghế + bàn 2', 'Sofa cong có gối': 'Sofa cong',
  'Sofa văng bo tròn': 'Sofa bo', 'Ghế bành chân cong': 'Ghế bành 3', 'Ghế bành vuông': 'Ghế bành 2', 'Ghế nằm dáng xương': 'Ghế nằm', 'Ghế khung tròn': 'Ghế vòng', 'Ghế bành nhỏ': 'Bành nhỏ',
  'Bàn ăn vuông 4 ghế': 'Bàn vuông 4', 'Bàn ăn tròn 4 ghế': 'Bàn tròn 4', 'Bàn ăn 4 ghế': 'Bàn ăn 4', 'Bàn ăn 6 ghế': 'Bàn ăn 6', 'Chậu bếp vòi xoay': 'Chậu vòi xoay', 'Bàn tròn 3 chân': 'Bàn 3 chân',
  'Lavabo tay vặn chữ thập': 'Lavabo chữ thập', 'Lavabo tròn vòi tường': 'Lavabo vòi tường', 'Thước tỷ lệ 10 m': 'Thước 10m', 'Khung tên bản vẽ': 'Khung tên', 'Hướng nhìn tô đặc': 'Hướng nhìn 1',
  'Hướng nhìn nét': 'Hướng nhìn 2', 'Mặt đứng 4 hướng': '4 hướng', 'Tag lục giác dài': 'Tag lục dài', 'Ký hiệu chi tiết': 'Chi tiết', 'Ghế thư giãn': 'Ghế thư giãn' };
const SHORT_K = { 'cad-bon-cau-1': 'Bồn cầu 2', 'cad-bon-cau-2': 'Bồn cầu 3', 'cad-ghe-don': 'Ghế đơn 2' };
for (const g of LIB) g.items = g.items.map(([k, n, ...r]) => [k, SHORT_K[k] || SHORT[n] || n.replace(/^Tủ bếp dưới /, 'Tủ dưới ').replace(/^Lavabo mặt đứng/, 'Lavabo đứng'), ...r]);
// món bỏ khỏi bảng thư viện (lỗi hoặc trùng), vẫn giữ trong ITEM để bản vẽ cũ hiện đúng tên, đếm đúng
const AN = new Set(['cad-cua-di-1', // "Cửa đi" trong nhóm Vệ sinh: lỗi, đã có cửa ở nhóm Cửa, thang (Nam chốt 13/12/2026)
  'bontam-roi', 'cad-bon-tam-2', 'cad-bon-tam-4', 'cad-bon-tam-5', 'cad-bon-tam-6', 'cad-bon-tam-oval',
  'cad-ghe-vong']); // ghế vòng: hình hỏng (Nam bỏ 13/12/2026) // bồn tắm Nam bỏ bớt cho gọn (13/12/2026)
// lavabo tròn, oval (theo hình): xếp liền nhau, sau lavabo vuông, chữ nhật
const LAV_TRON = new Set(['lavabo-tron', 'lavabo-banam-tron', 'lavabo-doi', 'cad-lavabo-tron-3voi', 'cad-lavabo-oval', 'cad-lavabo-tron-365', 'cad-may-dia', 'cad-lavabo-oval-2']);
// loại trong từng nhóm (Nam chốt 13/12/2026): món cùng loại xếp liền nhau, có tiêu đề nhỏ. Thử theo thứ tự, không khớp thì vào loại cuối
const LOAI = {
  'Phòng ngủ': [['Giường', /giường/i], ['Tủ áo', /^tủ áo/i], ['Bàn, tab', /^(bàn|tab)/i], ['Ghế', /^ghế/i], ['Tủ, kệ, tivi', /./]],
  'Phòng khách': [['Sofa', /^sofa/i], ['Ghế, đôn', /^(ghế|bành|bộ đôn)/i], ['Bàn', /^bàn/i], ['Tủ, kệ, tivi', /^(tủ|kệ|tivi)/i], ['Khác', /./]],
  'Bếp – ăn': [['Tủ bếp, đảo', /^(bếp chữ|tủ (chậu|bếp|dưới)|đảo)/i], ['Bếp nấu', /^bếp/i], ['Chậu rửa', /^chậu/i], ['Tủ lạnh', /^tủ lạnh/i], ['Bàn ăn', /^bàn/i], ['Khác', /./]],
  'Vệ sinh – giặt': [['Bồn cầu', /bồn cầu/i], ['Tiểu nam', /tiểu/i], ['Lavabo tròn, oval', LAV_TRON], ['Lavabo vuông, chữ nhật', /(lavabo|chậu|bán âm)/i], ['Bồn tắm', /^bồn/i], ['Sen, vòi, thoát sàn', /(sen|vòi|thoát sàn)/i], ['Vách kính', /kính/i], ['Máy giặt, sấy', /^máy/i], ['Phụ kiện', /./]],
  'Trang trí': [['Cây', /^(cây|chậu cây)/i], ['Khác', /./]],
  'Gym': [['Máy tập', /^máy/i], ['Ghế tập', /^ghế/i], ['Tạ', /(tạ|đòn)/i], ['Khác', /./]],
  'Người': [['Mặt đứng', /đứng/i], ['Mặt bằng', /./]],
};
const ITEM_AN = []; // món ẩn: vẫn giữ tên, nhóm cho bản vẽ cũ
for (const g of LIB) {
  for (const x of g.items) if (AN.has(x[0])) ITEM_AN.push([g.cat, ...x]);
  g.items = g.items.filter(([k]) => !AN.has(k));
  const L = LOAI[g.cat]; if (!L) continue;
  const li = (k, n) => L.findIndex(([, re]) => (re instanceof Set ? re.has(k) : re.test(n)));
  g.items = g.items.map((x, i) => ({ x, i, l: li(x[0], x[1]) })).sort((a, b) => a.l - b.l || a.i - b.i).map(({ x, l }) => (x.loai = L[l][0], x));
  if (new Set(g.items.map((x) => x.loai)).size < 2) for (const x of g.items) delete x.loai; // nhóm chỉ có 1 loại: khỏi tiêu đề
  { // sofa, ghế, đôn đánh số cho gọn: Sofa 1, Sofa 2… / Ghế 1, Ghế 2… theo thứ tự đang hiện, mỗi nhóm đếm riêng (Nam chốt 14/12/2026); phân loại ở trên đã xong theo tên cũ
    const SO = { 'Phòng khách': { 'Sofa': 'Sofa', 'Ghế, đôn': 'Ghế' }, 'Phòng ngủ': { 'Ghế': 'Ghế' }, 'Gym': { 'Ghế tập': 'Ghế' } }[g.cat] || {}, dem = {};
    for (const x of g.items) if (SO[x.loai]) x[1] = SO[x.loai] + ' ' + (dem[x.loai] = (dem[x.loai] || 0) + 1);
  }
}
export const ITEM = {}; for (const g of LIB) for (const it of g.items) { const [k, name, w, d, ann] = it; ITEM[k] = { k, name, w, d, ann: !!ann, cat: g.cat, loai: it.loai }; }
for (const [cat, k, name, w, d] of ITEM_AN) ITEM[k] = { k, name, w, d, ann: false, cat };
for (const it of Rn) if (it.nhom === 'Người' && !ITEM[it.id]) ITEM[it.id] = { k: it.id, name: it.ten, w: it.w, d: it.d, ann: false, cat: 'Người' };
for (const it of TBT) if (it.cat === 'Người' && !ITEM[it.k]) ITEM[it.k] = { k: it.k, name: it.name, w: it.w, d: it.d, ann: false, cat: 'Người' };
ITEM['hoa-gio'] = { k: 'hoa-gio', name: 'Hoa gió', w: 0, d: 0, ann: true, cat: 'Ký hiệu' }; // bỏ khỏi thư viện, vẫn giữ để bản vẽ cũ hiện đúng

// ngạch cửa đi (Nam thêm 13/12/2026): e.ng = 1 thì có hình chữ nhật trong lòng tường ở ô cửa (rộng w, dày tường tk),
// ngắt sàn trong và ngoài phòng. Vật liệu (hatch, map ảnh) gán khi cần: e.ngh mẫu, e.ngs to nhỏ, e.ngo gốc lát, e.nga góc mẫu (toạ độ của cửa)
export function ngachLocal(e) {
  if (!e || !e.ng || !e.tk || !e.w) return null;
  const r = { t: 'rect', o: [-e.w / 2, -e.tk], w: e.w, h: e.tk, a: 0, k: 0, r: 0, ngach: 1, L: e.L };
  if (e.ci != null) r.ci = e.ci; if (e.tc != null) r.tc = e.tc;
  if (e.ngh) { r.hatch = e.ngh; if (e.ngs && e.ngs !== 1) r.hs = e.ngs; r.po = e.ngo || [-e.w / 2, -e.tk]; if (e.nga) r.pa = e.nga; }
  return r;
}
// hình con đã đặt vào toạ độ thật (gốc p, xoay a, lật mx)
export function blkKids(e) {
  const f = geoOf(e.k); if (!f) return [];
  let list = f(e.w, e.d, e);
  { const n = ngachLocal(e); if (n) list = [n, ...list]; } // ngạch cửa nằm dưới khuôn, cánh
  if (e.mx === -1) list = list.map((n) => transform(n, 'mir', { a: [0, 0], b: [0, 1] }));
  if (e.a) list = list.map((n) => transform(n, 'rot', { c: [0, 0], t: e.a }));
  return list.map((n) => transform(n, 'move', { d: e.p }));
}

// ---------- block của người dùng (tạo từ vùng chọn, lưu vào "Của tôi") ----------
// def = { name, w, d, ents:[đối tượng SADCU, gốc ở tâm] }; co kéo thì giãn theo tỷ lệ rộng / sâu
export function scaleEnt(n, kx, ky) {
  const S = ([x, y, ...r]) => [x * kx, y * ky, ...r], km = Math.min(kx, ky), o = structuredClone(n);
  if (o.t === 'line') { o.a = S(o.a); o.b = S(o.b); }
  else if (o.t === 'pl') o.v = o.v.map(S);
  else if (o.t === 'rect') { o.o = S(o.o); o.w *= kx; o.h *= ky; o.r = (o.r || 0) * km; }
  else if (o.t === 'circle' || o.t === 'arc') { o.c = S(o.c); o.r *= km; }
  else if (o.t === 'text') { o.p = S(o.p); o.h *= km; if (o.ld) o.ld = o.ld.map(S); }
  else if (o.t === 'dim') { for (const k of ['p1', 'p2', 'p3', 'p4', 'c', 'q']) if (o[k]) o[k] = S(o[k]); if (o.r) o.r *= km; }
  return o;
}
let SRC = () => null; // app cấp: (k) => def trong bản vẽ hoặc thư viện "Của tôi"
export function setBlockSource(f) { SRC = f; }
export function userItem(k, def) { ITEM[k] = { k, name: def.name, w: def.w, d: def.d, ann: false, cat: 'Của tôi', user: true }; return ITEM[k]; }
function userGeo(k) {
  const def = SRC(k); if (!def) return null; if (!ITEM[k]) userItem(k, def);
  return (w, d) => { const kx = def.w ? w / def.w : 1, ky = def.d ? d / def.d : 1; return Math.abs(kx - 1) < 1e-9 && Math.abs(ky - 1) < 1e-9 ? def.ents.map((n) => structuredClone(n)) : def.ents.map((n) => scaleEnt(n, kx, ky)); };
}
export function geoOf(k) { return GEO[k] || userGeo(k); }
// app cấp hình cho block cần đọc bản vẽ (bản trích chi tiết của Callout)
export function setGeo(k, f) { GEO[k] = f; }
