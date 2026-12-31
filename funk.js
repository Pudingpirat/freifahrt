'use strict';
/* Funk: Sprache direkt von Handy zu Handy (WebRTC, verschlüsselt). Der Server vermittelt nur den Aufbau.
   Geräusche: Hochpass gegen Dröhnen, dann das neuronale Filter GTCRN, dann das Sprach-Tor. */
let F = null; const FUNKMAX = 8;
const funkText = () => !F ? '' : F.stumm ? 'Du bist stumm' : F.taste ? 'Halten zum Sprechen' : 'Freisprechen an';
const jamLink = s => { try { const u = new URL(String(s).trim()); return u.protocol === 'https:' && ['open.spotify.com', 'spotify.link', 'spotify.app.link'].includes(u.hostname) ? u.href : null; } catch { return null; } };

async function mikro(f) {
  if (!navigator.mediaDevices?.getUserMedia) throw Error('Dieser Browser kann kein Mikrofon benutzen.');
  try { f.roh = await navigator.mediaDevices.getUserMedia({audio: {echoCancellation: true, autoGainControl: true, noiseSuppression: false, channelCount: 1}}); }
  catch (e) { throw Error(e.name === 'NotAllowedError' ? 'Das Mikrofon ist nicht erlaubt. Bitte in den Einstellungen freigeben.' : 'Kein Mikrofon gefunden.'); }
  const c = f.ctx = new AudioContext({sampleRate: 48000}); await c.resume();
  const [w] = await Promise.all([fetch('vendor/gtcrn.wasm').then(r => { if (!r.ok) throw Error('Der Geräuschfilter fehlt.'); return r.arrayBuffer(); }), c.audioWorklet.addModule('vendor/gtcrn.js'), c.audioWorklet.addModule('funk-tor.js')]);
  const hoch = new BiquadFilterNode(c, {type: 'highpass', frequency: 110}), ki = new AudioWorkletNode(c, '@sapphi-red/web-noise-suppressor/gtcrn', {numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1], channelCount: 1, channelCountMode: 'explicit', processorOptions: {maxChannels: 1, wasmBinary: w}});
  f.tor = new AudioWorkletNode(c, 'funk-tor', {outputChannelCount: [1], channelCount: 1, channelCountMode: 'explicit'}); f.tor.port.onmessage = e => { f.sende = e.data.auf; f.pegel = e.data.pegel; };
  const ziel = c.createMediaStreamDestination(); c.createMediaStreamSource(f.roh).connect(hoch).connect(ki).connect(f.tor).connect(ziel); f.strom = ziel.stream;
  f.roh.getAudioTracks()[0].onended = () => { if (F === f) { toast('Das Mikrofon wurde beendet. Der Funk ist aus.'); funkAus(); } };
}
const raum = f => f.paar ? C.leute[f.paar]?.name || 'Anruf' : C.crews.find(c => c.id === f.crew)?.name || 'Funk';
async function funkAn(crew, mit = null) {
  if (F) await funkAus(); stille();
  const f = F = {crew, paar: mit, klein: !!N, sid: uid(), peers: {}, taste: !!S.funktaste, stumm: false, da: false, musik: null, warte: 1000}; funkZeig();
  try { await mikro(f); if (F !== f) return funkZu(f); f.tor.port.postMessage({auto: !f.taste}); await verbinde(f); }
  catch (e) { funkZu(f); if (F === f) { F = null; funkZeig(); throw e; } return; }
  f.uhr = setInterval(() => funkTakt(f), 5000); f.bild = setInterval(funkPegel, 250); wake(); dienst();
}
function funkZu(f) { f.zu = true; clearInterval(f.uhr); clearInterval(f.bild); clearTimeout(f.neu); for (const id in f.peers) weg(f, id); f.roh?.getTracks().forEach(t => { t.onended = null; t.stop(); }); f.ctx?.close().catch(() => {}); if (f.ws) { f.ws.onclose = null; f.ws.close(); } }
async function funkAus() { const f = F; if (!f) return; clearInterval(f.klingel); if (!PREVIEW) { if (f.paar && !f.dran && f.klingel) f.ws?.schick?.('broadcast', {type: 'broadcast', event: 'k', payload: {t: 'auf', von: C.sitz?.id}}); funkSag(f, {t: 'weg'}); funkZu(f); if (f.paar) rufSchluss(f); } F = null; ducken(false); if (Ra.an?.von) radioAus(); Ra.weg = null; radioZeig(); dienst(); if (!R && !N) { lock?.release?.(); lock = null; } funkZeig(); if (sheet.open && $('#funkblatt')) funkBlatt(); }

