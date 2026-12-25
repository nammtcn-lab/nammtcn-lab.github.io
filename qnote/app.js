/* Quicknote – chú thích nhanh lên ảnh.
 * Không dùng thư viện, không cần build. Toạ độ mọi chú thích lưu theo pixel ẢNH GỐC,
 * nên phóng to/thu nhỏ chỉ là cách hiển thị và ảnh xuất giữ đúng độ phân giải.
 */
'use strict';

const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const uid = () => Math.random().toString(36).slice(2, 10);
const FONT = '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';

const COLORS = ['#ff3b30', '#ff9f0a', '#ffd60a', '#30d158', '#2563eb', '#000000', '#ffffff'];
const WIDTHS = [0.004, 0.007, 0.012];           // độ dày nét theo cạnh ngắn của ảnh
// iPad / máy tính: nét & mũi tên mảnh hơn ~18% (Nam 30/11/2026); iPhone giữ nguyên
const WIDE = matchMedia('(min-width: 700px)').matches;   // iPad / máy tính
const SIZE_K = WIDE ? 0.82 : 1;
// cỡ chữ mặc định: máy tính / iPad bằng 50% điện thoại (ảnh màn hình máy tính rất to – Nam 02/12/2026)
const TEXT_BASE = 0.042 * (WIDE ? 0.5 : 1);
const lwOf = (u, i) => Math.max(2, Math.round(u * WIDTHS[i] * SIZE_K));
// Cỡ nét / chữ / số tính theo MÀN HÌNH (không theo kích thước ảnh) → ảnh nào, phóng to cỡ nào thì
// mũi tên, chữ, số cũng cân nhau như nhìn thấy (Nam 08/12/2026: mũi tên to mà chữ bé lít nhít)
const LW_PX = [2, 3.2, 5.2];                                   // 3 độ dày nét, px trên màn hình
const scr = () => 1 / (S.view.s || 1);                        // 1px màn hình = ? px ảnh
const lwScr = (i) => +(LW_PX[i] * scr()).toFixed(2);
// Nam 09/12/2026: chữ lít nhít → cỡ mặc định to hơn: máy tính chữ hoa cao ~5mm (24px), iPad / điện thoại ~3mm (20px);
// có mức tối thiểu: chữ mới không bao giờ nhỏ hơn MIN_TPX px trên màn hình lúc viết
const IS_PC = WIDE && !matchMedia('(pointer: coarse)').matches;
const TPX = IS_PC ? 16 : 20, MIN_TPX = IS_PC ? 13 : 17;   // 25/12/2026: máy tính giảm còn ~65% (24 → 16)
const textPx = () => TPX * scr();
const IS_TOUCH = matchMedia('(pointer: coarse)').matches;
document.body.classList.toggle('is-touch', IS_TOUCH);

/* ------------------------------------------------------------------ Trạng thái */
const DEFAULT_PREFS = {
  arrow: { color: '#ff3b30', wl: 1 },
  line: { color: '#ff3b30', wl: 1, dash: true },
  rect: { color: '#ff3b30', wl: 1, filled: false, fill: '#ffd60a', fillOpacity: 0.3, rounded: true },
  text: { color: '#000000', bg: '#ff9f0a', bgOpacity: 0.8, textOpacity: 1, sizeK: 1, align: 'left' },
  pen: { color: '#ff3b30', wl: 1 },
  num: { color: '#ff3b30', wl: 1 },
};
let prefs = loadPrefs();
function loadPrefs() {
  try {
    const p = JSON.parse(localStorage.getItem('qnote.prefs') || '{}');
    const out = {};
    for (const k in DEFAULT_PREFS) out[k] = { ...DEFAULT_PREFS[k], ...(p[k] || {}) };
    if (localStorage.getItem('qnote.prefsv') !== '2') {     // đổi mặc định 02/12/2026: nền chữ 80%, cỡ chữ về ×1
      out.text.bgOpacity = 0.8; out.text.sizeK = 1;
      localStorage.setItem('qnote.prefsv', '2'); localStorage.setItem('qnote.prefs', JSON.stringify(out));
    }
    if (out.arrow.color === '#ffffff') out.arrow.color = DEFAULT_PREFS.arrow.color;   // mũi tên không dùng màu trắng nữa
    return out;
  } catch { return structuredClone(DEFAULT_PREFS); }
}
const savePrefs = () => { try { localStorage.setItem('qnote.prefs', JSON.stringify(prefs)); } catch {} };

const S = {
  screen: 'home', folder: null, picking: null,
  images: [],         // {id,name,type,blob,img,disp,w,h,crop,objects,undo,redo,version,cache}
  cur: -1,
  tool: null,         // null = chọn / di chuyển; 'crop' | 'arrow' | 'line' | 'rect' | 'text' | 'pen' | 'num'
  sel: null,          // id đối tượng đang chọn
  eraser: false,
  target: 'main',     // màu đang áp cho: 'main' (viền/chữ) | 'fill' (nền)
  hd: (() => { try { return localStorage.getItem('qnote.hd2') === '1'; } catch { return false; } })(),   // mặc định ảnh nhẹ cho AI
  view: { s: 1, tx: 0, ty: 0, auto: true },
  crop: null,         // bản nháp khi đang cắt ảnh
};
const im = () => S.images[S.cur];

/* ------------------------------------------------------------------ Phần tử */
const cv = $('#cv'), ctx = cv.getContext('2d');
const stage = $('#stage'), ta = $('#ta'), opts = $('#opts');
const mctx = document.createElement('canvas').getContext('2d'); // dùng để đo chữ
let W = 0, H = 0, DPR = 1;

/* ------------------------------------------------------------------ Tiện ích ảnh */
function fullRect(m) { return { x: 0, y: 0, w: m.w, h: m.h }; }
function cropOf(m) { return m.crop || fullRect(m); }
function unit(m) { const c = cropOf(m); return Math.min(c.w, c.h); }
function snap(m) { return JSON.stringify({ o: m.objects, c: m.crop }); }
function restore(m, str) { const d = JSON.parse(str); m.objects = d.o; m.crop = d.c; }
function touched(m) { m.version++; scheduleSave(m); }
function pushUndo(before) {
  const m = im(); if (!m || before === snap(m)) return;
  m.undo.push(before); if (m.undo.length > 150) m.undo.shift();
  m.redo = []; touched(m); updateBars();
}
function undo() {
  const m = im(); if (!m || !m.undo.length) return; finishEdit();
  m.redo.push(snap(m)); restore(m, m.undo.pop()); S.sel = null; touched(m); fitIfCropChanged(); refresh();
}
function redo() {
  const m = im(); if (!m || !m.redo.length) return; finishEdit();
  m.undo.push(snap(m)); restore(m, m.redo.pop()); S.sel = null; touched(m); fitIfCropChanged(); refresh();
}
let lastCropKey = '';
function fitIfCropChanged() { const k = JSON.stringify(im()?.crop); if (k !== lastCropKey) { lastCropKey = k; fitView(); } }

const getObj = (id) => im()?.objects.find((o) => o.id === id);

/* ------------------------------------------------------------------ Ảnh trong bộ nhớ */
const isImg = (f) => f && (/^image\//.test(f.type) || /\.(heic|heif|png|jpe?g|webp|gif|bmp)$/i.test(f.name || ''));
function memImage(rec) {
  const m = { ...rec, img: null, disp: null, undo: [], redo: [], version: 0, cache: null };
  if (rec.out) m.cache = { key: '0' + (rec.outHd ? 'H' : 'L'), file: new File([rec.out], fileName(m), { type: rec.out.type }) };
  return m;
}
async function ensureImg(m) {
  if (m.img) return m;
  const img = new Image(); img.src = URL.createObjectURL(m.blob);
  await img.decode();
  m.w = img.naturalWidth; m.h = img.naturalHeight; m.img = img; m.disp = img;
  // Ảnh quá lớn (ảnh camera 48MP…) → bản hiển thị nhỏ hơn cho mượt. Xuất ảnh vẫn dùng bản gốc.
  const MAX = 4096;
  if (Math.max(m.w, m.h) > MAX) {
    const k = MAX / Math.max(m.w, m.h), c = document.createElement('canvas');
    c.width = Math.round(m.w * k); c.height = Math.round(m.h * k);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); m.disp = c;
  }
  return m;
}
function releaseImgs() {
  for (const m of S.images) if (m.img) { URL.revokeObjectURL(m.img.src); m.img = m.disp = null; }
}

/* Thêm ảnh vào thư mục đang mở (chưa có thì tạo thư mục mới theo ngày giờ) rồi mở ngay để chú thích */
async function addFiles(files, fresh = S.screen === 'home', board = false) {
  const list = [...files].filter(isImg);
  if (!list.length) return;
  if (fresh || !S.folder) await newSession();   // từ màn hình đầu = bắt đầu lượt ảnh mới
  let added = 0, firstShown = false; const newIds = new Set();
  for (const f of list) {
    try {
      const now = Date.now() + added;
      const m = memImage({ id: uid(), folderId: S.folder.id, name: f.name || 'anh', type: f.type || 'image/jpeg', blob: f,
        crop: null, objects: [], created: now, updated: now, board });
      newIds.add(m.id);
      if (!firstShown) await ensureImg(m);          // chỉ giải mã ảnh đầu tiên → mở ra chú thích ngay
      S.images.push(m); added++;
      if (!firstShown) { firstShown = true; S.tool = null; showEditor(S.images.length - 1); }   // mở ảnh không tự chọn công cụ
      scheduleSave(m, 800 + added * 500);          // lưu vào thư mục ở chế độ nền, lần lượt từng ảnh
    } catch (e) { toast('Không mở được ảnh ' + (f.name || '') + ' (định dạng không hỗ trợ)'); }
  }
  if (added > 1) toast('Đã mở ' + added + ' ảnh – bấm ‹ › ở dưới để chuyển ảnh');
  // có ảnh thật rồi → bỏ các trang trắng chưa vẽ gì cho gọn; quá 10 ảnh thì xoá ảnh cũ nhất
  if (added) {
    const drop = board ? [] : S.images.filter((x) => x.board && !x.objects.length && !newIds.has(x.id)).map((x) => x.id);
    const rest = S.images.filter((x) => !drop.includes(x.id));
    const over = rest.length - MAX_KEEP;
    if (over > 0) {                                   // xoá ảnh cũ trước; chọn quá 10 ảnh một lúc thì giữ 10 ảnh cuối
      const old = rest.filter((x) => !newIds.has(x.id)), fresh = rest.filter((x) => newIds.has(x.id));
      drop.push(...old.concat(fresh).slice(0, over).map((x) => x.id));
      if (over > old.length) toast('Quicknote giữ tối đa ' + MAX_KEEP + ' ảnh – đã mở ' + MAX_KEEP + ' ảnh cuối');
    }
    if (drop.length) { await removeImages(drop); showEditor(Math.max(0, S.images.findIndex((x) => newIds.has(x.id)))); }
  }
}

/* ------------------------------------------------------------------ Trang trắng nền chấm để vẽ tự do (kiểu Freeform)
 * Mở Quicknote là vào thẳng trang trắng. Lượt ảnh cũ vẫn giữ: trang trắng thêm vào cuối, ‹ › để xem ảnh cũ. */
function boardFile() {
  const r = stage.getBoundingClientRect();
  const W0 = 2400, ratio = r.width > 50 && r.height > 50 ? r.height / r.width : 0.7;
  const H0 = Math.round(W0 * clamp(ratio, 0.45, 2.2));
  const c = document.createElement('canvas'); c.width = W0; c.height = H0;
  const x = c.getContext('2d');
  // trang trong suốt: trên màn hình thấy luôn nền chấm sẵn của giao diện; xuất ảnh thì tô nền trắng (Nam 08/12/2026)
  return new Promise((res) => c.toBlob((b) => res(new File([b], 'trang-trang.png', { type: 'image/png' })), 'image/png'));
}
const MAX_KEEP = 10;                                 // lượt ảnh giữ 10 ảnh mới nhất – thêm mới thì xoá cái cũ nhất (Nam 09/12/2026)
async function openBoard() {
  if (S.screen === 'editor') { await addFiles([await boardFile()], false, true); return; }
  // đọc lượt cũ MỘT lần; bỏ trang trắng chưa vẽ; chỉ giữ 10 ảnh mới nhất cho nhẹ máy (iPad từng sập khi lượt có 70 ảnh)
  const recs = (await DB.byFolder(SESSION)).sort((a, b) => a.created - b.created);
  if (recs.length) {
    const f = (await DB.all('folders')).find((x) => x.id === SESSION) || { id: SESSION, name: 'Ảnh đang làm', created: Date.now(), updated: Date.now() };
    const keep = recs.filter((r) => !(r.board && !(r.objects || []).length));
    const drop = recs.filter((r) => !keep.includes(r));
    if (keep.length > MAX_KEEP) drop.push(...keep.splice(0, keep.length - MAX_KEEP));
    for (const r of drop) await DB.del('images', r.id);
    releaseImgs(); S.folder = f; S.images = keep.map(memImage); S.cur = -1;
    show('editor'); resize();
    await addFiles([await boardFile()], false, true);
  } else {
    show('editor'); resize();
    await addFiles([await boardFile()], true, true);
  }
  S.tool = 'pen'; refresh();                           // vào là vẽ được ngay
}

/* ------------------------------------------------------------------ Màn hình */
function show(id) {
  for (const sc of ['home', 'editor']) $('#' + sc).hidden = sc !== id;
  S.screen = id; closeMenu();
}
async function goHome() {
  await leaveEditor(); releaseImgs();
  S.images = []; S.cur = -1; S.picking = null;
  show('home'); renderHome(); window.__reloadIfNeeded?.();
}
async function leaveEditor() {
  if (S.screen !== 'editor') return;
  finishEdit(); if (S.crop) applyCrop();
  await flushSaves();
}
async function showEditor(i) {
  finishEdit(); show('editor');
  S.cur = clamp(i, 0, S.images.length - 1); S.sel = null; S.crop = null;
  if (S.tool === 'crop') S.tool = null;
  const m = im();
  if (!m.img) { await ensureImg(m); }
  lastCropKey = JSON.stringify(m.crop);
  // giữ bộ nhớ gọn: chỉ giữ ảnh đang mở và 2 ảnh bên cạnh
  S.images.forEach((x, j) => { if (Math.abs(j - S.cur) > 1 && x.img && !pending.has(x.id)) { URL.revokeObjectURL(x.img.src); x.img = x.disp = null; } });
  S.view.auto = true; resize(); fitView(); refresh();
}
function refresh() { updateBars(); renderOpts(); draw(); }

function updateBars() {
  const m = im(); if (!m) return;
  $('[data-act=undo]').disabled = !m.undo.length && !S.crop;
  $$('.tool').forEach((b) => b.classList.toggle('on', b.dataset.tool === (S.tool || 'hand')));
  const n = S.images.length;
  $('.pager').hidden = n < 2;
  $('.pg').textContent = (S.cur + 1) + ' / ' + n;
}

/* ------------------------------------------------------------------ Khung nhìn */
function resize() {
  const r = stage.getBoundingClientRect();
  const nw = r.width, nh = r.height;
  if (!nw || !nh) return;
  // giữ điểm giữa màn hình khi kích thước khung thay đổi
  if (W && H && !S.view.auto) { S.view.tx += (nw - W) / 2; S.view.ty += (nh - H) / 2; }
  W = nw; H = nh; DPR = Math.min(window.devicePixelRatio || 1, 3);
  cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR);
  if (S.view.auto) fitView();
  cancelAnimationFrame(raf); raf = 0; paint();   // vẽ lại ngay, tránh nháy đen khi đổi kích thước
}
function fitView() {
  const m = im(); if (!m || !W) return;
  const c = S.crop ? fullRect(m) : cropOf(m), pad = S.crop ? 24 : 8;
  const s = Math.min((W - pad * 2) / c.w, (H - pad * 2) / c.h);
  S.view = { s, tx: (W - c.w * s) / 2 - c.x * s, ty: (H - c.h * s) / 2 - c.y * s, auto: true, fit: s };
  draw();
}
const toImg = (sx, sy) => ({ x: (sx - S.view.tx) / S.view.s, y: (sy - S.view.ty) / S.view.s });
const toScr = (x, y) => ({ x: x * S.view.s + S.view.tx, y: y * S.view.s + S.view.ty });
function zoomAt(sx, sy, k) {
  const v = S.view, fit = v.fit || v.s;
  const ns = clamp(v.s * k, fit * 0.5, Math.max(fit * 16, 8));
  const p = toImg(sx, sy);
  v.s = ns; v.tx = sx - p.x * ns; v.ty = sy - p.y * ns; v.auto = false; draw();
}

