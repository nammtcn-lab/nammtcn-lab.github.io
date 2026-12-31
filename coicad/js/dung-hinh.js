// Dựng hình: biến dữ liệu bản vẽ (DwgDatabase của LibreDWG) thành các nét vẽ phẳng
// đã quy về toạ độ thế giới, gom theo lớp + màu + kiểu nét để vẽ nhanh trên canvas.
import { ACI, TCVN3, VNI } from './bang-ma.js';

const TAU = Math.PI * 2;
const FG = -1; // màu "tiền cảnh": trắng trên nền tối, đen trên nền sáng (ACI 7)
const MAX_DEPTH = 16;
const MAX_FLOATS = 60e6; // giới hạn bộ nhớ cho nét vẽ

// ---------- ma trận 2D [a,b,c,d,e,f]: x' = a x + c y + e ; y' = b x + d y + f ----------
const I = [1, 0, 0, 1, 0, 0];
function mul(m, n) {
  return [
    m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1],
    m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3],
    m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5],
  ];
}
const tr = (x, y) => [1, 0, 0, 1, x, y];
const rot = (a) => { const c = Math.cos(a), s = Math.sin(a); return [c, s, -s, c, 0, 0]; };
const sc = (x, y) => [x, 0, 0, y, 0, 0];

// Hệ toạ độ đối tượng (OCS) theo thuật toán "arbitrary axis" của AutoCAD, chiếu xuống mặt XY.
function ocs(n, elev = 0) {
  if (!n) return null;
  let { x, y, z } = n;
  const len = Math.hypot(x, y, z);
  if (!len) return null;
  x /= len; y /= len; z /= len;
  if (Math.abs(x) < 1e-9 && Math.abs(y) < 1e-9 && z > 0) return null;
  let ax;
  if (Math.abs(x) < 1 / 64 && Math.abs(y) < 1 / 64) ax = [z, 0, -x]; // Wy × N  (Wy=(0,1,0))
  else ax = [-y, x, 0]; // Wz × N
  let l = Math.hypot(ax[0], ax[1], ax[2]);
  ax = [ax[0] / l, ax[1] / l, ax[2] / l];
  const ay = [y * ax[2] - z * ax[1], z * ax[0] - x * ax[2], x * ax[1] - y * ax[0]];
  return [ax[0], ax[1], ay[0], ay[1], x * elev, y * elev];
}
function withOcs(m, n, elev) {
  const o = ocs(n, elev);
  return o ? mul(m, o) : m;
}

