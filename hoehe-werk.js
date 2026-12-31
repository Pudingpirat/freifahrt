'use strict';
/* Rechnet Relief, Höhenlinien und Höhen aus den Mapterhorn-Kacheln. Läuft im Web Worker, notfalls direkt in der Seite.
   Kachel: 512 x 512 Bildpunkte, Höhe = R * 256 + G + B / 256 - 32768. Punkte g = Bildpunkte im Weltbild der Datenstufe. */
const HoeheWerk = (() => {
  const PX = 512, MAXZ = 12, MERKEN = 28, sp = new Map(); let basis = '';
  const flaeche = (w, h) => { if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(w, h); const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
  async function lesen(z, x, y) {
    const r = await fetch(basis.replace('{z}', z).replace('{x}', x).replace('{y}', y)); if (r.status === 404 || r.status === 204) return null; if (!r.ok) throw Error('Höhe ' + r.status);
    const o = await r.blob(), b = await createImageBitmap(o, {colorSpaceConversion: 'none', premultiplyAlpha: 'none'}).catch(() => createImageBitmap(o)), c = flaeche(PX, PX), g = c.getContext('2d', {willReadFrequently: true}); g.drawImage(b, 0, 0); b.close?.();
    const d = g.getImageData(0, 0, PX, PX).data, H = new Float32Array(PX * PX); for (let i = 0, k = 0; i < H.length; i++, k += 4) H[i] = d[k] * 256 + d[k + 1] + d[k + 2] / 256 - 32768; return H;
  }
  /* null = hier gibt es keine Daten (Meer), Fehler = gerade nicht ladbar */
  function teil(z, x, y) {
    const n = 2 ** z; if (y < 0 || y >= n) return Promise.resolve(null); x = (x % n + n) % n; const k = z + '/' + x + '/' + y; let p = sp.get(k); if (p) sp.delete(k); else { p = lesen(z, x, y); p.catch(() => sp.get(k) === p && sp.delete(k)); }
    sp.set(k, p); if (sp.size > MERKEN) sp.delete(sp.keys().next().value); return p;
  }
  /* Alle Kacheln eines Ausschnitts, damit an den Rändern keine Nähte entstehen */
  async function feld(z, x0, y0, x1, y1) {
    const a = Math.floor(x0 / PX), b = Math.floor(y0 / PX), w = Math.floor(x1 / PX) - a + 1, h = Math.floor(y1 / PX) - b + 1; let luecke = false;
    const T = await Promise.all(Array.from({length: w * h}, (_, i) => teil(z, a + i % w, b + (i / w | 0)).catch(() => { luecke = true; return null; })));
    return {luecke, leer: T.every(t => !t), h: (x, y) => { const t = T[(Math.floor(y / PX) - b) * w + Math.floor(x / PX) - a]; return t ? t[(y & 511) * PX + (x & 511)] : NaN; }};
  }
  const STUFEN = [[0, 118, 168, 120], [100, 152, 190, 122], [200, 190, 208, 128], [400, 224, 214, 134], [700, 222, 184, 112], [1000, 204, 148, 92], [1500, 180, 118, 84], [2000, 168, 128, 116], [2500, 190, 174, 172], [3000, 244, 246, 250]];
  /* Kachel (z, x, y) der Karte: Höhen auf ein Gitter von n Feldern bringen, daraus Relief und Linien malen */
  async function bild({z, x, y, px, relief, linien, farben, dunkel}) {
    const dz = Math.max(0, Math.min(z - 1, MAXZ)), a = PX * 2 ** (dz - z), n = 128, st = a / n, ox = x * a, oy = y * a, m = n + 3, F0 = Math.floor(ox - st - .5) - 1, G0 = Math.floor(oy - st - .5) - 1, F1 = Math.floor(ox + (n + 1) * st - .5) + 2, G1 = Math.floor(oy + (n + 1) * st - .5) + 2;
    const f = await feld(dz, F0, G0, F1, G1); if (f.leer) { if (f.luecke) throw Error('fehlt'); return {bild: null}; }
    /* Weiche Zwischenwerte (kubischer B-Spline), erst waagrecht, dann senkrecht */
    const gew = o => Array.from({length: m}, (_, i) => { const u = o + (i - 1) * st - .5, k = Math.floor(u), t = u - k, q = 1 - t; return [k - 1, q * q * q / 6, (3 * t * t * t - 6 * t * t + 4) / 6, (3 * q * q * q - 6 * q * q + 4) / 6, t * t * t / 6]; });
    const gx = gew(ox), gy = gew(oy), zw = new Float32Array(m * (G1 - G0 + 1)), H = new Float32Array(m * m);
    for (let j = G0; j <= G1; j++) for (let i = 0; i < m; i++) { const [k, p, q, r, s] = gx[i]; zw[(j - G0) * m + i] = f.h(k, j) * p + f.h(k + 1, j) * q + f.h(k + 2, j) * r + f.h(k + 3, j) * s; }
    for (let j = 0; j < m; j++) { const [k, p, q, r, s] = gy[j], o = (k - G0) * m; for (let i = 0; i < m; i++) H[j * m + i] = zw[o + i] * p + zw[o + m + i] * q + zw[o + 2 * m + i] * r + zw[o + 3 * m + i] * s; }
    const c = flaeche(px, px), g = c.getContext('2d'), s = px / n, lat = Math.atan(Math.sinh(Math.PI * (1 - 2 * (y + .5) / 2 ** z)));
    if (relief || farben) {
      const e = n + 1, v = flaeche(e, e), vg = v.getContext('2d'), I = vg.createImageData(e, e), d = I.data, je = 2 * st * 40075016.7 / PX * Math.cos(lat) / 2 ** dz, ueb = 1.4 * 1.25 ** Math.max(0, 14 - z), [kD, kH] = dunkel ? [.75, .3] : [.5, .5];
      for (let j = 0, k = 0; j < e; j++) for (let i = 0; i < e; i++, k += 4) {
        const o = (j + 1) * m + i + 1, h = H[o], dx = (H[o + 1] - H[o - 1]) / je * ueb, dy = (H[o + m] - H[o - m]) / je * ueb; if (!(dx === dx && dy === dy)) continue;
        let R = 0, G = 0, B = 0, A = 0; if (farben) { let u = STUFEN[0]; for (const w of STUFEN) if (h >= w[0]) u = w; [, R, G, B] = u; A = dunkel ? .3 : .45; }
        /* Licht aus Nordwest, 45 Grad hoch. Ebene Flächen bleiben unverändert. */
        if (relief) { const l = (.5 * dx + .5 * dy + .7071) / Math.hypot(dx, dy, 1), t = l < .7071 ? 0 : 255, w = l < .7071 ? Math.min(1, (.7071 - l) / .7071) * kD : (l - .7071) / .2929 * kH, N = w + A * (1 - w); if (N) { R = (t * w + R * A * (1 - w)) / N; G = (t * w + G * A * (1 - w)) / N; B = (t * w + B * A * (1 - w)) / N; } A = N; }
        d[k] = R; d[k + 1] = G; d[k + 2] = B; d[k + 3] = A * 255;
      }
      vg.putImageData(I, 0, 0); g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; g.drawImage(v, -s / 2, -s / 2, e * s, e * s);
    }
    if (linien && z >= 12) hoehenlinien(g, H, m, n, s, z < 14 ? 50 : z < 15 ? 20 : 10, px / 256, dunkel);
    return {bild: c.transferToImageBitmap ? c.transferToImageBitmap() : c, luecke: f.luecke};
  }
  function hoehenlinien(g, H, m, n, s, iv, dpr, dunkel) {
    const L = new Map(), at = (i, j) => H[(j + 1) * m + i + 1], ort = (l, e) => { const j = (e >> 1) / m | 0, i = (e >> 1) % m, a = at(i, j), b = e & 1 ? at(i, j + 1) : at(i + 1, j), t = b === a ? .5 : (l - a) / (b - a); return e & 1 ? [i * s, (j + t) * s] : [(i + t) * s, j * s]; };
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const a = at(i, j), b = at(i + 1, j), c = at(i + 1, j + 1), d = at(i, j + 1), lo = Math.min(a, b, c, d), hi = Math.max(a, b, c, d); if (!(hi > lo)) continue;
      for (let l = (Math.floor(lo / iv) + 1) * iv; l <= hi; l += iv) {
        if (!l) continue; const k = (a >= l) | (b >= l) << 1 | (c >= l) << 2 | (d >= l) << 3; if (!k || k === 15) continue; const o = 2 * (j * m + i), u = o + 2 * m, r = o + 3, w = o + 1, q = L.get(l) || L.set(l, []).get(l);
        const E = {1: [w, o], 2: [o, r], 3: [w, r], 4: [r, u], 5: (a + b + c + d) / 4 >= l ? [o, r, w, u] : [w, o, r, u], 6: [o, u], 7: [w, u], 8: [u, w], 9: [o, u], 10: (a + b + c + d) / 4 >= l ? [w, o, r, u] : [o, r, w, u], 11: [r, u], 12: [w, r], 13: [o, r], 14: [w, o]}[k]; for (let z = 0; z < E.length; z += 2) q.push([E[z], E[z + 1]]);
      }
    }
    const schrift = [], farbe = dunkel ? '196,190,172' : '122,74,32'; g.lineJoin = 'round';
    for (const [l, Q] of L) {
      /* Einzelne Stücke zu Linien verbinden */
      const an = new Map(), weg = new Uint8Array(Q.length), fett = l % (5 * iv) === 0; Q.forEach((q, i) => { for (const e of q) { const v = an.get(e); v ? v.push(i) : an.set(e, [i]); } });
      const lauf = (i, e) => { const P = []; for (;;) { weg[i] = 1; const [a, b] = Q[i]; e = a === e ? b : a; P.push(e); const k = an.get(e).find(q => !weg[q]); if (k === undefined) return P; i = k; } };
      g.beginPath(); for (let i = 0; i < Q.length; i++) { if (weg[i]) continue; const e = Q[i][0], v = lauf(i, e), k = an.get(e).find(q => !weg[q]), r = k === undefined ? [] : lauf(k, e), P = [...r.reverse(), e, ...v].map(q => ort(l, q)); P.forEach((p, q) => q ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); if (fett && P.length > 40) schrift.push([l, P]); }
      g.strokeStyle = `rgba(${farbe},${fett ? .8 : .42})`; g.lineWidth = (fett ? 1.5 : .8) * dpr; g.stroke();
    }
    /* Höhenzahlen: höchstens zwei je Kachel, mit Abstand zum Rand, damit nichts abgeschnitten wird */
    const da = [], R = 26 * dpr, B = n * s - R; g.font = `700 ${11 * dpr}px sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; schrift.sort((a, b) => b[1].length - a[1].length);
    for (const [l, P] of schrift) { if (da.length > 1) break; let b = null; for (let i = 8; i < P.length - 8; i += 3) { const [x, y] = P[i]; if (x < R || y < R || x > B || y > B || da.some(q => Math.hypot(q[0] - x, q[1] - y) < 90 * dpr)) continue; const u = P[i - 8], v = P[i + 8], g1 = Math.hypot(v[0] - u[0], v[1] - u[1]); if (!b || g1 > b.g) b = {x, y, g: g1, w: Math.atan2(v[1] - u[1], v[0] - u[0])}; }
      if (!b || b.g < 18 * dpr) continue; da.push([b.x, b.y]); g.save(); g.translate(b.x, b.y); g.rotate(b.w > Math.PI / 2 ? b.w - Math.PI : b.w < -Math.PI / 2 ? b.w + Math.PI : b.w); g.lineWidth = 3.5 * dpr; g.strokeStyle = dunkel ? 'rgba(18,24,28,.9)' : 'rgba(255,252,242,.92)'; g.strokeText(l, 0, 0); g.fillStyle = `rgb(${farbe})`; g.fillText(l, 0, 0); g.restore(); }
  }
  /* Höhen an Punkten [lat, lon], zwischen den Bildpunkten gemittelt. NaN = keine Daten. */
  async function punkte({P}) {
    const w = PX * 2 ** MAXZ, G = P.map(([la, lo]) => { const s = Math.sin(la * Math.PI / 180); return [(lo + 180) / 360 * w - .5, (.5 - Math.log((1 + s) / (1 - s)) / 4 / Math.PI) * w - .5]; }), O = new Float32Array(P.length).fill(NaN); let i = 0;
    /* Stück für Stück, damit auch lange Routen wenig Speicher brauchen */
    while (i < G.length) { let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, j = i; for (; j < G.length; j++) { const [x, y] = G[j], a = Math.min(x0, x), b = Math.min(y0, y), c = Math.max(x1, x + 1), d = Math.max(y1, y + 1); if (j > i && (c - a > 900 || d - b > 900)) break; x0 = a; y0 = b; x1 = c; y1 = d; }
      const f = await feld(MAXZ, Math.floor(x0), Math.floor(y0), Math.floor(x1), Math.floor(y1)); for (; i < j; i++) { const [x, y] = G[i], a = Math.floor(x), b = Math.floor(y), t = x - a, u = y - b; O[i] = (f.h(a, b) * (1 - t) + f.h(a + 1, b) * t) * (1 - u) + (f.h(a, b + 1) * (1 - t) + f.h(a + 1, b + 1) * t) * u; } }
    return {H: O};
  }
  return {start: b => { basis = b; }, bild, punkte};
})();
if (typeof document === 'undefined') {
  /* Höchstens drei Kacheln gleichzeitig, die neuesten zuerst. Was nicht mehr zu sehen ist, fliegt aus der Schlange. */
  const W = []; let an = 0;
  const los = () => { while (an < 3 && W.length) { an++; tu(W.pop()).finally(() => { an--; los(); }); } }, tu = async d => { try { const r = await HoeheWerk[d.art](d); postMessage({id: d.id, r}, r.bild ? [r.bild] : r.H ? [r.H.buffer] : []); } catch (e) { postMessage({id: d.id, fehler: e.message}); } };
  onmessage = ({data: d}) => { if (d.basis) HoeheWerk.start(d.basis); else if (d.weg) { const i = W.findIndex(w => w.id === d.weg); if (i >= 0) W.splice(i, 1); } else if (d.art === 'punkte') tu(d); else { W.push(d); los(); } };
}
