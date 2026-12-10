import { getLang, setLang, applyEn } from './ngon-ngu.js?v=3';
const LANG = getLang();
if (LANG === 'en') applyEn();
// coicad: giao diện, vẽ canvas, kéo / phóng, layer, dim đo, ghi chú kiểu Quicknote, xuất ảnh.
const FG = -1;
const $ = (id) => document.getElementById(id);
const cv = $('cv');
const ctx = cv.getContext('2d');
const LS = window.localStorage;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const IS_TOUCH = matchMedia('(pointer: coarse)').matches;
const WIDE = () => matchMedia('(min-width: 768px)').matches;

// ---------------- Cài đặt (nhớ trên máy) ----------------
const DEF_SET = { theme: 'black', dimText: 0.7, dimArrow: 0.7, dimGap: 0.5, fileText: 1, dash: 1, enc: 'auto' };
const set = { ...DEF_SET, ...JSON.parse(LS.getItem('xemcad.set') || '{}') };
const saveSet = () => LS.setItem('xemcad.set', JSON.stringify(set));
const BG = { black: '#000000', gray: '#1e2329', white: '#ffffff' };
const isLight = () => set.theme === 'white';

const state = {
  scene: null, strokes: [], fills: [], layerOn: [],
  view: { s: 1, tx: 0, ty: 0 },
  W: 0, H: 0, dpr: 1,
  lastName: '',
  renderMs: 0,
  base: null, baseView: null, baseDirty: true,
  sel: null,
  tool: null, // null | 'dim' | 'pen' | 'arrowtext' | 'line' | 'rect' | 'num' | 'text' | 'export'
  notes: false,
  objs: [], // dim + ghi chú
  undo: [], redo: [], nsel: null, selTap: false, eraser: false, target: 'main', more: false,
  draft: null, dimStep: null, hover: null, grid: null,
  exportAct: null, exportRect: null,
};

// ---------------- Worker ----------------
let worker = null;
function makeWorker() {
  worker = new Worker(new URL('./tho-doc.js?v=23', import.meta.url), { type: 'module' });
  worker.onmessage = onWorker;
  worker.onerror = (e) => { hideLoading(); toast('Lỗi bộ đọc: ' + (e.message || 'không rõ')); setLibStatus('err'); };
  worker.postMessage({ type: 'init' });
}
function buildOpts() {
  return { dimText: set.dimText, dimArrow: set.dimArrow, dimGap: set.dimGap, encoding: set.enc === 'auto' ? null : set.enc };
}
function onWorker(ev) {
  const m = ev.data;
  if (m.type === 'ready') setLibStatus('ok');
  else if (m.type === 'progress') showLoading(m.msg);
  else if (m.type === 'error') {
    hideLoading();
    toast(m.msg, 6000);
    worker.terminate(); makeWorker();
  } else if (m.type === 'done') {
    hideLoading();
    const inf = m.scene.info;
    if (!m.rebuild && !inf.entityCount && !m.scene.strokes.length) {   // không đọc ra nét nào → báo rõ, giữ màn hình cũ
      toast(inf.format === 'DWG' && inf.version === 'AC1009'
        ? 'File DWG bản R12 cũ quá, coicad chưa đọc được. Xuất lại chọn bản AutoCAD 2013 hoặc 2018 (SketchUp: Options → AutoCAD Version), hoặc xuất DXF.'
        : 'File không có nét nào để hiện. Thử lưu lại bản DWG 2013 hoặc DXF rồi mở.', 9000);
      return;
    }
    loadScene(m.scene, m.rebuild);
  }
}
function setLibStatus(s) {
  const el = $('libStatus');
  if (!el) return;
  el.dataset.s = s;
  el.hidden = s === 'ok';
  el.textContent = s === 'err' ? 'Không tải được bộ đọc, thử tải lại trang' : 'Đang tải bộ đọc (lần đầu khoảng 8 MB)…';
}
function openBuffer(buf, name) {
  state.lastName = name;
  showLoading('Đang mở ' + name + '…');
  worker.postMessage({ type: 'open', buf, name, opts: buildOpts() }, [buf]);
}
function openFile(file) {
  if (!file) return;
  if (/\.pdf$/i.test(file.name) || file.type === 'application/pdf') { openPdf(file); return; }
  if (!/\.(dwg|dxf)$/i.test(file.name)) { toast('Chỉ mở được file .dwg, .dxf hoặc .pdf'); return; }
  setPdf(null);
  showLoading('Đang đọc file…');
  file.arrayBuffer().then((buf) => openBuffer(buf, file.name)).catch((e) => { hideLoading(); toast('Không đọc được file: ' + e.message); });
}
// ---------------- PDF → DXF ----------------
let pdfMod = null;
const PDF_SCALES = [1, 20, 25, 50, 100];
function setPdf(p) {
  state.pdf = p;
  $('pdfBar').hidden = !p;
  if (p) for (const b of document.querySelectorAll('#pdfScale button')) b.classList.toggle('on', +b.dataset.s === p.scale);
}
function pdfDxfText() { return pdfMod.writeDxf(state.pdf.g, state.pdf.scale); }
function pdfReopen() {
  const buf = new TextEncoder().encode(pdfDxfText()).buffer;
  openBuffer(buf, state.pdf.name.replace(/\.pdf$/i, '') + '.dxf');
}
async function openPdf(file) {
  showLoading('Đang mở PDF…');
  try {
    pdfMod = pdfMod || await import('./pdf-dxf.js?v=1');
    const g = await pdfMod.readPdf(await file.arrayBuffer(), showLoading);
    if (!g.polys.length && !g.texts.length) {
      hideLoading();
      toast(g.images ? 'PDF này là ảnh (scan, chụp) nên không có nét để chuyển sang CAD. Cần PDF xuất từ AutoCAD, SketchUp, LayOut…' : 'PDF không có nét vẽ nào để chuyển.', 8000);
      return;
    }
    setPdf({ g, name: file.name, scale: 1 });
    state.pdfNote = g.images ? 'Đã chuyển PDF sang nét CAD. Ảnh chèn trong PDF không chuyển thành nét được.' : 'Đã chuyển PDF sang nét CAD. Bấm Tải DXF để lưu.';
    pdfReopen();
  } catch (e) {
    hideLoading();
    toast('Không đọc được PDF: ' + (e.message || e), 6000);
  }
}
function pdfDownload() {
  if (!state.pdf) return;
  const sc = state.pdf.scale;
  const name = state.pdf.name.replace(/\.pdf$/i, '') + (sc > 1 ? `_1-${sc}` : '') + '.dxf';
  const url = URL.createObjectURL(new Blob([pdfDxfText()], { type: 'application/dxf' }));
  const a = document.createElement('a');
  a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
  toast('Đã lưu ' + name, 3500);
}
$('pdfDl').onclick = pdfDownload;
for (const b of document.querySelectorAll('#pdfScale button')) b.onclick = () => {
  if (!state.pdf || +b.dataset.s === state.pdf.scale) return;
  state.pdf.scale = +b.dataset.s; setPdf(state.pdf);
  state.pdfNote = 'Đã đổi tỉ lệ 1:' + state.pdf.scale;
  pdfReopen();
};

async function openSample() {
  setPdf(null);
  showLoading('Đang tải bản vẽ mẫu…');
  try {
    const r = await fetch('mau/mat-bang-mau.dxf');
    if (!r.ok) throw new Error(r.status);
    openBuffer(await r.arrayBuffer(), 'mat-bang-mau.dxf');
  } catch (e) { hideLoading(); toast('Không tải được bản vẽ mẫu'); }
}
let rebuildTimer = 0;
function rebuildSoon() {
  clearTimeout(rebuildTimer);
  rebuildTimer = setTimeout(() => { if (state.scene) worker.postMessage({ type: 'rebuild', opts: buildOpts() }); }, 220);
}

// ---------------- Cảnh ----------------
function loadScene(scene, keep) {
  const oldOn = state.layerOn;
  state.scene = scene;
  state.layerOn = keep && oldOn.length === scene.layers.length ? oldOn : scene.layers.map((l) => l.on);
  state.strokes = scene.strokes.map((s) => ({ ...s, path: polyPath(s.data) }));
  state.fills = scene.fills.map((f) => ({ ...f, path: fillPath(f.data) }));
  for (const t of scene.texts) t.lines = t.s.split('\n');
  state.grid = null;
  state.baseDirty = true;
  if (!keep) {
    state.sel = null; $('selChip').hidden = true;
    state.objs = []; state.undo = []; state.redo = []; state.nsel = null; state.dimStep = null;
    if (state.notes) setNotes(false);
    setTool(null);
  }
  document.body.classList.add('has-file');
  $('empty').hidden = true;
  document.title = scene.info.name + ' · coicad';
  buildLayerList();
  buildInfo();
  if (!keep) {
    fit();
    const hidden = Object.keys(scene.info.unsupported || {}).filter((k) => !/^(3DSOLID|REGION|BODY|.*SURFACE)$/.test(k)).length;
    if (state.pdfNote) { toast(state.pdfNote, 5000); state.pdfNote = ''; }
    else if (scene.info.truncated) toast('Bản vẽ rất lớn nên chỉ hiện một phần.', 5000);
    else if (hidden) toast('Đã mở. Một vài đối tượng chưa hiện được, xem ở mục Cài đặt.', 3500);
  } else requestDraw(true);
}
function polyPath(d) {
  const p = new Path2D();
  let i = 0;
  while (i < d.length) {
    const n = d[i++];
    p.moveTo(d[i], d[i + 1]);
    for (let k = 1; k < n; k++) p.lineTo(d[i + 2 * k], d[i + 2 * k + 1]);
    i += 2 * n;
  }
  return p;
}
function fillPath(d) {
  const p = new Path2D();
  let i = 0;
  while (i < d.length) {
    const loops = d[i++];
    for (let L = 0; L < loops; L++) {
      const n = d[i++];
      p.moveTo(d[i], d[i + 1]);
      for (let k = 1; k < n; k++) p.lineTo(d[i + 2 * k], d[i + 2 * k + 1]);
      p.closePath();
      i += 2 * n;
    }
  }
  return p;
}

// ---------------- Màu: giữ đúng màu trong file ----------------
const colorCache = new Map();
function css(c) {
  const key = set.theme + c;
  let v = colorCache.get(key);
  if (v) return v;
  if (c === FG || c == null) v = isLight() ? '#111418' : '#ffffff';
  else {
    let r = (c >> 16) & 255, g = (c >> 8) & 255, b = c & 255;
    if (isLight()) {
      const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
      if (lum > 0.72) { const k = 0.62 / lum; r = Math.round(r * k); g = Math.round(g * k); b = Math.round(b * k); }
    } else if (Math.max(r, g, b) < 48) { r += 64; g += 64; b += 64; } // chỉ màu gần đen mới làm sáng lên
    v = '#' + ((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1);
  }
  colorCache.set(key, v);
  return v;
}

// ---------------- Khung nhìn ----------------
function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 3);
  const W = window.innerWidth, H = window.innerHeight;
  const old = { W: state.W, H: state.H };
  state.W = W; state.H = H; state.dpr = dpr;
  cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
  cv.style.width = W + 'px'; cv.style.height = H + 'px';
  if (state.scene && old.W) { state.view.tx += (W - old.W) / 2; state.view.ty += (H - old.H) / 2; }
  state.base = null; state.baseDirty = true;
  requestDraw(true);
}
function viewInsets() {
  const tb = (state.notes ? $('tbn') : $('tb')).getBoundingClientRect();
  return WIDE() ? { l: 16, r: state.W - tb.left + 12, t: 16, b: 16 } : { l: 12, r: 12, t: tb.bottom + 12, b: 16 };
}
function fit(useFull) {
  const sc = state.scene;
  if (!sc) return;
  const b = useFull ? sc.full : sc.main;
  const ins = viewInsets();
  const w = Math.max(b.maxX - b.minX, 1e-6), h = Math.max(b.maxY - b.minY, 1e-6);
  const aw = Math.max(50, state.W - ins.l - ins.r), ah = Math.max(50, state.H - ins.t - ins.b);
  const s = Math.min(aw / w, ah / h) * 0.94;
  state.view.s = s;
  state.view.tx = ins.l + aw / 2 - ((b.minX + b.maxX) / 2) * s;
  state.view.ty = ins.t + ah / 2 + ((b.minY + b.maxY) / 2) * s;
  requestDraw(true);
}
const toWorld = (X, Y) => ({ x: (X - state.view.tx) / state.view.s, y: (state.view.ty - Y) / state.view.s });
const toScreen = (x, y) => ({ X: x * state.view.s + state.view.tx, Y: state.view.ty - y * state.view.s });
// "toạ độ trang" cho ghi chú: X = x, Y = -y (trục Y hướng xuống như ảnh)
const toPage = (X, Y) => ({ x: (X - state.view.tx) / state.view.s, y: (Y - state.view.ty) / state.view.s });
function zoomAt(X, Y, f) {
  const v = state.view;
  const ns = Math.min(Math.max(v.s * f, 1e-9), 1e9);
  f = ns / v.s;
  v.tx = X - (X - v.tx) * f;
  v.ty = Y - (Y - v.ty) * f;
  v.s = ns;
  requestDraw();
}

// ---------------- Vẽ ----------------
let rafId = 0, fullTimer = 0, wantFull = false;
function requestDraw(full) {
  if (full) wantFull = true;
  if (!rafId) rafId = requestAnimationFrame(frame);
}
const sameView = (a, b) => a && b && a.s === b.s && a.tx === b.tx && a.ty === b.ty;
function frame() {
  rafId = 0;
  const v = state.view, dpr = state.dpr;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  if (state.base && !state.baseDirty && sameView(v, state.baseView)) {
    ctx.drawImage(state.base, 0, 0);
  } else if (!wantFull && gesture.active && state.renderMs > 28 && state.base && !state.baseDirty) {
    // bản vẽ nặng: kéo ảnh chụp cho mượt, vẽ lại thật khi dừng tay
    const sv = state.baseView, k = v.s / sv.s;
    ctx.fillStyle = BG[set.theme];
    ctx.fillRect(0, 0, cv.width, cv.height);
    ctx.imageSmoothingEnabled = k < 1;
    ctx.setTransform(k, 0, 0, k, (v.tx - sv.tx * k) * dpr, (v.ty - sv.ty * k) * dpr);
    ctx.drawImage(state.base, 0, 0);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    clearTimeout(fullTimer);
    fullTimer = setTimeout(() => requestDraw(true), 160);
    drawObjs(ctx, v, dpr, true);
    drawUi();
    return;
  } else {
    if (!state.base || state.base.width !== cv.width || state.base.height !== cv.height) {
      state.base = document.createElement('canvas');
      state.base.width = cv.width; state.base.height = cv.height;
    }
    const t0 = performance.now();
    drawScene(state.base.getContext('2d'), v, state.W, state.H, dpr);
    state.renderMs = performance.now() - t0;
    state.baseView = { ...v }; state.baseDirty = false;
    ctx.drawImage(state.base, 0, 0);
  }
  wantFull = false;
  drawObjs(ctx, v, dpr, true);
  drawUi();
}

