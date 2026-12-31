'use strict';
/* Freifahrt v23. Alle Daten bleiben auf dem Gerät (IndexedDB), außer was du in crew.js selbst teilst.
   Punkt = [lat, lon, höhe|null, zeit in ms, 1 = Lücke davor] */
const PREVIEW = self !== top || new URLSearchParams(location.search).has('demo');
const NATIV = self.FreifahrtNativ; // nur in der Android-App vorhanden
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt()};`);
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const nf = (n, d = 0) => n.toLocaleString('de-DE', {minimumFractionDigits: d, maximumFractionDigits: d});
const KINDS = {auto: 'Auto', motorrad: 'Motorrad', rad: 'Rad', lauf: 'Laufen', gehen: 'Wandern'};
const motor = k => k === 'auto' || k === 'motorrad';
const foot = k => k === 'lauf' || k === 'gehen';
const hms = ms => { const s = Math.max(0, Math.round(ms / 1000)), h = s / 3600 | 0, m = s % 3600 / 60 | 0, r = String(s % 60).padStart(2, '0'); return h ? `${h}:${String(m).padStart(2, '0')}:${r}` : `${m}:${r}`; };
const km = m => nf(m / 1000, m < 99950 ? 1 : 0) + ' km';
const day = t => new Date(t).toLocaleDateString('de-DE', {weekday: 'short', day: 'numeric', month: 'short', year: 'numeric'});
const tempo = (k, m, ms) => m < 20 || ms <= 0 ? '–' : foot(k) ? hms(ms / m * 1000) + ' /km' : nf(m / ms * 3600, 0) + ' km/h';

/* ---------- Rechnen ---------- */
function dist(a, b) {
  const r = Math.PI / 180, x = (b[1] - a[1]) * r * Math.cos((a[0] + b[0]) / 2 * r), y = (b[0] - a[0]) * r;
  return Math.hypot(x, y) * 6371008;
}
function calc(pts) {
  let d = 0, mv = 0, gain = 0, low = null;
  const cum = [0], mov = [0];
  pts.forEach((p, i) => {
    if (i) {
      const q = pts[i - 1], dt = p[3] - q[3];
      if (!p[4]) { const s = dist(q, p); d += s; if (dt > 0 && s / dt * 1000 > .5) mv += dt; }
      cum.push(d); mov.push(mv);
    }
    if (p[2] != null) { if (low == null || p[2] < low) low = p[2]; else if (p[2] - low > 5) { gain += p[2] - low; low = p[2]; } }
  });
  return {dist: d, move: mv, dur: pts.length ? pts.at(-1)[3] - pts[0][3] : 0, gain, cum, mov};
}
const Z = 2 ** 17;
function cells(pts) {
  const out = new Set(), add = (la, lo) => { const s = Math.sin(la * Math.PI / 180); out.add(((lo + 180) / 360 * Z | 0) + ',' + ((.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * Z | 0)); };
  pts.forEach((p, i) => {
    const q = i && !p[4] ? pts[i - 1] : p, n = Math.ceil(dist(q, p) / 60) || 1;
    for (let j = 1; j <= n; j++) add(q[0] + (p[0] - q[0]) * j / n, q[1] + (p[1] - q[1]) * j / n);
  });
  return out;
}
function best(a, m) {
  const {cum, mov} = a.c; let i = 0, b = Infinity;
  for (let j = 1; j < cum.length; j++) while (cum[j] - cum[i] >= m) { b = Math.min(b, (mov[j] - mov[i]) * m / (cum[j] - cum[i])); i++; }
  return b;
}
function match(seg, a) {
  if (a.kind !== seg.kind) return null;
  const P = a.pts, S = seg.pts, near = (p, r) => { let k = -1, m = r; for (let i = 0; i < P.length; i++) { const d = dist(P[i], p); if (d < m) { m = d; k = i; } } return k; };
  for (const f of [.25, .5, .75]) if (near(S[S.length * f | 0], 45) < 0) return null;
  let b = null;
  for (let i = 0; i < P.length; i++) if (dist(P[i], S[0]) < 35)
    for (let j = i + 1; j < P.length && a.c.cum[j] - a.c.cum[i] < seg.len * 1.12; j++)
      if (a.c.cum[j] - a.c.cum[i] > seg.len * .88 && dist(P[j], S.at(-1)) < 35) { const t = P[j][3] - P[i][3]; if (b == null || t < b) b = t; }
  return b;
}

/* ---------- Speicher ---------- */
let idb = null;
const openDb = () => PREVIEW ? Promise.resolve(null) : new Promise(r => {
  try {
    const q = indexedDB.open('freifahrt', 1);
    q.onupgradeneeded = () => { q.result.createObjectStore('act', {keyPath: 'id'}); q.result.createObjectStore('kv'); };
    q.onsuccess = () => r(q.result); q.onerror = () => r(null);
  } catch { r(null); }
});
const tx = (store, mode, f) => idb ? new Promise((ok, no) => { const t = idb.transaction(store, mode), q = f(t.objectStore(store)); t.oncomplete = () => ok(q.result); t.onerror = t.onabort = () => no(t.error); }) : Promise.resolve();
const fail = () => toast('Speichern hat nicht geklappt. Ist der Speicher voll?');
const putAct = a => { siBald(); return tx('act', 'readwrite', s => s.put({id: a.id, kind: a.kind, title: a.title, note: a.note, car: a.car, pts: a.pts})).catch(fail); };
const delAct = id => { if (Si) { Si.weg.push(id); siMerk(); siBald(); } return tx('act', 'readwrite', s => s.delete(id)).catch(fail); };
const kv = (k, v) => tx('kv', 'readwrite', s => s.put(v, k)).catch(fail);
const save = () => { siBald(); return kv('set', S); };
let S = {cars: [], segs: [], ziel: 0, kind: 'auto', schutz: false, trim: true, base: 'eigen', stil: 'auto', orte: ['markt', 'tanken', 'laden', 'essen', 'cafe', 'apotheke', 'arzt', 'wc'], ton: true, fav: [], gebiete: [], mist: 1, loc: false}, acts = [], seen = new Set();
function index() {
  acts.forEach(a => { a.c ??= calc(a.pts); a.cells ??= cells(a.pts); });
  acts.sort((a, b) => a.pts[0][3] - b.pts[0][3]);
  seen = new Set();
  acts.forEach(a => { const n = seen.size; a.cells.forEach(c => seen.add(c)); a.fresh = seen.size - n; });
  acts.reverse();
}
function area() { let q = 0; for (const c of seen) { const y = +c.split(',')[1], w = 40075017 / Z / Math.cosh(Math.PI * (1 - 2 * y / Z)); q += w * w; } return q / 1e6; }

/* ---------- Meldungen und Blatt ---------- */
let tt;
function toast(msg, label, fn) {
  const t = $('#toast'); t.textContent = msg; clearTimeout(tt);
  if (label) { const b = document.createElement('button'); b.textContent = label; b.onclick = () => { t.className = ''; fn(); }; t.append(b); }
  t.className = 'on'; tt = setTimeout(() => t.className = '', label ? 8000 : 4500);
}
const sheet = $('#sheet');
let dmap;
function open(html) { dmap?.remove(); dmap = null; $('#body').innerHTML = html; if (!sheet.open) sheet.showModal(); sheet.scrollTop = 0; }
sheet.addEventListener('close', () => { pin.remove(); dmap?.remove(); dmap = null; $('#body').innerHTML = ''; });
sheet.addEventListener('click', e => { if (e.target === sheet && !$('#body form')) sheet.close(); });
const head = t => `<div class="row sp" style="flex-wrap:nowrap"><h1 style="font-size:26px">${t}</h1><button data-do="close">Schließen</button></div>`;

/* ---------- Karte ---------- */
const map = L.map('map', {zoomControl: false}).setView([51.2, 10.4], 6);
const BASES = {eigen: 'Eigene Karte', sat: 'Satellit mit Straßen', osm: 'OpenStreetMap', roadmap: 'Google Maps (mit Schlüssel)', satellite: 'Google Satellit (mit Schlüssel)'};
const google = k => k === 'roadmap' || k === 'satellite';
const NONE = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
const FRAMED = self !== top;
let gkey = '', sess = {};
/* Offizielle Google Map Tiles API: Sitzung holen, dann Kacheln laden */
async function session(type) {
  const s = sess[type]; if (s && s.expiry * 1000 > Date.now() + 60000) return s.session;
  const r = await fetch('https://tile.googleapis.com/v1/createSession?key=' + encodeURIComponent(gkey), {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({mapType: type, language: 'de-DE', region: 'DE', ...(type === 'satellite' ? {layerTypes: ['layerRoadmap']} : {})})});
  const d = await r.json(); if (!r.ok) throw Error(d.error?.message || 'Fehler ' + r.status);
  sess[type] = d; return d.session;
}
const osm = o => L.tileLayer(FRAMED ? 'tiles/{z}/{x}/{y}.png' : 'https://tile.openstreetmap.org/{z}/{x}/{y}.png', {maxZoom: 19, ...(FRAMED ? {minNativeZoom: 11, maxNativeZoom: 13, minZoom: 9} : {}), referrerPolicy: 'strict-origin-when-cross-origin', attribution: '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>', errorTileUrl: NONE, ...o});
/* Satellit: EOX Sentinel-2 cloudless 2020 (CC BY-NC-SA 4.0, nur nicht kommerziell), darüber Straßen und Orte */
let shots = {}; // Kartenbilder der Vorschau
const EOX = 'https://tiles.maps.eox.at/wmts/1.0.0/';
function sat() {
  const o = {maxZoom: 14, errorTileUrl: NONE, attribution: '<a href="https://cloudless.eox.at" target="_blank" rel="noopener">EOxCloudless</a> (Copernicus Sentinel 2020, <a href="https://creativecommons.org/licenses/by-nc-sa/4.0/" target="_blank" rel="noopener">CC BY-NC-SA</a>), © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>'};
  const close = osm({minZoom: 15}); // ab hier ist der Satellit zu grob
  if (FRAMED) { const l = L.tileLayer('', {...o, minZoom: 9, minNativeZoom: 11, maxNativeZoom: 13, className: 'sat'}); l.getTileUrl = c => shots[l._getZoomForUrl() + '/' + c.x + '/' + c.y] || NONE; return L.layerGroup([l, close]); }
  return L.layerGroup([close, L.tileLayer(EOX + 's2cloudless-2020_3857/default/g/{z}/{y}/{x}.jpg', {...o, className: 'sat'}), L.tileLayer(EOX + 'overlay_bright_3857/default/g/{z}/{y}/{x}.png', o)]);
}
/* Eigene Karte: Stil in karte.js */
const dark = () => { const t = document.documentElement.dataset.theme; return t ? t === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches; };
let vurl = null, vt = null;
async function quelle() {
  if (vurl) return vurl;
  if (FRAMED) {
    vt = await (await fetch('preview-vt.json')).json(); const f = self.fetch; let fein = null;
    self.fetch = async (u, o) => { const k = String(u).match(/\/vt\/(\d+)(\/\d+\/\d+)$/); if (!k) return f(u, o); let d = vt[k[1] + k[2]]; if (k[1] === '14') d = (await (fein ??= f('preview-vt14.json').then(r => r.json())))[k[1] + k[2]]; return new Response(d ? Uint8Array.from(atob(d), c => c.charCodeAt()) : new Uint8Array()); };
    return vurl = location.origin + '/vt/{z}/{x}/{y}';
  }
  await Pk.bereit;
  try { const r = await fetch('https://tiles.openfreemap.org/planet', Pk.da.size ? {signal: AbortSignal.timeout(6000)} : {}); if (!r.ok) throw Error('Dienst antwortet nicht'); return vurl = (await r.json()).tiles[0]; }
  catch (e) { if (Pk.da.size) return 'https://tiles.openfreemap.org/planet/paket/{z}/{x}/{y}.pbf'; throw e; }
}
const own = async k => eigeneKarte(await quelle(), S.stil, dark(), S.orte, FRAMED ? {minZoom: 11} : {}, sportVon(k));
const look = () => (STILE[S.stil] || STILE.auto).app;
function dress() {
  const s = STILE[S.stil] || STILE.auto, a = s.app, r = document.documentElement.style, set = (k, v) => v ? r.setProperty(k, v) : r.removeProperty(k);
  set('color-scheme', s.farben ? s.hell ? 'light' : 'dark' : ''); set('--fog', a.flaeche); set('--red', a.route); set('--btn', a.knopf); set('--btx', a.knopftext); set('--redt', a.link); set('--akt', s.farben && a.knopf); set('--aktx', s.farben && a.knopftext); set('--bg', a.dunkel); set('--soft', a.weich);
  document.querySelector('meta[name=theme-color]').content = a.flaeche;
}
const thumb = k => { const f = farbenVon(k, dark()), r = (STILE[k] || STILE.auto).app.route; return `<svg viewBox="0 0 120 64" aria-hidden="true"><rect width="120" height="64" fill="${f.land}" stroke="none"/><path d="M0 0h46L28 30 0 38z" fill="${f.wald}" stroke="none"/><path d="M84 64c-6-18 14-22 36-20v20z" fill="${f.wasser}" stroke="none"/><path d="M14 64L50 0M50 34l70-22M74 0l10 26 36 6" stroke="${f.klein}" stroke-width="3"/><path d="M0 50C40 46 60 20 120 22" stroke="${f.bundrand}" stroke-width="8"/><path d="M0 50C40 46 60 20 120 22" stroke="${f.bund}" stroke-width="5"/><path d="M36 64C46 30 70 40 92 0" stroke="${f.autobahnrand}" stroke-width="9"/><path d="M36 64C46 30 70 40 92 0" stroke="${f.autobahn}" stroke-width="6"/><path d="M4 12C30 16 38 44 70 52" stroke="${r}" stroke-width="3"/></svg>`; };
const recolor = () => { if (S.base === 'eigen') { tiles(map); if (dmap) tiles(dmap); } };
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', recolor);
new MutationObserver(recolor).observe(document.documentElement, {attributes: true, attributeFilter: ['data-theme']});
/* k = Aktivität einer Fahrt in der Detailkarte, die große Karte folgt S.kind */
async function tiles(m, k) {
  if (k) m._kind = k; const kind = m._kind || S.kind, n = m._n = (m._n || 0) + 1; m._sport = sportVon(kind); m._hw = JSON.stringify(hoeheVon(kind)); let l, tok, eigen = false;
  if (google(S.base) && gkey) try {
    tok = await session(S.base); if (m._n !== n || !m._mapPane) return;
    l = L.tileLayer(`https://tile.googleapis.com/v1/2dtiles/{z}/{x}/{y}?session=${encodeURIComponent(tok)}&key=${encodeURIComponent(gkey)}`, {maxZoom: 22, attribution: 'Google Maps', errorTileUrl: NONE});
  } catch (e) { toast('Google Maps lädt nicht: ' + e.message); }
  if (!l && S.base === 'eigen') try { l = await own(kind); eigen = true; } catch { toast('Die eigene Karte lädt gerade nicht. Ich zeige OpenStreetMap.'); l = osm(); }
  if (m._n !== n || !m._mapPane) return;
  m._base?.remove(); if (m._cop) { m.off('moveend', m._cop); m._cop = null; }
  m._base = (l || (S.base === 'osm' || S.base === 'eigen' ? osm() : sat())).addTo(m); hoeheLage(m, kind, eigen);
  if (tok) { let old = '', t; m._cop = () => { clearTimeout(t); t = setTimeout(async () => { try {
    const b = m.getBounds(), d = await (await fetch(`https://tile.googleapis.com/tile/v1/viewport?session=${encodeURIComponent(tok)}&key=${encodeURIComponent(gkey)}&zoom=${m.getZoom()}&north=${b.getNorth()}&south=${b.getSouth()}&east=${b.getEast()}&west=${b.getWest()}`)).json();
    if (d.copyright && m._n === n) { m.attributionControl.removeAttribution(old); m.attributionControl.addAttribution(old = esc(d.copyright)); }
  } catch {} }, 600); }; m.on('moveend', m._cop); m._cop(); m._base.on('remove', () => m.attributionControl.removeAttribution(old)); }
}
let reiter = 'stil';
function layers(zu) {
  if (zu) reiter = zu; const auf = $('#quellen')?.open || google(S.base) ? ' open' : '';
  open(`${head('Karte')}<div class="seg" role="group">${[['stil', 'Aussehen'], ['zeig', 'Anzeigen'], ['geb', 'Offline']].map(([k, n]) => `<button data-do="reiter" data-k="${k}" aria-pressed="${reiter === k}">${n}</button>`).join('')}</div>` + (reiter === 'stil' ? `<div class="stile">${Object.entries(STILE).map(([k, s]) => `<button data-do="stil" data-k="${k}" aria-pressed="${S.base === 'eigen' && S.stil === k}">${thumb(k)}<span>${s.name}</span><small>${s.info || 'Tag und Nacht automatisch'}</small></button>`).join('')}</div>
  <details id="quellen"${auf}><summary>Andere Karten und Satellit</summary><div class="pick">${Object.entries(BASES).map(([k, n]) => `<button data-do="base" data-k="${k}" aria-pressed="${S.base === k}">${n}</button>`).join('')}</div><p class="mute">Der eingebaute Satellit zeigt etwa 10 m pro Bildpunkt. Ganz nah wechselt die App zur Straßenkarte.</p><h3>Google Maps freischalten</h3>${FRAMED ? '<p>Das geht nur in der installierten App, nicht in dieser Vorschau.</p>' : `<p class="mute">Google verlangt dafür einen eigenen Schlüssel mit aktivierter „Map Tiles API“. Er bleibt auf diesem Gerät und kommt nicht in die Sicherung.</p><form id="keyf" style="display:grid;gap:12px"><label>Google-Schlüssel<input id="gkey" type="password" autocomplete="off" placeholder="${gkey ? 'Gespeichert, zum Ändern neu eingeben' : 'AIza…'}"></label><div class="row"><button class="go">Speichern</button>${gkey ? '<button type="button" class="txt" data-do="nokey">Schlüssel entfernen</button>' : ''}</div></form>`}<div class="row">${link(G + '@?api=1&map_action=map&basemap=satellite&zoom=' + map.getZoom() + '&center=' + ll([map.getCenter().lat, map.getCenter().lng]), 'Ausschnitt im Google-Satelliten öffnen')}</div></details>`
  : reiter === 'zeig' ? `<h2>Nebel</h2><div class="seg">${[[0, 'Aus'], [.45, 'Leicht'], [1, 'Dicht']].map(([v, n]) => `<button data-do="mist" data-k="${v}" aria-pressed="${S.mist === v}">${n}</button>`).join('')}</div><p class="mute">Dicht: Du siehst nur, was du schon aufgedeckt hast. Leicht: Die Karte schimmert durch.</p>${hoeheText()}<h2>Symbole</h2><div class="kats">${Object.keys(KAT).map(k => `<button data-do="kat" data-k="${k}" aria-pressed="${S.orte.includes(k)}">${symbol(k)}${KAT[k].name}</button>`).join('')}</div>` : `${FRAMED ? '<p>In der installierten App speicherst du hier Karte, Suche und Navigation für unterwegs ohne Netz. In der Vorschau geht das nicht.</p>' : `<h2>Ganz Deutschland</h2><div id="pk" style="display:grid;gap:12px"></div><h2>Anderes Gebiet, zum Beispiel im Urlaub</h2>` + (laedt ? '<p id="gt">Lade …</p><div class="bar"><i id="gb" style="width:0"></i></div><div><button data-do="gstop">Abbrechen</button></div>' : `<p>Umkreis um ${me ? 'deinen Standort' : 'die Kartenmitte'} speichern:</p><div class="row">${[5, 10, 20].map(k => `<button data-do="gebiet" data-k="${k}">${k} km</button>`).join('')}</div>${S.gebiete.map(x => `<p class="mute">${x.rk} km um ${grid(x.la, x.lo).slice(0, 6)}, ${day(x.t)}, ${nf(x.by / 1e6)} MB${x.ganz ? '' : ', unvollständig'}</p>`).join('')}${S.gebiete.length ? '<div><button class="txt" data-do="gweg" style="padding-left:0">Alle Gebiete löschen</button></div>' : ''}`)}`));
  if (reiter === 'geb' && !FRAMED) pkOeffnen();
}
/* Strecken als fertige Pfade in Weltkoordinaten (Zoom 0), je Zoomstufe vereinfacht und gemerkt */
const pfade = new WeakMap(), welt = (la, lo) => { const s = Math.sin(la * Math.PI / 180); return [(lo + 180) / 360 * 256, (.5 - Math.log((1 + s) / (1 - s)) / 4 / Math.PI) * 256]; };
function pfad(pts, z) {
  let e = pfade.get(pts);
  if (!e || e.n !== pts.length) {
    const o = welt(pts[0][0], pts[0][1]), q = pts.map(p => { const w = welt(p[0], p[1]); return [w[0] - o[0], w[1] - o[1], p[4]]; }); let a = 0, b = 0, c = 0, d = 0;
    for (const [x, y] of q) { if (x < a) a = x; if (x > c) c = x; if (y < b) b = y; if (y > d) d = y; }
    pfade.set(pts, e = {n: pts.length, o, q, box: [o[0] + a, o[1] + b, o[0] + c, o[1] + d], z: {}});
  }
  if (!e.z[z]) { const P = e.z[z] = new Path2D(), s = 1.5 / 2 ** z; let l; e.q.forEach((q, i) => { if (!i || q[2]) { P.moveTo(q[0], q[1]); P.lineTo(q[0] + s / 20, q[1]); l = q; } else if (i === e.q.length - 1 || Math.abs(q[0] - l[0]) + Math.abs(q[1] - l[1]) > s) { P.lineTo(q[0], q[1]); l = q; } }); }
  return e;
}
/* Eine Zeichenfläche, größer als der Bildschirm. Beim Schieben und Zoomen bewegt sie nur die Grafikkarte, neu gemalt wird erst danach. */
const Decke = L.Layer.extend({
  initialize(mal) { this._mal = mal; },
  onAdd(m) { this.el = L.DomUtil.create('canvas', 'nebel leaflet-zoom-animated', m.getPanes().overlayPane); this.v = BILD ? new OffscreenCanvas(1, 1) : this.el; this.c = this.v.getContext('2d'); this.jetzt(); },
  onRemove() { cancelAnimationFrame(this._f); this._f = 0; this.el.remove(); },
  getEvents() { return {zoom: this._skal, zoomanim: e => this._lage(e.center, e.zoom), move: this._rand, moveend: this.neu, resize: this.neu, viewreset: this.neu}; },
  _skal() { this._lage(this._map.getCenter(), this._map.getZoom()); },
  _lage(mitte, z) { if (this._o) L.DomUtil.setTransform(this.el, this._map._latLngToNewLayerPoint(this._o, z, mitte), this._map.getZoomScale(z, this._z)); },
  _rand() { const m = this._map; if (!this._o || m.getZoom() !== this._z) return; const p = m.latLngToContainerPoint(this._o), z = m.getSize(); if (p.x > 0 || p.y > 0 || p.x + this._w < z.x || p.y + this._h < z.y) this.neu(); },
  neu() { if (!this._f) this._f = requestAnimationFrame(() => { this._f = 0; if (this._map && !this._map._animatingZoom) this.jetzt(); }); },
  jetzt() {
    const m = this._map, z = m.getSize(), e = this.el, v = this.v, c = this.c, r = Math.min(2, devicePixelRatio || 1), px = Math.round(z.x * .3), py = Math.round(z.y * .3), w = z.x + 2 * px, h = z.y + 2 * py; if (!z.x || !z.y) return;
    if (v.width !== Math.round(w * r) || v.height !== Math.round(h * r)) { v.width = Math.round(w * r); v.height = Math.round(h * r); e.style.width = w + 'px'; e.style.height = h + 'px'; }
    this._w = w; this._h = h; this._z = m.getZoom(); this._o = m.containerPointToLatLng([-px, -py]);
    L.DomUtil.setTransform(e, m.containerPointToLayerPoint([-px, -py]), 1);
    const s = 2 ** this._z, o = welt(this._o.lat, this._o.lng), gz = Math.ceil(this._z), mpp = 156543 * Math.cos(m.getCenter().lat * Math.PI / 180) / s;
    c.setTransform(r, 0, 0, r, 0, 0); c.globalAlpha = 1; c.globalCompositeOperation = 'source-over'; c.clearRect(0, 0, w, h); c.lineCap = c.lineJoin = 'round';
    /* Linie b Pixel breit, nur wenn sie im Bild liegt */
    const linie = (pts, b) => { if (!pts.length) return; const k = pfad(pts, gz), [x0, y0, x1, y1] = k.box; if ((x1 - o[0]) * s < -b || (y1 - o[1]) * s < -b || (x0 - o[0]) * s > w + b || (y0 - o[1]) * s > h + b) return; c.setTransform(r * s, 0, 0, r * s, (k.o[0] - o[0]) * s * r, (k.o[1] - o[1]) * s * r); c.lineWidth = b / s; c.stroke(k.z[gz]); c.setTransform(r, 0, 0, r, 0, 0); };
    this._mal({c, w, h, mpp, linie, felder: (e, voll) => { const x = (e.o[0] - o[0]) * s, y = (e.o[1] - o[1]) * s, b = s / 8; if (x + b < -20 || y + b < -20 || x > w + 20 || y > h + 20) return; c.setTransform(r * s, 0, 0, r * s, x * r, y * r); c.fill(e.p); if (voll) { c.lineWidth = Math.max(1 / 900, 3 / s); c.stroke(e.p); } c.setTransform(r, 0, 0, r, 0, 0); }, punkt: (la, lo) => { const q = welt(la, lo); return [(q[0] - o[0]) * s, (q[1] - o[1]) * s]; }});
    if (BILD) e.getContext('bitmaprenderer').transferFromImageBitmap(v.transferToImageBitmap());
    e.style.outline = S.mist ? `${Math.max(z.x, z.y)}px solid rgba(${look().nebel},${S.mist})` : ''; e.style.outlineOffset = S.mist === 1 ? '-2px' : '0';
  }
});
/* Nebel malen und die gefahrenen Strecken freischneiden */
function nebel({c, w, h, mpp, linie, punkt, felder}, spuren, hier) {
  if (!S.mist) return;
  c.fillStyle = `rgba(${look().nebel},${S.mist})`; c.fillRect(0, 0, w, h); c.globalCompositeOperation = 'destination-out';
  const b = Math.max(9, 280 / mpp);
  for (const [f, al] of [[1.24, .3], [1.12, .5], [1, 1]]) {
    c.strokeStyle = c.fillStyle = `rgba(0,0,0,${al})`; spuren.forEach(p => linie(p, b * f));
    if (hier) { const [x, y] = punkt(hier.la, hier.lo); c.beginPath(); c.arc(x, y, Math.max(16, 140 / mpp) * f, 0, 7); c.fill(); }
  }
  if (S.crewkarte) { c.strokeStyle = c.fillStyle = '#000'; crewP.forEach(e => felder(e, mpp < 160)); }
  c.globalCompositeOperation = 'source-over';
}
/* Ist dieser Punkt schon aufgedeckt? */
function frei(la, lo) {
  if (S.mist < 1 || (me && dist([me.la, me.lo], [la, lo]) < 150)) return true;
  const [k] = cells([[la, lo]]); return seen.has(k) || !!S.crewkarte && crewF.has(k) || !!R && cells(R.pts).has(k);
}
const decke = new Decke(z => {
  const all = acts.map(a => a.pts), {c, linie} = z; if (R?.pts.length) all.push(R.pts);
  nebel(z, all, me);
  if (N) { c.strokeStyle = '#fff'; N.zug ??= N.pts.map(q => [q[0], q[1]]); linie(N.zug, 11); c.strokeStyle = '#1e7bff'; linie(N.zug, 7); }
  c.strokeStyle = look().route; if (STILE[S.stil]?.glanz) { c.globalAlpha = .3; all.forEach(p => linie(p, 11)); c.globalAlpha = 1; }
  all.forEach(p => linie(p, 3));
});
/* Standort und Lieblingsorte sind eigene Marker und bleiben beim Zoomen gleich groß */
let ich = null, kreis = null, ichStil = '', favS = '', favM = [];
function fog() {
  if (view === 'karte') decke._map ? decke.neu() : decke.addTo(map);
  const f = JSON.stringify(S.fav); if (f !== favS) { favS = f; favM.forEach(m => m.remove()); favM = S.fav.map(f => L.marker([f.la, f.lo], {interactive: false, keyboard: false, icon: L.divIcon({className: 'favm', iconSize: [34, 34], html: favBild(f.art, 34)})}).addTo(map)); }
  if (!me) { ich?.remove(); kreis?.remove(); ich = kreis = null; return; }
  if (!ich) { kreis = L.circle([me.la, me.lo], {radius: me.acc, stroke: false, fillColor: '#1565d8', fillOpacity: .2, interactive: false}).addTo(map); ich = L.marker([me.la, me.lo], {interactive: false, keyboard: false, zIndexOffset: 1000, icon: L.divIcon({className: 'ich', iconSize: [56, 56], html: '<svg viewBox="-28 -28 56 56"></svg>'})}).addTo(map); ichStil = ''; }
  kreis.setLatLng([me.la, me.lo]).setRadius(me.acc); ich.setLatLng([me.la, me.lo]);
  const svg = ich.getElement().firstChild, pf = look().pfeil, art = [S.stil, me.head != null].join();
  if (art !== ichStil) { ichStil = art; svg.innerHTML = pf ? `<path d="M0-19L11 13 0 7-11 13z" fill="${pf}" stroke="${STILE[S.stil].hell ? '#fff' : '#000'}" stroke-width="2.5"/>` : `${me.head != null ? '<path d="M0-26L8-10H-8z" fill="#1565d8" stroke="none"/>' : ''}<circle r="10" fill="#1565d8" stroke="#fff" stroke-width="3"/>`; }
  svg.style.transform = `rotate(${me.head || 0}deg)`;
}
new ResizeObserver(() => map.invalidateSize({pan: false})).observe($('#map'));
let passen = false;
function fit() {
  const g = map.getSize(); if (g.x < 100 || g.y < 340) { passen = true; return; } passen = false; // Karte gerade nicht sichtbar: später einpassen
  const ps = acts.slice(0, 40).flatMap(a => a.pts.filter((_, i) => i % 10 === 0).map(p => [p[0], p[1]]));
  if (ps.length) map.fitBounds(ps, {paddingTopLeft: [30, 90], paddingBottomRight: [30, 220], maxZoom: 16, animate: false});
}
$('#locate').onclick = () => {
  follow = true;
  if (me) map.setView([me.la, me.lo], Math.max(map.getZoom(), near()));
  else if (!PREVIEW) { S.loc = true; save(); toast('Suche deinen Standort …'); gpsOn(); }
};
map.on('dragstart', () => { follow = false; });

