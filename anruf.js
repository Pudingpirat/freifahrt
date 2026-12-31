'use strict';
/* Anrufe zwischen zwei Freunden. Die Klingel lauscht, solange die App offen ist. Das Gespräch selbst läuft über funk.js. */
const paar = (a, b) => 'paar:' + [a, b].sort().join(':'), HOERER = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M6 3h3l2 5-2.500 1.500a12 12 0 006 6L16 13l5 2v3a3 3 0 01-3 3A15 15 0 013 6a3 3 0 013-3z"/></svg>';
const Kl = {ws: null, soll: '', uhr: 0, neu: 0, warte: 2000, von: null, weg: 0, ton: null};
function klingelAus() { clearInterval(Kl.uhr); clearTimeout(Kl.neu); if (Kl.ws) { Kl.ws.onclose = null; Kl.ws.close(); } Kl.ws = null; Kl.soll = ''; stille(); }
/* Lauscht bei jedem bestätigten Freund auf „ruf“ (höchstens 60) */
async function klingelAn() {
  if (PREVIEW) return; const ich = C.sitz?.id, wer = ich ? C.freunde.filter(f => f.ok).map(freundVon).sort().slice(0, 60) : [], soll = wer.join(); if (soll === Kl.soll) return; klingelAus(); Kl.soll = soll; if (!soll) return;
  let tok; try { tok = await token(); } catch { if (Kl.soll === soll) { Kl.soll = ''; Kl.neu = setTimeout(klingelAn, 20000); } return; } if (Kl.soll !== soll || C.sitz?.id !== ich) return;
  const ws = Kl.ws = new WebSocket(SERVER.replace(/^http/, 'ws') + '/realtime/v1/websocket?vsn=1.0.0&apikey=' + SCHLUESSEL); let nr = 0; const T = wer.map(id => 'realtime:' + paar(ich, id));
  ws.schick = (topic, event, payload) => { if (ws.readyState === 1) ws.send(JSON.stringify({topic, event, payload, ref: String(++nr), join_ref: '1'})); };
  ws.onopen = () => { Kl.warte = 2000; T.forEach(t => ws.schick(t, 'phx_join', {config: {broadcast: {self: false, ack: false}, presence: {key: ''}, private: true}, access_token: tok})); };
  ws.onmessage = e => { let m; try { m = JSON.parse(e.data); } catch { return; } const p = m.payload?.payload; if (m.event === 'broadcast' && m.payload.event === 'k' && p && wer.includes(p.von) && m.topic === 'realtime:' + paar(ich, p.von)) klingelt(p); };
  ws.onclose = () => { if (Kl.ws !== ws) return; clearInterval(Kl.uhr); Kl.ws = null; Kl.soll = ''; Kl.neu = setTimeout(klingelAn, Kl.warte); Kl.warte = Math.min(60000, Kl.warte * 2); };
  Kl.uhr = setInterval(async () => { ws.schick('phoenix', 'heartbeat', {}); try { const n = await token(); if (n !== tok) { tok = n; T.forEach(t => ws.schick(t, 'access_token', {access_token: n})); } } catch {} }, 25000);
}
const klSag = (id, t) => Kl.ws?.schick?.('realtime:' + paar(C.sitz.id, id), 'broadcast', {type: 'broadcast', event: 'k', payload: {t, von: C.sitz.id}});
function klingelt(p) {
  if (p.t === 'komme') return toast(`${C.leute[p.von]?.name || 'Ein Freund'} navigiert zu dir.`); const wir = F?.paar === p.von;
  if (p.t === 'ab' && wir && !F.dran) { funkAus(); return toast(`${C.leute[p.von]?.name || 'Dein Freund'} kann gerade nicht.`); }
  if (p.t === 'auf' && Kl.von === p.von) { stille(); return toast(`Verpasster Anruf von ${C.leute[p.von]?.name || 'einem Freund'}.`); }
  if (p.t !== 'ruf' || wir || Kl.nein === p.von && Date.now() - Kl.neinT < 8000) return;
  if (Kl.von && Kl.von !== p.von) return; clearTimeout(Kl.weg); Kl.weg = setTimeout(stille, 9000); if (Kl.von) return; klingelZeig(p.von);
}
function klingelZeig(id) {
  Kl.von = id; const d = $('#anruf'); d.innerHTML = `<p class="mute">Anruf von</p><h1>${name(id)}</h1>${F ? '<p>Annehmen beendet dein jetziges Gespräch.</p>' : ''}<div class="row"><button data-do="rufnein">Ablehnen</button><button class="go" data-do="rufja">${HOERER} Annehmen</button></div>`; if (!d.open) d.showModal(); d.oncancel = e => { e.preventDefault(); CREWDO.rufnein(); };
  try { const c = Kl.ton = new AudioContext(), g = c.createGain(); g.connect(c.destination); const kl = () => { navigator.vibrate?.([400, 200, 400]); for (const [t, f] of [[0, 660], [.22, 880], [.44, 660]]) { const o = c.createOscillator(), h = c.createGain(); o.frequency.value = f; h.gain.setValueAtTime(.0001, c.currentTime + t); h.gain.linearRampToValueAtTime(.25, c.currentTime + t + .02); h.gain.exponentialRampToValueAtTime(.001, c.currentTime + t + .2); o.connect(h).connect(g); o.start(c.currentTime + t); o.stop(c.currentTime + t + .22); } }; kl(); Kl.takt = setInterval(kl, 1800); } catch {}
}
function stille() { clearTimeout(Kl.weg); clearInterval(Kl.takt); Kl.ton?.close().catch(() => {}); Kl.ton = null; Kl.von = null; navigator.vibrate?.(0); const d = $('#anruf'); if (d?.open) d.close(); }
async function anrufen(id) {
  await funkAn(null, id); const f = F; if (!f || f.paar !== id) return; let n = 0;
  const ruf = () => { if (F !== f || f.dran) return clearInterval(f.klingel); if (n++ > 13) { clearInterval(f.klingel); funkAus(); return toast(`${C.leute[id]?.name || 'Dein Freund'} geht nicht ran. Es klingelt nur, wenn die App dort offen ist.`); } f.ws?.schick?.('broadcast', {type: 'broadcast', event: 'k', payload: {t: 'ruf', von: C.sitz.id}}); };
  ruf(); f.klingel = setInterval(ruf, 3000);
}
Object.assign(CREWDO, {
  anrufen: (d, b) => { if (PREVIEW) return funkDemo(null, d.id); if (F?.paar === d.id) return funkBlatt(); if (sheet.open) sheet.close(); location.hash = 'karte'; tu(b, () => anrufen(d.id)); },
  rufja: () => { const id = Kl.von; stille(); if (sheet.open) sheet.close(); location.hash = 'karte'; if (id) tu(null, () => funkAn(null, id)); },
  rufnein: () => { const id = Kl.von; if (id) { klSag(id, 'ab'); Kl.nein = id; Kl.neinT = Date.now(); } stille(); }
});
