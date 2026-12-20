/* Sơ đồ tư vấn học nghề: chọn vai -> mảng nghề -> việc cụ thể, xòe ra 3 thẻ.
   Trạng thái nằm trên địa chỉ (#vai=..&muc=..&mang=..&viec=..) để đọc bài xong quay lại đúng chỗ. */
(function(){
  var D = window.LO_TRINH;
  var $ = function(id){ return document.getElementById(id); };
  var S = { vai:'sinh-vien', muc:'', mang:'', viec:'', bang:'' };
  var biet = {};
  try{ (localStorage.getItem('lt-biet') || '').split(',').forEach(function(k){ if(k) biet[k] = 1; }); }catch(e){}

  function esc(s){ return String(s).replace(/[&<>"]/g, function(c){ return { '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;' }[c]; }); }
  function tim(ds, id){ for(var i = 0; i < ds.length; i++) if(ds[i].id === id) return ds[i]; return null; }
  function slug(s){ return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''); }
  function baiCo(ds){ return (ds || []).filter(function(s){ return D.bai[s]; }); }

  function docDiaChi(){
    var p = new URLSearchParams(location.hash.slice(1));
    var v = tim(D.vai, p.get('vai'));
    S.vai = v ? v.id : 'sinh-vien';
    S.muc = (p.get('muc') || '').split(',').filter(Boolean).join(',');
    var m = tim(D.mang, p.get('mang'));
    S.mang = m ? m.id : '';
    S.viec = m && tim(m.viec, p.get('viec')) ? p.get('viec') : '';
    S.bang = /^(hoc|o|buoc)-\d+$/.test(p.get('bang') || '') ? p.get('bang') : '';
  }
  function diaChi(){
    var p = []; ['vai', 'muc', 'mang', 'viec', 'bang'].forEach(function(k){ if(S[k]) p.push(k + '=' + S[k]); });
    return p.join('&');
  }
  function ghi(){ history.replaceState(null, '', '#' + diaChi()); }

  function nut(ten, cls, data){
    return '<button type="button" class="' + cls + '" ' + data + '>' + esc(ten) + '</button>';
  }

  function veThanh(){
    $('lt-vai').innerHTML = D.vai.map(function(v){
      return nut(v.ten, 'lt-p' + (v.id === S.vai ? ' on' : ' mo'), 'data-vai="' + v.id + '" aria-pressed="' + (v.id === S.vai) + '"');
    }).join('');
    $('lt-biet').innerHTML = D.biet.map(function(b){
      return nut((biet[b.id] ? '✓ ' : '') + b.ten, 'lt-p' + (biet[b.id] ? ' co' : ''), 'data-biet="' + b.id + '" aria-pressed="' + !!biet[b.id] + '"');
    }).join('');
  }

  function veLuong(){
    var v = tim(D.vai, S.vai), m = tim(D.mang, S.mang);
    var ds = S.muc ? S.muc.split(',') : [], cuoi = ds[ds.length - 1];
    $('lt-cot0').innerHTML = '<span class="lt-sao" aria-hidden="true">★</span>' +
      '<span class="lt-nut on" id="lt-n0">' + esc(v.ten) + '</span>' +
      '<div class="lt-muc"><span class="lt-tieu">ĐANG Ở MỨC</span><div class="lt-muc-ds">' + v.muc.map(function(t){
        var id = slug(t);
        var co = ds.indexOf(id) >= 0;
        return nut(t, 'lt-p lt-p-nho' + (co ? ' on' : (ds.length ? ' mo' : '')), 'data-muc="' + id + '" ' + (co && id === cuoi ? 'id="lt-nm" ' : '') + 'aria-pressed="' + co + '"');
      }).join('') + '</div></div>';
    $('lt-cot1').innerHTML = '<span class="lt-tieu">MẢNG NGHỀ</span>' + D.mang.map(function(x, i){
      return nut(x.ten, 'lt-nut' + (x.id === S.mang ? ' on' : (S.mang ? ' mo' : ' nhay')), 'data-mang="' + x.id + '" style="--i:' + i + '" ' + (x.id === S.mang ? 'id="lt-n1" ' : '') + 'aria-pressed="' + (x.id === S.mang) + '"');
    }).join('');
    $('lt-cot2').innerHTML = m ? '<span class="lt-tieu">VIỆC CỤ THỂ</span>' + m.viec.map(function(x, i){
      return nut(x.ten, 'lt-nut' + (x.id === S.viec ? ' on' : (S.viec ? ' mo' : ' nhay')), 'data-viec="' + x.id + '" style="--i:' + i + '" ' + (x.id === S.viec ? 'id="lt-n2" ' : '') + 'aria-pressed="' + (x.id === S.viec) + '"');
    }).join('') : '';
    $('lt-cot2').hidden = !m;
  }

  function soBai(n, cot, i){
    return n ? '<button type="button" class="lt-so" data-cot="' + cot + '" data-i="' + i + '" aria-label="Xem ' + n + ' bài viết">' + n + ' bài</button>' : '';
  }

  function veKq(){
    var kq = $('lt-kq');
    var nd = S.mang && S.viec ? D.noidung[S.mang + '/' + S.viec] : null;
    var dau = ['Anh em cần học thêm', 'Anh em làm ở đâu để học', 'Các bước phát triển'];
    if(!nd){
      var loi = S.mang ? 'Anh em chọn một <b class="lt-doi-mau">việc cụ thể</b>' : 'Anh em chọn một <b class="lt-doi-mau">mảng nghề</b>';
      kq.className = 'lt-kq trong';
      kq.innerHTML = '<div class="lt-trong-the"><p class="lt-goi">' + loi + ' <span class="lt-trai">bên trái</span><span class="lt-tren">phía trên</span><small>Đường đi sẽ mở ra ở đây: anh em cần học thêm gì,<br>làm ở đâu để học, và các bước phát triển.</small></p>' +
        '<div class="lt-ten-cot" id="lt-ten-cot">' + dau.map(function(h){ return '<span>' + h + '</span>'; }).join('') + '</div></div>';
      return;
    }
    kq.className = 'lt-kq' + (nd.tam ? ' tam' : '');
    var c1 = nd.hoc.map(function(r, i){
      var n = baiCo(r.bai).length, da = r.biet && biet[r.biet];
      return '<li' + (da ? ' class="da"' : '') + '><span class="lt-dong">' + esc(r.ten) + (da ? ' <i class="lt-da">đã biết</i>' : '') + '<small>' + esc(r.mo) + (n ? '&nbsp;<em>· ' + soBai(n, 'hoc', i) + '</em>' : '') + '</small></span></li>';
    }).join('');
    var c2 = nd.o.map(function(r, i){
      var n = baiCo(r.bai).length;
      return '<li><span class="lt-dong">' + esc(r.ten) + '<small>' + esc(r.mo) + (n ? '&nbsp;<em>· ' + soBai(n, 'o', i) + '</em>' : '') + '</small></span></li>';
    }).join('');
    var c3 = nd.buoc.map(function(r, i){
      var n = baiCo(r.bai).length;
      return '<li class="lt-nac' + (i === 0 ? ' dau' : '') + '"><i>' + (i + 1) + '</i><span class="lt-dong">' + esc(r.ten) + (n ? '<small><em>' + soBai(n, 'buoc', i) + '</em></small>' : '') + '</span></li>';
    }).join('');
    kq.innerHTML = '<section class="lt-the"><h2>' + dau[0] + '</h2><ul>' + c1 + '</ul></section>' +
      '<section class="lt-the"><h2>' + dau[1] + '</h2><ul>' + c2 + '</ul></section>' +
      '<section class="lt-the"><h2>' + dau[2] + '</h2><ul>' + c3 + '</ul></section>';
  }

  function veGiup(){
    var ds = (D.giup[S.mang] || D.giup._);
    $('lt-giup').innerHTML = '<b>hocnghenoithat.vn có thể giúp được anh em những gì?</b><div class="lt-sp">' +
      '<a href="../sach/index.html">Sách Sổ tay thiết kế thi công nội thất nhà ở</a>' +
      ds.map(function(x){ return '<a href="' + x[1] + '">' + esc(x[0]) + '</a>'; }).join('') +
      '<a class="c" href="https://hoc.hocnghenoithat.vn/">Học thử ›</a>' +
      '<a href="../khoa-hoc/index.html">Các khoá học đã phát hành ›</a></div>';
  }

  /* Đường nối nét đứt giữa các nút đã chọn (chỉ khi các cột nằm ngang) */
  function veDay(){
    var svg = $('lt-day'), san = $('lt-san');
    svg.innerHTML = '<defs><marker id="lt-m" viewBox="0 0 10 10" refX="6" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M1 1L8 5L1 9" fill="none" stroke="#533afd" stroke-width="2"/></marker></defs>';
    var tc = $('lt-ten-cot'); if(tc) tc.style.top = '';
    var Z = san.getBoundingClientRect();
    if(getComputedStyle($('lt-luong')).flexDirection !== 'row'){ veDayDoc(svg, Z); return; }
    if(tc){
      var ns = (S.mang ? $('lt-cot2') : $('lt-cot1')).querySelectorAll('.lt-nut'), cuoi = ns[ns.length - 1];
      if(cuoi){ var C = cuoi.getBoundingClientRect(), T = tc.parentNode.getBoundingClientRect(); tc.style.top = (C.top + C.height / 2 - T.top - tc.offsetHeight / 2) + 'px'; }
    }
    function r(el){ return el.getBoundingClientRect(); }
    function noi(a, b){
      var A = r(a), x1 = A.right - Z.left, y1 = A.top + A.height / 2 - Z.top, x2, y2;
      if(b.id === 'lt-kq'){ var K = r(b); x2 = K.left - Z.left - 6; y2 = y1; }
      else { var B = r(b); x2 = B.left - Z.left - 4; y2 = B.top + B.height / 2 - Z.top; }
      var d, mx = x1 + (x2 - x1) / 2;
      if(Math.abs(y2 - y1) < 3) d = 'M' + x1 + ' ' + y1 + ' H' + x2;
      else { var s = y2 > y1 ? 1 : -1, k = Math.min(10, Math.abs(y2 - y1) / 2);
        d = 'M' + x1 + ' ' + y1 + ' H' + (mx - k) + ' Q' + mx + ' ' + y1 + ' ' + mx + ' ' + (y1 + s * k) + ' V' + (y2 - s * k) + ' Q' + mx + ' ' + y2 + ' ' + (mx + k) + ' ' + y2 + ' H' + x2; }
      svg.insertAdjacentHTML('beforeend', '<path d="' + d + '" marker-end="url(#lt-m)"/>');
    }
    if($('lt-n1')){ noi($('lt-n0'), $('lt-n1')); if($('lt-n2')){ noi($('lt-n1'), $('lt-n2')); noi($('lt-n2'), $('lt-kq')); } }
  }

  /* Điện thoại, iPad dọc: các hàng xếp chồng, đường nối chạy dọc từ trên xuống */
  function veDayDoc(svg, Z){
    var ds = [$('lt-nm') || $('lt-n0'), $('lt-n1'), $('lt-n2')].filter(Boolean);
    if(ds.length < 2) return;
    if(S.viec) ds.push($('lt-kq'));
    for(var k = 0; k < ds.length - 1; k++){
      var A = ds[k].getBoundingClientRect(), B = ds[k + 1].getBoundingClientRect();
      var x1 = A.left + A.width / 2 - Z.left, y1 = A.bottom - Z.top;
      var x2 = ds[k + 1].id === 'lt-kq' ? x1 : B.left + Math.min(B.width / 2, 40) - Z.left, y2 = B.top - Z.top - 4;
      var my = y1 + Math.max(10, (y2 - y1) / 2), d;
      if(Math.abs(x2 - x1) < 3) d = 'M' + x1 + ' ' + y1 + ' V' + y2;
      else { var s = x2 > x1 ? 1 : -1, r = Math.min(10, Math.abs(x2 - x1) / 2, (y2 - y1) / 4);
        d = 'M' + x1 + ' ' + y1 + ' V' + (my - r) + ' Q' + x1 + ' ' + my + ' ' + (x1 + s * r) + ' ' + my + ' H' + (x2 - s * r) + ' Q' + x2 + ' ' + my + ' ' + x2 + ' ' + (my + r) + ' V' + y2; }
      svg.insertAdjacentHTML('beforeend', '<path d="' + d + '" marker-end="url(#lt-m)"/>');
    }
  }

  function ve(){ veThanh(); veLuong(); veKq(); veGiup(); dongBang(); veDay();
    if(S.bang){ var b = S.bang.split('-'); moBang(b[0], +b[1], true); } }

  /* Bảng to: danh sách bài của một dòng, phủ đúng chỗ 3 thẻ */
  var bang = $('lt-bang'), truocBang = null;
  function moBang(cot, i, luc){
    var nd = D.noidung[S.mang + '/' + S.viec]; if(!nd || !nd[cot] || !nd[cot][i]){ S.bang = ''; return; }
    var ds = nd[cot], r = ds[i], dsBai = baiCo(r.bai);
    S.bang = cot + '-' + i; ghi();
    var lt = encodeURIComponent(diaChi());
    var mang = tim(D.mang, S.mang);
    bang.innerHTML = '<div class="lt-b-dau"><button type="button" class="lt-lui" data-dong aria-label="Quay lại sơ đồ">‹</button><b id="lt-bang-ten">' + esc(r.ten) + '</b><button type="button" class="lt-x" data-dong aria-label="Đóng">×</button></div>' +
      (r.mo ? '<p class="lt-b-mo">' + esc(r.mo.charAt(0).toUpperCase() + r.mo.slice(1)) + '</p>' : '') +
      '<div class="lt-b-tab">' + ds.map(function(x, j){
        var n = baiCo(x.bai).length;
        return n ? '<button type="button" class="' + (j === i ? 'on' : '') + '" data-cot="' + cot + '" data-i="' + j + '">' + esc(x.ten) + ' · ' + n + '</button>' : '';
      }).join('') + '</div>' +
      '<div class="lt-b-luoi">' + dsBai.map(function(s){
        return '<a class="lt-b-the" href="../bai-viet/' + s + '.html?lt=' + lt + '"><b>' + esc(D.bai[s]) + '</b><small>Bài viết</small></a>';
      }).join('') + '</div>' +
      '<div class="lt-b-chan"><span>Đọc xong có nút quay lại đúng lộ trình này.</span><a href="../bai-viet/index.html">Xem tất cả bài viết ›</a></div>';
    if(bang.hidden) truocBang = document.activeElement;
    bang.hidden = false;
    $('lt-san').classList.add('co-bang');
    var on = bang.querySelector('.lt-b-tab .on'); if(on && on.scrollIntoView) on.scrollIntoView({ block:'nearest', inline:'nearest' });
    if(luc) return;
    bang.querySelector('.lt-lui').focus({ preventScroll:true });
    if(window.matchMedia('(max-width: 899px)').matches) bang.scrollIntoView({ behavior:'smooth', block:'start' });
  }
  function dongBang(traLai){
    if(bang.hidden) return;
    bang.hidden = true; bang.innerHTML = '';
    if(traLai){ S.bang = ''; ghi(); }
    $('lt-san').classList.remove('co-bang');
    if(traLai && truocBang && document.contains(truocBang)) truocBang.focus({ preventScroll:true });
  }

  document.addEventListener('click', function(e){
    var t = e.target.closest('button'); if(!t) return;
    var d = t.dataset;
    if(d.vai){ if(S.vai !== d.vai){ S.vai = d.vai; S.muc = ''; } }
    else if(d.muc){ /* Được chọn nhiều mức cùng lúc (vd vừa học năm 3–4 vừa đi làm) */
      var ds = S.muc ? S.muc.split(',') : [], k = ds.indexOf(d.muc);
      if(k >= 0) ds.splice(k, 1); else ds.push(d.muc);
      var thuTu = tim(D.vai, S.vai).muc.map(slug);
      S.muc = ds.sort(function(a, b){ return thuTu.indexOf(a) - thuTu.indexOf(b); }).join(','); }
    else if(d.mang){ S.bang = ''; if(S.mang === d.mang){ S.mang = ''; } else { S.mang = d.mang; } S.viec = ''; }
    else if(d.viec){ S.viec = S.viec === d.viec ? '' : d.viec; }
    else if(d.biet){ if(biet[d.biet]) delete biet[d.biet]; else biet[d.biet] = 1; try{ localStorage.setItem('lt-biet', Object.keys(biet).join(',')); }catch(er){} }
    else if(d.cot){ moBang(d.cot, +d.i); return; }
    else if(t.hasAttribute('data-dong')){ dongBang(true); return; }
    else return;
    S.bang = '';
    ghi(); ve();
  });
  document.addEventListener('keydown', function(e){ if(e.key === 'Escape') dongBang(true); });
  window.addEventListener('hashchange', function(){ docDiaChi(); ve(); });
  var hen; window.addEventListener('resize', function(){ clearTimeout(hen); hen = setTimeout(veDay, 80); });
  if(document.fonts && document.fonts.ready) document.fonts.ready.then(veDay);

  docDiaChi(); ve();
})();
