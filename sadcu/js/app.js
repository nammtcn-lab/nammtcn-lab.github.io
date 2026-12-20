// SADCU · app vẽ CAD 2D bằng ngón tay, bút, chuột.
import * as G from './hinh.js';
import { readDxf, writeDxf, decodeDxf, LTYPES } from './dxf.js';
import { ACI } from './bang-ma.js';
import { LIB, ITEM, blkKids, ngachLocal, setBlockSource, userItem, KH_DEF, scaleEnt, setGeo, ctR } from './thu-vien.js';
import { canBool, boolOp, clipRings, unionAll, overlapArea } from './khoi.js';
import { HATCH_NAMES, hatchName, hatchScale, patLines, patLinesAt, patSize, ringOf, bestOrigin, canAlign, MAPS, MAP_NAMES, isMap, addMap, patBase, tileOf } from './hatch.js';
import { flatSegs, segsLen, findFace, ringArea, ringCentroid, inRing } from './dien-tich.js';
import { KY_HIEU } from './ky-hieu.js';
import { ST_KINDS, ST_DEF, stFull, stCalc, stSum, stAnchors, stToW, stToL, stLocal, stPack, fx, ST_OP } from './thang.js';

const { add, sub, mul, dot, crs, len, dist, norm, perp, mid, ang, dir, rotP } = G;
const $ = (id) => document.getElementById(id);
const cv = $('cv'), cx = cv.getContext('2d');
let W = 0, H = 0, DPR = 1;

// localStorage có thể bị chặn (khung artifact, chế độ riêng tư)
const LS = (() => { try { localStorage.setItem('sadcu-t', '1'); localStorage.removeItem('sadcu-t'); return localStorage; } catch { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; } })();

// ================= TRẠNG THÁI =================
const DEF_SET = { bg: 'den', end: 'tick', tdir: 'al', exo: 50, step: 100, grid: 10, rstep: 15, txt: 3.5, osnap: ['end', 'mid', 'cen', 'int', 'per'], kp: 'auto', kpm: 'an', cl: 'on', rep: 'on', barb: 'auto', tbo: 'auto', bsort: 'on', dkd: 'ep', dr1: 500, drg: 280, dch: 100, dtp: 'xa', sc: 50, snap: true, ortho: true, v: 4 };
const SET = Object.assign({}, DEF_SET, JSON.parse(LS.getItem('sadcu-set') || '{}'));
if (!(SET.v >= 2)) { SET.exo = 50; SET.txt = 3.5; SET.v = 2; }
if (!(SET.v >= 3)) { SET.ortho = true; SET.v = 3; } // mặc định khoá phương X, Y
if (!(SET.v >= 4)) { SET.step = 100; SET.v = 4; } // dim cách vật theo nấc 10cm
const KHUNG = Object.assign({ ct: '', ten: '', nv: '', so: '' }, JSON.parse(LS.getItem('sadcu-khung') || '{}'));
const SCALES = [10, 20, 25, 30, 50, 75, 100];
const DEF_LAYERS = () => ({
  '0': { c: 7, on: true, lw: 0 },
  'NOI-THAT': { c: 7, on: true, lw: 0.18 },
  'TUONG': { c: 7, on: true, lw: 0.35 },
  'DIM': { c: 4, on: true, lw: 0.13 },
  'CHU': { c: 2, on: true, lw: 0.13 },
});
const WALL_IN = 'TUONG-XAY-MOI'; // layer tường trong nhà (chip "Tường trong nhà" của lệnh W)
const isWallL = (L) => L === 'TUONG' || L === WALL_IN;
const AUTO = { blk: 'NOI-THAT', ann: 'CHU', line: 'NOI-THAT', rect: 'NOI-THAT', circle: 'NOI-THAT', wall: 'TUONG', dim: 'DIM', text: 'CHU', leader: 'CHU' };
let doc = { ents: [], layers: DEF_LAYERS() };
// block của Nam: lưu trong bản vẽ (doc.blocks) và trong thư viện "Của tôi" trên máy
let USERLIB = {}; try { USERLIB = JSON.parse(localStorage.getItem('sadcu-lib-user') || '{}') || {}; } catch { USERLIB = {}; }
const saveUserLib = () => { try { localStorage.setItem('sadcu-lib-user', JSON.stringify(USERLIB)); } catch { toast('Bộ nhớ máy đầy, chưa lưu được thư viện'); } };
setBlockSource((k) => (doc.blocks && doc.blocks[k]) || USERLIB[k] || null);
let nid = 1;
const view = { cx: 0, cy: 0, z: 0.25 };
let sel = new Set();
let tool = null;
let ruSel = null, ruDrag = null; // ruSel: số thứ tự đường đang chọn; ruDrag: {i, o, d, off, ch} đang kéo
let lastPT = 'mouse';
let dirty = true;

try {
  const s = JSON.parse(LS.getItem('sadcu-doc') || 'null');
  if (s && Array.isArray(s.ents)) { doc = s; for (const e of doc.ents) nid = Math.max(nid, (e.id || 0) + 1); for (const [k, v] of Object.entries(DEF_LAYERS())) if (!doc.layers[k]) doc.layers[k] = v; hatchLayer(); }
  const v = JSON.parse(LS.getItem('sadcu-view') || 'null'); if (v) Object.assign(view, v);
} catch { /* bản lưu hỏng: bắt đầu mới */ }

const saveSet = () => LS.setItem('sadcu-set', JSON.stringify(SET));
let saveT = 0, saveFail = false, savedSig = null;
// lưu chậm 400 ms cho đỡ ghi liên tục; now = ghi ngay (Khoá / Mở khoá: Nam báo 13/12/2026 khoá xong tải lại trang là mất khoá)
function saveDoc(now) {
  clearTimeout(saveT); saveT = 0;
  const go = () => {
    saveT = 0;
    // chỉ zoom, kéo màn hình (bản vẽ không đổi): chỉ lưu khung nhìn. File 763 nghìn nét mà mỗi lần lăn zoom lại chép cả bản vẽ thì đứng máy gần 1 giây
    const sig = BE ? null : docV() + '|' + JSON.stringify({ ...doc, ents: 0 });
    try { if (!sig || sig !== savedSig) { savedSig = null; LS.setItem('sadcu-doc', BE ? BE.before : JSON.stringify(doc)); savedSig = sig; } LS.setItem('sadcu-view', JSON.stringify(view)); }
    catch { saveFail = true; savedSig = sig; toast('Bản vẽ lớn quá, máy không tự lưu được. Nhớ Lưu DXF nhé'); } // lưu hỏng thì cũng thôi thử lại khi bản vẽ chưa đổi
  };
  if (now) go(); else saveT = setTimeout(go, 400);
}
// đóng tab, tải lại trang, chuyển app khi còn bản lưu đang chờ: ghi luôn
addEventListener('pagehide', () => { if (saveT) saveDoc(true); });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && saveT) saveDoc(true); });
const redraw = () => { dirty = true; };

// ---------- lịch sử ----------
const hist = [], fut = [];
function snapshot() { dimPre = { doc, m: new Map(doc.ents.map((e) => [e.id, e])) }; hist.push(JSON.stringify(doc)); if (hist.length > 80) hist.shift(); fut.length = 0; }
function undo() {
  if (tool && tool.undoStep && tool.undoStep()) { redraw(); return; }
  if (!hist.length) return toast('Hết bước hoàn tác');
  fut.push(JSON.stringify(doc)); doc = JSON.parse(hist.pop()); sel.clear(); cache = new WeakMap(); afterChange();
}
function redo() { if (!fut.length) return; hist.push(JSON.stringify(doc)); doc = JSON.parse(fut.pop()); sel.clear(); afterChange(); }
// ---------- dim liên kết: chân dim nằm đúng điểm bắt (đầu mút, trung điểm, tâm, góc block…) của một hình thì hình đổi, dim chạy theo ----------
let dimPre = null; // ảnh chụp lần trước: doc nào, id → hình
const FOLLOW_ON = ['end', 'mid', 'cen'];
function dimFollow() {
  const pre = dimPre; dimPre = { doc, m: new Map(doc.ents.map((e) => [e.id, e])) };
  if (!pre || pre.doc !== doc) return; // mở file, hoàn tác: không kéo dim
  const changed = [];
  for (const e of doc.ents) { const o = pre.m.get(e.id); if (o && o !== e && e.t !== 'dim' && e.t !== 'text') changed.push([o, e]); }
  if (!changed.length) return;
  let dims = doc.ents.filter((d) => d.t === 'dim' && pre.m.get(d.id) === d); if (!dims.length) return;
  const TOL = 0.05;
  for (const d of dims) if (d.k === 'rad' || d.k === 'dia') { const n = radFollow(d, changed, TOL); if (n) replaceEnt(d, n); }
  dims = dims.filter((d) => d.k !== 'rad' && d.k !== 'dia'); if (!dims.length) return;
  const feet = dims.flatMap((d) => dimPtKeys(d).map((k) => d[k]));
  const maps = changed.filter(([o]) => { const bb = info(o).bb; return feet.some((p) => p[0] >= bb[0] - TOL && p[0] <= bb[2] + TOL && p[1] >= bb[1] - TOL && p[1] <= bb[3] + TOL); }).map(([o, e]) => { let a = [], b = []; entSnapPts(o, a, FOLLOW_ON); entSnapPts(e, b, FOLLOW_ON); if (!(a.length === b.length && a.every((x, i) => x.k === b[i].k)) && isStair(o) && isStair(e)) { a = stAnchors(o).map((p) => ({ p, k: 'end' })); b = stAnchors(e).map((p) => ({ p, k: 'end' })); } /* thang chia lại bậc: theo điểm mốc cố định */ return a.length === b.length && a.every((x, i) => x.k === b[i].k) ? { a, b, bb: info(o).bb } : null; }).filter(Boolean);
  if (!maps.length) return;
  const to = (p) => { // điểm cũ p nằm đúng điểm bắt nào của hình đã đổi thì trả về điểm mới tương ứng
    for (const M of maps) {
      if (p[0] < M.bb[0] - TOL || p[0] > M.bb[2] + TOL || p[1] < M.bb[1] - TOL || p[1] > M.bb[3] + TOL) continue;
      let hit = null; for (let i = 0; i < M.a.length; i++) if (dist(M.a[i].p, p) < TOL) { hit = M.b[i].p; if (dist(hit, p) > 1e-9) break; }
      if (hit) return hit;
    }
    return null;
  };
  for (const d of dims) {
    if (d.k === 'ang') { // dim góc: nét đổi thì cung theo góc mới, số đổi
      const m = {}; let any = false; for (const k of DIM_PTS.ang) { const p = to(d[k]); if (p && dist(p, d[k]) > 1e-9) { m[k] = [p[0], p[1]]; any = true; } }
      if (any) replaceEnt(d, angRefit(d, { ...d, ...m }));
      continue;
    }
    const n1 = to(d.p1), n2 = to(d.p2); if (!n1 && !n2) continue;
    const n = dimFeet(d, n1 || d.p1, n2 || d.p2); if (n) replaceEnt(d, n);
  }
}
// dim bán kính: cung, đường tròn (cả góc bo polyline, đồ trong block) có tâm và R đúng như dim mà đổi thì dim đổi theo
function radFollow(d, changed, TOL) {
  for (const [o, e] of changed) {
    const bb = info(o).bb; if (d.c[0] + d.r < bb[0] - TOL || d.c[0] - d.r > bb[2] + TOL || d.c[1] + d.r < bb[1] - TOL || d.c[1] - d.r > bb[3] + TOL) continue;
    const so = info(o).segs, i = so.findIndex((g) => (g.k === 'C' || g.k === 'A') && dist(g.c, d.c) < TOL && Math.abs(g.r - d.r) < TOL); if (i < 0) continue;
    const se = info(e).segs, g = se.length === so.length && se[i].k === so[i].k ? se[i] : null; if (!g) return null;
    if (dist(g.c, d.c) < 1e-9 && Math.abs(g.r - d.r) < 1e-9) return null;
    const v = sub(d.q, d.c), L = len(v), u = L > 1e-9 ? mul(v, 1 / L) : [1, 0];
    const nl = L > d.r ? g.r + (L - d.r) : L * g.r / (d.r || 1); // chữ ngoài cung: giữ khoảng cách tới cung; chữ trong: giữ tỷ lệ
    return { ...d, c: [g.c[0], g.c[1]], r: g.r, q: add(g.c, mul(u, nl)) };
  }
  return null;
}
// dim d có chân mới p1, p2 → dim mới (null nếu chân không đổi). Dùng chung cho dim liên kết và Stretch
function dimFeet(d, p1, p2) {
  if (dist(p1, d.p1) < 1e-9 && dist(p2, d.p2) < 1e-9) return null;
  const n = { ...d, p1: [p1[0], p1[1]], p2: [p2[0], p2[1]] };
  const an = d.an || 0, u = dir(an), v = sub(d.p2, d.p1), w = sub(p2, p1);
  const d1 = sub(p1, d.p1), d2 = sub(p2, d.p2);
  if (dist(d1, d2) < 1e-6) n.q = add(d.q, d1); // cả hai chân cùng dời: đường dim dời theo
  else if (len(v) > 1e-6 && len(w) > 1e-6 && Math.abs(crs(u, v)) / len(v) < 1e-6) { // dim xiên theo cạnh: giữ xiên theo cạnh mới, giữ khoảng cách tới vật
    const off = dot(sub(d.q, d.p1), perp(u)); let a2 = Math.atan2(w[1], w[0]); if (dot(u, v) < 0) a2 += Math.PI;
    n.an = Math.abs(Math.sin(a2 - an)) < 1e-9 ? an : a2; n.q = add(p1, mul(perp(dir(n.an)), off));
  }
  return n;
}
function afterChange() { DOCV++; gapSc = null; const pre = dimPre; gridLead(pre); wallFollow(pre); colFollow(pre); doorFollow(); hatchFollow(pre); ctLead(pre); dimFollow(); stairFollow(); gridFollow(pre); areaFollow(pre); levelFollow(pre); tkFollow(); txFrameFollow(); ctTail(); hatchLayer(); saveDoc(); updCtx(); redraw(); if (!$('pLop').hidden) renderLayers(); }
function ensureLayer(n) { if (!doc.layers[n]) doc.layers[n] = { ...(DEF_LAYERS()[n] || (n === 'HATCH' ? { c: 8, on: true, lw: 0.09 } : n === 'COT' ? { c: 7, on: true, lw: 0.35 } : n === 'NET-MANH' ? { c: 5, on: true, lw: 0.09 } : n === 'NET-CAT' ? { c: 7, on: true, lw: 0.25 } : n === 'NET-KHUAT' ? { c: 8, on: true, lw: 0.18 } : n === 'NET-TRUC' ? { c: 1, on: true, lw: 0.13 } : n === 'SO-TRUC' ? { c: 7, on: true, lw: 0.18 } : n === 'THANG' ? { c: 7, on: true, lw: 0.18 } : n === 'GIONG' ? { c: 6, on: true, lw: 0.09 } : n === 'MAT-CAT' ? { c: 7, on: true, lw: 0.25 } : n === 'CHI-TIET' ? { c: 7, on: true, lw: 0.25 } : n === 'GHI-CHU' ? { c: 1, on: true, lw: 0.18 } : n === 'NEP' ? { c: 5, on: true, lw: 0.35, lt: 'dash' } : n === 'LEN' ? { c: 1, on: true, lw: 0.3 } : n === 'THACH-CAO' ? { c: 8, on: true, lw: 0.25 } : n === WALL_IN ? { c: 30, on: true, lw: 0.35 } /* tường trong nhà xây mới: màu cam */ : { c: 7, on: true, lw: 0 })) }; }
function hatchLayer() { const nc = doc.layers['NET-CAT']; if (nc && nc.lw === 0.35) nc.lw = 0.25; // nét cắt đồ gỗ: 0.25, mảnh hơn nét tường
  if (!doc.layers.HATCH && doc.ents.some((e) => e.hatch || e.fill === 'wall')) ensureLayer('HATCH'); } // có hatch là tự sinh layer HATCH
// số đời bản vẽ: đổi khi thêm, sửa, xoá hình (afterChange, addEnt, replaceEnt, đổi mảng doc.ents). Bộ nhớ đệm theo cả bản vẽ (vùng che hatch…) so số này để biết khi nào tính lại
let DOCV = 0, dvArr = null, dvN = -1;
const docV = () => { if (doc.ents !== dvArr || doc.ents.length !== dvN) { dvArr = doc.ents; dvN = doc.ents.length; DOCV++; } return DOCV; };
function addEnt(e, layerKey) { DOCV++;
  if (!e.L) e.L = AUTO[layerKey] || 'NOI-THAT';
  ensureLayer(e.L); e.id = nid++; doc.ents.push(e); return e;
}
function replaceEnt(old, ne) { DOCV++; const i = doc.ents.indexOf(old); if (i >= 0) { ne.id = old.id; doc.ents[i] = ne; } return ne; }
const byId = (id) => doc.ents.find((e) => e.id === id);
const selEnts = () => sel.size ? doc.ents.filter((e) => sel.has(e.id)) : [];

// ---------- bộ nhớ đệm hình ----------
let cache = new WeakMap();
function info(e) {
  let c = cache.get(e);
  if (!c) {
    let segs = G.segsOf(e), bb;
    if (e.t === 'text') { const b = textBox(e); segs = e.ld ? [{ k: 'L', a: e.ld[0], b: e.ld[1] }, { k: 'L', a: e.ld[1], b: e.ld[2] }] : []; bb = G.bboxSegs(b.map((p, i) => ({ k: 'L', a: p, b: b[(i + 1) % 4] }))); if (segs.length) G.bboxSegs(segs, bb); c = { segs, bb, box: b }; }
    else if (e.t === 'blk') { const kids = blkKids(e); segs = []; bb = [Infinity, Infinity, -Infinity, -Infinity]; for (const k of kids) { const I = info(k); if (k.t !== 'text' && !k.ho && !k.ca) segs.push(...I.segs); bb[0] = Math.min(bb[0], I.bb[0]); bb[1] = Math.min(bb[1], I.bb[1]); bb[2] = Math.max(bb[2], I.bb[2]); bb[3] = Math.max(bb[3], I.bb[3]); } c = { segs, bb, kids, box: e.k !== 'ct-xem' && kids.some((k) => k.t === 'text') ? [[bb[0], bb[1]], [bb[2], bb[1]], [bb[2], bb[3]], [bb[0], bb[3]]] : null }; }
    else if (e.t === 'dim') { const g = dimGeo(e); segs = g.lines.map(([a, b]) => ({ k: 'L', a, b })); for (const [c, r, a0, a1] of g.arcs) segs.push({ k: 'A', c, r, a0, a1, ccw: true, p: add(c, mul(dir(a0), r)), q: add(c, mul(dir(a1), r)) }); bb = G.bboxSegs(segs); const tb = textBoxRaw(g.text.p, g.text.h, g.text.a, g.text.s, 'mc'); G.bboxSegs(tb.map((p, i) => ({ k: 'L', a: p, b: tb[(i + 1) % 4] })), bb); c = { segs, bb, box: tb, g }; }
    else { bb = G.bboxSegs(segs); c = { segs, bb }; }
    cache.set(e, c);
  }
  return c;
}
const visible = (e) => (doc.layers[e.L] || { on: true }).on !== false;
// khoá: khoá riêng từng hình (e.lk) hoặc khoá cả layer (doc.layers[L].lk, như Lock layer của CAD). Cả hai lưu trong bản vẽ và DXF (Nam chốt 13/12/2026 theo góp ý so sánh AutoCAD)
const lyLk = (e) => !!(e && (doc.layers[e.L] || {}).lk);
const lkd = (e) => !!(e && (e.lk || lyLk(e)));

// ================= DIM & CHỮ =================
const fmtNum = (v) => { const r = Math.round(v * 10) / 10; return Math.abs(r - Math.round(r)) < 1e-9 ? String(Math.round(r)) : r.toFixed(1); };
function measureW(s, h, bold) { cx.save(); cx.font = `${bold ? '700 ' : ''}100px "Be Vietnam Pro", Arial`; const w = Math.max(...String(s).split('\n').map((l) => cx.measureText(l).width)) / 100 * h; cx.restore(); return w; }
function textBoxRaw(p, h, a, s, at, wf) {
  const lines = String(s).split('\n'), w = wf || measureW(s, h), th = h * (1 + (lines.length - 1) * 1.45);
  const hz = (at || 'bl')[1], vt = (at || 'bl')[0];
  const ox = hz === 'c' ? -w / 2 : hz === 'r' ? -w : 0;
  const oy = vt === 't' ? -th : vt === 'm' ? -th / 2 : 0;
  const u = dir(a || 0), v = perp(u);
  const P = (x, y) => add(p, add(mul(u, x), mul(v, y)));
  return [P(ox, oy), P(ox + w, oy), P(ox + w, oy + th), P(ox, oy + th)];
}
/* chữ có khung rộng (e.tw, như MTEXT của AutoCAD): chữ dài tự ngắt dòng theo khung; e.s chỉ giữ chỗ ấn Enter */
const WRAP_C = new Map();
function shown(e) {
  if (!e.tw) return e.s;
  const key = `${e.h}|${e.tw}|${e.b ? 1 : 0}|${e.s}`; let v = WRAP_C.get(key);
  if (v === undefined) { if (WRAP_C.size > 3000) WRAP_C.clear(); v = wrapText(e.s, e.h, e.tw, 1, e.b); WRAP_C.set(key, v); }
  return v;
}
const textBox = (e) => textBoxRaw(e.p, e.h, e.a, shown(e), e.at || 'bl', e.tw);
// ---------- dim góc, dim bán kính / đường kính ----------
// dim góc: k 'ang', nét 1 là p1→p2, nét 2 là p3→p4 (3 điểm: p1 = p3 = đỉnh), q là chỗ đặt cung (chọn luôn góc nào trong 4 góc)
// dim bán kính / đường kính: k 'rad' | 'dia', tâm c, bán kính r, q là chỗ đặt chữ
const DIM_PTS = { ang: ['p1', 'p2', 'p3', 'p4'], rad: ['c'], dia: ['c'] };
const dimPtKeys = (d) => DIM_PTS[d.k] || ['p1', 'p2'];
const fmtAng = (t) => fmtNum(t * 180 / Math.PI) + '°';
function angBase(d) {
  const three = dist(d.p1, d.p3) < 1e-9, w1 = sub(d.p2, d.p1), w2 = sub(d.p4, d.p3);
  if (len(w1) < 1e-9 || len(w2) < 1e-9) return null;
  const c = three ? d.p1 : G.lineX(d.p1, d.p2, d.p3, d.p4); if (!c) return null;
  return { c, three, v: [norm(w1), norm(w2)] };
}
// góc đang đo: tia đầu x, tia cuối y (mỗi tia là [nét, chiều]), quay ngược kim đồng hồ từ x sang y, chứa điểm q
function angSector(d, q = d.q) {
  const B = angBase(d); if (!B) return null;
  const t = ang(sub(q, B.c)), rays = B.three ? [[0, 1], [1, 1]] : [[0, 1], [0, -1], [1, 1], [1, -1]];
  const vec = ([i, s]) => mul(B.v[i], s);
  for (const x of rays) for (const y of rays) {
    if (x[0] === y[0]) continue;
    const a0 = ang(vec(x)), sw = G.normAng(ang(vec(y)) - a0);
    if (sw < 1e-9 || (!B.three && sw > Math.PI + 1e-9)) continue;
    if (G.normAng(t - a0) <= sw + 1e-9) return { ...B, x, y, a0, sw, R: dist(q, B.c) };
  }
  return null;
}
// nét của dim góc đổi (dim liên kết, Stretch): giữ cung ở đúng góc cũ, cùng bán kính, cùng tỷ lệ chỗ đặt trong góc
function angRefit(d, n) {
  const A = angSector(d), B = angBase(n); if (!A || !B) return n;
  const f = A.sw > 1e-9 ? G.normAng(ang(sub(d.q, A.c)) - A.a0) / A.sw : 0.5;
  const a0 = ang(mul(B.v[A.x[0]], A.x[1])), sw = G.normAng(ang(mul(B.v[A.y[0]], A.y[1])) - a0);
  n.q = add(B.c, mul(dir(a0 + f * sw), A.R));
  return n;
}
function dimTextAt(s, h, gap, at, along) { // chữ dim đặt trên nét: along là góc của nét chỗ đặt chữ
  let a, up;
  if (SET.tdir === 'scr') {
    a = 0; let nn = perp(dir(along)); if (nn[1] < -1e-9 || (Math.abs(nn[1]) < 1e-9 && nn[0] > 0)) nn = mul(nn, -1);
    up = mul(nn, gap + Math.abs(nn[0]) * measureW(s, h) / 2 + Math.abs(nn[1]) * h / 2);
  } else { a = G.normAng(along); if (a > Math.PI / 2 + 1e-6 && a <= 3 * Math.PI / 2 + 1e-6) a -= Math.PI; up = mul(perp(dir(a)), gap + h / 2); }
  return { p: add(at, up), h, a, s };
}
function angGeo(d) {
  const S = d.sc || SET.sc, h = (d.th || SET.txt) * S, gap = 0.8 * S;
  const lines = [], solids = [], dots = [], ticks = [], arcs = [];
  const A = angSector(d);
  if (!A || A.R < 1e-6) return { lines, solids, dots, ticks, arcs, text: { p: d.q, h, a: 0, s: d.tx || '?' }, d1: d.q, d2: d.q, val: 0 };
  const { c, a0, sw, R } = A, a1 = a0 + sw, exo = SET.exo, exe = 1.5 * S, asz = (SET.end === 'arrow' ? 2.2 : 1.6) * S;
  for (const [ray, a] of [[A.x, a0], [A.y, a1]]) { // chân dim: nét không chạm tới cung thì kéo chân ra tới cung
    const u = dir(a), ss = (d.ka ? [ray[0] ? d.p4 : d.p2] : ray[0] ? [d.p3, d.p4] : [d.p1, d.p2]).map((p) => Math.max(0, dot(sub(p, c), u)));
    const lo = Math.min(...ss), hi = Math.max(...ss);
    if (R > hi + 1e-6) lines.push([add(c, mul(u, hi + Math.min(exo, R - hi))), add(c, mul(u, R + exe))]);
    else if (R < lo - 1e-6) lines.push([add(c, mul(u, lo - Math.min(exo, lo - R))), add(c, mul(u, Math.max(0, R - exe)))]);
  }
  const P0 = add(c, mul(dir(a0), R)), P1 = add(c, mul(dir(a1), R));
  const ea = SET.end === 'tick' ? Math.min(1.2 * S / R, 0.5) : 0;
  arcs.push([c, R, a0 - ea, a1 + ea]);
  if (SET.end === 'tick') { for (const a of [a0, a1]) { const w = norm(add(dir(a + Math.PI / 2), dir(a))), p = add(c, mul(dir(a), R)); ticks.push([sub(p, mul(w, asz / 2)), add(p, mul(w, asz / 2))]); } }
  else if (SET.end === 'arrow') {
    const da = Math.min(asz / R, sw / 2);
    for (const [p, b] of [[P0, a0 + da], [P1, a1 - da]]) { const bp = add(c, mul(dir(b), R)), inn = norm(sub(bp, p)), s = mul(perp(inn), asz / 6), bb = add(p, mul(inn, asz)); solids.push([p, add(bb, s), sub(bb, s)]); }
  } else if (SET.end === 'dot') { for (const p of [P0, P1]) dots.push([p, 0.45 * S]); }
  const m = a0 + sw / 2;
  const text = dimTextAt(d.tx || fmtAng(sw), h, gap, add(c, mul(dir(m), R)), m + Math.PI / 2);
  return { lines, solids, dots, ticks, arcs, text, d1: P0, d2: P1, val: sw, c };
}
function radGeo(d) {
  const S = d.sc || SET.sc, h = (d.th || SET.txt) * S, gap = 0.8 * S, asz = 2.2 * S, dia = d.k === 'dia', r = d.r;
  const lines = [], solids = [], dots = [], ticks = [], arcs = [];
  const v = sub(d.q, d.c), L = len(v), u = L > 1e-9 ? mul(v, 1 / L) : [1, 0];
  const P = add(d.c, mul(u, r)), Q = sub(d.c, mul(u, r));
  const s = d.tx || (dia ? 'Ø' : 'R') + fmtNum((dia ? 2 * r : r) * (d.ds || 1)), out = L > r + 1e-6;
  const text = dimTextAt(s, h, gap, d.q, ang(u));
  const tw = SET.tdir === 'scr' ? 0 : measureW(s, h) / 2;
  const far = out ? add(d.q, mul(u, tw)) : P;
  lines.push([dia ? Q : out ? P : d.c, far]);
  const arrow = (tip, inn) => { const b = add(tip, mul(inn, asz)), w = mul(perp(inn), asz / 6); solids.push([tip, add(b, w), sub(b, w)]); };
  if (dia) { arrow(P, mul(u, -1)); arrow(Q, u); } // đường kính: hai mũi tên từ trong chỉ ra
  else arrow(P, out ? u : mul(u, -1)); // bán kính: chữ ngoài thì mũi tên chỉ vào cung, chữ trong thì chỉ ra
  return { lines, solids, dots, ticks, arcs, text, d1: P, d2: dia ? Q : P, val: dia ? 2 * r : r };
}
function dimGeo(d) { return d.k === 'ang' ? angGeo(d) : d.k === 'rad' || d.k === 'dia' ? radGeo(d) : linGeo(d); }
// luật dim EasyPlan (QUY-TAC-DIM.md, Nam chốt): số luôn nằm phía xa vật (dim trái, trên như CAD; dim phải số ra bên phải nét, dim dưới số xuống dưới nét).
// Phía xa vật = phía đường dim so với chân dim; đường dim đi qua chân (dim lòng phòng) thì để mặc định
/* Kiểu dim có tên (như Dimension Style của CAD; Nam chốt 13/12/2026 theo góp ý so sánh AutoCAD): gom luật trình bày dim vào Cài đặt, luật mới chỉ cần đổi tuỳ chọn.
   Số đo nhập theo mm thật ở 1/50 (500 = 10mm giấy), đổi tỷ lệ thì giữ đúng khoảng trên giấy. Thêm kiểu: thêm một dòng vào DIM_KIEU */
const DIM_KIEU = {
  ep: { dr1: 500, drg: 280, dch: 100, dtp: 'xa', end: 'tick', exo: 50, txt: 3.5 }, // EasyPlan: số về phía xa tường
  cad: { dr1: 500, drg: 280, dch: 100, dtp: 'tren', end: 'tick', exo: 50, txt: 3.5 }, // như CAD (DIMTAD 1): số luôn nằm trên nét
};
const DIM_K = ['dr1', 'drg', 'dch', 'dtp', 'end', 'exo', 'txt'];
const dimRow = (S = SET.sc) => ({ r1: (SET.dr1 ?? 500) / 50 * S, rg: (SET.drg ?? 280) / 50 * S, ch: (SET.dch ?? 100) / 50 * S });
const dimSnapLab = (r) => r.snapped === 'line' ? 'Thẳng hàng dim' : r.snapped === 'stack' ? `Cách hàng trước ${fmtNum(SET.drg ?? 280)} (1/50)` : r.snapped === 'row1' ? `Hàng đầu cách vật ${fmtNum(SET.dr1 ?? 500)} (1/50)` : `Cách vật ${fmtNum(r.off / 10)}cm`;
// đổi một mục trong Cài đặt: chọn kiểu thì nạp cả bộ; sửa một mục của dim thì thành "Của tôi" (nhớ để chọn lại); đổi vị trí số thì cập nhật mọi dim thẳng trong bản vẽ như đổi Dimension Style
function dimSetHook(k) {
  const dtp0 = dimSetHook.dtp ?? SET.dtp;
  if (k === 'dkd') { const P = SET.dkd === 'tu' ? SET.dimTu : DIM_KIEU[SET.dkd]; if (P) for (const x of DIM_K) if (P[x] != null) SET[x] = P[x]; }
  else if (DIM_K.includes(k)) { const P = DIM_KIEU[SET.dkd]; if (!P || DIM_K.some((x) => P[x] !== SET[x])) { SET.dkd = 'tu'; SET.dimTu = Object.fromEntries(DIM_K.map((x) => [x, SET[x]])); } }
  dimSetHook.dtp = SET.dtp;
  if (SET.dtp !== dtp0) { const ds = doc.ents.filter((e) => e.t === 'dim' && !e.k && e.p1 && e.p2 && e.q); if (ds.length) { snapshot(); for (const d of ds) replaceEnt(d, dimTextOut({ ...d })); afterChange(); } }
}
dimSetHook.dtp = SET.dtp;
function dimTextOut(d) {
  if (!d || d.k || !d.p1 || !d.p2 || !d.q) return d;
  const n = perp(dir(d.an || 0)), side = dot(d.q, n) - (dot(d.p1, n) + dot(d.p2, n)) / 2;
  delete d.ts; if (SET.dtp === 'tren') return d; if (SET.dtp === 'duoi') { d.ts = -1; return d; } // kiểu dim: số trên nét (như DIMTAD 1), dưới nét (DIMTAD 4)
  if (Math.abs(side) < 1e-6) return d;
  const g = linGeo(d), up = sub(sub(g.text.p, mid(g.d1, g.d2)), d.to ? mul(dir(d.an || 0), d.to) : [0, 0]);
  if (dot(up, n) * side < 0) d.ts = -1;
  return d;
}
function linGeo(d) {
  const S = d.sc || SET.sc;
  const u = dir(d.an || 0), n = perp(u);
  const d1 = add(d.q, mul(u, dot(sub(d.p1, d.q), u))), d2 = add(d.q, mul(u, dot(sub(d.p2, d.q), u)));
  const val = Math.abs(dot(sub(d.p2, d.p1), u)) * (d.ds || 1); // ds: dim trên bản trích chi tiết, ghi số thật
  const lines = [], solids = [], dots = [], ticks = [];
  const exo = SET.exo, exe = 1.5 * S, asz = (SET.end === 'arrow' ? 2.2 : 1.6) * S;
  for (const [p, dp] of [[d.p1, d1], [d.p2, d2]]) {
    const v = sub(dp, p), L = len(v);
    if (L < 1e-6) continue;
    const e = mul(v, 1 / L);
    const st = d.xl > 0 && d.xl < L - Math.min(exo, L) ? sub(dp, mul(e, d.xl)) : add(p, mul(e, Math.min(exo, L))); // chân dim đã cắt đều
    lines.push([st, add(dp, mul(e, exe))]);
  }
  const ud = norm(sub(d2, d1)); const has = dist(d1, d2) > 1e-6;
  const ext = SET.end === 'tick' ? 1.2 * S : 0;
  lines.push([sub(d1, mul(has ? ud : u, ext)), add(d2, mul(has ? ud : u, ext))]);
  if (SET.end === 'tick') {
    const w = norm(add(u, n));
    for (const p of [d1, d2]) ticks.push([sub(p, mul(w, asz / 2)), add(p, mul(w, asz / 2))]);
  } else if (SET.end === 'arrow' && has) {
    for (const [p, inn] of [[d1, ud], [d2, mul(ud, -1)]]) { const b = add(p, mul(inn, asz)), s = mul(perp(inn), asz / 6); solids.push([p, add(b, s), sub(b, s)]); }
  } else if (SET.end === 'dot') { for (const p of [d1, d2]) dots.push([p, 0.45 * S]); }
  const s = d.tx || fmtNum(val), h = (d.th || SET.txt) * S, gap = 0.8 * S;
  let a = d.an || 0, up;
  if (SET.tdir === 'scr') {
    a = 0; let nn = n; if (nn[1] < -1e-9 || (Math.abs(nn[1]) < 1e-9 && nn[0] > 0)) nn = mul(nn, -1);
    const tw = measureW(s, h);
    up = mul(nn, gap + Math.abs(nn[0]) * tw / 2 + Math.abs(nn[1]) * h / 2);
  } else {
    a = G.normAng(a); if (a > Math.PI / 2 + 1e-6 && a <= 3 * Math.PI / 2 + 1e-6) a -= Math.PI;
    up = mul(perp(dir(a)), gap + h / 2);
  }
  if (d.ts === -1) up = mul(up, -1); // ts = -1: số sang phía bên kia đường dim (luật EasyPlan: số luôn về phía xa tường)
  const tp = add(add(mid(d1, d2), up), d.to ? mul(u, d.to) : [0, 0]); // to: số dịch dọc đường dim (đoạn ngắn không đủ chỗ, dim nhanh tự dịch ra cho khỏi đè)
  return { lines, solids, dots, ticks, arcs: [], text: { p: tp, h, a, s }, d1, d2, val };
}

// ================= VẼ =================
const isLight = () => SET.bg !== 'den';
function aci(n) {
  if (!n || n === 7 || n === 256) return isLight() ? '#111' : '#fff';
  let rgb = ACI[n] ?? 0xffffff;
  let r = rgb >> 16 & 255, g = rgb >> 8 & 255, b = rgb & 255;
  if (isLight()) { const l = (0.299 * r + 0.587 * g + 0.114 * b) / 255; if (l > 0.62) { const k = 0.62 / l; r *= k; g *= k; b *= k; } }
  return `rgb(${r | 0},${g | 0},${b | 0})`;
}
function tcCss(v) { let r = v >> 16 & 255, g = v >> 8 & 255, b = v & 255; const l = (0.299 * r + 0.587 * g + 0.114 * b) / 255; if (isLight() && l > 0.62) { const k = 0.62 / l; r *= k; g *= k; b *= k; } if (!isLight() && l < 0.3) { const k = 0.45 / Math.max(l, 0.05); r = Math.min(255, r * k + 40); g = Math.min(255, g * k + 40); b = Math.min(255, b * k + 40); } return `rgb(${r | 0},${g | 0},${b | 0})`; }
const colOf = (e) => e.tc != null ? tcCss(e.tc) : aci(e.ci || (doc.layers[e.L] || {}).c || 7);
const lwOf = (e) => e.lw || (doc.layers[e.L] || {}).lw || 0;
const ltOf = (e) => e.lt || (doc.layers[e.L] || {}).lt || '';
// V: {T(p) → px, k: px/mm}
function makeV(ox, oy, k, tx, ty) { return { k, T: (p) => [(p[0] - ox) * k + tx, ty - (p[1] - oy) * k] }; }
const screenV = () => makeV(view.cx, view.cy, view.z, W / 2, H / 2);

function pathSegs(c, V, segs) {
  let last = null;
  for (const s of segs) {
    if (s.tw) { last = null; continue; } // đường nối ẩn của tường bao quanh phòng: không vẽ nét
    if (s.k === 'C') { const p = V.T(s.c); c.moveTo(p[0] + s.r * V.k, p[1]); c.arc(p[0], p[1], s.r * V.k, 0, G.TAU); last = null; continue; }
    const a = V.T(s.k === 'L' ? s.a : s.p);
    if (!last || Math.abs(last[0] - a[0]) > 0.01 || Math.abs(last[1] - a[1]) > 0.01) c.moveTo(a[0], a[1]);
    if (s.k === 'L') { const b = V.T(s.b); c.lineTo(b[0], b[1]); last = b; }
    else { const p = V.T(s.c); c.arc(p[0], p[1], s.r * V.k, -s.a0, -s.a1, s.ccw); last = V.T(s.q); }
  }
}
function dashFor(lt, S, k) {
  const L = LTYPES[lt]; if (!L) return [];
  const u = S * k; const pat = L.pat.map((x) => Math.max(Math.abs(x) * u, x === 0 ? 0.5 : 1));
  if (pat.reduce((a, b) => a + b, 0) < 4) return [];
  return pat;
}
/* leader kiểu EasyPlan: mũi tên đặc ở đầu, chân xiên tới khuỷu, vai nằm ngang tới chữ */
function leaderArrow(e) {
  const [t, k] = e.ld, u = norm(sub(t, k)), L = e.h * 0.6, w = L * 0.36, b = sub(t, mul(u, L)), n = perp(u);
  return [t, add(b, mul(n, w)), sub(b, mul(n, w))];
}
function drawLeader(c, V, e, color, lw) {
  const [t, k, en] = e.ld; const A = leaderArrow(e), base = mid(A[1], A[2]);
  const P = [base, k, en].map((q) => V.T(q));
  c.save(); c.setLineDash([]); c.strokeStyle = color; c.fillStyle = color; c.lineWidth = Math.max(1, lw || 1); c.lineJoin = 'round';
  c.beginPath(); c.moveTo(P[0][0], P[0][1]); c.lineTo(P[1][0], P[1][1]); c.lineTo(P[2][0], P[2][1]); c.stroke();
  const S = A.map((q) => V.T(q)); c.beginPath(); c.moveTo(S[0][0], S[0][1]); c.lineTo(S[1][0], S[1][1]); c.lineTo(S[2][0], S[2][1]); c.closePath(); c.fill();
  c.restore();
}
function drawText(c, V, p, h, a, s, at, color, bold, under, ital) {
  const hp = h * V.k; if (hp < 1.2) return;
  const lines = String(s).split('\n');
  const q = V.T(p);
  c.save(); c.translate(q[0], q[1]); c.rotate(-(a || 0));
  c.fillStyle = color; c.font = `${ital ? 'italic ' : ''}${bold ? '700 ' : ''}${hp}px "Be Vietnam Pro", Arial`; c.textBaseline = 'alphabetic';
  const hz = (at || 'bl')[1], vt = (at || 'bl')[0];
  c.textAlign = hz === 'c' ? 'center' : hz === 'r' ? 'right' : 'left';
  const th = hp * (1 + (lines.length - 1) * 1.45);
  const y0 = vt === 't' ? hp : vt === 'm' ? hp - th / 2 : -th + hp;
  lines.forEach((l, i) => c.fillText(l, 0, y0 + i * hp * 1.45));
  if (under) { // gạch chân từng dòng, dưới chân chữ 0,2 chiều cao
    c.strokeStyle = color; c.lineWidth = Math.max(1, hp * 0.07); c.beginPath();
    lines.forEach((l, i) => { const w = c.measureText(l).width, x0 = hz === 'c' ? -w / 2 : hz === 'r' ? -w : 0, y = y0 + i * hp * 1.45 + hp * 0.2; if (w) { c.moveTo(x0, y); c.lineTo(x0 + w, y); } });
    c.stroke();
  }
  c.restore();
}
// hatch của hình kín (e.hatch; bản cũ e.fill='wall' coi như chéo)
const isClosedEnt = (e) => e.t === 'rect' || e.t === 'circle' || (e.t === 'pl' && e.cl);
const hatchOf = (e) => isClosedEnt(e) ? hatchName(e.hatch || (e.fill === 'wall' ? 'ANSI31' : null)) : null;
const hatchMemo = new WeakMap();
function hatchCached(e, k) { const sc = SET.sc, hs = e.hs || 1; let m = hatchMemo.get(e); if (!m || m.k !== k || m.sc !== sc || m.hs !== hs) { m = { k, sc, hs, L: k === 'SOLID' ? ringOf(info(e).segs) : patLinesAt(k, info(e).segs, hatchScale(k, sc, hs), e.po, e.pa) }; hatchMemo.set(e, m); } return m.L; }
// gốc lát tự canh (ít mẩu vụn nhất) cho mẫu ván, gạch; mẫu khác thì null
const hatchAlign = (e, k) => (k && canAlign(k) ? bestOrigin(k, info(e).segs, hatchScale(k, SET.sc, e.hs || 1), e.pa || 0) : null);
const hatchGripP = (e) => e.po || (() => { const b = info(e).bb; return [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2]; })();
// ---------- Map ảnh vật liệu (Nam thêm 13/12/2026): tô ảnh lặp liền mạch vào vùng, đúng mm thật, theo gốc lát po, góc mẫu pa ----------
// ảnh của ae tự thêm: lưu trong máy (sadcu-maps), mỗi ảnh là một tấm, ae gõ kích thước thật. Xoá chỉ ẩn khỏi bảng (bản vẽ cũ vẫn còn ảnh)
const USERMAP = (() => { try { return JSON.parse(LS.getItem('sadcu-maps') || '{}'); } catch { return {}; } })();
const userMapDef = (u) => ({ ten: u.ten, nhom: 'toi', src: u.src, cell: [u.w, u.h, 0], tw: u.w, th: u.h, u: 1 });
for (const [k, u] of Object.entries(USERMAP)) addMap(k, userMapDef(u));
const saveUserMaps = () => { try { LS.setItem('sadcu-maps', JSON.stringify(USERMAP)); return true; } catch { toast('Máy hết chỗ lưu ảnh, xoá bớt ảnh của tôi rồi thêm lại'); return false; } };
const patLabel = (k) => (MAPS[k] ? MAPS[k].ten : k);
const MAP_IMG = new Map(); // ảnh + các bậc thu nhỏ (khi thu nhỏ bản vẽ, ảnh không bị nhiễu vân)
function mapImg(k) {
  const m = MAPS[k]; if (!m || !m.src) return null; let r = MAP_IMG.get(k);
  if (!r) { const im = new Image(); r = { im, lv: [] }; im.onload = () => { r.lv = [im]; SCN_BUMP++; redraw(); }; im.onerror = () => { r.bad = 1; }; im.src = m.src; MAP_IMG.set(k, r); }
  return r.lv.length ? r : null;
}
function mapLevel(r, i) {
  while (r.lv.length <= i) { const p = r.lv[r.lv.length - 1], w = Math.max(1, Math.round(p.width / 2)), h = Math.max(1, Math.round(p.height / 2)); if (w === p.width && h === p.height) return p; const cv = document.createElement('canvas'); cv.width = w; cv.height = h; const g = cv.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(p, 0, 0, w, h); r.lv.push(cv); }
  return r.lv[i];
}
const MAP_RING = new WeakMap();
// tô ảnh vào biên hình e (đường nối ẩn tự triệt nhờ chẵn lẻ). hl: màu phủ nhẹ khi đang chọn. Ảnh chưa tải xong thì trả false (vẽ nét tạm)
function mapFill(c, V, e, k, hl) {
  const m = MAPS[k], r = mapImg(k); if (!r) return false;
  const s = hatchScale(k, SET.sc, e.hs || 1), o = e.po || [0, 0], pa = e.pa || 0, ca = Math.cos(pa), sa = Math.sin(pa);
  const iw = r.lv[0].naturalWidth || r.lv[0].width, ih = r.lv[0].naturalHeight || r.lv[0].height;
  const P = (i, j) => { const x = i * m.tw / iw * s, y = (m.th - j * m.th / ih) * s; return V.T([o[0] + x * ca - y * sa, o[1] + x * sa + y * ca]); };
  const p0 = P(0, 0), px = P(1, 0), py = P(0, 1), pxl = Math.min(Math.hypot(px[0] - p0[0], px[1] - p0[1]), Math.hypot(py[0] - p0[0], py[1] - p0[1]));
  let lv = 0; while (pxl * (1 << lv) < 0.6 && lv < 8) lv++;
  const im = mapLevel(r, lv), f = iw / (im.naturalWidth || im.width), f2 = ih / (im.naturalHeight || im.height);
  const pat = c.createPattern(im, 'repeat'); if (!pat) return false;
  pat.setTransform(new DOMMatrix([(px[0] - p0[0]) * f, (px[1] - p0[1]) * f, (py[0] - p0[0]) * f2, (py[1] - p0[1]) * f2, p0[0], p0[1]]));
  let R = MAP_RING.get(e); if (!R) { R = ringOf(info(e).segs); MAP_RING.set(e, R); }
  c.save(); c.beginPath(); R.forEach((a, i) => { const q = V.T(a); i ? c.lineTo(q[0], q[1]) : c.moveTo(q[0], q[1]); }); c.closePath();
  c.fillStyle = pat; c.fill('evenodd');
  if (hl) { c.globalAlpha = 0.22; c.fillStyle = hl; c.fill('evenodd'); }
  c.restore(); return true;
}
// xoay mẫu 90° quanh điểm gốc (phím ↑ khi chọn hatch, chip Xoay mẫu)
function hatchRot90(es) {
  const xs = es.filter((e) => !lkd(e) && isClosedEnt(e) && hatchOf(e) && hatchOf(e) !== 'SOLID'); if (!xs.length) return false;
  snapshot(); for (const e of xs) { const c = hatchGripP(e), p0 = e.po || [0, 0]; replaceEnt(e, { ...e, po: e.po ? e.po : rotP(p0, c, Q90), pa: ((e.pa || 0) + Q90) % (2 * Math.PI) }); }
  afterChange(); refreshPrompt(); redraw(); return true;
}
// mũi tên hướng lát (e.hl): chấm + mũi tên đặc, không chữ. e.hlL = dài (mm thật), e.hlS = cỡ đầu mũi tên/chấm.
// Gạch (GACH_, gạch cắt góc, lục giác): chấm ở giữa viên đầu tiên, mũi tên ra các phía còn gạch (giữa nhà 4, áp tường 3, ở góc 2).
// Xương cá, ván sàn, mẫu khác: 1 mũi tên từ gốc lát (xương cá theo mũi nhọn, ván theo chiều dài).
function hatchTile(k, s) {
  let m = /^GACH_LG_(\d+)X(\d+)$/.exec(k); if (m) { const a = +m[2] / 2 * s; return { W: a * Math.sqrt(3), H: 1.5 * a, ctr: true }; }
  m = /^GACH_BH_(\d+)X\d+$/.exec(k); if (m) return { W: +m[1] * s, H: +m[1] * s };
  m = /^GACH_(\d+)X(\d+)(_SL)?$/.exec(k); if (m) return { W: +m[1] * s, H: +m[2] * s };
  return null;
}
function hatchArrow(e) {
  if (!e.hl) return null; const k = patBase(hatchOf(e) || ''); const u = SET.sc, o = hatchGripP(e), ks = e.hlS || 1, pa = e.pa || 0;
  const toW = (x, y) => add(o, [x * Math.cos(pa) - y * Math.sin(pa), x * Math.sin(pa) + y * Math.cos(pa)]);
  const T = hatchTile(k, hatchScale(k, u, e.hs || 1));
  let c = o, ds = [];
  if (T) {
    let R = null; try { R = ringOf(info(e).segs); } catch { R = null; }
    const ins = (p) => !R || R.length < 3 || inRing(p, R);
    if (T.ctr) c = o; else { c = null; for (const [sx, sy] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) { const q = toW(sx * T.W / 2, sy * T.H / 2); if (ins(q)) { c = q; break; } } if (!c) c = toW(T.W / 2, T.H / 2); }
    const cl = [(c[0] - o[0]) * Math.cos(pa) + (c[1] - o[1]) * Math.sin(pa), -(c[0] - o[0]) * Math.sin(pa) + (c[1] - o[1]) * Math.cos(pa)];
    let sx = 0, sy = 0; // phía nào hết gạch (tường) thì dời gốc mũi tên sát về phía đó 0.3 viên
    for (const [dx, dy, st] of [[1, 0, T.W], [0, 1, T.H], [-1, 0, T.W], [0, -1, T.H]]) { if (ins(toW(cl[0] + dx * st, cl[1] + dy * st))) ds.push(pa + Math.atan2(dy, dx)); else { sx += dx * 0.3 * T.W; sy += dy * 0.3 * T.H; } }
    if (!ds.length) ds = [pa, pa + Q90];
    else { if (ds.length === 3) { sx *= 0.25 / 0.3; sy *= 0.25 / 0.3; } c = toW(cl[0] + sx, cl[1] + sy); } // áp tường: gốc cách tường 0.25 viên; góc: 0.2 viên (Nam chỉnh)
  } else ds = [pa + (/^XC_/.test(k) ? Q90 : 0)];
  const L = e.hlL || (T ? Math.min(T.W, T.H) * 0.45 * (ds.length === 2 ? 1.2 : 1) : 7 * u), hd = Math.min(1.5 * u * ks, L * 0.3), r = Math.min(0.55 * u * ks, L * 0.12); // gọn trong viên: đầu mũi tên, chấm theo dài mũi tên
  const lines = [], tris = [];
  for (const t of ds) { const d = dir(t), n = perp(d), tip = add(c, mul(d, L)), b = add(c, mul(d, L - hd));
    lines.push([c, b]); tris.push([tip, add(b, mul(n, hd * 0.4)), add(b, mul(n, -hd * 0.4))]); }
  return { c, r, lines, tris, d0: dir(ds[0]), tip0: add(c, mul(dir(ds[0]), L)) };
}
function hatchArrowSize(es, f) {
  const xs = es.filter((e) => !lkd(e) && e.hl); if (!xs.length) return; snapshot();
  for (const e of xs) replaceEnt(e, { ...e, hlS: Math.min(8, Math.max(0.25, (e.hlS || 1) * f)) });
  afterChange(); refreshPrompt(); redraw();
}
function hatchArrowToggle(es) {
  const xs = es.filter((e) => !lkd(e) && isClosedEnt(e) && hatchOf(e) && hatchOf(e) !== 'SOLID'); if (!xs.length) return;
  const on = !xs.every((e) => e.hl); snapshot();
  for (const e of xs) { const n = { ...e }; if (on) { n.hl = 1; if (!n.po) n.po = hatchGripP(e); } else delete n.hl; replaceEnt(e, n); }
  afterChange(); refreshPrompt(); redraw(); if (on) toast('Kéo nút ở đầu mũi tên là đổi dài ngắn, chip Mũi tên to/nhỏ đổi cỡ, ↑ xoay hướng');
}
// đặt gốc lát bằng điểm bắt hoặc gõ toạ độ (Nam chốt 13/12/2026 theo góp ý so sánh AutoCAD, như HATCH > Origin): chạm điểm (góc tường, giữa cửa…), gõ x,y tuyệt đối, hoặc @dx,dy dời từ gốc đang có
function hporgTool(o = {}) {
  const ids = o.ids || [], es = () => ids.map(byId).filter((e) => e && !lkd(e) && isClosedEnt(e) && hatchOf(e));
  let cur = null;
  const put = (p) => {
    const xs = es(); if (!xs.length) { setTool('sel'); return; }
    snapshot(); for (const e of xs) replaceEnt(e, { ...e, po: [p[0], p[1]] }); afterChange();
    sel = new Set(xs.map((e) => e.id)); setTool('sel'); toast(`Gốc lát đặt ở ${fmtNum(p[0])}, ${fmtNum(p[1])}: viên đầu tiên bắt đầu từ đây`);
  };
  const T = {
    btn: 'sel', num: true, kpQuiet: () => true, plainSel: true, kpLab: () => 'Gốc lát x,y',
    get base() { const e = es()[0]; return e ? hatchGripP(e) : null; },
    dynVal: () => (cur ? `${fmtNum(Math.round(cur[0]))},${fmtNum(Math.round(cur[1]))}` : null),
    prompt: () => ['Gốc lát: chạm điểm (góc tường, giữa cửa…) hoặc gõ x,y, @dx,dy là dời từ gốc đang có', [finishBtn(() => setTool('sel'))]],
    down() {},
    move(sp) { snapRes = snapAt(sp); cur = snapRes.p; redraw(); },
    up(sp) { put(snapAt(sp).p); },
    number(str) {
      const t = String(str).trim(), rel = t.startsWith('@'), q = splitNums(t);
      if (q.length !== 2 || !q.every(isFinite) || !hasSep(t.replace(/^@/, ''))) { toast('Gõ x,y (vd 2015,8300) hoặc @dx,dy dời từ gốc đang có'); return false; }
      const e = es()[0]; put(rel && e ? add(hatchGripP(e), q) : q); return true;
    },
    cancel() { setTool('sel'); },
    draw(c) {
      const e = es()[0]; if (e) { const s0 = toS(hatchGripP(e)); c.save(); c.strokeStyle = C_PRE(); c.lineWidth = 1.5; c.beginPath(); c.arc(s0[0], s0[1], 6, 0, G.TAU); c.stroke(); c.restore(); }
      if (cur) { const s1 = toS(cur); c.save(); c.strokeStyle = C_PRE(); c.lineWidth = 1.5; c.beginPath(); c.moveTo(s1[0] - 12, s1[1]); c.lineTo(s1[0] + 12, s1[1]); c.moveTo(s1[0], s1[1] - 12); c.lineTo(s1[0], s1[1] + 12); c.stroke(); c.restore(); label(c, s1[0] + 16, s1[1] - 22, 'Gốc lát mới'); }
    },
  };
  return T;
}
function hatchAuto(es) {
  const xs = es.filter((e) => !lkd(e) && isClosedEnt(e) && canAlign(hatchOf(e) || '')); if (!xs.length) return;
  snapshot(); let ok = 0; for (const e of xs) { const po = hatchAlign(e, hatchOf(e)); if (po) { replaceEnt(e, { ...e, po }); ok++; } }
  afterChange(); refreshPrompt(); redraw(); toast(ok ? 'Đã canh gốc lát cho ít mẩu vụn nhất' : 'Vùng quá to so với viên, kéo nút gốc lát bằng tay');
}
function drawEnt(c, V, e, o = {}) {
  const color = o.color || colOf(e);
  c.strokeStyle = color; c.fillStyle = color;
  const lw = o.lwpx != null ? o.lwpx : (V.lwmm ? Math.max(lwOf(e) || 0.13, 0.09) * V.lwmm : (lwOf(e) > 0.2 ? lwOf(e) * 7 : 1));
  c.lineWidth = lw + (o.extra || 0);
  if (e.t === 'blk' && e.k === 'ct-xem') { for (const k of info(e).kids) { if (o.color && k.ho) continue; drawEnt(c, V, k, o.color ? o : {}); } return; } // bản trích chi tiết: mỗi nét theo layer gốc của nó
  if (e.t === 'blk') { // nét chi tiết của block (k.m) vẽ theo layer NET-MANH
    let mc = null, mlw = null;
    for (const k of info(e).kids) {
      if (k.m) { if (mc == null) { const ML = doc.layers['NET-MANH'] || { c: 5, lw: 0.09 }; mc = o.color || aci(ML.c || 5); mlw = V.lwmm ? Math.max(ML.lw || 0.09, 0.05) * V.lwmm : Math.min(lw, 0.8); } drawEnt(c, V, k, { ...o, color: mc, lwpx: mlw }); }
      else if (k.ngach) drawEnt(c, V, k, o.color ? { ...o, lwpx: lw } : { lwpx: lw }); // ngạch cửa: hatch, map theo layer HATCH như hình thường
      else drawEnt(c, V, k, { ...o, color, lwpx: lw, ...(k.sw && !o.color ? { own: 1 } : {}) }); // ô mẫu của bảng kê lát sàn: hatch, map giữ màu thật
    }
    return;
  }
  if (e.t === 'text') { if (e.ld) drawLeader(c, V, e, color, lw); drawText(c, V, e.p, e.h, e.a, shown(e), e.at, color, e.b, e.u, e.i); return; }
  if (e.t === 'dim') {
    const g = info(e).g || dimGeo(e);
    c.setLineDash([]); c.beginPath();
    for (const [a, b] of g.lines) { const p = V.T(a), q = V.T(b); c.moveTo(p[0], p[1]); c.lineTo(q[0], q[1]); }
    for (const [o, r, a0, a1] of g.arcs) { const p = V.T(o), b = V.T(add(o, mul(dir(a0), r))); c.moveTo(b[0], b[1]); c.arc(p[0], p[1], r * V.k, -a0, -a1, true); }
    c.stroke();
    if (g.ticks.length) { c.lineWidth = Math.max(lw * 2, V.lwmm ? 0.35 * V.lwmm : 2); c.beginPath(); for (const [a, b] of g.ticks) { const p = V.T(a), q = V.T(b); c.moveTo(p[0], p[1]); c.lineTo(q[0], q[1]); } c.stroke(); }
    for (const s of g.solids) { c.beginPath(); s.forEach((p, i) => { const q = V.T(p); i ? c.lineTo(q[0], q[1]) : c.moveTo(q[0], q[1]); }); c.closePath(); c.fill(); }
    for (const [p, r] of g.dots) { const q = V.T(p); c.beginPath(); c.arc(q[0], q[1], Math.max(r * V.k, 1.5), 0, G.TAU); c.fill(); }
    drawText(c, V, g.text.p, g.text.h, g.text.a, g.text.s, 'mc', color);
    return;
  }
  if (e.sf) { const Rg = ringOf(info(e).segs); if (Rg.length > 2) { c.beginPath(); Rg.forEach((a, i) => { const p = V.T(a); i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1]); }); c.closePath(); c.fill(); } }
  const hk = e.sf ? null : hatchOf(e);
  const HL = doc.layers.HATCH;
  const tint = o.color && o.color !== colOf(e) && !o.own ? o.color : null;
  if (hk && (!HL || HL.on !== false) && !(isMap(hk) && mapFill(c, V, e, hk, tint))) { // hatch: nét mảnh theo layer HATCH, cắt gọn trong biên (map ảnh thì tô ảnh)
    const L = hatchCached(e, hk), hc = !HL || HL.c === 8 ? (isLight() ? '#6b7280' : '#8a8f98') : aci(HL.c);
    c.save(); c.strokeStyle = c.fillStyle = tint || hc; c.globalAlpha = 0.9; c.lineWidth = V.lwmm ? 0.09 * V.lwmm : 0.8; c.setLineDash([]);
    c.beginPath();
    if (hk === 'SOLID') { L.forEach((a, i) => { const p = V.T(a); i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1]); }); c.closePath(); c.globalAlpha = 0.45; c.fill(); }
    else { for (const [a, b] of L) { const p = V.T(a), q = V.T(b); c.moveTo(p[0], p[1]); c.lineTo(q[0], q[1]); } c.stroke(); }
    c.restore();
  }
  if (e.ho) { if (!o.color && sel.has(e.id) && e.t === 'pl') { c.save(); c.strokeStyle = isLight() ? '#6b7280' : '#8a8f98'; c.globalAlpha = 0.8; c.lineWidth = V.lwmm ? 0.09 * V.lwmm : 0.6; c.setLineDash([]); c.beginPath(); pathSegs(c, V, info(e).segs); c.stroke(); c.restore(); } return; } // chỉ có hatch: không vẽ viền; đang chọn thì hiện nét mảnh ghi để thấy biên
  const lt = o.lt != null ? o.lt : ltOf(e);
  c.setLineDash(lt ? dashFor(lt, (e.ltsc || SET.sc) * (e.lts || 1), V.k) : (o.dash || [])); c.lineCap = lt && LTYPES[lt] && LTYPES[lt].pat.includes(0) ? 'round' : 'butt';
  c.beginPath(); pathSegs(c, V, info(e).segs); c.stroke();
  c.setLineDash([]);
}

// ---------- chỉ mục không gian (file nặng): khung bao các hình lưu sẵn trong mảng số, chia lưới ô; vẽ chỉ lấy hình trong khung nhìn ----------
// Tính lại khi số đời bản vẽ đổi (docV). Giữ đúng thứ tự vẽ như doc.ents (hình sau đè hình trước).
let SIDX = { v: -1 }, sMark = new Uint32Array(0), sStamp = 0;
function sceneIdx() {
  const v = docV(); if (SIDX.v === v) return SIDX;
  const E = doc.ents, n = E.length, bb = new Float64Array(n * 4);
  let X0 = Infinity, Y0 = Infinity, X1 = -Infinity, Y1 = -Infinity;
  for (let i = 0; i < n; i++) { const b = info(E[i]).bb, o = i * 4; bb[o] = b[0]; bb[o + 1] = b[1]; bb[o + 2] = b[2]; bb[o + 3] = b[3];
    if (b[0] <= b[2] && b[1] <= b[3] && Number.isFinite(b[0] + b[1] + b[2] + b[3])) { if (b[0] < X0) X0 = b[0]; if (b[1] < Y0) Y0 = b[1]; if (b[2] > X1) X1 = b[2]; if (b[3] > Y1) Y1 = b[3]; } }
  const N = n < 2000 ? 1 : Math.min(256, Math.ceil(Math.sqrt(n / 16)));
  const cw = Math.max((X1 - X0) / N, 1e-9), ch = Math.max((Y1 - Y0) / N, 1e-9);
  const cl = (x, w, o) => Math.min(N - 1, Math.max(0, Math.floor((x - o) / w)));
  const cnt = new Int32Array(N * N + 1), big = [], loose = [];
  const span = (i) => { const o = i * 4; if (!Number.isFinite(bb[o] + bb[o + 1] + bb[o + 2] + bb[o + 3]) || bb[o] > bb[o + 2]) return null;
    const i0 = cl(bb[o], cw, X0), i1 = cl(bb[o + 2], cw, X0), j0 = cl(bb[o + 1], ch, Y0), j1 = cl(bb[o + 3], ch, Y0); return (i1 - i0 + 1) * (j1 - j0 + 1) > 16 ? 0 : [i0, i1, j0, j1]; };
  const sp = new Array(n);
  for (let i = 0; i < n; i++) { const r = sp[i] = span(i); if (r === null) loose.push(i); else if (r === 0) big.push(i); else for (let j = r[2]; j <= r[3]; j++) for (let k = r[0]; k <= r[1]; k++) cnt[j * N + k + 1]++; }
  for (let c = 0; c < N * N; c++) cnt[c + 1] += cnt[c];
  const items = new Int32Array(cnt[N * N]), fill = cnt.slice(0, N * N);
  for (let i = 0; i < n; i++) { const r = sp[i]; if (r) for (let j = r[2]; j <= r[3]; j++) for (let k = r[0]; k <= r[1]; k++) items[fill[j * N + k]++] = i; }
  if (sMark.length < n) sMark = new Uint32Array(n);
  SIDX = { v, E, bb, N, X0, Y0, cw, ch, cl, start: cnt, items, big: Int32Array.from(big.concat(loose)) };
  return SIDX;
}
// chỉ số các hình có khung bao chạm khung nhìn [x0,y0]-[x1,y1], theo thứ tự doc.ents
function viewIdx(x0, y0, x1, y1) {
  const S = sceneIdx(), { bb, N } = S, n = S.E.length, out = [];
  const hit = (i) => { const o = i * 4; return !(bb[o + 2] < x0 || bb[o] > x1 || bb[o + 3] < y0 || bb[o + 1] > y1); };
  const i0 = S.cl(x0, S.cw, S.X0), i1 = S.cl(x1, S.cw, S.X0), j0 = S.cl(y0, S.ch, S.Y0), j1 = S.cl(y1, S.ch, S.Y0);
  if ((i1 - i0 + 1) * (j1 - j0 + 1) > N * N * 0.4) { for (let i = 0; i < n; i++) if (hit(i)) out.push(i); return out; } // nhìn gần hết bản vẽ: quét thẳng cho nhanh
  if (++sStamp > 4e9) { sStamp = 1; sMark.fill(0); }
  for (let j = j0; j <= j1; j++) for (let k = i0; k <= i1; k++) { const c = j * N + k; for (let t = S.start[c]; t < S.start[c + 1]; t++) { const i = S.items[t]; if (sMark[i] !== sStamp) { sMark[i] = sStamp; if (hit(i)) out.push(i); } } }
  for (const i of S.big) if (hit(i)) out.push(i);
  out.sort((p, q) => p - q); return out;
}
function drawGrid(c) {
  const light = isLight();
  const targetPx = 22;
  // bước lưới 1, 5, 10, 50cm, tự đổi khi zoom
  const steps = [10, 50, 100, 500];
  let st = steps.find((s) => s * view.z >= targetPx); if (!st) { if (500 * view.z < 7) return; st = 500; }
  const a = toW([0, H]), b = toW([W, 0]);
  const x0 = Math.floor(a[0] / st) * st, y0 = Math.floor(a[1] / st) * st;
  const big = st === 10 ? 50 : st === 50 ? 100 : st === 100 ? 500 : 5000;
  const nx = (b[0] - x0) / st, ny = (b[1] - y0) / st;
  if (nx * ny > 40000) return;
  const dotC = light ? 'rgba(70,80,96,.16)' : 'rgba(255,255,255,.11)';
  const bigC = light ? 'rgba(70,80,96,.32)' : 'rgba(255,255,255,.24)';
  for (let x = x0; x <= b[0]; x += st) for (let y = y0; y <= b[1]; y += st) {
    const s = toS([x, y]); const isB = Math.abs(x / big - Math.round(x / big)) < 1e-6 && Math.abs(y / big - Math.round(y / big)) < 1e-6;
    c.fillStyle = isB ? bigC : dotC; const r = isB ? 1.4 : 1;
    c.fillRect(s[0] - r / 2, s[1] - r / 2, r, r);
  }
  // gốc toạ độ
  const o = toS([0, 0]);
  c.strokeStyle = light ? 'rgba(118,50,247,.35)' : 'rgba(167,139,250,.35)'; c.lineWidth = 1;
  c.beginPath(); c.moveTo(o[0] - 8, o[1]); c.lineTo(o[0] + 8, o[1]); c.moveTo(o[0], o[1] - 8); c.lineTo(o[0], o[1] + 8); c.stroke();
}
const toS = (p) => [(p[0] - view.cx) * view.z + W / 2, H / 2 - (p[1] - view.cy) * view.z];
const toW = (s) => [(s[0] - W / 2) / view.z + view.cx, (H / 2 - s[1]) / view.z + view.cy];

const C_PRE = () => isLight() ? '#7632F7' : '#c4b5fd';
const C_SEL = () => isLight() ? '#7632F7' : '#b79cff';
const C_SNAP = () => isLight() ? '#0b8f55' : '#2bf598';
const C_GUIDE = () => isLight() ? '#c026d3' : '#e879f9'; // nét gióng hồng tím

const bgCol = () => SET.bg === 'den' ? '#0b0b0d' : SET.bg === 'ghi' ? '#e9eaec' : '#f2f2ef';
// Ảnh nền bản vẽ (file nặng): vẽ cả bản vẽ mất trên ~40ms thì giữ lại ảnh nền (nền, lưới, các hình). Lần vẽ sau chỉ đổi phần nổi
// (rê chuột, bắt điểm, nét đang vẽ, nút chọn) thì dán lại ảnh nền, không vẽ lại 763 nghìn nét. Đang lăn zoom, kéo màn hình thì phóng/dời
// ảnh cũ cho kịp tay, ngừng tay ~150ms mới vẽ lại nét thật. Đổi bản vẽ, layer, cài đặt, kích thước màn hình là vẽ lại hết (khoá sceneKey).
let SCN = null, SCN_MS = 0, SCN_BUMP = 0, SCN_T = 0, SCN_FORCE = false;
const sceneKey = () => [docV(), W, H, DPR, SCN_BUMP, JSON.stringify(doc.layers), JSON.stringify(SET), document.fonts ? document.fonts.status : ''].join('~');
function sceneBlit(k) { // k: khoá đúng, view có thể khác lúc chụp ảnh nền
  const f = view.z / SCN.z;
  cx.setTransform(1, 0, 0, 1, 0, 0);
  if (f === 1 && view.cx === SCN.cx && view.cy === SCN.cy) { cx.drawImage(SCN.cv, 0, 0); cx.setTransform(DPR, 0, 0, DPR, 0, 0); return true; }
  cx.fillStyle = bgCol(); cx.fillRect(0, 0, cv.width, cv.height); cx.setTransform(DPR, 0, 0, DPR, 0, 0);
  const dx = W / 2 * (1 - f) + (SCN.cx - view.cx) * view.z, dy = H / 2 * (1 - f) - (SCN.cy - view.cy) * view.z;
  cx.save(); cx.imageSmoothingQuality = 'low'; cx.drawImage(SCN.cv, dx, dy, W * f, H * f); cx.restore();
  clearTimeout(SCN_T); SCN_T = setTimeout(() => { SCN_FORCE = true; redraw(); }, 150); // ngừng tay thì vẽ lại nét thật
  return false;
}
function render() {
  cx.setTransform(DPR, 0, 0, DPR, 0, 0);
  const V = screenV();
  const a = toW([0, H]), b = toW([W, 0]);
  const ck = !BE && !hide.size && !fade.size && SCN_MS > 40 ? sceneKey() : null; // hình đang ẩn, mờ (xem trước lệnh sửa): vẽ thẳng
  if (ck && SCN && SCN.key === ck && !(SCN_FORCE && (view.z !== SCN.z || view.cx !== SCN.cx || view.cy !== SCN.cy))) sceneBlit(ck);
  else { SCN_FORCE = false; clearTimeout(SCN_T); const t0 = performance.now(); renderScene(V, a, b); SCN_MS = performance.now() - t0;
    if (SCN_MS > 40 && !BE && !hide.size && !fade.size) { // chụp ảnh nền cho các lần vẽ sau
      if (!SCN || SCN.cv.width !== cv.width || SCN.cv.height !== cv.height) { const c2 = document.createElement('canvas'); c2.width = cv.width; c2.height = cv.height; SCN = { cv: c2 }; }
      const g = SCN.cv.getContext('2d'); g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(cv, 0, 0); Object.assign(SCN, { key: ck || sceneKey(), z: view.z, cx: view.cx, cy: view.cy });
    } else if (SCN_MS <= 40) SCN = null; // bản vẽ nhẹ: vẽ thẳng mỗi lần, không giữ ảnh
  }
  cx.setTransform(DPR, 0, 0, DPR, 0, 0); cx.lineCap = 'round'; cx.lineJoin = 'round';
  renderTop(V);
}
// phần nền: nền, lưới, các hình của bản vẽ
function renderScene(V, a, b) {
  cx.fillStyle = bgCol();
  cx.fillRect(0, 0, W, H);
  drawGrid(cx);
  cx.lineCap = 'round'; cx.lineJoin = 'round';
  if (BE) { // đang sửa block: phần còn lại của bản vẽ mờ đi
    cx.save(); cx.globalAlpha = 0.28;
    for (const e of BE.rest) { if (e.id === BE.inst.id || !visible(e)) continue; const bb = info(e).bb; if (bb[2] < a[0] || bb[0] > b[0] || bb[3] < a[1] || bb[1] > b[1]) continue; drawEnt(cx, V, e); }
    cx.restore();
  }
  const vis = [], fl = [], E = doc.ents, hf = hide.size || fade.size;
  for (const i of viewIdx(a[0], a[1], b[0], b[1])) {
    const e = E[i]; if (!visible(e)) continue;
    if (!hf) { vis.push(e); continue; }
    if (hide.has(e.id)) continue;
    if (fade.has(e.id)) { fl.push(e); continue; }
    vis.push(e);
  }
  const inV = (e) => { const bb = info(e).bb; return !(bb[2] < a[0] || bb[0] > b[0] || bb[3] < a[1] || bb[1] > b[1]); };
  drawList(cx, V, vis, bgCol(), (e) => visible(e) && !hide.has(e.id) && !fade.has(e.id) && inV(e)); // hatch chạm vùng nằm dưới cùng
  if (fl.length) { cx.save(); cx.globalAlpha = 0.3; drawList(cx, V, fl, bgCol(), (e) => visible(e) && !hide.has(e.id) && fade.has(e.id) && inV(e)); cx.restore(); } // hình gốc mờ khi đang xem trước lệnh sửa
}
// phần nổi: hình đang chọn, rê chuột, nét lệnh đang vẽ, nút, bắt điểm
function renderTop(V) {
  // đang chọn
  if (!(tool && tool.plainSel)) for (const e of selEnts()) { if (hide.has(e.id) || fade.has(e.id)) continue; drawEnt(cx, V, e, { color: C_SEL(), extra: 1.5, dash: [7, 4] }); } // lệnh sửa (Move, Copy, Xoay…): hình hiện bình thường
  if (hover && !sel.has(hover.id)) drawEnt(cx, V, hover, { color: C_SEL(), extra: 1 });
  drawTkScope(cx);
  drawRulers(cx);
  if (tool && tool.draw) tool.draw(cx, V);
  if (fromSt && fromSt.ref) { const s = toS(fromSt.ref); cx.save(); cx.strokeStyle = '#ff8a00'; cx.lineWidth = 2; cx.beginPath(); cx.arc(s[0], s[1], 7, 0, G.TAU); cx.moveTo(s[0] - 12, s[1]); cx.lineTo(s[0] + 12, s[1]); cx.moveTo(s[0], s[1] - 12); cx.lineTo(s[0], s[1] + 12); cx.stroke();
    if (lastSp) { cx.setLineDash([4, 4]); cx.lineWidth = 1; cx.beginPath(); cx.moveTo(s[0], s[1]); cx.lineTo(lastSp[0], lastSp[1]); cx.stroke(); } cx.restore(); label(cx, s[0], s[1] - 24, 'Mốc From', { bg: 'rgba(255,138,0,.95)' }); }
  if (!tool || tool.grips || (tool.grips !== false && tool.idle && tool.idle())) drawGrips(cx);
  if (proxy && proxy.draw) proxy.draw(cx, V);
  drawRingDrag(cx, V);
  drawSmart(cx);
  drawSnap(cx);
  drawDynBox(cx);
  posRing();
}
function loop() { if (dirty) { dirty = false; render(); } requestAnimationFrame(loop); }

// nhãn số
function label(c, x, y, text, o = {}) {
  c.save(); c.font = '600 12.5px "Be Vietnam Pro", Arial'; const w = c.measureText(text).width + 16, h = 24;
  x = Math.min(Math.max(x, w / 2 + 4), W - w / 2 - 4); y = Math.min(Math.max(y, h / 2 + 4), H - h / 2 - 4);
  c.fillStyle = o.bg || 'rgba(118,50,247,.94)'; c.beginPath(); c.roundRect(x - w / 2, y - h / 2, w, h, 12); c.fill();
  c.fillStyle = '#fff'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(text, x, y + 0.5); c.restore();
}
// dim tạm khi vẽ (hiện kích thước)
function ghostDim(c, a, b, side = 1, txt, bg) {
  const sa = toS(a), sb = toS(b); const L = dist(a, b); if (L < 1e-6) return;
  const d = norm(sub(sb, sa)), n = mul(perp(d), -side * 18);
  const p = add(sa, n), q = add(sb, n);
  c.save(); c.strokeStyle = C_PRE(); c.globalAlpha = 0.85; c.lineWidth = 1; c.setLineDash([]);
  c.beginPath(); c.moveTo(sa[0], sa[1]); c.lineTo(p[0] + n[0] * 0.25, p[1] + n[1] * 0.25); c.moveTo(sb[0], sb[1]); c.lineTo(q[0] + n[0] * 0.25, q[1] + n[1] * 0.25); c.moveTo(p[0], p[1]); c.lineTo(q[0], q[1]); c.stroke();
  c.restore();
  const m = mid(p, q); label(c, m[0] + n[0] * 0.7, m[1] + n[1] * 0.7, txt || fmtNum(L), bg ? { bg } : undefined);
}

// ================= DIM CHẠY KHI KÉO, DỜI (kiểu Dynamic Input của AutoCAD) =================
// Nam chốt 13/12/2026: kéo nút (giữa cạnh, đỉnh, đầu line…), Move, Copy, Stretch đều hiện dim "Dời" (đã đi bao xa) và dim "Còn" (còn bao xa tới nét gần nhất phía trước theo phương đang kéo)
const C_GAP = 'rgba(192,38,211,.92)';
let gapSc = null; // nét quanh màn hình để dò khoảng còn lại, nhớ theo khung nhìn (afterChange xoá)
function gapScene(skip) {
  const key = `${view.cx}|${view.cy}|${view.z}|${W}|${H}|${[...skip].join(',')}`;
  if (gapSc && gapSc.doc === doc && gapSc.ents === doc.ents && gapSc.n === doc.ents.length && gapSc.key === key) return gapSc.S;
  const va = toW([0, H]), vb = toW([W, 0]), S = [];
  for (const e of doc.ents) {
    if (skip.has(e.id) || !visible(e) || e.t === 'text' || e.t === 'dim' || e.ho || isRoomTag(e)) continue;
    const o = info(e).bb; if (o[2] < va[0] || o[0] > vb[0] || o[3] < va[1] || o[1] > vb[1]) continue;
    flatSegs(info(e).segs, S); if (S.length > 30000) break;
  }
  gapSc = { doc, ents: doc.ents, n: doc.ents.length, key, S }; return S;
}
// phần đang dời của các cặp [hình gốc, hình xem trước]: P điểm đã dời, M đoạn dời cả hai đầu, R đoạn đứng yên (hay chỉ giãn) của chính hình đang sửa
function movGeo(pairs) {
  const P = [], M = [], R = [];
  for (const [o, n] of pairs) {
    if (!n) continue;
    const fo = o ? flatSegs(info(o).segs) : null, fn = flatSegs(info(n).segs), same = fo && fo.length === fn.length;
    for (let i = 0; i < fn.length; i++) {
      const s = fn[i], q = same ? fo[i] : null;
      const ma = !q || Math.hypot(s[0] - q[0], s[1] - q[1]) > 1e-6, mb = !q || Math.hypot(s[2] - q[2], s[3] - q[3]) > 1e-6;
      if (ma) P.push([s[0], s[1]]); if (mb) P.push([s[2], s[3]]);
      (ma && mb ? M : R).push(s);
    }
  }
  return { P, M, R };
}
// khoảng còn lại theo phương u (đơn vị): tia từ điểm đang dời tới đoạn phía trước, và tia ngược từ đầu đoạn phía trước về phần đang dời (góc nhọn đâm vào giữa cạnh)
function gapAlong(P, M, S, u) {
  const cap = (a, k) => (a.length > k ? a.filter((_, i) => i % Math.ceil(a.length / k) === 0) : a);
  P = cap(P, 400); M = cap(M, 400); if (!P.length) return null;
  const nv = [-u[1], u[0]]; let n0 = Infinity, n1 = -Infinity, u0 = Infinity; // khung hành lang phía trước phần đang dời
  for (const p of P) { const pn = p[0] * nv[0] + p[1] * nv[1], pu = p[0] * u[0] + p[1] * u[1]; if (pn < n0) n0 = pn; if (pn > n1) n1 = pn; if (pu < u0) u0 = pu; }
  const F = [];
  for (const s of S) {
    const an = s[0] * nv[0] + s[1] * nv[1], bn = s[2] * nv[0] + s[3] * nv[1];
    if (Math.max(an, bn) < n0 - 1e-6 || Math.min(an, bn) > n1 + 1e-6) continue;
    if (Math.max(s[0] * u[0] + s[1] * u[1], s[2] * u[0] + s[3] * u[1]) <= u0) continue;
    F.push(s); if (F.length > 6000) break;
  }
  let best = null; const eps = 0.5;
  const ray = (p, v, segs, rev) => {
    for (const s of segs) {
      const ex = s[2] - s[0], ey = s[3] - s[1], den = v[0] * ey - v[1] * ex; if (Math.abs(den) < 1e-9 * (Math.hypot(ex, ey) || 1)) continue;
      const wx = s[0] - p[0], wy = s[1] - p[1], t = (wx * ey - wy * ex) / den, k = (wx * v[1] - wy * v[0]) / den;
      if (t > eps && k >= -1e-9 && k <= 1 + 1e-9 && (!best || t < best.L)) { const q = [p[0] + v[0] * t, p[1] + v[1] * t]; best = rev ? { a: q, b: p, L: t } : { a: p, b: q, L: t }; }
    }
  };
  for (const p of P) ray(p, u, F, false);
  if (M.length) { const nu = [-u[0], -u[1]]; for (const s of F) { ray([s[0], s[1]], nu, M, true); ray([s[2], s[3]], nu, M, true); } }
  return best;
}
// vẽ dim "Dời" (base → cur) và dim "Còn" tới nét gần nhất phía trước. skip: id các hình đang dời (không tính làm đích)
function drawLiveDims(c, base, cur, pairs, skip) {
  if (!base || !cur) return; const d = sub(cur, base), L = len(d); if (L < 1e-6) return;
  const u = mul(d, 1 / L), g = movGeo(pairs);
  const S = g.R.length ? gapScene(skip).concat(g.R) : gapScene(skip);
  ghostDim(c, base, cur, 1, `Dời ${fmtNum(L)}`);
  const r = gapAlong(g.P, g.M, S, u); if (!r || r.L < 0.5) return;
  const sb = toS(r.b); c.save(); c.strokeStyle = C_GUIDE(); c.lineWidth = 1.5; c.beginPath(); c.moveTo(sb[0] - 5, sb[1] - 5); c.lineTo(sb[0] + 5, sb[1] + 5); c.moveTo(sb[0] + 5, sb[1] - 5); c.lineTo(sb[0] - 5, sb[1] + 5); c.stroke(); c.restore();
  ghostDim(c, r.a, r.b, -1, `Còn ${fmtNum(r.L)}`, C_GAP);
}
// ô nhập số cạnh con trỏ (Dynamic Input): luôn hiện suốt lệnh có gõ số, và lúc đang cầm nút kéo, cầm hình. Số mờ là số đang theo chuột, gõ là thay, ↵ là áp
function drawDynBox(c) {
  if (!lastSp || gest || panM) return;
  const lt = liveT(); let b = lt && lt.liveBox ? lt.liveBox() : null;
  if (!b && tool && tool.num && (kpBuf || (fromSt && fromSt.ref) || wantsKeypad())) {
    const lab = fromSt && fromSt.ref ? 'Lệch từ mốc' : tool.kpLab ? tool.kpLab() : 'Nhập số';
    let val = tool.dynVal ? tool.dynVal() : null;
    if (val == null) { const bs = tool.base, p = snapRes && snapRes.p; val = bs && p && dist(bs, p) > 1e-9 ? fmtNum(dist(bs, p)) : ''; }
    b = { lab: lab.replace(/\s*\(.*\)$/, '') + (kpPick ? ' ' + KP_ARR[kpPick] : ''), val, typed: kpBuf };
  }
  if (!b) return;
  const typed = !!b.typed, v = typed ? b.typed + '▏' : b.val || '…';
  c.save(); c.font = '500 11.5px "Be Vietnam Pro", Arial'; const wl = c.measureText(b.lab).width;
  c.font = '600 13px "Be Vietnam Pro", Arial'; const wv = Math.max(44, c.measureText(v).width + 14), w = wl + wv + 22, h = 28;
  const tch = lastPT === 'touch';
  let x = lastSp[0] + (tch ? -w / 2 : 22), y = lastSp[1] + (tch ? -96 : 24);
  x = Math.min(Math.max(x, 4), W - w - 4); y = Math.min(Math.max(y, 4), H - h - 4);
  const light = isLight();
  c.fillStyle = light ? 'rgba(255,255,255,.96)' : 'rgba(24,24,32,.94)'; c.strokeStyle = typed ? '#ec4899' : (light ? '#c4b5fd' : '#6d5bd0'); c.lineWidth = 1;
  c.beginPath(); c.roundRect(x, y, w, h, 8); c.fill(); c.stroke();
  c.textBaseline = 'middle'; c.font = '500 11.5px "Be Vietnam Pro", Arial'; c.fillStyle = light ? '#6b7280' : '#a1a1aa'; c.textAlign = 'left'; c.fillText(b.lab, x + 8, y + h / 2 + 0.5);
  const fx0 = x + wl + 14; c.fillStyle = typed ? (light ? '#fff' : '#0b0b10') : (light ? 'rgba(118,50,247,.14)' : 'rgba(118,50,247,.38)');
  c.beginPath(); c.roundRect(fx0, y + 4, wv, h - 8, 5); c.fill(); if (typed) { c.strokeStyle = '#ec4899'; c.stroke(); }
  c.font = '600 13px "Be Vietnam Pro", Arial'; c.fillStyle = typed ? (light ? '#111' : '#fff') : (light ? '#5b21b6' : '#ddd6fe'); c.fillText(v, fx0 + 7, y + h / 2 + 0.5);
  c.restore();
}

// ================= BẮT ĐIỂM =================
let timOn = false; // Copy, Move: tự nhảy vào trục, tim tường, tim cột gần nhất (Nam chốt 14/12/2026)
let snapRes = null; // {p, k, guide:[...]}
// DẤU BẮT ĐIỂM DÙNG CHUNG (Nam chốt 13/12/2026): mọi lệnh gọi snapAt() rồi gán snapRes là có dấu kiểu OSNAP (drawSnap). pinSnap: điểm bắt lúc đặt bút (down), hiện mờ trong lúc kéo để biết góc đầu chốt ở đâu
let pinSnap = null, inDown = false;
let acq = [];
let trackPts = []; // điểm gióng tự có khi đang vẽ (các điểm đã chạm của nét đang vẽ)
let hover = null;
const hide = new Set();
// hình gốc mờ trong lúc xem trước Move, Copy, Xoay, Scale, Mirror, Stretch, kéo hình: vẫn hiện để biết chỗ cũ, vẫn bắt điểm được (khác hide là mất hẳn)
const fade = new Set();
const tolPx = () => (lastPT === 'touch' ? 20 : lastPT === 'pen' ? 16 : 11); // bút iPad khó chạm trúng như chuột, cho rộng hơn
function near(wp, r, fn) { // rê chuột, bắt điểm: chỉ xét hình trong ô lưới quanh con trỏ (chỉ mục không gian), không quét cả bản vẽ
  const E = doc.ents;
  for (const i of viewIdx(wp[0] - r, wp[1] - r, wp[0] + r, wp[1] + r)) {
    const e = E[i]; if (!visible(e) || hide.has(e.id)) continue;
    const bb = info(e).bb;
    if (wp[0] < bb[0] - r || wp[0] > bb[2] + r || wp[1] < bb[1] - r || wp[1] > bb[3] + r) continue;
    fn(e);
  }
}
function entSnapPts(e, out, on = SET.osnap) {
  if (e.ho) return; // hatch chạm vùng: biên trùng nét thật, khỏi bắt điểm lặp
  const push = (p, k) => out.push({ p, k });
  if (e.t === 'line') { if (on.includes('end')) { push(e.a, 'end'); push(e.b, 'end'); } if (on.includes('mid')) push(mid(e.a, e.b), 'mid'); }
  else if (e.t === 'pl' || e.t === 'rect') {
    const s = G.shapeOf(e);
    if (on.includes('end')) for (const p of s.pts) push([p[0], p[1]], 'end');
    for (const g of info(e).segs) {
      if (g.tw) continue;
      if (on.includes('mid')) push(g.k === 'L' ? mid(g.a, g.b) : G.arcMidPt(g.p, g.q, Math.tan((G.normAng(g.ccw ? g.a1 - g.a0 : g.a0 - g.a1)) / 4) * (g.ccw ? 1 : -1)), 'mid');
      if (g.k === 'A' && on.includes('cen')) push(g.c, 'cen');
    }
    if (e.t === 'rect' && on.includes('cen')) { const c = G.rectCorners(e); push(mid(c[0], c[2]), 'cen'); }
    else if (e.t === 'pl' && e.cl && on.includes('cen') && s.pts.length <= 8) push(colCenter(e), 'cen'); // ô SNAP CHUNG (Nam chốt 14/12/2026): mọi hình kín nhỏ (cột, ô chữ nhật vẽ bằng polyline…) đều có điểm tâm, khỏi phân biệt cột hay chưa
  } else if (e.t === 'circle') {
    if (on.includes('cen')) push(e.c, 'cen');
    if (on.includes('end')) for (let i = 0; i < 4; i++) push(add(e.c, mul(dir(i * Math.PI / 2), e.r)), 'qua');
  } else if (e.t === 'arc') {
    if (on.includes('cen')) push(e.c, 'cen');
    const g = info(e).segs[0]; if (on.includes('end')) { push(g.p, 'end'); push(g.q, 'end'); }
    if (on.includes('mid')) { let sw = G.normAng(e.a1 - e.a0); push(add(e.c, mul(dir(e.a0 + sw / 2), e.r)), 'mid'); }
  } else if (e.t === 'text') { if (on.includes('end')) push(e.p, 'ins'); }
  else if (e.t === 'blk') { if (on.includes('end') && e.k !== 'ct-xem') push(e.p, 'ins'); for (const k of info(e).kids) if (k.t !== 'text' && !k.ho && !k.ca) entSnapPts(k, out, on); }
  else if (e.t === 'dim') { const g = info(e).g; if (on.includes('end')) { push(g.d1, 'end'); push(g.d2, 'end'); } }
}
const gridR = (v) => SET.grid > 0 ? Math.round(v / SET.grid) * SET.grid : v;
// sp: điểm màn hình; base: điểm gốc để bắt vuông góc / polar
function snapAt(sp, base, extra) {
  const r = snapCore(sp, base, extra);
  if (inDown && r && r.k && r.k !== 'trk') pinSnap = { p: r.p, k: r.k }; // điểm bắt lúc đặt bút: giữ dấu tới khi nhấc bút
  return r;
}
function snapCore(sp, base, extra) {
  if (forcePt) return { p: forcePt, k: 'from' };
  const wp = toW(sp), tol = tolPx(), r = tol / view.z;
  let best = null, bd = tol;
  const consider = (p, k, pri = 0) => { const s = toS(p); const d = Math.hypot(s[0] - sp[0], s[1] - sp[1]) - pri; if (d < bd) { bd = d; best = { p, k }; } };
  if (SET.snap) {
    const segsNear = [];
    const pts = [];
    near(wp, r, (e) => {
      entSnapPts(e, pts);
      for (const g of info(e).segs) if (!g.tw && G.distSeg(wp, g) < r) segsNear.push(g);
    });
    for (const g of ruSegsNear(wp, r)) segsNear.push(g); // đường thước: bắt Gần nhất, Giao điểm như nét thật
    if (extra) for (const q of extra) pts.push(q);
    for (const q of pts) consider(q.p, q.k, q.k === 'end' || q.k === 'cen' ? 1 : 0);
    // Nam chốt 14/12/2026: chạm vào lòng hình kín nhỏ trên màn hình (cột, ô chữ nhật chưa thành cột…) là bắt tâm, trừ khi con trỏ đang sát góc, trung điểm cạnh. Hình nhỏ nên khỏi phải chạm trúng đúng tâm
    if (SET.osnap.includes('cen')) near(wp, r, (e) => {
      if (!isClosedEnt(e) || e.ho || (e.t === 'pl' && e.v.length > 8)) return; const b = info(e).bb; if (Math.max(b[2] - b[0], b[3] - b[1]) * view.z > 90) return;
      if (e.t === 'circle' ? dist(wp, e.c) > e.r : !G.pointInPoly(wp, G.shapeOf(e).pts)) return;
      const c = colCenter(e), s = toS(c), d = Math.hypot(s[0] - sp[0], s[1] - sp[1]);
      consider(c, 'cen', Math.max(0, d - tol * 0.5));
    });
    // Copy, Move: trục và tim tường gần nhất. Con trỏ nằm trong bề dày tường (hay sát trục) là nhảy vào tim, giao tim với trục là Giao điểm
    if (timOn) {
      const walls = [], axes = []; near(wp, r * 2, (e) => { if (e.t === 'line' && isAxisE(e)) axes.push(e); else if (isClosedEnt(e) && !e.ho && !isCol(e) && e.t !== 'blk' && (isWallL(e.L) || hatchOf(e))) walls.push(e); });
      const half = tol * 0.5, pull = (p, k, q) => { const s = toS(p), d = Math.hypot(s[0] - sp[0], s[1] - sp[1]); if (d <= tol) consider(p, k, Math.max(0, d - half) + (q || 0)); };
      const W = walls.length ? wallAt(wp, walls) : null, M = W ? { k: 'L', a: add(W.a, add(mul(W.u, W.lo), mul(W.n, W.th / 2))), b: add(W.a, add(mul(W.u, W.hi), mul(W.n, W.th / 2))) } : null;
      for (const ax of axes) {
        const g = { k: 'L', a: ax.a, b: ax.b }, f = G.nearestOnSeg(wp, g); if (dist(f, wp) <= r) pull(stepOnSeg(f, g), 'nea', 0.5);
        if (M) for (const x of G.intersect(g, M)) pull(x, 'int', tol * 0.4);
      }
      if (M) {
        const f = G.nearestOnSeg(wp, M); if (dist(f, wp) <= r) pull(stepOnSeg(f, M), 'tim', 0.8);
        pull(M.a, 'tim', tol * 0.3); pull(M.b, 'tim', tol * 0.3); // đầu tim tường
      }
    }
    if (SET.osnap.includes('int') && segsNear.length < 60) {
      for (let i = 0; i < segsNear.length; i++) for (let j = i + 1; j < segsNear.length; j++)
        for (const p of G.intersect(segsNear[i], segsNear[j])) if (!pts.some((q) => (q.k === 'end' || q.k === 'qua') && dist(q.p, p) < 1e-6)) consider(p, 'int', 1.5); // góc polyline, đầu nét chạm nhau: là Điểm cuối, không gọi Giao điểm
    }
    if (base && SET.osnap.includes('per')) for (const g of segsNear) { const f = G.perpFoot(base, g); if (f && dist(f, base) > 1e-6) consider(f, 'per'); }
    if (!best && SET.osnap.includes('nea') && segsNear.length) {
      let bn = null, bdn = Infinity; for (const g of segsNear) { const p = G.nearestOnSeg(wp, g); const d = dist(p, wp); if (d < bdn) { bdn = d; bn = stepOnSeg(p, g); } }
      if (bn) best = { p: bn, k: 'nea' };
    }
  }
  if (best) {
    if (best.k !== 'nea' && !acq.some((a) => dist(a, best.p) < 1e-6)) { acq.push(best.p); if (acq.length > 5) acq.shift(); }
    return best;
  }
  // polar / ortho / dóng hàng
  let p = wp; const guides = [];
  const lines = [];
  if (base) {
    const v = sub(wp, base), L = len(v);
    if (L > 1e-9) {
      let t = ang(v);
      if (SET.ortho) { const q = Math.round(t / (Math.PI / 2)) * (Math.PI / 2); lines.push({ o: base, d: dir(q), lab: Math.round(q * 180 / Math.PI) }); }
      else {
        const step = Math.PI / 12; const q = Math.round(t / step) * step;
        const off = Math.abs(Math.sin(t - q)) * L * view.z;
        if (off < tol) lines.push({ o: base, d: dir(q), lab: Math.round(G.normAng(q) * 180 / Math.PI) % 360 });
      }
    }
  }
  if (SET.snap) for (const a of [...acq, ...trackPts]) {
    const s = toS(a);
    if (Math.abs(s[0] - sp[0]) < tol * 0.8 && Math.abs(s[1] - sp[1]) > tol) lines.push({ o: a, d: [0, 1], trk: true });
    if (Math.abs(s[1] - sp[1]) < tol * 0.8 && Math.abs(s[0] - sp[0]) > tol) lines.push({ o: a, d: [1, 0], trk: true });
  }
  if (lines.length) {
    let done = false;
    if (lines.length >= 2) {
      for (let i = 0; i < lines.length && !done; i++) for (let j = i + 1; j < lines.length && !done; j++) {
        const A = lines[i], B = lines[j]; if (Math.abs(crs(A.d, B.d)) < 1e-6) continue;
        const x = G.lineX(A.o, add(A.o, A.d), B.o, add(B.o, B.d));
        if (x) { const s = toS(x); if (Math.hypot(s[0] - sp[0], s[1] - sp[1]) < tol * 1.5) { p = x; guides.push(A, B); done = true; } }
      }
    }
    if (!done) {
      const A = SET.ortho && base ? lines[0] : lines.reduce((m, l) => { const pr = add(l.o, mul(l.d, dot(sub(wp, l.o), l.d))); const d = dist(pr, wp); return !m || d < m.dd ? { ...l, dd: d } : m; }, null);
      p = add(A.o, mul(A.d, gridR(dot(sub(wp, A.o), A.d)))); guides.push(A);
      // vẽ nét theo hướng thẳng (ortho / polar) tới gần nét có sẵn: cho chạm hẳn vào nét, không dừng cách một khoảng
      if (base && SET.snap && A.o === base) { const t = touchSeg(sp, base, A.d); if (t) return { p: t, k: 'tou', guides }; }
      // gióng từ điểm đã bắt (chưa có điểm gốc) mà con trỏ nằm trên cạnh có sẵn: chốt đúng chỗ gióng cắt cạnh
      if (!base && SET.snap) { const t = guideOnEdge(sp, A); if (t) return { p: t, k: 'tou', guides }; if (nearOnEdge(p, 0.5 / view.z)) return { p, k: 'nea', guides }; } // gióng chạy dọc ngay trên cạnh: vẫn báo đang nằm trên nét
    }
    // gióng (chỉ để canh hàng) không được thắng nét thật: con trỏ đang sát cạnh có sẵn mà điểm gióng lệch khỏi cạnh (vd gióng y=1000, tường y=1003.7) thì bám cạnh, không để khe hở
    if (SET.snap) { // cả khi khoá trục từ điểm gốc (F8): bắt nét thắng khoá trục như OSNAP thắng ORTHO của AutoCAD, Move/Copy nét tới nét kia là khít
      const bn = nearOnEdge(wp, r, true);
      const sd = (q) => { const s = toS(q); return Math.hypot(s[0] - sp[0], s[1] - sp[1]); };
      // điểm gióng xa con trỏ hơn nét đang sát thì bám nét
      if (bn && (!nearOnEdge(p, 0.5 / view.z) || sd(p) > sd(nearOnEdge(wp, r)) + 2)) { for (const g of guides) { const t = guideOnEdge(sp, g); if (t) return { p: t, k: 'tou', guides: [g] }; } return { p: bn, k: 'nea' }; }
    }
    return { p, k: 'trk', guides };
  }
  if (SET.snap) { // con trỏ nằm trên cạnh có sẵn (line, polyline, cạnh tường đã hatch…) mà không gần đầu mút, giao…: bắt Gần nhất, đặt đúng lên nét, cả điểm đầu lẫn điểm sau
    const bn = nearOnEdge(wp, r, true);
    if (bn) return { p: bn, k: 'nea' };
  }
  if (SET.grid > 0) {
    if (base) { const v = sub(wp, base), L = len(v); if (L > 1e-9) return { p: add(base, mul(v, gridR(L) / L)), k: null }; }
    else return { p: [gridR(wp[0]), gridR(wp[1])], k: null };
  }
  return { p: wp, k: null };
}
/* góc đối của chữ nhật (Rectang, Khung khoét, tường chữ nhật, kéo khung xuất): góc chéo tự do, không ép trục X/Y từ góc đầu
   (ép trục thì chữ nhật dẹt về 0, chạm 2 góc không ra hình); vẫn bắt điểm đủ kiểu, gióng ngang dọc từ góc đầu */
function cornerSnap(sp, a) { const t0 = trackPts; trackPts = a ? [...t0, a] : t0; try { return snapAt(sp); } finally { trackPts = t0; } }
/* điểm gần nhất trên cạnh có sẵn trong bán kính r (bỏ chữ, dim) */
function nearOnEdge(wp, r, step) {
  let bn = null, bg = null, bdn = r; near(wp, r, (e) => { if (e.t === 'text' || e.t === 'dim') return; for (const g of info(e).segs) { if (g.tw) continue; const q = G.nearestOnSeg(wp, g); const d = dist(q, wp); if (d < bdn) { bdn = d; bn = q; bg = g; } } });
  return bn && step ? stepOnSeg(bn, bg) : bn;
}
/* Gần nhất (Nam chốt 13/12/2026): khoá đúng vào nét theo phương vuông góc với nét, còn dọc theo nét thì nhảy theo bước lưới
   (nét ngang, đứng: làm tròn toạ độ dọc nét theo lưới như điểm tự do; nét xiên: làm tròn khoảng cách tính từ đầu nét), để số đo ra chẵn, không ra 1688.2.
   Không vượt quá đầu nét; cung tròn giữ nguyên chỗ gần nhất */
function stepOnSeg(q, g) {
  if (!(SET.grid > 0) || !g || g.k !== 'L') return q;
  const d = sub(g.b, g.a), L = len(d); if (L < 1e-9) return q;
  let p;
  if (Math.abs(d[1]) < 1e-9 * L) p = [gridR(q[0]), g.a[1]];
  else if (Math.abs(d[0]) < 1e-9 * L) p = [g.a[0], gridR(q[1])];
  else { const u = mul(d, 1 / L); p = add(g.a, mul(u, gridR(dot(sub(q, g.a), u)))); }
  const t = dot(sub(p, g.a), d) / (L * L);
  return t < 0 ? [g.a[0], g.a[1]] : t > 1 ? [g.b[0], g.b[1]] : p;
}
/* đường gióng A (qua A.o, hướng A.d) cắt cạnh có sẵn gần con trỏ → điểm cắt */
function guideOnEdge(sp, A) {
  const wp = toW(sp), tol = tolPx(), r = tol / view.z; let best = null, bd = tol * 1.5;
  const ray = { k: 'L', a: add(A.o, mul(A.d, -1e9)), b: add(A.o, mul(A.d, 1e9)) };
  near(wp, r, (e) => {
    if (e.t === 'text' || e.t === 'dim') return;
    for (const g of info(e).segs) { if (g.tw || G.distSeg(wp, g) > r) continue; for (const x of G.intersect(ray, g)) { const s = toS(x), dd = Math.hypot(s[0] - sp[0], s[1] - sp[1]); if (dd < bd) { bd = dd; best = x; } } }
  });
  return best;
}
/* tia từ base theo hướng d cắt nét có sẵn ở gần đầu bút (trong 2 lần vùng bắt) → điểm chạm */
function touchSeg(sp, base, d) {
  const wp = toW(sp), R = tolPx() * 2, r = R / view.z; let best = null, bd = R;
  const far = add(base, mul(d, 1e9)), ray = { k: 'L', a: base, b: far };
  near(wp, r, (e) => {
    if (e.t === 'text' || e.t === 'dim') return;
    for (const g of info(e).segs) {
      if (G.distSeg(wp, g) > r) continue;
      for (const x of G.intersect(ray, g)) { if (dist(x, base) < 1e-6) continue; const s = toS(x); const dd = Math.hypot(s[0] - sp[0], s[1] - sp[1]); if (dd < bd) { bd = dd; best = x; } }
    }
  });
  return best;
}
const SN_LAB = { tim: 'Tim tường', end: 'Điểm cuối', mid: 'Trung điểm', cen: 'Tâm', int: 'Giao điểm', per: 'Vuông góc', nea: 'Gần nhất', qua: 'Góc phần tư', ins: 'Điểm chèn', vtx: 'Đỉnh', m2p: 'Giữa 2 điểm', tou: 'Chạm nét', from: 'Từ mốc' };
// hình dấu kiểu OSNAP AutoCAD: vuông = điểm cuối, tam giác = trung điểm, tròn = tâm, thoi = góc phần tư, X = giao, góc vuông = vuông góc, đồng hồ cát = gần nhất
function snapShape(c, p, k, r) {
  c.beginPath();
  if (k === 'end' || k === 'ins' || k === 'vtx' || k === 'from') c.rect(p[0] - r, p[1] - r, 2 * r, 2 * r);
  else if (k === 'mid' || k === 'm2p') { c.moveTo(p[0], p[1] - r - 1); c.lineTo(p[0] + r + 1, p[1] + r - 1); c.lineTo(p[0] - r - 1, p[1] + r - 1); c.closePath(); }
  else if (k === 'cen') c.arc(p[0], p[1], r, 0, G.TAU);
  else if (k === 'tim') { c.arc(p[0], p[1], r, 0, G.TAU); c.moveTo(p[0] - r - 3, p[1]); c.lineTo(p[0] + r + 3, p[1]); c.moveTo(p[0], p[1] - r - 3); c.lineTo(p[0], p[1] + r + 3); }
  else if (k === 'qua') { c.moveTo(p[0], p[1] - r); c.lineTo(p[0] + r, p[1]); c.lineTo(p[0], p[1] + r); c.lineTo(p[0] - r, p[1]); c.closePath(); }
  else if (k === 'int' || k === 'tou') { c.moveTo(p[0] - r, p[1] - r); c.lineTo(p[0] + r, p[1] + r); c.moveTo(p[0] + r, p[1] - r); c.lineTo(p[0] - r, p[1] + r); }
  else if (k === 'per') { c.moveTo(p[0] - r, p[1] - r); c.lineTo(p[0] - r, p[1] + r); c.lineTo(p[0] + r, p[1] + r); c.moveTo(p[0] - r, p[1]); c.lineTo(p[0], p[1]); c.lineTo(p[0], p[1] + r); }
  else if (k === 'nea') { c.moveTo(p[0] - r, p[1] - r); c.lineTo(p[0] + r, p[1] - r); c.lineTo(p[0] - r, p[1] + r); c.lineTo(p[0] + r, p[1] + r); c.closePath(); }
  else { c.moveTo(p[0] - 5, p[1] - 5); c.lineTo(p[0] + 5, p[1] + 5); c.moveTo(p[0] + 5, p[1] - 5); c.lineTo(p[0] - 5, p[1] + 5); }
}
// vẽ dấu có viền nền (nổi trên tường hatch, nét dày) + nhãn ngắn dạng viên thuốc cạnh dấu
function snapMark(c, sp, k, col, lab) {
  const r = 7;
  c.save(); c.setLineDash([]); c.lineJoin = 'miter';
  snapShape(c, sp, k, r); c.strokeStyle = isLight() ? 'rgba(255,255,255,.95)' : 'rgba(0,0,0,.85)'; c.lineWidth = 5; c.stroke();
  snapShape(c, sp, k, r); c.strokeStyle = col; c.lineWidth = 2.2; c.stroke();
  if (lab) {
    c.font = '600 11.5px "Be Vietnam Pro", Arial'; const w = c.measureText(lab).width + 12, h = 19;
    // nhãn bên trái dấu (bên phải dưới là ô số đi theo con trỏ); ngón tay che phía dưới nên cảm ứng đặt nhãn phía trên
    let x = sp[0] - 13 - w, y = lastPT === 'touch' ? sp[1] - 13 - h : sp[1] + 13; if (x < 4) x = sp[0] + 13; if (y + h > H - 4) y = sp[1] - 13 - h; if (y < 4) y = sp[1] + 13;
    c.fillStyle = isLight() ? 'rgba(255,255,255,.94)' : 'rgba(10,12,16,.9)'; c.beginPath(); c.roundRect(x, y, w, h, 9.5); c.fill();
    c.strokeStyle = col; c.lineWidth = 1; c.stroke();
    c.fillStyle = col; c.textBaseline = 'middle'; c.fillText(lab, x + 6, y + h / 2 + 0.5);
  }
  c.restore();
}
// Ô SNAP CHUNG (Nam chốt 14/12/2026): ô vuông nhỏ ở mọi điểm bắt được (góc, trung điểm, tâm…) của mọi hình gần con trỏ, như CAD, khỏi phân biệt cột hay chưa. Dùng chung cho mọi lệnh chọn điểm, kéo nút, kéo hình, kéo trục
function snapBoxes(c, pts) { const h = lastPT === 'touch' ? 5 : 4; c.lineWidth = 1.5; c.globalAlpha = 0.85; for (const p of pts) { const s = toS(p); c.strokeRect(s[0] - h, s[1] - h, 2 * h, 2 * h); } c.globalAlpha = 1; }
function nearSnapPts(sp) {
  const R = (lastPT === 'touch' ? 80 : 60) / view.z, wp = toW(sp), out = [];
  if (SET.snap) near(wp, R, (e) => { if (e.t === 'text' || e.t === 'dim' || out.length > 120) return; const a = []; entSnapPts(e, a); for (const q of a) if (Math.abs(q.p[0] - wp[0]) < R && Math.abs(q.p[1] - wp[1]) < R) out.push(q.p); });
  return out;
}
function drawSnap(c) {
  const s = snapRes, col = C_SNAP();
  if (s && lastSp && !(smartPts && (ringDrag || ptrs.size))) { c.save(); c.strokeStyle = col; snapBoxes(c, nearSnapPts(lastSp).filter((q) => !s.k || dist(q, s.p) > 1e-9)); c.restore(); }
  // điểm đã bắt lúc đặt bút (góc đầu khi kéo một phát): giữ dấu mờ tới khi nhấc bút
  if (pinSnap && ptrs.size && tool && tool.btn !== 'sel' && !(s && dist(s.p, pinSnap.p) < 1e-9)) { c.save(); c.globalAlpha = 0.6; snapMark(c, toS(pinSnap.p), pinSnap.k, col, SN_LAB[pinSnap.k]); c.restore(); }
  if (!s) return;
  const p = toS(s.p);
  if (s.guides) {
    c.save(); c.strokeStyle = C_GUIDE(); c.setLineDash([4, 5]); c.lineWidth = 1; c.globalAlpha = 0.8;
    for (const g of s.guides) { const a = toS(add(g.o, mul(g.d, -1e6))), b = toS(add(g.o, mul(g.d, 1e6))); c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); c.stroke(); if (g.trk) { const o = toS(g.o); c.beginPath(); c.moveTo(o[0] - 4, o[1] - 4); c.lineTo(o[0] + 4, o[1] + 4); c.moveTo(o[0] + 4, o[1] - 4); c.lineTo(o[0] - 4, o[1] + 4); c.stroke(); } }
    c.restore();
  }
  if (s.k && s.k !== 'trk') snapMark(c, p, s.k, col, SN_LAB[s.k] && s.showLab !== false ? SN_LAB[s.k] : null);
  else if (s.guides) snapMark(c, p, 'trk', C_GUIDE(), s.guides.some((g) => g.trk) && !s.guides.some((g) => !g.trk) ? 'Gióng' : null);
}

// ================= CHỌN, GRIP =================
function hitEnt(sp) {
  const wp = toW(sp), r = tolPx() / view.z;
  let best = null, bd = r;
  near(wp, r, (e) => {
    const I = info(e); let d = Infinity;
    // khung callout chỉ bắt ở viền, leader, bóng số: chạm vào trong khung là chọn vật gốc (cửa, tường…) để sửa
    if (I.box && (e.t === 'text' || e.t === 'dim' || e.t === 'blk') && !isCtK(e)) { if (G.pointInPoly(wp, I.box)) d = 0; }
    for (const g of I.segs) d = Math.min(d, G.distSeg(wp, g));
    if (d > r * 0.9 && isCol(e) && (e.t === 'circle' ? dist(wp, e.c) <= e.r : G.pointInPoly(wp, G.shapeOf(e).pts))) d = r * 0.9; // cột: chạm vào lòng cột là chọn (cột nhỏ, khó chạm trúng nét)
    if (e.ho) { d += r * 0.05; if (d >= bd && e.t === 'pl' && G.pointInPoly(wp, e.v)) d = r * 0.95; } // hatch chạm vùng: chạm trong lòng là chọn; sát biên thì nhường cho nét
    if (d < bd || (d === bd && best && sel.has(best.id))) { bd = d; best = e; }
  });
  return best;
}
/* Move, Copy kéo tự do mọi hướng (Nam chốt 14/12/2026): bắt điểm, tim, nét như thường; không có gì để bắt thì làm tròn từng trục X, Y theo bước lưới
   (không làm tròn theo khoảng cách dọc hướng kéo, vì xiên sẽ ra số lẻ) */
function snapFree(sp, b) {
  const o = SET.ortho; SET.ortho = false;
  try {
    const r = snapAt(sp, b, null);
    const polar = r.k === 'trk' && r.guides && r.guides.length && r.guides.every((g) => !g.trk && Math.abs(g.d[0]) > 1e-9 && Math.abs(g.d[1]) > 1e-9); // gióng góc 15° xiên: bỏ, vì ra số lẻ
    if ((r.k && !polar) || !b || !(SET.grid > 0)) return r;
    const v = sub(toW(sp), b); return { p: [b[0] + gridR(v[0]), b[1] + gridR(v[1])], k: null };
  } finally { SET.ortho = o; }
}
/* bắt điểm nhưng chỉ cho đi theo trục X hoặc Y tính từ b (không polar 15°, không gióng xiên) */
function snapAxis(sp, b) {
  const o = SET.ortho; SET.ortho = true;
  try {
    const r = snapAt(sp, b, null); if (r.k === 'from' || ['end', 'mid', 'int', 'cen', 'qua', 'ins', 'vtx', 'tim'].includes(r.k)) return r; // bắt đúng điểm thì dính điểm, không ép trục
    const v = sub(r.p, b); r.p = Math.abs(v[0]) >= Math.abs(v[1]) ? [r.p[0], b[1]] : [b[0], r.p[1]];
    if (r.guides) r.guides = r.guides.filter((g) => Math.abs(g.d[0]) < 1e-9 || Math.abs(g.d[1]) < 1e-9);
    // gióng kéo dài: chỗ trục đang kéo cắt phần kéo dài của các nét thẳng khác → bám vào đó
    if (!r.k || r.k === 'trk' || r.k === 'nea') {
      const u = Math.abs(v[0]) >= Math.abs(v[1]) ? [1, 0] : [0, 1], tol = tolPx() * 1.3;
      const va = toW([0, H]), vb = toW([W, 0]); let best = null, bd = tol;
      for (const e of doc.ents) {
        if (!visible(e) || hide.has(e.id) || e.t === 'dim' || e.t === 'text') continue; const o = info(e).bb;
        if (o[2] < va[0] || o[0] > vb[0] || o[3] < va[1] || o[1] > vb[1]) continue;
        for (const g of info(e).segs) {
          if (g.k !== 'L' || dist(g.a, b) < 1e-6 || dist(g.b, b) < 1e-6) continue; const d = sub(g.b, g.a), L = len(d); if (L < 1e-9) continue; const dn = mul(d, 1 / L);
          const cr = u[0] * dn[1] - u[1] * dn[0]; if (Math.abs(cr) < 1e-6) continue;
          const t = ((g.a[0] - b[0]) * dn[1] - (g.a[1] - b[1]) * dn[0]) / cr, X = add(b, mul(u, t));
          const s2 = toS(X), dd = Math.hypot(s2[0] - sp[0], s2[1] - sp[1]); if (dd < bd) { bd = dd; best = { X, dn }; }
        }
      }
      if (best) return { p: best.X, k: 'ext', guides: [{ o: best.X, d: best.dn }] };
    }
    return r;
  } finally { SET.ortho = o; }
}
function gripsOf(e) {
  const out = [];
  const g = (p, kind, data) => out.push({ p, kind, e, ...data });
  if (isClosedEnt(e) && hatchOf(e) && hatchOf(e) !== 'SOLID') { g(hatchGripP(e), 'hp-o'); const A = e.hl && hatchArrow(e); if (A) g(A.tip0, 'hl-t'); } // gốc lát: kéo tới chỗ bắt điểm (góc phòng, giữa cửa, giữa nhà) là viên đầu tiên đặt ở đó
  if (isRoomTag(e)) { const u = e.u || SET.sc; g(rotP(add(e.p, [e.ow || 9 * u, e.oh || 4.4 * u]), e.p, e.a || 0), 'op-c'); } // ô tên phòng: nút góc kéo to nhỏ ô
  if (e.ho) return out; // hatch chạm vùng: chỉ có nút gốc lát (biên theo vùng đã chạm)
  if (e.t === 'line') { g(e.a, 'ln-a'); g(e.b, 'ln-b'); g(mid(e.a, e.b), 'ln-m'); }
  else if (G.isCloud(e)) { // đám mây: nút kéo trên đường gốc, kéo là cung tự chia lại
    const rv = e.rv;
    if (rv.ci) { g(rv.ci.c, 'cv-c'); for (let i = 0; i < 4; i++) g(add(rv.ci.c, mul(dir(i * Math.PI / 2), rv.ci.r)), 'cv-r'); }
    else if (rv.b.length <= 80) {
      rv.b.forEach((p, i) => g([p[0], p[1]], 'cv-v', { i }));
      const n = rv.b.length; if (!rv.f) for (let i = 0; i < (rv.cl ? n : n - 1); i++) if (!rv.b[i][2]) g(mid(rv.b[i], rv.b[(i + 1) % n]), 'cv-e', { i });
    }
  }
  else if (e.t === 'pl') {
    e.v.forEach((v, i) => g([v[0], v[1]], 'pl-v', { i }));
    const n = e.v.length, m = e.cl ? n : n - 1;
    for (let i = 0; i < m; i++) { const a = e.v[i], b = e.v[(i + 1) % n]; if (!(a[2])) g(mid(a, b), 'pl-e', { i }); else if (dist(a, b) > 1e-6) g(G.arcMidPt(a, b, a[2]), 'pl-b', { i, diamond: true }); } // cạnh cung: thoi hồng ở giữa cung, kéo là phồng, xẹp
    if (plPick && plPick.id === e.id && e.v[plPick.i]) { const h = plFilHandle(e, plPick.i, plPick.is); if (h) g(h.p, 'pl-r', { i: plPick.i, round: true }); }
  } else if (e.t === 'rect') {
    const c = G.rectCorners(e);
    c.forEach((p, i) => g(p, 'rc-c', { i }));
    for (let i = 0; i < 4; i++) g(mid(c[i], c[(i + 1) % 4]), 'rc-e', { i });
    const u = dir(e.a || 0); const sw = Math.sign(e.w) || 1;
    const rr = Math.max(e.r || 0, 22 / view.z);
    g(add(c[3], mul(u, Math.min(rr, Math.abs(e.w) / 2) * sw)), 'rc-r', { round: true });
    const tm = mid(c[2], c[3]), vv = norm(sub(c[3], c[0])); g(add(tm, mul(vv, 22 / view.z)), 'rc-k', { diamond: true });
  } else if (e.t === 'circle') { g(e.c, 'ci-c'); for (let i = 0; i < 4; i++) g(add(e.c, mul(dir(i * Math.PI / 2), e.r)), 'ci-r'); }
  else if (e.t === 'arc') { g(e.c, 'ci-c'); g(add(e.c, mul(dir(e.a0), e.r)), 'ar-a'); g(add(e.c, mul(dir(e.a1), e.r)), 'ar-b'); g(arcMidOf(e), 'ar-m'); }
  else if (isStair(e)) { g(e.p, 'bk-p'); for (const h of stGrips(e)) g(h.p, h.kind, h); }
  else if (isCtK(e)) { g(e.p, 'bk-p'); const hw = e.ct.w / 2, hh = e.ct.h / 2; for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) g(blkL2W(e, [sx * hw, sy * hh]), 'ctk-c', { sx, sy }); g(blkL2W(e, e.ct.b), 'ctk-b', { round: true }); }
  else if (isCtV(e)) g(e.p, 'bk-p');
  else if (isHd(e)) { const b = hdEnd(e); g(e.p, 'hd-a'); g(b, 'hd-b'); g(mid(e.p, b), 'hd-m', { round: true }); } // mũi tên hướng, dốc: 2 đầu + giữa (dời)
  else if (e.t === 'blk') { g(e.p, 'bk-p'); if (e.w && e.d) { const ux = dir(e.a || 0), uy = perp(ux); for (const sg of [1, -1]) { g(add(e.p, mul(ux, sg * e.w / 2)), 'bk-w', { sg }); g(add(e.p, mul(uy, sg * e.d / 2)), 'bk-d', { sg }); } } }
  else if (e.t === 'text') {
    g(e.p, 'tx-p'); if (e.ld) { g(e.ld[0], 'ld-t'); g(e.ld[1], 'ld-e'); }
    if (!e.ar) { const B = textBox(e), L = (e.at || 'bl')[1] === 'r'; g(L ? mid(B[0], B[3]) : mid(B[1], B[2]), 'tx-w', { diamond: true }); } // kéo bề rộng khung, chữ tự xuống dòng
  }
  else if (e.t === 'dim' && e.k) { const G2 = info(e).g; g(e.k === 'ang' && G2.c ? add(G2.c, mul(dir(ang(sub(G2.d1, G2.c)) + G2.val / 2), dist(G2.d1, G2.c))) : e.q, 'dm-q'); } // dim góc, bán kính: một nút kéo cung / chữ
  else if (e.t === 'dim') { const G2 = info(e).g; g(e.p1, 'dm-1'); g(e.p2, 'dm-2'); g(mid(G2.d1, G2.d2), 'dm-q'); }
  return out;
}
function allGrips() { const s = selEnts().filter((e) => !lkd(e)); if (s.length > 1 || $('hpick')) return []; /* đang mở bảng hatch: ẩn điểm mốc */ /* chọn từ 2 vật: không hiện nút điểm cho gọn */ return s.flatMap(gripsOf); }
function hitGrip(sp) { const tol = tolPx() + 2; let best = null, bd = tol; for (const g of allGrips()) { const s = toS(g.p); const d = Math.hypot(s[0] - sp[0], s[1] - sp[1]); if (d < bd) { bd = d; best = g; } } return best; }
let hotGrip = null;
function drawGrips(c) {
  const gs = allGrips().filter((g) => !hide.has(g.e.id) && !fade.has(g.e.id)); if (!gs.length) return;
  const big = lastPT === 'touch' ? 6 : 4.5;
  if (plPick && !hide.has(plPick.id)) { const e = byId(plPick.id); if (e && e.t === 'pl' && sel.has(e.id)) { c.save(); c.strokeStyle = '#F44BCC'; c.lineWidth = 2; for (const j of plPick.is) { const v = e.v[j]; if (!v) continue; const p = toS(v); c.beginPath(); c.arc(p[0], p[1], big + 7, 0, G.TAU); c.stroke(); } c.restore(); } }
  for (const g of gs) {
    const p = toS(g.p);
    c.save(); c.lineWidth = 1.5; c.strokeStyle = '#fff';
    c.fillStyle = hotGrip && hotGrip.kind === g.kind && hotGrip.i === g.i && hotGrip.e === g.e ? '#ef4444' : g.round || g.diamond ? '#F44BCC' : '#3b82f6';
    c.beginPath();
    if (g.round) c.arc(p[0], p[1], big + 1.5, 0, G.TAU);
    else if (g.diamond) { const r = big + 2.5; c.moveTo(p[0], p[1] - r); c.lineTo(p[0] + r, p[1]); c.lineTo(p[0], p[1] + r); c.lineTo(p[0] - r, p[1]); c.closePath(); }
    else c.rect(p[0] - big, p[1] - big, big * 2, big * 2);
    c.fill(); c.stroke(); c.restore();
  }
}

// ================= CÔNG CỤ =================
// chip phụ (more: true) gom vào nút "Thêm" cho thanh nhắc gọn (Nam báo 14/12/2026: Dim ra cả mớ chip choán nửa màn hình điện thoại)
let chipMore = false;
const prompt = (text, chips) => {
  $('prompt').hidden = !text; $('prompt').classList.toggle('wide', !!(tool && tool.wideChips)); $('pText').textContent = text || '';
  const box = $('pChips'); box.innerHTML = '';
  chips = chips || [];
  const extra = chips.filter((c) => c.more);
  if (extra.length) {
    const main = chips.filter((c) => !c.more), tog = { t: tool && tool.wideChips ? (chipMore ? '▴' : '▾') : chipMore ? 'Thu gọn ▴' : 'Thêm ▾', aria: chipMore ? 'Thu gọn' : 'Thêm tuỳ chọn', mt: true, f: () => { chipMore = !chipMore; refreshPrompt(); } };
    if (tool && tool.wideChips) { const ok = main.pop(); main.push(tog, ok); chips = chipMore ? [...main, ...extra] : main; } // mũi tên nằm trước ✓ cho chip gọn 2 hàng
    else chips = chipMore ? [...main, tog, ...extra] : [...main, tog];
  }
  for (const ch of chips) {
    const b = document.createElement('button'); b.type = 'button'; b.textContent = ch.t; if (ch.aria) { b.setAttribute('aria-label', ch.aria); b.title = ch.aria; } if (ch.on) b.classList.add('on'); if (ch.go) b.classList.add('go'); if (ch.mt) b.classList.add('mt'); if (ch.more) b.classList.add('more');
    b.onclick = (ev) => { ev.stopPropagation(); ch.f(); }; box.appendChild(b);
  }
};
// ---------- From: lấy điểm lệch từ một điểm mốc (như lệnh from của CAD) ----------
let fromSt = null, forcePt = null, lastSp = null;
const fromOK = () => !!(tool && tool.num && !tool.noFrom && tool.btn !== 'array' && tool.btn !== 'stair' && (tool.btn !== 'sel' || 'base' in tool));
function startFrom() { if (!fromOK()) { toast('From dùng khi đang vẽ hoặc Move, Copy'); return; } fromSt = { ref: null }; refreshPrompt(); redraw(); }
function cancelFrom() { fromSt = null; refreshPrompt(); redraw(); }
function feedPoint(pt) {
  const sp = toS(pt), ev = { pointerType: lastPT, button: 0, shiftKey: false, preventDefault() {}, stopPropagation() {} };
  forcePt = pt; try { tool.down(sp, ev); tool.up(sp, ev); } finally { forcePt = null; }
  refreshPrompt(); redraw();
}
function fromNumber(str) {
  const ref = fromSt.ref, hv = lastSp ? sub(toW(lastSp), ref) : null;
  const v = parseVec(str, kpDir || hv, ref); if (!v) return false;
  fromSt = null; feedPoint(add(ref, v.rel)); return true;
}
function refreshPrompt() {
  if (pendCmd && toolName === 'sel') { const [t, c] = pendPrompt(); prompt(t, c); }
  else if (fromSt) prompt(fromSt.ref ? 'From: gõ khoảng lệch từ điểm mốc (600 + mũi tên, hoặc 300,200)' : 'From: chạm điểm mốc', [{ t: 'Huỷ From', f: cancelFrom }]);
  else if (tool && tool.prompt) { const [t, c] = tool.prompt(); prompt(t, fromOK() ? [...(c || []), { t: 'From', f: startFrom, more: (c || []).some((x) => x.more) }] : c); } else prompt('');
  updKeypad();
}
// mã lệnh của công cụ vừa bật (để Space, Enter lặp lệnh vừa dùng; nút trên thanh công cụ, phím một chữ cũng tính)
const TOOL_CMD = { line: 'line', rect: 'rect', circle: 'circle', arc: 'arc', wallax: 'wall', tc: 'tc', col: 'col', hvung: 'hatch', dovl: 'dovl', text: 'text', leader: 'leader', so: 'so', dim: 'dim', dimq: 'dimq', dimang: 'dimang', dimrad: 'dimrad', level: 'level', axis: 'axis', giong: 'giong', thuoc: 'thuoc', callout: 'callout', cloud: 'cloud', stair: 'stair', tkb: 'tkb', measure: 'measure', brk: 'brk', stretch: 'stretch', offset: 'offset', array: 'array', mprop: 'mprop' };
const toolCmd = (name, o) => name === 'xf' ? (CMD[o && o.kind] ? o.kind : null) : name === 'trim' ? (o && o.ext ? 'extend' : 'trim') : TOOL_CMD[name] || null;
let pendCmd = null, lastCmd = null; // pendCmd: lệnh gõ tắt cần chọn hình, đang chờ ae chọn rồi Space / Enter / chuột phải; lastCmd: lệnh vừa dùng (Space, Enter lặp lại)
let toolName = 'sel';
function setTool(name, opts) {
  fromSt = null; toolName = name; pendCmd = null; chipMore = false;
  if (tool && tool.end) tool.end();
  hide.clear(); fade.clear(); snapRes = null; pinSnap = null; ruSel = null; ruDrag = null; kpBuf = ''; kpPick = null; hotGrip = null;
  const mk = TOOLS[name];
  tool = mk ? mk(opts || {}) : null;
  { const ci = tool && toolCmd(name, opts); if (ci) lastCmd = ci; }
  for (const b of document.querySelectorAll('[data-tool]')) b.classList.toggle('on', b.dataset.tool === (tool && tool.btn || 'sel'));
  refreshPrompt(); updCtx(); redraw();
}
const finishBtn = (f) => ({ t: '✓', aria: 'Xong', go: true, f });

// ---------- Chọn ----------
const dragRot = (s) => (e) => s.rk ? G.transform(e, 'rot', { c: s.base, t: s.rk * Q90 }) : e; // hình đang kéo đã bấm ↑ mấy lần
// gõ số khi đang cầm nút kéo / cầm hình (kiểu dynamic input của AutoCAD): một số là khoảng dời theo hướng đang kéo, "x,y" là dời theo X, Y
function liveApply(st, quiet) {
  const str = String(st.nb).trim(); if (!str || str === '-' || str === '+') return false;
  const v = splitNums(str); if (!v.length || v.length > 2 || !v.every(isFinite)) { if (!quiet) toast('Số chưa đúng'); return false; }
  const grip = st.mode === 'grip', base = grip ? st.g.p : [0, 0], m = grip ? (st.mcur || st.cur) : (st.md || st.d), dv = m ? sub(m, base) : [0, 0];
  const u = len(dv) > 1e-9 ? (!grip && SET.ortho ? dir(Math.round(ang(dv) / (Math.PI / 2)) * (Math.PI / 2)) : norm(dv)) : null; // kéo hình mà đang khoá phương (F8): gõ một số là đi đúng ngang, dọc gần hướng kéo nhất, tay lệch vài độ không làm lệch số
  let rel = v.length > 1 ? signedXY(str, grip ? quadOf(base, m) : sgOf(dv)) : u ? mul(u, v[0]) : null;
  if (!rel) { if (!quiet) toast('Rê chuột về hướng cần kéo rồi gõ số'); return false; }
  if (grip) { st.cur = add(base, rel); gripApply(st, false); } else st.d = rel;
  return true;
}
// thả hình đang kéo ở chế độ copy: bản gốc đứng yên, thêm bản mới dời d, chọn các bản mới
function dragCopy(srcs, d) {
  const gm = new Map(), nids = []; snapshot();
  const an = autoNo(srcs.map((e) => G.transform(e, 'move', { d }))); // ký hiệu có số: bản mới lấy số kế tiếp chưa dùng
  for (const n of an.out) { delete n.id; delete n.lk; if (n.gid) { if (!gm.has(n.gid)) gm.set(n.gid, (Date.now() % 1e9) + Math.floor(Math.random() * 1e3) + gm.size * 7919); n.gid = gm.get(n.gid); } addEnt(n); nids.push(n.id); }
  sel = new Set(nids); afterChange(); keepNoToast(an.chg, `Đã copy ${nids.length} đối tượng`);
}
// kéo hình: đang copy thì bản gốc không mờ (vẫn ở chỗ cũ), dời thì chỗ cũ mờ đi
function dragFade(st) { const cp = st.cp || st.ch; for (const e of st.ents) cp ? fade.delete(e.id) : fade.add(e.id); }
function liveReset(st) { if (st.mode === 'grip') { if (st.mcur) { st.cur = st.mcur; gripApply(st, false); } } else if (st.md) st.d = st.md; } // bỏ số: về theo chuột
// nút kéo được hiện dim Dời, dim Còn: đầu, giữa line; đỉnh, giữa cạnh polyline; cạnh, góc rectang; tâm tròn; điểm đặt block
const LIVE_GRIP = /^(ln-[abm]|pl-[ve]|rc-[ce]|ci-c|bk-p)$/;
// Kéo khung chọn (Nam 18/12/2026: điện thoại, iPad một ngón kéo là dời màn hình, phải giữ lâu mới ra khung): bấm đúp nút Chọn là bật / tắt.
// Bật: một ngón kéo từ chỗ trống, hay từ hình chưa chọn, là quét khung chọn; hai ngón dời, phóng màn hình; kéo hình đang chọn vẫn là dời hình.
let BOXSEL = localStorage.getItem('sadcu-keochon') === '1';
function boxSelSync() { const b = document.querySelector('[data-tool="sel"]'); if (b) { b.classList.toggle('kv', BOXSEL); b.title = BOXSEL ? 'Chọn · đang Kéo khung chọn (bấm đúp để tắt)' : 'Chọn (V / Esc) · bấm đúp: Kéo khung chọn'; } }
function boxSelToggle() {
  BOXSEL = !BOXSEL; localStorage.setItem('sadcu-keochon', BOXSEL ? '1' : '0'); boxSelSync();
  toast(BOXSEL ? 'Kéo khung chọn: BẬT. Một ngón kéo là quét khung, hai ngón dời màn hình. Bấm đúp nút Chọn để tắt' : 'Kéo khung chọn: TẮT. Một ngón kéo lại là dời màn hình');
}
function selTool() {
  let st = null, pickPiv = false; // {mode:'grip'|'drag'|'box'|'pan', ...}
  let lastTap = { t: 0, id: null };
  const T = {
    btn: 'sel', grips: true,
    // chạm nút tròn "kéo to, nhỏ chữ" mà không kéo: tính như một lần chạm vào chữ, chạm đúp là sửa chữ (chữ nhỏ bị nút này che kín)
    tapEdit(sp) {
      const now = performance.now(), w = toW(sp), e0 = lastTap.id != null ? byId(lastTap.id) : null;
      if (now - lastTap.t < 380 && e0 && sel.has(e0.id)) { const tx = e0.t === 'blk' ? ((e0.k === 'cote' || (KH_DEF[e0.k] || '') !== '') && !lkd(e0) ? e0 : null) : dblTx(e0, e0.id, w); if (tx) { lastTap = { t: 0 }; editText(tx, w); return true; } }
      const one = selEnts().find((e) => e.t === 'text' || isSo(e)); lastTap = { t: now, id: one ? one.id : null }; return false;
    },
    // kéo hình kiểu SketchUp (Nam chốt 13/12/2026): đang kéo mà bấm nhả Ctrl là chuyển qua lại Copy (bản gốc đứng yên, thả ra là bản copy), giữ Ctrl lúc thả cũng là copy
    ctrlTap() { if (!st || st.mode !== 'drag') return false; st.cp = !st.cp; dragFade(st); return true; },
    ctrlUp() { if (st && st.mode === 'drag' && st.ch && st.nb) st.cp = true; }, // giữ Ctrl gõ số rồi nhả Ctrl: vẫn là copy
    rot90() { // đang kéo hình (chuột giữ) thì xoay quanh điểm đang cầm, thả ra mới ghi; không thì xoay vùng chọn
      if (st && st.mode === 'drag') { st.rk = ((st.rk || 0) + 1) % 4; st.d = smartMove(st.ents.map(dragRot(st)), st.d0 || [0, 0]); return; }
      if (sel.size) { const es = selEnts(); if (es.every((e) => e.ho)) hatchRot90(es); else rotSel90(); }
    },
    prompt: () => {
      if (!sel.size) return ruSelOk() ? ruSelPrompt() : ['', []];
      if (sel.size === 1 && isLibFurn(byId([...sel][0]))) return ['', []]; // chọn 1 món đồ thư viện: ẩn thanh gợi ý (Nam 14/12/2026)
      if (pickPiv) return ['Chạm điểm quay (có bắt điểm), Esc là thôi', [{ t: 'Thôi', f: () => { pickPiv = false; refreshPrompt(); redraw(); } }]];
      const pv = pivOf();
      const r90 = selEnts().some((e) => !lkd(e)) ? [{ t: '90°', f: () => { rotSel90(); redraw(); } }, // như phím ↑ trên máy tính
        pv ? { t: 'Điểm quay ✕', on: true, f: () => { rotPiv = null; refreshPrompt(); redraw(); } } : { t: 'Điểm quay', f: () => { pickPiv = true; refreshPrompt(); redraw(); } }] : [];
      const nums = sel.size <= 400 && selEnts().some((e) => !lkd(e) && numSlot(e)) ? [{ t: 'Copy tăng số', f: () => setTool('xf', { kind: 'copy', inc: true }) }, { t: 'Đánh lại số', f: () => setTool('renum') }] : [];
      const cnt = sel.size > 1 || (sel.size === 1 && !isTk(byId([...sel][0]))) ? (tkHas(selEnts()) ? [{ t: 'Đếm block', f: () => setTool('tkb', { ids: [...sel] }) }] : []) : [];
      if (!(sel.size === 1 && isTk(byId([...sel][0]))) && lsHas(selEnts())) cnt.push({ t: 'Kê lát sàn', f: () => setTool('lsb', { ids: [...sel] }) });
      { const nl = sel.size <= 50 ? selEnts().filter((e) => !lkd(e) && lsLabOk(e) && !lsLabOf(e)) : []; if (nl.length) cnt.push({ t: 'Ghi m² sàn', f: () => { snapshot(); const k = lsLabAdd(nl); afterChange(); refreshPrompt(); redraw(); toast(`Đã ghi vật liệu + m² vào ${k} vùng. Đổi mẫu, sửa biên là chữ tự đổi`); } }); } // hatch sàn chưa có nhãn vật liệu
      const hes = selEnts().filter((e) => !lkd(e) && isClosedEnt(e) && hatchOf(e) && hatchOf(e) !== 'SOLID');
      const hch = hes.length ? [{ t: 'Xoay mẫu 90°', f: () => hatchRot90(hes) }, { t: 'Gốc lát x,y', f: () => setTool('hporg', { ids: hes.map((e) => e.id) }) }, ...(hes.some((e) => canAlign(hatchOf(e))) ? [{ t: 'Tự canh', f: () => hatchAuto(hes) }] : []), { t: 'Hướng lát', on: hes.every((e) => e.hl), f: () => hatchArrowToggle(hes) }, ...(hes.some((e) => e.hl) ? [{ t: 'Mũi tên nhỏ', f: () => hatchArrowSize(hes, 0.8) }, { t: 'Mũi tên to', f: () => hatchArrowSize(hes, 1.25) }] : [])] : [];
      const cv = selEnts().filter((e) => !isTFr(e) && colConvOk(e)), cvc = cv.length && cv.length <= 200 ? [{ t: (matchMedia('(pointer: fine) and (min-width: 1024px)').matches ? 'Chuyển thành cột' : '>cột') + (cv.length > 1 ? ` (${cv.length})` : ''), f: () => { const ids = colConvert(cv); if (ids.length) { sel = new Set(ids.filter((id) => byId(id))); updCtx(); refreshPrompt(); redraw(); } } }] : [];
      const kw = cv.length && cv.length <= 50 ? cv.filter((e) => !hatchOf(e) && boxWalls(e).length) : [], kwc = kw.length ? [{ t: kw.length > 1 ? `Khoét tường (${kw.length})` : 'Khoét tường', f: () => boxCutSel(kw) }] : [];
      const tcc = tcSelChips();
      const tail = [...tcc, ...kwc, ...cvc, ...hch, ...nums, ...cnt, ...(selEnts().every((e) => e.ho || isSo(e)) || selEnts().every((e) => e.t === 'text' || isTFr(e)) ? [] : r90)]; // chữ, số tròn: không chip 90°, Điểm quay (Nam 14/12/2026 bỏ xoay khi chọn chữ); bỏ chip Bỏ chọn cho gọn một hàng (Esc / chạm chỗ trống vẫn bỏ chọn)
      const one = sel.size === 1 ? byId([...sel][0]) : null;
      const wc = wallSelChips(); if (wc) return [wc[0], [...wc[1], ...tail]];
      const tci = tcSelInfo(); if (tci) return [tci[0], [...tci[1], ...tcc, ...kwc, ...cvc, ...nums, ...cnt]]; // vách TC: bỏ chip lát, xoay 90°, điểm quay (không hợp với vách)
      if (one && isCol(one)) return [`Cột ${colSize(one)}${one.cax ? ' ở giao trục, kéo trục là cột chạy theo' : ''}: dời, xoá cột là tường tự liền lại`, tail];
      if (one && !lkd(one) && !one.ho && (one.t === 'pl' || one.t === 'rect') && !G.isCloud(one)) { // bo, vát góc: chọn kiểu ngay trên thanh nhắc
        const mode = [{ t: 'Bo góc', on: FILMODE === 'bo', f: () => setFilMode('bo') }, { t: 'Vát', on: FILMODE === 'vat', f: () => setFilMode('vat') }];
        const sz = rsOk(one) ? [{ t: rsLab(one), go: true, f: () => setTool('rsize', { id: one.id }) }, ...rsWallChips(one)] : []; // Nam 21/12/2026: chọn hình chữ nhật là gõ ngay rộng,cao mới
        if (one.t === 'rect') return [`Chạm ô ${rsLab(one)} (hoặc gõ số luôn) để đổi rộng,cao · kéo nút hồng để ${FILMODE === 'bo' ? 'bo' : 'vát'} góc`, [...sz, ...mode, ...tail]];
        const pk = plPick && plPick.id === one.id ? plPick.is.length : 0, ac = allCorners(one);
        const pickAll = { t: pk && pk === ac.length ? 'Bỏ chọn góc' : 'Chọn hết góc', f: () => { plPick = pk && pk === ac.length ? null : (ac.length ? { id: one.id, is: ac, i: ac[ac.length - 1] } : null); if (!ac.length) toast('Hình này không có góc nào bo, vát được'); refreshPrompt(); redraw(); } };
        const hold = lastPT === 'mouse' ? 'giữ lâu hay Ctrl+bấm nút' : 'giữ lâu nút';
        if (sz.length && !pk) return [`Chạm ô ${rsLab(one)} (hoặc gõ số luôn) để đổi rộng,cao · chạm đỉnh để bo, vát`, [...sz, ...mode, ...tail]];
        return [pk ? `${pk} góc · kéo nút hồng để ${FILMODE === 'bo' ? 'bo' : 'vát'}, chạm nó để gõ số` : `Chạm các đỉnh cần bo, vát · ${hold}: thêm, xoá đỉnh, thành cung${one.cl ? '' : ' · chạm nút đầu: đổi dài'}`, ac.length ? [...mode, pickAll, ...tail] : tail];
      }
      const rc = cloudSelChips(); if (rc) return [rc[0], [...rc[1], ...tail]];
      const sc = stSelChips(); if (sc) return [sc[0], [...sc[1], ...tail]];
      const hc = hdSelChips(); if (hc) return [hc[0], [...hc[1], ...tail]];
      const gc = gridSelChips(); if (gc) return [gc[0], [...gc[1], ...tail]];
      const cc = ctSelChips(); if (cc) return [cc[0], [...cc[1], ...tail]];
      const tc = tkSelChips(); if (tc) return [tc[0], [...tc[1], ...tail]];
      const lcc = lcSelChips(); if (lcc) return [lcc[0], [...lcc[1], ...tail]];
      const nc = ngSelChips(); if (nc) return [nc[0], [...nc[1], ...tail]];
      const lc = nlSelChips(); if (lc) return [lc[0], [...lc[1], ...tail]];
      if (one && !lkd(one) && (one.t === 'line' || one.t === 'arc')) return [one.t === 'line' ? `Line dài ${fmtNum(dist(one.a, one.b))} · chạm nút đầu: gõ dài mới, +200, -200 · ${lastPT === 'mouse' ? 'giữ lâu hay Ctrl+bấm' : 'giữ lâu'} nút giữa: thêm đỉnh, thành cung` : `Cung dài ${fmtNum(lenInfo(one).L)} · chạm nút đầu cung: gõ dài mới, +200, -200`, tail];
      return [`Đang chọn ${sel.size} đối tượng`, tail];
    },
    endKey() { if (pickPiv) { pickPiv = false; return true; } return false; },
    down(sp, ev) {
      if (pickPiv) { st = { mode: 'piv', sp }; return; }
      const g = hitGrip(sp);
      if (g) {
        if (gmOk(g) && (ev.ctrlKey || ev.metaKey) && ev.pointerType === 'mouse') { st = { mode: 'held' }; gripMenu(g, sp); return; } // máy tính: Ctrl+bấm nút là mở menu đỉnh ngay
        const s0 = st = { mode: 'grip', g, sp, orig: structuredClone(g.e), moved: false }; hotGrip = g;
        if (gmOk(g)) s0.hold = setTimeout(() => { if (st === s0 && !s0.moved) { st = { mode: 'held' }; hotGrip = null; hide.clear(); gripMenu(g, sp); redraw(); } }, 500); // giữ lâu nút (tay, bút, chuột): menu thêm, xoá đỉnh, thành cung, đổi dài
        return;
      }
      const e = hitEnt(sp); if (ruSel != null) { ruSel = null; refreshPrompt(); redraw(); }
      if (e) { st = { mode: 'ent', e, sp, base: snapAt(sp).p, was: sel.has(e.id), moved: false, bx: BOXSEL && !sel.has(e.id) }; return; }
      const ri = ruHit(sp); if (ri != null && !BOXSEL) { st = { mode: 'ru', i: ri, sp, moved: false }; return; } // chạm, kéo đường thước
      if (ev.pointerType === 'touch' && !BOXSEL) st = { mode: 'pan', sp, v0: { ...view }, t0: performance.now() };
      else st = { mode: 'box', sp, cur: sp };
    },
    move(sp, ev) {
      if (pickPiv) { snapRes = snapAt(sp); redraw(); return; }
      if (!st) { const e = hitEnt(sp); if (e !== hover) { hover = e; redraw(); } return; }
      if (st.mode === 'held') return;
      const moved = Math.hypot(sp[0] - st.sp[0], sp[1] - st.sp[1]) > (ev.pointerType === 'touch' ? 9 : 4);
      if (st.mode === 'pan') {
        if (!st.moved && !moved && performance.now() - st.t0 > 450) { st = { mode: 'box', sp: st.sp, cur: sp }; return; }
        if (moved) st.moved = true;
        if (st.moved) { view.cx = st.v0.cx - (sp[0] - st.sp[0]) / view.z; view.cy = st.v0.cy + (sp[1] - st.sp[1]) / view.z; redraw(); }
        return;
      }
      if (st.mode === 'box') { st.cur = sp; redraw(); return; }
      if (!st.moved && !moved) return;
      st.moved = true;
      if (st.mode === 'ru') { // kéo đường thước: dời vuông góc, bắt điểm như thường (khoảng đúng tới điểm bắt), không thì theo bước lưới; Ctrl là copy
        const g = ruList()[st.i]; if (!g) return; const n = [-g.d[1], g.d[0]];
        ruDrag = ruDrag || { i: st.i, o: g.o, d: g.d, off: 0 }; ruDrag.ch = !!(ev && (ev.ctrlKey || ev.metaKey));
        snapRes = snapAt(sp); const v = dot(sub(snapRes.p, g.o), n); ruDrag.off = snapRes.k && snapRes.k !== 'trk' ? Math.round(v * 10) / 10 : SET.grid > 0 ? gridR(v) : Math.round(v); ruDrag.at = snapRes.p;
        redraw(); return;
      }
      if (st.mode === 'ent' && st.bx) { st = { mode: 'box', sp: st.sp, cur: sp }; redraw(); return; } // đang Kéo khung chọn: kéo từ hình chưa chọn là quét khung
      if (st.mode === 'ent') { // kéo để di chuyển
        if (lkd(st.e)) { if (!st.warned) { st.warned = true; toast('Đối tượng đang khoá, mở khoá trên thanh nổi để sửa'); } return; }
        if (!sel.has(st.e.id)) { if (!ev.shiftKey) sel.clear(); sel.add(st.e.id); updCtx(); }
        st = { mode: 'drag', sp: st.sp, base: st.base, ents: selEnts().filter((e) => !lkd(e)), moved: true };
        for (const e of st.ents) fade.add(e.id); // chỗ cũ mờ đi, bản kéo đi theo tay
      }
      if (st.mode === 'drag') {
        if (ev && !!ev.ctrlKey !== !!st.ch) { st.ch = !!ev.ctrlKey; dragFade(st); refreshPrompt(); }
        snapRes = null; st.d0 = sub(toW(sp), toW(st.sp)); st.d = st.md = smartMove(st.ents.map(dragRot(st)), st.d0); if (st.nb) liveApply(st, 1); redraw(); return;
      }
      if (st.mode === 'grip' && st.g.kind === 'ln-m' && isAxisE(st.g.e)) { // nút giữa trục: chỉ dời vuông góc với trục, giữ nguyên hai đầu trong khung lưới, hít tim cột, tim tường, mép
        const L = st.orig, hz = Math.abs(L.a[1] - L.b[1]) < 1e-6, vt = Math.abs(L.a[0] - L.b[0]) < 1e-6;
        if (hz || vt) { const q = sub(toW(sp), st.g.p), d = smartMove([L], hz ? [0, q[1]] : [q[0], 0]); snapRes = null; st.cur = st.mcur = add(st.g.p, d); st.sk = null; st.sg = false; gripApply(st, false); if (st.nb) liveApply(st, 1); redraw(); return; }
      }
      if (st.mode === 'grip') { snapRes = /^st-/.test(st.g.kind) ? snapAt(sp, null, null) : ['rc-c', 'rc-r', 'rc-k', 'ld-t', 'bk-w', 'bk-d', 'dm-1', 'dm-2'].includes(st.g.kind) ? snapAt(sp, st.g.p, null) : snapAxis(sp, st.g.p); if (/^dm-[12]$/.test(st.g.kind) && (snapRes.k === 'trk' || !snapRes.k)) snapRes = { p: toW(sp), k: null }; st.cur = st.mcur = snapRes.p; st.sk = snapRes.k; st.sg = !!snapRes.guides; gripApply(st, false); if (st.nb) liveApply(st, 1); redraw(); }
    },
    up(sp, ev) {
      if (!st) return;
      if (st.nb && !st.done && (st.mode === 'grip' || st.mode === 'drag')) liveApply(st); // thả chuột khi đã gõ số: dời đúng số
      const s = st; st = null; snapRes = null; hotGrip = null; clearTimeout(s.hold);
      if (s.mode === 'grip') { smartG = null; smartGap = null; }
      if (s.mode === 'held') return; // đã mở menu nút
      if (s.mode === 'ru') {
        const r = ruDrag; ruDrag = null;
        if (!s.moved || !r) { ruSel = s.i; if (sel.size) { sel.clear(); updCtx(); } refreshPrompt(); redraw(); return; }
        if (Math.abs(r.off) > 1e-6) { snapshot(); const o = add(r.o, mul([-r.d[1], r.d[0]], r.off)); if (r.ch || ev.ctrlKey || ev.metaKey) { doc.ru.push({ o, d: r.d.slice() }); ruSel = doc.ru.length - 1; } else { doc.ru[s.i].o = o; ruSel = s.i; } saveDoc(); }
        else ruSel = s.i;
        refreshPrompt(); redraw(); return;
      }
      if (s.mode === 'piv') { rotPiv = { k: selKey(), p: snapAt(sp).p }; pickPiv = false; toast('Bấm ↑ hoặc 90° để xoay quanh điểm này'); refreshPrompt(); redraw(); return; }
      if (s.mode === 'pan') {
        if (!s.moved) { if (!ev.shiftKey) { sel.clear(); updCtx(); refreshPrompt(); } }
        redraw(); return;
      }
      if (s.mode === 'box') {
        const a = toW(s.sp), b = toW(s.cur);
        if (Math.hypot(s.cur[0] - s.sp[0], s.cur[1] - s.sp[1]) < 5) { if (!ev.shiftKey) sel.clear(); }
        else {
          const cross = s.cur[0] < s.sp[0];
          const x0 = Math.min(a[0], b[0]), x1 = Math.max(a[0], b[0]), y0 = Math.min(a[1], b[1]), y1 = Math.max(a[1], b[1]);
          for (const e of doc.ents) {
            if (!visible(e)) continue; const bb = info(e).bb;
            const inside = bb[0] >= x0 && bb[2] <= x1 && bb[1] >= y0 && bb[3] <= y1;
            const touch = cross && bb[2] >= x0 && bb[0] <= x1 && bb[3] >= y0 && bb[1] <= y1 && (inside || crossHit(e, x0, y0, x1, y1));
            if ((inside || touch) && !lkd(e)) sel.add(e.id);
          }
        }
        updCtx(); refreshPrompt(); redraw(); return;
      }
      if (s.mode === 'drag') {
        hide.clear(); fade.clear(); smartG = null; smartGap = null;
        if ((s.cp || s.ch || (ev && ev.ctrlKey)) && ((s.d && len(s.d) > 1e-9) || s.rk)) { // copy: bản gốc đứng yên, chọn các bản mới
          dragCopy(s.ents.map(dragRot(s)), s.d || [0, 0]); refreshPrompt();
        } else if ((s.d && len(s.d) > 1e-9) || s.rk) { const R = dragRot(s), d = s.d || [0, 0]; snapshot(); for (const e of s.ents) replaceEnt(e, G.transform(R(e), 'move', { d })); doorsIntoWall(s.ents.map((e) => e.id), s.ents); afterChange(); }
        redraw(); return;
      }
      if (s.mode === 'grip') {
        hide.clear();
        if (!s.moved) { const now = performance.now(); if (s.g.e.t === 'blk' && now - lastTap.t < 380 && lastTap.id === s.g.e.id && (s.g.e.k === 'cote' || (KH_DEF[s.g.e.k] || '') !== '')) { lastTap = { t: 0 }; editText(s.g.e, s.g.e.p); return; }
          { const tx = now - lastTap.t < 380 ? dblTx(s.g.e, lastTap.id, toW(s.sp)) : null; if (tx) { lastTap = { t: 0 }; editText(tx, toW(s.sp)); return; } } /* chữ nhỏ (chữ leader, chữ trong khung): nút kéo che kín chữ, chạm đúp trúng nút vẫn là sửa chữ */
          /* chạm đúp vào tâm bóng số, ký hiệu có chữ: sửa chữ */ if (isStair(s.g.e) && now - lastTap.t < 380 && lastTap.id === s.g.e.id && !lkd(s.g.e)) { lastTap = { t: 0 }; setTool('stair', { edit: s.g.e.id }); return; } if (s.g.e.t === 'blk' && now - lastTap.t < 380 && lastTap.id === s.g.e.id && beCanEdit(s.g.e) && !BE) { lastTap = { t: 0 }; blockEditStart(s.g.e); return; } lastTap = { t: now, id: s.g.e.id }; gripTap(s.g); return; } // chạm đúp trúng điểm mốc của block vẫn vào sửa block
        if (s.cur) { const fin = gripApply(s, true); if (fin) { snapshot(); const ne = replaceEnt(s.g.e, fin); if (doorHole(s.g.e)) doorsIntoWall([ne.id], [s.g.e], true); if (/^(ln-[ab]|pl-v)$/.test(s.g.kind) && plVerts(ne)) { const nid = autoJoin(ne.id); if (nid !== ne.id || byId(nid) !== ne) { sel = new Set([nid]); toast('Đã nối thành polyline'); } } afterChange(); } }
        redraw(); return;
      }
      if (s.mode === 'ent') {
        const now = performance.now();
        if (now - lastTap.t < 380 && lastTap.id === s.e.id && (s.e.t === 'text' || (s.e.t === 'blk' && (s.e.k === 'cote' || (KH_DEF[s.e.k] || '') !== '')))) { editText(s.e, toW(s.sp)); lastTap = { t: 0 }; return; }
        { const tx = now - lastTap.t < 380 ? dblTx(s.e, lastTap.id, toW(s.sp)) : null; if (tx) { lastTap = { t: 0 }; editText(tx, toW(s.sp)); return; } } // chạm đúp khung bo góc của chữ: sửa chữ trong khung
        if (now - lastTap.t < 380 && lastTap.id === s.e.id && isStair(s.e) && !lkd(s.e)) { lastTap = { t: 0 }; setTool('stair', { edit: s.e.id }); return; } // kích đúp thang: sửa số
        if (now - lastTap.t < 380 && lastTap.id === s.e.id && isTk(s.e) && s.e.tk) { lastTap = { t: 0 }; tkRename(s.e); return; } // chạm đúp bảng thống kê: đổi tên bảng
        if (now - lastTap.t < 380 && lastTap.id === s.e.id && beCanEdit(s.e) && !BE) { lastTap = { t: 0 }; blockEditStart(s.e); return; } // kích đúp / chạm đúp block: vào sửa block
        lastTap = { t: now, id: s.e.id };
        if (ev.shiftKey || !s.was) sel.add(s.e.id); else if (s.was) sel.delete(s.e.id);
        updCtx(); refreshPrompt(); redraw();
      }
    },
    draw(c, V) {
      { const pv = pivOf(); if (pv) { const q = toS(pv); c.save(); c.strokeStyle = '#ec4899'; c.lineWidth = 1.5; c.beginPath(); c.arc(q[0], q[1], 7, 0, 2 * Math.PI); c.moveTo(q[0] - 11, q[1]); c.lineTo(q[0] + 11, q[1]); c.moveTo(q[0], q[1] - 11); c.lineTo(q[0], q[1] + 11); c.stroke(); c.restore(); } } // điểm quay tự chọn
      if (st && st.mode === 'box' && st.cur) {
        const cross = st.cur[0] < st.sp[0];
        c.save(); c.fillStyle = cross ? 'rgba(34,197,94,.12)' : 'rgba(118,50,247,.12)'; c.strokeStyle = cross ? '#22c55e' : '#8b5cf6'; c.lineWidth = 1; c.setLineDash(cross ? [5, 4] : []);
        c.beginPath(); c.rect(st.sp[0], st.sp[1], st.cur[0] - st.sp[0], st.cur[1] - st.sp[1]); c.fill(); c.stroke(); c.restore();
      }
      if (st && st.mode === 'drag' && st.d) {
        for (const e of st.ents) drawEnt(c, V, G.transform(dragRot(st)(e), 'move', { d: st.d }), { color: C_PRE() });
        const a = toS(st.base), b = toS(add(st.base, st.d));
        c.save(); c.strokeStyle = C_PRE(); c.setLineDash([4, 4]); c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); c.stroke(); c.restore();
        label(c, b[0] + 40, b[1] - 26, `${st.cp || st.ch ? '+ Copy · ' : ''}${fmtNum(len(st.d))} · ${fmtNum(G.normAng(ang(st.d)) * 180 / Math.PI)}°`);
      }
      if (st && st.mode === 'grip' && st.prev) {
        drawEnt(c, V, st.prev, { color: C_PRE(), extra: 0.5 }); if (st.lab) st.lab(c);
        if (st.cur && LIVE_GRIP.test(st.g.kind)) drawLiveDims(c, st.g.p, st.cur, [[st.orig, st.prev]], new Set([st.g.e.id])); // dim Dời, dim Còn tới nét gần nhất
      }
    },
    // ô số cạnh con trỏ lúc đang cầm nút kéo, cầm hình: số mờ là khoảng đang kéo, gõ số là thay
    liveBox() {
      if (!st || !st.moved || !(st.mode === 'grip' || st.mode === 'drag')) return null;
      const dv = st.mode === 'grip' ? (st.cur ? sub(st.cur, st.g.p) : null) : st.d;
      return { lab: 'Khoảng dời', val: dv ? fmtNum(len(dv)) : '', typed: st.nb || '' };
    },
    // đang cầm nút kéo (grip) hay cầm hình để dời: gõ số bằng bàn phím thật, Enter (hoặc thả chuột) là dời đúng khoảng theo hướng đang kéo, Esc là bỏ số
    liveKey(k) {
      if (!st || !(st.mode === 'grip' || st.mode === 'drag') || !st.moved) return false;
      if (/^[0-9.,+-]$/.test(k)) { st.nb = (st.nb || '') + k; liveApply(st, 1); redraw(); return true; }
      if (k === 'Tab') { if (st.nb && !hasSep(st.nb)) st.nb += ','; redraw(); return true; } // 2000 Tab 140, Tab không nhảy ra khỏi bản vẽ
      if (k === 'Backspace' && st.nb) { st.nb = st.nb.slice(0, -1); if (!liveApply(st, 1)) liveReset(st); redraw(); return true; }
      if (k === 'Escape' && st.nb) { st.nb = ''; liveReset(st); redraw(); return true; }
      if (k === 'Enter' && st.nb) { if (liveApply(st)) { const s = st; s.done = true; T.up(null, { shiftKey: false }); } return true; }
      return false;
    },
    cancel() { st = null; hide.clear(); fade.clear(); hotGrip = null; },
    busy: () => !!st,
  };
  return T;
}
let proxy = null;
function crossHit(e, x0, y0, x1, y1) {
  const box = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
  const edges = box.map((p, i) => ({ k: 'L', a: p, b: box[(i + 1) % 4] }));
  const I = info(e);
  for (const s of I.segs) { if (s.k === 'L' && (G.pointInPoly(s.a, box) || G.pointInPoly(s.b, box))) return true; for (const ed of edges) if (G.intersect(s, ed).length) return true; }
  if (I.box) { // chữ, dim, block: khung chữ / khung block chạm vùng chọn là ăn
    if (I.box.some((p) => G.pointInPoly(p, box)) || box.some((p) => G.pointInPoly(p, I.box))) return true;
    for (let i = 0; i < I.box.length; i++) { const s = { k: 'L', a: I.box[i], b: I.box[(i + 1) % I.box.length] }; for (const ed of edges) if (G.intersect(s, ed).length) return true; }
  }
  return false;
}
// kéo nút của đám mây: gốc chữ nhật thì vẫn là chữ nhật (góc đối diện đứng yên), gốc tròn thì đổi tâm, bán kính
function cloudGrip(rv, g, p) {
  const n = structuredClone(rv);
  if (g.kind === 'cv-c') { n.ci.c = [p[0], p[1]]; return n; }
  if (g.kind === 'cv-r') { n.ci.r = Math.max(dist(p, rv.ci.c), 1e-3); return n; }
  const B = rv.b, N = B.length, i = g.i;
  if (rv.rc && N === 4) {
    if (g.kind === 'cv-v') {
      const o = B[(i + 2) % 4], e1 = norm(sub(B[(i + 1) % 4], o)), e3 = norm(sub(B[(i + 3) % 4], o)), d = sub(p, o);
      const a = dot(d, e1), b = dot(d, e3); if (Math.abs(a) < 1e-6 || Math.abs(b) < 1e-6) return n;
      n.b[i] = [o[0] + e1[0] * a + e3[0] * b, o[1] + e1[1] * a + e3[1] * b, 0]; n.b[(i + 1) % 4] = [o[0] + e1[0] * a, o[1] + e1[1] * a, 0]; n.b[(i + 3) % 4] = [o[0] + e3[0] * b, o[1] + e3[1] * b, 0];
      return n;
    }
    const a = B[i], b = B[(i + 1) % 4], nv = perp(norm(sub(b, a))), t = dot(sub(p, g.p), nv);
    for (const j of [i, (i + 1) % 4]) n.b[j] = [B[j][0] + nv[0] * t, B[j][1] + nv[1] * t, 0];
    return n;
  }
  if (g.kind === 'cv-v') { n.b[i] = [p[0], p[1], B[i][2] || 0]; return n; }
  const d = sub(p, g.p); for (const j of [i, (i + 1) % N]) n.b[j] = [B[j][0] + d[0], B[j][1] + d[1], B[j][2] || 0];
  return n;
}
// kéo grip: trả về đối tượng mới
function gripApply(st, final) {
  const g = st.g, o = st.orig, p = st.cur; let n = structuredClone(o); let lab = null;
  const k = g.kind;
  if (k === 'ln-a') n.a = p; else if (k === 'ln-b') n.b = p;
  else if (k === 'ln-m') { const d = sub(p, g.p); n.a = add(o.a, d); n.b = add(o.b, d); }
  else if (k === 'op-c') { const u = o.u || SET.sc, d = sub(p, o.p), c0 = Math.cos(-(o.a || 0)), s0 = Math.sin(-(o.a || 0)), lx = Math.abs(d[0] * c0 - d[1] * s0), ly = Math.abs(d[0] * s0 + d[1] * c0);
    n.ow = Math.max(3 * u, lx); n.oh = Math.max(1.6 * u, ly); lab = (cc) => { const s2 = toS(p); label(cc, s2[0], s2[1] - 26, 'Ô ' + Math.round(2 * n.ow) + ' x ' + Math.round(2 * n.oh) + ' mm'); }; }
  else if (k === 'hl-t') { const A = hatchArrow(o); n.hlL = Math.max(SET.sc, (p[0] - A.c[0]) * A.d0[0] + (p[1] - A.c[1]) * A.d0[1]); lab = (cc) => { const s2 = toS(p); label(cc, s2[0], s2[1] - 26, 'Dài mũi tên ' + Math.round(n.hlL) + ' mm'); }; }
  else if (k === 'hp-o') { n.po = add(o.po || [0, 0], sub(p, g.p)); lab = (cc) => { const s2 = toS(p); label(cc, s2[0], s2[1] - 26, 'Gốc lát: viên đầu tiên đặt ở đây'); }; }
  else if (k === 'pl-v') { n.v[g.i][0] = p[0]; n.v[g.i][1] = p[1]; }
  else if (k[0] === 'c' && k[1] === 'v' && k[2] === '-') { n.rv = cloudGrip(o.rv, g, p); n.v = G.cloudVerts(n.rv); }
  else if (k === 'pl-r') {
    const is = plPick && plPick.id === o.id ? plPick.is : [g.i], h = plFilHandle(o, g.i, is);
    if (h) {
      const t = Math.max(0, dot(sub(p, h.v), h.d)); let txt;
      if (FILMODE === 'vat') { const d = filStep(Math.min(t, h.maxt), h.maxt); n = chamferPl(o, is, d, d).n; txt = d ? `Vát ${fmtNum(d)}` : 'Góc vuông'; if (final) plPick = null; }
      else { const r = filStep(Math.min(t * h.tan, h.maxr), h.maxr); n = filletPl(o, is, r).n; txt = r ? `Bo góc R ${fmtNum(r)}` : 'Góc vuông'; }
      if (is.length > 1) txt += ` · ${is.length} góc`;
      lab = (cc) => { const s = toS(p); label(cc, s[0], s[1] - 30, txt); };
    }
  }
  else if (k === 'pl-b') { // kéo giữa cung: độ phồng theo tay (hai đầu cung đứng yên)
    const j = (g.i + 1) % o.v.length, a = o.v[g.i], b = o.v[j], c = dist(a, b), s = dot(sub(p, mid(a, b)), perp(norm(sub(b, a))));
    n.v[g.i][2] = Math.abs(s) < c * 1e-4 ? 0 : Math.max(-20, Math.min(20, -2 * s / c));
    const bb = n.v[g.i][2]; lab = (cc) => { const q = toS(p); label(cc, q[0], q[1] - 30, bb ? `Cung R ${fmtNum(G.bulgeArc(a, b, bb).r)} · phồng ${fmtNum(Math.abs(s))}` : 'Thẳng'); };
  }
  else if (k === 'pl-e') { const d = sub(p, g.p); const j = (g.i + 1) % o.v.length; for (const i of [g.i, j]) { n.v[i][0] = o.v[i][0] + d[0]; n.v[i][1] = o.v[i][1] + d[1]; } }
  else if (k === 'rc-c' || k === 'rc-e') {
    const u = dir(o.a || 0), v = perp(u), c = G.rectCorners(o);
    // toạ độ cục bộ (trục u, v), bỏ qua phần xiên khi kéo
    const i = g.i;
    const loc = (q) => [dot(sub(q, o.o), u), dot(sub(q, o.o), v)];
    let x0 = 0, y0 = 0, x1 = o.w, y1 = o.h; const lp = loc(p); const k2 = o.k || 0;
    const kk = (y) => o.h ? k2 * y / o.h : 0;
    if (k === 'rc-c') { // kéo góc: theo đường chéo, giữ tỷ lệ 2 cạnh
      const L = [[0, 0], [o.w, 0], [o.w, o.h], [0, o.h]], Lc = L[i], Lo = L[(i + 2) % 4];
      const dv = sub(Lc, Lo), dd = dot(dv, dv) || 1; let s = dot(sub(lp, Lo), dv) / dd;
      if (SET.grid > 0 && Math.abs(o.w) > 1e-9) s = Math.round(Math.abs(o.w) * s / SET.grid) * SET.grid / Math.abs(o.w);
      s = Math.max(s, 0.001); const nc = add(Lo, mul(dv, s));
      if (i === 0 || i === 3) x0 = nc[0]; else x1 = nc[0];
      if (i === 0 || i === 1) y0 = nc[1]; else y1 = nc[1];
    } else {
      if (i === 0) y0 = lp[1]; else if (i === 2) y1 = lp[1]; else if (i === 1) x1 = lp[0] - kk(lp[1]); else x0 = lp[0] - kk(lp[1]);
    }
    n.o = add(o.o, add(mul(u, x0), mul(v, y0))); n.w = x1 - x0; n.h = y1 - y0;
    void c;
    const C = G.rectCorners(n);
    lab = (cc) => { ghostDim(cc, C[0], C[1], -Math.sign(n.h || 1)); ghostDim(cc, C[1], C[2], -Math.sign(n.w || 1) * Math.sign(n.h || 1)); };
  } else if (k === 'rc-r') {
    const u = dir(o.a || 0); const sw = Math.sign(o.w) || 1;
    let r = dot(sub(p, G.rectCorners(o)[3]), u) * sw; const maxr = Math.min(Math.abs(o.w), Math.abs(o.h)) / 2;
    if (FILMODE === 'vat') { const d = filStep(Math.max(0, Math.min(r, maxr)), maxr); n.r = 0; if (d > 0) n = chamferPl(rectToPl(n), [0, 1, 2, 3], d, d).n; lab = (cc) => { const s = toS(p); label(cc, s[0], s[1] - 30, d ? `Vát 4 góc ${fmtNum(d)}` : 'Góc vuông'); }; }
    else { r = filStep(Math.max(0, Math.min(r, maxr)), maxr); n.r = r; lab = (cc) => { const s = toS(p); label(cc, s[0], s[1] - 30, r ? `Bo góc R ${fmtNum(r)}` : 'Góc vuông'); }; }
  } else if (k === 'rc-k') {
    const u = dir(o.a || 0);
    let kk = (o.k || 0) + dot(sub(p, g.p), u); kk = Math.round(kk);
    n.k = kk; const deg = Math.round(Math.atan2(Math.abs(o.h), kk) * 180 / Math.PI * 10) / 10;
    lab = (cc) => { const s = toS(p); label(cc, s[0], s[1] - 30, kk ? `Xiên ${kk} · ${deg}°` : 'Thẳng'); };
  } else if (k === 'ci-c') { n.c = p; }
  else if (k === 'ar-a' || k === 'ar-b' || k === 'ar-m') { // kéo đầu cung: giữ đầu kia và điểm giữa; kéo điểm giữa: giữ hai đầu, cung phồng theo tay
    const A = add(o.c, mul(dir(o.a0), o.r)), B = add(o.c, mul(dir(o.a1), o.r)), Mi = arcMidOf(o);
    const a = k === 'ar-a' ? arc3(p, Mi, B) : k === 'ar-b' ? arc3(A, Mi, p) : arc3(A, p, B);
    if (a) { n.c = a.c; n.r = a.r; n.a0 = a.a0; n.a1 = a.a1; }
    lab = (cc) => { const s = toS(p); label(cc, s[0], s[1] - 30, `R ${fmtNum(n.r)} · ${fmtNum(Math.round(arcSweep(n) * 1800 / Math.PI) / 10)}°`); };
  }
  else if (k === 'ci-r') { n.r = Math.max(0.1, dist(p, o.c)); lab = (cc) => { const s = toS(p); label(cc, s[0], s[1] - 30, `R ${fmtNum(n.r)} · Ø ${fmtNum(n.r * 2)}`); }; }
  else if (k === 'tx-w') {
    const u = dir(o.a || 0), x = dot(sub(p, o.p), u), hz = (o.at || 'bl')[1];
    let w = Math.max(o.h * 1.5, hz === 'r' ? -x : hz === 'c' ? 2 * Math.abs(x) : x);
    const full = Math.max(...String(o.s).split('\n').map((l) => measureW(l, o.h, o.b)));
    const t = { ...o }; if (w >= full) delete t.tw; else t.tw = w; // kéo rộng hơn dòng dài nhất là bỏ khung, chữ về như cũ
    n = keepTop(o, t);
    lab = (cc) => { const s2 = toS(p); label(cc, s2[0], s2[1] - 30, n.tw ? `Rộng khung ${fmtNum(n.tw)} · ${shown(n).split('\n').length} dòng` : 'Bỏ khung, chữ không tự xuống dòng'); };
  }
  else if (k === 'tx-p') { const d = sub(p, o.p); n.p = p; if (o.ld) n.ld = [o.ld[0], add(o.ld[1], d), add(o.ld[2], d)]; }
  else if (k === 'ld-t') { n.ld = [p, o.ld[1], o.ld[2]]; }
  else if (k === 'bk-p') n.p = p;
  else if (k === 'ctk-c') { // kéo góc khung callout: góc đối diện đứng yên, bóng số đứng yên
    const q = blkW2L(o, p), opp = [-g.sx * o.ct.w / 2, -g.sy * o.ct.h / 2];
    let w = Math.max(10, Math.abs(q[0] - opp[0])), h = Math.max(10, Math.abs(q[1] - opp[1])); if (o.ct.sh === 'c') w = h = Math.max(w, h);
    const nc = [opp[0] + g.sx * w / 2, opp[1] + g.sy * h / 2]; n.p = blkL2W(o, nc); n.ct = { ...o.ct, w, h, b: sub(o.ct.b, nc) };
    lab = (cc) => { const s = toS(p); label(cc, s[0], s[1] - 30, o.ct.sh === 'c' ? `R ${fmtNum(w / 2)}` : `${fmtNum(w)} × ${fmtNum(h)}`); };
  } else if (k === 'ctk-b') n.ct = { ...o.ct, b: blkW2L(o, p) };
  else if (k === 'hd-a' || k === 'hd-b' || k === 'hd-m') { // kéo đầu mũi tên hướng, dốc: đầu kia đứng yên
    const A = o.p, B = hdEnd(o); let a = A, b = B;
    if (k === 'hd-a') a = p; else if (k === 'hd-b') b = p; else { const d = sub(p, mid(A, B)); a = add(A, d); b = add(B, d); }
    n = hdMake(o, a, b) || o; lab = (cc) => { const s2 = toS(p); label(cc, s2[0], s2[1] - 30, `Dài ${fmtNum(dist(a, b))}`); };
  }
  else if (/^st-/.test(k)) { n = stGripApply(g, o, p); const c = stCalc(n.st); lab = (cc) => { const s2 = toS(p); label(cc, s2[0], s2[1] - 30, k === 'st-n1' ? `Vế 1: ${c.n1} bậc · vế 2: ${c.n2} bậc` : k === 'st-w' ? `Rộng vế ${fx(c.w)}` : k === 'st-lp' ? `Chiếu nghỉ ${fx(c.lp)}` : (k === 'st-H' ? `Chênh ${fx(c.H)} · ` : '') + stSum(n.st)); }; }
  else if (k === 'bk-w' || k === 'bk-d') { // kéo 1 cạnh, cạnh đối diện đứng yên; hình vẽ lại theo luật của món đồ, tròn 10mm
    const ux = dir(o.a || 0), u = mul(k === 'bk-w' ? ux : perp(ux), g.sg || 1), L0 = k === 'bk-w' ? o.w : o.d;
    const opp = sub(o.p, mul(u, L0 / 2)); const v = Math.max(50, Math.round(dot(sub(p, opp), u) / 10) * 10);
    n.p = add(opp, mul(u, v / 2)); if (k === 'bk-w') n.w = v; else n.d = v; lab = (cc) => { const s = toS(p); label(cc, s[0], s[1] - 30, `${fmtNum(n.w)} × ${fmtNum(n.d)}`); };
  }
  else if (k === 'ld-e') { const d = sub(p, o.ld[1]); n.ld = [o.ld[0], p, add(o.ld[2], d)]; n.p = add(o.p, d); }
  else if (k === 'dm-1' || k === 'dm-2') { // chân dim: bắt điểm thì dính điểm, không thì chỉ trượt theo phương dim, số tròn 10mm
    const own = k === 'dm-1' ? o.p1 : o.p2, other = k === 'dm-1' ? o.p2 : o.p1, u = dir(o.an || 0);
    const real = st.sk && !['nea', 'trk', 'from'].includes(st.sk) && !st.sg;
    let q = p;
    if (!real) { const t = dot(sub(p, other), u), t0 = dot(sub(own, other), u); const tr = Math.sign(t || 1) * Math.max(10, Math.round(Math.abs(t) / 10) * 10); q = add(own, mul(u, tr - t0)); }
    if (k === 'dm-1') n.p1 = q; else n.p2 = q;
    lab = (cc) => { const s2 = toS(q); label(cc, s2[0] + 40, s2[1] - 28, fmtNum(Math.abs(dot(sub(n.p2, n.p1), u))), { bg: 'rgba(192,38,211,.92)' }); };
  }
  else if (k === 'dm-q' && o.k) { n.q = p; lab = (cc) => { const s = toS(p); label(cc, s[0] + 50, s[1] - 26, info(n).g.text.s, { bg: 'rgba(192,38,211,.92)' }); }; } // dim góc: kéo qua góc khác là đo góc đó
  else if (k === 'dm-q') { const r = dimOffsetSnap(o, p); n.q = r.q; dimTextOut(n); /* kéo đường dim sang phía kia: số vẫn về phía xa vật */ lab = (cc) => { dimGuide(cc, n); const s = toS(n.q); label(cc, s[0] + 50, s[1] - 26, dimSnapLab(r), { bg: 'rgba(192,38,211,.92)' }); }; }
  if (!lab && (k === 'ln-a' || k === 'ln-b' || k === 'ln-m')) lab = (cc) => ghostDim(cc, n.a, n.b, 1);
  if (!lab && k === 'pl-v') lab = (cc) => { const L = n.v.length; const i = g.i; if (i > 0 || n.cl) ghostDim(cc, n.v[(i - 1 + L) % L], n.v[i], 1); if (i < L - 1 || n.cl) ghostDim(cc, n.v[i], n.v[(i + 1) % L], 1); };
  st.prev = n; st.lab = lab; cache.delete(n);
  return final ? n : null;
}
// nấc bo góc: 5, 10, 15, 20, 30, 40, 50cm
const FIL_STEPS = [0, 50, 100, 150, 200, 300, 400, 500];
// kéo tới sát giới hạn (đỉnh kề, hoặc giữa cạnh khi 2 góc cùng bo) thì ăn đúng giới hạn, không bị kẹt ở nấc nhỏ hơn
function filStep(r, maxr) {
  if (r >= maxr - 1e-6) return maxr;
  let b = 0; for (const s of FIL_STEPS) if (s <= maxr + 1e-6 && Math.abs(s - r) < Math.abs(b - r)) b = s;
  if (r > 500) b = Math.round(r / 100) * 100;
  if (maxr - r < Math.abs(b - r)) b = maxr;
  return Math.min(b, maxr);
}
let plPick = null; // {id, is:[đỉnh], i: đỉnh chọn sau cùng} các góc polyline đang chọn để bo, vát
// ---------- bo góc (fillet) và vát góc (chamfer) chung một nút hồng ----------
let FILMODE = LS.getItem('sadcu-filmode') === 'vat' ? 'vat' : 'bo';
const setFilMode = (m) => { FILMODE = m; LS.setItem('sadcu-filmode', m); refreshPrompt(); redraw(); };
// đỉnh i có phải góc bo, vát được không (2 cạnh thẳng, không thẳng hàng)
function plCorner(e, i) {
  const n = e.v.length; if (n < 3) return false;
  if (!e.cl && (i === 0 || i === n - 1)) return false;
  const pv = e.v[(i - 1 + n) % n], v = e.v[i], nx = e.v[(i + 1) % n];
  if ((pv[2] || 0) !== 0 || (v[2] || 0) !== 0 || dist(pv, v) < 1e-6 || dist(v, nx) < 1e-6) return false;
  const c = dot(norm(sub(pv, v)), norm(sub(nx, v))); return c > -1 + 1e-6 && c < 1 - 1e-6;
}
const allCorners = (e) => e.v.map((_, i) => i).filter((i) => plCorner(e, i));
// rectang → polyline kín, giữ layer, màu, hatch, bo góc
function rectToPl(e) {
  const { o, w, h, a, r, k, t, ...rest } = structuredClone(e); void o; void w; void h; void a; void k; void t;
  return { ...rest, t: 'pl', cl: true, v: G.rectCorners(e).map((p) => [p[0], p[1], 0, r || 0]) };
}
// vát các đỉnh is của polyline: d1 trên cạnh tới, d2 trên cạnh đi. Hai vát chung một cạnh dài hơn cạnh thì co lại
function chamferPl(e, is, d1, d2) {
  const N = e.v.length, ok = [...new Set(is)].filter((i) => plCorner(e, i)), cut = new Map(ok.map((i) => [i, [d1, d2]]));
  let clip = false;
  for (let i = 0; i < N; i++) {
    const j = (i + 1) % N; if (!e.cl && j === 0) break;
    const L = dist(e.v[i], e.v[j]), a = cut.has(i) ? cut.get(i)[1] : 0, b = cut.has(j) ? cut.get(j)[0] : 0;
    if (a + b > L + 1e-6) { const kk = L / (a + b); if (cut.has(i)) cut.get(i)[1] = a * kk; if (cut.has(j)) cut.get(j)[0] = b * kk; clip = true; }
  }
  const out = [];
  for (let i = 0; i < N; i++) {
    const v = e.v[i], c = cut.get(i);
    if (!c) { out.push([v[0], v[1], v[2] || 0, v[3] || 0]); continue; }
    const pv = e.v[(i - 1 + N) % N], nx = e.v[(i + 1) % N];
    const A = add(v, mul(norm(sub(pv, v)), c[0])), B = add(v, mul(norm(sub(nx, v)), c[1]));
    out.push([A[0], A[1], 0, 0], [B[0], B[1], v[2] || 0, 0]);
  }
  const v2 = []; // bỏ đỉnh trùng (vát bằng 0, hoặc vát hết cạnh)
  for (const p of out) { const q = v2[v2.length - 1]; if (q && dist(p, q) < 1e-6) { q[2] = p[2]; q[3] = 0; continue; } v2.push(p); }
  if (e.cl && v2.length > 2 && dist(v2[0], v2[v2.length - 1]) < 1e-6) { v2[v2.length - 1][3] = 0; v2.shift(); }
  return { n: { ...structuredClone(e), v: v2 }, skip: is.length - ok.length, clip, cnt: ok.length };
}
// bo các đỉnh is bằng R (expand tự co khi hai góc bo chồng nhau trên một cạnh)
function filletPl(e, is, r) { const n = structuredClone(e); let cnt = 0; for (const i of new Set(is)) if (plCorner(e, i)) { n.v[i][3] = r; cnt++; } return { n, skip: is.length - cnt, cnt }; }
// tan(nửa góc) tại đỉnh i, 0 nếu không phải góc bo được
function plTanHalf(e, i) {
  if (!plCorner(e, i)) return 0;
  const n = e.v.length, v = e.v[i], da = norm(sub(e.v[(i - 1 + n) % n], v)), db = norm(sub(e.v[(i + 1) % n], v));
  const th = Math.acos(Math.max(-1, Math.min(1, dot(da, db)))); return th < 0.02 || th > Math.PI - 0.02 ? 0 : Math.tan(th / 2);
}
// phần cạnh còn dùng được cho góc i, tính từ đỉnh i về đỉnh kề j: cả cạnh, trừ phần góc bo sẵn ở j; j cũng đang được bo cùng thì chia đôi
function plEdgeRoom(e, i, j, is) {
  const L = dist(e.v[i], e.v[j]);
  if (is && is.includes(j) && plCorner(e, j)) return L / 2;
  const rj = e.v[j][3] || 0, tj = plTanHalf(e, j);
  return rj > 0 && tj ? Math.max(L / 2, L - rj / tj) : L;
}
function plFilHandle(e, i, is) {
  const n = e.v.length; if (!e.cl && (i === 0 || i === n - 1)) return null;
  const v = e.v[i], a = e.v[(i - 1 + n) % n], b = e.v[(i + 1) % n];
  const da = norm(sub(a, v)), db = norm(sub(b, v)); const th = Math.acos(Math.max(-1, Math.min(1, dot(da, db))));
  if (th < 0.02 || th > Math.PI - 0.02) return null;
  const tan = Math.tan(th / 2), r = v[3] || 0, t = r ? r / tan : 26 / view.z;
  // bo, vát kéo thoải mái tới tận đỉnh kề (nhiều góc cùng bo thì mỗi góc tới giữa cạnh chung). Nhiều góc: lấy giới hạn chặt nhất
  const room = (k) => Math.min(plEdgeRoom(e, k, (k - 1 + n) % n, is), plEdgeRoom(e, k, (k + 1) % n, is));
  const ks = is && is.length ? is.filter((k) => plCorner(e, k)) : [i];
  const maxt = Math.min(room(i), ...ks.map(room));
  return { v: [v[0], v[1]], d: db, tan, maxt, maxr: maxt * tan, p: add([v[0], v[1]], mul(db, Math.min(t, maxt))) };
}
function gripTap(g) {
  const e = g.e;
  { const end = lenEnd(g); if (end != null && !lkd(e)) { setTool('len', { id: e.id, end }); return; } } // chạm nút đầu line, cung, polyline hở: gõ dài mới, +200, -200
  if (g.kind === 'pl-v') { // chạm đỉnh: thêm / bớt đỉnh vào danh sách góc cần bo, vát
    const i = g.i; if (!plCorner(e, i)) return;
    const is = plPick && plPick.id === e.id ? plPick.is.filter((j) => j !== i) : [];
    if (!(plPick && plPick.id === e.id && plPick.is.includes(i))) is.push(i);
    plPick = is.length ? { id: e.id, is, i: is[is.length - 1] } : null; refreshPrompt(); redraw(); return;
  }
  if (g.kind === 'pl-r') { setTool('fillet', { e, is: plPick && plPick.id === e.id ? plPick.is : [g.i] }); return; }
  else if (g.kind === 'rc-c' || g.kind === 'rc-r') setTool('fillet', { e, i: -1 });
  else if ((g.kind === 'rc-e' || g.kind === 'pl-e') && sideOk(e, g.i)) setTool('side', { id: e.id, i: g.i }); // chạm nút giữa cạnh: gõ rộng mới, cạnh đối diện đứng yên
}

// ---------- Sửa đỉnh polyline (kiểu PEDIT) và đổi dài nét (kiểu LENGTHEN), làm trên nút kéo ----------
// giữ lâu nút (máy tính thêm Ctrl+bấm): đỉnh → xoá đỉnh; giữa cạnh → thêm đỉnh, thành cung; giữa cung → thêm đỉnh, thành thẳng, đảo phía
// chạm nút đầu line, cung, polyline hở → gõ dài mới hoặc +200, -200 (lenTool)
const GM_KINDS = new Set(['pl-v', 'pl-e', 'pl-b', 'ln-m', 'ln-a', 'ln-b', 'ar-a', 'ar-b', 'rc-c', 'rc-e']);
const gmOk = (g) => GM_KINDS.has(g.kind) && !lkd(g.e) && !g.e.ho && !G.isCloud(g.e);
// đầu nào của nét được đổi dài: line 'a' | 'b', cung 'a' | 'b', polyline hở 0 (đầu) | 1 (cuối)
function lenEnd(g) {
  const e = g.e;
  if (g.kind === 'ln-a' || g.kind === 'ar-a') return 'a';
  if (g.kind === 'ln-b' || g.kind === 'ar-b') return 'b';
  if (g.kind === 'pl-v' && e.t === 'pl' && !e.cl && !G.isCloud(e) && e.v.length >= 2) return g.i === 0 ? 0 : g.i === e.v.length - 1 ? 1 : null;
  return null;
}
const lineToPl = (e) => { const { a, b, t, ...rest } = structuredClone(e); void t; return { ...rest, t: 'pl', cl: false, v: [[a[0], a[1], 0, 0], [b[0], b[1], 0, 0]] }; };
// sửa hình thành polyline rồi đổi đỉnh: f(n) trả false là thôi (đã báo)
function vxEdit(e, f, msg) {
  if (lkd(e)) { toast('Đối tượng đang khoá, mở khoá trên thanh nổi để sửa'); return; }
  const n = e.t === 'rect' ? rectToPl(e) : e.t === 'line' ? lineToPl(e) : structuredClone(e);
  if (f(n) === false) return;
  snapshot(); const ne = replaceEnt(e, n); plPick = null; afterChange(); sel = new Set([ne.id]); updCtx(); refreshPrompt(); redraw(); if (msg) toast(msg);
}
function vxDel(n, i) {
  const N = n.v.length; if (N <= (n.cl ? 3 : 2)) { toast(n.cl ? 'Hình kín cần ít nhất 3 đỉnh' : 'Nét chỉ còn 2 đỉnh, muốn bỏ thì xoá cả nét'); return false; }
  n.v.splice(i, 1); const pi = n.cl ? (i - 1 + N - 1) % (N - 1) : i - 1; if (pi >= 0 && n.v[pi]) n.v[pi][2] = 0; // cạnh nối qua chỗ bỏ đỉnh là cạnh thẳng
}
function vxAdd(n, i) { // thêm đỉnh ở giữa cạnh i (cạnh cung thì tách đôi cung, vẫn cong như cũ)
  const j = (i + 1) % n.v.length, a = n.v[i], b = n.v[j], bu = a[2] || 0;
  if (bu) { const h = Math.tan(Math.atan(bu) / 2), m = G.arcMidPt(a, b, bu); a[2] = h; n.v.splice(i + 1, 0, [m[0], m[1], h, 0]); }
  else { const m = mid(a, b); n.v.splice(i + 1, 0, [m[0], m[1], 0, 0]); }
}
function vxArc(n, i) { // cạnh thẳng thành cung: hình kín thì phồng ra ngoài, phồng 1/5 dây cung; kéo nút thoi để chỉnh
  const N = n.v.length; if (dist(n.v[i], n.v[(i + 1) % N]) < 1e-6) return false;
  let A = 0; if (n.cl) for (let k = 0; k < N; k++) { const p = n.v[k], q = n.v[(k + 1) % N]; A += p[0] * q[1] - q[0] * p[1]; }
  n.v[i][2] = A < 0 ? -0.4 : 0.4;
}
// menu nhỏ cạnh nút kéo
function gripMenu(g, sp) {
  closePops(); const e = g.e, i = g.i; let items = [];
  const end = lenEnd(g), lenIt = end != null ? [['Đổi dài (gõ số)', () => setTool('len', { id: e.id, end })]] : [];
  if (g.kind === 'pl-v' || g.kind === 'rc-c') items = [['Xoá đỉnh', () => vxEdit(e, (n) => vxDel(n, i), 'Đã xoá đỉnh')], ...lenIt];
  else if (g.kind === 'pl-e' || g.kind === 'rc-e' || g.kind === 'ln-m') { const k = g.kind === 'ln-m' ? 0 : i; items = [['Thêm đỉnh', () => vxEdit(e, (n) => vxAdd(n, k), 'Đã thêm đỉnh, kéo nút vuông mới để đổi hình')], ['Thành cung', () => vxEdit(e, (n) => vxArc(n, k), 'Đã đổi thành cung, kéo nút thoi hồng để chỉnh độ phồng')]]; }
  else if (g.kind === 'pl-b') items = [['Thêm đỉnh', () => vxEdit(e, (n) => vxAdd(n, i), 'Đã thêm đỉnh giữa cung')], ['Thành thẳng', () => vxEdit(e, (n) => { n.v[i][2] = 0; }, 'Đã đổi cung thành cạnh thẳng')], ['Đảo phía cung', () => vxEdit(e, (n) => { n.v[i][2] = -(n.v[i][2] || 0); })]];
  else items = lenIt;
  if (!items.length) return;
  let m = $('gMenu'); if (!m) { m = document.createElement('div'); m.id = 'gMenu'; m.className = 'pop gmenu'; document.body.appendChild(m); }
  m.innerHTML = '';
  for (const [t, f] of items) { const b = document.createElement('button'); b.type = 'button'; b.textContent = t; b.onclick = (ev) => { ev.stopPropagation(); m.hidden = true; f(); }; m.appendChild(b); }
  m.hidden = false;
  const r = cv.getBoundingClientRect(), mw = m.offsetWidth, mh = m.offsetHeight;
  let x = r.left + sp[0] + 22, y = r.top + sp[1] - mh - 22; // lệch lên trên, sang phải cho khỏi nằm dưới ngón tay
  if (x + mw > innerWidth - 6) x = r.left + sp[0] - mw - 22; if (y < 6) y = r.top + sp[1] + 30;
  m.style.left = Math.max(6, x) + 'px'; m.style.top = Math.max(6, Math.min(innerHeight - mh - 6, y)) + 'px';
}
// đổi dài: d > 0 kéo thêm, d < 0 bớt, ở đầu end. Trả hình mới hoặc chuỗi lỗi
const segLenW = (s) => s.k === 'L' ? dist(s.a, s.b) : s.r * (s.ccw ? G.normAng(s.a1 - s.a0) : G.normAng(s.a0 - s.a1));
function lenInfo(e, end) { // tổng dài, dài đoạn ở đầu đó
  if (e.t === 'line') { const L = dist(e.a, e.b); return { L, Ls: L }; }
  if (e.t === 'arc') { const L = e.r * (G.normAng(e.a1 - e.a0) || 2 * Math.PI); return { L, Ls: L }; }
  const L = info(e).segs.reduce((a, s) => a + segLenW(s), 0), N = e.v.length, s = end === 1 ? N - 2 : 0, p = e.v[s], q = e.v[s + 1], bu = p[2] || 0;
  return { L, Ls: bu ? G.bulgeArc(p, q, bu).r * Math.abs(4 * Math.atan(bu)) : dist(p, q) };
}
function lenPlan(e, end, d) {
  const n = structuredClone(e);
  if (e.t === 'line') { const P = e[end], Q = e[end === 'a' ? 'b' : 'a'], L = dist(P, Q); if (L + d < 1e-3) return `Bớt quá dài nét (${fmtNum(L)})`; n[end] = add(Q, mul(norm(sub(P, Q)), L + d)); return n; }
  if (e.t === 'arc') { const sw = G.normAng(e.a1 - e.a0) || 2 * Math.PI, nw = sw + d / e.r; if (nw < 1e-6) return `Bớt quá dài cung (${fmtNum(e.r * sw)})`; if (nw >= 2 * Math.PI - 1e-6) return 'Cung không dài quá một vòng được'; if (end === 'b') n.a1 = e.a0 + nw; else n.a0 = e.a1 - nw; return n; }
  const N = e.v.length, s = end === 1 ? N - 2 : 0, p = e.v[s], q = e.v[s + 1], bu = p[2] || 0;
  if (!bu) { // đoạn thẳng: dời đầu theo phương đoạn
    const [M, K] = end === 1 ? [N - 1, N - 2] : [0, 1], L = dist(e.v[M], e.v[K]); if (L + d < 1e-3) return `Bớt quá đoạn ${end === 1 ? 'cuối' : 'đầu'} (dài ${fmtNum(L)})`;
    const P = add(e.v[K], mul(norm(sub(e.v[M], e.v[K])), L + d)); n.v[M][0] = P[0]; n.v[M][1] = P[1]; return n;
  }
  const A = G.bulgeArc(p, q, bu), th = 4 * Math.atan(bu), nt = Math.sign(th) * (Math.abs(th) + d / A.r); // đoạn cung: giữ tâm, R, đổi góc chắn
  if (Math.sign(nt) !== Math.sign(th) || Math.abs(nt) < 1e-6) return `Bớt quá đoạn cung (dài ${fmtNum(A.r * Math.abs(th))})`;
  if (Math.abs(nt) >= 2 * Math.PI - 1e-6) return 'Cung không dài quá một vòng được';
  if (end === 1) { const P = G.rotP(p, A.c, nt); n.v[N - 1][0] = P[0]; n.v[N - 1][1] = P[1]; } else { const P = G.rotP(q, A.c, -nt); n.v[0][0] = P[0]; n.v[0][1] = P[1]; }
  n.v[s][2] = Math.tan(nt / 4); return n;
}
let LEN_M = LS.getItem('sadcu-len') || 'tong'; // tong: gõ dài mới | them | bot
let LEN_SEG = LS.getItem('sadcu-len-seg') === '1'; // polyline: dài mới tính theo đoạn ở đầu đó
function lenTool({ id, end }) {
  const endP = (o) => o.t === 'line' ? o[end] : o.t === 'arc' ? add(o.c, mul(dir(end === 'a' ? o.a0 : o.a1), o.r)) : o.v[end === 1 ? o.v.length - 1 : 0];
  const delta = (o, str) => { // chuỗi gõ → khoảng thêm (âm là bớt)
    const t = String(str).trim().replace(/\s+/g, ''); if (!t || t === '-' || t === '+') return null;
    const x = Number(t); if (!isFinite(x)) return null;
    if (t[0] === '+' || t[0] === '-') return x;
    if (LEN_M === 'them') return x; if (LEN_M === 'bot') return -x;
    const I = lenInfo(o, end); return x - (LEN_SEG && o.t === 'pl' ? I.Ls : I.L);
  };
  const setM = (m) => { LEN_M = m; LS.setItem('sadcu-len', m); refreshPrompt(); redraw(); };
  const T = {
    btn: 'sel', num: true, grips: true, plus: true,
    kpLab: () => LEN_M === 'them' ? 'Thêm (mm)' : LEN_M === 'bot' ? 'Bớt (mm)' : 'Dài mới',
    prompt: () => {
      const o = byId(id); if (!o) return ['', []]; const I = lenInfo(o, end), pl = o.t === 'pl';
      const what = o.t === 'arc' ? 'Cung dài' : pl ? 'Nét dài' : 'Line dài', seg = pl ? ` (đoạn ${end === 1 ? 'cuối' : 'đầu'} ${fmtNum(I.Ls)})` : '';
      const ask = LEN_M === 'them' ? 'gõ số kéo thêm ở đầu này' : LEN_M === 'bot' ? 'gõ số bớt ở đầu này' : `gõ dài mới${pl && LEN_SEG ? ' của đoạn này' : ''}, hoặc +200, -200`;
      const chips = [{ t: 'Dài mới', on: LEN_M === 'tong', f: () => setM('tong') }, { t: 'Thêm', on: LEN_M === 'them', f: () => setM('them') }, { t: 'Bớt', on: LEN_M === 'bot', f: () => setM('bot') }];
      if (pl && LEN_M === 'tong') chips.push({ t: LEN_SEG ? `Theo đoạn ${end === 1 ? 'cuối' : 'đầu'}` : 'Theo cả nét', on: true, f: () => { LEN_SEG = !LEN_SEG; LS.setItem('sadcu-len-seg', LEN_SEG ? '1' : '0'); refreshPrompt(); redraw(); } });
      chips.push({ t: 'Thôi', f: () => setTool('sel') });
      return [`${what} ${fmtNum(I.L)}${seg}: ${ask}`, chips];
    },
    down() {}, move() {}, up() { setTool('sel'); },
    number(str) {
      const o = byId(id); if (!o) return false; const d = delta(o, str); if (d == null) return false;
      const n = lenPlan(o, end, d); if (typeof n === 'string') { toast(n); return true; }
      const L0 = lenInfo(o, end).L; snapshot(); replaceEnt(o, n); afterChange(); sel = new Set([id]); setTool('sel');
      toast(`Đã đổi dài ${fmtNum(L0)} → ${fmtNum(lenInfo(n, end).L)}`); return true;
    },
    cancel() { setTool('sel'); },
    draw(c, V) {
      const o = byId(id); if (!o) return; const q = toS(endP(o));
      c.save(); c.strokeStyle = '#F44BCC'; c.lineWidth = 2; c.beginPath(); c.arc(q[0], q[1], 11, 0, G.TAU); c.stroke(); c.restore();
      const d = kpBuf ? delta(o, kpBuf) : null; if (d == null) return;
      const n = lenPlan(o, end, d); if (typeof n === 'string') return;
      drawEnt(c, V, n, { color: C_PRE() }); const s2 = toS(endP(n)); label(c, s2[0], s2[1] - 28, `Dài ${fmtNum(lenInfo(n, end).L)}`);
    },
  };
  return T;
}

// ---------- Đổi rộng hình theo cạnh (Nam 16/12/2026): chạm nút giữa cạnh rectang, tường (polyline kín cạnh vuông góc) rồi gõ số mới ----------
// cạnh đối diện đứng yên, cạnh chạm dời song song. Số là khoảng từ cạnh đó tới chỗ xa nhất của hình theo phương vuông góc (rectang: rộng hoặc cao; tường: dài hoặc dày)
function sideOk(e, i) {
  if (!e || lkd(e) || e.ho || G.isCloud(e)) return false;
  if (e.t === 'rect') return !(e.k || 0) && i >= 0 && i < 4;
  if (e.t !== 'pl' || !e.cl || e.v.length < 4 || e.v.length > 40) return false;
  const N = e.v.length, P = (k) => e.v[(k + N) % N];
  if ([i - 1, i, i + 1].some((k) => P(k)[2])) return false; // cạnh cung không làm
  if (G.twinIdx(e.v.map((v) => [v[0], v[1], v[2] || 0])).length) return false; // tường có lỗ phòng (đường nối ẩn): dời cạnh dễ hỏng vòng
  const u = sub(P(i + 1), P(i)); if (len(u) < 1e-6) return false;
  const a = sub(P(i), P(i - 1)), b = sub(P(i + 2), P(i + 1)); if (len(a) < 1e-6 || len(b) < 1e-6) return false;
  return Math.abs(dot(norm(a), norm(u))) < 1e-6 && Math.abs(dot(norm(b), norm(u))) < 1e-6;
}
function sideInfo(e, i) { // { a, b: 2 đầu cạnh, n: pháp tuyến hướng ra ngoài, D: khoảng tới chỗ xa nhất của hình }
  const pts = e.t === 'rect' ? G.rectCorners(e) : e.v.map((v) => [v[0], v[1]]), N = pts.length;
  const a = pts[i], b = pts[(i + 1) % N]; let n = perp(norm(sub(b, a)));
  const pr = pts.map((q) => dot(sub(q, a), n)); if (Math.max(...pr) > -Math.min(...pr)) { n = mul(n, -1); for (let k = 0; k < N; k++) pr[k] = -pr[k]; }
  return { a, b, n, D: -Math.min(...pr) };
}
function sidePlan(e, i, d) {
  const I = sideInfo(e, i); if (I.D + d < 1) return `Bớt quá rộng hình (${fmtNum(I.D)})`;
  const n = structuredClone(e), m = mul(I.n, d);
  if (e.t === 'rect') {
    const sw = Math.sign(e.w) || 1, sh = Math.sign(e.h) || 1, u = dir(e.a || 0), v = perp(u);
    if (i === 1) n.w = e.w + sw * d; else if (i === 2) n.h = e.h + sh * d;
    else if (i === 3) { n.w = e.w + sw * d; n.o = add(e.o, mul(u, -sw * d)); } else { n.h = e.h + sh * d; n.o = add(e.o, mul(v, -sh * d)); }
    if (n.r) n.r = Math.min(n.r, Math.abs(n.w) / 2, Math.abs(n.h) / 2);
    return n;
  }
  const N = e.v.length; for (const k of [i, (i + 1) % N]) { n.v[k][0] += m[0]; n.v[k][1] += m[1]; }
  return n;
}
function sideTool({ id, i }) {
  const delta = (o, str) => {
    const t = String(str).trim().replace(/\s+/g, ''); if (!t || t === '-' || t === '+') return null;
    const x = Number(t); if (!isFinite(x)) return null;
    if (t[0] === '+' || t[0] === '-') return x;
    if (LEN_M === 'them') return x; if (LEN_M === 'bot') return -x;
    return x - sideInfo(o, i).D;
  };
  const setM = (m) => { LEN_M = m; LS.setItem('sadcu-len', m); refreshPrompt(); redraw(); };
  const T = {
    btn: 'sel', num: true, grips: true, plus: true,
    kpLab: () => LEN_M === 'them' ? 'Thêm (mm)' : LEN_M === 'bot' ? 'Bớt (mm)' : 'Số mới',
    prompt: () => {
      const o = byId(id); if (!o) return ['', []];
      const ask = LEN_M === 'them' ? 'gõ số kéo thêm cạnh này' : LEN_M === 'bot' ? 'gõ số bớt ở cạnh này' : 'gõ số mới, hoặc +200, -200';
      return [`Cạnh hồng dời, cạnh đối diện đứng yên. Đang ${fmtNum(sideInfo(o, i).D)}: ${ask}`, [{ t: 'Số mới', on: LEN_M === 'tong', f: () => setM('tong') }, { t: 'Thêm', on: LEN_M === 'them', f: () => setM('them') }, { t: 'Bớt', on: LEN_M === 'bot', f: () => setM('bot') }, { t: 'Thôi', f: () => setTool('sel') }]];
    },
    down() {}, move() {}, up() { setTool('sel'); },
    number(str) {
      const o = byId(id); if (!o) return false; const d = delta(o, str); if (d == null) return false;
      const n = sidePlan(o, i, d); if (typeof n === 'string') { toast(n); return true; }
      const D0 = sideInfo(o, i).D; snapshot(); replaceEnt(o, n); afterChange(); sel = new Set([id]); setTool('sel');
      toast(`Đã đổi ${fmtNum(D0)} → ${fmtNum(sideInfo(n, i).D)}`); return true;
    },
    cancel() { setTool('sel'); },
    draw(c, V) {
      const o = byId(id); if (!o) return; const I = sideInfo(o, i), p = toS(I.a), q = toS(I.b);
      c.save(); c.strokeStyle = '#F44BCC'; c.lineWidth = 3; c.beginPath(); c.moveTo(p[0], p[1]); c.lineTo(q[0], q[1]); c.stroke(); c.restore();
      const d = kpBuf ? delta(o, kpBuf) : null; if (d == null) return;
      const n = sidePlan(o, i, d); if (typeof n === 'string') return;
      drawEnt(c, V, n, { color: C_PRE() }); const J = sideInfo(n, i), s2 = toS(mid(J.a, J.b)); label(c, s2[0], s2[1] - 28, fmtNum(J.D));
    },
  };
  return T;
}

// ---------- Gõ rộng,cao cho hình chữ nhật đang chọn (Nam 21/12/2026: vẽ phác một hình rồi gõ kích thước mong muốn, khỏi kéo từng chút) ----------
// rectang (kể cả xoay) hoặc polyline kín 4 cạnh vuông nằm ngang dọc (tường chữ nhật). Góc dưới trái đứng yên. Gõ 3000,1500; một số là rộng (giữ cao)
function rsBox(e) {
  if (e.t === 'rect') return { w: Math.abs(e.w), h: Math.abs(e.h) };
  const xs = e.v.map((v) => v[0]), ys = e.v.map((v) => v[1]), x0 = Math.min(...xs), y0 = Math.min(...ys);
  return { w: Math.max(...xs) - x0, h: Math.max(...ys) - y0, x0, y0 };
}
function rsOk(e) {
  if (!e || lkd(e) || e.ho || G.isCloud(e) || isCol(e)) return false;
  if (e.t === 'rect') return !(e.k || 0);
  if (e.t !== 'pl' || !e.cl || e.v.length !== 4 || e.v.some((v) => v[2])) return false;
  for (let i = 0; i < 4; i++) { const a = e.v[i], b = e.v[(i + 1) % 4]; if (Math.abs(a[0] - b[0]) > 1e-6 && Math.abs(a[1] - b[1]) > 1e-6) return false; }
  const B = rsBox(e); return B.w > 1e-6 && B.h > 1e-6;
}
const rsLab = (e) => { const B = rsBox(e); return `${fmtNum(B.w)}×${fmtNum(B.h)}`; };
function rsPlan(e, W, H) {
  const n = structuredClone(e);
  if (e.t === 'rect') { n.w = (Math.sign(e.w) || 1) * W; n.h = (Math.sign(e.h) || 1) * H; if (n.r) n.r = Math.min(n.r, W / 2, H / 2); return n; }
  const B = rsBox(e); for (const v of n.v) { v[0] = B.x0 + (v[0] - B.x0) * W / B.w; v[1] = B.y0 + (v[1] - B.y0) * H / B.h; }
  return n;
}
// đường bao chữ nhật đang chọn thành tường dày t, co vào trong (đường bao là kích thước phủ bì ngoài; Nam 21/12/2026)
function rsCorners(e) { if (e.t === 'rect') return G.rectCorners(e); const B = rsBox(e); return [[B.x0, B.y0], [B.x0 + B.w, B.y0], [B.x0 + B.w, B.y0 + B.h], [B.x0, B.y0 + B.h]]; }
function rsToWall(e, t) {
  const C = rsCorners(e), W = dist(C[0], C[1]), H = dist(C[0], C[3]);
  if (W <= 2 * t + 1 || H <= 2 * t + 1) { toast(`Hình nhỏ quá, không đủ chỗ cho tường dày ${t} hai bên`); return; }
  const u = norm(sub(C[1], C[0])), v = norm(sub(C[3], C[0]));
  const box = (o, a, b) => { const P = [o, add(o, mul(u, a)), add(add(o, mul(u, a)), mul(v, b)), add(o, mul(v, b))]; return { t: 'pl', cl: true, v: P.map((q) => [q[0], q[1], 0, 0]) }; };
  const strips = [box(C[0], W, t), box(add(C[0], mul(v, H - t)), W, t), box(C[0], t, H), box(add(C[0], mul(u, W - t)), t, H)];
  const id = e.id, ids = wallMerge(strips, [], false); if (!ids) return;
  const o = byId(id); if (o) { doc.ents = doc.ents.filter((x) => x.id !== id); DOCV++; afterChange(); } // cùng bước hoàn tác với lần dựng tường
  WA.t = t; saveWA(); sel = new Set(ids); updCtx(); refreshPrompt(); redraw(); toast(`Đã thành tường dày ${t}, co vào trong đường bao`);
}
const rsWallChips = (e) => !e || isWallE(e) || hatchOf(e) ? [] : [...new Set([110, 220, ...(WA_T.includes(WA.t) ? [] : [WA.t])])].map((t) => ({ t: `Tường ${t}`, f: () => rsToWall(e, t) }));
function rsizeTool({ id, back }) {
  let forced = false;
  if (lastPT !== 'mouse' && !kpForce) { kpForce = true; kpHide = false; forced = true; } // chạm ô kích thước là muốn gõ: bật bàn phím số
  const parse = (o, str) => {
    const q = splitNums(str); if (!q.length || !q.every((x) => isFinite(x) && x > 0)) return null;
    const B = rsBox(o); return q.length >= 2 ? { W: q[0], H: q[1] } : { W: q[0], H: B.h };
  };
  const T = {
    btn: 'sel', num: true, grips: false, kpLab: () => 'Rộng,cao',
    dynVal: () => { const o = byId(id); return o ? rsLab(o).replace('×', ',') : ''; },
    prompt: () => { const o = byId(id); if (!o) return ['', []]; return [`Đang ${rsLab(o)}: gõ rộng,cao mới (vd 3000,1500), một số là chỉ đổi rộng. Góc dưới trái đứng yên`, [{ t: 'Thôi', f: () => setTool(back || 'sel') }]]; },
    down() {}, move() {}, up() { setTool(back || 'sel'); },
    number(str) {
      const o = byId(id); if (!o) return false; const r = parse(o, str); if (!r) return false;
      const L0 = rsLab(o); snapshot(); const n = replaceEnt(o, rsPlan(o, r.W, r.H)); afterChange(); setTool(back || 'sel'); sel = new Set([n.id]); updCtx(); refreshPrompt(); redraw();
      toast(`Đã đổi ${L0} → ${rsLab(n)}`); return true;
    },
    end() { if (forced) { kpForce = false; forced = false; updKeypad(); } },
    cancel() { setTool(back || 'sel'); },
    draw(c, V) {
      const o = byId(id); if (!o) return;
      drawEnt(c, V, o, { color: '#F44BCC', lwpx: 2 });
      const r = kpBuf ? parse(o, kpBuf) : null; if (!r) return;
      const n = rsPlan(o, r.W, r.H); drawEnt(c, V, n, { color: C_PRE(), dash: [6, 4], lwpx: 1.6 });
      const C = n.t === 'rect' ? G.rectCorners(n) : (() => { const B = rsBox(n); return [[B.x0, B.y0], [B.x0 + B.w, B.y0], [B.x0 + B.w, B.y0 + B.h], [B.x0, B.y0 + B.h]]; })();
      ghostDim(c, C[3], C[2], 1); ghostDim(c, C[0], C[3], 1);
    },
  };
  return T;
}

// ---------- vẽ line / tường ----------
function lineTool(kind) {
  let pts = []; let cur = null; let down = null, sug = null; // sug: nét vừa vẽ giống vách TC, gợi ý chip
  const lay = kind === 'wall' ? 'wall' : 'line';
  const T = {
    btn: kind, num: true, idle: () => !pts.length, kpLab: () => pts.length ? 'Dài (hoặc x,y)' : 'Điểm đầu x,y',
    get base() { return pts[pts.length - 1]; },
    prompt: () => !pts.length && kind === 'line' && tcSugChip(sug, () => {}).length ? [tcSugMsg(sug), [...tcSugChip(sug, () => { sug = null; }), { t: 'Không', f: () => { sug = null; refreshPrompt(); } }, { t: 'Tường', f: () => setTool('wallax') }, { t: 'Vách TC', f: () => setTool('tc') }]] : [pts.length ? 'Chạm điểm tiếp, hoặc gõ chiều dài theo hướng tay' : (kind === 'wall' ? 'Tường: chạm điểm đầu (nét cắt 0.35)' : 'Chạm điểm đầu, hoặc kéo một phát ra line'),
      pts.length >= 2 ? [...(pts.length >= 3 ? [{ t: 'Đóng', f: () => T.finish(true) }] : []), { t: 'Bỏ điểm vừa vẽ', f: () => { T.undoStep(); } }, finishBtn(() => T.finish())] : (pts.length || kind === 'wall' ? [] : [{ t: 'Tường', f: () => setTool('wallax') }, { t: 'Vách TC', f: () => setTool('tc') }])],
    extra: () => pts.flatMap((p, i) => i ? [{ p, k: 'end' }, { p: mid(pts[i - 1], p), k: 'mid' }] : [{ p, k: 'end' }]),
    down(sp) { down = { sp, p: snapAt(sp, T.base, T.extra()).p }; if (!pts.length) { sug = null; pts.push(down.p); down.first = true; cur = down.p; refreshPrompt(); redraw(); } }, // đặt bút là có điểm đầu, kéo là thấy nét
    move(sp) { trackPts = pts.slice(0, -1); snapRes = snapAt(sp, T.base, T.extra()); cur = snapRes.p; redraw(); }, // gióng tự từ các điểm đã vẽ (vd điểm đầu)
    up(sp) {
      trackPts = pts.slice(0, -1); const s = snapAt(sp, T.base, T.extra()); const p = s.p;
      const dragged = down && Math.hypot(sp[0] - down.sp[0], sp[1] - down.sp[1]) > 12;
      const now = performance.now(), dbl = T.lastUp && now - T.lastUp.t < 400 && Math.hypot(sp[0] - T.lastUp.sp[0], sp[1] - T.lastUp.sp[1]) < 18 && !dragged;
      T.lastUp = { t: now, sp };
      if (dbl && !(down && down.first)) { if (T.lastUp0) pts.pop(); T.lastUp = null; T.finish(); return; } /* chạm đúp: bỏ điểm vừa thêm ở cú chạm 1, chốt nét rồi thoát */
      T.lastUp0 = !(down && down.first);
      if (down && down.first) { if (dragged && dist(p, pts[0]) > 1e-6) pts.push(p); }
      else if (pts.length && dist(p, pts[pts.length - 1]) < 1e-6) { T.finish(); return; }
      else if (pts.length >= 2 && dist(p, pts[0]) < 1e-6) { T.finish(true); return; }
      else pts.push(p);
      down = null; refreshPrompt(); redraw();
    },
    number(str) {
      const v = parseVec(str, pts.length ? kpDir || (cur && sub(cur, T.base)) : null, pts.length ? T.base : null); if (!v) return false;
      if (!pts.length) pts.push(v.abs || [0, 0]); else pts.push(add(T.base, v.rel));
      refreshPrompt(); redraw(); return true;
    },
    undoStep() { if (!pts.length) return false; pts.pop(); refreshPrompt(); return true; },
    finish(close) {
      if (pts.length >= 2) {
        snapshot();
        let e;
        if (pts.length === 2 && !close) e = { t: 'line', a: pts[0], b: pts[1] };
        else e = { t: 'pl', v: pts.map((p) => [p[0], p[1], 0, 0]), cl: !!close };
        if (kind === 'wall' && e.cl && wallFillOf(e.v)) e.hatch = 'ANSI31';
        if (kind === 'line' && e.cl && wallLike(e.v)) { e.hatch = 'ANSI31'; e.L = 'TUONG'; toast('Đã nhận là tường (dày ' + Math.round(wallT(e.v)) + ')' + (tcStd(tcRingT(e.v)) ? ', vách thạch cao thì chọn rồi bấm "Thành vách TC"' : ', chạm chữ layer nếu muốn đổi')); }
        addEnt(e, lay); afterChange();
        sug = kind === 'line' ? tcSuggest(e) : null; if (sug) toast(tcSugMsg(sug));
      }
      pts = []; trackPts = []; refreshPrompt(); redraw();
    },
    end() { T.finish(); trackPts = []; },
    cancel() { if (pts.length >= 2) T.finish(); else { pts = []; refreshPrompt(); } },
    draw(c, V) {
      const L = doc.layers[AUTO[lay]] || {};
      const lw = (L.lw || 0) > 0.2 ? L.lw * 7 : 1.2;
      c.save(); c.strokeStyle = C_PRE(); c.lineWidth = lw;
      if (pts.length) {
        c.beginPath(); pts.forEach((p, i) => { const s = toS(p); i ? c.lineTo(s[0], s[1]) : c.moveTo(s[0], s[1]); });
        const pv = kpPick && cur ? (() => { const d = KP_DIRS[kpPick], n = Number(kpBuf), L = n > 0 ? n : dist(cur, T.base); return add(T.base, [d[0] * L, d[1] * L]); })() : cur; // đã bấm mũi tên hướng: nét xem trước đi theo hướng đó
        if (pv) { const s = toS(pv); c.lineTo(s[0], s[1]); }
        c.stroke();
        for (let i = 1; i < pts.length; i++) ghostDim(c, pts[i - 1], pts[i], 1);
        if (cur) { const b = T.base, s = toS(cur); const L2 = dist(b, cur); if (L2 > 1e-6) label(c, s[0] + 46, s[1] - 28, `${fmtNum(L2)} · ${fmtNum(G.normAng(ang(sub(cur, b))) * 180 / Math.PI)}°`); }
      }
      c.restore();
    },
  };
  return T;
}
// TÁCH SỐ DÙNG CHUNG: dấu phẩy, dấu chấm, Tab (thành phẩy), dấu cách, chấm phẩy đều là tách 2 số (dài,rộng / dx,dy).
// Vẽ mm không ai gõ số lẻ nên 2000.140 = 2000,140. Ô chỉ nhận một số (hệ số Scale, góc, cote mét, độ dốc) và số có đuôi đơn vị (3.6m) thì chấm vẫn là thập phân
const SEP_RE = /[,.;\s]/;
const hasSep = (str) => SEP_RE.test(String(str).trim());
// 2000, (Tab xong Enter luôn) là một số
const splitNums = (str) => { const t = String(str).trim().replace(/^@/, '').replace(/\s*[,.;]$/, ''); return t ? t.split(/\s*[,.;]\s*|\s+/).map((x) => x === '' ? NaN : Number(x)) : []; };
// LUẬT DẤU khi gõ x,y tương đối (Nam chốt 13/12/2026): số KHÔNG dấu thì phía theo con trỏ đang đứng so với điểm đầu, xét riêng từng trục
// (chuột bên trái thì x đi trái, chuột bên dưới thì y đi xuống); gõ dấu - là luôn trái / xuống, dấu + là luôn phải / lên, bất kể con trỏ.
// sg = [sx, sy] là phía theo con trỏ (1 hoặc -1). Toạ độ tuyệt đối (điểm đầu tiên) thì không áp, gõ sao lấy vậy
const signedXY = (str, sg) => { const t = String(str).trim().replace(/^@/, '').replace(/\s*[,.;]$/, ''); if (!t) return []; return t.split(/\s*[,.;]\s*|\s+/).map((tk, i) => { const v = tk === '' ? NaN : Number(tk); return !isFinite(v) || /^[+-]/.test(tk) ? v : Math.abs(v) * ((sg && sg[i]) || 1); }); };
const sgOf = (dv) => dv ? [Math.sign(dv[0]) || 1, Math.sign(dv[1]) || 1] : [1, 1];
// "600" → dài 600 theo hướng; "600,200" hay "600.200" → dời x,y theo luật dấu trên; "600<30" → dài + góc
// base: điểm đầu (để lấy phía con trỏ theo chuột thô như quadOf); không có thì lấy phía theo dirv
function parseVec(str, dirv, base) {
  str = String(str).trim();
  if (!str) return null;
  if (str.includes('<')) { str = str.replace(/\s+/g, ''); const [l, a] = str.split('<').map(Number); if (!isFinite(l) || !isFinite(a)) return null; const v = mul(dir(a * Math.PI / 180), l); return { rel: v, abs: v }; }
  if (hasSep(str)) { const q = splitNums(str); if (q.length !== 2 || !q.every(isFinite)) return null; const sg = base ? quadOf(base, dirv ? add(base, dirv) : null) : dirv ? sgOf(dirv) : null; return { rel: sg ? signedXY(str, sg) : q, abs: q }; }
  const l = Number(str); if (!isFinite(l)) return null;
  const d = dirv && len(dirv) > 1e-9 ? norm(dirv) : [1, 0];
  return { rel: mul(d, l), abs: null, len: l };
}

// Ô hai số (rộng, cao): 2000,140 hay 2000.140 hay 2000 Tab 140 hay @2000,140 đều là 2000 × 140
const pair = splitNums;
/* gõ rộng,cao sau điểm góc đầu: hình nằm về phía con trỏ thật (Nam báo 13/12/2026: bật F8 gõ 100,640 mà rê phải vẫn vẽ sang trái).
   Lấy theo vị trí chuột thô (lastSp), không theo điểm đã bắt: điểm bắt (góc tường, Gần nhất, khoá trục) có thể nằm lệch sang phía kia của góc đầu.
   Phím mũi tên trên bàn phím số thắng; chuột chưa rời góc đầu (dưới 3 px) thì theo điểm bắt, không có thì phải, lên */
function quadOf(a, cur) {
  if (kpDir) return [kpDir[0] || 1, kpDir[1] || 1];
  const s = a && lastSp ? toS(a) : null;
  if (s) { const dx = lastSp[0] - s[0], dy = s[1] - lastSp[1]; return [Math.abs(dx) >= 3 ? Math.sign(dx) : cur ? Math.sign(cur[0] - a[0]) || 1 : 1, Math.abs(dy) >= 3 ? Math.sign(dy) : cur ? Math.sign(cur[1] - a[1]) || 1 : 1]; }
  return [cur ? Math.sign(cur[0] - a[0]) || 1 : 1, cur ? Math.sign(cur[1] - a[1]) || 1 : 1];
}

// ---------- rectang ----------
function rectTool(o = {}) {
  let zone = false, a = null, cur = null, down = null, nk = 0, nt = 0, sug = null, tpv = null; const cut = !!o.cut; // cut: khung khoét tường của Trim; sug: chữ nhật vừa vẽ giống vách TC; nt, tpv: số đoạn đã cắt, đoạn sắp cắt (rê chuột)
  const scope = cut && sel.size ? new Set(sel) : null; // chọn sẵn nét rồi Trim: chạm chỉ cắt trên các nét đó (Nam 14/12/2026), nút kéo tắt cho khỏi chen vào
  const mk = (p, q) => ({ t: 'rect', o: [Math.min(p[0], q[0]), Math.min(p[1], q[1])], w: Math.abs(q[0] - p[0]), h: Math.abs(q[1] - p[1]), a: 0, k: 0, r: 0 });
  const T = {
    btn: cut ? 'trim' : 'rect', num: true, noFrom: cut, idle: () => !a, kpLab: () => a ? 'Rộng,cao' : 'Điểm góc x,y', endKeys: cut, grips: cut ? false : undefined,
    gripSkip: (g) => g.kind === 'rc-c' || g.kind === 'pl-v' || g.kind === 'ln-a' || g.kind === 'ln-b', // Nam 16/12/2026: vẽ nối tiếp từ góc hình vừa vẽ (vẫn đang chọn) là vẽ hình mới, không cầm nút góc / vào bo góc
    get base() { return a; },
    prompt: () => cut
      ? [a ? 'Khung khoét: chạm góc đối diện, hoặc gõ rộng,cao (vd 900,220)' : (nk || nt ? `Đã ${nk ? `khoét ${nk} ô` : ''}${nk && nt ? ', ' : ''}${nt ? `cắt ${nt} đoạn` : ''}. ` : '') + 'Trim: chạm nét để cắt, hoặc Chọn vùng / kéo khung đè tường để khoét, chạm trống là xong', a ? [] : [{ t: 'Chọn vùng', on: zone, f: () => { zone = !zone; refreshPrompt(); } }, { t: 'Cắt nét', f: () => setTool('trim', { tap: 1 }) }, { t: 'Extend', f: () => setTool('trim', { ext: true }) }, finishBtn(() => setTool('sel'))]]
      : !a && tcSugChip(sug, () => {}).length ? [tcSugMsg(sug), [...tcSugChip(sug, () => { sug = null; }), { t: 'Không', f: () => { sug = null; refreshPrompt(); } }]]
      : [a ? 'Chạm góc đối diện, hoặc gõ rộng,cao (vd 600,720)' : 'Chạm góc đầu, hoặc kéo một phát ra rectang', a ? [] : [...(() => { const o = sel.size === 1 ? byId([...sel][0]) : null; return rsOk(o) ? [{ t: rsLab(o), go: true, f: () => setTool('rsize', { id: o.id, back: 'rect' }) }] : []; })(), { t: 'Tường tự gộp', f: () => { WA.m = 'cn'; saveWA(); setTool('wallax'); } }, { t: 'Vách TC', f: () => { TCS.m = 'cn'; saveTC(); setTool('tc'); } }, { t: 'Cột', f: () => setTool('col') }]],
    down(sp) { down = { sp, p: snapAt(sp).p }; sug = null; tpv = null; },
    move(sp, ev) {
      snapRes = cornerSnap(sp, a); cur = snapRes.p; tpv = null;
      if (cut && !a && !down && ev && ev.pointerType === 'mouse') { const h = trimTapPick(sp, scope); if (h) { const pl = trimPlan(h.e, h.x); tpv = pl ? pl.gone : null; if (tpv) snapRes = null; } } // rê chuột: đoạn sắp cắt tô đỏ
      redraw();
    },
    up(sp) {
      const p = cornerSnap(sp, a).p;
      if (!a && down && Math.hypot(sp[0] - down.sp[0], sp[1] - down.sp[1]) > 12) { T.make(down.p, p); return; }
      if (cut && !a && !zone) { // Khung: chạm vào chữ nhật (hình kín) vẽ sẵn đè lên tường là khoét theo hình đó rồi xoá hình
        const wp = toW(sp), R = doc.ents.find((e) => colConvOk(e) && !hatchOf(e) && visible(e) && bbHit(info(e).bb, [wp[0], wp[1], wp[0], wp[1]], 0) && inRing(wp, flatSegs(info(e).segs).map((q) => [q[0], q[1]])) && boxWalls(e).length);
        if (R) { boxCutSel([R]); nk++; down = null; refreshPrompt(); redraw(); return; }
        const h = trimTapPick(sp, scope); // chạm vào nét: cắt đoạn đó tới chỗ giao (đoạn cuối polyline không có gì cắt thì bỏ đoạn đó)
        if (h) { snapshot(); if (trimInScope(h.e, h.x, scope)) { nt++; afterChange(); } down = null; tpv = null; cur = null; refreshPrompt(); redraw(); return; }
      }
      if (cut && !a && !zone) { down = null; tpv = null; setTool('sel'); return; } // Nam 14/12/2026: chạm ra khoảng trống là kết thúc Trim, về lệnh chọn (kéo khung đè tường vẫn khoét)
      if (!a) { a = p; refreshPrompt(); redraw(); return; }
      { const s1 = toS(a), s2 = toS(p); if (Math.hypot(s1[0] - s2[0], s1[1] - s2[1]) < 10) { a = null; refreshPrompt(); redraw(); return; } } /* chạm 2 lần gần như 1 chỗ: không tạo hình tí hon */
      T.make(a, p);
    },
    make(p, q) {
      if (Math.abs(q[0] - p[0]) < 1e-6 || Math.abs(q[1] - p[1]) < 1e-6) { a = null; refreshPrompt(); return; }
      if (cut) { if (boxCut(mk(p, q))) nk++; zone = false; a = null; cur = null; down = null; refreshPrompt(); redraw(); return; }
      snapshot(); const e = addEnt(mk(p, q), 'rect'); afterChange(); a = null; cur = null; down = null; sug = tcSuggest(e); if (sug) toast(tcSugMsg(sug));
      sel.clear(); sel.add(e.id); updCtx(); refreshPrompt(); redraw();
    },
    number(str) {
      if (!a) { const v = parseVec(str); if (!v || !v.abs) return false; a = v.abs; refreshPrompt(); redraw(); return true; }
      const sg = quadOf(a, cur), parts = signedXY(str, sg); if (!parts.length || !parts.every(isFinite)) return false;
      const w = parts[0], h = parts.length > 1 ? parts[1] : sg[1] * (cur ? Math.abs(cur[1] - a[1]) : Math.abs(parts[0]));
      T.make(a, [a[0] + w, a[1] + h]); return true;
    },
    undoStep() { if (!a) return false; a = null; refreshPrompt(); return true; },
    cancel() { a = null; tpv = null; refreshPrompt(); },
    draw(c, V) {
      if (tpv) { c.save(); c.strokeStyle = '#ef4444'; c.lineWidth = 2.5; c.setLineDash([6, 4]); c.beginPath(); pathSegs(c, V, G.segsOfVerts(tpv, false)); c.stroke(); c.restore(); }
      // đặt bút là bắt đầu: đang kéo chéo cũng hiện hình và số ở cạnh dọc trái, cạnh ngang trên
      const p0 = a || (down && down.p && cur && dist(down.p, cur) > 1e-6 ? down.p : null);
      if (p0 && cur && Math.abs(cur[0] - p0[0]) > 1e-6 && Math.abs(cur[1] - p0[1]) > 1e-6) { const e = mk(p0, cur); drawEnt(c, V, e, { color: cut ? "#ef4444" : C_PRE(), lwpx: 1.3 }); const C = G.rectCorners(e); ghostDim(c, C[3], C[2], 1); ghostDim(c, C[0], C[3], 1); }
    },
  };
  return T;
}
// ---------- circle ----------
function circleTool() {
  let c0 = null, cur = null, down = null, dia = false;
  const T = {
    btn: 'circle', num: true, idle: () => !c0, kpLab: () => c0 ? (dia ? 'Đường kính Ø' : 'Bán kính R') : 'Tâm x,y',
    get base() { return c0; },
    prompt: () => [c0 ? 'Chạm để chốt bán kính, hoặc gõ số' : 'Chạm tâm, hoặc kéo từ tâm ra', c0 ? [{ t: 'Gõ R', on: !dia, f: () => { dia = false; refreshPrompt(); } }, { t: 'Gõ Ø', on: dia, f: () => { dia = true; refreshPrompt(); } }] : []],
    down(sp) { down = { sp, p: snapAt(sp).p }; if (!c0) { c0 = down.p; down.first = true; cur = c0; refreshPrompt(); redraw(); } }, // đặt bút là có tâm, kéo là thấy hình tròn
    move(sp) { if (c0) { snapRes = null; cur = T.rPt(sp); } else { snapRes = snapAt(sp); cur = snapRes.p; } redraw(); },
    /* bán kính chỉ kéo theo phương X hoặc Y (0/90/180/270°), không bắt điểm, tròn theo bước lưới */
    rPt(sp) { const w = toW(sp), v = sub(w, c0), x = Math.abs(v[0]) >= Math.abs(v[1]); const L = gridR(Math.abs(x ? v[0] : v[1])) || 0, sg = Math.sign(x ? v[0] : v[1]) || 1; return x ? [c0[0] + sg * L, c0[1]] : [c0[0], c0[1] + sg * L]; },
    up(sp) {
      if (down && down.first) { const dr = Math.hypot(sp[0] - down.sp[0], sp[1] - down.sp[1]) > 12; down = null; if (dr) T.make(dist(T.rPt(sp), c0)); return; }
      T.make(dist(T.rPt(sp), c0));
    },
    make(r) { if (r < 1e-6) return; snapshot(); const e = addEnt({ t: 'circle', c: c0, r }, 'circle'); afterChange(); c0 = null; sel = new Set([e.id]); refreshPrompt(); updCtx(); redraw(); }, // vẽ tiếp được, chạm đúp chỗ trống để thoát
    number(str) { if (!c0) { const v = parseVec(str); if (!v || !v.abs) return false; c0 = v.abs; refreshPrompt(); redraw(); return true; } const r = Number(str); if (!(r > 0)) return false; T.make(dia ? r / 2 : r); return true; },
    undoStep() { if (!c0) return false; c0 = null; refreshPrompt(); return true; },
    cancel() { c0 = null; refreshPrompt(); },
    draw(c, V) { if (c0 && cur) { const r = dist(c0, cur); drawEnt(c, V, { t: 'circle', c: c0, r }, { color: C_PRE(), lwpx: 1.3 }); const s = toS(cur), o = toS(c0); c.save(); c.strokeStyle = C_GUIDE(); c.setLineDash([4, 5]); c.beginPath(); c.moveTo(o[0], o[1]); c.lineTo(s[0], s[1]); c.stroke(); c.restore(); label(c, s[0] + 46, s[1] - 28, `R ${fmtNum(r)} · Ø ${fmtNum(r * 2)}`); } },
  };
  return T;
}
// ---------- arc ----------
// cung qua 3 điểm: điểm đầu p, điểm giữa m (nằm trên cung), điểm cuối q → {c, r, a0, a1} (a0 → a1 ngược chiều kim đồng hồ)
function arc3(p, m, q) {
  const b = sub(m, p), c = sub(q, p), d = 2 * crs(b, c), s = Math.max(len(b), len(c), len(sub(q, m)));
  if (s < 1e-6 || Math.abs(d) < 1e-9 * s * s) return null; // thẳng hàng
  const bb = dot(b, b), cc = dot(c, c), o = add(p, [(c[1] * bb - b[1] * cc) / d, (b[0] * cc - c[0] * bb) / d]), r = dist(o, p);
  if (r > 1e8) return null;
  const t1 = ang(sub(p, o)), t2 = ang(sub(m, o)), t3 = ang(sub(q, o));
  return G.normAng(t2 - t1) < G.normAng(t3 - t1) ? { c: o, r, a0: t1, a1: t3 } : { c: o, r, a0: t3, a1: t1 };
}
// cung nối hai đầu p, q với bán kính R, phồng về phía điểm s. R âm: lấy cung lớn
function arcSER(p, q, R, s) {
  const h = dist(p, q) / 2, A = Math.abs(R); if (h < 1e-6 || A < h - 1e-9) return null;
  const m = mid(p, q), n = perp(norm(sub(q, p))), sd = Math.sign(dot(sub(s, m), n)) || 1, k = Math.sqrt(Math.max(0, A * A - h * h));
  return arc3(p, add(m, mul(n, sd * (R > 0 ? A - k : A + k))), q);
}
const arcSweep = (a) => G.normAng(a.a1 - a.a0) || G.TAU;
const arcMidOf = (a) => add(a.c, mul(dir(a.a0 + arcSweep(a) / 2), a.r));
let arcMode = LS.getItem('sadcu-arc') || '3p';
function arcTool() {
  let pts = [], cur = null, down = null, acc = 0, prevT = null, flip = false;
  const M = () => arcMode;
  const setM = (m) => { arcMode = m; LS.setItem('sadcu-arc', m); pts = []; acc = 0; refreshPrompt(); redraw(); };
  // cung tâm c, điểm đầu s, hướng tới điểm e; chiều theo đường rê chuột (acc), mặc định ngược kim đồng hồ
  const ceArc = (e, sweepDeg) => {
    const [c, s] = pts, r = dist(c, s), ts = ang(sub(s, c)); if (r < 1e-6) return null;
    let sg = (Math.abs(acc) > 1e-6 ? Math.sign(acc) : 1) * (flip ? -1 : 1), sw;
    if (sweepDeg != null) { if (sweepDeg < 0) { sg = -sg; sweepDeg = -sweepDeg; } sw = Math.min(360, sweepDeg) * Math.PI / 180; }
    else { if (!e || dist(e, c) < 1e-6) return null; sw = sg > 0 ? G.normAng(ang(sub(e, c)) - ts) : G.normAng(ts - ang(sub(e, c))); }
    if (sw < 1e-6) return null;
    return sg > 0 ? { c, r, a0: ts, a1: ts + sw } : { c, r, a0: ts - sw, a1: ts };
  };
  const preview = (p) => { // cung đang dựng tới điểm p
    if (pts.length < 2 || !p) return null;
    if (M() === 'ce') return ceArc(p);
    if (M() === 'se') return arc3(pts[0], p, pts[1]);
    return arc3(pts[0], pts[1], p);
  };
  const base = () => (M() === 'ce' ? pts[0] : pts[pts.length - 1]) || null;
  // khoá phương X, Y và hít góc chỉ áp cho bán kính (tâm) và dây cung (2 đầu); cung 3 điểm, điểm phồng thì tự do
  const sb = () => (M() === 'ce' ? pts[0] : M() === 'se' && pts.length === 1 ? pts[0] : null) || null;
  const T = {
    btn: 'arc', num: true, endKeys: true, idle: () => !pts.length,
    get base() { return base(); },
    kpLab: () => { const n = pts.length, m = M(); if (!n) return m === 'ce' ? 'Tâm x,y' : 'Điểm đầu x,y'; if (m === 'ce') return n === 1 ? 'Bán kính R' : 'Góc ở tâm °'; if (m === 'se') return n === 1 ? 'Dây cung dài' : 'Bán kính R'; return 'Dài, hoặc x,y'; },
    prompt: () => {
      const n = pts.length, m = M();
      const txt = m === 'ce' ? ['Chạm tâm cung', 'Chạm điểm đầu, hoặc gõ R', 'Rê theo chiều muốn vẽ rồi chạm điểm cuối, hoặc gõ góc'][n]
        : m === 'se' ? ['Chạm điểm đầu, hoặc kéo một phát từ đầu tới cuối', 'Chạm điểm cuối', 'Kéo cho cung phồng ra rồi chạm, hoặc gõ R (R âm là cung lớn)'][n]
          : ['Arc 3 điểm: chạm điểm đầu, hoặc kéo một phát ra 2 điểm', 'Chạm điểm thứ hai trên cung', 'Chạm điểm cuối'][n];
      const chips = [{ t: '3 điểm', on: m === '3p', f: () => setM('3p') }, { t: 'Tâm', on: m === 'ce', f: () => setM('ce') }, { t: '2 đầu + R', on: m === 'se', f: () => setM('se') }];
      if (m === 'ce' && n === 2) chips.push({ t: 'Đảo chiều', f: () => { flip = !flip; redraw(); } });
      chips.push(finishBtn(() => setTool('sel')));
      return [txt, chips];
    },
    down(sp) { down = { sp, p: snapAt(sp, sb()).p, first: !pts.length }; if (!pts.length) { pts = [down.p]; cur = down.p; acc = 0; prevT = null; refreshPrompt(); redraw(); } },
    move(sp) {
      snapRes = snapAt(sp, sb()); cur = snapRes.p;
      if (M() === 'ce' && pts.length === 2) { const t = ang(sub(cur, pts[0])); if (prevT != null) { let d = t - prevT; d -= Math.round(d / G.TAU) * G.TAU; acc += d; } prevT = t; }
      redraw();
    },
    up(sp) {
      const p = snapAt(sp, sb()).p, d = down; down = null;
      if (d && d.first) { // vừa đặt điểm đầu: kéo một phát thì có luôn điểm thứ hai
        if (Math.hypot(sp[0] - d.sp[0], sp[1] - d.sp[1]) > 12 && dist(p, pts[0]) > 1e-6) T.add(p);
        refreshPrompt(); redraw(); return;
      }
      if (!pts.length) { pts = [p]; refreshPrompt(); redraw(); return; }
      if (dist(p, pts[pts.length - 1]) < 1e-6) return; // chạm lại đúng chỗ cũ
      T.add(p);
    },
    add(p) {
      if (pts.length < 2) { pts.push(p); if (M() === 'ce' && pts.length === 2) { acc = 0; prevT = ang(sub(p, pts[0])); } refreshPrompt(); redraw(); return; }
      const a = preview(p); if (!a) { toast('Ba điểm thẳng hàng, chưa ra cung'); return; }
      T.make(a);
    },
    make(a) {
      snapshot(); const e = addEnt({ t: 'arc', c: [a.c[0], a.c[1]], r: a.r, a0: a.a0, a1: a.a1 }, 'line'); afterChange();
      pts = []; acc = 0; prevT = null; flip = false; sel = new Set([e.id]); refreshPrompt(); updCtx(); redraw(); // vẽ tiếp được
    },
    number(str) {
      const n = pts.length, m = M();
      if (!n) { const v = parseVec(str); if (!v || !v.abs) return false; pts = [v.abs]; refreshPrompt(); redraw(); return true; }
      const hv = kpDir || (cur && sub(cur, base()));
      if (n === 1) { // R (tâm), hay khoảng tới điểm kế
        const v = parseVec(str, hv, base()); if (!v || (m === 'ce' && v.len != null && !(v.len > 0))) return false;
        T.add(add(pts[0], v.rel)); return true;
      }
      if (m === 'ce') { const g = Number(str); if (!isFinite(g) || !g) return false; const a = ceArc(null, g); if (!a) return false; T.make(a); return true; }
      if (m === 'se') { const R = Number(str); if (!isFinite(R) || !R) return false; const a = arcSER(pts[0], pts[1], R, cur || add(mid(pts[0], pts[1]), perp(sub(pts[1], pts[0])))); if (!a) { toast(`R phải từ ${fmtNum(dist(pts[0], pts[1]) / 2)} trở lên`); return true; } T.make(a); return true; }
      const v = parseVec(str, hv, base()); if (!v) return false; T.add(add(pts[1], v.rel)); return true;
    },
    undoStep() { if (!pts.length) return false; pts.pop(); acc = 0; prevT = null; refreshPrompt(); return true; },
    cancelPress() { if (down && down.first) pts = []; down = null; refreshPrompt(); redraw(); },
    cancel() { pts = []; down = null; refreshPrompt(); },
    draw(c, V) {
      if (!pts.length) return;
      const st = { color: C_PRE(), lwpx: 1.3 }, m = M();
      c.save(); c.strokeStyle = C_GUIDE(); c.setLineDash([4, 5]); c.beginPath();
      const ln = (a, b) => { const s1 = toS(a), s2 = toS(b); c.moveTo(s1[0], s1[1]); c.lineTo(s2[0], s2[1]); };
      if (m === 'ce') { ln(pts[0], pts[1] || cur || pts[0]); if (pts.length === 2 && cur) ln(pts[0], cur); }
      else if (pts.length === 2 && m === 'se') ln(pts[0], pts[1]);
      c.stroke(); c.restore();
      for (const p of pts) { const s = toS(p); c.fillStyle = C_PRE(); c.beginPath(); c.arc(s[0], s[1], 3.5, 0, G.TAU); c.fill(); }
      if (!cur) return;
      const s = toS(cur);
      if (pts.length === 1) {
        if (m !== 'ce') drawEnt(c, V, { t: 'line', a: pts[0], b: cur }, st);
        const L = dist(pts[0], cur); if (L > 1e-6) label(c, s[0] + 46, s[1] - 28, m === 'ce' ? `R ${fmtNum(L)}` : `${fmtNum(L)} · ${fmtNum(G.normAng(ang(sub(cur, pts[0]))) * 180 / Math.PI)}°`);
        return;
      }
      const a = preview(cur);
      if (!a) { drawEnt(c, V, { t: 'line', a: pts[0], b: m === '3p' ? cur : pts[1] }, st); return; }
      drawEnt(c, V, { t: 'arc', ...a }, st);
      label(c, s[0] + 46, s[1] - 28, `R ${fmtNum(a.r)} · ${fmtNum(Math.round(arcSweep(a) * 1800 / Math.PI) / 10)}°`);
    },
  };
  return T;
}
// ---------- chữ ----------
/* chữ mới: dòng đầu nằm trên điểm chạm, gõ thêm dòng thì chữ chảy xuống dưới (như DTEXT/MTEXT của AutoCAD).
   Neo góc trên-trái, điểm neo cao hơn điểm chạm đúng 1 chiều cao chữ, nên chữ 1 dòng vẫn nằm y chỗ cũ. */
const newText = (p, s, h, st) => fmtSet({ t: 'text', p: [p[0], p[1] + h], s, h, a: 0, at: 'tl' }, st);
/* đậm (b), gạch chân (u) cho cả chữ; nhớ kiểu lần trước cho chữ mới */
// kiểu chữ đang gõ (đậm, gạch chân, nghiêng, khung bo góc): nhớ cho lần gõ sau, cả khi mở lại app
const TXT_ST = { b: false, u: false, i: false, fr: false };
try { const o = JSON.parse(LS.getItem('sadcu-txt-st') || '{}'); for (const k in TXT_ST) TXT_ST[k] = !!o[k]; } catch { /* */ }
const saveTxtSt = () => { try { LS.setItem('sadcu-txt-st', JSON.stringify(TXT_ST)); } catch { /* */ } };
const fmtSet = (e, st) => { const n = { ...e }; for (const k of ['b', 'u', 'i']) { if (st && st[k]) n[k] = true; else delete n[k]; } return n; };
/* sửa chữ mà đổi số dòng: giữ dòng đầu đứng yên, các dòng chảy xuống (đổi neo đáy, giữa sang neo trên) */
function keepTop(e, n) {
  const n0 = shown(e).split('\n').length, n1 = shown(n).split('\n').length, at = e.at || 'bl';
  if (n0 === n1 || e.ld || at[0] === 't') return n;
  const th = e.h * (1 + (n0 - 1) * 1.45), up = at[0] === 'm' ? th / 2 : th;
  return { ...n, at: 't' + at[1], p: add(e.p, mul(perp(dir(e.a || 0)), up)) };
}
function textTool() {
  return {
    btn: 'text', idle: () => true,
    prompt: () => ['Chạm chỗ cần ghi chữ', []],
    down() {},
    move(sp) { snapRes = snapAt(sp); redraw(); },
    up(sp) { const p = snapAt(sp).p; askText(sp, '', (s, st) => { if (!s.trim()) return; snapshot(); const e = addEnt(newText(p, s, SET.txt * SET.sc, st), 'text'); if (st.fr) txFrameAdd([e]); afterChange(); }, TXT_ST, true); },
  };
}
// ---------- kéo cắt chân dim: chạm 1 chỗ, chân các dim đang chọn cắt đều tới đó ----------
// ---------- cọ lăn sơn: bôi thuộc tính của 1 hình sang các hình khác ----------
const MP_KEYS = ['L', 'c', 'lt', 'lts', 'lw'], MP_HATCH = ['hatch', 'hs', 'fill'];
function mpPick(sp) {
  const e = hitEnt(sp); if (e) return e;
  const wp = toW(sp); let best = null, ba = Infinity; // chạm vào lòng hình kín có hatch (vd giữa tường) cũng được
  for (const x of doc.ents) {
    if (!isClosedEnt(x) || !hatchOf(x) || !visible(x)) continue; let R0; try { R0 = ringOf(info(x).segs); } catch { continue; }
    if (R0.length > 2 && G.pointInPoly(wp, R0)) { const bb = info(x).bb || [0, 0, 1e9, 1e9], a = (bb[2] - bb[0]) * (bb[3] - bb[1]); if (a < ba) { ba = a; best = x; } }
  }
  return best;
}
function mpropTool() {
  const src = selEnts()[0]; if (!src) return null; let n = 0;
  const apply = (e) => {
    const m = { ...e };
    for (const k of MP_KEYS) { if (src[k] === undefined) delete m[k]; else m[k] = src[k]; }
    if (isClosedEnt(e) && isClosedEnt(src)) for (const k of MP_HATCH) { if (src[k] === undefined) delete m[k]; else m[k] = src[k]; }
    if (e.t === 'text' && src.t === 'text') { m.h = src.h; if (e.tw && src.h !== e.h) m.tw = e.tw * src.h / e.h; for (const k of ['b', 'u', 'i']) { if (src[k]) m[k] = true; else delete m[k]; } }
    return m;
  };
  return {
    btn: 'sel', idle: () => true,
    prompt: () => [n ? `Đã bôi ${n} hình. Chạm tiếp hình khác, chạm chỗ trống là xong` : 'Cọ lăn sơn: chạm các hình cần bôi thuộc tính (layer, nét, màu, hatch); chạm chỗ trống là xong', [{ t: 'Xong', f: () => setTool('sel') }]],
    down() {},
    move() {},
    up(sp) {
      const e = mpPick(sp); if (!e) { setTool('sel'); return; }
      if (e === src || lkd(e)) return;
      snapshot(); replaceEnt(e, apply(e)); afterChange(); n++; refreshPrompt(); redraw();
    },
    cancel() { setTool('sel'); },
    draw(c, V) { drawEnt(c, V, src, { color: C_PRE(), lwpx: 2 }); },
  };
}
function dimCutTool() {
  const ds = selEnts().filter((e) => e.t === 'dim' && !lkd(e) && !e.k); if (!ds.length) return null;
  let cur = null;
  const cut = (d, p) => { const n = perp(dir(d.an || 0)); return Math.abs(dot(sub(p, d.q), n)); };
  return {
    btn: 'sel', idle: () => true,
    prompt: () => ['Chạm chỗ muốn cắt chân dim cho đều', [{ t: 'Bỏ cắt', f: () => { snapshot(); for (const d of ds) { const n = { ...d }; delete n.xl; replaceEnt(d, n); } afterChange(); setTool('sel'); } }]],
    down() {},
    move(sp) { snapRes = snapAt(sp); cur = snapRes.p; redraw(); },
    up(sp) { const p = snapAt(sp).p; snapshot(); for (const d of ds) replaceEnt(d, { ...d, xl: cut(d, p) }); afterChange(); sel = new Set(ds.map((d) => d.id)); setTool('sel'); },
    cancel() { setTool('sel'); },
    draw(c, V) { if (!cur) return; for (const d of ds) { const g = { ...d, xl: cut(d, cur) }; drawEnt(c, V, g, { color: C_PRE() }); } const u = dir(ds[0].an || 0), a = toS(add(cur, mul(u, -1e6))), b = toS(add(cur, mul(u, 1e6))); c.save(); c.strokeStyle = C_GUIDE(); c.setLineDash([4, 5]); c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); c.stroke(); c.restore(); },
  };
}

// ---------- Trim: vuốt / bấm qua đoạn thừa là cắt tới chỗ giao gần nhất ----------
// mọi hình đưa về đường có bulge: line, polyline, rectang (kể cả bo góc), circle, arc
const TRIM_T = ['line', 'pl', 'rect', 'circle', 'arc'];
const trimOk = (e) => TRIM_T.includes(e.t) && !lkd(e) && visible(e) && !hatchOf(e) && !e.sf;
function trimPath(e) {
  if (e.t === 'line') return { pts: [[e.a[0], e.a[1], 0], [e.b[0], e.b[1], 0]], closed: false };
  if (e.t === 'pl' || e.t === 'rect') { const s = G.shapeOf(e); return { pts: s.pts.map((p) => [p[0], p[1], p[2] || 0]), closed: s.closed }; }
  if (e.t === 'circle') return { pts: [[e.c[0] + e.r, e.c[1], 1], [e.c[0] - e.r, e.c[1], 1]], closed: true };
  if (e.t === 'arc') { const sw = G.normAng(e.a1 - e.a0) || G.TAU; return { pts: [[...add(e.c, mul(dir(e.a0), e.r)), Math.tan(sw / 4)], [...add(e.c, mul(dir(e.a0 + sw), e.r)), 0]], closed: false }; }
  return null;
}
// điểm ở tỉ lệ f (0..1) trên đoạn p→q có bulge b
function bPt(p, q, b, f) {
  if (!b) return G.lerp(p, q, f);
  const A = G.bulgeArc(p, q, b); return add(A.c, mul(dir(A.a0 + f * 4 * Math.atan(b)), A.r));
}
// tỉ lệ f của điểm x (đã nằm trên đoạn) trên đoạn p→q
function bPar(p, q, b, x) {
  if (!b) { const d = sub(q, p), L2 = dot(d, d); return L2 ? dot(sub(x, p), d) / L2 : 0; }
  const A = G.bulgeArc(p, q, b), th = 4 * Math.atan(b), t = ang(sub(x, A.c));
  return (b > 0 ? G.normAng(t - A.a0) : G.normAng(A.a0 - t)) / Math.abs(th);
}
// khúc đường từ tham số u0 tới u1 (u = số thứ tự đoạn + tỉ lệ; đường kín thì u1 được vượt quá số đoạn)
function pathPiece(P, u0, u1) {
  const n = P.pts.length, N = P.closed ? n : n - 1, out = [];
  let u = u0;
  while (u < u1 - 1e-9) {
    const i = Math.floor(u + 1e-9), im = ((i % N) + N) % N, e = Math.min(i + 1, u1);
    const p = P.pts[im], q = P.pts[(im + 1) % n], b = p[2] || 0, f0 = Math.max(0, u - i), f1 = e - i;
    const a = bPt(p, q, b, f0); out.push([a[0], a[1], b ? Math.tan((f1 - f0) * Math.atan(b)) : 0]);
    u = e;
  }
  const i = Math.ceil(u1 - 1e-12) - 1, im = ((i % N) + N) % N;
  const z = bPt(P.pts[im], P.pts[(im + 1) % n], P.pts[im][2] || 0, u1 - i); out.push([z[0], z[1], 0]);
  return out;
}
// tham số các chỗ cắt trên hình e (giao với nét khác và tự giao)
function trimCuts(e, P, S) {
  const cuts = [], bb = info(e).bb, n = P.pts.length, N = S.length;
  const at = (i, x) => i + Math.min(1, Math.max(0, bPar(P.pts[i], P.pts[(i + 1) % n], P.pts[i][2] || 0, x)));
  for (const o of doc.ents) {
    if (o === e || !visible(o) || o.t === 'dim' || o.t === 'text' || o.ho) continue;
    const ob = info(o).bb; if (ob[0] > bb[2] + 1e-6 || ob[2] < bb[0] - 1e-6 || ob[1] > bb[3] + 1e-6 || ob[3] < bb[1] - 1e-6) continue;
    for (const g of info(o).segs) for (let i = 0; i < N; i++) for (const x of G.intersect(S[i], g)) cuts.push(at(i, x));
  }
  for (let i = 0; i < N; i++) for (let j = i + 2; j < N; j++) { // tự cắt (polyline vắt chéo qua chính nó)
    if (P.closed && i === 0 && j === N - 1) continue;
    for (const x of G.intersect(S[i], S[j])) { cuts.push(at(i, x)); cuts.push(at(j, x)); }
  }
  cuts.sort((a, b) => a - b);
  const out = []; for (const c of cuts) if (!out.length || c - out[out.length - 1] > 1e-7) out.push(c);
  if (P.closed && out.length > 1 && out[0] + N - out[out.length - 1] < 1e-7) out.pop();
  return P.closed ? out : out.filter((c) => c > 1e-7 && c < N - 1e-7);
}
// tính phương án cắt hình e tại điểm x: {keep:[khúc giữ lại], gone: khúc bị cắt}. Không nét nào cắt qua thì xoá cả hình
function trimPlan(e, x) {
  const P = trimPath(e); if (!P) return null;
  const S = G.segsOfVerts(P.pts, P.closed), N = S.length; if (!N) return null;
  let bi = 0, bd = Infinity; for (let i = 0; i < N; i++) { const d = G.distSeg(x, S[i]); if (d < bd) { bd = d; bi = i; } }
  const n = P.pts.length, f = Math.min(1, Math.max(0, bPar(P.pts[bi], P.pts[(bi + 1) % n], P.pts[bi][2] || 0, G.nearestOnSeg(x, S[bi])))), u = bi + f;
  const cuts = trimCuts(e, P, S);
  // polyline, rectang: phía nào không có chỗ giao thì lấy đỉnh của cạnh đang chạm làm biên, chỉ bỏ tới đó chứ không xoá cả nét
  if ((e.t === 'pl' || e.t === 'rect') && N > 1) {
    if (P.closed && cuts.length < 2) return { P, keep: [pathPiece(P, bi + 1, bi + N)], gone: pathPiece(P, bi, bi + 1) };
    if (!P.closed) {
      let lo = null, hi = null; for (const c of cuts) { if (c < u - 1e-9) lo = c; else if (c > u + 1e-9 && hi == null) hi = c; }
      if (lo == null) lo = bi; if (hi == null) hi = bi + 1;
      const keep = []; if (lo > 1e-9) keep.push(pathPiece(P, 0, lo)); if (hi < N - 1e-9) keep.push(pathPiece(P, hi, N));
      return { P, keep, gone: pathPiece(P, lo, hi) };
    }
  }
  if (P.closed) {
    if (cuts.length < 2) return { P, keep: [], gone: pathPiece(P, 0, N) }; // không có gì cắt qua: xoá cả hình như Trim nhanh của AutoCAD
    let lo = null, hi = null; for (const c of cuts) { if (c < u - 1e-9) lo = c; else if (c > u + 1e-9 && hi == null) hi = c; }
    if (lo == null) lo = cuts[cuts.length - 1] - N; if (hi == null) hi = cuts[0] + N;
    return { P, keep: [pathPiece(P, hi, lo + N)], gone: pathPiece(P, lo, hi) };
  }
  if (!cuts.length) return { P, keep: [], gone: pathPiece(P, 0, N) };
  let lo = null, hi = null; for (const c of cuts) { if (c < u - 1e-9) lo = c; else if (c > u + 1e-9 && hi == null) hi = c; }
  const keep = []; if (lo != null) keep.push(pathPiece(P, 0, lo)); if (hi != null) keep.push(pathPiece(P, hi, N));
  return { P, keep, gone: pathPiece(P, lo == null ? 0 : lo, hi == null ? N : hi) };
}
const GEO_KEYS = ['a', 'b', 'o', 'w', 'h', 'k', 'r', 'v', 'cl', 'c', 'a0', 'a1', 'hatch', 'hs', 'fill', 'sf', 'id', 'rv'];
function trimPiece(e, v) {
  const n = { ...e }; for (const k of GEO_KEYS) delete n[k];
  if (e.t === 'line') return { ...n, t: 'line', a: [v[0][0], v[0][1]], b: [v[v.length - 1][0], v[v.length - 1][1]] };
  if (e.t === 'circle' || e.t === 'arc') return { ...n, t: 'arc', c: [...e.c], r: e.r, a0: ang(sub(v[0], e.c)), a1: ang(sub(v[v.length - 1], e.c)) };
  return { ...n, t: 'pl', v: v.map((p) => [p[0], p[1], p[2] || 0, 0]), cl: false };
}
const pieceLen = (v) => { let s = 0; for (let i = 1; i < v.length; i++) s += dist(v[i - 1], v[i]); return s; };
// cắt thật: hình e đổi thành các khúc giữ lại. Trả về true nếu có cắt
function doTrim(e, x) {
  const pl = trimPlan(e, x); if (!pl) return false;
  const keep = pl.keep.filter((v) => pieceLen(v) > 1e-6 || (e.t === 'circle' || e.t === 'arc'));
  if (!keep.length) { doc.ents = doc.ents.filter((o) => o !== e); return true; }
  replaceEnt(e, trimPiece(e, keep[0]));
  for (const v of keep.slice(1)) addEnt(trimPiece(e, v));
  return true;
}
// ---------- Trim khoét tường (Nam 13/12/2026): tường đã hatch mà vẽ line ô cửa hay chữ nhật ô cửa cắt ngang, ----------
// Trim chạm (hoặc vuốt) vào lòng tường giữa các nét đó là bỏ đoạn tường ấy, như Trim 2 nét tường của CAD. Nét ô cửa nằm trọn trong chỗ khoét thì xoá theo.
function wallCutPlan(wp) {
  for (const w of doc.ents) {
    if (!colWallOk(w)) continue; const wb = info(w).bb; if (wp[0] < wb[0] || wp[0] > wb[2] || wp[1] < wb[1] || wp[1] > wb[3]) continue;
    const WS = info(w).segs.filter((g) => !g.tw), WR = flatSegs(WS).map((s) => [s[0], s[1]]);
    if (!inRing(wp, flatSegs(info(w).segs).map((s) => [s[0], s[1]]))) continue;
    const S = flatSegs(WS), cut = [];
    for (const o of doc.ents) {
      if (o === w || !visible(o) || !TRIM_T.includes(o.t) || o.ho || colWallOk(o) || !bbHit(info(o).bb, wb, 0.5)) continue;
      const before = S.length; flatSegs(info(o).segs, S); if (S.length > before) cut.push(o);
    }
    if (!cut.length) return { w, none: true };
    const f = findFace(S, wp); if (!f) return { w, none: true };
    const wA = Math.abs(ringArea(flatSegs(info(w).segs).map((s) => [s[0], s[1]]))); void WR;
    const fe = { t: 'pl', cl: true, v: f.ring.map((q) => [q[0], q[1], 0, 0]) };
    let ov = 0; try { ov = overlapArea(fe, w); } catch { ov = 0; }
    if (f.area >= wA - 1 || ov < f.area * 0.98) return { w, none: true }; // vùng chạm là cả tường, hoặc ăn ra ngoài tường
    const tol = 0.5, inF = (x, y) => inRing([x, y], f.ring) || f.ring.some((a, i) => G.distSeg([x, y], { k: 'L', a, b: f.ring[(i + 1) % f.ring.length] }) <= tol);
    const gone = cut.filter((o) => flatSegs(info(o).segs).every((s) => inF(s[0], s[1]) && inF(s[2], s[3]) && inF((s[0] + s[2]) / 2, (s[1] + s[3]) / 2)));
    return { w, f, fe, gone };
  }
  return null;
}
// khung chữ nhật đè lên tường (Trim, chip "Khung"): khoét phần tường nằm trong khung, tường tách thành các khối riêng, tự có nét bịt đầu
const ringOfE = (e) => flatSegs(info(e).segs).map((q) => [q[0], q[1]]);
// tường để khoét: tường thật (TUONG, ANSI31…), hoặc dải mỏng có hatch bất kỳ (Nam hatch tường bằng mẫu khác, hatch chạm vùng không viền)
const cutWallOk = (w) => colWallOk(w) || (isClosedEnt(w) && w.t !== 'circle' && !lkd(w) && !isCol(w) && visible(w) && !!hatchOf(w) && stripLike(ringOfE(w)));
// cắt bỏ phần nét e nằm trong hình kín R (giữ phần ngoài). Trả về true nếu có đổi
function clipOut(e, R) {
  const P = trimPath(e); if (!P) return false; const S = G.segsOfVerts(P.pts, P.closed), N = S.length; if (!N) return false;
  const n = P.pts.length, RR = ringOfE(R), cuts = [];
  for (let i = 0; i < N; i++) for (const g of info(R).segs) for (const x of G.intersect(S[i], g)) cuts.push(i + Math.min(1, Math.max(0, bPar(P.pts[i], P.pts[(i + 1) % n], P.pts[i][2] || 0, x))));
  cuts.sort((a, b) => a - b); const cs = []; for (const c of cuts) if (!cs.length || c - cs[cs.length - 1] > 1e-7) cs.push(c);
  const bnd = P.closed ? (cs.length ? [...cs, cs[0] + N] : [0, N]) : [0, ...cs.filter((c) => c > 1e-7 && c < N - 1e-7), N];
  const out = []; let drop = false;
  for (let k = 0; k + 1 < bnd.length; k++) {
    const u0 = bnd[k], u1 = bnd[k + 1]; if (u1 - u0 < 1e-9) continue;
    const um = (u0 + u1) / 2, im = Math.floor(um) % N, mp = bPt(P.pts[im], P.pts[(im + 1) % n], P.pts[im][2] || 0, um - Math.floor(um));
    if (inRing(mp, RR)) { drop = true; continue; } out.push(pathPiece(P, u0, u1));
  }
  if (!drop) return false;
  // nét kín: nối khúc cuối với khúc đầu nếu liền nhau
  if (P.closed && out.length > 1 && dist(out[out.length - 1][out[out.length - 1].length - 1], out[0][0]) < 1e-6) { const l = out.pop(); out[0] = [...l.slice(0, -1), ...out[0]]; }
  const keep = out.filter((v) => pieceLen(v) > 1e-6);
  if (!keep.length) { doc.ents = doc.ents.filter((o) => o !== e); return true; }
  const base = e.t === 'circle' ? { ...e, t: 'arc' } : e; replaceEnt(e, trimPiece(base, keep[0])); for (const v of keep.slice(1)) addEnt(trimPiece(base, v)); return true;
}
// nét bịt đầu tường chỗ khoét (tường hatch không viền): các khúc cạnh của R nằm trong lòng vòng W0
function boxCaps(R, W0, st) {
  for (const g of info(R).segs) {
    if (g.k !== 'L') continue; const ts = [0, 1], d = sub(g.b, g.a), L2 = dot(d, d) || 1;
    for (let i = 0; i < W0.length; i++) for (const x of G.intersect(g, { k: 'L', a: W0[i], b: W0[(i + 1) % W0.length] })) ts.push(dot(sub(x, g.a), d) / L2);
    ts.sort((a, b) => a - b);
    for (let k = 0; k + 1 < ts.length; k++) { if (ts[k + 1] - ts[k] < 1e-6) continue; const a = add(g.a, mul(d, ts[k])), b = add(g.a, mul(d, ts[k + 1])); if (inRing(G.lerp(a, b, 0.5), W0)) addEnt({ t: 'line', ...st, a, b }); }
  }
}
const boxWalls = (R) => { const rb = info(R).bb; return doc.ents.filter((w) => w !== R && cutWallOk(w) && bbHit(info(w).bb, rb, 0) && (() => { try { return overlapArea(R, w) > 1; } catch { return false; } })()); };
// chọn hình kín vẽ sẵn (rectang…) đè lên tường: chip "Khoét tường" trừ hình khỏi tường rồi xoá hình, như Solid Tools trừ khối
function boxCutSel(es) {
  snapshot(); let n = 0; const dead = new Set();
  for (const R of es) { if (boxCut(R, true)) { n++; dead.add(R.id); } }
  doc.ents = doc.ents.filter((e) => !dead.has(e.id)); for (const id of dead) sel.delete(id);
  afterChange(); refreshPrompt(); toast(n ? `Đã khoét tường theo ${n} hình, xoá hình khoét` : 'Hình chưa đè lên tường nào');
}
// mép khung lệch mép tường vài ly (bước lưới 1cm, kéo tay khó trùng): đẩy mép khung ra quá mặt tường 0,5 ly cho tường đứt hẳn, khỏi còn dải mỏng
function boxSnap(R, ws) {
  const V = ringOfE(R); if (V.length < 3) return R; const tol = Math.max(15, 6 / view.z);
  const c = V.reduce((a, q) => [a[0] + q[0] / V.length, a[1] + q[1] / V.length], [0, 0]), W = V.map((q) => [...q]); let moved = false;
  for (let i = 0; i < V.length; i++) {
    const a = V[i], b = V[(i + 1) % V.length], L = dist(a, b); if (L < 1e-6) continue;
    const u = mul(sub(b, a), 1 / L); let nn = [u[1], -u[0]]; if (dot(sub(c, a), nn) > 0) nn = mul(nn, -1); // pháp tuyến ra ngoài khung
    let best = 0;
    for (const w of ws) for (const g of info(w).segs) {
      if (g.k !== 'L' || g.tw) continue; const gu = sub(g.b, g.a), gl = len(gu); if (gl < 1e-6) continue;
      if (Math.abs(u[0] * gu[1] - u[1] * gu[0]) / gl > 0.01) continue; // không song song
      const d = dot(sub(g.a, a), nn); if (!(d > 1e-6 && d <= tol)) continue; // mặt tường nằm ngay ngoài mép khung
      const t0 = dot(sub(g.a, a), u), t1 = dot(sub(g.b, a), u); if (Math.max(t0, t1) < 0 || Math.min(t0, t1) > L) continue;
      best = Math.max(best, d);
    }
    if (best) { const m = mul(nn, best + 0.5); W[i] = add(W[i], m); W[(i + 1) % V.length] = add(W[(i + 1) % V.length], m); moved = true; }
  }
  return moved ? { t: 'pl', cl: true, v: W.map((q) => [q[0], q[1], 0, 0]) } : R;
}
function boxCut(R0, quiet) {
  let ws = boxWalls(R0); const R = ws.length ? boxSnap(R0, ws) : R0; if (R !== R0) ws = boxWalls(R);
  if (!ws.length) { if (!quiet) toast('Khung chưa đè lên tường nào (tường đã hatch). Tường nét rời thì Hatch cho thành tường trước'); return false; }
  if (!quiet) snapshot(); let np = 0;
  for (const w of ws) {
    const W0 = ringOfE(w), lines = doc.ents.filter((o) => o !== R && o !== w && TRIM_T.includes(o.t) && !lkd(o) && visible(o) && !hatchOf(o) && bbHit(info(o).bb, info(R).bb, 1) && onRing(o, W0, 1)); // nét viền rời của tường hatch
    let r; try { r = boolOp('trim', R, w); } catch { r = null; } if (!r) continue;
    const i = doc.ents.indexOf(w); if (i < 0) continue; doc.ents.splice(i, 1); sel.delete(w.id);
    for (const o of lines) clipOut(o, R);
    if (w.ho) boxCaps(R, W0, lines.length ? styleOf(lines[0]) : { L: w.L === 'HATCH' ? 'TUONG' : w.L });
    const keep = r.add.filter((p) => { try { return Math.abs(ringArea(flatSegs(G.segsOf(p)).map((s) => [s[0], s[1]]))) > 100; } catch { return true; } });
    keep.sort((x, y) => bbArea(y) - bbArea(x)).forEach((p, k) => { delete p.wt; if (!k) { p.id = w.id; doc.ents.splice(i, 0, p); } else addEnt(p, 'wall'); }); np += keep.length;
  }
  if (!quiet) { afterChange(); toast(`Đã khoét ${ws.length} tường, còn ${np} khối tường`); } return true;
}
function wallCutDo(pl) {
  let R; try { R = boolOp('trim', pl.fe, pl.w); } catch { R = null; }
  if (!R) return false;
  const i = doc.ents.indexOf(pl.w); if (i < 0) return false;
  doc.ents.splice(i, 1); sel.delete(pl.w.id);
  const keep = R.add.filter((p) => { try { return Math.abs(ringArea(flatSegs(G.segsOf(p)).map((s) => [s[0], s[1]]))) > 100; } catch { return true; } });
  keep.sort((x, y) => bbArea(y) - bbArea(x)).forEach((p, k) => { delete p.wt; if (!k) { p.id = pl.w.id; doc.ents.splice(i, 0, p); } else addEnt(p, 'wall'); });
  const dead = new Set(pl.gone.map((o) => o.id)); doc.ents = doc.ents.filter((o) => !dead.has(o.id));
  return true;
}
// hình có thể cắt (hoặc kéo dài) nằm dưới điểm màn hình sp
function trimPickAt(sp, ex, scope) {
  const ok0 = ex ? extOk : trimOk, ok = scope ? (e) => scope.has(e.id) && ok0(e) : ok0, wp = toW(sp), r = tolPx() / view.z; let best = null, bd = r, hat = null;
  near(wp, r, (e) => { if (!TRIM_T.includes(e.t) || (scope && !scope.has(e.id))) return; for (const g of info(e).segs) { const d = G.distSeg(wp, g); if (d < bd) { if (ok(e)) { bd = d; best = e; } else hat = e; } } });
  return best ? { e: best, x: wp } : hat ? { bad: hat } : null;
}
/* Trim khung (mặc định): chạm thẳng vào một nét là cắt đoạn đó như Cắt nét (Nam báo 14/12/2026: chọn sẵn polyline rồi Trim, chạm đoạn cuối không cắt được, chỉ ra "Điểm góc").
   Chọn sẵn nét rồi mới Trim (Nam: chọn trước cho khỏi vướng nét khác) thì chạm chỉ cắt trên các nét đã chọn, nét khác vẫn là biên cắt.
   Chạm trên mép, trong lòng tường khoét được thì vẫn là góc khung, cho khỏi cắt nhầm nét viền tường khi chạm 2 góc khung */
function trimTapPick(sp, scope) {
  const h = trimPickAt(sp, false, scope); if (!h || !h.e) return null;
  if (scope) return h; // đã chọn sẵn nét thì chạm nét nào trong đó là cắt nét đó
  const wp = h.x, r = tolPx() / view.z, box = [wp[0], wp[1], wp[0], wp[1]];
  for (const w of doc.ents) {
    if (w === h.e || !cutWallOk(w) || !bbHit(info(w).bb, box, r)) continue;
    const R = ringOfE(w); if (inRing(wp, R) || R.some((a, i) => G.distSeg(wp, { k: 'L', a, b: R[(i + 1) % R.length] }) <= r)) return null;
  }
  return h;
}
// cắt nét e tại x; có phạm vi chọn sẵn thì các khúc mới tách ra cũng vào phạm vi (vẫn đang chọn)
function trimInScope(e, x, scope) {
  const ids = new Set(doc.ents.map((q) => q.id)), ok = doTrim(e, x);
  if (ok && scope) { if (!doc.ents.includes(e) && !byId(e.id)) scope.delete(e.id); for (const q of doc.ents) if (!ids.has(q.id)) { scope.add(q.id); sel.add(q.id); } for (const id of [...sel]) if (!byId(id)) sel.delete(id); }
  return ok;
}
function trimTool(o) {
  let st = null, prev = null, pext = null, prevW = null, nw = 0, n = 0, nx = 0, ext = !!o.ext, shift = false; // ext: chip "Kéo tới"; giữ Shift là đảo (Trim ↔ Extend) như AutoCAD
  const scope = sel.size ? new Set(sel) : null; // chọn sẵn nét: chạm, vuốt chỉ cắt (kéo) trên các nét đó
  if (!scope) sel.clear();
  const isExt = (ev) => ext !== !!((ev && ev.shiftKey) || shift);
  const pickAt = (sp, ex) => trimPickAt(sp, ex, scope);
  // chạm vào lòng tường giữa các nét ô cửa: phương án khoét. Chạm sát một nét (≤ 4px và ≤ 1/4 bề dày, tường mỏng trên điện thoại) thì nhường cho Trim nét đó
  const cutAt = (h, sp) => {
    if (scope) return null; // chọn sẵn nét: chỉ cắt nét đã chọn, không khoét tường
    const wp = toW(sp), wc = wallCutPlan(wp); if (!wc || !wc.f || !(h && h.e)) return wc;
    let d = Infinity; for (const g of info(h.e).segs) d = Math.min(d, G.distSeg(wp, g));
    return d <= Math.min(4 / view.z, wc.f.area / wc.f.perim / 2) ? null : wc;
  };
  const badMsg = (e, ex) => lkd(e) ? 'Nét này đang khoá' : hatchOf(e) ? `Hình có hatch: bỏ hatch trước rồi mới ${ex ? 'kéo' : 'cắt'} được` : ex ? 'Kéo tới dùng cho line, polyline hở, cung. Hình kín không kéo dài được' : 'Nét này không cắt được';
  const start = () => { if (!st.snap) { snapshot(); st.snap = true; } };
  // đoạn vuốt a→b (toạ độ thật) cắt qua nét nào thì cắt (hoặc kéo dài) nét đó
  const fence = (a, b) => {
    const F = { k: 'L', a, b }, lo = [Math.min(a[0], b[0]), Math.min(a[1], b[1])], hi = [Math.max(a[0], b[0]), Math.max(a[1], b[1])], xs = [];
    const ok = st.ext ? extOk : trimOk;
    for (const e of doc.ents) {
      if (!ok(e) || (scope && !scope.has(e.id))) continue; const bb = info(e).bb; if (bb[0] > hi[0] || bb[2] < lo[0] || bb[1] > hi[1] || bb[3] < lo[1]) continue;
      if (st.ext) { if (st.done.has(e.id)) continue; for (const s of info(e).segs) for (const x of G.intersect(F, s)) xs.push([e.id, x]); continue; }
      const P = trimPath(e); for (const s of G.segsOfVerts(P.pts, P.closed)) for (const x of G.intersect(F, s)) xs.push(x);
    }
    let any = false;
    if (st.ext) { // mỗi nét chỉ kéo một lần trong một lượt vuốt
      for (const [id, x] of xs) {
        if (st.done.has(id)) continue; const e = byId(id); if (!e) continue;
        st.hit = true; st.done.add(id); const pl = extPlan(e, x); if (!pl || pl.err) continue;
        start(); replaceEnt(e, pl.ne); any = true; nx++;
      }
      if (any) afterChange();
      return;
    }
    for (const x of xs) { // sau mỗi lần cắt hình đã đổi, tìm lại hình đang nằm đúng chỗ x
      let best = null, bd = 1e-4;
      for (const e of doc.ents) { if (!trimOk(e) || (scope && !scope.has(e.id))) continue; const bb = info(e).bb; if (x[0] < bb[0] - bd || x[0] > bb[2] + bd || x[1] < bb[1] - bd || x[1] > bb[3] + bd) continue; for (const g of info(e).segs) { const d = G.distSeg(x, g); if (d <= bd) { bd = d; best = e; } } }
      if (!best) continue; start(); if (trimInScope(best, x, scope)) { any = true; n++; }
    }
    if (any) { afterChange(); }
  };
  // xem trước khi rê chuột: đoạn sắp cắt (đỏ đứt) hoặc đoạn sắp kéo thêm
  const hover = (sp, ev) => {
    prev = pext = prevW = null; const ex = isExt(ev), h = pickAt(sp, ex);
    const wc = ex ? null : cutAt(h, sp);
    if (wc && wc.f) prevW = wc.f.ring;
    else if (h && h.e) { if (ex) { const pl = extPlan(h.e, h.x); pext = pl && !pl.err ? pl.seg : null; } else { const pl = trimPlan(h.e, h.x); prev = pl ? pl.gone : null; } }
    redraw();
  };
  const setExt = (v) => { ext = v; prev = pext = null; refreshPrompt(); redraw(); };
  const T = {
    btn: 'trim', endKeys: true, ownDbl: true, idle: () => false, grips: false,
    prompt: () => {
      const ex = ext !== shift, m = lastPT === 'mouse';
      const t = ex ? (nx ? `Đã kéo ${nx} nét. Chạm chỗ trống là xong` : `Extend: chạm hoặc vuốt qua gần đầu nét, nét kéo dài tới nét gần nhất${m ? ' (giữ Shift là Trim)' : ''}`)
        : (n || nw ? `Đã cắt ${n + nw} đoạn. Chạm chỗ trống là xong` : `Trim: vuốt hoặc bấm qua đoạn thừa là cắt tới chỗ giao, chạm lòng tường giữa 2 nét ô cửa là khoét${m ? ' (giữ Shift là kéo tới)' : ''}`);
      return [t, [{ t: 'Extend', on: ext, f: () => setExt(!ext) }, { t: 'Bẻ', f: () => setTool('brk') }, { t: 'Khung', f: () => setTool('trim') }, finishBtn(() => setTool('sel'))]];
    },
    shiftKey(on) { if (shift === on) return; shift = on; refreshPrompt(); if (!st && lastSp && lastPT === 'mouse') hover(lastSp, null); },
    down(sp, ev) { st = { sp, path: [toW(sp)], moved: false, snap: false, ext: isExt(ev), done: new Set(), hit: false }; prev = pext = prevW = null; redraw(); },
    move(sp, ev) {
      if (!st) { if (ev && ev.pointerType === 'mouse') hover(sp, ev); return; }
      if (!st.moved && Math.hypot(sp[0] - st.sp[0], sp[1] - st.sp[1]) < (ev && ev.pointerType === 'touch' ? 9 : 4)) return;
      st.moved = true; prev = pext = null;
      const w = toW(sp), a = st.path[st.path.length - 1]; st.path.push(w); fence(a, w);
      if (!st.ext && !scope) { const wc = wallCutPlan(w); if (wc && wc.f) { start(); if (wallCutDo(wc)) { nw++; afterChange(); } } } // vuốt qua lòng tường giữa 2 nét ô cửa: khoét
      refreshPrompt(); redraw();
    },
    up(sp) {
      const s = st; st = null; if (!s) return;
      if (!s.moved) {
        const h = pickAt(sp, s.ext);
        const wc = s.ext ? null : cutAt(h, sp);
        if (wc) { // chạm vào lòng tường: khoét đoạn giữa các nét ô cửa (chạm sát nét thì vẫn Trim nét đó)
          if (wc && wc.f) { snapshot(); if (wallCutDo(wc)) { nw++; afterChange(); toast('Đã khoét tường' + (wc.gone.length ? `, xoá ${wc.gone.length} nét ô cửa` : '')); } prev = prevW = null; refreshPrompt(); redraw(); return; }
          if (!(h && h.e)) { toast('Tường này chưa có nét nào cắt ngang ở đây. Vẽ 2 line hoặc chữ nhật ô cửa cắt qua tường rồi chạm vào giữa'); return; }
        }
        if (!h) { setTool('sel'); return; } // chạm chỗ trống: thoát lệnh
        if (h.bad) { toast(badMsg(h.bad, s.ext)); return; }
        if (s.ext) { const pl = extPlan(h.e, h.x); if (!pl) return; if (pl.err) { toast(pl.err); return; } snapshot(); replaceEnt(h.e, pl.ne); nx++; afterChange(); }
        else { snapshot(); trimInScope(h.e, h.x, scope); n++; afterChange(); }
        prev = pext = null; refreshPrompt();
      } else if (s.ext && s.hit && !s.snap) toast('Không có nét nào để kéo tới');
      redraw();
    },
    cancelPress() { st = null; prev = pext = prevW = null; redraw(); },
    cancel() { st = null; prev = pext = prevW = null; },
    draw(c, V) {
      if (prevW) { c.save(); c.strokeStyle = '#ef4444'; c.fillStyle = 'rgba(239,68,68,.18)'; c.lineWidth = 2; c.setLineDash([6, 4]); c.beginPath(); prevW.forEach((q, i) => { const s = toS(q); i ? c.lineTo(s[0], s[1]) : c.moveTo(s[0], s[1]); }); c.closePath(); c.fill(); c.stroke(); c.restore(); }
      if (prev) { c.save(); c.strokeStyle = '#ef4444'; c.lineWidth = 2.5; c.setLineDash([6, 4]); c.beginPath(); pathSegs(c, V, G.segsOfVerts(prev, false)); c.stroke(); c.restore(); }
      if (pext) { c.save(); c.strokeStyle = C_PRE(); c.lineWidth = 2.5; c.setLineDash([6, 4]); c.beginPath(); pathSegs(c, V, pext); c.stroke(); c.restore(); }
    },
  };
  return T;
}

// ---------- Kéo tới (EXTEND của AutoCAD), chip "Kéo tới" trong lệnh Trim, phím E, giữ Shift trong Trim ----------
// line, polyline hở, arc: đầu gần chỗ chạm kéo dài theo phương của nó (đoạn cung thì theo vòng tròn) tới nét gần nhất gặp được
const extOk = (e) => (e.t === 'line' || e.t === 'arc' || (e.t === 'pl' && !e.cl)) && !lkd(e) && visible(e) && !hatchOf(e) && !e.sf;
// phương án kéo: {ne: hình mới, seg: đoạn kéo thêm (để vẽ xem trước), len} | {err} | null
function extPlan(e, x) {
  const TAU = G.TAU; let E, st, d = null, C = null; // st: kéo đầu đầu (true) hay đầu cuối
  if (e.t === 'line') {
    const v = sub(e.b, e.a), L2 = dot(v, v); if (L2 < 1e-12) return null;
    st = dot(sub(x, e.a), v) / L2 < 0.5; E = st ? e.a : e.b; d = G.norm(st ? mul(v, -1) : v);
  } else if (e.t === 'arc') {
    const sw = G.normAng(e.a1 - e.a0) || TAU; st = G.normAng(ang(sub(x, e.c)) - e.a0) < sw / 2;
    if (G.normAng(ang(sub(x, e.c)) - e.a0) > sw) st = G.normAng(e.a0 - ang(sub(x, e.c))) < G.normAng(ang(sub(x, e.c)) - e.a1);
    C = { c: e.c, r: e.r, aE: st ? e.a0 : e.a1, ccw: !st, max: TAU - sw }; E = add(e.c, mul(dir(C.aE), e.r));
  } else {
    const v = e.v, n = v.length; if (n < 2) return null;
    const P = trimPath(e), S = G.segsOfVerts(P.pts, false), N = S.length; if (!N) return null;
    let bi = 0, bd = Infinity; for (let i = 0; i < N; i++) { const dd = G.distSeg(x, S[i]); if (dd < bd) { bd = dd; bi = i; } }
    const u = bi + Math.min(1, Math.max(0, bPar(P.pts[bi], P.pts[bi + 1], P.pts[bi][2] || 0, G.nearestOnSeg(x, S[bi]))));
    st = arcLen(pathPiece(P, 0, Math.max(u, 1e-9))) < arcLen(P.pts) / 2;
    const p = st ? v[0] : v[n - 2], q = st ? v[1] : v[n - 1], b = p[2] || 0; E = st ? [v[0][0], v[0][1]] : [v[n - 1][0], v[n - 1][1]];
    if (Math.abs(b) < 1e-9) { if (G.dist(p, q) < 1e-9) return null; d = G.norm(st ? sub(p, q) : sub(q, p)); }
    else { const A = G.bulgeArc(p, q, b); C = { c: A.c, r: A.r, aE: st ? A.a0 : A.a1, ccw: st ? b < 0 : b > 0, max: TAU - Math.abs(4 * Math.atan(b)), b }; }
  }
  // biên: mọi nét đang hiện (như Trim); polyline thì các đoạn khác của chính nó cũng là biên
  let bb = [E[0], E[1], E[0], E[1]];
  for (const o of doc.ents) { if (!visible(o)) continue; const ob = info(o).bb; if (!(ob[0] <= ob[2])) continue; bb = [Math.min(bb[0], ob[0]), Math.min(bb[1], ob[1]), Math.max(bb[2], ob[2]), Math.max(bb[3], ob[3])]; }
  const R = d ? { k: 'L', a: E, b: add(E, mul(d, Math.hypot(bb[2] - bb[0], bb[3] - bb[1]) * 2 + 1)) } : { k: 'C', c: C.c, r: C.r };
  const rb = d ? [Math.min(R.a[0], R.b[0]), Math.min(R.a[1], R.b[1]), Math.max(R.a[0], R.b[0]), Math.max(R.a[1], R.b[1])] : [C.c[0] - C.r, C.c[1] - C.r, C.c[0] + C.r, C.c[1] + C.r];
  let best = Infinity, Q = null;
  const endSeg = e.t === 'pl' ? (st ? 0 : info(e).segs.length - 1) : -1;
  for (const o of doc.ents) {
    if ((o === e && e.t !== 'pl') || !visible(o) || o.t === 'dim' || o.t === 'text' || o.ho) continue;
    const ob = info(o).bb; if (ob[0] > rb[2] + 1e-6 || ob[2] < rb[0] - 1e-6 || ob[1] > rb[3] + 1e-6 || ob[3] < rb[1] - 1e-6) continue;
    info(o).segs.forEach((g, gi) => {
      if (o === e && gi === endSeg) return;
      for (const y of G.intersect(R, g)) {
        let k;
        if (d) k = dot(sub(y, E), d);
        else { const t = ang(sub(y, C.c)), dl = C.ccw ? G.normAng(t - C.aE) : G.normAng(C.aE - t); if (dl > TAU - 1e-9) continue; if (dl >= C.max - 1e-9) continue; k = dl * C.r; }
        if (k > 1e-6 && k < best) { best = k; Q = y; }
      }
    });
  }
  if (!Q) return { err: 'Không có nét nào để kéo tới' };
  let seg, ne;
  if (d) seg = G.segsOfVerts([[E[0], E[1], 0], [Q[0], Q[1], 0]], false);
  else { const dl = best / C.r; seg = G.segsOfVerts([[E[0], E[1], (C.ccw ? 1 : -1) * Math.tan(dl / 4)], [Q[0], Q[1], 0]], false); C.dl = dl; }
  if (e.t === 'line') ne = st ? { ...e, a: [Q[0], Q[1]] } : { ...e, b: [Q[0], Q[1]] };
  else if (e.t === 'arc') ne = st ? { ...e, a0: G.normAng(e.a0 - C.dl) } : { ...e, a1: G.normAng(e.a1 + C.dl) };
  else {
    const v = e.v.map((p) => [...p]), n = v.length, i = st ? 0 : n - 1;
    v[i][0] = Q[0]; v[i][1] = Q[1];
    if (C) { const bi = st ? 0 : n - 2, sw = Math.abs(4 * Math.atan(C.b)) + C.dl; v[bi][2] = Math.sign(C.b) * Math.tan(sw / 4); }
    ne = { ...e, v }; delete ne.rv; // đám mây sửa nét thì thành polyline thường
  }
  return { ne, seg, len: best };
}

// ---------- Bẻ (BREAK của AutoCAD), chip "Bẻ" trong lệnh Trim: chạm 1 điểm là tách đôi nét, chạm 2 điểm là bỏ đoạn giữa ----------
// độ dài khúc đường có bulge (cung tính đúng độ dài cung)
const arcLen = (v) => { let s = 0; for (let i = 1; i < v.length; i++) { const c = dist(v[i - 1], v[i]), b = v[i - 1][2] || 0; if (!b) { s += c; continue; } const th = Math.abs(4 * Math.atan(b)); s += th < 1e-9 ? c : c * th / (2 * Math.sin(th / 2)); } return s; };
// tham số u (số đoạn + tỉ lệ) và điểm đúng trên nét gần x nhất
function brkAt(e, x) {
  const P = trimPath(e); if (!P) return null;
  const S = G.segsOfVerts(P.pts, P.closed), N = S.length; if (!N) return null;
  let bi = 0, bd = Infinity; for (let i = 0; i < N; i++) { const d = G.distSeg(x, S[i]); if (d < bd) { bd = d; bi = i; } }
  const q = G.nearestOnSeg(x, S[bi]), n = P.pts.length;
  const f = Math.min(1, Math.max(0, bPar(P.pts[bi], P.pts[(bi + 1) % n], P.pts[bi][2] || 0, q)));
  return { P, N, u: bi + f, p: q, d: bd };
}
// phương án bẻ: {keep:[khúc giữ lại], gone: khúc bỏ (null nếu chỉ tách)} hoặc {err}
function brkPlan(e, x1, x2, flip) {
  const A = brkAt(e, x1); if (!A) return null;
  const { P, N } = A, eps = 1e-7;
  if (!x2) { // tách đôi tại 1 điểm
    if (e.t === 'circle') return { err: 'Đường tròn: chọn 2 điểm để bỏ một khúc' };
    if (P.closed) return { keep: [pathPiece(P, A.u, A.u + N)], gone: null, at: [A.p] };
    if (A.u < eps || A.u > N - eps) return { err: 'Điểm này là đầu nét, không cần tách' };
    return { keep: [pathPiece(P, 0, A.u), pathPiece(P, A.u, N)], gone: null, at: [A.p] };
  }
  const B = brkAt(e, x2); let u1 = A.u, u2 = B.u;
  if (Math.abs(u1 - u2) < eps) return brkPlan(e, x1, null); // chạm lại đúng điểm đầu: tách đôi
  if (u1 > u2) [u1, u2] = [u2, u1];
  if (!P.closed) {
    const keep = []; if (u1 > eps) keep.push(pathPiece(P, 0, u1)); if (u2 < N - eps) keep.push(pathPiece(P, u2, N));
    return { keep, gone: pathPiece(P, u1, u2), at: [A.p, B.p] };
  }
  // hình kín: bỏ khúc ngắn hơn giữa 2 điểm (chip "Đổi phía bỏ" để bỏ khúc kia)
  const a = pathPiece(P, u1, u2), b = pathPiece(P, u2, u1 + N);
  const sh = arcLen(a) <= arcLen(b) ? 0 : 1, gi = flip ? 1 - sh : sh;
  return { keep: [gi ? a : b], gone: gi ? b : a, at: [A.p, B.p] };
}
let BRK2 = LS.getItem('sadcu-be') !== '1'; // nhớ kiểu bẻ lần trước: 2 điểm (mặc định) hay 1 điểm
function breakTool() {
  let e1 = null, p1 = null, cur = null, hov = null, n = 0, last = null; // last: lần bẻ hình kín vừa rồi, để đổi phía bỏ
  sel.clear();
  // nét có thể bẻ gần điểm màn hình sp (ưu tiên nét gần ngón tay nhất)
  const pickAt = (sp) => {
    const wp = toW(sp), r = tolPx() / view.z; let best = null, bd = r, bad = null;
    near(wp, r, (e) => { if (!TRIM_T.includes(e.t)) return; for (const g of info(e).segs) { const d = G.distSeg(wp, g); if (d < bd) { if (trimOk(e)) { bd = d; best = e; } else bad = e; } } });
    return best ? { e: best } : bad ? { bad } : null;
  };
  // điểm bắt (đầu mút, giao, trung điểm…) kéo về đúng trên nét e
  const ptOn = (e, sp) => {
    const s = snapAt(sp, p1), A = brkAt(e, s.p); if (A && A.d * view.z < 0.5) { snapRes = s; return A.p; } // điểm bắt nằm đúng trên nét
    const B = brkAt(e, toW(sp)); snapRes = null; return B && B.d * view.z <= tolPx() ? B.p : null; // điểm bắt thuộc nét khác: lấy chỗ gần ngón tay nhất trên nét
  };
  const apply = (e, plan) => {
    const keep = plan.keep.filter((v) => arcLen(v) > 1e-6);
    if (!keep.length) { doc.ents = doc.ents.filter((o) => o !== e); return; }
    replaceEnt(e, trimPiece(e, keep[0])); for (const v of keep.slice(1)) addEnt(trimPiece(e, v));
  };
  const run = (e, a, b, flip) => {
    const plan = brkPlan(e, a, b, flip); if (!plan) return false;
    if (plan.err) { toast(plan.err); return false; }
    const kin = !!(b && trimPath(e).closed);
    snapshot(); apply(e, plan); n++; afterChange();
    last = kin ? { id: e.id, a, b, flip: !!flip } : null;
    toast(plan.gone ? `Đã bỏ đoạn ${fmtNum(arcLen(plan.gone))}` : 'Đã tách đôi nét');
    return true;
  };
  const flipLast = () => { // bỏ khúc phía kia của hình kín: hoàn tác rồi bẻ lại
    const L = last; if (!L) return; undo(); n--; const e = doc.ents.find((o) => o.id === L.id); if (!e) return;
    run(e, L.a, L.b, !L.flip); refreshPrompt(); redraw();
  };
  const reset = () => { e1 = null; p1 = null; cur = null; snapRes = null; };
  const setMode = (two) => { BRK2 = two; LS.setItem('sadcu-be', two ? '2' : '1'); reset(); refreshPrompt(); redraw(); };
  const T = {
    btn: 'trim', endKeys: true, ownDbl: true, idle: () => !p1, grips: false,
    prompt: () => {
      const chips = [{ t: '1 điểm', on: !BRK2, f: () => setMode(false) }, { t: '2 điểm', on: BRK2, f: () => setMode(true) }];
      if (last && !p1) chips.push({ t: 'Đổi phía bỏ', f: flipLast });
      chips.push({ t: 'Trim', f: () => setTool('trim', { tap: 1 }) });
      chips.push(finishBtn(() => { if (p1) { reset(); refreshPrompt(); redraw(); } else setTool('sel'); }));
      const t = p1 ? 'Chạm điểm cuối đoạn cần bỏ (chạm lại điểm đầu là tách đôi)'
        : BRK2 ? (n ? `Đã bẻ ${n} lần. Chạm điểm đầu đoạn cần bỏ, chạm chỗ trống là xong` : 'Bẻ: chạm 2 điểm trên nét, đoạn giữa bị bỏ')
          : (n ? `Đã tách ${n} chỗ. Chạm tiếp, chạm chỗ trống là xong` : 'Bẻ: chạm một điểm trên nét là tách đôi nét tại đó');
      return [t, chips];
    },
    down() {},
    move(sp) {
      snapRes = null; cur = null; hov = null;
      if (p1) { cur = ptOn(e1, sp); if (!cur) snapRes = null; redraw(); return; }
      const h = pickAt(sp); if (h && h.e) { hov = h.e; cur = ptOn(h.e, sp); }
      redraw();
    },
    up(sp) {
      if (p1) { // điểm thứ hai: phải nằm trên đúng nét đã chọn
        const q = ptOn(e1, sp);
        if (!q) { const h = pickAt(sp); reset(); if (h && h.e) T.up(sp); else { refreshPrompt(); redraw(); } return; } // chạm nét khác: bắt đầu lại ở nét đó; chạm chỗ trống: bỏ điểm đầu
        const e = e1, a = p1; reset(); run(e, a, q); refreshPrompt(); redraw(); return;
      }
      const h = pickAt(sp);
      if (!h) { setTool('sel'); return; } // chạm chỗ trống: thoát lệnh
      if (h.bad) { toast(lkd(h.bad) ? 'Nét này đang khoá' : 'Hình có hatch: bỏ hatch trước rồi mới bẻ được'); return; }
      const p = ptOn(h.e, sp) || brkAt(h.e, toW(sp)).p;
      if (!BRK2) { run(h.e, p, null); snapRes = null; refreshPrompt(); redraw(); return; }
      e1 = h.e; p1 = p; last = null; snapRes = null; refreshPrompt(); redraw();
    },
    undoStep() { if (!p1) return false; reset(); refreshPrompt(); return true; },
    endKey() { if (p1) { reset(); return true; } return false; },
    cancel() { reset(); },
    draw(c, V) {
      const mark = (p, col) => { const s = toS(p); c.save(); c.fillStyle = col; c.strokeStyle = '#fff'; c.lineWidth = 1.5; c.beginPath(); c.arc(s[0], s[1], 4.5, 0, G.TAU); c.fill(); c.stroke(); c.restore(); };
      const e = p1 ? e1 : hov;
      if (e) drawEnt(c, V, e, { color: C_PRE(), lwpx: 2 });
      if (p1 && cur) {
        const pl = brkPlan(e1, p1, cur);
        if (pl && pl.gone) { c.save(); c.strokeStyle = '#ef4444'; c.lineWidth = 2.5; c.setLineDash([6, 4]); c.beginPath(); pathSegs(c, V, G.segsOfVerts(pl.gone, false)); c.stroke(); c.restore(); }
      }
      if (p1) mark(p1, '#ef4444');
      if (cur && !snapRes) mark(cur, C_PRE());
    },
  };
  return T;
}

// ---------- Stretch bằng khung (như STRETCH của AutoCAD): điểm nằm trong khung dời theo, phần ngoài đứng yên ----------
const STR_T = ['line', 'pl', 'rect', 'circle', 'arc', 'text', 'blk', 'dim'];
// hình e sau khi giãn: inW(p) cho biết điểm p có nằm trong khung không, d là khoảng dời. Không đổi gì thì trả về null
function stretchEnt(e, inW, d) {
  const mv = (p) => (inW(p) ? add(p, d) : null);
  if (e.t === 'line') { const a = mv(e.a), b = mv(e.b); return a || b ? { ...e, a: a || [...e.a], b: b || [...e.b] } : null; }
  if (G.isCloud(e)) { // đám mây: giãn đường gốc rồi chia cung lại
    const rv = e.rv;
    if (rv.ci) return inW(rv.ci.c) ? { ...e, rv: { ...rv, ci: { ...rv.ci, c: add(rv.ci.c, d) } }, v: G.cloudVerts({ ...rv, ci: { ...rv.ci, c: add(rv.ci.c, d) } }) } : null;
    let any = false; const b = rv.b.map((q) => { if (!inW(q)) return [...q]; any = true; return [q[0] + d[0], q[1] + d[1], q[2] || 0]; });
    if (!any) return null; const nr = { ...rv, b }; if (rv.rc && !b.every((q, i) => Math.abs(dot(sub(b[(i + 1) % 4], q), sub(b[(i + 3) % 4], q))) < 1e-6 * (1 + dist(b[(i + 1) % 4], q) * dist(b[(i + 3) % 4], q)))) delete nr.rc; // giãn lệch thì thôi giữ chữ nhật
    return { ...e, rv: nr, v: G.cloudVerts(nr) };
  }
  if (e.t === 'pl') { let any = false; const v = e.v.map((q) => { if (!inW(q)) return [...q]; any = true; return [q[0] + d[0], q[1] + d[1], q[2] || 0, q[3] || 0]; }); return any ? { ...e, v } : null; }
  if (e.t === 'rect') {
    const C = G.rectCorners(e), m = C.map(inW); if (!m.some(Boolean)) return null;
    if (m.every(Boolean)) return { ...e, o: add(e.o, d) };
    const N = C.map((p, i) => (m[i] ? add(p, d) : p)), u = dir(e.a || 0), v = perp(u), e1 = sub(N[1], N[0]), e3 = sub(N[3], N[0]);
    const tol = 1e-6 * (1 + len(e1) + len(e3));
    // giãn theo cạnh của hình chữ nhật: vẫn là rectang (giữ bo góc, bóp méo)
    if (Math.abs(crs(u, e1)) < tol && dist(sub(N[2], N[3]), e1) < tol) { const w = dot(e1, u), h = dot(e3, v); if (Math.abs(w) > 1e-6 && Math.abs(h) > 1e-6) return normRect({ ...e, o: N[0], w, h, k: dot(e3, u) }); }
    const { o, w, h, k, r, a, ...rest } = e; void o; void w; void h; void k; void a; // kéo xiên một góc: thành polyline kín, giữ bo góc, hatch
    return { ...rest, t: 'pl', cl: true, v: N.map((p) => [p[0], p[1], 0, r || 0]) };
  }
  if (e.t === 'circle' || e.t === 'arc') return inW(e.c) ? { ...e, c: add(e.c, d) } : null; // tâm trong khung thì dời cả hình
  if (e.t === 'text') {
    const ip = inW(e.p), tip = !!e.ld && inW(e.ld[0]); if (!ip && !tip) return null;
    const n = { ...e }; if (ip) { n.p = add(e.p, d); if (e.ld) n.ld = [e.ld[0], add(e.ld[1], d), add(e.ld[2], d)]; }
    if (tip) n.ld = [add(e.ld[0], d), (n.ld || e.ld)[1], (n.ld || e.ld)[2]];
    return n;
  }
  if (e.t === 'blk') {
    if (inW(e.p)) return { ...e, p: add(e.p, d) }; // điểm chèn trong khung: dời cả block (giữ nguyên cánh, tay nắm)
    if (!doorBase(e) || !e.w) return null;
    const ux = dir(e.a || 0); // cửa, cửa sổ: khung cắt qua một bên khuôn thì đổi rộng cửa, bên kia đứng yên
    for (const sg of [1, -1]) {
      const s = add(e.p, mul(ux, sg * e.w / 2)), o = add(e.p, mul(ux, -sg * e.w / 2)); if (!inW(s) || inW(o)) continue;
      const w = Math.max(50, e.w + dot(d, mul(ux, sg))); return { ...e, w, p: add(o, mul(ux, sg * w / 2)) };
    }
    return null;
  }
  if (e.t === 'dim' && e.k) { // dim góc: đầu nét nào trong khung thì dời, cung theo góc mới; dim bán kính: tâm trong khung thì dời cả dim
    const m = {}; let any = false, all = true;
    for (const k of dimPtKeys(e)) { const p = mv(e[k]); if (p) { m[k] = p; any = true; } else all = false; }
    if (!any) return inW(e.q) ? { ...e, q: add(e.q, d) } : null;
    if (all) return { ...e, ...m, q: add(e.q, d) };
    return angRefit(e, { ...e, ...m });
  }
  if (e.t === 'dim') { // chân dim trong khung thì dời chân, số tự đổi
    const a = mv(e.p1), b = mv(e.p2);
    if (!a && !b) return inW(e.q) ? { ...e, q: add(e.q, d) } : null;
    const n = dimFeet(e, a || e.p1, b || e.p2) || { ...e }; if (!(a && b) && inW(e.q)) n.q = add(n.q, d);
    return n;
  }
  return null;
}
function stretchTool() {
  let win = null, st = null, base = null, cur = null, ents = [], n = 0;
  sel.clear();
  const inW = (p) => !!win && p[0] >= win[0] && p[0] <= win[2] && p[1] >= win[1] && p[1] <= win[3];
  const pick = () => {
    ents = [];
    for (const e of doc.ents) {
      if (lkd(e) || !visible(e) || !STR_T.includes(e.t)) continue; const bb = info(e).bb;
      if (bb[2] < win[0] || bb[0] > win[2] || bb[3] < win[1] || bb[1] > win[3]) continue;
      if (stretchEnt(e, inW, [7, 3])) ents.push(e);
    }
  };
  const reset = () => { win = null; base = null; cur = null; ents = []; fade.clear(); snapRes = null; };
  const setBase = (p) => { base = p; cur = null; refreshPrompt(); };
  const vis = () => { const b = base && cur && dist(base, cur) > 1e-9; for (const e of ents) b ? fade.add(e.id) : fade.delete(e.id); }; // hình hiện rõ lúc chọn điểm gốc, chỉ mờ khi đang có bản xem trước
  const dv = () => (base && cur ? sub(cur, base) : [0, 0]);
  const apply = (v) => {
    if (!ents.length || len(v) < 1e-9) return false;
    snapshot();
    for (const e of ents) { const ne = stretchEnt(e, inW, v); if (ne) replaceEnt(e, ne); }
    n++; reset(); afterChange(); refreshPrompt(); redraw(); return true;
  };
  const far = (sp, ev) => Math.hypot(sp[0] - st.sp[0], sp[1] - st.sp[1]) > (ev && ev.pointerType === 'touch' ? 9 : 4);
  const T = {
    btn: 'stretch', num: true, endKeys: true, ownDbl: true, grips: false, idle: () => false, dynVal: () => (base && cur && dist(base, cur) > 1e-9 ? fmtNum(dist(base, cur)) : ''),
    get base() { return base; },
    kpLab: () => 'Khoảng dời',
    prompt: () => {
      const done = n ? `Đã giãn ${n} lần. ` : '';
      if (!win) return [`${done}Stretch: kéo khung cắt qua phần cần giãn`, [finishBtn(() => setTool('sel'))]];
      const chips = [{ t: 'Kéo khung lại', f: () => { reset(); refreshPrompt(); redraw(); } }, finishBtn(() => setTool('sel'))];
      if (!base) return [`Khung cắt qua ${ents.length} hình. Chạm điểm gốc (hoặc kéo luôn), hay gõ khoảng dời rồi bấm mũi tên`, chips];
      return ['Chạm điểm đến, hoặc gõ khoảng dời', chips];
    },
    down(sp) {
      if (!win) st = { k: 'box', sp, cur: sp };
      else if (!base) st = { k: 'base', sp, p: snapAt(sp).p };
      else st = { k: 'dest', sp };
      redraw();
    },
    move(sp, ev) {
      if (st && st.k === 'box') { if (st.moved || far(sp, ev)) { st.moved = true; st.cur = sp; redraw(); } return; }
      if (st && st.k === 'base') { if (!far(sp, ev)) return; setBase(st.p); st.k = 'dest'; } // ấn ở điểm gốc rồi kéo luôn tới điểm đến
      if (!win) return;
      if (!base) { if (!st && ev && ev.pointerType !== 'touch') { snapRes = snapAt(sp); redraw(); } return; }
      if (!st && ev && ev.pointerType === 'touch') return;
      snapRes = snapAt(sp, base); cur = snapRes.p; vis(); redraw();
    },
    up(sp) {
      const s = st; st = null; if (!s) return;
      if (s.k === 'box') {
        if (!s.moved) { setTool('sel'); return; } // chạm chỗ trống khi chưa có khung: thoát lệnh
        const a = toW(s.sp), b = toW(s.cur); win = [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])];
        pick(); if (!ents.length) { win = null; toast('Khung chưa cắt qua hình nào'); }
      } else if (s.k === 'base') setBase(s.p);
      else { const r = snapAt(sp, base); apply(sub(r.p, base)); }
      snapRes = null; refreshPrompt(); redraw();
    },
    number(str) {
      if (!win) return false;
      let dv0 = kpDir || (base && cur ? sub(cur, base) : null);
      if (!dv0 && lastSp) { const c = [(win[0] + win[2]) / 2, (win[1] + win[3]) / 2], q = sub(toW(lastSp), c); dv0 = Math.abs(q[0]) >= Math.abs(q[1]) ? [Math.sign(q[0]) || 1, 0] : [0, Math.sign(q[1]) || 1]; }
      const v = parseVec(str, dv0, base); if (!v) return false;
      return apply(v.rel);
    },
    undoStep() { if (st) st = null; else if (base) { base = null; cur = null; fade.clear(); } else if (win) reset(); else return false; refreshPrompt(); return true; },
    cancelPress() { st = null; redraw(); },
    cancel() { st = null; reset(); },
    end() { hide.clear(); },
    draw(c, V) {
      const box = (a, b, fill) => { c.save(); c.fillStyle = fill ? 'rgba(34,197,94,.10)' : 'transparent'; c.strokeStyle = '#22c55e'; c.lineWidth = 1.2; c.setLineDash([6, 4]); c.beginPath(); c.rect(a[0], a[1], b[0] - a[0], b[1] - a[1]); c.fill(); c.stroke(); c.restore(); };
      if (st && st.k === 'box' && st.moved) box(st.sp, st.cur, true);
      if (!win) return;
      box(toS([win[0], win[3]]), toS([win[2], win[1]]), !base);
      if (!base) { for (const e of ents) drawEnt(c, V, e, { color: C_SEL(), extra: 1.5, dash: [7, 4] }); return; }
      const v = dv(); for (const e of ents) drawEnt(c, V, stretchEnt(e, inW, v) || e, { color: C_PRE() });
      if (!cur || len(v) < 1e-9) return;
      const a = toS(base), b = toS(cur);
      c.save(); c.strokeStyle = C_PRE(); c.setLineDash([4, 4]); c.lineWidth = 1; c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); c.stroke(); c.restore();
      drawLiveDims(c, base, cur, ents.map((e) => [e, stretchEnt(e, inW, v) || e]), new Set(ents.map((e) => e.id))); // dim Dời, dim Còn tới nét gần nhất
      label(c, b[0] + 50, b[1] - 28, `${fmtNum(G.normAng(ang(v)) * 180 / Math.PI)}°`);
    },
  };
  return T;
}

// tường vẽ khép kín mà bề dày 100–250 thì tự tô đặc (bề dày ước bằng 2 × diện tích / chu vi)
// độ dày ước tính của dải kín (2·diện tích / chu vi)
function wallT(v) { let A = 0, P = 0; const n = v.length; for (let i = 0; i < n; i++) { const a = v[i], b = v[(i + 1) % n]; A += a[0] * b[1] - b[0] * a[1]; P += Math.hypot(b[0] - a[0], b[1] - a[1]); } return P > 0 ? Math.abs(A) / P : 0; }
// vẽ line khép kín mà ra dải dày 95–260 và dài (chu vi > 10 lần độ dày) → hiểu là tường
function wallLike(v) { const t = wallT(v); let P = 0; for (let i = 0; i < v.length; i++) P += dist(v[i], v[(i + 1) % v.length]); return t >= 95 && t <= 260 && P > 10 * t; }
function wallFillOf(v) {
  let A = 0, P = 0; const n = v.length; for (let i = 0; i < n; i++) { const a = v[i], b = v[(i + 1) % n]; A += a[0] * b[1] - b[0] * a[1]; P += Math.hypot(b[0] - a[0], b[1] - a[1]); }
  const t = P > 0 ? Math.abs(A) / P : 0; return t >= 95 && t <= 260;
}
// ---------- tự nối: 2 nét chạm đầu mút vào nhau thì thành 1 polyline ----------
const plVerts = (e) => e.t === 'line' ? [[e.a[0], e.a[1], 0, 0], [e.b[0], e.b[1], 0, 0]] : (e.t === 'pl' && !e.cl ? e.v.map((v) => [v[0], v[1], v[2] || 0, v[3] || 0]) : null);
const revV = (v) => { const n = v.length; return v.map((_, j) => { const o = v[n - 1 - j]; return [o[0], o[1], j < n - 1 ? -(v[n - 2 - j][2] || 0) : 0, o[3] || 0]; }); };
const catV = (A, B) => [...A.slice(0, -1), ...B];
function autoJoin(id) {
  let e = byId(id); if (!e || lkd(e) || e.gr || !plVerts(e)) return id; // trục của lưới trục: không tự nối
  for (let guard = 0; guard < 50; guard++) {
    const v = plVerts(e); const S = v[0], T = v[v.length - 1]; let done = false;
    if (dist(S, T) < 1e-6) break;
    for (const o of doc.ents) {
      if (o === e || lkd(o) || o.gr || !visible(o) || o.L !== e.L) continue; const w = plVerts(o); if (!w) continue;
      const s0 = w[0], t0 = w[w.length - 1]; let nv = null;
      if (dist(T, s0) < 1e-6) nv = catV(v, w); else if (dist(T, t0) < 1e-6) nv = catV(v, revV(w));
      else if (dist(S, t0) < 1e-6) nv = catV(w, v); else if (dist(S, s0) < 1e-6) nv = catV(revV(w), v);
      if (!nv) continue;
      const n = { ...e, t: 'pl', v: nv, cl: false }; delete n.a; delete n.b;
      if (nv.length > 2 && dist(nv[0], nv[nv.length - 1]) < 1e-6) { nv.pop(); n.cl = true; if (n.L === 'TUONG' && wallFillOf(nv)) n.hatch = 'ANSI31'; else if (n.L === 'NOI-THAT' && wallLike(nv)) { n.hatch = 'ANSI31'; n.L = 'TUONG'; toast('Đã nhận là tường'); } }
      doc.ents = doc.ents.filter((x) => x !== o); e = replaceEnt(e, n); done = true; break;
    }
    if (!done) break;
  }
  return e.id;
}
// nút F: kéo dài / cắt 2 line cho chạm nhau ở góc rồi nối thành polyline
function lineMeet(a, b) {
  const d1 = sub(a.b, a.a), d2 = sub(b.b, b.a), cr = d1[0] * d2[1] - d1[1] * d2[0]; if (Math.abs(cr) < 1e-9 * len(d1) * len(d2)) return null;
  const t = ((b.a[0] - a.a[0]) * d2[1] - (b.a[1] - a.a[1]) * d2[0]) / cr; return add(a.a, mul(d1, t));
}
function canMeet(es) { return es.length === 2 && es.every((e) => e.t === 'line' && !lkd(e)) && !!lineMeet(es[0], es[1]) && !(Math.min(dist(es[0].a, es[1].a), dist(es[0].a, es[1].b), dist(es[0].b, es[1].a), dist(es[0].b, es[1].b)) < 1e-6); }
function doMeet(es) {
  const X = lineMeet(es[0], es[1]); if (!X) return;
  snapshot();
  const fix = (e) => { const n = { ...e }; if (dist(e.a, X) < dist(e.b, X)) n.a = X; else n.b = X; return replaceEnt(e, n); };
  const A = fix(es[0]); fix(es[1]); const id = autoJoin(A.id); sel = new Set([id]); afterChange(); refreshPrompt(); toast('Đã nối 2 line thành polyline');
  const ne = byId(id), k = ne && ne.t === 'pl' ? ne.v.findIndex((v) => dist(v, X) < 1e-6) : -1; // góc vừa nối: hỏi luôn bo hay vát
  if (k >= 0 && plCorner(ne, k)) { plPick = { id, is: [k], i: k }; setTool('fillet', { e: ne, is: [k] }); }
}
// ---------- Explode (rã) và Join (nối nhiều nét) ----------
const STYLE_KEYS = ['L', 'lt', 'ltsc', 'lts', 'ci', 'tc', 'lw'];
const styleOf = (e) => { const o = {}; for (const k of STYLE_KEYS) if (e[k] != null) o[k] = e[k]; return o; };
// đoạn {k:'L'|'A'} → line / arc rời, giữ màu, layer, kiểu nét của hình gốc
function segEnts(segs, st) {
  return segs.map((s) => s.k === 'L' ? { t: 'line', ...st, a: [s.a[0], s.a[1]], b: [s.b[0], s.b[1]] }
    : { t: 'arc', ...st, c: [s.c[0], s.c[1]], r: s.r, a0: s.ccw ? s.a0 : s.a1, a1: s.ccw ? s.a1 : s.a0 });
}
const canExplode = (e) => !lkd(e) && (e.t === 'blk' || e.t === 'pl' || e.t === 'rect' || e.t === 'dim');
// hình e rã ra thành các hình con (chưa có id). null: không rã được
function explodeEnt(e) {
  if (e.t === 'blk') return blkKids(e).map((k) => { const { m, id, gid, lk, ctb, ca, ...q } = k; void id; void gid; void lk; void ctb; void ca; return { ...q, L: m ? 'NET-MANH' : (e.k === 'ct-xem' && q.L) || e.L }; }); // bản trích: nét giữ layer gốc
  if (e.t === 'pl' || e.t === 'rect') { const segs = G.segsOf(e).filter((s) => s.k !== 'L' || dist(s.a, s.b) > 1e-9); return segs.length ? segEnts(segs, styleOf(e)) : null; }
  if (e.t === 'dim') { // dim → nét, gạch chéo / mũi tên, chữ số
    const g = info(e).g, st = styleOf(e), out = [];
    for (const [a, b] of [...g.lines, ...g.ticks]) out.push({ t: 'line', ...st, a, b });
    for (const [c, r, a0, a1] of g.arcs) out.push({ t: 'arc', ...st, c, r, a0, a1 });
    for (const tri of g.solids) out.push({ t: 'pl', ...st, v: tri.map((p) => [p[0], p[1], 0, 0]), cl: true, hatch: 'SOLID' });
    for (const [c, r] of g.dots) out.push({ t: 'circle', ...st, c, r, hatch: 'SOLID' });
    out.push({ t: 'text', ...st, p: g.text.p, h: g.text.h, a: g.text.a, s: g.text.s, at: 'mc' });
    return out;
  }
  return null;
}
function doExplode() {
  const all = selEnts();
  let es = all.filter(canExplode);
  // chọn lẫn lộn thì giữ nguyên dim (dim rã ra là mất số tự đo); chỉ chọn toàn dim mới rã dim
  const keepDim = es.some((e) => e.t !== 'dim'); if (keepDim) es = es.filter((e) => e.t !== 'dim');
  if (!es.length) { toast(all.every((e) => lkd(e)) ? 'Đang khoá, bấm Mở khoá trước' : 'Chỉ rã được block, polyline, rectang, dim'); return; }
  snapshot(); const nids = []; let nh = 0;
  for (const e of es) {
    const kids = explodeEnt(e); if (!kids || !kids.length) continue;
    if (e.hatch || e.fill) nh++;
    const made = kids.map((k) => addEnt(k)); doc.ents.length -= made.length; // nét con nằm đúng chỗ của hình cũ (giữ thứ tự vẽ)
    doc.ents.splice(doc.ents.indexOf(e), 1, ...made); nids.push(...made.map((n) => n.id));
  }
  sel = new Set(nids); afterChange(); refreshPrompt();
  const skip = all.length - es.length;
  toast(`Đã rã ${es.length} hình thành ${nids.length} nét` + (nh ? `, bỏ hatch của ${nh} hình` : '') + (skip ? `, giữ nguyên ${skip} món (chữ, circle, line, dim…)` : ''));
}
// nối các line, arc, polyline hở chạm đầu mút nhau thành polyline; nhiều chuỗi thì ra nhiều polyline
// - hở nhẹ (dưới ~5px trên màn, tối đa 20 ly) vẫn nối; chồng một đoạn thẳng hàng cũng nối
// - đoạn thẳng hàng liền nhau gộp thành 1 đoạn
// - chọn một phần đường bao: tự kéo theo các nét cùng layer chạm đầu (không rẽ nhánh) cho liền cả đường
const JOIN_TOL = 0.5;
const joinTol = () => Math.max(JOIN_TOL, Math.min(20, dist(toW([0, 0]), toW([5, 0]))));
const joinVerts = (e) => {
  if (e.t === 'arc') { const p = add(e.c, mul(dir(e.a0), e.r)), q = add(e.c, mul(dir(e.a1), e.r)), sw = G.normAng(e.a1 - e.a0) || 2 * Math.PI; return [[p[0], p[1], Math.tan(sw / 4), 0], [q[0], q[1], 0, 0]]; }
  return plVerts(e);
};
const canJoinEnt = (e) => !lkd(e) && !e.hatch && !e.fill && !e.gr && (e.t === 'line' || e.t === 'arc' || (e.t === 'pl' && !e.cl));
// gắn w vào đuôi chuỗi v: chạm đầu (hở < tol) hoặc chồng đoạn thẳng hàng. null: không gắn được
function joinTail(v, w, tol) {
  const n = v.length, T = v[n - 1], s0 = w[0];
  if (dist(T, s0) < tol) return catV(v, w);
  if (w.length < 2 || (v[n - 2][2] || 0) || (s0[2] || 0)) return null; // chỉ xét chồng khi cả 2 đoạn đều thẳng
  const P = v[n - 2], L = dist(P, T); if (L < 1e-9) return null;
  const u = mul(sub(T, P), 1 / L), off = (q) => Math.abs((q[0] - P[0]) * u[1] - (q[1] - P[1]) * u[0]), at = (q) => (q[0] - P[0]) * u[0] + (q[1] - P[1]) * u[1];
  const s1 = w[1]; if (off(s0) > tol || off(s1) > tol) return null;
  const t0 = at(s0), t1 = at(s1); if (t1 <= t0 || t0 > L + tol) return null; // ngược chiều hoặc không chạm
  if (t0 < -tol) return n === 2 && t1 >= L - tol ? w.map((p) => [...p]) : null; // v nằm trọn trong đoạn đầu của w
  if (t1 < L - tol) return w.length === 2 ? v : null; // w nằm trọn trong đoạn cuối của v (nét trùng)
  return [...v.slice(0, -1).map((p, i) => i === n - 2 ? [p[0], p[1], 0, p[3] || 0] : p), ...w.slice(1)];
}
// gộp các đoạn thẳng hàng liền nhau, bỏ đỉnh trùng
function joinClean(v, cl) {
  let a = v.map((p) => [...p]);
  for (let again = true; again && a.length > 2;) {
    again = false; const n = a.length;
    for (let i = cl ? 0 : 1; i < (cl ? n : n - 1); i++) {
      const A = a[(i - 1 + n) % n], B = a[i], C = a[(i + 1) % n];
      if (dist(A, B) < 1e-6 && !(A[2] || 0)) { a.splice((i - 1 + n) % n, 1); again = true; break; }
      if ((A[2] || 0) || (B[2] || 0)) continue;
      const ab = sub(B, A), bc = sub(C, B), la = len(ab), lb = len(bc); if (la < 1e-9 || lb < 1e-9) { if (lb < 1e-9 && !(B[2] || 0)) { a.splice(i, 1); again = true; break; } continue; }
      const cr = (ab[0] * bc[1] - ab[1] * bc[0]) / (la * lb), dt = ab[0] * bc[0] + ab[1] * bc[1];
      if (Math.abs(cr) < 1e-4 && dt > 0) { a.splice(i, 1); again = true; break; }
    }
  }
  return a;
}
function joinPlan(es, opt = {}) {
  const tol = opt.tol || joinTol();
  const pick = es.filter(canJoinEnt).map((e) => ({ e, v: joinVerts(e) })).filter((x) => x.v && x.v.length > 1);
  const used = new Set(pick.map((x) => x.e));
  let pool = null; // nét chưa chọn nằm sát: lấy khi cần, cùng layer, đang hiện, không khoá
  const nb = () => {
    if (pool) return pool; const Ls = new Set(pick.map((x) => x.e.L));
    pool = doc.ents.filter((o) => !sel.has(o.id) && !used.has(o) && Ls.has(o.L) && visible(o) && canJoinEnt(o)).map((e) => ({ e, v: joinVerts(e) })).filter((x) => x.v && x.v.length > 1);
    return pool;
  };
  const tryAll = (v, list, one) => { // gắn vào đuôi; one: chỉ nhận khi đúng 1 nét chạm (đường rẽ nhánh thì dừng)
    let hit = null, cnt = 0; const n = v.length, P = v[n - 2], T = v[n - 1], d = sub(T, P), dd = d[0] * d[0] + d[1] * d[1] || 1;
    const near = (q) => { const t = Math.max(0, Math.min(1, ((q[0] - P[0]) * d[0] + (q[1] - P[1]) * d[1]) / dd)); return dist(q, [P[0] + d[0] * t, P[1] + d[1] * t]) < tol; };
    for (let i = 0; i < list.length; i++) {
      const w = list[i].v; if (!near(w[0]) && !near(w[w.length - 1])) continue; const nv = joinTail(v, w, tol) || joinTail(v, revV(w), tol);
      if (!nv) continue; cnt++; if (!hit) hit = { i, nv }; if (!one) break; if (cnt > 1) return null;
    }
    return hit;
  };
  const chains = [];
  const left = pick.slice();
  while (left.length) {
    const first = left.shift(); let v = first.v.map((p) => [...p]); const parts = [first.e]; let ext = 0;
    for (let grew = true; grew;) {
      grew = false; if (v.length > 2 && dist(v[0], v[v.length - 1]) < tol) break;
      for (let side = 0; side < 2 && !grew; side++) {
        const vv = side ? revV(v) : v;
        let h = tryAll(vv, left, false), src = left;
        if (!h && opt.nb !== false) { src = nb(); h = tryAll(vv, src, true); }
        if (!h) continue;
        v = side ? revV(h.nv) : h.nv; v = v.map((p) => [...p]); parts.push(src[h.i].e); if (src !== left) ext++; used.add(src[h.i].e); src.splice(h.i, 1); grew = true;
      }
    }
    let cl = v.length > 2 && dist(v[0], v[v.length - 1]) < tol; if (cl) v.pop();
    const cv = joinClean(v, cl); if (cl && cv.length < 3) cl = false;
    chains.push({ v: cv, cl, parts, ext });
  }
  return chains;
}
let joinMemo = null;
function canJoin(es) {
  const k = selKey() + '|' + doc.ents.length + '|' + Math.round(Math.log2(joinTol()));
  if (joinMemo && joinMemo.k === k && joinMemo.es.length === es.length && joinMemo.es.every((e, i) => e === es[i])) return joinMemo.r;
  const r = es.some(canJoinEnt) && joinPlan(es).some((c) => c.parts.length > 1);
  joinMemo = { k, es, r }; return r;
}
function doJoin() {
  const es = selEnts(), plan = joinPlan(es).filter((c) => c.parts.length > 1);
  if (!plan.length) { toast(es.some(canJoinEnt) ? 'Các nét chưa chạm đầu mút vào nhau nên chưa nối được' : 'Chỉ nối được line, arc, polyline hở'); return; }
  snapshot(); const nids = []; let nParts = 0, nClosed = 0, nExt = 0;
  for (const { v, cl, parts, ext } of plan) {
    const e0 = parts[0], n = { t: 'pl', ...styleOf(e0), v, cl: !!cl };
    if (e0.gid) n.gid = e0.gid;
    if (cl) { nClosed++; if (n.L === 'TUONG' && wallFillOf(v)) n.hatch = 'ANSI31'; }
    const drop = new Set(parts.slice(1)); doc.ents = doc.ents.filter((x) => !drop.has(x));
    replaceEnt(e0, n); nids.push(n.id); nParts += parts.length; nExt += ext;
  }
  const keep = es.filter((e) => !plan.some((c) => c.parts.includes(e)) && byId(e.id)).map((e) => e.id);
  sel = new Set([...nids, ...keep]); joinMemo = null; afterChange(); refreshPrompt();
  toast(`Đã nối ${nParts} nét thành ${plan.length} polyline` + (nClosed ? ` (${nClosed} hình kín)` : '') + (nExt ? `, kéo theo ${nExt} nét chạm đầu` : ''));
}
// ---------- đặt block thư viện ----------
// tìm đoạn tường (layer TUONG, hình kín) dưới điểm p: 2 cạnh song song đối diện, khoảng cách = độ dày tường
function wallAt(p, ents = doc.ents) {
  const tol = dist(toW([0, 0]), toW([36, 0])); let best = null;
  for (const e of ents) {
    if (!isClosedEnt(e) || !(isWallL(e.L) || hatchOf(e)) || isCol(e) || !visible(e) || lkd(e)) continue; // tường: layer TUONG hoặc hình kín có hatch
    const S = info(e).segs.filter((g) => g.k === 'L' && dist(g.a, g.b) > 1);
    for (const s1 of S) {
      const L1 = dist(s1.a, s1.b), u = mul(sub(s1.b, s1.a), 1 / L1), nL = [-u[1], u[0]], q = sub(p, s1.a), tp = dot(q, u), sd = dot(q, nL);
      if (tp < 0 || tp > L1) continue;
      for (const s2 of S) {
        if (s2 === s1) continue; const u2 = G.norm(sub(s2.b, s2.a)); if (Math.abs(u[0] * u2[1] - u[1] * u2[0]) > 0.01) continue;
        const off = dot(sub(s2.a, s1.a), nL), th = Math.abs(off); if (th < 50 || th > 400) continue;
        const r0 = dot(sub(s2.a, s1.a), u), r1 = dot(sub(s2.b, s1.a), u), lo = Math.max(0, Math.min(r0, r1)), hi = Math.min(L1, Math.max(r0, r1)); if (tp < lo || tp > hi) continue;
        const sg = Math.sign(off), x = sd * sg; // x: 0 ở cạnh 1, th ở cạnh 2
        const far = x < 0 ? -x : x > th ? x - th : 0; if (far > tol) continue;
        const sc = far * 10 + th; if (!best || sc < best.sc) best = { sc, e, a: s1.a, u, n: mul(nL, sg), th, tp, lo, hi, x };
      }
    }
  }
  return best;
}
// Ô TƯỜNG ĐÃ KHOÉT SẴN (Nam chốt 13/12/2026): tường đã Trim / Khung khoét thành 2 khối rời, rê cửa vào giữa là nhận ô.
// Ô = 2 mặt đầu tường (cạnh dài 50–400 là bề dày) song song, quay mặt vào nhau, chồng nhau theo bề dày, giữa ô trống (không tường, không cửa có sẵn)
function gapAt(p, skip) {
  const tol = Math.min(200, dist(toW([0, 0]), toW([36, 0]))), R0 = 6000 + tol, rings = new Map(), walls = [];
  for (const e of doc.ents) { const b = info(e).bb; if (p[0] < b[0] - R0 || p[0] > b[2] + R0 || p[1] < b[1] - R0 || p[1] > b[3] + R0) continue; if ((e.t === 'pl' || e.t === 'rect') && cutWallOk(e)) walls.push(e); }
  if (walls.length < 1) return null;
  const ring = (e) => { let r = rings.get(e); if (!r) { r = ringOfE(e); rings.set(e, r); } return r; };
  // mặt tường: cap = mặt đầu tường (cạnh dài 50–400 là bề dày); mặt dài = mặt bên của tường khác, ô sát chỗ chữ T / góc (Nam 13/12/2026: vẽ thử SADCU, ô cửa P. ngủ, lan can lô gia không nhận)
  const faces = [];
  for (const e of walls) {
    const R = ring(e); if (R.length < 3) continue;
    for (const g of info(e).segs) {
      if (g.k !== 'L' || g.tw) continue; const L = dist(g.a, g.b); if (L < 50) continue;
      const v = mul(sub(g.b, g.a), 1 / L), nr = [-v[1], v[0]], m = mid(g.a, g.b), k = Math.min(5, L / 10);
      const iP = G.pointInPoly(add(m, mul(nr, k)), R), iM = G.pointInPoly(add(m, mul(nr, -k)), R); if (iP === iM) continue;
      faces.push({ e, a: g.a, v, L, cap: L <= 400, o: iP ? mul(nr, -1) : nr }); // o: hướng từ mặt tường ra phía ô
    }
  }
  // dải ô có tường nào chồng lên không (thử nhiều điểm dọc ô, không chỉ tâm: ô 1030–5420 có 2 vách dọc cắt ngang vẫn bị nhận — Nam 13/12/2026)
  const blocked = (a, u, n, gw, lo, hi) => {
    const N = Math.max(4, Math.ceil(gw / 100)), ys = [lo + (hi - lo) * 0.25, (lo + hi) / 2, lo + (hi - lo) * 0.75];
    for (let i = 1; i < N; i++) for (const y of ys) { const q = add(add(a, mul(u, gw * i / N)), mul(n, y)); if (walls.some((w) => { const b = info(w).bb; return q[0] >= b[0] && q[0] <= b[2] && q[1] >= b[1] && q[1] <= b[3] && G.pointInPoly(q, ring(w)); })) return true; }
    return false;
  };
  let best = null;
  for (const c1 of faces) {
    if (!c1.cap) continue; // ít nhất 1 bên là mặt đầu tường; bề dày ô lấy theo mặt đầu tường này
    const u = c1.o, gx = dot(sub(p, c1.a), u); if (gx < -tol) continue;
    const n = c1.v, s = (P) => dot(sub(P, c1.a), n), y = s(p);
    for (const c2 of faces) {
      if (c2 === c1 || dot(c2.o, u) > -0.9998) continue; // quay mặt vào nhau
      const gw = dot(sub(c2.a, c1.a), u); if (gw < 150 || gw > 6000 || gx > gw + tol) continue;
      const b0 = s(c2.a), b1 = s(add(c2.a, mul(c2.v, c2.L))), lo = Math.max(0, Math.min(b0, b1)), hi = Math.min(c1.L, Math.max(b0, b1));
      if (hi - lo < 50 || y < lo - tol || y > hi + tol) continue;
      if (c2.cap ? hi - lo < 0.8 * Math.max(c1.L, c2.L) : hi - lo < 0.8 * c1.L) continue; // mặt dài: phải che hết bề dày mặt đầu tường
      const a0 = add(c1.a, mul(n, lo)), cm = add(a0, add(mul(u, gw / 2), mul(n, (hi - lo) / 2)));
      if (doc.ents.some((d) => { if (d.id === skip) return false; const H = doorHole(d); return H && G.pointInPoly(cm, H.v); })) continue; // ô đã có cửa (trừ chính cửa đang sửa)
      if (blocked(a0, u, n, gw, 0, hi - lo)) continue;
      // ưu tiên ô có con trỏ nằm trong (theo bề dày và theo bề rộng), rồi ô hẹp hơn
      const out = Math.max(0, lo - y, y - hi) + Math.max(0, -gx, gx - gw), sc = out * 10 + gw;
      if (!best || sc < best.sc - 1e-6) best = { sc, gap: true, gw, a: a0, u, n, th: hi - lo, tp: gx, x: y - lo, lo: 0, hi: gw, eA: c1.e, eB: c2.e };
    }
  }
  if (best) delete best.sc;
  return best;
}
// cửa / cửa sổ đặt vào tường: tự bắt vào tường, dày bằng tường
// cửa: cửa thư viện, hoặc block của Nam sửa ra từ cửa (def.door = cửa gốc) → vẫn bắt tường, khoét tường, lật như cửa
const itDoor = (it) => !it ? null : it.k === 'lan-can' ? 'cua-so' : it.cat === 'Cửa, thang' && /^cua/.test(it.k) ? it.k : ((doc.blocks && doc.blocks[it.k]) || USERLIB[it.k] || {}).door || null;
const doorBase = (e) => e && e.t === 'blk' ? itDoor(ITEM[e.k] || { k: e.k }) : null;
// cỡ cửa chọn bằng chip trước khi thả
const DOOR_CHIP = { 'cua-xep': [1800, 2400, 3000, 3600], 'cua-1': [700, 800, 900, 1000], 'cua-2': [1200, 1400, 1600, 1800], 'cua-so': [800, 1000, 1200, 1400, 1600, 1800, 2000, 2400] };
const GAP_FIT = 150; // ô chênh với cửa trong khoảng này thì cửa co giãn vừa khít ô
// auto: cỡ cửa chưa chọn bằng chip (cỡ mặc định thư viện) → ô nhỏ hơn cửa nhiều thì cửa co vừa ô, không khoét thêm tường
// skip: id cửa đang sửa (kéo nút rộng, xoay…) để ô của nó vẫn được nhận
function fitWall(it, p, w, exact, auto, skip) {
  const base = itDoor(it); if (!base) return null; const W = gapAt(p, skip) || wallAt(p); if (!W) return null;
  let tc, cutE = W.e, gap = null;
  if (W.gap) { // ô khoét sẵn (Nam chốt lại 13/12/2026 sau vẽ thử, issue 149)
    const w0 = w;
    if (it.k === 'lan-can' || auto === 'fill' || (auto && (it.k === 'cua-xep' || it.k === 'cua-so' || w > W.gw + GAP_FIT))) w = W.gw; // cửa sổ cỡ tự cũng chạy kín ô (issue 149: ô 1810), chip Kín ô cho mọi cửa // cửa xếp (cỡ tự) cũng chạy kín ô // lan can luôn chạy kín ô; cỡ tự mà ô nhỏ hơn cửa nhiều thì cửa co vừa ô, không khoét thêm tường
    if (Math.abs(w - W.gw) <= GAP_FIT) { gap = { fit: 1, w0, gw: W.gw }; w = W.gw; tc = W.gw / 2; cutE = null; } // chênh ít: co giãn vừa khít ô
    else if (exact && !auto) { // cửa đang nằm trong ô bị kéo nút rộng, xoay…: giữ đúng chỗ, chỉ khoét phần mới vượt ra ngoài ô (issue 149: kéo cửa sổ trong ô 1810 bị lấp ô rồi khoét lệch 210)
      tc = w < W.gw ? Math.min(W.gw - w / 2, Math.max(w / 2, W.tp)) : W.tp; cutE = w < W.gw ? null : [W.eA, W.eB];
      gap = w < W.gw ? { fit: 0, open: W.gw - w, gw: W.gw } : { fit: 0, gw: W.gw, ext: w - W.gw };
    }
    else if (w < W.gw) { // ô rộng hơn cửa nhiều (ô 2440, cửa 900): giữ cỡ cửa; gần đầu ô thì áp sát mặt tường đầu đó, gần giữa thì vào giữa, còn lại theo con trỏ; phần còn lại để hở
      const sn = Math.max(150, W.gw * 0.15), c = Math.min(W.gw - w / 2, Math.max(w / 2, W.tp));
      tc = Math.abs(W.tp - W.gw / 2) < sn ? W.gw / 2 : W.tp < w / 2 + sn ? w / 2 : W.tp > W.gw - w / 2 - sn ? W.gw - w / 2 : Math.round(c / 10) * 10; // gần giữa xét trước (ô chỉ rộng hơn cửa chút thì giữa ô cũng gần đầu ô)
      cutE = null; gap = { fit: 0, open: W.gw - w, gw: W.gw };
    } else { const nA = W.tp <= W.gw / 2; tc = nA ? w / 2 : W.gw - w / 2; cutE = nA ? W.eB : W.eA; gap = { fit: 0, gw: W.gw, ext: w - W.gw }; } // cửa to hơn ô nhiều (đã chọn cỡ): giữ cỡ, áp 1 đầu, khoét thêm tường bên kia
  } else { tc = exact ? W.tp : Math.round(W.tp / 10) * 10; if (W.hi - W.lo >= w) tc = Math.min(W.hi - w / 2, Math.max(W.lo + w / 2, tc)); }
  const at = (t, y) => add(add(W.a, mul(W.u, t)), mul(W.n, y)), b = { t: 'blk', k: it.k, w, d: it.d };
  if (base === 'cua-so') Object.assign(b, { p: at(tc, W.th / 2), a: ang(W.u), d: Math.round(W.th) });
  else { const out = W.x < W.th / 2 ? mul(W.n, -1) : W.n; Object.assign(b, { p: at(tc, W.x < W.th / 2 ? 0 : W.th), a: Math.atan2(-out[0], out[1]), tk: Math.round(W.th) }); }
  const e = 2; // lỗ mở cắt tường, nhô ra chút cho sạch
  return { b, wall: cutE, gap, gapW: W.gap ? [at(0, W.th / 2), at(W.gw, W.th / 2)] : null, hole: { t: 'pl', cl: true, v: [at(tc - w / 2, -e), at(tc + w / 2, -e), at(tc + w / 2, W.th + e), at(tc - w / 2, W.th + e)] } };
}
// cắt tường theo lỗ cửa → các polyline kín riêng, giữ hatch. Trả về số đoạn tường mới
function cutWall(f) {
  if (Array.isArray(f.wall)) { let n = 0; for (const w of f.wall) if (byId(w.id) && bbHit(info(w).bb, info(f.hole).bb, 0) && (() => { try { return overlapArea(f.hole, w) > 1; } catch { return false; } })()) n += cutWall({ ...f, wall: w }); return n; }
  if (!f.wall) return 0; let r = null; try { r = boolOp('trim', f.hole, f.wall); } catch { r = null; }
  if (!r || !r.add.length) return 0;
  const d = new Set(r.del); doc.ents = doc.ents.filter((x) => !d.has(x.id)); for (const n of r.add) addEnt(n); return r.add.length;
}
// cửa vừa được kéo / di chuyển tới: nếu rơi vào tường thì bắt vào tường và khoét tường
// vùng tường mà cửa đang khoét (toạ độ thật)
function doorHole(e) {
  const base = doorBase(e); if (!base) return null;
  const win = base === 'cua-so'; if (!win && !e.tk) return null;
  const y0 = win ? -e.d / 2 : -e.tk, y1 = win ? e.d / 2 : 0, ux = dir(e.a || 0), uy = perp(ux), P = (x, y) => add(e.p, add(mul(ux, x), mul(uy, y)));
  return { t: 'pl', cl: true, v: [P(-e.w / 2, y0), P(e.w / 2, y0), P(e.w / 2, y1), P(-e.w / 2, y1)] };
}
// lấp lại lỗ cửa cũ: gộp các đoạn tường chạm lỗ thành 1 tường liền
// cửa thả vào ô khoét sẵn nhớ khoảng ô có sẵn (e.gp: [x0, x1] theo trục cửa, tính từ điểm đặt): lấp lại thì chỉ lấp phần cửa tự khoét thêm, không lấp ô có sẵn
const setGp = (e, f) => { if (!e) return; if (f && f.gapW) { const ux = dir(e.a || 0), x = f.gapW.map((q) => dot(sub(q, e.p), ux)).sort((a, b) => a - b); e.gp = x.map((v) => Math.round(v * 10) / 10); } else delete e.gp; };
function healWall(old) {
  const H = doorHole(old); if (!H) return false;
  if (!old.gp) return healHole(H);
  const ux = dir(old.a || 0), v = H.v, w2 = old.w / 2; let any = false; // lỗ chia theo trục cửa: phần ngoài khoảng ô có sẵn
  const part = (a, b) => { if (b - a < 1) return; const P = (x, k) => add(v[k], mul(ux, x - (k === 0 || k === 3 ? -w2 : w2))); if (healHole({ t: 'pl', cl: true, v: [P(a, 0), P(b, 1), P(b, 2), P(a, 3)] })) any = true; };
  part(-w2, Math.min(w2, old.gp[0])); part(Math.max(-w2, old.gp[1]), w2); return any;
}
function healHole(H) {
  let cur = H, n = 0, kind = null; // vách TC và tường gạch không liền vào nhau
  for (const w of doc.ents.filter((x) => isClosedEnt(x) && (isWallL(x.L) || hatchOf(x)) && !isCol(x) && !lkd(x))) {
    if (kind != null && kind !== isTC(w)) continue;
    let r = null; try { r = canBool(cur, w) ? boolOp('union', cur, w) : null; } catch { r = null; }
    if (r && r.add.length === 1) kind = isTC(w);
    if (!r || r.add.length !== 1) continue; cur = r.add[0]; delete cur.id; doc.ents = doc.ents.filter((x) => x !== w); n++;
  }
  if (n) addEnt(cur); return n > 0;
}
/* CỬA LUÔN CHẶT TƯỜNG (Nam báo 13/12/2026: cửa sổ nhân bản ra nằm đè tường, hatch vẫn chạy qua): sau mọi thay đổi (copy, dán, mảng, copy tăng số, co kéo…),
   cửa, cửa sổ nào đang nằm đè lên lòng tường mà tường chưa khoét thì tự bắt vào tường và khoét, giữ đúng chỗ */
function doorFollow() {
  const ws = doc.ents.filter(colWallOk); if (!ws.length) return; // tường thật (layer tường, vách TC, hatch ANSI31), không lấy hatch sàn, đá ngạch
  const ids = [];
  for (const e of doc.ents) {
    const H = doorBase(e) && !lkd(e) && doorHole(e); if (!H) continue; const hb = info(H).bb, v = H.v;
    const qs = [0.5, 0.2, 0.8].map((t) => mid(add(v[0], mul(sub(v[1], v[0]), t)), add(v[3], mul(sub(v[2], v[3]), t)))); // giữa lòng tường ở giữa và 2 bên ô cửa
    if (ws.some((w) => { const b = info(w).bb; if (b[2] < hb[0] || b[0] > hb[2] || b[3] < hb[1] || b[1] > hb[3]) return false; const R = ringOfE(w); return qs.some((q) => G.pointInPoly(q, R)); })) ids.push(e.id);
  }
  if (ids.length) doorsIntoWall(ids, [], true);
}
function doorsIntoWall(ids, olds = [], exact) {
  let msg = '';
  for (const o of olds) if (healWall(o)) msg = 'Tường đã liền lại chỗ cửa cũ';
  for (const id of ids) {
    const e = byId(id), base = doorBase(e), it = base && ITEM[e.k]; if (!it) continue;
    const y = [-Math.sin(e.a || 0), Math.cos(e.a || 0)], probe = base === 'cua-so' ? e.p : add(e.p, mul(y, 5));
    const f = fitWall(it, probe, e.w || it.w, exact, false, e.id); if (!f) continue;
    const ne = replaceEnt(e, { ...e, ...f.b, L: e.L, mx: e.mx }); setGp(ne, f); const n = cutWall(f);
    msg = f.gap ? gapMsg(f) : `Cửa đã bắt vào tường dày ${f.b.tk || f.b.d}${n > 1 ? `, tường tách thành ${n} đoạn` : ''}`;
  }
  if (msg) toast(msg);
}
const gapMsg = (f) => { const t = gapMsg0(f), nm = { 'lan-can': 'Lan can', 'cua-so': 'Cửa sổ', 'cua-xep': 'Cửa xếp' }[f.b.k]; return nm ? t.replace(/^Cửa/, nm).replace('(cửa ', '(' + nm.toLowerCase() + ' ') : t; };
const gapMsg0 = (f) => f.gap.fit ? `Cửa vừa khít ô ${fmtNum(f.gap.gw)}, tường dày ${f.b.tk || f.b.d}${Math.abs(f.gap.w0 - f.gap.gw) > 1 ? ` (cửa ${fmtNum(f.gap.w0)} ${f.gap.w0 < f.gap.gw ? 'giãn' : 'co'} theo ô)` : ''}` : f.gap.open ? `Cửa ${fmtNum(f.b.w)} đặt trong ô ${fmtNum(f.gap.gw)}, còn hở ${fmtNum(f.gap.open)}` : `Cửa ${fmtNum(f.b.w)} áp vào mép ô ${fmtNum(f.gap.gw)}, khoét thêm ${fmtNum(f.gap.ext)} tường bên kia`;
// đồ thư viện đang cầm: bắt điểm theo đỉnh, trung điểm cạnh, góc khung bao của chính món đồ (không chỉ điểm chèn), như hít đỉnh khi kéo hình.
// g: món đồ đặt ở con trỏ c → { d: dời thêm, s: dấu bắt điểm } hoặc null
function blkPtSnap(g) {
  if (!SET.snap) return null;
  const mp = []; entSnapPts(g, mp, ['end', 'mid']); const bb = info(g).bb;
  for (const x of [bb[0], (bb[0] + bb[2]) / 2, bb[2]]) for (const y of [bb[1], (bb[1] + bb[3]) / 2, bb[3]]) mp.push({ p: [x, y] });
  const tol = tolPx() * 1.2, r = tol / view.z, sp = [];
  for (const e of doc.ents) {
    if (!visible(e) || hide.has(e.id)) continue; const o = info(e).bb;
    if (o[2] < bb[0] - r || o[0] > bb[2] + r || o[3] < bb[1] - r || o[1] > bb[3] + r) continue;
    entSnapPts(e, sp); if (sp.length > 4000) break;
  }
  let best = null, bd = r;
  for (const a of mp.slice(0, 400)) for (const b of sp) { if (b.k === 'nea') continue; const d = dist(a.p, b.p); if (d < bd) { bd = d; best = { d: sub(b.p, a.p), s: { p: b.p, k: b.k === 'ins' ? 'end' : b.k } }; } }
  if (best) return { ...best, px: bd * view.z };
  // Gần nhất (Nam báo 13/12/2026: thả đồ sát mảng tường dài phải dò tâm, góc mới bám được): không có điểm nào gần thì góc, giữa cạnh khung món đồ áp lên cạnh gần nhất (mặt tường…), trượt tự do dọc theo cạnh
  const kp = mp.slice(-9).filter((_, i) => i !== 4); let bn = null, bnd = r;
  for (const e of doc.ents) {
    if (!visible(e) || hide.has(e.id) || e.t === 'text' || e.t === 'dim' || e.ho) continue; const o = info(e).bb;
    if (o[2] < bb[0] - r || o[0] > bb[2] + r || o[3] < bb[1] - r || o[1] > bb[3] + r) continue;
    for (const g of info(e).segs) { if (g.tw || g.k !== 'L') continue; for (const a of kp) { const q = G.nearestOnSeg(a.p, g), d = dist(q, a.p); if (d < bnd) { bnd = d; bn = { d: sub(q, a.p), s: { p: q, k: 'nea' } }; } } }
  }
  return bn && { ...bn, px: bnd * view.z, nea: true };
}
const DSZ = (() => { try { return JSON.parse(LS.getItem('sadcu-cocua') || '{}') || {}; } catch { return {}; } })(); // cỡ cửa chọn bằng chip, nhớ theo món
let PLACE_LAST = null; // điểm vừa thả block: gõ @dx,dy tính từ đây (như LASTPOINT của CAD), giữ qua các lần thả
function placeTool(opts) {
  const it = ITEM[opts && opts.k]; if (!it) return null;
  const chipsW = DOOR_CHIP[it.k] || null, num = () => chipsW && typeof DSZ[it.k] === 'number', cw = () => (num() && DSZ[it.k]) || it.w, auto = () => (chipsW && DSZ[it.k] === 'fill' ? 'fill' : !num()); // 'fill': chip Kín ô // cỡ cửa: chip chọn trước khi thả, Tự = cỡ thư viện, ô nhỏ thì tự lấy cỡ vừa ô
  const setW = (v) => { if (v) DSZ[it.k] = v; else delete DSZ[it.k]; LS.setItem('sadcu-cocua', JSON.stringify(DSZ)); refreshPrompt(); redraw(); };
  let cur = null, fit = null, rk = 0; // rk: số lần bấm ↑ / chip Xoay 90°
  if (/^cad-/.test(it.k) || itDoor(it)) ensureLayer('NET-MANH');
  // tag, bóng mặt cắt có số: đặt liên tiếp, số tự tăng (01, 02… hoặc A, B…), số đầu tiếp theo số của cái đặt gần nhất
  const numK = NUM_KH.test(it.k) && it.k !== 'mc-bon-huong', isSo = it.k === 'tag-so'; // isSo: nút Số tròn 1, 2, 3 (tự canh thẳng hàng các số đã có)
  let ns = isSo ? soNext() : numK ? tagNext(it.k) : null, placed = 0, aln = null;
  const no1 = () => (ns || KH_DEF[it.k] || '').split('|')[0];
  const u0 = isSo ? soU() : SET.sc;
  const mk = (p) => it.ann ? { t: 'blk', k: it.k, p, a: rk * Q90, u: u0, th: SET.txt * u0, ...(isSo && SO.sh ? { sh: SO.sh } : {}), ...(ns ? { s: ns } : {}) } : { t: 'blk', k: it.k, p, a: rk * Q90, w: cw(), d: it.d };
  const fb = (f) => { let b = f.b; if (itDoor(it) !== 'cua-so') for (let i = 0; i < rk; i++) b = doorQuarter(b); return b; }; // cửa vào tường: ↑ là đổi bản lề, đổi phía mở
  // chỗ đặt khi không vào tường: điểm chèn bắt điểm như cũ, hoặc đỉnh / trung điểm cạnh / góc khung của món đồ chạm điểm bắt (cái nào sát con trỏ hơn)
  const pos = (sp) => {
    const s0 = snapAt(sp), real = s0.k && s0.k !== 'nea' && s0.k !== 'trk' && s0.k !== 'tou';
    if (isSo) { const a = soAlign(s0.p); aln = a.g; return { p: a.p, s: a.g.x || a.g.y ? null : s0 }; } // bám thẳng hàng số khác thắng bắt điểm
    if (it.ann) return { p: s0.p, s: s0 };
    const c = s0.k ? toW(sp) : s0.p, b = blkPtSnap(mk(c)), d0 = real ? dist(toS(s0.p), sp) : Infinity; // chỗ trống: con trỏ theo bước lưới
    if (b && (b.nea ? !real : b.px < d0)) return { p: add(c, b.d), s: b.s };
    return { p: s0.p, s: s0 };
  };
  const T = {
    btn: isSo ? 'so' : 'sel', idle: () => true, endKeys: numK,
    // gõ toạ độ khi thả block (Nam chốt 13/12/2026 theo góp ý so sánh AutoCAD, như INSERT nhận x,y): x,y là điểm chèn tuyệt đối, @dx,dy tính từ điểm vừa thả (chưa thả thì từ gốc 0,0)
    num: true, kpQuiet: () => true, kpLab: () => 'Điểm chèn x,y',
    dynVal: () => (cur ? `${fmtNum(Math.round(cur[0]))},${fmtNum(Math.round(cur[1]))}` : null),
    number(str) {
      const t = String(str).trim(), rel = t.startsWith('@'), q = splitNums(t);
      if (q.length !== 2 || !q.every(isFinite) || !hasSep(t.replace(/^@/, ''))) { toast('Gõ toạ độ x,y (vd 2015,8300) hoặc @dx,dy tính từ điểm vừa thả'); return false; }
      feedPoint(rel ? add(PLACE_LAST || [0, 0], q) : q); return true;
    },
    rot90() { if (!isSo) rk = (rk + 1) % 4; }, // số tròn không xoay
    prompt: () => isSo ? [`${SO.m === 'chu' ? 'Chữ' : 'Số'} ${no1()}: chạm chỗ đặt, tự thẳng hàng với số đã có`, [{ t: SO.m === 'chu' ? 'a b c' : '1 2 3', on: true, f: () => { soMode(); ns = soNext(); refreshPrompt(); redraw(); } }, ...soShapeChips(SO.sh, (v) => { SO.sh = v; soSave(); refreshPrompt(); redraw(); }), ...(no1() !== soFirst() ? [{ t: `Từ ${soFirst()}`, f: () => { ns = soFirst(); refreshPrompt(); redraw(); } }] : []), finishBtn(() => setTool('sel'))]] : [numK ? `${it.name} số ${no1()}: chạm chỗ đặt${placed ? ', số tự tăng. Chuột phải, Space, Esc là xong' : ''}` : `${it.name}${chipsW ? ' ' + (auto() === 'fill' ? 'kín ô' : auto() ? `${fmtNum(it.w)} (tự vừa ô)` : fmtNum(cw())) : ''}: chạm chỗ đặt${itDoor(it) ? ' (rê vào ô tường, vào tường là tự bắt)' : ''}${it.k === 'cua-1' ? '. Cửa WC thường 700–800' : ''}`, [{ t: rk ? `Xoay 90° (${rk * 90}°)` : 'Xoay 90°', f: () => { T.rot90(); refreshPrompt(); redraw(); } },
      ...(chipsW ? [{ t: 'Cỡ tự', on: auto() === true, f: () => setW(0) }, { t: 'Kín ô', on: auto() === 'fill', f: () => setW(DSZ[it.k] === 'fill' ? 0 : 'fill') }, ...chipsW.map((v) => ({ t: String(v), on: DSZ[it.k] === v, f: () => setW(DSZ[it.k] === v ? 0 : v) }))] : []),
      ...(numK ? [finishBtn(() => setTool('sel'))] : [])]],
    down() {},
    move(sp) { fit = fitWall(it, toW(sp), cw(), false, auto()); if (fit) { snapRes = null; cur = fit.b.p; } else { const q = pos(sp); snapRes = q.s; cur = q.p; } redraw(); },
    up(sp) {
      const f = fitWall(it, toW(sp), cw(), false, auto()), p = f ? null : pos(sp).p; snapshot();
      if (it.user && USERLIB[it.k]) { doc.blocks = doc.blocks || {}; if (!doc.blocks[it.k]) doc.blocks[it.k] = structuredClone(USERLIB[it.k]); }
      let cut = 0;
      if (f) { // tường tự ngắt thành các polyline kín độc lập, giữ hatch
        cut = cutWall(f);
      }
      const e = addEnt(f ? { ...fb(f), L: undefined } : mk(p), it.ann ? 'ann' : 'blk'); if (f) setGp(e, f); afterChange(); PLACE_LAST = f ? f.b.p : p;
      if (numK) { placed++; ns = isSo ? tagInc(ns) : tagNext(it.k); refreshPrompt(); redraw(); return; } // đặt tiếp, số tự tăng
      sel = new Set([e.id]); setTool('sel');
      if (f) toast(f.gap ? gapMsg(f) : `Đã đặt vào tường dày ${f.b.tk || f.b.d}${cut > 1 ? `, tường tách thành ${cut} đoạn` : ''}`);
    },
    cancel() { setTool('sel'); },
    draw(c, V) {
      if (!cur) return; const g = fit ? fb(fit) : mk(cur);
      if (isSo && aln) soGuides(c, cur, aln);
      if (fit) drawEnt(c, V, fit.hole, { color: C_PRE(), dash: [4, 4], lwpx: 1 });
      for (const k of blkKids(g)) drawEnt(c, V, k, { color: C_PRE(), lwpx: 1.2 });
      if (fit && fit.gap) { const s = toS(fit.b.p); label(c, s[0] + 18, s[1] - 22, fit.gap.fit ? `Vừa ô ${fmtNum(fit.gap.gw)}` : fit.gap.open ? `Cửa ${fmtNum(fit.b.w)} trong ô ${fmtNum(fit.gap.gw)}, hở ${fmtNum(fit.gap.open)}` : `Giữ ${fmtNum(fit.b.w)}, khoét thêm ${fmtNum(fit.gap.ext)}`); }
    },
  };
  return T;
}
const NUM_KH = /^(tag-|mc-)/;
// ---------- Số tròn 1, 2, 3 (nút trên thanh công cụ, giống Quick Note; Nam góp ý 14/12/2026) ----------
// cỡ số: theo số tròn vừa kéo chấm xanh lần gần nhất (nhớ theo tỷ lệ so với tỷ lệ bản vẽ), mặc định bằng ký hiệu khác
const soU = () => { const k = Number(LS.getItem('sadcu-so-k')); return SET.sc * (k > 0.05 && k < 50 ? k : 1); };
const isSo = (e) => !!(e && e.t === 'blk' && e.k === 'tag-so');
// kiểu đang thả: m 'so' (1, 2, 3) | 'chu' (a, b, c; chạm đúp nút Số để đổi), sh '' tròn | 'v' vuông | 'b' chữ nhật bo góc; nhớ ở sadcu-so
const SO = (() => { try { return { m: 'so', sh: '', ...JSON.parse(LS.getItem('sadcu-so') || '{}') }; } catch { return { m: 'so', sh: '' }; } })();
const soSave = () => LS.setItem('sadcu-so', JSON.stringify(SO));
const soFirst = () => (SO.m === 'chu' ? 'a' : '1');
const soIsChu = (s) => /^\p{L}+$/u.test(String(s || ''));
// số kế tiếp: nối tiếp số tròn cùng kiểu (số hay chữ) thả gần nhất, chưa có thì 1 hoặc a
function soNext() { let last = null; for (const e of doc.ents) if (isSo(e) && soIsChu(e.s) === (SO.m === 'chu')) last = e; return last ? tagInc(String(last.s)) : soFirst(); }
// nút Số trên thanh công cụ: số 1 hay chữ a trong vòng tròn theo kiểu đang dùng
function soBtn() { const b = document.querySelector('[data-tool="so"] svg'); if (!b) return; if (!b.dataset.n) b.dataset.n = b.innerHTML; b.innerHTML = SO.m === 'chu' ? '<circle cx="12" cy="12" r="8.5"/><path d="M14.6 10.2v6.4M14.6 13.4a2.6 2.6 0 1 1-5.2 0a2.6 2.6 0 1 1 5.2 0"/>' : b.dataset.n; }
function soMode() { SO.m = SO.m === 'chu' ? 'so' : 'chu'; soSave(); soBtn(); toast(SO.m === 'chu' ? 'Số tròn: đánh chữ a, b, c' : 'Số tròn: đánh số 1, 2, 3'); }
const SO_NEXT = { '': 'v', v: 'b', b: '' }, SO_NAME = { '': 'tròn', v: 'vuông bo góc', b: 'chữ nhật bo góc' };
const SO_ICON = { '': '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="7.5"/></svg>', v: '<svg viewBox="0 0 24 24"><rect x="5" y="5" width="14" height="14" rx="3.6"/></svg>', b: '<svg viewBox="0 0 24 24"><rect x="2.5" y="7" width="19" height="10" rx="3.5"/></svg>' };
const soShapeChips = (cur, f) => [['', 'Tròn'], ['v', 'Vuông'], ['b', 'Bo']].map(([v, t]) => ({ t, on: (cur || '') === v, f: () => f(v) }));
function soShapeSet(es, v) { snapshot(); for (const e of es) { const n = { ...e }; if (v) n.sh = v; else delete n.sh; replaceEnt(e, n); } SO.sh = v; soSave(); afterChange(); updCtx(); refreshPrompt(); redraw(); }
// thả số: tâm bám thẳng hàng ngang / dọc với tâm số khác trong màn hình (lệch dưới 12px), trục nào gần nhất thì thắng
function soAlign(p) {
  const sp = toS(p), W = innerWidth, H = innerHeight, tol = 12; let bx = null, by = null, dx = tol, dy = tol;
  for (const e of doc.ents) {
    if (!isSo(e) || !visible(e)) continue; const q = toS(e.p); if (q[0] < -40 || q[1] < -40 || q[0] > W + 40 || q[1] > H + 40) continue;
    const ax = Math.abs(q[0] - sp[0]), ay = Math.abs(q[1] - sp[1]);
    if (ax < dx || (bx && ax === dx && Math.abs(q[1] - sp[1]) < Math.abs(toS(bx.p)[1] - sp[1]))) { dx = ax; bx = e; }
    if (ay < dy || (by && ay === dy && Math.abs(q[0] - sp[0]) < Math.abs(toS(by.p)[0] - sp[0]))) { dy = ay; by = e; }
  }
  return { p: [bx ? bx.p[0] : p[0], by ? by.p[1] : p[1]], g: { x: bx, y: by } };
}
function soGuides(c, p, g) {
  const s = toS(p); c.save(); c.strokeStyle = C_GUIDE(); c.lineWidth = 1; c.setLineDash([4, 5]); c.beginPath();
  for (const e of [g.x, g.y]) if (e) { const q = toS(e.p); c.moveTo(q[0], q[1]); c.lineTo(s[0], s[1]); }
  c.stroke(); c.restore();
}
// kéo chấm xanh góc dưới phải khi chọn số tròn: to, nhỏ quanh tâm mỗi số; nhớ cỡ cho số thả sau
function soScaleDrag(ev) {
  const es0 = selEnts().filter((e) => isSo(e) && !lkd(e)); if (!es0.length) return;
  const bb = selBB(es0), P = [(bb[0] + bb[2]) / 2, (bb[1] + bb[3]) / 2], C = [bb[2], bb[1]], d0 = sub(C, P), dl = len(d0) || 1, sp0 = spOf(ev), off = sub(toS(C), sp0);
  let started = false, f = 1;
  const mv = (e2) => {
    const sp = spOf(e2); if (!started && Math.hypot(sp[0] - sp0[0], sp[1] - sp0[1]) < 4) return;
    const w = toW(add(sp, off)); f = Math.max(0.2, Math.min(15, (((w[0] - P[0]) * d0[0] + (w[1] - P[1]) * d0[1]) / (dl * dl))));
    if (!started) { snapshot(); started = true; }
    for (const e of es0) { const cur = byId(e.id); if (cur) replaceEnt(cur, { ...cur, u: (e.u || SET.sc) * f, th: (e.th || SET.txt * (e.u || SET.sc)) * f }); }
    redraw();
  };
  const up = () => {
    removeEventListener('pointermove', mv); removeEventListener('pointerup', up); removeEventListener('pointercancel', up);
    if (started) { afterChange(); const e = byId(es0[0].id); if (e) { LS.setItem('sadcu-so-k', String(e.u / SET.sc)); toast(`Số tròn Ø ${fmtNum(Math.round(6 * e.u))} mm, số thả sau cũng cỡ này`); } }
    redraw();
  };
  addEventListener('pointermove', mv); addEventListener('pointerup', up); addEventListener('pointercancel', up);
}
function tagInc(x) { const c = ctrIn(x); return c ? x.slice(0, c.a) + ctrAdd(c, 1) + x.slice(c.b) : x; } // dùng chung cách tăng của Copy tăng số
// ---------- Copy tăng số (C+): chữ, tag, bóng số, ô tên phòng có số ----------
// phần đem tăng: số cuối, hoặc chữ cái đứng riêng cuối chuỗi (P.01 → 01, A-01 → 01, 1a → a, Khu B → B); pref 'n' | 'c' ép lấy số hay chữ
function ctrIn(s, pref) {
  s = String(s == null ? '' : s); let n = null, c = null, m;
  const rn = /\d+/g; while ((m = rn.exec(s))) n = { a: m.index, b: m.index + m[0].length, k: 'n', t: m[0] };
  const rc = /(?<!\p{L})([A-Z]{1,2}|[a-z])(?![\p{L}\p{M}])/gu; while ((m = rc.exec(s))) c = { a: m.index, b: m.index + m[0].length, k: 'c', t: m[0] };
  if (pref === 'n' && n) return n; if (pref === 'c' && c) return c;
  return !n || !c ? n || c : c.b > n.b ? c : n;
}
const ABC_U = 'ABCDEFGHJKLMNPQRSTUVWXYZ', ABC_L = 'abcdefghijklmnopqrstuvwxyz'; // chữ in bỏ I, O như số trục (sau Z là AA)
const abcOf = (t) => (t === t.toLowerCase() ? ABC_L : /[IO]/.test(t) ? ABC_L.toUpperCase() : ABC_U);
function ctrAdd(x, d) { // giữ số 0 đứng đầu (01 → 02, 009 → 010)
  if (x.k === 'n') { const v = +x.t + d, a = String(Math.abs(v)).padStart(x.t.length, '0'); return v < 0 ? '-' + a : a; }
  const A = abcOf(x.t); let i = 0; for (const ch of x.t) i = i * A.length + A.indexOf(ch) + 1; i += d; if (i < 1) return x.t;
  let o = ''; while (i > 0) { i--; o = A[i % A.length] + o; i = Math.floor(i / A.length); } return o;
}
const CINC_F = { 'o-phong': 1 }; // ký hiệu nhiều ô: ô đem tăng (ô tên phòng: ô 2 là số phòng)
const CINC_SKIP = /^(cao-do|cote|moc|ct-khung|mc-bon-huong|ten-ban-ve|huong-doc)/; // cao độ, khung callout tự có số riêng
function numSlot(e, pref) {
  if (!e) return null;
  if (e.t === 'text') { if (e.ar || /^\s*[±+-]?\d+[.,]\d{3}\s*$/.test(e.s)) return null; const x = ctrIn(e.s, pref); return x ? { i: -1, x, src: String(e.s) } : null; }
  if (e.t !== 'blk' || isBub(e) || e.ctl || CINC_SKIP.test(e.k) || !KH_DEF[e.k]) return null;
  const parts = String(e.s != null ? e.s : KH_DEF[e.k]).split('|'), i = CINC_F[e.k] || 0; if (parts[i] == null) return null;
  const x = ctrIn(parts[i], pref); return x ? { i, x, parts, src: parts[i] } : null;
}
function numEdit(e, pref, f) { // f(phần đem tăng) → chuỗi mới; trả hình mới
  const sl = numSlot(e, pref); if (!sl) return e;
  const v = sl.src.slice(0, sl.x.a) + f(sl.x) + sl.src.slice(sl.x.b);
  if (sl.i < 0) return { ...e, s: v };
  const p = sl.parts.slice(); p[sl.i] = v; return { ...e, s: p.join('|') };
}
const numAmb = (ents) => ents.some((e) => { const a = numSlot(e, 'n'), d = numSlot(e); return a && d && d.x.k === 'c'; }); // chữ cái đứng sau số (1a, 2b): cho chọn tăng chữ hay tăng số
const numShow = (e) => { const sl = numSlot(e); return sl ? sl.src : ''; };
const CINC = (() => { let m = {}; try { m = JSON.parse(LS.getItem('sadcu-cinc') || '{}') || {}; } catch { m = {}; } return Object.assign({ on: false, step: 1, pref: '' }, m); })();
const saveCinc = () => LS.setItem('sadcu-cinc', JSON.stringify(CINC));
const sgn = (v) => (v > 0 ? '+' + v : String(v));
// đánh lại số một dãy đã có theo thứ tự chạm (hoặc vuốt qua): cái đầu giữ số của nó (hoặc số gõ), các cái sau tăng theo bước
function renumTool() {
  sel.clear(); updCtx(); // bỏ tô chọn cho dễ nhìn số đang đổi
  let cur = null, field = null, forced = false, gest = null, hov = null; const stack = [];
  const hitN = (sp) => {
    const wp = toW(sp), r = tolPx() / view.z; let best = null, bd = r;
    near(wp, r, (e) => { if (!visible(e) || lkd(e) || !numSlot(e, CINC.pref)) return; const I = info(e); let d = Infinity; if (I.box && G.pointInPoly(wp, I.box)) d = 0; for (const g of I.segs) d = Math.min(d, G.distSeg(wp, g)); if (d < bd) { bd = d; best = e; } });
    return best;
  };
  const put = (e, g = gest) => {
    let sl = numSlot(e, cur ? cur.k : CINC.pref); if (!sl) return false;
    if (cur && sl.x.k !== cur.k) { toast(cur.k === 'n' ? 'Cái này không có số để đánh' : 'Cái này không có chữ cái để đánh'); return false; }
    if (!g.snap) { snapshot(); g.snap = true; stack.push({ cur0: cur && { ...cur } }); }
    if (!cur) cur = { k: sl.x.k, t: sl.x.t };
    replaceEnt(e, numEdit(e, cur.k, () => cur.t)); g.ids.push(e.id);
    cur = { k: cur.k, t: ctrAdd(cur, CINC.step) }; return true;
  };
  const pick = (f) => { field = field === f ? null : f; kpBuf = ''; kpHide = false; if (field && !kpForce) { kpForce = true; forced = true; } if (!field && forced) { kpForce = false; forced = false; } refreshPrompt(); updKeypad(); };
  const T = {
    btn: 'sel', num: true, endKeys: true, ownDbl: true, grips: false, idle: () => !gest,
    kpQuiet: () => true,
    kpLab: () => (field === 'step' ? 'Số bước tăng' : 'Số bắt đầu'),
    prompt: () => [cur ? `Đánh lại số: chạm lần lượt hoặc vuốt qua, cái tiếp theo thành ${cur.t}` : 'Đánh lại số: chạm lần lượt (hoặc vuốt qua) các số theo thứ tự mới, cái đầu giữ số của nó',
      [{ t: cur ? `Tiếp theo ${cur.t}` : 'Gõ số đầu', on: field === 'start', f: () => pick('start') }, { t: `Bước ${sgn(CINC.step)}`, on: field === 'step', f: () => pick('step') }, finishBtn(() => setTool('sel'))]],
    // chạm: đánh cái được chạm; vuốt (kéo quá 9px): đánh lần lượt các cái nét vuốt đi qua
    down(sp) { gest = { ids: [], snap: false, sp, e0: hitN(sp), sw: false }; hov = null; redraw(); },
    move(sp, ev) {
      if (!gest) { const e = hitN(sp); if (e !== hov) { hov = e; redraw(); } return; }
      if (!gest.sw) { if (Math.hypot(sp[0] - gest.sp[0], sp[1] - gest.sp[1]) <= (ev && ev.pointerType === 'touch' ? 9 : 5)) return; gest.sw = true; if (gest.e0) put(gest.e0); }
      const e = hitN(sp); if (e && !gest.ids.includes(e.id)) put(e); refreshPrompt(); redraw();
    },
    up() {
      const g = gest; gest = null; if (!g) return;
      if (!g.sw) { if (!g.e0) { setTool('sel'); return; } put(byId(g.e0.id) || g.e0, g); } // chạm chỗ trống là xong
      if (g.snap) afterChange(); refreshPrompt(); redraw();
    },
    cancelPress() { const g = gest; gest = null; if (g && g.snap) { cur = stack.pop().cur0; doc = JSON.parse(hist.pop()); cache = new WeakMap(); afterChange(); refreshPrompt(); } redraw(); }, // 2 ngón (thu phóng) thì bỏ nét vuốt dở
    number(str) {
      if (field === 'step') { const v = Math.round(Number(str)); if (!v) return false; CINC.step = v; saveCinc(); }
      else { if (!/^\d+$/.test(str)) return false; cur = { k: 'n', t: str }; }
      if (forced) { kpForce = false; forced = false; } field = null; refreshPrompt(); updKeypad(); return true;
    },
    undoStep() {
      if (!stack.length || !hist.length) return false;
      cur = stack.pop().cur0; fut.push(JSON.stringify(doc)); doc = JSON.parse(hist.pop()); cache = new WeakMap(); afterChange(); refreshPrompt(); return true;
    },
    cancel() { setTool('sel'); },
    end() { if (forced) { kpForce = false; forced = false; } hov = null; },
    draw(c) {
      if (hov && !gest && cur) { const n = numEdit(hov, cur.k, () => cur.t), b = info(hov).bb, s = toS([b[2], b[3]]); if (n !== hov) label(c, s[0] + 30, s[1] - 14, `→ ${numShow(n)}`); }
      if (hov) { const b = info(hov).bb, a = toS([b[0], b[3]]), z = toS([b[2], b[1]]); c.save(); c.strokeStyle = C_SNAP(); c.setLineDash([4, 3]); c.strokeRect(a[0] - 4, a[1] - 4, z[0] - a[0] + 8, z[1] - a[1] + 8); c.restore(); }
    },
  };
  return T;
}
function tagNext(k) {
  let last = null; for (const e of doc.ents) if (e.t === 'blk' && e.k === k) last = e;
  const parts = String(last ? (last.s != null ? last.s : KH_DEF[k]) : KH_DEF[k] || '').split('|');
  if (last) parts[0] = tagInc(parts[0]);
  return parts.join('|');
}
// Nhân bản ký hiệu có số tự đánh (Nam chốt 13/12/2026): Copy, Move bật Copy (Ctrl), Ctrl kéo hình, Nhân đôi, Mảng, Mirror / Xoay giữ bản gốc
// thì bản mới tự lấy số kế tiếp chưa dùng trong bản vẽ (cùng loại ký hiệu), giống thả từ thư viện. Chỉ số trên (ô đầu); mã tờ A.XX giữ nguyên.
// Copy tăng số, Mảng bật Tăng số thì theo bước ae chọn, không đụng. Sau khi nhân bản có nút "Giữ số cũ" trên thông báo (vd cùng mặt cắt cần 2 đầu ký hiệu).
const autoNoK = (e) => !!(e && e.t === 'blk' && NUM_KH.test(e.k) && e.k !== 'mc-bon-huong' && KH_DEF[e.k]);
const no0 = (e) => String(e.s != null ? e.s : KH_DEF[e.k] || '').split('|')[0];
function autoNo(ns) { // ns: các hình mới chưa thêm vào bản vẽ → { out: hình đã đánh số, chg: [{ n, old }] }
  const used = new Map(), U = (k) => { if (!used.has(k)) used.set(k, new Set(doc.ents.filter((e) => e.t === 'blk' && e.k === k).map(no0))); return used.get(k); };
  const chg = [];
  const out = ns.map((n) => {
    if (!autoNoK(n)) return n;
    const parts = String(n.s != null ? n.s : KH_DEF[n.k]).split('|'), u = U(n.k); let v = parts[0];
    if (!u.has(v) || !ctrIn(v)) { u.add(v); return n; }
    for (let i = 0; i < 5000 && u.has(v); i++) v = tagInc(v);
    u.add(v); parts[0] = v; const m = { ...n, s: parts.join('|') }; chg.push({ n: m, old: n.s }); return m;
  });
  return { out, chg };
}
function keepNoToast(chg, msg) { // thông báo kèm nút "Giữ số cũ": trả các bản mới về số của bản gốc
  if (!chg.length) { if (msg) toast(msg); return; }
  const nos = chg.map((c) => no0(c.n)), lst = nos.length > 3 ? `${nos.slice(0, 3).join(', ')}…` : nos.join(', ');
  toastAct(`${msg ? msg + ', ký' : 'Ký'} hiệu tự đánh số ${lst}`, 'Giữ số cũ', () => {
    let n = 0;
    for (const c of chg) { const e = byId(c.n.id); if (!e || e.s !== c.n.s) continue; const r = { ...e }; if (c.old == null) delete r.s; else r.s = c.old; replaceEnt(e, r); n++; }
    if (n) { afterChange(); redraw(); toast(`Đã giữ số cũ cho ${n} ký hiệu`); }
  });
}
function thumb(it) {
  const cv = document.createElement('canvas'), S = 50, dpr = Math.min(2, devicePixelRatio || 1); cv.width = cv.height = S * dpr; cv.style.width = cv.style.height = S + 'px';
  const e = it.ann ? { t: 'blk', k: it.k, p: [0, 0], a: 0, u: 10, th: 25, ...(it.k === 'cote' ? { s: '±0.000' } : {}) } : { t: 'blk', k: it.k, p: [0, 0], a: 0, w: it.w, d: it.d };
  const kids = blkKids(e); const bb = [Infinity, Infinity, -Infinity, -Infinity];
  for (const k of kids) { const b = info(k).bb; bb[0] = Math.min(bb[0], b[0]); bb[1] = Math.min(bb[1], b[1]); bb[2] = Math.max(bb[2], b[2]); bb[3] = Math.max(bb[3], b[3]); }
  const k = (S - 10) / Math.max(bb[2] - bb[0], bb[3] - bb[1], 1), cx = (bb[0] + bb[2]) / 2, cy = (bb[1] + bb[3]) / 2;
  const V = { k, T: (p) => [S / 2 + (p[0] - cx) * k, S / 2 - (p[1] - cy) * k] };
  const c = cv.getContext('2d'); c.scale(dpr, dpr); c.lineCap = c.lineJoin = 'round';
  for (const kk of kids) { const { lt, ...q } = kk; void lt; drawEnt(c, V, q, { color: '#3b3355', lwpx: 1 }); } // hình nhỏ: bỏ nét đứt cho dễ nhìn
  return cv;
}
let libCat = 0;
const LIB_SHORT = { 'Phòng ngủ': 'Ngủ', 'Phòng khách': 'Khách', 'Vệ sinh – giặt': 'WC', 'Trang trí': 'Decor', 'Ký hiệu': '' }; // tên ngắn cho chip nhóm trên điện thoại
function renderLib() {
  const tabs = $('libTabs'), grid = $('libGrid'); tabs.innerHTML = ''; grid.innerHTML = '';
  for (const k of Object.keys(USERLIB)) userItem(k, USERLIB[k]);
  const CAT = [...LIB, { cat: 'Của tôi', items: Object.keys(USERLIB).map((k) => [k]) }]; if (libCat >= CAT.length) libCat = 0;
  if (!tabs._drag) { // kéo chuột / lăn chuột để lướt dãy nhóm
    tabs._drag = 1; let d = null;
    tabs.addEventListener('pointerdown', (ev) => { if (ev.pointerType !== 'mouse') return; d = { x: ev.clientX, s: tabs.scrollLeft, moved: false }; });
    addEventListener('pointermove', (ev) => { if (!d) return; const dx = ev.clientX - d.x; if (Math.abs(dx) > 4) d.moved = true; if (d.moved) tabs.scrollLeft = d.s - dx; });
    addEventListener('pointerup', () => { if (d && d.moved) { tabs._skip = true; setTimeout(() => { tabs._skip = false; }, 0); } d = null; });
    tabs.addEventListener('click', (ev) => { if (tabs._skip) { ev.stopPropagation(); ev.preventDefault(); } }, true);
    tabs.addEventListener('wheel', (ev) => { if (Math.abs(ev.deltaY) > Math.abs(ev.deltaX)) { tabs.scrollLeft += ev.deltaY; ev.preventDefault(); } }, { passive: false });
  }
  CAT.forEach((g, i) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = g.cat; const sh = LIB_SHORT[g.cat]; if (sh !== undefined) { b.dataset.s = sh; b.setAttribute('aria-label', g.cat); } b.className = i === libCat ? 'on' : ''; b.onclick = () => { libCat = i; renderLib(); }; tabs.appendChild(b); });
  if (!CAT[libCat].items.length) { const n = document.createElement('p'); n.className = 'lib-empty'; n.textContent = 'Chưa có block nào. Chọn các nét rồi bấm "Tạo block" ở thanh dưới để lưu vào đây.'; grid.appendChild(n); }
  let loai = null;
  for (const [k] of CAT[libCat].items) {
    const it = ITEM[k];
    if (it.loai && it.loai !== loai) { loai = it.loai; const h = document.createElement('div'); h.className = 'lib-sub'; h.textContent = loai; grid.appendChild(h); } // tiêu đề loại: món cùng loại liền nhau
    const b = document.createElement('button'); b.type = 'button'; b.className = 'lib-it'; b.title = it.name;
    b.append(thumb(it)); const n = document.createElement('span'); n.textContent = it.name; b.append(n);
    if (!it.ann) { const z = document.createElement('i'); z.textContent = `${it.w}×${it.d}`; b.append(z); }
    b.onclick = () => { closePops(); setTool(k === 'bang-tk' ? 'tkb' : k === 'cote' ? 'level' : k === 'ct-khung' ? 'callout' : k === 'dam-may' ? 'cloud' : k === 'huong-doc' ? 'slope' : k === 'thang' || k === 'tam-cap' ? 'stair' : 'place', { k }); }; // cote cao độ: vào lệnh cao độ tự đọc số
    if (it.user) { const x = document.createElement('b'); x.className = 'lib-x'; x.textContent = '×'; x.title = 'Xoá khỏi thư viện'; x.onclick = (ev) => { ev.stopPropagation(); delete USERLIB[k]; saveUserLib(); renderLib(); toast('Đã xoá khỏi thư viện (bản vẽ vẫn giữ)'); }; b.append(x); }
    grid.appendChild(b);
  }
}

// ---------- leader: chữ + mũi tên ----------
function leaderTool() {
  let tip = null, elb = null, cur = null;
  const H = () => SET.txt * SET.sc;
  /* chân leader: tự do, hít về ngang/dọc khi lệch dưới 4° */
  const leg = (sp) => { const r = snapAt(sp, null, null); let p = r.p; if (r.k) return { p, r }; const v = sub(p, tip), t = ang(v), q = Math.round(t / (Math.PI / 2)) * (Math.PI / 2); if (Math.abs(t - q) < 4 * Math.PI / 180) p = add(tip, mul(dir(q), len(v))); return { p, r: { p } }; };
  /* vai: luôn nằm ngang từ khuỷu */
  const sh = (sp) => { const w = toW(sp); let dx = w[0] - elb[0]; if (Math.abs(dx) < H() * 0.8) dx = (dx < 0 ? -1 : 1) * H() * 2; return [elb[0] + dx, elb[1]]; };
  const mk = (en, s) => { const h = H(), right = en[0] >= elb[0]; return { t: 'text', s, h, a: 0, at: right ? 'tl' : 'tr', p: [en[0] + (right ? 1 : -1) * h * 0.4, en[1] + h * 0.65], ld: [tip, elb, en] }; }; /* vai nằm giữa dòng chữ đầu */
  const T = {
    btn: 'leader', idle: () => !tip,
    get base() { return elb || tip; },
    prompt: () => [!tip ? 'Leader: chạm điểm mũi tên chỉ vào. Chạm đúp = ghi chữ thường' : !elb ? 'Chạm điểm gãy của chân leader' : 'Chạm điểm cuối vai ngang, rồi gõ chữ', []],
    down() {},
    move(sp) { if (!tip) { snapRes = snapAt(sp); cur = snapRes.p; } else if (!elb) { const l = leg(sp); snapRes = l.r.k ? l.r : null; cur = l.p; } else { snapRes = null; cur = sh(sp); } redraw(); },
    ownDbl: true,
    up(sp) {
      const now = performance.now();
      if (tip && !elb && T.t0 && now - T.t0 < 400 && Math.hypot(sp[0] - T.sp0[0], sp[1] - T.sp0[1]) < 18) { // chạm đúp = ghi chữ thường tại đó
        const p = tip; tip = null; T.t0 = 0; refreshPrompt(); redraw();
        askText(toS(p), '', (s, st) => { if (s.trim()) { snapshot(); const e = addEnt(newText(p, s, H(), st), 'text'); sel = new Set([e.id]); if (st.fr) txFrameAdd([e]); afterChange(); } setTool('sel'); }, TXT_ST, true);
        return;
      }
      if (!tip) { tip = snapAt(sp).p; T.t0 = now; T.sp0 = sp; refreshPrompt(); redraw(); return; }
      if (!elb) { const p = leg(sp).p; if (dist(p, tip) < 1e-6) return; elb = p; refreshPrompt(); redraw(); return; }
      const en = sh(sp);
      askText(toS(en), '', (s, st) => { if (s.trim()) { snapshot(); const e = addEnt(fmtSet(mk(en, s), st), 'text'); afterChange(); sel = new Set([e.id]); } tip = elb = null; setTool('sel'); }, TXT_ST);
    },
    undoStep() { if (elb) elb = null; else if (tip) tip = null; else return false; refreshPrompt(); return true; },
    cancel() { tip = elb = null; refreshPrompt(); },
    draw(c, V) {
      if (!tip || !cur) return;
      const e = elb ? mk(cur, ' ') : { h: H(), ld: [tip, cur, cur] };
      if (dist(e.ld[0], e.ld[1]) < 1e-6) return;
      drawLeader(c, V, e, C_PRE(), 1.3);
    },
  };
  return T;
}
// nói thay gõ (Web Speech API, tiếng Việt); máy nào không hỗ trợ thì ẩn nút
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
let micRec = null;
function micStop() { if (micRec) { try { micRec.stop(); } catch { /* */ } micRec = null; } $('tMic').classList.remove('on'); }
function micToggle() {
  if (micRec) { micStop(); return; }
  const ta = $('tArea'), base = !ta.value ? '' : /\n$/.test(ta.value) ? ta.value : ta.value.replace(/[ \t]*$/, ' '); let fin = '';
  const r = new SR(); r.lang = 'vi-VN'; r.interimResults = true; r.continuous = true;
  r.onresult = (ev) => { let tmp = ''; for (let i = ev.resultIndex; i < ev.results.length; i++) { const t = ev.results[i][0].transcript; if (ev.results[i].isFinal) fin += t; else tmp += t; } ta.value = base + (fin + tmp).replace(/\s+/g, ' ').trimStart(); taFit(); }; // giữ nguyên các dòng đã gõ
  r.onerror = (ev) => { toast(ev.error === 'not-allowed' ? 'Chưa cho phép dùng micro' : 'Micro lỗi: ' + ev.error); micStop(); };
  r.onend = () => { if (micRec === r) micStop(); };
  try { r.start(); micRec = r; $('tMic').classList.add('on'); } catch { toast('Không bật được micro'); }
}
if (SR) { $('tMic').hidden = false; $('tMic').addEventListener('pointerdown', (ev) => { ev.preventDefault(); ev.stopPropagation(); micToggle(); }); }
/* ô gõ chữ nhiều dòng: Enter (cả phím Return của bàn phím ảo) là xuống dòng.
   Chốt chữ: nút Xong, bấm ra ngoài ô, Ctrl/Cmd+Enter, Esc hoặc Tab. Ctrl+Z sau khi chốt là bỏ. */
// ô gõ chữ (Nam chốt 14/12/2026): hiện vừa đủ một dòng, gõ dài thì ô rộng dần tới giới hạn rồi tự xuống hàng trong ô, cao dần theo số dòng
function taFit() { const ta = $('tArea'), box = $('tinput'), big = !$('tB').hidden, two = big && W < 560; box.classList.toggle('hai', two);
  if (two) { const bw = [...box.querySelectorAll('button')].reduce((s, b) => s + (b.hidden ? 0 : b.offsetWidth + 6), -2), tw = Math.min(Math.max(bw, measureTa(ta.value) + 28), W - 28); ta.style.width = tw + 'px'; box.style.width = tw + 12 + 'px'; }
  else { const room = Math.min(380, W - (big ? 222 + ($('tFr').hidden ? 38 : 76) : 150)); ta.style.width = Math.min(Math.max(Math.min(220, room), measureTa(ta.value || ta.placeholder) + 28), room) + 'px'; box.style.width = ''; }
  ta.style.height = 'auto'; ta.style.height = Math.min(ta.scrollHeight + 2, innerHeight * 0.4) + 'px'; // đo cao sau khi đã đặt rộng, cho đúng số dòng
  if (!box.hidden) { const l = parseFloat(box.style.left) || 8; box.style.left = Math.max(8, Math.min(l, innerWidth - box.offsetWidth - 8)) + 'px'; } }
function measureTa(v) { cx.save(); cx.font = ($('tArea').style.fontStyle === 'italic' ? 'italic ' : '') + ($('tArea').style.fontWeight === '700' ? '700 ' : '') + '16px "Be Vietnam Pro", Arial'; const w = Math.max(0, ...v.split('\n').map((l) => cx.measureText(l).width)); cx.restore(); return w; }
// frOk: chữ mới gõ được bật khung bo góc ngay từ đầu (nút Khung), khỏi chọn chữ rồi mới thêm khung
// chạm đúp sửa chữ: e là chữ, hoặc khung bo góc của chữ (cùng nhóm). Lần chạm trước phải trúng chính nó hoặc cùng nhóm
function dblTx(e, lastId, wp) {
  if (!e || lkd(e) || lastId == null) return null;
  const same = (o) => o && (o.id === lastId || (o.gid && byId(lastId) && byId(lastId).gid === o.gid));
  if (e.t === 'text') return same(e) ? e : null;
  if (e.t === 'rect' && e.tfr && e.gid && same(e)) { let best = null, bd = Infinity; for (const o of doc.ents) if (o.t === 'text' && o.gid === e.gid && visible(o)) { const b = info(o).bb, d = Math.hypot((b[0] + b[2]) / 2 - wp[0], (b[1] + b[3]) / 2 - wp[1]); if (d < bd) { bd = d; best = o; } } return best; }
  return null;
}
let askOff = null; // gỡ ô chữ đang mở
function askText(sp, init, done, st0, frOk) {
  const box = $('tinput'), ta = $('tArea'), st = st0 ? { ...st0 } : null, BT = [['tB', 'b'], ['tI', 'i'], ['tU', 'u'], ['tFr', 'fr']];
  if (st && !frOk) delete st.fr;
  const paint = () => { for (const [id, k] of BT) { $(id).hidden = !st || (k === 'fr' && !frOk); $(id).classList.toggle('on', !!(st && st[k])); $(id).setAttribute('aria-pressed', !!(st && st[k])); }
    ta.style.fontWeight = st && st.b ? '700' : ''; ta.style.fontStyle = st && st.i ? 'italic' : ''; ta.style.textDecoration = st && st.u ? 'underline' : ''; ta.classList.toggle('khung', !!(st && st.fr)); taFit(); };
  const tog = (k) => (ev) => { ev.preventDefault(); ev.stopPropagation(); st[k] = !st[k]; if (st0 === TXT_ST) { TXT_ST[k] = st[k]; saveTxtSt(); } paint(); ta.focus(); };
  paint();
  if (askOff) askOff(); // ô chữ cũ còn mở (gọi chồng): gỡ hẳn ô cũ, không để sót bộ bắt chạm
  box.hidden = false; ta.value = init; taFit(); ta.oninput = taFit;
  box.style.left = Math.min(Math.max(8, sp[0] - 20), W - 300) + 'px'; taFit(); box.style.top = Math.max(70, Math.min(sp[1] - 60, H - box.offsetHeight - 8)) + 'px';
  const foc = () => { if (box.hidden) return; ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); };
  foc(); setTimeout(foc, 30); // gọi ngay trong cú chạm thì iPhone, iPad mới bật bàn phím
  // bấm ra ngoài ô chữ = Xong (cú bấm đó chỉ để chốt chữ, không vẽ thêm).
  // Chỉ nuốt đúng cú nhả của ngón đó; iOS hay huỷ cú chạm (pointercancel) khi bàn phím đóng, lúc đó gỡ luôn,
  // không thì cú chạm sau bị nuốt mất nhả, app tưởng còn 1 ngón đè và kẹt mọi thao tác (lỗi 14/12/2026)
  const out = (ev) => { if (box.hidden) { off(); return; } if (box.contains(ev.target)) return; ev.stopPropagation(); ev.preventDefault();
    if (ev.target.tagName === 'CANVAS') { const id = ev.pointerId;
      const eat = (e2) => { if (e2.pointerId !== id) return; if (e2.type === 'pointerup') { e2.stopPropagation(); e2.preventDefault(); } rm(); };
      const rm = () => { document.removeEventListener('pointerup', eat, true); document.removeEventListener('pointercancel', eat, true); clearTimeout(tm); };
      const tm = setTimeout(rm, 1500);
      document.addEventListener('pointerup', eat, true); document.addEventListener('pointercancel', eat, true); }
    ok(); };
  const off = () => { clearTimeout(tOut); document.removeEventListener('pointerdown', out, true); $('tOk').onclick = null; ta.onkeydown = null; ta.oninput = null; for (const [id] of BT) $(id).onpointerdown = null; if (askOff === off) askOff = null; };
  askOff = off;
  // bỏ dòng trống và dấu cách thừa ở cuối, giữ các dòng ở giữa
  const ok = () => { if (box.hidden) { off(); return; } micStop(); box.hidden = true; ta.blur(); off(); done(ta.value.replace(/\r/g, '').replace(/[ \t]+$/gm, '').replace(/\s+$/, ''), st || {}); };
  $('tOk').onclick = ok; if (st) for (const [id, k] of BT) $(id).onpointerdown = tog(k);
  const tOut = setTimeout(() => document.addEventListener('pointerdown', out, true), 0);
  ta.onkeydown = (ev) => {
    if (ev.isComposing || ev.keyCode === 229) { ev.stopPropagation(); return; } // đang gõ dấu tiếng Việt
    if ((ev.key === 'Enter' && (ev.ctrlKey || ev.metaKey)) || ev.key === 'Escape' || ev.key === 'Tab') { ev.preventDefault(); ok(); }
    else if (st && (ev.ctrlKey || ev.metaKey) && /^[bui]$/i.test(ev.key)) { tog(ev.key.toLowerCase())(ev); return; } // Ctrl+B đậm, Ctrl+I nghiêng, Ctrl+U gạch chân
    ev.stopPropagation(); // Enter thường để trình duyệt tự xuống dòng
  };
}
// ký hiệu nhiều chữ (e.s = "A|A.XX"): chạm đúp gần chữ nào thì chỉ sửa chữ đó
function editText(e, wp) {
  if (e.t === 'blk' && KH_DEF[e.k] && wp) {
    const parts = String(e.s != null ? e.s : KH_DEF[e.k]).split('|'), dp = KH_DEF[e.k].split('|'); while (parts.length < dp.length) parts.push(dp[parts.length]);
    if (parts.length > 1) {
      let best = null, bd = Infinity; for (const k of info(e).kids) if (k.t === 'text') { const d = Math.hypot(k.p[0] - wp[0], k.p[1] - wp[1]); if (d < bd && parts.includes(k.s)) { bd = d; best = k; } }
      if (best) { const i = parts.indexOf(best.s); askText(toS(best.p), parts[i], (v) => { if (!v.trim() || v === parts[i]) return; parts[i] = v.replace(/\|/g, '/').replace(/\s*\n\s*/g, ' '); snapshot(); replaceEnt(e, { ...e, s: parts.join('|') }); afterChange(); }); return; }
    }
  }
  if (isBub(e)) { // bóng số trục: gõ số riêng (1a, 2'…) thì giữ số đó, xoá trắng là về tự đánh số
    const L = byId(e.gb.id); if (!isGridL(L)) return;
    askText(toS(e.p), e.s || '', (v) => {
      const s = v.replace(/\s+/g, ' ').trim(); if (s === (L.gr.s || '') || (!L.gr.s && s === e.s)) return;
      const { s: _o, ...gr } = L.gr; void _o; snapshot(); replaceEnt(L, { ...L, gr: s ? { ...gr, s } : gr }); afterChange();
      toast(s ? `Trục này giữ số ${s}, các trục khác vẫn tự đánh số` : 'Trục này về tự đánh số');
    }); return;
  }
  if (isCote(e) && e.lv) { // cote tự đọc số: sửa mốc là đổi cao độ mốc (mọi cote theo mốc đổi theo); sửa cote thường là thôi tự đọc, ghi số gõ tay
    askText(toS(e.p), e.s || '', (v) => {
      const t = v.replace(/\n+/g, ' ').trim(); if (!t || t === e.s) return;
      if (e.lv.m) { const x = parseLv(t); if (x == null) { toast('Mốc cao độ phải là số, ví dụ 0 hoặc 3.3'); return; } snapshot(); replaceEnt(e, { ...e, lv: { m: 1, v: x } }); afterChange(); toast(`Mốc đổi thành ${fmtLv(x)}, các cao độ theo mốc này tự tính lại`); return; }
      const x = parseLv(t); const { lv, ...rest } = e; void lv; snapshot(); replaceEnt(e, { ...rest, s: x != null ? fmtLv(x) : t }); afterChange(); toast('Cao độ này thôi tự đọc số, giữ số vừa gõ');
    }); return;
  }
  if (e.t === 'text' && e.ar) { askText(toS(e.p), e.ar.n || '', (v) => { const n = v.replace(/\s*\n\s*/g, ' ').trim(); if (n === (e.ar.n || '')) return; snapshot(); const ar = { ...e.ar, n }; replaceEnt(e, { ...e, ar, s: arText(ar) }); afterChange(); }); return; }
  const s = toS(e.t === 'text' ? textBox(e)[3] : e.p); askText(s, e.s || (e.t === 'blk' ? (KH_DEF[e.k] || '±0.000') : ''), (v, st) => {
    if (!v.trim()) return;
    if (e.t !== 'text') { if (v !== e.s) { snapshot(); replaceEnt(e, { ...e, s: v.replace(/\n+/g, ' ') }); afterChange(); } return; }
    if (v === e.s && !!st.b === !!e.b && !!st.u === !!e.u && !!st.i === !!e.i) return;
    snapshot(); replaceEnt(e, fmtSet(keepTop(e, { ...e, s: v }), st)); afterChange(); }, e.t === 'text' ? { b: !!e.b, u: !!e.u, i: !!e.i } : null); }

// ---------- dim ----------
/* đường gióng dọc theo đường dim, hồng tím, đứt */
function dimGuide(c, d) { const u = dir(d.an || 0), a = toS(add(d.q, mul(u, -1e6))), b = toS(add(d.q, mul(u, 1e6))); c.save(); c.strokeStyle = C_GUIDE(); c.lineWidth = 1; c.setLineDash([4, 5]); c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); c.stroke(); c.restore(); }
function dimOffsetSnap(d, q) {
  // ưu tiên: thẳng hàng dim khác > cách dim khác 1 khoảng đẹp (3mm giấy) > nấc cách vật (10cm một)
  const u = dir(d.an || 0), n = perp(u), S = d.sc || SET.sc;
  const s1 = dot(sub(d.p1, q), n), s2 = dot(sub(d.p2, q), n);
  const ref = Math.abs(s1) < Math.abs(s2) ? d.p1 : d.p2; // điểm gần đường dim nhất
  let off = dot(sub(q, ref), n);
  const tol = tolPx() / view.z, gap = dimRow(S).rg; let snapped = null, best = tol; // hàng sau cách hàng trước theo kiểu dim (280 ở 1/50)
  for (const o of doc.ents) {
    if (o.t !== 'dim' || o.k || o === d || Math.abs(Math.sin((o.an || 0) - (d.an || 0))) > 1e-6) continue;
    const c = dot(sub(o.q, ref), n);
    for (const [v, k] of [[c, 'line'], [c + gap, 'stack'], [c - gap, 'stack']]) { const dd = Math.abs(v - off) - (k === 'line' ? 0.5 * tol : 0); if (dd < best && Math.abs(v) > 1e-6) { best = dd; snapped = k; off = v; } }
  }
  if (!snapped) { const r1 = dimRow(S).r1; if (Math.abs(Math.abs(off) - r1) < tol) { off = Math.sign(off || 1) * r1; snapped = 'row1'; } } // hàng đầu cách vật theo kiểu dim (500 ở 1/50)
  if (!snapped && SET.step > 0) { const st = SET.step; let r = Math.round(off / st) * st; if (r === 0) r = Math.sign(off || 1) * st; off = r; snapped = 'step'; }
  return { q: add(ref, mul(n, off)), off: Math.abs(off), snapped };
}
// tuỳ chọn lệnh Dim (nhớ lần trước): edge = chạm khúc giữa cạnh là dim cả cạnh (tắt thì lấy điểm trên mặt cạnh),
// lp = chế độ Lòng phòng (chạm 1 điểm trong phòng ra dim thông thuỷ), lpd = phương: 'hv' cả 2, 'h' ngang, 'v' đứng
const DL = Object.assign({ edge: true, lp: false, lpd: 'hv' }, JSON.parse(LS.getItem('sadcu-dim') || '{}'));
const saveDL = () => LS.setItem('sadcu-dim', JSON.stringify(DL));
// nét chặn tia đo lòng phòng: cạnh tường (cả tường hatch không viền, vách TC), cột, lỗ cửa; bỏ đường nối ẩn trong tường
function lpSegs(bb) {
  const out = [];
  for (const e of doc.ents) {
    if (!visible(e) || e.t === 'dim' || e.t === 'text') continue;
    let segs = null;
    if (doorBase(e)) { const h = doorHole(e); if (h) segs = G.segsOf(h); }
    else if (isWallE(e) || isCol(e)) segs = info(e).segs;
    if (!segs || !bbHit(info(e).bb, bb, 1)) continue;
    for (const g of segs) if (!g.tw) out.push(g);
  }
  return out;
}
// từ điểm p bắn tia theo d và -d tới mặt tường gần nhất: trả về [điểm phía -d, điểm phía d] hoặc null
function lpPair(p, d, segs) {
  const far = 1e6, hit = (v) => { const F = { k: 'L', a: p, b: add(p, mul(v, far)) }; let best = null, bt = Infinity; for (const g of segs) for (const x of G.intersect(F, g)) { const t = dot(sub(x, p), v); if (t > 0.5 && t < bt) { bt = t; best = x; } } return best; };
  const a = hit(mul(d, -1)), b = hit(d); return a && b ? [a, b] : null;
}
function dimTool() {
  let pressing = false, p1 = null, p2 = null, cur = null, down = null, mode = 'auto', chain = true, last = null, eseg = null; // eseg: cạnh vừa chạm (đang chờ đặt dim cả cạnh)
  const autoAn = (a, b, q) => {
    if (mode === 'h') return 0; if (mode === 'v') return Math.PI / 2; if (mode === 'al') return ang(sub(b, a));
    const dx = Math.abs(b[0] - a[0]), dy = Math.abs(b[1] - a[1]);
    if (dy < 1e-6) return 0; if (dx < 1e-6) return Math.PI / 2;
    const x0 = Math.min(a[0], b[0]), x1 = Math.max(a[0], b[0]), y0 = Math.min(a[1], b[1]), y1 = Math.max(a[1], b[1]);
    if (q[1] > y1 || q[1] < y0) return (q[0] > x1 || q[0] < x0) ? ang(sub(b, a)) : 0;
    if (q[0] > x1 || q[0] < x0) return Math.PI / 2;
    return ang(sub(b, a));
  };
  const realSnap = (s) => !!(s && s.k && s.k !== 'trk' && s.k !== 'nea');
  // chạm vào cạnh (Nam chốt 14/12/2026: chạm cạnh trên mọi thứ là dim cả cạnh, nét, polyline, chữ nhật, cạnh block, tường…):
  // chỉ khi chạm sát đầu cạnh (góc) mới lấy điểm góc để đo tự do 2 điểm; trung điểm, tâm hình nhỏ không giành cạnh nữa
  const edgeOrEnd = (sp) => {
    const h = edgeHit(sp); if (!h) return null; const seg = h.seg;
    const a = toS(seg[0]), b = toS(seg[1]), L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const da = Math.hypot(sp[0] - a[0], sp[1] - a[1]), db = Math.hypot(sp[0] - b[0], sp[1] - b[1]);
    if (Math.min(da, db) < Math.min(tolPx(), L * 0.25)) return { end: da < db ? seg[0] : seg[1] };
    const s = snapAt(sp); // góc của nét khác nằm đè lên cạnh này (giao, đầu nét): chạm trúng ngay đó thì lấy điểm
    if (s && s.k && /^(end|int|ins|qua)$/.test(s.k) && G.distSeg(s.p, { k: 'L', a: seg[0], b: seg[1] }) * view.z < 1) { const q = toS(s.p); if (Math.hypot(q[0] - sp[0], q[1] - sp[1]) < tolPx() * 0.5) return { end: s.p }; } // chỉ tính điểm nằm ngay trên cạnh (chỗ tường khác đâm vào), bỏ mấy đầu nét vụn nằm cạnh bên
    return { seg, e: h.e };
  };
  // cạnh gần chỗ chạm: ưu tiên cạnh dài trên màn hình (viền giường, tường) hơn mấy khúc vụn của nét vẽ tay (gối, người) nằm sát bên
  const edgeHit = (sp) => {
    const wp = toW(sp), tol = tolPx(), r = tol / view.z; let best = null, bs = Infinity;
    near(wp, r, (e) => { if (e.t === 'dim' || e.t === 'text') return; for (const g of info(e).segs) {
      if ((g.k !== 'L' && g.k !== 'A') || g.tw) continue; const d = G.distSeg(wp, g) * view.z; if (d >= tol) continue;
      const a = g.k === 'L' ? g.a : g.p, b = g.k === 'L' ? g.b : g.q, Ls = dist(a, b) * view.z, sc = d + (Ls < tol * 2 ? tol : 0);
      if (sc < bs) { bs = sc; best = { seg: [a, b], e }; } } });
    return best;
  };
  // chỗ đặt dim mặc định khi vừa chạm cạnh: ra phía ngoài hình một hàng dim, để thấy dim ngay rồi kéo ra chỗ khác hay chạm Đặt
  const edgeOut = (h) => {
    const [a, b] = h.seg, m = mid(a, b), n = perp(norm(sub(b, a))), bb = h.e ? info(h.e).bb : null;
    const c = bb ? [(bb[0] + bb[2]) / 2, (bb[1] + bb[3]) / 2] : m, sg = dot(sub(m, c), n) < 0 ? -1 : 1;
    return add(m, mul(n, sg * dimRow().r1));
  };
  const pickEdge = (h) => { p1 = h.seg[0]; p2 = h.seg[1]; eseg = h.seg; cur = edgeOut(h); refreshPrompt(); redraw(); };
  const mkDim = (q) => { const an = autoAn(p1, p2, q); const d = { t: 'dim', p1, p2, q, an, sc: SET.sc }; const r = dimOffsetSnap(d, q); d.q = r.q; dimTextOut(d); return { d, r }; };
  const T = {
    btn: 'dim', num: true, endKeys: true, idle: () => !p1 && !last,
    kpQuiet: () => true, dynQuiet: true, // Nam chốt 14/12/2026: vào Dim không tự hiện ô Nhập số, bàn phím số (gõ phím thật hay bấm nút bàn phím ở thanh đáy vẫn gõ được) // endKeys: chuột phải / Space / Esc là thoát hẳn lệnh như AutoCAD kpLab: () => p2 ? 'Cách vật (mm)' : 'Dài (mm)',
    get base() { return p2 ? null : p1; },
    prompt: () => {
      // thanh nhắc gọn (Nam chốt 14/12/2026): ngoài mặt chỉ để vài chip hay dùng, còn lại gom vào "Thêm ▾"
      const MODES = { auto: 'Tự động', h: 'Ngang', v: 'Đứng', al: 'Xiên' }, chips = [];
      if (eseg && p1 && p2) chips.push({ t: 'Đặt ✓', go: true, f: () => { if (cur) T.place(mkDim(cur).d); } });
      if (last) chips.push(finishBtn(() => { last = null; refreshPrompt(); redraw(); }));
      if (mode !== 'auto') chips.push({ t: `${MODES[mode]} ✕`, on: true, f: () => { mode = 'auto'; refreshPrompt(); redraw(); } }); // đang ép phương: hiện ra ngoài để biết, chạm là về Tự động
      chips.push({ t: 'Nối tiếp', on: chain, f: () => { chain = !chain; if (!chain) last = null; refreshPrompt(); } });
      chips.push({ t: 'Dãy', f: () => setTool('dimq') });
      const M = (t, f, on) => chips.push({ t, f, on, more: true });
      // Nam chốt 14/12/2026: chỉ 1 hàng chip là đủ. Lòng phòng nằm trong Thêm, đang bật thì mới ra ngoài
      chips.push({ t: DL.lp ? 'Lòng phòng ✕' : 'Lòng phòng', on: DL.lp, more: !DL.lp, f: () => { DL.lp = !DL.lp; saveDL(); p1 = p2 = eseg = null; last = null; toast(DL.lp ? 'Lòng phòng: chạm 1 điểm trong phòng là ra dim thông thuỷ giữa 2 mặt tường' : 'Dim thường'); refreshPrompt(); redraw(); } });
      if (DL.lp) chips.push({ t: { hv: 'Cả 2 phương', h: 'Chỉ ngang', v: 'Chỉ đứng' }[DL.lpd], f: () => { DL.lpd = { hv: 'h', h: 'v', v: 'hv' }[DL.lpd]; saveDL(); refreshPrompt(); redraw(); } });
      for (const k of ['auto', 'h', 'v', 'al']) if (k !== mode) M(MODES[k], () => { mode = k; refreshPrompt(); redraw(); });
      if (!DL.lp) M('Cả cạnh', () => { DL.edge = !DL.edge; saveDL(); toast(DL.edge ? 'Chạm cạnh là dim cả cạnh' : 'Chạm mặt cạnh là lấy điểm (đo từ mặt tường này sang mặt tường kia)'); refreshPrompt(); }, DL.edge);
      for (const c of dimKindChips('lin')) M(c.t, c.f);
      M('Đo, m²', () => setTool('measure')); M('Cao độ', () => setTool('level')); M('Lưới trục', () => setTool('axis')); M('Gióng', () => setTool('giong'));
      M('Chi tiết', () => setTool('callout')); M('Đám mây', () => setTool('cloud')); M('Hướng, dốc', () => setTool('slope')); M('Đếm block', () => setTool('tkb')); M('Kê lát sàn', () => setTool('lsb'));
      const t = DL.lp ? 'Lòng phòng: chạm một điểm trong phòng' : eseg && p1 && p2 ? 'Kéo ra chỗ đặt dim, chạm Đặt, hoặc gõ khoảng cách' : last ? 'Chạm điểm tiếp để nối tiếp, chạm cạnh là dim cạnh mới' : !p1 ? (DL.edge ? 'Chạm cạnh là dim, hoặc chạm 2 điểm' : 'Chạm điểm đầu (hoặc gõ x,y)') : !p2 ? 'Chạm điểm thứ hai, hoặc gõ dài, @dx,dy' : 'Kéo ra chỗ đặt dim, hoặc gõ khoảng cách';
      return [t, chips];
    },
    down(sp) {
      let s0 = snapAt(sp, T.base), seg = null;
      if (!p1 && !DL.lp) { const h = edgeOrEnd(sp); if (h && h.end) s0 = { p: h.end, k: 'end' }; else if (h && DL.edge) seg = h; }
      down = { sp, s: s0, seg }; pressing = true;
    },
    move(sp, ev) {
      if (DL.lp) { cur = ev && ev.pointerType === 'touch' ? null : toW(sp); snapRes = null; redraw(); return; } // lòng phòng: rê chuột là thấy dim xem trước
      if (p1 && p2) { cur = toW(sp); snapRes = null; } else { snapRes = snapAt(sp, T.base); cur = snapRes.p; }
      redraw();
    },
    up(sp) {
      pressing = false;
      const dragged = down && Math.hypot(sp[0] - down.sp[0], sp[1] - down.sp[1]) > 12;
      if (DL.lp) { T.room(toW(sp)); return; }
      if (!p1 && dragged && down && down.seg) { last = null; p1 = down.seg.seg[0]; p2 = down.seg.seg[1]; const { d } = mkDim(toW(sp)); T.place(d); return; } // nhấn vào cạnh rồi kéo ra thả tay: dim cả cạnh, đặt đường dim ngay chỗ thả (chuột, bút, ngón tay như nhau)
      if (last && !p1) { // nối tiếp: chạm vào điểm bắt được (góc, giao…); chạm khúc giữa một cạnh là dim cạnh mới; chạm chỗ trống là ngắt
        const h = DL.edge && !dragged ? edgeOrEnd(sp) : null;
        if (h && h.seg) { last = null; pickEdge(h); return; }
        let s0 = h && h.end ? { p: h.end, k: 'end' } : snapAt(sp);
        if (!realSnap(s0)) { const h2 = edgeOrEnd(sp); if (h2 && h2.end) s0 = { p: h2.end, k: 'end' }; }
        if (!realSnap(s0)) { last = null; setTool('sel'); return; } // chạm chỗ trống: kết thúc dim, về chọn
        T.chainTo(s0.p); return;
      }
      if (!p1) {
        const h = edgeOrEnd(sp);
        if (!dragged && h && h.seg && DL.edge) { pickEdge(h); return; } // chạm vào cạnh bất kỳ → dim cả cạnh, thấy dim ngay, kéo ra chỗ đặt
        let s = h && h.end ? { p: h.end, k: 'end' } : snapAt(sp);
        if (!dragged && (!s.k || s.k === 'trk' || (s.k === 'nea' && DL.edge))) { setTool('sel'); return; } // chạm chỗ trống (không bắt điểm, không trúng cạnh): thoát về chọn
        if (dragged) { p1 = down.s.p; p2 = s.p; if (dist(p1, p2) < 1e-6) p2 = null; refreshPrompt(); redraw(); return; }
        p1 = s.p; refreshPrompt(); redraw(); return;
      }
      if (!p2) { let s2 = snapAt(sp, p1); if (!realSnap(s2)) { const h = edgeOrEnd(sp); if (h && h.end) s2 = { p: h.end, k: 'end' }; } const p = s2.p; if (dist(p, p1) < 1e-6) return; p2 = p; refreshPrompt(); redraw(); return; }
      if (eseg && !dragged && cur) { const h = edgeHit(sp); if (h && dist(h.seg[0], eseg[0]) + dist(h.seg[1], eseg[1]) < 1e-6) { T.place(mkDim(cur).d); return; } } // chạm lại đúng cạnh đó: đặt ở chỗ đang xem trước
      const { d } = mkDim(toW(sp));
      T.place(d);
    },
    // nối tiếp tới điểm p. Điểm lọt vào giữa dim vừa đặt (đi ngược lại) thì tách dim đó làm 2 cho khỏi chồng số (Nam báo 14/12/2026: số 8940 đè số khác);
    // điểm nằm phía đầu kia thì nối từ đầu kia
    chainTo(p) {
      const u = dir(last.an || 0), t = (x) => dot(x, u), t1 = t(last.p1), t2 = t(last.p2), tp = t(p);
      if (Math.abs(tp - t2) < 1e-6 || Math.abs(tp - t1) < 1e-6) { last = null; p1 = p; refreshPrompt(); redraw(); return; } // điểm không nối tiếp được theo hướng cũ: bắt đầu dim mới từ điểm này
      const mk = (a, b) => { const d = { ...last, p1: a, p2: b }; delete d.id; delete d.to; delete d.ts; return dimTextOut(d); };
      snapshot();
      if ((tp - t1) * (tp - t2) < 0) { const b = mk(p, last.p2); replaceEnt(last, mk(last.p1, p)); last = addEnt(b, 'dim'); }
      else { const fromP1 = Math.sign(tp - t1) !== Math.sign(t2 - t1); last = addEnt(fromP1 ? mk(p, last.p1) : mk(last.p2, p), 'dim'); }
      afterChange(); refreshPrompt(); redraw();
    },
    // Lòng phòng (góp ý issue 149, 13/12/2026): từ chỗ chạm bắn tia ngang, đứng tới 2 mặt tường gần nhất, ra dim thông thuỷ; đường dim đi qua chỗ chạm
    room(p) {
      const R = 1e5, segs = lpSegs([p[0] - R, p[1] - R, p[0] + R, p[1] + R]), ds = [];
      for (const [k, d, an] of [['h', [1, 0], 0], ['v', [0, 1], Math.PI / 2]]) {
        if (!DL.lpd.includes(k)) continue; const pr = lpPair(p, d, segs); if (!pr) continue;
        ds.push({ t: 'dim', p1: pr[0], p2: pr[1], q: [p[0], p[1]], an, sc: SET.sc });
      }
      if (!ds.length) { toast('Chạm vào trong lòng phòng, giữa các mặt tường'); return; }
      snapshot(); for (const d of ds) addEnt(d, 'dim'); afterChange();
      toast(`Lòng phòng: ${ds.map((d) => fmtNum(Math.abs(dot(sub(d.p2, d.p1), dir(d.an))))).join(' × ')}`); refreshPrompt(); redraw();
    },
    place(d) {
      snapshot(); addEnt(d, 'dim'); afterChange();
      last = chain ? d : null; p1 = p2 = eseg = null; cur = null; refreshPrompt(); redraw();
    },
    number(str) {
      if (!p1 && !DL.lp) { // gõ toạ độ điểm đầu x,y (Nam báo issue 149: gõ 2015,8300 không ăn); đang nối tiếp thì là điểm tiếp
        const w = parseVec(str); if (!w || !w.abs || !hasSep(String(str).replace(/^@/, ''))) return false;
        if (last) { const d = dimTextOut({ t: 'dim', p1: last.p2, p2: w.abs, q: last.q, an: last.an, sc: SET.sc }); if (Math.abs(dot(sub(w.abs, last.p2), dir(last.an))) < 1e-6) { last = null; p1 = w.abs; } else { snapshot(); addEnt(d, 'dim'); afterChange(); last = d; } refreshPrompt(); redraw(); return true; }
        p1 = w.abs; refreshPrompt(); redraw(); return true;
      }
      if (p1 && !p2 && hasSep(String(str).replace(/^@/, ''))) { const w = parseVec(String(str).replace(/^@/, '')); if (!w || !w.abs) return false; p2 = add(p1, w.abs); if (dist(p1, p2) < 1e-6) p2 = null; refreshPrompt(); redraw(); return true; } // điểm thứ hai: @dx,dy (hoặc dx,dy) tính từ điểm đầu
      const v = Number(str); if (!isFinite(v)) return false;
      if (p1 && p2 && cur) { const an = autoAn(p1, p2, cur); const u = dir(an), n = perp(u); const sgn = Math.sign(dot(sub(cur, p1), n)) || 1; const ref = sgn * dot(sub(p1, p2), n) > 0 ? p1 : p2; T.place(dimTextOut({ t: 'dim', p1, p2, q: add(ref, mul(n, sgn * v)), an, sc: SET.sc })); return true; }
      if (p1 && !p2 && cur) { p2 = add(p1, mul(norm(sub(cur, p1)), v)); refreshPrompt(); redraw(); return true; }
      return false;
    },
    undoStep() { if (eseg) { p1 = p2 = eseg = null; } else if (p2) { p2 = null; } else if (p1) p1 = null; else if (last) last = null; else return false; refreshPrompt(); return true; },
    cancel() { if (p1 || p2) { p1 = p2 = eseg = null; } else last = null; refreshPrompt(); },
    draw(c, V) {
      if (DL.lp) { if (cur) { const R = 1e5, segs = lpSegs([cur[0] - R, cur[1] - R, cur[0] + R, cur[1] + R]); for (const [k, d, an] of [['h', [1, 0], 0], ['v', [0, 1], Math.PI / 2]]) { if (!DL.lpd.includes(k)) continue; const pr = lpPair(cur, d, segs); if (pr) drawEnt(c, V, { t: 'dim', p1: pr[0], p2: pr[1], q: cur, an, sc: SET.sc }, { color: C_PRE() }); } } return; }
      if (p1 && p2 && cur) { const { d, r } = mkDim(cur); cache.delete(d); drawEnt(c, V, d, { color: C_PRE() }); if (r.snapped) { dimGuide(c, d); const s = toS(d.q); label(c, s[0] + 50, s[1] - 26, dimSnapLab(r), { bg: 'rgba(192,38,211,.92)' }); } }
      else if (p1 && cur && !p2) { c.save(); c.strokeStyle = C_PRE(); c.setLineDash([5, 4]); const a = toS(p1), b = toS(cur); c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); c.stroke(); c.restore(); ghostDim(c, p1, cur, 1); }
      else if (!p1 && pressing && down && down.seg && cur && dist(toS(cur), down.sp) > 12) { p1 = down.seg.seg[0]; p2 = down.seg.seg[1]; const { d } = mkDim(cur); p1 = p2 = null; cache.delete(d); drawEnt(c, V, d, { color: C_PRE() }); } // nhấn cạnh kéo ra: thấy dim cả cạnh
      else if (!p1 && pressing && down && cur && dist(down.s.p, cur) > 1e-6 && !last) { const a0 = down.s.p; c.save(); c.strokeStyle = C_PRE(); c.setLineDash([5, 4]); const a = toS(a0), b = toS(cur); c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); c.stroke(); c.restore(); ghostDim(c, a0, cur, 1); } // đặt bút kéo là thấy nét dim
      else if (last && cur && realSnap(snapRes)) { const d = { t: 'dim', p1: last.p2, p2: cur, q: last.q, an: last.an, sc: SET.sc }; drawEnt(c, V, d, { color: C_PRE() }); }
      for (const p of [p1, p2]) if (p) { const s = toS(p); c.fillStyle = C_PRE(); c.beginPath(); c.arc(s[0], s[1], 4, 0, G.TAU); c.fill(); }
    },
  };
  return T;
}
// ---------- dim nhanh cả dãy (kiểu QDIM, ddQ của YQArch): vuốt một nét cắt qua dãy tường, cửa là ra các hàng dim ----------
// hàng chi tiết (mép tường, lỗ cửa), hàng trục (nét trục, không có thì lấy tâm tường), hàng tổng. Chân dim đặt ở đầu mút, trung điểm của hình để dim liên kết chạy theo
const QD = Object.assign({ ct: true, tr: true, tg: true, gap: 10, tp: false }, JSON.parse(LS.getItem('sadcu-qdim') || '{}'));
// luật dim của EasyPlan (QUY-TAC-DIM.md, Nam chốt 12/12/2026), quy ra mm trên giấy ở 1/50: hàng sau xa thêm 280 (5.6mm), dim trong phòng cách nét tường 200 (4mm), chân 50 (1mm)
const QD_IN = 4, QD_INX = 1; // khoảng hàng ngoài tường lấy theo kiểu dim (dimRow)
const saveQD = () => LS.setItem('sadcu-qdim', JSON.stringify(QD));
const isWallE = (e) => isWallL(e.L) || e.fill === 'wall' || e.L === 'THACH-CAO' || /tuong|tường|wall/i.test(e.L || '');
// vách thạch cao: polyline kín layer THACH-CAO (dim nhanh, gióng, cửa, khoét coi như tường; không gộp với tường gạch)
function isTC(e) { return !!e && e.L === 'THACH-CAO' && isClosedEnt(e); }
const isAxisE = (e) => e.L === 'NET-TRUC' || /truc|trục|axis|grid/i.test(e.L || '');
// các chỗ nét a→b cắt qua: trả về điểm ứng viên cho từng hàng
function qdimHits(a, b) {
  const F = { k: 'L', a, b }, lo = [Math.min(a[0], b[0]), Math.min(a[1], b[1])], hi = [Math.max(a[0], b[0]), Math.max(a[1], b[1])];
  const fb = [lo[0], lo[1], hi[0], hi[1]], wall = [], door = [], axis = [], other = [], walls = [];
  const v = sub(b, a); let an = ang(v); const s15 = Math.sin(15 * Math.PI / 180);
  if (Math.abs(Math.sin(an)) < s15) an = 0; else if (Math.abs(Math.cos(an)) < s15) an = Math.PI / 2; // gần ngang, gần đứng thì dim ngang, đứng; còn lại dim xiên theo nét vuốt
  const u = dir(an), fl = len(v) || 1, fpar = (x) => dot(sub(x, a), v) / fl;
  // chỗ cắt x trên đoạn g: cạnh gần vuông góc với phương đo thì lấy hai đầu cạnh (chọn đầu nào tuỳ phía đặt dim), còn lại lấy đúng chỗ cắt
  const cand = (g, x) => {
    if (g.k === 'L') { const w = sub(g.b, g.a), L = len(w); if (L > 1e-6 && Math.abs(dot(w, u)) / L < 0.0175) return { x, ends: [g.a, g.b] }; }
    return { x, ends: null };
  };
  for (const e of doc.ents) {
    if (!visible(e) || hide.has(e.id) || e.t === 'text' || e.t === 'dim' || isRoomTag(e) || isBub(e) || (BE && e.id === BE.inst.id)) continue;
    if (!bbHit(info(e).bb, fb, 1)) continue;
    if (doorBase(e)) { // cửa, cửa sổ: lấy hai mép lỗ cửa, không lấy cánh, cung mở
      const h = doorHole(e) || (e.w ? { t: 'pl', cl: true, v: (() => { const ux = dir(e.a || 0), uy = perp(ux), P = (x, y) => add(e.p, add(mul(ux, x), mul(uy, y))); const dd = (e.d || 100) / 2; return [P(-e.w / 2, -dd), P(e.w / 2, -dd), P(e.w / 2, dd), P(-e.w / 2, dd)]; })() } : null);
      if (!h) continue; const hs = G.segsOf(h); let hit = false; for (const g of hs) if (G.intersect(F, g).length) { hit = true; break; }
      if (!hit) continue;
      for (const g of [hs[1], hs[3]]) door.push({ ...cand(g, mid(g.a, g.b)), pri: 2 }); // hai cạnh khuôn (mép lỗ cửa)
      continue;
    }
    const W = isWallE(e), A = !W && isAxisE(e), xs = [];
    for (const g of info(e).segs) for (const x of G.intersect(F, g)) { const c = cand(g, x); xs.push(c); (W ? wall : A ? axis : other).push({ ...c, pri: W || A ? 3 : 1 }); }
    if (W && xs.length > 1) walls.push(xs.sort((p, q) => fpar(p.x) - fpar(q.x)));
  }
  return { an, u, n: perp(u), wall, door, axis, other, walls, mid: mid(a, b) };
}
// đặt hàng dim: s là phía đặt (+1, -1 theo pháp tuyến n). Trả về các hàng [{k, pts}] đã chọn chân dim
function qdimRows(H, s) {
  const { u, n } = H, T = (p) => dot(p, u);
  const foot = (c) => c.ends ? (s * dot(c.ends[0], n) >= s * dot(c.ends[1], n) ? c.ends[0] : c.ends[1]) : c.x; // đầu cạnh gần hàng dim: chân dim ngắn, bắt đúng điểm của hình
  const uniq = (arr) => { // gộp các điểm trùng phương đo (lệch dưới 1mm), giữ điểm ưu tiên cao
    const a = arr.map((c) => ({ p: c.p || foot(c), pri: c.pri || 0 })).sort((p, q) => T(p.p) - T(q.p)), out = [];
    for (const c of a) { const l = out[out.length - 1]; if (l && T(c.p) - T(l.p) < 1) { if (c.pri > l.pri) out[out.length - 1] = c; } else out.push(c); }
    return out.map((c) => c.p);
  };
  let det = uniq([...H.wall, ...H.door]); if (det.length < 2) det = uniq([...H.wall, ...H.door, ...H.other, ...H.axis]);
  let tr = uniq(H.axis);
  if (tr.length < 2) { // chưa có nét trục: lấy tâm tường (giữa hai mặt tường liền nhau của cùng một tường, dày 20–600)
    const cs = [];
    for (const xs of H.walls) for (let i = 0; i + 1 < xs.length; i += 2) {
      const f0 = foot(xs[i]), f1 = foot(xs[i + 1]), t = Math.abs(T(f1) - T(f0));
      if (t >= 20 && t <= 600) cs.push({ p: mid(f0, f1), pri: 1 });
    }
    tr = uniq(cs);
  }
  const rows = [], same = (A, B) => A.length === B.length && A.every((p, i) => Math.abs(T(p) - T(B[i])) < 1);
  if (QD.ct && det.length >= 2) rows.push({ k: 'ct', pts: det });
  if (QD.tr && tr.length >= 2 && !rows.some((r) => same(r.pts, tr))) rows.push({ k: 'tr', pts: tr });
  const all = [...det, ...tr].sort((p, q) => T(p) - T(q));
  if (QD.tg && all.length >= 2) { const tg = [all[0], all[all.length - 1]]; if (!rows.some((r) => same(r.pts, tg))) rows.push({ k: 'tg', pts: tg }); }
  return rows;
}
// các dim của mọi hàng. pos: toạ độ theo pháp tuyến n của hàng đầu (gần vật nhất); không có thì tự đặt ra ngoài, cách vật 1 khoảng hàng
// bề dày dãy theo pháp tuyến n (lấy chân dim cả hai phía)
function qdimExt(H) { const ps = [1, -1].flatMap((s) => qdimRows(H, s).flatMap((r) => r.pts)).map((p) => dot(p, H.n)); return ps.length ? [Math.min(...ps), Math.max(...ps)] : null; }
function qdimMake(H, pos, s) {
  const { u, n, an } = H, gap = dimRow().r1, rgap = Math.max(dimRow().rg, (SET.txt || 3.5) * 1.6 * SET.sc); // hàng sau chỉ xa thêm 280 (ở 1/50), chữ to thì giãn cho khỏi đè
  let xl = 0;
  if (QD.tp) { // cạnh bị che (vách trong nhà, hốc lõm): ghi trong phòng, đường dim cách mặt tường 200, chân dim cách tường 50
    const ref = pos != null ? pos : dot(H.mid, n), f = qdimFace(H, ref);
    if (f != null) { const side = Math.sign(ref - f) || 1; pos = f + side * QD_IN * SET.sc; s = -side; xl = (QD_IN - QD_INX) * SET.sc; }
    else { pos = ref; if (!s) s = 1; }
  }
  if (!s) { // tự chọn phía: phía mép dãy gần nét vuốt hơn
    const E = qdimExt(H); if (!E) return { dims: [], rows: [] };
    const m = dot(H.mid, n), up = E[1] - m, dn = m - E[0];
    if (Math.abs(up - dn) > 0.1 * Math.max(Math.abs(up), Math.abs(dn), 1)) s = up < dn ? 1 : -1;
    else { // ngang nhau: đặt ra phía ngoài nhà (phía bản vẽ ít lan ra hơn)
      if (!H.dext) { const ps = doc.ents.filter((e) => visible(e) && e.t !== 'dim' && e.t !== 'text').flatMap((e) => { const b = info(e).bb; return [[b[0], b[1]], [b[2], b[1]], [b[2], b[3]], [b[0], b[3]]]; }).map((p) => dot(p, n)); H.dext = ps.length ? [Math.min(...ps), Math.max(...ps)] : E; }
      s = H.dext[1] - m <= m - H.dext[0] ? 1 : -1;
    }
  }
  let rows = qdimRows(H, s); if (!rows.length) return { dims: [], rows, s };
  if (QD.tp) rows = [rows.find((r) => r.k === 'ct') || rows[0]]; // trong phòng: chỉ hàng chi tiết
  const ext = rows.flatMap((r) => r.pts).map((p) => s * dot(p, n)), edge = Math.max(...ext);
  if (pos == null) pos = s * (edge + gap);
  const dims = [];
  rows.forEach((r, i) => {
    const off = pos + s * i * rgap, row = [];
    for (let j = 1; j < r.pts.length; j++) {
      const p1 = r.pts[j - 1], p2 = r.pts[j]; if (dot(sub(p2, p1), u) < 0.5) continue;
      const d = { t: 'dim', p1: [p1[0], p1[1]], p2: [p2[0], p2[1]], q: add(mul(n, off), mul(u, dot(p1, u))), an, sc: SET.sc };
      if (xl) d.xl = xl;
      else { const x = s * off - edge - (SET.exo ?? 50); if (x > 0) d.xl = x; } // chân dim cách mặt ngoài tường = Chân dim cách vật (Nam chốt: một mục chung), mọi hàng cắt đều
      dimTextOut(d); row.push(d);
    }
    qdimFit(row, u); dims.push(...row);
  });
  return { dims, rows, s, pos };
}
// mặt tường song song hàng dim gần ref nhất (theo pháp tuyến n), nằm trong khoảng dãy: chỗ tựa cho dim trong phòng
function qdimFace(H, ref) {
  const { u, n } = H, ps = qdimRows(H, 1).concat(qdimRows(H, -1)).flatMap((r) => r.pts).map((p) => dot(p, u)); if (!ps.length) return null;
  const lo = Math.min(...ps), hi = Math.max(...ps), lim = 60 * SET.sc; let best = null, bd = lim;
  for (const e of doc.ents) {
    if (!visible(e) || !isClosedEnt(e) || !(isWallE(e) || isCol(e))) continue;
    for (const g of info(e).segs) {
      if (g.k !== 'L') continue; const w = sub(g.b, g.a), L = len(w); if (L < 1 || Math.abs(crs(w, u)) / L > 0.0175) continue;
      const a = dot(g.a, u), b = dot(g.b, u); if (Math.max(a, b) < lo + 1 || Math.min(a, b) > hi - 1) continue;
      const f = dot(g.a, n), d = Math.abs(f - ref); if (d < bd) { bd = d; best = f; }
    }
  }
  return best;
}
// số của đoạn ngắn không đủ chỗ: dịch ra sau cùng hàng, không nhảy hàng, không đè số bên cạnh (luật dim EasyPlan).
// Đoạn đầu hàng ngắn thì số ra ngoài phía đầu, đoạn giữa, đoạn cuối ngắn thì số ra sau mép cuối đoạn; số nào chạm số trước thì đẩy tiếp về sau
function qdimFit(row, u) {
  const S = SET.sc, h = (SET.txt || 3.5) * S, pad = 0.5 * h, vert = SET.tdir === 'scr' && Math.abs(u[1]) > Math.abs(u[0]);
  const it = row.map((d) => { const a = dot(d.p1, u), b = dot(d.p2, u); return { d, a: Math.min(a, b), b: Math.max(a, b), w: vert ? h : measureW(fmtNum(Math.abs(b - a)), h) }; }).sort((x, y) => x.a - y.a);
  let right = -Infinity;
  it.forEach((t, j) => {
    const c = (t.a + t.b) / 2, short = t.w + 2 * pad > t.b - t.a; let c0 = c;
    if (short && it.length > 1 && j === 0) c0 = t.a - pad - t.w / 2;
    else if (short && it.length > 1) c0 = t.b + pad + t.w / 2; // đoạn giữa, đoạn cuối: số ra sau mép cuối đoạn
    if (c0 - t.w / 2 < right + pad) c0 = right + pad + t.w / 2;
    right = c0 + t.w / 2;
    if (Math.abs(c0 - c) > 1e-6) t.d.to = c0 - c; else delete t.d.to;
  });
}
function dimQTool() {
  let st = null, F = null, H = null, cur = null, n = 0;
  const RN = { ct: 'Chi tiết', tr: 'Trục', tg: 'Tổng' };
  const make = () => {
    if (!H) return null;
    if (!cur) return qdimMake(H);
    const E = qdimExt(H); if (!E) return qdimMake(H);
    const c = dot(cur, H.n), s = c >= (E[0] + E[1]) / 2 ? 1 : -1; return qdimMake(H, c, s);
  };
  const setFence = (a, b) => {
    const h = qdimHits(a, b); const r = qdimMake(h);
    if (!r.dims.length) { toast(r.rows && r.rows.length === 0 && (h.wall.length + h.door.length + h.other.length + h.axis.length) ? 'Bật ít nhất một hàng: Chi tiết, Trục, Tổng' : 'Nét vuốt chưa cắt qua tường, cửa nào'); F = H = null; return; }
    F = [a, b]; H = h; cur = null;
  };
  const place = () => {
    const r = make(); if (!r || !r.dims.length) return;
    snapshot(); for (const d of r.dims) addEnt(d, 'dim'); afterChange();
    n += r.dims.length; toast(`Đã dim ${r.rows.length} hàng, ${r.dims.length} dim`);
    F = H = null; cur = null; refreshPrompt(); redraw();
  };
  const tog = (k) => ({ t: RN[k], on: QD[k], f: () => { QD[k] = !QD[k]; if (!QD.ct && !QD.tr && !QD.tg) { QD[k] = true; toast('Phải bật ít nhất một hàng'); } saveQD(); refreshPrompt(); redraw(); } });
  const T = {
    btn: 'dim', endKeys: true, ownDbl: true, grips: false, idle: () => !F, // không bật bàn phím số cho khỏi che bản vẽ: khoảng hàng chọn bằng chip
    prompt: () => {
      const chips = [tog('ct'), tog('tr'), tog('tg'), { t: 'Trong phòng', on: !!QD.tp, f: () => { QD.tp = !QD.tp; saveQD(); toast(QD.tp ? 'Dim trong phòng: cạnh bị che (vách, hốc lõm), cách mặt tường 200, chân 50' : 'Dim ngoài tường như thường'); refreshPrompt(); redraw(); } }, { t: `Hàng đầu ${fmtNum(SET.dr1)}`, f: () => { const L = [300, 400, 500, 600, 800]; SET.dr1 = L[(L.indexOf(SET.dr1) + 1) % L.length] || 500; dimSetHook('dr1'); saveSet(); toast(`Hàng dim đầu cách tường ${fmtNum(SET.dr1)} (ở 1/50), sửa đủ trong Cài đặt → Kiểu dim`); refreshPrompt(); redraw(); } }];
      chips.push({ t: 'Dim', f: () => setTool('dim') });
      if (F) chips.push(finishBtn(place)); else chips.push(finishBtn(() => setTool('sel')));
      return [F ? 'Chạm chỗ đặt hàng dim (hoặc Xong để đặt như xem trước), vuốt lại để đổi nét' : n ? `Đã dim ${n} dim. Vuốt tiếp qua dãy khác, chạm chỗ trống là xong` : (QD.tp ? 'Dim trong phòng: vuốt qua các vách, hốc lõm sát một mặt tường' : 'Dim nhanh: vuốt một nét cắt ngang qua dãy tường, cửa'), chips];
    },
    down(sp) { st = { sp, a: toW(sp), b: null, moved: false }; redraw(); },
    move(sp, ev) {
      if (!st) { if (F && ev && ev.pointerType !== 'touch') { cur = toW(sp); redraw(); } return; }
      if (!st.moved && Math.hypot(sp[0] - st.sp[0], sp[1] - st.sp[1]) < (ev && ev.pointerType === 'touch' ? 12 : 6)) return;
      st.moved = true; st.b = toW(sp); redraw();
    },
    up(sp) {
      const s = st; st = null; if (!s) return;
      if (s.moved && s.b) { setFence(s.a, toW(sp)); refreshPrompt(); redraw(); return; }
      if (F) { cur = toW(sp); place(); return; } // đã có nét: chạm là đặt hàng dim ở đó
      setTool('sel'); // chạm chỗ trống khi chưa vuốt: thoát về chọn
    },
    undoStep() { if (F) { F = H = null; cur = null; refreshPrompt(); return true; } return false; },
    cancelPress() { st = null; redraw(); },
    cancel() { st = null; F = H = null; cur = null; },
    draw(c, V) {
      const fence = st && st.moved && st.b ? [st.a, st.b] : F;
      if (fence) { c.save(); c.strokeStyle = C_GUIDE(); c.lineWidth = 2; c.setLineDash([7, 5]); const a = toS(fence[0]), b = toS(fence[1]); c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); c.stroke(); c.restore(); }
      const h = st && st.moved && st.b ? qdimHits(st.a, st.b) : H; if (!h) return;
      const r = h === H ? make() : qdimMake(h); if (!r) return;
      for (const d of r.dims) drawEnt(c, V, d, { color: C_PRE() });
      c.fillStyle = C_PRE(); for (const row of r.rows) for (const p of row.pts) { const s = toS(p); c.beginPath(); c.arc(s[0], s[1], 3, 0, G.TAU); c.fill(); }
      if (r.rows.length) { const last = r.dims[r.dims.length - 1]; if (last) { const s = toS(last.q); label(c, s[0] + 14, s[1] + 18, r.rows.map((x) => RN[x.k]).join(' · '), { bg: 'rgba(192,38,211,.92)' }); } }
    },
  };
  return T;
}
function hitSeg(sp, withEnt) {
  const wp = toW(sp), r = tolPx() / view.z; let best = null, bd = r, be = null;
  near(wp, r, (e) => { if (e.t === 'dim' || e.t === 'text') return; for (const g of info(e).segs) { if ((g.k !== 'L' && g.k !== 'A') || g.tw) continue; const d = G.distSeg(wp, g); if (d < bd) { bd = d; be = e; best = g.k === 'L' ? [g.a, g.b] : [g.p, g.q]; } } });
  return withEnt && best ? { seg: best, e: be } : best;
}

// nét (thẳng hoặc cung) gần chỗ chạm nhất, bỏ qua dim, chữ. kinds: 'L', 'A', 'C'
function hitG(sp, kinds) {
  const wp = toW(sp), r = tolPx() / view.z; let best = null, bd = r;
  near(wp, r, (e) => { if (e.t === 'dim' || e.t === 'text') return; for (const g of info(e).segs) { if (!kinds.includes(g.k)) continue; const d = G.distSeg(wp, g); if (d < bd) { bd = d; best = g; } } });
  return best;
}
// chip chọn kiểu dim trên thanh nhắc: Thẳng, Góc, R Ø (không thêm nút lên thanh công cụ)
function dimKindChips(now) {
  if (now === 'lin') return [{ t: 'Góc, R', f: () => setTool('dimang') }]; // dim thẳng: một chip cho gọn thanh nhắc trên điện thoại
  const out = [{ t: 'Thẳng', f: () => setTool('dim') }, { t: 'Góc', on: now === 'ang', f: () => now !== 'ang' && setTool('dimang') }];
  if (now === 'ang') out.push({ t: 'R, Ø', f: () => setTool('dimrad') });
  else out.push({ t: 'R', on: !RADDIA, f: () => setRadDia(false) }, { t: 'Ø', on: RADDIA, f: () => setRadDia(true) });
  return out;
}
function drawPickSeg(c, V, g) { // tô nét đã chọn / đang rê tới
  c.save(); c.strokeStyle = C_PRE(); c.lineWidth = 3; c.globalAlpha = 0.7; c.setLineDash([]); c.beginPath(); pathSegs(c, V, [g]); c.stroke(); c.restore();
}
// ---------- dim góc (như DIMANGULAR): chạm 2 nét, hoặc đỉnh + 2 điểm, hoặc chạm cung; rồi chạm chỗ đặt cung ----------
function dimAngTool() {
  let L1 = null, L2 = null, vx = null, pa = null, pb = null, cur = null, down = null, pressing = false, hov = null, fromArc = false;
  // L1, L2: nét thẳng {a, b}; vx: đỉnh góc (cách 3 điểm), pa, pb: điểm trên cạnh 1, 2
  const realSnap = (s) => !!(s && s.k && s.k !== 'trk' && s.k !== 'nea');
  const ready = () => (L1 && L2) || (vx && pa && pb);
  const mk = (q) => L1 && L2 ? { t: 'dim', k: 'ang', p1: L1.a, p2: L1.b, p3: L2.a, p4: L2.b, q, sc: SET.sc } : { t: 'dim', k: 'ang', p1: vx, p2: pa, p3: vx, p4: pb, q, sc: SET.sc, ...(fromArc ? { ka: 1 } : {}) };
  const segOf = (g) => ({ a: [g.a[0], g.a[1]], b: [g.b[0], g.b[1]] });
  const reset = () => { L1 = L2 = vx = pa = pb = null; fromArc = false; };
  const parallel = (A, B) => Math.abs(crs(norm(sub(A.b, A.a)), norm(sub(B.b, B.a)))) < 1e-6;
  const T = {
    btn: 'dim', endKeys: true, idle: () => !L1 && !vx,
    get base() { return vx && !pb ? vx : null; },
    prompt: () => {
      const t = ready() ? 'Chạm chỗ đặt cung (rê sang góc khác là đo góc đó)'
        : L1 ? 'Chạm nét thứ hai' : vx && !pa ? 'Chạm điểm trên cạnh thứ nhất' : vx ? 'Chạm điểm trên cạnh thứ hai'
          : 'Chạm 2 nét, hoặc đỉnh rồi 2 điểm, hoặc chạm cung';
      const chips = dimKindChips('ang');
      if (L1 || vx) chips.push({ t: 'Làm lại', f: () => { reset(); refreshPrompt(); redraw(); } });
      return [t, chips];
    },
    down(sp) { down = { sp }; pressing = true; },
    move(sp) {
      if (ready()) { cur = toW(sp); snapRes = null; }
      else if (vx) { snapRes = snapAt(sp, vx); cur = snapRes.p; }
      else { snapRes = snapAt(sp); cur = snapRes.p; hov = realSnap(snapRes) && snapRes.k !== 'mid' && !L1 ? null : hitG(sp, L1 ? ['L'] : ['L', 'A']); }
      redraw();
    },
    up(sp) {
      pressing = false;
      const dragged = down && Math.hypot(sp[0] - down.sp[0], sp[1] - down.sp[1]) > 12;
      if (ready()) { T.place(mk(toW(sp))); return; }
      if (vx) { const s = snapAt(sp, vx); if (dist(s.p, vx) < 1e-6) return; if (!pa) pa = s.p; else { pb = s.p; if (Math.abs(crs(norm(sub(pa, vx)), norm(sub(pb, vx)))) < 1e-9 && dot(sub(pa, vx), sub(pb, vx)) > 0) { pb = null; toast('Hai cạnh trùng nhau, chạm điểm khác'); } } refreshPrompt(); redraw(); return; }
      if (L1) {
        const g = hitG(sp, ['L']); if (!g) { setTool('sel'); return; }
        const n = segOf(g); if (parallel(L1, n)) { toast('Hai nét song song, không có góc'); return; }
        L2 = n; cur = toW(sp); refreshPrompt(); redraw(); return;
      }
      // bước đầu: chạm đỉnh (bắt điểm) → 3 điểm; chạm khúc giữa nét → 2 nét; chạm cung → góc ở tâm cung
      const s = snapAt(sp);
      if (realSnap(s) && s.k !== 'mid') { vx = s.p; refreshPrompt(); redraw(); return; }
      const g0 = down && dragged ? hitG(down.sp, ['L', 'A']) : null, g = g0 || hitG(sp, ['L', 'A']);
      if (g && g.k === 'A') { fromArc = true; vx = g.c; pa = g.ccw ? g.p : g.q; pb = g.ccw ? g.q : g.p; cur = add(g.c, mul(dir(ang(sub(pa, g.c)) + G.normAng(ang(sub(pb, g.c)) - ang(sub(pa, g.c))) / 2), g.r * 1.2)); refreshPrompt(); redraw(); return; }
      if (g) {
        L1 = segOf(g);
        if (g0) { const g2 = hitG(sp, ['L']); if (g2 && g2 !== g0 && !parallel(L1, segOf(g2))) { L2 = segOf(g2); cur = toW(sp); } } // kéo từ nét này sang nét kia
        refreshPrompt(); redraw(); return;
      }
      if (realSnap(s)) { vx = s.p; refreshPrompt(); redraw(); return; }
      setTool('sel'); // chạm chỗ trống: thoát về chọn
    },
    place(d) {
      const A = angSector(d); if (!A || A.R < 1e-6) return;
      snapshot(); addEnt(d, 'dim'); afterChange(); reset(); cur = null; refreshPrompt(); redraw();
    },
    undoStep() { if (pb) pb = null; else if (pa && !L1) pa = null; else if (vx) vx = null; else if (L2) L2 = null; else if (L1) L1 = null; else return false; refreshPrompt(); return true; },
    cancel() { reset(); refreshPrompt(); },
    draw(c, V) {
      for (const L of [L1, L2]) if (L) drawPickSeg(c, V, { k: 'L', a: L.a, b: L.b });
      if (hov && !ready()) drawPickSeg(c, V, hov);
      if (ready() && cur) { const d = mk(cur); const A = angSector(d); if (A && A.R > 1e-6) { cache.delete(d); drawEnt(c, V, d, { color: C_PRE() }); const s = toS(cur); label(c, s[0] + 50, s[1] - 26, fmtAng(A.sw), { bg: 'rgba(192,38,211,.92)' }); } }
      else if (vx && cur) { const a = toS(pa || vx), b = toS(cur); c.save(); c.strokeStyle = C_PRE(); c.setLineDash([5, 4]); c.beginPath(); if (pa) { const v0 = toS(vx); c.moveTo(v0[0], v0[1]); c.lineTo(a[0], a[1]); c.moveTo(v0[0], v0[1]); } else c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); c.stroke(); c.restore();
        if (pa && dist(cur, vx) > 1e-6) { const t = G.normAng(ang(sub(cur, vx)) - ang(sub(pa, vx))); label(c, b[0] + 50, b[1] - 26, fmtAng(Math.min(t, G.TAU - t))); } }
      for (const p of [vx, pa, pb]) if (p) { const s = toS(p); c.fillStyle = C_PRE(); c.beginPath(); c.arc(s[0], s[1], 4, 0, G.TAU); c.fill(); }
    },
  };
  return T;
}
// ---------- dim bán kính, đường kính (như DIMRADIUS, DIMDIAMETER): chạm cung, đường tròn, góc bo rồi chạm chỗ đặt chữ ----------
let RADDIA = LS.getItem('sadcu-dim-dk') === '1'; // nhớ R hay Ø dùng lần trước
function setRadDia(v) { RADDIA = v; LS.setItem('sadcu-dim-dk', v ? '1' : '0'); refreshPrompt(); redraw(); }
function dimRadTool() {
  let pick = null, cur = null, down = null, pressing = false, hov = null;
  const mk = (q) => ({ t: 'dim', k: RADDIA ? 'dia' : 'rad', c: [pick.c[0], pick.c[1]], r: pick.r, q, sc: SET.sc });
  const T = {
    btn: 'dim', endKeys: true, idle: () => !pick,
    prompt: () => {
      const t = pick ? `${RADDIA ? 'Ø' : 'R'}${fmtNum(RADDIA ? pick.r * 2 : pick.r)}: chạm chỗ đặt chữ` : 'Chạm cung, đường tròn hay góc bo, hoặc ấn vào rồi kéo ra';
      return [t, dimKindChips('rad')];
    },
    down(sp) { down = { sp, g: pick ? null : hitG(sp, ['A', 'C']) }; pressing = true; },
    move(sp) { cur = toW(sp); snapRes = null; if (!pick) hov = hitG(sp, ['A', 'C']); redraw(); },
    up(sp) {
      pressing = false;
      const dragged = down && Math.hypot(sp[0] - down.sp[0], sp[1] - down.sp[1]) > 12;
      if (pick) { T.place(toW(sp)); return; }
      const g = (down && down.g) || hitG(sp, ['A', 'C']);
      if (!g) { setTool('sel'); return; } // chạm chỗ trống: thoát về chọn
      pick = { c: g.c, r: g.r, g }; hov = null;
      if (dragged && down.g) { T.place(toW(sp)); return; } // ấn vào cung rồi kéo ra thả tay: đặt luôn
      refreshPrompt(); redraw();
    },
    place(q) { snapshot(); addEnt(mk(q), 'dim'); afterChange(); pick = null; cur = null; refreshPrompt(); redraw(); },
    undoStep() { if (!pick) return false; pick = null; refreshPrompt(); return true; },
    cancel() { pick = null; refreshPrompt(); },
    draw(c, V) {
      const pg = pick ? pick.g : pressing && down && down.g ? down.g : hov;
      if (pg) drawPickSeg(c, V, pg);
      const pk = pick || (pressing && down && down.g && cur && dist(toS(cur), down.sp) > 12 ? { c: down.g.c, r: down.g.r } : null);
      if (pk && cur) { const sv = pick; pick = pk; const d = mk(cur); pick = sv; cache.delete(d); drawEnt(c, V, d, { color: C_PRE() }); }
    },
  };
  return T;
}

// ---------- lệnh với vùng chọn: move/copy/rotate/mirror/scale ----------
// ---------- đo nhanh, diện tích (nằm chung nút Dim) ----------
const fmtM2 = (a) => (Math.abs(a) / 1e6).toFixed(2).replace('.', ',');
const fmtM = (L) => (L / 1000).toFixed(2).replace('.', ',');
const arText = (ar) => (ar.n ? ar.n + '\n' : '') + (ar.a != null ? fmtM2(ar.a) : '?') + ' m²';
let AREA_WALL = LS.getItem('sadcu-dt-tuong') === '1'; // chỉ lấy tường (và lỗ cửa) làm biên vùng
const isLibFurn = (e) => { if (!e || e.t !== 'blk') return false; const it = ITEM[e.k]; return !!it && !it.ann && it.cat !== 'Ký hiệu' && it.cat !== 'Cửa, thang' && !doorBase(e) && !isStair(e); }; // đồ thư viện (giường, bàn, ghế…): chọn lên không cần thanh gợi ý, không cần nút bôi
const isRoomTag = (e) => e.t === 'blk' && e.k === 'o-phong'; // ô tên phòng trong thư viện ký hiệu: ô thứ 3 tự ghi m²
const bbHit = (a, b, m = 0) => !(a[2] < b[0] - m || a[0] > b[2] + m || a[3] < b[1] - m || a[1] > b[3] + m);
// các đoạn làm biên vùng trong khung win. Cửa đặt trong tường: lấy luôn lỗ cửa làm biên để phòng khép kín ở chỗ cửa
function regionSegs(win, wallOnly, noBlk, pick) {
  const S = [];
  for (const e of doc.ents) {
    if (!visible(e) || e.t === 'text' || e.t === 'dim' || e.ho || isRoomTag(e) || (BE && e.id === BE.inst.id)) continue; // ho: hatch chạm vùng, không làm biên
    if (!bbHit(info(e).bb, win)) continue;
    const h = doorHole(e); if (h && !(noBlk === true && isSwingDoor(e) && !e.ng)) flatSegs(G.segsOf(h), S); // hatch chạm vùng: cửa đi không có ngạch thì sàn tràn qua ô cửa (noBlk = 2 là vẫn lấy lỗ cửa làm biên)
    if (wallOnly && !(isWallL(e.L) || e.L === 'THACH-CAO' || e.fill === 'wall')) continue;
    if (noBlk && e.t === 'blk' && !(pick && pick(e))) continue; // hatch chạm vùng: bỏ qua đồ đạc (block), chỉ dò theo tường, nét phòng; lỗ cửa vẫn làm biên
    if (pick && !pick(e)) continue; // đổ vật liệu: chỉ tường, cột, nét đứt (và layer của nét bao phòng)
    flatSegs(info(e).segs, S);
  }
  return S;
}
// vùng kín bao điểm p (kiểu BOUNDARY). Tìm trong khung nhỏ trước (màn hình, hoặc quanh vùng cũ), không ra thì nới dần tới cả bản vẽ
function regionAt(p, wallOnly, hint, noBlk, tol, pick) {
  const all = docBbox(doc.ents.filter((e) => visible(e) && e.t !== 'text' && e.t !== 'dim'));
  if (!(all[0] <= all[2])) return null;
  let win;
  if (hint) { const m = Math.max(hint[2] - hint[0], hint[3] - hint[1]) * 0.2 + 50; win = [hint[0] - m, hint[1] - m, hint[2] + m, hint[3] + m]; }
  else { const a = toW([0, H]), b = toW([W, 0]); win = [a[0], a[1], b[0], b[1]]; }
  win = [Math.min(win[0], p[0] - 1), Math.min(win[1], p[1] - 1), Math.max(win[2], p[0] + 1), Math.max(win[3], p[1] + 1)];
  for (let k = 0; k < 10; k++) {
    const full = win[0] <= all[0] && win[1] <= all[1] && win[2] >= all[2] && win[3] >= all[3];
    const f = findFace(regionSegs(win, wallOnly, noBlk, pick), p, tol);
    if (f && (full || (f.bb[0] > win[0] && f.bb[1] > win[1] && f.bb[2] < win[2] && f.bb[3] < win[3]))) return f;
    if (full) break;
    const w = win[2] - win[0], h = win[3] - win[1]; win = [win[0] - w, win[1] - h, win[2] + w, win[3] + h];
  }
  return wallOnly ? regionAt(p, false, hint, noBlk, tol, pick) : null; // bản vẽ chưa có tường: lấy mọi nét
}
// đo một hình: kín thì ra diện tích + chu vi, hở thì ra chiều dài
function entMeasure(e) {
  const segs = info(e).segs, F = flatSegs(segs), ring = F.map((s) => [s[0], s[1]]);
  if (e.t === 'circle') return { closed: true, area: Math.PI * e.r * e.r, perim: G.TAU * e.r, ring };
  if (isClosedEnt(e)) return { closed: true, area: Math.abs(ringArea(ring)), perim: segsLen(segs), ring };
  if (F.length) ring.push([F[F.length - 1][2], F[F.length - 1][3]]);
  return { closed: false, len: segsLen(segs), ring };
}
// nhãn diện tích liên kết (chữ có e.ar): tường, hình đổi thì số m² tự đổi.
// ar.k 'r': vùng kín quanh điểm đặt chữ; ar.k 'e': diện tích của hình ar.id
function areaFollow(pre) {
  if (!pre || pre.doc !== doc) return; // mở file, hoàn tác: giữ nguyên
  const labs = doc.ents.filter((e) => (e.t === 'text' && e.ar) || isRoomTag(e)); if (!labs.length) return;
  const bbs = [], now = new Set(), drop = new Set();
  for (const e of doc.ents) { now.add(e.id); const o = pre.m.get(e.id); if (o === e || e.t === 'text' || e.t === 'dim') continue; bbs.push(info(e).bb); if (o) bbs.push(info(o).bb); }
  for (const [id, o] of pre.m) if (!now.has(id) && o.t !== 'text' && o.t !== 'dim') bbs.push(info(o).bb);
  for (const L of labs) {
    const tag = isRoomTag(L), ar = L.ar || { k: 'r', w: false }, moved = pre.m.get(L.id) !== L; let na = null, nb = ar.bb;
    if (ar.k === 'e' && ar.mt) { // nhãn vật liệu sàn: theo hatch (đổi mẫu, sửa biên), hatch mất thì nhãn mất
      const t = byId(ar.id); if (!moved && t && t === pre.m.get(ar.id)) continue;
      if (!lsLabOk(t)) { drop.add(L.id); continue; }
      const n = lsName(hatchOf(t)), a = lsArea(t); if (n === ar.n && ar.a != null && Math.abs(a - ar.a) < 0.5) continue;
      const nar = { ...ar, n, a }, ne = replaceEnt(L, { ...L, ar: nar, s: arText(nar) }); if (dimPre && dimPre.doc === doc) dimPre.m.set(ne.id, ne); continue;
    }
    if (ar.k === 'e') {
      const t = byId(ar.id); if (!moved && t && t === pre.m.get(ar.id)) continue;
      na = t && isClosedEnt(t) ? entMeasure(t).area : null;
    } else {
      if (!moved && !(ar.bb && bbs.some((b) => bbHit(b, ar.bb, 1)))) continue;
      const f = regionAt(L.p, ar.w, ar.bb); na = f ? f.area : null; nb = f ? f.bb : ar.bb;
      { let hb = null, hA = Infinity; // phòng ngăn bằng hatch/map sàn khác: lấy vùng hatch nhỏ nhất chứa ô
        for (const h of doc.ents) { if (!isUnder(h) || !visible(h)) continue; const R = h.ho ? h.v : hvRing(h); if (R.length < 3 || !G.pointInPoly(L.p, R)) continue; const A = Math.abs(ringArea(R)); if (A < hA) { hA = A; hb = h; } }
        if (hb && (na == null || hA < na - 0.5)) { na = hA; nb = info(hb).bb; } }
    }
    const same = (na == null ? ar.a == null : ar.a != null && Math.abs(na - ar.a) < 0.5) && JSON.stringify(nb) === JSON.stringify(ar.bb);
    if (same || (tag && na == null)) continue; // ô phòng nằm ngoài vùng kín: để nguyên số Nam gõ
    const nar = { ...ar, a: na, bb: nb };
    let s2; if (tag) { const ps = String(L.s != null ? L.s : KH_DEF['o-phong']).split('|'), dp = KH_DEF['o-phong'].split('|'); while (ps.length < dp.length) ps.push(dp[ps.length]); ps[2] = fmtM2(na); s2 = ps.join('|'); } else s2 = arText(nar);
    const ne = replaceEnt(L, { ...L, ar: nar, s: s2 });
    if (dimPre && dimPre.doc === doc) dimPre.m.set(ne.id, ne);
  }
  if (drop.size) { doc.ents = doc.ents.filter((e) => !drop.has(e.id)); DOCV++; } // xoá hatch sàn: nhãn vật liệu đi theo
}
// hatch chạm vùng bám hình bao (như associative hatch của AutoCAD; Nam báo 14/12/2026 kéo giãn chữ nhật mà hatch trong không đổi):
// hình làm biên (chữ nhật, polyline, tròn, line rời…) đổi mà hatch không đổi theo thì tính lại vùng.
// Biên là một hình kín trùng khít hatch: lấy luôn đường bao mới của hình (dời, xoay, giãn, bo góc đều theo).
// Biên ghép từ nhiều nét: dò lại vùng từ một điểm sát cạnh biên đứng yên; vùng hở ra (nét bị cắt, xoá) thì giữ hatch cũ.
function hatchFollow(pre) {
  if (!pre || pre.doc !== doc) return; // mở file, hoàn tác: giữ nguyên
  const hs = doc.ents.filter((h) => h.ho && h.t === 'pl' && h.cl && h.v && h.v.length >= 3 && pre.m.get(h.id) === h && !lkd(h)); if (!hs.length) return;
  const ch = []; for (const e of doc.ents) { const o = pre.m.get(e.id); if (o && o !== e && !e.ho && e.t !== 'text' && e.t !== 'dim' && !isRoomTag(e)) ch.push([o, e]); }
  if (!ch.length) return;
  const TOL = 1, dS = (p, s) => { const rx = s[2] - s[0], ry = s[3] - s[1], L2 = rx * rx + ry * ry; let t = L2 > 1e-12 ? ((p[0] - s[0]) * rx + (p[1] - s[1]) * ry) / L2 : 0; t = Math.max(0, Math.min(1, t)); return Math.hypot(p[0] - s[0] - rx * t, p[1] - s[1] - ry * t); };
  const near = (p, S) => S.some((s) => dS(p, s) <= TOL);
  const fs = (e) => flatSegs(info(e).segs.filter((g) => !g.tw));
  for (const h of hs) {
    const R = h.v.map((q) => [q[0], q[1]]), N = R.length, hb = info(h).bb;
    const mids = R.map((a, i) => { const b = R[(i + 1) % N]; return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; });
    const hit = ch.filter(([o]) => bbHit(info(o).bb, hb, TOL)).map(([o, e]) => ({ o, e, S: fs(o) })).filter((x) => mids.some((m) => near(m, x.S)));
    if (!hit.length) continue;
    let rings = null;
    // biên là một hình kín trùng khít hatch
    const one = hit.find((x) => isClosedEnt(x.o) && R.every((q) => near(q, x.S)) && Math.abs(Math.abs(ringArea(R)) - Math.abs(ringArea(x.S.map((s) => [s[0], s[1]])))) < Math.max(1, Math.abs(ringArea(R)) * 1e-4));
    if (one) { if (!isClosedEnt(one.e)) continue; const Q = hvSimplify(fs(one.e).map((s) => [s[0], s[1]])); if (Q.length >= 3) rings = [Q]; }
    else {
      // dò lại từ điểm sát cạnh biên không đổi (cạnh dài trước), vùng mới phải còn chứa cạnh đó
      const vl = h.vl || new Set(R.map((q) => q[0] + ',' + q[1])).size < N; // hatch đổ vật liệu (có lỗ cột) thì dò như đổ vật liệu
      const sg = Math.sign(ringArea(R)) || 1, hint = hit.reduce((b, x) => { const c = info(x.e).bb; return [Math.min(b[0], c[0]), Math.min(b[1], c[1]), Math.max(b[2], c[2]), Math.max(b[3], c[3])]; }, hb);
      const cand = R.map((a, i) => ({ a, b: R[(i + 1) % N], m: mids[i] })).filter((c) => !hit.some((x) => near(c.m, x.S))).sort((p, q) => dist(q.a, q.b) - dist(p.a, p.b)).slice(0, 4);
      for (const c of cand) {
        const L = dist(c.a, c.b); if (L < 4) continue;
        const nrm = [-(c.b[1] - c.a[1]) / L * sg, (c.b[0] - c.a[0]) / L * sg], d = Math.min(2, L / 4), p = [c.m[0] + nrm[0] * d, c.m[1] + nrm[1] * d];
        if (!G.pointInPoly(p, R)) continue;
        let rs = null;
        if (vl) { const r = vlFace(p); rs = r && r.rings; }
        else {
          let f = regionAt(p, false, hint, true);
          if (!f && doc.ents.some((x) => isSwingDoor(x) && !x.ng)) f = regionAt(p, false, hint, 2);
          if (!f) f = regionAt(p, false, hint, true, gapTol());
          if (f) { const Q = hvSimplify(f.ring); if (Q.length >= 3) rs = [Q]; }
        }
        if (!rs) continue;
        const on = rs.some((Q) => Q.some((a, i) => dS(c.m, [a[0], a[1], Q[(i + 1) % Q.length][0], Q[(i + 1) % Q.length][1]]) <= TOL));
        if (on) { rings = rs; break; }
      }
    }
    if (!rings) continue;
    const v = rings.length > 1 ? G.bridgeHoles(rings[0], rings.slice(1)) : rings[0]; if (!v || v.length < 3) continue;
    if (v.length === N && v.every((q, i) => Math.abs(q[0] - R[i][0]) < 1e-6 && Math.abs(q[1] - R[i][1]) < 1e-6)) continue;
    const ne = replaceEnt(h, { ...h, v: v.map((q) => [q[0], q[1], 0, 0]) }); if (hover === h) hover = ne; // không ghi vào pre: nhãn m², dim bám hatch, bảng kê thấy hatch đổi mà chạy theo
  }
}
// ================= THƯỚC (Nam chốt 16/12/2026): đường gióng tím đứt kiểu thước SketchUp, ray / xline CAD =================
// Chạm cạnh, nét, mép tường (hoặc đường thước có sẵn) rồi kéo ra hay gõ số là có đường gióng song song cách đúng khoảng đó;
// chạm trong lòng tường là lấy tim tường; chạm một điểm là gióng qua điểm theo hướng kéo. Gõ được phép cộng trừ (3000-200).
// Đường thước lưu ở doc.ru = [{ o, d }] (điểm, hướng đơn vị), không phải hình của bản vẽ: không chọn, không in, không xuất DXF.
// Mọi lệnh vẽ bắt được: Gần nhất trên đường thước, Giao điểm thước với thước, thước với nét (thêm vào segsNear trong snapCore).
const C_RU = () => isLight() ? '#7c3aed' : '#a78bfa';
const ruList = () => doc.ruOff !== true && Array.isArray(doc.ru) ? doc.ru : [];
// chọn đường thước bằng nút Chọn (Nam chốt 17/12/2026): chạm là chọn (chip Copy, Dời, Xoá, phím Delete), kéo là dời, giữ Ctrl lúc thả là copy
const ruSelOk = () => ruSel != null && !!ruList()[ruSel];
function ruHit(sp) { const wp = toW(sp); let bi = null, bd = tolPx(); ruList().forEach((g, i) => { const d = Math.abs(crs(sub(wp, g.o), g.d)) * view.z; if (d < bd) { bd = d; bi = i; } }); return bi; }
function ruDelSel() { if (!ruSelOk()) return; snapshot(); doc.ru.splice(ruSel, 1); ruSel = null; saveDoc(); toast('Đã xoá đường thước (Ctrl+Z để lấy lại)'); refreshPrompt(); redraw(); }
const ruSelPrompt = () => [lastPT === 'mouse' ? 'Đường thước: kéo để dời, giữ Ctrl lúc thả là copy · Copy, Dời để gõ số · Delete là xoá' : 'Đường thước: kéo để dời · Copy, Dời để gõ số', [
  { t: 'Copy', f: () => { const i = ruSel; setTool('thuoc', { ref: i }); } },
  { t: 'Dời', f: () => { const i = ruSel; setTool('thuoc', { ref: i, mv: 1 }); } },
  { t: 'Xoá', f: ruDelSel }]];
function ruSegsNear(wp, r) {
  const out = [];
  for (const g of ruList()) if (!(ruDrag && g === ruList()[ruDrag.i]) && Math.abs(crs(sub(wp, g.o), g.d)) < r) out.push({ k: 'L', a: add(g.o, mul(g.d, -1e7)), b: add(g.o, mul(g.d, 1e7)), ru: 1 });
  return out;
}
function ruLine(c, o, d, col, dash) { // đường vô tận qua o, hướng d, vẽ hết màn hình
  const m = toW([W / 2, H / 2]), f = add(o, mul(d, dot(sub(m, o), d))), R = Math.hypot(W, H) / view.z;
  const a = toS(add(f, mul(d, -R))), b = toS(add(f, mul(d, R)));
  c.save(); c.strokeStyle = col; c.lineWidth = 1; c.setLineDash(dash || [7, 5]); c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); c.stroke(); c.restore();
}
function drawRulers(c) {
  const col = C_RU(), L = ruList(); L.forEach((g, i) => { if (ruDrag && ruDrag.i === i && !ruDrag.ch) return; ruLine(c, g.o, g.d, col); });
  if (ruSelOk() && !ruDrag) { const g = L[ruSel]; c.save(); c.lineWidth = 3; c.globalAlpha = 0.55; ruLine(c, g.o, g.d, col, [10, 4]); c.restore(); }
  if (ruDrag) {
    const g = ruDrag, n = [-g.d[1], g.d[0]], q = add(g.o, mul(n, g.off)); c.save(); c.lineWidth = 2.5; ruLine(c, q, g.d, col, [10, 4]); c.restore();
    if (g.at) { const f = toS(add(g.at, mul(n, -g.off))), t = toS(g.at); c.save(); c.strokeStyle = col; c.lineWidth = 1.5; c.beginPath(); c.moveTo(f[0], f[1]); c.lineTo(t[0], t[1]); c.stroke(); c.restore(); label(c, (f[0] + t[0]) / 2 + 40, (f[1] + t[1]) / 2, (g.ch ? 'Copy ' : 'Dời ') + fmtNum(Math.abs(g.off)), { bg: 'rgba(124,58,237,.94)' }); }
  }
}
// số gõ: 3000, 3000-200, 1200+100+1200 (trừ bề dày tường ngay khi gõ)
function ruNum(str) {
  const s = String(str).replace(/\s/g, '').replace(/,/g, '.');
  if (!/^[+-]?\d*\.?\d+([+-]\d*\.?\d+)*$/.test(s)) return null;
  return s.match(/[+-]?\d*\.?\d+/g).reduce((a, x) => a + Number(x), 0);
}
function thuocTool(opts = {}) {
  let mv = null, ref = null, pt = null, cur = null, sk = null, down = null, del = false, hov = null, sg = 1, ch = null; // ch: chỗ con trỏ lúc vừa gióng (gõ tiếp là nối tiếp cùng phía)
  const PT_K = ['end', 'int', 'mid', 'cen', 'qua', 'ins', 'tim'];
  // cạnh thẳng gần con trỏ: nét, cạnh hình, cạnh tường, đường thước có sẵn
  const segAt = (sp) => {
    const wp = toW(sp), r = tolPx() / view.z; let best = null, bd = r;
    near(wp, r, (e) => { if (e.t === 'text' || e.t === 'dim' || e.ho) return; for (const g of info(e).segs) { if (g.tw || g.k !== 'L' || dist(g.a, g.b) < 1e-6) continue; const d = G.distSeg(wp, g); if (d < bd) { bd = d; best = { a: g.a, b: g.b }; } } });
    ruList().forEach((g, i) => { const d = Math.abs(crs(sub(wp, g.o), g.d)); if (d < bd) { bd = d; best = { a: g.o, b: add(g.o, g.d), i }; } });
    return best;
  };
  const mkRef = (a, b, i) => { const d = norm(sub(b, a)); return { o: a, d, n: [-d[1], d[0]], i }; };
  const timAt = (wp) => { const walls = []; near(wp, tolPx() / view.z, (e) => { if (isClosedEnt(e) && !e.ho && !isCol(e) && e.t !== 'blk' && (isWallL(e.L) || hatchOf(e))) walls.push(e); }); const w = walls.length ? wallAt(wp, walls) : null; return w && w.x > 0 && w.x < w.th ? w : null; };
  const offOf = (p) => dot(sub(p, ref.o), ref.n);
  const curOff = () => { if (!cur) return 0; const v = offOf(cur); if (sk && sk !== 'trk') return Math.round(v * 10) / 10; return SET.grid > 0 ? gridR(v) : Math.round(v); };
  const ptDir = () => { if (!cur || dist(cur, pt) < 1e-6) return [1, 0]; const st = SET.ortho ? Q90 : Math.PI / 12; return dir(Math.round(ang(sub(cur, pt)) / st) * st); };
  const add1 = (g) => { snapshot(); if (!Array.isArray(doc.ru)) doc.ru = []; doc.ruOff = false; doc.ru.push(g); saveDoc(); };
  const placeOff = (o) => { if (Math.abs(o) < 1e-6) { toast('Kéo ra khỏi nét mốc, hoặc gõ khoảng cách'); return; }
    if (mv != null && doc.ru[mv]) { snapshot(); doc.ru[mv].o = add(ref.o, mul(ref.n, o)); saveDoc(); const i = mv; mv = null; toast(`Đã dời ${fmtNum(Math.abs(o))}`); setTool('sel'); ruSel = i; refreshPrompt(); redraw(); return; } // Dời: chuyển đường cũ, về nút Chọn
    const g = { o: add(ref.o, mul(ref.n, o)), d: ref.d.slice() }; add1(g); sg = Math.sign(o); ref = mkRef(g.o, add(g.o, g.d), doc.ru.length - 1); ch = lastSp ? lastSp.slice() : [0, 0]; toast(`Đã gióng ${fmtNum(Math.abs(o))} · gõ tiếp số là gióng nối tiếp từ đường vừa tạo`); };
  const placePt = (d) => { add1({ o: pt.slice(), d }); pt = null; };
  const pick = (sp) => { // chọn mốc: cạnh / tim tường / điểm
    const s = snapAt(sp), wp = toW(sp), isPt = s.k && s.k !== 'mid' && PT_K.includes(s.k), ss = isPt ? toS(s.p) : null;
    if (isPt && Math.hypot(ss[0] - sp[0], ss[1] - sp[1]) < tolPx() * 0.4) { pt = s.p; return true; } // chạm sát góc, giao: gióng qua điểm
    const g = segAt(sp); if (g) { ref = mkRef(g.a, g.b, g.i); ch = null; return true; } // còn lại cạnh thắng (điện thoại chạm rộng, trung điểm hay nằm trong tầm)
    if (isPt) { pt = s.p; return true; }
    const w = timAt(wp); if (w) { const o = add(w.a, mul(w.n, w.th / 2)); ref = mkRef(o, add(o, w.u)); ref.tim = 1; return true; }
    pt = s.p; return true;
  };
  if (opts.ref != null && ruList()[opts.ref]) { const g = ruList()[opts.ref]; ref = mkRef(g.o, add(g.o, g.d), opts.ref); if (opts.mv) mv = opts.ref; } // từ nút Chọn: Copy / Dời đường thước đang chọn
  const T = {
    btn: 'thuoc', num: true, noFrom: true, endKeys: true, grips: false, idle: () => !ref && !pt,
    kpLab: () => ref ? 'Khoảng cách (vd 3000-200)' : pt ? 'Góc (độ)' : 'Chạm mốc trước',
    prompt: () => {
      const n = ruList().length, chips = [];
      let t;
      if (del) t = 'Chạm vào đường thước cần xoá';
      else if (ref) t = mv != null ? 'Dời đường thước: kéo ra rồi chạm, hoặc gõ khoảng cách' : `Kéo ra rồi chạm, hoặc gõ khoảng cách từ ${ref.tim ? 'tim tường' : ref.i != null ? 'đường thước' : 'nét'} (gõ được 3000-200)`;
      else if (pt) t = 'Kéo theo hướng cần gióng rồi chạm (ngang, dọc, mỗi 15°), hoặc gõ góc';
      else t = 'Thước: chạm cạnh, mép tường, đường thước rồi kéo ra · chạm trong lòng tường là lấy tim · chạm điểm là gióng qua điểm';
      if (ref || pt) chips.push({ t: 'Chọn mốc khác', f: () => { ref = null; pt = null; refreshPrompt(); redraw(); } });
      if (n || del) chips.push({ t: 'Xoá đường', on: del, f: () => { del = !del; ref = null; pt = null; refreshPrompt(); redraw(); } });
      if (n) chips.push({ t: `Xoá hết (${n})`, f: () => { snapshot(); doc.ru = []; del = false; saveDoc(); toast('Đã xoá hết đường thước (Ctrl+Z để lấy lại)'); refreshPrompt(); redraw(); } });
      if (Array.isArray(doc.ru) && doc.ru.length) chips.push({ t: doc.ruOff ? 'Hiện thước' : 'Ẩn thước', f: () => { doc.ruOff = !doc.ruOff; saveDoc(); refreshPrompt(); redraw(); } });
      chips.push(finishBtn(() => setTool('sel')));
      return [t, chips];
    },
    down(sp) { if (del) { down = { sp }; return; } if (!ref && !pt) { pick(sp); down = { sp, picked: true }; refreshPrompt(); } else down = { sp }; T.move(sp); },
    move(sp) {
      if (del) { snapRes = null; const g = segAt(sp); hov = g && g.i != null ? g.i : null; redraw(); return; }
      if (!ref && !pt) { snapRes = snapAt(sp); const g = snapRes.k && PT_K.includes(snapRes.k) ? null : segAt(sp); hov = g ? g : null; if (!g && !(snapRes.k && PT_K.includes(snapRes.k))) { const w = timAt(toW(sp)); hov = w ? { tim: w } : null; } redraw(); return; }
      hov = null; snapRes = snapAt(sp, pt || null); cur = snapRes.p; sk = snapRes.k; if (ch && Math.hypot(sp[0] - ch[0], sp[1] - ch[1]) > 24) ch = null; redraw();
    },
    up(sp) {
      const d = down; down = null; if (!d) return;
      const dragged = Math.hypot(sp[0] - d.sp[0], sp[1] - d.sp[1]) > 12;
      if (del) { const g = segAt(sp); if (g && g.i != null) { snapshot(); doc.ru.splice(g.i, 1); saveDoc(); if (!doc.ru.length) del = false; refreshPrompt(); } redraw(); return; }
      if (d.picked && !dragged) { redraw(); return; } // chạm chọn mốc: chờ kéo ra / gõ số
      T.move(sp);
      if (ref) placeOff(curOff()); else if (pt) placePt(ptDir());
      refreshPrompt(); redraw();
    },
    number(str) {
      if (ref) {
        const v = ruNum(str); if (v == null || !(Math.abs(v) > 1e-6)) return false;
        // phía gióng: mũi tên trên bàn phím số > vừa gióng xong chưa rê (nối tiếp cùng phía) > phía con trỏ > phía giữa màn hình (chạm mốc bằng ngón tay, chưa rê)
        const kd = kpDir ? dot(kpDir, ref.n) : 0, o = cur && !ch ? offOf(cur) : 0, oc = offOf(toW([W / 2, H / 2]));
        const side = Math.abs(kd) > 0.1 ? Math.sign(kd) : ch ? sg : Math.abs(o) > 1e-6 ? Math.sign(o) : Math.abs(oc) > 1e-6 ? Math.sign(oc) : sg;
        placeOff(side * Math.abs(v)); refreshPrompt(); redraw(); return true;
      }
      if (pt) { const a = Number(String(str).replace(',', '.')); if (!isFinite(a)) return false; placePt(dir(a * Math.PI / 180)); refreshPrompt(); redraw(); return true; }
      return false;
    },
    endKey() { if (ref || pt || del) { ref = null; pt = null; del = false; return true; } return false; },
    undoStep() { if (pt || (ref && ref.i == null)) { ref = null; pt = null; refreshPrompt(); return true; } ref = null; return false; }, // đang gióng nối tiếp: hoàn tác là bỏ đường vừa tạo
    cancel() { ref = null; pt = null; del = false; },
    draw(c) {
      const col = C_RU();
      if (del && hov != null && doc.ru[hov]) { const g = doc.ru[hov]; c.save(); c.lineWidth = 3; c.globalAlpha = 0.5; ruLine(c, g.o, g.d, '#ef4444', []); c.restore(); return; }
      if (!ref && !pt) { // rê chuột: sáng cạnh / tim tường sẽ lấy làm mốc
        if (hov && hov.a) { const a = toS(hov.a), b = toS(hov.b); c.save(); c.strokeStyle = col; c.lineWidth = 3; c.globalAlpha = 0.7; c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); c.stroke(); c.restore(); }
        else if (hov && hov.tim) { const w = hov.tim, o = add(w.a, mul(w.n, w.th / 2)); const a = toS(add(o, mul(w.u, w.lo))), b = toS(add(o, mul(w.u, w.hi))); c.save(); c.strokeStyle = col; c.lineWidth = 2; c.setLineDash([10, 4, 2, 4]); c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); c.stroke(); c.restore(); label(c, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2 - 22, 'Tim tường', { bg: 'rgba(124,58,237,.94)' }); }
        return;
      }
      if (ref) {
        ruLine(c, ref.o, ref.d, col, [2, 4]); // nét mốc
        if (!cur) return; const o = curOff(), q = add(ref.o, mul(ref.n, o)); ruLine(c, q, ref.d, col, [10, 4]);
        const f = add(cur, mul(ref.n, -offOf(cur))), p1 = toS(f), p2 = toS(add(f, mul(ref.n, o)));
        c.save(); c.strokeStyle = col; c.lineWidth = 1.5; c.beginPath(); c.moveTo(p1[0], p1[1]); c.lineTo(p2[0], p2[1]); c.stroke(); c.restore();
        label(c, (p1[0] + p2[0]) / 2 + 40, (p1[1] + p2[1]) / 2, fmtNum(Math.abs(o)), { bg: 'rgba(124,58,237,.94)' });
      } else if (pt && cur) { const s = toS(pt); ruLine(c, pt, ptDir(), col, [10, 4]); c.save(); c.fillStyle = col; c.beginPath(); c.arc(s[0], s[1], 4, 0, G.TAU); c.fill(); c.restore(); }
    },
  };
  return T;
}
function measureTool() {
  let pts = [], cur = null, res = null, down = null, sum = LS.getItem('sadcu-dt-cong') === '1' ? [] : null; // sum: các vùng đang cộng dồn
  const realSnap = (s) => !!(s && s.k && s.k !== 'trk' && s.k !== 'nea');
  const MEAS_T = ['line', 'pl', 'rect', 'circle', 'arc'];
  const rKey = (r) => r.k === 'e' ? 'e' + r.id : r.bb ? r.bb.map((v) => Math.round(v)).join(',') + ':' + Math.round(r.area) : Math.random();
  const setRes = (r) => {
    res = r; pts = [];
    if (sum && r && r.area != null) { const k = rKey(r), i = sum.findIndex((x) => x.key === k); if (i >= 0) { sum.splice(i, 1); res = null; } else { res = { ...r, key: k }; sum.push(res); } } // chạm lại vùng đã cộng là bỏ ra
    refreshPrompt(); redraw();
  };
  const chainRes = (P) => {
    if (P.length === 2) return { k: 'd', a: P[0], b: P[1] };
    const ring = P.map((p) => [p[0], p[1]]); let open = 0; for (let i = 1; i < ring.length; i++) open += dist(ring[i - 1], ring[i]);
    return { k: 'p', ring, area: Math.abs(ringArea(ring)), perim: open + dist(ring[ring.length - 1], ring[0]), at: ringCentroid(ring) || ring[0] };
  };
  const resText = (r) => r.k === 'd' ? `Dài ${fmtNum(dist(r.a, r.b))} mm · ngang ${fmtNum(Math.abs(r.b[0] - r.a[0]))} · đứng ${fmtNum(Math.abs(r.b[1] - r.a[1]))}`
    : r.k === 'o' ? `Dài ${fmtNum(r.len)} mm`
      : `${fmtM2(r.area)} m² · chu vi ${fmtM(r.perim)} m`;
  const regionRes = (wp) => { const f = regionAt(wp, AREA_WALL); return f ? { k: 'r', ring: f.ring, area: f.area, perim: f.perim, bb: f.bb, at: wp } : null; };
  const writeLabel = () => {
    const r = pts.length >= 3 ? chainRes(pts) : res; if (!r || r.area == null) return;
    if (pts.length) { res = r; pts = []; refreshPrompt(); redraw(); }
    const at = r.at;
    askText(toS(at), '', (v) => {
      const n = v.trim();
      const ar = r.k === 'r' ? { k: 'r', w: AREA_WALL, n, a: r.area, bb: r.bb } : r.k === 'e' ? { k: 'e', id: r.id, n, a: r.area } : null;
      const t = { t: 'text', p: [at[0], at[1]], s: ar ? arText(ar) : (n ? n + '\n' : '') + fmtM2(r.area) + ' m²', h: SET.txt * SET.sc, a: 0, at: 'mc' };
      if (ar) t.ar = ar;
      snapshot(); addEnt(t, 'text'); afterChange(); res = null; refreshPrompt(); redraw();
      toast(ar ? 'Đã ghi nhãn. Tường, hình đổi thì số m² tự đổi theo' : 'Đã ghi nhãn diện tích');
    });
  };
  const T = {
    btn: 'dim', endKeys: true, ownDbl: true, grips: false, idle: () => !pts.length,
    get base() { return pts.length ? pts[pts.length - 1] : null; },
    prompt: () => {
      let t;
      if (pts.length === 1) t = 'Chạm điểm thứ hai';
      else if (pts.length >= 2) t = resText(chainRes(pts)) + (pts.length === 2 ? ' · chạm tiếp để đo vùng' : ' · chạm điểm đầu hoặc Xong là khép vùng');
      else if (sum && sum.length) t = `Cộng ${sum.length} vùng: ${fmtM2(sum.reduce((a, r) => a + r.area, 0))} m² · chu vi ${fmtM(sum.reduce((a, r) => a + r.perim, 0))} m`;
      else if (res) t = resText(res);
      else if (sum) t = 'Cộng dồn: chạm lần lượt các phòng, các hình kín. Chạm lại vùng đã cộng là bỏ ra';
      else t = 'Đo: chạm 2 điểm ra khoảng cách · chạm vào hình kín hay trong lòng phòng ra m² · chạm từng điểm quanh vùng';
      const chips = [{ t: 'Chỉ tính tường', on: AREA_WALL, f: () => { AREA_WALL = !AREA_WALL; LS.setItem('sadcu-dt-tuong', AREA_WALL ? '1' : '0'); if (res && res.k === 'r') res = regionRes(res.at); refreshPrompt(); redraw(); } }];
      chips.push({ t: 'Cộng dồn', on: !!sum, f: () => { sum = sum ? null : []; LS.setItem('sadcu-dt-cong', sum ? '1' : '0'); if (sum && res && res.area != null) setRes(res); refreshPrompt(); redraw(); } });
      if (pts.length >= 3 || (res && res.area != null)) chips.push({ t: 'Ghi m²', f: writeLabel });
      if (pts.length || res || (sum && sum.length)) chips.push({ t: 'Đo lại', f: () => { pts = []; res = null; if (sum) sum = []; refreshPrompt(); redraw(); } });
      chips.push({ t: 'Hatch vùng', f: () => setTool('hvung') });
      chips.push({ t: 'Dim', f: () => setTool('dim') });
      chips.push(finishBtn(() => { if (pts.length >= 2) T.endKey(); else setTool('sel'); refreshPrompt(); redraw(); }));
      return [t, chips];
    },
    down(sp) { down = { sp, s: snapAt(sp, T.base) }; },
    move(sp) {
      snapRes = snapAt(sp, T.base); cur = snapRes.p;
      const h = !pts.length && !realSnap(snapRes) ? hitEnt(sp) : null; hover = h && MEAS_T.includes(h.t) && !h.ho ? h : null;
      redraw();
    },
    up(sp) {
      const d = down; down = null; const base = T.base, s = snapAt(sp, base);
      const dragged = d && Math.hypot(sp[0] - d.sp[0], sp[1] - d.sp[1]) > 12;
      if (pts.length) {
        if (pts.length >= 3 && dist(toS(s.p), toS(pts[0])) < tolPx()) { T.endKey(); refreshPrompt(); return; } // chạm lại điểm đầu: khép vùng
        if (dist(s.p, base) < 1e-6) return;
        pts.push(s.p); refreshPrompt(); redraw(); return;
      }
      if (dragged && dist(d.s.p, s.p) > 1e-6) { setRes({ k: 'd', a: d.s.p, b: s.p }); return; } // kéo một phát từ điểm này tới điểm kia
      if (realSnap(s)) { pts = [s.p]; res = null; refreshPrompt(); redraw(); return; }
      const e = hitEnt(sp), wp = toW(sp);
      if (e && MEAS_T.includes(e.t) && !e.ho) { // hatch chạm vùng: đo theo vùng phòng (tính cả chỗ đồ đứng)
        const m = entMeasure(e);
        setRes(m.closed ? { k: 'e', id: e.id, ring: m.ring, area: m.area, perim: m.perim, at: ringCentroid(m.ring) || wp } : { k: 'o', path: m.ring, len: m.len, at: wp });
        return;
      }
      const r = regionRes(wp); if (r) { setRes(r); return; }
      setTool('sel'); // chạm chỗ trống không kín: thoát về chọn
    },
    // chuột phải, Space, Esc, Xong: đang chạm chuỗi điểm thì chốt kết quả, ở lại lệnh; không thì thoát
    endKey() {
      if (pts.length >= 2) { const r = chainRes(pts); pts = []; if (sum && r.area != null) setRes(r); else res = r; return true; }
      if (pts.length === 1) { pts = []; return true; }
      return false;
    },
    undoStep() { if (!pts.length) return false; pts.pop(); refreshPrompt(); return true; },
    cancelPress() { down = null; },
    cancel() { pts = []; down = null; },
    end() { hover = null; },
    draw(c) {
      const green = isLight() ? '#0b8f55' : '#2bf598', fillA = isLight() ? 'rgba(11,143,85,.13)' : 'rgba(43,245,152,.13)', LB = { bg: 'rgba(11,143,85,.95)' };
      const path = (R, close) => { c.beginPath(); R.forEach((q, i) => { const s = toS(q); if (i) c.lineTo(s[0], s[1]); else c.moveTo(s[0], s[1]); }); if (close) c.closePath(); };
      const dot1 = (p) => { const s = toS(p); c.fillStyle = green; c.beginPath(); c.arc(s[0], s[1], 4, 0, G.TAU); c.fill(); };
      const distLab = (a, b) => {
        const sa = toS(a), sb = toS(b), m = mid(sa, sb), n = norm(perp(sub(sb, sa))), o = [m[0] + n[0] * 22, m[1] + n[1] * 22];
        label(c, o[0], o[1] - 13, `${fmtNum(dist(a, b))} mm`, LB);
        const dx = Math.abs(b[0] - a[0]), dy = Math.abs(b[1] - a[1]);
        if (dx > 1e-6 && dy > 1e-6) label(c, o[0], o[1] + 13, `ngang ${fmtNum(dx)} · đứng ${fmtNum(dy)} · ${fmtNum(G.normAng(ang(sub(b, a))) * 180 / Math.PI)}°`);
      };
      const areaLab = (at, area, perim) => { const s = toS(at); label(c, s[0], s[1] - 13, `${fmtM2(area)} m²`, LB); label(c, s[0], s[1] + 13, `chu vi ${fmtM(perim)} m`); };
      c.save(); c.lineCap = 'round'; c.lineJoin = 'round';
      if (sum) for (const r of sum) { if (r === res || !r.ring) continue; path(r.ring, true); c.fillStyle = fillA; c.fill(); c.strokeStyle = green; c.lineWidth = 2; c.stroke(); const q = toS(r.at); label(c, q[0], q[1], `${fmtM2(r.area)} m²`, LB); }
      if (res) {
        if (res.ring && res.k !== 'o') { path(res.ring, true); c.fillStyle = fillA; c.fill(); c.strokeStyle = green; c.lineWidth = 2.5; c.stroke(); }
        if (res.k === 'o') { path(res.path, false); c.strokeStyle = green; c.lineWidth = 3; c.stroke(); const s = toS(res.at); label(c, s[0], s[1] - 24, `Dài ${fmtNum(res.len)} mm`, LB); }
        if (res.k === 'd') { path([res.a, res.b], false); c.strokeStyle = green; c.lineWidth = 2; c.setLineDash([6, 4]); c.stroke(); c.setLineDash([]); dot1(res.a); dot1(res.b); distLab(res.a, res.b); }
        if (res.area != null) areaLab(res.at, res.area, res.perim);
      }
      if (pts.length) {
        const P = cur && dist(cur, pts[pts.length - 1]) > 1e-6 ? [...pts, cur] : pts;
        path(P, P.length >= 3); if (P.length >= 3) { c.fillStyle = fillA; c.fill(); }
        c.strokeStyle = green; c.lineWidth = 2; c.setLineDash([6, 4]); c.stroke(); c.setLineDash([]);
        for (const p of pts) dot1(p);
        if (P.length === 2) distLab(P[0], P[1]);
        else if (P.length >= 3) { const r = chainRes(P); areaLab(r.at, r.area, r.perim); }
      }
      c.restore();
    },
  };
  return T;
}
// ---------- Hatch chạm vùng (kiểu BHATCH chọn điểm của AutoCAD) ----------
// chạm vào lòng vùng kín (phòng vẽ bằng line rời, tường, hình kín) là ra hatch đúng vùng đó. Dò biên chung findFace với lệnh Đo m².
// Hatch là polyline kín chỉ có hatch, không viền (ho: 1), layer HATCH; đảo (hình kín đứng riêng trong vùng) ghép vào bằng đường nối ẩn.
let HV = (() => { try { return { k: 'ANSI31', hs: 1, ...JSON.parse(LS.getItem('sadcu-hvung') || '{}') }; } catch { return { k: 'ANSI31', hs: 1 }; } })();
const hvSave = () => LS.setItem('sadcu-hvung', JSON.stringify(HV));
// bỏ đỉnh thẳng hàng (biên dò ra có đỉnh ở mọi chỗ giao chữ T)
function hvSimplify(R) {
  let P = R.slice();
  for (let pass = 0; pass < 2 && P.length > 3; pass++) {
    const out = [];
    for (let i = 0; i < P.length; i++) {
      const a = out.length ? out[out.length - 1] : P[(i - 1 + P.length) % P.length], b = P[i], c = P[(i + 1) % P.length];
      const ab = Math.hypot(b[0] - a[0], b[1] - a[1]), bc = Math.hypot(c[0] - b[0], c[1] - b[1]);
      if (ab < 1e-6) continue;
      const cr = ((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0])) / (ab * bc || 1), dt = (b[0] - a[0]) * (c[0] - b[0]) + (b[1] - a[1]) * (c[1] - b[1]);
      if (Math.abs(cr) < 1e-9 && dt > 0) continue; // thẳng hàng
      out.push(b);
    }
    P = out;
  }
  return P;
}
// Hatch chạm vùng nằm dưới cùng, đồ đạc đặt lên thì che hatch (như có wipeout, xclip): không cần tính đảo, dời đồ là hatch tự lộ ra.
// vùng che của một hình: hình kín (rectang, circle, polyline kín, cả cột có hatch); block đồ đạc thì lấy nét kín lớn nhất, không có thì bao lồi
const HV_MASK = new WeakMap();
function hullOf(P) {
  const Q = [...P].sort((a, b) => a[0] - b[0] || a[1] - b[1]); if (Q.length < 3) return null;
  const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]), lo = [], up = [];
  for (const p of Q) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p); }
  for (let i = Q.length - 1; i >= 0; i--) { const p = Q[i]; while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], p) <= 0) up.pop(); up.push(p); }
  lo.pop(); up.pop(); const h = lo.concat(up); return h.length >= 3 ? h : null;
}
const HV_NOMASK = new Set(['truc-doc', 'truc-ngang', 'bong-truc', 'net-gay', 'mat-dat', 'cl', 'ucs', 'thuoc-tl', 'dam-may', 'ghi-chu-vung', 'chi-huong', 'mui-ten', 'mui-ten-cham', 'mui-ten-2', 'cham-cham']); // ký hiệu dạng nét: không che
function hvMaskOf(e) {
  if (HV_MASK.has(e)) return HV_MASK.get(e);
  let m = null;
  const ringE = (x) => { const segs = info(x).segs.filter((g) => !g.tw); const R = flatSegs(segs).map((q) => [q[0], q[1]]); return R.length >= 3 ? R : null; };
  // nền che quanh chữ: nới khung chữ ra một chút (như background mask của MTEXT, ký hiệu của 5D+)
  const grow = (R, d) => { let cx0 = 0, cy0 = 0; for (const q of R) { cx0 += q[0]; cy0 += q[1]; } cx0 /= R.length; cy0 /= R.length; return R.map((q) => { const vx = q[0] - cx0, vy = q[1] - cy0, L = Math.hypot(vx, vy) || 1; return [q[0] + vx / L * d, q[1] + vy / L * d]; }); };
  const boxOf = (x) => { if (x.t !== 'text' || !String(x.s ?? '').trim()) return null; const b = textBox(x); if (!b || b.some((q) => !Number.isFinite(q[0]) || !Number.isFinite(q[1]))) return null; const u = dir(x.a || 0), v = perp(u), d = (x.h || 100) * 0.35; return [add(b[0], add(mul(u, -d), mul(v, -d))), add(b[1], add(mul(u, d), mul(v, -d))), add(b[2], add(mul(u, d), mul(v, d))), add(b[3], add(mul(u, -d), mul(v, d)))]; };
  if (e.ho) m = e.v.length >= 3 ? [e.v.map((q) => [q[0], q[1]])] : null; // hatch nhỏ nằm trong hatch to (vùng gạch trong sàn gỗ): khoét hatch to
  else if (e.t === 'dim') m = null;
  else if (e.t === 'text') { const B = boxOf(e); m = B && [B]; } // chữ, tên phòng, ghi chú, chữ leader: có khung hay không đều có nền che
  else if (e.t === 'blk' && KY_HIEU[e.k] && !HV_NOMASK.has(e.k) && !isCtK(e) && !isCtV(e) && !isBub(e)) { // ký hiệu: mã cửa, mã sàn, tag hoàn thiện, ô tên phòng, cote…
    // khung kín của ký hiệu (thoi, lục giác, ô tên phòng) và khung chữ; không có khung kín thì lấy bao lồi. Chân ghim, nét dẫn không che
    const pts = [], parts = []; let th = 0;
    for (const k of info(e).kids || []) { if (k.t === 'text') { const B = boxOf(k); if (B) { pts.push(...B); parts.push(B); } th = Math.max(th, k.h || 0); } else if (!k.ho) { for (const q of flatSegs(info(k).segs)) pts.push([q[0], q[1]], [q[2], q[3]]); if (isClosedEnt(k)) { const R = ringE(k); if (R) parts.push(R); } } }
    if (info(e).kids.some((k) => isClosedEnt(k))) m = parts.map((R) => grow(R, th * 0.15));
    else { const H = hullOf(pts); m = H ? [grow(H, th * 0.15)] : null; }
  }
  else if (isClosedEnt(e)) { const R = ringE(e); m = R && [R]; }
  else if (e.t === 'blk' && !isDoorE(e) && !KY_HIEU[e.k] && !isCtK(e) && !isCtV(e) && !isBub(e)) {
    // đồ đạc (mọi block thư viện, cả đồ mới thêm thì cũng tự che): vẽ nét món đồ lên lưới, nới 1 ô cho kín khe, loang từ ngoài vào;
    // chỗ loang không tới là thân món đồ. Ra đúng dáng lõm (sofa L, ghế cong), bộ bàn ghế che từng ghế, khe giữa ghế vẫn thấy sàn.
    const ks = (info(e).kids || []).filter((k) => k.t !== 'text' && k.t !== 'dim' && !k.ho);
    const S = []; for (const k of ks) for (const q of flatSegs(info(k).segs)) S.push(q);
    if (S.length) m = furnMask(S);
  }
  HV_MASK.set(e, m); return m;
}
// nền che của đồ đạc theo dáng nét: lưới ~120 ô cạnh dài, nét tô ô, nới 1 ô, loang ô ngoài từ mép; ô còn lại là thân đồ → viền thành đa giác
function furnMask(S) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const q of S) { x0 = Math.min(x0, q[0], q[2]); y0 = Math.min(y0, q[1], q[3]); x1 = Math.max(x1, q[0], q[2]); y1 = Math.max(y1, q[1], q[3]); }
  const span = Math.max(x1 - x0, y1 - y0); if (!(span > 0)) return null;
  const c = span / 120, nx = Math.ceil((x1 - x0) / c) + 5, ny = Math.ceil((y1 - y0) / c) + 5, ox = x0 - 2.5 * c, oy = y0 - 2.5 * c;
  const g = new Uint8Array(nx * ny), id = (i, j) => j * nx + i;
  for (const q of S) { const L = Math.hypot(q[2] - q[0], q[3] - q[1]), n = Math.max(1, Math.ceil(L / (c * 0.5)));
    for (let t = 0; t <= n; t++) { const x = q[0] + (q[2] - q[0]) * t / n, y = q[1] + (q[3] - q[1]) * t / n, i = Math.floor((x - ox) / c), j = Math.floor((y - oy) / c);
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) g[id(i + di, j + dj)] = 1; } } // nét + nới 1 ô
  const out = new Uint8Array(nx * ny), st = [];
  for (let i = 0; i < nx; i++) { st.push(id(i, 0), id(i, ny - 1)); } for (let j = 0; j < ny; j++) { st.push(id(0, j), id(nx - 1, j)); }
  while (st.length) { const k = st.pop(); if (out[k] || g[k]) continue; out[k] = 1; const i = k % nx, j = (k - i) / nx;
    if (i > 0) st.push(k - 1); if (i < nx - 1) st.push(k + 1); if (j > 0) st.push(k - nx); if (j < ny - 1) st.push(k + nx); }
  const ins = (i, j) => i >= 0 && j >= 0 && i < nx && j < ny && !out[id(i, j)];
  // cạnh biên có hướng (thân đồ bên trái), nối thành vòng
  const nxt = new Map(), key = (i, j) => i + ',' + j, add1 = (a, b) => { const k = key(a[0], a[1]); if (!nxt.has(k)) nxt.set(k, []); nxt.get(k).push(b); };
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { if (!ins(i, j)) continue;
    if (!ins(i, j - 1)) add1([i, j], [i + 1, j]); if (!ins(i + 1, j)) add1([i + 1, j], [i + 1, j + 1]);
    if (!ins(i, j + 1)) add1([i + 1, j + 1], [i, j + 1]); if (!ins(i - 1, j)) add1([i, j + 1], [i, j]); }
  const rings = [];
  for (const [k0, arr] of nxt) while (arr.length) {
    let cur = k0.split(',').map(Number), b = arr.pop(); const R = [cur];
    for (let guard = 0; guard < 200000; guard++) { cur = b; const kk = key(cur[0], cur[1]); if (kk === k0) break; R.push(cur); const nb = nxt.get(kk); if (!nb || !nb.length) break; b = nb.pop(); }
    // bỏ điểm thẳng hàng
    const P = R.filter((p, i) => { const a = R[(i - 1 + R.length) % R.length], d = R[(i + 1) % R.length]; return (p[0] - a[0]) * (d[1] - p[1]) - (p[1] - a[1]) * (d[0] - p[0]) !== 0; });
    if (P.length >= 3) { const W = P.map((p) => [ox + p[0] * c, oy + p[1] * c]); if (ringArea(W) > 0) rings.push(W); } // vòng ngược chiều là lỗ (không có: đã lấp)
  }
  return rings.length ? rings : null;
}
// các vùng che hatch h: hình nằm lọt trong khung hatch (nhỏ hơn hatch), tâm nằm trong lòng hatch
function hvMasks(h, list = doc.ents, furn) { // furn: chỉ lấy đồ đạc (bảng kê lát sàn trừ đồ che), bỏ chữ, ký hiệu
  const hb = info(h).bb, out = [], HR = h.ho ? h.v : hvRing(h);
  for (const e of list) {
    if (e === h || !visible(e) || e.t === 'dim' || isWallL(e.L) || e.L === 'THACH-CAO' || e.fill === 'wall') continue;
    if (furn && (e.t === 'text' || e.t === 'leader' || (e.t === 'blk' && (KY_HIEU[e.k] || isTk(e))))) continue;
    const b = info(e).bb; if (b[2] < hb[0] || b[0] > hb[2] || b[3] < hb[1] || b[1] > hb[3]) continue; // thò ra ngoài hatch cũng được: chỉ tô trong lòng hatch
    if (b[2] - b[0] >= hb[2] - hb[0] - 1e-6 && b[3] - b[1] >= hb[3] - hb[1] - 1e-6) continue; // hình bao cả vùng (tường, khung phòng)
    if (!G.pointInPoly([(b[0] + b[2]) / 2, (b[1] + b[3]) / 2], HR)) continue;
    const m = hvMaskOf(e); if (m) out.push(...m);
  }
  return out;
}
// File nặng (Nam yêu cầu 13/12/2026, file 763 nghìn nét): trước đây mỗi lần vẽ lại, mỗi hatch quét cả bản vẽ tìm đồ che (99 hatch × 763 nghìn nét ≈ 7 giây).
// Giờ quét một lượt cho mọi hatch, nhớ lại theo số đời bản vẽ (docV); lúc vẽ chỉ lọc nhanh những món đang hiện. Kết quả che y như hvMasks.
let HV_CAND = { v: -1, m: new Map() };
function hvCands() {
  const v = docV(); if (HV_CAND.v === v) return HV_CAND.m;
  const m = new Map(), hs = [];
  for (const h of doc.ents) if (isUnder(h)) { const HR = h.ho ? h.v : hvRing(h); if (HR.length >= 3) hs.push({ h, hb: info(h).bb, HR, C: [] }); }
  if (hs.length) {
    // lưới thô theo khung các hatch: mỗi ô giữ các hatch phủ ô đó, mỗi hình chỉ thử các hatch ở ô chứa tâm nó (tâm phải nằm trong lòng hatch mới che)
    let X0 = Infinity, Y0 = Infinity, X1 = -Infinity, Y1 = -Infinity;
    for (const o of hs) { X0 = Math.min(X0, o.hb[0]); Y0 = Math.min(Y0, o.hb[1]); X1 = Math.max(X1, o.hb[2]); Y1 = Math.max(Y1, o.hb[3]); }
    const N = 64, cw = Math.max((X1 - X0) / N, 1e-9), ch = Math.max((Y1 - Y0) / N, 1e-9), cell = Array.from({ length: N * N }, () => []);
    const ci = (x) => Math.min(N - 1, Math.max(0, Math.floor((x - X0) / cw))), cj = (y) => Math.min(N - 1, Math.max(0, Math.floor((y - Y0) / ch)));
    for (const o of hs) for (let j = cj(o.hb[1]); j <= cj(o.hb[3]); j++) for (let i = ci(o.hb[0]); i <= ci(o.hb[2]); i++) cell[j * N + i].push(o);
    for (const e of doc.ents) {
      if (e.t === 'dim' || isWallL(e.L) || e.L === 'THACH-CAO' || e.fill === 'wall') continue;
      const b = info(e).bb, x = (b[0] + b[2]) / 2, y = (b[1] + b[3]) / 2; if (!(x >= X0 && x <= X1 && y >= Y0 && y <= Y1)) continue;
      const os = cell[cj(y) * N + ci(x)]; if (!os.length) continue;
      for (const o of os) { const hb = o.hb;
        if (e === o.h || x < hb[0] || x > hb[2] || y < hb[1] || y > hb[3]) continue;
        if (b[2] - b[0] >= hb[2] - hb[0] - 1e-6 && b[3] - b[1] >= hb[3] - hb[1] - 1e-6) continue; // hình bao cả vùng (tường, khung phòng)
        if (!G.pointInPoly([x, y], o.HR)) continue;
        const k = hvMaskOf(e); if (k) o.C.push(e, k);
      }
    }
  }
  for (const o of hs) if (o.C.length) m.set(o.h, o.C);
  HV_CAND = { v, m }; return m;
}
// vùng che hatch h, chỉ lấy hình thoả ok(e) (đang hiện, đang nằm trong danh sách vẽ)
function hvMasksOk(h, ok) { const C = hvCands().get(h), out = []; if (C) for (let i = 0; i < C.length; i += 2) if (ok(C[i])) out.push(...C[i + 1]); return out; }
// vẽ danh sách hình: hatch chạm vùng trước, rồi tô nền lên chỗ đồ đạc che (chỉ trong lòng hatch), rồi mới tới các hình khác
// hatch nằm dưới: hatch chạm vùng và mọi hình kín có hatch (trừ tường, cột) - vẽ trước, đồ đạc che lên
const isUnder = (e) => (e.ho && e.t === 'pl') || (isClosedEnt(e) && !e.col && !isWallL(e.L) && e.L !== 'COT' && e.L !== 'THACH-CAO' && e.fill !== 'wall' && !!hatchOf(e));
const HV_RING = new WeakMap();
function hvRing(h) { let R = HV_RING.get(h); if (!R) { try { R = ringOf(info(h).segs); } catch { R = []; } HV_RING.set(h, R); } return R; }
function drawList(c, V, list, bg, ok) { // ok(e): hình e có trong list không (truyền sẵn cho nhanh với list cả trăm nghìn hình)
  const hs = list.filter(isUnder);
  if (hs.length && !ok) { const S = new Set(list); ok = (e) => S.has(e) && visible(e); }
  if (hs.length) {
    const ar = (h) => { const b = info(h).bb; return (b[2] - b[0]) * (b[3] - b[1]); };
    hs.sort((a, b) => ar(b) - ar(a)); // to trước nhỏ sau: thảm, bục có hatch nằm trên sàn
    for (const h of hs) {
      drawEnt(c, V, h);
      const ms = hvMasksOk(h, ok), HR = h.ho ? h.v : hvRing(h); if (!ms.length || HR.length < 3) continue;
      c.save(); c.beginPath(); HR.forEach((q, i) => { const s = V.T(q); i ? c.lineTo(s[0], s[1]) : c.moveTo(s[0], s[1]); }); c.closePath(); c.clip('evenodd');
      c.fillStyle = bg; c.beginPath();
      for (const R of ms) { R.forEach((q, i) => { const s = V.T(q); i ? c.lineTo(s[0], s[1]) : c.moveTo(s[0], s[1]); }); c.closePath(); }
      c.fill('nonzero'); c.restore();
    }
  }
  drawPlain(c, V, list);
  for (const e of list) { const A = e.hl && hatchArrow(e); if (!A) continue; // mũi tên hướng lát: nằm trên cùng
    const CL = doc.layers.CHU, col = CL ? aci(CL.c || 7) : '#e11d48';
    c.save(); c.strokeStyle = c.fillStyle = col; c.lineWidth = V.lwmm ? 0.25 * V.lwmm : 1.4; c.setLineDash([]);
    c.beginPath(); for (const [a, b] of A.lines) { const p = V.T(a), q = V.T(b); c.moveTo(p[0], p[1]); c.lineTo(q[0], q[1]); } c.stroke();
    c.beginPath(); for (const tr of A.tris) tr.forEach((a, i) => { const p = V.T(a); i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1]); }); c.fill();
    const cc = V.T(A.c), rr = Math.abs(V.T([A.c[0] + A.r, A.c[1]])[0] - cc[0]); if (A.r) { c.beginPath(); c.arc(cc[0], cc[1], Math.max(1.5, rr), 0, G.TAU); c.fill(); }
    c.restore();
  }
}
// các hình còn lại (không phải hatch nằm dưới): nét trơn (line, arc, circle, polyline không hatch) liền nhau cùng màu, cùng nét, cùng kiểu nét
// gộp chung một lần stroke (file 763 nghìn nét: bớt hàng trăm nghìn lần đổi kiểu, stroke). Thứ tự vẽ giữ nguyên; hình khác vẽ như cũ bằng drawEnt.
const isPlainE = (e) => (e.t === 'line' || e.t === 'arc' || e.t === 'circle' || e.t === 'pl' || e.t === 'rect') && !e.sf && !e.ho && !hatchOf(e);
function drawPlain(c, V, list) {
  let rk = null, n = 0, dash = false;
  const flush = () => { if (n) c.stroke(); n = 0; if (dash) { c.setLineDash([]); dash = false; } rk = null; };
  // kiểu nét theo layer (hình không tự đặt màu, nét, kiểu nét riêng): tính một lần mỗi layer mỗi khung, so nhau bằng chính đối tượng
  const LS = new Map(), styleOf = (e) => {
    if (e.tc == null && !e.ci && !e.lw && !e.lt) { let st = LS.get(e.L); if (!st) { st = mkStyle(e); LS.set(e.L, st); } if (!e.ltsc && !e.lts || !st.lt) return st; }
    return mkStyle(e);
  };
  const mkStyle = (e) => { const color = colOf(e), lwE = lwOf(e), lw = V.lwmm ? Math.max(lwE || 0.13, 0.09) * V.lwmm : (lwE > 0.2 ? lwE * 7 : 1), lt = ltOf(e), S = lt ? (e.ltsc || SET.sc) * (e.lts || 1) : 0; return { color, lw, lt, S, key: color + '|' + lw + '|' + lt + '|' + S }; };
  const { k } = V, o0 = V.T([0, 0]), ox = o0[0], oy = o0[1]; // V.T(p) = [ox + p0·k, oy − p1·k]
  for (const e of list) {
    if (isUnder(e)) continue;
    if (!isPlainE(e)) { flush(); drawEnt(c, V, e); continue; }
    const st = styleOf(e);
    if (st !== rk && (!rk || st.key !== rk.key) || n >= 4000) {
      flush(); rk = st; c.strokeStyle = c.fillStyle = st.color; c.lineWidth = st.lw;
      const d = st.lt ? dashFor(st.lt, st.S, k) : []; c.setLineDash(d); dash = d.length > 0; c.lineCap = st.lt && LTYPES[st.lt] && LTYPES[st.lt].pat.includes(0) ? 'round' : 'butt';
      c.beginPath();
    } else rk = st;
    if (e.t === 'line') { c.moveTo(ox + e.a[0] * k, oy - e.a[1] * k); c.lineTo(ox + e.b[0] * k, oy - e.b[1] * k); } // nhanh: line chiếm phần lớn file nặng
    else pathSegs(c, V, info(e).segs);
    n++;
  }
  flush();
}
// lưu DXF: AutoCAD không có kiểu đồ che hatch, nên khoét chỗ đồ đạc ra khỏi hatch (lỗ ghép bằng đường nối ẩn)
function hvBake(h) {
  const ms = hvMasks(h); if (!ms.length) return h;
  let mp; try { mp = globalThis.polygonClipping.difference([[...h.v.map((q) => [q[0], q[1]]), [h.v[0][0], h.v[0][1]]]], ...ms.map((R) => [[...R, R[0]]])); } catch { return h; }
  const out = [];
  for (const pg of mp) {
    const rings = pg.map((r) => r.slice(0, -1)).filter((r) => r.length >= 3); if (!rings.length) continue;
    const v = rings.length > 1 ? G.bridgeHoles(rings[0], rings.slice(1)) : rings[0].map((q) => [q[0], q[1], 0]);
    if (v) out.push({ ...h, v: v.map((q) => [q[0], q[1], 0, 0]) });
  }
  return out.length ? out : h;
}
// ---------- Hatch tự Join (Nam yêu cầu 13/12/2026): nét rời hở nhau vài ly vẫn tự nối kín rồi hatch ----------
const HV_GAP = 5; // ly: nét hở nhau tới chừng này (hoặc ~5px trên màn khi thu nhỏ) vẫn coi là chạm
const gapTol = () => Math.max(HV_GAP, joinTol());
const ringLen = (R) => { let s = 0; for (let i = 0; i < R.length; i++) s += dist(R[i], R[(i + 1) % R.length]); return s; };
// vùng kín R có phải dải tường không: dày ước (2·diện tích / chu vi) ≤ 400 và dài hơn hẳn bề dày
function stripLike(R) {
  const A = Math.abs(ringArea(R)), P = ringLen(R), t = P > 0 ? 2 * A / P : 0; if (!(t > 20 && t <= 400)) return false;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const q of R) { x0 = Math.min(x0, q[0]); y0 = Math.min(y0, q[1]); x1 = Math.max(x1, q[0]); y1 = Math.max(y1, q[1]); }
  return Math.max(x1 - x0, y1 - y0) >= 3 * t;
}
// nét e nằm trọn trên viền vòng R (lệch ≤ tol)
function onRing(e, R, tol) {
  const F = flatSegs(info(e).segs); if (!F.length) return false;
  const dR = (x, y) => { let m = Infinity; for (let i = 0; i < R.length && m > tol; i++) m = Math.min(m, G.distSeg([x, y], { k: 'L', a: R[i], b: R[(i + 1) % R.length] })); return m; };
  return F.every((s) => dR(s[0], s[1]) <= tol && dR(s[2], s[3]) <= tol && dR((s[0] + s[2]) / 2, (s[1] + s[3]) / 2) <= tol);
}
// chuỗi đã nối kín → polyline kín thay chỗ các nét cũ. Dải tường thì thành tường (TUONG, ANSI31) như vẽ tay
function hjMake(c) {
  const e0 = c.parts[0], ring = c.v.map((p) => [p[0], p[1]]), wall = stripLike(ring);
  const n = { t: 'pl', ...styleOf(e0), v: c.v, cl: true }; if (e0.gid) n.gid = e0.gid;
  if (wall) { n.L = 'TUONG'; n.hatch = 'ANSI31'; ensureLayer('TUONG'); }
  const drop = new Set(c.parts.slice(1)); doc.ents = doc.ents.filter((x) => !drop.has(x));
  replaceEnt(e0, n); return { id: n.id, wall };
}
// chọn nét rời rồi bấm Hatch: chuỗi nào khép kín thì tự Join. Tường thì hatch luôn, hình khác thì mở bảng mẫu hatch. false: không chuỗi nào kín
function hatchJoinSel(es) {
  const plan = joinPlan(es, { tol: gapTol(), nb: false }).filter((c) => c.cl && c.v.length >= 3);
  if (!plan.length) return false;
  snapshot(); const made = plan.map(hjMake), walls = made.filter((m) => m.wall), rest = made.filter((m) => !m.wall), nParts = plan.reduce((s, c) => s + c.parts.length, 0);
  sel = new Set(rest.length ? rest.map((m) => m.id) : walls.map((m) => m.id)); joinMemo = null; afterChange(); refreshPrompt();
  toast(`Đã tự nối ${nParts} nét thành ${made.length} hình kín` + (walls.length ? `, ${walls.length} tường hatch ANSI31` : '') + (rest.length ? ', chọn mẫu hatch cho hình còn lại' : ''));
  if (rest.length) hatchPick();
  return true;
}
// Hatch chạm vùng chạm vào lòng tường vẽ bằng nét rời: nối các nét viền thành tường kín (TUONG, ANSI31). false: không phải trường hợp này
function hatchJoinFace(f, tol) {
  if (!stripLike(f.ring)) return false;
  const cands = doc.ents.filter((e) => visible(e) && canJoinEnt(e) && bbHit(info(e).bb, f.bb, tol) && onRing(e, f.ring, tol));
  if (!cands.length) return false;
  const plan = joinPlan(cands, { tol, nb: false });
  if (plan.length !== 1 || !plan[0].cl || plan[0].parts.length !== cands.length) return false;
  const A = Math.abs(ringArea(plan[0].v)); if (Math.abs(A - f.area) > Math.max(1, f.area * 0.02)) return false; // các nét viền chưa phủ hết vùng (vùng còn ăn vào hình khác)
  snapshot(); hjMake(plan[0]); joinMemo = null; afterChange();
  toast(`Đã tự nối ${cands.length} nét thành tường kín, hatch ANSI31`);
  return true;
}
const hvOpen = (es) => es.length > 0 && es.every((e) => e.t === 'line' || e.t === 'arc' || (e.t === 'pl' && !e.cl)); // chọn nét rời: nút hatch vào Hatch chạm vùng
// ---------- Đổ vật liệu (nút lô sơn trên thanh công cụ; Nam yêu cầu 14/12/2026) ----------
// Như Hatch chạm vùng nhưng biên chỉ là tường, vách TC, cột, nét đứt (và lỗ cửa); cột kín đứng trong phòng thành đảo (vùng chừa ra);
// đồ đạc nằm ở layer khác (block, nét nội thất) bỏ qua. Bản vẽ không có tường (nét phòng vẽ line thường) thì lấy layer của các nét bao gần điểm chạm.
let VL = (() => { try { return { k: 'MAP_XC_600X150_SOI', hs: 1, ...JSON.parse(LS.getItem('sadcu-dovl') || '{}') }; } catch { return { k: 'MAP_XC_600X150_SOI', hs: 1 }; } })();
const vlSave = () => LS.setItem('sadcu-dovl', JSON.stringify(VL));
const vlColE = (e) => isCol(e) || e.hatch === 'BTCT' || COL_RE.test(e.L || '') || (e.t === 'blk' && isColE(e));
const vlStrict = (e) => !e.ho && e.t !== 'text' && e.t !== 'dim' && !isRoomTag(e) && !doorBase(e) && (isWallE(e) || isTC(e) || vlColE(e) || (e.t !== 'blk' && LT_KHUAT.has(ltOf(e))));
// layer của nét gần nhất theo 4 phía quanh điểm chạm (bỏ block, chữ, dim, hatch): đó là layer nét phòng
function vlRayLayers(p) {
  const a = toW([0, H]), b = toW([W, 0]), win = [Math.min(a[0], p[0]), Math.min(a[1], p[1]), Math.max(b[0], p[0]), Math.max(b[1], p[1])];
  const best = [[Infinity, null], [Infinity, null], [Infinity, null], [Infinity, null]];
  for (const e of doc.ents) {
    if (!visible(e) || e.t === 'text' || e.t === 'dim' || e.t === 'blk' || e.ho || isRoomTag(e) || !bbHit(info(e).bb, win)) continue;
    for (const s of flatSegs(info(e).segs)) {
      const [x0, y0, x1, y1] = s;
      if ((y0 > p[1]) !== (y1 > p[1])) { const x = x0 + (p[1] - y0) * (x1 - x0) / (y1 - y0), d = x - p[0], k = d > 0 ? 0 : 1; if (Math.abs(d) < best[k][0]) best[k] = [Math.abs(d), e.L]; }
      if ((x0 > p[0]) !== (x1 > p[0])) { const y = y0 + (p[0] - x0) * (y1 - y0) / (x1 - x0), d = y - p[1], k = d > 0 ? 2 : 3; if (Math.abs(d) < best[k][0]) best[k] = [Math.abs(d), e.L]; }
    }
  }
  return new Set(best.filter((q) => q[1] != null).map((q) => q[1]));
}
// vùng đổ vật liệu quanh p: { f, rings (vòng ngoài + lỗ), area, isl (số đảo), shut, loose }
function vlFace(p) {
  let pick = vlStrict, f = null, shut = false, loose = false;
  const tryP = (pk) => {
    let r = regionAt(p, false, null, true, undefined, pk);
    if (!r && doc.ents.some((x) => isSwingDoor(x) && !x.ng)) { r = regionAt(p, false, null, 2, undefined, pk); if (r) shut = true; }
    if (!r) r = regionAt(p, false, null, true, gapTol(), pk);
    return r;
  };
  f = tryP(pick);
  if (!f) { const Ls = vlRayLayers(p); if (Ls.size) { pick = (e) => vlStrict(e) || (e.t !== 'blk' && !e.ho && !doorBase(e) && Ls.has(e.L)); f = tryP(pick); } }
  if (!f) { f = tryP(null); loose = !!f; pick = (e) => vlStrict(e); }
  if (!f) return null;
  const outer = hvSimplify(f.ring); if (outer.length < 3) return null;
  // đảo: hình kín (cột, khối tường đứng riêng…) cùng loại biên nằm trong vùng; nét rời khép kín cũng nhận (cột vẽ 4 line)
  const holes = [], opens = [];
  for (const e of doc.ents) {
    if (!visible(e) || !pick(e) || !bbHit(info(e).bb, f.bb)) continue;
    if (e.t === 'blk' || isClosedEnt(e)) { const R = flatSegs(info(e).segs).map((s) => [s[0], s[1]]); if (R.length >= 3) holes.push(R); }
    else if (canJoinEnt(e)) opens.push(e);
  }
  if (opens.length) for (const c of joinPlan(opens, { tol: gapTol(), nb: false })) if (c.cl && c.v.length >= 3) holes.push(c.v.map((q) => [q[0], q[1]]));
  const A0 = Math.abs(ringArea(outer));
  const isl = holes.filter((R) => { const A = Math.abs(ringArea(R)); if (!(A > 1 && A < A0 * 0.9)) return false; let cx = 0, cy = 0; for (const q of R) { cx += q[0]; cy += q[1]; } return G.pointInPoly([cx / R.length, cy / R.length], outer); });
  let rings = [outer];
  if (isl.length) {
    try {
      const cl = (R) => [...R, R[0]];
      const mp = globalThis.polygonClipping.difference([cl(outer)], ...isl.map((R) => [cl(R)]));
      const pgs = mp.map((pg) => pg.map((r) => r.slice(0, -1)).filter((r) => r.length >= 3)).filter((pg) => pg.length);
      const pg = pgs.find((g) => G.pointInPoly(p, g[0])) || pgs.sort((x, y) => Math.abs(ringArea(y[0])) - Math.abs(ringArea(x[0])))[0];
      if (pg) rings = pg;
    } catch { rings = [outer]; }
  }
  const area = rings.reduce((s, R, i) => s + (i ? -1 : 1) * Math.abs(ringArea(R)), 0);
  return { f, rings, area, isl: rings.length - 1, shut, loose };
}
function hvTool(opts) {
  const vl = !!opts.vl, P = vl ? VL : HV, pSave = vl ? vlSave : hvSave; // vl: đổ vật liệu (nút lô sơn), nhớ mẫu riêng
  if (opts.k) { P.k = opts.k; P.hs = opts.hs || 1; pSave(); }
  let flash = null, n = 0, cur = null; // flash: vùng vừa hatch (viền xanh một lúc). cur: id vùng đang chỉnh (vừa đổ hoặc vừa chạm)
  const tgt = () => { const e = cur != null ? byId(cur) : null; return e && !lkd(e) && e.ho && isClosedEnt(e) && hatchOf(e) ? e : null; };
  const scale = (f) => { // tỷ lệ mẫu: vùng đang chỉnh đổi ngay, vùng đổ tiếp theo cũng theo
    const e = tgt(), v = Math.min(64, Math.max(1 / 64, (e ? e.hs || 1 : P.hs) * f)), hs = Math.abs(v - 1) < 1e-9 ? 1 : v; P.hs = hs; pSave();
    if (e) { snapshot(); const ne = { ...e }; if (hs === 1) delete ne.hs; else ne.hs = hs; replaceEnt(e, ne); afterChange(); }
    refreshPrompt(); redraw();
  };
  const T = {
    btn: vl ? 'dovl' : 'hvung', endKeys: true, grips: false, idle: () => true, wideChips: true, // thanh gợi ý trải gần hết bề ngang điện thoại để chip gọn 2 dòng
    prompt: () => {
      const t = vl ? (n ? `Đã đổ ${n} vùng · chạm tiếp phòng khác, chạm vùng đã đổ là đổi vật liệu` : 'Đổ vật liệu: chạm vào lòng phòng · tường, nét đứt làm biên, cột chừa ra, đồ đạc bỏ qua')
        : n ? `Đã hatch ${n} vùng · chạm tiếp vùng khác, chạm vùng đã hatch là đổi mẫu` : 'Hatch: chạm vào lòng vùng kín (phòng vẽ bằng line rời cũng được)';
      const M = (t, f, on, aria) => ({ t, f, on, more: true, aria });
      const pl = (isMap(P.k) ? (vl ? '' : 'Map ') : 'Mẫu ') + patLabel(P.k), chips = [{ t: (innerWidth < 1181 && pl.length > 11 ? pl.slice(0, 10).trimEnd() + '…' : pl) + (P.hs !== 1 ? ' ×' + (P.hs >= 1 ? P.hs : '1/' + Math.round(1 / P.hs)) : ''), on: !!$('hpick'), f: () => hatchPick(T) }];
      // chỉnh ngay vùng vừa đổ hoặc vừa chạm (Nam 14/12/2026): tỷ lệ, xoay mẫu, xoá ở ngoài mặt; gốc lát, hướng lát… gom vào Thêm ▾
      const e = tgt();
      chips.push({ t: '−', aria: 'Mẫu nhỏ lại một nửa', f: () => scale(0.5) }, { t: '+', aria: 'Mẫu to gấp đôi', f: () => scale(2) });
      if (e) {
        chips.push({ t: '90°', aria: 'Xoay mẫu 90 độ', f: () => hatchRot90([e]) }, { t: 'Xoá vùng', f: () => { snapshot(); doc.ents = doc.ents.filter((x) => x !== e); cur = null; flash = null; n = Math.max(0, n - 1); afterChange(); refreshPrompt(); redraw(); toast('Đã xoá vùng vừa chọn'); } });
        chips.push(M('Gốc lát', () => setTool('hporg', { ids: [e.id] })));
        chips.push(M('Hướng lát', () => hatchArrowToggle([e]), !!e.hl));
        if (e.hl) chips.push(M('Mũi tên nhỏ', () => hatchArrowSize([e], 0.8)), M('Mũi tên to', () => hatchArrowSize([e], 1.25)));
      }
      chips.push(M('Ghi m² sàn', () => { LSO.lab = LSO.lab === false; saveLs(); refreshPrompt(); toast(LSO.lab ? 'Hatch sàn xong là ghi tên vật liệu + m² vào lòng phòng' : 'Thôi tự ghi vật liệu + m² vào phòng'); }, LSO.lab !== false));
      if (n) chips.push(M('Bảng kê', () => setTool('lsb')), { ...nlChip(), more: true });
      chips.push(finishBtn(() => setTool('sel')));
      return [t, chips];
    },
    get pat() { return P; },
    noVung: vl, // bảng mẫu mở từ đây không cần chip Chạm vùng
    setPat(k, hs) { // chọn mẫu trong bảng: vùng đang chỉnh (vừa đổ, vừa chạm) đổi luôn (Nam 18/12/2026), vùng đổ tiếp theo cũng theo
      if (k) P.k = k; if (hs) P.hs = hs; pSave();
      const e = tgt();
      if (e && (e.hatch !== P.k || (e.hs || 1) !== P.hs)) {
        snapshot(); const ne = { ...e, hatch: P.k }; if (P.hs !== 1) ne.hs = P.hs; else delete ne.hs;
        if (k && canAlign(P.k)) { delete ne.po; const po = hatchAlign(ne, P.k); ne.po = po || e.po; }
        replaceEnt(e, ne); afterChange(); flash = ne.v; redraw();
      }
      refreshPrompt();
    },
    down() {},
    move() {},
    up(sp) {
      const wp = toW(sp);
      // chạm vào hatch-vùng đã có: đổi mẫu, to nhỏ theo mẫu đang chọn
      const old = doc.ents.find((e) => e.ho && e.t === 'pl' && visible(e) && !lkd(e) && bbHit(info(e).bb, [wp[0], wp[1], wp[0], wp[1]]) && G.pointInPoly(wp, e.v));
      if (old) {
        // chạm vùng đã đổ (Nam 18/12/2026): mở bảng map, bảng đánh dấu vật liệu đang có, chọn cái khác là vùng này đổi luôn
        cur = old.id; flash = old.v; P.k = old.hatch; P.hs = old.hs || 1; pSave();
        const hp = $('hpick'); if (hp) hp.remove(); hatchPick(T);
        refreshPrompt(); redraw(); toast('Đang chỉnh ' + patLabel(old.hatch) + ' · chọn vật liệu khác trong bảng là vùng này đổi luôn'); return;
      }
      if (vl) { T.fill(wp); return; }
      let f = regionAt(wp, false, null, true), shut = false, gap = 0;
      if (!f && doc.ents.some((x) => isSwingDoor(x) && !x.ng)) { f = regionAt(wp, false, null, 2); shut = !!f; } // cửa ra ngoài chưa có gì khép: sàn dừng ở mép cửa như cũ
      if (!f) { gap = gapTol(); f = regionAt(wp, false, null, true, gap); } // nét hở nhau vài ly vẫn nhận là kín
      if (f && hatchJoinFace(f, gap || 0.5)) { flash = f.ring; n++; refreshPrompt(); redraw(); return; } // lòng tường vẽ bằng nét rời: tự Join thành tường
      if (!f) { if (n) toast('Xong hatch, về Chọn'); else toast('Chỗ này chưa khép kín nên chưa hatch được. Xem lại chỗ nối các nét'); setTool('sel'); return; }
      const outer = hvSimplify(f.ring); if (outer.length < 3) return;
      const v = outer.map((p) => [p[0], p[1], 0]); // hatch cả vùng, nằm dưới cùng: đồ đạc đặt lên tự che
      const e = { t: 'pl', cl: true, ho: 1, v: v.map((p) => [p[0], p[1], 0, 0]), hatch: HV.k, L: 'HATCH' };
      if (HV.hs !== 1) e.hs = HV.hs;
      const po = hatchAlign(e, HV.k); if (po) e.po = po; else e.po = [outer[0][0], outer[0][1]]; // ván, gạch: tự canh ít mẩu vụn; mẫu khác: gốc ở góc vùng
      snapshot(); addEnt(e); if (LSO.lab !== false) lsLabAdd([e]); afterChange(); // sàn: ghi luôn vật liệu + m² vào lòng phòng
      flash = e.v; cur = e.id; n++; refreshPrompt(); redraw();
      toast((isMap(HV.k) ? `Đã tô ${patLabel(HV.k)} ${fmtM2(f.area)} m², kéo nút gốc lát để đặt viên đầu, ↑ xoay` : `Đã hatch ${fmtM2(f.area)} m², hatch nằm dưới, đồ đạc đè lên che`) + (shut ? '. Sàn tràn qua cửa thì hở ra ngoài, nên dừng ở mép cửa' : ''));
    },
    fill(wp) { // đổ vật liệu: vùng theo tường, nét đứt; cột trong phòng thành lỗ
      const r = vlFace(wp);
      if (!r) { if (n) { setTool('sel'); toast('Xong đổ vật liệu, về Chọn'); return; } toast('Chỗ này chưa khép kín bằng tường hay nét đứt. Vẽ thêm nét đứt ngăn khu vực rồi chạm lại'); return; } // đã đổ xong 1 vùng mà chạm ra ngoài: về Chọn
      const [outer, ...holes] = r.rings;
      const v = holes.length ? G.bridgeHoles(outer, holes) : outer.map((q) => [q[0], q[1], 0]); if (!v) return;
      const e = { t: 'pl', cl: true, ho: 1, vl: 1, v: v.map((q) => [q[0], q[1], 0, 0]), hatch: P.k, L: 'HATCH' }; // vl: đổ vật liệu, sửa biên thì dò lại kiểu đổ vật liệu
      if (P.hs !== 1) e.hs = P.hs;
      const po = hatchAlign(e, P.k); e.po = po || [outer[0][0], outer[0][1]];
      snapshot(); addEnt(e); if (LSO.lab !== false) lsLabAdd([e]); afterChange(); // sàn: ghi luôn vật liệu + m² vào lòng phòng
      flash = e.v; cur = e.id; n++; refreshPrompt(); redraw();
      toast(`Đã đổ ${patLabel(P.k)} ${fmtM2(r.area)} m²` + (r.isl ? `, chừa ${r.isl} cột` : '') + (r.loose ? '. Không thấy tường, nét đứt bao quanh nên lấy mọi nét' : '') + (r.shut ? '. Sàn tràn qua cửa thì hở ra ngoài, nên dừng ở mép cửa' : ''));
    },
    endKey() { return false; },
    cancel() {},
    end() { const hp = $('hpick'); if (hp && hp.dataset.tool) hp.remove(); },
    draw(c) {
      if (!flash) return;
      c.save(); c.strokeStyle = isLight() ? '#0b8f55' : '#2bf598'; c.lineWidth = 2; c.setLineDash([6, 4]); c.beginPath();
      flash.forEach((q, i) => { const s = toS(q); i ? c.lineTo(s[0], s[1]) : c.moveTo(s[0], s[1]); }); c.closePath(); c.stroke(); c.restore();
    },
  };
  return T;
}
// ---------- cao độ tự đọc số: mốc ±0.000 + ký hiệu cote đặt đâu số tự ra theo chênh Y (mét, 3 số lẻ) ----------
// cote có e.lv: mốc { m: 1, v: cao độ mốc (m) }; cote tự đọc { id: id mốc }. Cote không có lv là gõ tay (mặt bằng, cốt sàn)
const isCote = (e) => e && e.t === 'blk' && e.k === 'cote';
const isDatum = (e) => isCote(e) && e.lv && e.lv.m;
const fmtLv = (v) => { const r = Math.round(v * 1000) / 1000; return Math.abs(r) < 0.0005 ? '±0.000' : (r > 0 ? '+' : '-') + Math.abs(r).toFixed(3); };
const parseLv = (str) => { const v = Number(String(str).replace('±', '').replace(',', '.').trim()); if (!isFinite(v)) return null; return Math.abs(v) >= 100 ? v / 1000 : v; }; // gõ 3520 hiểu là mm, gõ 3.52 là mét
const lvOf = (D, p) => D.lv.v + (p[1] - D.p[1]) / 1000;
const nearDatum = (ds, p) => { let b = null, bd = Infinity; for (const d of ds) { const k = Math.hypot(d.p[0] - p[0], d.p[1] - p[1]); if (k < bd) { bd = k; b = d; } } return b; };
// mốc, cote đổi chỗ thì số tự đổi. Copy cả hình lẫn mốc thì cote bản copy theo mốc bản copy. Mốc bị xoá thì theo mốc gần nhất
function levelFollow(pre) {
  const ds = [], cs = [];
  for (const e of doc.ents) if (isCote(e) && e.lv) (e.lv.m ? ds : cs).push(e);
  if (!ds.length && !cs.length) return;
  const put = (o, n) => { const ne = replaceEnt(o, n); if (dimPre && dimPre.doc === doc) dimPre.m.set(ne.id, ne); };
  for (const d of ds) { const s = fmtLv(d.lv.v); if (d.s !== s) put(d, { ...d, s }); }
  const fresh = pre && pre.doc === doc ? (id) => !pre.m.has(id) : () => false;
  const newDs = ds.filter((d) => fresh(d.id)), byD = new Map(ds.map((d) => [d.id, d]));
  for (const c of cs) {
    let D = byD.get(c.lv.id);
    if (newDs.length && fresh(c.id) && !(D && fresh(D.id))) D = nearDatum(newDs, c.p);
    if (!D) D = nearDatum(ds, c.p);
    if (!D) continue; // chưa có mốc nào: giữ số cũ
    const s = fmtLv(lvOf(D, c.p));
    if (s !== c.s || c.lv.id !== D.id) put(c, { ...c, s, lv: { id: D.id } });
  }
}
// lưu DXF: tham số cote vào XDATA (APPID SADCU). Mốc ghi id của nó (i), cote tự đọc ghi id mốc (d) để mở lại nối đúng mốc
const cotePack = (e) => { const o = { u: e.u, th: e.th, s: e.s || '' }; if (e.mx === -1) o.mx = 1; if (e.lv && e.lv.m) { o.m = 1; o.v = e.lv.v; o.i = e.id; } else if (e.lv) o.d = e.lv.id; return 'COTE:' + JSON.stringify(o).replace(/[^\x20-\x7e]/g, (c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0')); }; // XDATA chỉ ghi ASCII: ± thành \u00b1
// mở DXF: dxf.js trả cote có lv.o (id mốc lúc lưu) hoặc lv.id = id mốc lúc lưu → đổi sang id mới; mốc không còn thì theo mốc gần nhất
function coteRelink() {
  const map = new Map(); let n = 0;
  for (const e of doc.ents) if (isCote(e) && e.lv) { n++; if (e.lv.m) { if (e.lv.o != null && !map.has(e.lv.o)) map.set(e.lv.o, e.id); delete e.lv.o; } }
  for (const e of doc.ents) if (isCote(e) && e.lv && !e.lv.m) e.lv.id = map.has(e.lv.id) ? map.get(e.lv.id) : -1;
  return n;
}
let LVMODE = LS.getItem('sadcu-cote') === 'tay' ? 'tay' : 'tu';
function levelTool() {
  let cur = null, newD = false, dv = 0, mv = 0, n = 0;
  const datums = () => doc.ents.filter((e) => isDatum(e) && visible(e));
  const wantD = () => LVMODE === 'tu' && (newD || !datums().length);
  const mk = (p, s, lv) => ({ t: 'blk', k: 'cote', p: [p[0], p[1]], a: 0, u: SET.sc, th: SET.txt * SET.sc, s, ...(lv ? { lv } : {}) });
  const ghost = (p) => {
    if (wantD()) return { e: mk(p, fmtLv(dv), { m: 1, v: dv }) };
    if (LVMODE === 'tay') return { e: mk(p, fmtLv(mv)) };
    const D = nearDatum(datums(), p); return { e: mk(p, fmtLv(lvOf(D, p)), { id: D.id }), D };
  };
  const setMode = (m) => { LVMODE = m; LS.setItem('sadcu-cote', m); newD = false; kpBuf = ''; refreshPrompt(); redraw(); };
  const T = {
    btn: 'dim', endKeys: true, grips: false, ownDbl: true,
    get num() { return LVMODE === 'tay' || wantD(); }, // tự đọc số thì khỏi bật bàn phím số cho đỡ che bản vẽ
    kpLab: () => wantD() ? 'Cao độ mốc (m)' : 'Cao độ (m)',
    kpQuiet: () => wantD(), // đặt mốc: thường là ±0.000, khỏi bật bàn phím che bản vẽ (chạm ô số để gõ mốc khác 0)
    idle: () => !newD,
    prompt: () => {
      const chips = [{ t: 'Tự đọc', on: LVMODE === 'tu', f: () => setMode('tu') }, { t: 'Gõ tay', on: LVMODE === 'tay', f: () => setMode('tay') }];
      if (LVMODE === 'tu' && datums().length) chips.push({ t: 'Mốc mới', on: newD, f: () => { newD = !newD; dv = 0; refreshPrompt(); redraw(); } });
      chips.push({ t: 'Dim', f: () => setTool('dim') });
      chips.push(finishBtn(() => setTool('sel')));
      let t;
      if (wantD()) t = `Chạm điểm làm mốc ${fmtLv(dv)} (nền, cốt sàn tầng 1)${dv ? '' : '. Mốc khác 0 thì gõ số trước, ví dụ 3.3'}`;
      else if (LVMODE === 'tay') t = `Mặt bằng: gõ cao độ (m) rồi chạm chỗ đặt, đang ghi ${fmtLv(mv)}`;
      else t = n ? `Đã ghi ${n} cao độ. Chạm tiếp lên sàn, mái, nền; chuột phải, Space, Esc là xong` : 'Chạm lên mặt nền, sàn, mái: số tự ra theo mốc. Dời ký hiệu là số tự đổi';
      return [t, chips];
    },
    down() {},
    move(sp) { snapRes = snapAt(sp); cur = snapRes.p; redraw(); },
    up(sp) {
      const p = snapAt(sp).p, g = ghost(p);
      snapshot(); const e = addEnt(g.e, 'ann'); afterChange();
      if (wantD()) { newD = false; dv = 0; toast(`Đã đặt mốc ${e.s}. Chạm tiếp lên sàn, mái, nền để ghi cao độ`); }
      else n++;
      cur = p; refreshPrompt(); redraw();
    },
    number(str) {
      const v = parseLv(str); if (v == null) return false;
      if (wantD()) dv = v; else mv = v;
      refreshPrompt(); redraw(); return true;
    },
    endKey() { if (newD) { newD = false; refreshPrompt(); return true; } return false; },
    undoStep() { if (newD) { newD = false; refreshPrompt(); return true; } return false; },
    cancel() { newD = false; },
    draw(c, V) {
      const LB = { bg: 'rgba(192,38,211,.92)' };
      if (LVMODE === 'tu') for (const d of datums()) { const s = toS(d.p); if (s[0] > -50 && s[0] < W + 50 && s[1] > -50 && s[1] < H + 50) label(c, s[0] - 24, s[1] + 14, 'Mốc', LB); }
      if (!cur) return; const g = ghost(cur);
      if (g.D) { const a = toS(g.D.p), b = toS(cur); c.save(); c.strokeStyle = C_GUIDE(); c.lineWidth = 1; c.setLineDash([4, 5]); c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(a[0], b[1]); c.lineTo(b[0], b[1]); c.stroke(); c.restore(); }
      for (const k of blkKids(g.e)) drawEnt(c, V, k, { color: C_PRE(), lwpx: 1.4 });
    },
  };
  return T;
}
// ---------- gióng dựng mặt cắt, mặt đứng từ mặt bằng (kiểu XLINE): vuốt đường cắt A-A có mũi tên hướng nhìn, chạm chỗ đặt cốt ±0.000 là ra gióng đứng + đường cao độ ----------
// gióng là line layer GIONG (e.gi = 'v' gióng đứng | 'h' đường cao độ), mỗi lần đặt là một nhóm (gid). Ký hiệu đường cắt ở layer MAT-CAT (e.mcs = chữ A, B…).
// cote: mốc ±0.000 + cote tự đọc theo mốc (dời đường nền là số tự đổi). Mặt cắt đặt ngay dưới mặt bằng khi mũi tên chỉ lên: gióng nối thẳng từ mặt bằng xuống
const GI = Object.assign({ m: 'mc', ht: 3300, nt: 1, bau: 900, lt: 2200, nen: -0.45, kh: true }, JSON.parse(LS.getItem('sadcu-giong') || '{}'));
const saveGI = () => LS.setItem('sadcu-giong', JSON.stringify(GI));
const GI_LAB = { ht: 'Cao tầng (mm)', nt: 'Số tầng', bau: 'Bậu cửa sổ (mm)', lt: 'Lanh tô (mm)', nen: 'Cốt nền ngoài (m)' };
const GI_PRI = { x: 5, w: 4, d: 3, c: 2, s: 1 };
const isColE = (e) => {
  if (e.t === 'dim' || e.t === 'text' || isGridL(e) || isBub(e) || doorBase(e)) return false;
  if (!(e.t === 'rect' || e.t === 'circle' || (e.t === 'pl' && e.cl) || e.t === 'blk')) return false;
  const b = info(e).bb, w = b[2] - b[0], h = b[3] - b[1]; if (w < 100 || h < 100 || w > 1500 || h > 1500 || Math.max(w, h) > 4 * Math.min(w, h)) return false;
  const it = e.t === 'blk' ? (ITEM[e.k] || {}) : {};
  return !!(e.hatch || e.sf || (e.fill && e.fill !== 'wall') || COL_RE.test(e.L || '') || (e.t === 'blk' && (COL_RE.test(e.k) || COL_RE.test(it.name || ''))));
};
const giSkip = (e) => !visible(e) || hide.has(e.id) || e.L === 'GIONG' || e.L === 'MAT-CAT' || e.t === 'text' || e.t === 'dim' || isRoomTag(e) || isBub(e) || isCote(e) || (BE && e.id === BE.inst.id);
const giHole = (e) => doorHole(e) || (e.w ? (() => { const ux = dir(e.a || 0), uy = perp(ux), P = (x, y) => add(e.p, add(mul(ux, x), mul(uy, y))), dd = (e.d || 100) / 2; return { t: 'pl', cl: true, v: [P(-e.w / 2, -dd), P(e.w / 2, -dd), P(e.w / 2, dd), P(-e.w / 2, dd)] }; })() : null);
// các điểm cần thả gióng. Mặt cắt: chỗ đường cắt cắt qua mép tường, lỗ cửa, cột, trục, thang. Mặt đứng: mọi góc tường, mép cửa, cột, thang nhìn thấy được từ phía mũi tên
function giongHits(a, b, d, m) {
  const r = [d[1], -d[0]], out = [], stairs = new Set(); let win = false, door = false;
  const F = { k: 'L', a, b }, push = (p, k) => out.push({ p: [p[0], p[1]], k });
  if (m === 'mc') {
    const fb = [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])];
    for (const e of doc.ents) {
      if (giSkip(e) || !bbHit(info(e).bb, fb, 1)) continue;
      const db = doorBase(e);
      if (db) { const h = giHole(e); if (!h) continue; let hit = false; for (const g of G.segsOf(h)) for (const x of G.intersect(F, g)) { push(x, 'd'); hit = true; } if (hit) { if (db === 'cua-so') win = true; else door = true; } continue; }
      const k = isWallE(e) ? 'w' : isAxisE(e) || isGridL(e) ? 'x' : isStair(e) ? 's' : isColE(e) ? 'c' : null; if (!k) continue;
      let hit = false; for (const g of info(e).segs) for (const x of G.intersect(F, g)) { push(x, k); hit = true; }
      if (hit && k === 's') stairs.add(e);
    }
  } else {
    const s0 = Math.min(dot(a, r), dot(b, r)) - 1, s1 = Math.max(dot(a, r), dot(b, r)) + 1;
    const inR = (p) => { const s = dot(p, r); return s >= s0 && s <= s1 && dot(sub(p, a), d) > 0.5; };
    const WS = []; for (const e of doc.ents) if (!giSkip(e) && isWallE(e) && !doorBase(e)) for (const g of info(e).segs) if (g.k === 'L' || g.k === 'A') WS.push(g);
    const ends = (g) => g.k === 'L' ? [g.a, g.b] : g.k === 'A' ? [g.p, g.q] : [];
    const seen = (p) => { // tia từ điểm về phía người nhìn không vướng mặt tường nào
      const t = dot(sub(p, a), d), R = { k: 'L', a: sub(p, mul(d, 1)), b: sub(p, mul(d, t)) };
      const rb = [Math.min(R.a[0], R.b[0]), Math.min(R.a[1], R.b[1]), Math.max(R.a[0], R.b[0]), Math.max(R.a[1], R.b[1])];
      for (const g of WS) { if (ends(g).some((q) => dist(q, p) < 1)) continue; const gb = G.bboxSegs([g]); if (!bbHit(gb, rb, 1)) continue; if (G.intersect(R, g).length) return false; }
      return true;
    };
    for (const e of doc.ents) {
      if (giSkip(e)) continue;
      const db = doorBase(e);
      if (db) { const h = giHole(e); if (!h) continue; let hit = false; for (const p of h.v) if (inR(p) && seen(p)) { push(p, 'd'); hit = true; } if (hit) { if (db === 'cua-so') win = true; else door = true; } continue; }
      if (isAxisE(e) || isGridL(e)) { // trục chạy theo hướng nhìn
        if (e.t !== 'line') continue; const v = sub(e.b, e.a), L = len(v); if (L < 1 || Math.abs(crs(v, d)) / L > 0.0175) continue;
        const s = dot(e.a, r); if (s >= s0 && s <= s1) push(e.a, 'x'); continue;
      }
      const k = isWallE(e) ? 'w' : isStair(e) ? 's' : isColE(e) ? 'c' : null; if (!k) continue;
      let hit = false; const ps = k === 'c' ? (() => { const B = info(e).bb; return [[B[0], B[1]], [B[2], B[1]], [B[2], B[3]], [B[0], B[3]]]; })() : info(e).segs.flatMap(ends);
      for (const p of ps) if (inR(p) && seen(p)) { push(p, k); hit = true; }
      if (hit && k === 's') stairs.add(e);
    }
  }
  // gộp điểm trùng chỗ (lệch dưới 1mm theo phương ngang mặt cắt), giữ loại ưu tiên (trục > tường > cửa > cột > thang)
  const srt = out.map((q) => ({ ...q, s: dot(q.p, r) })).sort((x, y) => x.s - y.s), pts = [];
  for (const q of srt) { const l = pts[pts.length - 1]; if (l && q.s - l.s < 1) { if (GI_PRI[q.k] > GI_PRI[l.k] || (GI_PRI[q.k] === GI_PRI[l.k] && dot(q.p, d) < dot(l.p, d))) pts[pts.length - 1] = q; } else pts.push(q); }
  return { pts, r, win, door, stairs: [...stairs], Z: giongLevels(win, door, [...stairs]) };
}
// các cao độ (mm so với ±0.000): nền ngoài, ±0, bậu, lanh tô, sàn từng tầng, đáy và đỉnh thang, cote đã ghi tay trên mặt bằng
function giongLevels(win, door, stairs) {
  const Z = [], put = (z, k) => { if (isFinite(z)) Z.push({ z: Math.round(z), k }); };
  put(0, 'o'); if (GI.nen) put(GI.nen * 1000, 'n');
  for (let i = 0; i < Math.max(1, GI.nt); i++) { const b0 = i * GI.ht; if (win) put(b0 + GI.bau, 'b'); if (win || door) put(b0 + GI.lt, 'l'); put(b0 + GI.ht, 't'); }
  for (const S of stairs) { const c = stCalc(S.st); put(c.z0 * 1000, 's'); put(c.z1 * 1000, 's'); }
  for (const e of doc.ents) if (isCote(e) && !e.lv && visible(e)) { const v = parseLv(e.s); if (v != null && Math.abs(v) < 300) put(v * 1000, 'p'); }
  const KP = { o: 6, t: 5, n: 4, s: 3, p: 2, l: 1, b: 0 }, out = [];
  for (const q of Z.sort((x, y) => x.z - y.z)) { const l = out[out.length - 1]; if (l && q.z - l.z < 1) { if (KP[q.k] > KP[l.k]) out[out.length - 1] = q; } else out.push(q); }
  return out;
}
const giLetter = () => { let mx = 0; for (const e of doc.ents) if (e.mcs) { const s = String(e.mcs).toUpperCase(); let v = 0; for (const ch of s) v = v * 26 + (ch.charCodeAt(0) - 64); if (v > mx) mx = v; } let v = mx + 1, s = ''; while (v > 0) { const k = (v - 1) % 26; s = String.fromCharCode(65 + k) + s; v = Math.floor((v - 1) / 26); } return s; };
const giAligned = (d) => Math.abs(d[0]) < 1e-9 && d[1] > 0;
// dựng hình: gióng đứng, đường cao độ, chữ bậu / lanh tô (layer GIONG), cote, tên mặt cắt, ký hiệu đường cắt trên mặt bằng
function giongBuild(F, d, h, at, lt) {
  const u = SET.sc, g = 8 * u, r = h.r, al = giAligned(d);
  const ss = h.pts.map((q) => dot(q.p, r)), smin = Math.min(...ss), smax = Math.max(...ss); // đường cao độ chỉ dài quá gióng ngoài cùng 1 khoảng hàng
  const X = (p) => al ? p[0] : at[0] + g + dot(p, r) - smin, y0 = at[1];
  const zs = h.Z.map((q) => q.z), top = y0 + Math.max(...zs) + 2 * g, bot = y0 + Math.min(...zs) - g;
  const xl = al ? smin - g : at[0], xr = al ? smax + g : at[0] + 2 * g + smax - smin;
  const gi = [], ann = [], mark = [];
  for (const q of h.pts) { const x = X(q.p), y1 = al ? Math.max(q.p[1], top) : top; gi.push({ t: 'line', a: [x, y1], b: [x, bot], L: 'GIONG', gi: 'v', ...(q.k === 'x' ? { lt: 'center' } : {}) }); }
  const NAME = { b: 'bậu cửa', l: 'lanh tô' };
  for (const q of h.Z) {
    const y = y0 + q.z; gi.push({ t: 'line', a: [xl, y], b: [xr, y], L: 'GIONG', gi: 'h', ...(q.k === 'o' ? {} : { lt: 'dash' }) });
    if (NAME[q.k]) gi.push({ t: 'text', p: [xl, y + 0.8 * u], h: 2 * u, a: 0, s: `${NAME[q.k]} ${fmtLv(q.z / 1000)}`, at: 'bl', L: 'GIONG' });
    else ann.push({ t: 'blk', k: 'cote', p: [xr, y], a: 0, u, th: SET.txt * u, s: fmtLv(q.z / 1000), L: 'CHU', lv: q.k === 'o' ? { m: 1, v: 0 } : { id: 0 } });
  }
  ann.push({ t: 'text', p: [(xl + xr) / 2, bot - 1.5 * g], h: 5 * u, a: 0, s: `${GI.m === 'mc' ? 'MẶT CẮT' : 'MẶT ĐỨNG'} ${lt}${GI.m === 'mc' ? '-' + lt : ''}`, at: 'tc', b: 1, u: 1, L: 'CHU' });
  if (GI.kh) { // ký hiệu trên mặt bằng: mặt cắt có vạch đậm ở 2 đầu + mũi tên hướng nhìn + chữ; mặt đứng có 1 mũi tên ở giữa
    const v = norm(sub(F[1], F[0])), arrow = (S) => {
      const tip = add(S, mul(d, 9 * u)), bs = add(S, mul(d, 5.5 * u)), w = perp(d);
      mark.push({ t: 'line', a: S, b: bs, L: 'MAT-CAT', lw: 0.25 }, { t: 'pl', v: [[...tip, 0, 0], [...add(bs, mul(w, 1.4 * u)), 0, 0], [...add(bs, mul(w, -1.4 * u)), 0, 0]], cl: true, hatch: 'SOLID', L: 'MAT-CAT' });
    };
    const txt = (p) => mark.push({ t: 'text', p, h: 4 * u, a: 0, s: lt, at: 'mc', b: 1, L: 'MAT-CAT', mcs: lt });
    if (GI.m === 'mc') for (const [E, o] of [[F[0], mul(v, -1)], [F[1], v]]) {
      const S = add(E, mul(o, 2 * u));
      mark.push({ t: 'line', a: sub(E, mul(o, 6 * u)), b: S, L: 'MAT-CAT', lw: 0.6 });
      arrow(S); txt(add(add(S, mul(d, 6 * u)), mul(o, 4 * u)));
    } else { const M = mid(F[0], F[1]); mark.push({ t: 'line', a: F[0], b: F[1], L: 'MAT-CAT', lw: 0.13, lt: 'center' }); arrow(M); txt(add(add(M, mul(d, 6 * u)), mul(v, 4.5 * u))); }
  }
  return { gi, ann, mark, al, xl, xr, top, bot };
}
function giongTool() {
  let st = null, F = null, h = null, d = null, cur = null, n = 0, field = null, forced = false, lt = giLetter();
  const g = () => 8 * SET.sc;
  const docBB = () => { const B = [Infinity, Infinity, -Infinity, -Infinity]; for (const e of doc.ents) { if (!visible(e)) continue; const b = info(e).bb; if (!isFinite(b[0])) continue; B[0] = Math.min(B[0], b[0]); B[1] = Math.min(B[1], b[1]); B[2] = Math.max(B[2], b[2]); B[3] = Math.max(B[3], b[3]); } return isFinite(B[0]) ? B : [0, 0, 0, 0]; };
  const recompute = () => { if (!F) return; h = giongHits(F[0], F[1], d, GI.m); if (!h.pts.length) toast(GI.m === 'mc' ? 'Đường cắt chưa cắt qua tường, cửa, cột, thang nào' : 'Chưa thấy tường, cửa nào ở phía mũi tên. Bấm Đảo hướng thử'); };
  const setFence = (a, b) => {
    const v = sub(b, a); if (len(v) < 1) return; const an = ang(v), s15 = Math.sin(15 * Math.PI / 180);
    if (Math.abs(Math.sin(an)) < s15) b = [b[0], a[1]]; else if (Math.abs(Math.cos(an)) < s15) b = [a[0], b[1]]; // gần ngang, gần đứng thì hít ngang, đứng
    F = [a, b]; let nn = perp(norm(sub(b, a)));
    if (GI.m === 'md') { const B = docBB(), c = [(B[0] + B[2]) / 2, (B[1] + B[3]) / 2]; if (dot(sub(c, a), nn) < 0) nn = mul(nn, -1); } // mặt đứng: nhìn vào phía có nhà
    else if (nn[1] < -1e-9 || (Math.abs(nn[1]) < 1e-9 && nn[0] < 0)) nn = mul(nn, -1); // mặt cắt: mặc định nhìn lên, mặt cắt đặt ngay dưới mặt bằng
    d = [Math.abs(nn[0]) < 1e-12 ? 0 : nn[0], Math.abs(nn[1]) < 1e-12 ? 0 : nn[1]]; cur = null; recompute();
  };
  const defAt = () => { // chỗ đặt khi chưa chạm: ngay dưới bản vẽ, cách 3 khoảng hàng
    const B = docBB(), zmax = Math.max(...h.Z.map((q) => q.z)); return [B[0], B[1] - 3 * g() - zmax];
  };
  const build = () => h && h.pts.length ? giongBuild(F, d, h, cur || defAt(), lt) : null;
  const place = () => {
    const R = build(); if (!R) return;
    snapshot(); ensureLayer('GIONG'); ensureLayer('MAT-CAT'); doc.layers.GIONG.on = true;
    const gid = (Date.now() % 1e9) + Math.floor(Math.random() * 1e3), mid0 = gid + 1;
    for (const e of R.gi) addEnt({ ...e, gid });
    let D = null; for (const e of R.ann) { const x = addEnt({ ...e }); if (x.lv && x.lv.m) D = x; }
    if (D) for (const e of doc.ents) if (isCote(e) && e.lv && e.lv.id === 0) e.lv = { id: D.id };
    for (const e of R.mark) addEnt({ ...e, gid: mid0 });
    afterChange(); n++;
    toast(`Đã dựng gióng ${GI.m === 'mc' ? 'mặt cắt ' + lt + '-' + lt : 'mặt đứng ' + lt}: ${h.pts.length} gióng đứng, ${h.Z.length} cao độ`);
    F = h = null; cur = null; lt = giLetter(); refreshPrompt(); redraw();
  };
  const pick = (f) => { field = f; kpBuf = ''; kpHide = false; if (!kpForce) { kpForce = true; forced = true; } refreshPrompt(); updKeypad(); };
  const ok1 = () => { if (forced) { kpForce = false; forced = false; } field = null; saveGI(); if (F) h = giongHits(F[0], F[1], d, GI.m); refreshPrompt(); redraw(); };
  const hasGi = () => doc.ents.some((e) => e.L === 'GIONG');
  const T = {
    btn: 'dim', num: true, endKeys: true, ownDbl: true, grips: false,
    idle: () => !F && !st,
    kpLab: () => GI_LAB[field] || 'Số',
    kpQuiet: () => true, // chạm ô số trên thanh nhắc mới bật bàn phím, khỏi che bản vẽ
    prompt: () => {
      const Fc = (k, t) => ({ t, on: field === k, f: () => pick(k) });
      const chips = [{ t: 'Mặt cắt', on: GI.m === 'mc', f: () => { GI.m = 'mc'; saveGI(); if (F) setFence(F[0], F[1]); refreshPrompt(); redraw(); } }, { t: 'Mặt đứng', on: GI.m === 'md', f: () => { GI.m = 'md'; saveGI(); if (F) setFence(F[0], F[1]); refreshPrompt(); redraw(); } }];
      if (F) chips.push({ t: 'Đảo hướng', f: () => { d = mul(d, -1); d = [d[0] || 0, d[1] || 0]; cur = null; recompute(); refreshPrompt(); redraw(); } });
      chips.push(Fc('ht', `Tầng ${fmtNum(GI.ht)}`), Fc('nt', `${GI.nt} tầng`), Fc('bau', `Bậu ${fmtNum(GI.bau)}`), Fc('lt', `Lanh tô ${fmtNum(GI.lt)}`), Fc('nen', `Nền ${fmtLv(GI.nen)}`));
      chips.push({ t: `Ký hiệu ${GI.m === 'mc' ? lt + '-' + lt : lt}`, on: GI.kh, f: () => { GI.kh = !GI.kh; saveGI(); refreshPrompt(); redraw(); } });
      if (hasGi()) {
        const on = doc.layers.GIONG && doc.layers.GIONG.on !== false;
        chips.push({ t: on ? 'Ẩn gióng' : 'Hiện gióng', f: () => { ensureLayer('GIONG'); doc.layers.GIONG.on = !on; saveDoc(); if (!$('pLop').hidden) renderLayers(); refreshPrompt(); redraw(); } });
        chips.push({ t: 'Xoá gióng', f: () => { snapshot(); const k = doc.ents.filter((e) => e.L === 'GIONG').length; doc.ents = doc.ents.filter((e) => e.L !== 'GIONG'); sel = new Set([...sel].filter((id) => byId(id))); afterChange(); toast(`Đã xoá ${k} nét gióng (Ctrl+Z để lấy lại)`); refreshPrompt(); redraw(); } });
      }
      chips.push({ t: 'Dim', f: () => setTool('dim') });
      chips.push(finishBtn(F ? place : () => setTool('sel')));
      let t;
      if (F && h && h.pts.length) t = `${h.pts.length} gióng, ${h.Z.length} cao độ. ${giAligned(d) ? 'Chạm chỗ đặt cốt ±0.000 dưới mặt bằng' : 'Chạm chỗ đặt đầu trái cốt ±0.000'} (hoặc Xong). Mũi tên ngược thì Đảo hướng`;
      else if (F) t = 'Vuốt lại đường khác, hoặc Đảo hướng';
      else if (n) t = `Đã dựng ${n} lần. Vuốt tiếp đường khác; chạm chỗ trống, chuột phải, Space, Esc là xong`;
      else t = GI.m === 'mc' ? 'Gióng mặt cắt: vuốt đường cắt qua mặt bằng (qua tường, cửa, cột, thang)' : 'Gióng mặt đứng: vuốt một nét ở ngoài nhà, chạy dọc mặt nhà cần dựng';
      return [t, chips];
    },
    number(str) {
      if (!field) field = 'ht'; // chưa chọn ô nào mà gõ số: hiểu là cao tầng
      const s = String(str).trim();
      if (field === 'nen') { const v = parseLv(s); if (v == null) return false; GI.nen = v; ok1(); return true; }
      let v = Number(s.replace(',', '.')); if (!isFinite(v) || v < 0) return false;
      if (field === 'nt') { v = Math.round(v); if (!(v >= 1 && v <= 60)) return false; GI.nt = v; }
      else { if (v > 0 && v < 20) v *= 1000; if (field === 'ht' && !(v >= 1000)) return false; GI[field] = Math.round(v); } // gõ 3.3 hiểu là mét
      ok1(); return true;
    },
    down(sp) { st = { sp, a: snapAt(sp).p, b: null, moved: false }; redraw(); },
    move(sp, ev) {
      if (!st) { if (F && ev && ev.pointerType !== 'touch') { snapRes = snapAt(sp); cur = snapRes.p; redraw(); } return; }
      if (!st.moved && Math.hypot(sp[0] - st.sp[0], sp[1] - st.sp[1]) < (ev && ev.pointerType === 'touch' ? 12 : 6)) return;
      st.moved = true; st.b = toW(sp); redraw();
    },
    up(sp) {
      const s = st; st = null; if (!s) return;
      if (s.moved && s.b) { setFence(s.a, snapAt(sp).p); refreshPrompt(); redraw(); return; }
      if (F) { cur = snapAt(sp).p; place(); return; } // đã có đường cắt: chạm là đặt cốt ±0.000 ở đó
      setTool('sel'); // chạm chỗ trống khi chưa vuốt: thoát về chọn
    },
    undoStep() { if (F) { F = h = null; cur = null; refreshPrompt(); return true; } return false; },
    cancelPress() { st = null; redraw(); },
    end() { if (forced) { kpForce = false; forced = false; } },
    cancel() { st = null; F = h = null; cur = null; },
    draw(c, V) {
      const fence = st && st.moved && st.b ? [st.a, st.b] : F;
      if (fence) { c.save(); c.strokeStyle = C_GUIDE(); c.lineWidth = 2; c.setLineDash([7, 5]); const a = toS(fence[0]), b = toS(fence[1]); c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); c.stroke(); c.restore(); }
      const R = !st || !st.moved ? build() : null; if (!R) return;
      for (const e of [...R.gi, ...R.mark]) drawEnt(c, V, e, { color: C_PRE() });
      for (const e of R.ann) drawEnt(c, V, e.t === 'blk' ? { ...e } : e, { color: C_PRE() });
      c.fillStyle = C_PRE(); for (const q of h.pts) { const s = toS(q.p); c.beginPath(); c.arc(s[0], s[1], 3, 0, G.TAU); c.fill(); }
    },
  };
  return T;
}
// ---------- tam cấp và cầu thang tự chia bậc (kiểu HJ của YQArch) ----------
// block k 'thang', tham số ở e.st (xem js/thang.js). Dim kèm theo có e.sd = { id: id thang, r: 'run' | 'run1' | 'run2' | 'H' }: số ghi "5×280=1400" tự đổi
const isStair = (e) => e && e.t === 'blk' && e.k === 'thang' && e.st;
const STS = (() => { const d = { ki: 'tc', kt: 'i', v: 'mb', dim: true, p: {} }; try { const o = Object.assign(d, JSON.parse(LS.getItem('sadcu-thang') || '{}')); if (!ST_DEF[o.ki]) o.ki = 'tc'; return o; } catch { return d; } })();
const saveSTS = () => LS.setItem('sadcu-thang', JSON.stringify(STS));
const ST_KEEP = ['H', 'b', 'w', 'lp', 'g', 't', 'op', 'ft', 'fr', 'fv', 'nose', 'cut', 'ar'];
const stMem = (st) => { const m = {}; for (const k of ST_KEEP) if (st[k] != null) m[k] = st[k]; STS.p[st.ki] = m; if (st.ki !== 'tc') STS.kt = st.ki; STS.ki = st.ki; saveSTS(); };
const stNew = (ki) => ({ ...stFull({ ki }), ar: 'r', ...(STS.p[ki] || {}), ki, v: STS.v === 'mc' ? 'mc' : 'mb', nf: 0, hw: 0, n1: 0, z0: null });
const ST_NAME = Object.fromEntries(ST_KINDS);
const ST_LAB = { H: 'Chênh cao (mm)', b: 'Rộng bậc (mm)', hw: 'Cao bậc (mm)', nf: 'Số bậc', w: 'Rộng vế (mm)', lp: 'Chiếu nghỉ (mm)', n1: 'Số bậc vế 1', z0: 'Cao độ đáy (m)', t: 'Dày bản thang (mm)', ft: 'Ốp mặt,cổ,vữa (mm)' };
const r10 = (v) => Math.round(v / 10) * 10;
function stTx(S, r) {
  const c = stCalc(S.st);
  if (r === 'H') return c.n > 1 ? `${c.n}×${fx(c.h)}=${fx(c.H)}` : null;
  const t = r === 'run2' ? c.n2 - 1 : r === 'run1' ? c.n1 - 1 : c.n - 1, L = r === 'run2' ? c.run2 : r === 'run1' ? c.run1 : c.run;
  return t > 1 ? `${t}×${fx(c.b)}=${fx(L)}` : null;
}
// dim kèm thang: chân dim nằm ở điểm mốc của thang nên kéo grip, sửa số là dim chạy theo (dim liên kết); số "n×b=tổng" tính lại ở đây
function stairFollow() {
  const ds = doc.ents.filter((d) => d.t === 'dim' && d.sd); if (!ds.length) return;
  const put = (o, n) => { const ne = replaceEnt(o, n); if (dimPre && dimPre.doc === doc) dimPre.m.set(ne.id, ne); };
  const stairs = doc.ents.filter(isStair), AN = new Map(stairs.map((S) => [S.id, stAnchors(S)]));
  const on = (S, d) => { const A = AN.get(S.id); return [d.p1, d.p2].every((p) => A.some((q) => dist(p, q) < 0.5)); };
  for (const d of ds) {
    let S = byId(d.sd.id); if (!isStair(S) || !on(S, d)) S = stairs.find((x) => on(x, d)) || null;
    if (!S) { const { sd, tx, ...rest } = d; void sd; void tx; put(d, rest); continue; } // thang không còn: dim về số tự đo
    const tx = stTx(S, d.sd.r) || undefined;
    if (tx !== d.tx || S.id !== d.sd.id) { const n = { ...d, sd: { ...d.sd, id: S.id } }; if (tx) n.tx = tx; else delete n.tx; put(d, n); }
  }
}
// mở lại DXF: dim có số "n×b=tổng" mà 2 chân nằm ở điểm mốc của một thang thì nối lại thành dim kèm thang
function stairRelink() {
  const stairs = doc.ents.filter(isStair); if (!stairs.length) return;
  for (const d of doc.ents) {
    if (d.t !== 'dim' || d.k || d.sd || !/^\d+×/.test(d.tx || '')) continue;
    for (const S of stairs) {
      const A = stAnchors(S); if (![d.p1, d.p2].every((p) => A.some((q) => dist(p, q) < 0.5))) continue;
      const r = ['run', 'run1', 'run2', 'H'].find((k) => stTx(S, k) === d.tx); if (r) { d.sd = { id: S.id, r }; break; }
    }
  }
}
function stDims(S) {
  const c = stCalc(S.st), s = c.s, hw = c.w / 2, off = 8 * SET.sc, out = [], W2 = (q) => stToW(S, q), A = S.a || 0, V = A + Math.PI / 2;
  const mk = (q1, q2, qq, an, r) => { if (dist(q1, q2) < 1) return; const d = { t: 'dim', p1: W2(q1), p2: W2(q2), q: W2(qq), an, sc: SET.sc }; if (r) { d.sd = { id: S.id, r }; const tx = stTx(S, r); if (tx) d.tx = tx; } out.push(d); };
  if (s.v === 'mc') {
    const top = s.ki === 'u' ? [c.run1 - c.run2, c.H] : s.ki === 'l' ? [c.run1 + c.w, c.H] : [c.run, c.H];
    const xl = Math.min(0, top[0]) - off;
    mk([0, 0], top, [xl, c.H / 2], V, 'H');
    if (s.ki === 'tc' || s.ki === 'i') mk([0, 0], [c.run, c.H], [c.run / 2, -off], A, 'run');
    else mk([0, 0], [c.run1, c.n1 * c.h], [c.run1 / 2, -off], A, 'run1');
    return out;
  }
  if (s.ki === 'tc' || s.ki === 'i') { mk([-hw, 0], [-hw, c.run], [-hw - off, c.run / 2], V, 'run'); mk([-hw, 0], [hw, 0], [0, -off], A); return out; }
  mk([-hw, 0], [-hw, c.run1], [-hw - off, c.run1 / 2], V, 'run1'); mk([-hw, 0], [hw, 0], [0, -off], A);
  if (s.ki === 'l') mk([hw, c.run1], [hw + c.run2, c.run1], [hw + c.run2 / 2, c.run1 - off], A, 'run2');
  else { const xR = hw + c.g + c.w; mk([xR, c.run1], [xR, c.run1 - c.run2], [xR + off, c.run1 - c.run2 / 2], V, 'run2'); }
  return out;
}
// nút kéo trên thang: dài vế (đổi rộng bậc, tự chia lại), rộng vế, chia bậc 2 vế, chiếu nghỉ, chênh cao (mặt cắt)
function stGrips(e) {
  const c = stCalc(e.st), s = c.s, hw = c.w / 2, W2 = (q) => stToW(e, q), o = [];
  if (s.v === 'mc') {
    const top = s.ki === 'u' ? [c.run1 - c.run2, c.H] : s.ki === 'l' ? [c.run1 + c.w, c.H] : [c.run, c.H];
    o.push({ p: W2(top), kind: 'st-H' });
    if (s.ki === 'l' || s.ki === 'u') o.push({ p: W2([c.run1, c.n1 * c.h]), kind: 'st-n1', round: true });
    return o;
  }
  if (s.ki === 'tc' || s.ki === 'i') { o.push({ p: W2([0, c.run]), kind: 'st-L', fl: 0 }, { p: W2([hw, c.run / 2]), kind: 'st-w', diamond: true }); return o; }
  o.push({ p: W2([0, c.run1]), kind: 'st-n1', round: true }, { p: W2([-hw, c.run1 / 2]), kind: 'st-w', diamond: true });
  if (s.ki === 'l') o.push({ p: W2([hw + c.run2, c.run1 + hw]), kind: 'st-L', fl: 2 });
  else { const x2 = hw + c.g; o.push({ p: W2([x2 + hw, c.run1 - c.run2]), kind: 'st-L', fl: 2 }, { p: W2([(x2 + hw) / 2, c.run1 + c.lp]), kind: 'st-lp', diamond: true }); }
  return o;
}
function stGripApply(g, o, p) {
  const q = stToL(o, p), st = { ...o.st }, c0 = stCalc(st);
  if (g.kind === 'st-w') st.w = Math.max(300, r10(2 * Math.abs(q[0])));
  else if (g.kind === 'st-lp') st.lp = Math.max(300, r10(q[1] - c0.run1));
  else if (g.kind === 'st-H') st.H = Math.max(50, r10(q[1]));
  else if (g.kind === 'st-n1') { const y = st.v === 'mc' ? q[0] : q[1]; st.n1 = Math.max(1, Math.min(c0.n - 1, Math.round(y / c0.b) + 1)); }
  else if (g.kind === 'st-L') { // kéo đầu vế: đổi rộng bậc cho vừa chiều dài, tự chia lại số bậc theo 2h + b
    const hw = c0.w / 2, run = Math.max(0, g.fl === 2 ? (st.ki === 'l' ? q[0] - hw : c0.run1 - q[1]) : q[1]);
    const tr = (c) => Math.max(1, (g.fl === 2 ? c.n2 : c.n) - 1);
    let c = c0; for (let k = 0; k < 5; k++) { const b = Math.max(150, r10(run / tr(c))); const n2 = stCalc({ ...st, b }); st.b = b; if (n2.n === c.n) break; c = n2; }
  }
  return { ...o, st };
}
function stSelChips() {
  if (sel.size !== 1) return null; const e = byId([...sel][0]); if (!isStair(e) || lkd(e)) return null;
  const c = stCalc(e.st), s = c.s, set = (f) => { snapshot(); replaceEnt(e, f(e)); afterChange(); refreshPrompt(); };
  const chips = [{ t: 'Sửa số', f: () => setTool('stair', { edit: e.id }) },
    { t: 'Mặt cắt', on: s.v === 'mc', f: () => set((x) => ({ ...x, st: { ...x.st, v: s.v === 'mc' ? 'mb' : 'mc' } })) }];
  if (s.ki === 'l' || s.ki === 'u') chips.push({ t: 'Đổi bên', f: () => set((x) => ({ ...x, mx: x.mx === -1 ? 1 : -1 })) });
  if (s.v !== 'mc') chips.push({ t: 'Xuống', on: !!s.dn, f: () => set((x) => ({ ...x, st: { ...x.st, dn: s.dn ? 0 : 1 } })) }, { t: 'Mũi rỗng', on: s.ar === 'r', f: () => set((x) => ({ ...x, st: { ...x.st, ar: s.ar === 'r' ? 'd' : 'r' } })) });
  return [`${ST_NAME[s.ki]} ${fx(c.H)}: ${stSum(e.st)}${c.ok ? '' : ' · ' + c.warn.join(', ')}. Kéo nút để chia lại`, chips];
}
function stairTool(o) {
  let ed = o.edit ? byId(o.edit) : null; if (ed && !isStair(ed)) ed = null;
  let st = ed ? stFull(ed.st) : stNew(o.k === 'tam-cap' ? 'tc' : o.k === 'thang' ? (STS.kt || 'i') : STS.ki);
  let a = ed ? ed.a || 0 : 0, mx = ed ? ed.mx || 1 : 1, cur = null, press = null, field = 'H', placed = 0, forced = false;
  if (ed) sel = new Set([ed.id]);
  const ghost = (p) => ({ t: 'blk', k: 'thang', p: [p[0], p[1]], a, mx, u: SET.sc, th: SET.txt * SET.sc, st: { ...st } });
  const apply = () => { // sửa số: thang đang sửa vẽ lại ngay, mỗi lần đổi là một bước hoàn tác
    if (ed) { snapshot(); ed = replaceEnt(ed, { ...ed, a, mx, st: { ...st } }); afterChange(); } else stMem(st);
    refreshPrompt(); redraw();
  };
  const setKind = (ki) => { if (ki === st.ki) return; if (!ed) stMem(st); const o0 = st; st = { ...stNew(ki), v: o0.v }; if (ed) { st.H = o0.H; st.b = o0.b; st.w = o0.w; st.z0 = o0.z0; } apply(); }; // đang sửa thang có sẵn: giữ chênh cao, rộng bậc, rộng vế
  const ok1 = () => { if (forced) { kpForce = false; forced = false; } apply(); }; // gõ xong thì cất bàn phím, chạm bản vẽ đặt được ngay
  const pick = (f) => { field = f; kpBuf = ''; kpHide = false; if (!kpForce) { kpForce = true; forced = true; } refreshPrompt(); updKeypad(); };
  const sync = () => { if (!ed) return; const x = byId(ed.id); if (!isStair(x)) { ed = null; return; } if (x !== ed) { ed = x; st = stFull(x.st); a = x.a || 0; mx = x.mx || 1; } }; // kéo grip, hoàn tác khi đang sửa
  const T = {
    btn: 'stair', num: true, endKeys: true, ownDbl: true, grips: !!ed,
    rot90() { sync(); if (st.v === 'mc') { toast('Mặt cắt thang không xoay, dùng chip "Mặt cắt" để về mặt bằng'); return; } a = (a + Q90) % (2 * Math.PI); if (ed) apply(); }, // phím ↑: như chip Xoay 90°; đang sửa thang thì xoay luôn thang đó
    idle: () => !press,
    kpLab: () => ST_LAB[field],
    kpQuiet: () => true, // chạm ô số trên thanh nhắc mới bật bàn phím, khỏi che bản vẽ
    prompt: () => {
      sync(); const c = stCalc(st), two = st.ki === 'l' || st.ki === 'u', F = (k, t) => ({ t, on: field === k, f: () => pick(k) });
      const chips = ST_KINDS.map(([k, t]) => ({ t, on: st.ki === k, f: () => setKind(k) }));
      chips.push({ t: 'Mặt cắt', on: st.v === 'mc', f: () => { st.v = st.v === 'mc' ? 'mb' : 'mc'; STS.v = st.v; saveSTS(); if (!ed && st.v === 'mc') { a = 0; mx = 1; } apply(); } }); // mặt cắt mới: đứng thẳng, lên bên phải
      chips.push(F('H', `Chênh ${fx(c.H)}`), F('b', `Rộng bậc ${fx(c.b)}`), F('hw', `Cao bậc ${fx(c.h)}${st.hw || st.nf ? '' : ' (tự)'}`), F('nf', `${c.n} bậc${st.nf ? '' : ' (tự)'}`), F('w', `Rộng vế ${fx(c.w)}`));
      if (two) chips.push(F('n1', `Vế 1: ${c.n1} bậc`));
      if (st.ki === 'u') chips.push(F('lp', `Chiếu nghỉ ${fx(c.lp)}`));
      if (st.v === 'mc') { if (st.ki !== 'tc') chips.push(F('t', `Bản ${fx(st.t)}`)); for (const [k, t, d] of ST_OP) chips.push({ t, on: (st.op || 'g') === k, f: () => { if ((st.op || 'g') === k) return; st.op = k; Object.assign(st, d); apply(); } }); chips.push(F('ft', `Ốp ${fx(st.ft)}/${fx(st.fr)}/${fx(st.fv)}`)); chips.push({ t: 'Vật liệu bậc…', f: () => { const v0 = stVl(st); askText(lastSp || toS([view.cx, view.cy]), `${v0.vm} / ${st.vc || (st.fr > 0 ? v0.vc : 'TRÁT VỮA, SƠN HOÀN THIỆN')}`, (v) => { const [m, k] = v.replace(/\s*\n\s*/g, ' ').split('/').map((x) => x.trim()); if (!m) return; st.vm = m; st.vc = k || m; apply(); }); } }); } // vật liệu mặt bậc / cổ bậc: chữ ghi chú trên bản trích theo đây // kiểu ốp: chạm là đổi luôn dày ốp mặt, cổ theo kiểu
      chips.push(F('z0', `Đáy ${fmtLv(c.z0)}`));
      if (two) chips.push({ t: 'Đổi bên', f: () => { mx = mx === -1 ? 1 : -1; apply(); } });
      if (st.v !== 'mc') chips.push({ t: 'Xuống', on: !!st.dn, f: () => { st.dn = st.dn ? 0 : 1; apply(); } }, { t: 'Mũi rỗng', on: st.ar === 'r', f: () => { st.ar = st.ar === 'r' ? 'd' : 'r'; apply(); } }); // mũi tên hướng đi: đổi chiều lên / xuống, đầu rỗng như 5D hay chấm + mũi đặc
      if (!ed) { if (st.v !== 'mc') chips.push({ t: 'Xoay 90°', f: () => { a = (a + Math.PI / 2) % (2 * Math.PI); redraw(); } }); chips.push({ t: 'Kèm dim', on: STS.dim, f: () => { STS.dim = !STS.dim; saveSTS(); refreshPrompt(); } }); }
      chips.push(finishBtn(() => T.done()));
      const head = `${ST_NAME[st.ki]} ${fx(c.H)}: ${c.n} bậc × ${fx(c.h)}, rộng ${fx(c.b)}, 2h+b ${fx(c.f)}${c.ok ? ' ✓' : ' · ' + c.warn.join(', ')} (${fmtLv(c.z0)} → ${fmtLv(c.z1)})`;
      const tail = ed ? '. Gõ số hoặc kéo nút trên hình, chạm chỗ trống là xong' : placed ? '. Chạm đặt tiếp; chuột phải, Space, Esc là xong' : st.v === 'mc' ? '. Chạm chỗ đặt chân bậc đầu (kéo sang trái là thang lên bên trái)' : '. Chạm chỗ đặt giữa mép bậc đầu, ấn rồi kéo là xoay hướng lên';
      return [head + tail, chips];
    },
    number(str) {
      sync(); const s = String(str).trim();
      if (field === 'z0') { if (/^tự|^-$/i.test(s)) st.z0 = null; else { const v = parseLv(s); if (v == null) return false; st.z0 = v; } ok1(); return true; }
      if (field === 'H' && hasSep(s)) { const [h, b] = splitNums(s); if (!(h > 0) || !(b > 0)) return false; st.H = h; st.b = b; ok1(); return true; } // 770,350 = chênh cao, rộng bậc
      const v = Number(s.replace(',', '.')); if (!isFinite(v) || v < 0) return false;
      if (field === 'H') { if (!(v > 0)) return false; st.H = v; }
      else if (field === 'b') { if (!(v >= 100)) return false; st.b = v; }
      else if (field === 'hw') { st.hw = v; st.nf = 0; }
      else if (field === 'nf') { st.nf = Math.round(v); st.hw = 0; }
      else if (field === 'w') { if (!(v >= 300)) return false; st.w = v; }
      else if (field === 'lp') { if (!(v >= 300)) return false; st.lp = v; }
      else if (field === 'n1') st.n1 = Math.round(v);
      else if (field === 't') { if (!(v >= 60)) return false; st.t = v; }
      else if (field === 'ft') { if (hasSep(s)) { const [a, r, f] = splitNums(s); if (!(a >= 0) || !(r >= 0)) return false; st.ft = a; st.fr = r; if (f >= 0) st.fv = f; } else { if (v > 100) return false; st.ft = v; } }
      ok1(); return true;
    },
    down(sp) { if (ed) { press = { sp, p: toW(sp) }; return; } const p = snapAt(sp).p; press = { sp, p }; cur = p; redraw(); },
    move(sp) {
      if (ed) return;
      if (press && Math.hypot(sp[0] - press.sp[0], sp[1] - press.sp[1]) > 12) { // ấn rồi kéo: hướng đi lên của thang
        const d = sub(toW(sp), press.p); press.drag = true;
        if (st.v === 'mc') { mx = d[0] < 0 ? -1 : 1; a = 0; }
        else { let t = ang(d) - Math.PI / 2; const s = (SET.rstep || 0) * Math.PI / 180; if (s > 0) t = Math.round(t / s) * s; a = ((t % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI); if (Math.abs(a - 2 * Math.PI) < 1e-9) a = 0; }
        cur = press.p; redraw(); return;
      }
      if (press) return;
      snapRes = snapAt(sp); cur = snapRes.p; redraw();
    },
    up() {
      const pr = press; press = null; if (!pr) return;
      if (ed) { T.done(); return; } // đang sửa số: chạm chỗ trống là xong
      snapshot(); ensureLayer('THANG'); ensureLayer('NET-MANH'); if (st.v === 'mc') ensureLayer('HATCH');
      const e = addEnt({ ...ghost(pr.p), L: 'THANG' });
      if (STS.dim) for (const d of stDims(e)) addEnt(d, 'dim');
      stMem(st); afterChange(); placed++;
      toast(`Đã đặt ${ST_NAME[st.ki].toLowerCase()} ${stSum(st)}`); refreshPrompt(); redraw();
    },
    finish() { T.done(); },
    enterKey() { T.done(); return true; }, // chuột phải: xong, đang sửa thì giữ chọn cây thang
    done() { const id = ed && ed.id; setTool('sel'); if (id) { sel = new Set([id]); updCtx(); refreshPrompt(); redraw(); } },
    end() { if (forced) { kpForce = false; forced = false; } },
    cancel() { press = null; },
    draw(c, V) {
      if (ed || !cur) return;
      for (const k of blkKids(ghost(cur))) drawEnt(c, V, k, { color: C_PRE(), lwpx: 1.4 });
    },
  };
  return T;
}
// ---------- lưới trục và bóng số (kiểu ax của YQArch, DGRID của LISP): gõ chuỗi khoảng cách là ra trục, bóng số, dim trục ----------
// trục là line thật: e.gr = { g: số lưới, f: 'x' (trục dọc, đo theo X) | 'y', c: 1 nếu đánh chữ, rv: 1 nếu đảo chiều, s: số gõ tay (1a…) }
// bóng số: blk 'bong-truc', e.gb = { id: id trục, e: 0 đầu a | 1 đầu b }. Dim trục: dim thường có e.gd = { g, f, r: 'tr' | 'tg', a, b: id 2 trục, o: lệch chân dim }
const GRS = Object.assign({ b2: false, rvx: false, rvy: false, dim: true, sw: false, cx: '', cy: '', kh: false, col: true }, JSON.parse(LS.getItem('sadcu-truc') || '{}'));
const saveGRS = () => LS.setItem('sadcu-truc', JSON.stringify(GRS));
const isGridL = (e) => e && e.t === 'line' && e.gr;
const isBub = (e) => e && e.t === 'blk' && e.k === 'bong-truc' && e.gb;
const GR_ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZ'; // bỏ I, O cho khỏi nhầm số 1, 0
const grLab = (i, chr) => { if (!chr) return String(i + 1); let s = '', n = i; do { s = GR_ABC[n % GR_ABC.length] + s; n = Math.floor(n / GR_ABC.length) - 1; } while (n >= 0); return s; };
const grR = () => 4.5 * SET.sc; // bán kính bóng: 9mm trên giấy
// pháp tuyến để xếp trục (trái → phải, dưới → lên) và hướng dọc trục (đầu chính: dưới với trục dọc, trái với trục ngang)
function grAxes(L, f) { // theo chiều a→b của trục (giữ nguyên khi xoay, dời cả lưới nên số không nhảy)
  const u = norm(sub(L.b, L.a)), n = f === 'y' ? perp(u) : mul(perp(u), -1);
  return { n, t: f === 'y' ? mul(perp(n), -1) : perp(n) };
}
const grEnd = (L, e) => (e ? L.b : L.a);
const grBubP = (L, e) => { const p = grEnd(L, e), q = grEnd(L, 1 - e), v = sub(p, q), l = len(v); return l < 1e-9 ? p : add(p, mul(v, grR() / l)); };
const grMain = (L, f) => { const { t } = grAxes(L, f); return dot(L.a, t) <= dot(L.b, t) ? 0 : 1; }; // đầu chính của trục
const grAt = (L, t, tv) => { const v = sub(L.b, L.a), k = dot(v, t); if (Math.abs(k) < 1e-9) return null; return add(L.a, mul(v, (tv - dot(L.a, t)) / k)); };
const mkBub = (L, e, s) => ({ t: 'blk', k: 'bong-truc', p: grBubP(L, e), a: 0, u: SET.sc, s, L: 'SO-TRUC', gb: { id: L.id, e } });
// kéo bóng số (Move, grip, Stretch chỉ bóng) là kéo trục: dời trục theo phương pháp tuyến, giữ chiều dài
function gridLead(pre) {
  if (!pre || pre.doc !== doc) return;
  for (const b of doc.ents) {
    if (!isBub(b)) continue; const o = pre.m.get(b.id); if (!o || o === b || !isBub(o) || dist(o.p, b.p) < 1e-9) continue;
    const L = byId(b.gb.id); if (!isGridL(L) || pre.m.get(L.id) !== L) continue; // trục cũng đã dời: thôi
    const { n } = grAxes(L, L.gr.f), d = mul(n, dot(sub(b.p, o.p), n)); if (len(d) < 1e-9) continue;
    replaceEnt(L, { ...L, a: add(L.a, d), b: add(L.b, d) });
  }
}
function gridFollow(pre) {
  const lines = [], bubs = [], gdims = [];
  for (const e of doc.ents) { if (isGridL(e)) lines.push(e); else if (isBub(e)) bubs.push(e); else if (e.t === 'dim' && e.gd) gdims.push(e); }
  if (!lines.length && !bubs.length && !gdims.length) return;
  const put = (o, n) => { const ne = replaceEnt(o, n); if (dimPre && dimPre.doc === doc) dimPre.m.set(ne.id, ne); return ne; };
  const kill = new Set(), adds = [];
  const fresh = pre && pre.doc === doc ? (id) => !pre.m.has(id) : () => false;
  // copy cả lưới (cùng một khoảng dời cho mọi trục): bản copy thành lưới mới
  const byG = new Map(); for (const L of lines) { if (!byG.has(L.gr.g)) byG.set(L.gr.g, []); byG.get(L.gr.g).push(L); }
  let gmax = Math.max(0, ...lines.map((L) => +L.gr.g || 0));
  const gmap = new Map(); // id trục mới → g mới
  for (const [g, ls] of byG) {
    const fr = ls.filter((L) => fresh(L.id)), old = ls.filter((L) => !fresh(L.id));
    if (fr.length < 2 || fr.length !== old.length) continue;
    const o0 = old[0]; let ok = false;
    for (const c of fr) {
      const D = sub(c.a, o0.a); if (dist(sub(c.b, o0.b), D) > 0.01) continue;
      if (old.every((o) => fr.some((x) => dist(sub(x.a, o.a), D) < 0.01 && dist(sub(x.b, o.b), D) < 0.01))) { ok = true; break; }
    }
    if (!ok) continue;
    const ng = ++gmax; for (const L of fr) gmap.set(L.id, ng);
  }
  for (let i = 0; i < lines.length; i++) { const L = lines[i], ng = gmap.get(L.id); if (ng) lines[i] = put(L, { ...L, gr: { ...L.gr, g: ng } }); }
  for (let i = 0; i < lines.length; i++) { // trục mới copy từ trục có số gõ tay (1a…): bỏ số gõ tay cho khỏi trùng số
    const L = lines[i]; if (!L.gr.s || !fresh(L.id) || gmap.has(L.id)) continue;
    if (lines.some((o) => o !== L && !fresh(o.id) && o.gr.g === L.gr.g && o.gr.f === L.gr.f && o.gr.s === L.gr.s)) { const { s, ...gr } = L.gr; void s; lines[i] = put(L, { ...L, gr }); }
  }
  const lid = new Map(lines.map((L) => [L.id, L]));
  // bóng số: bóng mới copy theo trục mới thì gắn vào đầu trục mới gần nhất; bóng mất trục thì xoá; mỗi đầu trục một bóng
  const frL = lines.filter((L) => fresh(L.id));
  for (let i = 0; i < bubs.length; i++) {
    const b = bubs[i]; if (!fresh(b.id) || !frL.length) continue;
    const L0 = lid.get(b.gb.id); if (L0 && fresh(L0.id)) continue;
    let best = null, bd = 2.5 * grR();
    for (const L of frL) for (const e of [0, 1]) { const d = dist(grBubP(L, e), b.p); if (d < bd) { bd = d; best = [L, e]; } }
    if (best) bubs[i] = put(b, { ...b, gb: { id: best[0].id, e: best[1] } });
  }
  const seen = new Set();
  for (const b of bubs) {
    const L = lid.get(b.gb.id), key = b.gb.id + ':' + b.gb.e;
    if (!L || seen.has(key)) { kill.add(b.id); continue; } seen.add(key);
  }
  // trục mới (Offset, Copy một trục) chưa có bóng: thêm bóng ở các đầu như trục cùng phương
  const hasB = new Map(); for (const b of bubs) if (!kill.has(b.id)) { const k = b.gb.id; hasB.set(k, (hasB.get(k) || 0) | (1 << b.gb.e)); }
  for (const L of frL) {
    if (hasB.has(L.id)) continue;
    const sib = lines.find((o) => o !== L && !fresh(o.id) && o.gr.g === L.gr.g && o.gr.f === L.gr.f && hasB.has(o.id)); if (!sib) continue;
    const m = hasB.get(sib.id), sm = grMain(sib, sib.gr.f), lm = grMain(L, L.gr.f);
    for (const e of [0, 1]) if (m & (1 << e)) { const le = e === sm ? lm : 1 - lm; adds.push(mkBub(L, le, '')); }
  }
  // đánh số lại theo thứ tự trên bản vẽ
  const fams = new Map(); for (const L of lines) { const k = L.gr.g + ':' + L.gr.f; if (!fams.has(k)) fams.set(k, []); fams.get(k).push(L); }
  const labOf = new Map(), famOf = new Map();
  for (const [k, ls] of fams) {
    const { n } = grAxes(ls[0], ls[0].gr.f), rv = ls[0].gr.rv, chr = ls[0].gr.c;
    ls.sort((p, q) => dot(mid(p.a, p.b), n) - dot(mid(q.a, q.b), n)); famOf.set(k, ls);
    const auto = (rv ? [...ls].reverse() : ls).filter((L) => !L.gr.s); auto.forEach((L, i) => labOf.set(L.id, grLab(i, chr)));
    for (const L of ls) if (L.gr.s) labOf.set(L.id, L.gr.s);
  }
  for (const b of bubs) {
    if (kill.has(b.id)) continue; const L = lid.get(b.gb.id), s = labOf.get(L.id) || '', p = grBubP(L, b.gb.e);
    if (b.s !== s || dist(b.p, p) > 1e-9 || b.a) put(b, { ...b, s, p, a: 0 });
  }
  for (const b of adds) b.s = labOf.get(b.gb.id) || '';
  // dim trục: chân dim tính lại từ trục; thêm, xoá, đổi thứ tự trục thì dựng lại cả hàng
  const rows = new Map(); for (const d of gdims) { const k = d.gd.g + ':' + d.gd.f + ':' + d.gd.r; if (!rows.has(k)) rows.set(k, []); rows.get(k).push(d); }
  for (const [k, ds] of rows) {
    const [g, f, r] = k.split(':'), ls = famOf.get(g + ':' + f);
    if (!ls || ls.length < 2) { for (const d of ds) kill.add(d.id); continue; }
    const { n, t } = grAxes(ls[0], f);
    const want = r === 'tg' ? [[ls[0].id, ls[ls.length - 1].id]] : ls.slice(1).map((L, i) => [ls[i].id, L.id]);
    const wk = new Set(want.map(([a, b]) => a + ',' + b)), cov = new Set(ds.flatMap((d) => [d.gd.a, d.gd.b]));
    const stale = ds.some((d) => !wk.has(d.gd.a + ',' + d.gd.b)) || (r === 'tr' && ls.some((L) => fresh(L.id) && !cov.has(L.id)));
    const foot = (d, L) => grAt(L, t, dot(d.q, t) + d.gd.o);
    if (!stale) {
      for (const d of ds) {
        const A = lid.get(d.gd.a), B = lid.get(d.gd.b), p1 = foot(d, A), p2 = foot(d, B); if (!p1 || !p2) continue;
        const an = Math.abs(crs(dir(d.an || 0), n)) > 1e-6 ? ang(n) : d.an;
        if (dist(p1, d.p1) > 1e-9 || dist(p2, d.p2) > 1e-9 || an !== d.an) put(d, { ...d, p1, p2, an });
      }
      continue;
    }
    const d0 = ds[0]; for (const d of ds) kill.add(d.id);
    for (const [a, b] of want) {
      const A = lid.get(a), B = lid.get(b), p1 = foot(d0, A), p2 = foot(d0, B); if (!p1 || !p2) continue;
      const { id, ...rest } = d0; void id; adds.push({ ...rest, p1, p2, an: ang(n), gd: { ...d0.gd, a, b } });
    }
  }
  if (kill.size) doc.ents = doc.ents.filter((e) => !kill.has(e.id));
  for (const e of adds) { const ne = addEnt(e, e.t === 'dim' ? 'dim' : 'ann'); if (dimPre && dimPre.doc === doc) dimPre.m.set(ne.id, ne); }
  if (kill.size) for (const id of kill) sel.delete(id);
}
// đang chọn trục, bóng số của một lưới: chip đảo chiều đánh số, bóng 1 hay 2 đầu ngay trên thanh nhắc
function gridSelChips() {
  const ls = selEnts().map((e) => isGridL(e) ? e : isBub(e) ? byId(e.gb.id) : null);
  if (!ls.length || ls.some((L) => !isGridL(L)) || new Set(ls.map((L) => L.gr.g)).size > 1) return null;
  const g = ls[0].gr.g, fs = [...new Set(ls.map((L) => L.gr.f))].sort();
  const famL = (f) => doc.ents.filter((L) => isGridL(L) && L.gr.g === g && L.gr.f === f);
  const all = fs.flatMap(famL), bubs = doc.ents.filter((b) => isBub(b) && all.some((L) => L.id === b.gb.id));
  const two = all.every((L) => bubs.filter((b) => b.gb.id === L.id).length >= 2);
  const chips = fs.map((f) => { const L0 = famL(f)[0]; return { t: `Đảo ${L0.gr.c ? 'chữ' : 'số'}`, on: !!L0.gr.rv, f: () => {
    snapshot(); for (const L of famL(f)) { const { rv, ...gr } = L.gr; replaceEnt(L, { ...L, gr: rv ? gr : { ...gr, rv: 1 } }); } afterChange(); refreshPrompt();
  } }; });
  chips.push({ t: 'Bóng 2 đầu', on: two, f: () => {
    snapshot();
    if (two) { const gone = new Set(bubs.filter((b) => { const L = byId(b.gb.id); return b.gb.e !== grMain(L, L.gr.f); }).map((b) => b.id)); doc.ents = doc.ents.filter((e) => !gone.has(e.id)); for (const id of gone) sel.delete(id); }
    else { ensureLayer('SO-TRUC'); for (const L of all) for (const e of [0, 1]) if (!bubs.some((b) => b.gb.id === L.id && b.gb.e === e)) addEnt(mkBub(L, e, ''), 'ann'); }
    afterChange(); refreshPrompt();
  } });
  const labs = ls.map((L) => { const b = doc.ents.find((x) => isBub(x) && x.gb.id === L.id); return b ? b.s : ''; }).filter(Boolean);
  chips.push({ t: 'Đặt cột', f: () => setTool('col') });
  chips.push({ t: 'Dựng tường', f: () => { const ids = [...new Set(ls.map((L) => L.id))]; setTool('wallax', { ax: 1 }); wallMake(ids.flatMap((id) => waAxisSegs(byId(id)))); } });
  return [labs.length && labs.length <= 4 ? `Trục ${[...new Set(labs)].join(', ')}: kéo trục hay kéo bóng là dim đổi` : 'Lưới trục: kéo trục hay kéo bóng là dim đổi', chips];
}
// ================= TƯỜNG THEO TRỤC (kiểu ww của YQArch) =================
// Tường vẫn là polyline kín layer TUONG hatch ANSI31 như tường vẽ tay (cửa tự khoét, dim nhanh, đo m² dùng như cũ), thêm e.wt = { g: nhóm, s: các đoạn tâm }.
// Đoạn: { p, q: mốc, t: dày, o: tâm tường lệch khỏi trục (dương là bên trái chiều p→q) }; mốc { a, b: id 2 trục } là giao 2 trục, hoặc { p: [x, y] } là điểm cố định.
// Cả nhóm gộp thành một khối nên góc L, chữ T, chữ thập liền nhau; phòng khép kín thì lỗ phòng ghép vào vòng ngoài bằng đường nối ẩn (cạnh đôi, không vẽ nét).
const WA = Object.assign({ t: 220, o: 0 }, JSON.parse(LS.getItem('sadcu-tuong') || '{}'));
const saveWA = () => LS.setItem('sadcu-tuong', JSON.stringify(WA));
const isAxL = (e) => !!e && e.t === 'line' && !lkd(e) && visible(e) && (isGridL(e) || isAxisE(e)) && dist(e.a, e.b) > 1;
const waAxes = () => doc.ents.filter(isAxL);
const waRef = (r, get = byId) => { if (r.p) return r.p; const A = get(r.a), B = get(r.b); if (!A || !B || A.t !== 'line' || B.t !== 'line') return null; return G.lineX(A.a, A.b, B.a, B.b); };
const waKey = (r) => r.p ? r.p.map((x) => Math.round(x)).join(',') : [r.a, r.b].sort((x, y) => x - y).join('x');
const waSegKey = (s) => [waKey(s.p), waKey(s.q)].sort().join('|');
const waLR = () => ['Phải', 'Giữa', 'Trái'][WA.o + 1];
// giao các trục không song song, nằm trên cả 2 đoạn trục
function waNodes(axes = waAxes()) {
  const out = [];
  for (let i = 0; i < axes.length; i++) for (let j = i + 1; j < axes.length; j++) {
    const A = axes[i], B = axes[j]; if (Math.abs(crs(norm(sub(A.b, A.a)), norm(sub(B.b, B.a)))) < 0.02) continue;
    const p = G.lineX(A.a, A.b, B.a, B.b); if (!p) continue;
    if (G.distSeg(p, { k: 'L', a: A.a, b: A.b }) > 1 || G.distSeg(p, { k: 'L', a: B.a, b: B.b }) > 1) continue;
    out.push({ p, r: { a: A.id, b: B.id } });
  }
  return out;
}
// các đoạn tường dọc một trục, nối các giao trục liên tiếp; chiều đi lên (trục đứng) hoặc sang phải (trục ngang) để lệch trái, phải cho đều
function waAxisSegs(L, nodes) {
  if (!isAxL(L)) return [];
  let a = L.a, b = L.b; const v0 = sub(b, a); if (Math.abs(v0[0]) >= Math.abs(v0[1]) ? v0[0] < 0 : v0[1] < 0) [a, b] = [b, a];
  const u = norm(sub(b, a)), ns = (nodes || waNodes()).filter((n) => n.r.a === L.id || n.r.b === L.id).map((n) => ({ ...n, k: dot(sub(n.p, a), u) })).sort((x, y) => x.k - y.k);
  const out = [];
  for (let i = 1; i < ns.length; i++) if (ns[i].k - ns[i - 1].k > 1) out.push({ p: ns[i - 1].r, q: ns[i].r, t: WA.t, o: WA.o * WA.t / 2 });
  return out;
}
const waRing = (ring) => {
  let r = ring.slice(0, -1).map((p) => [Math.round(p[0] * 100) / 100, Math.round(p[1] * 100) / 100, 0]);
  for (let k = 0; k < 3 && r.length > 2; k++) r = r.filter((b, i) => { const a = r[(i - 1 + r.length) % r.length], c = r[(i + 1) % r.length]; return dist(a, b) > 0.01 && Math.abs(crs(sub(b, a), sub(c, b))) / (dist(a, c) || 1) > 0.01; });
  return r;
};
// hình tường từ các đoạn: mỗi đoạn là một dải 2 mặt, đầu đoạn kéo tới mặt xa của tường gặp ở nút, rồi gộp cả nhóm
function waGeo(segs, get = byId) {
  const S = [];
  for (const s of segs) { const P = waRef(s.p, get), Q = waRef(s.q, get); if (!P || !Q || dist(P, Q) < 1) return null; const u = norm(sub(Q, P)); S.push({ s, P, Q, u, n: perp(u) }); }
  if (!S.length) return null;
  const ext = (A, X, uo) => {
    let e = 0;
    for (const B of S) {
      if (B === A || Math.abs(crs(A.u, B.u)) < 0.02 || G.distSeg(X, { k: 'L', a: B.P, b: B.Q }) > 1) continue;
      const k = dot(uo, B.n), xb = dot(sub(X, B.P), B.n); if (Math.abs(k) < 1e-6) continue;
      for (const fB of [B.s.o - B.s.t / 2, B.s.o + B.s.t / 2]) for (const fA of [A.s.o - A.s.t / 2, A.s.o + A.s.t / 2]) {
        const tau = (fB - xb - fA * dot(A.n, B.n)) / k; if (tau > e) e = Math.min(tau, 3 * Math.max(A.s.t, B.s.t));
      }
    }
    return e;
  };
  const polys = S.map((A) => {
    const eP = ext(A, A.P, mul(A.u, -1)), eQ = ext(A, A.Q, A.u), P0 = sub(A.P, mul(A.u, eP)), Q0 = add(A.Q, mul(A.u, eQ)), c = (p, f) => add(p, mul(A.n, f));
    const f1 = A.s.o - A.s.t / 2, f2 = A.s.o + A.s.t / 2, r = [c(P0, f1), c(Q0, f1), c(Q0, f2), c(P0, f2)];
    return [[...r, r[0]]];
  });
  let mp; try { mp = globalThis.polygonClipping.union(...polys); } catch { return null; }
  return mp.map((pg) => {
    const rings = pg.map(waRing).filter((r) => r.length >= 3); if (!rings.length) return null;
    const v = rings.length > 1 ? G.bridgeHoles(rings[0], rings.slice(1)) : rings[0];
    return v && { t: 'pl', cl: true, v: v.map((p) => [p[0], p[1]]) };
  }).filter(Boolean);
}
const isDoorE = (e) => e.t === 'blk' && !!doorBase(e) && !!doorHole(e);
// lỗ khoét của cửa, nhô ra 2 ly hai mặt tường cho cắt sạch
function waHole(e) {
  const H = doorHole(e); if (!H) return null; const uy = perp(dir(e.a || 0)), v = H.v;
  return { t: 'pl', cl: true, v: [sub(v[0], mul(uy, 2)), sub(v[1], mul(uy, 2)), add(v[2], mul(uy, 2)), add(v[3], mul(uy, 2))] };
}
// cửa, cửa sổ đang nằm trên đoạn tường nào: nhớ chỗ đứng theo đoạn (dọc trục, lệch khỏi trục) để dời theo khi trục dời
function waDoors(segs, get = byId) {
  const S = segs.map((s, i) => { const P = waRef(s.p, get), Q = waRef(s.q, get); if (!P || !Q || dist(P, Q) < 1) return null; const u = norm(sub(Q, P)); return { i, s, P, Q, u, n: perp(u), L: dist(P, Q) }; }).filter(Boolean);
  const out = [];
  for (const e of doc.ents) {
    if (!isDoorE(e)) continue; const H = doorHole(e), c = mul(H.v.reduce((a, p) => add(a, p), [0, 0]), 1 / 4);
    const A = S.find((A) => { const k = dot(sub(c, A.P), A.u), y = dot(sub(c, A.P), A.n); return k > -1 && k < A.L + 1 && Math.abs(y - A.s.o) <= A.s.t / 2 + 1; });
    if (!A) continue; const q = dot(sub(c, A.P), A.u) > A.L / 2, O = q ? A.Q : A.P; // giữ khoảng cách tới đầu đoạn gần hơn (cửa sát góc phòng vẫn sát góc)
    out.push({ id: e.id, i: A.i, q, so: A.s, lp: [dot(sub(e.p, O), A.u), dot(sub(e.p, O), A.n)], da: (e.a || 0) - ang(A.u) });
  }
  return out;
}
// dựng lại cả nhóm tường g: bỏ tường cũ, thêm tường mới (giữ id cũ để dim liên kết còn bám), dời cửa theo đoạn tường rồi khoét lại
const waOwn = new Set(); // tường vừa dựng lại trong lượt này (không phải người dùng tự sửa)
function wallRegen(g, segs, olds, doors) {
  const geo = waGeo(segs); if (!geo || !geo.length) return false;
  const ids = olds.map((e) => e.id), base = olds[0] || {}, dead = new Set(ids);
  doc.ents = doc.ents.filter((e) => !dead.has(e.id)); for (const id of ids) sel.delete(id);
  ensureLayer('TUONG');
  geo.forEach((pl, k) => {
    const e = { ...pl, L: base.L || 'TUONG', hatch: base.hatch || 'ANSI31', wt: { g, s: segs } };
    for (const key of ['c', 'lt', 'lw', 'hs', 'lts']) if (base[key] != null) e[key] = base[key];
    if (k < ids.length) { e.id = ids[k]; doc.ents.push(e); } else addEnt(e, 'wall');
    waOwn.add(e.id);
  });
  for (const D of doors || []) {
    const s = segs[D.i], P = waRef(s.p), Q = waRef(s.q); let e = byId(D.id); if (!P || !Q || !e) continue;
    const u = norm(sub(Q, P)), n = perp(u), win = doorBase(e) === 'cua-so', so = D.so;
    let y = D.lp[1];
    if (so.t !== s.t || so.o !== s.o) y = win ? s.o : s.o + Math.sign(y - so.o || 1) * s.t / 2; // đổi dày, lệch tường: cửa vẫn áp mặt tường, cửa sổ vẫn giữa tường
    const ne = { ...e, p: add(D.q ? Q : P, add(mul(u, D.lp[0]), mul(n, y))), a: ang(u) + D.da };
    if (win) ne.d = Math.round(s.t); else if (e.tk) ne.tk = Math.round(s.t);
    e = replaceEnt(e, ne);
    const hole = waHole(e); if (!hole) continue; const hb = info(hole).bb;
    for (const w of doc.ents.filter((x) => x.wt && x.wt.g === g)) { const b = info(w).bb; if (b[0] > hb[2] || b[2] < hb[0] || b[1] > hb[3] || b[3] < hb[1]) continue; cutWall({ hole, wall: w }); }
  }
  for (const e of doc.ents) if (e.wt && e.wt.g === g) waOwn.add(e.id);
  return true;
}
const waUnlink = (es) => { for (const e of es) if (byId(e.id) === e) { const { wt, ...r } = e; void wt; replaceEnt(e, r); } };
const waGroups = () => { const m = new Map(); for (const e of doc.ents) if (e.wt) { if (!m.has(e.wt.g)) m.set(e.wt.g, []); m.get(e.wt.g).push(e); } return m; };
// dựng tường từ các đoạn mới; tường theo trục có sẵn chạm vào thì gộp chung một nhóm (góc, chữ T liền nhau). Đoạn trùng đoạn cũ thì lấy dày, lệch mới
function wallMake(nsegs) {
  if (!nsegs || !nsegs.length) { toast('Chưa có đoạn trục nào để dựng tường (cần ít nhất 2 trục cắt nhau)'); return false; }
  const g0 = waGeo(nsegs); if (!g0 || !g0.length) { toast('Không dựng được tường ở đây'); return false; }
  const touch = new Set();
  for (const [g, es] of waGroups()) if (es.some((e) => g0.some((p) => { try { return canBool(e, p); } catch { return false; } }))) touch.add(g);
  const groups = waGroups(), olds = [...touch].flatMap((g) => groups.get(g)), oldSegs = [...touch].flatMap((g) => groups.get(g)[0].wt.s);
  const merged = new Map(); for (const s of [...oldSegs, ...nsegs]) merged.set(waSegKey(s), s);
  const segs = [...merged.values()], idx = new Map(segs.map((s, i) => [waSegKey(s), i]));
  const doors = waDoors(oldSegs).map((D) => ({ ...D, i: idx.get(waSegKey(oldSegs[D.i])) })).filter((D) => D.i != null);
  snapshot();
  const g = touch.size ? Math.min(...touch) : Math.max(0, ...doc.ents.map((e) => e.wt ? e.wt.g : 0)) + 1;
  if (!wallRegen(g, segs, olds, doors)) { hist.pop(); toast('Không dựng được tường ở đây'); return false; }
  afterChange();
  toast(`Đã dựng ${nsegs.length} đoạn tường dày ${fmtNum(nsegs[0].t)}${touch.size ? ', nối liền với tường cũ' : ''}`);
  return true;
}
// trục dời (kéo grip, Move, Stretch, kéo bóng số): tường bám trục dựng lại theo, cửa chạy theo đoạn tường, dim liên kết đổi số
function wallFollow(pre) {
  const own = new Set(waOwn); waOwn.clear();
  try { wallFollow1(pre, own); } finally { waOwn.clear(); } // tường dựng lại ngay trong lượt này không tính cho lượt sau
}
function wallFollow1(pre, own) {
  if (!pre || pre.doc !== doc) return;
  const groups = waGroups(); if (!groups.size) return;
  const preG = new Map(); for (const e of pre.m.values()) if (e.wt) { if (!preG.has(e.wt.g)) preG.set(e.wt.g, []); preG.get(e.wt.g).push(e); }
  for (const [g, es] of groups) {
    if (es.some((e) => own.has(e.id))) continue; // vừa dựng bằng lệnh tường
    const was = preG.get(g) || [], fresh = es.filter((e) => !pre.m.has(e.id));
    if (fresh.length && was.length && was.every((o) => byId(o.id) === o)) { waUnlink(fresh); continue; } // copy tường: bản copy là tường thường
    const segs = es[0].wt.s, ids = [...new Set(segs.flatMap((s) => [s.p, s.q]).flatMap((r) => r.p ? [] : [r.a, r.b]))];
    const moved = ids.some((id) => pre.m.get(id) !== byId(id));
    const edited = es.some((e) => { const o = pre.m.get(e.id); return o && o !== e && JSON.stringify(o.v) !== JSON.stringify(e.v); });
    if (!moved) { if (edited) waUnlink(es); continue; } // tự sửa tường (Move, grip, Stretch…): thôi bám trục cho khỏi mất phần sửa
    if (ids.some((id) => !isAxL(byId(id)))) { waUnlink(es); toast('Trục đã xoá: tường ở đó thôi bám trục'); continue; }
    if (edited || fresh.length) continue; // dời cả trục lẫn tường một lượt: để nguyên
    const get0 = (id) => pre.m.get(id), doors = waDoors(segs, get0);
    // dim chân nằm trên mặt tường (hàng chi tiết của dim nhanh…): chân chạy theo đoạn tường chứa nó
    const fr = (get) => segs.map((s) => { const P = waRef(s.p, get), Q = waRef(s.q, get); if (!P || !Q || dist(P, Q) < 1) return null; const u = norm(sub(Q, P)); return { s, P, Q, u, n: perp(u), L: dist(P, Q) }; });
    const S0 = fr(get0), S1 = fr(byId), wsegs = es.flatMap((e) => info(pre.m.get(e.id) || e).segs);
    const mapPt = (X) => {
      if (!wsegs.some((g) => G.distSeg(X, g) < 0.05)) return null;
      for (let i = 0; i < S0.length; i++) {
        const A = S0[i], B = S1[i]; if (!A || !B) continue; const k = dot(sub(X, A.P), A.u), y = dot(sub(X, A.P), A.n);
        if (k < -A.s.t * 3 || k > A.L + A.s.t * 3 || Math.abs(y - A.s.o) > A.s.t / 2 + 0.05) continue;
        const q = k > A.L / 2, kk = q ? dot(sub(X, A.Q), A.u) : k; return add(q ? B.Q : B.P, add(mul(B.u, kk), mul(B.n, y)));
      }
      return null;
    };
    const dmv = [];
    for (const d of doc.ents) { if (d.t !== 'dim' || d.k || d.gd) continue; const n1 = mapPt(d.p1), n2 = mapPt(d.p2); if (n1 || n2) dmv.push([d, n1 || d.p1, n2 || d.p2]); }
    if (!wallRegen(g, segs, es, doors)) { waUnlink(es); continue; }
    for (const [d, n1, n2] of dmv) { const n = dimFeet(d, n1, n2); if (n && byId(d.id) === d) replaceEnt(d, n); }
  }
}
// chọn tường theo trục: đổi dày, lệch cả nhóm ngay trên thanh nhắc
function wallSelChips() {
  const es = selEnts(); if (!es.length || !es.every((e) => e.wt)) return null;
  const gs = new Set(es.map((e) => e.wt.g)); if (gs.size > 1) return null;
  const g = es[0].wt.g, all = doc.ents.filter((e) => e.wt && e.wt.g === g), segs = all[0].wt.s;
  const ts = [...new Set(segs.map((s) => s.t))], tNow = ts.length === 1 ? ts[0] : null;
  const setT = (t) => {
    const ns = segs.map((s) => ({ ...s, t, o: Math.sign(s.o) * t / 2 }));
    snapshot(); const doors = waDoors(segs).map((D) => ({ ...D, so: segs[D.i] }));
    if (!wallRegen(g, ns, all, doors)) { hist.pop(); return; }
    sel = new Set(doc.ents.filter((e) => e.wt && e.wt.g === g).map((e) => e.id)); afterChange(); refreshPrompt(); toast(`Tường dày ${t}`);
  };
  const chips = WA_T.map((t) => ({ t: String(t), on: tNow === t, f: () => setT(t) }));
  chips.push({ t: 'Thôi bám trục', f: () => { snapshot(); waUnlink(all); afterChange(); refreshPrompt(); toast('Tường thành tường thường, kéo trục không chạy theo nữa'); } });
  return [`Tường theo trục${tNow ? ' dày ' + tNow : ''}: kéo trục là tường chạy theo`, chips];
}
// chip dày tường dùng chung cho tường theo tim và tường chữ nhật (Nam 21/12/2026: 110, 140, 220, 240; gõ dày khác khi chưa có điểm đầu)
const WA_T = [110, 140, 220, 240];
function waThkChips() {
  const chips = WA_T.map((t) => ({ t: String(t), on: WA.t === t, f: () => { WA.t = t; saveWA(); refreshPrompt(); redraw(); } }));
  if (!WA_T.includes(WA.t)) chips.unshift({ t: `Dày ${fmtNum(WA.t)}`, on: true, f: () => {} });
  return chips;
}
function wallAxTool() {
  let path = [], cur = null, st = null, hov = null, hovL = null;
  sel.clear();
  const nodes = () => waNodes();
  const nodeAt = (sp) => { let best = null, bd = tolPx() * 1.3; for (const n of nodes()) { const d = len(sub(toS(n.p), sp)); if (d < bd) { bd = d; best = n; } } return best; };
  const axisAt = (sp) => { const wp = toW(sp); let best = null, bd = tolPx() / view.z; for (const L of waAxes()) { const d = G.distSeg(wp, { k: 'L', a: L.a, b: L.b }); if (d < bd) { bd = d; best = L; } } return best; };
  const last = () => path[path.length - 1];
  const ptAt = (sp) => {
    const n = nodeAt(sp); if (n) return { r: n.r, p: n.p };
    const s = snapAt(sp, path.length ? last().p : undefined);
    return path.length || (s.k && !['nea', 'trk'].includes(s.k)) || waAxes().length < 2 ? { r: { p: [s.p[0], s.p[1]] }, p: s.p } : null; // chưa có lưới trục: chạm đâu cũng là điểm đầu (Nam 16/12/2026)
  };
  const mkSeg = (a, b) => ({ p: a.r, q: b.r, t: WA.t, o: WA.o * WA.t / 2 });
  const legs = (extra, close) => { const P = extra ? [...path, extra] : path, out = []; for (let i = 1; i < P.length; i++) if (dist(P[i - 1].p, P[i].p) > 1) out.push(mkSeg(P[i - 1], P[i])); if (close && P.length >= 3) out.push(mkSeg(P[P.length - 1], P[0])); return out; };
  const boxSegs = (a, b) => {
    const x0 = Math.min(a[0], b[0]), x1 = Math.max(a[0], b[0]), y0 = Math.min(a[1], b[1]), y1 = Math.max(a[1], b[1]), ns = nodes(), out = [];
    for (const L of waAxes()) for (const s of waAxisSegs(L, ns)) { const m = mid(waRef(s.p), waRef(s.q)); if (m[0] >= x0 && m[0] <= x1 && m[1] >= y0 && m[1] <= y1) out.push(s); }
    return out;
  };
  const far = (sp, ev) => st && len(sub(sp, st.sp)) > (ev && ev.pointerType === 'touch' ? 9 : 4);
  const T = {
    btn: 'line', num: true, noFrom: true, endKeys: true, ownDbl: true, grips: false,
    idle: () => !path.length,
    kpQuiet: () => !path.length, // chưa có điểm đầu: dày chọn bằng chip, chạm ô số mới bật bàn phím cho khỏi che bản vẽ
    kpLab: () => path.length ? 'Dài (hoặc x,y)' : 'Dày tường (mm)',
    get base() { return path.length ? last().p : null; },
    prompt: () => {
      const chips = waThkChips();
      chips.push({ t: `Lệch ${waLR()}`, f: () => { WA.o = WA.o === 0 ? 1 : WA.o === 1 ? -1 : 0; saveWA(); toast(WA.o ? `Tường nằm hẳn bên ${waLR().toLowerCase()} trục (theo chiều vẽ; trục đứng đi lên, trục ngang đi sang phải)` : 'Tâm tường nằm đúng trục'); refreshPrompt(); redraw(); } });
      if (path.length) {
        if (path.length >= 3) chips.push({ t: 'Đóng', f: () => T.finish(true) });
        chips.push({ t: 'Bỏ điểm vừa vẽ', f: () => T.undoStep() }, finishBtn(() => T.finish()));
        return [`Tường ${fmtNum(WA.t)}: chạm điểm tiếp, hoặc gõ dài theo hướng tay; chạm lại điểm cuối là dựng`, chips];
      }
      chips.push({ t: 'Chữ nhật', f: () => { WA.m = 'cn'; saveWA(); setTool('wallax'); } }, { t: 'Vách TC', f: () => setTool('tc') }, { t: 'Cột', f: () => setTool('col') }); // vẽ tường bằng hình chữ nhật, tự gộp; cột tự chia tường
      chips.push(finishBtn(() => setTool('sel')));
      return [waAxes().length >= 2 ? `Tường ${fmtNum(WA.t)}: kéo khung, chạm trục, hoặc chạm các giao trục` : `Tường ${fmtNum(WA.t)}: kéo một phát theo tâm tường, hoặc chạm điểm đầu rồi gõ dài`, chips];
    },
    // Nam 16/12/2026: đã có điểm đầu thì gõ số là dài theo hướng tay (như Line), x,y là dời tới điểm tiếp; chưa có điểm đầu thì số là dày tường
    number(str) {
      if (path.length) {
        const b = last().p, v = parseVec(str, kpDir || (cur && sub(cur.p, b)) || (lastSp && sub(toW(lastSp), b)), b); if (!v || !v.rel || len(v.rel) < 1) return false;
        const q = add(b, v.rel); path.push({ r: { p: [q[0], q[1]] }, p: q }); cur = null; refreshPrompt(); redraw(); return true;
      }
      const v = Number(String(str).replace(',', '.')); if (!(v >= 20 && v <= 1000)) return false; WA.t = Math.round(v); saveWA(); refreshPrompt(); redraw(); return true;
    },
    down(sp) { const n = nodeAt(sp), s0 = n ? null : snapAt(sp); st = { sp, cur: sp, moved: false, a: n ? { r: n.r, p: n.p } : { r: { p: [s0.p[0], s0.p[1]] }, p: s0.p } }; },
    move(sp, ev) {
      if (st && !path.length) { // kéo: qua lưới trục là khung dựng tường; không trúng đoạn trục nào thì kéo một phát ra đoạn tường dày đang chọn
        if (st.moved || far(sp, ev)) { st.moved = true; st.cur = sp; st.box = waAxes().length >= 2 && boxSegs(toW(st.sp), toW(sp)).length > 0; if (!st.box) { const n = nodeAt(sp); snapRes = n ? null : snapAt(sp, st.a.p); st.b = n ? { r: n.r, p: n.p } : { r: { p: [snapRes.p[0], snapRes.p[1]] }, p: snapRes.p }; } else snapRes = null; redraw(); }
        return;
      }
      if (!st && ev && ev.pointerType === 'touch') return;
      hov = nodeAt(sp); hovL = !hov && !path.length ? axisAt(sp) : null;
      if (path.length) { const q = ptAt(sp); cur = q; snapRes = hov ? null : snapAt(sp, last().p); } else { cur = null; const s = hov || hovL ? null : snapAt(sp); snapRes = s && s.k && !['nea', 'trk'].includes(s.k) ? s : null; }
      redraw();
    },
    up(sp) {
      const s = st; st = null; snapRes = null;
      if (s && s.moved && !path.length) {
        if (s.box) { const a = toW(s.sp), b = toW(s.cur), segs = boxSegs(a, b); if (segs.length) wallMake(segs); else toast('Khung chưa bao đoạn trục nào (đoạn giữa 2 giao trục)'); }
        else if (s.b && dist(s.a.p, s.b.p) > 1) path = [s.a, s.b]; // kéo một phát ra đoạn tường đầu, chạm tiếp hoặc gõ dài để nối, Xong là dựng
        refreshPrompt(); redraw(); return;
      }
      const pt = ptAt(sp);
      if (!path.length) {
        if (nodeAt(sp)) path = [pt];
        else { const L = axisAt(sp); if (L) { if (!wallMake(waAxisSegs(L))) toast('Trục này chưa cắt trục nào'); } else if (pt) path = [pt]; else { setTool('sel'); return; } }
        hov = hovL = null; refreshPrompt(); redraw(); return;
      }
      if (!pt) return;
      if (dist(pt.p, last().p) < 1e-6) { T.finish(); return; }
      if (path.length >= 3 && dist(pt.p, path[0].p) < 1e-6) { T.finish(true); return; }
      path.push(pt); cur = null; refreshPrompt(); redraw();
    },
    finish(close) { const segs = legs(null, close); path = []; cur = null; if (segs.length) wallMake(segs); refreshPrompt(); redraw(); },
    endKey() { if (!path.length) return false; T.finish(); return true; },
    undoStep() { if (!path.length) return false; path.pop(); refreshPrompt(); return true; },
    cancelPress() { st = null; redraw(); },
    cancel() { if (path.length >= 2) T.finish(); path = []; },
    draw(c, V) {
      const pre = (segs) => { const g = segs.length && waGeo(segs); if (!g) return; for (const e of g) drawEnt(c, V, { ...e, L: 'TUONG' }, { color: C_PRE(), dash: [6, 4], lwpx: 1.6 }); };
      c.save(); c.strokeStyle = C_PRE();
      for (const n of nodes()) { const q = toS(n.p), on = hov && waKey(hov.r) === waKey(n.r); c.lineWidth = on ? 2 : 1; c.beginPath(); c.arc(q[0], q[1], on ? 7 : 3.5, 0, G.TAU); c.stroke(); }
      c.restore();
      if (st && st.moved && !path.length && !st.box) { if (st.b) { pre([mkSeg(st.a, st.b)]); const s = toS(st.b.p), L2 = dist(st.a.p, st.b.p); if (L2 > 1) label(c, s[0] + 46, s[1] - 28, `${fmtNum(L2)} · dày ${fmtNum(WA.t)}`); } return; }
      if (st && st.moved && !path.length) {
        c.save(); c.fillStyle = 'rgba(34,197,94,.10)'; c.strokeStyle = '#22c55e'; c.lineWidth = 1.2; c.setLineDash([6, 4]); c.beginPath(); c.rect(st.sp[0], st.sp[1], st.cur[0] - st.sp[0], st.cur[1] - st.sp[1]); c.fill(); c.stroke(); c.restore();
        pre(boxSegs(toW(st.sp), toW(st.cur))); return;
      }
      if (hovL) { drawEnt(c, V, hovL, { color: C_SEL(), extra: 1.5 }); pre(waAxisSegs(hovL)); }
      if (path.length) {
        pre(legs(cur && dist(cur.p, last().p) > 1 ? cur : null));
        c.save(); c.strokeStyle = C_PRE(); c.lineWidth = 1; c.setLineDash([3, 3]); c.beginPath(); path.forEach((q, i) => { const s = toS(q.p); i ? c.lineTo(s[0], s[1]) : c.moveTo(s[0], s[1]); }); if (cur) { const s = toS(cur.p); c.lineTo(s[0], s[1]); } c.stroke(); c.restore();
        if (cur) { const s = toS(cur.p), L2 = dist(last().p, cur.p); if (L2 > 1) label(c, s[0] + 46, s[1] - 28, `${fmtNum(L2)} · dày ${fmtNum(WA.t)}`); }
      }
    },
  };
  return T;
}
// ================= TƯỜNG BẰNG HÌNH CHỮ NHẬT (chip "Chữ nhật" trong lệnh tường) =================
// Kéo hoặc chạm 2 góc ra một hình chữ nhật; chạm hay chồng lên tường có sẵn thì tự hoà trộn (gộp): nét giao bên trong mất, cạnh thẳng hàng nối thành một nét.
// Kết quả là polyline kín layer TUONG hatch ANSI31 như tường vẽ tay (kéo đỉnh, bo góc, cửa tự khoét, dim nhanh, DXF dùng như cũ).
// Tường trong nhà (chip "Tường trong nhà", Nam chốt 13/12/2026, chung cư): layer TUONG-XAY-MOI, chỉ gộp với tường trong nhà khác,
// không gộp vào tường bao (layer TUONG); phần chồng lên tường bao, cột bị trừ đi, tường trong nhà dừng đúng mặt tường bao, chỗ giáp có nét ngắt.
// Ngược lại vẽ tường bao cũng không gộp vào tường trong nhà. Kê khối lượng xây mới thì chỉ lấy layer TUONG-XAY-MOI.
const wrCand = (e, inner = false) => isClosedEnt(e) && isWallE(e) && !isTC(e) && !lkd(e) && !e.ho && visible(e) && !hide.has(e.id) && (e.L === WALL_IN) === !!inner;
// tường bao, cột cắt tường trong nhà (khoá rồi vẫn cắt)
const wrHard = (e) => isClosedEnt(e) && !e.ho && visible(e) && e.t !== 'blk' && e.L !== WALL_IN && !isTC(e) && (isCol(e) || isWallE(e));
function wrCut(out) {
  let n = 0;
  for (const w of doc.ents) {
    if (!wrHard(w)) continue; const wb = info(w).bb, nx = [];
    for (const r of out) {
      let ov = 0; if (bbHit(info(r).bb, wb, 0)) { try { ov = overlapArea(w, r); } catch { ov = 0; } }
      if (ov <= 1) { nx.push(r); continue; }
      let R; try { R = boolOp('trim', w, r); } catch { R = null; } if (!R) { nx.push(r); continue; }
      n++; nx.push(...R.add.filter((q) => tcArea(q) > 100).map((q) => ({ ...r, ...q, id: undefined })));
    }
    out = nx;
  }
  return { out: out.map((q) => { const o = { ...q }; delete o.id; return o; }), n };
}
// tường có sẵn chạm hoặc chồng lên các hình mới (chỉ tính chạm trực tiếp)
function wrTouch(adds, skip, inner = false) {
  const out = [];
  for (const w of doc.ents) {
    if (!wrCand(w, inner) || (skip && skip.has(w.id))) continue; const b = info(w).bb;
    if (adds.some((p) => { const pb = info(p).bb; if (!bbHit(pb, b, 0.5)) return false; try { return canBool(p, w); } catch { return false; } })) out.push(w);
  }
  return out;
}
// gộp các hình mới (adds, chưa nằm trong bản vẽ) và hình có sẵn (picks) với tường chạm vào; trả về số tường sau gộp hoặc 0
function wallMerge(adds, picks = [], inner = false) {
  const LW = inner ? WALL_IN : 'TUONG';
  const pk = new Set(picks.map((e) => e.id)), olds = [...picks, ...wrTouch([...adds, ...picks], pk, inner)];
  const base = olds.find((e) => e.L === LW) || {}, from = { L: LW, hatch: base.hatch || 'ANSI31' };
  for (const k of ['c', 'lt', 'lw', 'hs', 'lts']) if (base[k] != null) from[k] = base[k];
  let out; try { out = unionAll([...adds, ...olds], from); } catch { out = null; }
  let nCut = 0;
  if (inner && out && out.length) { const r = wrCut(out); out = r.out.map((q) => ({ ...q, ...from })); nCut = r.n; if (!out.length) { toast('Tường trong nhà nằm trọn trong tường bao, không còn gì để vẽ'); return 0; } }
  if (!out || !out.length) { toast('Không gộp được tường ở đây'); return 0; }
  snapshot();
  const area = (e) => { const b = info(e).bb; return (b[2] - b[0]) * (b[3] - b[1]); };
  const ids = olds.slice().sort((x, y) => area(y) - area(x)).map((e) => e.id), dead = new Set(olds.map((e) => e.id)), axis = olds.some((e) => e.wt);
  doc.ents = doc.ents.filter((e) => !dead.has(e.id)); for (const id of ids) sel.delete(id);
  ensureLayer(LW);
  const made = out.map((e, k) => { if (k < ids.length) { e.id = ids[k]; doc.ents.push(e); return e; } return addEnt(e, 'wall'); }); // giữ id cũ cho dim liên kết còn bám
  // cửa, cửa sổ có lỗ bị hình mới lấp: khoét lại
  for (const d of doc.ents.filter(isDoorE)) {
    const hole = waHole(d); if (!hole || !adds.some((p) => overlapArea(hole, p) > 1)) continue; const hb = info(hole).bb;
    for (const w of doc.ents.filter((x) => x.L === LW && isClosedEnt(x) && made.some((m) => m.id === x.id))) { if (bbHit(info(w).bb, hb, 0) && overlapArea(hole, w) > 1) cutWall({ hole, wall: w }); }
  }
  afterChange();
  const nIn = inner ? `tường trong nhà (layer ${WALL_IN})` : 'tường';
  toast((olds.length ? `Đã gộp ${adds.length + olds.length} hình thành ${out.length} ${nIn}${axis ? ', tường theo trục chỗ này thành tường thường' : ''}` : inner ? `Đã thêm ${nIn}` : 'Đã thêm tường, vẽ chồng hay chạm vào là tự gộp') + (nCut ? ', dừng ở mặt tường bao' : ''));
  return made.map((e) => e.id).filter((id) => byId(id)); // id tường sau gộp (cửa khoét lại thì có thể ra id mới)
}
// chọn từ 3 hình kín trở lên mà chúng chạm, chồng nhau: nút Gộp gộp cả lượt (tính một lần cho mỗi vùng chọn)
let muMemo = null;
function multiUnionOk(ord) {
  if (ord.length < 3 || ord.length > 60 || !ord.every((e) => isClosedEnt(e) && !lkd(e) && e.t !== 'blk')) return false;
  if (muMemo && muMemo.es.length === ord.length && muMemo.es.every((e, i) => e === ord[i])) return muMemo.ok;
  let ok = false; try { ok = unionAll(ord, {}).length < ord.length; } catch { ok = false; }
  muMemo = { es: ord, ok }; return ok;
}
// gộp nhiều hình đã chọn: tường (layer TUONG, hatch tường) thì gộp như tường chữ nhật, còn lại giữ thuộc tính hình chọn cuối
function unionSel(ord) {
  if (ord.every(isTC)) { const ids = tcMake([], ord, tcThick(ord[ord.length - 1])); if (ids) { sel = new Set(ids); updCtx(); refreshPrompt(); redraw(); } return; }
  if (ord.some(isWallE)) { const ids = wallMerge([], ord, ord.every((e) => e.L === WALL_IN)); if (ids) { sel = new Set(ids); updCtx(); refreshPrompt(); redraw(); } return; }
  let out; try { out = unionAll(ord, ord[ord.length - 1]); } catch { out = null; }
  if (!out || !out.length) { toast('Không tính được hình này'); return; }
  snapshot(); const d = new Set(ord.map((e) => e.id)); doc.ents = doc.ents.filter((x) => !d.has(x.id));
  sel = new Set(out.map((n) => addEnt(n).id)); afterChange(); refreshPrompt(); redraw(); toast(`Gộp ${ord.length} hình: ra ${out.length} hình`);
}
function wallRectTool() {
  let a = null, cur = null, down = null, pick = false, box = null, pv = null;
  const picks = new Set();
  sel.clear();
  const mk = (p, q) => ({ t: 'rect', o: [Math.min(p[0], q[0]), Math.min(p[1], q[1])], w: Math.abs(q[0] - p[0]), h: Math.abs(q[1] - p[1]), a: 0, k: 0, r: 0 });
  // kéo dẹt (gần như một nét) thì cạnh ngắn lấy đủ dày tường đang chọn: kéo tới đâu ra tường tới đó (Nam 21/12/2026)
  const fit = (p, q) => { const dx = q[0] - p[0], dy = q[1] - p[1], t = WA.t; if (Math.max(Math.abs(dx), Math.abs(dy)) <= t) return q; if (Math.abs(dx) >= Math.abs(dy)) return Math.abs(dy) < t ? [q[0], p[1] + (Math.sign(dy) || 1) * t] : q; return Math.abs(dx) < t ? [p[0] + (Math.sign(dx) || 1) * t, q[1]] : q; };
  const pickEnts = () => [...picks].map(byId).filter(Boolean);
  const pickable = (e) => isClosedEnt(e) && !lkd(e) && !e.ho && visible(e) && e.t !== 'blk' && !isCol(e);
  // xem trước: tường bị gộp ẩn đi, vẽ đường bao sau gộp nét đứt
  const preview = (adds, ps = []) => {
    hide.clear(); pv = null; if (!adds.length && !ps.length) return;
    const inn = !!WA.tn, pk = new Set(ps.map((e) => e.id)), near = doc.ents.filter((w) => wrCand(w, inn) && !pk.has(w.id) && adds.some((p) => bbHit(info(p).bb, info(w).bb, 0.5)));
    for (const e of [...near, ...ps]) hide.add(e.id);
    try { pv = unionAll([...adds, ...ps, ...near], { L: inn ? WALL_IN : 'TUONG' }); if (inn && pv) pv = wrCut(pv).out; } catch { pv = null; }
  };
  // chạm nét, hoặc chạm vào lòng hình kín (lấy hình nhỏ nhất chứa chỗ chạm, vì tường mỏng khó chạm trúng nét)
  const pickAt = (sp) => {
    const h = hitEnt(sp); if (h && pickable(h)) return h;
    const wp = toW(sp); let best = null, ba = Infinity;
    for (const e of doc.ents) {
      if (!pickable(e)) continue; const bb = info(e).bb; if (wp[0] < bb[0] || wp[0] > bb[2] || wp[1] < bb[1] || wp[1] > bb[3]) continue;
      const inn = e.t === 'circle' ? dist(wp, e.c) <= e.r : G.pointInPoly(wp, G.shapeOf(e).pts); if (!inn) continue;
      const ar = (bb[2] - bb[0]) * (bb[3] - bb[1]); if (ar < ba) { ba = ar; best = e; }
    }
    return best;
  };
  const setPick = (on) => { pick = on; a = null; cur = null; box = null; picks.clear(); hide.clear(); pv = null; refreshPrompt(); redraw(); };
  const T = {
    btn: 'line', num: true, noFrom: true, endKeys: true, grips: false,
    idle: () => !a && !picks.size,
    kpQuiet: () => true, // không tự bật bàn phím số cho khỏi che bản vẽ (chạm ô số để gõ rộng,cao)
    kpLab: () => pick ? 'Chọn hình' : a ? 'Rộng,cao' : 'Điểm góc x,y',
    get base() { return a; },
    prompt: () => {
      if (pick) {
        const n = picks.size, chips = [];
        if (n) chips.push({ t: `Gộp thành tường (${n})`, go: true, f: () => { const ps = pickEnts(); hide.clear(); pv = null; picks.clear(); if (ps.length) wallMerge([], ps, !!WA.tn); refreshPrompt(); redraw(); } });
        chips.push({ t: 'Vẽ chữ nhật', f: () => setPick(false) });
        return [n ? `Đã chọn ${n} hình, chạm thêm hoặc bấm Gộp` : 'Chạm hoặc kéo khung chọn các hình kín đã vẽ để gộp thành tường', chips];
      }
      const chips = [
        ...waThkChips(),
        { t: 'Tường trong nhà', on: !!WA.tn, f: () => { WA.tn = !WA.tn; saveWA(); preview([]); refreshPrompt(); redraw(); toast(WA.tn ? `Tường trong nhà: layer ${WALL_IN}, gộp với nhau, không gộp vào tường bao` : 'Tường bao: layer TUONG, chồng lên là tự gộp'); } },
        { t: 'Theo trục', f: () => { WA.m = 'truc'; saveWA(); setTool('wallax'); } },
        { t: 'Gộp hình có sẵn', f: () => setPick(true) },
        { t: 'Vách TC', f: () => setTool('tc') },
        { t: 'Cột', f: () => setTool('col') },
      ];
      chips.push(finishBtn(() => setTool('sel')));
      return [a ? `Chạm góc đối diện, gõ rộng,cao (vd 3000,220), hoặc gõ một số là dài theo hướng tay, dày ${fmtNum(WA.t)}` : WA.tn ? 'Tường trong nhà: kéo hoặc chạm 2 góc, gộp với tường trong nhà, dừng ở mặt tường bao' : 'Tường chữ nhật: kéo hoặc chạm 2 góc, chồng lên tường có sẵn là tự gộp', chips];
    },
    down(sp) { down = { sp, p: snapAt(sp).p }; if (pick) box = { sp, cur: sp }; },
    move(sp, ev) {
      if (pick) { if (box && down) { box.cur = sp; redraw(); } else if (!ev || ev.pointerType !== 'touch') { cur = pickAt(sp); redraw(); } return; }
      snapRes = cornerSnap(sp, a); cur = snapRes.p;
      const p0 = a || (down && down.p && dist(down.p, cur) > 1e-6 ? down.p : null);
      const q0 = p0 && fit(p0, cur); if (p0 && Math.abs(q0[0] - p0[0]) > 1e-6 && Math.abs(q0[1] - p0[1]) > 1e-6) preview([mk(p0, q0)]); else { hide.clear(); pv = null; }
      redraw();
    },
    up(sp) {
      if (pick) {
        const b = box; box = null; down = null;
        if (b && Math.hypot(sp[0] - b.sp[0], sp[1] - b.sp[1]) > 8) {
          const p = toW(b.sp), q = toW(sp), cross = sp[0] < b.sp[0], x0 = Math.min(p[0], q[0]), x1 = Math.max(p[0], q[0]), y0 = Math.min(p[1], q[1]), y1 = Math.max(p[1], q[1]);
          for (const e of doc.ents) {
            if (!pickable(e)) continue; const bb = info(e).bb, inside = bb[0] >= x0 && bb[2] <= x1 && bb[1] >= y0 && bb[3] <= y1;
            if (inside || (cross && bb[2] >= x0 && bb[0] <= x1 && bb[3] >= y0 && bb[1] <= y1 && crossHit(e, x0, y0, x1, y1))) picks.add(e.id);
          }
        } else {
          const e = pickAt(sp);
          if (e) { if (picks.has(e.id)) picks.delete(e.id); else picks.add(e.id); }
          else if (!e && !picks.size) { setPick(false); return; }
        }
        preview([], pickEnts()); refreshPrompt(); redraw(); return;
      }
      const p = cornerSnap(sp, a).p;
      if (!a && down && Math.hypot(sp[0] - down.sp[0], sp[1] - down.sp[1]) > 12) { T.make(down.p, p); return; }
      down = null;
      if (!a) { a = p; refreshPrompt(); redraw(); return; }
      { const s1 = toS(a), s2 = toS(p); if (Math.hypot(s1[0] - s2[0], s1[1] - s2[1]) < 10) { a = null; refreshPrompt(); redraw(); return; } }
      T.make(a, p);
    },
    make(p, q) {
      hide.clear(); pv = null; q = fit(p, q);
      const ok = Math.abs(q[0] - p[0]) > 1e-6 && Math.abs(q[1] - p[1]) > 1e-6;
      a = null; cur = null; down = null;
      if (ok) wallMerge([mk(p, q)], [], !!WA.tn);
      refreshPrompt(); redraw();
    },
    number(str) {
      if (pick) return false;
      if (!a && !hasSep(str)) { const t = Number(str); if (!(t >= 20 && t <= 1000)) return false; WA.t = Math.round(t); saveWA(); refreshPrompt(); redraw(); return true; } // chưa có góc đầu: một số là dày tường
      if (!a) { const v = parseVec(str); if (!v || !v.abs) return false; a = v.abs; refreshPrompt(); redraw(); return true; }
      const sg = quadOf(a, cur), parts = signedXY(str, sg); if (!parts.length || !parts.every(isFinite)) return false;
      // gõ một số: dài theo phương con trỏ đang rê (ngang hay dọc), dày lấy dày tường đang chọn (Nam 16/12/2026)
      const s0 = lastSp && toS(a), vert = parts.length === 1 && (kpDir ? !kpDir[0] && !!kpDir[1] : !!s0 && Math.abs(lastSp[1] - s0[1]) > Math.abs(lastSp[0] - s0[0]));
      const w = vert ? sg[0] * WA.t : parts[0], h = parts.length > 1 ? parts[1] : vert ? sg[1] * Math.abs(parts[0]) : sg[1] * WA.t;
      T.make(a, [a[0] + w, a[1] + h]); return true;
    },
    endKey() { if (pick && picks.size) { picks.clear(); preview([]); refreshPrompt(); redraw(); return true; } if (!a) return false; a = null; hide.clear(); pv = null; refreshPrompt(); redraw(); return true; },
    undoStep() { if (pick && picks.size) { picks.delete([...picks].pop()); preview([], pickEnts()); refreshPrompt(); return true; } if (!a) return false; a = null; hide.clear(); pv = null; refreshPrompt(); return true; },
    cancelPress() { down = null; box = null; hide.clear(); pv = null; redraw(); },
    cancel() { a = null; picks.clear(); hide.clear(); pv = null; refreshPrompt(); },
    end() { hide.clear(); },
    draw(c, V) {
      if (pick) {
        if (pv) { for (const e of pv) drawEnt(c, V, e, { color: C_SEL(), extra: 1.5 }); } else for (const e of pickEnts()) drawEnt(c, V, e, { color: C_SEL(), extra: 1.5 }); // xem trước: đường bao sau gộp
        if (cur && cur.id && !picks.has(cur.id) && pickable(cur)) drawEnt(c, V, cur, { color: C_SEL(), extra: 1 });
        if (box) { const cr = box.cur[0] < box.sp[0]; c.save(); c.fillStyle = cr ? 'rgba(34,197,94,.10)' : 'rgba(59,130,246,.10)'; c.strokeStyle = cr ? '#22c55e' : '#3b82f6'; c.lineWidth = 1.2; if (cr) c.setLineDash([6, 4]); c.beginPath(); c.rect(box.sp[0], box.sp[1], box.cur[0] - box.sp[0], box.cur[1] - box.sp[1]); c.fill(); c.stroke(); c.restore(); }
      }
      if (pv && !pick) for (const e of pv) drawEnt(c, V, e, { color: C_PRE(), dash: [6, 4], lwpx: 1.6 });
      if (!pick) {
        const p0 = a || (down && down.p && cur && dist(down.p, cur) > 1e-6 ? down.p : null);
        const q0 = p0 && cur && fit(p0, cur); if (q0 && Math.abs(q0[0] - p0[0]) > 1e-6 && Math.abs(q0[1] - p0[1]) > 1e-6) { const C = G.rectCorners(mk(p0, q0)); ghostDim(c, C[3], C[2], 1); ghostDim(c, C[0], C[3], 1); }
      }
    },
  };
  return T;
}
// ================= VÁCH THẠCH CAO (Nam chốt 13/12/2026) =================
// Vách TC là polyline kín layer THACH-CAO hatch THACHCAO (chéo thưa hai chiều, khác ANSI31 của tường gạch, BTCT của cột), e.tt = dày danh nghĩa.
// Dày chuẩn 75 (xương 50 + 2 tấm 12.7), 100 (xương 75 + 2 tấm, mặc định), 125 (xương 75 + 2 lớp tấm mỗi bên); gõ số khác cũng được.
// Không gộp với tường gạch, cột: phần chồng lên tường gạch bị trừ đi, vách dừng đúng mặt tường, giữ nét ranh giới. Vách TC cùng dày chạm nhau thì tự gộp.
const TC_T = [75, 100, 125];
const TCS = Object.assign({ t: 100, m: 'tim', o: 0 }, JSON.parse(LS.getItem('sadcu-tc') || '{}'));
const saveTC = () => LS.setItem('sadcu-tc', JSON.stringify(TCS));
const tcStd = (t) => TC_T.find((x) => Math.abs(t - x) <= 3) || null; // dày đúng chuẩn vách TC (lệch tới 3 ly)
const tcArea = (e) => { try { return Math.abs(ringArea(flatSegs(info(e).segs).map((s) => [s[0], s[1]]))); } catch { return 0; } };
const tcRingT = (R) => { const P = ringLen(R), A = Math.abs(ringArea(R)), D = P * P - 16 * A; return P > 0 ? (D >= 0 ? (P - Math.sqrt(D)) / 4 : 2 * A / P) : 0; }; // bề dày dải: giải chữ nhật dài L, dày t (A = L·t, P = 2(L + t)), đúng cả với đoạn ngắn
const tcThick = (e) => e.tt || Math.round(tcRingT(flatSegs(info(e).segs).map((s) => [s[0], s[1]])));
// tường gạch, cột, vách TC khác dày: vách mới không gộp vào, chỗ chồng lên thì trừ đi
const tcHard = (e, t) => isClosedEnt(e) && !lkd(e) && !e.ho && visible(e) && e.t !== 'blk' && (isTC(e) ? Math.abs(tcThick(e) - t) > 1 : (isCol(e) || isWallE(e) || ['ANSI31', 'BTCT'].includes(hatchOf(e))));
// đầu nét hở có chạm (hoặc lọt vào) tường, cột, vách TC không: hình U, L hở khép bằng mặt tường
function tcEndOk(p) {
  const tol = gapTol();
  return doc.ents.some((w) => {
    if (!isClosedEnt(w) || lkd(w) || w.ho || !visible(w) || !(isTC(w) || isCol(w) || isWallE(w) || hatchOf(w) === 'ANSI31')) return false;
    const b = info(w).bb; if (p[0] < b[0] - tol || p[0] > b[2] + tol || p[1] < b[1] - tol || p[1] > b[3] + tol) return false;
    if (info(w).segs.some((g) => G.distSeg(p, g) <= tol)) return true;
    try { return G.pointInPoly(p, G.shapeOf(w).pts); } catch { return false; }
  });
}
// tạo vách TC từ các hình kín mới (adds, chưa nằm trong bản vẽ) và hình có sẵn (picks, bị thay). Trả về id các vách hoặc null
function tcMake(adds, picks = [], t = TCS.t) {
  const pk = new Set(picks.map((e) => e.id)), all = [...adds, ...picks.filter(isClosedEnt)];
  if (!all.length) return null;
  const near = doc.ents.filter((w) => isTC(w) && !lkd(w) && visible(w) && !pk.has(w.id) && Math.abs(tcThick(w) - t) <= 1 && all.some((p) => { if (!bbHit(info(p).bb, info(w).bb, 0.5)) return false; try { return canBool(p, w); } catch { return false; } }));
  const base = near[0] || {}, from = { L: 'THACH-CAO', hatch: 'THACHCAO', tt: t };
  for (const k of ['c', 'lt', 'lw', 'hs', 'lts']) if (base[k] != null) from[k] = base[k];
  let out; try { out = unionAll([...all.map((e) => ({ ...e, hatch: 'THACHCAO' })), ...near], from); } catch { out = null; }
  if (!out || !out.length) { toast('Không tạo được vách thạch cao ở đây'); return null; }
  // trừ tường gạch, cột: vách dừng ở mặt tường, không gộp vào tường gạch
  let nCut = 0;
  for (const w of doc.ents) {
    if (pk.has(w.id) || !tcHard(w, t)) continue; const wb = info(w).bb, nx = [];
    for (const r of out) {
      let ov = 0; if (bbHit(info(r).bb, wb, 0)) { try { ov = overlapArea(w, r); } catch { ov = 0; } }
      if (ov <= 1) { nx.push(r); continue; }
      let R; try { R = boolOp('trim', w, r); } catch { R = null; } if (!R) { nx.push(r); continue; }
      nCut++; nx.push(...R.add.filter((p) => tcArea(p) > 100));
    }
    out = nx;
  }
  out = out.filter((p) => tcArea(p) > 100).map((p) => ({ ...p, L: 'THACH-CAO', hatch: 'THACHCAO', tt: t }));
  if (!out.length) { toast('Vách nằm trọn trong tường gạch, không còn gì để tạo'); return null; }
  snapshot(); const nid0 = nid;
  const olds = [...picks, ...near], ids = olds.filter(isClosedEnt).sort((x, y) => bbArea(y) - bbArea(x)).map((e) => e.id), dead = new Set(olds.map((e) => e.id));
  doc.ents = doc.ents.filter((e) => !dead.has(e.id)); for (const id of dead) sel.delete(id);
  ensureLayer('THACH-CAO');
  const made = out.sort((x, y) => bbArea(y) - bbArea(x)).map((e, k) => { if (k < ids.length) { e.id = ids[k]; doc.ents.push(e); return e; } return addEnt(e, 'wall'); }); // giữ id cũ cho dim liên kết
  // cửa, cửa sổ nằm trên vách mới: khoét lại
  for (const d of doc.ents.filter(isDoorE)) {
    const hole = waHole(d); if (!hole) continue; const hb = info(hole).bb;
    for (const w of made.filter((m) => byId(m.id) === m)) { if (bbHit(info(w).bb, hb, 0) && overlapArea(hole, w) > 1) cutWall({ hole, wall: w }); }
  }
  afterChange();
  toast(`Vách thạch cao dày ${fmtNum(t)}: ${out.length} đoạn${near.length ? ', gộp với vách cũ' : ''}${nCut ? ', dừng ở mặt tường gạch' : ''}`);
  const mids = new Set(made.map((m) => m.id));
  return doc.ents.filter((e) => isTC(e) && (mids.has(e.id) || e.id >= nid0)).map((e) => e.id);
}
// từ các hình đang chọn: hình kín thì đổi luôn; nét hở (line, polyline, cung) tự nối như Join (hở tới 5 ly vẫn nhận),
// chuỗi kín thì thành vách, chuỗi hở mà 2 đầu chạm tường (hình U, L) thì khép bằng mặt tường, không cần thêm nét
function tcPlan(es) {
  const closed = es.filter((e) => isClosedEnt(e) && !lkd(e) && !e.ho && e.t !== 'blk' && !isCol(e) && !isTC(e) && !G.isCloud(e));
  const open = es.filter(canJoinEnt), adds = [], used = [];
  if (open.length && open.length <= 200) for (const c of joinPlan(open, { tol: gapTol(), nb: false })) {
    const v = c.v.map((p) => [p[0], p[1], p[2] || 0, 0]); if (v.length < 3) continue;
    if (!c.cl) { if (!tcEndOk(v[0]) || !tcEndOk(v[v.length - 1])) continue; v[v.length - 1][2] = 0; } // dây khép thẳng theo mặt tường
    adds.push({ t: 'pl', cl: true, v }); used.push(...c.parts);
  }
  const rings = [...closed, ...adds].map((e) => flatSegs(info(e).segs).map((s) => [s[0], s[1]]));
  return { closed, adds, used, rings };
}
function tcConvert(es, t) {
  const P = tcPlan(es); if (!P.closed.length && !P.adds.length) { toast('Chọn hình kín, hoặc nét hình U, L có 2 đầu chạm tường'); return null; }
  if (t == null) { const ts = P.rings.map((R) => tcStd(tcRingT(R))).filter(Boolean); t = ts.length ? ts[0] : Math.round(tcRingT(P.rings[0]) || TCS.t); }
  return tcMake(P.adds, [...P.closed, ...P.used], t);
}
// chip khi chọn hình: dải dày đúng 75/100/125 thì gợi ý nổi bật "Thành vách TC?" (không tự đổi để khỏi nhầm tủ, bậc…)
let tcMemo = null; // tường gạch chọn vào: chỉ gợi ý khi dày đúng 75/100/125
function tcSelChips() {
  const es = selEnts().filter((e) => !lkd(e)); if (!es.length || es.length > 200 || es.some(isTC) || es.some((e) => e.t === 'blk' || e.t === 'text' || e.t === 'dim')) return [];
  const k = [...sel].join(',') + '|' + doc.ents.length + '|' + hist.length;
  if (!tcMemo || tcMemo.k !== k) {
    let r = null;
    try { const P = tcPlan(es); const ok = P.rings.length && P.rings.every((R) => stripLike(R)) && (P.adds.length || !P.closed.every(isWallE) || P.rings.every((R) => tcStd(tcRingT(R)))); if (ok) r = { std: P.rings.every((R) => tcStd(tcRingT(R))), t: tcStd(tcRingT(P.rings[0])) || Math.round(tcRingT(P.rings[0])) }; } catch { r = null; }
    tcMemo = { k, r };
  }
  const r = tcMemo.r; if (!r) return [];
  return [{ t: r.std ? `Thành vách TC ${r.t}?` : 'Thành vách TC', go: r.std, f: () => { const ids = tcConvert(selEnts().filter((e) => !lkd(e))); if (ids) { sel = new Set(ids.filter((id) => byId(id))); updCtx(); refreshPrompt(); redraw(); } } }];
}
// vừa vẽ xong bằng Line, Rectang (Nam báo 13/12/2026: vẽ U dày 100 chạm tường mà không thấy gì): dải dày đúng 75/100/125,
// hình kín hoặc U, L hở có 2 đầu chạm tường (nét rời liền đầu nhau cũng tính), thì thanh nhắc của lệnh hiện chip một chạm "Thành vách TC 100?"
function tcSuggest(e) {
  if (!e || byId(e.id) !== e || lkd(e)) return null;
  let parts, R;
  if (isClosedEnt(e)) { if (e.t === 'circle' || isCol(e) || isTC(e)) return null; parts = [e]; R = flatSegs(info(e).segs).map((q) => [q[0], q[1]]); }
  else if (canJoinEnt(e)) {
    const c = joinPlan([e], { tol: gapTol() })[0]; if (!c || c.v.length < 3) return null;
    if (!c.cl && !(tcEndOk(c.v[0]) && tcEndOk(c.v[c.v.length - 1]))) return null;
    parts = c.parts; R = c.v.map((q) => [q[0], q[1]]);
  } else return null;
  if (!stripLike(R)) return null; const t = tcStd(tcRingT(R)); if (!t) return null;
  return { ids: parts.map((x) => x.id), t };
}
const tcSugChip = (s, clear) => s && s.ids.every((id) => byId(id)) ? [{ t: `Thành vách TC ${s.t}?`, go: true, f: () => { const es = s.ids.map(byId).filter(Boolean); clear(); const ids = es.length ? tcConvert(es, s.t) : null; if (ids) { sel = new Set(ids.filter((id) => byId(id))); updCtx(); } refreshPrompt(); redraw(); } }] : [];
const tcSugMsg = (s) => `Nét vừa vẽ dày ${s.t}: bấm "Thành vách TC ${s.t}?" nếu là vách thạch cao`;
// chọn vách TC: kê tổng chiều dài theo dày (dài ≈ diện tích / dày, đã trừ lỗ cửa)
function tcSelInfo() {
  const es = selEnts(); if (!es.length || !es.every(isTC)) return null;
  const m = new Map(); for (const e of es) { const t = tcThick(e); m.set(t, (m.get(t) || 0) + tcArea(e) / (t || 1)); }
  const txt = [...m.entries()].sort((a, b) => a[0] - b[0]).map(([t, L]) => `dày ${fmtNum(t)} dài ${fmtNum(Math.round(L / 10) / 100)} m`).join(' · ');
  const allN = doc.ents.filter((e) => isTC(e) && visible(e)).length;
  return [`Vách thạch cao ${es.length > 1 ? es.length + ' đoạn ' : ''}${txt}`, allN > es.length ? [{ t: 'Chọn hết', f: () => { sel = new Set(doc.ents.filter((e) => isTC(e) && visible(e)).map((e) => e.id)); updCtx(); refreshPrompt(); redraw(); } }] : []];
}
function tcTool() {
  let path = [], cur = null, down = null, a = null, pv = null, box = null;
  const picks = new Set();
  sel.clear();
  const T0 = () => TCS.t, setM = (m) => { TCS.m = m; saveTC(); path = []; a = null; cur = null; pv = null; picks.clear(); refreshPrompt(); redraw(); };
  const last = () => path[path.length - 1];
  const snp = (sp) => TCS.m === 'cn' ? snapAt(sp) : snapAt(sp, last()); // chữ nhật: góc thứ 2 không khoá phương X, Y
  const legs = (P, close) => { const out = []; for (let i = 1; i < P.length; i++) if (dist(P[i - 1], P[i]) > 1) out.push({ p: { p: P[i - 1] }, q: { p: P[i] }, t: T0(), o: TCS.o * T0() / 2 }); if (close && P.length >= 3) out.push({ p: { p: P[P.length - 1] }, q: { p: P[0] }, t: T0(), o: TCS.o * T0() / 2 }); return out; };
  const geoTim = (P, close) => { const s = legs(P, close); return s.length ? waGeo(s) || [] : []; };
  const geoVien = (P, close) => { if (P.length < 3 && !(close && P.length >= 3)) return []; return [{ t: 'pl', cl: true, v: P.map((p) => [p[0], p[1], 0, 0]) }]; };
  const mkRect = (p, q) => ({ t: 'rect', o: [Math.min(p[0], q[0]), Math.min(p[1], q[1])], w: Math.abs(q[0] - p[0]), h: Math.abs(q[1] - p[1]), a: 0, k: 0, r: 0 });
  // chữ nhật vách TC (Nam báo 13/12/2026: kéo ra số lẻ 132.2 không vẽ được): cạnh mỏng khoá đúng dày chip, ae chỉ kéo chiều dài, vách nằm về phía con trỏ
  const lockQ = (p, q) => { const d = sub(q, p), t = TCS.t; return Math.abs(d[0]) >= Math.abs(d[1]) ? [q[0], p[1] + (d[1] < 0 ? -t : t)] : [p[0] + (d[0] < 0 ? -t : t), q[1]]; };
  const longOk = (p, q) => Math.max(Math.abs(q[0] - p[0]), Math.abs(q[1] - p[1])) > 1;
  const pickable = (e) => !lkd(e) && !e.ho && visible(e) && e.t !== 'blk' && !isTC(e) && !isCol(e) && (isClosedEnt(e) || canJoinEnt(e));
  const pickEnts = () => [...picks].map(byId).filter(Boolean);
  const done = (ids) => { if (ids) sel.clear(); };
  const finishPath = (close) => {
    const P = path.slice(); path = []; cur = null;
    if (TCS.m === 'tim') { const g = geoTim(P, close); if (g.length) done(tcMake(g)); }
    else if (P.length >= 3) {
      if (!close && !(tcEndOk(P[0]) && tcEndOk(P[P.length - 1]))) { path = P; toast('Hai đầu nét viền chưa chạm tường: chạm tiếp, hoặc bấm Đóng để khép'); refreshPrompt(); redraw(); return; }
      done(tcMake(geoVien(P, true)));
    } else if (P.length) toast('Nét viền cần ít nhất 3 điểm (hình U chạm tường)');
    refreshPrompt(); redraw();
  };
  const tChips = () => { const ch = TC_T.map((t) => ({ t: String(t), on: TCS.t === t, f: () => { TCS.t = t; saveTC(); refreshPrompt(); redraw(); } })); if (!TC_T.includes(TCS.t)) ch.unshift({ t: `Dày ${fmtNum(TCS.t)}`, on: true, f: () => {} }); return ch; };
  const T = {
    btn: 'line', num: true, noFrom: true, endKeys: true, grips: false,
    idle: () => !path.length && !a && !picks.size,
    kpQuiet: () => true,
    kpLab: () => TCS.m === 'doi' ? 'Chọn hình' : TCS.m === 'cn' ? (a ? 'Rộng,cao' : 'Dày vách (mm)') : path.length ? 'Dài' : 'Dày vách (mm)',
    get base() { return TCS.m === 'cn' ? a : last(); },
    prompt: () => {
      const M = TCS.m, mode = [['tim', 'Theo tim'], ['cn', 'Chữ nhật'], ['vien', 'Nét viền'], ['doi', 'Đổi hình có sẵn']].map(([m, t]) => ({ t, on: M === m, f: () => setM(m) }));
      if (M === 'doi') {
        const n = picks.size, ch = [];
        if (n) ch.push({ t: `Thành vách TC (${n})`, go: true, f: () => { const es = pickEnts(); picks.clear(); pv = null; done(tcConvert(es)); refreshPrompt(); redraw(); } });
        return [n ? `Đã chọn ${n} hình, chạm thêm hoặc bấm Thành vách TC` : 'Chạm hoặc kéo khung chọn hình kín, nét chữ U, L chạm tường để đổi thành vách TC', [...ch, ...mode, finishBtn(() => setTool('sel'))]];
      }
      if (path.length) {
        const ch = [];
        if (path.length >= 3) ch.push({ t: 'Đóng', f: () => finishPath(true) });
        ch.push({ t: 'Bỏ điểm vừa vẽ', f: () => T.undoStep() }, finishBtn(() => finishPath(false)));
        return [M === 'tim' ? `Vách TC ${fmtNum(TCS.t)}: chạm điểm tiếp theo tim, chạm 2 lần nhanh hoặc bấm ✓ là xong` : 'Nét viền: chạm điểm tiếp, 2 đầu chạm tường là tự khép bằng mặt tường', ch];
      }
      const ch = [...tChips()];
      if (M === 'tim') ch.push({ t: `Lệch ${['Phải', 'Giữa', 'Trái'][TCS.o + 1]}`, f: () => { TCS.o = TCS.o === 0 ? 1 : TCS.o === 1 ? -1 : 0; saveTC(); refreshPrompt(); redraw(); } });
      ch.push(...mode, finishBtn(() => setTool('sel')));
      const msg = M === 'cn' ? (a ? `Chạm điểm cuối, hoặc gõ dài (dày ${fmtNum(TCS.t)} theo chip)` : `Vách TC ${fmtNum(TCS.t)}: kéo hoặc chạm 2 đầu, dày tự khoá ${fmtNum(TCS.t)}`) : M === 'vien' ? 'Vách TC nét viền: vẽ hình U, L, 2 đầu chạm tường là tự khép' : `Vách TC ${fmtNum(TCS.t)}: chạm các điểm theo tim vách, chạm tới mặt tường là dừng đúng mặt`;
      return [msg, ch];
    },
    down(sp) { down = { sp, p: snp(sp).p }; if (TCS.m === 'doi') box = { sp, cur: sp }; },
    move(sp, ev) {
      if (TCS.m === 'doi') { if (box && down) { box.cur = sp; redraw(); } else if (!ev || ev.pointerType !== 'touch') { cur = hitEnt(sp); redraw(); } return; }
      snapRes = snp(sp); cur = snapRes.p;
      if (TCS.m === 'cn') { const p0 = a || (down && dist(down.p, cur) > 1e-6 ? down.p : null); pv = p0 && longOk(p0, cur) ? [mkRect(p0, lockQ(p0, cur))] : null; }
      else if (TCS.m === 'tim') pv = path.length ? geoTim([...path, cur]) : null;
      else pv = null;
      redraw();
    },
    up(sp) {
      const M = TCS.m, dn = down; down = null;
      if (M === 'doi') {
        const b = box; box = null;
        if (b && Math.hypot(sp[0] - b.sp[0], sp[1] - b.sp[1]) > 8) {
          const p = toW(b.sp), q = toW(sp), cross = sp[0] < b.sp[0], x0 = Math.min(p[0], q[0]), x1 = Math.max(p[0], q[0]), y0 = Math.min(p[1], q[1]), y1 = Math.max(p[1], q[1]);
          for (const e of doc.ents) { if (!pickable(e)) continue; const bb = info(e).bb, inside = bb[0] >= x0 && bb[2] <= x1 && bb[1] >= y0 && bb[3] <= y1; if (inside || (cross && bbHit(bb, [x0, y0, x1, y1], 0) && crossHit(e, x0, y0, x1, y1))) picks.add(e.id); }
        } else { const e = hitEnt(sp); if (e && pickable(e)) { if (picks.has(e.id)) picks.delete(e.id); else picks.add(e.id); } else if (!picks.size) { setTool('sel'); return; } }
        refreshPrompt(); redraw(); return;
      }
      const p = snp(sp).p; snapRes = null;
      if (M === 'cn') {
        if (!a && dn && Math.hypot(sp[0] - dn.sp[0], sp[1] - dn.sp[1]) > 12) { T.rect(dn.p, lockQ(dn.p, p)); return; }
        if (!a) { a = p; refreshPrompt(); redraw(); return; }
        { const s1 = toS(a), s2 = toS(p); if (Math.hypot(s1[0] - s2[0], s1[1] - s2[1]) < 10) { a = null; refreshPrompt(); redraw(); return; } }
        T.rect(a, lockQ(a, p)); return;
      }
      if (!path.length && dn && Math.hypot(sp[0] - dn.sp[0], sp[1] - dn.sp[1]) > 12 && M === 'tim') { path = [dn.p, p]; finishPath(false); return; } // kéo một phát: một đoạn vách
      const now = performance.now(), lu = T.lastUp, dbl = lu && now - lu.t < 400 && Math.hypot(sp[0] - lu.sp[0], sp[1] - lu.sp[1]) < 24;
      T.lastUp = { t: now, sp, pushed: false };
      if (dbl && lu.pushed && path.length) { path.pop(); T.lastUp = null; if (path.length) finishPath(false); else { refreshPrompt(); redraw(); } return; } // Nam 14/12/2026: chạm 2 lần nhanh ở chỗ trống là kết thúc, bỏ điểm vừa đặt ở cú chạm đầu
      if (path.length && dist(p, last()) < 1e-6) { T.lastUp = null; finishPath(false); return; }
      if (path.length >= 3 && dist(p, path[0]) < 1e-6) { T.lastUp = null; finishPath(true); return; }
      path.push(p); pv = null; T.lastUp.pushed = true;
      if (M === 'vien' && path.length >= 3 && tcEndOk(path[0]) && tcEndOk(p)) { finishPath(false); return; } // hình U: đầu cuối chạm tường là tự khép, khỏi bấm Xong
      refreshPrompt(); redraw();
    },
    rect(p, q) {
      a = null; pv = null; cur = null;
      if (Math.abs(q[0] - p[0]) > 1e-6 && Math.abs(q[1] - p[1]) > 1e-6) { const r = mkRect(p, q), t = Math.min(r.w, r.h); done(tcMake([r], [], tcStd(t) || (t <= 400 ? Math.round(t) : TCS.t))); }
      else toast('Hai góc thẳng hàng: chạm góc đối diện, hoặc gõ dài,dày (vd 2000,100)');
      refreshPrompt(); redraw();
    },
    number(str) {
      if (TCS.m === 'doi') return false;
      if (TCS.m === 'cn' && a) {
        const [sx, sy] = quadOf(a, cur), parts = signedXY(str, [sx, sy]); if (!parts.length || !parts.every(isFinite)) return false;
        if (parts.length < 2) { const d = kpDir || (cur ? sub(cur, a) : [1, 0]); T.rect(a, lockQ(a, Math.abs(d[0]) >= Math.abs(d[1]) ? [a[0] + parts[0], a[1] + sy] : [a[0] + sx, a[1] + (/^\s*[+-]/.test(str) ? parts[0] : sy * Math.abs(parts[0]))])); return true; } // gõ một số: dài theo hướng tay, dày theo chip
        T.rect(a, [a[0] + parts[0], a[1] + parts[1]]); return true;
      }
      if (path.length) { const v = parseVec(str, kpDir || (cur && sub(cur, last())), last()); if (!v) return false; path.push(v.rel ? add(last(), v.rel) : v.abs); refreshPrompt(); redraw(); return true; }
      const v = Number(String(str).replace(',', '.')); if (!(v >= 20 && v <= 400)) return false; TCS.t = Math.round(v); saveTC(); refreshPrompt(); redraw(); return true;
    },
    endKey() { if (TCS.m === 'doi' && picks.size) { picks.clear(); refreshPrompt(); redraw(); return true; } if (a) { a = null; pv = null; refreshPrompt(); redraw(); return true; } if (!path.length) return false; finishPath(false); return true; },
    undoStep() { if (path.length) { path.pop(); refreshPrompt(); return true; } if (a) { a = null; refreshPrompt(); return true; } return false; },
    cancelPress() { down = null; box = null; redraw(); },
    cancel() { if (path.length >= 2 && TCS.m === 'tim') finishPath(false); path = []; a = null; pv = null; picks.clear(); },
    draw(c, V) {
      const ghost = (e) => drawEnt(c, V, { ...e, L: 'THACH-CAO', hatch: 'THACHCAO' }, { color: C_PRE(), dash: [6, 4], lwpx: 1.6 });
      if (TCS.m === 'doi') {
        for (const e of pickEnts()) drawEnt(c, V, e, { color: C_SEL(), extra: 1.5 });
        if (cur && cur.id && !picks.has(cur.id) && pickable(cur)) drawEnt(c, V, cur, { color: C_SEL(), extra: 1 });
        if (box) { const cr = box.cur[0] < box.sp[0]; c.save(); c.fillStyle = cr ? 'rgba(34,197,94,.10)' : 'rgba(59,130,246,.10)'; c.strokeStyle = cr ? '#22c55e' : '#3b82f6'; c.lineWidth = 1.2; if (cr) c.setLineDash([6, 4]); c.beginPath(); c.rect(box.sp[0], box.sp[1], box.cur[0] - box.sp[0], box.cur[1] - box.sp[1]); c.fill(); c.stroke(); c.restore(); }
        return;
      }
      if (pv) for (const e of pv) ghost(e);
      if (path.length) {
        c.save(); c.strokeStyle = C_PRE(); c.lineWidth = TCS.m === 'vien' ? 1.6 : 1; c.setLineDash(TCS.m === 'vien' ? [] : [3, 3]); c.beginPath(); path.forEach((q, i) => { const s = toS(q); i ? c.lineTo(s[0], s[1]) : c.moveTo(s[0], s[1]); }); if (cur) { const s = toS(cur); c.lineTo(s[0], s[1]); } c.stroke(); c.restore();
        for (const q of [path[0], cur || last()]) if (TCS.m === 'vien' && tcEndOk(q)) { const s = toS(q); c.save(); c.strokeStyle = '#22c55e'; c.lineWidth = 2; c.beginPath(); c.arc(s[0], s[1], 7, 0, G.TAU); c.stroke(); c.restore(); } // đầu đã chạm tường: vòng xanh
        if (cur) { const s = toS(cur), L2 = dist(last(), cur); if (L2 > 1) label(c, s[0] + 46, s[1] - 28, `${fmtNum(L2)}${TCS.m === 'tim' ? ' · dày ' + fmtNum(TCS.t) : ''}`); }
      }
      if (TCS.m === 'cn') { const p0 = a || (down && down.p && cur && dist(down.p, cur) > 1e-6 ? down.p : null); if (p0 && cur && longOk(p0, cur)) { const C = G.rectCorners(mkRect(p0, lockQ(p0, cur))); ghostDim(c, C[3], C[2], 1); ghostDim(c, C[0], C[3], 1); } }
    },
  };
  return T;
}
// ================= CỘT (phím O, chip "Cột" trong Rectang, lệnh tường, Lưới trục; chip "Thành cột" khi đang chọn hình kín) =================
// Cột là hình kín (rect, circle, polyline kín) layer COT hatch BTCT (nét chéo ANSI31 + tam giác, chấm AR-CONC như bản vẽ VN), e.col = 1.
// Cột chồng lên tường thì tường tự chia thành các đoạn độc lập hai bên cột (như cửa thả vào tường). Phần tường bị cột chiếm nhớ ở e.cw
// (toạ độ riêng của cột) để dời, xoá cột thì tường liền lại. e.cax = { a, b }: cột đặt ở giao 2 trục, kéo trục là cột chạy theo.
const CL = Object.assign({ k: 'cn', w: 220, h: 220, d: 300 }, (() => { try { return JSON.parse(LS.getItem('sadcu-cot') || '{}') || {}; } catch { return {}; } })());
const saveCL = () => LS.setItem('sadcu-cot', JSON.stringify(CL));
const COL_HS = 0.25; // cột nhỏ: hatch BTCT thu 1/4 cho trong cột thấy đủ vài cặp nét chéo, tam giác, chấm
const isCol = (e) => !!e && isClosedEnt(e) && !e.ho && (!!e.col || e.L === 'COT');
const colWallOk = (w) => isClosedEnt(w) && !lkd(w) && !w.ho && !isCol(w) && visible(w) && (isWallE(w) || hatchOf(w) === 'ANSI31');
const colSize = (e) => e.t === 'circle' ? `Ø${fmtNum(e.r * 2)}` : e.t === 'rect' ? `${fmtNum(Math.abs(e.w))}x${fmtNum(Math.abs(e.h))}` : 'hình kín';
function colCenter(e) { if (e.t === 'circle') return e.c; if (e.t === 'rect') { const C = G.rectCorners(e); return mid(C[0], C[2]); } const b = info(e).bb; return [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2]; }
// hệ toạ độ riêng của cột (dời, xoay, lật cột thì phần tường nhớ theo đi cùng)
function colFrame(e) {
  if (e.t === 'circle') return { o: e.c, u: [1, 0], v: [0, 1], s: 1 };
  if (e.t === 'rect') { const u = dir(e.a || 0), s = e.h < 0 ? -1 : 1; return { o: e.o, u, v: mul(perp(u), s), s }; }
  const P = G.shapeOf(e).pts, u = norm(sub(P[1], P[0])); let A = 0; for (let i = 0; i < P.length; i++) { const p = P[i], q = P[(i + 1) % P.length]; A += p[0] * q[1] - q[0] * p[1]; }
  const s = A < 0 ? -1 : 1; return { o: P[0], u, v: mul(perp(u), s), s };
}
const cwOut = (F, ch) => { const W = (l) => add(F.o, add(mul(F.u, l[0]), mul(F.v, l[1]))); return ch.c ? { t: 'circle', c: W(ch.c), r: ch.r } : { t: 'pl', cl: true, v: ch.v.map((l) => { const p = W(l); return l[2] ? [p[0], p[1], l[2] * F.s] : [p[0], p[1]]; }) }; };
const cwWorld = (e) => (e && e.cw ? e.cw.map((ch) => cwOut(colFrame(e), ch)) : []);
function cwLocal(e, chunks) {
  const F = colFrame(e), L = (p) => { const d = sub(p, F.o); return [dot(d, F.u), dot(d, F.v)]; };
  return chunks.map((c) => c.t === 'circle' ? { c: L(c.c), r: c.r } : { v: G.shapeOf(c).pts.map((p) => { const l = L(p); return p[2] ? [l[0], l[1], p[2] * F.s] : l; }) });
}
const bbArea = (e) => { const b = info(e).bb; return (b[2] - b[0]) * (b[3] - b[1]); };
// cắt các tường cột chồng lên: tường thành các đoạn độc lập (đoạn to nhất giữ id cho dim liên kết). Trả về phần tường bị cột chiếm
// dao cắt: mép cột nằm sát mặt tường (lệch dưới COL_TOL, cột vừa khít tường mà lệch số lẻ, tường dày 225 cột 220…) thì đẩy ra ngoài mặt tường 0,1 ly,
// cho tường đứt hẳn thành 2 đoạn, không còn dải mỏng dọc mép cột nối 2 đoạn làm một (Nam báo 13/12/2026)
const COL_TOL = 6;
function colCutter(e, w) {
  if (e.t === 'circle') return e;
  const pts = G.shapeOf(e).pts.map((p) => [p[0], p[1], p[2] || 0]), cc = colCenter(e), segs = info(w).segs.filter((g) => g.k === 'L' && !g.tw && dist(g.a, g.b) > 1);
  let moved = false;
  for (const p of pts) for (const g of segs) {
    const L = dist(g.a, g.b), u = mul(sub(g.b, g.a), 1 / L), n = perp(u), q = sub(p, g.a), t = dot(q, u), sd = dot(q, n);
    if (t < -COL_TOL || t > L + COL_TOL || Math.abs(sd) >= COL_TOL) continue;
    const at = add(g.a, mul(u, t)), out = dot(n, sub(at, cc)) >= 0 ? n : mul(n, -1); // ra ngoài mặt tường = phía xa tâm cột
    const np = add(at, mul(out, 0.1)); p[0] = np[0]; p[1] = np[1]; moved = true;
  }
  return moved ? { t: 'pl', cl: true, v: pts } : e;
}
function colCut(e) {
  const cb = info(e).bb, out = [];
  for (const w of doc.ents.slice()) {
    if (!colWallOk(w) || !bbHit(info(w).bb, cb, 0) || overlapArea(e, w) < 1) continue;
    const k = colCutter(e, w); let I, R; try { I = boolOp('intersect', k, w); R = boolOp('trim', k, w); } catch { continue; }
    if (!I || !R) continue;
    const i = doc.ents.indexOf(w); if (i < 0) continue;
    out.push(...I.add); doc.ents.splice(i, 1); const was = sel.delete(w.id);
    R.add.sort((x, y) => bbArea(y) - bbArea(x)).forEach((p, k) => { if (!k) { p.id = w.id; doc.ents.splice(i, 0, p); } else addEnt(p, 'wall'); if (was) sel.add(p.id); });
  }
  return out;
}
// dời, xoá cột: trả phần tường cột từng chiếm về cho tường còn chạm vào (chỉ lấp chỗ hở, không đè lên tường khác)
function colHeal(o) {
  const ch = cwWorld(o); if (!ch.length) return false;
  const walls = doc.ents.filter((w) => colWallOk(w) && ch.some((c) => { if (!bbHit(info(w).bb, info(c).bb, 0.5)) return false; try { return canBool(c, w) && overlapArea(c, w) < 1; } catch { return false; } }));
  if (!walls.length) return false;
  const base = walls.slice().sort((x, y) => bbArea(y) - bbArea(x))[0];
  let out; try { out = unionAll([...walls, ...ch], base); } catch { out = null; }
  if (!out || !out.length) return false;
  const ids = walls.slice().sort((x, y) => bbArea(y) - bbArea(x)).map((w) => w.id), dead = new Set(ids), at = doc.ents.indexOf(base);
  doc.ents = doc.ents.filter((w) => !dead.has(w.id));
  out.sort((x, y) => bbArea(y) - bbArea(x)).forEach((n, k) => { if (k < ids.length) { n.id = ids[k]; doc.ents.splice(Math.min(at, doc.ents.length), 0, n); } else addEnt(n, 'wall'); });
  return true;
}
const colGeo = (e) => JSON.stringify([e.t, e.o, e.w, e.h, e.a, e.k, e.r, e.c, e.v]);
// cột ở giao trục: trục dời thì cột chạy theo; tự dời cột khỏi giao trục thì thôi bám
function colAxFollow(pre) {
  for (const e of doc.ents.slice()) {
    if (!isCol(e) || !e.cax) continue;
    const A = byId(e.cax.a), B = byId(e.cax.b), unlink = () => { const { cax, ...r } = e; void cax; replaceEnt(e, r); };
    if (!isAxL(A) || !isAxL(B)) { unlink(); continue; }
    const P1 = G.lineX(A.a, A.b, B.a, B.b); if (!P1) { unlink(); continue; }
    if (pre.m.get(e.id) === e) {
      const A0 = pre.m.get(e.cax.a), B0 = pre.m.get(e.cax.b), P0 = A0 && B0 ? G.lineX(A0.a, A0.b, B0.a, B0.b) : null;
      if (P0 && dist(P0, P1) > 1e-6) replaceEnt(e, G.transform(e, 'move', { d: sub(P1, P0) }));
    } else if (dist(colCenter(e), P1) > 1) unlink();
  }
}
function colFollow(pre) {
  if (!pre || pre.doc !== doc) return; // mở file, hoàn tác: để nguyên
  colAxFollow(pre);
  const ids = new Set(doc.ents.filter(isCol).map((e) => e.id)); for (const [id, o] of pre.m) if (isCol(o)) ids.add(id);
  for (const id of ids) {
    const o = pre.m.get(id), e = byId(id); if (o === e) continue;
    const oc = isCol(o) ? o : null; if (oc && isCol(e) && colGeo(oc) === colGeo(e)) continue; // chỉ đổi màu, hatch…
    const healed = oc && !lkd(oc) ? colHeal(oc) : false;
    const ne = byId(id); if (isCol(ne) && ne.cw && (!oc || healed)) { const { cw, ...r } = ne; void cw; replaceEnt(ne, r); } // cột mới, copy: chưa chiếm tường nào; dời cùng cả tường thì giữ phần nhớ
  }
  for (const e of doc.ents.filter(isCol)) { // cột nào đang chồng lên tường (đặt mới, dời tới, tường dựng lại theo trục, tường mới vẽ đè…) thì cắt tường
    if (lkd(e) || !visible(e)) continue; const ch = colCut(e); if (!ch.length) continue;
    const cur = byId(e.id); let all = [...cwWorld(cur), ...ch]; try { all = unionAll(all, {}); } catch { /* giữ nguyên */ }
    replaceEnt(cur, { ...cur, cw: cwLocal(cur, all) });
  }
}
function colMake(c, a, k = CL.k) {
  const base = { L: 'COT', hatch: 'BTCT', hs: COL_HS, col: 1 };
  if (k === 'tr') return { t: 'circle', c: [c[0], c[1]], r: CL.d / 2, ...base };
  const u = dir(a), v = perp(u), o = sub(c, add(mul(u, CL.w / 2), mul(v, CL.h / 2)));
  return { t: 'rect', o, w: CL.w, h: CL.h, a, k: 0, r: 0, ...base };
}
const colConvOk = (e) => isClosedEnt(e) && !lkd(e) && !e.ho && !isCol(e) && !isWallE(e) && !G.isCloud(e);
function colConvert(es) {
  es = es.filter(colConvOk); if (!es.length) { toast('Chọn hình chữ nhật, hình tròn hay polyline kín để biến thành cột'); return []; }
  snapshot(); ensureLayer('COT');
  const out = es.map((e) => { const { fill, sf, po, pa, hl, ...r } = e; void fill; void sf; void po; void pa; void hl; return replaceEnt(e, { ...r, L: 'COT', hatch: 'BTCT', hs: COL_HS, col: 1 }); });
  const n0 = doc.ents.length; afterChange();
  toast(`Đã biến ${out.length} hình thành cột${doc.ents.length > n0 ? ', tường chỗ đó đã chia đoạn' : ''}`);
  return out.map((e) => e.id);
}
function colTool(opts = {}) {
  let rk = 0, cur = null, down = null, box = null, pick = !!opts.pick;
  sel.clear();
  const nodes = () => waNodes();
  const axAng = (r) => { const A = byId(r.a); if (!A) return 0; const t = ang(sub(A.b, A.a)); return ((t % Q90) + Q90) % Q90; };
  const pos = (sp) => { // chỗ đặt: giao trục gần > giữa tường > điểm bắt
    let bn = null, bd = tolPx() * 1.3; for (const n of nodes()) { const d = len(sub(toS(n.p), sp)); if (d < bd) { bd = d; bn = n; } }
    if (bn) return { c: bn.p, a: axAng(bn.r) + rk * Q90, cax: bn.r, how: 'giao trục' };
    const sr = snapAt(sp), W = wallAt(toW(sp));
    if (W) { const tp = sr && sr.k && sr.k !== 'nea' ? dot(sub(sr.p, W.a), W.u) : Math.round(W.tp / 10) * 10; return { c: add(add(W.a, mul(W.u, tp)), mul(W.n, W.th / 2)), a: ((ang(W.u) % Q90) + Q90) % Q90 + rk * Q90, how: 'giữa tường' }; }
    snapRes = sr; return { c: sr.p, a: rk * Q90 };
  };
  const place = (ps) => {
    if (!ps.length) return; snapshot(); ensureLayer('COT'); const n0 = doc.ents.filter(colWallOk).length;
    const made = ps.map((P) => addEnt({ ...colMake(P.c, P.a), ...(P.cax ? { cax: { a: P.cax.a, b: P.cax.b } } : {}) }, 'rect'));
    afterChange(); const n1 = doc.ents.filter(colWallOk).length;
    toast(`Đã đặt ${made.length > 1 ? made.length + ' cột ' : 'cột '}${CL.k === 'tr' ? 'Ø' + fmtNum(CL.d) : fmtNum(CL.w) + 'x' + fmtNum(CL.h)}${n1 > n0 ? ', tường tự chia thành các đoạn riêng' : ''}`);
  };
  const setK = (k) => { CL.k = k; saveCL(); refreshPrompt(); redraw(); };
  const setSz = (w, h) => { if (CL.k === 'tr') CL.d = w; else { CL.w = w; CL.h = h; } saveCL(); refreshPrompt(); redraw(); };
  const T = {
    btn: 'rect', num: true, xKey: true, noFrom: true, endKeys: true, grips: false, idle: () => !box,
    kpQuiet: () => true, // cỡ cột chọn bằng chip, chạm ô số mới bật bàn phím cho khỏi che bản vẽ
    kpLab: () => (CL.k === 'tr' ? 'Đường kính Ø' : 'Rộng x cao (220x220)'),
    rot90() { rk = (rk + 1) % 4; },
    prompt: () => {
      if (pick) return ['Chạm hình chữ nhật, hình tròn, polyline kín (hoặc kéo khung) để biến thành cột', [{ t: 'Đặt cột mới', f: () => { pick = false; refreshPrompt(); } }, finishBtn(() => setTool('sel'))]];
      const sz = CL.k === 'tr' ? [250, 300, 400].map((d) => ({ t: 'Ø' + d, on: CL.d === d, f: () => setSz(d) }))
        : [[220, 220], [220, 300], [300, 300]].map(([w, h]) => ({ t: `${w}x${h}`, on: CL.w === w && CL.h === h, f: () => setSz(w, h) }));
      const now = CL.k === 'tr' ? 'Ø' + fmtNum(CL.d) : `${fmtNum(CL.w)}x${fmtNum(CL.h)}`;
      if (!sz.some((c) => c.on)) sz.unshift({ t: now, on: true, f: () => {} });
      const chips = [{ t: 'Vuông, chữ nhật', on: CL.k !== 'tr', f: () => setK('cn') }, { t: 'Tròn', on: CL.k === 'tr', f: () => setK('tr') }, ...sz,
        { t: rk ? `Xoay 90° (${rk * 90}°)` : 'Xoay 90°', f: () => { T.rot90(); refreshPrompt(); redraw(); } },
        { t: 'Biến hình có sẵn', f: () => { pick = true; refreshPrompt(); } }, finishBtn(() => setTool('sel'))];
      const g = nodes().length;
      return [`Cột ${now}: chạm chỗ đặt, vào tường là tường tự chia${g ? '. Kéo khung: cột ở mọi giao trục' : ''}. Gõ cỡ vd 220x300`, chips];
    },
    number(str) {
      const t = String(str).trim(); if (!t) return false;
      const v = /[xX*]/.test(t) ? t.split(/[xX*]/).map(Number) : pair(t);
      if (!v.length || !v.every((x) => x >= 50 && x <= 5000)) { toast('Cỡ cột từ 50 tới 5000 mm, vd 220x300 hoặc 220.300'); return true; }
      if (v.length === 1 && CL.k === 'tr') CL.d = v[0]; else { CL.k = 'cn'; CL.w = v[0]; CL.h = v.length > 1 ? v[1] : v[0]; }
      saveCL(); refreshPrompt(); redraw(); return true;
    },
    down(sp) { down = { sp }; box = null; },
    move(sp, ev) {
      if (down) { if (box || Math.hypot(sp[0] - down.sp[0], sp[1] - down.sp[1]) > (ev && ev.pointerType === 'touch' ? 12 : 6)) { box = { sp: down.sp, cur: sp }; cur = null; redraw(); } return; }
      cur = pick ? null : pos(sp); if (pick) { const h = hitEnt(sp); hover = h && colConvOk(h) ? h : null; } redraw();
    },
    up(sp) {
      const b = box; box = null; const d = down; down = null; if (!d) return;
      if (b) {
        const x0 = Math.min(b.sp[0], sp[0]), x1 = Math.max(b.sp[0], sp[0]), y0 = Math.min(b.sp[1], sp[1]), y1 = Math.max(b.sp[1], sp[1]);
        const inS = (p) => { const s = toS(p); return s[0] >= x0 && s[0] <= x1 && s[1] >= y0 && s[1] <= y1; };
        if (pick) {
          const cross = sp[0] < b.sp[0], es = doc.ents.filter((e) => colConvOk(e) && visible(e) && (() => { const bb = info(e).bb, a = inS([bb[0], bb[1]]), z = inS([bb[2], bb[3]]); if (a && z) return true; if (!cross) return false; const w0 = toW([x0, y1]), w1 = toW([x1, y0]); return bbHit(bb, [w0[0], w0[1], w1[0], w1[1]], 0); })());
          if (es.length) colConvert(es); else toast('Trong khung không có hình kín nào biến thành cột được'); redraw(); return;
        }
        const ns = nodes().filter((n) => inS(n.p)), have = doc.ents.filter(isCol);
        const ps = ns.filter((n) => !have.some((e) => dist(colCenter(e), n.p) < 1)).map((n) => ({ c: n.p, a: axAng(n.r) + rk * Q90, cax: n.r }));
        if (!ns.length) toast('Trong khung không có giao trục nào (vẽ lưới trục bằng phím G)'); else if (!ps.length) toast('Các giao trục trong khung đã có cột'); else place(ps);
        redraw(); return;
      }
      if (pick) { const h = hitEnt(sp); if (h && colConvOk(h)) colConvert([h]); else if (h && isCol(h)) toast('Hình này đã là cột'); else toast('Chạm vào hình chữ nhật, hình tròn hay polyline kín'); redraw(); return; }
      place([pos(sp)]); cur = pos(sp); redraw();
    },
    cancel() { setTool('sel'); },
    end() { hover = null; },
    draw(c, V) {
      if (!pick && nodes().length) { c.save(); c.strokeStyle = C_PRE(); c.lineWidth = 1; for (const n of nodes()) { const s = toS(n.p); c.beginPath(); c.arc(s[0], s[1], 4, 0, Math.PI * 2); c.stroke(); } c.restore(); }
      if (box) { c.save(); c.strokeStyle = C_PRE(); c.setLineDash(box.cur[0] < box.sp[0] ? [5, 4] : []); c.strokeRect(Math.min(box.sp[0], box.cur[0]), Math.min(box.sp[1], box.cur[1]), Math.abs(box.cur[0] - box.sp[0]), Math.abs(box.cur[1] - box.sp[1])); c.restore(); return; }
      if (cur) { const g = colMake(cur.c, cur.a); drawEnt(c, V, g, { color: C_PRE(), lwpx: 1.3 }); if (cur.how) { const s = toS(cur.c); label(c, s[0] + 40, s[1] - 26, cur.how); } }
    },
  };
  return T;
}
// nhận lại lưới trục từ nét có sẵn (file DXF SADCU lưu ra, file DXF, DWG người khác): vòng tròn có chữ ngắn ở tâm nằm ở đầu một line là bóng số của trục đó.
// Trục thành trục sống (e.gr), vòng + chữ thành bóng số, dim đo giữa 2 trục thành dim trục. Số trong file giữ nguyên (số lạ thì thành số gõ tay)
function gridAdopt(bx) {
  const inB = (b) => !bx || (b[0] >= bx[0] && b[1] >= bx[1] && b[2] <= bx[2] && b[3] <= bx[3]);
  const hitB = (b) => !bx || !(b[2] < bx[0] || b[0] > bx[2] || b[3] < bx[1] || b[1] > bx[3]);
  const circOf = (e) => { // vòng tròn: circle, hoặc polyline kín 2 đỉnh cung 180°
    if (e.t === 'circle' && !e.hatch) return { c: e.c, r: e.r };
    if (e.t === 'pl' && e.cl && e.v.length === 2 && e.v.every((q) => Math.abs(Math.abs(q[2]) - 1) < 1e-6)) return { c: mid(e.v[0], e.v[1]), r: dist(e.v[0], e.v[1]) / 2 };
    return null;
  };
  const cs = [], ts = [], ls = [], ds = [];
  for (const e of doc.ents) {
    if (lkd(e) || isBub(e) || isGridL(e)) continue;
    if (e.t === 'text') { if (String(e.s).trim().length && String(e.s).trim().length <= 4 && !e.ld && hitB(info(e).bb)) ts.push(e); continue; }
    if (e.t === 'line') { if (hitB(info(e).bb)) ls.push(e); continue; }
    if (e.t === 'dim' && !e.k && !e.gd) { ds.push(e); continue; }
    const c = circOf(e); if (c && c.r >= 50 && c.r <= 3000 && inB(info(e).bb)) cs.push({ e, ...c });
  }
  if (!cs.length || !ts.length || !ls.length) return 0;
  const H = new Map(), cell = 1000, key = (x, y) => Math.floor(x / cell) + ',' + Math.floor(y / cell);
  for (const t of ts) { const b = info(t).bb, p = [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2]; const k = key(p[0], p[1]); if (!H.has(k)) H.set(k, []); H.get(k).push({ t, p }); }
  const nearT = (c, r) => { let best = null, bd = r * 0.6; const x0 = Math.floor((c[0] - r) / cell), x1 = Math.floor((c[0] + r) / cell), y0 = Math.floor((c[1] - r) / cell), y1 = Math.floor((c[1] + r) / cell);
    for (let i = x0; i <= x1; i++) for (let j = y0; j <= y1; j++) for (const o of H.get(i + ',' + j) || []) { const d = dist(o.p, c); if (d < bd && !o.used) { bd = d; best = o; } } return best; };
  const bubs = []; for (const c of cs) { const o = nearT(c.c, c.r); if (o) { o.used = true; bubs.push({ ...c, t: o.t, s: String(o.t.s).trim() }); } }
  if (!bubs.length) return 0;
  // đầu line nằm trên vòng hay trong vòng (lệch tới 0,6 R ra ngoài) và line chạy ra xa vòng
  const EH = new Map(); for (const L of ls) for (const k of [0, 1]) { const p = k ? L.b : L.a, kk = key(p[0], p[1]); if (!EH.has(kk)) EH.set(kk, []); EH.get(kk).push([L, k]); }
  const links = []; // { b, L, k }
  for (const b of bubs) {
    let best = null, bd = Infinity; const x0 = Math.floor((b.c[0] - 1.6 * b.r) / cell), x1 = Math.floor((b.c[0] + 1.6 * b.r) / cell), y0 = Math.floor((b.c[1] - 1.6 * b.r) / cell), y1 = Math.floor((b.c[1] + 1.6 * b.r) / cell);
    for (let i = x0; i <= x1; i++) for (let j = y0; j <= y1; j++) for (const [L, k] of EH.get(i + ',' + j) || []) {
      const p = k ? L.b : L.a, q = k ? L.a : L.b, d = dist(p, b.c); if (d > 1.6 * b.r) continue;
      const len0 = dist(p, q); if (len0 < 4 * b.r) continue; // nét ngắn: không phải trục
      const u = norm(sub(p, q)), off = Math.abs(crs(u, sub(b.c, q))); if (off > 0.25 * b.r) continue; // tâm vòng phải nằm trên phương trục
      if (dot(sub(b.c, p), u) < -0.5 * b.r) continue; // vòng nằm ngoài đầu trục
      if (d < bd) { bd = d; best = [L, k]; }
    }
    if (best) links.push({ b, L: best[0], k: best[1] });
  }
  if (!links.length) return 0;
  // gom họ trục theo phương: gần đứng là trục dọc (f x), còn lại theo góc
  const lset = [...new Set(links.map((x) => x.L))];
  const angOf = (L) => { let a = Math.atan2(L.b[1] - L.a[1], L.b[0] - L.a[0]); a = ((a % Math.PI) + Math.PI) % Math.PI; return a; }; // 0..π
  const fams = []; for (const L of lset) { const a = angOf(L); let f = fams.find((F) => { const d = Math.abs(F.a - a); return Math.min(d, Math.PI - d) < 0.02; }); if (!f) fams.push(f = { a, ls: [] }); f.ls.push(L); }
  fams.sort((p, q) => q.ls.length - p.ls.length);
  const g = Math.max(0, ...doc.ents.filter(isGridL).map((L) => +L.gr.g || 0)) + 1;
  const put = (o, n) => replaceEnt(o, n), lmap = new Map(), kill = new Set(), adds = [];
  const used = new Set();
  for (const F of fams.slice(0, 2)) {
    const vx = Math.abs(Math.sin(F.a)) >= Math.abs(Math.cos(F.a)); let f = vx ? 'x' : 'y';
    if (used.has(f)) f = f === 'x' ? 'y' : 'x'; used.add(f);
    // xoay đầu a→b cho cùng chiều: trục dọc chạy lên, trục ngang chạy sang phải (theo góc của họ)
    const ud = dir(F.a), want = f === 'x' ? (ud[1] < 0 ? mul(ud, -1) : ud) : (ud[0] < 0 ? mul(ud, -1) : ud);
    const lab = (L) => { const lk = links.filter((x) => x.L === L); return lk.length ? lk[0].b.s : ''; };
    const items = F.ls.map((L) => { const flip = dot(sub(L.b, L.a), want) < 0; const N = { ...L, ...(flip ? { a: L.b, b: L.a } : {}) }; return { L, N, flip, s: lab(L) }; });
    const n = f === 'y' ? perp(want) : mul(perp(want), -1);
    items.sort((p, q) => dot(mid(p.N.a, p.N.b), n) - dot(mid(q.N.a, q.N.b), n));
    const chr = items.filter((x) => /^[A-Za-z]+$/.test(x.s)).length > items.length / 2;
    const val = (s) => chr ? s.toUpperCase().split('').reduce((v, ch) => v * 26 + ch.charCodeAt(0) - 64, 0) : parseFloat(s);
    const vs = items.map((x) => val(x.s)).filter((v) => isFinite(v)), rv = vs.length >= 2 && vs[0] > vs[vs.length - 1];
    const ord = rv ? [...items].reverse() : items;
    let i = 0; for (const it of ord) { const auto = grLab(i, chr); if (it.s === auto) { it.auto = true; i++; } }
    // số không khớp chuỗi tự đánh (1a, số nhảy) thì giữ số gõ tay
    for (const it of items) {
      const gr = { g, f, ...(chr ? { c: 1 } : {}), ...(rv ? { rv: 1 } : {}), ...(it.auto ? {} : { s: it.s }) };
      const ne = put(it.L, { ...it.N, gr }); lmap.set(it.L, { ne, flip: it.flip });
    }
  }
  for (const x of links) {
    const m = lmap.get(x.L); if (!m) continue;
    const e = m.flip ? 1 - x.k : x.k; kill.add(x.b.e.id); kill.add(x.b.t.id);
    adds.push({ t: 'blk', k: 'bong-truc', p: grBubP(m.ne, e), a: 0, u: x.b.r / 4.5, s: x.b.s, L: x.b.e.L || 'SO-TRUC', gb: { id: m.ne.id, e } });
  }
  // dim đo giữa 2 trục (2 chân nằm trên 2 trục cùng họ, đo theo phương vuông góc trục) thành dim trục
  const glines = [...lmap.values()].map((m) => m.ne);
  const onL = (p) => glines.find((L) => { const v = sub(L.b, L.a), l = len(v); return l > 0 && Math.abs(crs(v, sub(p, L.a))) / l < 1 && dot(sub(p, L.a), v) > -1 && dot(sub(p, L.b), v) < 1; });
  for (const d of ds) {
    const A = onL(d.p1), B = onL(d.p2); if (!A || !B || A === B || A.gr.f !== B.gr.f) continue;
    const { n, t } = grAxes(A, A.gr.f); if (Math.abs(crs(dir(d.an || 0), n)) > 1e-3) continue;
    const fam = glines.filter((L) => L.gr.f === A.gr.f).sort((p, q) => dot(mid(p.a, p.b), n) - dot(mid(q.a, q.b), n));
    const ia = fam.indexOf(A), ib = fam.indexOf(B), [lo, hi] = ia < ib ? [A, B] : [B, A];
    const r = Math.abs(ia - ib) === 1 ? 'tr' : (Math.min(ia, ib) === 0 && Math.max(ia, ib) === fam.length - 1 ? 'tg' : null); if (!r) continue;
    const foot = ia < ib ? d.p1 : d.p2, o = dot(foot, t) - dot(d.q, t);
    put(d, { ...d, ...(ia < ib ? {} : { p1: d.p2, p2: d.p1 }), gd: { g, f: A.gr.f, r, a: lo.id, b: hi.id, o } });
  }
  doc.ents = doc.ents.filter((e) => !kill.has(e.id));
  ensureLayer('SO-TRUC'); for (const b of adds) addEnt(b, 'ann');
  return glines.length;
}
// dựng lưới: o là giao trục 1 với trục A (đầu tiên mỗi chuỗi). Trả về các hình (chưa có id) để xem trước và để tạo
function gridParse(str) {
  const out = [];
  for (const raw of String(str).split(/[,.;\s]+/)) { // 3000.3600 cũng là 2 nhịp như 3000,3600
    if (!raw) continue; const m = raw.match(/^(\d+)[*x×](\d+)$/i);
    if (m) { let [a, b] = [Number(m[1]), Number(m[2])]; if (!(a > 0 && b > 0)) return null; if (Number.isInteger(a) && a <= 50 && b > a) [a, b] = [b, a]; if (!Number.isInteger(b) || b > 50) return null; for (let i = 0; i < b; i++) out.push(a); continue; } // 3600*3 hay 3*3600: 3 nhịp 3600
    const v = Number(raw); if (!(v > 0)) return null; out.push(v);
  }
  return out.length ? out : null;
}
function gridBuild(o, cx, cy) { // từ chuỗi khoảng cách
  const pos = (c) => { if (!c || !c.length) return null; const p = [0]; for (const v of c) p.push(p[p.length - 1] + v); return p; };
  return gridMake(o, pos(cx), pos(cy));
}
// xs, ys: vị trí trục (lệch so với o), null là không có phương đó. rx, ry: khoảng trục ngang, dọc phải phủ (mặc định theo trục phương kia)
function gridMake(o, xs, ys, rx, ry) {
  const gap = 8 * SET.sc, ext = 4 * gap, mm = (p) => [Math.min(...p), Math.max(...p)];
  rx = rx || (xs ? mm(xs) : null); ry = ry || (ys ? mm(ys) : null);
  if (!rx) rx = [0, Math.max(ry[1] - ry[0], 4 * gap) * 0.5]; if (!ry) ry = [0, Math.max(rx[1] - rx[0], 4 * gap) * 0.5];
  if (rx[1] - rx[0] < 1e-6) rx = [rx[0] - 2 * gap, rx[0] + 2 * gap]; if (ry[1] - ry[0] < 1e-6) ry = [ry[0] - 2 * gap, ry[0] + 2 * gap];
  const P = (x, y) => [o[0] + x, o[1] + y];
  const lines = [], bubs = [], dims = [];
  const fam = (f, pos, chr, rv) => {
    const ls = pos.map((v) => f === 'x' ? { t: 'line', a: P(v, ry[0] - ext), b: P(v, ry[1] + ext) } : { t: 'line', a: P(rx[0] - ext, v), b: P(rx[1] + ext, v) });
    const ord = rv ? [...ls].reverse() : ls;
    ls.forEach((L) => { Object.assign(L, { L: 'NET-TRUC', lt: 'center', gr: { f, ...(chr ? { c: 1 } : {}), ...(rv ? { rv: 1 } : {}) } }); lines.push(L); });
    ls.forEach((L) => { const s = grLab(ord.indexOf(L), chr); bubs.push({ L, e: 0, s }); if (GRS.b2) bubs.push({ L, e: 1, s }); });
    if (GRS.dim && ls.length >= 2) { // hàng khoảng cách trục cách trục ngoài cùng 2 khoảng hàng, hàng tổng 3 khoảng (khoảng hàng 8mm giấy)
      const base = f === 'x' ? ry[0] : rx[0];
      for (const [r, k] of ls.length >= 3 ? [['tr', 2], ['tg', 3]] : [['tr', 2]]) {
        const pairs = r === 'tg' ? [[ls[0], ls[ls.length - 1]]] : ls.slice(1).map((L, i) => [ls[i], L]);
        const off = base - k * gap, o2 = (k - 1.4) * gap; // chân dim nằm cách hàng trong cùng 0,6 khoảng hàng về phía lưới
        for (const [A, B] of pairs) {
          const pa = f === 'x' ? A.a[0] - o[0] : A.a[1] - o[1], pb = f === 'x' ? B.a[0] - o[0] : B.a[1] - o[1];
          const p1 = f === 'x' ? P(pa, off + o2) : P(off + o2, pa), p2 = f === 'x' ? P(pb, off + o2) : P(off + o2, pb), q = f === 'x' ? P(pa, off) : P(off, pa);
          dims.push({ A, B, d: { t: 'dim', p1, p2, q, an: f === 'x' ? 0 : Math.PI / 2, sc: SET.sc, gd: { f, r, o: o2 } } });
        }
      }
    }
  };
  if (xs) fam('x', xs, GRS.sw, GRS.rvx);
  if (ys) fam('y', ys, !GRS.sw, GRS.rvy);
  return { lines, bubs, dims };
}
function gridCreate(B) {
  if (!B.lines.length) return false;
  snapshot();
  const g = Math.max(0, ...doc.ents.filter(isGridL).map((L) => +L.gr.g || 0)) + 1;
  for (const L of B.lines) { L.gr.g = g; addEnt(L); }
  ensureLayer('SO-TRUC');
  for (const b of B.bubs) addEnt(mkBub(b.L, b.e, b.s), 'ann');
  for (const { A, B: Bl, d } of B.dims) { d.gd = { g, ...d.gd, a: A.id, b: Bl.id }; addEnt(d, 'dim'); }
  afterChange();
  const nx = B.lines.filter((L) => L.gr.f === 'x').length, ny = B.lines.length - nx;
  toast(`Đã đặt lưới ${[nx && nx + ' trục dọc', ny && ny + ' trục ngang'].filter(Boolean).join(', ')}. Kéo bóng số là kéo trục, dim tự đổi; Offset, Copy, Xoá trục là tự đánh lại số`);
  return true;
}
// cột trong khung: hình kín nhỏ (cạnh 100–1500, không dẹt quá 4 lần) có hatch, tô đặc, hoặc layer, tên block có "cot", "column"
const COL_RE = /(^|[^a-z])(cot|cột|col|column)/i;
function gridCols(bx) {
  const out = [];
  for (const e of doc.ents) {
    if (!visible(e) || e.t === 'dim' || e.t === 'text' || isGridL(e) || isBub(e) || doorBase(e)) continue;
    const closed = e.t === 'rect' || e.t === 'circle' || (e.t === 'pl' && e.cl) || e.t === 'blk'; if (!closed) continue;
    const b = info(e).bb; if (b[0] < bx[0] - 1 || b[1] < bx[1] - 1 || b[2] > bx[2] + 1 || b[3] > bx[3] + 1) continue;
    const w = b[2] - b[0], h = b[3] - b[1]; if (w < 100 || h < 100 || w > 1500 || h > 1500 || Math.max(w, h) > 4 * Math.min(w, h)) continue;
    const it = e.t === 'blk' ? (ITEM[e.k] || {}) : {};
    if (!(e.hatch || e.sf || (e.fill && e.fill !== 'wall') || COL_RE.test(e.L || '') || (e.t === 'blk' && (COL_RE.test(e.k) || COL_RE.test(it.name || ''))))) continue;
    out.push([(b[0] + b[2]) / 2, (b[1] + b[3]) / 2]);
  }
  return out;
}
const gridClus = (vs) => { const s = [...vs].sort((p, q) => p - q), out = []; let g = []; for (const v of s) { if (g.length && v - g[g.length - 1] > 100) { out.push(g); g = []; } g.push(v); } if (g.length) out.push(g); return out.map((c) => c.reduce((x, y) => x + y, 0) / c.length); };
function gridTool() {
  // hai cách: gõ chuỗi khoảng cách (step x → y → place), hoặc theo khung kiểu 5D Plus (box → cnt: kéo khung bao mô hình, gõ số trục hay tự ăn vào tâm cột)
  let ad = false, step = GRS.kh ? 'box' : 'x', cx = null, cy = null, cur = null, bx = null, dn = null, c1 = null, nxy = null, cols = [];
  const chrX = () => GRS.sw, nameX = () => chrX() ? 'A, B, C' : '1, 2, 3', nameY = () => chrX() ? '1, 2, 3' : 'A, B, C';
  const fmtC = (a) => a ? a.map(fmtNum).join(',') : '';
  const next = () => { step = step === 'x' ? 'y' : 'place'; if (step === 'place' && !cx && !cy) { toast('Gõ ít nhất một chuỗi khoảng cách'); step = 'x'; } kpBuf = ''; refreshPrompt(); redraw(); };
  const tg = (k, t) => ({ t, on: !!GRS[k], f: () => { GRS[k] = !GRS[k]; saveGRS(); refreshPrompt(); redraw(); } });
  const setMode = (kh) => { ad = false; GRS.kh = kh; saveGRS(); step = kh ? 'box' : 'x'; cx = cy = bx = c1 = nxy = null; cols = []; kpBuf = ''; refreshPrompt(); redraw(); };
  // khung: vị trí trục theo tâm cột, hoặc chia đều theo số trục
  const evenPos = (a0, a1, n) => n <= 1 ? [Math.round((a0 + a1) / 2)] : Array.from({ length: n }, (_, i) => Math.round((a0 + (a1 - a0) * i / (n - 1)) / 10) * 10);
  const autoN = (w) => Math.max(2, Math.round(w / 4000) + 1);
  const boxBuild = () => {
    if (!bx) return null; const [x0, y0, x1, y1] = bx; let xs, ys;
    if (GRS.col && cols.length && !nxy) { xs = gridClus(cols.map((p) => p[0])); ys = gridClus(cols.map((p) => p[1])); }
    else { const [nx, ny] = nxy || [autoN(x1 - x0), autoN(y1 - y0)]; xs = nx ? evenPos(x0, x1, nx) : null; ys = ny ? evenPos(y0, y1, ny) : null; }
    const o = [xs ? xs[0] : x0, ys ? ys[0] : y0];
    return gridMake(o, xs && xs.map((v) => v - o[0]), ys && ys.map((v) => v - o[1]), [x0 - o[0], x1 - o[0]], [y0 - o[1], y1 - o[1]]);
  };
  const adopt = (box) => {
    snapshot(); const n = gridAdopt(box);
    if (!n) { hist.pop(); toast('Không thấy trục nào có bóng số (vòng tròn có số ở đầu line)'); return; }
    afterChange(); toast(`Đã nhận ${n} trục thành lưới sống: kéo trục là dim đổi, thêm xoá trục là tự đánh số`); setTool('sel');
  };
  const setBox = (a, b) => {
    if (ad) { adopt([Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])]); return; }
    bx = [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])];
    if (bx[2] - bx[0] < 100 && bx[3] - bx[1] < 100) { bx = null; toast('Khung nhỏ quá, kéo khung bao cả mô hình'); return; }
    cols = gridCols(bx); nxy = null; step = 'cnt'; kpBuf = '';
    if (cols.length >= 2 && GRS.col) toast(`Thấy ${cols.length} cột: trục đặt vào tâm cột`);
    refreshPrompt(); redraw();
  };
  const placeBox = () => { const B = boxBuild(); if (B && gridCreate(B)) setTool('sel'); };
  const T = {
    btn: 'dim', endKeys: true, grips: false, ownDbl: true, star: true, // gõ 3600*3 là 3 nhịp 3600 (bàn phím máy tính)
    get num() { return step === 'x' || step === 'y' || step === 'cnt'; },
    kpQuiet: () => step === 'cnt', // theo khung: thường bấm Xong luôn, khỏi bật bàn phím che bản vẽ
    kpLab: () => step === 'cnt' ? 'Số trục' : `${step === 'x' ? 'Trục dọc' : 'Trục ngang'} (mm)`,
    idle: () => (step === 'x' && !cx) || (step === 'box' && !c1),
    prompt: () => {
      const chips = [{ t: 'Gõ khoảng', on: !GRS.kh && !ad, f: () => setMode(false) }, { t: 'Theo khung', on: !!GRS.kh && !ad, f: () => setMode(true) }, { t: 'Nhận trục cũ', on: ad, f: () => { setMode(GRS.kh); ad = true; step = 'box'; refreshPrompt(); } }, ...(waNodes().length ? [{ t: 'Cột', f: () => setTool('col') }] : [])];
      if (ad) { chips.push({ t: 'Cả bản vẽ', go: true, f: () => adopt(null) }, { t: 'Dim', f: () => setTool('dim') }); return [c1 ? 'Chạm góc thứ hai' : 'Kéo khung qua các trục có sẵn (vòng tròn có số ở đầu line), hoặc Cả bản vẽ', chips]; }
      const last = step === 'x' ? GRS.cx : GRS.cy;
      if ((step === 'x' || step === 'y') && last) chips.push({ t: `Như lần trước ${last.length > 18 ? last.slice(0, 16) + '…' : last}`, f: () => T.number(last) });
      if (step === 'x' || step === 'y') chips.push({ t: step === 'x' && !cx ? 'Bỏ qua' : 'Tiếp', f: next });
      if (step === 'cnt') {
        if (cols.length) chips.push({ t: `Theo tâm cột (${cols.length})`, on: !!GRS.col && !nxy, f: () => { GRS.col = !(GRS.col && !nxy); nxy = null; saveGRS(); refreshPrompt(); redraw(); } });
        chips.push(finishBtn(placeBox), { t: 'Kéo lại khung', f: () => { step = 'box'; bx = c1 = nxy = null; refreshPrompt(); redraw(); } });
      }
      if (step !== 'y' || cx) chips.push(tg('rvx', `Đảo ${chrX() ? 'chữ' : 'số'}`)); // trục dọc: 3, 2, 1 từ trái
      if (step !== 'x') chips.push(tg('rvy', `Đảo ${chrX() ? 'số' : 'chữ'}`));
      chips.push(tg('b2', 'Bóng 2 đầu'), tg('dim', 'Dim trục'));
      chips.push({ t: 'Đổi số, chữ', on: GRS.sw, f: () => { GRS.sw = !GRS.sw; saveGRS(); refreshPrompt(); redraw(); } });
      if (step === 'y' || step === 'place') chips.push({ t: 'Gõ lại', f: () => { step = 'x'; cx = cy = null; kpBuf = ''; refreshPrompt(); redraw(); } });
      chips.push({ t: 'Dim', f: () => setTool('dim') });
      let t;
      if (step === 'x') t = `Trục dọc ${nameX()}: gõ khoảng cách, vd 4000,1600,3960 ↵`;
      else if (step === 'y') t = `Trục ngang ${nameY()}: gõ khoảng cách ↵ (bỏ trống thì ↵ luôn)`;
      else if (step === 'place') t = `Chạm chỗ đặt giao trục đầu tiên (${[cx && grLab(0, chrX()), cy && grLab(0, !chrX())].filter(Boolean).join('/')})`;
      else if (step === 'box') t = c1 ? 'Chạm góc thứ hai của khung' : 'Kéo khung bao cả mô hình (hoặc chạm 2 góc)';
      else { const B = boxBuild(), nx = B.lines.filter((L) => L.gr.f === 'x').length, ny = B.lines.length - nx; t = `${nx} dọc × ${ny} ngang${GRS.col && cols.length && !nxy ? ' theo tâm cột' : ''}. Xong để đặt, hay gõ số trục vd 5,4 ↵`; }
      return [t, chips];
    },
    number(str) {
      if (step === 'cnt') {
        const m = splitNums(str); const nx = m[0], ny = m.length > 1 ? m[1] : m[0];
        if (!(Number.isInteger(nx) && Number.isInteger(ny) && nx >= 0 && ny >= 0 && nx + ny > 0 && nx <= 200 && ny <= 200)) return false;
        nxy = [nx, ny]; refreshPrompt(); redraw(); return true;
      }
      if (step !== 'x' && step !== 'y') return false;
      const a = gridParse(str); if (!a) return false;
      if (a.length > 200) { toast('Tối đa 200 nhịp'); return false; }
      if (step === 'x') { cx = a; GRS.cx = fmtC(a); } else { cy = a; GRS.cy = fmtC(a); }
      saveGRS(); next(); return true;
    },
    finish() { if (step === 'x' || step === 'y') next(); else if (step === 'cnt') placeBox(); },
    enterKey() { if ((step === 'x' && !cx) || (step === 'y' && !cx && !cy)) return false; if (step === 'x' || step === 'y' || step === 'cnt') { T.finish(); return true; } return false; }, // chuột phải: nhận bước đang gõ như Enter; chưa gõ gì thì thoát lệnh
    down(sp) { if (step === 'box') dn = { sp, p: snapAt(sp).p }; },
    move(sp) {
      if (step === 'place' || step === 'box') { snapRes = snapAt(sp); cur = snapRes.p; redraw(); }
    },
    up(sp) {
      if (step === 'box') {
        const p = snapAt(sp).p, d = dn; dn = null;
        if (d && Math.hypot(sp[0] - d.sp[0], sp[1] - d.sp[1]) > 12) { setBox(d.p, p); return; } // kéo khung một phát
        if (!c1) { c1 = p; refreshPrompt(); redraw(); return; }
        const a = c1; c1 = null; setBox(a, p); return;
      }
      if (step === 'cnt') { placeBox(); return; } // chạm là đặt luôn như xem trước
      if (step !== 'place') return;
      if (gridCreate(gridBuild(snapAt(sp).p, cx, cy))) setTool('sel');
    },
    undoStep() {
      if (step === 'place') { step = 'y'; cy = null; } else if (step === 'y') { step = 'x'; cx = null; }
      else if (step === 'cnt') { if (nxy) nxy = null; else { step = 'box'; bx = null; } } else if (step === 'box' && c1) c1 = null;
      else return false; kpBuf = ''; refreshPrompt(); return true;
    },
    cancel() {},
    draw(c, V) {
      const o = { color: C_PRE(), lwpx: 1.2 };
      if (step === 'box') {
        const a = dn && ptrs.size ? dn.p : c1; if (a && cur) { const p = toS(a), q = toS(cur); c.save(); c.strokeStyle = C_GUIDE(); c.setLineDash([6, 4]); c.lineWidth = 1.5; c.strokeRect(Math.min(p[0], q[0]), Math.min(p[1], q[1]), Math.abs(q[0] - p[0]), Math.abs(q[1] - p[1])); c.restore(); }
        return;
      }
      let B = null;
      if (step === 'cnt') {
        B = boxBuild(); const p = toS([bx[0], bx[3]]), q = toS([bx[2], bx[1]]); c.save(); c.strokeStyle = C_GUIDE(); c.setLineDash([6, 4]); c.strokeRect(p[0], p[1], q[0] - p[0], q[1] - p[1]); c.restore();
        c.fillStyle = C_GUIDE(); for (const pt of cols) { const s = toS(pt); c.beginPath(); c.arc(s[0], s[1], 4, 0, G.TAU); c.fill(); }
      } else if (step === 'place' && cur) B = gridBuild(cur, cx, cy);
      if (!B) return;
      for (const L of B.lines) drawEnt(c, V, L, o);
      for (const b of B.bubs) for (const k of blkKids({ t: 'blk', k: 'bong-truc', p: grBubP(b.L, b.e), a: 0, u: SET.sc, s: b.s })) drawEnt(c, V, k, o);
      for (const { d } of B.dims) drawEnt(c, V, d, o);
    },
  };
  return T;
}
// Scale: dim có số gõ cứng (hay gặp ở file DXF, PDF đổi ra) mà số đó đúng bằng số đo cũ hoặc số đo mới thì bỏ số cứng cho dim tự đo, ghi số mới
const fmtK = (k) => (k >= 0.01 ? k.toFixed(4) : k.toPrecision(3)).replace(/\.?0+$/, '');
function scDim(e, o) {
  const n = G.transform(e, 'scale', o);
  if (e.t !== 'dim' || !e.tx || e.ds) return n;
  const v = Number(String(e.tx).replace(/[\s,]/g, '').replace(/^[RØ%c]+/i, '')); if (!(v > 0)) return n;
  let a = 0, b = 0; try { a = dimGeo(e).val; b = dimGeo(n).val; } catch { return n; }
  const near = (x) => Math.abs(v - x) <= Math.max(0.51, x * 0.005);
  if (near(a) || near(b)) delete n.tx;
  return n;
}
function xformTool({ kind, inc: inc0 }) {
  let ents = selEnts().filter((e) => !lkd(e)); if (!ents.length) return null;
  // Copy tăng số: chữ, tag, ô tên phòng có số thì mỗi bản đặt xuống số tự tăng theo bước
  const numOK = kind === 'copy' && ents.some((e) => numSlot(e)); let inc = numOK && (inc0 != null ? inc0 : CINC.on), stepEd = false, forced = false;
  const nb = (e, k) => (inc ? numEdit(e, CINC.pref, (x) => ctrAdd(x, k * CINC.step)) : e);
  const nextNo = () => { const e = ents.find((x) => numSlot(x, CINC.pref)); return e ? numShow(nb(e, count + 1)) : ''; };
  let dupNo = []; // các ký hiệu vừa tự đánh số ở lần nhân bản này (nút Giữ số cũ)
  const pvNo = (ns) => (!inc && (kind === 'copy' || cpOn() || ((kind === 'mirror' || kind === 'rotate') && keep)) ? autoNo(ns).out : ns); // bản xem trước hiện luôn số mới
  const stepOff = () => { stepEd = false; if (forced) { kpForce = false; forced = false; } };
  let r90n = 0; const rots = []; // Move, Copy: các lần bấm ↑ (xoay 90° quanh điểm gốc, chưa có gốc thì quanh tâm hình), áp trước khi dời
  const pre = (e) => rots.reduce((x, c) => G.transform(x, 'rot', { c, t: Q90 }), e);
  let base = null, cur = null, m2p = null, m2pOn = false, keep = kind === 'mirror', byW = false, count = 0, sk = null, dn = null;
  let cp = false, ch = false; // Move: bấm nhả Ctrl (hay chip Copy) là chuyển qua lại Copy như SketchUp; ch: đang giữ Ctrl
  const cpOn = () => kind === 'move' && (cp || ch);
  // Scale chip "Tham chiếu" (như SCALE > Reference của AutoCAD): gốc, 2 điểm đoạn đang có (hoặc gõ dài đang có), rồi gõ dài đúng. Nhớ lần trước (sadcu-scref)
  let rf = kind === 'scale' && LS.getItem('sadcu-scref') === '1', r1 = null, refL = null;
  const rfOn = () => kind === 'scale' && rf;
  const rfSet = (v) => { rf = v; if (v) byW = false; r1 = null; refL = null; cur = null; LS.setItem('sadcu-scref', v ? '1' : '0'); vis(); refreshPrompt(); updKeypad(); redraw(); };
  const rfK = (L) => (refL > 1e-9 ? L / refL : 1);
  // Scale kiểu SketchUp: gõ số có đuôi mm, cm, m (hay bật chip "Gõ mm") là kích thước mới theo phương đang kéo: kéo ngang là rộng, kéo đứng là cao
  const scAx = () => (base && cur && Math.abs(cur[1] - base[1]) > Math.abs(cur[0] - base[0]) ? 1 : 0);
  const unitMm = (str) => { const m = /^\s*(\d+(?:[.,]\d*)?|[.,]\d+)\s*(mm|cm|m)\s*$/i.exec(str); return m ? Number(m[1].replace(',', '.')) * { mm: 1, cm: 10, m: 1000 }[m[2].toLowerCase()] : null; };
  // Mọi lệnh sửa (Nam chốt 13/12/2026): hình hiện bình thường (không nét đứt chọn, không nút quanh hình) để chạm điểm gốc ngay trên hình, bắt điểm được;
  // chỉ mờ đi (vẫn bắt điểm được) khi đang có bản xem trước đi theo con trỏ. Copy, giữ bản gốc thì không mờ.
  const rotK = kind === 'rotate'; let al = false, alSrc = null, alHov = null; // al: chip "Theo nét"; alSrc: {d: hướng cạnh nguồn, c: tâm quay}
  if (rotK) base = pivOf();
  const pvOn = () => (base && cur && dist(base, cur) > 1e-9 && !(rfOn() && !refL)) || (kind === 'move' && rots.length > 0); // đang vẽ bản xem trước
  const busy = () => kind !== 'copy' && !cpOn() && !keep && !al && pvOn();
  const vis = () => { const b = busy(); for (const e of ents) b ? fade.add(e.id) : fade.delete(e.id); };
  const rotBy = (c, t) => { // xoay luôn vùng chọn một góc t quanh c, vẫn ở lệnh (Theo nét)
    if (Math.abs(t) < 1e-9) return false;
    snapshot(); for (const e of ents) replaceEnt(e, G.transform(e, 'rot', { c, t })); afterChange();
    r90n++; ents = selEnts().filter((e) => !lkd(e)); return true;
  };
  const alHit = (sp) => { // cạnh thẳng gần chỗ chạm nhất: {e, a, b, own}
    const wp = toW(sp), r = tolPx() / view.z; let best = null, bd = r;
    near(wp, r, (e) => { if (e.t === 'dim' || e.t === 'text') return; for (const g of info(e).segs) { if (g.k !== 'L' || dist(g.a, g.b) < 1e-9) continue; const d = G.distSeg(wp, g); if (d < bd) { bd = d; best = { e, a: g.a, b: g.b }; } } });
    if (best) best.own = ents.some((x) => x.id === best.e.id); return best;
  };
  const alTap = (sp) => {
    const h = alHit(sp); if (!h) { toast('Chạm đúng một cạnh thẳng'); return; }
    const a = ang(sub(h.b, h.a)), wp = toW(sp);
    if (h.own) { // cạnh của hình đang xoay: về ngang hoặc đứng gần nhất
      const tg = Math.round(a / Q90) * Q90, c = base || G.nearestOnSeg(wp, { k: 'L', a: h.a, b: h.b });
      if (!rotBy(c, tg - a)) toast('Cạnh này đã ngang hoặc đứng rồi, chạm nét khác để xoay song song');
      alSrc = { d: tg, c }; return;
    }
    if (!alSrc) { toast('Chạm một cạnh của hình đang xoay trước, rồi mới chạm nét đích'); return; }
    let t = a - alSrc.d; t = ((t % Math.PI) + Math.PI) % Math.PI; if (t > Math.PI / 2) t -= Math.PI; // quay ít nhất, song song cùng hay ngược chiều đều được
    if (rotBy(alSrc.c, t)) alSrc.d += t; else toast('Đã song song với nét đó rồi');
  };
  const bb0 = ents.reduce((b, e) => { const x = info(e).bb; return [Math.min(b[0], x[0]), Math.min(b[1], x[1]), Math.max(b[2], x[2]), Math.max(b[3], x[3])]; }, [Infinity, Infinity, -Infinity, -Infinity]);
  // Move, Copy kéo tự do mọi hướng, đặt xuống hít điểm hoặc làm tròn bước
  const snapX = (sp, b) => { timOn = kind === 'copy' || kind === 'move'; try { return (kind === 'copy' || kind === 'move') && b ? snapFree(sp, b) : snapAt(sp, b); } finally { timOn = false; } };
  const NAMES = { move: 'Move', copy: 'Copy', rotate: 'Xoay', mirror: 'Mirror', scale: 'Scale' };
  const op = (p) => {
    if (kind === 'move' || kind === 'copy') return ['move', { d: sub(p, base) }]; // ents đã qua pre()
    if (kind === 'rotate') { let t = ang(sub(p, base)); if (SET.rstep > 0 && (!sk || sk === 'trk')) { const s = SET.rstep * Math.PI / 180; t = Math.round(t / s) * s; } return ['rot', { c: base, t }]; }
    if (kind === 'mirror') return ['mir', { a: base, b: dist(p, base) > 1e-9 ? p : add(base, [0, 1]) }]; // trục bất kỳ qua 2 điểm (ortho F8 khoá ngang dọc, tự do thì hít góc 15°)
    if (rfOn() && refL) return ['scale', { c: base, k: Math.max(0.001, rfK(dist(p, base))) }];
    if (kind === 'scale' && !rf && kpBuf) { const um = unitMm(kpBuf), v = um != null ? um : byW ? Number(kpBuf) : NaN; if (v > 0) { const ax = scAx(), sz = [bb0[2] - bb0[0], bb0[3] - bb0[1]], w = sz[ax] > 1e-9 ? sz[ax] : sz[1 - ax]; if (w > 1e-9) return ['scale', { c: base, k: v / w }]; } } // đang gõ 3600mm: xem trước đúng cỡ sẽ ra
    const ref = Math.max(dist(base, [bb0[0], bb0[1]]), dist(base, [bb0[2], bb0[3]]), dist(base, [bb0[0], bb0[3]]), dist(base, [bb0[2], bb0[1]])) || 1;
    return ['scale', { c: base, k: Math.max(0.001, dist(p, base) / ref) }];
  };
  vis();
  const T = {
    btn: 'sel', num: true, grips: false, endKeys: kind === 'copy', plainSel: true, unitKey: kind === 'scale', // Copy: chuột phải, Space, Esc là xong
    kpQuiet: () => inc || rotK || (rfOn() && !refL), // Tham chiếu: đang chạm điểm thì khỏi che bản vẽ, tới bước gõ dài đúng mới bật // Copy tăng số, Xoay: không tự bật bàn phím số cho khỏi che bản vẽ (chạm ô số hay chip Bước mới bật)
    kpLab: () => stepEd ? 'Số bước tăng' : !base && !(kind === 'scale' && byW) ? 'Điểm gốc x,y' : kind === 'rotate' ? 'Góc (độ)' : kind === 'scale' ? (rfOn() ? (refL ? 'Dài đúng (mm)' : 'Dài đang có (mm)') : byW || unitMm(kpBuf || '') != null ? (scAx() ? 'Cao mới' : 'Rộng mới') : 'Hệ số') : kind === 'mirror' ? 'Góc trục (độ)' : 'Khoảng dời',
    get base() { return m2p || base; },
    dynVal() { // số mờ trong ô số cạnh con trỏ
      if (!base || !cur || dist(base, cur) < 1e-9 || stepEd) return '';
      const [k, o] = op(cur);
      return k === 'move' ? fmtNum(len(o.d)) : k === 'rot' ? fmtNum(Math.round(G.normAng(o.t) * 1800 / Math.PI) / 10) : k === 'scale' ? (rfOn() ? fmtNum(refL * o.k) : o.k.toFixed(3).replace(/\.?0+$/, '')) : fmtNum(Math.round(G.normAng(ang(sub(cur, base))) * 1800 / Math.PI) / 10);
    },
    rot90() {
      const c = base || pivOf() || (() => { const b = selBB(ents.map(pre)); return [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2]; })();
      if (kind === 'move' || kind === 'copy') { rots.push(c); vis(); return; }
      if (kind !== 'rotate') return;
      if (keep) { base = c; T.apply(add(c, dir(Q90))); return; } // xoay có copy: ra bản xoay 90°
      if (rotSel90(c)) { r90n++; if (alSrc) alSrc.d += Q90; } ents = selEnts().filter((e) => !lkd(e)); cur = null; vis(); // xoay luôn quanh điểm quay đã chạm, vẫn ở lệnh, bấm tiếp là xoay tiếp
    },
    prompt: () => {
      const chips = [{ t: 'Giữa 2 điểm', on: m2pOn, f: () => { m2pOn = !m2pOn; m2p = null; refreshPrompt(); } }];
      if (kind === 'move' || kind === 'copy' || kind === 'rotate') chips.unshift({ t: rots.length ? `Xoay 90° (${rots.length * 90 % 360}°)` : 'Xoay 90°', f: () => { T.rot90(); refreshPrompt(); redraw(); } });
      if (kind === 'move') chips.push({ t: 'Copy (Ctrl)', on: cpOn(), f: () => { cp = !cp; vis(); refreshPrompt(); redraw(); } });
      if (kind === 'mirror') chips.push({ t: 'Giữ bản gốc', on: keep, f: () => { keep = !keep; vis(); refreshPrompt(); redraw(); } });
      if (rotK) {
        if (al) chips.splice(chips.findIndex((x) => x.t === 'Giữa 2 điểm'), 1);
        chips.push({ t: 'Theo nét', on: al, f: () => { al = !al; alSrc = null; alHov = null; if (al) keep = false; cur = null; vis(); refreshPrompt(); redraw(); } });
        if (!al) chips.push({ t: 'Copy', on: keep, f: () => { keep = !keep; vis(); refreshPrompt(); redraw(); } });
        if (base) chips.push({ t: 'Đổi điểm quay', f: () => { base = null; cur = null; alSrc = null; vis(); refreshPrompt(); redraw(); } });
      }
      if (kind === 'scale') {
        chips.push({ t: 'Tham chiếu', on: rf, f: () => rfSet(!rf) });
        if (!rf) chips.push({ t: 'Gõ mm', on: byW, f: () => { byW = !byW; refreshPrompt(); } });
        else if (r1 || refL) chips.push({ t: 'Chọn lại đoạn', f: () => { r1 = null; refL = null; cur = null; vis(); refreshPrompt(); updKeypad(); redraw(); } });
      }
      if (numOK) {
        chips.push({ t: inc ? `Tăng số ${sgn(CINC.step)}` : 'Tăng số', on: inc, f: () => { inc = !inc; CINC.on = inc; saveCinc(); stepOff(); refreshPrompt(); updKeypad(); redraw(); } });
        if (inc) {
          chips.push({ t: `Bước ${sgn(CINC.step)}`, on: stepEd, f: () => { if (stepEd) stepOff(); else { stepEd = true; kpBuf = ''; kpHide = false; if (!kpForce) { kpForce = true; forced = true; } } refreshPrompt(); updKeypad(); } });
          if (numAmb(ents)) { const k = (numSlot(ents.find((e) => numSlot(e, 'n') && (numSlot(e) || {x: {}}).x.k === 'c'), CINC.pref) || { x: {} }).x.k; chips.push({ t: 'Tăng chữ', on: k === 'c', f: () => { CINC.pref = k === 'c' ? 'n' : 'c'; saveCinc(); refreshPrompt(); redraw(); } }); }
        }
        chips.push({ t: 'Đánh lại số', f: () => setTool('renum') });
      }
      if (kind === 'copy' && count) chips.push(finishBtn(() => setTool('sel')));
      let t;
      if (rotK && al) t = alSrc ? 'Theo nét: chạm nét khác để xoay song song với nó, hoặc chạm cạnh khác của hình' : `Theo nét: chạm cạnh lệch của hình để xoay về ngang, đứng${base ? ' (quanh điểm quay)' : ''}`;
      else if (m2pOn) t = m2p ? 'Chạm điểm thứ hai, lấy trung điểm' : 'Giữa 2 điểm: chạm điểm thứ nhất';
      else if (rotK && !base) t = 'Xoay: chạm điểm quay ngay trên hình (đỉnh, cạnh…)';
      else if (rfOn()) t = !base ? 'Scale tham chiếu: chạm điểm gốc (điểm đứng yên)' : refL ? `Đoạn đang dài ${fmtNum(refL)}. Gõ chiều dài đúng${lastPT === 'mouse' ? ' (hoặc rê chuột, chạm điểm)' : ''}` : r1 ? 'Chạm điểm 2 của đoạn đang có' : 'Chạm điểm 1 của đoạn biết chiều dài (vd 2 đầu một trục, một bức tường), hoặc gõ dài đang có';
      else if (!base) t = kind === 'mirror' ? 'Mirror: chạm điểm 1 của trục' : inc ? `Copy tăng số (bản đầu là ${nextNo()}): chạm điểm gốc` : kind === 'scale' ? `Scale: chạm điểm gốc, hoặc gõ luôn ${byW ? 'rộng mới' : '3600mm'} là ra đúng rộng đó` : `${NAMES[kind]}: chạm điểm gốc`;
      else if (inc) t = `Copy tăng số: chạm điểm đến, bản này là ${nextNo()}${count ? ', chuột phải, Space, Esc là xong' : ''}`;
      else t = kind === 'rotate' ? (lastPT === 'mouse' ? 'Rê chuột để xoay, gõ góc, hoặc bấm ↑ xoay 90° quanh điểm quay' : 'Kéo để xoay, gõ góc, hoặc Xoay 90° quanh điểm quay') : kind === 'mirror' ? 'Chạm điểm 2 của trục, hoặc gõ góc' : kind === 'scale' ? (byW ? `Kéo theo phương cần đo, gõ ${scAx() ? 'cao' : 'rộng'} mới (mm)` : 'Kéo để phóng to thu nhỏ, gõ hệ số (2, 0.5) hoặc kích thước có đuôi mm (3600mm)') : kind === 'copy' ? 'Chạm điểm đến (copy tiếp được nhiều lần)' : 'Chạm điểm đến';
      if (kind === 'move') t = cpOn() ? t.replace(/^Move:/, 'Move + Copy:') + (base ? ' (đang copy, bấm Ctrl là về Move)' : '') : t + (lastPT === 'mouse' ? ' · bấm Ctrl là Copy' : '');
      return [t, chips];
    },
    down(sp) { dn = kind === 'mirror' && !base && !m2pOn ? { sp, p: snapX(sp, null).p } : null; },
    ctrlTap() { if (kind !== 'move') return false; cp = !cp; vis(); return true; },
    ctrlUp() { if (kind === 'move' && ch && kpBuf) { cp = true; vis(); } }, // giữ Ctrl gõ số rồi nhả Ctrl: vẫn là copy
    ctrlNum: () => kind === 'move' && !!base, // Move: giữ Ctrl (copy) vẫn gõ được số khoảng dời
    move(sp, ev) {
      if (kind === 'move' && ev && !!ev.ctrlKey !== ch) { ch = !!ev.ctrlKey; vis(); refreshPrompt(); }
      if (al) { const h = alHit(sp); if ((h && [h.a, h.b]) + '' !== (alHov && [alHov.a, alHov.b]) + '') { alHov = h; redraw(); } return; }
      // Mirror: ấn ở điểm 1 rồi kéo luôn tới điểm 2 (tay, bút, chuột giữ nút)
      if (dn && !base && ptrs.size && Math.hypot(sp[0] - dn.sp[0], sp[1] - dn.sp[1]) > 12) { base = dn.p; dn = null; refreshPrompt(); }
      snapRes = snapX(sp, T.base); cur = snapRes.p; sk = snapRes.k; if (m2p) snapRes.m2pFrom = m2p; vis();
      if (kind === 'scale' && !rf) { const a = scAx(); if (a !== T.ax) { T.ax = a; refreshPrompt(); } } // kéo ngang là rộng, kéo đứng là cao
      redraw();
    },
    up(sp, ev) {
      dn = null; if (kind === 'move' && ev) ch = !!ev.ctrlKey;
      if (al) { alTap(sp); refreshPrompt(); redraw(); return; }
      const r0 = snapX(sp, T.base); let p = r0.p; sk = r0.k;
      if (m2pOn) { if (!m2p) { m2p = p; refreshPrompt(); redraw(); return; } p = mid(m2p, p); m2p = null; m2pOn = false; }
      if (!base) { base = p; if (rotK) { cur = null; vis(); } refreshPrompt(); redraw(); return; }
      if (rfOn() && !refL) {
        if (!r1) { r1 = p; refreshPrompt(); redraw(); return; }
        if (dist(r1, p) < 1e-6) { toast('Điểm 2 trùng điểm 1, chạm điểm khác'); return; }
        refL = dist(r1, p); cur = null; vis(); refreshPrompt(); updKeypad(); redraw(); return;
      }
      if (rfOn() && dist(p, base) < 1e-6) { toast('Chạm điểm khác điểm gốc, hoặc gõ chiều dài đúng'); return; }
      T.apply(p);
    },
    apply(p) {
      const [k, o] = op(p);
      if (k === 'move' && len(o.d) < 1e-9) return;
      if (k === 'mir' && dist(p, base) < 1e-6) { toast('Điểm 2 trùng điểm 1, chạm điểm khác để lấy trục'); return; }
      snapshot();
      const mc = cpOn(); // Move đang bật Copy
      if (kind === 'copy' || mc || ((kind === 'mirror' || kind === 'rotate') && keep)) {
        const gm = new Map(), ng = (g) => { if (!gm.has(g)) gm.set(g, (Date.now() % 1e9) + Math.floor(Math.random() * 1e3) + gm.size * 7919); return gm.get(g); }; // bản lật, bản xoay copy: nhóm riêng, không dính nhóm cũ
        const nids = []; let ns = ents.map((e) => k === 'mir' ? mirEnt(e, o) : kind === 'copy' ? nb(G.transform(pre(e), k, o), count + 1) : G.transform(pre(e), k, o));
        if (!inc) { const r = autoNo(ns); ns = r.out; dupNo = r.chg; } // ký hiệu có số: bản mới lấy số kế tiếp chưa dùng
        for (const n of ns) { delete n.id; if (kind !== 'copy') { delete n.lk; if (n.gid) n.gid = ng(n.gid); } addEnt(n); nids.push(n.id); }
        if (kind !== 'copy') { sel = new Set(nids); }
        if (k === 'mir') doorsIntoWall(nids, [], true); // cửa lật sang tường khác thì tự khoét tường đó
      } else {
        for (const e of ents) replaceEnt(e, k === 'mir' ? mirEnt(e, o) : k === 'scale' ? scDim(e, o) : G.transform(pre(e), k, o));
        if (k === 'scale' && rfOn()) toast(`Đã scale × ${fmtK(o.k)}: đoạn ${fmtNum(refL)} thành ${fmtNum(refL * o.k)}`);
        if (k === 'mir' || rots.length) doorsIntoWall(ents.map((e) => e.id), ents, true); // lấp lỗ cửa cũ, khoét chỗ mới
      }
      afterChange();
      const dn = dupNo; dupNo = [];
      if (kind === 'copy') { count++; refreshPrompt(); keepNoToast(dn); return; } // bản copy sau vẫn giữ góc xoay đang có
      // giữ vùng chọn là đối tượng mới
      if (!mc && (kind !== 'mirror' && kind !== 'rotate' || !keep)) sel = new Set(ents.map((e) => e.id));
      setTool('sel');
      keepNoToast(dn, mc ? `Đã copy ${ents.length} đối tượng` : '');
    },
    number(str) {
      if (stepEd) { const v = Math.round(Number(str)); if (!v) return false; CINC.step = v; saveCinc(); stepOff(); refreshPrompt(); updKeypad(); redraw(); return true; }
      const um = kind === 'scale' ? unitMm(str) : null;
      if (kind === 'scale' && !base && (um != null || (byW && !rf && Number(str) > 0))) base = [bb0[0], bb0[1]]; // chưa chạm điểm gốc: lấy góc dưới trái khung bao
      if (!base) { const v = parseVec(str); if (!v || !v.abs) return false; base = v.abs; refreshPrompt(); return true; }
      const n = um != null ? um : Number(str); sk = 'num';
      if (kind === 'rotate') { if (!isFinite(n)) return false; T.apply(add(base, dir(n * Math.PI / 180))); return true; }
      if (kind === 'mirror') { // gõ góc trục (độ), hoặc x,y / dài<góc tính từ điểm 1
        const v = parseVec(str); if (!v) return false;
        T.apply(v.abs ? add(base, v.rel) : add(base, dir(n * Math.PI / 180))); return true;
      }
      if (kind === 'scale') {
        if (!(n > 0)) return false;
        if (rfOn() && !refL) { refL = n; r1 = null; cur = null; vis(); refreshPrompt(); updKeypad(); redraw(); return true; } // gõ luôn dài đang có, khỏi chạm 2 điểm
        const ax = scAx(), sz = [bb0[2] - bb0[0], bb0[3] - bb0[1]], w = sz[ax] > 1e-9 ? sz[ax] : sz[1 - ax];
        const k = rfOn() ? rfK(n) : byW || um != null ? n / (w || 1) : n;
        if (Math.abs(k - 1) < 1e-12) { toast('Dài đúng bằng dài đang có, không cần scale'); return true; }
        snapshot(); for (const e of ents) replaceEnt(e, scDim(e, { c: base, k })); afterChange(); sel = new Set(ents.map((e) => e.id));
        if (rfOn()) toast(`Đã scale × ${fmtK(k)}: đoạn ${fmtNum(refL)} thành ${fmtNum(n)}`);
        else if (byW || um != null) toast(`Đã scale × ${fmtK(k)}: ${fmtNum(sz[0] * k)} × ${fmtNum(sz[1] * k)}`);
        setTool('sel'); return true;
      }
      const v = parseVec(str, kpDir || (cur ? sub(cur, base) : null), base); if (!v) return false;
      T.apply(add(base, v.rel)); return true;
    },
    undoStep() {
      if (m2p) m2p = null; else if (rots.length) { rots.pop(); vis(); }
      else if (rfOn() && (refL || r1)) { if (refL) refL = null; r1 = null; cur = null; vis(); updKeypad(); }
      else if (r90n && hist.length) { // lệnh Xoay: lùi lần bấm ↑ (hay lần Theo nét) vừa rồi, vẫn giữ vùng chọn và điểm quay để xoay tiếp
        r90n--; const ids = ents.map((e) => e.id); fut.push(JSON.stringify(doc)); doc = JSON.parse(hist.pop()); cache = new WeakMap(); afterChange();
        sel = new Set(ids.filter(byId)); ents = selEnts().filter((e) => !lkd(e)); alSrc = null; cur = null; vis(); updCtx();
      } else if (base) { base = null; cur = null; vis(); }
      else return false;
      refreshPrompt(); return true;
    },
    cancel() { setTool('sel'); },
    cancelPress() { dn = null; },
    end() { hide.clear(); fade.clear(); stepOff(); },
    draw(c, V) {
      if (rotK) {
        if (al && alHov) drawPickSeg(c, V, { k: 'L', a: alHov.a, b: alHov.b });
        if (base) { const q = toS(base); c.save(); c.strokeStyle = '#ec4899'; c.lineWidth = 1.5; c.beginPath(); c.arc(q[0], q[1], 7, 0, 2 * Math.PI); c.moveTo(q[0] - 11, q[1]); c.lineTo(q[0] + 11, q[1]); c.moveTo(q[0], q[1] - 11); c.lineTo(q[0], q[1] + 11); c.stroke(); c.restore(); } // điểm quay
        if (al) return;
      }
      if (rfOn() && base) { // Tham chiếu: dấu gốc hồng, đoạn đang có nét đứt hồng
        const q = toS(base); c.save(); c.strokeStyle = '#ec4899'; c.lineWidth = 1.5; c.beginPath(); c.rect(q[0] - 6, q[1] - 6, 12, 12); c.stroke();
        if (r1 && !refL && cur) { const a = toS(r1), b = toS(cur); c.setLineDash([5, 4]); c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); c.stroke(); c.setLineDash([]); label(c, b[0] + 50, b[1] - 28, `Đang dài ${fmtNum(dist(r1, cur))}`); }
        else if (r1 && !refL) { const a = toS(r1); c.beginPath(); c.arc(a[0], a[1], 5, 0, 2 * Math.PI); c.stroke(); }
        c.restore();
        if (!refL) return;
      }
      if (m2p && cur) { const a = toS(m2p), b = toS(cur), m = mid(a, b); c.save(); c.strokeStyle = C_SNAP(); c.setLineDash([4, 4]); c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); c.stroke(); c.setLineDash([]); c.beginPath(); c.moveTo(m[0], m[1] - 8); c.lineTo(m[0] + 8, m[1] + 6); c.lineTo(m[0] - 8, m[1] + 6); c.closePath(); c.stroke(); c.restore(); }
      if (!base || !cur || dist(base, cur) < 1e-9) { if (rots.length) for (const e of pvNo(ents.map((e) => kind === 'copy' ? nb(pre(e), count + 1) : pre(e)))) drawEnt(c, V, e, { color: C_PRE() }); return; }
      const [k, o] = op(cur);
      for (const e of pvNo(ents.map((e) => k === 'mir' ? mirEnt(e, o) : kind === 'copy' ? nb(G.transform(pre(e), k, o), count + 1) : G.transform(pre(e), k, o)))) drawEnt(c, V, e, { color: C_PRE() });
      if (k === 'mir') { const a = toS(add(o.a, mul(sub(o.b, o.a), -1e6))), b = toS(add(o.a, mul(sub(o.b, o.a), 1e6))); c.save(); c.strokeStyle = C_GUIDE(); c.setLineDash([6, 5]); c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); c.stroke(); c.restore(); return; }
      const a = toS(base), b = toS(cur);
      c.save(); c.strokeStyle = C_PRE(); c.setLineDash([4, 4]); c.lineWidth = 1; c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); c.stroke(); c.restore();
      let txt;
      if (k === 'move') { drawLiveDims(c, base, add(base, o.d), ents.map((e) => [pre(e), G.transform(pre(e), 'move', o)]), new Set(ents.map((e) => e.id))); txt = `${fmtNum(G.normAng(ang(o.d)) * 180 / Math.PI)}°`; } // dim Dời, dim Còn tới nét gần nhất; ô số cạnh con trỏ đã có khoảng
      else if (k === 'rot') txt = `${fmtNum(G.normAng(o.t) * 180 / Math.PI)}°`;
      else if (k === 'scale') txt = rfOn() ? `Dài đúng ${fmtNum(refL * o.k)} · × ${fmtK(o.k)}` : `× ${o.k.toFixed(3).replace(/\.?0+$/, '')} · ${fmtNum((bb0[2] - bb0[0]) * o.k)} × ${fmtNum((bb0[3] - bb0[1]) * o.k)}`;
      else txt = `Trục ${fmtNum(G.normAng(ang(sub(cur, base))) * 180 / Math.PI)}°`;
      label(c, b[0] + 50, b[1] - 28, txt);
    },
  };
  return T;
}

// ---------- Array: mảng hàng cột, tròn, theo đường ----------
// đường để rải theo: tổng dài + hàm lấy điểm và hướng tiếp tuyến tại khoảng s tính từ đầu đường
function arrPathOf(e) {
  const P = trimPath(e); if (!P) return null;
  const n = P.pts.length, N = P.closed ? n : n - 1, segs = []; let L = 0;
  for (let i = 0; i < N; i++) {
    const p = P.pts[i], q = P.pts[(i + 1) % n], b = p[2] || 0;
    const l = b ? G.bulgeArc(p, q, b).r * Math.abs(4 * Math.atan(b)) : dist(p, q); if (!(l > 1e-9)) continue;
    segs.push({ p, q, b, l, s0: L }); L += l;
  }
  if (!segs.length) return null;
  const at = (s) => {
    s = Math.max(0, Math.min(L, s)); let g = segs[segs.length - 1]; for (const x of segs) if (s <= x.s0 + x.l + 1e-9) { g = x; break; }
    const f = Math.max(0, Math.min(1, (s - g.s0) / g.l));
    if (!g.b) return { p: G.lerp(g.p, g.q, f), t: ang(sub(g.q, g.p)) };
    const A = G.bulgeArc(g.p, g.q, g.b), th = A.a0 + f * 4 * Math.atan(g.b);
    return { p: add(A.c, mul(dir(th), A.r)), t: th + Math.sign(g.b) * Math.PI / 2 };
  };
  return { L, at, closed: P.closed };
}
const ARR_MAX = 1000, ARR_ENTS = 20000; // giới hạn số bản cho khỏi treo máy
function arrayTool() {
  const ents = selEnts().filter((e) => !lkd(e)); if (!ents.length) return null;
  const bb = selBB(ents), w = bb[2] - bb[0], h = bb[3] - bb[1], ctr = [(bb[0] + bb[2]) / 2, (bb[1] + bb[3]) / 2];
  const r10 = (v) => Math.max(10, Math.ceil(v / 10) * 10);
  let mem = {}; try { mem = JSON.parse(LS.getItem('sadcu-arr') || '{}') || {}; } catch { mem = {}; }
  const A = Object.assign({ mode: 'rect', even: false, pn: 6, pa: 360, prot: true, qn: 5, qeven: true, qrot: true, inc: false }, mem);
  const numOK = ents.some((e) => numSlot(e)), nb = (e, k) => (numOK && A.inc && k ? numEdit(e, CINC.pref, (x) => ctrAdd(x, k * CINC.step)) : e); // Tăng số: bản thứ k tăng k bước
  A.nc = 4; A.nr = 1; A.dx = r10(w); A.dy = r10(h); A.qd = r10(Math.max(w, h)); A.pc = null; A.P = null; A.pathId = null; A.qbase = null;
  const FIELD0 = { rect: 'nc', polar: 'pn', path: 'qn' };
  let field = FIELD0[A.mode], st = null, hot = null, done = false, aborted = false, pickBase = false;
  const remember = () => { const o = {}; for (const k of ['mode', 'even', 'pn', 'pa', 'prot', 'qn', 'qeven', 'qrot', 'inc']) o[k] = A[k]; LS.setItem('sadcu-arr', JSON.stringify(o)); };
  const maxN = () => Math.max(1, Math.min(ARR_MAX, Math.floor(ARR_ENTS / ents.length)));
  const capN = (n, k) => { const m = k ? Math.floor(maxN() / k) : maxN(); if (n > m) { toast(`Nhiều quá, tối đa ${m} bản`); return Math.max(1, m); } return n; };
  const fullCircle = () => Math.abs(A.pa) >= 359.999;
  const pStep = () => (fullCircle() ? Math.sign(A.pa) * 360 / A.pn : A.pn > 1 ? A.pa / (A.pn - 1) : 0) * Math.PI / 180;
  const pathS = () => {
    if (!A.P) return []; const L = A.P.L, out = [];
    if (A.qeven) { const n = A.qn; for (let k = 0; k < n; k++) out.push(n < 2 ? 0 : A.P.closed ? k * L / n : k * L / (n - 1)); }
    else { const n = Math.min(maxN(), Math.floor(L / A.qd + 1e-9) + 1); for (let k = 0; k < n; k++) out.push(k * A.qd); }
    return out;
  };
  // mỗi bản là một chuỗi phép biến đổi; bản 0 của lưới, tròn là hình gốc (không đổi)
  const places = () => {
    const out = [];
    if (A.mode === 'rect') { for (let j = 0; j < A.nr; j++) for (let i = 0; i < A.nc; i++) out.push(i || j ? [['move', { d: [i * A.dx, j * A.dy] }]] : []); }
    else if (A.mode === 'polar') { if (!A.pc) return out; const s = pStep(); for (let k = 0; k < A.pn; k++) { const t = k * s; out.push(!k ? [] : A.prot ? [['rot', { c: A.pc, t }]] : [['move', { d: sub(rotP(ctr, A.pc, t), ctr) }]]); } }
    else if (A.P) { const b = A.qbase || ctr, a0 = A.P.at(0).t; for (const s of pathS()) { const q = A.P.at(s), ops = []; if (A.qrot && Math.abs(q.t - a0) > 1e-9) ops.push(['rot', { c: b, t: q.t - a0 }]); ops.push(['move', { d: sub(q.p, b) }]); out.push(ops); } }
    return out;
  };
  const xf = (e, ops) => ops.reduce((x, [k, o]) => G.transform(x, k, o), e);
  const setHide = () => { fade.clear(); if (A.mode === 'path' && A.P && !pickBase) for (const e of ents) fade.add(e.id); }; // theo đường: hình gốc mờ (sẽ dời lên đường); đang chọn Điểm gốc thì hiện rõ để bắt điểm trên hình
  const setMode = (m) => { A.mode = m; field = FIELD0[m]; pickBase = false; setHide(); remember(); refreshPrompt(); redraw(); };
  const commit = () => {
    if (done) return; done = true; fade.clear();
    const pl = places(); if (pl.length < 2 && !(A.mode === 'path' && pl.length)) { toast('Chưa có bản nào, lệnh Mảng không tạo gì'); return; }
    snapshot(); const gid = (Date.now() % 1e9) + Math.floor(Math.random() * 1e3), ids = [], chg = [];
    pl.forEach((ops, k) => {
      let ns = ents.map((e) => nb(ops.length ? xf(e, ops) : { ...e }, k));
      if (k && !(numOK && A.inc)) { const r = autoNo(ns); ns = r.out; chg.push(...r.chg); } // ký hiệu có số: mỗi bản lấy số kế tiếp chưa dùng
      ns.forEach((n, i) => { const e = ents[i]; n.gid = gid;
        if (k === 0) { replaceEnt(e, n); ids.push(e.id); } else { delete n.id; delete n.lk; addEnt(n); ids.push(n.id); }
      });
    });
    remember(); sel = new Set(ids); afterChange();
    keepNoToast(chg, `Mảng ${pl.length} bản, đã nhóm lại: chạm 1 bản là chọn cả mảng`);
  };
  const finish = () => { commit(); setTool('sel'); };
  // nút kéo trên hình: vuông = khoảng cách, tam giác = thêm bớt bản, tâm mảng tròn
  const grips = () => {
    const out = [];
    if (A.mode === 'rect') {
      if (A.nc > 1 && !A.even) out.push({ k: 'cs', p: [ctr[0] + A.dx, ctr[1]] });
      if (A.nr > 1 && !A.even) out.push({ k: 'rs', p: [ctr[0], ctr[1] + A.dy] });
      const sx = A.dx >= 0 ? 1 : -1, sy = A.dy >= 0 ? 1 : -1;
      out.push({ k: 'cn', p: [(sx > 0 ? bb[2] : bb[0]) + (A.nc - 1) * A.dx, ctr[1]], u: [sx, 0] });
      out.push({ k: 'rn', p: [ctr[0], (sy > 0 ? bb[3] : bb[1]) + (A.nr - 1) * A.dy], u: [0, sy] });
    } else if (A.mode === 'polar' && A.pc) {
      out.push({ k: 'pc', p: A.pc });
      if (A.pn > 1 && dist(ctr, A.pc) > 1e-6) { const t = (A.pn - 1) * pStep(), p = rotP(ctr, A.pc, t), r = sub(p, A.pc); out.push({ k: 'pa', p, u: norm(perp(r)), ccw: pStep() >= 0 }); }
    }
    return out;
  };
  const gripS = (g) => { const s = toS(g.p); if (!g.u) return s; const u = g.ccw === false ? mul(g.u, -1) : g.u; return [s[0] + u[0] * 14, s[1] - u[1] * 14]; };
  const hitG = (sp) => { const tol = tolPx() + 4; let best = null, bd = tol; for (const g of grips()) { const s = gripS(g), d = Math.hypot(s[0] - sp[0], s[1] - sp[1]); if (d < bd) { bd = d; best = g; } } return best; };
  const exact = (r) => !!(r.k && r.k !== 'trk' && r.k !== 'nea');
  const rnd = (v, r) => (exact(r) ? Math.round(v * 10) / 10 : Math.round(v / 5) * 5);
  const dragTo = (g, sp) => {
    const base = g.k === 'pc' ? null : g.k === 'pa' ? A.pc : ctr;
    const r = snapAt(sp, base); snapRes = r; const p = r.p;
    if (g.k === 'cs') { const v = rnd(p[0] - ctr[0], r); if (Math.abs(v) >= 1) A.dx = v; }
    else if (g.k === 'rs') { const v = rnd(p[1] - ctr[1], r); if (Math.abs(v) >= 1) A.dy = v; }
    else if (g.k === 'cn' || g.k === 'rn') {
      const i = g.k === 'cn' ? 0 : 1, nk = g.k === 'cn' ? 'nc' : 'nr', dk = i ? 'dy' : 'dx', lo = bb[i], hi = bb[i + 2], x = p[i];
      if (A.even) { // chia đều: giữ số bản, kéo đổi tổng dài
        const n = Math.max(2, A[nk]); A[nk] = n;
        let d = (x - hi) / (n - 1); if (d < 0) d = Math.min(-1, (x - lo) / (n - 1));
        A[dk] = rnd(d * (n - 1), r) / (n - 1) || A[dk];
      } else {
        const sp0 = Math.abs(A[dk]) || 1; let sgn = Math.sign(A[dk]) || 1;
        if (x > hi + sp0 / 2) sgn = 1; else if (x < lo - sp0 / 2) sgn = -1;
        const edge = sgn > 0 ? hi : lo, n = Math.max(1, Math.round((x - edge) / (sgn * sp0)) + 1);
        A[dk] = sgn * sp0; A[nk] = capN(n, i ? A.nc : A.nr);
      }
    } else if (g.k === 'pc') A.pc = p;
    else if (g.k === 'pa') {
      let a = G.normAng(ang(sub(p, A.pc)) - ang(sub(ctr, A.pc))) * 180 / Math.PI;
      if (!exact(r) && SET.rstep > 0) a = Math.round(a / SET.rstep) * SET.rstep;
      if (A.pa < 0 && a > 0) a -= 360; // đang rải ngược chiều kim đồng hồ thì giữ chiều đó
      A.pa = Math.abs(a) < 1 || Math.abs(a) > 359 ? (A.pa < 0 ? -360 : 360) : Math.round(a * 10) / 10;
    }
    refreshPrompt(); redraw();
  };
  let forced = false;
  const kpOff = () => { if (forced) { kpForce = false; forced = false; } };
  // chạm chip số: chọn ô cần gõ và bật bàn phím; chạm tiếp thì đổi sang ô kế (cột -> hàng); chạm lại ô cuối thì cất bàn phím
  const pickF = (ks) => {
    const l = Array.isArray(ks) ? ks : [ks], i = l.indexOf(field);
    if (kpForce && i >= 0 && i === l.length - 1 && l.length > 1 || kpForce && i >= 0 && l.length === 1) { kpOff(); kpBuf = ''; refreshPrompt(); return; }
    field = i >= 0 && kpForce ? l[i + 1] : l[0]; kpBuf = ''; kpHide = false; if (!kpForce) { kpForce = true; forced = true; } refreshPrompt();
  };
  const T = {
    btn: 'array', kpQuiet: () => true, dynQuiet: true, num: true, // Nam 14/12/2026: không tự bật ô nhập số, bàn phím (bấm chip số hay nút bàn phím ở thanh đáy)
     endKeys: true, ownDbl: true, grips: false,
    get base() { return A.mode === 'polar' ? A.pc : null; },
    kpLab: () => ({ nc: 'Số cột (hoặc 4,2)', nr: 'Số hàng', dx: A.even ? 'Dài tổng (mm)' : 'Cách cột ↔ (mm)', dy: A.even ? 'Cao tổng (mm)' : 'Cách hàng ↕ (mm)', pn: 'Số bản', pa: 'Góc rải (độ)', qn: 'Số bản', qd: 'Khoảng cách (mm)' })[field] || 'Nhập số',
    prompt: () => {
      // Nam chốt 14/12/2026: 1 hàng chip ngắn, nhãn tự giải thích; kiểu mảng khác và tuỳ chọn ít dùng gom vào "Thêm ▾"
      const M = (t, f, on) => ({ t, f, on, more: true });
      const kinds = [['rect', 'Lưới (hàng, cột)'], ['polar', 'Tròn (quanh tâm)'], ['path', 'Theo đường']].filter(([m]) => m !== A.mode).map(([m, t]) => M(t, () => setMode(m)));
      const cur = A.mode === 'rect' ? [] : [{ t: (A.mode === 'polar' ? 'Tròn' : 'Theo đường') + ' ✕', on: true, f: () => setMode('rect') }];
      const end = [{ t: 'Huỷ', f: () => { aborted = true; setTool('sel'); } }, finishBtn(finish)];
      const inc = numOK ? [M(A.inc ? `Tăng số ${sgn(CINC.step)}` : 'Tăng số', () => { A.inc = !A.inc; remember(); refreshPrompt(); redraw(); }, A.inc)] : [];
      const tog = (t, k) => ({ t, on: kpForce && (Array.isArray(k) ? k : [k]).includes(field), f: () => pickF(k) });
      if (A.mode === 'rect') {
        const L = (n, d, s) => fmtNum(Math.abs(d) * Math.max(0, n - 1) + s); // chia đều: tính từ mép bản đầu tới mép bản cuối
        return [`Mảng ${A.nc} × ${A.nr}. Kéo ■ đổi cách, ▲ thêm bớt`,
          [...cur, tog(`${A.nc} cột × ${A.nr} hàng`, ['nc', 'nr']), tog(A.even ? `Dài ${L(A.nc, A.dx, w)} × ${L(A.nr, A.dy, h)}` : `Cách ${fmtNum(A.dx)} × ${fmtNum(A.dy)}`, ['dx', 'dy']),
            { t: A.even ? 'Chia đều ✕' : 'Chia đều', on: A.even, more: !A.even, f: () => { A.even = !A.even; if (A.even && field === 'nc' && A.nc < 2) A.nc = 2; remember(); refreshPrompt(); redraw(); } }, ...kinds, ...inc, ...end]];
      }
      if (A.mode === 'polar') {
        if (!A.pc) return ['Mảng tròn: chạm tâm (bắt tâm bàn tròn, cột…)', [...cur, ...kinds, ...end]];
        return [`Mảng tròn ${A.pn} bản trong ${fmtNum(Math.abs(A.pa))}°: kéo ▲ đổi góc`,
          [...cur, tog(`${A.pn} bản`, 'pn'), tog(`Góc ${fmtNum(A.pa)}°`, 'pa'), { t: A.prot ? 'Xoay theo ✓' : 'Xoay theo', on: A.prot, more: true, f: () => { A.prot = !A.prot; remember(); refreshPrompt(); redraw(); } },
            M('Đảo chiều', () => { A.pa = -A.pa; refreshPrompt(); redraw(); }), M('Đổi tâm', () => { A.pc = null; refreshPrompt(); redraw(); }), ...kinds, ...inc, ...end]];
      }
      if (pickBase) return ['Chạm điểm gốc của hình (điểm này sẽ nằm trên đường)', [...cur, { t: 'Thôi', f: () => { pickBase = false; setHide(); refreshPrompt(); redraw(); } }, ...end]];
      if (!A.P) return ['Mảng theo đường: chạm line, polyline, arc hoặc circle làm đường rải', [...cur, ...kinds, ...end]];
      const n = pathS().length;
      return [`Rải ${n} bản dọc đường dài ${fmtNum(A.P.L)}`,
        [...cur, A.qeven ? tog(`${A.qn} bản`, 'qn') : tog(`Cách ${fmtNum(A.qd)}`, 'qd'), { t: A.qeven ? 'Chia đều ✕' : 'Chia đều', on: A.qeven, more: !A.qeven, f: () => { A.qeven = !A.qeven; field = A.qeven ? 'qn' : 'qd'; remember(); refreshPrompt(); redraw(); } },
          { t: A.qrot ? 'Xoay theo ✓' : 'Xoay theo', on: A.qrot, more: true, f: () => { A.qrot = !A.qrot; remember(); refreshPrompt(); redraw(); } },
          M('Điểm gốc', () => { pickBase = true; setHide(); refreshPrompt(); redraw(); }), M('Đổi đường', () => { A.P = null; A.pathId = null; setHide(); refreshPrompt(); redraw(); }), ...kinds, ...inc, ...end]];
    },
    down(sp) { const g = hitG(sp); st = g ? { k: 'grip', g, sp } : { k: 'tap', sp }; hot = g; redraw(); },
    move(sp, ev) {
      if (st && st.k === 'grip') { dragTo(st.g, sp); return; }
      if (st) { if (Math.hypot(sp[0] - st.sp[0], sp[1] - st.sp[1]) > (ev && ev.pointerType === 'touch' ? 9 : 5)) st.moved = true; return; }
      if (ev && ev.pointerType === 'touch') return;
      const g = hitG(sp); if (g !== hot && (!g || !hot || g.k !== hot.k)) { hot = g; redraw(); }
      if ((A.mode === 'polar' && !A.pc) || pickBase) { snapRes = snapAt(sp); redraw(); }
      else if (A.mode === 'path' && !A.P) { const e = hitEnt(sp); hover = e && TRIM_T.includes(e.t) && !sel.has(e.id) ? e : null; redraw(); }
      else if (snapRes) { snapRes = null; redraw(); }
    },
    up(sp) {
      const s = st; st = null; hot = null; snapRes = null; if (!s) return;
      if (s.k === 'grip') { redraw(); return; }
      if (s.moved) return;
      if (A.mode === 'polar' && !A.pc) { A.pc = snapAt(sp).p; field = 'pn'; }
      else if (pickBase) { A.qbase = snapAt(sp).p; pickBase = false; setHide(); }
      else if (A.mode === 'path' && !A.P) {
        const e = hitEnt(sp);
        if (!e) { toast('Chạm vào một nét làm đường rải'); return; }
        if (sel.has(e.id) || !TRIM_T.includes(e.t)) { toast('Đường rải phải là line, polyline, arc hoặc circle, không nằm trong hình đang chọn'); return; }
        A.P = arrPathOf(e); A.pathId = e.id; hover = null; if (!A.P) { toast('Nét này ngắn quá'); return; } setHide(); field = A.qeven ? 'qn' : 'qd';
      } else { finish(); return; } // chạm chỗ trống: chốt mảng, về lệnh chọn
      refreshPrompt(); redraw();
    },
    number(str) {
      const parts = splitNums(str);
      if (!parts.length || parts.some((v) => !isFinite(v))) return false;
      const int = (v) => Math.round(v);
      if (A.mode === 'rect') {
        if (parts.length === 2) {
          if (field === 'nc' || field === 'nr') { if (!(parts[0] >= 1 && parts[1] >= 1)) return false; A.nc = capN(int(parts[0])); A.nr = capN(int(parts[1]), A.nc); }
          else { if (!parts[0] || !parts[1]) return false; A.even = false; A.dx = parts[0]; A.dy = parts[1]; }
        } else {
          const v = parts[0];
          if (field === 'nc' || field === 'nr') {
            if (!(v >= 1)) return false; const k = field, dk = k === 'nc' ? 'dx' : 'dy', Lold = A[dk] * (A[k] - 1);
            A[k] = capN(int(v), k === 'nc' ? A.nr : A.nc); if (A.even && A[k] > 1 && Lold) A[dk] = Lold / (A[k] - 1); // chia đều: giữ tổng dài
          } else {
            if (!v) return false;
            let k = field; if (kpDir) k = kpDir[0] ? 'dx' : 'dy';
            const sg = kpDir ? (kpDir[0] || kpDir[1]) * Math.sign(v) : Math.sign(v) * (Math.sign(A[k]) || 1), a = Math.abs(v);
            const n = k === 'dx' ? A.nc : A.nr;
            const sz = k === 'dx' ? w : h;
            if (A.even && n > 1 && !kpDir) { if (a <= sz) return false; A[k] = sg * (a - sz) / (n - 1); } else A[k] = sg * a; // chia đều: gõ tổng dài từ mép đầu tới mép cuối
            if (kpDir && n < 2) { if (k === 'dx') A.nc = 2; else A.nr = 2; }
          }
        }
      } else if (A.mode === 'polar') {
        if (!A.pc) { const v = parseVec(str); if (!v || !v.abs) return false; A.pc = v.abs; field = 'pn'; refreshPrompt(); redraw(); return true; }
        if (parts.length === 2) { if (!(parts[0] >= 2) || !parts[1]) return false; A.pn = capN(int(parts[0])); A.pa = Math.max(-360, Math.min(360, parts[1])); }
        else if (field === 'pn') { if (!(parts[0] >= 2)) return false; A.pn = capN(int(parts[0])); }
        else { if (!parts[0]) return false; A.pa = Math.max(-360, Math.min(360, parts[0])); }
      } else {
        if (!A.P || parts.length !== 1) return false; const v = parts[0];
        if (field === 'qd') { if (!(v > 0)) return false; A.qd = v; A.qeven = false; }
        else { if (!(v >= 1)) return false; A.qn = capN(int(v)); A.qeven = true; }
      }
      remember(); kpOff(); refreshPrompt(); redraw(); return true;
    },
    finish,
    undoStep() {
      if (pickBase) { pickBase = false; setHide(); }
      else if (A.mode === 'path' && A.P) { A.P = null; A.pathId = null; setHide(); }
      else if (A.mode === 'polar' && A.pc) A.pc = null;
      else { aborted = true; setTool('sel'); return true; }
      refreshPrompt(); return true;
    },
    cancelPress() { st = null; redraw(); },
    cancel() { st = null; }, // Esc, Space, chuột phải: về lệnh chọn, end() sẽ chốt mảng
    end() { kpOff(); if (!done && !aborted) commit(); fade.clear(); hover = null; },
    draw(c, V) {
      if (A.mode === 'path' && A.pathId) { const pe = byId(A.pathId); if (pe) drawEnt(c, V, pe, { color: C_GUIDE(), extra: 1.5 }); }
      if (A.mode === 'polar' && A.pc) { const s = toS(A.pc); c.save(); c.strokeStyle = C_GUIDE(); c.lineWidth = 1.2; c.beginPath(); c.moveTo(s[0] - 9, s[1]); c.lineTo(s[0] + 9, s[1]); c.moveTo(s[0], s[1] - 9); c.lineTo(s[0], s[1] + 9); c.stroke(); c.setLineDash([4, 4]); const r = dist(ctr, A.pc) * view.z; if (r > 2) { c.beginPath(); c.arc(s[0], s[1], r, 0, G.TAU); c.stroke(); } c.restore(); }
      const pl = places();
      const fl = []; pl.forEach((ops, k) => { if (!ops.length && !(k && A.inc)) return; for (const e of ents) fl.push([nb(xf(e, ops), k), k]); });
      const cps = fl.filter((x) => x[1]), an = numOK && A.inc ? null : autoNo(cps.map((x) => x[0])).out; // xem trước số tự đánh (bản gốc giữ số)
      if (an) cps.forEach((x, i) => { x[0] = an[i]; });
      for (const [e, k] of fl) drawEnt(c, V, e, { color: k === 0 ? C_SEL() : C_PRE() });
      if (A.mode === 'path' && A.qbase) { const s = toS(A.qbase); c.save(); c.fillStyle = C_GUIDE(); c.beginPath(); c.arc(s[0], s[1], 4, 0, G.TAU); c.fill(); c.restore(); }
      const big = lastPT === 'touch' ? 7 : 5.5;
      for (const g of grips()) {
        const s = gripS(g); const on = (hot && hot.k === g.k) || (st && st.g && st.g.k === g.k);
        c.save(); c.lineWidth = 1.5; c.strokeStyle = '#fff'; c.fillStyle = on ? '#ef4444' : g.u ? '#F44BCC' : '#3b82f6'; c.beginPath();
        if (g.u) { const u0 = g.ccw === false ? mul(g.u, -1) : g.u, u = [u0[0], -u0[1]], n = [-u[1], u[0]], r = big + 3; c.moveTo(s[0] + u[0] * r, s[1] + u[1] * r); c.lineTo(s[0] - u[0] * r * 0.6 + n[0] * r, s[1] - u[1] * r * 0.6 + n[1] * r); c.lineTo(s[0] - u[0] * r * 0.6 - n[0] * r, s[1] - u[1] * r * 0.6 - n[1] * r); c.closePath(); }
        else c.rect(s[0] - big, s[1] - big, big * 2, big * 2);
        c.fill(); c.stroke(); c.restore();
      }
      if (st && st.g) { const s = toS(st.g.p); label(c, s[0] + 46, s[1] - 30, A.mode === 'polar' ? `${A.pn} bản · ${fmtNum(A.pa)}°` : `${A.nc} cột × ${A.nr} hàng · cách ${fmtNum(A.dx)} × ${fmtNum(A.dy)}`); }
    },
  };
  setHide();
  return T;
}

// ---------- offset ----------
// Offset ở lại lệnh như AutoCAD: offset xong chạm nét khác là offset tiếp cùng khoảng; chip "Hai phía" ra cả hai bên một lần
let OFFD = 0; // khoảng offset dùng lần trước (nhớ trong phiên)
let OFF2 = (() => { try { return localStorage.getItem('sadcu-off2') === '1'; } catch { return false; } })();
let OFFM = (() => { try { return localStorage.getItem('sadcu-offm') === '1'; } catch { return false; } })(); // chip "Chọn nhiều" (nhớ lần trước)
const OFF_T = ['line', 'pl', 'rect', 'circle', 'arc'];
// điểm sát nét ở phía bên kia so với `side` (lấy giữa đoạn gần nhất, lệch một chút theo pháp tuyến)
function offOpp(e, side) {
  const segs = G.segsOf(e); if (!segs.length) return null;
  let s = segs[0], bd = Infinity; for (const g of segs) { const d = G.distSeg(side, g); if (d < bd) { bd = d; s = g; } }
  const eps = 0.5;
  if (s.k === 'L') { const nv = perp(norm(sub(s.b, s.a))), m = mid(s.a, s.b), sg = Math.sign(dot(sub(side, m), nv)) || 1; return sub(m, mul(nv, sg * eps)); }
  const out = dist(side, s.c) > s.r;
  const t = s.k === 'C' ? ang(sub(side, s.c)) : s.a0 + G.normAng(s.ccw ? s.a1 - s.a0 : s.a0 - s.a1) / 2 * (s.ccw ? 1 : -1);
  return add(s.c, mul(dir(t), s.r + (out ? -eps : eps)));
}
function offsetTool() {
  let ents = selEnts().filter((e) => OFF_T.includes(e.t));
  if (sel.size && !ents.length) { toast('Offset dùng cho line, polyline, rectang, circle, arc'); return null; }
  let fixed = OFFD || null, cur = null, free = true, forceCur = null, sk = null; // luôn bắt đầu kéo tự do
  let hov = null, n = 0, last = []; // nét đang rê tới (khi chờ chọn nét), số lần đã offset, các nét vừa tạo
  // bắt điểm (đầu mút, trung điểm, giao…) thì lấy đúng khoảng tới điểm đó, không làm tròn
  const exact = () => !!(sk && sk !== 'trk' && sk !== 'grid');
  const dNow = () => { if (!free && fixed) return fixed; if (!cur || !ents.length) return 0; let d = Math.min(...src().map((e) => G.distEntity(cur, e))); if (exact() && d >= 0.5) return Math.round(d * 10) / 10; return Math.max(5, Math.round(d / 5) * 5); /* bước 5 ly */ };
  // hình kín (pl / rect): chạm vào cạnh để chỉ offset các cạnh đó (vd nét ốp gạch, chân tường)
  // chọn nhiều (chip "Chọn nhiều", hoặc giữ Ctrl / Shift khi bấm): gom nét, cạnh của nhiều hình; cạnh, nét liền nhau nối thành một polyline nên offset ra góc gọn như AutoCAD
  const pk = new Map(); // id hình kín → các cạnh đã chọn
  const geo = new Map(); const geoOf = (e) => { let g = geo.get(e.id); if (!g) { g = { P: G.shapeOf(e).pts, S: info(e).segs }; geo.set(e.id, g); } return g; };
  const nPick = () => { let k = 0; for (const s of pk.values()) k += s.size; return k; };
  const isEdgeE = (e) => !!e && (e.t === 'rect' || (e.t === 'pl' && e.cl));
  const isWallS = (e) => isEdgeE(e) && isWallE(e);
  const setSrc = (list) => { ents = list; pk.clear(); cur = null; sel = new Set(ents.map((e) => e.id)); };
  setSrc(ents);
  const edgeAt = (e, w) => { if (!isEdgeE(e)) return -1; const tol = dist(toW([0, 0]), toW([14, 0])); let bi = -1, bd = tol; geoOf(e).S.forEach((g, i) => { if (g.tw) return; const d = G.distSeg(w, g); if (d < bd) { bd = d; bi = i; } }); return bi; };
  const addEdge = (e, i) => { let s = pk.get(e.id); if (!s) pk.set(e.id, s = new Set()); s.add(i); };
  // bật, tắt một cạnh; hình kín hết cạnh mà đang chọn nhiều thì bỏ luôn hình đó (khỏi offset cả hình ngoài ý muốn)
  const togEdge = (e, i) => {
    const s = pk.get(e.id); if (s && s.has(i)) { s.delete(i); if (!s.size) { pk.delete(e.id); if (ents.length > 1) ents = ents.filter((x) => x !== e); } }
    else { addEdge(e, i); if (!ents.includes(e)) ents = [...ents, e]; }
  };
  // chọn nhiều: chạm nét là thêm (chạm lại là bỏ); hình kín thì thêm cạnh đang chạm
  const togPick = (e, w) => {
    const i = edgeAt(e, w);
    if (i >= 0) togEdge(e, i);
    else if (isWallS(e)) { toast('Chạm đúng cạnh tường cần ốp, len'); return; }
    else if (ents.includes(e)) { ents = ents.filter((x) => x !== e); pk.delete(e.id); }
    else ents = [...ents, e];
    sel = new Set(ents.map((x) => x.id)); cur = null; hov = null; refreshPrompt(); redraw();
  };
  // tường: offset cả khối không có nghĩa, nên phải chọn cạnh trước (chạm cạnh, hoặc kéo khung: trái sang phải bao kín, phải sang trái chạm là lấy) để ra nét ốp, len
  const wallE = () => ents.length > 0 && ents.every((e) => isWallS(e) && !pk.has(e.id));
  let st = null, box = null;
  const segPts = (g) => g.k === 'A' ? Array.from({ length: 13 }, (_, k) => { const sw = g.ccw ? G.normAng(g.a1 - g.a0) : -G.normAng(g.a0 - g.a1), t = g.a0 + sw * k / 12; return [g.c[0] + g.r * Math.cos(t), g.c[1] + g.r * Math.sin(t)]; }) : Array.from({ length: 25 }, (_, k) => [g.a[0] + (g.b[0] - g.a[0]) * k / 24, g.a[1] + (g.b[1] - g.a[1]) * k / 24]);
  const boxPick = (s1, s2) => {
    const a = toW(s1), b = toW(s2), cross = s2[0] < s1[0], x0 = Math.min(a[0], b[0]), x1 = Math.max(a[0], b[0]), y0 = Math.min(a[1], b[1]), y1 = Math.max(a[1], b[1]);
    const inB = (q) => q[0] >= x0 && q[0] <= x1 && q[1] >= y0 && q[1] <= y1; let k = 0;
    for (const e of ents) if (isEdgeE(e)) geoOf(e).S.forEach((g, i) => { if (g.tw) return; const ps = segPts(g); if (cross ? ps.some(inB) : ps.every(inB)) { addEdge(e, i); k++; } });
    if (!k) toast(cross ? 'Khung chưa chạm cạnh nào' : 'Khung chưa bao kín cạnh nào (kéo phải sang trái là chạm tới đâu lấy tới đó)');
  };
  // nối các mảnh (cạnh, line, polyline hở) chạm đầu nhau thành polyline; mảnh đứng riêng là nét gốc thì giữ nguyên nét gốc
  const V3 = (p) => [p[0], p[1], p[2] || 0];
  const near0 = (a, b) => Math.abs(a[0] - b[0]) < 0.5 && Math.abs(a[1] - b[1]) < 0.5;
  const rev = (v) => v.map((_, k) => { const p = v[v.length - 1 - k], q = v[v.length - 2 - k]; return [p[0], p[1], q ? -(q[2] || 0) : 0]; });
  const chainPcs = (pcs) => { // → chuỗi { v, cl, e (nét gốc khi đứng riêng), own (các hình chứa cạnh), L, lt }
    const res = [], left = pcs.slice();
    while (left.length) {
      const f = left.shift(); let v = f.v.map((p) => p.slice()), k = 1; const own = new Set(f.own || []);
      for (let grew = true; grew;) {
        grew = false; if (v.length > 3 && near0(v[0], v[v.length - 1])) break; // đã khép kín
        for (let j = 0; j < left.length; j++) {
          const w = left[j].v, a = v[0], z = v[v.length - 1];
          if (near0(z, w[0])) v = v.slice(0, -1).concat(w.map((p) => p.slice()));
          else if (near0(z, w[w.length - 1])) v = v.slice(0, -1).concat(rev(w));
          else if (near0(a, w[w.length - 1])) v = w.slice(0, -1).map((p) => p.slice()).concat(v);
          else if (near0(a, w[0])) v = rev(w).slice(0, -1).concat(v);
          else continue;
          for (const o of left[j].own || []) own.add(o); left.splice(j, 1); k++; grew = true; break;
        }
      }
      let cl = false; if (k > 1 || !f.e) { if (v.length > 3 && near0(v[0], v[v.length - 1])) { v.pop(); cl = true; } else v[v.length - 1][2] = 0; }
      res.push({ v, cl, e: k === 1 ? f.e : null, own, L: f.L, lt: f.lt });
    }
    return res;
  };
  // tường vẽ rời nhau (chữ T, chữ L): đầu cạnh này nằm giữa cạnh kia thì cắt phần cạnh kia lấn vào tường này, rồi nối lại cho góc gọn
  const tJoin = (cs) => {
    let hit = false;
    for (const A of cs) for (const B of cs) {
      if (A === B || A.cl || B.cl || !B.own.size) continue;
      for (const endA of [0, 1]) for (const z of [B.v[0], B.v[B.v.length - 1]]) {
        const m = A.v.length, p = endA ? A.v[m - 1] : A.v[0], q = endA ? A.v[m - 2] : A.v[1], bq = endA ? q[2] : p[2];
        if (bq || near0(z, p) || near0(z, q)) continue;
        const u = sub(q, p), L2 = dot(u, u); if (!L2) continue; const t = dot(sub(z, p), u) / L2; if (t <= 0 || t >= 1) continue;
        if (dist(z, add(p, mul(u, t))) > 0.5) continue;
        const md = mid(p, z); if (![...B.own].some((o) => G.distEntity(md, o) < 0.5 || G.pointInPoly(md, geoOf(o).P))) continue; // phần thừa không nằm trong tường kia thì thôi
        const nz = [z[0], z[1], endA ? 0 : p[2] || 0]; if (endA) A.v[m - 1] = nz; else A.v[0] = nz; A.e = null; hit = true;
      }
    }
    return hit ? chainPcs(cs.map((c) => ({ v: c.v, e: c.e, own: c.own, L: c.L, lt: c.lt }))) : cs;
  };
  const mkChains = (pcs) => tJoin(chainPcs(pcs)).map((c) => c.e || { t: 'pl', v: c.v, cl: c.cl, L: c.L || 'NET-MANH', ...(c.lt ? { lt: c.lt } : {}) });
  const src = () => {
    if (!nPick() && ents.length < 2) return ents;
    const out = [], pcs = [];
    for (const e of ents) {
      const s = pk.get(e.id);
      if (s) { const { P } = geoOf(e), n = P.length; for (const i of [...s].sort((x, y) => x - y)) pcs.push({ v: [V3(P[i]), [P[(i + 1) % n][0], P[(i + 1) % n][1], 0]], own: [e] }); }
      else if (isWallS(e)) continue; // tường chưa chọn cạnh: không offset cả khối
      else if (e.t === 'line') pcs.push({ v: [[e.a[0], e.a[1], 0], [e.b[0], e.b[1], 0]], e, L: e.L, lt: e.lt });
      else if (e.t === 'pl' && !e.cl && !e.v.some((p) => p[3])) pcs.push({ v: e.v.map(V3), e, L: e.L, lt: e.lt });
      else out.push(e);
    }
    return out.concat(mkChains(pcs));
  };
  // hai phía: mỗi nét offset ra phía con trỏ và phía đối diện
  const make = (d, list = src(), c = cur) => list.flatMap((e) => OFF2 ? [G.offsetEntity(e, d, c), G.offsetEntity(e, d, offOpp(e, c) || c)] : [G.offsetEntity(e, d, c)]).filter(Boolean);
  const closed = () => !nPick() && ents.length && ents.every((e) => e.t === 'rect' || e.t === 'circle' || (e.t === 'pl' && e.cl));
  const run = (d, list, c) => { // tạo nét, rồi ở lại lệnh chờ chạm nét tiếp
    const out = make(d, list, c); if (!out.length) { toast('Offset quá lớn, hình bị triệt tiêu'); return false; }
    snapshot(); last = out.map((o) => { delete o.id; return addEnt(o, null).id; }); afterChange();
    fixed = OFFD = d; free = false; n++; hov = null; setSrc([]); sel = new Set(last); refreshPrompt(); redraw(); return true;
  };
  // iPad: gõ số xong bấm Ra ngoài / Vào trong, khỏi chạm chọn phía
  const side = (out) => { const bb = selBB(ents); forceCur = out ? [bb[2] + (bb[2] - bb[0]) + 1000, bb[3] + (bb[3] - bb[1]) + 1000] : [(bb[0] + bb[2]) / 2, (bb[1] + bb[3]) / 2]; T.up([0, 0]); };
  const both = () => { OFF2 = !OFF2; try { localStorage.setItem('sadcu-off2', OFF2 ? '1' : '0'); } catch {} refreshPrompt(); redraw(); };
  const multi = () => { OFFM = !OFFM; try { localStorage.setItem('sadcu-offm', OFFM ? '1' : '0'); } catch {} hov = null; refreshPrompt(); redraw(); };
  const adding = (ev) => OFFM || !!(ev && (ev.ctrlKey || ev.metaKey || ev.shiftKey)); // giữ Ctrl (Shift, Cmd) khi bấm là chọn thêm
  // hai phía + đã có khoảng: phía nào cũng như nhau, nên khỏi chạm chọn phía
  const FAR = [1.234e9, 1.567e9]; // điểm rất xa, không nằm trên nét nào: offOpp() lấy phía kia
  const go2 = () => { if (ents.length && fixed && !wallE()) run(fixed, src(), FAR); };
  const pickable = (e) => e && OFF_T.includes(e.t);
  let hovW = null; // chỗ con trỏ khi rê lên nét (để tô đúng cạnh sắp chọn)
  const T = {
    btn: 'sel', num: true, grips: false, endKeys: true, ownDbl: true, kpLab: () => 'Khoảng offset', dynVal: () => { const d = ents.length && !wallE() ? dNow() : 0; return d > 0 ? fmtNum(d) : ''; }, kpQuiet: () => !ents.length || n > 0 || wallE() || OFFM, // đã có khoảng, hoặc đang chọn nhiều thì khỏi bật bàn phím che bản vẽ
    prompt: () => {
      const two = OFF2 ? ' hai phía' : '', np = nPick(), nw = ents.filter((e) => !pk.has(e.id) && !isWallS(e)).length;
      const got = [np && `${np} cạnh`, nw && (np || ents.length > 1) && `${nw} nét`].filter(Boolean).join(', ');
      const ctrl = lastPT === 'mouse' && !OFFM && np + nw < 2 ? ' (giữ Ctrl chạm là chọn thêm)' : ''; // máy tính: nhắc Ctrl tới khi đã chọn 2 món
      let t;
      if (!ents.length) t = OFFM ? (n ? `Đã offset ${n} lần. Chọn nhiều: chạm các nét, cạnh tiếp theo; chạm chỗ trống, chuột phải, Space là xong` : `Offset${two}, chọn nhiều: chạm các nét, cạnh cần offset (chạm lại là bỏ)`) : n ? `Đã offset ${n} lần. Chạm nét khác để offset${two} tiếp ${fmtNum(fixed)}; chạm chỗ trống, chuột phải, Space, Esc là xong` : `Offset${two}: chạm nét cần offset${ctrl}`;
      else if (wallE()) t = `Nét ốp, len${two}: chạm cạnh tường${ctrl}, hoặc kéo khung chọn cạnh (trái sang phải bao kín, phải sang trái chạm)`;
      else if (OFFM) t = `Đã chọn ${got || ents.length + ' nét'}. Chạm thêm nét, cạnh (chạm lại là bỏ); ` + (free ? `chạm chỗ trống ra phía cần offset${two}, hoặc gõ số rồi ↵` : `chạm chỗ trống ra phía cần offset${two} ${fmtNum(fixed)}`);
      else t = (ents.length === 1 && isEdgeE(ents[0]) && !np ? `Chạm cạnh để chỉ offset cạnh đó${ctrl}. ` : got ? `Đã chọn ${got}${ctrl}. ` : '') + (free ? `Kéo tay hoặc chạm bắt điểm (đầu mút, trung điểm…) ra phía cần offset${two}, hoặc gõ số rồi ↵` : OFF2 ? `Offset hai phía ${fmtNum(fixed)}: chạm bất kỳ hoặc bấm Offset 2 phía` : closed() ? `Offset ${fmtNum(fixed)}: chạm phía cần offset, hoặc chọn` : `Offset ${fmtNum(fixed)}: chạm vào phía cần offset`);
      const chips = [...(fixed ? [{ t: `${fmtNum(fixed)}`, on: !free, f: () => { free = false; refreshPrompt(); redraw(); } }] : []), { t: 'Kéo tự do', on: free, f: () => { free = true; refreshPrompt(); redraw(); } },
        { t: 'Hai phía', on: OFF2, f: both }, { t: 'Chọn nhiều', on: OFFM, f: multi }];
      if (ents.length && !free && fixed && !wallE()) { if (OFF2) chips.push({ t: 'Offset 2 phía', go: true, f: go2 }); else if (closed()) chips.push({ t: 'Ra ngoài', go: true, f: () => side(true) }, { t: 'Vào trong', go: true, f: () => side(false) }); }
      if (np || ents.length > 1) chips.push({ t: 'Bỏ chọn', f: () => { setSrc(ents.length === 1 ? ents : []); refreshPrompt(); redraw(); } });
      if (n) chips.push(finishBtn(() => setTool('sel')));
      return [t, chips];
    },
    down(sp, ev) { st = wallE() && !(ev && adding(ev) && hitEnt(sp)) ? { sp } : null; box = null; },
    move(sp, ev) {
      if (st) { if (box || Math.hypot(sp[0] - st.sp[0], sp[1] - st.sp[1]) > (ev && ev.pointerType === 'touch' ? 9 : 5)) { box = { a: st.sp, b: sp }; cur = null; redraw(); } return; }
      const touch = ev && ev.pointerType === 'touch';
      if (!ents.length || (adding(ev) && !touch)) { // rê lên nét: tô cam nét, cạnh sắp chọn
        const h = touch ? null : hitEnt(sp); hov = pickable(h) ? h : null; hovW = toW(sp);
        if (hov || !ents.length) { cur = null; redraw(); return; }
      } else hov = null;
      if (wallE()) { cur = null; redraw(); return; } // chưa chọn cạnh: chưa xem trước offset cả khối tường
      if (free) { snapRes = snapAt(sp, null); cur = snapRes.p; sk = snapRes.k; } else { cur = toW(sp); snapRes = null; sk = null; } redraw();
    },
    up(sp, ev) {
      { const b = box; st = null; box = null; if (b) { boxPick(b.a, sp); refreshPrompt(); redraw(); return; } }
      if (!forceCur && adding(ev)) { // chọn nhiều: chạm nét, cạnh là thêm; chạm chỗ trống là chọn phía offset
        const e = hitEnt(sp);
        if (pickable(e)) { togPick(e, toW(sp)); return; }
        if (e) { toast('Offset dùng cho line, polyline, rectang, circle, arc'); return; }
        if (!ents.length) { setTool('sel'); return; }
      }
      if (!ents.length) { // chờ chọn nét: chạm nét là lấy nét đó, chạm chỗ trống là xong
        const e = hitEnt(sp);
        if (!e) { setTool('sel'); return; }
        if (!pickable(e)) { toast('Offset dùng cho line, polyline, rectang, circle, arc'); return; }
        setSrc([e]); hov = null;
        if (isWallS(e)) { const i = edgeAt(e, toW(sp)); if (i >= 0) addEdge(e, i); refreshPrompt(); redraw(); return; } // tường: chạm trúng cạnh là lấy luôn cạnh đó
        if (OFF2 && !free && fixed) { run(fixed, [e], FAR); return; } // hai phía: chạm nét là xong luôn
        T.move(sp); refreshPrompt(); return;
      }
      if (!forceCur) { const w = toW(sp); for (const e of ents) { const i = edgeAt(e, w); if (i >= 0) { togEdge(e, i); sel = new Set(ents.map((x) => x.id)); cur = null; refreshPrompt(); redraw(); return; } } }
      if (wallE()) { toast('Chạm cạnh tường cần ốp, len, hoặc kéo khung chọn cạnh'); return; }
      if (forceCur) { cur = forceCur; sk = null; } else if (free) { const r = snapAt(sp, null); cur = r.p; sk = r.k; } else { cur = toW(sp); sk = null; } forceCur = null; const d = dNow(); if (!(d > 0)) return;
      run(d, src(), cur);
    },
    number(str) { const v = Number(str); if (!(v > 0)) return false; fixed = OFFD = v; free = false; if (OFF2 && ents.length) go2(); refreshPrompt(); redraw(); return true; },
    cancel() {},
    end() { if (n) sel = new Set(last.filter((id) => byId(id))); },
    draw(c, V) {
      const OR = '#f59e0b';
      const edge = (e, i, lw) => { const { P, S } = geoOf(e), g = S[i]; drawEnt(c, V, g.k === 'A' ? { t: 'pl', v: [V3(P[i]), [P[(i + 1) % P.length][0], P[(i + 1) % P.length][1]]], cl: false } : { t: 'line', a: g.a, b: g.b }, { color: OR, lwpx: lw }); };
      for (const [id, s] of pk) { const e = byId(id); if (e) for (const i of s) edge(e, i, 4); }
      if (ents.length > 1 || OFFM) for (const e of ents) if (!pk.has(e.id) && !isWallS(e)) drawEnt(c, V, e, { color: OR, lwpx: 3 });
      if (hov) { const i = hovW ? edgeAt(hov, hovW) : -1; if (i >= 0) edge(hov, i, 3); else if (!isWallS(hov)) drawEnt(c, V, hov, { color: OR, lwpx: 3 }); }
      if (!ents.length) {
        if (hov && OFF2 && fixed && !free && !OFFM && !isWallS(hov)) for (const o of make(fixed, [hov], FAR)) drawEnt(c, V, o, { color: C_PRE() }); // hai phía: chạm là ra luôn, xem trước
        return;
      }
      if (box) { const cr = box.b[0] < box.a[0]; c.save(); c.fillStyle = cr ? 'rgba(34,197,94,.10)' : 'rgba(59,130,246,.10)'; c.strokeStyle = cr ? '#22c55e' : '#3b82f6'; c.lineWidth = 1.2; if (cr) c.setLineDash([6, 4]); c.beginPath(); c.rect(box.a[0], box.a[1], box.b[0] - box.a[0], box.b[1] - box.a[1]); c.fill(); c.stroke(); c.restore(); }
      if (!cur || wallE()) return; const d = dNow(); if (!(d > 0)) return;
      for (const o of make(d)) drawEnt(c, V, o, { color: C_PRE() });
      const s = toS(cur); label(c, s[0] + 40, s[1] - 28, `Offset${OFF2 ? ' 2 phía' : ''} ${fmtNum(d)}`);
    },
  };
  return T;
}

// ---------- bo góc / vát góc: một góc, nhiều góc, hoặc cả hình ----------
function filletTool({ e, i, is }) {
  const id = e.id;
  const picked = is ? [...is] : (i >= 0 ? [i] : []);
  let all = e.t === 'pl' && !picked.length;
  const tg = (o) => o.t === 'rect' ? [0, 1, 2, 3] : (all ? allCorners(o) : picked);
  const curVal = () => { const o = byId(id); if (!o || FILMODE !== 'bo') return null; if (o.t === 'rect') return o.r || 0; const t = tg(o); const r = t.length ? (o.v[t[0]][3] || 0) : null; return t.every((j) => (o.v[j][3] || 0) === r) ? r : null; };
  const apply = (a, b) => {
    const o = byId(id); if (!o) return;
    let res;
    if (FILMODE === 'bo') res = o.t === 'rect' ? { n: { ...structuredClone(o), r: a }, skip: 0, cnt: 4 } : filletPl(o, tg(o), a);
    else if (!(a > 0) && !(b > 0)) res = o.t === 'rect' ? { n: { ...structuredClone(o), r: 0 }, skip: 0, cnt: 4 } : filletPl(o, tg(o), 0);
    else res = chamferPl(o.t === 'rect' ? rectToPl(o) : o, tg(o), a, b ?? a);
    if (!res.cnt) { toast('Không có góc nào bo, vát được (góc nằm giữa 2 nét thẳng)'); return; }
    snapshot(); replaceEnt(o, res.n); plPick = null; afterChange(); sel = new Set([id]); setTool('sel');
    const msg = [FILMODE === 'bo' ? (a ? `Đã bo ${res.cnt} góc R ${fmtNum(a)}` : `Đã trả ${res.cnt} góc về góc vuông`) : (a || b ? `Đã vát ${res.cnt} góc ${fmtNum(a)}${b != null && b !== a ? ' × ' + fmtNum(b) : ''}` : `Đã trả ${res.cnt} góc về góc vuông`)];
    if (res.skip) msg.push(`bỏ qua ${res.skip} góc dính cung`); if (res.clip) msg.push('cạnh ngắn nên vát co lại');
    toast(msg.join(', '));
  };
  const toRectPick = () => { // rectang: đổi thành polyline để chọn từng góc
    const o = byId(id); if (!o || o.t !== 'rect') return; snapshot(); const n = replaceEnt(o, rectToPl(o)); afterChange(); sel = new Set([n.id]); plPick = null; setTool('sel'); toast('Đã đổi rectang thành polyline: chạm các góc cần bo, vát rồi chạm nút hồng');
  };
  const T = {
    btn: 'sel', num: true, grips: true, kpLab: () => FILMODE === 'bo' ? 'Bo góc R' : 'Vát (50 hoặc 50,30)',
    prompt: () => {
      const o = byId(id); if (!o) return ['', []];
      const nC = tg(o).length;
      const where = o.t === 'rect' ? '4 góc rectang' : all ? `cả hình (${nC} góc)` : nC === 1 ? 'góc này' : `${nC} góc đã chọn`;
      const txt = FILMODE === 'bo' ? `Bo ${where}: gõ R hoặc chọn nhanh` : `Vát ${where}: gõ 50, hoặc 50,30 nếu 2 cạnh vát khác nhau`;
      const cv0 = curVal();
      const chips = [{ t: 'Bo góc', on: FILMODE === 'bo', f: () => setFilMode('bo') }, { t: 'Vát', on: FILMODE === 'vat', f: () => setFilMode('vat') }];
      if (o.t === 'pl') { if (picked.length) chips.push({ t: `Góc đã chọn (${picked.length})`, on: !all, f: () => { all = false; refreshPrompt(); redraw(); } }); chips.push({ t: 'Cả hình', on: all, f: () => { all = true; refreshPrompt(); redraw(); } }); }
      else chips.push({ t: 'Từng góc', f: toRectPick });
      for (const v of FIL_STEPS) chips.push({ t: v ? (FILMODE === 'bo' ? 'R' : 'Vát ') + v : 'Vuông', on: cv0 === v, f: () => apply(v) });
      return [txt, chips];
    },
    down() {}, move() {}, up() { setTool('sel'); },
    number(str) {
      const q = splitNums(str);
      if (!q.length || q.some((x) => !(x >= 0))) return false;
      if (FILMODE === 'bo') apply(q[0]); else apply(q[0], q.length > 1 ? q[1] : q[0]); return true;
    },
    cancel() { setTool('sel'); },
    draw(c, V) {
      const o = byId(id); if (!o) return;
      const pts = o.t === 'rect' ? G.rectCorners(o) : tg(o).map((j) => o.v[j]);
      c.save(); c.strokeStyle = '#F44BCC'; c.lineWidth = 2;
      for (const q of pts) { const p = toS(q); c.beginPath(); c.arc(p[0], p[1], 14, 0, G.TAU); c.stroke(); }
      c.restore();
    },
  };
  return T;
}



// TIM CỘT, TIM TƯỜNG (Nam chốt 14/12/2026): các toạ độ x, y của tim cột và tim tường thẳng ngang dọc, để dời trục, copy trục tự nhảy vào
const timMemo = new WeakMap();
function timOf(e) {
  let r = timMemo.get(e); if (r) return r; r = { x: [], y: [] };
  if (isCol(e) && e.t !== 'blk') { const c = colCenter(e); r.x.push(c[0]); r.y.push(c[1]); }
  else if (isClosedEnt(e) && !e.ho && e.t !== 'blk' && e.t !== 'circle' && (isWallL(e.L) || hatchOf(e))) {
    const S = info(e).segs.filter((g) => g.k === 'L' && dist(g.a, g.b) > 1);
    for (let i = 0; i < S.length && i < 400; i++) for (let j = i + 1; j < S.length && j < 400; j++) {
      const A = S[i], B = S[j];
      for (const hz of [true, false]) {
        const k = hz ? 1 : 0, o = hz ? 0 : 1;
        if (Math.abs(A.a[k] - A.b[k]) > 1e-6 || Math.abs(B.a[k] - B.b[k]) > 1e-6) continue;
        const th = Math.abs(A.a[k] - B.a[k]); if (th < 50 || th > 400) continue;
        const lo = Math.max(Math.min(A.a[o], A.b[o]), Math.min(B.a[o], B.b[o])), hi = Math.min(Math.max(A.a[o], A.b[o]), Math.max(B.a[o], B.b[o])); if (hi - lo < 1) continue;
        (hz ? r.y : r.x).push((A.a[k] + B.a[k]) / 2);
      }
    }
  }
  timMemo.set(e, r); return r;
}
// ---------- đường gióng kiểu Figma khi Move ----------
let smartG = null; // [{x}|{y}, from, to]
// dời bằng nút dời: kéo tự do (hít đỉnh / cạnh vẫn được), và hiện số khoảng cách tới vật gần nhất hai bên
let smartGap = null;
function smartMove(ents, d0) {
  const hz = Math.abs(d0[0]) >= Math.abs(d0[1]); // chỉ để chọn phía hiện khoảng cách; kéo tự do mọi hướng (Nam 14/12/2026), hít điểm, không có thì làm tròn từng trục
  const d = smartMove0(ents, d0);
  const bb = selBB(ents), ids = new Set(ents.map((e) => e.id)), nb = [bb[0] + d[0], bb[1] + d[1], bb[2] + d[0], bb[3] + d[1]];
  const va = toW([0, H]), vb = toW([W, 0]); let lo = null, hi = null;
  for (const e of doc.ents) {
    if (ids.has(e.id) || !visible(e) || e.t === 'dim' || e.t === 'text') continue; const o = info(e).bb;
    if (o[2] < va[0] || o[0] > vb[0] || o[3] < va[1] || o[1] > vb[1]) continue;
    if (hz) { if (o[3] <= nb[1] || o[1] >= nb[3]) continue; // phải chồng nhau theo Y
      if (o[2] <= nb[0] + 1e-6 && (!lo || o[2] > lo.v)) lo = { v: o[2], y: [Math.max(o[1], nb[1]), Math.min(o[3], nb[3])] };
      if (o[0] >= nb[2] - 1e-6 && (!hi || o[0] < hi.v)) hi = { v: o[0], y: [Math.max(o[1], nb[1]), Math.min(o[3], nb[3])] };
    } else { if (o[2] <= nb[0] || o[0] >= nb[2]) continue;
      if (o[3] <= nb[1] + 1e-6 && (!lo || o[3] > lo.v)) lo = { v: o[3], x: [Math.max(o[0], nb[0]), Math.min(o[2], nb[2])] };
      if (o[1] >= nb[3] - 1e-6 && (!hi || o[1] < hi.v)) hi = { v: o[1], x: [Math.max(o[0], nb[0]), Math.min(o[2], nb[2])] };
    }
  }
  smartGap = [];
  if (hz) { if (lo) { const y = (lo.y[0] + lo.y[1]) / 2; smartGap.push([[lo.v, y], [nb[0], y]]); } if (hi) { const y = (hi.y[0] + hi.y[1]) / 2; smartGap.push([[nb[2], y], [hi.v, y]]); } }
  else { if (lo) { const x = (lo.x[0] + lo.x[1]) / 2; smartGap.push([[x, lo.v], [x, nb[1]]]); } if (hi) { const x = (hi.x[0] + hi.x[1]) / 2; smartGap.push([[x, nb[3]], [x, hi.v]]); } }
  return d;
}
function smartMove0(ents, d0) {
  const bb = selBB(ents), ids = new Set(ents.map((e) => e.id)), tol = (lastPT === 'touch' ? 12 : 8) / view.z;
  let d = [d0[0], d0[1]];
  // kéo trục (Nam 14/12/2026, iPad): trục ngang chỉ dời lên xuống, trục dọc chỉ dời ngang. Bắt tâm cột, tâm hình kín đi chung cơ chế ô snap như mọi điểm khác
  const axL = ents.filter((e) => e.t === 'line' && isAxisE(e)), axOnly = axL.length > 0 && ents.every((e) => (e.t === 'line' && isAxisE(e)) || isBub(e));
  const axHz = axOnly && axL.every((e) => Math.abs(e.a[1] - e.b[1]) < 1e-6), axVt = axOnly && axL.every((e) => Math.abs(e.a[0] - e.b[0]) < 1e-6);
  const mx = [bb[0], (bb[0] + bb[2]) / 2, bb[2]], my = [bb[1], (bb[1] + bb[3]) / 2, bb[3]];
  const va = toW([0, H]), vb = toW([W, 0]);
  let bx = null, by = null; const cand = [];
  for (const e of doc.ents) {
    if (ids.has(e.id) || !visible(e)) continue; const o = info(e).bb;
    if (o[2] < va[0] || o[0] > vb[0] || o[3] < va[1] || o[1] > vb[1]) continue;
    cand.push(o); if (cand.length > 600) break;
  }
  for (const o of cand) {
    const ox = [o[0], (o[0] + o[2]) / 2, o[2]], oy = [o[1], (o[1] + o[3]) / 2, o[3]];
    for (const a of mx) for (const b of ox) { const t = b - (a + d0[0]); if (Math.abs(t) < tol && (!bx || Math.abs(t) < Math.abs(bx.t) - 1e-9)) bx = { t, x: b }; }
    for (const a of my) for (const b of oy) { const t = b - (a + d0[1]); if (Math.abs(t) < tol && (!by || Math.abs(t) < Math.abs(by.t) - 1e-9)) by = { t, y: b }; }
  }
  if (axHz) { bx = null; d0 = [0, d0[1]]; } if (axVt) { by = null; d0 = [d0[0], 0]; }
  d[0] = bx ? d0[0] + bx.t : gridR(d0[0]); d[1] = by ? d0[1] + by.t : gridR(d0[1]);
  if (axHz) d[0] = 0; if (axVt) d[1] = 0;
  // hít đỉnh: đỉnh của vật đang kéo chạm gần đỉnh/điểm bắt của vật khác thì dính luôn vào nhau
  const mp = []; for (const e of ents) { entSnapPts(e, mp); if (mp.length > 400) break; }
  const sp = []; for (const e of doc.ents) { if (ids.has(e.id) || !visible(e)) continue; const o = info(e).bb; if (o[2] < va[0] || o[0] > vb[0] || o[3] < va[1] || o[1] > vb[1]) continue; entSnapPts(e, sp); if (sp.length > 4000) break; }
  const tolV = (lastPT === 'touch' ? 18 : 12) / view.z; let bv = null, bvd = tolV;
  for (const a of mp) { const q = add(a.p, d0); for (const b of sp) { const dd = Math.hypot(b.p[0] - q[0], b.p[1] - q[1]); if (dd < bvd) { bvd = dd; bv = { a: a.p, b: b.p }; } } }
  // ô snap (Nam chốt 14/12/2026): mọi điểm bắt (góc, trung điểm, tâm) của hình nằm gần vật đang kéo đều hiện ô vuông, kể cả gần thân nét (kéo trục dài)
  const tolN = (lastPT === 'touch' ? 80 : 60) / view.z, mvSeg = [];
  for (const e of ents) { for (const g of info(e).segs) if (g.k === 'L') mvSeg.push({ k: 'L', a: add(g.a, d0), b: add(g.b, d0) }); if (mvSeg.length > 200) break; }
  smartPts = []; const nbb = [bb[0] + d0[0] - tolN, bb[1] + d0[1] - tolN, bb[2] + d0[0] + tolN, bb[3] + d0[1] + tolN];
  for (const b of sp) {
    if (smartPts.length > 160) break; if (b.p[0] < nbb[0] || b.p[0] > nbb[2] || b.p[1] < nbb[1] || b.p[1] > nbb[3]) continue;
    if (mp.some((a) => Math.abs(b.p[0] - a.p[0] - d0[0]) < tolN && Math.abs(b.p[1] - a.p[1] - d0[1]) < tolN) || mvSeg.some((g) => G.distSeg(b.p, g) < tolN)) smartPts.push(b.p);
  }
  smartHit = null; smartEdge = null;
  if (bv) { d = sub(bv.b, bv.a); if (axHz) d[0] = 0; if (axVt) d[1] = 0; smartHit = bv.b; smartG = []; return d; }
  // hít cạnh: đỉnh vật đang kéo chạm cạnh vật khác (và đỉnh vật khác chạm cạnh vật đang kéo)
  const segsOf = (list, skip) => { const o = []; for (const e of list) { if (skip && (ids.has(e.id) || !visible(e))) continue; const b = info(e).bb; if (skip && (b[2] < va[0] || b[0] > vb[0] || b[3] < va[1] || b[1] > vb[1])) continue; for (const g of info(e).segs) if (g.k === 'L') o.push(g); if (o.length > 3000) break; } return o; };
  const sSeg = segsOf(doc.ents, true), mSeg = segsOf(ents, false);
  let be = null, bed = tolV;
  const tryE = (q, g, sign, h) => { const f = G.nearestOnSeg(q, g); const dd = dist(f, q); if (dd < bed) { bed = dd; be = { v: mul(sub(f, q), sign), g, f, h: h || f }; } };
  for (const a of mp) { if (a.k !== 'end') continue; const q = add(a.p, d0); for (const g of sSeg) tryE(q, g, 1); }
  for (const b of sp) { if (b.k !== 'end' && b.k !== 'cen' && b.k !== 'mid') continue; const q = sub(b.p, d0); for (const g of mSeg) tryE(q, g, -1, b.p); } // nét đang kéo (trục) đi qua góc, trung điểm, tâm hình khác: chỗ nào gần nhất thì hít chỗ đó
  if (be) {
    const gd = sub(be.g.b, be.g.a); const hz = Math.abs(gd[1]) < 1e-6 * len(gd), vt = Math.abs(gd[0]) < 1e-6 * len(gd);
    if (hz) d = [d[0], d0[1] + be.v[1]]; else if (vt) d = [d0[0] + be.v[0], d[1]]; else d = add(d0, be.v);
    if (axHz) d[0] = 0; if (axVt) d[1] = 0;
    smartEdge = [be.g.a, be.g.b]; smartHit = be.h; // điểm của hình khác mà nét đang kéo hít vào: ô to
    smartG = smartG ? smartG.filter((x) => hz ? x.x != null : vt ? x.y != null : false) : [];
    return d;
  }
  // gom các đường gióng đang khớp để vẽ
  const g = [], nb = [bb[0] + d[0], bb[1] + d[1], bb[2] + d[0], bb[3] + d[1]];
  const nx = [nb[0], (nb[0] + nb[2]) / 2, nb[2]], ny = [nb[1], (nb[1] + nb[3]) / 2, nb[3]];
  for (const o of cand) {
    for (const x of [o[0], (o[0] + o[2]) / 2, o[2]]) if (nx.some((v) => Math.abs(v - x) < 1e-6)) g.push({ x, a: Math.min(o[1], nb[1]), b: Math.max(o[3], nb[3]) });
    for (const y of [o[1], (o[1] + o[3]) / 2, o[3]]) if (ny.some((v) => Math.abs(v - y) < 1e-6)) g.push({ y, a: Math.min(o[0], nb[0]), b: Math.max(o[2], nb[2]) });
  }
  smartG = g.slice(0, 12);
  return d;
}
let smartPts = null, smartHit = null, smartEdge = null;
function drawSmart(c) {
  if (smartGap) for (const [a, b] of smartGap) if (dist(a, b) > 1e-6) { const sa = toS(a), sb = toS(b); c.save(); c.strokeStyle = C_GUIDE(); c.setLineDash([4, 4]); c.beginPath(); c.moveTo(sa[0], sa[1]); c.lineTo(sb[0], sb[1]); c.stroke(); c.restore(); label(c, (sa[0] + sb[0]) / 2, (sa[1] + sb[1]) / 2 - 16, fmtNum(dist(a, b)), { bg: 'rgba(192,38,211,.92)' }); }
  if (smartPts && (ringDrag || ptrs.size)) { c.save(); c.strokeStyle = C_SNAP(); snapBoxes(c, smartPts); if (smartHit) { const s = toS(smartHit); c.lineWidth = 2.5; c.strokeRect(s[0] - 8, s[1] - 8, 16, 16); } if (smartEdge) { const a = toS(smartEdge[0]), b = toS(smartEdge[1]); c.lineWidth = 3; c.globalAlpha = 0.8; c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); c.stroke(); } c.restore(); }
  if (!smartG || !smartG.length) return;
  c.save(); c.strokeStyle = '#ff3d81'; c.lineWidth = 1; c.setLineDash([]);
  for (const g of smartG) { const p = g.x != null ? toS([g.x, g.a]) : toS([g.a, g.y]), q = g.x != null ? toS([g.x, g.b]) : toS([g.b, g.y]); c.beginPath(); c.moveTo(p[0], p[1]); c.lineTo(q[0], q[1]); c.stroke();
    for (const s of [p, q]) { c.beginPath(); c.moveTo(s[0] - 3, s[1] - 3); c.lineTo(s[0] + 3, s[1] + 3); c.moveTo(s[0] + 3, s[1] - 3); c.lineTo(s[0] - 3, s[1] + 3); c.stroke(); } }
  c.restore();
}

// ================= NÚT QUANH HÌNH ĐANG CHỌN (kiểu EasyPlan) =================
let ringDrag = null; // {k:'move'|'rot', ents, sp0, base, c, o}
// rect sau khi lật: đưa về gốc trái dưới, góc 0, để nút bo vẫn ở góc trên trái
function normRect(n) {
  if (n.t !== 'rect' || n.k) return n;
  const a = G.normAng(n.a || 0), q = Math.round(a / (Math.PI / 2));
  if (Math.abs(a - q * Math.PI / 2) > 1e-9 || q % 2) return n;
  const c = G.rectCorners(n), xs = c.map((p) => p[0]), ys = c.map((p) => p[1]);
  const r6 = (v) => Math.round(v * 1e6) / 1e6;
  return { ...n, o: [r6(Math.min(...xs)), r6(Math.min(...ys))], w: r6(Math.max(...xs) - Math.min(...xs)), h: r6(Math.max(...ys) - Math.min(...ys)), a: 0 };
}
// lật một hình qua trục ab: rect về dạng chuẩn; chữ thường giữ đọc xuôi (như MIRRTEXT=0) và lật theo tâm khung chữ cho khỏi lệch chỗ
function mirEnt(e, o) {
  const n = normRect(G.transform(e, 'mir', o));
  if (e.t === 'text' && !e.ld) {
    const cOf = (b) => mul(b.reduce((s, q) => add(s, q), [0, 0]), 1 / b.length);
    n.p = add(n.p, sub(G.reflP(cOf(textBox(e)), o.a, o.b), cOf(textBox(n))));
  }
  return n;
}
function selBB(es) { return es.reduce((b, e) => { const x = info(e).bb; return [Math.min(b[0], x[0]), Math.min(b[1], x[1]), Math.max(b[2], x[2]), Math.max(b[3], x[3])]; }, [Infinity, Infinity, -Infinity, -Infinity]); }
function posRing() {
  const el = $('ring');
  const es = selEnts().filter((e) => !lkd(e));
  const show = !$('hpick') && es.length > 0 && tool && tool.btn === 'sel' && tool.grips !== false && !gest && (ringDrag || (!hide.size && !fade.size));
  el.hidden = !show; if (!show) return;
  el.classList.toggle('dragging', !!ringDrag);
  for (const b of el.children) b.classList.toggle('act', !!ringDrag && b.dataset.r === ringDrag.k); // đang kéo: chỉ giữ nút đang dùng
  const bb = selBB(ringDrag ? ringDrag.ents : es);
  const a = toS([bb[0], bb[3]]), b = toS([bb[2], bb[1]]);
  { // hình mảnh (vd 1 line) thì giãn khung nút ra cho dễ bấm
    const mw = lastPT === 'touch' ? 120 : 100, mh = lastPT === 'touch' ? 130 : 110, cx0 = (a[0] + b[0]) / 2, cy0 = (a[1] + b[1]) / 2;
    if (b[0] - a[0] < mw) { a[0] = cx0 - mw / 2; b[0] = cx0 + mw / 2; } if (b[1] - a[1] < mh) { a[1] = cy0 - mh / 2; b[1] = cy0 + mh / 2; }
  }
  const m = lastPT === 'touch' ? 30 : 28, cxm = (a[0] + b[0]) / 2, cym = (a[1] + b[1]) / 2;
  const put = (k, x, y) => { const n = el.querySelector(`[data-r="${k}"]`); n.style.left = Math.round(x) + 'px'; n.style.top = Math.round(y) + 'px'; };
  put('del', a[0] - m, b[1] + m); put('rot', cxm, b[1] + m); put('move', b[0] + m, b[1] + m);
  put('mir', a[0] - m, cym); put('mirc', a[0] - m, cym - (lastPT === 'touch' ? 47 : 46));
  const txs = es.filter((e) => !isTFr(e)), allTx = txs.length > 0 && txs.every((e) => e.t === 'text'); // chữ (kể cả khung bo góc đi kèm): không gương, không cọ lăn sơn, không đổi layer (mặc định CHU)
  const allDim = es.every((e) => e.t === 'dim'); // dim: chỉ xoá, dời và kéo cắt chân dim
  const allLn = es.every((e) => e.t === 'line'); // line: không cần gương
  const symm = es.length === 1 && (es[0].t === 'circle' || (es[0].t === 'rect' && !es[0].k)); // tròn, chữ nhật nguyên bản: lật cũng như cũ
  const allTag = es.every((e) => isRoomTag(e) || isSo(e)); // số tròn cũng như tag: không gương, không cọ lăn sơn
  const hoOnly = es.every((e) => e.ho && !e.sf && hatchOf(e)); // chỉ chọn hatch: bỏ nút thừa, hai chỗ gương thành − / + đổi tỷ lệ mẫu
  // tường, vách TC: đủ nút như hình thường ở NOI-THAT (Nam 15/12/2026: bỏ bớt nút trên khối tường là sai)
  for (const k of ['hsm', 'hsp']) el.querySelector(`[data-r="${k}"]`).hidden = !hoOnly || !!ringDrag;
  if (hoOnly) { put('hsp', a[0] - m, cym - (lastPT === 'touch' ? 47 : 46)); put('hsm', a[0] - m, cym); }
  el.querySelector('[data-r="mir"]').hidden = hoOnly || allTx || allDim || allLn || symm || allTag; // lật nhanh tại cạnh trái
  el.querySelector('[data-r="mirc"]').hidden = allTx || hoOnly || allDim || allTag || es.every((e) => e.t === 'circle'); // Mirror 2 điểm: trục xiên được, line, chữ vẫn cần; chỉ chọn hình tròn thì gương không có tác dụng nên ẩn
  el.querySelector('[data-r="lay"]').hidden = allTx || allDim;
  { const tb = el.querySelector('[data-r="tbox"]'), ok = !ringDrag && allTx; tb.hidden = !ok; if (ok) { const has = es.some(isTFr); tb.classList.toggle('on', has); tb.title = has ? 'Bỏ khung bo góc quanh chữ' : 'Khung chữ nhật bo góc bao quanh chữ (R 5cm, chữ nhỏ thì bo nhỏ theo)'; put('tbox', a[0] - m, cym); } } // chữ: nút khung bo góc thay chỗ nút gương
  { const fb = el.querySelector('[data-r="meet"]'), ok = !ringDrag && canMeet(es); fb.hidden = !ok; if (ok) put('meet', a[0] - m, cym); }
  { const hb = el.querySelector('[data-r="hatch"]'), ok = !ringDrag && !es.every((e) => e.t === 'arc') && ((es.length === 1 && isClosedEnt(es[0])) || hvOpen(es)); hb.hidden = !ok || hoOnly; if (ok) { put('hatch', a[0] - m, a[1] - m); hb.title = hvOpen(es) ? 'Hatch chạm vùng: chạm vào lòng phòng vẽ bằng line rời' : 'Hatch: chéo, bê tông, đá, kính'; hb.classList.toggle('on', !!hatchOf(es[0])); }
    const mb = el.querySelector('[data-r="mp"]'), mOk = !ringDrag && !allTx && es.length === 1 && es[0].t !== 'dim' && !allTag && !isLibFurn(es[0]); mb.hidden = !mOk; // cọ lăn sơn: ngay cạnh nút hatch
    if (mOk) put('mp', a[0] - m + (ok && !hoOnly ? (lastPT === 'touch' ? 48 : 44) : 0), a[1] - m); }
  const allLd = es.every((e) => e.t === 'text' && e.ld); // leader: không cần xoay
  el.querySelector('[data-r="rot"]').hidden = allDim || allLd || es.every(isSo) || allTx; // chữ: không cần nút xoay (Nam 14/12/2026) // số tròn: không cần xoay
  { const ord = [...sel].map((id) => es.find((e) => e.id === id)).filter(Boolean); const uOk = !ringDrag && !es.some((e) => e.ho) && ((ord.length === 2 && canBool(ord[0], ord[1])) || multiUnionOk(ord));
    const ub = el.querySelector('[data-r="union"]'); ub.hidden = !uOk;
    const jOk = !ringDrag && !uOk && canJoin(es); el.querySelector('[data-r="join"]').hidden = !jOk; // gộp: ngay trên hình; nối (Join): nét rời chạm đầu, khác Gộp (hình kín)
    // nhóm / bỏ nhóm: nút tròn ngay trên hình
    const gb = el.querySelector('[data-r="grp"]'), gids = new Set(es.map((e) => e.gid || 0)), inGrp = es.some((e) => e.gid), oneGrp = gids.size === 1 && inGrp;
    const gOk = !ringDrag && !allTx && (es.length >= 2 || inGrp); gb.hidden = !gOk; // chữ (kể cả chữ + khung bo góc): không nút nhóm (Nam 14/12/2026)
    if (gOk) { const ung = oneGrp; gb.dataset.mode = ung ? 'ungrp' : 'grp'; gb.title = ung ? 'Bỏ nhóm' : 'Nhóm tạm: chạm 1 món là chọn cả nhóm';
      const ic = ung ? '<rect x="4" y="4" width="7" height="7"/><rect x="13" y="13" width="7" height="7"/><path d="M14 4h6v6M4 14v6h6" stroke-dasharray="2 2"/>' : '<rect x="3.5" y="3.5" width="17" height="17" rx="2" stroke-dasharray="3 2.5"/><rect x="7" y="7" width="5" height="5"/><rect x="12" y="12" width="5" height="5"/>';
      if (gb.dataset.ic !== gb.dataset.mode) { gb.querySelector('svg').innerHTML = ic; gb.dataset.ic = gb.dataset.mode; } }
    const sp2 = lastPT === 'touch' ? 24 : 21;
    const cpb = el.querySelector('[data-r="cp2"]'), cOk = !ringDrag && !hoOnly && !allDim; cpb.hidden = !cOk;
    const top = [jOk && 'join', uOk && 'union', gOk && 'grp', cOk && 'cp2'].filter(Boolean); // hàng nút ngay trên hình
    top.forEach((k, i) => put(k, cxm + (i - (top.length - 1) / 2) * 2 * sp2, a[1] - m)); }
  const cutOk = allDim && es.some((e) => !e.k); el.querySelector('[data-r="cut"]').hidden = !cutOk; if (cutOk) put('cut', a[0] - m, cym);
  const offB = el.querySelector('[data-r="off"]'), offOk = !hoOnly && es.length === 1 && ['line', 'pl', 'rect', 'circle', 'arc'].includes(es[0].t);
  offB.hidden = !offOk; if (offOk) offB.title = isClosedEnt(es[0]) && isWallE(es[0]) ? 'Nét ốp, len: chọn cạnh tường rồi offset' : 'Offset'; if (offOk) put('off', b[0] + m, cym - (lastPT === 'touch' ? 47 : 46)); put('copy', b[0] + m, cym);
  const lay = el.querySelector('[data-r="lay"]'); const Ls = new Set(es.map((e) => e.L)); const nm = Ls.size === 1 ? [...Ls][0] : 'Nhiều layer';
  if (lay.textContent !== nm) lay.textContent = nm;
  // nét trục: chỉ còn Xoá, Dời và dấu cộng 4 phía (copy trục sang trái, phải, trên, dưới); mọi tuỳ chọn khác ẩn
  const axOnly = es.every((e) => e.t === 'line' && isAxisE(e));
  const tkOnly = es.length === 1 && isTk(es[0]); // bảng kê, bảng thống kê: chỉ Xoá, Dời và chấm xanh kéo phóng to
  const soOnly = es.length > 0 && es.every(isSo); // số tròn: chấm xanh kéo to nhỏ, nút tròn nhỏ bên trái đổi khung tròn → vuông → bo góc
  { const b = el.querySelector('[data-r="sosh"]'), ok = soOnly && !ringDrag; b.hidden = !ok; if (ok) { const nx = SO_NEXT[es[0].sh || ''] ; b.innerHTML = SO_ICON[nx]; b.title = `Đổi khung số sang ${SO_NAME[nx]}`; put('sosh', a[0] - m, cym); } }
  { const sOk = tkOnly || allTx || soOnly, sb = el.querySelector('[data-r="scl"]'); sb.hidden = !sOk; if (sOk) { const q = toS([bb[2], bb[1]]); put('scl', q[0], q[1]); sb.title = tkOnly ? 'Kéo để phóng to, thu nhỏ cả bảng' : soOnly ? 'Kéo để to, nhỏ số tròn' : 'Kéo để phóng to, thu nhỏ chữ theo tỷ lệ'; } } // chấm xanh góc dưới phải: bảng kê và chữ
  { const fr = allTx && es.find(isTFr), wb = el.querySelector('[data-r="tfw"]'), ok = !!fr && !ringDrag && txs.some((e) => !e.ar); wb.hidden = !ok; if (ok) { const q = toS(tfrRight(fr)); put('tfw', q[0], q[1]); } } // nốt tím cạnh phải khung bo góc: kéo rộng, hẹp ô chữ
  if (tkOnly) for (const bt of el.children) { const r = bt.dataset.r; if (r !== 'del' && r !== 'move' && r !== 'lay' && r !== 'scl') bt.hidden = true; }
  if (axOnly) {
    for (const bt of el.children) { const r = bt.dataset.r; if (r !== 'del' && r !== 'move' && r !== 'lay') bt.hidden = true; }
    const ok = !ringDrag, mm = m + 8;
    for (const [k, x, y] of [['axl', a[0] - mm, cym], ['axr', b[0] + mm, cym], ['axu', cxm, a[1] - mm], ['axd', cxm, b[1] + mm]]) { el.querySelector(`[data-r="${k}"]`).hidden = !ok; if (ok) put(k, x, y); }
  } else for (const k of ['axl', 'axr', 'axu', 'axd']) el.querySelector(`[data-r="${k}"]`).hidden = true;
  { // chữ layer không được đè nút kéo (điểm mốc) hay nút tròn: hình nhỏ thì đẩy ra ngoài mép dưới / trên của hình (Nam 15/12/2026: chữ nhật nhỏ, chữ layer che mất nút kéo cạnh dưới)
    const sa = toS([bb[0], bb[3]]), sb = toS([bb[2], bb[1]]), hw = lay.offsetWidth / 2 || 40, hh = 13, gr = 9, br = lastPT === 'touch' ? 21 : 19;
    const gs = allGrips().map((g) => toS(g.p)), bs = [...el.children].filter((x) => x !== lay && !x.hidden && x.style.left).map((x) => [parseFloat(x.style.left), parseFloat(x.style.top)]);
    const free = (y) => y != null && !gs.some((q) => Math.abs(q[0] - cxm) < hw + gr && Math.abs(q[1] - y) < hh + gr) && !bs.some(([x, by]) => Math.abs(x - cxm) < hw + br && Math.abs(by - y) < hh + br);
    const gap = (t, u) => (u - t >= 2 * hh ? (t + u) / 2 : null); // khe giữa mép hình và hàng nút tròn
    const lo = gap(sb[1] + gr, b[1] + m - br), hi = gap(a[1] - m + br, sa[1] - gr);
    put('lay', cxm, [cym, cym + 34, lo, hi, cym - 34].find(free) ?? lo ?? sb[1] + hh + gr); }
}
// cửa đã nằm trong tường (có tk): lật = đổi bản lề trái / phải tại chỗ; xoay = cánh mở sang phía tường bên kia
const wallDoor = (es) => es.length === 1 && doorBase(es[0]) && (es[0].tk || (doorBase(es[0]) === 'cua-so' && wallAt(es[0].p))) ? es[0] : null; // cửa sổ chỉ khoá xoay khi đang nằm trong tường
function doorFlip(e, k) {
  const n = { ...e };
  if (k === 'mir') { if (n.mx === -1) delete n.mx; else n.mx = -1; }
  else { if (doorBase(n) === 'cua-so') return null; const y = [-Math.sin(n.a || 0), Math.cos(n.a || 0)]; n.p = add(n.p, mul(y, -n.tk)); n.a = ((n.a || 0) + Math.PI) % (2 * Math.PI); if (n.mx === -1) delete n.mx; else n.mx = -1; }
  return n;
}
// ---------- ngạch cửa đi (Nam thêm 13/12/2026) ----------
// chỉ bật khi chọn (có cửa sàn tràn qua 2 phòng thì không cần ngạch). Mặc định là nét chữ nhật trong lòng tường ở ô cửa,
// gán vật liệu (đá, gạch, map ảnh) khi cần. Ngạch là hình con của cửa nên chạy theo khi dời, đổi rộng, lật cửa; lỗ cửa vốn là biên của hatch chạm vùng nên sàn hai phòng dừng đúng mép ngạch
const isSwingDoor = (e) => !!(e && e.t === 'blk' && e.tk && doorBase(e) && doorBase(e) !== 'cua-so');
const ngDoors = () => { const es = selEnts(); return es.length && es.every(isSwingDoor) ? es.filter((e) => !lkd(e)) : null; };
// ngạch của cửa e trong toạ độ thật: { ring, area, hatch, hs } (cho bảng kê vật liệu sàn); cửa không có ngạch thì null
function ngachOf(e) {
  const k = isSwingDoor(e) && info(e).kids.find((x) => x.ngach); if (!k) return null;
  const ring = ringOf(info(k).segs); return { ring, area: Math.abs(ringArea(ring)), hatch: k.hatch || null, hs: k.hs || 1, w: e.w, tk: e.tk };
}
function ngSet(ds, fn) { if (!ds.length) return; snapshot(); for (const d0 of ds) { const d = byId(d0.id) || d0, n = { ...d }; fn(n); for (const x of ['ng', 'ngh', 'ngs', 'ngo', 'nga']) if (n[x] == null || n[x] === 0) delete n[x]; replaceEnt(d, n); } afterChange(); refreshPrompt(); redraw(); }
function ngPat(ds) { // bảng hatch, map ảnh của SADCU, áp vào ngạch các cửa đang chọn
  const tm = { noVung: true,
    get pat() { const d = ds.find((x) => x.ngh) || ds[0]; return { k: (byId(d.id) || d).ngh || '', hs: (byId(d.id) || d).ngs || 1 }; },
    setPat(k, hs) {
      ngSet(ds.map((d) => byId(d.id) || d), (n) => {
        n.ng = 1; if (hs) n.ngs = hs === 1 ? null : hs;
        if (k) { n.ngh = k; const r = ngachLocal({ ...n, ngo: null }), po = hatchAlign(r, k); n.ngo = po || null; } // ván, gạch: tự canh ít mẩu vụn
      });
    },
  };
  hatchPick(tm);
}
// lan can: chip đổi lan can nằm giữa tường hay ăn mép (chạm Ăn mép lần nữa là sang mép bên kia)
function lcSelChips() {
  const es = selEnts().filter((e) => e.t === 'blk' && e.k === 'lan-can' && !lkd(e)); if (!es.length || es.length !== sel.size) return null;
  const m = es[0].lm || 0, set = (v) => { snapshot(); for (const e of es) replaceEnt(e, { ...e, lm: v || undefined }); afterChange(); refreshPrompt(); };
  return [`Lan can ${fmtNum(es[0].w)} · bậu dày ${fmtNum(es[0].d)}, 2 nét lan can như khung cửa sổ`, [{ t: 'Giữa tường', on: !m, f: () => set(0) }, { t: m ? 'Ăn mép (chạm lần nữa đổi phía)' : 'Ăn mép', on: !!m, f: () => set(m === 1 ? -1 : 1) }]];
}
function ngSelChips() {
  const ds = ngDoors(); if (!ds || !ds.length) return null;
  const on = ds.every((d) => d.ng), any = ds.some((d) => d.ng), mat = ds.find((d) => d.ng && d.ngh);
  const chips = [{ t: 'Ngạch', on, f: () => ngSet(ds, (n) => { n.ng = on ? 0 : 1; }) }];
  if (any) {
    chips.push({ t: mat ? 'Vật liệu: ' + patLabel(mat.ngh) : 'Vật liệu ngạch', on: !!$('hpick'), f: () => ngPat(ds) });
    if (mat) chips.push({ t: 'Xoay vân 90°', f: () => ngSet(ds, (n) => { if (!n.ngh) return; n.nga = ((n.nga || 0) + Q90) % G.TAU; const r = ngachLocal({ ...n, ngo: null }), po = hatchAlign(r, n.ngh); n.ngo = po || null; }) },
      { t: 'Bỏ vật liệu', f: () => ngSet(ds, (n) => { n.ngh = null; n.ngs = null; n.ngo = null; n.nga = null; }) });
  }
  const t = !any ? 'Cửa đi: bật Ngạch là có ngạch đá, gạch ở ô cửa, ngắt sàn trong và ngoài phòng'
    : mat ? `Ngạch ${patLabel(mat.ngh)} · ${ds[0].w} × ${ds[0].tk}` : `Ngạch ${ds[0].w} × ${ds[0].tk} · chạm Vật liệu ngạch để gán đá, gạch, map ảnh`;
  return [t, chips];
}
function flipDoor(e, k) { const n = doorFlip(e, k); if (!n) return; snapshot(); replaceEnt(e, n); afterChange(); }
// cửa trong tường xoay 90°: cánh mở đi vòng 4 góc (đổi bản lề, đổi phía tường, xen kẽ), không bật ra khỏi tường
const doorQuarter = (e) => doorFlip(e, e.mx === -1 ? 'rot' : 'mir');
// phím R hoặc ↑ khi đang cầm lệnh (hoặc chip Xoay 90°): xoay vùng chọn 90° ngược kim đồng hồ quanh tâm khung bao, mỗi lần một bước hoàn tác
const Q90 = Math.PI / 2;
// điểm quay tự chọn (chip "Điểm quay"): giữ cho tới khi đổi vùng chọn; không có thì quay quanh tâm khung bao
let rotPiv = null; const selKey = () => [...sel].sort().join(',');
const pivOf = () => rotPiv && rotPiv.k === selKey() ? rotPiv.p : null;
function rotSel90(c0) {
  const es = selEnts().filter((e) => !lkd(e)); if (!es.length) return false;
  c0 = c0 || pivOf();
  const d = wallDoor(es);
  if (d) { if (doorBase(d) === 'cua-so') { toast('Cửa sổ đang nằm trong tường, kéo ra khỏi tường mới xoay được'); return false; } flipDoor(d, d.mx === -1 ? 'rot' : 'mir'); return true; }
  const bb = selBB(es), c = c0 || [(bb[0] + bb[2]) / 2, (bb[1] + bb[3]) / 2];
  snapshot(); for (const e of es) replaceEnt(e, G.transform(e, 'rot', { c, t: Q90 })); afterChange(); refreshPrompt(); return true;
}
function rot90Key() {
  if (tool && tool.rot90) { tool.rot90(); refreshPrompt(); redraw(); return; }
  if (sel.size && tool && tool.btn === 'sel') rotSel90();
}
// chạm chữ layer trên hình: vài nút gợi ý ngay dưới, khỏi mở bảng layer
const QUICK_LAY = ['TUONG', 'NET-MANH', 'NOI-THAT'];
function layQuick() {
  const old = $('lpick'); if (old) { old.remove(); return; }
  const es = selEnts().filter((e) => !lkd(e)); if (!es.length) return; const cur = new Set(es.map((e) => e.L));
  const box = document.createElement('div'); box.id = 'lpick'; box.className = 'lpick';
  for (const n of [...QUICK_LAY.filter((n) => !(cur.size === 1 && cur.has(n))), '…']) {
    const b = document.createElement('button'); b.type = 'button';
    if (n === '…') { b.textContent = 'Khác…'; b.className = 'more'; b.onclick = () => { box.remove(); openPop('pLop', $('bLop'), true); }; }
    else { ensureLayer(n); const l = doc.layers[n]; b.innerHTML = `<i style="background:${aciCss(l.c || 7)}"></i>${n}`; b.onclick = () => { snapshot(); ensureLayer(n); for (const e of selEnts().filter((x) => !lkd(x))) replaceEnt(e, { ...e, L: n }); box.remove(); afterChange(); }; }
    box.append(b);
  }
  document.body.append(box);
  const r = $('ring').querySelector('[data-r="lay"]').getBoundingClientRect(), bw = box.offsetWidth;
  box.style.left = Math.max(8, Math.min(innerWidth - bw - 8, r.left + r.width / 2 - bw / 2)) + 'px'; box.style.top = Math.min(innerHeight - box.offsetHeight - 8, r.bottom + 6) + 'px';
}
function ringAct(k) {
  { const d = wallDoor(selEnts().filter((e) => !lkd(e))); if (d && (k === 'mir' || k === 'rot')) { flipDoor(d, k); return; } }
  if (k === 'hatch') { const es = selEnts().filter((e) => !lkd(e)); if (hvOpen(es)) { if (hatchJoinSel(es)) return; sel.clear(); setTool('hvung'); toast('Chạm vào lòng phòng để hatch'); } else hatchPick(); return; } // chọn nét rời: vào Hatch chạm vùng
  if (k === 'mp') { const up = () => { removeEventListener('pointerup', up); removeEventListener('pointercancel', up); setTimeout(() => setTool('mprop'), 0); }; addEventListener('pointerup', up); addEventListener('pointercancel', up); return; }
  if (k === 'hsm' || k === 'hsp') { const f = k === 'hsp' ? 2 : 0.5, hs = selEnts().filter((e) => !lkd(e) && e.ho && !e.sf && hatchOf(e)); if (!hs.length) return; snapshot(); for (const e of hs) { const v = Math.min(64, Math.max(1 / 64, (e.hs || 1) * f)), ne = { ...e }; if (Math.abs(v - 1) < 1e-9) delete ne.hs; else ne.hs = v; replaceEnt(e, ne); } afterChange(); return; } // tỷ lệ mẫu hatch ×2 / ÷2 như chip Đổ vật liệu
  if (k === 'meet') { doMeet(selEnts().filter((e) => e.t === 'line')); return; }
  if (k === 'grp') { const b = $('ring').querySelector('[data-r="grp"]'); $('ctx').querySelector(`[data-cmd="${b.dataset.mode || 'grp'}"]`).click(); return; }
  if (k === 'union') { $('ctx').querySelector('[data-cmd="b-union"]').click(); return; }
  if (k === 'join') { doJoin(); return; }
  const es = selEnts().filter((e) => !lkd(e)); if (!es.length) return;
  if (k === 'del') { snapshot(); for (const e of es) healWall(e); const ids = new Set(es.map((e) => e.id)); doc.ents = doc.ents.filter((e) => !ids.has(e.id)); sel.clear(); plPick = null; afterChange(); refreshPrompt(); return; }
  if (k === 'copy') { dupSel(); return; }
  if (k === 'axl' || k === 'axr' || k === 'axu' || k === 'axd') { axisCopy(k === 'axl' ? [-1, 0] : k === 'axr' ? [1, 0] : k === 'axu' ? [0, 1] : [0, -1]); return; }
  if (k === 'mir') { const bb = selBB(es), x = bb[0]; snapshot(); for (const e of es) replaceEnt(e, mirEnt(e, { a: [x, 0], b: [x, 1] })); doorsIntoWall(es.map((e) => e.id), es, true); afterChange(); return; }
  if (k === 'lay') { layQuick(); return; }
  if (k === 'tbox') { txFrameToggle(es); return; }
  if (k === 'sosh') { const v = SO_NEXT[es[0].sh || '']; soShapeSet(es.filter((e) => isSo(e) && !lkd(e)), v); toast(`Khung số: ${SO_NAME[v]}`); return; }
  if (k === 'move') { setTool('xf', { kind: 'move' }); return; }
  if (k === 'rot') { setTool('xf', { kind: 'rotate' }); return; }
}
$('ring').addEventListener('pointerdown', (ev) => {
  const b = ev.target.closest('[data-r]'); if (!b) return;
  ev.preventDefault(); ev.stopPropagation(); closePops();
  const k = b.dataset.r;
  if (k === 'cut') { const up = () => { removeEventListener('pointerup', up); removeEventListener('pointercancel', up); setTimeout(() => setTool('dimcut'), 0); }; addEventListener('pointerup', up); addEventListener('pointercancel', up); return; }
  if (k === 'cp2') { const up = () => { removeEventListener('pointerup', up); removeEventListener('pointercancel', up); setTimeout(() => setTool('xf', { kind: 'copy' }), 0); }; addEventListener('pointerup', up); addEventListener('pointercancel', up); return; }
  if (k === 'off') { // offset: cũng chờ thả tay rồi mới vào lệnh
    const up = () => { removeEventListener('pointerup', up); removeEventListener('pointercancel', up); setTimeout(() => setTool('offset'), 0); };
    addEventListener('pointerup', up); addEventListener('pointercancel', up); return;
  }
  if (k === 'mirc') { // lật + copy: chờ thả tay rồi mới vào lệnh, để cú thả không bị tính là điểm gốc
    const up = () => { removeEventListener('pointerup', up); removeEventListener('pointercancel', up); setTimeout(() => { setTool('xf', { kind: 'mirror' }); toast('Mirror: chạm 2 điểm lấy trục, xiên cũng được'); }, 0); };
    addEventListener('pointerup', up); addEventListener('pointercancel', up); return;
  }
  if (k === 'rot' && wallDoor(selEnts().filter((e) => !lkd(e)))) { const up = () => { removeEventListener('pointerup', up); removeEventListener('pointercancel', up); ringAct('rot'); }; addEventListener('pointerup', up); addEventListener('pointercancel', up); return; }
  if (k === 'tfw') { txWidthDrag(ev); return; }
  if (k === 'scl') { const sp0 = spOf(ev), id0 = ev.pointerId, T0 = tool; // chạm (không kéo) nút này: đếm như chạm vào chữ, chạm đúp là sửa chữ
    const tu = (e2) => { if (e2.pointerId !== id0) return; removeEventListener('pointerup', tu); removeEventListener('pointercancel', tu); if (e2.type === 'pointerup' && T0 === tool && tool && tool.tapEdit && Math.hypot(spOf(e2)[0] - sp0[0], spOf(e2)[1] - sp0[1]) < 6) tool.tapEdit(spOf(e2)); };
    addEventListener('pointerup', tu); addEventListener('pointercancel', tu);
    if (selEnts().some(isTk)) tkScaleDrag(ev); else if (selEnts().every(isSo)) soScaleDrag(ev); else txScaleDrag(ev); return; }
  if (k !== 'move' && k !== 'rot') { ringAct(k); return; }
  const es = selEnts().filter((e) => !lkd(e)); if (!es.length) return;
  const bb = selBB(es), sp0 = spOf(ev);
  const base = k === 'move' ? [bb[2], bb[1]] : (pivOf() || [(bb[0] + bb[2]) / 2, (bb[1] + bb[3]) / 2]); // nút xoay: có điểm quay tự chọn thì quay quanh đó (chạm 90°, kéo xoay tự do)
  const off = sub(toS(base), sp0); // giữ khoảng lệch ngón tay so với góc hình
  ringDrag = { k, ents: es, sp0, base, off, moved: false, o: null, mode: 'drag' };
  for (const e of es) fade.add(e.id);
  const mv = (e2) => {
    const sp = spOf(e2); if (!ringDrag.moved && Math.hypot(sp[0] - sp0[0], sp[1] - sp0[1]) < 5) return; ringDrag.moved = true;
    if (k === 'move') { const r = ringDrag; lastSp = sp; if (!!e2.ctrlKey !== !!r.ch) { r.ch = !!e2.ctrlKey; dragFade(r); refreshPrompt(); } snapRes = null; r.d = r.md = smartMove(r.ents, sub(toW(sp), toW(sp0))); if (r.nb) liveApply(r, 1); r.o = { d: r.d }; }
    else { let t = ang(sub(toW(sp), base)) - ang(sub(toW(sp0), base)); if (SET.rstep > 0) { const s = SET.rstep * Math.PI / 180; t = Math.round(t / s) * s; } ringDrag.o = { c: base, t }; }
    redraw();
  };
  const up = (e2) => {
    removeEventListener('pointermove', mv); removeEventListener('pointerup', up); removeEventListener('pointercancel', up);
    const r = ringDrag; if (!r) return; ringDrag = null; snapRes = null; smartG = null; smartGap = null; smartPts = smartHit = smartEdge = null; smartGap = null; hide.clear(); fade.clear();
    if (!r.moved) { if (k === 'rot') rotSel90(); else ringAct(k); redraw(); return; } // chạm nút xoay: xoay luôn 90° ngược chiều kim đồng hồ quanh tâm, mỗi lần chạm thêm 90°; giữ kéo để xoay tự do
    if (k === 'move' && e2 && e2.type === 'pointercancel' && !r.done) { redraw(); return; }
    if (k === 'move' && r.nb && !r.done) { liveApply(r); r.o = { d: r.d }; } // thả tay khi đã gõ số: dời đúng số
    if (k === 'move' && (r.cp || r.ch || (e2 && e2.ctrlKey)) && r.o && len(r.o.d) > 1e-9) { ctrlLone = false; dragCopy(r.ents, r.o.d); refreshPrompt(); redraw(); return; } // giữ Ctrl (hay bấm nhả Ctrl giữa chừng): ra bản copy, bản gốc đứng yên
    if (r.o && (k === 'rot' ? Math.abs(r.o.t) > 1e-9 : len(r.o.d) > 1e-9)) { snapshot(); for (const e of r.ents) replaceEnt(e, G.transform(e, k === 'move' ? 'move' : 'rot', r.o)); if (k === 'move') doorsIntoWall(r.ents.map((e) => e.id), r.ents); afterChange(); }
    redraw();
  };
  ringDrag.fin = up;
  addEventListener('pointermove', mv); addEventListener('pointerup', up); addEventListener('pointercancel', up);
});
// đang giữ nút Dời kéo hình (Nam 16/12/2026): gõ số là dời đúng khoảng theo hướng đang kéo, giữ hay bấm nhả Ctrl là copy, như kéo hình bằng chuột
const RING_LIVE = {
  ctrlTap() { const r = ringDrag; if (!r || r.k !== 'move' || !r.moved) return false; r.cp = !r.cp; dragFade(r); return true; },
  ctrlUp() { const r = ringDrag; if (r && r.ch && r.nb) r.cp = true; },
  liveBox() { const r = ringDrag; if (!r || r.k !== 'move' || !r.moved) return null; return { lab: r.cp || r.ch ? 'Copy, dời' : 'Khoảng dời', val: r.d ? fmtNum(len(r.d)) : '', typed: r.nb || '' }; },
  liveKey(k) {
    const r = ringDrag; if (!r || r.k !== 'move' || !r.moved) return false;
    const re = () => { r.o = { d: r.d }; redraw(); };
    if (/^[0-9.,+-]$/.test(k)) { r.nb = (r.nb || '') + k; liveApply(r, 1); re(); return true; }
    if (k === 'Tab') { if (r.nb && !hasSep(r.nb)) r.nb += ','; redraw(); return true; }
    if (k === 'Backspace' && r.nb) { r.nb = r.nb.slice(0, -1); if (!liveApply(r, 1)) liveReset(r); re(); return true; }
    if (k === 'Escape' && r.nb) { r.nb = ''; liveReset(r); re(); return true; }
    if (k === 'Enter' && r.nb) { if (liveApply(r)) { r.done = true; r.o = { d: r.d }; r.fin(null); } return true; }
    return false;
  },
  busy: () => !!ringDrag,
};
// công cụ đang nhận số lúc kéo: nút Dời trên vòng nút, lệnh phụ (proxy) hay lệnh chính
const liveT = () => ringDrag ? RING_LIVE : proxy && proxy.busy() ? proxy : tool;
// kéo chấm xanh ở góc dưới phải bảng: phóng / thu cả bảng (khung, chữ) theo tỷ lệ, gốc là góc trên trái
function tkScaleDrag(ev) {
  const e0 = selEnts().find(isTk); if (!e0) return;
  const bb = selBB([e0]), P = e0.p, C = [bb[2], bb[1]], d0 = sub(C, P), dl = len(d0) || 1;
  const u0 = e0.u || SET.sc, th0 = e0.th || 2.5 * u0, sp0 = spOf(ev), off = sub(toS(C), sp0);
  let started = false;
  const mv = (e2) => {
    const sp = spOf(e2); if (!started && Math.hypot(sp[0] - sp0[0], sp[1] - sp0[1]) < 4) return;
    const w = toW(add(sp, off)), f = Math.max(0.15, Math.min(12, (((w[0] - P[0]) * d0[0] + (w[1] - P[1]) * d0[1]) / (dl * dl)))); // chiếu lên đường chéo bảng
    if (!started) { snapshot(); started = true; }
    const cur = byId(e0.id); if (!cur) return;
    replaceEnt(cur, { ...cur, u: u0 * f, th: th0 * f }); redraw();
  };
  const up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); if (started) afterChange(); redraw(); };
  addEventListener('pointermove', mv); addEventListener('pointerup', up); addEventListener('pointercancel', up);
}
// khung chữ nhật bo góc bao quanh chữ (rect e.tfr = 1, cùng nhóm gid với chữ): đệm 0.5 cỡ chữ, R 50mm (5cm), ô chữ nhỏ thì R = 1/5 cạnh ngắn
function isTFr(e) { return !!(e && e.t === 'rect' && e.tfr); }
// khung nét chữ thật (mực) của chữ e, toạ độ thật: đo từng dòng bằng font đang vẽ (cả đậm, nghiêng, dấu tiếng Việt, đuôi g y),
// để khung bo góc cách chữ đều 4 phía (Nam 14/12/2026: lề phải từ dòng dài nhất bằng lề trái, lề trên, lề dưới)
function textInk(e) {
  const lines = String(shown(e)).split('\n'), h = e.h || 100, at = e.at || 'bl', hz = at[1], vt = at[0];
  const th = h * (1 + (lines.length - 1) * 1.45), y0 = vt === 't' ? h : vt === 'm' ? h - th / 2 : -th + h;
  cx.save(); cx.font = `${e.i ? 'italic ' : ''}${e.b ? '700 ' : ''}100px "Be Vietnam Pro", Arial`; cx.textAlign = hz === 'c' ? 'center' : hz === 'r' ? 'right' : 'left'; cx.textBaseline = 'alphabetic';
  let x0 = Infinity, x1 = -Infinity, ya = Infinity, yb = -Infinity; const k = h / 100;
  lines.forEach((l, i) => { if (!l.trim()) return; const m = cx.measureText(l), by = y0 + i * h * 1.45; x0 = Math.min(x0, -m.actualBoundingBoxLeft * k); x1 = Math.max(x1, m.actualBoundingBoxRight * k); ya = Math.min(ya, by - m.actualBoundingBoxAscent * k); yb = Math.max(yb, by + m.actualBoundingBoxDescent * k); });
  cx.restore();
  if (!isFinite(x0)) return textBox(e);
  const u = dir(e.a || 0), v = perp(u), P = (x, y) => add(e.p, add(mul(u, x), mul(v, -y))); // y canvas hướng xuống
  return [P(x0, yb), P(x1, yb), P(x1, ya), P(x0, ya)];
}
function txFrame(txs) {
  const a = txs[0].a || 0, u = dir(a), v = perp(u), hm = Math.max(...txs.map((t) => t.h || 100));
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const t of txs) for (const q of textInk(t)) { const x = q[0] * u[0] + q[1] * u[1], y = q[0] * v[0] + q[1] * v[1]; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  const pd = hm * 0.5; x0 -= pd; y0 -= pd; x1 += pd; y1 += pd;
  const w = x1 - x0, h = y1 - y0, r = Math.min(50, Math.min(w, h) / 5);
  return { t: 'rect', o: add(mul(u, x0), mul(v, y0)), w, h, a, k: 0, r, tfr: 1 };
}
function txFrameToggle(es) {
  const txs = es.filter((e) => e.t === 'text'), frs = es.filter(isTFr); if (!txs.length) return;
  snapshot();
  if (frs.length) { // đã có khung: bỏ khung, bỏ nhóm của chữ
    const ids = new Set(frs.map((e) => e.id)); doc.ents = doc.ents.filter((e) => !ids.has(e.id)); for (const id of ids) sel.delete(id);
    const g = new Set(frs.map((e) => e.gid).filter(Boolean)); for (const t of txs) if (t.gid && g.has(t.gid)) { const n = { ...t }; delete n.gid; replaceEnt(t, n); }
    afterChange(); refreshPrompt(); toast('Đã bỏ khung chữ'); return;
  }
  txFrameAdd(txs);
  afterChange(); refreshPrompt(); toast('Đã thêm khung bo góc, chữ và khung cùng nhóm');
}
// thêm khung bo góc quanh các chữ, gộp chữ và khung chung nhóm (chưa snapshot, chưa afterChange); khung vào vùng chọn nếu chữ đang được chọn
function txFrameAdd(txs) {
  const gid = txs.every((t) => t.gid && t.gid === txs[0].gid) ? txs[0].gid : (Date.now() % 1e9) + Math.floor(Math.random() * 1e3);
  const nt = txs.map((t) => t.gid === gid ? t : replaceEnt(t, { ...t, gid }));
  const f = addEnt({ ...txFrame(nt), L: nt[0].L || 'CHU', gid }); if (nt.some((t) => sel.has(t.id))) sel.add(f.id);
  return f;
}
// khung bo góc luôn ôm chữ cùng nhóm: sửa chữ (Enter xuống dòng), đổi cỡ, kéo bề rộng, đậm… xong là khung vẽ lại theo (gọi trong afterChange)
function txFrameFollow() {
  for (const f of doc.ents) {
    if (!isTFr(f) || !f.gid) continue;
    const txs = doc.ents.filter((t) => t.t === 'text' && t.gid === f.gid); if (!txs.length) continue;
    const n = txFrame(txs);
    if (Math.abs(n.w - f.w) > 1e-6 || Math.abs(n.h - f.h) > 1e-6 || dist(n.o, f.o) > 1e-6 || Math.abs((n.a || 0) - (f.a || 0)) > 1e-9 || Math.abs(n.r - f.r) > 1e-6) replaceEnt(f, { ...f, ...n });
  }
}
// điểm giữa cạnh phải khung bo góc (nốt tím kéo bề rộng ô chữ)
const tfrRight = (f) => { const u = dir(f.a || 0), v = perp(u); return add(f.o, add(mul(u, f.w), mul(v, f.h / 2))); };
// kéo nốt tím ở cạnh phải khung bo góc: kéo dài, thu hẹp ô chữ, thu hẹp thì chữ tự xuống dòng (như bề rộng MTEXT); mép trái đứng yên, dòng đầu đứng yên
function txWidthDrag(ev) {
  const es0 = selEnts().filter((e) => !lkd(e)), txs0 = es0.filter((e) => e.t === 'text' && !e.ar), frs0 = es0.filter(isTFr); if (!txs0.length || !frs0.length) return;
  const sp0 = spOf(ev), w0 = toW(sp0); let started = false, last = null;
  const W0 = txs0.map((t) => t.tw || measureW(t.s, t.h, t.b));
  const mv = (e2) => {
    const sp = spOf(e2); if (!started && Math.hypot(sp[0] - sp0[0], sp[1] - sp0[1]) < 4) return;
    if (!started) { snapshot(); started = true; }
    const w = toW(sp);
    const nt = txs0.map((o, i) => {
      const cur = byId(o.id); if (!cur) return null;
      const u = dir(o.a || 0), d = dot(sub(w, w0), u), hz = (o.at || 'bl')[1];
      const full = Math.max(...String(o.s).split('\n').map((l) => measureW(l, o.h, o.b)));
      const nw = Math.max(o.h * 1.5, W0[i] + d), t = { ...o };
      if (nw >= full) delete t.tw; else t.tw = nw; // kéo rộng hơn dòng dài nhất là chữ về như cũ
      const n = keepTop(o, t), dw = (t.tw || full) - W0[i]; // giữ mép trái: chữ neo giữa, neo phải thì dời điểm neo
      if (hz === 'c') n.p = add(n.p, mul(u, dw / 2)); else if (hz === 'r') n.p = add(n.p, mul(u, dw));
      return replaceEnt(cur, n);
    }).filter(Boolean);
    for (const fr of frs0) { const cur = byId(fr.id), mine = nt.filter((t) => t.gid === fr.gid); if (cur && mine.length) replaceEnt(cur, { ...fr, ...txFrame(mine) }); }
    last = nt[0]; redraw();
  };
  const up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); if (started) { afterChange(); if (last) toast(last.tw ? `Rộng ô chữ ${fmtNum(last.tw)} · ${shown(last).split('\n').length} dòng` : 'Chữ về một dòng như cũ'); } redraw(); };
  addEventListener('pointermove', mv); addEventListener('pointerup', up); addEventListener('pointercancel', up);
}
// kéo chấm xanh góc dưới phải khi chọn chữ: phóng / thu chữ theo tỷ lệ, gốc là góc trên trái; khung bo góc đi kèm tự vẽ lại theo chữ
function txScaleDrag(ev) {
  const es0 = selEnts().filter((e) => !lkd(e)), txs0 = es0.filter((e) => e.t === 'text'), frs0 = es0.filter(isTFr); if (!txs0.length) return;
  const bb = selBB(es0), P = [bb[0], bb[3]], C = [bb[2], bb[1]], d0 = sub(C, P), dl = len(d0) || 1, sp0 = spOf(ev), off = sub(toS(C), sp0);
  let started = false;
  const mv = (e2) => {
    const sp = spOf(e2); if (!started && Math.hypot(sp[0] - sp0[0], sp[1] - sp0[1]) < 4) return;
    const w = toW(add(sp, off)), f = Math.max(0.1, Math.min(20, (((w[0] - P[0]) * d0[0] + (w[1] - P[1]) * d0[1]) / (dl * dl))));
    if (!started) { snapshot(); started = true; }
    const nt = txs0.map((t) => { const cur = byId(t.id); return cur ? replaceEnt(cur, G.transform(t, 'scale', { c: P, k: f })) : null; }).filter(Boolean);
    for (const fr of frs0) { const cur = byId(fr.id); if (cur && nt.length) replaceEnt(cur, { ...fr, ...txFrame(nt) }); }
    redraw();
  };
  const up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); if (started) { afterChange(); const t = byId(txs0[0].id); if (t) toast(`Cỡ chữ ${Math.round(t.h)} mm`); } redraw(); };
  addEventListener('pointermove', mv); addEventListener('pointerup', up); addEventListener('pointercancel', up);
}
function drawRingDrag(c, V) {
  const r = ringDrag; if (!r || !r.o) return;
  const kind = r.k === 'move' ? 'move' : 'rot';
  for (const e of r.ents) drawEnt(c, V, G.transform(e, kind, r.o), { color: C_PRE() });
  const s = toS(r.base);
  label(c, s[0] + 50, s[1] - 30, kind === 'move' ? `${r.cp || r.ch ? '+ Copy · ' : ''}${fmtNum(len(r.o.d))} · ${fmtNum(G.normAng(ang(r.o.d)) * 180 / Math.PI)}°` : `${fmtNum(Math.round(r.o.t * 1800 / Math.PI) / 10)}°`);
}

// ================= CALLOUT TRÍCH CHI TIẾT =================
// Khung trên bản gốc: block k 'ct-khung', e.ct = { w, h, sh: 'r' | 'b' | 'c', b: [x, y] tâm bóng so với tâm khung }, e.s = 'số|tờ'.
// Bản trích: block k 'ct-xem', e.ct = { id: id khung, c: tâm vùng gốc, w, h, sh, f: hệ số phóng }. Hình con là nét bản gốc cắt theo vùng, phóng f lần,
// tính lại mỗi khi bản gốc đổi (liên kết sống). Tiêu đề: ký hiệu 'ten-chi-tiet' có e.ctl = id bản trích, số, tờ, TL tự theo.
// Dim nằm trong bản trích có e.ds = 1 / f: số ghi đúng kích thước thật.
const isCtK = (e) => !!(e && e.t === 'blk' && e.k === 'ct-khung' && e.ct);
const isCtV = (e) => !!(e && e.t === 'blk' && e.k === 'ct-xem' && e.ct);
const isCtT = (e) => !!(e && e.t === 'blk' && e.k === 'ten-chi-tiet' && e.ctl);
const CTS = (() => { const d = { sh: 'b', sc: 0, to: '-' }; try { return Object.assign(d, JSON.parse(LS.getItem('sadcu-ct') || '{}')); } catch { return d; } })();
const saveCTS = () => LS.setItem('sadcu-ct', JSON.stringify(CTS));
const CT_SC = [1, 2, 5, 10, 20, 25, 50];
const ctScales = () => { const l = CT_SC.filter((s) => s < SET.sc); return l.length ? l : [SET.sc]; };
const ctDefSc = () => { const l = ctScales(); if (CTS.sc > 0) return CTS.sc; /* tỷ lệ gõ tay (TL khác) cũng nhớ */ const want = SET.sc / 2; return l.reduce((a, b) => (Math.abs(b - want) < Math.abs(a - want) ? b : a)); };
// gõ tỷ lệ bản trích bất kỳ: "15", "1/15", "1:15" → 15 (to hơn hay nhỏ hơn tỷ lệ bản vẽ đều được)
const ctParseSc = (t) => { const m = /^\s*(?:1\s*[/:]\s*)?(\d+(?:[.,]\d+)?)\s*$/.exec(String(t)); const v = m ? parseFloat(m[1].replace(',', '.')) : NaN; return v > 0 && v <= 10000 ? v : null; };
function ctAskSc(wp, cur, done) {
  askText(toS(wp), `1/${fmtNum(cur)}`, (v) => { const x = ctParseSc(v.replace(/\s*\n\s*/g, '')); if (x == null) { if (v.trim()) toast('Gõ tỷ lệ kiểu 1/15 hoặc 15'); return; } done(x); });
}
const ctTL = (f) => fmtNum(SET.sc / (f || 1));
// vùng R = { c, w, h, sh }
function ctIn(R, p) {
  const x = Math.abs(p[0] - R.c[0]), y = Math.abs(p[1] - R.c[1]), hw = R.w / 2, hh = R.h / 2;
  if (R.sh === 'c') return x * x + y * y <= hw * hw * (1 + 1e-9);
  if (x > hw * (1 + 1e-9) || y > hh * (1 + 1e-9)) return false;
  const r = ctR(R); if (r > 0 && x > hw - r && y > hh - r) return Math.hypot(x - (hw - r), y - (hh - r)) <= r * (1 + 1e-9);
  return true;
}
const ctBound = (R) => (R.sh === 'c' ? [{ k: 'C', c: R.c, r: R.w / 2 }] : G.segsOf({ t: 'rect', o: [R.c[0] - R.w / 2, R.c[1] - R.h / 2], w: R.w, h: R.h, a: 0, k: 0, r: ctR(R) }));
function ctRing(R) {
  const out = [];
  if (R.sh === 'c') { for (let i = 0; i < 96; i++) out.push(add(R.c, mul(dir(i * G.TAU / 96), R.w / 2))); return out; }
  const hw = R.w / 2, hh = R.h / 2, r = ctR(R);
  for (const [sx, sy, a0] of [[1, 1, 0], [-1, 1, Math.PI / 2], [-1, -1, Math.PI], [1, -1, 1.5 * Math.PI]]) {
    const cc = [R.c[0] + sx * (hw - r), R.c[1] + sy * (hh - r)]; if (r <= 0) { out.push(cc); continue; }
    for (let i = 0; i <= 8; i++) out.push(add(cc, mul(dir(a0 + i * Math.PI / 16), r)));
  }
  return out;
}
const ctBB = (R) => [R.c[0] - R.w / 2, R.c[1] - R.h / 2, R.c[0] + R.w / 2, R.c[1] + R.h / 2];
// phần nét s (đoạn L, cung A, tròn C) nằm trong vùng R có biên B
function ctClip(s, R, B) {
  const out = [];
  if (s.k === 'L') {
    const d = sub(s.b, s.a), L2 = dot(d, d); if (L2 < 1e-12) return out;
    const ts = [0, 1]; for (const b of B) for (const x of G.intersect(s, b)) ts.push(dot(sub(x, s.a), d) / L2);
    ts.sort((a, b) => a - b);
    let run = null; // nối các khúc liền nhau (chạm biên ở điểm tiếp xúc) cho khỏi gãy nét
    for (let i = 0; i + 1 < ts.length; i++) {
      const t0 = Math.max(0, ts[i]), t1 = Math.min(1, ts[i + 1]); if (t1 - t0 < 1e-9) continue;
      if (ctIn(R, add(s.a, mul(d, (t0 + t1) / 2)))) { if (run && Math.abs(run[1] - t0) < 1e-9) run[1] = t1; else { if (run) out.push(run); run = [t0, t1]; } }
    }
    if (run) out.push(run);
    return out.map(([t0, t1]) => ({ k: 'L', a: add(s.a, mul(d, t0)), b: add(s.a, mul(d, t1)) }));
  }
  const full = s.k === 'C'; let a0, sw;
  if (full) { a0 = 0; sw = G.TAU; } else if (s.ccw === false) { a0 = s.a1; sw = G.normAng(s.a0 - s.a1); } else { a0 = s.a0; sw = G.normAng(s.a1 - s.a0); }
  if (sw < 1e-12) return out;
  const ts = []; for (const b of B) for (const x of G.intersect(s, b)) { const t = G.normAng(ang(sub(x, s.c)) - a0); if (full || t <= sw + 1e-9) ts.push(Math.min(t, sw)); }
  const at = (t) => add(s.c, mul(dir(a0 + t), s.r));
  if (full) {
    if (!ts.length) { if (ctIn(R, at(0))) out.push({ k: 'C', c: s.c, r: s.r }); return out; }
    ts.sort((a, b) => a - b); const n = ts.length;
    for (let i = 0; i < n; i++) { const t0 = ts[i], t1 = i + 1 < n ? ts[i + 1] : ts[0] + G.TAU; if (t1 - t0 < 1e-9) continue; if (ctIn(R, at((t0 + t1) / 2))) out.push({ k: 'A', c: s.c, r: s.r, a0: a0 + t0, a1: a0 + t1 }); }
    return out;
  }
  ts.push(0, sw); ts.sort((a, b) => a - b);
  for (let i = 0; i + 1 < ts.length; i++) { const t0 = ts[i], t1 = ts[i + 1]; if (t1 - t0 < 1e-9) continue; if (ctIn(R, at((t0 + t1) / 2))) out.push({ k: 'A', c: s.c, r: s.r, a0: a0 + t0, a1: a0 + t1 }); }
  return out;
}
const CT_KEEP = ['L', 'ci', 'tc', 'lw', 'lt', 'lts', 'ltsc'];
const ctPick = (e) => { const o = {}; for (const k of CT_KEEP) if (e[k] != null) o[k] = e[k]; return o; };
// nét hình không lấy: chữ, dim, ký hiệu (cote, bóng trục, tag…) — các thứ này đi qua ctAnn, giữ cỡ chữ; chính các khung, bản trích, tiêu đề thì bỏ hẳn
// cầu thang, tam cấp nằm trong nhóm thư viện có cờ ann nhưng là hình thật (mặt bằng, mặt cắt bậc): trích như nét, phóng theo bản trích
const CT_GEO_K = new Set(['thang', 'tam-cap']);
const ctAnnK = (e) => !CT_GEO_K.has(e.k) && (e.k === 'cote' || KH_DEF[e.k] != null || !!(ITEM[e.k] && ITEM[e.k].ann));
const ctSkip = (e) => e.t === 'dim' || e.t === 'text' || isCtK(e) || isCtV(e) || isCtT(e) || e.k === 'ct-xem' || (e.t === 'blk' && ctAnnK(e));
// hình con của bản trích (toạ độ cục bộ, gốc ở tâm bản trích)
function ctLocal(e) {
  const R = e.ct, f = R.f || 1, out = [];
  out.push({ ...(R.sh === 'c' ? { t: 'circle', c: [0, 0], r: R.w / 2 * f } : { t: 'rect', o: [-R.w / 2 * f, -R.h / 2 * f], w: R.w * f, h: R.h * f, a: 0, k: 0, r: ctR(R) * f }), lt: 'dash', L: e.L || 'CHI-TIET', ctb: 1 });
  if (!R.c || !(R.w > 0) || !(R.h > 0)) return out;
  const B = ctBound(R), rb = ctBB(R); let ring = null;
  const T = (p) => [(p[0] - R.c[0]) * f, (p[1] - R.c[1]) * f];
  const one = (n, st) => {
    if (n.t === 'text' || n.t === 'dim') return;
    if (!bbHit(info(n).bb, rb)) return;
    const hk = hatchOf(n);
    if (hk || n.sf) { if (!ring) ring = ctRing(R); for (const rg of clipRings(n, ring)) if (rg.length > 2) out.push({ t: 'pl', ...st, v: rg.map((p) => [...T(p), 0, 0]), cl: true, ho: 1, ...(n.sf ? { sf: 1 } : { hatch: hk }), ...(n.hs ? { hs: n.hs } : {}) }); }
    for (const s of info(n).segs) for (const g of ctClip(s, R, B)) {
      if (g.k === 'L') out.push({ t: 'line', ...st, a: T(g.a), b: T(g.b) });
      else if (g.k === 'C') out.push({ t: 'circle', ...st, c: T(g.c), r: g.r * f });
      else out.push({ t: 'arc', ...st, c: T(g.c), r: g.r * f, a0: g.a0, a1: g.a1 });
    }
  };
  const walk = (n, st) => {
    if (n.t !== 'blk') { one(n, st); return; }
    if (ctSkip(n) || !bbHit(info(n).bb, rb)) return;
    const { lt, ...base } = st; void lt;
    for (const k of info(n).kids) { if (k.t === 'text') continue; const s2 = k.m ? { L: 'NET-MANH' } : { ...base }; if (k.lt) s2.lt = k.lt; if (k.t === 'blk') walk(k, s2); else one(k, s2); }
  };
  for (const n of doc.ents) { if (!visible(n) || ctSkip(n)) continue; walk(n, ctPick(n)); }
  if (!R.na) ctAnn(e, R, f, T, out);
  if (!R.nt) for (const n of doc.ents) if (isStair(n) && stFull(n.st).v === 'mc' && visible(n) && bbHit(info(n).bb, rb)) ctStairAnn(n, R, f, T, out);
  return out;
}
// chữ, ghi chú (leader), dim, ký hiệu trong vùng trích: vị trí phóng theo bản trích, cỡ chữ giữ nguyên nên in ra vẫn đọc được như bản gốc.
// Dim: chân dim phóng theo, đường dim giữ khoảng cách tới vật như bản gốc, số ghi kích thước thật (ds). Hình con đánh dấu ca: không bắt điểm, không cắt nét.
const CT_ANN_SKIP = /^(ten-|mc-bon-huong)/;
const ctAnnBlk = (e) => e.t === 'blk' && !isCtK(e) && !isCtV(e) && !isCtT(e) && !e.ctl && !CT_ANN_SKIP.test(e.k) && ctAnnK(e);
function ctAnn(v, R, f, T, out) {
  // chữ, dim đang nằm trên bản trích khác (vùng trích chồng lên bản trích) thì bỏ, khỏi trích lồng
  const others = doc.ents.filter((x) => isCtV(x) && x !== v && x.id !== v.id && x.ct.c).map((x) => { const r = Math.max(x.ct.w, x.ct.h) / 2 * (x.ct.f || 1); return [x.p[0] - r, x.p[1] - r, x.p[0] + r, x.p[1] + r]; });
  const onOther = (p) => others.some((b) => p[0] >= b[0] && p[0] <= b[2] && p[1] >= b[1] && p[1] <= b[3]);
  const inR = (p) => !!p && ctIn(R, p) && !onOther(p);
  const keep = (n) => { const { id, gid, lk, sel: _s, ...q } = n; void id; void gid; void lk; void _s; return q; };
  for (const n of doc.ents) {
    if (!visible(n) || n.ds) continue; // dim có ds là dim đặt trên bản trích
    if (n.t === 'text') {
      if (!inR(n.ld ? n.ld[0] : n.p)) continue;
      const q = keep(n), p0 = n.ld ? n.ld[0] : n.p, d = sub(T(p0), p0);
      q.p = add(n.p, d); if (n.ld) q.ld = n.ld.map((p) => add(p, d)); // leader: mũi tên chỉ đúng chỗ trên bản trích, vai và chữ giữ cỡ
      out.push({ ...q, ca: 1 }); continue;
    }
    if (n.t === 'dim') {
      const keys = dimPtKeys(n); if (!keys.every((k) => inR(n[k]))) continue;
      const q = keep(n); for (const k of keys) q[k] = T(n[k]);
      if (!n.k) { const u = dir(n.an || 0), nn = perp(u), off = dot(sub(n.q, n.p1), nn); q.q = add(q.p1, add(mul(nn, off), mul(u, dot(sub(n.q, n.p1), u) * f))); }
      else if (n.k === 'rad' || n.k === 'dia') { q.r = n.r * f; const w = sub(n.q, n.c), L = len(w), u = L > 1e-9 ? mul(w, 1 / L) : [1, 0]; q.q = add(q.c, mul(u, L > n.r ? q.r + (L - n.r) : L * f)); }
      else q.q = T(n.q);
      const ds = 1 / f; if (Math.abs(ds - 1) > 1e-9) q.ds = ds; else delete q.ds;
      out.push({ ...q, ca: 1 }); continue;
    }
    if (ctAnnBlk(n) && inR(n.p)) out.push({ ...keep(n), p: T(n.p), ca: 1 });
  }
}
// Mặt cắt thang nằm trong vùng trích: tự dim một bậc (rộng bậc, cao bậc, dày mặt bậc, mũi thò) và ghi chú vật liệu (Nam yêu cầu 18/12/2026).
// Số lấy từ tham số thang nên đổi thang là bản trích đổi theo. Chọn bậc nằm gọn trong khung, gần tâm khung nhất. Ghi chú xếp thành cột bên phải bản trích.
const ST_VM = { g: 'TẤM ỐP', dv: 'ĐÁ TỰ NHIÊN', dr: 'ĐÁ TỰ NHIÊN' };
const ST_MUI = { g: 'MŨI BO TRÒN', dv: 'MŨI MÀI VÁT 5', dr: 'MŨI MÀI TRÒN R5' };
const stVl = (s) => { const op = s.op || 'g'; return { vm: (s.vm || ST_VM[op] || ST_VM.g).toUpperCase(), vc: (s.vc || s.vm || ST_VM[op] || ST_VM.g).toUpperCase() }; };
function ctStairAnn(n, R, f, T, out) {
  const c = stCalc(n.st), s = c.s, { b, h } = c, nn = c.n1, op = s.op || 'g';
  if (nn < 3) return;
  const ft = Math.max(0, s.ft), fr = Math.max(0, s.fr), fv = Math.max(0, s.fv), nose = Math.max(0, s.nose), t = Math.max(40, s.t || 100);
  const W = (q) => stToW(n, q), V = (q) => T(W(q)), inR = (q) => ctIn(R, W(q));
  const o = V([0, 0]), ux = norm(sub(V([1, 0]), o)), uy = norm(sub(V([0, 1]), o)), S = SET.sc, th = SET.txt * S;
  const near = (q) => dist(W(q), R.c);
  // bậc i để dim: cần cả mũi bậc i, chân cổ bậc i, cổ bậc i + 1 nằm trong khung
  let i = -1, best = Infinity;
  for (let k = 1; k < nn - 1; k++) {
    const pts = [[k * b - nose, (k + 1) * h], [k * b, k * h], [(k + 1) * b, (k + 1) * h], [(k + 1) * b, (k + 2) * h - ft]];
    if (!pts.every(inR)) continue; const d = near([(k + 0.5) * b, (k + 1) * h]); if (d < best) { best = d; i = k; }
  }
  const dim = (p1, p2, side, off, sh) => { // side: hướng đẩy đường dim (vector đơn vị trong toạ độ bản trích); sh: đoạn ngắn thì số dịch ra ngoài về phía p2 (1) hay p1 (-1)
    const a = V(p1), z = V(p2), u = norm(sub(z, a)), an = ang(u), L = dist(a, z), tw = fx(L / f).length * 0.9 * th;
    const base = dot(sub(a, z), side) > 0 ? a : z;
    const d = { t: 'dim', p1: a, p2: z, q: add(base, mul(side, off)), an, sc: S, ds: 1 / f, ca: 1, au: 1 };
    if (sh && L < tw + th) d.to = sh * (L / 2 + tw / 2 + 0.8 * th);
    out.push(dimTextOut(d));
  };
  const busy = []; // vùng dim của bậc đang dim (toạ độ thang): số tròn không đặt đè lên
  if (i >= 0) {
    const yT = (i + 1) * h, room = Math.max(2 * S, (h - ft) * f * 0.45), off1 = Math.min(7 * S, room);
    // trên mặt bậc i: chuỗi mũi thò + rộng bậc
    if (nose > 0) dim([i * b - nose, yT], [i * b, yT], uy, off1, -1);
    dim([i * b, yT], [(i + 1) * b, yT], uy, off1);
    // bên trái mũi bậc i: dày mặt bậc, ngoài cùng là cao bậc
    const left = mul(ux, -1), roomL = Math.max(4 * S, (b - nose) * f), off2 = Math.min(7 * S, roomL * 0.45), off3 = Math.min(12 * S, roomL * 0.8);
    const xn = i * b - nose;
    if (ft > 0) dim([xn, yT - ft], [xn, yT], left, off2, -1); // dày mặt bậc: số dịch xuống dưới cho khỏi đè số mũi thò
    dim([xn, i * h], [xn, yT], left, off3);
    busy.push([xn - (off3 + 2.2 * th) / f, i * h - th / f, xn, yT + th / f], [xn - 2.5 * th / f, yT, (i + 1) * b + th / f, yT + (off1 + 1.8 * th) / f]);
  }
  // ghi chú (Nam chốt 18/12/2026): xếp từ trên xuống theo thứ tự lớp, các hàng cách đều, leader đi vuông góc.
  // Lớp nằm ngang mỏng (mặt bậc, vữa lót) thì leader đi dọc lên hàng chữ rồi đi ngang; lớp dọc, lớp chéo (cổ bậc, gạch, bản, trát đáy)
  // thì chọn mũi tên ngay trên hàng chữ để leader đi ngang thẳng. Chữ dài tự xuống dòng.
  const two = s.ki !== 'tc', cs = Math.hypot(b, h) / b, tv = t * cs, Fr = fr + fv, Ft = ft + fv;
  const top = (d) => -Ft + (d - Fr) * h / b, dAt = (y) => Fr + (y + Ft) * b / h; // mặt trên bản thang (qua góc trong bậc xây) và nghịch đảo
  const { vm, vc } = stVl(s), j0 = i >= 0 ? i : Math.max(0, Math.min(nn - 2, Math.round(dAt(stToL(n, R.c)[1]) / b)));
  const yT = (j0 + 1) * h;
  const sl = (off) => (y) => { const d = dAt(y + off); return [d, y]; }; // điểm trên dải chéo song song mặt bản, lệch off
  const brick = (y) => { for (const k of [0.3, 0.15, 0.5, 0.7]) { const d = dAt(y - k * h), q = Math.floor((d - Fr) / b); if (q >= 0 && q < nn - 1 && y < (q + 1) * h - Ft - 1 && y > top(d) + 1) return [d, y]; } return null; };
  const riser = (y) => { const q = Math.floor(y / h); if (q < 0 || q > nn - 1 || y > (q + 1) * h - ft - 1 || y < q * h + 1) return null; return [q * b + fr / 2, y]; };
  const L = [];
  if (ft > 0) L.push({ k: 'mb', txt: `MẶT BẬC ${vm} DÀY ${fx(ft)}, ${ST_MUI[op] || ST_MUI.g}`, fix: [(j0 + 0.22) * b, yT - ft / 2] });
  if (fv > 0) L.push({ k: 'vu', txt: `VỮA XI MĂNG M75 DÀY ${fx(fv)}`, fix: [(j0 + 0.72) * b, yT - ft - fv / 2] });
  if (fr > 0) L.push({ k: 'cb', txt: `CỔ BẬC ${vc} DÀY ${fx(fr)}`, fix: [j0 * b + fr / 2, j0 * h + (h - ft) / 2], sl: riser });
  else if (fv > 0) L.push({ k: 'cb', txt: `CỔ BẬC ${s.vc ? vc : 'TRÁT VỮA, SƠN HOÀN THIỆN'}`, fix: [j0 * b + fv / 2, j0 * h + (h - ft) / 2], sl: (y) => { const q = riser(y); return q && [q[0] - fr / 2 + fv / 2, q[1]]; } }); // cổ bậc không ốp (dày 0): chỉ trát vữa, sơn
  L.push({ k: 'ga', txt: 'BẬC XÂY GẠCH', fix: [j0 * b + Fr + b / 3, yT - Ft - h / 3], sl: brick });
  if (two) { L.push({ k: 'ba', txt: `BẢN THANG BTCT DÀY ${fx(t)}`, fix: sl(tv / 2)(top(j0 * b + Fr + b / 2) - tv / 2), sl: sl(tv / 2) }); if (fv > 0) L.push({ k: 'tr', txt: `TRÁT ĐÁY VỮA XI MĂNG DÀY ${fx(fv)}`, fix: sl(tv + fv * cs / 2)(top(j0 * b + Fr + b / 2) - tv - fv * cs / 2), sl: sl(tv + fv * cs / 2) }); }
  else L.push({ k: 'lo', txt: 'LÓT BÊ TÔNG DÀY 100', fix: [j0 * b + Fr + b / 2, -Ft - 50] });
  const notes = L.filter((x) => inR(x.fix));
  if (!notes.length) return;
  // xuống dòng (Nam chốt 18/12/2026): có dấu phẩy thì ngắt ở dấu phẩy; không thì chỉ ngắt khi dòng quá dài (> 32 ký tự);
  // dòng nào cũng phải có ít nhất 3 chữ, không đủ thì để một dòng cho khỏi loe ngoe
  const wrap = (txt) => {
    const ok = (r) => r.every((l) => l.split(' ').length >= 3);
    const c = txt.split(/,\s*/); if (c.length > 1) { const r = [c.slice(0, -1).join(', ') + ',', c[c.length - 1]]; if (ok(r)) return r; }
    if (txt.length <= 32) return [txt];
    const w = txt.split(' '); let best = null;
    for (let k = 3; k <= w.length - 3; k++) { const r = [w.slice(0, k).join(' '), w.slice(k).join(' ')], d = Math.abs(r[0].length - r[1].length); if (!best || d < best.d) best = { r, d }; }
    return best ? best.r : [txt];
  };
  const hw = R.w / 2 * f, gap = th * 2.1, lh = th * 1.45, col = hw + 6 * S, oy = o[1];
  if (!R.la) { ctStairNo(notes, wrap, { n, b, h, nn, j0, ft, fr, fv, nose, Fr, Ft, tv, cs, top, V, inR, S, th, hw, col, f, busy }, out); return; }
  const ls = notes.map((x) => wrap(x.txt)), Hs = ls.reduce((a, l, k) => a + (k ? gap : 0) + (l.length - 1) * lh, 0);
  // cột chữ canh giữa khung trích theo chiều đứng; hàng đầu ít nhất nằm trên mặt bậc để leader mặt bậc đi dọc lên rồi ra ngang
  let y = Math.max(Hs / 2, V(notes[0].fix)[1] + gap);
  for (const [k, nt] of notes.entries()) {
    const lines = ls[k], yl = (y - oy) / f; // y hàng chữ đổi về toạ độ thang (mặt cắt không xoay)
    let q = nt.sl ? nt.sl(yl) : null; if (q && !inR(q)) q = null;
    const tip = V(q || nt.fix), elb = q ? [(tip[0] + col) / 2, y] : [tip[0], y];
    out.push({ t: 'text', s: lines.join('\n'), h: th, a: 0, at: 'tl', p: [col + th * 0.4, y + th * 0.65], ld: [tip, elb, [col, y]], ca: 1, au: 1 });
    y -= gap + (lines.length - 1) * lh;
  }
}
// kiểu ghi chú bằng số (Nam yêu cầu 18/12/2026): số trong vòng tròn nhỏ đặt ngay trên lớp vật liệu (lớp mỏng thì đặt sát bên, gạch một nét ngắn chỉ vào),
// bảng chú thích bên phải bản trích: 1 là gì, 2 là gì. Mỗi số tìm bậc gần tâm khung mà vòng tròn nằm gọn trong khung, không đè số khác, không đè dim của bậc đang dim.
function ctStairNo(notes, wrap, g, out) {
  const { b, h, nn, j0, ft, fr, fv, nose, Fr, Ft, tv, cs, top, V, inR, S, th, col, f, busy } = g;
  const u = 0.7 * S, r = 3 * u, rl = r / f, put = [];
  const fits = (m) => [[0, 0], [rl, 0], [-rl, 0], [0, rl], [0, -rl]].every(([dx, dy]) => inR([m[0] + dx, m[1] + dy])) && put.every((q) => Math.hypot(q[0] - m[0], q[1] - m[1]) > 2.3 * rl)
    && busy.every(([x0, y0, x1, y1]) => m[0] + rl < x0 || m[0] - rl > x1 || m[1] + rl < y0 || m[1] - rl > y1);
  const cand = (k, j) => {
    const yT = (j + 1) * h, d = (j + 0.5) * b + Fr;
    if (k === 'mb') return [0.8, 0.55, 0.3].flatMap((t) => [1.7, 4.5].map((up) => ({ m: [(j + t) * b, yT + up * rl], a: [(j + t) * b, yT], z: [(j + t) * b, yT + (up - 1) * rl] })));
    if (k === 'cb') return [0.5, 0.8, 0.2].map((t) => { const y = j * h + (h - ft) * t; return { m: [j * b - nose - 1.7 * rl, y], a: [j * b, y], z: [j * b - nose - 0.7 * rl, y] }; });
    if (k === 'vu') { const x = (j + 0.62) * b + Fr, m = [x, yT - Ft - 1.4 * rl]; return m[1] - rl > top(x) ? { m, a: [x, yT - ft - fv / 2], z: [x, yT - Ft - 0.4 * rl] } : null; }
    if (k === 'ga') return { m: [j * b + Fr + b / 3, yT - Ft - h / 3] };
    if (k === 'ba') return tv > 2.4 * rl ? { m: [d, top(d) - tv / 2] } : { m: [d, top(d) - tv - fv * cs - 1.8 * rl], a: [d, top(d) - tv / 2], z: [d, top(d) - tv - fv * cs - 0.8 * rl] };
    if (k === 'tr') { const y = top(d) - tv - fv * cs; return { m: [d, y - 1.7 * rl], a: [d, y + fv * cs / 2], z: [d, y - 0.7 * rl] }; }
    if (k === 'lo') return { m: [d, -Ft - 100 - 1.7 * rl], a: [d, -Ft - 50], z: [d, -Ft - 100 - 0.7 * rl] };
    return null;
  };
  const order = [...Array(Math.max(0, nn - 1)).keys()].sort((x, y) => Math.abs(x - j0 - 0.4) - Math.abs(y - j0 - 0.4));
  const used = [];
  for (const nt of notes) {
    let c = null; for (const j of order) { const q = cand(nt.k, j); c = (Array.isArray(q) ? q : q ? [q] : []).find((x) => fits(x.m)) || null; if (c) break; }
    if (!c) continue; put.push(c.m); used.push(nt);
    const no = String(used.length), mv = V(c.m);
    if (c.a) out.push({ t: 'line', a: V(c.a), b: V(c.z), ca: 1, au: 1 });
    out.push({ t: 'blk', k: 'tag-so', p: mv, a: 0, u, s: no, ca: 1, au: 1 });
  }
  // bảng chú thích: số tròn + tên lớp, canh giữa khung theo chiều đứng
  const ls = used.map((x) => wrap(x.txt)), gap = Math.max(th * 2.2, 2.6 * r), lh = th * 1.45;
  const Hs = ls.reduce((a, l, k) => a + (k ? gap : 0) + (l.length - 1) * lh, 0);
  let y = Hs / 2;
  ls.forEach((lines, k) => {
    out.push({ t: 'blk', k: 'tag-so', p: [col + r, y], a: 0, u, s: String(k + 1), ca: 1, au: 1 });
    out.push({ t: 'text', s: lines.join('\n'), h: th, a: 0, at: 'tl', p: [col + 2 * r + th * 0.8, y + th * 0.5], ca: 1, au: 1 });
    y -= gap + (lines.length - 1) * lh;
  });
}
setGeo('ct-xem', (w, d, e) => (e && e.ct ? ctLocal(e) : []));
// khung đổi (kéo nút, dời…) hay hình trong vùng đổi thì bản trích vẽ lại (chạy trước dim liên kết để dim trên bản trích chạy theo)
function ctLead(pre) {
  if (!pre || pre.doc !== doc) return;
  const views = doc.ents.filter(isCtV); if (!views.length) return;
  const bbs = [], seen = new Set();
  for (const e of doc.ents) {
    seen.add(e.id); const o = pre.m.get(e.id); if (o === e || isCtV(e) || isCtT(e)) continue;
    bbs.push(info(e).bb); if (o) bbs.push(info(o).bb);
  }
  for (const [id, o] of pre.m) if (!seen.has(id)) bbs.push(info(o).bb);
  if (!bbs.length) return;
  for (const v of views) {
    const K = byId(v.ct.id); let ct = v.ct;
    if (isCtK(K) && (ct.c[0] !== K.p[0] || ct.c[1] !== K.p[1] || ct.w !== K.ct.w || ct.h !== K.ct.h || ct.sh !== K.ct.sh)) ct = { ...ct, c: [K.p[0], K.p[1]], w: K.ct.w, h: K.ct.h, sh: K.ct.sh };
    if (ct === v.ct && !bbs.some((b) => bbHit(b, ctBB(v.ct)) || bbHit(b, ctBB(ct)))) continue;
    // khung dời, nới: bản trích dời theo để nét đứng yên trên bản trích (dim đã ghi vẫn đúng chỗ), chỉ có mép khung nở ra, thu vào
    const dc = sub(ct.c, v.ct.c), p = len(dc) > 1e-9 ? blkL2W(v, mul(dc, v.ct.f)) : v.p;
    replaceEnt(v, { ...v, p, ct });
  }
}
// tiêu đề theo số, tờ của khung và TL của bản trích; dim nằm trong bản trích ghi số thật
function ctTail() {
  const views = doc.ents.filter(isCtV);
  for (const t of doc.ents.filter(isCtT)) {
    const v = byId(t.ctl); if (!isCtV(v)) continue; const K = byId(v.ct.id);
    const p = String(t.s != null ? t.s : KH_DEF['ten-chi-tiet']).split('|'), kp = isCtK(K) ? String(K.s != null ? K.s : KH_DEF['ct-khung']).split('|') : [p[0], p[1]];
    const s = [kp[0] || '', kp[1] || '', p[2] || '', 'TL 1/' + ctTL(v.ct.f)].join('|'); if (s !== t.s) replaceEnt(t, { ...t, s });
  }
  for (const d of doc.ents) {
    if (d.t !== 'dim' || d.k === 'ang' || (!views.length && !d.ds)) continue;
    const pts = d.k ? [d.c] : [d.p1, d.p2], v = views.find((x) => { const b = info(x).bb; return pts.every((p) => p[0] >= b[0] && p[0] <= b[2] && p[1] >= b[1] && p[1] <= b[3]); });
    const ds = v ? 1 / v.ct.f : 0; if ((d.ds || 0) === ds) continue;
    const n = { ...d }; if (ds && Math.abs(ds - 1) > 1e-9) n.ds = ds; else delete n.ds; if ((n.ds || 0) !== (d.ds || 0)) replaceEnt(d, n);
  }
}
// số chi tiết tiếp theo: lớn nhất trong các khung + 1
const ctNext = () => { let m = 0; for (const e of doc.ents) if (isCtK(e)) { const x = parseInt(String(e.s != null ? e.s : '1').split('|')[0], 10); if (x > m) m = x; } return String(m + 1); };
// toạ độ cục bộ của block ↔ thế giới (lật trước, xoay sau, như blkKids)
const blkL2W = (e, q) => add(e.p, rotP([q[0] * (e.mx === -1 ? -1 : 1), q[1]], [0, 0], e.a || 0));
const blkW2L = (e, p) => { const q = rotP(sub(p, e.p), [0, 0], -(e.a || 0)); return [q[0] * (e.mx === -1 ? -1 : 1), q[1]]; };
const CT_SH = [['r', 'Chữ nhật'], ['b', 'Bo góc'], ['c', 'Tròn']];
function ctSelChips() {
  if (sel.size !== 1) return null; const e = byId([...sel][0]); if (!e || lkd(e)) return null;
  const set = (n) => { snapshot(); replaceEnt(e, n); afterChange(); refreshPrompt(); };
  if (isCtK(e)) {
    const chips = CT_SH.map(([k, t]) => ({ t, on: e.ct.sh === k, f: () => { if (e.ct.sh === k) return; const m = Math.max(e.ct.w, e.ct.h); set({ ...e, ct: { ...e.ct, sh: k, ...(k === 'c' ? { w: m, h: m } : {}) } }); } }));
    chips.push({ t: 'Sửa số', f: () => ctAskNo(blkL2W(e, e.ct.b), String(e.s != null ? e.s : KH_DEF['ct-khung']).split('|'), (so, to) => set({ ...e, s: `${so}|${to}` })) });
    const v = doc.ents.find((x) => isCtV(x) && x.ct.id === e.id);
    return [`Callout chi tiết ${String(e.s || '1').split('|')[0]}${v ? `, bản trích TL 1/${ctTL(v.ct.f)}` : ''}. Kéo góc khung là bản trích đổi theo`, chips];
  }
  if (isCtV(e)) {
    const l = ctScales(), cur = SET.sc / e.ct.f;
    const pick = (s) => { CTS.sc = s; saveCTS(); ctRescale(e, SET.sc / s); refreshPrompt(); };
    const ls = l.some((s) => Math.abs(s - cur) < 1e-6) ? l : [...l, Math.round(cur * 100) / 100].sort((a, b) => a - b);
    const chips = ls.map((s) => ({ t: `TL 1/${fmtNum(s)}`, on: Math.abs(s - cur) < 1e-6, f: () => pick(s) }));
    chips.push({ t: 'TL khác…', f: () => ctAskSc(e.p, cur, pick) });
    chips.push({ t: 'Chữ, dim gốc', on: !e.ct.na, f: () => { const ct = { ...e.ct }; if (ct.na) delete ct.na; else ct.na = 1; set({ ...e, ct }); } });
    const bb = ctBB(e.ct), stv = doc.ents.find((x) => isStair(x) && stFull(x.st).v === 'mc' && visible(x) && bbHit(info(x).bb, bb));
    if (stv) {
      chips.push({ t: 'Dim, ghi chú thang', on: !e.ct.nt, f: () => { const ct = { ...e.ct }; if (ct.nt) delete ct.nt; else ct.nt = 1; set({ ...e, ct }); } });
      // tách dim, ghi chú tự sinh ra thành dim, leader thường nằm trên bản trích: kéo nút sửa từng cái (mũi tên, khuỷu, vị trí chữ); vật liệu đổi sau đó không tự cập nhật nữa
      if (!e.ct.nt) chips.push({ t: e.ct.la ? 'Ghi chú: mũi tên' : 'Ghi chú: số', on: true, f: () => { const ct = { ...e.ct }; delete ct.ns; if (ct.la) delete ct.la; else ct.la = 1; set({ ...e, ct }); } }); // đổi kiểu ghi chú: mặc định số tròn + bảng chú thích (Nam chốt 18/12/2026), chạm là sang leader mũi tên (cờ la)
      if (!e.ct.nt) chips.push({ t: 'Tách ra sửa tay', f: () => {
        const auto = info(e).kids.filter((k) => k.au);
        if (!auto.length) return;
        snapshot();
        for (const k of auto) {
          const { ca: _c, au: _a, ...q } = k; void _c; void _a;
          addEnt({ ...q }, q.t === 'dim' ? 'dim' : q.t === 'blk' ? 'ann' : 'leader'); // hình con trong info().kids đã ở toạ độ bản vẽ
        }
        replaceEnt(e, { ...e, ct: { ...e.ct, nt: 1 } }); afterChange(); refreshPrompt(); toast('Đã tách dim, ghi chú thang ra, kéo nút để sửa từng cái');
      } });
      chips.push({ t: 'Vật liệu bậc…', f: () => { const v0 = stVl(stFull(stv.st)); askText(toS(e.p), `${v0.vm} / ${v0.vc}`, (v) => { const [m, k] = v.replace(/\s*\n\s*/g, ' ').split('/').map((x) => x.trim()); if (!m) return; snapshot(); replaceEnt(stv, { ...stv, st: { ...stv.st, vm: m, vc: k || m } }); afterChange(); refreshPrompt(); }); } });
    }
    return [`Bản trích chi tiết TL 1/${ctTL(e.ct.f)} (phóng ×${fmtNum(e.ct.f)}), sống theo bản gốc${e.ct.na ? '' : ', lấy cả chữ, dim gốc'}. Dim trên bản trích ghi số thật`, chips];
  }
  return null;
}
// đổi tỷ lệ bản trích: dim, chữ, leader, ký hiệu nằm trên bản trích giãn theo (dim vẫn bám đúng điểm, đường dim giữ khoảng cách tới vật như cũ, chữ giữ cỡ); tiêu đề giữ khoảng cách tới mép dưới
function ctRescale(v, f2) {
  const f = v.ct.f, k = f2 / f; if (!(k > 0) || Math.abs(k - 1) < 1e-9) return;
  const hw0 = (v.ct.sh === 'c' ? v.ct.w : v.ct.w) / 2 * f, hh0 = (v.ct.sh === 'c' ? v.ct.w : v.ct.h) / 2 * f;
  const bb = info(v).bb, c = blkL2W(v, [-hw0, hh0]), S = (p) => add(c, mul(sub(p, c), k)); // giãn từ góc trên trái: bản trích nở sang phải, xuống dưới, khỏi đè lên bản gốc
  const inB = (p) => p && p[0] >= bb[0] - 1e-6 && p[0] <= bb[2] + 1e-6 && p[1] >= bb[1] - 1e-6 && p[1] <= bb[3] + 1e-6;
  const ann = (e) => e.t === 'text' || (e.t === 'blk' && !isCtT(e) && !isCtK(e) && !isCtV(e) && (e.k === 'cote' || KH_DEF[e.k] != null || !!(ITEM[e.k] && ITEM[e.k].ann)));
  snapshot();
  replaceEnt(v, { ...v, p: S(v.p), ct: { ...v.ct, f: f2 } });
  for (const e of [...doc.ents]) {
    if (lkd(e)) continue;
    if (e.t === 'dim') {
      const keys = dimPtKeys(e); if (!keys.every((kk) => inB(e[kk]))) continue;
      const n = { ...e }; for (const kk of keys) n[kk] = S(e[kk]);
      if (!e.k) { const u = dir(e.an || 0), nn = perp(u), off = dot(sub(e.q, e.p1), nn); n.q = add(n.p1, add(mul(nn, off), mul(u, dot(sub(S(e.q), n.p1), u)))); }
      else if (e.k === 'rad' || e.k === 'dia') { n.r = e.r * k; const w = sub(e.q, e.c), L = len(w), u = L > 1e-9 ? mul(w, 1 / L) : [1, 0]; n.q = add(n.c, mul(u, L > e.r ? n.r + (L - e.r) : L * k)); }
      else n.q = S(e.q);
      replaceEnt(e, n); continue;
    }
    if (!ann(e) || !inB(e.p)) continue;
    const n = G.transform(e, 'move', { d: sub(S(e.p), e.p) });
    if (e.t === 'text' && e.ld) n.ld = [S(e.ld[0]), n.ld[1], n.ld[2]]; // leader: mũi tên vẫn chỉ đúng chỗ trên vật
    replaceEnt(e, n);
  }
  const dy = hh0 * 2 * (k - 1), ua = perp(dir(v.a || 0)), ux = dir(v.a || 0);
  for (const t of doc.ents.filter((x) => isCtT(x) && x.ctl === v.id)) { const q = S(t.p); replaceEnt(t, { ...t, p: sub(add(t.p, mul(ux, dot(sub(q, t.p), ux))), mul(ua, dy)) }); } // tiêu đề: giữ khoảng cách tới mép dưới
  afterChange();
}
// gõ "số/tờ" (2/KT-05)
function ctAskNo(wp, parts, done) {
  askText(toS(wp), `${parts[0] || ''}/${parts[1] || '-'}`, (v) => {
    const t = v.replace(/\s*\n\s*/g, ' ').replace(/\|/g, '/').trim(); if (!t) return;
    const i = t.indexOf('/'), so = (i < 0 ? t : t.slice(0, i)).trim(), to = i < 0 ? (parts[1] || '-') : t.slice(i + 1).trim() || '-';
    if (so) done(so, to);
  });
}
function calloutTool() {
  let st = null, c0 = null, R = null, bub = null, cur = null, n = 0, so = null, gv = null;
  const sc = () => ctDefSc(), f = () => SET.sc / sc(), no = () => so || ctNext();
  const mkR = (a, b) => {
    if (CTS.sh === 'c') { const r = dist(a, b); return r < 5 ? null : { c: [a[0], a[1]], w: 2 * r, h: 2 * r, sh: 'c' }; }
    const w = Math.abs(b[0] - a[0]), h = Math.abs(b[1] - a[1]); return w < 5 || h < 5 ? null : { c: mid(a, b), w, h, sh: CTS.sh };
  };
  const frame = (b) => ({ t: 'blk', k: 'ct-khung', p: [R.c[0], R.c[1]], a: 0, u: SET.sc, th: SET.txt * SET.sc, s: `${no()}|${CTS.to}`, ct: { w: R.w, h: R.h, sh: R.sh, b: sub(b, R.c) } });
  const ghostV = () => { if (!gv || gv.ct.f !== f() || gv.ct.c !== R.c) gv = { t: 'blk', k: 'ct-xem', p: [0, 0], a: 0, L: 'CHI-TIET', ct: { c: R.c, w: R.w, h: R.h, sh: R.sh, f: f() } }; return gv; };
  const titleAt = (p) => { const u = SET.sc, hw = R.w * f() / 2, hh = R.h * f() / 2; return [Math.max(p[0] - hw + 5 * u, p[0] + hw - 46 * u), p[1] - hh - 9 * u]; };
  const title = (p, vid, name) => ({ t: 'blk', k: 'ten-chi-tiet', p: titleAt(p), a: 0, u: SET.sc, th: SET.txt * SET.sc, s: `${no()}|${CTS.to}|${name || 'CHI TIẾT ' + no()}|TL 1/${fmtNum(sc())}`, ...(vid ? { ctl: vid } : {}) });
  const reset = () => { st = null; c0 = null; R = null; bub = null; gv = null; snapRes = null; };
  const cycleSc = () => { const l = ctScales(), i = l.indexOf(sc()); CTS.sc = l[i < 0 ? 0 : (i + 1) % l.length]; saveCTS(); gv = null; refreshPrompt(); redraw(); };
  const scChip = () => ({ t: `TL 1/${fmtNum(sc())}`, f: cycleSc });
  const scGo = () => ({ t: 'TL khác…', f: () => ctAskSc(lastSp ? toW(lastSp) : [view.cx, view.cy], sc(), (x) => { CTS.sc = x; saveCTS(); gv = null; refreshPrompt(); redraw(); }) });
  const T = {
    btn: 'dim', endKeys: true, grips: false, ownDbl: true, idle: () => !R && !c0,
    prompt: () => {
      const fin = finishBtn(() => setTool('sel')), again = { t: 'Kéo khung lại', f: () => { reset(); refreshPrompt(); redraw(); } };
      if (!R) {
        const chips = CT_SH.map(([k, t]) => ({ t, on: CTS.sh === k, f: () => { CTS.sh = k; saveCTS(); c0 = null; refreshPrompt(); redraw(); } }));
        chips.push(scChip(), scGo(), { t: `Số ${no()}/${CTS.to}`, f: () => ctAskNo(lastSp ? toW(lastSp) : [view.cx, view.cy], [no(), CTS.to], (a, b) => { so = a; CTS.to = b; saveCTS(); refreshPrompt(); }) }, { t: 'Dim', f: () => setTool('dim') }, fin);
        const done = n ? `Đã trích ${n} chi tiết. ` : '';
        return [c0 ? (CTS.sh === 'c' ? 'Chạm điểm định bán kính vùng trích' : 'Chạm góc đối diện của khung') : `${done}Callout: kéo khung quanh vùng cần trích chi tiết${CTS.sh === 'c' ? ' (từ tâm ra)' : ''}, hoặc chạm 2 góc`, chips];
      }
      if (!bub) return [`Chạm chỗ đặt bóng số chi tiết ${no()}/${CTS.to}`, [scChip(), again, fin]];
      return [`Chạm chỗ đặt bản chi tiết TL 1/${fmtNum(sc())} (phóng ×${fmtNum(f())})`, [scChip(), scGo(), again, fin]];
    },
    down(sp) { st = { sp, cur: sp, moved: false }; },
    move(sp, ev) {
      if (st && !R && !c0) { if (st.moved || Math.hypot(sp[0] - st.sp[0], sp[1] - st.sp[1]) > (ev && ev.pointerType === 'touch' ? 9 : 4)) { st.moved = true; st.cur = sp; snapRes = snapAt(sp); } redraw(); return; }
      snapRes = snapAt(sp); cur = snapRes.p; redraw();
    },
    up(sp) {
      const s = st; st = null; if (!s) return;
      const p = snapAt(sp).p;
      if (!R) {
        if (s.moved) R = mkR(snapAt(s.sp).p, p);
        else if (!c0) { c0 = p; cur = p; refreshPrompt(); redraw(); return; }
        else R = mkR(c0, p);
        c0 = null; snapRes = null;
        if (!R) toast('Khung nhỏ quá, kéo lại nhé');
        refreshPrompt(); redraw(); return;
      }
      if (!bub) { bub = p; refreshPrompt(); redraw(); return; }
      // đặt bản trích
      snapshot();
      ensureLayer('CHI-TIET'); so = no(); // giữ số cho cả khung lẫn tiêu đề
      const K = addEnt(frame(bub), 'ann');
      const V = addEnt({ t: 'blk', k: 'ct-xem', p: [p[0], p[1]], a: 0, L: 'CHI-TIET', ct: { id: K.id, c: [R.c[0], R.c[1]], w: R.w, h: R.h, sh: R.sh, f: f() } }, 'ann');
      const Tt = addEnt(title(p, V.id), 'ann');
      afterChange(); n++; so = null; CTS.sc = sc(); saveCTS();
      const tid = Tt.id, tp = add(Tt.p, [8 * SET.sc, 1.4 * SET.sc]);
      reset(); cur = p; refreshPrompt(); redraw();
      askText(toS(tp), 'CHI TIẾT ', (v) => { // gõ tên chi tiết luôn cho đỡ phải kích đúp sửa
        const t = v.replace(/\s*\n\s*/g, ' ').replace(/\|/g, '/').trim(), e = byId(tid); if (!e || !t || t === 'CHI TIẾT') return;
        const parts = String(e.s).split('|'); parts[2] = t; replaceEnt(e, { ...e, s: parts.join('|') }); afterChange();
      });
    },
    endKey() { if (R || c0) { reset(); return true; } return false; },
    undoStep() { if (bub) bub = null; else if (R) { R = null; gv = null; } else if (c0) c0 = null; else return false; refreshPrompt(); return true; },
    cancelPress() { st = null; redraw(); },
    cancel() { reset(); },
    draw(c, V) {
      c.save(); c.strokeStyle = C_PRE(); c.lineWidth = 1.2; c.setLineDash([7, 4]);
      const a = st && st.moved && !R ? snapAt(st.sp).p : c0, b = st && st.moved && !R ? toW(st.cur) : cur;
      if (!R && a && b) {
        c.beginPath();
        if (CTS.sh === 'c') { const q = toS(a); c.arc(q[0], q[1], dist(a, b) * view.z, 0, G.TAU); }
        else { const q = toS(a), r = toS(b); c.rect(q[0], q[1], r[0] - q[0], r[1] - q[1]); }
        c.fillStyle = 'rgba(124,58,237,.08)'; c.fill(); c.stroke();
      }
      c.restore();
      if (!R) return;
      const kb = bub || cur || add(R.c, [R.w / 2 + 10 * SET.sc, R.h / 2 + 10 * SET.sc]);
      for (const k of blkKids(frame(kb))) drawEnt(c, V, k, { color: C_PRE(), lwpx: 1.3 });
      if (!bub || !cur) return;
      const g = ghostV(), V2 = { ...V, T: (q) => V.T(add(q, cur)) };
      for (const k of info(g).kids) if (!k.ho) drawEnt(c, V2, k, { color: C_PRE(), lwpx: 1 });
      for (const k of blkKids(title(cur))) drawEnt(c, V, k, { color: C_PRE(), lwpx: 1.2 });
    },
  };
  return T;
}

// ---------- đám mây ghi chú (REVCLOUD của AutoCAD) ----------
// Ba cách: kéo khung chữ nhật, vẽ tay (vuốt vòng quanh), chạm hình có sẵn để đổi thành đám mây.
// Đám mây là polyline có cung (e.rv giữ đường gốc, xem cloudVerts trong hinh.js). Kèm tam giác Δ số và leader ghi chú.
const CL_M = [['r', 'Chữ nhật'], ['f', 'Vẽ tay'], ['o', 'Chọn hình']], CL_L = [5, 8, 12, 16];
const CLS = Object.assign({ m: 'r', L: 8, dt: true, gc: true }, JSON.parse(LS.getItem('sadcu-may') || '{}'));
const saveCLS = () => LS.setItem('sadcu-may', JSON.stringify(CLS));
const clL = () => CLS.L * SET.sc; // dài cung theo giấy × tỷ lệ bản vẽ
const clNo = () => { let last = null; for (const e of doc.ents) if (e.t === 'blk' && e.k === 'tag-rev') last = e; return last ? String(last.s != null ? last.s : '1').split('|')[0] : '1'; };
function cloudOf(e, L) { // hình có sẵn → đường gốc của đám mây
  if (e.t === 'circle') return { ci: { c: [...e.c], r: e.r }, cl: 1 };
  if (e.t === 'rect') return { b: G.shapeOf(e).pts.map((p) => [p[0], p[1], p[2] || 0]), cl: 1, ...(!(e.r > 0) && !e.k ? { rc: 1 } : {}) };
  if (e.t === 'pl') return { b: G.expand(e.v, e.cl).map((p) => [p[0], p[1], p[2] || 0]), cl: e.cl ? 1 : 0 };
  if (e.t === 'line') return { b: [[...e.a, 0], [...e.b, 0]], cl: 0 };
  if (e.t === 'arc') { const s = G.segsOf(e)[0], sw = G.normAng(e.a1 - e.a0); return { b: [[...s.p, Math.tan(sw / 4)], [...s.q, 0]], cl: 0 }; }
  void L; return null;
}
const mkCloud = (rv, base) => { const r = { L: clL(), ...rv }; return { ...(base || {}), t: 'pl', cl: !!(r.cl || r.ci), v: G.cloudVerts(r), rv: r }; };
// đơn giản hoá nét vẽ tay (Douglas–Peucker)
function dpSimp(P, tol) {
  if (P.length < 3) return P;
  const keep = new Uint8Array(P.length); keep[0] = keep[P.length - 1] = 1; const st = [[0, P.length - 1]];
  while (st.length) {
    const [a, b] = st.pop(); let md = 0, mi = -1;
    for (let i = a + 1; i < b; i++) { const d = G.distSeg(P[i], { k: 'L', a: P[a], b: P[b] }); if (d > md) { md = d; mi = i; } }
    if (md > tol && mi > 0) { keep[mi] = 1; st.push([a, mi], [mi, b]); }
  }
  return P.filter((_, i) => keep[i]);
}
// Δ đặt ngoài góc trên phải của đám mây
function clDelta(cl, no) {
  const pts = cl.v, bb = G.bboxSegs(G.segsOf(cl)), c = [(bb[0] + bb[2]) / 2, (bb[1] + bb[3]) / 2];
  let best = pts[0]; for (const p of pts) if (p[0] + p[1] > best[0] + best[1]) best = p;
  const u = SET.sc, d = norm(sub(best, c)), q = add(best, mul(d, 6 * u));
  return { t: 'blk', k: 'tag-rev', p: q, a: 0, u, th: SET.txt * u, s: String(no), L: cl.L };
}
function clNearest(cl, p) { let bd = Infinity, bq = null; for (const s of G.segsOf(cl)) { const q = G.nearestOnSeg(p, s); const d = q ? dist(p, q) : Infinity; if (d < bd) { bd = d; bq = q; } } return bq; }
// ---------- Mũi tên hướng đi bậc thang, chiều dốc (ram dốc, sàn thoát nước, mái), đầu tam giác rỗng như 5D ----------
// block { t: 'blk', k: 'huong-doc', p: gốc, a: hướng, u, th, hd: { l: dài, f: 1 nếu đầu đặc }, s: chữ (LÊN, XUỐNG, i=2%, trống) }
const isHd = (e) => !!(e && e.t === 'blk' && e.k === 'huong-doc');
const hdEnd = (e) => add(e.p, mul(dir(e.a || 0), (e.hd && e.hd.l) || 30 * (e.u || SET.sc)));
const HDS = (() => { const d = { m: 'len', i: '2', f: 0 }; try { return Object.assign(d, JSON.parse(LS.getItem('sadcu-hd') || '{}')); } catch { return d; } })();
const saveHDS = () => LS.setItem('sadcu-hd', JSON.stringify(HDS));
const HD_M = [['len', 'LÊN'], ['xuong', 'XUỐNG'], ['doc', 'Dốc i=%'], ['', 'Không chữ']];
const hdPct = (v) => String(v).trim().replace(/%$/, '').replace('.', ',');
const hdText = (m = HDS.m) => m === 'len' ? 'LÊN' : m === 'xuong' ? 'XUỐNG' : m === 'doc' ? `i=${hdPct(HDS.i)}%` : '';
function hdMake(base, a, b) { // mũi tên từ a tới b (giữ chữ, kiểu đầu của base)
  const l = dist(a, b); if (l < 1e-6) return null;
  let t = ang(sub(b, a)); t = ((t % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI); if (Math.abs(t - 2 * Math.PI) < 1e-9) t = 0;
  const { mx, ...o } = base; void mx; return { ...o, t: 'blk', k: 'huong-doc', p: [a[0], a[1]], a: t, hd: { ...(base.hd || {}), l } };
}
function hdTool() {
  let p0 = null, cur = null, press = null, n = 0, field = null, forced = false;
  const mk = (a, b) => hdMake({ u: SET.sc, th: SET.txt * SET.sc, hd: { f: HDS.f ? 1 : 0 }, s: hdText() }, a, b);
  const kpOff = () => { if (forced) { kpForce = false; forced = false; } };
  const pickI = () => { field = field === 'i' ? null : 'i'; kpBuf = ''; kpHide = false; if (field && !kpForce) { kpForce = true; forced = true; } if (!field) kpOff(); refreshPrompt(); updKeypad(); };
  const put = (a, b) => {
    p0 = null; if (dist(a, b) * view.z < 8) { toast('Mũi tên ngắn quá, kéo dài hơn nhé'); refreshPrompt(); redraw(); return; }
    snapshot(); addEnt(mk(a, b), 'ann'); afterChange(); n++; refreshPrompt(); redraw();
  };
  const T = {
    btn: 'dim', num: true, endKeys: true, ownDbl: true, grips: false, noFrom: true, idle: () => !press && !p0,
    kpQuiet: () => true,
    kpLab: () => (field === 'i' ? 'Độ dốc i (%)' : 'Dài mũi tên (mm)'),
    get base() { return p0; },
    number(str) {
      const s2 = String(str).trim();
      if (field === 'i' || (!p0 && HDS.m === 'doc')) { // gõ độ dốc: 2 là i=2%
        const v = Number(s2.replace(/%$/, '').replace(',', '.')); if (!isFinite(v) || v < 0) return false;
        HDS.i = String(v); HDS.m = 'doc'; saveHDS(); field = null; kpOff(); refreshPrompt(); redraw(); return true;
      }
      if (!p0) return false;
      const v = Number(s2.replace(',', '.')); if (!(v > 0)) return false; // gõ dài: theo hướng con trỏ
      const d = cur && dist(cur, p0) > 1e-6 ? norm(sub(cur, p0)) : [1, 0]; put(p0, add(p0, mul(d, v))); return true;
    },
    prompt: () => {
      const chips = HD_M.map(([k, t]) => k === 'doc'
        ? { t: HDS.m === 'doc' ? `i=${hdPct(HDS.i)}%` : t, on: HDS.m === 'doc', f: () => { if (HDS.m === 'doc') pickI(); else { HDS.m = 'doc'; saveHDS(); refreshPrompt(); redraw(); } } }
        : { t, on: HDS.m === k, f: () => { HDS.m = k; field = null; kpOff(); saveHDS(); refreshPrompt(); redraw(); } });
      chips.push({ t: 'Mũi đặc', on: !!HDS.f, f: () => { HDS.f = HDS.f ? 0 : 1; saveHDS(); refreshPrompt(); redraw(); } });
      chips.push({ t: 'Dim', f: () => setTool('dim') }, finishBtn(() => setTool('sel')));
      const done = n ? `Đã đặt ${n} mũi tên. ` : '';
      const t = field === 'i' ? 'Gõ độ dốc (2 là i=2%), ↵' : p0 ? 'Chạm điểm cuối (đầu mũi tên chỉ về đó), hoặc gõ dài' : 'Hướng lên, dốc: kéo từ chân bậc (chỗ thấp) tới chỗ mũi tên chỉ, hoặc chạm 2 điểm. Dốc thì kéo theo chiều nước chảy';
      return [done + t, chips];
    },
    down(sp) { press = { sp, s: snapAt(sp, p0).p }; },
    move(sp, ev) {
      if (press && !press.drag && !p0 && Math.hypot(sp[0] - press.sp[0], sp[1] - press.sp[1]) > (ev && ev.pointerType === 'touch' ? 9 : 5)) press.drag = true;
      snapRes = snapAt(sp, press && press.drag ? press.s : p0); cur = snapRes.p; redraw();
    },
    up(sp) {
      const pr = press; press = null; if (!pr) return; const p = snapAt(sp, pr.drag ? pr.s : p0).p; snapRes = null;
      if (pr.drag) { put(pr.s, p); return; }
      if (!p0) { p0 = pr.s; cur = p0; refreshPrompt(); redraw(); return; }
      put(p0, p);
    },
    endKey() { if (p0 || field) { p0 = null; field = null; kpOff(); refreshPrompt(); redraw(); return true; } return false; },
    undoStep() { if (!p0) return false; p0 = null; refreshPrompt(); redraw(); return true; },
    cancelPress() { press = null; redraw(); },
    cancel() { kpOff(); p0 = null; press = null; snapRes = null; },
    end() { kpOff(); },
    draw(c, V) {
      const a = press && press.drag ? press.s : p0; if (!a || !cur || dist(a, cur) < 1e-6) return;
      const g = mk(a, cur); for (const k of blkKids(g)) drawEnt(c, V, k, { color: C_PRE(), lwpx: 1.3 });
      const s2 = toS(cur); label(c, s2[0], s2[1] - 30, `Dài ${fmtNum(dist(a, cur))}`);
    },
  };
  return T;
}
// chọn một mũi tên hướng, dốc: đổi chữ, đổi chiều, đầu rỗng / đặc
function hdSelChips() {
  if (sel.size !== 1) return null; const e = byId([...sel][0]); if (!isHd(e) || lkd(e)) return null;
  const set = (f) => { snapshot(); replaceEnt(e, f(e)); afterChange(); refreshPrompt(); redraw(); };
  const s0 = e.s != null ? String(e.s) : 'LÊN', isI = /^i\s*=/i.test(s0);
  const chips = ['LÊN', 'XUỐNG'].map((v) => ({ t: v, on: s0 === v, f: () => set((x) => ({ ...x, s: v })) }));
  chips.push({ t: isI ? s0 : 'Dốc i=%', on: isI, f: () => askText(toS(mid(e.p, hdEnd(e))), isI ? s0.replace(/^i\s*=\s*/i, '').replace(/%$/, '') : hdPct(HDS.i), (v) => {
    const t = v.trim().replace(/^i\s*=\s*/i, '').replace(/%$/, '').trim(); if (!t) return; HDS.i = t.replace(',', '.'); saveHDS(); set((x) => ({ ...x, s: `i=${t.replace('.', ',')}%` }));
  }) });
  chips.push({ t: 'Không chữ', on: s0 === '', f: () => set((x) => ({ ...x, s: '' })) });
  chips.push({ t: 'Đổi chiều', f: () => set((x) => hdMake(x, hdEnd(x), x.p) || x) });
  chips.push({ t: 'Mũi đặc', on: !!(e.hd && e.hd.f), f: () => set((x) => ({ ...x, hd: { ...x.hd, f: x.hd && x.hd.f ? 0 : 1 } })) });
  return [`Mũi tên ${s0 || 'hướng'}, dài ${fmtNum(e.hd ? e.hd.l : 0)}: kéo 2 đầu để đổi, chạm đúp để sửa chữ`, chips];
}
function cloudTool() {
  let st = null, c0 = null, cur = null, note = null, n = 0;
  const H = () => SET.txt * SET.sc;
  const free = () => CLS.m === 'f';
  const reset = () => { st = null; c0 = null; note = null; snapRes = null; };
  const lchip = () => ({ t: `Cung ${CLS.L}mm`, f: () => { const i = CL_L.indexOf(CLS.L); CLS.L = CL_L[i < 0 ? 0 : (i + 1) % CL_L.length]; saveCLS(); refreshPrompt(); redraw(); } });
  const opts = () => [
    { t: 'Đảo cung', on: !!CLS.iv, f: () => { CLS.iv = !CLS.iv; saveCLS(); refreshPrompt(); redraw(); } },
    { t: CLS.dt ? `Δ${CLS.no || clNo()}` : 'Δ', on: CLS.dt, f: () => {
      if (!CLS.dt) { CLS.dt = true; saveCLS(); refreshPrompt(); return; }
      askText(lastSp || [W / 2, 120], String(CLS.no || clNo()), (v) => { const t = v.replace(/\s+/g, ' ').replace(/\|/g, '').trim(); if (t) CLS.no = t; else CLS.dt = false; saveCLS(); refreshPrompt(); });
    } },
    { t: 'Ghi chú', on: CLS.gc, f: () => { CLS.gc = !CLS.gc; saveCLS(); refreshPrompt(); } },
  ];
  // đặt đám mây xong: Δ, rồi chạm chỗ ghi chú (leader)
  const placed = (cl, kill) => {
    snapshot();
    if (kill) { doc.ents = doc.ents.filter((x) => x !== kill); sel.delete(kill.id); }
    ensureLayer('GHI-CHU'); const E = addEnt(cl.L ? cl : { ...cl, L: 'GHI-CHU' }, 'ann');
    if (CLS.dt) addEnt(clDelta({ ...E, L: E.L }, CLS.no || clNo()), 'ann');
    afterChange(); n++;
    if (CLS.gc) { note = { id: E.id }; cur = null; }
    refreshPrompt(); redraw();
  };
  const leader = (p) => { // tip trên đám mây, khuỷu ở chỗ chạm, vai ngang 2 chữ ra phía ngoài
    const cl = byId(note.id); if (!cl) return null; const tip = clNearest(cl, p); if (!tip || dist(tip, p) < H()) return null;
    const right = p[0] >= tip[0], h = H(), en = [p[0] + (right ? 2 : -2) * h, p[1]];
    return { t: 'text', s: ' ', h, a: 0, at: right ? 'tl' : 'tr', p: [en[0] + (right ? 1 : -1) * h * 0.4, en[1] + h * 0.65], ld: [tip, [p[0], p[1]], en] };
  };
  const T = {
    btn: 'dim', num: true, endKeys: true, grips: false, ownDbl: true, noFrom: true, kpQuiet: () => true, idle: () => !st && !c0 && !note,
    kpLab: () => 'Dài cung', // gõ số dưới 50 là mm trên giấy, từ 50 trở lên là mm thật
    number(s) { const v = parseFloat(String(s).replace(',', '.')); if (!(v > 0)) return false; CLS.L = v >= 50 ? Math.round(v / SET.sc * 10) / 10 : v; saveCLS(); refreshPrompt(); redraw(); return true; },
    prompt: () => {
      const fin = finishBtn(() => setTool('sel'));
      if (note) return ['Chạm chỗ đặt ghi chú (leader từ đám mây ra), rồi gõ chữ. Xong là bỏ qua', [{ t: 'Bỏ qua', f: () => { note = null; refreshPrompt(); redraw(); } }, fin]];
      const chips = CL_M.map(([k, t]) => ({ t, on: CLS.m === k, f: () => { CLS.m = k; saveCLS(); c0 = null; refreshPrompt(); redraw(); } }));
      chips.push(lchip(), ...opts(), { t: 'Dim', f: () => setTool('dim') }, fin);
      const done = n ? `Đã vẽ ${n} đám mây. ` : '';
      const t = CLS.m === 'f' ? 'Đám mây: vuốt tay, bút hoặc kéo chuột vòng quanh chỗ cần ghi chú, thả ra là tự khép' : CLS.m === 'o' ? 'Đám mây: chạm polyline, rectang, circle, line, arc để đổi thành đám mây' : c0 ? 'Chạm góc đối diện' : 'Đám mây: kéo khung quanh chỗ cần ghi chú, hoặc chạm 2 góc';
      return [done + t, chips];
    },
    down(sp) { st = { sp, moved: false, pts: free() ? [toW(sp)] : null }; },
    move(sp, ev) {
      if (note) { cur = toW(sp); snapRes = null; redraw(); return; }
      if (st) {
        if (!st.moved && Math.hypot(sp[0] - st.sp[0], sp[1] - st.sp[1]) > (ev && ev.pointerType === 'touch' ? 9 : 4)) st.moved = true;
        if (st.pts) { const w = toW(sp), l = st.pts[st.pts.length - 1]; if (dist(w, l) * view.z > 3) st.pts.push(w); }
        st.cur = sp; redraw(); return;
      }
      if (CLS.m === 'o') { const e = hitEnt(sp); hover = e && cloudOf(e) && !lkd(e) ? e : null; redraw(); return; }
      if (CLS.m === 'r') { snapRes = snapAt(sp); cur = snapRes.p; } redraw();
    },
    up(sp) {
      const s = st; st = null; if (!s) return;
      if (note) {
        const p = toW(sp), ld = leader(p);
        if (!ld) { note = null; refreshPrompt(); redraw(); return; } // chạm sát đám mây: thôi ghi chú
        note = null; refreshPrompt(); redraw();
        askText(toS(ld.ld[2]), '', (v, sty) => { if (!v.trim()) return; snapshot(); addEnt(fmtSet({ ...ld, s: v }, sty), 'leader'); afterChange(); }, TXT_ST);
        return;
      }
      if (CLS.m === 'o') {
        const e = hitEnt(sp), rv = e && !lkd(e) && cloudOf(e);
        if (!rv) { if (!e && !n) { setTool('sel'); return; } toast(e ? 'Hình này chưa đổi được thành đám mây' : 'Chạm vào polyline, rectang, circle…'); return; }
        hover = null; placed(mkCloud({ ...rv, iv: !!CLS.iv }), e); return; // hình mẫu bị thay bằng đám mây (layer GHI-CHU) như REVCLOUD chọn Object
      }
      if (CLS.m === 'f') {
        if (!s.moved || !s.pts || s.pts.length < 3) { if (!n) setTool('sel'); return; } // chạm chỗ trống: thoát
        let P = dpSimp(s.pts, Math.max(clL() * 0.12, 1.5 / view.z)); if (dist(P[0], P[P.length - 1]) < 1e-6) P = P.slice(0, -1);
        let tot = 0; for (let i = 0; i < P.length; i++) tot += dist(P[i], P[(i + 1) % P.length]);
        if (P.length < 3 || tot < clL() * 3) { toast('Vòng nhỏ quá, vuốt to hơn hoặc giảm dài cung'); return; }
        placed(mkCloud({ b: P.map((p) => [p[0], p[1], 0]), cl: 1, f: 1, iv: !!CLS.iv })); return;
      }
      const p = snapAt(sp).p; let a, b;
      if (s.moved) { a = snapAt(s.sp).p; b = p; } else if (!c0) { c0 = p; cur = p; refreshPrompt(); redraw(); return; } else { a = c0; b = p; }
      c0 = null; snapRes = null;
      if (Math.abs(b[0] - a[0]) < 1e-6 || Math.abs(b[1] - a[1]) < 1e-6) { toast('Khung dẹt quá, kéo lại nhé'); refreshPrompt(); redraw(); return; }
      const x0 = Math.min(a[0], b[0]), x1 = Math.max(a[0], b[0]), y0 = Math.min(a[1], b[1]), y1 = Math.max(a[1], b[1]);
      placed(mkCloud({ b: [[x0, y0, 0], [x1, y0, 0], [x1, y1, 0], [x0, y1, 0]], cl: 1, rc: 1, iv: !!CLS.iv }));
    },
    endKey() { if (c0 || note) { c0 = null; note = null; return true; } return false; },
    undoStep() { if (note) note = null; else if (c0) c0 = null; else return false; refreshPrompt(); return true; },
    cancelPress() { st = null; redraw(); },
    cancel() { reset(); hover = null; },
    draw(c, V) {
      const pre = (e) => drawEnt(c, V, e, { color: C_PRE(), lwpx: 1.4 });
      if (note && cur) { const ld = leader(cur); if (ld) drawLeader(c, V, ld, C_PRE(), 1.3); return; }
      if (st && st.pts && st.moved) { const P = st.pts; c.save(); c.strokeStyle = C_PRE(); c.lineWidth = 1.2; c.setLineDash([6, 4]); c.beginPath(); P.forEach((p, i) => { const q = V.T(p); i ? c.lineTo(q[0], q[1]) : c.moveTo(q[0], q[1]); }); c.stroke(); c.restore();
        if (P.length > 2) { const Q = dpSimp(P, Math.max(clL() * 0.12, 1.5 / view.z)); if (Q.length > 2) pre(mkCloud({ b: Q.map((p) => [p[0], p[1], 0]), cl: 1, f: 1, iv: !!CLS.iv })); } return; }
      if (CLS.m === 'o') { if (hover) { const rv = cloudOf(hover); if (rv) pre(mkCloud({ ...rv, iv: !!CLS.iv })); } return; }
      if (CLS.m !== 'r') return;
      const a = st && st.moved ? snapAt(st.sp).p : c0, b = st && st.moved ? toW(st.cur) : cur;
      if (!a || !b || Math.abs(b[0] - a[0]) < 1e-6 || Math.abs(b[1] - a[1]) < 1e-6) return;
      const x0 = Math.min(a[0], b[0]), x1 = Math.max(a[0], b[0]), y0 = Math.min(a[1], b[1]), y1 = Math.max(a[1], b[1]);
      pre(mkCloud({ b: [[x0, y0, 0], [x1, y0, 0], [x1, y1, 0], [x0, y1, 0]], cl: 1, rc: 1, iv: !!CLS.iv }));
    },
  };
  return T;
}
// chọn một đám mây: đổi dài cung, đảo cung, thêm Δ
function cloudSelChips() {
  if (sel.size !== 1) return null; const e = byId([...sel][0]); if (!G.isCloud(e) || lkd(e)) return null;
  const set = (rv) => { snapshot(); const n = replaceEnt(e, { ...e, rv, v: G.cloudVerts(rv) }); void n; afterChange(); refreshPrompt(); redraw(); };
  const Lp = Math.round(e.rv.L / SET.sc * 10) / 10;
  const chips = [
    { t: `Cung ${fmtNum(Lp)}mm`, f: () => { const i = CL_L.findIndex((x) => x > Lp + 1e-6); set({ ...e.rv, L: CL_L[i < 0 ? 0 : i] * SET.sc }); } },
    { t: 'Đảo cung', on: !!e.rv.iv, f: () => set({ ...e.rv, iv: !e.rv.iv }) },
  ];
  const bb = G.bboxSegs(G.segsOf(e)), has = doc.ents.some((x) => x.t === 'blk' && x.k === 'tag-rev' && x.p[0] > bb[0] - 20 * SET.sc && x.p[0] < bb[2] + 20 * SET.sc && x.p[1] > bb[1] - 20 * SET.sc && x.p[1] < bb[3] + 20 * SET.sc);
  if (!has) chips.push({ t: `Thêm Δ${CLS.no || clNo()}`, f: () => { snapshot(); addEnt(clDelta(e, CLS.no || clNo()), 'ann'); afterChange(); refreshPrompt(); } });
  return [`Đám mây ${e.v.length} cung · kéo nút là cung tự chia lại`, chips];
}

// ================= ĐẾM BLOCK, BẢNG THỐNG KÊ (kiểu TKB của LISP) =================
// bảng là block k 'bang-tk', gốc ở góc trên trái; e.tk = { sc: vùng đếm ({ all } | { box } | { ids }), cz: tách theo cỡ, hn: cột hình, tt: tên bảng, rows }
// bản vẽ đổi (thêm, xoá, đổi rộng cửa…) thì bảng tự đếm lại (tkFollow trong afterChange)
const isTk = (e) => !!(e && e.t === 'blk' && e.k === 'bang-tk');
const TK = Object.assign({ cz: true, hn: true }, JSON.parse(LS.getItem('sadcu-tk') || '{}'));
const saveTk = () => LS.setItem('sadcu-tk', JSON.stringify(TK));
const TK_SKIP = new Set(['bang-tk', 'ct-xem', 'ct-khung', 'ten-chi-tiet', 'cote', 'thang', 'tam-cap', 'bong-truc', 'hoa-gio']);
// đồ đếm được: block thư viện, block của tôi, cửa; bỏ ký hiệu, cote, thang, bóng trục, callout, chính bảng
const tkCountable = (e) => e.t === 'blk' && !TK_SKIP.has(e.k) && KH_DEF[e.k] == null && !(ITEM[e.k] && ITEM[e.k].ann);
const tkName = (e) => (ITEM[e.k] && ITEM[e.k].name) || (doc.blocks && doc.blocks[e.k] && doc.blocks[e.k].name) || (USERLIB[e.k] && USERLIB[e.k].name) || e.k;
const tkSize = (e) => { const r = (v) => Math.round(v || 0); if (!(e.w > 0)) return ''; if (itDoor(ITEM[e.k])) return String(r(e.w)); return e.d > 0 ? `${r(e.w)}×${r(e.d)}` : String(r(e.w)); };
const tkCatI = (cat) => { const i = LIB.findIndex((g) => g.cat === cat); return i < 0 ? 99 : i; };
const tkHas = (es) => es.some((e) => tkCountable(e) || e.bn);
// đếm: trả về các dòng { n tên, z cỡ, c số lượng, id món mẫu | x: [tên block, số lần chèn] (block của file DXF, DWG) } và id các món đã đếm
function tkCount(sc, cz, self) {
  const B = sc && sc.box, ids = sc && sc.ids ? new Set(sc.ids) : null;
  const inB = (p) => !B || (p[0] >= B[0] && p[0] <= B[2] && p[1] >= B[1] && p[1] <= B[3]);
  const rows = new Map(), imp = new Map(), hit = [];
  const row = (key, o) => { let r = rows.get(key); if (!r) { r = { ...o, c: 0 }; rows.set(key, r); } return r; };
  for (const e of doc.ents) {
    if (e.id === self || isTk(e) || !visible(e) || (ids && !ids.has(e.id))) continue;
    if (tkCountable(e)) {
      if (!inB(e.p)) continue;
      const n = tkName(e), z = cz ? tkSize(e) : '', it = ITEM[e.k];
      const r = row('b' + n + '\u0001' + z, { n, z, id: e.id, o: tkCatI(it ? it.cat : 'Của tôi') }); r.c++; hit.push(e.id);
    } else if (e.bn && e.t !== 'blk') { // block của file người khác (mở DXF, DWG): các nét cùng một lần chèn
      if (B) { const b = info(e).bb; if (!inB([(b[0] + b[2]) / 2, (b[1] + b[3]) / 2])) continue; }
      const k = e.bn + '\u0001' + (e.bi || 0); let g = imp.get(k); if (!g) { g = { bn: e.bn, bi: e.bi || 0, n: 0, bk: e.bk || 1 }; imp.set(k, g); }
      g.n++; hit.push(e.id);
    }
  }
  for (const g of imp.values()) { const r = row('x' + g.bn, { n: g.bn, z: '', x: [g.bn, g.bi], o: 98 }); r.c += Math.max(1, Math.ceil(g.n / g.bk - 1e-9)); } // copy nguyên block thì số nét gấp lên: chia lại cho số nét một block
  const out = [...rows.values()].sort((a, b) => a.o - b.o || a.n.localeCompare(b.n, 'vi') || (parseFloat(a.z) || 0) - (parseFloat(b.z) || 0) || a.z.localeCompare(b.z));
  return { rows: out.map(({ o, ...r }) => { void o; return r; }), hit };
}
const tkTot = (rows) => rows.reduce((a, r) => a + r.c, 0);
// hình mẫu của một dòng, đặt vừa ô (tâm ô ở c, rộng w, cao h)
function tkSym(r, c, w, h) {
  let list = [];
  const flat = (ns) => { for (const n of ns) { if (n.t === 'blk') flat(blkKids(n)); else if (n.t !== 'text' && n.t !== 'dim') { const { hatch, sf, fill, ho, lv, ...q } = n; void hatch; void sf; void fill; void ho; void lv; list.push(q); } } };
  if (r.id != null) { const s = byId(r.id); if (!s || s.t !== 'blk') return []; flat(blkKids({ ...s, p: [0, 0], a: 0, mx: 1 })); }
  else if (r.x) { const g = doc.ents.filter((e) => e.bn === r.x[0] && (e.bi || 0) === r.x[1]); flat(g.slice(0, Math.max(1, (g[0] && g[0].bk) || g.length)).map((e) => { const { bn, bi, bk, id, ...q } = e; void bn; void bi; void bk; void id; return q; })); } // block đã copy: chỉ lấy bộ nét của bản gốc
  if (!list.length) return [];
  const bb = [Infinity, Infinity, -Infinity, -Infinity]; for (const n of list) G.bboxSegs(G.segsOf(n), bb);
  const bw = bb[2] - bb[0], bh = bb[3] - bb[1]; if (!(bw > 0 || bh > 0)) return [];
  const k = Math.min(bw > 0 ? w / bw : Infinity, bh > 0 ? h / bh : Infinity), o = [(bb[0] + bb[2]) / 2, (bb[1] + bb[3]) / 2];
  return list.map((n) => G.transform(scaleEnt(G.transform(n, 'move', { d: [-o[0], -o[1]] }), k, k), 'move', { d: c }));
}
const TK_DEMO = { tt: 'BẢNG THỐNG KÊ', cz: true, hn: false, rows: [{ n: 'Ghế', z: '450×450', c: 6 }, { n: 'Cửa 1 cánh', z: '900', c: 2 }] };
function tkLocal(e) {
  if (e.tk && e.tk.m === 'ls') return lsLocal(e);
  const T = e.tk || TK_DEMO, u = e.u || SET.sc, th = e.th || 2.5 * u, rows = T.rows || [];
  const pad = 2 * u, rh = T.hn ? 12 * u : 7 * u, hh = 8 * u, tw = (s, b) => measureW(s, th, b);
  const cols = [{ h: 'STT', w: 10 * u, a: 'c', v: (r, i) => String(i + 1) }];
  if (T.hn) cols.push({ h: 'KÝ HIỆU', w: Math.max(20 * u, tw('KÝ HIỆU', 1) + 2 * pad), sym: 1 });
  cols.push({ h: 'TÊN', w: Math.max(30 * u, tw('TÊN', 1) + 2 * pad, ...rows.map((r) => tw(r.n) + 2 * pad)), a: 'l', v: (r) => r.n });
  if (T.cz && rows.some((r) => r.z)) cols.push({ h: 'KÍCH THƯỚC', w: Math.max(tw('KÍCH THƯỚC', 1) + 2 * pad, ...rows.map((r) => tw(r.z) + 2 * pad)), a: 'c', v: (r) => r.z });
  cols.push({ h: 'SL', w: Math.max(12 * u, tw('SL', 1) + 2 * pad, tw(String(tkTot(rows)), 1) + 2 * pad), a: 'c', v: (r) => String(r.c) });
  const Wt = cols.reduce((a, c) => a + c.w, 0), Ht = hh + rows.length * rh + hh, out = [];
  const L = (x0, y0, x1, y1) => out.push({ t: 'line', a: [x0, y0], b: [x1, y1] });
  const Tx = (x, y, s, at, b, h = th) => out.push({ t: 'text', p: [x, y], h, a: 0, s, at, ...(b ? { b: 1 } : {}) });
  Tx(Wt / 2, 2.5 * u, T.tt || 'BẢNG THỐNG KÊ', 'bc', 1, th * 1.4);
  L(0, 0, Wt, 0); L(0, -Ht, Wt, -Ht); L(0, -hh, Wt, -hh); L(0, -Ht + hh, Wt, -Ht + hh);
  for (let i = 1; i < rows.length; i++) L(0, -hh - i * rh, Wt, -hh - i * rh);
  let x = 0; const xs = [];
  for (const c of cols) { xs.push(x); x += c.w; }
  xs.forEach((x0, j) => L(x0, 0, x0, j && j < cols.length - 1 ? -Ht + hh : -Ht)); L(Wt, 0, Wt, -Ht);
  cols.forEach((c, j) => Tx(xs[j] + c.w / 2, -hh / 2, c.h, 'mc', 1));
  rows.forEach((r, i) => {
    const yc = -hh - i * rh - rh / 2;
    cols.forEach((c, j) => {
      if (c.sym) { out.push(...tkSym(r, [xs[j] + c.w / 2, yc], c.w - 2 * pad, rh - 2 * pad)); return; }
      const v = c.v(r, i); if (v) Tx(c.a === 'l' ? xs[j] + pad : xs[j] + c.w / 2, yc, v, c.a === 'l' ? 'ml' : 'mc');
    });
  });
  const yT = -Ht + hh / 2, xl = xs[xs.length - 1];
  Tx(xl / 2, yT, 'TỔNG CỘNG', 'mc', 1); Tx(xl + cols[cols.length - 1].w / 2, yT, String(tkTot(rows)), 'mc', 1);
  return out;
}
setGeo('bang-tk', (w, d, e) => tkLocal(e || {}));
const tkSig = (rows) => JSON.stringify(rows);
function tkFollow() {
  for (const e of doc.ents) {
    if (!isTk(e) || !e.tk) continue;
    const { rows } = e.tk.m === 'ls' ? lsCount(e.tk.sc, e.tk, e.id) : tkCount(e.tk.sc, e.tk.cz, e.id);
    if (tkSig(rows) === tkSig(e.tk.rows || [])) continue;
    const ne = replaceEnt(e, { ...e, tk: { ...e.tk, rows } }); if (dimPre && dimPre.doc === doc) dimPre.m.set(ne.id, ne);
  }
}
function tkCopy(T) { if (T.m === 'ls') return lsCopy(T); // chép ra để dán vào Excel, Zalo báo giá (cột cách nhau bằng tab)
  const L = [['STT', 'Tên', ...(T.cz ? ['Kích thước'] : []), 'SL'].join('\t'), ...T.rows.map((r, i) => [i + 1, r.n, ...(T.cz ? [r.z] : []), r.c].join('\t')), ['', 'Tổng cộng', ...(T.cz ? [''] : []), tkTot(T.rows)].join('\t')], s = L.join('\n');
  clipCopy(s, `Đã chép ${T.rows.length} dòng, dán vào Excel, Zalo để báo giá`);
}
function clipCopy(s, msg) {
  const ok = () => toast(msg);
  const old = () => { const ta = document.createElement('textarea'); ta.value = s; ta.style.cssText = 'position:fixed;opacity:0'; document.body.appendChild(ta); ta.select(); let r = false; try { r = document.execCommand('copy'); } catch { r = false; } ta.remove(); r ? ok() : toast('Máy chưa cho chép, thử lại trên trình duyệt khác'); };
  if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(s).then(ok, old); else old();
}
const tkScTxt = (sc) => sc && sc.box ? 'trong vùng' : sc && sc.ids ? 'trong các món đã chọn' : 'cả bản vẽ';
function tkTool(o = {}) {
  const ed = o.ed != null ? byId(o.ed) : null;
  const ls = !!o.ls, cnt = (s) => (ls ? lsCount(s, LSO) : tkCount(s, TK.cz)); // ls: bảng kê lát sàn (đếm hatch thay cho block)
  let sc = o.ids ? { ids: o.ids } : null, res = sc ? cnt(sc) : null, c0 = null, cur = null, down = null;
  if (res && !res.rows.length) { sc = null; res = null; }
  // kê lát sàn (Nam 18/12/2026: hatch sàn rồi bấm kê mà không hiện gì): mở lên là kê luôn cả bản vẽ, muốn kê vùng nhỏ thì chạm "Vùng khác" kéo khung
  if (ls && !sc && !ed) { const r = cnt({ all: 1 }); if (r.rows.length) { sc = { all: 1 }; res = r; } }
  const mkTab = (p) => ({ t: 'blk', k: 'bang-tk', p: [p[0], p[1]], a: 0, u: SET.sc, th: 2.5 * SET.sc, L: 'CHU', tk: ls ? { m: 'ls', sc, hn: LSO.hn, gp: LSO.gp, tr: LSO.tr, hh: LSO.hh, nl: LSO.nl, tt: (ed && ed.tk.tt) || 'BẢNG KÊ LÁT SÀN', rows: res.rows } : { sc, cz: TK.cz, hn: TK.hn, tt: (ed && ed.tk.tt) || 'BẢNG THỐNG KÊ', rows: res.rows } });
  const sumTxt = (rows) => (ls ? `${lsM2(lsTot(rows))} m²` : `${tkTot(rows)} block`);
  const setSc = (s) => {
    const r = ls && ed ? lsCount(s, ed.tk, ed.id) : cnt(s); c0 = null;
    if (!r.rows.length) { toast(ls ? (s.box ? 'Trong vùng này chưa có hatch sàn nào (gạch, ván, map ảnh)' : 'Bản vẽ chưa có hatch sàn nào. Hatch chạm vùng phòng trước') : s.box ? 'Trong vùng này không có block nào (cửa, đồ thư viện, block)' : 'Bản vẽ chưa có block nào'); refreshPrompt(); redraw(); return; }
    if (ed && byId(ed.id)) { snapshot(); replaceEnt(byId(ed.id), { ...byId(ed.id), tk: { ...ed.tk, sc: s, rows: r.rows } }); afterChange(); sel = new Set([ed.id]); setTool('sel'); toast(`Bảng đã ${ls ? 'kê' : 'đếm'} lại: ${sumTxt(r.rows)}`); return; }
    sc = s; res = r; refreshPrompt(); redraw();
  };
  const tog = (k) => () => { TK[k] = !TK[k]; saveTk(); if (sc) res = cnt(sc); refreshPrompt(); redraw(); };
  const lset = (ch) => () => { Object.assign(LSO, ch); saveLs(); if (sc) res = cnt(sc); refreshPrompt(); redraw(); };
  const T = {
    btn: 'dim', endKeys: true, ownDbl: true, idle: () => !sc && !c0,
    prompt: () => {
      const opt = ls ? [{ t: 'Theo phòng', on: LSO.gp, f: lset({ gp: !LSO.gp }) }, { t: 'Trừ đồ che', on: LSO.tr, f: lset({ tr: !LSO.tr }) }, { t: `Hao hụt ${LSO.hh}%`, on: LSO.hh > 0, f: () => lset({ hh: LS_HH[(LS_HH.indexOf(LSO.hh) + 1) % LS_HH.length] })() }, { t: 'Mẫu', on: LSO.hn, f: lset({ hn: !LSO.hn }) }, { t: 'Kê nẹp, len', on: LSO.nl, f: lset({ nl: !LSO.nl }) }, { t: 'Sinh nẹp, len', f: () => { nlGen(); if (sc) res = cnt(sc); refreshPrompt(); redraw(); } }]
        : [{ t: 'Theo cỡ', on: TK.cz, f: tog('cz') }, { t: 'Hình', on: TK.hn, f: tog('hn') }];
      const sw = ed ? [] : ls ? [{ t: 'Đếm block', f: () => setTool('tkb') }] : [{ t: 'Kê lát sàn', f: () => setTool('lsb') }];
      if (!sc) return [c0 ? `Chạm góc kia của vùng ${ls ? 'kê' : 'đếm'}` : ls ? `${ed ? 'Kê lại' : 'Kê lát sàn'}: kéo khung quanh các phòng cần kê (hoặc chạm 2 góc), hay chạm "Cả bản vẽ"` : `${ed ? 'Đếm lại' : 'Đếm block'}: kéo khung quanh vùng cần đếm (hoặc chạm 2 góc), hay chạm "Cả bản vẽ"`,
        [{ t: 'Cả bản vẽ', f: () => setSc({ all: 1 }) }, ...(ed ? [] : opt), ...sw, ...(ed ? [] : [{ t: 'Dim', f: () => setTool('dim') }]), finishBtn(() => setTool('sel'))]];
      return [ls ? `Kê được ${lsM2(lsTot(res.rows))} m², ${res.rows.length} dòng ${tkScTxt(sc)} · chạm chỗ đặt bảng (góc trên trái)` : `Đếm được ${tkTot(res.rows)} block, ${res.rows.length} loại ${tkScTxt(sc)} · chạm chỗ đặt bảng (góc trên trái)`,
        [...opt, { t: 'Chép số liệu', f: () => (ls ? lsCopy({ ...LSO, rows: res.rows }) : tkCopy({ cz: TK.cz, rows: res.rows })) }, { t: 'Vùng khác', f: () => { sc = null; res = null; refreshPrompt(); redraw(); } }, finishBtn(() => setTool('sel'))]];
    },
    down(sp) { down = { sp, w: toW(sp) }; },
    move(sp) { if (down && Math.hypot(sp[0] - down.sp[0], sp[1] - down.sp[1]) > 12) down.drag = true; if (sc) { snapRes = snapAt(sp); cur = snapRes.p; } else cur = toW(sp); redraw(); },
    up(sp) {
      const d = down; down = null; const w = toW(sp);
      if (sc) { const p = snapAt(sp).p; snapshot(); const e = addEnt(mkTab(p), 'ann'); afterChange(); sel = new Set([e.id]); setTool('sel'); toast(ls ? `Đã đặt bảng kê ${lsM2(lsTot(res.rows))} m². Thêm, xoá, đổi hatch là bảng tự kê lại` : `Đã đặt bảng ${tkTot(res.rows)} block. Bản vẽ đổi là bảng tự đếm lại`); return; }
      const dragged = d && Math.hypot(sp[0] - d.sp[0], sp[1] - d.sp[1]) > 12;
      const a = dragged ? d.w : c0; if (!a) { c0 = w; refreshPrompt(); redraw(); return; }
      if (Math.abs(a[0] - w[0]) < 1e-6 || Math.abs(a[1] - w[1]) < 1e-6) return;
      setSc({ box: [Math.min(a[0], w[0]), Math.min(a[1], w[1]), Math.max(a[0], w[0]), Math.max(a[1], w[1])] });
    },
    endKey() { if (c0) { c0 = null; return true; } return false; },
    undoStep() { if (c0) { c0 = null; refreshPrompt(); return true; } if (sc && !o.ids) { sc = null; res = null; refreshPrompt(); return true; } return false; },
    cancelPress() { down = null; },
    cancel() { c0 = null; down = null; },
    draw(c, V) {
      const green = isLight() ? '#0b8f55' : '#2bf598';
      const box = (B, fill) => { const a = toS([B[0], B[3]]), b = toS([B[2], B[1]]); c.save(); c.strokeStyle = green; c.lineWidth = 1.5; c.setLineDash([7, 5]); c.strokeRect(a[0], a[1], b[0] - a[0], b[1] - a[1]); if (fill) { c.fillStyle = isLight() ? 'rgba(11,143,85,.07)' : 'rgba(43,245,152,.07)'; c.fillRect(a[0], a[1], b[0] - a[0], b[1] - a[1]); } c.restore(); };
      if (!sc) { const a = down && down.drag ? down.w : c0; if (a && cur) box([Math.min(a[0], cur[0]), Math.min(a[1], cur[1]), Math.max(a[0], cur[0]), Math.max(a[1], cur[1])], true); return; }
      if (sc.box) box(sc.box, false);
      for (const id of res.hit) { const e = byId(id); if (e) drawEnt(c, V, e, { color: green, extra: 1 }); }
      if (cur) drawEnt(c, V, mkTab(cur), { color: C_PRE(), lwpx: 1 });
    },
  };
  return T;
}
function tkSelChips() {
  if (sel.size !== 1) return null; const e = byId([...sel][0]); if (!isTk(e) || !e.tk || lkd(e)) return null;
  if (e.tk.m === 'ls') return lsSelChips(e);
  const set = (tk) => { snapshot(); replaceEnt(e, { ...e, tk }); afterChange(); refreshPrompt(); redraw(); };
  const tog = (k) => () => { TK[k] = !e.tk[k]; saveTk(); const tk = { ...e.tk, [k]: !e.tk[k] }; tk.rows = tkCount(tk.sc, tk.cz, e.id).rows; set(tk); };
  const chips = [{ t: 'Theo cỡ', on: !!e.tk.cz, f: tog('cz') }, { t: 'Hình', on: !!e.tk.hn, f: tog('hn') },
    { t: 'Tên bảng', f: () => tkRename(e) }, { t: 'Chép số liệu', f: () => tkCopy(e.tk) }, { t: 'Đếm vùng khác', f: () => setTool('tkb', { ed: e.id }) }];
  return [`Bảng thống kê ${tkTot(e.tk.rows || [])} block, ${(e.tk.rows || []).length} loại ${tkScTxt(e.tk.sc)}. Bản vẽ đổi là bảng tự đếm lại`, chips];
}
function tkRename(e) {
  askText(toS(add(e.p, [0, 6 * (e.u || SET.sc)])), e.tk.tt || (e.tk.m === 'ls' ? 'BẢNG KÊ LÁT SÀN' : 'BẢNG THỐNG KÊ'), (v) => { const tt = v.replace(/\s*\n\s*/g, ' ').trim(); const x = byId(e.id); if (!tt || !x || tt === x.tk.tt) return; snapshot(); replaceEnt(x, { ...x, tk: { ...x.tk, tt } }); afterChange(); refreshPrompt(); });
}
function drawTkScope(c) { // chọn bảng: hiện vùng đang đếm
  for (const e of selEnts()) {
    if (!isTk(e) || !e.tk || !e.tk.sc || !e.tk.sc.box) continue; const B = e.tk.sc.box, a = toS([B[0], B[3]]), b = toS([B[2], B[1]]);
    c.save(); c.strokeStyle = isLight() ? '#0b8f55' : '#2bf598'; c.lineWidth = 1.5; c.setLineDash([7, 5]); c.strokeRect(a[0], a[1], b[0] - a[0], b[1] - a[1]); c.restore();
  }
}

// ================= BẢNG KÊ LÁT SÀN (Nam thêm 13/12/2026): tự kê diện tích, số viên theo mẫu gạch, ván, map ảnh trong nền =================
// dùng chung bảng sống của Đếm block: block k 'bang-tk' có e.tk.m = 'ls'; e.tk = { m, sc, tt, hn: ô mẫu, gp: theo phòng, tr: trừ đồ che, hh: % hao hụt, rows }
// mỗi dòng { k mẫu, hs, n tên vật liệu, z cỡ viên, p phòng, a diện tích mm², v số viên (đã cộng hao hụt) | null }
const LSO = Object.assign({ hn: true, gp: false, tr: false, hh: 5, nl: true }, JSON.parse(LS.getItem('sadcu-ls') || '{}'));
const saveLs = () => LS.setItem('sadcu-ls', JSON.stringify(LSO));
const LS_HH = [0, 3, 5, 7, 10, 15];
const isLsT = (e) => isTk(e) && e.tk && e.tk.m === 'ls';
const LS_SKIP = new Set(['SOLID', 'BTCT']);
const lsFloorK = (k) => !!k && (isMap(k) || /^(GACH_|SAN_|XC_)/.test(patBase(k)));
// hatch kê được: hatch chạm vùng (trừ SOLID, BTCT), hình kín có mẫu gạch, ván, map; không lấy tường, cột (layer TUONG, hatch tường)
const lsOk = (e) => { if (isWallL(e.L) || e.L === 'THACH-CAO' || e.fill === 'wall' || !isClosedEnt(e)) return false; const k = hatchOf(e); if (!k || LS_SKIP.has(k)) return false; return e.ho ? true : lsFloorK(k); };
const lsHas = (es) => es.some(lsOk);
function lsName(k) {
  if (MAPS[k]) return MAPS[k].ten.replace(/\s*\(ảnh\)$/, '');
  const b = patBase(k); let m;
  if ((m = /^XC_(\d+)X(\d+)$/.exec(b))) return `Sàn gỗ xương cá ${m[1]}x${m[2]}`;
  if ((m = /^SAN_(\d+)X(\d+)$/.exec(b))) return `Sàn gỗ ${m[1]}x${m[2]} lát so le`;
  if ((m = /^GACH_LG_(\d+)X(\d+)$/.exec(b))) return `Gạch lục giác ${m[1]}x${m[2]}`;
  if ((m = /^GACH_BH_(\d+)X(\d+)$/.exec(b))) return `Gạch cắt góc ${m[1]}x${m[2]} + viên nhân`;
  if ((m = /^GACH_(\d+)X(\d+)(_SL)?$/.exec(b))) return `Gạch ${m[1]}x${m[2]}${m[3] ? ' lát so le' : ''}`;
  return 'Hatch ' + k;
}
const lsTile = (k, hs) => { const t = tileOf(k); if (!t) return null; const f = hs || 1; return { ...t, w: t.w * f, h: t.h * f, a: t.a * f * f }; };
const lsSize = (t) => t ? `${Math.round(t.w)}×${Math.round(t.h)}` : '';
const lsPolyA = (R) => { let a = 0; for (let i = 0; i < R.length; i++) { const p = R[i], q = R[(i + 1) % R.length]; a += p[0] * q[1] - q[0] * p[1]; } return Math.abs(a) / 2; };
// diện tích một vùng hatch (mm²): vòng biên có đường nối ẩn tới lỗ nên shoelace tự trừ lỗ; tr thì trừ thêm chỗ đồ đạc che (hatch chạm vùng)
function lsArea(e, tr) {
  const R = ringOf(info(e).segs); if (R.length < 3) return 0; const A = Math.abs(ringArea(R));
  if (!tr || !e.ho) return A;
  const ms = hvMasks(e, doc.ents, 1); if (!ms.length) return A;
  try {
    const mp = globalThis.polygonClipping.difference([[...R.map((q) => [q[0], q[1]]), [R[0][0], R[0][1]]]], ...ms.map((M) => [[...M.map((q) => [q[0], q[1]]), [M[0][0], M[0][1]]]]));
    let s = 0; for (const pg of mp) pg.forEach((r, i) => { const a = lsPolyA(r.slice(0, -1)); s += i ? -a : a; }); return Math.min(A, s);
  } catch { return A; }
}
// tên phòng của vùng: ô tên phòng (tên + số) hoặc nhãn m² có tên nằm trong lòng vùng
function lsRoom(e, labs) {
  const R = e.t === 'pl' ? e.v : ringOf(info(e).segs), bb = info(e).bb;
  for (const L of labs) {
    if (L.p[0] < bb[0] || L.p[0] > bb[2] || L.p[1] < bb[1] || L.p[1] > bb[3] || !G.pointInPoly(L.p, R)) continue;
    if (isRoomTag(L)) { const ps = String(L.s != null ? L.s : KH_DEF['o-phong']).split('|'); const n = [ps[0], ps[1]].filter((x) => x && x.trim()).join(' ').trim(); if (n) return n; }
    else if (L.ar && L.ar.n) return L.ar.n.trim();
  }
  return '';
}
// nhãn vật liệu + m² trong lòng phòng (Nam 18/12/2026: hatch sàn xong thì trong phòng phải hiện chất liệu và diện tích):
// chữ liên kết ar = { k: 'e', id hatch, mt: 1, n tên vật liệu, a m² }; đổi mẫu, sửa biên là tự đổi chữ, xoá hatch là xoá nhãn (areaFollow)
const lsLabOk = (e) => !!e && e.ho && lsOk(e) && lsFloorK(hatchOf(e)); // chỉ mẫu sàn (gạch, ván, xương cá, map), hatch chéo, nét khác thì không ghi
const lsLabOf = (e) => doc.ents.find((x) => x.t === 'text' && x.ar && x.ar.mt && x.ar.id === e.id);
function lsPole(R) { // điểm nằm sâu nhất trong vùng (phòng chữ L, có cột vẫn đặt nhãn vào lòng)
  const segD = (p, a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], L = dx * dx + dy * dy, t = L ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L)) : 0; return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy); };
  const dIn = (p) => { if (!G.pointInPoly(p, R)) return -1; let d = Infinity; for (let i = 0; i < R.length; i++) d = Math.min(d, segD(p, R[i], R[(i + 1) % R.length])); return d; };
  let bb = [Infinity, Infinity, -Infinity, -Infinity]; for (const q of R) { bb = [Math.min(bb[0], q[0]), Math.min(bb[1], q[1]), Math.max(bb[2], q[0]), Math.max(bb[3], q[1])]; }
  let best = [(bb[0] + bb[2]) / 2, (bb[1] + bb[3]) / 2], bd = dIn(best), cx = best[0], cy = best[1], w = (bb[2] - bb[0]) / 2, h = (bb[3] - bb[1]) / 2;
  for (let k = 0; k < 4; k++) { // lưới thô rồi thu dần quanh chỗ tốt nhất
    for (let i = 0; i <= 12; i++) for (let j = 0; j <= 12; j++) { const p = [cx - w + 2 * w * i / 12, cy - h + 2 * h * j / 12], d = dIn(p); if (d > bd + 1e-6) { bd = d; best = p; } }
    cx = best[0]; cy = best[1]; w /= 4; h /= 4;
  }
  return best;
}
function lsLabMake(e) { const k = hatchOf(e), ar = { k: 'e', id: e.id, mt: 1, n: lsName(k), a: lsArea(e) }, p = lsPole(e.v.map((q) => [q[0], q[1]])); return { t: 'text', p: [p[0], p[1]], s: arText(ar), h: SET.txt * SET.sc, a: 0, at: 'mc', L: 'CHU', ar }; }
function lsLabAdd(es) { let n = 0; for (const e of es) if (lsLabOk(e) && !lsLabOf(e)) { addEnt(lsLabMake(e), 'text'); n++; } return n; }
function lsCount(sc, O, self) {
  const B = sc && sc.box, ids = sc && sc.ids ? new Set(sc.ids) : null, hh = +O.hh || 0;
  const labs = O.gp ? doc.ents.filter((x) => visible(x) && (isRoomTag(x) || (x.t === 'text' && x.ar && x.ar.n && !x.ar.mt))) : []; // nhãn vật liệu (mt) không phải tên phòng
  const rows = new Map(), hit = []; let noName = 0;
  const list = doc.ents.filter((e) => e.id !== self && visible(e) && (!ids || ids.has(e.id)) && lsOk(e) && (!B || (() => { const b = info(e).bb, c = [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2]; return c[0] >= B[0] && c[0] <= B[2] && c[1] >= B[1] && c[1] <= B[3]; })()));
  if (O.gp) list.sort((a, b) => { const A = info(a).bb, Bb = info(b).bb; return Bb[3] - A[3] || A[0] - Bb[0]; }); // trên xuống, trái sang
  for (const e of list) {
    const k = hatchOf(e), hs = e.hs && Math.abs(e.hs - 1) > 1e-9 ? e.hs : 1, a = lsArea(e, O.tr); if (!(a > 1)) continue;
    let p = ''; if (O.gp) { p = lsRoom(e, labs); if (!p) p = 'Vùng ' + (++noName); }
    const key = (O.gp ? p + '\u0001' : '') + k + '\u0001' + hs;
    let r = rows.get(key); if (!r) { const t = lsTile(k, hs); r = { k, hs, n: lsName(k), z: lsSize(t), p, a: 0, ta: t ? t.a : 0 }; rows.set(key, r); }
    r.a += a; hit.push(e.id);
  }
  // ngạch cửa có gán vật liệu: mỗi cỡ ngạch một dòng, số viên là số ngạch (thường một viên đá mỗi cửa)
  const inB = (e) => { if (!B) return true; const b = info(e).bb, c = [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2]; return c[0] >= B[0] && c[0] <= B[2] && c[1] >= B[1] && c[1] <= B[3]; };
  for (const e of doc.ents) {
    if (e.id === self || !visible(e) || (ids && !ids.has(e.id)) || !inB(e)) continue;
    const g = ngachOf(e); if (!g || !g.hatch || !(g.area > 1)) continue;
    const z = `${Math.round(g.w)}×${Math.round(g.tk)}`, key = '\u0002ng' + g.hatch + '\u0001' + g.hs + '\u0001' + z;
    let r = rows.get(key); if (!r) { r = { k: g.hatch, hs: g.hs, n: 'Ngạch ' + lsName(g.hatch).replace(/\s*\d+\s*[x×]\s*\d+.*$/i, '').replace(/^./, (c) => c.toLowerCase()), z, p: O.gp ? 'Ngạch cửa' : '', a: 0, ta: 0, ng: 0 }; rows.set(key, r); }
    r.a += g.area; r.ng++; hit.push(e.id);
  }
  let out = [...rows.values()];
  if (!O.gp) out.sort((a, b) => b.a - a.a);
  out = out.map(({ ta, ng, ...r }) => ({ ...r, a: Math.round(r.a), v: ng ? ng : ta ? Math.ceil(r.a / ta * (1 + hh / 100) - 1e-6) : null }));
  if (O.nl !== false) { const n = nlRows(sc, O, O.gp ? labs : []); out.push(...n.rows); hit.push(...n.hit); } // nẹp, len (m dài, số thanh)
  return { rows: out, hit };
}
const lsTot = (rows) => rows.reduce((s, r) => s + (r.nl ? 0 : r.a), 0);
const lsM2 = (a) => (a / 1e6).toFixed(2).replace('.', ',');
const LS_DEMO = { m: 'ls', tt: 'BẢNG KÊ LÁT SÀN', hn: false, hh: 5, rows: [{ k: 'GACH_600X600', n: 'Gạch 600x600', z: '600×600', a: 24.5e6, v: 72 }] };
function lsLocal(e) {
  const T = e.tk || LS_DEMO, u = e.u || SET.sc, th = e.th || 2.5 * u, all = T.rows || [], rows = all.filter((r) => !r.nl), nls = all.filter((r) => r.nl);
  const pad = 2 * u, rh = T.hn ? 10 * u : 7 * u, hh = 8 * u, tw = (s, b) => measureW(s, th, b);
  const vH = `SỐ VIÊN${T.hh ? ` (+${T.hh}%)` : ''}`;
  const cols = [{ h: 'STT', w: 10 * u, a: 'c', v: (r, i) => String(i + 1) }];
  if (T.hn) cols.push({ h: 'MẪU', w: Math.max(18 * u, tw('MẪU', 1) + 2 * pad), sym: 1 });
  if (T.gp) cols.push({ h: 'PHÒNG', w: Math.max(22 * u, tw('PHÒNG', 1) + 2 * pad, ...rows.map((r) => tw(r.p || '') + 2 * pad)), a: 'l', v: (r) => r.p || '' });
  cols.push({ h: 'VẬT LIỆU', w: Math.max(30 * u, tw('VẬT LIỆU', 1) + 2 * pad, ...rows.map((r) => tw(r.n) + 2 * pad)), a: 'l', v: (r) => r.n });
  if (rows.some((r) => r.z)) cols.push({ h: 'KÍCH THƯỚC', w: Math.max(tw('KÍCH THƯỚC', 1) + 2 * pad, ...rows.map((r) => tw(r.z) + 2 * pad)), a: 'c', v: (r) => r.z });
  cols.push({ h: 'DIỆN TÍCH (m²)', w: Math.max(tw('DIỆN TÍCH (m²)', 1) + 2 * pad, tw(lsM2(lsTot(rows)), 1) + 2 * pad), a: 'c', v: (r) => lsM2(r.a) });
  cols.push({ h: vH, w: Math.max(tw(vH, 1) + 2 * pad, 16 * u), a: 'c', v: (r) => (r.v == null ? '-' : String(r.v)) });
  const Wt = cols.reduce((a, c) => a + c.w, 0), Ht = hh + rows.length * rh + hh, out = [];
  const L = (x0, y0, x1, y1) => out.push({ t: 'line', a: [x0, y0], b: [x1, y1] });
  const Tx = (x, y, s, at, b, h = th) => out.push({ t: 'text', p: [x, y], h, a: 0, s, at, ...(b ? { b: 1 } : {}) });
  Tx(Wt / 2, 2.5 * u, T.tt || 'BẢNG KÊ LÁT SÀN', 'bc', 1, th * 1.4);
  L(0, 0, Wt, 0); L(0, -Ht, Wt, -Ht); L(0, -hh, Wt, -hh); L(0, -Ht + hh, Wt, -Ht + hh);
  for (let i = 1; i < rows.length; i++) L(0, -hh - i * rh, Wt, -hh - i * rh);
  let x = 0; const xs = []; for (const c of cols) { xs.push(x); x += c.w; }
  const ja = cols.length - 2; // cột diện tích: dòng tổng có số
  xs.forEach((x0, j) => L(x0, 0, x0, j && j < ja ? -Ht + hh : -Ht)); L(Wt, 0, Wt, -Ht);
  cols.forEach((c, j) => Tx(xs[j] + c.w / 2, -hh / 2, c.h, 'mc', 1));
  rows.forEach((r, i) => {
    const yc = -hh - i * rh - rh / 2;
    cols.forEach((c, j) => {
      if (c.sym) { // ô mẫu thu nhỏ: ô chữ nhật có đúng mẫu hatch, map của dòng, thu cho vừa vài viên
        const bw = c.w - 2 * pad, bh = rh - 2 * pad, x0 = xs[j] + pad, y0 = yc - bh / 2, t = tileOf(r.k), M = MAPS[r.k];
        const ref = t ? Math.max(t.w, t.h) * (r.hs || 1) : M ? M.tw : 0;
        const q = { t: 'pl', cl: true, sw: 1, v: [[x0, y0, 0], [x0 + bw, y0, 0], [x0 + bw, y0 + bh, 0], [x0, y0 + bh, 0]], hatch: r.k, po: [x0, y0] };
        if (ref) q.hs = (r.hs || 1) * Math.min(1, bw / (2.5 * ref)); else if (r.hs && r.hs !== 1) q.hs = r.hs;
        out.push(q); return;
      }
      const v = c.v(r, i); if (v) Tx(c.a === 'l' ? xs[j] + pad : xs[j] + c.w / 2, yc, v, c.a === 'l' ? 'ml' : 'mc');
    });
  });
  const yT = -Ht + hh / 2;
  Tx(xs[ja] / 2, yT, 'TỔNG CỘNG', 'mc', 1); Tx(xs[ja] + cols[ja].w / 2, yT, lsM2(lsTot(rows)), 'mc', 1);
  if (nls.length) { // bảng con nẹp, len ngay dưới: loại, quy cách thanh, m dài, số thanh (+ hao hụt)
    const nH = `SỐ LƯỢNG${T.hh ? ` (+${T.hh}%)` : ''}`, y0 = -Ht - 9 * u, c2 = [{ h: 'STT', w: 10 * u, a: 'c', v: (r, i) => String(i + 1) }];
    if (T.gp) c2.push({ h: 'PHÒNG', w: Math.max(22 * u, tw('PHÒNG', 1) + 2 * pad, ...nls.map((r) => tw(r.p || '-') + 2 * pad)), a: 'l', v: (r) => r.p || '-' });
    c2.push({ h: 'NẸP, LEN', w: Math.max(30 * u, tw('NẸP, LEN', 1) + 2 * pad, ...nls.map((r) => tw(r.n) + 2 * pad)), a: 'l', v: (r) => r.n, grow: 1 });
    c2.push({ h: 'QUY CÁCH', w: Math.max(tw('QUY CÁCH', 1) + 2 * pad, ...nls.map((r) => tw(r.z) + 2 * pad)), a: 'c', v: (r) => r.z });
    c2.push({ h: 'DÀI (m)', w: Math.max(tw('DÀI (m)', 1) + 2 * pad, 16 * u), a: 'c', v: (r) => nlM(r.a) });
    c2.push({ h: nH, w: Math.max(tw(nH, 1) + 2 * pad, 16 * u), a: 'c', v: (r) => `${r.v} ${NL_T[r.nl] ? NL_T[r.nl].u : ''}`.trim() });
    const w2 = c2.reduce((a, c) => a + c.w, 0); if (w2 < Wt) c2.find((c) => c.grow).w += Wt - w2;
    const W2 = Math.max(w2, Wt), rh2 = 7 * u, H2 = hh + nls.length * rh2;
    Tx(0, y0 + 2.5 * u, 'NẸP SÀN, LEN CHÂN TƯỜNG', 'bl', 1, th * 1.15);
    L(0, y0, W2, y0); L(0, y0 - hh, W2, y0 - hh); L(0, y0 - H2, W2, y0 - H2);
    for (let i = 1; i < nls.length; i++) L(0, y0 - hh - i * rh2, W2, y0 - hh - i * rh2);
    let x2 = 0; const xs2 = []; for (const c of c2) { xs2.push(x2); x2 += c.w; }
    xs2.forEach((x0) => L(x0, y0, x0, y0 - H2)); L(W2, y0, W2, y0 - H2);
    c2.forEach((c, j) => Tx(xs2[j] + c.w / 2, y0 - hh / 2, c.h, 'mc', 1));
    nls.forEach((r, i) => { const yc = y0 - hh - i * rh2 - rh2 / 2; c2.forEach((c, j) => { const v = c.v(r, i); if (v) Tx(c.a === 'l' ? xs2[j] + pad : xs2[j] + c.w / 2, yc, v, c.a === 'l' ? 'ml' : 'mc'); }); });
  }
  return out;
}
function lsCopy(T) { // chép ra dán Excel, Zalo (cột cách nhau bằng tab), diện tích dấu phẩy như bảng
  const gp = !!T.gp, hd = ['STT', ...(gp ? ['Phòng'] : []), 'Vật liệu', 'Mã mẫu', 'Kích thước', 'Diện tích (m²)', `Số viên${T.hh ? ` (+${T.hh}%)` : ''}`];
  const fr = T.rows.filter((r) => !r.nl), nr = T.rows.filter((r) => r.nl);
  const L = [hd.join('\t'), ...fr.map((r, i) => [i + 1, ...(gp ? [r.p] : []), r.n, r.k, r.z, lsM2(r.a), r.v == null ? '' : r.v].join('\t')), ['', ...(gp ? [''] : []), 'Tổng cộng', '', '', lsM2(lsTot(T.rows)), ''].join('\t')];
  if (nr.length) L.push('', ['STT', ...(gp ? ['Phòng'] : []), 'Nẹp, len', 'Quy cách', 'Dài (m)', `Số lượng${T.hh ? ` (+${T.hh}%)` : ''}`, 'Đơn vị'].join('\t'), ...nr.map((r, i) => [i + 1, ...(gp ? [r.p || '-'] : []), r.n, r.z, nlM(r.a), r.v, NL_T[r.nl] ? NL_T[r.nl].u : ''].join('\t')));
  clipCopy(L.join('\n'), `Đã chép ${T.rows.length} dòng, dán vào Excel, Zalo để báo giá`);
}
function lsSelChips(e) {
  const set = (tk) => { snapshot(); replaceEnt(e, { ...e, tk }); afterChange(); refreshPrompt(); redraw(); };
  const upd = (ch) => { Object.assign(LSO, ch); saveLs(); const tk = { ...e.tk, ...ch }; tk.rows = lsCount(tk.sc, tk, e.id).rows; set(tk); };
  const hh = e.tk.hh || 0, nx = LS_HH[(LS_HH.indexOf(hh) + 1) % LS_HH.length];
  const chips = [{ t: 'Theo phòng', on: !!e.tk.gp, f: () => upd({ gp: !e.tk.gp }) }, { t: 'Trừ đồ che', on: !!e.tk.tr, f: () => upd({ tr: !e.tk.tr }) }, { t: `Hao hụt ${hh}%`, on: hh > 0, f: () => upd({ hh: nx }) },
    { t: 'Mẫu', on: !!e.tk.hn, f: () => upd({ hn: !e.tk.hn }) }, { t: 'Kê nẹp, len', on: e.tk.nl !== false, f: () => upd({ nl: e.tk.nl === false }) }, nlChip(), { t: 'Tên bảng', f: () => tkRename(e) }, { t: 'Chép số liệu', f: () => lsCopy(e.tk) }, { t: 'Kê vùng khác', f: () => setTool('lsb', { ed: e.id }) }];
  return [`Bảng kê lát sàn ${lsM2(lsTot(e.tk.rows || []))} m², ${(e.tk.rows || []).length} dòng ${tkScTxt(e.tk.sc)}. Thêm, xoá, đổi mẫu hatch là bảng tự kê lại`, chips];
}

// ================= NẸP SÀN, LEN CHÂN TƯỜNG (Nam thêm 13/12/2026): tự sinh từ biên các vùng hatch sàn =================
// nẹp: hai vùng sàn chạm nhau, có gỗ mà khác loại (gỗ - gạch, đá) → nẹp kim loại; hai phòng cùng gỗ → nẹp T (nhựa hoặc kim loại, chip) ở cạnh chung, lỗ cửa;
// gỗ ra cửa mà bên kia không có sàn → nẹp kết thúc; gạch - gạch không nẹp. Cửa có ngạch: phía gỗ có nẹp kim loại sát mép ngạch.
// len: cạnh vùng sàn không giáp sàn khác, trừ lỗ cửa. Loại len theo sàn (gỗ: len gỗ, nhựa; gạch: len gạch nổi, âm, nẹp nhựa), đổi theo phòng (e.lent trên hatch).
// kết quả là nét thật (line) layer NEP, LEN có e.nl = { k loại, h id sàn, h2 id sàn bên kia }, nhãn loại nẹp là chữ e.nl.lab; sửa, xoá như nét thường, bảng kê lát sàn tự cộng
const NL_T = {
  'len-go': { n: 'Len gỗ', L: 'LEN', bar: 2400, u: 'thanh' },
  'len-nhua': { n: 'Len nhựa', L: 'LEN', bar: 2400, u: 'thanh' },
  'len-gach': { n: 'Len gạch nổi', L: 'LEN', bar: 600, u: 'viên' },
  'len-gacham': { n: 'Len gạch âm', L: 'LEN', bar: 600, u: 'viên' },
  'len-np': { n: 'Nẹp nhựa chân tường', L: 'LEN', bar: 2500, u: 'thanh' },
  'nep-kl': { n: 'Nẹp kim loại gỗ - gạch, đá', L: 'NEP', bar: 2700, u: 'thanh', ci: 5, lab: 'NẸP KL', s: 'Nẹp KL' },
  'nep-tn': { n: 'Nẹp T nhựa gỗ - gỗ', L: 'NEP', bar: 2700, u: 'thanh', ci: 6, lab: 'NẸP T NHỰA', s: 'Nẹp T nhựa' },
  'nep-tk': { n: 'Nẹp T kim loại gỗ - gỗ', L: 'NEP', bar: 2700, u: 'thanh', ci: 6, lab: 'NẸP T KL', s: 'Nẹp T KL' },
  'nep-kt': { n: 'Nẹp kết thúc kim loại', L: 'NEP', bar: 2700, u: 'thanh', ci: 5, lab: 'NẸP KẾT THÚC', s: 'Nẹp kết thúc' },
};
const NL_LEN = { go: ['len-go', 'len-nhua', 'none'], gach: ['len-gach', 'len-gacham', 'len-np', 'none'], khac: ['none', 'len-nhua', 'len-go'] };
const NLO = Object.assign({ gg: 'nep-tn' }, JSON.parse(LS.getItem('sadcu-nl') || '{}'));
const saveNl = () => LS.setItem('sadcu-nl', JSON.stringify(NLO));
const isNl = (e) => !!(e && (e.L === 'NEP' || e.L === 'LEN') && (e.t === 'line' || (e.t === 'pl' && !e.cl)) && !(e.nl && e.nl.lab));
const nlKind = (e) => (e.nl && NL_T[e.nl.k] ? e.nl.k : e.L === 'NEP' ? 'nep-kl' : 'len-nhua'); // nét vẽ tay trên layer NEP, LEN cũng được kê
const nlName = (k) => (NL_T[k] ? NL_T[k].n : k);
// nhóm vật liệu sàn: gỗ (xương cá, ván, map gỗ), gạch (gạch, đá, terrazzo, kitkat), khác (cỏ, sỏi, thảm…)
function nlGrp(k) {
  if (!k) return 'khac'; const M = MAPS[k];
  if (M) return M.nhom === 'go' ? 'go' : M.nhom === 'gach' || /TERRAZZO|BE_TONG/.test(k) ? 'gach' : /GO|GỖ|SAN|XC/i.test(k + ' ' + (M.ten || '')) ? 'go' : M.nhom === 'toi' ? 'gach' : 'khac';
  const b = patBase(k); return /^(XC_|SAN_)/.test(b) ? 'go' : /^GACH_/.test(b) ? 'gach' : 'khac';
}
const nlLenOf = (e) => e.lent || NL_LEN[nlGrp(hatchOf(e))][0];
const nlLen = (e) => { if (e.t === 'line') return dist(e.a, e.b); let s = 0; for (let i = 1; i < e.v.length; i++) s += dist(e.v[i - 1], e.v[i]); return s; };
// gộp các khoảng [t0, t1] chồng nhau
const nlUnion = (I) => { I = I.filter((x) => x[1] > x[0]).sort((a, b) => a[0] - b[0]); const o = []; for (const x of I) { const l = o[o.length - 1]; if (l && x[0] <= l[1] + 1) l[1] = Math.max(l[1], x[1]); else o.push([...x]); } return o; };
const nlMinus = (L, I) => { const o = []; let t = 0; for (const [a, b] of nlUnion(I)) { if (a > t) o.push([t, Math.min(a, L)]); t = Math.max(t, b); } if (t < L) o.push([t, L]); return o; };
// cạnh của một vùng sàn (bỏ đường nối ẩn tới lỗ: cạnh đi và về trùng nhau)
function nlEdges(e) {
  const R = ringOf(info(e).segs), n = R.length, E = [], key = (p, q) => `${Math.round(p[0])},${Math.round(p[1])}|${Math.round(q[0])},${Math.round(q[1])}`, ks = new Set();
  for (let i = 0; i < n; i++) ks.add(key(R[i], R[(i + 1) % n]));
  for (let i = 0; i < n; i++) {
    const a = R[i], b = R[(i + 1) % n], L = dist(a, b); if (L < 5 || ks.has(key(b, a))) continue;
    const u = mul(sub(b, a), 1 / L); E.push({ a, b, L, u, n: [-u[1], u[0]] });
  }
  return { R, E };
}
const NL_TOL = 40; // hai vùng sàn cách nhau dưới 40 mm (một nét chia) là giáp nhau; cách một vách là hai phòng riêng, mỗi bên có len
function nlBuild() {
  const F = doc.ents.filter((e) => visible(e) && lsOk(e) && !(e.L === 'NEP' || e.L === 'LEN')).map((e) => ({ e, g: nlGrp(hatchOf(e)), ...nlEdges(e) }));
  const doors = doc.ents.filter((d) => visible(d) && isSwingDoor(d));
  const out = [], P = (E, t) => add(E.a, mul(E.u, t));
  const floorAt = (p, not) => { for (const f of F) { if (f === not) continue; const b = info(f.e).bb; if (p[0] < b[0] || p[0] > b[2] || p[1] < b[1] || p[1] > b[3]) continue; if (G.pointInPoly(p, f.R)) return f; } return null; };
  const nepK = (g1, g2) => (g1 === 'go' && g2 === 'go' ? NLO.gg : (g1 === 'go') !== (g2 === 'go') ? (g1 && g2 ? 'nep-kl' : 'nep-kt') : null);
  const put = (k, a, b, h, h2, lp) => { if (dist(a, b) < 30) return; out.push({ t: 'line', a: [a[0], a[1]], b: [b[0], b[1]], L: NL_T[k].L, nl: { k, h, ...(h2 != null ? { h2 } : {}), ...(lp ? { lp } : {}) } }); };
  const lpAt = (Q, y) => { const p = Q(0, y); return [Math.round(p[0]), Math.round(p[1])]; }; // nhãn nẹp ở cửa: đặt ra ngoài lòng tường, phía sàn gỗ
  for (const f of F) {
    const lk = nlLenOf(f.e);
    for (const E of f.E) {
      const busy = [];
      // giáp vùng sàn khác (cạnh song song, sát nhau): nẹp nếu cần, không len
      for (const o of F) {
        if (o === f) continue; const b = info(o.e).bb, bb = [Math.min(E.a[0], E.b[0]) - NL_TOL, Math.min(E.a[1], E.b[1]) - NL_TOL, Math.max(E.a[0], E.b[0]) + NL_TOL, Math.max(E.a[1], E.b[1]) + NL_TOL];
        if (b[0] > bb[2] || b[2] < bb[0] || b[1] > bb[3] || b[3] < bb[1]) continue;
        for (const E2 of o.E) {
          if (Math.abs(crs(E.u, E2.u)) > 0.01 || Math.abs(dot(sub(E2.a, E.a), E.n)) > NL_TOL) continue;
          const t0 = dot(sub(E2.a, E.a), E.u), t1 = dot(sub(E2.b, E.a), E.u), lo = Math.max(0, Math.min(t0, t1)), hi = Math.min(E.L, Math.max(t0, t1));
          if (hi - lo < 5) continue;
          { const m = P(E, (lo + hi) / 2), g = Math.abs(dot(sub(E2.a, E.a), E.n)), nf = G.pointInPoly(add(m, mul(E.n, 30)), f.R) ? E.n : mul(E.n, -1); // hai vùng phải nằm hai phía cạnh (vùng chồng nhau thì bỏ)
            if (!G.pointInPoly(add(m, mul(nf, -(g + 30))), o.R) || G.pointInPoly(add(m, mul(nf, 30)), o.R)) continue; }
          busy.push([lo, hi]);
          if (f.e.id < o.e.id) { const k = nepK(f.g, o.g); if (k) put(k, P(E, lo), P(E, hi), f.e.id, o.e.id); }
        }
      }
      // lỗ cửa đi: không len (nẹp cửa sinh riêng bên dưới)
      for (const d of doors) {
        const ux = dir(d.a || 0), uy = perp(ux);
        if (Math.abs(dot(E.u, ux)) < 0.02) { // sàn tràn qua cửa không ngạch: hai má lỗ cửa (dài bằng dày tường) không len
          const xa = dot(sub(E.a, d.p), ux); if (Math.abs(Math.abs(xa) - d.w / 2) > 15) continue;
          const ya = dot(sub(E.a, d.p), uy), s = dot(E.u, uy), ta = (-d.tk - 5 - ya) / s, tb = (5 - ya) / s;
          const lo = Math.max(0, Math.min(ta, tb)), hi = Math.min(E.L, Math.max(ta, tb)); if (hi > lo) busy.push([lo, hi]); continue;
        }
        if (Math.abs(dot(E.u, uy)) > 0.02) continue;
        const ya = dot(sub(E.a, d.p), uy); if (ya < -d.tk - NL_TOL || ya > NL_TOL) continue;
        const xa = dot(sub(E.a, d.p), ux), s = dot(E.u, ux), x0 = -d.w / 2, x1 = d.w / 2, ta = (x0 - xa) / s, tb = (x1 - xa) / s;
        const lo = Math.max(0, Math.min(ta, tb)), hi = Math.min(E.L, Math.max(ta, tb)); if (hi > lo) busy.push([lo, hi]);
      }
      if (lk === 'none') continue;
      for (const [lo, hi] of nlMinus(E.L, busy)) put(lk, P(E, lo), P(E, hi), f.e.id);
    }
  }
  // nẹp ở lỗ cửa: sàn hai bên cửa
  for (const d of doors) {
    const ux = dir(d.a || 0), uy = perp(ux), Q = (x, y) => add(d.p, add(mul(ux, x), mul(uy, y))), w = d.w / 2;
    const fa = floorAt(Q(0, 150)), fb = floorAt(Q(0, -d.tk - 150));
    if (d.ng) { // có ngạch: phía gỗ có nẹp kim loại sát mép ngạch
      if (fa && fa.g === 'go') put('nep-kl', Q(-w, 0), Q(w, 0), fa.e.id, null, lpAt(Q, 1));
      if (fb && fb.g === 'go') put('nep-kl', Q(-w, -d.tk), Q(w, -d.tk), fb.e.id, null, lpAt(Q, -d.tk - 1));
      continue;
    }
    if (!fa && !fb) continue;
    const k = nepK(fa ? fa.g : null, fb ? fb.g : null); if (!k) continue;
    const m = fa && fa.g === 'go' ? fa : fb, o = m === fa ? fb : fa;
    put(k, Q(-w, -d.tk / 2), Q(w, -d.tk / 2), m.e.id, o ? o.e.id : null, m === fa ? lpAt(Q, 1) : lpAt(Q, -d.tk - 1));
  }
  return out;
}
// nhãn loại nẹp: chữ nhỏ dọc nét, layer NEP
function nlLabel(e) {
  const T = NL_T[e.nl.k]; if (!T || !T.lab) return null; const L = dist(e.a, e.b), u = SET.sc; if (L < 6 * u) return null;
  let a = ang(sub(e.b, e.a)); if (a > Q90 + 1e-6) a -= Math.PI; if (a <= -Q90 + 1e-6) a += Math.PI;
  let n = perp(dir(a)), h = 1.8 * u, p = mid(e.a, e.b);
  if (e.nl.lp) { const M = mid(e.a, e.b), v = sub(e.nl.lp, M), s = dot(v, n) < 0 ? -1 : 1; n = mul(n, s); p = add(M, mul(n, Math.abs(dot(v, n)))); } // nẹp ở cửa: nhãn ra phía sàn gỗ, ngoài lòng tường
  return { t: 'text', p: add(p, mul(n, 1.2 * u + h / 2)), h, a, s: T.lab, at: 'mc', L: 'NEP', ci: T.ci, nl: { lab: 1, of: e.id } };
}
// sinh lại hết nẹp, len tự sinh (giữ nét vẽ tay trên layer NEP, LEN)
function nlGen() {
  const ns = nlBuild();
  const oldN = doc.ents.filter((e) => e.nl).length;
  if (!ns.length && !oldN) { toast(lsHas(doc.ents) ? 'Không có cạnh sàn nào cần nẹp, len' : 'Chưa có hatch sàn nào. Hatch chạm vùng phòng (gạch, ván, map ảnh) trước'); return; }
  snapshot(); doc.ents = doc.ents.filter((e) => !e.nl);
  if (!doc.layers.NEP) ensureLayer('NEP'); if (!doc.layers.LEN) ensureLayer('LEN');
  for (const n of ns) { if (NL_T[n.nl.k].ci) n.ci = NL_T[n.nl.k].ci; const e = addEnt(n); const t = nlLabel(e); if (t) addEnt(t); }
  afterChange(); refreshPrompt(); redraw();
  const sum = (L) => ns.filter((n) => n.L === L).reduce((s, n) => s + nlLen(n), 0), m = (v) => (v / 1000).toFixed(1).replace('.', ',');
  toast(`Đã sinh len ${m(sum('LEN'))} m, nẹp ${m(sum('NEP'))} m. Bảng kê lát sàn tự cộng; sửa hatch, cửa thì bấm Nẹp, len lần nữa`);
}
function nlRetype(es, k) { // đổi loại các nét nẹp, len; nhãn đi theo
  snapshot();
  for (const e0 of es) {
    const e = byId(e0.id); if (!e) continue; const T = NL_T[k], n = { ...e, nl: { ...(e.nl || {}), k }, L: T.L }; if (T.ci) n.ci = T.ci; else delete n.ci;
    replaceEnt(e, n); doc.ents = doc.ents.filter((x) => !(x.nl && x.nl.lab && x.nl.of === e.id)); const t = n.t === 'line' && nlLabel(n); if (t) addEnt(t);
  }
  afterChange(); refreshPrompt(); redraw();
}
function nlLayers(on) { for (const L of ['NEP', 'LEN']) { ensureLayer(L); doc.layers[L].on = on; } saveDoc(); if (!$('pLop').hidden) renderLayers(); refreshPrompt(); redraw(); toast(on ? 'Đã hiện nẹp, len' : 'Đã ẩn nẹp, len (bật lại ở chip hoặc bảng layer)'); }
const nlShown = () => ['NEP', 'LEN'].some((L) => doc.layers[L] && doc.layers[L].on !== false);
const nlChip = () => ({ t: 'Nẹp, len', f: () => nlGen() });
function nlSelChips() {
  const es = selEnts(); if (!es.length || es.some((e) => lkd(e))) return null;
  if (es.every(isNl)) { // chọn nét nẹp, len: đổi loại
    const ks = new Set(es.map(nlKind)), k = ks.size === 1 ? [...ks][0] : null, len = es.every((e) => e.L === 'LEN');
    const opts = len ? ['len-go', 'len-nhua', 'len-gach', 'len-gacham', 'len-np'] : ['nep-kl', 'nep-tn', 'nep-tk', 'nep-kt'];
    const chips = es.every((e) => e.L === 'LEN') || es.every((e) => e.L === 'NEP') ? opts.map((x) => ({ t: NL_T[x].s || nlName(x), on: k === x, f: () => { if (x === 'nep-tn' || x === 'nep-tk') { NLO.gg = x; saveNl(); } nlRetype(es, x); } })) : [];
    chips.push({ t: 'Sinh lại nẹp, len', f: () => nlGen() }, { t: 'Ẩn nẹp, len', f: () => nlLayers(false) });
    const m = (es.reduce((s, e) => s + nlLen(e), 0) / 1000).toFixed(2).replace('.', ',');
    return [`${k ? NL_T[k].s || nlName(k) : 'Nẹp, len'} ${m} m · chạm loại để đổi`, chips];
  }
  const fs = es.filter((e) => lsOk(e) && !lkd(e)); if (!fs.length || fs.length !== es.length) return null;
  const g = nlGrp(hatchOf(fs[0])), same = fs.every((e) => nlGrp(hatchOf(e)) === g), cur = nlLenOf(fs[0]);
  const chips = [];
  if (same) { const L = NL_LEN[g], nx = L[(L.indexOf(cur) + 1) % L.length]; chips.push({ t: cur === 'none' ? 'Không len' : nlName(cur), on: cur !== 'none', f: () => {
    snapshot(); for (const e of fs) { const n = { ...e }; if (nx === NL_LEN[g][0]) delete n.lent; else n.lent = nx; replaceEnt(e, n); }
    const ids = new Set(fs.map((e) => e.id)), had = doc.ents.some((x) => x.nl && x.L === 'LEN' && ids.has(x.nl.h));
    if (had) { doc.ents = doc.ents.filter((x) => !(x.nl && x.L === 'LEN' && ids.has(x.nl.h))); for (const n of nlBuild()) if (n.L === 'LEN' && ids.has(n.nl.h)) addEnt(n); } // sinh lại len của phòng này
    afterChange(); refreshPrompt(); redraw(); toast(nx === 'none' ? 'Phòng này không len' : `Phòng này dùng ${nlName(nx).toLowerCase()}`);
  } }); }
  chips.push(nlChip());
  if (doc.ents.some((e) => e.nl)) chips.push(nlShown() ? { t: 'Ẩn nẹp, len', f: () => nlLayers(false) } : { t: 'Hiện nẹp, len', f: () => nlLayers(true) });
  return [`Sàn ${g === 'go' ? 'gỗ' : g === 'gach' ? 'gạch, đá' : patLabel(hatchOf(fs[0]))} · chạm chip len để đổi len của phòng`, chips];
}
// kê nẹp, len cho bảng kê lát sàn: theo loại (theo phòng thì len tách theo phòng)
function nlRows(sc, O, labs) {
  const B = sc && sc.box, ids = sc && sc.ids ? new Set(sc.ids) : null, hh = +O.hh || 0, rows = new Map(), hit = [];
  for (const e of doc.ents) {
    if (!isNl(e) || !visible(e)) continue;
    if (ids && !ids.has(e.id) && !(e.nl && (ids.has(e.nl.h) || ids.has(e.nl.h2)))) continue;
    if (B) { const m = e.t === 'line' ? mid(e.a, e.b) : e.v[0]; if (m[0] < B[0] || m[0] > B[2] || m[1] < B[1] || m[1] > B[3]) continue; }
    const k = nlKind(e), T = NL_T[k]; let p = '';
    if (O.gp && e.L === 'LEN' && e.nl && e.nl.h != null) { const h = byId(e.nl.h); p = (h && lsRoom(h, labs)) || ''; }
    const key = 'nl' + p + '\u0001' + k; let r = rows.get(key);
    if (!r) { r = { nl: k, n: T.n, p, z: `${T.u} ${T.bar}`, a: 0 }; rows.set(key, r); }
    r.a += nlLen(e); hit.push(e.id);
  }
  const ord = Object.keys(NL_T);
  return { rows: [...rows.values()].sort((a, b) => ord.indexOf(a.nl) - ord.indexOf(b.nl) || (a.p || '').localeCompare(b.p || '', 'vi')).map((r) => ({ ...r, a: Math.round(r.a), v: Math.ceil(r.a / NL_T[r.nl].bar * (1 + hh / 100) - 1e-6) })), hit };
}
const nlM = (a) => (a / 1000).toFixed(2).replace('.', ',');

const TOOLS = {
  col: colTool, tc: tcTool, wallax: (o) => WA.m === 'cn' && !o.ax ? wallRectTool() : wallAxTool(), mprop: mpropTool, dimcut: dimCutTool, dimang: dimAngTool, dimrad: dimRadTool, dimq: dimQTool, level: levelTool, axis: gridTool, giong: giongTool, thuoc: thuocTool, callout: calloutTool, xwin: xwinTool, cloud: cloudTool, slope: hdTool, tkb: tkTool, lsb: (o) => tkTool({ ...o, ls: 1 }), stair: stairTool, place: placeTool, so: () => placeTool({ k: 'tag-so' }), leader: leaderTool, sel: selTool, line: () => lineTool('line'), wall: () => lineTool('wall'), rect: rectTool, tbox: () => rectTool({ cut: 1 }), circle: circleTool, arc: arcTool, text: textTool, dim: dimTool, measure: measureTool, hvung: hvTool, dovl: (o) => hvTool({ ...o, vl: 1 }),
  xf: xformTool, renum: renumTool, hporg: hporgTool, offset: offsetTool, fillet: filletTool, len: lenTool, side: sideTool, rsize: rsizeTool, trim: (o) => o.ext || o.tap ? trimTool(o) : rectTool({ cut: 1 }), brk: breakTool, stretch: stretchTool, array: arrayTool,
};

// ================= THANH LỆNH NGỮ CẢNH =================
const LT_ORDER = ['', 'dash', 'hidden', 'dashlong', 'dot', 'dotdense', 'dashdot', 'center', 'dashdotdot', 'phantom'];
const LT_NAME = { '': 'Nét liền', dash: 'Nét đứt', hidden: 'Đứt ngắn (khuất)', dashlong: 'Gạch dài', dot: 'Chấm tròn', dotdense: 'Chấm dày', dashdot: 'Chấm gạch (trục)', center: 'Gạch dài gạch ngắn (tâm)', dashdotdot: 'Gạch 2 chấm', phantom: 'Gạch dài 2 chấm' };
// bảng chọn kiểu nét + tỷ lệ nét (nhân thêm trên tỷ lệ bản vẽ)
// nét khuất (đứt, chấm) → layer NET-KHUAT 0.18; nét trục / tâm (gạch chấm) → NET-TRUC 0.13 màu đỏ; về nét liền thì trả lại NOI-THAT
const LT_KHUAT = new Set(['dash', 'hidden', 'dashlong', 'dot', 'dotdense']), LT_TRUC = new Set(['dashdot', 'center', 'dashdotdot', 'phantom']);
function ltLayer(n, k) {
  if (!['line', 'pl', 'rect', 'circle', 'arc'].includes(n.t) || isWallL(n.L)) return;
  const L = LT_KHUAT.has(k) ? 'NET-KHUAT' : LT_TRUC.has(k) ? 'NET-TRUC' : (n.L === 'NET-KHUAT' || n.L === 'NET-TRUC') ? 'NOI-THAT' : null;
  if (L && L !== n.L) { n.L = L; ensureLayer(L); delete n.lw; }
}
function ltPick(anchor) {
  const old = $('ltpick'); if (old) { old.remove(); return; }
  const es0 = () => selEnts().filter((e) => !lkd(e) && e.t !== 'dim' && e.t !== 'text'); if (!es0().length) return;
  const box = document.createElement('div'); box.id = 'ltpick'; box.className = 'ltpick';
  const set = (fn) => { snapshot(); for (const e of es0()) { const n = { ...e }; fn(n); replaceEnt(e, n); } afterChange(); };
  const cur = () => es0()[0].lt || '';
  const rows = document.createElement('div'); rows.className = 'lt-rows'; box.append(rows);
  const paint = () => {
    rows.innerHTML = '';
    for (const k of LT_ORDER) {
      const b = document.createElement('button'); b.type = 'button'; if (k === cur()) b.className = 'on';
      const cv = document.createElement('canvas'), Wd = 104, Hd = 12, dpr = Math.min(2, devicePixelRatio || 1); cv.width = Wd * dpr; cv.height = Hd * dpr; cv.style.width = Wd + 'px'; cv.style.height = Hd + 'px';
      const c = cv.getContext('2d'); c.scale(dpr, dpr); c.strokeStyle = '#344054'; c.lineWidth = 1.6; c.lineCap = k && LTYPES[k].pat.includes(0) ? 'round' : 'butt';
      c.setLineDash(k ? LTYPES[k].pat.map((x) => Math.max(Math.abs(x) * 3.2, x === 0 ? 0.01 : 1)) : []); c.beginPath(); c.moveTo(4, Hd / 2); c.lineTo(Wd - 4, Hd / 2); c.stroke();
      b.title = LT_NAME[k]; b.append(cv); b.onclick = () => { set((n) => { if (k) n.lt = k; else delete n.lt; ltLayer(n, k); }); paint(); };
      rows.append(b);
    }
  };
  paint();
  const bar = document.createElement('div'); bar.className = 'hp-bar'; const lab = document.createElement('span');
  const show = () => { const v = es0()[0].lts || 1; lab.textContent = '×' + (v >= 1 ? v : '1/' + Math.round(1 / v)); };
  for (const [t, f] of [['−', 0.5], ['+', 2]]) { const b = document.createElement('button'); b.type = 'button'; b.textContent = t; b.onclick = () => { set((n) => { const v = Math.min(16, Math.max(1 / 16, (n.lts || 1) * f)); if (Math.abs(v - 1) < 1e-9) delete n.lts; else n.lts = v; }); show(); }; bar.append(b); if (f < 1) bar.append(lab); }
  show(); box.append(bar);
  document.body.append(box);
  const r = anchor.getBoundingClientRect(), bw = box.offsetWidth;
  box.style.left = Math.max(8, Math.min(innerWidth - bw - 8, r.left + r.width / 2 - bw / 2)) + 'px'; box.style.top = Math.max(8, r.top - box.offsetHeight - 10) + 'px';
}
const LT_ICON = { '': 'M3 12h18', dash: 'M3 12h4.5M9.75 12h4.5M16.5 12H21', dot: 'M3.5 12h.01M7.5 12h.01M11.5 12h.01M15.5 12h.01M19.5 12h.01', dashdot: 'M3 12h6M11.5 12h.01M14 12h7' };
function grpExpand() { // chọn 1 món trong nhóm là chọn cả nhóm
  const g = new Set(); for (const e of selEnts()) if (e.gid) g.add(e.gid); if (!g.size) return;
  for (const e of doc.ents) if (e.gid && g.has(e.gid)) sel.add(e.id);
}
function updCtx() {
  grpExpand(); setTimeout(hpAutoSel, 0);
  if (plPick && !sel.has(plPick.id)) plPick = null;
  const show = sel.size > 0 && (!tool || tool.btn === 'sel' || (tool.idle && tool.idle())) && !(tool && tool.grips === false);
  $('ctx').hidden = !show;
  if (show) {
    const es = selEnts(), lk = es.every((e) => lkd(e));
    $('ctx').classList.toggle('locked', lk);
    const lb = $('ctx').querySelector('[data-cmd="lock"]'); lb.classList.toggle('on', lk); lb.title = lk ? 'Mở khoá' : 'Khoá (chống chạm nhầm)'; 
    lb.querySelector('svg').innerHTML = lk ? '<rect x="5" y="10.5" width="14" height="10" rx="2.5"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/>' : '<rect x="5" y="10.5" width="14" height="10" rx="2.5"/><path d="M8 10.5V8a4 4 0 0 1 7.6-1.8"/>';
    const ord = [...sel].map((id) => es.find((e) => e.id === id)).filter(Boolean);
    const bOk = ord.length === 2 && !lk && canBool(ord[0], ord[1]), mOk = !lk && !bOk && multiUnionOk(ord);
    for (const n of $('ctx').querySelectorAll('.bool')) n.hidden = !(bOk || (mOk && n.dataset.cmd === 'b-union'));
    $('ctx').querySelector('[data-cmd="offset"]').hidden = es.length !== 1; // nhiều vật: bỏ offset
    $('ctx').querySelector('[data-cmd="explode"]').hidden = lk || !es.some(canExplode);
    $('ctx').querySelector('[data-cmd="array"]').hidden = lk;
    $('ctx').querySelector('[data-cmd="join"]').hidden = lk || !canJoin(es);
    const gids = new Set(es.map((e) => e.gid || 0)); const oneGrp = gids.size === 1 && !gids.has(0);
    $('ctx').querySelector('[data-cmd="grp"]').hidden = true; $('ctx').querySelector('[data-cmd="ungrp"]').hidden = true; void oneGrp; // nhóm nằm trên vòng nút quanh hình
    $('ctx').querySelector('[data-cmd="mkblk"]').hidden = !!BE || lk || !es.length || (es.length === 1 && es[0].t === 'blk');
    $('ctx').querySelector('[data-cmd="bedit"]').hidden = !!BE || lk || es.length !== 1 || !beCanEdit(es[0]);
    const lts = new Set(es.map((e) => e.lt || '')); const lt = lts.size === 1 ? [...lts][0] : ''; $('ltIc').innerHTML = `<path d="${LT_ICON[lt] || LT_ICON.dash}"${lt === 'dot' ? ' stroke-width="2.6"' : ''}/>`;
  }
}
// chọn đúng một vùng sàn (hatch chạm vùng, đổ vật liệu mẫu sàn, map): tự mở bảng map, chọn cái khác là đổi luôn (Nam 18/12/2026); bỏ chọn thì bảng tự đóng
let hpAuto = null;
function hpAutoSel() {
  const one = sel.size === 1 ? byId([...sel][0]) : null, hp = $('hpick');
  const ok = one && one.ho && one.t === 'pl' && !lkd(one) && lsFloorK(hatchOf(one)) && (!tool || tool.btn === 'sel');
  if (ok) { if (one.id !== hpAuto) { hpAuto = one.id; if (hp && !hp.dataset.tool) hp.remove(); if (!$('hpick')) hatchPick(); } return; }
  if (hpAuto != null) { if (hp && !hp.dataset.tool) { hp.remove(); redraw(); } hpAuto = null; }
}
// chọn mẫu hatch cho hình kín đang chọn
// bảng nổi kéo dời được (thanh trên cùng) và co giãn được (góc dưới phải); nhớ chỗ + cỡ cho lần sau
function panelize(box, key, def) {
  const K = 'sadcu-panel-' + key; let st = {}; try { st = JSON.parse(localStorage.getItem(K) || '{}') || {}; } catch { st = {}; }
  const grab = document.createElement('i'); grab.className = 'pn-grab'; grab.title = 'Kéo để dời bảng'; box.prepend(grab);
  const gz = document.createElement('i'); gz.className = 'pn-size'; gz.title = 'Kéo để đổi cỡ bảng'; box.append(gz);
  const size = () => { box.style.width = Math.min(innerWidth - 16, Math.max(def.minW, st.w || def.w)) + 'px'; box.style.height = Math.min(innerHeight - 16, Math.max(def.minH, st.h || def.h)) + 'px'; };
  const place = () => { if (st.x == null) return; box.style.left = Math.max(4, Math.min(innerWidth - box.offsetWidth - 4, st.x)) + 'px'; box.style.top = Math.max(4, Math.min(innerHeight - 40, st.y)) + 'px'; };
  const drag = (el, fn) => el.addEventListener('pointerdown', (ev) => {
    if (el !== grab && el !== gz && ev.target.closest('button, input')) return;
    ev.preventDefault(); ev.stopPropagation(); el.setPointerCapture(ev.pointerId);
    const x0 = ev.clientX, y0 = ev.clientY, b = box.getBoundingClientRect();
    const mv = (e2) => fn(e2.clientX - x0, e2.clientY - y0, b);
    const up = () => { el.removeEventListener('pointermove', mv); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up); localStorage.setItem(K, JSON.stringify(st)); };
    el.addEventListener('pointermove', mv); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
  });
  const mover = (dx, dy, b) => { st.x = b.left + dx; st.y = b.top + dy; place(); };
  drag(grab, mover); for (const h of box.querySelectorAll('.ph')) { h.classList.add('pn-h'); drag(h, mover); }
  drag(gz, (dx, dy, b) => { st.w = b.width + dx; st.h = b.height + dy; size(); });
  size();
  return { restore() { size(); place(); } };
}
// thêm ảnh vật liệu của ae: chọn ảnh một tấm (gạch, ván, đá…), gõ kích thước thật rộng x cao (mm). Ảnh thu về cạnh dài 768px cho nhẹ
function mapAddUser(done) {
  const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'image/*';
  inp.onchange = () => {
    const fl = inp.files && inp.files[0]; if (!fl) return; const url = URL.createObjectURL(fl), im = new Image();
    im.onerror = () => { URL.revokeObjectURL(url); toast('Không đọc được ảnh này'); };
    im.onload = () => {
      const z = Math.min(1, 768 / Math.max(im.width, im.height)), cv = document.createElement('canvas'); cv.width = Math.max(1, Math.round(im.width * z)); cv.height = Math.max(1, Math.round(im.height * z));
      cv.getContext('2d').drawImage(im, 0, 0, cv.width, cv.height); URL.revokeObjectURL(url); const src = cv.toDataURL('image/jpeg', 0.82);
      const g0 = im.width >= im.height ? '600x' + Math.round(600 * im.height / im.width) : Math.round(600 * im.width / im.height) + 'x600';
      toast('Gõ kích thước thật của một tấm trong ảnh (mm): rộng x cao, vd 600x600');
      const tb = $('tinput'); tb.style.zIndex = '60'; // nổi trên bảng hatch
      askText([W / 2 - 120, H * 0.72], g0, (t) => {
        tb.style.zIndex = '';
        const m = /(\d+(?:[.,]\d+)?)\s*(?:[x×*,;\s]\s*(\d+(?:[.,]\d+)?))?/i.exec(t || ''); if (!m) { toast('Chưa có kích thước nên chưa thêm ảnh'); return; }
        const w = Math.max(10, +m[1].replace(',', '.')), h = Math.max(10, m[2] ? +m[2].replace(',', '.') : w);
        const k = 'MAPU_' + Date.now().toString(36).toUpperCase(), ten = (fl.name.replace(/\.[^.]+$/, '') || 'Ảnh của tôi').slice(0, 32) + ' ' + w + 'x' + h;
        USERMAP[k] = { ten, src, w, h }; if (!saveUserMaps()) { delete USERMAP[k]; return; }
        addMap(k, userMapDef(USERMAP[k])); done(k); toast('Đã thêm ' + ten + ', chạm vùng để tô');
      });
      const ta = $('tArea'), kd = ta.onkeydown; ta.onkeydown = (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); ev.stopPropagation(); $('tOk').click(); return; } if (kd) kd(ev); }; // một dòng: Enter là xong
    };
    im.src = url;
  };
  inp.click();
}
// tm: đang ở lệnh Hatch chạm vùng thì bảng chỉ chọn mẫu, to nhỏ cho lệnh (không cần hình đang chọn)
function hatchPick(tm) {
  const old = $('hpick'); if (old) { old.remove(); if (tm) refreshPrompt(); redraw(); return; }
  const e = tm ? null : selEnts().find(isClosedEnt); if (!tm && !e) return; const cur = tm ? tm.pat.k : hatchOf(e) || '';
  const box = document.createElement('div'); box.id = 'hpick'; box.className = 'hpick'; if (tm) box.dataset.tool = '1';
  { const t0 = performance.now(); box.addEventListener('click', (ev) => { if (performance.now() - t0 < 450) { ev.stopPropagation(); ev.preventDefault(); } }, true); } // mở bảng bằng cái chạm vào sàn: điện thoại bắn click ngay sau, không cho rơi vào ô map nằm dưới ngón tay
  const SZ = [34, 46, 60], zi = (() => { const v = parseInt(localStorage.getItem('sadcu-hp-size'), 10); return v >= 0 && v <= 2 ? v : (innerWidth >= 900 ? 1 : 0); })();
  const grid = document.createElement('div'); grid.className = 'hp-grid';
  grid.style.setProperty('--hp-s', (SZ[zi] + 10) + 'px');
  const szb = document.createElement('div'); szb.className = 'hp-sz'; szb.innerHTML = '<span>Cỡ ô xem trước</span>';
  [['S', 'Ô nhỏ'], ['M', 'Ô vừa'], ['L', 'Ô to']].forEach(([t, ti], i) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = t; b.title = ti; if (i === zi) b.className = 'on'; b.onclick = () => { if (i === zi) return; localStorage.setItem('sadcu-hp-size', i); box.remove(); hatchPick(tm); }; szb.append(b); });
  box.append(szb, grid);
  const apply = (fn) => { const xs = selEnts().filter(isClosedEnt).filter((x) => !lkd(x)); if (!xs.length) return; snapshot(); for (const x of xs) { const n = { ...x }; delete n.fill; fn(n); replaceEnt(x, n); } afterChange(); };
  const S = SZ[zi], dpr = Math.min(2, devicePixelRatio || 1), W = 600, sq = [[0, 0], [W, 0], [W, W], [0, W]].map((a, i, A) => ({ k: 'L', a, b: A[(i + 1) % 4] }));
  const pickK = (k, b) => { if (tm) tm.setPat(k); else apply((n) => { if (k) { n.hatch = k; if (!n.po && canAlign(k)) { const po = hatchAlign(n, k); if (po) n.po = po; } if (!n.ho && !isMap(k)) { n.L = k === 'ANSI31' ? 'TUONG' : k === 'THACHCAO' ? 'THACH-CAO' : 'NET-CAT'; if (k === 'THACHCAO' && !n.tt) n.tt = tcStd(tcThick(n)) || tcThick(n); ensureLayer(n.L); } } else { delete n.hatch; delete n.hs; } }); /* ANSI31 = tường; mẫu khác = mặt cắt (đồ gỗ…) → nét cắt; map ảnh giữ layer */ grid.querySelectorAll('.on').forEach((x) => x.classList.remove('on')); b.classList.add('on'); };
  const head = (t) => { const h = document.createElement('div'); h.className = 'hp-head'; h.textContent = t; grid.append(h); };
  // map ảnh vật liệu: ô xem trước là 1,5 m thật nên to nhỏ các viên đúng tỷ lệ với nhau
  const mapBtn = (k) => {
    const m = MAPS[k], b = document.createElement('button'); b.type = 'button'; b.className = 'hp-map' + (k === cur ? ' on' : ''); b.title = m.ten;
    const cv = document.createElement('canvas'); cv.width = cv.height = S * dpr; cv.style.width = cv.style.height = S + 'px'; b.append(cv);
    const paint = () => { const r = mapImg(k); if (!r) return false; const c = cv.getContext('2d'), im = r.lv[0], iw = im.naturalWidth, ih = im.naturalHeight, z = S * dpr / 1500;
      const lv = mapLevel(r, Math.max(0, Math.floor(Math.log2(1 / Math.max(1e-6, m.tw / iw * z))))), pt = c.createPattern(lv, 'repeat');
      const f = iw / (lv.naturalWidth || lv.width); pt.setTransform(new DOMMatrix([m.tw / iw * z * f, 0, 0, m.th / ih * z * f, 0, 0])); c.fillStyle = pt; c.fillRect(0, 0, cv.width, cv.height); return true; };
    if (!paint()) { const t = setInterval(() => { if (paint() || !box.isConnected || (MAP_IMG.get(k) || {}).bad) clearInterval(t); }, 150); }
    b.onclick = () => { pickK(k, b); toast(m.ten + (m.base || m.cell ? ' · kéo nút gốc lát để đặt viên đầu, ↑ xoay' : '')); };
    if (m.u) { const x = document.createElement('span'); x.className = 'hp-x'; x.textContent = '×'; x.title = 'Bỏ ảnh này khỏi bảng'; x.onclick = (ev) => { ev.stopPropagation(); if (USERMAP[k]) { USERMAP[k].an = 1; saveUserMaps(); } b.remove(); toast('Đã bỏ ' + m.ten + ' khỏi bảng (bản vẽ đang dùng vẫn giữ ảnh)'); }; b.append(x); }
    grid.append(b); return b;
  };
  head('Map ảnh vật liệu');
  for (const k of MAP_NAMES) mapBtn(k);
  const addB = document.createElement('button'); addB.type = 'button'; addB.className = 'hp-add'; addB.title = 'Thêm ảnh của tôi'; addB.textContent = '+ Ảnh';
  addB.onclick = () => mapAddUser((k) => { const b = mapBtn(k); grid.insertBefore(b, addB); pickK(k, b); });
  for (const k of Object.keys(USERMAP)) if (!USERMAP[k].an) mapBtn(k);
  grid.append(addB);
  head('Nét hatch');
  for (const k of tm ? HATCH_NAMES : ['', ...HATCH_NAMES]) {
    const b = document.createElement('button'); b.type = 'button'; b.title = k || 'Bỏ hatch'; if (k === cur) b.className = 'on';
    const cv = document.createElement('canvas'); cv.width = cv.height = S * dpr; cv.style.width = cv.style.height = S + 'px';
    const c = cv.getContext('2d'); c.scale(dpr, dpr); c.strokeStyle = c.fillStyle = '#3b3355'; c.lineWidth = 1; c.strokeRect(1.5, 1.5, S - 3, S - 3);
    const T = (p) => [1.5 + p[0] / W * (S - 3), S - 1.5 - p[1] / W * (S - 3)];
    if (!k) { c.strokeStyle = '#ef4444'; c.beginPath(); c.moveTo(S - 6, 6); c.lineTo(6, S - 6); c.stroke(); }
    else if (k === 'SOLID') { c.globalAlpha = 0.5; c.fillRect(1.5, 1.5, S - 3, S - 3); }
    else { c.beginPath(); c.lineWidth = 0.7; for (const [p, q] of patLines(k, sq, W / 4.5 / patSize(k))) { const a = T(p), z = T(q); c.moveTo(a[0], a[1]); c.lineTo(z[0] + (a[0] === z[0] && a[1] === z[1] ? 0.6 : 0), z[1]); } c.stroke(); }
    b.append(cv);
    b.onclick = () => pickK(k, b);
    grid.append(b);
  }
  // to nhỏ mẫu hatch (nhân hệ số)
  const bar = document.createElement('div'); bar.className = 'hp-bar';
  const lab = document.createElement('span'); const show = () => { const x = tm ? tm.pat : selEnts().find(isClosedEnt); const v = (x && x.hs) || 1; lab.textContent = v >= 1 ? '×' + v : '×1/' + Math.round(1 / v); };
  const nhs = (v0, f) => { const v = Math.min(64, Math.max(1 / 64, (v0 || 1) * f)); return Math.abs(v - 1) < 1e-9 ? 1 : v; };
  for (const [t, f] of [['−', 0.5], ['+', 2]]) { const b = document.createElement('button'); b.type = 'button'; b.textContent = t; b.onclick = () => { if (tm) tm.setPat(null, nhs(tm.pat.hs, f)); else apply((n) => { const v = nhs(n.hs, f); if (v === 1) delete n.hs; else n.hs = v; }); show(); }; bar.append(b); if (f < 1) bar.append(lab); }
  if (!(tm && tm.noVung)) { // Chạm vùng: hatch phòng vẽ bằng line rời bằng cách chạm vào lòng phòng (kiểu BHATCH chọn điểm)
    const b = document.createElement('button'); b.type = 'button'; b.className = 'hp-vung' + (tm ? ' on' : ''); b.textContent = 'Chạm vùng'; b.title = 'Chạm vào lòng phòng, vùng kín để hatch (line rời cũng được)';
    b.onclick = () => { if (tm) { box.remove(); refreshPrompt(); redraw(); return; } const x = selEnts().find(isClosedEnt), k = (x && hatchOf(x)) || HV.k; box.remove(); sel.clear(); setTool('hvung', { k, hs: (x && hatchOf(x) && x.hs) || HV.hs }); toast('Chạm vào lòng phòng, vùng kín để tô ' + patLabel(k)); };
    bar.append(b);
  }
  show(); box.append(bar);
  const pn = panelize(box, 'hatch', { w: 292, h: 330, minW: 170, minH: 150 });
  const rEl = tm ? $('prompt') : $('ring').querySelector('[data-r="hatch"]'), r = (rEl && rEl.offsetParent ? rEl : $('prompt')).getBoundingClientRect(); // tự mở khi chọn vùng sàn: vòng nút có thể chưa hiện
  document.body.append(box); const bw = box.offsetWidth;
  box.style.left = Math.max(8, Math.min(innerWidth - bw - 8, r.left + r.width / 2 - bw / 2)) + 'px'; box.style.top = Math.max(8, Math.min(innerHeight - box.offsetHeight - 8, tm ? r.bottom + 8 : r.top - box.offsetHeight - 10)) + 'px';
  pn.restore();
  redraw(); // ẩn vòng nút + điểm mốc khi bảng đang mở
  const cb = grid.querySelector('.on'); if (cb) cb.scrollIntoView({ block: 'nearest' });
}
function makeBlock() { // gom vùng chọn thành 1 block, lưu vào bản vẽ và thư viện "Của tôi"
  if (beBusy()) return;
  const es = selEnts().filter((e) => !lkd(e)); if (!es.length) return;
  const bb = selBB(es), c = [(bb[0] + bb[2]) / 2, (bb[1] + bb[3]) / 2];
  const flat = []; for (const e of es) { if (e.t === 'blk') for (const k of blkKids(e)) { const { m, ...q } = k; flat.push({ ...q, L: m ? 'NET-MANH' : e.L }); } else flat.push(e); }
  const ents = flat.map((e) => { const n = G.transform(e, 'move', { d: [-c[0], -c[1]] }); delete n.id; delete n.gid; delete n.lk; if (n.L === 'NET-MANH') n.m = 1; return n; });
  const n0 = Object.keys(USERLIB).length + 1;
  askText(toS([c[0], bb[3]]), `Block ${n0}`, (name) => {
    name = (name || '').trim() || `Block ${n0}`;
    const k = 'u' + Date.now().toString(36), def = { name, w: Math.round((bb[2] - bb[0]) * 10) / 10, d: Math.round((bb[3] - bb[1]) * 10) / 10, ents };
    snapshot(); doc.blocks = doc.blocks || {}; doc.blocks[k] = def; USERLIB[k] = def; saveUserLib(); userItem(k, def);
    const ids = new Set(es.map((e) => e.id)); doc.ents = doc.ents.filter((e) => !ids.has(e.id));
    const b = addEnt({ t: 'blk', k, p: c, a: 0, w: def.w, d: def.d, L: es[0].L }); sel = new Set([b.id]);
    afterChange(); refreshPrompt(); toast(`Đã tạo block "${name}", có trong Thư viện › Của tôi`);
  });
}
// ---------- sửa block (kiểu BEDIT / REFEDIT của CAD): kích đúp hoặc chạm đúp vào block ----------
// Lúc sửa: nét của block rã ra ngay tại chỗ, phần còn lại của bản vẽ mờ đi và không chạm được.
// Co kéo, vẽ thêm, xoá bớt bằng các lệnh thường. Lưu thì mọi bản của block đó trong bản vẽ cập nhật theo.
let BE = null; // { inst, k, name, rest, before, hist, fut, kx, ky, lib }
const blkDef = (k) => (doc.blocks && doc.blocks[k]) || USERLIB[k] || null;
const beCanEdit = (e) => e && e.t === 'blk' && !(e.k === 'cote' || e.k === 'bang-tk' || e.k === 'thang' || e.k === 'ct-xem' || (KH_DEF[e.k] || '') !== ''); // cote, ký hiệu có chữ: kích đúp là sửa chữ
function beFlat(list, L) { // block lồng bên trong: rã ra nét thường
  const out = [];
  for (const n of list) { if (n.t === 'blk') out.push(...beFlat(blkKids(n), n.L || L)); else out.push(n); }
  return out;
}
function blockEditStart(e) {
  if (!beCanEdit(e) || BE) return;
  if (lkd(e)) { toast('Block đang khoá, mở khoá trước rồi kích đúp để sửa'); return; }
  closePops(); setTool('sel');
  const def = blkDef(e.k), it = ITEM[e.k] || {};
  BE = { door: doorBase(e), inst: structuredClone(e), k: e.k, name: (def && def.name) || it.name || 'Block', lib: !def, before: JSON.stringify(doc), hist: hist.splice(0), fut: fut.splice(0), rest: doc.ents,
    kx: def && def.w ? (e.w || def.w) / def.w : 1, ky: def && def.d ? (e.d || def.d) / def.d : 1 };
  doc.ents = [];
  for (const k of beFlat(blkKids(e), e.L)) { const { m, id, gid, lk, ...q } = k; void id; void gid; void lk; addEnt({ ...q, L: m ? 'NET-MANH' : e.L }); }
  sel.clear(); cache = new WeakMap();
  $('beName').textContent = BE.name; $('beBar').hidden = false; document.body.classList.add('be');
  afterChange(); refreshPrompt();
  toast('Đang sửa block: co kéo, vẽ thêm, xoá bớt rồi bấm Lưu');
}
function beLocal(n) { // toạ độ thật → toạ độ gốc của block (bỏ dời, xoay, lật, co giãn của bản đang sửa)
  const I = BE.inst; let o = G.transform(n, 'move', { d: [-I.p[0], -I.p[1]] });
  if (I.a) o = G.transform(o, 'rot', { c: [0, 0], t: -I.a });
  if (I.mx === -1) o = G.transform(o, 'mir', { a: [0, 0], b: [0, 1] });
  if (Math.abs(BE.kx - 1) > 1e-9 || Math.abs(BE.ky - 1) > 1e-9) o = scaleEnt(o, 1 / BE.kx, 1 / BE.ky);
  return o;
}
function blockEditEnd(save) {
  if (!BE) return;
  if (tool && tool.btn !== 'sel') { if (tool.cancel) tool.cancel(); setTool('sel'); }
  const b = BE;
  if (save && !doc.ents.length) { toast('Block trống rồi. Vẽ thêm nét hoặc bấm Huỷ'); return; }
  if (!save) {
    doc = JSON.parse(b.before);
  } else {
    // nét trong block → toạ độ gốc; nét ở layer NET-MANH thành nét chi tiết (m) như block thư viện
    const ents = beFlat(doc.ents, b.inst.L).map((n) => { const o = beLocal(n); const thin = o.L === 'NET-MANH'; for (const x of ['id', 'gid', 'lk', 'L']) delete o[x]; if (thin) o.m = 1; return o; });
    const bb = ents.reduce((r, n) => { const x = info(n).bb; return [Math.min(r[0], x[0]), Math.min(r[1], x[1]), Math.max(r[2], x[2]), Math.max(r[3], x[3])]; }, [Infinity, Infinity, -Infinity, -Infinity]);
    const r1 = (v) => Math.round(v * 10) / 10;
    // cửa: giữ gốc (giữa mép tường) và bề rộng lỗ cửa để vẫn bắt tường, khoét tường đúng chỗ; block khác: gốc về giữa hình
    const c = b.door ? [0, 0] : [(bb[0] + bb[2]) / 2, (bb[1] + bb[3]) / 2];
    const def = { name: b.name, w: b.door ? r1((b.inst.w || 0) / b.kx) : r1(bb[2] - bb[0]), d: b.door ? r1((b.inst.d || 0) / b.ky) : r1(bb[3] - bb[1]), ents: ents.map((n) => G.transform(n, 'move', { d: [-c[0], -c[1]] })) };
    if (b.door) def.door = b.door;
    const layers = doc.layers, old = blkDef(b.k);
    doc = JSON.parse(b.before); doc.layers = layers; doc.blocks = doc.blocks || {};
    dimPre = { doc, m: new Map(doc.ents.map((x) => [x.id, x])) }; // dim gắn vào block chạy theo nếu được
    let k = b.k;
    if (b.lib) { k = 'u' + Date.now().toString(36); def.name = b.name + ' (sửa)'; }
    doc.blocks[k] = def;
    if (b.lib || USERLIB[k]) { USERLIB[k] = def; saveUserLib(); }
    userItem(k, def);
    // bản nào cập nhật: block của Nam thì mọi bản; block thư viện thì các bản cùng cỡ với bản đang sửa
    const same = (x) => x.t === 'blk' && x.k === b.k && (!b.lib || x.id === b.inst.id || ['w', 'd', 'tk', 'u', 'th', 's'].every((p) => x[p] === b.inst[p]));
    let n = 0;
    doc.ents = doc.ents.map((x) => {
      if (!same(x)) return x;
      n++;
      const kx = old && old.w ? (x.w || old.w) / old.w : 1, ky = old && old.d ? (x.d || old.d) / old.d : 1;
      let v = [c[0] * kx, c[1] * ky]; if (x.mx === -1) v = [-v[0], v[1]]; if (x.a) v = rotP(v, [0, 0], x.a);
      const ne = { ...x, k, p: add(x.p, v), w: r1(def.w * kx), d: r1(def.d * ky) };
      if (b.lib) for (const p of b.door ? ['u', 'th', 's'] : ['tk', 'u', 'th', 's']) delete ne[p];
      return ne;
    });
    b.saved = n; b.newName = def.name;
  }
  hist.length = 0; hist.push(...b.hist); fut.length = 0;
  if (save) { hist.push(b.before); if (hist.length > 80) hist.shift(); }
  BE = null; $('beBar').hidden = true; document.body.classList.remove('be');
  cache = new WeakMap(); sel = new Set(byId(b.inst.id) ? [b.inst.id] : []);
  afterChange(); refreshPrompt(); renderLib();
  if (save) toast(b.lib ? `Đã lưu thành block "${b.newName}" trong Thư viện › Của tôi, cập nhật ${b.saved} bản` : `Đã lưu block "${b.name}", cập nhật ${b.saved} bản trong bản vẽ`);
}
const beBusy = () => { if (!BE) return false; toast('Đang sửa block, bấm Lưu hoặc Huỷ trước'); return true; };
// nét trục: dấu cộng 4 phía copy trục sang phía đó, bản mới được chọn sẵn nên bấm tiếp là copy tiếp (hoặc kéo mũi tên dời cho đúng chỗ)
const AX_STEP = 3000;
function axisCopy(dir) {
  const es = selEnts().filter((e) => !lkd(e) && e.t === 'line' && isAxisE(e)); if (!es.length) return;
  snapshot(); const nids = [];
  const T = { x: [], y: [] }, AX = { x: [], y: [] }; // tim cột, tim tường hiện có; chỗ đã có trục thì bỏ qua
  for (const q of doc.ents) { if (!visible(q)) continue; if (q.t === 'line' && isAxisE(q)) { if (Math.abs(q.a[0] - q.b[0]) < 1e-6) AX.x.push(q.a[0]); else if (Math.abs(q.a[1] - q.b[1]) < 1e-6) AX.y.push(q.a[1]); continue; } const t = timOf(q); T.x.push(...t.x); T.y.push(...t.y); }
  let nHit = 0;
  for (const e of es) {
    let step = AX_STEP; const vt = Math.abs(e.a[0] - e.b[0]) < 1e-6, hz = Math.abs(e.a[1] - e.b[1]) < 1e-6;
    if ((vt && dir[0] !== 0) || (hz && dir[1] !== 0)) { // trục chỉ copy sang phía vuông góc với nó
      const k = vt ? 0 : 1, sg = vt ? dir[0] : dir[1], base = e.a[k]; let best = null;
      for (const v of vt ? T.x : T.y) { const ds = (v - base) * sg; if (ds > 50 && (!best || ds < best) && !(vt ? AX.x : AX.y).some((a) => Math.abs(a - v) < 1)) best = ds; }
      if (best) { step = best; nHit++; }
    }
    const n = G.transform(e, 'move', { d: mul(dir, step) }); delete n.id; delete n.lk; addEnt(n); nids.push(n.id); }
  sel = new Set(nids);
  { const nb = selBB(selEnts()), p0 = toS([nb[0], nb[3]]), p1 = toS([nb[2], nb[1]]); // giữ bản copy trong màn hình
    if (p1[0] > W - 90) view.cx += (p1[0] - (W - 90)) / view.z; else if (p0[0] < 60) view.cx -= (60 - p0[0]) / view.z;
    if (p0[1] < 150) view.cy += (150 - p0[1]) / view.z; else if (p1[1] > H - 120) view.cy -= (p1[1] - (H - 120)) / view.z; }
  afterChange(); refreshPrompt(); toast(nHit ? 'Đã copy trục vào tim cột, tim tường gần nhất, bấm + tiếp hoặc giữ mũi tên để dời' : 'Đã copy trục cách ' + AX_STEP + ', bấm + tiếp hoặc giữ mũi tên để dời cho đúng chỗ');
}
function dupSel() {
  const es = selEnts(); if (!es.length) return;
  const bb = es.reduce((b, e) => { const x = info(e).bb; return [Math.min(b[0], x[0]), Math.max(b[1], x[2])]; }, [Infinity, -Infinity]);
  const dx = Math.round((bb[1] - bb[0] + 100) / 10) * 10; // ra khỏi hình 10cm
  snapshot(); const nids = [];
  const an = autoNo(es.map((e) => G.transform(e, 'move', { d: [dx, 0] }))); // ký hiệu có số: bản mới lấy số kế tiếp chưa dùng
  for (const n of an.out) { delete n.id; delete n.lk; addEnt(n); nids.push(n.id); }
  sel = new Set(nids);
  { const nb = selBB(selEnts()), r = toS([nb[2], nb[3]]); const over = r[0] - (W - 90); if (over > 0) view.cx += over / view.z; } // giữ bản copy trong màn hình
  afterChange(); refreshPrompt(); keepNoToast(an.chg);
}
$('ctx').addEventListener('click', (ev) => {
  const b = ev.target.closest('[data-cmd]'); if (!b) return;
  const c = b.dataset.cmd;
  if (c === 'grp' || c === 'ungrp') {
    const es = selEnts(); snapshot(); const gid = c === 'grp' ? (Date.now() % 1e9) + Math.floor(Math.random() * 1e3) : 0;
    for (const e of es) { const n = { ...e }; if (gid) n.gid = gid; else delete n.gid; replaceEnt(e, n); }
    afterChange(); refreshPrompt(); toast(gid ? `Đã nhóm ${es.length} đối tượng, chạm 1 món là chọn cả nhóm` : 'Đã bỏ nhóm'); return;
  }
  if (c === 'mkblk') { makeBlock(); return; }
  if (c === 'bedit') { blockEditStart(selEnts()[0]); return; }
  if (c.startsWith('b-')) { // gộp / trừ / cắt / giao / tách
    const es = selEnts(), ord = [...sel].map((id) => es.find((e) => e.id === id)).filter(Boolean); if (c === 'b-union' && ord.length > 2) { unionSel(ord); return; } if (ord.length !== 2) return;
    let r; try { r = boolOp(c.slice(2), ord[0], ord[1]); } catch (err) { toast('Không tính được hình này'); return; }
    if (!r) return;
    snapshot(); const dset = new Set(r.del); doc.ents = doc.ents.filter((x) => !dset.has(x.id));
    const nids = []; for (const n of r.add) { const e = addEnt(n); nids.push(e.id); }
    if (c === 'b-trim') nids.unshift(ord[0].id);
    sel = new Set(nids); afterChange(); refreshPrompt(); redraw();
    toast(!r.add.length ? 'Không còn gì sau khi ' + b.querySelector('i').textContent.toLowerCase() : `${b.querySelector('i').textContent}: ra ${r.add.length} hình`);
    return;
  }
  if (c === 'lock') { const es = selEnts(), lyr = [...new Set(es.filter((e) => !e.lk && lyLk(e)).map((e) => e.L))]; if (lyr.length && es.every((e) => lkd(e))) { toast(`Layer ${lyr.join(', ')} đang khoá: mở khoá trong bảng Layer`); return; } const lk = !es.every((e) => lkd(e)); snapshot(); for (const e of es) { const n = { ...e }; if (lk) n.lk = 1; else delete n.lk; replaceEnt(e, n); } afterChange(); saveDoc(true); redraw(); toast(lk ? 'Đã khoá, không kéo hay sửa nhầm được nữa' : 'Đã mở khoá'); return; }
  if (selEnts().every((e) => lkd(e))) { toast('Đang khoá, bấm Mở khoá trước'); return; }
  if (c === 'dup') { dupSel(); return; }
  if (c === 'explode') { doExplode(); return; }
  if (c === 'join') { doJoin(); return; }
  if (c === 'del') { snapshot(); for (const e of selEnts()) if (!lkd(e)) healWall(e); doc.ents = doc.ents.filter((e) => !sel.has(e.id) || lkd(e)); sel.clear(); afterChange(); refreshPrompt(); return; }
  if (c === 'ltype') { ltPick(b); return; }
  if (c === 'layer') { openPop('pLop', $('bLop'), true); return; }
  if (c === 'offset') { setTool('offset'); return; }
  if (c === 'array') { setTool('array'); return; }
  setTool('xf', { kind: c });
});

// ================= BÀN PHÍM SỐ =================
let kpBuf = '', kpForce = false, kpHide = false, kpDir = null;
let kpPick = null; // mũi tên bấm trước khi gõ số: nhớ hướng, gõ độ dài rồi ↵ là đi theo hướng đó (một lần, xong thì bỏ)
const KP_DIRS = { dL: [-1, 0], dR: [1, 0], dU: [0, 1], dD: [0, -1] }, KP_ARR = { dL: '←', dR: '→', dU: '↑', dD: '↓' };
function wantsKeypad() {
  if (!tool || !tool.num) return false;
  if (lastPT === 'mouse') return SET.kpm === 'hien'; // máy tính có bàn phím thật: gõ thẳng vào ô số, bàn phím số ảo ẩn (bật bằng nút bàn phím, nhớ lần trước)
  return !kpHide && kpForce; // Nam chốt 14/12/2026: không lệnh nào tự bật bàn phím số, chỉ bật khi bấm nút bàn phím ở thanh đáy
}
function kpDeskToggle() { SET.kpm = SET.kpm === 'hien' ? 'an' : 'hien'; saveSet(); renderSet(); toast(SET.kpm === 'hien' ? 'Đã hiện bàn phím số, bấm nút bàn phím lần nữa để ẩn' : 'Đã ẩn bàn phím số, gõ số bằng bàn phím thật'); updKeypad(); }
function updKeypad() {
  redraw(); // ô số cạnh con trỏ theo số đang gõ
  const nb = !!(tool && tool.num), on = nb && !!wantsKeypad();
  if (!nb) kpPick = null;
  $('numbar').hidden = !nb || (!on && !kpBuf && !kpPick); for (const b of $('nbAr').querySelectorAll('button[data-k^="d"]')) b.classList.toggle('on', b.dataset.k === kpPick); $('keypad').hidden = !on; $('bKey').classList.toggle('on', on); $('kpField').classList.toggle('on', on); $('numbar').classList.toggle('desk', lastPT === 'mouse');
  $('kpField').title = lastPT === 'mouse' ? (on ? 'Bấm để ẩn bàn phím số' : 'Gõ số bằng bàn phím, bấm để hiện bàn phím số') : 'Bấm để hiện bàn phím số';
  if (nb) { $('kpOut').textContent = kpBuf || ''; const lab = fromSt && fromSt.ref ? 'Lệch từ mốc' : tool.kpLab ? tool.kpLab() : 'Nhập số'; const m = lab.match(/^(.*?)\s*\((mm|độ|m)\)$/); $('kpLab').textContent = (m ? m[1] : lab).replace(/\s*\(.*\)$/, '') + (kpPick ? ' ' + KP_ARR[kpPick] : ''); $('kpUnit').textContent = m ? (m[2] === 'độ' ? '°' : m[2]) : /Góc/.test(lab) ? '°' : /Hệ số|x,y|,cao|^Số /.test(lab) || /[a-z]$/i.test(kpBuf || '') ? '' : 'mm'; }
}
function kpKey(k) {
  const isDir = k[0] === 'd' && k.length === 2;
  if (k === 'bs') kpBuf = kpBuf.slice(0, -1);
  else if (isDir && !kpBuf && tool && tool.number) { kpPick = kpPick === k ? null : k; } // bấm mũi tên trước: nhớ hướng (nút sáng, chữ Dài ←), bấm lại là bỏ
  else if (fromSt && fromSt.ref && kpBuf && (k === 'ok' || isDir)) { kpDir = KP_DIRS[isDir ? k : kpPick] || null; const ok = fromNumber(kpBuf); kpDir = null; if (ok) { kpBuf = ''; kpPick = null; } else toast('Số chưa đúng'); }
  else if (k === 'ok') { if (kpBuf && tool && tool.number) { kpDir = KP_DIRS[kpPick] || null; const ok = tool.number(kpBuf); kpDir = null; if (ok) { kpBuf = ''; kpPick = null; } else toast('Số chưa đúng'); } else if (tool && tool.finish) tool.finish(); }
  else if (k === 'clr') kpBuf = '';
  else if (isDir) { kpDir = KP_DIRS[k]; if (kpBuf && tool && tool.number) { if (tool.number(kpBuf)) { kpBuf = ''; kpPick = null; } else toast('Số chưa đúng'); } else toast('Gõ số trước rồi bấm mũi tên hướng'); kpDir = null; }
  else kpBuf += k;
  updKeypad(); redraw();
}
$('nbAr').addEventListener('pointerdown', (ev) => { const b = ev.target.closest('button'); if (!b) return; ev.preventDefault(); ev.stopPropagation(); kpKey(b.dataset.k); });
$('kpField').addEventListener('pointerdown', (ev) => { ev.preventDefault(); ev.stopPropagation(); if (lastPT === 'mouse') { kpDeskToggle(); return; } if (wantsKeypad()) { kpHide = true; kpForce = false; } else { kpHide = false; kpForce = true; } updKeypad(); });
$('kpKeys').addEventListener('pointerdown', (ev) => { const b = ev.target.closest('button'); if (!b) return; ev.preventDefault(); ev.stopPropagation(); kpKey(b.dataset.k || b.textContent); });
$('bKey').onclick = () => { if (lastPT === 'mouse') { kpDeskToggle(); return; } kpForce = !kpForce; kpHide = !kpForce; if (kpForce && (!tool || !tool.num)) toast('Chọn lệnh vẽ trước rồi gõ số nhé'); updKeypad(); };

document.addEventListener('pointerdown', (ev) => { if (ev.isTrusted && ev.pointerType && ev.pointerType !== lastPT) { lastPT = ev.pointerType; updKeypad(); } }, true); // máy cảm ứng có chuột: dùng gì thì theo nấy

// ================= SỰ KIỆN CON TRỎ =================
const ptrs = new Map(); let gest = null; let spaceDown = false, spacePanned = false; let panM = null;
let ctrlLone = false; // bấm nhả Ctrl một mình (không kèm phím, không thả chuột): Move, kéo hình chuyển qua lại Copy như SketchUp
const spOf = (ev) => { const r = cv.getBoundingClientRect(); return [ev.clientX - r.left, ev.clientY - r.top]; };
cv.addEventListener('pointerdown', (ev) => {
  closePops();
  try { cv.setPointerCapture(ev.pointerId); } catch { /* sự kiện giả */ }
  if (ev.pointerType !== lastPT) { lastPT = ev.pointerType; updKeypad(); }
  const sp = spOf(ev);
  if (ev.pointerType === 'touch' && ev.isPrimary && ptrs.size) { ptrs.clear(); gest = null; } // ngón đầu tiên đặt xuống: không còn ngón nào khác đè, bỏ ngón cũ bị sót (mất cú nhả) cho khỏi kẹt kiểu 2 ngón
  ptrs.set(ev.pointerId, sp);
  if (ev.pointerType === 'touch' && ptrs.size === 2) {
    if (tool && tool.cancelPress) tool.cancelPress();
    if (tool && tool.btn === 'sel' && tool.cancel && !tool.cancelPress) tool.cancel(); // Copy, Đánh lại số: thu phóng 2 ngón không thoát lệnh
    const [a, b] = [...ptrs.values()];
    gest = { a, b, v: { ...view }, w: toW(mid(a, b)), t0: performance.now(), n: 2, moved: false }; snapRes = null; redraw(); return;
  }
  if (gest && ptrs.size === 3) gest.n = 3;
  if (ptrs.size > 2) return;
  if (ev.button === 1 || ev.button === 2 && false || spaceDown) { spacePanned = spaceDown; panM = { sp, v: { ...view } }; ev.preventDefault(); return; }
  if (ev.button === 2 && (ev.shiftKey || ev.pointerType === 'pen')) { startFrom(); return; }
  if (fromSt && ev.button === 0) { if (!fromSt.ref) { fromSt.ref = snapAt(sp, tool && tool.base ? tool.base : null).p; fromSt.eat = true; refreshPrompt(); redraw(); return; } fromSt = null; refreshPrompt(); }
  if (ev.button === 2) { ev.preventDefault(); rightEnd(); return; } // chuột phải = Enter của AutoCAD: xong lệnh (xem rightEnd)
  if (tool && tool.btn !== 'sel' && tool.grips !== false && tool.idle && tool.idle() && sel.size && (() => { const g = hitGrip(sp); return g && !(tool.gripSkip && tool.gripSkip(g)); })()) { proxy = proxy || selTool(); proxy.down(sp, ev); return; }
  pinSnap = null;
  if (tool) { inDown = true; try { tool.down(sp, ev); } finally { inDown = false; } }
  if (pinSnap && tool && tool.btn !== 'sel' && !snapRes) redraw();
});
cv.addEventListener('pointermove', (ev) => {
  const sp = spOf(ev); lastSp = sp;
  // loại con trỏ chỉ đổi khi bấm xuống
  if (ptrs.has(ev.pointerId)) ptrs.set(ev.pointerId, sp);
  showCoord(sp);
  if (tool && tool.num) redraw(); // ô số cạnh con trỏ đi theo chuột
  if (gest) {
    if (ptrs.size < 2) return;
    const [a, b] = [...ptrs.values()];
    const d0 = dist(gest.a, gest.b), d1 = dist(a, b);
    if (!gest.moved && (Math.abs(d1 - d0) > 14 || dist(mid(a, b), mid(gest.a, gest.b)) > 14)) gest.moved = true;
    const z = Math.min(200, Math.max(0.0005, gest.v.z * (d1 / (d0 || 1))));
    const m = mid(a, b);
    view.z = z; view.cx = gest.w[0] - (m[0] - W / 2) / z; view.cy = gest.w[1] + (m[1] - H / 2) / z;
    redraw(); return;
  }
  if (panM) { view.cx = panM.v.cx - (sp[0] - panM.sp[0]) / view.z; view.cy = panM.v.cy + (sp[1] - panM.sp[1]) / view.z; redraw(); return; }
  if (ev.pointerType === 'touch' && !ptrs.has(ev.pointerId)) return;
  if (proxy && proxy.busy()) { proxy.move(sp, ev); return; }
  if (tool) tool.move(sp, ev);
});
// chạm đúp vào chỗ trống khi đang ở lệnh vẽ = kết thúc lệnh, về Select
let tapDn = null, tapPrev = null;
cv.addEventListener('pointerdown', (ev) => { tapDn = { sp: spOf(ev), t: performance.now() }; }, true);
function dblEnd(ev) {
  const sp = spOf(ev), now = performance.now(), d = tapDn;
  const isTap = d && now - d.t < 350 && Math.hypot(sp[0] - d.sp[0], sp[1] - d.sp[1]) < 10;
  if (!isTap || !tool || tool.btn === 'sel' || tool.ownDbl) { tapPrev = null; return; }
  if (tapPrev && now - tapPrev.t < 400 && Math.hypot(sp[0] - tapPrev.sp[0], sp[1] - tapPrev.sp[1]) < 18) { tapPrev = null; escKey(); sel.clear(); updCtx(); refreshPrompt(); return; }
  tapPrev = { sp, t: now };
}
const endPtr = (ev) => {
  const had = ptrs.has(ev.pointerId); ptrs.delete(ev.pointerId);
  if (gest) { if (ptrs.size === 0) { const g = gest; gest = null; saveDoc();
    // chạm 2 ngón = hoàn tác, 3 ngón = làm lại (như Procreate)
    if (!g.moved && performance.now() - g.t0 < 350) { view.z = g.v.z; view.cx = g.v.cx; view.cy = g.v.cy; $(g.n === 3 ? 'bRedo' : 'bUndo').click(); toast(g.n === 3 ? 'Làm lại' : 'Hoàn tác'); }
  } return; }
  if (panM) { panM = null; saveDoc(); return; }
  if (!had && ev.pointerType === 'touch') return;
  if (ev.type === 'pointercancel') { if (tool && tool.cancel) tool.cancel(); return; }
  if (ev.button === 2 || ev.button === 1) return;
  if (fromSt && fromSt.eat) { fromSt.eat = false; redraw(); return; }
  if (ev.ctrlKey) ctrlLone = false; // giữ Ctrl lúc thả chuột là copy luôn, nhả Ctrl sau đó không đảo nữa
  if (proxy && proxy.busy()) { proxy.up(spOf(ev), ev); refreshPrompt(); }
  else if (tool) tool.up(spOf(ev), ev);
  dblEnd(ev); pinSnap = null;
  if (ev.pointerType === 'touch') { snapRes = null; hover = null; }
  redraw();
};
cv.addEventListener('pointerup', endPtr);
cv.addEventListener('pointercancel', endPtr);
cv.addEventListener('pointerleave', () => { if (lastPT === 'mouse' && !ptrs.size) { hover = null; redraw(); } });
cv.addEventListener('contextmenu', (ev) => ev.preventDefault());
// đang trong lệnh thì chuột phải ở đâu cũng không bật menu của trình duyệt
document.addEventListener('contextmenu', (ev) => { if (tool && tool.btn !== 'sel' && !(ev.target.closest && ev.target.closest('input, textarea'))) ev.preventDefault(); });
cv.addEventListener('wheel', (ev) => {
  ev.preventDefault();
  const sp = spOf(ev); const w = toW(sp);
  const k = Math.exp(-ev.deltaY * (ev.ctrlKey ? 0.01 : 0.0015));
  view.z = Math.min(200, Math.max(0.0005, view.z * k));
  view.cx = w[0] - (sp[0] - W / 2) / view.z; view.cy = w[1] + (sp[1] - H / 2) / view.z;
  if (tool && !ptrs.size) tool.move(sp, ev);
  redraw(); saveDoc();
}, { passive: false });
function showCoord(sp) { const w = toW(sp); const st = [10, 50, 100, 500].find((s) => s * view.z >= 22); $('coord').textContent = `X ${fmtNum(w[0])}   Y ${fmtNum(w[1])}   ·   lưới ${st ? st / 10 + 'cm' : '—'}`; }


// ================= THANH KÉO ĐẶT CHỖ THUẬN TAY =================
const POS = JSON.parse(LS.getItem('sadcu-pos') || '{}'); delete POS.barL;
if (LS.getItem('sadcu-pos-tr') !== '1') { delete POS.tools; delete POS.toolsX; LS.setItem('sadcu-pos', JSON.stringify(POS)); LS.setItem('sadcu-pos-tr', '1'); } // mặc định mới: thanh công cụ bên phải, bỏ chỗ kéo cũ (bên trái) một lần; kéo lại vẫn nhớ
function placeBar(el, x, y) {
  const r = el.getBoundingClientRect(); x = Math.max(4, Math.min(innerWidth - r.width - 4, x)); y = Math.max(4, Math.min(innerHeight - r.height - 4, y));
  el.classList.add('moved'); el.style.left = Math.round(x) + 'px'; el.style.top = Math.round(y) + 'px';
}
var placeBars = null; // gán lại ở khối gộp thanh bên dưới
// thanh công cụ: chỗ kéo đặt nhớ riêng cho mỗi chiều. 'tools' là chiều mặc định của máy (máy tính, iPad dọc; điện thoại ngang), 'toolsX' là chiều đã xoay
const tbVert = () => getComputedStyle($('tools')).flexDirection === 'column';
const posKey = (id) => id !== 'tools' ? id : (tbVert() === innerWidth >= 768 ? 'tools' : 'toolsX');
function placeTools() {
  const el = $('tools'), P = POS[posKey('tools')];
  el.classList.remove('moved'); el.style.left = el.style.top = '';
  if (P) requestAnimationFrame(() => placeBar(el, P[0], P[1]));
}
// thanh gợi ý (ô đen) và thanh Sửa block: thanh công cụ ngang đặt ở nửa trên thì chúng nằm ngay dưới nó, cách 8px, không đè nhau (Nam 14/12/2026)
function avoidTools() {
  const T = $('tools'), P = $('prompt'), B = $('beBar'); if (!T || !P) return;
  const list = [B, P].filter((e) => e && !e.hidden);
  for (const e of list) e.style.top = '';
  if (tbVert() || T.hidden) return;
  const t = T.getBoundingClientRect(); if (!t.width || t.top + t.height / 2 > innerHeight / 2) return;
  let floor = t.bottom + 8;
  for (const e of list) {
    const r = e.getBoundingClientRect();
    if (r.right < t.left - 4 || r.left > t.right + 4) continue; // lệch cột: khỏi tránh
    if (r.bottom > t.top - 4 && r.top < floor) { e.style.top = Math.round(floor) + 'px'; floor += r.height + 8; } else floor = Math.max(floor, r.bottom + 8);
  }
}
{ let raf = 0; const run = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(avoidTools); };
  addEventListener('resize', run);
  const ro = new ResizeObserver(run); for (const id of ['tools', 'prompt', 'beBar']) if ($(id)) ro.observe($(id));
  const mo = new MutationObserver(run); mo.observe($('tools'), { attributes: true, attributeFilter: ['class', 'style', 'hidden'] }); for (const id of ['prompt', 'beBar']) mo.observe($(id), { attributes: true, attributeFilter: ['class', 'hidden'] });
  new MutationObserver(run).observe(document.documentElement, { attributes: true, attributeFilter: ['data-tbo', 'data-gop', 'data-pad'] });
  document.body && new MutationObserver(run).observe(document.body, { attributes: true, attributeFilter: ['class'] });
}
for (const id of ['barR', 'tools', 'ctx', 'barB', 'numbar', 'keypad']) {
  const el = $(id); if (!el) continue;
  const h = document.createElement('span'); h.className = 'hdl'; h.title = id === 'tools' ? 'Kéo để đặt thanh này chỗ thuận tay · giữ tay để xoay ngang, dọc (chạm 2 lần để về chỗ cũ)' : 'Kéo để đặt thanh này chỗ thuận tay (chạm 2 lần để về chỗ cũ)';
  el.insertBefore(h, el.firstChild);
  if (id !== 'tools' && POS[id]) requestAnimationFrame(() => { if (!el.hidden) placeBar(el, POS[id][0], POS[id][1]); else { el.classList.add('moved'); el.style.left = POS[id][0] + 'px'; el.style.top = POS[id][1] + 'px'; } });
  let lastT = 0;
  h.addEventListener('pointerdown', (ev) => {
    ev.preventDefault(); ev.stopPropagation();
    const now = performance.now();
    if (now - lastT < 350) { delete POS[posKey(id)]; LS.setItem('sadcu-pos', JSON.stringify(POS)); el.classList.remove('moved'); el.style.left = el.style.top = ''; lastT = 0; return; }
    lastT = now;
    const r = el.getBoundingClientRect(), dx = ev.clientX - r.left, dy = ev.clientY - r.top;
    let lp = id === 'barB' ? setTimeout(() => { lp = 0; const vert = getComputedStyle(el).flexDirection === 'column'; SET.barb = vert ? 'ngang' : 'doc'; saveSet(); applyBg(); renderSet(); toast(vert ? 'Nhộng tỷ lệ: nằm ngang' : 'Nhộng tỷ lệ: đứng dọc'); }, 550) // giữ tay trên chấm kéo: xoay nhộng ngang / dọc
      : id === 'tools' ? setTimeout(() => { lp = -1; lastT = 0; const vert = tbVert(); SET.tbo = vert ? 'ngang' : 'doc'; saveSet(); applyBg(); renderSet(); toast(vert ? 'Thanh công cụ: nằm ngang' : 'Thanh công cụ: đứng dọc'); }, 550) : 0; // thanh công cụ cũng xoay được: máy tính nằm ngang trên cùng cho tiện bấm lệnh
    const x0 = ev.clientX, y0 = ev.clientY;
    try { h.setPointerCapture(ev.pointerId); } catch { /* */ }
    const mv = (e) => { if (lp === -1) return; if (lp && Math.hypot(e.clientX - x0, e.clientY - y0) > 6) { clearTimeout(lp); lp = 0; } placeBar(el, e.clientX - dx, e.clientY - dy); };
    const up = () => { const flip = lp === -1; if (lp > 0) { clearTimeout(lp); lp = 0; } h.removeEventListener('pointermove', mv); h.removeEventListener('pointerup', up); h.removeEventListener('pointercancel', up); if (!flip && el.classList.contains('moved')) { POS[posKey(id)] = [parseFloat(el.style.left), parseFloat(el.style.top)]; LS.setItem('sadcu-pos', JSON.stringify(POS)); } };
    h.addEventListener('pointermove', mv); h.addEventListener('pointerup', up); h.addEventListener('pointercancel', up);
  });
}
// bàn phím số phóng to thu nhỏ: kéo góc dưới phải
{
  const kp = $('keypad'); let ks = +LS.getItem('sadcu-kps') || 1; kp.style.scale = ks;
  const rz = document.createElement('span'); rz.className = 'kp-rz'; rz.title = 'Kéo để phóng to, thu nhỏ bàn phím (chạm 2 lần về cỡ gốc)'; kp.appendChild(rz);
  let lastT = 0;
  rz.addEventListener('pointerdown', (ev) => {
    ev.preventDefault(); ev.stopPropagation();
    const now = performance.now(); if (now - lastT < 350) { ks = 1; kp.style.scale = 1; LS.setItem('sadcu-kps', '1'); lastT = 0; return; } lastT = now;
    const r = kp.getBoundingClientRect(), s0 = ks, w0 = r.width, x0 = ev.clientX, y0 = ev.clientY;
    try { rz.setPointerCapture(ev.pointerId); } catch { /* */ }
    const mv = (e) => { const d = Math.max(e.clientX - x0, e.clientY - y0); ks = Math.max(0.7, Math.min(1.8, s0 * (w0 + d) / w0)); kp.style.scale = ks.toFixed(3); };
    const up = () => { rz.removeEventListener('pointermove', mv); rz.removeEventListener('pointerup', up); rz.removeEventListener('pointercancel', up); LS.setItem('sadcu-kps', String(ks)); };
    rz.addEventListener('pointermove', mv); rz.addEventListener('pointerup', up); rz.addEventListener('pointercancel', up);
  });
}
addEventListener('blur', () => { if (tool && tool.shiftKey) tool.shiftKey(false); });
addEventListener('resize', () => { for (const id of Object.keys(POS)) { const el = $(id); if (el && !el.hidden) placeBar(el, POS[id][0], POS[id][1]); } });

// ================= Ô GÕ LỆNH TẮT KIỂU CAD (máy tính) =================
// Gõ chữ khi đang ở bản vẽ là hiện ô lệnh cạnh con trỏ, gõ alias rồi Space, Enter (hoặc chuột phải) là vào lệnh như AutoCAD.
// Phím một chữ vẫn chạy ngay như cũ (L là Line, O là Cột…); gõ tiếp chữ thứ hai thì bỏ lệnh vừa chạy, đổi sang alias dài (LA, OFFSET…).
// Gõ một chữ rồi Space là lấy nghĩa CAD của chữ đó (O Space là Offset, H Space là Hatch, U Space là Undo…).
// LỆNH MỚI: thêm một dòng vào CMD (tên, hàm chạy, cần chọn hình trước không) và alias vào ALIAS0, ghi vào bảng trong NGUYEN-TAC-SADCU.md.
const ctxCmd = (c) => () => $('ctx').querySelector(`[data-cmd="${c}"]`).click();
function hatchCmd() { const es = selEnts().filter((e) => !lkd(e)); if (es.length && (hvOpen(es) || (es.length === 1 && isClosedEnt(es[0])))) { ringAct('hatch'); return; } sel.clear(); setTool('hvung'); }
function filCmd(m) { // F bo góc, CHA vát góc: 2 line thì nối góc, polyline, chữ nhật thì chạm đỉnh, kéo nút hồng
  const es = selEnts().filter((e) => !lkd(e)); setFilMode(m);
  if (canMeet(es)) { doMeet(es); return; }
  if (es.length === 1 && (es[0].t === 'pl' || es[0].t === 'rect')) { toast(m === 'bo' ? 'Bo góc: chạm đỉnh rồi kéo nút hồng, hoặc chạm nút hồng để gõ R' : 'Vát góc: chạm đỉnh rồi kéo nút hồng, hoặc chạm nút hồng để gõ số'); return; }
  toast('Chọn 2 line hoặc 1 polyline, chữ nhật để ' + (m === 'bo' ? 'bo góc' : 'vát góc'));
}
const CMD = { // mã: [tên, chạy, cần chọn hình trước]
  line: ['Line', () => setTool('line')], pline: ['Polyline (line tự nối)', () => setTool('line')], rect: ['Rectang', () => setTool('rect')], circle: ['Circle', () => setTool('circle')], arc: ['Arc', () => setTool('arc')],
  wall: ['Tường', () => setTool('wallax')], tc: ['Vách thạch cao', () => setTool('tc')], col: ['Cột', () => setTool('col')], hatch: ['Hatch', hatchCmd], dovl: ['Đổ vật liệu (lô sơn)', () => setTool('dovl')], text: ['Chữ', () => setTool('text')], leader: ['Chữ, leader', () => setTool('leader')], so: ['Số tròn 1, 2, 3', () => setTool('so')],
  dim: ['Dim', () => setTool('dim')], dimq: ['Dim nhanh cả dãy', () => setTool('dimq')], dimang: ['Dim góc', () => setTool('dimang')], dimrad: ['Dim bán kính, đường kính', () => setTool('dimrad')],
  level: ['Cao độ', () => setTool('level')], axis: ['Lưới trục', () => setTool('axis')], giong: ['Gióng mặt cắt, mặt đứng', () => setTool('giong')], thuoc: ['Thước (đường gióng tím)', () => setTool('thuoc')], callout: ['Callout chi tiết', () => setTool('callout')],
  cloud: ['Đám mây ghi chú', () => setTool('cloud')], stair: ['Cầu thang', () => setTool('stair')], tkb: ['Đếm block', () => setTool('tkb', sel.size && tkHas(selEnts()) ? { ids: [...sel] } : {})], measure: ['Đo, m²', () => setTool('measure')],
  trim: ['Trim', () => setTool('trim')], extend: ['Extend', () => setTool('trim', { ext: true })], brk: ['Bẻ nét (Break)', () => setTool('brk')], stretch: ['Stretch', () => setTool('stretch')], offset: ['Offset', () => setTool('offset')],
  move: ['Move', () => setTool('xf', { kind: 'move' }), 1], copy: ['Copy', () => setTool('xf', { kind: 'copy' }), 1], rotate: ['Xoay (Rotate)', () => setTool('xf', { kind: 'rotate' }), 1], scale: ['Scale', () => setTool('xf', { kind: 'scale' }), 1],
  mirror: ['Mirror', () => setTool('xf', { kind: 'mirror' }), 1], array: ['Mảng (Array)', () => setTool('array'), 1], erase: ['Xoá (Erase)', ctxCmd('del'), 1], explode: ['Rã (Explode)', () => doExplode(), 1], join: ['Nối (Join)', () => doJoin(), 1],
  fillet: ['Bo góc (Fillet)', () => filCmd('bo'), 1], chamfer: ['Vát góc (Chamfer)', () => filCmd('vat'), 1], mprop: ['Cọ lăn sơn (Matchprop)', () => setTool('mprop'), 1],
  group: ['Nhóm', ctxCmd('grp'), 1], ungroup: ['Bỏ nhóm', ctxCmd('ungrp'), 1], block: ['Tạo block', ctxCmd('mkblk'), 1], bedit: ['Sửa block', ctxCmd('bedit'), 1],
  insert: ['Thư viện block (Insert)', () => openPop('pLib', $('bLib'))], layer: ['Layer', () => openPop('pLop', $('bLop'))], set: ['Cài đặt', () => openPop('pCd', $('bCd'))],
  undo: ['Hoàn tác', () => undo()], redo: ['Làm lại', () => redo()], fit: ['Vừa màn hình (Zoom extents)', () => fit()], sel: ['Chọn', () => setTool('sel')],
  save: ['Lưu DXF', () => xOpen('dxf')], plot: ['Xuất ảnh, PDF', () => xOpen(XO.fmt === 'dxf' ? 'pdf' : null)], open: ['Mở file DWG, DXF', () => $('file').click()], alias: ['Danh sách lệnh tắt', () => clList()],
};
const ALIAS0 = {
  line: 'L LINE', pline: 'PL PLINE', rect: 'REC RECTANG RECTANGLE R', circle: 'C CIRCLE', arc: 'A ARC', wall: 'W WALL TUONG', tc: 'TC VTC THACHCAO', col: 'COL COT COLUMN', hatch: 'H BH HATCH', dovl: 'VL DOVL PAINT FILL', text: 'T DT MT TEXT MTEXT', leader: 'Q LE QLEADER MLD', so: 'SO NUM STT',
  dim: 'D DIM DLI DAL', dimq: 'QDIM', dimang: 'DAN DIMANG', dimrad: 'DRA DDI DIMRAD DIMDIA', level: 'CD COTE LEVEL', axis: 'G GRID AXIS', giong: 'Y XL XLINE', thuoc: 'TH THUOC RAY TAPE', callout: 'CALLOUT CT', cloud: 'REVCLOUD REV DM', stair: 'STAIR THANG', tkb: 'P TKB BCOUNT', measure: 'K DI DIST AA AREA MEA',
  trim: 'TR TRIM', extend: 'EX EXTEND', brk: 'BR BREAK', stretch: 'S STRETCH', offset: 'O OFFSET', move: 'M MOVE', copy: 'CO CP COPY', rotate: 'RO ROTATE', scale: 'SC SCALE', mirror: 'MI MIRROR', array: 'AR ARRAY N',
  erase: 'E ERASE DEL', explode: 'X EXPLODE', join: 'J JOIN', fillet: 'F FILLET', chamfer: 'CHA CHAMFER', mprop: 'MA MATCHPROP', group: 'GROUP', ungroup: 'UNGROUP', block: 'B BLOCK', bedit: 'BE BEDIT',
  insert: 'I INSERT', layer: 'LA LAYER', set: 'OP OPTIONS', undo: 'U UNDO', redo: 'REDO', fit: 'Z ZE ZOOM', sel: 'V', save: 'SAVE QSAVE', plot: 'PLOT PRINT', open: 'OPEN', alias: 'ALIAS LENH',
};
let ALIAS = {}, ALIAS_ED = {}; // ALIAS: chữ gõ → mã lệnh; ALIAS_ED: ae tự sửa (mã → chuỗi alias), lưu ở sadcu-alias
function aliasBuild() {
  try { ALIAS_ED = JSON.parse(LS.getItem('sadcu-alias') || '{}') || {}; } catch { ALIAS_ED = {}; }
  ALIAS = {};
  for (const id of Object.keys(CMD)) for (const a of aliasOf(id)) ALIAS[a] = id;
}
const aliasOf = (id) => String(ALIAS_ED[id] != null ? ALIAS_ED[id] : ALIAS0[id] || '').toUpperCase().split(/[\s,;]+/).filter((a) => /^[A-Z][A-Z0-9]*$/.test(a));
aliasBuild();
function runCmd(id) {
  const c = CMD[id]; if (!c) return;
  if (BE && ['save', 'plot', 'open'].includes(id) && beBusy()) return;
  if (c[2] && !selEnts().some((e) => !lkd(e))) { if (toolName !== 'sel' || !tool) setTool('sel'); pendCmd = id; lastCmd = id; refreshPrompt(); redraw(); return; }
  pendCmd = null; if (c[2] || ['hatch', 'tkb'].includes(id)) lastCmd = id;
  c[1](); refreshPrompt();
}
function pendGo() { const id = pendCmd; pendCmd = null; if (id) runCmd(id); }
const pendPrompt = () => [`${CMD[pendCmd][0]}: chọn hình rồi bấm Space, Enter hoặc chuột phải`, [{ t: '✓', aria: 'Xong chọn', go: true, f: () => { if (sel.size) pendGo(); else toast('Chưa chọn hình nào'); } }, { t: 'Huỷ', f: () => { pendCmd = null; refreshPrompt(); } }]];
const idleSel = () => toolName === 'sel' && tool && tool.btn === 'sel' && !kpBuf && !(proxy && proxy.busy()) && !fromSt;
// Space, Enter khi rảnh tay: đang chờ chọn hình thì chạy lệnh đó; không chọn gì thì lặp lệnh vừa dùng như CAD
function spaceAct() {
  if (pendCmd && idleSel()) { if (sel.size) pendGo(); else { pendCmd = null; refreshPrompt(); } return true; }
  if (SET.rep !== 'off' && lastCmd && idleSel() && !sel.size) { toast('Lặp lệnh: ' + CMD[lastCmd][0]); runCmd(lastCmd); return true; }
  return false;
}
// chữ cái ae bấm: theo ev.code cho khỏi vướng Unikey; chữ tiếng Việt bộ gõ đổi ra (ả, ư, đ…) thì quy ngược về phím Telex
const TELEX_MARK = { '́': 'S', '̀': 'F', '̉': 'R', '̃': 'X', '̣': 'J' };
function deTelex(ch) {
  if (/^[đĐ]$/.test(ch)) return 'DD';
  const d = ch.normalize('NFD'), b = d[0]; if (!/^[a-zA-Z]$/.test(b)) return null;
  let s = b.toUpperCase(), tone = '';
  for (const m of d.slice(1)) { if (m === '̂') s += s; else if (m === '̆' || m === '̛') s += 'W'; else if (TELEX_MARK[m]) tone = TELEX_MARK[m]; else return null; }
  return s + tone;
}
function keyLetter(ev) {
  if (/^Key[A-Z]$/.test(ev.code)) return ev.code[3];
  const k = ev.key || ''; if (/^[a-zA-Z]$/.test(k)) return k.toUpperCase();
  return k.length === 1 ? deTelex(k) : null;
}
const CMDL = { on: false, t: '', hi: 0, nav: false, spec: null, bs: 0, list: [] };
let clXY = null; // chỗ con trỏ chuột (toạ độ màn hình) để đặt ô lệnh cạnh con trỏ
document.addEventListener('pointermove', (ev) => { if (ev.pointerType === 'mouse') clXY = [ev.clientX, ev.clientY]; }, { passive: true });
const clEl = document.createElement('div'); clEl.id = 'cmdl'; clEl.className = 'cmdl'; clEl.hidden = true;
clEl.innerHTML = '<div class="cl-in"><svg viewBox="0 0 24 24"><rect x="3" y="6" width="18" height="12" rx="2"/><path d="M7 10h.01M11 10h.01M15 10h.01M7 14h10"/></svg><span id="clT"></span><i class="cl-car"></i></div><div class="cl-li" id="clLi"></div><p class="cl-hint">Space, Enter, chuột phải: chạy · ↑↓ chọn · Esc thoát · ? xem hết</p>';
document.body.append(clEl);
// bắt đầu gõ lệnh: phím một chữ vẫn chạy ngay như cũ (chạy thử), ô lệnh mở ra để gõ tiếp nếu là alias dài
function clStart(L) {
  CMDL.spec = { k: L, tool, tn: toolName, sel: [...sel], view: { ...view }, h: hist.length, top: hist[hist.length - 1], last: lastCmd, cmd: null };
  lastCmd = null; letterKey(L); CMDL.spec.cmd = lastCmd; if (!lastCmd) lastCmd = CMDL.spec.last;
  CMDL.on = true; CMDL.t = L; CMDL.hi = 0; CMDL.nav = false; CMDL.bs = 0; clDraw();
}
// bỏ lệnh phím một chữ vừa chạy thử: trả công cụ, vùng chọn, khung nhìn; Rã, Nối đã sửa bản vẽ thì trả bản vẽ
function specUndo() {
  const s = CMDL.spec; if (!s) return; CMDL.spec = null;
  if (hist.length !== s.h || hist[hist.length - 1] !== s.top) { doc = JSON.parse(hist.pop()); cache = new WeakMap(); afterChange(); }
  if (tool !== s.tool) setTool('sel');
  sel = new Set(s.sel.filter((id) => byId(id))); Object.assign(view, s.view); lastCmd = s.last;
  updCtx(); refreshPrompt(); redraw();
}
function clClose() { CMDL.on = false; CMDL.t = ''; CMDL.spec = null; clEl.hidden = true; }
// gợi ý: alias bắt đầu bằng chữ đang gõ (ngắn trước), rồi lệnh có tên chứa chữ đó
const unacc = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toUpperCase();
function clSuggest(t) {
  if (!t) return [];
  const out = [], seen = new Set();
  const hit = Object.keys(ALIAS).filter((a) => a.startsWith(t)).sort((a, b) => a.length - b.length || a.localeCompare(b));
  for (const a of hit) { if (seen.has(ALIAS[a])) continue; seen.add(ALIAS[a]); out.push({ a, id: ALIAS[a] }); }
  if (t.length >= 2) for (const id of Object.keys(CMD)) if (!seen.has(id) && unacc(CMD[id][0]).includes(t)) { seen.add(id); out.push({ a: aliasOf(id)[0] || '', id }); }
  return out.slice(0, 7);
}
function clDraw() {
  const t = CMDL.t; $('clT').textContent = t; CMDL.list = clSuggest(t);
  if (CMDL.hi >= CMDL.list.length) CMDL.hi = 0;
  const s = CMDL.spec, li = $('clLi'); li.innerHTML = '';
  CMDL.list.forEach((x, i) => {
    const b = document.createElement('button'); b.type = 'button'; if (i === CMDL.hi) b.className = 'on';
    b.innerHTML = `<b></b><span></span>`; b.firstChild.textContent = x.a; b.lastChild.textContent = CMD[x.id][0];
    b.onpointerdown = (ev) => { ev.preventDefault(); ev.stopPropagation(); CMDL.hi = i; CMDL.nav = true; clGo(); };
    li.append(b);
  });
  if (s && t === s.k && s.cmd && ALIAS[t] !== s.cmd) { const n = document.createElement('p'); n.className = 'cl-now'; n.textContent = `Bấm luôn vào bản vẽ: ${CMD[s.cmd][0]} (phím ${t})`; li.append(n); }
  if (t && !CMDL.list.length) { const n = document.createElement('p'); n.className = 'cl-no'; n.textContent = 'Chưa có lệnh này'; li.append(n); }
  clEl.hidden = false;
  const w = clEl.offsetWidth, h = clEl.offsetHeight;
  let x, y;
  if (clXY && lastPT === 'mouse') { x = clXY[0] + 18; y = clXY[1] + 22; if (x + w > innerWidth - 8) x = clXY[0] - w - 14; if (y + h > innerHeight - 8) y = clXY[1] - h - 14; }
  else { x = (innerWidth - w) / 2; y = innerHeight - h - 120; }
  clEl.style.left = Math.max(8, x) + 'px'; clEl.style.top = Math.max(8, y) + 'px';
}
const clPick = () => (!CMDL.nav && ALIAS[CMDL.t]) || (CMDL.list[CMDL.hi] && CMDL.list[CMDL.hi].id) || null;
// Space, Enter, chuột phải: chạy lệnh đang gõ
function clGo() {
  const t = CMDL.t, id = clPick(), s = CMDL.spec;
  if (!t) { specUndo(); clClose(); return; }
  if (!id) { specUndo(); clClose(); toast(`Chưa có lệnh "${t}" · gõ ? rồi Space để xem danh sách`); return; }
  if (s && t === s.k && s.cmd === id) { clClose(); refreshPrompt(); return; } // phím một chữ đã vào đúng lệnh này
  specUndo(); clClose(); runCmd(id);
}
// bấm chuột trái ra bản vẽ khi ô lệnh đang mở: một chữ thì giữ lệnh của phím đó (L rồi chạm là vẽ line như cũ); gõ đủ alias dài thì vào lệnh đó rồi cú bấm tính luôn cho lệnh mới
function clClick() {
  const t = CMDL.t, id = ALIAS[t], s = CMDL.spec;
  if (t.length > 1 && id && !(s && s.cmd === id)) { specUndo(); clClose(); runCmd(id); return; }
  if (!s || t !== s.k) specUndo();
  clClose();
}
// phím khi ô lệnh đang mở; trả true là đã dùng phím
function clKey(ev) {
  const k = ev.key;
  if (k === 'Shift' || k === 'CapsLock' || k === 'Control' || k === 'Alt' || k === 'Meta') return true;
  if (ev.ctrlKey || ev.metaKey || ev.altKey) { if (CMDL.t !== (CMDL.spec && CMDL.spec.k)) specUndo(); clClose(); return false; }
  if (k === ' ' || k === 'Enter') { ev.preventDefault(); if (!ev.repeat) clGo(); return true; }
  if (k === 'Escape') { ev.preventDefault(); specUndo(); clClose(); return true; }
  if (k === 'Backspace') { ev.preventDefault(); CMDL.t = CMDL.t.slice(0, -1); CMDL.bs++; CMDL.nav = false; CMDL.hi = 0; if (CMDL.spec && CMDL.t !== CMDL.spec.k) specUndo(); clDraw(); return true; }
  if (k === 'ArrowDown' || k === 'ArrowUp') { ev.preventDefault(); if (CMDL.list.length) { CMDL.hi = (CMDL.hi + (k === 'ArrowDown' ? 1 : CMDL.list.length - 1)) % CMDL.list.length; CMDL.nav = true; clDraw(); } return true; }
  if (k === 'Tab') { ev.preventDefault(); const x = CMDL.list[CMDL.hi]; if (x && x.a) { CMDL.t = x.a; CMDL.nav = false; CMDL.hi = 0; if (CMDL.spec && CMDL.t !== CMDL.spec.k) specUndo(); clDraw(); } return true; }
  if (k === '?') { ev.preventDefault(); specUndo(); clClose(); clList(); return true; }
  const L = keyLetter(ev);
  if (L) {
    ev.preventDefault();
    CMDL.t = (CMDL.t + L.slice(-(CMDL.bs + 1))).slice(0, 16); CMDL.bs = 0; CMDL.nav = false; CMDL.hi = 0; // Unikey xoá lùi rồi gửi chữ có dấu: ghép lại đúng các phím đã bấm
    if (CMDL.spec && CMDL.t !== CMDL.spec.k) specUndo();
    clDraw(); return true;
  }
  if (CMDL.spec && CMDL.t !== CMDL.spec.k) specUndo(); // số, mũi tên…: đóng ô lệnh, phím chạy như cũ (L rồi gõ số là số của Line)
  clClose(); return false;
}
if ($('bLenh')) $('bLenh').onclick = () => { closePops(); clList(); };
document.addEventListener('pointerdown', (ev) => {
  if (!CMDL.on || ev.target.closest('#cmdl')) return;
  if (ev.button === 2) { ev.preventDefault(); ev.stopPropagation(); clGo(); return; } // chuột phải = Enter
  clClick();
}, true);
// bảng danh sách lệnh tắt: xem, tìm, sửa alias (lưu trên máy)
function clList() {
  let m = $('mLenh');
  if (!m) {
    m = document.createElement('div'); m.className = 'modal'; m.id = 'mLenh';
    m.innerHTML = '<div class="mcard lcard" role="dialog" aria-label="Lệnh tắt"><h3>Lệnh tắt kiểu CAD</h3><p class="small muted">Gõ chữ ở bản vẽ rồi Space, Enter hoặc chuột phải. Phím một chữ vẫn chạy ngay như cũ, gõ một chữ rồi Space là lấy nghĩa CAD của chữ đó. Sửa alias ở ô bên phải, cách nhau dấu cách.</p><input id="lnFind" placeholder="Tìm lệnh, alias…" autocomplete="off"><div class="ln-rows" id="lnRows"></div><div class="ln-bar"><button type="button" id="lnReset">Về mặc định</button><button type="button" class="go tick" id="lnClose" title="Xong" aria-label="Xong"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5.5 12.5l4.2 4.2L18.5 8"/></svg></button></div></div>';
    document.body.append(m);
    m.addEventListener('pointerdown', (ev) => { if (ev.target === m) m.hidden = true; });
    $('lnClose').onclick = () => { m.hidden = true; };
    $('lnReset').onclick = () => { LS.removeItem('sadcu-alias'); aliasBuild(); paintRows(); toast('Đã về alias mặc định'); };
    $('lnFind').oninput = () => paintRows();
    m.addEventListener('keydown', (ev) => { if (ev.key === 'Escape') { ev.stopPropagation(); m.hidden = true; } });
  }
  const paintRows = () => {
    const q = unacc($('lnFind').value.trim()), box = $('lnRows'); box.innerHTML = '';
    for (const id of Object.keys(CMD)) {
      const al = aliasOf(id); if (q && !unacc(CMD[id][0]).includes(q) && !al.some((a) => a.startsWith(q))) continue;
      const r = document.createElement('label'); r.className = 'ln-row';
      const n = document.createElement('span'); n.textContent = CMD[id][0] + (CMD[id][2] ? ' ·' : ''); if (CMD[id][2]) n.title = 'Chọn hình trước, hoặc gõ lệnh rồi chọn hình, Space';
      const inp = document.createElement('input'); inp.value = al.join(' '); inp.spellcheck = false; inp.autocapitalize = 'characters';
      inp.onchange = () => {
        const v = inp.value.toUpperCase().split(/[\s,;]+/).filter((a) => /^[A-Z][A-Z0-9]*$/.test(a));
        const dup = v.filter((a) => ALIAS[a] && ALIAS[a] !== id);
        ALIAS_ED[id] = v.join(' '); for (const a of dup) { const o = ALIAS[a]; ALIAS_ED[o] = aliasOf(o).filter((x) => x !== a).join(' '); }
        LS.setItem('sadcu-alias', JSON.stringify(ALIAS_ED)); aliasBuild(); paintRows();
        toast(dup.length ? `Đã lưu · ${dup.join(', ')} chuyển sang ${CMD[id][0]}` : 'Đã lưu alias');
      };
      r.append(n, inp); box.append(r);
    }
  };
  paintRows(); m.hidden = false; $('lnFind').value = ''; paintRows();
}

// ================= BÀN PHÍM =================
const KEYMAP = { u: 'cloud', b: 'callout', y: 'giong', h: 'stair', g: 'axis', z: 'level', k: 'measure', a: 'arc', x: 'trim', s: 'stretch', l: 'line', r: 'rect', c: 'circle', w: 'wallax', d: 'dim', t: 'leader', q: 'leader', v: 'sel', o: 'col' };
document.addEventListener('keydown', (ev) => {
  if (ev.target.closest && ev.target.closest('input, textarea')) return;
  if (!$('mXuat').hidden) { // hộp xuất đang mở: Enter là xuất, Esc là đóng, phím khác không chạy lệnh
    if (ev.key === 'Enter') { ev.preventDefault(); xGo(); } else if (ev.key === 'Escape') xClose();
    else if (ev.key === 'ArrowRight' || ev.key === 'ArrowLeft') $(ev.key === 'ArrowRight' ? 'xNext' : 'xPrev').click();
    if (ev.ctrlKey || ev.metaKey) ev.preventDefault();
    return;
  }
  if (CMDL.on && clKey(ev)) return; // ô lệnh tắt đang mở: phím vào ô lệnh
  const k = ev.key;
  if (k === 'Control') { if (!ev.repeat) ctrlLone = true; return; } ctrlLone = false;
  if (k === 'Shift') { if (tool && tool.shiftKey) tool.shiftKey(true); return; } // Trim: giữ Shift là kéo tới (và ngược lại)
  if (k === ' ') { ev.preventDefault(); if (!ev.repeat) { spaceDown = true; spacePanned = false; } return; }
  if ((ev.ctrlKey || ev.metaKey) && k.toLowerCase() === 'z') { ev.preventDefault(); ev.shiftKey ? redo() : undo(); return; }
  if ((ev.ctrlKey || ev.metaKey) && k.toLowerCase() === 'y') { ev.preventDefault(); redo(); return; }
  if ((ev.ctrlKey || ev.metaKey) && k.toLowerCase() === 's') { ev.preventDefault(); xOpen('dxf'); return; } // Ctrl+S: hộp lưu DXF, Enter là lưu
  if ((ev.ctrlKey || ev.metaKey) && k.toLowerCase() === 'p') { ev.preventDefault(); xOpen(XO.fmt === 'dxf' ? 'pdf' : null); return; } // Ctrl+P: hộp xuất (như PLOT)
  if ((ev.ctrlKey || ev.metaKey) && k.toLowerCase() === 'a') { ev.preventDefault(); sel = new Set(doc.ents.filter(visible).map((e) => e.id)); updCtx(); refreshPrompt(); redraw(); return; }
  if (!ev.metaKey && !ev.altKey) { const lt = liveT(); if (lt && lt.liveKey && lt.liveKey(k)) { ev.preventDefault(); if (ev.ctrlKey) ctrlLone = false; refreshPrompt(); return; } } // đang cầm nút kéo, cầm hình: gõ số khoảng dời, giữ Ctrl (copy) vẫn gõ được
  if (ev.ctrlKey && !ev.metaKey && !ev.altKey && /^[0-9.,]$/.test(k) && tool && tool.num && tool.ctrlNum && tool.ctrlNum()) { kpBuf += k; updKeypad(); ev.preventDefault(); return; }
  if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
  if (/^[0-9]$/.test(k) && tool && tool.btn === 'sel' && !tool.num && !ev.ctrlKey && !ev.metaKey && !ev.altKey && sel.size === 1 && rsOk(byId([...sel][0]))) { ev.preventDefault(); setTool('rsize', { id: [...sel][0] }); kpBuf = k; updKeypad(); return; } // chọn hình chữ nhật rồi gõ số là đổi rộng,cao (Nam 21/12/2026)
  if (k === 'Tab' && tool && tool.num) { ev.preventDefault(); if (kpBuf && !/[,.;]$/.test(kpBuf)) { kpBuf += ','; updKeypad(); } return; } // 2000 Tab 140 như CAD, Tab không nhảy ra khỏi bản vẽ
  if (tool && tool.num && tool.unitKey && kpBuf && /^[mc]$/i.test(k) && /[0-9.mc]$/i.test(kpBuf)) { kpBuf += k.toLowerCase(); updKeypad(); ev.preventDefault(); return; } // Scale: gõ 3600mm như SketchUp
  if (tool && tool.num && (/^[0-9.,<+-]$/.test(k) || (k === '@' && !kpBuf) || (tool.star && k === '*') || (tool.xKey && kpBuf && /^[xX*]$/.test(k)))) { kpBuf += k; updKeypad(); ev.preventDefault(); return; }
  if (k === 'Backspace' && kpBuf) { kpBuf = kpBuf.slice(0, -1); updKeypad(); return; }
  if (k === 'Enter') { if (!kpBuf && !ev.repeat && spaceAct()) return; kpKey('ok'); return; } // Enter khi rảnh tay: lặp lệnh vừa dùng như CAD
  if (k === 'Escape') { escKey(); return; }
  if (k === 'Delete' || k === 'Backspace') { if (sel.size) $('ctx').querySelector('[data-cmd="del"]').click(); else if (ruSelOk() && toolName === 'sel') ruDelSel(); return; }
  if (/^Arrow(Up|Down|Left|Right)$/.test(k)) { // đang gõ số dở thì mũi tên là hướng (như nút mũi tên trên bàn phím số); không thì ↑ là xoay 90°
    const dk = { ArrowUp: 'dU', ArrowDown: 'dD', ArrowLeft: 'dL', ArrowRight: 'dR' }[k];
    if (kpBuf && tool && tool.number) { ev.preventDefault(); kpKey(dk); return; }
    if (tool && tool.number && tool.btn !== 'sel' && !(k === 'ArrowUp' && tool.rot90)) { ev.preventDefault(); kpKey(dk); return; } // đang vẽ, chưa gõ số: mũi tên là chọn hướng trước, gõ số rồi Enter
    if (idleSel() && sel.size && nudgeSel(dk, ev.shiftKey)) { ev.preventDefault(); return; } // ← ↑ → ↓ khi rảnh tay: dịch hình đang chọn 1 cm (Shift: 10 cm)
    if (k === 'ArrowUp') { ev.preventDefault(); if (!ev.repeat) rot90Key(); return; } // đang cầm lệnh: ↑ vẫn xoay 90° như các gợi ý trên màn hình
    return;
  }
  if ((k === 'r' || k === 'R') && !ev.shiftKey && ((sel.size && idleSel()) || (tool && tool.btn !== 'sel' && tool.rot90))) { ev.preventDefault(); if (!ev.repeat) rot90Key(); return; } // R: xoay 90° (khi đang chọn hình, rảnh tay)
  if (k === 'F3') { ev.preventDefault(); $('bSnap').click(); return; }
  if (k === 'F8') { ev.preventDefault(); $('bOrtho').click(); return; }
  if ((k === '+' || k === '=') && sel.size && tool && tool.btn === 'sel' && !tool.number && selEnts().some((e) => !lkd(e) && numSlot(e))) { setTool('xf', { kind: 'copy', inc: true }); return; } // phím +: Copy tăng số
  if (k === '?' && SET.cl !== 'off') { ev.preventDefault(); clList(); return; } // ?: bảng lệnh tắt
  const L = keyLetter(ev); if (!L) return; const L1 = L.slice(-1); // chữ cái theo ev.code (Unikey gõ w ra ư cũng nhận là W)
  ev.preventDefault();
  if (ev.shiftKey && L1 === 'H') { setTool('hvung'); return; } // Shift+H: hatch chạm vùng (h thường là cầu thang)
  if (SET.cl === 'off' || document.querySelector('.modal:not([hidden])')) { letterKey(L1); return; } // bảng nổi (chào, khung tên…) đang mở: không hiện ô lệnh
  clStart(L1); // phím một chữ chạy ngay như cũ, ô lệnh mở ra để gõ tiếp alias dài
});
// Dịch nhẹ hình đang chọn bằng mũi tên (← ↑ → ↓): 1 cm (10 đơn vị mm) mỗi lần bấm, Shift 10 cm. Bấm liền nhau gộp thành một bước hoàn tác
let nudgeAt = 0, nudgeKey = '', nudgeH = -1;
function nudgeSel(dk, big) {
  const es = selEnts().filter((e) => !lkd(e)); if (!es.length) return false;
  const st = big ? 100 : 10, d = { dL: [-st, 0], dR: [st, 0], dD: [0, -st], dU: [0, st] }[dk]; if (!d) return false;
  const key = es.map((e) => e.id).sort().join(','), now = Date.now();
  if (!(key === nudgeKey && now - nudgeAt < 1500 && hist.length === nudgeH)) { snapshot(); nudgeH = hist.length; nudgeKey = key; }
  nudgeAt = now;
  for (const e of es) replaceEnt(e, G.transform(e, 'move', { d }));
  afterChange(); return true;
}
// phím một chữ (như cũ): chạy ngay khi bấm
function letterKey(L) {
  const lk = L.toLowerCase();
  if (lk === 'f') { fit(); return; }
  if (sel.size && tool && tool.btn === 'sel') { const m = { m: 'move', o: 'offset', e: 'explode', j: 'join', n: 'array', i: 'mirror' }[lk]; if (m) { $('ctx').querySelector(`[data-cmd="${m}"]`).click(); return; } }
  if (lk === 'p') { const es = selEnts(); setTool('tkb', sel.size && tool && tool.btn === 'sel' && tkHas(es) ? { ids: [...sel] } : {}); return; } // P: đếm block (đang chọn thì đếm các món đã chọn)
  if (lk === 'e') { setTool('trim', { ext: true }); return; } // E (không chọn gì): Kéo tới (EXTEND)
  if (KEYMAP[lk]) setTool(KEYMAP[lk]);
}
// CHUỘT PHẢI = ENTER của AutoCAD, mọi lệnh vẽ và sửa đều theo, lệnh mới không phải tự làm gì thêm:
// 1) đang cầm nút kéo / cầm hình mà gõ số dở: nhận số đó
// 2) đang gõ số trên thanh nhập: nhận số (như Enter)
// 3) lệnh nhiều bước có enterKey() (lưới trục: nhận bước đang gõ): để lệnh tự lo
// 4) còn lại giống Space: escKey() — có endKey() thì chốt phần đang vẽ và ở lại lệnh, không thì chốt (cancel giữ phần đã vẽ) rồi về lệnh chọn
// Lệnh chọn trơn: chỉ bỏ thao tác đang dở, không bỏ chọn (như cũ)
function rightEnd() {
  tapPrev = null; // chuột phải chen giữa thì hai cú chạm trái không tính là chạm đúp
  if (pendCmd && sel.size && idleSel()) { pendGo(); return; } // gõ lệnh rồi chọn hình: chuột phải là chạy lệnh
  const lt = liveT();
  if (lt && lt.liveKey && lt.liveKey('Enter')) { refreshPrompt(); redraw(); return; }
  if (kpBuf && tool && tool.number) { kpKey('ok'); refreshPrompt(); return; }
  if (tool && tool.enterKey && tool.enterKey()) { refreshPrompt(); redraw(); return; }
  if (toolName === 'sel' && tool && tool.btn === 'sel') { if (tool.cancel) tool.cancel(); refreshPrompt(); redraw(); return; }
  escKey();
}
// Esc / chạm phím cách (không kéo màn hình) = kết thúc lệnh
function escKey() { if ((kpBuf || kpPick) && !(tool && tool.endKeys)) { kpBuf = ''; kpPick = null; updKeypad(); return; } closePops(); if (tool && tool.endKey && tool.endKey()) { refreshPrompt(); redraw(); return; } if (tool && tool.btn !== 'sel') { tool.cancel ? tool.cancel() : null; setTool('sel'); } else { sel.clear(); setTool('sel'); } }
document.addEventListener('keyup', (ev) => {
  if (ev.key === 'Shift' && tool && tool.shiftKey) { tool.shiftKey(false); return; }
  if (ev.key === 'Control') { const lone = ctrlLone; ctrlLone = false; if (!lone) { const lt = liveT(); if (lt && lt.ctrlUp) lt.ctrlUp(); return; } const lt = liveT(); if (lt && lt.ctrlTap && lt.ctrlTap()) { refreshPrompt(); redraw(); } return; }
  if (ev.key !== ' ') return; const was = spaceDown; spaceDown = false;
  if (was && !spacePanned && !(ev.target.closest && ev.target.closest('input, textarea'))) { if (spaceAct()) return; escKey(); } // Space khi rảnh tay: chạy lệnh đang chờ chọn hình, hoặc lặp lệnh vừa dùng
});

// ================= NÚT =================
for (const b of document.querySelectorAll('[data-tool]')) b.onclick = () => setTool(b.dataset.tool);
{ // nút Chọn: chạm đúp (bấm đúp) là bật / tắt Kéo khung chọn (tự bắt 2 lần chạm, iPad, điện thoại không có dblclick)
  const b = document.querySelector('[data-tool="sel"]'); let t0 = 0;
  boxSelSync();
  if (b) b.addEventListener('click', () => { const now = performance.now(); if (now - t0 < 400) { t0 = 0; boxSelToggle(); } else t0 = now; });
}
{ // nút Số tròn: chạm đúp (bấm đúp) là đổi 1, 2, 3 ↔ a, b, c (tự bắt 2 lần chạm, iPad, điện thoại không có dblclick)
  const b = document.querySelector('[data-tool="so"]'); let t0 = 0;
  soBtn();
  if (b) b.addEventListener('click', () => { const now = performance.now(); if (now - t0 < 400) { t0 = 0; soMode(); setTool('so'); } else t0 = now; });
}

// điện thoại: Arc gộp chung nút Circle (chạm lần nữa khi đang ở Circle thì đổi sang Arc và ngược lại)
{
  const mq = matchMedia('(max-width: 767px) and (orientation: portrait), (orientation: landscape) and (max-height: 500px) and (pointer: coarse)');
  const cB = document.querySelector('[data-tool="circle"]'), aB = document.querySelector('[data-tool="arc"]');
  const cSvg = cB.querySelector('svg'), cHtml = cSvg.innerHTML, aHtml = aB.querySelector('svg').innerHTML, t0 = cB.title;
  const sync = () => {
    const arcOn = mq.matches && aB.classList.contains('on');
    if (arcOn) cB.classList.add('on');
    cSvg.innerHTML = arcOn ? aHtml : cHtml;
    cB.title = mq.matches ? 'Circle / Arc: chạm lần nữa để đổi qua lại' : t0;
  };
  cB.addEventListener('click', (ev) => {
    if (!mq.matches || !cB.classList.contains('on')) return;
    ev.stopImmediatePropagation(); setTool(aB.classList.contains('on') ? 'circle' : 'arc');
  }, true);
  new MutationObserver(sync).observe(aB, { attributes: true, attributeFilter: ['class'] });
  mq.addEventListener('change', sync); sync();
}
$('bSnap').classList.toggle('on', SET.snap); $('bOrtho').classList.toggle('on', SET.ortho);
$('bSnap').onclick = () => { SET.snap = !SET.snap; saveSet(); $('bSnap').classList.toggle('on', SET.snap); toast(SET.snap ? 'Bật bắt điểm' : 'Tắt bắt điểm'); };
$('bOrtho').onclick = () => { SET.ortho = !SET.ortho; saveSet(); $('bOrtho').classList.toggle('on', SET.ortho); toast(SET.ortho ? 'Khoá phương X, Y' : 'Trục tự do, vẫn hít góc 15°'); };
$('bUndo').onclick = undo; $('bRedo').onclick = redo;
$('bFit').onclick = () => fit();

// điện thoại: thư viện lên thanh trên; bắt điểm, Ortho xuống thanh dưới; bánh răng về góc phải.
// máy tính + thanh công cụ nằm ngang: hai thanh nhỏ (góc trên phải, góc dưới phải) gộp hết vào thanh chính, bánh răng ở cuối bên phải. Máy khác giữ chỗ cũ.
{
  const mqPh = matchMedia('(max-width: 767px) and (orientation: portrait), (orientation: landscape) and (max-height: 500px) and (pointer: coarse)');
  const mqDk = matchMedia('(pointer: fine) and (min-width: 1024px)');
  const mqPort = matchMedia('(max-width: 767px) and (orientation: portrait)');
  const ph = (el) => { const c = document.createComment(el.id); el.before(c); return c; };
  const home = ['bUndo', 'bRedo', 'bLib', 'bLop', 'bCd', 'bSnap', 'bOrtho', 'bScale', 'bFit', 'bKey'].map((id) => [id, ph($(id))]);
  const sep = () => { const s = document.createElement('span'); s.className = 'sep gop'; return s; };
  const T = $('tools'), defOrder = [...T.children].filter((e) => !e.classList.contains('hdl'));
  const keyOf = (e) => e.classList.contains('sep') ? '|' : e.id || 'tool:' + e.dataset.tool;
  // bánh răng luôn ở mép phải cùng của thanh, có vạch ngăn đứng trước
  const pinCd = () => { const cd = $('bCd'); if (cd.parentNode !== T) return; cd.remove(); const l = T.lastElementChild; if (l && !l.classList.contains('sep')) T.append(sep()); T.append(cd); };
  const saveOrder = () => {
    pinCd();
    T.querySelectorAll('.sep').forEach((e) => { const p = e.previousElementSibling; if (!p || p.classList.contains('hdl') || p.classList.contains('sep') || !e.nextElementSibling) e.remove(); });
    LS.setItem('sadcu-order', JSON.stringify([...T.children].filter((e) => !e.classList.contains('hdl')).map(keyOf)));
  };
  // máy tính: thứ tự nút người dùng tự sắp (giữ nút rồi kéo)
  const applyOrder = () => {
    let saved; try { saved = JSON.parse(LS.getItem('sadcu-order') || 'null'); } catch { saved = null; }
    if (!Array.isArray(saved)) return;
    // Nam 14/12/2026: bản trước để nút Số rơi ra cuối thanh (sau bánh răng); đưa nó về cạnh nút Chữ một lần
    if (LS.getItem('sadcu-order-v') !== '2') { saved = saved.filter((k) => k !== 'tool:so'); LS.setItem('sadcu-order-v', '2'); }
    const def = [...T.children].filter((e) => !e.classList.contains('hdl') && !e.classList.contains('sep'));
    const map = new Map(def.map((e) => [keyOf(e), e]));
    T.querySelectorAll('.sep').forEach((e) => e.remove());
    for (const k of saved) { if (k === '|') T.append(sep()); else if (map.has(k)) { T.append(map.get(k)); map.delete(k); } }
    // nút mới (chưa có trong thứ tự đã lưu) đứng ngay sau nút kề trước nó ở thứ tự gốc, không rơi ra cuối thanh
    for (const e of [...map.values()]) { const prev = def.slice(0, def.indexOf(e)).reverse().find((d) => !map.has(keyOf(d))); map.delete(keyOf(e)); if (prev) prev.after(e); else T.append(e); }
    saveOrder();
  };
  placeBars = () => {
    for (const [id, c] of home) c.after($(id));
    document.querySelectorAll('#tools .sep.gop, #tools .sep.pad').forEach((e) => e.remove());
    for (const e of defOrder) T.append(e);
    const dk = !mqPh.matches && mqDk.matches && !tbVert();
    document.documentElement.toggleAttribute('data-gop', dk);
    const pad = !mqPh.matches && !dk && matchMedia('(min-width: 768px) and (max-width: 1180px)').matches; // Nam 14/12/2026: iPad nối các tab nhỏ vào một tab dài trên cùng
    document.documentElement.toggleAttribute('data-pad', pad);
    if (pad) { const sp = document.createElement('span'); sp.className = 'sep pad'; $('tools').append(sp, $('bScale'), $('bFit'), $('bKey')); }
    if (mqPh.matches) {
      $('tools').append($('bLib'), $('bLop'));
      $('barR').append($('bSnap'), $('bOrtho'));
      $('barB').append($('bCd'));
      // Nam 18/12/2026: điện thoại dọc, hoàn tác lên góc trên phải (cạnh tay bấm lệnh), nút Số xuống thanh đáy, bỏ nút làm lại (chạm 3 ngón vẫn làm lại)
      if (mqPort.matches) { $('tools').append($('bUndo')); $('bRedo').before(T.querySelector('[data-tool="so"]')); }
    } else if (dk) {
      $('tools').append(sep(), $('bUndo'), $('bRedo'), sep(), $('bLib'), $('bLop'), sep(), $('bScale'), $('bFit'), $('bKey'), sep(), $('bCd'));
      applyOrder();
    }
  };
  $('bSortReset').onclick = () => { LS.removeItem('sadcu-order'); placeBars(); toast('Đã đặt lại chỗ các nút'); };
  // giữ một nút trên thanh chính khoảng 0,4 giây rồi kéo để đổi chỗ
  T.addEventListener('pointerdown', (ev) => {
    const b = ev.target.closest('button'); if (!b || !T.contains(b) || b.id === 'bCd' || ev.button !== 0 || ev.pointerType !== 'mouse' || !document.documentElement.hasAttribute('data-gop') || SET.bsort === 'off') return;
    const x0 = ev.clientX, y0 = ev.clientY; let on = false;
    const tm = setTimeout(() => { on = true; b.classList.add('sortdrag'); document.body.style.cursor = 'grabbing'; }, 400);
    const mv = (e) => {
      if (!on) { if (Math.hypot(e.clientX - x0, e.clientY - y0) > 6) clearTimeout(tm), end(false); return; }
      const bs = [...T.children].filter((c) => c !== b && c.tagName === 'BUTTON' && !c.hidden && c.id !== 'bCd');
      const nx = bs.find((c) => { const r = c.getBoundingClientRect(); return e.clientX < r.left + r.width / 2; });
      if (nx) { if (b.nextElementSibling !== nx) nx.before(b); } else bs[bs.length - 1].after(b);
    };
    const end = (save) => {
      clearTimeout(tm); removeEventListener('pointermove', mv); removeEventListener('pointerup', up); removeEventListener('pointercancel', up);
      if (on) { b.classList.remove('sortdrag'); document.body.style.cursor = ''; if (save) saveOrder(); const kill = (c) => { c.stopImmediatePropagation(); c.preventDefault(); }; addEventListener('click', kill, true); setTimeout(() => removeEventListener('click', kill, true), 60); }
    };
    const up = () => end(true);
    addEventListener('pointermove', mv); addEventListener('pointerup', up); addEventListener('pointercancel', up);
  });
  placeBars.ready = true;
  placeBars(); mqPh.addEventListener('change', placeBars); mqPort.addEventListener('change', placeBars); mqDk.addEventListener('change', placeBars); matchMedia('(min-width: 768px) and (max-width: 1180px)').addEventListener('change', placeBars);
}

// file người khác gửi hay có vài nét lạc ở rất xa (điểm, cung bán kính khổng lồ…): mở file thì phóng vào phần chính, bỏ nét lạc
function fitCore(list) {
  if (list.length < 20) return list;
  const cs = list.map((e) => { const b = info(e).bb; return [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2, b[2] - b[0], b[3] - b[1]]; });
  const q = (arr, t) => arr[Math.min(arr.length - 1, Math.floor(arr.length * t))];
  const xs = cs.map((c) => c[0]).sort((a, b) => a - b), ys = cs.map((c) => c[1]).sort((a, b) => a - b);
  // lấy 80% tâm hình ở giữa, nới thêm một khoảng bằng chính nó mỗi bên; nét dài quá 3 lần vùng đó cũng coi là lạc
  const x0 = q(xs, 0.1), x1 = q(xs, 0.9), y0 = q(ys, 0.1), y1 = q(ys, 0.9), sx = Math.max(x1 - x0, y1 - y0, 1), sy = sx;
  const core = list.filter((e, i) => { const c = cs[i]; return c[0] >= x0 - sx && c[0] <= x1 + sx && c[1] >= y0 - sy && c[1] <= y1 + sy && c[2] < sx * 3 && c[3] < sy * 3; });
  return core.length ? core : list;
}
function fit(ents) {
  const list = (ents || doc.ents).filter(visible);
  if (!list.length) { view.cx = 1500; view.cy = 1000; view.z = Math.min(W / 4000, H / 3000); redraw(); return; }
  const bb = [Infinity, Infinity, -Infinity, -Infinity];
  for (const e of list) { const b = info(e).bb; bb[0] = Math.min(bb[0], b[0]); bb[1] = Math.min(bb[1], b[1]); bb[2] = Math.max(bb[2], b[2]); bb[3] = Math.max(bb[3], b[3]); }
  const w = Math.max(bb[2] - bb[0], 1), h = Math.max(bb[3] - bb[1], 1);
  const padX = W < 768 ? 30 : 140, padY = W < 768 ? 150 : 90;
  view.z = Math.min((W - padX) / w, (H - padY) / h);
  view.cx = (bb[0] + bb[2]) / 2; view.cy = (bb[1] + bb[3]) / 2; redraw(); saveDoc();
}

// ---------- bảng nổi ----------
function closePops() { for (const p of document.querySelectorAll('.pop')) p.hidden = true; lopAssign = false; const cp = $('cpick'); if (cp) cp.remove(); const hp = $('hpick'); if (hp) { hp.remove(); redraw(); } const lp = $('lpick'); if (lp) lp.remove(); const tp = $('ltpick'); if (tp) tp.remove(); }
function openPop(id, anchor, assign) {
  const p = $(id); const was = !p.hidden; closePops(); if (was && !assign) return;
  p.hidden = false;
  if (id === 'pLop') { lopAssign = !!assign; renderLayers(); }
  if (id === 'pLib') { renderLib(); if (!p._pn) p._pn = panelize(p, 'lib', { w: 340, h: 470, minW: 240, minH: 260 }); }
  if (id === 'pScale') renderScales();
  if (id === 'pCd') renderSet();
  const r = anchor.getBoundingClientRect(), pw = p.offsetWidth, ph = p.offsetHeight;
  let x = Math.min(Math.max(10, r.left + r.width / 2 - pw / 2), innerWidth - pw - 10);
  let y = r.bottom + 8; if (y + ph > innerHeight - 10) y = Math.max(10, r.top - ph - 8);
  if (anchor.closest('.ctx')) { y = r.top - ph - 10; }
  p.style.left = x + 'px'; p.style.top = y + 'px';
  if (p._pn) p._pn.restore();
}
for (const b of document.querySelectorAll('[data-pop]')) b.addEventListener('click', (ev) => { ev.stopPropagation(); openPop(b.dataset.pop, b); });
document.addEventListener('pointerdown', (ev) => { if (!ev.target.closest('.pop, [data-pop], .ctx, .cpick, .hpick, .lpick, .ltpick, #ring')) closePops(); }, true);

// tỷ lệ
function renderScales() {
  const box = $('scales'); box.innerHTML = '';
  for (const s of SCALES) {
    const b = document.createElement('button'); b.textContent = '1/' + s; b.classList.toggle('on', s === SET.sc);
    b.onclick = () => {
      SET.sc = s; saveSet(); $('scText').textContent = '1/' + s;
      const es = selEnts().filter((e) => e.t === 'dim' || e.t === 'text');
      if (es.length) { snapshot(); for (const e of es) { if (e.t === 'dim') replaceEnt(e, { ...e, sc: s }); else replaceEnt(e, { ...e, h: e.h / (e.sc0 || (e.h / SET.txt) || s) * s, sc0: s }); } afterChange(); toast(`Đổi ${es.length} dim, chữ sang 1/${s}`); }
      renderScales(); redraw();
    };
    box.appendChild(b);
  }
}
$('scText').textContent = '1/' + SET.sc;

// layer
let lopAssign = false;
const EYE = '<svg viewBox="0 0 24 24"><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/></svg>';
const EYE_OFF = '<svg viewBox="0 0 24 24"><path d="M4 4l16 16M9.9 5.8A9.6 9.6 0 0 1 12 5.5C18 5.5 21.5 12 21.5 12a17 17 0 0 1-3 3.7M6.1 7.6A16.4 16.4 0 0 0 2.5 12S6 18.5 12 18.5a9 9 0 0 0 4.3-1.1"/></svg>';
const LOCK_ON = '<svg viewBox="0 0 24 24"><rect x="5" y="10.5" width="14" height="10" rx="2.5"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/></svg>';
const LOCK_OFF = '<svg viewBox="0 0 24 24"><rect x="5" y="10.5" width="14" height="10" rx="2.5"/><path d="M8 10.5V8a4 4 0 0 1 7.6-1.8"/></svg>';
const PALETTE = [7, 1, 30, 2, 3, 140, 4, 5, 6, 8];
const LWS = [0, 0.13, 0.18, 0.25, 0.35, 0.5, 0.7];
function renderLayers() {
  const box = $('lopList'); box.innerHTML = '';
  $('lopHead').textContent = lopAssign ? `Chuyển ${sel.size} đối tượng sang layer:` : 'Layer';
  const cnt = {}; for (const e of doc.ents) cnt[e.L] = (cnt[e.L] || 0) + 1;
  const names = Object.keys(doc.layers).sort((a, b) => (a === '0') - (b === '0') || a.localeCompare(b));
  for (const n of names) {
    const L = doc.layers[n];
    const row = document.createElement('div'); row.className = 'lrow' + (L.on === false ? ' off' : '') + (L.lk ? ' lkd' : '') + (lopAssign ? ' pick' : '');
    const sw = document.createElement('button'); sw.className = 'sw'; sw.style.background = aciCss(L.c); sw.title = 'Đổi màu';
    const ln = document.createElement('button'); ln.className = 'ln'; ln.textContent = n;
    const lw = document.createElement('button'); lw.className = 'lw'; lw.textContent = L.lw ? L.lw.toFixed(2) : 'mặc định'; lw.title = 'Độ dày nét (mm)';
    const c = document.createElement('span'); c.className = 'cnt'; c.textContent = cnt[n] || '';
    const eye = document.createElement('button'); eye.className = 'eye'; eye.innerHTML = L.on === false ? EYE_OFF : EYE;
    sw.onclick = (ev) => { ev.stopPropagation(); colorPick(sw, L.c, (c) => { L.c = c; afterChange(); }); };
    lw.onclick = () => { L.lw = LWS[(LWS.indexOf(L.lw || 0) + 1) % LWS.length]; afterChange(); };
    eye.onclick = () => { L.on = L.on === false; afterChange(); };
    const lkb = document.createElement('button'); lkb.className = 'eye lk' + (L.lk ? ' on' : ''); lkb.title = L.lk ? 'Mở khoá layer' : 'Khoá layer (vẫn thấy, bắt điểm được, không sửa nhầm)'; lkb.innerHTML = L.lk ? LOCK_ON : LOCK_OFF;
    lkb.onclick = () => { if (L.lk) delete L.lk; else L.lk = 1; if (L.lk) { const ids = new Set(doc.ents.filter((e) => e.L === n).map((e) => e.id)); for (const id of [...sel]) if (ids.has(id)) sel.delete(id); } afterChange(); saveDoc(true); toast(L.lk ? `Đã khoá layer ${n}: vẫn thấy, vẫn bắt điểm, không sửa được` : `Đã mở khoá layer ${n}`); };
    ln.onclick = () => {
      if (lopAssign) { snapshot(); for (const e of selEnts()) replaceEnt(e, { ...e, L: n }); afterChange(); closePops(); toast('Đã chuyển sang ' + n); }
      else if (L.lk) toast(`Layer ${n} đang khoá: mở khoá rồi mới chọn để sửa`);
      else { sel = new Set(doc.ents.filter((e) => e.L === n && visible(e)).map((e) => e.id)); setTool('sel'); toast(`Chọn ${sel.size} đối tượng layer ${n}`); }
    };
    row.append(sw, ln, lw, c, lkb, eye); box.appendChild(row);
  }
  $('lopNote').hidden = lopAssign;
}
/* thanh nhộng dọc các chấm màu, hiện cạnh ô màu vừa bấm */
function colorPick(anchor, cur, done) {
  let bar = $('cpick');
  if (bar && bar.dataset.for === anchor.dataset.k) { bar.remove(); return; }
  if (bar) bar.remove();
  bar = document.createElement('div'); bar.id = 'cpick'; bar.className = 'cpick'; anchor.dataset.k = anchor.dataset.k || String(Math.random()); bar.dataset.for = anchor.dataset.k;
  for (const c of PALETTE) {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'cdot' + (c === cur ? ' on' : ''); b.style.background = aciCss(c); b.title = 'Màu ' + c;
    b.onclick = (ev) => { ev.stopPropagation(); bar.remove(); done(c); };
    bar.appendChild(b);
  }
  document.body.appendChild(bar);
  /* đặt ngoài mép trái bảng layer, cách ~3mm (11px), cạnh trên ngang cạnh trên bảng */
  const pan = anchor.closest('.pop') || anchor, r = pan.getBoundingClientRect(), h = bar.offsetHeight;
  bar.style.left = Math.round(Math.max(8, r.left - bar.offsetWidth - 11)) + 'px';
  bar.style.top = Math.round(Math.max(8, Math.min(innerHeight - h - 8, r.top))) + 'px';
  const off = (ev) => { if (!bar.contains(ev.target) && ev.target !== anchor) { bar.remove(); removeEventListener('pointerdown', off, true); } };
  setTimeout(() => addEventListener('pointerdown', off, true), 0);
}
const aciCss = (n) => { const rgb = n === 7 ? 0xffffff : (ACI[n] ?? 0xffffff); return '#' + rgb.toString(16).padStart(6, '0'); };

// cài đặt
function renderSet() {
  for (const seg of document.querySelectorAll('#pCd .seg')) {
    const k = seg.dataset.set;
    for (const b of seg.children) {
      const v = b.dataset.v;
      const on = seg.classList.contains('multi') ? SET[k].includes(v) : String(SET[k]) === v;
      b.classList.toggle('on', on);
      b.onclick = () => {
        if (seg.classList.contains('multi')) { SET[k] = SET[k].includes(v) ? SET[k].filter((x) => x !== v) : [...SET[k], v]; }
        else SET[k] = isNaN(+v) ? v : +v;
        dimSetHook(k); saveSet(); applyBg(); cache = new WeakMap(); renderSet(); redraw(); updKeypad();
      };
    }
  }
  for (const s of document.querySelectorAll('#pCd .stp')) {
    const k = s.dataset.set, st = +s.dataset.step, mn = +s.dataset.min, mx = +s.dataset.max;
    s.querySelector('output').textContent = fmtNum(SET[k]) + (s.dataset.u || '');
    for (const b of s.querySelectorAll('button')) b.onclick = () => { SET[k] = Math.max(mn, Math.min(mx, Math.round((SET[k] + st * +b.dataset.d) * 100) / 100)); dimSetHook(k); saveSet(); cache = new WeakMap(); renderSet(); redraw(); };
  }
}
function applyBg() { document.documentElement.dataset.barb = SET.barb || 'auto'; if (document.documentElement.dataset.tbo !== (SET.tbo || 'auto')) { document.documentElement.dataset.tbo = SET.tbo || 'auto'; placeTools(); if (placeBars && placeBars.ready) placeBars(); } if (POS.barB && !$('barB').hidden) requestAnimationFrame(() => placeBar($('barB'), POS.barB[0], POS.barB[1])); document.documentElement.dataset.bg = SET.bg; document.querySelector('meta[name=theme-color]').content = SET.bg === 'den' ? '#000000' : '#ffffff'; }

// menu tệp
function menuAct(ev) {
  const b = ev.target.closest('[data-act]'); if (!b) return; const a = b.dataset.act; closePops();
  if ((a === 'new' || a === 'open' || a === 'link' || a === 'dxf' || a === 'png') && beBusy()) return;
  if (a === 'link') openLinkBox();
  if (a === 'new') { const had = doc.ents.length; snapshot(); doc = { ents: [], layers: DEF_LAYERS() }; sel.clear(); cache = new WeakMap(); afterChange(); fit(); if (had) toast('Đã sang bản mới, bấm Hoàn tác nếu nhầm'); }
  if (a === 'open') $('file').click();
  if (a === 'dxf') xOpen('dxf');
  if (a === 'png') xOpen(XO.fmt === 'dxf' ? 'png' : null);
  if (a === 'khung') openKhung();
  if (a === 'donate') openDonate();
}
$('pMenu').addEventListener('click', menuAct);
// iPhone, iPad, Android làm mờ file .dwg nếu lọc theo đuôi → bỏ bộ lọc (như coicad)
if (/iP(hone|ad|od)|Android/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) $('file').removeAttribute('accept');
$('file').onchange = async () => { const f = $('file').files[0]; $('file').value = ''; if (f) openFile(f); };
// mở DXF ngay trên luồng chính; DWG thì đọc ở luồng nền (js/doc-dwg.js) cho khỏi đứng màn hình
let dwgWorker = null;
async function openFile(f) {
  if (beBusy()) return;
  if (dwgWorker) { toast('Đang đọc file DWG, chờ chút nhé'); return; }
  try {
    const buf = await f.arrayBuffer();
    const head = String.fromCharCode(...new Uint8Array(buf, 0, Math.min(buf.byteLength, 6)));
    if (/^AC1[.\d]/.test(head) || /^AC2\.\d/.test(head)) { openDwg(f, buf); return; }
    const txt = decodeDxf(buf);
    if (!/SECTION/.test(txt.slice(0, 2000))) { toast('File này không phải DWG hay DXF dạng chữ'); return; }
    loadRead(f, readDxf(txt));
  } catch (e) { console.error(e); toast('Không đọc được file: ' + (e.message || e)); }
}
function openDwg(f, buf) {
  const mb = buf.byteLength / 1048576;
  const t0 = performance.now();
  const phone = matchMedia('(pointer: coarse)').matches && Math.min(innerWidth, innerHeight) < 600;
  busyToast('Đang mở ' + f.name + (mb >= 5 ? ` (${mb.toFixed(0)} MB, file nặng nên hơi lâu` + (phone && mb >= 20 ? ', điện thoại có thể không đủ bộ nhớ' : '') + ')' : '') + '…');
  const w = dwgWorker = new Worker(new URL('./doc-dwg.js', import.meta.url), { type: 'module' });
  const end = () => { w.terminate(); dwgWorker = null; };
  w.onmessage = (ev) => {
    const m = ev.data;
    if (m.type === 'progress') busyToast(m.msg);
    else if (m.type === 'error') { end(); toast('Không mở được DWG: ' + m.msg); }
    else if (m.type === 'done') { end(); loadRead(f, m.r, (performance.now() - t0) / 1000); }
  };
  w.onerror = (ev) => { end(); console.error(ev); toast('Không mở được DWG: ' + (ev.message || 'máy hết bộ nhớ hoặc trình duyệt không hỗ trợ')); };
  w.postMessage({ buf }, [buf]);
}
/* MTEXT của file người khác có khung rộng (mã 41) mà không có \\P: tự ngắt dòng theo khung như AutoCAD */
function wrapText(s, h, wd, slack = 1.04, bold) {
  const lim = wd * slack, out = [];
  for (const line of String(s).split('\n')) {
    if (measureW(line, h, bold) <= lim) { out.push(line); continue; }
    let cur = '';
    for (const w of (line.match(/\s*\S+\s*/g) || [])) { const t = cur + w; if (cur && measureW(t.trimEnd(), h, bold) > lim) { out.push(cur.trimEnd()); cur = w.trimStart(); } else cur = t; }
    out.push(cur.trimEnd());
  }
  return out.join('\n');
}
function loadRead(f, r, sec) {
  snapshot();
  const layers = DEF_LAYERS(); Object.assign(layers, r.layers);
  for (const e of r.ents) {
    e.id = nid++;
    if (e.t === 'dim' && !e.sc) e.sc = SET.sc;
    if (e.hsA != null) { if (e.hatch !== 'SOLID') { const h = e.hsA / hatchScale(e.hatch, SET.sc, 1); if (h > 0 && isFinite(h) && Math.abs(h - 1) > 1e-3) e.hs = Math.round(h * 1000) / 1000; } delete e.hsA; }
  }
  doc = { ents: r.ents, layers }; sel.clear(); cache = new WeakMap();
  const nTruc = layers['SO-TRUC'] ? gridAdopt(null) : 0; // file SADCU lưu ra có lưới trục: nhận lại thành lưới sống
  const nCote = coteRelink(); // cote cao độ lưu kèm mốc (XDATA): nối lại mốc, số tự đọc tiếp
  stairRelink(); const nThang = doc.ents.filter(isStair).length; // thang lưu kèm tham số (XDATA): dim n×b nối lại
  afterChange(); fit(fitCore(doc.ents.filter(visible)));
  saveFail = false;
  const msg = `Đã mở ${f.name}: ${r.ents.length.toLocaleString('vi-VN')} đối tượng` + (nTruc ? `, nhận lại ${nTruc} trục` : '') + (nThang ? `, ${nThang} thang` : '') + (nCote ? `, ${nCote} cote cao độ tự đọc` : '') + (sec >= 2 ? ` trong ${sec.toFixed(0)} giây` : '') + (r.ents.length > 200000 ? '. Bản vẽ rất nặng, máy yếu sẽ giật' : '');
  toast(msg); setTimeout(() => { if (saveFail) toast(msg + '. Máy không tự lưu được bản này, sửa xong nhớ Lưu DXF'); }, 600); // chờ lượt tự lưu (400ms) xong
}
// kéo thả file
addEventListener('dragover', (ev) => ev.preventDefault());
addEventListener('drop', (ev) => { ev.preventDefault(); const f = ev.dataTransfer.files[0]; if (f) openFile(f); });

// ---------- mở bản vẽ từ link (Dropbox, OneDrive, GitHub, link tải thẳng) ----------
// Link sadcu dạng sadcu/?mo=<link file> gửi cho ae: bấm vào là mở thẳng bản vẽ ở máy nào cũng được.
const DRIVE_KEY = ''; // khoá API Google (chỉ đọc file công khai, giới hạn theo tên miền). Chưa có thì link Google Drive báo tải về máy.
function linkSrc(raw) {
  let u; try { u = new URL(raw.trim()); } catch { return { err: 'Link chưa đúng, ae chép lại nguyên link nhé' }; }
  if (!/^https?:$/.test(u.protocol)) return { err: 'Link chưa đúng, ae chép lại nguyên link nhé' };
  const h = u.hostname.replace(/^www\./, '');
  // Dropbox: trang dropbox.com không cho app tải, đổi sang dl.dropboxusercontent.com (giữ rlkey)
  if (h === 'dropbox.com' || h.endsWith('.dropbox.com')) { u.hostname = 'dl.dropboxusercontent.com'; u.searchParams.delete('dl'); u.searchParams.delete('raw'); u.searchParams.delete('st'); return { url: u.href }; }
  // Google Drive: file/d/<id>/view, open?id=, uc?id=
  if (h === 'drive.google.com' || h === 'drive.usercontent.google.com' || h === 'docs.google.com') {
    const id = (u.pathname.match(/\/d\/([\w-]{10,})/) || [])[1] || u.searchParams.get('id');
    if (!id) return { err: 'Link Google Drive này là thư mục, ae mở thư mục rồi chép link của đúng file DWG, DXF nhé' };
    if (!DRIVE_KEY) return { err: 'Link Google Drive chưa mở thẳng được trong sadcu. Ae tải file về máy rồi bấm logo, Mở file DWG, DXF nhé', drive: 1 };
    return { url: `https://www.googleapis.com/drive/v3/files/${id}?alt=media&key=${DRIVE_KEY}` };
  }
  // OneDrive: link chia sẻ → API shares (u! + base64url)
  if (h === '1drv.ms' || h.endsWith('onedrive.live.com') || /sharepoint\.com$/.test(h)) {
    const b = btoa(unescape(encodeURIComponent(u.href))).replace(/=+$/, '').replace(/\//g, '_').replace(/\+/g, '-');
    return { url: `https://api.onedrive.com/v1.0/shares/u!${b}/root/content` };
  }
  // GitHub: trang blob → raw
  if (h === 'github.com' && /\/blob\//.test(u.pathname)) return { url: 'https://raw.githubusercontent.com' + u.pathname.replace('/blob/', '/') };
  return { url: u.href };
}
function linkName(raw) {
  try { const u = new URL(raw); const n = decodeURIComponent(u.pathname.split('/').filter(Boolean).pop() || ''); if (/\.(dwg|dxf)$/i.test(n)) return n; } catch { /* bỏ qua */ }
  return 'bản vẽ từ link';
}
function linkShare(raw) { return location.origin + location.pathname + '?mo=' + encodeURIComponent(raw.trim()); }
async function openLink(raw) {
  if (beBusy()) return false;
  if (dwgWorker) { toast('Đang đọc file DWG, chờ chút nhé'); return false; }
  const src = linkSrc(raw); if (src.err) { toast(src.err); return false; }
  busyToast('Đang tải bản vẽ từ link…');
  let res;
  try { res = await fetch(src.url, { mode: 'cors', redirect: 'follow' }); }
  catch (e) { console.error(e); toast('Trang chứa file không cho tải thẳng (hoặc mất mạng). Ae tải file về máy rồi bấm logo, Mở file DWG, DXF nhé'); return false; }
  if (!res.ok) { toast(res.status === 404 || res.status === 403 || res.status === 401 ? 'Không tải được: link chưa để chế độ ai có link cũng xem, hoặc file đã bị xoá' : 'Không tải được bản vẽ (lỗi ' + res.status + ')'); return false; }
  // tải từng khúc để báo số MB, file DWG nặng đỡ sốt ruột
  const tot = +res.headers.get('content-length') || 0, parts = []; let got = 0, last = 0;
  if (res.body && res.body.getReader) {
    const rd = res.body.getReader();
    for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); got += value.length; if (performance.now() - last > 300) { last = performance.now(); busyToast(`Đang tải bản vẽ… ${(got / 1048576).toFixed(1)}` + (tot ? `/${(tot / 1048576).toFixed(1)}` : '') + ' MB'); } }
  } else parts.push(new Uint8Array(await res.arrayBuffer()));
  let name = linkName(raw);
  const cd = res.headers.get('content-disposition') || '', m = cd.match(/filename\*=UTF-8''([^;]+)/i) || cd.match(/filename="?([^";]+)"?/i);
  if (m) { try { name = decodeURIComponent(m[1]); } catch { name = m[1]; } }
  await openFile(new File(parts, name));
  return true;
}
function openLinkBox() {
  const m = $('linkM'), inp = $('linkU'); m.hidden = false; inp.value = ''; setTimeout(() => inp.focus(), 50);
  // có link trong bộ nhớ tạm thì điền sẵn (máy cho phép đọc)
  if (navigator.clipboard && navigator.clipboard.readText) navigator.clipboard.readText().then((t) => { if (!inp.value && /^https?:\/\/\S+$/.test((t || '').trim())) inp.value = t.trim(); }).catch(() => {});
}
$('linkGo').onclick = () => { const v = $('linkU').value; if (!v.trim()) { $('linkU').focus(); return; } $('linkM').hidden = true; openLink(v); };
$('linkU').addEventListener('keydown', (ev) => { ev.stopPropagation(); if (ev.key === 'Enter') $('linkGo').click(); if (ev.key === 'Escape') $('linkM').hidden = true; });
$('linkCopy').onclick = async () => {
  const v = $('linkU').value; if (!v.trim()) { $('linkU').focus(); return; }
  const src = linkSrc(v); if (src.err) { toast(src.err); return; }
  const s = linkShare(v);
  try { await navigator.clipboard.writeText(s); toast('Đã chép link sadcu, dán gửi ae qua Zalo, Gmail…'); }
  catch { $('linkU').value = s; $('linkU').select(); toast('Máy không cho chép tự động, ae chép link trong ô nhé'); }
};
$('linkM').addEventListener('click', (e) => { if (e.target.id === 'linkM') $('linkM').hidden = true; });
// khi mở app: link sadcu/?mo=…, file chia sẻ từ app khác (Android: ?chia-se), hoặc mở bằng sadcu trên máy tính (file_handlers)
async function openOnLaunch() {
  const q = new URLSearchParams(location.search);
  const mo = q.get('mo'), shared = q.has('chia-se');
  if (mo || shared) { $('hello').hidden = true; history.replaceState(null, '', location.pathname + location.hash); } // bỏ khỏi thanh địa chỉ: tải lại trang thì giữ bản đang sửa
  if (mo) await openLink(mo);
  if (shared && 'caches' in window) {
    try {
      const c = await caches.open('share-sadcu'), r = await c.match('file');
      if (r) { const name = decodeURIComponent(r.headers.get('x-name') || 'ban-ve'); const f = new File([await r.blob()], name); await c.delete('file'); openFile(f); }
      else toast('Không nhận được file chia sẻ, ae thử lại nhé');
    } catch (e) { console.error(e); toast('Không nhận được file chia sẻ: ' + (e.message || e)); }
  }
  if ('launchQueue' in window) window.launchQueue.setConsumer(async (p) => { if (p.files && p.files.length) openFile(await p.files[0].getFile()); });
}

const LOGO = new Image(); LOGO.src = 'anh/logo-trong.svg';
function fileBase() { const s = (KHUNG.ten || 'sadcu').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').replace(/[^\w-]+/g, '-').replace(/^-|-$/g, ''); return s || 'sadcu'; }
// zip không nén, để gói file .dxf khi trình chứa chỉ cho tải zip
const CRC_T = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function zip1(name, bytes) {
  let crc = 0xFFFFFFFF; for (const b of bytes) crc = CRC_T[(crc ^ b) & 255] ^ (crc >>> 8); crc = (crc ^ 0xFFFFFFFF) >>> 0;
  const nm = new TextEncoder().encode(name), n = bytes.length;
  const lh = new DataView(new ArrayBuffer(30)); lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true); lh.setUint32(14, crc, true); lh.setUint32(18, n, true); lh.setUint32(22, n, true); lh.setUint16(26, nm.length, true);
  const ch = new DataView(new ArrayBuffer(46)); ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(8, 0x0800, true); ch.setUint32(16, crc, true); ch.setUint32(20, n, true); ch.setUint32(24, n, true); ch.setUint16(28, nm.length, true);
  const off = 30 + nm.length + n, cdl = 46 + nm.length;
  const ed = new DataView(new ArrayBuffer(22)); ed.setUint32(0, 0x06054b50, true); ed.setUint16(8, 1, true); ed.setUint16(10, 1, true); ed.setUint32(12, cdl, true); ed.setUint32(16, off, true);
  return new Blob([lh, nm, bytes, ch, nm, ed], { type: 'application/zip' });
}
let dlCap; try { if (window.claude && window.claude.use) dlCap = window.claude.use('downloads').catch(() => null); } catch { dlCap = null; }
const DL_OK = /\.(png|jpg|jpeg|svg|pdf|zip|txt|json|csv)$/i;
async function download(blob, name) {
  const cap = dlCap ? await dlCap : null;
  if (cap) {
    let data = blob, fn = name;
    if (!DL_OK.test(name)) { data = zip1(name, new Uint8Array(await blob.arrayBuffer())); fn = name.replace(/\.[^.]+$/, '') + '.zip'; toast('Trong artifact chỉ tải được zip: giải nén ra file ' + name); }
    try { await cap.save({ filename: fn, data }); } catch (e) { if (e && e.code !== 'declined') toast('Chưa tải được: ' + (e.message || e.code || e)); }
    return;
  }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
}
function docBbox(list) { const bb = [Infinity, Infinity, -Infinity, -Infinity]; for (const e of list) { const b = info(e).bb; bb[0] = Math.min(bb[0], b[0]); bb[1] = Math.min(bb[1], b[1]); bb[2] = Math.max(bb[2], b[2]); bb[3] = Math.max(bb[3], b[3]); } return bb; }
function saveDxf(list = doc.ents, name = fileBase() + '.dxf', quiet = false) {
  if (beBusy()) return;
  if (!list.length) return toast('Bản vẽ đang trống');
  /* block thư viện: rã ra nét thường khi xuất DXF */
  const blocks = { SAD_TRUC: { ents: [{ t: 'circle', c: [0, 0], r: 1, ci: 0 }], att: { tag: 'SO_TRUC', prompt: 'So truc', h: 3.4 / 4.5, s: '1' } } };
  const flat = [], bSig = new Map(); for (const e of list) {
    if (isBub(e)) { const r = 4.5 * (e.u || SET.sc), tx = info(e).kids.find((k) => k.t === 'text'); flat.push({ t: 'ins', name: 'SAD_TRUC', p: e.p, sx: r, a: 0, L: e.L, s: e.s || '', h: tx ? tx.h : 3.4 * (e.u || SET.sc), ...(e.ci ? { ci: e.ci } : {}) }); continue; } // bóng số trục: block có chữ thuộc tính
    if (isStair(e)) { // thang: block riêng SAD_THANG_n (nét, chữ, hatch đúng), tham số ghi vào XDATA nên mở lại DXF vẫn là thang sống
      const name = 'SAD_THANG_' + e.id; let ks = stLocal(e); if (e.mx === -1) ks = ks.map((k) => G.transform(k, 'mir', { a: [0, 0], b: [0, 1] }));
      blocks[name] = { ents: ks.map(({ m, ...k }) => ({ ...k, L: m ? 'NET-MANH' : '0' })) };
      flat.push({ t: 'ins', name, p: e.p, a: e.a || 0, L: e.L, xd: stPack(e), ...(e.ci ? { ci: e.ci } : {}) }); continue;
    }
    if (isCote(e)) { // cote cao độ: block riêng SAD_COTE_n (tam giác, nét, chữ số), mốc và cote tự đọc ghi vào XDATA nên mở lại DXF vẫn tự đọc số
      const name = 'SAD_COTE_' + e.id; const ks = blkKids({ ...e, p: [0, 0], a: 0 });
      blocks[name] = { ents: ks.map((k) => ({ ...k, L: '0' })) };
      flat.push({ t: 'ins', name, p: e.p, a: e.a || 0, L: e.L, xd: cotePack(e), ...(e.ci ? { ci: e.ci } : {}) }); continue;
    }
    if (isCtV(e)) { for (const k of info(e).kids) { const { ctb, ca, ...q } = k; void ctb; void ca; if (q.t === 'dim' && q.ds && !q.tx) q.tx = dimGeo(q).text.s; if (q.t === 'blk') { for (const kk of info(k).kids) flat.push({ ...kk, L: q.L || e.L }); continue; } flat.push({ ...q, L: q.L || e.L }); } continue; } // bản trích: nét theo layer gốc, hatch cắt theo khung
    if (e.t === 'dim' && e.ds && !e.tx) { flat.push({ ...e, tx: dimGeo(e).text.s }); continue; } // dim trên bản trích: ghi số thật
    { const A = e.hl && hatchArrow(e); if (A) { ensureLayer('CHU'); for (const [a, b] of A.lines) flat.push({ t: 'line', a, b, L: 'CHU' }); if (A.r) flat.push({ t: 'circle', c: A.c, r: A.r, L: 'CHU', hatch: 'SOLID' }); for (const v of A.tris) flat.push({ t: 'pl', cl: true, v, L: 'CHU', hatch: 'SOLID' }); } } // mũi tên hướng lát
    if (e.ho && e.t === 'pl') { const B = hvBake(e); if (Array.isArray(B)) flat.push(...B); else flat.push(B); continue; } // hatch chạm vùng: khoét chỗ đồ đạc che
    if (isUnder(e) && hvMasks(e).length) { const R = hvRing(e); if (R.length >= 3) { // hình kín có hatch thường: viền giữ nguyên, hatch tách ra rồi khoét chỗ đồ che
      const { hatch, po, pa, hs, hl, hlL, hlS, ...bd } = e; flat.push(bd);
      const H = { t: 'pl', cl: true, ho: 1, v: R.map((q) => [q[0], q[1], 0, 0]), L: e.L, hatch, ...(po ? { po } : {}), ...(pa ? { pa } : {}), ...(hs ? { hs } : {}) };
      const B = hvBake(H); if (Array.isArray(B)) flat.push(...B); else flat.push(B); continue; } }
    if (e.t !== 'blk') { flat.push(e); continue; }
    const it = ITEM[e.k];
    if (it && !it.ann) { // đồ thư viện, cửa, block của tôi: block thật trong CAD (INSERT), cùng hình chung một block (Nam chốt 13/12/2026 theo góp ý so sánh AutoCAD: gửi thợ, đếm block, sửa block trong CAD)
      const ks = blkKids({ ...e, p: [0, 0], a: 0 }).map(({ m, ...k }) => ({ ...k, L: m ? 'NET-MANH' : (k.L && k.L !== e.L ? k.L : '0') }));
      if (ks.length) {
        const sig = JSON.stringify(ks); let name = bSig.get(sig);
        if (!name) { const b0 = ('SAD_' + (it.name || e.k)).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[đĐ]/g, 'D').toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/_+$/, '').slice(0, 40); let nm = b0, i = 2; while (blocks[nm]) nm = b0 + '_' + i++; name = nm; blocks[name] = { ents: ks }; bSig.set(sig, name); if (ks.some((k) => k.L === 'NET-MANH')) ensureLayer('NET-MANH'); }
        const { t, p, a, id, L, gid, lk, ci, tc, lw, lt, ...rest } = e; void t; void id; void gid; void lk; void tc; void lw; void lt; void L;
        const xd = it.user ? '' : 'BLK:' + JSON.stringify(rest); // mở lại bằng SADCU: dựng lại món thư viện sống (kéo rộng, lật cửa được)
        flat.push({ t: 'ins', name, p, a: a || 0, L: e.L, ...(xd.length <= 250 ? { xd } : {}), ...(ci ? { ci } : {}) }); continue;
      }
    }
    for (const k of info(e).kids) flat.push({ ...k, L: e.L, ...(e.ci ? { ci: e.ci } : {}) });
  }
  if (Object.keys(blocks).some((n) => n.startsWith('SAD_THANG_'))) { ensureLayer('NET-MANH'); ensureLayer('HATCH'); }
  const txt = writeDxf({ ...doc, ents: flat }, { sc: SET.sc, blocks, dim: { end: SET.end, exo: SET.exo, txt: SET.txt, tad: SET.dtp === 'duoi' ? 4 : 1, asz: SET.end === 'arrow' ? 2.2 : 1.6, gap: 0.8, exe: 1.5 }, dimGeo: (d) => { const g = dimGeo(d); return { ...g, lines: [...g.lines, ...g.ticks] }; }, bbox: docBbox(list) });
  download(new Blob([txt], { type: 'application/dxf' }), name);
  if (!quiet) toast('Đã lưu DXF, mở bằng AutoCAD, SketchUp, coicad đều được');
}

// ================= XUẤT ẢNH, PDF, DXF: chọn vùng, khổ, tỷ lệ, xem trước =================
// Một hộp cho cả xuất ảnh lẫn lưu DXF. Xem trước vẽ bằng đúng hàm vẽ ra file (xRender), chỉ khác độ nét.
const PAPERS = [['A4', 297, 210], ['A3', 420, 297], ['A2', 594, 420], ['A1', 841, 594], ['A0', 1189, 841]];
const X_SC = [20, 25, 50, 100, 200];
const XO = Object.assign({ fmt: 'png', reg: 'all', pap: 'auto', ori: 'auto', sc: 0, scK: 'kh', kt: 1, ktK: 0, bg: 'trang', mono: 0, dpi: 200 }, JSON.parse(LS.getItem('sadcu-xuat') || '{}'));
let xWin = null, xFr = null, xPg = 0, xBusy = false, xRet = null; // xWin: vùng kéo khung; xFr: các khung bản vẽ tìm được
const xSave = () => { const { ...o } = XO; LS.setItem('sadcu-xuat', JSON.stringify(o)); };
const xSc = () => XO.reg === 'frame' ? XO.scK : (XO.sc || SET.sc); // số (1/S), 'fit' (vừa khổ), 'kh' (theo khung)
const xKt = () => XO.reg === 'frame' ? XO.ktK : XO.kt;
// ---------- tìm khung bản vẽ có sẵn (khung A3, A1… vẽ bằng rectang, polyline kín, hoặc block khung tên của file DWG) ----------
const X_STDS = [1, 2, 5, 10, 20, 25, 30, 40, 50, 75, 100, 125, 150, 200, 250, 300, 400, 500, 1000];
function xStd(w, h) { // khổ A nào ở tỷ lệ chuẩn nào; trùng nhiều cách (A3 1/50 = A1 1/25) thì ưu tiên tỷ lệ đang dùng, rồi A3, A1
  const L = Math.max(w, h), s = Math.min(w, h), hit = [], PR = ['A3', 'A1', 'A2', 'A4', 'A0'];
  for (const S of X_STDS) for (const [n, pw, ph] of PAPERS) if (Math.abs(L / S - pw) / pw < 0.015 && Math.abs(s / S - ph) / ph < 0.015) hit.push({ s: S, n });
  hit.sort((a, b) => (a.s !== SET.sc) - (b.s !== SET.sc) || PR.indexOf(a.n) - PR.indexOf(b.n));
  return hit[0] || null;
}
function xFrames() {
  const ents = doc.ents.filter(visible); if (!ents.length) return [];
  const cand = [];
  const add = (bb, named) => {
    const w = bb[2] - bb[0], h = bb[3] - bb[1]; if (!(w > 0 && h > 0)) return;
    const r = Math.max(w, h) / Math.min(w, h), std = xStd(w, h);
    if (std || (named && r > 1.2 && r < 1.65)) cand.push({ bb, std });
  };
  const axis = (v) => v.length >= 4 && v.length <= 5 && v.every((q) => !q[2]) && (() => { const vs = v.length === 5 ? v.slice(0, 4) : v; if (v.length === 5 && dist(v[0], v[4]) > 1e-6) return false; for (let i = 0; i < 4; i++) { const a = vs[i], b = vs[(i + 1) % 4]; if (Math.abs(a[0] - b[0]) > 1e-6 && Math.abs(a[1] - b[1]) > 1e-6) return false; } return true; })();
  const groups = new Map();
  for (const e of ents) {
    if (e.t === 'rect' && !e.a) add(info(e).bb, /khung|frame|border/i.test(e.L || ''));
    else if (e.t === 'pl' && (e.cl || (e.v.length === 5)) && !e.ho && axis(e.v)) add(info(e).bb, /khung|frame|border/i.test(e.L || ''));
    if (e.bi != null) { const b = info(e).bb, g = groups.get(e.bi); if (g) { g.bb = [Math.min(g.bb[0], b[0]), Math.min(g.bb[1], b[1]), Math.max(g.bb[2], b[2]), Math.max(g.bb[3], b[3])]; } else groups.set(e.bi, { bb: [...b], bn: e.bn }); }
  }
  for (const g of groups.values()) add(g.bb, /khung|frame|border|title|tieu.?de|ban.?ve|^a[0-4]([^0-9]|$)|ktn/i.test(g.bn || ''));
  // khung phải chứa hình vẽ (tối thiểu vài nét) và là khung ngoài cùng (khung trong, viền lề nằm trong khung ngoài thì bỏ)
  cand.sort((a, b) => (b.bb[2] - b.bb[0]) * (b.bb[3] - b.bb[1]) - (a.bb[2] - a.bb[0]) * (a.bb[3] - a.bb[1]));
  const out = [];
  for (const c of cand.slice(0, 300)) {
    const t = Math.max(c.bb[2] - c.bb[0], c.bb[3] - c.bb[1]) * 0.003;
    if (out.some((o) => c.bb[0] >= o.bb[0] - t && c.bb[1] >= o.bb[1] - t && c.bb[2] <= o.bb[2] + t && c.bb[3] <= o.bb[3] + t)) continue;
    let n = 0; for (const e of ents) { const b = info(e).bb; if (b[0] > c.bb[0] + t && b[1] > c.bb[1] + t && b[2] < c.bb[2] - t && b[3] < c.bb[3] - t && ++n >= 8) break; }
    if (n >= 8) out.push(c);
  }
  // đọc như trang sách: hàng trên xuống, trái sang phải
  out.sort((a, b) => { const hy = Math.min(a.bb[3] - a.bb[1], b.bb[3] - b.bb[1]) / 2; return Math.abs(a.bb[3] - b.bb[3]) > hy ? b.bb[3] - a.bb[3] : a.bb[0] - b.bb[0]; });
  return out.slice(0, 60);
}
const xViewBB = () => { const a = toW([0, 0]), b = toW([W, H]); return [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])]; };
// các trang (vùng) cần xuất. dxf: lấy đúng các hình nằm trong hoặc chạm khung (như kéo chọn phải sang trái)
function xRegions(dxf) {
  const vis = doc.ents.filter(visible);
  const pick = (bb) => vis.filter((e) => { const b = info(e).bb; if (!bbHit(b, bb)) return false; if (!dxf) return true; return (b[0] >= bb[0] && b[2] <= bb[2] && b[1] >= bb[1] && b[3] <= bb[3]) || crossHit(e, bb[0], bb[1], bb[2], bb[3]); });
  if (XO.reg === 'sel') { const es = selEnts().filter(visible); return es.length ? [{ bb: docBbox(es), ents: es }] : []; }
  if (XO.reg === 'view') { const bb = xViewBB(); return [{ bb, ents: pick(bb), clip: 1 }]; }
  if (XO.reg === 'win' && xWin) return [{ bb: xWin, ents: pick(xWin), clip: 1 }];
  if (XO.reg === 'frame' && xFr && xFr.length) return xFr.map((f) => ({ bb: f.bb, std: f.std, ents: pick(f.bb), clip: 1 }));
  if (!vis.length) return [];
  const core = fitCore(vis); if (core.length === vis.length) return [{ bb: docBbox(vis), ents: vis }];
  const bb = docBbox(core); return [{ bb, ents: pick(bb), clip: 1, lost: vis.length - core.length }]; // file người khác có nét lạc rất xa: bỏ, như phím Vừa màn hình
}
// dàn trang: khổ, hướng, tỷ lệ, chỗ đặt hình trên giấy (mm giấy)
const X_ML = 20, X_MO = 8, X_TB = 26; // lề trái, lề khác, cao khung tên
function xLayout(R) {
  const kt = xKt(), fr = XO.reg === 'frame';
  const mg = kt ? [X_ML, X_MO, X_MO, X_MO + X_TB] : fr ? [0, 0, 0, 0] : [6, 6, 6, 6]; // khung bản vẽ: đúng khổ giấy // trái, trên, phải, dưới
  const pad = kt ? 12 : 0;
  const rw = Math.max(R.bb[2] - R.bb[0], 1e-6), rh = Math.max(R.bb[3] - R.bb[1], 1e-6);
  let sc = xSc(); if (sc === 'kh') sc = R.std ? R.std.s : 'fit';
  const land = rw >= rh;
  const oris = XO.ori === 'ngang' ? [true] : XO.ori === 'doc' ? [false] : [land, !land];
  const dims = (p, ln) => ln ? [p[1], p[2]] : [p[2], p[1]];
  const avail = (w, h) => [w - mg[0] - mg[2] - pad, h - mg[1] - mg[3] - pad];
  const papers = XO.pap !== 'auto' ? PAPERS.filter((p) => p[0] === XO.pap) : (xSc() === 'kh' && R.std ? PAPERS.filter((p) => p[0] === R.std.n) : PAPERS);
  let P = null, k = 0, note = '';
  if (sc === 'fit') {
    const p = XO.pap !== 'auto' || (xSc() === 'kh' && R.std) ? papers[0] : PAPERS[1];
    let best = null; for (const o of oris) { const [w, h] = dims(p, o), [aw, ah] = avail(w, h), kk = Math.min(aw / rw, ah / rh); if (!best || kk > best.k + 1e-12) best = { w, h, k: kk }; }
    P = [p[0], best.w, best.h]; k = best.k;
  } else {
    k = 1 / sc;
    for (const p of papers) { for (const o of oris) { const [w, h] = dims(p, o), [aw, ah] = avail(w, h); if (rw * k <= aw + 1e-6 && rh * k <= ah + 1e-6) { P = [p[0], w, h]; break; } } if (P) break; }
    if (!P && XO.pap === 'auto') { // không khổ nào vừa ở tỷ lệ này: thu vừa A1 như trước
      const p = PAPERS[3]; let best = null; for (const o of [land, !land]) { const [w, h] = dims(p, o), [aw, ah] = avail(w, h), kk = Math.min(aw / rw, ah / rh); if (!best || kk > best.k) best = { w, h, k: kk }; }
      P = [p[0], best.w, best.h]; k = best.k; note = `không vừa A1 ở 1/${sc}, đã thu vừa khổ`; sc = 'fit';
    } else if (!P) { const p = papers[0], [w, h] = dims(p, oris[0]); P = [p[0], w, h]; note = `vùng vượt khổ ${p[0]} ở 1/${sc}, phần ngoài bị cắt`; }
  }
  const [pn, pw, ph] = P;
  const area = [mg[0], mg[1], pw - mg[2], ph - mg[3]];
  return { pn, pw, ph, k, S: sc === 'fit' ? null : sc, note, area, kt, ori: pw >= ph ? 'ngang' : 'dọc' };
}
const xMaxPx = () => (/iP(hone|ad|od)|Android/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) ? 16e6 : 36e6;
const xDpi = (L) => Math.min(XO.dpi, Math.floor(Math.sqrt(xMaxPx() / (L.pw * L.ph)) * 25.4));
// vẽ một trang ra canvas, px = số điểm ảnh mỗi mm giấy
function xRender(R, L, px) {
  const c2 = document.createElement('canvas'); c2.width = Math.max(1, Math.round(L.pw * px)); c2.height = Math.max(1, Math.round(L.ph * px));
  const g = c2.getContext('2d'), dark = XO.bg === 'den', bgc = dark ? '#000' : '#fff', fg = dark ? '#fff' : '#000';
  g.fillStyle = bgc; g.fillRect(0, 0, c2.width, c2.height);
  const [ax0, ay0, ax1, ay1] = L.area, cx = (ax0 + ax1) / 2, cy = (ay0 + ay1) / 2;
  const V = makeV((R.bb[0] + R.bb[2]) / 2, (R.bb[1] + R.bb[3]) / 2, L.k * px, cx * px, cy * px); V.lwmm = px;
  const old = SET.bg; SET.bg = dark ? 'den' : 'trang';
  try {
    g.save(); g.lineCap = 'round'; g.lineJoin = 'round';
    g.beginPath(); g.rect(ax0 * px, ay0 * px, (ax1 - ax0) * px, (ay1 - ay0) * px); g.clip(); // ngoài vùng vẽ (lề, khung tên) không lem
    if (R.clip) { const a = V.T([R.bb[0], R.bb[3]]), b = V.T([R.bb[2], R.bb[1]]), e = 0.4 * px; g.beginPath(); g.rect(a[0] - e, a[1] - e, b[0] - a[0] + 2 * e, b[1] - a[1] + 2 * e); g.clip(); } // vùng kéo khung: cắt gọn như PLOT Window
    drawList(g, V, R.ents, bgc);
    g.restore();
  } finally { SET.bg = old; }
  if (L.kt) xTitle(g, px, L, fg, dark);
  if (XO.mono) { // trắng đen như monochrome.ctb: nét màu nào cũng ra đen (nền đen thì ra trắng), độ đậm nhạt giữ theo nét
    const im = g.getImageData(0, 0, c2.width, c2.height), d = im.data;
    for (let i = 0; i < d.length; i += 4) { const r = d[i], gg = d[i + 1], b = d[i + 2], v = dark ? Math.max(r, gg, b) : Math.min(r, gg, b); d[i] = d[i + 1] = d[i + 2] = v; }
    g.putImageData(im, 0, 0);
  }
  return c2;
}
function xTitle(g, px, L, fg, dark) {
  const { pw, ph, pn } = L, ML = X_ML, MO = X_MO, TB = X_TB;
  g.save(); g.strokeStyle = fg;
  g.lineWidth = 0.5 * px; g.strokeRect(ML * px, MO * px, (pw - ML - MO) * px, (ph - 2 * MO) * px);
  const tx0 = ML, ty0 = ph - MO - TB, tw = pw - ML - MO;
  g.lineWidth = 0.35 * px; g.strokeRect(tx0 * px, ty0 * px, tw * px, TB * px);
  const cols = [[0, 46], [46, tw - 46 - 150], [tw - 150, 50], [tw - 100, 50], [tw - 50, 50]];
  g.lineWidth = 0.18 * px; g.beginPath();
  for (const [x] of cols.slice(1)) { g.moveTo((tx0 + x) * px, ty0 * px); g.lineTo((tx0 + x) * px, (ty0 + TB) * px); }
  g.moveTo((tx0 + cols[1][0]) * px, (ty0 + TB / 2) * px); g.lineTo((tx0 + tw) * px, (ty0 + TB / 2) * px); g.stroke();
  const ink = dark ? '#eee' : '#111', soft = dark ? '#aaa' : '#777', mid = dark ? '#bbb' : '#555';
  const T = (s, x, y, size, o = {}) => { g.fillStyle = o.c || ink; g.font = `${o.w || 500} ${size * px}px "Be Vietnam Pro", Arial`; g.textAlign = o.a || 'left'; g.textBaseline = 'middle'; g.fillText(s, x * px, y * px); };
  const lx = tx0 + 15; if (LOGO.complete && LOGO.naturalWidth) g.drawImage(LOGO, (tx0 + 2.5) * px, (ty0 + 3.5) * px, 12 * px, 12 * px);
  g.save(); g.font = `500 ${10 * px}px Outfit, Arial`; g.textBaseline = 'middle'; g.fillStyle = dark ? 'rgba(255,255,255,.75)' : 'rgba(0,0,0,.62)'; g.fillText('sad', lx * px, (ty0 + 10) * px);
  const wsad = g.measureText('sad').width; const gr = g.createLinearGradient(lx * px + wsad, 0, lx * px + wsad + 16 * px, 0); gr.addColorStop(0, '#7F7DFC'); gr.addColorStop(0.55, '#F44BCC'); gr.addColorStop(1, '#FF6118');
  g.fillStyle = gr; g.fillText('cu', lx * px + wsad, (ty0 + 10) * px); g.restore();
  T('hocnghenoithat.vn', tx0 + 3, ty0 + 20.5, 3, { c: mid });
  const lab = (s, x, y) => T(s, x + 2.5, y + 3.2, 2.2, { c: soft });
  const val = (s, x, y, sz = 3.6) => T(s, x + 2.5, y + 8.5, sz, { w: 600 });
  const x1 = tx0 + cols[1][0];
  lab('CÔNG TRÌNH', x1, ty0); val(KHUNG.ct || '—', x1, ty0);
  lab('TÊN BẢN VẼ', x1, ty0 + TB / 2); val(KHUNG.ten || '—', x1, ty0 + TB / 2, 4.2);
  const xs = tx0 + cols[2][0], xn = tx0 + cols[3][0], xd = tx0 + cols[4][0];
  lab('TỶ LỆ', xs, ty0); val(L.S ? '1/' + L.S : 'Không TL', xs, ty0);
  lab('KHỔ GIẤY', xn, ty0); val(pn, xn, ty0);
  lab('SỐ BẢN VẼ', xd, ty0); val(KHUNG.so ? KHUNG.so + (L.pg ? '.' + L.pg : '') : '—', xd, ty0);
  lab('NGƯỜI VẼ', xs, ty0 + TB / 2); val(KHUNG.nv || '—', xs, ty0 + TB / 2);
  const dt = new Date(); lab('NGÀY', xd, ty0 + TB / 2); val(`${dt.getDate()}/${dt.getMonth() + 1}/${dt.getFullYear()}`, xd, ty0 + TB / 2, 3.2);
  g.restore();
}
// ---------- PDF (ảnh nét căng, mỗi trang một khổ) ----------
async function xPdf(pages) { // pages: [{ cv, pw, ph }] (mm)
  const enc = new TextEncoder(), parts = [], offs = []; let pos = 0;
  const put = (x) => { const b = typeof x === 'string' ? enc.encode(x) : x; parts.push(b); pos += b.length; };
  const obj = (n, body, stream) => { offs[n] = pos; put(`${n} 0 obj\n${body}\n`); if (stream) { put('stream\n'); put(stream); put('\nendstream\n'); } put('endobj\n'); };
  const deflate = typeof CompressionStream === 'function';
  put('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
  const n = pages.length, kids = pages.map((_, i) => `${3 + i * 3} 0 R`).join(' ');
  obj(1, '<< /Type /Catalog /Pages 2 0 R >>'); obj(2, `<< /Type /Pages /Kids [${kids}] /Count ${n} >>`);
  for (let i = 0; i < n; i++) {
    const { cv, pw, ph } = pages[i], W2 = cv.width, H2 = cv.height, wpt = (pw * 72 / 25.4).toFixed(2), hpt = (ph * 72 / 25.4).toFixed(2), b = 3 + i * 3;
    let data, filt;
    if (deflate) {
      const src = cv.getContext('2d').getImageData(0, 0, W2, H2).data, rgb = new Uint8Array(W2 * H2 * 3);
      for (let j = 0, o = 0; j < src.length; j += 4) { rgb[o++] = src[j]; rgb[o++] = src[j + 1]; rgb[o++] = src[j + 2]; }
      data = new Uint8Array(await new Response(new Blob([rgb]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer()); filt = '/FlateDecode';
    } else { data = new Uint8Array(await (await new Promise((r) => cv.toBlob(r, 'image/jpeg', 0.92))).arrayBuffer()); filt = '/DCTDecode'; }
    const cs = `q ${wpt} 0 0 ${hpt} 0 0 cm /Im0 Do Q`;
    obj(b, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${wpt} ${hpt}] /Resources << /XObject << /Im0 ${b + 2} 0 R >> >> /Contents ${b + 1} 0 R >>`);
    obj(b + 1, `<< /Length ${cs.length} >>`, enc.encode(cs));
    obj(b + 2, `<< /Type /XObject /Subtype /Image /Width ${W2} /Height ${H2} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter ${filt} /Length ${data.length} >>`, data);
  }
  const xref = pos, cnt = 3 + n * 3;
  let x = `xref\n0 ${cnt}\n0000000000 65535 f \n`; for (let i = 1; i < cnt; i++) x += String(offs[i]).padStart(10, '0') + ' 00000 n \n';
  put(x + `trailer\n<< /Size ${cnt} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  return new Blob(parts, { type: 'application/pdf' });
}
// ---------- hộp xuất ----------
function xOpen(fmt) {
  if (beBusy()) return;
  if (!doc.ents.some(visible)) return toast('Bản vẽ đang trống');
  if (fmt) XO.fmt = fmt;
  xFr = xFrames();
  if (XO.reg === 'sel' && !sel.size) XO.reg = 'all';
  if (XO.reg === 'win' && !xWin) XO.reg = 'all';
  if (XO.reg === 'frame' && !xFr.length) XO.reg = 'all';
  if (sel.size && fmt === 'dxf' && xRet !== 'win') XO.reg = 'sel'; // đang chọn mà bấm Lưu DXF: hay là muốn lưu riêng mấy món đó
  xRet = null; xPg = 0;
  $('mXuat').hidden = false; xUi();
}
function xClose() { $('mXuat').hidden = true; $('mXuat').classList.remove('big'); }
function xUi() {
  const dxf = XO.fmt === 'dxf', fr = XO.reg === 'frame';
  const segs = {
    fmt: [['png', 'PNG'], ['jpg', 'JPG'], ['pdf', 'PDF'], ['dxf', 'DXF']],
    reg: [['all', 'Cả bản vẽ'], ['view', 'Đang nhìn'], ...(sel.size ? [['sel', `Đang chọn (${sel.size})`]] : []), ['win', xWin ? 'Khung đã kéo' : 'Kéo khung…'], ...(xFr && xFr.length ? [['frame', `Theo khung bản vẽ (${xFr.length})`]] : [])],
    pap: [['auto', 'Tự chọn'], ...PAPERS.map((p) => [p[0], p[0]])],
    ori: [['auto', 'Tự động'], ['ngang', 'Ngang'], ['doc', 'Dọc']],
    sc: [...(fr ? [['kh', 'Theo khung']] : []), ['fit', 'Vừa khổ'], ...[...new Set([...X_SC, SET.sc])].sort((a, b) => a - b).map((s) => [s, '1/' + s])],
    kt: [[1, 'Có'], [0, 'Không']],
    bg: [['trang', 'Trắng'], ['den', 'Đen']],
    mono: [[0, 'Màu'], [1, 'Trắng đen']],
    dpi: [[100, '100'], [150, '150'], [200, '200'], [300, '300 dpi']],
  };
  const cur = { ...XO, sc: xSc(), kt: xKt() };
  for (const row of $('mXuat').querySelectorAll('[data-x]')) {
    const k = row.dataset.x, seg = row.querySelector('.seg');
    row.hidden = dxf && !['fmt', 'reg'].includes(k);
    seg.innerHTML = '';
    for (const [v, t] of segs[k]) {
      const b = document.createElement('button'); b.type = 'button'; b.textContent = t; b.classList.toggle('on', String(cur[k]) === String(v));
      b.onclick = () => xSet(k, v); seg.appendChild(b);
    }
  }
  $('xGo').textContent = dxf ? 'Lưu DXF' : 'Xuất ' + XO.fmt.toUpperCase();
  xPreview();
}
function xSet(k, v) {
  if (k === 'reg' && v === 'win') { XO.reg = 'win'; xSave(); xPickWin(); return; } // chạm lại là kéo khung khác
  if (k === 'sc') { if (XO.reg === 'frame') XO.scK = v; else XO.sc = v; }
  else if (k === 'kt') { if (XO.reg === 'frame') XO.ktK = v; else XO.kt = v; }
  else XO[k] = v;
  if (k === 'reg') xPg = 0;
  xSave(); xUi();
}
function xPickWin() { xClose(); setTool('xwin'); }
let xPvT = 0;
function xPreview() {
  cancelAnimationFrame(xPvT);
  xPvT = requestAnimationFrame(() => {
    const box = $('xPv'), cv = $('xCv'), dxf = XO.fmt === 'dxf';
    const Rs = xRegions(dxf); xPg = Math.min(xPg, Math.max(0, Rs.length - 1));
    $('xNav').hidden = Rs.length < 2; $('xPgN').textContent = `Trang ${xPg + 1}/${Rs.length}`;
    const bw = box.clientWidth - 16, bh = box.clientHeight - 16, dpr = Math.min(devicePixelRatio || 1, 2);
    const g0 = cv.getContext('2d');
    if (!Rs.length || !Rs[xPg].ents.length) { cv.width = bw * dpr; cv.height = 40 * dpr; cv.style.width = bw + 'px'; cv.style.height = '40px'; g0.clearRect(0, 0, cv.width, cv.height); $('xInfo').textContent = 'Vùng này không có hình nào'; $('xGo').disabled = true; return; }
    $('xGo').disabled = false;
    const R = Rs[xPg];
    let src, info2;
    if (dxf) { // DXF: không có khổ giấy, xem trước đúng các hình sẽ lưu
      const eb = docBbox(R.ents), pw = Math.max(eb[2] - eb[0], 1e-6), ph = Math.max(eb[3] - eb[1], 1e-6), kk = 400 / Math.max(pw, ph), Lx = { pw: pw * kk * 1.04, ph: ph * kk * 1.04, k: kk, area: [0, 0, pw * kk * 1.04, ph * kk * 1.04], kt: 0 }, s = Math.min(bw / Lx.pw, bh / Lx.ph) * dpr; // giấy ảo 400 mm cho nét có độ dày như xem trước ảnh
      const keep = { bg: XO.bg, mono: XO.mono }; XO.bg = 'trang'; XO.mono = 0;
      try { src = xRender({ ...R, bb: eb, clip: 0 }, Lx, s); } finally { Object.assign(XO, keep); }
      const n = Rs.reduce((a, r) => a + r.ents.length, 0);
      info2 = `${n.toLocaleString('vi-VN')} đối tượng${XO.reg === 'all' || XO.reg === 'sel' ? '' : ' (nằm trong hoặc chạm khung)'}` + (Rs.length > 1 ? `, ${Rs.length} file DXF (mỗi khung một file)` : '') + ` · rộng ${fmtNum(Math.round(pw))} × cao ${fmtNum(Math.round(ph))} mm`;
    } else {
      const L = xLayout(R), s = Math.min(bw / L.pw, bh / L.ph) * dpr;
      src = xRender(R, L, s);
      const dpi = xDpi(L), wpx = Math.round(L.pw * dpi / 25.4), hpx = Math.round(L.ph * dpi / 25.4);
      info2 = `${L.pn} ${L.ori} · ${L.S ? 'tỷ lệ 1/' + L.S : 'vừa khổ (không theo tỷ lệ)'} · ${wpx}×${hpx} px${dpi < XO.dpi ? ` (máy này tối đa ${dpi} dpi)` : ''}` + (Rs.length > 1 ? ` · ${Rs.length} trang` + (XO.fmt === 'pdf' ? ' trong 1 file PDF' : `, ${Rs.length} file`) : '') + (L.note ? ` · ${L.note}` : '') + (R.lost ? ` · bỏ ${R.lost.toLocaleString('vi-VN')} nét lạc ở xa` : '');
    }
    cv.width = src.width; cv.height = src.height; cv.style.width = src.width / dpr + 'px'; cv.style.height = src.height / dpr + 'px';
    g0.drawImage(src, 0, 0);
    $('xInfo').textContent = info2;
  });
}
async function xGo() {
  if (xBusy) return;
  const dxf = XO.fmt === 'dxf', Rs = xRegions(dxf).filter((r) => r.ents.length); if (!Rs.length) return toast('Vùng này không có hình nào');
  const base = fileBase(), nm = (i, ext) => base + (Rs.length > 1 ? '-' + String(i + 1).padStart(2, '0') : '') + '.' + ext;
  if (dxf) {
    for (let i = 0; i < Rs.length; i++) { saveDxf(Rs[i].ents, nm(i, 'dxf'), true); if (Rs.length > 1) await new Promise((r) => setTimeout(r, 350)); }
    xClose(); toast(Rs.length > 1 ? `Đã lưu ${Rs.length} file DXF, mỗi khung một file` : `Đã lưu DXF${XO.reg === 'all' ? '' : ` (${Rs[0].ents.length.toLocaleString('vi-VN')} đối tượng trong vùng)`}, mở bằng AutoCAD, SketchUp, coicad đều được`);
    return;
  }
  xBusy = true; $('xGo').disabled = true; busyToast('Đang xuất…');
  try {
    await new Promise((r) => setTimeout(r, 30));
    const pdf = [];
    let L0 = null, dmin = Infinity;
    for (let i = 0; i < Rs.length; i++) {
      const L = xLayout(Rs[i]); if (Rs.length > 1) L.pg = i + 1; L0 = L0 || L;
      const dpi = xDpi(L); dmin = Math.min(dmin, dpi);
      const cv = xRender(Rs[i], L, dpi / 25.4);
      if (XO.fmt === 'pdf') { pdf.push({ cv, pw: L.pw, ph: L.ph }); continue; }
      const jpg = XO.fmt === 'jpg';
      if (jpg && XO.bg !== 'den') { /* jpg không trong suốt: nền đã tô sẵn */ }
      const b = await new Promise((r) => cv.toBlob(r, jpg ? 'image/jpeg' : 'image/png', 0.92));
      if (!b) throw new Error('máy không đủ bộ nhớ cho ảnh to này, thử giảm dpi');
      await download(b, nm(i, jpg ? 'jpg' : 'png'));
      if (Rs.length > 1) await new Promise((r) => setTimeout(r, 350));
    }
    if (pdf.length) await download(await xPdf(pdf), base + '.pdf');
    xClose();
    toast(`Đã xuất ${Rs.length > 1 ? Rs.length + ' trang ' : ''}${XO.fmt.toUpperCase()} khổ ${L0.pn}, ${L0.S ? 'tỷ lệ 1/' + L0.S : 'vừa khổ'}, ${dmin} dpi${L0.note ? ' (' + L0.note + ')' : ''}`);
  } catch (e) { console.error(e); toast('Chưa xuất được: ' + (e.message || e)); }
  finally { xBusy = false; $('xGo').disabled = false; }
}
$('xHuy').onclick = xClose; $('xGo').onclick = xGo;
$('xBig').onclick = () => { $('mXuat').classList.toggle('big'); xPreview(); };
$('xPrev').onclick = () => { xPg--; if (xPg < 0) xPg = xRegions(XO.fmt === 'dxf').length - 1; xPreview(); };
$('xNext').onclick = () => { xPg++; if (xPg >= xRegions(XO.fmt === 'dxf').length) xPg = 0; xPreview(); };
$('mXuat').addEventListener('click', (e) => { if (e.target.id === 'mXuat') xClose(); });
$('mXuat').addEventListener('contextmenu', (e) => { e.preventDefault(); xClose(); }); // chuột phải ngoài nút: đóng như Esc
addEventListener('resize', () => { if (!$('mXuat').hidden) xPreview(); });
// ---------- lệnh kéo khung vùng xuất (có bắt điểm), xong là quay lại hộp xuất ----------
function xwinTool() {
  let a = null, cur = null, down = null;
  const T = {
    btn: 'xwin', idle: () => !a, noFrom: true,
    prompt: () => [a ? 'Chạm góc đối diện của vùng xuất' : 'Kéo khung vùng cần xuất, hoặc chạm 2 góc (có bắt điểm). Chuột phải, Esc là quay lại', [{ t: 'Cả bản vẽ', f: () => { XO.reg = 'all'; xSave(); setTool('sel'); } }, { t: 'Quay lại', f: () => setTool('sel') }]],
    down(sp) { down = { sp, p: snapAt(sp).p }; },
    move(sp) { snapRes = cornerSnap(sp, a); cur = snapRes.p; redraw(); },
    up(sp) {
      const p = cornerSnap(sp, a).p;
      if (!a && down && Math.hypot(sp[0] - down.sp[0], sp[1] - down.sp[1]) > 12) { T.make(down.p, p); return; }
      if (cut && !a) { down = null; tpv = null; setTool('sel'); return; } // Nam 14/12/2026: chạm ra khoảng trống là kết thúc Trim, về lệnh chọn (kéo khung đè tường vẫn khoét)
      if (!a) { a = p; refreshPrompt(); redraw(); return; }
      { const s1 = toS(a), s2 = toS(p); if (Math.hypot(s1[0] - s2[0], s1[1] - s2[1]) < 10) return; }
      T.make(a, p);
    },
    make(p, q) { if (Math.abs(q[0] - p[0]) < 1e-6 || Math.abs(q[1] - p[1]) < 1e-6) return; xWin = [Math.min(p[0], q[0]), Math.min(p[1], q[1]), Math.max(p[0], q[0]), Math.max(p[1], q[1])]; XO.reg = 'win'; xSave(); xRet = 'win'; setTool('sel'); },
    cancel() { a = null; },
    end() { if (!xWin && XO.reg === 'win') XO.reg = 'all'; xRet = 'win'; xOpen(); },
    draw(c, V) {
      const p0 = a || (down && down.p && cur && dist(down.p, cur) > 1e-6 ? down.p : null);
      if (!p0 || !cur) return;
      const s1 = toS(p0), s2 = toS(cur);
      c.save(); c.fillStyle = 'rgba(236,72,153,.08)'; c.strokeStyle = '#ec4899'; c.lineWidth = 1.5; c.setLineDash([7, 5]);
      c.beginPath(); c.rect(s1[0], s1[1], s2[0] - s1[0], s2[1] - s1[1]); c.fill(); c.stroke(); c.restore();
      label(c, (s1[0] + s2[0]) / 2, Math.min(s1[1], s2[1]) - 16, `${fmtNum(Math.abs(cur[0] - p0[0]))} × ${fmtNum(Math.abs(cur[1] - p0[1]))}`); void V;
    },
  };
  return T;
}

// khung tên
function openKhung() { $('kCt').value = KHUNG.ct; $('kTen').value = KHUNG.ten; $('kNv').value = KHUNG.nv; $('kSo').value = KHUNG.so; $('mKhung').hidden = false; }
$('kHuy').onclick = () => { $('mKhung').hidden = true; };
$('kOk').onclick = () => { KHUNG.ct = $('kCt').value; KHUNG.ten = $('kTen').value; KHUNG.nv = $('kNv').value; KHUNG.so = $('kSo').value; LS.setItem('sadcu-khung', JSON.stringify(KHUNG)); $('mKhung').hidden = true; toast('Đã lưu khung tên'); };

// ---------- donate (VietQR MB Bank, như coicad) ----------
const DN = { bin: '970422', acc: '10988504858', msg: 'Goodjob man' };
function crc16(str) { let c = 0xFFFF; for (const ch of new TextEncoder().encode(str)) { c ^= ch << 8; for (let i = 0; i < 8; i++) c = c & 0x8000 ? ((c << 1) ^ 0x1021) & 0xFFFF : (c << 1) & 0xFFFF; } return c.toString(16).toUpperCase().padStart(4, '0'); }
const tlv = (id, v) => id + String(v.length).padStart(2, '0') + v;
function vietQr(amount) {
  const acct = tlv('00', 'A000000727') + tlv('01', tlv('00', DN.bin) + tlv('01', DN.acc)) + tlv('02', 'QRIBFTTA');
  const body = tlv('00', '01') + tlv('01', '12') + tlv('38', acct) + tlv('53', '704') + tlv('54', String(amount)) + tlv('58', 'VN') + tlv('62', tlv('08', DN.msg)) + '6304';
  return body + crc16(body);
}
async function drawQr(amount) {
  const { default: qrcode } = await import('./qrcode.mjs');
  const q = qrcode(0, 'M'); q.addData(vietQr(amount)); q.make();
  const c = $('dnQr'), n = q.getModuleCount(), p = Math.floor(232 * 2 / n), size = p * n;
  c.width = c.height = size; const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, size, size); g.fillStyle = '#16202c';
  for (let r = 0; r < n; r++) for (let k = 0; k < n; k++) if (q.isDark(r, k)) g.fillRect(k * p, r * p, p, p);
  $('dnAmt').textContent = amount.toLocaleString('vi-VN') + ' đ';
}
function openDonate() { $('donate').hidden = false; drawQr(+document.querySelector('#dnAmts .on').dataset.amt); }
$('dnX').onclick = () => { $('donate').hidden = true; };
$('donate').addEventListener('click', (e) => { if (e.target.id === 'donate') $('donate').hidden = true; });
$('dnAmts').addEventListener('click', (e) => { const b = e.target.closest('[data-amt]'); if (!b) return; for (const x of $('dnAmts').children) x.classList.toggle('on', x === b); drawQr(+b.dataset.amt); });
$('dnCopy').onclick = () => { navigator.clipboard?.writeText(DN.acc); toast('Đã chép số tài khoản ' + DN.acc + ' (MB Bank)'); };

// ---------- màn chào ----------
if (!LS.getItem('sadcu-hello')) $('hello').hidden = false;
$('hGo').onclick = () => { $('hello').hidden = true; LS.setItem('sadcu-hello', '1'); };
$('hOpen').onclick = () => { $('hello').hidden = true; LS.setItem('sadcu-hello', '1'); $('file').click(); };

// ---------- thông báo ----------
let toastT = 0;
function toast(s) { const t = $('toast'); t.textContent = s; t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => { t.hidden = true; }, 2600); }
function toastAct(s, lab, f) { // thông báo có một nút bấm, để lâu hơn cho kịp bấm
  const t = $('toast'); t.textContent = s + ' '; const b = document.createElement('button'); b.className = 'toast-act'; b.textContent = lab;
  b.onclick = (ev) => { ev.stopPropagation(); t.hidden = true; clearTimeout(toastT); f(); }; t.appendChild(b);
  t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => { t.hidden = true; }, 6000);
}
function busyToast(s) { const t = $('toast'); t.textContent = s; t.hidden = false; clearTimeout(toastT); } // giữ nguyên tới khi xong

// ================= KHỞI ĐỘNG =================
function resize() {
  DPR = Math.min(devicePixelRatio || 1, 2.5); W = innerWidth; H = innerHeight;
  cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR); cv.style.width = W + 'px'; cv.style.height = H + 'px'; redraw();
}
addEventListener('resize', resize);
resize(); applyBg();
if (matchMedia('(pointer: coarse)').matches) lastPT = 'touch';
setTool('sel');
if (!LS.getItem('sadcu-view')) fit();
document.fonts && document.fonts.ready.then(() => { cache = new WeakMap(); DOCV++; redraw(); }); // khung chữ đo lại: chỉ mục, vùng che tính lại theo
requestAnimationFrame(loop);
openOnLaunch();
if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('sw.js').catch(() => {});
  // bản mới vừa nhận quyền trong vài giây đầu mở app: tải lại một lần cho mọi file cùng một bản
  const had = !!navigator.serviceWorker.controller, t0 = performance.now();
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (!had) return; if (performance.now() - t0 < 15000) location.reload(); else toast('Có bản SADCU mới, tải lại trang để dùng'); });
}
window.__sadcu = { axisCopy, smartMove, scnMs: () => SCN_MS, ringAct, tcSuggest, tcMake, tcConvert, wallAt, gapAt, fitWall, ITEM, isTC, setSel: (ids) => { sel = new Set(ids); updCtx(); refreshPrompt(); redraw(); }, toolName: () => toolName, cmdl: () => CMDL, lastCmd: () => lastCmd, pendCmd: () => pendCmd, doc: () => doc, hvMaskOf, hvMasks, inPoly: G.pointInPoly, addEnt, ngachOf, lsCount, nlGen, refreshPrompt, doorsIntoWall, regionAt, info, dimGeo, byId, gripsOf, afterChange, snapshot, setTool, undo, kpKey, SET, view, fit, toS, toW, tool: () => tool, openFile, openLink, linkSrc, linkShare, sel: () => sel, redraw, be: () => BE, blockEditStart, blockEditEnd, saveDxf, xOpen, xFrames, XO, xWin: (b) => { xWin = b; }, hide, fade, snapRes: () => snapRes };
$('beSave').onclick = () => blockEditEnd(true); $('beCancel').onclick = () => blockEditEnd(false);
