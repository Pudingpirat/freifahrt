'use strict';
/* Treffpunkte der Crew mit Ankunftszeiten und der Monatswettbewerb im Entdecken. Braucht die Datenbank ab v5. */
let treffM = {}, treffOrt = null, etaT = 0, neuT = 0;
const DBALT = 'Dafür fehlt noch die neue Datenbank-Datei (v6). Führe sie einmal in Supabase aus.';
const uhr = t => new Date(t).toLocaleTimeString('de-DE', {hour: '2-digit', minute: '2-digit'}), wannText = t => { const d = tagNr(t) - tagNr(Date.now()); return (d === 0 ? 'heute' : d === 1 ? 'morgen' : d === -1 ? 'gestern' : kurz(t)) + ', ' + uhr(t) + ' Uhr'; };
const monatNr = (t = Date.now()) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };
async function treffLaden() {
  if (PREVIEW || !C.sitz || !C.da || !C.crews.length) return; const war = C;
  try {
    const T = await db('treffen?select=*&order=wann&wann=gt.' + new Date(Date.now() - 6 * 36e5).toISOString()), [Z, M] = await Promise.all([T.length ? db('zusagen?select=*&treffen=in.(' + T.map(t => t.id).join() + ')') : [], db('monat?select=wer,flaeche&monat=eq.' + monatNr())]); if (C !== war) return;
    C.treffen = T; C.zusagen = Z; C.monat = M; C.dbalt = false; const G = new Set(S.treffGes || []), neue = T.filter(t => t.wer !== C.sitz.id && !G.has(t.id) && new Date(t.wann) > Date.now()); S.treffGes = T.map(t => t.id); if (neue.length) { save(); const t = neue[0]; toast(`${pname(t.wer)}: Treffpunkt „${t.titel}“, ${wannText(t.wann)}`, 'Ansehen', () => treffBlatt(t.id)); }
    await wettHoch();
  } catch (e) { if (C !== war) return; if (e.status === 404) C.dbalt = true; }
  if ([...C.treffen, ...C.zusagen].some(x => !C.mit.some(m => m.wer === x.wer)) && Date.now() - neuT > 60000) { neuT = Date.now(); return crewLaden(); }
  treffZeig(); if (view === 'crew' && !$('#v-crew form:focus-within')) vCrew(); const o = $('#treffb'); if (o && sheet.open) treffBlatt(o.dataset.id, true);
}
setInterval(() => { if (!document.hidden && ['karte', 'crew'].includes(view)) treffLaden(); }, 30000);
const treffVon = id => C.treffen.find(t => t.id === id), zusage = (t, wer) => C.zusagen.find(z => z.treffen === t && z.wer === wer);
function treffZeig() {
  const ids = new Set(C.treffen.map(t => t.id)); for (const k in treffM) if (!ids.has(k)) { treffM[k].remove(); delete treffM[k]; }
  for (const t of C.treffen) if (!treffM[t.id] && isFinite(t.la) && isFinite(t.lo)) treffM[t.id] = L.marker([t.la, t.lo], {interactive: false, keyboard: false, zIndexOffset: 800, icon: L.divIcon({className: 'live-m treff-m', iconSize: null, html: `<b>⚑ ${esc(t.titel)}</b><small>${uhr(t.wann)} Uhr</small>`})}).addTo(map);
}
function treffTipp(e) { const r = map.getContainer().getBoundingClientRect(), x = e.containerPoint.x + r.left, y = e.containerPoint.y + r.top; for (const id in treffM) { const b = treffM[id].getElement()?.getBoundingClientRect(); if (b && x > b.left - 8 && x < b.right + 8 && y > b.top - 8 && y < b.bottom + 8) { treffBlatt(id); return true; } } return false; }
const treffListe = crew => C.treffen.filter(t => t.crew === crew).map(t => { const n = C.zusagen.filter(z => z.treffen === t.id && z.kommt).length; return `<button class="ort" data-do="treff" data-id="${esc(t.id)}"><i class="punkt">⚑</i><span>${esc(t.titel)}<small>${wannText(t.wann)}, ${n === 1 ? '1 kommt' : n + ' kommen'}</small></span></button>`; }).join('');
function treffBlatt(id, still) {
  const t = treffVon(id); if (!t) return still || toast('Diesen Treffpunkt gibt es nicht mehr.'); const ich = C.sitz.id, m = zusage(id, ich), y = sheet.scrollTop, M = C.mit.filter(m => m.crew === t.crew).map(m => m.wer), chef = C.crews.find(c => c.id === t.crew)?.chef === ich;
  const st = z => !z ? 'Noch keine Antwort' : !z.kommt ? 'Kommt nicht' : z.da ? 'Ist da' : z.ankunft && Date.now() - new Date(z.stand) < 15 * 6e4 ? `Unterwegs, kommt etwa ${uhr(z.ankunft)} Uhr an` : 'Kommt', rang = w => { const z = zusage(id, w); return !z ? 2 : !z.kommt ? 3 : z.da ? 0 : 1; };
  open(`${head(esc(t.titel))}<p id="treffb" data-id="${esc(id)}"><b>${wannText(t.wann)}</b><br><span class="mute">Von ${t.wer === ich ? 'dir' : name(t.wer)}${me ? `, ${weite(dist([me.la, me.lo], [t.la, t.lo]))} Luftlinie` : ''}</span></p><button class="go" style="min-height:56px" data-do="treffhin" data-id="${esc(id)}">Hinfahren</button><div class="seg">${[[1, 'Ich komme'], [0, 'Kann nicht']].map(([k, n]) => `<button data-do="treffja" data-id="${esc(id)}" data-k="${k}" aria-pressed="${!!m && m.kommt === !!k}">${n}</button>`).join('')}</div><div>${M.sort((a, b) => rang(a) - rang(b)).map(w => `<div class="mensch"><i>${esc((C.leute[w]?.name || '?')[0].toUpperCase())}</i><span><b>${name(w)}${w === ich ? ' (du)' : ''}</b><small>${st(zusage(id, w))}</small></span></div>`).join('')}</div><div class="row"><button data-do="treffkarte" data-id="${esc(id)}">Auf der Karte zeigen</button>${t.wer === ich || chef ? `<button class="txt" data-do="treffweg" data-id="${esc(id)}">Treffpunkt löschen</button>` : ''}</div><p class="mute">Die Ankunftszeit sehen die anderen, solange du mit „Hinfahren“ dorthin navigierst.</p>`); if (still) sheet.scrollTop = y;
}
function treffForm() {
  if (C.dbalt) return toast(DBALT); if (!C.crews.length) return toast('Dafür brauchst du zuerst eine Crew.'); treffOrt = [...spot]; const d = new Date(Date.now() + 36e5); d.setMinutes(Math.ceil(d.getMinutes() / 15) * 15, 0, 0); const v = new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 16);
  open(`${head('Neuer Treffpunkt')}<form id="trefff" style="display:grid;gap:14px"><label>Name<input id="t-name" required maxlength="60" value="${esc((ziel || '').slice(0, 60))}" placeholder="z. B. Parkplatz am See"></label><label>Wann<input id="t-wann" type="datetime-local" required value="${v}"></label>${C.crews.length > 1 ? `<label>Crew<select id="t-crew">${C.crews.map(c => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('')}</select></label>` : ''}<div><button class="go">Treffpunkt setzen</button></div></form><p class="mute">Alle in der Crew sehen ihn, wenn sie die App öffnen.</p>`);
}
const zusagen = (id, x) => db('zusagen?on_conflict=treffen,wer', {body: {treffen: id, wer: C.sitz.id, stand: new Date().toISOString(), kommt: true, da: false, ankunft: null, ...x}, headers: {Prefer: 'resolution=merge-duplicates,return=minimal'}});
/* Während der Fahrt zum Treffpunkt: Ankunftszeit einmal pro Minute melden */
function treffEta(sek) { if (!N?.treff || PREVIEW || !C.sitz || Date.now() - etaT < 60000) return; etaT = Date.now(); zusagen(N.treff, {ankunft: new Date(Date.now() + sek * 1000).toISOString()}).catch(() => {}); }
function treffDa() { if (N?.treff && !PREVIEW && C.sitz) zusagen(N.treff, {da: true}).then(treffLaden).catch(() => {}); }
Object.assign(CREWDO, {
  treff: d => treffBlatt(d.id), treffneu: treffForm, treffja: (d, b) => tu(b, async () => { await zusagen(d.id, {kommt: d.k === '1'}); await treffLaden(); }),
  treffhin: async d => { const t = treffVon(d.id); if (!t) return; if (N) stopp(); sammel = null; stopps = []; folgt = null; spot = [t.la, t.lo]; ziel = t.titel; plan = null; await route(); if (plan) plan.treff = t.id; },
  treffkarte: d => { const t = treffVon(d.id); sheet.close(); follow = false; location.hash = 'karte'; setTimeout(() => map.setView([t.la, t.lo], Math.max(map.getZoom(), near())), 60); },
  treffweg: (d, b) => { if (!sicher(b, 'Wirklich löschen?')) return; tu(b, async () => { await db('treffen?id=eq.' + d.id, {method: 'DELETE'}); sheet.close(); await treffLaden(); toast('Treffpunkt gelöscht.'); }); },
  treffplan: () => { sheet.open && sheet.close(); location.hash = 'karte'; if (C.dbalt) return toast(DBALT); toast('Tippe auf der Karte auf den Ort oder such ihn, dann auf „Als Treffpunkt“.'); }
});
CREWFORM.trefff = async w => { const t = new Date(w('t-wann')); if (!(t > Date.now() - 36e5)) throw Error('Diese Zeit ist schon vorbei.'); const [r] = await db('treffen?select=id', {body: {crew: C.crews.length > 1 ? w('t-crew') : C.crews[0].id, titel: w('t-name'), la: +treffOrt[0].toFixed(6), lo: +treffOrt[1].toFixed(6), wann: t.toISOString()}, headers: {Prefer: 'return=representation'}}); await zusagen(r.id, {}); db(`treffen?wer=eq.${C.sitz.id}&wann=lt.${new Date(Date.now() - 2 * 864e5).toISOString()}`, {method: 'DELETE'}).catch(() => {}); document.activeElement?.blur(); await treffLaden(); treffBlatt(r.id); toast('Treffpunkt steht. Deine Crew sieht ihn beim Öffnen der App.'); };

