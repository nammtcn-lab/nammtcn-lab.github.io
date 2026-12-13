# Sinh bộ map ảnh vật liệu cho SADCU (tự sinh, không lấy ảnh của ai): ô lặp liền mạch, kích thước thật.
# Toạ độ: pixel (i, j) ↔ toạ độ mẫu (x = (i+.5)/d, y = Ty - (j+.5)/d), mm. Khớp với PAT trong hatch.js.
import json, math, sys
import numpy as np
from PIL import Image

OUT = sys.argv[1]
rng = np.random.default_rng(13122026)

def pnoise(h, w, sy, sx=None, seed=None):
    """nhiễu mượt tuần hoàn (lặp liền mạch), sigma theo pixel, chuẩn hoá ~[-1,1]"""
    sx = sy if sx is None else sx
    r = np.random.default_rng(seed) if seed is not None else rng
    n = r.standard_normal((h, w))
    fy = np.fft.fftfreq(h)[:, None]; fx = np.fft.fftfreq(w)[None, :]
    g = np.exp(-2 * (math.pi ** 2) * ((fy * sy) ** 2 + (fx * sx) ** 2))
    o = np.real(np.fft.ifft2(np.fft.fft2(n) * g))
    o -= o.mean(); s = np.abs(o).max() or 1
    return o / s

def fbm(h, w, base, oct=4, aniso=1.0):
    o = np.zeros((h, w)); a = 1; t = 0
    for k in range(oct):
        s = base / (2 ** k)
        o += a * pnoise(h, w, max(s / aniso, 0.4), max(s, 0.4)); t += a; a *= 0.5
    return o / t

def save(img, name, q=82):
    im = Image.fromarray(np.clip(img, 0, 255).astype(np.uint8), 'RGB')
    im.save(f'{OUT}/{name}.jpg', quality=q, optimize=True, progressive=True)
    return im.size

def coords(Tx, Ty, d):
    iw, ih = round(Tx * d), round(Ty * d)
    X, Y = np.meshgrid((np.arange(iw) + .5) * Tx / iw, Ty - (np.arange(ih) + .5) * Ty / ih)
    return X, Y, iw, ih

# vân gỗ theo toạ độ trong ván (u dọc ván, v ngang ván), lấy từ trường nhiễu tuần hoàn G
GR = None
def grain_field():
    global GR
    if GR is None:
        h, w = 96, 1024
        GR = 0.6 * pnoise(h, w, 0.7, 40) + 0.4 * pnoise(h, w, 1.5, 120) + 0.25 * pnoise(h, w, 0.5, 6)
    return GR

def grain(u, v, k, scale_mm):
    G = grain_field(); h, w = G.shape
    # mỗi ván lấy một đoạn khác nhau của trường vân
    off_u = (k * 131.7) % w; off_v = (k * 37.3) % h
    iu = ((u / scale_mm * 2.2 + off_u) % w).astype(int)
    iv = ((v / scale_mm * 9.0 + off_v) % h).astype(int)
    return G[iv, iu]

def wood_color(base, tone, g, knot=0):
    b = np.array(base, float)
    c = b[None, None, :] * (1 + 0.10 * tone[..., None]) + 22 * g[..., None] * np.array([1, .9, .8])
    return c

def planks(name, L, W, frac, base, Tx_mul=2, rows=6, d=0.32, spread=0.09, joint=0.55):
    """ván thẳng so le frac·L mỗi hàng. PAT: [[0,0,0,0,W],[90,0,0,-L*frac,W,W,-(n-1)W]]"""
    n = round(1 / frac); rows = max(rows, n) // n * n
    Tx, Ty = Tx_mul * L, rows * W
    X, Y, iw, ih = coords(Tx, Ty, d)
    row = np.floor(Y / W).astype(int)
    sh = (row * L * frac) % L  # đầu ván hàng row ở x ≡ -row·L·frac (mod L)
    xs = X + sh
    col = np.floor(xs / L).astype(int)
    u = xs - col * L; v = Y - row * W
    ncol = Tx_mul
    pid = (row % rows) * 100 + (col % ncol)
    r = np.random.default_rng(7)
    tones = r.uniform(-1, 1, 10000)
    tone = tones[pid] * (spread / 0.1)
    g = grain(u, v, pid, 1.0) * 0.9
    img = wood_color(base, tone, g)
    # bóng nhẹ dọc ván + khe ván
    lw = 1.0 / d * 0.9
    edge = (u < lw) | (v < lw)
    img[edge] *= joint
    img[(v > W - lw * 1.2) & ~edge] *= 0.93
    sz = save(img, name)
    return dict(tw=Tx, th=Ty, px=sz)