/* ------------------------------------------------------------------ Vẽ */
let raf = 0;
function draw() { if (!raf) raf = requestAnimationFrame(() => { raf = 0; paint(); }); }
function paint() {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, cv.width, cv.height);
  const m = im(); if (!m || !m.disp) { delBtn.hidden = true; return; }
  syncAtt(m);
  const { s, tx, ty } = S.view;
  ctx.setTransform(DPR * s, 0, 0, DPR * s, DPR * tx, DPR * ty);
  if (!m.board) { // bóng đổ nhẹ dưới ảnh (trang vẽ tự do thì không – để lộ nền chấm của giao diện)
    const c = S.crop ? fullRect(m) : cropOf(m);
    ctx.save(); ctx.shadowColor = 'rgba(22,32,44,.22)'; ctx.shadowBlur = 14; ctx.shadowOffsetY = 2;
    ctx.fillStyle = '#fff'; ctx.fillRect(c.x, c.y, c.w, c.h); ctx.restore();
  }
  ctx.save();
  if (!S.crop) { const c = cropOf(m); ctx.beginPath(); ctx.rect(c.x, c.y, c.w, c.h); ctx.clip(); }
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(m.disp, 0, 0, m.w, m.h);
  for (const o of m.objects) if (!(editing && editing.id === o.id)) drawObj(ctx, o);
  ctx.restore();
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  if (S.crop) paintCrop(); else paintSelection();
  paintSnap();
  if (editing) placeTA();
  placeDel(); placeSelDel();
}
// nút X ở góc dưới bên trái ảnh: bỏ ảnh này khỏi lượt đang làm
const delBtn = $('#delImg');
function placeDel() {
  const m = im();
  if (!m || !m.disp || S.crop || S.screen !== 'editor') { delBtn.hidden = true; return; }
  const c = cropOf(m), q = toScr(c.x, c.y + c.h);
  delBtn.hidden = false;
  delBtn.style.left = clamp(q.x + 10, 8, W - 44) + 'px';
  delBtn.style.top = clamp(q.y - 46, 8, H - 44) + 'px';
}
delBtn.addEventListener('click', () => { closeMenu(); deleteImage(); });
// nút ✕ nhỏ ngay cạnh nét đang chọn: xoá nhanh, khỏi phải tìm thùng rác (Nam 08/12/2026)
const selDel = $('#selDel');
function placeSelDel() {
  const o = getObj(S.sel);
  if (!o || S.crop || editing || G) { selDel.hidden = true; return; }
  let q;
  if (o.t === 'arrow' || o.t === 'line') {                 // đường / mũi tên: bên trái đầu thấp hơn
    const lo = o.y2 >= o.y1 ? { x: o.x2, y: o.y2 } : { x: o.x1, y: o.y1 };
    const s = toScr(lo.x, lo.y); q = { x: s.x - 44, y: s.y - 6 };
  } else {                                                  // nét tự do, khung, chữ, số: góc dưới bên trái
    const b = bbox(o), s = toScr(b.x, b.y + b.h); q = { x: s.x - 36, y: s.y + 4 };
  }
  selDel.hidden = false;
  selDel.style.left = clamp(q.x, 6, W - 40) + 'px';
  selDel.style.top = clamp(q.y, 6, H - 40) + 'px';
}
selDel.addEventListener('click', () => { deleteSel(); });

function drawObj(c, o) {
  c.save();
  c.lineCap = 'round'; c.lineJoin = 'round';
  // Nam 14/12/2026: nét màu trắng trên nền sáng bị "mất" → thêm viền bóng tối mờ cho dễ thấy
  if (o.color === '#ffffff' && (o.t === 'arrow' || o.t === 'line' || o.t === 'rect' || o.t === 'pen')) { c.shadowColor = 'rgba(0,0,0,.6)'; c.shadowBlur = 4; }
  if (o.t === 'arrow') drawArrow(c, o);
  else if (o.t === 'line') drawLine(c, o);
  else if (o.t === 'rect') drawRect(c, o);
  else if (o.t === 'text') drawText(c, o);
  else if (o.t === 'pen') drawPen(c, o);
  else if (o.t === 'num') drawNum(c, o);
  else if (o.t === 'img') drawImgObj(c, o);
  c.restore();
}
function arrowGeom(o) {
  const dx = o.x2 - o.x1, dy = o.y2 - o.y1, len = Math.hypot(dx, dy) || 1;
  const head = Math.min(len * 0.7, o.hd || (o.lw * 3.2 + 14 * SIZE_K) * (WIDE ? 0.75 : 1));   // hd: cỡ đầu mũi tên theo màn hình lúc vẽ
  const hw = head * 0.58;
  const ux = dx / len, uy = dy / len;
  return { len, head, hw, ux, uy, bx: o.x2 - ux * head, by: o.y2 - uy * head };
}
function drawArrow(c, o) {
  const g = arrowGeom(o); if (g.len < 1) return;
  c.strokeStyle = c.fillStyle = o.color; c.lineWidth = o.lw;
  c.beginPath(); c.moveTo(o.x1, o.y1); c.lineTo(g.bx + g.ux * g.head * 0.3, g.by + g.uy * g.head * 0.3); c.stroke();
  c.beginPath();
  c.moveTo(o.x2, o.y2);
  c.lineTo(g.bx - g.uy * g.hw, g.by + g.ux * g.hw);
  c.lineTo(g.bx + g.uy * g.hw, g.by - g.ux * g.hw);
  c.closePath(); c.lineWidth = Math.max(1, o.lw * 0.5); c.fill(); c.stroke();
}
// Đường thẳng: mặc định nét đứt đỏ
// Đường thẳng nối liền (ziczac) – Nam 12/12/2026: bắt đầu nét mới ở đầu mút nét có sẵn thì tự nối, các nét nối thành 1 nhóm (grp)
const grpOf = (o) => (o && o.t === 'line' && o.grp) ? im().objects.filter((x) => x.t === 'line' && x.grp === o.grp) : (o ? [o] : []);
function snapEnd(p, exclude) {
  const tol = (IS_TOUCH ? 22 : 12) / S.view.s; let best = null, bd = tol;
  for (const x of im()?.objects || []) if (x.t === 'line' && !x.dim && x !== exclude)
    for (const [ex, ey] of [[x.x1, x.y1], [x.x2, x.y2]]) { const d = Math.hypot(p.x - ex, p.y - ey); if (d < bd) { bd = d; best = { x: ex, y: ey, o: x }; } }
  return best;
}
// Bắt điểm kiểu CAD (Nam 12/12/2026) cho Đường thẳng & Kích thước: đầu mút / góc → trung điểm → điểm trên nét.
// Bật / tắt bằng nút nam châm trên bảng màu; máy tính giữ Alt để tạm tắt.
let snapOn = (() => { try { return localStorage.getItem('qnote.snap') !== '0'; } catch { return true; } })();
let snapMark = null;
function segsOf(o) {
  if (o.t === 'line' || o.t === 'arrow') return [[o.x1, o.y1, o.x2, o.y2]];
  if (o.t === 'rect') { const P = rectPts(o); return P.map((a, i) => [...a, ...P[(i + 1) % 4]]); }
  return [];
}
function snapPt(p, exclude, e) {
  if (!snapOn || e?.altKey || !im()) return null;
  const tol = (IS_TOUCH ? 22 : 12) / S.view.s, objs = im().objects.filter((o) => o !== exclude);
  let best = null, bd = tol;
  const take = (x, y, k, o, lim = bd) => { const d = Math.hypot(p.x - x, p.y - y); if (d < lim && d < bd) { bd = d; best = { x, y, k, o }; } };
  for (const o of objs) { if (o.t === 'num') take(o.x, o.y, 'end', o); for (const g of segsOf(o)) { take(g[0], g[1], 'end', o); take(g[2], g[3], 'end', o); } }
  if (best) return best;
  for (const o of objs) for (const g of segsOf(o)) take((g[0] + g[2]) / 2, (g[1] + g[3]) / 2, 'mid', o);
  if (best) return best;
  for (const o of objs) for (const g of segsOf(o)) {
    const vx = g[2] - g[0], vy = g[3] - g[1], L2 = vx * vx + vy * vy || 1, t = clamp(((p.x - g[0]) * vx + (p.y - g[1]) * vy) / L2, 0, 1);
    take(g[0] + vx * t, g[1] + vy * t, 'on', o);
  }
  return best;
}
function paintSnap() {
  if (!snapMark) return;
  const q = toScr(snapMark.x, snapMark.y), r = 6;
  ctx.save(); ctx.strokeStyle = '#16a34a'; ctx.lineWidth = 2; ctx.fillStyle = 'rgba(22,163,74,.12)'; ctx.beginPath();
  if (snapMark.k === 'end') ctx.rect(q.x - r, q.y - r, r * 2, r * 2);
  else if (snapMark.k === 'mid') { ctx.moveTo(q.x, q.y - r * 1.2); ctx.lineTo(q.x + r * 1.1, q.y + r * 0.8); ctx.lineTo(q.x - r * 1.1, q.y + r * 0.8); ctx.closePath(); }
  else { ctx.moveTo(q.x - r, q.y - r); ctx.lineTo(q.x + r, q.y - r); ctx.lineTo(q.x - r, q.y + r); ctx.lineTo(q.x + r, q.y + r); ctx.closePath(); }
  ctx.fill(); ctx.stroke(); ctx.restore();
}
function joinGrp(a, b) {                       // gộp nhóm của 2 nét
  const ga = a.grp || (a.grp = a.id), gb = b.grp || b.id;
  if (ga !== gb) for (const x of im().objects) if (x.t === 'line' && x.grp === gb) x.grp = ga;
  b.grp = ga;
}
function drawLine(c, o) {
  c.strokeStyle = o.color; c.lineWidth = o.lw;
  if (o.dash) c.setLineDash([o.lw * 3, o.lw * 2.2]);
  c.beginPath(); c.moveTo(o.x1, o.y1); c.lineTo(o.x2, o.y2); c.stroke();
  c.setLineDash([]);
  if (o.dim) {                                   // đường kích thước kiểu dim CAD: 2 gạch chặn vuông góc ở 2 đầu
    const L = Math.hypot(o.x2 - o.x1, o.y2 - o.y1) || 1, nx = -(o.y2 - o.y1) / L, ny = (o.x2 - o.x1) / L, k = Math.max(o.lw * 3.2, 7 * scr());
    c.beginPath(); c.lineCap = 'round';
    c.moveTo(o.x1 + nx * k, o.y1 + ny * k); c.lineTo(o.x1 - nx * k, o.y1 - ny * k);
    c.moveTo(o.x2 + nx * k, o.y2 + ny * k); c.lineTo(o.x2 - nx * k, o.y2 - ny * k); c.stroke();
  }
}
function normRectSk(o) { if (o.w < 0 && o.sk) { o.y += o.sk; o.sk = -o.sk; } Object.assign(o, normRect(o)); }
function normRect(o) {
  return { x: Math.min(o.x, o.x + o.w), y: Math.min(o.y, o.y + o.h), w: Math.abs(o.w), h: Math.abs(o.h) };
}
function rrPath(c, x, y, w, h, r) {
  r = Math.max(0, Math.min(r, w / 2, h / 2));
  c.beginPath();
  c.moveTo(x + r, y); c.lineTo(x + w - r, y); c.arcTo(x + w, y, x + w, y + r, r);
  c.lineTo(x + w, y + h - r); c.arcTo(x + w, y + h, x + w - r, y + h, r);
  c.lineTo(x + r, y + h); c.arcTo(x, y + h, x, y + h - r, r);
  c.lineTo(x, y + r); c.arcTo(x, y, x + r, y, r); c.closePath();
}
// khung vát: cạnh phải đẩy lên / xuống một đoạn sk → hình bình hành (Nam 08/12/2026)
function rectPts(o) { const r = normRect(o), s = o.sk || 0; return [[r.x, r.y], [r.x + r.w, r.y + s], [r.x + r.w, r.y + r.h + s], [r.x, r.y + r.h]]; }
function drawRect(c, o) {
  const r = normRect(o);
  if (o.sk) { const P = rectPts(o); c.beginPath(); c.moveTo(P[0][0], P[0][1]); for (let i = 1; i < 4; i++) c.lineTo(P[i][0], P[i][1]); c.closePath(); }
  else rrPath(c, r.x, r.y, r.w, r.h, o.rounded ? o.lw * 4 : 0);
  if (o.filled) { c.globalAlpha = o.fillOpacity; c.fillStyle = o.fill; c.fill(); c.globalAlpha = 1; }
  c.strokeStyle = o.color; c.lineWidth = o.lw; c.stroke();
}
function textMetrics(o) {
  const pad = o.tight ? o.size * 0.1 : o.size * 0.42, lh = o.tight ? o.size * 1.12 : o.size * 1.28;   // tight: số kích thước, nền ôm sát
  mctx.font = `600 ${o.size}px ${FONT}`;
  const maxW = Math.max(o.size, o.w - pad * 2);
  const lines = [];
  const fits = (t) => mctx.measureText(t).width <= maxW;
  for (const para of (o.text || '').split('\n')) {
    let line = '';
    for (const tok of para.split(/(\s+)/)) {
      if (!tok) continue;
      if (fits(line + tok)) { line += tok; continue; }
      if (/^\s+$/.test(tok)) { lines.push(line); line = ''; continue; }
      if (line.trim()) { lines.push(line.replace(/\s+$/, '')); line = ''; }
      if (fits(tok)) { line = tok; continue; }
      for (const ch of tok) { if (line && !fits(line + ch)) { lines.push(line); line = ''; } line += ch; } // từ quá dài
    }
    lines.push(line);
  }
  const widths = lines.map((l) => mctx.measureText(l).width);
  const bw = Math.min(o.w, Math.max(o.tight ? 0 : o.size * 1.2, ...widths) + pad * 2);
  return { lines, widths, pad, lh, bw, bh: lines.length * lh + pad * 2 };
}
function drawText(c, o) {
  const t = textMetrics(o);
  if (o.bg !== 'none') {
    rrPath(c, o.x, o.y, t.bw, t.bh, o.size * (o.tight ? 0.15 : 0.4));
    c.globalAlpha = o.bgOpacity; c.fillStyle = o.bg; c.fill();
  }
  if (o.bd) { rrPath(c, o.x, o.y, t.bw, t.bh, o.size * 0.4); c.globalAlpha = 1; c.strokeStyle = o.bd; c.lineWidth = Math.max(1, o.size * 0.09); c.stroke(); }
  c.globalAlpha = o.textOpacity; c.fillStyle = o.color;
  c.font = `600 ${o.size}px ${FONT}`; c.textBaseline = 'middle';
  t.lines.forEach((l, i) => {
    let x = o.x + t.pad;
    if (o.align === 'center') x = o.x + (t.bw - t.widths[i]) / 2;
    else if (o.align === 'right') x = o.x + t.bw - t.pad - t.widths[i];
    c.fillText(l, x, o.y + t.pad + i * t.lh + t.lh / 2);
  });
}
// Ảnh chèn vào ảnh đang ghi chú (Nam 25/12/2026)
const IMGC = new Map();
function drawImgObj(c, o) {
  let e = IMGC.get(o.id);
  if (!e || e.src !== o.src) { e = new Image(); e.onload = () => draw(); e.src = o.src; IMGC.set(o.id, e); }
  if (e.complete && e.naturalWidth) c.drawImage(e, o.x, o.y, o.w, o.h);
  else { c.fillStyle = '#e5e7eb'; c.fillRect(o.x, o.y, o.w, o.h); }
}
async function insertImage(file) {
  const m = im(); if (!m || !file) return;
  const url = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(file); });
  const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
  const MAX = 1600, k = Math.min(1, MAX / Math.max(img.naturalWidth, img.naturalHeight));
  const cw = Math.round(img.naturalWidth * k), ch = Math.round(img.naturalHeight * k);
  const cvs = document.createElement('canvas'); cvs.width = cw; cvs.height = ch; cvs.getContext('2d').drawImage(img, 0, 0, cw, ch);
  const png = /png|gif|webp/i.test(file.type);
  const src = cvs.toDataURL(png ? 'image/png' : 'image/jpeg', 0.88);
  const r = cv.getBoundingClientRect(), a = toImg(r.width * 0.5, r.height * 0.5);
  const vw = r.width / S.view.s * 0.4, w = Math.min(vw, cw * scr() * 2), h = w * ch / cw;
  const before = snap(m);
  const o = { id: uid(), t: 'img', src, x: a.x - w / 2, y: a.y - h / 2, w, h };
  m.objects.push(o); S.sel = o.id; S.selTap = true; pushUndo(before); refresh();
  toast('Đã chèn ảnh · kéo để dời, kéo góc để đổi cỡ');
}
function drawPen(c, o) {
  const p = o.p; if (p.length < 2) return;
  c.strokeStyle = o.color; c.lineWidth = o.lw;
  c.beginPath(); c.moveTo(p[0], p[1]);
  if (p.length === 2) c.lineTo(p[0] + 0.01, p[1]);
  for (let i = 2; i < p.length - 2; i += 2) {
    c.quadraticCurveTo(p[i], p[i + 1], (p[i] + p[i + 2]) / 2, (p[i + 1] + p[i + 3]) / 2);
  }
  if (p.length > 2) c.lineTo(p[p.length - 2], p[p.length - 1]);
  c.stroke();
}

