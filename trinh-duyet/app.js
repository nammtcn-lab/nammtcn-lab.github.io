(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const LOGO = window.LOGO || {};
  const LOGO_NAM = (document.querySelector('link[rel="apple-touch-icon"]') || document.querySelector('link[rel="icon"]')).href;

  /* ---------- Lời chào, đồng hồ ---------- */
  function chao() {
    const d = new Date(), h = d.getHours();
    const buoi = h < 11 ? 'sáng' : h < 14 ? 'trưa' : h < 18 ? 'chiều' : 'tối';
    $('loi-chao').textContent = 'Chào buổi ' + buoi + ', Nam';
    $('dong-ho').textContent = d.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', hour12: false });
  }
  chao(); setInterval(chao, 20000);

  /* ---------- Tìm kiếm ---------- */
  function lamUrl(s) {
    s = s.trim();
    if (!s) return '';
    if (/^https?:\/\//i.test(s)) return s;
    if (!/\s/.test(s) && /^[\w-]+(\.[\w-]+)+(:\d+)?(\/.*)?$/.test(s)) return 'https://' + s;
    return 'https://www.google.com/search?q=' + encodeURIComponent(s);
  }
  function mo(u) {
    if (window.top !== window) { const a = document.createElement('a'); a.href = u; a.target = '_blank'; a.rel = 'noopener'; a.click(); }
    else location.href = u;
  }
  $('o-tim').addEventListener('submit', e => {
    e.preventDefault();
    const u = lamUrl($('tu-khoa').value);
    if (u) mo(u);
  });

  /* ---------- Lối tắt ---------- */
  const KHOA = 'trang-nha.loi-tat.v2';
  const MAC_DINH = [
    ['Facebook', 'https://www.facebook.com'],
    ['Zalo', 'https://chat.zalo.me'],
    ['YouTube', 'https://m.youtube.com'],
    ['Gmail', 'https://mail.google.com'],
    ['Drive', 'https://drive.google.com'],
    ['Pinterest', 'https://www.pinterest.com'],
    ['Canva', 'https://www.canva.com'],
    ['Claude', 'https://claude.ai'],
    ['Bản đồ', 'https://maps.google.com'],
    ['Học nghề NT', 'https://www.hocnghenoithat.vn'],
  ];
  const NHAC = [
    ['Zing MP3', 'https://zingmp3.vn'],
    ['SoundCloud', 'https://soundcloud.com'],
    ['NhacCuaTui', 'https://www.nhaccuatui.com'],
    ['YT Music', 'https://music.youtube.com'],
    ['Spotify', 'https://open.spotify.com'],
  ];
  const MAU = ['#533AFD', '#F44BCC', '#FF6118', '#0E9F6E', '#2563EB', '#D97706', '#7F7DFC', '#DB2777'];

  let loiTat;
  try { loiTat = JSON.parse(localStorage.getItem(KHOA)) || MAC_DINH; } catch { loiTat = MAC_DINH; }
  const luu = () => { try { localStorage.setItem(KHOA, JSON.stringify(loiTat)); } catch {} };
  let dangSua = false, viTriSua = -1;

  function tenMien(u) { try { return new URL(u).hostname.replace(/^(www|m|open|chat)\./, ''); } catch { return ''; } }
  function timLogo(host) {
    if (LOGO[host]) return LOGO[host];
    const k = Object.keys(LOGO).find(d => host.endsWith('.' + d));
    return k && !LOGO[k].chiDung ? LOGO[k] : null;
  }

  function veIcon(ten, url) {
    const ico = document.createElement('span'); ico.className = 'ico';
    const host = tenMien(url);
    const lg = timLogo(host);
    if (lg) {
      ico.style.background = lg.bg;
      if (lg.img) { const im = new Image(); im.alt = ''; im.src = LOGO_NAM; im.className = 'full'; ico.append(im); }
      else ico.innerHTML = lg.svg;
      return ico;
    }
    // Trang Nam tự thêm: thử favicon, không có thì hiện chữ cái đầu
    const chu = document.createElement('span'); chu.className = 'chu';
    chu.textContent = (ten.trim()[0] || '?').toUpperCase();
    chu.style.background = MAU[[...ten].reduce((s, c) => s + c.charCodeAt(0), 0) % MAU.length];
    ico.append(chu);
    if (host) {
      const img = new Image(); img.alt = ''; img.referrerPolicy = 'no-referrer';
      img.src = 'https://www.google.com/s2/favicons?sz=128&domain=' + encodeURIComponent(host);
      img.onload = () => { if (img.naturalWidth > 16) { ico.style.background = '#fff'; ico.replaceChildren(img); } };
    }
    return ico;
  }

  function taoO([ten, url], i, laNut) {
    const li = document.createElement('li');
    const a = document.createElement(laNut ? 'button' : 'a');
    a.className = 'tile';
    if (laNut) { a.type = 'button'; a.dataset.i = i; } else { a.href = url; }
    const nm = document.createElement('span'); nm.className = 'name'; nm.textContent = ten;
    a.append(veIcon(ten, url), nm); li.append(a);
    return li;
  }

  function veLoiTat() {
    const ul = $('luoi-loi-tat');
    ul.classList.toggle('editing', dangSua);
    ul.replaceChildren(...loiTat.map((x, i) => taoO(x, i, dangSua)));
    if (dangSua) {
      const li = document.createElement('li');
      li.innerHTML = '<button type="button" class="tile add" data-i="-1"><span class="ico">+</span><span class="name">Thêm</span></button>';
      ul.append(li);
    }
    $('nut-sua').textContent = dangSua ? 'Xong' : 'Sửa';
  }
  $('luoi-nhac-web').replaceChildren(...NHAC.map((x, i) => taoO(x, i, false)));

  $('nut-sua').onclick = () => { dangSua = !dangSua; veLoiTat(); };
  $('luoi-loi-tat').addEventListener('click', e => {
    const b = e.target.closest('button.tile'); if (b) moHop(+b.dataset.i);
  });

  const hop = $('hop-loi-tat');
  function moHop(i) {
    viTriSua = i;
    const sua = i >= 0;
    $('tieu-de-hop').textContent = sua ? 'Sửa lối tắt' : 'Thêm lối tắt';
    $('ten-loi-tat').value = sua ? loiTat[i][0] : '';
    $('url-loi-tat').value = sua ? loiTat[i][1].replace(/^https:\/\//, '') : '';
    $('nut-xoa').hidden = !sua;
    hop.showModal();
    setTimeout(() => $('ten-loi-tat').focus(), 50);
  }
  $('nut-huy').onclick = () => hop.close();
  $('nut-xoa').onclick = () => { loiTat.splice(viTriSua, 1); luu(); veLoiTat(); hop.close(); };
  $('form-loi-tat').addEventListener('submit', e => {
    e.preventDefault();
    const ten = $('ten-loi-tat').value.trim();
    let url = $('url-loi-tat').value.trim();
    if (!ten || !url) return;
    if (!/^https?:\/\//i.test(url)) url = 'https://' + url;
    if (viTriSua >= 0) loiTat[viTriSua] = [ten, url]; else loiTat.push([ten, url]);
    luu(); veLoiTat(); hop.close();
  });
  veLoiTat();

  /* ---------- Đã gắn ra màn hình chính thì ẩn hướng dẫn ---------- */
  if (navigator.standalone || matchMedia('(display-mode: standalone)').matches) $('the-cai').hidden = true;

  /* ---------- Mở nhanh, dùng được khi mất mạng ---------- */
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js');
})();
