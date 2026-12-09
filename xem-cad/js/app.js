// Xem CAD: giao diện, vẽ canvas, kéo / phóng, lớp, đo khoảng cách.
const FG = -1;
const $ = (id) => document.getElementById(id);
const cv = $('cv');
const ctx = cv.getContext('2d');
const LS = window.localStorage;

const state = {
  scene: null,
  strokes: [], fills: [],
  layerOn: [],
  view: { s: 1, tx: 0, ty: 0 },
  theme: LS.getItem('xemcad.theme') || 'dark',
  W: 0, H: 0, dpr: 1,
  measure: { on: false, a: null, b: null, hover: null, grid: null },
  lastBuf: null, lastName: '', encoding: 'auto',
  renderMs: 0, snapshot: null, snapView: null, quick: false,
};

// ---------------- Worker ----------------
let worker = null, workerReady = false;
function makeWorker() {
  worker = new Worker(new URL('./tho-doc.js', import.meta.url), { type: 'module' });
  workerReady = false;
  worker.onmessage = onWorker;
  worker.onerror = (e) => { hideLoading(); toast('Lỗi bộ đọc: ' + (e.message || 'không rõ')); setLibStatus('err'); };
  worker.postMessage({ type: 'init' });
}
function onWorker(ev) {
  const m = ev.data;
  if (m.type === 'ready') { workerReady = true; setLibStatus('ok'); }
  else if (m.type === 'progress') showLoading(m.msg);
  else if (m.type === 'error') {
    hideLoading();
    toast(m.msg, 6000);
    // WASM có thể hỏng sau lỗi nặng → tạo lại worker
    worker.terminate(); makeWorker();
  } else if (m.type === 'done') {
    hideLoading();
    const k = reopenKeep; reopenKeep = null;
    loadScene(m.scene, !!k);
    if (k) {
      state.view = k.keep;
      if (k.on.length === state.layerOn.length) { state.layerOn = k.on; buildLayerList(); }
      requestDraw(true);
    }
  }
}
function setLibStatus(s) {
  const el = $('libStatus');
  if (!el) return;
  el.dataset.s = s;
  el.textContent = s === 'ok' ? 'Bộ đọc DWG đã sẵn sàng' : s === 'err' ? 'Không tải được bộ đọc, thử tải lại trang' : 'Đang tải bộ đọc DWG (lần đầu khoảng 8 MB)…';
}