def herringbone(name, L, W, base, d=0.34, spread=0.1, joint=0.6):
    """xương cá giống hbLines của hatch.js: ván ngang [ox,ox+L]×[oy,oy+W], ván dọc [ox+L,ox+L+W]×[oy+W−L,oy+W], (ox,oy)=(aW+bL, aW−bL), rồi xoay 45°."""
    s2 = math.sqrt(2)
    na = max(2, round(2 * L / W))
    Tx, Ty = 2 * s2 * L, na * s2 * W  # chu kỳ: dời (√2L,0) là b+1, dời (0,√2W) là a+1
    X, Y, iw, ih = coords(Tx, Ty, d)
    Q0 = (X + Y) / s2; Q1 = (Y - X) / s2  # rotM45
    a0 = np.floor((Q0 + Q1) / (2 * W)).astype(int); b0 = np.floor((Q0 - Q1) / (2 * L)).astype(int)
    pid = np.full(X.shape, -1); U = np.zeros(X.shape); V = np.zeros(X.shape); typ = np.zeros(X.shape, int)
    K = int(math.ceil(L / W)) + 3
    for da in range(-K, K + 1):
        for db in range(-3, 4):
            a = a0 + da; b = b0 + db
            ox = a * W + b * L; oy = a * W - b * L
            m = (pid < 0) & (Q0 >= ox) & (Q0 < ox + L) & (Q1 >= oy) & (Q1 < oy + W)
            key = (a % na) * 10 + (b % 2)
            pid = np.where(m, key * 2, pid); U = np.where(m, Q0 - ox, U); V = np.where(m, Q1 - oy, V)
            m2 = (pid < 0) & (Q0 >= ox + L) & (Q0 < ox + L + W) & (Q1 >= oy + W - L) & (Q1 < oy + W)
            pid = np.where(m2, key * 2 + 1, pid); U = np.where(m2, Q1 - (oy + W - L), U); V = np.where(m2, Q0 - (ox + L), V); typ = np.where(m2, 1, typ)
    assert (pid >= 0).all()
    r = np.random.default_rng(11)
    tones = r.uniform(-1, 1, 1000) * (spread / 0.1)
    g = grain(U, V, pid, 1.0) * 0.9
    img = wood_color(base, tones[pid], g)
    lw = 1.0 / d * 0.9
    edge = (U < lw) | (V < lw)
    img[edge] *= joint
    sz = save(img, name)
    return dict(tw=Tx, th=Ty, px=sz)

