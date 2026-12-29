'use strict';
// PHÓNG TO / THU NHỎ ẢNH: nút + −, lăn chuột, chụm hai ngón, bấm hai lần, kéo để di chuyển. Dùng chung cho app và album online.
window.PhotoZoom = function (stage, o) {
  const MAX = o.max || 6, pts = new Map(); let k = 1, x = 0, y = 0, el = null, pinch = null, moved = false, block = false, tap = null, raf = 0;
  const on = () => { const t = o.target(); if (t !== el) { if (el) el.style.transform = ''; el = t; k = 1; x = y = 0; } return !!el && (!o.enabled || o.enabled()); };
  const mid = () => { const r = stage.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2, r.width, r.height]; };
  function clamp() {
    const [, , W, H] = mid(), [w, h] = o.size(W, H), mx = Math.max(0, (w * k - W) / 2), my = Math.max(0, (h * k - H) / 2);
    x = Math.max(-mx, Math.min(mx, x)); y = Math.max(-my, Math.min(my, y)); if (k <= 1.001) { k = 1; x = y = 0; }
  }
  function paint(smooth) {
    if (!el) return; clamp(); el.style.transition = smooth ? 'transform .22s ease' : 'none'; el.style.transform = k === 1 ? '' : `translate(${x}px, ${y}px) scale(${k})`;
    stage.classList.toggle('pz-on', k > 1); cancelAnimationFrame(raf); raf = requestAnimationFrame(() => o.change?.(k));
  }
  function at(nk, px, py, smooth) { if (!on()) return; const [cx, cy] = mid(), dx = (px ?? cx) - cx, dy = (py ?? cy) - cy; nk = Math.max(1, Math.min(MAX, nk)); x = dx - (dx - x) * nk / k; y = dy - (dy - y) * nk / k; k = nk; paint(smooth); }
  function reset(smooth) { pts.clear(); pinch = null; tap = null; if (el) { k = 1; x = y = 0; paint(smooth); } else o.change?.(1); }
  const skip = e => e.target.closest('button, a, input, video, iframe');
  stage.addEventListener('wheel', e => { if (!on() || skip(e)) return; e.preventDefault(); at(k * Math.exp(-Math.max(-120, Math.min(120, e.deltaY * (e.deltaMode ? 30 : 1))) * (e.ctrlKey ? 0.01 : 0.0025)), e.clientX, e.clientY); }, { passive: false });
  stage.addEventListener('pointerdown', e => {
    if (e.isPrimary) { pts.clear(); pinch = null; }   // ngón đầu tiên của lượt mới: bỏ ngón cũ còn sót
    if (!pts.size) { moved = false; block = false; } if (e.button > 0 || skip(e) || !on()) return; pts.set(e.pointerId, [e.clientX, e.clientY]);
    if (pts.size === 2) { const [a, b] = [...pts.values()]; pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]) || 1, k, c: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] }; block = moved = true; tap = null; o.pinch?.(); }
  });
  addEventListener('pointermove', e => {
    const p = pts.get(e.pointerId); if (!p) return; const dx = e.clientX - p[0], dy = e.clientY - p[1];
    if (pinch && pts.size >= 2) {
      pts.set(e.pointerId, [e.clientX, e.clientY]); const [a, b] = [...pts.values()], c = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; x += c[0] - pinch.c[0]; y += c[1] - pinch.c[1]; pinch.c = c;
      return at(pinch.k * Math.hypot(a[0] - b[0], a[1] - b[1]) / pinch.d, c[0], c[1]);
    }
    if (!moved && Math.hypot(dx, dy) < 6) return; moved = true; tap = null; if (k <= 1) return; pts.set(e.pointerId, [e.clientX, e.clientY]); x += dx; y += dy; paint();
  });
  const up = e => {
    if (!pts.delete(e.pointerId)) return; if (pts.size < 2) pinch = null; if (moved || e.type === 'pointercancel') return;
    const t = Date.now(); if (tap && t - tap[0] < 320 && Math.hypot(e.clientX - tap[1], e.clientY - tap[2]) < 30) { tap = null; block = true; at(k > 1 ? 1 : 2.5, e.clientX, e.clientY, true); } else tap = [t, e.clientX, e.clientY];
  };
  addEventListener('pointerup', up); addEventListener('pointercancel', up);
  // Đang phóng to thì không vuốt sang ảnh khác, không đóng ảnh vì lỡ chạm
  for (const n of ['touchstart', 'touchmove', 'touchend']) stage.addEventListener(n, e => { if (!skip(e) && (k > 1 || block || e.touches.length > 1)) e.stopPropagation(); }, { capture: true, passive: true });
  stage.addEventListener('click', e => { if (!skip(e) && (k > 1 || block)) { e.stopPropagation(); e.preventDefault(); } }, true);
  for (const n of ['gesturestart', 'gesturechange']) stage.addEventListener(n, e => e.preventDefault());
  stage.addEventListener('dragstart', e => e.preventDefault()); addEventListener('resize', () => { if (el && k > 1) paint(); });
  return { at, reset, step: d => at(d > 0 ? Math.max(1.25, k * 1.4) : k / 1.4, null, null, true), get k() { return k; }, get pos() { return [x, y]; } };
};
// Kích thước ảnh đang hiện khi chưa phóng (ảnh nằm gọn trong khung)
window.PhotoZoom.fit = (img, W, H) => { const r = (img?.naturalWidth || W) / (img?.naturalHeight || H); return W / H > r ? [H * r, H] : [W, W / r]; };
