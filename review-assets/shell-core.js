// Shared across index.html / pages.html / owner/overview.html:
// Supabase client, session + role resolution, comment loading, and a
// couple of small render helpers every screen needs.
const $ = id => document.getElementById(id);
const config = window.REVIEW_CONFIG;
const SUPABASE_CONFIG = window.SUPABASE_CONFIG || {};
const SUPABASE_READY = !!(window.supabase && SUPABASE_CONFIG.url && SUPABASE_CONFIG.anonKey && !SUPABASE_CONFIG.url.includes('YOUR-PROJECT'));
const sb = SUPABASE_READY ? window.supabase.createClient(SUPABASE_CONFIG.url, SUPABASE_CONFIG.anonKey) : null;

function node(tag, text, cls) { const el = document.createElement(tag); if (text !== undefined) el.textContent = text; if (cls) el.className = cls; return el; }

// Avatar helpers for author initials/colors — used by the comment popup
// (view.js) to visually distinguish who wrote what, matching the reviewer
// look requested for the "note-popup".
const AVATAR_COLORS = ['#f2994a','#27ae60','#9b51e0','#eb5757','#2f80ed','#c2942c','#2d9cdb','#bb6bd9'];
function avatarColor(text) { text = text || '?'; let h = 0; for (let i = 0; i < text.length; i++) h = (h * 31 + text.charCodeAt(i)) >>> 0; return AVATAR_COLORS[h % AVATAR_COLORS.length]; }
function avatarLetter(text) { text = (text || '?').trim(); return text ? text.charAt(0).toUpperCase() : '?'; }
function timeAgo(dateStr) {
 const diffMs = Date.now() - new Date(dateStr).getTime();
 const min = Math.floor(diffMs / 60000), hr = Math.floor(diffMs / 3600000), day = Math.floor(diffMs / 86400000);
 if (min < 1) return 'vừa xong';
 if (min < 60) return min + ' phút trước';
 if (hr < 24) return hr + ' giờ trước';
 if (day < 30) return day + ' ngày trước';
 return new Date(dateStr).toLocaleDateString('vi-VN');
}

// Image attachments: comments/replies can carry pasted/uploaded images,
// stored in Supabase Storage (bucket "comment-images", public read — see
// supabase/schema.sql for the bucket + policy migration this needs, which
// the project owner runs once in the Supabase SQL editor) and referenced
// from the "attachments" jsonb column as [{url, name}].
const ATTACH_BUCKET = 'comment-images';
const MAX_ATTACHMENTS = 4;
const MAX_ATTACHMENT_DIM = 1600;

// Downscales + re-encodes an image file client-side before upload (keeps
// pasted screenshots/photos from clients small) via an off-DOM canvas.
function compressImageFile(file, maxDim, quality) {
 maxDim = maxDim || MAX_ATTACHMENT_DIM; quality = quality || 0.82;
 return new Promise((resolve, reject) => {
  const img = new Image();
  const reader = new FileReader();
  reader.onerror = () => reject(new Error('Không đọc được ảnh'));
  reader.onload = () => {
   img.onerror = () => reject(new Error('Ảnh không hợp lệ'));
   img.onload = () => {
    let width = img.naturalWidth, height = img.naturalHeight;
    if (width > maxDim || height > maxDim) {
     const scale = maxDim / Math.max(width, height);
     width = Math.round(width * scale); height = Math.round(height * scale);
    }
    const canvas = document.createElement('canvas'); canvas.width = width; canvas.height = height;
    canvas.getContext('2d').drawImage(img, 0, 0, width, height);
    canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('Nén ảnh thất bại')), 'image/jpeg', quality);
   };
   img.src = reader.result;
  };
  reader.readAsDataURL(file);
 });
}

// Compresses + uploads one image file to the comment-images bucket, under
// a folder named after the project id (that folder name is what the
// storage RLS policy checks against project_role()), and returns its
// public URL for storing in the comment/reply row.
async function uploadCommentAttachment(file) {
 if (!SUPABASE_READY) throw new Error('Chưa nối Supabase');
 const blob = await compressImageFile(file);
 const path = `${config.projectId}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.jpg`;
 const { error } = await sb.storage.from(ATTACH_BUCKET).upload(path, blob, { contentType: 'image/jpeg' });
 if (error) throw error;
 const { data } = sb.storage.from(ATTACH_BUCKET).getPublicUrl(path);
 return { url: data.publicUrl, name: file.name || 'image.jpg' };
}

