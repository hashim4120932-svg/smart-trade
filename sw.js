const CACHE_NAME = 'smart-trade-v4';
const APP_SHELL = [
  './index.html',
  './',
  './manifest.json',
  './icon-192.png',
  './icon-512.png'
];

function absUrl(path) {
  return new URL(path, self.registration.scope).href;
}

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      await Promise.allSettled(
        APP_SHELL.map(async (item) => {
          try {
            const url = absUrl(item);
            const res = await fetch(url, { cache: 'reload' });
            if (res && res.ok) {
              await cache.put(url, res.clone());
              if (item === './index.html') {
                await cache.put(absUrl('./'), res.clone());
              }
            }
          } catch (_) {
            // Skip failed individual asset so install still completes
          }
        })
      );
    })
  );
  self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

function refreshInBackground(url) {
  return fetch(url, { cache: 'no-store' })
    .then(async (res) => {
      if (res && res.ok) {
        const cache = await caches.open(CACHE_NAME);
        await cache.put(absUrl('./index.html'), res.clone());
        await cache.put(absUrl('./'), res.clone());
      }
      return res;
    })
    .catch(() => null);
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;

  const isDoc =
    req.mode === 'navigate' ||
    req.destination === 'document' ||
    req.url.endsWith('/index.html') ||
    req.url.endsWith('/smart-trade/') ||
    req.url.endsWith('/');

  if (isDoc) {
    e.respondWith(
      (async () => {
        const cache = await caches.open(CACHE_NAME);
        const indexUrl = absUrl('./index.html');
        const rootUrl = absUrl('./');
        const cached =
          (await cache.match(req, { ignoreSearch: true })) ||
          (await cache.match(indexUrl, { ignoreSearch: true })) ||
          (await cache.match(rootUrl, { ignoreSearch: true }));

        if (cached) {
          // Instant open offline & on slow 4G; silently refresh in background
          e.waitUntil(refreshInBackground(indexUrl));
          return cached;
        }

        // First-ever visit with empty cache: fetch with 8s timeout fallback
        const netPromise = fetch(req).then(async (res) => {
          if (res && res.ok) {
            await cache.put(indexUrl, res.clone());
            await cache.put(rootUrl, res.clone());
          }
          return res;
        });

        try {
          return await netPromise;
        } catch (_) {
          return new Response(
            '<!DOCTYPE html><html lang="ar" dir="rtl"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>التاجر الذكي</title><body style="font-family:Tahoma,Arial;text-align:center;padding:40px;background:#f4f7f6;color:#0f172a"><h2>لا يوجد اتصال بالإنترنت</h2><p>يرجى الاتصال بالإنترنت لفتح التطبيق مرة واحدة فقط لحفظه على جهازك، وبعدها سيعمل بدون إنترنت.</p><button onclick="location.reload()" style="padding:12px 24px;background:#0f766e;color:#fff;border:none;border-radius:8px;font-size:16px">إعادة المحاولة</button></body></html>',
            { headers: { 'Content-Type': 'text/html; charset=utf-8' } }
          );
        }
      })()
    );
    return;
  }

  e.respondWith(
    caches.match(req, { ignoreSearch: true }).then((cached) => {
      if (cached) return cached;
      return fetch(req).then((res) => {
        if (res && res.ok && req.url.startsWith(self.location.origin)) {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
        }
        return res;
      }).catch(() => caches.match(absUrl('./index.html')));
    })
  );
});
