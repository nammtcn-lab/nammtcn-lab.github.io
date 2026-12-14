// Dùng thử 14 ngày, mua thì nhập mã kích hoạt.
// Mã kích hoạt = chữ ký số (ECDSA P-256) của "SADCU1|<mã máy>". Khoá bí mật chỉ Nam giữ (trang tao-ma.html),
// ở đây chỉ có khoá công khai để kiểm: ai đọc code cũng không tự tạo được mã hợp lệ. Kiểm ngay trên máy nên mất mạng vẫn dùng được.
// Sau này có máy chủ tự xác nhận chuyển khoản thì máy chủ ký đúng kiểu này, mã cũ vẫn dùng tiếp.

export const BQ = { GIA: 150000, NGAY: 14 };
const PUB = { kty: 'EC', crv: 'P-256', x: 'VKB7obi0ucecipzYEXiW-jwz3iZoihNedNw8-fgp-Ww', y: 'Zy-j7CC1zRGmQQWzf36HZpYnqzDbLEMVJOrXOmCmAw0' };
const KEY = 'sadcu-bq', DAY = 864e5, ABC = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

const store = (() => { try { localStorage.setItem('sadcu-t', '1'); localStorage.removeItem('sadcu-t'); return localStorage; } catch { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) }; } })();
let S = null, ok = null; // ok: null = đang kiểm, true = đã kích hoạt, false = chưa

function load() {
  try { S = JSON.parse(store.getItem(KEY) || 'null'); } catch { S = null; }
  const now = Date.now();
  if (!S || !S.may || !S.t0) {
    const r = crypto.getRandomValues(new Uint8Array(8));
    S = { may: [...r].map((b) => ABC[b & 31]).join(''), t0: now, tm: now };
  }
  S.tm = Math.max(S.tm || 0, now); // vặn lùi đồng hồ máy thì vẫn tính theo lúc muộn nhất đã thấy
  store.setItem(KEY, JSON.stringify(S));
}

const b64u = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
export const cleanMa = (s) => String(s || '').replace(/^\s*SADCU-/i, '').replace(/[^A-Za-z0-9_-]/g, '');

async function check(ma, may) {
  try {
    const sig = b64u(cleanMa(ma)); if (sig.length !== 64) return false;
    const k = await crypto.subtle.importKey('jwk', PUB, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
    return await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, k, sig, new TextEncoder().encode('SADCU1|' + may));
  } catch { return false; }
}

export async function bqInit() { load(); ok = S.ma ? await check(S.ma, S.may) : false; return bqState(); }

// mã máy hiện cho người dùng: 4 ký tự - 4 ký tự
export function bqState() {
  const now = Math.max(Date.now(), S ? S.tm : 0);
  const left = S ? Math.ceil((S.t0 + BQ.NGAY * DAY - now) / DAY) : BQ.NGAY;
  return { ok: ok === true, left: Math.max(0, left), het: ok === false && left <= 0, may: S ? S.may.slice(0, 4) + '-' + S.may.slice(4) : '' };
}
export const bqLocked = () => bqState().het;

export async function bqActivate(ma) {
  if (!S) load();
  if (!(await check(ma, S.may))) return false;
  S.ma = cleanMa(ma); store.setItem(KEY, JSON.stringify(S)); ok = true; return true;
}
