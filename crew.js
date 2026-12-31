'use strict';
/* Freunde und Crew über Supabase. Ohne Anmeldung wird nichts gesendet.
   Der Schlüssel unten ist öffentlich gedacht, den Schutz machen die Zugriffsregeln in der Datenbank. */
const SERVER = 'https://eryzyusnywlzkuknlqfz.supabase.co', SCHLUESSEL = 'sb_publishable_-utC3Kddov0qr2Gz3T-8xg_-XGTCzol';
const leer = () => ({ich: null, sitz: null, leute: {}, freunde: [], crews: [], mit: [], feed: [], likes: [], live: [], anrufe: [], telalt: false, treffen: [], zusagen: [], monat: [], dbalt: false, geteilt: {}, karte: false, bis: 0, da: false, off: false});
let C = leer(), crewF = new Set(), crewP = new Map(), ctab = 'fahrten', liveM = {}, liveT = 0, auffrisch = null, konto = 'neu';
const FEHLER = {invalid_credentials: 'E-Mail oder Passwort stimmt nicht.', user_already_exists: 'Zu dieser E-Mail gibt es schon ein Konto. Bitte anmelden.', email_exists: 'Zu dieser E-Mail gibt es schon ein Konto. Bitte anmelden.', weak_password: 'Das Passwort ist zu schwach. Nimm mindestens 8 Zeichen.', email_address_invalid: 'Diese E-Mail-Adresse nimmt der Server nicht an.', email_not_confirmed: 'Die E-Mail ist noch nicht bestätigt.', over_request_rate_limit: 'Zu viele Versuche. Warte ein paar Minuten.', over_email_send_rate_limit: 'Der Server darf gerade keine Mails schicken. Schalte in Supabase „Confirm email“ aus.', PGRST205: 'Die Datenbank ist noch nicht eingerichtet.'};
class Netz0 extends Error {}
async function ruf(pfad, o = {}, tok) {
  let r; try { r = await fetch(SERVER + pfad, {method: o.method || (o.body ? 'POST' : 'GET'), cache: 'no-store', headers: {apikey: SCHLUESSEL, ...(o.body ? {'Content-Type': 'application/json'} : {}), ...(tok ? {Authorization: 'Bearer ' + tok} : {}), ...o.headers}, body: o.body && JSON.stringify(o.body)}); } catch { throw new Netz0('Keine Verbindung zum Server.'); }
  const t = await r.text(); let d = null; try { d = t ? JSON.parse(t) : null; } catch {}
  if (!r.ok) { const e = Error(FEHLER[d?.error_code] || FEHLER[d?.code] || (d?.code === 'P0001' ? d.message : 'Der Server meldet einen Fehler (' + r.status + ').')); e.status = r.status; throw e; }
  return d;
}
const merken = () => kv('sitzung', C.sitz && {...C.sitz, bis: C.bis});
function sitzung(d) { C.sitz = {tok: d.access_token, neu: d.refresh_token, ab: Date.now() + (d.expires_in - 60) * 1000, id: d.user.id}; merken(); }
/* Abgelaufene Anmeldung erneuern, immer nur einmal gleichzeitig */
async function token() {
  if (!C.sitz) throw Error('Bitte melde dich zuerst an.');
  if (Date.now() < C.sitz.ab) return C.sitz.tok;
  auffrisch ??= ruf('/auth/v1/token?grant_type=refresh_token', {body: {refresh_token: C.sitz.neu}}).then(sitzung).finally(() => { auffrisch = null; });
  try { await auffrisch; } catch (e) { if (e.status && e.status < 500 && e.status !== 429) { raus(); throw Error('Deine Anmeldung ist abgelaufen. Bitte melde dich neu an.'); } throw e; }
  return C.sitz.tok;
}
const db = async (pfad, o) => ruf('/rest/v1/' + pfad, o, await token());
const fn = (name, body) => db('rpc/' + name, {body});
function raus() { funkAus(); klVergiss(); klingelAus(); C = leer(); treffZeig(); dienst(); crewZahl(); kv('sitzung', null); crewKarte([]); liveZeig(); if (view === 'crew') vCrew(); }
/* Knopf sperren, Fehler freundlich melden */
async function tu(b, f) { if (PREVIEW) return toast('Das geht nur in der echten App. Hier siehst du Beispiele.'); if (b?.disabled) return; if (b) b.disabled = true; try { return await f(); } catch (e) { toast(e.message); } finally { if (b) b.disabled = false; } }

