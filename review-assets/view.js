// index.html only: the live website preview + comment sidebar (pin
// picking, composer, replies, resolve/reopen). Sign-in (email + OTP) lives
// here too, since pages.html / owner/overview.html redirect back to this
// screen instead of showing their own login form.
//
// Shared identity/data helpers ($, config, node, SUPABASE_READY, sb,
// loadComments, subscribeRealtime, reviewPages, pageRecords, resolveSession)
// come from shell-core.js, loaded before this file.
const frame = $('preview');
// Mục 234: đặc tả + flow + thanh công cụ nổi nằm ở specs.js (nạp sau file này); view.js chỉ báo sự kiện qua specsHook.
function specsHook(type, arg) { if (window.RS_SPECS) { try { RS_SPECS.hook(type, arg); } catch (e) { console.error('[specs]', e); } } if (window.RS_MEASURE) { try { RS_MEASURE.hook(type, arg); } catch (e) { console.error('[measure]', e); } } }
// ---- Prototype 1 file (REVIEW_MANIFEST + ?embed=1) — xem docs/review-manifest-contract.md ----
// EMBED: màn thật nằm trong iframe con (#fr) bên trong file prototype; mọi thao tác
// chọn/ghim/định vị phải làm trên iframe con đó, với scale = rect.width / innerWidth.
const EMBED = !!config.embed;
let embedReady = false, embedId = '', embedKey = '';
let embedBg = '';
function syncEmbedBg() { try { const bg = getComputedStyle(frame.contentDocument.body).backgroundColor; if (bg && bg !== embedBg) { embedBg = bg; document.body.style.background = bg; document.documentElement.style.background = bg; viewport(); } } catch {} }
let panelAutoKey = null; const panelGroupOpen = {}, panelExOpen = {};
const embedView = { theme: 'light', device: 'mobile', lang: (window.RS_I18N && RS_I18N.lang) || 'vi' };
// Mục 233: khung của màn (C().el) tính theo toạ độ cửa sổ review. Embed: C().el là iframe màn nằm TRONG prototype → rect của nó
// theo toạ độ prototype, phải cộng vị trí iframe prototype (#preview). Thiếu bước này lớp chọn vị trí bị lệch → bấm lọt xuống
// prototype (đổi màn) thay vì đặt bình luận.
function cRect() {
 const el = C().el, r = el.getBoundingClientRect();
 if (!EMBED || el === frame) return r;
 const f = frame.getBoundingClientRect(), fs = f.width / (frame.clientWidth || f.width || 1);
 const left = f.left + (frame.clientLeft + r.left) * fs, top = f.top + (frame.clientTop + r.top) * fs;
 return { left, top, width: r.width * fs, height: r.height * fs, right: left + r.width * fs, bottom: top + r.height * fs };
}
function C() {
 if (!EMBED) return { doc: frame.contentDocument, win: frame.contentWindow, el: frame };
 let inner = null; try { inner = frame.contentDocument && frame.contentDocument.getElementById('fr'); } catch {}
 return { doc: inner && inner.contentDocument, win: inner && inner.contentWindow, el: inner || frame };
}
// Máy thiết bị của prototype embed (Paave: #dev, tự co theo khung) — dùng cho nút tỷ lệ (mục 216).
// Mục 227: bám điểm ảnh nguyên. Prototype căn giữa khung máy bằng translate(-50%) → khung rộng/cao lẻ (vd. 375) nằm ở x.5 px;
// màn tỉ lệ 1 (Full HD) vẽ chữ/icon lệch nửa điểm ảnh → mờ (Retina không thấy). RS đo vị trí màn theo điểm ảnh thật và bớt
// 1px rộng/cao của iframe nhúng (pxSnap; #frameBox giữ nguyên để không tự lệch .5 khi căn giữa) để phép căn giữa của
// prototype rơi vào số nguyên. Không sửa gì trong prototype.
var pxSnap = { dx: 0, dy: 0 }, snapTimer = 0, snapInternal = false;
function fracPx(v) { const d = v * (window.devicePixelRatio || 1); return Math.abs(d - Math.round(d)); }
function scheduleSnap(delay) { if (!EMBED || snapInternal) return; clearTimeout(snapTimer); snapTimer = setTimeout(() => snapEmbedPixels(10), delay || 180); }
function snapEmbedPixels(tries) {
 const dev = embedDev(); if (!dev || !embedReady) return;
 // Chỉ đo khi prototype đã nhận đúng kích thước khung hiện tại (nó căn lại sau sự kiện resize) — đo sớm sẽ lật sai.
 const fb = $('frameBox'), doc = frame.contentDocument;
 if (doc && fb && (doc.documentElement.clientWidth !== frame.clientWidth || doc.documentElement.clientHeight !== frame.clientHeight)) { if (tries > 0) setTimeout(() => snapEmbedPixels(tries - 1), 120); return; }
 let r; try { const t = dev.querySelector('iframe') || dev, b = t.getBoundingClientRect(), f = frame.getBoundingClientRect(); r = { x: f.left + b.left, y: f.top + b.top }; } catch { return; }
 const fx = fracPx(r.x) > 0.25, fy = fracPx(r.y) > 0.25;
 if (!fx && !fy) return;
 if (fx) pxSnap.dx ^= 1; if (fy) pxSnap.dy ^= 1;
 snapInternal = true; try { viewport(); } finally { snapInternal = false; }
}
function embedDev() { if (!EMBED) return null; try { return frame.contentDocument && frame.contentDocument.getElementById('dev'); } catch { return null; } }
function manifestRow(id) { return (config.pages || []).find(p => p.manifest && p.path === id); }
function projectPageUrl(relPath) { return new URL('project/' + relPath.replace(/^\/+/, ''), location.href).href; }
function embedEntryUrl(id) { return new URL(config.entry, location.href).href.split('#')[0] + (id ? '#' + encodeURIComponent(id) : ''); }
function embedGo(id) { try { frame.contentWindow.postMessage({ type: 'review:go', id }, '*'); } catch {} }
function goToPage(relPath) {
 const url = new URL(location.href);
 url.searchParams.set('page', relPath);
 history.pushState({}, '', url);
 if (EMBED) { embedGo(relPath); return; }
 frame.src = projectPageUrl(relPath);
}
window.addEventListener('popstate', () => {
 const p = new URLSearchParams(location.search).get('page');
 if (EMBED) { if (p) embedGo(p); return; }
 frame.src = p ? projectPageUrl(p) : config.entry;
});
let myEmail = '', myRole = null, viewRole = 'reviewer', identityPreview = false, pendingEmail = '';
let records = [], page = '', status = 'open', picking = false, pending = null, width = 1440, height = 900;
let floating = null, selectedId = null, replyTo = null;
var boardMode = false; // mục 225: chế độ xem "Theo section" ngay trong khung review (var: viewport() đọc trước dòng này cũng được)
function canComment() { return myRole === 'owner' || myRole === 'reviewer'; }
function canEditComment(c) { return canComment() && c.author === myEmail; }
async function saveCommentEdit(c, newContent, picker) {
 newContent = newContent.trim();
 const hasImages = picker ? picker.hasItems() : !!(c.attachments && c.attachments.length);
 if (!newContent && !hasImages) return false;
 if (!SUPABASE_READY) { $('hint').textContent = 'Chế độ xem thử — chưa nối Supabase nên không lưu được thay đổi thật.'; return false; }
 let attachments = c.attachments || [];
 if (picker) { try { attachments = await picker.uploadAll(); } catch (err) { $('hint').textContent = 'Không tải được ảnh: ' + err.message; return false; } }
 const { error } = await sb.from('comments').update({ content: newContent, attachments }).eq('id', c.id);
 if (error) { $('hint').textContent = 'Không lưu được: ' + error.message; return false; }
 c.content = newContent; c.attachments = attachments;
 return true;
}

// Shared "attach image" control reused by the 3 comment-entry surfaces
// (main composer, note-popup new comment, note-popup reply). Handles
// picking a file, pasting an image from the clipboard, a thumbnail strip
// with per-image remove, and compresses+uploads everything on submit.
function createAttachPicker(hintTarget, onChange) {
 const items = [];
 const strip = node('div', undefined, 'attach-strip'); strip.hidden = true;
 const fileInput = document.createElement('input'); fileInput.type = 'file'; fileInput.accept = 'image/*'; fileInput.multiple = true; fileInput.hidden = true;
 const btn = document.createElement('button'); btn.type = 'button'; btn.className = 'attach-btn'; btn.append(iconEl('image'));
 btn.setAttribute('aria-label', 'Đính kèm ảnh');
 function renderStrip() {
  strip.replaceChildren(); strip.hidden = !items.length;
  items.forEach((it, i) => {
   const thumb = node('span', undefined, 'attach-thumb');
   const im = document.createElement('img'); im.src = it.previewUrl; im.alt = '';
   const rm = document.createElement('button'); rm.type = 'button'; rm.setAttribute('aria-label', 'Bỏ ảnh này'); rm.title = 'Bỏ ảnh này'; rm.append(iconEl('closeX'));
   rm.onclick = () => { items.splice(i, 1); renderStrip(); };
   thumb.append(im, rm); strip.append(thumb);
  });
  if (onChange) onChange();
 }
 function addFiles(fileList) {
  for (const file of fileList) {
   if (!file.type || !file.type.startsWith('image/')) continue;
   if (items.length >= MAX_ATTACHMENTS) { if (hintTarget) hintTarget.textContent = `Tối đa ${MAX_ATTACHMENTS} ảnh mỗi bình luận.`; break; }
   items.push({ file, previewUrl: URL.createObjectURL(file) });
  }
  renderStrip();
 }
 btn.onclick = () => fileInput.click();
 fileInput.onchange = () => { addFiles(fileInput.files); fileInput.value = ''; };
 function attachPasteTo(el) {
  el.addEventListener('paste', e => {
   const files = [...(e.clipboardData && e.clipboardData.items || [])].filter(i => i.kind === 'file' && i.type.startsWith('image/')).map(i => i.getAsFile()).filter(Boolean);
   if (files.length) addFiles(files);
  });
 }
 async function uploadAll() {
  const out = [];
  for (const it of items) out.push(it.existing ? it.existing : await uploadCommentAttachment(it.file));
  return out;
 }
 function reset() { items.length = 0; renderStrip(); }
 function hasItems() { return items.length > 0; }
 // Sửa bình luận (mục 180): nạp ảnh đã đính kèm thành thumbnail bỏ được; uploadAll giữ nguyên ảnh cũ còn lại.
 function setExisting(list) { items.length = 0; (list || []).forEach(a => items.push({ existing: a, previewUrl: a.url })); renderStrip(); }
 return { btn, strip, fileInput, attachPasteTo, uploadAll, reset, hasItems, setExisting };
}

const EMOJIS = ['👍','👎','😀','😂','😍','😢','😡','🤔','👏','🙏','🔥','🎉','❤️','✅','❌','⭐','👀','💡','🚀','😅','😎','🙌','💯','⚠️','😴','🤝','😮','🥳','👌','😊'];

// Shared "insert emoji" control, same shape/reuse pattern as
// createAttachPicker above — one instance per comment-entry surface.
// getInputEl() returns the textarea currently being composed in (a
// function, not the element itself, since the note-popup ones are
// created fresh each time the popup opens).
function createEmojiPicker(getInputEl) {
 let panel = null;
 function onOutside(e) { if (panel && !panel.contains(e.target) && e.target !== btn) close(); }
 function onKey(e) { if (e.key === 'Escape') close(); }
 function close() {
  if (!panel) return;
  panel.remove(); panel = null;
  document.removeEventListener('pointerdown', onOutside, true);
  document.removeEventListener('keydown', onKey, true);
 }
 function insert(emoji) {
  const el = getInputEl();
  const start = el.selectionStart ?? el.value.length, end = el.selectionEnd ?? start;
  el.value = el.value.slice(0, start) + emoji + el.value.slice(end);
  const pos = start + emoji.length;
  el.setSelectionRange(pos, pos);
  el.focus();
  el.dispatchEvent(new Event('input', { bubbles: true }));
 }
 const btn = document.createElement('button');
 btn.type = 'button'; btn.className = 'attach-btn emoji-btn'; btn.append(iconEl('smile'));
 btn.setAttribute('aria-label', 'Chèn emoji');
 btn.onclick = e => {
  e.stopPropagation();
  if (panel) { close(); return; }
  panel = node('div', undefined, 'emoji-panel');
  EMOJIS.forEach(em => { const b = document.createElement('button'); b.type = 'button'; b.textContent = em; b.onclick = () => { insert(em); close(); }; panel.append(b); });
  document.body.append(panel);
  const r = btn.getBoundingClientRect(), pw = 220;
  panel.style.left = Math.max(12, Math.min(r.left, innerWidth - pw - 12)) + 'px';
  const ph = panel.offsetHeight;
  panel.style.top = (r.top - ph - 8 >= 12 ? r.top - ph - 8 : r.bottom + 8) + 'px';
  document.addEventListener('pointerdown', onOutside, true);
  document.addEventListener('keydown', onKey, true);
 };
 return { btn };
}