/* ---------- Standort: genauester GPS-Modus, geglättet nach gemeldeter Genauigkeit (Kalman) ---------- */
const near = () => FRAMED ? 13 : S.base === 'sat' ? 14 : 16;
let me = null, follow = true, gid = null, kf = null;
function smooth(la, lo, acc, t, v) {
  const a = Math.max(acc, 2);
  if (!kf || t - kf.t > 15000) kf = {la, lo, t, q: a * a};
  else if (t > kf.t) {
    const dt = (t - kf.t) / 1000, sp = v ?? dist([kf.la, kf.lo], [la, lo]) / dt;
    kf.q += dt * Math.max(2, sp * 1.5) ** 2; const k = kf.q / (kf.q + a * a);
    kf.la += k * (la - kf.la); kf.lo += k * (lo - kf.lo); kf.q *= 1 - k; kf.t = t;
  }
  return kf;
}
function gpsOn() {
  if (PREVIEW || gid != null) return;
  if (NATIV) { gid = 'nativ'; NATIV.gps(true); return; }
  if (!navigator.geolocation) return toast('Dieser Browser kann kein GPS.');
  gid = navigator.geolocation.watchPosition(p => fix(p.coords, p.timestamp), e => {
    if (e.code === 3 && me) return;
    gpsFehler(e.code === 1 ? 'Standort ist nicht erlaubt. Bitte in den Browser-Einstellungen freigeben.' : 'Kein GPS-Signal. Ich versuche es weiter.', e.code === 1);
  }, {enableHighAccuracy: true, maximumAge: 0, timeout: 30000});
}
function gpsFehler(m, aus) { if (aus) { gpsOff(); S.loc = false; save(); } if (R) { R.err = m; live(); } if (!R || aus) toast(m); }
function fix(c, t, still) {
  const first = !me, k = c.accuracy <= 100 ? smooth(c.latitude, c.longitude, c.accuracy, t, c.speed) : {la: c.latitude, lo: c.longitude};
  me = {la: k.la, lo: k.lo, acc: c.accuracy, head: c.speed > 1 && c.heading != null && isFinite(c.heading) ? c.heading : null};
  if (R) { R.acc = c.accuracy; R.err = ''; if (c.accuracy <= 40) point([+k.la.toFixed(6), +k.lo.toFixed(6), c.altitude == null ? null : Math.round(c.altitude), Math.round(t)]); }
  vjetzt = c.speed != null ? c.speed * 3.6 : 0; if (R && c.speed != null) R.speed = vjetzt;
  if (still) return;
  liveSenden(); lotse(); if (document.hidden) return;
  if (follow && view === 'karte' && !sheet.open) map.setView([me.la, me.lo], first ? near() : map.getZoom(), {animate: false});
  fog(); live(); pos();
}
/* Android-App: Der Hintergrunddienst sammelt Punkte in einer Datei, hier werden sie der Reihe nach abgeholt */
function nativ() {
  if (!bereit) return; const L = NATIV.leeren().split('\n').filter(Boolean).map(z => { try { return JSON.parse(z); } catch { return null; } }).filter(Boolean);
  L.forEach((p, i) => fix({latitude: p[0], longitude: p[1], altitude: p[2], accuracy: p[4], speed: p[5], heading: p[6]}, p[3], i < L.length - 1));
}
const nativFehler = (m, aus) => gpsFehler(m, aus);
const nativZurueck = () => { if (!$('#gross').hidden) { gross(false); return true; } if (sheet.open) { sheet.close(); return true; } if (view !== 'karte') { location.hash = 'karte'; return true; } return false; };
const liveAn = () => !!C.sitz && C.bis > Date.now();
function dienst() { if (!NATIV) return; const auf = !!R && !R.paused; NATIV.dienst(auf, auf || !!N || liveAn(), !!F, !!Ra.an, (auf ? 'Freifahrt zeichnet auf' : N ? 'Freifahrt navigiert' : F ? 'Freifahrt-Funk läuft' : liveAn() ? 'Live-Standort ist an' : 'Radio läuft') + (liveAn() && (auf || N || F) ? ', live' : '')); }
/* Live-Zeit abgelaufen: Hintergrunddienst und GPS beenden */
setInterval(() => { if (!NATIV || !C.sitz || !C.bis || liveAn()) return; C.bis = 0; merken(); dienst(); if (document.hidden && !N && (!R || R.paused)) gpsOff(); if (view === 'crew' && !document.hidden) vCrew(); }, 20000);
let bereit = false, leseFehler = false;
function gpsOff() { if (gid === 'nativ') NATIV.gps(false); else if (gid != null) navigator.geolocation.clearWatch(gid); gid = null; }
function pos() { const e = $('#pos'); if (e) e.textContent = me ? `${grid(me.la, me.lo)}, ±${nf(me.acc)} m` : ''; }

