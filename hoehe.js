'use strict';
/* Sport-Karte und Höhen: Ebene mit Relief und Höhenlinien, Höhenprofil und Zeiten für geplante Routen.
   Höhendaten von Mapterhorn, offen und ohne Schlüssel. Gerechnet wird in hoehe-werk.js. */
const HOEHE = self !== top ? location.href.replace(/[^/]*$/, '') + 'preview-hoehe/{z}-{x}-{y}.webp' : 'https://tiles.mapterhorn.com/{z}/{x}/{y}.webp';
/* Sekunden Zuschlag je Höhenmeter bergauf. Wandern rechnet nach DIN 33466. */
const HMZEIT = {rad: 5, lauf: 4};
/* ---------- Einstellungen ---------- */
const sportVon = k => S.sport === 'aus' ? null : motor(k) ? S.sport === 'an' ? 'gehen' : null : k;
const hoeheVon = k => { const s = !!sportVon(k); return {relief: s, linien: s, farben: false, ...S.hoehe?.[s ? 'sport' : 'motor']}; };
const hoeheText = () => { const h = hoeheVon(S.kind), k = (d, a, t, x) => `<button data-do="${d}" data-k="${a}" aria-pressed="${x}">${t}</button>`; return `<h2>Sport-Karte</h2><div class="seg" role="group" aria-label="Sport-Karte">${[['auto', 'Automatisch'], ['an', 'An'], ['aus', 'Aus']].map(([a, t]) => k('sport', a, t, (S.sport || 'auto') === a)).join('')}</div><p class="mute">Hebt Wege hervor. Automatisch: bei Rad, Laufen und Wandern.</p><h2>Höhe</h2><div class="kats">${[['relief', 'Relief'], ['linien', 'Höhenlinien'], ['farben', 'Farbstufen']].map(([a, t]) => k('hoehe', a, t, h[a])).join('')}</div>${S.base === 'eigen' ? '' : '<p class="mute">Beides gibt es nur auf der eigenen Karte.</p>'}`; };
/* ---------- Auftrag an das Rechenwerk ---------- */
const He = {w: null, nr: 0, offen: new Map()};
function werkHolen() {
  return He.w ??= (async () => {
    try { const w = new Worker('hoehe-werk.js'); await new Promise((ok, no) => { w.onerror = no; w.onmessage = ({data: d}) => { if (d.id === 0) ok(); }; w.postMessage({basis: HOEHE}); w.postMessage({id: 0, art: 'punkte', P: []}); setTimeout(no, 8000); });
      w.onerror = null; w.onmessage = ({data: d}) => { const o = He.offen.get(d.id); He.offen.delete(d.id); o && (d.fehler ? o[1](Error(d.fehler)) : o[0](d.r)); }; return w; }
    catch { if (!self.HoeheWerkDa) { await skript('hoehe-werk.js'); self.HoeheWerkDa = 1; } HoeheWerk.start(HOEHE); return null; }
  })().catch(e => { He.w = null; throw e; });
}
function hoeheFrage(d) {
  const id = ++He.nr, p = werkHolen().then(w => d.stop ? Promise.reject(Error('weg')) : w ? new Promise((ok, no) => { He.offen.set(id, [ok, no]); w.postMessage({...d, id}); }) : HoeheWerk[d.art](d));
  p.id = id; p.weg = () => { d.stop = 1; if (He.offen.delete(id)) He.w.then(w => w?.postMessage({weg: id})); }; return p;
}
/* Höhen-Paket geladen oder gelöscht */
function hoeheNeu() { if (He.w) He.w.then(w => w ? w.postMessage({neu: 1}) : HoeheWerk.neu()); map._hs = null; }
const hoehenAn = async P => (await hoeheFrage({art: 'punkte', P})).H;
/* ---------- Ebene ---------- */
const HoeheLage = L.GridLayer.extend({
  options: {pane: 'hoehe', minZoom: 8, maxZoom: 19, noWrap: true, updateWhenZooming: false, attribution: '<a href="https://mapterhorn.com/attribution" target="_blank" rel="noopener">© Mapterhorn</a>'},
  initialize(o) { L.setOptions(this, o); this._bilder = new Map(); this.on('tileunload', e => { e.tile._auf?.weg(); e.tile._auf = null; }); },
  createTile(c, fertig) {
    const k = c.z + '/' + c.x + '/' + c.y, alt = this._bilder.get(k); if (alt && !alt.parentNode) { this._bilder.delete(k); this._bilder.set(k, alt); setTimeout(fertig, 0, null, alt); return alt; }
    const e = document.createElement('canvas'), px = Math.round(256 * Math.min(2, devicePixelRatio || 1)); e.width = e.height = px; const a = e._auf = hoeheFrage({art: 'bild', z: c.z, x: c.x, y: c.y, px, ...this.options.was});
    a.then(r => { e._auf = null; if (r.bild) { if (r.bild instanceof HTMLCanvasElement || !BILD) e.getContext('2d').drawImage(r.bild, 0, 0); else e.getContext('bitmaprenderer').transferFromImageBitmap(r.bild); } if (!r.luecke) { this._bilder.set(k, e); if (this._bilder.size > 60) this._bilder.delete(this._bilder.keys().next().value); } fertig(null, e); }, () => fertig(null, e)); return e;
  }
});
function hoeheLage(m, k, an) {
  const h = hoeheVon(k), f = farbenVon(S.stil, dark()).land, hell = [1, 3, 5].reduce((s, i, j) => s + parseInt(f.substr(i, 2), 16) * [.3, .59, .11][j], 0), was = {...h, dunkel: hell < 128}, s = an && (h.relief || h.linien || h.farben) ? JSON.stringify(was) : '';
  if (m._hs === s) return; m._hs = s; m._hoehe?.remove(); m._hoehe = null; if (!s) return;
  if (!m.getPane('hoehe')) { const p = m.createPane('hoehe'); p.style.zIndex = 250; p.style.pointerEvents = 'none'; } m._hoehe = new HoeheLage({was}).addTo(m);
}
/* Karte neu zeichnen, wenn eine andere Aktivität anders aussieht */
function kindNeu() { if (S.base === 'eigen' && (map._sport !== sportVon(S.kind) || map._hw !== JSON.stringify(hoeheVon(S.kind)))) tiles(map); }
/* ---------- Höhenprofil ---------- */
/* Anstieg und Abstieg wie in calc(): erst ab 5 m zählt es, damit kleine Schwankungen nichts beitragen */
function steigung(H) { const A = [], B = []; let auf = 0, ab = 0, lo = null, hi = null; for (const h of H) { if (h != null) { if (lo == null || h < lo) lo = h; else if (h - lo > 5) { auf += h - lo; lo = h; } if (hi == null || h > hi) hi = h; else if (hi - h > 5) { ab += hi - h; hi = h; } } A.push(auf); B.push(ab); } return {auf, ab, A, B}; }
/* bau = Brücken und Tunnel [von, bis] in Metern: Dort kennt das Geländemodell nur den Boden, also gerade verbinden */
async function hoehenprofil(pts, cum, bau = []) {
  const ges = cum.at(-1), n = Math.max(2, Math.min(1500, Math.ceil(ges / 25) + 1)), st = ges / (n - 1); let i = 1;
  const an = d => { while (i > 1 && cum[i - 1] > d) i--; while (i < cum.length - 1 && cum[i] < d) i++; const t = Math.max(0, Math.min(1, (d - cum[i - 1]) / (cum[i] - cum[i - 1] || 1))), a = pts[i - 1], b = pts[i]; return [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]; };
  /* Das Gelände fällt oft schon kurz vor der Brücke ab, darum 15 m Rand. Nahe Bauwerke zusammenfassen. */
  const bb = []; for (const [a, b] of [...bau].sort((x, y) => x[0] - y[0])) { const v = Math.max(0, a - 15), e = Math.min(ges, b + 15), l = bb.at(-1); if (l && v <= l[1]) l[1] = Math.max(l[1], e); else bb.push([v, e]); }
  const R = await hoehenAn([...Array.from({length: n}, (_, k) => an(k * st)), ...bb.flat().map(an)]), H = Array.from(R.subarray(0, n), h => h === h ? h : null);
  bb.forEach(([a, b], k) => { const u = R[n + 2 * k], v = R[n + 2 * k + 1]; for (let q = Math.ceil(a / st); q * st <= b && q < n; q++) H[q] = u === u && v === v ? u + (v - u) * (q * st - a) / (b - a || 1) : null; });
  const r = Math.round(50 / st), G = H.map((h, k) => { if (h == null || !r) return h; const w = Math.min(r, k, n - 1 - k), F = H.slice(k - w, k + w + 1).filter(x => x != null).sort((x, y) => x - y); return F.length % 2 ? F[F.length >> 1] : (F[F.length / 2 - 1] + F[F.length / 2]) / 2; }), da = G.filter(h => h != null);
  return {P: G.map((h, k) => [k * st, h]), st, ges, ...steigung(G), hoch: da.length ? Math.max(...da) : null, tief: da.length ? Math.min(...da) : null, luecke: da.length < n};
}
/* Steigung in Prozent über mindestens 100 m */
function prozent(h, k) { const r = Math.max(1, Math.ceil(50 / h.st)), a = Math.max(0, k - r), b = Math.min(h.P.length - 1, k + r), u = h.P[a][1], v = h.P[b][1]; return u == null || v == null ? null : (v - u) / (h.P[b][0] - h.P[a][0] || 1) * 100; }
/* Ein Höhenprofil malen: für gefahrene Strecken und geplante Routen. h = Profil mit Steigungsfarben. */
function profilBild(s, P, ges, h) {
  const w = s.clientWidth, Q = P.filter(p => p[1] != null), lo = Math.min(...Q.map(p => p[1])), hi = Math.max(lo + 20, ...Q.map(p => p[1])), xy = p => (p[0] / ges * w).toFixed(1) + ' ' + (105 - (p[1] - lo) / (hi - lo) * 80).toFixed(1), zug = [], flaeche = [];
  P.forEach((p, i) => { if (p[1] == null) return; const v = i && P[i - 1][1] != null; if (!v) { zug.push([]); } zug.at(-1).push(p); if (!v) return; const g = h ? Math.abs(prozent(h, i) ?? 0) : 0, k = g > 8 ? 2 : g >= 4 ? 1 : 0, l = flaeche.at(-1); if (l && l.k === k && l.P.at(-1) === P[i - 1]) l.P.push(p); else flaeche.push({k, P: [P[i - 1], p]}); });
  s.innerHTML = flaeche.map(f => { const a = (f.P[0][0] / ges * w).toFixed(1), b = (f.P.at(-1)[0] / ges * w).toFixed(1); return `<path class="st${f.k}" d="M${a} 112L${f.P.map(xy).join('L')}L${b} 112Z" stroke="none"/>`; }).join('') + zug.map(z => `<path d="M${z.map(xy).join('L')}"/>`).join('') + `<g fill="currentColor" stroke="none" font-size="13"><text y="14">${nf(Math.max(...Q.map(p => p[1])))} m höchster Punkt</text><text y="128">${nf(lo)} m tiefster Punkt</text><text x="${w}" y="128" text-anchor="end">${km(ges)}</text></g>`;
  return p => 105 - (p[1] - lo) / (hi - lo) * 80;
}
/* Rechnet im Hintergrund. Das Ergebnis hängt an p.hp, eine neue Route bekommt ein neues hp, alte Ergebnisse laufen ins Leere. */
function hoeheLaden(p, kind) { if (motor(kind) || p.art === 'motor') return p; const hp = p.hp = {kind, h: null}; hp.warte = hoehenprofil(p.pts, p.cum, p.bau).then(h => { if (h.hoch != null) hp.h = h; }).catch(() => {}); return p; }
/* Zeit für ein Stück mit auf und ab Höhenmetern. flach = Schätzung ohne Höhen. */
function zeitMit(kind, m, flach, auf, ab) { if (kind !== 'gehen') return flach + auf * (HMZEIT[kind] || 0); const a = m / 4000 * 3600, b = (auf / 300 + ab / 500) * 3600; return Math.max(a, b) + Math.min(a, b) / 2; }
/* Rest ab Meter d: Höhenmeter und Zeit, nur nachschlagen */
function hoeheRest(p, d) { const h = p.hp?.h; if (!h || h.luecke) return null; const x = Math.max(0, Math.min(h.P.length - 1, d / h.st)), i = Math.floor(x), t = x - i, w = F => { const a = F[i]; return a + t * ((F[i + 1] ?? a) - a); }; return {auf: h.auf - w(h.A), ab: h.ab - w(h.B)}; }
function zeitRest(p, d = 0) { const m = Math.max(0, p.laenge - d), flach = p.zeit * m / p.laenge, r = hoeheRest(p, d); return r ? zeitMit(p.hp.kind, m, flach, r.auf, r.ab) : flach; }
/* Feld im Routen-Blatt: erst leer, dann Zahlen und Profil */
const profilFeld = p => p.hp ? '<div id="hoehenfeld" aria-live="polite"><p class="mute">Höhenprofil lädt …</p></div>' : '';
async function profilZeig(p) {
  if (!p.hp) return; await p.hp.warte; const e = $('#hoehenfeld'), h = p.hp.h; if (!e || e._p && e._p !== p) return; if (!h) { e.innerHTML = '<p class="mute">Keine Höhendaten verfügbar.</p>'; return; }
  if (!h.luecke) { const z = $('#rzeit'); if (z) z.textContent = dauer(zeitRest(p)); }
  e.innerHTML = `${h.luecke ? '<p><b>Höhendaten unvollständig</b></p>' : `<div class="nums"><div><b>${nf(h.auf)} m</b><span>Anstieg</span></div><div><b>${nf(h.ab)} m</b><span>Abstieg</span></div></div>`}<svg id="prof" class="finger" role="img" aria-label="Höhenprofil${h.luecke ? '' : `, Anstieg ${nf(h.auf)} m, Abstieg ${nf(h.ab)} m`}"></svg><p id="pw" class="mute">Steigung: <i class="st0"></i>unter 4 % <i class="st1"></i>4 bis 8 % <i class="st2"></i>über 8 %</p>`;
  const s = $('#prof'), y = profilBild(s, h.P, h.ges, h), text = $('#pw').innerHTML; s.insertAdjacentHTML('beforeend', '<g id="pz" hidden><path d="M0 18V112"/><circle r="5" cy="0"/></g>'); const g = $('#pz'), mk = L.circleMarker([0, 0], {radius: 8, color: '#fff', weight: 3, fillColor: '#d2321c', fillOpacity: 1, interactive: false}); g.style.display = 'none';
  s.onpointerdown = s.onpointermove = ev => { const r = s.getBoundingClientRect(), k = Math.round(Math.max(0, Math.min(1, (ev.clientX - r.left) / r.width)) * (h.P.length - 1)), q = h.P[k]; if (q[1] == null) return; g.style.display = ''; g.setAttribute('transform', `translate(${(q[0] / h.ges * r.width).toFixed(1)} 0)`); g.lastChild.setAttribute('cy', y(q)); const st = prozent(h, k); $('#pw').innerHTML = `<b>${nf(q[1])} m</b> bei Kilometer ${nf(q[0] / 1000, 1)}${st == null ? '' : `, ${Math.abs(st) < .5 ? 'eben' : nf(Math.abs(st)) + ' % ' + (st > 0 ? 'bergauf' : 'bergab')}`}`; if (dmap) mk.setLatLng(stelle(p, q[0])[0]).addTo(dmap); };
  s.onpointerleave = () => { g.style.display = 'none'; $('#pw').innerHTML = text; mk.remove(); };
}
/* Höhe an einem Punkt nachtragen */
async function hoehePunkt(la, lo) { try { const [h] = await hoehenAn([[la, lo]]), e = $('#hm'); if (h === h && e && spot?.[0] === la && spot[1] === lo) e.textContent = `Höhe: ${nf(h)} m`; } catch {} }
Object.assign(CREWDO, {
  sport: d => { S.sport = d.k; save(); kindNeu(); hoeheAuf(); }, hoehe: d => { const h = hoeheVon(S.kind), s = sportVon(S.kind) ? 'sport' : 'motor'; S.hoehe = {...S.hoehe, [s]: {...h, [d.k]: !h[d.k]}}; save(); kindNeu(); hoeheAuf(); }
});
const hoeheAuf = () => { const y = sheet.scrollTop; layers(); sheet.scrollTop = y; };
