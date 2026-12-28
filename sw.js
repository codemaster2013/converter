/* MediaGrabber Pro – service worker
   DATA SAFETY: this worker only ever deletes its own 'mgpro-*' FILE caches. User stats, VIP flag and
   Wrapped data live in localStorage + IndexedDB, which no deploy or version bump touches.
   Bump CACHE_VERSION whenever you change any file, so users get the update. */
const CACHE_VERSION = 'v55';
const CORE_CACHE = 'mgpro-core-' + CACHE_VERSION;
const RUNTIME_CACHE = 'mgpro-runtime-' + CACHE_VERSION;
const SHARE_CACHE = 'mgpro-share';          // files received through "Share to MG Pro"
const RUNTIME_MAX_ENTRIES = 200;

// Relative paths so it works at a domain root (Vercel) AND a sub-path (GitHub Pages /converter/)
const CORE_ASSETS = [
  './', './index.html', './index (2).html', './index (3).html', './index (4).html', './index (5).html',
  './offline.html', './disclaimer.html', './maintenance.html', './maintenance.config.js', './mg-maint-guard.js', './pwa.js', './mg-maint.js', './mg-libs.js', './mg-deeplink.js', './mg-intro.js', './mg-wrapped.js', './mg-orb.js', './mg-assistant.js', './sitemap.xml', './mg-heic.js', './mg-push.js', './mg-vip-beta.js', './heic-decode.html', './mg-dl.js', './mg-reader.js', './mg-appicon.js', './mg-icons.js', './tools.js', './site.webmanifest',
  './lib-pdf.min.js', './lib-pdf.worker.min.js', './lib-pdf-lib.min.js', './lib-jszip.min.js', './lib-jspdf.umd.min.js', './lib-qrcode.min.js', './lib-docconv.js', './lib-pdfcrypt.js',
  './lib-firebase-app.js', './lib-firebase-database.js',
  './favicon.ico', './favicon-16x16.png', './favicon-32x32.png', './favicon-48x48.png',
  './apple-touch-icon.png', './android-chrome-192x192.png', './android-chrome-512x512.png',
  './android-chrome-maskable-192x192.png', './android-chrome-maskable-512x512.png'
];

// Live data: never cache (feedback / VIP checks etc.)
const NETWORK_ONLY_HOSTS = ['firebaseio.com', 'firebasedatabase.app', 'supabase.co', 'google-analytics.com', 'googletagmanager.com'];

// Large, rarely-changing files (OCR engine/language data): cache-first so they are downloaded only once
const BIG_FILES = /traineddata|tessdata|tesseract-core|\.wasm(\.js)?(\?|$)|worker\.min\.js|\/lib-[^/]*$/i;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CORE_CACHE)
      .then((cache) => Promise.allSettled(CORE_ASSETS.map((url) => cache.add(url))))
      // No skipWaiting() here: an update waits until the person taps "Update" (see SKIP_WAITING message below)
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys.filter((k) => k.indexOf('mgpro-') === 0 && k !== CORE_CACHE && k !== RUNTIME_CACHE && k !== SHARE_CACHE).map((k) => caches.delete(k))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  if (event.data === 'SKIP_WAITING') self.skipWaiting();

  // Admin flipped the maintenance switch: purge every cache and re-install,
  // so a returning PWA visitor gets the new mode instead of a cached page.
  if (event.data && event.data.type === 'MG_MAINT_FLIP') {
    event.waitUntil(
      caches.keys()
        .then((keys) => Promise.all(keys.filter((k) => k.indexOf('mgpro-') === 0 && k !== SHARE_CACHE).map((k) => caches.delete(k))))
        .then(() => self.registration.update())
        .catch(() => {})
    );
  }
});

// Owner updates sent from the private admin page (Settings -> Send updates must be ON for the user to get these).
// The app icon the user picked (saved by mg-appicon.js). Falls back to Classic.
function chosenIcon() {
  return new Promise((resolve) => {
    const done = (id) => resolve('appicon-' + (/^[a-z]+$/.test(id || '') ? id : 'classic') + '-icon-192.png');
    try {
      const rq = indexedDB.open('mgp-prefs', 1);
      rq.onupgradeneeded = () => rq.result.createObjectStore('kv');
      rq.onerror = () => done();
      rq.onsuccess = () => {
        const db = rq.result;
        const get = db.transaction('kv').objectStore('kv').get('appicon');
        get.onsuccess = () => { db.close(); done(get.result); };
        get.onerror = () => { db.close(); done(); };
      };
    } catch (e) { done(); }
  });
}