/* ---------- Wettbewerb: wer lichtet diesen Monat den meisten Nebel? Tempo zählt nicht. ---------- */
const feldGr = la => (40075017 / Z * Math.cos(la * Math.PI / 180)) ** 2 / 1e6;
const monatFlaeche = () => { const m = monatNr(); return summe(acts.filter(a => monatNr(a.pts[0][3]) === m), a => a.fresh * feldGr(a.pts[0][0])); };
async function wettHoch() { if (!S.wett || PREVIEW || !C.sitz) return; const f = Math.round(monatFlaeche() * 100), ich = C.monat.find(m => m.wer === C.sitz.id); if (ich && ich.flaeche === f) return; await db('monat?on_conflict=wer,monat', {body: {wer: C.sitz.id, monat: monatNr(), flaeche: f}, headers: {Prefer: 'resolution=merge-duplicates,return=minimal'}}); C.monat = [...C.monat.filter(m => m.wer !== C.sitz.id), {wer: C.sitz.id, flaeche: f}]; }
function wettBlock(crew) {
  const M = new Set(C.mit.filter(m => m.crew === crew).map(m => m.wer)), R1 = C.monat.filter(m => M.has(m.wer)).sort((a, b) => b.flaeche - a.flaeche), mx = Math.max(1, ...R1.map(r => r.flaeche)), rest = new Date(new Date().getFullYear(), new Date().getMonth() + 1, 0).getDate() - new Date().getDate();
  return `${C.dbalt ? `<p>${DBALT}</p>` : ''}${R1.length ? `<div class="aufg">${R1.map(r => `<div><div class="row sp"><span>${1 + R1.filter(x => x.flaeche > r.flaeche).length}. ${name(r.wer)}${r.wer === C.sitz.id ? ' (du)' : ''}</span><b>${nf(r.flaeche / 100, 1)} km²</b></div>${balken(r.flaeche / mx)}</div>`).join('')}</div>` : '<p>Noch macht niemand mit.</p>'}<label class="wahl"><input id="c-wett" type="checkbox"${S.wett ? ' checked' : ''}>Ich mache mit</label><p class="mute">Es zählt nur neu aufgedeckte Karte in diesem Monat${rest ? `, noch ${rest} ${rest === 1 ? 'Tag' : 'Tage'}` : ', heute ist der letzte Tag'}. Tempo zählt nicht. Die Crew sieht nur die Fläche, nicht wo du warst.</p>`;
}
