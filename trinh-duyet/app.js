(() => {
  'use strict';
  const $ = id => document.getElementById(id);

  /* ---------- Lời chào, đồng hồ ---------- */
  function chao() {
    const d = new Date(), h = d.getHours();
    $('loi-chao').textContent = h < 11 ? 'Chào buổi sáng, Nam' : h < 14 ? 'Chào buổi trưa, Nam' : h < 18 ? 'Chào buổi chiều, Nam' : 'Chào buổi tối, Nam';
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
  $('o-tim').addEventListener('submit', e => {
    e.preventDefault();
    const u = lamUrl($('tu-khoa').value);
    if (!u) return;
    if (window.top !== window) { const a = document.createElement('a'); a.href = u; a.target = '_blank'; a.rel = 'noopener'; a.click(); }
    else location.href = u;
  });

  /* ---------- Lối tắt ---------- */
  const KHOA = 'trang-nha.loi-tat.v1';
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
  const NHAC_WEB = [
    ['Zing MP3', 'https://zingmp3.vn'],
    ['SoundCloud', 'https://soundcloud.com'],
    ['NhacCuaTui', 'https://www.nhaccuatui.com'],
    ['YouTube Music', 'https://music.youtube.com'],
    ['Spotify', 'https://open.spotify.com'],
  ];
  const MAU = ['#533AFD', '#F44BCC', '#FF6118', '#0E9F6E', '#2563EB', '#D97706', '#7F7DFC', '#DB2777'];

  let loiTat;
  try { loiTat = JSON.parse(localStorage.getItem(KHOA)) || MAC_DINH; } catch { loiTat = MAC_DINH; }
  const luu = () => localStorage.setItem(KHOA, JSON.stringify(loiTat));
  let dangSua = false, viTriSua = -1;

  function tenMien(u) { try { return new URL(u).hostname; } catch { return ''; } }

  function taoO([ten, url], i, laNut) {
    const li = document.createElement('li');
    const a = document.createElement(laNut ? 'button' : 'a');
    a.className = 'tile';
    if (laNut) { a.type = 'button'; a.dataset.i = i; } else { a.href = url; }
    const ico = document.createElement('span'); ico.className = 'ico';
    const chu = document.createElement('span'); chu.className = 'chu';
    chu.textContent = (ten.trim()[0] || '?').toUpperCase();
    chu.style.background = MAU[[...ten].reduce((s, c) => s + c.charCodeAt(0), 0) % MAU.length];
    const host = tenMien(url);
    if (host) {
      const img = new Image(); img.alt = ''; img.loading = 'lazy'; img.referrerPolicy = 'no-referrer';
      img.src = 'https://www.google.com/s2/favicons?sz=64&domain=' + encodeURIComponent(host);
      img.onload = () => { if (img.naturalWidth > 16) ico.replaceChildren(img); };
    }
    ico.append(chu);
    const nm = document.createElement('span'); nm.className = 'name'; nm.textContent = ten;
    a.append(ico, nm); li.append(a);
    return li;
  }

  function veLoiTat() {
    const ul = $('luoi-loi-tat');
    ul.classList.toggle('editing', dangSua);
    ul.replaceChildren(...loiTat.map((x, i) => taoO(x, i, dangSua)));
    const li = document.createElement('li');
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'tile add'; b.dataset.i = '-1';
    b.innerHTML = '<span class="ico">+</span><span class="name">Thêm</span>';
    li.append(b); ul.append(li);
    $('nut-sua').textContent = dangSua ? 'Xong' : 'Sửa';
  }
  $('luoi-nhac-web').replaceChildren(...NHAC_WEB.map((x, i) => taoO(x, i, false)));

  $('nut-sua').onclick = () => { dangSua = !dangSua; veLoiTat(); };
  $('luoi-loi-tat').addEventListener('click', e => {
    const b = e.target.closest('button.tile'); if (!b) return;
    moHop(+b.dataset.i);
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

  /* ---------- Chặn quảng cáo: chuyển tab ---------- */
  const tabs = [['tab-ios', 'huong-dan-ios'], ['tab-pc', 'huong-dan-pc']];
  tabs.forEach(([t]) => $(t).addEventListener('click', () => {
    tabs.forEach(([t2, p2]) => { const on = t2 === t; $(t2).setAttribute('aria-selected', on); $(p2).hidden = !on; });
  }));
  if (!/iPhone|iPad|Macintosh.*Mobile|Android/.test(navigator.userAgent) && !('ontouchend' in document)) $('tab-pc').click();

  /* ---------- Nhạc của Nam ---------- */
  const audio = $('am-thanh');
  let db, baiHat = [], dangPhat = -1, urlHienTai = null, tron = false, lap = false;

  function moDB() {
    return new Promise((ok, loi) => {
      const r = indexedDB.open('trang-nha-nhac', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('bai', { keyPath: 'id', autoIncrement: true });
      r.onsuccess = () => ok(r.result); r.onerror = () => loi(r.error);
    });
  }
  const kho = mode => db.transaction('bai', mode).objectStore('bai');
  const cho = r => new Promise((ok, loi) => { r.onsuccess = () => ok(r.result); r.onerror = () => loi(r.error); });

  async function taiDanhSach() {
    const all = await cho(kho('readonly').getAll());
    baiHat = all.map(b => ({ id: b.id, ten: b.ten }));
    veDanhSach();
  }

  function veDanhSach() {
    const ol = $('danh-sach');
    ol.replaceChildren(...baiHat.map((b, i) => {
      const li = document.createElement('li');
      li.className = i === dangPhat ? 'on' : '';
      li.dataset.i = i;
      const t = document.createElement('span'); t.className = 't'; t.textContent = b.ten;
      const x = document.createElement('button'); x.className = 'del'; x.type = 'button'; x.textContent = '×';
      x.setAttribute('aria-label', 'Xoá ' + b.ten);
      li.append(t, x); return li;
    }));
    $('chua-co-nhac').hidden = baiHat.length > 0;
    $('may-phat').hidden = baiHat.length === 0;
    if (baiHat.length) $('khoi-nhac').open = true;
  }

  async function phat(i) {
    if (!baiHat.length) return;
    i = (i + baiHat.length) % baiHat.length;
    const b = await cho(kho('readonly').get(baiHat[i].id));
    if (!b) return;
    if (urlHienTai) URL.revokeObjectURL(urlHienTai);
    urlHienTai = URL.createObjectURL(b.file);
    audio.src = urlHienTai;
    dangPhat = i;
    $('ten-bai').textContent = b.ten;
    veDanhSach();
    try { await audio.play(); } catch {}
    if ('mediaSession' in navigator) {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: b.ten, artist: 'Nhạc của Nam', album: 'Trang nhà',
        artwork: [{ src: 'icon-512.png', sizes: '512x512', type: 'image/png' }],
      });
    }
  }
  function baiKe(huong) {
    if (tron && baiHat.length > 1) {
      let j; do { j = Math.floor(Math.random() * baiHat.length); } while (j === dangPhat);
      return phat(j);
    }
    return phat(dangPhat + huong);
  }
  function batTat() {
    if (dangPhat < 0) return phat(0);
    audio.paused ? audio.play() : audio.pause();
  }

  const fmt = s => isFinite(s) ? Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0') : '0:00';
  audio.addEventListener('timeupdate', () => {
    $('thoi-gian').textContent = fmt(audio.currentTime) + ' / ' + fmt(audio.duration);
    if (audio.duration) $('thanh-tua').value = Math.round(audio.currentTime / audio.duration * 1000);
  });
  audio.addEventListener('play', capNhatNut);
  audio.addEventListener('pause', capNhatNut);
  audio.addEventListener('ended', () => lap ? phat(dangPhat) : baiKe(1));
  function capNhatNut() {
    const p = !audio.paused;
    $('may-phat').classList.toggle('playing', p);
    $('nut-phat').setAttribute('aria-label', p ? 'Tạm dừng' : 'Phát');
    $('bieu-tuong-phat').innerHTML = p ? '<path d="M7 4h4v16H7zM14 4h4v16h-4z"/>' : '<path d="M7 4v16l13-8z"/>';
    if ('mediaSession' in navigator) navigator.mediaSession.playbackState = p ? 'playing' : 'paused';
  }
  $('thanh-tua').addEventListener('input', e => { if (audio.duration) audio.currentTime = e.target.value / 1000 * audio.duration; });
  $('nut-phat').onclick = batTat;
  $('nut-truoc').onclick = () => audio.currentTime > 3 ? (audio.currentTime = 0) : baiKe(-1);
  $('nut-sau').onclick = () => baiKe(1);
  $('nut-tron').onclick = e => { tron = !tron; e.currentTarget.setAttribute('aria-pressed', tron); };
  $('nut-lap').onclick = e => { lap = !lap; e.currentTarget.setAttribute('aria-pressed', lap); };

  if ('mediaSession' in navigator) {
    const ms = navigator.mediaSession;
    ms.setActionHandler('play', () => audio.play());
    ms.setActionHandler('pause', () => audio.pause());
    ms.setActionHandler('previoustrack', () => baiKe(-1));
    ms.setActionHandler('nexttrack', () => baiKe(1));
    try { ms.setActionHandler('seekto', d => { audio.currentTime = d.seekTime; }); } catch {}
  }

  $('danh-sach').addEventListener('click', async e => {
    const li = e.target.closest('li'); if (!li) return;
    const i = +li.dataset.i;
    if (e.target.closest('.del')) {
      await cho(kho('readwrite').delete(baiHat[i].id));
      if (i === dangPhat) { audio.pause(); audio.removeAttribute('src'); dangPhat = -1; $('ten-bai').textContent = 'Chưa chọn bài'; }
      else if (i < dangPhat) dangPhat--;
      baiHat.splice(i, 1); veDanhSach();
      return;
    }
    phat(i);
  });

  $('chon-nhac').addEventListener('change', async e => {
    const files = [...e.target.files];
    for (const f of files) {
      const ten = f.name.replace(/\.[^.]+$/, '').replace(/[_]+/g, ' ');
      const id = await cho(kho('readwrite').add({ ten, file: f }));
      baiHat.push({ id, ten });
    }
    e.target.value = '';
    veDanhSach();
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist();
  });

  moDB().then(d => { db = d; return taiDanhSach(); }).catch(() => {
    $('chua-co-nhac').textContent = 'Trình duyệt này không cho lưu nhạc (có thể đang ở chế độ ẩn danh).';
  });

  /* ---------- Mở nhanh, dùng được khi mất mạng ---------- */
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js');
})();
