(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const LOGO = window.LOGO || {}, GLYPH = window.GLYPH || {};
  const ANH = window.ANH || {}; // bản xem thử nhúng sẵn ảnh, bản thật dùng đường dẫn
  const anh = p => ANH[p] || p;
  const SOTAY = 'https://sotay.hocnghenoithat.vn';

  /* ---------- Lời chào, đồng hồ ---------- */
  function chao() {
    const d = new Date(), h = d.getHours();
    const buoi = h < 11 ? 'sáng' : h < 14 ? 'trưa' : h < 18 ? 'chiều' : 'tối';
    $('loi-chao').textContent = 'Chào buổi ' + buoi + ', Nam';
    $('dong-ho').textContent = d.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', hour12: false });
  }
  chao(); setInterval(chao, 20000);

  /* ---------- Mở link, chép chữ, báo nhỏ ---------- */
  // Luôn mở sang tab mới (trên iPhone là mở bằng Safari), bàn làm việc vẫn nằm nguyên để quay lại
  function mo(u) { const a = document.createElement('a'); a.href = u; a.target = '_blank'; a.rel = 'noopener'; a.click(); }
  let hen;
  function bao(t) { const b = $('bao'); b.textContent = t; b.classList.add('on'); clearTimeout(hen); hen = setTimeout(() => b.classList.remove('on'), 1800); }
  async function chep(t) {
    try { await navigator.clipboard.writeText(t); }
    catch {
      const x = document.createElement('textarea'); x.value = t; x.setAttribute('readonly', ''); x.style.position = 'fixed'; x.style.opacity = '0';
      document.body.append(x); x.select(); x.setSelectionRange(0, t.length);
      try { document.execCommand('copy'); } catch {} x.remove();
    }
    bao('Đã chép, dán vào Zalo là gửi được');
  }

  /* ---------- Tìm kiếm ---------- */
  function lamUrl(s) {
    s = s.trim();
    if (!s) return '';
    if (/^https?:\/\//i.test(s)) return s;
    if (!/\s/.test(s) && /^[\w-]+(\.[\w-]+)+(:\d+)?(\/.*)?$/.test(s)) return 'https://' + s;
    return 'https://www.google.com/search?q=' + encodeURIComponent(s);
  }
  $('o-tim').addEventListener('submit', e => { e.preventDefault(); const u = lamUrl($('tu-khoa').value); if (u) mo(u); });

  /* ---------- Các nhóm nút ---------- */
  // g: biểu tượng nét, c: màu nền, img: ảnh biểu tượng. u rỗng = ô chờ Nam dán link.
  const MAC_DINH = [
    { id: 'ban-hang', ten: 'Bán hàng', o: [
      { t: 'Doanh thu', u: SOTAY + '/quan-tri', g: 'chart', c: '#533AFD' },
      { t: 'Đơn cần gửi', u: SOTAY + '/quan-tri#don', g: 'box', c: '#FF6118' },
      { t: 'Mã đại lý', u: SOTAY + '/quan-tri#ma', g: 'tag', c: '#F44BCC' },
      { t: 'Cấp tài khoản', u: SOTAY + '/quan-tri#nguoi-doc', g: 'key', c: '#0E9F6E' },
      { t: 'Rút hoa hồng', u: SOTAY + '/quan-tri#rut', g: 'wallet', c: '#D97706' },
      { t: 'Trang đại lý', u: SOTAY + '/chiet-khau', g: 'users', c: '#2563EB' },
      { t: 'Trang mua', u: SOTAY + '/mua', g: 'cart', c: '#7F7DFC' },
    ] },
    { id: 'viec', ten: 'Việc đang làm', o: [
      // Mỗi nút mở thẳng vào dự án tương ứng trên Claude
      { t: 'Namboard', u: 'https://claude.ai/code/project/chan_01U9gYJqjHFsgDgLDL1TBATB', g: 'note', c: '#533AFD' },
      { t: 'Sổ tay online', u: '', g: 'book', c: '#B42854' },
      { t: 'Sách sửa nhà', u: '', g: 'note', c: '#D97706' },
      { t: 'EasyPlan', u: '', img: '../ve-hien-trang/app/icon-192.png' },
      { t: 'Auto cabinet', u: '', g: 'box', c: '#0E9F6E' },
      { t: 'Auto cabinet SU', u: '', g: 'box', c: '#2563EB' },
      { t: 'Cabinet 3D export', u: '', g: 'box', c: '#7F7DFC' },
      { t: 'archlib.vn', u: '', g: 'folder', c: '#061B31' },
      { t: 'Đọc lưu tin FB', u: '', g: 'link', c: '#0866FF' },
      { t: 'Đăng ký KD', u: '', g: 'note', c: '#64748D' },
    ] },
    { id: 'cong-cu', ten: 'Công cụ', o: [
      { t: 'Claude', u: 'https://claude.ai' },
      { t: 'GitHub', u: 'https://github.com/nammtcn-lab' },
      { t: 'Vercel', u: 'https://vercel.com/dashboard' },
      { t: 'Supabase', u: 'https://supabase.com/dashboard' },
      { t: 'Drive', u: 'https://drive.google.com' },
      { t: 'Canva', u: 'https://www.canva.com' },
      { t: 'Pinterest', u: 'https://www.pinterest.com' },
    ] },
  ];
  const TRA_LOI_MAC_DINH = [
    { t: 'Đọc và nghe thử sách', u: SOTAY + '/doc-thu', m: 'Anh em đọc và nghe thử Sổ tay thiết kế thi công nội thất ở đây nhé:' },
    { t: 'Học thử khoá học', u: 'https://hoc.hocnghenoithat.vn/', m: 'Anh em vào học thử miễn phí ở đây nhé:' },
    { t: 'Giới thiệu sách', u: 'https://www.hocnghenoithat.vn/sach/', m: 'Thông tin cuốn Sổ tay thiết kế thi công nội thất, anh em xem ở đây:' },
    { t: 'Các khoá học', u: 'https://www.hocnghenoithat.vn/khoa-hoc/', m: 'Các khoá học của Nam, anh em xem chi tiết ở đây:' },
    { t: 'Tài liệu', u: '', m: 'Tài liệu anh em tải ở đây nhé:' },
  ];
  const SAN_PHAM = [
    ['SOTAY-IN', 'Sổ tay · sách in'], ['SOTAY-EBOOK', 'Sổ tay · bản đọc online'],
    ['KH-DO-GO', 'Khoá Thiết kế đồ gỗ công nghiệp'], ['KH-CHUNG-CU', 'Khoá Nội thất căn hộ chung cư'],
    ['KH-DU-TOAN', 'Khoá Dự toán thi công nội thất'], ['KH-SALE', 'Khoá Tư vấn thiết kế cho sale'],
    ['KH-SKETCHUP', 'Khoá SketchUp cơ bản'],
    ['CB-DO-GO-CHUNG-CU', 'Combo Đồ gỗ + Chung cư'], ['CB-SU-DO-GO', 'Combo SketchUp + Đồ gỗ'],
    ['CB-SU-CHUNG-CU', 'Combo SketchUp + Chung cư'], ['CB-SU-DU-TOAN', 'Combo SketchUp + Dự toán'], ['CB-SU-SALE', 'Combo SketchUp + Sale'],
  ];

  const K_NHOM = 'ban-lam-viec.nhom.v3', K_TL = 'ban-lam-viec.tra-loi.v1', K_MA = 'ban-lam-viec.ma.v1', K_SP = 'ban-lam-viec.sp.v1';
  const doc = (k, md) => { try { return JSON.parse(localStorage.getItem(k)) || md; } catch { return md; } };
  const ghi = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };
  const sao = x => JSON.parse(JSON.stringify(x));
  let nhom = doc(K_NHOM, sao(MAC_DINH)).filter(g => g.id !== 'nhac'), traLoi = doc(K_TL, sao(TRA_LOI_MAC_DINH));
  let dangSua = false;

  function tenMien(u) { try { return new URL(u).hostname.replace(/^(www|m|open|chat)\./, ''); } catch { return ''; } }
  function timLogo(host) {
    if (LOGO[host]) return LOGO[host];
    const k = Object.keys(LOGO).find(d => host.endsWith('.' + d));
    return k ? LOGO[k] : null;
  }
  const MAU = ['#533AFD', '#F44BCC', '#FF6118', '#0E9F6E', '#2563EB', '#D97706', '#7F7DFC', '#DB2777'];

  function veIcon(x) {
    const ico = document.createElement('span'); ico.className = 'ico';
    if (x.img) { const im = new Image(); im.alt = ''; im.src = anh(x.img); im.className = 'full'; ico.append(im); return ico; }
    if (x.g && GLYPH[x.g]) {
      ico.style.background = x.c || '#533AFD';
      ico.innerHTML = '<svg class="glyph" viewBox="0 0 24 24">' + GLYPH[x.g] + '</svg>';
      return ico;
    }
    const host = tenMien(x.u);
    const lg = host && timLogo(host);
    if (lg) {
      ico.style.background = lg.bg;
      if (lg.img) { const im = new Image(); im.alt = ''; im.src = anh('icon-180.png'); im.className = 'full'; ico.append(im); }
      else ico.innerHTML = lg.svg;
      return ico;
    }
    const chu = document.createElement('span'); chu.className = 'chu';
    chu.textContent = (x.t.trim()[0] || '?').toUpperCase();
    chu.style.background = x.c || MAU[[...x.t].reduce((s, c) => s + c.charCodeAt(0), 0) % MAU.length];
    ico.append(chu);
    if (host) {
      const img = new Image(); img.alt = ''; img.referrerPolicy = 'no-referrer';
      img.src = 'https://www.google.com/s2/favicons?sz=128&domain=' + encodeURIComponent(host);
      img.onload = () => { if (img.naturalWidth > 16) { ico.style.background = '#fff'; ico.replaceChildren(img); } };
    }
    return ico;
  }

  function veNhom() {
    const wrap = $('cac-nhom');
    wrap.replaceChildren(...nhom.map((g, gi) => {
      const sec = document.createElement('section'); sec.className = 'card'; sec.id = 'nhom-' + g.id; sec.setAttribute('aria-label', g.ten);
      const h = document.createElement('h2'); h.className = 'g-title'; h.textContent = g.ten;
      const ul = document.createElement('ul'); ul.className = 'grid' + (dangSua ? ' editing' : '');
      g.o.forEach((x, i) => {
        const li = document.createElement('li');
        const cho = !x.u;
        const el = document.createElement(dangSua || cho ? 'button' : 'a');
        el.className = 'tile' + (cho ? ' cho' : '');
        if (el.tagName === 'A') { el.href = x.u; el.target = '_blank'; el.rel = 'noopener'; } else { el.type = 'button'; el.dataset.g = gi; el.dataset.i = i; }
        const nm = document.createElement('span'); nm.className = 'name'; nm.textContent = x.t;
        el.append(veIcon(x), nm); li.append(el); ul.append(li);
      });
      {
        const li = document.createElement('li');
        li.innerHTML = `<button type="button" class="tile add" data-g="${gi}" data-i="-1"><span class="ico">+</span><span class="name">Thêm</span></button>`;
        ul.append(li);
      }
      sec.append(h, ul);
      return sec;
    }));
  }
  $('cac-nhom').addEventListener('click', e => {
    const b = e.target.closest('button.tile'); if (!b) return;
    moHop('nut', +b.dataset.g, +b.dataset.i);
  });

  /* ---------- Gửi nhanh: link chiết khấu ---------- */
  // Danh sách đại lý lưu trên máy. Muốn mọi máy giống nhau thì thêm vào DAI_LY_MAC_DINH.
  const DAI_LY_MAC_DINH = [{ ten: 'Vũ Hiền', ma: 'VUHIENHAU' }, { ten: '', ma: 'TAICAD' }, { ten: '', ma: 'KHANHDANG' }, { ten: '', ma: 'HUY35' }, { ten: '', ma: 'AICOMPLEX' }, { ten: '', ma: 'LZSTUDIO' }, { ten: '', ma: 'HOANGDONG' }, { ten: '', ma: 'DIEULINH' }, { ten: '', ma: 'D95' }, { ten: '', ma: 'MAISONLEE' }, { ten: '', ma: 'MINHLAM' }];
  const K_DL = 'ban-lam-viec.dai-ly.v1';
  let daiLy = doc(K_DL, []);
  // Luôn có đủ các mã gắn sẵn, kể cả trên máy đã lưu danh sách cũ
  DAI_LY_MAC_DINH.forEach(d => { if (!daiLy.some(x => x.ma === d.ma)) daiLy.push({ ...d }); });
  const sel = $('chon-sp'), selDL = $('ma-dl');
  sel.replaceChildren(...SAN_PHAM.map(([m, t]) => new Option(t, m)));
  sel.value = doc(K_SP, 'SOTAY-IN');
  // Giá riêng 50.000 đ cho người đã mua sách in: là một sản phẩm riêng trên trang mua, không phải mã giảm giá.
  const GIA_50K = '__50k', SP_50K = 'SOTAY-EBOOK-50K', SP_ONLINE = 'SOTAY-EBOOK';
  function veDaiLy(chon) {
    selDL.replaceChildren(
      new Option('Không gắn mã', ''),
      new Option('Đã mua sách in · 50.000 đ', GIA_50K),
      ...daiLy.map(d => new Option((d.ten ? d.ten + ' · ' : '') + d.ma, d.ma)),
      new Option('+ Thêm đại lý…', '__them'),
      ...(daiLy.length ? [new Option('− Xoá đại lý đang chọn', '__xoa')] : []),
    );
    selDL.value = chon === GIA_50K || daiLy.some(d => d.ma === chon) ? chon : '';
  }
  veDaiLy(doc(K_MA, 'VUHIENHAU'));
  if (selDL.value === GIA_50K) sel.value = SP_ONLINE;
  let maTruoc = selDL.value;
  const maDL = () => selDL.value.startsWith('__') ? '' : selDL.value;
  function linkDL() {
    if (selDL.value === GIA_50K) return SOTAY + '/mua?sp=' + SP_50K;
    const ma = maDL();
    return SOTAY + '/mua?sp=' + encodeURIComponent(sel.value) + (ma ? '&ma=' + encodeURIComponent(ma) : '');
  }
  function tinDL() {
    if (selDL.value === GIA_50K) return 'Sổ tay · bản đọc online, giá riêng 50.000 đ cho anh em đã mua sách in. Anh em mua ở đây nhé:\n' + linkDL();
    const ma = maDL();
    const ten = sel.options[sel.selectedIndex].text;
    return ten + (ma ? '. Anh em mua qua link này là đã gắn sẵn mã giảm giá ' + ma + ':' : '. Anh em mua ở đây nhé:') + '\n' + linkDL();
  }
  function capNhatDL() { $('link-ra').textContent = linkDL().replace(/^https:\/\//, ''); ghi(K_MA, selDL.value === GIA_50K ? GIA_50K : maDL()); ghi(K_SP, sel.value); }
  sel.addEventListener('change', () => {
    // Giá 50.000 đ chỉ có ở bản đọc online, đổi sang sản phẩm khác thì bỏ
    if (selDL.value === GIA_50K && sel.value !== SP_ONLINE) { selDL.value = ''; maTruoc = ''; }
    capNhatDL();
  });
  selDL.addEventListener('change', () => {
    const v = selDL.value;
    if (v === '__them') { selDL.value = maTruoc; $('ten-dl').value = ''; $('ma-moi').value = ''; $('hop-dl').showModal(); setTimeout(() => $('ten-dl').focus(), 50); return; }
    if (v === '__xoa') {
      const d = daiLy.find(x => x.ma === maTruoc);
      selDL.value = maTruoc;
      if (!d) return bao('Chọn một đại lý trước rồi mới xoá');
      if (!confirmXoa(d)) return;
      daiLy = daiLy.filter(x => x !== d); ghi(K_DL, daiLy); veDaiLy(''); maTruoc = ''; capNhatDL(); bao('Đã xoá ' + d.ma);
      return;
    }
    if (v === GIA_50K) sel.value = SP_ONLINE;
    maTruoc = v; capNhatDL();
  });
  // Xoá cần bấm hai lần trong 4 giây (không dùng hộp xác nhận của trình duyệt)
  let lanXoa = { ma: '', luc: 0 };
  function confirmXoa(d) {
    if (lanXoa.ma === d.ma && Date.now() - lanXoa.luc < 4000) return true;
    lanXoa = { ma: d.ma, luc: Date.now() }; bao('Chọn “Xoá” lần nữa để xoá ' + d.ma); return false;
  }
  $('huy-dl').onclick = () => $('hop-dl').close();
  $('form-dl').addEventListener('submit', e => {
    e.preventDefault();
    const ma = $('ma-moi').value.trim().toUpperCase().replace(/\s+/g, '');
    if (!ma) return;
    const ten = $('ten-dl').value.trim();
    const cu = daiLy.find(x => x.ma === ma);
    if (cu) cu.ten = ten || cu.ten; else daiLy.push({ ten, ma });
    ghi(K_DL, daiLy); veDaiLy(ma); maTruoc = ma; capNhatDL(); $('hop-dl').close();
  });
  $('chep-tin').onclick = e => { chep(tinDL()); daChep(e.currentTarget); };
  capNhatDL();

  /* ---------- Gửi nhanh: câu trả lời có sẵn ---------- */
  const ICON_CHEP = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1"/></svg>';
  const ICON_SUA = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16v4Z"/><path d="m13.5 6.5 4 4"/></svg>';
  const ICON_XONG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7"/></svg>';
  // Bấm chép: nút tím, hiện dấu tích một lúc rồi trở lại
  function daChep(btn) {
    btn.classList.add('on'); const cu = btn.innerHTML; btn.innerHTML = ICON_XONG;
    clearTimeout(btn._h); btn._h = setTimeout(() => { btn.classList.remove('on'); btn.innerHTML = cu; }, 2500);
  }
  function veTraLoi() {
    const ul = $('tra-loi');
    ul.replaceChildren(...traLoi.map((r, i) => {
      const li = document.createElement('li'); li.className = 'reply' + (r.u ? '' : ' cho');
      const txt = document.createElement('div'); txt.className = 'r-txt';
      const b = document.createElement('b'); b.textContent = r.t; txt.append(b);
      if (!r.u) { const p = document.createElement('span'); p.textContent = 'Chưa có link, bấm để dán'; txt.append(p); }
      const sua = dangSua || !r.u;
      const btn = document.createElement('button'); btn.type = 'button'; btn.className = 'cp'; btn.dataset.i = i;
      btn.setAttribute('aria-label', (sua ? 'Sửa ' : 'Chép ') + r.t);
      btn.innerHTML = sua ? ICON_SUA : ICON_CHEP;
      li.append(txt, btn); return li;
    }));
    if (dangSua) {
      const li = document.createElement('li'); li.className = 'reply add';
      li.innerHTML = '<button type="button" class="btn ghost sm" data-i="-1">+ Thêm câu trả lời</button>';
      ul.append(li);
    }
  }
  $('tra-loi').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    const i = +b.dataset.i, r = traLoi[i];
    if (dangSua || i < 0 || !r.u) return moHop('tl', 0, i);
    chep((r.m ? r.m + '\n' : '') + r.u); daChep(b);
  });

  /* ---------- Hộp sửa ---------- */
  const hop = $('hop-loi-tat');
  let dang = null; // { loai, g, i }
  function moHop(loai, g, i) {
    dang = { loai, g, i };
    const x = loai === 'nut' ? (i >= 0 ? nhom[g].o[i] : null) : (i >= 0 ? traLoi[i] : null);
    $('tieu-de-hop').textContent = (x ? 'Sửa ' : 'Thêm ') + (loai === 'nut' ? 'nút' : 'câu trả lời');
    $('ten-loi-tat').value = x ? x.t : '';
    $('url-loi-tat').value = x && x.u ? x.u.replace(/^https:\/\//, '') : '';
    $('o-noi-dung').hidden = loai !== 'tl';
    $('noi-dung').value = x && x.m ? x.m : '';
    $('nut-xoa').hidden = !x;
    hop.showModal();
    setTimeout(() => (x ? $('url-loi-tat') : $('ten-loi-tat')).focus(), 50);
  }
  function luuHet() { ghi(K_NHOM, nhom); ghi(K_TL, traLoi); veNhom(); veTraLoi(); }
  $('nut-huy').onclick = () => hop.close();
  $('nut-xoa').onclick = () => {
    if (dang.loai === 'nut') nhom[dang.g].o.splice(dang.i, 1); else traLoi.splice(dang.i, 1);
    luuHet(); hop.close();
  };
  $('form-loi-tat').addEventListener('submit', e => {
    e.preventDefault();
    const t = $('ten-loi-tat').value.trim();
    let u = $('url-loi-tat').value.trim();
    if (!t) return;
    if (u && !/^https?:\/\//i.test(u)) u = 'https://' + u;
    if (dang.loai === 'nut') {
      const cu = dang.i >= 0 ? nhom[dang.g].o[dang.i] : {};
      const moi = { ...cu, t, u };
      if (dang.i >= 0) nhom[dang.g].o[dang.i] = moi; else nhom[dang.g].o.push(moi);
    } else {
      const moi = { t, u, m: $('noi-dung').value.trim() };
      if (dang.i >= 0) traLoi[dang.i] = moi; else traLoi.push(moi);
    }
    luuHet(); hop.close();
  });

  /* ---------- Chế độ sửa ---------- */
  $('nut-sua').onclick = () => {
    dangSua = !dangSua;
    $('nut-sua').textContent = dangSua ? 'Xong' : 'Sửa nút';
    $('nut-mac-dinh').hidden = !dangSua;
    document.body.classList.toggle('dang-sua', dangSua);
    veNhom(); veTraLoi();
  };
  let xacNhan = 0;
  $('nut-mac-dinh').onclick = e => {
    if (Date.now() - xacNhan > 3000) { xacNhan = Date.now(); e.currentTarget.textContent = 'Bấm lần nữa để xoá mọi thay đổi'; return; }
    nhom = sao(MAC_DINH); traLoi = sao(TRA_LOI_MAC_DINH); luuHet();
    e.currentTarget.textContent = 'Về như ban đầu'; bao('Đã về như ban đầu');
  };

  veNhom(); veTraLoi();

  /* ---------- Thanh biểu tượng nổi dưới đáy ---------- */
  const tabs = [...document.querySelectorAll('#thanh-duoi a')];
  function datTab(id) { tabs.forEach(a => a.classList.toggle('on', a.dataset.muc === id)); }
  tabs.forEach(a => a.addEventListener('click', e => {
    e.preventDefault();
    const id = a.dataset.muc, el = document.getElementById(id);
    datTab(id);
    if (id === 'top') window.scrollTo({ top: 0, behavior: 'smooth' });
    else if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }));
  // Mục nào đang nằm giữa màn hình thì sáng biểu tượng đó
  function theoCuon() {
    if (window.scrollY < 60) return datTab('top');
    const giua = window.innerHeight * 0.35;
    let chon = 'top';
    tabs.forEach(a => { const el = document.getElementById(a.dataset.muc); if (el && a.dataset.muc !== 'top' && el.getBoundingClientRect().top <= giua) chon = a.dataset.muc; });
    if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4) {
      const cuoi = tabs[tabs.length - 1].dataset.muc; if (document.getElementById(cuoi)) chon = cuoi;
    }
    datTab(chon);
  }
  addEventListener('scroll', () => requestAnimationFrame(theoCuon), { passive: true });
  theoCuon();

  /* ---------- Đã gắn ra màn hình chính thì ẩn hướng dẫn ---------- */
  if (navigator.standalone || matchMedia('(display-mode: standalone)').matches) $('the-cai').hidden = true;

  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js');
})();