async function crewLaden() {
  if (!C.sitz || PREVIEW) return;
  const id = C.sitz.id, war = C;
  try {
    const [p, f, c, m, a, g, l] = await Promise.all(['profile?select=id,name,code', 'freunde?select=von,an,ok', 'crews?select=id,name,code,chef&order=name', 'mitglieder?select=crew,wer', 'fahrten?select=*&order=geteilt.desc&limit=30', 'fahrten?select=id,lokal&wer=eq.' + id, 'live?select=wer,la,lo,stand,bis'].map(x => db(x)));
    if (C !== war || C.sitz?.id !== id) return;
    C.leute = Object.fromEntries(p.map(x => [x.id, x])); C.ich = C.leute[id] || null; C.freunde = f; C.crews = c; C.mit = m; C.feed = a; C.geteilt = Object.fromEntries(g.map(x => [x.lokal, x.id])); C.live = l;
    const k = a.length ? await db('likes?select=fahrt,wer&fahrt=in.(' + a.map(x => x.id).join() + ')') : []; if (C !== war) return; C.likes = k;
    C.da = true; C.off = false; if (!C.bis) C.bis = +new Date(l.find(x => x.wer === id)?.bis || 0);
    if (C.crews.length) { const e = await db('karten?select=wer' + (S.crewkarte ? ',felder' : '')); if (C !== war) return; C.karte = e.some(x => x.wer === id); crewKarte(S.crewkarte ? e.filter(x => x.wer !== id).map(x => x.felder) : []); } else crewKarte([]);
  } catch (e) { if (C !== war) return; if (e instanceof Netz0) C.off = true; else toast(e.message); }
  crewZahl(); funkZeig(); klingelAn(); liveZeig(); treffLaden(); telLaden(); siAngebot(); einladungSchauen(); if (view === 'crew' && !$('#v-crew form:focus-within')) vCrew();
}
const freundVon = f => f.von === C.sitz.id ? f.an : f.von, name = id => esc(C.leute[id]?.name || 'Unbekannt');

/* ---------- Schutz, nur wenn in den Einstellungen an: 300 m um Start, Ziel, Zuhause und Arbeit gehen nicht raus ---------- */
const heime = () => S.fav.filter(f => f.art !== 'stern'), daheim = p => S.schutz && heime().some(f => dist([f.la, f.lo], p) < 300);
function schutz(a) {
  const n = a.c.dist, P = []; let luecke = false;
  a.pts.forEach((p, i) => { const d = a.c.cum[i]; if (S.schutz && (d < 300 || d > n - 300) || daheim(p)) { luecke = true; return; } P.push([p[0], p[1], null, 0, ...((luecke || p[4]) && P.length ? [1] : [])]); luecke = false; });
  return P;
}
/* Höchstens 250 Punkte, ohne Uhrzeiten und Höhen */
function spur(a) { const P = schutz(a), k = Math.ceil(P.length / 250) || 1, o = []; let l = 0; P.forEach((p, i) => { l ||= p[4]; if (i % k && i !== P.length - 1) return; o.push([+p[0].toFixed(5), +p[1].toFixed(5), ...(l && o.length ? [1] : [])]); l = 0; }); return o; }
const gute = s => (Array.isArray(s) ? s : []).map(p => [+p?.[0], +p?.[1], null, 0, ...(p?.[2] ? [1] : [])]).filter(p => Math.abs(p[0]) <= 85 && Math.abs(p[1]) <= 180);
async function teile(a) {
  const s = spur(a); if (s.length < 2) return toast('Zu kurz zum Teilen.' + (S.schutz ? ' Die 300 Meter um Start und Ziel sind verborgen.' : ''));
  const t = new Date(a.pts[0][3]), z = n => String(n).padStart(2, '0');
  const [r] = await db('fahrten?select=id', {body: {lokal: a.id, art: a.kind, titel: a.title.slice(0, 80), meter: Math.round(a.c.dist), sekunden: Math.round(a.c.move / 1000), anstieg: Math.round(a.c.gain), tag: `${t.getFullYear()}-${z(t.getMonth() + 1)}-${z(t.getDate())}`, spur: s}, headers: {Prefer: 'return=representation'}});
  C.geteilt[a.id] = r.id; toast('Geteilt mit deinen Freunden und deiner Crew.');
}
async function zurueck(lokal) { await db('fahrten?id=eq.' + C.geteilt[lokal], {method: 'DELETE'}); const id = C.geteilt[lokal]; delete C.geteilt[lokal]; C.feed = C.feed.filter(f => f.id !== id); }
const teilKnopf = a => `<button data-do="teilen" class="${C.geteilt[a.id] ? '' : 'go'}">${C.geteilt[a.id] ? 'Nicht mehr teilen' : 'Teilen'}</button>`;