// vẽ bản vẽ vào một canvas bất kỳ (màn hình hoặc ảnh xuất)
function drawScene(c, view, W, H, dpr) {
  const { s, tx, ty } = view;
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.globalAlpha = 1;
  c.fillStyle = BG[set.theme];
  c.fillRect(0, 0, W * dpr, H * dpr);
  const sc = state.scene;
  if (!sc) return;
  const x0 = -tx / s, x1 = (W - tx) / s, y0 = (ty - H) / s, y1 = ty / s;
  const vis = (bb) => !(bb[2] < x0 || bb[0] > x1 || bb[3] < y0 || bb[1] > y1);
  c.setTransform(dpr * s, 0, 0, -dpr * s, dpr * tx, dpr * ty);
  c.lineJoin = 'round';
  for (const f of state.fills) {
    if (!state.layerOn[f.l] || !vis(f.bb)) continue;
    c.globalAlpha = f.a;
    c.fillStyle = css(f.c);
    c.fill(f.path, 'evenodd');
  }
  c.globalAlpha = 1;
  c.lineWidth = (dpr >= 2 ? 1.25 : 1) / (s * dpr);
  let cur = null, dashed = false;
  const dk = set.dash;
  for (const p of state.strokes) {
    if (!state.layerOn[p.l] || !vis(p.bb)) continue;
    const col = css(p.c);
    if (col !== cur) { c.strokeStyle = col; cur = col; }
    if (p.dash) {
      let tot = 0; for (const v of p.dash) tot += v;
      if (tot * dk * s >= 3) { c.setLineDash(dk === 1 ? p.dash : p.dash.map((v) => v * dk)); dashed = true; }
      else if (dashed) { c.setLineDash([]); dashed = false; }
    } else if (dashed) { c.setLineDash([]); dashed = false; }
    c.stroke(p.path);
  }
  if (dashed) c.setLineDash([]);
  const R = Math.hypot(x1 - x0, y1 - y0) * 2 + 1;
  for (const f of sc.infinite) {
    if (!state.layerOn[f.l]) continue;
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    const tC = (cx - f.x) * f.dx + (cy - f.y) * f.dy;
    let ta = tC - R, tb = tC + R;
    if (f.ray) { ta = Math.max(0, ta); if (tb < 0) continue; }
    c.strokeStyle = css(f.c);
    c.beginPath();
    c.moveTo(f.x + f.dx * ta, f.y + f.dy * ta);
    c.lineTo(f.x + f.dx * tb, f.y + f.dy * tb);
    c.stroke();
  }
  const pts = sc.points;
  if (pts.length) {
    const r = 1.5 / s;
    for (let i = 0; i < pts.length; i += 4) {
      if (!state.layerOn[pts[i + 2]]) continue;
      const x = pts[i], y = pts[i + 1];
      if (x < x0 || x > x1 || y < y0 || y > y1) continue;
      c.fillStyle = css(pts[i + 3]);
      c.fillRect(x - r, y - r, 2 * r, 2 * r);
    }
  }
  drawTexts(c, view, dpr, x0, x1, y0, y1);
  c.setTransform(1, 0, 0, 1, 0, 0);
}

const FONT = '100px Arial, "Helvetica Neue", Helvetica, "Be Vietnam Pro", sans-serif';
let _mc = null;
function measureCtx() { if (!_mc) _mc = document.createElement('canvas').getContext('2d'); return _mc; }
function wrapLines(t) {
  if (t._wrapped) return t._wrapped;
  let lines = t.lines;
  if (t.k === 'M' && t.w > 0) {
    const m = measureCtx();
    m.font = FONT;
    const maxW = (t.w / t.h) * 100 * 1.02 / (t.wf || 1);
    const out = [];
    for (const line of lines) {
      if (m.measureText(line).width <= maxW) { out.push(line); continue; }
      let cur = '';
      for (const w of line.split(/(\s+)/)) {
        const test = cur + w;
        if (cur && m.measureText(test).width > maxW) { out.push(cur.trimEnd()); cur = w.trimStart(); }
        else cur = test;
      }
      if (cur) out.push(cur);
    }
    lines = out;
  }
  t._wrapped = lines;
  let maxLen = 0; for (const l of lines) maxLen = Math.max(maxLen, l.length);
  t._rad = t.h * (Math.max(maxLen * 0.75 * (t.wf || 1), 1) + lines.length * 1.7);
  return lines;
}
function drawTexts(c, view, dpr, x0, x1, y0, y1) {
  const sc = state.scene;
  const { s, tx, ty } = view;
  c.font = FONT;
  c.textBaseline = 'alphabetic';
  let cur = null;
  for (const t of sc.texts) {
    if (!state.layerOn[t.l]) continue;
    const hp = t.h * s * set.fileText;   // kéo nhỏ chữ file xuất từ SketchUp bị to
    if (hp < 1.6) continue;
    const lines = wrapLines(t);
    const R = t._rad * Math.max(1, set.fileText);
    if (t.x + R < x0 || t.x - R > x1 || t.y + R < y0 || t.y - R > y1) continue;
    const col = css(t.c);
    if (col !== cur) { c.fillStyle = col; cur = col; }
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.translate(t.x * s + tx, ty - t.y * s);
    c.rotate(-t.r);
    if (hp < 3.5) {
      c.globalAlpha = 0.35;
      const len = Math.max(...lines.map((l) => l.length)) * hp * 0.6 * (t.wf || 1);
      const ha = t.k === 'M' ? [0, 0, 0.5, 1, 0, 0.5, 1, 0, 0.5, 1][t.at] ?? 0 : [0, 0.5, 1][t.ha] ?? 0;
      c.fillRect(-len * ha, -hp, len, hp * Math.max(1, lines.length * 1.4));
      c.globalAlpha = 1;
      continue;
    }
    const k = hp / 100;
    let align, firstY;
    const pitch = 166.7 * (t.ls || 1), n = lines.length;
    if (t.k === 'M') {
      const at = t.at || 1;
      align = at % 3 === 1 ? 'left' : at % 3 === 2 ? 'center' : 'right';
      if (at <= 3) firstY = 100;
      else if (at <= 6) firstY = 100 - (100 + (n - 1) * pitch) / 2;
      else firstY = -(n - 1) * pitch;
    } else {
      align = t.ha === 1 ? 'center' : t.ha === 2 ? 'right' : 'left';
      firstY = t.va === 1 ? -22 : t.va === 2 ? 50 : t.va === 3 ? 100 : 0;
    }
    const wf = t.wf || 1, f = set.fileText;
    if (f !== 1) {
      // thu / phóng chữ quanh giữa khối chữ theo chiều ngang → số vẫn nằm giữa dim, chữ không trôi khỏi leader
      if (t._mw == null) t._mw = Math.max(...lines.map((l) => c.measureText(l).width));
      const xc = align === 'left' ? t._mw / 2 : align === 'right' ? -t._mw / 2 : 0;
      // dọc: giữ mép bám (đáy chữ đặt trên đường dim vẫn nằm trên đường dim); ngang: giữ giữa
      const vpos = t.k === 'M' ? ((t.at || 1) <= 3 ? 0 : (t.at || 1) <= 6 ? 1 : 2) : (t.va === 3 ? 0 : t.va === 2 ? 1 : 2);
      const yc = vpos === 0 ? firstY - 72 : vpos === 1 ? firstY + (n - 1) * pitch / 2 - 36 : firstY + (n - 1) * pitch;
      const k0 = k / f;
      c.translate(xc * wf * (k0 - k), yc * (k0 - k));
    }
    c.scale(k * wf, k);
    if (t.ob) c.transform(1, 0, -Math.tan(t.ob), 1, 0, 0);
    c.textAlign = align;
    for (let i = 0; i < n; i++) c.fillText(lines[i], 0, firstY + i * pitch);
  }
  c.globalAlpha = 1;
  c.textAlign = 'left';
}

// ---------------- Dim đo + ghi chú (vẽ chung cho màn hình và ảnh xuất) ----------------
// cỡ chữ dim gần chỗ đang kéo: lấy trung vị các dim có sẵn trong file ở quanh đó
function localDimH(x, y) {
  const P = state.scene?.dimPts;
  if (!P || !P.length) return 0;
  const near = [];
  for (let i = 0; i < P.length; i += 3) near.push([(P[i] - x) ** 2 + (P[i + 1] - y) ** 2, P[i + 2]]);
  near.sort((a, b) => a[0] - b[0]);
  const hs = near.slice(0, 12).map((v) => v[1]).sort((a, b) => a - b);
  return hs[Math.floor(hs.length / 2)] || 0;
}
function dimStyle(hLocal) {
  const d = state.scene?.dimStyle || {};
  const b = state.scene?.full;
  let base = d.txt || 2.5;
  if (!d.found && b) base = Math.max(base, Math.max(b.maxX - b.minX, b.maxY - b.minY) / 120);
  const txt = hLocal > 0 ? hLocal : base;
  const r = txt / (d.txt || txt);
  return {
    h: txt * set.dimText,
    asz: (d.asz || d.txt || txt) * r * set.dimArrow,
    gap: (d.gap ?? txt * 0.25) * r * set.dimGap,
    exo: (d.exo ?? txt * 0.25) * r, exe: (d.exe ?? txt * 0.5) * r,
    tick: !!d.tick, dec: d.dec ?? 0, color: css(d.rgb ?? FG),
  };
}
function fmtLen(L, dec) {
  const v = L.toFixed(Math.max(0, Math.min(4, dec)));
  return dec > 0 ? v.replace('.', ',') : v;
}
// dim: a, b là toạ độ thế giới; o = độ lệch đường dim theo pháp tuyến (trục Y lên)
function drawDim(c, o, view, dpr, st) {
  const { s, tx, ty } = view;
  const A = { x: o.a.x, y: -o.a.y }, B = { x: o.b.x, y: -o.b.y };
  const L = Math.hypot(B.x - A.x, B.y - A.y);
  if (L <= 0) return;
  const ux = (B.x - A.x) / L, uy = (B.y - A.y) / L, nx = -uy, ny = ux;
  const off = -o.o;
  const sg = off >= 0 ? 1 : -1;
  const P1 = { x: A.x + nx * off, y: A.y + ny * off }, P2 = { x: B.x + nx * off, y: B.y + ny * off };
  c.setTransform(dpr * s, 0, 0, dpr * s, dpr * tx, dpr * ty);
  c.strokeStyle = c.fillStyle = st.color;
  c.lineWidth = (dpr >= 2 ? 1.25 : 1) / (s * dpr);
  c.beginPath();
  if (Math.abs(off) > st.exo) {
    c.moveTo(A.x + nx * sg * st.exo, A.y + ny * sg * st.exo); c.lineTo(P1.x + nx * sg * st.exe, P1.y + ny * sg * st.exe);
    c.moveTo(B.x + nx * sg * st.exo, B.y + ny * sg * st.exo); c.lineTo(P2.x + nx * sg * st.exe, P2.y + ny * sg * st.exe);
  }
  c.moveTo(P1.x, P1.y); c.lineTo(P2.x, P2.y);
  c.stroke();
  const a = st.asz;
  if (st.tick) {
    c.beginPath();
    for (const P of [P1, P2]) { const kx = (ux + nx) * a * 0.3536, ky = (uy + ny) * a * 0.3536; c.moveTo(P.x - kx, P.y - ky); c.lineTo(P.x + kx, P.y + ky); }
    c.lineWidth = 2.2 / s;
    c.stroke();
  } else {
    for (const [P, d] of [[P1, 1], [P2, -1]]) {
      const bx = P.x + ux * a * d, by = P.y + uy * a * d, w = a / 6;
      c.beginPath(); c.moveTo(P.x, P.y); c.lineTo(bx + nx * w, by + ny * w); c.lineTo(bx - nx * w, by - ny * w); c.closePath(); c.fill();
    }
  }
  let ang = Math.atan2(uy, ux);
  if (ang > Math.PI / 2 + 1e-6 || ang <= -Math.PI / 2 + 1e-6) ang += Math.PI;
  const upx = Math.sin(ang), upy = -Math.cos(ang);
  const side = (upx * nx + upy * ny) * sg >= 0 ? 1 : -1; // chữ nằm phía ngoài đường dim
  const mx = (P1.x + P2.x) / 2, my = (P1.y + P2.y) / 2;
  const dd = side * (st.gap + st.h / 2);
  const cx = mx + upx * dd, cy = my + upy * dd;
  const hp = st.h * s;
  if (hp < 1.5) return;
  c.setTransform(dpr, 0, 0, dpr, 0, 0);
  c.translate(cx * s + tx, cy * s + ty);
  c.rotate(ang);
  c.scale(hp / 100, hp / 100);
  c.font = FONT; c.textAlign = 'center'; c.textBaseline = 'middle';
  c.fillText(fmtLen(L, st.dec), 0, 4);
  c.setTransform(1, 0, 0, 1, 0, 0);
}