/* ---------- Vermittlung über Supabase Realtime (Phoenix-Protokoll), nur für Crewmitglieder ---------- */
async function verbinde(f) {
  const tok = await token(); if (f.zu) return; f.tok = tok; const thema = 'realtime:' + (f.paar ? paar(C.sitz.id, f.paar) : 'funk:' + f.crew);
  await new Promise((ok, no) => {
    const ws = f.ws = new WebSocket(SERVER.replace(/^http/, 'ws') + '/realtime/v1/websocket?vsn=1.0.0&apikey=' + SCHLUESSEL); let nr = 1, drin = false; const uhr = setTimeout(() => { no(new Netz0('Der Funk-Server antwortet nicht.')); ws.close(); }, 12000);
    ws.schick = (event, payload, topic = thema) => { if (ws.readyState === 1) ws.send(JSON.stringify({topic, event, payload, ref: String(++nr), join_ref: '1'})); };
    ws.onopen = () => ws.send(JSON.stringify({topic: thema, event: 'phx_join', payload: {config: {broadcast: {self: false, ack: false}, presence: {key: ''}, private: true}, access_token: tok}, ref: '1', join_ref: '1'}));
    ws.onmessage = e => {
      let m; try { m = JSON.parse(e.data); } catch { return; } if (m.topic !== thema) return;
      if (m.event === 'phx_reply' && m.ref === '1') { clearTimeout(uhr); if (m.payload.status === 'ok') { drin = f.da = true; f.warte = 1000; ok(); funkSag(f, {t: 'da', musik: f.eigen, radio: meinRadio()}); funkZeig(); } else { f.zu || (f.verboten = true); no(Error(f.paar ? 'Anrufe gehen nur unter Freunden, oder sie sind auf dem Server noch nicht eingerichtet.' : 'Du darfst nicht in diesen Funkkanal, oder der Funk ist auf dem Server noch nicht eingerichtet.')); ws.close(); } }
      else if (m.event === 'broadcast' && m.payload?.event === 'f') funkHoer(f, m.payload.payload || {});
      else if (m.event === 'phx_error' || m.event === 'phx_close') ws.close();
    };
    ws.onclose = () => { clearTimeout(uhr); no(new Netz0('Der Funk-Server ist nicht erreichbar.')); if (!drin || f.zu) return; f.da = false; funkZeig(); wieder(f); };
  });
}
/* Bei Funkloch immer wieder versuchen, bestehende Gespräche laufen solange direkt weiter */
function wieder(f) { clearTimeout(f.neu); f.neu = setTimeout(() => { if (!f.zu) verbinde(f).catch(e => { if (f.zu) return; if (e instanceof Netz0) return wieder(f); toast(e.message); funkAus(); }); }, f.warte); f.warte = Math.min(15000, f.warte * 2); }
const funkSag = (f, m) => f.ws?.schick?.('broadcast', {type: 'broadcast', event: 'f', payload: {...m, von: C.sitz?.id, sid: f.sid}});
async function funkTakt(f) {
  f.takt = (f.takt || 0) + 1; if (f.takt % 5 === 0) f.ws?.schick?.('heartbeat', {}, 'phoenix'); if (f.takt % 3 === 0) funkSag(f, {t: 'da', still: 1, musik: f.eigen, radio: meinRadio()});
  try { const t = await token(); if (t !== f.tok) { f.tok = t; f.ws?.schick?.('access_token', {access_token: t}); } } catch {}
  for (const id in f.peers) { const p = f.peers[id], z = p.pc.connectionState; if (z !== 'connected' && Date.now() - p.zuletzt > 50000) { weg(f, id); if (f.paar) { toast('Die Verbindung ist abgebrochen.'); return funkAus(); } } else if (z === 'failed' && C.sitz && C.sitz.id < id) biete(f, id, true); }
  if (f.ctx?.state === 'suspended' || f.ctx?.state === 'interrupted') f.ctx.resume().catch(() => {});
}