/* ---------- Koordinaten und Karten-Apps ---------- */
const grid = (la, lo) => { try { return mgrs.forward([lo, la], 5).replace(/^(\d+[A-Z])([A-Z]{2})(\d{5})(\d{5})$/, '$1 $2 $3 $4'); } catch { return 'außerhalb des Gitters'; } };
const deg = (la, lo) => la.toFixed(6) + ', ' + lo.toFixed(6);
const ll = p => (+p[0]).toFixed(6) + ',' + (+p[1]).toFixed(6);
const link = (u, t) => `<a class="btn" target="_blank" rel="noopener noreferrer" href="${esc(u)}">${t}</a>`;
const G = 'https://www.google.com/maps/', A = 'https://maps.apple.com/?';
function parse(s) {
  s = s.trim();
  const m = s.toUpperCase().replace(/\s+/g, '');
  const h = m.match(/^\d{1,2}[C-HJ-NP-X][A-HJ-NP-Z]{2}(\d{2,10})$/);
  if (h && h[1].length % 2 === 0) try { const [lo, la] = mgrs.toPoint(m); return isFinite(la) && isFinite(lo) ? [la, lo] : null; } catch { return null; }
  const d = s.match(/^(-?\d{1,2}(?:[.,]\d+)?)\s*[;,\s]\s*(-?\d{1,3}(?:[.,]\d+)?)$/);
  if (!d) return null;
  const p = [d[1], d[2]].map(x => +x.replace(',', '.'));
  return Math.abs(p[0]) <= 85 && Math.abs(p[1]) <= 180 ? p : null;
}
const pin = L.circleMarker([0, 0], {radius: 9, color: '#fff', weight: 3, fillColor: '#0d2b2f', fillOpacity: 1, interactive: false});
let spot = null, ziel = null;
function place(la, lo, acc, ort) {
  spot = [la, lo]; folgt = null; ziel = ort?.name || ''; const dazu = sammel || N && !N.wer && !N.spur; favOrt = ort?.fav ? S.fav.find(f => f.id === ort.fav) : {la, lo, name: ort?.name || '', art: S.fav.some(f => f.art === 'haus') || ort ? 'stern' : 'haus'}; pin.setLatLng(spot).addTo(map).bringToFront();
  open(`${head(ort ? esc(ort.name || KAT[ort.kat]?.name || 'Ort') : 'Punkt auf der Karte')}${ort?.kat ? `<div class="row">${zeichen(ort, 36)}<b>${KUECHE[ort.kueche]?.[0] || KAT[ort.kat].name}</b>${me ? `<span class="mute">${km(dist([me.la, me.lo], spot))} Luftlinie</span>` : ''}</div>` : ''}
  <div class="row">${dazu ? '<button class="go" data-do="stoppdazu">Als Zwischenstopp</button>' : ''}<button class="${dazu ? '' : 'go'}" data-do="route">Hierhin navigieren</button>${C.crews.length ? '<button data-do="treffneu">Als Treffpunkt</button>' : ''}<button data-do="fav">${ort?.fav ? 'Lieblingsort ändern' : 'Als Lieblingsort speichern'}</button></div>
  <p id="hm"></p>
  <details><summary>Koordinaten und andere Apps</summary><div class="row">${link(G + 'dir/?api=1&destination=' + ll(spot), 'Google Maps')}${link(A + 'daddr=' + ll(spot), 'Apple Karten')}</div>
  <div><p class="mute">Militärkoordinaten (MGRS)</p><p class="big">${grid(la, lo)}</p><p class="mute">GPS: ${deg(la, lo)}${acc ? `, Genauigkeit etwa ${nf(acc)} m` : ''}</p></div>
  <div class="row"><button data-do="copy" data-k="m">MGRS kopieren</button><button data-do="copy" data-k="g">GPS kopieren</button></div></details>`); hoehePunkt(la, lo);
}
/* Lieblingsorte */
const FAV = {haus: {name: 'Zuhause', farbe: '#c8331d', bild: 'M3 11.500L12 4l9 7.500M5.500 10v10h13V10M10 20v-6h4v6'}, arbeit: {name: 'Arbeit', farbe: '#1d5fb8', bild: 'M3 8h18v12H3zM8.500 8V4.500h7V8M3 13h18M12 12v2.500'}, stern: {name: 'Lieblingsort', farbe: '#b57a00', bild: 'M12 3l2.700 5.800 6.300.7-4.700 4.300 1.300 6.200L12 16.900 6.400 20l1.300-6.200L3 9.500l6.300-.7z'}};
const favBild = (k, n = 30) => `<svg viewBox="0 0 24 24" width="${n}" height="${n}" style="flex:none;background:${FAV[k].farbe};color:#fff;border-radius:50%;padding:${n / 5}px" aria-hidden="true"><path d="${FAV[k].bild}"/></svg>`;
function favForm(f) {
  open(`<h1 style="font-size:26px">${f.id ? 'Lieblingsort ändern' : 'Lieblingsort speichern'}</h1><form id="favf" data-id="${esc(f.id || '')}" style="display:grid;gap:14px"><label>Art<select id="v-art">${Object.entries(FAV).map(([k, v]) => `<option value="${k}"${f.art === k ? ' selected' : ''}>${v.name}</option>`).join('')}</select></label><label>Name<input id="v-name" maxlength="40" value="${esc(f.name || '')}" placeholder="Leer lassen für den Namen der Art"></label><p class="mute">Ort: ${grid(f.la, f.lo)}</p><div class="row"><button class="go">Speichern</button><button type="button" data-do="close">Abbrechen</button>${f.id ? '<button type="button" class="txt" data-do="favweg">Löschen</button>' : ''}</div></form>`);
}
let favOrt = null;
/* Suche */
let treffer = [], kuechen = Object.keys(KUECHE);
const mitte = () => me ? [me.la, me.lo] : [map.getCenter().lat, map.getCenter().lng];
function coord() {
  open(`${head(sammel || N && !N.wer ? 'Zwischenstopp' : 'Wohin?')}<form id="gof" style="display:grid;gap:12px"><div class="row" style="flex-wrap:nowrap"><input id="go" type="search" required autocomplete="off" aria-label="Name, Straße oder Koordinaten" placeholder="Name, Straße, Koordinaten"><button class="go">Suchen</button></div></form>${liveLeute().length ? `<div>${liveLeute().map(personKnopf).join('')}</div>` : ''}<div class="fav">${['haus', 'arbeit'].filter(k => !S.fav.some(f => f.art === k)).map(k => `<button data-do="favneu" data-k="${k}">${favBild(k)}${FAV[k].name} festlegen</button>`).join('')}${[...S.fav].sort((a, b) => Object.keys(FAV).indexOf(a.art) - Object.keys(FAV).indexOf(b.art)).map(f => `<button data-do="favgeh" data-id="${esc(f.id)}">${favBild(f.art)}${esc(f.name)}</button>`).join('')}</div><div class="kats raster">${Object.keys(KAT).map(k => `<button data-do="nahe" data-k="${k}">${symbol(k)}${KAT[k].name}</button>`).join('')}</div>${sammel || N ? '' : '<button data-do="tour" style="min-height:56px;gap:10px"><svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path d="M4 12a8 8 0 0114-5.300L21 9M21 4v5h-5M20 12a8 8 0 01-14 5.300L3 15M3 20v-5h5"/></svg>Rundtour ab hier</button><button data-do="spuren" style="min-height:56px;gap:10px"><svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path d="M3 20l6-11 4 7 3-5 5 9zM15 6a2 2 0 104 0 2 2 0 00-4 0"/></svg>Wanderrouten und Komoot</button>'}<div id="erg" aria-live="polite"><p class="mute">Umkreis etwa 8 km ${me ? 'um deinen Standort' : 'um die Kartenmitte'}. ${PREVIEW ? '' : '<button class="txt" data-do="here">Meinen Standort zeigen</button>'}</p></div>`);
}
async function finden(test, genug, was, essen, ringe) {
  const box = $('#erg'); box.innerHTML = '<p>Suche …</p>'; box.scrollIntoView({block: 'nearest'});
  try {
    const {orte, fehlt} = await umkreis(...mitte(), await quelle(), test, genug, ringe); if (!box.isConnected) return; treffer = orte.slice(0, 30);
    /* Restaurants: Küchen zur Auswahl, häufige in der Nähe zuerst */
    if (essen === '') { const z = {}; for (const o of orte) if (o.kueche) z[o.kueche] = (z[o.kueche] || 0) + 1; kuechen = Object.keys(KUECHE).sort((a, b) => !!KETTE[b] - !!KETTE[a] || (z[b] || 0) - (z[a] || 0)); }
    box.innerHTML = (essen === undefined ? '' : `<div class="wahlreihe" role="group" aria-label="Küche"><button data-do="nahe" data-k="essen" aria-pressed="${!essen}">Alle</button>${kuechen.map(k => `<button data-do="kueche" data-k="${k}" aria-pressed="${essen === k}">${KUECHE[k][0]}</button>`).join('')}</div>`) + (treffer.map((o, i) => `<button class="ort" data-do="ort" data-i="${i}">${o.kat ? zeichen(o) : ''}<span>${esc(o.name || KAT[o.kat]?.name || 'Ohne Namen')}<small>${{place: 'Ort', transportation_name: 'Straße', mountain_peak: 'Gipfel'}[o.art] || KUECHE[o.kueche]?.[0] || KAT[o.kat]?.name || ''}</small></span>${o.d < 1000 ? nf(o.d) + ' m' : km(o.d)}</button>`).join('') || `<p>${fehlt ? 'Hier fehlen Kartendaten. Mit Internet nochmal versuchen oder das Gebiet speichern.' : esc(was) + ' in der Nähe nicht gefunden.'}</p>`); box.querySelector('.wahlreihe [aria-pressed=true]')?.scrollIntoView({block: 'nearest', inline: 'center'}); box.scrollIntoView({block: 'nearest'});
  } catch { box.innerHTML = '<p>Ohne Internet und ohne gespeichertes Gebiet geht die Suche nicht.</p>'; }
}
const favZeig = f => place(f.la, f.lo, 0, {name: f.name, fav: f.id});
/* Tippen auf ein Symbol */
async function tipp(e) {
  if (liveTipp(e) || treffTipp(e)) return;
  const nahF = S.fav.map(f => [f, map.latLngToContainerPoint([f.la, f.lo]).distanceTo(e.containerPoint)]).filter(x => x[1] < 24).sort((a, b) => a[1] - b[1])[0]; if (nahF) return favZeig(nahF[0]);
  const p = e.latlng.wrap(), X = zuX(p.lng), Y = zuY(p.lat); let b = null;
  if (S.base === 'eigen' && map.getZoom() >= 15) try {
    let bd = (20 * 2 ** (22 - map.getZoom()) * 4096 / 2 ** 16) ** 2; const t = await kachel(X / 4096 | 0, Y / 4096 | 0, await quelle());
    for (const f of t.get('poi') || []) { const k = katVon(f.props), q = f.geom[0][0], d = (q.x - X % 4096) ** 2 + (q.y - Y % 4096) ** 2; if (S.orte.includes(k) && d < bd && frei(...zuLL((X / 4096 | 0) * 4096 + q.x, (Y / 4096 | 0) * 4096 + q.y))) { bd = d; const c = zuLL((X / 4096 | 0) * 4096 + q.x, (Y / 4096 | 0) * 4096 + q.y); b = {la: c[0], lo: c[1], name: titel(f.props), kat: k, kueche: kuecheVon(f.props)}; } }
  } catch {}
  b ? place(b.la, b.lo, 0, b) : place(p.lat, p.lng);
}
/* Navigation */
let routeNr = 0, N = null, plan = null, simN = null, suchtRoute = false;
const artVon = k => motor(k) ? 'motor' : k === 'rad' ? 'rad' : 'fuss';
const weite = m => m < 950 ? Math.max(0, Math.round(m / 10) * 10) + ' m' : nf(m / 1000, 1) + ' km';
const dauer = s => { const m = Math.max(1, Math.round(s / 60)); return m < 60 ? m + ' min' : Math.floor(m / 60) + ' h ' + m % 60 + ' min'; };
async function route(k) {
  if (typeof k === 'string') { S.kind = k; save(); kindNeu(); } if (!me) { gpsOn(); return toast('Ich brauche zuerst deinen Standort. Tippe auf der Karte auf den Standort-Knopf.'); }
  const wer = folgt, lv = wer && liveVon(wer); if (lv) spot = zuOrt(lv); const z = [...spot], name = ziel; open(`${head('Route')}<p id="rp">Berechne auf dem Gerät …</p><div class="bar"><i id="rb" style="width:3%"></i></div>`);
  const nr = ++routeNr, mot = motor(S.kind); try { const p = await planeAlle([me.la, me.lo], wer ? [] : stopps, z, artVon(S.kind), await quelle(), f => { const b = $('#rb'); if (b && nr === routeNr) b.style.width = f * 100 + '%'; }, mot && !!S.kurvig && !wer); if (nr !== routeNr) return; plan = hoeheLaden(p, S.kind); } catch (e) { if (nr === routeNr && $('#rp')) open(`${head('Route')}<p>${esc(e.message)}</p>${viaListe()}<div class="row">${link(G + 'dir/?api=1&destination=' + ll(z), 'Google Maps')}${link(A + 'daddr=' + ll(z), 'Apple Karten')}</div>`); return; }
  if (!$('#rp')) return; plan.name = name; plan.wer = wer;
  open(`${head(name ? esc(name) : 'Route')}<div class="seg">${[['auto', 'Auto'], ['rad', 'Rad'], ['gehen', 'Wandern'], ['lauf', 'Laufen']].map(([k, n]) => `<button data-do="rart" data-k="${k}" aria-pressed="${mot ? k === 'auto' : S.kind === k}">${n}</button>`).join('')}</div>${mot && !wer && !FRAMED ? `<div class="seg" role="group" aria-label="Strecke">${[['0', 'Schnell'], ['1', 'Kurvig']].map(([k, n]) => `<button data-do="kurve" data-k="${k}" aria-pressed="${!!S.kurvig === (k === '1')}">${n}</button>`).join('')}</div>` : ''}${viaListe()}${mot ? '' : '<div id="dmap"></div>'}<div class="nums"><div><b>${weite(plan.laenge)}</b><span>Strecke</span></div><div><b id="rzeit">${dauer(zeitRest(plan))}</b><span>geschätzt</span></div></div>${profilFeld(plan)}<div class="row"><button class="go" data-do="los">Navigation starten</button>${wer ? '' : '<button data-do="stoppneu">Zwischenstopp</button>'}<button data-do="ton" aria-pressed="${S.ton}">Ansage: ${S.ton ? 'an' : 'aus'}</button></div>
  ${wer ? `<p><b>Das Ziel wandert mit.</b> Fährt ${esc(name)} weiter, passt sich die Route von allein an.</p>` : ''}<p class="mute">Der Planer kennt Einbahnstraßen, aber keine Abbiegeverbote, Sperrungen oder Staus. Schilder gehen immer vor.${plan.fehlt ? ' Für einen Teil der Gegend fehlen Kartendaten.' : ''}</p>
  <div>${plan.start ? `<div class="schritt"><b>Start</b><span>${esc(plan.start)}</span></div>` : ''}${plan.schritte.map(s => `<div class="schritt"><b>${weite(s.d)}</b><span>${esc(s.text)}</span></div>`).join('')}</div>`);
  if (!mot) { routeKarte(plan); profilZeig(plan); }
  spot = z; ziel = name; folgt = wer;
}
/* Kleine Karte im Routen-Blatt */
function routeKarte(p, k = S.kind) { dmap = L.map('dmap'); const P = p.pts.map(q => [q[0], q[1]]); dmap.fitBounds(P, {padding: [20, 20], maxZoom: 17, animate: false}); tiles(dmap, k); L.polyline(P, {color: '#1e7bff', weight: 5, interactive: false}).addTo(dmap); L.circleMarker(P[0], {radius: 8, color: '#fff', weight: 3, fillColor: '#1565d8', fillOpacity: 1, interactive: false}).addTo(dmap); }
function sag(t) { if (!S.ton) return; if (NATIV) return NATIV.sag(t); try { speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(t); u.lang = 'de-DE'; speechSynthesis.speak(u); } catch {} }
function los() {
  sammel = null; stopps = []; N = {...plan, via: [...(plan.via || [])], schritte: plan.schritte, pos: 0, ix: 0, gesagt: new Set(), weg: 0, neuT: Date.now()}; follow = true; if (N.wer) klSag(N.wer, 'komme'); sheet.close(); location.hash = 'karte'; wake(); dienst();
  map.setView([me.la, me.lo], 17, {animate: false}); sag(N.wer ? `Navigation zu ${N.name} gestartet.` : 'Navigation gestartet.');
  if (FRAMED) { clearInterval(simN); simN = setInterval(() => { if (!N) return clearInterval(simN); const d = N.sd = (N.sd || 0) + (N.art === 'motor' ? 6 : 2.5); if (N.wer) demoFahrt(N.wer); vjetzt = N.art === 'motor' ? 48 + 9 * Math.sin(d / 60) : N.art === 'rad' ? 18 : 5; zeiger(); const [p, w] = stelle(N, d); me = {la: p[0], lo: p[1], acc: 5, head: w}; if (follow && !sheet.open) map.setView(p, map.getZoom(), {animate: false}); lotse(); fog(); }, 120); } else gpsOn();
  panel(); lotse(); fog();
}
function stelle(n, d) { let i = 1; while (i < n.cum.length - 1 && n.cum[i] < d) i++; const a = n.pts[i - 1], b = n.pts[i], t = Math.max(0, Math.min(1, (d - n.cum[i - 1]) / (n.cum[i] - n.cum[i - 1] || 1))); return [[a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])], Math.atan2((b[1] - a[1]) * Math.cos(a[0] * Math.PI / 180), b[0] - a[0]) * 180 / Math.PI]; }
function stopp(t) { N = null; clearInterval(simN); dienst(); NATIV?.wach(false); if (!R) { lock?.release?.(); lock = null; } $('#navi').hidden = true; $('#fog').hidden = false; if (!R) panel(); fog(); if (t) { toast(t); sag(t); } }
function lotse() {
  if (!N || !me) return; const c = Math.cos(me.la * Math.PI / 180), M = 111195; let bd = Infinity, bp = 0;
  const such = (von, bis) => { for (let i = 1; i < N.pts.length; i++) { if (N.cum[i] < von || N.cum[i - 1] > bis) continue; const a = N.pts[i - 1], b = N.pts[i], ax = (a[1] - me.lo) * c * M, ay = (a[0] - me.la) * M, dx = (b[1] - a[1]) * c * M, dy = (b[0] - a[0]) * M, t = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / (dx * dx + dy * dy || 1))), d = Math.hypot(ax + t * dx, ay + t * dy); if (d < bd) { bd = d; bp = N.cum[i - 1] + t * (N.cum[i] - N.cum[i - 1]); } } };
  such(N.pos - 60, N.pos + 700); if (bd > 60) N.tour ? such(N.pos, N.pos + 5000) : such(0, Infinity);
  const ab = bd > 45 + Math.min(40, me.acc); N.weg = ab ? N.weg + 1 : 0; if (!ab) N.pos = bp; stoppCheck(ab);
  if (N.weg > 4 && !suchtRoute) neu(); N.namen?.(N.ix, N.ix + 12);
  const rest = N.laenge - N.pos; if (rest < 25 && !ab && !N.wer) { treffDa(); return stopp(N.spur ? 'Geschafft, du bist am Ziel der Tour.' : N.tour ? 'Geschafft, die Rundtour ist zu Ende.' : 'Du hast dein Ziel erreicht.'); } const rz = zeitRest(N, N.pos), hr = hoeheRest(N, N.pos); treffEta(rz); const lz = N.wer && liveVon(N.wer); if (lz && weitWeg(lz) < 60) return stopp(`Du bist bei ${N.name}.`);
  while (N.ix < N.schritte.length - 1 && N.schritte[N.ix].d < N.pos - 4) N.ix++;
  const s = N.schritte[N.ix], d = s.d - N.pos, [fern, nah] = N.art === 'motor' ? [350, 70] : [90, 25];
  if (!ab && !s.ziel && s.text) for (const [k, g] of [['n', nah], ['f', fern]]) if (d < g && !(s.stopp && k === 'n') && !N.gesagt.has(N.ix + k)) { N.gesagt.add(N.ix + 'f'); N.gesagt.add(N.ix + k); sag((k === 'f' ? 'In ' + Math.round(d / 10) * 10 + ' Metern ' : 'Jetzt ') + s.text.replace(':', ',')); break; }
  if (document.hidden) return;
  const e = $('#navi'); e.hidden = false; $('#fog').hidden = true;
  e.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${s.ziel || s.stopp ? '<path d="M6 21V4h12l-3 4 3 4H6"/>' : `<path d="M12 21v-9"/><g transform="rotate(${Math.round(s.w)} 12 12)"><path d="M12 12V4M8 7.500L12 3l4 4.500"/></g>`}</svg><div><b>${suchtRoute === true ? 'Neue Route …' : weite(d)}</b><p>${esc(s.ziel ? N.name || 'Ziel' : s.text || 'Weiter')}</p></div><div class="row"><span>${N.wer ? `Zu ${esc(N.name)}${lz && alter(lz) > 90000 ? ` (Standort ${vor(lz.stand)})` : ', live'}<br>` : ''}Noch ${weite(rest)}, ${dauer(rz)}${hr ? `, noch ${nf(Math.round(hr.auf / 5) * 5)} Hm` : ''}${FRAMED ? ' (Simulation)' : ''}</span><span class="row" style="gap:6px">${N.wer || N.spur || N.via.length && !N.via.some(v => v.leise) && N.via.length > 7 ? '' : '<button data-do="stoppsuche">Stopp</button>'}<button data-do="ende">Beenden</button></span></div>`;
}
async function neu(still) {
  suchtRoute = still ? 'still' : true; const n = N, l = n.wer && liveVon(n.wer); n.neuT = Date.now(); let gut = true;
  try {
    const V = n.via || []; while (V[0]?.leise && (dist([me.la, me.lo], [V[0].la, V[0].lo]) < 1200 || V[1] && dist([me.la, me.lo], [V[1].la, V[1].lo]) < dist([V[0].la, V[0].lo], [V[1].la, V[1].lo]) * .7)) V.shift(); const p = n.spur ? await spurPlan(n.spur, spurStand(n)) : await planeAlle([me.la, me.lo], l ? [] : V, l ? zuOrt(l) : n.nach, n.art, await quelle(), () => {}, !!n.kurvig && !l);
    if (N === n) { if (n.hp) hoeheLaden(p, n.hp.kind); N = {...p, name: n.name, wer: n.wer, tour: n.tour, treff: n.treff, neuT: Date.now(), pos: 0, ix: 0, gesagt: new Set(), weg: 0}; if (!still) sag('Neue Route.'); else if (p.schritte[0].text === n.schritte[n.ix]?.text) for (const k of ['n', 'f']) if (n.gesagt.has(n.ix + k)) N.gesagt.add(0 + k); }
  } catch { n.weg = -20; gut = false; }
  suchtRoute = false; lotse(); fog(); return gut;
}
/* Offline-Gebiete */
let laedt = null;
async function gebiet(rk) {
  if (laedt) return; const [la, lo] = mitte(), url = await quelle().catch(() => null); if (!url) return toast('Zum Speichern brauchst du einmal Internet.');
  const J = [], g = rk / 111.2, h = g / Math.cos(la * Math.PI / 180); for (let z = 4; z <= 14; z++) { const n = 2 ** (14 - z) * 4096; for (let x = zuX(lo - h) / n | 0; x <= (zuX(lo + h) / n | 0); x++) for (let y = zuY(la + g) / n | 0; y <= (zuY(la - g) / n | 0); y++) J.push([z, x, y]); }
  /* Dazu die Höhen, Datenstufe 4 bis 12. Meer hat keine Höhen und zählt als geladen. */
  for (const [z, x, y] of [...J]) if (z <= 12) J.push([z, x, y, 1]);
  const c = await caches.open('gebiete-1'); let ok = 0, by = 0, bad = 0, i = 0; const L = laedt = {stop: false}, zeig = () => { const b = $('#gb'); if (b) { b.style.width = (ok + bad) / J.length * 100 + '%'; $('#gt').textContent = `${ok} von ${J.length} Teilen, ${nf(by / 1e6, 1)} MB`; } };
  layers('geb'); await Promise.all([0, 1, 2, 3, 4, 5].map(async () => { while (i < J.length && !L.stop) { const [z, x, y, hoch] = J[i++]; try { const r = await fetch((hoch ? HOEHE : url).replace('{z}', z).replace('{x}', x).replace('{y}', y), {cache: 'no-store'}); if (hoch && r.status === 404) { await c.put(`https://hoehe.lokal/${z}/${x}/${y}`, new Response(null, {status: 204})); ok++; zeig(); continue; } if (!r.ok) throw 0; const b = await r.blob(); await c.put(`https://${hoch ? 'hoehe' : 'karte'}.lokal/${z}/${x}/${y}`, new Response(b)); by += b.size; ok++; } catch { bad++; } zeig(); } }));
  laedt = null; if (ok) { S.gebiete.push({la, lo, rk, by, t: Date.now(), ganz: ok === J.length}); save(); } toast(L.stop ? 'Abgebrochen. Das Geladene bleibt gespeichert.' : bad ? `${bad} Teile fehlen. Bitte später nochmal speichern.` : `Gebiet gespeichert, ${nf(by / 1e6)} MB. Karte, Suche und Navigation gehen dort jetzt offline.`); if ($('#geb')) layers('geb');
}
function here() {
  toast('Suche GPS …');
  if (NATIV) { gpsOn(); if (me) { sheet.close(); follow = true; map.setView([me.la, me.lo], near()); place(me.la, me.lo, me.acc); } return; }
  navigator.geolocation?.getCurrentPosition(p => { const c = p.coords; toast('Standort gefunden.'); map.setView([c.latitude, c.longitude], 15); place(c.latitude, c.longitude, c.accuracy); }, () => toast('Standort nicht verfügbar. Bitte in den Browser-Einstellungen erlauben.'), {enableHighAccuracy: true, timeout: 20000, maximumAge: 0});
}
map.on('click', tipp);
function routeUrl(a) {
  const P = a.pts, n = a.c.dist, at = f => P[a.c.cum.findIndex(d => d >= n * f)];
  return G + 'dir/?api=1&origin=' + ll(P[0]) + '&destination=' + ll(P.at(-1)) + '&waypoints=' + encodeURIComponent([.25, .5, .75].map(f => ll(at(f))).join('|')) + '&travelmode=' + ({rad: 'bicycling', lauf: 'walking', gehen: 'walking'}[a.kind] || 'driving');
}

