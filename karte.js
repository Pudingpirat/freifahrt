'use strict';
/* Eigene Freifahrt-Karte: Rohdaten aus OpenStreetMap (OpenFreeMap), Zeichenstil von hier.
   Farben und Breiten lassen sich unten frei ändern. Zahlenpaare = [Zoomstufe, Breite]. */
const FARBEN = {
  tag: {land: '#f4f0e6', wald: '#c3dbb0', wiese: '#dfe9c8', ort: '#e9e2d6', industrie: '#e2dce0', sand: '#efe3b8', wasser: '#8fc7dc', haus: '#d5cabb', hausrand: '#c0b3a1', rand: '#b9a98f', autobahn: '#2f6fb5', autobahnrand: '#1f4f86', bund: '#ffc83d', bundrand: '#c18c0a', land1: '#ffe48f', land1rand: '#c7a84a', klein: '#ffffff', weg: '#a98f6c', bahn: '#8b8f94', grenze: '#8d6fa0', text: '#24383a', halo: '#fffdf6', wassertext: '#24607a', gipfel: '#75512c', tank: '#d2321c'},
  nacht: {land: '#16282b', wald: '#1b3a30', wiese: '#1d3430', ort: '#223437', industrie: '#29343a', sand: '#3a3a2b', wasser: '#0f4a63', haus: '#30474a', hausrand: '#3d585b', rand: '#0b181a', autobahn: '#5b9be0', autobahnrand: '#1c3f66', bund: '#dba52c', bundrand: '#4d3a0c', land1: '#a58c45', land1rand: '#3a3318', klein: '#5a7276', weg: '#6d6552', bahn: '#6c777c', grenze: '#a98cbc', text: '#eef4f0', halo: '#122225', wassertext: '#9fd3ea', gipfel: '#dcb88b', tank: '#ff8a75'}
};
/* Stile. Was nicht angegeben ist, kommt aus FARBEN.nacht (bzw. tag beim alten Landkartenstil).
   app = Farben der App: nebel (r,g,b), flaeche, route, knopf, knopftext, link; glanz = Leuchten der Straßen */
