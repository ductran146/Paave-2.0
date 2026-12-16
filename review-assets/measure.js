// Mục 255: lớp đo kích thước (redline) — nút thước trên thanh công cụ nổi, phím tắt Shift+M.
// Dự án đánh dấu phần tử cần đo bằng thuộc tính data-rs-measure trong HTML của màn; RS tự đo DOM thật và vẽ:
//   size   rộng (thước dưới) + cao (thước trái)      w / h   chỉ rộng / chỉ cao
//   pad    padding 4 phía (ô xanh nét đứt)          gap     khoảng cách giữa các con trực tiếp (ô hồng)
//   radius bo góc (nhãn r ở góc trên trái)
// Để trống (data-rs-measure="") = "size pad". Số đo là px CSS của màn (đã bỏ phần co giãn transform/zoom của khung).
// Khi bật, <html> của màn có class rs-measure-on — dự án có thể dựa vào đó để hiện chú thích riêng.
// Chỉ vẽ ở chế độ xem từng màn. Xem docs/review-manifest-contract.md mục 9.
(function () {
 if (!document.getElementById('preview')) return;
 const bar = document.getElementById('rsToolbar'); if (!bar) return;
 const KEY = 'rs-measure:' + location.pathname.replace(/[^/]*$/, '');
 let on = false; try { on = localStorage.getItem(KEY) === '1'; } catch {}
 const RED = '#e5484d', BLUE = '#3b6fe0', PINK = '#e0508f';
 const btn = document.createElement('button'); btn.type = 'button'; btn.className = 'rs-tb-btn'; btn.dataset.ov = 'measure';
 btn.setAttribute('aria-label', 'Kích thước'); btn.dataset.tooltip = 'Kích thước (Shift+M)'; btn.setAttribute('aria-keyshortcuts', 'Shift+M');
 btn.append(iconEl('ruler'));
 const specBtn = bar.querySelector('[data-ov=spec]'); bar.insertBefore(btn, specBtn || null);
 let lastCount = -1, sig = '', raf = 0;

 function screen() { try { const c = C(); return c.doc && c.doc.body && c.win ? c : null; } catch { return null; } }
 function sync() { btn.setAttribute('aria-pressed', String(on)); btn.classList.toggle('rs-tb-empty', lastCount === 0); }
 function setOn(v) {
  on = v; try { localStorage.setItem(KEY, on ? '1' : '0'); } catch {}
  render();
  if (on && boardMode) showToast('Kích thước hiện ở chế độ xem từng màn.', 3500);
  else if (on && lastCount === 0) showToast('Màn này chưa đánh dấu phần tử cần đo (data-rs-measure).', 4500);
 }
 btn.onclick = () => setOn(!on);

 const fmt = v => String(Math.round(v * 10) / 10);
 // Tỉ lệ co giãn của các khung bao ngoài (transform scale, zoom) → đổi kích thước đang hiện về px CSS.
 function scaleOf(el, win) {
  let s = 1;
  for (let a = el.parentElement; a; a = a.parentElement) {
   const cs = win.getComputedStyle(a);
   if (cs.transform && cs.transform !== 'none') { try { const m = new win.DOMMatrixReadOnly(cs.transform); s *= Math.hypot(m.a, m.b) || 1; } catch {} }
   const z = parseFloat(cs.zoom); if (z && z !== 1) s *= z;
  }
  return s || 1;
 }
 // Còn nhìn thấy không (cắt theo khung cuộn/ẩn bao ngoài và khung màn).
 function seen(el, win) {
  const r = el.getBoundingClientRect(); if (!r.width && !r.height) return null;
  let L = r.left, T = r.top, R = r.right, B = r.bottom;
  for (let a = el.parentElement; a && a !== el.ownerDocument.documentElement; a = a.parentElement) {
   const cs = win.getComputedStyle(a);
   if (cs.overflowX !== 'visible' || cs.overflowY !== 'visible') { const q = a.getBoundingClientRect(); if (cs.overflowX !== 'visible') { L = Math.max(L, q.left); R = Math.min(R, q.right); } if (cs.overflowY !== 'visible') { T = Math.max(T, q.top); B = Math.min(B, q.bottom); } }
  }
  L = Math.max(L, 0); T = Math.max(T, 0); R = Math.min(R, win.innerWidth); B = Math.min(B, win.innerHeight);
  return R - L > 0.5 && B - T > 0.5 ? r : null;
 }
 const tokens = el => { const v = (el.getAttribute('data-rs-measure') || '').trim().toLowerCase(); return new Set((v || 'size pad').split(/[\s,]+/)); };

 function clear(doc) {
  doc.querySelectorAll('[data-rs-measure-layer]').forEach(x => x.remove());
  doc.documentElement.classList.remove('rs-measure-on');
 }
 function render() {
  sig = '';
  const s = screen();
  if (s) clear(s.doc);
  if (!s || boardMode || (EMBED && !embedReady)) { if (s && !boardMode) lastCount = s.doc.querySelectorAll('[data-rs-measure]').length; sync(); return; }
  lastCount = s.doc.querySelectorAll('[data-rs-measure]').length;
  sync();
  if (!on) return;
  s.doc.documentElement.classList.add('rs-measure-on');
  if (!s.doc._rsMeasureScroll) { s.doc._rsMeasureScroll = () => schedule(); s.doc.addEventListener('scroll', s.doc._rsMeasureScroll, { capture: true, passive: true }); }
  draw(s);
 }
 function schedule() { if (raf) return; raf = requestAnimationFrame(() => { raf = 0; update(); }); }
 // Vẽ lại khi vị trí/kích thước đổi (cuộn, đổi trạng thái, chuyển tab trong màn…).
 function update() {
  if (!on || boardMode) return;
  const s = screen(); if (!s) return;
  const els = [...s.doc.querySelectorAll('[data-rs-measure]')];
  const next = els.map(e => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.width, r.height].map(Math.round).join(','); }).join(';') + '|' + s.win.innerWidth + 'x' + s.win.innerHeight;
  if (next === sig && s.doc.querySelector('[data-rs-measure-layer]')) return;
  if (els.length !== lastCount) { lastCount = els.length; sync(); }
  draw(s);
 }

 function draw(s) {
  const { doc, win } = s;
  doc.querySelectorAll('[data-rs-measure-layer]').forEach(x => x.remove());
  const els = [...doc.querySelectorAll('[data-rs-measure]')];
  sig = els.map(e => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.width, r.height].map(Math.round).join(','); }).join(';') + '|' + win.innerWidth + 'x' + win.innerHeight;
  const layer = doc.createElement('div'); layer.setAttribute('data-rs-measure-layer', ''); layer.setAttribute('aria-hidden', 'true');
  layer.style.cssText = 'all:initial;position:fixed;left:0;top:0;width:100%;height:100%;pointer-events:none;z-index:2147482000;overflow:hidden';
  const box = (x, y, w, h, css) => { const d = doc.createElement('div'); d.style.cssText = 'all:initial;position:absolute;box-sizing:border-box;left:' + x + 'px;top:' + y + 'px;width:' + Math.max(0, w) + 'px;height:' + Math.max(0, h) + 'px;' + (css || ''); layer.append(d); return d; };
  const label = (x, y, text, bg, fg, border) => {
   const d = doc.createElement('div'); d.textContent = text;
   d.style.cssText = 'all:initial;position:absolute;left:' + x + 'px;top:' + y + 'px;transform:translate(-50%,-50%);padding:0 4px;height:16px;border-radius:4px;font:700 11px/16px Inter,system-ui,-apple-system,sans-serif;white-space:nowrap;background:' + bg + ';color:' + fg + ';' + (border ? 'box-shadow:inset 0 0 0 1px ' + border + ';' : '');
   layer.append(d); return d;
  };
  const hRule = (x1, x2, y, text) => { box(x1, y, x2 - x1, 1, 'background:' + RED); box(x1, y - 4, 1, 9, 'background:' + RED); box(x2 - 1, y - 4, 1, 9, 'background:' + RED); label((x1 + x2) / 2, y, text, RED, '#fff'); };
  const vRule = (y1, y2, x, text) => { box(x, y1, 1, y2 - y1, 'background:' + RED); box(x - 4, y1, 9, 1, 'background:' + RED); box(x - 4, y2 - 1, 9, 1, 'background:' + RED); label(x, (y1 + y2) / 2, text, RED, '#fff'); };
  const zone = (x, y, w, h, text, color, tint) => {
   if (w < 0.5 || h < 0.5) return;
   box(x, y, w, h, 'background:' + tint + ';outline:1px dashed ' + color + ';outline-offset:-1px');
   if (w >= 14 && h >= 12) label(x + w / 2, y + h / 2, text, '#fff', color);
   else label(x + w / 2, y + h / 2, text, '#fff', color, color);
  };
  els.forEach(el => {
   const r = seen(el, win); if (!r) return;
   const t = tokens(el), k = scaleOf(el, win), cs = win.getComputedStyle(el);
   if (t.has('pad')) {
    const p = ['Top', 'Right', 'Bottom', 'Left'].map(sd => parseFloat(cs['padding' + sd]) || 0), b = ['Top', 'Right', 'Bottom', 'Left'].map(sd => parseFloat(cs['border' + sd + 'Width']) || 0);
    const [pt, pr, pb, pl] = p.map(v => v * k), [bt, br, bb, bl] = b.map(v => v * k);
    const iL = r.left + bl, iT = r.top + bt, iR = r.right - br, iB = r.bottom - bb;
    const BT = 'rgba(59,111,224,.14)';
    if (pl) zone(iL, iT, pl, iB - iT, fmt(p[3]), BLUE, BT);
    if (pr) zone(iR - pr, iT, pr, iB - iT, fmt(p[1]), BLUE, BT);
    if (pt) zone(iL + pl, iT, iR - iL - pl - pr, pt, fmt(p[0]), BLUE, BT);
    if (pb) zone(iL + pl, iB - pb, iR - iL - pl - pr, pb, fmt(p[2]), BLUE, BT);
   }
   if (t.has('gap')) {
    const kids = [...el.children].filter(c => { const st = win.getComputedStyle(c); if (st.position === 'absolute' || st.position === 'fixed' || st.display === 'none') return false; const q = c.getBoundingClientRect(); return q.width > 0 || q.height > 0; }).map(c => c.getBoundingClientRect());
    kids.sort((a, b) => Math.abs(a.top - b.top) > 2 ? a.top - b.top : a.left - b.left);
    for (let i = 1; i < kids.length; i++) {
     const a = kids[i - 1], c = kids[i];
     const vTop = Math.max(a.top, c.top), vBot = Math.min(a.bottom, c.bottom), hL = Math.max(a.left, c.left), hR = Math.min(a.right, c.right);
     if (c.left - a.right > 0.5 && vBot > vTop) zone(a.right, vTop, c.left - a.right, vBot - vTop, fmt((c.left - a.right) / k), PINK, 'rgba(224,80,143,.16)');
     else if (c.top - a.bottom > 0.5 && hR > hL) zone(hL, a.bottom, hR - hL, c.top - a.bottom, fmt((c.top - a.bottom) / k), PINK, 'rgba(224,80,143,.16)');
    }
   }
   // Thước đặt ngoài phần tử (dưới / trái); không đủ chỗ thì sang phía đối diện, phần tử rộng/cao hết màn thì đặt vào trong mép.
   if (t.has('size') || t.has('w')) { const y = r.bottom + 12 < win.innerHeight - 6 ? r.bottom + 10 : r.top - 12 > 6 ? r.top - 10 : r.bottom - 10; hRule(r.left, r.right, y, fmt(r.width / k)); }
   if (t.has('size') || t.has('h')) { const x = r.left - 12 > 6 ? r.left - 10 : r.right + 12 < win.innerWidth - 6 ? r.right + 10 : r.left + 10; vRule(r.top, r.bottom, x, fmt(r.height / k)); }
   if (t.has('radius')) {
    const rad = parseFloat(cs.borderTopLeftRadius) || 0;
    if (rad) label(r.left + Math.min(rad, r.width / 2) * 0.3 + 14, r.top + 9, 'r ' + fmt(Math.min(rad, Math.min(r.width, r.height) / k / 2)), '#fff', RED, RED);
   }
  });
  doc.documentElement.append(layer);
 }

 window.RS_MEASURE = {
  hook(type) {
   if (type === 'position') { schedule(); return; }
   if (type === 'screen' || type === 'mode' || type === 'data' || type === 'shell') render();
  },
  get on() { return on; },
 };
 window.addEventListener('keydown', e => {
  if (!e.shiftKey || e.ctrlKey || e.metaKey || e.altKey || e.code !== 'KeyM' || e.repeat) return;
  const a = document.activeElement;
  if (a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || a.tagName === 'SELECT' || a.isContentEditable)) return;
  if (isMobileChromeless()) return;
  e.preventDefault(); setOn(!on);
 });
 window.addEventListener('resize', schedule);
 render();
})();