// ---------------- Ghi chú: vẽ (y hệt Quicknote, toạ độ "trang": X = x, Y = −y thế giới) ----------------
const NOTE_FONT = '600 100px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Be Vietnam Pro", Arial, sans-serif';
function textMetrics(o) {
  const m = measureCtx();
  m.font = NOTE_FONT;
  const k = o.size / 100;
  const pad = o.size * 0.42, lh = o.size * 1.28;
  const maxW = Math.max(o.size, o.w - pad * 2);
  const lines = [];
  const fits = (t) => m.measureText(t).width * k <= maxW;
  for (const para of (o.text || '').split('\n')) {
    let line = '';
    for (const tok of para.split(/(\s+)/)) {
      if (!tok) continue;
      if (fits(line + tok)) { line += tok; continue; }
      if (/^\s+$/.test(tok)) { lines.push(line); line = ''; continue; }
      if (line.trim()) { lines.push(line.replace(/\s+$/, '')); line = ''; }
      if (fits(tok)) { line = tok; continue; }
      for (const ch of tok) { if (line && !fits(line + ch)) { lines.push(line); line = ''; } line += ch; }
    }
    lines.push(line);
  }
  const widths = lines.map((l) => m.measureText(l).width * k);
  const bw = Math.min(o.w, Math.max(o.size * 1.2, ...widths) + pad * 2);
  return { lines, widths, pad, lh, bw, bh: lines.length * lh + pad * 2 };
}
function rrPath(c, x, y, w, h, r) {
  r = Math.max(0, Math.min(r, w / 2, h / 2));
  c.beginPath();
  c.moveTo(x + r, y); c.lineTo(x + w - r, y); c.arcTo(x + w, y, x + w, y + r, r);
  c.lineTo(x + w, y + h - r); c.arcTo(x + w, y + h, x + w - r, y + h, r);
  c.lineTo(x + r, y + h); c.arcTo(x, y + h, x, y + h - r, r);
  c.lineTo(x, y + r); c.arcTo(x, y, x + r, y, r); c.closePath();
}
function hexA(hex, a) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}
function drawText(c, o) {
  const t = textMetrics(o);
  if (o.bg && o.bg !== 'none') {
    rrPath(c, o.x, o.y, t.bw, t.bh, o.size * 0.4);
    c.globalAlpha = o.bgOpacity ?? 0.8; c.fillStyle = o.bg; c.fill();
  }
  c.globalAlpha = o.textOpacity ?? 1; c.fillStyle = o.color;
  c.save();
  c.translate(o.x, o.y);
  const k = o.size / 100;
  c.scale(k, k);
  c.font = NOTE_FONT; c.textBaseline = 'middle'; c.textAlign = 'left';
  t.lines.forEach((l, i) => {
    let x = t.pad;
    if (o.align === 'center') x = (t.bw - t.widths[i]) / 2;
    else if (o.align === 'right') x = t.bw - t.pad - t.widths[i];
    c.fillText(l, x / k, (t.pad + i * t.lh + t.lh / 2) / k);
  });
  c.restore();
  c.globalAlpha = 1;
}
function arrowGeom(o) {
  const dx = o.x2 - o.x1, dy = o.y2 - o.y1, len = Math.hypot(dx, dy) || 1;
  const head = Math.min(len * 0.7, o.hd || o.lw * 6.8);
  const hw = head * 0.58, ux = dx / len, uy = dy / len;
  return { len, head, hw, ux, uy, bx: o.x2 - ux * head, by: o.y2 - uy * head };
}
function drawArrow(c, o) {
  const g = arrowGeom(o); if (g.len < o.lw * 0.5) return;
  c.strokeStyle = c.fillStyle = o.color; c.lineWidth = o.lw;
  c.beginPath(); c.moveTo(o.x1, o.y1); c.lineTo(g.bx + g.ux * g.head * 0.3, g.by + g.uy * g.head * 0.3); c.stroke();
  c.beginPath(); c.moveTo(o.x2, o.y2);
  c.lineTo(g.bx - g.uy * g.hw, g.by + g.ux * g.hw); c.lineTo(g.bx + g.uy * g.hw, g.by - g.ux * g.hw);
  c.closePath(); c.lineWidth = o.lw * 0.5; c.fill(); c.stroke();
}
function drawLine(c, o) {
  c.strokeStyle = o.color; c.lineWidth = o.lw;
  if (o.dash !== false) c.setLineDash([o.lw * 3, o.lw * 2.2]);
  c.beginPath(); c.moveTo(o.x1, o.y1); c.lineTo(o.x2, o.y2); c.stroke();
  c.setLineDash([]);
}
const normRect = (o) => ({ x: Math.min(o.x, o.x + o.w), y: Math.min(o.y, o.y + o.h), w: Math.abs(o.w), h: Math.abs(o.h) });
function normRectSk(o) { if (o.w < 0 && o.sk) { o.y += o.sk; o.sk = -o.sk; } Object.assign(o, normRect(o)); }
// khung vát: cạnh phải đẩy lên / xuống một đoạn sk → hình bình hành
function rectPts(o) { const r = normRect(o), s = o.sk || 0; return [[r.x, r.y], [r.x + r.w, r.y + s], [r.x + r.w, r.y + r.h + s], [r.x, r.y + r.h]]; }
function drawRect(c, o) {
  const r = normRect(o);
  if (o.sk) { const P = rectPts(o); c.beginPath(); c.moveTo(P[0][0], P[0][1]); for (let i = 1; i < 4; i++) c.lineTo(P[i][0], P[i][1]); c.closePath(); }
  else rrPath(c, r.x, r.y, r.w, r.h, o.rounded !== false ? o.lw * 4 : 0);
  if (o.filled) { c.globalAlpha = o.fillOpacity; c.fillStyle = o.fill; c.fill(); c.globalAlpha = 1; }
  c.strokeStyle = o.color; c.lineWidth = o.lw; c.stroke();
}
function drawPen(c, o) {
  const p = o.p; if (p.length < 2) return;
  c.strokeStyle = o.color; c.lineWidth = o.lw;
  c.beginPath(); c.moveTo(p[0], p[1]);
  if (p.length === 2) c.lineTo(p[0] + o.lw * 0.01, p[1]);
  for (let i = 2; i < p.length - 2; i += 2) c.quadraticCurveTo(p[i], p[i + 1], (p[i] + p[i + 2]) / 2, (p[i + 1] + p[i + 3]) / 2);
  if (p.length > 2) c.lineTo(p[p.length - 2], p[p.length - 1]);
  c.stroke();
}
function drawNum(c, o, s) {
  const r = o.r;
  c.save(); c.shadowColor = 'rgba(0,0,0,.28)'; c.shadowBlur = r * 0.35 * s; c.shadowOffsetY = r * 0.08 * s;
  c.beginPath(); c.arc(o.x, o.y, r, 0, Math.PI * 2); c.fillStyle = o.color; c.fill(); c.restore();
  c.lineWidth = r * 0.14; c.strokeStyle = o.color === '#ffffff' ? '#16202c' : '#ffffff'; c.stroke();
  const light = ['#ffffff', '#ffd60a', '#ff9f0a', '#30d158'].includes(o.color);
  const t = String(o.n);
  c.save(); c.translate(o.x, o.y + r * 0.06); const k = r * (t.length > 1 ? 1.05 : 1.25) / 100; c.scale(k, k);
  c.fillStyle = light ? '#16202c' : '#ffffff';
  c.font = NOTE_FONT.replace('600', '800'); c.textAlign = 'center'; c.textBaseline = 'middle';
  c.fillText(t, 0, 0); c.restore();
}
// ảnh dán lên bản vẽ: dữ liệu ảnh để riêng, đối tượng chỉ giữ khoá → hoàn tác nhẹ
const imgStore = new Map(); // key → { url, el }
function imgEl(key) {
  const r = imgStore.get(key); if (!r) return null;
  if (!r.el) { r.el = new Image(); r.el.onload = () => requestDraw(); r.el.src = r.url; }
  return r.el.complete && r.el.naturalWidth ? r.el : null;
}
function drawImg(c, o, s) {
  const el = imgEl(o.src);
  c.save(); c.shadowColor = 'rgba(0,0,0,.35)'; c.shadowBlur = 8 * state.dpr; c.shadowOffsetY = 2 * state.dpr;
  c.fillStyle = '#fff'; c.fillRect(o.x, o.y, o.w, o.h); c.restore();
  if (el) c.drawImage(el, o.x, o.y, o.w, o.h);
}
function drawNote(c, o, s) {
  c.save();
  c.lineCap = 'round'; c.lineJoin = 'round';
  if (o.t === 'arrow') drawArrow(c, o);
  else if (o.t === 'line') drawLine(c, o);
  else if (o.t === 'rect') drawRect(c, o);
  else if (o.t === 'text') drawText(c, o);
  else if (o.t === 'pen') drawPen(c, o);
  else if (o.t === 'num') drawNum(c, o, s);
  else if (o.t === 'img') drawImg(c, o, s);
  c.restore();
}
function drawObjs(c, view, dpr, screen) {
  if (!state.scene) return;
  syncAtt();
  const list = state.objs.slice();
  const pv = dimPreview();
  if (pv) list.push(pv);
  for (const o of list) {
    if (screen && editing && editing.id === o.id) continue;   // đang gõ: ô gõ chữ thay chỗ
    if (o.t === 'dim') { if (o.h == null) o.h = localDimH((o.a.x + o.b.x) / 2, (o.a.y + o.b.y) / 2); const st = dimStyle(o.h); if (o.k) for (const q of ['h', 'asz', 'gap', 'exo', 'exe']) st[q] *= o.k; drawDim(c, o, view, dpr, st); continue; }
    c.setTransform(dpr * view.s, 0, 0, dpr * view.s, dpr * view.tx, dpr * view.ty);
    drawNote(c, o, view.s * dpr);
  }
  c.setTransform(1, 0, 0, 1, 0, 0);
}

// ---------------- Hộp bao, chạm trúng, tay nắm (như Quicknote) ----------------
const toScr = (x, y) => ({ x: x * state.view.s + state.view.tx, y: y * state.view.s + state.view.ty }); // trang → màn hình
function dimPts(o) {
  const A = { x: o.a.x, y: -o.a.y }, B = { x: o.b.x, y: -o.b.y };
  const L = Math.hypot(B.x - A.x, B.y - A.y) || 1, nx = -(B.y - A.y) / L, ny = (B.x - A.x) / L, off = -o.o;
  return [A, B, { x: A.x + nx * off, y: A.y + ny * off }, { x: B.x + nx * off, y: B.y + ny * off }];
}
function bbox(o) {
  if (o.t === 'arrow' || o.t === 'line') { const x = Math.min(o.x1, o.x2), y = Math.min(o.y1, o.y2); return { x, y, w: Math.abs(o.x2 - o.x1), h: Math.abs(o.y2 - o.y1) }; }
  if (o.t === 'rect') { const r = normRect(o), s = o.sk || 0; return { x: r.x, y: Math.min(r.y, r.y + s), w: r.w, h: r.h + Math.abs(s) }; }
  if (o.t === 'num') return { x: o.x - o.r, y: o.y - o.r, w: o.r * 2, h: o.r * 2 };
  if (o.t === 'img') return { x: o.x, y: o.y, w: o.w, h: o.h };
  if (o.t === 'text') { const t = textMetrics(o); return { x: o.x, y: o.y, w: t.bw, h: t.bh }; }
  const P = o.t === 'dim' ? dimPts(o).flatMap((q) => [q.x, q.y]) : o.p;
  let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
  for (let i = 0; i < P.length; i += 2) { x1 = Math.min(x1, P[i]); y1 = Math.min(y1, P[i + 1]); x2 = Math.max(x2, P[i]); y2 = Math.max(y2, P[i + 1]); }
  return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
}
function distSeg(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1, dy = y2 - y1, l = dx * dx + dy * dy;
  const t = l ? clamp(((px - x1) * dx + (py - y1) * dy) / l, 0, 1) : 0;
  return Math.hypot(px - x1 - t * dx, py - y1 - t * dy);
}
function hit(o, p, tol) {
  if (o.t === 'dim') { const [A, B, P1, P2] = dimPts(o); return distSeg(p.x, p.y, P1.x, P1.y, P2.x, P2.y) <= tol * 1.4 || distSeg(p.x, p.y, A.x, A.y, P1.x, P1.y) <= tol || distSeg(p.x, p.y, B.x, B.y, P2.x, P2.y) <= tol; }
  if (o.t === 'num') return Math.hypot(p.x - o.x, p.y - o.y) <= o.r + tol;
  if (o.t === 'line') return distSeg(p.x, p.y, o.x1, o.y1, o.x2, o.y2) <= o.lw / 2 + tol;
  if (o.t === 'arrow') return distSeg(p.x, p.y, o.x1, o.y1, o.x2, o.y2) <= o.lw / 2 + tol + arrowGeom(o).hw * 0.3;
  if (o.t === 'pen') {
    const q = o.p; if (q.length === 2) return Math.hypot(p.x - q[0], p.y - q[1]) <= o.lw / 2 + tol;
    for (let i = 0; i < q.length - 2; i += 2) if (distSeg(p.x, p.y, q[i], q[i + 1], q[i + 2], q[i + 3]) <= o.lw / 2 + tol) return true;
    return false;
  }
  if (o.t === 'rect' && o.sk) {
    const P = rectPts(o);
    for (let i = 0; i < 4; i++) { const a = P[i], b2 = P[(i + 1) % 4]; if (distSeg(p.x, p.y, a[0], a[1], b2[0], b2[1]) <= o.lw / 2 + tol) return true; }
    if (!o.filled) return false;
    let inn = false; for (let i = 0, j = 3; i < 4; j = i++) { const [xi, yi] = P[i], [xj, yj] = P[j]; if ((yi > p.y) !== (yj > p.y) && p.x < (xj - xi) * (p.y - yi) / (yj - yi) + xi) inn = !inn; }
    return inn;
  }
  const b = bbox(o);
  const inside = p.x >= b.x - tol && p.x <= b.x + b.w + tol && p.y >= b.y - tol && p.y <= b.y + b.h + tol;
  if (!inside) return false;
  if (o.t === 'text' || o.t === 'img' || o.filled) return true;
  const e = o.lw / 2 + tol;
  return p.x <= b.x + e || p.x >= b.x + b.w - e || p.y <= b.y + e || p.y >= b.y + b.h - e;
}
function topHit(p) {
  const tol = (IS_TOUCH ? 14 : 7) / state.view.s;
  for (let i = state.objs.length - 1; i >= 0; i--) if (hit(state.objs[i], p, tol)) return state.objs[i];
  return null;
}
function handles(o) {
  if (o.t === 'arrow' || o.t === 'line') return [{ k: 'p1', x: o.x1, y: o.y1 }, { k: 'p2', x: o.x2, y: o.y2 }];
  if (o.t === 'rect') { const r = normRect(o), s = o.sk || 0; return [
    { k: 'nw', x: r.x, y: r.y }, { k: 'ne', x: r.x + r.w, y: r.y + s },
    { k: 'sw', x: r.x, y: r.y + r.h }, { k: 'se', x: r.x + r.w, y: r.y + r.h + s },
    { k: 'sk', x: r.x + r.w, y: r.y + r.h / 2 + s }]; }
  if (o.t === 'img') return [{ k: 'nw', x: o.x, y: o.y }, { k: 'ne', x: o.x + o.w, y: o.y }, { k: 'sw', x: o.x, y: o.y + o.h }, { k: 'se', x: o.x + o.w, y: o.y + o.h }];
  if (o.t === 'text') { const t = textMetrics(o);
    if (WIDE()) return [{ k: 'tw', x: o.x + t.bw, y: o.y + t.bh / 2 }, { k: 'ts', x: o.x + t.bw, y: o.y + t.bh }];
    return [{ k: 'tc', x: o.x + t.bw, y: o.y + t.bh }]; }
  return [];
}
function hitHandle(o, sx, sy) {
  const R = IS_TOUCH ? 22 : 12;
  for (const h of handles(o)) { const q = toScr(h.x, h.y); if (Math.hypot(q.x - sx, q.y - sy) <= R) return h.k; }
  return null;
}
function paintSelection() {
  const o = getObj(state.nsel); if (!o || (editing && editing.id === o.id)) return;
  const b = bbox(o), a = toScr(b.x, b.y), z = toScr(b.x + b.w, b.y + b.h), pad = 6;
  ctx.save();
  ctx.setLineDash([6, 4]); ctx.lineWidth = 1.5; ctx.strokeStyle = '#7632F7';
  if (o.t !== 'arrow' && o.t !== 'line') ctx.strokeRect(a.x - pad, a.y - pad, z.x - a.x + pad * 2, z.y - a.y + pad * 2);
  ctx.setLineDash([]);
  for (const h of handles(o)) {
    const q = toScr(h.x, h.y);
    ctx.beginPath();
    if (h.k === 'sk') {
      const R = IS_TOUCH ? 13 : 11; ctx.arc(q.x, q.y, R, 0, Math.PI * 2); ctx.fillStyle = '#7632F7'; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = '#fff'; ctx.stroke();
      ctx.beginPath(); ctx.moveTo(q.x, q.y - R * 0.55); ctx.lineTo(q.x, q.y + R * 0.55);
      ctx.moveTo(q.x - R * 0.32, q.y - R * 0.25); ctx.lineTo(q.x, q.y - R * 0.6); ctx.lineTo(q.x + R * 0.32, q.y - R * 0.25);
      ctx.moveTo(q.x - R * 0.32, q.y + R * 0.25); ctx.lineTo(q.x, q.y + R * 0.6); ctx.lineTo(q.x + R * 0.32, q.y + R * 0.25);
      ctx.lineWidth = 1.8; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.stroke(); continue;
    }
    if (h.k === 'tw') { const hw = IS_TOUCH ? 6 : 5, hh = IS_TOUCH ? 14 : 11; rrPath(ctx, q.x - hw, q.y - hh, hw * 2, hh * 2, hw); }
    else ctx.arc(q.x, q.y, IS_TOUCH ? 9 : 6, 0, Math.PI * 2);
    ctx.fillStyle = '#fff'; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = '#7632F7'; ctx.stroke();
  }
  ctx.restore();
}
// nút ✕ đỏ ngay cạnh nét đang chọn: xoá nhanh
const selDel = $('selDel');
function placeSelDel() {
  const o = getObj(state.nsel);
  if (!o || editing || G || (!state.notes && o.t !== 'dim')) { selDel.hidden = true; return; }
  let q;
  if (o.t === 'arrow' || o.t === 'line') {
    const lo = o.y2 >= o.y1 ? { x: o.x2, y: o.y2 } : { x: o.x1, y: o.y1 };
    const s = toScr(lo.x, lo.y); q = { x: s.x - 44, y: s.y - 6 };
  } else { const b = bbox(o), s = toScr(b.x, b.y + b.h); q = { x: s.x - 36, y: s.y + 4 }; }
  selDel.hidden = false;
  selDel.style.left = clamp(q.x, 6, state.W - 40) + 'px';
  selDel.style.top = clamp(q.y, 6, state.H - 40) + 'px';
}
selDel.addEventListener('click', () => deleteSel());

// ---------------- Nút × xoá dim khi đang kéo dim ----------------
function delButtons() {
  if (state.tool !== 'dim') return [];
  const out = [];
  state.objs.forEach((o, i) => {
    if (o.t !== 'dim') return;
    const b = bbox(o), q = toScr(b.x, b.y + b.h);
    out.push({ i, X: q.x - 10, Y: q.y + 10 });
  });
  return out;
}
function hitDel(X, Y) {
  const r = IS_TOUCH ? 16 : 11;
  for (const d of delButtons().reverse()) if (Math.hypot(X - d.X, Y - d.Y) <= r) return d.i;
  return -1;
}
function drawDelButtons() {
  for (const d of delButtons()) {
    ctx.beginPath(); ctx.arc(d.X, d.Y, 9, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,255,255,.95)'; ctx.fill();
    ctx.lineWidth = 1; ctx.strokeStyle = 'rgba(22,32,44,.25)'; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(d.X - 3.5, d.Y - 3.5); ctx.lineTo(d.X + 3.5, d.Y + 3.5); ctx.moveTo(d.X + 3.5, d.Y - 3.5); ctx.lineTo(d.X - 3.5, d.Y + 3.5);
    ctx.lineWidth = 1.8; ctx.strokeStyle = '#e5484d'; ctx.lineCap = 'round'; ctx.stroke();
  }
}

