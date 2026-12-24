// Keeps the map usable without a signal. The page and the snow data come fresh from the network when there is one.
const C = 'ski-map-v2', ALL = ["./", "manifest.webmanifest", "icon-180.png", "icon-192.png", "icon-512.png", "data/conditions.json", "data/depth.json", "data/huts.json", "data/ski.json", "data/terrain.json", "index.html", "js/app.js", "js/controls.js", "js/freeride.js", "js/models.js", "js/piste.js", "js/router.js", "js/scene.js", "vendor/inter.woff2", "vendor/three.module.min.js"];
self.addEventListener('install', e => e.waitUntil(caches.open(C).then(c => c.addAll(ALL)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n !== C && n.startsWith('ski-map')).map(n => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  const keep = r => { if (r.ok) { const c = r.clone(); e.waitUntil(caches.open(C).then(k => k.put(u.pathname, c))); } return r; }, old = () => caches.match(u.pathname, { ignoreSearch: true });
  if (/vendor|terrain\.json|icon-/.test(u.pathname)) return e.respondWith(old().then(r => r || fetch(e.request).then(keep)));
  e.respondWith(new Promise((ok, no) => { let done = 0; const t = setTimeout(() => old().then(r => { if (r && !done) { done = 1; ok(r); } }), 3000); fetch(e.request, { cache: 'no-cache' }).then(keep).then(r => { clearTimeout(t); if (!done) { done = 1; ok(r); } }, x => { clearTimeout(t); if (!done) old().then(r => r ? ok(r) : no(x)); }); }));
});
