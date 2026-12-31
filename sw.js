const C = 'freifahrt-v23', F = ['./', 'index.html', 'app.css', 'app.js', 'crew.js', 'funk.js', 'anruf.js', 'radio.js', 'ziele.js', 'treffen.js', 'kueche.js', 'paket.js', 'fern.js', 'tour.js', 'treff.js', 'hoehe.js', 'touren.js', 'hoehe-werk.js', 'qr.js', 'vendor/qrcode.js', 'vendor/jsqr.js', 'sicher.js', 'werk.js', 'runden.js', 'basis.bin', 'funk-tor.js', 'vendor/gtcrn.js', 'vendor/gtcrn.wasm', 'karte.js', 'orte.js', 'navi.js', 'vendor/overpass.css', 'vendor/protomaps-leaflet.js', 'vendor/leaflet.js', 'vendor/leaflet.css', 'vendor/mgrs.js', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png'];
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
/* Höhen ändern sich nicht: zuerst aus dem Speicher, sonst holen. Eigener Speicher, höchstens 400 Stücke (etwa 30 MB). */
const HK = 'hoehe-1';
async function hoehe(req) {
  const m = req.url.match(/\/(\d+\/\d+\/\d+)\.webp$/); if (!m) return fetch(req); const key = 'https://hoehe.lokal/' + m[1], c = await caches.open(HK), h = await (await caches.open('gebiete-1')).match(key) || await c.match(key); if (h) return h;
  const r = await fetch(req); if (r.ok) { await c.put(key, r.clone()).catch(() => {}); if (Math.random() < .05) { const k = await c.keys(); await Promise.all(k.slice(0, Math.max(0, k.length - 400)).map(x => c.delete(x))); } } return r;
}
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith('freifahrt-') && x !== C).map(x => caches.delete(x)))).then(() => clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.cache === 'no-store') return;
  if (e.request.method === 'GET' && e.request.url.startsWith('https://tiles.openfreemap.org/planet')) return e.respondWith(karte(e.request));
  if (e.request.method === 'GET' && e.request.url.startsWith('https://tiles.mapterhorn.com/')) return e.respondWith(hoehe(e.request));
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(fetch(e.request).then(r => { if (r.ok) { const k = r.clone(); caches.open(C).then(c => c.put(e.request, k)); } return r; }).catch(() => caches.match(e.request, {ignoreSearch: true})));
});

/* Anruf bei geschlossener App: Die Mitteilung kommt leer an, wer anruft fragt das Handy selbst ab */
const klDaten = () => new Promise(ok => { const q = indexedDB.open('freifahrt', 1); q.onupgradeneeded = () => q.transaction.abort(); q.onerror = () => ok(null); q.onsuccess = () => { const r = q.result.transaction('kv').objectStore('kv').get('klingel'); r.onsuccess = () => { q.result.close(); ok(r.result); }; r.onerror = () => ok(null); }; });
const klRpc = async (k, n, body) => { const r = await fetch(k.url + '/rest/v1/rpc/' + n, {method: 'POST', cache: 'no-store', headers: {apikey: k.key, 'Content-Type': 'application/json'}, body: JSON.stringify({g: k.g, ...body})}); if (!r.ok) throw Error(r.status); const t = await r.text(); return t ? JSON.parse(t) : null; };
async function klingelt() {
  const k = await klDaten().catch(() => null); let r = null; for (let i = 0; i < 2 && k?.g && !r; i++) try { r = await klRpc(k, 'klingel_wer'); } catch { await new Promise(f => setTimeout(f, 600)); }
  const W = await clients.matchAll({type: 'window', includeUncontrolled: true}), offen = W.some(w => w.visibilityState === 'visible'), icon = 'icon-192.png'; W.forEach(w => w.postMessage({klingel: 'da'}));
  const zeig = (t, o) => registration.showNotification(t, {icon, badge: icon, tag: 'ruf', lang: 'de', ...o});
  if (!r || r.stand === 'ruft') return zeig(r ? r.name + ' ruft an' : 'Freifahrt-Anruf', {body: 'Tippen zum Annehmen', renotify: !offen, silent: offen, requireInteraction: true, ...(offen ? {} : {vibrate: [600, 300, 600, 300, 600, 300, 600]}), data: {id: r?.id}, actions: [{action: 'ja', title: 'Annehmen'}, {action: 'nein', title: 'Ablehnen'}]});
  if (r.stand === 'test') return zeig('Testanruf', {body: 'Klappt! So meldet sich ein Anruf.', renotify: true, vibrate: [600, 300, 600]});
  return zeig(r.stand === 'auf' ? 'Verpasster Anruf' : 'Anruf beendet', {body: r.name, silent: offen, data: {liste: 1}});
}
self.addEventListener('push', e => e.waitUntil(klingelt()));
self.addEventListener('notificationclick', e => { e.notification.close(); e.waitUntil((async () => {
  const d = e.notification.data || {}; if (e.action === 'nein') { const k = await klDaten(); return k && d.id && klRpc(k, 'klingel_ab', {a: d.id}); }
  const ja = e.action === 'ja' ? 'ja' : 'da', w = (await clients.matchAll({type: 'window'}))[0]; if (w) { await w.focus().catch(() => {}); return w.postMessage({klingel: ja}); }
  return clients.openWindow('./index.html?ruf=' + ja + (d.liste ? '#crew' : '#karte'));
})()); });
