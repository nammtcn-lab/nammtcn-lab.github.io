// Web Worker: đọc file DWG/DXF bằng LibreDWG (WebAssembly) rồi dựng hình, không làm đứng giao diện.
import { LibreDwg, Dwg_File_Type } from '../lib/dist/libredwg-web.js';
import { buildScene } from './dung-hinh.js?v=23';

let libPromise = null;
let lastDb = null, lastMeta = null;
function getLib() {
  if (!libPromise) libPromise = LibreDwg.create();
  return libPromise;
}

const warn = console.warn;
let lastWarn = '';
console.warn = (...a) => { lastWarn = a.join(' '); warn(...a); };

self.onmessage = async (ev) => {
  const msg = ev.data;
  if (msg.type === 'init') {
    try { await getLib(); self.postMessage({ type: 'ready' }); }
    catch (e) { self.postMessage({ type: 'error', msg: 'Không tải được bộ đọc DWG: ' + (e.message || e) }); }
    return;
  }
  if (msg.type === 'rebuild') {
    if (!lastDb) return;
    try {
      const { scene, transfer } = buildScene(lastDb, msg.opts || {});
      Object.assign(scene.info, lastMeta);
      self.postMessage({ type: 'done', scene, rebuild: true }, transfer);
    } catch (e) { self.postMessage({ type: 'error', msg: String(e.message || e) }); }
    return;
  }
  if (msg.type !== 'open') return;
  const { buf, name, opts = {} } = msg;
  try {
    self.postMessage({ type: 'progress', msg: 'Đang chuẩn bị bộ đọc…' });
    const lib = await getLib();
    const head = new Uint8Array(buf, 0, Math.min(buf.byteLength, 32));
    const headStr = String.fromCharCode(...head);
    const isDwg = /^AC10\d\d/.test(headStr) || /^AC1\.\d/.test(headStr) || /^AC2\.\d\d/.test(headStr);
    const isDxf = !isDwg;
    let version = isDwg ? headStr.slice(0, 6) : 'DXF';
    self.postMessage({ type: 'progress', msg: 'Đang đọc ' + (isDwg ? 'DWG' : 'DXF') + '…' });
    lastWarn = '';
    const data = lib.dwg_read_data(buf, isDxf ? Dwg_File_Type.DXF : Dwg_File_Type.DWG);
    if (!data) throw new Error(isDxf ? 'File DXF không đọc được (có thể hỏng hoặc không đúng định dạng).' : 'File DWG không đọc được.');
    self.postMessage({ type: 'progress', msg: 'Đang chuyển dữ liệu…' });
    let db;
    try { db = lib.convert(data); }
    finally { try { lib.dwg_free(data); } catch (_) { /* bỏ qua */ } }
    if (!db || !db.entities) throw new Error('File không có dữ liệu bản vẽ.');
    if (isDxf && db.header?.ACADVER) version = 'DXF ' + db.header.ACADVER;
    self.postMessage({ type: 'progress', msg: 'Đang dựng hình…' });
    lastDb = null;
    const { scene, transfer } = buildScene(db, opts);
    lastDb = db;
    lastMeta = { name, version, format: isDwg ? 'DWG' : 'DXF', warn: lastWarn };
    Object.assign(scene.info, lastMeta);
    self.postMessage({ type: 'done', scene }, transfer);
  } catch (e) {
    let m = e && e.message ? e.message : String(e);
    if (/memory|Aborted|OOM/i.test(m)) m = 'File quá lớn so với bộ nhớ của trình duyệt. ' + m;
    self.postMessage({ type: 'error', msg: m });
  }
};
