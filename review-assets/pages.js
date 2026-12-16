// Trang "Các trang": 2 chế độ xem.
// - Theo section (board, mục 222/225): renderBoard trong shell-core.js (iframe HTML sống thu nhỏ).
// - Danh sách: như trước.
// Không bắt đăng nhập (mục 224): màn review vốn xem được không cần đăng nhập; chưa đăng nhập thì không có số bình luận.
(async function () {
 const identity = await resolveSession();
 const member = !!(identity.signedIn && identity.role);
 if (member) renderIdentity(identity);
 $('overviewLink').hidden = identity.role !== 'owner';
 const isOwner = member && identity.role === 'owner';

 const records = member ? await loadComments() : [];
 await loadNumbersFile(); applyPageNumbers(); // mục 247
 let pages = reviewPages();
 // Prototype 1 file: đọc manifest sống từ file (handoff mới không cần import lại).
 if (config.embed) {
  try {
   const html = await (await fetch(config.entry.split(/[?#]/)[0], { cache: 'no-cache' })).text();
   const m = extractManifestText(html);
   if (m) {
    config.pages = m.pages.map(p => ({ path: p.id, title: p.title, titleEn: p.titleEn, group: p.group, kind: p.kind, parent: p.parent, screen: p.screen, manifest: true }));
    config.aliases = m.aliases || {};
    applyPageNumbers(m);
    pages = reviewPages();
   }
  } catch {}
 }

 const openCount = records.filter(c => c.status === 'open').length;
 $('pagesSummary').textContent = isOwner
  ? pages.length + ' trang HTML · ' + openCount + ' bình luận đang sửa'
  : pages.length + ' trang HTML để review';
 // Giữ ?preview= (xem thử) khi bấm sang màn review.
 const previewQ = new URLSearchParams(location.search).get('preview');

 const pageHref = p => 'index.html?page=' + encodeURIComponent(p.path) + (previewQ ? '&preview=' + encodeURIComponent(previewQ) : '');
 const isEnUi = () => !!(window.RS_I18N && RS_I18N.lang === 'en');
 const titleOf = p => pageLabel(p, (isEnUi() && p.titleEn) ? p.titleEn : p.title);
 const counts = p => { const r = pageRecords(records, p), open = r.filter(c => c.status === 'open').length; return { open, resolved: r.length - open }; };

 const VIEW_KEY = 'rs-pages-view';
 let mode = 'board'; try { if (localStorage.getItem(VIEW_KEY) === 'list') mode = 'list'; } catch {}
 const toggle = $('pagesViewToggle');
 function syncToggle() {
  toggle.querySelectorAll('[data-view]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.view === mode)));
 }
 toggle.querySelectorAll('[data-view]').forEach(b => b.onclick = () => {
  if (mode === b.dataset.view) return;
  mode = b.dataset.view; try { localStorage.setItem(VIEW_KEY, mode); } catch {}
  syncToggle(); render();
 });

 function render() {
  if (mode === 'board') renderBoard_(); else renderList();
 }

 function renderList() {
  stopThumbs();
  $('pagesBoard').hidden = true;
  const list = $('pagesList');
  list.hidden = false;
  list.replaceChildren();
  for (const p of pages) {
   const row = document.createElement('a');
   row.className = 'page-row'; row.href = pageHref(p);
   const name = node('span'); name.append(iconEl('fileText'), node('span', undefined, 'page-name-text')); name.querySelector('.page-name-text').append(node('strong', titleOf(p)), node('small', p.path));
   row.append(name);
   if (isOwner) { const c = counts(p); row.append(node('span', c.open + ' đang sửa · ' + c.resolved + ' đã sửa', 'page-count')); }
   list.append(row);
  }
  if (!pages.length) list.append(node('p', 'Chưa có trang nào được import.', 'empty'));
 }

 // ---- Board: dùng renderBoard chung (shell-core.js), HTML sống ----
 function renderBoard_() {
  $('pagesList').hidden = true;
  const board = $('pagesBoard');
  board.hidden = false;
  renderBoard(board, pages, { titleOf, groupTitle: g => groupLabel(g, isEnUi()), href: pageHref, badge: p => isOwner ? counts(p).open : 0 });
 }
 function stopThumbs() { const b = $('pagesBoard'); if (b._boardStop) b._boardStop(); }

 // Đổi ngôn ngữ (công tắc VI/EN nơi khác) → dựng lại tên thẻ.
 window.addEventListener('storage', e => { if (e.key === 'rs-lang') render(); });
 syncToggle();
 render();
})();

// Cắt window.REVIEW_MANIFEST (JSON thuần) từ HTML — cùng cách tools/import-project.mjs.
function extractManifestText(html) {
 const m = /window\.REVIEW_MANIFEST\s*=\s*\{/.exec(html);
 if (!m) return null;
 let i = m.index + m[0].length - 1, depth = 0, inStr = false, esc = false;
 for (let j = i; j < html.length; j++) {
  const ch = html[j];
  if (inStr) { if (esc) esc = false; else if (ch === '\\') esc = true; else if (ch === '"') inStr = false; continue; }
  if (ch === '"') inStr = true;
  else if (ch === '{') depth++;
  else if (ch === '}' && --depth === 0) {
   try { const o = JSON.parse(html.slice(i, j + 1)); return o && (o.contract === 1 || o.contract === 2) && Array.isArray(o.pages) && o.pages.length ? o : null; } catch { return null; }
  }
 }
 return null;
}