// ---------- chữ ----------
function convertMap(s, map) {
  let out = '';
  for (let i = 0; i < s.length; i++) {
    const two = s.substr(i, 2);
    if (two.length === 2 && map[two] !== undefined) { out += map[two]; i++; continue; }
    const one = s[i];
    out += map[one] !== undefined ? map[one] : one;
  }
  return out;
}
function percentCodes(s) {
  return s.replace(/%%(\d{3}|[cdpouCDPOU%])/g, (m, k) => {
    if (/^\d{3}$/.test(k)) return String.fromCharCode(+k);
    switch (k.toLowerCase()) {
      case 'c': return 'Ø';
      case 'd': return '°';
      case 'p': return '±';
      case '%': return '%';
      default: return '';
    }
  });
}
function unicodeEscapes(s) {
  return s.replace(/\\U\+([0-9a-fA-F]{4})/g, (m, h) => String.fromCharCode(parseInt(h, 16)))
    .replace(/\\M\+[0-9a-fA-F](\w{4})/g, '');
}
export function mtextPlain(s) {
  if (!s) return '';
  s = unicodeEscapes(s);
  let out = '';
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (ch === '\\') {
      const n = s[i + 1];
      if (n === undefined) break;
      if (n === 'P' || n === 'n') { out += '\n'; i++; continue; }
      if (n === '~') { out += ' '; i++; continue; }
      if (n === '\\' || n === '{' || n === '}') { out += n; i++; continue; }
      if ('LlOoKk'.includes(n)) { i++; continue; }
      if (n === 'S') { // phân số \Sa^b;
        const end = s.indexOf(';', i);
        const body = end > 0 ? s.slice(i + 2, end) : s.slice(i + 2);
        out += body.replace(/[\^#\/]/, '/').replace(/^\s+|\s+$/g, '');
        i = end > 0 ? end : s.length; continue;
      }
      if ('fFHhWwQqTtAaCcpX'.includes(n)) {
        const end = s.indexOf(';', i);
        if (n === 'X') { out += '\n'; i++; continue; }
        i = end > 0 ? end : i + 1; continue;
      }
      i++; continue;
    }
    if (ch === '{' || ch === '}') continue;
    out += ch;
  }
  return percentCodes(out);
}

// ---------- hình học cơ bản ----------
function arcPts(cx, cy, r, a0, a1, out, segFull = 96) {
  let sweep = a1 - a0;
  if (sweep <= 0) sweep += TAU;
  if (sweep > TAU) sweep = TAU;
  const n = Math.max(2, Math.ceil((sweep / TAU) * segFull));
  for (let i = 0; i <= n; i++) {
    const a = a0 + (sweep * i) / n;
    out.push(cx + r * Math.cos(a), cy + r * Math.sin(a));
  }
  return out;
}
function bulgeSeg(x0, y0, x1, y1, b, out) {
  // out đã có (x0,y0); thêm các điểm trung gian + (x1,y1)
  if (!b || Math.abs(b) < 1e-9) { out.push(x1, y1); return; }
  const th = 4 * Math.atan(b);
  const dx = x1 - x0, dy = y1 - y0, c = Math.hypot(dx, dy);
  if (c < 1e-12) { out.push(x1, y1); return; }
  const r = c / (2 * Math.sin(th / 2));
  const mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
  const h = r * Math.cos(th / 2); // khoảng cách tâm tới dây cung (có dấu)
  const cx = mx - (dy / c) * h, cy = my + (dx / c) * h;
  const a0 = Math.atan2(y0 - cy, x0 - cx);
  const n = Math.max(2, Math.ceil((Math.abs(th) / TAU) * 96));
  for (let i = 1; i <= n; i++) {
    const a = a0 + (th * i) / n;
    out.push(cx + Math.abs(r) * Math.cos(a), cy + Math.abs(r) * Math.sin(a));
  }
  out[out.length - 2] = x1; out[out.length - 1] = y1;
}
function polyBulge(verts, closed) {
  const out = [];
  const n = verts.length;
  if (!n) return out;
  out.push(verts[0].x, verts[0].y);
  const last = closed ? n : n - 1;
  for (let i = 0; i < last; i++) {
    const a = verts[i], b = verts[(i + 1) % n];
    bulgeSeg(a.x, a.y, b.x, b.y, a.bulge || 0, out);
  }
  return out;
}
function deBoor(deg, pts, knots, w, t) {
  const n = pts.length;
  let k = deg;
  while (k < n - 1 && t >= knots[k + 1]) k++;
  const d = [];
  for (let j = 0; j <= deg; j++) {
    const p = pts[k - deg + j], ww = w ? w[k - deg + j] ?? 1 : 1;
    d.push([p.x * ww, p.y * ww, ww]);
  }
  for (let r = 1; r <= deg; r++) {
    for (let j = deg; j >= r; j--) {
      const i = k - deg + j;
      const den = knots[i + deg - r + 1] - knots[i];
      const a = den ? (t - knots[i]) / den : 0;
      for (let q = 0; q < 3; q++) d[j][q] = (1 - a) * d[j - 1][q] + a * d[j][q];
    }
  }
  const r = d[deg];
  return [r[0] / r[2], r[1] / r[2]];
}
function splinePts(e) {
  const deg = e.degree || 3;
  const cps = e.controlPoints || [];
  const knots = e.knots || [];
  const out = [];
  if (cps.length > deg && knots.length === cps.length + deg + 1) {
    const t0 = knots[deg], t1 = knots[cps.length];
    const n = Math.min(4000, Math.max(16, (cps.length - deg) * 20));
    const w = e.weights && e.weights.length === cps.length ? e.weights : null;
    for (let i = 0; i <= n; i++) {
      const t = i === n ? t1 - 1e-12 * Math.abs(t1 || 1) : t0 + ((t1 - t0) * i) / n;
      const p = deBoor(deg, cps, knots, w, Math.min(t, t1));
      out.push(p[0], p[1]);
    }
    if (cps.length) { const l = cps[cps.length - 1]; if ((e.flag & 1) === 0 && knots[knots.length - 1] === knots[knots.length - 1 - deg]) { out[out.length - 2] = l.x; out[out.length - 1] = l.y; } }
    return out;
  }
  const fp = e.fitPoints && e.fitPoints.length ? e.fitPoints : cps;
  return catmull(fp, (e.flag & 1) === 1);
}
function catmull(p, closed) {
  const out = [];
  const n = p.length;
  if (n < 2) return out;
  if (n === 2) return [p[0].x, p[0].y, p[1].x, p[1].y];
  const get = (i) => closed ? p[(i + n) % n] : p[Math.max(0, Math.min(n - 1, i))];
  const segs = closed ? n : n - 1;
  out.push(p[0].x, p[0].y);
  for (let i = 0; i < segs; i++) {
    const p0 = get(i - 1), p1 = get(i), p2 = get(i + 1), p3 = get(i + 2);
    for (let s = 1; s <= 12; s++) {
      const t = s / 12, t2 = t * t, t3 = t2 * t;
      const f = (a, b, c, d) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
      out.push(f(p0.x, p1.x, p2.x, p3.x), f(p0.y, p1.y, p2.y, p3.y));
    }
  }
  return out;
}
function ellipsePts(cx, cy, mx, my, ratio, t0, t1, neg) {
  let nx = -my * ratio, ny = mx * ratio;
  if (neg) { nx = -nx; ny = -ny; }
  let sweep = t1 - t0;
  if (sweep <= 1e-12) sweep += TAU;
  if (sweep > TAU) sweep = TAU;
  const n = Math.max(8, Math.ceil((sweep / TAU) * 128));
  const out = [];
  for (let i = 0; i <= n; i++) {
    const t = t0 + (sweep * i) / n, c = Math.cos(t), s = Math.sin(t);
    out.push(cx + mx * c + nx * s, cy + my * c + ny * s);
  }
  return out;
}

// ---------- gạch mặt cắt (hatch) ----------
function rev2(a) { const r = []; for (let i = a.length - 2; i >= 0; i -= 2) r.push(a[i], a[i + 1]); return r; }
function hatchLoops(e) {
  const loops = [];
  for (const bp of e.boundaryPaths || []) {
    if (bp.vertices) {
      const pts = polyBulge(bp.vertices, true);
      if (pts.length >= 6) loops.push(pts);
      continue;
    }
    const pts = [];
    for (const ed of bp.edges || []) {
      let seg = null;
      if (ed.type === 1) seg = [ed.start.x, ed.start.y, ed.end.x, ed.end.y];
      else if (ed.type === 2) {
        const a0 = ed.startAngle, a1 = ed.endAngle;
        if (ed.isCCW === false) seg = rev2(arcPts(ed.center.x, ed.center.y, ed.radius, -a1, -a0, []));
        else seg = arcPts(ed.center.x, ed.center.y, ed.radius, a0, a1, []);
      } else if (ed.type === 3) {
        const mx = ed.end.x, my = ed.end.y;
        const ratio = ed.lengthOfMinorAxis;
        if (ed.isCCW === false) seg = rev2(ellipsePts(ed.center.x, ed.center.y, mx, my, ratio, -ed.endAngle, -ed.startAngle, false));
        else seg = ellipsePts(ed.center.x, ed.center.y, mx, my, ratio, ed.startAngle, ed.endAngle, false);
      } else if (ed.type === 4) {
        seg = splinePts({ degree: ed.degree, controlPoints: ed.controlPoints, knots: ed.knots, weights: ed.controlPoints?.some((c) => c.weight != null) ? ed.controlPoints.map((c) => c.weight ?? 1) : null, fitPoints: ed.fitDatum, flag: 0 });
      }
      if (!seg || seg.length < 2) continue;
      if (pts.length >= 2) {
        const lx = pts[pts.length - 2], ly = pts[pts.length - 1];
        const d0 = Math.hypot(seg[0] - lx, seg[1] - ly), d1 = Math.hypot(seg[seg.length - 2] - lx, seg[seg.length - 1] - ly);
        if (d1 < d0) seg = rev2(seg);
        const start = Math.hypot(seg[0] - lx, seg[1] - ly) < 1e-9 ? 2 : 0;
        for (let i = start; i < seg.length; i++) pts.push(seg[i]);
      } else for (let i = 0; i < seg.length; i++) pts.push(seg[i]);
    }
    if (pts.length >= 6) loops.push(pts);
  }
  return loops;
}
function hatchPatternSegs(loops, defs, limit) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const L of loops) for (let i = 0; i < L.length; i += 2) {
    if (L[i] < minX) minX = L[i]; if (L[i] > maxX) maxX = L[i];
    if (L[i + 1] < minY) minY = L[i + 1]; if (L[i + 1] > maxY) maxY = L[i + 1];
  }
  const segs = [];
  let lineBudget = 4000;
  for (const d of defs) {
    const dx = Math.cos(d.angle), dy = Math.sin(d.angle);
    const nx = -dy, ny = dx;
    const bx = d.base?.x || 0, by = d.base?.y || 0;
    const ox = d.offset?.x || 0, oy = d.offset?.y || 0;
    let on = ox * nx + oy * ny; // khoảng cách giữa các đường
    let od = ox * dx + oy * dy; // độ lệch pha
    if (Math.abs(on) < 1e-9) continue;
    if (on < 0) { on = -on; od = -od; }
    const bn = bx * nx + by * ny, bd = bx * dx + by * dy;
    // dải pháp tuyến của khung bao
    const cs = [[minX, minY], [maxX, minY], [minX, maxY], [maxX, maxY]].map(([x, y]) => x * nx + y * ny);
    const smin = Math.min(...cs), smax = Math.max(...cs);
    const k0 = Math.ceil((smin - bn) / on), k1 = Math.floor((smax - bn) / on);
    if (k1 - k0 > lineBudget) return null;
    lineBudget -= Math.max(0, k1 - k0);
    const dashes = (d.dashLengths || []).filter((v) => isFinite(v));
    let period = 0; for (const v of dashes) period += Math.abs(v);
    const dotLen = period ? period * 0.02 : 0;
    for (let k = k0; k <= k1; k++) {
      const s = bn + k * on;
      const phase = bd + k * od;
      const us = [];
      for (const L of loops) {
        const n = L.length;
        for (let i = 0; i < n; i += 2) {
          const x0 = L[i], y0 = L[i + 1];
          const j = (i + 2) % n, x1 = L[j], y1 = L[j + 1];
          const s0 = x0 * nx + y0 * ny, s1 = x1 * nx + y1 * ny;
          if ((s0 <= s && s < s1) || (s1 <= s && s < s0)) {
            const t = (s - s0) / (s1 - s0);
            us.push((x0 + (x1 - x0) * t) * dx + (y0 + (y1 - y0) * t) * dy);
          }
        }
      }
      if (us.length < 2) continue;
      us.sort((a, b) => a - b);
      for (let i = 0; i + 1 < us.length; i += 2) {
        const u0 = us[i], u1 = us[i + 1];
        if (!dashes.length || period < 1e-12) { push(u0, u1); continue; }
        let u = phase + Math.floor((u0 - phase) / period) * period;
        let guard = 0;
        while (u < u1 && guard++ < 5000) {
          for (const v of dashes) {
            const len = Math.abs(v);
            if (v > 0) { const a = Math.max(u, u0), b = Math.min(u + len, u1); if (b > a) push(a, b); }
            else if (v === 0) { if (u >= u0 && u <= u1) push(u, Math.min(u + dotLen, u1)); }
            u += len;
            if (u >= u1) break;
          }
        }
        if (segs.length > limit) return null;
      }
      function push(a, b) { segs.push(dx * a + nx * s, dy * a + ny * s, dx * b + nx * s, dy * b + ny * s); }
    }
  }
  return segs;
}