// Số thứ tự ①②③: hình tròn màu, viền trắng, số ở giữa
const NUM_K = [0.75, 1, 1.4];
const numR = (m, wl) => +((IS_TOUCH ? 13 : 12) * NUM_K[wl] * scr()).toFixed(2);
// Chữ gắn vào số: luôn nằm ngay sau số, căn giữa theo chiều dọc. Đổi cỡ / độ rộng chữ không ảnh hưởng số.
function syncAtt(m = im()) {
  if (!m) return;
  for (const o of m.objects) {
    if (o.t !== 'text' || !o.att) continue;
    const n = m.objects.find((x) => x.id === o.att);
    if (!n) { delete o.att; continue; }
    if (n.t === 'line') {                     // số kích thước: luôn nằm giữa đường dim
      const t = textMetrics({ ...o, text: o.text || ' ' });
      o.x = (n.x1 + n.x2) / 2 - t.bw / 2; o.y = (n.y1 + n.y2) / 2 - t.bh / 2; delete o.bd; o.tight = true; o.color = n.color;
      continue;
    }
    if (n.t === 'arrow' && o.free) {          // chữ tự do: ĐẦU mũi tên đứng yên, đuôi bám theo ô chữ (Nam 08/12/2026)
      const t = textMetrics({ ...o, text: o.text || ' ' }), hw = t.bw / 2, hh = t.bh / 2;
      const cx = o.x + hw, cy = o.y + hh, dx = n.x2 - cx, dy = n.y2 - cy, gap = n.lw * 3.5;
      const k = Math.min(dx ? hw / Math.abs(dx) : Infinity, dy ? hh / Math.abs(dy) : Infinity);
      if (k < 1) { const L = Math.hypot(dx, dy) || 1; n.x1 = cx + dx * k + dx / L * gap; n.y1 = cy + dy * k + dy / L * gap; }
      continue;
    }
    if (n.t === 'arrow') {                    // mũi tên kèm chữ: ô chữ đặt ở đuôi mũi tên, phía ngược hướng mũi tên chỉ
      const c = cropOf(m), t = textMetrics({ ...o, text: o.text || ' ' });
      const dx = n.x2 - n.x1, dy = n.y2 - n.y1, gap = n.lw * 5;   // chữ cách đuôi mũi tên rõ hơn (Nam 08/12)
      if (Math.abs(dx) >= Math.abs(dy)) { o.x = dx > 0 ? n.x1 - t.bw - gap : n.x1 + gap; o.y = n.y1 - t.bh / 2; }
      else { o.x = n.x1 - t.bw / 2; o.y = dy > 0 ? n.y1 - t.bh - gap : n.y1 + gap; }
      o.x = clamp(o.x, c.x, Math.max(c.x, c.x + c.w - t.bw)); o.y = clamp(o.y, c.y, Math.max(c.y, c.y + c.h - t.bh));
      continue;
    }
    o.x = n.x + n.r * 1.45;
    // chữ dài: ô chữ không vượt quá mép phải ảnh → tự xuống dòng như chữ thường
    const c = cropOf(m), maxW = c.x + c.w - o.x - n.r * 0.3;
    if (maxW > o.size * 3 && o.w > maxW) o.w = maxW;
    const t = textMetrics({ ...o, text: o.text || ' ' });
    o.y = n.y - t.bh / 2;
  }
}
const attOf = (n) => im()?.objects.find((o) => o.t === 'text' && o.att === n.id);
function nextNum(m) { return m.objects.reduce((a, o) => (o.t === 'num' ? Math.max(a, o.n) : a), 0) + 1; }
function drawNum(c, o) {
  const r = o.r;
  c.save(); c.shadowColor = 'rgba(0,0,0,.28)'; c.shadowBlur = r * 0.35; c.shadowOffsetY = r * 0.08;
  c.beginPath(); c.arc(o.x, o.y, r, 0, Math.PI * 2); c.fillStyle = o.color; c.fill(); c.restore();
  c.lineWidth = Math.max(1.5, r * 0.14); c.strokeStyle = o.color === '#ffffff' ? '#16202c' : '#ffffff'; c.stroke();
  const light = ['#ffffff', '#ffd60a', '#ff9f0a', '#30d158'].includes(o.color);
  const t = String(o.n);
  c.fillStyle = light ? '#16202c' : '#ffffff';
  c.font = `800 ${Math.round(r * (t.length > 1 ? 1.05 : 1.25))}px ${FONT}`;
  c.textAlign = 'center'; c.textBaseline = 'middle';
  c.fillText(t, o.x, o.y + r * 0.06);
}

