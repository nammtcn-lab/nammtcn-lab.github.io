/* Trang bài viết mở từ sơ đồ tư vấn học nghề (?lt=...):
   thêm thanh "Quay lại lộ trình" + đường đi, khung "Trong lộ trình này", ô "Anh em đọc xong rồi?" cuối bài.
   Giữ nguyên phần còn lại của trang bài viết. */
(function(){
  var D = window.LO_TRINH; if(!D) return;
  var lt = new URLSearchParams(location.search).get('lt'); if(!lt) return;
  var p = new URLSearchParams(lt);
  function tim(ds, id){ for(var i = 0; i < ds.length; i++) if(ds[i].id === id) return ds[i]; return null; }
  function esc(s){ return String(s).replace(/[&<>"]/g, function(c){ return { '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;' }[c]; }); }
  var vai = tim(D.vai, p.get('vai')), mang = tim(D.mang, p.get('mang')), viec = mang && tim(mang.viec, p.get('viec'));
  var nd = mang && viec && D.noidung[mang.id + '/' + viec.id];
  var b = (p.get('bang') || '').split('-'), cot = b[0], i = +b[1];
  var dong = nd && nd[cot] && nd[cot][i];
  var ve = '../lo-trinh/#' + lt;
  var bai = location.pathname.split('/').pop().replace(/\.html$/, '');
  var ds = dong ? dong.bai.filter(function(s){ return D.bai[s]; }) : [];
  var vt = ds.indexOf(bai);

  var css = document.createElement('style');
  css.textContent =
    '.ltb{position:sticky;top:61px;z-index:40;background:rgba(255,255,255,.94);backdrop-filter:blur(8px);border-bottom:1px solid #e5e7ef}' +
    '.ltb .wrap{display:flex;align-items:center;gap:14px;min-height:56px;overflow-x:auto;white-space:nowrap}' +
    '.ltb-ve{display:inline-flex;align-items:center;gap:8px;height:38px;padding:0 16px 0 6px;border-radius:999px;background:#533afd;color:#fff;font-size:14.5px;font-weight:500;flex:none}' +
    '.ltb-ve i{width:26px;height:26px;border-radius:50%;background:rgba(255,255,255,.2);display:grid;place-items:center;font-style:normal}' +
    '.ltb-ve:hover{background:#4834db}' +
    '.ltb-duong{font-size:14px;color:#64748d}.ltb-duong span+span:before{content:"›";margin:0 8px;color:#b5bac8}.ltb-duong span:last-child{color:#061b31;font-weight:500}' +
    '.ltk{border:1px solid #e1e3ec;border-radius:16px;padding:18px 20px;background:#fff;margin:24px 0}' +
    '.ltk h2{font-size:11.5px;letter-spacing:.08em;color:#9aa0b4;font-weight:600;margin:0}' +
    '.ltk h3{font-size:16px;font-weight:600;margin:4px 0 10px;line-height:1.35}' +
    '.ltk ol{list-style:none;margin:0;padding:0}.ltk li{display:flex;gap:10px;padding:9px 0;border-top:1px solid #eef0f5;font-size:14.5px;line-height:1.4}' +
    '.ltk li i{flex:none;width:22px;height:22px;border-radius:50%;border:1.5px solid #cfd3df;font-style:normal;font-size:11.5px;font-weight:600;display:grid;place-items:center;color:#64748d}' +
    '.ltk li.dang i{background:#533afd;border-color:#533afd;color:#fff}.ltk li a{color:#061b31}.ltk li a:hover{color:#533afd}.ltk li small{display:block;color:#8a90a3;font-size:12.5px}' +
    '.ltk ol{max-height:300px;overflow:auto}@media(min-width:1360px){.ltk ol{max-height:none}.ltk{position:absolute;left:calc(50% + 404px);top:150px;width:290px;margin:0;max-height:calc(100vh - 200px);overflow:auto}.article{position:static}main{position:relative}}' +
    '.ltx{display:flex;flex-wrap:wrap;align-items:center;gap:12px 16px;margin:40px 0 8px;padding:22px 24px;border-radius:18px;background:#f3f1ff}' +
    '.ltx div{flex:1 1 220px}.ltx b{display:block;font-size:17px;font-weight:600}.ltx p{margin:2px 0 0;font-size:14px;color:#64748d}' +
    '.ltx a{display:inline-flex;align-items:center;min-height:42px;padding:8px 18px;border-radius:999px;font-size:14.5px;font-weight:500}' +
    '.ltx .ltx-ve{border:1px solid #c9c0fd;background:#fff;color:#533afd}.ltx .ltx-tiep{background:#533afd;color:#fff}';
  document.head.appendChild(css);

  var duong = [vai && vai.ten, mang && mang.ten, viec && viec.ten, dong && dong.ten].filter(Boolean);
  var thanh = document.createElement('div');
  thanh.className = 'ltb';
  thanh.innerHTML = '<div class="wrap"><a class="ltb-ve" href="' + esc(ve) + '"><i aria-hidden="true">‹</i>Quay lại lộ trình</a><nav class="ltb-duong" aria-label="Lộ trình">' +
    duong.map(function(t){ return '<span>' + esc(t) + '</span>'; }).join('') + '</nav></div>';
  var top = document.querySelector('header.top');
  if(top) top.insertAdjacentElement('afterend', thanh); else document.body.insertBefore(thanh, document.body.firstChild);

  var art = document.querySelector('.article');
  if(dong && ds.length && art){
    var k = document.createElement('aside');
    k.className = 'ltk';
    k.innerHTML = '<h2>TRONG LỘ TRÌNH NÀY</h2><h3>' + esc(dong.ten) + '</h3><ol>' + ds.map(function(s, j){
      return '<li class="' + (s === bai ? 'dang' : '') + '"><i>' + (j + 1) + '</i><span>' + (s === bai ? esc(D.bai[s]) + '<small>Đang đọc</small>' : '<a href="' + s + '.html?lt=' + encodeURIComponent(lt) + '">' + esc(D.bai[s]) + '</a>') + '</span></li>';
    }).join('') + '</ol>';
    var sau = art.querySelector('.listen-row') || art.querySelector('.lede') || art.querySelector('h1');
    if(sau) sau.insertAdjacentElement('afterend', k);
  }

  var tiep = vt >= 0 && vt < ds.length - 1 ? ds[vt + 1] : null;
  var x = document.createElement('div');
  x.className = 'ltx';
  x.innerHTML = '<div><b>Anh em đọc xong rồi?</b><p>Quay lại lộ trình' + (tiep ? ', hoặc đọc tiếp bài sau trong cùng ý.' : '.') + '</p></div>' +
    '<a class="ltx-ve" href="' + esc(ve) + '">‹ Quay lại lộ trình</a>' +
    (tiep ? '<a class="ltx-tiep" href="' + tiep + '.html?lt=' + encodeURIComponent(lt) + '">Bài tiếp: ' + esc(D.bai[tiep]) + ' ›</a>' : '');
  var dat = art && (art.querySelector('.sign') || art.querySelector('.prose'));
  if(dat) dat.insertAdjacentElement('afterend', x);

  /* Nút tròn góc dưới trái cũng quay về lộ trình */
  var h = document.querySelector('.to-home');
  if(h){ h.href = ve; h.setAttribute('aria-label', 'Quay lại lộ trình'); }
})();
