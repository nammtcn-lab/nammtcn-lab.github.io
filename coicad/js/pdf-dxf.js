// Chuyển PDF (bản vẽ dạng nét) thành DXF R12 ngay trong trình duyệt bằng pdf.js.
// Đọc nét (đường, cong, hình chữ nhật) và chữ; ảnh chèn trong PDF thì bỏ qua.
import { ACI } from './bang-ma.js';

const LIB = new URL('../lib/pdfjs/', import.meta.url).href;
const PT = 25.4 / 72;           // 1 point PDF = 0.3528 mm
const GAP = 20;                 // khoảng cách giữa các trang (mm khổ giấy)

let pdfjsP = null;
function loadPdfjs() {
  if (!pdfjsP) pdfjsP = import(LIB + 'pdf.min.mjs').then((m) => { m.GlobalWorkerOptions.workerSrc = LIB + 'pdf.worker.min.mjs'; return m; });
  return pdfjsP;
}

const mul = (a, b) => [a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3], a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5]];
const rgbInt = (c) => ((c[0] & 255) << 16) | ((c[1] & 255) << 8) | (c[2] & 255);

// Đọc PDF → hình học theo mm khổ giấy: { pages:[{x0,w,h}], polys:[{p:[x,y,...], c:rgb, f:bool}], texts:[{x,y,h,a,s}], images }
export async function readPdf(buf, onProg = () => {}) {
  const pdfjs = await loadPdfjs();
  const OPS = pdfjs.OPS;
  const doc = await pdfjs.getDocument({ data: new Uint8Array(buf), cMapUrl: LIB + 'cmaps/', cMapPacked: true, isEvalSupported: false, disableFontFace: true }).promise;
  const out = { pages: [], polys: [], texts: [], images: 0 };
  let x0 = 0;
  for (let pn = 1; pn <= doc.numPages; pn++) {
    onProg(`Đang đọc trang ${pn}/${doc.numPages}…`);
    const page = await doc.getPage(pn);
    const vp = page.getViewport({ scale: 1 });
    const W = vp.width, H = vp.height;
    // điểm thiết bị (pt, y hướng xuống) → mm, y hướng lên, dời sang phải theo trang
    const X = (x) => x0 + x * PT, Y = (y) => (H - y) * PT;
    out.pages.push({ x0, w: W * PT, h: H * PT });

    const ol = await page.getOperatorList();
    const fa = ol.fnArray, aa = ol.argsArray;
    let st = { m: vp.transform.slice(), sc: [0, 0, 0], fc: [0, 0, 0] };
    const stack = [];
    let path = [], cur = null, cx = 0, cy = 0, sx = 0, sy = 0;
    const tp = (x, y) => { const m = st.m; return [X(m[0] * x + m[2] * y + m[4]), Y(m[1] * x + m[3] * y + m[5])]; };
    const startSub = (x, y) => { cur = { p: tp(x, y), z: false }; path.push(cur); cx = sx = x; cy = sy = y; };
    const lineTo = (x, y) => { if (!cur) startSub(cx, cy); const q = tp(x, y); cur.p.push(q[0], q[1]); cx = x; cy = y; };
    const bez = (x1, y1, x2, y2, x3, y3) => {
      if (!cur) startSub(cx, cy);
      const a = tp(cx, cy), b = tp(x3, y3);
      const n = Math.min(24, Math.max(4, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 1.5)));
      for (let i = 1; i <= n; i++) {
        const t = i / n, u = 1 - t;
        const x = u * u * u * cx + 3 * u * u * t * x1 + 3 * u * t * t * x2 + t * t * t * x3;
        const y = u * u * u * cy + 3 * u * u * t * y1 + 3 * u * t * t * y2 + t * t * t * y3;
        const q = tp(x, y); cur.p.push(q[0], q[1]);
      }
      cx = x3; cy = y3;
    };
    const paint = (stroke, fill) => {
      if (stroke || fill) {
        const c = rgbInt(stroke ? st.sc : st.fc);
        // nền trắng / mảng tô trắng chỉ để che: bỏ
        if (!(fill && !stroke && c === 0xffffff)) {
          for (const s of path) if (s.p.length >= 4) out.polys.push({ p: s.p, c, z: s.z || fill });
        }
      }
      path = []; cur = null;
    };
    for (let i = 0; i < fa.length; i++) {
      const f = fa[i], a = aa[i];
      switch (f) {
        case OPS.save: stack.push(st); st = { m: st.m, sc: st.sc, fc: st.fc }; break;
        case OPS.restore: if (stack.length) st = stack.pop(); break;
        case OPS.transform: st.m = mul(st.m, a); break;
        case OPS.paintFormXObjectBegin: stack.push(st); st = { m: a[0] ? mul(st.m, a[0]) : st.m, sc: st.sc, fc: st.fc }; break;
        case OPS.paintFormXObjectEnd: if (stack.length) st = stack.pop(); break;
        case OPS.setStrokeRGBColor: st.sc = [a[0], a[1], a[2]]; break;
        case OPS.setFillRGBColor: st.fc = [a[0], a[1], a[2]]; break;
        case OPS.constructPath: {
          const ops = a[0], c = a[1]; let k = 0;
          for (const o of ops) {
            if (o === OPS.moveTo) { startSub(c[k], c[k + 1]); k += 2; }
            else if (o === OPS.lineTo) { lineTo(c[k], c[k + 1]); k += 2; }
            else if (o === OPS.curveTo) { bez(c[k], c[k + 1], c[k + 2], c[k + 3], c[k + 4], c[k + 5]); k += 6; }
            else if (o === OPS.curveTo2) { bez(cx, cy, c[k], c[k + 1], c[k + 2], c[k + 3]); k += 4; }
            else if (o === OPS.curveTo3) { bez(c[k], c[k + 1], c[k + 2], c[k + 3], c[k + 2], c[k + 3]); k += 4; }
            else if (o === OPS.rectangle) {
              const x = c[k], y = c[k + 1], w = c[k + 2], h = c[k + 3]; k += 4;
              startSub(x, y); lineTo(x + w, y); lineTo(x + w, y + h); lineTo(x, y + h); cur.z = true; cx = x; cy = y; cur = null;
            } else if (o === OPS.closePath) { if (cur) { cur.z = true; cx = sx; cy = sy; cur = null; } }
          }
          break;
        }
        case OPS.stroke: paint(true, false); break;
        case OPS.closeStroke: if (cur) cur.z = true; paint(true, false); break;
        case OPS.fill: case OPS.eoFill: paint(false, true); break;
        case OPS.fillStroke: case OPS.eoFillStroke: paint(true, true); break;
        case OPS.closeFillStroke: case OPS.closeEOFillStroke: if (cur) cur.z = true; paint(true, true); break;
        case OPS.endPath: path = []; cur = null; break;
        case OPS.paintImageXObject: case OPS.paintInlineImageXObject: case OPS.paintImageMaskXObject: out.images++; break;
        default: break;
      }
    }

    const tc = await page.getTextContent();
    for (const it of tc.items) {
      const s = (it.str || '').trim();
      if (!s) continue;
      const m = mul(vp.transform, it.transform);
      const size = Math.hypot(m[2], m[3]);
      if (!(size > 0)) continue;
      out.texts.push({ x: X(m[4]), y: Y(m[5]), h: size * PT * 0.72, a: -Math.atan2(m[1], m[0]) * 180 / Math.PI, s: it.str.replace(/\s+$/, '') });
    }
    page.cleanup();
    x0 += W * PT + GAP;
  }
  await doc.destroy();
  return out;
}