/* ------------------------------------------------------------------ Hộp bao, chạm trúng, tay nắm */
function bbox(o) {
  if (o.t === 'arrow' || o.t === 'line') { const x = Math.min(o.x1, o.x2), y = Math.min(o.y1, o.y2); return { x, y, w: Math.abs(o.x2 - o.x1), h: Math.abs(o.y2 - o.y1) }; }
  if (o.t === 'rect') { const r = normRect(o), s = o.sk || 0; return { x: r.x, y: Math.min(r.y, r.y + s), w: r.w, h: r.h + Math.abs(s) }; }
  if (o.t === 'num') return { x: o.x - o.r, y: o.y - o.r, w: o.r * 2, h: o.r * 2 };
  if (o.t === 'text') { const t = textMetrics(o); return { x: o.x, y: o.y, w: t.bw, h: t.bh }; }
  if (o.t === 'img') return { x: o.x, y: o.y, w: o.w, h: o.h };
  let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
  for (let i = 0; i < o.p.length; i += 2) { x1 = Math.min(x1, o.p[i]); y1 = Math.min(y1, o.p[i + 1]); x2 = Math.max(x2, o.p[i]); y2 = Math.max(y2, o.p[i + 1]); }
  return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
}
function distSeg(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1, dy = y2 - y1, l = dx * dx + dy * dy;
  const t = l ? clamp(((px - x1) * dx + (py - y1) * dy) / l, 0, 1) : 0;
  return Math.hypot(px - x1 - t * dx, py - y1 - t * dy);
}
function hit(o, p, tol) {
  if (o.t === 'num') return Math.hypot(p.x - o.x, p.y - o.y) <= o.r + tol;
  if (o.t === 'line') return distSeg(p.x, p.y, o.x1, o.y1, o.x2, o.y2) <= o.lw / 2 + tol;
  if (o.t === 'arrow') return distSeg(p.x, p.y, o.x1, o.y1, o.x2, o.y2) <= o.lw / 2 + tol + arrowGeom(o).hw * 0.3;
  if (o.t === 'pen') {
    const q = o.p; if (q.length === 2) return Math.hypot(p.x - q[0], p.y - q[1]) <= o.lw / 2 + tol;
    for (let i = 0; i < q.length - 2; i += 2) if (distSeg(p.x, p.y, q[i], q[i + 1], q[i + 2], q[i + 3]) <= o.lw / 2 + tol) return true;
    return false;
  }
  if (o.t === 'rect' && o.sk) {                       // khung vát: chạm gần cạnh (hoặc trong lòng nếu tô nền)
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
  const m = im(), tol = (IS_TOUCH ? 14 : 7) / S.view.s;
  for (let i = m.objects.length - 1; i >= 0; i--) if (hit(m.objects[i], p, tol)) return m.objects[i];
  return null;
}
function handles(o) {
  if (o.t === 'img') return [{ k: 'inw', x: o.x, y: o.y }, { k: 'ine', x: o.x + o.w, y: o.y }, { k: 'isw', x: o.x, y: o.y + o.h }, { k: 'ise', x: o.x + o.w, y: o.y + o.h }];
  if (o.t === 'arrow' || o.t === 'line') return [{ k: 'p1', x: o.x1, y: o.y1 }, { k: 'p2', x: o.x2, y: o.y2 }];
  if (o.t === 'rect') { const r = normRect(o), s = o.sk || 0; return [
    { k: 'nw', x: r.x, y: r.y }, { k: 'ne', x: r.x + r.w, y: r.y + s },
    { k: 'sw', x: r.x, y: r.y + r.h }, { k: 'se', x: r.x + r.w, y: r.y + r.h + s },
    { k: 'sk', x: r.x + r.w, y: r.y + r.h / 2 + s }]; }   // nút ↕ giữa cạnh phải: kéo lên / xuống để vát khung
  if (o.t === 'text') { const t = textMetrics(o);
    // Nam 09/12/2026: thêm nút bên trái để kéo được 2 chiều (chữ gắn số thì vị trí theo số nên không có)
    const left = !(o.att && getObj(o.att)?.t === 'num');
    if (WIDE) return [{ k: 'tw', x: o.x + t.bw, y: o.y + t.bh / 2 }, { k: 'ts', x: o.x + t.bw, y: o.y + t.bh },
      ...(left ? [{ k: 'tw2', x: o.x, y: o.y + t.bh / 2 }, { k: 'ts2', x: o.x, y: o.y }] : [])];
    return [{ k: 'tc', x: o.x + t.bw, y: o.y + t.bh }, ...(left ? [{ k: 'tc2', x: o.x, y: o.y }] : [])]; }   // iPhone: 1 nút góc, kéo ngang = độ rộng, kéo chéo = cỡ chữ
  return [];
}
function hitHandle(o, sx, sy) {
  const R = IS_TOUCH ? 22 : 12;
  for (const h of handles(o)) { const q = toScr(h.x, h.y); if (Math.hypot(q.x - sx, q.y - sy) <= R) return h.k; }
  return null;
}
function paintSelection() {
  const o = getObj(S.sel); if (!o || (editing && editing.id === o.id)) return;
  const b = bbox(o), a = toScr(b.x, b.y), z = toScr(b.x + b.w, b.y + b.h), pad = 6;
  ctx.save();
  ctx.setLineDash([6, 4]); ctx.lineWidth = 1.5; ctx.strokeStyle = '#2563eb';
  if (o.t !== 'arrow' && o.t !== 'line') ctx.strokeRect(a.x - pad, a.y - pad, z.x - a.x + pad * 2, z.y - a.y + pad * 2);
  ctx.setLineDash([]);
  for (const h of handles(o)) {
    const q = toScr(h.x, h.y);
    ctx.beginPath();
    if (h.k === 'sk') {                                 // nút vát: tròn xanh có mũi tên lên xuống
      const R = IS_TOUCH ? 13 : 11; ctx.arc(q.x, q.y, R, 0, Math.PI * 2); ctx.fillStyle = '#2563eb'; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = '#fff'; ctx.stroke();
      ctx.beginPath(); ctx.moveTo(q.x, q.y - R * 0.55); ctx.lineTo(q.x, q.y + R * 0.55);
      ctx.moveTo(q.x - R * 0.32, q.y - R * 0.25); ctx.lineTo(q.x, q.y - R * 0.6); ctx.lineTo(q.x + R * 0.32, q.y - R * 0.25);
      ctx.moveTo(q.x - R * 0.32, q.y + R * 0.25); ctx.lineTo(q.x, q.y + R * 0.6); ctx.lineTo(q.x + R * 0.32, q.y + R * 0.25);
      ctx.lineWidth = 1.8; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.stroke(); continue;
    }
    if (h.k === 'tw' || h.k === 'tw2') { const hw = IS_TOUCH ? 6 : 5, hh = IS_TOUCH ? 14 : 11; rrPath(ctx, q.x - hw, q.y - hh, hw * 2, hh * 2, hw); }
    else ctx.arc(q.x, q.y, IS_TOUCH ? 9 : 6, 0, Math.PI * 2);
    ctx.fillStyle = '#fff'; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = '#2563eb'; ctx.stroke();
  }
  ctx.restore();
}

/* ------------------------------------------------------------------ Cắt ảnh */
function startCrop() {
  const m = im(); finishEdit(); S.sel = null;
  S.crop = { ...cropOf(m), before: snap(m) };
  S.tool = 'crop'; fitView(); refresh();
}
function applyCrop() {
  const m = im(), c = S.crop; if (!c) return;
  const r = { x: Math.round(c.x), y: Math.round(c.y), w: Math.round(c.w), h: Math.round(c.h) };
  const full = r.x <= 0 && r.y <= 0 && r.w >= m.w && r.h >= m.h;
  m.crop = full ? null : r;
  S.crop = null; if (S.tool === 'crop') S.tool = null;
  pushUndo(c.before); lastCropKey = JSON.stringify(m.crop); fitView(); refresh();
  if (S.pendingAuto) { S.pendingAuto = false; saveToFolder([m], true); }   // chụp xong lấy vùng → tự lưu vào thư mục
}
function cancelCrop() { S.crop = null; S.tool = null; S.pendingAuto = false; fitView(); refresh(); }
function cropHandles() {
  const c = S.crop, mx = c.x + c.w / 2, my = c.y + c.h / 2;
  return [
    { k: 'nw', x: c.x, y: c.y }, { k: 'ne', x: c.x + c.w, y: c.y }, { k: 'sw', x: c.x, y: c.y + c.h }, { k: 'se', x: c.x + c.w, y: c.y + c.h },
    { k: 'n', x: mx, y: c.y }, { k: 's', x: mx, y: c.y + c.h }, { k: 'w', x: c.x, y: my }, { k: 'e', x: c.x + c.w, y: my }];
}
function paintCrop() {
  const c = S.crop, a = toScr(c.x, c.y), z = toScr(c.x + c.w, c.y + c.h);
  ctx.save();
  ctx.fillStyle = 'rgba(0,0,0,.6)';
  ctx.beginPath(); ctx.rect(0, 0, W, H); ctx.rect(a.x, a.y, z.x - a.x, z.y - a.y); ctx.fill('evenodd');
  ctx.strokeStyle = 'rgba(255,255,255,.45)'; ctx.lineWidth = 1;
  for (let i = 1; i < 3; i++) {
    const gx = a.x + (z.x - a.x) * i / 3, gy = a.y + (z.y - a.y) * i / 3;
    ctx.beginPath(); ctx.moveTo(gx, a.y); ctx.lineTo(gx, z.y); ctx.moveTo(a.x, gy); ctx.lineTo(z.x, gy); ctx.stroke();
  }
  ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5; ctx.strokeRect(a.x, a.y, z.x - a.x, z.y - a.y);
  ctx.lineWidth = 4; const L = 20;
  [[a.x, a.y, 1, 1], [z.x, a.y, -1, 1], [a.x, z.y, 1, -1], [z.x, z.y, -1, -1]].forEach(([x, y, dx, dy]) => {
    ctx.beginPath(); ctx.moveTo(x, y + L * dy); ctx.lineTo(x, y); ctx.lineTo(x + L * dx, y); ctx.stroke();
  });
  ctx.restore();
}

/* ------------------------------------------------------------------ Thao tác chạm / chuột */
const ptrs = new Map();
let G = null;        // cử chỉ 1 ngón đang diễn ra
let pinch = null;    // cử chỉ 2 ngón
const TAP = 8;       // dịch chuyển dưới ngưỡng này (px màn hình) coi là chạm

function sxy(e) { const r = cv.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }

cv.addEventListener('pointerdown', (e) => {
  if (!im()) return;
  $('#pasteNew').hidden = true;
  closeMenu();
  if (e.pointerType === 'mouse' && e.button !== 0 && e.button !== 1) return;
  try { cv.setPointerCapture(e.pointerId); } catch {}
  const q = sxy(e); ptrs.set(e.pointerId, q);
  if (ptrs.size === 2) { abortGesture(); startPinch(); return; }
  if (ptrs.size > 2) return;
  const wasEditing = !!editing;
  if (editing) finishEdit();
  G = beginGesture(q, e);
  if (wasEditing) G.afterEdit = true;
});
cv.addEventListener('pointermove', (e) => {
  if (!ptrs.size && e.pointerType === 'mouse' && (S.tool === 'line' || S.tool === 'dim') && !editing) {   // rê chuột: báo trước điểm sẽ bắt
    const q = sxy(e), sp = snapPt(toImg(q.x, q.y), null, e);
    if (sp?.x !== snapMark?.x || sp?.y !== snapMark?.y) { snapMark = sp; draw(); }
  } else if (!ptrs.size && snapMark) { snapMark = null; draw(); }
  if (!ptrs.has(e.pointerId)) return;
  const q = sxy(e); ptrs.set(e.pointerId, q);
  if (pinch) return movePinch();
  if (G) moveGesture(G, q, e);
});
const up = (e) => {
  if (!ptrs.has(e.pointerId)) return;
  ptrs.delete(e.pointerId);
  if (pinch) { if (ptrs.size === 0) pinch = null; return; }
  if (G) { const g = G; G = null; endGesture(g, e.type === 'pointercancel'); }
};
cv.addEventListener('pointerup', up);
// chạm xong máy còn gửi 'mousedown' giả → làm ô chữ vừa mở mất con trỏ (nhất là chữ gắn số, ô chữ nằm cạnh ngón tay)
cv.addEventListener('mousedown', (e) => e.preventDefault());
cv.addEventListener('pointercancel', up);

function beginGesture(q, e) {
  const m = im(), p = toImg(q.x, q.y);
  const g = { s0: q, p0: p, last: q, moved: false, before: snap(m) };
  if (e.button === 1) return { ...g, kind: 'pan', v0: { ...S.view } };
  if (S.crop) {
    const R = IS_TOUCH ? 24 : 14;
    for (const h of cropHandles()) { const s = toScr(h.x, h.y); if (Math.hypot(s.x - q.x, s.y - q.y) <= R) return { ...g, kind: 'crop', k: h.k, c0: { ...S.crop } }; }
    const c = S.crop;
    if (p.x > c.x && p.x < c.x + c.w && p.y > c.y && p.y < c.y + c.h) return { ...g, kind: 'crop', k: 'move', c0: { ...S.crop } };
    return { ...g, kind: 'pan', v0: { ...S.view } };
  }
  const sel = getObj(S.sel);
  if (S.tool === 'line' || S.tool === 'dim') {            // bắt điểm: chấm vào điểm / nét có sẵn = vẽ từ đúng điểm đó
    const sp = snapPt(p, null, e);
    if (sp) { snapMark = sp; const join = S.tool === 'line' && sp.k === 'end' && sp.o.t === 'line' && !sp.o.dim;
      return { ...g, kind: 'draw', p0: { x: sp.x, y: sp.y }, snap: join ? sp : null }; }
  }
  if (sel) { const k = hitHandle(sel, q.x, q.y); if (k) return { ...g, kind: 'handle', k, orig: structuredClone(sel) }; }
  if (S.tool === 'pen' && S.eraser) return { ...g, kind: 'erase' };
  const h = topHit(p);
  if (S.tool === 'num') {
    if (h) return { ...g, kind: 'move', obj: h, orig: structuredClone(h), wasSel: S.sel === h.id };
    return { ...g, kind: 'num' };
  }
  if (S.tool === 'arrow' || S.tool === 'arrowtext' || S.tool === 'line' || S.tool === 'dim' || S.tool === 'rect' || S.tool === 'pen') {
    // Chạm vào hình VỪA VẼ (cả trong lòng khung) hoặc vào nét của hình khác → chọn & kéo di chuyển, không vẽ hình mới
    if (sel && S.tool !== 'pen') {
      const bb = bbox(sel), t = (IS_TOUCH ? 14 : 7) / S.view.s;
      const onIt = (sel.t === 'arrow' || sel.t === 'line') ? hit(sel, p, (IS_TOUCH ? 26 : 14) / S.view.s)      // mũi tên: chạm gần thân là bắt
        : (p.x >= bb.x - t && p.x <= bb.x + bb.w + t && p.y >= bb.y - t && p.y <= bb.y + bb.h + t);
      if (onIt)
        return { ...g, kind: 'move', obj: sel, orig: structuredClone(sel), wasSel: true };
    }
    if (h && S.tool !== 'pen') return { ...g, kind: 'move', obj: h, orig: structuredClone(h), wasSel: S.sel === h.id };
    return { ...g, kind: 'draw', hitObj: h };
  }
  if (h) return { ...g, kind: 'move', obj: h, orig: structuredClone(h), wasSel: S.sel === h.id };
  // chữ: chạm 1 lần / kéo = di chuyển ảnh; chạm đúp mới tạo chữ
  return { ...g, kind: 'pan', v0: { ...S.view } };
}

function moveGesture(g, q, e) {
  const m = im(), p = toImg(q.x, q.y);
  if (!g.moved && Math.hypot(q.x - g.s0.x, q.y - g.s0.y) < TAP) return;
  const first = !g.moved; g.moved = true;
  const dx = p.x - g.p0.x, dy = p.y - g.p0.y;
  switch (g.kind) {
    case 'pan':
      S.view.tx = g.v0.tx + (q.x - g.s0.x); S.view.ty = g.v0.ty + (q.y - g.s0.y); S.view.auto = false; break;
    case 'move': {
      if (first) {
        S.sel = g.obj.id; renderOpts();
        const n = g.obj.t === 'text' && g.obj.att && getObj(g.obj.att);   // kéo chữ gắn số = kéo cả số
        if (n && n.t === 'arrow') g.obj.free = true;                        // chữ gắn mũi tên: chỉ dời chữ, đầu mũi tên đứng yên
        else if (n) { g.obj = n; g.orig = structuredClone(n); }
        if (g.obj.t === 'line' && g.obj.grp) g.grpO = grpOf(g.obj).filter((x) => x !== g.obj).map((x) => ({ o: x, a: structuredClone(x) }));
        if (g.obj.t === 'arrow') {                                           // kéo thân mũi tên: chữ đi cùng
          const tx = m.objects.find((x) => x.t === 'text' && x.att === g.obj.id);
          if (tx) g.txo = { o: tx, x: tx.x, y: tx.y };
        }
      }
      const o = g.obj, a = g.orig;
      if (o.t === 'arrow' || o.t === 'line') { o.x1 = a.x1 + dx; o.y1 = a.y1 + dy; o.x2 = a.x2 + dx; o.y2 = a.y2 + dy; if (g.txo) { g.txo.o.x = g.txo.x + dx; g.txo.o.y = g.txo.y + dy; }
        for (const { o: x, a: b } of g.grpO || []) { x.x1 = b.x1 + dx; x.y1 = b.y1 + dy; x.x2 = b.x2 + dx; x.y2 = b.y2 + dy; } }
      else if (o.t === 'pen') o.p = a.p.map((v, i) => (i % 2 ? v + dy : v + dx));
      else { o.x = a.x + dx; o.y = a.y + dy; }
      syncAtt(m);
      break;
    }
    case 'handle': dragHandle(getObj(S.sel), g.k, g.orig, p, g); break;
    case 'crop': dragCrop(g, p); break;
    case 'erase': erase(p); break;
    case 'num': {                                   // chạm rồi kéo: số đi theo ngón tay, thả ra là đặt
      if (first) { g.obj = newObj('num', p); m.objects.push(g.obj); S.sel = null; }
      g.obj.x = p.x; g.obj.y = p.y; break;
    }
    case 'draw': {
      if (first) {
        const o = newObj(S.tool === 'arrowtext' ? 'arrow' : S.tool === 'dim' ? 'line' : S.tool, g.p0);
        if (S.tool === 'dim') { o.dim = true; o.dash = false; }
        if (g.snap) { const z = g.snap.o; o.x1 = o.x2 = g.snap.x; o.y1 = o.y2 = g.snap.y;
          Object.assign(o, { color: z.color, lw: z.lw, wl: z.wl, dash: z.dash }); joinGrp(z, o); }
        m.objects.push(o); g.obj = o;
        if (S.tool !== 'pen') S.sel = o.id; else S.sel = null;
        S.selTap = false;
      }
      const o = g.obj;
      if (o.t === 'arrow') { o.x2 = p.x; o.y2 = p.y; }
      else if (o.t === 'line') {                      // giữ Shift: thẳng ngang / dọc / chéo 45°
        let x = p.x, y = p.y;
        if (e.shiftKey) { const a = Math.round(Math.atan2(y - o.y1, x - o.x1) / (Math.PI / 4)) * (Math.PI / 4), l = Math.hypot(x - o.x1, y - o.y1); x = o.x1 + l * Math.cos(a); y = o.y1 + l * Math.sin(a); }
        g.snapEnd = null; snapMark = null;
        if (!e.shiftKey) { const sn = snapPt({ x, y }, o, e); if (sn) { x = sn.x; y = sn.y; snapMark = sn;
          if (!o.dim && sn.k === 'end' && sn.o.t === 'line' && !sn.o.dim) g.snapEnd = sn.o; } }
        o.x2 = x; o.y2 = y;
      }
      else if (o.t === 'rect') { o.w = p.x - o.x; o.h = p.y - o.y; }
      else if (o.t === 'pen') o.p.push(+p.x.toFixed(1), +p.y.toFixed(1));
      break;
    }
  }
  g.last = q; draw();
}

function endGesture(g, cancelled) {
  const m = im();
  if (cancelled) { abortGesture(g); return; }
  if (!g.moved) {
    // ---- chạm (không kéo)
    if (g.kind === 'draw' || g.kind === 'erase') {
      if (g.kind === 'draw' && S.tool === 'pen') {           // chấm một điểm
        const o = newObj('pen', g.p0); m.objects.push(o); pushUndo(g.before); draw(); return;
      }
      if (g.hitObj) { S.sel = g.hitObj.id; S.selTap = true; refresh(); return; }
      if (g.kind === 'erase') { erase(g.p0); pushUndo(g.before); draw(); return; }
      S.sel = null; refresh(); return;
    }
    if (g.kind === 'num') {                         // chạm = đặt số tiếp theo 1, 2, 3…
      m.objects.push(newObj('num', g.p0)); S.sel = null; pushUndo(g.before); refresh(); return;
    }
    if (g.afterEdit) return;                       // chạm ra ngoài để kết thúc gõ chữ
    const dbl = isDoubleTap(g.s0);
    if (g.kind === 'move') {
      // chạm đúp vào chữ → sửa nội dung; chạm 1 lần → chọn (kéo để di chuyển)
      if (g.obj.t === 'text' && (dbl || S.tool === 'text')) { S.sel = g.obj.id; startEdit(g.obj, g.before); return; }
      if (g.obj.t === 'num' && S.tool === 'text') {          // công cụ chữ + chạm vào số → viết chữ ngay sau số
        let t = attOf(g.obj);
        if (!t) { t = newObj('text', { x: g.obj.x, y: g.obj.y }); t.att = g.obj.id; m.objects.push(t); syncAtt(m); }
        S.sel = t.id; startEdit(t, g.before); return;
      }
      S.sel = g.obj.id; S.selTap = true; refresh(); return;
    }
    if (g.kind === 'pan') {
      if (S.tool === 'text') {                                   // chạm vào chỗ trống → viết chữ ngay (kéo = di chuyển ảnh)
        const o = newObj('text', g.p0); m.objects.push(o); S.sel = o.id; startEdit(o, g.before); return;
      }
      if (dbl && !S.crop && !S.tool) { fitView(); return; }      // chạm đúp: ảnh vừa màn hình
      if (S.sel) { S.sel = null; refresh(); }
      return;
    }
    return;
  }
  // ---- kéo xong
  snapMark = null;
  if (g.kind === 'draw') {
    const o = g.obj;
    const tiny = ((o.t === 'arrow' || o.t === 'line') && Math.hypot(o.x2 - o.x1, o.y2 - o.y1) < 6 / S.view.s) ||
                 (o.t === 'rect' && (Math.abs(o.w) < 4 / S.view.s || Math.abs(o.h) < 4 / S.view.s));
    if (tiny) { m.objects.splice(m.objects.indexOf(o), 1); S.sel = null; refresh(); return; }
    if (o.t === 'rect') normRectSk(o);
    if (o.t === 'line' && g.snapEnd && getObj(g.snapEnd.id)) joinGrp(g.snapEnd, o);   // kéo tới đầu nét khác: nối luôn (khép kín hình)
    if (o.t === 'line' && o.dim && S.tool === 'dim') {   // dim: kéo xong là gõ số kích thước ngay giữa đường
      const t = newObj('text', { x: (o.x1 + o.x2) / 2, y: (o.y1 + o.y2) / 2 });
      Object.assign(t, { att: o.id, bg: '#ffffff', bgOpacity: 1, textOpacity: 1, align: 'center', color: o.color, tight: true });
      if (IS_PC) t.size = +(14.4 * scr()).toFixed(2);   // 25/12: số dim trên máy tính còn ~60% (24 → 14,4px)
      m.objects.push(t); syncAtt(m); S.sel = t.id; startEdit(t, g.before);
      return;
    }
    if (o.t === 'arrow' && S.tool === 'arrowtext') {     // mũi tên kèm chữ: kéo xong là gõ chữ ngay ở đuôi
      const t = newObj('text', { x: o.x1, y: o.y1 }); t.att = o.id; m.objects.push(t); syncAtt(m); t.free = true;
      S.sel = t.id; startEdit(t, g.before); return;
    }
  }
  if (g.kind === 'handle') { const o = getObj(S.sel); if (o?.t === 'rect') normRectSk(o);
    if (o?.t === 'arrow') { syncAtt(m); for (const x of m.objects) if (x.t === 'text' && x.att === o.id) x.free = true; } }
  if (g.kind === 'crop') { draw(); return; }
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
  const m = im();
  if (g.moved && g.kind !== 'pan' && g.kind !== 'crop') { restore(m, g.before); if (!getObj(S.sel)) S.sel = null; }
  if (g.kind === 'crop') S.crop = { ...g.c0 };
  G = null; draw();
}

function startPinch() {
  const [a, b] = [...ptrs.values()];
  const c = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  pinch = { d0: Math.hypot(a.x - b.x, a.y - b.y) || 1, s0: S.view.s, ip: toImg(c.x, c.y) };
}
function movePinch() {
  if (ptrs.size < 2) return;
  const [a, b] = [...ptrs.values()];
  const c = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  const fit = S.view.fit || S.view.s;
  const s = clamp(pinch.s0 * Math.hypot(a.x - b.x, a.y - b.y) / pinch.d0, fit * 0.5, Math.max(fit * 16, 8));
  S.view.s = s; S.view.tx = c.x - pinch.ip.x * s; S.view.ty = c.y - pinch.ip.y * s; S.view.auto = false;
  draw();
}

cv.addEventListener('wheel', (e) => {
  e.preventDefault(); if (!im()) return;
  const q = sxy(e);
  const dy = e.deltaY * (e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? 400 : 1);
  const mouseWheel = e.deltaMode !== 0 || (Math.abs(dy) >= 40 && e.deltaX === 0);
  if (e.ctrlKey || e.metaKey || mouseWheel) {
    // chụm 2 ngón trên touchpad: số nhỏ, nhạy hơn; con lăn chuột: mỗi nấc tối đa ~15% (trước đây Ctrl + lăn nhảy ~60%/nấc)
    const pinchPad = e.ctrlKey && Math.abs(dy) < 40;
    const step = clamp(dy * (pinchPad ? 0.01 : 0.0015), -0.14, 0.14);
    zoomAt(q.x, q.y, Math.exp(-step));
  }
  else { S.view.tx -= e.deltaX; S.view.ty -= e.deltaY; S.view.auto = false; draw(); }
}, { passive: false });
document.addEventListener('gesturestart', (e) => e.preventDefault());
document.addEventListener('dblclick', (e) => e.preventDefault());

function newObj(tool, p) {
  const m = im(), P = prefs[tool];
  const lw = () => lwScr(P.wl);
  if (tool === 'line') return { id: uid(), t: 'line', x1: p.x, y1: p.y, x2: p.x, y2: p.y, color: P.color, lw: lw(), wl: P.wl, dash: P.dash };
  if (tool === 'arrow') return { id: uid(), t: 'arrow', x1: p.x, y1: p.y, x2: p.x, y2: p.y, color: P.color, lw: lw(), wl: P.wl, hd: +((10 + LW_PX[P.wl] * 2.6) * scr()).toFixed(2) };
  if (tool === 'rect') return { id: uid(), t: 'rect', x: p.x, y: p.y, w: 0, h: 0, color: P.color, lw: lw(), wl: P.wl,
    filled: P.filled, fill: P.fill, fillOpacity: P.fillOpacity, rounded: P.rounded };
  if (tool === 'num') {                       // giữ số nằm trọn trong ảnh
    const r = numR(m, P.wl), c = cropOf(m);
    return { id: uid(), t: 'num', x: clamp(p.x, c.x + r, c.x + c.w - r), y: clamp(p.y, c.y + r, c.y + c.h - r), n: nextNum(m), wl: P.wl, r, color: P.color };
  }
  if (tool === 'pen') return { id: uid(), t: 'pen', p: [+p.x.toFixed(1), +p.y.toFixed(1)], color: P.color, lw: lw(), wl: P.wl };
  const size = +Math.max(textPx() * P.sizeK, MIN_TPX * scr()).toFixed(2), c = cropOf(m);
  const w = Math.round(Math.min(c.w * 0.75, size * 14));
  return { id: uid(), t: 'text', x: clamp(p.x - size * 0.6, c.x, c.x + c.w - size * 2), y: p.y - size * 0.9, w, size,
    text: '', color: P.color, bg: P.bg, bgOpacity: P.bgOpacity, textOpacity: P.textOpacity, align: P.align };
}
function dragHandle(o, k, a, p, g) {
  if (!o) return;
  if (o.t === 'img') {                              // kéo góc ảnh chèn: giữ tỉ lệ, góc đối diện đứng yên
    const ax = k.includes('w') ? a.x + a.w : a.x, ay = k.includes('n') ? a.y + a.h : a.y;
    const sc = Math.max(Math.abs(p.x - ax) / a.w, Math.abs(p.y - ay) / a.h, 12 * scr() / Math.min(a.w, a.h));
    o.w = a.w * sc; o.h = a.h * sc;
    o.x = k.includes('w') ? ax - o.w : ax; o.y = k.includes('n') ? ay - o.h : ay; return;
  }
  if (o.t === 'arrow' || o.t === 'line') {
    const tx = o.t === 'arrow' && im().objects.find((x) => x.t === 'text' && x.att === o.id);
    if (o.t === 'line' && o.grp) {                 // nét trong đường ziczac: đỉnh chung đi cùng nhau
      if (!g.co) { const ex = k === 'p1' ? [a.x1, a.y1] : [a.x2, a.y2], e2 = 0.5;
        g.co = grpOf(o).filter((x) => x !== o).flatMap((x) => [['x1', 'y1'], ['x2', 'y2']].filter(([kx, ky]) => Math.abs(x[kx] - ex[0]) < e2 && Math.abs(x[ky] - ex[1]) < e2).map((kk) => [x, ...kk])); }
      for (const [x, kx, ky] of g.co) { x[kx] = p.x; x[ky] = p.y; }
    }
    if (k === 'p1') { o.x1 = p.x; o.y1 = p.y; if (tx) tx.free = false; }      // kéo đuôi: chữ đi theo đuôi
    else { o.x2 = p.x; o.y2 = p.y; }                                            // kéo đầu: chỉ đầu đổi chỗ
    return;
  }
  if (o.t === 'rect') {
    if (k === 'sk') { o.sk = Math.round((a.sk || 0) + p.y - g.p0.y); return; }   // vát khung
    const r = normRect(a), py = k.includes('e') ? p.y - (a.sk || 0) : p.y;
    const fx = k.includes('w') ? r.x + r.w : r.x, fy = k.includes('n') ? r.y + r.h : r.y;
    o.x = fx; o.y = fy; o.w = p.x - fx; o.h = py - fy; return;
  }
  if (o.t === 'text') {
    const L2 = k.endsWith('2'), kk = L2 ? k.slice(0, -1) : k;   // nút bên trái: kéo ngược chiều, giữ cố định góc đối diện
    const dx = (p.x - g.p0.x) * (L2 ? -1 : 1), dy = (p.y - g.p0.y) * (L2 ? -1 : 1), t0 = textMetrics(a);
    if (L2) {
      if (a.att && !a.free && getObj(a.att)?.t === 'arrow') o.free = true;
      dragText(o, a, kk, g, dx, dy, t0);
      const t1 = textMetrics({ ...o, text: o.text || ' ' }), ta0 = textMetrics({ ...a, text: a.text || ' ' });
      o.x = a.x + ta0.bw - t1.bw;
      if (g.tmode === 'size') o.y = a.y + ta0.bh - t1.bh;
      syncAtt(); return;
    }
    dragText(o, a, kk, g, dx, dy, t0);
  }
}
function dragText(o, a, k, g, dx, dy, t0) {
  {
    // hướng kéo quyết định việc làm (chốt 1 lần mỗi lượt kéo): gần như ngang = độ rộng, có xuống/lên = cỡ chữ
    if (k === 'tw') g.tmode = 'width';            // nút cạnh phải: chỉ đổi độ rộng
    else if (k === 'ts') g.tmode = 'size';         // nút góc: chỉ đổi cỡ chữ
    else if (!g.tmode && Math.hypot(dx, dy) * S.view.s > 10) g.tmode = Math.abs(dy) < Math.abs(dx) * 0.45 ? 'width' : 'size';
    if (g.tmode === 'width') { o.w = Math.max(a.size * 2, t0.bw + dx); o.size = a.size; return; }
    if (g.tmode === 'size') {
      const k2 = clamp((t0.bw + t0.bh + dx + dy) / (t0.bw + t0.bh), 0.2, 8);
      o.size = Math.max(6, Math.round(a.size * k2)); o.w = a.w * k2;
    }
  }
}
function dragCrop(g, p) {
  const m = im(), c0 = g.c0, c = S.crop, min = Math.max(16, unit(m) * 0.03);
  if (g.k === 'move') {
    c.x = clamp(c0.x + p.x - g.p0.x, 0, m.w - c0.w); c.y = clamp(c0.y + p.y - g.p0.y, 0, m.h - c0.h); return;
  }
  let x1 = c0.x, y1 = c0.y, x2 = c0.x + c0.w, y2 = c0.y + c0.h;
  if (g.k.includes('w')) x1 = clamp(p.x, 0, x2 - min);
  if (g.k.includes('e')) x2 = clamp(p.x, x1 + min, m.w);
  if (g.k.includes('n')) y1 = clamp(p.y, 0, y2 - min);
  if (g.k.includes('s')) y2 = clamp(p.y, y1 + min, m.h);
  Object.assign(c, { x: x1, y: y1, w: x2 - x1, h: y2 - y1 });
}
function erase(p) {
  const m = im(), tol = (IS_TOUCH ? 16 : 10) / S.view.s;
  m.objects = m.objects.filter((o) => !(o.t === 'pen' && hit(o, p, tol)));
}

/* ------------------------------------------------------------------ Sửa chữ */
let editing = null;  // { id, before }
function startEdit(o, before) {
  editing = { id: o.id, before };
  ta.value = o.text; ta.hidden = false;
  placeTA(); focusTA();
  const n = ta.value.length; ta.setSelectionRange(n, n);
  refresh(); setTimeout(keepTAVisible, 350);
}
function focusTA() {                          // Nam 12/12: ô số dim không gõ được – ép lấy bàn phím về ô chữ
  try { if (!document.hasFocus()) window.focus(); } catch {}
  ta.focus({ preventScroll: true });
  requestAnimationFrame(() => { if (editing && document.activeElement !== ta) ta.focus({ preventScroll: true }); });
  setTimeout(() => { if (editing && document.activeElement !== ta) ta.focus({ preventScroll: true }); }, 60);
}
function placeTA() {
  const o = getObj(editing?.id); if (!o) return;
  const t = textMetrics({ ...o, text: o.text || ' ' }), s = S.view.s, q = toScr(o.x, o.y);
  // textarea luôn dùng cỡ chữ ≥16px để Safari không tự phóng to trang, rồi thu lại bằng transform
  const fs = o.size * s, k = fs < 16 ? fs / 16 : 1, inv = 1 / k;
  Object.assign(ta.style, {
    left: q.x + 'px', top: q.y + 'px', transform: `scale(${k})`,
    width: (Math.min(o.w, t.bw + o.size) * s * inv) + 'px', height: (t.bh * s * inv) + 'px',
    fontSize: fs * inv + 'px', lineHeight: t.lh * s * inv + 'px', padding: (t.pad * s * inv) + 'px',
    borderRadius: (o.size * 0.4 * s * inv) + 'px', color: o.color, textAlign: o.align,
    background: o.bg === 'none' ? 'transparent' : hexA(o.bg, o.bgOpacity),
    WebkitTextFillColor: hexA(o.color, o.textOpacity),
  });
  placeMic(q.x, q.y + t.bh * s + 8);
}
function keepTAVisible() {
  if (!editing) return;
  const vv = window.visualViewport, r = ta.getBoundingClientRect(), sr = stage.getBoundingClientRect();
  const visBottom = vv ? vv.height + vv.offsetTop : innerHeight;
  const limit = Math.min(visBottom, sr.bottom) - 12;
  if (r.bottom > limit) { S.view.ty -= r.bottom - limit; S.view.auto = false; draw(); }
  else if (r.top < sr.top + 8) { S.view.ty += sr.top + 8 - r.top; S.view.auto = false; draw(); }
}
ta.addEventListener('input', () => { const o = getObj(editing?.id); if (o) { o.text = ta.value; draw(); } });
ta.addEventListener('blur', () => { if (!recog && Date.now() - micTouch > 400) finishEdit(); });
// đang gõ mà kéo ô chữ → di chuyển chữ luôn (chạm không kéo = đặt con trỏ như bình thường)
let taDrag = null;
ta.addEventListener('pointerdown', (e) => {
  const o = getObj(editing?.id); if (!o) return;
  let d = (o.att && getObj(o.att)) || o;        // chữ gắn số: kéo ô chữ = kéo cả số
  if (d.t === 'arrow') { o.free = true; d = o; } // chữ gắn mũi tên: chỉ dời chữ
  taDrag = { id: e.pointerId, x: e.clientX, y: e.clientY, d, ox: d.x, oy: d.y, orig: structuredClone(d), on: false };
});
ta.addEventListener('pointermove', (e) => {
  if (!taDrag || e.pointerId !== taDrag.id) return;
  const dx = e.clientX - taDrag.x, dy = e.clientY - taDrag.y;
  if (!taDrag.on && Math.hypot(dx, dy) < 8) return;
  if (!taDrag.on) { taDrag.on = true; try { ta.setPointerCapture(e.pointerId); } catch {} }
  e.preventDefault();
  const o = getObj(editing?.id); if (!o) return;
  const d = taDrag.d, a = taDrag.orig, kx = dx / S.view.s, ky = dy / S.view.s;
  if (d.t === 'arrow') { d.x1 = a.x1 + kx; d.y1 = a.y1 + ky; d.x2 = a.x2 + kx; d.y2 = a.y2 + ky; }
  else { d.x = taDrag.ox + kx; d.y = taDrag.oy + ky; }
  syncAtt(); draw();
});
const taUp = () => { taDrag = null; };
ta.addEventListener('pointerup', taUp); ta.addEventListener('pointercancel', taUp);
ta.addEventListener('keydown', (e) => { if (e.key === 'Escape' || (e.key === 'Enter' && (e.metaKey || e.ctrlKey))) { e.preventDefault(); finishEdit(); } });
window.visualViewport?.addEventListener('resize', () => setTimeout(keepTAVisible, 50));
// Bảng màu dời được: kéo nút ⋮ trên cùng; nhớ chỗ đặt (Nam 07/12/2026 – đừng che góc ảnh đang ghi chú)
let optsPos = (() => { try { return JSON.parse(localStorage.getItem('qnote.optsPos') || 'null'); } catch { return null; } })();
function fitOpts() {
  const vv = window.visualViewport; if (!vv || !opts) return;
  const r = stage.getBoundingClientRect();
  if (optsPos && opts.firstChild) {
    const w = opts.offsetWidth, h = opts.offsetHeight;
    const x = clamp(optsPos.x, 4, Math.max(4, r.width - w - 4)), y = clamp(optsPos.y, 4, Math.max(4, r.height - h - 4));
    Object.assign(opts.style, { left: x + 'px', top: y + 'px', right: 'auto', transform: 'none' });
    opts.classList.toggle('onright', x + w / 2 > r.width / 2);
    const row = opts.querySelector('.row'); if (row) row.style.maxHeight = Math.max(110, r.height - y - 22) + 'px';
    return;
  }
  Object.assign(opts.style, { left: '', right: '', transform: '' }); opts.classList.remove('onright');
  const top = Math.max(8, vv.offsetTop - r.top + 8);                 // trang bị đẩy lên khi gõ → bám theo
  const bottom = Math.min(r.bottom, vv.offsetTop + vv.height) - r.top - 8;
  opts.style.top = top + 'px';
  const row = opts.querySelector('.row');               // cột màu tự co + cuộn khi màn hình còn ít chỗ
  if (row) row.style.maxHeight = Math.max(110, bottom - top - 14) + 'px';
}
window.visualViewport?.addEventListener('resize', fitOpts);
window.visualViewport?.addEventListener('scroll', fitOpts);
window.addEventListener('resize', fitOpts);
function finishEdit() {
  if (!editing) return;
  const ed = editing; editing = null;
  stopMic(); micBtn.hidden = true;
  ta.hidden = true; if (document.activeElement === ta) ta.blur();
  const m = im(), o = m && getObj(ed.id);
  if (o) {
    o.text = ta.value;
    if (!o.text.trim()) { m.objects.splice(m.objects.indexOf(o), 1); S.sel = null; }
  }
  if (m) pushUndo(ed.before);
  if (S.tool === 'text') S.tool = null;           // viết xong chữ -> về Di chuyển
  refresh();
}
function hexA(hex, a) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

/* ------------------------------------------------------------------ Thanh tùy chọn */
const IC = {
  trash: '<svg viewBox="0 0 24 24"><path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 14H6L5 6"/></svg>',
  eraser: '<svg viewBox="0 0 24 24"><path d="M20 20H8l-5-5a2 2 0 010-2.8L13 2.4a2 2 0 012.8 0l5.2 5.2a2 2 0 010 2.8L11 20"/><path d="M6 11l7 7"/></svg>',
  al: { left: '<svg viewBox="0 0 24 24"><path d="M4 6h16M4 12h10M4 18h13"/></svg>',
        center: '<svg viewBox="0 0 24 24"><path d="M4 6h16M7 12h10M5 18h14"/></svg>',
        right: '<svg viewBox="0 0 24 24"><path d="M4 6h16M10 12h10M7 18h13"/></svg>' },
};
function ctxObj() {
  // đối tượng đang chọn (nếu có) và kiểu tùy chọn cần hiển thị
  const o = getObj(S.sel);
  if (o) return { o, type: o.t };
  return { o: null, type: S.tool === 'arrowtext' ? 'arrow' : S.tool === 'dim' ? 'line' : S.tool };
}
function curVal(o, type, key) { return o ? o[key] : prefs[type][key]; }
function widthLevel(o, type) {
  if (!o) return prefs[type].wl;
  if (o.wl != null) return o.wl;
  const u = unit(im()); let best = 0, bd = Infinity;
  WIDTHS.forEach((k, i) => { const d = Math.abs(u * k * SIZE_K - o.lw); if (d < bd) { bd = d; best = i; } });
  return best;
}
function renderOpts() {
  setTimeout(() => { try { fitOpts(); } catch {} }, 0);
  const m = im(); if (!m) { opts.innerHTML = ''; return; }
  if (S.crop) {
    opts.innerHTML = `<div class="row"><button class="grip" title="Kéo để dời bảng màu · chạm đúp để về chỗ cũ" aria-label="Dời bảng màu"><i></i><i></i><i></i></button><span class="msg">Kéo các góc để cắt ảnh</span>
      <button class="btn small" data-o="crop-reset">Toàn ảnh</button><button class="btn small" data-o="crop-cancel">Huỷ</button>
      <button class="btn small primary" data-o="crop-ok">Xong</button></div>`;
    return;
  }
  const { o, type } = ctxObj();
  if (!type) { opts.innerHTML = ''; return; }       // không chọn gì → không chiếm chỗ màn hình
  // mũi tên / khung: không hiện thanh màu khi đang vẽ (mặc định đỏ) – chỉ hiện khi chạm chọn một nét đã vẽ
  if (type === 'img') {                              // ảnh chèn: chỉ có nút xoá
    opts.innerHTML = `<div class="row"><button class="grip" title="Kéo để dời bảng màu · chạm đúp để về chỗ cũ" aria-label="Dời bảng màu"><i></i><i></i><i></i></button><button class="ic sm del" data-o="delete" title="Xoá (Delete)">${IC.trash}</button></div>`;
    return;
  }
  if (!WIDE && (type === 'arrow' || type === 'line' || type === 'rect' || type === 'num') && !(o && S.selTap)) { opts.innerHTML = ''; return; }
  let target = S.target;
  if (type === 'rect' && !curVal(o, 'rect', 'filled')) target = 'main';
  // Nam 14/12/2026: chữ của mũi tên kèm chữ → thêm tab "Mũi tên" để đổi màu mũi tên ngay từ ô chữ
  const arw = type === 'text' && o?.att ? getObj(o.att) : null, hasArw = arw?.t === 'arrow';
  if (target === 'arrow' && !hasArw) target = 'main';
  const colorKey = type === 'text' ? (target === 'fill' ? 'bg' : 'color') : (target === 'fill' ? 'fill' : 'color');
  const curColor = target === 'arrow' ? arw.color : curVal(o, type, colorKey);
  // Một hàng gọn: [Chữ|Nền] · màu · (độ dày) · ⋯ · xoá
  let r1 = '';
  if (type === 'rect' && curVal(o, 'rect', 'filled')) r1 += seg([['main', 'Viền'], ['fill', 'Nền']], target);
  if (type === 'text') r1 += seg([['main', 'Chữ'], ['fill', 'Nền'], ...(hasArw ? [['arrow', 'Mũi tên']] : [])], target);
  // mũi tên: bỏ màu trắng (Nam 14/12)
  r1 += COLORS.filter((c) => !(c === '#ffffff' && (type === 'arrow' || target === 'arrow'))).map((c) => `<button class="sw${c === curColor ? ' on' : ''}" data-color="${c}" style="background:${c}"></button>`).join('');
  if (type === 'text' && target === 'fill') r1 += `<button class="sw none${curColor === 'none' ? ' on' : ''}" data-color="none" title="Không nền"></button>`;
  if (type === 'arrow' || type === 'line' || type === 'rect' || type === 'num' || type === 'pen') {
    const wl = widthLevel(o, type);
    r1 += '<span class="vsep"></span>' + [0, 1, 2].map((i) => `<button class="wbtn${i === wl ? ' on' : ''}" data-wl="${i}"><i style="height:${[2, 4, 7][i]}px"></i></button>`).join('');
  }
  if (type === 'pen' && !o) r1 += `<button class="ic sm${S.eraser ? ' on' : ''}" data-o="eraser" title="Tẩy nét bút">${IC.eraser}</button>`;
  if (type === 'line') r1 += `<button class="dashbtn snapbtn${snapOn ? ' on' : ''}" data-o="snap" title="${snapOn ? 'Đang bật bắt điểm – chạm để tắt' : 'Đang tắt bắt điểm – chạm để bật'}"><svg viewBox="0 0 24 24"><rect x="8" y="8" width="8" height="8"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/></svg></button>`;
  if (type === 'line' && !(S.tool === 'dim' && !o)) { const dsh = curVal(o, 'line', 'dash');       // nút hình nét: đứt ⇄ liền
    r1 += `<button class="dashbtn" data-o="dash" title="${dsh ? 'Đang nét đứt – chạm để đổi sang nét liền' : 'Đang nét liền – chạm để đổi sang nét đứt'}"><svg viewBox="0 0 24 24"><path d="M3 12h18"${dsh ? ' stroke-dasharray="4 3"' : ''}/></svg></button>`; }
  if (type === 'text' || type === 'rect') r1 += `<button class="more${S.more ? ' on' : ''}" data-o="more" title="Tuỳ chỉnh thêm">${S.more ? '▾' : '•••'}</button>`;
  if (o) r1 += `<button class="ic sm del" data-o="delete" title="Xoá (Delete)">${IC.trash}</button>`;

  let r2 = '';
  if (S.more && type === 'rect') {
    const filled = curVal(o, 'rect', 'filled');
    r2 += `<button class="tg${filled ? ' on' : ''}" data-o="filled">Tô nền</button>`;
    r2 += `<button class="tg${curVal(o, 'rect', 'rounded') ? ' on' : ''}" data-o="rounded">Bo góc</button>`;
    if (filled) r2 += slider('fillOpacity', 'Đậm', curVal(o, 'rect', 'fillOpacity'));
  }
  if (S.more && type === 'text') {
    const sizeK = o ? o.size / textPx() : prefs.text.sizeK;
    r2 += slider('sizeK', 'Cỡ', sizeK, +(MIN_TPX / TPX).toFixed(2), 3, 0.05, false);
    r2 += `<button class="ic sm" data-o="align" title="Căn lề">${IC.al[curVal(o, 'text', 'align')]}</button>`;
    r2 += slider('bgOpacity', 'Nền', curVal(o, 'text', 'bgOpacity'));
    r2 += slider('textOpacity', 'Chữ', curVal(o, 'text', 'textOpacity'));
  }
  opts.innerHTML = `<div class="row"><button class="grip" title="Kéo để dời bảng màu · chạm đúp để về chỗ cũ" aria-label="Dời bảng màu"><i></i><i></i><i></i></button>${r1}</div>` + (r2 ? `<div class="row r2">${r2}</div>` : '');
}
function seg(items, on) {
  return `<span class="seg">${items.map(([k, l]) => `<button data-target="${k}" class="${k === on ? 'on' : ''}">${l}</button>`).join('')}</span>`;
}
function slider(key, label, v, min = 0, max = 1, step = 0.05, pct = true) {
  return `<label class="sl">${label}<input type="range" data-sl="${key}" min="${min}" max="${max}" step="${step}" value="${v}">
    <output>${pct ? Math.round(v * 100) + '%' : '×' + (+v).toFixed(1)}</output></label>`;
}

// áp một thay đổi lên đối tượng đang chọn + ghi nhớ làm mặc định cho lần sau
function applyProp(fn, opt = {}) {
  const { o, type } = ctxObj(); if (!type || type === 'crop') return;
  const before = opt.before || snap(im());
  fn(prefs[type], null); savePrefs();
  if (o) { fn(null, o);
    if (o.t === 'line' && o.grp) for (const x of grpOf(o)) if (x !== o) Object.assign(x, { color: o.color, lw: o.lw, wl: o.wl, dash: o.dash });
    if (!opt.noUndo) pushUndo(before); }
  if (!opt.noRender) renderOpts();
  draw(); if (editing) placeTA();
}
opts.addEventListener('pointerdown', (e) => {
  if (e.target.closest('.grip') || e.target === opts || e.target.classList.contains('row')) {   // kéo nút ≡ (hoặc viền bảng) để dời bảng màu
    e.preventDefault(); e.stopPropagation();
    const sr = stage.getBoundingClientRect(), orr = opts.getBoundingClientRect();
    const d = { id: e.pointerId, px: e.clientX, py: e.clientY, x: orr.left - sr.left, y: orr.top - sr.top };
    const mv = (ev) => { if (ev.pointerId !== d.id) return; optsPos = { x: d.x + ev.clientX - d.px, y: d.y + ev.clientY - d.py }; fitOpts(); };
    const end = (ev) => { if (ev.pointerId !== d.id) return; window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', end); window.removeEventListener('pointercancel', end);
      try { localStorage.setItem('qnote.optsPos', JSON.stringify(optsPos)); } catch {} };
    window.addEventListener('pointermove', mv); window.addEventListener('pointerup', end); window.addEventListener('pointercancel', end);
    return;
  }
  if (editing && e.target.closest('button')) e.preventDefault();
});
opts.addEventListener('dblclick', (e) => {               // chạm đúp nút ⋮ = về chỗ mặc định
  if (!e.target.closest('.grip')) return;
  optsPos = null; try { localStorage.removeItem('qnote.optsPos'); } catch {} fitOpts();
});
opts.addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return;
  const { o, type } = ctxObj();
  if (b.dataset.target) { S.target = b.dataset.target; renderOpts(); return; }
  if (b.dataset.color) {
    const c = b.dataset.color;
    let target = S.target; if (type === 'rect' && !curVal(o, 'rect', 'filled')) target = 'main';
    const arw = type === 'text' && o?.att ? getObj(o.att) : null;
    if (target === 'arrow' && arw?.t === 'arrow') {          // đổi màu mũi tên của ô chữ, và nhớ làm màu mũi tên mặc định
      if (c === 'none') return;
      const before = snap(im()); arw.color = c; prefs.arrow.color = c; savePrefs(); pushUndo(before); renderOpts(); draw(); return;
    }
    const key = type === 'text' ? (target === 'fill' ? 'bg' : 'color') : (target === 'fill' ? 'fill' : 'color');
    applyProp((p, ob) => { (p || ob)[key] = c; });
    if (type === 'pen') { S.eraser = false; renderOpts(); }
    return;
  }
  if (b.dataset.wl) {
    const i = +b.dataset.wl;
    S.eraser = false;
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
    case 'clear': clearAll(); break;
    case 'eraser': S.eraser = !S.eraser; renderOpts(); break;
    case 'more': S.more = !S.more; renderOpts(); break;
    case 'filled': applyProp((p, ob) => { const t = p || ob; t.filled = !t.filled; }); if (!curVal(getObj(S.sel), 'rect', 'filled')) S.target = 'main'; renderOpts(); break;
    case 'snap': snapOn = !snapOn; try { localStorage.setItem('qnote.snap', snapOn ? '1' : '0'); } catch {} snapMark = null;
      toast(snapOn ? 'Bật bắt điểm: đầu mút, góc, trung điểm, điểm trên nét' : 'Đã tắt bắt điểm'); renderOpts(); draw(); break;
    case 'dash': applyProp((p, ob) => { const t = p || ob; t.dash = !t.dash; }); break;
    case 'rounded': applyProp((p, ob) => { const t = p || ob; t.rounded = !t.rounded; }); break;
    case 'align': {
      const order = ['left', 'center', 'right'];
      const cur = curVal(o, 'text', 'align'), nx = order[(order.indexOf(cur) + 1) % 3];
      applyProp((p, ob) => { (p || ob).align = nx; }); break;
    }
    case 'crop-ok': applyCrop(); break;
    case 'crop-cancel': cancelCrop(); break;
    case 'crop-reset': { const m = im(); Object.assign(S.crop, fullRect(m)); draw(); break; }
  }
});
let slBefore = null;
opts.addEventListener('input', (e) => {
  const el = e.target; if (!el.dataset.sl) return;
  const key = el.dataset.sl, v = +el.value;
  if (!slBefore) slBefore = snap(im());
  el.nextElementSibling.textContent = key === 'sizeK' ? '×' + v.toFixed(1) : Math.round(v * 100) + '%';
  applyProp((p, ob) => {
    if (key === 'sizeK') { if (p) p.sizeK = v; else { const ns = +(textPx() * v).toFixed(2); ob.w = ob.w * ns / ob.size; ob.size = ns; } }
    else (p || ob)[key] = v;
  }, { noUndo: true, noRender: true });
});
opts.addEventListener('change', (e) => {
  if (!e.target.dataset.sl) return;
  if (slBefore) { pushUndo(slBefore); slBefore = null; }
});