const STILE = {
  auto: {name: 'Freifahrt', app: {nebel: '15,63,69', flaeche: '#0f3f45', route: '#f0442c', knopf: '#d2321c', knopftext: '#fff'}},
  underground: {name: 'Underground', info: 'Neon bei Nacht', glanz: .3, app: {nebel: '45,20,92', flaeche: '#1b0b3a', route: '#39ff5a', knopf: '#39ff5a', knopftext: '#07130a', link: '#39ff5a', dunkel: '#0b0716', weich: '#241645', pfeil: '#ff2bd1'},
    farben: {land: '#0a0714', wald: '#0d1420', wiese: '#0d101c', ort: '#120c22', industrie: '#170f2b', sand: '#17121f', wasser: '#0b2350', haus: '#1f1539', hausrand: '#3b2570', rand: '#08040f', autobahn: '#ff2bd1', autobahnrand: '#5a0b4a', bund: '#19d9ff', bundrand: '#083f57', land1: '#a35bff', land1rand: '#2d1258', klein: '#4b3b7d', weg: '#3a2f5c', bahn: '#4d4766', text: '#f1eaff', halo: '#0a0714', wassertext: '#7ab8ff', gipfel: '#b79cff', tank: '#39ff5a', schild: ['#19d9ff', '#04121a'], autobahnschild: ['#ff2bd1', '#1a0014']}},
  wanted: {name: 'Most Wanted', info: 'Staubig, golden, Herbst', glanz: 0, app: {nebel: '38,30,18', flaeche: '#2a2218', route: '#ffb000', knopf: '#ffb000', knopftext: '#1b1408', link: '#ffc247', dunkel: '#1a1610', weich: '#373023', pfeil: '#ffffff'},
    farben: {land: '#4a4130', wald: '#4b4526', wiese: '#544c2f', ort: '#3f3829', industrie: '#393327', sand: '#66583a', wasser: '#2f3a38', haus: '#5d523d', hausrand: '#766850', rand: '#231e14', autobahn: '#f3ead2', autobahnrand: '#1c170f', bund: '#dcc99b', bundrand: '#2a2317', land1: '#b8a57a', land1rand: '#2a2317', klein: '#8a7c5e', weg: '#75694e', bahn: '#1f1b14', text: '#fff6df', halo: '#241e14', wassertext: '#b5cbc6', gipfel: '#f0d9a8', tank: '#ff7a3c', schild: ['#1c170f', '#ffc247'], autobahnschild: ['#f3ead2', '#1c170f']}},
  undercover: {name: 'Undercover', info: 'Kalter Stahl, Blaulicht', glanz: .16, app: {nebel: '4,9,17', flaeche: '#10243a', route: '#ff3b30', knopf: '#3aa0ff', knopftext: '#04111f', link: '#74bcff', dunkel: '#0c1826', weich: '#1b3148', pfeil: '#ffffff'},
    farben: {land: '#17273a', wald: '#173036', wiese: '#1a2f3d', ort: '#1d3046', industrie: '#22364d', sand: '#2e3a48', wasser: '#0a1626', haus: '#2b4360', hausrand: '#3d5b80', rand: '#0b1522', autobahn: '#e8f3ff', autobahnrand: '#2b6cb0', bund: '#7fbcf5', bundrand: '#123354', land1: '#5b8fc2', land1rand: '#10283f', klein: '#46607c', weg: '#3d5066', bahn: '#6b7c8e', text: '#edf6ff', halo: '#0d1a29', wassertext: '#7fb4e6', gipfel: '#b9d3ee', tank: '#ff8078', schild: ['#7fbcf5', '#07182a'], autobahnschild: ['#e8f3ff', '#0d2a4a']}},
  carbon: {name: 'Carbon', info: 'Canyon, Kohle und Orange', glanz: .22, app: {nebel: '52,52,60', flaeche: '#1e1e22', route: '#35d0ff', knopf: '#ff7a1a', knopftext: '#1a0b00', link: '#ff9a4d', dunkel: '#131315', weich: '#2a2a2f', pfeil: '#ffffff'},
    farben: {land: '#1a1a1d', wald: '#1d211c', wiese: '#1f201e', ort: '#222226', industrie: '#28282d', sand: '#3a2a1f', wasser: '#0d2630', haus: '#313137', hausrand: '#45454d', rand: '#0c0c0e', autobahn: '#ff7a1a', autobahnrand: '#4d1f00', bund: '#ffab5e', bundrand: '#40220a', land1: '#a8764c', land1rand: '#2a1a0d', klein: '#55555e', weg: '#47423d', bahn: '#6b6b74', text: '#f6f2ee', halo: '#131315', wassertext: '#6fc3dc', gipfel: '#e0a878', tank: '#35d0ff', schild: ['#ffab5e', '#1f0f00'], autobahnschild: ['#ff7a1a', '#1a0b00']}},
  heat: {name: 'Heat', info: 'Miami, Pink und Türkis', glanz: .26, app: {nebel: '86,30,104', flaeche: '#33124d', route: '#ffe14d', knopf: '#ff4f8b', knopftext: '#22000f', link: '#ff8fb5', dunkel: '#1c0d2b', weich: '#3a1f55', pfeil: '#ffffff'},
    farben: {land: '#2a1440', wald: '#1f2a4a', wiese: '#28244c', ort: '#341a4c', industrie: '#3d1f55', sand: '#6b3558', wasser: '#0f6f86', haus: '#4a2768', hausrand: '#6c3a90', rand: '#170a26', autobahn: '#ff4f8b', autobahnrand: '#5c0f38', bund: '#ff9f5a', bundrand: '#5a2a18', land1: '#3fe0d0', land1rand: '#0d4a4c', klein: '#7a5599', weg: '#5f437a', bahn: '#8a78a0', text: '#fff0f7', halo: '#1f0d30', wassertext: '#a5f3f0', gipfel: '#ffc49b', tank: '#ffe14d', schild: ['#ff9f5a', '#2a0f00'], autobahnschild: ['#ff4f8b', '#22000f']}},
  alt: {name: 'Alte Landkarte', info: 'Papier und Tinte', hell: true, app: {nebel: '92,70,42', flaeche: '#4b3820', route: '#a3231a', knopf: '#8f2418', knopftext: '#fff', pfeil: '#a3231a'},
    farben: {land: '#efe0bd', wald: '#cfcf9c', wiese: '#e0d8a8', ort: '#e3cd9f', industrie: '#dcc79c', sand: '#f3e3b0', wasser: '#a9c3b8', haus: '#c9ac7a', hausrand: '#9c7f50', rand: '#8a6c42', autobahn: '#a3462f', autobahnrand: '#5c2413', bund: '#c9803f', bundrand: '#6e421a', land1: '#e2b66c', land1rand: '#86612c', klein: '#fbf2d8', weg: '#8f754c', bahn: '#5d4c33', text: '#3b2a14', halo: '#f6ebcf', wassertext: '#3d655c', gipfel: '#6b4420', tank: '#a3231a', schild: ['#e2b66c', '#3b2a14'], autobahnschild: ['#a3462f', '#fff']}}
};
const farbenVon = (stil, nacht) => { const s = STILE[stil] || STILE.auto; return s.farben ? {...FARBEN[s.hell ? 'tag' : 'nacht'], ...s.farben} : FARBEN[nacht ? 'nacht' : 'tag']; };
/* Sport-Karte: große Straßen Richtung Hintergrund mischen, Wege kräftig. Genutzt wird nur, was in den Kacheln wirklich steht:
   class path/track, subclass (path, footway, cycleway, steps, pedestrian, platform), bicycle, foot, access, brunnel. */
