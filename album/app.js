'use strict';
// Album sự kiện (v2): đọc ảnh/video trong thư mục Google Drive công khai của sự kiện (API key chỉ đọc).
// Tham số sau dấu # (không gửi lên máy chủ):
//   f = mã thư mục Drive · t = tên sự kiện · c = màu nhấn (hex) · b = đơn vị chụp · m = mở sẵn mục image|video · p = mở sẵn 1 ảnh/video
(() => {
  const $ = id => document.getElementById(id);
  const CFG = window.ALBUM || {}, TEST = window.ALBUM_TEST || null;
  const API = CFG.api || 'https://www.googleapis.com/drive/v3';
  const P = Object.fromEntries(new URLSearchParams(location.hash.slice(1)));
  const folder = (P.f || '').replace(/[^\w-]/g, '');
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const isVideo = f => /^video\//.test(f.mimeType);
  // m=image → album chỉ ảnh; m=video → album chỉ video; không có m → cả hai mục
  const ONLY = P.m === 'image' || P.m === 'video' ? P.m : '';
  let imgs = [], vids = [], kind = ONLY || 'image', seen = new Set(), firstLoad = true, timer = 0;
  if (ONLY) document.body.classList.add('only');

  // ---------- Thương hiệu ----------
  const title = (P.t || '').trim() || 'Album sự kiện';
  document.title = title + ' · Album';
  $('title').textContent = title; $('tbTitle').textContent = title;
  $('eyebrowTxt').textContent = P.m === 'video' ? 'Album video' : P.m === 'image' ? 'Album ảnh' : 'Album sự kiện';
  if (P.m === 'video') { $('ctaView').textContent = 'Xem video'; }
  if (/^[0-9a-f]{6}$/i.test(P.c || '')) document.documentElement.style.setProperty('--acc', '#' + P.c);
  if (P.d === '1') { document.body.classList.add('dark'); document.querySelector('meta[name=theme-color]').content = '#05121b'; }
  const BG = (P.bg || '').replace(/[^\w-]/g, '');   // ảnh nền do chủ booth chọn (nằm trên Drive)
  if (BG) { const u = TEST ? TEST.thumb({ id: BG, src: 'img/p0.jpg' }, 2000) : `https://lh3.googleusercontent.com/d/${BG}=w${Math.min(2400, Math.ceil(innerWidth * Math.min(2, devicePixelRatio || 1) / 200) * 200)}`, im = new Image();
    im.onload = () => { const b = document.getElementById('heroBg'); b.style.backgroundImage = `url("${u}")`; b.classList.add('on', 'cover'); }; im.src = u; }
  if (folder) { $('ctaAll').hidden = false; $('ctaAll').href = 'https://drive.google.com/drive/folders/' + folder; }

  // ---------- Địa chỉ ảnh: cỡ vừa màn hình (ảnh nhỏ có sẵn trước, ảnh nét thay sau) ----------
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const GRID_W = innerWidth < 720 ? Math.round(innerWidth / 2 * dpr / 100) * 100 || 400 : 600;
  const FULL_W = Math.min(2048, Math.ceil(Math.max(innerWidth, innerHeight) * dpr / 200) * 200);
  const thumb = (f, w) => TEST ? TEST.thumb(f, w) : `https://lh3.googleusercontent.com/d/${f.id}=w${w}`;
  const download = f => TEST ? TEST.full(f) : `https://drive.usercontent.google.com/download?id=${f.id}&export=download`;
  const ratio = f => { const m = f.imageMediaMetadata || f.videoMediaMetadata; return m && m.width && m.height ? m.width / m.height : 2 / 3; };
  const dur = f => { const ms = +(f.videoMediaMetadata?.durationMillis || 0); if (!ms) return ''; const s = Math.round(ms / 1000); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
  const loaded = new Set();   // ảnh đã tải xong (để hiện ngay khi xem lớn)
  const preload = url => { if (loaded.has(url)) return; const i = new Image(); i.decoding = 'async'; i.onload = () => loaded.add(url); i.src = url; };

  // ---------- Đọc danh sách từ Drive ----------
  async function fetchList() {
    if (TEST) return TEST.list();
    if (!CFG.key) throw Object.assign(Error('nokey'), { code: 'nokey' });
    const out = []; let token = '';
    do {
      const u = new URL(API + '/files');
      u.searchParams.set('q', `'${folder}' in parents and trashed = false and (mimeType contains 'image/' or mimeType contains 'video/')`);
      u.searchParams.set('fields', 'nextPageToken,files(id,name,mimeType,size,createdTime,imageMediaMetadata(width,height),videoMediaMetadata(width,height,durationMillis))');
      u.searchParams.set('orderBy', 'createdTime desc'); u.searchParams.set('pageSize', '1000'); u.searchParams.set('key', CFG.key);
      if (token) u.searchParams.set('pageToken', token);
      const r = await fetch(u, { cache: 'no-store' });
      if (!r.ok) throw Object.assign(Error('http ' + r.status), { code: r.status });
      const j = await r.json(); out.push(...(j.files || []).filter(f => f.size === undefined || +f.size > 0)); token = j.nextPageToken || '';
    } while (token && out.length < 5000);
    return out;
  }

  // ---------- Thẻ ảnh / video ----------
  const list = () => kind === 'video' ? vids : imgs;
  function imgTile(f, fresh) {
    const el = document.createElement('a');
    el.className = 'tile'; el.href = '#p=' + f.id; el.dataset.id = f.id; el.style.aspectRatio = ratio(f);
    el.innerHTML = `<span class="sk"></span><img alt="" loading="lazy" decoding="async"><span class="hov"><span><svg viewBox="0 0 24 24"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg></span></span>${fresh ? '<span class="new">MỚI</span>' : ''}`;
    const img = el.querySelector('img'), src = thumb(f, GRID_W);
    img.onload = () => { img.classList.add('ok'); loaded.add(src); el.querySelector('.sk')?.remove(); el.style.aspectRatio = ''; };
    img.onerror = () => { const n = +(img.dataset.retry || 0) + 1; img.dataset.retry = n; if (n <= 4) setTimeout(() => { img.src = src + (n % 2 ? '-rw' : '') + '#r' + n; }, 1200 * n); else el.remove(); };
    img.src = src;
    el.onclick = e => { e.preventDefault(); openLb(imgs.findIndex(x => x.id === f.id)); };
    return el;
  }
  function vidCard(f, fresh, n) {
    const el = document.createElement('a');
    el.className = 'vcard'; el.href = '#p=' + f.id; el.dataset.id = f.id;
    el.innerHTML = `<div class="vthumb"><span class="sk"></span><img alt="" loading="lazy" decoding="async"></div><span class="play"><svg viewBox="0 0 24 24"><path d="M7 4.5v15L19.5 12z"/></svg></span><div class="vmeta"><b>Video ${n}</b>${dur(f) ? `<span>${dur(f)}</span>` : ''}</div>${fresh ? '<span class="new">MỚI</span>' : ''}`;
    const img = el.querySelector('img'), src = thumb(f, 800);
    img.onload = () => { img.classList.add('ok'); el.querySelector('.sk')?.remove(); };
    img.onerror = () => { const n = +(img.dataset.retry || 0) + 1; img.dataset.retry = n; if (n <= 4) setTimeout(() => { img.src = src + '#r' + n; }, 1500 * n); };
    img.src = src;
    el.onclick = e => { e.preventDefault(); openLb(vids.findIndex(x => x.id === f.id)); };
    return el;
  }
  function render() {
    for (const b of $('tabs').children) { b.classList.toggle('on', b.dataset.k === kind); }
    $('secImg').hidden = kind !== 'image'; $('secVid').hidden = kind !== 'video';
    const g = kind === 'image' ? $('grid') : $('vgrid'), L = list();
    g.textContent = ''; const frag = document.createDocumentFragment();
    L.forEach((f, i) => frag.appendChild(kind === 'image' ? imgTile(f, false) : vidCard(f, false, L.length - i)));
    g.appendChild(frag);
    const none = !imgs.length && !vids.length;
    $('state').innerHTML = L.length ? '' : none
      ? '<div class="ico"><svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="14" rx="2.5"/><circle cx="8.5" cy="10" r="1.6"/><path d="m4 17 5-5 4 4 2.5-2.5L20 17"/></svg></div><h3>Album đang chờ những khoảnh khắc đầu tiên</h3>Ảnh sẽ tự xuất hiện ngay khi được chụp — giữ trang này mở nhé.'
      : kind === 'video' ? '<h3>Chưa có video</h3>Video từ booth sẽ hiện ở đây.' : '<h3>Chưa có ảnh</h3>Ảnh từ booth sẽ hiện ở đây.';
    counts();
  }
  function counts() {
    $('nImg').textContent = imgs.length; $('nVid').textContent = vids.length;
    $('tabs').querySelector('[data-k="image"]').classList.toggle('empty', !imgs.length);
    $('tabs').querySelector('[data-k="video"]').classList.toggle('empty', !vids.length);
    const all = ONLY === 'video' ? vids : ONLY === 'image' ? imgs : [...imgs, ...vids], first = all.reduce((a, f) => !a || f.createdTime < a.createdTime ? f : a, null);
    const d = first ? new Date(first.createdTime).toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '';
    const parts = [d && esc(d), ONLY !== 'video' && `<b>${imgs.length}</b> ảnh`, ONLY !== 'image' && (vids.length || ONLY) && `<b>${vids.length}</b> video`].filter(Boolean);
    $('meta').innerHTML = parts.join('<span class="dot"></span>');
    $('tbCount').textContent = kind === 'video' ? vids.length + ' video' : imgs.length + ' ảnh';
  }
  function hero() {
    const pool = ONLY === 'video' ? vids : ONLY === 'image' ? imgs : imgs.length ? imgs : vids; if (!pool.length) return;
    if (!BG) { const url = thumb(pool[0], 1200), im = new Image(); im.onload = () => { $('heroBg').style.backgroundImage = `url("${url}")`; $('heroBg').classList.add('on'); }; im.src = url; }
    if (pool.length >= 3 && !$('stack').childElementCount && !hero.busy) {
      hero.busy = true; const ok = [];
      const tryNext = k => {
        if (ok.length === 3 || k >= Math.min(pool.length, 12)) { if (ok.length === 3) $('stack').innerHTML = [ok[2], ok[1], ok[0]].map(u => `<div class="ph"><img alt="" src="${u}"></div>`).join(''); hero.busy = false; return; }
        const u = thumb(pool[k], 400), im = new Image(); im.onload = () => { ok.push(u); tryNext(k + 1); }; im.onerror = () => tryNext(k + 1); im.src = u;
      };
      tryNext(0);
    }
  }

  // ---------- Tải & tự cập nhật ----------
  async function load() {
    try {
      const all = await fetchList();
      const nImgs = all.filter(f => !isVideo(f)), nVids = all.filter(isVideo);
      if (firstLoad) {
        imgs = nImgs; vids = nVids; all.forEach(f => seen.add(f.id)); firstLoad = false;
        if (!ONLY && !imgs.length && vids.length) kind = 'video';
        render(); hero();
        if (P.p) { const iv = ONLY === 'image' ? -1 : vids.findIndex(f => f.id === P.p), ii = ONLY === 'video' ? -1 : imgs.findIndex(f => f.id === P.p); if (iv >= 0) { kind = 'video'; render(); openLb(iv); } else if (ii >= 0) { kind = 'image'; render(); openLb(ii); } }
      } else {
        const fresh = all.filter(f => !seen.has(f.id));
        if (fresh.length) {
          fresh.forEach(f => seen.add(f.id));
          imgs = nImgs; vids = nVids;
          const mine = fresh.filter(f => isVideo(f) === (kind === 'video'));
          if (mine.length && $('lb').hidden) {
            const g = kind === 'image' ? $('grid') : $('vgrid'), L = list();
            for (const f of [...mine].reverse()) g.prepend(kind === 'image' ? imgTile(f, true) : vidCard(f, true, L.length - L.indexOf(f)));
            $('state').innerHTML = '';
            if (window.scrollY > $('content').offsetTop + 200) { $('fresh').hidden = false; $('fresh').textContent = `${mine.length} ${kind === 'video' ? 'video' : 'ảnh'} mới`; }
          }
          counts(); hero();
        }
      }
      $('live').hidden = false;
    } catch (e) {
      if (!firstLoad) return;
      $('live').hidden = true;
      const drive = folder ? `<a class="btn dark" href="https://drive.google.com/drive/folders/${folder}" target="_blank" rel="noopener">Mở thư mục trên Google Drive</a>` : '';
      $('state').innerHTML = !folder ? '<h3>Liên kết album chưa đúng</h3>Hãy quét lại mã QR tại sự kiện.'
        : e.code === 'nokey' || e.code === 403 || e.code === 404 ? '<h3>Album đang được chuẩn bị</h3>Bạn vẫn xem và tải ảnh được trên Google Drive.<br>' + drive
        : '<h3>Chưa tải được album</h3>Kiểm tra kết nối mạng rồi thử lại.<br><button class="btn dark" onclick="location.reload()">Thử lại</button>';
    }
  }
  function schedule() { clearTimeout(timer); timer = setTimeout(async () => { if (!document.hidden && !firstLoad) await load(); schedule(); }, CFG.refresh || 20000); }
  document.addEventListener('visibilitychange', () => { if (!document.hidden && !firstLoad) load(); });
  $('fresh').onclick = () => { $('fresh').hidden = true; $('content').scrollIntoView({ behavior: 'smooth' }); };
  addEventListener('scroll', () => {
    const past = window.scrollY > $('hero').offsetHeight - 60;
    $('topbar').classList.toggle('on', past); document.body.classList.toggle('scrolled', past);
    if (window.scrollY < $('content').offsetTop) $('fresh').hidden = true;
  }, { passive: true });
  for (const b of $('tabs').children) b.onclick = () => { if (kind === b.dataset.k) return; kind = b.dataset.k; render(); if (window.scrollY > $('content').offsetTop) window.scrollTo({ top: $('bar').offsetTop, behavior: 'smooth' }); };

  // ---------- Xem lớn: 3 khung (trước / hiện tại / sau), vuốt theo ngón tay ----------
  let idx = -1, L = [];
  function slideHtml(f, active) {
    if (!f) return '<div class="slide"></div>';
    if (isVideo(f)) return `<div class="slide" data-id="${f.id}">${active ? `<video controls playsinline autoplay preload="auto" poster="${thumb(f, 1200)}" src="${download(f)}"></video>` : `<img alt="" src="${thumb(f, 800)}">`}</div>`;
    const lo = thumb(f, GRID_W), hi = thumb(f, FULL_W), hiReady = loaded.has(hi);
    return `<div class="slide" data-id="${f.id}"><img class="${hiReady ? '' : 'lo'}" alt="" src="${hiReady ? hi : lo}">${hiReady ? '' : `<img class="hi" alt="" data-src="${hi}"><span class="ldr"></span>`}</div>`;
  }
  function wire(slide) {
    const hi = slide?.querySelector('img.hi'); if (hi) {
      hi.onload = () => { hi.classList.add('ok'); loaded.add(hi.src); slide.querySelector('.ldr')?.remove(); setTimeout(() => { const lo = slide.querySelector('img.lo'); if (lo) lo.remove(); hi.classList.remove('hi', 'ok'); }, 260); };
      hi.src = hi.dataset.src;
    }
    const v = slide?.querySelector('video');
    if (v) v.onerror = () => { const id = slide.dataset.id; slide.innerHTML = `<iframe src="https://drive.google.com/file/d/${id}/preview" allow="autoplay; fullscreen" allowfullscreen></iframe>`; };
  }
  function show(i) {
    idx = i; const f = L[i];
    const t = $('lbTrack'); t.classList.remove('anim'); t.style.transform = 'translateX(-100%)';
    t.innerHTML = slideHtml(L[i - 1], false) + slideHtml(f, true) + slideHtml(L[i + 1], false);
    wire(t.children[1]);
    $('lbCount').textContent = `${i + 1} / ${L.length}`;
    $('lbDown').href = download(f); $('lbDownTxt').textContent = isVideo(f) ? 'Tải video' : 'Tải ảnh';
    $('lbPrev').style.visibility = i > 0 ? '' : 'hidden'; $('lbNext').style.visibility = i < L.length - 1 ? '' : 'hidden';
    // tải trước ảnh nét 2 tấm mỗi bên → vuốt qua là hiện ngay
    [i + 1, i - 1, i + 2, i - 2].forEach(k => { const n = L[k]; if (n && !isVideo(n)) preload(thumb(n, FULL_W)); });
    history.replaceState(null, '', '#' + new URLSearchParams({ ...P, p: f.id }).toString());
    prepFile(f);
  }
  // ---------- Chia sẻ file thật (iPhone/iPad/Mac: có AirDrop, Lưu ảnh) ----------
  const APPLE = /iPhone|iPad|iPod|Macintosh/.test(navigator.userAgent);
  const canFiles = !!(navigator.canShare && window.File && navigator.canShare({ files: [new File([''], 'a.jpg', { type: 'image/jpeg' })] }));
  $('lbShareTxt').textContent = canFiles && APPLE ? 'AirDrop / Chia sẻ' : 'Chia sẻ';
  const files = new Map();   // id → File (đã tải sẵn để bấm là chia sẻ ngay)
  const fileName = f => (title.replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'Album') + ' - ' + (f.name || f.id).replace(/\.[^.]+$/, '').slice(-24) + (isVideo(f) ? '.mp4' : '.jpg');
  async function getFile(f) {
    if (files.has(f.id)) return files.get(f.id);
    const r = await fetch(download(f)); if (!r.ok) throw Error('tải lỗi');
    const b = await r.blob(), file = new File([b], fileName(f), { type: b.type || (isVideo(f) ? 'video/mp4' : 'image/jpeg') });
    files.set(f.id, file); if (files.size > 12) files.delete(files.keys().next().value); return file;
  }
  function prepFile(f) { if (canFiles && !isVideo(f)) getFile(f).catch(() => { }); }   // ảnh: tải sẵn; video: tải khi bấm
  function openLb(i) {
    L = list(); if (i < 0 || i >= L.length) return;
    $('lb').hidden = false; document.body.style.overflow = 'hidden'; show(i);
  }
  function go(dir) {
    const n = idx + dir; if (n < 0 || n >= L.length) { snap(); return; }
    const t = $('lbTrack'); t.querySelector('video')?.pause();
    t.classList.add('anim'); t.style.transform = `translateX(${dir > 0 ? -200 : 0}%)`;
    setTimeout(() => show(n), 300);
  }
  function snap() { const t = $('lbTrack'); t.classList.add('anim'); t.style.transform = 'translateX(-100%)'; }
  function closeLb() {
    $('lb').hidden = true; $('lbTrack').innerHTML = ''; document.body.style.overflow = ''; idx = -1;
    const q = { ...P }; delete q.p; history.replaceState(null, '', '#' + new URLSearchParams(q).toString());
  }
  $('lbClose').onclick = closeLb; $('lbPrev').onclick = () => go(-1); $('lbNext').onclick = () => go(1);
  $('lbStage').addEventListener('click', e => { if (e.target.classList.contains('slide')) closeLb(); });
  addEventListener('keydown', e => { if ($('lb').hidden) return; if (e.key === 'Escape') { if (!$('qrBox').hidden) { $('qrBox').hidden = true; return; } closeLb(); } if (e.key === 'ArrowLeft') go(-1); if (e.key === 'ArrowRight') go(1); });
  // Vuốt: khung đi theo ngón tay
  let sx = 0, sy = 0, dx = 0, drag = false, axis = '';
  const st = $('lbStage');
  st.addEventListener('touchstart', e => { if (e.target.closest('video')) return; sx = e.touches[0].clientX; sy = e.touches[0].clientY; dx = 0; drag = true; axis = ''; $('lbTrack').classList.remove('anim'); }, { passive: true });
  st.addEventListener('touchmove', e => {
    if (!drag) return; const x = e.touches[0].clientX - sx, y = e.touches[0].clientY - sy;
    if (!axis) axis = Math.abs(x) > Math.abs(y) ? 'x' : 'y';
    if (axis === 'x') { dx = x; $('lbTrack').style.transform = `translateX(calc(-100% + ${dx}px))`; }
  }, { passive: true });
  st.addEventListener('touchend', e => {
    if (!drag) return; drag = false;
    const y = e.changedTouches[0].clientY - sy;
    if (axis === 'x' && Math.abs(dx) > Math.min(90, innerWidth * .18)) go(dx < 0 ? 1 : -1);
    else if (axis === 'y' && y > 110) closeLb();
    else snap();
  }, { passive: true });
  $('lbShare').onclick = async () => {
    const f = L[idx]; if (!f) return; const url = location.href;
    if (canFiles) {
      const ready = files.get(f.id);
      if (ready) { try { await navigator.share({ files: [ready], title }); } catch (e) { if (e.name !== 'AbortError') shareLink(url); } return; }
      toast(isVideo(f) ? 'Đang tải video… bấm lại khi xong' : 'Đang chuẩn bị ảnh… bấm lại sau giây lát');
      getFile(f).then(() => toast('Sẵn sàng — bấm “' + $('lbShareTxt').textContent + '” để gửi')).catch(() => shareLink(url));
      return;
    }
    shareLink(url);
  };
  async function shareLink(url) { try { if (navigator.share) await navigator.share({ title, text: 'Từ album ' + title, url }); else { await navigator.clipboard.writeText(url); toast('Đã sao chép liên kết'); } } catch { } }
  // ---------- QR của từng ảnh / video (người bên cạnh quét là mở đúng tấm đó) ----------
  $('lbQr').onclick = () => {
    const f = L[idx]; if (!f || !window.QRCode) return;
    const u = location.origin + location.pathname + '#' + new URLSearchParams({ ...P, p: f.id }).toString();
    window.QRCode.toDataURL(u, { margin: 1, width: 640, errorCorrectionLevel: 'M', color: { dark: '#0B2233', light: '#ffffff' } }, (e, png) => {
      if (e) return toast('Chưa tạo được mã QR');
      $('qrImg').innerHTML = '<img alt="Mã QR" src="' + png + '">'; $('qrH').textContent = isVideo(f) ? 'Quét để lấy video này' : 'Quét để lấy ảnh này'; $('qrBox').hidden = false;
    });
  };
  $('qrClose').onclick = () => { $('qrBox').hidden = true; };
  $('qrBox').addEventListener('click', e => { if (e.target === $('qrBox')) $('qrBox').hidden = true; });
  let tt; function toast(m) { const t = $('toast'); t.textContent = m; t.hidden = false; clearTimeout(tt); tt = setTimeout(() => { t.hidden = true; }, 2600); }

  // ---------- Bắt đầu ----------
  render();
  if (!folder) { load(); return; }
  $('state').innerHTML = '<div class="spin"></div>Đang mở album…';
  load().then(schedule);
})();