function deleteSel() {
  const m = im(), o = getObj(S.sel); if (!o) return;
  if (editing) { editing = null; ta.hidden = true; }
  const before = snap(m);
  if (o.dim) m.objects = m.objects.filter((x) => x.att !== o.id);   // xoá đường dim: xoá luôn số kích thước
  for (const x of m.objects) if (x.att === o.id) delete x.att;   // xoá số / mũi tên: chữ ở lại
  if (o.t === 'line' && o.grp) { const gs = new Set(grpOf(o)); m.objects = m.objects.filter((x) => !gs.has(x)); }   // xoá cả đường ziczac
  else m.objects.splice(m.objects.indexOf(o), 1);
  S.sel = null; pushUndo(before); refresh();
}
function clearAll() {
  const m = im(); if (!m.objects.length) return;
  ask({ title: 'Xoá hết chú thích?', text: 'Ảnh trở về như ban đầu. Có thể bấm Hoàn tác để lấy lại.', ok: 'Xoá hết', danger: true }).then((ok) => { if (!ok) return;
  const before = snap(m); m.objects = []; S.sel = null; pushUndo(before); refresh(); });
}

/* ------------------------------------------------------------------ Thanh trên / dưới */
function setTool(t) {
  finishEdit();
  if (S.crop && t !== 'crop') applyCrop();
  if (t === 'crop') { if (S.crop) applyCrop(); else startCrop(); return; }
  S.tool = (t === 'hand' || S.tool === t) ? null : t;
  if (S.tool === 'text') toast('Chạm vào ảnh để viết chữ · chạm vào số ① để viết ngay sau số');
  if (S.tool === 'pen') toast('Bút vẽ tự do · chọn màu, độ dày; nút tẩy để xoá nét');
  if (S.tool === 'dim') toast('Kéo từ điểm đầu tới điểm cuối · thả ra là gõ số kích thước ở giữa');
  if (S.tool === 'arrowtext') toast('Kéo mũi tên tới chỗ cần chỉ · thả ra là gõ chữ ngay ở đuôi');
  if (S.tool === 'num') toast('Chạm lên ảnh để đánh số 1, 2, 3… · kéo số để dời chỗ');
  S.sel = null; S.eraser = false; S.target = 'main';
  refresh();
}
$('.topbar').addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.tool) { closeMenu(); return setTool(b.dataset.tool); }
  // Điện thoại: 1 nút làm 2 việc để bớt biểu tượng (Nam 08/12/2026)
  //  · Ảnh: chạm 1 lần = mở ảnh, chạm 2 lần = dán ảnh vừa chụp
  //  · Chép: chạm 1 lần = chép ảnh, chạm 2 lần = lưu / tải ảnh xuống
  if (!WIDE && b.dataset.act === 'add') { closeMenu(); finishEdit(); return dualTap(b, () => $('#file2').click(), () => pasteFromClipboard()); }
  if (!WIDE && b.dataset.act === 'copy') { closeMenu(); return dualTap(b, () => copyImage(), () => save()); }
  if (b.dataset.act === 'add') { closeMenu(); finishEdit(); $('#file2').click(); }
  if (b.dataset.act === 'insimg') { closeMenu(); finishEdit(); if (!im()) return toast('Mở ảnh hoặc trang trắng trước đã'); $('#file3').click(); }
  if (b.dataset.act === 'paste') { closeMenu(); finishEdit(); pasteFromClipboard(); }
  if (b.dataset.act === 'back') goHome();
  if (b.dataset.act === 'undo') { closeMenu(); if (S.crop) cancelCrop(); else undo(); }
  if (b.dataset.act === 'send') send();
  if (b.dataset.act === 'save') save();
  if (b.dataset.act === 'copy') copyImage();
  if (b.dataset.act === 'cc') openCC();
});
$('.pager').addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return;
  closeMenu();
  if (b.dataset.act === 'prev') go(-1);
  if (b.dataset.act === 'next') go(1);
});
// chạm 1 lần / chạm 2 lần trên cùng một nút; việc chạm 1 lần chạy sau 280ms (trình duyệt vẫn coi là đang chạm)
let dualT = 0, dualBtn = null;
function dualTap(b, single, double) {
  if (dualBtn === b && dualT) { clearTimeout(dualT); dualT = 0; dualBtn = null; double(); return; }
  clearTimeout(dualT); dualBtn = b;
  dualT = setTimeout(() => { dualT = 0; dualBtn = null; single(); }, 280);
}
const menu = $('#menu');
function closeMenu() { menu.hidden = true; }
menu.addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return;
  closeMenu();
  const k = b.dataset.m;
  if (k === 'share1') shareList([im()]);
  if (k === 'shareAll') shareList(S.images);
  if (k === 'copy') copyImage();
  if (k === 'dl1') downloadList([im()]);
  if (k === 'dlAll') downloadList(S.images);
});
function go(d) {
  if (S.crop) applyCrop(); finishEdit();
  const n = S.images.length; if (n < 2) return;
  showEditor((S.cur + d + n) % n);
}
async function deleteImage() {
  finishEdit();
  const m = im(); if (!m) return;
  if (!await ask({ title: 'Bỏ ảnh này?', text: 'Ảnh và chú thích sẽ bị bỏ khỏi Quicknote. Ảnh gốc trong album của ae không bị ảnh hưởng.', ok: 'Bỏ ảnh', danger: true })) return;
  await removeImages([m.id]);
  if (!S.images.length) return goHome();
  showEditor(Math.min(S.cur, S.images.length - 1));
}

