// Hatch theo đúng thư viện mẫu AutoCAD (acadiso.pat). Mỗi mẫu là các họ đường song song:
// góc, điểm gốc, vector lệch giữa 2 đường kề nhau, và chuỗi nét gạch (+ nét, − hở, 0 chấm).
import { PAT } from './hatch-pat.js';
export { PAT };
// ---------- Sàn gỗ xương cá (Nam thêm 13/12/2026): ván L×W ghép xương cá, ván nằm chéo 45°, kích thước thật (mm) ----------
// Lưới lặp trong hệ ván (ván ngang theo x): e1 = (W, W), e2 = (L, −L). Mỗi ô có 1 ván ngang [0,L]×[0,W] và 1 ván dọc [L,L+W]×[W−L,W].
// Đường biên mọi ván = cạnh dưới + cạnh trái của từng ván (cạnh trên, phải trùng cạnh dưới, trái của ván kề).
export const HB = { 'XC_604X94': [604, 94], 'XC_600X115': [600, 115], 'XC_753X116': [753, 116], 'XC_600X150': [600, 150], 'XC_600X208': [600, 208] }; // 600x150, 600x208 (xương cá đôi 2 ván 600x104): khớp map ảnh Nam gửi 13/12/2026
const HB_EDGES = (L, W) => [[[0, 0], 0, L], [[0, 0], 1, W], [[L, W - L], 0, W], [[L, W - L], 1, L]]; // [gốc, 0 ngang / 1 dọc, dài]
const rot45 = (v) => [(v[0] - v[1]) * Math.SQRT1_2, (v[0] + v[1]) * Math.SQRT1_2];
const rotM45 = (v) => [(v[0] + v[1]) * Math.SQRT1_2, (v[1] - v[0]) * Math.SQRT1_2];
// mẫu PAT đúng tuyệt đối để ghi DXF (AutoCAD vẽ ra y hệt): mỗi họ đường cách nhau gcd(L, W) mm, mỗi đường một nét dài L hoặc W rồi hở tới hết chu kỳ 2WL/gcd
function hbPat(L, W) {
  const gcdX = (a, b) => { let x0 = 1, y0 = 0, x1 = 0, y1 = 1; while (b) { const q = Math.floor(a / b); [a, b] = [b, a - q * b]; [x0, x1] = [x1, x0 - q * x1]; [y0, y1] = [y1, y0 - q * y1]; } return [a, x0, y0]; };
  const [g, x, y] = gcdX(W, L), P = 2 * W * L / g; // W·x + L·y = g
  const out = [];
  for (const [o, dv, len] of HB_EDGES(L, W)) {
    // dọc theo x: aW − bL = g → a = x, b = −y; dọc theo y: aW + bL = g → a = x, b = y
    const off = dv === 0 ? [x * W - y * L, g] : [g, x * W - y * L];
    const B = rot45(o), O = rot45(off);
    out.push([dv === 0 ? 45 : 135, B[0], B[1], O[0], O[1], len, -(P - len)]);
  }
  return out;
}
for (const [k, [L, W]] of Object.entries(HB)) PAT[k] = hbPat(L, W);
// ---------- Gạch lát (Nam thêm 13/12/2026): kích thước thật (mm), cạnh dài nằm ngang. Lát thẳng (ô vuông góc) và lát so le nửa viên ----------
export const GACH = [[600, 300], [800, 400], [900, 450], [1200, 600], [600, 600], [1000, 1000], [1200, 1200]];
const GACH_K = [];
for (const [W, H] of GACH) {
  const n = 'GACH_' + W + 'X' + H;
  PAT[n] = [[0, 0, 0, 0, H], [90, 0, 0, -W, 0]]; // lát thẳng: hàng ngang cách H, cột đứng cách W
  PAT[n + '_SL'] = [[0, 0, 0, 0, H], [90, 0, 0, -W / 2, H, H, -H]]; // so le: mỗi hàng lệch nửa viên
  GACH_K.push(n, n + '_SL');
}
// ván sàn gỗ (Nam thêm 13/12/2026): lát so le, mỗi hàng lệch 1/3 ván (lặp lại sau 3 hàng), cạnh dài nằm ngang
export const SAN = [[1220, 167], [1291, 193], [1845, 188], [1380, 193], [1200, 191]];
const SAN_K = [];
for (const [W, H] of SAN) { const n = 'SAN_' + W + 'X' + H; PAT[n] = [[0, 0, 0, 0, H], [90, 0, 0, -W / 3, H, H, -2 * H]]; SAN_K.push(n); }
// gạch lục giác đều đỉnh nhọn: 200 = khoảng cách 2 cạnh song song, 230 = 2 đỉnh (cạnh a = 115)
export const LG = [[200, 230]];
const LG_K = [];
for (const [, D] of LG) { const a = D / 2, w = a * Math.sqrt(3), n = 'GACH_LG_' + LG[LG_K.length][0] + 'X' + D;
  PAT[n] = [[90, w / 2, -a / 2, w / 2, 1.5 * a, a, -2 * a], [150, w / 2, a / 2, -w / 2, 1.5 * a, a, -2 * a], [30, 0, -a, w, 0, a, -2 * a]]; LG_K.push(n); }
