'use strict';
/* Routenplaner auf dem Gerät: baut aus den Kartendaten ein Straßennetz und sucht den schnellsten Weg (A*).
   Kennt Einbahnstraßen, aber keine Abbiegeverbote, Sperrungen oder Staus. */
const TEMPO = {motorway: 110, trunk: 85, primary: 65, secondary: 60, tertiary: 50, minor: 28, service: 12};
const KLASSE = {motorway: 0, trunk: 1, primary: 2, secondary: 3, tertiary: 4, minor: 5};
const MAXKM = 30;
function tempoVon(p, art) {
  const c = p.class; if (p.access === 'no' || p.subclass === 'platform') return 0;
  if (art === 'motor') { let v = TEMPO[c] || 0; if (p.ramp && v > 50) v = 50; return v / 3.6; }
  if (c === 'motorway' || c === 'trunk') return 0;
  if (art === 'rad') return p.bicycle === 'no' || p.subclass === 'steps' ? 0 : ({path: p.subclass === 'cycleway' || p.bicycle ? 16 : 8, track: 13, service: 15, minor: 18, tertiary: 17, secondary: 14, primary: 11}[c] || 0) / 3.6;
  return p.foot === 'no' ? 0 : ({path: 5, track: 5, service: 5, minor: 4.9, tertiary: 4.3, secondary: 3.8, primary: 3.4}[c] || 0) / 3.6;
}
class Netz {
  constructor(meter) { this.m = meter; this.ids = new Map(); this.x = []; this.y = []; this.adj = []; this.grad = []; this.eltern = []; this.kA = []; this.kB = []; this.kV = []; this.kO = []; this.kC = []; this.kU = []; }
  finde(i) { while (this.eltern[i] !== i) i = this.eltern[i] = this.eltern[this.eltern[i]]; return i; }
  knoten(X, Y, rand) {
    const key = (a, b) => a * 67108864 + b; let i = this.ids.get(key(X, Y)); if (i !== undefined) return i;
    if (rand) for (let d = -4; d <= 4; d++) { i = this.ids.get(X % 4096 === 0 ? key(X, Y + d) : key(X + d, Y)); if (i !== undefined) return i; }
    i = this.x.length; this.ids.set(key(X, Y), i); this.x.push(X); this.y.push(Y); this.adj.push([]); this.grad.push(0); this.eltern.push(i); return i;
  }
  kante(a, b, v, o, c = 5, u = 0) {
    if (a === b) return; const l = Math.hypot(this.x[a] - this.x[b], this.y[a] - this.y[b]) * this.m;
    if (o !== -1) this.adj[a].push(b, l / v); if (o !== 1) this.adj[b].push(a, l / v);
    this.grad[a]++; this.grad[b]++; this.eltern[this.finde(a)] = this.finde(b); this.kA.push(a); this.kB.push(b); this.kV.push(v); this.kO.push(o); this.kC.push(c); this.kU.push(u);
  }
  kachel(fs, tx, ty, art, fein) {
    const seg = [], ox = tx * 4096, oy = ty * 4096; let li = 0;
    for (const f of fs) {
      if (f.geomType !== 2) continue; const p = f.props, v = tempoVon(p, art); if (!v || (!fein && !['motorway', 'trunk', 'primary', 'secondary', 'tertiary'].includes(p.class))) continue;
      const lvl = p.brunnel === 'bridge' ? p.layer || 1 : p.brunnel === 'tunnel' ? p.layer || -1 : 0, o = art === 'fuss' ? 0 : +p.oneway || 0, kc = (KLASSE[p.class] ?? 6) | (p.ramp ? 8 : 0), u = +(p.brunnel === 'bridge' || p.brunnel === 'tunnel');
      for (const g of f.geom) { li++; for (let i = 1; i < g.length; i++) {
        let {x: ax, y: ay} = g[i - 1], {x: bx, y: by} = g[i], t0 = 0, t1 = 1; const dx = bx - ax, dy = by - ay; let ok = true;
        for (const [q, r] of [[-dx, ax], [dx, 4096 - ax], [-dy, ay], [dy, 4096 - ay]]) { if (q === 0) { if (r < 0) ok = false; } else { const t = r / q; if (q < 0) { if (t > t0) t0 = t; } else if (t < t1) t1 = t; } }
        if (!ok || t0 >= t1) continue;
        seg.push({ax: Math.round(ax + t0 * dx), ay: Math.round(ay + t0 * dy), bx: Math.round(ax + t1 * dx), by: Math.round(ay + t1 * dy), li, lvl, v, o, kc, u, s: null});
      } }
    }
    /* Kreuzungen ohne gemeinsamen Punkt finden und Strecken dort teilen */
    const C = 128, gitter = new Map();
    seg.forEach((s, i) => { for (let x = Math.min(s.ax, s.bx) - 2 >> 7; x <= Math.max(s.ax, s.bx) + 2 >> 7; x++) for (let y = Math.min(s.ay, s.by) - 2 >> 7; y <= Math.max(s.ay, s.by) + 2 >> 7; y++) { const n = Math.max(Math.abs(s.bx - s.ax), Math.abs(s.by - s.ay)); if (n > 2 * C) { const cx = (x + .5) * C, cy = (y + .5) * C, L = Math.hypot(s.bx - s.ax, s.by - s.ay); if (Math.abs((s.bx - s.ax) * (s.ay - cy) - (s.ax - cx) * (s.by - s.ay)) / L > C) continue; } const k = x * 1000 + y, a = gitter.get(k); a ? a.push(i) : gitter.set(k, [i]); } });
    const auf = (px, py, s) => { const dx = s.bx - s.ax, dy = s.by - s.ay, L = dx * dx + dy * dy; if (!L || (px === s.ax && py === s.ay) || (px === s.bx && py === s.by)) return false; const t = Math.max(0, Math.min(1, ((px - s.ax) * dx + (py - s.ay) * dy) / L)); if ((s.ax + t * dx - px) ** 2 + (s.ay + t * dy - py) ** 2 > 4) return false; (s.s ??= []).push([t, px, py]); return true; };
    for (const a of gitter.values()) for (let i = 0; i < a.length; i++) for (let j = i + 1; j < a.length; j++) {
      const s = seg[a[i]], u = seg[a[j]]; if (s.li === u.li || s.lvl !== u.lvl) continue;
      if ((s.ax === u.ax && s.ay === u.ay) || (s.ax === u.bx && s.ay === u.by) || (s.bx === u.ax && s.by === u.ay) || (s.bx === u.bx && s.by === u.by)) continue;
      if (auf(s.ax, s.ay, u) | auf(s.bx, s.by, u) | auf(u.ax, u.ay, s) | auf(u.bx, u.by, s)) continue;
      const rx = s.bx - s.ax, ry = s.by - s.ay, qx = u.bx - u.ax, qy = u.by - u.ay, den = rx * qy - ry * qx; if (!den) continue;
      const t = ((u.ax - s.ax) * qy - (u.ay - s.ay) * qx) / den, w = ((u.ax - s.ax) * ry - (u.ay - s.ay) * rx) / den; if (t <= 0 || t >= 1 || w <= 0 || w >= 1) continue;
      const X = Math.round(s.ax + t * rx), Y = Math.round(s.ay + t * ry); (s.s ??= []).push([t, X, Y]); (u.s ??= []).push([w, X, Y]);
    }
    const rand = (x, y) => x === 0 || y === 0 || x === 4096 || y === 4096, kn = (x, y) => this.knoten(ox + x, oy + y, rand(x, y));
    for (const s of seg) { let a = kn(s.ax, s.ay); if (s.s) for (const [, X, Y] of s.s.sort((p, q) => p[0] - q[0])) { const b = kn(X, Y); this.kante(a, b, s.v, s.o, s.kc, s.u); a = b; } this.kante(a, kn(s.bx, s.by), s.v, s.o, s.kc, s.u); }
  }
  /* nächster Punkt auf einer Straße des größten zusammenhängenden Netzes */
  andocken(X, Y, gross) {
    let b = null, bd = Infinity;
    for (let i = 0; i < this.kA.length; i++) { const a = this.kA[i], c = this.kB[i], ax = this.x[a], ay = this.y[a], dx = this.x[c] - ax, dy = this.y[c] - ay, t = Math.max(0, Math.min(1, ((X - ax) * dx + (Y - ay) * dy) / (dx * dx + dy * dy))), d = (ax + t * dx - X) ** 2 + (ay + t * dy - Y) ** 2; if (d < bd && this.finde(a) === gross) { bd = d; b = {i, t, X: ax + t * dx, Y: ay + t * dy}; } }
    return b && {...b, d: Math.sqrt(bd) * this.m};
  }
  suche(S, T, vmax, motorisiert) {
    /* Abbiegen kostet Zeit, Kehrtwenden fast immer verboten */
    const knick = (a, b, c) => { if (a < 0 || a >= this.x.length || this.grad[b] < 3) return 0; const ux = this.x[b] - this.x[a], uy = this.y[b] - this.y[a], wx = this.x[c] - this.x[b], wy = this.y[c] - this.y[b], k = (ux * wx + uy * wy) / (Math.hypot(ux, uy) * Math.hypot(wx, wy) || 1); return k < -.8 ? 180 : k < .5 ? 8 : 0; };
    const n = this.x.length, zi = n + 1, kost = new Float64Array(n + 2).fill(Infinity), vor = new Int32Array(n + 2).fill(-1), fertig = new Uint8Array(n + 2), H = [], P = [];
    const len = k => Math.hypot(this.x[this.kA[k]] - this.x[this.kB[k]], this.y[this.kA[k]] - this.y[this.kB[k]]) * this.m / this.kV[k];
    const h = i => Math.hypot(this.x[i] - T.X, this.y[i] - T.Y) * this.m / vmax;
    const rein = (f, i) => { let c = H.length; H.push(f); P.push(i); while (c) { const p = c - 1 >> 1; if (H[p] <= f) break; H[c] = H[p]; P[c] = P[p]; c = p; } H[c] = f; P[c] = i; };
    const raus = () => { const r = P[0], f = H.pop(), i = P.pop(); if (H.length) { let c = 0; for (;;) { let k = 2 * c + 1; if (k >= H.length) break; if (k + 1 < H.length && H[k + 1] < H[k]) k++; if (H[k] >= f) break; H[c] = H[k]; P[c] = P[k]; c = k; } H[c] = f; P[c] = i; } return r; };
    const setz = (i, k, v) => { if (k < kost[i]) { kost[i] = k; vor[i] = v; rein(k + (i === zi ? 0 : h(i)), i); } };
    const sl = len(S.i), tl = len(T.i), so = this.kO[S.i], to = this.kO[T.i], ziel = new Map();
    if (S.i === T.i && ((T.t >= S.t && so !== -1) || (T.t < S.t && so !== 1))) setz(zi, Math.abs(T.t - S.t) * sl, n);
    if (so !== -1) setz(this.kB[S.i], (1 - S.t) * sl, n); if (so !== 1) setz(this.kA[S.i], S.t * sl, n);
    if (to !== -1) ziel.set(this.kA[T.i], T.t * tl); if (to !== 1) ziel.set(this.kB[T.i], (1 - T.t) * tl);
    while (H.length) { const i = raus(); if (fertig[i]) continue; fertig[i] = 1; if (i === zi) break; if (ziel.has(i)) setz(zi, kost[i] + ziel.get(i), i); const A = this.adj[i]; for (let k = 0; k < A.length; k += 2) if (!fertig[A[k]]) setz(A[k], kost[i] + A[k + 1] + (motorisiert ? knick(vor[i], i, A[k]) : 0), i); }
    if (kost[zi] === Infinity) return null;
    const w = []; for (let i = vor[zi]; i !== n; i = vor[i]) w.push(i); return {zeit: kost[zi], weg: w.reverse()};
  }
}
async function plane(von, nach, art, url, melde = () => {}, kurvig = false) {
  const luft = dist(von, nach), max = art === 'motor' ? MAXKM : 2 * MAXKM;
  /* Weite oder kurvige Autorouten laufen über das große Straßennetz in fern.js */
  if (art === 'motor' && (luft > 12000 || kurvig) && !FRAMED) try { return await fernPlane(von, nach, art, url, melde, kurvig); } catch (e) { if (luft > max * 1000 && !['Fern', 'nicht erreichbar'].includes(e.message) && !/fetch|network|load/i.test(e.message)) throw e; if (luft > max * 1000) throw Error(e.message === 'Fern' ? `So weit kann ich nur in Deutschland planen, hier bis ${max} km Luftlinie.` : 'Für weite Routen brauche ich einmal Internet, um das Straßennetz zu laden (6 MB).'); }
  if (luft > max * 1000) throw Error(`${art === 'motor' ? 'In dieser Vorschau plane' : 'Zu Fuß und mit dem Rad plane'} ich bis ${max} km Luftlinie.`);
  const A = [zuX(von[1]) / 4096, zuY(von[0]) / 4096], B = [zuX(nach[1]) / 4096, zuY(nach[0]) / 4096], L = Math.hypot(B[0] - A[0], B[1] - A[1]), rd = Math.min(3.5, 1.3 + L * .2), J = [];
  const ab = (x, y) => { const dx = B[0] - A[0], dy = B[1] - A[1], t = L ? Math.max(0, Math.min(1, ((x - A[0]) * dx + (y - A[1]) * dy) / (L * L))) : 0; return Math.hypot(A[0] + t * dx - x, A[1] + t * dy - y); };
  for (let x = Math.floor(Math.min(A[0], B[0]) - rd); x <= Math.max(A[0], B[0]) + rd; x++) for (let y = Math.floor(Math.min(A[1], B[1]) - rd); y <= Math.max(A[1], B[1]) + rd; y++) if (ab(x + .5, y + .5) <= rd + .3) J.push([x, y]);
  const m = 40075016.7 * Math.cos((von[0] + nach[0]) / 2 * Math.PI / 180) / WELT, N = new Netz(m); let fehlt = 0;
  for (let i = 0; i < J.length; i += 8) {
    const T = await Promise.all(J.slice(i, i + 8).map(([x, y]) => kachel(x, y, url, J.length < 80).then(t => t.get('transportation') || [], () => { fehlt++; return []; })));
    T.forEach((fs, k) => { const [x, y] = J[i + k], nah = Math.min(Math.hypot(x + .5 - A[0], y + .5 - A[1]), Math.hypot(x + .5 - B[0], y + .5 - B[1])) < 2.6; N.kachel(fs, x, y, art, art !== 'motor' || L < 6 || nah); });
    melde(Math.min(1, (i + 8) / J.length)); await new Promise(r => setTimeout(r));
  }
  if (!N.kA.length) throw Error(fehlt ? 'Für diese Gegend fehlen Kartendaten. Speichere sie vorher als Offline-Gebiet.' : 'Hier gibt es keine passenden Straßen.');
  const gr = new Map(); let gross = 0, gn = 0; for (let i = 0; i < N.x.length; i++) { const r = N.finde(i), c = (gr.get(r) || 0) + 1; gr.set(r, c); if (c > gn) { gn = c; gross = r; } }
  const S = N.andocken(zuX(von[1]), zuY(von[0]), gross), T = N.andocken(zuX(nach[1]), zuY(nach[0]), gross), e = N.suche(S, T, art === 'motor' ? 110 / 3.6 : art === 'rad' ? 5.1 : 1.4, art === 'motor');
  if (!e || S.d > 1500 || T.d > 1500) throw Error('Keine Route gefunden.' + (fehlt ? ' Es fehlen Kartendaten, speichere die Gegend als Offline-Gebiet.' : ''));
  /* Letzte Zahl: Das Stück bis hierher ist Brücke oder Tunnel (für das Höhenprofil) */
  const U = new Set(), W = e.weg, paar = (a, b) => Math.min(a, b) * 67108864 + Math.max(a, b); N.kU.forEach((u, i) => u && U.add(paar(N.kA[i], N.kB[i]))); const uk = i => i ? +U.has(paar(W[i - 1], W[i])) : N.kU[S.i];
  return routeFertig([[S.X, S.Y, 0], ...W.map((i, k) => [N.x[i], N.y[i], N.grad[i], undefined, 0, uk(k)]), [T.X, T.Y, 0, undefined, 0, N.kU[T.i]]], e.zeit, art, nach, url, fehlt);
}
/* Aus Punkten [X, Y, Zahl der Straßen, Klasse danach, Gabelung] die fertige Route mit Ansagen machen */
async function routeFertig(P, zeit, art, nach, url, fehlt) {
  P = P.filter((p, i, a) => !i || p[0] !== a[i - 1][0] || p[1] !== a[i - 1][1]); if (P.length < 2) P.push([P[0][0] + 1, P[0][1], 0]);
  const pts = P.map(p => zuLL(p[0], p[1])), cum = [0]; for (let i = 1; i < P.length; i++) cum.push(cum[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]) * mpu(P[i][1]));
  const ges = cum.at(-1), punkt = d => { d = Math.max(0, Math.min(ges, d)); let i = 1, o = cum.length - 1; while (i < o) { const h = i + o >> 1; cum[h] < d ? i = h + 1 : o = h; } const t = cum[i] > cum[i - 1] ? (d - cum[i - 1]) / (cum[i] - cum[i - 1]) : 0; return [P[i - 1][0] + t * (P[i][0] - P[i - 1][0]), P[i - 1][1] + t * (P[i][1] - P[i - 1][1])]; };
  const strasse = async (d, ab) => { const [X, Y] = punkt(d); try { const t = await kachel(X / 4096 | 0, Y / 4096 | 0, url); const x = X % 4096, y = Y % 4096; let b = '', bd = 100; for (const f of t.get('transportation_name') || []) { const n = ab ? f.props.ref : f.props.name ? titel(f.props) : f.props.ref; if (!n || (ab && !['motorway', 'trunk'].includes(f.props.class))) continue; for (const g of f.geom) for (let i = 1; i < g.length; i++) { const ax = g[i - 1].x, ay = g[i - 1].y, dx = g[i].x - ax, dy = g[i].y - ay, q = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1))), D = (ax + q * dx - x) ** 2 + (ay + q * dy - y) ** 2; if (D < bd) { bd = D; b = n; } } } return b; } catch { return ''; } };
  const bau = []; P.forEach((p, i) => { if (!i || !p[5]) return; const l = bau.at(-1); if (l && l[1] === cum[i - 1]) l[1] = cum[i]; else bau.push([cum[i - 1], cum[i]]); });
  const schritte = [], weit = art === 'motor' ? 22 : 12;
  for (let i = 1; i < P.length - 1; i++) {
    if (P[i][2] < 3) continue; const v0 = P[i - 1][3], n0 = P[i][3], fern = v0 !== undefined && art === 'motor', haupt = c => c < 2, rampe = c => (c & 8) > 0; const a = punkt(cum[i] - weit), b = punkt(cum[i] + weit); let w = (Math.atan2(b[1] - P[i][1], b[0] - P[i][0]) - Math.atan2(P[i][1] - a[1], P[i][0] - a[0])) * 180 / Math.PI; w = (w + 540) % 360 - 180;
    if (Math.abs(w) < 32) {
      /* Autobahn: Ausfahrten, Auffahrten und Gabelungen sind fast gerade und brauchen eigene Ansagen */
      if (!fern) continue; const g = P[i][4] || 0, fest = haupt(v0) && rampe(n0) ? 'aus' : rampe(v0) && haupt(n0) ? 'auf' : g && (rampe(v0) && rampe(n0) || haupt(v0) && haupt(n0)) ? 'gabel' : ''; if (!fest || (schritte.at(-1)?.fest === fest && cum[i] - schritte.at(-1).d < 150)) continue;
      schritte.push({d: cum[i], w: fest === 'auf' ? 0 : g < 0 ? -30 : 30, fest, seite: g < 0 ? 'links' : 'rechts'}); continue; }
    const s = {d: cum[i], w}, v = schritte.at(-1); if (v && s.d - v.d < 18) { if (Math.abs(w) > Math.abs(v.w)) schritte[schritte.length - 1] = s; } else schritte.push(s);
  }
  const text = async s => { if (s.text) return; s.text = '…'; const n = await strasse(s.d + (s.fest ? 90 : weit * 1.3), !!s.fest && s.fest !== 'aus'), r = s.w > 0 ? 'rechts' : 'links', a = Math.abs(s.w); s.text = (s.fest === 'aus' ? 'Ausfahrt ' + s.seite + ' nehmen' : s.fest === 'auf' ? 'Auffahren' : s.fest ? s.seite[0].toUpperCase() + s.seite.slice(1) + ' halten' : a > 165 ? 'Wenden' : a < 55 ? 'Leicht ' + r + ' halten' : a > 125 ? 'Scharf ' + r + ' abbiegen' : r[0].toUpperCase() + r.slice(1) + ' abbiegen') + (n ? ': ' + n : ''); };
  /* Straßennamen: mit gespeicherter Karte sofort alle, sonst nur die nächsten, der Rest unterwegs */
  const namen = async (von, bis) => { const O = schritte.slice(von, bis).filter(s => !s.text); for (let i = 0; i < O.length; i += 6) await Promise.all(O.slice(i, i + 6).map(text)); };
  schritte.push({d: ges, w: 0, text: 'Ziel erreicht', ziel: true});
  await namen(0, Pk.da.size > 5 ? 400 : 15);
  return {pts, cum, bau, namen, text, laenge: ges, zeit: zeit * (art === 'motor' ? 1.2 : 1), schritte, via: [], start: await strasse(Math.min(30, ges / 2)), art, nach, fehlt};
}
