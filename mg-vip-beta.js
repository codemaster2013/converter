/* MediaGrabber VIP — Beta-only batch converter upgrade
   Active ONLY when the VIP Beta switch is on (localStorage mgp_beta_vip === '1').
   With Beta off, the normal converter runs untouched.
   Adds: progress bar, time left, cancel button, and auto-resume if the page
   was closed mid-conversion (files are kept on this device in IndexedDB only). */
(function () {
  'use strict';
  var DB = 'mgp_vip_beta_jobs', STORE = 'kv';

  function beta() { try { return localStorage.getItem('mgp_beta_vip') === '1'; } catch (e) { return false; } }
  function toast(m) { try { if (typeof vToast === 'function') { vToast(m); } } catch (e) {} }

  /* ---------- tiny IndexedDB key/value ---------- */
  function open() {
    return new Promise(function (res, rej) {
      var r = indexedDB.open(DB, 1);
      r.onupgradeneeded = function () { r.result.createObjectStore(STORE); };
      r.onsuccess = function () { res(r.result); };
      r.onerror = function () { rej(r.error); };
    });
  }
  function kv(mode, fn) {
    return open().then(function (db) {
      return new Promise(function (res, rej) {
        var tx = db.transaction(STORE, mode), st = tx.objectStore(STORE), out = fn(st);
        tx.oncomplete = function () { db.close(); res(out && out.result); };
        tx.onerror = tx.onabort = function () { db.close(); rej(tx.error); };
      });
    });
  }
  function put(k, v) { return kv('readwrite', function (s) { return s.put(v, k); }); }
  function get(k) { return kv('readonly', function (s) { return s.get(k); }); }
  function clearJob() { return kv('readwrite', function (s) { s.delete('meta'); s.delete('files'); }).catch(function () {}); }

  /* ---------- overlay ---------- */
  var ov = null;
  function ui() {
    if (ov) { return ov; }
    var d = document.createElement('div');
    d.style.cssText = 'position:fixed;inset:0;z-index:2147483000;background:rgba(5,6,12,.86);display:none;align-items:center;justify-content:center;padding:20px;font-family:system-ui,sans-serif';
    d.innerHTML =
      '<div style="width:100%;max-width:380px;background:#12131c;border:1px solid rgba(255,215,0,.35);border-radius:16px;padding:22px;color:#fff;text-align:center">' +
      '<div style="font-size:12px;letter-spacing:.12em;color:#ffd700;margin-bottom:6px">✦ VIP BETA</div>' +
      '<div id="vbTitle" style="font-size:17px;font-weight:700;margin-bottom:14px">Converting…</div>' +
      '<div style="height:10px;background:#1f2230;border-radius:99px;overflow:hidden"><div id="vbBar" style="height:100%;width:0;background:linear-gradient(90deg,#ffd700,#f59e0b);transition:width .25s"></div></div>' +
      '<div id="vbPct" style="margin-top:8px;font-size:22px;font-weight:800;color:#ffd700">0%</div>' +
      '<div id="vbStat" style="margin-top:4px;font-size:13px;color:#a3a9bd;overflow-wrap:anywhere"></div>' +
      '<div id="vbEta" style="margin-top:4px;font-size:13px;color:#a3a9bd"></div>' +
      '<button id="vbCancel" type="button" style="margin-top:18px;width:100%;min-height:46px;border:1px solid rgba(255,255,255,.18);background:transparent;color:#fff;border-radius:12px;font-size:15px;font-weight:700;cursor:pointer">Cancel</button>' +
      '</div>';
    document.body.appendChild(d);
    ov = d;
    return d;
  }
  function q(id) { return document.getElementById(id); }
  function fmtTime(s) {
    s = Math.max(0, Math.round(s));
    return s < 60 ? s + 's' : Math.floor(s / 60) + 'm ' + (s % 60) + 's';
  }

  /* ---------- the converter (same output as the normal one) ---------- */
  var running = false, cancelled = false;

  function convertOne(f, fmt, qual, ext) {
    return Promise.resolve().then(function () {
      if (/\.(heic|heif)$/i.test(f.name)) {
        return window.MGHEIC ? MGHEIC.toJpeg(f) : heic2any({ blob: f, toType: 'image/jpeg' });
      }
      return f;
    }).then(function (blobIn) {
      var url = URL.createObjectURL(blobIn), img = new Image();
      return new Promise(function (res, rej) { img.onload = res; img.onerror = rej; img.src = url; })
        .then(function () { URL.revokeObjectURL(url); return img; });
    }).then(function (img) {
      var cv = q('_hiddenCv') || document.createElement('canvas');
      cv.width = img.naturalWidth; cv.height = img.naturalHeight;
      var ctx = cv.getContext('2d');
      if (fmt === 'image/jpeg') { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cv.width, cv.height); }
      ctx.drawImage(img, 0, 0);
      return new Promise(function (res) { cv.toBlob(res, fmt, qual); });
    }).then(function (out) {
      var a = document.createElement('a');
      a.href = URL.createObjectURL(out);
      a.download = f.name.replace(/\.[^.]+$/, '') + '_vip.' + ext;
      a.click();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
    });
  }

  function run(job, resumed) {
    if (running) { return Promise.resolve(); }
    running = true; cancelled = false;
    var d = ui(); d.style.display = 'flex';
    q('vbTitle').textContent = resumed ? 'Resuming your conversion' : 'Converting…';
    q('vbCancel').disabled = false; q('vbCancel').textContent = 'Cancel';
    q('vbCancel').onclick = function () { cancelled = true; this.disabled = true; this.textContent = 'Cancelling…'; };

    var total = job.files.length, startDone = job.done, t0 = Date.now(), chain = Promise.resolve();
    function paint(i, name) {
      var pct = Math.round((i / total) * 100), made = i - startDone;
      q('vbBar').style.width = pct + '%'; q('vbPct').textContent = pct + '%';
      q('vbStat').textContent = (i < total ? 'File ' + (i + 1) + ' of ' + total + ': ' + name : 'Finishing…');
      q('vbEta').textContent = made > 0 ? 'About ' + fmtTime(((Date.now() - t0) / made) * (total - i)) + ' left' : 'Estimating time…';
    }
    function step(i) {
      if (i >= total || cancelled) { return Promise.resolve(i); }
      paint(i, job.files[i].name);
      return convertOne(job.files[i], job.fmt, job.qual, job.ext)
        .catch(function () { q('vbStat').textContent = 'Skipped ' + job.files[i].name; })
        .then(function () {
          try { if (typeof _incConv === 'function') { _incConv(1); } } catch (e) {}
          job.done = i + 1;
          return put('meta', { fmt: job.fmt, qual: job.qual, ext: job.ext, done: job.done, total: total }).catch(function () {});
        })
        .then(function () { return new Promise(function (r) { setTimeout(r, 200); }); })
        .then(function () { return step(i + 1); });
    }
    return step(job.done).then(function (i) {
      var wasCancelled = cancelled && i < total;
      q('vbBar').style.width = (wasCancelled ? Math.round(i / total * 100) : 100) + '%';
      q('vbPct').textContent = wasCancelled ? Math.round(i / total * 100) + '%' : '100%';
      q('vbTitle').textContent = wasCancelled ? 'Cancelled' : '✦ All done';
      q('vbStat').textContent = wasCancelled ? i + ' of ' + total + ' files were converted.' : total + ' files converted.';
      q('vbEta').textContent = '';
      return clearJob().then(function () {
        return new Promise(function (r) { setTimeout(r, wasCancelled ? 1500 : 1800); });
      });
    }).then(function () {
      d.style.display = 'none'; running = false;
    });
  }

  /* ---------- hook the VIP "Convert" button ---------- */
  var orig = window.vConvertAll;
  window.vConvertAll = function () {
    if (!beta() || typeof orig !== 'function' || !window.indexedDB) { return orig && orig.apply(this, arguments); }
    var files = (window._vImgs || (typeof _vImgs !== 'undefined' ? _vImgs : [])).slice();
    if (!files.length) { toast('⚠ Upload images first'); return; }
    var fmt = q('vImgFmt').value, qual = parseInt(q('vQual').value, 10) / 100;
    var ext = fmt.split('/')[1].replace('jpeg', 'jpg').replace('svg+xml', 'svg');
    var job = { files: files, fmt: fmt, qual: qual, ext: ext, done: 0 };
    /* keep the files on this device so a closed page can pick up where it stopped */
    return put('files', files)
      .then(function () { return put('meta', { fmt: fmt, qual: qual, ext: ext, done: 0, total: files.length }); })
      .catch(function () {})
      .then(function () { return run(job, false); });
  };

  /* ---------- auto-resume after the page was closed ---------- */
  function tryResume() {
    if (!beta() || !window.indexedDB) { return; }
    Promise.all([get('meta'), get('files')]).then(function (r) {
      var m = r[0], files = r[1];
      if (!m || !files || !files.length || m.done >= files.length) { clearJob(); return; }
      toast('↻ Resuming your last conversion…');
      setTimeout(function () {
        if (beta()) { run({ files: files, fmt: m.fmt, qual: m.qual, ext: m.ext, done: m.done }, true); }
      }, 1200);
    }).catch(function () {});
  }
  if (document.readyState === 'loading') { document.addEventListener('DOMContentLoaded', tryResume); } else { tryResume(); }
})();
