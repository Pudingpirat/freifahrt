'use strict';
/* Rundenzeiten für Auto und Motorrad, nur auf Rennstrecken: Gemessen wird ausschließlich dort,
   wo die Karte eine Rennstrecke zeigt (OpenStreetMap highway=raceway). Auf normalen Straßen gibt es keine Zeiten. */
/* Wo wurde mehrfach im Kreis gefahren? Liefert Kacheln, sonst leer. Rechnet nur auf dem Gerät. */
function kreise(a) {
  const G1 = new Map(), T = new Map(), P = a.pts; for (let i = 0; i < P.length; i++) { const X = zuX(P[i][1]), Y = zuY(P[i][0]), k = Math.floor(X / 160) * 1048576 + Math.floor(Y / 160), g = G1.get(k); if (!g) G1.set(k, {i, n: 1}); else if (a.c.cum[i] - a.c.cum[g.i] > 300 && P[i][3] - P[g.i][3] > 15000) { g.n++; g.i = i; if (g.n > 1) { const t = (X / 4096 | 0) + '/' + (Y / 4096 | 0); T.set(t, (T.get(t) || 0) + 1); } } else g.i = i; }
  return [...T].filter(t => t[1] > 2).sort((a, b) => b[1] - a[1]).slice(0, 24).map(t => t[0].split('/').map(Number));
}
async function bahnLinien(T) {
  const url = await quelle(), L1 = []; for (let i = 0; i < T.length; i += 6) await Promise.all(T.slice(i, i + 6).map(async ([x, y]) => { const t = await new protomapsL.ZxySource(url + (FRAMED ? '' : '#v'), false).get({z: 14, x, y}, 4096), N1 = (t.get('transportation_name') || []).filter(f => f.props.class === 'raceway' && titel(f.props)); for (const f of t.get('transportation') || []) if (f.props.class === 'raceway') for (const g of f.geom) L1.push({p: g.map(q => [x * 4096 + q.x, y * 4096 + q.y]), n: titel(N1[0]?.props || {})}); })); return L1;
}
/* Runden aus den Punkten auf der Bahn: Jede Überfahrt einer festen Linie quer zur Fahrtrichtung zählt */
function rundenZeiten(a, L1, bahnen) {
  const P = a.pts.map(p => [zuX(p[1]), zuY(p[0]), p[3], p[4]]), m = mpu(P[0][1]), S1 = L1.flatMap(l => l.p.slice(1).map((q, i) => [...l.p[i], ...q]));
  const auf1 = P.map(([x, y]) => S1.some(([ax, ay, bx, by]) => { const dx = bx - ax, dy = by - ay, t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(ax + t * dx - x, ay + t * dy - y) * m < 30; })), X = [];
  for (let i = 0; i < P.length;) { if (!auf1[i]) { i++; continue; } let j = i, l = i; while (j < P.length && j - l <= 3 && !(j > i && P[j][3])) { if (auf1[j]) l = j; j++; } if (a.c.cum[l] - a.c.cum[i] > 500) X.push([i, l]); i = Math.max(j, l + 1); }
  const E = [];
  for (const [von, bis] of X) {
    const w = i => Math.atan2(P[Math.min(bis, i + 1)][1] - P[Math.max(von, i - 1)][1], P[Math.min(bis, i + 1)][0] - P[Math.max(von, i - 1)][0]); let b = null;
    for (const o of bahnen) { const x = zuX(o.lo), y = zuY(o.la); for (let i = von; i <= bis; i++) if (Math.hypot(P[i][0] - x, P[i][1] - y) * m < 30 && Math.cos(w(i) - o.w) > .7) { b = o; break; } if (b) break; }
    /* Neue Bahn: Messlinie an der am häufigsten befahrenen geraden Stelle */
    if (!b) { let best = 0, bi = -1; for (let i = von + 2; i < bis - 2; i += Math.max(1, (bis - von) / 300 | 0)) { let n = 0, war = false; for (let j = von; j <= bis; j++) { const n1 = Math.hypot(P[j][0] - P[i][0], P[j][1] - P[i][1]) * m < 25; if (n1 && !war) n++; war = n1; } const ger = Math.cos(w(i + 1) - w(i - 1)), v = n + (ger > .98 ? .5 : 0); if (v > best) { best = v; bi = i; } } if (bi < 0) continue; const [la, lo] = zuLL(P[bi][0], P[bi][1]); b = {id: uid(), name: L1.find(l => /ring|strecke|kurs|circuit|speedway|schleife|bahn$/i.test(l.n) && !/kart/i.test(l.n))?.n || 'Rennstrecke', la, lo, w: w(bi), zeiten: [], neu: true}; }
    const bx = zuX(b.lo), by = zuY(b.la), cx = Math.cos(b.w), cy = Math.sin(b.w), D = []; for (let i = von + 1; i <= bis; i++) { const s = (P[i - 1][0] - bx) * cx + (P[i - 1][1] - by) * cy, e = (P[i][0] - bx) * cx + (P[i][1] - by) * cy; if (s < 0 && e >= 0) { const t = -s / (e - s), x = P[i - 1][0] + t * (P[i][0] - P[i - 1][0]) - bx, y = P[i - 1][1] + t * (P[i][1] - P[i - 1][1]) - by; if (Math.abs(-x * cy + y * cx) * m < 25) D.push({t: P[i - 1][2] + t * (P[i][2] - P[i - 1][2]), d: a.c.cum[i - 1] + t * (a.c.cum[i] - a.c.cum[i - 1])}); } }
    let R1 = D.slice(1).map((d, i) => ({ms: d.t - D[i].t, d: d.d - D[i].d})).filter(r => r.d > 300 && r.ms > 15000); if (!R1.length) continue; const mitt = [...R1].sort((x, y) => x.d - y.d)[R1.length >> 1].d; R1 = R1.filter(r => Math.abs(r.d / mitt - 1) < .08); const v = E.find(e => e.b === b); if (v) v.R.push(...R1); else E.push({b, R: R1, len: mitt});
  }
  return E;
}
async function runden(a) {
  if (!motor(a.kind)) return; const T = kreise(a); open(`${head('Rundenzeiten')}<p role="status">Ich schaue nach, ob du auf einer Rennstrecke warst …</p>`); const p0 = $('#body p'); let L1;
  try { L1 = T.length ? await bahnLinien(T) : []; } catch { if (p0.isConnected) open(`${head('Rundenzeiten')}<p>Dafür brauche ich kurz Internet.</p>`); return; }
  const E = L1.length ? rundenZeiten(a, L1, S.bahnen) : []; if (!E.length) { if (p0.isConnected) open(`${head('Rundenzeiten')}<p>${L1.length ? 'Du warst auf einer Rennstrecke, aber ich finde keine ganze Runde.' : 'Auf dieser Fahrt war keine Rennstrecke.'}</p><p class="mute">Zeiten gibt es nur auf Strecken, die in OpenStreetMap als Rennstrecke eingetragen sind.</p>`); return; }
  for (const e of E) { if (e.b.neu) { delete e.b.neu; e.b.len = e.len; S.bahnen.push(e.b); } e.b.zeiten = e.b.zeiten.filter(z => z.a !== a.id); e.b.zeiten.push({a: a.id, kind: a.kind, t: a.pts[0][3], ms: e.R.map(r => Math.round(r.ms))}); } save(); if (p0.isConnected) bahnBlatt(E[0].b.id, a.id);
}
const rz = ms => { const s = ms / 1000, m = Math.floor(s / 60); return `${m}:${(s - m * 60).toFixed(1).padStart(4, '0').replace('.', ',')}`; }, bestZ = z => Math.min(...z.ms);
function bahnBlatt(id, aid) {
  const b = S.bahnen.find(x => x.id === id); if (!b) return; const z = aid && b.zeiten.find(z => z.a === aid), al = k => [...b.zeiten].filter(z => z.kind === k).sort((x, y) => bestZ(x) - bestZ(y));
  open(`${head(esc(b.name))}<p class="mute">Etwa ${nf((b.len || 0) / 1000, 2)} km pro Runde. GPS misst auf etwa eine halbe Sekunde genau.</p>${z ? `<h2 style="margin-top:4px">Diese Fahrt</h2><div>${z.ms.map((m, i) => `<div class="split" style="grid-template-columns:76px 1fr 64px"><span>Runde ${i + 1}</span><div class="bar"><i style="width:${bestZ(z) / m * 100}%${m === bestZ(z) ? '' : ';opacity:.55'}"></i></div><span>${rz(m)}</span></div>`).join('')}</div>` : ''}${['auto', 'motorrad'].map(k => { const L2 = al(k); return L2.length ? `<h2>Bestzeiten ${KINDS[k]}</h2><div>${L2.slice(0, 10).map(x => `<button class="rek" data-do="show" data-id="${esc(x.a)}"${acts.some(a => a.id === x.a) ? '' : ' disabled'}><span>${day(x.t)}<small>${x.ms.length} ${x.ms.length === 1 ? 'Runde' : 'Runden'}</small></span><b>${rz(bestZ(x))}</b></button>`).join('')}</div>` : ''; }).join('')}<form id="bahnf" data-id="${esc(b.id)}" class="row eing"><input id="b-name" required maxlength="60" value="${esc(b.name)}" aria-label="Name der Strecke"><button>Umbenennen</button></form><div><button class="txt" style="padding-left:0" data-do="bahnweg" data-id="${esc(b.id)}">Strecke und Zeiten löschen</button></div>`);
}
const bahnListe = () => `<h2>Rennstrecken</h2>${S.bahnen.map(b => { const g = [...b.zeiten].sort((x, y) => bestZ(x) - bestZ(y))[0]; return `<button class="rek" data-do="bahn" data-id="${esc(b.id)}"><span>${esc(b.name)}<small>${g ? KINDS[g.kind] + ', ' + day(g.t) : 'Noch keine Zeit'}</small></span><b>${g ? rz(bestZ(g)) : ''}</b></button>`; }).join('')}<p class="mute" style="margin-top:12px">Für Auto und Motorrad gibt es Zeiten nur auf Rennstrecken. Zeichne deine Runden auf, öffne die Fahrt und tippe auf „Rundenzeiten“.</p>`;
WERKFORM.bahnf = (w, e) => { const b = S.bahnen.find(x => x.id === e.dataset.id); b.name = w('b-name'); save(); bahnBlatt(b.id); draw(); };
Object.assign(CREWDO, {runden: () => runden(cur), bahn: d => bahnBlatt(d.id), bahnweg: (d, b) => { if (!sicher(b, 'Wirklich löschen?')) return; S.bahnen = S.bahnen.filter(x => x.id !== d.id); save(); sheet.close(); draw(); }});
