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
const DEF_SET = { theme: 'black', dimText: 0.7, dimArrow: 0.7, dimGap: 0.5, dash: 1, enc: 'auto' };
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
  objs: [], // dim + ghi chú, theo thứ tự để hoàn tác
  draft: null, dimStep: null, hover: null, grid: null,
  exportAct: null, exportRect: null, textEdit: null,
};

// ---------------- Worker ----------------
let worker = null;
function makeWorker() {
  worker = new Worker(new URL('./tho-doc.js', import.meta.url), { type: 'module' });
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
  if (!/\.(dwg|dxf)$/i.test(file.name)) { toast('Chỉ mở được file .dwg hoặc .dxf'); return; }
  showLoading('Đang đọc file…');
  file.arrayBuffer().then((buf) => openBuffer(buf, file.name)).catch((e) => { hideLoading(); toast('Không đọc được file: ' + e.message); });
}
async function openSample() {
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
    state.objs = []; state.draft = null; state.dimStep = null;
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
    if (scene.info.truncated) toast('Bản vẽ rất lớn nên chỉ hiện một phần.', 5000);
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
    drawObjs(ctx, v, dpr);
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
  drawObjs(ctx, v, dpr);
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
    const hp = t.h * s;
    if (hp < 1.6) continue;
    const lines = wrapLines(t);
    const R = t._rad;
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
    c.scale(k * (t.wf || 1), k);
    if (t.ob) c.transform(1, 0, -Math.tan(t.ob), 1, 0, 0);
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

const NOTE_FONT = '600 100px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Be Vietnam Pro", Arial, sans-serif';
function textMetrics(o) {
  const m = measureCtx();
  m.font = NOTE_FONT;
  const k = o.size / 100;
  const pad = o.size * 0.42, lh = o.size * 1.28;
  const maxW = Math.max(o.size, (o.w || o.size * 18) - pad * 2);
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
  const bw = Math.max(o.size * 1.2, ...widths) + pad * 2;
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
function drawTextBox(c, o, x, y, t) {
  rrPath(c, x, y, t.bw, t.bh, o.size * 0.4);
  if (o.bg && o.bg !== 'none') { c.globalAlpha = 0.88; c.fillStyle = o.bg; c.fill(); c.globalAlpha = 1; }
  c.fillStyle = o.color;
  c.save();
  c.translate(x, y);
  const k = o.size / 100;
  c.scale(k, k);
  c.font = NOTE_FONT; c.textBaseline = 'middle'; c.textAlign = 'left';
  t.lines.forEach((l, i) => c.fillText(l, t.pad / k, (t.pad + i * t.lh + t.lh / 2) / k));
  c.restore();
}
function arrowGeom(o) {
  const dx = o.x2 - o.x1, dy = o.y2 - o.y1, len = Math.hypot(dx, dy) || 1;
  const head = Math.min(len * 0.7, o.lw * 6.8);
  const hw = head * 0.58, ux = dx / len, uy = dy / len;
  return { len, head, hw, ux, uy, bx: o.x2 - ux * head, by: o.y2 - uy * head };
}
function labelPos(o, t) {
  if (o.label && o.label.pos) return o.label.pos; // đã được kéo tay
  // ô chữ ở đuôi mũi tên, phía ngược hướng mũi tên chỉ (như Quicknote)
  const dx = o.x2 - o.x1, dy = o.y2 - o.y1, gap = o.lw * 5;
  if (Math.abs(dx) >= Math.abs(dy)) return { x: dx > 0 ? o.x1 - t.bw - gap : o.x1 + gap, y: o.y1 - t.bh / 2 };
  return { x: o.x1 - t.bw / 2, y: dy > 0 ? o.y1 - t.bh - gap : o.y1 + gap };
}
function drawNote(c, o, s) {
  c.lineCap = 'round'; c.lineJoin = 'round';
  c.strokeStyle = c.fillStyle = o.color;
  if (o.t === 'arrow') {
    const g = arrowGeom(o);
    if (g.len < o.lw) return;
    c.lineWidth = o.lw;
    c.beginPath(); c.moveTo(o.x1, o.y1); c.lineTo(g.bx + g.ux * g.head * 0.3, g.by + g.uy * g.head * 0.3); c.stroke();
    c.beginPath(); c.moveTo(o.x2, o.y2);
    c.lineTo(g.bx - g.uy * g.hw, g.by + g.ux * g.hw); c.lineTo(g.bx + g.uy * g.hw, g.by - g.ux * g.hw);
    c.closePath(); c.lineWidth = o.lw * 0.5; c.fill(); c.stroke();
    if (o.label && o.label.text) {
      const t = textMetrics(o.label), p = labelPos(o, t);
      drawTextBox(c, o.label, p.x, p.y, t);
    }
  } else if (o.t === 'line') {
    c.lineWidth = o.lw;
    c.setLineDash([o.lw * 3, o.lw * 2.2]);
    c.beginPath(); c.moveTo(o.x1, o.y1); c.lineTo(o.x2, o.y2); c.stroke();
    c.setLineDash([]);
  } else if (o.t === 'rect') {
    const x = Math.min(o.x, o.x + o.w), y = Math.min(o.y, o.y + o.h), w = Math.abs(o.w), h = Math.abs(o.h);
    rrPath(c, x, y, w, h, o.lw * 4);
    c.lineWidth = o.lw; c.stroke();
  } else if (o.t === 'pen') {
    const p = o.p; if (p.length < 2) return;
    c.lineWidth = o.lw;
    c.beginPath(); c.moveTo(p[0], p[1]);
    if (p.length === 2) c.lineTo(p[0] + o.lw * 0.01, p[1]);
    for (let i = 2; i < p.length - 2; i += 2) c.quadraticCurveTo(p[i], p[i + 1], (p[i] + p[i + 2]) / 2, (p[i + 1] + p[i + 3]) / 2);
    if (p.length > 2) c.lineTo(p[p.length - 2], p[p.length - 1]);
    c.stroke();
  } else if (o.t === 'num') {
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
  } else if (o.t === 'text') {
    drawTextBox(c, o, o.x, o.y, textMetrics(o));
  }
}
function drawObjs(c, view, dpr) {
  if (!state.scene) return;
  const list = state.draft ? [...state.objs, state.draft] : state.objs.slice();
  const pv = dimPreview();
  if (pv) list.push(pv);
  for (const o of list) {
    if (o.t === 'dim') { if (o.h == null) o.h = localDimH((o.a.x + o.b.x) / 2, (o.a.y + o.b.y) / 2); drawDim(c, o, view, dpr, dimStyle(o.h)); continue; }
    c.setTransform(dpr * view.s, 0, 0, dpr * view.s, dpr * view.tx, dpr * view.ty);
    drawNote(c, o, view.s * dpr);
  }
  c.setTransform(1, 0, 0, 1, 0, 0);
}
const normRect = (o) => ({ x: Math.min(o.x, o.x + o.w), y: Math.min(o.y, o.y + o.h), w: Math.abs(o.w), h: Math.abs(o.h) });
// layer phủ chỉ hiện trên màn hình: điểm bắt, khung chọn vùng
// ---------------- Nút × xoá từng ghi chú / dim ----------------
function objBox(o) {
  // khung bao theo "toạ độ trang" (Y hướng xuống)
  let xs = [], ys = [];
  if (o.t === 'dim') {
    const A = { x: o.a.x, y: -o.a.y }, B = { x: o.b.x, y: -o.b.y };
    const L = Math.hypot(B.x - A.x, B.y - A.y) || 1, nx = -(B.y - A.y) / L, ny = (B.x - A.x) / L, off = -o.o;
    xs = [A.x, B.x, A.x + nx * off, B.x + nx * off]; ys = [A.y, B.y, A.y + ny * off, B.y + ny * off];
  } else if (o.t === 'arrow' || o.t === 'line') {
    xs = [o.x1, o.x2]; ys = [o.y1, o.y2];
    if (o.label && o.label.text) { const t = textMetrics(o.label), p = labelPos(o, t); return { x0: p.x, y1: p.y + t.bh }; } // × nằm ở góc ô chữ
  } else if (o.t === 'rect') { const r = normRect(o); xs = [r.x, r.x + r.w]; ys = [r.y, r.y + r.h]; }
  else if (o.t === 'pen') { for (let i = 0; i < o.p.length; i += 2) { xs.push(o.p[i]); ys.push(o.p[i + 1]); } }
  else if (o.t === 'num') { xs = [o.x - o.r, o.x + o.r]; ys = [o.y - o.r, o.y + o.r]; }
  else if (o.t === 'text') { const t = textMetrics(o); xs = [o.x, o.x + t.bw]; ys = [o.y, o.y + t.bh]; }
  return { x0: Math.min(...xs), y1: Math.max(...ys) };
}
const showDel = () => state.notes || state.tool === 'dim';
function delButtons() {
  if (!showDel()) return [];
  const v = state.view;
  return state.objs.map((o, i) => {
    const b = objBox(o);
    return { i, X: b.x0 * v.s + v.tx - 10, Y: b.y1 * v.s + v.ty + 10 };
  });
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
  const blue = '#2f7bff';
  drawDelButtons();
  if (state.sel != null && state.layerOn[state.sel]) {
    const v = state.view;
    ctx.setTransform(dpr * v.s, 0, 0, -dpr * v.s, dpr * v.tx, dpr * v.ty);
    ctx.strokeStyle = 'rgba(47,123,255,.9)'; ctx.lineWidth = 3 / v.s; ctx.lineJoin = 'round';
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
      if (p.snap) ctx.rect(P.X - 6, P.Y - 6, 12, 12); else ctx.arc(P.X, P.Y, 5, 0, Math.PI * 2);
      ctx.fill(); ctx.stroke();
    }
    if (D.a && !D.b && state.hover) {
      const A = toScreen(D.a.x, D.a.y), B = toScreen(state.hover.x, state.hover.y);
      ctx.setLineDash([6, 5]); ctx.beginPath(); ctx.moveTo(A.X, A.Y); ctx.lineTo(B.X, B.Y); ctx.stroke(); ctx.setLineDash([]);
    }
  }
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
function buildGrid() {
  const b = state.scene.full;
  const span = Math.max(b.maxX - b.minX, b.maxY - b.minY, 1e-6);
  const cell = span / 512;
  const map = new Map();
  const put = (x, y) => {
    const k = Math.floor(x / cell) * 73856093 ^ Math.floor(y / cell) * 19349663;
    let a = map.get(k); if (!a) { a = []; map.set(k, a); }
    a.push(x, y);
  };
  for (const st of state.strokes) {
    const d = st.data; let i = 0;
    while (i < d.length) { const n = d[i++]; for (let k = 0; k < n; k++) put(d[i + 2 * k], d[i + 2 * k + 1]); i += 2 * n; }
  }
  return { cell, map };
}
function snap(X, Y) {
  const w = toWorld(X, Y);
  if (!state.grid) state.grid = buildGrid();
  const { cell, map } = state.grid;
  const rad = 14 / state.view.s;
  const r = Math.ceil(rad / cell);
  if (r > 6) return { ...w, snap: false };
  const cx = Math.floor(w.x / cell), cy = Math.floor(w.y / cell);
  let best = null, bd = rad * rad;
  for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) {
    const a = map.get((cx + i) * 73856093 ^ (cy + j) * 19349663);
    if (!a) continue;
    for (let k = 0; k < a.length; k += 2) {
      const dx = a[k] - w.x, dy = a[k + 1] - w.y, d = dx * dx + dy * dy;
      if (d < bd) { bd = d; best = { x: a[k], y: a[k + 1], snap: true }; }
    }
  }
  return best || { ...w, snap: false };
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
    state.objs.push({ t: 'dim', a: D.a, b: D.b, o: dimOffsetFor(D.a, D.b, toWorld(X, Y)) });
    state.dimStep = {};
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
    $('chipUndo').hidden = !state.objs.length && !(state.dimStep && state.dimStep.a);
    $('chipFull').hidden = true;
    const D = state.dimStep || {};
    const u = state.scene?.info.units || '';
    if (!D.a) { txt.innerHTML = 'Chạm điểm đầu để kéo dim<span class="sub">Tự bắt vào đầu mút nét</span>'; return; }
    const B = D.b || state.hover;
    if (!B) { txt.innerHTML = 'Chạm điểm cuối<span class="sub">Tự bắt vào đầu mút nét</span>'; return; }
    const dx = B.x - D.a.x, dy = B.y - D.a.y, d = Math.hypot(dx, dy);
    const extra = u === 'mm' && d >= 1000 ? ' (' + nf(d / 1000, 3) + ' m)' : '';
    txt.innerHTML = '<b>' + nf(d) + (u ? ' ' + u : '') + '</b>' + extra + '<span class="sub">' + (D.b ? 'Chạm chỗ đặt đường dim' : 'ΔX ' + nf(Math.abs(dx)) + ' · ΔY ' + nf(Math.abs(dy))) + '</span>';
  } else if (state.tool === 'export') {
    chip.hidden = false;
    $('chipAll').hidden = true; $('chipUndo').hidden = true; $('chipFull').hidden = false;
    txt.innerHTML = 'Kéo khung vùng cần ' + (state.exportAct === 'copy' ? 'chép' : 'lưu') + ' ảnh<span class="sub">hoặc lấy cả màn hình</span>';
  } else chip.hidden = true;
}