def tiles(name, w, h, nx, ny, base, kind='plain', d=None, grout=(0, 0, 0), ga=0.25, gw=3, spread=0.04, frac=0, vs=1.0):
    Tx, Ty = nx * w, ny * h
    d = d or min(0.6, 640 / max(Tx, Ty))
    X, Y, iw, ih = coords(Tx, Ty, d)
    row = np.floor(Y / h).astype(int)
    xs = X + (row * w * frac) % w if frac else X
    col = np.floor(xs / w).astype(int)
    u = xs - col * w; v = Y - row * h
    tid = (row % ny) * 50 + (col % nx)
    r = np.random.default_rng(3)
    tone = r.uniform(-1, 1, 5000)[tid] * spread
    b = np.array(base, float)
    img = b[None, None, :] * (1 + tone[..., None])
    if kind == 'marble':
        t = fbm(ih, iw, 60 * d * 10, 5)
        t2 = fbm(ih, iw, 25 * d * 10, 4, 1)
        ang = r.uniform(0, math.pi, 5000)[tid]
        vv = np.abs(np.sin((u * np.cos(ang) + v * np.sin(ang)) / w * 7 + 5 * t))
        vein = np.clip(1 - vv * 9, 0, 1) ** 1.5 * 0.7 + np.clip(1 - np.abs(np.sin((u - v) / w * 3 + 4 * t2)) * 14, 0, 1) * 0.35
        img = img * (1 - 0.06 * t[..., None]) - vein[..., None] * np.array([46, 46, 48]) * vs
    elif kind == 'stone':
        t = fbm(ih, iw, 30, 4)
        img = img * (1 + 0.06 * t[..., None]) + 10 * pnoise(ih, iw, 1)[..., None]
    elif kind == 'concrete':
        t = fbm(ih, iw, 40, 5)
        img = img * (1 + 0.05 * t[..., None]) + 7 * pnoise(ih, iw, 0.6)[..., None]
    else:
        t = fbm(ih, iw, 50, 3)
        img = img * (1 + 0.025 * t[..., None])
    lw = gw
    gm = (np.minimum(u, w - u) * d < lw / 2) | (np.minimum(v, h - v) * d < lw / 2)
    img[gm] = img[gm] * (1 - ga) + np.array(grout, float) * ga
    sz = save(img, name)
    return dict(tw=Tx, th=Ty, px=sz)

def field(name, T, fn, d=None):
    d = d or 640 / T
    n = round(T * d)
    img = fn(n, d)
    sz = save(img, name)
    return dict(tw=T, th=T, px=sz)

def grass(n, d):
    t = fbm(n, n, 80, 5); f = pnoise(n, n, 0.6); m = pnoise(n, n, 2.5)
    base = np.array([148, 184, 86], float)
    img = base[None, None, :] * (1 + 0.10 * t[..., None]) + np.stack([10 * f, 16 * f, 6 * f], -1) + np.stack([6 * m, 8 * m, -4 * m], -1)
    return img

def gravel(n, d):
    t = fbm(n, n, 60, 4)
    img = np.full((n, n, 3), 156.0) * (1 + 0.04 * t[..., None])
    sp = pnoise(n, n, 0.55)
    img += 26 * sp[..., None]
    # sỏi nhỏ: chấm sáng tối ngẫu nhiên (lặp liền mạch nhờ lấy modulo)
    r = np.random.default_rng(5); Y, X = np.mgrid[0:n, 0:n]
    for _ in range(int(n * n / 90)):
        cx, cy = r.uniform(0, n, 2); rr = r.uniform(1.2, 3.2); c = r.choice([-40, -25, 25, 40, 55])
        x0, x1 = int(cx - rr - 1), int(cx + rr + 2); y0, y1 = int(cy - rr - 1), int(cy + rr + 2)
        ys = np.arange(y0, y1) % n; xs = np.arange(x0, x1) % n
        dy = (np.arange(y0, y1) - cy)[:, None]; dx = (np.arange(x0, x1) - cx)[None, :]
        m = (dx * dx + dy * dy) <= rr * rr
        sub = img[np.ix_(ys, xs)]; sub[m] += c; img[np.ix_(ys, xs)] = sub
    return img

def concrete(n, d):
    t = fbm(n, n, 120, 5); s = pnoise(n, n, 0.6)
    img = np.array([196, 195, 191], float)[None, None, :] * (1 + 0.06 * t[..., None]) + 8 * s[..., None]
    r = np.random.default_rng(9)
    for _ in range(int(n * n / 400)):
        x, y = r.integers(0, n, 2); img[y, x] -= r.uniform(15, 35)
    return img

def carpet(n, d):
    t = fbm(n, n, 60, 4); s = pnoise(n, n, 0.5); s2 = pnoise(n, n, 0.5, 3)
    base = np.array([132, 134, 140], float)
    return base[None, None, :] * (1 + 0.05 * t[..., None]) + 16 * s[..., None] + 8 * s2[..., None]

