'use strict';
/* Navigation zu Freunden und Crew: Das Ziel ist ihr Live-Standort und wandert mit. Geht nur, solange die Person ihren Standort teilt. */
let folgt = null;
const zuOrt = l => [+l.la, +l.lo], weitWeg = l => me ? dist([me.la, me.lo], zuOrt(l)) : null, alter = l => Date.now() - new Date(l.stand);
const liveLeute = ids => C.live.filter(l => liveVon(l.wer) && isFinite(l.la) && isFinite(l.lo) && (!ids || ids.includes(l.wer))).sort((a, b) => (weitWeg(a) ?? 0) - (weitWeg(b) ?? 0));
const pname = id => C.leute[id]?.name || 'Dein Freund';
const personKnopf = l => `<button class="ort" data-do="hin" data-id="${esc(l.wer)}"><i class="punkt">${esc(pname(l.wer)[0].toUpperCase())}</i><span>${name(l.wer)}<small>live, ${vor(l.stand)}</small></span>${weitWeg(l) == null ? '' : weite(weitWeg(l))}</button>`;
function hin(id) {
  const l = liveVon(id); if (!l) { toast(`${pname(id)} teilt gerade keinen Live-Standort.`); return; }
  if (!me) { gpsOn(); return toast('Ich suche noch deinen Standort. Versuch es gleich nochmal.'); }
  if (weitWeg(l) < 60) return toast(`${pname(id)} ist direkt bei dir.`);
  folgt = id; spot = zuOrt(l); ziel = pname(id); location.hash = 'karte'; route();
}
/* Neuer Standort des Ziels: Route erst neu rechnen, wenn es sich im Verhältnis zur Entfernung spürbar bewegt hat */
function folge() {
  if (!N?.wer || !me) return; const l = liveVon(N.wer);
  if (!l) { const t = `${pname(N.wer)} teilt den Standort nicht mehr. Ich führe dich zum letzten bekannten Punkt.`; N.wer = null; toast(t); sag(t); lotse(); return; }
  if (weitWeg(l) < 60) return stopp(`Du bist bei ${pname(N.wer)}.`);
  const weg = dist(N.nach, zuOrt(l)); if (weg > Math.min(800, Math.max(50, weitWeg(l) * .08)) && !suchtRoute && Date.now() - (N.neuT || 0) > 8000) neu(true); else lotse();
}
/* Während der Fahrt alle zehn Sekunden nachsehen, sonst reicht der normale Takt */
let holt = false;
async function zielHolen() {
  if (!N?.wer || PREVIEW || !C.sitz || holt) return; const war = C, wer = N.wer; holt = true;
  try { const r = await db('live?select=wer,la,lo,stand,bis&wer=eq.' + wer); if (C === war) { C.live = [...C.live.filter(l => l.wer !== wer), ...r]; liveZeig(); if (N?.wer === wer) folge(); } } catch {} finally { holt = false; }
}
setInterval(zielHolen, 10000);
function crewZiel(crew) { const L = liveLeute(crew && C.mit.filter(m => m.crew === crew).map(m => m.wer)); if (!L.length) return toast('Gerade teilt niemand den Live-Standort.'); if (L.length === 1) return hin(L[0].wer); open(`${head('Zu wem?')}<div>${L.map(personKnopf).join('')}</div>`); }
/* Tippen auf ein Namensschild */
function liveTipp(e) { const r = map.getContainer().getBoundingClientRect(), x = e.containerPoint.x + r.left, y = e.containerPoint.y + r.top; for (const id in liveM) { const b = liveM[id].getElement()?.getBoundingClientRect(); if (b && x > b.left - 8 && x < b.right + 8 && y > b.top - 8 && y < b.bottom + 8) { freund(id); return true; } } return false; }
Object.assign(CREWDO, {hin: d => hin(d.id), crewziel: d => crewZiel(d.id)});
