'use strict';
/* Lange Routen, kurvige Strecken und Rundtouren. Grundlage ist strassen.bin: alle Straßen von der Autobahn bis zur
   Kreisstraße in Deutschland als fertiges Netz. Um Start und Ziel kommen die kleinen Straßen aus den Kartendaten dazu. */
const Fe = {netz: null, blob: null};
const mpu = y => 40075016.7 / WELT / Math.cosh(Math.PI * (1 - 2 * y / WELT)), FTEMPO = [110, 85, 65, 60, 50, 28, 12];
async function strassenHolen() {
  await Pk.bereit; if (Fe.blob) return Fe.blob; if (PFRAME) throw Error('Vorschau');
  const alt = await pkOp('readonly', s => s.get('strassen')).catch(() => null); if (alt?.b) return Fe.blob = alt.b;
  const r = await fetch(PURL + 'strassen.bin', {cache: 'no-store'}); if (!r.ok) throw Error('nicht erreichbar'); const b = new Blob([await r.arrayBuffer()]); pkOp('readwrite', s => s.put({v: 0, b}, 'strassen')).catch(() => {}); return Fe.blob = b;
}
function strassenLesen(a) {
  let p = 0; const v = () => { let r = 0, s = 0, c; do { c = a[p++]; r |= (c & 127) << s; s += 7; } while (c > 127); return r >>> 0; }, z = () => { const x = v(); return x >>> 1 ^ -(x & 1); };
  const n = v(), m = v(), X = new Int32Array(n), Y = new Int32Array(n), A = new Int32Array(m), B = new Int32Array(m), C = new Uint8Array(m), K = new Uint8Array(m), O = new Int8Array(m), L = new Float32Array(m), G = new Uint32Array(m), W0 = new Float32Array(m), W1 = new Float32Array(m);
  let x = 0, y = 0; for (let i = 0; i < n; i++) { x += z(); y += z(); X[i] = x * 8; Y[i] = y * 8; }
  let q = 0; for (let e = 0; e < m; e++) { q += v(); A[e] = q; const b = B[e] = q + z(), c = a[p++]; C[e] = c & 15; O[e] = (c >> 4) - 1; K[e] = a[p++]; L[e] = v(); G[e] = p; let k = v(), px = X[q], py = Y[q], lx = px, ly = py, w = null; while (k--) { px += z() * 8; py += z() * 8; w ??= Math.atan2(py - ly, px - lx); lx = px; ly = py; if (k) { /* nur der letzte Punkt zählt */ } } W0[e] = w ?? Math.atan2(Y[b] - ly, X[b] - lx); W1[e] = Math.atan2(Y[b] - ly, X[b] - lx); }
  return {a, n, m, X, Y, A, B, C, K, O, L, G, W0, W1};
}
const strassen = () => Fe.netz ??= strassenHolen().then(auspacken).then(strassenLesen).catch(e => { Fe.netz = null; throw e; });
/* Stützpunkte einer Kante, in Fahrtrichtung */
function linieVon(N, e, vor) { const o = [N.X[N.A[e]], N.Y[N.A[e]]], a = N.a; let p = N.G[e]; const v = () => { let r = 0, s = 0, c; do { c = a[p++]; r |= (c & 127) << s; s += 7; } while (c > 127); return r >>> 0; }, z = () => { const x = v(); return x >>> 1 ^ -(x & 1); }; let k = v(), x = o[0], y = o[1]; while (k--) { x += z() * 8; y += z() * 8; o.push(x, y); } o.push(N.X[N.B[e]], N.Y[N.B[e]]); if (vor) return o; const r = []; for (let i = o.length - 2; i >= 0; i -= 2) r.push(o[i], o[i + 1]); return r; }