// gạch vuông cắt góc + viên nhỏ chèn góc (viên nhân hình thoi, rộng d): [cạnh gạch, bề rộng viên nhân]
export const BH = [[500, 73], [447, 100]];
const BH_K = [];
for (const [S, d] of BH) { const r = d / 2, t = r * Math.SQRT2, g = S * Math.SQRT2 - t, n = 'GACH_BH_' + S + 'X' + S;
  PAT[n] = [[0, r, 0, 0, S, S - 2 * r, -2 * r], [90, 0, r, -S, 0, S - 2 * r, -2 * r],
    [45, 0, -r, S, 0, t, -g], [45, -r, 0, S, 0, t, -g], [135, r, 0, S, 0, t, -g], [135, 0, -r, S, 0, t, -g]]; BH_K.push(n); }
// bê tông cốt thép kiểu CAD: nét chéo đôi + tam giác, chấm AR-CONC thu nhỏ theo khoảng nét (cùng tỷ lệ bản vẽ như ANSI31)
PAT.BTCT = [[45, 0, 0, -8.98, 8.98], [45, -1.485, 1.485, -8.98, 8.98], ...PAT['AR-CONC'].map((l) => [l[0], ...l.slice(1).map((v) => v * 0.15)])]; // nét chéo từng cặp sát nhau (cách 2.1), rồi khoảng hở (chu kỳ 12.7)
// vách thạch cao (Nam chốt 13/12/2026): chéo thưa hai chiều 45°, 135° (cách 2.54 mm giấy, thu còn 40% ngày 14/12/2026 cho khỏi giống sàn xương cá), khác ANSI31 (tường gạch một chiều, dày) và BTCT (cột)
PAT.THACHCAO = [[45, 0, 0, -1.79605, 1.79605], [135, 0, 0, -1.79605, -1.79605]];
const REAL = new Set([...Object.keys(HB), ...GACH_K, ...SAN_K, ...LG_K, ...BH_K]); // mẫu kích thước thật: không nhân tỷ lệ bản vẽ
// vẽ trên SADCU: dựng từng ván trong khung rồi cắt theo biên (nhanh hơn chạy hàng nghìn đường PAT)
function hbLines(L, W, R, s) {
  L *= s; W *= s; const Rp = R.map(rotM45);
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const p of Rp) { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); }
  const AB = (X, Y) => [(X + Y) / (2 * W), (X - Y) / (2 * L)];
  let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity; for (const [X, Y] of [[x0, y0], [x1, y0], [x0, y1], [x1, y1]]) { const [a, b] = AB(X, Y); a0 = Math.min(a0, a); a1 = Math.max(a1, a); b0 = Math.min(b0, b); b1 = Math.max(b1, b); }
  a0 = Math.floor(a0) - 2; a1 = Math.ceil(a1) + 2; b0 = Math.floor(b0) - 2; b1 = Math.ceil(b1) + 2;
  if ((a1 - a0) * (b1 - b0) > 40000) return null; // quá dày ở tỷ lệ này
  const out = [], E = HB_EDGES(L, W);
  for (let a = a0; a <= a1; a++) for (let b = b0; b <= b1; b++) {
    const ox = a * W + b * L, oy = a * W - b * L;
    for (const [o, dv, len] of E) {
      const P0 = [ox + o[0], oy + o[1]]; if (P0[0] > x1 + 1 || P0[1] > y1 + 1 || P0[0] + (dv ? 0 : len) < x0 - 1 || P0[1] + (dv ? len : 0) < y0 - 1) continue;
      const P = rot45(P0), d = rot45(dv ? [0, 1] : [1, 0]);
      for (const [t0, t1] of spans(P, d, R)) { const u0 = Math.max(t0, 0), u1 = Math.min(t1, len); if (u1 > u0) out.push([[P[0] + d[0] * u0, P[1] + d[1] * u0], [P[0] + d[0] * u1, P[1] + d[1] * u1]]); }
      if (out.length > 60000) return out;
    }
  }
  return out;
}
export const HATCH_NAMES = ['SOLID', ...Object.keys(HB), ...SAN_K, ...GACH_K, ...LG_K, ...BH_K, 'BTCT', 'THACHCAO', ...Object.keys(PAT).filter((k) => k !== 'SOLID' && k !== 'BTCT' && k !== 'THACHCAO' && !REAL.has(k))];
// ---------- Map ảnh vật liệu (Nam thêm 13/12/2026, kiểu mặt bằng màu 5D+): tô ảnh thật vào vùng, đúng kích thước thật ----------
// Mỗi map là một mẫu hatch MAP_… (dùng chung chạm vùng, gốc lát, xoay ↑, tự canh, hướng lát, DXF) có thêm ảnh lặp liền mạch.
// Ảnh tự sinh bằng anh/map/sinh-map.py (không lấy ảnh của ai). tw, th: ảnh phủ bao nhiêu mm thật. Ảnh khớp đúng với nét PAT:
// ván so le (cell [dài, rộng, so le]), xương cá (base = mẫu XC_), gạch (cell), vật liệu liền (pat = mẫu nét tương ứng × hệ số).
// Khi lưu DXF, AutoCAD không giữ được ảnh: ra HATCH nét tương ứng tên MAP_…, mở lại SADCU vẫn có ảnh.
export const MAPS = {};
const SQ2 = Math.SQRT2;
const plankPat = (L, W, f) => { const n = Math.round(1 / f); return f ? [[0, 0, 0, 0, W], [90, 0, 0, -L * f, W, W, -(n - 1) * W]] : [[0, 0, 0, 0, W], [90, 0, 0, -L, 0]]; };
const scalePat = (k, f) => (PAT[k] || []).map((l) => [l[0], ...l.slice(1).map((v) => v * f)]);
export function addMap(key, m) {
  MAPS[key] = m;
  if (m.base) { const [L, W] = HB[m.base]; m.tw = m.tw || 2 * SQ2 * L; m.th = m.th || Math.max(2, Math.round(2 * L / W)) * SQ2 * W; PAT[key] = PAT[m.base]; }
  else if (m.cell) PAT[key] = plankPat(m.cell[0], m.cell[1], m.cell[2] || 0);
  else PAT[key] = scalePat(m.pat || 'AR-SAND', m.pf || 1);
  REAL.add(key); return m;
}
const MAP_DEF = [
  // ảnh thật Nam gửi 13/12/2026: cắt đúng một chu kỳ lặp, góc dưới trái là đỉnh ván / góc viên nên khe ảnh trùng nét hatch
  ['XC_600X150_SOI', 'Xương cá sồi tự nhiên 600x150 (ảnh)', 'go', 'xc-600x150-soi', { base: 'XC_600X150', tw: 1697.0563, th: 1484.9242 }],
  ['XC_DOI_SOI_TRANG', 'Xương cá đôi sồi trắng 2x600x104 (ảnh)', 'go', 'xc-doi-600x104-soi-trang', { base: 'XC_600X208', tw: 848.5281, th: 1764.9385 }],
  ['DECK_300', 'Vỉ gỗ nhựa ngoài trời 300x300 (ảnh)', 'go', 'deck-go-nhua-300', { cell: [300, 300, 0], tw: 600, th: 600 }],
  ['TERRAZZO_600', 'Terrazzo xám 600x600 (ảnh)', 'gach', 'terrazzo-xam-600', { cell: [600, 600, 0], tw: 600, th: 600 }],
  ['TERRAZZO_600X1200', 'Terrazzo xám 600x1200 (ảnh)', 'gach', 'terrazzo-xam-600x1200', { cell: [600, 1200, 0], tw: 600, th: 1200 }],
  ['GACH_TRANG_600', 'Gạch trắng 600x600 (ảnh)', 'gach', 'gach-trang-600', { cell: [600, 600, 0], tw: 2400, th: 2400 }],
  ['GACH_TRANG_600X300', 'Gạch trắng 600x300 ron đen (ảnh)', 'gach', 'gach-trang-600x300', { cell: [600, 300, 0], tw: 600, th: 900 }],
  ['GACH_DO_HA_LONG', 'Gạch đỏ Hạ Long 300x300 (ảnh)', 'gach', 'gach-do-ha-long-300', { cell: [300, 300, 0], tw: 900, th: 900 }],
  ['KITKAT_TRANG', 'Kitkat trắng 75x300 (ảnh)', 'gach', 'kitkat-trang-75x300', { cell: [75, 300, 0], tw: 1050, th: 900 }],
  ['KITKAT_XANH', 'Kitkat xanh rêu 60x300 (ảnh)', 'gach', 'kitkat-xanh-60x300', { cell: [60, 300, 0], tw: 480, th: 300 }],
  ['GO_SOI', 'Gỗ sồi sáng 1200x150', 'go', 'go-soi', { cell: [1200, 150, 1 / 3], tw: 2400, th: 900 }],
  ['GO_XAM', 'Gỗ xám 1500x180', 'go', 'go-xam', { cell: [1500, 180, 1 / 3], tw: 3000, th: 1080 }],
  ['GO_OC_CHO', 'Gỗ óc chó 1200x190', 'go', 'go-oc-cho', { cell: [1200, 190, 1 / 3], tw: 2400, th: 1140 }],
  ['GO_DEN', 'Sàn gỗ ngoài trời 1800x140', 'go', 'go-den', { cell: [1800, 140, 1 / 3], tw: 3600, th: 1260 }],
  ['XC_604', 'Xương cá 604x94 sồi xám', 'go', 'xc-604x94', { base: 'XC_604X94' }],
  ['XC_600', 'Xương cá 600x115 mật ong', 'go', 'xc-600x115', { base: 'XC_600X115' }],
  ['XC_753', 'Xương cá 753x116 óc chó', 'go', 'xc-753x116', { base: 'XC_753X116' }],
  ['GACH_KEM_600', 'Gạch kem 600x600', 'gach', 'gach-kem-600', { cell: [600, 600, 0], tw: 1800, th: 1800 }],
  ['GACH_KEM_800', 'Gạch kem 800x800', 'gach', 'gach-kem-800', { cell: [800, 800, 0], tw: 2400, th: 2400 }],
  ['DA_XAM_600', 'Gạch xám vân đá 600x600', 'gach', 'da-xam-600', { cell: [600, 600, 0], tw: 1800, th: 1800 }],
  ['MARBLE_1200X600', 'Đá marble trắng 1200x600', 'gach', 'marble-1200x600', { cell: [1200, 600, 0], tw: 2400, th: 2400 }],
  ['GACH_BT_1200X600', 'Gạch giả bê tông 1200x600 so le', 'gach', 'gach-bt-1200x600', { cell: [1200, 600, 1 / 2], tw: 2400, th: 2400 }],
  ['TAM_BT_3000X1000', 'Tấm bê tông lối xe 3000x1000', 'gach', 'tam-bt-3000x1000', { cell: [3000, 1000, 0], tw: 3000, th: 3000 }],
  ['CO', 'Cỏ', 'khac', 'co', { pat: 'GRASS', pf: 10, tw: 2000, th: 2000 }],
  ['SOI', 'Sỏi, đá rửa', 'khac', 'soi', { pat: 'GRAVEL', pf: 1, tw: 1200, th: 1200 }],
  ['BE_TONG', 'Bê tông mài', 'khac', 'be-tong', { pat: 'AR-CONC', pf: 1, tw: 2400, th: 2400 }],
  ['THAM', 'Thảm xám', 'khac', 'tham', { pat: 'AR-SAND', pf: 1, tw: 1000, th: 1000 }],
  ['TERRAZZO', 'Terrazzo', 'khac', 'terrazzo', { pat: 'AR-SAND', pf: 1, tw: 1000, th: 1000 }],
];
for (const [k, ten, nhom, f, o] of MAP_DEF) addMap('MAP_' + k, { ten, nhom, src: 'anh/map/' + f + '.jpg', ...o });
export const MAP_NAMES = Object.keys(MAPS);
export const isMap = (k) => !!(k && MAPS[k]);
const baseOf = (k) => (MAPS[k] && MAPS[k].base) || k;
export const patBase = baseOf;
// tên cũ của SADCU → mã AutoCAD
const OLD = { cheo: 'ANSI31', betong: 'AR-CONC', da: 'GRAVEL', kinh: 'GOST_GLASS' };
// tên map viết thiếu tiền tố MAP_ (VD GACH_KEM_600, issue 149: hatch không hiện gì) vẫn nhận là map ảnh
export const hatchName = (k) => (k ? OLD[k] || (PAT[k] ? k : PAT['MAP_' + k] ? 'MAP_' + k : null) : null);
// hệ số phóng mẫu theo tỷ lệ bản vẽ: mẫu AR-* là kích thước thật (gạch, ván…), còn lại tính theo mm trên giấy
export const hatchScale = (name, sc, hs = 1) => (name.startsWith('AR-') || REAL.has(name) ? 1 : Math.max(sc || 50, 1) * 2 / 3.175) * (hs || 1);