function fromRow(row) {
 return { id: row.id, page: row.page, author: row.author_email, content: row.content, status: row.status,
  createdAt: row.created_at, replies: (row.comment_replies||[]).slice().sort((a,b)=>new Date(a.created_at)-new Date(b.created_at)).map(r=>({author:r.author_email, content:r.content, createdAt:r.created_at, attachments: Array.isArray(r.attachments) ? r.attachments : []})),
  viewport: {width: row.viewport_width, height: row.viewport_height}, device: row.device, viewContext: row.view_context || null,
  selector: row.selector || undefined, elementText: row.element_text || '',
  offsetX: row.offset_x, offsetY: row.offset_y, x: row.pos_x, y: row.pos_y,
  attachments: Array.isArray(row.attachments) ? row.attachments : [] };
}

async function loadComments() {
 if (!SUPABASE_READY) return [];
 const { data, error } = await sb.from('comments').select('*, comment_replies(*)').eq('project_id', config.projectId).order('created_at', {ascending:true});
 if (error) { console.error('loadComments', error); return []; }
 return (data||[]).map(fromRow);
}

function subscribeRealtime(onChange) {
 if (!SUPABASE_READY) return null;
 return sb.channel('comments-'+config.projectId)
  .on('postgres_changes', {event:'*', schema:'public', table:'comments', filter:`project_id=eq.${config.projectId}`}, onChange)
  .on('postgres_changes', {event:'*', schema:'public', table:'comment_replies'}, onChange)
  .subscribe();
}

