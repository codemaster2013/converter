/* ============================================================================
   MediaGrabber Pro – Download manager.
   MANUAL (default): when a tool finishes and tries to download a file by itself, the file is held and shown in a
   card (name, size, purple/gold "Download" button). It is saved only when the person taps Download.
   AUTOMATIC: tools download immediately, as before. Switch in Settings → Downloads.
   Everything stays in the browser. Nothing is uploaded.
   ========================================================================== */
(function (W, D) {
  'use strict';
  if (W.MGDL) return;
  if (/(admin|maintenance)\.html$/i.test(location.pathname)) return;

  var KEY = 'mg_dl_mode';
  function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  function mode() { return lsGet(KEY) === 'auto' ? 'auto' : 'manual'; }
  function isVip() { return !!D.querySelector('.vip-content,.vip-stats'); }

  /* ---------- keep the last few blobs so a tool revoking its URL can't break a held download ---------- */
  var refs = {}, order = [];
  var prevCOU = URL.createObjectURL;
  URL.createObjectURL = function (o) {
    var u = prevCOU.apply(this, arguments);
    try { if (o && typeof o.size === 'number') { refs[u] = o; order.push(u); if (order.length > 14) delete refs[order.shift()]; } } catch (e) {}
    return u;
  };

  /* ---------- an explicit tap on a "Download" button is allowed straight through ---------- */
  var tok = null;
  D.addEventListener('click', function (e) {
    if (!e.isTrusted) return;
    var el = e.target && e.target.closest && e.target.closest('button,a,[role=button],label,.btn');
    if (!el) { tok = null; return; }
    if (el.closest('#mgdlHost')) return;
    var lab = ((el.innerText || el.textContent || '') + ' ' + (el.getAttribute('aria-label') || '') + ' ' + (el.title || '')).trim().slice(0, 80);
    var explicit = /^\W*(download|save|get)\b/i.test(lab) && !/convert|compress|merge|create|generate|build|lock|unlock|resize|process|start|run|extract|encode|decode/i.test(lab);
    tok = explicit ? { t: Date.now(), n: 0 } : null;
  }, true);
  function explicitTap() { return !!tok && Date.now() - tok.t < 10000 && tok.n++ < 12; }

  /* ---------- held files ---------- */
  var items = [], bypass = false, lastAdd = { k: '', t: 0 };
  var TYPES = { PDF: 'PDF document', PNG: 'PNG image', JPG: 'JPG image', JPEG: 'JPG image', WEBP: 'WebP image', GIF: 'GIF image', ZIP: 'ZIP archive', TXT: 'Text file', DOCX: 'Word document', PPTX: 'PowerPoint', XLSX: 'Excel sheet', CSV: 'CSV file', SVG: 'SVG image', MP3: 'Audio', MP4: 'Video' };
  function ext(n) { var m = /\.([a-z0-9]{2,5})$/i.exec(n || ''); return m ? m[1].toUpperCase() : ''; }
  function fmtBytes(b) { if (!b) return ''; if (b < 1024) return b + ' B'; if (b < 1048576) return (b / 1024).toFixed(b < 10240 ? 1 : 0) + ' KB'; if (b < 1073741824) return (b / 1048576).toFixed(1) + ' MB'; return (b / 1073741824).toFixed(2) + ' GB'; }

  function hold(a) {
    if (bypass || mode() === 'auto' || !a || !a.hasAttribute || !a.hasAttribute('download')) return false;
    var href = a.href || '';
    if (href.indexOf('blob:') !== 0 && href.indexOf('data:') !== 0) return false;
    if (explicitTap()) return false;
    var name = (a.getAttribute('download') || '').trim() || 'file';
    var blob = refs[href] || null;
    var size = blob ? blob.size : (href.indexOf('data:') === 0 ? Math.round((href.length - href.indexOf(',') - 1) * 0.75) : 0);
    var k = name + '|' + size, now = Date.now();
    if (lastAdd.k === k && now - lastAdd.t < 1500) return true;     // same file announced twice: hold once
    lastAdd = { k: k, t: now };
    var it = { id: now + Math.random(), name: name, href: href, blob: blob, size: size, done: false };
    items.push(it); if (items.length > 30) items.shift();
    if (!blob && href.indexOf('blob:') === 0) { try { fetch(href).then(function (r) { return r.blob(); }).then(function (b) { it.blob = b; it.size = b.size; render(); }).catch(function () {}); } catch (e) {} }
    render(); return true;
  }

  var P = HTMLAnchorElement.prototype, prevClick = P.click, prevDispatch = P.dispatchEvent;
  P.click = function () { try { if (hold(this)) return; } catch (e) {} return prevClick.apply(this, arguments); };
  P.dispatchEvent = function (ev) { try { if (ev && ev.type === 'click' && hold(this)) return true; } catch (e) {} return prevDispatch.apply(this, arguments); };

  function release(it, quiet) {
    var url = it.blob ? URL.createObjectURL(it.blob) : it.href;
    var a = D.createElement('a'); a.href = url; a.download = it.name; a.style.display = 'none'; D.body.appendChild(a);
    bypass = true; try { a.click(); } finally { bypass = false; }
    setTimeout(function () { if (a.parentNode) a.parentNode.removeChild(a); if (it.blob) { try { URL.revokeObjectURL(url); } catch (e) {} } }, 5000);
    it.done = true; render();
    setTimeout(function () { drop(it.id); }, quiet ? 400 : 1700);
  }
  function drop(id) { items = items.filter(function (x) { return x.id !== id; }); render(); }

  /* ---------- UI ---------- */
  var host = null;
  function css() {
    if (D.getElementById('mgdlStyle')) return;
    var vip = isVip(), A = vip ? '#ffd700' : '#7c3aed', AT = vip ? '#1a0f00' : '#fff';
    var s = D.createElement('style'); s.id = 'mgdlStyle';
    s.textContent = '#mgdlHost{position:fixed;left:0;right:0;bottom:calc(env(safe-area-inset-bottom,0px) + 14px);z-index:2147483100;display:flex;flex-direction:column;gap:10px;align-items:center;padding:0 12px;pointer-events:none;font-family:Inter,system-ui,-apple-system,Segoe UI,Roboto,sans-serif}' +
      '#mgdlHost>*{pointer-events:auto;width:100%;max-width:520px}' +
      '.mgdl-card{display:flex;align-items:center;gap:12px;padding:14px 14px 14px 18px;border-radius:18px;background:#0f0f17;border:1px solid rgba(255,255,255,.09);box-shadow:0 14px 40px rgba(0,0,0,.55);color:#fff;animation:mgdlin .35s cubic-bezier(.2,.8,.2,1) both}' +
      '@keyframes mgdlin{from{opacity:0;transform:translateY(18px)}to{opacity:1;transform:none}}@media(prefers-reduced-motion:reduce){.mgdl-card{animation:none}}' +
      '.mgdl-info{flex:1;min-width:0}.mgdl-name{font-size:16px;font-weight:700;line-height:1.35;word-break:break-all;overflow-wrap:anywhere}' +
      '.mgdl-sub{font-size:14px;color:#9ca3af;margin-top:4px}' +
      '.mgdl-btn{flex:none;border:0;border-radius:999px;padding:14px 22px;font-size:16px;font-weight:600;font-family:inherit;cursor:pointer;color:' + AT + ';background:' + A + '}' +
      '.mgdl-btn[disabled]{opacity:.65}.mgdl-btn:focus-visible,.mgdl-x:focus-visible{outline:2px solid #fff;outline-offset:2px}' +
      '.mgdl-x{flex:none;width:30px;height:30px;border-radius:50%;border:0;background:rgba(255,255,255,.08);color:#cbd5e1;font-size:14px;cursor:pointer}' +
      '.mgdl-all{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:10px 14px 10px 18px;border-radius:16px;background:#0f0f17;border:1px solid rgba(255,255,255,.09);color:#cbd5e1;font-size:14px}' +
      '.mgdl-all .mgdl-btn{padding:10px 18px;font-size:14px}' +
      '#mgdlSet{margin:14px 0;padding:14px;border-radius:16px;border:1px solid rgba(127,127,127,.28);background:rgba(127,127,127,.08)}' +
      '#mgdlSet .t{font-size:13px;font-weight:800;letter-spacing:.04em;margin-bottom:10px}' +
      '#mgdlSet button{display:block;width:100%;text-align:left;margin-top:8px;padding:12px 14px;border-radius:12px;border:1px solid rgba(127,127,127,.35);background:transparent;color:inherit;font-family:inherit;cursor:pointer}' +
      '#mgdlSet button b{display:block;font-size:14px}#mgdlSet button span{display:block;font-size:12px;opacity:.7;margin-top:3px;line-height:1.45}' +
      '#mgdlSet button[aria-pressed=true]{border-color:' + A + ';box-shadow:0 0 0 1px ' + A + ' inset;background:' + (vip ? 'rgba(255,215,0,.12)' : 'rgba(124,58,237,.14)') + '}';
    D.head.appendChild(s);
  }
  function el(tag, cls, txt) { var e = D.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; }
  function render() {
    if (!items.length) { if (host && host.parentNode) host.parentNode.removeChild(host); host = null; return; }
    css();
    if (!host) { host = el('div'); host.id = 'mgdlHost'; host.setAttribute('role', 'region'); host.setAttribute('aria-label', 'Files ready to download'); D.body.appendChild(host); }
    host.textContent = '';
    var list = items.slice(-4);
    if (items.length > 1) {
      var bar = el('div', 'mgdl-all', items.length + ' files ready'), all = el('button', 'mgdl-btn', 'Download all');
      all.type = 'button'; all.onclick = function () { items.filter(function (x) { return !x.done; }).forEach(function (x, i) { setTimeout(function () { release(x, true); }, i * 400); }); };
      bar.appendChild(all); host.appendChild(bar);
    }
    list.forEach(function (it) {
      var c = el('div', 'mgdl-card'), info = el('div', 'mgdl-info'), e = ext(it.name);
      info.appendChild(el('div', 'mgdl-name', it.name));
      var sub = [fmtBytes(it.size), TYPES[e] || (e ? e + ' file' : '')].filter(Boolean).join(' \u00b7 ');
      info.appendChild(el('div', 'mgdl-sub', it.done ? '\u2713 Saved to your device' : (sub || 'Ready')));
      var b = el('button', 'mgdl-btn', it.done ? 'Done' : 'Download'); b.type = 'button'; b.disabled = it.done; b.onclick = function () { release(it); };
      var x = el('button', 'mgdl-x', '\u2715'); x.type = 'button'; x.setAttribute('aria-label', 'Dismiss'); x.onclick = function () { drop(it.id); };
      c.appendChild(info); c.appendChild(b); c.appendChild(x); host.appendChild(c);
    });
  }

  /* ---------- Settings → Downloads ---------- */
  function paintSettings() {
    var box = D.getElementById('mgdlSet'); if (!box) return;
    [].forEach.call(box.querySelectorAll('button'), function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-m') === mode())); });
  }
  function injectSettings() {
    var inner = D.getElementById('settingsModalInner'); if (!inner || D.getElementById('mgdlSet')) return;
    css();
    var box = el('div'); box.id = 'mgdlSet';
    box.appendChild(el('div', 't', '\u2B07\uFE0F  DOWNLOADS'));
    [['manual', 'Manual download (default)', 'Your file waits in a card. Tap Download when you are ready.'], ['auto', 'Automatic download', 'Files are saved as soon as a tool finishes.']].forEach(function (o) {
      var b = el('button'); b.type = 'button'; b.setAttribute('data-m', o[0]);
      b.appendChild(el('b', null, o[1])); b.appendChild(el('span', null, o[2]));
      b.onclick = function () { lsSet(KEY, o[0]); paintSettings(); };
      box.appendChild(b);
    });
    var anchor = isVip() ? inner.querySelector('.theme-cards') : inner.querySelector('.sett-box');
    if (anchor && anchor.parentNode) anchor.parentNode.insertBefore(box, anchor.nextSibling); else inner.appendChild(box);
    paintSettings();
  }
  if (D.readyState === 'loading') D.addEventListener('DOMContentLoaded', injectSettings); else injectSettings();

  W.MGDL = { mode: mode, setMode: function (m) { lsSet(KEY, m === 'auto' ? 'auto' : 'manual'); paintSettings(); }, pending: function () { return items.length; } };
})(window, document);
