/* Sprach-Tor: lässt nur durch, wenn gesprochen (auto) oder gedrückt (taste) wird. 40 ms Vorlauf, damit kein Wortanfang fehlt. */
registerProcessor('funk-tor', class extends AudioWorkletProcessor {
  constructor() {
    super(); this.n = Math.round(sampleRate * .04); this.puffer = new Float32Array(this.n); this.i = 0; this.g = 0; this.halte = 0; this.pegel = 0; this.takt = 0; this.auto = true; this.druck = false; this.stumm = false;
    this.port.onmessage = e => Object.assign(this, e.data);
  }
  process([ein], [aus]) {
    const x = ein[0], y = aus[0]; let q = 0; if (x) for (const v of x) q += v * v; q = Math.sqrt(q / 128); this.pegel = Math.max(q, this.pegel * .97);
    if (q > .012) this.halte = sampleRate * .45; else if (q < .006) this.halte -= 128;
    const auf = !this.stumm && (this.auto ? this.halte > 0 : this.druck) ? 1 : 0;
    for (let k = 0; k < y.length; k++) { this.g += (auf - this.g) * (auf ? .004 : .0008); y[k] = this.puffer[this.i] * this.g; this.puffer[this.i] = x ? x[k] : 0; this.i = (this.i + 1) % this.n; }
    if (++this.takt % 60 === 0) this.port.postMessage({auf, pegel: this.pegel}); return true;
  }
});
