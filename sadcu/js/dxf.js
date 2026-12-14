// SADCU · đọc và ghi DXF.
// Ghi ra DXF AutoCAD 2000 (AC1015) có handle đầy đủ để AutoCAD, SketchUp, coicad đều mở được.
import { ACI } from './bang-ma.js';
import { add, sub, mul, dir, ang, norm, perp, dot, dist, rotP, rectCorners, shapeOf, expand, TAU, mid, segsOf, twinIdx, splitRings, isCloud, cloudXf } from './hinh.js';
import { PAT, hatchName, hatchScale, MAPS, addMap } from './hatch.js';
import { stUnpack } from './thang.js';

// =============== ĐỌC ===============
// byte → chữ: thử UTF-8, lỗi thì theo bảng mã ghi trong $DWGCODEPAGE (Trung, Nhật, Hàn, Việt…)
const CODEPAGE = { 936: 'gbk', 950: 'big5', 932: 'shift_jis', 949: 'euc-kr', 874: 'windows-874' };
export function decodeDxf(buf) {
  const txt = new TextDecoder('utf-8').decode(buf);
  if (!txt.includes('\ufffd')) return txt;
  const m = /\$DWGCODEPAGE\s*\r?\n\s*3\s*\r?\n\s*ANSI_(\d+)/.exec(txt.slice(0, 20000));
  const cp = m ? +m[1] : 1258;
  try { return new TextDecoder(CODEPAGE[cp] || 'windows-' + cp).decode(buf); } catch { return txt; }
}

