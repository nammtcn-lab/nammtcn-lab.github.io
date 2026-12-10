// Mẫu hatch: chéo (tường gạch), bê tông, đá, kính. Sinh ra các nét thẳng đã cắt gọn trong biên hình kín.
// Khoảng cách tính theo mm trên giấy × tỷ lệ bản vẽ (sc), nên in ra lúc nào cũng đều tay.
export const HATCHES = [
  { k: 'cheo', name: 'Chéo (tường)' },
  { k: 'betong', name: 'Bê tông' },
  { k: 'da', name: 'Đá' },
  { k: 'kinh', name: 'Kính' },
];

// biên hình: các cạnh đã rải điểm thành đa giác
function ringOf(segs) {
  const pts = [];
  for (const g of segs) {
    if (g.k === 'L') pts.push(g.a);
    else if (g.k === 'C') { for (let i = 0; i < 64; i++) { const t = i / 64 * 2 * Math.PI; pts.push([g.c[0] + g.r * Math.cos(t), g.c[1] + g.r * Math.sin(t)]); } }
    else if (g.k === 'A') {
      let sw = g.ccw ? g.a1 - g.a0 : g.a0 - g.a1; while (sw < 0) sw += 2 * Math.PI; if (!g.ccw) sw = -sw;
      const n = Math.max(2, Math.ceil(Math.abs(sw) / (Math.PI / 24)));
      for (let i = 0; i < n; i++) { const t = g.a0 + sw * i / n; pts.push([g.c[0] + g.r * Math.cos(t), g.c[1] + g.r * Math.sin(t)]); }
    }
  }
  return pts;
}
const inside = (p, R) => { let c = false; for (let i = 0, j = R.length - 1; i < R.length; j = i++) { const a = R[i], b = R[j]; if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; };
// cắt đoạn thẳng p→q theo đa giác (chẵn lẻ), trả về các đoạn nằm trong
function clip(p, q, R) {
  const ts = [0, 1], d = [q[0] - p[0], q[1] - p[1]];
  for (let i = 0, j = R.length - 1; i < R.length; j = i++) {
    const a = R[j], b = R[i], e = [b[0] - a[0], b[1] - a[1]], den = d[0] * e[1] - d[1] * e[0]; if (Math.abs(den) < 1e-12) continue;
    const t = ((a[0] - p[0]) * e[1] - (a[1] - p[1]) * e[0]) / den, u = ((a[0] - p[0]) * d[1] - (a[1] - p[1]) * d[0]) / den;
    if (t > 0 && t < 1 && u >= 0 && u < 1) ts.push(t);
  }
  ts.sort((x, y) => x - y); const out = [];
  for (let i = 0; i < ts.length - 1; i++) { const t0 = ts[i], t1 = ts[i + 1]; if (t1 - t0 < 1e-9) continue; const m = (t0 + t1) / 2; if (inside([p[0] + d[0] * m, p[1] + d[1] * m], R)) out.push([[p[0] + d[0] * t0, p[1] + d[1] * t0], [p[0] + d[0] * t1, p[1] + d[1] * t1]]); }
  return out;
}
// số ngẫu nhiên cố định theo ô lưới, để hatch không nhảy khi vẽ lại
const rnd = (i, j, k) => { let h = (i * 374761393 + j * 668265263 + k * 2147483647) | 0; h = (h ^ (h >>> 13)) * 1274126177 | 0; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

export function hatchLines(kind, segs, sc) {
  const R = ringOf(segs); if (R.length < 3) return [];
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const p of R) { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); }
  const out = [], S = Math.max(sc || 50, 1);
  const lines45 = (gap, off = 0) => { const c0 = Math.floor((x0 - y1) / gap) - 1, c1 = Math.ceil((x1 - y0) / gap) + 1; if (c1 - c0 > 4000) return; for (let c = c0; c <= c1; c++) { const k = c * gap + off; out.push(...clip([y0 - 1 + k, y0 - 1], [y1 + 1 + k, y1 + 1], R)); } };
  const keepIn = (poly) => { if (poly.every((p) => inside(p, R))) for (let i = 0; i < poly.length; i++) out.push([poly[i], poly[(i + 1) % poly.length]]); };
  if (kind === 'cheo') lines45(2 * S); // ANSI31: nét chéo 45°, cách 2mm giấy
  else if (kind === 'betong') { // AR-CONC: tam giác nhỏ + chấm, rải ngẫu nhiên cố định
    const g = 3 * S, i0 = Math.floor(x0 / g), i1 = Math.ceil(x1 / g), j0 = Math.floor(y0 / g), j1 = Math.ceil(y1 / g); if ((i1 - i0) * (j1 - j0) > 20000) return out;
    for (let i = i0; i < i1; i++) for (let j = j0; j < j1; j++) {
      const cx = (i + 0.2 + 0.6 * rnd(i, j, 1)) * g, cy = (j + 0.2 + 0.6 * rnd(i, j, 2)) * g, r = (0.35 + 0.3 * rnd(i, j, 3)) * S, a = rnd(i, j, 4) * 2 * Math.PI;
      keepIn([0, 1, 2].map((k) => [cx + r * Math.cos(a + k * 2.094), cy + r * Math.sin(a + k * 2.094)]));
      for (let k = 0; k < 2; k++) { const px = (i + rnd(i, j, 5 + k)) * g, py = (j + rnd(i, j, 7 + k)) * g, q = 0.08 * S; if (inside([px, py], R)) out.push([[px - q, py], [px + q, py]]); }
    }
  } else if (kind === 'da') { // đá: viên sỏi đa giác lệch
    const g = 4 * S, i0 = Math.floor(x0 / g), i1 = Math.ceil(x1 / g), j0 = Math.floor(y0 / g), j1 = Math.ceil(y1 / g); if ((i1 - i0) * (j1 - j0) > 20000) return out;
    for (let i = i0; i < i1; i++) for (let j = j0; j < j1; j++) {
      const cx = (i + 0.5 + 0.2 * (rnd(i, j, 1) - 0.5)) * g, cy = (j + 0.5 + 0.2 * (rnd(i, j, 2) - 0.5)) * g, n = 5 + Math.floor(rnd(i, j, 3) * 3), a0 = rnd(i, j, 4) * 6.28;
      keepIn(Array.from({ length: n }, (_, k) => { const t = a0 + k / n * 2 * Math.PI, r = g * (0.3 + 0.13 * rnd(i, j, 10 + k)); return [cx + r * Math.cos(t), cy + r * 0.8 * Math.sin(t)]; }));
    }
  } else if (kind === 'kinh') { // kính: từng cụm 3 nét chéo ngắn
    const g = 10 * S, L = 3 * S, sp = 0.6 * S, i0 = Math.floor(x0 / g) - 1, i1 = Math.ceil(x1 / g) + 1, j0 = Math.floor(y0 / g) - 1, j1 = Math.ceil(y1 / g) + 1; if ((i1 - i0) * (j1 - j0) > 20000) return out;
    const u = [Math.SQRT1_2, Math.SQRT1_2], n = [-Math.SQRT1_2, Math.SQRT1_2];
    for (let i = i0; i < i1; i++) for (let j = j0; j < j1; j++) { const cx = (i + (j % 2 ? 0.5 : 0)) * g, cy = j * g * 0.6; for (let k = -1; k <= 1; k++) { const o = [cx + n[0] * k * sp, cy + n[1] * k * sp], l = L * (k ? 0.75 : 1); out.push(...clip([o[0] - u[0] * l / 2, o[1] - u[1] * l / 2], [o[0] + u[0] * l / 2, o[1] + u[1] * l / 2], R)); } }
  }
  return out;
}