// ---------------- Ghi chú kiểu Quicknote ----------------
const COLORS = ['#ff3b30', '#ff9f0a', '#ffd60a', '#30d158', '#2563eb', '#000000', '#ffffff'];
const DEF_PREFS = { arrowtext: '#ff3b30', line: '#ff3b30', rect: '#ff3b30', pen: '#ff3b30', num: '#ff3b30', text: '#000000' };
const prefs = { ...DEF_PREFS, ...JSON.parse(LS.getItem('xemcad.notes') || '{}') };
const lwW = () => (WIDE() ? 2.6 : 3.2) / state.view.s;
const textSize = () => (WIDE() ? 15 : 16) / state.view.s;
function textStyle(color) {
  // chữ đen nền cam như Quicknote; màu khác thì nền màu đó
  if (color === '#000000') return { color: '#000000', bg: '#ff9f0a' };
  if (color === '#ffffff') return { color: '#16202c', bg: '#ffffff' };
  const light = ['#ffd60a', '#ff9f0a', '#30d158'].includes(color);
  return { color: light ? '#16202c' : '#ffffff', bg: color };
}
function setNotes(on) {
  state.notes = on;
  $('tb').hidden = on; $('tbn').hidden = !on;
  setTool(null);
  if (on && !LS.getItem('xemcad.notesHint')) { toast('Chọn công cụ rồi vẽ lên bản vẽ. Hai ngón tay để kéo, phóng.', 4000); LS.setItem('xemcad.notesHint', '1'); }
  for (const p of document.querySelectorAll('.panel')) if (!p.hidden) openPanel(p.id, false);
  requestDraw();
}
function setTool(t) {
  if (t && state.tool === t) t = null; // chạm lại = bỏ chọn
  closeText(true);
  if (t && state.sel != null) clearSel();
  state.tool = t;
  state.draft = null; state.dimStep = t === 'dim' ? {} : null; state.hover = null; state.exportRect = null;
  for (const b of document.querySelectorAll('[data-tool]')) b.classList.toggle('on', b.dataset.tool === t);
  $('bDo').classList.toggle('on', t === 'dim');
  cv.style.cursor = t ? 'crosshair' : '';
  const opts = $('opts');
  if (t && prefs[t]) {
    opts.hidden = false;
    opts.innerHTML = COLORS.map((c) => `<button class="sw${c === prefs[t] ? ' on' : ''}" data-color="${c}" style="background:${c}" aria-label="Màu"></button>`).join('');
  } else opts.hidden = true;
  updateChip();
  requestDraw();
}
$('opts').addEventListener('click', (e) => {
  const b = e.target.closest('[data-color]');
  if (!b || !state.tool) return;
  prefs[state.tool] = b.dataset.color;
  LS.setItem('xemcad.notes', JSON.stringify(prefs));
  for (const x of $('opts').children) x.classList.toggle('on', x === b);
});
function undo() {
  if (state.textEdit) { closeText(false); return; }
  if (state.dimStep && state.dimStep.a) { state.dimStep = {}; updateChip(); requestDraw(); return; }
  if (!state.objs.length) { toast('Chưa có gì để hoàn tác'); return; }
  state.objs.pop();
  updateChip();
  requestDraw();
}
function noteDown(P) {
  const t = state.tool, color = prefs[t], lw = lwW();
  if (t === 'pen') state.draft = { t: 'pen', p: [P.x, P.y], lw, color };
  else if (t === 'arrowtext') state.draft = { t: 'arrow', x1: P.x, y1: P.y, x2: P.x, y2: P.y, lw, color };
  else if (t === 'line') state.draft = { t: 'line', x1: P.x, y1: P.y, x2: P.x, y2: P.y, lw, color };
  else if (t === 'rect') state.draft = { t: 'rect', x: P.x, y: P.y, w: 0, h: 0, lw, color };
}
function noteMove(P, shift) {
  const d = state.draft; if (!d) return;
  if (d.t === 'pen') {
    const n = d.p.length;
    if (Math.hypot(P.x - d.p[n - 2], P.y - d.p[n - 1]) * state.view.s >= 2) d.p.push(P.x, P.y);
  } else if (d.t === 'arrow' || d.t === 'line') {
    let x = P.x, y = P.y;
    if (shift) { if (Math.abs(x - d.x1) > Math.abs(y - d.y1)) y = d.y1; else x = d.x1; }
    d.x2 = x; d.y2 = y;
  } else if (d.t === 'rect') { d.w = P.x - d.x; d.h = P.y - d.y; }
  requestDraw();
}
function noteUp() {
  const d = state.draft; state.draft = null;
  if (!d) return;
  const s = state.view.s;
  let ok = true;
  if (d.t === 'arrow' || d.t === 'line') ok = Math.hypot(d.x2 - d.x1, d.y2 - d.y1) * s > 8;
  else if (d.t === 'rect') ok = Math.abs(d.w) * s > 6 && Math.abs(d.h) * s > 6;
  if (!ok) { requestDraw(); return; }
  state.objs.push(d);
  if (d.t === 'arrow') {
    // mũi tên kèm chữ: thả tay là gõ chữ ngay ở đuôi
    d.label = { text: '', size: textSize(), w: 280 / s, ...textStyle('#000000') };
    const t = textMetrics({ ...d.label, text: 'Ab' }), p = labelPos(d, t);
    openText(p.x, p.y, (text) => { if (text) d.label.text = text; else delete d.label; requestDraw(); });
  }
  requestDraw();
}
function noteTap(P) {
  const t = state.tool;
  if (t === 'num') {
    const n = state.objs.reduce((a, o) => (o.t === 'num' ? Math.max(a, o.n) : a), 0) + 1;
    state.objs.push({ t: 'num', x: P.x, y: P.y, r: (IS_TOUCH ? 13 : 12) / state.view.s, n, color: prefs.num });
    requestDraw();
  } else if (t === 'text') {
    const st = textStyle(prefs.text), size = textSize(), w = 280 / state.view.s;
    openText(P.x, P.y, (text) => {
      if (text) state.objs.push({ t: 'text', x: P.x, y: P.y, text, size, w, ...st });
      requestDraw();
    });
  }
}
// ô gõ chữ nổi ngay trên bản vẽ
function openText(x, y, done) {
  closeText(true);
  const ta = $('ta');
  const s = state.view.s;
  ta.value = '';
  ta.hidden = false;
  ta.style.left = clamp(x * s + state.view.tx, 6, state.W - 230) + 'px';
  ta.style.top = clamp(y * s + state.view.ty, 6, state.H - 60) + 'px';
  state.textEdit = { done };
  setTimeout(() => ta.focus(), 30);
}
function closeText(commit) {
  const te = state.textEdit;
  if (!te) return;
  state.textEdit = null;
  $('ta').hidden = true;
  te.done(commit ? $('ta').value.replace(/\s+$/, '') : '');
}
$('ta').addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey && !IS_TOUCH) { e.preventDefault(); closeText(true); }
  if (e.key === 'Escape') { e.preventDefault(); closeText(true); }
});
$('ta').addEventListener('blur', () => setTimeout(() => closeText(true), 0));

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

