'use strict';
/* Automatische Sicherung im eigenen Konto. Alles wird auf dem Handy verschlüsselt (AES-GCM, Schlüssel aus dem Sicherungs-Passwort),
   der Server sieht nur unlesbare Daten. Ohne das Passwort kann niemand sie öffnen, auch nicht der Server. */
let Si = null, siLaeuft = false, siT = 0;
const siMerk = () => kv('sich', Si), b64 = a => { let s = ''; for (let i = 0; i < a.length; i += 32768) s += String.fromCharCode(...a.subarray(i, i + 32768)); return btoa(s); }, un64 = s => Uint8Array.from(atob(s), c => c.charCodeAt());
const strom = async (a, S1) => new Uint8Array(await new Response(new Blob([a]).stream().pipeThrough(new S1('gzip'))).arrayBuffer());
async function siSchluessel(pw, salz) { const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveKey']); return crypto.subtle.deriveKey({name: 'PBKDF2', hash: 'SHA-256', salt: salz, iterations: 310000}, k, {name: 'AES-GCM', length: 256}, false, ['encrypt', 'decrypt']); }
async function zu(key, o, id) { let a = new TextEncoder().encode(JSON.stringify(o)), art = 0; if (self.CompressionStream) { a = await strom(a, CompressionStream); art = 1; } const iv = crypto.getRandomValues(new Uint8Array(12)), c = new Uint8Array(await crypto.subtle.encrypt({name: 'AES-GCM', iv, additionalData: new TextEncoder().encode(id)}, key, a)), r = new Uint8Array(13 + c.length); r[0] = art; r.set(iv, 1); r.set(c, 13); return b64(r); }
async function auf(key, s, id) { const r = un64(s); let a = new Uint8Array(await crypto.subtle.decrypt({name: 'AES-GCM', iv: r.subarray(1, 13), additionalData: new TextEncoder().encode(id)}, key, r.subarray(13))); if (r[0]) a = await strom(a, DecompressionStream); return JSON.parse(new TextDecoder().decode(a)); }
/* Fahrten kleiner machen: nur Unterschiede zum Punkt davor */
const klein = a => { let l = [0, 0, 0, 0]; return {id: a.id, kind: a.kind, title: a.title, note: a.note, car: a.car, d: a.pts.map(p => { const q = [Math.round(p[0] * 1e6), Math.round(p[1] * 1e6), p[2], p[3]], o = [q[0] - l[0], q[1] - l[1], q[2] == null ? null : q[2] - (l[2] || 0), q[3] - l[3], ...(p[4] ? [1] : [])]; l = [q[0], q[1], q[2] ?? l[2], q[3]]; return o; })}; };
const gross1 = ({d, ...a}) => { let l = [0, 0, 0, 0]; return {...a, pts: d.map(o => { l = [l[0] + o[0], l[1] + o[1], o[2] == null ? l[2] : (l[2] || 0) + o[2], l[3] + o[3]]; return [l[0] / 1e6, l[1] / 1e6, o[2] == null ? null : l[2], l[3], ...(o[4] ? [1] : [])]; })}; };
const siSet = () => { const {cars, segs, fav, ziel, bahnen} = S; return {cars, segs, fav, ziel, bahnen: bahnen || []}; }, quer = s => { let h = 5381; for (let i = 0; i < s.length; i++) h = (h * 33 ^ s.charCodeAt(i)) >>> 0; return s.length + '.' + h; }, siMarke = a => quer([a.kind, a.title, a.note, a.car, a.pts.length, a.pts[0][3]].join('|'));
const siHoch = (id, daten) => db('sicherung?on_conflict=wer,id', {body: {wer: C.sitz.id, id, daten, stand: new Date().toISOString()}, headers: {Prefer: 'resolution=merge-duplicates,return=minimal'}});
/* Nur was neu oder geändert ist, geht hoch. Gelöscht wird nur, was du selbst gelöscht hast. */
async function sichere() {
  if (PREVIEW || siLaeuft || !Si?.key || !C.sitz || Si.wer !== C.sitz.id || !navigator.onLine) return; siLaeuft = true; const war = Si;
  try {
    for (const id of [...Si.weg]) { if (!acts.some(a => a.id === id)) await db('sicherung?wer=eq.' + C.sitz.id + '&id=eq.' + encodeURIComponent('f:' + id), {method: 'DELETE'}); delete Si.hoch[id]; Si.weg = Si.weg.filter(x => x !== id); }
    const L1 = acts.filter(a => Si.hoch[a.id] !== siMarke(a)); let i = 0; for (const a of L1) { if (Si !== war) return; await siHoch('f:' + a.id, await zu(Si.key, klein(a), 'f:' + a.id)); Si.hoch[a.id] = siMarke(a); if (++i % 10 === 0) { siMerk(); siText(`${i} von ${L1.length} Fahrten gesichert`); } }
    const s = siSet(), m = quer(JSON.stringify(s)); if (Si.set !== m) { await siHoch('set', await zu(Si.key, s, 'set')); Si.set = m; } Si.t = Date.now(); Si.err = '';
  } catch (e) { Si.err = e.status === 404 ? DBALT : e.message; } finally { siLaeuft = false; siMerk(); siText(); }
}
/* Kurz nach der letzten Änderung sichern */
const siBald = (ms = 20000) => { clearTimeout(siT); siT = setTimeout(sichere, ms); };
const siStatus = () => Si.err ? 'Zuletzt nicht geklappt: ' + Si.err : Si.t ? `Zuletzt gesichert: ${kurz(Si.t)}, ${uhr(Si.t)} Uhr` : 'Wird gerade eingerichtet …', siText = t => { const e = $('#sit'); if (e) e.textContent = t || siStatus(); };
const siBlock = () => PREVIEW ? '<p>In der echten App sichert Freifahrt deine Fahrten verschlüsselt in deinem Konto.</p>' : !C.sitz ? '<p>Mit einem Konto im Reiter „Crew“ sichert Freifahrt deine Fahrten von allein. Geht das Handy verloren, ist nichts weg.</p>' : Si?.key && Si.wer === C.sitz.id ? `<p><b>Ist an.</b> <span id="sit" role="status">${esc(siStatus())}</span></p><div class="row"><button data-do="sijetzt">Jetzt sichern</button><button data-do="siholen">Aus der Sicherung holen</button><button class="txt" data-do="siaus">Ausschalten</button></div>` : `<p>Sichert Fahrten, Garage und Lieblingsorte verschlüsselt in deinem Konto. Nach jeder Fahrt, ganz von allein.</p><div><button class="go" data-do="sian">Einrichten</button></div>`;
async function siKopf() { const r = await db('sicherung?select=daten&id=eq.kopf&wer=eq.' + C.sitz.id); return r[0] ? JSON.parse(r[0].daten) : null; }
async function siForm() { const k = await siKopf().catch(e => { throw e.status === 404 ? Error(DBALT) : e; });
  open(k ? `${head('Sicherung gefunden')}<p>In deinem Konto liegt schon eine Sicherung. Gib dein Sicherungs-Passwort ein, dann hole ich alles auf dieses Handy.</p><form id="sif" style="display:grid;gap:14px"><label>Sicherungs-Passwort<input id="si-pw" type="password" required autocomplete="off"></label><div class="row"><button class="go">Öffnen</button><button type="button" class="txt" data-do="sineu">Passwort vergessen</button></div></form>` : `${head('Automatische Sicherung')}<p>Denk dir ein Sicherungs-Passwort aus. Damit wird alles auf dem Handy verschlüsselt, bevor es hochgeht.</p><form id="sif" data-neu="1" style="display:grid;gap:14px"><label>Sicherungs-Passwort<input id="si-pw" type="password" required minlength="8" autocomplete="new-password"></label><label>Nochmal<input id="si-pw2" type="password" required minlength="8" autocomplete="new-password"></label><div><button class="go">Sicherung einschalten</button></div></form><p><b>Schreib es dir auf.</b> Ohne dieses Passwort kann niemand die Sicherung öffnen, auch ich nicht.</p>`); }
CREWFORM.sif = async w => {
  const pw = $('#si-pw').value, neu = !!$('#sif').dataset.neu; let k = await siKopf(), key;
  if (neu) { if (pw !== $('#si-pw2').value) throw Error('Die beiden Passwörter sind verschieden.'); if (k) throw Error('Es gibt schon eine Sicherung. Öffne die Einstellungen neu.'); const s = crypto.getRandomValues(new Uint8Array(16)); key = await siSchluessel(pw, s); await siHoch('kopf', JSON.stringify({v: 1, salz: b64(s), probe: await zu(key, 'freifahrt', 'probe')})); }
  else { if (!k) throw Error('Die Sicherung ist nicht mehr da.'); key = await siSchluessel(pw, un64(k.salz)); try { await auf(key, k.probe, 'probe'); } catch { throw Error('Das Passwort stimmt nicht.'); } }
  Si = {key, wer: C.sitz.id, hoch: {}, weg: [], set: '', t: 0, err: ''}; await siMerk(); if (neu) { einst(); toast('Sicherung ist an.'); await sichere(); } else await siHolen();
};
async function siHolen() {
  open(`${head('Sicherung')}<p id="sih" role="status">Hole deine Fahrten …</p><div class="bar"><i id="sib" style="width:2%"></i></div>`);
  const L1 = (await db('sicherung?select=id&wer=eq.' + C.sitz.id + '&limit=10000')).map(x => x.id).filter(x => x !== 'kopf'), da = new Set(acts.map(a => 'f:' + a.id)), J = L1.filter(id => !da.has(id)); let n = 0, bad = 0, set = null; const A = [];
  for (let i = 0; i < J.length; i += 20) { const R1 = await db('sicherung?select=id,daten&wer=eq.' + C.sitz.id + '&id=in.(' + J.slice(i, i + 20).map(x => encodeURIComponent(`"${x}"`)).join() + ')'); for (const r of R1) try { const o = await auf(Si.key, r.daten, r.id); r.id === 'set' ? set = o : A.push(gross1(o)); } catch { bad++; } const b = $('#sib'); if (b) b.style.width = Math.min(100, (i + 20) / J.length * 100) + '%'; }
  n = await einspielen({set, acts: A}); for (const a of A) { const b = acts.find(x => x.id === a.id); if (b) Si.hoch[b.id] = siMarke(b); } siMerk(); if ($('#sih')) sheet.close(); toast(`${n} ${n === 1 ? 'Fahrt' : 'Fahrten'} geholt.${bad ? ` ${bad} Teile waren nicht lesbar.` : ''}`); siBald(2000);
}
/* Neues Handy: nach dem Anmelden auf eine vorhandene Sicherung hinweisen */
async function siAngebot() { if (PREVIEW || !C.sitz || (Si?.key && Si.wer === C.sitz.id) || acts.length > 2 || S.siFrag === C.sitz.id) return; try { if (await siKopf()) { S.siFrag = C.sitz.id; save(); toast('In deinem Konto liegt eine Sicherung.', 'Zurückholen', () => tu(null, siForm)); } } catch {} }
Object.assign(CREWDO, {
  sian: (d, b) => tu(b, siForm), sijetzt: (d, b) => tu(b, async () => { siText('Sichere …'); await sichere(); if (Si.err) throw Error(Si.err); toast('Alles gesichert.'); }), siholen: (d, b) => tu(b, siHolen),
  siaus: (d, b) => { if (!sicher(b, 'Ausschalten und online löschen?')) return; tu(b, async () => { await db('sicherung?wer=eq.' + C.sitz.id, {method: 'DELETE'}); Si = null; siMerk(); einst(); toast('Sicherung ist aus und online gelöscht. Auf dem Handy bleibt alles.'); }); },
  sineu: (d, b) => { if (!sicher(b, 'Alte Sicherung löschen und neu anfangen?')) return; tu(b, async () => { await db('sicherung?wer=eq.' + C.sitz.id, {method: 'DELETE'}); await siForm(); }); }
});
async function siStart() { if (PREVIEW || leseFehler) return; Si = await tx('kv', 'readonly', s => s.get('sich')).catch(() => null) || null; siBald(8000); }
addEventListener('online', () => siBald(5000));
