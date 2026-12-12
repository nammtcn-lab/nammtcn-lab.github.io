// SADCU · luồng nền đọc file DWG.
// Dùng chung bộ đọc LibreDWG (WebAssembly) của coicad ở coicad/lib, không chép thêm bản nào.
// DWG → DXF (trong bộ nhớ) → readDxf như khi mở file DXF, nên layer, block, chữ, dim, hatch đi chung một đường.
// Mỗi lần mở là một luồng mới, đọc xong app đóng luồng để trả lại bộ nhớ (WebAssembly không tự nhả).
import { LibreDwg } from '../../coicad/lib/dist/libredwg-web.js';
import { readDxf, decodeDxf } from './dxf.js';

const say = (msg) => self.postMessage({ type: 'progress', msg });
self.onmessage = async (ev) => {
  let buf = ev.data.buf; ev = null;
  try {
    say('Đang tải bộ đọc DWG…');
    let lib = await LibreDwg.create();
    say('Đang đọc DWG…');
    let bytes = lib.dwg_write_dxf(buf);
    // nhả bộ đọc (bộ nhớ WebAssembly cả trăm MB) và file gốc trước khi dựng hình, cho máy yếu đỡ hết bộ nhớ
    buf = null; lib = null; LibreDwg.instance = null;
    if (!bytes || !bytes.length) throw new Error('File DWG không đọc được (có thể hỏng hoặc bản quá mới)');
    say('Đang dựng hình…');
    let txt = decodeDxf(bytes); bytes = null;
    const r = readDxf(txt); txt = null;
    self.postMessage({ type: 'done', r });
  } catch (e) {
    let m = e && e.message ? e.message : String(e);
    if (/memory|Aborted|OOM|allocation|RangeError/i.test(m + (e && e.name))) m = 'File quá nặng so với bộ nhớ của máy này, thử mở trên máy tính';
    self.postMessage({ type: 'error', msg: m });
  }
};