function drawUi() {
  const dpr = state.dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const blue = '#a78bfa';
  drawDelButtons();
  paintSelection();
  if (editing) placeTA();
  placeSelDel();
  if (state.sel != null && state.layerOn[state.sel]) {
    const v = state.view;
    ctx.setTransform(dpr * v.s, 0, 0, -dpr * v.s, dpr * v.tx, dpr * v.ty);
    ctx.strokeStyle = 'rgba(167,139,250,.95)'; ctx.lineWidth = 3 / v.s; ctx.lineJoin = 'round';
    for (const st of state.strokes) if (st.l === state.sel) ctx.stroke(st.path);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  if (state.tool === 'dim') {
    const D = state.dimStep || {};
    const pts = [];
    if (D.a) pts.push(D.a);
    if (D.b) pts.push(D.b);
    if (state.hover && !D.b) pts.push(state.hover);
    for (const p of pts) {
      const P = toScreen(p.x, p.y);
      ctx.fillStyle = '#fff'; ctx.strokeStyle = blue; ctx.lineWidth = 2;
      ctx.beginPath();
      if (p.snap) { drawSnapMark(P.X, P.Y, p.k); continue; }
      ctx.arc(P.X, P.Y, 5, 0, Math.PI * 2);
      ctx.fill(); ctx.stroke();
    }
    if (D.a && !D.b && state.hover) {
      const A = toScreen(D.a.x, D.a.y), B = toScreen(state.hover.x, state.hover.y);
      ctx.setLineDash([6, 5]); ctx.beginPath(); ctx.moveTo(A.X, A.Y); ctx.lineTo(B.X, B.Y); ctx.stroke(); ctx.setLineDash([]);
    }
  }
  if (state.snapMark && noteMode() && SNAP_TOOLS.has(state.tool)) { const q = toScr(state.snapMark.x, state.snapMark.y); drawSnapMark(q.x, q.y, state.snapMark.k); }
  if (state.tool === 'export' && state.exportRect) {
    const r = normRect(state.exportRect);
    ctx.fillStyle = 'rgba(0,0,0,.45)';
    ctx.beginPath(); ctx.rect(0, 0, state.W, state.H); ctx.rect(r.x, r.y, r.w, r.h); ctx.fill('evenodd');
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5; ctx.setLineDash([6, 4]);
    ctx.strokeRect(r.x, r.y, r.w, r.h); ctx.setLineDash([]);
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
}

// ---------------- Bắt điểm ----------------
// Lưới bắt điểm kiểu CAD: k = 0 đầu mút / đỉnh, 1 trung điểm, 2 tâm cung tròn
function buildGrid() {
  const b = state.scene.full;
  const span = Math.max(b.maxX - b.minX, b.maxY - b.minY, 1e-6);
  const cell = span / 512;
  const map = new Map();
  const put = (x, y, k) => {
    const key = Math.floor(x / cell) * 73856093 ^ Math.floor(y / cell) * 19349663;
    let a = map.get(key); if (!a) { a = []; map.set(key, a); }
    a.push(x, y, k);
  };
  for (const st of state.strokes) {
    const d = st.data; let i = 0;
    while (i < d.length) {
      const n = d[i++], P = (k) => [d[i + 2 * k], d[i + 2 * k + 1]];
      const c = n >= 8 ? arcFit(d, i, n) : null;
      if (c) {
        put(c.x, c.y, 2);
        if (!c.closed) { const a = P(0), z = P(n - 1), m = P(n >> 1); put(a[0], a[1], 0); put(z[0], z[1], 0); put(m[0], m[1], 1); }
      } else {
        for (let k = 0; k < n; k++) {
          const a = P(k); put(a[0], a[1], 0);
          if (k + 1 < n) { const z = P(k + 1); put((a[0] + z[0]) / 2, (a[1] + z[1]) / 2, 1); }
        }
      }
      i += 2 * n;
    }
  }
  return { cell, map };
}
// Nét nhiều đỉnh nằm trên một đường tròn (cung, hình tròn đã chia nét) → trả về tâm
function arcFit(d, i, n) {
  const P = (k) => [d[i + 2 * k], d[i + 2 * k + 1]];
  const a = P(0), z = P(n - 1);
  const closed = Math.hypot(a[0] - z[0], a[1] - z[1]) < 1e-9;
  const b = P(Math.floor(n / 3)), c = P(Math.floor(2 * n / 3));
  const D = 2 * (a[0] * (b[1] - c[1]) + b[0] * (c[1] - a[1]) + c[0] * (a[1] - b[1]));
  if (Math.abs(D) < 1e-12) return null;
  const s1 = a[0] * a[0] + a[1] * a[1], s2 = b[0] * b[0] + b[1] * b[1], s3 = c[0] * c[0] + c[1] * c[1];
  const x = (s1 * (b[1] - c[1]) + s2 * (c[1] - a[1]) + s3 * (a[1] - b[1])) / D;
  const y = (s1 * (c[0] - b[0]) + s2 * (a[0] - c[0]) + s3 * (b[0] - a[0])) / D;
  const r = Math.hypot(a[0] - x, a[1] - y);
  if (!(r > 0)) return null;
  for (let k = 0; k < n; k++) { const p = P(k); if (Math.abs(Math.hypot(p[0] - x, p[1] - y) - r) > r * 0.02) return null; }
  return { x, y, closed };
}
function snap(X, Y) {
  const w = toWorld(X, Y);
  if (!state.grid) state.grid = buildGrid();
  const { cell, map } = state.grid;
  const rad = (IS_TOUCH ? 18 : 14) / state.view.s;
  const r = Math.ceil(rad / cell);
  if (r > 16) return { ...w, snap: false };
  const cx = Math.floor(w.x / cell), cy = Math.floor(w.y / cell);
  let best = null, bd = rad * rad;
  for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) {
    const a = map.get((cx + i) * 73856093 ^ (cy + j) * 19349663);
    if (!a) continue;
    for (let k = 0; k < a.length; k += 3) {
      const dx = a[k] - w.x, dy = a[k + 1] - w.y, d = (dx * dx + dy * dy) * (a[k + 2] === 0 ? 0.8 : 1);   // ưu tiên đầu mút
      if (d < bd) { bd = d; best = { x: a[k], y: a[k + 1], snap: true, k: a[k + 2] }; }
    }
  }
  return best || { ...w, snap: false };
}
// Bắt điểm trong toạ độ trang (ghi chú dùng Y ngược)
function snapPage(X, Y) { const s = snap(X, Y); return { x: s.x, y: -s.y, snap: s.snap, k: s.k }; }
// Ký hiệu bắt điểm như CAD: □ đầu mút, △ trung điểm, ○ tâm
function drawSnapMark(X, Y, k) {
  ctx.save(); ctx.fillStyle = 'rgba(255,255,255,.9)'; ctx.strokeStyle = '#a78bfa'; ctx.lineWidth = 2;
  ctx.beginPath();
  if (k === 1) { ctx.moveTo(X, Y - 8); ctx.lineTo(X + 7.5, Y + 5.5); ctx.lineTo(X - 7.5, Y + 5.5); ctx.closePath(); }
  else if (k === 2) ctx.arc(X, Y, 7, 0, Math.PI * 2);
  else ctx.rect(X - 6, Y - 6, 12, 12);
  ctx.fill(); ctx.stroke(); ctx.restore();
}

// ---------------- Công cụ dim ----------------
const nf = (v, d = 2) => v.toLocaleString('vi-VN', { maximumFractionDigits: d, minimumFractionDigits: 0 });
function dimOffsetFor(a, b, p) {
  const L = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  return ((p.x - a.x) * -(b.y - a.y) + (p.y - a.y) * (b.x - a.x)) / L;
}
function dimPreview() {
  const D = state.dimStep;
  if (state.tool !== 'dim' || !D || !D.a || !D.b) return null;
  return { t: 'dim', a: D.a, b: D.b, o: state.hover ? dimOffsetFor(D.a, D.b, state.hover) : 0 };
}
function dimTap(X, Y) {
  const D = state.dimStep || (state.dimStep = {});
  if (!D.a) D.a = snap(X, Y);
  else if (!D.b) {
    D.b = snap(X, Y);
    if (Math.hypot(D.b.x - D.a.x, D.b.y - D.a.y) < 1e-9) D.b = null;
  } else {
    const before = snapObjs();
    state.objs.push({ id: uid(), t: 'dim', a: D.a, b: D.b, o: dimOffsetFor(D.a, D.b, toWorld(X, Y)) });
    state.dimStep = {};
    pushUndo(before);
  }
  state.hover = null;
  updateChip();
  requestDraw();
}
function updateChip() {
  const chip = $('chip'), txt = $('chipTxt');
  if (state.tool === 'dim') {
    chip.hidden = false;
    $('chipAll').hidden = !state.objs.some((o) => o.t === 'dim');
    $('chipUndo').hidden = !state.undo.length && !(state.dimStep && state.dimStep.a);
    $('chipFull').hidden = true;
    const D = state.dimStep || {};
    const u = state.scene?.info.units || '';
    if (!D.a) { txt.innerHTML = 'Chạm điểm đầu để kéo dim<span class="sub">Tự bắt đầu mút, trung điểm, tâm</span>'; return; }
    const B = D.b || state.hover;
    if (!B) { txt.innerHTML = 'Chạm điểm cuối<span class="sub">Tự bắt đầu mút, trung điểm, tâm</span>'; return; }
    const dx = B.x - D.a.x, dy = B.y - D.a.y, d = Math.hypot(dx, dy);
    const extra = u === 'mm' && d >= 1000 ? ' (' + nf(d / 1000, 3) + ' m)' : '';
    txt.innerHTML = '<b>' + nf(d) + (u ? ' ' + u : '') + '</b>' + extra + '<span class="sub">' + (D.b ? 'Chạm chỗ đặt đường dim' : 'ΔX ' + nf(Math.abs(dx)) + ' · ΔY ' + nf(Math.abs(dy))) + '</span>';
  } else if (state.tool === 'export') {
    chip.hidden = false;
    $('chipAll').hidden = true; $('chipUndo').hidden = true; $('chipFull').hidden = false;
    txt.innerHTML = 'Kéo khung vùng cần ' + (state.exportAct === 'copy' ? 'chép' : 'lưu') + ' ảnh<span class="sub">hoặc lấy cả màn hình</span>';
  } else chip.hidden = true;
}

// ---------------- Ghi chú kiểu Quicknote (chép nguyên cơ chế) ----------------
const COLORS = ['#ff3b30', '#ff9f0a', '#ffd60a', '#30d158', '#2563eb', '#000000', '#ffffff'];
const uid = () => Math.random().toString(36).slice(2, 10);
const LW_PX = [2, 3.2, 5.2];                      // 3 độ dày nét, px trên màn hình
const NUM_K = [0.75, 1, 1.4];
const scr = () => 1 / (state.view.s || 1);       // 1px màn hình = ? đơn vị bản vẽ
const lwScr = (i) => LW_PX[i] * scr();
const textPx = () => (WIDE() ? 15 : 16) * scr();
const numR = (wl) => (IS_TOUCH ? 13 : 12) * NUM_K[wl] * scr();
const DEFAULT_PREFS = {
  arrow: { color: '#ff3b30', wl: 1 },
  line: { color: '#ff3b30', wl: 1, dash: true },
  rect: { color: '#ff3b30', wl: 1, filled: false, fill: '#ffd60a', fillOpacity: 0.3, rounded: true },
  text: { color: '#000000', bg: '#ff9f0a', bgOpacity: 0.8, textOpacity: 1, sizeK: 1, align: 'left' },
  pen: { color: '#ff3b30', wl: 1 },
  num: { color: '#ff3b30', wl: 1 },
};
const prefs = (() => {
  let p = {}; try { p = JSON.parse(LS.getItem('coicad.prefs') || '{}'); } catch { /* */ }
  const out = {}; for (const k in DEFAULT_PREFS) out[k] = { ...DEFAULT_PREFS[k], ...(p[k] || {}) };
  return out;
})();
const savePrefs = () => { try { LS.setItem('coicad.prefs', JSON.stringify(prefs)); } catch { /* */ } };
const getObj = (id) => (id ? state.objs.find((o) => o.id === id) : null);
const snapObjs = () => JSON.stringify(state.objs);
function pushUndo(before) {
  if (before === snapObjs()) return;
  state.undo.push(before); if (state.undo.length > 150) state.undo.shift();
  state.redo = [];
  updateChip();
}
function undo() {
  if (editing) { finishEdit(); }
  if (state.dimStep && state.dimStep.a) { state.dimStep = {}; updateChip(); requestDraw(); return; }
  if (!state.undo.length) { toast('Chưa có gì để hoàn tác'); return; }
  state.redo.push(snapObjs()); state.objs = JSON.parse(state.undo.pop());
  state.nsel = null; updateChip(); refresh();
}
function redo() {
  if (editing) finishEdit();
  if (!state.redo.length) return;
  state.undo.push(snapObjs()); state.objs = JSON.parse(state.redo.pop());
  state.nsel = null; updateChip(); refresh();
}
function refresh() { renderOpts(); requestDraw(); }
function setNotes(on) {
  state.notes = on;
  $('tb').hidden = on; $('tbn').hidden = !on;
  setTool(null);
  if (on && !LS.getItem('xemcad.notesHint')) { toast('Chọn công cụ rồi vẽ lên bản vẽ. Hai ngón tay để kéo, phóng.', 4000); LS.setItem('xemcad.notesHint', '1'); }
  for (const p of document.querySelectorAll('.panel')) if (!p.hidden) openPanel(p.id, false);
  requestDraw();
}
function syncToolButtons() {
  const t = state.tool;
  for (const b of document.querySelectorAll('[data-tool]')) b.classList.toggle('on', b.dataset.tool === t);
  $('bDo').classList.toggle('on', t === 'dim');
  cv.style.cursor = t ? 'crosshair' : '';
}
function setTool(t) {
  if (t && state.tool === t) t = null; // chạm lại = bỏ chọn (về chọn / di chuyển)
  finishEdit();
  if (t && state.sel != null) clearSel();
  state.tool = t;
  state.dimStep = t === 'dim' ? {} : null; state.hover = null; state.exportRect = null;
  if (t === 'text') toast('Chạm vào bản vẽ để viết chữ · chạm vào số ① để viết ngay sau số');
  if (t === 'pen') toast('Bút vẽ tự do · chọn màu, độ dày; nút tẩy để xoá nét');
  if (t === 'arrowtext') toast('Kéo mũi tên tới chỗ cần chỉ · thả ra là gõ chữ ngay ở đuôi');
  if (t === 'line' || t === 'arrow') toast('Tự bắt điểm như CAD: □ đầu mút · △ trung điểm · ○ tâm');
  if (t === 'num') toast('Chạm lên bản vẽ để đánh số 1, 2, 3… · kéo số để dời chỗ');
  state.nsel = null; state.eraser = false; state.target = 'main'; state.snapMark = null;
  syncToolButtons();
  updateChip();
  refresh();
}
function nextNum() { return state.objs.reduce((a, o) => (o.t === 'num' ? Math.max(a, o.n) : a), 0) + 1; }
const attOf = (n) => state.objs.find((o) => o.t === 'text' && o.att === n.id);
function newObj(tool, p) {
  const P = prefs[tool];
  const lw = () => lwScr(P.wl);
  if (tool === 'line') return { id: uid(), t: 'line', x1: p.x, y1: p.y, x2: p.x, y2: p.y, color: P.color, lw: lw(), wl: P.wl, dash: P.dash };
  if (tool === 'arrow') return { id: uid(), t: 'arrow', x1: p.x, y1: p.y, x2: p.x, y2: p.y, color: P.color, lw: lw(), wl: P.wl, hd: (10 + LW_PX[P.wl] * 2.6) * scr() };
  if (tool === 'rect') return { id: uid(), t: 'rect', x: p.x, y: p.y, w: 0, h: 0, color: P.color, lw: lw(), wl: P.wl,
    filled: P.filled, fill: P.fill, fillOpacity: P.fillOpacity, rounded: P.rounded };
  if (tool === 'num') return { id: uid(), t: 'num', x: p.x, y: p.y, n: nextNum(), wl: P.wl, r: numR(P.wl), color: P.color };
  if (tool === 'pen') return { id: uid(), t: 'pen', p: [p.x, p.y], color: P.color, lw: lw(), wl: P.wl };
  const size = textPx() * P.sizeK;
  const w = Math.min(state.W * 0.75 * scr(), size * 14);
  return { id: uid(), t: 'text', x: p.x - size * 0.6, y: p.y - size * 0.9, w, size,
    text: '', color: P.color, bg: P.bg, bgOpacity: P.bgOpacity, textOpacity: P.textOpacity, align: P.align };
}
// Chữ gắn vào số / mũi tên
function syncAtt() {
  for (const o of state.objs) {
    if (o.t !== 'text' || !o.att) continue;
    const n = state.objs.find((x) => x.id === o.att);
    if (!n) { delete o.att; continue; }
    if (n.t === 'arrow' && o.free) {          // chữ tự do: ĐẦU mũi tên đứng yên, đuôi bám theo ô chữ
      const t = textMetrics({ ...o, text: o.text || ' ' }), hw = t.bw / 2, hh = t.bh / 2;
      const cx = o.x + hw, cy = o.y + hh, dx = n.x2 - cx, dy = n.y2 - cy, gap = n.lw * 3.5;
      const k = Math.min(dx ? hw / Math.abs(dx) : Infinity, dy ? hh / Math.abs(dy) : Infinity);
      if (k < 1) { const L = Math.hypot(dx, dy) || 1; n.x1 = cx + dx * k + dx / L * gap; n.y1 = cy + dy * k + dy / L * gap; }
      continue;
    }
    if (n.t === 'arrow') {                    // ô chữ ở đuôi mũi tên, phía ngược hướng mũi tên chỉ
      const t = textMetrics({ ...o, text: o.text || ' ' });
      const dx = n.x2 - n.x1, dy = n.y2 - n.y1, gap = n.lw * 5;
      if (Math.abs(dx) >= Math.abs(dy)) { o.x = dx > 0 ? n.x1 - t.bw - gap : n.x1 + gap; o.y = n.y1 - t.bh / 2; }
      else { o.x = n.x1 - t.bw / 2; o.y = dy > 0 ? n.y1 - t.bh - gap : n.y1 + gap; }
      continue;
    }
    o.x = n.x + n.r * 1.45;
    const t = textMetrics({ ...o, text: o.text || ' ' });
    o.y = n.y - t.bh / 2;
  }
}
function dragHandle(o, k, a, p, g) {
  if (!o) return;
  if (o.t === 'arrow' || o.t === 'line') {
    const tx = o.t === 'arrow' && state.objs.find((x) => x.t === 'text' && x.att === o.id);
    if (k === 'p1') { o.x1 = p.x; o.y1 = p.y; if (tx) tx.free = false; }      // kéo đuôi: chữ đi theo đuôi
    else { o.x2 = p.x; o.y2 = p.y; }                                            // kéo đầu: chỉ đầu đổi chỗ
    return;
  }
  if (o.t === 'img') {
    const fx = k.includes('w') ? a.x + a.w : a.x, fy = k.includes('n') ? a.y + a.h : a.y, ar = a.h / a.w;
    const w = Math.max(16 * scr(), Math.max(Math.abs(p.x - fx), Math.abs(p.y - fy) / ar)), h = w * ar;
    o.w = w; o.h = h; o.x = k.includes('w') ? fx - w : fx; o.y = k.includes('n') ? fy - h : fy; return;
  }
  if (o.t === 'rect') {
    if (k === 'sk') { o.sk = (a.sk || 0) + p.y - g.p0.y; return; }
    const r = normRect(a), py = k.includes('e') ? p.y - (a.sk || 0) : p.y;
    const fx = k.includes('w') ? r.x + r.w : r.x, fy = k.includes('n') ? r.y + r.h : r.y;
    o.x = fx; o.y = fy; o.w = p.x - fx; o.h = py - fy; return;
  }
  if (o.t === 'text') {
    const dx = p.x - g.p0.x, dy = p.y - g.p0.y, t0 = textMetrics(a);
    if (k === 'tw') g.tmode = 'width';
    else if (k === 'ts') g.tmode = 'size';
    else if (!g.tmode && Math.hypot(dx, dy) * state.view.s > 10) g.tmode = Math.abs(dy) < Math.abs(dx) * 0.45 ? 'width' : 'size';
    if (g.tmode === 'width') { o.w = Math.max(a.size * 2, t0.bw + dx); o.size = a.size; return; }
    if (g.tmode === 'size') {
      const k2 = clamp((t0.bw + t0.bh + dx + dy) / (t0.bw + t0.bh), 0.2, 8);
      o.size = a.size * k2; o.w = a.w * k2;
    }
  }
}
function erase(p) {
  const tol = (IS_TOUCH ? 16 : 10) / state.view.s;
  state.objs = state.objs.filter((o) => !(o.t === 'pen' && hit(o, p, tol)));
}

// ---------------- Sửa chữ ----------------
const ta = $('ta');
let editing = null;  // { id, before }
function startEdit(o, before) {
  editing = { id: o.id, before };
  ta.value = o.text; ta.hidden = false;
  placeTA(); ta.focus({ preventScroll: true });
  const n = ta.value.length; ta.setSelectionRange(n, n);
  refresh(); setTimeout(keepTAVisible, 350);
}
function placeTA() {
  const o = getObj(editing?.id); if (!o) return;
  const t = textMetrics({ ...o, text: o.text || ' ' }), s = state.view.s, q = toScr(o.x, o.y);
  // ô gõ luôn dùng cỡ chữ ≥16px để Safari không tự phóng to trang, rồi thu lại bằng transform
  const fs = o.size * s, k = fs < 16 ? fs / 16 : 1, inv = 1 / k;
  Object.assign(ta.style, {
    left: q.x + 'px', top: q.y + 'px', transform: `scale(${k})`,
    width: (Math.min(o.w, t.bw + o.size) * s * inv) + 'px', height: (t.bh * s * inv) + 'px',
    fontSize: fs * inv + 'px', lineHeight: t.lh * s * inv + 'px', padding: (t.pad * s * inv) + 'px',
    borderRadius: (o.size * 0.4 * s * inv) + 'px', color: o.color, textAlign: o.align || 'left',
    background: !o.bg || o.bg === 'none' ? 'transparent' : hexA(o.bg, o.bgOpacity ?? 0.8),
    WebkitTextFillColor: hexA(o.color, o.textOpacity ?? 1),
  });
}
function keepTAVisible() {
  if (!editing) return;
  const vv = window.visualViewport, r = ta.getBoundingClientRect();
  const visBottom = vv ? vv.height + vv.offsetTop : innerHeight;
  const tb = $('tbn').getBoundingClientRect(), topLim = WIDE() ? 8 : tb.bottom + 8;
  const limit = visBottom - 12;
  if (r.bottom > limit) { state.view.ty -= r.bottom - limit; requestDraw(); }
  else if (r.top < topLim) { state.view.ty += topLim - r.top; requestDraw(); }
}
ta.addEventListener('input', () => { const o = getObj(editing?.id); if (o) { o.text = ta.value; requestDraw(); } });
ta.addEventListener('blur', () => finishEdit());
// đang gõ mà kéo ô chữ → di chuyển chữ luôn (chạm không kéo = đặt con trỏ như bình thường)
let taDrag = null;
ta.addEventListener('pointerdown', (e) => {
  const o = getObj(editing?.id); if (!o) return;
  let d = (o.att && getObj(o.att)) || o;        // chữ gắn số: kéo ô chữ = kéo cả số
  if (d.t === 'arrow') { o.free = true; d = o; } // chữ gắn mũi tên: chỉ dời chữ
  taDrag = { id: e.pointerId, x: e.clientX, y: e.clientY, d, ox: d.x, oy: d.y, on: false };
});
ta.addEventListener('pointermove', (e) => {
  if (!taDrag || e.pointerId !== taDrag.id) return;
  const dx = e.clientX - taDrag.x, dy = e.clientY - taDrag.y;
  if (!taDrag.on && Math.hypot(dx, dy) < 8) return;
  if (!taDrag.on) { taDrag.on = true; try { ta.setPointerCapture(e.pointerId); } catch { /* */ } }
  e.preventDefault();
  const d = taDrag.d;
  d.x = taDrag.ox + dx / state.view.s; d.y = taDrag.oy + dy / state.view.s;
  syncAtt(); requestDraw();
});
const taUp = () => { taDrag = null; };
ta.addEventListener('pointerup', taUp); ta.addEventListener('pointercancel', taUp);
ta.addEventListener('keydown', (e) => { if (e.key === 'Escape' || (e.key === 'Enter' && (e.metaKey || e.ctrlKey))) { e.preventDefault(); finishEdit(); } });
window.visualViewport?.addEventListener('resize', () => setTimeout(keepTAVisible, 50));
function finishEdit() {
  if (!editing) return;
  const ed = editing; editing = null;
  ta.hidden = true; if (document.activeElement === ta) ta.blur();
  const o = getObj(ed.id);
  if (o) {
    o.text = ta.value;
    if (!o.text.trim()) { state.objs.splice(state.objs.indexOf(o), 1); state.nsel = null; }
  }
  pushUndo(ed.before);
  if (state.tool === 'text') { state.tool = null; syncToolButtons(); }   // viết xong chữ → về chọn / di chuyển
  refresh();
}

// ---------------- Bảng tuỳ chọn (màu, độ dày, …) ----------------
const opts = $('opts');
const IC = {
  trash: '<svg viewBox="0 0 24 24"><path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 14H6L5 6"/></svg>',
  eraser: '<svg viewBox="0 0 24 24"><path d="M20 20H8l-5-5a2 2 0 010-2.8L13 2.4a2 2 0 012.8 0l5.2 5.2a2 2 0 010 2.8L11 20"/><path d="M6 11l7 7"/></svg>',
  al: { left: '<svg viewBox="0 0 24 24"><path d="M4 6h16M4 12h10M4 18h13"/></svg>',
        center: '<svg viewBox="0 0 24 24"><path d="M4 6h16M7 12h10M5 18h14"/></svg>',
        right: '<svg viewBox="0 0 24 24"><path d="M4 6h16M10 12h10M7 18h13"/></svg>' },
};
function ctxObj() {
  const o = getObj(state.nsel);
  if (o) return { o, type: o.t };
  const t = state.tool === 'arrowtext' ? 'arrow' : state.tool;
  return { o: null, type: state.notes && prefs[t] ? t : null };
}
function curVal(o, type, key) { return o ? o[key] : prefs[type][key]; }
function widthLevel(o, type) { return o ? (o.wl ?? 1) : prefs[type].wl; }
let optsPos = (() => { try { return JSON.parse(LS.getItem('coicad.optsPos') || 'null'); } catch { return null; } })();
function fitOpts() {
  if (!opts.firstChild) return;
  const tb = $('tbn').getBoundingClientRect();
  const top0 = WIDE() ? 8 : tb.bottom + 8;
  const vv = window.visualViewport, vh = vv ? vv.height + vv.offsetTop : innerHeight;
  if (optsPos) {
    const w = opts.offsetWidth, h = opts.offsetHeight;
    const x = clamp(optsPos.x, 4, Math.max(4, innerWidth - w - 4)), y = clamp(optsPos.y, 4, Math.max(4, vh - h - 4));
    Object.assign(opts.style, { left: x + 'px', top: y + 'px' });
    opts.classList.toggle('onright', x + w / 2 > innerWidth / 2);
    const row = opts.querySelector('.row'); if (row) row.style.maxHeight = Math.max(110, vh - y - 40) + 'px';
    return;
  }
  Object.assign(opts.style, { left: '8px', top: top0 + 'px' }); opts.classList.remove('onright');
  const row = opts.querySelector('.row');
  if (row) row.style.maxHeight = Math.max(110, vh - top0 - 40) + 'px';
}
window.visualViewport?.addEventListener('resize', fitOpts);
window.addEventListener('resize', fitOpts);
const GRIP = '<button class="grip" title="Kéo để dời bảng màu · chạm đúp để về chỗ cũ" aria-label="Dời bảng màu"><i></i><i></i><i></i></button>';
function renderOpts() {
  setTimeout(() => { try { fitOpts(); } catch { /* */ } }, 0);
  const { o, type } = ctxObj();
  if (!type) { opts.innerHTML = ''; return; }
  if (type === 'img') { opts.innerHTML = `<div class="row">${GRIP}<button class="ic sm del" data-o="delete" title="Xoá ảnh (Delete)">${IC.trash}</button></div>`; return; }
  if (type === 'dim') {                         // dim đã kéo: chỉnh cỡ riêng dim này + xoá
    opts.innerHTML = `<div class="row">${GRIP}<button class="more on" data-o="dimk-" title="Nhỏ hơn">A−</button><button class="more on" data-o="dimk+" title="To hơn">A+</button><button class="ic sm del" data-o="delete" title="Xoá (Delete)">${IC.trash}</button></div>`;
    return;
  }
  // mũi tên / khung / số trên điện thoại: chỉ hiện bảng màu khi chạm chọn một nét đã vẽ
  if (!WIDE() && (type === 'arrow' || type === 'line' || type === 'rect' || type === 'num') && !(o && state.selTap)) { opts.innerHTML = ''; return; }
  let target = state.target;
  if (type === 'rect' && !curVal(o, 'rect', 'filled')) target = 'main';
  const colorKey = type === 'text' ? (target === 'fill' ? 'bg' : 'color') : (target === 'fill' ? 'fill' : 'color');
  const curColor = curVal(o, type, colorKey);
  let r1 = '';
  if (type === 'rect' && curVal(o, 'rect', 'filled')) r1 += seg([['main', 'Viền'], ['fill', 'Nền']], target);
  if (type === 'text') r1 += seg([['main', 'Chữ'], ['fill', 'Nền']], target);
  r1 += COLORS.map((c) => `<button class="sw${c === curColor ? ' on' : ''}" data-color="${c}" style="background:${c}"></button>`).join('');
  if (type === 'text' && target === 'fill') r1 += `<button class="sw none${curColor === 'none' ? ' on' : ''}" data-color="none" title="Không nền"></button>`;
  if (type === 'arrow' || type === 'line' || type === 'rect' || type === 'num' || type === 'pen') {
    const wl = widthLevel(o, type);
    r1 += '<span class="vsep"></span>' + [0, 1, 2].map((i) => `<button class="wbtn${i === wl ? ' on' : ''}" data-wl="${i}"><i style="height:${[2, 4, 7][i]}px"></i></button>`).join('');
  }
  if (type === 'pen' && !o) r1 += `<button class="ic sm${state.eraser ? ' on' : ''}" data-o="eraser" title="Tẩy nét bút">${IC.eraser}</button>`;
  if (type === 'line') { const dsh = curVal(o, 'line', 'dash') !== false;
    r1 += `<button class="dashbtn" data-o="dash" title="${dsh ? 'Đang nét đứt – chạm để đổi sang nét liền' : 'Đang nét liền – chạm để đổi sang nét đứt'}"><svg viewBox="0 0 24 24"><path d="M3 12h18"${dsh ? ' stroke-dasharray="4 3"' : ''}/></svg></button>`; }
  if (type === 'text' || type === 'rect') r1 += `<button class="more${state.more ? ' on' : ''}" data-o="more" title="Tuỳ chỉnh thêm">${state.more ? '▾' : '•••'}</button>`;
  if (o) r1 += `<button class="ic sm del" data-o="delete" title="Xoá (Delete)">${IC.trash}</button>`;
  let r2 = '';
  if (state.more && type === 'rect') {
    const filled = curVal(o, 'rect', 'filled');
    r2 += `<button class="tg${filled ? ' on' : ''}" data-o="filled">Tô nền</button>`;
    r2 += `<button class="tg${curVal(o, 'rect', 'rounded') !== false ? ' on' : ''}" data-o="rounded">Bo góc</button>`;
    if (filled) r2 += slider('fillOpacity', 'Đậm', curVal(o, 'rect', 'fillOpacity'));
  }
  if (state.more && type === 'text') {
    const sizeK = o ? o.size / textPx() : prefs.text.sizeK;
    r2 += slider('sizeK', 'Cỡ', sizeK, 0.4, 3, 0.05, false);
    r2 += `<button class="ic sm" data-o="align" title="Căn lề">${IC.al[curVal(o, 'text', 'align') || 'left']}</button>`;
    r2 += slider('bgOpacity', 'Nền', curVal(o, 'text', 'bgOpacity') ?? 0.8);
    r2 += slider('textOpacity', 'Chữ', curVal(o, 'text', 'textOpacity') ?? 1);
  }
  opts.innerHTML = `<div class="row">${GRIP}${r1}</div>` + (r2 ? `<div class="row r2">${r2}</div>` : '');
}
function seg(items, on) {
  return `<span class="seg">${items.map(([k, l]) => `<button data-target="${k}" class="${k === on ? 'on' : ''}">${l}</button>`).join('')}</span>`;
}
function slider(key, label, v, min = 0, max = 1, step = 0.05, pct = true) {
  return `<label class="sl">${label}<input type="range" data-sl="${key}" min="${min}" max="${max}" step="${step}" value="${v}">
    <output>${pct ? Math.round(v * 100) + '%' : '×' + (+v).toFixed(1)}</output></label>`;
}
// áp một thay đổi lên nét đang chọn + nhớ làm mặc định cho lần sau
function applyProp(fn, opt = {}) {
  const { o, type } = ctxObj(); if (!type || !prefs[type]) return;
  const before = opt.before || snapObjs();
  fn(prefs[type], null); savePrefs();
  if (o) { fn(null, o); if (!opt.noUndo) pushUndo(before); }
  if (!opt.noRender) renderOpts();
  requestDraw(); if (editing) placeTA();
}
opts.addEventListener('pointerdown', (e) => {
  if (e.target.closest('.grip') || e.target === opts || e.target.classList.contains('row')) {
    e.preventDefault(); e.stopPropagation();
    const orr = opts.getBoundingClientRect();
    const d = { id: e.pointerId, px: e.clientX, py: e.clientY, x: orr.left, y: orr.top };
    const mv = (ev) => { if (ev.pointerId !== d.id) return; optsPos = { x: d.x + ev.clientX - d.px, y: d.y + ev.clientY - d.py }; fitOpts(); };
    const end = (ev) => { if (ev.pointerId !== d.id) return; window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', end); window.removeEventListener('pointercancel', end);
      try { LS.setItem('coicad.optsPos', JSON.stringify(optsPos)); } catch { /* */ } };
    window.addEventListener('pointermove', mv); window.addEventListener('pointerup', end); window.addEventListener('pointercancel', end);
    return;
  }
  if (editing && e.target.closest('button')) e.preventDefault();
});
opts.addEventListener('dblclick', (e) => {
  if (!e.target.closest('.grip')) return;
  optsPos = null; try { LS.removeItem('coicad.optsPos'); } catch { /* */ } fitOpts();
});
opts.addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return;
  const { o, type } = ctxObj();
  if (b.dataset.target) { state.target = b.dataset.target; renderOpts(); return; }
  if (b.dataset.color) {
    const c = b.dataset.color;
    let target = state.target; if (type === 'rect' && !curVal(o, 'rect', 'filled')) target = 'main';
    const key = type === 'text' ? (target === 'fill' ? 'bg' : 'color') : (target === 'fill' ? 'fill' : 'color');
    applyProp((p, ob) => { (p || ob)[key] = c; });
    if (type === 'pen') { state.eraser = false; renderOpts(); }
    return;
  }
  if (b.dataset.wl) {
    const i = +b.dataset.wl;
    state.eraser = false;
    applyProp((p, ob) => {
      if (p) { p.wl = i; return; }
      const old = widthLevel(ob, ob.t);                      // đổi độ dày theo tỉ lệ, giữ cỡ đang thấy
      if (ob.t === 'num') ob.r = ob.r * NUM_K[i] / NUM_K[old];
      else { ob.lw = ob.lw * LW_PX[i] / LW_PX[old]; if (ob.hd) ob.hd = ob.hd * (10 + LW_PX[i] * 2.6) / (10 + LW_PX[old] * 2.6); }
      ob.wl = i;
    });
    return;
  }
  switch (b.dataset.o) {
    case 'delete': deleteSel(); break;
    case 'dimk-': case 'dimk+': {
      const before = snapObjs(); o.k = clamp((o.k || 1) * (b.dataset.o === 'dimk+' ? 1.25 : 0.8), 0.1, 10);
      pushUndo(before); requestDraw(); break;
    }
    case 'eraser': state.eraser = !state.eraser; renderOpts(); break;
    case 'more': state.more = !state.more; renderOpts(); break;
    case 'filled': applyProp((p, ob) => { const t = p || ob; t.filled = !t.filled; }); if (!curVal(getObj(state.nsel), 'rect', 'filled')) state.target = 'main'; renderOpts(); break;
    case 'dash': applyProp((p, ob) => { const t = p || ob; t.dash = t.dash === false; }); break;
    case 'rounded': applyProp((p, ob) => { const t = p || ob; t.rounded = t.rounded === false; }); break;
    case 'align': {
      const order = ['left', 'center', 'right'];
      const cur = curVal(o, 'text', 'align') || 'left', nx = order[(order.indexOf(cur) + 1) % 3];
      applyProp((p, ob) => { (p || ob).align = nx; }); break;
    }
  }
});
let slBefore = null;
opts.addEventListener('input', (e) => {
  const el = e.target; if (!el.dataset.sl) return;
  const key = el.dataset.sl, v = +el.value;
  if (!slBefore) slBefore = snapObjs();
  el.nextElementSibling.textContent = key === 'sizeK' ? '×' + v.toFixed(1) : Math.round(v * 100) + '%';
  applyProp((p, ob) => {
    if (key === 'sizeK') { if (p) p.sizeK = v; else { const ns = textPx() * v; ob.w = ob.w * ns / ob.size; ob.size = ns; } }
    else (p || ob)[key] = v;
  }, { noUndo: true, noRender: true });
});
opts.addEventListener('change', (e) => {
  if (!e.target.dataset.sl) return;
  if (slBefore) { pushUndo(slBefore); slBefore = null; }
});
function deleteSel() {
  const o = getObj(state.nsel); if (!o) return;
  if (editing) { editing = null; ta.hidden = true; }
  const before = snapObjs();
  for (const x of state.objs) if (x.att === o.id) delete x.att;   // xoá số / mũi tên: chữ ở lại
  state.objs.splice(state.objs.indexOf(o), 1); state.nsel = null; pushUndo(before); refresh();
}