/* ---------- Gemeinsame Karte ---------- */
async function karteHoch() {
  if (!C.karte || PREVIEW) return; const out = new Set(); for (const a of acts) { const P = schutz(a); if (P.length) cells(P).forEach(k => out.add(k)); }
  await db('karten?on_conflict=wer', {body: {wer: C.sitz.id, felder: [...out].slice(0, 95000)}, headers: {Prefer: 'resolution=merge-duplicates,return=minimal'}});
}
function crewKarte(listen) {
  crewF = new Set(); crewP = new Map(); for (const l of listen) for (const k of Array.isArray(l) ? l : []) if (/^\d{1,6},\d{1,6}$/.test(k)) crewF.add(k);
  for (const k of crewF) { const [x, y] = k.split(',').map(Number), b = (x >> 6) + ',' + (y >> 6); let e = crewP.get(b); if (!e) crewP.set(b, e = {o: [(x >> 6) / 8, (y >> 6) / 8], p: new Path2D()}); e.p.rect((x & 63) / 512, (y & 63) / 512, 1 / 512, 1 / 512); }
  if (view === 'karte') fog();
}

/* ---------- Live-Standort: nur nach Einschalten, endet von allein ---------- */
async function liveSenden() {
  if (PREVIEW || !C.sitz || C.bis < Date.now() || !me || me.acc > 100 || Date.now() - liveT < 10000 || daheim([me.la, me.lo])) return;
  liveT = Date.now(); const bis = C.bis;
  try { await db('live?on_conflict=wer', {body: {wer: C.sitz.id, la: +me.la.toFixed(5), lo: +me.lo.toFixed(5), stand: new Date().toISOString(), bis: new Date(bis).toISOString()}, headers: {Prefer: 'resolution=merge-duplicates,return=minimal'}}); if (C.bis !== bis) await liveWeg(); } catch {}
}
const liveWeg = () => db('live?wer=eq.' + C.sitz.id, {method: 'DELETE'});
const vor = t => { const m = Math.max(0, Math.round((Date.now() - new Date(t)) / 60000)); return m < 1 ? 'gerade eben' : m < 60 ? `vor ${m} min` : `vor ${Math.floor(m / 60)} h`; };
const liveVon = id => C.live.find(l => l.wer === id && new Date(l.bis) > Date.now() && id !== C.sitz?.id);
function liveZeig() {
  const da = C.live.filter(l => liveVon(l.wer) && isFinite(l.la) && isFinite(l.lo)), ids = new Set(da.map(l => l.wer));
  for (const k in liveM) if (!ids.has(k)) { liveM[k].remove(); delete liveM[k]; }
  for (const l of da) { liveM[l.wer]?.remove(); liveM[l.wer] = L.marker([l.la, l.lo], {interactive: false, keyboard: false, zIndexOffset: 900, icon: L.divIcon({className: 'live-m', iconSize: null, html: `<b>${name(l.wer)}</b><small>${vor(l.stand)}</small>`})}).addTo(map); }
}
setInterval(async () => { if (PREVIEW || document.hidden || !C.da || !['karte', 'crew'].includes(view) || !(C.freunde.length || C.crews.length)) return; const war = C; try { const l = await db('live?select=wer,la,lo,stand,bis'); if (C !== war) return; C.live = l; liveZeig(); } catch {} }, 30000);