/* ---------- Aufzeichnen ---------- */
let R = null, watch = null, tick = null, lock = null, kept = 0;
async function wake() { if (NATIV) return NATIV.wach(!!N); try { lock = await navigator.wakeLock?.request('screen'); } catch { lock = null; } }
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { if (S.loc || R) gpsOn(); if (N || F) wake(); if (NATIV) nativ(); lotse(); fog(); live(); pos(); } else if (!N && (!R || R.paused) && !(NATIV && liveAn())) gpsOff(); if (R && !R.paused && document.visibilityState === 'visible') wake(); else if (R) keep(); });
const keep = () => { kept = Date.now(); if (!PREVIEW) kv('live', R && {kind: R.kind, car: R.car, pts: R.pts, t0: R.t0, off: R.off, lief: !R.paused, paused: true, pausedAt: R.pausedAt || Date.now()}); };
const clock = () => R.sim ? R.simT - R.t0 : (R.pausedAt || Date.now()) - R.t0 - R.off;
function point(p) {
  if (!R || R.paused) return;
  const q = R.pts.at(-1);
  if (q) {
    const d = dist(q, p), dt = p[3] - q[3];
    if (dt <= 0 || (d < 5 && !R.gap)) { if (dt > 3000) R.speed = 0; return; }
    if (d / dt * 1000 > 95) return;
    if (R.gap || (dt > 30000 && d > 250)) p[4] = 1;
    else { R.dist += d; R.speed = R.speed * .5 + d / dt * 1800; }
  }
  R.gap = false; R.pts.push(p);
  if (R.sim) { me = {la: p[0], lo: p[1], acc: 6, head: q ? Math.atan2((p[1] - q[1]) * Math.cos(p[0] * Math.PI / 180), p[0] - q[0]) * 180 / Math.PI : null}; if (follow && !sheet.open) map.setView([p[0], p[1]], Math.max(map.getZoom(), near()), {animate: false}); fog(); live(); }
  if (Date.now() - kept > 10000) keep();
}
function listen() {
  if (R.sim) { watch = setInterval(() => { const p = R.sim[R.i++]; if (!p) return finish(); R.simT = p[3]; point([...p]); live(); }, 60); return; }
  S.loc = true; save(); gpsOn();
}
const deaf = () => { clearInterval(watch); clearInterval(tick); if (!N) { lock?.release?.(); lock = null; } dienst(); };
function start() {
  if (!PREVIEW && !NATIV && !navigator.geolocation) return toast('Dieser Browser kann kein GPS.');
  R = {kind: S.kind, car: S.cars.find(c => c.kind === S.kind)?.id || '', pts: [], t0: Date.now(), off: 0, dist: 0, speed: 0}; follow = true;
  if (PREVIEW) { R.sim = simTrack(S.kind); R.i = 0; R.t0 = R.simT = R.sim[0][3]; }
  run();
}
function run() { R.paused = false; R.pausedAt = 0; listen(); if (!R.sim) wake(); tick = setInterval(live, 1000); panel(); dienst(); }
function pause() { R.paused = true; R.pausedAt = Date.now(); R.speed = 0; R.gap = true; deaf(); keep(); panel(); }
function resume() { R.off += Date.now() - R.pausedAt; run(); }
function finish() {
  if (!R.paused) pause();
  if (R.pts.length < 2 || R.dist < 20) { R = null; keep(); panel(); fog(); return toast('Zu kurz zum Speichern: weniger als 20 Meter aufgezeichnet.'); }
  const h = new Date(R.t0).getHours(), z = h < 5 ? 'Nacht' : h < 11 ? 'Morgen' : h < 14 ? 'Mittags' : h < 18 ? 'Nachmittags' : 'Abend';
  edit({id: uid(), kind: R.kind, car: R.car, note: '', pts: R.pts, title: z + ({auto: 'fahrt', motorrad: 'tour', rad: 'runde', lauf: 'lauf', gehen: 'spaziergang'})[R.kind]}, true);
}
/* Tacho: Skala je nach Art, bei Motor ab 130 (Richtgeschwindigkeit) rot */
const MAX = {auto: 240, motorrad: 240, rad: 60, lauf: 24, gehen: 12};
let vjetzt = 0;
function tacho(k) {
  const m = MAX[k], n = k === 'lauf' ? 6 : 12, P = (a, r) => { const w = a * Math.PI / 180; return (100 + Math.sin(w) * r).toFixed(1) + ' ' + (100 - Math.cos(w) * r).toFixed(1); }, W = v => -125 + v / m * 250, arc = (a, b, r) => `M${P(a, r)}A${r} ${r} 0 ${b - a > 180 ? 1 : 0} 1 ${P(b, r)}`; let s = '';
  for (let i = 0; i <= n * 2; i++) { const w = W(m * i / n / 2), h = i % 2; s += `<path d="M${P(w, 82)}L${P(w, h ? 77 : 71)}" stroke-width="${h ? 1.5 : 3}"${motor(k) && m * i / n / 2 >= 130 ? ' stroke="#ff5a45"' : ''}/>`; if (!h && (n < 12 || i % 4 === 0)) { const [x, y] = P(w, 59).split(' '); s += `<text x="${x}" y="${+y + 4}" font-size="12" font-weight="600">${nf(m * i / n / 2)}</text>`; } }
  return `<button type="button" class="tacho" data-do="gross" data-max="${m}" aria-label="Tacho, tippen für groß"><svg viewBox="0 0 200 186"><path d="${arc(-125, 125, 91)}" stroke="currentColor" opacity=".18" stroke-width="10" stroke-linecap="butt"/>${motor(k) ? `<path d="${arc(W(130), 125, 91)}" stroke="#ff5a45" opacity=".55" stroke-width="10" stroke-linecap="butt"/>` : ''}<path class="bogen" d="${arc(-125, 125, 91)}" pathLength="100" stroke="var(--red)" stroke-width="10" stroke-linecap="butt" stroke-dasharray="100 200" stroke-dashoffset="100"/>${s}<g class="nadel" style="transform:rotate(-125deg)"><path d="M100 48L100 16" stroke="var(--red)" stroke-width="5"/></g><text class="zahl" x="100" y="122">0</text><text x="100" y="142" font-size="14" font-weight="600">km/h</text></svg></button>`;
}
function zeiger() {
  const v = Math.max(0, R ? R.paused ? 0 : R.speed : vjetzt);
  document.querySelectorAll('.tacho').forEach(e => { const f = Math.min(1, v / e.dataset.max); e.querySelector('.nadel').style.transform = `rotate(${-125 + f * 250}deg)`; e.querySelector('.bogen').style.strokeDashoffset = 100 - f * 100; e.querySelector('.zahl').textContent = nf(v); });
  if ($('#gross').hidden) return;
  if (!R && !N) return gross(false);
  const s = N?.schritte[N.ix]; $('#g-n').textContent = N ? `${weite(s.d - N.pos)}: ${s.ziel ? N.name || 'Ziel' : s.text}` : '';
  $('#g-w').innerHTML = R ? `<div><b>${nf(R.dist / 1000, 1)}</b><span>km</span></div><div><b>${hms(clock())}</b><span>Zeit</span></div>` : `<div><b>${weite(N.laenge - N.pos)}</b><span>bis zum Ziel</span></div>`;
}
function gross(an) { const e = $('#gross'); e.hidden = !an; e.innerHTML = an ? `<p id="g-n"></p>${tacho(R ? R.kind : S.kind)}<div class="nums" id="g-w"></div><div><button data-do="grosszu">Zur Karte</button></div>` : ''; if (an) zeiger(); }
function live() {
  zeiger();
  if (!R || !$('#l-d')) return;
  $('#l-d').textContent = nf(R.dist / 1000, 2); $('#l-t').textContent = hms(clock());
  if ($('#l-v')) $('#l-v').textContent = R.speed > 1 ? hms(3600000 / R.speed) : '–';
  const z = R.pts.at(-1); $('#l-m').textContent = z ? 'MGRS ' + grid(z[0], z[1]) + (R.acc ? `, ±${nf(R.acc)} m` : '') : '';
  $('#l-g').textContent = R.err && !R.pts.length ? R.err : R.sim ? 'Testfahrt im Zeitraffer, ohne echtes GPS' : R.paused ? 'Pausiert' : R.acc == null ? 'Suche GPS …' : R.acc > 40 ? `GPS noch ungenau (${nf(R.acc)} m)` : NATIV ? 'Läuft auch bei ausgeschaltetem Bildschirm weiter' : 'Bildschirm anlassen, sonst stoppt das GPS';
}
function panel() {
  $('#rec').innerHTML = R ? (!foot(R.kind) ? `<div class="mit">${tacho(R.kind)}<div class="werte"><div><b id="l-d"></b><span class="mute">km gefahren</span></div><div><b id="l-t"></b><span class="mute">Zeit</span></div></div></div>` : `<div class="live"><div><b id="l-d"></b><span class="mute">km</span></div><div><b id="l-t"></b><span class="mute">Zeit</span></div><div><b id="l-v"></b><span class="mute">min/km</span></div></div>`) + `<p id="l-m"></p><p class="mute" id="l-g"></p><div class="row">${R.paused ? '<button class="go" data-do="resume">Weiter</button>' : '<button data-do="pause" style="min-height:56px;flex:1">Pause</button>'}<button class="${R.paused ? '' : 'go'}" style="min-height:56px;flex:1" data-do="finish">Beenden</button></div>`
    : `${N ? `<div style="width:156px;margin:auto">${tacho(S.kind)}</div>` : ''}<div class="row" style="flex-wrap:nowrap"><select id="kind" aria-label="Aktivität">${Object.entries(KINDS).map(([k, n]) => `<option value="${k}"${S.kind === k ? ' selected' : ''}>${n}</option>`).join('')}</select><button class="go" data-do="start">${PREVIEW ? 'Testfahrt' : 'Aufzeichnen'}</button></div><p id="pos" class="mute"></p>`;
  $('#fogstat').hidden = !!R; $('#fogstat').textContent = acts.length ? `${nf(area(), 1)} km² freigelegt${PREVIEW ? ' (Beispiel)' : ''}` : 'Fahr los und lichte den Nebel'; live(); pos();
}