self.addEventListener('push', (event) => {
  let d = {};
  try { d = event.data ? event.data.json() : {}; } catch (e) { d = { body: event.data ? event.data.text() : '' }; }
  const title = String(d.title || 'MediaGrabber Pro').slice(0, 80);
  event.waitUntil(chosenIcon().then((icon) => self.registration.showNotification(title, {
    body: String(d.body || '').slice(0, 240),
    icon: icon,
    badge: 'badge-96.png',
    tag: String(d.tag || 'mgp-update'),
    data: { url: String(d.url || '') }
  })));
});

// Tap on a notification -> open the page it points to (same site only) or just focus the app
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  let target = self.registration.scope;
  try {
    const u = new URL((event.notification.data && event.notification.data.url) || '', self.registration.scope);
    if (u.origin === self.location.origin) target = u.href;
  } catch (e) {}
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      for (const c of list) {
        if ('focus' in c) { if (target !== self.registration.scope && 'navigate' in c) { try { c.navigate(target); } catch (e) {} } return c.focus(); }
      }
      return self.clients.openWindow(target);
    })
  );
});

function trimCache(name, max) {
  caches.open(name).then((cache) => cache.keys().then((keys) => {
    if (keys.length > max) return Promise.all(keys.slice(0, keys.length - max).map((k) => cache.delete(k)));
  })).catch(() => {});
}

function putInCache(cacheName, request, response) {
  // cache good responses and opaque CDN <script> responses; ignore partial (206) / errors
  if (!response || (response.status !== 200 && response.type !== 'opaque')) return;
  const copy = response.clone();
  caches.open(cacheName).then((c) => c.put(request, copy)).then(() => trimCache(cacheName, RUNTIME_MAX_ENTRIES)).catch(() => {});
}

// Share target: receives files from the system "Share" sheet, stores them, opens the app
async function handleShare(request) {
  const scope = self.registration.scope;
  try {
    const form = await request.formData();
    const files = form.getAll('files').filter((f) => typeof f === 'object' && f && 'name' in f);
    const cache = await caches.open(SHARE_CACHE);
    await Promise.all((await cache.keys()).map((k) => cache.delete(k)));
    await Promise.all(files.map((f, i) => cache.put(
      new URL('shared/' + i, scope).href,
      new Response(f, { headers: { 'Content-Type': f.type || 'application/octet-stream', 'X-Name': encodeURIComponent(f.name) } })
    )));
    return Response.redirect(new URL('./?shared=' + files.length, scope).href, 303);
  } catch (err) {
    return Response.redirect(new URL('./', scope).href, 303);
  }
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  const url = new URL(req.url);

  if (req.method === 'POST' && url.pathname.endsWith('/share-target')) {
    event.respondWith(handleShare(req));
    return;
  }

  if (req.method !== 'GET') return;
  if (req.headers.has('range')) return;
  if (!/^https?:$/.test(url.protocol)) return;
  if (NETWORK_ONLY_HOSTS.some((h) => url.hostname.endsWith(h))) return;

  // Pages: network first (always fresh when online), cached copy / offline page when offline
  if (req.mode === 'navigate') { const isMaint = url.pathname.slice(-17) === '/maintenance.html';
    event.respondWith(
      fetch(req)
        .then((res) => { if (!isMaint) putInCache(CORE_CACHE, req, res); return res; })
        .catch(() =>
          caches.match(req, { ignoreSearch: true })
            .then((hit) => hit || (isMaint ? caches.match('./maintenance.html') : caches.match('./index.html')))
            .then((hit) => hit || caches.match('./offline.html'))
        )
    );
    return;
  }

  // OCR engine / language data: cache first (download once)
  if (BIG_FILES.test(req.url)) {
    event.respondWith(
      caches.match(req).then((cached) => cached || fetch(req).then((res) => { putInCache(RUNTIME_CACHE, req, res); return res; }))
    );
    return;
  }

  // Our own scripts and manifests: network first, so a change shows on the very next visit (cached copy only when offline)
  if (url.origin === self.location.origin && /\.(js|webmanifest)$/i.test(url.pathname)) {
    event.respondWith(
      fetch(req, { cache: 'no-cache' })
        .then((res) => { putInCache(RUNTIME_CACHE, req, res); return res; })
        .catch(() => caches.match(req).then((hit) => hit || caches.match(req, { ignoreSearch: true })))
    );
    return;
  }

  // Everything else (own files + CDN libraries, fonts): cached copy now, refresh in background
  event.respondWith(
    caches.match(req).then((cached) => {
      const network = fetch(req)
        .then((res) => { putInCache(RUNTIME_CACHE, req, res); return res; })
        .catch(() => cached);
      return cached || network;
    })
  );
});
