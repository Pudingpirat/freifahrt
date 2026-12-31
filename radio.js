'use strict';
/* Internetradio. Sender kommen aus dem freien Verzeichnis radio-browser.info. Im Funk wird nur der Sendername samt Adresse
   geteilt, jedes Handy holt den Ton selbst beim Sender. */
const Ra = {an: null, ton: null, liste: null, such: '', weg: null, nr: 0, leise: 1};
const radioOk = r => { try { return r && typeof r.n === 'string' && typeof r.u === 'string' && r.u.length < 600 && new URL(r.u).protocol === 'https:' ? {n: r.n.trim().slice(0, 80) || 'Radio', u: r.u} : null; } catch { return null; } };
async function sender(q) {
  if (PREVIEW) return [['Beispielradio Harz', 'Rock, 128 kbit/s'], ['Beispielwelle Eins', 'Pop, 192 kbit/s'], ['Beispiel Klassik', 'Klassik, 128 kbit/s']].map(([n, i]) => ({n, i, u: 'https://example.com/' + encodeURIComponent(n)}));
  const p = new URLSearchParams({hidebroken: 'true', is_https: 'true', order: 'clickcount', reverse: 'true', limit: '60', ...(q ? {name: q} : {countrycode: 'DE'})});
  for (const h of ['de1', 'de2', 'fi1']) try {
    const r = await fetch(`https://${h}.api.radio-browser.info/json/stations/search?${p}`, {cache: 'no-store', signal: AbortSignal.timeout(8000)}); if (!r.ok) continue; const da = new Set();
    return (await r.json()).filter(s => !s.hls && s.lastcheckok).map(s => ({...radioOk({n: s.name, u: s.url_resolved || s.url}), i: [String(s.tags || '').split(',').slice(0, 2).join(', '), s.bitrate ? s.bitrate + ' kbit/s' : ''].filter(Boolean).join(', ').slice(0, 60)})).filter(s => s.u && !da.has(s.n.toLowerCase()) && da.add(s.n.toLowerCase())).slice(0, 30);
  } catch {}
  throw Error('Die Senderliste ist gerade nicht erreichbar.');
}
function radioAn(r, von = null) {
  Ra.an = {n: r.n, u: r.u, von}; Ra.weg = null; const nr = ++Ra.nr;
  if (!PREVIEW) {
    const a = Ra.ton ??= new Audio(); a.volume = Ra.leise; a.src = r.u; a.onplaying = () => { if (Ra.an) { Ra.an.da = true; radioZeig(); } }; a.onwaiting = () => { if (Ra.an) { Ra.an.da = false; radioZeig(); } };
    /* Nach einem Funkloch von allein weiter */
    let v = 0; const nochmal = () => { if (Ra.nr !== nr || !Ra.an) return; Ra.an.da = false; if (++v > 12) { radioAus(); return toast(`${r.n} ist nicht erreichbar.`); } radioZeig(); setTimeout(() => { if (Ra.nr === nr && Ra.an) { a.src = r.u; a.play().catch(() => {}); } }, Math.min(15000, v * 2000)); }; a.onerror = a.onended = nochmal;
    a.play().catch(e => { if (e.name === 'NotAllowedError' && Ra.nr === nr) toast(`${r.n} ist bereit.`, 'Anhören', () => a.play().catch(() => {})); });
    if (navigator.mediaSession) { navigator.mediaSession.metadata = new MediaMetadata({title: r.n, artist: 'Radio'}); try { navigator.mediaSession.setActionHandler('stop', () => radioAus()); navigator.mediaSession.setActionHandler('pause', () => radioAus()); } catch {} }
    if (!von) { S.radio = [{n: r.n, u: r.u}, ...(S.radio || []).filter(x => x.u !== r.u)].slice(0, 6); save(); }
  }
  dienst(); if (!von) radioSag(); radioZeig();
}
function radioAus(still) { const war = Ra.an; if (!war) return; Ra.nr++; Ra.an = null; dienst(); if (Ra.ton) { Ra.ton.onerror = Ra.ton.onended = null; Ra.ton.pause(); Ra.ton.removeAttribute('src'); Ra.ton.load(); } if (war.von) Ra.weg = war.u; else if (!still) radioSag(); radioZeig(); }
const meinRadio = () => Ra.an && !Ra.an.von ? {n: Ra.an.n, u: Ra.an.u} : null, radioSag = () => { if (F && !PREVIEW) funkSag(F, {t: 'radio', radio: meinRadio()}); };
/* Nachricht aus dem Funk: neu gewählt (direkt) oder regelmäßiger Stand (für Nachzügler) */
function radioHoer(id, r, direkt) {
  r = radioOk(r); if (!r) { if (Ra.an?.von === id) radioAus(); if (direkt) Ra.weg = null; return; } if (Ra.an?.u === r.u) { if (direkt && !Ra.an.von) Ra.an.von = id; return; }
  if (!direkt && (Ra.an && Ra.an.von !== id || Ra.weg === r.u)) return; radioAn(r, id); toast(`${C.leute[id]?.name || 'Jemand'} macht Radio für alle an.`, 'Ausmachen', () => radioAus());
}
/* Beim Sprechen wird das Radio leiser */
function ducken(redet) { const z = redet ? .2 : 1; if (z !== Ra.leise) { Ra.leise = z; if (Ra.ton) Ra.ton.volume = z; } }
function radioZeig() {
  const b = $('#musikbar'), a = Ra.an; b.hidden = !a; if (a) b.innerHTML = `<button data-do="radio" class="mtitel"><b>${esc(a.n)}</b><small>${a.von ? 'Radio von ' + name(a.von) : F ? 'Radio für alle im Funk' : 'Radio'}${a.da || PREVIEW ? '' : ', lädt …'}</small></button><button data-do="radioaus">Aus</button>`;
  document.querySelectorAll('#radioblatt [data-u]').forEach(e => e.toggleAttribute('aria-current', e.dataset.u === a?.u));
}
const sreihe = s => `<button class="ort" data-do="radioan" data-u="${esc(s.u)}" data-n="${esc(s.n)}"><span>${esc(s.n)}${s.i ? `<small>${esc(s.i)}</small>` : ''}</span></button>`;
function radioBlatt() {
  open(`<div id="radioblatt" class="blatt">${head('Radio')}<p>${F ? 'Dein Sender läuft bei allen im Funk.' : 'Im Funk läuft dein Sender bei allen.'}</p><form id="radiof" class="row eing"><input id="rsuch" type="search" autocomplete="off" placeholder="Sender suchen" aria-label="Sender suchen" value="${esc(Ra.such)}"><button class="go">Suchen</button></form>${S.radio?.length ? `<h2>Zuletzt</h2><div>${S.radio.map(sreihe).join('')}</div>` : ''}<h2 id="rtitel">${Ra.such ? 'Gefunden' : 'Beliebt in Deutschland'}</h2><div id="rliste"></div><p class="mute">Sender aus dem freien Verzeichnis radio-browser.info. Radio braucht Internet und verbraucht etwa 60 MB pro Stunde.</p></div>`);
  if (Ra.liste) senderZeig(); else suche(Ra.such);
}
const senderZeig = () => { const e = $('#rliste'); if (e) e.innerHTML = Ra.liste.map(sreihe).join('') || '<p>Nichts gefunden.</p>'; radioZeig(); };
async function suche(q) { Ra.such = q; Ra.liste = null; const e = $('#rliste'), t = $('#rtitel'); if (t) t.textContent = q ? 'Gefunden' : 'Beliebt in Deutschland'; if (e) e.innerHTML = '<p class="mute" role="status">Lade Sender …</p>'; try { const l = await sender(q); if (Ra.such !== q) return; Ra.liste = l; senderZeig(); } catch (x) { if (Ra.such === q && $('#rliste')) $('#rliste').innerHTML = `<p>${esc(x.message)}</p>`; } }
Object.assign(CREWDO, {radio: () => radioBlatt(), radioan: d => radioAn({n: d.n, u: d.u}), radioaus: () => radioAus()});
CREWFORM.radiof = async w => { document.activeElement?.blur(); await suche(w('rsuch')); };