def terrazzo(n, d):
    t = fbm(n, n, 80, 4)
    img = np.array([232, 228, 220], float)[None, None, :] * (1 + 0.02 * t[..., None])
    r = np.random.default_rng(21); Y, X = np.mgrid[0:n, 0:n]
    cols = [(120, 120, 120), (180, 170, 160), (90, 90, 95), (200, 160, 130), (150, 160, 150), (60, 60, 60)]
    for _ in range(int(n * n / 260)):
        cx, cy = r.uniform(0, n, 2); rr = r.uniform(1.5, 6) * d / 0.64; c = np.array(cols[r.integers(len(cols))], float)
        k = r.integers(4, 7); ang = r.uniform(0, 2 * math.pi, k); ang.sort(); rad = rr * r.uniform(0.6, 1.2, k)
        x0, x1 = int(cx - rr * 1.3 - 1), int(cx + rr * 1.3 + 2); y0, y1 = int(cy - rr * 1.3 - 1), int(cy + rr * 1.3 + 2)
        ys = np.arange(y0, y1) % n; xs = np.arange(x0, x1) % n
        dy = (np.arange(y0, y1) - cy)[:, None]; dx = (np.arange(x0, x1) - cx)[None, :]
        a = np.arctan2(dy, dx) % (2 * math.pi); dd = np.hypot(dx, dy)
        lim = np.interp(a, np.r_[ang, ang[0] + 2 * math.pi], np.r_[rad, rad[0]])
        m = dd <= lim
        sub = img[np.ix_(ys, xs)]; sub[m] = c; img[np.ix_(ys, xs)] = sub
    return img

M = {}
M['GO_SOI'] = planks('go-soi', 1200, 150, 1 / 3, (198, 164, 124))
M['GO_XAM'] = planks('go-xam', 1500, 180, 1 / 3, (176, 160, 144), spread=0.08)
M['GO_OC_CHO'] = planks('go-oc-cho', 1200, 190, 1 / 3, (124, 86, 58), spread=0.12)
M['GO_DEN'] = planks('go-den', 1800, 140, 1 / 3, (86, 82, 76), spread=0.14, joint=0.75, Tx_mul=2, rows=9)
M['XC_604'] = herringbone('xc-604x94', 604, 94, (180, 164, 148))
M['XC_600'] = herringbone('xc-600x115', 600, 115, (196, 154, 104))
M['XC_753'] = herringbone('xc-753x116', 753, 116, (122, 88, 62))
M['GACH_KEM_600'] = tiles('gach-kem-600', 600, 600, 3, 3, (230, 223, 206), grout=(200, 192, 176), ga=0.6)
M['GACH_KEM_800'] = tiles('gach-kem-800', 800, 800, 3, 3, (232, 226, 212), grout=(205, 198, 184), ga=0.6)
M['DA_XAM_600'] = tiles('da-xam-600', 600, 600, 3, 3, (168, 168, 168), kind='marble', grout=(130, 130, 130), ga=0.5, spread=0.03, vs=0.45)
M['MARBLE_1200X600'] = tiles('marble-1200x600', 1200, 600, 2, 4, (238, 236, 232), kind='marble', grout=(200, 198, 194), ga=0.5, spread=0.015)
M['GACH_BT_1200X600'] = tiles('gach-bt-1200x600', 1200, 600, 2, 4, (184, 182, 176), kind='concrete', grout=(150, 148, 144), ga=0.5, spread=0.05, frac=0.5)
M['TAM_BT_3000X1000'] = tiles('tam-bt-3000x1000', 3000, 1000, 1, 3, (204, 203, 199), kind='concrete', grout=(120, 120, 118), ga=0.45, spread=0.05, gw=2)
M['CO'] = field('co', 2000, grass)
M['SOI'] = field('soi', 1200, gravel)
M['BE_TONG'] = field('be-tong', 2400, concrete)
M['THAM'] = field('tham', 1000, carpet)
M['TERRAZZO'] = field('terrazzo', 1000, terrazzo)
print(json.dumps(M, indent=0))