// đọc lần lượt từng cặp (mã, giá trị), không tách cả file thành mảng: file DWG đổi ra DXF có khi vài trăm MB
function reader(txt) {
  let p = 0; const n = txt.length;
  const line = () => { let e = txt.indexOf('\n', p); if (e < 0) e = n; let s = txt.slice(p, e); p = e + 1; if (s.endsWith('\r')) s = s.slice(0, -1); return s; };
  return () => { if (p >= n) return null; const c = parseInt(line(), 10); if (p > n) return null; return [c, line()]; };
}
const UNIT = { 1: 25.4, 2: 304.8, 4: 1, 5: 10, 6: 1000, 14: 100, 0: 1 };
function cleanMtext(s) {
  return s.replace(/\\U\+([0-9a-fA-F]{4})/g, (_, h) => String.fromCharCode(parseInt(h, 16)))
    .replace(/\\P/g, '\n').replace(/\\[ACcFfHhQTWp][^;]*;/g, '').replace(/\\[LlOoKk]/g, '')
    .replace(/\\S([^;]*);/g, (_, a) => a.replace(/[#^]/, '/')).replace(/[{}]/g, '').replace(/\\~/g, ' ').replace(/\\\\/g, '\\');
}
const cleanText = (s) => s.replace(/\\U\+([0-9a-fA-F]{4})/g, (_, h) => String.fromCharCode(parseInt(h, 16)))
  .replace(/%%[cC]/g, 'Ø').replace(/%%[dD]/g, '°').replace(/%%[pP]/g, '±').replace(/%%[uUoO]/g, '');

// HATCH: đọc các vòng biên (dạng polyline hoặc cạnh line, arc, ellipse). Cạnh spline thì bỏ cả hatch.
function hatchLoops(g) {
  let i = 0; const N = g.length, num = () => +g[i][1];
  const seek = (c, stop) => { while (i < N && g[i][0] !== c) { if (stop && stop.includes(g[i][0])) return false; i++; } return i < N; };
  let name = '', solid = false;
  for (const [c, v] of g) { if (c === 2 && !name) name = v.trim().toUpperCase(); if (c === 70) { solid = +v === 1; break; } }
  if (!seek(91)) return null; const nl = num(); i++;
  const all = [];
  for (let l = 0; l < nl; l++) {
    if (!seek(92)) break; const flag = num(); i++; const pts = [];
    if (flag & 2) {
      if (!seek(93)) break; const n = num(); i++;
      for (let j = 0; j < n; j++) {
        if (!seek(10)) break; const x = num(); i++; const y = num(); i++;
        let b = 0; if (i < N && g[i][0] === 42) { b = num(); i++; }
        pts.push([x, y, b]);
      }
    } else {
      if (!seek(93)) break; const n = num(); i++;
      for (let j = 0; j < n; j++) {
        if (!seek(72)) break; const ty = num(); i++;
        const rd = () => { const o = {}; while (i < N && ![72, 92, 97, 75].includes(g[i][0])) { if (!(g[i][0] in o)) o[g[i][0]] = num(); i++; } return o; };
        const o = rd();
        if (ty === 1) pts.push([o[10], o[20], 0]);
        else if (ty === 2) {
          const ccw = o[73] !== 0; let a0 = o[50] * Math.PI / 180, a1 = o[51] * Math.PI / 180;
          if (!ccw) { a0 = -a0; a1 = -a1; }
          let sw = ccw ? a1 - a0 : a0 - a1; while (sw <= 1e-9) sw += TAU; if (sw > TAU) sw = TAU;
          if (sw > TAU - 1e-6) { // cả vòng tròn: chia đôi
            pts.push([o[10] + o[40] * Math.cos(a0), o[20] + o[40] * Math.sin(a0), ccw ? 1 : -1]);
            pts.push([o[10] + o[40] * Math.cos(a0 + Math.PI), o[20] + o[40] * Math.sin(a0 + Math.PI), ccw ? 1 : -1]);
          } else pts.push([o[10] + o[40] * Math.cos(a0), o[20] + o[40] * Math.sin(a0), (ccw ? 1 : -1) * Math.tan(sw / 4)]);
        } else if (ty === 3) {
          const ccw = o[73] !== 0, mj = [o[11], o[21]], mn = mul(perp(mj), o[40]);
          let t0 = o[50] * Math.PI / 180, t1 = o[51] * Math.PI / 180; if (!ccw) { t0 = -t0; t1 = -t1; }
          let sw = ccw ? t1 - t0 : t0 - t1; while (sw <= 1e-9) sw += TAU; if (sw > TAU) sw = TAU; if (!ccw) sw = -sw;
          const M = Math.max(8, Math.ceil(Math.abs(sw) / TAU * 48));
          for (let q = 0; q < M; q++) { const t = t0 + sw * q / M; pts.push([o[10] + mj[0] * Math.cos(t) + mn[0] * Math.sin(t), o[20] + mj[1] * Math.cos(t) + mn[1] * Math.sin(t), 0]); }
        } else return null; // spline
      }
    }
    if (pts.length >= 2 && pts.every((p) => isFinite(p[0]) && isFinite(p[1]))) all.push({ ext: (flag & 1) === 1, pts });
  }
  let sc = 1; if (seek(41)) sc = num() || 1;
  const ext = all.filter((x) => x.ext);
  const loops = (ext.length ? ext : all.slice(0, 1)).map((x) => x.pts);
  return loops.length ? { name, solid, sc, loops } : null;
}

export function readDxf(txt) {
  const next = reader(txt);
  let cur = next();
  const adv = () => { cur = next(); };
  const endSec = () => cur[0] === 0 && cur[1].trim() === 'ENDSEC';
  const header = {}, layers = {}, blocks = {};
  const readEnt = () => { // đọc một đối tượng từ cặp hiện tại (code 0)
    const type = cur[1].trim(); const g = []; adv();
    while (cur && cur[0] !== 0) { g.push(cur); adv(); }
    return { type, g };
  };
  let k = 1, ready = false;
  const out = [], usedLayers = new Set(); let insN = 0;
  const M0 = [1, 0, 0, 1, 0, 0];
  const ap = (m, p) => [m[0] * p[0] + m[2] * p[1] + m[4], m[1] * p[0] + m[3] * p[1] + m[5]];
  const mm = (a, b) => [a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3], a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5]];
  const scaleOf = (m) => Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2]));
  const rotOf = (m) => Math.atan2(m[1], m[0]);
  const mirrored = (m) => m[0] * m[3] - m[1] * m[2] < 0;
  // pl có biến đổi: đổi dấu bulge nếu lật
  function conv(e, m, parentLayer, depth) {
    const g = e.g; const get = (code, d) => { const f = g.find((x) => x[0] === code); return f ? f[1] : d; };
    const num = (code, d = 0) => { const f = g.find((x) => x[0] === code); return f ? +f[1] : d; };
    let L = (get(8, '0') || '0').trim(); if (L === '0' && parentLayer) L = parentLayer;
    const col = num(62, 256), ltn = (get(6, '') || '').trim().toUpperCase();
    const base = { L };
    if (col !== 256 && col !== 0) base.ci = Math.abs(col);
    const tc = num(420, -1); if (tc >= 0) base.tc = tc;
    if (/DASH|HIDDEN|DOT|CENTER|PHANTOM|DIVIDE|BORDER/.test(ltn)) base.lt = /CENTER|DASHDOT|PHANTOM|DIVIDE/.test(ltn) ? 'dashdot' : /DOT/.test(ltn) ? 'dot' : 'dash';
    const lw = num(370, -1); if (lw > 0) base.lw = lw / 100;
    const s = scaleOf(m), fl = mirrored(m);
    const P2 = (x, y) => ap(m, [x * k, y * k]);
    usedLayers.add(L);
    switch (e.type) {
      case 'LINE': out.push({ t: 'line', ...base, a: P2(num(10), num(20)), b: P2(num(11), num(21)) }); break;
      case 'LWPOLYLINE': {
        const v = []; let cur = null;
        for (const [c, val] of g) {
          if (c === 10) { cur = [+val, 0, 0, 0]; v.push(cur); }
          else if (c === 20 && cur) cur[1] = +val; else if (c === 42 && cur) cur[2] = +val;
        }
        const cl = (num(70) & 1) === 1;
        const pe = { t: 'pl', ...base, cl, v: v.map((p) => { const q = P2(p[0], p[1]); return [q[0], q[1], fl ? -p[2] : p[2], 0]; }) };
        const xi = depth ? -1 : g.findIndex((x) => x[0] === 1001 && String(x[1]).trim() === 'SADCU');
        if (xi >= 0) { // đám mây SADCU lưu ra: lấy lại đường gốc
          let js = ''; for (const x of g.slice(xi + 1)) { if (x[0] === 1001) break; if (x[0] === 1000) js += String(x[1]).trim(); }
          if (js.startsWith('MAY:')) { try { const rv = JSON.parse(js.slice(4)); pe.rv = cloudXf(rv, (p) => P2(p[0], p[1]), fl ? 'mir' : 'x', k * s); } catch { /* hỏng thì là polyline thường */ } }
        }
        out.push(pe);
        break;
      }
      case 'CIRCLE': out.push({ t: 'circle', ...base, c: P2(num(10), num(20)), r: num(40) * k * s }); break;
      case 'ARC': {
        const c0 = [num(10), num(20)], r0 = num(40), t0 = num(50) * Math.PI / 180, t1 = num(51) * Math.PI / 180;
        const c = P2(c0[0], c0[1]);
        const ps = P2(c0[0] + r0 * Math.cos(t0), c0[1] + r0 * Math.sin(t0)), pe = P2(c0[0] + r0 * Math.cos(t1), c0[1] + r0 * Math.sin(t1));
        let a0 = ang(sub(ps, c)), a1 = ang(sub(pe, c));
        if (fl) [a0, a1] = [a1, a0];
        out.push({ t: 'arc', ...base, c, r: r0 * k * s, a0, a1 });
        break;
      }
      case 'ELLIPSE': {
        const c = [num(10), num(20)], mj = [num(11), num(21)], ratio = num(40, 1);
        let t0 = num(41, 0), t1 = num(42, TAU); if (t1 <= t0) t1 += TAU;
        const mn = mul(perp(mj), ratio), v = [], N = Math.max(8, Math.ceil((t1 - t0) / TAU * 64));
        for (let j = 0; j <= N; j++) { const t = t0 + (t1 - t0) * j / N; const p = add(c, add(mul(mj, Math.cos(t)), mul(mn, Math.sin(t)))); const q = P2(p[0], p[1]); v.push([q[0], q[1], 0, 0]); }
        const full = Math.abs(t1 - t0 - TAU) < 1e-6; if (full) v.pop();
        out.push({ t: 'pl', ...base, cl: full, v });
        break;
      }
      case 'SPLINE': {
        const fit = [], ctrl = []; let cur = null, curF = null;
        for (const [c, val] of g) {
          if (c === 10) { cur = [+val, 0]; ctrl.push(cur); } else if (c === 20 && cur) cur[1] = +val;
          if (c === 11) { curF = [+val, 0]; fit.push(curF); } else if (c === 21 && curF) curF[1] = +val;
        }
        const pts = fit.length >= 2 ? fit : ctrl;
        if (pts.length >= 2) out.push({ t: 'pl', ...base, cl: (num(70) & 1) === 1, v: pts.map((p) => { const q = P2(p[0], p[1]); return [q[0], q[1], 0, 0]; }) });
        break;
      }
      case 'TEXT': case 'MTEXT': case 'ATTRIB': {
        let str = '';
        const sn = get(7, ''); let bold = /BOLD|^SAD_DAM/i.test(sn), ital = /ITALIC|OBLIQUE|NGHIENG/i.test(sn), und = false; // đậm theo kiểu chữ (SAD_DAM, ...BOLD), gạch chân %%u hoặc \L
        if (e.type === 'MTEXT') { for (const [c, val] of g) if (c === 3) str += val; str += get(1, ''); und = /\\L/.test(str); if (/\\f[^;]*\|b1/.test(str)) bold = true; if (/\\f[^;]*\|i1/.test(str) || /\\Q[1-9]/.test(str)) ital = true; str = cleanMtext(str); }
        else { const raw = get(1, ''); und = /%%u/i.test(raw); str = cleanText(raw); }
        if (!str.trim()) break;
        const al = num(72, 0) || num(73, 0);
        const ip = e.type !== 'MTEXT' && al ? [num(11), num(21)] : [num(10), num(20)];
        let a = num(50, 0) * Math.PI / 180;
        if (e.type === 'MTEXT' && g.some((x) => x[0] === 11)) a = Math.atan2(num(21), num(11));
        let h = num(40, 2.5) * k * s;
        let at = 'bl';
        if (e.type === 'MTEXT') { const am = num(71, 1); at = ['tl', 'tl', 'tc', 'tr', 'ml', 'mc', 'mr', 'bl', 'bc', 'br'][am] || 'tl'; }
        else { const hz = num(72, 0), vt = e.type === 'ATTRIB' ? num(74, 0) : num(73, 0); at = (['b', 'b', 'm', 't'][vt] || 'b') + (['l', 'c', 'r', 'l', 'c', 'l'][hz] || 'l'); if (hz === 4) at = 'mc'; }
        const tx = { t: 'text', ...base, p: P2(ip[0], ip[1]), s: str, h, a: a + rotOf(m), at };
        if (bold) tx.b = true; if (und) tx.u = true; if (ital) tx.i = true;
        if (e.type === 'MTEXT' && num(41, 0) > 0) tx.tw = num(41, 0) * k * s; // khung rộng: chữ tự ngắt dòng theo khung
        out.push(tx);
        break;
      }
      case 'POLYLINE': break; // xử lý riêng
      case 'HATCH': { // mỗi vòng biên ngoài thành một polyline kín có hatch (đảo bên trong thì bỏ)
        const H = hatchLoops(g); if (!H) break;
        if (/^MAPU_/.test(H.name) && !PAT[H.name]) { // map ảnh của ae từ máy khác: chưa có ảnh thì là lưới tấm đúng cỡ
          const xi = g.findIndex((x) => x[0] === 1001 && String(x[1]).trim() === 'SADCU'), xs = xi >= 0 ? g.slice(xi + 1).find((x) => x[0] === 1000) : null;
          try { const o = JSON.parse(String(xs[1]).trim().slice(4)); if (o.w > 0 && o.h > 0) addMap(H.name, { ten: 'Ảnh ' + o.w + 'x' + o.h + ' (máy này chưa có ảnh)', nhom: 'toi', cell: [o.w, o.h, 0], tw: o.w, th: o.h, u: 1 }); } catch { /* không có XDATA: thành ANSI31 */ }
        }
        const name = H.solid ? 'SOLID' : PAT[H.name] ? H.name : 'ANSI31';
        // gốc lát, góc mẫu: đọc lại từ họ đường đầu tiên (SADCU ghi gốc po, góc pa); mẫu không lệch thì bỏ qua
        let po = null, pa = 0;
        { const fd = (c) => { const r = g.find((x) => x[0] === c); return r ? +r[1] : null; }, a52 = fd(52), x43 = fd(43), y44 = fd(44), d0 = PAT[name] && PAT[name][0];
          if (d0 && x43 != null && y44 != null && depth === 0) {
            pa = (a52 || 0) * Math.PI / 180; const f = H.sc || 1, ca = Math.cos(pa), sa = Math.sin(pa), bx = d0[1] * f, by = d0[2] * f;
            const q = P2(x43 - (bx * ca - by * sa), y44 - (bx * sa + by * ca)); if (Math.abs(q[0]) > 1e-6 || Math.abs(q[1]) > 1e-6 || Math.abs(pa) > 1e-9) po = q;
          } }
        for (const lp of H.loops) out.push({ t: 'pl', ...base, cl: true, hatch: name, hsA: H.sc * k * s, ...(po ? { po, ...(Math.abs(pa) > 1e-9 ? { pa } : {}) } : {}), v: lp.map((p) => { const q = P2(p[0], p[1]); return [q[0], q[1], fl ? -p[2] : p[2], 0]; }) });
        break;
      }
      case 'DIMENSION': {
        const ty = num(70, 0) & 7;
        if ((ty === 2 || ty === 5 || ty === 3 || ty === 4) && depth === 0) { // dim góc, bán kính, đường kính: giữ là dim, số tự đo
          const pt = (c) => P2(num(c), num(c + 10));
          let d = null;
          if (ty === 2) d = { k: 'ang', p1: pt(13), p2: pt(14), p3: pt(15), p4: pt(10), q: pt(16) };
          else if (ty === 5) { const v = pt(15); d = { k: 'ang', p1: v, p2: pt(13), p3: [v[0], v[1]], p4: pt(14), q: pt(10) }; }
          else { const a = pt(15), b = pt(10), c = ty === 3 ? [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] : b, r = Math.hypot(a[0] - c[0], a[1] - c[1]); if (r > 1e-9) d = { k: ty === 3 ? 'dia' : 'rad', c, r, q: pt(11) }; }
          if (d) { const txt = get(1, ''); Object.assign(d, { t: 'dim', ...base, sc: 0 }); if (txt && !txt.includes('<>')) d.tx = cleanMtext(txt); out.push(d); }
          else { const b = blocks[get(2, '')]; if (b) for (const be of b.ents) conv(be, m, L, depth + 1); }
          break;
        }
        if ((ty === 0 || ty === 1) && depth === 0) {
          const p1 = P2(num(13), num(23)), p2 = P2(num(14), num(24)), q = P2(num(10), num(20));
          const an = ty === 1 ? ang(sub(p2, p1)) : num(50, 0) * Math.PI / 180 + rotOf(m);
          const txt = get(1, ''); const d = { t: 'dim', ...base, p1, p2, q, an, sc: 0 };
          if (txt && txt !== '<>') d.tx = cleanMtext(txt);
          out.push(d);
        } else {
          const b = blocks[get(2, '')]; if (b) for (const be of b.ents) conv(be, m, L, depth + 1);
        }
        break;
      }
      case 'INSERT': {
        const b = blocks[get(2, '').trim()]; if (!b || depth > 8) break;
        const ip = [num(10), num(20)], sx = num(41, 1), sy = num(42, 1), r = num(50, 0) * Math.PI / 180;
        const xi = depth ? -1 : g.findIndex((x) => x[0] === 1001 && String(x[1]).trim() === 'SADCU');
        if (xi >= 0) { // thang SADCU lưu ra: dựng lại đối tượng có tham số thay vì rã nét
          const xs = g.slice(xi + 1).find((x) => x[0] === 1000), S = xs && stUnpack(String(xs[1]).trim());
          if (xs && /^COTE:/.test(String(xs[1]).trim())) { // cote cao độ SADCU lưu ra: dựng lại cote, mốc giữ cao độ, cote tự đọc giữ id mốc (app nối lại)
            let o = null; try { o = JSON.parse(String(xs[1]).trim().slice(5)); } catch { o = null; }
            if (o) {
              const fl = (sx < 0) !== (sy < 0), mx = (o.mx ? -1 : 1) * (fl ? -1 : 1), a = ((r + (sy < 0 ? Math.PI : 0)) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI);
              const ce = { t: 'blk', k: 'cote', ...base, p: P2(ip[0], ip[1]), a: Math.abs(a) < 1e-9 || Math.abs(a - 2 * Math.PI) < 1e-9 ? 0 : a, u: o.u, th: o.th, s: String(o.s || '') };
              if (mx === -1) ce.mx = -1;
              if (o.m) ce.lv = { m: 1, v: +o.v || 0, o: o.i }; else if (o.d != null) ce.lv = { id: o.d };
              out.push(ce); break;
            }
          }
          if (xs && /^BLK:/.test(String(xs[1]).trim())) { // đồ thư viện SADCU lưu ra: dựng lại món đồ sống (kéo rộng, lật cửa được)
            let o = null; try { o = JSON.parse(String(xs[1]).trim().slice(4)); } catch { o = null; }
            if (o && o.k) { const fl = (sx < 0) !== (sy < 0), a = ((r + (sy < 0 ? Math.PI : 0)) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI); const be = { t: 'blk', ...o, ...base, p: P2(ip[0], ip[1]), a: Math.abs(a) < 1e-9 || Math.abs(a - 2 * Math.PI) < 1e-9 ? 0 : a }; if (fl) { if (be.mx === -1) delete be.mx; else be.mx = -1; } out.push(be); break; }
          }
          if (S) { const fl = (sx < 0) !== (sy < 0); out.push({ t: 'blk', k: 'thang', ...base, p: P2(ip[0], ip[1]), a: ((r + (sy < 0 ? Math.PI : 0)) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI), mx: fl ? -S.mx : S.mx, u: S.u, th: S.th, st: S.st }); break; }
        }
        const c = Math.cos(r), sn = Math.sin(r);
        // m · T(ip·k) · R · S · T(-base·k)
        let bm = [c * sx, sn * sx, -sn * sy, c * sy, 0, 0];
        bm[4] = ip[0] * k - (bm[0] * b.base[0] + bm[2] * b.base[1]) * k;
        bm[5] = ip[1] * k - (bm[1] * b.base[0] + bm[3] * b.base[1]) * k;
        // điểm trong block đã nhân k ở P2 → bù lại: dùng ma trận theo đơn vị mm
        const full = mm(m, bm);
        // P2 nhân k trước rồi áp ma trận; ma trận bm áp cho điểm đã nhân k nên giữ nguyên
        const n0 = out.length;
        for (const be of b.ents) conv(be, full, L === '0' ? parentLayer : L, depth + 1);
        // nhớ tên block và lần chèn trên các nét rã ra (block lớp ngoài cùng, bỏ block vô danh *U, *D…): SADCU đếm block được
        const bn = get(2, '').trim();
        if (!depth && bn && bn[0] !== '*' && out.length > n0) { const bi = ++insN, bk = out.length - n0; for (let i = n0; i < out.length; i++) { out[i].bn = bn; out[i].bi = bi; out[i].bk = bk; } }
        break;
      }
      default: break;
    }
  }
  // POLYLINE cũ: gom VERTEX rồi đổi thành LWPOLYLINE
  const polyOf = (e, verts) => {
    const flags = +(e.g.find((x) => x[0] === 70) || [0, 0])[1];
    if (flags & 64 || flags & 16) return null; // lưới 3D: bỏ qua
    const fake = { type: 'LWPOLYLINE', g: e.g.filter((x) => x[0] !== 10 && x[0] !== 20) };
    for (const vg of verts) {
      const vf = +(vg.find((x) => x[0] === 70) || [0, 0])[1]; if (vf & 16) continue;
      fake.g.push([10, (vg.find((x) => x[0] === 10) || [0, '0'])[1]], [20, (vg.find((x) => x[0] === 20) || [0, '0'])[1]], [42, (vg.find((x) => x[0] === 42) || [0, '0'])[1]]);
    }
    return fake;
  };
  // trước khi đọc ENTITIES: đơn vị + gom POLYLINE trong block
  const prepare = () => {
    if (ready) return; ready = true;
    k = UNIT[+header.$INSUNITS] || 1;
    for (const b of Object.values(blocks)) {
      const nb = []; let poly = null;
      for (const e of b.ents) {
        if (poly && e.type === 'VERTEX') { poly.v.push(e.g); continue; }
        if (poly) { const f = polyOf(poly.e, poly.v); if (f) nb.push(f); poly = null; }
        if (e.type === 'POLYLINE') poly = { e, v: [] };
        else if (e.type !== 'SEQEND' && e.type !== 'VERTEX') nb.push(e);
      }
      if (poly) { const f = polyOf(poly.e, poly.v); if (f) nb.push(f); }
      b.ents = nb;
    }
  };
  // đọc file: ENTITIES đổi ngay từng đối tượng, không giữ lại cả danh sách
  while (cur) {
    if (cur[0] === 0 && cur[1].trim() === 'SECTION') {
      adv(); const name = cur ? cur[1].trim() : ''; adv();
      if (name === 'HEADER') {
        let key = null;
        while (cur && !endSec()) {
          if (cur[0] === 9) key = cur[1].trim(); else if (key && !(key in header)) header[key] = cur[1].trim();
          adv();
        }
      } else if (name === 'TABLES') {
        while (cur && !endSec()) {
          if (cur[0] === 0 && cur[1].trim() === 'LAYER') {
            const e = readEnt(); const o = {};
            for (const [k, val] of e.g) { if (k === 2) o.name = val.trim(); if (k === 62) o.c = +val; if (k === 6) o.lt = val.trim(); if (k === 370) o.lw = +val; if (k === 420) o.tc = +val; if (k === 70) o.fl = +val; }
            if (o.name) layers[o.name] = o;
          } else adv();
        }
      } else if (name === 'BLOCKS') {
        let bl = null;
        while (cur && !endSec()) {
          if (cur[0] !== 0) { adv(); continue; }
          const e = readEnt();
          if (e.type === 'BLOCK') { bl = { name: '', base: [0, 0], ents: [] }; for (const [k, val] of e.g) { if (k === 2) bl.name = val.trim(); if (k === 10) bl.base[0] = +val; if (k === 20) bl.base[1] = +val; } }
          else if (e.type === 'ENDBLK') { if (bl) blocks[bl.name] = bl; bl = null; }
          else if (bl) bl.ents.push(e);
        }
      } else if (name === 'ENTITIES') {
        prepare();
        let poly = null;
        while (cur && !endSec()) {
          if (cur[0] !== 0) { adv(); continue; }
          const e = readEnt();
          if (poly && e.type === 'VERTEX') { poly.v.push(e.g); continue; }
          if (poly) { const f = polyOf(poly.e, poly.v); if (f) conv(f, M0, null, 0); poly = null; }
          if (e.type === 'POLYLINE') poly = { e, v: [] };
          else if (e.type !== 'SEQEND' && e.type !== 'VERTEX') conv(e, M0, null, 0);
        }
        if (poly) { const f = polyOf(poly.e, poly.v); if (f) conv(f, M0, null, 0); }
      }
    }
    if (cur) adv();
  }
  prepare();
  // hatch trùng biên với một hình kín đã có (tường SADCU lưu ra, hatch liên kết của AutoCAD): gắn hatch vào hình đó, bỏ bản trùng
  const keyOf = (e) => {
    const r = (x) => Math.round(x * 100) / 100;
    if (e.t === 'circle') return 'c' + r(e.c[0]) + ',' + r(e.c[1]) + ',' + r(e.r);
    if (e.t !== 'pl' || !e.cl) return null;
    if (e.v.length === 2 && e.v.every((q) => Math.abs(Math.abs(q[2]) - 1) < 1e-6)) return 'c' + r((e.v[0][0] + e.v[1][0]) / 2) + ',' + r((e.v[0][1] + e.v[1][1]) / 2) + ',' + r(dist(e.v[0], e.v[1]) / 2);
    return e.v.map((q) => r(q[0]) + ',' + r(q[1]) + ',' + r(Math.abs(q[2]))).sort().join(';');
  };
  if (out.some((e) => e.hsA != null)) {
    const H0 = out.filter((e) => e.hsA != null); // các hatch đọc từ file
    const plain = new Map();
    for (const e of out) if (e.hsA == null && !e.hatch) { const kk = keyOf(e); if (kk && !plain.has(kk)) plain.set(kk, e); }
    const drop = new Set();
    for (const h of out) {
      if (h.hsA == null) continue; const t = plain.get(keyOf(h)); if (!t) continue;
      t.hatch = h.hatch; t.hsA = h.hsA; if (h.po) { t.po = h.po; if (h.pa) t.pa = h.pa; } plain.delete(keyOf(h)); drop.add(h);
    }
    // tường bao phòng SADCU lưu ra: hatch 1 vòng có đường nối ẩn, nét là các vòng riêng → ghép lại thành 1 hình như lúc vẽ
    for (const h of out) {
      if (h.hsA == null || h.t !== 'pl' || drop.has(h)) continue; const pts = h.v.map((q) => [q[0], q[1], q[2] || 0]); if (!twinIdx(pts).length) continue;
      const ts = splitRings(pts).map((r) => plain.get(keyOf({ t: 'pl', cl: true, v: r }))); if (!ts.length || ts.some((t) => !t || drop.has(t))) continue;
      ts[0].v = h.v; ts[0].hatch = h.hatch; ts[0].hsA = h.hsA; if (h.po) { ts[0].po = h.po; if (h.pa) ts[0].pa = h.pa; } drop.add(h); for (const t of ts.slice(1)) drop.add(t);
    }
    if (drop.size) { const keep = out.filter((e) => !drop.has(e)); out.length = 0; for (const e of keep) out.push(e); }
    // hatch không trùng hình kín nào (hatch chạm vùng trong phòng vẽ bằng line rời, hatch đã xoá biên): chỉ có hatch, không vẽ viền như AutoCAD
    for (const h of H0) if (!drop.has(h) && h.t === 'pl') h.ho = 1;
  }
  const lay = {};
  for (const n of usedLayers) {
    const l = layers[n] || { name: n, c: 7 };
    lay[n] = { c: Math.abs(l.c ?? 7) || 7, on: (l.c ?? 7) >= 0, lw: l.lw > 0 ? l.lw / 100 : 0, lt: /DASH|HIDDEN/i.test(l.lt || '') ? 'dash' : /CENTER|DOT/i.test(l.lt || '') ? 'dashdot' : '' };
    if (l.fl & 4) lay[n].lk = 1; // layer khoá (Lock) của CAD: SADCU giữ khoá
    if (l.fl & 1) lay[n].on = false; // layer đóng băng (Freeze): SADCU coi như tắt
  }
  return { ents: out, layers: lay, units: k };
}

