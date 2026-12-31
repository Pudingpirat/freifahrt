'use strict';
/* Telefon: Anrufe zwischen zwei Freunden, Klingeln, Anrufliste. Das Gespräch selbst läuft über funk.js.
   Offene App: Die Klingel lauscht direkt. Geschlossene App: Die Datenbank (ab v6) weckt das Handy über Apple oder Google. */
const paar = (a, b) => 'paar:' + [a, b].sort().join(':'), HOERER = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M6 3h3l2 5-2.500 1.500a12 12 0 006 6L16 13l5 2v3a3 3 0 01-3 3A15 15 0 013 6a3 3 0 013-3z"/></svg>';
const Kl = {ws: null, soll: '', uhr: 0, neu: 0, warte: 2000, von: null, ruf: null, weg: 0, ton: null, g: '', an: false, nein: {}};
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
const klSag = (id, t) => Kl.ws?.schick?.('realtime:' + paar(C.sitz.id, id), 'broadcast', {type: 'broadcast', event: 'k', payload: {t, von: C.sitz.id}}), rufId = a => typeof a === 'string' && /^[0-9a-f-]{36}$/.test(a) ? a : null;
function klingelt(p) {
  if (p.t === 'komme') return toast(`${C.leute[p.von]?.name || 'Ein Freund'} navigiert zu dir.`); const wir = F?.paar === p.von;
  if (p.t === 'ab' && wir && !F.dran) { F.ruf = null; funkAus(); return toast(`${C.leute[p.von]?.name || 'Dein Freund'} kann gerade nicht.`); }
  if (p.t === 'auf' && Kl.von === p.von) { stille(); telLaden(); return toast(`Verpasster Anruf von ${C.leute[p.von]?.name || 'einem Freund'}.`); }
  if (p.t !== 'ruf' || wir || document.hidden && Kl.an) return; // im Hintergrund klingelt die Mitteilung
  klingelZeig(p.von, rufId(p.a), 9000);
}
function klingelZeig(id, ruf, dauer) {
  if (Kl.nein.von === id && (ruf && Kl.nein.ruf ? Kl.nein.ruf === ruf : Date.now() - Kl.nein.t < 8000) || Kl.von && Kl.von !== id) return; clearTimeout(Kl.weg); Kl.weg = setTimeout(stille, dauer); Kl.ruf = ruf || Kl.ruf; if (Kl.von) return; Kl.von = id; mitteilungWeg();
  const d = $('#anruf'); d.innerHTML = `<p class="mute">Anruf von</p><i class="gross">${esc((C.leute[id]?.name || '?')[0].toUpperCase())}</i><h1>${name(id)}</h1>${F ? '<p>Annehmen beendet dein jetziges Gespräch.</p>' : ''}<div class="row"><button data-do="rufnein">${HOERER} Ablehnen</button><button class="go" data-do="rufja">${HOERER} Annehmen</button></div>`; if (!d.open) d.showModal(); d.oncancel = e => { e.preventDefault(); CREWDO.rufnein(); };
  if (NATIV?.klingelton) return NATIV.klingelton(true);
  try { const c = Kl.ton = new AudioContext(), g = c.createGain(); g.connect(c.destination); const kl = () => { navigator.vibrate?.([400, 200, 400]); for (const [t, f] of [[0, 660], [.22, 880], [.44, 660], [.66, 880]]) { const o = c.createOscillator(), h = c.createGain(); o.type = 'triangle'; o.frequency.value = f; h.gain.setValueAtTime(.0001, c.currentTime + t); h.gain.linearRampToValueAtTime(.7, c.currentTime + t + .02); h.gain.exponentialRampToValueAtTime(.001, c.currentTime + t + .2); o.connect(h).connect(g); o.start(c.currentTime + t); o.stop(c.currentTime + t + .22); } }; kl(); Kl.takt = setInterval(kl, 1800); } catch {}
}
function stille() { clearTimeout(Kl.weg); clearInterval(Kl.takt); Kl.ton?.close().catch(() => {}); Kl.ton = null; Kl.von = Kl.ruf = null; NATIV?.klingelton?.(false); navigator.vibrate?.(0); const d = $('#anruf'); if (d?.open) d.close(); }
const mitteilungWeg = () => { if (NATIV) return NATIV.rufweg?.(); navigator.serviceWorker?.getRegistration?.().then(r => r?.getNotifications?.({tag: 'ruf'})).then(L1 => L1?.forEach(n => n.close())).catch(() => {}); };
/* Beim Öffnen der App: Ruft gerade jemand an? */
const klFrag = () => ruf('/rest/v1/rpc/klingel_wer', {body: {g: Kl.g}});
async function klingelNachsehen(sofort) {
  if (!Kl.g || !C.sitz) return; let r; try { r = await klFrag(); } catch { return; } if (!r?.id) return;
  if (r.stand !== 'ruft') { if (Kl.von === r.von) { stille(); toast(`Verpasster Anruf von ${r.name}.`); } mitteilungWeg(); return telLaden(); }
  if (F?.paar === r.von) return; C.leute[r.von] ??= {id: r.von, name: r.name}; if (sofort) return annehmen(r.von, r.id); klingelZeig(r.von, r.id, 12000); if (Kl.von === r.von) setTimeout(() => { if (Kl.von === r.von && !document.hidden) klingelNachsehen(); }, 3000);
}
async function annehmen(id, a) { stille(); mitteilungWeg(); if (sheet.open) sheet.close(); location.hash = 'karte'; await tu(null, async () => { await funkAn(null, id); if (F?.paar === id) { F.ruf = a; F.kam = true; if (a) fn('anruf_stand', {a, s: 'dran'}).catch(() => {}); telefonZeig(); } }); if (!F) NATIV?.rufende?.(); }
async function anrufen(id) {
  if (navigator.onLine === false) return toast('Zum Anrufen brauchst du Internet.');
  if (N) location.hash = 'karte'; await funkAn(null, id); const f = F; if (!f || f.paar !== id) return; let n = 0, wach = null; const wer = C.leute[id]?.name || 'Dein Freund'; freizeichen(f);
  try { f.ruf = (await fn('anruf_neu', {p: id})).id; } catch (e) { if (e.status !== 404 && !(e instanceof Netz0)) { if (F === f) funkAus(); return toast(e.message); } }
  if (F !== f) { if (f.ruf) rufSchluss(f); return; }
  const ruft = async () => {
    if (F !== f || f.dran) return clearInterval(f.klingel); if (n++ > 15) { clearInterval(f.klingel); funkAus(); return toast(`${wer} geht nicht ran.${wach ? '' : ` Klingeln bei geschlossener App ist bei ${wer} noch nicht eingeschaltet.`}`); }
    f.ws?.schick?.('broadcast', {type: 'broadcast', event: 'k', payload: {t: 'ruf', von: C.sitz.id, a: f.ruf}}); if (!f.ruf) return;
    try { const r = await fn('anruf_puls', {a: f.ruf}); if (r.wach != null) wach = r.wach; if (F === f && !f.dran && r.stand === 'ab') { f.ruf = null; funkAus(); toast(`${wer} kann gerade nicht.`); } } catch {}
  };
  f.klingel = setInterval(ruft, 3000); ruft();
}
/* Beim Auflegen den Stand für die Anrufliste melden */
async function rufSchluss(f) { const a = f.ruf; if (!a || !C.sitz) return; f.ruf = null; try { await fn('anruf_stand', {a, s: f.dran || f.kam ? 'ende' : 'auf'}); if (!f.dran && !f.kam) await fn('anruf_puls', {a}); } catch {} telLaden(); }
function freizeichen(f) { let c; try { c = new AudioContext(); } catch { return; } const t = () => { if (F !== f || f.dran) { clearInterval(u); return c.close().catch(() => {}); } const o = c.createOscillator(), g = c.createGain(); o.frequency.value = 425; g.gain.value = .08; o.connect(g).connect(c.destination); o.start(); o.stop(c.currentTime + 1); }, u = setInterval(t, 1000 * 4); t(); const w = setInterval(() => { if (F !== f || f.dran) { clearInterval(w); clearInterval(u); c.close().catch(() => {}); } }, 200); }