// Pages configured for review, excluding anything that looks like a
// reusable partial/component folder (importer already filters most of
// this at import time; this is a defensive second pass).
function reviewPages() {
 // Trang khai báo qua REVIEW_MANIFEST (prototype 1 file): path là id manifest,
 // không phải đường dẫn file → không lọc theo đuôi .html.
 return (config.pages||[]).filter(p=>p.manifest||(/\.html?$/i.test(p.path)&&!p.path.split('/').some(part=>['components','partials','includes','assets','css','js','images'].includes(part.toLowerCase()))));
}
// ---- Mục 247: số nhóm / màn / ngoại lệ (1. Trang chủ › 1.2. Tìm kiếm › 1.2.1. …) ----
// Nguồn: REVIEW_MANIFEST.groups + pages[].no (ưu tiên), hoặc file review-numbers.json cạnh file entry
// ({ groups:[{name,nameEn,no}], pages:[{id,no}], retired }). Không có cả 2 → giữ như cũ (không số, thứ tự cũ).
// Chỉ đổi cách hiển thị + thứ tự; id trang (khoá bình luận) giữ nguyên. "retired" bỏ qua.
function cmpNo(a, b) {
 const x = String(a).split('.').map(Number), y = String(b).split('.').map(Number);
 for (let i = 0; i < Math.max(x.length, y.length); i++) { const d = (x[i] ?? -1) - (y[i] ?? -1); if (d) return d; }
 return 0;
}
function normNumbers(groups, pageList, source) {
 const pages = {};
 (pageList || []).forEach(p => { if (p && p.id && p.no != null && p.no !== '') pages[p.id] = String(p.no); });
 const gs = (Array.isArray(groups) ? groups : []).filter(g => g && g.name && g.no != null && g.no !== '').map(g => ({ name: g.name, nameEn: g.nameEn || '', no: String(g.no) }));
 return gs.length || Object.keys(pages).length ? { groups: gs, pages, source } : null;
}
let rsNumbersFile = null, rsNumbersManifest = null, pageNumbers = null;
async function loadNumbersFile() {
 rsNumbersFile = null;
 try {
  if (!config.entry) return null;
  const u = new URL('review-numbers.json', new URL(config.entry, location.href));
  const r = await fetch(u, { cache: 'no-store' });
  if (r.ok) { const d = await r.json(); rsNumbersFile = normNumbers(d.groups, d.pages, 'file'); }
 } catch {}
 return rsNumbersFile;
}
// manifest: REVIEW_MANIFEST vừa đọc (undefined = dùng lại manifest lần trước). Gắn p.no, xếp config.pages theo số.
function applyPageNumbers(manifest) {
 if (manifest !== undefined) rsNumbersManifest = manifest ? normNumbers(manifest.groups, manifest.pages, 'manifest') : null;
 const n = rsNumbersManifest || rsNumbersFile; pageNumbers = n;
 if (!Array.isArray(config.pages)) return false;
 config.pages.forEach(p => { const no = n && n.pages[p.path]; if (no) p.no = no; else delete p.no; });
 if (!n) return false;
 config.pages = [...config.pages.filter(p => p.no).sort((a, b) => cmpNo(a.no, b.no)), ...config.pages.filter(p => !p.no)];
 return true;
}
const hasPageNumbers = () => !!pageNumbers && (config.pages || []).some(p => p.no);
function groupLabel(name, en) {
 const g = pageNumbers && pageNumbers.groups.find(x => x.name === name);
 const t = (en && g && g.nameEn) || name || '';
 return g ? g.no + '. ' + t : t;
}
const pageLabel = (p, title) => (p && p.no ? p.no + '. ' : '') + (title || '');
// Bình luận của 1 dòng trang. Trang thường: page === '/'+path. Trang manifest:
// khoá bình luận = id dòng, hoặc mã màn thật (p.screen), hoặc 1 mã màn được
// gom vào dòng này qua config.aliases (xem docs/review-manifest-contract.md).
function pageRecords(records, p) {
 if (!p.manifest) return records.filter(c=>c.page==='/'+p.path);
 const aliases = config.aliases || {};
 return records.filter(c => {
  const k = (c.page||'').replace(/^\//,'');
  return k === p.path || (p.screen && k === p.screen) || aliases[k] === p.path;
 });
}

// Resolve the caller's identity once per page load: session (if any) and
// their real role from project_members. Every screen calls this before
// rendering anything that depends on who's asking.
async function resolveSession() {
 // ?preview=owner|reviewer simulates an identity without a real session —
 // useful for trying the UI before Supabase is configured, or for testing
 // either role without switching accounts. Checked first so it works
 // regardless of SUPABASE_READY.
 const preview = new URLSearchParams(location.search).get('preview');
 if (preview === 'owner' || preview === 'reviewer') {
  return { signedIn:true, email: preview==='owner' ? 'owner-preview@local' : 'reviewer-preview@local', role: preview, preview:true };
 }
 if (!SUPABASE_READY) return { signedIn:false, email:'', role:null };
 const { data } = await sb.auth.getSession();
 if (!data.session) return { signedIn:false, email:'', role:null };
 const email = (data.session.user.email||'').toLowerCase();
 const { data: memberRow } = await sb.from('project_members').select('role').eq('project_id', config.projectId).eq('email', email).maybeSingle();
 return { signedIn:true, email, role: memberRow ? memberRow.role : null };
}

// Called by pages.html and owner/overview.html (index.html handles its
// own sign-in form instead of redirecting). Sends the visitor back to the
// viewer — with ?next= so index.html can bounce them back here — when
// they're not signed in, or not privileged enough for this screen.
async function requireAuth(minRole) {
 const identity = await resolveSession();
 if (!identity.signedIn || !identity.role || (minRole === 'owner' && identity.role !== 'owner')) {
  // Keep the "owner/" prefix so index.html can send the visitor back to
  // the exact screen (owner/overview.html, not a nonexistent root file).
  const file = location.pathname.split('/').pop();
  const back = location.pathname.includes('/owner/') ? 'owner/' + file : file;
  location.href = rootPath('index.html') + '?next=' + encodeURIComponent(back);
  return null;
 }
 return identity;
}

// owner/overview.html is one folder deeper than index.html/pages.html —
// this keeps links correct regardless of which screen is calling it.
function rootPath(file) { return (location.pathname.includes('/owner/') ? '../' : '') + file; }

// Tài khoản trên header (mục 194): avatar tròn 36px, bấm mở menu "Đã đăng nhập" + email + hành động.
// actions: [{ label, icon, onClick }]
function accountMenu(email, actions = []) {
 const wrap = node('div', undefined, 'account');
 const btn = node('button', avatarLetter(email), 'account-avatar'); btn.type = 'button';
 btn.style.background = avatarColor(email); btn.title = email;
 btn.setAttribute('aria-label', 'Tài khoản: ' + email); btn.setAttribute('aria-haspopup', 'menu'); btn.setAttribute('aria-expanded', 'false');
 const menu = node('div', undefined, 'account-menu'); menu.hidden = true; menu.setAttribute('role', 'menu');
 const head = node('div', undefined, 'account-menu-head');
 const em = node('strong', email, 'account-menu-email'); em.title = email;
 head.append(node('span', 'Đã đăng nhập', 'account-menu-label'), em); menu.append(head);
 const close = () => { menu.hidden = true; btn.setAttribute('aria-expanded', 'false'); document.removeEventListener('pointerdown', outside, true); document.removeEventListener('keydown', onKey, true); window.removeEventListener('blur', close); };
 const outside = e => { if (!wrap.contains(e.target)) close(); };
 const onKey = e => { if (e.key === 'Escape') { close(); btn.focus(); } };
 for (const a of actions) {
  const it = node('button', undefined, 'account-menu-item'); it.type = 'button'; it.setAttribute('role', 'menuitem');
  if (a.icon) it.append(iconEl(a.icon));
  it.append(document.createTextNode(a.label)); it.onclick = () => { close(); a.onClick(); }; menu.append(it);
 }
 btn.onclick = () => {
  if (!menu.hidden) { close(); return; }
  menu.hidden = false; btn.setAttribute('aria-expanded', 'true');
  document.addEventListener('pointerdown', outside, true); document.addEventListener('keydown', onKey, true);
  // Bấm vào iframe preview không phát pointerdown ở trang ngoài → dùng blur của cửa sổ (iframe nhận focus) để đóng menu (mục 195).
  window.addEventListener('blur', close);
 };
 wrap.append(btn, menu);
 return wrap;
}

function renderIdentity(identity) {
 const box = $('identityBox'); if (!box) return;
 box.hidden = false;
 box.replaceChildren(accountMenu(identity.email + (identity.preview ? ' (xem thử)' : ''), [{
  label: 'Đăng xuất', icon: 'logout',
  onClick: async () => { if (SUPABASE_READY && !identity.preview) await sb.auth.signOut(); location.href = rootPath('index.html'); },
 }]));
}

// Empty state dùng chung (mục 161): icon trong vòng tròn nhạt + tiêu đề + mô tả + nút hành động tuỳ chọn.
// emptyState({ icon: 'comments', title: '...', text: '...', action: { label: '...', icon: 'pin', onClick: fn } })
function emptyState(o = {}) {
  const box = node('div', undefined, 'empty-state');
  if (o.icon && typeof iconEl === 'function') { const ic = node('div', undefined, 'empty-state-icon'); ic.append(iconEl(o.icon)); box.append(ic); }
  if (o.title) box.append(node('p', o.title, 'empty-state-title'));
  if (o.text) box.append(node('p', o.text, 'empty-state-text'));
  if (o.action) {
    const b = node('button', undefined, 'empty-state-action'); b.type = 'button';
    if (o.action.icon && typeof iconEl === 'function') b.append(iconEl(o.action.icon));
    b.append(document.createTextNode(o.action.label)); b.onclick = o.action.onClick; box.append(b);
  }
  return box;
}

// ---- Board "Theo section" (mục 222/225) — dùng chung cho index.html (chế độ xem trong khung review) và pages.html ----
// Mỗi section (pages[].group; dự án nhiều file = thư mục) 1 nhóm thẻ; mỗi thẻ là iframe HTML sống thu nhỏ (không dùng
// ảnh chụp → không vỡ/mờ), chỉ tải khi cuộn tới, tối đa 3 iframe tải cùng lúc. Prototype embed: chờ review:page ready
// rồi cắt đúng vùng màn (#dev iframe), bỏ khung máy.
// opts: { scrollRoot, titleOf(p), href(p), onOpen(p, event), badge(p) → số|0, current: path, view: {theme,lang},
//        onThumbReady(thumb) (mục 234: thẻ đã tải + cắt xong; thumb._frame, thumb._map), onLayout() (thu/mở section) }
const BOARD_SIZE = { mobile: [390, 844], tablet: [820, 1180], desktop: [1440, 900] };
const BOARD_CARD_W = { mobile: 220, tablet: 300, desktop: 360 };
function boardDevice() {
 const d = Array.isArray(config.devices) ? config.devices : [];
 if (config.embed) return d.includes('mobile') || !d.includes('tablet') ? 'mobile' : 'tablet';
 if (!d.length || d.includes('desktop') || d.includes('fullwidth')) return 'desktop';
 return d.includes('tablet') ? 'tablet' : 'mobile';
}
function boardSectionOf(p) {
 if (p.group) return p.group;
 const parts = String(p.path).split('/');
 return parts.length > 1 ? parts.slice(0, -1).join(' / ') : 'Trang';
}
// Mục 239: chỉ dùng CSS zoom ở trình duyệt có zoom chuẩn hoá (Chromium ≥ 128 — Chrome, Edge, app Electron 32 — và Firefox).
// Safari/WebKit (kể cả Chrome trên iOS) vẫn báo hỗ trợ zoom nhưng co nội dung iframe thêm 1 lần nữa → màn nhỏ hơn khung,
// lệch góc; ở đó dùng transform scale như trước mục 228.
const BOARD_ZOOM = (() => {
 if (typeof CSS === 'undefined' || !CSS.supports || !CSS.supports('zoom', '0.5')) return false;
 const ua = navigator.userAgent, m = ua.match(/Chrome\/(\d+)/);
 return (!!m && +m[1] >= 128) || /Firefox\//.test(ua);
})();
function boardRadiusKey(device) { return 'rs-board-radius:' + location.pathname.replace(/[^/]*$/, '') + device; }
function boardRadiusRatio(device) {
 try { const t = localStorage.getItem(boardRadiusKey(device)), v = parseFloat(t); if (t !== null && v >= 0 && v < 0.5) return v; } catch {}
 return device === 'mobile' ? 28 / 375 : 0;
}
function boardAspect(device) {
 try { const v = parseFloat(localStorage.getItem(boardRadiusKey(device) + ':aspect')); if (v > 0.2 && v < 3) return v; } catch {}
 return device === 'mobile' ? 375 / 812 : 0;
}
// Đặt tỉ lệ thẻ cho cả board; trả true nếu vừa đổi (thẻ đổi cao → cần đo/cắt lại).
function setBoardAspect(container, device, aspect) {
 if (!(aspect > 0.2 && aspect < 3)) return false;
 const v = aspect.toFixed(4), cur = container.style.getPropertyValue('--thumb-ratio').trim();
 try { localStorage.setItem(boardRadiusKey(device) + ':aspect', v); } catch {}
 if (cur === v) return false;
 container.style.setProperty('--thumb-ratio', v);
 return true;
}
function setBoardRadius(container, device, ratio) {
 if (!(ratio >= 0 && ratio < 0.5)) return;
 if (ratio) container.style.setProperty('--thumb-radius', (ratio * BOARD_CARD_W[device]).toFixed(1) + 'px');
 else container.style.removeProperty('--thumb-radius'); // màn không bo góc → thẻ bo 6px như thẻ thường
 try { localStorage.setItem(boardRadiusKey(device), ratio.toFixed(4)); } catch {}
}
let boardRowSeq = 0;
function boardCollapseKey() { return 'rs-board-collapsed:' + location.pathname.replace(/[^/]*$/, ''); }
function boardCollapsed() { try { const v = JSON.parse(localStorage.getItem(boardCollapseKey()) || '[]'); return Array.isArray(v) ? v : []; } catch { return []; } }
function boardSetCollapsed(name, collapsed) {
 const list = boardCollapsed().filter(x => x !== name);
 if (collapsed) list.push(name);
 try { localStorage.setItem(boardCollapseKey(), JSON.stringify(list)); } catch {}
}
function renderBoard(container, pages, opts) {
 opts = opts || {};
 if (container._boardStop) container._boardStop();
 container.replaceChildren();
 if (!pages.length) { container.append(node('p', 'Chưa có trang nào được import.', 'empty board-empty')); return; }
 const device = boardDevice(), [vw, vh] = BOARD_SIZE[device];
 container.style.setProperty('--card-w', BOARD_CARD_W[device] + 'px');
 container.style.setProperty('--thumb-ratio', vw + ' / ' + vh);
 // Mục 228: góc bo thẻ đặt chung cho cả board (biến --thumb-radius) ngay từ lúc đang tải, theo tỉ lệ đã đo lần trước
 // (lưu localStorage), chưa có thì ước theo khung mobile phổ biến (bo 28/375) → thẻ đang tải và đã tải bo bằng nhau.
 container.style.removeProperty('--thumb-radius');
 if (config.embed) {
  const q = boardRadiusRatio(device); if (q) container.style.setProperty('--thumb-radius', (q * BOARD_CARD_W[device]).toFixed(1) + 'px');
  const ar = boardAspect(device); if (ar) container.style.setProperty('--thumb-ratio', ar.toFixed(4));
 }
 const titleOf = opts.titleOf || (p => p.title);
 let queue = [], running = 0, stopped = false;
 const MAX = 3;
 const observer = new IntersectionObserver(entries => entries.forEach(e => {
  if (!e.isIntersecting) return;
  observer.unobserve(e.target); queue.push(e.target); pump();
 }), { root: opts.scrollRoot || null, rootMargin: '300px 0px' });
 const listeners = new Set();
 // Khoá cuộn: prototype trong thẻ có thể gọi scrollIntoView (lan ra khung cha) → board tự nhảy. Chỉ chấp nhận cuộn
 // khi người dùng vừa thao tác (lăn chuột, chạm, phím, bấm/kéo thanh cuộn); cuộn khác bị trả về vị trí cũ.
 const sc = opts.scrollRoot || document.scrollingElement, evTarget = opts.scrollRoot || window;
 let lastTop = sc.scrollTop, lastLeft = sc.scrollLeft, userAt = 0;
 const markUser = () => { userAt = Date.now(); };
 const onScroll = () => {
  if (Date.now() - userAt < 800) { lastTop = sc.scrollTop; lastLeft = sc.scrollLeft; return; }
  if (sc.scrollTop !== lastTop || sc.scrollLeft !== lastLeft) { sc.scrollTop = lastTop; sc.scrollLeft = lastLeft; }
 };
 const userEvents = ['wheel', 'touchstart', 'touchmove', 'keydown', 'pointerdown'];
 userEvents.forEach(t => window.addEventListener(t, markUser, { capture: true, passive: true }));
 evTarget.addEventListener('scroll', onScroll, { passive: true });
 container._boardStop = () => { stopped = true; observer.disconnect(); queue = []; listeners.forEach(fn => window.removeEventListener('message', fn)); listeners.clear(); userEvents.forEach(t => window.removeEventListener(t, markUser, { capture: true })); evTarget.removeEventListener('scroll', onScroll); };
 function pump() { while (!stopped && running < MAX && queue.length) { running++; load(queue.shift(), () => { running = Math.max(0, running - 1); pump(); }); } }
 function load(thumb, done) {
  const p = thumb._page, embed = !!(config.embed && p.manifest), pad = embed ? 96 : 0, fw = vw + pad, fh = vh + pad;
  const f = document.createElement('iframe');
  f.className = 'board-frame'; f.tabIndex = -1; f.inert = true; // không nhận focus (màn tự focus ô nhập sẽ cuộn board) f.setAttribute('aria-hidden', 'true'); f.title = '';
  f.style.width = fw + 'px'; f.style.height = fh + 'px';
  let finished = false, sentView = false;
  // Mục 228: co bằng CSS zoom (trình duyệt dựng lại đúng cỡ → chữ, icon, lớp backdrop-filter như tab bar vẫn nét); không
  // hỗ trợ zoom thì mới dùng transform scale. Kích thước thẻ lấy theo border-box (thẻ không có border, viền là box-shadow) và
  // phủ tràn 1px mỗi cạnh để mép màn (khử răng cưa, nền khung prototype) không lộ thành vòng viền.
  const fit = r => {
   const tw = thumb.offsetWidth, th = thumb.offsetHeight;
   r = r || { left: (fw - vw) / 2, top: (fh - vh) / 2, width: vw, height: vh };
   const s = Math.max((tw + 2) / r.width, (th + 2) / r.height);
   const ox = -r.left * s - (r.width * s - tw) / 2, oy = -r.top * s - 1;
   if (BOARD_ZOOM) { f.style.transform = ''; f.style.zoom = s; f.style.left = ox / s + 'px'; f.style.top = oy / s + 'px'; }
   else f.style.transform = 'translate(' + ox + 'px,' + oy + 'px) scale(' + s + ')';
   thumb._map = { s, ox, oy }; // mục 234: toạ độ trong khung nhúng → toạ độ trong thẻ (x*s+ox, y*s+oy)
   return s;
  };
  // Góc bo của màn (mục 226): lấy góc bo lớn nhất của vùng màn và khung máy (#dev), quy ra px đang vẽ rồi nhân tỉ lệ thẻ
  // → thẻ bo đúng bằng góc màn HTML, không lộ góc.
  const radiusOf = els => {
   let best = 0;
   for (const el of els) {
    if (!el) continue;
    try {
     const cs = el.ownerDocument.defaultView.getComputedStyle(el), px = parseFloat(cs.borderTopLeftRadius) || 0;
     const k = el.offsetWidth ? el.getBoundingClientRect().width / el.offsetWidth : 1;
     best = Math.max(best, px * k);
    } catch {}
   }
   return best;
  };
  const finish = () => {
   if (finished) return; finished = true;
   window.removeEventListener('message', onMsg); listeners.delete(onMsg);
   if (embed) {
    // Đổi tỉ lệ có thể làm khung nhúng đổi cỡ 1px → prototype căn lại #dev; đo lại vài lần tới khi vị trí đứng yên.
    let prev = '';
    const crop = n => {
     if (stopped) return;
     try {
      const doc = f.contentDocument, dev = doc && doc.getElementById('dev'), t = dev && (dev.querySelector('iframe') || dev);
      const r = t && t.getBoundingClientRect();
      if (r && r.width > 40 && r.height > 40) {
       const key = [r.left, r.top, r.width, r.height, thumb.offsetWidth, thumb.offsetHeight].map(v => v.toFixed(2)).join();
       if (key === prev) return;
       prev = key;
       // Mục 230: thẻ lấy đúng tỉ lệ màn thật (vd. 375×812) thay vì khung chuẩn 390×844 → không cắt mép dưới (home indicator).
       if (setBoardAspect(container, device, r.width / r.height) && n > 0) { prev = ''; setTimeout(() => crop(n - 1), 60); return; }
       const s = fit({ left: r.left, top: r.top, width: r.width, height: r.height });
       setBoardRadius(container, device, radiusOf([t, dev]) * s / thumb.offsetWidth);
       if (opts.onThumbReady) try { opts.onThumbReady(thumb); } catch {}
      }
     } catch {}
     if (n > 0) setTimeout(() => crop(n - 1), 250);
    };
    crop(3);
   }
   thumb.classList.remove('loading');
   if (!embed && opts.onThumbReady) try { opts.onThumbReady(thumb); } catch {}
   done();
  };
  const onMsg = e => {
   const d = e.data;
   if (e.source !== f.contentWindow || !d || d.type !== 'review:page' || !d.ready) return;
   // Theme/ngôn ngữ đang xem trong RS → gửi cho thẻ, chờ màn dựng lại (ready lần nữa) rồi mới cắt.
   if (opts.view && !sentView) { sentView = true; try { f.contentWindow.postMessage({ type: 'review:view', ...opts.view }, '*'); } catch {} setTimeout(finish, 1500); return; }
   setTimeout(finish, 200);
  };
  if (embed) { window.addEventListener('message', onMsg); listeners.add(onMsg); }
  f.onload = () => { if (!embed) setTimeout(finish, 300); };
  setTimeout(finish, embed ? 10000 : 6000);
  fit();
  f.src = embed
   ? new URL(config.entry, location.href).href.split('#')[0] + '#' + encodeURIComponent(p.path)
   : new URL('project/' + String(p.path).replace(/^\/+/, ''), location.href).href;
  thumb._frame = f;
  thumb.append(f);
 }
 const groups = [];
 pages.forEach(p => { const g = boardSectionOf(p); if (!groups.includes(g)) groups.push(g); });
 for (const g of groups) {
  const members = pages.filter(p => boardSectionOf(p) === g);
  // Có số (mục 247): giữ thứ tự số — ngoại lệ ngay sau màn cha. Không số: ngoại lệ dồn cuối section như cũ.
  const ordered = members.some(p => p.no) ? members : [...members.filter(p => p.kind !== 'edge'), ...members.filter(p => p.kind === 'edge')];
  const sec = node('section', undefined, 'board-section');
  // Mục 229: tiêu đề section là nút thu gọn/mở rộng (chevron lên = đang mở, xuống = đã thu); trạng thái nhớ theo dự án.
  const head = node('h2', undefined, 'board-head');
  const tog = document.createElement('button');
  tog.type = 'button'; tog.className = 'board-toggle';
  const rowId = 'board-row-' + (++boardRowSeq);
  tog.setAttribute('aria-controls', rowId);
  tog.append(node('span', opts.groupTitle ? opts.groupTitle(g) : g, 'board-head-title'), node('span', ordered.length + ' màn', 'board-head-count'), typeof iconEl === 'function' ? iconEl('chevronDown') : node('span'));
  head.append(tog);
  const row = node('div', undefined, 'board-row');
  row.id = rowId;
  const setOpen = open => {
   tog.setAttribute('aria-expanded', String(open)); row.hidden = !open; sec.classList.toggle('collapsed', !open);
   tog.title = open ? 'Thu gọn section' : 'Mở rộng section';
  };
  setOpen(!boardCollapsed().includes(g));
  tog.onclick = () => { const open = row.hidden; setOpen(open); boardSetCollapsed(g, !open); if (opts.onLayout) try { opts.onLayout(); } catch {} };
  for (const p of ordered) {
   const a = document.createElement('a');
   a.className = 'board-card' + (p.kind === 'edge' ? ' edge' : '') + (opts.current && opts.current === p.path ? ' current' : '');
   a.href = opts.href ? opts.href(p) : '#';
   a.dataset.path = p.path;
   a.title = titleOf(p);
   // Mục 230: có onSelect (board trong khung review) → bấm 1 lần = chọn màn (xem bình luận), bấm đúp = mở màn; Enter
   // (click từ bàn phím, detail 0) = mở. Không có onSelect (trang Các trang) → bấm là mở như cũ.
   if (opts.onOpen) a.onclick = e => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button) return;
    e.preventDefault();
    if (!opts.onSelect || e.detail === 0) { opts.onOpen(p, e); return; }
    if (e.detail === 1) opts.onSelect(p, e);
   };
   if (opts.onOpen && opts.onSelect) {
    a.ondblclick = e => { e.preventDefault(); opts.onOpen(p, e); };
    a.title = titleOf(p) + ' — bấm để xem bình luận, bấm đúp để mở màn';
   }
   const thumb = node('div', undefined, 'board-thumb loading');
   thumb._page = p;
   const meta = node('div', undefined, 'board-meta');
   const name = node('span', undefined, 'board-title');
   if (p.kind === 'edge') name.append(node('span', 'Ngoại lệ', 'board-edge-tag'));
   name.append(document.createTextNode(titleOf(p)));
   meta.append(name);
   const n = opts.badge ? opts.badge(p) : 0;
   if (n) { const b = node('span', String(n), 'board-badge'); b.title = n + ' bình luận đang sửa'; meta.append(b); }
   a.append(thumb, meta);
   row.append(a);
   observer.observe(thumb);
  }
  sec.append(head, row);
  container.append(sec);
 }
}