// =============== GHI ===============
const f = (x) => { const r = Math.round(x * 1e6) / 1e6; return Object.is(r, -0) ? '0.0' : (Number.isInteger(r) ? r.toFixed(1) : String(r)); };
export const LTYPES = {
  dash: { name: 'SAD_DASH', desc: 'Net dut __ __ __', pat: [3, -1.5] },
  dot: { name: 'SAD_DOT', desc: 'Net cham . . . .', pat: [0, -1] },
  dashdot: { name: 'SAD_DASHDOT', desc: 'Net truc __ . __ .', pat: [6, -1.2, 0, -1.2] },
  hidden: { name: 'SAD_HIDDEN', desc: 'Net khuat _ _ _ _', pat: [1.5, -0.8] },
  dashlong: { name: 'SAD_DASHLONG', desc: 'Net gach dai ____ ____', pat: [8, -2] },
  center: { name: 'SAD_CENTER', desc: 'Net tam ____ _ ____ _', pat: [9, -1.5, 2, -1.5] },
  phantom: { name: 'SAD_PHANTOM', desc: 'Gach dai 2 cham ____ . . ____', pat: [9, -1.2, 0, -1.2, 0, -1.2] },
  dashdotdot: { name: 'SAD_DASHDOT2', desc: 'Gach 2 cham __ . . __', pat: [4, -1, 0, -1, 0, -1] },
  dotdense: { name: 'SAD_DOT2', desc: 'Cham day . . . . . .', pat: [0, -0.5] },
};
function encode(s) { // AC1015: ký tự ngoài ASCII viết dạng \U+XXXX
  let o = '';
  for (const ch of s) { const c = ch.codePointAt(0); o += c < 128 ? ch : '\\U+' + c.toString(16).toUpperCase().padStart(4, '0'); }
  return o;
}