function openBuffer(buf, name) {
  state.lastBuf = buf.slice(0);
  state.lastName = name;
  showLoading('Đang mở ' + name + '…');
  const enc = state.encoding === 'auto' ? null : state.encoding;
  worker.postMessage({ type: 'open', buf, name, encoding: enc }, [buf]);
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

// ---------------- Cảnh ----------------
function loadScene(scene, keepView) {
  state.scene = scene;
  state.layerOn = scene.layers.map((l) => l.on);
  state.strokes = scene.strokes.map((s) => ({ ...s, path: polyPath(s.data) }));
  state.fills = scene.fills.map((f) => ({ ...f, path: fillPath(f.data) }));
  for (const t of scene.texts) t.lines = t.s.split('\n');
  state.measure.grid = null;
  state.measure.a = state.measure.b = null;
  document.body.classList.add('has-file');
  $('empty').hidden = true;
  document.title = scene.info.name + ' · Xem CAD';
  buildLayerList();
  buildInfo();
  if (!keepView) fit();
  const hidden = Object.keys(scene.info.unsupported || {}).filter((k) => !/^(3DSOLID|REGION|BODY|SURFACE|.*SURFACE)$/.test(k)).length;
  if (scene.info.truncated) toast('Bản vẽ rất lớn nên chỉ hiện một phần.', 5000);
  else if (hidden) toast('Đã mở. Một vài đối tượng chưa hiện được, xem ở mục Thông tin.', 3500);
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

// ---------------- Màu ----------------
const colorCache = new Map();
function css(c) {
  const key = state.theme + c;
  let v = colorCache.get(key);
  if (v) return v;
  if (c === FG || c == null) v = state.theme === 'dark' ? '#f2f4f7' : '#111418';
  else {
    let r = (c >> 16) & 255, g = (c >> 8) & 255, b = c & 255;
    if (state.theme === 'light') {
      const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
      if (lum > 0.72) { const k = 0.62 / lum; r = Math.round(r * k); g = Math.round(g * k); b = Math.round(b * k); }
    } else {
      const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
      if (lum < 0.18) { r = Math.min(255, r + 70); g = Math.min(255, g + 70); b = Math.min(255, b + 70); }
    }
    v = '#' + ((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1);
  }
  colorCache.set(key, v);
  return v;
}
const BG = { dark: '#1e2329', light: '#ffffff' };

// ---------------- Khung nhìn ----------------
function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 3);
  const W = window.innerWidth, H = window.innerHeight;
  const old = { W: state.W, H: state.H };
  state.W = W; state.H = H; state.dpr = dpr;
  cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
  cv.style.width = W + 'px'; cv.style.height = H + 'px';
  if (state.scene && old.W) { state.view.tx += (W - old.W) / 2; state.view.ty += (H - old.H) / 2; }
  state.snapshot = null;
  requestDraw(true);
}
function viewInsets() {
  // chừa chỗ cho thanh công cụ
  const tb = $('tb').getBoundingClientRect();
  const desk = window.matchMedia('(min-width: 768px)').matches;
  return desk ? { l: 16, r: state.W - tb.left + 12, t: 16, b: 16 } : { l: 12, r: 12, t: tb.bottom + 12, b: 16 };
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
function frame() {
  rafId = 0;
  const interacting = gesture.active;
  if (!wantFull && interacting && state.renderMs > 28 && state.snapshot) {
    drawQuick();
    clearTimeout(fullTimer);
    fullTimer = setTimeout(() => requestDraw(true), 160);
    return;
  }
  wantFull = false;
  drawFull();
}
function drawQuick() {
  const { s, tx, ty } = state.view, sv = state.snapView, dpr = state.dpr;
  const k = s / sv.s;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = BG[state.theme];
  ctx.fillRect(0, 0, cv.width, cv.height);
  ctx.imageSmoothingEnabled = k < 1;
  ctx.setTransform(k, 0, 0, k, (tx - sv.tx * k) * dpr, (ty - sv.ty * k) * dpr);
  ctx.drawImage(state.snapshot, 0, 0);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  drawOverlay();
}
function drawFull() {
  const t0 = performance.now();
  const { s, tx, ty } = state.view;
  const dpr = state.dpr, W = state.W, H = state.H;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.fillStyle = BG[state.theme];
  ctx.fillRect(0, 0, cv.width, cv.height);
  const sc = state.scene;
  if (!sc) return;
  // vùng thế giới đang thấy
  const x0 = -tx / s, x1 = (W - tx) / s, y0 = (ty - H) / s, y1 = ty / s;
  const vis = (bb) => !(bb[2] < x0 || bb[0] > x1 || bb[3] < y0 || bb[1] > y1);
  ctx.setTransform(dpr * s, 0, 0, -dpr * s, dpr * tx, dpr * ty);
  ctx.lineJoin = 'round';
  // tô đặc
  for (const f of state.fills) {
    if (!state.layerOn[f.l] || !vis(f.bb)) continue;
    ctx.globalAlpha = f.a;
    ctx.fillStyle = css(f.c);
    ctx.fill(f.path, 'evenodd');
  }
  ctx.globalAlpha = 1;
  // nét
  const lw = (dpr >= 2 ? 1.25 : 1) / (s * dpr);
  ctx.lineWidth = lw;
  let curColor = null, dashed = false;
  for (const p of state.strokes) {
    if (!state.layerOn[p.l] || !vis(p.bb)) continue;
    const col = css(p.c);
    if (col !== curColor) { ctx.strokeStyle = col; curColor = col; }
    if (p.dash) {
      let tot = 0; for (const v of p.dash) tot += v;
      if (tot * s >= 6) { ctx.setLineDash(p.dash); dashed = true; }
      else if (dashed) { ctx.setLineDash([]); dashed = false; }
    } else if (dashed) { ctx.setLineDash([]); dashed = false; }
    ctx.stroke(p.path);
  }
  if (dashed) ctx.setLineDash([]);
  // đường vô hạn
  const R = Math.hypot(x1 - x0, y1 - y0) * 2 + 1;
  for (const f of sc.infinite) {
    if (!state.layerOn[f.l]) continue;
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    const tC = (cx - f.x) * f.dx + (cy - f.y) * f.dy;
    let ta = tC - R, tb = tC + R;
    if (f.ray) { ta = Math.max(0, ta); if (tb < 0) continue; }
    ctx.strokeStyle = css(f.c);
    ctx.beginPath();
    ctx.moveTo(f.x + f.dx * ta, f.y + f.dy * ta);
    ctx.lineTo(f.x + f.dx * tb, f.y + f.dy * tb);
    ctx.stroke();
  }
  // điểm
  const pts = sc.points;
  if (pts.length) {
    const r = 1.5 / s;
    for (let i = 0; i < pts.length; i += 4) {
      if (!state.layerOn[pts[i + 2]]) continue;
      const x = pts[i], y = pts[i + 1];
      if (x < x0 || x > x1 || y < y0 || y > y1) continue;
      ctx.fillStyle = css(pts[i + 3]);
      ctx.fillRect(x - r, y - r, 2 * r, 2 * r);
    }
  }
  // chữ
  drawTexts(x0, x1, y0, y1);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  state.renderMs = performance.now() - t0;
  // ảnh chụp để kéo mượt khi bản vẽ nặng
  if (state.renderMs > 28) {
    if (!state.snapshot || state.snapshot.width !== cv.width || state.snapshot.height !== cv.height) {
      state.snapshot = document.createElement('canvas');
      state.snapshot.width = cv.width; state.snapshot.height = cv.height;
    }
    const sctx = state.snapshot.getContext('2d');
    sctx.clearRect(0, 0, cv.width, cv.height);
    sctx.drawImage(cv, 0, 0);
    state.snapView = { ...state.view };
  } else state.snapshot = null;
  drawOverlay();
}

const FONT = '100px Arial, "Helvetica Neue", Helvetica, "Be Vietnam Pro", sans-serif';
function wrapLines(t) {
  if (t._wrapped) return t._wrapped;
  let lines = t.lines;
  if (t.k === 'M' && t.w > 0) {
    ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.font = FONT;
    const maxW = (t.w / t.h) * 100 * 1.02 / (t.wf || 1);
    const out = [];
    for (const line of lines) {
      if (ctx.measureText(line).width <= maxW) { out.push(line); continue; }
      const words = line.split(/(\s+)/);
      let cur = '';
      for (const w of words) {
        const test = cur + w;
        if (cur && ctx.measureText(test).width > maxW) { out.push(cur.trimEnd()); cur = w.trimStart(); }
        else cur = test;
      }
      if (cur) out.push(cur);
    }
    ctx.restore();
    lines = out;
  }
  t._wrapped = lines;
  let maxLen = 0; for (const l of lines) maxLen = Math.max(maxLen, l.length);
  t._rad = t.h * (Math.max(maxLen * 0.75 * (t.wf || 1), 1) + lines.length * 1.7);
  return lines;
}
function drawTexts(x0, x1, y0, y1) {
  const sc = state.scene;
  const { s, tx, ty } = state.view, dpr = state.dpr;
  ctx.font = FONT;
  ctx.textBaseline = 'alphabetic';
  let cur = null;
  for (const t of sc.texts) {
    if (!state.layerOn[t.l]) continue;
    const hp = t.h * s;
    if (hp < 1.6) continue;
    const lines = wrapLines(t);
    const R = t._rad;
    if (t.x + R < x0 || t.x - R > x1 || t.y + R < y0 || t.y - R > y1) continue;
    const col = css(t.c);
    if (hp < 3.5) {
      // chữ quá nhỏ: vẽ vạch mờ thay cho chữ
      if (col !== cur) { ctx.fillStyle = col; cur = col; }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const X = t.x * s + tx, Y = ty - t.y * s;
      ctx.globalAlpha = 0.35;
      ctx.translate(X, Y); ctx.rotate(-t.r);
      const len = Math.max(...lines.map((l) => l.length)) * hp * 0.6 * (t.wf || 1);
      let ox = 0; const ha = t.k === 'M' ? [0, 0, 0.5, 1, 0, 0.5, 1, 0, 0.5, 1][t.at] ?? 0 : [0, 0.5, 1][t.ha] ?? 0;
      ox = -len * ha;
      ctx.fillRect(ox, -hp, len, hp * Math.max(1, lines.length * 1.4));
      ctx.globalAlpha = 1;
      continue;
    }
    if (col !== cur) { ctx.fillStyle = col; cur = col; }
    const X = t.x * s + tx, Y = ty - t.y * s;
    const k = hp / 100;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.translate(X, Y);
    ctx.rotate(-t.r);
    ctx.scale(k * (t.wf || 1), k);
    if (t.ob) ctx.transform(1, 0, -Math.tan(t.ob), 1, 0, 0);
    let align, firstY, pitch = 166.7 * (t.ls || 1);
    const n = lines.length;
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
    ctx.textAlign = align;
    for (let i = 0; i < n; i++) ctx.fillText(lines[i], 0, firstY + i * pitch);
  }
  ctx.globalAlpha = 1;
  ctx.textAlign = 'left';
}

// lớp phủ: đo khoảng cách
function drawOverlay() {
  const M = state.measure;
  if (!M.on) return;
  const dpr = state.dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const blue = '#2f7bff';
  const A = M.a && toScreen(M.a.x, M.a.y);
  const Bp = M.b || M.hover;
  const B = Bp && toScreen(Bp.x, Bp.y);
  if (A && B) {
    ctx.strokeStyle = blue; ctx.lineWidth = 2; ctx.setLineDash(M.b ? [] : [6, 5]);
    ctx.beginPath(); ctx.moveTo(A.X, A.Y); ctx.lineTo(B.X, B.Y); ctx.stroke(); ctx.setLineDash([]);
  }
  for (const [P, snapped] of [[A, M.a?.snap], [B, Bp?.snap]]) {
    if (!P) continue;
    ctx.fillStyle = '#fff'; ctx.strokeStyle = blue; ctx.lineWidth = 2;
    if (snapped) { ctx.beginPath(); ctx.rect(P.X - 6, P.Y - 6, 12, 12); ctx.fill(); ctx.stroke(); }
    else { ctx.beginPath(); ctx.arc(P.X, P.Y, 5, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); }
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
}

// ---------------- Bắt điểm ----------------
function buildGrid() {
  const sc = state.scene;
  const b = sc.full;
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
    st._layer = st.l;
  }
  return { cell, map };
}
function snap(X, Y) {
  const w = toWorld(X, Y);
  const M = state.measure;
  if (!M.grid) M.grid = buildGrid();
  const { cell, map } = M.grid;
  const rad = 14 / state.view.s;
  const r = Math.ceil(rad / cell);
  if (r > 6) return { ...w, snap: false }; // thu nhỏ quá thì bỏ bắt điểm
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
const nf = (v, d = 2) => v.toLocaleString('vi-VN', { maximumFractionDigits: d, minimumFractionDigits: 0 });
function updateMeasureChip() {
  const M = state.measure, chip = $('chipDo');
  if (!M.on) { chip.hidden = true; return; }
  chip.hidden = false;
  const u = state.scene?.info.units || '';
  const txt = $('chipTxt');
  if (!M.a) { txt.textContent = 'Chạm điểm đầu để đo'; return; }
  const B = M.b || M.hover;
  if (!B) { txt.textContent = 'Chạm điểm cuối'; return; }
  const dx = B.x - M.a.x, dy = B.y - M.a.y, d = Math.hypot(dx, dy);
  const ang = (Math.atan2(dy, dx) * 180) / Math.PI;
  let extra = '';
  if (u === 'mm' && d >= 1000) extra = ' (' + nf(d / 1000, 3) + ' m)';
  txt.innerHTML = '<b>' + nf(d) + (u ? ' ' + u : '') + '</b>' + extra + '<span class="sub">ΔX ' + nf(Math.abs(dx)) + ' · ΔY ' + nf(Math.abs(dy)) + ' · ' + nf((ang + 360) % 360, 1) + '°</span>';
}
function setMeasure(on) {
  const M = state.measure;
  M.on = on; M.a = M.b = M.hover = null;
  $('bDo').classList.toggle('on', on);
  $('bDo').setAttribute('aria-pressed', on);
  cv.style.cursor = on ? 'crosshair' : '';
  updateMeasureChip();
  requestDraw(true);
}
function measureTap(X, Y) {
  const M = state.measure;
  const p = snap(X, Y);
  if (!M.a || M.b) { M.a = p; M.b = null; }
  else M.b = p;
  updateMeasureChip();
  requestDraw(true);
}

// ---------------- Cử chỉ ----------------
const gesture = { active: false, pointers: new Map(), start: null, moved: false, lastTap: 0, pinch: null };
cv.addEventListener('pointerdown', (e) => {
  cv.setPointerCapture(e.pointerId);
  gesture.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  gesture.active = true;
  if (gesture.pointers.size === 1) {
    gesture.start = { x: e.clientX, y: e.clientY, t: performance.now(), tx: state.view.tx, ty: state.view.ty, btn: e.button };
    gesture.moved = false;
  } else if (gesture.pointers.size === 2) {
    const [a, b] = [...gesture.pointers.values()];
    gesture.pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2 };
    gesture.moved = true;
  }
});
cv.addEventListener('pointermove', (e) => {
  if (!gesture.pointers.has(e.pointerId)) {
    // rê chuột: toạ độ + bắt điểm khi đo
    if (e.pointerType === 'mouse') onHover(e.clientX, e.clientY);
    return;
  }
  const prev = gesture.pointers.get(e.pointerId);
  gesture.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (gesture.pointers.size === 1) {
    const st = gesture.start;
    const dx = e.clientX - st.x, dy = e.clientY - st.y;
    if (!gesture.moved && Math.hypot(dx, dy) < 6) return;
    gesture.moved = true;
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
    const isTap = !gesture.moved && st && st.t && performance.now() - st.t < 400 && e.type === 'pointerup';
    gesture.active = false; gesture.pinch = null;
    if (isTap) onTap(e.clientX, e.clientY, e.pointerType);
    requestDraw(true);
  }
}
cv.addEventListener('pointerup', endPointer);
cv.addEventListener('pointercancel', endPointer);
cv.addEventListener('pointerleave', () => { if (state.measure.hover) { state.measure.hover = null; requestDraw(); } $('coord').textContent = ''; });
function onTap(X, Y, type) {
  if (!state.scene) return;
  const now = performance.now();
  if (state.measure.on) { measureTap(X, Y); gesture.lastTap = 0; return; }
  if (now - gesture.lastTap < 320) { // chạm đúp: phóng to
    gesture.lastTap = 0;
    animateZoom(X, Y, 2);
    return;
  }
  gesture.lastTap = now;
  void type;
}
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
    const w = toWorld(hx, hy);
    const o = state.scene.origin;
    $('coord').textContent = 'X ' + nf(w.x + o.x, 2) + '   Y ' + nf(w.y + o.y, 2);
    const M = state.measure;
    if (M.on && M.a && !M.b) { M.hover = snap(hx, hy); updateMeasureChip(); requestDraw(); }
    else if (M.on && (!M.a || M.b)) { const p = snap(hx, hy); M.hover = null; drawHoverSnap(p); }
  });
}
function drawHoverSnap(p) {
  requestDraw();
  if (!p.snap) return;
  requestAnimationFrame(() => {
    const P = toScreen(p.x, p.y), dpr = state.dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.strokeStyle = '#2f7bff'; ctx.lineWidth = 2;
    ctx.strokeRect(P.X - 6, P.Y - 6, 12, 12);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  });
}
cv.addEventListener('wheel', (e) => {
  e.preventDefault();
  if (!state.scene) return;
  let dy = e.deltaY;
  if (e.deltaMode === 1) dy *= 32; else if (e.deltaMode === 2) dy *= 400;
  const k = e.ctrlKey ? 0.01 : 0.0018;
  gesture.active = true;
  zoomAt(e.clientX, e.clientY, Math.exp(-dy * k));
  clearTimeout(wheelEnd);
  wheelEnd = setTimeout(() => { gesture.active = false; requestDraw(true); }, 140);
}, { passive: false });
let wheelEnd = 0;
cv.addEventListener('auxclick', (e) => { if (e.button === 1) e.preventDefault(); });
cv.addEventListener('dblclick', (e) => { if (e.button === 1) fit(); });