// ---------------- Xuất ảnh theo vùng chọn ----------------
function startExport(act) {
  if (needFile()) return;
  state.exportAct = act;
  setTool(null);
  setTool('export');
}
async function doExport(r) {
  const act = state.exportAct;
  setTool(null);
  const K = clamp(Math.min(3, 4096 / Math.max(r.w, r.h)), 1, 3);
  const c = document.createElement('canvas');
  c.width = Math.round(r.w * K); c.height = Math.round(r.h * K);
  const g = c.getContext('2d');
  const view = { s: state.view.s, tx: state.view.tx - r.x, ty: state.view.ty - r.y };
  drawScene(g, view, r.w, r.h, K);
  drawObjs(g, view, K);
  const blob = await new Promise((res) => c.toBlob(res, 'image/png'));
  if (!blob) { toast('Không tạo được ảnh'); return; }
  const name = (state.lastName || 'ban-ve').replace(/\.(dwg|dxf)$/i, '') + '-ghi-chu.png';
  const file = new File([blob], name, { type: 'image/png' });
  if (act === 'copy' && navigator.clipboard && window.ClipboardItem) {
    try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]); toast('Đã chép ảnh, dán sang Zalo / Claude được luôn'); return; }
    catch (e) { /* không chép được thì chuyển sang lưu */ }
  }
  if (IS_TOUCH && navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file], title: name }); return; }
    catch (e) { if (e.name === 'AbortError') return; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  toast('Đã lưu ảnh ' + name);
}

