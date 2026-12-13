// Hatch theo đúng thư viện mẫu AutoCAD (acadiso.pat). Mỗi mẫu là các họ đường song song:
// góc, điểm gốc, vector lệch giữa 2 đường kề nhau, và chuỗi nét gạch (+ nét, − hở, 0 chấm).
import { PAT } from './hatch-pat.js';
export { PAT };
// ---------- Sàn gỗ xương cá (Nam thêm 13/12/2026): ván L×W ghép xương cá, ván nằm chéo 45°, kích thước thật (mm) ----------
// Lưới lặp trong hệ ván (ván ngang theo x): e1 = (W, W), e2 = (L, −L). Mỗi ô có 1 ván ngang [0,L]×[0,W] và 1 ván dọc [L,L+W]×[W−L,W].
// Đường biên mọi ván = cạnh dưới + cạnh trái của từng ván (cạnh trên, phải trùng cạnh dưới, trái của ván kề).
export const HB = { 'XC_604X94': [604, 94], 'XC_600X115': [600, 115], 'XC_753X116': [753, 116] };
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
const REAL = new Set([...Object.keys(HB), ...GACH_K]); // mẫu kích thước thật: không nhân tỷ lệ bản vẽ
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
export const HATCH_NAMES = ['SOLID', ...Object.keys(HB), ...GACH_K, ...Object.keys(PAT).filter((k) => k !== 'SOLID' && !REAL.has(k))];
// tên cũ của SADCU → mã AutoCAD
const OLD = { cheo: 'ANSI31', betong: 'AR-CONC', da: 'GRAVEL', kinh: 'GOST_GLASS' };
export const hatchName = (k) => (k ? OLD[k] || (PAT[k] ? k : null) : null);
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
export function patLines(name, segs, s) {
  const def = PAT[name]; if (!def || !def.length) return [];
  const R = ringOf(segs); if (R.length < 3) return [];
  if (HB[name]) { const r = hbLines(HB[name][0], HB[name][1], R, s); if (r) return r; } // xương cá: dựng từng ván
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
export function patSize(name) { if (HB[name]) return HB[name][0] * 0.4; let m = 0; for (const l of PAT[name] || []) { m = Math.max(m, Math.hypot(l[3], l[4]), l.slice(5).reduce((t, v) => t + Math.abs(v), 0) / 2); } return m || 1; }