/* ---------- Direkte Verbindungen ---------- */
function weg(f, id) { const p = f.peers[id]; if (!p) return; p.pc.onconnectionstatechange = p.pc.onicecandidate = null; p.pc.close(); p.ton.srcObject = null; delete f.peers[id]; if (f.musik?.von === id) f.musik = null; if (!f.zu) funkZeig(); }
function peer(f, id, sid) {
  let p = f.peers[id]; if (p && p.sid === sid) return p; if (p) weg(f, id); if (Object.keys(f.peers).length >= FUNKMAX - 1) return null;
  const pc = new RTCPeerConnection({iceServers: [{urls: 'stun:stun.cloudflare.com:3478'}]}), ton = new Audio(); ton.autoplay = true; p = f.peers[id] = {pc, ton, sid, zuletzt: Date.now(), eis: [], pegel: 0};
  f.strom.getTracks().forEach(t => pc.addTrack(t, f.strom));
  pc.ontrack = e => { ton.srcObject = e.streams[0] || new MediaStream([e.track]); ton.play().catch(() => {}); };
  pc.onicecandidate = e => { if (e.candidate) funkSag(f, {t: 'eis', an: id, zu: sid, c: e.candidate.toJSON()}); };
  pc.onconnectionstatechange = () => { funkZeig(); if (pc.connectionState === 'connected') for (const s of pc.getSenders()) { const q = s.getParameters(); if (q.encodings?.[0]) { q.encodings[0].maxBitrate = 32000; q.encodings[0].networkPriority = q.encodings[0].priority = 'high'; s.setParameters(q).catch(() => {}); } } };
  funkZeig(); return p;
}
const sparsam = s => s.replace(/useinbandfec=1/g, 'useinbandfec=1;usedtx=1');
async function biete(f, id, neu) { const p = f.peers[id]; if (!p || p.pc.signalingState !== 'stable') return; await p.pc.setLocalDescription(await p.pc.createOffer({iceRestart: !!neu})); funkSag(f, {t: 'angebot', an: id, zu: p.sid, sdp: sparsam(p.pc.localDescription.sdp)}); }
async function funkHoer(f, m) {
  const ich = C.sitz?.id, id = m.von; if (f.zu || !ich || typeof id !== 'string' || typeof m.sid !== 'string' || id === ich || (m.an && m.an !== ich) || (m.zu && m.zu !== f.sid) || (f.paar && id !== f.paar)) return;
  if (!C.leute[id] && !f.frag) { f.frag = 1; crewLaden().then(funkZeig); setTimeout(() => { f.frag = 0; }, 20000); }
  try {
    if (m.t === 'weg') { if (f.peers[id]?.sid === m.sid) { weg(f, id); if (f.paar) { toast('Anruf beendet.'); funkAus(); } } return; }
    if (f.paar) f.dran = true;
    const alt = f.peers[id]?.sid === m.sid, p = peer(f, id, m.sid); if (!p) { if (!f.voll) { f.voll = 1; toast(`Der Funk ist voll, mehr als ${FUNKMAX} gehen nicht.`); } return; } p.zuletzt = Date.now();
    if (m.t === 'da') { if (!alt) { if (!m.an) funkSag(f, {t: 'da', an: id, musik: f.eigen, radio: meinRadio()}); if (ich < id) await biete(f, id); } radioHoer(id, m.radio, false); const l = jamLink(m.musik); if (l && f.musik?.url !== l && !f.eigen) musikDa(f, id, l); }
    if (m.t === 'radio') radioHoer(id, m.radio, true);
    if (m.t === 'musik') { const l = jamLink(m.url); if (l) { f.eigen = null; musikDa(f, id, l); } else if (f.musik?.von === id) { f.musik = null; funkZeig(); } }
    if (m.t === 'angebot') { await p.pc.setRemoteDescription({type: 'offer', sdp: m.sdp}); await p.pc.setLocalDescription(await p.pc.createAnswer()); funkSag(f, {t: 'antwort', an: id, zu: m.sid, sdp: sparsam(p.pc.localDescription.sdp)}); }
    if (m.t === 'antwort' && p.pc.signalingState === 'have-local-offer') await p.pc.setRemoteDescription({type: 'answer', sdp: m.sdp});
    if (m.t === 'eis') p.eis.push(m.c);
    if (p.pc.remoteDescription) for (const c of p.eis.splice(0)) await p.pc.addIceCandidate(c).catch(() => {});
  } catch (e) { console.warn('Funk', e); }
}
function musikDa(f, id, url) { f.musik = {von: id, url}; toast(`${C.leute[id]?.name || 'Jemand'} lädt dich zum Spotify Jam ein.`, 'Mithören', () => window.open(url, '_blank', 'noopener')); funkZeig(); }

