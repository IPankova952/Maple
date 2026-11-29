/* Service worker: офлайн-робота та фонові нагадування. */
const CACHE = 'maple-v1';
const ASSETS = ['./', 'index.html', 'css/style.css', 'js/data.js', 'js/app.js', 'manifest.webmanifest', 'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE && k !== 'maple-state').map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
/* Мережа першою, кеш — при відсутності зв’язку */
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(
    fetch(e.request).then((r) => { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); return r; })
      .catch(() => caches.match(e.request, { ignoreSearch: true }).then((r) => r || caches.match('index.html')))
  );
});

const pad = (n) => String(n).padStart(2, '0');
const today = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };

async function maybeRemind() {
  const c = await caches.open('maple-state');
  const r = await c.match('state.json');
  if (!r) return;
  const st = await r.json();
  const t = today();
  if (!st.on || st.done === t || st.notified === t) return;
  const [h, m] = (st.time || '20:00').split(':').map(Number);
  const now = new Date();
  if (now.getHours() * 60 + now.getMinutes() < h * 60 + m) return;
  st.notified = t;
  await c.put('state.json', new Response(JSON.stringify(st), { headers: { 'Content-Type': 'application/json' } }));
  await self.registration.showNotification('Як ви сьогодні? 🍁', {
    body: 'Знайдіть 1 хвилину для щоденного чек-іну.', icon: 'icons/icon-192.png', badge: 'icons/icon-192.png', tag: 'maple-daily', data: { url: '#/checkin' },
  });
  const cl = await self.clients.matchAll();
  cl.forEach((x) => x.postMessage({ type: 'notified', date: t }));
}
self.addEventListener('periodicsync', (e) => { if (e.tag === 'maple-daily') e.waitUntil(maybeRemind()); });

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = new URL(e.notification.data?.url || '#/home', self.registration.scope).href;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((cl) => {
    for (const c of cl) { if ('focus' in c) { c.navigate(url).catch(() => {}); return c.focus(); } }
    return self.clients.openWindow(url);
  }));
});
