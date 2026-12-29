/* TRÒN voice — finds where the singing is, and where each sung word starts, in a full mix.
   features(): 50 frames a second from 22.05 kHz stereo: 64 log-mel bands of the centre (L+R)
   standardised per song, plus 32 bands of how much louder the centre is than the sides
   (singers are mixed in the centre). net(): a small dilated 1-D convolution network trained on
   songs with word-level timing; it gives, per frame, the chance that someone is singing and
   the chance that a new word starts. Weights are loaded with load(). */
(function (root) {
  'use strict';
  const SR = 22050, N = 1024, HOP = 441, FPS = SR / HOP, NM = 64, NS = 32, NF = NM + NS;
  const yieldNow = () => new Promise(r => setTimeout(r, 0));
  let FFT = null, WIN = null, FB_M = null, FB_S = null;
  function makeFFT(n) { // radix-2, in place, Float64Array re/im
    const lev = Math.log2(n) | 0, rev = new Uint32Array(n), cos = new Float64Array(n / 2), sin = new Float64Array(n / 2);
    for (let i = 0; i < n; i++) { let x = i, r = 0; for (let b = 0; b < lev; b++) { r = (r << 1) | (x & 1); x >>= 1; } rev[i] = r; }
    for (let i = 0; i < n / 2; i++) { cos[i] = Math.cos(2 * Math.PI * i / n); sin[i] = Math.sin(2 * Math.PI * i / n); }
    return (re, im) => {
      for (let i = 0; i < n; i++) { const j = rev[i]; if (j > i) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
      for (let size = 2; size <= n; size <<= 1) {
        const half = size >> 1, step = n / size;
        for (let i = 0; i < n; i += size) for (let j = i, k = 0; j < i + half; j++, k += step) {
          const l = j + half, tr = re[l] * cos[k] + im[l] * sin[k], ti = -re[l] * sin[k] + im[l] * cos[k];
          re[l] = re[j] - tr; im[l] = im[j] - ti; re[j] += tr; im[j] += ti;
        }
      }
    };
  }
  const hz2mel = f => 2595 * Math.log10(1 + f / 700), mel2hz = m => 700 * (Math.pow(10, m / 2595) - 1);
  function melBank(nb, lo, hi) { // sparse triangular filters over the N/2+1 bins
    const m0 = hz2mel(lo), m1 = hz2mel(hi), pts = []; for (let i = 0; i < nb + 2; i++) pts.push(mel2hz(m0 + (m1 - m0) * i / (nb + 1)) * N / SR);
    const out = [];
    for (let b = 0; b < nb; b++) {
      const a = pts[b], c = pts[b + 1], d = pts[b + 2], ks = [], ws = [];
      for (let k = Math.max(1, Math.floor(a)); k <= Math.min(N / 2, Math.ceil(d)); k++) {
        const w = k < c ? (k - a) / (c - a) : (d - k) / (d - c); if (w > 0) { ks.push(k); ws.push(w); }
      }
      if (!ks.length) { ks.push(Math.round(c)); ws.push(1); }
      out.push({ k: Int16Array.from(ks), w: Float32Array.from(ws) });
    }
    return out;
  }
  function init() {
    if (FFT) return;
    FFT = makeFFT(N); WIN = new Float64Array(N); for (let i = 0; i < N; i++) WIN[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / N);
    FB_M = melBank(NM, 80, 8000); FB_S = melBank(NS, 80, 8000);
  }
  // L, R: Float32Array at 22050 Hz (R may be null for mono). Returns { x: Float32Array T*NF, T, fps }
  async function features(L, R, opt = {}) {
    init();
    const n = L.length, T = Math.max(1, Math.floor((n - N) / HOP) + 1), x = new Float32Array(T * NF);
    const re = new Float64Array(N), im = new Float64Array(N), pM = new Float64Array(N / 2 + 1), pS = new Float64Array(N / 2 + 1);
    const lm = new Float32Array(T * NM), ls = new Float32Array(T * NS), lm2 = new Float32Array(NS);
    for (let t = 0; t < T; t++) {
      const o = t * HOP;
      // one complex FFT carries both: z = mid + i*side
      for (let i = 0; i < N; i++) { const l = L[o + i] || 0, r = R ? (R[o + i] || 0) : l; re[i] = 0.5 * (l + r) * WIN[i]; im[i] = 0.5 * (l - r) * WIN[i]; }
      FFT(re, im);
      for (let k = 0; k <= N / 2; k++) {
        const j = (N - k) % N, ar = re[k], ai = im[k], br = re[j], bi = im[j];
        const mr = 0.5 * (ar + br), mi = 0.5 * (ai - bi), sr = 0.5 * (ai + bi), si = 0.5 * (br - ar);
        pM[k] = mr * mr + mi * mi; pS[k] = sr * sr + si * si;
      }
      for (let b = 0; b < NM; b++) { const f = FB_M[b]; let s = 0; for (let q = 0; q < f.k.length; q++) s += pM[f.k[q]] * f.w[q]; lm[t * NM + b] = Math.log(s + 1e-9); }
      for (let b = 0; b < NS; b++) { const f = FB_S[b]; let s = 0, m = 0; for (let q = 0; q < f.k.length; q++) { s += pS[f.k[q]] * f.w[q]; m += pM[f.k[q]] * f.w[q]; } ls[t * NS + b] = Math.log(s + 1e-9); lm2[b] = Math.log(m + 1e-9); }
      for (let b = 0; b < NS; b++) { const d = lm2[b] - ls[t * NS + b]; x[t * NF + NM + b] = (Math.max(-2, Math.min(8, d)) - 3) / 3; }
      if (opt.yield && t % 1500 === 0) { if (opt.onProgress) opt.onProgress(0.8 * t / T); await yieldNow(); }
    }
    // per-song standardisation of the centre bands (level and EQ do not matter, changes over time do)
    for (let b = 0; b < NM; b++) {
      let s = 0, q = 0; for (let t = 0; t < T; t++) s += lm[t * NM + b]; const mu = s / T;
      for (let t = 0; t < T; t++) { const d = lm[t * NM + b] - mu; q += d * d; } const sd = Math.sqrt(q / T) || 1;
      for (let t = 0; t < T; t++) x[t * NF + b] = (lm[t * NM + b] - mu) / sd;
    }
    return { x, T, fps: FPS };
  }

  // ---- network: dilated conv1d stack, ReLU, 1x1 head with two outputs (sigmoid) ----
  let NET = null;
  function b64f32(s) { const bin = typeof atob === 'function' ? atob(s) : Buffer.from(s, 'base64').toString('binary'); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return new Float32Array(u.buffer); }
  function f16tof32(h) { const s = (h & 0x8000) ? -1 : 1, e = (h >> 10) & 31, f = h & 1023; return e === 0 ? s * Math.pow(2, -14) * f / 1024 : e === 31 ? (f ? NaN : s * Infinity) : s * Math.pow(2, e - 15) * (1 + f / 1024); }
  function b64f16(s) { const bin = typeof atob === 'function' ? atob(s) : Buffer.from(s, 'base64').toString('binary'); const out = new Float32Array(bin.length / 2); for (let i = 0; i < out.length; i++) out[i] = f16tof32(bin.charCodeAt(2 * i) | (bin.charCodeAt(2 * i + 1) << 8)); return out; }
  // model: { layers: [{cin, cout, k, dil, w (b64 f16, [cout][cin][k]), b (b64 f16)}], head: {...} }
  function load(model) {
    const dec = model.dtype === 'f32' ? b64f32 : b64f16;
    NET = { layers: model.layers.map(l => ({ ...l, w: dec(l.w), b: dec(l.b) })), outputs: model.outputs || ['voice', 'onset'] };
    return NET;
  }
  function conv(inp, T, L, relu) { // inp: T*cin (time-major), same-length output with zero padding
    const { cin, cout, k, dil, w, b } = L, out = new Float32Array(T * cout), half = (k - 1) >> 1;
    // reorder weights to [k][cin][cout] for a cache-friendly inner loop
    const W = L._w || (L._w = (() => { const r = new Float32Array(k * cin * cout); for (let o = 0; o < cout; o++) for (let i = 0; i < cin; i++) for (let j = 0; j < k; j++) r[(j * cin + i) * cout + o] = w[(o * cin + i) * k + j]; return r; })());
    const acc = new Float32Array(cout);
    for (let t = 0; t < T; t++) {
      acc.set(b);
      for (let j = 0; j < k; j++) {
        const tt = t + (j - half) * dil; if (tt < 0 || tt >= T) continue;
        const xo = tt * cin, wo = j * cin * cout;
        for (let i = 0; i < cin; i++) { const v = inp[xo + i]; if (v === 0) continue; const wr = wo + i * cout; for (let o = 0; o < cout; o++) acc[o] += v * W[wr + o]; }
      }
      const oo = t * cout; for (let o = 0; o < cout; o++) out[oo + o] = relu ? (acc[o] > 0 ? acc[o] : 0) : acc[o];
    }
    return out;
  }
  async function net(feat, opt = {}) {
    if (!NET) throw new Error('voice model not loaded');
    let h = feat.x; const T = feat.T, Ls = NET.layers;
    for (let i = 0; i < Ls.length; i++) { h = conv(h, T, Ls[i], i < Ls.length - 1); if (opt.yield) { if (opt.onProgress) opt.onProgress((i + 1) / Ls.length); await yieldNow(); } }
    const C = Ls[Ls.length - 1].cout, outs = {};
    NET.outputs.forEach((name, c) => { const a = new Float32Array(T); for (let t = 0; t < T; t++) a[t] = 1 / (1 + Math.exp(-h[t * C + c])); outs[name] = a; });
    outs.fps = feat.fps; outs.T = T;
    return outs;
  }
  async function analyse(L, R, opt = {}) {
    const f = await features(L, R, { yield: opt.yield, onProgress: p => opt.onProgress && opt.onProgress(0.5 * p) });
    return net(f, { yield: opt.yield, onProgress: p => opt.onProgress && opt.onProgress(0.5 + 0.5 * p) });
  }
  const api = { SR, HOP, FPS, NF, features, load, net, analyse, loaded: () => !!NET };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.TronVoice = api;
})(typeof self !== 'undefined' ? self : this);