// ---------------- Cử chỉ ghi chú (beginGesture / moveGesture / endGesture như Quicknote) ----------------
let G = null;        // cử chỉ 1 ngón đang diễn ra trên ghi chú
const TAP = 8;
const noteMode = () => state.notes && state.scene && state.tool !== 'export';
const SNAP_TOOLS = new Set(['line', 'arrow', 'arrowtext']);   // nét đứt, mũi tên: bắt điểm như CAD
// Điểm đang kéo của nét / mũi tên: hút vào đầu mút, trung điểm, tâm gần nhất
function snapQ(q, e) {
  if (e && (e.altKey)) { state.snapMark = null; return toPage(q.x, q.y); }
  const sp = snapPage(q.x, q.y);
  state.snapMark = sp.snap ? sp : null;
  return { x: sp.x, y: sp.y };
}
function beginGesture(q, e) {
  const p = toPage(q.x, q.y);
  const g = { s0: q, p0: p, last: q, moved: false, before: snapObjs() };
  if (e.button === 1 || e.button === 2 || spaceDown) return { ...g, kind: 'pan', v0: { ...state.view } };
  const sel = getObj(state.nsel);
  if (sel) { const k = hitHandle(sel, q.x, q.y); if (k) return { ...g, kind: 'handle', k, orig: structuredClone(sel) }; }
  const T = state.tool;
  if (T === 'pen' && state.eraser) return { ...g, kind: 'erase' };
  const h = topHit(p);
  if (T === 'num') {
    if (h) return { ...g, kind: 'move', obj: h, orig: structuredClone(h), wasSel: state.nsel === h.id };
    return { ...g, kind: 'num' };
  }
  if (T === 'arrowtext' || T === 'line' || T === 'rect' || T === 'pen') {
    // chạm vào hình VỪA VẼ hoặc vào nét của hình khác → chọn & kéo di chuyển, không vẽ hình mới
    if (sel && T !== 'pen') {
      const bb = bbox(sel), t = (IS_TOUCH ? 14 : 7) / state.view.s;
      const onIt = (sel.t === 'arrow' || sel.t === 'line') ? hit(sel, p, (IS_TOUCH ? 26 : 14) / state.view.s)
        : (p.x >= bb.x - t && p.x <= bb.x + bb.w + t && p.y >= bb.y - t && p.y <= bb.y + bb.h + t);
      if (onIt) return { ...g, kind: 'move', obj: sel, orig: structuredClone(sel), wasSel: true };
    }
    if (h && T !== 'pen') return { ...g, kind: 'move', obj: h, orig: structuredClone(h), wasSel: state.nsel === h.id };
    if (SNAP_TOOLS.has(T)) { const sp = snapPage(q.x, q.y); if (sp.snap) { g.p0 = { x: sp.x, y: sp.y }; state.snapMark = sp; } }
    return { ...g, kind: 'draw', hitObj: h };
  }
  if (h) return { ...g, kind: 'move', obj: h, orig: structuredClone(h), wasSel: state.nsel === h.id };
  return { ...g, kind: 'pan', v0: { ...state.view } };
}
function moveGesture(g, q, e) {
  const p = toPage(q.x, q.y);
  if (!g.moved && Math.hypot(q.x - g.s0.x, q.y - g.s0.y) < TAP) return;
  const first = !g.moved; g.moved = true;
  const dx = p.x - g.p0.x, dy = p.y - g.p0.y;
  switch (g.kind) {
    case 'pan':
      state.view.tx = g.v0.tx + (q.x - g.s0.x); state.view.ty = g.v0.ty + (q.y - g.s0.y); break;
    case 'move': {
      if (first) {
        state.nsel = g.obj.id; renderOpts();
        const n = g.obj.t === 'text' && g.obj.att && getObj(g.obj.att);   // kéo chữ gắn số = kéo cả số
        if (n && n.t === 'arrow') g.obj.free = true;                        // chữ gắn mũi tên: chỉ dời chữ, đầu mũi tên đứng yên
        else if (n) { g.obj = n; g.orig = structuredClone(n); }
        if (g.obj.t === 'arrow') {                                           // kéo thân mũi tên: chữ đi cùng
          const tx = state.objs.find((x) => x.t === 'text' && x.att === g.obj.id);
          if (tx) g.txo = { o: tx, x: tx.x, y: tx.y };
        }
      }
      const o = g.obj, a = g.orig;
      if (o.t === 'dim') {                                                   // kéo dim: dời đường dim ra / vào
        const L = Math.hypot(a.b.x - a.a.x, a.b.y - a.a.y) || 1;
        o.o = a.o + (dx * -(a.b.y - a.a.y) + -dy * (a.b.x - a.a.x)) / L;
      } else if (o.t === 'arrow' || o.t === 'line') { o.x1 = a.x1 + dx; o.y1 = a.y1 + dy; o.x2 = a.x2 + dx; o.y2 = a.y2 + dy; if (g.txo) { g.txo.o.x = g.txo.x + dx; g.txo.o.y = g.txo.y + dy; } }
      else if (o.t === 'pen') o.p = a.p.map((v, i) => (i % 2 ? v + dy : v + dx));
      else { o.x = a.x + dx; o.y = a.y + dy; }
      syncAtt();
      break;
    }
    case 'handle': { const ho = getObj(state.nsel); dragHandle(ho, g.k, g.orig, ho && (ho.t === 'arrow' || ho.t === 'line') && !e.shiftKey ? snapQ(q, e) : p, g); break; }
    case 'erase': erase(p); break;
    case 'num': {
      if (first) { g.obj = newObj('num', p); state.objs.push(g.obj); state.nsel = null; }
      g.obj.x = p.x; g.obj.y = p.y; break;
    }
    case 'draw': {
      if (first) {
        const o = newObj(state.tool === 'arrowtext' ? 'arrow' : state.tool, g.p0);
        state.objs.push(o); g.obj = o;
        state.nsel = state.tool !== 'pen' ? o.id : null;
        state.selTap = false;
      }
      const o = g.obj;
      const sp = (o.t === 'arrow' || o.t === 'line') && !e.shiftKey ? snapQ(q, e) : p;
      if (o.t === 'arrow') { o.x2 = sp.x; o.y2 = sp.y; }
      else if (o.t === 'line') {
        let x = sp.x, y = sp.y;
        if (e.shiftKey) { const an = Math.round(Math.atan2(y - o.y1, x - o.x1) / (Math.PI / 4)) * (Math.PI / 4), l = Math.hypot(x - o.x1, y - o.y1); x = o.x1 + l * Math.cos(an); y = o.y1 + l * Math.sin(an); }
        o.x2 = x; o.y2 = y;
      } else if (o.t === 'rect') { o.w = p.x - o.x; o.h = p.y - o.y; }
      else if (o.t === 'pen') { const n = o.p.length; if (Math.hypot(p.x - o.p[n - 2], p.y - o.p[n - 1]) * state.view.s >= 1.5) o.p.push(p.x, p.y); }
      break;
    }
  }
  g.last = q; requestDraw();
}
function endGesture(g, cancelled) {
  state.snapMark = null;
  if (cancelled) { abortGesture(g); return; }
  if (!g.moved) {
    if (g.kind === 'draw' || g.kind === 'erase') {
      if (g.kind === 'draw' && state.tool === 'pen') { state.objs.push(newObj('pen', g.p0)); pushUndo(g.before); requestDraw(); return; }
      if (g.hitObj) { state.nsel = g.hitObj.id; state.selTap = true; refresh(); return; }
      if (g.kind === 'erase') { erase(g.p0); pushUndo(g.before); requestDraw(); return; }
      state.nsel = null; refresh(); return;
    }
    if (g.kind === 'num') { state.objs.push(newObj('num', g.p0)); state.nsel = null; pushUndo(g.before); refresh(); return; }
    if (g.afterEdit) return;                       // chạm ra ngoài để kết thúc gõ chữ
    const dbl = isDoubleTap(g.s0);
    if (g.kind === 'move') {
      if (g.obj.t === 'text' && (dbl || state.tool === 'text')) { state.nsel = g.obj.id; startEdit(g.obj, g.before); return; }
      if (g.obj.t === 'num' && state.tool === 'text') {
        let t = attOf(g.obj);
        if (!t) { t = newObj('text', { x: g.obj.x, y: g.obj.y }); t.att = g.obj.id; state.objs.push(t); syncAtt(); }
        state.nsel = t.id; startEdit(t, g.before); return;
      }
      state.nsel = g.obj.id; state.selTap = true; refresh(); return;
    }
    if (g.kind === 'pan') {
      if (state.tool === 'text') { const o = newObj('text', g.p0); state.objs.push(o); state.nsel = o.id; startEdit(o, g.before); return; }
      if (state.nsel) { state.nsel = null; refresh(); return; }
      if (dbl && !state.tool) animateZoom(g.s0.x, g.s0.y, 2);
      return;
    }
    return;
  }
  if (g.kind === 'draw') {
    const o = g.obj;
    const tiny = ((o.t === 'arrow' || o.t === 'line') && Math.hypot(o.x2 - o.x1, o.y2 - o.y1) < 6 / state.view.s) ||
                 (o.t === 'rect' && (Math.abs(o.w) < 4 / state.view.s || Math.abs(o.h) < 4 / state.view.s));
    if (tiny) { state.objs.splice(state.objs.indexOf(o), 1); state.nsel = null; refresh(); return; }
    if (o.t === 'rect') normRectSk(o);
    if (o.t === 'arrow' && state.tool === 'arrowtext') {     // mũi tên kèm chữ: kéo xong là gõ chữ ngay ở đuôi
      const t = newObj('text', { x: o.x1, y: o.y1 }); t.att = o.id; state.objs.push(t); syncAtt(); t.free = true;
      state.nsel = t.id; startEdit(t, g.before); return;
    }
  }
  if (g.kind === 'handle') {
    const o = getObj(state.nsel); if (o?.t === 'rect') normRectSk(o);
    if (o?.t === 'arrow') { syncAtt(); for (const x of state.objs) if (x.t === 'text' && x.att === o.id) x.free = true; }
  }
  if (g.kind === 'pan') return;
  pushUndo(g.before); refresh();
}
let lastTap = null;
function isDoubleTap(q) {
  const now = Date.now(), t = lastTap;
  const dbl = !!t && now - t.time < 380 && Math.hypot(q.x - t.x, q.y - t.y) < 32;
  lastTap = dbl ? null : { time: now, x: q.x, y: q.y };
  return dbl;
}
function abortGesture(g = G) {
  if (!g) return;
  if (g.moved && g.kind !== 'pan') { state.objs = JSON.parse(g.before); if (!getObj(state.nsel)) state.nsel = null; }
  G = null; requestDraw();
}