// ---------------- Lớp ----------------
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
    row.setAttribute('aria-pressed', state.layerOn[i]);
    row.classList.toggle('off', !state.layerOn[i]);
    row.onclick = () => { state.layerOn[i] = !state.layerOn[i]; syncLayerRow(row, i); requestDraw(true); };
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
  requestDraw(true);
}
$('layerSearch').addEventListener('input', filterLayers);
$('lAll').onclick = () => setAllLayers(true);
$('lNone').onclick = () => setAllLayers(false);
$('lInv').onclick = () => setAllLayers('toggle');

// ---------------- Thông tin ----------------
const VER = { AC1009: 'R11/R12', AC1012: 'R13', AC1014: 'R14', AC1015: 'AutoCAD 2000', AC1018: 'AutoCAD 2004', AC1021: 'AutoCAD 2007', AC1024: 'AutoCAD 2010', AC1027: 'AutoCAD 2013', AC1032: 'AutoCAD 2018+' };
function buildInfo() {
  const sc = state.scene, inf = sc.info;
  const rows = [
    ['Tên file', inf.name],
    ['Định dạng', inf.format + (VER[inf.version] ? ' · ' + VER[inf.version] : inf.version && inf.version !== 'DXF' ? ' · ' + inf.version.replace('DXF ', '') : '')],
    ['Đơn vị', inf.units || 'không ghi'],
    ['Số đối tượng', inf.entityCount.toLocaleString('vi-VN')],
    ['Số lớp', sc.layers.filter((l) => l.count).length],
    ['Số dòng chữ', inf.textCount.toLocaleString('vi-VN')],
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
let reopenKeep = null;
$('encSel').addEventListener('change', (e) => {
  state.encoding = e.target.value;
  if (state.lastBuf) { const keep = { ...state.view }; const on = state.layerOn.slice(); reopenKeep = { keep, on }; openBuffer(state.lastBuf.slice(0), state.lastName); }
});
// ---------------- Bảng nổi kéo dời được ----------------
function openPanel(id, on) {
  const p = $(id);
  const btn = document.querySelector('[data-panel="' + id + '"]');
  const show = on ?? p.hidden;
  for (const other of document.querySelectorAll('.panel')) {
    if (other !== p && !other.hidden && window.matchMedia('(max-width: 767px)').matches) { other.hidden = true; document.querySelector('[data-panel="' + other.id + '"]')?.classList.remove('on'); }
  }
  p.hidden = !show;
  btn?.classList.toggle('on', show);
  if (show) placePanel(p);
}
function placePanel(p) {
  const saved = JSON.parse(LS.getItem('xemcad.pos.' + p.id) || 'null');
  const desk = window.matchMedia('(min-width: 768px)').matches;
  const tb = $('tb').getBoundingClientRect();
  const pw = p.offsetWidth, ph = p.offsetHeight;
  let x, y;
  if (saved && saved.desk === desk) { x = saved.x; y = saved.y; }
  else if (desk) { x = tb.left - pw - 12; y = Math.max(12, (state.H - ph) / 2); if (p.id === 'pTt') y = Math.max(12, (state.H - ph) / 2); }
  else { x = 10; y = tb.bottom + 10; }
  x = Math.min(Math.max(6, x), state.W - pw - 6);
  y = Math.min(Math.max(6, y), state.H - Math.min(ph, 80) - 6);
  p.style.left = x + 'px'; p.style.top = y + 'px';
}
for (const h of document.querySelectorAll('.panel .grip')) {
  const p = h.closest('.panel');
  h.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    h.setPointerCapture(e.pointerId);
    const r = p.getBoundingClientRect();
    const dx = e.clientX - r.left, dy = e.clientY - r.top;
    const move = (ev) => {
      const x = Math.min(Math.max(6, ev.clientX - dx), state.W - r.width - 6);
      const y = Math.min(Math.max(6, ev.clientY - dy), state.H - 60);
      p.style.left = x + 'px'; p.style.top = y + 'px';
    };
    const up = () => {
      h.removeEventListener('pointermove', move); h.removeEventListener('pointerup', up);
      LS.setItem('xemcad.pos.' + p.id, JSON.stringify({ x: parseFloat(p.style.left), y: parseFloat(p.style.top), desk: window.matchMedia('(min-width: 768px)').matches }));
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
$('bDo').onclick = () => { if (!needFile()) setMeasure(!state.measure.on); };
$('bNen').onclick = () => setTheme(state.theme === 'dark' ? 'light' : 'dark');
$('bTt').onclick = () => openPanel('pTt');
$('chipX').onclick = () => setMeasure(false);
$('emptyOpen').onclick = () => $('file').click();
$('emptySample').onclick = openSample;
function setTheme(t) {
  state.theme = t;
  LS.setItem('xemcad.theme', t);
  document.documentElement.dataset.theme = t;
  $('bNen').classList.toggle('on', t === 'light');
  $('bNen').setAttribute('aria-pressed', t === 'light');
  document.querySelector('meta[name=theme-color]').content = BG[t];
  if (state.scene) for (const row of $('layerList').children) row.querySelector('.sw').style.background = css(state.scene.layers[+row.dataset.i].rgb);
  state.snapshot = null;
  requestDraw(true);
}
window.addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'o') { e.preventDefault(); $('file').click(); return; }
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const k = e.key.toLowerCase();
  if (k === 'f' || k === 'z') $('bVua').click();
  else if (k === 'l') $('bLop').click();
  else if (k === 'm' || k === 'd') $('bDo').click();
  else if (k === 'escape') { if (state.measure.on) setMeasure(false); for (const p of document.querySelectorAll('.panel')) if (!p.hidden) openPanel(p.id, false); }
  else if (k === '+' || k === '=') { if (state.scene) animateZoom(state.W / 2, state.H / 2, 1.6); }
  else if (k === '-') { if (state.scene) animateZoom(state.W / 2, state.H / 2, 1 / 1.6); }
});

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
setTheme(state.theme);
resize();
setLibStatus('loading');
makeWorker();
if ('launchQueue' in window) {
  window.launchQueue.setConsumer(async (params) => { if (params.files?.length) openFile(await params.files[0].getFile()); });
}
if (new URLSearchParams(location.search).get('mau') != null) openSample();
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
