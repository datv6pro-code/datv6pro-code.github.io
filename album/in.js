'use strict';
// TRẠM IN trong trang album. Chỉ chạy khi mở bằng link nhân viên (#in = thư mục lệnh in trên Drive).
// App booth đặt từng lệnh in thành 1 tệp ảnh đã ghép sẵn, tên: in~<giờ ms>~<số bản>~<p|l|s>~<nhãn>.jpg
// Laptop này đọc thư mục đó rồi in ra máy in mặc định. Chrome mở với --kiosk-printing thì in luôn, không hỏi.
(() => {
  const A = window.ALBUM_BRIDGE; if (!A) return;
  const DIR = A.dir, KEY = A.CFG.key, API = A.API, LS = 'in:' + DIR;
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  // done: { mã lệnh: 'run' | 'ok' | 'skip' | 'old' | 'unsure' }. Lệnh có sẵn từ trước khi mở trạm lần đầu = 'old', không tự in.
  let st = { auto: true, page: 'p', done: {}, known: false }, first = true;
  // cnt: số tấm đã in ra của từng ảnh. '#mã ảnh' = in từ album, 'nhãn' = in từ app booth (nhãn lấy từ tên ảnh)
  const read = () => { try { st = { ...st, ...JSON.parse(localStorage.getItem(LS) || '{}') }; } catch { } };
  const save = () => { if (main) try { localStorage.setItem(LS, JSON.stringify(st)); } catch { } };
  read();
  let jobs = [], queue = [], busy = false, err = '', asks = false, main = false, other = false;
  const STALE = 3 * 3600e3;

  const dock = document.createElement('div'); dock.className = 'in-dock'; document.body.append(dock);
  dock.innerHTML = '<div class="in-st"><b id="inT">Trạm in</b><span id="inS">Đang kết nối…</span></div><button id="inAuto"></button><button id="inOpen">Hàng đợi</button>';
  const pan = document.createElement('aside'); pan.className = 'in-pan'; pan.hidden = true; document.body.append(pan);
  pan.innerHTML = `<header><h3>Hàng đợi in</h3><button id="inX">Đóng</button></header><p class="in-tip" id="inTip"></p>
    <div class="in-opt"><label>Chiều giấy <select id="inPage"><option value="p">Dọc 4×6 (tự xoay ảnh ngang)</option><option value="l">Ngang 6×4 (tự xoay ảnh dọc)</option><option value="auto">Theo ảnh</option></select></label><button id="inTest">In thử</button></div><div class="in-list" id="inList"></div>`;
  document.body.classList.add('in-mode');
  const $ = id => document.getElementById(id);

  // ---------- Đọc lệnh in ----------
  const NAME = /^in~(\d{13})~(\d{1,2})~([pls])~(.*)\.jpg$/;
  async function poll() {
    try {
      const u = new URL(API + '/files'); u.searchParams.set('q', `'${DIR}' in parents and trashed = false`); u.searchParams.set('fields', 'files(id,name,size,description)'); u.searchParams.set('orderBy', 'createdTime desc'); u.searchParams.set('pageSize', '200'); u.searchParams.set('key', KEY);
      const r = await fetch(u, { cache: 'no-store', signal: AbortSignal.timeout(15000) }); if (!r.ok) throw Error('http ' + r.status);
      const raw = (await r.json()).files || []; if (main) report(raw);
      const l = raw.map(f => { const m = NAME.exec(f.name); return m && +f.size > 0 ? { id: f.id, at: +m[1], n: Math.max(1, Math.min(30, +m[2])), kind: m[3], label: m[4].trim() } : null; }).filter(Boolean).sort((a, b) => a.at - b.at);
      jobs = l; err = '';
      const ids = new Set(l.map(j => j.id)); let cut = false;
      for (const k in st.done) if (!ids.has(k) && Object.keys(st.done).length > 500) { delete st.done[k]; cut = true; } if (cut) save();
      if (main) {
        // Lượt đọc đầu: bỏ qua lệnh cũ. Lệnh tới khi trang đang mở thì luôn in, dù đồng hồ laptop sai giờ.
        if (first) { for (const j of l) if (!st.done[j.id] && (!st.known || Date.now() - j.at > STALE)) st.done[j.id] = 'old'; st.known = true; first = false; if (!st.cnt) { st.cnt = {}; for (const j of l) if (st.done[j.id] === 'ok') bump(j.label, j.n); } save(); }
        if (st.auto) for (const j of l) if (!st.done[j.id] && !queue.some(q => q.key === j.id)) queue.push({ key: j.id, id: j.id, n: j.n, label: j.label });
      }
    } catch { err = navigator.onLine === false ? 'Mất mạng, đang chờ kết nối lại' : 'Chưa đọc được lệnh in, đang thử lại'; }
    paint(); run();
  }

  // Báo ngược về booth: mỗi lệnh in và mỗi tệp "nhịp" kèm một phiếu ghi dùng một lần (đường dẫn tải lên của Drive)
  const told = {}, UP = A.TEST_PRINT ? location.origin + '/upload/' : 'https://www.googleapis.com/upload/drive/v3/files?';
  async function tell(u) {
    if (!u || !u.startsWith(UP) || told[u] === true || told[u] >= 5) return; const n = told[u] || 0; told[u] = true;
    try { const r = await fetch(u, { method: 'PUT', body: 'ok', headers: { 'Content-Type': 'text/plain' }, signal: AbortSignal.timeout(15000) }); if (!r.ok) throw 0; } catch { told[u] = n + 1; }
  }
  function report(raw) { for (const f of raw) if (f.description && (/^nhip~/.test(f.name) || (/^in~/.test(f.name) && st.done[f.id] === 'ok' && first === false))) tell(f.description); }

  // ---------- In ----------
  async function bytes(id) {
    for (const u of [`${API}/files/${id}?alt=media&key=${KEY}`, `https://drive.usercontent.google.com/download?id=${id}&export=download`]) {
      try { const r = await fetch(u, { signal: AbortSignal.timeout(60000) }); if (r.ok) { const b = await r.blob(); if (b.size > 1000) return b; } } catch { }
    }
    throw Error('Chưa tải được ảnh');
  }
  // Xoay ảnh cho đúng chiều giấy; ảnh khác tỉ lệ thì chừa viền trắng chứ không cắt
  async function sheet(blob) {
    const url = URL.createObjectURL(blob), im = new Image(); im.src = url; await im.decode();
    const land = im.naturalWidth > im.naturalHeight, want = st.page === 'auto' ? land : st.page === 'l';
    if (land === want) return { url, land: want };
    const c = document.createElement('canvas'); c.width = im.naturalHeight; c.height = im.naturalWidth; const g = c.getContext('2d'); g.translate(c.width, 0); g.rotate(Math.PI / 2); g.drawImage(im, 0, 0);
    URL.revokeObjectURL(url); const b = await new Promise(ok => c.toBlob(ok, 'image/jpeg', 0.97)); return { url: URL.createObjectURL(b), land: want };
  }
  async function print(blob, n) {
    const s = await sheet(blob), W = s.land ? 6 : 4, H = s.land ? 4 : 6;
    const f = document.createElement('iframe'); f.className = 'in-frame'; f.style.cssText = 'position:fixed;left:-9999px;top:0;width:600px;height:900px;border:0'; document.body.append(f);
    const d = f.contentDocument; d.open();
    d.write(`<!DOCTYPE html><html><head><title>KEYMOMENT MEDIA in anh</title><style>@page{size:${W}in ${H}in;margin:0}html,body{margin:0;padding:0;background:#fff}div{width:${W}in;height:${H - 0.01}in;overflow:hidden;break-after:page;break-inside:avoid}div:last-child{break-after:auto}img{display:block;width:100%;height:100%;object-fit:contain}</style></head><body>${`<div><img src="${s.url}"></div>`.repeat(n)}</body></html>`); d.close();
    await Promise.all([...d.images].map(i => i.decode())); await new Promise(r => setTimeout(r, 150));
    const t = Date.now(); if (A.TEST_PRINT) await A.TEST_PRINT(f, n); else await new Promise(ok => { const end = () => { clearTimeout(x); ok(); }, x = setTimeout(end, 120000); f.contentWindow.addEventListener('afterprint', end, { once: true }); f.contentWindow.focus(); f.contentWindow.print(); });
    asks = !A.TEST_PRINT && Date.now() - t > 6000; // hộp in mở ra chờ bấm = Chrome chưa ở chế độ tự in
    setTimeout(() => { URL.revokeObjectURL(s.url); f.remove(); }, 60000);
  }
  async function run() {
    if (busy) return; busy = true;
    while (queue.length) {
      const q = queue[0]; let done = false;
      try {
        paint(q.key); const b = q.blob || await bytes(q.id);
        if (q.key) { st.done[q.key] = 'run'; save(); }
        await print(b, q.n); done = true; if (q.key) st.done[q.key] = 'ok'; bump(q.key ? q.label : q.id && '#' + q.id, q.n); save();
      } catch (e) { if (q.key && st.done[q.key] === 'run') { st.done[q.key] = 'unsure'; save(); done = true; } else { q.tries = (q.tries || 0) + 1; err = e.message + ', đang thử lại'; if (!q.key && q.tries > 2) { done = true; A.toast(e.message); } } }
      queue.shift(); if (!done) { queue.push(q); break; } // lỗi tải: để lượt sau thử lại
      await new Promise(r => setTimeout(r, 400));
    }
    busy = false; paint();
  }
  const add = q => { if (!main) { A.toast('Trạm in đang mở ở tab khác'); return false; } queue.push(q); run(); return true; };

  // ---------- Đã in bao nhiêu tấm ----------
  function bump(k, n) { if (k) { st.cnt ||= {}; st.cnt[k] = (st.cnt[k] || 0) + n; } }
  // Tên ảnh trên Drive → nhãn lệnh in (phải giống tidy() trong core/webprint.cjs của app booth)
  const tidy = s => String(s || '').replace(/\.[^.]+$/, '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[đĐ]/g, 'd').replace(/[^\w .-]+/g, ' ').trim();
  const labels = f => { const t = tidy(f.name); return t.length <= 60 ? [t] : [(t.slice(0, 24) + ' ' + t.slice(-35)).trim(), t.slice(0, 60).trim()]; };
  let info = new Map(), total = 0;   // mã ảnh → { n: đã in, w: 'run' | 'wait' | '' }
  function tally() {
    const by = new Map(); info = new Map(); total = 0;
    const all = A.imgs(); for (const f of all) for (const k of labels(f)) if (k) by.set(k, by.has(k) ? null : f.id);   // null = nhiều ảnh trùng tên: không đoán bừa
    const get = id => { let x = info.get(id); if (!x) info.set(id, x = { n: 0, w: '' }); return x; }, has = new Set(all.map(f => f.id));
    for (const k in st.cnt || {}) { const id = k[0] === '#' ? k.slice(1) : by.get(k); total += st.cnt[k]; if (id && has.has(id)) get(id).n += st.cnt[k]; }
    queue.forEach((q, i) => { const id = q.key ? by.get(q.label) : q.id; if (id && has.has(id)) { const x = get(id); if (x.w !== 'run') x.w = i === 0 && busy ? 'run' : 'wait'; } });
    for (const j of jobs) if (!st.done[j.id]) { const id = by.get(j.label); if (id) get(id).w ||= 'wait'; }
  }
  const ICO = '<svg viewBox="0 0 24 24"><path d="M7 9V4h10v5M7 17H5.5A1.5 1.5 0 0 1 4 15.5v-5A1.5 1.5 0 0 1 5.5 9h13a1.5 1.5 0 0 1 1.5 1.5v5a1.5 1.5 0 0 1-1.5 1.5H17"/><path d="M7 14h10v6H7z"/></svg>';
  const flt = document.createElement('div'); flt.className = 'in-flt'; $('grid').before(flt);
  flt.innerHTML = '<div class="in-seg"><button data-f="">Tất cả <i></i></button><button data-f="yes">Đã in <i></i></button><button data-f="no">Chưa in <i></i></button></div><span></span>';
  let view = '', mark = '', fsig = '';
  const inView = f => !view || (view === 'yes') === ((info.get(f.id)?.n || 0) > 0);
  flt.onclick = e => { const b = e.target.closest('button'); if (!b || b.dataset.f === view) return; view = b.dataset.f; tally(); A.pick(view ? inView : null); stamp(true); };
  const lbN = document.createElement('span'); lbN.className = 'in-lbn'; $('lbCount').after(lbN);
  function stamp(force) {
    tally(); const all = A.imgs(), yes = all.filter(f => info.get(f.id)?.n > 0), sum = yes.reduce((a, f) => a + info.get(f.id).n, 0);
    // đang lọc mà danh sách đổi (vừa in xong) thì xếp lại, trừ lúc đang xem lớn
    const s = view + yes.map(f => f.id).join(); if (view && fsig && s !== fsig && $('lb').hidden) A.pick(inView); if ($('lb').hidden || !view) fsig = s;
    const c = { '': all.length, yes: yes.length, no: all.length - yes.length }; for (const b of flt.querySelectorAll('button')) { b.classList.toggle('on', b.dataset.f === view); b.querySelector('i').textContent = c[b.dataset.f]; }
    flt.lastElementChild.textContent = sum ? `Đã in ra ${sum} tấm` : 'Chưa in tấm nào'; flt.lastElementChild.title = total > sum ? `Laptop này đã in tổng cộng ${total} tấm, gồm cả ảnh không còn trong album` : '';
    const m = JSON.stringify([...info]); if (force || m !== mark) { mark = m; for (const el of $('grid').children) tag(el); }
    const f = A.current(), x = f && info.get(f.id); lbN.innerHTML = x && (x.n || x.w) ? ICO + text(x) : ''; lbN.className = 'in-lbn ' + (x ? x.w || (x.n ? 'ok' : '') : ''); lb.querySelector('.pri').textContent = x?.n ? 'In thêm' : 'In ảnh';
  }
  const text = x => x.w === 'run' ? 'Đang in' : x.w ? 'Chờ in' : `Đã in ${x.n} tấm`;
  function tag(el) {
    const x = info.get(el.dataset.id), on = x && (x.n || x.w); let b = el.querySelector('.in-tag'); el.classList.toggle('in-done', !!x?.n);
    if (!on) { b?.remove(); return; } if (!b) { b = document.createElement('span'); el.append(b); } b.className = 'in-tag ' + (x.w || 'ok'); b.innerHTML = ICO + `<span>${text(x)}</span>`;
  }
  new MutationObserver(l => { for (const r of l) for (const el of r.addedNodes) if (el.dataset?.id) tag(el); }).observe($('grid'), { childList: true });
  addEventListener('storage', e => { if (e.key === LS && !main) { read(); paint(); } });

  // ---------- Giao diện ----------
  const state = j => queue[0]?.key === j.id && busy ? ['run', 'Đang in'] : queue.some(q => q.key === j.id) ? ['run', 'Sắp in'] : { ok: ['ok', 'Đã gửi ra máy in'], skip: ['', 'Đã bỏ qua'], old: ['', 'Lệnh cũ, chưa tự in'], unsure: ['bad', 'Chưa rõ đã in chưa, xem lại khay giấy'] }[st.done[j.id]] || ['bad', 'Chờ in'];
  let sig = '';
  function paint() {
    const wait = jobs.filter(j => !st.done[j.id]).length;
    dock.classList.toggle('bad', !!err || other); $('inAuto').textContent = st.auto ? 'Tự in: Bật' : 'Tự in: Tắt'; $('inAuto').className = st.auto ? 'on' : '';
    $('inS').textContent = other ? 'Đã có tab khác đang in' : err || (busy && queue.length ? `Đang in, còn ${queue.length} lệnh` : wait ? `${wait} lệnh chờ in` : 'Sẵn sàng, đang chờ ảnh');
    $('inTip').className = 'in-tip' + (asks || other ? ' warn' : '');
    $('inTip').textContent = other ? 'Trạm in đang mở ở một tab hoặc cửa sổ khác trên máy này. Chỉ nên mở một nơi để không bị in trùng.' : asks ? 'Chrome đang hỏi trước mỗi lần in. Muốn tự in, hãy đóng Chrome rồi mở bằng file hoặc lệnh mà app booth tạo sẵn.' : 'Ảnh được in ra máy in mặc định của laptop này. Chọn khổ giấy 4×6 và không viền trong cài đặt máy in trước.';
    $('inPage').value = st.page; stamp(); if (pan.hidden) return;
    const h = [...jobs].reverse().map(j => { const [c, t] = state(j), act = c === 'run'; return `<div class="in-job"><img alt="" loading="lazy" src="${A.thumb(j, 200)}"><div><b>${new Date(j.at).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}, ${j.n} bản${j.kind === 's' ? ', dải 2×6' : ''}</b><span class="${c}">${t}</span></div><div class="in-act"><button data-p="${esc(j.id)}" class="${st.done[j.id] ? '' : 'pri'}"${act ? ' disabled' : ''}>${st.done[j.id] === 'ok' ? 'In lại' : 'In'}</button>${st.done[j.id] || act ? '' : `<button data-s="${esc(j.id)}">Bỏ qua</button>`}</div></div>`; }).join('') || '<div class="in-none">Chưa có lệnh in nào.<br>Bấm In trên app booth, ảnh sẽ hiện ở đây.</div>';
    if (h !== sig) { sig = h; $('inList').innerHTML = h; }
  }
  $('inList').onclick = e => { const b = e.target.closest('button'); if (!b) return; const j = jobs.find(x => x.id === (b.dataset.p || b.dataset.s)); if (!j) return; if (b.dataset.s) { st.done[j.id] = 'skip'; save(); paint(); } else if (!queue.some(q => q.key === j.id)) add({ key: j.id, id: j.id, n: j.n, label: j.label }); };
  $('inOpen').onclick = () => { pan.hidden = false; sig = ''; paint(); }; $('inX').onclick = () => { pan.hidden = true; };
  $('inAuto').onclick = () => { st.auto = !st.auto; save(); paint(); if (st.auto) poll(); };
  $('inPage').onchange = () => { st.page = $('inPage').value; save(); };
  $('inTest').onclick = async () => {
    const c = document.createElement('canvas'); c.width = 1200; c.height = 1800; const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, 1200, 1800); g.strokeStyle = '#138DBA'; g.lineWidth = 12; g.strokeRect(40, 40, 1120, 1720); g.fillStyle = '#15354B'; g.textAlign = 'center'; g.font = '700 90px sans-serif'; g.fillText('IN THỬ 4×6', 600, 420); g.font = '44px sans-serif'; g.fillText('Khung xanh phải đủ bốn cạnh', 600, 520); g.fillText(new Date().toLocaleString('vi-VN'), 600, 600);
    ['#D9434A', '#22B07D', '#138DBA', '#F2C14E', '#777777', '#111111'].forEach((x, i) => { g.fillStyle = x; g.fillRect(150 + i * 150, 760, 150, 300); }); const k = g.createLinearGradient(150, 0, 1050, 0); k.addColorStop(0, '#000'); k.addColorStop(1, '#fff'); g.fillStyle = k; g.fillRect(150, 1100, 900, 160);
    add({ blob: await new Promise(ok => c.toBlob(ok, 'image/jpeg', 0.95)), n: 1 });
  };
  // Nút In trong khung xem lớn: in bất kỳ ảnh nào của album
  const lb = document.createElement('div'); lb.className = 'in-lb'; lb.innerHTML = '<button data-m aria-label="Bớt">−</button><i>1</i><button data-a aria-label="Thêm">+</button><button class="pri">In ảnh</button>'; $('lbDown').parentElement.prepend(lb);
  let n = 1; lb.onclick = e => { const b = e.target.closest('button'); if (!b) return; if (b.classList.contains('pri')) { const f = A.current(); if (!f) return; if (add({ id: f.id, n })) A.toast(`Đang in ${n} bản`); n = 1; } else n = Math.max(1, Math.min(10, n + ('a' in b.dataset ? 1 : -1))); lb.querySelector('i').textContent = n; };
  A.onShow = f => { lb.hidden = /^video\//.test(f.mimeType); lb.style.display = lb.hidden ? 'none' : ''; n = 1; lb.querySelector('i').textContent = 1; stamp(); };

  // Chỉ một tab được tự in; giữ màn hình laptop không ngủ
  const start = () => {
    main = true; other = false; read();
    for (const k in st.done) if (st.done[k] === 'run') st.done[k] = 'unsure';   // trang bị tắt giữa lúc in: không biết đã ra giấy chưa nên không tự in lại
    save(); poll();
  };
  if (navigator.locks) { navigator.locks.request('in-' + DIR, { ifAvailable: true }, l => { if (!l) { other = true; paint(); navigator.locks.request('in-' + DIR, () => { start(); return new Promise(() => { }); }); return; } start(); return new Promise(() => { }); }); } else start();
  const awake = () => navigator.wakeLock?.request('screen').catch(() => { }); awake(); document.addEventListener('visibilitychange', () => { if (!document.hidden) awake(); });
  (function loop() { setTimeout(async () => { await poll(); loop(); }, A.TEST_PRINT ? 700 : 4000); })();
  window.__in = { get st() { return st; }, get jobs() { return jobs; }, get queue() { return queue; } };
})();