/* ---------- Gesprächsbildschirm ---------- */
const mmss = ms => { const s = Math.max(0, Math.floor(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
function telefonZeig() {
  const g = $('#gespraech'), f = F, an = !!f?.paar && !f.klein; g.hidden = !an; if (!f?.paar) { if (Kl.lief) { Kl.lief = false; NATIV?.rufende?.(); } return; } Kl.lief = true;
  if (Object.values(f.peers).some(p => p.pc.connectionState === 'connected')) f.seit ??= Date.now(); if (!an) return;
  if (g.dataset.id !== f.sid) { g.dataset.id = f.sid; g.innerHTML = `<div><i class="gross">${esc(raum(f)[0].toUpperCase())}</i><h1>${esc(raum(f))}</h1><p id="gst" role="status"></p></div><div class="tasten"><button data-do="funkstumm" id="gmu">${MIK}<span>Stumm</span></button><button data-do="telklein">${'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2zM9 4v14M15 6v14"/></svg>'}<span>Karte</span></button><button data-do="telmehr">${'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 18V6l11-2v12M9 18a3 2.500 0 11-3-2.500A3 2.500 0 019 18zM20 16a3 2.500 0 11-3-2.500 3 2.500 0 013 2.500z"/></svg>'}<span>Musik</span></button></div><button data-do="funkaus" id="gaus" aria-label="Auflegen">${HOERER}</button>`; }
  $('#gst').textContent = telStatus(f); $('#gmu').setAttribute('aria-pressed', !!f.stumm); $('#gmu').hidden = f.taste;
}
const telStatus = f => Object.values(f.peers).some(p => p.pc.connectionState === 'connected') ? mmss(Date.now() - f.seit) : f.seit ? 'Verbindung schwach …' : !f.da || f.dran || f.kam ? 'Verbinde …' : 'Klingelt …';
setInterval(() => { if (F?.paar && !document.hidden) { telefonZeig(); const s = $('#fw small'); if (s && F.seit) s.textContent = telStatus(F); } }, 1000);

/* ---------- Klingeln bei geschlossener App ---------- */
const alsZahlen = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt()), hex32 = () => [...crypto.getRandomValues(new Uint8Array(16))].map(x => x.toString(16).padStart(2, '0')).join('');
const klGeht = () => PREVIEW ? 'demo' : NATIV ? NATIV.klingelan ? '' : 'apk' : !('PushManager' in self) || !('serviceWorker' in navigator) ? 'home' : Notification.permission === 'denied' ? 'nein' : '';
let nativWart = null; function nativKlingel(ep, fehler) { const w = nativWart; nativWart = null; w?.(ep, fehler); }
async function klAdresse(vapid, g) {
  if (NATIV) return new Promise((ok, no) => { const u = setTimeout(() => { nativWart = null; no(Error('Google antwortet nicht. Dafür müssen die Google-Play-Dienste auf dem Handy sein.')); }, 25000); nativWart = (ep, f) => { clearTimeout(u); ep ? ok(ep) : no(Error(f || 'Das hat nicht geklappt.')); }; NATIV.klingelan(vapid, g, SERVER, SCHLUESSEL); });
  const m = (await navigator.serviceWorker.ready).pushManager, k = alsZahlen(vapid); let s = await m.getSubscription(); if (s && s.options.applicationServerKey && String(new Uint8Array(s.options.applicationServerKey)) !== String(k)) { await s.unsubscribe(); s = null; }
  return (s || await m.subscribe({userVisibleOnly: true, applicationServerKey: k})).endpoint;
}
async function klEin(still) {
  if (!still && !NATIV && await Notification.requestPermission() !== 'granted') throw Error('Ohne Mitteilungen kann es nicht klingeln. Erlaube sie in den Einstellungen vom Handy.');
  let v; try { v = await fn('klingel_schluessel'); } catch (e) { throw e.status === 404 ? Error(DBALT) : e; }
  const g = Kl.g || hex32(), e = await klAdresse(v, g); await fn('geraet_an', {g, e}); Kl.g = g; Kl.an = true; await kv('klingel', {g, url: SERVER, key: SCHLUESSEL, wer: C.sitz.id}); if (!still && NATIV?.vollbild && !NATIV.vollbild(false)) toast('Damit der Anruf auf dem gesperrten Bildschirm erscheint, fehlt noch eine Erlaubnis.', 'Erlauben', () => NATIV.vollbild(true));
}
function klVergiss() { const g = Kl.g; Kl.g = ''; Kl.an = false; kv('klingel', null); NATIV?.klingelaus?.(); if (g) ruf('/rest/v1/rpc/geraet_aus', {body: {g}}).catch(() => {}); }
/* Nach dem Start: Anmeldung beim Weckdienst auffrischen und nach einem laufenden Anruf sehen */
async function klStart() {
  if (PREVIEW || !C.sitz) return; const k = await tx('kv', 'readonly', s => s.get('klingel')).catch(() => null), q = new URLSearchParams(location.search).get('ruf'); if (q) history.replaceState(null, '', location.pathname + location.hash);
  if (k?.g && k.wer === C.sitz.id) { Kl.g = k.g; Kl.an = true; } const n = nativRuf(); if (!n) await klingelNachsehen(q === 'ja'); telLaden(); if (Kl.g && (NATIV || Notification.permission === 'granted')) klEin(true).catch(() => {});
}
/* In der Android-App angenommen */
function nativRuf() { if (!C.sitz) return false; let r; try { r = JSON.parse(NATIV?.ruf?.() || 'null'); } catch {} if (!r?.von) return false; C.leute[r.von] ??= {id: r.von, name: r.name}; annehmen(r.von, rufId(r.id)); return true; }
document.addEventListener('visibilitychange', () => { if (!document.hidden && !PREVIEW) klingelNachsehen(); });
navigator.serviceWorker?.addEventListener?.('message', e => { if (e.data?.klingel && (e.data.klingel === 'ja' || !document.hidden)) klingelNachsehen(e.data.klingel === 'ja'); });

/* ---------- Anrufliste ---------- */
async function telLaden() { if (PREVIEW || !C.sitz) return; const war = C; try { const A1 = await db('anrufe?select=*&order=t.desc&limit=40'); if (C !== war) return; C.anrufe = A1; C.telalt = false; } catch (e) { if (C === war && e.status === 404) C.telalt = true; } crewZahl(); if (view === 'crew' && ['telefon', 'freunde'].includes(ctab) && !$('#v-crew form:focus-within')) vCrew(); }
const verpasst = () => C.sitz ? (C.anrufe || []).filter(a => a.an === C.sitz.id && (a.stand === 'auf' || a.stand === 'ruft' && Date.now() - new Date(a.puls) > 30000) && +new Date(a.t) > (S.telGes || 0)).length : 0;
function klBlock() {
  const w = klGeht(); if (C.telalt) return `<div class="kasten"><b>Klingeln bei geschlossener App</b><p>${DBALT}</p></div>`;
  if (Kl.an) return `<details id="k-kling"><summary>Klingeln ist an</summary><p>Dein Handy klingelt auch, wenn Freifahrt zu ist.</p><div class="row"><button data-do="kltest">Testanruf</button><button class="txt" data-do="klaus">Ausschalten</button></div></details>`;
  return `<div class="kasten"><b>Dein Handy klingelt nur, wenn die App offen ist</b><p>${{home: /iPhone|iPad/.test(navigator.userAgent) ? 'Öffne Freifahrt über das Symbol auf deinem Home-Bildschirm, dann kannst du es hier einschalten. Dein iPhone braucht iOS 16.4 oder neuer.' : 'Dieser Browser kann keine Anrufe empfangen, wenn die App zu ist.', nein: 'Mitteilungen sind gesperrt. Erlaube sie in den Einstellungen vom Handy für Freifahrt.', apk: 'Dafür brauchst du die neue App-Datei (ab v20). Installiere sie einfach über die alte, deine Daten bleiben.'}[w] || 'Schalte es ein, dann klingelt es immer.'}</p>${!w || w === 'demo' ? '<button class="go" data-do="klan">Klingeln einschalten</button>' : ''}</div>`;
}
function telListe() {
  const ich = C.sitz.id, L1 = C.anrufe || [], alt = S.telGes || 0; if (L1.length && +new Date(L1[0].t) > alt) { S.telGes = Date.now(); if (!PREVIEW) save(); setTimeout(crewZahl); }
  return klBlock() + (L1.map(a => { const raus1 = a.von === ich, id = raus1 ? a.an : a.von, lang = a.dran && a.bis ? new Date(a.bis) - new Date(a.dran) : 0, da = a.stand === 'dran' || a.stand === 'ende', weg = !raus1 && !da && a.stand !== 'ab';
    return `<div class="mensch"><button class="wer" data-do="freund" data-id="${esc(id)}"><i>${esc((C.leute[id]?.name || '?')[0].toUpperCase())}</i><span><b${weg ? ' style="color:var(--redt)"' : ''}>${name(id)}</b><small class="ruhig">${raus1 ? da ? 'Angerufen' : 'Nicht erreicht' : da ? 'Angenommen' : weg ? 'Verpasst' : 'Abgelehnt'}${lang > 0 ? ', ' + mmss(lang) + ' min' : ''}, ${wannText(+new Date(a.t))}</small></span></button>${C.freunde.some(f => f.ok && freundVon(f) === id) ? `<button data-do="anrufen" data-id="${esc(id)}" aria-label="${name(id)} anrufen">${HOERER}</button>` : ''}</div>`; }).join('') || '<p style="margin-top:14px">Noch keine Anrufe. Tippe im Reiter „Freunde“ auf den Hörer.</p>');
}
Object.assign(CREWDO, {
  anrufen: (d, b) => { if (PREVIEW) return funkDemo(null, d.id); if (F?.paar === d.id) { F.klein = false; return telefonZeig(); } if (sheet.open) sheet.close(); tu(b, () => anrufen(d.id)); },
  rufja: () => { const id = Kl.von, a = Kl.ruf; if (id) annehmen(id, a); },
  rufnein: () => { const id = Kl.von, a = Kl.ruf; if (id) { klSag(id, 'ab'); Kl.nein = {von: id, ruf: a, t: Date.now()}; if (a) fn('anruf_stand', {a, s: 'ab'}).then(telLaden).catch(() => {}); } stille(); mitteilungWeg(); },
  telklein: () => { F.klein = true; location.hash = 'karte'; telefonZeig(); }, telmehr: () => { F.klein = true; telefonZeig(); funkBlatt(); }, telauf: () => { F.klein = false; telefonZeig(); },
  klan: (d, b) => tu(b, async () => { await klEin(); vCrew(); toast('Klingeln ist an. Probier den Testanruf.'); }), klaus: (d, b) => { if (!sicher(b, 'Wirklich ausschalten?')) return; klVergiss(); if (!NATIV) navigator.serviceWorker.ready.then(r => r.pushManager.getSubscription()).then(s => s?.unsubscribe()).catch(() => {}); vCrew(); toast('Klingeln ist aus.'); },
  kltest: (d, b) => tu(b, async () => { toast('Sperr jetzt dein Handy, es klingelt in ein paar Sekunden.'); await fn('klingel_test', {g: Kl.g, los: false}); const s = await fn('klingel_test', {g: Kl.g, los: true}); if (!(s >= 200 && s < 300)) throw Error(s === 404 || s === 410 ? 'Dieses Handy ist nicht mehr angemeldet. Schalte das Klingeln aus und wieder ein.' : `Der Mitteilungsdienst hat nicht angenommen (${s}).`); })
});