// ---------------- Cử chỉ ----------------
const gesture = { active: false, pointers: new Map(), start: null, moved: false, lastTap: 0, pinch: null, drawing: false, pan: false };
let spaceDown = false;
cv.addEventListener('mousedown', (e) => e.preventDefault()); // chạm xong máy còn gửi mousedown giả → ô chữ mất con trỏ
cv.addEventListener('pointerdown', (e) => {
  const wasEditing = !!editing;
  if (editing) finishEdit();
  if (!gesture.pointers.size && e.button === 0) {
    const k = hitDel(e.clientX, e.clientY);
    if (k >= 0) { e.preventDefault(); const before = snapObjs(); state.objs.splice(k, 1); pushUndo(before); updateChip(); requestDraw(); return; }
  }
  try { cv.setPointerCapture(e.pointerId); } catch { /* */ }
  gesture.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  gesture.active = true;
  if (gesture.pointers.size === 1) {
    gesture.start = { x: e.clientX, y: e.clientY, t: performance.now() };
    gesture.moved = false;
    gesture.pan = e.button === 1 || e.button === 2 || spaceDown;
    gesture.drawing = false;
    if (noteMode() || dimPick(e)) {
      G = beginGesture({ x: e.clientX, y: e.clientY }, e);
      if (wasEditing) G.afterEdit = true;
      return;
    }
    if (!gesture.pan && state.scene && state.tool === 'export') { state.exportRect = { x: e.clientX, y: e.clientY, w: 0, h: 0 }; gesture.drawing = true; }
  } else if (gesture.pointers.size === 2) {
    if (G) abortGesture();
    if (gesture.drawing) { state.exportRect = null; gesture.drawing = false; }
    const [a, b] = [...gesture.pointers.values()];
    gesture.pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2 };
    gesture.moved = true;
  }
});
cv.addEventListener('contextmenu', (e) => e.preventDefault());
// Ngoài chế độ ghi chú: chạm vào nét dim đã kéo → chọn để kéo dời, đổi cỡ, xoá
function dimPick(e) {
  if (!state.scene || state.notes || e.button !== 0 || spaceDown) return false;
  if (state.tool && state.tool !== 'dim') return false;
  if (state.tool === 'dim' && state.dimStep && state.dimStep.a) return false;
  const sel = getObj(state.nsel);
  if (sel && sel.t === 'dim' && hitHandle(sel, e.clientX, e.clientY)) return true;
  const h = topHit(toPage(e.clientX, e.clientY));
  if (h && h.t === 'dim') return true;
  if (state.nsel) { state.nsel = null; refresh(); }
  return false;
}
cv.addEventListener('pointermove', (e) => {
  if (!gesture.pointers.has(e.pointerId)) { if (e.pointerType === 'mouse') onHover(e.clientX, e.clientY); return; }
  const prev = gesture.pointers.get(e.pointerId);
  gesture.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (gesture.pointers.size === 1) {
    if (G) { moveGesture(G, { x: e.clientX, y: e.clientY }, e); return; }
    const st = gesture.start;
    if (!gesture.moved && Math.hypot(e.clientX - st.x, e.clientY - st.y) < 6) return;
    gesture.moved = true;
    if (gesture.drawing) { state.exportRect.w = e.clientX - state.exportRect.x; state.exportRect.h = e.clientY - state.exportRect.y; requestDraw(); return; }
    state.view.tx += e.clientX - prev.x;
    state.view.ty += e.clientY - prev.y;
    requestDraw();
  } else if (gesture.pointers.size === 2 && gesture.pinch) {
    const [a, b] = [...gesture.pointers.values()];
    const d = Math.hypot(a.x - b.x, a.y - b.y), cx = (a.x + b.x) / 2, cy = (a.y + b.y) / 2;
    const P = gesture.pinch;
    state.view.tx += cx - P.cx; state.view.ty += cy - P.cy;
    if (P.d > 0) zoomAt(cx, cy, d / P.d);
    gesture.pinch = { d, cx, cy };
    requestDraw();
  }
  if (e.pointerType === 'mouse') onHover(e.clientX, e.clientY);
});
function endPointer(e) {
  if (!gesture.pointers.has(e.pointerId)) return;
  gesture.pointers.delete(e.pointerId);
  if (gesture.pointers.size === 1) {
    const [p] = [...gesture.pointers.values()];
    gesture.start = { x: p.x, y: p.y, t: 0 };
    gesture.pinch = null;
  }
  if (gesture.pointers.size === 0) {
    gesture.active = false; gesture.pinch = null;
    if (G) { const g = G; G = null; endGesture(g, e.type === 'pointercancel'); requestDraw(true); return; }
    const st = gesture.start;
    const isTap = !gesture.moved && st && st.t && performance.now() - st.t < 450 && e.type === 'pointerup';
    const wasDrawing = gesture.drawing;
    gesture.drawing = false;
    if (wasDrawing && !isTap) {
      const r = normRect(state.exportRect);
      state.exportRect = null;
      if (r.w > 12 && r.h > 12) doExport(r); else requestDraw();
    } else {
      if (wasDrawing) state.exportRect = null;
      if (isTap) onTap(e.clientX, e.clientY);
    }
    requestDraw(true);
  }
}
cv.addEventListener('pointerup', endPointer);
cv.addEventListener('pointercancel', endPointer);
cv.addEventListener('pointerleave', () => { if (state.hover) { state.hover = null; requestDraw(); } $('coord').textContent = ''; });
function onTap(X, Y) {
  if (!state.scene) return;
  const now = performance.now();
  if (state.tool === 'dim') { dimTap(X, Y); gesture.lastTap = 0; return; }
  if (state.tool) return;
  if (now - gesture.lastTap < 320) { gesture.lastTap = 0; animateZoom(X, Y, 2); return; }
  gesture.lastTap = now;
  selectAt(X, Y);
}

// ---------------- Chạm vào nét để biết layer, ẩn / chỉ hiện layer đó ----------------
function segDist2(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy;
  let t = L ? ((px - ax) * dx + (py - ay) * dy) / L : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const x = ax + t * dx - px, y = ay + t * dy - py;
  return x * x + y * y;
}
function hitLayer(X, Y) {
  const w = toWorld(X, Y), tol = (IS_TOUCH ? 14 : 8) / state.view.s;
  let best = -1, bd = tol * tol;
  for (const st of state.strokes) {
    if (!state.layerOn[st.l]) continue;
    const bb = st.bb;
    if (w.x < bb[0] - tol || w.x > bb[2] + tol || w.y < bb[1] - tol || w.y > bb[3] + tol) continue;
    const d = st.data; let i = 0;
    while (i < d.length) {
      const n = d[i++];
      for (let k = 0; k < n - 1; k++) {
        const j = i + 2 * k;
        const dd = segDist2(w.x, w.y, d[j], d[j + 1], d[j + 2], d[j + 3]);
        if (dd < bd) { bd = dd; best = st.l; }
      }
      i += 2 * n;
    }
  }
  if (best < 0) {
    for (const t of state.scene.texts) {
      if (!state.layerOn[t.l]) continue;
      const r = Math.max(t.h * 1.5, tol);
      if (Math.abs(w.x - t.x) < (t._rad || r) && Math.abs(w.y - t.y) < r) { best = t.l; break; }
    }
  }
  return best;
}
function selectAt(X, Y) {
  const l = hitLayer(X, Y);
  if (l < 0) { if (state.sel != null) clearSel(); return; }
  state.sel = l;
  syncSel();
  requestDraw();
}
function syncSel() {
  const l = state.sel, sc = state.scene;
  $('selChip').hidden = l == null;
  if (l == null) return;
  $('selSw').style.background = css(sc.layers[l].rgb);
  $('selTxt').textContent = sc.layers[l].name;
  const anyOff = state.layerOn.some((v, i) => !v && sc.layers[i].count);
  $('selAll').hidden = !anyOff;
  $('selOnly').hidden = state.layerOn.every((v, i) => (i === l) === v || !sc.layers[i].count);
}
function clearSel() { state.sel = null; $('selChip').hidden = true; requestDraw(); }
function applyLayers() {
  for (const row of $('layerList').children) syncLayerRow(row, +row.dataset.i);
  state.baseDirty = true; requestDraw(true);
}
$('selHide').onclick = () => { const l = state.sel; state.layerOn[l] = false; toast('Đã ẩn layer ' + state.scene.layers[l].name); state.sel = null; $('selChip').hidden = true; applyLayers(); };
$('selOnly').onclick = () => { const l = state.sel; state.layerOn = state.layerOn.map((_, i) => i === l); applyLayers(); syncSel(); };
$('selAll').onclick = () => { state.layerOn = state.layerOn.map(() => true); applyLayers(); syncSel(); };
$('selX').onclick = clearSel;
function animateZoom(X, Y, f) {
  const steps = 8; let i = 0;
  const per = Math.pow(f, 1 / steps);
  gesture.active = true;
  const tick = () => { zoomAt(X, Y, per); if (++i < steps) requestAnimationFrame(tick); else { gesture.active = false; requestDraw(true); } };
  tick();
}
let hoverRaf = 0, hoverPos = null;
function onHover(X, Y) {
  hoverPos = [X, Y];
  if (hoverRaf) return;
  hoverRaf = requestAnimationFrame(() => {
    hoverRaf = 0;
    if (!state.scene) return;
    const [hx, hy] = hoverPos;
    const w = toWorld(hx, hy), o = state.scene.origin;
    $('coord').textContent = 'X ' + nf(w.x + o.x, 2) + '   Y ' + nf(w.y + o.y, 2);
    if (noteMode() && SNAP_TOOLS.has(state.tool) && !G) {
      const sp = snapPage(hx, hy), prev = state.snapMark;
      state.snapMark = sp.snap ? sp : null;
      if (prev !== state.snapMark) requestDraw();
    }
    if (state.tool === 'dim') {
      const D = state.dimStep || {};
      state.hover = D.b ? toWorld(hx, hy) : snap(hx, hy);
      updateChip();
      requestDraw();
    }
  });
}
let wheelEnd = 0;
cv.addEventListener('wheel', (e) => {
  e.preventDefault();
  if (!state.scene) return;
  let dy = e.deltaY;
  if (e.deltaMode === 1) dy *= 32; else if (e.deltaMode === 2) dy *= 400;
  gesture.active = true;
  zoomAt(e.clientX, e.clientY, Math.exp(-dy * (e.ctrlKey ? 0.01 : 0.0018)));
  clearTimeout(wheelEnd);
  wheelEnd = setTimeout(() => { gesture.active = false; requestDraw(true); }, 140);
}, { passive: false });
cv.addEventListener('dblclick', (e) => { if (e.button === 1) fit(); });

// ---------------- Layer ----------------
function buildLayerList() {
  const sc = state.scene;
  const list = $('layerList');
  list.innerHTML = '';
  const order = sc.layers.map((l, i) => i).filter((i) => sc.layers[i].count > 0 || sc.layers[i].name === '0');
  order.sort((a, b) => sc.layers[a].name.localeCompare(sc.layers[b].name, 'vi', { numeric: true }));
  $('layerCount').textContent = order.length;
  for (const i of order) {
    const L = sc.layers[i];
    const row = document.createElement('button');
    row.type = 'button';
    row.className = 'lrow';
    row.dataset.i = i;
    row.dataset.name = L.name.toLowerCase();
    row.innerHTML = '<span class="sw"></span><span class="ln"></span><span class="lc"></span><span class="eye" aria-hidden="true"></span>';
    row.querySelector('.sw').style.background = css(L.rgb);
    row.querySelector('.ln').textContent = L.name;
    row.querySelector('.lc').textContent = L.count ? L.count.toLocaleString('vi-VN') : '';
    syncLayerRow(row, i);
    row.onclick = () => { state.layerOn[i] = !state.layerOn[i]; syncLayerRow(row, i); state.baseDirty = true; requestDraw(true); };
    list.appendChild(row);
  }
  filterLayers();
}
function syncLayerRow(row, i) { row.classList.toggle('off', !state.layerOn[i]); row.setAttribute('aria-pressed', state.layerOn[i]); }
function filterLayers() {
  const q = $('layerSearch').value.trim().toLowerCase();
  for (const row of $('layerList').children) row.hidden = q && !row.dataset.name.includes(q);
}
function setAllLayers(v) {
  for (const row of $('layerList').children) {
    if (row.hidden) continue;
    const i = +row.dataset.i;
    state.layerOn[i] = v === 'toggle' ? !state.layerOn[i] : v;
    syncLayerRow(row, i);
  }
  state.baseDirty = true;
  requestDraw(true);
}
$('layerSearch').addEventListener('input', filterLayers);
$('lAll').onclick = () => setAllLayers(true);
$('lNone').onclick = () => setAllLayers(false);
$('lInv').onclick = () => setAllLayers('toggle');

