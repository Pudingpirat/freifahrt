'use strict';
/* QR-Codes für Freundschaft und Crew: zeigen, teilen, mit der Kamera scannen. Die Bilder der Kamera bleiben auf dem Handy. */
const QRSEITE = 'https://pudingpirat.github.io/freifahrt/', qrLink = (t, k) => `${QRSEITE}?${t}=${k}`, CODE1 = /^[A-HJKMNP-Z2-9]{8}$/;
const skript = u => new Promise((ok, no) => { const s = document.createElement('script'); s.src = u; s.onload = ok; s.onerror = () => { s.remove(); no(Error('Der Scanner lädt gerade nicht.')); }; document.head.append(s); });
/* Nur eigene Links und reine Codes gelten, alles andere wird nicht geöffnet */
function qrLies(t) { t = String(t).trim(); if (CODE1.test(t.toUpperCase())) return {t: '', k: t.toUpperCase()}; let u; try { u = new URL(t); } catch { return null; } if (u.origin + u.pathname.replace(/index\.html$/, '') !== QRSEITE) return null; for (const a of ['freund', 'crew']) { const k = (u.searchParams.get(a) || '').toUpperCase(); if (CODE1.test(k)) return {t: a, k}; } return null; }
function qrBild(s) { const q = qrcode(0, 'M'); q.addData(s); q.make(); const n = q.getModuleCount(); let d = ''; for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) d += `M${x + 4} ${y + 4}h1v1h-1z`; return `<svg class="qrbild" viewBox="0 0 ${n + 8} ${n + 8}" role="img" aria-label="QR-Code" shape-rendering="crispEdges"><path fill="#fff" d="M0 0h${n + 8}v${n + 8}H0z"/><path fill="#000" d="${d}"/></svg>`; }
let qrT = 0;
async function qrZeig(t, k, n) {
  if (!self.qrcode) await skript('vendor/qrcode.js');
  open(`<div id="qrb" class="blatt">${head(t === 'freund' ? 'Dein QR-Code' : esc(n))}<p>${t === 'freund' ? 'Lass deinen Freund diesen Code in Freifahrt scannen.' : 'Wer diesen Code in Freifahrt scannt, kann eurer Crew beitreten.'}</p>${qrBild(qrLink(t, k))}<p class="big" style="text-align:center;letter-spacing:.08em">${esc(k)}</p><div id="qroffen" role="status"></div><div class="row"><button class="go" data-do="qrteil" data-t="${t}" data-k="${esc(k)}">Link teilen</button><button data-do="codekopie" data-k="${esc(k)}">Code kopieren</button><button data-do="qrscan">Selbst scannen</button></div></div>`);
  /* Solange der Code zu sehen ist, Anfragen gleich hier annehmen */
  clearInterval(qrT); if (t !== 'freund' || PREVIEW) return; const zeig = () => { const e = $('#qroffen'); if (e) e.innerHTML = C.freunde.filter(f => !f.ok && f.an === C.sitz?.id).map(f => `<div class="mensch"><span><b>${name(f.von)}</b><small>möchte dein Freund sein</small></span><button class="go" data-do="freundja" data-id="${esc(f.von)}">Annehmen</button></div>`).join(''); };
  zeig(); qrT = setInterval(async () => { if (!$('#qroffen')) return clearInterval(qrT); if (document.hidden) return; await crewLaden(); zeig(); }, 5000);
}
/* ---------- Scannen ---------- */
let kam = null; function kamAus() { const k = kam; kam = null; if (!k) return; clearTimeout(k.uhr); k.strom?.getTracks().forEach(t => t.stop()); }
sheet.addEventListener('close', kamAus);
async function qrScan() {
  if (NATIV && !NATIV.kamera) return toast('Zum Scannen brauchst du die neue App-Datei (ab v21). Den Code kannst du auch eintippen.'); if (!navigator.mediaDevices?.getUserMedia) return toast('Dieser Browser kann die Kamera nicht benutzen. Tippe den Code ein.');
  kamAus(); const k = kam = {strom: null, uhr: 0}; open(`<div id="scanb" class="blatt">${head('QR-Code scannen')}<div class="scan"><video id="scanv" playsinline muted></video></div><p id="scant" role="status">Halte die Kamera auf den QR-Code.</p></div>`);
  try { k.strom = await navigator.mediaDevices.getUserMedia({video: {facingMode: 'environment', width: {ideal: 1280}}, audio: false}); } catch (e) { if (kam === k) { kam = null; $('#scant') && ($('#scant').textContent = e.name === 'NotAllowedError' ? 'Die Kamera ist nicht erlaubt. Gib sie in den Einstellungen vom Handy frei oder tippe den Code ein.' : 'Keine Kamera gefunden. Tippe den Code ein.'); } return; }
  if (kam !== k || !$('#scanv')) { k.strom.getTracks().forEach(t => t.stop()); return; } const v = $('#scanv'); v.srcObject = k.strom; await v.play().catch(() => {});
  let det = null; try { if ((await self.BarcodeDetector?.getSupportedFormats?.())?.includes('qr_code')) det = new BarcodeDetector({formats: ['qr_code']}); } catch {} if (!det && !self.jsQR) try { await skript('vendor/jsqr.js'); } catch (e) { kamAus(); return $('#scant') && ($('#scant').textContent = e.message); }
  const c = document.createElement('canvas'), g = c.getContext('2d', {willReadFrequently: true}); let fremd1 = 0;
  const blick = async () => {
    if (kam !== k || !$('#scanv')) return kam === k && kamAus(); let t = '';
    if (v.videoWidth) try { if (det) t = (await det.detect(v))[0]?.rawValue || ''; else { const s = Math.min(v.videoWidth, v.videoHeight), z = c.width = c.height = Math.min(640, s); g.drawImage(v, (v.videoWidth - s) / 2, (v.videoHeight - s) / 2, s, s, 0, 0, z, z); t = jsQR(g.getImageData(0, 0, z, z).data, z, z)?.data || ''; } } catch { if (det && !self.jsQR) { det = null; await skript('vendor/jsqr.js').catch(() => {}); } }
    if (kam !== k) return; if (t) { const r = qrLies(t); if (r) { navigator.vibrate?.(80); kamAus(); return einladung(r); } if (Date.now() - fremd1 > 3000) { fremd1 = Date.now(); $('#scant').textContent = 'Das ist kein Code von Freifahrt.'; } } k.uhr = setTimeout(blick, 160);
  }; blick();
}
/* ---------- Einladung aus Scan oder Link: immer erst fragen ---------- */
function einladung(r) {
  const b = (t, l) => `<button class="go" data-do="qrja" data-t="${t}" data-k="${r.k}">${l}</button>`;
  if (!C.sitz) { const drin = NATIV || navigator.standalone || matchMedia('(display-mode: standalone)').matches; S.einladung = r; save(); location.hash = 'crew'; return open(`${head('Einladung')}<p>${r.t === 'crew' ? 'Du wurdest in eine Crew eingeladen.' : 'Jemand möchte dein Freund sein.'}</p>${drin ? '' : `<p><b>Hast du Freifahrt schon?</b> Öffne die App und tippe dort diesen Code ein:</p><div class="row sp code"><b class="big">${r.k}</b><button data-do="codekopie" data-k="${r.k}">Kopieren</button></div>`}<p>${drin ? 'Melde dich an oder erstelle ein Konto, dann geht es weiter.' : 'Noch nicht dabei? Erstelle hier ein Konto, dann geht es weiter.'}</p><div><button class="go" data-do="close">Weiter</button></div>`); }
  if (r.t !== 'crew' && r.k === C.ich?.code) return open(`${head('Dein eigener Code')}<p>Diesen Code müssen deine Freunde scannen, nicht du.</p>`);
  open(`${head(r.t === 'freund' ? 'Freund hinzufügen?' : r.t === 'crew' ? 'Crew beitreten?' : 'Was ist das für ein Code?')}<p>Code <b>${r.k}</b></p><p>${r.t === 'crew' ? 'Die Crew sieht dann deinen Namen und deine geteilten Fahrten.' : 'Freunde sehen deinen Namen und deine geteilten Fahrten. Die andere Person muss noch zustimmen.'}</p><div class="row">${r.t === 'crew' ? '' : b('freund', r.t ? 'Anfrage senden' : 'Freund')}${r.t === 'freund' ? '' : b('crew', r.t ? 'Beitreten' : 'Crew')}<button data-do="close">Abbrechen</button></div>`);
}
/* Nach dem Start und nach dem Anmelden */
function einladungSchauen() {
  if (PREVIEW) return; const q = new URLSearchParams(location.search); if (q.has('freund') || q.has('crew')) { const r = qrLies(QRSEITE + location.search); history.replaceState(null, '', location.pathname + location.hash); if (r) { delete S.einladung; return einladung(r); } }
  if (S.einladung && C.sitz && C.ich) { const r = qrLies(S.einladung.t ? qrLink(S.einladung.t, S.einladung.k) : S.einladung.k); delete S.einladung; save(); if (r) einladung(r); }
}
Object.assign(CREWDO, {
  qr: (d, b) => { if (b) b.disabled = true; qrZeig(d.t, d.k, d.n).catch(e => toast(e.message)).finally(() => { if (b) b.disabled = false; }); }, qrscan: () => PREVIEW ? toast('Das geht nur in der echten App.') : qrScan(),
  qrteil: async d => { const url = qrLink(d.t, d.k), text = d.t === 'freund' ? 'Sei mein Freund in Freifahrt' : 'Komm in unsere Crew in Freifahrt'; if (navigator.share) try { return await navigator.share({title: 'Freifahrt', text, url}); } catch (e) { if (e.name === 'AbortError') return; } try { await navigator.clipboard.writeText(url); toast('Link kopiert.'); } catch { toast('Teilen geht hier nicht. Kopiere den Code.'); } },
  qrja: (d, b) => tu(b, async () => { if (d.t === 'crew') { const n = await fn('crew_beitreten', {c: d.k}); toast(`Du bist jetzt bei „${n}“.`); } else { const n = await fn('freund_anfragen', {c: d.k}); toast(`Anfrage an ${n} ist raus.`); } if (sheet.open) sheet.close(); ctab = d.t === 'crew' ? 'crew' : 'freunde'; location.hash = 'crew'; await crewLaden(); })
});
