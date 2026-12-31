'use strict';
/* Zwischenstopps, kurvige Strecken und Rundtouren: Bedienung. Gerechnet wird in fern.js. */
let stopps = [], sammel = null, tourP = null, tourL = 0, tourRechnet = 0;
const TOURL = {motor: [30, 50, 100, 200, 300], rad: [10, 20, 30, 40], fuss: [3, 5, 8, 12]}, TOURMAX = {motor: 400, rad: 45, fuss: 20};
/* Neuen Stopp dort einfügen, wo der Umweg am kleinsten ist */
function einfuegen(L, s, ende) { const A = [mitte(), ...L.map(v => [v.la, v.lo]), ende], p = [s.la, s.lo]; let b = 0, bd = Infinity; for (let i = 0; i < A.length - 1; i++) { const d = dist(A[i], p) + dist(p, A[i + 1]) - dist(A[i], A[i + 1]); if (d < bd) { bd = d; b = i; } } return [...L.slice(0, b), s, ...L.slice(b)]; }
const stoppName = () => ziel || 'Punkt auf der Karte';
async function stoppDazu() {
  const s = {la: spot[0], lo: spot[1], name: stoppName()};
  if (sammel) { stopps = einfuegen(stopps, s, sammel.z); spot = sammel.z; ziel = sammel.name; folgt = null; sammel = null; return route(); }
  if (!N) return; if (N.wer) return toast('Auf dem Weg zu Freunden gehen keine Zwischenstopps, weil sich das Ziel bewegt.'); if (suchtRoute) return toast('Einen Moment, ich rechne noch.');
  const war = N.via; N.via = einfuegen(N.via, s, N.nach); sheet.close(); follow = true; toast('Ich baue den Zwischenstopp ein …'); if (await neu() === false && N) { N.via = war; toast('Dorthin finde ich keinen Weg.'); }
}
/* Zwischenstopps, die schon erreicht oder überholt sind, abhaken */
function stoppCheck(ab) { while (N?.via?.length) { const v = N.via[0], da = dist([me.la, me.lo], [v.la, v.lo]) < (v.leise ? 80 : 60) || !ab && N.pos > v.d - (v.leise ? 0 : 25); if (!da) return; N.via.shift(); if (!v.leise) { const t = 'Zwischenstopp erreicht' + (v.name ? ': ' + v.name : '') + '.'; toast(t); sag(t); } } }
const viaListe = () => stopps.length ? `<div>${stopps.map((s, i) => `<div class="mensch"><i>${i + 1}</i><span><b>${esc(s.name)}</b><small>Zwischenstopp</small></span><button class="txt" data-do="stoppweg" data-i="${i}">Entfernen</button></div>`).join('')}</div>` : '';

/* ---------- Rundtour ---------- */
function tourBlatt() {
  const art = artVon(S.kind), T = TOURL[art]; if (!T.includes(tourL) && !(tourL > 0 && tourL <= TOURMAX[art])) tourL = T[1];
  open(`${head('Rundtour')}<p>${art === 'motor' ? 'Eine Runde ab hier mit vielen Kurven, ohne Autobahn und möglichst durch Ecken, die du noch nicht aufgedeckt hast.' : 'Eine Runde ab hier, möglichst durch Ecken, die du noch nicht aufgedeckt hast.'}</p><div class="seg">${[['auto', 'Auto'], ['rad', 'Rad'], ['gehen', 'Wandern'], ['lauf', 'Laufen']].map(([k, n]) => `<button data-do="tourart" data-k="${k}" aria-pressed="${motor(S.kind) ? k === 'auto' : S.kind === k}">${n}</button>`).join('')}</div>
  <div class="row">${T.map(l => `<button data-do="tourl" data-k="${l}" class="${l === tourL ? 'go' : ''}" aria-pressed="${l === tourL}">${l} km</button>`).join('')}</div><form id="tourf" class="row eing"><input id="tl" type="number" inputmode="numeric" min="2" max="${TOURMAX[art]}" placeholder="Andere Länge in km" aria-label="Andere Länge in km" value="${T.includes(tourL) ? '' : tourL}"><button class="go">Tour bauen</button></form>`);
}
async function tourBau() {
  if (FRAMED) return toast('Rundtouren gehen nur in der echten App, nicht in dieser Vorschau.'); if (!me) { gpsOn(); return toast('Ich brauche zuerst deinen Standort.'); }
  const art = artVon(S.kind), nr = ++tourRechnet; open(`${head('Rundtour')}<p id="rp">Ich probiere acht Richtungen durch …</p><div class="bar"><i id="rb" style="width:3%"></i></div>`);
  try { const p = await rundtour([me.la, me.lo], tourL, art, await quelle(), f => { const b = $('#rb'); if (b) b.style.width = f * 100 + '%'; }); if (nr !== tourRechnet || !$('#rp')) return; tourP = hoeheLaden(p, S.kind); p.name = 'Rundtour'; tourZeig(); }
  catch (e) { if (nr === tourRechnet && $('#rp')) open(`${head('Rundtour')}<p>${esc(/fetch|load|network|erreichbar/i.test(e.message) ? 'Dafür brauche ich einmal Internet, um das Straßennetz zu laden (6 MB).' : e.message)}</p><div class="row"><button class="go" data-do="tour">Zurück</button></div>`); }
}
function tourZeig() {
  const p = tourP, t = p.tour, mot = p.art === 'motor';
  open(`${head('Rundtour')}<div id="dmap"></div><div class="nums"><div><b>${weite(p.laenge)}</b><span>Strecke</span></div><div><b id="rzeit">${dauer(zeitRest(p))}</b><span>geschätzt</span></div><div><b>${nf(t.neu * 100)} %</b><span>neue Karte</span></div>${mot ? `<div><b>${t.kurven > 210 ? 'Sehr viele' : t.kurven > 140 ? 'Viele' : 'Einige'}</b><span>Kurven</span></div>` : ''}</div>${profilFeld(p)}<div class="row"><button class="go" data-do="tourlos">Losfahren</button><button data-do="tourbau">Andere Runde</button><button data-do="tour">Länge ändern</button></div><p class="mute">Ich kenne keine Sperrungen${mot ? ' und keine Streckenverbote für Motorräder' : ''}. Schilder gehen immer vor.</p>`);
  dmap = L.map('dmap'); const P = p.pts.map(q => [q[0], q[1]]); dmap.fitBounds(P, {padding: [20, 20], animate: false}); tiles(dmap, mot ? S.kind : p.hp.kind); L.polyline(P, {color: '#1e7bff', weight: 5, interactive: false}).addTo(dmap); L.circleMarker(P[0], {radius: 8, color: '#fff', weight: 3, fillColor: '#1565d8', fillOpacity: 1, interactive: false}).addTo(dmap); profilZeig(p);
}
Object.assign(CREWDO, {
  tour: tourBlatt, tourbau: tourBau, tourl: d => { tourL = +d.k; tourBlatt(); }, tourart: d => { S.kind = d.k; save(); kindNeu(); tourBlatt(); }, tourlos: () => { plan = tourP; stopps = []; sammel = null; los(); },
  stoppneu: () => { sammel = {z: [...spot], name: ziel}; coord(); toast('Such deinen Zwischenstopp oder tippe auf die Karte.'); }, stoppsuche: () => coord(), stoppdazu: stoppDazu, stoppweg: d => { stopps.splice(+d.i, 1); route(); },
  kurve: d => { S.kurvig = d.k === '1'; save(); route(); }
});
CREWFORM.tourf = async w => { const v = Math.round(+w('tl')); if (v) tourL = v; tourBau(); };