// ---------------- Kéo ô chữ / đầu mũi tên ----------------
// kéo ô chữ của mũi tên: đầu mũi tên giữ nguyên chỗ chỉ, đuôi bám theo mép ô chữ
function attachTail(o) {
  const t = textMetrics(o.label), p = o.label.pos;
  const cx = p.x + t.bw / 2, cy = p.y + t.bh / 2, dx = o.x2 - cx, dy = o.y2 - cy;
  const gap = o.lw * 2;
  const k = Math.min(Math.abs(dx) > 1e-9 ? (t.bw / 2 + gap) / Math.abs(dx) : Infinity, Math.abs(dy) > 1e-9 ? (t.bh / 2 + gap) / Math.abs(dy) : Infinity);
  if (!(k < 1)) { o.x1 = cx; o.y1 = cy; return; }
  o.x1 = cx + dx * k; o.y1 = cy + dy * k;
}
function hitDrag(X, Y) {
  const P = toPage(X, Y), tol = (IS_TOUCH ? 16 : 10) / state.view.s;
  for (let i = state.objs.length - 1; i >= 0; i--) {
    const o = state.objs[i];
    if (o.t === 'arrow') {
      if (Math.hypot(P.x - o.x2, P.y - o.y2) <= tol) return { o, mode: 'head' };
      if (o.label && o.label.text) {
        const t = textMetrics(o.label), p = labelPos(o, t);
        if (P.x >= p.x && P.x <= p.x + t.bw && P.y >= p.y && P.y <= p.y + t.bh) return { o, mode: 'label' };
      } else if (Math.hypot(P.x - o.x1, P.y - o.y1) <= tol) return { o, mode: 'tail' };
    } else if (o.t === 'text') {
      const t = textMetrics(o);
      if (P.x >= o.x && P.x <= o.x + t.bw && P.y >= o.y && P.y <= o.y + t.bh) return { o, mode: 'move' };
    } else if (o.t === 'num') {
      if (Math.hypot(P.x - o.x, P.y - o.y) <= o.r + tol * 0.3) return { o, mode: 'move' };
    }
  }
  return null;
}
function dragMove(P) {
  const g = gesture.drag, o = g.o, dx = P.x - g.last.x, dy = P.y - g.last.y;
  g.last = P;
  if (g.mode === 'head') { o.x2 += dx; o.y2 += dy; if (o.label && o.label.pos) attachTail(o); }
  else if (g.mode === 'tail') { o.x1 += dx; o.y1 += dy; }
  else if (g.mode === 'label') {
    const t = textMetrics(o.label), p = labelPos(o, t);
    o.label.pos = { x: p.x + dx, y: p.y + dy };
    attachTail(o);
  } else { o.x += dx; o.y += dy; }
  requestDraw();
}

