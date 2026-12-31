'use strict';
/* Abzeichen mit Stufen, Bestleistungen und Wochenaufgaben. Alles wird aus den gespeicherten Fahrten berechnet, die Ziele wachsen mit.
   Für Auto und Motorrad gibt es Zeiten nur auf Rennstrecken (runden.js). */
const summe = (L, f) => L.reduce((s, a) => s + f(a), 0), kmVon = (...k) => summe(acts.filter(a => k.includes(a.kind)), a => a.c.dist) / 1000, beginn = a => new Date(a.pts[0][3]), tagNr = t => { const d = new Date(t); return Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5); }, wocheNr = t => Math.floor((tagNr(t) + 3) / 7);
function serie() { const W = [...new Set(acts.map(a => wocheNr(beginn(a))))].sort((a, b) => a - b); let b = 0, n = 0, l = null; for (const w of W) { n = w - 1 === l ? n + 1 : 1; l = w; b = Math.max(b, n); } return b; }
/* Name, Wert, Stufen, Einheit. Nach der letzten Stufe verdoppelt sich das Ziel immer weiter. */
const ABZ = [
  ['Kilometersammler', () => summe(acts, a => a.c.dist) / 1000, [10, 50, 100, 250, 500, 1000, 2500, 5000, 10000, 25000], 'km'],
  ['Nebellichter', () => area(), [1, 5, 25, 75, 150, 300, 600, 1200, 2500], 'km² freigelegt'],
  ['Stammfahrer', () => acts.length, [1, 5, 10, 25, 50, 100, 250, 500, 1000], 'Fahrten'],
  ['Dranbleiber', serie, [2, 4, 8, 12, 26, 52, 104], 'Wochen am Stück'],
  ['Höhenluft', () => summe(acts, a => a.c.gain), [250, 1000, 2500, 5000, 8849, 20000, 50000], 'Höhenmeter'],
  ['Asphaltkenner', () => kmVon('auto', 'motorrad'), [50, 200, 500, 1000, 2500, 5000, 10000, 25000], 'km mit Motor'],
  ['Pedalritter', () => kmVon('rad'), [10, 50, 150, 400, 1000, 2500, 5000], 'km mit dem Rad'],
  ['Laufschuh', () => kmVon('lauf'), [5, 20, 50, 100, 250, 500, 1000, 2000], 'km gelaufen'],
  ['Spaziergänger', () => kmVon('gehen'), [2, 10, 30, 75, 150, 300, 600], 'km gegangen'],
  ['Pfadfinder', () => Math.max(0, ...acts.map(a => a.fresh)), [25, 75, 150, 300, 500, 800], 'neue Felder auf einer Fahrt'],
  ['Langer Atem', () => Math.max(0, ...acts.filter(a => !motor(a.kind)).map(a => a.c.dist / 1000)), [3, 5, 10, 21, 42, 75, 100], 'km Sport am Stück'],
  ['Frühaufsteher', () => acts.filter(a => { const h = beginn(a).getHours(); return h >= 4 && h < 8; }).length, [1, 5, 15, 40, 100], 'Starts vor 8 Uhr'],
  ['Wochenendausflug', () => acts.filter(a => [0, 6].includes(beginn(a).getDay())).length, [1, 5, 15, 40, 100, 200], 'Fahrten am Wochenende'],
  ['Allrounder', () => new Set(acts.map(a => a.kind)).size, [2, 3, 4, 5], 'verschiedene Arten', 1],
  ['Das ganze Jahr', () => new Set(acts.map(a => beginn(a).getMonth())).size, [2, 4, 6, 9, 12], 'verschiedene Monate', 1]
];
function stufe(v, T, ende) { let s = 0, von = 0, bis = T[0]; while (v >= bis) { s++; von = bis; if (s < T.length) bis = T[s]; else if (ende) return {s, von, bis: null, teil: 1}; else bis *= 2; } return {s, von, bis, teil: Math.max(0, (v - von) / (bis - von))}; }
const abzeichen = () => ABZ.map(([n, f, T, u, ende]) => { const v = f(); return {n, v, u, ...stufe(v, T, ende)}; });
/* Level: jede Stufe zählt, jedes Level braucht eine Stufe mehr als das davor */
function level(A) { const n = summe(A, a => a.s); let l = 1, r = n; while (r >= l + 1) { r -= l + 1; l++; } return {l, r, bis: l + 1, n}; }