// ---------- dựng cảnh ----------
export function buildScene(db, opts = {}) {
  const header = db.header || {};
  const layers = [];
  const layerIdx = new Map();
  const layerInfo = new Map();
  for (const L of db.tables?.LAYER?.entries || []) {
    const ci = L.colorIndex ?? 7;
    // LibreDWG hay trả color = trắng cho mọi lớp → chỉ tin color khi khác trắng (màu thật/true color)
    let rgb = ACI[Math.abs(ci)] ?? 0xffffff;
    if (typeof L.color === 'number' && L.color > 0 && L.color < 0xffffff) rgb = L.color;
    if (rgb === 0xffffff || rgb === 0) rgb = FG;
    const on = !(ci < 0 || L.off || L.frozen);
    layerIdx.set(L.name.toUpperCase(), layers.length);
    layers.push({ name: L.name, rgb, on, count: 0 });
    layerInfo.set(L.name.toUpperCase(), { rgb, ltype: L.lineType || 'Continuous' });
  }
  const getLayer = (name) => {
    const k = (name || '0').toUpperCase();
    let i = layerIdx.get(k);
    if (i === undefined) {
      i = layers.length; layerIdx.set(k, i);
      layers.push({ name: name || '0', rgb: FG, on: true, count: 0 });
      layerInfo.set(k, { rgb: FG, ltype: 'Continuous' });
    }
    return i;
  };

  // kiểu đường
  const ltypes = new Map();
  for (const lt of db.tables?.LTYPE?.entries || []) ltypes.set(lt.name.toUpperCase(), lt);
  const ltscale = header.LTSCALE > 0 ? header.LTSCALE : 1;
  const dashCache = new Map();
  function dashFor(name, scale) {
    if (!name) return null;
    const u = name.toUpperCase();
    if (u === 'CONTINUOUS' || u === 'BYLAYER' || u === 'BYBLOCK') return null;
    const lt = ltypes.get(u);
    if (!lt || !lt.pattern || lt.pattern.length < 2) return null;
    const key = u + '@' + scale.toPrecision(4);
    if (dashCache.has(key)) return dashCache.get(key);
    const els = lt.pattern.map((p) => p.elementLength).filter((v) => isFinite(v));
    let total = 0; for (const v of els) total += Math.abs(v);
    if (total <= 0) { dashCache.set(key, null); return null; }
    // gom thành [nét, hở, nét, hở...]
    const arr = [];
    for (const v of els) {
      const isDash = v >= 0;
      const len = v === 0 ? total * 0.01 : Math.abs(v);
      const wantDash = arr.length % 2 === 0;
      if (isDash === wantDash) arr.push(len);
      else if (arr.length) arr[arr.length - 1] += len;
      else { arr.push(0, len); }
    }
    if (arr.length % 2) { if (arr.length > 1) { arr[0] += 0; arr.push(0); } else arr.push(0); }
    const d = { k: key, a: arr.map((v) => v * scale * ltscale) };
    dashCache.set(key, d);
    return d;
  }

  // khối
  const blocksByName = new Map(), blocksByHandle = new Map();
  let modelHandle = null;
  for (const b of db.tables?.BLOCK_RECORD?.entries || []) {
    blocksByName.set((b.name || '').toUpperCase(), b);
    blocksByHandle.set(b.handle, b);
    if (/^\*model_space$/i.test(b.name)) modelHandle = b.handle;
  }

  // XCLIP: khối bị cắt bởi khung (SPATIAL_FILTER) → chỉ hiện phần trong khung
  const clipByInsert = new Map();
  {
    const dicts = new Map();
    for (const d of db.objects?.DICTIONARY || []) dicts.set(d.handle, d);
    for (const f of db.objects?.SPATIAL_FILTER || []) {
      let h = f.ownerHandle, guard = 0;
      while (dicts.has(h) && guard++ < 6) h = dicts.get(h).ownerHandle;
      const v = f.vertices || [];
      if (!h || v.length < 2) continue;
      const poly = v.length === 2
        ? [v[0].x, v[0].y, v[1].x, v[0].y, v[1].x, v[1].y, v[0].x, v[1].y]
        : v.flatMap((q) => [q.x, q.y]);
      clipByInsert.set(h, poly);
    }
  }
  const clipStack = [];
  const inPoly = (x, y, P) => {
    let c = false;
    for (let i = 0, j = P.length - 2; i < P.length; j = i, i += 2) {
      const yi = P[i + 1], yj = P[j + 1];
      if ((yi > y) !== (yj > y) && x < (P[j] - P[i]) * (y - yi) / (yj - yi) + P[i]) c = !c;
    }
    return c;
  };
  const inClip = (x, y) => { for (const P of clipStack) if (!inPoly(x, y, P)) return false; return true; };
  // cắt một nét gấp khúc (toạ độ thế giới) theo các khung cắt → các đoạn nằm trong
  function clipPoly(arr) {
    let parts = [arr];
    for (const P of clipStack) {
      const out = [];
      for (const a of parts) {
        let cur = null;
        for (let i = 0; i + 3 < a.length; i += 2) {
          const x0 = a[i], y0 = a[i + 1], x1 = a[i + 2], y1 = a[i + 3];
          const ts = [0, 1];
          for (let k = 0, j = P.length - 2; k < P.length; j = k, k += 2) {
            const ex = P[k] - P[j], ey = P[k + 1] - P[j + 1], dx = x1 - x0, dy = y1 - y0;
            const den = dx * ey - dy * ex;
            if (Math.abs(den) < 1e-12) continue;
            const t = ((P[j] - x0) * ey - (P[j + 1] - y0) * ex) / den;
            const u = ((P[j] - x0) * dy - (P[j + 1] - y0) * dx) / den;
            if (t > 0 && t < 1 && u >= 0 && u <= 1) ts.push(t);
          }
          ts.sort((p, q) => p - q);
          for (let k = 0; k + 1 < ts.length; k++) {
            const ta = ts[k], tb = ts[k + 1];
            if (tb - ta < 1e-9) continue;
            const tm = (ta + tb) / 2;
            const inside = inPoly(x0 + (x1 - x0) * tm, y0 + (y1 - y0) * tm, P);
            const ax = x0 + (x1 - x0) * ta, ay = y0 + (y1 - y0) * ta, bx = x0 + (x1 - x0) * tb, by = y0 + (y1 - y0) * tb;
            if (inside) {
              if (!cur) { cur = [ax, ay]; }
              cur.push(bx, by);
            } else if (cur) { if (cur.length >= 4) out.push(cur); cur = null; }
          }
        }
        if (cur && cur.length >= 4) out.push(cur);
      }
      parts = out;
    }
    return parts;
  }

  // chữ: kiểu chữ → mã hoá TCVN3/VNI
  const styleEnc = new Map();
  for (const st of db.tables?.STYLE?.entries || []) {
    const f = ((st.font || '') + ' ' + (st.name || '')).toLowerCase();
    let enc = null;
    if (/(^|[\s\\/])vni[-_ ]/.test(f)) enc = VNI;
    else if (/(^|[\s\\/])\.?vn[a-z]/.test(f) && !/vni/.test(f)) enc = TCVN3;
    styleEnc.set((st.name || '').toUpperCase(), { enc, wf: st.widthFactor || 1 });
  }
  const forceEnc = opts.encoding === 'tcvn3' ? TCVN3 : opts.encoding === 'vni' ? VNI : null;
  function decodeText(s, style) {
    if (!s) return '';
    const info = styleEnc.get((style || 'STANDARD').toUpperCase());
    const enc = forceEnc || info?.enc;
    if (enc) s = convertMap(s, enc);
    return s;
  }

  const buckets = new Map(); // key → {layer, rgb, dash, polys: [] (mảng số)}
  const fillBuckets = new Map();
  const texts = [];
  const points = [];
  const infinite = [];
  const unsupported = {};
  let floatCount = 0, truncated = false, entityCount = 0;

  function bucket(map, layer, rgb, dash) {
    const key = layer + '|' + rgb + '|' + (dash ? dash.k : '');
    let b = map.get(key);
    if (!b) { b = { layer, rgb, dash: dash ? dash.a : null, polys: [] }; map.set(key, b); }
    return b;
  }

  function resolve(e, ctx) {
    const layerName = e.layer === '0' && ctx.layer ? ctx.layer : e.layer || '0';
    const li = getLayer(layerName);
    const info = layerInfo.get(layerName.toUpperCase());
    let rgb;
    const ci = e.colorIndex;
    if (typeof e.color === 'number') rgb = e.color;
    else if (ci === 0) rgb = ctx.rgb ?? FG;
    else if (ci == null || ci === 256 || ci > 256 || ci < 0) rgb = info.rgb;
    else rgb = ACI[ci];
    if (rgb === 0xffffff || rgb === 0) rgb = FG;
    let ltn = e.lineType;
    if (!ltn || /^bylayer$/i.test(ltn)) ltn = info.ltype;
    else if (/^byblock$/i.test(ltn)) ltn = ctx.ltype || 'Continuous';
    return { li, layerName, rgb, ltn };
  }

  function emit(m, pts, closed, r, ctx, e) {
    if (truncated || !pts || pts.length < 4) return;
    const n = pts.length / 2;
    const arr = new Array(pts.length + (closed ? 2 : 0));
    for (let i = 0; i < n; i++) {
      const x = pts[2 * i], y = pts[2 * i + 1];
      arr[2 * i] = m[0] * x + m[2] * y + m[4];
      arr[2 * i + 1] = m[1] * x + m[3] * y + m[5];
    }
    if (closed) { arr[pts.length] = arr[0]; arr[pts.length + 1] = arr[1]; }
    const dash = dashFor(r.ltn, (e.lineTypeScale > 0 ? e.lineTypeScale : 1) * ctx.ls);
    const pieces = clipStack.length ? clipPoly(arr) : [arr];
    if (!pieces.length) return;
    const bk = bucket(buckets, r.li, r.rgb, dash);
    for (const a of pieces) { bk.polys.push(a); floatCount += a.length + 1; }
    layers[r.li].count++;
    if (floatCount > MAX_FLOATS) truncated = true;
  }
  function emitFill(m, loops, r, alpha = 1) {
    if (truncated || !loops.length) return;
    const b = bucket(fillBuckets, r.li, r.rgb, null);
    b.alpha = alpha;
    const loopsW = [];
    for (const pts of loops) {
      const arr = new Array(pts.length);
      for (let i = 0; i < pts.length; i += 2) {
        const x = pts[i], y = pts[i + 1];
        arr[i] = m[0] * x + m[2] * y + m[4];
        arr[i + 1] = m[1] * x + m[3] * y + m[5];
      }
      loopsW.push(arr);
      floatCount += arr.length + 1;
    }
    if (clipStack.length) {                       // vùng tô: bỏ nếu tâm nằm ngoài khung cắt
      const p = loopsW[0]; let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (let i = 0; i < p.length; i += 2) { if (p[i] < x0) x0 = p[i]; if (p[i] > x1) x1 = p[i]; if (p[i + 1] < y0) y0 = p[i + 1]; if (p[i + 1] > y1) y1 = p[i + 1]; }
      if (!inClip((x0 + x1) / 2, (y0 + y1) / 2)) return;
    }
    b.polys.push(loopsW);
    layers[r.li].count++;
  }
  function emitText(m, x, y, h, rotation, str, r, extra) {
    if (!str || !(h > 0)) return;
    const wx = m[0] * x + m[2] * y + m[4], wy = m[1] * x + m[3] * y + m[5];
    if (clipStack.length && !inClip(wx, wy)) return;
    // hướng trục x và y của chữ sau biến đổi
    const cx = Math.cos(rotation), sx = Math.sin(rotation);
    const ux = m[0] * cx + m[2] * sx, uy = m[1] * cx + m[3] * sx;
    const vx = -m[0] * sx + m[2] * cx, vy = -m[1] * sx + m[3] * cx;
    const ulen = Math.hypot(ux, uy), vlen = Math.hypot(vx, vy);
    const mirrored = ux * vy - uy * vx < 0;
    texts.push({
      l: r.li, c: r.rgb, x: wx, y: wy, h: h * vlen, r: Math.atan2(uy, ux), s: str,
      wf: (extra.wf || 1) * (ulen / (vlen || 1)), ob: extra.ob || 0, mir: mirrored,
      ha: extra.ha ?? 0, va: extra.va ?? 0, at: extra.at || 0, w: (extra.w || 0) * ulen, ls: extra.ls || 1, k: extra.k,
    });
    layers[r.li].count++;
  }

  function textEntity(e, m, r, ctx, t) {
    // t: đối tượng có các trường của TEXT (TEXT, ATTRIB.text)
    const mm = withOcs(m, t.extrusionDirection, 0);
    let ha = t.halign || 0, va = t.valign || 0;
    let p = t.startPoint;
    if ((ha || va) && t.endPoint && !(ha === 3 || ha === 5)) p = t.endPoint;
    if (ha === 3 || ha === 5) { ha = 0; va = 0; }
    if (ha === 4) { ha = 1; va = 2; }
    const st = styleEnc.get((t.styleName || 'STANDARD').toUpperCase());
    const str = percentCodes(decodeText(t.text, t.styleName));
    emitText(mm, p.x, p.y, t.textHeight, t.rotation || 0, str, r, { ha, va, wf: (t.xScale || st?.wf || 1), ob: t.obliqueAngle || 0, k: 'T' });
  }

  // ---------- chỉnh dim: cỡ chữ, cỡ đuôi, khoảng cách số tới nét ----------
  const kText = opts.dimText ?? 1, kArrow = opts.dimArrow ?? 1, kGap = opts.dimGap ?? 1;
  const dimStats = { txt: [], asz: [], rgb: new Map(), dec: [], pts: [] };
  function dimInfo(e) {
    const t = (e.dimensionType || 0) & 7;
    const p = e.definitionPoint, a = e.subDefinitionPoint1, b = e.subDefinitionPoint2;
    if ((t === 0 || t === 1) && p && a && b) {
      let ux, uy;
      if (t === 0) { ux = Math.cos(e.rotationAngle || 0); uy = Math.sin(e.rotationAngle || 0); }
      else { const L = Math.hypot(b.x - a.x, b.y - a.y) || 1; ux = (b.x - a.x) / L; uy = (b.y - a.y) / L; }
      const proj = (q) => { const k = (q.x - p.x) * ux + (q.y - p.y) * uy; return { x: p.x + ux * k, y: p.y + uy * k }; };
      const E1 = proj(a), E2 = proj(b);
      return { lin: true, px: p.x, py: p.y, ux, uy, nx: -uy, ny: ux, E: [E1, E2], len: Math.hypot(E2.x - E1.x, E2.y - E1.y) };
    }
    return { lin: false };
  }
  function scalePts(pts, cx, cy, k) { return pts.map((q) => ({ ...q, x: cx + (q.x - cx) * k, y: cy + (q.y - cy) * k })); }
  function adjustDimChild(e, D) {
    const isText = e.type === 'MTEXT' || e.type === 'TEXT';
    if (isText) {
      dimStats.txt.push(e.textHeight || 0);
      const m = /^\s*\d+(?:[.,](\d+))?\s*$/.exec(mtextPlain(e.text || ''));
      if (m) dimStats.dec.push(m[1] ? m[1].length : 0);
    }
    if (kText === 1 && kArrow === 1 && kGap === 1) return e;
    if (e.type === 'MTEXT' || e.type === 'TEXT') {
      const h = e.textHeight || 0, h2 = h * kText;
      const key = e.type === 'MTEXT' ? 'insertionPoint' : ((e.halign || e.valign) && e.endPoint && !(e.halign === 3 || e.halign === 5) ? 'endPoint' : 'startPoint');
      const P = e[key];
      let nP = P;
      if (D.lin && P) {
        const rot = e.type === 'MTEXT' ? (e.direction && (e.direction.x || e.direction.y) ? Math.atan2(e.direction.y, e.direction.x) : e.rotation || 0) : e.rotation || 0;
        const upn = -Math.sin(rot) * D.nx + Math.cos(rot) * D.ny; // trục "lên" của chữ chiếu lên pháp tuyến dim
        let k = 0; // tâm chữ = điểm chèn + up * k * h
        if (e.type === 'MTEXT') { const at = e.attachmentPoint || 1; k = at <= 3 ? -0.5 : at <= 6 ? 0 : 0.5; }
        else { const va = e.valign || 0; k = va === 3 ? -0.5 : va === 2 ? 0 : 0.5; }
        const d = (P.x - D.px) * D.nx + (P.y - D.py) * D.ny;
        const c = d + upn * k * h;
        const gap = Math.abs(c) - h / 2;
        if (gap > -h * 0.05) {
          const sg = c >= 0 ? 1 : -1;
          const c2 = sg * (Math.max(gap, 0) * kGap + h2 / 2);
          const d2 = c2 - upn * k * h2;
          nP = { ...P, x: P.x + (d2 - d) * D.nx, y: P.y + (d2 - d) * D.ny };
        }
      }
      return { ...e, textHeight: h2, [key]: nP, rectWidth: e.rectWidth ? e.rectWidth * kText : e.rectWidth };
    }
    if (kArrow === 1) return e;
    if (e.type === 'INSERT') { dimStats.asz.push(Math.abs(e.xScale || 1)); return { ...e, xScale: (e.xScale || 1) * kArrow, yScale: (e.yScale || 1) * kArrow }; }
    if (e.type === 'SOLID') {
      const cs = [e.corner1, e.corner2, e.corner3, e.corner4 || e.corner3];
      const cx = (cs[0].x + cs[1].x + cs[2].x + cs[3].x) / 4, cy = (cs[0].y + cs[1].y + cs[2].y + cs[3].y) / 4;
      let tip = cs[0], best = -1;
      for (const q of cs) { const dd = Math.hypot(q.x - cx, q.y - cy); if (dd > best) { best = dd; tip = q; } }
      const [c1, c2, c3, c4] = scalePts(cs, tip.x, tip.y, kArrow);
      return { ...e, corner1: c1, corner2: c2, corner3: c3, corner4: c4 };
    }
    if (e.type === 'LINE' && D.lin) {
      const a = e.startPoint, b = e.endPoint;
      const L = Math.hypot(b.x - a.x, b.y - a.y);
      const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      const par = Math.abs(((b.x - a.x) * D.ux + (b.y - a.y) * D.uy) / (L || 1));
      const near = D.E.some((E) => Math.hypot(E.x - mx, E.y - my) < Math.max(L * 0.3, 1e-9));
      if (L < D.len * 0.3 && par < 0.95 && near) {
        const [s2, e2] = scalePts([a, b], mx, my, kArrow);
        return { ...e, startPoint: s2, endPoint: e2 };
      }
    }
    return e;
  }

  function drawEntity(e, ctx) {
    if (e.isVisible === false) return;
    entityCount++;
    const r = resolve(e, ctx);
    const m = ctx.m;
    switch (e.type) {
      case 'LINE':
        emit(m, [e.startPoint.x, e.startPoint.y, e.endPoint.x, e.endPoint.y], false, r, ctx, e);
        break;
      case 'XLINE': case 'RAY': {
        const p = e.firstPoint, d = e.unitDirection;
        const x = m[0] * p.x + m[2] * p.y + m[4], y = m[1] * p.x + m[3] * p.y + m[5];
        const dx = m[0] * d.x + m[2] * d.y, dy = m[1] * d.x + m[3] * d.y;
        infinite.push({ l: r.li, c: r.rgb, x, y, dx, dy, ray: e.type === 'RAY' });
        layers[r.li].count++;
        break;
      }
      case 'CIRCLE': {
        const mm = withOcs(m, e.extrusionDirection, e.center.z || 0);
        emit(mm, arcPts(e.center.x, e.center.y, e.radius, 0, TAU, [], 128), false, r, ctx, e);
        break;
      }
      case 'ARC': {
        const mm = withOcs(m, e.extrusionDirection, e.center.z || 0);
        emit(mm, arcPts(e.center.x, e.center.y, e.radius, e.startAngle, e.endAngle, []), false, r, ctx, e);
        break;
      }
      case 'ELLIPSE': {
        const n = e.extrusionDirection;
        emit(m, ellipsePts(e.center.x, e.center.y, e.majorAxisEndPoint.x, e.majorAxisEndPoint.y, e.axisRatio, e.startAngle, e.endAngle, n && n.z < 0), false, r, ctx, e);
        break;
      }
      case 'LWPOLYLINE': {
        const mm = withOcs(m, e.extrusionDirection, e.elevation || 0);
        // LibreDWG giữ cờ kiểu DWG cho cả file DXF: 512 = khép kín, 1 = có hướng đùn (không phải khép kín)
        const closed = (e.flag & 512) !== 0;
        const pts = polyBulge(e.vertices || [], closed);
        emit(mm, pts, false, r, ctx, e);
        break;
      }
      case 'POLYLINE2D': case 'POLYLINE3D': {
        const flag = e.flag || 0;
        const verts = e.vertices || [];
        const mm = e.type === 'POLYLINE2D' ? withOcs(m, e.extrusionDirection, e.elevation || 0) : m;
        if (flag & 64) { // lưới đa diện (polyface)
          const pos = verts.filter((v) => (v.flag & 64) || ((v.flag & 128) && !(v.polyfaceIndex0 || v.polyfaceIndex1)));
          const faces = verts.filter((v) => (v.flag & 128) && !(v.flag & 64));
          for (const f of faces) {
            const idx = [f.polyfaceIndex0, f.polyfaceIndex1, f.polyfaceIndex2, f.polyfaceIndex3].filter((v) => v);
            for (let i = 0; i < idx.length; i++) {
              const a = idx[i], b = idx[(i + 1) % idx.length];
              if (a < 0) continue;
              const pa = pos[Math.abs(a) - 1], pb = pos[Math.abs(b) - 1];
              if (pa && pb) emit(mm, [pa.x, pa.y, pb.x, pb.y], false, r, ctx, e);
            }
          }
          break;
        }
        if (flag & 16) { // lưới đa giác M×N
          const M = e.meshMVertexCount || 0, N = e.meshNVertexCount || 0;
          if (M && N && verts.length >= M * N) {
            for (let i = 0; i < M; i++) { const row = []; for (let j = 0; j < N; j++) { const v = verts[i * N + j]; row.push(v.x, v.y); } emit(mm, row, !!(flag & 32), r, ctx, e); }
            for (let j = 0; j < N; j++) { const col = []; for (let i = 0; i < M; i++) { const v = verts[i * N + j]; col.push(v.x, v.y); } emit(mm, col, !!(flag & 1), r, ctx, e); }
          }
          break;
        }
        const vs = verts.filter((v) => !(v.flag & 16));
        emit(mm, polyBulge(vs, (flag & 1) === 1), false, r, ctx, e);
        break;
      }
      case 'SPLINE':
        emit(m, splinePts(e), false, r, ctx, e);
        break;
      case 'POINT': {
        const p = e.position;
        points.push(m[0] * p.x + m[2] * p.y + m[4], m[1] * p.x + m[3] * p.y + m[5], r.li, r.rgb);
        layers[r.li].count++;
        break;
      }
      case 'SOLID': case 'TRACE': {
        const mm = withOcs(m, e.extrusionDirection, 0);
        const c4 = e.corner4 || e.corner3;
        emitFill(mm, [[e.corner1.x, e.corner1.y, e.corner2.x, e.corner2.y, c4.x, c4.y, e.corner3.x, e.corner3.y]], r);
        break;
      }
      case '3DFACE': {
        const c = [e.corner1, e.corner2, e.corner3, e.corner4 || e.corner3];
        emit(m, [c[0].x, c[0].y, c[1].x, c[1].y, c[2].x, c[2].y, c[3].x, c[3].y], true, r, ctx, e);
        break;
      }
      case 'TEXT':
        textEntity(e, m, r, ctx, e);
        break;
      case 'MTEXT': {
        // MTEXT: điểm chèn + hướng chữ là toạ độ THẾ GIỚI (không qua OCS). SketchUp ghi pháp tuyến 0,1,0
        // → nếu đổi theo OCS thì chữ bị lật, cao = 0, chạy lung tung (lỗi file xuất từ SketchUp)
        const mm = m;
        const p = e.insertionPoint;
        let ang = e.rotation || 0;
        if (e.direction && (e.direction.x || e.direction.y)) ang = Math.atan2(e.direction.y, e.direction.x);
        const str = mtextPlain(decodeText(e.text, e.styleName));
        emitText(mm, p.x, p.y, e.textHeight, ang, str, r, { k: 'M', at: e.attachmentPoint || 1, w: e.rectWidth || 0, ls: e.lineSpacing || 1 });
        break;
      }
      case 'ATTRIB':
        if (!(e.flags & 1) && e.text) textEntity(e, m, r, ctx, { ...e.text, text: e.text.text });
        break;
      case 'ATTDEF':
        break; // không hiện định nghĩa thuộc tính
      case 'INSERT': {
        const blk = blocksByName.get((e.name || '').toUpperCase());
        // thuộc tính nằm ngay trong không gian của INSERT
        if (blk && !ctx.stack.has(blk) && ctx.depth < MAX_DEPTH) {
          const base = blk.basePoint || { x: 0, y: 0 };
          const sx = e.xScale || 1, sy = e.yScale || 1;
          const mo = withOcs(m, e.extrusionDirection, e.insertionPoint.z || 0);
          const cols = Math.max(1, Math.min(e.columnCount || 1, 1000)), rows = Math.max(1, Math.min(e.rowCount || 1, 1000));
          ctx.stack.add(blk);
          for (let ri = 0; ri < rows; ri++) for (let cj = 0; cj < cols; cj++) {
            let bm = mul(tr(e.insertionPoint.x, e.insertionPoint.y), rot(e.rotation || 0));
            if (ri || cj) bm = mul(bm, tr(cj * (e.columnSpacing || 0), ri * (e.rowSpacing || 0)));
            bm = mul(bm, mul(sc(sx, sy), tr(-base.x, -base.y)));
            const sub = {
              m: mul(mo, bm), layer: r.layerName, rgb: r.rgb, ltype: r.ltn,
              ls: ctx.ls * Math.sqrt(Math.abs(sx * sy)), depth: ctx.depth + 1, stack: ctx.stack,
            };
            const cp = clipByInsert.get(e.handle);
            if (cp) {                                   // khung XCLIP (toạ độ khối) → toạ độ thế giới
              const M = sub.m, w = [];
              for (let i = 0; i < cp.length; i += 2) w.push(M[0] * cp[i] + M[2] * cp[i + 1] + M[4], M[1] * cp[i] + M[3] * cp[i + 1] + M[5]);
              clipStack.push(w);
            }
            try { for (const be of blk.entities || []) drawEntity(be, sub); }
            finally { if (cp) clipStack.pop(); }
          }
          ctx.stack.delete(blk);
        } else if (!blk) unsupported['Khối thiếu'] = (unsupported['Khối thiếu'] || 0) + 1;
        for (const a of e.attribs || []) drawEntity(a, ctx);
        break;
      }
      case 'DIMENSION': {
        const blk = blocksByName.get((e.name || '').toUpperCase());
        if (blk && !ctx.stack.has(blk)) {
          ctx.stack.add(blk);
          const D = dimInfo(e);
          dimStats.rgb.set(r.rgb, (dimStats.rgb.get(r.rgb) || 0) + 1);
          const sub = { m, layer: r.layerName, rgb: r.rgb, ltype: r.ltn, ls: ctx.ls, depth: ctx.depth + 1, stack: ctx.stack, dim: D };
          const mk = Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2])) || 1;
          for (const be of blk.entities || []) {
            if ((be.type === 'MTEXT' || be.type === 'TEXT') && be.textHeight > 0) {
              const P = be.insertionPoint || be.startPoint;
              if (P) dimStats.pts.push(m[0] * P.x + m[2] * P.y + m[4], m[1] * P.x + m[3] * P.y + m[5], be.textHeight * mk);
            }
            let x = be;
            try { x = adjustDimChild(be, D); } catch (_) { x = be; }
            drawEntity(x, sub);
          }
          ctx.stack.delete(blk);
        } else if (e.textPoint && e.measurement != null) {
          emitText(m, e.textPoint.x, e.textPoint.y, 2.5, 0, String(+e.measurement.toFixed(2)), r, { ha: 1, va: 2, k: 'T' });
        }
        break;
      }
      case 'ACAD_TABLE': {
        const blk = blocksByHandle.get(e.blockRecordHandle);
        if (blk && !ctx.stack.has(blk)) {
          ctx.stack.add(blk);
          const sub = { m, layer: r.layerName, rgb: r.rgb, ltype: r.ltn, ls: ctx.ls, depth: ctx.depth + 1, stack: ctx.stack };
          for (const be of blk.entities || []) drawEntity(be, sub);
          ctx.stack.delete(blk);
        } else unsupported[e.type] = (unsupported[e.type] || 0) + 1;
        break;
      }
      case 'HATCH': {
        const mm = withOcs(m, e.extrusionDirection, e.elevationPoint?.z || 0);
        const loops = hatchLoops(e);
        if (!loops.length) break;
        if (e.solidFill === 1 || /^solid$/i.test(e.patternName || '')) { emitFill(mm, loops, r, 1); break; }
        const segs = e.definitionLines?.length ? hatchPatternSegs(loops, e.definitionLines, 400000) : null;
        if (!segs) { emitFill(mm, loops, r, 0.35); break; }
        for (let i = 0; i < segs.length; i += 4) emit(mm, [segs[i], segs[i + 1], segs[i + 2], segs[i + 3]], false, { ...r, ltn: null }, ctx, e);
        break;
      }
      case 'LEADER': {
        const v = e.vertices || [];
        const pts = []; for (const p of v) pts.push(p.x, p.y);
        emit(m, pts, false, r, ctx, e);
        if (e.isArrowheadEnabled && v.length >= 2) arrow(m, v[1], v[0], (e.textHeight || 2.5) * 1, r, ctx, e);
        break;
      }
      case 'MULTILEADER': {
        for (const s of e.leaderSections || []) {
          const last = s.lastLeaderLinePoint;
          for (const ll of s.leaderLines || []) {
            const pts = []; for (const p of ll.vertices || []) pts.push(p.x, p.y);
            if (last) pts.push(last.x, last.y);
            emit(m, pts, false, r, ctx, e);
            const v = ll.vertices || [];
            if (v.length) arrow(m, v.length > 1 ? v[1] : last, v[0], (e.arrowheadSize || 2.5) * (e.contentScale || 1), r, ctx, e);
          }
          if (last && s.doglegVector && e.doglegEnabled) {
            const L = (s.doglegLength || e.doglegLength || 0) * (e.contentScale || 1);
            emit(m, [last.x, last.y, last.x + s.doglegVector.x * L, last.y + s.doglegVector.y * L], false, r, ctx, e);
          }
        }
        if (e.hasMText && e.textContent && e.textAnchor) {
          const d = e.textDirection || { x: 1, y: 0 };
          emitText(m, e.textAnchor.x, e.textAnchor.y, (e.textHeight || 2.5) * (e.contentScale || 1), Math.atan2(d.y, d.x), mtextPlain(e.textContent), r, { k: 'M', at: e.textAttachmentPoint || 1, w: e.textWidth || 0 });
        }
        if (e.hasBlock && e.blockContentId) {
          const blk = blocksByHandle.get(e.blockContentId);
          if (blk && e.blockContentPosition) drawEntity({ type: 'INSERT', name: blk.name, insertionPoint: e.blockContentPosition, xScale: e.blockContentScale?.x || 1, yScale: e.blockContentScale?.y || 1, rotation: e.blockContentRotation || 0, layer: e.layer, colorIndex: 0 }, ctx);
        }
        break;
      }
      case 'MLINE': {
        const verts = e.vertices || [];
        const nl = e.numberOfLines || verts[0]?.lines?.length || 0;
        for (let j = 0; j < nl; j++) {
          const pts = [];
          for (const v of verts) {
            const off = v.lines?.[j]?.segmentParams?.[0] || 0;
            pts.push(v.vertex.x + v.miterDirection.x * off, v.vertex.y + v.miterDirection.y * off);
          }
          emit(m, pts, (e.flags & 2) === 2, r, ctx, e);
        }
        break;
      }
      case 'IMAGE': case 'WIPEOUT': {
        if (e.type === 'WIPEOUT') break;
        const p = e.position, u = e.uPixel, v = e.vPixel, sz = e.imageSize;
        const U = { x: u.x * sz.x, y: u.y * sz.x }, V = { x: v.x * sz.y, y: v.y * sz.y };
        emit(m, [p.x, p.y, p.x + U.x, p.y + U.y, p.x + U.x + V.x, p.y + U.y + V.y, p.x + V.x, p.y + V.y], true, r, ctx, e);
        unsupported['Ảnh chèn (chỉ hiện khung)'] = (unsupported['Ảnh chèn (chỉ hiện khung)'] || 0) + 1;
        break;
      }
      case 'MESH': {
        const vs = e.vertices, fs = e.faces;
        if (!vs || !fs) break;
        let i = 0;
        while (i < fs.length) {
          const n = fs[i++];
          const pts = [];
          for (let k = 0; k < n; k++) { const vi = fs[i + k] * 3; pts.push(vs[vi], vs[vi + 1]); }
          i += n;
          emit(m, pts, true, r, ctx, e);
        }
        break;
      }
      case 'VIEWPORT': case 'OLE2FRAME': case 'OLEFRAME':
        break;
      default:
        unsupported[e.type] = (unsupported[e.type] || 0) + 1;
    }
  }
  function arrow(m, from, to, size, r, ctx, e) {
    if (!from || !to) return;
    const dx = to.x - from.x, dy = to.y - from.y, L = Math.hypot(dx, dy);
    if (!L || !(size > 0)) return;
    const ux = dx / L, uy = dy / L, w = size / 6;
    const bx = to.x - ux * size, by = to.y - uy * size;
    emitFill(m, [[to.x, to.y, bx - uy * w, by + ux * w, bx + uy * w, by - ux * w]], r);
  }

  const root = { m: I, layer: null, rgb: null, ltype: null, ls: 1, depth: 0, stack: new Set() };
  let list = db.entities || [];
  if (modelHandle) list = list.filter((e) => e.ownerBlockRecordSoftId === modelHandle || (!e.ownerBlockRecordSoftId && !e.isInPaperSpace));
  else list = list.filter((e) => !e.isInPaperSpace);
  for (const e of list) {
    try { drawEntity(e, root); } catch (err) { unsupported['Lỗi đối tượng'] = (unsupported['Lỗi đối tượng'] || 0) + 1; }
    if (truncated) break;
  }

  // ---------- khung bao & gốc toạ độ ----------
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  const xs = [], ys = [];
  const add = (x, y) => {
    if (!isFinite(x) || !isFinite(y)) return;
    if (x < minX) minX = x; if (x > maxX) maxX = x; if (y < minY) minY = y; if (y > maxY) maxY = y;
  };
  let sampleStep = 1;
  { let total = 0; for (const b of buckets.values()) total += b.polys.length; sampleStep = Math.max(1, Math.floor(total / 200000)); }
  let sc0 = 0;
  for (const b of buckets.values()) for (const p of b.polys) {
    for (let i = 0; i < p.length; i += 2) add(p[i], p[i + 1]);
    if (sc0++ % sampleStep === 0) { xs.push(p[0]); ys.push(p[1]); }
  }
  for (const b of fillBuckets.values()) for (const loops of b.polys) for (const p of loops) { for (let i = 0; i < p.length; i += 2) add(p[i], p[i + 1]); xs.push(p[0]); ys.push(p[1]); }
  for (const t of texts) { add(t.x, t.y); xs.push(t.x); ys.push(t.y); }
  for (let i = 0; i < points.length; i += 4) { add(points[i], points[i + 1]); }
  for (const f of infinite) { add(f.x, f.y); }
  if (!isFinite(minX)) { minX = minY = 0; maxX = maxY = 100; }
  // vùng "chính" (loại các đối tượng lạc xa) để phóng vừa màn hình
  let mainAbs = { minX, minY, maxX, maxY };
  if (xs.length > 50) {
    const q = (arr, p) => arr[Math.min(arr.length - 1, Math.max(0, Math.floor(p * (arr.length - 1))))];
    xs.sort((a, b) => a - b); ys.sort((a, b) => a - b);
    const x0 = q(xs, 0.005), x1 = q(xs, 0.995), y0 = q(ys, 0.005), y1 = q(ys, 0.995);
    const w = Math.max(x1 - x0, 1e-9), h = Math.max(y1 - y0, 1e-9);
    if ((maxX - minX) > w * 12 || (maxY - minY) > h * 12) {
      mainAbs = { minX: x0 - w * 0.08, maxX: x1 + w * 0.08, minY: y0 - h * 0.08, maxY: y1 + h * 0.08 };
    }
  }
  const ox = (mainAbs.minX + mainAbs.maxX) / 2, oy = (mainAbs.minY + mainAbs.maxY) / 2;
  const full = { minX: minX - ox, minY: minY - oy, maxX: maxX - ox, maxY: maxY - oy };
  const main = { minX: mainAbs.minX - ox, minY: mainAbs.minY - oy, maxX: mainAbs.maxX - ox, maxY: mainAbs.maxY - oy };

  // ---------- đóng gói Float32 ----------
  const transfer = [];
  const strokes = [];
  for (const b of buckets.values()) {
    let len = 0; for (const p of b.polys) len += p.length + 1;
    const data = new Float32Array(len);
    let k = 0;
    let bx0 = Infinity, by0 = Infinity, bx1 = -Infinity, by1 = -Infinity;
    for (const p of b.polys) {
      data[k++] = p.length / 2;
      for (let i = 0; i < p.length; i += 2) {
        const x = p[i] - ox, y = p[i + 1] - oy;
        data[k++] = x; data[k++] = y;
        if (x < bx0) bx0 = x; if (x > bx1) bx1 = x; if (y < by0) by0 = y; if (y > by1) by1 = y;
      }
    }
    strokes.push({ l: b.layer, c: b.rgb, dash: b.dash, data, bb: [bx0, by0, bx1, by1] });
    transfer.push(data.buffer);
  }
  const fills = [];
  for (const b of fillBuckets.values()) {
    // mỗi vùng: [số vòng, (số điểm, x,y...)...]
    let len = 0; for (const loops of b.polys) { len += 1; for (const p of loops) len += p.length + 1; }
    const data = new Float32Array(len);
    let k = 0;
    let bx0 = Infinity, by0 = Infinity, bx1 = -Infinity, by1 = -Infinity;
    for (const loops of b.polys) {
      data[k++] = loops.length;
      for (const p of loops) {
        data[k++] = p.length / 2;
        for (let i = 0; i < p.length; i += 2) {
          const x = p[i] - ox, y = p[i + 1] - oy;
          data[k++] = x; data[k++] = y;
          if (x < bx0) bx0 = x; if (x > bx1) bx1 = x; if (y < by0) by0 = y; if (y > by1) by1 = y;
        }
      }
    }
    fills.push({ l: b.layer, c: b.rgb, a: b.alpha ?? 1, data, bb: [bx0, by0, bx1, by1] });
    transfer.push(data.buffer);
  }
  for (const t of texts) { t.x -= ox; t.y -= oy; }
  for (const f of infinite) { f.x -= ox; f.y -= oy; }
  for (let i = 0; i < dimStats.pts.length; i += 3) { dimStats.pts[i] -= ox; dimStats.pts[i + 1] -= oy; }
  const pts = new Float32Array(points.length);
  for (let i = 0; i < points.length; i += 4) { pts[i] = points[i] - ox; pts[i + 1] = points[i + 1] - oy; pts[i + 2] = points[i + 2]; pts[i + 3] = points[i + 3]; }
  transfer.push(pts.buffer);

  const med = (a) => { const b = a.filter((v) => v > 0).sort((x, y) => x - y); return b.length ? b[Math.floor(b.length / 2)] : 0; };
  const dsc = header.DIMSCALE > 0 ? header.DIMSCALE : 1;
  let dimRgb = FG, dimMax = 0; for (const [c, n] of dimStats.rgb) if (n > dimMax) { dimMax = n; dimRgb = c; }
  const dimHs = []; for (let i = 2; i < dimStats.pts.length; i += 3) dimHs.push(dimStats.pts[i]);
  const dimTxt = med(dimHs) || med(dimStats.txt) || (header.DIMTXT || 2.5) * dsc;
  const dimStyle = {
    txt: dimTxt, rgb: dimRgb, found: dimStats.txt.length > 0,
    asz: (header.DIMASZ > 0 ? header.DIMASZ * dsc : dimTxt) * (dimStats.txt.length && header.DIMTXT > 0 ? dimTxt / (header.DIMTXT * dsc) : 1),
    gap: (header.DIMGAP > 0 ? header.DIMGAP / (header.DIMTXT || 2.5) : 0.25) * dimTxt,
    exo: (header.DIMEXO > 0 ? header.DIMEXO / (header.DIMTXT || 2.5) : 0.25) * dimTxt,
    exe: (header.DIMEXE > 0 ? header.DIMEXE / (header.DIMTXT || 2.5) : 0.5) * dimTxt,
    tick: header.DIMTSZ > 0, dec: dimStats.dec.length ? Math.round(med(dimStats.dec.map((v) => v + 1))) - 1 : (header.INSUNITS === 4 ? 0 : 2),
  };
  const UNITS = { 0: '', 1: 'inch', 2: 'feet', 3: 'dặm', 4: 'mm', 5: 'cm', 6: 'm', 7: 'km', 8: 'microinch', 9: 'mil', 10: 'yard', 14: 'dm' };
  const scene = {
    layers, origin: { x: ox, y: oy }, full, main, strokes, fills, texts, points: pts, infinite,
    info: {
      units: UNITS[header.INSUNITS] ?? '', insunits: header.INSUNITS ?? 0,
      entityCount, unsupported, truncated, acadver: header.ACADVER || '',
      textCount: texts.length,
    },
    dimStyle,
    dimPts: dimStats.pts,
  };
  return { scene, transfer };
}