/* ------------------------------------------------------------------ Xuất ảnh */
async function renderExport(m, hd, forceType, maxSide) {
  await ensureImg(m);
  const c = m.crop || fullRect(m);
  let k = 1;
  const MAX_AREA = 16e6;                        // giới hạn canvas an toàn trên iPhone/iPad
  if (c.w * c.h > MAX_AREA) k = Math.sqrt(MAX_AREA / (c.w * c.h));
  if (!hd) k = Math.min(k, (maxSide || 1600) / Math.max(c.w, c.h));
  const cw = Math.max(1, Math.round(c.w * k)), ch = Math.max(1, Math.round(c.h * k));
  const can = document.createElement('canvas'); can.width = cw; can.height = ch;
  const x = can.getContext('2d');
  x.imageSmoothingQuality = 'high';
  x.setTransform(k, 0, 0, k, -c.x * k, -c.y * k);
  if (m.board) { x.fillStyle = '#ffffff'; x.fillRect(c.x, c.y, c.w, c.h); }   // trang vẽ tự do: nền trắng khi xuất ảnh
  x.drawImage(m.img, 0, 0, m.w, m.h);
  syncAtt(m);
  for (const o of m.objects) drawObj(x, o);
  const type = forceType || (hd && /png/.test(m.type) ? 'image/png' : 'image/jpeg');
  const blob = await new Promise((res) => can.toBlob(res, type, hd ? 0.92 : 0.85));
  can.width = can.height = 0;
  return blob;
}
function fileName(m, type) {
  const d = new Date(m.created || Date.now()), z = (n) => String(n).padStart(2, '0');
  const stamp = `${d.getFullYear()}${z(d.getMonth() + 1)}${z(d.getDate())}_${z(d.getHours())}${z(d.getMinutes())}${z(d.getSeconds())}`;
  return `Quicknote_${stamp}.${/png/.test(type || m.out?.type || m.type) ? 'png' : 'jpg'}`;
}
const outKey = (m) => m.version + (S.hd ? 'H' : 'L');
async function exportFile(m) {
  if (!m.cache || m.cache.key !== outKey(m)) {
    const blob = await renderExport(m, S.hd);
    m.cache = { key: outKey(m), file: new File([blob], fileName(m, blob.type), { type: blob.type }) };
  }
  return m.cache.file;
}
const readyFiles = (list) => list.every((m) => m.cache && m.cache.key === outKey(m)) ? list.map((m) => m.cache.file) : null;

// Trong khung xem của Claude không có bảng chia sẻ / tải trực tiếp → dùng quyền "downloads" của trang
const IN_FRAME = (() => { try { return window.top !== window; } catch { return true; } })();
let claudeDl = null;
// window.claude chỉ có sau khi trang chạy xong một lúc → lấy lúc cần, chờ tối đa 4 giây
async function getClaudeDl() {
  if (claudeDl) return claudeDl;
  for (let i = 0; i < 20 && !window.claude?.use; i++) await new Promise((r) => setTimeout(r, 200));
  try { claudeDl = window.claude?.use ? await window.claude.use('downloads') : null; } catch { claudeDl = null; }
  return claudeDl;
}
if (IN_FRAME) setTimeout(getClaudeDl, 500);
const canShare = () => !IN_FRAME && !!navigator.canShare;

// Gửi: iPhone/iPad mở thẳng bảng chia sẻ (Zalo, Messenger…); máy tính chép ảnh để dán vào Zalo PC / Messenger
function send() {
  finishEdit(); if (S.crop) applyCrop();
  if (canShare() && IS_TOUCH) return shareList([im()], $('[data-act=send]'));
  if (IN_FRAME) return downloadList([im()]);
  return copyImage();
}
// Lưu: iPhone/iPad dùng bảng chia sẻ → "Lưu hình ảnh" (web không được ghi thẳng vào album); máy tính tải về
function save() {
  finishEdit(); if (S.crop) applyCrop();
  if (canShare() && IS_TOUCH) { toast('Chọn “Lưu hình ảnh” để lưu vào album'); return shareList([im()], $('[data-act=save]')); }
  if (canPickDir()) return saveToFolder([im()]);
  return downloadList([im()]);
}

/* ------------------------------------------------------------------ Máy tính: lưu thẳng vào một thư mục (Chrome / Edge)
 * Chọn thư mục 1 lần → mỗi lần bấm Lưu / Ctrl+S là ghi ảnh vào đó, không hỏi lại. Cùng một ảnh thì ghi đè bản mới nhất. */
const canPickDir = () => !IN_FRAME && !IS_TOUCH && 'showDirectoryPicker' in window;
async function getDir() { try { return (await DB.all('folders')).find((x) => x.id === '__dir')?.handle || null; } catch { return null; } }
async function pickDir() {
  try {
    const h = await window.showDirectoryPicker({ id: 'quicknote', mode: 'readwrite', startIn: 'pictures' });
    await DB.put('folders', { id: '__dir', handle: h, name: h.name, created: 0, updated: 0 });
    refreshDirLabel(); return h;
  } catch { return null; }                                            // bấm Huỷ
}
let autoSave = (() => { try { return localStorage.getItem('qnote.autosave') === '1'; } catch { return false; } })();
async function saveToFolder(list, silent = false) {
  if (!canPickDir()) { if (!silent) downloadList(list); return; }
  let h = await getDir();
  if (!h) { if (silent) return toast('Chưa chọn thư mục lưu ảnh – bấm Ctrl+S để chọn'); toast('Chọn thư mục để Quicknote lưu ảnh vào (chỉ hỏi 1 lần)'); h = await pickDir(); if (!h) return; }
  try {
    if ((await h.queryPermission({ mode: 'readwrite' })) !== 'granted') {
      let ok = false; try { ok = (await h.requestPermission({ mode: 'readwrite' })) === 'granted'; } catch {}
      if (!ok) { if (silent) return toast('Bấm Ctrl+S một lần để cho phép lưu vào “' + h.name + '”'); return downloadList(list); }
    }
    for (const m of list) {
      const f = await exportFile(m);
      const w = await (await h.getFileHandle(f.name, { create: true })).createWritable();
      await w.write(f); await w.close();
    }
    toast(`Đã lưu vào thư mục “${h.name}”`);
  } catch (e) { toast('Không lưu được vào thư mục – tải về thay nhé'); downloadList(list); }
}
function refreshAutoSave() {
  const t = $('#autoSaveTxt'); if (!t) return;
  t.textContent = autoSave ? 'Đang bật: chụp xong tự lưu vào thư mục' : 'Bật tự lưu ảnh chụp vào thư mục';
  $('#autoSaveBtn').classList.toggle('on', autoSave);
}
async function refreshDirLabel() {
  refreshAutoSave();
  const el = $('#dirTxt'); if (!el) return;
  const h = canPickDir() ? await getDir() : null;
  el.textContent = h ? 'Thư mục lưu ảnh: ' + h.name : 'Chọn thư mục lưu ảnh';
}
const MIC = {
  send: '<svg viewBox="0 0 24 24"><path d="M12 16V4"/><path d="M7 9l5-5 5 5"/><path d="M5 20h14"/></svg>',
  copy: '<svg viewBox="0 0 24 24"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1"/></svg>',
  down: '<svg viewBox="0 0 24 24"><path d="M12 4v12"/><path d="M7 11l5 5 5-5"/><path d="M5 20h14"/></svg>',
};
async function shareList(list, btn) {
  let files = readyFiles(list);
  if (!canShare()) return downloadList(list);
  if (!files) {
    btn?.classList.add('busy');
    try { files = []; for (const m of list) files.push(await exportFile(m)); } finally { btn?.classList.remove('busy'); }
  }
  if (!navigator.canShare({ files })) { toast('Máy không gửi được ảnh – mình tải ảnh về nhé'); return downloadList(list); }
  try { await navigator.share({ files }); }
  catch (e) {
    if (e.name === 'NotAllowedError') toast('Ảnh đã sẵn sàng – chạm Gửi lần nữa');
    else if (e.name !== 'AbortError') toast('Không gửi được: ' + e.message);
  }
}
async function downloadList(list) {
  const files = []; for (const m of list) files.push(await exportFile(m));
  let ok = 0;
  for (const f of files) {
    try {
      if (IN_FRAME) {
        const dl = await getClaudeDl();
        if (!dl) { toast('Khung xem này không cho tải ảnh – mở Quicknote trên trình duyệt nhé'); return; }
        try { await dl.save({ filename: f.name, data: f }); ok++; }
        catch (e) {
          if (e?.code === 'declined') return;
          if (e?.code === 'rate_limited') { toast('Đang có một hộp lưu ảnh mở – xong cái đó rồi bấm lại nhé'); return; }
          if (e?.code === 'host_unavailable') { toast('App Claude này chưa lưu được tệp – mở Quicknote trên trình duyệt nhé'); return; }
          toast('Không tải được ảnh (' + (e?.code || e?.message || 'lỗi') + ')'); return;
        }
      } else {
        const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = f.name;
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(a.href), 4000); ok++;
        await new Promise((r) => setTimeout(r, 250));
      }
    } catch (e) { /* người dùng từ chối */ }
  }
  if (ok) toast(ok > 1 ? `Đã tải ${ok} ảnh` : 'Đã tải ảnh');
}
async function copyImage() {
  finishEdit(); if (S.crop) applyCrop();
  const m = im();
  try {
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': renderExport(m, S.hd, 'image/png') })]);
    toast(IS_TOUCH ? 'Đã chép ảnh – sang Claude Code / Zalo chạm giữ ô chat → Dán' : 'Đã chép ảnh – dán (Ctrl+V) vào Claude Code / Zalo');
  } catch (e) { toast('Trình duyệt không cho chép ảnh, dùng Tải về nhé'); }
}

