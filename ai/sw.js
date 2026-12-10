// Reski Assistant service worker: app shell cache (works offline) + notification clicks.
const CACHE = 'reski-shell-v2';

self.addEventListener('install', (e) => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(['./', './manifest.webmanifest', './icon.svg', './icon-192.png']).catch(() => {})));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    (async () => {
      for (const k of await caches.keys()) if (k !== CACHE) await caches.delete(k);
      await self.clients.claim();
    })(),
  );
});

// Same-origin GET only. Page loads: network first (so new deploys show up), cached copy when offline.
// Hashed build files: cache first. Calls to the AI API are never touched.
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (req.mode === 'navigate') {
    e.respondWith(
      // no-store: skip the browser's own HTTP cache so a new deploy shows up on the very next open
      fetch(req.url, { cache: 'no-store', credentials: 'same-origin' })
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put('./', copy));
          }
          return res;
        })
        .catch(() => caches.match('./')),
    );
    return;
  }

  const hashed = url.pathname.includes('/assets/'); // file names change with every build, safe to keep forever
  const fromNet = () =>
    fetch(req, hashed ? undefined : { cache: 'no-store' }).then((res) => {
      if (res.ok) {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(req, copy));
      }
      return res;
    });
  e.respondWith(hashed ? caches.match(req).then((hit) => hit || fromNet()) : fromNet().catch(() => caches.match(req)));
});

// Tapping a notification opens the app on the chat it is about.
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const chatId = e.notification.data && e.notification.data.chatId;
  e.waitUntil(
    (async () => {
      const list = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      for (const c of list) {
        if ('focus' in c) {
          await c.focus();
          c.postMessage({ type: 'open-chat', id: chatId });
          return;
        }
      }
      await self.clients.openWindow('./' + (chatId ? '#c=' + chatId : ''));
    })(),
  );
});