// Small full-screen viewer for a clicked attachment thumbnail.
function renderAttachmentStrip(list) {
 const wrap = node('div', undefined, 'comment-attachments');
 list.forEach(a => {
  const img = document.createElement('img'); img.src = a.url; img.alt = a.name || ''; img.loading = 'lazy';
  img.onclick = e => { e.stopPropagation(); openLightbox(a.url); };
  wrap.append(img);
 });
 return wrap;
}
function openLightbox(url) {
 const overlay = node('div', undefined, 'image-lightbox');
 const img = document.createElement('img'); img.src = url; img.alt = '';
 overlay.append(img);
 overlay.onclick = () => overlay.remove();
 document.body.append(overlay);
}

const params = new URLSearchParams(location.search);
const initialPage = params.get('page');
let jumpCommentId = params.get('comment');
const nextParam = params.get('next');

async function refreshComments() { records = await loadComments(); render(); }

async function applyIdentity(identity, justSignedIn) {
 myEmail = identity.email; myRole = identity.role; identityPreview = !!identity.preview;
 viewRole = myRole === 'owner' ? 'owner' : 'reviewer';
 // Owner mặc định luôn thấy panel "Các trang" ngay khi vào — không cần
 // bấm mở. Reviewer vẫn giữ hành vi cũ (panel đóng, tự bấm mở khi cần).
 if (viewRole === 'owner') pagesPanelOpen(true);
 $('overviewLink').hidden = viewRole !== 'owner';
 $('emailForm').hidden = true; $('otpForm').hidden = true;
 $('identity').hidden = false; $('signedEmail').textContent = myEmail + (identityPreview ? ' (xem thử)' : ''); $('signedEmail').title = myEmail; $('headerAccount').replaceChildren(accountMenu(myEmail + (identityPreview ? ' (xem thử)' : ''), [{ label: 'Đổi email', icon: 'logout', onClick: () => { $('changeEmail').click(); sidebar(true); } }])); $('headerAccount').hidden = false;
 cancel();
 $('hint').textContent = !SUPABASE_READY ? 'Chế độ xem thử — chưa nối Supabase nên bình luận sẽ không được lưu thật.'
  : canComment() ? ''
  : 'Email này chưa được cấp quyền bình luận cho dự án này. Liên hệ chủ dự án.';
 records = await loadComments(); render();
 subscribeRealtime(refreshComments);
 if (nextParam) {
  const wantsOwner = nextParam.startsWith('owner/');
  // Must actually have SOME role (owner or reviewer) to go anywhere via
  // ?next= — not just be signed in. A signed-in email with no row in
  // project_members resolves to role: null; earlier this still passed
  // through for non-owner destinations (e.g. "pages.html"), which pages.js
  // 's own requireAuth() then rejected (no role at all) and bounced back
  // here with the same ?next=, looping forever between the two pages.
  const authorized = !!myRole && (!wantsOwner || myRole === 'owner');
  if (authorized) { location.href = nextParam; return; }
  // Not privileged enough for the page that sent us here — drop the
  // stale ?next= so this doesn't redirect again on every reload and
  // bounce forever between the two pages.
  history.replaceState(null, '', location.pathname);
 } else if (justSignedIn && myRole === 'owner') {
  // Owner's first landing after entering the code: take them straight to
  // the dashboard. Only on this one transition — not on every later
  // reload/visit — so the "Website" nav link can still bring them back
  // here afterwards (e.g. to pin a comment) without being bounced away
  // again.
  location.href = rootPath('owner/overview.html');
  return;
 }
}
$('emailForm').onsubmit = async e => {
 e.preventDefault(); const email = $('email').value.trim().toLowerCase();
 if (!SUPABASE_READY) { $('emailHint').textContent = 'Chưa cấu hình Supabase — xem supabase/SETUP.md. (Thêm ?preview=owner hoặc ?preview=reviewer vào địa chỉ để xem thử giao diện.)'; return; }
 $('emailHint').textContent = 'Đang gửi mã…';
 const { error } = await sb.auth.signInWithOtp({ email });
 if (error) { $('emailHint').textContent = 'Không gửi được mã: ' + error.message; return; }
 pendingEmail = email; $('emailForm').hidden = true; $('otpForm').hidden = false; $('otpEmail').textContent = email; $('otpEmail').title = email; $('otpCode').value = ''; $('otpHint').textContent = ''; $('otpCode').focus();
};
$('otpBack').onclick = () => { $('otpForm').hidden = true; $('emailForm').hidden = false; $('emailHint').textContent = ''; };
$('otpForm').onsubmit = async e => {
 e.preventDefault(); const token = $('otpCode').value.trim();
 $('otpHint').textContent = 'Đang xác nhận…';
 const { error } = await sb.auth.verifyOtp({ email: pendingEmail, token, type: 'email' });
 if (error) { $('otpHint').textContent = 'Mã không đúng hoặc đã hết hạn: ' + error.message; return; }
 await applyIdentity(await resolveSession(), true);
};
$('changeEmail').onclick = async () => {
 if (SUPABASE_READY && !identityPreview) await sb.auth.signOut();
 myEmail = ''; myRole = null; identityPreview = false; cancel(); $('content').value = ''; resizeContent();
 $('identity').hidden = true; $('headerAccount').hidden = true; $('headerAccount').replaceChildren(); $('emailForm').hidden = false; $('otpForm').hidden = true; $('email').value = ''; $('emailHint').textContent = '';
 $('composer').hidden = true; $('overviewLink').hidden = true;
 records = []; render(); renderPagesPanel(); $('email').focus();
};

