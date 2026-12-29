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
  // Link trạm in của nhân viên: không bao giờ đưa phần này vào link / QR chia sẻ cho khách
  const IN = (P.in || '').replace(/[^\w-]/g, ''), PUB = () => { const q = { ...P }; delete q.in; return q; };
  const pubUrl = id => location.origin + location.pathname + '#' + new URLSearchParams({ ...PUB(), ...(id ? { p: id } : {}) }).toString();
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
  if (/^[0-9a-f]{6}$/i.test(P.c || '')) {
    document.documentElement.style.setProperty('--acc', '#' + P.c);
    // màu nhấn quá sáng (vd. trắng): nút dùng nền navy để không bị trắng trên trắng
    const [r, g, b] = [0, 2, 4].map(i => parseInt(P.c.slice(i, i + 2), 16) / 255);
    if (0.2126 * r + 0.7152 * g + 0.0722 * b > 0.72) document.body.classList.add('acc-light');
  }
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
  // r=1: album của thợ chụp (dán link Drive) — đọc cả thư mục con, xếp theo giờ chụp của máy ảnh
  const DEEP = P.r === '1';
  async function listIn(parent, q, fields, out, limit) {
    let token = '';
    do {
      const u = new URL(API + '/files');
      u.searchParams.set('q', `'${parent}' in parents and trashed = false and ${q}`);
      u.searchParams.set('fields', 'nextPageToken,files(' + fields + ')');
      u.searchParams.set('orderBy', 'createdTime desc'); u.searchParams.set('pageSize', '1000'); u.searchParams.set('key', CFG.key);
      if (token) u.searchParams.set('pageToken', token);
      const r = await fetch(u, { cache: 'no-store' });
      if (!r.ok) throw Object.assign(Error('http ' + r.status), { code: r.status });
      const j = await r.json(); out.push(...(j.files || [])); token = j.nextPageToken || '';
    } while (token && out.length < limit);
    return out;
  }
  const shotTime = f => { const t = f.imageMediaMetadata?.time; if (t) { const m = /^(\d{4}):(\d\d):(\d\d) (\d\d):(\d\d):(\d\d)/.exec(t); if (m) return new Date(+m[1], m[2] - 1, +m[3], +m[4], +m[5], +m[6]).toISOString(); } return f.createdTime; };
  async function fetchList() {
    if (TEST) return TEST.list();
    if (!CFG.key) throw Object.assign(Error('nokey'), { code: 'nokey' });
    const F = 'id,name,mimeType,size,createdTime,imageMediaMetadata(width,height,time),videoMediaMetadata(width,height,durationMillis)';
    const media = "(mimeType contains 'image/' or mimeType contains 'video/')";
    const out = [], folders = [folder], seenF = new Set([folder]);
    for (let i = 0; i < folders.length && i < 60 && out.length < 8000; i++) {
      await listIn(folders[i], media, F, out, 8000);
      if (DEEP) for (const sub of await listIn(folders[i], "mimeType = 'application/vnd.google-apps.folder'", 'id,name', [], 200)) if (!seenF.has(sub.id) && !sub.name.startsWith('_')) { seenF.add(sub.id); folders.push(sub.id); }
    }
    const list = out.filter(f => f.size === undefined || +f.size > 0);
    if (DEEP) { for (const f of list) f.createdTime = shotTime(f); list.sort((a, b) => a.createdTime < b.createdTime ? 1 : -1); }
    return list;
  }

  // ---------- Thẻ ảnh / video ----------
  const FACE = { on: false, desc: null, api: null, cache: new Map(), hits: new Map(), run: 0, done: 0, total: 0, scanning: false };
  // Thả tim chọn ảnh (album của thợ chụp): nhớ trên điện thoại khách, gửi danh sách tên ảnh cho thợ
  const HEART = P.r === '1' || P.h === '1';
  const FAV = { ids: new Set((() => { try { return JSON.parse(localStorage.getItem('fav:' + folder) || '[]'); } catch { return []; } })()), only: false };
  let PICK = null;   // trạm in: chỉ hiện ảnh đã in / chưa in
  const list = () => kind === 'video' || !PICK ? list0() : list0().filter(PICK);
  const list0 = () => kind === 'video' ? vids : FAV.only ? imgs.filter(f => FAV.ids.has(f.id)) : FACE.on ? imgs.filter(f => FACE.hits.has(f.id)) : imgs;
  function imgTile(f, fresh) {
    const el = document.createElement('a');
    el.className = 'tile'; el.href = '#p=' + f.id; el.dataset.id = f.id; el.style.aspectRatio = ratio(f);
    el.innerHTML = `<span class="sk"></span><img alt="" loading="lazy" decoding="async"><span class="hov"><span><svg viewBox="0 0 24 24"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg></span></span>${fresh ? '<span class="new">MỚI</span>' : ''}${HEART ? '<button class="fav" aria-label="Thích"><svg viewBox="0 0 24 24"><path d="M12 20.3s-7.6-4.6-9.3-9.4C1.6 7.6 3.6 4.5 6.9 4.5c2 0 3.4 1.1 5.1 3 1.7-1.9 3.1-3 5.1-3 3.3 0 5.3 3.1 4.2 6.4-1.7 4.8-9.3 9.4-9.3 9.4z"/></svg></button>' : ''}`;
    if (HEART) { el.classList.toggle('faved', FAV.ids.has(f.id)); el.querySelector('.fav').onclick = e => { e.preventDefault(); e.stopPropagation(); favToggle(f.id); }; }
    const img = el.querySelector('img'), src = thumb(f, GRID_W);
    img.onload = () => { img.classList.add('ok'); loaded.add(src); el.querySelector('.sk')?.remove(); el.style.aspectRatio = ''; };
    img.onerror = () => { const n = +(img.dataset.retry || 0) + 1; img.dataset.retry = n; if (n <= 4) setTimeout(() => { img.src = src + (n % 2 ? '-rw' : '') + '#r' + n; }, 1200 * n); else el.remove(); };
    img.src = src;
    el.onclick = e => { e.preventDefault(); openLb(list().findIndex(x => x.id === f.id)); };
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
    faceUi();
    if (FACE.on && kind === 'image') { $('state').innerHTML = L.length || FACE.scanning ? '' : '<h3>Chưa thấy ảnh nào có bạn</h3>Thử chụp lại selfie rõ mặt, đủ sáng — hoặc xem tất cả ảnh.'; counts(); return; }
    $('state').innerHTML = L.length ? '' : none
      ? '<div class="ico"><svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="14" rx="2.5"/><circle cx="8.5" cy="10" r="1.6"/><path d="m4 17 5-5 4 4 2.5-2.5L20 17"/></svg></div><h3>Album đang chờ những khoảnh khắc đầu tiên</h3>Ảnh sẽ tự xuất hiện ngay khi được chụp — giữ trang này mở nhé.'
      : kind === 'video' ? '<h3>Chưa có video</h3>Video từ booth sẽ hiện ở đây.' : '<h3>Chưa có ảnh</h3>Ảnh từ booth sẽ hiện ở đây.';
    if (PICK && !L.length && kind === 'image' && imgs.length) $('state').innerHTML = '<h3>Không có ảnh nào ở mục này</h3>Bấm “Tất cả” để xem lại toàn bộ ảnh.';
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
    $('tbCount').textContent = kind === 'video' ? vids.length + ' video' : FACE.on ? FACE.hits.size + ' ảnh có bạn' : imgs.length + ' ảnh';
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
        render(); hero(); favUi();
        if (P.p) { const iv = ONLY === 'image' ? -1 : vids.findIndex(f => f.id === P.p), ii = ONLY === 'video' ? -1 : imgs.findIndex(f => f.id === P.p); if (iv >= 0) { kind = 'video'; render(); openLb(iv); } else if (ii >= 0) { kind = 'image'; render(); openLb(ii); } }
      } else {
        const fresh = all.filter(f => !seen.has(f.id));
        if (fresh.length) {
          fresh.forEach(f => seen.add(f.id));
          imgs = nImgs; vids = nVids;
          const mine = fresh.filter(f => isVideo(f) === (kind === 'video') && (isVideo(f) || !PICK || PICK(f)));
          if (FACE.on) { faceScan(); counts(); hero(); return; }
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
  function schedule() { clearTimeout(timer); timer = setTimeout(async () => { if (!document.hidden && !firstLoad) await load(); schedule(); }, CFG.refresh || (DEEP ? 60000 : 20000)); }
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
    Z.reset(); idx = i; const f = L[i];
    const t = $('lbTrack'); t.classList.remove('anim'); t.style.transform = 'translateX(-100%)';
    t.innerHTML = slideHtml(L[i - 1], false) + slideHtml(f, true) + slideHtml(L[i + 1], false);
    wire(t.children[1]); $('lbZoom').style.visibility = isVideo(f) ? 'hidden' : '';
    $('lbCount').textContent = `${i + 1} / ${L.length}`;
    $('lbDown').href = download(f); $('lbDownTxt').textContent = isVideo(f) ? 'Tải video' : 'Tải ảnh';
    $('lbFav').hidden = !HEART || isVideo(f); $('lbFav').classList.toggle('on', FAV.ids.has(f.id));
    $('lbPrev').style.visibility = i > 0 ? '' : 'hidden'; $('lbNext').style.visibility = i < L.length - 1 ? '' : 'hidden';
    // tải trước ảnh nét 2 tấm mỗi bên → vuốt qua là hiện ngay
    [i + 1, i - 1, i + 2, i - 2].forEach(k => { const n = L[k]; if (n && !isVideo(n)) preload(thumb(n, FULL_W)); });
    history.replaceState(null, '', '#' + new URLSearchParams({ ...P, p: f.id }).toString());
    prepFile(f);
    if (IN) window.ALBUM_BRIDGE?.onShow?.(f);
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
  // ---------- Phóng to / thu nhỏ (zoom.js) ----------
  const Z = window.PhotoZoom(st, {
    max: 6, target: () => { const s = $('lbTrack').children[1]; return s && s.querySelector('img') && !s.querySelector('video') ? s : null; },
    size: (W, H) => window.PhotoZoom.fit([...$('lbTrack').children[1].querySelectorAll('img')].find(i => i.naturalWidth), W - 20, H),
    pinch: () => { drag = false; snap(); }, change: k => { $('lbZPct').textContent = Math.round(k * 100) + '%'; if (k > 1.6) sharp(); },
  });
  // Phóng lớn thì tải thêm bản nét hơn, xong mới thay ảnh
  function sharp() {
    const f = L[idx], s = $('lbTrack').children[1], im = s?.querySelector('img:not(.lo):not(.hi)'); if (!f || !im || im.dataset.sharp) return; im.dataset.sharp = 1;
    const big = new Image(); big.referrerPolicy = im.referrerPolicy; big.onload = () => { if (im.isConnected && big.naturalWidth > im.naturalWidth) { const w = im.clientWidth, h = im.clientHeight; im.style.width = w + 'px'; im.style.height = h + 'px'; im.src = big.src; } }; big.src = thumb(f, 3200);
  }
  $('lbZIn').onclick = () => Z.step(1); $('lbZOut').onclick = () => Z.step(-1); $('lbZPct').onclick = () => Z.reset(true);
  addEventListener('keydown', e => { if ($('lb').hidden || e.metaKey || e.ctrlKey) return; if (e.key === '+' || e.key === '=') Z.step(1); else if (e.key === '-') Z.step(-1); else if (e.key === '0') Z.reset(true); });
  $('lbShare').onclick = async () => {
    const f = L[idx]; if (!f) return; const url = IN ? pubUrl(f.id) : location.href;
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
    const u = pubUrl(f.id);
    window.QRCode.toDataURL(u, { margin: 1, width: 640, errorCorrectionLevel: 'M', color: { dark: '#0B2233', light: '#ffffff' } }, (e, png) => {
      if (e) return toast('Chưa tạo được mã QR');
      $('qrImg').innerHTML = '<img alt="Mã QR" src="' + png + '">'; $('qrH').textContent = isVideo(f) ? 'Quét để lấy video này' : 'Quét để lấy ảnh này'; $('qrBox').hidden = false;
    });
  };
  $('qrClose').onclick = () => { $('qrBox').hidden = true; };
  $('qrBox').addEventListener('click', e => { if (e.target === $('qrBox')) $('qrBox').hidden = true; });
  let tt; function toast(m) { const t = $('toast'); t.textContent = m; t.hidden = false; clearTimeout(tt); tt = setTimeout(() => { t.hidden = true; }, 2600); }

  // ---------- Tìm ảnh của tôi bằng selfie (nhận diện chạy ngay trên điện thoại, không gửi ảnh đi) ----------
  // Khoảng cách khuôn mặt (nhỏ = giống). Lượt 1 so với selfie; lượt 2 lấy các ảnh đã chắc chắn làm mẫu thêm
  // (bắt được ảnh nghiêng mặt), chỉ với mặt đủ to để không nhầm người trong ảnh đông.
  const TH = 0.42, TH2 = 0.43, MIN_W = 40, BIG_W = 75;
  function faceUi() {
    const can = ONLY !== 'video' && kind === 'image' && imgs.length > 0;
    $('findBtn').hidden = !can; $('ctaFace').hidden = ONLY === 'video' || !imgs.length;
    $('findBtn').classList.toggle('on', FACE.on);
    $('fbar').hidden = !(FACE.on && kind === 'image');
    if (!FACE.on) return;
    const n = FACE.hits.size;
    $('fbT').textContent = FACE.scanning ? 'Đang tìm ảnh có bạn…' : n ? `Tìm thấy ${n} ảnh có bạn` : 'Chưa thấy ảnh nào có bạn';
    $('fbS').textContent = FACE.scanning ? `Đã xem ${FACE.done}/${FACE.total} ảnh${n ? ' · thấy ' + n : ''}` : n ? 'Bấm vào ảnh để xem lớn và tải về' : 'Thử selfie rõ mặt, nhìn thẳng, đủ sáng';
    $('fbProgW').hidden = !FACE.scanning; $('fbProg').style.width = (FACE.total ? FACE.done / FACE.total * 100 : 0) + '%';
  }
  function sheet(on) { $('fsheet').hidden = !on; document.body.style.overflow = on ? 'hidden' : ''; if (on) { $('fsSt').hidden = true; $('fsBtns').hidden = false; } }
  function sheetSt(t, err) { $('fsSt').hidden = !t; $('fsSt').classList.toggle('err', !!err); $('fsSt').querySelector('.spin').hidden = !!err; $('fsStT').textContent = t || ''; }
  async function faceLib() {
    if (FACE.api) return FACE.api;
    const fa = await import('./face/face-api.esm.js');
    try { await fa.tf.setBackend('webgl'); } catch { } await fa.tf.ready();
    const base = new URL('face/', location.origin + location.pathname).href;
    await Promise.all([fa.nets.tinyFaceDetector.loadFromUri(base), fa.nets.faceLandmark68TinyNet.loadFromUri(base), fa.nets.faceRecognitionNet.loadFromUri(base)]);
    return (FACE.api = fa);
  }
  const loadImg = (src, cors) => new Promise((ok, no) => { const i = new Image(); if (cors) i.crossOrigin = 'anonymous'; i.decoding = 'async'; const t = setTimeout(() => no(Error('timeout')), 25000); i.onload = () => { clearTimeout(t); ok(i); }; i.onerror = () => { clearTimeout(t); no(Error('img')); }; i.src = src; });
  const detect = (img, size) => FACE.api.detectAllFaces(img, new FACE.api.TinyFaceDetectorOptions({ inputSize: size, scoreThreshold: 0.45 })).withFaceLandmarks(true).withFaceDescriptors();
  // Chỉ mục khuôn mặt quét sẵn trên Mac (#i = tệp, #k = khoá): tải vài trăm KB thay vì cả nghìn ảnh
  const IDX = { p: null, n: 0 };
  function loadIndex() {
    if (IDX.p) return IDX.p;
    const id = (P.i || '').replace(/[^\w-]/g, ''), key = P.k || '';
    if ((!id || !key) && !TEST?.index) return (IDX.p = Promise.resolve(0));
    return (IDX.p = (async () => {
      try {
        const buf = new Uint8Array(TEST?.index ? await TEST.index() : await (await fetch('https://drive.usercontent.google.com/download?id=' + id + '&export=download')).arrayBuffer());
        if (String.fromCharCode(...buf.slice(0, 4)) !== 'DNX1') return 0;
        const raw = Uint8Array.from(atob((TEST?.key || key).replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
        const k = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['decrypt']);
        const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: buf.slice(4, 16) }, k, buf.slice(16));
        const j = JSON.parse(new TextDecoder().decode(plain)); let n = 0;
        for (const [fid, b64] of Object.entries(j.m || {})) {
          const b = Uint8Array.from(atob(b64), c => c.charCodeAt(0)), list = [];
          for (let i = 0; i < b[0]; i++) { const o = 1 + i * 129, d = new Float32Array(128); for (let q = 0; q < 128; q++) { const v = b[o + 1 + q]; d[q] = (v > 127 ? v - 256 : v) / 400; } list.push({ d, w: b[o] * 4 }); }
          if (!FACE.cache.has(fid)) FACE.cache.set(fid, list); n++;
        }
        IDX.n = n; return n;
      } catch { return 0; }
    })());
  }
  async function useSelfie(file) {
    if (!file) return;
    $('fsBtns').hidden = true;
    try {
      sheetSt(FACE.api ? 'Đang đọc khuôn mặt…' : 'Đang tải bộ nhận diện (lần đầu ~8 MB)…');
      const idxP = loadIndex();
      await faceLib();
      sheetSt('Đang khởi động bộ nhận diện… lần đầu có thể mất 10–40 giây');
      const url = URL.createObjectURL(file), im = await loadImg(url), k = Math.min(1, 1100 / Math.max(im.naturalWidth, im.naturalHeight));
      const c = document.createElement('canvas'); c.width = Math.round(im.naturalWidth * k); c.height = Math.round(im.naturalHeight * k); c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
      let found = await detect(c, 416); if (!found.length) found = await detect(c, 608);
      if (!found.length) { sheetSt('Không thấy khuôn mặt trong ảnh — thử lại ảnh rõ mặt, đủ sáng.', true); $('fsBtns').hidden = false; return; }
      const me = found.reduce((a, b) => b.detection.box.area > a.detection.box.area ? b : a);
      const b = me.detection.box, pad = b.width * 0.35, f = document.createElement('canvas'); f.width = f.height = 160;
      f.getContext('2d').drawImage(c, b.x - pad, b.y - pad, b.width + pad * 2, b.height + pad * 2, 0, 0, 160, 160);
      $('fbSelf').src = f.toDataURL('image/jpeg', 0.85);
      sheetSt('Đang tải chỉ mục tìm nhanh…'); await idxP;
      FACE.desc = me.descriptor; FACE.on = true; FACE.hits = new Map(); kind = 'image';
      sheet(false); render(); window.scrollTo({ top: $('bar').offsetTop, behavior: 'smooth' });
      faceScan(true);
    } catch (e) { sheetSt('Chưa chạy được tính năng này trên máy bạn. Hãy thử lại hoặc xem tất cả ảnh.', true); $('fsBtns').hidden = false; }
  }
  let faceT = 0; const renderSoon = () => { clearTimeout(faceT); faceT = setTimeout(() => { if (FACE.on && $('lb').hidden) render(); else faceUi(); }, 350); };
  const dist = (a, b) => FACE.api.euclideanDistance(a, b);
  // Bộ nhớ trên điện thoại khách: kết quả nhận diện từng ảnh (lần tìm sau không phải quét lại)
  const IDB = (() => { let db; const open = () => db || (db = new Promise(ok => { try { const r = indexedDB.open('datnt-face', 1); r.onupgradeneeded = () => r.result.createObjectStore('f'); r.onsuccess = () => ok(r.result); r.onerror = () => ok(null); } catch { ok(null); } }));
    return {
      async get(k) { const d = await open(); if (!d) return null; return new Promise(ok => { const q = d.transaction('f').objectStore('f').get(k); q.onsuccess = () => ok(q.result || null); q.onerror = () => ok(null); }); },
      async put(k, v) { const d = await open(); if (!d) return; try { d.transaction('f', 'readwrite').objectStore('f').put(v, k); } catch { } },
    };
  })();
  const pack = list => list.map(x => ({ d: Array.from(x.d), w: x.w })), unpack = list => list.map(x => ({ d: Float32Array.from(x.d), w: x.w }));
  async function faceScan(restart) {
    if (FACE.scanning && !restart) return;
    const run = ++FACE.run, todo = imgs.slice(), refs = [];
    FACE.scanning = true; FACE.total = todo.length; FACE.done = 0; faceUi();
    const W = DEEP ? 900 : 1000, size = DEEP ? 512 : 608, load = f => loadImg(thumb(f, W), !TEST).catch(() => null);
    let next = todo[0] ? load(todo[0]) : null;   // tải sẵn ảnh kế tiếp trong lúc nhận diện ảnh hiện tại
    for (let k = 0; k < todo.length; k++) {
      const f = todo[k], cur = next; next = null;
      if (run !== FACE.run || !FACE.on) return;
      let list = FACE.cache.get(f.id);
      if (!list) { const kept = await IDB.get(f.id); if (kept) { list = unpack(kept); FACE.cache.set(f.id, list); } }
      if (!list) {
        const im = await (cur || load(f)); if (todo[k + 1]) next = load(todo[k + 1]);
        try { list = im ? (await detect(im, size)).filter(d => d.detection.box.width >= MIN_W).map(d => ({ d: d.descriptor, w: d.detection.box.width })) : null; } catch { list = null; }
        if (list) { FACE.cache.set(f.id, list); IDB.put(f.id, pack(list)); }
      } else if (todo[k + 1] && !FACE.cache.has(todo[k + 1].id)) next = load(todo[k + 1]);
      if (run !== FACE.run) return;
      if (list && list.length) {
        const best = list.reduce((a, x) => dist(x.d, FACE.desc) < dist(a.d, FACE.desc) ? x : a), d = dist(best.d, FACE.desc);
        if (d < TH) { FACE.hits.set(f.id, d); if (refs.length < 12) refs.push(best.d); renderSoon(); }
      }
      FACE.done++; faceUi();
      await new Promise(r => setTimeout(r, 0));
    }
    // Lượt 2: so các mặt đủ to còn lại với những ảnh đã chắc là bạn
    if (refs.length) for (const f of todo) {
      if (run !== FACE.run) return;
      if (FACE.hits.has(f.id)) continue;
      const big = (FACE.cache.get(f.id) || []).filter(x => x.w >= BIG_W); if (!big.length) continue;
      const d = Math.min(...big.flatMap(x => refs.map(r => dist(x.d, r))));
      if (d < TH2) FACE.hits.set(f.id, d);
    }
    FACE.scanning = false; render();
  }
  function faceOff() { FACE.on = false; FACE.run++; FACE.scanning = false; render(); }
  $('findBtn').onclick = () => { if (FACE.on) { window.scrollTo({ top: $('bar').offsetTop, behavior: 'smooth' }); return; } sheet(true); };
  $('ctaFace').onclick = () => sheet(true);
  $('fsClose').onclick = () => sheet(false);
  $('fsheet').addEventListener('click', e => { if (e.target === $('fsheet')) sheet(false); });
  $('fsCam').onchange = e => { useSelfie(e.target.files[0]); e.target.value = ''; };
  // Camera ngay trong trang: getUserMedia (camera trước). Không được thì mở ô chụp ảnh của máy.
  const CAM = { stream: null, facing: 'user' };
  async function camOpen() {
    if (!navigator.mediaDevices?.getUserMedia) { $('fsCam').click(); return; }
    try {
      CAM.stream?.getTracks().forEach(t => t.stop());
      CAM.stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: CAM.facing, width: { ideal: 1280 }, height: { ideal: 1280 } }, audio: false });
    } catch (e) {
      if (e && e.name === 'NotAllowedError') sheetSt('Chưa cho phép dùng camera — bấm “Cho phép” khi trình duyệt hỏi, hoặc chọn ảnh có sẵn.', true);
      $('fsCam').click(); return;
    }
    const v = $('scamV'); v.srcObject = CAM.stream; $('scam').hidden = false; $('scam').classList.toggle('back', CAM.facing !== 'user'); document.body.style.overflow = 'hidden';
    try { await v.play(); } catch { }
  }
  function camClose() { CAM.stream?.getTracks().forEach(t => t.stop()); CAM.stream = null; $('scam').hidden = true; $('scamV').srcObject = null; }
  $('fsCamBtn').onclick = () => camOpen();
  $('scamX').onclick = () => { camClose(); document.body.style.overflow = $('fsheet').hidden ? '' : 'hidden'; };
  $('scamFlip').onclick = () => { CAM.facing = CAM.facing === 'user' ? 'environment' : 'user'; camOpen(); };
  $('scamShot').onclick = () => {
    const v = $('scamV'); if (!v.videoWidth) return;
    const c = document.createElement('canvas'); c.width = v.videoWidth; c.height = v.videoHeight; const g = c.getContext('2d');
    if (CAM.facing === 'user') { g.translate(c.width, 0); g.scale(-1, 1); }
    g.drawImage(v, 0, 0);
    c.toBlob(b => { camClose(); useSelfie(new File([b], 'selfie.jpg', { type: 'image/jpeg' })); }, 'image/jpeg', 0.92);
  };
  $('fsPick').onchange = e => { useSelfie(e.target.files[0]); e.target.value = ''; };
  $('fbAgain').onclick = () => sheet(true);
  $('fbAll').onclick = faceOff;
  if (TEST) window.__faceTest = async src => { const r = await fetch(src); await useSelfie(new File([await r.blob()], 'selfie.jpg', { type: 'image/jpeg' })); };

  // ---------- Thả tim ----------
  function favToggle(id) {
    const on = !FAV.ids.has(id); if (on) FAV.ids.add(id); else FAV.ids.delete(id);
    try { localStorage.setItem('fav:' + folder, JSON.stringify([...FAV.ids])); } catch { }
    for (const t of document.querySelectorAll('.tile[data-id="' + id + '"]')) { t.classList.toggle('faved', on); const b = t.querySelector('.fav'); if (on && b) { b.classList.remove('pop'); void b.offsetWidth; b.classList.add('pop'); } }
    if (L[idx]?.id === id) $('lbFav').classList.toggle('on', on);
    if (on && navigator.vibrate) navigator.vibrate(12);
    if (FAV.only && !on && $('lb').hidden) render();
    favUi();
  }
  function favUi() {
    const n = [...FAV.ids].filter(id => imgs.some(f => f.id === id)).length;
    $('favBar').hidden = !HEART || (!n && !FAV.only); $('favN').textContent = n; $('favN2').textContent = n;
    $('favView').textContent = FAV.only ? 'Tất cả' : 'Xem'; $('fbar').classList.toggle('fav-mode', FAV.only);
  }
  const stem = n => String(n || '').replace(/\.[^.]+$/, '');
  function favMessage() {
    const who = $('favWho').value.trim(), names = imgs.filter(f => FAV.ids.has(f.id)).map(f => stem(f.name)).filter(Boolean).sort();
    const code = btoa(unescape(encodeURIComponent(JSON.stringify({ a: folder.slice(0, 12), w: who, f: names })))).replace(/=+$/, '');
    return `❤ ẢNH CHỌN — ${title}\n${who ? 'Người chọn: ' + who + '\n' : ''}Số ảnh: ${names.length}\n\n${names.join(', ')}\n\n#DATNT-CHON ${code}`;
  }
  $('lbFav').onclick = () => { const f = L[idx]; if (f) favToggle(f.id); };
  $('favView').onclick = () => { FAV.only = !FAV.only; if (FAV.only) { FACE.on = false; kind = 'image'; } render(); favUi(); window.scrollTo({ top: $('bar').offsetTop, behavior: 'smooth' }); };
  $('favSend').onclick = () => { $('favWho').value = localStorage.getItem('favWho') || ''; $('favSheet').hidden = false; };
  $('favClose').onclick = () => { $('favSheet').hidden = true; };
  $('favSheet').addEventListener('click', e => { if (e.target === $('favSheet')) $('favSheet').hidden = true; });
  $('favWho').oninput = () => localStorage.setItem('favWho', $('favWho').value.trim());
  $('favShare').onclick = async () => {
    const text = favMessage();
    if (navigator.share) { try { await navigator.share({ text }); return; } catch (e) { if (e.name === 'AbortError') return; } }
    try { await navigator.clipboard.writeText(text); toast('Đã sao chép — dán vào Zalo / Messenger gửi thợ ảnh'); } catch { prompt('Sao chép tin nhắn này gửi thợ ảnh:', text); }
  };
  $('favCopy').onclick = async () => { const text = favMessage(); try { await navigator.clipboard.writeText(text); toast('Đã sao chép danh sách ảnh'); } catch { prompt('Sao chép tin nhắn này gửi thợ ảnh:', text); } };
  if (TEST) window.__favMsg = favMessage;

  // ---------- Trạm in (chỉ khi mở bằng link nhân viên) ----------
  if (IN) {
    window.ALBUM_BRIDGE = { dir: IN, API: TEST?.api || API, CFG, toast, thumb, current: () => $('lb').hidden ? null : L[idx], imgs: () => imgs, pick: fn => { PICK = fn; render(); }, TEST_PRINT: TEST?.print };
    const c = document.createElement('link'); c.rel = 'stylesheet'; c.href = 'in.css?v=2'; document.head.append(c);
    const s = document.createElement('script'); s.src = 'in.js?v=3'; document.body.append(s);
  }

  // ---------- Bắt đầu ----------
  render();
  if (!folder) { load(); return; }
  $('state').innerHTML = '<div class="spin"></div>Đang mở album…';
  load().then(schedule);
})();