/* ---------- Bestleistungen ---------- */
const schnell = new WeakMap(), zeitAuf = (a, m) => { let o = schnell.get(a.c); if (!o) schnell.set(a.c, o = {}); return o[m] ??= best(a, m); };
const lauf = (m, n) => ({g: 'Laufen', n, k: 'lauf', v: a => zeitAuf(a, m), zeit: true}), weit = (g, k) => ({g, n: 'Weiteste Strecke', k, v: a => a.c.dist});
const REK = [lauf(1000, '1 km'), lauf(5000, '5 km'), lauf(10000, '10 km'), lauf(21097.5, 'Halbmarathon'), weit('Laufen', 'lauf'),
  {g: 'Rad', n: '20 km', k: 'rad', v: a => zeitAuf(a, 20000), zeit: true}, weit('Rad', 'rad'), {g: 'Rad', n: 'Meiste Höhenmeter', k: 'rad', v: a => a.c.gain, hm: true},
  weit('Wandern', 'gehen'), weit('Auto', 'auto'), weit('Motorrad', 'motorrad'), {g: 'Entdecken', n: 'Neue Felder auf einer Fahrt', v: a => a.fresh, zahl: true}];
const rform = (r, w) => r.zeit ? hms(w) : r.hm ? nf(w) + ' m' : r.zahl ? nf(w) : km(w);
/* Jede Verbesserung der Reihe nach, älteste zuerst. Verglichen wird, was man auch lesen kann (Sekunden, 100 m). */
function verlauf(r) { const o = [], rund = w => r.zeit ? Math.round(w / 1000) : r.hm || r.zahl ? Math.round(w) : Math.round(w / 100); for (const a of [...acts].reverse()) { if (r.k && a.kind !== r.k) continue; const w = r.v(a); if (!isFinite(w) || rund(w) <= 0) continue; const b = o.at(-1); if (!b || (r.zeit ? rund(w) < rund(b.w) : rund(w) > rund(b.w))) o.push({w, a}); } return o; }
/* Lernkurve: am Anfang große Schritte, mit jeder Verbesserung kleinere. Bei Autotouren über 300 km kein Ziel mehr. */
function zielVon(r, V) {
  const w = V.at(-1).w, n = V.length; if (r.zeit) return Math.min(Math.round(w / 1000) - 1, Math.round(w * (1 - Math.max(.005, .03 / n)) / 1000)) * 1000;
  const z = w * (1 + Math.max(.03, .15 / n)); if (r.hm || r.zahl) return Math.max(Math.round(w) + 1, Math.ceil(z / 5) * 5); if (motor(r.k) && w >= 300000) return null;
  const s = w < 20000 ? 500 : w < 100000 ? 1000 : 5000; return Math.max(Math.ceil(z / s) * s, w + 100);
}
const rekorde = () => REK.map((r, i) => ({r, i, V: verlauf(r)})).filter(x => x.V.length);
const frisch = x => x.V.length > 1 && Date.now() - x.V.at(-1).a.pts[0][3] < 14 * 864e5;