/* ---------- Ansichten ---------- */
let filt = '', q = '', tab = 'f', chart = 'motor', stab = 'zahlen';
function mini(pts, B = 300) {
  const c = Math.cos(pts[0][0] * Math.PI / 180), P = pts.filter((_, i) => i % Math.ceil(pts.length / 200) === 0).map(p => [p[1] * c, -p[0]]), xs = P.map(p => p[0]), ys = P.map(p => p[1]), x = Math.min(...xs), y = Math.min(...ys), w = Math.max(...xs) - x || 1e-5, h = Math.max(...ys) - y || 1e-5, k = Math.min((B - 40) / w, 110 / h);
  const d = P.map(p => ((p[0] - x) * k + B / 2 - w * k / 2).toFixed(1) + ' ' + ((p[1] - y) * k + 75 - h * k / 2).toFixed(1)).join('L');
  return `<svg viewBox="0 0 ${B} 150" aria-hidden="true"><path d="M${d}" stroke-width="22"/><path d="M${d}" stroke="var(--red)" stroke-width="3.500"/></svg>`;
}
const nums = a => `<div class="nums"><div><b>${km(a.c.dist)}</b><span>Strecke</span></div><div><b>${hms(a.c.move)}</b><span>in Bewegung</span></div><div><b>${tempo(a.kind, a.c.dist, a.c.move)}</b><span>${foot(a.kind) ? 'Pace' : 'Schnitt'}</span></div></div>`;
/* Kompakte Zeile: kleine Streckenform, Titel, eine Zeile Daten */
const monat = t => new Date(t).toLocaleDateString('de-DE', {month: 'long', year: 'numeric'}), kurz = t => new Date(t).toLocaleDateString('de-DE', {weekday: 'short', day: 'numeric', month: 'short'});
function monate(L, zeit, meter, zeile) {
  const g = new Map(); L.forEach(a => { const m = monat(zeit(a)); g.has(m) || g.set(m, []); g.get(m).push(a); });
  return [...g].map(([m, l]) => `<div class="row sp monat"><h2>${m}</h2><span class="mute">${meter ? `${l.length} ${l.length === 1 ? 'Fahrt' : 'Fahrten'}, ${nf(l.reduce((s, a) => s + meter(a), 0) / 1000)} km` : ''}</span></div><div class="list">${l.map(zeile).join('')}</div>`).join('');
}
function vFahrten() {
  const L1 = acts.filter(a => (!filt || a.kind === filt) && (a.title + ' ' + a.note).toLowerCase().includes(q.toLowerCase()));
  $('#v-fahrten').innerHTML = `<h1>Fahrten</h1>
  <div class="seg tabs"><button data-do="tab" data-k="f" aria-pressed="${tab === 'f'}">Alle Fahrten</button><button data-do="tab" data-k="s" aria-pressed="${tab === 's'}">Segmente</button></div>` + (tab === 'f' ? `${acts.length > 5 ? `
  <div class="row" style="flex-wrap:nowrap"><input id="q" type="search" placeholder="Suchen" aria-label="Fahrten durchsuchen" value="${esc(q)}"><select id="filt" aria-label="Art filtern"><option value="">Alle Arten</option>${Object.entries(KINDS).map(([k, n]) => `<option value="${k}"${filt === k ? ' selected' : ''}>${n}</option>`).join('')}</select></div>` : ''}
  ${monate(L1, a => a.pts[0][3], a => a.c.dist, a => `<button class="act" data-do="show" data-id="${esc(a.id)}">${mini(a.pts, 150)}<span><h3>${esc(a.title)}</h3><span class="mute">${KINDS[a.kind]}, ${kurz(a.pts[0][3])}</span><span class="werte1"><b>${km(a.c.dist)}</b>${hms(a.c.move)}</span></span></button>`) || `<p style="margin-top:18px">${acts.length ? 'Nichts gefunden.' : 'Noch keine Fahrten. Starte eine auf der Karte oder hol dir alte Fahrten als GPX-Datei, zum Beispiel aus Strava.'}</p>`}<label class="file unten1">GPX-Dateien importieren<input id="gpx" type="file" multiple></label>`
  : `${S.segs.map(s => { const t = acts.map(a => [a, match(s, a)]).filter(x => x[1]).sort((a, b) => a[1] - b[1]), b = t[0]?.[1]; return `<div class="kasten"><div><h3>${esc(s.name)}</h3><span class="mute">${KINDS[s.kind]}, ${nf(s.len / 1000, 2)} km</span></div><div>${t.slice(0, 5).map(([a, ms], i) => `<div class="split" style="grid-template-columns:76px 1fr 56px"><span>${new Date(a.pts[0][3]).toLocaleDateString('de-DE', {day: '2-digit', month: '2-digit', year: '2-digit'})}</span><div class="bar"><i style="width:${b / ms * 100}%${i ? ';opacity:.55' : ''}"></i></div><span>${hms(ms)}</span></div>`).join('') || '<p>Keine passende Fahrt mehr vorhanden.</p>'}</div><div><button class="txt" data-do="delseg" data-id="${esc(s.id)}" style="padding-left:0">Segment löschen</button></div></div>`; }).join('') || '<p style="margin-bottom:12px">Noch keine Segmente.</p>'}<p class="mute" style="margin-top:16px">Ein Segment ist ein Streckenstück, auf dem du deine Zeiten vergleichst. Lege es in einem Lauf oder einer Radfahrt an.</p>${bahnListe()}`);
}
const odo = c => +c.base + acts.filter(a => a.car === c.id).reduce((s, a) => s + a.c.dist, 0) / 1000;
function vGarage() {
  $('#v-garage').innerHTML = `<div class="row sp"><h1>Garage</h1><button data-do="car">Hinzufügen</button></div><div class="list" style="margin-top:20px">${S.cars.map(autoKarte).join('') || '<p>Noch leer. Lege dein Auto, Motorrad oder Rad an. Neue Kilometer werden dann automatisch dazugezählt.</p>'}</div>`;
}
const week = t => { const d = new Date(t); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - (d.getDay() + 6) % 7); return d; };
function vIch() {
  const W = [...Array(8)].map((_, i) => { const d = week(Date.now()); d.setDate(d.getDate() - 7 * (7 - i)); return d; }), inC = a => chart === 'motor' ? motor(a.kind) : !motor(a.kind);
  const sum = W.map(w => acts.filter(a => inC(a) && +week(a.pts[0][3]) === +w).reduce((s, a) => s + a.c.dist, 0) / 1000), mx = Math.max(...sum, 1);
  const tot = acts.reduce((s, a) => s + a.c.dist, 0) / 1000, ar = area();
  $('#v-ich').innerHTML = `<div class="row sp"><h1>Statistik</h1><button class="rund" data-do="einst" aria-label="Einstellungen"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h9M19 7h1M4 17h1M11 17h9"/><circle cx="16" cy="7" r="2.500"/><circle cx="8" cy="17" r="2.500"/></svg></button></div>
  <div class="seg tabs">${[['zahlen', 'Übersicht'], ['best', 'Rekorde'], ['abz', 'Abzeichen']].map(([k, n]) => `<button data-do="stab" data-k="${k}" aria-pressed="${stab === k}">${n}</button>`).join('')}</div>` + ({
  zahlen: () => `<div class="drei"><div><b>${nf(ar, 1)}</b><span>km² freigelegt</span></div><div><b>${nf(tot)}</b><span>km insgesamt</span></div><div><b>${acts.length}</b><span>${acts.length === 1 ? 'Fahrt' : 'Fahrten'}</span></div></div>
  <div class="row sp kopf"><h2>Pro Woche</h2><div class="seg" style="min-width:180px"><button data-do="chart" data-k="motor" aria-pressed="${chart === 'motor'}">Motor</button><button data-do="chart" data-k="sport" aria-pressed="${chart === 'sport'}">Sport</button></div></div><div class="weeks">${sum.map((s, i) => `<div>${s ? nf(s) : ''}<i style="height:${s / mx * 135}px"></i>${W[i].getDate()}.${W[i].getMonth() + 1}.</div>`).join('')}</div><p class="mute" style="margin-top:6px">Kilometer, Woche ab Montag</p>
  ${wochenBlock()}`,
  best: bestBlock, abz: abzBlock
  })[stab]();
}
const einst = () => open(`${head('Einstellungen')}<h2>Automatische Sicherung</h2>${siBlock()}<h2>Sicherung als Datei</h2><p>Alles bleibt auf diesem Gerät, außer was du im Reiter „Crew“ selbst teilst oder automatisch sicherst. Beim Löschen der ${NATIV ? 'App' : 'Browserdaten'} geht es verloren, sichere es deshalb ab und zu.</p><div class="row"><button data-do="backup">Sicherung ${PREVIEW ? 'kopieren' : 'speichern'}</button><label class="file">Sicherung laden<input id="restore" type="file" accept=".json"></label></div>
  <h2>Wochenziel Sport</h2><label>Eigenes Ziel in km<input id="goal" type="number" inputmode="numeric" min="1" max="999" value="${S.ziel || ''}" placeholder="Automatisch"></label><p class="mute">Leer lassen, dann wächst das Ziel mit dir mit.</p>
  <h2>Privatsphäre</h2><label class="wahl" style="font-weight:400"><input id="schutz" type="checkbox"${S.schutz ? ' checked' : ''}>300 Meter um Start, Ziel, Zuhause und Arbeit verbergen</label><p class="mute">Gilt für Live-Standort, geteilte Fahrten und die Crew-Karte. Schon geteilte Fahrten ändern sich nicht.</p><label class="wahl" style="font-weight:400"><input id="trim" type="checkbox"${S.trim ? ' checked' : ''}>Beim GPX-Export Anfang und Ende (je 300 m) und alles rund um Zuhause und Arbeit weglassen</label>`);
