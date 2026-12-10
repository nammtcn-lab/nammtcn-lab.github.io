// Hatch theo đúng thư viện mẫu AutoCAD (acadiso.pat). Mỗi mẫu là các họ đường song song:
// góc, điểm gốc, vector lệch giữa 2 đường kề nhau, và chuỗi nét gạch (+ nét, − hở, 0 chấm).
import { PAT } from './hatch-pat.js';
export { PAT };
export const HATCH_NAMES = Object.keys(PAT);
// tên cũ của SADCU → mã AutoCAD
const OLD = { cheo: 'ANSI31', betong: 'AR-CONC', da: 'GRAVEL', kinh: 'GOST_GLASS' };
export const hatchName = (k) => (k ? OLD[k] || (PAT[k] ? k : null) : null);
// hệ số phóng mẫu theo tỷ lệ bản vẽ: mẫu AR-* là kích thước thật (gạch, ván…), còn lại tính theo mm trên giấy
export const hatchScale = (name, sc, hs = 1) => (name.startsWith('AR-') ? 1 : Math.max(sc || 50, 1) * 2 / 3.175) * (hs || 1);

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
export function patSize(name) { let m = 0; for (const l of PAT[name] || []) { m = Math.max(m, Math.hypot(l[3], l[4]), l.slice(5).reduce((t, v) => t + Math.abs(v), 0) / 2); } return m || 1; }
