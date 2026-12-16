'use strict';
// Album sự kiện: đọc danh sách ảnh/video trong thư mục Google Drive công khai của sự kiện (API key chỉ đọc),
// hiển thị lưới ảnh, xem lớn, tải về, tự cập nhật ảnh mới. Tham số nằm sau dấu # (không gửi lên máy chủ):
//   f = mã thư mục Drive · t = tên sự kiện · d = ngày (tuỳ chọn) · c = màu nhấn (hex, bỏ #) · b = đơn vị chụp · p = mở sẵn 1 ảnh
(() => {
  const $ = id => document.getElementById(id);
  const CFG = window.ALBUM || {}, TEST = window.ALBUM_TEST || null;
  const API = CFG.api || 'https://www.googleapis.com/drive/v3';
  const P = Object.fromEntries(new URLSearchParams(location.hash.slice(1)));
  const folder = (P.f || '').replace(/[^\w-]/g, '');
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  let items = [], filter = 'all', seen = new Set(), lbIndex = -1, firstLoad = true, timer = 0;

  // ---------- Thương hiệu sự kiện ----------
  const title = (P.t || '').trim() || 'Album sự kiện';
  document.title = title + ' · Album ảnh';
  $('title').textContent = title;
  if (/^[0-9a-f]{6}$/i.test(P.c || '')) {
    document.documentElement.style.setProperty('--acc', '#' + P.c);
    document.querySelector('meta[name=theme-color]').content = '#0B2233';
  }
  if (P.b) { $('by').hidden = false; $('by').innerHTML = 'Chụp bởi <b>' + esc(P.b) + '</b>'; }
  if (folder) { $('ctaAll').hidden = false; $('ctaAll').href = 'https://drive.google.com/drive/folders/' + folder; }

  // ---------- Địa chỉ ảnh ----------
  const thumb = (f, w) => TEST ? TEST.thumb(f, w) : `https://lh3.googleusercontent.com/d/${f.id}=w${w}`;
  const download = f => TEST ? TEST.full(f) : `https://drive.usercontent.google.com/download?id=${f.id}&export=download`;
  const isVideo = f => /^video\//.test(f.mimeType);
  const ratio = f => { const m = f.imageMediaMetadata || f.videoMediaMetadata; return m && m.width && m.height ? m.width / m.height : (isVideo(f) ? 16 / 10 : 2 / 3); };
  const dur = f => { const ms = +(f.videoMediaMetadata?.durationMillis || 0); if (!ms) return 'Video'; const s = Math.round(ms / 1000); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };

  // ---------- Đọc danh sách từ Drive ----------
  async function fetchList() {
    if (TEST) return TEST.list();
    if (!CFG.key) throw Object.assign(Error('nokey'), { code: 'nokey' });
    const out = []; let token = '';
    do {
      const u = new URL(API + '/files');
      u.searchParams.set('q', `'${folder}' in parents and trashed = false and (mimeType contains 'image/' or mimeType contains 'video/')`);
      u.searchParams.set('fields', 'nextPageToken,files(id,name,mimeType,createdTime,imageMediaMetadata(width,height),videoMediaMetadata(width,height,durationMillis))');
      u.searchParams.set('orderBy', 'createdTime desc'); u.searchParams.set('pageSize', '1000'); u.searchParams.set('key', CFG.key);
      if (token) u.searchParams.set('pageToken', token);
      const r = await fetch(u, { cache: 'no-store' });
      if (!r.ok) throw Object.assign(Error('http ' + r.status), { code: r.status });
      const j = await r.json(); out.push(...(j.files || [])); token = j.nextPageToken || '';
    } while (token && out.length < 5000);
    return out;
  }

  // ---------- Lưới ảnh ----------
  const shown = () => items.filter(f => filter === 'all' || (filter === 'video') === isVideo(f));
  function tile(f, fresh) {
    const el = document.createElement('a');
    el.className = 'tile'; el.href = '#p=' + f.id; el.dataset.id = f.id;
    el.style.aspectRatio = ratio(f);
    el.innerHTML = `<span class="ph"></span><img alt="" loading="lazy" decoding="async">${isVideo(f) ? `<span class="vid"><svg viewBox="0 0 24 24"><path d="M8 5.5v13l10.5-6.5z"/></svg>${dur(f)}</span>` : ''}${fresh ? '<span class="new">MỚI</span>' : ''}`;
    const img = el.querySelector('img');
    img.onload = () => { img.classList.add('ok'); el.querySelector('.ph')?.remove(); el.style.aspectRatio = ''; };
    img.onerror = () => { if (!img.dataset.retry) { img.dataset.retry = 1; setTimeout(() => { img.src = thumb(f, 640) + '&r=1'; }, 1500); } };
    img.src = thumb(f, 640);
    el.onclick = e => { e.preventDefault(); openLb(shown().findIndex(x => x.id === f.id)); };
    return el;
  }
  function renderGrid() {
    const g = $('grid'), list = shown();
    g.textContent = ''; const frag = document.createDocumentFragment();
    for (const f of list) frag.appendChild(tile(f, false));
    g.appendChild(frag);
    counts();
    $('state').innerHTML = list.length ? '' : items.length ? '<h3>Chưa có mục nào ở đây</h3>' : '<h3>Album đang chờ những khoảnh khắc đầu tiên</h3>Ảnh sẽ tự xuất hiện ngay khi được chụp — giữ trang này mở nhé.';
  }
  function counts() {
    const nv = items.filter(isVideo).length;
    $('nAll').textContent = items.length; $('nImg').textContent = items.length - nv; $('nVid').textContent = nv;
    $('tabs').querySelector('[data-f="video"]').hidden = !nv;
    const first = items[items.length - 1], d = P.d || (first ? new Date(first.createdTime).toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '');
    $('meta').innerHTML = (d ? esc(d) + ' · ' : '') + `<b>${items.length - nv}</b> ảnh` + (nv ? ` · <b>${nv}</b> video` : '');
  }
  function hero() {
    const f = items.find(x => !isVideo(x)) || items[0]; if (!f) return;
    const bg = $('heroBg'), url = thumb(f, 1400), im = new Image();
    im.onload = () => { bg.style.backgroundImage = `url("${url}")`; bg.classList.add('on'); }; im.src = url;
  }

  // ---------- Tải & tự cập nhật ----------
  async function load() {
    try {
      const list = await fetchList();
      if (firstLoad) {
        items = list; list.forEach(f => seen.add(f.id)); firstLoad = false;
        renderGrid(); hero();
        if (P.p) { const i = shown().findIndex(f => f.id === P.p); if (i >= 0) openLb(i); }
      } else {
        const fresh = list.filter(f => !seen.has(f.id));
        if (fresh.length) {
          fresh.forEach(f => seen.add(f.id)); items = [...fresh, ...items.filter(x => list.some(y => y.id === x.id))];
          const g = $('grid'); for (const f of [...fresh].reverse()) if (filter === 'all' || (filter === 'video') === isVideo(f)) g.prepend(tile(f, true));
          counts(); $('state').innerHTML = '';
          if (window.scrollY > $('grid').offsetTop + 200) { $('fresh').hidden = false; $('fresh').textContent = `${fresh.length} ảnh mới`; }
        }
      }
      $('live').hidden = false;
    } catch (e) {
      if (!firstLoad) return;   // lỗi mạng khi tự cập nhật: thử lại lần sau
      $('live').hidden = true;
      const drive = folder ? `<a class="btn" href="https://drive.google.com/drive/folders/${folder}" target="_blank" rel="noopener">Mở thư mục ảnh trên Google Drive</a>` : '';
      $('state').innerHTML = !folder ? '<h3>Liên kết album chưa đúng</h3>Hãy quét lại mã QR tại sự kiện.'
        : e.code === 'nokey' || e.code === 403 || e.code === 404 ? '<h3>Album đang được chuẩn bị</h3>Bạn vẫn xem và tải ảnh được trên Google Drive.<br>' + drive
        : '<h3>Chưa tải được album</h3>Kiểm tra kết nối mạng rồi thử lại.<br><button class="btn" onclick="location.reload()">Thử lại</button>';
    }
  }
  function schedule() { clearTimeout(timer); timer = setTimeout(async () => { if (!document.hidden && !firstLoad) await load(); schedule(); }, CFG.refresh || 20000); }
  document.addEventListener('visibilitychange', () => { if (!document.hidden && !firstLoad) load(); });
  $('fresh').onclick = () => { $('fresh').hidden = true; $('grid').scrollIntoView({ behavior: 'smooth' }); };
  addEventListener('scroll', () => { if (window.scrollY < $('grid').offsetTop) $('fresh').hidden = true; }, { passive: true });

  // ---------- Lọc ----------
  for (const b of $('tabs').children) b.onclick = () => { filter = b.dataset.f; for (const x of $('tabs').children) x.classList.toggle('on', x === b); renderGrid(); };

  // ---------- Xem lớn ----------
  function openLb(i) {
    const list = shown(); if (i < 0 || i >= list.length) return;
    lbIndex = i; const f = list[i];
    $('lb').hidden = false; document.body.style.overflow = 'hidden';
    $('lbCount').textContent = `${i + 1} / ${list.length}`;
    const m = $('lbMedia');
    if (isVideo(f) && !TEST) m.innerHTML = `<iframe src="https://drive.google.com/file/d/${f.id}/preview" allow="autoplay; fullscreen" allowfullscreen></iframe>`;
    else {
      m.innerHTML = `<img class="loading" alt="" src="${thumb(f, 640)}">`;
      const big = new Image(); big.onload = () => { const im = m.querySelector('img'); if (im && lbIndex === i) { im.src = big.src; im.classList.remove('loading'); } }; big.src = thumb(f, 2000);
      [list[i + 1], list[i - 1]].forEach(n => { if (n && !isVideo(n)) new Image().src = thumb(n, 2000); });   // tải trước ảnh kế bên
    }
    $('lbDown').href = download(f); $('lbDown').lastChild.textContent = isVideo(f) ? 'Tải video' : 'Tải ảnh';
    $('lbPrev').style.visibility = i > 0 ? '' : 'hidden'; $('lbNext').style.visibility = i < list.length - 1 ? '' : 'hidden';
    history.replaceState(null, '', '#' + new URLSearchParams({ ...P, p: f.id }).toString());
  }
  function closeLb() {
    $('lb').hidden = true; $('lbMedia').innerHTML = ''; document.body.style.overflow = ''; lbIndex = -1;
    const q = { ...P }; delete q.p; history.replaceState(null, '', '#' + new URLSearchParams(q).toString());
  }
  $('lbClose').onclick = closeLb;
  $('lbPrev').onclick = () => openLb(lbIndex - 1);
  $('lbNext').onclick = () => openLb(lbIndex + 1);
  $('lbStage').addEventListener('click', e => { if (e.target === $('lbStage') || e.target === $('lbMedia')) closeLb(); });
  addEventListener('keydown', e => { if ($('lb').hidden) return; if (e.key === 'Escape') closeLb(); if (e.key === 'ArrowLeft') openLb(lbIndex - 1); if (e.key === 'ArrowRight') openLb(lbIndex + 1); });
  let tx = 0, ty = 0;
  $('lbStage').addEventListener('touchstart', e => { tx = e.touches[0].clientX; ty = e.touches[0].clientY; }, { passive: true });
  $('lbStage').addEventListener('touchend', e => {
    const dx = e.changedTouches[0].clientX - tx, dy = e.changedTouches[0].clientY - ty;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) openLb(lbIndex + (dx < 0 ? 1 : -1));
    else if (dy > 90 && Math.abs(dy) > Math.abs(dx)) closeLb();
  }, { passive: true });
  $('lbShare').onclick = async () => {
    const url = location.href;
    try { if (navigator.share) await navigator.share({ title, text: 'Ảnh từ ' + title, url }); else { await navigator.clipboard.writeText(url); toast('Đã sao chép liên kết ảnh'); } } catch { }
  };
  let tt; function toast(m) { const t = $('toast'); t.textContent = m; t.hidden = false; clearTimeout(tt); tt = setTimeout(() => { t.hidden = true; }, 2600); }

  // ---------- Bắt đầu ----------
  if (!folder) { load(); return; }
  $('state').innerHTML = '<div class="spin"></div>Đang mở album…';
  load().then(schedule);
})();