const VIEWS = {karte() { panel(); map.invalidateSize({pan: false}); if (passen) fit(); fog(); }, fahrten: vFahrten, garage: vGarage, ich: vIch, crew() { vCrew(); if (C.sitz) crewLaden(); }};
let view = 'karte';
function draw() { VIEWS[view](); }
function seite() {
  const h = location.hash.slice(1); view = VIEWS[h] ? h : 'karte';
  for (const v in VIEWS) $('#v-' + v).hidden = v !== view;
  document.querySelectorAll('nav a').forEach(a => a.hash === '#' + view ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')); draw();
}
addEventListener('hashchange', seite);

/* ---------- Detail und Formulare ---------- */
let cur = null, pending = null;
function show(a) {
  cur = a; const st = motor(a.kind) ? 5000 : 1000, sp = []; let i0 = 0;
  for (let i = 1; i < a.c.cum.length; i++) if (a.c.cum[i] - a.c.cum[i0] >= st) { sp.push((a.c.mov[i] - a.c.mov[i0]) * st / (a.c.cum[i] - a.c.cum[i0])); i0 = i; }
  const fast = Math.min(...sp), car = S.cars.find(c => c.id === a.car), hasE = a.pts.filter(p => p[2] != null).length > 5;
  open(`${head(esc(a.title))}<p class="mute">${KINDS[a.kind]}, ${day(a.pts[0][3])}, ${new Date(a.pts[0][3]).toLocaleTimeString('de-DE', {hour: '2-digit', minute: '2-digit'})} Uhr${car ? ', ' + esc(car.name) : ''}</p><div id="dmap"></div>${nums(a)}<div class="nums"><div><b>${hms(a.c.dur)}</b><span>Gesamtzeit</span></div>${hasE ? `<div><b>${nf(a.c.gain)} m</b><span>Anstieg</span></div>` : ''}<div><b>${nf(a.fresh)}</b><span>neue Felder</span></div></div>${a.note ? `<p style="white-space:pre-line">${esc(a.note)}</p>` : ''}
  <div class="row">${teilKnopf(a)}${motor(a.kind) && kreise(a).length ? '<button data-do="runden">Rundenzeiten</button>' : ''}<button data-do="edit">Bearbeiten</button><button data-do="gpx">GPX ${PREVIEW ? 'kopieren' : 'speichern'}</button><button class="txt" data-do="del">Löschen</button></div>
  ${hasE ? '<h2>Höhenprofil</h2><svg id="prof" role="img" aria-label="Höhenprofil"></svg>' : ''}
  <details><summary>In Google Maps oder Apple Karten</summary><div class="row">${link(routeUrl(a), 'Strecke in Google Maps')}${link(A + 'daddr=' + ll(a.pts[0]), 'Zum Start mit Apple Karten')}</div><p class="mute">Google Maps bekommt Start, Ziel und drei Zwischenpunkte und kann dazwischen anders fahren.</p></details>
  ${sp.length > 1 ? `<details><summary>Abschnitte</summary><div>${sp.map((t, i) => `<div class="split"><span>${(i + 1) * st / 1000} km</span><div class="bar"><i style="width:${fast / t * 100}%"></i></div><span>${tempo(a.kind, st, t)}</span></div>`).join('')}</div></details>` : ''}
  ${!motor(a.kind) && a.c.dist > 400 ? `<details><summary>Segment anlegen</summary><form id="segf" style="display:grid;gap:12px"><label>Name<input id="sname" required maxlength="60" placeholder="z. B. Anstieg am See"></label><label>Start: <span id="so"></span><input id="s0" type="range" min="0" max="${a.pts.length - 2}" value="${a.pts.length * .2 | 0}"></label><label>Ziel: <span id="s1o"></span><input id="s1" type="range" min="1" max="${a.pts.length - 1}" value="${a.pts.length * .5 | 0}"></label><div><button class="go">Segment speichern</button></div></form></details>` : ''}
`);
  dmap = L.map('dmap'); const parts = []; a.pts.forEach((p, i) => { if (!i || p[4]) parts.push([]); parts.at(-1).push([p[0], p[1]]); });
  dmap.fitBounds(parts.flat(), {padding: [20, 20], maxZoom: 17, animate: false}); tiles(dmap, a.kind);
  { const alle = acts.map(x => x.pts); new Decke(z => nebel(z, alle)).addTo(dmap); }
  L.polyline(parts, {color: look().route, weight: 4}).addTo(dmap);
  if (hasE) {
    profilBild($('#prof'), a.pts.map((p, i) => [a.c.cum[i], p[2]]).filter(p => p[1] != null), a.c.dist);
  }
  if ($('#segf')) {
    const hl = L.polyline([], {color: STILE[S.stil]?.farben && !STILE[S.stil].hell ? '#ffffff' : '#0d2b2f', weight: 7}).addTo(dmap), up = () => { const x = +$('#s0').value, y = +$('#s1').value; $('#so').textContent = nf(a.c.cum[x] / 1000, 2) + ' km'; $('#s1o').textContent = nf(a.c.cum[y] / 1000, 2) + ' km'; hl.setLatLngs(a.pts.slice(x, y + 1).map(p => [p[0], p[1]])); };
    $('#s0').oninput = $('#s1').oninput = up; up();
  }
}
function edit(a, isNew) {
  pending = [a, isNew];
  open(`<h1 style="font-size:26px">${isNew ? 'Geschafft! Fahrt speichern' : 'Fahrt bearbeiten'}</h1>${isNew ? `<div class="nums"><div><b>${km(R.dist)}</b><span>Strecke</span></div></div>` : ''}<form id="actf" style="display:grid;gap:14px"><label>Titel<input id="f-title" required maxlength="80" value="${esc(a.title)}"></label><label>Art<select id="f-kind">${Object.entries(KINDS).map(([k, n]) => `<option value="${k}"${a.kind === k ? ' selected' : ''}>${n}</option>`).join('')}</select></label><label>Fahrzeug<select id="f-car"><option value="">Keins</option>${S.cars.map(c => `<option value="${esc(c.id)}"${a.car === c.id ? ' selected' : ''}>${esc(c.name)}</option>`).join('')}</select></label><label>Notiz<textarea id="f-note" rows="3" maxlength="1000">${esc(a.note)}</textarea></label><div class="row"><button class="go">Speichern</button><button type="button" data-do="close">${isNew ? 'Zurück zur Aufzeichnung' : 'Abbrechen'}</button>${isNew ? '<button type="button" class="txt" data-do="discard">Verwerfen</button>' : ''}</div></form>`);
}
function carForm(c = {}) {
  const f = (id, l, v, x = 'type="number" inputmode="numeric" min="0"') => `<label>${l}<input id="${id}" ${x} value="${esc(v ?? '')}"></label>`;
  open(`<h1 style="font-size:26px">${c.id ? 'Fahrzeug bearbeiten' : 'Neues Fahrzeug'}</h1><form id="carf" data-id="${esc(c.id || '')}" style="display:grid;gap:14px">${f('c-name', 'Name', c.name, 'required maxlength="60" placeholder="z. B. Golf 7"')}<label>Art<select id="c-kind">${['auto', 'motorrad', 'rad'].map(k => `<option value="${k}"${c.kind === k ? ' selected' : ''}>${KINDS[k]}</option>`).join('')}</select></label>${f('c-year', 'Baujahr', c.year)}${f('c-ps', 'Leistung in PS', c.ps)}${f('c-odo', 'Aktueller Kilometerstand', c.id ? Math.round(odo(c)) : '')}<label>Antrieb<select id="c-antrieb">${[['', 'Benzin oder Diesel'], ['strom', 'Strom']].map(([k, n]) => `<option value="${k}"${(c.antrieb || '') === k ? ' selected' : ''}>${n}</option>`).join('')}</select></label><label>Umbauten und Notizen<textarea id="c-mods" rows="3" maxlength="1500">${esc(c.mods)}</textarea></label><div class="row"><button class="go">Speichern</button><button type="button" data-do="close">Abbrechen</button>${c.id ? `<button type="button" class="txt" data-do="delcar" data-id="${esc(c.id)}">Löschen</button>` : ''}</div></form>`);
}
document.addEventListener('submit', e => {
  e.preventDefault(); const val = i => $('#' + i).value.trim();
  if (e.target.id === 'actf') {
    const [a, isNew] = pending; Object.assign(a, {title: val('f-title') || 'Fahrt', kind: val('f-kind'), car: val('f-car'), note: val('f-note')});
    const alt = isNew && stand(); if (isNew) { acts.push(a); R = null; keep(); } putAct(a); index(); if (!alt || !jubel(alt)) sheet.close(); draw(); if (C.karte) karteHoch().catch(() => {}); if (isNew) toast(`Gespeichert. ${nf(a.fresh)} neue Felder entdeckt.`);
  } else if (e.target.id === 'carf') {
    const id = e.target.dataset.id, c = S.cars.find(x => x.id === id) || {id: uid(), base: 0, wart: [], tank: []}, n = i => val(i) === '' ? '' : +val(i);
    Object.assign(c, {name: val('c-name'), kind: val('c-kind'), year: n('c-year'), ps: n('c-ps'), antrieb: val('c-antrieb'), mods: val('c-mods')});
    if (!id) { c.base = +n('c-odo'); S.cars.push(c); } else if (n('c-odo') !== Math.round(odo(c))) c.base += n('c-odo') - odo(c);
    save(); sheet.close(); draw(); if (!id) toast('Gespeichert. Trag unter „Wartung“ ein, woran ich dich erinnern soll.');
  } else if (e.target.id === 'favf') {
    const art = val('v-art'), id = e.target.dataset.id, n = val('v-name') || FAV[art].name; if (art !== 'stern') S.fav = S.fav.filter(f => f.art !== art || f.id === id);
    if (id) Object.assign(S.fav.find(f => f.id === id), {art, name: n}); else S.fav.push({id: uid(), art, name: n, la: favOrt.la, lo: favOrt.lo});
    save(); sheet.close(); fog(); if (C.karte) karteHoch().catch(() => {}); toast(`„${n}“ gespeichert.`);
  } else if (WERKFORM[e.target.id]) { WERKFORM[e.target.id](val, e.target);
  } else if (CREWFORM[e.target.id]) { tu(e.target.querySelector('button'), () => CREWFORM[e.target.id](val));
  } else if (e.target.id === 'keyf') {
    const k = val('gkey'); if (!k) return; gkey = k; sess = {}; kv('gkey', k); if (!google(S.base)) S.base = 'satellite'; save(); tiles(map); layers();
  } else if (e.target.id === 'gof') {
    const p = parse(val('go')); if (!p) { const w = val('go').toLowerCase(); return finden((e, x) => (titel(x).toLowerCase().includes(w)) || (e === 'poi' && (KAT[katVon(x)]?.name.toLowerCase().includes(w) || w.length > 1 && KUECHE[kuecheVon(x)]?.[1].split(' ').some(b => w.length > 2 && b.startsWith(w) || w.startsWith(b)))), 8, val('go')); }
    map.setView(p, 14); place(p[0], p[1]);
  } else if (e.target.id === 'segf') {
    const x = +$('#s0').value, y = +$('#s1').value, len = cur.c.cum[y] - cur.c.cum[x];
    if (y <= x || len < 200) return toast('Das Ziel muss mindestens 200 m hinter dem Start liegen.');
    S.segs.push({id: uid(), name: val('sname'), kind: cur.kind, len, pts: cur.pts.slice(x, y + 1).map(p => [p[0], p[1]])}); save(); sheet.close(); tab = 's'; location.hash === '#fahrten' ? draw() : location.hash = 'fahrten'; toast('Segment gespeichert.');
  }
});

/* ---------- Import, Export ---------- */
async function give(name, text, type) {
  if (PREVIEW) { try { await navigator.clipboard.writeText(text); toast('In die Zwischenablage kopiert.'); } catch { toast('Kopieren wurde vom Browser blockiert.'); } return; }
  if (NATIV) return NATIV.speichern(name, text, type);
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], {type})); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
function toGpx(a) {
  const n = a.c.dist, heim = S.fav.filter(f => f.art !== 'stern'), P = []; let luecke = false;
  a.pts.forEach((p, i) => { if (S.trim && (a.c.cum[i] < 300 || a.c.cum[i] > n - 300 || heim.some(f => dist([f.la, f.lo], p) < 300))) { luecke = true; return; } P.push(luecke && P.length ? [p[0], p[1], p[2], p[3], 1] : p); luecke = false; });
  if (P.length < 2) return null;
  return `<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="Freifahrt" xmlns="http://www.topografix.com/GPX/1/1"><trk><name>${esc(a.title)}</name><trkseg>` + P.map((p, i) => (i && p[4] ? '</trkseg><trkseg>' : '') + `<trkpt lat="${p[0]}" lon="${p[1]}">${p[2] == null ? '' : `<ele>${p[2]}</ele>`}<time>${new Date(p[3]).toISOString()}</time></trkpt>`).join('') + '</trkseg></trk></gpx>';
}
function fromGpx(text, file) {
  const x = new DOMParser().parseFromString(text, 'application/xml'), pts = [];
  for (const s of x.getElementsByTagNameNS('*', 'trkseg')) [...s.getElementsByTagNameNS('*', 'trkpt')].forEach((p, i) => {
    const t = Date.parse(p.getElementsByTagNameNS('*', 'time')[0]?.textContent), e = parseFloat(p.getElementsByTagNameNS('*', 'ele')[0]?.textContent), q = [+p.getAttribute('lat'), +p.getAttribute('lon'), isFinite(e) ? Math.round(e) : null, t];
    if (Math.abs(q[0]) <= 85 && Math.abs(q[1]) <= 180 && isFinite(t)) { if (!i && pts.length) q[4] = 1; pts.push(q); }
  });
  if (pts.length < 2) throw Error(file);
  const c = calc(pts), v = c.move ? c.dist / c.move * 3600 : 0, ty = (x.getElementsByTagNameNS('*', 'type')[0]?.textContent || '').toLowerCase();
  const kind = /run/.test(ty) ? 'lauf' : /walk|hik/.test(ty) ? 'gehen' : /rid|cycl|bik/.test(ty) ? 'rad' : v < 6.5 ? 'gehen' : v < 14 ? 'lauf' : v < 32 ? 'rad' : 'auto';
  return {id: uid(), kind, car: '', note: '', title: (x.querySelector('trk > name')?.textContent || file.replace(/\.gpx$/i, '')).slice(0, 80), pts, c};
}
document.addEventListener('change', async e => {
  const t = e.target;
  crewSchalter(t); if (t.id === 'kind') { S.kind = t.value; save(); panel(); kindNeu(); }
  if (t.id === 'filt') { filt = t.value; draw(); }
  if (t.id === 'goal') { S.ziel = Math.min(999, Math.max(0, Math.round(+t.value) || 0)); t.value = S.ziel || ''; save(); draw(); }
  if (t.id === 'trim') { S.trim = t.checked; save(); }
  if (t.id === 'schutz') { S.schutz = t.checked; save(); if (C.karte) karteHoch().catch(() => {}); }
  if (t.id === 'gpx') {
    let ok = 0, bad = 0, dup = 0;
    for (const f of [...t.files]) try { const a = fromGpx(await f.text(), f.name); if (acts.some(b => b.pts[0][3] === a.pts[0][3] && b.pts.length === a.pts.length)) { dup++; continue; } acts.push(a); await putAct(a); ok++; } catch { bad++; }
    index(); draw(); toast(`${ok} importiert${dup ? `, ${dup} schon vorhanden` : ''}${bad ? `, ${bad} nicht lesbar (Datei braucht Punkte mit Zeitangabe)` : ''}.`);
  }
  if (t.id === 'restore') try {
    const n = await einspielen(JSON.parse(await t.files[0].text())); toast(`${n} Fahrten wiederhergestellt.`);
  } catch { toast('Das ist keine gültige Freifahrt-Sicherung.'); }
});
async function einspielen(d) {
    const good = d.acts.filter(a => KINDS[a.kind] && a.id && Array.isArray(a.pts) && a.pts.length > 1 && a.pts.every(p => isFinite(p[0]) && isFinite(p[1]) && isFinite(p[3])));
    const isNew = good.filter(a => !acts.some(b => b.id === a.id)).map(({id, kind, title, note, car, pts}) => ({id, kind, title, note, car, pts}));
    for (const a of isNew) { acts.push(a); await putAct(a); }
    for (const k of ['cars', 'segs', 'fav', 'bahnen', 'touren']) for (const o of d.set?.[k] || []) if (o.id && (k === 'touren' ? KINDS[o.kind] && isFinite(o.laenge) && Array.isArray(o.pts) && o.pts.length > 1 && o.pts.every(p => isFinite(p[0]) && isFinite(p[1])) : k === 'bahnen' ? isFinite(o.la) && isFinite(o.lo) && Array.isArray(o.zeiten) : k === 'fav' ? FAV[o.art] && isFinite(o.la) && isFinite(o.lo) : KINDS[o.kind]) && !(S[k] ??= []).some(p => p.id === o.id)) S[k].push(o);
    S.ziel ||= +d.set?.ziel || 0; werkAuf(); save(); index(); draw(); fog(); return isNew.length;
}
document.addEventListener('input', e => { if (e.target.id === 'go') e.target.setCustomValidity(''); if (e.target.id === 'q') { q = e.target.value; const p = e.target.selectionStart; vFahrten(); $('#q').focus(); $('#q').setSelectionRange(p, p); } });