const deg = (a) => ((a * 180 / Math.PI) % 360 + 360) % 360;
const dimSym = (s) => String(s).replace(/Ø/g, '%%c').replace(/°/g, '%%d');
export function writeDxf(doc, opts = {}) {
  let H = 0x100;
  const hnd = () => (H++).toString(16).toUpperCase();
  const o = [];
  const isInt = (c) => (c >= 60 && c <= 99) || (c >= 160 && c <= 179) || (c >= 270 && c <= 299) || (c >= 370 && c <= 389) || (c >= 400 && c <= 409) || (c >= 1060 && c <= 1071);
  const w = (c, v) => { o.push(String(c).padStart(3, ' '), typeof v === 'number' ? (isInt(c) ? String(Math.round(v)) : f(v)) : String(v)); };
  const sc = opts.sc || 50;
  const st = opts.dim || {};
  // ---- HEADER
  w(0, 'SECTION'); w(2, 'HEADER');
  const hv = (k, c, v) => { w(9, k); w(c, v); };
  hv('$ACADVER', 1, 'AC1015'); hv('$ACADMAINTVER', 70, '6'); hv('$DWGCODEPAGE', 3, 'ANSI_1252');
  w(9, '$INSBASE'); w(10, 0); w(20, 0); w(30, 0);
  const bb = opts.bbox || [0, 0, 1000, 1000];
  w(9, '$EXTMIN'); w(10, bb[0]); w(20, bb[1]); w(30, 0);
  w(9, '$EXTMAX'); w(10, bb[2]); w(20, bb[3]); w(30, 0);
  hv('$LTSCALE', 40, 1); hv('$CELTSCALE', 40, 1); hv('$PSLTSCALE', 70, '0');
  hv('$TEXTSTYLE', 7, 'Standard'); hv('$CLAYER', 8, '0'); hv('$DIMSTYLE', 2, 'Standard'); hv('$DIMASO', 70, '1');
  hv('$INSUNITS', 70, '4'); hv('$MEASUREMENT', 70, '1'); hv('$LUNITS', 70, '2'); hv('$LUPREC', 70, '0');
  hv('$LWDISPLAY', 290, '1'); hv('$HANDSEED', 5, 'FFFFF');
  w(0, 'ENDSEC');
  // ---- CLASSES (rỗng)
  w(0, 'SECTION'); w(2, 'CLASSES'); w(0, 'ENDSEC');
  // ---- TABLES
  w(0, 'SECTION'); w(2, 'TABLES');
  const table = (name, h, n, extra) => { w(0, 'TABLE'); w(2, name); w(5, h); w(330, 0); w(100, 'AcDbSymbolTable'); w(70, n); if (extra) w(100, extra); };
  const rec = (type, h, owner, sub2) => { w(0, type); w(type === 'DIMSTYLE' ? 105 : 5, h); w(330, owner); w(100, 'AcDbSymbolTableRecord'); w(100, sub2); };
  table('VPORT', '8', 1);
  rec('VPORT', '23', '8', 'AcDbViewportTableRecord'); w(2, '*Active'); w(70, 0);
  w(10, 0); w(20, 0); w(11, 1); w(21, 1);
  w(12, (bb[0] + bb[2]) / 2); w(22, (bb[1] + bb[3]) / 2); w(13, 0); w(23, 0); w(14, 10); w(24, 10); w(15, 10); w(25, 10);
  w(16, 0); w(26, 0); w(36, 1); w(17, 0); w(27, 0); w(37, 0);
  w(40, Math.max(bb[3] - bb[1], (bb[2] - bb[0]) / 1.6) * 1.1 || 1000); w(41, 1.6); w(42, 50); w(43, 0); w(44, 0); w(50, 0); w(51, 0);
  w(71, 0); w(72, 1000); w(73, 1); w(74, 3); w(75, 0); w(76, 0); w(77, 0); w(78, 0); w(281, 0); w(65, 1); w(146, 0);
  w(0, 'ENDTAB');
  // LTYPE
  const usedLt = new Set(); for (const e of doc.ents) if (e.lt) usedLt.add(e.lt);
  for (const l of Object.values(doc.layers)) if (l.lt) usedLt.add(l.lt);
  table('LTYPE', '2', 3 + usedLt.size);
  for (const [h, n] of [['24', 'ByBlock'], ['25', 'ByLayer'], ['26', 'Continuous']]) { rec('LTYPE', h, '2', 'AcDbLinetypeTableRecord'); w(2, n); w(70, 0); w(3, n === 'Continuous' ? 'Solid line' : ''); w(72, 65); w(73, 0); w(40, 0); }
  for (const k of usedLt) {
    const L = LTYPES[k]; rec('LTYPE', hnd(), '2', 'AcDbLinetypeTableRecord'); w(2, L.name); w(70, 0); w(3, L.desc); w(72, 65); w(73, L.pat.length);
    w(40, L.pat.reduce((s, x) => s + Math.abs(x), 0)); for (const x of L.pat) { w(49, x); w(74, 0); }
  }
  w(0, 'ENDTAB');
  // LAYER
  const lnames = Object.keys(doc.layers).filter((n) => n !== '0');
  table('LAYER', '1', 2 + lnames.length);
  rec('LAYER', '27', '1', 'AcDbLayerTableRecord'); w(2, '0'); w(70, 0); w(62, 7); w(6, 'Continuous'); w(370, -3); w(390, 'F');
  rec('LAYER', '28', '1', 'AcDbLayerTableRecord'); w(2, 'Defpoints'); w(70, 0); w(62, 7); w(6, 'Continuous'); w(290, 0); w(370, -3); w(390, 'F');
  for (const n of lnames) {
    const l = doc.layers[n];
    rec('LAYER', hnd(), '1', 'AcDbLayerTableRecord'); w(2, encode(n)); w(70, l.lk ? 4 : 0); w(62, (l.on === false ? -1 : 1) * (l.c || 7)); // 70 = 4: layer khoá, AutoCAD mở ra vẫn khoá
    w(6, l.lt ? LTYPES[l.lt].name : 'Continuous'); w(370, l.lw ? Math.round(l.lw * 100) : -3); w(390, 'F');
  }
  w(0, 'ENDTAB');
  // STYLE
  table('STYLE', '5', 4);
  rec('STYLE', '29', '5', 'AcDbTextStyleTableRecord'); w(2, 'Standard'); w(70, 0); w(40, 0); w(41, 1); w(50, 0); w(71, 0); w(42, 2.5); w(3, 'arial.ttf'); w(4, '');
  rec('STYLE', 'F0', '5', 'AcDbTextStyleTableRecord'); w(2, 'SAD_DAM'); w(70, 0); w(40, 0); w(41, 1); w(50, 0); w(71, 0); w(42, 2.5); w(3, 'arialbd.ttf'); w(4, ''); // chữ đậm
  rec('STYLE', 'F1', '5', 'AcDbTextStyleTableRecord'); w(2, 'SAD_NGHIENG'); w(70, 0); w(40, 0); w(41, 1); w(50, 15); w(71, 0); w(42, 2.5); w(3, 'arial.ttf'); w(4, ''); // chữ nghiêng 15°
  rec('STYLE', 'F2', '5', 'AcDbTextStyleTableRecord'); w(2, 'SAD_DAM_NGHIENG'); w(70, 0); w(40, 0); w(41, 1); w(50, 15); w(71, 0); w(42, 2.5); w(3, 'arialbd.ttf'); w(4, ''); // đậm + nghiêng
  w(0, 'ENDTAB');
  table('VIEW', '7', 0); w(0, 'ENDTAB');
  table('UCS', '6', 0); w(0, 'ENDTAB');
  table('APPID', '3', 2); rec('APPID', '2A', '3', 'AcDbRegAppTableRecord'); w(2, 'ACAD'); w(70, 0); rec('APPID', hnd(), '3', 'AcDbRegAppTableRecord'); w(2, 'SADCU'); w(70, 0); w(0, 'ENDTAB');
  // DIMSTYLE: mỗi tỷ lệ một kiểu
  const dims = doc.ents.filter((e) => e.t === 'dim');
  const scales = [...new Set(dims.map((d) => d.sc || sc))];
  const endT = st.end || 'tick';
  // block mũi tên chấm cần khai báo trong BLOCK_RECORD
  const dotBR = endT === 'dot' ? hnd() : null, dotBlk = endT === 'dot' ? [hnd(), hnd(), hnd()] : null;
  table('DIMSTYLE', '4', 1 + scales.length, 'AcDbDimStyleTable');
  const dimRec = (name, h, S) => {
    rec('DIMSTYLE', h, '4', 'AcDbDimStyleTableRecord'); w(2, name); w(70, 0); w(3, ''); w(4, '');
    w(40, S); w(41, st.asz || 1.5); w(42, (st.exo || 10) / S); w(43, 3.75); w(44, st.exe || 1.5); w(45, 0); w(46, endT === 'tick' ? (st.asz || 1.5) * 0.6 : 0);
    w(47, 0); w(48, 0); w(140, st.txt || 2.5); w(141, 0); w(142, endT === 'tick' ? (st.asz || 1.5) : 0); w(143, 0.03937007874); w(144, 1); w(145, 0); w(146, 1); w(147, st.gap || 1);
    w(71, 0); w(72, 0); w(73, 0); w(74, 0); w(75, 0); w(76, 0); w(77, st.tad || 1); w(78, 8); w(79, 0);
    w(170, 0); w(171, 3); w(172, 1); w(173, 0); w(174, 0); w(175, 0); w(176, 0); w(177, 0); w(178, 0); w(179, 0);
    w(271, 0); w(272, 0); w(273, 2); w(274, 3); w(275, 0); w(276, 0); w(277, 2); w(278, 46); w(279, 0); w(280, 0); w(281, 0); w(282, 0); w(283, 0); w(284, 8); w(285, 0); w(286, 0); w(288, 0); w(289, 3);
    w(340, '29'); if (dotBR) w(342, dotBR); w(371, -2); w(372, -2);
  };
  dimRec('Standard', '2B', sc);
  const dsName = (S) => 'SAD-1-' + S;
  for (const S of scales) dimRec(dsName(S), hnd(), S);
  w(0, 'ENDTAB');
  // BLOCK_RECORD
  const dimBlocks = dims.map(() => ({ br: hnd(), b: hnd(), eb: hnd(), name: '' }));
  dimBlocks.forEach((d, j) => { d.name = '*D' + (j + 1); });
  // block có tên (bóng số trục SAD_TRUC…): opts.blocks = { tên: { ents: [hình theo đơn vị block], att: { tag, prompt, h, s } } }, hình 'ins' trong bản vẽ chèn block đó
  const nbs = Object.entries(opts.blocks || {}).filter(([n]) => doc.ents.some((e) => e.t === 'ins' && e.name === n)).map(([name, def]) => ({ name, def, br: hnd(), b: hnd(), eb: hnd() }));
  const nbOf = Object.fromEntries(nbs.map((B) => [B.name, B]));
  table('BLOCK_RECORD', '9', 2 + dimBlocks.length + (dotBR ? 1 : 0) + nbs.length);
  rec('BLOCK_RECORD', '17', '9', 'AcDbBlockTableRecord'); w(2, '*Model_Space'); w(340, '1A');
  rec('BLOCK_RECORD', '1B', '9', 'AcDbBlockTableRecord'); w(2, '*Paper_Space'); w(340, '1E');
  for (const d of dimBlocks) { rec('BLOCK_RECORD', d.br, '9', 'AcDbBlockTableRecord'); w(2, d.name); w(340, 0); }
  if (dotBR) { rec('BLOCK_RECORD', dotBR, '9', 'AcDbBlockTableRecord'); w(2, '_DOT'); w(340, 0); }
  for (const B of nbs) { rec('BLOCK_RECORD', B.br, '9', 'AcDbBlockTableRecord'); w(2, B.name); w(340, 0); }
  w(0, 'ENDTAB');
  w(0, 'ENDSEC');
  // ---- BLOCKS
  w(0, 'SECTION'); w(2, 'BLOCKS');
  const blk = (h, owner, name, flag, ehnd, body) => {
    w(0, 'BLOCK'); w(5, h); w(330, owner); w(100, 'AcDbEntity'); w(8, '0'); w(100, 'AcDbBlockBegin'); w(2, name); w(70, flag); w(10, 0); w(20, 0); w(30, 0); w(3, name); w(1, '');
    if (body) body();
    w(0, 'ENDBLK'); w(5, ehnd); w(330, owner); w(100, 'AcDbEntity'); w(8, '0'); w(100, 'AcDbBlockEnd');
  };
  blk('18', '17', '*Model_Space', 0, '19');
  blk('1C', '1B', '*Paper_Space', 0, '1D');
  const ent = (type, owner, layer, sub2, e) => {
    w(0, type); w(5, hnd()); w(330, owner); w(100, 'AcDbEntity'); w(8, encode(layer || '0'));
    if (e) {
      if (e.lt && LTYPES[e.lt]) { w(6, LTYPES[e.lt].name); w(48, (e.ltsc || sc) * (e.lts || 1)); }
      if (e.ci != null) w(62, e.ci);
      if (e.tc != null) w(420, e.tc);
      if (e.lw) w(370, Math.round(e.lw * 100));
    }
    w(100, sub2);
  };
  // các thành phần hình của dim (dùng chung cho block dim)
  const dimGeo = opts.dimGeo; // hàm từ app: (dim) → {lines:[[a,b]], solids:[[p..]], dots:[[c,r]], text:{p,h,a,s}}
  dims.forEach((d, j) => {
    const B = dimBlocks[j];
    blk(B.b, B.br, B.name, 1, B.eb, () => {
      const G = dimGeo(d);
      for (const [a, b] of G.lines) { ent('LINE', B.br, '0', 'AcDbLine', { ci: 0 }); w(10, a[0]); w(20, a[1]); w(30, 0); w(11, b[0]); w(21, b[1]); w(31, 0); }
      for (const [c, r, a0, a1] of G.arcs || []) { ent('ARC', B.br, '0', 'AcDbCircle', { ci: 0 }); w(10, c[0]); w(20, c[1]); w(30, 0); w(40, r); w(100, 'AcDbArc'); w(50, deg(a0)); w(51, deg(a1)); }
      for (const s of G.solids) { ent('SOLID', B.br, '0', 'AcDbTrace', { ci: 0 }); const q = [s[0], s[1], s[2], s[2]]; for (let t = 0; t < 4; t++) { w(10 + t, q[t][0]); w(20 + t, q[t][1]); w(30 + t, 0); } }
      for (const [c, r] of G.dots) {
        ent('LWPOLYLINE', B.br, '0', 'AcDbPolyline', { ci: 0 }); w(90, 2); w(70, 1); w(43, r);
        w(10, c[0] - r / 2); w(20, c[1]); w(42, 1); w(10, c[0] + r / 2); w(20, c[1]); w(42, 1);
      }
      const T = G.text;
      ent('MTEXT', B.br, '0', 'AcDbMText', { ci: 0 }); w(10, T.p[0]); w(20, T.p[1]); w(30, 0); w(40, T.h); w(41, 0); w(71, 5); w(72, 1); w(1, encode(dimSym(T.s))); w(7, 'Standard');
      w(11, Math.cos(T.a)); w(21, Math.sin(T.a)); w(31, 0);
      for (const p of [d.q, ...(d.k === 'ang' ? [d.p1, d.p2, d.p3, d.p4] : d.k ? [d.c] : [d.p1, d.p2])]) { ent('POINT', B.br, 'Defpoints', 'AcDbPoint'); w(10, p[0]); w(20, p[1]); w(30, 0); }
    });
  });
  if (dotBR) blk(dotBlk[0], dotBR, '_DOT', 0, dotBlk[1], () => {
    ent('LWPOLYLINE', dotBR, '0', 'AcDbPolyline', { ci: 0 }); w(90, 2); w(70, 1); w(43, 0.5);
    w(10, -0.25); w(20, 0); w(42, 1); w(10, 0.25); w(20, 0); w(42, 1);
    ent('LINE', dotBR, '0', 'AcDbLine', { ci: 0 }); w(10, -0.5); w(20, 0); w(30, 0); w(11, -1); w(21, 0); w(31, 0);
  });
  // chữ thuộc tính (ATTDEF trong block, ATTRIB khi chèn): căn giữa đúng tâm (72 = 1, 74 = 2)
  const attTxt = (p, h, s) => { w(10, p[0]); w(20, p[1]); w(30, 0); w(40, h); w(1, encode(s)); w(7, 'Standard'); w(72, 1); w(11, p[0]); w(21, p[1]); w(31, 0); };
  let dj = 0;
  // hatch → entity HATCH thật theo mã AutoCAD (sửa được trong CAD), nằm trên layer HATCH, màu theo layer
  const hatchOut = (hk, e, pts, own = '17') => {
    const n = hatchName(hk); if (!n || !pts) return; const solid = n === 'SOLID', f = solid ? 1 : hatchScale(n, sc, e.hs);
    ent('HATCH', own, 'HATCH', 'AcDbHatch', {}); w(10, 0); w(20, 0); w(30, 0); w(210, 0); w(220, 0); w(230, 1); w(2, n); w(70, solid ? 1 : 0); w(71, 0); w(91, 1);
    const hb = pts.some((q) => q[2]); w(92, 2); w(72, hb ? 1 : 0); w(73, 1); w(93, pts.length);
    for (const q of pts) { w(10, q[0]); w(20, q[1]); if (hb) w(42, q[2] || 0); }
    w(97, 0); w(75, 0); w(76, 1);
    if (!solid) {
      // gốc lát po, góc mẫu pa (SADCU): xoay, dời từng họ đường theo đúng cách AutoCAD lưu
      const pa = e.pa || 0, po = e.po || [0, 0], ca = Math.cos(pa), sa = Math.sin(pa), R = (x, y) => [x * ca - y * sa, x * sa + y * ca];
      w(52, pa * 180 / Math.PI); w(41, f); w(77, 0); w(78, PAT[n].length);
      for (const l of PAT[n]) { const B = R(l[1] * f, l[2] * f), O = R(l[3] * f, l[4] * f); w(53, l[0] + pa * 180 / Math.PI); w(43, po[0] + B[0]); w(44, po[1] + B[1]); w(45, O[0]); w(46, O[1]); w(79, l.length - 5); for (const v of l.slice(5)) w(49, v * f); }
    }
    w(98, 0);
    // map ảnh của ae (MAPU_…): ghi kích thước một tấm vào XDATA, mở ở máy khác chưa có ảnh vẫn ra lưới tấm đúng cỡ
    const M = MAPS[n]; if (M && M.u && M.cell) { w(1001, 'SADCU'); w(1000, 'MAP:' + JSON.stringify({ k: n, w: M.cell[0], h: M.cell[1] })); }
  };
  const put = (e, MS) => { // một hình vào model space hoặc vào block (MS = chủ sở hữu)
    const L = e.L || '0';
    switch (e.t) {
      case 'line': ent('LINE', MS, L, 'AcDbLine', e); w(10, e.a[0]); w(20, e.a[1]); w(30, 0); w(11, e.b[0]); w(21, e.b[1]); w(31, 0); break;
      case 'pl': case 'rect': {
        if (e.ho) { const hk = e.hatch || (e.fill === 'wall' ? 'ANSI31' : null); if (hk && e.cl) hatchOut(hk, e, shapeOf(e).pts, MS); break; } // ho: chỉ có hatch, không viền (hatch cắt theo khung bản trích chi tiết)
        const s = shapeOf(e);
        // tường bao phòng có đường nối ẩn: nét ghi thành các vòng riêng (vòng ngoài, vòng phòng) cho CAD khỏi thấy vết, hatch vẫn 1 vòng
        const rings = s.closed && twinIdx(s.pts).length ? splitRings(s.pts) : [s.pts];
        for (const R of rings) {
          ent('LWPOLYLINE', MS, L, 'AcDbPolyline', e); w(90, R.length); w(70, s.closed ? 1 : 0); w(43, 0);
          for (const p of R) { w(10, p[0]); w(20, p[1]); if (p[2]) w(42, p[2]); }
          if (rings.length === 1 && isCloud(e)) { // đám mây SADCU: giữ đường gốc trong XDATA, mở lại vẫn kéo nút được; AutoCAD thấy polyline cung bình thường
            const r4 = (v) => Array.isArray(v) ? v.map(r4) : typeof v === 'number' ? Math.round(v * 1e4) / 1e4 : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, r4(x)])) : v;
            const js = 'MAY:' + JSON.stringify(r4(e.rv)); w(1001, 'SADCU'); for (let i = 0; i < js.length; i += 240) w(1000, js.slice(i, i + 240));
          }
        }
        const hk = e.hatch || (e.fill === 'wall' ? 'ANSI31' : null);
        if (hk && s.closed) hatchOut(hk, e, s.pts, MS);
        break;
      }
      case 'circle': ent('CIRCLE', MS, L, 'AcDbCircle', e); w(10, e.c[0]); w(20, e.c[1]); w(30, 0); w(40, e.r); if (e.hatch) hatchOut(e.hatch, e, [[e.c[0] - e.r, e.c[1], 1], [e.c[0] + e.r, e.c[1], 1]], MS); break;
      case 'arc': ent('ARC', MS, L, 'AcDbCircle', e); w(10, e.c[0]); w(20, e.c[1]); w(30, 0); w(40, e.r); w(100, 'AcDbArc'); w(50, ((e.a0 * 180 / Math.PI) % 360 + 360) % 360); w(51, ((e.a1 * 180 / Math.PI) % 360 + 360) % 360); break;
      case 'text': {
        const lines = String(e.s).split('\n'), at = e.at || 'bl', sty = e.b ? (e.i ? 'SAD_DAM_NGHIENG' : 'SAD_DAM') : e.i ? 'SAD_NGHIENG' : 'Standard';
        if (lines.length === 1 && !e.tw) { // chữ 1 dòng không khung: TEXT đơn giản, nhẹ file, CAD nào cũng đọc; gạch chân bằng %%u
          ent('TEXT', MS, L, 'AcDbText', e); w(10, e.p[0]); w(20, e.p[1]); w(30, 0); w(40, e.h); w(1, (e.u ? '%%u' : '') + encode(e.s)); w(50, ((e.a || 0) * 180 / Math.PI % 360 + 360) % 360); w(7, sty);
          const hz = { l: 0, c: 1, r: 2 }[at[1]] || 0, vt = { b: 0, m: 2, t: 3 }[at[0]] || 0;
          if (hz || vt) { w(72, hz); w(11, e.p[0]); w(21, e.p[1]); w(31, 0); }
          w(100, 'AcDbText'); if (vt) w(73, vt);
        } else {
        ent('MTEXT', MS, L, 'AcDbMText', e); w(10, e.p[0]); w(20, e.p[1]); w(30, 0); w(40, e.h); w(41, e.tw || 0);
        const am = { tl: 1, tc: 2, tr: 3, ml: 4, mc: 5, mr: 6, bl: 7, bc: 8, br: 9 }[at] || 7;
        w(71, am); w(72, 1); w(1, (e.u ? '\\L' : '') + encode(lines.join('\\P'))); w(7, sty); w(11, Math.cos(e.a || 0)); w(21, Math.sin(e.a || 0)); w(31, 0);
        w(73, 2); w(44, 0.87); } // xuống dòng \P, cách dòng 1,45 chiều cao chữ như SADCU (AutoCAD mặc định 1,667 × hệ số)
        if (e.ld) { // leader: 2 nét + mũi tên đặc
          const [t, k, en] = e.ld, ux = t[0] - k[0], uy = t[1] - k[1], ul = Math.hypot(ux, uy) || 1, AL = e.h * 0.6, W = AL * 0.36;
          const dx = ux / ul, dy = uy / ul, bx = t[0] - dx * AL, by = t[1] - dy * AL;
          for (const [a, b] of [[[bx, by], k], [k, en]]) { ent('LINE', MS, L, 'AcDbLine', e); w(10, a[0]); w(20, a[1]); w(30, 0); w(11, b[0]); w(21, b[1]); w(31, 0); }
          const q = [t, [bx - dy * W, by + dx * W], [bx + dy * W, by - dx * W]]; q.push(q[2]);
          ent('SOLID', MS, L, 'AcDbTrace', e); for (let i = 0; i < 4; i++) { w(10 + i, q[i][0]); w(20 + i, q[i][1]); w(30 + i, 0); }
        }
        break;
      }
      case 'ins': { // chèn block có tên, kèm chữ thuộc tính (số trục): AutoCAD kích đúp là sửa số
        const B = nbOf[e.name]; if (!B) break; const A = B.def.att, ih = hnd();
        w(0, 'INSERT'); w(5, ih); w(330, MS); w(100, 'AcDbEntity'); w(8, encode(L)); if (e.ci != null) w(62, e.ci); w(100, 'AcDbBlockReference');
        if (A) w(66, 1); w(2, e.name); w(10, e.p[0]); w(20, e.p[1]); w(30, 0); w(41, e.sx || 1); w(42, e.sx || 1); w(43, e.sx || 1); w(50, ((e.a || 0) * 180 / Math.PI % 360 + 360) % 360);
        if (e.xd) { w(1001, 'SADCU'); w(1000, e.xd); } // tham số của SADCU (thang…): AutoCAD giữ nguyên, mở lại SADCU vẫn sửa số được
        if (A) {
          w(0, 'ATTRIB'); w(5, hnd()); w(330, ih); w(100, 'AcDbEntity'); w(8, encode(L)); w(100, 'AcDbText'); attTxt(e.p, e.h || A.h * (e.sx || 1), e.s != null ? String(e.s) : (A.s || '')); w(100, 'AcDbAttribute'); w(2, A.tag); w(70, 0); w(74, 2);
          w(0, 'SEQEND'); w(5, hnd()); w(330, ih); w(100, 'AcDbEntity'); w(8, encode(L));
        }
        break;
      }
      case 'dim': {
        const B = dimBlocks[dj++]; const G = dimGeo(e);
        const S = e.sc || sc;
        ent('DIMENSION', MS, L, 'AcDbDimension', e);
        if (e.k) { // dim góc, bán kính, đường kính: đúng loại DIMENSION của AutoCAD, sửa tiếp được trong CAD
          const P = (c, p) => { w(c, p[0]); w(c + 10, p[1]); w(c + 20, 0); };
          const three = e.k === 'ang' && Math.hypot(e.p1[0] - e.p3[0], e.p1[1] - e.p3[1]) < 1e-9;
          const ty = e.k === 'ang' ? (three ? 5 : 2) : e.k === 'dia' ? 3 : 4;
          let u = [e.q[0] - (e.c || [0, 0])[0], e.q[1] - (e.c || [0, 0])[1]]; const ul = Math.hypot(u[0], u[1]) || 1; u = [u[0] / ul, u[1] / ul];
          const onC = e.c ? [e.c[0] + u[0] * e.r, e.c[1] + u[1] * e.r] : null, opp = e.c ? [e.c[0] - u[0] * e.r, e.c[1] - u[1] * e.r] : null;
          w(2, B.name); P(10, e.k === 'ang' ? (three ? e.q : e.p4) : e.k === 'dia' ? opp : e.c); P(11, G.text.p);
          w(70, ty | 32); w(71, 5); w(1, e.tx ? encode(dimSym(e.tx)) : ''); w(3, dsName(S));
          if (e.k === 'ang' && three) { w(100, 'AcDb3PointAngularDimension'); P(13, e.p2); P(14, e.p4); P(15, e.p1); }
          else if (e.k === 'ang') { w(100, 'AcDb2LineAngularDimension'); P(13, e.p1); P(14, e.p2); P(15, e.p3); P(16, e.q); }
          else { w(100, e.k === 'dia' ? 'AcDbDiametricDimension' : 'AcDbRadialDimension'); P(15, onC); w(40, Math.max(0, ul - e.r)); }
          break;
        }
        w(2, B.name); w(10, G.d1[0]); w(20, G.d1[1]); w(30, 0); w(11, G.text.p[0]); w(21, G.text.p[1]); w(31, 0);
        w(70, 32); w(71, 5); w(1, e.tx ? encode(e.tx) : ''); w(3, dsName(S));
        w(100, 'AcDbAlignedDimension'); w(13, e.p1[0]); w(23, e.p1[1]); w(33, 0); w(14, e.p2[0]); w(24, e.p2[1]); w(34, 0);
        w(50, ((e.an || 0) * 180 / Math.PI) % 360); w(100, 'AcDbRotatedDimension');
        break;
      }
    }
  };
  for (const B of nbs) blk(B.b, B.br, B.name, B.def.att ? 2 : 0, B.eb, () => {
    for (const k of B.def.ents) if (k.t !== 'dim' && k.t !== 'ins') put(k, B.br);
    const A = B.def.att; if (!A) return;
    ent('ATTDEF', B.br, '0', 'AcDbText', { ci: 0 }); attTxt([0, 0], A.h, A.s || ''); w(100, 'AcDbAttributeDefinition'); w(3, A.prompt || A.tag); w(2, A.tag); w(70, 0); w(74, 2);
  });
  w(0, 'ENDSEC');
  // ---- ENTITIES
  w(0, 'SECTION'); w(2, 'ENTITIES');
  for (const e of doc.ents) put(e, '17');
  w(0, 'ENDSEC');
  // ---- OBJECTS
  w(0, 'SECTION'); w(2, 'OBJECTS');
  const dict = (h, owner, items, cls = 'DICTIONARY') => { w(0, cls); w(5, h); w(330, owner); w(100, 'AcDbDictionary'); w(281, 1); for (const [n, r] of items) { w(3, n); w(350, r); } };
  dict('A', '0', [['ACAD_GROUP', 'C'], ['ACAD_LAYOUT', 'D'], ['ACAD_MLINESTYLE', '10'], ['ACAD_PLOTSTYLENAME', 'E']]);
  dict('C', 'A', []);
  dict('D', 'A', [['Model', '1A'], ['Layout1', '1E']]);
  dict('10', 'A', [['Standard', '22']]);
  w(0, 'ACDBDICTIONARYWDFLT'); w(5, 'E'); w(330, 'A'); w(100, 'AcDbDictionary'); w(281, 1); w(3, 'Normal'); w(350, 'F'); w(100, 'AcDbDictionaryWithDefault'); w(340, 'F');
  w(0, 'ACDBPLACEHOLDER'); w(5, 'F'); w(330, 'E');
  w(0, 'MLINESTYLE'); w(5, '22'); w(102, '{ACAD_REACTORS'); w(330, '10'); w(102, '}'); w(330, '10'); w(100, 'AcDbMlineStyle'); w(2, 'Standard'); w(70, 0); w(3, ''); w(62, 256); w(51, 90); w(52, 90); w(71, 2); w(49, 0.5); w(62, 256); w(6, 'BYLAYER'); w(49, -0.5); w(62, 256); w(6, 'BYLAYER');
  const layout = (h, br, name, flag, tab) => {
    w(0, 'LAYOUT'); w(5, h); w(102, '{ACAD_REACTORS'); w(330, 'D'); w(102, '}'); w(330, 'D');
    w(100, 'AcDbPlotSettings'); w(1, ''); w(4, 'A3'); w(6, ''); w(40, 7.5); w(41, 20); w(42, 7.5); w(43, 20); w(44, 420); w(45, 297); w(46, 0); w(47, 0); w(48, 0); w(49, 0);
    w(140, 0); w(141, 0); w(142, 1); w(143, 1); w(70, flag); w(72, 1); w(73, 0); w(74, 5); w(7, ''); w(75, 16); w(76, 0); w(77, 2); w(78, 300); w(147, 1); w(148, 0); w(149, 0);
    w(100, 'AcDbLayout'); w(1, name); w(70, 1); w(71, tab); w(10, 0); w(20, 0); w(11, 420); w(21, 297); w(12, 0); w(22, 0); w(32, 0);
    w(14, 0); w(24, 0); w(34, 0); w(15, 0); w(25, 0); w(35, 0); w(146, 0); w(13, 0); w(23, 0); w(33, 0); w(16, 1); w(26, 0); w(36, 0); w(17, 0); w(27, 1); w(37, 0); w(76, 1); w(330, br);
  };
  layout('1A', '17', 'Model', 1024, 0);
  layout('1E', '1B', 'Layout1', 0, 1);
  w(0, 'ENDSEC');
  w(0, 'EOF');
  // HANDSEED đúng
  const seed = H.toString(16).toUpperCase();
  const idx = o.indexOf('FFFFF'); if (idx >= 0) o[idx] = seed;
  return o.join('\r\n') + '\r\n';
}
export { ACI };