/* ---------- Wochenaufgaben: Schnitt der letzten vier Wochen plus zehn Prozent ---------- */
function aufgaben(jetzt = Date.now()) {
  const w = wocheNr(jetzt), W = [0, 1, 2, 3, 4].map(i => acts.filter(a => wocheNr(beginn(a)) === w - i)), erste = acts.length ? wocheNr(beginn(acts.at(-1))) : w, n = Math.min(4, Math.max(0, w - erste)), schnitt = f => n ? summe(W.slice(1, n + 1), f) / n : 0;
  const sp = L => summe(L.filter(a => !motor(a.kind)), a => a.c.dist) / 1000, ne = L => summe(L, a => a.fresh), ta = L => new Set(L.map(a => tagNr(beginn(a)))).size;
  return [
    {n: 'Kilometer Sport', v: sp(W[0]), z: S.ziel || Math.max(3, Math.ceil(schnitt(sp) * 1.1)), alt: sp(W[1]), selbst: !!S.ziel},
    {n: 'Neue Felder', v: ne(W[0]), z: Math.max(25, Math.ceil(schnitt(ne) * 1.1 / 5) * 5), alt: ne(W[1])},
    {n: 'Tage unterwegs', v: ta(W[0]), z: Math.min(5, Math.max(1, Math.floor(schnitt(ta)) + 1)), alt: ta(W[1])}
  ];
}

/* ---------- Glückwunsch nach dem Speichern: Stand vorher und nachher vergleichen ---------- */
const stand = () => ({A: abzeichen().map(a => a.s), R: REK.map(r => verlauf(r).length), L: level(abzeichen()).l});
function gewonnen(alt) {
  const A = abzeichen(), L = level(A), o = []; if (L.l > alt.L) o.push(['Level ' + L.l + ' erreicht', '']);
  REK.forEach((r, i) => { const V = verlauf(r); if (alt.R[i] && V.length > alt.R[i]) o.push(['Neue Bestleistung: ' + r.g + ', ' + r.n, `${rform(r, V.at(-1).w)}, vorher ${rform(r, V[alt.R[i] - 1].w)}`]); });
  A.forEach((a, i) => { if (a.s > alt.A[i]) o.push([`${a.n}, Stufe ${a.s}`, `${nf(a.von)} ${a.u}`]); }); return o;
}
function jubel(alt) { const G = gewonnen(alt); if (!G.length) return false; open(`<div class="blatt">${head('Stark!')}<div>${G.map(([t, u]) => `<div class="mensch"><i>${STERN}</i><span><b>${esc(t)}</b>${u ? `<small>${esc(u)}</small>` : ''}</span></div>`).join('')}</div><div><button class="go" data-do="ansehen">Alle ansehen</button></div></div>`); return true; }
const STERN = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M12 3l2.700 5.800 6.300.7-4.700 4.300 1.300 6.200L12 16.800 6.400 20l1.300-6.200L3 9.500l6.300-.7z"/></svg>';