// ---------------- Cử chỉ ----------------
const gesture = { drag: null, active: false, pointers: new Map(), start: null, moved: false, lastTap: 0, pinch: null, drawing: false, pan: false };
let spaceDown = false;
const drawTool = () => ['pen', 'arrowtext', 'line', 'rect'].includes(state.tool);
cv.addEventListener('pointerdown', (e) => {
  if (state.textEdit) closeText(true);
  if (!gesture.pointers.size && e.button === 0) {
    const k = hitDel(e.clientX, e.clientY);
    if (k >= 0) { e.preventDefault(); state.objs.splice(k, 1); updateChip(); requestDraw(); return; }
  }
  cv.setPointerCapture(e.pointerId);
  gesture.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  gesture.active = true;
  if (gesture.pointers.size === 1) {
    gesture.start = { x: e.clientX, y: e.clientY, t: performance.now() };
    gesture.moved = false;
    gesture.pan = e.button === 1 || e.button === 2 || spaceDown;
    gesture.drawing = false;
    gesture.drag = null;
    if (!gesture.pan && state.scene && state.notes) {
      const d = hitDrag(e.clientX, e.clientY);
      if (d) { gesture.drag = { ...d, last: toPage(e.clientX, e.clientY) }; return; }
    }
    if (!gesture.pan && state.scene) {
      if (drawTool()) { noteDown(toPage(e.clientX, e.clientY)); gesture.drawing = true; }
      else if (state.tool === 'export') { state.exportRect = { x: e.clientX, y: e.clientY, w: 0, h: 0 }; gesture.drawing = true; }
    }
  } else if (gesture.pointers.size === 2) {
    gesture.drag = null;
    if (gesture.drawing) { state.draft = null; state.exportRect = null; gesture.drawing = false; }
    const [a, b] = [...gesture.pointers.values()];
    gesture.pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2 };
    gesture.moved = true;
  }
});
cv.addEventListener('contextmenu', (e) => e.preventDefault());
cv.addEventListener('pointermove', (e) => {
  if (!gesture.pointers.has(e.pointerId)) { if (e.pointerType === 'mouse') onHover(e.clientX, e.clientY); return; }
  const prev = gesture.pointers.get(e.pointerId);
  gesture.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (gesture.pointers.size === 1) {
    const st = gesture.start;
    if (!gesture.moved && Math.hypot(e.clientX - st.x, e.clientY - st.y) < 6) return;
    gesture.moved = true;
    if (gesture.drag) { dragMove(toPage(e.clientX, e.clientY)); return; }
    if (gesture.drawing) {
      if (state.tool === 'export') { state.exportRect.w = e.clientX - state.exportRect.x; state.exportRect.h = e.clientY - state.exportRect.y; requestDraw(); }
      else noteMove(toPage(e.clientX, e.clientY), e.shiftKey);
      return;
    }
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
    const st = gesture.start;
    const isTap = !gesture.moved && st && st.t && performance.now() - st.t < 450 && e.type === 'pointerup';
    const wasDrawing = gesture.drawing;
    gesture.active = false; gesture.pinch = null; gesture.drawing = false;
    if (gesture.drag) { gesture.drag = null; requestDraw(true); return; }
    if (wasDrawing && !isTap) {
      if (state.tool === 'export') {
        const r = normRect(state.exportRect);
        state.exportRect = null;
        if (r.w > 12 && r.h > 12) doExport(r); else requestDraw();
      } else noteUp();
    } else {
      if (wasDrawing) { state.draft = null; state.exportRect = null; }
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
  if (state.tool === 'num' || state.tool === 'text') { noteTap(toPage(X, Y)); return; }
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
const SLIDERS = [['sDimText', 'dimText'], ['sDimArrow', 'dimArrow'], ['sDimGap', 'dimGap']];
const dashTxt = () => '×' + (+set.dash.toFixed(2)).toString().replace('.', ',');
function syncSettingsUi() {
  for (const [id, key] of SLIDERS) { $(id).value = Math.round(set[key] * 100); $(id + 'V').textContent = Math.round(set[key] * 100) + '%'; }
  $('sDash').value = Math.round(Math.log2(set.dash) * 4); $('sDashV').textContent = dashTxt();
  $('encSel').value = set.enc;
  for (const b of document.querySelectorAll('[data-theme-btn]')) b.classList.toggle('on', b.dataset.themeBtn === set.theme);
}
for (const [id, key] of SLIDERS) {
  $(id).addEventListener('input', (e) => { set[key] = e.target.value / 100; $(id + 'V').textContent = e.target.value + '%'; saveSet(); rebuildSoon(); requestDraw(); });
}
$('sDash').addEventListener('input', (e) => {
  set.dash = Math.pow(2, e.target.value / 4);
  $('sDashV').textContent = dashTxt();
  saveSet(); state.baseDirty = true; requestDraw(true);
});
$('setReset').onclick = () => { Object.assign(set, { dimText: 1, dimArrow: 1, dimGap: 1, dash: 1 }); saveSet(); syncSettingsUi(); rebuildSoon(); state.baseDirty = true; requestDraw(true); };
$('setMine').onclick = () => { Object.assign(set, { dimText: DEF_SET.dimText, dimArrow: DEF_SET.dimArrow, dimGap: DEF_SET.dimGap }); saveSet(); syncSettingsUi(); rebuildSoon(); };
$('encSel').addEventListener('change', (e) => { set.enc = e.target.value; saveSet(); rebuildSoon(); });
for (const b of document.querySelectorAll('[data-theme-btn]')) b.onclick = () => setTheme(b.dataset.themeBtn);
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
$('coffeeBtn').onclick = () => { const c = $('coffee'); c.hidden = !c.hidden; $('coffeeArr').textContent = c.hidden ? '▾' : '▴'; };
$('copyAcc').onclick = () => { navigator.clipboard?.writeText('10988504858'); toast('Đã chép số tài khoản'); };

// ---------------- Bảng nổi kéo dời được ----------------
function openPanel(id, on) {
  const p = $(id);
  const btn = document.querySelector('[data-panel="' + id + '"]');
  const show = on ?? p.hidden;
  if (show && !WIDE()) for (const other of document.querySelectorAll('.panel')) {
    if (other !== p && !other.hidden) { other.hidden = true; document.querySelector('[data-panel="' + other.id + '"]')?.classList.remove('on'); }
  }
  p.hidden = !show;
  btn?.classList.toggle('on', show);
  if (show) placePanel(p);
}
function placePanel(p) {
  const saved = JSON.parse(LS.getItem('xemcad.pos.' + p.id) || 'null');
  const desk = WIDE();
  const tb = $('tb').getBoundingClientRect();
  const pw = p.offsetWidth, ph = p.offsetHeight;
  let x, y;
  if (saved && saved.desk === desk) { x = saved.x; y = saved.y; }
  else if (desk) { x = tb.left - pw - 12; y = Math.max(12, (state.H - ph) / 2); }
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
      LS.setItem('xemcad.pos.' + p.id, JSON.stringify({ x: parseFloat(p.style.left), y: parseFloat(p.style.top), desk: WIDE() }));
    };
    h.addEventListener('pointermove', move); h.addEventListener('pointerup', up);
  });
}
for (const b of document.querySelectorAll('.panel .x')) b.onclick = () => openPanel(b.closest('.panel').id, false);

// ---------------- Nút ----------------
function needFile() { if (!state.scene) { toast('Mở một file DWG hoặc DXF trước nhé'); return true; } return false; }
$('bMo').onclick = () => $('file').click();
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
$('chipAll').onclick = () => { state.objs = state.objs.filter((o) => o.t !== 'dim'); state.dimStep = {}; updateChip(); requestDraw(); };
$('chipFull').onclick = () => doExport({ x: 0, y: 0, w: state.W, h: state.H });
$('emptyOpen').onclick = () => $('file').click();
// (đã bỏ nút bản vẽ mẫu; vẫn mở được bằng ?mau)
window.addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT' || e.target.tagName === 'TEXTAREA') return;
  if (e.key === ' ') { spaceDown = true; return; }
  const mod = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
  if (mod && k === 'o') { e.preventDefault(); $('file').click(); return; }
  if (mod && k === 'z') { e.preventDefault(); undo(); return; }
  if (mod && k === 'c' && state.scene) { e.preventDefault(); startExport('copy'); return; }
  if (mod && k === 's' && state.scene) { e.preventDefault(); startExport('save'); return; }
  if (mod || e.altKey) return;
  if (k === 'escape') {
    if (!$('about').hidden) $('about').hidden = true;
    else if (state.sel != null) clearSel();
    else if (state.tool) setTool(null);
    else if (state.notes) setNotes(false);
    else for (const p of document.querySelectorAll('.panel')) if (!p.hidden) openPanel(p.id, false);
    return;
  }
  if (!state.scene) return;
  if (k === 'f' || k === 'z') fit();
  else if (k === '+' || k === '=') animateZoom(state.W / 2, state.H / 2, 1.6);
  else if (k === '-') animateZoom(state.W / 2, state.H / 2, 1 / 1.6);
  else if (state.notes) {
    const map = { p: 'pen', g: 'arrowtext', l: 'line', r: 'rect', n: 'num', t: 'text' };
    if (map[k]) setTool(map[k]);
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
  if (f) openFile(f);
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
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