/* ------------------------------------------------------------------ Gửi sang Claude Code
 * Chọn 1 hoặc vài dự án (kho GitHub) → chép ảnh đã chú thích → mở claude.ai/code với lời nhắn
 * và kho code chọn sẵn. Sang Claude chỉ việc dán ảnh rồi gửi. Không cần mã bí mật nào. */
const CC_DEFAULT = [
  { n: 'Sổ tay online', e: '📒', r: 'nammtcn-lab/so-tay-online' },
  { n: 'Vẽ hiện trạng', e: '📐', r: 'nammtcn-lab/Ve-hien-trang' },
  { n: 'Sổ thu chi', e: '💰', r: 'nammtcn-lab/so-thu-chi' },
  { n: 'Cẩm nang sửa nhà', e: '🏠', r: 'nammtcn-lab/cam-nang-sua-nha' },
  { n: 'Web + Quicknote', e: '🌐', r: 'nammtcn-lab/nammtcn-lab.github.io' },
  { n: 'Nam Wood', e: '🪵', r: 'nammtcn-lab/nammtcn-lab-nam-wood' },
  { n: 'Auto cabinet', e: '🗄️', r: 'nammtcn-lab/Auto-cabinet' },
];
const cc = (() => {
  try { const d = JSON.parse(localStorage.getItem('qnote.cc') || 'null'); if (d && Array.isArray(d.projects)) return d; } catch {}
  return { projects: CC_DEFAULT.slice(), sel: [] };
})();
const saveCC = () => { try { localStorage.setItem('qnote.cc', JSON.stringify(cc)); } catch {} };
let ccEdit = false;
function renderCC() {
  const box = $('#ccProjects');
  box.innerHTML = cc.projects.map((p, i) => `<button class="pj${!ccEdit && cc.sel.includes(p.r) ? ' on' : ''}" data-i="${i}" title="${esc(p.r)}">` +
    `<span class="em">${esc(p.e || '📁')}</span>${esc(p.n)}${ccEdit ? '<span class="rm">✕</span>' : ''}</button>`).join('') +
    (ccEdit ? '<button class="pj add" data-add="1">＋ Thêm dự án</button>' : '');
  $('[data-cc=edit]').textContent = ccEdit ? 'Xong' : 'Sửa danh sách';
  updCC();
}
function openCC() {
  finishEdit(); if (S.crop) applyCrop(); closeMenu();
  ccEdit = false; renderCC(); updCC(); $('#cc').hidden = false;
  if (!IS_TOUCH) setTimeout(() => $('#ccText').focus(), 30);
}
const closeCC = () => { $('#cc').hidden = true; };
// Nút mở Claude là một đường link thật (khung xem của Claude chặn window.open) → cập nhật link mỗi khi gõ / tích
function ccUrl() {
  const note = $('#ccText').value.trim();
  const prompt = (note || 'Xem ảnh chú thích mình dán kèm và làm theo các chỗ đã đánh dấu.') +
    '\n\n(Ảnh chú thích từ Quicknote – mình dán ngay dưới đây.)';
  let url = 'https://claude.ai/code?prompt=' + encodeURIComponent(prompt);
  if (cc.sel.length) url += '&repositories=' + encodeURIComponent(cc.sel.join(','));
  return url;
}
const updCC = () => { $('#ccGo').href = ccUrl(); };
function goCC() {
  const m = im(); if (!m) return;
  // Chép ảnh ngay trong lần chạm; trình duyệt tự mở link ở tab mới
  let copied = true;
  try { navigator.clipboard.write([new ClipboardItem({ 'image/png': renderExport(m, S.hd, 'image/png') })]).catch(() => { copied = false; }); }
  catch { copied = false; }
  setTimeout(() => { $('#ccText').value = ''; closeCC(); }, 0);
  setTimeout(() => toast(copied ? 'Đã chép ảnh – sang Claude chạm giữ ô chat → Dán' : 'Chưa chép được ảnh – bấm nút Chép rồi dán sang Claude'), 300);
}
$('#ccText').addEventListener('input', updCC);
$('#ccGo').addEventListener('click', () => { updCC(); goCC(); });
$('#cc').addEventListener('click', async (e) => {
  if (e.target === $('#cc')) return closeCC();
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.cc === 'close') return closeCC();
  if (b.dataset.cc === 'edit') { ccEdit = !ccEdit; renderCC(); return; }
  if (b.dataset.add) {
    const n = await ask({ title: 'Tên dự án', text: 'Tên ngắn để hiện trên nút, có thể thêm biểu tượng ở đầu, ví dụ: 🧾 Báo giá', input: '', ok: 'Tiếp' });
    if (!n || !n.trim()) return;
    const r = await ask({ title: 'Kho GitHub của dự án', text: 'Dạng tài-khoản/tên-kho, ví dụ: nammtcn-lab/so-thu-chi', input: 'nammtcn-lab/', ok: 'Thêm' });
    if (!r || !/^[\w.-]+\/[\w.-]+$/.test(r.trim())) { if (r) toast('Kho chưa đúng dạng tài-khoản/tên-kho'); return; }
    const mm = n.trim().match(/^(\p{Extended_Pictographic}️?)\s*(.+)$/u);
    cc.projects.push({ n: mm ? mm[2] : n.trim(), e: mm ? mm[1] : '📁', r: r.trim() });
    saveCC(); renderCC(); return;
  }
  const i = b.dataset.i; if (i === undefined) return;
  const p = cc.projects[+i];
  if (ccEdit) { cc.projects.splice(+i, 1); cc.sel = cc.sel.filter((x) => x !== p.r); }
  else cc.sel = cc.sel.includes(p.r) ? cc.sel.filter((x) => x !== p.r) : [...cc.sel, p.r];
  saveCC(); renderCC();
});
$('#ccText').addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); $('#ccGo').click(); } if (e.key === 'Escape') closeCC(); });

/* ------------------------------------------------------------------ Bàn phím (máy tính) */
document.addEventListener('keydown', (e) => {
  if (!im() || $('#editor').hidden) return;
  if (e.target === ta || e.target.isContentEditable || !$('#cc').hidden) return;
  if (editing && !ta.hidden && !e.ctrlKey && !e.metaKey && !e.altKey) {     // đang gõ chữ mà bàn phím chưa vào ô → vẫn gõ vào ô
    if (e.key === 'Escape') { e.preventDefault(); finishEdit(); return; }
    if (e.key.length === 1 || e.key === 'Backspace') {
      e.preventDefault(); ta.focus({ preventScroll: true });
      ta.value = e.key === 'Backspace' ? ta.value.slice(0, -1) : ta.value + e.key;
      ta.dispatchEvent(new Event('input')); return;
    }
  }
  const mod = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
  if (mod && k === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); return; }
  if (mod && k === 'y') { e.preventDefault(); redo(); return; }
  if (mod && k === 's') { e.preventDefault(); save(); return; }
  if (mod && k === 'c') { e.preventDefault(); copyImage(); return; }
  if (mod) return;
  if (k === 'delete' || k === 'backspace') { e.preventDefault(); deleteSel(); return; }
  if (k === 'escape') { closeMenu(); if (S.crop) cancelCrop(); else { S.sel = null; S.tool = null; refresh(); } return; }
  if (k === 'enter' && S.crop) { applyCrop(); return; }
  const map = { p: 'pen', b: 'pen', a: 'arrowtext', g: 'arrowtext', l: 'line', d: 'dim', r: 'rect', t: 'text', n: 'num', h: 'hand', v: 'hand' };
  if (map[k]) setTool(map[k]);
  if (k === '0') fitView();
  if (k === '=' || k === '+') zoomAt(W / 2, H / 2, 1.25);
  if (k === '-') zoomAt(W / 2, H / 2, 0.8);
});

/* ------------------------------------------------------------------ Nhập ảnh: chọn, dán, kéo thả */
$('#file').addEventListener('change', (e) => { addFiles(e.target.files); e.target.value = ''; });
$('#file2').addEventListener('change', (e) => { addFiles(e.target.files, false); e.target.value = ''; });
$('#file3').addEventListener('change', (e) => { const f = e.target.files[0]; e.target.value = ''; insertImage(f).catch(() => toast('Không chèn được ảnh này')); });
document.addEventListener('paste', (e) => {
  if (e.target === ta) return;
  const files = [...(e.clipboardData?.files || [])];
  if (files.length) { e.preventDefault(); addFiles(files); }
});
document.addEventListener('dragover', (e) => { e.preventDefault(); document.body.classList.add('drag'); });
document.addEventListener('dragleave', (e) => { if (!e.relatedTarget) document.body.classList.remove('drag'); });
document.addEventListener('drop', (e) => { e.preventDefault(); document.body.classList.remove('drag'); addFiles(e.dataTransfer.files); });

new ResizeObserver(() => resize()).observe(stage);

/* ------------------------------------------------------------------ Lưu trữ: thư mục + ảnh (IndexedDB)
 * Mỗi ảnh lưu: ảnh gốc, chú thích (sửa tiếp được), ảnh thu nhỏ, ảnh đã xuất (gửi ngay không phải chờ). */
const DB = {
  ok: true, mem: { folders: new Map(), images: new Map() },
  open() {
    return this.p || (this.p = new Promise((res, rej) => {
      let r; try { r = indexedDB.open('qnote', 1); } catch (e) { return rej(e); }
      r.onupgradeneeded = () => {
        const db = r.result;
        db.createObjectStore('folders', { keyPath: 'id' });
        db.createObjectStore('images', { keyPath: 'id' }).createIndex('folder', 'folderId');
      };
      r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
    }).catch((e) => { this.ok = false; return null; }));
  },
  async run(store, mode, fn) {
    const db = await this.open();
    if (!db) return fn(null, this.mem[store]);
    return new Promise((res, rej) => {
      const t = db.transaction(store, mode), st = t.objectStore(store);
      const r = fn(st); let out;
      if (r) r.onsuccess = () => { out = r.result; };
      t.oncomplete = () => res(out); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error);
    });
  },
  all(store) { return this.run(store, 'readonly', (st, mem) => st ? st.getAll() : null).then((v) => v ?? [...this.mem[store].values()]); },
  byFolder(fid) { return this.run('images', 'readonly', (st) => st ? st.index('folder').getAll(fid) : null).then((v) => v ?? [...this.mem.images.values()].filter((x) => x.folderId === fid)); },
  put(store, v) { return this.run(store, 'readwrite', (st, mem) => { if (st) st.put(v); else mem.set(v.id, v); }); },
  del(store, id) { return this.run(store, 'readwrite', (st, mem) => { if (st) st.delete(id); else mem.delete(id); }); },
};
let persistAsked = false;
function askPersist() { if (!persistAsked) { persistAsked = true; navigator.storage?.persist?.().catch(() => {}); } }

const toRecord = (m) => ({ id: m.id, folderId: m.folderId, name: m.name, type: m.type, blob: m.blob, w: m.w, h: m.h, board: !!m.board,
  crop: m.crop, objects: m.objects, created: m.created, updated: m.updated, thumb: m.thumb, out: m.out, outHd: m.outHd });

const pending = new Map();   // id ảnh → hẹn giờ lưu
function scheduleSave(m = im(), delay = 700) {
  if (!m) return;
  clearTimeout(pending.get(m.id));
  pending.set(m.id, setTimeout(() => saveImage(m), delay));
}
async function saveImage(m) {
  clearTimeout(pending.get(m.id)); pending.delete(m.id);
  try {
    const v = m.version;
    m.thumb = await renderExport(m, false, 'image/jpeg', 360);
    const out = await exportFile(m);
    if (v !== m.version) return scheduleSave(m);       // đang sửa tiếp → lưu lần sau
    m.out = out; m.outHd = S.hd; m.updated = Date.now();
    await DB.put('images', toRecord(m));
    if (S.folder && S.folder.id === m.folderId) { S.folder.updated = m.updated; await DB.put('folders', S.folder); }
    askPersist();
  } catch (e) { console.warn('Lưu ảnh lỗi', e); }
}
async function flushSaves() {
  const ids = [...pending.keys()];
  for (const id of ids) { const m = S.images.find((x) => x.id === id); if (m) await saveImage(m); }
}
function schedulePrerender() { for (const m of S.images) if (m.img && (!m.cache || m.cache.key !== outKey(m))) scheduleSave(m); }

function autoName() {
  const d = new Date(), z = (n) => String(n).padStart(2, '0');
  return `Ảnh ${z(d.getDate())}/${z(d.getMonth() + 1)} ${z(d.getHours())}:${z(d.getMinutes())}`;
}
async function createFolder(name) {
  const f = { id: uid(), name, created: Date.now(), updated: Date.now() };
  await DB.put('folders', f); return f;
}
async function openFolderData(f) {
  releaseImgs();
  S.folder = f;
  const recs = await DB.byFolder(f.id);
  recs.sort((a, b) => a.created - b.created);
  S.images = recs.map(memImage); S.cur = -1;
}
async function removeImages(ids) {
  for (const id of ids) {
    const i = S.images.findIndex((m) => m.id === id);
    if (i >= 0) { const m = S.images[i]; clearTimeout(pending.get(id)); pending.delete(id); if (m.img) URL.revokeObjectURL(m.img.src); S.images.splice(i, 1); }
    await DB.del('images', id);
  }
  if (S.folder) { S.folder.updated = Date.now(); await DB.put('folders', S.folder); }
}

/* ------------------------------------------------------------------ Lượt ảnh đang làm (không có thư mục)
 * Chỉ giữ MỘT lượt ảnh gần nhất để lỡ chuyển sang Zalo rồi quay lại không mất. Chọn ảnh mới = lượt mới. */
const SESSION = 'session';
async function newSession() {
  await flushSaves(); releaseImgs();
  const all = await DB.all('images');
  for (const r of all) await DB.del('images', r.id);           // dọn lượt cũ
  S.folder = { id: SESSION, name: 'Ảnh đang làm', created: Date.now(), updated: Date.now() };
  await DB.put('folders', S.folder);
  S.images = []; S.cur = -1;
}
let urls = [];
const freeUrls = () => { urls.forEach((u) => URL.revokeObjectURL(u)); urls = []; };
const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
async function renderHome() {
  freeUrls(); if (typeof checkHash === 'function') try { checkHash(); } catch {}
  const recs = (await DB.all('images')).filter((r) => r.folderId === SESSION).sort((a, b) => a.created - b.created);
  const btn = $('#resume');
  btn.hidden = !recs.length;
  if (!recs.length) return;
  const th = recs.slice(0, 3).map((r) => { if (!r.thumb) return ''; const u = URL.createObjectURL(r.thumb); urls.push(u); return `<i style="background-image:url(${u})"></i>`; }).join('');
  btn.innerHTML = `<span class="rth">${th}</span><span class="rtx"><b>Làm tiếp ảnh đang dở</b><small>${recs.length} ảnh · chú thích vẫn còn nguyên</small></span>
    <svg viewBox="0 0 24 24"><path d="M9 18l6-6-6-6"/></svg>`;
}
$('#resume').addEventListener('click', async () => {
  const f = (await DB.all('folders')).find((x) => x.id === SESSION) || { id: SESSION, name: 'Ảnh đang làm' };
  await openFolderData(f);
  if (S.images.length) { S.tool = null; showEditor(0); } else renderHome();
});

/* ------------------------------------------------------------------ Hộp thoại trong trang (thay confirm / prompt) */
function ask({ title, text = '', input = null, ok = 'Đồng ý', danger = false }) {
  const d = $('#dlg');
  d.innerHTML = `<div class="dbox"><b>${esc(title)}</b>${text ? '<p>' + esc(text) + '</p>' : ''}
    ${input !== null ? `<input type="text" value="${esc(input)}" maxlength="80">` : ''}
    <div class="dact"><button class="btn" data-d="0">Huỷ</button><button class="btn ${danger ? 'danger' : 'primary'}" data-d="1">${esc(ok)}</button></div></div>`;
  d.hidden = false;
  const inp = d.querySelector('input');
  if (inp) setTimeout(() => { inp.focus(); inp.select(); }, 30);
  return new Promise((res) => {
    const done = (v) => { d.hidden = true; d.onclick = null; d.onkeydown = null; res(v); };
    d.onclick = (e) => {
      const b = e.target.closest('[data-d]');
      if (e.target === d) return done(input !== null ? null : false);
      if (!b) return;
      done(b.dataset.d === '1' ? (inp ? inp.value : true) : (inp ? null : false));
    };
    d.onkeydown = (e) => { if (e.key === 'Enter') done(inp ? inp.value : true); if (e.key === 'Escape') done(inp ? null : false); };
  });
}


/* ------------------------------------------------------------------ Dán ảnh từ bảng tạm
 * iPhone: Ảnh → Chia sẻ → "Sao chép ảnh" (hoặc Phím tắt "Quicknote") → mở Quicknote → Dán ảnh. */