/* ---------- Anzeige ---------- */
const MIK = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.500 11.500a6.500 6.500 0 0013 0M12 18v3"/></svg>', MIKAUS = MIK.replace('</svg>', '<path d="M4 4l16 16"/></svg>');
const redner = () => Object.entries(F?.peers || {}).filter(([, p]) => p.pegel > .02).map(([id]) => C.leute[id]?.name || 'Jemand');
function funkZeig() {
  const b = $('#funkbar'); $('#funkb').hidden = !!F; b.hidden = !F; document.body.classList.toggle('funkt', !!F);
  if (F) { if (b.dataset.art !== F.taste + '|' + F.paar) { b.dataset.art = F.taste + '|' + F.paar; b.innerHTML = `<button data-do="funk" id="fw"></button><button id="fm" ${F.taste ? '' : 'data-do="funkstumm"'}></button>${F.paar ? `<button id="fx" data-do="funkaus" aria-label="Auflegen">${HOERER}</button>` : ''}`; } const n = Object.values(F.peers).filter(p => p.pc.connectionState === 'connected').length;
    $('#fw').innerHTML = `<b id="fwer"></b><small>${!F.da ? 'Verbinde …' : F.paar ? n ? 'Im Gespräch' : F.dran ? 'Verbinde …' : 'Klingelt …' : n ? `${n + 1} im Funk` : 'Noch allein im Funk'}</small>`; $('#fm').innerHTML = `${F.stumm ? MIKAUS : MIK}<span>${F.taste ? 'Halten' : F.stumm ? 'Stumm' : 'An'}</span>`; $('#fm').setAttribute('aria-label', funkText()); $('#fm').classList.toggle('aus', F.stumm); }
  telefonZeig(); funkPegel(); if (F && sheet.open && $('#fleute')) funkLeute();
}
function funkPegel() {
  if (!F || document.hidden) return; for (const p of Object.values(F.peers)) if (p.pc.getReceivers && !PREVIEW) p.pegel = Math.max(0, ...p.pc.getReceivers().flatMap(r => r.getSynchronizationSources?.() || []).filter(s => performance.timeOrigin + performance.now() - s.timestamp < 1000 || performance.now() - s.timestamp < 1000).map(s => s.audioLevel || 0));
  const r = redner(), e = $('#fwer'); if (e) e.textContent = r.length ? r.join(', ') + (r.length > 1 ? ' sprechen' : ' spricht') : raum(F); ducken(!!r.length || !!F.sende); $('#fm')?.classList.toggle('laut', !!F.sende);
  document.querySelectorAll('#funkblatt [data-wer]').forEach(x => x.classList.toggle('laut', x.dataset.wer === 'ich' ? !!F.sende : (F.peers[x.dataset.wer]?.pegel || 0) > .02));
}
function funkLeute() {
  const z = {connected: 'verbunden', failed: 'keine direkte Verbindung, versuche es weiter', disconnected: 'Verbindung schwach'};
  $('#fleute').innerHTML = `<div class="mensch" data-wer="ich"><i>${esc((C.ich?.name || 'D')[0].toUpperCase())}</i><span><b>Du</b><small>${funkText()}</small></span></div>` + Object.entries(F.peers).map(([id, p]) => `<div class="mensch" data-wer="${esc(id)}"><i>${esc((C.leute[id]?.name || '?')[0].toUpperCase())}</i><span><b>${name(id)}</b><small>${z[p.pc.connectionState] || 'verbinde …'}</small></span></div>`).join('');
  $('#fmusik').innerHTML = F.musik || F.eigen ? `<div class="row sp code"><span><span class="mute">Spotify Jam</span><b style="display:block">${F.eigen ? 'Von dir gestartet' : 'Von ' + name(F.musik.von)}</b></span>${F.eigen ? '<button data-do="musikaus">Beenden</button>' : link(F.musik.url, 'Mithören')}</div>` : '';
}
function funkBlatt() {
  if (!F) return open(`<div id="funkblatt" class="blatt">${head('Funk und Musik')}<p>Redet miteinander wie über Funk, mit starkem Filter gegen Wind und Motor. Am besten mit Headset.</p>${C.crews.length ? '' : '<p><b>Du bist noch in keiner Crew.</b> Gründe im Tab „Crew“ eine, dann könnt ihr hier zusammen reden.</p>'}${C.crews.map(c => `<button class="go" style="min-height:56px" data-do="funkan" data-id="${esc(c.id)}">${esc(c.name)}</button>`).join('')}<p class="mute">Gespräche laufen verschlüsselt direkt zwischen euren Handys und werden nicht gespeichert. Dafür sehen die Handys gegenseitig ihre Internetadresse. ${NATIV ? '' : 'Im Browser muss die App offen bleiben.'}</p><h2>Musik</h2><div class="row"><button data-do="radio">Radio</button>${link('https://open.spotify.com/', 'Spotify öffnen')}</div></div>`);
  open(`<div id="funkblatt" class="blatt">${head(esc(raum(F)))}<div class="seg" role="group" aria-label="Sprechen"><button data-do="funkart" data-k="auto" aria-pressed="${!F.taste}">Freisprechen</button><button data-do="funkart" data-k="taste" aria-pressed="${F.taste}">Taste halten</button></div><p class="mute">${F.taste ? 'Nur für Beifahrer oder Pausen: Beim Fahren darfst du das Handy nicht in die Hand nehmen.' : 'Das Mikrofon geht von allein auf, wenn du sprichst.'}</p><div id="fleute"></div>
  <h2>Musik für alle</h2><div id="fmusik"></div><div class="row"><button data-do="radio">Radio</button><button data-do="jamauf">Spotify Jam</button></div><details id="jamd"><summary>Spotify Jam starten</summary><ol class="schritte"><li>${link('https://open.spotify.com/', 'Spotify öffnen')}</li><li>Dort ein Lied starten, „Jam starten“ tippen und den Einladungslink kopieren.</li><li><button class="go" data-do="jamkopie">Kopierten Link teilen</button></li></ol><p>Alle anderen bekommen dann den Knopf „Mithören“. Falls es nicht klappt, füge den Link hier ein:</p><form id="jamf" class="row eing"><input id="jam" type="url" required autocomplete="off" placeholder="Spotify-Link" aria-label="Spotify-Link"><button class="go">Für alle</button></form><p class="mute">Zum Mithören aus der Ferne braucht jeder Spotify Premium.</p></details>
  <div><button data-do="funkaus">${F.paar ? 'Auflegen' : 'Funk verlassen'}</button></div></div>`); funkLeute();
}
Object.assign(CREWDO, {
  funk: () => { if (F?.paar) { F.klein = false; return telefonZeig(); } funkBlatt(); }, funkaus: () => funkAus().then(() => { if (sheet.open) sheet.close(); toast('Gespräch beendet.'); }),
  jamauf: () => { $('#jamd').open = true; $('#jamd').scrollIntoView({behavior: 'smooth'}); },
  jamkopie: (d, b) => tu(b, async () => { let t; try { t = await navigator.clipboard.readText(); } catch { throw Error('Füge den Link bitte unten im Feld ein.'); } jamTeilen(t); }),
  funkan: (d, b) => { if (PREVIEW) return funkDemo(d.id); tu(b, async () => { await funkAn(d.id); if ($('#funkblatt')) funkBlatt(); }); },
  funkstumm: () => { F.stumm = !F.stumm; F.tor?.port.postMessage({stumm: F.stumm}); funkZeig(); },
  funkart: d => { F.taste = S.funktaste = d.k === 'taste'; F.stumm = false; F.tor?.port.postMessage({auto: !F.taste, druck: false, stumm: false}); save(); funkZeig(); funkBlatt(); },
  musikaus: () => { F.eigen = null; funkSag(F, {t: 'musik', url: null}); funkZeig(); }
});
function funkDemo(crew, mit = null) { F = {crew, paar: mit, seit: Date.now() - 83000, sid: 'x', peers: {[mit || 'm']: {pc: {connectionState: 'connected'}, pegel: .1}, ...(mit ? {} : {j: {pc: {connectionState: 'connected'}, pegel: 0}})}, taste: false, stumm: false, da: true, dran: true, musik: {von: mit || 'm', url: 'https://open.spotify.com/'}}; funkZeig(); if (!mit) funkBlatt(); }
CREWFORM.jamf = async w => jamTeilen(w('jam'));
function jamTeilen(s) { const l = jamLink(s); if (!l) throw Error('Das ist kein Spotify-Link.'); F.eigen = l; F.musik = null; funkSag(F, {t: 'musik', url: l}); funkBlatt(); toast('Alle im Funk können jetzt mithören.'); }
/* Taste halten, auch bei weggerutschtem Finger sauber loslassen */
document.addEventListener('pointerdown', e => { const b = e.target.closest?.('#fm'); if (!b || !F?.taste) return; e.preventDefault(); b.setPointerCapture(e.pointerId); F.tor?.port.postMessage({druck: true}); const los = () => F?.tor?.port.postMessage({druck: false}); b.addEventListener('pointerup', los, {once: true}); b.addEventListener('pointercancel', los, {once: true}); b.addEventListener('lostpointercapture', los, {once: true}); });
document.addEventListener('contextmenu', e => { if (e.target.closest?.('#fm')) e.preventDefault(); });
addEventListener('pagehide', () => { if (F && !PREVIEW) funkSag(F, {t: 'weg'}); });