/* ---------- Ansicht ---------- */
function vCrew() {
  const e = $('#v-crew'), y = e.scrollTop;
  if (!C.sitz) {
    e.innerHTML = `<h1>Freunde und Crew</h1><p style="margin:12px 0 16px">Teile Fahrten, deckt gemeinsam die Karte auf und seht, wo ihr gerade seid. Ohne Konto bleibt alles wie bisher nur auf deinem Handy.</p>
    <div class="seg" style="max-width:360px"><button data-do="konto" data-k="neu" aria-pressed="${konto === 'neu'}">Neues Konto</button><button data-do="konto" data-k="alt" aria-pressed="${konto === 'alt'}">Anmelden</button></div>
    <form id="kontof" class="form">${konto === 'neu' ? '<label>Name, den deine Freunde sehen<input id="k-name" required minlength="2" maxlength="24" autocomplete="nickname"></label>' : ''}<label>E-Mail<input id="k-mail" type="email" required autocomplete="email"></label><label>Passwort<input id="k-pw" type="password" required minlength="8" autocomplete="${konto === 'neu' ? 'new-password' : 'current-password'}"></label><div><button class="go">${konto === 'neu' ? 'Konto erstellen' : 'Anmelden'}</button></div></form>
    <p class="mute">${konto === 'neu' ? 'Nimm ein Passwort mit mindestens 8 Zeichen, das du nirgends sonst benutzt, und speichere es gut. ' : ''}E-Mail, Name und alles, was du teilst, liegen auf dem Server von Freifahrt (Supabase).</p>`; return;
  }
  if (!C.da) { e.innerHTML = `<h1>Freunde und Crew</h1><p style="margin-top:14px">${C.off ? 'Keine Verbindung. Freunde und Crew brauchen Internet, alles andere geht auch ohne.' : 'Lade …'}</p>${C.off ? '<div style="margin-top:14px"><button data-do="crewneu">Nochmal versuchen</button></div>' : ''}`; return; }
  if (!C.ich) { e.innerHTML = '<h1>Wie heißt du?</h1><form id="namef" class="form"><label>Name, den deine Freunde sehen<input id="k-name" required minlength="2" maxlength="24"></label><div><button class="go">Weiter</button></div></form>'; return; }
  const ich = C.sitz.id, offen = C.freunde.filter(f => !f.ok && f.an === ich), an = C.freunde.filter(f => !f.ok && f.von === ich), ok = C.freunde.filter(f => f.ok), bis = C.bis > Date.now();
  const kreis = id => `<i>${esc((C.leute[id]?.name || '?')[0].toUpperCase())}</i>`, wer = id => { const l = liveVon(id); return `${kreis(id)}<span><b>${name(id)}${id === ich ? ' (du)' : ''}</b>${l ? `<small>live, ${vor(l.stand)}</small>` : ''}</span>`; };
  const mensch = (id, k = '') => `<div class="mensch">${wer(id)}${k}</div>`, SCAN = '<div><button data-do="qrscan">QR-Code scannen</button></div>', code = (c, t, art, n = '') => `<div class="row sp code"><span><span class="mute">${t}</span><b class="big">${esc(c)}</b></span><button class="go" data-do="qr" data-t="${art}" data-k="${esc(c)}" data-n="${esc(n)}">QR-Code</button></div>`;
  const live1 = `<div class="row sp livez${bis ? ' an' : ''}"><span><b>${bis ? 'Du bist live' : 'Live-Standort ist aus'}</b><small>${bis ? 'bis ' + new Date(C.bis).toLocaleTimeString('de-DE', {hour: '2-digit', minute: '2-digit'}) + ' Uhr' : 'Niemand sieht, wo du bist'}</small></span><button data-do="livean">${bis ? 'Beenden' : 'Teilen'}</button></div>`;
  const auf = new Set([...e.querySelectorAll('details[open]')].map(d => d.id)), klapp = (id, t, h, immer) => `<details id="${id}"${immer || auf.has(id) ? ' open' : ''}><summary>${t}</summary>${h}</details>`;
  e.innerHTML = (ctab === 'konto' ? '<div class="row sp"><h1>Konto</h1><button data-do="ctab" data-k="freunde">Zurück</button></div>' : `<div class="row sp"><h1>Crew</h1><button class="rund ichk" data-do="ctab" data-k="konto" aria-label="Dein Konto">${esc((C.ich.name || '?')[0].toUpperCase())}</button></div>`) + (C.off ? '<p class="mute" style="margin-top:8px">Keine Verbindung. Du siehst den letzten Stand.</p>' : '') + (ctab === 'konto' ? '' : `
  <div class="seg tabs">${[['fahrten', 'Neues'], ['freunde', 'Freunde' + (offen.length ? ` (${offen.length})` : '')], ['crew', 'Crews'], ['telefon', 'Anrufe' + (verpasst() && ctab !== 'telefon' ? ` (${verpasst()})` : '')]].map(([k, n]) => `<button data-do="ctab" data-k="${k}" aria-pressed="${ctab === k}">${n}</button>`).join('')}</div>`) + (bis && !['freunde', 'konto', 'telefon'].includes(ctab) ? live1 : '') + ({
    fahrten: () => `<div class="list">${C.feed.map(f => { const P = gute(f.spur), l = C.likes.filter(x => x.fahrt === f.id), m = l.some(x => x.wer === ich); return P.length < 2 || !KINDS[f.art] ? '' : `<div class="karte1"><button class="act" data-do="fremd" data-id="${esc(f.id)}">${mini(P, 150)}<span><h3>${esc(f.titel)}</h3><span class="mute">${f.wer === ich ? 'Du' : name(f.wer)}, ${KINDS[f.art]}, ${kurz(f.tag + 'T12:00')}</span><span class="werte1"><b>${km(+f.meter)}</b>${hms(f.sekunden * 1000)}</span></span></button><button class="herz" data-do="like" data-id="${esc(f.id)}" aria-pressed="${m}" aria-label="${m ? 'Gefällt mir entfernen' : 'Gefällt mir'}, ${l.length}"><svg viewBox="0 0 24 24" width="22" height="22"${m ? ' style="fill:var(--red);stroke:var(--red)"' : ''}><path d="M12 20S4 15 4 9a4.200 4.200 0 018-2 4.200 4.200 0 018 2c0 6-8 11-8 11z"/></svg>${l.length || ''}</button></div>`; }).join('') || '<p>Noch nichts geteilt. Öffne eine deiner Fahrten und tippe auf „Teilen“.</p>'}</div>`,
    telefon: telListe,
    freunde: () => `${Kl.an || PREVIEW ? '' : klBlock()}${live1}${offen.length ? `<h2>Anfragen</h2>${offen.map(f => mensch(f.von, `<button class="go" data-do="freundja" data-id="${esc(f.von)}">Annehmen</button><button class="txt" data-do="freundweg" data-id="${esc(f.von)}">Ablehnen</button>`)).join('')}` : ''}<h2>Freunde</h2>${ok.map(freundVon).map(id => `<div class="mensch"><button class="wer" data-do="freund" data-id="${esc(id)}">${wer(id)}</button><button data-do="anrufen" data-id="${esc(id)}" aria-label="${name(id)} anrufen">${HOERER}</button></div>`).join('') || '<p class="mute">Noch keine. Schick deinen Code an Freunde oder tippe ihren hier ein.</p>'}${an.length ? `<h2>Wartet auf Antwort</h2>${an.map(f => mensch(f.an, `<button class="txt" data-do="freundweg" data-id="${esc(f.an)}">Zurückziehen</button>`)).join('')}` : ''}${klapp('k-freund', 'Freund hinzufügen', `${code(C.ich.code, 'Dein Freundescode', 'freund')}${SCAN}<form id="freundf" class="row eing"><input id="fcode" required maxlength="12" autocapitalize="characters" autocomplete="off" placeholder="Code von Freunden" aria-label="Code von Freunden"><button class="go">Hinzufügen</button></form>`, !ok.length)}`,
    crew: () => `${C.crews.map(c => { const M = C.mit.filter(m => m.crew === c.id), n = M.filter(m => liveVon(m.wer)).length; return `<section class="kasten"><div><h3 style="font-size:22px">${esc(c.name)}</h3><span class="mute">${M.length} ${M.length === 1 ? 'Mitglied' : 'Mitglieder'}${n ? `, ${n} live` : ''}</span></div><button class="go" data-do="${F?.crew === c.id ? 'funk' : 'funkan'}" data-id="${esc(c.id)}">${F?.crew === c.id ? 'Funk läuft' : 'Funk starten'}</button>${n ? `<button data-do="crewziel" data-id="${esc(c.id)}">Zur Crew navigieren</button>` : ''}${treffListe(c.id)}<button data-do="treffplan">Treffpunkt setzen</button>${klapp('k-w-' + esc(c.id), 'Wettbewerb im ' + new Date().toLocaleDateString('de-DE', {month: 'long'}), wettBlock(c.id))}${klapp('k-' + esc(c.id), 'Mitglieder und Einladen', `${code(c.code, 'Crew-Code zum Einladen', 'crew', c.name)}<div>${M.map(m => mensch(m.wer, c.chef === ich && m.wer !== ich ? `<button class="txt" data-do="crewkick" data-k="${esc(c.id)}" data-id="${esc(m.wer)}">Entfernen</button>` : liveVon(m.wer) ? `<button data-do="livezu" data-id="${esc(m.wer)}">Zeigen</button>` : '')).join('')}</div><div><button class="txt" style="padding-left:0" data-do="crewraus" data-id="${esc(c.id)}">${c.chef === ich ? 'Crew auflösen' : 'Crew verlassen'}</button></div>`)}</section>`; }).join('') || '<p>Eine Crew ist eure feste Gruppe zum Fahren, mit Funk und gemeinsamer Karte.</p>'}
      ${C.crews.length ? klapp('k-karte', 'Gemeinsame Karte', `<label class="wahl"><input id="c-zeig" type="checkbox"${S.crewkarte ? ' checked' : ''}>Aufgedeckte Karte der Crew anzeigen</label><label class="wahl"><input id="c-gib" type="checkbox"${C.karte ? ' checked' : ''}>Meine aufgedeckte Karte mit der Crew teilen</label>${S.schutz ? '<p class="mute">300 Meter um Start, Ziel, Zuhause und Arbeit werden verborgen.</p>' : ''}`) : ''}${klapp('k-neu', 'Crew beitreten oder gründen', `${SCAN}<form id="beif" class="row eing"><input id="ccode" required maxlength="12" autocapitalize="characters" autocomplete="off" placeholder="Crew-Code" aria-label="Crew-Code"><button class="go">Beitreten</button></form><form id="grundf" class="row eing"><input id="cname" required minlength="2" maxlength="30" placeholder="Name der neuen Crew" aria-label="Name der neuen Crew"><button>Gründen</button></form>`, !C.crews.length)}`,
    konto: () => `<form id="namef" class="form"><label>Dein Name<input id="k-name" required minlength="2" maxlength="24" value="${esc(C.ich.name)}"></label><div><button class="go">Speichern</button></div></form><h2>Was andere sehen</h2><p>Freunde und Crew sehen deinen Namen, geteilte Fahrten ohne Uhrzeit und deinen Live-Standort, solange er an ist. Die Crew sieht auch deine aufgedeckte Karte, wenn du sie teilst.</p><div class="row" style="margin-top:24px"><button data-do="abmelden">Abmelden</button><button class="txt" data-do="kontoweg">Konto löschen</button></div>`
  })[ctab]();
  e.scrollTop = y;
}
/* Rote Zahl am Reiter „Crew“ bei offenen Freundschaftsanfragen */
function crewZahl() { const n = C.sitz ? C.freunde.filter(f => !f.ok && f.an === C.sitz.id).length + verpasst() : 0, a = $('nav a[href="#crew"]'); n ? (a.dataset.n = n, a.setAttribute('aria-label', `Crew, ${n} neu`)) : (delete a.dataset.n, a.removeAttribute('aria-label')); }
function freund(id) { const l = liveVon(id), f = C.freunde.some(f => f.ok && freundVon(f) === id), w = l && weitWeg(l); open(`${head(name(id))}<p class="mute">${l ? `Live, ${vor(l.stand)}${w == null ? '' : `, ${weite(w)} Luftlinie`}` : 'Teilt gerade keinen Live-Standort'}</p>${l ? `<button class="go" style="min-height:56px" data-do="hin" data-id="${esc(id)}">Hinfahren</button>` : ''}<div class="pick">${f ? `<button data-do="anrufen" data-id="${esc(id)}">${HOERER}&nbsp; Anrufen</button>` : ''}${l ? `<button data-do="livezu" data-id="${esc(id)}">Auf der Karte zeigen</button>` : ''}</div>${f ? `<div><button class="txt" style="padding-left:0" data-do="freundweg" data-id="${esc(id)}">Freund entfernen</button></div>` : ''}`); }
function fremd(f) {
  const P = gute(f.spur), teile = []; P.forEach((p, i) => { if (!i || p[4]) teile.push([]); teile.at(-1).push([p[0], p[1]]); });
  open(`${head(esc(f.titel))}<p class="mute">${f.wer === C.sitz.id ? 'Du' : name(f.wer)}, ${KINDS[f.art]}, ${day(f.tag + 'T12:00')}</p><div id="dmap"></div><div class="nums"><div><b>${km(+f.meter)}</b><span>Strecke</span></div><div><b>${hms(f.sekunden * 1000)}</b><span>in Bewegung</span></div><div><b>${tempo(f.art, +f.meter, f.sekunden * 1000)}</b><span>${foot(f.art) ? 'Pace' : 'Schnitt'}</span></div><div><b>${nf(+f.anstieg)} m</b><span>Anstieg</span></div></div>`);
  dmap = L.map('dmap'); dmap.fitBounds(teile.flat(), {padding: [20, 20], maxZoom: 17, animate: false}); tiles(dmap, f.art); L.polyline(teile, {color: look().route, weight: 4}).addTo(dmap);
}
/* Zweimal tippen zum Bestätigen */
const sicher = (b, t) => { if (b.dataset.sure) return true; b.dataset.sure = 1; b.textContent = t; return false; };
const CREWDO = {
  freund: d => freund(d.id),
  konto: d => { konto = d.k; vCrew(); }, ctab: d => { ctab = d.k; vCrew(); $('#v-crew').scrollTop = 0; }, crewneu: () => { C.off = false; vCrew(); crewLaden(); },
  codekopie: async d => { try { await navigator.clipboard.writeText(d.k); toast('Code kopiert.'); } catch { toast('Kopieren geht hier nicht. Tippe lange auf den Code.'); } },
  fremd: d => fremd(C.feed.find(f => f.id === d.id)),
  like: (d, b) => { const m = C.likes.some(l => l.fahrt === d.id && l.wer === C.sitz.id), z = () => { C.likes = m ? C.likes.filter(l => l.fahrt !== d.id || l.wer !== C.sitz.id) : [...C.likes, {fahrt: d.id, wer: C.sitz.id}]; vCrew(); }; if (PREVIEW) return z(); tu(b, async () => { await (m ? db(`likes?fahrt=eq.${d.id}&wer=eq.${C.sitz.id}`, {method: 'DELETE'}) : db('likes', {body: {fahrt: d.id}, headers: {Prefer: 'return=minimal'}})); z(); }); },
  freundja: (d, b) => tu(b, async () => { await db(`freunde?von=eq.${d.id}&an=eq.${C.sitz.id}`, {method: 'PATCH', body: {ok: true}}); toast('Ihr seid jetzt Freunde.'); await crewLaden(); }),
  freundweg: (d, b) => { if (!sicher(b, 'Wirklich?')) return; tu(b, async () => { const i = C.sitz.id; await db(`freunde?or=(and(von.eq.${d.id},an.eq.${i}),and(von.eq.${i},an.eq.${d.id}))`, {method: 'DELETE'}); if (sheet.open) sheet.close(); await crewLaden(); }); },
  crewraus: (d, b) => { const chef = C.crews.find(c => c.id === d.id)?.chef === C.sitz.id; if (!sicher(b, chef ? 'Wirklich für alle auflösen?' : 'Wirklich verlassen?')) return; tu(b, async () => { await db(chef ? 'crews?id=eq.' + d.id : `mitglieder?crew=eq.${d.id}&wer=eq.${C.sitz.id}`, {method: 'DELETE'}); await crewLaden(); }); },
  crewkick: (d, b) => { if (!sicher(b, 'Wirklich?')) return; tu(b, async () => { await db(`mitglieder?crew=eq.${d.k}&wer=eq.${d.id}`, {method: 'DELETE'}); await crewLaden(); }); },
  teilen: (d, b) => { if (!PREVIEW && !C.sitz) { sheet.close(); location.hash = 'crew'; return toast('Zum Teilen brauchst du ein Konto.'); } const a = cur; tu(b, async () => { if (!C.da) await crewLaden(); if (!C.ich) throw Error('Öffne zuerst den Reiter „Crew“.'); if (C.geteilt[a.id]) { await zurueck(a.id); toast('Wird nicht mehr geteilt.'); } else await teile(a); if (b.isConnected) b.outerHTML = teilKnopf(a); crewLaden(); }); },
  livean: () => open(`${head('Live-Standort')}${C.bis > Date.now() ? '<p>Deine Freunde und deine Crew sehen gerade, wo du bist.</p><div><button class="go" data-do="liveaus">Jetzt beenden</button></div>' : `<p>Freunde und Crew sehen deinen Standort auf ihrer Karte. Er hört von allein auf.</p><div class="row">${[1, 4, 8].map(h => `<button class="go" data-do="livestart" data-k="${h}">${h} ${h === 1 ? 'Stunde' : 'Stunden'}</button>`).join('')}</div>`}<p class="mute">${S.schutz ? '300 Meter um Zuhause und Arbeit wird nichts gesendet.' : ''} ${NATIV ? 'Mit ausgeschaltetem Bildschirm wird nur gesendet, solange du aufzeichnest oder navigierst.' : 'Gesendet wird nur, solange die App offen ist.'}</p>`),
  livestart: (d, b) => tu(b, async () => { C.bis = Date.now() + d.k * 3600000; merken(); liveT = 0; S.loc = true; save(); if (gid == null) gpsOn(); dienst(); sheet.close(); vCrew(); toast('Live-Standort ist an.'); await liveSenden(); }),
  liveaus: (d, b) => tu(b, async () => { C.bis = 0; merken(); dienst(); sheet.close(); vCrew(); await liveWeg(); toast('Live-Standort ist aus.'); }),
  livezu: d => { const l = liveVon(d.id); if (!l) return; if (sheet.open) sheet.close(); follow = false; location.hash = 'karte'; setTimeout(() => map.setView([l.la, l.lo], Math.max(map.getZoom(), near())), 60); },
  abmelden: (d, b) => tu(b, async () => { if (C.bis > Date.now()) await liveWeg(); const t = await token(); await ruf('/auth/v1/logout?scope=local', {method: 'POST'}, t).catch(() => {}); raus(); toast('Abgemeldet.'); }),
  kontoweg: (d, b) => { if (!sicher(b, 'Wirklich endgültig löschen?')) return; tu(b, async () => { await fn('konto_loeschen', {}); raus(); toast('Konto und alles Geteilte sind gelöscht. Deine Fahrten auf dem Handy bleiben.'); }); }
};
const CREWFORM = {
  kontof: async w => { const mail = w('k-mail'), pw = $('#k-pw').value, n = konto === 'neu' && w('k-name'); if (n) { const d = await ruf('/auth/v1/signup', {body: {email: mail, password: pw}}); if (!d.access_token) throw Error('Der Server verlangt noch eine Bestätigung per E-Mail. Schalte in Supabase „Confirm email“ aus.'); sitzung(d); await db('profile', {body: {name: n}, headers: {Prefer: 'return=minimal'}}); toast('Willkommen!'); } else sitzung(await ruf('/auth/v1/token?grant_type=password', {body: {email: mail, password: pw}})); ctab = 'freunde'; document.activeElement?.blur(); vCrew(); await crewLaden(); },
  namef: async w => { const n = w('k-name'); await (C.ich ? db('profile?id=eq.' + C.sitz.id, {method: 'PATCH', body: {name: n}}) : db('profile', {body: {name: n}, headers: {Prefer: 'return=minimal'}})); document.activeElement?.blur(); toast('Name gespeichert.'); await crewLaden(); },
  freundf: async w => { const n = await fn('freund_anfragen', {c: w('fcode')}); document.activeElement?.blur(); toast(`Anfrage an ${n} ist raus.`); await crewLaden(); },
  beif: async w => { const n = await fn('crew_beitreten', {c: w('ccode')}); document.activeElement?.blur(); toast(`Du bist jetzt bei „${n}“.`); await crewLaden(); },
  grundf: async w => { await fn('crew_gruenden', {n: w('cname')}); document.activeElement?.blur(); toast('Crew gegründet. Lade Freunde mit dem Code ein.'); await crewLaden(); }
};
function crewSchalter(t) {
  if (t.id === 'c-zeig') { S.crewkarte = t.checked; save(); crewLaden(); }
  if (t.id === 'c-wett') { if (PREVIEW) return tu(); const an = t.checked; S.wett = an; save(); tu(t, async () => { try { if (an) await wettHoch(); else await db('monat?wer=eq.' + C.sitz.id, {method: 'DELETE'}); await treffLaden(); } catch (e) { S.wett = !an; t.checked = !an; save(); throw e.status === 404 ? Error(DBALT) : e; } }); }
  if (t.id === 'c-gib') { if (PREVIEW) return tu(); const an = t.checked; C.karte = an; tu(t, async () => { try { await (an ? karteHoch() : db('karten?wer=eq.' + C.sitz.id, {method: 'DELETE'})); toast(an ? 'Deine Crew sieht jetzt deine Karte.' : 'Deine Karte ist wieder privat.'); } catch (e) { C.karte = !an; t.checked = !an; throw e; } }); }
}
/* Beispiele für die Vorschau */
function demoFahrt(id) { const l = C.live.find(l => l.wer === id); if (!l) return; l.la += .000016; l.lo += .00004; l.stand = new Date().toISOString(); if (Date.now() - liveT > 1000) { liveT = Date.now(); liveZeig(); folge(); } }
function crewDemo() {
  const heute = new Date().toISOString(), f = (id, wer, art, titel, s, r, meter, sekunden, d) => ({id, wer, art, titel, meter, sekunden, anstieg: 240, tag: new Date(Date.now() - d * 864e5).toISOString().slice(0, 10), spur: loop(s, r, 1, 50, 0, 200).map(p => [p[0], p[1]])});
  Object.assign(C, {sitz: {id: 'ich'}, da: true, leute: {ich: {id: 'ich', name: 'Beispiel', code: 'HARZ2345'}, m: {id: 'm', name: 'Mia'}, j: {id: 'j', name: 'Jonas'}, t: {id: 't', name: 'Tarek'}}, freunde: [{von: 'ich', an: 'm', ok: true}, {von: 'j', an: 'ich', ok: true}, {von: 't', an: 'ich', ok: false}], crews: [{id: 'c', name: 'Harzer Kurvenkratzer', code: 'KURVE789', chef: 'm'}], mit: ['m', 'ich', 'j'].map(wer => ({crew: 'c', wer})), karte: true,
    feed: [f('1', 'm', 'motorrad', 'Passrunde vor dem Frühstück', 2.2, 7, 51200, 3720, 0), f('2', 'j', 'rad', 'Einmal um die Talsperre', 8.8, 3, 22400, 3900, 1), f('3', 'm', 'auto', 'Nach Hause, aber lang', 6.6, 6, 43800, 2900, 3)], likes: [{fahrt: '1', wer: 'j'}, {fahrt: '1', wer: 'ich'}, {fahrt: '2', wer: 'm'}], live: [{wer: 'm', la: 51.703, lo: 10.5803, stand: heute, bis: new Date(Date.now() + 36e5).toISOString()}]});
  C.anrufe = [{von: 'm', an: 'ich', stand: 'auf', t: new Date(Date.now() - 36e5).toISOString()}, {von: 'ich', an: 'j', stand: 'ende', t: new Date(Date.now() - 9e7).toISOString(), dran: new Date(Date.now() - 9e7).toISOString(), bis: new Date(Date.now() - 9e7 + 252000).toISOString()}, {von: 'm', an: 'ich', stand: 'ende', t: new Date(Date.now() - 2e8).toISOString(), dran: new Date(Date.now() - 2e8).toISOString(), bis: new Date(Date.now() - 2e8 + 754000).toISOString()}];
  const mg = new Date(Date.now() + 864e5); mg.setHours(18, 30, 0, 0); C.treffen = [{id: 'tr', crew: 'c', wer: 'm', titel: 'Parkplatz am Stausee', la: 51.7302, lo: 10.5205, wann: mg.toISOString()}]; C.zusagen = [{treffen: 'tr', wer: 'm', kommt: true, stand: heute}, {treffen: 'tr', wer: 'j', kommt: true, stand: heute}]; C.monat = [{wer: 'm', flaeche: 4210}, {wer: 'ich', flaeche: 3380}, {wer: 'j', flaeche: 1240}]; S.wett = true;
  C.ich = C.leute.ich;
}
async function crewStart() { setTimeout(() => { if (!C.sitz) einladungSchauen(); }, 600); if (PREVIEW) { crewDemo(); crewZahl(); funkZeig(); treffZeig(); return liveZeig(); } const s = await tx('kv', 'readonly', k => k.get('sitzung')).catch(() => null); if (s?.neu) { C.sitz = s; C.bis = s.bis || 0; if (liveAn()) { gpsOn(); dienst(); } crewLaden(); klStart(); if (view === 'crew') vCrew(); } }
addEventListener('online', () => { if (C.sitz && !PREVIEW) crewLaden(); });
