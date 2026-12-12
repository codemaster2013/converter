/* ============================================================================
   MediaGrabber Pro – Photo intake for EVERY tool (main + VIP + tool pages).
   1. HEIC / HEIF photos (Samsung & iPhone) are detected by their real content, not their file name, and turned
      into JPG inside the browser. Phones often hand over a HEIC photo named "1000027991.jpg" – that is handled.
   2. Every picked file is copied into memory the moment it is chosen, so Android can no longer take the file away
      before the tool reads it ("The requested file could not be read ... permission problems").
   3. Files whose name lies about their type (a PNG called .jpg, etc.) get the right name and type.
   4. File pickers that list only JPG/PNG/WebP also offer HEIC / HEIF.
   Everything runs on the device. Nothing is uploaded.
   ========================================================================== */
(function (W, D) {
  'use strict';
  if (W.MGHEIC) return;
  if (/(admin|maintenance)\.html$/i.test(location.pathname)) return;

  var MAX_COPY = 60 * 1024 * 1024;               // bigger files are left alone (videos etc.)
  var HEIC_BRAND = /^(heic|heix|hevc|hevx|heim|heis|hevm|hevs|mif1|msf1)$/;
  var AVIF_BRAND = /^(avif|avis)$/;
  var EXTS = { jpeg: /^(jpe?g|jpe|jfif)$/, png: /^png$/, gif: /^gif$/, webp: /^webp$/, bmp: /^bmp$/, avif: /^avif$/, heic: /^(heic|heif|hif)$/ };
  var NAME_EXT = { jpeg: 'jpg', png: 'png', gif: 'gif', webp: 'webp', bmp: 'bmp', avif: 'avif', heic: 'heic' };
  var MIME = { jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp', bmp: 'image/bmp', avif: 'image/avif', heic: 'image/heic', pdf: 'application/pdf' };
  var madeFromHeic = {};

  function extOf(n) { var m = /\.([a-z0-9]+)$/i.exec(n || ''); return m ? m[1].toLowerCase() : ''; }
  function baseOf(n) { return String(n || 'photo').replace(/\.[^.\/\\]+$/, '') || 'photo'; }
  function ascii(u8, a, b) { var s = ''; for (var i = a; i < b && i < u8.length; i++) s += String.fromCharCode(u8[i]); return s; }

  /* ---------- what is this file REALLY? ---------- */
  function sniff(u8) {
    if (!u8 || u8.length < 12) return 'other';
    if (u8[0] === 0xFF && u8[1] === 0xD8 && u8[2] === 0xFF) return 'jpeg';
    if (u8[0] === 0x89 && u8[1] === 0x50 && u8[2] === 0x4E && u8[3] === 0x47) return 'png';
    if (ascii(u8, 0, 4) === 'GIF8') return 'gif';
    if (ascii(u8, 0, 4) === 'RIFF' && ascii(u8, 8, 12) === 'WEBP') return 'webp';
    if (u8[0] === 0x42 && u8[1] === 0x4D) return 'bmp';
    if (ascii(u8, 0, 4) === '%PDF') return 'pdf';
    if (ascii(u8, 4, 8) === 'ftyp') {
      var size = (u8[0] << 24 | u8[1] << 16 | u8[2] << 8 | u8[3]) >>> 0, end = Math.min(size || 32, 128, u8.length), brands = [ascii(u8, 8, 12)];
      for (var i = 16; i + 4 <= end; i += 4) brands.push(ascii(u8, i, i + 4));
      var av = brands.some(function (b) { return AVIF_BRAND.test(b); }), he = brands.some(function (b) { return HEIC_BRAND.test(b); });
      if (av) return 'avif';
      if (he) return 'heic';
    }
    return 'other';
  }

  /* ---------- reading (with fallbacks) ---------- */
  function readBytes(f) {
    return new Promise(function (resolve, reject) {
      var tryReader = function () {
        try {
          var r = new FileReader(); r.onload = function () { resolve(r.result); }; r.onerror = function () { reject(r.error || new Error('read failed')); }; r.readAsArrayBuffer(f);
        } catch (e) { reject(e); }
      };
      if (f.arrayBuffer) f.arrayBuffer().then(resolve, tryReader); else tryReader();
    });
  }

  /* ---------- HEIC -> JPG ---------- */
  function loadScript(src) {
    return new Promise(function (res, rej) { var s = D.createElement('script'); s.src = src; s.onload = res; s.onerror = function () { rej(new Error('Could not load the HEIC converter. Check your connection once, then try again.')); }; (D.head || D.documentElement).appendChild(s); });
  }
  function canvasBlob(c, type, q) { return new Promise(function (res) { try { c.toBlob(res, type, q); } catch (e) { res(null); } }); }
  /* The HEIC decoder needs eval(), which the site's security policy (rightly) forbids. So it runs inside a tiny
     isolated helper page (heic-decode.html) that has its own policy and no network access. */
  var frame = null, frameReady = null, jobs = {}, jobId = 0;
  W.addEventListener('message', function (e) {
    var d = e.data; if (e.origin !== location.origin || !d) return;
    if (d.type === 'mg-heic-ready' && frame && e.source === frame.contentWindow && frameReady) { frameReady(); frameReady = null; }
    if (d.type === 'mg-heic-done' && jobs[d.id]) { var j = jobs[d.id]; delete jobs[d.id]; clearTimeout(j.t); d.error ? j.rej(new Error(d.error)) : j.res(d.buf); }
  });
  function viaFrame(buf) {
    return new Promise(function (res, rej) {
      function send() {
        var id = ++jobId, t = setTimeout(function () { delete jobs[id]; rej(new Error('HEIC converter timed out')); }, 180000);
        jobs[id] = { res: res, rej: rej, t: t };
        var copy = buf.slice(0); try { frame.contentWindow.postMessage({ type: 'mg-heic', id: id, buf: copy, q: 0.92 }, location.origin, [copy]); } catch (e) { clearTimeout(t); delete jobs[id]; rej(e); }
      }
      if (frame && frame.__ready) return send();
      if (!frame) {
        frame = D.createElement('iframe'); frame.src = 'heic-decode.html'; frame.setAttribute('aria-hidden', 'true'); frame.tabIndex = -1; frame.title = 'HEIC converter';
        frame.style.cssText = 'position:fixed;width:0;height:0;border:0;opacity:0;pointer-events:none;left:-9999px';
        var wait = new Promise(function (r) { frameReady = r; });
        wait.then(function () { frame.__ready = true; });
        frame.onerror = function () { rej(new Error('HEIC converter could not start')); };
        (D.body || D.documentElement).appendChild(frame);
        setTimeout(function () { if (!frame.__ready) { try { frame.remove(); } catch (e) {} frame = null; rej(new Error('HEIC converter could not start. Check your connection once, then try again.')); } }, 30000);
        wait.then(send);
      } else { var iv = setInterval(function () { if (frame && frame.__ready) { clearInterval(iv); send(); } }, 100); setTimeout(function () { clearInterval(iv); }, 30000); }
    });
  }
  async function heicToJpeg(buf) {
    var blob = new Blob([buf], { type: 'image/heic' });
    try {                                                    // 1) the browser's own decoder (Safari, newer Chrome)
      if (W.createImageBitmap) {
        var bm = await createImageBitmap(blob), c = D.createElement('canvas'); c.width = bm.width; c.height = bm.height;
        c.getContext('2d').drawImage(bm, 0, 0); if (bm.close) bm.close();
        var jb = await canvasBlob(c, 'image/jpeg', 0.92); if (jb && jb.type === 'image/jpeg' && jb.size > 1500) return jb;
      }
    } catch (e) {}
    var lastErr = null;
    try {                                                    // 2) built-in libheif decoder, isolated helper page
      var ab = await viaFrame(buf); var out = new Blob([ab], { type: 'image/jpeg' }); if (out.size) return out;
    } catch (e) { lastErr = e; }
    try {                                                    // 3) last resort: direct (works only where eval is allowed)
      if (typeof W.heic2any !== 'function') await loadScript('lib-heic2any.min.js');
      var o = await W.heic2any({ blob: blob, toType: 'image/jpeg', quality: 0.92 });
      if (Array.isArray(o)) o = o[0]; if (o && o.size) return o;
    } catch (e) { lastErr = lastErr || e; }
    throw lastErr || new Error('HEIC conversion failed');
  }

  /* ---------- UI helpers ---------- */
  function vip() { return !!D.querySelector('.vip-content,.vip-stats'); }
  function toast(text) {
    var el = D.getElementById('mgHeicToast');
    if (!text) { if (el) el.remove(); return; }
    if (!el) { el = D.createElement('div'); el.id = 'mgHeicToast'; el.setAttribute('role', 'status'); el.style.cssText = 'position:fixed;left:50%;bottom:calc(env(safe-area-inset-bottom,0px) + 90px);transform:translateX(-50%);z-index:2147483150;max-width:90vw;padding:12px 20px;border-radius:999px;background:#0f0f17;color:#fff;border:1px solid ' + (vip() ? '#ffd700' : '#7c3aed') + ';font:600 14px Inter,system-ui,sans-serif;box-shadow:0 10px 30px rgba(0,0,0,.5);text-align:center'; D.body.appendChild(el); }
    el.textContent = text;
  }
  function dialog(title, msg) {
    var old = D.getElementById('mgHeicDlg'); if (old) old.remove();
    var A = vip() ? '#ffd700' : '#7c3aed', AT = vip() ? '#1a0f00' : '#fff';
    var o = D.createElement('div'); o.id = 'mgHeicDlg'; o.setAttribute('role', 'alertdialog'); o.setAttribute('aria-modal', 'true');
    o.style.cssText = 'position:fixed;inset:0;z-index:2147483160;display:flex;align-items:center;justify-content:center;padding:20px;background:rgba(0,0,0,.62);font-family:Inter,system-ui,sans-serif';
    var c = D.createElement('div'); c.style.cssText = 'max-width:380px;width:100%;background:#0f0f17;color:#fff;border:1px solid ' + A + ';border-radius:20px;padding:22px;box-shadow:0 20px 60px rgba(0,0,0,.6)';
    var h = D.createElement('div'); h.style.cssText = 'font-size:18px;font-weight:800;margin-bottom:8px'; h.textContent = title;
    var p = D.createElement('div'); p.style.cssText = 'font-size:14px;line-height:1.55;color:#cbd5e1;word-break:break-word;white-space:pre-line'; p.textContent = msg;
    var b = D.createElement('button'); b.type = 'button'; b.textContent = 'OK'; b.style.cssText = 'margin-top:16px;width:100%;border:0;border-radius:999px;padding:13px;font-size:15px;font-weight:700;cursor:pointer;color:' + AT + ';background:' + A;
    b.onclick = function () { o.remove(); }; o.onclick = function (e) { if (e.target === o) o.remove(); };
    c.appendChild(h); c.appendChild(p); c.appendChild(b); o.appendChild(c); D.body.appendChild(o); try { b.focus(); } catch (e) {}
  }

  /* ---------- fix ONE file ---------- */
  async function normalizeOne(f, ctx) {
    ctx = ctx || {};
    if (!f || f.size > MAX_COPY) return { file: f };
    var buf;
    try { buf = await readBytes(f); } catch (e) { return { error: 'unreadable', name: f.name }; }
    var u8 = new Uint8Array(buf), kind = sniff(u8), name = f.name || 'file', ext = extOf(name), base = baseOf(name);
    if (kind === 'heic' && ctx.convert) {
      if (ctx.onHeic) ctx.onHeic(name);
      await new Promise(function (r) { setTimeout(r, 40); });
      try {
        var jpg = await heicToJpeg(buf), outName = base + '.jpg';
        madeFromHeic[outName + '|' + jpg.size] = true;
        return { file: new File([jpg], outName, { type: 'image/jpeg', lastModified: f.lastModified || Date.now() }), converted: true, name: name };
      } catch (e) { return { error: 'heic', name: name, detail: e && e.message }; }
    }
    var type = f.type;
    if (kind === 'heic') { if (!EXTS.heic.test(ext)) name = base + '.heic'; type = 'image/heic'; }
    else if (NAME_EXT[kind]) { if (!EXTS[kind].test(ext)) name = base + '.' + NAME_EXT[kind]; type = MIME[kind]; }
    else if (kind === 'pdf') { type = 'application/pdf'; }
    return { file: new File([buf], name, { type: type || '', lastModified: f.lastModified || Date.now() }) };
  }

  /* ---------- fix a list of files ---------- */
  async function normalizeList(files, ctx) {
    var out = [], problems = [], heicTotal = 0, heicDone = 0;
    files = [].slice.call(files);
    var c = { convert: !!ctx.convert, onHeic: function () { heicDone++; toast('Converting HEIC photo' + (files.length > 1 ? ' ' + heicDone + ' of ' + files.length : '') + '\u2026'); } };
    for (var i = 0; i < files.length; i++) {
      var r = await normalizeOne(files[i], c);
      if (r.error) problems.push(r); else if (r.file) { out.push(r.file); if (r.converted) heicTotal++; }
    }
    toast('');
    return { files: out, problems: problems, converted: heicTotal };
  }
  function reportProblems(problems) {
    var un = problems.filter(function (p) { return p.error === 'unreadable'; }), he = problems.filter(function (p) { return p.error === 'heic'; });
    if (he.length) dialog('Could not convert this HEIC photo', '\u201C' + he[0].name + '\u201D looks like a HEIC/HEIF photo, but it could not be converted' + (he.length > 1 ? ' (and ' + (he.length - 1) + ' more)' : '') + '.\n\nTip: on Samsung, open Camera \u2192 Settings \u2192 Advanced picture options and turn off \u201CHigh efficiency pictures\u201D, or share the photo as JPG.');
    else if (un.length) dialog('Your phone closed this file', '\u201C' + un[0].name + '\u201D could not be read any more. Please pick it again (choosing it from Files / My Files instead of Gallery usually works).');
  }

  /* ---------- decide how to treat an input ---------- */
  function ctxFor(input) {
    var acc = (input.getAttribute('accept') || '').toLowerCase(), keep = input.hasAttribute('data-mg-heic-keep') || /^heic/i.test(input.id || '') || /heic/i.test(input.id || '');
    var wantsImages = !acc || /image|\*|\.(jpe?g|png|webp|gif|bmp|heic|heif|avif)/.test(acc);
    return { convert: wantsImages && !keep };
  }

  /* ---------- file inputs ---------- */
  D.addEventListener('change', function (e) {
    var t = e.target;
    if (!t || t.type !== 'file' || e.__mgNorm || !t.files || !t.files.length || t.hasAttribute('data-mg-raw')) return;
    if (typeof DataTransfer === 'undefined') return;
    e.stopImmediatePropagation();
    var list = [].slice.call(t.files);
    normalizeList(list, ctxFor(t)).then(function (res) {
      if (res.problems.length) reportProblems(res.problems);
      if (!res.files.length) { try { t.value = ''; } catch (x) {} return; }
      try { var dt = new DataTransfer(); res.files.forEach(function (f) { dt.items.add(f); }); t.files = dt.files; } catch (x) {}
      var ev = new Event('change', { bubbles: true }); ev.__mgNorm = true; t.dispatchEvent(ev);
    });
  }, true);

  /* ---------- drag & drop ---------- */
  D.addEventListener('drop', function (e) {
    var dtf = e.dataTransfer; if (e.__mgNorm || !dtf || !dtf.files || !dtf.files.length || typeof DataTransfer === 'undefined' || typeof DragEvent === 'undefined') return;
    e.preventDefault(); e.stopImmediatePropagation();
    var target = e.target, x = e.clientX, y = e.clientY;
    normalizeList(dtf.files, { convert: true }).then(function (res) {
      if (res.problems.length) reportProblems(res.problems);
      if (!res.files.length) return;
      try {
        var dt = new DataTransfer(); res.files.forEach(function (f) { dt.items.add(f); });
        var ne = new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt, clientX: x, clientY: y }); ne.__mgNorm = true; target.dispatchEvent(ne);
      } catch (err) {}
    });
  }, true);

  /* ---------- pickers that hide HEIC: add it ---------- */
  function fixAccept(inp) {
    if (!inp || inp.type !== 'file' || inp.__mgAcc) return; inp.__mgAcc = true;
    var a = inp.getAttribute('accept'); if (!a || /heic/i.test(a) || /^\s*(application\/pdf|\.pdf)\s*$/i.test(a)) return;
    if (/image\/\*/.test(a)) return;                      // already allows every image
    if (/image\/|\.(jpe?g|png|webp)/i.test(a)) inp.setAttribute('accept', a + ',.heic,.heif,image/heic,image/heif');
  }
  function scan(root) { [].forEach.call((root.querySelectorAll ? root.querySelectorAll('input[type=file]') : []), fixAccept); if (root.matches && root.matches('input[type=file]')) fixAccept(root); }
  function startObserver() {
    scan(D);
    try { new MutationObserver(function (ms) { ms.forEach(function (m) { [].forEach.call(m.addedNodes, function (n) { if (n.nodeType === 1) scan(n); }); }); }).observe(D.documentElement, { childList: true, subtree: true }); } catch (e) {}
  }
  if (D.readyState === 'loading') D.addEventListener('DOMContentLoaded', startObserver); else startObserver();

  /* ---------- decode any photo to a canvas (used by OCR etc.) ---------- */
  async function toCanvas(file, maxSide) {
    var res = await normalizeList([file], { convert: true });
    if (!res.files.length) {
      var p = res.problems[0] || {}, err = new Error(p.error === 'heic' ? 'This HEIC photo could not be converted. Share it as JPG and try again.' : 'Your phone closed this file. Please pick it again.'); err.mgUser = true; throw err;
    }
    var f = res.files[0], bm = null;
    try { bm = await createImageBitmap(f, { imageOrientation: 'from-image' }); } catch (e1) { try { bm = await createImageBitmap(f); } catch (e2) { bm = null; } }
    if (!bm) {
      bm = await new Promise(function (resolve, reject) {
        var u = URL.createObjectURL(f), im = new Image();
        im.onload = function () { resolve(im); }; im.onerror = function () { URL.revokeObjectURL(u); var er = new Error('This file is not a readable image.'); er.mgUser = true; reject(er); };
        im.src = u;
      });
    }
    var w = bm.width || bm.naturalWidth, h = bm.height || bm.naturalHeight, s = maxSide ? Math.min(1, maxSide / Math.max(w, h)) : 1;
    var c = D.createElement('canvas'); c.width = Math.max(1, Math.round(w * s)); c.height = Math.max(1, Math.round(h * s));
    var cx = c.getContext('2d'); cx.fillStyle = '#fff'; cx.fillRect(0, 0, c.width, c.height); cx.drawImage(bm, 0, 0, c.width, c.height);
    if (bm.close) bm.close();
    return c;
  }

  W.MGHEIC = {
    sniff: function (u8) { return sniff(u8); },
    isHeic: async function (f) { try { return sniff(new Uint8Array(await readBytes(f.slice(0, 64)))) === 'heic'; } catch (e) { return false; } },
    normalize: normalizeList,
    toCanvas: toCanvas,
    toJpeg: async function (f) {
      var r = await normalizeOne(f, { convert: true }); if (r.error) throw new Error(r.error === 'heic' ? 'HEIC conversion failed' : 'File could not be read');
      if (r.file.type === 'image/jpeg') return r.file;
      var c = await toCanvas(r.file), b = await canvasBlob(c, 'image/jpeg', 0.92); if (!b) throw new Error('JPG conversion failed');
      return new File([b], baseOf(f.name) + '.jpg', { type: 'image/jpeg' });
    },
    wasHeic: function (f) { return !!(f && madeFromHeic[f.name + '|' + f.size]); }
  };
})(window, document);
