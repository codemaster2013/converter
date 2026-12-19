/* ===== MAINTENANCE MODE (visitor side) =====
   Reads ONE public on/off switch (+ message and the screen's look) from Supabase and shows the maintenance screen when it is ON.
   The look (wording, colours, fonts, sizes, icon) is chosen in the admin console and stored in the same row.
   Privacy: no cookies, no user id, no analytics, no referrer; nothing about the visitor is sent or stored.
   (Only the last on/off answer + look is kept on the device so the screen can appear instantly.) */
(function () {
  'use strict';
  var C = {
    url: 'https://ummgetbzrudpmtvycysl.supabase.co',
    anonKey: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InVtbWdldGJ6cnVkcG10dnljeXNsIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTcyMTkzMzYsImV4cCI6MjExMjc5NTMzNn0.iDcsOwu0s0Ky9s3Zqn0zue6suEW0o3GDLW9ATNpW_uQ'
  };
  var CACHE_KEY = 'mg_maint', CFG_KEY = 'mg_maint_cfg', ID = 'mg-maint-overlay', POLL_MS = 30000;
  /* ---- screen renderer (shared look: validates every setting, so a bad value can never break the page) ---- */
  var MGV = (function () {
    var FONTS = {
      system: 'system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif',
      arial: 'Arial,Helvetica,sans-serif',
      verdana: 'Verdana,Geneva,sans-serif',
      trebuchet: '"Trebuchet MS",Helvetica,sans-serif',
      georgia: 'Georgia,serif',
      times: '"Times New Roman",Times,serif',
      courier: '"Courier New",Courier,monospace',
      mono: 'ui-monospace,SFMono-Regular,Menlo,Consolas,monospace',
      impact: 'Impact,Haettenschweiler,"Arial Narrow Bold",sans-serif',
      comic: '"Comic Sans MS","Comic Neue",cursive'
    };
    var DEF_MSG = 'MediaGrabber Pro is currently down for maintenance. Check back soon!';
    var WRENCH = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/></svg>';
    var SVG_OK = { svg: 1, g: 1, path: 1, circle: 1, ellipse: 1, rect: 1, line: 1, polyline: 1, polygon: 1, defs: 1, lineargradient: 1, radialgradient: 1, stop: 1, clippath: 1, mask: 1, symbol: 1, use: 1, title: 1, desc: 1, text: 1, tspan: 1 };
    function has(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
    function hex(v, d) { return (typeof v === 'string' && /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(v.trim())) ? v.trim() : d; }
    function num(v, d, lo, hi) { v = parseInt(v, 10); return isNaN(v) ? d : Math.max(lo, Math.min(hi, v)); }
    function txt(v, d, max) { return typeof v === 'string' ? v.slice(0, max) : d; }
    function fnt(v) { return (typeof v === 'string' && has(FONTS, v)) ? v : 'system'; }
    function obj(v) { return (v && typeof v === 'object') ? v : {}; }

    function clean(raw) {
      if (typeof raw === 'string') { try { raw = JSON.parse(raw); } catch (e) { raw = null; } }
      raw = obj(raw);
      var i = obj(raw.icon), t = obj(raw.title), m = obj(raw.message), f = obj(raw.footer);
      return {
        bg: hex(raw.bg, '#080b14'),
        icon: { type: (typeof i.type === 'string' && /^(default|emoji|svg|none)$/.test(i.type)) ? i.type : 'default',
                value: txt(i.value, '', 16), svg: txt(i.svg, '', 20000), size: num(i.size, 76, 24, 200), color: hex(i.color, '#a78bfa') },
        title: { text: txt(t.text, 'Under Maintenance', 120), color: hex(t.color, '#ffffff'), font: fnt(t.font), size: num(t.size, 24, 12, 96) },
        message: { color: hex(m.color, '#7d86a8'), font: fnt(m.font), size: num(m.size, 15, 10, 60) },
        footer: { text: txt(f.text, '\u2014 The MediaGrabber Pro Team', 120), color: hex(f.color, '#7d86a8'), font: fnt(f.font), size: num(f.size, 13, 9, 48) }
      };
    }

    /* pasted SVG code -> safe SVG element (or null). Only drawing shapes are kept: no scripts, no event handlers, no outside links. */
    function cleanSvg(code) {
      try {
        code = String(code).slice(0, 20000).trim();
        if (!/xmlns\s*=/.test(code)) code = code.replace(/<svg/i, '<svg xmlns="http://www.w3.org/2000/svg"');
        var doc = new DOMParser().parseFromString(code, 'image/svg+xml');
        var root = doc.documentElement;
        if (!root || root.localName.toLowerCase() !== 'svg' || doc.getElementsByTagName('parsererror').length) return null;
        (function walk(n) {
          Array.prototype.slice.call(n.children).forEach(function (c) {
            if (!has(SVG_OK, c.localName.toLowerCase())) { n.removeChild(c); return; }
            walk(c);
          });
          Array.prototype.slice.call(n.attributes).forEach(function (a) {
            var nm = a.name.toLowerCase(), v = a.value;
            if (/^on/.test(nm)) n.removeAttribute(a.name);
            else if ((nm === 'href' || nm === 'xlink:href') && v.trim().charAt(0) !== '#') n.removeAttribute(a.name);
            else if (/javascript:|data:|expression\(|@import/i.test(v)) n.removeAttribute(a.name);
            else if (/url\(\s*['"]?\s*[^#'"\s)]/i.test(v)) n.removeAttribute(a.name);
          });
        })(root);
        return root;
      } catch (e) { return null; }
    }
    function prepSvg(root, ic, isDef) {
      var s = document.importNode(root, true);
      var ow = parseFloat(s.getAttribute('width')), oh = parseFloat(s.getAttribute('height'));
      if (!s.getAttribute('viewBox') && ow > 0 && oh > 0) s.setAttribute('viewBox', '0 0 ' + ow + ' ' + oh);
      s.setAttribute('width', ic.size); s.setAttribute('height', ic.size); s.setAttribute('aria-hidden', 'true');
      s.style.color = ic.color; s.style.display = 'block';
      if (isDef) s.style.filter = 'drop-shadow(0 6px 20px rgba(124,58,237,.55))';
      return s;
    }
    function line(text, c, extra) {
      var d = document.createElement('div'); d.textContent = text;
      d.style.cssText = extra + 'color:' + c.color + ';font-family:' + FONTS[c.font] + ';font-size:' + c.size + 'px;overflow-wrap:anywhere;';
      return d;
    }
    function base(fixed) {
      return (fixed ? 'position:fixed;inset:0;z-index:2147483647;padding:32px;overflow:auto;'
                    : 'position:relative;padding:28px 16px;min-height:300px;border-radius:12px;overflow:hidden;border:1px solid #1e1e32;') +
        'display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;color:#fff;box-sizing:border-box';
    }
    function fill(el, msg, cfg) {
      cfg = clean(cfg);
      el.className = 'mm-wrap'; el.style.background = cfg.bg; el.textContent = '';
      var st = document.createElement('style');
      st.textContent = '@keyframes mmPulse{0%,100%{transform:scale(1)}50%{transform:scale(1.08)}}@media (prefers-reduced-motion:reduce){.mm-wrap .mm-i{animation:none!important}}';
      el.appendChild(st);
      var ic = cfg.icon, node = null, r;
      if (ic.type === 'emoji') {
        if (ic.value) { node = document.createElement('div'); node.textContent = ic.value; node.style.cssText = 'font-size:' + ic.size + 'px;line-height:1'; }
      } else if (ic.type === 'svg') {
        r = ic.svg && cleanSvg(ic.svg);
        node = r ? prepSvg(r, ic, false) : prepSvg(cleanSvg(WRENCH), ic, true);
      } else if (ic.type === 'default') { node = prepSvg(cleanSvg(WRENCH), ic, true); }
      if (node) {
        var w = document.createElement('div'); w.className = 'mm-i';
        w.style.cssText = 'margin-bottom:18px;line-height:0;animation:mmPulse 2s ease infinite';
        w.appendChild(node); el.appendChild(w);
      }
      if (cfg.title.text) el.appendChild(line(cfg.title.text, cfg.title, 'font-weight:900;letter-spacing:1px;line-height:1.25;margin-bottom:10px;'));
      el.appendChild(line((msg && String(msg).trim()) || DEF_MSG, cfg.message, 'line-height:1.6;max-width:min(92vw,420px);'));
      if (cfg.footer.text) el.appendChild(line(cfg.footer.text, cfg.footer, 'margin-top:22px;'));
    }
    function sig(msg, cfg) { return JSON.stringify([msg || '', clean(cfg)]); }
    return { clean: clean, fill: fill, base: base, sig: sig, cleanSvg: cleanSvg, FONTS: FONTS };
  })();

  var wanted = false, lastMsg = '', lastCfg = null, painted = '';   // wanted = the switch is ON, so the screen must stay up
  var confirmedOn = false;            // the SERVER told us ON during this visit (not just a remembered value)
  var busy = false, retryMs = 4000;   // one check at a time + gentle back-off when the network hiccups

  function show(msg, cfg) {
    wanted = true; lastMsg = msg; lastCfg = cfg;
    /* The frozen maintenance screen is the single visitor-facing experience.
       Hand off to it instead of painting the legacy overlay, so every page
       that loads pwa.js (app, VIP/checkout, tools) shows the same screen. */
    try {
      var here = String(location.pathname).split('/').pop().toLowerCase();
      if (false) { /* the guard owns the redirect; never redirect from here */
        var dir = location.pathname.slice(0, location.pathname.lastIndexOf('/') + 1) || '/';
        /* no redirect here: the guard owns it (a second redirector caused the loop) */
        return;
      }
    } catch (e) {}
    if (!document.getElementById('mg-maint-css')) {
      var st = document.createElement('style'); st.id = 'mg-maint-css';
      st.textContent = 'html.mg-maint-on body{display:none!important}';   // the page itself is hidden too, so removing the screen can never reveal it
      document.documentElement.appendChild(st);
    }
    document.documentElement.classList.add('mg-maint-on');
    var el = document.getElementById(ID);
    if (!el) {
      el = document.createElement('div'); el.id = ID; el.setAttribute('role', 'alert');
      el.style.cssText = MGV.base(true);
      document.documentElement.appendChild(el);
      document.documentElement.style.overflow = 'hidden';
      painted = '';
    }
    var sg = MGV.sig(msg, cfg);
    if (sg !== painted) { MGV.fill(el, msg, cfg); painted = sg; }   // only redraw when something really changed
  }

  function hide() {
    wanted = false; confirmedOn = false; painted = '';
    document.documentElement.classList.remove('mg-maint-on');
    var el = document.getElementById(ID);
    if (el) el.parentNode.removeChild(el);
    document.documentElement.style.overflow = '';
  }

  function remember(on, msg, cfg) {
    try {
      localStorage.setItem(CACHE_KEY, on ? '1' : '0');
      if (on) localStorage.setItem(CFG_KEY, JSON.stringify({ m: msg || '', c: cfg || null }));
    } catch (e) {}
  }

  function check() {
    if (busy) return; busy = true;
    fetch(C.url + '/rest/v1/site_settings?id=eq.1&select=maintenance,message,config', {
      headers: { apikey: C.anonKey, Authorization: 'Bearer ' + C.anonKey },
      cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer', mode: 'cors'
    })
      .then(function (r) { if (!r.ok) throw 0; return r.json(); })
      .then(function (rows) {
        busy = false; retryMs = 4000;
        var row = rows && rows[0];
        if (!row) return;                                   // empty answer: leave the screen exactly as it is
        if (row.maintenance === true) { remember(true, row.message, row.config); confirmedOn = true; show(row.message, row.config); }
        else if (row.maintenance === false) { remember(false); hide(); }   // ONLY an explicit OFF from the server removes the screen
      })
      .catch(function () {
        busy = false;
        // A failed check never lifts a screen the server has confirmed. Only a screen that came from the remembered
        // value alone is dropped when the device is truly offline (so the installed app still works offline).
        if (navigator.onLine === false && !confirmedOn) { hide(); return; }
        setTimeout(check, retryMs); retryMs = Math.min(retryMs * 2, 60000);
      });
  }

  try {
    new MutationObserver(function () {
      if (wanted && !document.getElementById(ID)) show(lastMsg, lastCfg);
    }).observe(document.documentElement, { childList: true });
  } catch (e) {}

  var was = false; try { was = localStorage.getItem(CACHE_KEY) === '1'; } catch (e) {}
  if (was) {
    var cm = '', cc = null;
    try { var o = JSON.parse(localStorage.getItem(CFG_KEY) || 'null'); if (o) { cm = o.m; cc = o.c; } } catch (e) {}
    show(cm, cc);   // appears instantly, already in your custom look
  }
  check();
  setInterval(function () { if (!document.hidden) check(); }, POLL_MS);
  document.addEventListener('visibilitychange', function () { if (!document.hidden) check(); });
  window.addEventListener('online', check);
  window.addEventListener('focus', check);
  window.addEventListener('pageshow', check);
})();
/* ===== END MAINTENANCE MODE ===== */
/* MediaGrabber Pro – PWA bootstrap
   A) PWA-ONLY (installed app): lighter animations, no zoom/selection/bounce, theme colour, desktop title bar, haptics, notifications.
   B) ALL VISITORS: service worker + update notice, offline bar, smart install button + install count, iOS tip,
      Share-to-app / Open-with / paste / drag-drop file intake, quick menu (recent files, share result, save folder, storage),
      keep-screen-awake, offline feedback queue, deep links, remember last tool, follow phone theme, reduced-motion.        */
(function () {
  'use strict';

  var root = document.documentElement;
  var mm = function (m) { return window.matchMedia && window.matchMedia('(display-mode: ' + m + ')').matches; };
  var standalone = mm('standalone') || mm('fullscreen') || mm('minimal-ui') || mm('window-controls-overlay') || window.navigator.standalone === true;
  var hadController = !!(navigator.serviceWorker && navigator.serviceWorker.controller);
  var DB = 'convertor-11437-default-rtdb.firebaseio.com';
  var SECTIONS = ['converter', 'pdf', 'pdfmerge', 'texttopdf', 'ocr', 'unlocker', 'heic2jpg', 'qrcode', 'compress', 'photoprep', 'scanner', 'pagetools', 'signpdf', 'exif', 'qrscan'];
  var BUILD = '20';
  window.MG_BUILD = BUILD;
  var FONT = 'font:600 14px Poppins,Inter,system-ui,sans-serif;';
  /* quick-menu colours: purple on the main site, gold on the VIP site */
  var VIPUI = /index(?:%20|\s)\(3\)\.html/i.test(window.location.pathname);
  var ACC = VIPUI ? '#ffd700' : '#a855f7';
  var GRAD = VIPUI ? 'linear-gradient(135deg,#ffd700,#f59e0b)' : 'linear-gradient(135deg,#a855f7,#6366f1)';
  var BTNTXT = VIPUI ? '#1a0f00' : '#fff';

  function onReady(fn) { if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', fn); else fn(); }
  function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  function hasTools() { return !!document.getElementById('imgInput'); }
  function hasDrop() { return hasTools() || !!document.getElementById('vImgIn'); }   // paste / drag-and-drop also work on the VIP page
  var isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  var isVipPage = /index(?:%20|\s)\(3\)\.html/i.test(window.location.pathname);   // the VIP version; the main page is index.html
  function platformName() { return /android/i.test(navigator.userAgent) ? 'android' : (isIOS ? 'ios' : 'desktop'); }

  /* ---------------- text (English / Hindi / Gujarati) ---------------- */
  var EN = { update: '🔄 New version ready', refresh: 'Update', updateNow: 'Update', offlineOk: 'Works offline', offlineOnce: 'Needs internet once', offlineOnceLong: 'Needs internet the first time you use it, then works offline', updateAvail: 'Update available', fetching: 'Fetching files to update…', installing: 'Installing update…', installApp: 'Install app', vipOnlyTitle: 'Install from the VIP version', vipOnlyBody: "You can't install the app from the main version. Go to the VIP version to install the app. VIP is free.", goVip: 'Go to VIP', disclaimerLead: 'Before downloading, read this disclaimer:', disclaimerNote: 'We are not responsible for any consequences if you download or install the app without reading this disclaimer.', continueDownload: 'Continue to Download', cancelDownload: 'Cancel', clearRecent: 'Clear recent files', installHow: 'Open your browser menu and choose “Install app” or “Add to Home screen”.', updating: 'Updating…',
    offlineNow: 'You are offline',
    offline: "📡 You're offline — converters still work. Feedback & VIP need internet.", online: '✓ Back online',
    install: '⬇ Install App', iosTip: '📲 Install MG Pro: tap the Share button, then "Add to Home Screen".', gotIt: 'Got it',
    filesReceived: 'file(s) received', chooseTool: 'What would you like to do?', unsupported: 'Videos and other file types are not supported here. Please share an image, a PDF, a Word or PowerPoint file, or a text file.',
    cancel: 'Cancel', menu: 'Quick menu', paste: '📋 Paste image', recent: '🕘 Recent files', noRecent: 'Nothing yet — finished files will appear here.',
    shareLast: '📤 Share last result', saveFolder: '📁 Save folder', folderNone: 'Choose a folder to save results into (desktop)',
    folderUse: 'Saving to: ', folderOff: 'Use normal downloads', folderAllow: 'Allow folder access', storage: '💾 Storage', storageUsing: 'Using',
    offlineReady: 'Offline ready ✓', offlineNot: 'Not cached yet — open the site once while online', clearCache: 'Clear cache', cleared: 'Cache cleared',
    shareBtn: 'Share', saved: 'saved', pasteNone: 'No image found on the clipboard.', dropHint: 'Drop files to open them', close: 'Close',
    savedToFolder: 'Saved to your folder', batchOn: '📦 Batch mode: collect results into one ZIP', batchOff: '📦 Batch mode is ON — tap to turn off', batchBar: 'file(s) in your ZIP', batchGet: 'Download ZIP', batchClear: 'Clear',
    a11y: '♿ Accessibility', textSize: 'Text size', hc: 'High contrast', shortcuts: '⌨ Keyboard shortcuts', privacy: '🔒 Privacy',
    rateQ: '⭐ Enjoying MG Pro? Tell us in 20 seconds.', rate: 'Rate us', later: 'Later', fav: '★ Favourites', build: 'Build', queued: 'Saved offline — it will be sent when you are back online.' };
  var I18N = {
    hi: { update: '🔄 नया संस्करण तैयार है', refresh: 'रीफ़्रेश', offlineNow: 'आप ऑफ़लाइन हैं', offline: '📡 आप ऑफ़लाइन हैं — कन्वर्टर चलते रहेंगे। फ़ीडबैक और VIP के लिए इंटरनेट चाहिए।',
      online: '✓ फिर से ऑनलाइन', install: '⬇ ऐप इंस्टॉल करें', iosTip: '📲 MG Pro इंस्टॉल करें: Share बटन दबाएँ, फिर "Add to Home Screen" चुनें।', gotIt: 'ठीक है',
      filesReceived: 'फ़ाइल मिलीं', chooseTool: 'आप क्या करना चाहेंगे?', unsupported: 'ये फ़ाइल प्रकार समर्थित नहीं हैं (इमेज या PDF उपयोग करें)।', cancel: 'रद्द करें',
      menu: 'क्विक मेन्यू', paste: '📋 इमेज पेस्ट करें', recent: '🕘 हाल की फ़ाइलें', noRecent: 'अभी कुछ नहीं — तैयार फ़ाइलें यहाँ दिखेंगी।',
      shareLast: '📤 अंतिम परिणाम शेयर करें', saveFolder: '📁 सेव फ़ोल्डर', folderNone: 'परिणाम सेव करने के लिए फ़ोल्डर चुनें (डेस्कटॉप)', folderUse: 'सेव हो रहा है: ',
      folderOff: 'सामान्य डाउनलोड उपयोग करें', folderAllow: 'फ़ोल्डर एक्सेस की अनुमति दें', storage: '💾 स्टोरेज', storageUsing: 'उपयोग', offlineReady: 'ऑफ़लाइन तैयार ✓',
      offlineNot: 'अभी कैश नहीं — साइट एक बार ऑनलाइन खोलें', clearCache: 'कैश साफ़ करें', cleared: 'कैश साफ़ हो गया', shareBtn: 'शेयर', saved: 'सेव हुई',
      pasteNone: 'क्लिपबोर्ड में इमेज नहीं मिली।', dropHint: 'खोलने के लिए फ़ाइलें यहाँ छोड़ें', close: 'बंद करें', savedToFolder: 'आपके फ़ोल्डर में सेव हुई',
      queued: 'ऑफ़लाइन सेव हुआ — इंटरनेट आते ही भेजा जाएगा।' },
    gu: { update: '🔄 નવી આવૃત્તિ તૈયાર છે', refresh: 'રીફ્રેશ', offlineNow: 'તમે ઑફલાઇન છો', offline: '📡 તમે ઑફલાઇન છો — કન્વર્ટર ચાલુ રહેશે. ફીડબેક અને VIP માટે ઇન્ટરનેટ જોઈએ.',
      online: '✓ ફરી ઑનલાઇન', install: '⬇ એપ ઇન્સ્ટોલ કરો', iosTip: '📲 MG Pro ઇન્સ્ટોલ કરો: Share બટન દબાવો, પછી "Add to Home Screen" પસંદ કરો.', gotIt: 'બરાબર',
      filesReceived: 'ફાઇલ મળી', chooseTool: 'તમે શું કરવા માંગો છો?', unsupported: 'આ ફાઇલ પ્રકાર સપોર્ટેડ નથી (ઇમેજ અથવા PDF વાપરો).', cancel: 'રદ કરો',
      menu: 'ક્વિક મેનૂ', paste: '📋 ઇમેજ પેસ્ટ કરો', recent: '🕘 તાજેતરની ફાઇલો', noRecent: 'હજી કંઈ નથી — તૈયાર ફાઇલો અહીં દેખાશે.',
      shareLast: '📤 છેલ્લું પરિણામ શેર કરો', saveFolder: '📁 સેવ ફોલ્ડર', folderNone: 'પરિણામ સેવ કરવા ફોલ્ડર પસંદ કરો (ડેસ્કટોપ)', folderUse: 'સેવ થઈ રહ્યું છે: ',
      folderOff: 'સામાન્ય ડાઉનલોડ વાપરો', folderAllow: 'ફોલ્ડર એક્સેસની મંજૂરી આપો', storage: '💾 સ્ટોરેજ', storageUsing: 'ઉપયોગ', offlineReady: 'ઑફલાઇન તૈયાર ✓',
      offlineNot: 'હજી કેશ નથી — સાઇટ એકવાર ઑનલાઇન ખોલો', clearCache: 'કેશ સાફ કરો', cleared: 'કેશ સાફ થઈ ગયું', shareBtn: 'શેર', saved: 'સેવ થઈ',
      pasteNone: 'ક્લિપબોર્ડમાં ઇમેજ મળી નથી.', dropHint: 'ખોલવા માટે ફાઇલો અહીં છોડો', close: 'બંધ કરો', savedToFolder: 'તમારા ફોલ્ડરમાં સેવ થઈ',
      queued: 'ઑફલાઇન સેવ થયું — ઇન્ટરનેટ આવતા જ મોકલાશે.' } };
  var LANG = ((navigator.language || 'en') + '').slice(0, 2).toLowerCase();
  function t(k) { return (I18N[LANG] && I18N[LANG][k]) || EN[k] || k; }

  /* ---------------- shared UI helpers ---------------- */
  function makeBar(id, text, color, pos, buttons) {
    var old = document.getElementById(id); if (old) old.remove();
    var b = document.createElement('div');
    b.id = id;
    b.style.cssText = 'position:fixed;left:12px;right:12px;margin:0 auto;max-width:520px;z-index:100002;display:flex;align-items:center;gap:8px;' +
      'padding:10px 14px;border-radius:14px;color:#fff;box-shadow:0 8px 24px rgba(0,0,0,.45);background:' + color + ';' + FONT +
      (pos === 'top' ? 'top:calc(env(safe-area-inset-top,0px) + 10px);' : 'bottom:calc(env(safe-area-inset-bottom,0px) + 14px);');
    var s = document.createElement('span'); s.style.cssText = 'flex:1;line-height:1.4;word-break:break-word'; s.textContent = text; b.appendChild(s);
    (buttons || []).forEach(function (bt) {
      var x = document.createElement('button');
      x.textContent = bt.label;
      x.style.cssText = 'all:unset;cursor:pointer;padding:6px 12px;border-radius:10px;background:rgba(255,255,255,.2);' + FONT;
      x.onclick = bt.fn; b.appendChild(x);
    });
    document.body.appendChild(b);
    return b;
  }
  function removeEl(id) { var e = document.getElementById(id); if (e) e.remove(); }
  function toast(text) {
    onReady(function () { makeBar('mg-toast', text, '#1f2937', 'bottom'); setTimeout(function () { removeEl('mg-toast'); }, 2800); });
  }
  function isEditable(el) { return el && el.closest && el.closest('input, textarea, [contenteditable="true"], .allow-select'); }
  function fmtSize(n) { return n > 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB'; }

  /* ---------------- haptics / notifications / badge ---------------- */
  function buzz(p) { try { if (navigator.vibrate) navigator.vibrate(p); } catch (e) {} }
  function askNotif() {
    if ('Notification' in window && Notification.permission === 'default' && !lsGet('mg_notif_asked')) {
      lsSet('mg_notif_asked', '1');
      try { Notification.requestPermission(); } catch (e) {}
    }
  }
  function notifyDone() {
    if (navigator.setAppBadge) navigator.setAppBadge(1).catch(function () {});
    if (!('Notification' in window) || Notification.permission !== 'granted' || !navigator.serviceWorker) return;
    navigator.serviceWorker.ready.then(function (reg) {
      reg.showNotification('MediaGrabber Pro', { body: 'Your file is ready. Tap to open.', icon: 'android-chrome-192x192.png', badge: 'favicon-48x48.png', tag: 'mg-done' });
    }).catch(function () {});
  }
  function clearBadge() { if (!document.hidden && navigator.clearAppBadge) navigator.clearAppBadge().catch(function () {}); }

  /* =====================================================================
     A) PWA-ONLY
     ===================================================================== */
  var KEEP = ['.loader', '.loader-dot', '.loader-dot-shadow', '.trail-dot', '.mg-spin', '.vl-spinner'];
  var notKeep = KEEP.map(function (k) { return ':not(' + k + ')'; }).join('') + ':not(.vl-spinner *)';

  if (standalone) {
    root.classList.add('is-pwa');

    var vp = document.querySelector('meta[name="viewport"]');
    if (!vp) { vp = document.createElement('meta'); vp.name = 'viewport'; document.head.appendChild(vp); }
    vp.content = 'width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover';

    var css = [
      'html.is-pwa, html.is-pwa body { touch-action: pan-x pan-y; -webkit-text-size-adjust: 100%; }',
      'html.is-pwa { overscroll-behavior-y: contain; }',
      'html.is-pwa, html.is-pwa * { -webkit-user-select: none; user-select: none; -webkit-touch-callout: none; -webkit-tap-highlight-color: transparent; }',
      'html.is-pwa input, html.is-pwa textarea, html.is-pwa [contenteditable="true"], html.is-pwa .allow-select, html.is-pwa .allow-select * { -webkit-user-select: text; user-select: text; -webkit-touch-callout: default; }',
      'html.is-pwa img, html.is-pwa a { -webkit-user-drag: none; user-drag: none; }',
      'html.is-pwa *, html.is-pwa *::before, html.is-pwa *::after { -webkit-backdrop-filter: none !important; backdrop-filter: none !important; }',
      'html.is-pwa *' + notKeep + ', html.is-pwa *' + notKeep + '::before, html.is-pwa *' + notKeep + '::after { animation-iteration-count: 1 !important; }',
      '',
      /* desktop installed app: use the top bar of the site as the title bar */
      '@media (display-mode: window-controls-overlay) {',
      '  html.is-pwa nav { -webkit-app-region: drag; app-region: drag; min-height: env(titlebar-area-height, 48px); padding-top: 0; padding-bottom: 0;',
      '    padding-left: max(1%, env(titlebar-area-x, 0px)); padding-right: calc(100% - env(titlebar-area-x, 0px) - env(titlebar-area-width, 100%) + 12px); }',
      '  html.is-pwa nav a, html.is-pwa nav button, html.is-pwa nav input { -webkit-app-region: no-drag; app-region: no-drag; }',
      '}'
    ].join('\n');
    var st = document.createElement('style'); st.id = 'pwa-only-styles'; st.textContent = css; document.head.appendChild(st);

    /* Zoom is blocked by the viewport + CSS touch-action below. No global touch/wheel listeners here:
       a non-passive listener on the document forces every scroll through the main thread and makes
       scrolling stall in the installed app. */
    var opt = { passive: false };
    ['gesturestart', 'gesturechange', 'gestureend'].forEach(function (n) { document.addEventListener(n, function (e) { e.preventDefault(); }, opt); });
    window.addEventListener('keydown', function (e) { if ((e.ctrlKey || e.metaKey) && ['+', '-', '=', '0'].indexOf(e.key) > -1) e.preventDefault(); });
    document.addEventListener('contextmenu', function (e) { if (!isEditable(e.target)) e.preventDefault(); });
    document.addEventListener('selectstart', function (e) { if (!isEditable(e.target)) e.preventDefault(); });
    document.addEventListener('dragstart', function (e) { if (e.target && e.target.tagName === 'IMG') e.preventDefault(); });

    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(function () {});
    document.addEventListener('visibilitychange', clearBadge);
    window.addEventListener('focus', clearBadge);

    onReady(function () {                       // status/title-bar colour follows the in-app theme
      var meta = document.querySelector('meta[name="theme-color"]');
      if (!meta) { meta = document.createElement('meta'); meta.name = 'theme-color'; document.head.appendChild(meta); }
      var apply = function () {
        var c = document.body.classList;
        meta.content = c.contains('light-mode') ? '#ffffff' : (c.contains('black-mode') ? '#000000' : '#05070f');
      };
      apply();
      new MutationObserver(apply).observe(document.body, { attributes: true, attributeFilter: ['class'] });
    });
  }

  /* =====================================================================
     B) ALL VISITORS
     ===================================================================== */

  /* ---- reduced motion (respects the phone / OS setting) ---- */
  (function () {
    var s = document.createElement('style'); s.id = 'mg-a11y';
    s.textContent = '@media (prefers-reduced-motion: reduce) {\n' +
      '  html *' + notKeep + ', html *' + notKeep + '::before, html *' + notKeep + '::after { animation-iteration-count: 1 !important; transition-duration: .01ms !important; scroll-behavior: auto !important; }\n}';
    document.head.appendChild(s);
  })();

  /* ---- Firebase writes are queued while offline (feedback etc.) ---- */
  var origFetch = window.fetch ? window.fetch.bind(window) : null;
  function qGet() { try { return JSON.parse(lsGet('mg_fb_queue') || '[]'); } catch (e) { return []; } }
  function qPush(it) { var q = qGet(); q.push(it); lsSet('mg_fb_queue', JSON.stringify(q.slice(-50))); }
  if (origFetch) {
    window.fetch = function (input, init) {
      var url = typeof input === 'string' ? input : ((input && input.url) || '');
      var method = ((init && init.method) || (input && input.method) || 'GET').toUpperCase();
      if (url.indexOf(DB) > -1 && method !== 'GET' && init && typeof init.body === 'string') {
        return origFetch(input, init).catch(function (err) {
          if (url.indexOf('/feedback') > -1) toast(t('queued'));
          qPush({ u: url, m: method, b: init.body });
          return new Response('{"name":"queued"}', { status: 200, headers: { 'Content-Type': 'application/json' } });
        });
      }
      return origFetch(input, init);
    };
  }
  function flushQueue() {
    var q = qGet();
    if (!q.length || !navigator.onLine || !origFetch) return;
    lsSet('mg_fb_queue', '[]');
    q.reduce(function (p, it) {
      return p.then(function () {
        return origFetch(it.u, { method: it.m, headers: { 'Content-Type': 'application/json' }, body: it.b })
          .then(function (r) { if (r.status >= 500) throw new Error('retry'); })
          .catch(function () { qPush(it); });
      });
    }, Promise.resolve());
  }
  window.addEventListener('load', function () { setTimeout(flushQueue, 1500); });
  window.addEventListener('online', flushQueue);

  /* ---------- in-app update (installed app only) ----------
     The new version is already downloaded by the time this shows. "Update" plays a short
     "fetching files" animation (about 3 s) and reloads. "Cancel" hides the bar, and the same
     Update button then stays available in the quick menu and in Settings. */
  var updatePending = false, updating = false;
  function applyUpdate() {
    if (updating) return; updating = true;
    removeEl('mg-update-bar'); removeEl('mg-menu'); removeEl('mg-upd-setting');
    if (!document.getElementById('mg-upd-css')) {
      var st = document.createElement('style'); st.id = 'mg-upd-css';
      st.textContent = '@keyframes mgUpdSpin{to{transform:rotate(360deg)}}' +
        '#mg-updating{position:fixed;inset:0;z-index:100010;display:flex;align-items:center;justify-content:center;background:rgba(5,7,15,.86);opacity:0;transition:opacity .25s;padding:24px}' +
        '#mg-updating .mgu-card{width:min(320px,100%);text-align:center;padding:28px 22px;border-radius:20px;background:#12131f;border:1px solid rgba(168,85,247,.45);box-shadow:0 20px 60px rgba(124,58,237,.35);color:#fff}' +
        '#mg-updating .mgu-spin{width:44px;height:44px;margin:0 auto 16px;border-radius:50%;border:4px solid rgba(255,255,255,.15);border-top-color:#a855f7;animation:mgUpdSpin .8s linear infinite}' +
        '#mg-updating .mgu-t{font-size:18px;font-weight:700;margin-bottom:6px}#mg-updating .mgu-s{font-size:13px;color:#9ca3af;min-height:18px;margin-bottom:18px}' +
        '#mg-updating .mgu-bar{height:6px;border-radius:99px;background:rgba(255,255,255,.12);overflow:hidden}' +
        '#mg-updating .mgu-fill{height:100%;width:0;border-radius:99px;background:linear-gradient(90deg,#a855f7,#6366f1);transition:width 2.8s linear}';
      document.head.appendChild(st);
    }
    var ov = document.createElement('div'); ov.id = 'mg-updating'; ov.setAttribute('role', 'status'); ov.style.cssText = FONT;
    ov.innerHTML = '<div class="mgu-card"><div class="mgu-spin"></div><div class="mgu-t"></div><div class="mgu-s"></div><div class="mgu-bar"><div class="mgu-fill"></div></div></div>';
    ov.querySelector('.mgu-t').textContent = t('updating');
    var sub = ov.querySelector('.mgu-s'); sub.textContent = t('fetching');
    document.body.appendChild(ov);
    requestAnimationFrame(function () { requestAnimationFrame(function () { ov.style.opacity = '1'; ov.querySelector('.mgu-fill').style.width = '100%'; }); });
    setTimeout(function () { sub.textContent = t('installing'); }, 1700);
    try { sessionStorage.setItem('mg_updating', '1'); } catch (e) {}
    try { (waitingSW || (swReg && swReg.waiting)).postMessage('SKIP_WAITING'); } catch (e) {}   // permission given: switch the new version on
    setTimeout(function () { location.reload(); }, 3000);
  }
  function showUpdateButtons() { return updatePending && standalone && !updating; }
  /* Settings (main app + VIP): add an Update row while an update is waiting */
  function refreshUpdateSetting() {
    var ex = document.getElementById('mg-upd-setting');
    if (!showUpdateButtons()) { if (ex) ex.remove(); return; }
    var panel = document.getElementById('settingsModalInner'); if (!panel || ex) return;
    var d = document.createElement('div'); d.id = 'mg-upd-setting'; d.style.cssText = 'margin:16px 0 4px;';
    var bt = document.createElement('button'); bt.type = 'button'; bt.textContent = t('updateAvail') + ' · ' + t('updateNow');
    bt.style.cssText = 'all:unset;box-sizing:border-box;width:100%;text-align:center;cursor:pointer;padding:13px 14px;border-radius:12px;color:#fff;font-weight:700;background:linear-gradient(135deg,#7c3aed,#4f46e5);' + FONT;
    bt.onclick = applyUpdate; d.appendChild(bt); panel.appendChild(d);
  }
  function showUpdateBar() {
    if (!standalone) return;                       // website visitors just get the new files on their next visit
    updatePending = true;
    onReady(function () {
      makeBar('mg-update-bar', t('update'), 'linear-gradient(135deg,#7c3aed,#4f46e5)', 'bottom', [
        { label: t('updateNow'), fn: applyUpdate },
        { label: t('cancel'), fn: function () { removeEl('mg-update-bar'); refreshUpdateSetting(); } }]);
      refreshUpdateSetting();
    });
  }
  onReady(function () {
    var ov = document.getElementById('settingsOverlay');
    if (ov && window.MutationObserver) new MutationObserver(refreshUpdateSetting).observe(ov, { attributes: true });
  });

  /* ---- service worker + update notice ----
     A new version is downloaded in the background but NOT switched on until the person allows it:
     installed app  -> bar with Update / Cancel (Cancel keeps an Update button in the quick menu and Settings)
     website        -> switched on quietly, because there is nothing to interrupt */
  var swReg = null, waitingSW = null;
  function offerUpdate(w) {
    if (!w) return;
    if (!standalone) { try { w.postMessage('SKIP_WAITING'); } catch (e) {} return; }
    waitingSW = w; showUpdateBar();
  }
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('sw.js').then(function (reg) {
        swReg = reg;
        if (reg.waiting && navigator.serviceWorker.controller) offerUpdate(reg.waiting);
        reg.addEventListener('updatefound', function () {
          var n = reg.installing; if (!n) return;
          n.addEventListener('statechange', function () { if (n.state === 'installed' && navigator.serviceWorker.controller) offerUpdate(n); });
        });
        setInterval(function () { reg.update().catch(function () {}); }, 30 * 60 * 1000);
        document.addEventListener('visibilitychange', function () { if (!document.hidden) reg.update().catch(function () {}); });
      }).catch(function (e) { console.warn('SW registration failed', e); });
    });
  }

  /* ---------- offline badges ----------
     Marks which tools work without internet. Everything runs in the browser, so a tool works offline as soon as the
     files it needs are stored on this device. Most are stored when the app is first installed; OCR, HEIC and the QR
     scanner download their engine the first time you use them. Each tool is checked against the real offline
     storage, so a badge only turns green when it is true. */
  var OFFLINE_LAZY = {                       // files a tool downloads on first use (an inner list means "any one of these")
    ocr: ['lib-tesseract.min.js', 'eng.traineddata.gz', ['tesseract-core-lstm.wasm.js', 'tesseract-core-simd-lstm.wasm.js']],
    heic2jpg: ['lib-heic2any.min.js'],
    pdfconv: ['lib-docconv.js'],
    pdflock: ['lib-pdfcrypt.js'],
    qrscan: ['lib-jsqr.js']
  };
  function cached(file) {
    var u = new URL(file, document.baseURI).href;
    return caches.match(u, { ignoreSearch: true }).then(function (r) { return !!r; }).catch(function () { return false; });
  }
  function needsOk(list) {
    return Promise.all(list.map(function (n) {
      return Array.isArray(n) ? Promise.all(n.map(cached)).then(function (a) { return a.some(Boolean); }) : cached(n);
    })).then(function (a) { return a.every(Boolean); });
  }
  var offlineDotCss = false;
  function offlineKeyOf(el) {
    var h = el.getAttribute && el.getAttribute('href');
    if (h && h.charAt(0) === '#') return h.slice(1);
    var m = /toolTabClick\(this,\s*'([a-z0-9]+)'/i.exec(el.getAttribute('onclick') || '');
    return m ? m[1] : '';
  }
  function ensureOfflineCss() {
    if (offlineDotCss) return;
    offlineDotCss = true;
    var st = document.createElement('style');
    st.textContent = '.mg-off-dot{display:inline-block;width:8px;height:8px;border-radius:50%;margin-left:6px;vertical-align:middle;flex:none}' +
      'a.tool-chip .mg-off-dot{position:absolute;top:7px;left:8px;margin:0}' +
      '.mg-off-ok{background:#22c55e;box-shadow:0 0 0 2px rgba(34,197,94,.25)}.mg-off-once{background:#f59e0b;box-shadow:0 0 0 2px rgba(245,158,11,.25)}' +
      '.mg-off-legend{display:flex;flex-wrap:wrap;gap:6px 16px;justify-content:center;margin:8px 0;font:500 11px Poppins,Inter,system-ui,sans-serif;opacity:.8}' +
      '.mg-off-legend span{display:inline-flex;align-items:center}.mg-off-legend .mg-off-dot{position:static;margin:0 6px 0 0}' +
      '.mg-off-red{background:#ef4444;box-shadow:0 0 6px 2px rgba(239,68,68,.75),0 0 14px 4px rgba(239,68,68,.45);animation:mgRedGlow 1.4s ease-in-out infinite}' +
      '@keyframes mgRedGlow{0%,100%{box-shadow:0 0 4px 1px rgba(239,68,68,.65),0 0 10px 3px rgba(239,68,68,.35)}50%{box-shadow:0 0 9px 3px rgba(239,68,68,.95),0 0 20px 7px rgba(239,68,68,.55)}}' +
      '#mg-off-now{opacity:1;color:#fca5a5;font-weight:600}' +
      '.mg-off-dim{opacity:.5}';
    document.head.appendChild(st);
  }
  function ensureLegend(items) {
    ensureOfflineCss();
    items = items || [].slice.call(document.querySelectorAll('a.tool-chip, button.tool-tab:not(.more-tab)'));
    var lg = document.getElementById('mg-off-legend');
    if (!lg && items.length && items[0].parentNode && items[0].parentNode.parentNode) {
      lg = document.createElement('div'); lg.id = 'mg-off-legend'; lg.className = 'mg-off-legend';
      lg.innerHTML = '<span><i class="mg-off-dot mg-off-ok"></i></span><span><i class="mg-off-dot mg-off-once"></i></span>';
      lg.children[0].appendChild(document.createTextNode(t('offlineOk')));
      lg.children[1].appendChild(document.createTextNode(t('offlineOnce')));
      items[0].parentNode.parentNode.insertBefore(lg, items[0].parentNode);
    }
    return lg;
  }
  /* red glowing "You are offline" marker – shown right after "Works offline" while offline, removed when back online */
  function syncOfflineMarker() {
    var off = navigator.onLine === false;
    var cur = document.getElementById('mg-off-now');
    if (!off) { if (cur) cur.remove(); return; }
    if (cur) return;
    var lg = ensureLegend(); if (!lg) return;
    var sp = document.createElement('span'); sp.id = 'mg-off-now';
    sp.innerHTML = '<i class="mg-off-dot mg-off-red"></i>';
    sp.appendChild(document.createTextNode(t('offlineNow')));
    lg.insertBefore(sp, lg.children[1] || null);
  }
  function refreshOfflineBadges() {
    if (!window.caches) return;
    var items = [].slice.call(document.querySelectorAll('a.tool-chip, button.tool-tab:not(.more-tab)'));
    if (!items.length) return;
    syncOfflineMarker();
    cached('lib-pdf-lib.min.js').then(function (core) {
      if (!core) return;                                          // app files not stored yet (first visit) – show nothing rather than guess
      ensureLegend(items);
      items.forEach(function (el) {
        var key = offlineKeyOf(el); if (!key) return;
        var need = OFFLINE_LAZY[key];
        (need ? needsOk(need) : Promise.resolve(true)).then(function (ok) {
          var d = el.querySelector('.mg-off-dot');
          if (!d) { d = document.createElement('i'); el.appendChild(d); }
          d.className = 'mg-off-dot ' + (ok ? 'mg-off-ok' : 'mg-off-once');
          d.title = ok ? t('offlineOk') : t('offlineOnceLong');
          el.classList.toggle('mg-off-dim', !ok && navigator.onLine === false);
        });
      });
    });
  }
  window.addEventListener('load', function () { setTimeout(syncOfflineMarker, 300); setTimeout(refreshOfflineBadges, 1500); setTimeout(refreshOfflineBadges, 6000); });
  window.addEventListener('online', refreshOfflineBadges);
  window.addEventListener('offline', refreshOfflineBadges);
  if ('serviceWorker' in navigator) navigator.serviceWorker.addEventListener('controllerchange', function () { setTimeout(refreshOfflineBadges, 2500); });
  document.addEventListener('click', function (e) {                 // after using a tool, its engine may now be stored
    if (e.target && e.target.closest && e.target.closest('button')) setTimeout(refreshOfflineBadges, 8000);
  }, true);

  /* ---- offline / online bar ---- */
  var offTimer;
  window.addEventListener('offline', function () {
    clearTimeout(offTimer);
    onReady(function () {
      makeBar('mg-offline-bar', t('offline'), '#b45309', 'top');
      offTimer = setTimeout(function () { removeEl('mg-offline-bar'); }, 4000);   // notice stays 4 seconds only
      syncOfflineMarker();                                                       // red glowing dot stays while offline
    });
  });
  window.addEventListener('online', function () {
    clearTimeout(offTimer);
    onReady(function () {
      makeBar('mg-offline-bar', t('online'), '#15803d', 'top');
      offTimer = setTimeout(function () { removeEl('mg-offline-bar'); }, 4000);
      syncOfflineMarker();                                                       // removes the red dot
    });
  });
  onReady(function () { if (navigator.onLine === false) window.dispatchEvent(new Event('offline')); });

  /* ---- keep the screen awake while a task runs + count conversions + haptics ---- */
  var busyCount = 0, wake = null;
  function acquireWake() {
    if (!navigator.wakeLock || wake) return;
    navigator.wakeLock.request('screen').then(function (l) { wake = l; l.addEventListener('release', function () { wake = null; }); }).catch(function () {});
  }
  function releaseWake() { if (wake) { wake.release().catch(function () {}); wake = null; } }
  document.addEventListener('visibilitychange', function () { if (!document.hidden && busyCount > 0) acquireWake(); });

  window.addEventListener('load', function () {
    var orig = window.mgBusy;
    if (typeof orig !== 'function') return;
    window.mgBusy = function () {
      var t0 = Date.now(), fired = false;
      busyCount++; acquireWake();
      if (standalone) { buzz(12); askNotif(); }
      var done = orig.apply(this, arguments);
      var wrapped = function () {
        var r = done.apply(this, arguments);
        if (!fired) {
          fired = true;
          busyCount = Math.max(0, busyCount - 1);
          if (!busyCount) releaseWake();
          lsSet('mg_conversions', String(Number(lsGet('mg_conversions') || 0) + 1));
          maybeShowInstall();
          if (standalone) { buzz([25, 40, 25]); if (document.hidden && Date.now() - t0 > 3000) notifyDone(); }
        }
        return r;
      };
      wrapped.update = done.update;
      return wrapped;
    };
  });

  /* ---- smart install button (after the first finished task) + install count ---- */
  var deferred = null, installBtn = null, DISMISS_KEY = 'mg_pwa_dismissed', WEEK = 7 * 24 * 3600 * 1000;
  function removeInstallBtn() { if (installBtn) { installBtn.remove(); installBtn = null; } }
  window.mgInstallApp = function () {
    if (!isVipPage) { showVipInstallNotice(); return; }
    if (!deferred) return;
    showInstallDisclaimer();     // the disclaimer is shown before the browser's install prompt
  };
  function maybeShowInstall() {
    if (!isVipPage || !deferred || installBtn || standalone || !document.body) return;
    if (Date.now() - Number(lsGet(DISMISS_KEY) || 0) < WEEK) return;
    installBtn = document.createElement('div');
    installBtn.style.cssText = 'position:fixed;right:16px;bottom:16px;z-index:100000;display:flex;align-items:center;gap:4px;' +
      'background:linear-gradient(135deg,#a855f7,#6366f1);color:#fff;border-radius:999px;padding:4px 6px 4px 4px;box-shadow:0 8px 24px rgba(124,58,237,.45);' + FONT;
    var go = document.createElement('button');
    go.textContent = t('install'); go.style.cssText = 'all:unset;cursor:pointer;padding:10px 14px;'; go.onclick = window.mgInstallApp;
    var x = document.createElement('button');
    x.textContent = '✕'; x.setAttribute('aria-label', t('close')); x.style.cssText = 'all:unset;cursor:pointer;padding:10px 12px;opacity:.8;';
    x.onclick = function () { lsSet(DISMISS_KEY, String(Date.now())); removeInstallBtn(); };
    installBtn.appendChild(go); installBtn.appendChild(x); document.body.appendChild(installBtn);
  }
  window.addEventListener('beforeinstallprompt', function (e) { e.preventDefault(); deferred = e; onReady(function () { setTimeout(maybeShowInstall, 2500); }); });
  window.addEventListener('appinstalled', function () {
    lsSet('mgp_intro_pending', '1');                                 // a NEW install: the first launch of the installed app shows the intro (even if this browser already holds data from earlier website visits)
    deferred = null; removeInstallBtn();
    if (lsGet('mg_install_counted') || !window.fetch) return;       // anonymous install counter: timestamp + platform only
    lsSet('mg_install_counted', '1');
    window.fetch('https://' + DB + '/installs.json', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ t: { '.sv': 'timestamp' }, p: platformName() }), keepalive: true }).catch(function () {});
  });

  /* ---- iOS: one-time "Add to Home Screen" tip ---- */
  if (isIOS && !standalone && isVipPage && !lsGet('mg_ios_hint')) {
    onReady(function () {
      setTimeout(function () {
        makeBar('mg-ios-hint', t('iosTip'), 'linear-gradient(135deg,#7c3aed,#4f46e5)', 'bottom', [
          { label: t('gotIt'), fn: function () { lsSet('mg_ios_hint', '1'); removeEl('mg-ios-hint'); } }]);
      }, 4000);
    });
  }

  /* ---- downloads: remember them, offer Share, optionally save into a chosen folder ---- */
  var lastResult = null, folderHandle = null, folderReady = false, inFallback = false;
  function idb(mode, val) {
    return new Promise(function (res) {
      try {
        var rq = indexedDB.open('mgpro-pwa', 1);
        rq.onupgradeneeded = function () { rq.result.createObjectStore('kv'); };
        rq.onerror = function () { res(null); };
        rq.onsuccess = function () {
          var tx = rq.result.transaction('kv', mode === 'get' ? 'readonly' : 'readwrite'), os = tx.objectStore('kv');
          var r = mode === 'get' ? os.get('folder') : (mode === 'set' ? os.put(val, 'folder') : os.delete('folder'));
          r.onsuccess = function () { res(r.result || null); }; r.onerror = function () { res(null); };
        };
      } catch (e) { res(null); }
    });
  }
  function recents() { try { return JSON.parse(lsGet('mg_recent') || '[]'); } catch (e) { return []; } }
  /* Recent files: a copy of each finished file is kept on THIS device only (IndexedDB), so it can be downloaded again. */
  var RC_MAX = 40 * 1048576;
  function rcOpen() {
    return new Promise(function (res) {
      try {
        var q = indexedDB.open('mgp-recent-files', 1);
        q.onupgradeneeded = function () { q.result.createObjectStore('f'); };
        q.onsuccess = function () { res(q.result); }; q.onerror = function () { res(null); };
      } catch (e) { res(null); }
    });
  }
  function rcPut(key, blob) {
    return rcOpen().then(function (db) {
      if (!db) return;
      return new Promise(function (res) { var tx = db.transaction('f', 'readwrite'); tx.objectStore('f').put(blob, String(key)); tx.oncomplete = tx.onabort = function () { db.close(); res(); }; });
    });
  }
  function rcGet(key) {
    return rcOpen().then(function (db) {
      if (!db) return null;
      return new Promise(function (res) {
        var r = db.transaction('f').objectStore('f').get(String(key));
        r.onsuccess = function () { db.close(); res(r.result || null); }; r.onerror = function () { db.close(); res(null); };
      });
    });
  }
  function rcKeep(keys) {                                   // delete every saved copy that is not in the list
    var keep = {}; keys.forEach(function (k) { keep[String(k)] = 1; });
    return rcOpen().then(function (db) {
      if (!db) return;
      return new Promise(function (res) {
        var tx = db.transaction('f', 'readwrite'), st = tx.objectStore('f'), c = st.openKeyCursor();
        c.onsuccess = function () { var cur = c.result; if (cur) { if (!keep[String(cur.key)]) st.delete(cur.key); cur.continue(); } };
        tx.oncomplete = tx.onabort = function () { db.close(); res(); };
      });
    });
  }
  function record(name, blob) {
    lastResult = { name: name, blob: blob };
    var t0 = Date.now(), entry = { n: name, s: blob.size, t: t0 };
    if (blob.size <= RC_MAX) entry.b = 1;
    var r = recents(); r.unshift(entry); r = r.slice(0, 12); lsSet('mg_recent', JSON.stringify(r));
    (entry.b ? rcPut(t0, blob) : Promise.resolve()).then(function () { return rcKeep(r.filter(function (x) { return x.b; }).map(function (x) { return x.t; })); });
  }
  function canShareFile(f) { try { return !!(navigator.canShare && navigator.share && navigator.canShare({ files: [f] })); } catch (e) { return false; } }
  function shareLast() {
    if (!lastResult) return;
    var f = new File([lastResult.blob], lastResult.name, { type: lastResult.blob.type || 'application/octet-stream' });
    if (canShareFile(f)) navigator.share({ files: [f], title: lastResult.name }).catch(function () {});
  }
  function offerShare() {
    if (!lastResult) return;
    var f = new File([lastResult.blob], lastResult.name, { type: lastResult.blob.type || 'application/octet-stream' });
    if (!canShareFile(f)) return;
    makeBar('mg-share-bar', '✓ ' + lastResult.name + ' ' + t('saved'), '#15803d', 'bottom', [
      { label: t('shareBtn'), fn: function () { removeEl('mg-share-bar'); shareLast(); } }, { label: '✕', fn: function () { removeEl('mg-share-bar'); } }]);
    setTimeout(function () { removeEl('mg-share-bar'); }, 10000);
  }
  function writeToFolder(name, blob) {
    return (async function () {
      try {
        var dot = name.lastIndexOf('.'), base = dot > 0 ? name.slice(0, dot) : name, ext = dot > 0 ? name.slice(dot) : '', n = name, i = 0;
        while (i < 50) {
          try { await folderHandle.getFileHandle(n); i++; n = base + ' (' + i + ')' + ext; } catch (e) { break; }
        }
        var fh = await folderHandle.getFileHandle(n, { create: true }), w = await fh.createWritable();
        await w.write(blob); await w.close(); return true;
      } catch (e) { return false; }
    })();
  }
  var isBlobDownload = function (a) { return a && a.hasAttribute && a.hasAttribute('download') && /^blob:/.test(a.href); };
  var batch = { on: lsGet('mg_batch') === '1', files: [] };
  function plainDownload(blob, name) {
    var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.style.display = 'none'; document.body.appendChild(a);
    inFallback = true; HTMLAnchorElement.prototype.click === origClick ? origClick.call(a) : a.click(); inFallback = false;
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 5000);
  }
  function uniqueName(name, taken) {
    var dot = name.lastIndexOf('.'), base = dot > 0 ? name.slice(0, dot) : name, ext = dot > 0 ? name.slice(dot) : '', n = name, i = 0;
    while (taken.indexOf(n) > -1) { i++; n = base + ' (' + i + ')' + ext; } return n;
  }
  function batchBar() {
    if (!batch.files.length) { removeEl('mg-batch-bar'); return; }
    makeBar('mg-batch-bar', '📦 ' + batch.files.length + ' ' + t('batchBar'), 'linear-gradient(135deg,#7c3aed,#4f46e5)', 'bottom', [
      { label: t('batchGet'), fn: function () {
          var z = new window.JSZip(); batch.files.forEach(function (f) { z.file(f.name, f.blob); });
          z.generateAsync({ type: 'blob' }).then(function (b) { plainDownload(b, 'mediagrabber-batch.zip'); batch.files = []; batchBar(); }); } },
      { label: t('batchClear'), fn: function () { batch.files = []; batchBar(); } }]);
  }
  window.mgBatchCount = function () { return batch.files.length; };
  function handleDownload(a, replay) {
    var name = a.getAttribute('download') || 'download';
    var useBatch = batch.on && typeof window.JSZip !== 'undefined' && !/\.zip$/i.test(name);
    var take = useBatch || !!(folderHandle && folderReady);
    fetch(a.href).then(function (r) { return r.blob(); }).then(function (blob) {
      record(name, blob);
      if (useBatch) { batch.files.push({ name: uniqueName(name, batch.files.map(function (f) { return f.name; })), blob: blob }); batchBar(); return; }
      if (take) return writeToFolder(name, blob).then(function (ok) { if (ok) toast(t('savedToFolder')); else replay(); });
      offerShare();
    }).catch(function () { if (take) replay(); });
    return take;                                   // true -> we handle saving, skip the normal download
  }
  /* One-time cleanup: earlier builds kept private copies of results in the browser's private file area.
     That feature has been removed, so wipe anything it left behind. */
  try {
    if (navigator.storage && navigator.storage.getDirectory) {
      navigator.storage.getDirectory().then(function (r) { return r.removeEntry('results', { recursive: true }); }).catch(function () {});
    }
  } catch (e) {}
  window.__mg = { last: function () { return lastResult; }, batch: batch };
  if (typeof HTMLAnchorElement !== 'undefined') {
    var origClick = HTMLAnchorElement.prototype.click, origDispatch = EventTarget.prototype.dispatchEvent;
    HTMLAnchorElement.prototype.click = function () {
      var a = this;
      if (!inFallback && isBlobDownload(a) && handleDownload(a, function () { inFallback = true; origClick.call(a); inFallback = false; })) return;
      return origClick.call(a);
    };
    EventTarget.prototype.dispatchEvent = function (ev) {
      var a = this;
      if (!inFallback && ev && ev.type === 'click' && a instanceof HTMLAnchorElement && isBlobDownload(a) &&
          handleDownload(a, function () { inFallback = true; origDispatch.call(a, ev); inFallback = false; })) return true;
      return origDispatch.call(a, ev);
    };
  }
  if (window.showDirectoryPicker) {
    idb('get').then(function (h) {
      if (!h) return;
      folderHandle = h;
      if (h.queryPermission) h.queryPermission({ mode: 'readwrite' }).then(function (p) { folderReady = p === 'granted'; }).catch(function () {});
    });
  }

  /* ---- incoming files: Share target, Open with, paste, drag & drop ---- */
  var isHeic = function (f) { return /image\/hei[cf]/i.test(f.type) || /\.hei[cf]$/i.test(f.name); };
  var isPdf = function (f) { return f.type === 'application/pdf' || /\.pdf$/i.test(f.name); };
  var isImg = function (f) { return /^image\//i.test(f.type) && !isHeic(f); };
  var isDocx = function (f) { return /\.(docx|docm|dotx)$/i.test(f.name) || /wordprocessingml/i.test(f.type); };
  var isPptx = function (f) { return /\.(pptx|pptm|ppsx)$/i.test(f.name) || /presentationml/i.test(f.type); };
  var isTextDoc = function (f) { return /\.(txt|md|log|html?)$/i.test(f.name) || /^text\/(plain|html)$/i.test(f.type); };
  var isConvertible = function (f) { return isPdf(f) || isDocx(f) || isPptx(f) || isImg(f) || isTextDoc(f); };
  var TOOLS = [
    { id: 'converter', name: 'Image Converter',     input: 'imgInput',      multi: true,  test: isImg },
    { id: 'pdf',       name: 'Image to PDF',        input: 'pdfImgs',       multi: true,  test: isImg },
    { id: 'heic2jpg',  name: 'HEIC to JPG',         input: 'heicInput',     multi: true,  test: isHeic },
    { id: 'pdfmerge',  name: 'Merge PDF',           input: 'pdfMergeInput', multi: true,  test: isPdf },
    { id: 'ocr',       name: 'Smart OCR',           input: 'ocrInput',      multi: false, test: function (f) { return isImg(f) || isPdf(f); } },
    { id: 'unlocker',  name: 'Remove PDF Password', input: 'unlockInput',   multi: false, test: isPdf },
    { id: 'compress',  name: 'Compress to Size',    input: 'cmpInput',      multi: true,  test: isImg },
    { id: 'photoprep', name: 'Photo & Signature Size', input: 'ppInput',    multi: false, test: isImg },
    { id: 'scanner',   name: 'Document Scanner',    input: 'scInput',       multi: true,  test: isImg },
    { id: 'pagetools', name: 'PDF Page Tools',      input: 'ptInput',       multi: false, test: isPdf },
    { id: 'signpdf',   name: 'Sign PDF',            input: 'sgInput',       multi: false, test: isPdf },
    { id: 'exif',      name: 'Remove Photo Location', input: 'exInput',     multi: true,  test: isImg },
    { id: 'qrscan',    name: 'QR Code Scanner',     input: 'qsInput',       multi: false, test: isImg },
    { id: 'pdfconv',   name: 'PDF Converter',       input: 'pcInput',       multi: true,  test: isConvertible },
    { id: 'pdflock',   name: 'PDF Locker',          input: 'plInput',       multi: true,  test: isPdf }
  ];
  var VIP_TOOLS = [
    { id: 'vImgIn',     name: 'Image Converter',    input: 'vImgIn',     multi: true,  test: function (f) { return isImg(f) || isHeic(f); } },
    { id: 'vPdfIn',     name: 'Image to PDF',       input: 'vPdfIn',     multi: true,  test: isImg },
    { id: 'vOcrIn',     name: 'Smart OCR',          input: 'vOcrIn',     multi: false, test: function (f) { return isImg(f) || isPdf(f); } },
    { id: 'vUnlockIn',  name: 'Remove PDF Password', input: 'vUnlockIn', multi: false, test: isPdf },
    { id: 'vMetaIn',    name: 'Photo Metadata',     input: 'vMetaIn',    multi: false, test: isImg },
    { id: 'vResizeIn',  name: 'Resize Images',      input: 'vResizeIn',  multi: true,  test: isImg },
    { id: 'vImgCompIn', name: 'Compress Image',     input: 'vImgCompIn', multi: false, test: isImg },
    { id: 'vPdfCompIn', name: 'Compress PDF',       input: 'vPdfCompIn', multi: false, test: isPdf },
    { id: 'vSplitIn',   name: 'Split PDF',          input: 'vSplitIn',   multi: false, test: isPdf },
    { id: 'vPalIn',     name: 'Colour Palette',     input: 'vPalIn',     multi: false, test: isImg },
    { id: 'vB64In',     name: 'Image to Base64',    input: 'vB64In',     multi: false, test: isImg }
  ];
  if (isVipPage) TOOLS = VIP_TOOLS;
  function scrollToTool(id) {
    var s = document.getElementById(id);
    if (s && s.type === 'file' && s.closest) s = s.closest('section,[class*="card"],[class*="tool"]') || null;
    if (s && s.scrollIntoView) s.scrollIntoView({ block: 'start' });
  }
  function applyTool(tool, files) {
    var input = document.getElementById(tool.input);
    if (!input || typeof DataTransfer === 'undefined') return;
    var list = files.filter(tool.test); if (!tool.multi) list = list.slice(0, 1);
    var dt = new DataTransfer(); list.forEach(function (f) { dt.items.add(f); });
    input.files = dt.files; input.dispatchEvent(new Event('change', { bubbles: true }));
    scrollToTool(tool.id);
  }
  function sheet(id) {
    removeEl(id);
    var ov = document.createElement('div'); ov.id = id;
    ov.style.cssText = 'position:fixed;inset:0;z-index:100003;background:rgba(0,0,0,.65);display:flex;align-items:flex-end;justify-content:center;padding:16px;' + FONT;
    var box = document.createElement('div');
    box.style.cssText = 'width:100%;max-width:440px;max-height:85vh;overflow:auto;background:' + (VIPUI ? '#120d02' : '#0c1326') + ';color:#e5e7eb;border:1px solid ' + (VIPUI ? 'rgba(255,215,0,.45)' : 'rgba(255,255,255,.12)') + ';border-radius:22px;padding:20px;' +
      'padding-bottom:calc(20px + env(safe-area-inset-bottom,0px));box-shadow:0 20px 50px rgba(0,0,0,.6);';
    ov.appendChild(box);
    ov.addEventListener('click', function (e) { if (e.target === ov) ov.remove(); });
    document.body.appendChild(ov);
    return { ov: ov, box: box };
  }
  function line(box, text, css) { var d = document.createElement('div'); d.style.cssText = css || ''; d.textContent = text; box.appendChild(d); return d; }
  function sbtn(box, label, fn, ghost) {
    var b = document.createElement('button'); b.textContent = label;
    b.style.cssText = 'all:unset;box-sizing:border-box;display:block;width:100%;cursor:pointer;text-align:center;padding:13px;margin-bottom:8px;border-radius:14px;' +
      (ghost ? 'color:#9ca3af;background:rgba(255,255,255,.06);' : 'color:' + BTNTXT + ';background:' + GRAD + ';') + FONT;
    b.onclick = fn; box.appendChild(b); return b;
  }
  var DISCLAIMER_URL = 'https://codemaster2013.github.io/converter/disclaimer.html';   // the full disclaimer page (disclaimer.html in the repo)
  function addDisclaimer(box) {
    var d = document.createElement('div');
    d.style.cssText = 'font-size:13px;line-height:1.5;color:#fde68a;background:rgba(251,191,36,.10);border:1px solid rgba(251,191,36,.35);border-radius:12px;padding:10px 12px;margin-bottom:16px;font-weight:400;';
    d.appendChild(document.createTextNode('\u26A0\uFE0F ' + t('disclaimerLead') + ' '));
    var a = document.createElement('a');
    a.href = DISCLAIMER_URL; a.target = '_blank'; a.rel = 'noopener noreferrer'; a.textContent = DISCLAIMER_URL.replace('https://', '');
    a.style.cssText = 'color:#c4b5fd;text-decoration:underline;word-break:break-all;';
    d.appendChild(a);
    var n = document.createElement('div'); n.style.cssText = 'margin-top:6px;font-weight:600;'; n.textContent = t('disclaimerNote'); d.appendChild(n);
    box.appendChild(d); return d;
  }
  function startInstall() {
    if (!deferred) return;
    deferred.prompt();
    deferred.userChoice.finally(function () { deferred = null; removeInstallBtn(); });
  }
  /* ---- APK / install disclaimer: shown before EVERY website-controlled install or download action ----
     Cancel, Esc, the backdrop and the close cross all cancel: nothing starts. "Continue to Download" runs the ORIGINAL action (onContinue,
     or the browser's install prompt), exactly once. */
  var SITE_URL = 'https://codemaster2013.github.io/converter/';
  var REPO_URL = 'https://github.com/codemaster2013/converter';
  var RELEASES_URL = REPO_URL + '/releases';
  var dlOpen = false;
  function dlStyle() {
    if (document.getElementById('mg-dl-style')) return;
    var s = document.createElement('style'); s.id = 'mg-dl-style';
    s.textContent =
      '.mgdl-ov{position:fixed;inset:0;z-index:100004;background:rgba(0,0,0,.72);display:flex;align-items:flex-end;justify-content:center;padding:12px;overscroll-behavior:contain;' + FONT + '}' +
      '.mgdl-box{display:flex;flex-direction:column;width:100%;max-width:580px;max-height:90vh;max-height:90dvh;background:#0c1326;color:#e5e7eb;border:1px solid rgba(255,255,255,.12);border-radius:22px;box-shadow:0 20px 50px rgba(0,0,0,.6);outline:none;overflow:hidden;}' +
      '.mgdl-head{display:flex;align-items:flex-start;gap:10px;padding:18px 18px 10px;}' +
      '.mgdl-title{flex:1;margin:0;font-size:17px;line-height:1.35;font-weight:700;}' +
      '.mgdl-x{all:unset;box-sizing:border-box;cursor:pointer;width:36px;height:36px;line-height:36px;text-align:center;border-radius:10px;color:#9ca3af;background:rgba(255,255,255,.06);flex:none;}' +
      '.mgdl-body{flex:1;overflow-y:auto;-webkit-overflow-scrolling:touch;padding:0 18px 12px;font-weight:400;font-size:14px;line-height:1.6;color:#cbd5e1;}' +
      '.mgdl-body h3{margin:16px 0 4px;font-size:14px;font-weight:700;color:#c4b5fd;}' +
      '.mgdl-body p{margin:6px 0;}' +
      '.mgdl-body a{color:#c4b5fd;text-decoration:underline;word-break:break-all;}' +
      '.mgdl-foot{display:flex;gap:10px;padding:12px 18px calc(16px + env(safe-area-inset-bottom,0px));border-top:1px solid rgba(255,255,255,.10);}' +
      '.mgdl-btn{all:unset;box-sizing:border-box;flex:1;min-height:46px;display:flex;align-items:center;justify-content:center;text-align:center;cursor:pointer;padding:10px 12px;border-radius:14px;' + FONT + '}' +
      '.mgdl-cancel{color:#e5e7eb;background:rgba(255,255,255,.08);}' +
      '.mgdl-go{color:#fff;background:linear-gradient(135deg,#a855f7,#6366f1);}' +
      '.mgdl-btn[disabled]{opacity:.6;cursor:default;}' +
      '.mgdl-btn:focus-visible,.mgdl-x:focus-visible,.mgdl-body a:focus-visible{outline:2px solid #c4b5fd;outline-offset:2px;}' +
      '@media (min-width:640px){.mgdl-ov{align-items:center;padding:24px}.mgdl-box{max-height:85vh;max-height:85dvh}}' +
      '@media (max-width:360px){.mgdl-foot{flex-direction:column-reverse}}';
    document.head.appendChild(s);
  }
  function showInstallDisclaimer(onContinue) {
    if (dlOpen || !document.body) return;            // one dialog at a time: repeated taps cannot stack dialogs or trigger twice
    dlOpen = true; dlStyle();
    var prev = document.activeElement, closed = false;
    function mk(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }
    function link(href, label) { var a = mk('a', '', label || href); a.href = href; a.target = '_blank'; a.rel = 'noopener noreferrer'; return a; }
    function para(text, href) { var p = mk('p', '', text); if (href) { p.appendChild(document.createElement('br')); p.appendChild(link(href)); } return p; }

    var ov = mk('div', 'mgdl-ov'); ov.id = 'mg-install-disclaimer';
    var box = mk('div', 'mgdl-box'); box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.tabIndex = -1;
    box.setAttribute('aria-labelledby', 'mgdl-title'); box.setAttribute('aria-describedby', 'mgdl-body');

    var head = mk('div', 'mgdl-head');
    var title = mk('h2', 'mgdl-title', 'MediaGrabber Pro \u2014 APK Download Disclaimer'); title.id = 'mgdl-title';
    var x = mk('button', 'mgdl-x', '\u2715'); x.type = 'button'; x.setAttribute('aria-label', t('close'));
    head.appendChild(title); head.appendChild(x);

    var body = mk('div', 'mgdl-body'); body.id = 'mgdl-body'; body.tabIndex = 0;
    body.appendChild(mk('h3', '', 'Recommended: Use the Official Website'));
    body.appendChild(para('You can use MediaGrabber Pro directly in your browser without installing an application. The website provides access to its available tools without requiring an APK download.'));
    body.appendChild(para('Official website:', SITE_URL));
    body.appendChild(mk('h3', '', 'Downloading the APK'));
    body.appendChild(para('If you choose to install the Android application, obtain it only from the official GitHub repository\u2019s Releases page or another download location explicitly verified as official by the project owner.'));
    body.appendChild(para('Official GitHub repository:', REPO_URL));
    body.appendChild(para('Official Releases page:', RELEASES_URL));
    body.appendChild(mk('h3', '', 'Important Safety Notice'));
    body.appendChild(para('An APK downloaded from an unofficial website, third-party platform, modified application package, or unverified source may contain unwanted or harmful software. The project owner cannot guarantee the authenticity, integrity, security, or safety of APK files obtained from sources outside their control.'));
    body.appendChild(para('Downloading an APK from an official project page does not, by itself, guarantee that the file is free from security vulnerabilities or other risks. Users should verify the source and review the available release information before installing the application.'));
    body.appendChild(para('The project owner is not responsible for issues arising from unofficial, modified, tampered-with, or independently redistributed APK files, including data loss, device damage, security incidents, or other consequences, to the extent permitted by applicable law.'));
    body.appendChild(para('Please review this notice before proceeding with the download.'));
    addDisclaimer(body).style.marginTop = '14px';    // link to the full disclaimer page (disclaimer.html)

    var foot = mk('div', 'mgdl-foot');
    var cancel = mk('button', 'mgdl-btn mgdl-cancel', t('cancelDownload')); cancel.type = 'button';
    var go = mk('button', 'mgdl-btn mgdl-go', t('continueDownload')); go.type = 'button';
    foot.appendChild(cancel); foot.appendChild(go);

    box.appendChild(head); box.appendChild(body); box.appendChild(foot); ov.appendChild(box);

    function finish(proceed) {
      if (closed) return; closed = true;               // a second click / key press can never run the action twice
      go.disabled = true; cancel.disabled = true;
      document.removeEventListener('keydown', onKey, true);
      ov.remove(); dlOpen = false;
      try { if (prev && prev.focus && document.contains(prev)) prev.focus(); } catch (e) {}
      if (proceed) (onContinue || startInstall)();     // the original install / download action, unchanged
    }
    function onKey(e) {
      if (e.key === 'Escape' || e.key === 'Esc') { e.preventDefault(); e.stopPropagation(); finish(false); return; }
      if (e.key !== 'Tab') return;
      var f = Array.prototype.slice.call(box.querySelectorAll('a[href],button:not([disabled]),[tabindex="0"]'));
      if (!f.length) return;
      var first = f[0], last = f[f.length - 1], a = document.activeElement;
      if (!box.contains(a) || a === box) { e.preventDefault(); (e.shiftKey ? last : first).focus(); }
      else if (e.shiftKey && a === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && a === last) { e.preventDefault(); first.focus(); }
    }
    // "Continue to Download" stays disabled until the whole disclaimer has been scrolled through
    var hint = mk('div', '', 'Scroll to the bottom of the disclaimer to enable \u201CContinue to Download\u201D.');
    hint.style.cssText = 'font-size:12px;color:#fbbf24;padding:0 18px 8px;font-weight:400;'; hint.id = 'mgdl-hint';
    box.insertBefore(hint, foot);
    function unlock() { if (!go.disabled || closed) return; go.disabled = false; go.removeAttribute('aria-disabled'); hint.style.display = 'none'; }
    function checkEnd() { if (body.scrollTop + body.clientHeight >= body.scrollHeight - 4) unlock(); }
    go.disabled = true; go.setAttribute('aria-disabled', 'true');
    body.addEventListener('scroll', checkEnd);
    setTimeout(checkEnd, 0); setTimeout(checkEnd, 300);      // short text that fits without scrolling unlocks immediately
    cancel.onclick = function () { finish(false); };
    x.onclick = function () { finish(false); };
    go.onclick = function () { if (go.disabled) return; finish(true); };
    ov.addEventListener('click', function (e) { if (e.target === ov) finish(false); });   // tapping outside = cancel
    document.addEventListener('keydown', onKey, true);
    document.body.appendChild(ov);
    box.focus();
  }
  function showVipInstallNotice() {
    var s2 = sheet('mg-vip-install');
    line(s2.box, '\u{1F451} ' + t('vipOnlyTitle'), 'font-size:16px;font-weight:700;margin-bottom:8px;');
    line(s2.box, t('vipOnlyBody'), 'font-size:14px;line-height:1.5;color:#cbd5e1;margin-bottom:12px;font-weight:400;');
    addDisclaimer(s2.box);
    sbtn(s2.box, t('goVip'), function () { s2.ov.remove(); if (typeof window.launchVipLoader === 'function') window.launchVipLoader(); else window.location.href = 'index (3).html'; });
    sbtn(s2.box, t('close'), function () { s2.ov.remove(); }, true);
  }
  function readerReady() { return typeof window.openPDFReaderGate === 'function' && !!document.getElementById('prFileInput') && !!document.getElementById('pdfReaderView'); }
  function openInReader(f) {
    try { window.openPDFReaderGate(); } catch (e) {}
    var n = 0, iv = setInterval(function () {            // wait while the reader opens (or asks for a name the first time)
      var v = document.getElementById('pdfReaderView'), inp = document.getElementById('prFileInput'); n++;
      if (v && v.classList.contains('open') && inp) {
        clearInterval(iv);
        try { var dt = new DataTransfer(); dt.items.add(f); inp.files = dt.files; if (typeof window.loadPDFFile === 'function') window.loadPDFFile(inp); } catch (e) {}
      } else if (n > 160) { clearInterval(iv); }
    }, 250);
  }
  function offerFiles(files, opts) {
    if (!files || !files.length) return;
    var pdfs = files.filter(isPdf);
    if (opts && opts.viaOpenWith && files.length === 1 && pdfs.length === 1 && readerReady()) { openInReader(pdfs[0]); return; }   // a single PDF sent to the app opens straight in the reader
    var options = TOOLS.filter(function (tl) { return document.getElementById(tl.input) && files.some(tl.test); });
    if (pdfs.length && readerReady()) { options = options.slice(); }
    var pri = { pdfconv: 0 }; options.sort(function (a, b) { return (pri[a.id] != null ? pri[a.id] : 5) - (pri[b.id] != null ? pri[b.id] : 5); });
    var s = sheet('mg-share-modal');
    line(s.box, files.length + ' ' + t('filesReceived'), 'font-size:16px;font-weight:700;margin-bottom:4px;');
    line(s.box, (options.length || (pdfs.length && readerReady())) ? t('chooseTool') : t('unsupported'), 'font-size:13px;color:#9ca3af;margin-bottom:14px;font-weight:400;');
    if (pdfs.length && readerReady()) sbtn(s.box, '📖 Open in PDF Reader', function () { s.ov.remove(); openInReader(pdfs[0]); });
    options.forEach(function (tl) { sbtn(s.box, tl.name, function () { s.ov.remove(); applyTool(tl, files); }); });
    sbtn(s.box, t('cancel'), function () { s.ov.remove(); }, true);
  }
  window.mgOfferFiles = offerFiles;

  async function readShared() {
    if (!('caches' in window)) return [];
    var cache = await caches.open('mgpro-share'), keys = await cache.keys(), files = [];
    for (var i = 0; i < keys.length; i++) {
      var r = await cache.match(keys[i]); if (!r) continue;
      var blob = await r.blob();
      files.push(new File([blob], decodeURIComponent(r.headers.get('X-Name') || 'file'), { type: blob.type || r.headers.get('Content-Type') || '' }));
    }
    await Promise.all(keys.map(function (k) { return cache.delete(k); }));
    return files;
  }
  if (/[?&]shared=/.test(location.search)) {
    window.addEventListener('load', function () {
      setTimeout(function () {
        readShared().then(function (f) { offerFiles(f, { viaOpenWith: true }); }).catch(function () {});
        try { history.replaceState(null, '', location.pathname + location.hash); } catch (e) {}
      }, 400);
    });
  }
  if ('launchQueue' in window && window.launchQueue && window.launchQueue.setConsumer) {
    window.launchQueue.setConsumer(function (params) {
      if (!params || !params.files || !params.files.length) return;
      Promise.all(params.files.map(function (h) { return h.getFile(); })).then(function (files) {
        if (document.readyState === 'complete') setTimeout(function () { offerFiles(files, { viaOpenWith: true }); }, 400);
        else window.addEventListener('load', function () { setTimeout(function () { offerFiles(files, { viaOpenWith: true }); }, 400); });
      });
    });
  }

  function pasteFromClipboard() {
    if (!navigator.clipboard || !navigator.clipboard.read) { toast(t('pasteNone')); return; }
    navigator.clipboard.read().then(async function (items) {
      var files = [];
      for (var i = 0; i < items.length; i++) for (var j = 0; j < items[i].types.length; j++) {
        var type = items[i].types[j];
        if (/^image\//.test(type)) { var b = await items[i].getType(type); files.push(new File([b], 'pasted-' + Date.now() + '.' + (type.split('/')[1] || 'png'), { type: type })); }
      }
      if (files.length) offerFiles(files); else toast(t('pasteNone'));
    }).catch(function () { toast(t('pasteNone')); });
  }
  document.addEventListener('paste', function (e) {
    if (!hasDrop() || isEditable(e.target) || !e.clipboardData || !e.clipboardData.files || !e.clipboardData.files.length) return;
    e.preventDefault(); offerFiles(Array.prototype.slice.call(e.clipboardData.files));
  });

  var dragDepth = 0;
  var hasFiles = function (e) { return e.dataTransfer && Array.prototype.indexOf.call(e.dataTransfer.types || [], 'Files') > -1; };
  window.addEventListener('dragenter', function (e) {
    if (!hasDrop() || !hasFiles(e)) return;
    if (++dragDepth === 1) {
      var d = document.createElement('div'); d.id = 'mg-drop-hint';
      d.style.cssText = 'position:fixed;inset:0;z-index:100004;pointer-events:none;display:flex;align-items:center;justify-content:center;background:rgba(99,102,241,.25);' +
        'border:3px dashed #a855f7;color:#fff;font:700 20px Poppins,system-ui,sans-serif;text-shadow:0 2px 10px #000;';
      d.textContent = '⬇ ' + t('dropHint'); document.body.appendChild(d);
    }
  });
  window.addEventListener('dragleave', function (e) { if (hasDrop() && hasFiles(e) && --dragDepth <= 0) { dragDepth = 0; removeEl('mg-drop-hint'); } });
  window.addEventListener('dragover', function (e) { if (hasDrop() && hasFiles(e) && !(e.target.closest && e.target.closest('input[type=file]'))) e.preventDefault(); });
  window.addEventListener('drop', function (e) {
    dragDepth = 0; removeEl('mg-drop-hint');
    if (!hasDrop() || !hasFiles(e) || e.defaultPrevented || (e.target.closest && e.target.closest('input[type=file]'))) return;
    e.preventDefault(); offerFiles(Array.prototype.slice.call(e.dataTransfer.files));
  });

  /* ---- quick menu (⚡): paste, recent files, share result, save folder, storage ---- */
  function timeAgo(ts) { try { return new Date(ts).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' }); } catch (e) { return ''; } }
  function sect(box, text) { line(box, text, 'font-size:13px;color:' + ACC + ';margin:16px 0 6px;'); }
  function toggleBtn(box, isOn, onLabel, offLabel, fn) {
    var b = sbtn(box, isOn ? onLabel : offLabel, function () { fn(); }, !isOn); return b;
  }
  function openMenu() {
    var s = sheet('mg-menu'), box = s.box, reopen = function () { s.ov.remove(); openMenu(); };
    line(box, '⚡ ' + t('menu'), 'font-size:16px;font-weight:700;margin-bottom:12px;');
    sbtn(box, '🎨 App icon', function () { s.ov.remove(); if (window.mgAppIcon) window.mgAppIcon.open(); });
    if (showUpdateButtons()) sbtn(box, '↻ ' + t('updateAvail') + ' · ' + t('updateNow'), function () { applyUpdate(); });
    sbtn(box, t('paste'), function () { s.ov.remove(); pasteFromClipboard(); });
    if (!standalone) sbtn(box, '📲 ' + t('installApp'), function () { s.ov.remove(); if (!isVipPage) { showVipInstallNotice(); return; } showInstallDisclaimer(function () { if (deferred) startInstall(); else toast(isIOS ? t('installHow').replace('Install app', 'Share → Add to Home Screen') : t('installHow')); }); });
    if (lastResult && canShareFile(new File([lastResult.blob], lastResult.name))) sbtn(box, t('shareLast') + ' (' + lastResult.name + ')', function () { s.ov.remove(); shareLast(); });
    if (typeof window.JSZip !== 'undefined') toggleBtn(box, batch.on, t('batchOff'), t('batchOn'), function () { batch.on = !batch.on; lsSet('mg_batch', batch.on ? '1' : '0'); reopen(); });

    sect(box, t('recent'));
    var listBox = document.createElement('div'); box.appendChild(listBox);
    var rc = recents();
    if (!rc.length) line(listBox, t('noRecent'), 'font-size:13px;color:#9ca3af;font-weight:400;');
    rc.slice(0, 8).forEach(function (r, idx) {
      var row = document.createElement('div'); row.style.cssText = 'display:flex;align-items:center;gap:8px;padding:4px 0;border-bottom:1px solid rgba(255,255,255,.06);';
      var tx = document.createElement('span'); tx.style.cssText = 'flex:1;font-size:12px;color:#cbd5e1;word-break:break-all;'; tx.textContent = r.n + ' · ' + fmtSize(r.s) + ' · ' + timeAgo(r.t);
      var x = document.createElement('button'); x.textContent = '✕'; x.setAttribute('aria-label', 'Delete'); x.style.cssText = 'all:unset;cursor:pointer;padding:8px 10px;color:#f87171;font-size:14px;';
      x.onclick = function () { var l = recents(); l.splice(idx, 1); lsSet('mg_recent', JSON.stringify(l)); rcKeep(l.filter(function (z) { return z.b; }).map(function (z) { return z.t; })).then(reopen); };
      row.appendChild(tx);
      if (r.b) {
        var dl = document.createElement('button'); dl.textContent = '⬇'; dl.setAttribute('aria-label', 'Download again'); dl.title = 'Download again';
        dl.style.cssText = 'all:unset;cursor:pointer;padding:8px 12px;border-radius:10px;font-size:15px;font-weight:700;color:' + BTNTXT + ';background:' + GRAD + ';';
        dl.onclick = function () { rcGet(r.t).then(function (b) { if (b) plainDownload(b, r.n); else toast('This file is no longer saved on this device.'); }); };
        row.appendChild(dl);
      }
      row.appendChild(x); listBox.appendChild(row);
    });
    if (rc.some(function (z) { return z.b; })) line(box, 'Saved on this device only. Tap ⬇ to download a file again.', 'font-size:11px;color:#9ca3af;font-weight:400;margin:6px 0 8px;');
    if (rc.length) sbtn(box, '🗑 ' + t('clearRecent'), function () { lsSet('mg_recent', '[]'); rcKeep([]).then(reopen); }, true);

    if (window.showDirectoryPicker) {
      sect(box, t('saveFolder'));
      if (folderHandle) {
        line(box, t('folderUse') + folderHandle.name, 'font-size:13px;color:#cbd5e1;font-weight:400;margin-bottom:8px;');
        if (!folderReady) sbtn(box, t('folderAllow'), function () { folderHandle.requestPermission({ mode: 'readwrite' }).then(function (p) { folderReady = p === 'granted'; s.ov.remove(); }).catch(function () {}); });
        sbtn(box, t('folderOff'), function () { folderHandle = null; folderReady = false; idb('del'); s.ov.remove(); }, true);
      } else {
        sbtn(box, t('folderNone'), function () {
          window.showDirectoryPicker({ mode: 'readwrite', id: 'mgpro' }).then(function (h) { folderHandle = h; folderReady = true; idb('set', h); s.ov.remove(); }).catch(function () {});
        }, true);
      }
    }

    sect(box, t('storage'));
    var info = line(box, '…', 'font-size:13px;color:#cbd5e1;font-weight:400;margin-bottom:8px;');
    var refresh = function () {
      var parts = [];
      (navigator.storage && navigator.storage.estimate ? navigator.storage.estimate() : Promise.resolve({})).then(function (e) {
        if (e && e.usage != null) parts.push(t('storageUsing') + ' ' + fmtSize(e.usage));
        return window.caches ? caches.match(new URL('index.html', document.baseURI).href) : null;
      }).then(function (hit) { parts.push(hit ? t('offlineReady') : t('offlineNot')); info.textContent = parts.join(' · '); }).catch(function () { info.textContent = ''; });
    };
    refresh();
    sbtn(box, t('clearCache'), function () {
      if (!window.caches) return;
      caches.keys().then(function (ks) { return Promise.all(ks.filter(function (k) { return k.indexOf('mgpro-runtime') === 0; }).map(function (k) { return caches.delete(k); })); }).then(function () { toast(t('cleared')); refresh(); });
    }, true);

    sbtn(box, t('close'), function () { s.ov.remove(); }, true);
  }
  window.mgOpenMenu = openMenu;
  onReady(function () {
    if (!hasTools() && !isVipPage) return;
    var fab = document.createElement('button');
    fab.id = 'mg-fab'; fab.textContent = '⚡'; fab.setAttribute('aria-label', t('menu')); fab.title = t('menu');
    fab.style.cssText = 'position:fixed;left:14px;bottom:calc(env(safe-area-inset-bottom,0px) + 14px);z-index:99990;width:44px;height:44px;border-radius:50%;border:0;cursor:pointer;' +
      'font-size:20px;color:' + BTNTXT + ';background:' + GRAD + ';box-shadow:0 8px 22px ' + (VIPUI ? 'rgba(255,215,0,.4)' : 'rgba(124,58,237,.45)') + ';';
    fab.onclick = openMenu; document.body.appendChild(fab);
  });

  /* ---- remember last tool, follow phone theme  (deep links are handled by mg-deeplink.js) ---- */
  onReady(function () {
    if (!hasTools()) return;
    if ('IntersectionObserver' in window) {
      var io = new IntersectionObserver(function (entries) {
        entries.forEach(function (en) { if (en.isIntersecting) lsSet('mg_last_tool', en.target.id); });
      }, { rootMargin: '-40% 0px -50% 0px' });
      SECTIONS.forEach(function (id) { var el = document.getElementById(id); if (el) io.observe(el); });
    }
    if (!lsGet('mgp_theme') && window.matchMedia) {                 // no manual choice yet -> follow the phone
      var mq = window.matchMedia('(prefers-color-scheme: light)');
      var follow = function () {
        if (lsGet('mgp_theme') || typeof window.setTheme !== 'function') return;
        window.setTheme(mq.matches ? 'light' : 'dark');
        try { localStorage.removeItem('mgp_theme'); } catch (e) {}
      };
      follow();
      if (mq.addEventListener) mq.addEventListener('change', follow);
    }
  });

  /* =====================================================================
     ACCESSIBILITY: text size, high contrast, focus outlines, labels, shortcuts
     ===================================================================== */
  (function () {
    var st = document.createElement('style'); st.id = 'mg-a11y-extra';
    st.textContent =
      ':focus-visible { outline: 2px solid #a855f7; outline-offset: 2px; }\n' +
      '.mg-star { position:absolute; top:2px; right:4px; z-index:2; all:unset; cursor:pointer; padding:4px 6px; font-size:15px; line-height:1; opacity:.75; }\n' +
      '.mg-star:hover { opacity:1; } .tool-chip { position: relative; }';
    document.head.appendChild(st);
  })();
  try { localStorage.removeItem('mg_zoom'); localStorage.removeItem('mg_hc'); } catch (e) {}   // accessibility options were removed

  function accName(e) {
    var lab = e.id && document.querySelector('label[for="' + e.id + '"]'), wrap = e.closest && e.closest('label');
    return (e.getAttribute('aria-label') || e.getAttribute('aria-labelledby') || e.getAttribute('title') || (lab && lab.textContent.trim()) || (wrap && wrap.textContent.trim()) ||
            (/^(BUTTON|A)$/.test(e.tagName) ? e.textContent.trim() : '') || e.getAttribute('placeholder') || '').trim();
  }
  function labelPass() {
    Array.prototype.forEach.call(document.querySelectorAll('input,select,textarea,button,a[href]'), function (e) {
      if (e.type === 'hidden' || accName(e)) return;
      var g = (e.id || e.name || '').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[-_]+/g, ' ').trim();
      e.setAttribute('aria-label', g || (e.type === 'file' ? 'Choose file' : e.tagName.toLowerCase()));
    });
    Array.prototype.forEach.call(document.querySelectorAll('img:not([alt])'), function (i) { i.setAttribute('alt', ''); });
    Array.prototype.forEach.call(document.querySelectorAll('svg:not([aria-hidden]):not([role])'), function (v) { v.setAttribute('aria-hidden', 'true'); });
    ['ocrStatus', 'unlockStatus', 'cmpStatus', 'ppStatus', 'bgStatus', 'ocrTrStatus', 'sgCount'].forEach(function (id) {
      var e = document.getElementById(id); if (e && !e.getAttribute('aria-live')) { e.setAttribute('role', 'status'); e.setAttribute('aria-live', 'polite'); }
    });
  }
  onReady(function () {
    setTimeout(labelPass, 400);
    var tmr; if ('MutationObserver' in window) new MutationObserver(function () { clearTimeout(tmr); tmr = setTimeout(labelPass, 500); }).observe(document.body, { childList: true, subtree: true });
  });
  function allToolIds() { return SECTIONS.filter(function (id) { return id !== 'texttopdf' && document.getElementById(id); }); }
  function showShortcuts() {
    var s = sheet('mg-keys'), ids = allToolIds().slice(0, 9);
    line(s.box, t('shortcuts'), 'font-size:16px;font-weight:700;margin-bottom:10px;');
    [['Alt + M', t('menu')], ['?', t('shortcuts')], ['Esc', t('close')]].concat(ids.map(function (id, i) {
      var h = document.getElementById(id), nm = h ? h.textContent.replace(/BETA/, '').trim() : id; return ['Alt + ' + (i + 1), nm];
    })).forEach(function (r) { line(s.box, r[0] + '   —   ' + r[1], 'font-size:13px;font-weight:400;color:#cbd5e1;padding:6px 0;border-bottom:1px solid rgba(255,255,255,.06);'); });
    sbtn(s.box, t('close'), function () { s.ov.remove(); }, true);
  }
  document.addEventListener('keydown', function (e) {
    if (!hasTools()) return;
    if (e.key === 'Escape') { ['mg-menu', 'mg-keys', 'mg-share-modal', 'mg-tour'].forEach(removeEl); return; }
    if (e.altKey && !e.ctrlKey && !e.metaKey) {
      if (/^[1-9]$/.test(e.key)) { var id = allToolIds()[Number(e.key) - 1]; if (id) { e.preventDefault(); scrollToTool(id); } }
      else if (e.key.toLowerCase() === 'm') { e.preventDefault(); openMenu(); }
    } else if (e.key === '?' && !isEditable(e.target)) showShortcuts();
  });

  /* =====================================================================
     FAVOURITES (★ on any tool chip; pinned row on top)
     ===================================================================== */
  function favs() { try { return JSON.parse(lsGet('mg_fav') || '[]'); } catch (e) { return []; } }
  function buildFavs() {
    var grid = document.getElementById('allToolsGrid'); if (!grid) return;
    var wrap = document.getElementById('mgFavWrap');
    if (!wrap) {
      wrap = document.createElement('div'); wrap.id = 'mgFavWrap'; wrap.style.cssText = 'margin-top:22px;text-align:left;';
      var lbl = document.createElement('p'); lbl.textContent = t('fav'); lbl.style.cssText = 'font-size:11px;font-weight:800;letter-spacing:1px;text-transform:uppercase;color:#8b7cb8;margin-bottom:8px;';
      var row = document.createElement('div'); row.id = 'mgFavRow'; row.style.cssText = 'display:flex;gap:8px;overflow-x:auto;padding-bottom:4px;';
      wrap.appendChild(lbl); wrap.appendChild(row); grid.parentNode.insertBefore(wrap, grid);
    }
    var list = favs(), row2 = document.getElementById('mgFavRow'); row2.innerHTML = '';
    wrap.style.display = list.length ? 'block' : 'none';
    list.forEach(function (href) {
      var chip = grid.querySelector('.tool-chip[href="' + href + '"]'); if (!chip) return;
      var c = chip.cloneNode(true); var st = c.querySelector('.mg-star'); if (st) st.remove(); c.style.flex = '0 0 auto'; row2.appendChild(c);
    });
    Array.prototype.forEach.call(grid.querySelectorAll('.tool-chip'), function (chip) {
      var href = chip.getAttribute('href'), on = list.indexOf(href) > -1, star = chip.querySelector('.mg-star');
      if (!star) {
        star = document.createElement('button'); star.type = 'button'; star.className = 'mg-star'; chip.appendChild(star);
        star.addEventListener('click', function (e) {
          e.preventDefault(); e.stopPropagation(); var l = favs(), i = l.indexOf(href);
          if (i > -1) l.splice(i, 1); else l.push(href); lsSet('mg_fav', JSON.stringify(l)); buildFavs();
        });
      }
      star.textContent = on ? '★' : '☆'; star.setAttribute('aria-label', (on ? 'Remove from favourites: ' : 'Add to favourites: ') + (chip.textContent || '').replace(/[★☆]/g, '').trim()); star.style.color = on ? '#fbbf24' : 'inherit';
    });
  }
  onReady(function () { if (hasTools()) buildFavs(); });
  document.addEventListener('mgtools-ready', function () { if (hasTools()) buildFavs(); });

  /* =====================================================================
     FIRST-RUN TOUR (once, only for brand-new visitors)
     ===================================================================== */
  window.addEventListener('load', function () {
    if (!hasTools() || window.__mgIntroShown || lsGet('mg_tour_done') || lsGet('mg_feedback_done') === 'true' || lsGet('mgp_recent_tools') || location.hash || /[?&](shared|tool)=/.test(location.search)) return;
    setTimeout(function () {
      var steps = [['🔒 Private by design', 'Your files are processed on your device. They are not uploaded.'],
                   ['📥 Easy to start', 'Drop files anywhere, paste an image with Ctrl+V, or use "Share → MG Pro" from your gallery.'],
                   ['📲 Works offline', 'Install the app (browser menu → Install, or Add to Home Screen) and your tools work without internet.']], i = 0;
      var s = sheet('mg-tour'), body = document.createElement('div'); s.box.appendChild(body);
      function paint() {
        body.innerHTML = ''; line(body, steps[i][0], 'font-size:18px;font-weight:700;margin-bottom:8px;'); line(body, steps[i][1], 'font-size:14px;font-weight:400;color:#cbd5e1;margin-bottom:16px;line-height:1.5;');
        line(body, (i + 1) + ' / ' + steps.length, 'font-size:12px;color:#9ca3af;text-align:center;margin-bottom:10px;');
        sbtn(body, i === steps.length - 1 ? t('gotIt') : 'Next', function () { if (i === steps.length - 1) { lsSet('mg_tour_done', '1'); s.ov.remove(); } else { i++; paint(); } });
        if (i < steps.length - 1) sbtn(body, 'Skip', function () { lsSet('mg_tour_done', '1'); s.ov.remove(); }, true);
      }
      paint(); lsSet('mg_tour_done', '1');
    }, 1800);
  });

  /* =====================================================================
     RATING PROMPT (soft: after 3 finished tasks, instead of an instant redirect)
     ===================================================================== */
  window.mgAskRating = function () {
    if (lsGet('mg_feedback_done') === 'true') return;
    var n = Number(lsGet('mg_uses') || 0) + 1; lsSet('mg_uses', String(n));
    if (n < 3 || Date.now() < Number(lsGet('mg_rate_snooze') || 0) || Number(lsGet('mg_rate_later') || 0) >= 3) return;
    onReady(function () {
      makeBar('mg-rate-bar', t('rateQ'), 'linear-gradient(135deg,#7c3aed,#4f46e5)', 'bottom', [
        { label: t('rate'), fn: function () { removeEl('mg-rate-bar'); location.href = 'index (2).html'; } },
        { label: t('later'), fn: function () { removeEl('mg-rate-bar'); lsSet('mg_rate_snooze', String(Date.now() + 7 * 24 * 3600 * 1000)); lsSet('mg_rate_later', String(Number(lsGet('mg_rate_later') || 0) + 1)); } }]);
    });
  };
})();

/* Extra feature loader: makes tool pages count conversions, hold downloads for a tap (manual download) and
   read more file types in the PDF Reader. Index pages already include these files; this covers the rest. */
(function () {
  if (/(admin|maintenance)\.html$/i.test(location.pathname)) return;
  var chain = [];
  if (!window.MGHEIC && !document.querySelector('script[src*="mg-heic.js"]')) chain.push('mg-heic.js');
  if (!window.MGW && !document.querySelector('script[src*="mg-wrapped.js"]')) chain.push('mg-wrapped.js');
  if (!window.MGDL && !document.querySelector('script[src*="mg-dl.js"]')) chain.push('mg-dl.js');
  if (!window.MGReader && !document.querySelector('script[src*="mg-reader.js"]') && document.getElementById('prFileInput')) chain.push('mg-reader.js');
  (function next() {
    var f = chain.shift(); if (!f) return;
    var s = document.createElement('script'); s.src = f; s.onload = s.onerror = next;
    (document.head || document.documentElement).appendChild(s);
  })();
})();

/* ============================================================================
   PULL-TO-REFRESH (installed PWA only) — glass orb from mg-orb.js.
   Main site = purple orb, VIP site = original rainbow orb.
   Pull down at the top of any page; release past the threshold to reload. A full-screen dark cover with the orb
   stays up until the new page has loaded, so the screen never flashes white.
   Never clears localStorage / IndexedDB / saved stats. Test in a normal tab with ?ptr=1 on the URL.
   ========================================================================== */
(function () {
  'use strict';
  var mm = function (m) { return window.matchMedia && window.matchMedia('(display-mode: ' + m + ')').matches; };
  var standalone = mm('standalone') || mm('fullscreen') || mm('minimal-ui') || mm('window-controls-overlay') || window.navigator.standalone === true;
  var force = /[?&]ptr=1/.test(location.search);
  if ((!standalone && !force) || /(admin|maintenance)\.html$/i.test(location.pathname)) return;
  var D = document, SIZE = 170, THRESH = 70, MAXPULL = 150, orb = null;
  function isVip() { return !!D.querySelector('.vip-content,.vip-stats'); }
  function purple() { return isVip() ? 0 : 1; }
  function needOrb(cb) {
    if (window.MGOrb) return cb();
    var s = D.createElement('script'); s.src = 'mg-orb.js'; s.onload = cb; s.onerror = function () { cb(); };
    (D.head || D.documentElement).appendChild(s);
  }
  var st = D.createElement('style');
  st.textContent = 'html{overscroll-behavior-y:contain}#mgPtr{position:fixed;left:50%;top:env(safe-area-inset-top,0px);width:' + SIZE + 'px;height:' + SIZE + 'px;margin-left:-' + SIZE / 2 + 'px;z-index:2147482000;pointer-events:none;opacity:0;will-change:transform,opacity;transform:translateY(-' + SIZE + 'px)}#mgPtr canvas{width:100%;height:100%;display:block}#mgPtr i{position:absolute;inset:44px;border-radius:50%;background:conic-gradient(from 0deg,#c4b5fd,#7c3aed,#a78bfa,#c4b5fd);animation:mgptrspin 1s linear infinite;-webkit-mask:radial-gradient(circle,transparent 58%,#000 60%);mask:radial-gradient(circle,transparent 58%,#000 60%)}@keyframes mgptrspin{to{transform:rotate(360deg)}}';
  D.head.appendChild(st);
  var box = D.createElement('div'); box.id = 'mgPtr'; box.setAttribute('aria-hidden', 'true');
  var cv = D.createElement('canvas'), dpr = Math.min(window.devicePixelRatio || 1, 2); cv.width = cv.height = Math.round(SIZE * dpr);
  function mount() { if (!box.parentNode) D.body.appendChild(box); }
  if (D.body) mount(); else D.addEventListener('DOMContentLoaded', mount);
  needOrb(function () {
    try { orb = window.MGOrb && window.MGOrb.make(cv); } catch (e) { orb = null; }
    if (orb) box.appendChild(cv); else box.appendChild(D.createElement('i'));
  });

  var sy = 0, sx = 0, pulling = false, armed = false, busy = false, dist = 0, ready = false;
  function atTop() { return (window.pageYOffset || D.documentElement.scrollTop || 0) <= 0; }
  function blocked(t) {
    if (busy || !atTop()) return true;
    if (D.body.classList.contains('modal-open') || D.getElementById('mgwRoot') || D.getElementById('mgOrbCover')) return true;
    for (var e = t; e && e !== D.body && e.nodeType === 1; e = e.parentElement) {
      if (e.hasAttribute && e.hasAttribute('data-no-ptr')) return true;
      var tg = e.tagName; if (tg === 'CANVAS' || tg === 'TEXTAREA' || tg === 'SELECT' || (tg === 'INPUT' && e.type === 'range')) return true;
      var cs = getComputedStyle(e);
      if (cs.position === 'fixed') return true;
      if ((cs.overflowY === 'auto' || cs.overflowY === 'scroll') && e.scrollHeight > e.clientHeight + 2 && e.scrollTop > 0) return true;
    }
    return false;
  }
  function show(d, immediate) {
    var p = Math.min(1, d / THRESH);
    box.style.transition = immediate ? 'none' : 'transform .28s cubic-bezier(.2,.8,.2,1),opacity .28s';
    box.style.transform = 'translateY(' + (d + 56 - SIZE / 2) + 'px) scale(' + (0.4 + 0.6 * p).toFixed(3) + ')';
    box.style.opacity = String(Math.min(1, d / 46));
    if (orb && !busy) orb.draw(p * 2.1, 1, purple());
  }
  function hide() { box.style.transition = 'transform .28s ease-in,opacity .28s'; box.style.transform = 'translateY(-' + SIZE + 'px) scale(.4)'; box.style.opacity = '0'; }
  function refresh() {
    busy = true; var t0 = performance.now(), tn = purple(), bg = window.MGOrb ? window.MGOrb.bg(isVip()) : '#05070f';
    try { sessionStorage.setItem('mg_ptr_reload', JSON.stringify({ t: Date.now(), tint: tn, bg: bg })); } catch (e) {}
    if (window.MGOrb) { window.MGOrb.cover({ bg: bg, tint: tn, fade: true, phase: 2.1 }); setTimeout(function () { box.style.opacity = '0'; }, 260); }
    else { show(THRESH, false); box.style.opacity = '1'; }
    var go = function () { try { location.reload(); } catch (e) { location.href = location.href; } };
    var done = false, fin = function () { if (!done) { done = true; setTimeout(go, Math.max(0, 900 - (performance.now() - t0))); } };
    try { if (navigator.serviceWorker && navigator.serviceWorker.getRegistration) { navigator.serviceWorker.getRegistration().then(function (r) { return r && r.update(); }).then(fin, fin); setTimeout(fin, 900); } else fin(); } catch (e) { fin(); }
  }
  D.addEventListener('touchstart', function (e) {
    armed = false; pulling = false; if (e.touches.length !== 1 || blocked(e.target)) return;
    sy = e.touches[0].clientY; sx = e.touches[0].clientX; armed = true; dist = 0; ready = false;
  }, { passive: true });
  D.addEventListener('touchmove', function (e) {
    if (!armed) return; var dy = e.touches[0].clientY - sy, dx = e.touches[0].clientX - sx;
    if (!pulling) { if (dy < 8) { if (dy < -8 || Math.abs(dx) > 14) armed = false; return; } if (Math.abs(dx) > dy) { armed = false; return; } if (!atTop()) { armed = false; return; } pulling = true; mount(); }
    if (e.cancelable) e.preventDefault();
    dist = MAXPULL * (1 - 1 / (dy / (MAXPULL * 1.15) + 1)); show(dist, true);
    var r = dist >= THRESH; if (r !== ready) { ready = r; try { if (r && navigator.vibrate) navigator.vibrate(10); } catch (x) {} }
  }, { passive: false });
  function end() { if (!armed) return; armed = false; if (!pulling) return; pulling = false; if (ready) refresh(); else hide(); }
  D.addEventListener('touchend', end, { passive: true });
  D.addEventListener('touchcancel', function () { if (pulling) { pulling = false; armed = false; hide(); } }, { passive: true });
})();