/* ---------- Anzeige ---------- */
const balken = t => `<div class="bar"><i style="width:${Math.min(100, t * 100)}%"></i></div>`, zahl = (v, z) => nf(z < 30 && v % 1 ? Math.floor(v * 10) / 10 : Math.floor(v), z < 30 && v % 1 ? 1 : 0);
const wochenBlock = () => `<h2>Diese Woche</h2><div class="aufg">${aufgaben().map(a => `<div><div class="row sp"><span>${a.n}</span><span><b>${zahl(a.v, a.z)}</b> von ${nf(a.z)}</span></div>${balken(a.v / a.z)}</div>`).join('')}</div><p class="mute" style="margin-top:10px">Die Ziele passen sich jeden Montag an deine letzten vier Wochen an.</p>`;
function abzBlock() {
  const A = abzeichen(), L = level(A), nah = A.filter(a => a.bis && a.v > 0).sort((a, b) => b.teil - a.teil).slice(0, 3), rest = A.filter(a => !nah.includes(a));
  const z = a => `<div class="abz${a.s ? '' : ' leer'}"><i>${a.s || '–'}</i><div><div class="row sp"><b>${a.n}</b><small>${a.s ? 'Stufe ' + a.s : 'Noch offen'}</small></div>${balken(a.teil)}<small>${a.bis ? `${zahl(a.v, a.bis)} von ${nf(a.bis)} ${a.u}` : `Alle Stufen geschafft: ${a.u}`}</small></div></div>`;
  return `<div class="levelk"><b>Level ${L.l}</b><span>Noch ${L.bis - L.r} ${L.bis - L.r === 1 ? 'Stufe' : 'Stufen'} bis Level ${L.l + 1}</span>${balken(L.r / L.bis)}</div>${nah.length ? `<h2>Fast geschafft</h2><div class="abzl">${nah.map(z).join('')}</div>` : ''}<h2>${nah.length ? 'Alle anderen' : 'Alle Abzeichen'}</h2><div class="abzl">${rest.map(z).join('')}</div>`;
}
function bestBlock() {
  const X = rekorde(); if (!X.length) return '<p>Deine Bestleistungen erscheinen nach der ersten Fahrt.</p>'; const g = [...new Set(X.map(x => x.r.g))];
  return g.map((n, i) => `<h2${i ? '' : ' class="erst"'}>${n}</h2>${X.filter(x => x.r.g === n).map(x => { const z = zielVon(x.r, x.V); return `<button class="rek" data-do="rekord" data-i="${x.i}"><span>${x.r.n}${frisch(x) ? ' <em>Neu</em>' : ''}<small>${z ? 'Nächstes Ziel: ' + rform(x.r, z) : 'Starke Tour. Denk an Pausen.'}</small></span><b>${rform(x.r, x.V.at(-1).w)}</b></button>`; }).join('')}`).join('') + '<p class="mute" style="margin-top:18px">Tippe auf eine Bestleistung für deinen Verlauf. Für Auto und Motorrad gibt es Zeiten nur auf Rennstrecken, siehe „Segmente“.</p>';
}
function rekordBlatt(i) {
  const r = REK[i], V = verlauf(r); if (!V.length) return; const z = zielVon(r, V), w = V.map(x => x.w), W = z ? [...w, z] : w, lo = Math.min(...W), hi = Math.max(...W), n = W.length, X = j => n < 2 ? 160 : 14 + j * 292 / (n - 1), Y = v => hi === lo ? 60 : (r.zeit ? (v - lo) : (hi - v)) / (hi - lo) * 88 + 16, P = W.map((v, j) => X(j).toFixed(1) + ' ' + Y(v).toFixed(1));
  open(`<div class="blatt">${head(r.g === r.n ? r.n : r.g + ', ' + r.n)}<div class="nums"><div><b>${rform(r, w.at(-1))}</b><span>Bestleistung</span></div>${z ? `<div><b>${rform(r, z)}</b><span>nächstes Ziel</span></div>` : ''}</div>${n > 1 ? `<svg class="kurve" viewBox="0 0 320 120" role="img" aria-label="Verlauf deiner Bestleistungen"><path d="M${P.slice(0, w.length).join('L')}"/>${z ? `<path d="M${P.slice(-2).join('L')}" stroke-dasharray="3 6"/>` : ''}${W.map((v, j) => `<circle cx="${X(j)}" cy="${Y(v)}" r="5"${z && j === n - 1 ? ' class="soll"' : ''}/>`).join('')}</svg><p class="mute">Höher ist besser. Gestrichelt ist dein nächstes Ziel. Je besser du wirst, desto kleiner werden die Schritte.</p>` : ''}<div>${V.map((x, j) => { const d = j ? Math.abs(x.w - V[j - 1].w) : 0; return `<button class="rek" data-do="show" data-id="${esc(x.a.id)}"><span>${esc(x.a.title)}<small>${day(x.a.pts[0][3])}${j ? ', ' + (r.zeit ? hms(d) + ' schneller' : rform(r, d) + ' mehr') : ', dein Anfang'}</small></span><b>${rform(r, x.w)}</b></button>`; }).reverse().join('')}</div></div>`);
}