/* ---------- Knöpfe ---------- */
const DO = {
  ...CREWDO,
  fav: () => favForm(favOrt), favgeh: d => { const f = S.fav.find(f => f.id === d.id); follow = false; map.setView([f.la, f.lo], Math.max(map.getZoom(), near())); favZeig(f); },
  favneu: d => { if (!me) { sheet.close(); return toast('Tippe auf der Karte auf den Ort und dann auf „Als Lieblingsort speichern“.'); } favOrt = {la: me.la, lo: me.lo, art: d.k, name: FAV[d.k].name}; favForm(favOrt); toast('Dein jetziger Standort. Für einen anderen Ort: schließen und auf die Karte tippen.'); },
  favweg: () => { const f = favOrt; S.fav = S.fav.filter(x => x !== f); save(); sheet.close(); fog(); toast('Lieblingsort gelöscht.', 'Rückgängig', () => { S.fav.push(f); save(); fog(); }); },
  gross: () => gross(true), grosszu: () => gross(false),
  reiter: d => layers(d.k), coord, here, layers: () => layers('stil'), route: () => { sammel = null; stopps = []; if (N) stopp(); route(); }, rart: d => route(d.k), los, ende: () => stopp('Navigation beendet.'),
  ort: d => { const o = treffer[+d.i]; follow = false; map.setView([o.la, o.lo], 17); place(o.la, o.lo, 0, o); }, nahe: d => finden((e, p) => e === 'poi' && KAT[d.k].ist(p), d.k === 'essen' ? 60 : 12, KAT[d.k].name, d.k === 'essen' ? '' : undefined),
  kueche: d => finden((e, p) => e === 'poi' && passt(p, d.k), KETTE[d.k] ? 3 : 12, KUECHE[d.k][0], d.k, Pk.da.size ? 14 : 6),
  kat: d => { S.orte = S.orte.includes(d.k) ? S.orte.filter(k => k !== d.k) : [...S.orte, d.k]; save(); const y = sheet.scrollTop; layers(); sheet.scrollTop = y; tiles(map); },
  ton: (d, b) => { S.ton = !S.ton; save(); b.textContent = 'Ansage: ' + (S.ton ? 'an' : 'aus'); if (!S.ton) self.speechSynthesis?.cancel(); },
  gebiet: d => gebiet(+d.k), gstop: () => { laedt.stop = true; }, gweg: async (d, b) => { if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = 'Wirklich alle löschen?'; return; } await caches.delete('gebiete-1'); S.gebiete = []; save(); layers('geb'); },
  base: d => { if (google(d.k) && (FRAMED || !gkey)) return toast(FRAMED ? 'Google Maps geht nur in der installierten App.' : 'Dafür brauchst du zuerst einen Google-Schlüssel, siehe unten.'); S.base = d.k; save(); tiles(map); layers(); },
  stil: d => { S.stil = d.k; S.base = 'eigen'; save(); dress(); tiles(map); fog(); const y = sheet.scrollTop; layers(); sheet.scrollTop = y; },
  mist: d => { S.mist = +d.k; save(); fog(); layers(); },
  nokey: () => { gkey = ''; sess = {}; if (google(S.base)) S.base = 'eigen'; kv('gkey', ''); save(); tiles(map); layers(); }, copy: async d => { try { await navigator.clipboard.writeText(d.k === 'm' ? grid(...spot) : deg(...spot)); $('#body [data-k=' + d.k + ']').textContent = 'Kopiert'; } catch { toast('Kopieren wurde blockiert.'); } },
  start, pause, resume, finish, close: () => sheet.close(),
  einst, rekord: d => rekordBlatt(+d.i), ansehen: () => { sheet.close(); stab = 'abz'; location.hash = 'ich'; draw(); }, stab: d => { stab = d.k; draw(); $('#v-ich').scrollTop = 0; }, tab: d => { tab = d.k; draw(); $('#v-fahrten').scrollTop = 0; }, chart: d => { chart = d.k; const y = $('#v-ich').scrollTop; draw(); $('#v-ich').scrollTop = y; },
  show: d => show(acts.find(a => a.id === d.id)), edit: () => edit(cur, false),
  gpx: () => { const s = toGpx(cur); s ? give(cur.title.replace(/[^\wäöüÄÖÜß-]+/g, '_') + '.gpx', s, 'application/gpx+xml') : toast('Zu kurz: Nach dem Weglassen von Anfang und Ende bleibt nichts übrig.'); },
  del: () => { const a = cur; acts = acts.filter(b => b !== a); delAct(a.id); if (C.geteilt[a.id]) zurueck(a.id).catch(() => toast('Die geteilte Kopie ist noch online. Lösche sie im Reiter „Crew“ später.')); index(); sheet.close(); draw(); toast('Fahrt gelöscht.', 'Rückgängig', () => { acts.push(a); putAct(a); index(); draw(); }); },
  discard: (d, b) => { if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = 'Wirklich verwerfen?'; return; } R = null; keep(); sheet.close(); draw(); },
  car: d => carForm(S.cars.find(c => c.id === d.id)),
  delcar: d => { const c = S.cars.find(c => c.id === d.id); S.cars = S.cars.filter(x => x !== c); save(); sheet.close(); draw(); toast('Fahrzeug gelöscht.', 'Rückgängig', () => { S.cars.push(c); save(); draw(); }); },
  delseg: d => { const s = S.segs.find(c => c.id === d.id); S.segs = S.segs.filter(x => x !== s); save(); draw(); toast('Segment gelöscht.', 'Rückgängig', () => { S.segs.push(s); save(); draw(); }); },
  backup: () => give('freifahrt-sicherung.json', JSON.stringify({app: 'freifahrt', set: S, acts: acts.map(({id, kind, title, note, car, pts}) => ({id, kind, title, note, car, pts}))}), 'application/json')
};
document.addEventListener('click', e => { const b = e.target.closest('[data-do]'); if (b) DO[b.dataset.do](b.dataset, b); });

