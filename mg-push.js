/* ============================================================================
   MediaGrabber Pro – "Send updates" (optional push notifications).
   • Settings → Send updates. OFF by default. Nothing is asked on page load.
   • Turning it ON asks the browser for notification permission ONE time. If the browser has blocked it,
     a short how-to explains how to allow it from the browser, then "Try again".
   • ON stores one anonymous notification address (no name, no files, no history) so the owner can send news.
     OFF deletes it again.
   Notifications are shown by sw.js. Sending is done only from the private admin page.
   ========================================================================== */
(function (W, D) {
  'use strict';
  if (W.MGPush) return;
  if (/(admin|maintenance)\.html$/i.test(location.pathname)) return;

  var SB_URL = 'https://vbawjzscjjakqlomqqpr.supabase.co';
  var SB_ANON = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InZiYXdqenNjampha3Fsb21xcXByIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTM0MTM3MDAsImV4cCI6MjEwODk4OTcwMH0.I869HC183sDYPcSZQZmMeFcGkOSb0hz54zWCLGAu0Co';
  var VAPID = 'BAvk_YjEU1RgnFels2273FTt8G_zMKa1_FsJGYxk-MhXqHvosUDloOGYw9qLPcA7FiSPMlIlS_4dvMVcbXQf3G0';
  var KEY = 'mg_push_on', SYNC = 'mg_push_sync';

  function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  function lsDel(k) { try { localStorage.removeItem(k); } catch (e) {} }
  function vip() { return !!D.querySelector('.vip-content,.vip-stats'); }
  function isIos() { return /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1); }
  function standalone() { return (W.matchMedia && W.matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true; }
  function supported() { return 'serviceWorker' in navigator && 'PushManager' in W && 'Notification' in W; }

  function b64uToU8(s) {
    var p = '='.repeat((4 - s.length % 4) % 4), b = (s + p).replace(/-/g, '+').replace(/_/g, '/'), raw = atob(b), out = new Uint8Array(raw.length);
    for (var i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i); return out;
  }
  /* XMLHttpRequest on purpose: other scripts on the page replace window.fetch. */
  function rpc(name, body) {
    return new Promise(function (res, rej) {
      var x = new XMLHttpRequest(); x.open('POST', SB_URL + '/rest/v1/rpc/' + name);
      x.setRequestHeader('apikey', SB_ANON); x.setRequestHeader('Authorization', 'Bearer ' + SB_ANON); x.setRequestHeader('Content-Type', 'application/json');
      x.timeout = 15000;
      x.onload = function () { (x.status >= 200 && x.status < 300) ? res() : rej(new Error('server ' + x.status)); };
      x.onerror = x.ontimeout = function () { rej(new Error('network')); };
      x.send(JSON.stringify(body));
    });
  }
  function readyReg() {
    return Promise.race([navigator.serviceWorker.ready, new Promise(function (_, rej) { setTimeout(function () { rej(new Error('sw')); }, 10000); })]);
  }

  /* ---------- core ---------- */
  async function currentSub() { try { var r = await readyReg(); return await r.pushManager.getSubscription(); } catch (e) { return null; } }

  async function enable() {
    if (!supported()) return { ok: false, why: 'unsupported' };
    var perm = Notification.permission;
    if (perm === 'denied') return { ok: false, why: 'denied' };
    if (perm === 'default') perm = await Notification.requestPermission();        // the one and only prompt
    if (perm !== 'granted') return { ok: false, why: perm === 'denied' ? 'denied' : 'dismissed' };
    var reg; try { reg = await readyReg(); } catch (e) { return { ok: false, why: 'sw' }; }
    var sub = await reg.pushManager.getSubscription(), opts = { userVisibleOnly: true, applicationServerKey: b64uToU8(VAPID) };
    try { if (!sub) sub = await reg.pushManager.subscribe(opts); }
    catch (e) {
      try { var old = await reg.pushManager.getSubscription(); if (old) await old.unsubscribe(); sub = await reg.pushManager.subscribe(opts); }
      catch (e2) { return { ok: false, why: 'subscribe' }; }
    }
    var j = sub.toJSON();
    try { await rpc('push_subscribe', { p_endpoint: j.endpoint, p_p256dh: j.keys.p256dh, p_auth: j.keys.auth }); }
    catch (e) { return { ok: false, why: 'server' }; }
    lsSet(KEY, '1'); lsSet(SYNC, String(Date.now()));
    return { ok: true };
  }
  async function disable() {
    var sub = await currentSub(), endpoint = sub && sub.endpoint;
    lsDel(KEY); lsDel(SYNC);
    if (sub) { try { await sub.unsubscribe(); } catch (e) {} }
    if (endpoint) { try { await rpc('push_unsubscribe', { p_endpoint: endpoint }); } catch (e) {} }
    return { ok: true };
  }
  /* keep the server copy fresh (at most once a week) and notice if the browser permission was withdrawn */
  async function health() {
    if (lsGet(KEY) !== '1') return;
    if (!supported() || Notification.permission !== 'granted') { lsDel(KEY); return; }
    var sub = await currentSub();
    if (!sub) { lsDel(KEY); return; }
    if (Date.now() - (+lsGet(SYNC) || 0) > 7 * 86400000) {
      var j = sub.toJSON(); try { await rpc('push_subscribe', { p_endpoint: j.endpoint, p_p256dh: j.keys.p256dh, p_auth: j.keys.auth }); lsSet(SYNC, String(Date.now())); } catch (e) {}
    }
  }

  /* ---------- dialogs ---------- */
  function dialog(title, msg, buttons) {
    var old = D.getElementById('mgPushDlg'); if (old) old.remove();
    var A = vip() ? '#ffd700' : '#7c3aed', AT = vip() ? '#1a0f00' : '#fff';
    var o = D.createElement('div'); o.id = 'mgPushDlg'; o.setAttribute('role', 'alertdialog'); o.setAttribute('aria-modal', 'true');
    o.style.cssText = 'position:fixed;inset:0;z-index:2147483170;display:flex;align-items:center;justify-content:center;padding:20px;background:rgba(0,0,0,.62);font-family:Inter,system-ui,sans-serif';
    var c = D.createElement('div'); c.style.cssText = 'max-width:400px;width:100%;max-height:90vh;overflow:auto;background:#0f0f17;color:#fff;border:1px solid ' + A + ';border-radius:20px;padding:22px;box-shadow:0 20px 60px rgba(0,0,0,.6)';
    var h = D.createElement('div'); h.style.cssText = 'font-size:18px;font-weight:800;margin-bottom:8px'; h.textContent = title;
    var p = D.createElement('div'); p.style.cssText = 'font-size:14px;line-height:1.6;color:#cbd5e1;white-space:pre-line'; p.textContent = msg;
    c.appendChild(h); c.appendChild(p);
    (buttons || [{ label: 'OK' }]).forEach(function (b, i) {
      var bt = D.createElement('button'); bt.type = 'button'; bt.textContent = b.label;
      bt.style.cssText = 'display:block;width:100%;margin-top:12px;border-radius:999px;padding:13px;font-size:15px;font-weight:700;cursor:pointer;font-family:inherit;' + (i === 0 ? 'border:0;color:' + AT + ';background:' + A : 'border:1px solid rgba(255,255,255,.25);color:#fff;background:transparent');
      bt.onclick = function () { o.remove(); if (b.fn) b.fn(); }; c.appendChild(bt);
    });
    o.onclick = function (e) { if (e.target === o) o.remove(); }; o.appendChild(c); D.body.appendChild(o);
  }
  function helpBlocked() {
    dialog('Notifications are blocked',
      'Your browser is blocking notifications for this site. To allow them:\n\n1. Tap the lock (or \u24D8) icon next to the address bar.\n2. Open Permissions \u2192 Notifications \u2192 Allow.\n3. Come back and tap \u201CI allowed it\u201D.\n\nInstalled app: press and hold the app icon \u2192 App info \u2192 Notifications \u2192 Allow.',
      [{ label: 'I allowed it \u2013 try again', fn: function () { toggle(true); } }, { label: 'Close' }]);
  }
  function helpUnsupported() {
    if (isIos() && !standalone()) dialog('Add the app first', 'On iPhone and iPad, updates work from the installed app.\n\nTap Share \u2192 Add to Home Screen, open MediaGrabber from your Home Screen, then turn this on.');
    else dialog('Not available here', 'This browser does not support notifications. Try the latest Chrome, Edge or Firefox, or install the app.');
  }

  /* ---------- Settings switch ---------- */
  var box = null;
  function paint(msg) {
    if (!box) return;
    var on = lsGet(KEY) === '1', sw = box.querySelector('[role=switch]'), st = box.querySelector('.mgp-st');
    sw.setAttribute('aria-checked', String(on)); sw.setAttribute('data-on', on ? '1' : '0');
    st.textContent = msg || (on ? 'On \u2013 you will get updates.' : (supported() && Notification.permission === 'denied' ? 'Off \u2013 notifications are blocked in your browser.' : 'Off \u2013 no updates will be sent.'));
  }
  async function toggle(forceOn) {
    if (box.__busy) return; box.__busy = true;
    var want = forceOn === true ? true : lsGet(KEY) !== '1';
    try {
      if (want) {
        paint('Turning on\u2026');
        var r = await enable();
        if (r.ok) paint(); else {
          paint();
          if (r.why === 'denied') helpBlocked();
          else if (r.why === 'unsupported') helpUnsupported();
          else if (r.why === 'dismissed') paint('Off \u2013 you did not allow notifications.');
          else dialog('Could not turn on updates', r.why === 'server' ? 'We could not reach the server. Check your connection and try again.' : 'Your browser could not start notifications. Open the installed app or try again in a moment.');
        }
      } else { paint('Turning off\u2026'); await disable(); paint(); }
    } finally { box.__busy = false; }
  }
  function css() {
    if (D.getElementById('mgPushStyle')) return;
    var A = vip() ? '#ffd700' : '#7c3aed', s = D.createElement('style'); s.id = 'mgPushStyle';
    s.textContent = '#mgpushSet{margin:14px 0;padding:14px;border-radius:16px;border:1px solid rgba(127,127,127,.28);background:rgba(127,127,127,.08)}' +
      '#mgpushSet .row{display:flex;align-items:center;justify-content:space-between;gap:14px}#mgpushSet .t{font-size:13px;font-weight:800;letter-spacing:.04em}' +
      '#mgpushSet .d{font-size:12px;opacity:.75;line-height:1.5;margin-top:6px}#mgpushSet .mgp-st{font-size:12px;font-weight:700;margin-top:8px;color:' + A + '}' +
      '#mgpushSet [role=switch]{flex:none;position:relative;width:52px;height:30px;border-radius:999px;border:0;cursor:pointer;background:rgba(127,127,127,.45);transition:background .2s}' +
      '#mgpushSet [role=switch]::after{content:"";position:absolute;top:3px;left:3px;width:24px;height:24px;border-radius:50%;background:#fff;transition:transform .2s}' +
      '#mgpushSet [role=switch][data-on="1"]{background:' + A + '}#mgpushSet [role=switch][data-on="1"]::after{transform:translateX(22px)}' +
      '#mgpushSet [role=switch]:focus-visible{outline:2px solid ' + A + ';outline-offset:3px}@media(prefers-reduced-motion:reduce){#mgpushSet [role=switch],#mgpushSet [role=switch]::after{transition:none}}';
    D.head.appendChild(s);
  }
  function el(tag, cls, txt) { var e = D.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; }
  function inject() {
    var inner = D.getElementById('settingsModalInner'); if (!inner || D.getElementById('mgpushSet')) return;
    css(); box = el('div'); box.id = 'mgpushSet';
    var row = el('div', 'row'), left = el('div'); left.appendChild(el('div', 't', '\uD83D\uDD14  SEND UPDATES'));
    var sw = el('button'); sw.type = 'button'; sw.setAttribute('role', 'switch'); sw.setAttribute('aria-label', 'Send updates'); sw.onclick = function () { toggle(); };
    row.appendChild(left); row.appendChild(sw); box.appendChild(row);
    box.appendChild(el('div', 'd', 'Get news about new tools and features as a notification. Turning this on stores one anonymous notification address (no name, no files, no history) so we can reach you. Turn it off and it is deleted.'));
    box.appendChild(el('div', 'mgp-st'));
    var anchor = D.getElementById('mgdlSet') || (vip() ? inner.querySelector('.theme-cards') : inner.querySelector('.sett-box'));
    if (anchor && anchor.parentNode) anchor.parentNode.insertBefore(box, anchor.nextSibling); else inner.appendChild(box);
    paint();
  }
  function boot() { inject(); health().then(function () { paint(); }, function () {}); }
  if (D.readyState === 'loading') D.addEventListener('DOMContentLoaded', boot); else boot();

  W.MGPush = { enable: enable, disable: disable, supported: supported, on: function () { return lsGet(KEY) === '1'; } };
})(window, document);