// màu RGB → số màu ACI gần nhất (DXF R12 chỉ có ACI)
const aciCache = new Map();
function toAci(c) {
  if (c === 0 || c === 0xffffff) return 7;
  let r = aciCache.get(c);
  if (r) return r;
  let best = 7, bd = Infinity;
  const R = c >> 16, G = (c >> 8) & 255, B = c & 255;
  for (let i = 1; i < 256; i++) {
    const v = ACI[i]; if (v == null) continue;
    const d = (R - (v >> 16)) ** 2 + (G - ((v >> 8) & 255)) ** 2 + (B - (v & 255)) ** 2;
    if (d < bd) { bd = d; best = i; }
  }
  aciCache.set(c, best);
  return best;
}
const esc = (s) => s.replace(/[^\x20-\x7e]/g, (ch) => '\\U+' + ch.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0'));
const n = (v) => (Math.round(v * 1e4) / 1e4).toString();

// Ghi DXF R12 (AC1009): AutoCAD đời nào cũng mở được. scale: nhân toạ độ (1:50 → 50).
export function writeDxf(g, scale = 1) {
  const L = [];
  const p = (...a) => { for (const x of a) L.push(x); };
  const k = scale;
  const layers = new Map([['PDF_KHUNG', 8], ['PDF_CHU', 7]]);
  const lay = (c) => { const ci = toAci(c); const name = 'PDF_' + ci; if (!layers.has(name)) layers.set(name, ci); return [name, ci]; };
  const ent = [];
  const e = (...a) => { for (const x of a) ent.push(x); };
  let xmin = Infinity, ymin = Infinity, xmax = -Infinity, ymax = -Infinity;
  const bb = (x, y) => { if (x < xmin) xmin = x; if (x > xmax) xmax = x; if (y < ymin) ymin = y; if (y > ymax) ymax = y; };
  const poly = (pts, closed, layer, ci) => {
    if (pts.length === 4) {
      e('0', 'LINE', '8', layer, '62', ci, '10', n(pts[0] * k), '20', n(pts[1] * k), '30', '0', '11', n(pts[2] * k), '21', n(pts[3] * k), '31', '0');
      bb(pts[0] * k, pts[1] * k); bb(pts[2] * k, pts[3] * k);
      return;
    }
    e('0', 'POLYLINE', '8', layer, '62', ci, '66', '1', '10', '0', '20', '0', '30', '0', '70', closed ? '1' : '0');
    for (let i = 0; i < pts.length; i += 2) { e('0', 'VERTEX', '8', layer, '10', n(pts[i] * k), '20', n(pts[i + 1] * k), '30', '0'); bb(pts[i] * k, pts[i + 1] * k); }
    e('0', 'SEQEND', '8', layer);
  };
  for (const pg of g.pages) poly([pg.x0, 0, pg.x0 + pg.w, 0, pg.x0 + pg.w, pg.h, pg.x0, pg.h], true, 'PDF_KHUNG', 8);
  for (const q of g.polys) {
    let pts = q.p, closed = q.z;
    // điểm cuối trùng điểm đầu → đóng
    if (pts.length >= 6 && Math.abs(pts[0] - pts[pts.length - 2]) < 1e-6 && Math.abs(pts[1] - pts[pts.length - 1]) < 1e-6) { pts = pts.slice(0, -2); closed = true; }
    if (pts.length < 4) continue;
    const [ln, ci] = lay(q.c);
    poly(pts, closed && pts.length > 4, ln, ci);
  }
  for (const t of g.texts) {
    e('0', 'TEXT', '8', 'PDF_CHU', '10', n(t.x * k), '20', n(t.y * k), '30', '0', '40', n(t.h * k), '1', esc(t.s));
    if (Math.abs(t.a) > 0.01) e('50', n(t.a));
    bb(t.x * k, t.y * k);
  }
  if (!isFinite(xmin)) { xmin = ymin = 0; xmax = ymax = 1; }
  p('0', 'SECTION', '2', 'HEADER',
    '9', '$ACADVER', '1', 'AC1009',
    '9', '$DWGCODEPAGE', '3', 'ANSI_1252',
    '9', '$INSBASE', '10', '0', '20', '0', '30', '0',
    '9', '$EXTMIN', '10', n(xmin), '20', n(ymin), '30', '0',
    '9', '$EXTMAX', '10', n(xmax), '20', n(ymax), '30', '0',
    '9', '$LIMMIN', '10', n(xmin), '20', n(ymin),
    '9', '$LIMMAX', '10', n(xmax), '20', n(ymax),
    '0', 'ENDSEC');
  p('0', 'SECTION', '2', 'TABLES',
    '0', 'TABLE', '2', 'LTYPE', '70', '1',
    '0', 'LTYPE', '2', 'CONTINUOUS', '70', '0', '3', 'Solid line', '72', '65', '73', '0', '40', '0.0',
    '0', 'ENDTAB',
    '0', 'TABLE', '2', 'LAYER', '70', String(layers.size + 1),
    '0', 'LAYER', '2', '0', '70', '0', '62', '7', '6', 'CONTINUOUS');
  for (const [name, ci] of layers) p('0', 'LAYER', '2', name, '70', '0', '62', String(ci), '6', 'CONTINUOUS');
  p('0', 'ENDTAB',
    '0', 'TABLE', '2', 'STYLE', '70', '1',
    '0', 'STYLE', '2', 'STANDARD', '70', '0', '40', '0.0', '41', '1.0', '50', '0.0', '71', '0', '42', '2.5', '3', 'txt', '4', '',
    '0', 'ENDTAB',
    '0', 'ENDSEC');
  p('0', 'SECTION', '2', 'BLOCKS', '0', 'ENDSEC');
  p('0', 'SECTION', '2', 'ENTITIES');
  for (const x of ent) L.push(x);
  p('0', 'ENDSEC', '0', 'EOF');
  // mã nhóm canh phải 3 ký tự như AutoCAD
  let s = '';
  for (let i = 0; i < L.length; i += 2) s += String(L[i]).padStart(3, ' ') + '\r\n' + L[i + 1] + '\r\n';
  return s;
}