/* ---------- Beispieldaten, nur in der Vorschau ---------- */
function loop(seed, r, mean, kmh, t0, step) {
  const c = [51.72, 10.55], P = [], n = 900, ph = k => Math.sin(seed * 12.9 + k * 78.2) * 6.28, at = u => { const w = ph(0) + u * 6.283; let q = r; for (let k = 2; k < 8; k++) q += r * .42 / k * (Math.sin(k * w + ph(k)) - Math.sin(k * ph(0) + ph(k))); return [c[0] + (Math.sin(w) * q - Math.sin(ph(0)) * r) / 111, c[1] + (Math.cos(w) * q - Math.cos(ph(0)) * r) / 69]; };
  let t = t0, last = null, acc = 0;
  for (let i = 0; i <= n * 4; i++) { const p = at(i / n / 4); if (last) { const d = dist(last, p); acc += d; t += d / (kmh * (1 + .22 * Math.sin(i / 170 + mean)) / 3.6) * 1000; } if (!last || acc >= step) { P.push([p[0], p[1], Math.round(340 + 130 * Math.sin(i / 570 + seed) + 40 * Math.sin(i / 210)), Math.round(t)]); acc = 0; } last = p; }
  return P;
}
const simTrack = k => loop(9.4, motor(k) ? 5 : 1.6, 1, {auto: 62, motorrad: 70, rad: 23, lauf: 10.5, gehen: 5}[k], Date.now(), motor(k) ? 60 : 20);
function demo() {
  const ago = (d, h) => { const x = new Date(); x.setDate(x.getDate() - d); x.setHours(h, 12, 0, 0); return +x; };
  S.cars = [{id: 'a', name: 'Golf 7 Variant', kind: 'auto', year: 2017, ps: 150, base: 98240, wart: [{id: 'w1', name: 'Ölwechsel', km: 104000, tag: '', ekm: 15000, emon: ''}, {id: 'w2', name: 'TÜV', km: '', tag: plusMon(1), ekm: '', emon: 24}], tank: [{id: 't1', t: ago(30, 9), km: 97100, l: 48, p: 81.5, voll: true}, {id: 't2', t: ago(12, 9), km: 97840, l: 45.1, p: 77.9, voll: true}], mods: 'Sommer: 18 Zoll\nWinter: 16 Zoll\nDachbox liegt im Keller'}, {id: 'b', name: 'Gravelbike', kind: 'rad', year: 2022, base: 1860, wart: [{id: 'w3', name: 'Kette pflegen', km: 1950, tag: '', ekm: 300, emon: ''}], tank: [], mods: ''}];
  S.fav = [{id: 'h', art: 'haus', name: 'Zuhause', la: 51.7139, lo: 10.5178}, {id: 'w', art: 'arbeit', name: 'Arbeit', la: 51.7262, lo: 10.6105}];
  acts = [[1, 6.5, 'auto', 'Kurvenrunde am Sonntag', 58, 1, 11, 'a'], [2, 4.2, 'rad', 'Schotter und Aussicht', 21, 4, 15, 'b'], [3.3, 1.1, 'lauf', 'Feierabendrunde', 10.9, 2, 18, ''], [3.3, 1.1, 'lauf', 'Lockerer Dauerlauf', 10.1, 9, 18, ''], [3.3, 1.1, 'lauf', 'Tempo getestet', 11.6, 16, 17, ''], [4.6, 8.5, 'auto', 'Abendfahrt über die Dörfer', 63, 12, 19, 'a'], [6.1, 7, 'auto', 'Umweg zum Baumarkt', 49, 24, 10, 'a'], [7.7, 5, 'rad', 'Große Talrunde', 23, 31, 9, 'b'], [5.2, 6, 'auto', 'Ausflug mit Picknick', 55, 38, 12, 'a']]
    .map(([s, r, kind, title, v, d, h, car], i) => ({id: 'd' + i, kind, title, note: '', car, pts: loop(s, r, i, v, ago(d, h), motor(kind) ? 60 : 20)}));
  index(); const a = acts.find(a => a.kind === 'lauf'), x = a.pts.length * .2 | 0, y = a.pts.length * .5 | 0; S.segs = [{id: 's', name: 'Waldanstieg', kind: 'lauf', len: a.c.cum[y] - a.c.cum[x], pts: a.pts.slice(x, y + 1)}];
}

/* ---------- Los ---------- */
(async () => {
  idb = await openDb();
  if (FRAMED) try { shots = await (await fetch('preview-sat.json')).json(); } catch {}
  if (PREVIEW) { demo(); me = {la: 51.72, lo: 10.55, acc: 8, head: 40}; }
  else {
    try {
      acts = await tx('act', 'readonly', s => s.getAll()) || []; S = {...S, ...await tx('kv', 'readonly', s => s.get('set'))};
      gkey = await tx('kv', 'readonly', s => s.get('gkey')) || '';
      const l = await tx('kv', 'readonly', s => s.get('live'));
      if (NATIV && l?.lief && l.pts?.length) { R = {...l, paused: false, pausedAt: 0, speed: 0, dist: calc(l.pts).dist}; }
      else if (l?.pts?.length > 1) { R = {...l, speed: 0, gap: true, dist: calc(l.pts).dist}; setTimeout(() => toast('Deine letzte Aufzeichnung wurde wiederhergestellt.'), 300); }
    } catch { leseFehler = true; toast('Gespeicherte Daten konnten nicht gelesen werden.'); }
    if (!idb) toast('Dieser Browser speichert nichts dauerhaft (privater Modus?).');
    navigator.storage?.persist?.();
    if ('serviceWorker' in navigator && isSecureContext) navigator.serviceWorker.register('sw.js').catch(() => {});
  }
  if (!STILE[S.stil]) S.stil = 'auto'; await siStart(); werkAuf(); crewStart();
  dress(); index(); tiles(map); seite(); fit(); if (PREVIEW) map.setView([me.la, me.lo], 12); fog(); bereit = true; if (S.loc || R) gpsOn(); if (R && !R.paused) run(); if (NATIV) { R ? nativ() : NATIV.leeren(); NATIV.laeuft(); }
  if (!PREVIEW) { setTimeout(pkStart, 4000); setTimeout(werkWarnen, 9000); }
})();
