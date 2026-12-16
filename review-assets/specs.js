// Mục 234: thanh công cụ nổi (Flow · Đặc tả giao diện · Đặc tả chức năng) dùng cho cả 2 chế độ xem.
// Dữ liệu do bước build của từng dự án sinh ra, RS chỉ hiển thị / bật tắt / cho owner sửa:
//  - REVIEW_MANIFEST (hợp đồng 2) có `specs`, `flows` — hoặc config.specs/config.flows trong review.config.js;
//  - file `review-specs.json` cùng thư mục file entry (vd. project/review-specs.json) — bản gốc, RS sửa vào đây.
//    Mục trong file đè mục cùng id của manifest. Xem docs/review-manifest-contract.md (mục 5–7).
// Chỉ app Electron (GET __rs/caps) + owner mới sửa được; link online chỉ đọc.
// Dùng các biến/hàm toàn cục của view.js (C, cRect, boardMode, embedId, page, sidebar, myRole…), nạp sau view.js.
(function () {
 if (!document.getElementById('preview')) return;
 const DIR = location.pathname.replace(/[^/]*$/, '');
 const ST_KEY = 'rs-overlays:' + DIR;
 const ACCENT = '#e4572e';
 const state = { flow: false, ui: false, func: false, flowAll: false, kind: 'ui' };
 const SVGNS = 'http://www.w3.org/2000/svg';
 try { Object.assign(state, JSON.parse(localStorage.getItem(ST_KEY) || '{}')); } catch {}
 const saveState = () => { try { localStorage.setItem(ST_KEY, JSON.stringify(state)); } catch {} };
 const SPECS_URL = (() => { try { return new URL('review-specs.json', new URL(config.entry, location.href)).href; } catch { return null; } })();
 let fileData = null, canSave = false, editingId = null;
 const isEn = () => (typeof embedView !== 'undefined' && embedView.lang === 'en');
 const tx = (it, k) => (isEn() && it[k + 'En']) || it[k] || '';

 // ---------- Dữ liệu ----------
 async function fetchFile() {
  if (!SPECS_URL) return null;
  try { const r = await fetch(SPECS_URL, { cache: 'no-store' }); if (!r.ok) return null; const d = await r.json(); return d && typeof d === 'object' ? d : null; } catch { return null; }
 }
 const baseSpecs = () => (config.specs && typeof config.specs === 'object') ? config.specs : {};
 function mergedSpecs() {
  const out = {}, base = baseSpecs(), file = (fileData && fileData.specs) || {};
  const keys = [...new Set([...Object.keys(base), ...Object.keys(file)])];
  for (const k of keys) {
   const list = (Array.isArray(base[k]) ? base[k] : []).map(it => ({ ...it, _page: k, _base: it }));
   for (const f of (Array.isArray(file[k]) ? file[k] : [])) {
    const i = list.findIndex(x => x.id && x.id === f.id);
    if (i >= 0) list[i] = { ...list[i], ...f, _page: k, _base: list[i]._base, _file: f }; else list.push({ ...f, _page: k, _file: f });
   }
   out[k] = list.filter(it => !it.deleted && (it.text || it.title));
  }
  return out;
 }
 function mergedFlows() {
  const key = f => f.id || [f.from, f.to, f.target || ''].join('→');
  const list = (Array.isArray(config.flows) ? config.flows : []).map(f => ({ ...f }));
  for (const f of ((fileData && Array.isArray(fileData.flows)) ? fileData.flows : [])) {
   const i = list.findIndex(x => key(x) === key(f)); if (i >= 0) list[i] = { ...list[i], ...f }; else list.push({ ...f });
  }
  return list.filter(f => f.from && f.to && !f.deleted);
 }
 // Khoá trang: dòng manifest (id) + mã màn thật (screen) — đặc tả khai theo khoá nào cũng nhận.
 function keysFor(p) { return p ? [p.path, p.screen].filter(Boolean) : []; }
 function currentKeys() {
  if (EMBED) { const r = manifestRow(embedId) || manifestRow(embedKey); return [embedKey, embedId, r && r.path].filter(Boolean); }
  return [String(page || '').replace(/^\//, '')].filter(Boolean);
 }
 function specsFor(keys) {
  const all = mergedSpecs();
  for (const k of keys) if (all[k] && all[k].length) return { key: k, items: all[k] };
  return { key: keys[0] || '', items: [] };
 }
 function numbered(items) { let n = 0; return items.map(it => it.kind === 'func' ? it : { ...it, n: it.n || ++n }); }
 const uiItems = items => numbered(items).filter(it => it.kind !== 'func');
 const funcItems = items => items.filter(it => it.kind === 'func');
 function hasAnySpecs() { return Object.values(mergedSpecs()).some(l => l.length); }
 function pagePathFor(id) {
  if (!id) return null; id = String(id).replace(/^\//, '');
  const pages = reviewPages(), al = config.aliases || {};
  const p = pages.find(x => x.path === id) || pages.find(x => x.screen === id) || pages.find(x => al[id] === x.path);
  return p ? p.path : null;
 }
 function findTarget(doc, t) {
  if (!doc || !t) return null;
  try {
   const e = CSS.escape(t);
   return doc.querySelector('[data-spec="' + e + '"]') || doc.querySelector('[data-flow-id="' + e + '"]') || doc.querySelector(t);
  } catch { return null; }
 }
 const visible = r => r && (r.width > 0 || r.height > 0);
 // Mục 245: phần nhìn thấy được của phần tử — cắt theo các khung cuộn/ẩn bao ngoài (dải tab cuộn ngang, vùng cuộn dọc)
 // và theo bề ngang màn. Nằm hẳn ngoài → null (ẩn nhãn, không kéo nhãn về mép màn).
 function visRect(el, win) {
  const r = el && el.getBoundingClientRect(); if (!visible(r)) return null;
  let L = r.left, T = r.top, R = r.right, B = r.bottom;
  const doc = el.ownerDocument;
  for (let a = el.parentElement; a && a !== doc.body && a !== doc.documentElement; a = a.parentElement) {
   const cs = win.getComputedStyle(a);
   if (cs.overflowX !== 'visible' || cs.overflowY !== 'visible') {
    const ar = a.getBoundingClientRect();
    if (cs.overflowX !== 'visible') { L = Math.max(L, ar.left); R = Math.min(R, ar.right); }
    if (cs.overflowY !== 'visible') { T = Math.max(T, ar.top); B = Math.min(B, ar.bottom); }
   }
  }
  L = Math.max(L, 0); R = Math.min(R, win.innerWidth);
  if (R < L || B < T || (R - L < 1 && B - T < 1)) return null;
  return { left: L, top: T, right: R, bottom: B, width: R - L, height: B - T };
 }
 // Nhãn trùng chỗ (vd. 2 mục chung target): đẩy nhãn sau vào trong theo chiều ngang cho tới khi không còn đè.
 // p.w = bề rộng thật của nhãn (nhãn C rộng hơn chấm số), h = chiều cao nhãn.
 function spread(points, h) {
  const placed = [], gap = 4, hit = (a, b) => Math.abs(a.x - b.x) < (a.w + b.w) / 2 + gap && Math.abs(a.y - b.y) < h;
  points.forEach(p => {
   if (!p) return;
   p.w = p.w || h;
   const dir = p.leftSide ? 1 : -1;
   for (let i = 0; i < 12; i++) { const q = placed.find(q => hit(p, q)); if (!q) break; p.x = q.x + dir * ((p.w + q.w) / 2 + gap); }
   placed.push(p);
  });
  return points;
 }
 // Cạnh flow quét từ màn: data-review-go (prototype tự khai, giữ hết) + link <a href> tới trang khác (dự án nhiều trang, khi chưa
 // khai flow) — link chỉ lấy 1 cạnh cho mỗi trang đích (link đầu tiên đang hiện), tránh menu/footer sinh hàng loạt mũi tên trùng.
 function scanEdges(doc, fromPath) {
  const out = [];
  if (!doc) return out;
  doc.querySelectorAll('[data-review-go]').forEach(el => { const to = pagePathFor(el.getAttribute('data-review-go')); if (to && to !== fromPath) out.push({ from: fromPath, to, el }); });
  if (!EMBED && !mergedFlows().length) {
   const base = new URL('project/', location.href).pathname;
   doc.querySelectorAll('a[href]').forEach(a => {
    try { const u = new URL(a.getAttribute('href'), doc.baseURI); if (u.origin !== location.origin || !u.pathname.startsWith(base)) return; const to = pagePathFor(u.pathname.slice(base.length)); if (!to || to === fromPath || out.some(o => o.to === to)) return; const r = a.getBoundingClientRect(); if (r.width || r.height) out.push({ from: fromPath, to, el: a }); } catch {}
   });
  }
  return out;
 }
 function edgesFrom(path, doc) {
  const declared = mergedFlows().filter(f => pagePathFor(f.from) === path).map(f => ({ from: path, to: pagePathFor(f.to), target: f.target, label: f.label, el: doc ? findTarget(doc, f.target) : null })).filter(e => e.to);
  const scanned = scanEdges(doc, path).filter(s => !declared.some(d => d.to === s.to && d.el === s.el));
  return declared.concat(scanned);
 }

 // ---------- Thanh công cụ nổi ----------
 const bar = node('div', undefined, 'rs-toolbar'); bar.id = 'rsToolbar';
 bar.setAttribute('role', 'toolbar'); bar.setAttribute('aria-label', 'Lớp hiển thị');
 function tbButton(key, ic, label) {
  const b = document.createElement('button'); b.type = 'button'; b.className = 'rs-tb-btn'; b.dataset.ov = key;
  b.setAttribute('aria-label', label); b.dataset.tooltip = label; b.append(iconEl(ic));
  b.onclick = () => toggle(key);
  return b;
 }
 const bFlow = tbButton('flow', 'flow', 'Flow giữa các màn');
 const bMore = document.createElement('button'); bMore.type = 'button'; bMore.className = 'rs-tb-more';
 bMore.setAttribute('aria-label', 'Tuỳ chọn flow'); bMore.setAttribute('aria-haspopup', 'menu'); bMore.setAttribute('aria-expanded', 'false'); bMore.append(iconEl('chevronDown'));
 const split = node('div', undefined, 'rs-tb-split'); split.append(bFlow, bMore);
 // Mục 243: 1 nút Đặc tả; chọn Giao diện | Chức năng bằng công tắc trong panel.
 const bSpec = tbButton('spec', 'specUi', 'Đặc tả'); bSpec.dataset.tooltip = 'Đặc tả (Shift+Y)'; bSpec.setAttribute('aria-keyshortcuts', 'Shift+Y');
 // Mục 240: nút Bình luận — panel phải hiện Bình luận hoặc Đặc tả (nút Đặc tả chức năng), không chia tab trong panel.
 const bCom = document.createElement('button'); bCom.type = 'button'; bCom.className = 'rs-tb-btn rs-tb-com';
 bCom.setAttribute('aria-label', 'Bình luận'); bCom.dataset.tooltip = 'Bình luận'; bCom.append(iconEl('comments'));
 bCom.onclick = () => { if (sideShows('comments')) { sidebar(false); } else { setSideTab('comments'); sidebar(true); } syncBar(); };
 bar.append(split, node('span', undefined, 'rs-tb-sep'), bSpec, bCom);
 // Mục 236: công tắc chế độ xem (Từng màn | Theo section) chuyển từ header xuống đầu thanh công cụ — vẫn cố định 1 chỗ ở cả 2 chế độ.
 const vm = $('viewMode'); if (vm) { vm.classList.add('rs-tb-viewmode'); bar.prepend(vm, node('span', undefined, 'rs-tb-sep')); }
 document.body.append(bar);
 let flowMenu = null;
 function closeFlowMenu() { if (!flowMenu) return; flowMenu.remove(); flowMenu = null; bMore.setAttribute('aria-expanded', 'false'); document.removeEventListener('pointerdown', menuOutside, true); document.removeEventListener('keydown', menuKey, true); }
 const menuOutside = e => { if (flowMenu && !flowMenu.contains(e.target) && !bMore.contains(e.target)) closeFlowMenu(); };
 const menuKey = e => { if (e.key === 'Escape') { closeFlowMenu(); bMore.focus(); } };
 bMore.onclick = () => {
  if (flowMenu) { closeFlowMenu(); return; }
  flowMenu = node('div', undefined, 'account-menu zoom-menu rs-flow-menu'); flowMenu.setAttribute('role', 'menu');
  [{ all: false, label: 'Chỉ luồng của màn đang chọn' }, { all: true, label: 'Tất cả luồng' }].forEach(o => {
   const it = node('button', undefined, 'account-menu-item zoom-menu-item'); it.type = 'button'; it.setAttribute('role', 'menuitemradio');
   const on = !!state.flowAll === o.all; it.setAttribute('aria-checked', String(on));
   const ck = node('span', undefined, 'zoom-check'); if (on) ck.append(iconEl('tick'));
   it.append(ck, node('span', o.label, 'zoom-menu-label'));
   it.onclick = () => { closeFlowMenu(); state.flowAll = o.all; state.flow = true; saveState(); syncBar(); refreshAll(); };
   flowMenu.append(it);
  });
  const note = node('p', 'Flow hiện ở chế độ xem theo section. Ở chế độ xem từng màn, phần tử có flow được viền nét đứt.', 'rs-flow-menu-note'); flowMenu.append(note);
  document.body.append(flowMenu);
  const r = bar.getBoundingClientRect();
  flowMenu.style.left = Math.max(8, Math.min(r.left, innerWidth - flowMenu.offsetWidth - 8)) + 'px';
  flowMenu.style.top = (r.top - flowMenu.offsetHeight - 8) + 'px';
  bMore.setAttribute('aria-expanded', 'true');
  document.addEventListener('pointerdown', menuOutside, true); document.addEventListener('keydown', menuKey, true);
 };
 function hasFlowData() { return mergedFlows().length > 0 || !EMBED || !!document.querySelector('#boardView .board-thumb') && boardGoSeen; }
 let boardGoSeen = false;
 function syncBar() {
  const data = hasAnySpecs();
  [[bFlow, state.flow, hasFlowData()], [bSpec, !!specKind(), data || canEdit()], [bCom, sideShows('comments'), true]].forEach(([b, on, has]) => {
   b.setAttribute('aria-pressed', String(!!on)); b.classList.toggle('rs-tb-empty', !has);
  });
  positionBar();
 }
 function positionBar() {
  const hide = isMobileChromeless() || document.body.classList.contains('rs-immersive');
  bar.hidden = hide; if (hide) return;
  // Mục 246: luôn giữa cửa sổ (từng màn: khung cũng ở giữa; theo section: không nhảy theo bố cục lệch trái).
  bar.style.left = Math.round(innerWidth / 2) + 'px';
 }
 function toggle(key) {
  if (key === 'spec') { // Mục 242/243: đặc tả hiện ở panel phải; bấm khi đang hiện → đóng panel
   if (specKind()) { sidebar(false); refreshAll(); return; }
   if (!hasAnySpecs() && !canEdit()) { showToast('Chưa có dữ liệu đặc tả: thêm review-specs.json cạnh file prototype.', 4500); return; }
   setSideTab(state.kind === 'func' ? 'func' : 'ui'); return;
  }
  const on = !state[key];
  if (on && key === 'flow' && !hasFlowData()) showToast('Chưa có dữ liệu flow: thêm review-specs.json cạnh file prototype (hoặc data-review-go).', 4500);
  state[key] = on; saveState();
  syncBar(); refreshAll();
 }

 // ---------- Panel phải: Bình luận / Đặc tả giao diện / Đặc tả chức năng (chọn bằng nút trên thanh công cụ) ----------
 const side = $('sidebar'), title = side && side.querySelector('.panel-title h1');
 const sideShows = which => !!side && !side.hidden && side.classList.contains('rs-spec-tab') === (which === 'spec');
 // Loại đặc tả panel đang hiện ('ui' | 'func'), null nếu panel đóng hoặc đang hiện Bình luận.
 const specKind = () => sideShows('spec') ? (state.ui ? 'ui' : 'func') : null;
 const pane = node('div', undefined, 'spec-pane'); pane.id = 'specPane'; pane.hidden = true;
 if (side) side.querySelector('.panel-head').after(pane);
 function setSideTab(which) {
  if (!side) return;
  const spec = which === 'ui' || which === 'func';
  side.classList.toggle('rs-spec-tab', spec); pane.hidden = !spec;
  if (title) title.textContent = spec ? 'Đặc tả' : 'Bình luận';
  const ui = which === 'ui', fn = which === 'func';
  if (state.ui !== ui || state.func !== fn || (spec && state.kind !== which)) { state.ui = ui; state.func = fn; if (spec) state.kind = which; saveState(); }
  if (spec && side.hidden) sidebar(true);
  if (!refreshing) refreshAll(); else syncBar();
 }
 function syncTabs() { if (side.classList.contains('rs-spec-tab') && !hasAnySpecs() && !canEdit()) setSideTab('comments'); }
 const canEdit = () => canSave && typeof myRole !== 'undefined' && myRole === 'owner';
 // Mục đặc tả chức năng được đánh số C1, C2… theo thứ tự khai báo.
 const funcNumbered = items => funcItems(items).map((it, i) => ({ ...it, n: 'C' + (i + 1) }));
 const kindItems = (items, kind) => kind === 'ui' ? uiItems(items) : funcNumbered(items);

 function renderPane() {
  if (pane.hidden) return;
  const kind = specKind() || (state.ui ? 'ui' : 'func');
  const keys = currentKeys(), { key, items } = specsFor(keys);
  const list = kindItems(items, kind);
  pane.replaceChildren();
  const row = (EMBED ? manifestRow(embedId) : null) || reviewPages().find(p => keys.includes(p.path));
  const top = node('div', undefined, 'spec-pane-top');
  top.append(node('strong', row ? pageLabel(row, (isEn() && row.titleEn) || row.title) : (keys[0] || ''), 'spec-pane-page'));
  top.append(node('span', canEdit() ? 'Sửa được · lưu vào review-specs.json' : (canSave ? 'Chỉ owner sửa được' : 'Chỉ đọc'), 'spec-pane-mode'));
  pane.append(top);
  const nUi = uiItems(items).length, nFn = funcItems(items).length;
  const sw = node('div', undefined, 'spec-switch'); sw.setAttribute('role', 'tablist'); sw.setAttribute('aria-label', 'Loại đặc tả');
  [['ui', 'Giao diện', nUi], ['func', 'Chức năng', nFn]].forEach(([k, label, n]) => {
   const b = document.createElement('button'); b.type = 'button'; b.setAttribute('role', 'tab'); b.setAttribute('aria-selected', String(kind === k));
   b.append(node('span', label), node('span', String(n), 'spec-switch-n'));
   b.onclick = () => { if (kind !== k) { editingId = null; editingNew = null; setSideTab(k); } };
   sw.append(b);
  });
  const swWrap = node("div", undefined, "spec-switch-wrap"); swWrap.append(sw); pane.append(swWrap);
  if (!items.length && !canEdit()) { pane.append(emptyState({ icon: kind === 'ui' ? 'specUi' : 'specFunc', title: 'Màn này chưa có đặc tả', text: 'Đặc tả do bước build của dự án sinh ra (review-specs.json hoặc REVIEW_MANIFEST.specs).' })); return; }
  pane.append(group(kind === 'ui' ? 'Giao diện' : 'Chức năng', list, key || keys[0], kind, true));
 }
 function group(title, items, pageKey, kind, bare) {
  const g = node('section', undefined, 'spec-group');
  const h = node('div', undefined, 'spec-group-head'); h.append(node('span', bare ? '' : title + ' (' + items.length + ')'));
  if (canEdit()) {
   const add = document.createElement('button'); add.type = 'button'; add.className = 'spec-add'; add.append(iconEl('plus'), document.createTextNode(kind === 'ui' ? 'Chọn phần tử' : 'Thêm mục'));
   add.onclick = () => kind === 'ui' ? startSpecPicker(pageKey) : startEdit({ id: newId(pageKey, 'func'), kind: 'func', title: '', text: '', _page: pageKey, _new: true });
   h.append(add);
  }
  g.append(h);
  if (!items.length && editingId === null) g.append(node('p', kind === 'ui' ? 'Chưa có đặc tả giao diện.' : 'Chưa có đặc tả chức năng.', 'spec-empty'));
  items.forEach(it => g.append(itemCard(it)));
  if (editingId && editingNew && editingNew.kind === kind && editingNew._page === pageKey) g.append(editForm(editingNew));
  return g;
 }
 let editingNew = null;
 function itemCard(it) {
  if (editingId === it.id) return editForm(it);
  const c = node('article', undefined, 'spec-item'); c.dataset.specId = it.id || '';
  const t = node('div', undefined, 'spec-item-top');
  if (it.n) t.append(node('span', String(it.n), 'spec-num' + (it.kind === 'func' ? ' func' : '')));
  t.append(node('strong', tx(it, 'title') || (it.kind === 'func' ? 'Chức năng' : 'Phần tử'), 'spec-item-title rs-spec-text'));
  if (it.edited) { const ch = node('span', 'Sửa trong RS', 'spec-chip'); ch.title = 'Mục đã sửa/thêm trong RS — lần build sau không được ghi đè'; t.append(ch); }
  if (conflict(it)) { const w = node('span', 'Bản build khác', 'spec-chip warn'); w.title = 'Bản build mới đã đổi mục này sau khi bạn sửa — mở Sửa để xem và chọn bản giữ lại.'; t.append(w); }
  if (canEdit()) t.append(itemActs(it));
  c.append(t);
  const body = tx(it, 'text'); if (body) c.append(node('p', body, 'rs-spec-text spec-item-text'));
  if (!it.target) { const u = node('p', 'Chưa gắn phần tử trên màn', 'spec-item-meta'); u.title = 'Mục này chưa có target nên không có số trên màn. Build thêm "target" hoặc owner bấm Gắn phần tử.'; c.append(u); }
  if (it.target) {
   c.classList.add('linked');
   c.addEventListener('mouseenter', () => highlight(it)); c.addEventListener('mouseleave', () => highlight(pinned));
   c.onclick = e => { if (e.target.closest('button')) return; pinned = it; raiseMark(it); revealTarget(it); };
  }
  return c;
 }
 function itemActs(it) {
   const acts = node('span', undefined, 'spec-acts');
   const e = document.createElement('button'); e.type = 'button'; e.className = 'icon-only'; e.setAttribute('aria-label', 'Sửa đặc tả'); e.dataset.tooltip = 'Sửa'; e.append(iconEl('edit')); e.onclick = ev => { ev.stopPropagation(); startEdit(it); };
   const d = document.createElement('button'); d.type = 'button'; d.className = 'icon-only'; d.setAttribute('aria-label', 'Xoá đặc tả'); d.dataset.tooltip = 'Xoá'; d.append(iconEl('trash')); d.onclick = async ev => { ev.stopPropagation(); if (!confirm('Xoá mục đặc tả này? (Ghi "deleted": true vào review-specs.json để lần build sau không sinh lại.)')) return; await saveItem(it, { deleted: true }); };
   if (it.kind === 'func') {
    const g = document.createElement('button'); g.type = 'button'; g.className = 'icon-only'; g.setAttribute('aria-label', 'Gắn phần tử trên màn'); g.dataset.tooltip = it.target ? 'Gắn lại phần tử' : 'Gắn phần tử'; g.append(iconEl('target'));
    g.onclick = ev => { ev.stopPropagation(); startSpecPicker(it._page, it); };
    acts.append(g);
   }
   acts.append(e, d); return acts;
 }
 const conflict = it => !!(it.edited && it._base && it._file && it._file.base && (it._base.title !== it._file.base.title || it._base.text !== it._file.base.text));
 function startEdit(it) { editingId = it.id; editingNew = it._new ? it : null; refreshAll(); const f = pane.querySelector('.spec-edit textarea'); if (f) f.focus(); }
 function editForm(it) {
  const f = node('form', undefined, 'spec-edit');
  const ti = document.createElement('input'); ti.value = it.title || ''; ti.placeholder = 'Tiêu đề'; ti.setAttribute('aria-label', 'Tiêu đề đặc tả');
  const ta = document.createElement('textarea'); ta.value = it.text || ''; ta.rows = 5; ta.placeholder = 'Nội dung đặc tả'; ta.setAttribute('aria-label', 'Nội dung đặc tả');
  f.append(ti, ta);
  if (conflict(it)) {
   const w = node('div', undefined, 'spec-conflict');
   w.append(node('strong', 'Bản build mới:'), node('p', (it._base.title ? it._base.title + ' — ' : '') + (it._base.text || ''), 'rs-spec-text'));
   const use = document.createElement('button'); use.type = 'button'; use.textContent = 'Dùng bản build';
   use.onclick = () => saveItem(it, { title: it._base.title, text: it._base.text, edited: false, base: undefined });
   w.append(use); f.append(w);
  }
  const acts = node('div', undefined, 'edit-comment-actions');
  const cancelB = document.createElement('button'); cancelB.type = 'button'; cancelB.textContent = 'Hủy';
  const saveB = node('button', 'Lưu', 'primary'); saveB.type = 'submit';
  const err = node('p', '', 'spec-error'); err.setAttribute('role', 'status');
  acts.append(cancelB, saveB); f.append(acts, err);
  cancelB.onclick = () => { editingId = null; editingNew = null; refreshAll(); };
  f.onsubmit = async e => {
   e.preventDefault(); if (!ta.value.trim() && !ti.value.trim()) { err.textContent = 'Nhập tiêu đề hoặc nội dung.'; return; }
   saveB.disabled = true;
   const ok = await saveItem(it, { title: ti.value.trim(), text: ta.value.trim() }, err);
   saveB.disabled = false;
  };
  ta.addEventListener('keydown', e => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); f.requestSubmit(); } if (e.key === 'Escape') { e.stopPropagation(); cancelB.click(); } });
  return f;
 }
 function newId(pageKey, kind) { return pageKey + '.' + kind + '-' + Date.now().toString(36); }
 async function saveItem(it, patch, errEl) {
  if (!canEdit()) return false;
  const cur = (await fetchFile()) || { version: 1, specs: {}, flows: [] };
  if (!cur.specs || typeof cur.specs !== 'object') cur.specs = {};
  const pk = it._page; const arr = Array.isArray(cur.specs[pk]) ? cur.specs[pk] : (cur.specs[pk] = []);
  const i = arr.findIndex(x => x.id === it.id);
  const clean = o => { const r = {}; for (const [k, v] of Object.entries(o)) if (!k.startsWith('_') && v !== undefined && k !== 'n') r[k] = v; return r; };
  const rec = clean({ ...(i >= 0 ? arr[i] : clean(it)), ...patch });
  if (patch.edited !== false) { rec.edited = true; if (it._base) rec.base = { title: it._base.title || '', text: it._base.text || '' }; } else { delete rec.edited; delete rec.base; }
  if (i >= 0) arr[i] = rec; else arr.push(rec);
  try {
   const r = await fetch(SPECS_URL, { method: 'PUT', headers: { 'Content-Type': 'application/json', 'X-RS-Save': '1' }, body: JSON.stringify(cur) });
   if (!r.ok) { let m = 'HTTP ' + r.status; try { m = (await r.json()).error || m; } catch {} throw new Error(m); }
  } catch (e) { const m = 'Không lưu được: ' + e.message; if (errEl) errEl.textContent = m; else showToast(m, 4000); return false; }
  fileData = cur; editingId = null; editingNew = null; showToast('Đã lưu vào review-specs.json'); refreshAll(); return true;
 }

 // ---------- Chọn phần tử để thêm đặc tả giao diện (chỉ owner, app) ----------
 let specPick = null;
 function stopSpecPicker() { if (!specPick) return; specPick.overlay.remove(); try { specPick.box.remove(); } catch {} specPick = null; document.removeEventListener('keydown', specPickKey, true); }
 const specPickKey = e => { if (e.key === 'Escape') { e.stopPropagation(); stopSpecPicker(); } };
 // attachTo: mục đã có (vd. đặc tả chức năng chưa gắn) → chỉ ghi target, không mở form.
 function startSpecPicker(pageKey, attachTo) {
  if (boardMode) { showToast('Mở màn (bấm đúp) để chọn phần tử.'); return; }
  stopSpecPicker();
  const doc = C().doc; if (!doc) return;
  const box = doc.createElement('div'); box.style.cssText = 'all:initial;position:fixed;pointer-events:none;z-index:2147483646;border:2px solid ' + ACCENT + ';background:' + ACCENT + '14;box-sizing:border-box;display:none;border-radius:4px';
  doc.body.append(box);
  const overlay = node('div', undefined, 'pick-surface'); overlay.setAttribute('aria-label', 'Bấm phần tử cần đặc tả'); document.body.append(overlay);
  specPick = { overlay, box };
  const at = e => { const R = cRect(), s = R.width / C().win.innerWidth; const x = (e.clientX - R.left) / s, y = (e.clientY - R.top) / s; return doc.elementFromPoint(x, y); };
  const place = () => { const R = cRect(); Object.assign(overlay.style, { left: R.left + 'px', top: R.top + 'px', width: R.width + 'px', height: R.height + 'px' }); };
  place();
  overlay.addEventListener('pointermove', e => { const el = at(e); if (!el) return; const r = el.getBoundingClientRect(); Object.assign(box.style, { display: 'block', left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' }); });
  overlay.addEventListener('wheel', e => { e.preventDefault(); C().win.scrollBy(e.deltaX, e.deltaY); }, { passive: false });
  overlay.addEventListener('click', e => {
   const hit = at(e); stopSpecPicker(); if (!hit) return;
   const el = hit.closest('a,button,[role=button],[role=tab],input,select,textarea,label') || hit;
   const tagged = el.closest('[data-spec]');
   const target = tagged ? tagged.getAttribute('data-spec') : selectorFor(el);
   if (attachTo) { saveItem(attachTo, { target }); return; }
   startEdit({ id: newId(pageKey, 'ui'), kind: 'ui', target, title: '', text: '', _page: pageKey, _new: true });
  });
  document.addEventListener('keydown', specPickKey, true);
  showToast(attachTo ? 'Bấm phần tử ứng với mục ' + (attachTo.n || '') + ' · Esc để hủy' : 'Bấm phần tử cần đặc tả · Esc để hủy');
 }

 // ---------- Chế độ xem từng màn: chấm số trên màn (theo loại đặc tả panel đang hiện) + viền phần tử có flow ----------
 let single = { marks: [], kind: null }, hl = null, pinned = null, zTop = 1, refreshing = false;
 // Chấm đè nhau: chấm vừa chọn lên trên cùng.
 function raiseMark(it) { zTop++; const m = single.marks.find(x => x.it.id === it.id); if (m) m.m.style.zIndex = 2147483000 + zTop; }
 function clearScreenMarks(doc) {
  try { (doc || C().doc).querySelectorAll('[data-rs-spec-mark],[data-rs-spec-hl]').forEach(m => m.remove()); (doc || C().doc).querySelectorAll('[data-rs-flow]').forEach(el => el.removeAttribute('data-rs-flow')); } catch {}
 }
 function ensureScreenStyle(doc) {
  if (doc.getElementById('rs-spec-style')) return;
  const s = doc.createElement('style'); s.id = 'rs-spec-style';
  s.textContent = '[data-rs-flow]{outline:2px dashed #3155df!important;outline-offset:2px!important;border-radius:4px}' +
   '[data-rs-spec-mark]{all:initial;position:absolute;z-index:2147483000;box-sizing:border-box;min-width:22px;height:22px;padding:0 4px;border-radius:11px;background:' + ACCENT + ';color:#fff;font:700 12px/22px Inter,system-ui,sans-serif;text-align:center;box-shadow:0 0 0 4px ' + ACCENT + '33,0 2px 6px #0003;cursor:pointer;transform:translate(-50%,-50%)}' +
   '[data-rs-spec-mark].on{box-shadow:0 0 0 6px ' + ACCENT + '55,0 2px 6px #0003}' +
   '[data-rs-spec-mark].func{border-radius:6px;padding:0 5px;background:#3a4256;box-shadow:0 0 0 4px #3a425633,0 2px 6px #0003}' +
   '[data-rs-spec-mark].func.on{box-shadow:0 0 0 6px #3a425655,0 2px 6px #0003}';
  (doc.head || doc.documentElement).append(s);
 }
 function renderSingle() {
  let doc; try { doc = C().doc; } catch {}
  single = { marks: [], kind: specKind() }; pinned = null; zTop = 1;
  if (!doc || !doc.body || boardMode || (EMBED && !embedReady)) { if (doc) clearScreenMarks(doc); return; }
  clearScreenMarks(doc); ensureScreenStyle(doc);
  if (!doc._rsSpecScroll) { let raf = 0; doc._rsSpecScroll = () => { if (raf) return; raf = requestAnimationFrame(() => { raf = 0; positionSingle(); }); }; doc.addEventListener('scroll', doc._rsSpecScroll, { capture: true, passive: true }); }
  const cur = currentKeys()[0];
  if (state.flow) {
   const path = EMBED ? (manifestRow(embedId) ? embedId : pagePathFor(embedKey)) : pagePathFor(cur);
   edgesFrom(path, doc).forEach(e => { if (e.el) e.el.setAttribute('data-rs-flow', titleOfPath(e.to)); });
  }
  if (!single.kind) return;
  const { key, items } = specsFor(currentKeys());
  const list = kindItems(items, single.kind).filter(it => it.target);
  if (single.kind === 'ui' && editingNew && editingNew.kind === 'ui' && editingNew._page === (key || currentKeys()[0])) list.push({ ...editingNew, n: '+' });
  list.forEach(it => {
   const m = doc.createElement('button'); m.setAttribute('data-rs-spec-mark', it.id || ''); m.textContent = it.n; m.title = tx(it, 'title');
   if (it.kind === 'func') m.classList.add('func');
   m.onclick = e => { e.preventDefault(); e.stopPropagation(); focusItem(it); };
   doc.documentElement.append(m);
   single.marks.push({ it, m });
  });
  positionSingle();
 }
 const titleOfPath = p => { const r = reviewPages().find(x => x.path === p); return r ? ((isEn() && r.titleEn) || r.title) : p; };
 function positionSingle() {
  if (!single.marks.length || boardMode) return;
  let doc, win; try { doc = C().doc; win = C().win; } catch { return; }
  if (!doc || !win) return;
  const pts = single.marks.map(({ it, m }) => {
   const r = visRect(findTarget(doc, it.target), win);
   if (!r) { m.style.display = 'none'; return null; }
   const leftSide = r.left + r.width / 2 < win.innerWidth / 2;
   m.style.display = '';
   return { m, w: m.offsetWidth || 22, leftSide, x: leftSide ? Math.max(11, r.left) : Math.min(win.innerWidth - 11, r.right), y: r.top + Math.min(r.height / 2, 18) };
  });
  spread(pts, 22).forEach(p => { if (!p) return; p.m.style.display = ''; p.m.style.left = (p.x + win.scrollX) + 'px'; p.m.style.top = (p.y + win.scrollY) + 'px'; });
  if (hl) highlight(hl);
 }
 function highlight(it) {
  let doc; try { doc = C().doc; } catch { return; } if (!doc || boardMode) return;
  doc.querySelectorAll('[data-rs-spec-hl]').forEach(x => x.remove());
  doc.querySelectorAll('[data-rs-spec-mark].on').forEach(x => x.classList.remove('on'));
  document.querySelectorAll('.spec-item.on').forEach(x => x.classList.remove('on'));
  hl = it; if (!it) return;
  const esc = CSS.escape(it.id || '');
  doc.querySelectorAll('[data-rs-spec-mark="' + esc + '"]').forEach(x => x.classList.add('on'));
  document.querySelectorAll('.spec-item[data-spec-id="' + esc + '"]').forEach(x => x.classList.add('on'));
  let win; try { win = C().win; } catch { return; }
  const r = visRect(findTarget(doc, it.target), win); if (!r) return;
  const col = it.kind === 'func' ? '#3a4256' : ACCENT;
  const b = doc.createElement('div'); b.setAttribute('data-rs-spec-hl', '');
  b.style.cssText = 'all:initial;position:fixed;pointer-events:none;z-index:2147483645;border:2px solid ' + col + ';background:' + col + '12;border-radius:4px;box-sizing:border-box;left:' + r.left + 'px;top:' + r.top + 'px;width:' + r.width + 'px;height:' + r.height + 'px';
  doc.body.append(b);
 }
 function revealTarget(it) {
  let doc; try { doc = C().doc; } catch { return; }
  const el = findTarget(doc, it.target); if (!el) { showToast('Không tìm thấy phần tử của đặc tả này trên màn.'); return; }
  el.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'smooth' });
  setTimeout(() => { positionSingle(); highlight(it); }, 450);
 }
 // Bấm chấm trên màn: chấm lên trên cùng, giữ tô phần tử, cuộn panel tới mục tương ứng.
 function focusItem(it) {
  pinned = it; raiseMark(it); highlight(it);
  const c = pane.querySelector('.spec-item[data-spec-id="' + CSS.escape(it.id || '') + '"]');
  if (c) c.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
 }

 // ---------- Chế độ xem theo section: chấm số trong thẻ, nhãn số đặc tả, đường flow ----------
 function thumbScreen(thumb) {
  const f = thumb._frame; let d; try { d = f && f.contentDocument; } catch { return null; }
  if (!d) return null;
  if (config.embed && thumb._page.manifest) {
   const dev = d.getElementById('dev'), ifr = dev && dev.querySelector('iframe');
   let idoc; try { idoc = ifr && ifr.contentDocument; } catch {}
   if (!idoc) return null;
   const b = ifr.getBoundingClientRect(), k = b.width / (ifr.contentWindow.innerWidth || b.width || 1);
   return { doc: idoc, win: ifr.contentWindow, map: (x, y) => [b.left + x * k, b.top + y * k] };
  }
  return { doc: d, win: f.contentWindow, map: (x, y) => [x, y] };
 }
 function thumbPoint(thumb, scr, el) {
  const m = thumb._map; if (!m) return null;
  const r = visRect(el, scr.win); if (!r) return null;
  const [fx, fy] = scr.map(r.left + r.width / 2, r.top + Math.min(r.height / 2, 18));
  const x = fx * m.s + m.ox, y = fy * m.s + m.oy;
  if (x < 0 || y < 0 || x > thumb.offsetWidth || y > thumb.offsetHeight) return null;
  return [x, y];
 }
 function decorateThumb(thumb) {
  const card = thumb.closest('.board-card'); if (!card) return;
  const p = thumb._page, scr = thumbScreen(thumb);
  thumb.querySelectorAll('.rs-thumb-mark').forEach(x => x.remove());
  if (scr) thumb._edges = edgesFrom(p.path, scr.doc); else thumb._edges = null;
  if (thumb._edges && thumb._edges.some(e => e.el && !e.target)) boardGoSeen = true;
  const { items } = specsFor(keysFor(p));
  const kind = specKind();
  if (kind && scr) {
   const pts = kindItems(items, kind).map(it => {
    const el = findTarget(scr.doc, it.target), pt = el && thumbPoint(thumb, scr, el); if (!pt) return null;
    return { it, x: pt[0], y: pt[1], w: kind === 'func' ? 16 + 6 * (String(it.n).length - 1) : 16, leftSide: pt[0] < thumb.offsetWidth / 2 };
   });
   spread(pts, 16).forEach(p => {
    if (!p) return;
    const m = node('span', String(p.it.n), 'rs-thumb-mark' + (kind === 'func' ? ' func' : '')); m.style.left = p.x + 'px'; m.style.top = p.y + 'px'; m.title = tx(p.it, 'title');
    thumb.append(m);
   });
  }
 }
 function decorateBoard() { document.querySelectorAll('#boardView .board-thumb').forEach(t => { if (t._map || !t.classList.contains('loading')) decorateThumb(t); }); scheduleFlows(); }
 let flowRaf = 0;
 function scheduleFlows() { if (flowRaf) return; flowRaf = requestAnimationFrame(() => { flowRaf = 0; drawFlows(); }); }
 function drawFlows() {
  const bv = $('boardView'); if (!bv) return;
  let svg = bv.querySelector('svg.rs-flow-svg');
  if (!boardMode || !state.flow) { if (svg) svg.remove(); return; }
  if (!svg) { svg = document.createElementNS(SVGNS, 'svg'); svg.setAttribute('class', 'rs-flow-svg'); svg.setAttribute('aria-hidden', 'true'); bv.append(svg); }
  svg.replaceChildren();
  const defs = document.createElementNS(SVGNS, 'defs');
  // Mục 253: đầu mũi tên là tam giác đặc bo góc, cỡ cố định (không theo nét); 3 màu theo trạng thái, CSS chọn marker
  const tri = (id, c) => '<marker id="' + id + '" viewBox="0 0 10 10" refX="9" refY="5" markerUnits="userSpaceOnUse" markerWidth="9" markerHeight="9" orient="auto-start-reverse"><path d="M1.6 1.1Q1 .8 1 1.5V8.5Q1 9.2 1.6 8.9L9.1 5.5Q9.8 5 9.1 4.5Z" fill="' + c + '"/></marker>';
  defs.innerHTML = tri('rsArrow', '#9aa1b0') + tri('rsArrowHover', '#687186') + tri('rsArrowHot', '#3155df');
  svg.append(defs);
  svg.setAttribute('width', bv.scrollWidth); svg.setAttribute('height', bv.scrollHeight);
  const B = bv.getBoundingClientRect(), loc = r => ({ left: r.left - B.left + bv.scrollLeft, top: r.top - B.top + bv.scrollTop, right: r.right - B.left + bv.scrollLeft, bottom: r.bottom - B.top + bv.scrollTop, width: r.width, height: r.height });
  const cur = boardCurrentPath();
  const cardOf = path => bv.querySelector('.board-card[data-path="' + CSS.escape(path) + '"]');
  const boxOf = path => { const c = cardOf(path); if (!c) return null; const t = c.querySelector('.board-thumb'); if (t && t.offsetParent) return { thumb: t, r: loc(t.getBoundingClientRect()) }; const sec = c.closest('.board-section'), h = sec && sec.querySelector('.board-toggle'); return h ? { head: true, r: loc(h.getBoundingClientRect()) } : null; };
  // Gom cạnh: khai báo (flows) + quét từ thẻ đã tải (data-review-go / link)
  const edges = [], seen = new Set();
  const push = (from, to, el) => { if (!from || !to || from === to) return; const k = from + '>' + to + '>' + (el ? 'e' + edges.length : ''); if (!el && seen.has(from + '>' + to)) return; seen.add(from + '>' + to); edges.push({ from, to, el, k }); };
  document.querySelectorAll('#boardView .board-thumb').forEach(t => (t._edges || []).forEach(e => push(t._page.path, e.to, e.el)));
  mergedFlows().forEach(f => push(pagePathFor(f.from), pagePathFor(f.to), null));
  const list = edges.filter(e => state.flowAll || e.from === cur || e.to === cur);
  const lane = {}, pairN = {}, drawn = [];
  list.forEach(e => {
   const A = boxOf(e.from), Bx = boxOf(e.to); if (!A || !Bx) return;
   let sx, sy;
   if (A.thumb && e.el) { const scr = thumbScreen(A.thumb), pt = scr && thumbPoint(A.thumb, scr, e.el); if (pt) { sx = A.r.left + pt[0]; sy = A.r.top + pt[1]; } }
   if (sx === undefined) { sx = A.r.right; sy = A.head ? A.r.top + A.r.height / 2 : A.r.top + 40; }
   const n = lane[e.from] = (lane[e.from] || 0) + 1, off = ((n - 1) % 4) * 3; // lệch tối đa 9px → đường luôn nằm trong khe 32px giữa 2 thẻ
   const g = 14, tr = Bx.r;
   const ty = Bx.head ? tr.top + tr.height / 2 : Math.min(tr.bottom - 24, tr.top + 40 + off);
   let pts;
   const sameRow = Math.abs(A.r.top - tr.top) < 4 && !A.head && !Bx.head;
   if (sameRow && tr.left > A.r.right && tr.left - A.r.right < 80) { const xm = tr.left - g; pts = [[sx, sy], [xm, sy], [xm, ty], [tr.left - 2, ty]]; }
   else {
    const x1 = A.r.right + g + off, laneY = tr.top - 12 - off, x2 = tr.left - g;
    // Mục 254: x1 và x2 cùng một khe giữa 2 cột (lệch < 24px) → đi thẳng một đường dọc, bỏ đoạn vòng lên laneY
    // (trước đây sinh nấc lệch vài px, hoặc móc chữ U khi laneY nằm trên sy).
    if (Math.abs(x1 - x2) < 24) { const xm = x2 - off; pts = [[sx, sy], [xm, sy], [xm, ty], [tr.left - 2, ty]]; }
    else pts = [[sx, sy], [x1, sy], [x1, laneY], [x2, laneY], [x2, ty], [tr.left - 2, ty]];
   }
   // Mục 252: mặc định xám; bấm vào đường nào thì đường đó xanh (bấm lại hoặc bấm chỗ khác để bỏ chọn)
   const pk = e.from + '>' + e.to, key = pk + '#' + (pairN[pk] = (pairN[pk] || 0) + 1);
   const hot = key === flowSel, d = roundPath(pts, 8);
   const grp = document.createElementNS(SVGNS, 'g'); grp.setAttribute('class', 'rs-flow-edge' + (hot ? ' hot' : '')); grp.dataset.k = key;
   const hit = document.createElementNS(SVGNS, 'path'); hit.setAttribute('d', d); hit.setAttribute('class', 'rs-flow-hit');
   const path = document.createElementNS(SVGNS, 'path'); path.setAttribute('d', d);
   path.setAttribute('class', 'rs-flow-line' + (hot ? ' hot' : ''));
   const dot = document.createElementNS(SVGNS, 'circle'); dot.setAttribute('cx', sx); dot.setAttribute('cy', sy); dot.setAttribute('r', 4.5); dot.setAttribute('class', 'rs-flow-dot' + (hot ? ' hot' : ''));
   grp.append(hit, path, dot); drawn.push(grp);
  });
  drawn.sort((a, b) => a.classList.contains('hot') - b.classList.contains('hot')).forEach(g => svg.append(g)); // đường đang chọn nằm trên cùng
  if (flowSel && !drawn.some(g => g.dataset.k === flowSel)) flowSel = null;
 }
 let flowSel = null;
 document.addEventListener('click', e => {
  if (!boardMode || !state.flow) return;
  const g = e.target.closest && e.target.closest('.rs-flow-edge');
  if (g) { e.preventDefault(); e.stopPropagation(); flowSel = flowSel === g.dataset.k ? null : g.dataset.k; drawFlows(); return; }
  if (flowSel && e.target.closest && e.target.closest('#boardView')) { flowSel = null; drawFlows(); }
 }, true);
 function roundPath(pts, r) {
  const dedup = pts.filter((p, i) => i === 0 || Math.abs(p[0] - pts[i - 1][0]) > 0.5 || Math.abs(p[1] - pts[i - 1][1]) > 0.5);
  // bỏ điểm giữa nằm thẳng hàng (cùng x hoặc cùng y với 2 điểm kề) để không có góc bo giả
  const clean = dedup.filter((p, i) => { if (i === 0 || i === dedup.length - 1) return true; const a = dedup[i - 1], c = dedup[i + 1]; return !((Math.abs(a[0] - p[0]) < .5 && Math.abs(c[0] - p[0]) < .5) || (Math.abs(a[1] - p[1]) < .5 && Math.abs(c[1] - p[1]) < .5)); });
  let d = 'M' + clean[0][0] + ' ' + clean[0][1];
  for (let i = 1; i < clean.length - 1; i++) {
   const [px, py] = clean[i - 1], [cx, cy] = clean[i], [nx, ny] = clean[i + 1];
   const l1 = Math.hypot(cx - px, cy - py), l2 = Math.hypot(nx - cx, ny - cy), k = Math.min(r, l1 / 2, l2 / 2);
   const ax = cx - (cx - px) / (l1 || 1) * k, ay = cy - (cy - py) / (l1 || 1) * k, bx = cx + (nx - cx) / (l2 || 1) * k, by = cy + (ny - cy) / (l2 || 1) * k;
   d += ' L' + ax + ' ' + ay + ' Q' + cx + ' ' + cy + ' ' + bx + ' ' + by;
  }
  const last = clean[clean.length - 1]; return d + ' L' + last[0] + ' ' + last[1];
 }
 if (window.ResizeObserver) { const ro = new ResizeObserver(() => { if (boardMode) scheduleFlows(); positionBar(); }); const bv = $('boardView'); if (bv) ro.observe(bv); }

 // ---------- Điều phối ----------
 function refreshAll() {
  if (refreshing) return; refreshing = true;
  try {
  syncTabs(); syncBar();
  if (boardMode) { single.kind = specKind(); try { clearScreenMarks(); } catch {} decorateBoard(); }
  else { renderSingle(); const bv = $('boardView'); const s = bv && bv.querySelector('svg.rs-flow-svg'); if (s) s.remove(); }
  renderPane();
  } finally { refreshing = false; }
 }
 window.RS_SPECS = {
  hook(type, arg) {
   if (type === 'position') { positionSingle(); return; }
   if (type === 'shell') { if (specKind() !== single.kind) { refreshAll(); return; } syncBar(); positionSingle(); return; }
   if (type === 'comments') { if (side.classList.contains('rs-spec-tab')) setSideTab('comments'); return; }
   if (type === 'thumb') { decorateThumb(arg); scheduleFlows(); return; }
   if (type === 'board-layout') { scheduleFlows(); return; }
   if (type === 'select') { scheduleFlows(); if (!pane.hidden) renderPane(); return; }
   if (type === 'screen') { if (specPick) stopSpecPicker(); editingId = null; editingNew = null; refreshAll(); return; }
   refreshAll(); // data, mode
  },
  get state() { return { ...state }; },
  data: () => ({ specs: mergedSpecs(), flows: mergedFlows(), file: fileData, canSave, canEdit: canEdit() }),
 };
 // Mục 244: Shift+Y bật/tắt panel Đặc tả (bỏ qua khi đang gõ).
 window.addEventListener('keydown', e => {
  if (!e.shiftKey || e.ctrlKey || e.metaKey || e.altKey || e.code !== 'KeyY' || e.repeat) return;
  const t = document.activeElement;
  if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
  if (isMobileChromeless()) return;
  e.preventDefault(); toggle('spec');
 });
 window.addEventListener('resize', () => { positionBar(); positionSingle(); });
 if ($('count')) new MutationObserver(() => syncBar()).observe($('count'), { childList: true, characterData: true, subtree: true });
 // Nạp file + kiểm tra quyền ghi (app Electron) rồi vẽ.
 (async () => {
  const [f, caps] = await Promise.all([fetchFile(), fetch(new URL('__rs/caps', location.href), { cache: 'no-store' }).then(r => r.ok ? r.json() : null).catch(() => null)]);
  fileData = f; canSave = !!(caps && caps.save);
  if (state.ui || state.func) setSideTab(state.ui ? 'ui' : 'func'); else refreshAll();
  // Vai trò (myRole) có sau khi đăng nhập → vẽ lại 1 lần để hiện nút sửa cho owner.
  let tries = 0; const t = setInterval(() => { if ((typeof myRole !== 'undefined' && myRole) || ++tries > 40) { clearInterval(t); refreshAll(); } }, 250);
 })();
 syncBar();
})();
