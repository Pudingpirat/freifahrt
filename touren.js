'use strict';
/* Wanderrouten und andere Touren: bei Komoot suchen, als GPX-Datei holen, speichern und genau so ablaufen.
   Komoot hat keine offene Schnittstelle, darum öffnet die App nur die Seite und liest die Datei, die du dort speicherst. */
let spurT = null;
const spurOrt = () => me ? [me.la, me.lo] : [map.getCenter().lat, map.getCenter().lng], spurKind = () => motor(S.kind) ? 'gehen' : S.kind;
const komoot = () => { const [la, lo] = spurOrt(); return `https://www.komoot.com/discover/Location/@${la.toFixed(4)},${lo.toFixed(4)}/tours?sport=${{rad: 'touringbicycle', lauf: 'jogging'}[spurKind()] || 'hike'}`; };
/* Punkte ausdünnen: höchstens t Meter neben der Linie */
function duenn(P, t = 4) {
  const c = Math.cos(P[0][0] * Math.PI / 180) * 111195, X = P.map(p => [p[1] * c, p[0] * 111195]), ja = new Uint8Array(P.length), St = [[0, P.length - 1]]; ja[0] = ja[P.length - 1] = 1;
  while (St.length) { const [a, b] = St.pop(), dx = X[b][0] - X[a][0], dy = X[b][1] - X[a][1], L = dx * dx + dy * dy; let m = 0, k = -1; for (let i = a + 1; i < b; i++) { const u = L ? Math.max(0, Math.min(1, ((X[i][0] - X[a][0]) * dx + (X[i][1] - X[a][1]) * dy) / L)) : 0, d = Math.hypot(X[a][0] + u * dx - X[i][0], X[a][1] + u * dy - X[i][1]); if (d > m) { m = d; k = i; } } if (m > t) { ja[k] = 1; St.push([a, k], [k, b]); } }
  return P.filter((_, i) => ja[i]);
}
const spurLang = P => P.reduce((s, p, i) => i ? s + dist(P[i - 1], p) : 0, 0);
/* GPX lesen: aufgezeichnete Spur oder Route, Zeiten sind egal */
function spurGpx(text, file) {
  const x = new DOMParser().parseFromString(text, 'application/xml'), hol = t => [...x.getElementsByTagNameNS('*', t)].map(p => [+p.getAttribute('lat'), +p.getAttribute('lon')]).filter(p => isFinite(p[0]) && isFinite(p[1]) && Math.abs(p[0]) <= 85 && Math.abs(p[1]) <= 180);
  let P = hol('trkpt'); if (P.length < 2) P = hol('rtept'); if (P.length < 2) throw Error('leer'); P = duenn(P).map(p => [+p[0].toFixed(5), +p[1].toFixed(5)]); const m = spurLang(P); if (m < 100 || m > 1e6 || P.length > 20000) throw Error('Länge');
  const ty = (x.getElementsByTagNameNS('*', 'type')[0]?.textContent || '').toLowerCase(), name = ['trk', 'rte', 'metadata'].map(t => [...(x.getElementsByTagNameNS('*', t)[0]?.children || [])].find(e => e.localName === 'name')?.textContent.trim()).find(Boolean) || file.replace(/\.gpx$/i, '');
  return {id: uid(), name: name.slice(0, 80), kind: /run|jog/.test(ty) ? 'lauf' : /walk|hik/.test(ty) ? 'gehen' : /rid|cycl|bik/.test(ty) ? 'rad' : spurKind(), pts: P, laenge: m, t: Date.now()};
}
function spurListe() {
  const L = S.touren || [];
  open(`${head('Wanderrouten und Touren')}<div class="seg">${['gehen', 'lauf', 'rad'].map(k => `<button data-do="spurart" data-k="${k}" aria-pressed="${spurKind() === k}">${KINDS[k]}</button>`).join('')}</div>
  <div><a class="btn go" target="_blank" rel="noopener noreferrer" href="${esc(komoot())}">Bei Komoot suchen</a></div>
  <ol class="wege"><li>Such dir dort eine Tour aus.</li><li>Öffne das Menü der Tour und wähle „GPX herunterladen“. Dafür brauchst du ein Komoot-Konto und die Region muss bei dir freigeschaltet sein.</li><li>Hol die Datei hier rein:</li></ol>
  <label class="file">GPX-Datei öffnen<input id="spurdatei" type="file" multiple></label>
  ${L.length ? `<h2>Gespeichert</h2><div class="list">${L.map(t => `<button class="act" data-do="spurauf" data-id="${esc(t.id)}">${mini(t.pts, 150)}<span><h3>${esc(t.name)}</h3><span class="mute">${KINDS[t.kind]}, ${km(t.laenge)}</span></span></button>`).join('')}</div>` : '<p class="mute">Das geht mit GPX-Dateien von jeder Seite, nicht nur von Komoot.</p>'}`);
}
/* Aus der Linie eine Route mit Ansagen machen. Abgebogen wird nur, wo in den Kartendaten wirklich eine Kreuzung liegt. */
async function spurRoute(t) {
  const art = artVon(t.kind), Q = t.pts.map(p => [zuX(p[1]), zuY(p[0])]), m = mpu(Q[0][1]), cum = [0]; for (let i = 1; i < Q.length; i++) cum.push(cum[i - 1] + Math.hypot(Q[i][0] - Q[i - 1][0], Q[i][1] - Q[i - 1][1]) * m);
  let url = '', fehlt = 0; const N1 = new Netz(m), K = new Map(), Z = 512; try { url = await quelle(); } catch { fehlt++; }
  Q.forEach((q, i) => { const p = Q[i - 1] || q, n = Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / 1000) || 1; for (let k = 0; k <= n; k++) { const x = (p[0] + (q[0] - p[0]) * k / n) / 4096 | 0, y = (p[1] + (q[1] - p[1]) * k / n) / 4096 | 0; K.set(x + '/' + y, [x, y]); } });
  if (url) { const J = [...K.values()]; for (let i = 0; i < J.length; i += 8) { const T = await Promise.all(J.slice(i, i + 8).map(([x, y]) => kachel(x, y, url, J.length < 80).then(t => t.get('transportation') || [], () => { fehlt++; return []; }))); T.forEach((fs, k) => N1.kachel(fs, ...J[i + k], art, true)); await new Promise(r => setTimeout(r)); } }
  /* Abstand zur Linie über ein Gitter, damit es auch bei langen Touren schnell geht */
  const gi = new Map(), rein = (x, y, i) => { const k = x * 1e7 + y, a = gi.get(k); a ? a.at(-1) !== i && a.push(i) : gi.set(k, [i]); }; for (let i = 1; i < Q.length; i++) { const [a, b] = [Q[i - 1], Q[i]]; for (let x = Math.min(a[0], b[0]) - 60 >> 9; x <= Math.max(a[0], b[0]) + 60 >> 9; x++) for (let y = Math.min(a[1], b[1]) - 60 >> 9; y <= Math.max(a[1], b[1]) + 60 >> 9; y++) rein(x, y, i); }
  const nah = (X, Y, max) => { const R = []; for (const i of gi.get((X >> 9) * 1e7 + (Y >> 9)) || []) { const a = Q[i - 1], dx = Q[i][0] - a[0], dy = Q[i][1] - a[1], u = Math.max(0, Math.min(1, ((X - a[0]) * dx + (Y - a[1]) * dy) / (dx * dx + dy * dy || 1))); if (Math.hypot(a[0] + u * dx - X, a[1] + u * dy - Y) * m > max) continue; const d = cum[i - 1] + u * (cum[i] - cum[i - 1]); if (!R.some(r => Math.abs(r - d) < 25)) R.push(d); } return R; };
  const kr = []; for (let i = 0; i < N1.x.length; i++) if (N1.grad[i] > 2) kr.push(...nah(N1.x[i], N1.y[i], 11)); kr.sort((a, b) => a - b);
  const bau = []; N1.kU.forEach((u, i) => { if (!u) return; const a = N1.kA[i], b = N1.kB[i], L = Math.hypot(N1.x[a] - N1.x[b], N1.y[a] - N1.y[b]) * m; for (const p of nah(N1.x[a], N1.y[a], 14)) for (const q of nah(N1.x[b], N1.y[b], 14)) if (Math.abs(Math.abs(p - q) - L) < 8 + L * .2) bau.push([Math.min(p, q), Math.max(p, q)]); });
  const P = []; let k = 0; Q.forEach((q, i) => { while (i && k < kr.length && kr[k] <= cum[i]) { const u = (kr[k] - cum[i - 1]) / (cum[i] - cum[i - 1] || 1); if (kr[k] - (P.at(-1).d ?? -9) > 12) P.push(Object.assign([Q[i - 1][0] + u * (q[0] - Q[i - 1][0]), Q[i - 1][1] + u * (q[1] - Q[i - 1][1]), 3], {d: kr[k]})); k++; } P.push([q[0], q[1], 0]); });
  const r = await routeFertig(P, cum.at(-1) / (art === 'rad' ? 15 : 5) * 3.6, art, t.pts.at(-1), url, fehlt); r.bau = bau; r.name = t.name; r.tour = {}; return r;
}
/* Kopierte Ansagen holen ihren Straßennamen beim Original */
const kopie = (s, f, o = 0) => ({...s, d: s.d + o, o: s.o || s, f: s.f || f}), namenAus = L => async (von, bis) => { for (const s of L.slice(von, bis)) if (!s.text && s.f) { await s.f(s.o); s.text = s.o.text; } };
/* Stück einer Route ab Meter d */
function routeAb(r, d) {
  let i = 1; while (i < r.cum.length - 1 && r.cum[i] <= d) i++; const [p] = stelle(r, d);
  return {...r, pts: [p, ...r.pts.slice(i)], cum: [0, ...r.cum.slice(i).map(c => c - d)], laenge: r.laenge - d, zeit: r.zeit * (r.laenge - d) / r.laenge, bau: r.bau.filter(b => b[1] > d).map(b => [Math.max(0, b[0] - d), b[1] - d]), schritte: r.schritte.filter(s => s.d > d || s.ziel).map(s => kopie(s, r.text, -d)), via: [], namen: undefined};
}
/* Abseits der Tour: auf dem kürzesten Weg zurück zur Linie, danach genau so weiter. ab = so weit ist die Tour schon geschafft. */
async function spurPlan(r, ab) {
  const c = Math.cos(me.la * Math.PI / 180); let b = ab, bd = Infinity; for (let i = 1; i < r.pts.length; i++) { if (r.cum[i] < ab) continue; const p = r.pts[i - 1], q = r.pts[i], ax = (p[1] - me.lo) * c, ay = p[0] - me.la, dx = (q[1] - p[1]) * c, dy = q[0] - p[0], u = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / (dx * dx + dy * dy || 1))), d = Math.max(ab, r.cum[i - 1] + u * (r.cum[i] - r.cum[i - 1])), w = Math.hypot(ax + u * dx, ay + u * dy) * 111195 + (d - ab) * .02; if (w < bd) { bd = w; b = d; } }
  const rest = routeAb(r, Math.min(b, r.laenge - 1)), [z] = stelle(r, b); if (dist([me.la, me.lo], z) < 25) return {...rest, namen: namenAus(rest.schritte), spur: r, spurV: [0, b]};
  const h = await plane([me.la, me.lo], z, r.art, await quelle()), o = h.laenge, s = [...h.schritte.map(x => kopie(x, h.text)), ...rest.schritte.map(x => kopie(x, r.text, o))]; Object.assign(s[h.schritte.length - 1], {ziel: false, stopp: true, text: 'Weiter auf der Tour'});
  return {...rest, pts: [...h.pts, ...rest.pts], cum: [...h.cum, ...rest.cum.map(x => x + o)], bau: [...h.bau, ...rest.bau.map(x => x.map(y => y + o))], schritte: s, namen: namenAus(s), laenge: rest.laenge + o, zeit: rest.zeit + h.zeit, spur: r, spurV: [o, b]};
}
const spurStand = n => n.spurV[1] + Math.max(0, n.pos - n.spurV[0]);
async function spurZeig(id, um) {
  const t = S.touren?.find(x => x.id === id); if (!t) return spurListe(); open(`${head(esc(t.name))}<p id="rp">Einen Moment …</p>`);
  const r = hoeheLaden(await spurRoute(um ? {...t, pts: [...t.pts].reverse()} : t), t.kind); if (!$('#rp')) return; spurT = {t, r, um}; const weg = me ? dist([me.la, me.lo], r.pts[0]) : 0, hin = me ? Math.min(...r.pts.map(p => dist([me.la, me.lo], p))) : 0;
  open(`${head(esc(t.name))}<div id="dmap"></div><div class="nums"><div><b>${weite(r.laenge)}</b><span>Strecke</span></div><div><b id="rzeit">${dauer(zeitRest(r))}</b><span>geschätzt</span></div></div>${profilFeld(r)}${weg > 100 ? `<p>Der Start ist ${weite(weg)} entfernt (Luftlinie).</p>` : ''}
  <div class="row">${hin > 3000 ? '<button class="go" data-do="spurstart">Zum Start navigieren</button>' : `<button class="go" data-do="spurlos">${weg > 60 ? 'Losgehen, mit Weg zur Tour' : 'Losgehen'}</button>${weg > 300 ? '<button data-do="spurstart">Zum Start navigieren</button>' : ''}`}<button data-do="spurum">Andere Richtung</button><button class="txt" data-do="spurweg">Löschen</button></div>${r.fehlt ? '<p class="mute">Hier fehlen Kartendaten, darum gibt es weniger Ansagen. Der Linie folgen geht trotzdem.</p>' : ''}<p class="mute">Ich kenne keine Sperrungen. Schilder gehen immer vor.</p>`);
  routeKarte(r, t.kind); profilZeig(r);
}
async function spurLos(b) {
  if (FRAMED) { plan = {...spurT.r, spur: spurT.r, spurV: [0, 0]}; return los(); } if (!me) { gpsOn(); return toast('Ich brauche zuerst deinen Standort.'); } if (b) b.disabled = true; const {t, r} = spurT; S.kind = t.kind; save(); kindNeu();
  try { const n = dist([me.la, me.lo], r.pts[0]) < 25 ? {...r, spur: r, spurV: [0, 0]} : hoeheLaden(await spurPlan(r, 0), t.kind); if (!sheet.open || !$('#dmap')) return; plan = n; stopps = []; los(); } catch (e) { toast(e.message); if (b) b.disabled = false; }
}
document.addEventListener('change', async e => {
  if (e.target.id !== 'spurdatei') return; const N1 = []; let bad = 0; for (const f of [...e.target.files]) try { N1.push(spurGpx(await f.text(), f.name)); } catch { bad++; }
  e.target.value = ''; if (N1.length) { S.touren = [...N1, ...(S.touren || [])]; const zu = S.touren.length - 60; if (zu > 0) S.touren.length = 60; save(); if (N1.length === 1) spurZeig(N1[0].id); else spurListe(); } if (bad) toast(bad === 1 ? 'In dieser Datei ist keine Tour.' : `${bad} Dateien ohne Tour.`);
});
Object.assign(CREWDO, {
  spuren: spurListe, spurauf: d => spurZeig(d.id), spurum: () => spurZeig(spurT.t.id, !spurT.um), spurlos: (d, b) => spurLos(b), spurart: d => { S.kind = d.k; save(); kindNeu(); spurListe(); },
  spurstart: () => { const p = spurT.r.pts[0]; place(p[0], p[1], 0, {name: 'Start: ' + spurT.t.name}); }, spurweg: () => { const t = spurT.t; S.touren = S.touren.filter(x => x !== t); save(); spurListe(); toast('Tour gelöscht.', 'Rückgängig', () => { S.touren.unshift(t); save(); }); }
});
