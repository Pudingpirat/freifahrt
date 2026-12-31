'use strict';
/* Orte mit Symbolen, Umkreissuche. Läuft komplett aus den Kartendaten, also auch offline. */
const KAT = {
  markt: {name: 'Supermarkt', farbe: '#1c7f45', ist: p => ['supermarket', 'convenience', 'greengrocer'].includes(p.subclass), bild: 'M3 4h3l2.500 10.500h9.500L20.500 7H7M9.500 19.500h.01M16.500 19.500h.01'},
  tanken: {name: 'Tankstelle', farbe: '#c8331d', ist: p => p.subclass === 'fuel', bild: 'M5 21V4h9v17M3 21h13M5 10h9M14 12h2.500v5a1.500 1.500 0 003 0V8l-3-3'},
  laden: {name: 'Ladesäule', farbe: '#0b7d8c', ist: p => p.subclass === 'charging_station', bild: 'M13 2L5 14h6l-1 8 8-12h-6z'},
  essen: {name: 'Restaurant', farbe: '#b4500f', ist: p => ['restaurant', 'fast_food', 'biergarten', 'food_court'].includes(p.subclass), bild: 'M7 3v18M4 3v5a3 3 0 006 0V3M17 21V3c-3 2-3.500 6-3.500 10H17'},
  cafe: {name: 'Café, Bäcker', farbe: '#7d5327', ist: p => ['cafe', 'bakery', 'ice_cream', 'coffee'].includes(p.subclass), bild: 'M4 8h12v6a5 5 0 01-5 5H9a5 5 0 01-5-5zM16 9h2a2.500 2.500 0 010 5h-2M8 2v3M12 2v3'},
  apotheke: {name: 'Apotheke', farbe: '#b3123c', ist: p => p.subclass === 'pharmacy', bild: 'M12 4v16M4 12h16'},
  arzt: {name: 'Arzt, Klinik', farbe: '#a3246e', ist: p => ['hospital', 'clinic', 'doctors', 'dentist', 'veterinary'].includes(p.subclass), bild: 'M7 4v16M17 4v16M7 12h10'},
  geld: {name: 'Bank, Geldautomat', farbe: '#4a5a1e', ist: p => ['bank', 'atm'].includes(p.subclass), bild: 'M18 6a7 7 0 100 12M4 10h9M4 14h9'},
  parken: {name: 'Parkplatz', farbe: '#1d5fb8', ist: p => p.subclass === 'parking', bild: 'M8 21V3h5.500a5 5 0 010 10H8'},
  werkstatt: {name: 'Werkstatt', farbe: '#4b5563', ist: p => ['car_repair', 'car_parts', 'motorcycle', 'bicycle'].includes(p.subclass), bild: 'M20 5l-3.500 3.500-2-2L18 3a5 5 0 00-6.500 6.500L4 17a2 2 0 003 3l7.500-7.500A5 5 0 0020 5z'},
  wc: {name: 'Toilette', farbe: '#5b46a8', ist: p => p.subclass === 'toilets', bild: 'M3 6l2 12 3-8 3 8 2-12M21 8a4 4 0 100 8'},
  schlafen: {name: 'Hotel, Camping', farbe: '#34508f', ist: p => ['hotel', 'hostel', 'guest_house', 'motel', 'camp_site', 'caravan_site'].includes(p.subclass), bild: 'M3 19V6M3 15h18v4M21 15v-2a4 4 0 00-4-4h-7v6M6.500 11h.01'}
};
const katVon = p => Object.keys(KAT).find(k => KAT[k].ist(p));
const symbol = (k, g = 30) => `<svg viewBox="0 0 24 24" width="${g}" height="${g}" style="flex:none;background:${KAT[k].farbe};color:#fff;border-radius:${g / 4}px;padding:${g / 6}px" aria-hidden="true"><path d="${KAT[k].bild}"/></svg>`;
/* Symbol auf der Karte */
class OrtSymbol {
  place(layout, geom, f) {
    const a = geom[0][0], kt = KETTE[kuecheVon(f.props)], k = kt ? {farbe: kt[1]} : KAT[katVon(f.props)], r = 11;
    return [{anchor: a, bboxes: [{minX: a.x - r, minY: a.y - r, maxX: a.x + r, maxY: a.y + r}], draw(c) {
      c.save(); c.globalAlpha = 1; c.beginPath(); c.roundRect ? c.roundRect(-r, -r, 2 * r, 2 * r, 6) : c.rect(-r, -r, 2 * r, 2 * r); c.fillStyle = k.farbe; c.fill(); c.lineWidth = 1.5; c.strokeStyle = '#fff'; c.stroke();
      if (kt) { c.fillStyle = kt[2]; c.font = `800 ${kt[0].length > 1 ? 11 : 15}px Overpass, sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(kt[0], 0, 1); c.restore(); return; }
      c.scale(.62, .62); c.translate(-12, -12); c.lineWidth = 2.6; c.lineCap = c.lineJoin = 'round'; c.stroke(new Path2D(k.bild)); c.restore();
    }}];
  }
}
/* Kartendaten (Zoom 14, 4096 Einheiten je Kachel) */
const N14 = 2 ** 14, WELT = N14 * 4096;
const zuX = lo => (lo + 180) / 360 * WELT, zuY = la => { const s = Math.sin(la * Math.PI / 180); return (.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * WELT; };
const zuLL = (X, Y) => [Math.atan(Math.sinh(Math.PI * (1 - 2 * Y / WELT))) * 180 / Math.PI, X / WELT * 360 - 180];
const kachelSpeicher = new Map();
function kachel(x, y, url, merken = true) {
  const k = x + '/' + y; if (kachelSpeicher.has(k)) return kachelSpeicher.get(k);
  const p = new protomapsL.ZxySource(url + (FRAMED ? '' : '#r'), false).get({z: 14, x, y}, 4096);
  if (merken) { kachelSpeicher.set(k, p); p.catch(() => kachelSpeicher.delete(k)); if (kachelSpeicher.size > 140) kachelSpeicher.delete(kachelSpeicher.keys().next().value); }
  return p;
}
const titel = p => p['name:de'] || p.name || '';
/* Sucht ringweise nach außen. test(ebene, eigenschaften) -> Kategorie, true oder false */
async function umkreis(la, lo, url, test, genug, ringe = 5) {
  const cx = zuX(lo) / 4096 | 0, cy = zuY(la) / 4096 | 0, out = new Map(); let fehlt = 0;
  for (let r = 0; r <= ringe; r++) {
    const J = []; for (let x = cx - r; x <= cx + r; x++) for (let y = cy - r; y <= cy + r; y++) if (Math.max(Math.abs(x - cx), Math.abs(y - cy)) === r) J.push([x, y]);
    await Promise.all(J.map(async ([x, y]) => { let t; try { t = await kachel(x, y, url); } catch { fehlt++; return; }
      for (const e of ['poi', 'place', 'transportation_name', 'mountain_peak']) for (const f of t.get(e) || []) { const k = test(e, f.props); if (!k) continue; const g = f.geom[0], q = g[g.length >> 1]; if (q.x < 0 || q.y < 0 || q.x > 4096 || q.y > 4096) continue; const p = zuLL(x * 4096 + q.x, y * 4096 + q.y), o = {la: p[0], lo: p[1], name: titel(f.props), kat: e === 'poi' ? katVon(f.props) : null, kueche: e === 'poi' ? kuecheVon(f.props) : '', art: e, d: dist([la, lo], p)}, id = e === 'transportation_name' ? o.name : o.name + p[0].toFixed(4) + p[1].toFixed(4), v = out.get(id); if (!v || v.d > o.d) out.set(id, o); } }));
    if (r > 0 && out.size >= genug) break;
  }
  return {orte: [...out.values()].sort((a, b) => a.d - b.d), fehlt};
}