const farbMix = (a, b, t) => '#' + [1, 3, 5].map(i => Math.round(parseInt(a.substr(i, 2), 16) * (1 - t) + parseInt(b.substr(i, 2), 16) * t).toString(16).padStart(2, '0')).join('');
const helligkeit = f => [1, 3, 5].reduce((s, i, j) => s + parseInt(f.substr(i, 2), 16) * [.3, .59, .11][j], 0);
const sportFarben = F => { const G = {...F}; for (const k of ['autobahn', 'autobahnrand', 'bund', 'bundrand', 'land1', 'land1rand', 'rand']) G[k] = farbMix(F[k], F.land, .55); return G; };
const WEGFARBE = {rad: ['#6a22b8', '#dcb0ff'], gehen: ['#b8120c', '#ffb585'], lauf: ['#00704a', '#7df2b8']};
function sportWege(art, F, line, w) {
  const nacht = helligkeit(F.land) < 128, farbe = WEGFARBE[art][+nacht], frei = p => p.subclass !== 'platform' && p.access !== 'no', rad = p => p.subclass === 'cycleway' || p.bicycle === 'designated', pfad = p => p.class === 'path', feld = p => p.class === 'track', stufen = p => p.subclass === 'steps';
  /* 0 = blass, 1 = mittel, 2 = kräftig, 3 = Treppe */
  const rang = {
    rad: p => !frei(p) || p.bicycle === 'no' || stufen(p) ? 0 : rad(p) ? 2 : feld(p) || p.bicycle === 'yes' ? 1 : 0,
    gehen: p => !frei(p) || p.foot === 'no' ? 0 : stufen(p) ? 3 : p.subclass === 'cycleway' ? 1 : 2,
    lauf: p => !frei(p) || p.foot === 'no' ? 0 : stufen(p) ? 3 : 2
  }[art], ist = (n, t) => (z, f) => { const p = f.props; return (pfad(p) || feld(p)) && (p.brunnel === 'tunnel') === t && rang(p) === n; };
  const l = (c, b, n, x, t = false) => line('transportation', c, w(...b), ist(n, t), 12, x), stark = [[12, 1], [14, 1.8], [16, 3.4], [19, 8]], rand = stark.map(([z, b]) => [z, b + 2]), mittel = [[12, .7], [14, 1.3], [16, 2.4], [19, 6]];
  return [l(F.weg, [[13, .6], [18, 2.5]], 0, {dash: [4, 3], opacity: .55}), ...[1, 2, 3].map(n => l(farbe, mittel, n, {opacity: .3}, true)), l(farbe, mittel, 1, {dash: [7, 3], opacity: .8}), l(F.halo, rand, 2, {opacity: .8}), l(farbe, stark, 2), l(F.halo, rand, 3), l(farbe, [[12, 1.4], [14, 2.6], [16, 5], [19, 11]], 3, {lineCap: 'butt', dash: [2, 2]})];
}
const BILD = (() => { try { return !!new OffscreenCanvas(1, 1).getContext('2d') && !!document.createElement('canvas').getContext('bitmaprenderer'); } catch { return false; } })();
function eigeneKarte(url, stil, nacht, orte, mehr, sport) {
  const P = protomapsL, F = sport ? sportFarben(farbenVon(stil, nacht)) : farbenVon(stil, nacht), glanz = sport ? 0 : STILE[stil]?.glanz || 0, [sb, st] = F.schild || ['#ffc83d', '#24383a'], [ab, at] = F.autobahnschild || ['#1f5a9e', '#ffffff'], w = (...s) => P.exp(1.5, s), cls = (...k) => (z, f) => k.includes(f.props.class);
  const road = (...k) => (z, f) => k.includes(f.props.class) && f.props.brunnel !== 'tunnel', tunnel = (...k) => (z, f) => k.includes(f.props.class) && f.props.brunnel === 'tunnel';
  const poly = (dataLayer, fill, filter, x) => ({dataLayer, symbolizer: new P.PolygonSymbolizer({fill, ...x}), filter});
  const line = (dataLayer, color, width, filter, minzoom = 0, x) => ({dataLayer, minzoom, symbolizer: new P.LineSymbolizer({color, width, lineCap: 'round', lineJoin: 'round', ...x}), filter});
  /* Klassen, Farbe, Rand, Breite, ab Zoom */
  const R = [
    [['service'], F.klein, F.rand, [[14, .5], [16, 3], [19, 10]], 14],
    [['minor'], F.klein, F.rand, [[12, .5], [14, 2.5], [16, 6], [19, 20]], 12],
    [['tertiary'], F.klein, F.rand, [[10, .5], [13, 3], [16, 9], [19, 26]], 10],
    [['secondary'], F.land1, F.land1rand, [[9, .7], [13, 4], [16, 11], [19, 30]], 9],
    [['primary', 'trunk'], F.bund, F.bundrand, [[6, .6], [10, 2.2], [13, 5], [16, 13], [19, 34]], 6],
    [['motorway'], F.autobahn, F.autobahnrand, [[5, .8], [10, 3], [13, 6], [16, 14], [19, 36]], 5]
  ];
  const paintRules = [
    poly('landcover', F.wiese, cls('grass', 'farmland', 'wetland')), poly('landcover', F.wald, cls('wood')), poly('landcover', F.sand, cls('sand', 'rock')),
    poly('landuse', F.ort, cls('residential', 'suburb', 'neighbourhood')), poly('landuse', F.industrie, cls('industrial', 'commercial', 'retail', 'railway')), poly('landuse', F.wiese, cls('cemetery', 'pitch', 'playground', 'stadium')),
    poly('water', F.wasser, (z, f) => f.props.brunnel !== 'tunnel'), line('waterway', F.wasser, w([9, .5], [13, 1.4], [18, 7]), (z, f) => f.props.brunnel !== 'tunnel', 9),
    poly('aeroway', F.industrie, (z, f) => f.geomType === 3),
    {...poly('building', F.haus, undefined, {stroke: F.hausrand, width: .6}), minzoom: 14},
    ...(sport ? sportWege(sport, F, line, w) : [line('transportation', F.weg, w([13, .6], [18, 2.5]), road('path', 'track'), 13, {dash: [4, 3]})]),
    ...R.map(([k, c, , b, z]) => line('transportation', c, w(...b), tunnel(...k), Math.max(z, 11), {opacity: .4})),
    ...(glanz ? R.slice(3).map(([k, c, , b, z]) => line('transportation', c, w(...b.map(([a, n]) => [a, n * 2 + 7])), road(...k), Math.max(z, 8), {opacity: glanz})) : []),
    ...R.map(([k, , r, b, z]) => line('transportation', r, w(...b.map(([a, n]) => [a, n + (a < 11 ? .6 : 1.8)])), road(...k), Math.max(z, 8))),
    ...R.map(([k, c, , b, z]) => line('transportation', c, w(...b), road(...k), z)),
    line('transportation', F.bahn, w([10, .6], [16, 2.2]), road('rail'), 10), line('transportation', F.land, w([13, .3], [16, 1.1]), road('rail'), 13, {dash: [5, 5]}),
    line('boundary', F.grenze, w([4, .8], [12, 2]), (z, f) => +f.props.admin_level <= 4 && !f.props.maritime, 0, {dash: [6, 3]})
  ];
  const T = {labelProps: ['name:de', 'name'], fill: F.text, stroke: F.halo, width: 3}, font = (s, g = 600) => g + ' ' + s + 'px Overpass, sans-serif';
  const center = (dataLayer, size, filter, minzoom, maxzoom, x) => ({dataLayer, minzoom, maxzoom, filter, sort: (a, b) => (a.rank ?? 99) - (b.rank ?? 99), symbolizer: new P.CenteredTextSymbolizer({...T, font: font(size, 800), maxLineChars: 16, ...x})});
  const along = (dataLayer, size, filter, minzoom, x) => ({dataLayer, minzoom, filter, symbolizer: new P.LineLabelSymbolizer({...T, font: font(size), repeatDistance: 350, ...x})});
  const spot = (fill, dataLayer, filter, minzoom, x) => ({dataLayer, minzoom, filter, symbolizer: new P.GroupSymbolizer([new P.CircleSymbolizer({radius: 4.5, fill, stroke: F.halo, width: 1.5}), new P.OffsetTextSymbolizer({...T, font: font(12), fill, offsetX: 6, offsetY: 6, maxLineChars: 18, ...x})])});
  const labelRules = [
    center('place', 20, cls('country'), 3, 6), center('place', 19, cls('city'), 5, 14), center('place', 16, cls('town'), 9, 15), center('place', 14, cls('village'), 11, 16), center('place', 13, cls('suburb', 'hamlet', 'quarter', 'neighbourhood'), 14, 18, {font: font(13)}),
    {dataLayer: 'transportation_name', minzoom: 10, filter: (z, f) => !!f.props.ref && f.props.ref.length < 8 && ['motorway', 'trunk', 'primary', 'secondary'].includes(f.props.class) && (z > 11 || f.props.class !== 'secondary'), symbolizer: new P.ShieldSymbolizer({labelProps: ['ref'], font: font(11, 800), background: (z, f) => f.props.class === 'motorway' ? ab : sb, fill: (z, f) => f.props.class === 'motorway' ? at : st, padding: 3})},
    {dataLayer: 'poi', minzoom: 15, maxzoom: 16, filter: (z, f) => orte.includes(katVon(f.props)), sort: (a, b) => (a.rank ?? 99) - (b.rank ?? 99), symbolizer: new OrtSymbol()},
    {dataLayer: 'poi', minzoom: 17, filter: (z, f) => orte.includes(katVon(f.props)), symbolizer: new P.GroupSymbolizer([new OrtSymbol(), new P.OffsetTextSymbolizer({...T, font: font(12), offsetX: 10, offsetY: 8, maxLineChars: 18})])},
    {dataLayer: 'poi', minzoom: 17, filter: (z, f) => orte.includes(katVon(f.props)), symbolizer: new OrtSymbol()},
    spot(F.gipfel, 'mountain_peak', undefined, 14),
    spot(F.wassertext, 'poi', (z, f) => f.props.subclass === 'viewpoint' || f.props.class === 'castle', 15),
    along('transportation_name', 12, (z, f) => !['path', 'track', 'rail', 'service'].includes(f.props.class) && !!f.props.name, 15), ...(sport ? [along('transportation_name', 12, cls('path', 'track'), 15), along('transportation_name', 11, cls('service'), 17)] : [along('transportation_name', 11, cls('path', 'track', 'service'), 17)]),
    along('waterway', 12, undefined, 13, {fill: F.wassertext}), center('water_name', 13, (z, f) => f.geomType === 1, 11, 19, {fill: F.wassertext, font: font(13)}),
    {dataLayer: 'housenumber', minzoom: 18, symbolizer: new P.CenteredTextSymbolizer({labelProps: ['housenumber'], font: font(11, 400), fill: F.text, stroke: F.halo, width: 2})}
  ];
  const karte = P.leafletLayer({url, devicePixelRatio: Math.min(2, devicePixelRatio || 1), paintRules, labelRules, backgroundColor: F.land, maxDataZoom: 14, maxZoom: 19, noWrap: true, lang: 'de',
    tasks: [800, 600].map(g => document.fonts.load(g + ' 13px Overpass')),
    attribution: '<a href="https://openfreemap.org" target="_blank" rel="noopener">OpenFreeMap</a> © <a href="https://www.openmaptiles.org/" target="_blank" rel="noopener">OpenMapTiles</a>, Daten von <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>', ...mehr});
  /* Kacheln verdeckt malen und als fertiges Bild zeigen. Bilder verschiebt der Browser viel schneller als Zeichenflächen. */
  if (BILD) {
    const malen = karte.renderTile.bind(karte);
    karte.renderTile = async (c, el, key, fertig) => {
      /* Wird eine Kachel vor dem ersten Zeigen neu gemalt, meldet der neue Lauf sie fertig, sonst bliebe sie unsichtbar */
      if (fertig) el._fertig = fertig;
      const v = new OffscreenCanvas(1, 1), n = el._n = (el._n || 0) + 1; let ok = false; Object.defineProperty(v, 'key', {get: () => el._n === n ? el.key : undefined});
      await malen(c, v, key, () => { ok = true; }); if (!ok || el.key !== key || el._n !== n) return;
      el.getContext('bitmaprenderer').transferFromImageBitmap(v.transferToImageBitmap()); const f = el._fertig; el._fertig = null; f?.();
    };
  }
  return karte;
}