// widthMode tracks which device tab is active — a number (1440/768/390)
// for the fixed-size presets, or the string 'fullwidth' for the mode that
// fills the whole stage (site is responsive, so no fixed px makes sense).
let widthMode = 1440;
let fullwidthRestoreSidebar = false, fullwidthRestorePages = false;
function isMobileChromeless() { return window.innerWidth <= 800; }
function viewport() {
 const stage = $('stage');
 if (isMobileChromeless()) {
  // Mobile viewers get no review-shell chrome at all (header/sidebar are
  // hidden via CSS) -- the frame fills #stage exactly with no gap/shadow/
  // radius so it reads as the real site's own mobile view, not a "preview
  // inside a tool".
  stage.classList.remove('scroll-x','scroll-y'); document.body.classList.remove('rs-zoom-100','rs-fullwidth','rs-immersive','rs-header-peek'); stage.style.paddingLeft = stage.style.paddingRight = ''; stage.scrollLeft = 0; stage.scrollTop = 0;
  width = stage.clientWidth;
  height = stage.clientHeight;
  $('frameBox').style.cssText = `width:${width}px;height:${height}px;transform:scale(1)`;
 } else if (widthMode === 'fullwidth' || EMBED) {
  stage.classList.remove('scroll-x','scroll-y'); document.body.classList.remove('rs-zoom-100'); stage.style.paddingLeft = stage.style.paddingRight = ''; if (!(EMBED && zoomMode === '100')) { stage.scrollLeft = 0; stage.scrollTop = 0; }
  // Mục 214: Toàn màn hình (không embed) → khung luôn rộng hết cửa sổ, panel mở thì NẰM ĐÈ lên (main không chừa chỗ), không co khung lại.
  document.body.classList.toggle('rs-fullwidth', widthMode === 'fullwidth' && !EMBED);
  // Mục 215: Toàn màn hình + 2 panel đóng → xem như web thật (ẩn header/panel, header tự hiện khi đưa chuột lên mép trên).
  const immersive = widthMode === 'fullwidth' && !EMBED && !boardMode && $('pagesPanel').hidden && $('sidebar').hidden;
  document.body.classList.toggle('rs-immersive', immersive);
  if (!immersive) document.body.classList.remove('rs-header-peek');
  // Embed: khung lấp đầy stage (không chừa 8px) và dùng đúng màu nền của prototype → 1 vùng liền, không lộ dải nền RS.
  width = Math.max(320, stage.clientWidth - (EMBED || immersive ? 0 : 8));
  height = Math.max(320, stage.clientHeight - (EMBED || immersive ? 0 : 8));
  // Mục 216: embed (Paave tự co #dev = min(1,(H-48)/h,(W-48)/w)) — '100%' → khung nhúng ≥ #dev + 48px để Paave vẽ 1:1, #stage cuộn.
  if (EMBED) { const dev = embedDev(); if (zoomMode === '100' && dev && dev.offsetHeight) { width = Math.max(width, dev.offsetWidth + 48); height = Math.max(height, dev.offsetHeight + 48); stage.classList.toggle('scroll-x', width > stage.clientWidth); stage.classList.toggle('scroll-y', height > stage.clientHeight); } setTimeout(updateZoomButton, 80); }
  if (EMBED) { frame.style.width = pxSnap.dx ? 'calc(100% - 1px)' : ''; frame.style.height = pxSnap.dy ? 'calc(100% - 1px)' : ''; scheduleSnap(); }
  $('frameBox').style.cssText = `width:${width}px;height:${height}px;transform:scale(1)` + (EMBED && embedBg ? `;background:${embedBg}` : '');
 } else {
  // Zoom (mục 155): 'fit' = co vừa khoảng giữa 2 panel; '100' = đúng kích thước thật, #stage cuộn ngang nếu khung rộng hơn.
  // 100% kiểu Figma (mục 156): main bỏ phần chừa chỗ cho panel → preview trải hết bề ngang, nằm SAU 2 panel; #stage chừa padding
  // = độ rộng panel đang mở để cuộn ngang kéo được cả phần bị panel che ra giữa.
  const zoom100 = zoomMode === '100';
  document.body.classList.remove('rs-fullwidth','rs-immersive','rs-header-peek');
  document.body.classList.toggle('rs-zoom-100', zoom100);
  let insetL = 0, insetR = 0;
  if (zoom100) { if (!$('pagesPanel').hidden) insetL = Math.round($('pagesPanel').getBoundingClientRect().width); if (!$('sidebar').hidden) insetR = Math.round($('sidebar').getBoundingClientRect().width); }
  stage.style.paddingLeft = zoom100 ? insetL + 'px' : ''; stage.style.paddingRight = zoom100 ? insetR + 'px' : '';
  const overflowX = zoom100 && insetL + width + insetR + 8 > stage.clientWidth;
  stage.classList.toggle('scroll-x', overflowX);
  // Mục 206: Mobile/Tablet có chiều cao cố định (844/1024) → 'vừa khung' co theo CẢ chiều cao để thấy trọn khung thiết bị;
  // ở 100% thì #stage cuộn dọc khi khung cao hơn. Desktop cao bằng stage nên chỉ co theo chiều ngang.
  // Mục 218: chừa 24px dưới / 16px mỗi bên để bóng đổ của khung không bị #stage (overflow:hidden) cắt.
  const fitH = widthMode === 1440 ? 1 : (stage.clientHeight - 24) / height;
  const scale = zoom100 ? 1 : Math.min(1, (stage.clientWidth - 32) / width, fitH);
  stage.classList.toggle('scroll-y', zoom100 && widthMode !== 1440 && height + 8 > stage.clientHeight);
  shownScale = scale;
  if (widthMode === 1440) {
   // Desktop fills the stage's full height. NOTE: transform:scale() is
   // purely visual and does not affect layout/overflow math, so we must
   // NOT divide by scale here -- doing so inflates the pre-transform
   // (layout) height whenever scale < 1, which is what was causing the
   // phantom vertical scrollbar on #stage. Use the plain stage height.
   height = Math.max(320, stage.clientHeight - 24);
  }
  $('frameBox').style.cssText = `width:${width}px;height:${height}px;transform:scale(${scale})`;
  // Lần đầu vào 100% (hoặc đổi thiết bị) → cuộn để khung căn giữa cửa sổ, 2 bên khuất đều sau panel như Figma.
  // Mục 208: overflow:hidden vẫn giữ scrollLeft/scrollTop cũ → về 'Vừa khung' bị lệch; không cần cuộn thì đưa về 0.
  if (!overflowX) stage.scrollLeft = 0;
  if (!stage.classList.contains('scroll-y')) stage.scrollTop = 0;
  const key = overflowX ? widthMode + '|' + zoomMode : '';
  if (key && key !== zoomCenterKey) stage.scrollLeft = Math.max(0, (stage.scrollWidth - stage.clientWidth) / 2);
  zoomCenterKey = key;
 }
 document.querySelectorAll('[data-width]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.width === String(widthMode))));
 updateZoomButton();
}
// Nút zoom trên header (mục 155): hiện % đang xem; bấm chuyển Vừa khung ↔ 100%. Shift+1 = vừa khung, Shift+0 = 100%.
let zoomMode = 'fit', shownScale = 1, zoomCenterKey = '';
try { if (localStorage.getItem('rs-zoom') === '100') zoomMode = '100'; } catch {}
function setZoom(mode) { try { closeZoomMenu(); } catch {} zoomMode = mode; try { localStorage.setItem('rs-zoom', mode); } catch {} viewport(); try { positionFloating(); } catch {} }
function updateZoomButton() {
 const b = $('zoomToggle'); if (!b) return;
 const dev = EMBED ? embedDev() : null;
 b.hidden = isMobileChromeless() || (EMBED ? !(dev && dev.offsetHeight) : widthMode === 'fullwidth');
 const zoom100 = zoomMode === '100';
 const sc = EMBED && dev && dev.offsetHeight ? dev.getBoundingClientRect().height / dev.offsetHeight : (zoom100 ? 1 : shownScale);
 b.querySelector('.zoom-label').textContent = Math.round(Math.min(1, sc) * 100) + '%';
 b.removeAttribute('aria-pressed'); // mục 211: nút tỷ lệ luôn màu thường (không kiểu 'đang chọn' xanh)
 b.removeAttribute('data-tooltip'); b.setAttribute('aria-label', 'Thu phóng: ' + (zoom100 ? 'Kích thước thật (100%)' : 'Vừa khung'));
}
// Menu zoom kiểu Figma (mục 207): bấm nút "% ▾" → chọn Vừa khung (⇧1) / Kích thước thật 100% (⇧0).
let zoomMenu = null;
function closeZoomMenu() {
 if (!zoomMenu) return;
 zoomMenu.remove(); zoomMenu = null;
 const b = $('zoomToggle'); if (b) b.setAttribute('aria-expanded', 'false');
 document.removeEventListener('pointerdown', zoomMenuOutside, true); document.removeEventListener('keydown', zoomMenuKey, true); window.removeEventListener('blur', closeZoomMenu);
}
function zoomMenuOutside(e) { if (zoomMenu && !zoomMenu.contains(e.target) && !$('zoomToggle').contains(e.target)) closeZoomMenu(); }
function zoomMenuKey(e) { if (e.key === 'Escape') { closeZoomMenu(); $('zoomToggle').focus(); } }
function openZoomMenu() {
 const btn = $('zoomToggle');
 zoomMenu = node('div', undefined, 'account-menu zoom-menu'); zoomMenu.setAttribute('role', 'menu');
 [{ mode: 'fit', icon: 'expand', label: 'Vừa khung', key: '⇧1' }, { mode: '100', icon: 'ratio', label: 'Kích thước thật (100%)', key: '⇧0' }].forEach(o => {
  const it = node('button', undefined, 'account-menu-item zoom-menu-item'); it.type = 'button'; it.setAttribute('role', 'menuitemradio');
  const on = zoomMode === o.mode; it.setAttribute('aria-checked', String(on));
  const check = node('span', undefined, 'zoom-check'); if (on) check.append(iconEl('tick'));
  it.append(check, iconEl(o.icon), node('span', o.label, 'zoom-menu-label'), node('kbd', o.key, 'zoom-menu-key'));
  it.onclick = () => { closeZoomMenu(); setZoom(o.mode); };
  zoomMenu.append(it);
 });
 document.body.append(zoomMenu);
 const r = btn.getBoundingClientRect();
 zoomMenu.style.top = (r.bottom + 8) + 'px';
 zoomMenu.style.left = Math.max(8, Math.min(r.left, innerWidth - zoomMenu.offsetWidth - 8)) + 'px';
 btn.setAttribute('aria-expanded', 'true');
 document.addEventListener('pointerdown', zoomMenuOutside, true); document.addEventListener('keydown', zoomMenuKey, true); window.addEventListener('blur', closeZoomMenu);
 zoomMenu.querySelector('[aria-checked="true"]')?.focus();
}
// ---- Toàn màn hình kiểu xem web thật (mục 215) ----
let fullwidthPrevWidth = 1440;
function exitFullwidth() {
 const prev = document.querySelector('[data-width="' + fullwidthPrevWidth + '"]');
 const target = prev && !prev.hidden ? prev : document.querySelector('[data-width]:not([hidden]):not([data-width="fullwidth"])');
 if (target) target.click();
}
function showToast(text, ms = 3000) {
 let t = document.querySelector('.rs-toast');
 if (!t) { t = node('div', undefined, 'rs-toast'); t.setAttribute('role', 'status'); document.body.append(t); }
 t.textContent = text; t.classList.add('show');
 clearTimeout(showToast._t); showToast._t = setTimeout(() => t.classList.remove('show'), ms);
}
const headerHotzone = node('div', undefined, 'header-hotzone'); headerHotzone.id = 'headerHotzone'; document.body.append(headerHotzone);
let headerPeekTimer = 0;
function headerPeek() { clearTimeout(headerPeekTimer); document.body.classList.add('rs-header-peek'); }
function headerUnpeekSoon(ms = 500) {
 clearTimeout(headerPeekTimer);
 headerPeekTimer = setTimeout(() => {
  const hdr = document.querySelector('header');
  if ((hdr && hdr.matches(':hover')) || document.querySelector('.account-menu:not([hidden])')) { headerUnpeekSoon(ms); return; }
  document.body.classList.remove('rs-header-peek');
 }, ms);
}
headerHotzone.addEventListener('mouseenter', headerPeek);
(() => { const hdr = document.querySelector('header'); if (!hdr) return;
 hdr.addEventListener('mouseenter', () => { if (document.body.classList.contains('rs-immersive')) headerPeek(); });
 hdr.addEventListener('mouseleave', () => { if (document.body.classList.contains('rs-immersive')) headerUnpeekSoon(); });
})();
function enterImmersiveHint() {
 if (!document.body.classList.contains('rs-immersive')) return;
 headerPeek(); headerUnpeekSoon(1500);
 showToast('Đưa chuột lên mép trên để hiện thanh công cụ · Esc để thoát');
}
if ($('zoomToggle')) {
 const zb = $('zoomToggle');
 zb.setAttribute('aria-haspopup', 'menu'); zb.setAttribute('aria-expanded', 'false');
 zb.append(iconEl('chevronDown'));
 zb.onclick = () => { if (zoomMenu) closeZoomMenu(); else openZoomMenu(); };
}
window.addEventListener('keydown', e => {
 if (!e.shiftKey || e.ctrlKey || e.metaKey || e.altKey) return;
 if (e.code !== 'Digit0' && e.code !== 'Digit1') return;
 const t = document.activeElement;
 if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
 e.preventDefault(); setZoom(e.code === 'Digit0' ? '100' : 'fit');
});
$('stage').addEventListener('scroll', () => { try { positionFloating(); } catch {} }, { passive: true });
// Panel kiểu Figma (mục 151): panel dính sát header/mép, main chừa chỗ khi panel mở → preview nằm giữa 2 panel.
// Đo chiều cao header thật (header có thể xuống dòng ở màn hẹp) rồi tính lại khung preview.
function syncPanelLayout() { const h = document.querySelector('header'); if (h && h.offsetHeight) document.documentElement.style.setProperty('--rs-header-h', h.offsetHeight + 'px'); document.body.classList.toggle('rs-pages-open', !$('pagesPanel').hidden); document.body.classList.toggle('rs-comments-open', !$('sidebar').hidden); syncReopenButtons(); try { viewport(); } catch {} specsHook('shell'); }
// Nút nổi mở lại panel (mục 152): khi panel ẩn vẫn còn icon layout ở góc trên, bấm để mở lại.
function makeReopenButton(id, iconName, label, onClick) { const b = document.createElement('button'); b.type = 'button'; b.id = id; b.hidden = true; b.setAttribute('aria-label', label); b.dataset.tooltip = label; b.append(iconEl(iconName)); b.onclick = onClick; document.body.append(b); return b; }
let pagesReopenBtn = null, sidebarReopenBtn = null, pagesPanelReady = false; // pagesPanelReady: danh sách trang đã vẽ (thay cho nút "Các trang" cũ trên header — mục 154)
function syncReopenButtons() {
 if (!pagesReopenBtn) pagesReopenBtn = makeReopenButton('pagesPanelReopen', 'layout', 'Hiện các trang', () => pagesPanelOpen(true));
 if (!sidebarReopenBtn) sidebarReopenBtn = makeReopenButton('sidebarReopen', 'layoutRight', 'Hiện bình luận', () => { specsHook('comments'); sidebar(true); });
 pagesReopenBtn.hidden = !$('pagesPanel').hidden || !pagesPanelReady || boardMode;
 sidebarReopenBtn.hidden = !$('sidebar').hidden;
}
// Kéo mép panel để đổi độ rộng; double-click mép → về mặc định 256px (mục 153). Độ rộng nhớ theo từng người xem (localStorage).
const PANEL_W_DEFAULT = 280, PANEL_W_MIN = 280, PANEL_W_MAX = 560; // mục 202: 256 → 280 // không cho hẹp hơn mặc định (mục 156)
function setPanelWidth(cssVar, key, w) {
 const root = document.documentElement;
 if (w == null) { root.style.removeProperty(cssVar); try { localStorage.removeItem(key); } catch {} }
 else { root.style.setProperty(cssVar, w + 'px'); try { localStorage.setItem(key, String(w)); } catch {} }
}
function initPanelResize(panel, side, cssVar, key) {
 try { const saved = parseInt(localStorage.getItem(key), 10); if (saved >= PANEL_W_MIN && saved <= PANEL_W_MAX) document.documentElement.style.setProperty(cssVar, saved + 'px'); } catch {}
 const handle = document.createElement('div');
 handle.className = 'rs-resize-handle'; handle.setAttribute('role', 'separator'); handle.setAttribute('aria-orientation', 'vertical');
 handle.title = 'Kéo để đổi độ rộng · Nhấp đúp để về mặc định';
 panel.append(handle);
 let startX = 0, startW = 0, raf = 0;
 const other = () => { const o = side === 'left' ? $('sidebar') : $('pagesPanel'); return o && !o.hidden ? o.getBoundingClientRect().width : 0; };
 handle.addEventListener('pointerdown', e => {
  if (e.button !== 0) return;
  e.preventDefault();
  startX = e.clientX; startW = panel.getBoundingClientRect().width;
  handle.setPointerCapture(e.pointerId); handle.classList.add('dragging'); document.body.classList.add('rs-resizing');
 });
 handle.addEventListener('pointermove', e => {
  if (!handle.classList.contains('dragging')) return;
  const dx = side === 'left' ? e.clientX - startX : startX - e.clientX;
  const max = Math.max(PANEL_W_MIN, Math.min(PANEL_W_MAX, window.innerWidth - other() - 320));
  const w = Math.round(Math.min(max, Math.max(PANEL_W_MIN, startW + dx)));
  document.documentElement.style.setProperty(cssVar, w + 'px');
  if (!raf) raf = requestAnimationFrame(() => { raf = 0; try { viewport(); } catch {} });
 });
 const end = e => {
  if (!handle.classList.contains('dragging')) return;
  handle.classList.remove('dragging'); document.body.classList.remove('rs-resizing');
  try { handle.releasePointerCapture(e.pointerId); } catch {}
  const w = Math.round(panel.getBoundingClientRect().width);
  setPanelWidth(cssVar, key, w === PANEL_W_DEFAULT ? null : w);
  syncPanelLayout(); try { alignPagesToggle(); } catch {}
 };
 handle.addEventListener('pointerup', end);
 handle.addEventListener('pointercancel', end);
 handle.addEventListener('dblclick', () => { setPanelWidth(cssVar, key, null); syncPanelLayout(); try { alignPagesToggle(); } catch {} });
}
initPanelResize($('pagesPanel'), 'left', '--rs-pages-w', 'rs-pages-w');
initPanelResize($('sidebar'), 'right', '--rs-comments-w', 'rs-comments-w');
window.addEventListener('resize', syncPanelLayout);
function sidebar(open) { $('sidebar').hidden = !open; const tg = $('toggle'); if (tg) { tg.setAttribute('aria-expanded', String(open)); tg.dataset.tooltip = open ? 'Ẩn bình luận' : 'Hiện bình luận'; } if (!open) cancel(); setPinsVisible(open); syncPanelLayout(); }
// Ẩn/hiện các ghim vị trí bình luận trên website theo trạng thái panel
// Bình luận — đóng panel (Shift+C, nút X, hoặc chế độ Toàn màn hình) thì ẩn
// ghim; mở lại panel thì hiện lại đúng vị trí cũ.
function setPinsVisible(visible) { try { C().doc.querySelectorAll('[data-review-pin]').forEach(p => { p.style.display = visible ? '' : 'none'; }); } catch {} }
// Mục 240: panel phải có 2 nội dung (Bình luận | Đặc tả, chọn ở thanh công cụ nổi). Nút bình luận trên header luôn đưa về Bình luận.
function commentsOpenWanted() { return $('sidebar').hidden || $('sidebar').classList.contains('rs-spec-tab'); }
if ($('toggle')) $('toggle').onclick = () => { const open = commentsOpenWanted(); specsHook('comments'); sidebar(open); };
$('close').onclick = () => sidebar(false);
// Fullwidth ẩn cả 2 panel (không cần thiết khi đang xem site tràn hết
// chiều rộng) và nhớ lại trạng thái cũ để mở lại đúng như trước khi rời
// khỏi Fullwidth. Việc tự tay ẩn panel ở Desktop/Tablet/Mobile không kéo
// theo đổi sang Fullwidth — 2 việc độc lập với nhau.
document.querySelectorAll('[data-width]').forEach(b => b.onclick = () => {
 const dw = b.dataset.width;
 if (dw === 'fullwidth') {
  if (widthMode === 'fullwidth') return;
  fullwidthRestoreSidebar = !$('sidebar').hidden;
  fullwidthRestorePages = !$('pagesPanel').hidden;
  sidebar(false); pagesPanelOpen(false);
  fullwidthPrevWidth = widthMode;
  widthMode = 'fullwidth';
  setTimeout(enterImmersiveHint, 0);
 } else {
  if (widthMode === 'fullwidth') {
   if (fullwidthRestoreSidebar) sidebar(true);
   if (fullwidthRestorePages) pagesPanelOpen(true);
  }
  widthMode = +dw; width = widthMode; height = width === 390 ? 844 : width === 768 ? 1024 : 900;
  if (EMBED) setEmbedView({ device: widthMode === 768 ? 'tablet' : 'mobile' });
 }
 viewport();
});
window.addEventListener('resize', viewport);
syncPanelLayout();

// Thiết bị được hỗ trợ theo từng dự án: config.devices là mảng con của
// ['desktop','tablet','mobile','fullwidth']; thiếu khoá = bật tất cả (dự
// án cũ không đổi). Ẩn nút không bật, chuyển sang thiết bị bật đầu tiên,
// và ẩn cả nhóm nút nếu chỉ còn 1 lựa chọn (không có gì để chọn).
(function applyDeviceConfig() {
 const DEVICE_WIDTH = { desktop: '1440', tablet: '768', mobile: '390', fullwidth: 'fullwidth' };
 const known = Object.keys(DEVICE_WIDTH);
 const wanted = Array.isArray(config.devices) ? config.devices.filter(d => known.includes(d)) : known;
 const enabled = wanted.length ? wanted : known;
 document.querySelectorAll('[data-width]').forEach(b => {
  const on = enabled.some(d => DEVICE_WIDTH[d] === b.dataset.width);
  b.hidden = !on;
 });
 const group = document.querySelector('.devices');
 // Mục 216: chỉ 1 thiết bị → ẩn các nút thiết bị nhưng GIỮ nút tỷ lệ (trừ khi thiết bị duy nhất là Toàn màn hình — không có tỷ lệ).
 if (group && enabled.length <= 1) { document.querySelectorAll('.devices [data-width]').forEach(b => { b.hidden = true; }); group.classList.add('devices-zoom-only'); if (enabled[0] === 'fullwidth') group.hidden = true; }
 const first = (EMBED && enabled.includes('mobile')) ? 'mobile' : known.find(d => enabled.includes(d));
 if (first !== 'desktop') document.querySelector(`[data-width="${DEVICE_WIDTH[first]}"]`).click();
})();

// Lines up the header's "Các trang" icon with the collapse icon inside
// the panel it opens — the panel itself stays put (that position is the
// standard one); it's the header icon that needs to move to match it.
// Measured, not guessed, since the icon's real x depends on the
// logo/title's width. Skipped on the mobile layout, where the header
// wraps onto its own row and this alignment doesn't apply.
function alignPagesToggle() {
 const toggle = $('pagesToggle'), closeBtn = $('pagesPanelClose'), panel = $('pagesPanel');
 if (!toggle || toggle.hidden || window.innerWidth <= 800) return;
 // The panel (and its collapse icon) is only laid out while visible —
 // when it's currently closed, briefly reveal it to measure, then hide
 // it straight back before the browser ever paints that frame, so
 // nothing flashes on screen.
 const wasHidden = panel.hidden;
 if (wasHidden) panel.hidden = false;
 toggle.style.marginLeft = '';
 const toggleRect = toggle.getBoundingClientRect();
 const closeRect = closeBtn.getBoundingClientRect();
 if (wasHidden) panel.hidden = true;
 if (!closeRect.width) return; // still nothing to measure — bail out rather than guess
 const delta = (closeRect.left + closeRect.width / 2) - (toggleRect.left + toggleRect.width / 2);
 toggle.style.marginLeft = delta + 'px';
}
window.addEventListener('resize', alignPagesToggle);


// Tooltip tên trang (cùng style tooltip nút "Ẩn các trang"); fixed nên không bị panel cắt. Chỉ hiện khi tên bị cắt "…".
let rsTip = null;
function showRowTip(row, lab) {
 if (lab.scrollWidth <= lab.clientWidth) return;
 if (!rsTip) { rsTip = document.createElement('div'); rsTip.className = 'rs-tip'; document.body.append(rsTip); }
 rsTip.textContent = lab.textContent; rsTip.style.display = 'block';
 const r = row.getBoundingClientRect(), w = rsTip.offsetWidth;
 rsTip.style.left = Math.max(8, Math.min(r.left + 24, innerWidth - w - 8)) + 'px';
 rsTip.style.top = (r.bottom + 6) + 'px';
}
function hideRowTip() { if (rsTip) rsTip.style.display = 'none'; }
function pagesPanelOpen(open) { if (open && boardMode) { boardPanelWasOpen = true; return; } $('pagesPanel').hidden = !open; syncPanelLayout(); }
// ---- Chế độ "Theo section" (mục 225) ----
// Công tắc cố định trên header (ngay sau logo, không đổi chỗ giữa 2 chế độ). Board thay vùng xem (#stage) trong cùng khung:
// header + panel bình luận giữ nguyên, chỉ ẩn cột Các trang (nhớ trạng thái để mở lại khi về Từng màn).
// Thẻ là iframe HTML sống thu nhỏ (renderBoard, shell-core.js). Bấm thẻ → về Từng màn ở trang đó. URL giữ ?view=board.
let boardPanelWasOpen = false;
function boardCurrentPath() {
 if (EMBED) { const r = manifestRow(embedId) || manifestRow(embedKey); return r ? r.path : embedId; }
 return (page || '').replace(/^\//, '');
}
function renderBoardView() {
 const en = embedView.lang === 'en';
 const titleOf = p => pageLabel(p, (en && p.titleEn) ? p.titleEn : p.title);
 renderBoard($('boardView'), reviewPages(), {
  scrollRoot: $('boardView'), titleOf, groupTitle: g => groupLabel(g, en), current: boardCurrentPath(),
  href: p => { const u = new URL(location.href); u.searchParams.set('page', p.path); u.searchParams.delete('view'); return u.href; },
  onOpen: p => setBoardMode(false, p.path),
  // Mục 230: bấm 1 lần → chọn màn: khung xem (đang ẩn sau board) chuyển sang màn đó để panel Bình luận hiện đúng bình luận
  // của màn; bấm đúp → mở màn (đã tải sẵn nên mở ngay).
  onSelect: p => {
   document.querySelectorAll('#boardView .board-card').forEach(a => a.classList.toggle('current', a.dataset.path === p.path));
   if (p.path !== boardCurrentPath()) { const u = new URL(location.href); u.searchParams.set('page', p.path); history.replaceState({}, '', u); if (EMBED) embedGo(p.path); else frame.src = projectPageUrl(p.path); }
   if (myRole && $('sidebar').hidden) sidebar(true);
   specsHook('select', p.path);
  },
  onThumbReady: t => specsHook('thumb', t),
  onLayout: () => specsHook('board-layout'),
  view: EMBED ? { theme: embedView.theme, lang: embedView.lang } : null,
 });
}
function markBoardCurrent() { const cur = boardCurrentPath(); document.querySelectorAll('#boardView .board-card').forEach(a => a.classList.toggle('current', a.dataset.path === cur)); specsHook('select', cur); }
function setBoardMode(on, openPath) {
 on = !!on;
 document.querySelectorAll('#viewMode [data-mode]').forEach(b => b.setAttribute('aria-pressed', String((b.dataset.mode === 'board') === on)));
 const url = new URL(location.href);
 if (on) url.searchParams.set('view', 'board'); else url.searchParams.delete('view');
 if (on !== boardMode) {
  boardMode = on;
  if (on) { boardPanelWasOpen = !$('pagesPanel').hidden; $('pagesPanel').hidden = true; cancel(); }
  else { $('pagesPanel').hidden = !boardPanelWasOpen; const bv = $('boardView'); if (bv._boardStop) bv._boardStop(); bv.replaceChildren(); }
  document.body.classList.toggle('rs-board', on);
  $('boardView').hidden = !on;
  $('stage').hidden = on;
  syncPanelLayout();
  if (on) renderBoardView();
  specsHook('mode', on);
 }
 if (!on && openPath && openPath !== boardCurrentPath()) { history.replaceState({}, '', url); goToPage(openPath); try { renderPagesPanel(); } catch {} return; }
 history.replaceState({}, '', url);
}
document.querySelectorAll('#viewMode [data-mode]').forEach(b => b.onclick = () => setBoardMode(b.dataset.mode === 'board'));
$('pagesPanelClose').onclick = () => pagesPanelOpen(false);
// Shift+A toggles the left pages panel, Shift+C toggles the right
// comments panel — both no-ops while typing in a field, and both need a
// resolved role first (nothing to toggle before that).
window.addEventListener('keydown', e => {
 if (!e.shiftKey || e.ctrlKey || e.metaKey || e.altKey) return;
 const key = e.key.toLowerCase();
 if (key !== 'a' && key !== 'c') return;
 const t = document.activeElement;
 if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
 e.preventDefault();
 if (key === 'a') pagesPanelOpen($('pagesPanel').hidden);
 else { const open = commentsOpenWanted(); specsHook('comments'); sidebar(open); }
});
function renderPagesPanel() {
 pagesPanelReady = true; try { syncReopenButtons(); } catch {} // danh sách trang hiển thị cho cả người chưa đăng nhập
 alignPagesToggle();
 const isOwner = viewRole === 'owner';
 // Owner thấy toàn bộ trang (kể cả trang chưa ai bình luận). Reviewer chỉ
 // thấy những trang ĐÃ có bình luận — vừa cho họ cái nhìn tổng quan đã
 // comment gì/ở đâu, vừa không lộ danh sách đầy đủ các file HTML nội bộ
 // (component/partial...) mà chưa ai bình luận tới thì sẽ không xuất hiện.
 const allPages = reviewPages();
 const pages = allPages; // mọi user (owner/reviewer) đều thấy đầy đủ danh sách trang
 $('pagesPanelTitle').textContent = 'Các trang';
 // Chỉ owner mới cần thấy dòng thống kê (số trang/số bình luận) — khách
 // hàng (reviewer) chỉ cần danh sách trang, không cần số liệu tổng quan.
 $('pagesPanelSummary').hidden = !isOwner;
 $('pagesPanelSummary').textContent = isOwner
  ? pages.length + (pages.some(p => p.manifest) ? ' trang · ' : ' trang HTML · ') + records.filter(c => c.status === 'open').length + ' bình luận đang sửa'
  : '';
 const list = $('pagesPanelList'); list.replaceChildren();
 // Owner: ưu tiên trang có nhiều bình luận CHƯA giải quyết lên đầu, để
 // biết ngay cần xử lý trang nào trước — reviewer vẫn giữ thứ tự gốc
 // (theo thứ tự import), vì họ không quan tâm trạng thái xử lý của owner.
 const openCount = p => pageRecords(records, p).filter(c => c.status === 'open').length;
 const orderedPages = isOwner ? [...pages].sort((a, b) => openCount(b) - openCount(a)) : pages;
 function orderManifest(list) { const groups = []; list.forEach(p => { if (!groups.includes(p.group)) groups.push(p.group); }); return groups.flatMap(g => [...list.filter(p => p.group === g && p.kind !== 'edge'), ...list.filter(p => p.group === g && p.kind === 'edge')]); }
 const manifestMode = pages.some(p => p.manifest);
 const isCurrent = p => manifestMode ? (embedReady && p.path === embedId) : ('/' + p.path === page);
 const en = embedView.lang === 'en';
 const titleOf = p => (en && p.titleEn) ? p.titleEn : p.title;
 // Ngoại lệ: bỏ tiền tố "Tên màn cha · " (đã có màn cha ngay trên / nhóm Ngoại lệ).
 // Mục 257: trang có parent (có trong danh sách) thụt vào như ngoại lệ, kể cả khi không phải edge.
 const hasParentRow = p => !!(p.parent && p.parent !== p.path && pages.some(x => x.path === p.parent));
 const edgeTitle = p => { const parent = manifestRow(p.parent), prefix = parent ? titleOf(parent) + ' · ' : '', t = titleOf(p); return prefix && t.startsWith(prefix) ? t.slice(prefix.length) : t; };
 const numbered = hasPageNumbers();
 const makeRow = (p, label) => {
  const row = document.createElement('button'); row.type = 'button';
  row.className = 'page-row' + (isCurrent(p) ? ' current' : '') + (p.kind === 'edge' ? ' edge' : '') + (hasParentRow(p) && (numbered || p.kind !== 'edge') ? ' edge-child' : '');
  const name = node('span'); const lab = node('strong', label); name.append(iconEl(p.kind === 'edge' ? 'pageAlert' : 'pageDoc'), lab); row.addEventListener('mouseenter', () => showRowTip(row, lab)); row.addEventListener('mouseleave', hideRowTip);
  row.append(name);
  if (myRole) { const count = isOwner ? openCount(p) : pageRecords(records, p).length; row.append(node('span', String(count), 'page-badge')); }
  row.onclick = () => { goToPage(p.path); renderPagesPanel(); };
  return row;
 };
 if (!manifestMode) { for (const p of orderedPages) list.append(makeRow(p, p.path)); }
 else {
  // Nhóm thu gọn/mở rộng được; ngoại lệ gom vào mục "Ngoại lệ (n)" ở cuối mỗi nhóm.
  // Mặc định: nhóm đầu mở, còn lại đóng; "Ngoại lệ" đóng. Nhóm/mục chứa trang đang xem tự mở (1 lần mỗi khi đổi trang).
  const groups = []; pages.forEach(p => { if (!groups.includes(p.group)) groups.push(p.group); });
  const curRow = pages.find(isCurrent);
  const curKey = curRow ? curRow.path : null;
  if (curKey !== panelAutoKey) { panelAutoKey = curKey; if (curRow) { panelGroupOpen[curRow.group] = true; if (curRow.kind === 'edge') panelExOpen[curRow.group] = true; } }
  const toggleHead = (cls, open, children, onClick) => {
   const b = document.createElement('button'); b.type = 'button'; b.className = cls; b.setAttribute('aria-expanded', String(open));
   const chev = iconEl('chevronDown'); chev.classList.add('chev');
   b.append(...children, chev); b.onclick = onClick; return b;
  };
  groups.forEach((g, gi) => {
   const open = g in panelGroupOpen ? panelGroupOpen[g] : gi === 0;
   const members = pages.filter(p => p.group === g);
   const normal = members.filter(p => p.kind !== 'edge'), edges = members.filter(p => p.kind === 'edge');
   const sec = node('div', undefined, 'page-section' + (open ? ' open' : ''));
   sec.append(toggleHead('page-group-head', open, [node('span', groupLabel(g, en))], () => { panelGroupOpen[g] = !open; renderPagesPanel(); }));
   const body = node('div', undefined, 'page-section-body');
   if (numbered) {
    // Mục 247: có số → giữ thứ tự số, ngoại lệ nằm ngay sau màn cha (thụt vào), không gom nhóm "Ngoại lệ".
    members.forEach(p => body.append(makeRow(p, pageLabel(p, p.kind === 'edge' || hasParentRow(p) ? edgeTitle(p) : titleOf(p)))));
   } else {
    // Không có số: trang con (có parent, không phải edge) đứng ngay sau trang cha trong nhóm.
    const tops = normal.filter(p => !hasParentRow(p) || !normal.some(x => x.path === p.parent)), placed = new Set();
    const add = p => { if (placed.has(p.path)) return; placed.add(p.path); body.append(makeRow(p, hasParentRow(p) ? edgeTitle(p) : titleOf(p))); normal.filter(c => c.parent === p.path && c.path !== p.path).forEach(add); };
    tops.forEach(add); normal.forEach(add);
   }
   if (edges.length && !numbered) {
    const exOpen = !!panelExOpen[g];
    const ex = node('div', undefined, 'page-ex' + (exOpen ? ' open' : ''));
    ex.append(toggleHead('page-ex-head', exOpen, [iconEl('pageAlert'), node('span', (embedView.lang === 'en' ? 'Exceptions (' : 'Ngoại lệ (') + edges.length + ')')], () => { panelExOpen[g] = !exOpen; renderPagesPanel(); }));
    const exBody = node('div', undefined, 'page-section-body');
    edges.forEach(p => exBody.append(makeRow(p, edgeTitle(p))));
    ex.append(exBody); body.append(ex);
   }
   sec.append(body); list.append(sec);
  });
 }
 if (!pages.length) list.append(node('p', 'Chưa có trang nào được import.', 'empty'));
}

let pickerUI = null;
function clearPicker() {
 if (pickerUI?.overlay) pickerUI.overlay.remove();
 if (pickerUI) { pickerUI.box.remove(); pickerUI.dot.remove(); pickerUI.style.remove(); pickerUI = null; }
}
function reportPreviewError(error) {
 console.error('Review position picker:', error);
 if (location.protocol === 'file:') {
   $('hint').textContent='Bạn đang mở trực tiếp file HTML. Hãy mở bản xem thử qua địa chỉ bên dưới để chọn vị trí.';
   const link=document.createElement('a');link.href='http://localhost:4173/';link.textContent='Mở Review System tại localhost:4173';link.style.display='block';$('hint').append(link);
 } else if (!frame.contentDocument) {
   $('hint').textContent='Không truy cập được nội dung website. Trang preview cần cùng địa chỉ gốc với Review System.';
 } else if (!frame.contentDocument.body) {
   $('hint').textContent='Website chưa tải xong. Chờ trang hiển thị rồi chọn vị trí lại.';
 } else {
   $('hint').textContent='Lỗi chọn vị trí: '+error.message;
 }
}
function startPicker() {
 const doc = C().doc;
 const style = doc.createElement('style');
 style.textContent = 'html, html * { cursor: crosshair !important; }';
 const box = doc.createElement('div'), dot = doc.createElement('div');
 box.dataset.reviewPicker = ''; dot.dataset.reviewPicker = '';
 box.style.cssText = 'all:initial;position:fixed;pointer-events:none;z-index:2147483646;border:2px solid #3155df;background:#3155df12;box-sizing:border-box;display:none;';
 dot.style.cssText = 'all:initial;position:fixed;pointer-events:none;z-index:2147483647;width:18px;height:18px;border:2px solid white;border-radius:50%;background:#3155df;color:white;text-align:center;font:600 14px/18px system-ui;box-shadow:0 2px 8px #0004;display:none;';
 dot.textContent = '+';
 doc.head.append(style); doc.body.append(box, dot);
 const overlay = document.createElement('div');
 overlay.className='pick-surface'; overlay.setAttribute('aria-label','Bấm trên website để đặt bình luận');
 document.body.append(overlay); pickerUI = {box, dot, style, overlay};
 function targetAt(e) {
   const bounds=cRect(), scale=bounds.width/C().win.innerWidth;
   const x=(e.clientX-bounds.left)/scale, y=(e.clientY-bounds.top)/scale;
   return {target:doc.elementFromPoint(x,y),clientX:x,clientY:y,preventDefault:()=>e.preventDefault(),stopImmediatePropagation:()=>e.stopImmediatePropagation()};
 }
 overlay.addEventListener('pointermove',e=>{const point=targetAt(e);if(point.target)hoverPicker(point);});
 overlay.addEventListener('pointerleave',hideHover);
 overlay.addEventListener('click',e=>{const point=targetAt(e);if(point.target)select(point);});
 overlay.addEventListener('wheel',e=>{e.preventDefault();C().win.scrollBy(e.deltaX,e.deltaY);hideHover();},{passive:false});
 positionPicker();
}
function hoverPicker(e) {
 if (!picking || !pickerUI) return;
 const rect = e.target.getBoundingClientRect();
 Object.assign(pickerUI.box.style, {display:'block',left:rect.left+'px',top:rect.top+'px',width:rect.width+'px',height:rect.height+'px'});
 Object.assign(pickerUI.dot.style, {display:'block',left:(e.clientX-11)+'px',top:(e.clientY-11)+'px'}); // chấm 18px + viền 2px = 22px (mục 191)
}
function positionPicker() {
 if(!pickerUI?.overlay)return;
 const r=cRect(),stage=$('stage').getBoundingClientRect();
 const left=Math.max(r.left,stage.left),top=Math.max(r.top,stage.top),right=Math.min(r.right,stage.right,innerWidth),bottom=Math.min(r.bottom,stage.bottom,innerHeight);
 Object.assign(pickerUI.overlay.style,{left:left+'px',top:top+'px',width:Math.max(0,right-left)+'px',height:Math.max(0,bottom-top)+'px'});
}
function hideHover() { if (pickerUI) { pickerUI.box.style.display='none'; pickerUI.dot.style.display='none'; } }
function renderDraftPin() {
 const doc = C().doc;
 doc.querySelectorAll('[data-review-draft]').forEach(el=>el.remove());
 if (!pending) return;
 const pin = doc.createElement('div'); pin.dataset.reviewDraft=''; pin.textContent='+';
 pin.style.cssText='all:initial;position:absolute;pointer-events:none;z-index:2147483647;width:18px;height:18px;border:2px solid white;border-radius:50%;background:#3155df;color:white;text-align:center;font:600 14px/18px system-ui;box-shadow:0 0 0 3px #3155df33,0 2px 8px #0004;';
 doc.documentElement.append(pin); positionPins();
}
function cancel() { resetReply(); closeFloating(); picking = false; pending = null; clearPicker(); composerAttach.reset(); try { C().doc.querySelectorAll('[data-review-draft]').forEach(el=>el.remove()); } catch {} $('composer').hidden = !canComment(); $('selection').hidden = true; $('cancel').hidden=true; setPinButton('idle'); try { C().doc.documentElement.style.cursor = ''; } catch {} $('hint').textContent = ''; $('content').value = ''; resizeContent(); }
$('cancel').onclick = () => { cancel(); sidebar(true); };
// Mục 193: 1 nút duy nhất — đang chọn / đã chọn vị trí thì nút thành "Hủy chọn"/"Bỏ vị trí" (icon X), bấm để hủy; Esc vẫn hủy.
function setPinButton(mode) { const lbl = { idle: 'Chọn vị trí', picking: 'Hủy chọn', pending: 'Bỏ vị trí' }[mode] || 'Chọn vị trí'; $('pinLabel').textContent = lbl; const ic = $('pin').querySelector('.icon'); if (ic) ic.innerHTML = ICONS[mode === 'idle' ? 'target' : 'closeX'] || ''; $('pin').classList.toggle('is-cancel', mode !== 'idle'); }
$('pin').onclick = () => { if (picking || pending) { cancel(); sidebar(true); return; } if (!canComment()) return; cancel(); selectedId=null; specsHook('comments'); sidebar(true); try { C().doc.documentElement.style.cursor = 'crosshair'; picking = true; $('cancel').hidden=false; startPicker(); setPinButton('picking'); $('hint').textContent = 'Bấm vào phần tử muốn góp ý. Nhấn Esc để hủy chọn vị trí.'; } catch (error) { picking=false; clearPicker(); setPinButton('idle'); reportPreviewError(error); } };
window.addEventListener('keydown', e => { if (e.key === 'Escape') { if (document.body.classList.contains('rs-immersive') && !picking && !pending) { exitFullwidth(); return; } cancel(); sidebar(true); } });
document.querySelectorAll('[data-status]').forEach(b => b.onclick = () => { status = b.dataset.status; render(); });
function selectorFor(el) { if (el.id) return '#' + CSS.escape(el.id); const parts = []; while (el && el.tagName !== 'HTML') { const tag = el.tagName.toLowerCase(); const siblings = [...el.parentElement.children].filter(x => x.tagName === el.tagName); parts.unshift(`${tag}:nth-of-type(${siblings.indexOf(el)+1})`); el = el.parentElement; } return parts.join(' > '); }
function getPage() { if (EMBED) return page; const url = new URL(frame.contentWindow.location.href); const root = new URL('project/', location.href).pathname; return url.pathname.startsWith(root) ? '/' + url.pathname.slice(root.length) + (config.queryScope ? url.search : '') : url.pathname; }
function select(e) {
 if (!picking || e.target.closest('[data-review-pin]')) return;
 e.preventDefault(); e.stopImmediatePropagation();
 const el = e.target, rect = el.getBoundingClientRect(), doc = C().doc, win = C().win;
 pending = { selector: selectorFor(el), elementText: el.textContent.trim().slice(0,180), offsetX: (e.clientX-rect.left)/Math.max(rect.width,1), offsetY: (e.clientY-rect.top)/Math.max(rect.height,1), x: (e.clientX+win.scrollX)/doc.documentElement.scrollWidth, y: (e.clientY+win.scrollY)/doc.documentElement.scrollHeight, viewport: {width:win.innerWidth,height:win.innerHeight}, device:width<600?'mobile':width<1000?'tablet':'desktop' };
 picking = false; clearPicker(); renderDraftPin(); doc.documentElement.style.cursor = '';
 $('selection').hidden = false; $('cancel').hidden=false; $('selection').textContent = 'Vị trí: ' + (pending.elementText.slice(0,70) || pending.selector);
 setPinButton('pending'); openFloating(pending);
}
async function submitComment(content, attachments) {
 attachments = attachments || [];
 content=content.trim(); if(!canComment() || (!content && !attachments.length) || picking)return false;
 if(!SUPABASE_READY){cancel();sidebar(true);render();$('hint').textContent='Chế độ xem thử — chưa nối Supabase nên không lưu được bình luận thật.';return false;}
 const payload={project_id:config.projectId,version:config.version,page,author_email:myEmail,content,status:'open',
  selector:pending?.selector||null,element_text:pending?.elementText||null,offset_x:pending?.offsetX??null,offset_y:pending?.offsetY??null,
  pos_x:pending?.x??null,pos_y:pending?.y??null,viewport_width:width,viewport_height:height,device:EMBED?embedView.device:(width<600?'mobile':width<1000?'tablet':'desktop'),
  attachments};
 if(EMBED)payload.view_context={...embedView}; // cần cột comments.view_context (supabase/schema.sql)
 let {data,error}=await sb.from('comments').insert(payload).select('*, comment_replies(*)').single();
 // Mục 231: DB chưa chạy supabase/view-context.sql (thiếu cột view_context) → gửi lại không kèm ngữ cảnh xem để bình luận
 // vẫn lưu được; chỉ mất khả năng tự đổi về đúng theme/thiết bị/ngôn ngữ khi định vị bình luận.
 if(error&&payload.view_context&&/view_context/.test(error.message||'')){
  console.warn('[review] Thiếu cột comments.view_context — chạy supabase/view-context.sql trong Supabase SQL Editor.');
  delete payload.view_context;
  ({data,error}=await sb.from('comments').insert(payload).select('*, comment_replies(*)').single());
 }
 if(error){$('hint').textContent='Không gửi được bình luận: '+error.message;return false;}
 records.push(fromRow(data));
 $('content').value=''; resizeContent(); status='open'; cancel(); sidebar(true); selectedId=data.id; render();
 $('hint').textContent='Đã gửi bình luận. Bấm bình luận trong danh sách để xem lại vị trí.';
 return true;
}
function resetReply(){replyTo=null;$('replyContext').hidden=true;$('pin').hidden=false;$('content').placeholder='Viết bình luận cho trang này…';}
function startReply(c){specsHook('comments');cancel();replyTo=c.id;selectedId=c.id;sidebar(true);$('replyContext').hidden=false;$('replyLabel').textContent='Trả lời '+c.author;$('pin').hidden=true;$('content').value='';resizeContent();$('content').placeholder='Viết trả lời…';render();$('content').focus();}
$('cancelReply').onclick=()=>{resetReply();$('content').value='';resizeContent();$('content').focus();};
const composerAttach = createAttachPicker($('hint'));
const composerEmoji = createEmojiPicker(() => $('content'));
$('composerAttachTools').append(composerAttach.btn, composerEmoji.btn, composerAttach.fileInput);
$('composerAttachTools').insertAdjacentElement('beforebegin', composerAttach.strip);
composerAttach.attachPasteTo($('content'));
$('composer').onsubmit=async e=>{
 e.preventDefault();
 const content=$('content').value.trim();
 if(!canComment()||(!content&&!composerAttach.hasItems()))return;
 $('sendComment').disabled=true;
 try{
  let attachments=[];
  if(composerAttach.hasItems()){$('hint').textContent='Đang tải ảnh lên…';attachments=await composerAttach.uploadAll();}
  if(replyTo){
   if(!SUPABASE_READY){$('hint').textContent='Chế độ xem thử — chưa nối Supabase nên không lưu được trả lời thật.';return;}
   const c=records.find(item=>item.id===replyTo&&item.page===page);if(!c)return;
   const {data,error}=await sb.from('comment_replies').insert({comment_id:c.id,author_email:myEmail,content,attachments}).select().single();
   if(error){$('hint').textContent='Không gửi được trả lời: '+error.message;return;}
   c.replies.push({author:myEmail,content,createdAt:data.created_at,attachments});
   resetReply();$('content').value='';resizeContent();composerAttach.reset();render();
   $('comments').querySelector('[data-comment-id="'+c.id+'"]')?.scrollIntoView({block:'nearest'});
  }else if(await submitComment(content,attachments)){
   composerAttach.reset();
   $('comments').scrollTop=$('comments').scrollHeight;
  }
 }catch(err){$('hint').textContent='Không tải được ảnh: '+err.message;}
 finally{$('sendComment').disabled=false;}
};
// Ô bình luận (mục 190): 1 dòng mặc định, tự cao theo nội dung, tối đa 3 dòng (max-height trong CSS) — quá 3 dòng thì cuộn trong ô.
function resizeContent(){const el=$('content');el.style.height='auto';el.style.height=el.scrollHeight+'px';el.style.overflowY=el.scrollHeight>el.clientHeight+1?'auto':'hidden';}
$('content').addEventListener('input',resizeContent);
$('content').addEventListener('keydown',e=>{if(e.key==='Enter'&&(e.ctrlKey||e.metaKey)&&!e.isComposing){e.preventDefault();$('composer').requestSubmit();}});
function closeFloating(){if(floating){floating.panel.remove();floating=null;}}
function anchorPoint(c){
 const doc=C().doc,win=C().win;let el;try{el=doc.querySelector(c.selector);}catch{}
 if(el){const r=el.getBoundingClientRect();return {x:r.left+r.width*c.offsetX,y:r.top+r.height*c.offsetY};}
 return {x:c.x*doc.documentElement.scrollWidth-win.scrollX,y:c.y*doc.documentElement.scrollHeight-win.scrollY};
}
function positionFloating(){
 if(!floating)return;
 const point=anchorPoint(floating.anchor),r=cRect(),scale=r.width/C().win.innerWidth;
 const x=r.left+point.x*scale,y=r.top+point.y*scale,panel=floating.panel;
 const side=$('sidebar');const limit=!side.hidden && innerWidth>800?side.getBoundingClientRect().left-12:innerWidth-12;
 const panelWidth=Math.min(360,innerWidth-24);panel.style.width=panelWidth+'px';
 let left=x+20;if(left+panelWidth>limit)left=x-panelWidth-20;
 panel.style.left=Math.max(12,Math.min(left,innerWidth-panelWidth-12))+'px';
 panel.style.top=Math.max(12,Math.min(y+18,innerHeight-panel.offsetHeight-12))+'px';
}
function openFloating(anchor,record=null){
 closeFloating();const panel=node('section',undefined,'note-popup');panel.setAttribute('role','dialog');panel.setAttribute('aria-label',record?'Chi tiết bình luận':'Bình luận tại vị trí đã chọn');
 const head=node('div',undefined,'note-head'),title=node('strong',record?'Bình luận':'Bình luận tại đây'),close=document.createElement('button');close.className='icon-only';close.append(iconEl('closeX'));close.type='button';close.setAttribute('aria-label','Đóng ô bình luận');
 close.onclick=()=>{if(record)closeFloating();else{cancel();sidebar(true);}};
 if(record){
  const actions=node('div',undefined,'note-head-actions');
  if(viewRole==='owner'){
   const resolveBtn=document.createElement('button');resolveBtn.type='button';resolveBtn.className='icon-only';
   const label=record.status==='open'?'Đã sửa':'Sửa lại';
   resolveBtn.setAttribute('aria-label',label);resolveBtn.title=label;resolveBtn.append(iconEl(record.status==='open'?'check':'restart'));
   resolveBtn.onclick=async()=>{
    if(!SUPABASE_READY){$('hint').textContent='Chế độ xem thử — chưa nối Supabase nên không lưu được trạng thái thật.';return;}
    const next=record.status==='open'?'resolved':'open';
    const patch=next==='resolved'?{status:'resolved',resolved_at:new Date().toISOString(),resolved_by:myEmail}:{status:'open',resolved_at:null,resolved_by:null};
    const {error}=await sb.from('comments').update(patch).eq('id',record.id);
    if(error){$('hint').textContent='Không cập nhật được: '+error.message;return;}
    record.status=next;render();openFloating(record,record);
   };
   actions.append(resolveBtn);
  }
  actions.append(close);head.append(title,actions);
 } else { head.append(title,close); }
 panel.append(head);
 let renderPopupBody=()=>{}, startPopupEdit=()=>{};
 if(record){
  const authorRow=node('div',undefined,'note-author-row');
  const avatar=node('span',avatarLetter(record.author),'avatar');avatar.style.background=avatarColor(record.author);
  const infoCol=node('div',undefined,'note-author-info');
  infoCol.append(node('strong',record.author),node('span',timeAgo(record.createdAt),'note-time'));
  authorRow.append(avatar,infoCol);
  if(canEditComment(record)){
   const editBtn=document.createElement('button');editBtn.type='button';editBtn.className='note-edit-btn';editBtn.setAttribute('aria-label','Sửa bình luận');editBtn.title='Sửa bình luận';editBtn.append(iconEl('edit'));
   editBtn.onclick=()=>startPopupEdit();
   authorRow.append(editBtn);
  }
  panel.append(authorRow);
  const bodyWrap=node('div',undefined,'note-body-wrap');
  renderPopupBody=()=>{
   panel.classList.remove('is-editing');
   bodyWrap.replaceChildren();
   if(record.content)bodyWrap.append(node('p',record.content,'body compact'));
   if(record.attachments&&record.attachments.length)bodyWrap.append(renderAttachmentStrip(record.attachments));
  };
  startPopupEdit=()=>{
   bodyWrap.replaceChildren();
   const form=node('form',undefined,'edit-comment-form');
   const ta=document.createElement('textarea');ta.value=record.content;ta.maxLength=4000;
   const editPicker=createAttachPicker($('hint'));editPicker.setExisting(record.attachments);editPicker.attachPasteTo(ta);
   const editEmoji=createEmojiPicker(()=>ta);panel.classList.add('is-editing');
   const actionsRow=node('div',undefined,'edit-comment-actions');
   const cancelBtn=document.createElement('button');cancelBtn.type='button';cancelBtn.textContent='Hủy';
   const saveBtn=node('button','Lưu','primary');saveBtn.type='submit';
   actionsRow.append(editPicker.btn,editEmoji.btn,editPicker.fileInput,cancelBtn,saveBtn);form.append(ta,editPicker.strip,actionsRow);bodyWrap.append(form);
   ta.focus();ta.setSelectionRange(ta.value.length,ta.value.length);
   cancelBtn.onclick=()=>renderPopupBody();
   form.onsubmit=async ev=>{
    ev.preventDefault();saveBtn.disabled=true;
    const ok=await saveCommentEdit(record,ta.value,editPicker);
    saveBtn.disabled=false;
    if(ok){render();openFloating(record,record);}else renderPopupBody();
   };
  };
  renderPopupBody();panel.append(bodyWrap);
  for(const r of record.replies){
   const row=node('div',undefined,'note-author-row reply-row');
   const av=node('span',avatarLetter(r.author),'avatar');av.style.background=avatarColor(r.author);
   const info=node('span',undefined,'reply-info');info.append(node('strong',r.author),node('span',timeAgo(r.createdAt),'note-time'));
   row.append(av,info);panel.append(row);
   if(r.content)panel.append(node('p',r.content,'body compact reply-body'));
   if(r.attachments&&r.attachments.length)panel.append(renderAttachmentStrip(r.attachments));
  }
  if(canComment()){
   const replyForm=node('form',undefined,'note-reply-form');
   const box=node('div',undefined,'composer-box');
      const replyInput=document.createElement('textarea');replyInput.rows=1;replyInput.placeholder='Trả lời…';replyInput.setAttribute('aria-label','Trả lời bình luận');replyInput.maxLength=4000;
   const sendBtn=document.createElement('button');sendBtn.type='submit';sendBtn.className='send-btn icon-only';sendBtn.disabled=true;sendBtn.setAttribute('aria-label','Gửi trả lời');sendBtn.append(iconEl('arrowLeft'));
   const replyAttach=createAttachPicker(null,()=>{sendBtn.disabled=!replyInput.value.trim()&&!replyAttach.hasItems();});
   const replyEmoji=createEmojiPicker(()=>replyInput);
   // Auto-grow the field's height as the reply wraps onto more lines,
   // instead of scrolling inside a fixed-size box.
   function resizeReplyInput(){replyInput.style.height='auto';replyInput.style.height=replyInput.scrollHeight+'px';}
   replyInput.addEventListener('input',()=>{sendBtn.disabled=!replyInput.value.trim()&&!replyAttach.hasItems();resizeReplyInput();});
   replyInput.addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();replyForm.requestSubmit();}});
   const toolsRow=node('div',undefined,'composer-box-tools');
   toolsRow.append(replyAttach.btn,replyEmoji.btn,replyAttach.fileInput,sendBtn);
   box.append(replyAttach.strip,replyInput,toolsRow);
   replyForm.append(box);
   replyAttach.attachPasteTo(replyInput);
   replyForm.onsubmit=async e=>{
    e.preventDefault();const content=replyInput.value.trim();if(!content&&!replyAttach.hasItems())return;
    if(!SUPABASE_READY){$('hint').textContent='Chế độ xem thử — chưa nối Supabase nên không lưu được trả lời thật.';return;}
    sendBtn.disabled=true;
    try{
     let attachments=[];
     if(replyAttach.hasItems())attachments=await replyAttach.uploadAll();
     const {data,error}=await sb.from('comment_replies').insert({comment_id:record.id,author_email:myEmail,content,attachments}).select().single();
     if(error){$('hint').textContent='Không gửi được trả lời: '+error.message;return;}
     record.replies.push({author:myEmail,content,createdAt:data.created_at,attachments});
     replyInput.value='';resizeReplyInput();replyAttach.reset();render();openFloating(record,record);
    }catch(err){$('hint').textContent='Không tải được ảnh: '+err.message;}
    finally{sendBtn.disabled=false;}
   };
   panel.append(replyForm);
  }
 } else {
  const form=node('form'),input=node('textarea');input.setAttribute('aria-label','Nội dung tại vị trí');input.placeholder='Viết góp ý tại vị trí này…';input.maxLength=4000;input.value=$('content').value;
  const help=node('p','Enter để gửi · Shift + Enter xuống dòng','note-help');
  const error=node('p','','note-error');error.setAttribute('role','status');
  const box=node('div',undefined,'composer-box');
  const send=document.createElement('button');send.type='submit';send.className='send-btn icon-only';send.setAttribute('aria-label','Gửi bình luận');send.append(iconEl('arrowLeft'));
  const noteAttach=createAttachPicker(error);
  const noteEmoji=createEmojiPicker(()=>input);
  const toolsRow=node('div',undefined,'composer-box-tools');toolsRow.append(noteAttach.btn,noteEmoji.btn,noteAttach.fileInput,send);
  box.append(noteAttach.strip,input,toolsRow);
  form.append(box,help,error);panel.append(form);
  noteAttach.attachPasteTo(input);
  form.onsubmit=async e=>{
   e.preventDefault();
   if(!input.value.trim()&&!noteAttach.hasItems()){error.textContent='Nhập nội dung hoặc đính kèm ảnh.';return;}
   send.disabled=true;
   try{
    let attachments=[];
    if(noteAttach.hasItems()){error.textContent='Đang tải ảnh lên…';attachments=await noteAttach.uploadAll();}
    if(!(await submitComment(input.value,attachments)))error.textContent='Chưa gửi được. Kiểm tra nội dung và thử lại.';
   }catch(err){error.textContent='Không tải được ảnh: '+err.message;}
   finally{send.disabled=false;}
  };
  input.addEventListener('input',()=>{$('content').value=input.value;resizeContent();});
  input.addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();form.requestSubmit();}if(e.key==='Escape'){e.preventDefault();cancel();sidebar(true);}});
 }
 document.body.append(panel);floating={panel,anchor};positionFloating();if(!record)panel.querySelector('textarea').focus();
}
function focusRecord(c) { specsHook('comments'); if (EMBED && c.viewContext && ['theme','device','lang'].some(k => c.viewContext[k] && c.viewContext[k] !== embedView[k])) { setEmbedView(c.viewContext); setTimeout(() => focusRecord(c), 900); return; } selectedId=c.id; render(); if (!c.selector) {closeFloating();return;} openFloating(c,c); const doc=C().doc; let el; try { el=doc.querySelector(c.selector); } catch {} if (el) el.scrollIntoView({block:'center',behavior:'smooth'}); else C().win.scrollTo({top:c.y*doc.documentElement.scrollHeight-height/2,behavior:'smooth'}); }
function finishJump(){
 if(!jumpCommentId)return;
 const c=records.find(r=>r.id===jumpCommentId && r.page===page);
 if(!c)return; // wait for matching page/comments to finish loading
 jumpCommentId=null; status=c.status; render(); focusRecord(c);
 $('comments').querySelector('[data-comment-id="'+c.id+'"]')?.scrollIntoView({block:'nearest'});
}
function render() {
 const all=records.filter(c=>c.page===page); $('count').textContent=all.filter(c=>c.status==='open').length;
 document.querySelectorAll('[data-status]').forEach(b=>{b.setAttribute('aria-pressed',String(b.dataset.status===status)); const lbl=b.dataset.status==='open'?'Đang sửa':'Đã sửa', n=all.filter(c=>c.status===b.dataset.status).length; b.innerHTML=icon(b.dataset.status==='open'?'unresolved':'check')+`<span class="filter-label">${lbl} (${n})</span>`; b.title=lbl+' ('+n+')'; /* mục 203: về lại nút viền (mục 173) */});
 $('comments').replaceChildren();
 all.filter(c=>c.status===status).forEach(c=>{
 const card=node('article',undefined,'card'), top=node('div',undefined,'card-top'), pin=node('button','#'+(records.indexOf(c)+1),'number'); pin.onclick=()=>focusRecord(c);card.dataset.commentId=c.id;card.classList.toggle('selected',selectedId===c.id);card.addEventListener('click',e=>{if(!e.target.closest('button,input,textarea,form'))focusRecord(c);}); if (!c.selector) { pin.textContent='—'; pin.title='Bình luận chung cho trang'; }
 const avatar=node('span',avatarLetter(c.author),'avatar');avatar.style.background=avatarColor(c.author);
 top.append(avatar,Object.assign(node('strong',c.author),{title:c.author}));
 const meta=node('div',undefined,'meta meta-row');
 meta.append(pin);
 const deviceLabel=c.device?c.device.charAt(0).toUpperCase()+c.device.slice(1):'';
 if(deviceLabel)meta.append(node('span',deviceLabel,'device-chip'));
 meta.append(document.createTextNode(new Date(c.createdAt).toLocaleDateString('vi-VN')));
 const metaActions=node('span',undefined,'meta-actions');
 meta.append(metaActions);
 card.append(top,meta);
 const bodyWrap=node('div',undefined,'card-body-wrap');
 function renderCardBody(){
  card.classList.remove('is-editing');
  bodyWrap.replaceChildren();
  if(c.content)bodyWrap.append(node('p',c.content,'body'));
  if(c.attachments&&c.attachments.length)bodyWrap.append(renderAttachmentStrip(c.attachments));
 }
 renderCardBody();card.append(bodyWrap);
 // Vị trí kỹ thuật (selector/element text) không hiển thị nữa — bấm vào
 // thẻ bình luận đã tự nhảy đến đúng vị trí (focusRecord), hiển thị lại là
 // thừa. Vẫn giữ dòng phân biệt "bình luận chung" cho trường hợp không ghim.
 if(!c.selector) card.append(node('div','Bình luận chung cho trang','meta general-note'));
 const resolveLabel=c.status==='open'?'Đã sửa':'Sửa lại';
 const resolve=document.createElement('button'); resolve.append(iconEl(c.status==='open'?'check':'restart')); resolve.dataset.tooltip=resolveLabel; resolve.setAttribute('aria-label',resolveLabel); resolve.onclick=async()=>{if(viewRole!=='owner'||!canComment())return;if(!SUPABASE_READY){$('hint').textContent='Chế độ xem thử — chưa nối Supabase nên không lưu được trạng thái thật.';return;}const old=c.status;const next=old==='open'?'resolved':'open';const patch=next==='resolved'?{status:'resolved',resolved_at:new Date().toISOString(),resolved_by:myEmail}:{status:'open',resolved_at:null,resolved_by:null};const {error}=await sb.from('comments').update(patch).eq('id',c.id);if(error){$('hint').textContent='Không cập nhật được: '+error.message;return;}c.status=next;render();}; resolve.hidden=viewRole!=='owner'; resolve.disabled = !canComment();
 const editBtn=document.createElement('button'); editBtn.append(iconEl('edit')); editBtn.dataset.tooltip='Sửa bình luận'; editBtn.setAttribute('aria-label','Sửa bình luận'); editBtn.hidden=!canEditComment(c);
 editBtn.onclick=e=>{
  e.stopPropagation();
  bodyWrap.replaceChildren();
  const form=node('form',undefined,'edit-comment-form');
  const ta=document.createElement('textarea');ta.value=c.content;ta.maxLength=4000;
  const editPicker=createAttachPicker($('hint'));editPicker.setExisting(c.attachments);editPicker.attachPasteTo(ta);
  const editEmoji=createEmojiPicker(()=>ta);card.classList.add('is-editing');
  const actionsRow=node('div',undefined,'edit-comment-actions');
  const cancelBtn=document.createElement('button');cancelBtn.type='button';cancelBtn.textContent='Hủy';
  const saveBtn=node('button','Lưu','primary');saveBtn.type='submit';
  actionsRow.append(editPicker.btn,editEmoji.btn,editPicker.fileInput,cancelBtn,saveBtn);form.append(ta,editPicker.strip,actionsRow);bodyWrap.append(form);
  ta.focus();ta.setSelectionRange(ta.value.length,ta.value.length);
  cancelBtn.onclick=e2=>{e2.stopPropagation();renderCardBody();};
  form.onsubmit=async ev=>{
   ev.preventDefault();ev.stopPropagation();saveBtn.disabled=true;
   const ok=await saveCommentEdit(c,ta.value,editPicker);
   saveBtn.disabled=false;
   if(ok)render();else renderCardBody();
  };
 };
 metaActions.append(resolve, editBtn);
 c.replies.forEach(r=>{const reply=node('div',undefined,'reply');reply.append(node('strong',r.author));if(r.content)reply.append(node('p',r.content));if(r.attachments&&r.attachments.length)reply.append(renderAttachmentStrip(r.attachments));card.append(reply);});
 const replyButton=document.createElement('button'); replyButton.className='reply-action'; replyButton.append(iconEl('reply'),document.createTextNode('Trả lời')); replyButton.hidden=!canComment(); replyButton.onclick=()=>startReply(c);card.append(replyButton);$('comments').append(card);
 });
 if(!$('comments').children.length)$('comments').append(commentsEmptyState(all));
 renderPins();
 renderPagesPanel();
 finishJump();
}
// Empty state panel Bình luận (mục 161) — nội dung theo tình huống.
function commentsEmptyState(all) {
 if (status === 'resolved') return emptyState({ icon: 'check', title: 'Chưa có bình luận đã sửa', text: 'Bình luận được đánh dấu đã sửa sẽ nằm ở đây.' });
 if (all.length) return emptyState({ icon: 'check', title: 'Không còn bình luận cần sửa', text: 'Tất cả bình luận trên trang này đã được sửa.' });
 if (canComment()) return emptyState({ icon: 'comments', title: 'Chưa có bình luận', text: 'Chọn một vị trí trên website để ghim góp ý đầu tiên cho trang này.', action: { label: 'Chọn vị trí', icon: 'target', onClick: () => $('pin').click() } });
 return emptyState({ icon: 'comments', title: 'Chưa có bình luận', text: 'Đăng nhập bằng email được mời để bình luận trên trang này.' });
}
function renderPins() {
 if (EMBED && !embedReady) return;
 let doc; try { doc=C().doc; if(!doc?.body)return; } catch{return;}
 doc.querySelectorAll('[data-review-pin]').forEach(p=>p.remove());
 if (isMobileChromeless()) return;
 const pinsVisible = !$('sidebar').hidden;
 records.filter(c=>c.page===page&&c.status===status&&c.selector).forEach(c=>{
 const pin=doc.createElement('button');pin.dataset.reviewPin=c.id;pin.textContent=avatarLetter(c.author);pin.title=c.content;pin.setAttribute('aria-label',`Bình luận của ${c.author}: ${c.content}`);pin.style.cssText=`position:absolute;z-index:2147483647;width:28px;height:28px;border:2px solid white;border-radius:50%;background:${avatarColor(c.author)};color:white;font:600 13px system-ui;box-shadow:0 2px 8px #0003;cursor:pointer;padding:0;`;
 if(c.id===selectedId){pin.style.boxShadow='0 0 0 7px #e4512333,0 2px 8px #0003';}
 if(!pinsVisible)pin.style.display='none';
 pin.onclick=e=>{e.preventDefault();e.stopPropagation();sidebar(true);focusRecord(c);};doc.documentElement.append(pin);
 }); positionPins();
}
// Mục 217: pin neo theo tài liệu (absolute + scroll offset) → cuộn trang trình duyệt tự kéo theo; cuộn vùng con → cập nhật 1 lần/khung hình.
let pinRaf=0;
function schedulePins(){if(pinRaf)return;pinRaf=requestAnimationFrame(()=>{pinRaf=0;positionPins();try{positionFloating();}catch{}});}
function positionPins(){try{const doc=C().doc,win=C().win;doc.querySelectorAll('[data-review-pin], [data-review-draft]').forEach(pin=>{const c=pin.hasAttribute('data-review-draft')?pending:records.find(r=>r.id===pin.dataset.reviewPin);if(!c)return;let el;try{el=doc.querySelector(c.selector);}catch{}let x,y;if(el){const r=el.getBoundingClientRect();if(!r.width&&!r.height){pin.hidden=true;return;}x=r.left+r.width*c.offsetX;y=r.top+r.height*c.offsetY;}else{x=c.x*doc.documentElement.scrollWidth-win.scrollX;y=c.y*doc.documentElement.scrollHeight-win.scrollY;}pin.hidden=x<0||y<0||x>win.innerWidth||y>win.innerHeight;const half=pin.offsetWidth/2||14;pin.style.left=`${x-half+win.scrollX}px`;pin.style.top=`${y-half+win.scrollY}px`;});}catch{}specsHook('position');}
function installContent(){try{const doc=C().doc;try{const sb=doc.createElement('style');sb.textContent='html{scrollbar-width:none;-ms-overflow-style:none}html::-webkit-scrollbar,body::-webkit-scrollbar{display:none;width:0;height:0}';(doc.head||doc.documentElement).appendChild(sb);}catch{}doc.addEventListener('click',select,true);doc.addEventListener('pointermove',hoverPicker,true);doc.addEventListener('pointerleave',hideHover);doc.addEventListener('scroll',hideHover,true);doc.addEventListener('scroll',schedulePins,{capture:true,passive:true});try{C().win.addEventListener('resize',schedulePins);}catch{}doc.addEventListener('keydown',e=>{if(e.key==='Escape')cancel();});render();specsHook('screen');}catch(error){reportPreviewError(error);}}
frame.addEventListener('load',()=>{cancel();if(EMBED){embedReady=false;return;}try{page=getPage();}catch{}installContent();if(boardMode)markBoardCurrent();});
setInterval(()=>{try{const next=getPage();if(next!==page){page=next;cancel();render();specsHook('screen');}positionPins();positionPicker();positionFloating();}catch{}},80);

