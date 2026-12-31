const C = 'freifahrt-v19', F = ['./', 'index.html', 'app.css', 'app.js', 'crew.js', 'funk.js', 'anruf.js', 'radio.js', 'ziele.js', 'treffen.js', 'kueche.js', 'paket.js', 'fern.js', 'tour.js', 'treff.js', 'sicher.js', 'werk.js', 'runden.js', 'basis.bin', 'funk-tor.js', 'vendor/gtcrn.js', 'vendor/gtcrn.wasm', 'karte.js', 'orte.js', 'navi.js', 'vendor/overpass.css', 'vendor/protomaps-leaflet.js', 'vendor/leaflet.js', 'vendor/leaflet.css', 'vendor/mgrs.js', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(C).then(c => c.addAll(F)).then(() => skipWaiting())));
/* Kartendaten: immer frisch holen, ohne Netz aus dem Speicher. Schlüssel ohne Datenversion, höchstens 3000 Stücke. */
const K = 'karte-1';
async function karte(req) {
  const m = req.url.match(/\/(\d+\/\d+\/\d+)\.pbf$/), key = 'https://karte.lokal/' + (m ? m[1] : 'index'), c = await caches.open(K);
  try {
    const r = await fetch(req);
    if (r.ok) { await c.put(key, r.clone()).catch(() => {}); if (Math.random() < .02) { const k = await c.keys(); await Promise.all(k.filter(x => !x.url.endsWith('index')).slice(0, Math.max(0, k.length - 3000)).map(x => c.delete(x))); } }
    return r;
  } catch (e) { const h = await (await caches.open('gebiete-1')).match(key) || await c.match(key); if (h) return h; throw e; }
}
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith('freifahrt-') && x !== C).map(x => caches.delete(x)))).then(() => clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.cache === 'no-store') return;
  if (e.request.method === 'GET' && e.request.url.startsWith('https://tiles.openfreemap.org/planet')) return e.respondWith(karte(e.request));
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(fetch(e.request).then(r => { if (r.ok) { const k = r.clone(); caches.open(C).then(c => c.put(e.request, k)); } return r; }).catch(() => caches.match(e.request, {ignoreSearch: true})));
});
