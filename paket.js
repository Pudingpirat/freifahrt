'use strict';
/* Deutschland offline: fertige Kartenpakete in Blöcken (eine Zoom-8-Fläche je Datei), Aufbau siehe freifahrt-karten.
   Was im Paket ist, kommt immer von dort. Nur ganz nah holt die App bei Internet die volle Karte mit Häusern. */
const PFRAME = self !== top;
const PURL = 'https://pudingpirat.github.io/freifahrt-karten/';
const Pk = {db: null, da: new Map(), gr: new Map(), stand: null, laeuft: null, basis: null, bereit: null};
const pkOp = (art, f) => new Promise((ok, no) => { if (!Pk.db) return no(Error('kein Speicher')); const t = Pk.db.transaction('b', art), r = f(t.objectStore('b')); t.oncomplete = () => ok(r?.result); t.onerror = t.onabort = () => no(t.error || Error('Speicher voll')); });
Pk.bereit = PFRAME ? Promise.resolve() : (async () => {
  try {
    Pk.db = await new Promise((ok, no) => { const r = indexedDB.open('freifahrt-karten', 1); r.onupgradeneeded = () => r.result.createObjectStore('b'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
    const K = await pkOp('readonly', s => s.getAllKeys()), V = await pkOp('readonly', s => s.getAll()); K.forEach((k, i) => { if (k === 'strassen') Fe.blob = V[i].b; else Pk.da.set(k, V[i]); });
  } catch {}
})();
const auspacken = async b => new Uint8Array(await new Response(b.stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
/* Eine Gruppe von Kacheln lesen, zuletzt benutzte bleiben im Speicher */
function gruppe(name, g) {
  const k = name + ':' + g; let p = Pk.gr.get(k); if (p) { Pk.gr.delete(k); Pk.gr.set(k, p); return p; }
  p = (async () => {
    const e = name === 'basis' ? Pk.basis ??= await fetch('basis.bin').then(r => { if (!r.ok) throw Error('basis'); return r.blob(); }) : Pk.da.get(name)?.b; if (!e) return null;
    const a = new DataView(await e.slice(4 + g * 4, 12 + g * 4).arrayBuffer()), von = a.getUint32(0, true), bis = a.getUint32(4, true); if (bis <= von) return null;
    const d = await auspacken(e.slice(von, bis)), v = new DataView(d.buffer), n = g < 276 ? 16 : 21; if (name === 'basis') { const o = {}; let q = 4 + v.getUint32(0, true) * 12; for (let i = 0; i < v.getUint32(0, true); i++) { const l = v.getUint32(12 + i * 12, true); o[v.getUint32(4 + i * 12, true) + '/' + v.getUint32(8 + i * 12, true)] = d.subarray(q, q + l); q += l; } return o; }
    const o = []; let q = n * 4; for (let i = 0; i < n; i++) { const l = v.getUint32(i * 4, true); if (l === 0xffffffff) o.push(null); else { o.push(d.subarray(q, q + l)); q += l; } } return o;
  })();
  Pk.gr.set(k, p); p.catch(() => Pk.gr.delete(k)); if (Pk.gr.size > 80) Pk.gr.delete(Pk.gr.keys().next().value); return p;
}
/* Kachel aus dem Paket oder null */
async function paketKachel(z, x, y) {
  await Pk.bereit;
  if (z < 8) return (await gruppe('basis', z))?.[x + '/' + y] || null; if (z > 14) return null;
  const s = z - 8, name = (x >> s) + '_' + (y >> s); if (!Pk.da.has(name)) return null; const m = 2 ** s - 1, a = x & m, b = y & m;
  if (z === 13) { const T = await Promise.all([0, 1, 2, 3].map(i => paketKachel(14, 2 * x + i % 2, 2 * y + (i >> 1)))); return T.some(t => !t) ? null : mische(T); }
  const g = z === 14 ? (b >> 2) * 16 + (a >> 2) : z === 12 ? 256 + (b >> 2) * 4 + (a >> 2) : z === 11 ? 272 + (b >> 2) * 2 + (a >> 2) : 276, i = z > 10 ? (b & 3) * 4 + (a & 3) : z === 10 ? b * 4 + a : z === 9 ? 16 + b * 2 + a : 20;
  return (await gruppe(name, g))?.[i] || null;
}
/* Zoom 13 aus vier Zoom-14-Kacheln zusammensetzen: Eigenschaften bleiben, Punkte werden halbiert und verschoben */
function mische(T) {
  let a = new Uint8Array(16384), n = 0; const platz = k => { if (n + k > a.length) { const x = new Uint8Array(Math.max(2 * a.length, n + k)); x.set(a); a = x; } }, v = x => { platz(6); while (x > 127) { a[n++] = x & 127 | 128; x >>>= 7; } a[n++] = x; }, roh = (tag, b) => { v(tag << 3 | 2); v(b.length); platz(b.length); a.set(b, n); n += b.length; };
  const lies = b => { let p = 0; return {get p() { return p; }, set p(x) { p = x; }, v() { let r = 0, s = 0, c; do { c = b[p++]; r |= (c & 127) << s; s += 7; } while (c > 127); return r >>> 0; }, sub() { const l = this.v(), o = b.subarray(p, p + l); p += l; return o; }}; }, td = new TextDecoder(), schnitt = f => { const war = n; f(); const s = a.slice(war, n); n = war; return s; }, zz = x => x << 1 ^ x >> 31, zurueck = x => x >>> 1 ^ -(x & 1), aus = new Map();
  T.forEach((buf, t) => { const dx = t % 2 * 4096, dy = (t >> 1) * 4096, l = lies(buf);
    while (l.p < buf.length) { l.v(); const eb = l.sub(), e = lies(eb), F = []; let name = '', K = [], W = [];
      while (e.p < eb.length) { const u = e.v(); if ((u & 7) !== 2) { e.v(); continue; } const s = e.sub(); if (u >> 3 === 1) name = td.decode(s); else if (u >> 3 === 2) F.push(s); else (u >> 3 === 3 ? K : W).push(s); }
      if (['poi', 'housenumber', 'building'].includes(name)) continue; const ck = K.findIndex(k => td.decode(k) === 'class'), klein = new Set(name.startsWith('transportation') ? W.map((w, i) => w[0] === 10 && ['service', 'path', 'track'].includes(td.decode(w.subarray(2))) ? i : -1) : []);
      /* Gleiche Ebenen zusammenlegen, Nummern der Eigenschaften verschieben sich dabei */
      let E = aus.get(name); if (!E) aus.set(name, E = {F: [], K: [], W: []}); const kv = E.K.length, wv = E.W.length; E.K.push(...K); E.W.push(...W);
        for (const fb of F) { const f = lies(fb); let tags = null, art = 0, geo = null; while (f.p < fb.length) { const u = f.v(); if (u >> 3 === 2) tags = f.sub(); else if (u >> 3 === 4) geo = f.sub(); else art = f.v(); }
          if (tags) { const q = lies(tags); let weg = false; tags = schnitt(() => { while (q.p < tags.length) { const k = q.v(), w = q.v(); if (k === ck && klein.has(w)) weg = true; v(k + kv); v(w + wv); } }); if (weg) continue; }
          let innen = art !== 1; const g = schnitt(() => { const q = lies(geo); let x = 0, y = 0, X = 0, Y = 0; while (q.p < geo.length) { const c = q.v(); v(c); if ((c & 7) === 7) continue; for (let i = c >> 3; i--;) { x += zurueck(q.v()); y += zurueck(q.v()); if (x >= 0 && y >= 0 && x < 4096 && y < 4096) innen = true; const nx = x + dx >> 1, ny = y + dy >> 1; v(zz(nx - X)); v(zz(ny - Y)); X = nx; Y = ny; } } });
          if (innen) E.F.push(schnitt(() => { if (tags) roh(2, tags); v(24); v(art); roh(4, g); })); } }
  });
  n = 0; for (const [name, E] of aus) if (E.F.length) { const s = schnitt(() => { roh(1, new TextEncoder().encode(name)); for (const f of E.F) roh(2, f); for (const k of E.K) roh(3, k); for (const w of E.W) roh(4, w); v(40); v(4096); v(120); v(2); }); roh(3, s); } return a.slice(0, n);
}
/* Alle Kartenanfragen laufen hier durch */
if (!PFRAME) {
  const netz = self.fetch.bind(self), M = /^https:\/\/tiles\.openfreemap\.org\/planet\/[^/]+\/(\d+)\/(\d+)\/(\d+)\.pbf(#[rv])?$/;
  self.fetch = async (u, o) => {
    const m = typeof u === 'string' && u.match(M); if (!m) return netz(u, o); const url = u.split('#')[0]; if (m[4] === '#v') return netz(url, o); // volle Kachel, zum Beispiel für Rennstrecken
    let b = null; try { b = await paketKachel(+m[1], +m[2], +m[3]); } catch {} if (!b) return netz(url, o);
    if (m[1] === '14' && !m[4] && navigator.onLine && map.getZoom() >= 16) try { const r = await netz(url, {signal: AbortSignal.timeout(2500)}); if (r.ok) return new Response(await r.arrayBuffer()); } catch {}
    return new Response(b);
  };
}
/* ---------- Laden und Verwalten ---------- */
const pkMb = b => nf(b / 1e6) + ' MB', pkOrt = n => n.replace('h', '').split('_').map(Number);
/* Abstand vom Standort zur Blockfläche in Metern */
const pkWeit = n => { const [x, y] = pkOrt(n), [la, lo] = mitte(), B = 64 * 4096, p = zuLL(Math.max(x * B, Math.min((x + 1) * B, zuX(lo))), Math.max(y * B, Math.min((y + 1) * B, zuY(la)))); return dist([la, lo], p); };
async function pkStand() { const r = await fetch(PURL + 'stand.json', {cache: 'no-store', signal: AbortSignal.timeout(12000)}); if (!r.ok) throw Error('Die Kartenpakete sind gerade nicht erreichbar.'); const d = await r.json(); if (!Array.isArray(d.b)) throw Error('Die Kartenpakete sind gerade nicht erreichbar.'); 
  /* Höhen liegen in eigenen Blöcken h<x>_<y> mit eigenem Stand. Eintrag = [Name, Größe, Prüfsumme, Stand] */
  const h = await fetch(PURL + 'hoehe.json', {cache: 'no-store', signal: AbortSignal.timeout(12000)}).then(r => r.ok ? r.json() : null).catch(() => null); d.b = [...d.b.map(b => [...b.slice(0, 3), d.v]), ...(Array.isArray(h?.b) ? h.b.map(b => [...b.slice(0, 3), h.v]) : [])]; return Pk.stand = d; }
const pkWahl = nah => Pk.stand.b.filter(([n]) => !nah || pkWeit(n) < 1e5), pkOffen = L => L.filter(b => Pk.da.get(b[0])?.v !== b[3]), pkNurH = L => L.length && L.every(b => b[0][0] === 'h');
const pkGroesse = L => L.reduce((s, b) => s + b[1], 0), pkHat = () => [...Pk.da.values()].reduce((s, e) => s + e.b.size, 0);
function pkZeig() {
  const e = $('#pk'); if (!e) return; const l = Pk.laeuft, hat = pkHat();
  if (l) { if (!$('#pkb')) e.innerHTML = '<p id="pkt" role="status"></p><div class="bar"><i id="pkb"></i></div><p class="mute">Lass die App offen, bis alles geladen ist. Abbrechen ist kein Problem, es geht später dort weiter.</p><div><button data-do="pkstop">Anhalten</button></div>'; $('#pkb').style.width = l.by / l.ges * 100 + '%'; $('#pkt').textContent = `${pkMb(l.by)} von ${pkMb(l.ges)} geladen`; return; }
  if (!Pk.stand) { e.innerHTML = `<p>${hat ? pkMb(hat) + ' gespeichert. ' : ''}${Pk.fehler ? esc(Pk.fehler) : 'Einen Moment …'}</p>`; return; }
  const alle = pkWahl(false), nah = pkWahl(true), oa = pkOffen(alle), on = pkOffen(nah), alt = Pk.stand.b.some(b => Pk.da.has(b[0]) && Pk.da.get(b[0]).v !== b[3]);
  e.innerHTML = !oa.length ? `<p><b>Deutschland ist komplett gespeichert</b> (${pkMb(hat)}). Karte, Suche, Navigation und Höhen gehen überall ohne Internet.</p>` : `<p>${hat ? `<b>${pkMb(hat)} gespeichert.</b> ${pkNurH(oa) ? 'Neu dazu: Höhen für Relief, Höhenlinien und Höhenprofil.' : alt ? 'Es gibt neuere Karten.' : 'Es fehlt noch etwas.'}` : 'Einmal im WLAN laden, dann gehen Karte, Suche, Navigation und Höhen ohne Internet.'}</p><button class="go" data-do="pkladen" data-k="alles">${pkNurH(oa) ? 'Höhen laden' : 'Ganz Deutschland'}, ${pkMb(pkGroesse(oa))}</button>${on.length && on.length < oa.length ? `<button data-do="pkladen" data-k="nah">Nur etwa 100 km um ${me ? 'mich' : 'die Kartenmitte'}, ${pkMb(pkGroesse(on))}</button>` : ''}`;
  if (hat) e.innerHTML += '<div><button class="txt" data-do="pkweg" style="padding-left:0">Deutschland-Karte löschen</button></div>';
}
async function pkOeffnen() { pkZeig(); if (Pk.laeuft) return; try { await Pk.bereit; await pkStand(); Pk.fehler = ''; } catch (e) { Pk.fehler = navigator.onLine ? 'Die Kartenpakete sind gerade nicht erreichbar.' : 'Zum Laden brauchst du Internet.'; } pkZeig(); }
async function pkLaden(k, auto = false) {
  if (Pk.laeuft) return; if (!Pk.db || !self.DecompressionStream) return toast('Dieser Browser kann keine Kartenpakete speichern. Bitte aktualisiere dein Handy.');
  if (!Pk.stand) try { await pkStand(); } catch { return toast('Die Kartenpakete sind gerade nicht erreichbar.'); }
  const J = pkOffen(pkWahl(k === 'nah')).sort((a, b) => pkWeit(a[0]) - pkWeit(b[0])), ges = pkGroesse(J); if (!J.length) return pkZeig();
  const frei = await navigator.storage?.estimate?.().then(e => e.quota - e.usage, () => null); if (frei && frei < ges * 1.05) return toast(`Zu wenig Speicher: ${pkMb(ges)} gebraucht, ${pkMb(frei)} frei.`);
  const l = Pk.laeuft = {ges, auto, by: 0, ab: new AbortController()}; S.paket = k; S.pkAus = 0; save(); let schloss = null; if (NATIV) NATIV.wach(true); else try { schloss = await navigator.wakeLock?.request('screen'); } catch {} pkZeig();
  let i = 0, bad = ''; const einer = async () => { while (i < J.length && !l.ab.signal.aborted && !bad) { const [n, by, sum, v] = J[i++]; let war = 0;
    for (let ver = 0; ; ver++) try {
      war = 0; const r = await fetch(`${PURL}${n}.bin?v=${v}`, {cache: 'no-store', signal: l.ab.signal}); if (!r.ok) throw Error('HTTP ' + r.status);
      const T = [], q = r.body.getReader(); for (;;) { const {done, value} = await q.read(); if (done) break; T.push(value); war += value.length; l.by += value.length; if (Date.now() - (l.t || 0) > 200) { l.t = Date.now(); pkZeig(); } }
      const b = new Blob(T), h = [...new Uint8Array(await crypto.subtle.digest('SHA-256', await b.arrayBuffer()))].slice(0, 8).map(x => x.toString(16).padStart(2, '0')).join(''); if (b.size !== by || h !== sum) throw Error('beschädigt');
      try { await pkOp('readwrite', s => s.put({v, b}, n)); } catch { bad = 'Der Speicher auf dem Handy ist voll.'; l.by -= war; return; }
      Pk.da.set(n, {v, b: (await pkOp('readonly', s => s.get(n))).b}); for (const g of [...Pk.gr.keys()]) if (g.startsWith(n + ':')) Pk.gr.delete(g); break;
    } catch (e) { l.by -= war; if (l.ab.signal.aborted) return; if (ver > 3) { bad ||= 'Die Verbindung ist abgebrochen. Beim nächsten Mal geht es dort weiter.'; return; } await new Promise(r => setTimeout(r, 1500 * 2 ** ver)); } } };
  strassenHolen().catch(() => {}); await Promise.all([einer(), einer(), einer()]);
  Pk.laeuft = null; if (NATIV) NATIV.wach(!!N); else if (!N && !R) schloss?.release?.(); if (!bad && !l.ab.signal.aborted) { S.paket = ''; if (k === 'nah') S.pkAus = 1; save(); }
  toast(bad || (l.ab.signal.aborted ? 'Angehalten. Das Geladene bleibt gespeichert.' : 'Fertig. Karte, Suche und Navigation gehen dort jetzt ohne Internet.')); pkZeig(); hoeheNeu(); recolor();
}
/* Deutschland gehört zum Standard: Im WLAN lädt es von allein. iPhones verraten nicht, ob WLAN an ist, dort fragt die App einmal am Tag. */
const pkNetz = () => { const c = navigator.connection; return !c?.type || ['unknown', 'other', 'mixed'].includes(c.type) ? '' : c.saveData || !['wifi', 'ethernet'].includes(c.type) ? 'mobil' : 'wlan'; };
async function pkStart() {
  await Pk.bereit; if (PREVIEW || PFRAME || !Pk.db || !self.DecompressionStream || S.pkAus || R || N || Pk.laeuft || !navigator.onLine || document.hidden) return; const netz = pkNetz(); if (netz === 'mobil') return; if (Pk.da.size) strassenHolen().catch(() => {});
  try { await pkStand(); } catch { return; } const k = S.paket || 'alles', fehlt = pkWahl(k === 'nah').filter(([n]) => !Pk.da.has(n)); if (!fehlt.length || R || N || Pk.laeuft) return;
  if (netz === 'wlan') { toast(pkNurH(fehlt) ? 'Du bist im WLAN: Die Höhen für Deutschland werden geladen.' : 'Du bist im WLAN: Die Deutschland-Karte wird geladen.', 'Ansehen', () => layers('geb')); return pkLaden(k, true); }
  if (Date.now() - (S.pkFrag || 0) < 20 * 36e5 || sheet.open || view !== 'karte') return; S.pkFrag = Date.now(); save();
  open(`${head(pkNurH(fehlt) ? 'Höhen für ganz Deutschland' : 'Karte für ganz Deutschland')}<p>Damit ${pkNurH(fehlt) ? 'Relief, Höhenlinien und Höhenprofil' : 'Karte, Suche, Navigation und Höhen'} auch ohne Netz gehen, ${Pk.da.size ? 'fehlen noch' : 'lädt Freifahrt einmal'} <b>${pkMb(pkGroesse(fehlt))}</b>. Bist du gerade im WLAN?</p><button class="go" style="min-height:56px" data-do="pkja" data-k="${k}">Ja, jetzt laden</button><button data-do="close">Später im WLAN</button><div><button class="txt" style="padding-left:0" data-do="pknie">Nicht mehr fragen</button></div>`);
}
if (!PFRAME) {
  navigator.connection?.addEventListener?.('change', () => { if (pkNetz() === 'mobil' && Pk.laeuft?.auto) Pk.laeuft.ab.abort(); else if (pkNetz() === 'wlan') setTimeout(pkStart, 2000); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && Pk.stand && pkNetz() === 'wlan') setTimeout(pkStart, 2000); });
}
Object.assign(CREWDO, {pkladen: d => pkLaden(d.k), pkja: d => { layers('geb'); pkLaden(d.k); }, pknie: () => { S.pkAus = 1; save(); sheet.close(); toast('Okay. Du findest es im Ebenen-Knopf unter „Offline“.'); }, pkstop: () => { S.pkAus = 1; save(); Pk.laeuft?.ab.abort(); }, pkweg: async (d, b) => { if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = 'Wirklich löschen?'; return; } await pkOp('readwrite', s => s.clear()); Pk.da.clear(); Fe.blob = Fe.netz = null; Pk.gr.clear(); S.paket = ''; S.pkAus = 1; save(); pkZeig(); hoeheNeu(); recolor(); toast('Deutschland-Karte gelöscht.'); }});