// ---- Cầu nối với prototype (postMessage) ----
function setEmbedView(v) {
 const msg = { type: 'review:view' };
 ['theme', 'device', 'lang'].forEach(k => { if (v[k] && v[k] !== embedView[k]) { embedView[k] = v[k]; msg[k] = v[k]; } });
 if (Object.keys(msg).length > 1) { try { frame.contentWindow.postMessage(msg, '*'); } catch {} }
 if (window.RS_I18N) RS_I18N.setLang(embedView.lang);
 syncEmbedControls();
 if (boardMode && (msg.theme || msg.lang)) renderBoardView();
}
function syncEmbedControls() {
 const t = $('evTheme'); if (t) t.checked = embedView.theme === 'dark';
 document.querySelectorAll('.ev-lang [data-lang]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.lang === embedView.lang)));
 const want = embedView.device === 'tablet' ? '768' : '390';
 document.querySelectorAll('[data-width]').forEach(b => { if (b.dataset.width !== 'fullwidth' && b.dataset.width !== '1440') b.setAttribute('aria-pressed', String(b.dataset.width === want)); });
 if (typeof renderPagesPanel === 'function') renderPagesPanel();
}
// Dự án thường (mục 157): vẫn hiện VI/EN để đổi ngôn ngữ giao diện RS; công tắc Chế độ tối chỉ dành cho embed.
if (!EMBED && $('embedView')) {
 $('embedView').hidden = false;
 const sw = document.querySelector('#embedView .ev-switch'); if (sw) sw.hidden = true;
 const syncLangButtons = () => document.querySelectorAll('.ev-lang [data-lang]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.lang === ((window.RS_I18N && RS_I18N.lang) || 'vi'))));
 document.querySelectorAll('.ev-lang [data-lang]').forEach(b => b.onclick = () => { if (window.RS_I18N) RS_I18N.setLang(b.dataset.lang); embedView.lang = b.dataset.lang; syncLangButtons(); try { renderPagesPanel(); } catch {} try { syncPanelLayout(); } catch {} });
 syncLangButtons();
}
// Mục 247: số nhóm/màn từ review-numbers.json cạnh file entry (manifest có groups/no thì manifest thắng — xem applyPageNumbers).
loadNumbersFile().then(() => { if (!applyPageNumbers()) return; if (pagesPanelReady) renderPagesPanel(); if (boardMode) renderBoardView(); specsHook('data'); });
if (EMBED) {
 document.body.classList.add('embed-mode');
 $('embedView').hidden = false;
 $('evTheme').onchange = () => setEmbedView({ theme: $('evTheme').checked ? 'dark' : 'light' });
 document.querySelectorAll('.ev-lang [data-lang]').forEach(b => b.onclick = () => setEmbedView({ lang: b.dataset.lang }));
 let synced = false;
 window.addEventListener('message', e => {
  const d = e.data;
  if (!d || d.type !== 'review:page' || e.source !== frame.contentWindow) return;
  if (!synced) { // lần đầu: đọc manifest sống từ file + đồng bộ theme/device/lang RS → prototype
   synced = true;
   try {
    const m = frame.contentWindow.REVIEW_MANIFEST;
    if (m && (m.contract === 1 || m.contract === 2) && Array.isArray(m.pages)) {
     config.pages = m.pages.map(p => ({ path: p.id, title: p.title, titleEn: p.titleEn, group: p.group, kind: p.kind, parent: p.parent, screen: p.screen, manifest: true }));
     config.aliases = m.aliases || {};
     applyPageNumbers(m); // mục 247: manifest có groups/no thì ưu tiên, không thì review-numbers.json
     if (pagesPanelReady) renderPagesPanel();
     if (m.specs && typeof m.specs === 'object') config.specs = m.specs; // hợp đồng 2 (mục 234)
     if (Array.isArray(m.flows)) config.flows = m.flows;
     specsHook('data');
     if (boardMode) renderBoardView(); // vào thẳng ?view=board: vẽ lại theo manifest sống
    }
   } catch {}
   embedView.device = widthMode === 768 ? 'tablet' : 'mobile';
   try { frame.contentWindow.postMessage({ type: 'review:view', ...embedView }, '*'); } catch {}
   syncEmbedControls();
  }
  if (!d.ready) { embedReady = false; return; }
  const row = manifestRow(d.id);
  embedId = d.id; embedKey = (row && row.kind === 'edge') ? d.id : (d.screen || d.id);
  embedReady = true; setTimeout(updateZoomButton, 120); page = '/' + embedKey; scheduleSnap(150);
  if (boardMode) markBoardCurrent();
  syncEmbedBg(); cancel(); installContent();
 });
}
frame.src = EMBED ? embedEntryUrl(initialPage) : (initialPage ? projectPageUrl(initialPage) : config.entry);
viewport();
if (params.get('view') === 'board') setBoardMode(true);
if(location.protocol==='file:')reportPreviewError(new Error('Local file cannot provide same-origin iframe access'));
// Lượt truy cập (mục 166): ghi 1 lượt / phiên trình duyệt / dự án vào Supabase (bảng project_visits).
// Không ghi khi: chạy local (app, localhost, file), xem thử ?preview=, owner đã đăng nhập, hoặc trình duyệt
// đã bật "Không tính lượt truy cập trên trình duyệt này" ở trang Tổng quan (localStorage rs-no-track).
async function trackVisit(role) {
 try {
  if (!SUPABASE_READY || !config.projectId) return;
  if (location.protocol === 'file:' || /^(localhost|127\.0\.0\.1|\[::1\]|0\.0\.0\.0)$/.test(location.hostname)) return;
  if (new URLSearchParams(location.search).has('preview')) return;
  if (role === 'owner') return;
  try { if (localStorage.getItem('rs-no-track') === '1') return; } catch {}
  const key = 'rs-visit-' + config.projectId;
  try { if (sessionStorage.getItem(key)) return; sessionStorage.setItem(key, '1'); } catch {}
  await sb.from('project_visits').insert({ project_id: config.projectId });
 } catch {}
}
(async function initAuth(){
 const identity = await resolveSession();
 trackVisit(identity.signedIn ? identity.role : null);
 if (identity.signedIn) { await applyIdentity(identity); return; }
 pagesPanelOpen(true); renderPagesPanel(); // chưa đăng nhập vẫn xem/chuyển trang được
 if (!SUPABASE_READY) $('emailHint').textContent='Chưa cấu hình Supabase — xem supabase/SETUP.md. (Thêm ?preview=owner hoặc ?preview=reviewer vào địa chỉ để xem thử giao diện.)';
})();