async function pasteFromClipboard() {
  try {
    if (!navigator.clipboard?.read) throw new Error('no clipboard.read');
    const items = await navigator.clipboard.read();
    const files = [];
    for (const it of items) {
      const t = it.types.find((x) => x.startsWith('image/'));
      if (t) { const b = await it.getType(t); files.push(new File([b], 'anh-dan.' + (t.split('/')[1] || 'png'), { type: t })); }
    }
    if (!files.length) return toast('Bảng tạm chưa có ảnh – trong Ảnh bấm Chia sẻ → Sao chép ảnh');
    if (location.hash === '#dan') history.replaceState(null, '', location.pathname);
    $('#pasteBig').hidden = true; $('#pasteNew').hidden = true;
    addFiles(files);
  } catch (e) {
    if (IS_TOUCH) openPasteBox();
    else toast('Trình duyệt không cho đọc bảng tạm – bấm Ctrl + V để dán');
  }
}
// Dự phòng: trình duyệt không cho đọc bộ nhớ tạm → ô để dán tay bằng menu “Dán” của iPhone / iPad
const pasteBox = $('#pasteBox'), pbArea = $('#pbArea');
function openPasteBox() {
  pbArea.innerHTML = ''; pasteBox.hidden = false;
  try { pbArea.focus({ preventScroll: true }); } catch {}
}
function closePasteBox() { pasteBox.hidden = true; pbArea.innerHTML = ''; pbArea.blur(); }
async function pastedImages(dt) {
  let files = [...(dt?.files || [])].filter(isImg);
  if (!files.length) for (const it of dt?.items || []) if (it.kind === 'file' && it.type.startsWith('image/')) { const f = it.getAsFile(); if (f) files.push(f); }
  return files;
}
pbArea.addEventListener('paste', async (e) => {
  e.stopPropagation();
  const files = await pastedImages(e.clipboardData);
  if (files.length) {
    e.preventDefault(); closePasteBox();
    if (location.hash === '#dan') history.replaceState(null, '', location.pathname);
    $('#pasteBig').hidden = true; $('#pasteNew').hidden = true;
    addFiles(files); return;
  }
  // một số máy dán ảnh dưới dạng <img> → lấy lại ảnh từ đó
  setTimeout(async () => {
    const img = pbArea.querySelector('img');
    if (img?.src) {
      try { const b = await (await fetch(img.src)).blob(); closePasteBox(); addFiles([new File([b], 'anh-dan.png', { type: b.type || 'image/png' })]); return; } catch {}
    }
    pbArea.innerHTML = ''; toast('Bộ nhớ tạm chưa có ảnh – chụp lại rồi dán nhé');
  }, 60);
});
pbArea.addEventListener('input', () => { if (!pbArea.querySelector('img')) pbArea.textContent = ''; });
pasteBox.addEventListener('click', (e) => { if (e.target === pasteBox || e.target.closest('[data-pb=close]')) closePasteBox(); });
$('#pasteBtn').addEventListener('click', pasteFromClipboard);
$('#boardBtn').addEventListener('click', () => openBoard());
$('#pasteNew').addEventListener('click', pasteFromClipboard);
// iPhone / iPad: phím tắt chụp → chép ảnh → mở lại Safari (không mở tab mới) → Quicknote hiện nút dán ngay
let pasteNewT = 0;
if (IS_TOUCH && !IN_FRAME) document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return;
  if (S.screen === 'home') { $('#pasteBig').hidden = false; return; }
  if (S.screen === 'editor' && !editing) {
    $('#pasteNew').hidden = false;               // giữ nút tới khi dán hoặc bắt đầu vẽ
  }
});
$('#pasteBig').addEventListener('click', pasteFromClipboard);
// Mở từ icon màn hình chính (chế độ app) → luôn hiện nút Dán to, vì phím tắt đã chép ảnh sẵn
const STANDALONE = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const checkHash = () => { $('#pasteBig').hidden = !(location.hash === '#dan' || STANDALONE); };
window.addEventListener('hashchange', () => { checkHash(); if (location.hash === '#dan' && S.screen !== 'home') goHome(); });
checkHash();

$('#copyLink')?.addEventListener('click', async () => {
  try { await navigator.clipboard.writeText('https://www.hocnghenoithat.vn/qnote/#dan'); toast('Đã chép link – dán vào ô URL của Phím tắt'); }
  catch { toast('Chạm giữ vào đường link để chép nhé'); }
});

/* ------------------------------------------------------------------ ⓘ Giới thiệu · Hướng dẫn */
const about = $('#about');
$('#infoBtn').addEventListener('click', () => { about.hidden = false; });
$('#aboutX').addEventListener('click', () => { about.hidden = true; });
about.querySelector('.about-tabs').addEventListener('click', (e) => {
  const b = e.target.closest('[data-tab]'); if (!b) return;
  about.querySelectorAll('.atab').forEach((x) => x.classList.toggle('on', x === b));
  about.querySelectorAll('[data-pane]').forEach((p) => { p.hidden = p.dataset.pane !== b.dataset.tab; });
  about.querySelector('.about-body').scrollTop = 0;
});
$('#coffeeBtn').addEventListener('click', () => {
  const c = $('#coffee'); c.hidden = !c.hidden;
  $('#coffeeBtn').classList.toggle('on', !c.hidden); $('#coffeeArr').textContent = c.hidden ? '▾' : '▴';
});
$('#copyAcc').addEventListener('click', async () => {
  try { await navigator.clipboard.writeText('10988504858'); toast('Đã chép số tài khoản 10988504858 (MB Bank)'); }
  catch { toast('Số tài khoản: 10988504858 – MB Bank – NGUYEN THANH NAM'); }
});

about.addEventListener('click', async (e) => {
  if (!e.target.closest('#cpLink')) return;
  try { await navigator.clipboard.writeText('https://www.hocnghenoithat.vn/qnote/#dan'); toast('Đã chép link – dán vào ô URL của Phím tắt'); }
  catch { toast('Chạm giữ vào đường link để chép nhé'); }
});

/* ------------------------------------------------------------------ Máy tính: chụp màn hình & tự mở ảnh vừa chụp
 * Web không đăng ký được phím tắt toàn máy → dùng phím chụp của Windows / Mac (ảnh vào bộ nhớ tạm)
 * + phím mở app Quicknote đã cài; Quicknote mở lên / được chọn lại là tự đọc ảnh mới trong bộ nhớ tạm. */
async function captureScreen() {
  if (!navigator.mediaDevices?.getDisplayMedia) return toast('Trình duyệt này chưa chụp màn hình được – dùng Win + Shift + S rồi Ctrl + V');
  let stream;
  try { stream = await navigator.mediaDevices.getDisplayMedia({ video: { displaySurface: 'monitor' }, audio: false }); }
  catch { return; }                                                    // bấm Huỷ
  try {
    const v = document.createElement('video'); v.srcObject = stream; v.muted = true; v.playsInline = true;
    await v.play(); await new Promise((r) => setTimeout(r, 350));       // đợi khung hình đầu
    const c = document.createElement('canvas'); c.width = v.videoWidth; c.height = v.videoHeight;
    c.getContext('2d').drawImage(v, 0, 0);
    const blob = await new Promise((r) => c.toBlob(r, 'image/png'));
    stream.getTracks().forEach((t) => t.stop());
    if (blob) { await addFiles([new File([blob], 'chup-man-hinh.png', { type: 'image/png' })], S.screen === 'home'); setTimeout(() => { if (S.screen === 'editor' && !S.crop) { startCrop(); S.pendingAuto = autoSave; toast(autoSave ? 'Kéo các góc lấy vùng → Enter là lưu luôn vào thư mục' : 'Kéo các góc để lấy vùng cần chụp → Xong (Enter)'); } }, 250); }
  } catch (e) { stream?.getTracks().forEach((t) => t.stop()); toast('Không chụp được màn hình'); }
}
$('#capBtn')?.addEventListener('click', captureScreen);
$('#dirBtn')?.addEventListener('click', async () => { if (!canPickDir()) return toast('Trình duyệt này chưa chọn được thư mục – dùng Chrome hoặc Edge'); const h = await pickDir(); if (h) toast(`Từ giờ bấm Lưu (Ctrl+S) là ảnh vào “${h.name}”`); });
setTimeout(refreshDirLabel, 300);
$('#autoSaveBtn')?.addEventListener('click', async () => {
  if (!canPickDir()) return toast('Trình duyệt này chưa lưu thẳng vào thư mục được – dùng Chrome hoặc Edge');
  if (!autoSave && !(await getDir())) { const h = await pickDir(); if (!h) return; }
  autoSave = !autoSave; try { localStorage.setItem('qnote.autosave', autoSave ? '1' : '0'); } catch {}
  refreshAutoSave(); toast(autoSave ? 'Đã bật: ảnh chụp mở ra là tự lưu vào thư mục, không cần sửa gì' : 'Đã tắt tự lưu');
});

let lastClip = (() => { try { return localStorage.getItem('qnote.clip') || ''; } catch { return ''; } })();
async function clipPermission() {
  try { return (await navigator.permissions.query({ name: 'clipboard-read' })).state; } catch { return 'unknown'; }
}
async function readClipImage() {
  const items = await navigator.clipboard.read();
  for (const it of items) {
    const t = it.types.find((x) => x.startsWith('image/'));
    if (t) return it.getType(t);
  }
  return null;
}
async function clipSig(b) {
  const head = new Uint8Array(await b.slice(0, 4096).arrayBuffer());
  let hsh = 0; for (let i = 0; i < head.length; i += 7) hsh = (hsh * 31 + head[i]) | 0;
  return b.size + ':' + hsh;
}
let clipBusy = false;
async function autoClip(force) {
  if (IS_TOUCH || clipBusy || document.visibilityState !== 'visible') return;
  if (!force && await clipPermission() !== 'granted') return;
  clipBusy = true;
  try {
    const b = await readClipImage(); if (!b) return;
    const sig = await clipSig(b);
    if (sig === lastClip) return;                                      // ảnh này mở rồi
    lastClip = sig; try { localStorage.setItem('qnote.clip', sig); } catch {}
    const f = new File([b], 'anh-vua-chup.png', { type: b.type });
    if (S.screen === 'home') await addFiles([f], true);
    else if (S.screen === 'editor') { await addFiles([f], false); toast('Đã thêm ảnh vừa chụp'); }
    if (autoSave) saveToFolder([im()], true);                           // bật Tự lưu: ảnh vừa chụp vào thẳng thư mục
  } catch {} finally { clipBusy = false; }
}
async function refreshAutoBtn() {
  const st = await clipPermission();
  const t = $('#autoTxt'); if (!t) return;
  t.textContent = st === 'granted' ? 'Đã bật tự mở ảnh vừa chụp' : 'Bật tự mở ảnh vừa chụp';
  $('#autoBtn').classList.toggle('on', st === 'granted');
}
$('#autoBtn')?.addEventListener('click', async () => {
  try {
    const b = await readClipImage();                                   // lần đầu: trình duyệt hỏi quyền
    await refreshAutoBtn();
    if (b) { lastClip = ''; autoClip(true); }
    else toast('Đã bật. Chụp bằng Win + Shift + S rồi mở lại Quicknote là ảnh tự hiện');
  } catch { toast('Trình duyệt không cho đọc bộ nhớ tạm – dùng Ctrl + V để dán'); }
});
if (!IS_TOUCH) {
  window.addEventListener('focus', () => setTimeout(() => autoClip(false), 150));
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') setTimeout(() => autoClip(false), 150); });
  setTimeout(() => { refreshAutoBtn(); autoClip(false); }, 400);
}
// (đã bỏ chụp màn hình trong Quicknote – Nam 09/12/2026: không dùng được; chụp bằng ⌘/Win + Shift + S của Windows)

/* ------------------------------------------------------------------ Nhập chữ bằng giọng nói (iPad / máy tính)
 * Nút micro ngay dưới ô chữ đang gõ. Dùng nhận dạng giọng nói của trình duyệt (Chrome, Edge, Safari), tiếng Việt. */
const micBtn = $('#micBtn');
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
let recog = null, micTouch = 0, micBase = '';
function placeMic(x, y) {
  if (!WIDE || !editing) { micBtn.hidden = true; return; }
  micBtn.hidden = false;
  const sr = stage.getBoundingClientRect();
  micBtn.style.left = clamp(x, 8, sr.width - 120) + 'px';
  micBtn.style.top = clamp(y, 8, sr.height - 52) + 'px';
}
function stopMic() {
  if (!recog) return;
  const r = recog; recog = null;
  try { r.stop(); } catch {}
  micBtn.classList.remove('on'); micBtn.querySelector('span').textContent = 'Nói';
}
function startMic() {
  if (!SR) { toast('Trình duyệt này chưa nhận giọng nói – dùng nút micro trên bàn phím (iPad) hoặc Chrome / Edge'); return; }
  const o = getObj(editing?.id); if (!o) return;
  micBase = ta.value;
  const r = new SR();
  r.lang = window.QN_LANG === 'en' ? (navigator.language && !/^vi/i.test(navigator.language) ? navigator.language : 'en-US') : 'vi-VN'; r.interimResults = true; r.continuous = true;
  r.onresult = (ev) => {
    let txt = '';
    for (let i = 0; i < ev.results.length; i++) txt += ev.results[i][0].transcript;
    txt = txt.trim();
    const sep = micBase && !/\s$/.test(micBase) ? ' ' : '';
    const val = micBase + (txt ? sep + txt.charAt(0).toUpperCase() + txt.slice(1) : '');
    ta.value = val;
    const ob = getObj(editing?.id); if (ob) { ob.text = val; draw(); }
  };
  r.onerror = (ev) => {
    if (ev.error === 'not-allowed' || ev.error === 'service-not-allowed') toast('Chưa cho phép dùng micro – bấm biểu tượng ổ khoá trên thanh địa chỉ để cho phép');
    else if (ev.error !== 'no-speech' && ev.error !== 'aborted') toast('Không nghe được (' + ev.error + ')');
  };
  r.onend = () => { if (recog === r) { recog = null; micBtn.classList.remove('on'); micBtn.querySelector('span').textContent = 'Nói'; } };
  try { r.start(); } catch { return; }
  recog = r;
  micBtn.classList.add('on'); micBtn.querySelector('span').textContent = 'Đang nghe… chạm để dừng';
}
['pointerdown', 'mousedown', 'touchstart'].forEach((t) => micBtn.addEventListener(t, (e) => { micTouch = Date.now(); e.preventDefault(); }, { passive: false }));
micBtn.addEventListener('click', () => {
  micTouch = Date.now();
  if (recog) stopMic(); else startMic();
  if (editing) ta.focus({ preventScroll: true });
});

/* ------------------------------------------------------------------ Donate cho tác giả (Nam 09/12/2026) */
// Mã VietQR (MB Bank) điền sẵn số tiền + lời nhắn, tự tạo ngay trên máy – giống coicad.
const DN = { bin: '970422', acc: '10988504858', msg: 'Goodjob man' };
function dnCrc16(str) {
  let c = 0xFFFF;
  for (const ch of new TextEncoder().encode(str)) { c ^= ch << 8; for (let i = 0; i < 8; i++) c = c & 0x8000 ? ((c << 1) ^ 0x1021) & 0xFFFF : (c << 1) & 0xFFFF; }
  return c.toString(16).toUpperCase().padStart(4, '0');
}
const dnTlv = (id, v) => id + String(v.length).padStart(2, '0') + v;
function vietQr(amount) {
  const acct = dnTlv('00', 'A000000727') + dnTlv('01', dnTlv('00', DN.bin) + dnTlv('01', DN.acc)) + dnTlv('02', 'QRIBFTTA');
  const body = dnTlv('00', '01') + dnTlv('01', '12') + dnTlv('38', acct) + dnTlv('53', '704') + dnTlv('54', String(amount)) + dnTlv('58', 'VN') + dnTlv('62', dnTlv('08', DN.msg)) + '6304';
  return body + dnCrc16(body);
}
async function drawDonateQr(amount) {
  $('#dnAmt').textContent = amount.toLocaleString('vi-VN') + ' đ';
  const { default: qrcode } = await import('./qrcode.mjs');
  const q = qrcode(0, 'M'); q.addData(vietQr(amount)); q.make();
  const cv = $('#dnQr'), n = q.getModuleCount(), px = Math.floor(186 * 2 / n), size = px * n;
  cv.width = cv.height = size;
  const g = cv.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, size, size); g.fillStyle = '#16202c';
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) g.fillRect(c * px, r * px, px, px);
}
$('#donateBtn').onclick = () => { $('#donate').hidden = false; drawDonateQr(+$('#dnAmts .on').dataset.amt); };
$('#dnX').onclick = () => { $('#donate').hidden = true; };
$('#donate').addEventListener('click', (e) => { if (e.target.id === 'donate') $('#donate').hidden = true; });
addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('#donate').hidden) $('#donate').hidden = true; });
$('#dnAmts').addEventListener('click', (e) => {
  const b = e.target.closest('[data-amt]'); if (!b) return;
  for (const x of $('#dnAmts').children) x.classList.toggle('on', x === b);
  drawDonateQr(+b.dataset.amt);
});
$('#dnCopy').onclick = () => { navigator.clipboard?.writeText(DN.acc); toast('Đã chép số tài khoản ' + DN.acc + ' (MB Bank)'); };

/* ------------------------------------------------------------------ Thông báo */
let toastT = 0;
function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.hidden = false;
  clearTimeout(toastT); toastT = setTimeout(() => { t.hidden = true; }, 2600);
}

/* ------------------------------------------------------------------ Khởi động */
// Mở Quicknote là vào thẳng trang trắng để vẽ (Nam 08/12/2026); phím tắt chụp (#dan) thì hiện sẵn nút Dán.
// Chống sập lặp lại: nếu lần mở trước chưa xong (trình duyệt sập) thì lần này dừng ở màn hình đầu, không mở lượt cũ.
(() => {
  let crashed = false; try { crashed = localStorage.getItem('qnote.boot') === '1'; localStorage.setItem('qnote.boot', '1'); } catch {}
  const done = () => setTimeout(() => { try { localStorage.removeItem('qnote.boot'); } catch {} }, 5000);
  if (crashed) { renderHome(); toast('Lần trước Quicknote bị đóng giữa chừng – mở màn hình đầu cho an toàn'); done(); return; }
  openBoard().then(() => { if (location.hash === '#dan' || STANDALONE) $('#pasteNew').hidden = false; })
    .catch(() => { show('home'); renderHome(); }).finally(done);
})();
if ('serviceWorker' in navigator && location.protocol === 'https:') {
  const hadSW = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register('./sw.js').then((r) => r.update()).catch(() => {});
  let needReload = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadSW) return;                                   // lần cài đầu tiên: không cần tải lại
    if (S.screen === 'home') location.reload(); else needReload = true;
  });
  document.addEventListener('visibilitychange', () => {   // mở lại app → kiểm tra bản mới
    if (document.visibilityState === 'visible') navigator.serviceWorker.getRegistration().then((r) => r && r.update()).catch(() => {});
  });
  window.__reloadIfNeeded = () => { if (needReload) location.reload(); };
}
window.NAM = { S, prefs, renderExport, DB, handles, hitHandle, getObj, toScr }; // để kiểm thử
