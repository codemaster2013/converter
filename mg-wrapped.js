/* ============================================================================
   MGP WRAPPED  —  MediaGrabber Pro
   ----------------------------------------------------------------------------
   Spotify-Wrapped-style story built ONLY from this browser's own cache.
   • Nothing about the visitor is ever sent anywhere. The only network call is
     a read-only fetch of the admin's open/close switch (site_settings.config.wrapped).
   • Works on the main site, the VIP site and the installed PWA, phone + laptop.
   • Also contains the cache layer: localStorage + IndexedDB mirror +
     persistent-storage request, so main / VIP stats survive eviction.
   ========================================================================== */
(function () {
  'use strict';
  if (window.MGW) return;
  if (/(admin|maintenance)\.html$/i.test(location.pathname)) return;

  var SB_URL = 'https://ummgetbzrudpmtvycysl.supabase.co';
  var SB_ANON = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InVtbWdldGJ6cnVkcG10dnljeXNsIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTcyMTkzMzYsImV4cCI6MjExMjc5NTMzNn0.iDcsOwu0s0Ky9s3Zqn0zue6suEW0o3GDLW9ATNpW_uQ';
  var D = document, W = window, NOW = Date.now;

  /* ------------------------------------------------------------ storage */
  function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { localStorage.setItem(k, v); return true; } catch (e) { return false; } }
  function lsDel(k) { try { localStorage.removeItem(k); } catch (e) {} }
  function jparse(s, d) { try { var o = JSON.parse(s); return o == null ? d : o; } catch (e) { return d; } }

  var MIRROR = ['mgp_vip', 'mgp_vip_default', 'mgp_vip_stats', 'pr_user_name', 'mgp_recent_tools', 'mgw_main', 'mgw_vip', 'mgw_name', 'mgw_opts', 'mg_dl_mode'];
  var idb = null;
  function idbOpen(cb) {
    try {
      var r = indexedDB.open('mgw-cache', 1);
      r.onupgradeneeded = function () { r.result.createObjectStore('kv'); };
      r.onsuccess = function () { idb = r.result; cb(); };
      r.onerror = r.onblocked = function () { cb(); };
    } catch (e) { cb(); }
  }
  function idbPut(k, v) { if (!idb) return; try { idb.transaction('kv', 'readwrite').objectStore('kv').put(v, k); } catch (e) {} }
  function idbDump(cb) {
    var out = {};
    if (!idb) return cb(out);
    try {
      var rq = idb.transaction('kv').objectStore('kv').openCursor();
      rq.onsuccess = function () { var c = rq.result; if (c) { out[c.key] = c.value; c.continue(); } else cb(out); };
      rq.onerror = function () { cb(out); };
    } catch (e) { cb(out); }
  }
  /* Removes a setting from BOTH localStorage and the IndexedDB copy, so it is not brought back on the next page load. */
  function forget(k) {
    lsDel(k);
    function del() { if (idb) { try { idb.transaction('kv', 'readwrite').objectStore('kv').delete(k); } catch (e) {} } }
    if (idb) { del(); } else { idbOpen(del); }
  }
  function mirrorAll() { MIRROR.forEach(function (k) { var v = lsGet(k); if (v != null) idbPut(k, v); }); }

  /* pick the healthier copy when localStorage and the IndexedDB mirror disagree */
  function better(k, a, b) {
    if (a == null) return b;
    if (b == null) return a;
    if (k === 'mgw_main' || k === 'mgw_vip') return (jparse(b, {}).rev || 0) > (jparse(a, {}).rev || 0) ? b : a;
    if (k === 'mgp_vip_stats') return (jparse(b, {}).converted || 0) > (jparse(a, {}).converted || 0) ? b : a;
    return a;
  }

  /* ------------------------------------------------------------ model */
  function blank() {
    var hrs = []; for (var i = 0; i < 24; i++) hrs.push(0);
    return { v: 2, rev: 0, files: 0, bytes: 0, maxBytes: 0, maxBatch: 0, fastestMs: 0, bestMBps: 0,
             tools: {}, combos: {}, exts: {}, days: {}, hours: hrs, sessions: 0, first: NOW(), last: NOW() };
  }
  var S = { main: blank(), vip: blank() };
  function loadStores() {
    ['main', 'vip'].forEach(function (m) {
      var o = jparse(lsGet('mgw_' + m), null);
      if (o && typeof o === 'object') { var b = blank(); for (var k in o) b[k] = o[k]; if (!b.hours || b.hours.length !== 24) b.hours = blank().hours; S[m] = b; }
    });
  }
  var vipPageCache = null;
  function isVipPage() {
    if (vipPageCache !== null) return vipPageCache;
    var v = !!D.querySelector('.vip-content, .vip-stats');
    if (D.readyState !== 'loading') vipPageCache = v;
    return v;
  }
  function curKey() { return isVipPage() ? 'vip' : 'main'; }
  var saveTimer = 0;
  function save(now) {
    var k = curKey();
    if (now) { clearTimeout(saveTimer); saveTimer = 0; flush(k); return; }
    if (!saveTimer) saveTimer = setTimeout(function () { saveTimer = 0; flush(k); }, 400);
  }
  function flush(k) {
    var s = S[k]; s.rev = (s.rev || 0) + 1; s.last = NOW();
    var str = JSON.stringify(s);
    lsSet('mgw_' + k, str); idbPut('mgw_' + k, str);
  }
  function legacyVipFiles() { return +(jparse(lsGet('mgp_vip_stats'), {}).converted) || 0; }
  function addMap(a, b) { for (var k in b) a[k] = (a[k] || 0) + b[k]; }
  function merge(src) {
    var list = src === 'main' ? ['main'] : src === 'vip' ? ['vip'] : ['main', 'vip'];
    var m = blank(); m.first = Infinity;
    list.forEach(function (k) {
      var s = S[k], f = s.files;
      if (k === 'vip') f = Math.max(f, legacyVipFiles());
      m.files += f; m.bytes += s.bytes; m.maxBytes = Math.max(m.maxBytes, s.maxBytes); m.maxBatch = Math.max(m.maxBatch, s.maxBatch);
      if (s.fastestMs && (!m.fastestMs || s.fastestMs < m.fastestMs)) m.fastestMs = s.fastestMs;
      m.bestMBps = Math.max(m.bestMBps, s.bestMBps || 0);
      addMap(m.tools, s.tools); addMap(m.combos, s.combos); addMap(m.exts, s.exts);
      for (var d in s.days) m.days[d] = 1;
      for (var h = 0; h < 24; h++) m.hours[h] += s.hours[h] || 0;
      m.sessions += s.sessions; m.first = Math.min(m.first, s.first || NOW());
    });
    if (m.first === Infinity) m.first = NOW();
    return m;
  }
  function topOf(map) {
    var bk = null, bv = 0, tot = 0;
    for (var k in map) { tot += map[k]; if (map[k] > bv) { bv = map[k]; bk = k; } }
    return { key: bk, n: bv, total: tot };
  }
  function dayKey(t) { var d = new Date(t || NOW()); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
  function touch(addHour) {
    var s = S[curKey()]; s.days[dayKey()] = 1;
    if (addHour) s.hours[new Date().getHours()]++;
  }

  /* ------------------------------------------------------------ download tracking */
  var blobs = {}, blobOrder = [];
  var _cou = URL.createObjectURL;
  URL.createObjectURL = function (o) {
    var u = _cou.apply(this, arguments);
    try { if (o && o.size != null) { blobs[u] = { size: o.size, type: o.type || '' }; blobOrder.push(u); if (blobOrder.length > 300) delete blobs[blobOrder.shift()]; } } catch (e) {}
    return u;
  };
  var lastIn = { t: 0, n: 0, bytes: 0, max: 0, ext: '' };
  var lastBtn = 0, hintTool = '', hintT = 0, lastDl = { u: '', t: 0 }, burst = [];
  function extOf(n) { var m = /\.([a-z0-9]{2,5})$/i.exec(n || ''); if (!m) return ''; var e = m[1].toUpperCase(); return e === 'JPEG' ? 'JPG' : e; }
  var MIMEX = { 'application/pdf': 'PDF', 'image/png': 'PNG', 'image/jpeg': 'JPG', 'image/webp': 'WEBP', 'application/zip': 'ZIP', 'text/plain': 'TXT', 'image/gif': 'GIF', 'image/svg+xml': 'SVG' };
  function noteInputs(files) {
    if (!files || !files.length) return;
    var b = 0, mx = 0; for (var i = 0; i < files.length; i++) { b += files[i].size || 0; mx = Math.max(mx, files[i].size || 0); }
    lastIn = { t: NOW(), n: files.length, bytes: b, max: mx, ext: extOf(files[0].name) };
  }
  D.addEventListener('change', function (e) { var t = e.target; if (t && t.type === 'file') noteInputs(t.files); }, true);
  D.addEventListener('drop', function (e) { if (e.dataTransfer) noteInputs(e.dataTransfer.files); }, true);

  var PAGE_TOOLS = { 'jpg-to-pdf': 'Image to PDF', 'merge-pdf': 'Merge PDF', 'ocr-image-to-text': 'Smart OCR', 'heic-to-jpg': 'HEIC to JPG', 'pdf-locker': 'PDF Locker', 'unlock-pdf': 'PDF Unlocker', 'compress-image-to-100kb': 'Image Compressor', 'passport-size-photo-maker': 'Passport Photo', 'qr-code-generator': 'QR Generator', 'qr-code-scanner': 'QR Scanner', 'remove-background-from-image': 'Background Remover', 'remove-exif-gps-from-photo': 'EXIF Cleaner', 'sign-pdf-online': 'Sign PDF', 'base64-converter': 'Base64', 'pdf-converter': 'PDF Converter', 'image-converter': 'Image Converter', 'document-scanner-pdf': 'Document Scanner', 'pdf-page-organizer': 'PDF Page Organizer' };
  var HASH_TOOLS = { '#converter': 'Image Converter', '#pdf': 'Image to PDF', '#pdfmerge': 'Merge PDF', '#ocr': 'Smart OCR', '#unlocker': 'PDF Unlocker' };
  function toolName(outExt) {
    if (hintTool && NOW() - hintT < 30 * 60000) return hintTool;
    if (HASH_TOOLS[location.hash]) return HASH_TOOLS[location.hash];
    var pg = /([^\/]+?)(?:\.html)?$/.exec(location.pathname); if (pg && PAGE_TOOLS[pg[1]]) return PAGE_TOOLS[pg[1]];
    if (outExt === 'PDF') return 'PDF Tools';
    if (outExt === 'TXT') return 'Smart OCR';
    if (outExt === 'ZIP') return 'Batch Tools';
    return 'Image Converter';
  }
  function noteDownload(a) {
    if (W.__mgwIgnore || !a || !a.hasAttribute || !a.hasAttribute('download')) return;
    var h = a.href || ''; if (h.indexOf('blob:') !== 0) return;
    var t = NOW(); if (lastDl.u === h && t - lastDl.t < 1500) return; lastDl = { u: h, t: t };
    var info = blobs[h] || { size: 0, type: '' };
    var oe = extOf(a.getAttribute('download')) || MIMEX[info.type] || '';
    var fresh = t - lastIn.t < 15 * 60000;
    burst = burst.filter(function (x) { return t - x < 4000; }); burst.push(t);
    var add = (oe === 'ZIP' || (oe === 'PDF' && fresh && lastIn.n > 1)) ? Math.max(1, lastIn.n) : 1;
    var s = S[curKey()];
    s.files += add; s.bytes += info.size || 0;
    s.maxBytes = Math.max(s.maxBytes, info.size || 0, fresh ? lastIn.max : 0);
    s.maxBatch = Math.max(s.maxBatch, add, burst.length, fresh ? lastIn.n : 0);
    var tn = toolName(oe); s.tools[tn] = (s.tools[tn] || 0) + 1;
    if (oe) s.exts[oe] = (s.exts[oe] || 0) + 1;
    if (fresh && lastIn.ext && oe) { var c = lastIn.ext + ' \u2192 ' + oe; s.combos[c] = (s.combos[c] || 0) + 1; }
    if (lastBtn && t - lastBtn < 30000) {
      var ms = t - lastBtn;
      if (ms >= 80 && (!s.fastestMs || ms < s.fastestMs)) s.fastestMs = ms;
      var mb = Math.max(info.size || 0, fresh ? lastIn.bytes : 0) / 1e6;
      if (ms >= 80 && mb > 0) s.bestMBps = Math.max(s.bestMBps || 0, +(mb / (ms / 1000)).toFixed(2));
    }
    touch(true); save();
    syncVipBox();
  }
  var _ac = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () { try { noteDownload(this); } catch (e) {} return _ac.apply(this, arguments); };
  var _de = EventTarget.prototype.dispatchEvent;
  HTMLAnchorElement.prototype.dispatchEvent = function (ev) { try { if (ev && ev.type === 'click') noteDownload(this); } catch (e) {} return _de.apply(this, arguments); };
  D.addEventListener('click', function (e) {
    var tg = e.target; if (!tg || !tg.closest) return;
    var a = tg.closest('a[download]'); if (a) noteDownload(a);
    var b = tg.closest('button,[role=button],.btn,a');
    if (b && !tg.closest('#mgwRoot,.mgw-banner')) {
      lastBtn = NOW();
      var mt = tg.closest('.more-tool'); var nm = mt && mt.querySelector('.more-tool-name');
      if (nm && nm.textContent) { hintTool = nm.textContent.trim(); hintT = NOW(); }
    }
  }, true);
  function hookRTU() {
    if (typeof W.recordToolUse === 'function' && !W.recordToolUse.__mgw) {
      var o = W.recordToolUse;
      W.recordToolUse = function (n) { try { hintTool = String(n || ''); hintT = NOW(); } catch (e) {} return o.apply(this, arguments); };
      W.recordToolUse.__mgw = 1;
    }
  }

  /* ------------------------------------------------------------ options + name */
  var OPT_DEF = { anim: 'on', auto: 'on', speed: 'normal', src: 'all', theme: 'auto' };
  var opts = null;
  function loadOpts() {
    var o = jparse(lsGet('mgw_opts'), null);
    opts = {}; for (var k in OPT_DEF) opts[k] = OPT_DEF[k];
    if (o) for (var j in o) if (j in OPT_DEF) opts[j] = o[j];
    if (!o && W.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) opts.anim = 'off';
  }
  function saveOpts() { var s = JSON.stringify(opts); lsSet('mgw_opts', s); idbPut('mgw_opts', s); }
  function getName() { return (lsGet('mgw_name') || lsGet('pr_user_name') || '').trim(); }
  function cleanName(s) { return String(s || '').replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 32); }
  function setName(n) { lsSet('mgw_name', n); idbPut('mgw_name', n); }

  /* ------------------------------------------------------------ admin switch */
  /* Wrapped is hidden until New Year. Stats are still recorded privately from day one.
     Admin can override: mode 'open' (show now), 'closed' (hide), 'auto' (default = opens on RELEASE). */
  var RELEASE = new Date(2027, 0, 1, 0, 0, 0).getTime();   // 1 Jan 2027, visitor's local time
  var cfg = jparse(lsGet('mgw_cfg'), { mode: 'auto', closes_at: null, message: '' });
  function cfgMode() { return cfg.mode || (cfg.enabled === false ? 'closed' : 'auto'); }
  function isOpen() {
    var m = cfgMode();
    if (m === 'closed') return false;
    if (cfg.closes_at && NOW() >= Date.parse(cfg.closes_at)) return false;
    return m === 'open' ? true : NOW() >= RELEASE;
  }
  function applyCfg(rows) {
    var w = (rows && rows[0] && rows[0].config && rows[0].config.wrapped) || {};
    cfg = { mode: w.mode || (w.enabled === false ? 'closed' : 'auto'), closes_at: w.closes_at || null, message: w.message || '', t: NOW() };
    lsSet('mgw_cfg', JSON.stringify(cfg)); placeBanner();
  }
  /* XMLHttpRequest on purpose: mg-maint-guard.js replaces window.fetch and answers every
     /rest/v1/site_settings read with a fixed "live" reply, which would hide the admin's Wrapped switch. */
  function fetchCfg() {
    try {
      var x = new XMLHttpRequest();
      x.open('GET', SB_URL + '/rest/v1/site_settings?id=eq.1&select=config');
      x.setRequestHeader('apikey', SB_ANON); x.setRequestHeader('Authorization', 'Bearer ' + SB_ANON);
      x.timeout = 8000;
      x.onload = function () { if (x.status >= 200 && x.status < 300) applyCfg(jparse(x.responseText, [])); };
      x.send();
    } catch (e) {}
  }

  /* ------------------------------------------------------------ helpers */
  function h(tag, cls, txt, kids) {
    var e = D.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt;
    if (kids) kids.forEach(function (k) { if (k) e.appendChild(k); }); return e;
  }
  var STAR = 'M100 8C110 70 130 90 192 100C130 110 110 130 100 192C90 130 70 110 8 100C70 90 90 70 100 8Z';
  function logo(cls) {
    var s = D.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', '0 0 200 200'); s.setAttribute('class', cls || 'mgw-logo'); s.setAttribute('aria-hidden', 'true');
    s.innerHTML = '<path d="' + STAR + '" fill="currentColor"/><circle cx="100" cy="100" r="9" fill="var(--mgw-bg2)"/><path d="M150 40h24M162 28v24" stroke="currentColor" stroke-width="6" stroke-linecap="round"/>';
    return s;
  }
  function fmtBytes(b) {
    if (!b) return '0 B'; if (b < 1024) return b + ' B'; if (b < 1048576) return (b / 1024).toFixed(1) + ' KB';
    if (b < 1073741824) return (b / 1048576).toFixed(1) + ' MB'; return (b / 1073741824).toFixed(2) + ' GB';
  }
  function fmtDate(t) { try { return new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }); } catch (e) { return ''; } }
  function winOf(hr) { return hr >= 5 && hr < 12 ? 'Morning' : hr < 17 && hr >= 12 ? 'Afternoon' : hr >= 17 && hr < 22 ? 'Evening' : 'Late Night'; }
  function peakWindow(m) {
    var w = { Morning: 0, Afternoon: 0, Evening: 0, 'Late Night': 0 };
    for (var i = 0; i < 24; i++) w[winOf(i)] += m.hours[i] || 0;
    var t = topOf(w); return t.n ? t.key : null;
  }
  function archetype(m) {
    var tot = m.files; if (tot < 3) return { n: 'Fresh Explorer', why: 'You\u2019re just getting started \u2014 every run from here sharpens this card.' };
    var ex = m.exts, sh = function (l) { var s = 0; l.forEach(function (k) { s += ex[k] || 0; }); return s / tot; };
    var ocr = (m.tools['Smart OCR'] || 0) / tot;
    if (ocr >= 0.3 || sh(['TXT', 'DOCX']) >= 0.3) return { n: 'Text Extractor', why: 'A big share of your runs pull text out of images and documents.' };
    if (sh(['PDF']) >= 0.45) return { n: 'PDF Architect', why: 'Almost half your runs end as a PDF \u2014 you build documents.' };
    if (m.maxBatch >= 5) return { n: 'Batch Sprinter', why: 'You handled ' + m.maxBatch + ' files in a single action. Speed over ceremony.' };
    if (sh(['PNG', 'JPG', 'WEBP', 'GIF', 'SVG']) >= 0.3) return { n: 'Format Shifter', why: 'Most of your runs swap one image format for another.' };
    return { n: 'All-Rounder', why: 'Your runs are spread evenly across tools \u2014 no single habit dominates.' };
  }
  function nextMilestone(n) { var l = [10, 25, 50, 100, 250, 500, 1000, 2500, 5000]; for (var i = 0; i < l.length; i++) if (n < l[i]) return l[i]; return Math.ceil((n + 1) / 1000) * 1000; }

  /* ------------------------------------------------------------ styles */
  var CSS = '' +
  '.mgw{--mgw-a:#a78bfa;--mgw-b:#c4b5fd;--mgw-c:#7c3aed;--mgw-bg1:#1a1033;--mgw-bg2:#05070f;--mgw-ink:#fff;position:fixed;inset:0;z-index:2147483000;background:radial-gradient(circle at top,var(--mgw-bg1),var(--mgw-bg2));color:var(--mgw-ink);font-family:Inter,system-ui,-apple-system,Segoe UI,Roboto,sans-serif;display:flex;align-items:center;justify-content:center;-webkit-tap-highlight-color:transparent;user-select:none;-webkit-user-select:none}' +
  '.mgw.gold{--mgw-a:#ffd700;--mgw-b:#ffe566;--mgw-c:#b8860b;--mgw-bg1:#1a0f00;--mgw-bg2:#05030a}' +
  '.mgw-stage{position:relative;width:100%;height:100%;max-width:100%;overflow:hidden;background:radial-gradient(circle at top,var(--mgw-bg1),var(--mgw-bg2));touch-action:manipulation}' +
  '@media(min-width:720px){.mgw-stage{width:min(440px,92vw);height:min(900px,94vh);border-radius:28px;border:1px solid color-mix(in srgb,var(--mgw-a) 30%,transparent);box-shadow:0 30px 90px rgba(0,0,0,.65)}}' +
  '.mgw-bg{position:absolute;inset:0;overflow:hidden;pointer-events:none}' +
  '.mgw-blob{position:absolute;width:120%;aspect-ratio:1;border-radius:50%;opacity:.55;will-change:transform}' +
  '.mgw-blob.b1{left:-40%;top:-30%;background:radial-gradient(circle,var(--p1) 0,transparent 62%)}' +
  '.mgw-blob.b2{right:-50%;bottom:-35%;background:radial-gradient(circle,var(--p2) 0,transparent 60%)}' +
  '.mgw-blob.b3{left:10%;top:35%;width:80%;opacity:.35;background:radial-gradient(circle,var(--p3) 0,transparent 60%)}' +
  '.mgw.anim .b1{animation:mgwd1 14s ease-in-out infinite alternate}.mgw.anim .b2{animation:mgwd2 17s ease-in-out infinite alternate}.mgw.anim .b3{animation:mgwd1 11s ease-in-out infinite alternate-reverse}' +
  '@keyframes mgwd1{to{transform:translate(18%,14%) scale(1.15)}}@keyframes mgwd2{to{transform:translate(-16%,-12%) scale(1.1)}}' +
  '.mgw-top{position:absolute;left:0;right:0;top:0;padding:calc(env(safe-area-inset-top,0px) + 12px) 14px 8px;display:flex;align-items:center;gap:10px;z-index:5}' +
  '.mgw-top .mgw-logo{width:26px;height:26px;color:var(--mgw-a)}.mgw-top b{font-size:12px;letter-spacing:.18em;font-weight:800;color:var(--mgw-b)}' +
  '.mgw-ib{margin-left:auto;width:36px;height:36px;border-radius:50%;border:1px solid rgba(255,255,255,.18);background:rgba(0,0,0,.35);color:#fff;font-size:18px;cursor:pointer;display:grid;place-items:center}' +
  '.mgw-ib+.mgw-ib{margin-left:0}' +
  '.mgw-slide{position:absolute;inset:0;padding:calc(env(safe-area-inset-top,0px) + 64px) 24px calc(env(safe-area-inset-bottom,0px) + 40px);display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;gap:14px;overflow-y:auto;z-index:2}' +
  '.mgw.anim .mgw-slide>*{animation:mgwin .7s cubic-bezier(.2,.8,.2,1) both}.mgw.anim .mgw-slide>*:nth-child(2){animation-delay:.12s}.mgw.anim .mgw-slide>*:nth-child(3){animation-delay:.24s}.mgw.anim .mgw-slide>*:nth-child(4){animation-delay:.36s}.mgw.anim .mgw-slide>*:nth-child(5){animation-delay:.48s}' +
  '@keyframes mgwin{from{opacity:0;transform:translateY(26px)}to{opacity:1;transform:none}}' +
  '.mgw-prog{position:absolute;left:12px;right:12px;bottom:calc(env(safe-area-inset-bottom,0px) + 14px);display:flex;gap:4px;z-index:5;pointer-events:none}' +
  '.mgw-seg{flex:1;height:3px;border-radius:3px;background:rgba(255,255,255,.22);overflow:hidden}.mgw-seg i{display:block;height:100%;width:0;background:var(--mgw-b)}' +
  '.mgw-kick{font-size:13px;letter-spacing:.16em;text-transform:uppercase;font-weight:700;color:var(--mgw-b)}' +
  '.mgw-h{font-size:clamp(26px,7vw,34px);font-weight:800;line-height:1.15;margin:0}.mgw-p{font-size:15px;line-height:1.5;color:rgba(255,255,255,.78);margin:0;max-width:340px}.mgw-small{font-size:12px;color:rgba(255,255,255,.55);max-width:320px;line-height:1.45}' +
  '.mgw-big{font-size:clamp(56px,19vw,92px);font-weight:900;line-height:1;color:var(--mgw-a);letter-spacing:-.02em;text-shadow:0 4px 30px color-mix(in srgb,var(--mgw-a) 40%,transparent)}' +
  '.mgw-mid{font-size:clamp(30px,9vw,44px);font-weight:900;color:var(--mgw-a);line-height:1.1}' +
  '.mgw-tilt{transform:perspective(900px) rotateX(var(--rx,0deg)) rotateY(var(--ry,0deg));transform-style:preserve-3d;transition:transform .15s ease-out;width:100%;max-width:340px;border:1px solid color-mix(in srgb,var(--mgw-a) 28%,transparent);border-radius:22px;padding:26px 18px;background:rgba(10,8,14,.55);display:flex;flex-direction:column;gap:12px;align-items:center}' +
  '.z20{transform:translateZ(20px)}.z46{transform:translateZ(46px)}.z24{transform:translateZ(24px)}.z40{transform:translateZ(40px)}.z44{transform:translateZ(44px)}.z48{transform:translateZ(48px)}' +
  '.mgw-hint{font-size:12px;color:rgba(255,255,255,.5);margin-top:6px}' +
  '.mgw-badge{display:inline-block;padding:10px 20px;border-radius:14px;font-size:clamp(22px,7vw,30px);font-weight:900;color:#1a0f00;background:linear-gradient(135deg,var(--mgw-b),var(--mgw-a))}' +
  '.mgw-row{display:flex;gap:10px;flex-wrap:wrap;justify-content:center;width:100%}.mgw-stat{flex:1;min-width:120px;padding:12px;border-radius:14px;background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.1)}.mgw-stat b{display:block;font-size:22px;color:var(--mgw-a)}.mgw-stat span{font-size:11px;color:rgba(255,255,255,.6)}' +
  '.mgw-btn{border:0;border-radius:999px;padding:13px 26px;font-size:15px;font-weight:800;cursor:pointer;color:#1a0f00;background:linear-gradient(135deg,var(--mgw-b),var(--mgw-a));font-family:inherit}.mgw-btn.ghost{background:transparent;color:#fff;border:1px solid rgba(255,255,255,.3)}.mgw-btn:focus-visible,.mgw-ib:focus-visible,.mgw-opt button:focus-visible{outline:2px solid #fff;outline-offset:2px}' +
  '.mgw-in{width:100%;max-width:320px;padding:14px 16px;border-radius:14px;border:1px solid color-mix(in srgb,var(--mgw-a) 40%,transparent);background:rgba(0,0,0,.45);color:#fff;font-size:17px;text-align:center;font-family:inherit;user-select:text;-webkit-user-select:text}.mgw-in:focus{outline:none;border-color:var(--mgw-a);box-shadow:0 0 14px color-mix(in srgb,var(--mgw-a) 55%,transparent)}' +
  '.mgw-rings{position:relative;width:150px;height:150px;display:grid;place-items:center}.mgw-rings .mgw-logo{width:84px;height:84px;color:var(--mgw-a);position:relative}.mgw-rings s{position:absolute;inset:0;border-radius:50%;border:2px solid var(--mgw-a);opacity:.0;text-decoration:none}' +
  '.mgw.anim .mgw-rings s{animation:mgwring 2.6s ease-out infinite}.mgw.anim .mgw-rings s:nth-child(2){animation-delay:.85s}.mgw.anim .mgw-rings s:nth-child(3){animation-delay:1.7s}.mgw.anim .mgw-rings .mgw-logo{animation:mgwpulse 2.6s ease-in-out infinite}' +
  '@keyframes mgwring{0%{transform:scale(.55);opacity:.7}100%{transform:scale(1.6);opacity:0}}@keyframes mgwpulse{50%{transform:scale(1.08) rotate(6deg)}}' +
  '.mgw-flip{width:100%;max-width:320px;height:230px;perspective:900px;cursor:pointer}.mgw-fin{position:relative;width:100%;height:100%;transform-style:preserve-3d;transition:transform .6s}.mgw-flip.on .mgw-fin{transform:rotateY(180deg)}' +
  '.mgw-face{position:absolute;inset:0;backface-visibility:hidden;-webkit-backface-visibility:hidden;border-radius:22px;border:1px solid color-mix(in srgb,var(--mgw-a) 35%,transparent);background:rgba(10,8,14,.7);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;padding:18px}.mgw-face.bk{transform:rotateY(180deg)}' +
  '.mgw-shield{width:110px;height:120px;color:var(--mgw-a)}' +
  '.mgw-opt{width:100%;max-width:340px;text-align:left;display:flex;flex-direction:column;gap:12px}.mgw-opt>div{display:flex;flex-direction:column;gap:6px}.mgw-opt label{font-size:11px;letter-spacing:.12em;text-transform:uppercase;color:var(--mgw-b);font-weight:700}.mgw-seg2{display:flex;gap:6px;flex-wrap:wrap}.mgw-seg2 button{flex:1;min-width:64px;padding:9px 8px;border-radius:10px;border:1px solid rgba(255,255,255,.2);background:rgba(255,255,255,.05);color:#fff;font-size:13px;font-weight:600;cursor:pointer;font-family:inherit}.mgw-seg2 button[aria-pressed=true]{background:var(--mgw-a);color:#1a0f00;border-color:var(--mgw-a)}' +
  '.mgw-nav{display:none}@media(min-width:900px){.mgw-nav{display:grid;position:absolute;top:50%;width:46px;height:46px;border-radius:50%;border:1px solid rgba(255,255,255,.25);background:rgba(0,0,0,.4);color:#fff;font-size:22px;cursor:pointer;place-items:center;transform:translateY(-50%)}.mgw-nav.l{left:calc(50% - 280px)}.mgw-nav.r{right:calc(50% - 280px)}}' +
  '.mgw-banner{display:inline-flex;align-items:center;gap:10px;margin:14px auto 4px;padding:8px 14px 8px 10px;border-radius:999px;border:1px solid color-mix(in srgb,var(--mgw-a) 45%,transparent);background:linear-gradient(135deg,color-mix(in srgb,var(--mgw-a) 18%,transparent),rgba(0,0,0,.25));color:var(--mgw-ink);font-family:Inter,system-ui,sans-serif;font-size:13px;font-weight:700;cursor:pointer;max-width:100%}' +
  '.mgw-banner .mgw-logo{width:20px;height:20px;color:var(--mgw-a);flex:none}.mgw-banner em{font-style:normal;font-size:10px;letter-spacing:.14em;font-weight:800;padding:3px 8px;border-radius:999px;color:#1a0f00;background:linear-gradient(135deg,var(--mgw-b),var(--mgw-a))}.mgw-banner:hover{transform:translateY(-1px)}' +
  '.mgw-bwrap{display:flex;justify-content:center;width:100%;--mgw-a:#a78bfa;--mgw-b:#c4b5fd;--mgw-ink:#fff;--mgw-bg2:#05070f}.mgw-bwrap.gold{--mgw-a:#ffd700;--mgw-b:#ffe566;--mgw-bg2:#05030a}' +
  '.mgw.noanim *{animation:none!important;transition:none!important}.mgw.noanim .mgw-tilt{transform:none!important}';

  /* ------------------------------------------------------------ story engine */
  var root = null, stage = null, slideEl = null, segs = [], idx = 0, slides = [], M = null, userName = '';
  var raf = 0, t0 = 0, elapsed = 0, paused = false;
  var PAL = [['#ffd700', '#ff8a00', '#b8860b'], ['#ff6a3d', '#ffd700', '#7a2e00'], ['#ffe9a8', '#c98a00', '#ff4d6d'], ['#ffb300', '#8a5a00', '#ffd700']];
  var PALP = [['#7c3aed', '#ec4899', '#2563eb'], ['#a78bfa', '#06b6d4', '#7c3aed'], ['#f472b6', '#6366f1', '#a78bfa'], ['#22d3ee', '#7c3aed', '#c084fc']];
  function gold() { return opts.theme === 'gold' || (opts.theme === 'auto' && isVipPage()); }
  function setPal(i) { var p = (gold() ? PAL : PALP)[i % 4]; stage.style.setProperty('--p1', p[0]); stage.style.setProperty('--p2', p[1]); stage.style.setProperty('--p3', p[2]); }
  function applyClasses() {
    root.className = 'mgw ' + (gold() ? 'gold ' : '') + (opts.anim === 'on' ? 'anim' : 'noanim');
  }
  function dur() { return 6800 * ({ slow: 1.5, normal: 1, fast: 0.7 }[opts.speed] || 1); }
  function countUp(el, to, fmt) {
    fmt = fmt || function (v) { return String(Math.round(v)); };
    if (opts.anim !== 'on' || to === 0) { el.textContent = fmt(to); return; }
    var s = NOW(), d = 1000; el.textContent = fmt(0);
    requestAnimationFrame(function step() { var p = Math.min(1, (NOW() - s) / d), e = 1 - Math.pow(1 - p, 3); el.textContent = fmt(to * e); if (p < 1) requestAnimationFrame(step); else el.textContent = fmt(to); });
  }
  function bigNum(to, fmt) { var e = h('div', 'mgw-big z44'); countUp(e, to, fmt); return e; }
  function card(kids) { return h('div', 'mgw-tilt', null, kids); }

  function build() {
    M = merge(opts.src); var vip = isVipPage(); var nm = userName;
    var top = topOf(M.tools), combo = topOf(M.combos), arch = archetype(M);
    var days = Object.keys(M.days).length, pw = peakWindow(M);
    var out = [];
    // 1 — vault opening
    out.push(function () {
      var rings = h('div', 'mgw-rings', null, [h('s'), h('s'), h('s'), logo()]);
      return [rings, h('div', 'mgw-kick', 'MGP WRAPPED'), h('h2', 'mgw-h', 'Buckle up, ' + nm), h('p', 'mgw-p', 'Everything here comes only from this browser\u2019s local cache. Nothing is uploaded, and the creator can\u2019t see it.'), h('div', 'mgw-hint', 'Tap or swipe up for more')];
    });
    // 2 — files
    out.push(function () {
      var n = M.files, tag = n === 0 ? 'Your story starts with your first file' : n < 10 ? 'Just getting started' : n < 50 ? 'Nice' : n < 200 ? 'That\u2019s a lot' : 'Power user';
      return [h('div', 'mgw-kick', tag), card([h('div', 'mgw-h z20', 'You processed'), bigNum(n), h('div', 'mgw-h z20', n === 1 ? 'file' : 'files')]), h('div', 'mgw-small', 'Counted from this browser\u2019s cache' + (M.files ? ' since ' + fmtDate(M.first) : '') + '.')];
    });
    // 3 — data
    out.push(function () {
      var ph = Math.round(M.bytes / 3e6);
      return [h('div', 'mgw-kick', 'Data handled locally'), card([bigNum(M.bytes, fmtBytes)]), h('p', 'mgw-p', M.bytes ? 'Roughly ' + ph + ' phone photo' + (ph === 1 ? '' : 's') + ' worth of output \u2014 and none of it left your device.' : 'Convert something and watch this fill up. It all stays on your device.')];
    });
    // 4 — top tool
    out.push(function () {
      if (!top.key) return [h('div', 'mgw-kick', 'Most-used tool'), h('h2', 'mgw-h', 'No favourite yet'), h('p', 'mgw-p', 'Use a few tools and your #1 shows up here.')];
      var pc = Math.round(top.n / top.total * 100);
      return [h('div', 'mgw-kick', 'Your #1 tool'), card([h('div', 'mgw-mid z40', top.key), h('div', 'mgw-p z20', pc + '% of your ' + top.total + ' recorded run' + (top.total === 1 ? '' : 's'))]), h('div', 'mgw-small', top.n + ' run' + (top.n === 1 ? '' : 's') + ' with this tool.')];
    });
    // 5 — combo
    out.push(function () {
      if (!combo.key) return [h('div', 'mgw-kick', 'Signature combo'), h('h2', 'mgw-h', 'Still deciding'), h('p', 'mgw-p', 'Convert a few files and your go-to input \u2192 output pair appears here.')];
      return [h('div', 'mgw-kick', 'Your signature combo'), card([h('div', 'mgw-badge z44', combo.key)]), h('p', 'mgw-p', 'You ran it ' + combo.n + ' time' + (combo.n === 1 ? '' : 's') + '.')];
    });
    // 6 — heaviest
    out.push(function () {
      return [h('div', 'mgw-kick', 'Heaviest single file'), card([bigNum(M.maxBytes, fmtBytes)]), h('p', 'mgw-p', 'Only this size number is stored in cache \u2014 never the file itself.')];
    });
    // 7 — batch + speed
    out.push(function () {
      var sp = M.fastestMs ? (M.fastestMs / 1000).toFixed(M.fastestMs < 10000 ? 1 : 0) + ' s' : '\u2014';
      return [h('div', 'mgw-kick', 'Peak batch & speed record'), card([h('div', 'mgw-row z44', null, [h('div', 'mgw-stat', null, [h('b', null, String(M.maxBatch)), h('span', null, 'biggest batch')]), h('div', 'mgw-stat', null, [h('b', null, sp), h('span', null, 'fastest run')])])]), h('div', 'mgw-small', M.bestMBps ? 'Best throughput about ' + M.bestMBps + ' MB/s (button press to download).' : 'Speed is measured on your device, from button press to download.')];
    });
    // 8 — days + time
    out.push(function () {
      return [h('div', 'mgw-kick', 'Active days & peak time'), card([bigNum(days), h('div', 'mgw-h z20', days === 1 ? 'active day' : 'active days'), pw ? h('div', 'mgw-badge z40', pw) : null]), h('p', 'mgw-p', pw ? 'Most of your activity happens in the ' + pw.toLowerCase() + '.' : 'Convert something to reveal your peak time.')];
    });
    // 9 — privacy shield
    out.push(function () {
      var sh = D.createElementNS('http://www.w3.org/2000/svg', 'svg'); sh.setAttribute('viewBox', '0 0 100 112'); sh.setAttribute('class', 'mgw-shield z48');
      sh.innerHTML = '<path d="M50 4 92 20v34c0 27-18 44-42 54C26 98 8 81 8 54V20z" fill="none" stroke="currentColor" stroke-width="5" stroke-linejoin="round"/><path d="M32 56l13 13 25-27" fill="none" stroke="currentColor" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>';
      return [h('div', 'mgw-kick', 'Zero-upload privacy shield'), card([sh, h('div', 'mgw-mid z40', '0 MB uploaded')]), h('p', 'mgw-p', 'All processing stayed in your browser. This Wrapped is built locally, so the website owner can\u2019t view anyone\u2019s.')];
    });
    // 10 — archetype flip
    out.push(function () {
      var f = h('div', 'mgw-flip', null, [h('div', 'mgw-fin', null, [
        h('div', 'mgw-face', null, [h('div', 'mgw-kick', 'Your workflow archetype'), h('div', 'mgw-mid', '?'), h('div', 'mgw-hint', 'Tap to flip')]),
        h('div', 'mgw-face bk', null, [h('div', 'mgw-mid', arch.n), h('p', 'mgw-p', arch.why)])])]);
      f.tabIndex = 0; f.setAttribute('role', 'button'); f.setAttribute('aria-label', 'Flip card to reveal your archetype');
      var go = function () { f.classList.toggle('on'); paused = f.classList.contains('on'); }; f.onclick = go; f.onkeydown = function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } };
      return [h('h2', 'mgw-h', 'Which one are you?'), f];
    });
    // 11 — instant ready
    out.push(function () {
      var inst = W.matchMedia && (matchMedia('(display-mode: standalone)').matches || navigator.standalone === true);
      return [h('div', 'mgw-kick', 'Instant-ready, zero queue'), card([h('div', 'mgw-big z44', '0 s'), h('div', 'mgw-h z20', 'waiting in line')]), h('p', 'mgw-p', 'No upload queue, no server wait \u2014 tools run right here. ' + M.sessions + ' session' + (M.sessions === 1 ? '' : 's') + ' logged. ' + (inst ? 'You\u2019re running the installed app.' : 'Install the app for even faster launches.'))];
    });
    if (vip) {
      // 12 — VIP status
      out.push(function () {
        return [h('div', 'mgw-kick', 'VIP member'), card([h('div', 'mgw-badge z46', '\u2726 VIP'), h('div', 'mgw-p z20', 'Verified on this device')]), h('p', 'mgw-p', 'Your VIP status and perks are saved in local cache \u2014 not on a server.')];
      });
      // 13 — VIP highlights
      out.push(function () {
        var v = merge('vip').files;
        return [h('div', 'mgw-kick', 'VIP workflow highlights'), card([h('div', 'mgw-row z44', null, [h('div', 'mgw-stat', null, [h('b', null, '\u221e'), h('span', null, 'batch limit')]), h('div', 'mgw-stat', null, [h('b', null, '4K'), h('span', null, 'max resolution')]), h('div', 'mgw-stat', null, [h('b', null, '0'), h('span', null, 'watermarks')]), h('div', 'mgw-stat', null, [h('b', null, String(v)), h('span', null, 'VIP files')])])]), h('div', 'mgw-small', 'Tracked locally in browser cache.')];
      });
    }
    // 14 — milestone
    out.push(function () {
      var nx = nextMilestone(M.files), left = nx - M.files;
      return [h('div', 'mgw-kick', 'Next milestone'), card([h('div', 'mgw-p z20', 'Baseline: ' + M.files + ' files \u00b7 ' + fmtBytes(M.bytes)), h('div', 'mgw-big z44', String(nx)), h('div', 'mgw-p z20', left + ' more file' + (left === 1 ? '' : 's') + ' to go')]), h('div', 'mgw-small', 'Progress keeps saving in this browser\u2019s cache.')];
    });
    // 15 — summary
    out.push(function () {
      var sum = card([h('div', 'mgw-kick z24', 'MGP WRAPPED' + (vip ? ' \u00b7 VIP' : '')), h('div', 'mgw-mid z40', nm), h('div', 'mgw-row z24', null, [h('div', 'mgw-stat', null, [h('b', null, String(M.files)), h('span', null, 'files')]), h('div', 'mgw-stat', null, [h('b', null, fmtBytes(M.bytes)), h('span', null, 'data')])]), h('div', 'mgw-p z24', (top.key ? top.key + ' \u00b7 ' : '') + arch.n), h('div', 'mgw-small z24', '0 MB uploaded \u00b7 100% local')]);
      var b1 = h('button', 'mgw-btn', 'Save as PNG'); b1.onclick = function () { exportPng(arch, top, vip); };
      var b2 = h('button', 'mgw-btn ghost', 'Options'); b2.onclick = function () { showOptions(true); };
      var b3 = h('button', 'mgw-btn ghost', 'Replay'); b3.onclick = function () { go(0); };
      return [h('h2', 'mgw-h', 'That\u2019s your year in MGP'), sum, h('div', 'mgw-row', null, [b1, b2, b3])];
    });
    return out;
  }

  function renderProg() {
    var p = stage.querySelector('.mgw-prog'); p.textContent = ''; segs = [];
    for (var i = 0; i < slides.length; i++) { var s = h('div', 'mgw-seg', null, [h('i')]); p.appendChild(s); segs.push(s.firstChild); }
  }
  function go(i) {
    if (i < 0) i = 0; if (i >= slides.length) { i = slides.length - 1; }
    idx = i; paused = false; elapsed = 0; t0 = 0; cancelAnimationFrame(raf);
    stage.querySelectorAll('.mgw-slide').forEach(function (e) { e.remove(); });
    slideEl = h('div', 'mgw-slide'); slides[i]().forEach(function (k) { if (k) slideEl.appendChild(k); });
    stage.insertBefore(slideEl, stage.querySelector('.mgw-prog')); setPal(i);
    segs.forEach(function (s, j) { s.style.width = (j < i || (opts.auto !== 'on' && j === i) ? 100 : 0) + '%'; });
    if (opts.auto === 'on' && i < slides.length - 1) raf = requestAnimationFrame(tick);
  }
  function tick(ts) {
    if (!t0) t0 = ts; if (!paused && !D.hidden) elapsed += ts - t0; t0 = ts;
    var d = dur(); segs[idx].style.width = Math.min(100, elapsed / d * 100) + '%';
    if (elapsed >= d) { go(idx + 1); } else raf = requestAnimationFrame(tick);
  }
  function next() { if (idx < slides.length - 1) go(idx + 1); }
  function prev() { go(idx - 1); }

  /* ------------------------------------------------------------ gate (name) + options */
  function clearStage() { stage.querySelectorAll('.mgw-slide').forEach(function (e) { e.remove(); }); cancelAnimationFrame(raf); }
  function seg2(label, key, vals) {
    var wrap = h('div', null, null, [h('label', null, label)]); var row = h('div', 'mgw-seg2');
    vals.forEach(function (v) {
      var b = h('button', null, v[1]); b.type = 'button'; b.setAttribute('aria-pressed', String(opts[key] === v[0]));
      b.onclick = function () { opts[key] = v[0]; saveOpts(); applyClasses(); [].forEach.call(row.children, function (c, ci) { c.setAttribute('aria-pressed', String(vals[ci][0] === opts[key])); }); if (key === 'theme') setPal(idx); };
      row.appendChild(b);
    });
    wrap.appendChild(row); return wrap;
  }
  function showOptions(inStory) {
    paused = true; cancelAnimationFrame(raf);
    var prevSlide = slideEl; var ov = h('div', 'mgw-slide'); ov.style.zIndex = 6; ov.style.background = 'rgba(5,3,10,.94)';
    var reset = h('button', 'mgw-btn ghost', 'Reset my Wrapped data'); var armed = false;
    reset.onclick = function () {
      if (!armed) { armed = true; reset.textContent = 'Tap again to erase'; return; }
      S.main = blank(); S.vip = blank(); ['mgw_main', 'mgw_vip'].forEach(function (k) { lsDel(k); idbPut(k, JSON.stringify(blank())); }); reset.textContent = 'Erased \u2713';
    };
    var chName = h('button', 'mgw-btn ghost', 'Change name'); chName.onclick = function () { ov.remove(); showGate(true); };
    var done = h('button', 'mgw-btn', 'Done'); done.onclick = function () { ov.remove(); if (inStory) { M = merge(opts.src); go(idx); } else showGate(); };
    ov.appendChild(h('h2', 'mgw-h', 'Options'));
    ov.appendChild(h('div', 'mgw-opt', null, [
      seg2('Animation', 'anim', [['on', 'Animated'], ['off', 'No animation']]),
      seg2('Auto-play slides', 'auto', [['on', 'On'], ['off', 'Off (tap)']]),
      seg2('Speed', 'speed', [['slow', 'Slow'], ['normal', 'Normal'], ['fast', 'Fast']]),
      seg2('Data from', 'src', [['all', 'Main + VIP'], ['main', 'Main only'], ['vip', 'VIP only']]),
      seg2('Colours', 'theme', [['auto', 'Match site'], ['gold', 'Gold'], ['purple', 'Purple']])]));
    ov.appendChild(h('div', 'mgw-row', null, [chName, reset, done]));
    stage.insertBefore(ov, stage.querySelector('.mgw-prog'));
  }
  function showGate(forceAsk) {
    clearStage(); setPal(0);
    var saved = forceAsk ? '' : getName(); var sl = h('div', 'mgw-slide');
    var inp = h('input', 'mgw-in'); inp.type = 'text'; inp.maxLength = 32; inp.placeholder = 'Name or username'; inp.value = saved; inp.autocomplete = 'off'; inp.spellcheck = false; inp.setAttribute('aria-label', 'Your name or username');
    var msg = h('div', 'mgw-small', 'Anything works \u2014 @name, my_name, name123, even a made-up one.');
    var go1 = h('button', 'mgw-btn', 'Start my Wrapped');
    var op = h('button', 'mgw-btn ghost', 'Options'); op.onclick = function () { sl.remove(); showOptions(false); };
    var no = h('button', 'mgw-btn ghost', 'Not now');
    function start() {
      var n = cleanName(inp.value);
      if (!n) { msg.textContent = 'MGP Wrapped needs a name or username to start.'; msg.style.color = 'var(--mgw-b)'; inp.focus(); return; }
      userName = n; setName(n); begin();
    }
    go1.onclick = start; inp.onkeydown = function (e) { if (e.key === 'Enter') start(); };
    no.onclick = function () {
      clearStage(); var s2 = h('div', 'mgw-slide'); s2.appendChild(h('div', 'mgw-rings', null, [h('s'), h('s'), h('s'), logo()]));
      s2.appendChild(h('h2', 'mgw-h', 'MGP Wrapped won\u2019t start')); s2.appendChild(h('p', 'mgw-p', 'It needs a name or username \u2014 any one will do, even a fake one. It stays on this device.'));
      var back = h('button', 'mgw-btn', 'Go back'); back.onclick = function () { s2.remove(); showGate(); }; var cl = h('button', 'mgw-btn ghost', 'Close'); cl.onclick = closeStory;
      s2.appendChild(h('div', 'mgw-row', null, [back, cl])); stage.insertBefore(s2, stage.querySelector('.mgw-prog'));
    };
    sl.appendChild(h('div', 'mgw-rings', null, [h('s'), h('s'), h('s'), logo()]));
    sl.appendChild(h('div', 'mgw-kick', 'MGP WRAPPED'));
    sl.appendChild(h('h2', 'mgw-h', saved && !forceAsk ? 'Welcome back' : 'What should we call you?'));
    sl.appendChild(inp); sl.appendChild(msg); sl.appendChild(h('div', 'mgw-row', null, [go1, op, no]));
    stage.insertBefore(sl, stage.querySelector('.mgw-prog'));
    setTimeout(function () { try { inp.focus(); } catch (e) {} }, 60);
  }
  function begin() { M = merge(opts.src); slides = build(); renderProg(); go(0); }

  /* ------------------------------------------------------------ PNG export */
  function exportPng(arch, top, vip) {
    var c = D.createElement('canvas'); c.width = 1080; c.height = 1920; var x = c.getContext('2d');
    var g = gold(), A = g ? '#ffd700' : '#a78bfa', B = g ? '#ffe566' : '#c4b5fd', B1 = g ? '#1a0f00' : '#1a1033', B2 = g ? '#05030a' : '#05070f';
    var bg = x.createRadialGradient(540, 0, 0, 540, 0, 1900); bg.addColorStop(0, B1); bg.addColorStop(1, B2); x.fillStyle = bg; x.fillRect(0, 0, 1080, 1920);
    var bl = x.createRadialGradient(900, 1500, 0, 900, 1500, 700); bl.addColorStop(0, A + '66'); bl.addColorStop(1, 'transparent'); x.fillStyle = bl; x.fillRect(0, 0, 1080, 1920);
    x.save(); x.translate(440, 150); x.scale(1.0, 1.0); x.fillStyle = A; x.fill(new Path2D(STAR)); x.restore();
    x.textAlign = 'center'; var F = 'Inter, system-ui, sans-serif';
    x.fillStyle = B; x.font = '800 40px ' + F; x.fillText('M G P   W R A P P E D', 540, 440);
    x.fillStyle = '#fff'; x.font = '900 96px ' + F; x.fillText(userName.length > 18 ? userName.slice(0, 17) + '\u2026' : userName, 540, 600);
    var rows = [[String(M.files), 'files processed'], [fmtBytes(M.bytes), 'data handled locally'], [top.key || '\u2014', 'most-used tool'], [arch.n, 'workflow archetype']];
    rows.forEach(function (r, i) { var y = 780 + i * 220; x.fillStyle = A; x.font = '900 100px ' + F; x.fillText(r[0], 540, y); x.fillStyle = 'rgba(255,255,255,.65)'; x.font = '600 38px ' + F; x.fillText(r[1], 540, y + 60); });
    x.fillStyle = 'rgba(255,255,255,.6)'; x.font = '600 34px ' + F; x.fillText('0 MB uploaded \u00b7 100% local \u00b7 built from browser cache', 540, 1720);
    if (vip) { x.fillStyle = A; x.beginPath(); x.roundRect ? x.roundRect(440, 1770, 200, 70, 35) : x.rect(440, 1770, 200, 70); x.fill(); x.fillStyle = '#1a0f00'; x.font = '900 36px ' + F; x.fillText('\u2726 VIP', 540, 1819); }
    W.__mgwIgnore = true;
    c.toBlob(function (b) {
      if (!b) { W.__mgwIgnore = false; return; }
      var u = _cou.call(URL, b), a = D.createElement('a'); a.href = u; a.download = 'mgp-wrapped.png'; D.body.appendChild(a); _ac.call(a); a.remove();
      setTimeout(function () { URL.revokeObjectURL(u); W.__mgwIgnore = false; }, 1500);
    }, 'image/png');
  }

  /* ------------------------------------------------------------ open / close */
  var drag = null, keyH = null;
  function openStory() {
    if (root) return;
    if (!isOpen()) { closedNotice(); return; }
    loadOpts(); var st = D.createElement('style'); st.id = 'mgwStyle'; st.textContent = CSS; if (!D.getElementById('mgwStyle')) D.head.appendChild(st);
    root = h('div'); root.id = 'mgwRoot'; root.setAttribute('role', 'dialog'); root.setAttribute('aria-modal', 'true'); root.setAttribute('aria-label', 'MGP Wrapped');
    stage = h('div', 'mgw-stage'); stage.appendChild(h('div', 'mgw-bg', null, [h('div', 'mgw-blob b1'), h('div', 'mgw-blob b2'), h('div', 'mgw-blob b3')]));
    var top = h('div', 'mgw-top', null, [logo(), h('b', null, 'MGP WRAPPED')]);
    var mute = h('button', 'mgw-ib', '\u2699'); mute.setAttribute('aria-label', 'Options'); mute.onclick = function (e) { e.stopPropagation(); if (stage.querySelector('.mgw-in') || !slides.length) { var g = stage.querySelector('.mgw-slide'); if (g) g.remove(); showOptions(false); } else showOptions(true); };
    var cl = h('button', 'mgw-ib', '\u2715'); cl.setAttribute('aria-label', 'Close Wrapped'); cl.onclick = function (e) { e.stopPropagation(); closeStory(); };
    mute.style.marginLeft = 'auto'; top.appendChild(mute); top.appendChild(cl); stage.appendChild(top); stage.appendChild(h('div', 'mgw-prog'));
    var nl = h('button', 'mgw-nav l', '\u2039'); nl.setAttribute('aria-label', 'Previous'); nl.onclick = function () { if (slides.length) prev(); };
    var nr = h('button', 'mgw-nav r', '\u203a'); nr.setAttribute('aria-label', 'Next'); nr.onclick = function () { if (slides.length) next(); };
    root.appendChild(stage); root.appendChild(nl); root.appendChild(nr); applyClasses(); D.body.appendChild(root); D.documentElement.style.overflow = 'hidden';
    slides = []; showGate();
    stage.addEventListener('pointerdown', function (e) { if (!slides.length || e.target.closest('button,input,.mgw-flip,select')) { drag = null; return; } drag = { x: e.clientX, y: e.clientY, t: NOW(), held: false }; drag.ht = setTimeout(function () { if (drag) { drag.held = true; paused = true; } }, 260); });
    stage.addEventListener('pointerup', function (e) {
      if (!drag) return; clearTimeout(drag.ht); var dx = e.clientX - drag.x, dy = e.clientY - drag.y, held = drag.held; drag = null;
      if (held) { paused = false; if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return; }
      if (Math.abs(dy) > 50 && Math.abs(dy) > Math.abs(dx)) { dy < 0 ? next() : prev(); }
      else if (Math.abs(dx) > 60) { dx < 0 ? next() : prev(); }
      else if (Math.abs(dx) < 10 && Math.abs(dy) < 10) { var r = stage.getBoundingClientRect(); (e.clientX - r.left) < r.width * 0.3 ? prev() : next(); }
    });
    stage.addEventListener('pointercancel', function () { if (drag) clearTimeout(drag.ht); drag = null; paused = false; });
    stage.addEventListener('pointermove', function (e) {
      if (opts.anim !== 'on' || e.pointerType === 'touch') return; var r = stage.getBoundingClientRect(), px = (e.clientX - r.left) / r.width - .5, py = (e.clientY - r.top) / r.height - .5;
      [].forEach.call(stage.querySelectorAll('.mgw-tilt'), function (t) { t.style.setProperty('--ry', (px * 14).toFixed(1) + 'deg'); t.style.setProperty('--rx', (-py * 14).toFixed(1) + 'deg'); });
    });
    stage.addEventListener('pointerleave', function () { [].forEach.call(stage.querySelectorAll('.mgw-tilt'), function (t) { t.style.setProperty('--rx', '0deg'); t.style.setProperty('--ry', '0deg'); }); });
    keyH = function (e) {
      if (e.target && e.target.tagName === 'INPUT' && e.key !== 'Escape') return;
      if (e.key === 'Escape') closeStory(); else if (!slides.length) return;
      else if (e.key === 'ArrowRight' || e.key === 'ArrowDown' || e.key === 'PageDown' || (e.key === ' ' && e.target.tagName !== 'BUTTON' && !e.target.classList.contains('mgw-flip'))) { e.preventDefault(); next(); }
      else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp' || e.key === 'PageUp') { e.preventDefault(); prev(); }
    };
    D.addEventListener('keydown', keyH);
    D.addEventListener('visibilitychange', onVis);
  }
  function onVis() { if (D.hidden) paused = true; else if (!(stage && stage.querySelector('.mgw-flip.on'))) paused = false; }
  function closeStory() {
    cancelAnimationFrame(raf); if (keyH) D.removeEventListener('keydown', keyH); D.removeEventListener('visibilitychange', onVis);
    if (root) root.remove(); root = stage = slideEl = null; slides = []; D.documentElement.style.overflow = '';
    if (location.hash === '#wrapped') { try { history.replaceState(null, '', location.pathname + location.search); } catch (e) {} }
  }
  function closedNotice() {
    if (!D.getElementById('mgwStyle')) { var st = D.createElement('style'); st.id = 'mgwStyle'; st.textContent = CSS; D.head.appendChild(st); }
    loadOpts(); root = h('div'); root.id = 'mgwRoot'; stage = h('div', 'mgw-stage'); stage.appendChild(h('div', 'mgw-bg', null, [h('div', 'mgw-blob b1'), h('div', 'mgw-blob b2')]));
    var sl = h('div', 'mgw-slide'); sl.appendChild(h('div', 'mgw-rings', null, [h('s'), h('s'), logo()])); var soon = cfgMode() !== 'closed' && NOW() < RELEASE;
    sl.appendChild(h('h2', 'mgw-h', soon ? 'MGP Wrapped opens 1 January' : 'MGP Wrapped is closed')); sl.appendChild(h('p', 'mgw-p', cfg.message || (soon ? 'Your stats are being saved privately in this browser until then. Only you can see them.' : 'This round of Wrapped has ended. Your stats are still safe in this browser.')));
    var b = h('button', 'mgw-btn', 'Close'); b.onclick = closeStory; sl.appendChild(b); stage.appendChild(sl); stage.appendChild(h('div', 'mgw-prog')); root.appendChild(stage); applyClasses(); D.body.appendChild(root);
    var z = h('div', 'mgw-top'); z.appendChild(logo()); stage.appendChild(z);
  }

  /* ------------------------------------------------------------ banner */
  function placeBanner() {
    var old = D.getElementById('mgwBanner'); if (!isOpen()) { if (old) old.remove(); return; }
    if (old) return;
    var vip = isVipPage(), anchor = vip ? D.querySelector('.vip-stats') : (D.getElementById('allToolsGrid') || D.querySelector('.hero-title + .subtitle, .subtitle'));
    if (!anchor || !anchor.parentNode) return;
    if (!D.getElementById('mgwStyle')) { var st = D.createElement('style'); st.id = 'mgwStyle'; st.textContent = CSS; D.head.appendChild(st); }
    var wrap = h('div', 'mgw-bwrap' + (vip ? ' gold' : '')); wrap.id = 'mgwBanner';
    var b = h('button', 'mgw-banner', null, [logo(), h('span', null, 'View your Wrapped'), h('em', null, 'MGP WRAPPED')]); b.type = 'button'; b.onclick = openStory;
    wrap.appendChild(b);
    if (vip) anchor.parentNode.insertBefore(wrap, anchor); else anchor.parentNode.insertBefore(wrap, anchor);
  }

  /* ------------------------------------------------------------ boot */
  loadStores();
  function ready() {
    hookRTU(); loadStores(); S[curKey()].sessions += (sessionStorage.getItem('mgw_sess') ? 0 : 1);
    try { sessionStorage.setItem('mgw_sess', '1'); } catch (e) {}
    touch(false); save(true); syncVipBox(); placeBanner(); setTimeout(placeBanner, 1500); setTimeout(hookRTU, 2000);
    fetchCfg();
    if (location.hash === '#wrapped' || /[?&]wrapped=1/.test(location.search)) openStory();
  }
  idbOpen(function () {
    idbDump(function (o) {
      var changed = false;
      MIRROR.forEach(function (k) { var a = lsGet(k), b = o[k], pick = better(k, a, b); if (pick != null && pick !== a) { lsSet(k, pick); changed = true; } });
      if (changed) {
        loadStores();
        syncVipBox();
      }
      mirrorAll();
    });
    try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch (e) {}
  });
  if (D.readyState === 'loading') D.addEventListener('DOMContentLoaded', ready); else ready();
  W.addEventListener('pagehide', function () { save(true); mirrorAll(); });
  D.addEventListener('visibilitychange', function () { if (D.hidden) { save(true); mirrorAll(); } });

  /* Keeps the VIP stat box (Files Converted) equal to the saved count and writes it back so it survives. */
  function syncVipBox() {
    if (!isVipPage()) return;
    var v = merge('vip').files, el = D.getElementById('vStatConverted'), legacy = legacyVipFiles();
    var top = Math.max(v, legacy, el ? (+el.textContent || 0) : 0);
    if (el) el.textContent = top;
    if (top > legacy) { var o = jparse(lsGet('mgp_vip_stats'), {}); o.converted = top; var str = JSON.stringify(o); lsSet('mgp_vip_stats', str); idbPut('mgp_vip_stats', str); }
    if (W._vStats && typeof W._vStats === 'object') W._vStats.converted = Math.max(W._vStats.converted || 0, top);
  }
  W.MGW = { forget: forget, open: openStory, close: closeStory, sync: function () { syncVipBox(); mirrorAll(); }, stats: function (s) { return merge(s || 'all'); } };
  W.openMGPWrapped = openStory;
})();