// ---------------- Cài đặt + thông tin file ----------------
const VER = { AC1009: 'R11/R12', AC1012: 'R13', AC1014: 'R14', AC1015: 'AutoCAD 2000', AC1018: 'AutoCAD 2004', AC1021: 'AutoCAD 2007', AC1024: 'AutoCAD 2010', AC1027: 'AutoCAD 2013', AC1032: 'AutoCAD 2018+' };
function buildInfo() {
  const sc = state.scene, inf = sc.info;
  const rows = [
    ['Tên file', inf.name],
    ['Định dạng', inf.format + (VER[inf.version] ? ' · ' + VER[inf.version] : '')],
    ['Đơn vị', inf.units || 'không ghi'],
    ['Số đối tượng', inf.entityCount.toLocaleString('vi-VN')],
    ['Số layer', sc.layers.filter((l) => l.count).length],
  ];
  const tb = $('infoTable');
  tb.innerHTML = '';
  for (const [k, v] of rows) {
    const tr = document.createElement('div');
    tr.className = 'irow';
    tr.innerHTML = '<span></span><b></b>';
    tr.children[0].textContent = k; tr.children[1].textContent = v;
    tb.appendChild(tr);
  }
  const un = Object.entries(inf.unsupported || {});
  const NAMES = { '3DSOLID': 'Khối 3D (3DSOLID)', REGION: 'Miền (REGION)', BODY: 'Thân 3D (BODY)', TOLERANCE: 'Dung sai hình học', ACAD_TABLE: 'Bảng (TABLE)', 'Khối thiếu': 'Block bị thiếu định nghĩa', 'Lỗi đối tượng': 'Đối tượng lỗi' };
  const box = $('infoUnsup');
  if (un.length) {
    box.hidden = false;
    box.innerHTML = '<p>Chưa hiện được:</p>';
    const ul = document.createElement('ul');
    for (const [k, v] of un) { const li = document.createElement('li'); li.textContent = (NAMES[k] || k) + ': ' + v; ul.appendChild(li); }
    box.appendChild(ul);
  } else box.hidden = true;
}
const SLIDERS = [['sFileText', 'fileText'], ['sDimText', 'dimText'], ['sDimArrow', 'dimArrow'], ['sDimGap', 'dimGap']];
const dashTxt = () => '×' + (+set.dash.toFixed(2)).toString().replace('.', ',');
function syncSettingsUi() {
  for (const [id, key] of SLIDERS) { $(id).value = Math.round(set[key] * 100); $(id + 'V').textContent = Math.round(set[key] * 100) + '%'; }
  $('sDash').value = Math.round(Math.log2(set.dash) * 4); $('sDashV').textContent = dashTxt();
  $('encSel').value = set.enc;
  for (const b of document.querySelectorAll('[data-theme-btn]')) b.classList.toggle('on', b.dataset.themeBtn === set.theme);
}
for (const [id, key] of SLIDERS) {
  $(id).addEventListener('input', (e) => { set[key] = e.target.value / 100; $(id + 'V').textContent = e.target.value + '%'; saveSet();
    if (key === 'fileText') { state.baseDirty = true; requestDraw(true); } else { rebuildSoon(); requestDraw(); } });
}
$('sDash').addEventListener('input', (e) => {
  set.dash = Math.pow(2, e.target.value / 4);
  $('sDashV').textContent = dashTxt();
  saveSet(); state.baseDirty = true; requestDraw(true);
});
$('setReset').onclick = () => { Object.assign(set, { fileText: 1, dimText: 1, dimArrow: 1, dimGap: 1, dash: 1 }); saveSet(); syncSettingsUi(); rebuildSoon(); state.baseDirty = true; requestDraw(true); };
$('setMine').onclick = () => { Object.assign(set, { dimText: DEF_SET.dimText, dimArrow: DEF_SET.dimArrow, dimGap: DEF_SET.dimGap }); saveSet(); syncSettingsUi(); rebuildSoon(); };
$('encSel').addEventListener('change', (e) => { set.enc = e.target.value; saveSet(); rebuildSoon(); });
for (const b of document.querySelectorAll('[data-theme-btn]')) b.onclick = () => setTheme(b.dataset.themeBtn);
// Ngôn ngữ: Tiếng Việt / English (đổi xong tải lại trang)
for (const b of document.querySelectorAll('[data-lang-btn]')) { b.classList.toggle('on', b.dataset.langBtn === LANG); b.onclick = () => { if (b.dataset.langBtn !== LANG) setLang(b.dataset.langBtn); }; }
$('langPill').textContent = LANG === 'en' ? 'VI' : 'EN';
$('langPill').onclick = () => setLang(LANG === 'en' ? 'vi' : 'en');
function setTheme(t) {
  set.theme = BG[t] ? t : 'black';
  saveSet();
  document.documentElement.dataset.theme = set.theme;
  document.querySelector('meta[name=theme-color]').content = BG[set.theme];
  if (state.scene) for (const row of $('layerList').children) row.querySelector('.sw').style.background = css(state.scene.layers[+row.dataset.i].rgb);
  for (const b of document.querySelectorAll('[data-theme-btn]')) b.classList.toggle('on', b.dataset.themeBtn === set.theme);
  state.baseDirty = true;
  requestDraw(true);
}

// ---------------- Giới thiệu + hướng dẫn ----------------
function openAbout(tab) {
  $('about').hidden = false;
  showTab(tab || 'about');
}
function showTab(tab) {
  for (const b of document.querySelectorAll('.atab')) b.classList.toggle('on', b.dataset.tab === tab);
  for (const p of document.querySelectorAll('[data-pane]')) p.hidden = p.dataset.pane !== tab;
  $('aboutBody').scrollTop = 0;
}
for (const b of document.querySelectorAll('.atab')) b.onclick = () => showTab(b.dataset.tab);
for (const b of document.querySelectorAll('[data-open-about]')) b.onclick = () => openAbout(b.dataset.openAbout);
$('aboutX').onclick = () => { $('about').hidden = true; };
// ---- Donate: mã VietQR (MB Bank) điền sẵn số tiền + lời nhắn, tự tạo ngay trên máy
const DN = { bin: '970422', acc: '10988504858', msg: 'Goodjob man' };
function crc16(str) {
  let c = 0xFFFF;
  for (const ch of new TextEncoder().encode(str)) { c ^= ch << 8; for (let i = 0; i < 8; i++) c = c & 0x8000 ? ((c << 1) ^ 0x1021) & 0xFFFF : (c << 1) & 0xFFFF; }
  return c.toString(16).toUpperCase().padStart(4, '0');
}
const tlv = (id, v) => id + String(v.length).padStart(2, '0') + v;
function vietQr(amount) {
  const acct = tlv('00', 'A000000727') + tlv('01', tlv('00', DN.bin) + tlv('01', DN.acc)) + tlv('02', 'QRIBFTTA');
  const body = tlv('00', '01') + tlv('01', '12') + tlv('38', acct) + tlv('53', '704') + tlv('54', String(amount)) + tlv('58', 'VN') + tlv('62', tlv('08', DN.msg)) + '6304';
  return body + crc16(body);
}
async function drawDonateQr(amount) {
  const { default: qrcode } = await import('../lib/qrcode.mjs');
  const q = qrcode(0, 'M'); q.addData(vietQr(amount)); q.make();
  const cvq = $('dnQr'), n = q.getModuleCount(), px = Math.floor(232 * 2 / n), size = px * n;
  cvq.width = cvq.height = size;
  const g = cvq.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, size, size); g.fillStyle = '#16202c';
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) g.fillRect(c * px, r * px, px, px);
  $('dnAmt').textContent = amount.toLocaleString('vi-VN') + ' đ';
}
$('donateBtn').onclick = () => { $('donate').hidden = false; drawDonateQr(+document.querySelector('#dnAmts .on').dataset.amt); };
$('dnX').onclick = () => { $('donate').hidden = true; };
$('donate').addEventListener('click', (e) => { if (e.target.id === 'donate') $('donate').hidden = true; });
$('dnAmts').addEventListener('click', (e) => {
  const b = e.target.closest('[data-amt]'); if (!b) return;
  for (const x of $('dnAmts').children) x.classList.toggle('on', x === b);
  drawDonateQr(+b.dataset.amt);
});
$('dnCopy').onclick = () => { navigator.clipboard?.writeText(DN.acc); toast('Đã chép số tài khoản ' + DN.acc + ' (MB Bank)'); };
$('coffeeBtn').onclick = () => { const c = $('coffee'); c.hidden = !c.hidden; $('coffeeArr').textContent = c.hidden ? '▾' : '▴'; };
$('copyAcc').onclick = () => { navigator.clipboard?.writeText('10988504858'); toast('Đã chép số tài khoản'); };

// ---------------- Bảng nổi kéo dời được ----------------
function openPanel(id, on) {
  const p = $(id);
  const btn = document.querySelector('[data-panel="' + id + '"]');
  const show = on ?? p.hidden;
  if (show) for (const other of document.querySelectorAll('.panel')) {
    if (other !== p && !other.hidden) { other.hidden = true; document.querySelector('[data-panel="' + other.id + '"]')?.classList.remove('on'); }
  }
  p.hidden = !show;
  btn?.classList.toggle('on', show);
  if (show) placePanel(p);
}
function placePanel(p) {
  // Hai bảng Layer và Cài đặt dùng chung một vị trí, mở bảng này thì bảng kia tắt
  const saved = JSON.parse(LS.getItem('xemcad.pos.panels') || 'null');
  const desk = WIDE();
  const tb = $('tb').getBoundingClientRect();
  const pw = p.offsetWidth, ph = p.offsetHeight;
  let x, y;
  if (saved && saved.desk === desk) { x = saved.x; y = saved.y; }
  else if (desk) { x = tb.left - pw - 12; y = Math.max(12, (state.H - Math.min(720, state.H - 24)) / 2); }
  else { x = 10; y = tb.bottom + 10; }
  p.style.left = clamp(x, 6, state.W - pw - 6) + 'px';
  p.style.top = clamp(y, 6, Math.max(6, state.H - ph - 6)) + 'px';
}
for (const h of document.querySelectorAll('.panel .grip')) {
  const p = h.closest('.panel');
  h.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    h.setPointerCapture(e.pointerId);
    const r = p.getBoundingClientRect();
    const dx = e.clientX - r.left, dy = e.clientY - r.top;
    const move = (ev) => {
      p.style.left = clamp(ev.clientX - dx, 6, state.W - r.width - 6) + 'px';
      p.style.top = clamp(ev.clientY - dy, 6, state.H - 60) + 'px';
    };
    const up = () => {
      h.removeEventListener('pointermove', move); h.removeEventListener('pointerup', up);
      LS.setItem('xemcad.pos.panels', JSON.stringify({ x: parseFloat(p.style.left), y: parseFloat(p.style.top), desk: WIDE() }));
    };
    h.addEventListener('pointermove', move); h.addEventListener('pointerup', up);
  });
}
for (const b of document.querySelectorAll('.panel .x')) b.onclick = () => openPanel(b.closest('.panel').id, false);

// ---------------- Nút ----------------
function needFile() { if (!state.scene) { toast('Mở một file DWG hoặc DXF trước nhé'); return true; } return false; }
$('bMo').onclick = () => $('file').click();
// Android: bộ lọc đuôi file làm máy mở thư viện ảnh thay vì trình quản lý file → bỏ lọc, app tự kiểm tra đuôi
if (/Android/i.test(navigator.userAgent)) $('file').removeAttribute('accept');
$('file').onchange = (e) => { openFile(e.target.files[0]); e.target.value = ''; };
$('bVua').onclick = () => { if (!needFile()) fit(); };
$('bLop').onclick = () => { if (!needFile()) openPanel('pLop'); };
$('bDo').onclick = () => { if (!needFile()) setTool('dim'); };
$('bGc').onclick = () => { if (!needFile()) setNotes(true); };
$('bCd').onclick = () => openPanel('pCd');
$('nBack').onclick = () => setNotes(false);
$('nUndo').onclick = undo;
$('nCopy').onclick = () => startExport('copy');
$('nSave').onclick = () => startExport('save');
for (const b of document.querySelectorAll('#tbn [data-tool]')) b.onclick = () => setTool(b.dataset.tool);
$('chipX').onclick = () => setTool(null);
$('chipUndo').onclick = undo;
$('chipAll').onclick = () => { const before = snapObjs(); state.objs = state.objs.filter((o) => o.t !== 'dim'); state.dimStep = {}; pushUndo(before); updateChip(); requestDraw(); };
$('chipFull').onclick = () => doExport({ x: 0, y: 0, w: state.W, h: state.H });
$('emptyOpen').onclick = () => $('file').click();
// ---- dán / chèn ảnh lên bản vẽ (cho người xem dễ hiểu hơn)
async function addImage(file) {
  if (!file || !/^image\//.test(file.type)) return;
  if (!state.scene) { toast('Mở bản vẽ trước rồi dán ảnh vào nhé'); return; }
  let bmp;
  try { bmp = await createImageBitmap(file); } catch { toast('Không đọc được ảnh này'); return; }
  const K = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
  const cw = Math.max(1, Math.round(bmp.width * K)), ch = Math.max(1, Math.round(bmp.height * K));
  const c = document.createElement('canvas'); c.width = cw; c.height = ch;
  c.getContext('2d').drawImage(bmp, 0, 0, cw, ch);
  const url = file.type === 'image/png' ? c.toDataURL('image/png') : c.toDataURL('image/jpeg', 0.88);
  const key = uid(); imgStore.set(key, { url, el: null });
  if (!state.notes) setNotes(true);
  else { finishEdit(); if (state.tool) setTool(null); }
  const sw = Math.min(state.W * (WIDE() ? 0.32 : 0.6), cw), w = sw * scr(), h = w * ch / cw;
  const P = toPage(state.W / 2, state.H / 2);
  const o = { id: uid(), t: 'img', src: key, x: P.x - w / 2, y: P.y - h / 2, w, h };
  const before = snapObjs();
  state.objs.push(o); state.nsel = o.id; state.selTap = true;
  pushUndo(before); refresh();
  toast('Kéo ảnh để dời chỗ · kéo góc để đổi cỡ');
}
$('nImg').onclick = () => $('fileImg').click();
$('fileImg').onchange = (e) => { addImage(e.target.files[0]); e.target.value = ''; };
document.addEventListener('paste', (e) => {
  if (e.target === ta || !state.scene) return;
  const f = [...(e.clipboardData?.files || [])].find((x) => /^image\//.test(x.type));
  if (f) { e.preventDefault(); addImage(f); }
});
// nút ngôi nhà: về màn hình chào ban đầu
$('bHome').onclick = () => {
  finishEdit();
  if (state.notes) setNotes(false); else setTool(null);
  if (state.sel != null) clearSel();
  for (const p of document.querySelectorAll('.panel')) if (!p.hidden) openPanel(p.id, false);
  document.body.classList.remove('has-file');
  $('empty').hidden = false;
  setPdf(null);
};
if (location.hash === '#gioi-thieu') openAbout('about');
else if (location.hash === '#huong-dan') openAbout('guide');
// (đã bỏ nút bản vẽ mẫu; vẫn mở được bằng ?mau)
window.addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT' || e.target.tagName === 'TEXTAREA') return;
  if (e.key === ' ') { spaceDown = true; return; }
  const mod = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
  if (mod && k === 'o') { e.preventDefault(); $('file').click(); return; }
  if (mod && k === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); return; }
  if (mod && k === 'y') { e.preventDefault(); redo(); return; }
  if (mod && k === 'c' && state.scene) { e.preventDefault(); startExport('copy'); return; }
  if (mod && k === 's' && state.scene) { e.preventDefault(); startExport('save'); return; }
  if (mod || e.altKey) return;
  if (k === 'escape') {
    if (!$('donate').hidden) $('donate').hidden = true;
    else if (!$('about').hidden) $('about').hidden = true;
    else if (state.nsel) { state.nsel = null; refresh(); }
    else if (state.sel != null) clearSel();
    else if (state.tool) setTool(null);
    else if (state.notes) setNotes(false);
    else for (const p of document.querySelectorAll('.panel')) if (!p.hidden) openPanel(p.id, false);
    return;
  }
  if (!state.scene) return;
  if ((k === 'delete' || k === 'backspace') && state.nsel) { e.preventDefault(); deleteSel(); return; }
  if (k === 'f' || k === 'z') fit();
  else if (k === '+' || k === '=') animateZoom(state.W / 2, state.H / 2, 1.6);
  else if (k === '-') animateZoom(state.W / 2, state.H / 2, 1 / 1.6);
  else if (state.notes) {
    const map = { p: 'pen', b: 'pen', a: 'arrowtext', g: 'arrowtext', l: 'line', r: 'rect', n: 'num', t: 'text' };
    if (map[k]) setTool(map[k]);
    else if ((k === 'h' || k === 'v') && state.tool) setTool(state.tool);
  } else if (k === 'l') $('bLop').click();
  else if (k === 'd' || k === 'm') $('bDo').click();
  else if (k === 'g') $('bGc').click();
});
window.addEventListener('keyup', (e) => { if (e.key === ' ') spaceDown = false; });

// ---------------- Kéo thả file ----------------
let dragDepth = 0;
window.addEventListener('dragenter', (e) => { if ([...(e.dataTransfer?.types || [])].includes('Files')) { e.preventDefault(); dragDepth++; $('drop').hidden = false; } });
window.addEventListener('dragover', (e) => { e.preventDefault(); });
window.addEventListener('dragleave', () => { if (--dragDepth <= 0) { dragDepth = 0; $('drop').hidden = true; } });
window.addEventListener('drop', (e) => {
  e.preventDefault(); dragDepth = 0; $('drop').hidden = true;
  const f = e.dataTransfer?.files?.[0];
  if (f && /^image\//.test(f.type) && state.scene) addImage(f);
  else if (f) openFile(f);
});

// ---------------- Thông báo ----------------
let toastTimer = 0;
function toast(msg, ms = 3000) {
  const t = $('toast');
  t.textContent = msg; t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, ms);
}
function showLoading(msg) { $('loading').hidden = false; $('loadMsg').textContent = msg; }
function hideLoading() { $('loading').hidden = true; }

// ---------------- Khởi động ----------------
// iOS làm mờ file .dwg nếu lọc theo đuôi → bỏ bộ lọc trên iOS
if (/iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) $('file').removeAttribute('accept');
window.addEventListener('resize', resize);
setTheme(set.theme);
syncSettingsUi();
resize();
setLibStatus('loading');
makeWorker();
if ('launchQueue' in window) {
  window.launchQueue.setConsumer(async (params) => { if (params.files?.length) openFile(await params.files[0].getFile()); });
}
if (new URLSearchParams(location.search).get('mau') != null) openSample();
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).catch(() => {});
window.__coicad = state; // để thử tự động