/* Kosten je Straße: schnell = Zeit, kurvig = Autobahn meiden, Kurven belohnen */
const KMIN = .55, kurvF = (c, k) => { const s = c & 7; return s === 0 ? 5 : s === 1 ? 3 : (s === 2 ? 1.45 : s === 3 ? 1.1 : 1) * (1.5 - .95 * Math.min(1, k * 4 / 320)); };
/* Suchnetz aus dem großen Netz (nur was die Prüfung erlaubt) und kleinen Netzen um Start und Ziel */
class Graph {
  constructor(gross, erlaubt, kleine, kurvig, motorisiert = true) {
    const F = [], g0 = gross ? gross.n : 0; this.g = gross; this.kl = kleine; this.kurvig = kurvig; this.motor = motorisiert; let n = g0; this.ab = kleine.map(k => { const s = n; n += k.x.length; return s; });
    const T = gross ? [] : null; if (gross) { const {A, B, C, O, L, K} = gross; for (let e = 0; e < gross.m; e++) if (erlaubt(e)) T.push(e); }
    this.dock = []; this.n0 = n; const V = [], Z = [], D = [], KO = [], U = [], W = [], E = [], arc = (v, z, t, k, u, w, e) => { V.push(v); Z.push(z); D.push(t); KO.push(k); U.push(u); W.push(w); E.push(e); };
    if (gross) { const {A, B, C, O, L, K, W0, W1} = gross; for (const e of T) { const c = C[e], v = Math.min(FTEMPO[c & 7], c & 8 ? 50 : 200) / 3.6, t = L[e] / v, k = kurvig ? t * kurvF(c, K[e]) : t; if (O[e] >= 0) arc(A[e], B[e], t, k, W0[e], W1[e], 2 * e); if (O[e] <= 0) arc(B[e], A[e], t, k, W1[e] + Math.PI, W0[e] + Math.PI, 2 * e + 1); } }
    this.kE = []; let en = gross ? 2 * gross.m : 0;
    kleine.forEach((N, j) => { const s = this.ab[j]; this.kE.push(en); for (let k = 0; k < N.kA.length; k++) { const a = N.kA[k], b = N.kB[k], t = Math.hypot(N.x[a] - N.x[b], N.y[a] - N.y[b]) * N.m / N.kV[k], w = Math.atan2(N.y[b] - N.y[a], N.x[b] - N.x[a]), ko = kurvig ? t * 1.3 : t; if (N.kO[k] !== -1) arc(s + a, s + b, t, ko, w, w, en + 2 * k); if (N.kO[k] !== 1) arc(s + b, s + a, t, ko, w + Math.PI, w + Math.PI, en + 2 * k + 1); } en += 2 * N.kA.length; });
    /* Übergänge: gleiche Kreuzung in beiden Netzen */
    if (gross) kleine.forEach((N, j) => { const gi = new Map(), s = this.ab[j]; let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity; for (let i = 0; i < N.x.length; i++) { const k = (N.x[i] >> 5) * 4194304 + (N.y[i] >> 5), l = gi.get(k); l ? l.push(i) : gi.set(k, [i]); if (N.x[i] < x0) x0 = N.x[i]; if (N.x[i] > x1) x1 = N.x[i]; if (N.y[i] < y0) y0 = N.y[i]; if (N.y[i] > y1) y1 = N.y[i]; }
      for (let i = 0; i < gross.n; i++) { const X = gross.X[i], Y = gross.Y[i]; if (X < x0 - 20 || X > x1 + 20 || Y < y0 - 20 || Y > y1 + 20) continue; let b = -1, bd = 20 * 20; for (let x = X - 20 >> 5; x <= X + 20 >> 5; x++) for (let y = Y - 20 >> 5; y <= Y + 20 >> 5; y++) for (const k of gi.get(x * 4194304 + y) || []) { const d = (N.x[k] - X) ** 2 + (N.y[k] - Y) ** 2; if (d < bd) { bd = d; b = k; } } if (b >= 0) { arc(i, s + b, 1, 1, NaN, NaN, -1); arc(s + b, i, 1, 1, NaN, NaN, -1); } } });
    this.L = {V, Z, D, KO, U, W, E}; this.n = n;
  }
  /* Punkt auf einer kleinen Straße als neuen Knoten einfügen */
  andocken(j, X, Y) {
    const N = this.kl[j]; if (this.gr === undefined) this.gr = []; const gr = this.gr[j] ??= (() => { const m = new Map(); let g = 0, b = 0; for (let i = 0; i < N.x.length; i++) { const r = N.finde(i), c = (m.get(r) || 0) + 1; m.set(r, c); if (c > b) { b = c; g = r; } } return g; })();
    const p = N.andocken(X, Y, gr); if (!p) return null; const i = this.n++, s = this.ab[j], a = N.kA[p.i], b = N.kB[p.i], o = N.kO[p.i], t = Math.hypot(N.x[a] - N.x[b], N.y[a] - N.y[b]) * N.m / N.kV[p.i], w = Math.atan2(N.y[b] - N.y[a], N.x[b] - N.x[a]), L = this.L, e = this.kE[j] + 2 * p.i, arc = (v, z, t, w) => { L.V.push(v); L.Z.push(z); L.D.push(t); L.KO.push(t); L.U.push(w); L.W.push(w); L.E.push(-2 - e); };
    if (o !== -1) { arc(i, s + b, (1 - p.t) * t, w); arc(s + a, i, p.t * t, w); } if (o !== 1) { arc(i, s + a, p.t * t, w + Math.PI); arc(s + b, i, (1 - p.t) * t, w + Math.PI); } this.dock.push([p.X, p.Y]); return {i, d: p.d, X: p.X, Y: p.Y};
  }
  fertig() { const L = this.L, m = L.V.length, n = this.n, S = this.S = new Int32Array(n + 1); for (const v of L.V) S[v + 1]++; for (let i = 0; i < n; i++) S[i + 1] += S[i]; const p = S.slice(), R = this.R = {V: new Int32Array(m), Z: new Int32Array(m), D: new Float32Array(m), KO: new Float32Array(m), U: new Float32Array(m), W: new Float32Array(m), E: new Int32Array(m)}; for (let k = 0; k < m; k++) { const q = p[L.V[k]]++; for (const f in R) R[f][q] = L[f][k]; } this.L = null; return this; }
  ort(i) { if (i < (this.g?.n || 0)) return [this.g.X[i], this.g.Y[i]]; if (i >= this.n0) return this.dock[i - this.n0]; let j = this.ab.length - 1; while (this.ab[j] > i) j--; return [this.kl[j].x[i - this.ab[j]], this.kl[j].y[i - this.ab[j]]]; }
  knoten(i) { if (i < (this.g?.n || 0)) return true; if (i >= this.n0) return false; let j = this.ab.length - 1; while (this.ab[j] > i) j--; return this.kl[j].grad[i - this.ab[j]] > 2; }
  /* A*. benutzt: Kanten, die in der Tour schon vorkamen, werden teuer */
  suche(s, z, benutzt = null, vmax = 110 / 3.6) {
    const {S, R} = this, n = this.n, ko = new Float64Array(n).fill(Infinity), vor = new Int32Array(n).fill(-1), fe = new Uint8Array(n), W = new Float32Array(n).fill(NaN), [zx, zy] = this.ort(z), f = mpu(zy) * .94 / vmax * (this.kurvig ? KMIN : 1), H = [], P = [], g = this.g, gn = g?.n || 0, mot = this.motor;
    const h = i => { let x, y; if (i < gn) { x = g.X[i]; y = g.Y[i]; } else [x, y] = this.ort(i); return Math.hypot(x - zx, y - zy) * f; };
    const rein = (k, i) => { let c = H.length; H.push(k); P.push(i); while (c) { const p = c - 1 >> 1; if (H[p] <= k) break; H[c] = H[p]; P[c] = P[p]; c = p; } H[c] = k; P[c] = i; };
    const raus = () => { const r = P[0], k = H.pop(), i = P.pop(); if (H.length) { let c = 0; for (;;) { let q = 2 * c + 1; if (q >= H.length) break; if (q + 1 < H.length && H[q + 1] < H[q]) q++; if (H[q] >= k) break; H[c] = H[q]; P[c] = P[q]; c = q; } H[c] = k; P[c] = i; } return r; };
    ko[s] = 0; rein(h(s), s); let ex = 0;
    while (H.length) { const i = raus(); if (fe[i]) continue; fe[i] = 1; ex++; if (i === z) break; const w = W[i], kreuz = this.knoten(i);
      for (let k = S[i]; k < S[i + 1]; k++) { const j = R.Z[k]; if (fe[j]) continue; let c = R.KO[k]; const u = R.U[k]; if (u === u && w === w && kreuz) { const q = Math.cos(u - w); if (q < -.8) c += mot ? 180 : 8; else if (mot && q < .5) c += 8; } if (benutzt && R.E[k] >= 0 && benutzt.has(R.E[k] >> 1)) c = c * 6 + 30; c += ko[i]; if (c < ko[j]) { ko[j] = c; vor[j] = k; W[j] = u === u ? R.W[k] : w; rein(c + h(j), j); } } }
    if (ko[z] === Infinity) return null; const weg = []; for (let i = z; i !== s;) { const k = vor[i]; weg.push(k); i = R.V[k]; } weg.reverse(); return {weg, ex, s, z};
  }
  /* Kanten zu Punkten [X, Y, Kreuzung, Klasse danach, Hinweis] */
  punkte(weg) {
    const {S, R} = this, P = []; let zeit = 0, letzte = NaN; const eck = 2 * (this.g?.m || 0);
    for (const k of weg) { zeit += R.D[k]; const e = R.E[k]; if (e === -1) continue; let kc, q, bk = 0;
      if (e >= 0 && e < eck) { q = linieVon(this.g, e >> 1, !(e & 1)); kc = this.g.C[e >> 1]; } else { q = [...this.ort(R.V[k]), ...this.ort(R.Z[k])]; const x = e < 0 ? -2 - e : e; let j = this.kE.length - 1; while (this.kE[j] > x) j--; kc = this.kl[j].kC[x - this.kE[j] >> 1]; bk = this.kl[j].kU[x - this.kE[j] >> 1]; }
      /* Gabelung: Wohin geht es, wenn auch andere Fahrbahnen fast geradeaus führen? */
      let seite = 0; const i = R.V[k], u = R.U[k]; if (this.motor && letzte === letzte && this.knoten(i)) for (let a = S[i]; a < S[i + 1]; a++) if (a !== k && R.E[a] >= 0 && R.U[a] === R.U[a] && Math.cos(R.U[a] - letzte) > .6 && Math.cos(R.U[a] - u) < .99999) { const c = R.E[a] < eck ? this.g.C[R.E[a] >> 1] : 9; if ((c & 7) < 6 && ((kc & 8) || !(c & 8))) seite = Math.sign(Math.sin(u - R.U[a])) || seite; }
      const [X, Y] = [q[0], q[1]], l = P.at(-1); if (l && Math.abs(l[0] - X) < 24 && Math.abs(l[1] - Y) < 24) { l[2] = this.knoten(i) ? 3 : l[2]; l[3] = kc; l[4] = seite; } else P.push([X, Y, this.knoten(i) ? 3 : 0, kc, seite]);
      for (let a = 2; a < q.length; a += 2) P.push([q[a], q[a + 1], 0, kc, 0, bk]); letzte = R.W[k]; }
    return {P, zeit};
  }
}
/* Kleine Straßen im Umkreis (in Kacheln) laden */
async function kleinNetz(X, Y, rk, art, url, melde = () => {}) {
  const cx = X / 4096, cy = Y / 4096, N = new Netz(mpu(Y)), J = []; let fehlt = 0; for (let x = Math.floor(cx - rk); x <= cx + rk; x++) for (let y = Math.floor(cy - rk); y <= cy + rk; y++) if (Math.hypot(x + .5 - cx, y + .5 - cy) <= rk + .3) J.push([x, y]);
  for (let i = 0; i < J.length; i += 8) { const T = await Promise.all(J.slice(i, i + 8).map(([x, y]) => kachel(x, y, url, J.length < 80).then(t => t.get('transportation') || [], () => { fehlt++; return []; }))); T.forEach((fs, k) => N.kachel(fs, ...J[i + k], art, true)); melde(Math.min(1, (i + 8) / J.length)); await new Promise(r => setTimeout(r)); }
  N.fehlt = fehlt; return N;
}
async function fernPlane(von, nach, art, url, melde, kurvig) {
  const g = await strassen(), sx = zuX(von[1]), sy = zuY(von[0]), zx = zuX(nach[1]), zy = zuY(nach[0]), m = mpu((sy + zy) / 2), luft = Math.hypot(sx - zx, sy - zy) * m; melde(.1);
  const nah = (x, y) => { let b = Infinity; for (let i = 0; i < g.n; i++) { const d = Math.abs(g.X[i] - x) + Math.abs(g.Y[i] - y); if (d < b) b = d; } return b * m; }; if (nah(sx, sy) > 15000 || nah(zx, zy) > 15000) throw Error('Fern');
  const NS = await kleinNetz(sx, sy, 2.8, art, url, f => melde(.1 + f * .35)), NZ = await kleinNetz(zx, zy, 2.8, art, url, f => melde(.45 + f * .35)); if (!NS.kA.length || !NZ.kA.length) throw Error('Für Start oder Ziel fehlen Kartendaten. Lade die Karte einmal im WLAN.');
  /* Kleinere Straßen nur in der Nähe von Start und Ziel, alles in einer Ellipse um die Luftlinie */
  const grenze = [Infinity, Infinity, Infinity, kurvig ? 2e5 : 7e4, kurvig ? 9e4 : 3e4], bauch = luft * 1.3 + 4e4;
  const G0 = new Graph(g, e => { const i = g.A[e], a = Math.hypot(g.X[i] - sx, g.Y[i] - sy) * m, b = Math.hypot(g.X[i] - zx, g.Y[i] - zy) * m; return a + b < bauch && Math.min(a, b) < grenze[g.C[e] & 7]; }, [NS, NZ], kurvig), S = G0.andocken(0, sx, sy), T = G0.andocken(1, zx, zy);
  if (!S || !T || S.d > 1500 || T.d > 1500) throw Error('Keine Route gefunden. Start oder Ziel liegt zu weit weg von einer Straße.'); G0.fertig(); melde(.9); await new Promise(r => setTimeout(r));
  const w = G0.suche(S.i, T.i); if (!w) throw Error('Keine Straßenverbindung gefunden. Vielleicht liegt eine Fähre oder ein Autozug dazwischen.'); const {P, zeit} = G0.punkte(w.weg); return routeFertig(P, zeit, art, nach, url, NS.fehlt + NZ.fehlt);
}
/* Mehrere Abschnitte mit Zwischenstopps zu einer Route verbinden */
async function planeAlle(von, via, nach, art, url, melde = () => {}, kurvig = false) {
  const Q = [...via.map(v => [v.la, v.lo]), nach]; let R0 = null, a = von;
  for (let i = 0; i < Q.length; i++) { const p = await plane(a, Q[i], art, url, f => melde((i + f) / Q.length), kurvig); a = Q[i];
    if (i < Q.length - 1) { const v = via[i], z = p.schritte.at(-1); z.ziel = false; z.stopp = true; z.text = 'Zwischenstopp' + (v.name ? ': ' + v.name : ''); if (v.leise) p.schritte.pop(); p.via = [{...v, d: p.laenge}]; } else p.via = [];
    if (!R0) R0 = p; else { const o = R0.laenge; R0.pts.push(...p.pts); R0.cum.push(...p.cum.map(d => d + o)); R0.bau.push(...p.bau.map(b => b.map(d => d + o))); R0.schritte.push(...p.schritte.map(s => ({...s, d: s.d + o}))); R0.via.push(...p.via.map(v => ({...v, d: v.d + o}))); R0.laenge += p.laenge; R0.zeit += p.zeit; R0.fehlt += p.fehlt; R0.nach = p.nach; } }
  R0.kurvig = kurvig; return R0;
}
/* Rundtour: Kreis durch mehrere Richtungen probieren, Länge anpassen, die schönste behalten */
async function rundtour(von, km1, art, url, melde = () => {}, wahl = 0) {
  const X = zuX(von[1]), Y = zuY(von[0]), m = mpu(Y), L = km1 * 1000, mot = art === 'motor', r0 = L / 2 / Math.PI / 1.35, g = mot ? await strassen() : null, rad = Math.min(2.8, 40);
  const NS = await kleinNetz(X, Y, mot ? rad : Math.min(9, (2.6 * r0 + 600) / (4096 * m)), art, url, f => melde(f * .5)); if (!NS.kA.length) throw Error('Hier fehlen Kartendaten. Lade die Karte einmal im WLAN.');
  const weit = 2.8 * r0 + 8000, G0 = new Graph(g, e => { const i = g.A[e]; return Math.hypot(g.X[i] - X, g.Y[i] - Y) * m < weit; }, [NS], mot, mot), S = G0.andocken(0, X, Y); if (!S || S.d > 1500) throw Error('Hier ist keine passende Straße in der Nähe.'); G0.fertig();
  const gr = G0.gr[0], ecke = (x, y) => { let b = -1, bd = Infinity; if (g) { for (let i = 0; i < g.n; i++) { if (G0.S[i + 1] - G0.S[i] < 2) continue; const d = (g.X[i] - x) ** 2 + (g.Y[i] - y) ** 2; if (d < bd) { bd = d; b = i; } } } else for (let i = 0; i < NS.x.length; i += 3) { if (NS.finde(i) !== gr) continue; const d = (NS.x[i] - x) ** 2 + (NS.y[i] - y) ** 2; if (d < bd) { bd = d; b = i; } } return b; };
  const laenge = weg => { let l = 0; for (const k of weg) { const e = G0.R.E[k]; if (e >= 0 && g && e < 2 * g.m) l += g.L[e >> 1]; else if (e !== -1) { const a = G0.ort(G0.R.V[k]), b = G0.ort(G0.R.Z[k]); l += Math.hypot(a[0] - b[0], a[1] - b[1]) * m; } } return l; }, T = [], zufall = Math.random() * 6.28;
  for (let v = 0; v < 8; v++) { const b = zufall + v * Math.PI / 4, dr = v % 2 ? 1 : -1; let r = r0, bester = null;
    for (let i = 0; i < 4; i++) { const c = [X + Math.cos(b) * r / m, Y + Math.sin(b) * r / m], E = [1, 2, 3].map(k => ecke(c[0] - Math.cos(b + dr * k * Math.PI / 2) * r / m, c[1] - Math.sin(b + dr * k * Math.PI / 2) * r / m)), nutz = new Set(); let a = S.i, weg = [], ok = true;
      for (const z of [...E, S.i]) { if (z === a) continue; const w = G0.suche(a, z, nutz, mot ? 110 / 3.6 : art === 'rad' ? 5.1 : 1.4); if (!w) { ok = false; break; } for (const k of w.weg) if (G0.R.E[k] >= 0) nutz.add(G0.R.E[k] >> 1); weg.push(...w.weg); a = z; } if (!ok) break;
      const l = laenge(weg), f = l / L; if (!bester || Math.abs(f - 1) < Math.abs(bester.f - 1)) bester = {weg, l, f}; if (Math.abs(f - 1) < .06) break; r *= Math.max(.5, Math.min(1.8, 1 / f)); }
    if (bester && Math.abs(bester.f - 1) < .3) T.push(bester); melde(.5 + (v + 1) / 16); await new Promise(r => setTimeout(r)); }
  if (!T.length) throw Error('Hier finde ich keine Rundtour in dieser Länge. Versuch eine andere Länge.');
  /* Bewertung: Kurven, neue Karte, wenig doppelt, passende Länge */
  for (const t of T) { const {P, zeit} = G0.punkte(t.weg); t.P = P; t.zeit = zeit; let kv = 0, neu1 = 0, n = 0, dop = 0, um = new Set(), al = null; for (let i = 1; i < P.length; i++) { const w = Math.atan2(P[i][1] - P[i - 1][1], P[i][0] - P[i - 1][0]); if (al !== null) kv += Math.abs(Math.atan2(Math.sin(w - al), Math.cos(w - al))); al = w; }
    for (const k of t.weg) { const e = G0.R.E[k] >> 1; if (G0.R.E[k] < 0) continue; const o = G0.ort(G0.R.Z[k]), [c] = cells([zuLL(...o)]); n++; if (!seen.has(c)) neu1++; if (um.has(e)) dop++; um.add(e); }
    t.kurven = kv * 180 / Math.PI / (t.l / 1000); t.neu = n ? neu1 / n : 0; t.dop = n ? dop / n : 0; t.note = Math.min(1, t.kurven / 260) * (mot ? 1.2 : .3) + t.neu * .8 - t.dop * 3 - Math.abs(t.f - 1) * 2; }
  T.sort((a, b) => b.note - a.note); const t = T[wahl % T.length], p = await routeFertig(t.P, t.zeit, art, von, url, NS.fehlt);
  /* Zwischenpunkte, damit die Tour nach einem Umweg weitergeht */
  p.via = [1, 2, 3, 4, 5, 6, 7].map(i => { const d = p.laenge * i / 8, [q] = stelle(p, d); return {la: q[0], lo: q[1], name: '', leise: true, d}; }); p.tour = {km: km1, zahl: T.length, kurven: t.kurven, neu: t.neu}; p.kurvig = mot; return p;
}