// biên hình: các cạnh đã rải điểm thành đa giác
export function ringOf(segs) {
  const pts = [];
  for (const g of segs) {
    if (g.k === 'L') pts.push(g.a);
    else if (g.k === 'C') { for (let i = 0; i < 72; i++) { const t = i / 72 * 2 * Math.PI; pts.push([g.c[0] + g.r * Math.cos(t), g.c[1] + g.r * Math.sin(t)]); } }
    else if (g.k === 'A') {
      let sw = g.ccw ? g.a1 - g.a0 : g.a0 - g.a1; while (sw < 0) sw += 2 * Math.PI; if (!g.ccw) sw = -sw;
      const n = Math.max(2, Math.ceil(Math.abs(sw) / (Math.PI / 24)));
      for (let i = 0; i < n; i++) { const t = g.a0 + sw * i / n; pts.push([g.c[0] + g.r * Math.cos(t), g.c[1] + g.r * Math.sin(t)]); }
    }
  }
  return pts;
}
const inside = (p, R) => { let c = false; for (let i = 0, j = R.length - 1; i < R.length; j = i++) { const a = R[i], b = R[j]; if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; };
// đường thẳng vô hạn P + t·d cắt đa giác (chẵn lẻ) → các khoảng [t0, t1] nằm trong
function spans(P, d, R) {
  const ts = [];
  for (let i = 0, j = R.length - 1; i < R.length; j = i++) {
    const a = R[j], b = R[i], e = [b[0] - a[0], b[1] - a[1]], den = d[0] * e[1] - d[1] * e[0]; if (Math.abs(den) < 1e-12) continue;
    const u = ((a[0] - P[0]) * d[1] - (a[1] - P[1]) * d[0]) / den; if (u < 0 || u >= 1) continue;
    ts.push(((a[0] - P[0]) * e[1] - (a[1] - P[1]) * e[0]) / den);
  }
  ts.sort((x, y) => x - y); const out = [];
  for (let i = 0; i < ts.length - 1; i++) { const t0 = ts[i], t1 = ts[i + 1]; if (t1 - t0 < 1e-9) continue; const m = (t0 + t1) / 2; if (inside([P[0] + d[0] * m, P[1] + d[1] * m], R)) out.push([t0, t1]); }
  return out;
}

const MAXSEG = 60000;
// các nét của mẫu `name` (mã AutoCAD) trong biên `segs`, phóng theo hệ số s. Trả về [[a,b],...]; chấm là đoạn rất ngắn.
export function patLines(name, segs, s) { return patLinesR(name, ringOf(segs), s); }
// điểm gốc po, góc xoay pa của mẫu (Nam chốt 13/12/2026: chọn điểm bắt đầu lát, xoay mẫu): đổi biên sang hệ mẫu, dựng nét rồi đổi lại
export function patLinesAt(name, segs, s, po, pa) {
  const R = ringOf(segs); if (!po && !pa) return patLinesR(name, R, s);
  const o = po || [0, 0], c = Math.cos(pa || 0), sn = Math.sin(pa || 0);
  const toL = (p) => { const x = p[0] - o[0], y = p[1] - o[1]; return [x * c + y * sn, -x * sn + y * c]; };
  const toW = (p) => [o[0] + p[0] * c - p[1] * sn, o[1] + p[0] * sn + p[1] * c];
  return patLinesR(name, R.map(toL), s).map(([a, b]) => [toW(a), toW(b)]);
}
function patLinesR(name, R, s) {
  const def = PAT[name]; if (!def || !def.length) return [];
  if (R.length < 3) return [];
  const hb = HB[baseOf(name)]; if (hb) { const r = hbLines(hb[0], hb[1], R, s); if (r) return r; } // xương cá: dựng từng ván
  const out = [], dotL = s * 0.25;
  for (const ln of def) {
    const a = ln[0] * Math.PI / 180, d = [Math.cos(a), Math.sin(a)], n = [-d[1], d[0]];
    const B = [ln[1] * s, ln[2] * s], O = [ln[3] * s, ln[4] * s], dash = ln.slice(5).map((v) => v * s);
    const h = O[0] * n[0] + O[1] * n[1]; if (Math.abs(h) < 1e-9) continue;
    let pmin = Infinity, pmax = -Infinity; for (const p of R) { const v = (p[0] - B[0]) * n[0] + (p[1] - B[1]) * n[1]; pmin = Math.min(pmin, v); pmax = Math.max(pmax, v); }
    let k0 = Math.ceil(Math.min(pmin / h, pmax / h)) - 1, k1 = Math.floor(Math.max(pmin / h, pmax / h)) + 1;
    if (k1 - k0 > 6000) return out; // quá dày ở tỷ lệ này
    const Ld = dash.reduce((t, v) => t + Math.abs(v), 0);
    for (let k = k0; k <= k1; k++) {
      const P = [B[0] + O[0] * k, B[1] + O[1] * k];
      for (const [t0, t1] of spans(P, d, R)) {
        const at = (t) => [P[0] + d[0] * t, P[1] + d[1] * t];
        if (!dash.length || Ld < 1e-9) { out.push([at(t0), at(t1)]); continue; }
        // nét gạch bắt đầu tại gốc của từng đường (P = gốc + k·lệch)
        let pos = Math.floor(t0 / Ld) * Ld;
        while (pos < t1) {
          for (const v of dash) {
            const L = Math.abs(v);
            if (v > 0) { const x0 = Math.max(pos, t0), x1 = Math.min(pos + L, t1); if (x1 > x0) out.push([at(x0), at(x1)]); }
            else if (v === 0 && pos >= t0 && pos <= t1) { const x0 = Math.max(pos - dotL / 2, t0), x1 = Math.min(pos + dotL / 2, t1); out.push([at(x0), at(x1)]); }
            pos += L; if (pos >= t1) break;
          }
          if (out.length > MAXSEG) return out;
        }
      }
    }
  }
  return out;
}
// tiện cho chỗ cũ: kind (tên cũ hoặc mã) + tỷ lệ bản vẽ
export function hatchLines(kind, segs, sc, hs) { const n = hatchName(kind); return n ? patLines(n, segs, hatchScale(n, sc, hs)) : []; }
// cỡ đặc trưng của mẫu (để vẽ ô xem trước cho vừa)
export function patSize(name) { if (HB[baseOf(name)]) return HB[baseOf(name)][0] * 0.4; let m = 0; for (const l of PAT[name] || []) { m = Math.max(m, Math.hypot(l[3], l[4]), l.slice(5).reduce((t, v) => t + Math.abs(v), 0) / 2); } return m || 1; }

// ---------- Tự canh gốc lát: thử nhiều điểm gốc, chọn chỗ ít mẩu vụn nhất (mẩu < 30% viên) ----------
// các viên (đa giác, hệ mẫu, đã nhân s) phủ khung bb; null nếu mẫu không phải ván, gạch
function cellsOf(name, s) {
  const M = MAPS[name]; if (M && M.base) name = M.base;
  if (HB[name]) {
    const L = HB[name][0] * s, W = HB[name][1] * s;
    return { area: L * W, corners: [[0, 0], [L, 0], [L, W], [0, W], [L, W - L], [L + W, W - L], [L + W, W]],
      gen(bb) {
        const AB = (X, Y) => [(X + Y) / (2 * W), (X - Y) / (2 * L)]; let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
        for (const [X, Y] of [[bb[0], bb[1]], [bb[2], bb[1]], [bb[0], bb[3]], [bb[2], bb[3]]]) { const [a, b] = AB(...rotM45([X, Y])); a0 = Math.min(a0, a); a1 = Math.max(a1, a); b0 = Math.min(b0, b); b1 = Math.max(b1, b); }
        const out = [];
        for (let a = Math.floor(a0) - 2; a <= Math.ceil(a1) + 2; a++) for (let b = Math.floor(b0) - 2; b <= Math.ceil(b1) + 2; b++) {
          const ox = a * W + b * L, oy = a * W - b * L;
          out.push([[ox, oy], [ox + L, oy], [ox + L, oy + W], [ox, oy + W]].map(rot45));
          out.push([[ox + L, oy + W - L], [ox + L + W, oy + W - L], [ox + L + W, oy + W], [ox + L, oy + W]].map(rot45));
        }
        return out;
      } };
  }
  const ml = /^GACH_LG_(\d+)X(\d+)$/.exec(name);
  if (ml) { const a = +ml[2] / 2 * s, w = a * Math.sqrt(3), hx = (cx, cy) => [[cx, cy - a], [cx + w / 2, cy - a / 2], [cx + w / 2, cy + a / 2], [cx, cy + a], [cx - w / 2, cy + a / 2], [cx - w / 2, cy - a / 2]];
    return { area: 1.5 * w * a, corners: hx(0, 0),
      gen(bb) { const out = []; for (let j = Math.floor(bb[1] / (1.5 * a)) - 1; j <= Math.ceil(bb[3] / (1.5 * a)) + 1; j++) { const sh = j * w / 2; for (let i = Math.floor((bb[0] - sh) / w) - 1; i <= Math.ceil((bb[2] - sh) / w) + 1; i++) out.push(hx(i * w + sh, j * 1.5 * a)); } return out; } }; }
  const mb = /^GACH_BH_(\d+)X\d+$/.exec(name);
  if (mb) { const S = +mb[1] * s, r = (BH.find((b) => b[0] === +mb[1]) || [0, 0])[1] / 2 * s;
    return { area: S * S - 2 * r * r, corners: [[0, 0], [r, 0], [0, r]],
      gen(bb) { const out = []; for (let j = Math.floor(bb[1] / S) - 1; j <= Math.ceil(bb[3] / S) + 1; j++) for (let i = Math.floor(bb[0] / S) - 1; i <= Math.ceil(bb[2] / S) + 1; i++) { const x = i * S, y = j * S; out.push([[x + r, y], [x + S - r, y], [x + S, y + r], [x + S, y + S - r], [x + S - r, y + S], [x + r, y + S], [x, y + S - r], [x, y + r]]); } return out; } }; }
  let W, H, f;
  if (M && M.cell) { W = M.cell[0] * s; H = M.cell[1] * s; f = M.cell[2] || 0; }
  else if (/^SAN_\d+X\d+$/.test(name)) { const m = /^SAN_(\d+)X(\d+)$/.exec(name); W = +m[1] * s; H = +m[2] * s; f = 1 / 3; } // ván sàn so le 1/3
  else { const m = /^GACH_(\d+)X(\d+)(_SL)?$/.exec(name); if (!m) return null; W = +m[1] * s; H = +m[2] * s; f = m[3] ? 0.5 : 0; }
  const nf = f ? Math.round(1 / f) : 1, corners = []; for (let i = 0; i < nf; i++) corners.push([i * f * W, 0]);
  return { area: W * H, corners, // hàng j lệch j·f·W (so le nửa viên, 1/3 ván)
    gen(bb) { const out = []; for (let j = Math.floor(bb[1] / H) - 1; j <= Math.ceil(bb[3] / H) + 1; j++) { const sh = f ? ((((-j * f * W) % W) + W) % W) : 0; for (let i = Math.floor((bb[0] - sh) / W) - 1; i <= Math.ceil((bb[2] - sh) / W) + 1; i++) { const x = i * W + sh, y = j * H; out.push([[x, y], [x + W, y], [x + W, y + H], [x, y + H]]); } } return out; } };
}
export const canAlign = (name) => !!cellsOf(name, 1);
// một viên, một ván của mẫu (bảng kê lát sàn, Nam thêm 13/12/2026): { w, h cỡ ghi bảng, a diện tích một viên (mm²), loai, nhan: có viên nhân chèn góc } hoặc null (vật liệu liền: cỏ, sỏi, bê tông…)
export function tileOf(name) {
  const M = MAPS[name], b = baseOf(name);
  if (HB[b]) { const [L, W] = HB[b]; return { w: L, h: W, a: L * W, loai: 'xc' }; }
  if (M && M.cell) return { w: M.cell[0], h: M.cell[1], a: M.cell[0] * M.cell[1], loai: M.nhom === 'go' ? 'go' : 'gach' };
  let m = /^GACH_LG_(\d+)X(\d+)$/.exec(b);
  if (m) { const a = +m[2] / 2, w = a * Math.sqrt(3); return { w: +m[1], h: +m[2], a: 1.5 * w * a, loai: 'lg' }; }
  m = /^GACH_BH_(\d+)X\d+$/.exec(b);
  if (m) return { w: +m[1], h: +m[1], a: +m[1] * +m[1], loai: 'bh', nhan: 1 }; // mỗi ô một viên cắt góc + một viên nhân
  m = /^SAN_(\d+)X(\d+)$/.exec(b); if (m) return { w: +m[1], h: +m[2], a: +m[1] * +m[2], loai: 'go' };
  m = /^GACH_(\d+)X(\d+)(_SL)?$/.exec(b); if (m) return { w: +m[1], h: +m[2], a: +m[1] * +m[2], loai: m[3] ? 'sl' : 'gach' };
  return null;
}
const pArea = (P) => { let a = 0; for (let i = 0; i < P.length; i++) { const p = P[i], q = P[(i + 1) % P.length]; a += p[0] * q[1] - q[0] * p[1]; } return Math.abs(a) / 2; };
// cắt đa giác R (lõm cũng được) theo ô lồi C (Sutherland–Hodgman), lấy diện tích phần chung
function clipArea(R, C) {
  let P = R;
  for (let i = 0; i < C.length && P.length; i++) {
    const a = C[i], b = C[(i + 1) % C.length], side = (p) => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]), out = [];
    for (let j = 0; j < P.length; j++) {
      const p = P[j], q = P[(j + 1) % P.length], sp = side(p), sq = side(q);
      if (sp >= 0) out.push(p);
      if ((sp >= 0) !== (sq >= 0)) { const t = sp / (sp - sq); out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]); }
    }
    P = out;
  }
  return P.length >= 3 ? pArea(P) : 0;
}
// R: biên (hệ thật), pa: góc mẫu. Trả về điểm gốc tốt nhất (hệ thật) hoặc null
export function bestOrigin(name, segs, s, pa = 0) {
  const C = cellsOf(name, s); if (!C) return null;
  const R0 = ringOf(segs); if (R0.length < 3) return null;
  const c = Math.cos(pa), sn = Math.sin(pa), toL = (p) => [p[0] * c + p[1] * sn, -p[0] * sn + p[1] * c], toW = (p) => [p[0] * c - p[1] * sn, p[0] * sn + p[1] * c];
  const R = R0.map(toL); // hệ mẫu, gốc thật ở 0
  const bb = [Infinity, Infinity, -Infinity, -Infinity]; for (const p of R) { bb[0] = Math.min(bb[0], p[0]); bb[1] = Math.min(bb[1], p[1]); bb[2] = Math.max(bb[2], p[0]); bb[3] = Math.max(bb[3], p[1]); }
  const span = Math.max(bb[2] - bb[0], bb[3] - bb[1]); if (span / Math.sqrt(C.area) > 60) return null; // vùng quá to so với viên
  const inR = (p) => { let k = false; for (let i = 0, j = R.length - 1; i < R.length; j = i++) { const a = R[i], b = R[j]; if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0]) k = !k; } return k; };
  const score = (o) => { // o: gốc mẫu trong hệ mẫu
    const B = [bb[0] - o[0], bb[1] - o[1], bb[2] - o[0], bb[3] - o[1]]; let sc = 0;
    for (const cell of C.gen(B)) {
      const P = cell.map((q) => [q[0] + o[0], q[1] + o[1]]);
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const q of P) { x0 = Math.min(x0, q[0]); y0 = Math.min(y0, q[1]); x1 = Math.max(x1, q[0]); y1 = Math.max(y1, q[1]); }
      if (x1 < bb[0] || x0 > bb[2] || y1 < bb[1] || y0 > bb[3]) continue;
      const ins = P.filter(inR).length; if (ins === 4) continue;
      const f = clipArea(R, P) / C.area; if (f > 1e-6 && f < 0.3) sc += 0.3 - f + 0.05; // mẩu vụn: càng nhỏ càng phạt
    }
    return sc;
  };
  const cand = [];
  for (const v of R) for (const k of C.corners) cand.push([v[0] - k[0], v[1] - k[1]]); // một đỉnh viên đặt đúng góc phòng
  const n = 7, ext = C.gen([0, 0, 0, 0]).slice(0, 2).flat(); let ex0 = Infinity, ey0 = Infinity, ex1 = -Infinity, ey1 = -Infinity; for (const q of ext) { ex0 = Math.min(ex0, q[0]); ey0 = Math.min(ey0, q[1]); ex1 = Math.max(ex1, q[0]); ey1 = Math.max(ey1, q[1]); }
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) cand.push([bb[0] + (ex1 - ex0) * i / n, bb[1] + (ey1 - ey0) * j / n]);
  let best = null, bs = Infinity; const t0 = Date.now();
  for (const o of cand) { const v = score(o); if (v < bs - 1e-9) { bs = v; best = o; } if (Date.now() - t0 > 1500) break; }
  return best && toW(best);
}
