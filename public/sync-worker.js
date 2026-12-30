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

/* TRÒN whisper — runs OpenAI Whisper (tiny, multilingual, ONNX) to hear the words in a song.
   Used only to place lyrics the user pasted: it finds which words are sung where.
   Needs onnxruntime (ort) and the model files: encoder, merged decoder (with cross-attention
   outputs), tokenizer.json. Everything runs on the user's device. */
(function (root) {
  'use strict';
  const SR = 16000, NFFT = 400, HOP = 160, NMEL = 80, CHUNK = 30, NS = SR * CHUNK, NFR = 3000;
  // ---------- FFT for any length made of small factors (400 = 2^4 * 5^2) ----------
  // twiddles for NFFT; sub-transforms index the same table with a stride
  const COS = new Float64Array(NFFT), SIN = new Float64Array(NFFT);
  for (let i = 0; i < NFFT; i++) { COS[i] = Math.cos(-2 * Math.PI * i / NFFT); SIN[i] = Math.sin(-2 * Math.PI * i / NFFT); }
  function fftAny(re, im, stride = 1) { // in place, recursive mixed radix; length * stride === NFFT
    const n = re.length; if (n === 1) return;
    let p = 2; while (n % p) p++;
    const m = n / p, sr = [], si = [];
    for (let r = 0; r < p; r++) { const a = new Float64Array(m), b = new Float64Array(m); for (let k = 0; k < m; k++) { a[k] = re[k * p + r]; b[k] = im[k * p + r]; } fftAny(a, b, stride * p); sr.push(a); si.push(b); }
    for (let k = 0; k < n; k++) {
      let xr = 0, xi = 0; const km = k % m;
      for (let r = 0; r < p; r++) { const t = (r * k * stride) % NFFT, c = COS[t], s = SIN[t]; xr += sr[r][km] * c - si[r][km] * s; xi += sr[r][km] * s + si[r][km] * c; }
      re[k] = xr; im[k] = xi;
    }
  }
  let MEL = null, WIN = null, TW = null;
  function slaneyMel() { // librosa.filters.mel(sr=16000, n_fft=400, n_mels=80), slaney scale and norm
    const fsp = 200 / 3, minLogHz = 1000, minLogMel = minLogHz / fsp, logstep = Math.log(6.4) / 27;
    const hz2mel = f => f < minLogHz ? f / fsp : minLogMel + Math.log(f / minLogHz) / logstep;
    const mel2hz = m => m < minLogMel ? m * fsp : minLogHz * Math.exp(logstep * (m - minLogMel));
    const nb = NFFT / 2 + 1, fft = Array.from({ length: nb }, (_, i) => i * SR / NFFT);
    const m0 = hz2mel(0), m1 = hz2mel(8000), pts = Array.from({ length: NMEL + 2 }, (_, i) => mel2hz(m0 + (m1 - m0) * i / (NMEL + 1)));
    const W = new Float32Array(NMEL * nb);
    for (let b = 0; b < NMEL; b++) {
      const lo = pts[b], c = pts[b + 1], hi = pts[b + 2], en = 2 / (hi - lo);
      for (let k = 0; k < nb; k++) { const f = fft[k], w = Math.max(0, Math.min((f - lo) / (c - lo), (hi - f) / (hi - c))); W[b * nb + k] = w * en; }
    }
    return W;
  }
  // twiddle-free DFT plan for 400 points: precompute via mixed radix each frame (fast enough: ~3000 frames)
  function logMel(x) { // x: Float32Array at 16 kHz (<= 30 s, zero padded). Returns Float32Array NMEL*NFR (mel-major)
    if (!MEL) { MEL = slaneyMel(); WIN = new Float64Array(NFFT); for (let i = 0; i < NFFT; i++) WIN[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / NFFT); }
    const pad = NFFT / 2, n = NS, nb = NFFT / 2 + 1, out = new Float32Array(NMEL * NFR), re = new Float64Array(NFFT), im = new Float64Array(NFFT), pw = new Float64Array(nb);
    const at = i => { // reflect padding around [0, n)
      let j = i - pad; if (j < 0) j = -j; if (j >= n) j = 2 * (n - 1) - j; return j < x.length ? x[j] : 0;
    };
    let mx = -Infinity;
    for (let f = 0; f < NFR; f++) {
      const o = f * HOP;
      for (let i = 0; i < NFFT; i++) { re[i] = at(o + i) * WIN[i]; im[i] = 0; }
      fftAny(re, im);
      for (let k = 0; k < nb; k++) pw[k] = re[k] * re[k] + im[k] * im[k];
      for (let b = 0; b < NMEL; b++) { let s = 0; const wo = b * nb; for (let k = 0; k < nb; k++) { const w = MEL[wo + k]; if (w) s += w * pw[k]; } const v = Math.log10(Math.max(1e-10, s)); out[b * NFR + f] = v; if (v > mx) mx = v; }
    }
    for (let i = 0; i < out.length; i++) out[i] = (Math.max(out[i], mx - 8) + 4) / 4;
    return out;
  }
  // ---------- byte-level BPE tokenizer (GPT-2 style) ----------
  function makeTokenizer(tj) {
    const vocab = tj.model.vocab, merges = tj.model.merges, rank = new Map(), id2tok = [];
    merges.forEach((m, i) => rank.set(Array.isArray(m) ? m.join(' ') : m, i));
    for (const [t, i] of Object.entries(vocab)) id2tok[i] = t;
    const special = {}; for (const a of tj.added_tokens) { id2tok[a.id] = a.content; special[a.content] = a.id; }
    const bs = []; for (let i = 33; i <= 126; i++) bs.push(i); for (let i = 161; i <= 172; i++) bs.push(i); for (let i = 174; i <= 255; i++) bs.push(i);
    const cs = bs.slice(); let n = 0; for (let b = 0; b < 256; b++) if (!bs.includes(b)) { bs.push(b); cs.push(256 + n); n++; }
    const b2u = new Map(), u2b = new Map(); bs.forEach((b, i) => { const c = String.fromCharCode(cs[i]); b2u.set(b, c); u2b.set(c, b); });
    const pat = /'s|'t|'re|'ve|'m|'ll|'d| ?\p{L}+| ?\p{N}+| ?[^\s\p{L}\p{N}]+|\s+(?!\S)|\s+/gu;
    const enc = new TextEncoder(), dec = new TextDecoder('utf-8', { fatal: false }), cache = new Map();
    function bpe(word) {
      if (cache.has(word)) return cache.get(word);
      let parts = Array.from(word);
      while (parts.length > 1) {
        let best = -1, br = Infinity;
        for (let i = 0; i < parts.length - 1; i++) { const r = rank.get(parts[i] + ' ' + parts[i + 1]); if (r !== undefined && r < br) { br = r; best = i; } }
        if (best < 0) break;
        parts = parts.slice(0, best).concat(parts[best] + parts[best + 1], parts.slice(best + 2));
      }
      cache.set(word, parts); return parts;
    }
    function encode(text) {
      const ids = [];
      for (const m of String(text).normalize('NFC').matchAll(pat)) {
        const u = Array.from(enc.encode(m[0]), b => b2u.get(b)).join('');
        for (const p of bpe(u)) { const id = vocab[p]; if (id !== undefined) ids.push(id); }
      }
      return ids;
    }
    function tokenBytes(id) { const t = id2tok[id]; if (t == null) return []; return Array.from(t, c => u2b.has(c) ? u2b.get(c) : 32); }
    function decode(ids) { const b = []; for (const id of ids) { if (id >= 50257) continue; b.push(...tokenBytes(id)); } return dec.decode(new Uint8Array(b)); }
    return { encode, decode, tokenBytes, special, id2tok, vocab };
  }
  // ---------- model ----------
  const LAYERS = 4, HEADS = 6, DH = 64; // whisper-tiny
  const ALIGN_HEADS = [[2, 2], [3, 0], [3, 2], [3, 3], [3, 4], [3, 5]];
  async function create(ort, files) { // files: { encoder, decoder: ArrayBuffer|Uint8Array|url, tokenizer: parsed json }
    const opt = { executionProviders: files.providers || ['wasm'], graphOptimizationLevel: 'all' };
    const encS = await ort.InferenceSession.create(files.encoder, opt), decS = await ort.InferenceSession.create(files.decoder, opt);
    const tok = makeTokenizer(files.tokenizer), sp = tok.special;
    const SOT = sp['<|startoftranscript|>'], EOT = sp['<|endoftext|>'], TRANS = sp['<|transcribe|>'], NOTS = sp['<|notimestamps|>'], PREV = sp['<|startofprev|>'], TS0 = sp['<|0.00|>'];
    const suppress = new Set(files.suppress || []);
    async function encode(mel) {
      const r = await encS.run({ input_features: new ort.Tensor('float32', mel, [1, NMEL, NFR]) });
      return r.last_hidden_state;
    }
    const emptyPast = () => { const o = {}; for (let l = 0; l < LAYERS; l++) for (const k of ['decoder.key', 'decoder.value', 'encoder.key', 'encoder.value']) o[`past_key_values.${l}.${k}`] = new ort.Tensor('float32', new Float32Array(0), [1, HEADS, 0, DH]); return o; };
    async function step(enc, ids, past) {
      const feeds = { input_ids: new ort.Tensor('int64', BigInt64Array.from(ids.map(BigInt)), [1, ids.length]), encoder_hidden_states: enc, use_cache_branch: new ort.Tensor('bool', [!!past], [1]), ...(past || emptyPast()) };
      return decS.run(feeds);
    }
    function nextPast(r, prevPast) { // with the cache branch, encoder keys/values stay as they were after the first step
      const o = {}; for (let l = 0; l < LAYERS; l++) for (const k of ['decoder.key', 'decoder.value', 'encoder.key', 'encoder.value']) { const pres = r[`present.${l}.${k}`]; o[`past_key_values.${l}.${k}`] = (k.startsWith('encoder') && prevPast) ? prevPast[`past_key_values.${l}.${k}`] : pres; } return o;
    }
    // greedy decoding with timestamps. prompt: token ids of earlier / expected text.
    async function transcribe(enc, { lang, prompt = [], maxLen = 200, maxInitTs = 50, loopGuard = false } = {}) {
      const head = []; if (prompt.length) head.push(PREV, ...prompt.slice(-223));
      head.push(SOT); if (lang && sp[`<|${lang}|>`]) head.push(sp[`<|${lang}|>`]); head.push(TRANS);
      const out = []; let past = null, ids = head, r = null, lastTs = -1;
      for (let s = 0; s < maxLen; s++) {
        r = await step(enc, ids, past); past = nextPast(r, past);
        const lg = r.logits, V = lg.dims[2], off = (lg.dims[1] - 1) * V, L = lg.data;
        const sc = new Float32Array(V); for (let v = 0; v < V; v++) sc[v] = L[off + v];
        for (const v of suppress) sc[v] = -Infinity;
        sc[NOTS] = -Infinity; sc[PREV] = -Infinity; sc[SOT] = -Infinity; for (let v = 50259; v < TS0; v++) if (v !== EOT) sc[v] = -Infinity;
        // timestamp rules (as in Whisper): pairs, monotonic, first token a timestamp
        const n = out.length, lastIsTs = n > 0 && out[n - 1] >= TS0, penIsTs = n < 2 || out[n - 2] >= TS0;
        if (n === 0) { for (let v = 0; v < TS0; v++) sc[v] = -Infinity; for (let v = TS0 + maxInitTs + 1; v < V; v++) sc[v] = -Infinity; }
        else if (lastIsTs) { if (penIsTs) for (let v = TS0; v < V; v++) sc[v] = -Infinity; else for (let v = 0; v < EOT; v++) sc[v] = -Infinity; }
        if (lastTs >= 0) for (let v = TS0; v < TS0 + lastTs + (lastIsTs && !penIsTs ? 0 : 1); v++) sc[v] = -Infinity;
        // if timestamps together are likelier than any single text token, take a timestamp
        let mxAll = -Infinity; for (let v = 0; v < V; v++) if (sc[v] > mxAll) mxAll = sc[v];
        let lseTs = 0, mxText = -Infinity; for (let v = 0; v < V; v++) { if (!isFinite(sc[v])) continue; if (v >= TS0) lseTs += Math.exp(sc[v] - mxAll); else if (sc[v] > mxText) mxText = sc[v]; }
        const forceTs = lseTs > 0 && Math.log(lseTs) + mxAll > mxText;
        let best = -1, bv = -Infinity; for (let v = forceTs ? TS0 : 0; v < V; v++) if (sc[v] > bv) { bv = sc[v]; best = v; }
        if (best < 0 || best === EOT) break;
        out.push(best); if (best >= TS0) lastTs = best - TS0;
        // a tiny model on music can loop on one word ("đánh đánh đánh…"): stop and drop the loop
        if (loopGuard && best < TS0) { const tx = []; for (let q = out.length - 1; q >= 0 && tx.length < 8; q--) if (out[q] < TS0) tx.push(out[q]); if (tx.length === 8 && new Set(tx).size <= 2) { let drop = 0; while (out.length && drop < 8) { if (out.pop() < TS0) drop++; } break; } }
        ids = [best];
      }
      return { tokens: out, promptLen: head.length };
    }
    // word timing from cross-attention: tokens = text tokens only (no timestamps). Returns frame index (20 ms) per token start/end
    async function alignTokens(enc, tokens, { lang, frames = 1500 } = {}) {
      const head = [SOT]; if (lang && sp[`<|${lang}|>`]) head.push(sp[`<|${lang}|>`]); head.push(TRANS, NOTS);
      const seq = head.concat(tokens, [EOT]);
      const r = await step(enc, seq, null);
      const Lq = seq.length, F = 1500, nT = tokens.length;
      const nFr = Math.max(2, Math.min(F, frames));
      // stack alignment heads, softmax already applied; normalise over frames, median filter 7
      const M = new Float32Array(nT * nFr);
      for (const [l, h] of ALIGN_HEADS) {
        const A = r[`cross_attentions.${l}`].data; // [1, HEADS, Lq, 1500]
        const w = new Float32Array(nT * nFr);
        for (let i = 0; i < nT; i++) { const q = head.length + i, o = (h * Lq + q) * F; for (let f = 0; f < nFr; f++) w[i * nFr + f] = A[o + f]; }
        // standardise each frame column across tokens
        for (let f = 0; f < nFr; f++) { let s = 0, q = 0; for (let i = 0; i < nT; i++) s += w[i * nFr + f]; const mu = s / nT; for (let i = 0; i < nT; i++) { const d = w[i * nFr + f] - mu; q += d * d; } const sd = Math.sqrt(q / nT) || 1; for (let i = 0; i < nT; i++) w[i * nFr + f] = (w[i * nFr + f] - mu) / sd; }
        const tmp = new Float32Array(7);
        for (let i = 0; i < nT; i++) for (let f = 0; f < nFr; f++) { let c = 0; for (let d = -3; d <= 3; d++) tmp[c++] = w[i * nFr + Math.min(nFr - 1, Math.max(0, f + d))]; tmp.sort(); M[i * nFr + f] += tmp[3] / ALIGN_HEADS.length; }
      }
      // DTW over (token, frame) on -M
      const INF = 1e30, D = new Float32Array((nT + 1) * (nFr + 1)).fill(INF), B = new Uint8Array((nT + 1) * (nFr + 1));
      D[0] = 0; const idx = (i, f) => i * (nFr + 1) + f;
      for (let i = 1; i <= nT; i++) for (let f = 1; f <= nFr; f++) {
        const c = -M[(i - 1) * nFr + (f - 1)], a = D[idx(i - 1, f - 1)], b = D[idx(i - 1, f)], d = D[idx(i, f - 1)];
        let m = a, k = 0; if (b < m) { m = b; k = 1; } if (d < m) { m = d; k = 2; }
        D[idx(i, f)] = c + m; B[idx(i, f)] = k;
      }
      const start = new Int32Array(nT).fill(-1), end = new Int32Array(nT);
      let i = nT, f = nFr;
      while (i > 0 && f > 0) { start[i - 1] = f - 1; if (end[i - 1] === 0) end[i - 1] = f; const k = B[idx(i, f)]; if (k === 0) { i--; f--; } else if (k === 1) i--; else f--; }
      // teacher-forced log-probability of each text token: high where the token is really sung here
      const lg = r.logits, V = lg.dims[2], LD = lg.data, lp = new Float32Array(nT);
      for (let i = 0; i < nT; i++) {
        const o = (head.length + i - 1) * V; let mx = -Infinity; for (let v = 0; v < V; v++) if (LD[o + v] > mx) mx = LD[o + v];
        let se = 0; for (let v = 0; v < V; v++) se += Math.exp(LD[o + v] - mx); lp[i] = LD[o + tokens[i]] - mx - Math.log(se);
      }
      return { start, end, M, nFr, lp };
    }
    // spoken language of a window: the language token Whisper finds likeliest right after <|startoftranscript|>
    async function detectLang(enc, only) {
      const r = await step(enc, [SOT], null), lg = r.logits, V = lg.dims[2], L = lg.data;
      let best = null, bv = -Infinity;
      for (const [name, id] of Object.entries(sp)) { const m = /^<\|([a-z]{2,3}|haw|yue)\|>$/.exec(name); if (!m || id <= SOT || id >= TRANS - 1) continue; if (only && !only.includes(m[1])) continue; if (L[id] > bv) { bv = L[id]; best = m[1]; } }
      return best;
    }
    return { encode, transcribe, alignTokens, detectLang, tok, ids: { SOT, EOT, TRANS, NOTS, PREV, TS0 } };
  }
  const api = { SR, CHUNK, NS, logMel, makeTokenizer, create, fftAny };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.TronWhisper = api;
})(typeof self !== 'undefined' ? self : this);

/* TRÒN wsync — finds where each lyric word is sung with Whisper (forced alignment by cross-attention).
   The song is cut into 30-second windows every 15 seconds; each window is encoded once.
   pass1(): walks the windows in order, aligns the next words (more than can fit) and keeps the
            ones aligned well before the window's end. Gives a first guess for every word.
   evidence(): with a guess for every word, aligns in every window the words expected there
            (plus a margin) and records, for each word and each moment, how strongly Whisper
            links them. The final placement (TronLyricSync.align) uses this together with the
            voice detector, so one bad window cannot drag the rest of the song along. */
(function (root) {
  'use strict';
  const HOPW = 15, FR = 50; // window hop (s), Whisper frames per second
  function nextVocal(pv, fps, t, minRun = 0.3) {
    const need = Math.round(minRun * fps); let run = 0;
    for (let f = Math.max(0, Math.floor(t * fps)); f < pv.length; f++) { if (pv[f] > 0.5) { if (++run >= need) return (f - need + 1) / fps; } else run = 0; }
    return null;
  }
  function vocalSec(pv, fps, a, b) { let n = 0; for (let f = Math.max(0, Math.floor(a * fps)); f < Math.min(pv.length, Math.ceil(b * fps)); f++) if (pv[f] > 0.5) n++; return n / fps; }
  function makeSession(WH, wm, x16, pv, fps, words, opt = {}) {
    const dur = x16.length / WH.SR, cache = new Map(), tk = words.map(w => wm.tok.encode(' ' + w.text)); let lang = opt.lang;
    const grid = []; for (let t = 0; t < dur - 1; t += HOPW) grid.push(t);
    async function enc(t0) {
      if (cache.has(t0)) return cache.get(t0);
      const s0 = Math.round(t0 * WH.SR), e = await wm.encode(WH.logMel(x16.subarray(s0, s0 + WH.NS)));
      cache.set(t0, e); if (opt.onEncode) opt.onEncode(cache.size, grid.length); return e;
    }
    // align words [a, b) in the window starting at t0; returns per-word {s, e, score} and the raw matrix
    async function alignIn(t0, a, b) {
      const toks = [], wOf = []; for (let i = a; i < b; i++) for (const q of S.tk[i]) { toks.push(q); wOf.push(i); }
      if (!toks.length) return null;
      const frames = Math.max(2, Math.min(1500, Math.round((dur - t0) * FR)));
      const al = await wm.alignTokens(await enc(t0), toks, { lang, frames });
      const r = {};
      toks.forEach((q, j) => {
        const i = wOf[j], s = t0 + al.start[j] / FR, e = t0 + al.end[j] / FR;
        let m = 0; for (let f = al.start[j]; f < al.end[j]; f++) m += al.M[j * al.nFr + f]; m /= Math.max(1, al.end[j] - al.start[j]);
        if (!r[i]) r[i] = { s, e, score: 0, lp: 0, n: 0 }; r[i].e = e; r[i].score += m; r[i].lp += al.lp[j]; r[i].n++;
      });
      for (const i in r) { r[i].score /= r[i].n; r[i].lp /= r[i].n; }
      return { r, al, toks, wOf };
    }
    // free transcription of one window: [{s, e, text}] in song seconds (what Whisper hears, lyrics unseen)
    async function hear(t0) {
      const r = await wm.transcribe(await enc(t0), { lang, maxLen: 140, loopGuard: true }), TS0 = wm.ids.TS0, out = [];
      let cur = null;
      for (const k of r.tokens) {
        if (k >= TS0) { const t = t0 + (k - TS0) / FR; if (!cur) cur = { s: t, toks: [] }; else { const text = wm.tok.decode(cur.toks).trim(); if (text) out.push({ s: cur.s, e: t, text }); cur = null; } }
        else if (cur) cur.toks.push(k);
      }
      // the same phrase over and over in one window is the model stuck, not the singer: keep two at most
      return out.filter((x, i) => !(i >= 2 && x.text === out[i - 1].text && x.text === out[i - 2].text));
    }
    const S = { dur, grid, enc, alignIn, hear, tk, setLang: l => { lang = l; }, forget: t0 => { if (!grid.includes(t0)) cache.delete(t0); } };
    // the same windows (already encoded) for another word list
    S.retarget = ws => { S.tk = ws.map(w => wm.tok.encode(' ' + w.text)); return S; };
    return S;
  }
  async function pass1(S, pv, fps, words, opt = {}) {
    const nW = words.length, out = new Array(nW).fill(null), totSyl = words.reduce((a, w) => a + w.syl, 0);
    const rate0 = Math.max(1.2, Math.min(6, totSyl / Math.max(5, vocalSec(pv, fps, 0, S.dur))));
    let p = 0, tCur = 0, guard = 0;
    while (p < nW && guard++ < 400) {
      let v = nextVocal(pv, fps, tCur); if (v == null) v = tCur;
      const want = Math.max(tCur - 0.3, v - 1.0);
      let t0 = S.grid[0]; for (const g of S.grid) if (g <= want) t0 = g;
      if (want - t0 > 12 && S.grid.includes(t0 + HOPW)) t0 += HOPW; // keep the words away from the window's very end
      const wEnd = Math.min(S.dur, t0 + 30), vsec = Math.max(2, vocalSec(pv, fps, Math.max(t0, want), wEnd));
      let k = p, syl = 0, ntok = 0; const cap = 2.0 * rate0 * vsec + 4;
      while (k < nW && (syl < cap || k - p < 3) && ntok + S.tk[k].length <= 220) { syl += words[k].syl; ntok += S.tk[k].length; k++; }
      const res = await S.alignIn(t0, p, k); const ws = res.r;
      const lastWin = wEnd >= S.dur - 0.01, margin = lastWin ? 0 : 3, TAU = opt.tau != null ? opt.tau : -4.5;
      // are the next words really sung in this window? Whisper finds them likely if so
      const firstOk = [p, p + 1, p + 2].filter(i => i < k).some(i => ws[i].lp > TAU);
      if (!firstOk && !lastWin && guard < 390) { tCur = Math.max(tCur, t0 + HOPW + 1); continue; }
      let j = p, lastGood = p - 1;
      while (j < k && ws[j].s < wEnd - margin) { if (ws[j].lp > TAU) lastGood = j; j++; }
      if (!(k === nW && lastWin)) j = Math.min(j, lastGood + 1 + 1); // do not keep a tail of words Whisper did not hear
      if (k === nW && lastWin) j = k;
      if (j <= p) j = Math.min(k, p + 1);
      for (let i = p; i < j; i++) out[i] = ws[i];
      if (opt.onProgress) opt.onProgress(j / nW);
      tCur = Math.max(want + 1, out[j - 1].e); p = j;
    }
    return { words: out, rate0 };
  }
  // guess: [{s}] per word (seconds). Returns E: per word, per frame at fpsOut, how strongly Whisper links them.
  // Every window gets the words guessed inside it plus a margin (split into calls of <= 200 tokens);
  // a word's evidence is weighted by how likely Whisper found it in that window (presence).
  async function evidence(S, guess, opt = {}) {
    const fpsOut = opt.fps || 25, T = Math.ceil(S.dur * fpsOut), nW = guess.length, fill = opt.fill != null ? opt.fill : -1;
    const E = new Float32Array(nW * T).fill(fill), has = new Uint8Array(nW), margin = opt.margin || 6, wins = [], tau = opt.tau != null ? opt.tau : -4.5, pres = !!opt.presence;
    let done = 0;
    for (const t0 of S.grid) {
      if (opt.skip && opt.skip(t0)) continue;
      let a = nW, b = 0; for (let i = 0; i < nW; i++) { const g = guess[i]; if (g && g.s >= t0 - margin && g.s <= t0 + 30 + margin) { if (i < a) a = i; b = i + 1; } }
      if (b <= a) continue;
      // split [a, b) into calls of at most ~200 tokens that overlap a little
      const calls = []; let i0 = a;
      while (i0 < b) { let n = 0, i1 = i0; while (i1 < b && n + S.tk[i1].length <= 200) { n += S.tk[i1].length; i1++; } if (i1 === i0) i1++; calls.push([i0, i1]); if (i1 >= b) break; i0 = Math.max(i0 + 1, i1 - 8); }
      for (const [ca, cb] of calls) {
        const res = await S.alignIn(t0, ca, cb); if (!res) continue;
        const { al, wOf, r } = res, nFr = al.nFr;
        const perWord = new Map(); wOf.forEach((i, j) => { if (!perWord.has(i)) perWord.set(i, []); perWord.get(i).push(j); });
        for (const [i, js] of perWord) {
          has[i] = 1;
          const pw = pres ? 1 / (1 + Math.exp(-(r[i].lp - tau))) : 1;
          for (let f = 0; f < nFr; f++) {
            let m = 0; for (const j of js) m += al.M[j * nFr + f]; m /= js.length;
            const tt = Math.floor((t0 + f / FR) * fpsOut); if (tt >= T) break;
            const edge = Math.min(f, nFr - 1 - f) / FR, w = Math.min(1, 0.4 + edge / 5) * pw;
            const v = m > 0 ? m * w : m; if (v > E[i * T + tt]) E[i * T + tt] = v;
          }
        }
      }
      wins.push({ t0, a, b, calls: calls.length });
      if (opt.onProgress) opt.onProgress(++done / S.grid.length);
    }
    return { E, T, fps: fpsOut, has, wins };
  }
  // listen: windows of 30 s that start just before the singing starts (a window that opens on music makes
  // the small model invent words and squeeze its timestamps), each at least `hop` seconds after the last
  async function listen(S, pv, fps, opt = {}) {
    const hop = opt.hop || 20, starts = []; let t = 0;
    while (t < S.dur - 3) { const v = nextVocal(pv, fps, t, 0.3); if (v == null) break; const t0 = Math.max(0, Math.min(S.dur - 5, v - 1)); starts.push(t0); t = t0 + hop; }
    const segs = []; let n = 0;
    for (const t0 of starts) {
      try { segs.push(...await S.hear(t0)); } catch (e) { }
      S.forget(t0); if (opt.onProgress) opt.onProgress(++n / starts.length);
      if (n === 3 && opt.useful && opt.useful(segs) === 0) break; // the model cannot make out these words: stop
    }
    return segs.sort((a, b) => a.s - b.s);
  }
  // first guess without Whisper: words spread over the sung time in proportion to their syllables
  function proportional(pv, fps, words) {
    const T = pv.length, cum = new Float64Array(T + 1); for (let t = 0; t < T; t++) cum[t + 1] = cum[t] + (pv[t] > 0.5 ? 1 : 0.05);
    const tot = cum[T], syl = words.reduce((a, w) => a + w.syl, 0); let acc = 0, t = 0; const out = [];
    for (const w of words) { const want = tot * acc / syl; while (t < T && cum[t + 1] < want) t++; out.push({ s: t / fps }); acc += w.syl; }
    return out;
  }
  const api = { makeSession, pass1, evidence, listen, proportional, nextVocal, vocalSec, HOPW };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.TronWSync = api;
})(typeof self !== 'undefined' ? self : this);

/* TRÒN lyric sync — puts every word of pasted lyrics on the music, then every chord on a word.
   Input: per-frame chance of singing (voice) and of a new word starting (onset) from TronVoice.
   align(): one dynamic-programming pass over all words of the song (explicit durations):
     - frames inside a word should sound sung, frames in a gap should not;
     - a word's length follows its syllable count at the song's singing rate (the last word of a
       line may be held long);
     - words like to start where the network hears a word start;
     - gaps inside a line cost a little, gaps between lines are free.
   placeChords(): each chord change goes onto the word being sung at that moment (or the next
   word, if it falls in a short breath); chords in instrumental parts become their own lines. */
(function (root) {
  'use strict';
  const VI = /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/i;
  // letters only Vietnamese uses (French, Spanish and Portuguese share the others)
  const VN_ONLY = /[ăđơưạảấầẩẫậắằẳẵặẹẻẽếềểễệỉịọỏốồổỗộớờởỡợụủứừửữựỳỵỷỹ]/gi;
  const isVietnamese = text => (String(text).normalize('NFC').match(VN_ONLY) || []).length >= 3;
  function syllables(word) {
    const w = String(word).toLowerCase().normalize('NFC').replace(/[^\p{L}\p{N}']/gu, '');
    if (!w) return 0;
    if (VI.test(w) || w.length <= 3) return 1;
    const g = w.match(/[aeiouyäöüàâéèêëîïôûùœæ]+/g); let k = g ? g.length : 1;
    if (k > 1 && /[^l]e$/.test(w)) k--;
    return Math.max(1, k);
  }
  // lines: [{text, sec?}] -> words [{text, syl, line, first, last}]
  function words(lines, opt = {}) {
    const out = [], vi = opt.vi != null ? opt.vi : isVietnamese(lines.map(l => l.text || l).join(' '));
    lines.forEach((l, li) => {
      const ws = String(l.text || l).split(/\s+/).filter(Boolean);
      ws.forEach((w, k) => out.push({ text: w, syl: vi ? 1 : Math.max(1, syllables(w)), line: li, first: k === 0, last: k === ws.length - 1, sec: k === 0 && !!l.sec }));
    });
    return out;
  }
  // weights chosen on 59 songs of JamendoLyrics (cross-validated), checked on 20 held-out songs
  const DEF = { fps: 25, eps: 0.03, wv: 0.5, wd: 1.2, wdHold: 0.25, wo: 1.0, kIn: 0.35, gIn: 1.0, kLine: 0.0, gLine: 0.0, maxSyl: 0.9, rateIters: 2, wa: 1.0, anSigma: 0.25, anCap: 9, anShift: 0, wAtt: 0.25, attLo: -2, attHi: 4, attBias: 0, attShift: 0.35, repPen: 20 };
  function resample(a, fpsIn, fpsOut, mode) {
    const r = fpsIn / fpsOut, T = Math.floor(a.length / r), o = new Float32Array(T);
    for (let t = 0; t < T; t++) { const s = Math.floor(t * r), e = Math.max(s + 1, Math.floor((t + 1) * r)); let v = mode === 'max' ? 0 : 0; for (let i = s; i < e && i < a.length; i++) v = mode === 'max' ? Math.max(v, a[i]) : v + a[i]; o[t] = mode === 'max' ? v : v / (e - s); }
    return o;
  }
  function dp(W, cv, cg, on, fps, rate, P, anchors, att) {
    const T = cv.length, nW = W.length, INF = 1e30;
    const CV = new Float64Array(T + 1), CG = new Float64Array(T + 1);
    for (let t = 0; t < T; t++) { CV[t + 1] = CV[t] + cv[t]; CG[t + 1] = CG[t] + cg[t]; }
    let E = new Float64Array(T + 1), Gp = new Float64Array(T + 1);
    for (let t = 0; t <= T; t++) E[t] = CG[t];
    const bD = [], bE = [], bG = [];
    for (let i = 0; i < nW; i++) {
      const w = W[i], exp = Math.max(0.12, w.syl / rate) * fps, dmax = Math.min(T, Math.ceil((w.syl * P.maxSyl + (w.last ? 4 : 0.7)) * fps)), dmin = 1;
      const durC = new Float64Array(dmax + 1);
      for (let d = dmin; d <= dmax; d++) { const r = Math.log(d / exp); durC[d] = P.wd * r * r * (w.last && r > 0 ? P.wdHold / P.wd : 1); }
      const F = new Float64Array(T + 1).fill(INF), bd = new Int16Array(T + 1);
      // an anchor (where Whisper heard this word) pulls the word's start towards it
      const an = anchors && anchors[i], anT = an ? an.t * fps : 0, anW = an ? an.w * P.wa : 0, anS = P.anSigma * fps, anCap = P.anCap;
      // Whisper's evidence that this word is sung at each frame (prefix sums over the word's frames)
      let AP = null;
      if (att && att.has[i]) { AP = new Float64Array(T + 1); const o = i * att.T, sh = Math.round(P.attShift * fps); for (let f = 0; f < T; f++) { const g = f + sh, e = g >= 0 && g < att.T ? att.E[o + g] : -1; AP[f + 1] = AP[f] + Math.max(P.attLo, Math.min(P.attHi, e)) - P.attBias; } }
      for (let t = 1; t <= T; t++) {
        let best = INF, arg = 0; const hi = Math.min(dmax, t);
        for (let d = dmin; d <= hi; d++) {
          const a = t - d, prev = E[a]; if (prev >= INF) continue;
          let c = prev + P.wv * (CV[t] - CV[a]) + durC[d] + on[a];
          if (anW) { const z = (a - anT) / anS; c += anW * Math.min(anCap, z * z); }
          if (AP) c -= P.wAtt * (AP[t] - AP[a]);
          if (c < best) { best = c; arg = d; }
        }
        F[t] = best; bd[t] = arg;
      }
      // gap after this word: free between lines, a little cost inside a line
      const inLine = i + 1 < nW && W[i + 1].line === w.line, k = inLine ? P.kIn : P.kLine, g = inLine ? P.gIn : P.gLine;
      const nE = new Float64Array(T + 1).fill(INF), nG = new Float64Array(T + 1).fill(INF), be = new Uint8Array(T + 1), bg = new Uint8Array(T + 1);
      for (let t = 0; t <= T; t++) {
        if (t > 0) {
          const open = F[t - 1] + g + P.wv * cg[t - 1] + k, cont = nG[t - 1] + P.wv * cg[t - 1] + k;
          if (open <= cont) { nG[t] = open; bg[t] = 1; } else { nG[t] = cont; bg[t] = 0; }
        }
        if (F[t] <= nG[t]) { nE[t] = F[t]; be[t] = 1; } else { nE[t] = nG[t]; be[t] = 0; }
      }
      bD.push(bd); bE.push(be); bG.push(bg); E = nE; Gp = nG;
    }
    // trailing instrumental
    let best = 1e30, tEnd = T; for (let t = 0; t <= T; t++) { const c = E[t] + (CG[T] - CG[t]); if (c < best) { best = c; tEnd = t; } }
    const out = new Array(nW); let t = tEnd;
    for (let i = nW - 1; i >= 0; i--) {
      while (!bE[i][t]) { const fromF = bG[i][t]; t--; if (fromF) break; }
      const d = bD[i][t]; out[i] = { s: (t - d) / fps, e: t / fps }; t -= d;
    }
    return { words: out, cost: best };
  }
  // voice, onset: Float32Array per frame at fpsIn. lines: [{text, sec?}] or strings
  function align(voice, onset, fpsIn, lines, opt = {}) {
    const P = Object.assign({}, DEF, opt), fps = P.fps;
    const W = words(lines); if (!W.length) return { words: [], lines: [] };
    const pv = resample(voice, fpsIn, fps, 'mean'), po = onset ? resample(onset, fpsIn, fps, 'max') : null, T = pv.length;
    const cv = new Float32Array(T), cg = new Float32Array(T), on = new Float32Array(T + 1);
    for (let t = 0; t < T; t++) { const p = Math.min(1 - P.eps, Math.max(P.eps, pv[t])); cv[t] = -Math.log(p); cg[t] = -Math.log(1 - p); }
    if (po) { let m = 0; for (let t = 0; t < T; t++) m += po[t]; m /= T; for (let t = 0; t < T; t++) on[t] = -P.wo * Math.log((po[t] + 0.05) / (m + 0.05)); }
    const totSyl = W.reduce((a, w) => a + w.syl, 0);
    let sung = 0; for (let t = 0; t < T; t++) sung += pv[t] > 0.5 ? 1 : 0;
    let rate = opt.rate || totSyl / Math.max(5, sung / fps), res = null;
    for (let it = 0; it < P.rateIters; it++) {
      res = dp(W, cv, cg, on, fps, rate, P, opt.anchors ? opt.anchors.map(x => x && { t: x.t + P.anShift, w: x.w }) : null, opt.att || null);
      // singing rate from the words that are not line-final (those can be held)
      let sy = 0, du = 0; res.words.forEach((x, i) => { if (!W[i].last) { sy += W[i].syl; du += x.e - x.s; } });
      if (du > 1) rate = sy / du;
    }
    const L = []; W.forEach((w, i) => { const x = res.words[i]; if (!L[w.line]) L[w.line] = { s: x.s, e: x.e }; else L[w.line].e = x.e; });
    return { words: res.words.map((x, i) => ({ ...x, text: W[i].text, line: W[i].line })), lines: L, rate, cost: res.cost };
  }
  // chords: [{start, end, name}] ; aligned: result of align(); lines: same lines given to align
  // returns rows: {kind:'lyric', line, segs:[{chord?, text}]} | {kind:'chords', chords:[names], t}
  function placeChords(aligned, lines, chords, opt = {}) {
    const W = aligned.words, rows = [], lead = opt.lead || 0.35;
    const lineWords = []; W.forEach((w, i) => { (lineWords[w.line] = lineWords[w.line] || []).push(i); });
    const onWord = new Map(); // word index -> chord names
    const loose = []; // chords not on any word: {t, name}
    const chordList = chords.filter(c => c.name && c.name !== 'N');
    for (const c of chordList) {
      const t = c.start; let k = -1;
      for (let i = 0; i < W.length; i++) {
        if (W[i].s - lead <= t && t < W[i].e) { k = i; break; }
        if (W[i].s > t) { // in a gap: next word, if it starts soon and belongs to a line that is under way or about to start
          if (W[i].s - t <= (W[i - 1] && W[i - 1].line === W[i].line ? 1.2 : lead)) k = i;
          break;
        }
      }
      if (k >= 0) { const a = onWord.get(k) || []; if (a[a.length - 1] !== c.name) a.push(c.name); onWord.set(k, a); } else loose.push({ t, name: c.name });
    }
    // the chord that is sounding when a line starts goes on its first word, so every line reads on its own
    const sounding = t => { let n = null; for (const c of chordList) { if (c.start <= t + 1e-3) n = c.name; else break; } return n; };
    lineWords.forEach(ix => { if (!ix || !ix.length) return; const k = ix[0]; if (!onWord.has(k)) { const n = sounding(W[k].s); if (n) onWord.set(k, [n]); } });
    // interleave instrumental chord rows with lyric lines by time
    let li = 0, ci = 0; const lineStart = i => W[lineWords[i][0]].s;
    const pushChords = until => { const grp = []; while (ci < loose.length && loose[ci].t < until) grp.push(loose[ci++]); if (grp.length) rows.push({ kind: 'chords', t: grp[0].t, chords: grp.map(g => g.name) }); };
    for (li = 0; li < lines.length; li++) {
      const ix = lineWords[li]; if (!ix) continue;
      pushChords(lineStart(li));
      rows.push({ kind: 'lyric', line: li, s: W[ix[0]].s, e: W[ix[ix.length - 1]].e, sec: !!(lines[li] && lines[li].sec), label: lines[li] && lines[li].label, segs: ix.map(i => ({ chords: onWord.get(i) || [], text: W[i].text, s: W[i].s, e: W[i].e })) });
    }
    pushChords(Infinity);
    return rows;
  }
  // ChordPro text from rows (chords written before the word they fall on)
  function toChordPro(rows, name = x => x) {
    return rows.map(r => r.kind === 'chords' ? r.chords.map(c => `[${name(c)}]`).join(' ') : (r.sec ? '\n' : '') + r.segs.map(s => s.chords.map(c => `[${name(c)}]`).join('') + s.text).join(' ')).join('\n').trim();
  }

  // ---------- repeats the lyrics leave out ----------
  // Explicit marks first: "(x2)" after a line or alone repeats its block; "Lặp lại ĐK", "ĐK x2", "(ĐK)",
  // or an "ĐK:" header with nothing under it writes the chorus out again. Returns the text with every
  // repeat written out, so each sung line has its own row.
  const CH_WORD = '(?:đk|dk|đ\\.k|điệp khúc|diep khuc|chorus|refrain|hook)';
  const RE_TIMES = /^[([]?\s*[x×]\s*([2-4])\s*[)\]]?$/i;
  const RE_TAIL = /\s*(?:[([]\s*[x×]\s*([2-4])\s*[)\]]|\s[x×]\s*([2-4]))\s*$/i;
  const RE_REF = new RegExp('^[([]?\\s*(?:(lặp lại|lap lai|hát lại|nhắc lại|quay lại|repeat|back to)\\s+)?' + CH_WORD + '\\s*(?:[x×]\\s*([2-4]))?\\s*[)\\]]?\\s*(:)?\\s*$', 'i');
  const RE_HEAD = /^\[?\s*([^\]:\d]+?)\s*\d*\s*\]?\s*:?\s*$/;
  const isChorusHead = t => { const m = RE_REF.exec(t); return !!m; };
  function expandRepeats(raw) {
    const L = String(raw).replace(/\r/g, '').split('\n').map(x => x.trim());
    const blocks = []; let cur = null;
    const nextLyric = i => { for (let k = i + 1; k < L.length; k++) { if (!L[k]) return null; return L[k]; } return null; };
    for (let i = 0; i < L.length; i++) {
      let t = L[i];
      if (!t) { cur = null; continue; }
      let m = RE_TIMES.exec(t);
      if (m) { const b = cur || blocks[blocks.length - 1]; if (b && !b.ref) b.times = +m[1]; continue; }
      m = RE_REF.exec(t);
      if (m) {
        const nx = nextLyric(i), verb = !!m[1], times = m[2] ? +m[2] : 0, paren = /^\(/.test(t);
        const header = !verb && !paren && nx && !RE_REF.exec(nx) && !RE_TIMES.exec(nx);
        if (header) { cur = { head: t, chorus: true, lines: [], times: times || 1 }; blocks.push(cur); continue; }
        blocks.push({ ref: true, times: times || 1 }); cur = null; continue;
      }
      const inl = /^(đk|dk|điệp khúc|diep khuc)\s*[:.]\s*(.+)$/i.exec(t);
      if (inl) { cur = { head: 'ĐK:', chorus: true, lines: [], times: 1 }; blocks.push(cur); t = inl[2].trim(); }
      let times = 0; const tail = RE_TAIL.exec(t);
      if (tail && t.length > tail[0].length) { times = +(tail[1] || tail[2]); t = t.slice(0, t.length - tail[0].length).trim(); }
      if (!cur) { const h = RE_HEAD.exec(t); cur = { lines: [], times: 1 }; blocks.push(cur); if (h && /^(verse|phiên khúc|phien khuc|pk|bridge|cầu nối|intro|outro|kết|rap|pre-?chorus|tiền điệp khúc)$/i.test(h[1].trim())) { cur.head = t; continue; } }
      cur.lines.push(t); if (times) cur.times = Math.max(cur.times, times);
    }
    const key = b => b.lines.join('|').toLowerCase();
    const out = [];
    blocks.forEach((b, bi) => {
      let src = b;
      if (b.ref) {
        src = null;
        for (let k = bi - 1; k >= 0; k--) if (blocks[k].chorus && blocks[k].lines.length) { src = blocks[k]; break; }
        if (!src) { const cnt = new Map(); blocks.slice(0, bi).forEach(x => { if (x.lines && x.lines.length) cnt.set(key(x), (cnt.get(key(x)) || 0) + 1); }); let best = null, bn = 1; blocks.slice(0, bi).forEach(x => { if (x.lines && cnt.get(key(x)) > bn) { bn = cnt.get(key(x)); best = x; } }); src = best; }
        if (!src) return;
      }
      if (!src.lines || !src.lines.length) return;
      for (let r = 0; r < b.times; r++) { out.push(''); if (src.head || src.chorus) out.push(src.head && !RE_REF.exec(src.head) ? src.head : 'ĐK:'); out.push(...src.lines); }
    });
    return out.join('\n').replace(/^\n+/, '');
  }
  // Repeats nobody marked (the last chorus sung twice but written once, a closing line sung again):
  // try the likely expansions and keep the one the music supports. Each added word must pay repPen.
  function blocksOf(idx, lines) { const B = []; idx.forEach((j, k) => { if (k === 0 || (lines[j] && lines[j].sec) || idx[k - 1] !== j - 1) B.push([]); B[B.length - 1].push(j); }); return B; }
  function expansions(lines) {
    const n = lines.length, idx = [...Array(n).keys()]; if (n < 2) return [{ name: 'asis', idx }];
    const norm = t => String(t.text || t).toLowerCase().replace(/[^\p{L}\p{N} ]/gu, '').trim();
    const B = blocksOf(idx, lines), key = b => b.map(j => norm(lines[j])).join('|'), out = [{ name: 'asis', idx }];
    const last = B[B.length - 1];
    if (B.length > 1) { out.push({ name: 'last×2', idx: idx.concat(last) }); out.push({ name: 'last×3', idx: idx.concat(last, last) }); }
    out.push({ name: 'lastLine×2', idx: idx.concat([n - 1]) });
    const seen = new Map(); B.forEach((b, i) => { const k = key(b); seen.set(k, (seen.get(k) || []).concat(i)); });
    for (const occ of seen.values()) if (occ.length > 1) { const bi = occ[occ.length - 1]; if (bi === B.length - 1) continue; out.push({ name: 'chorus×2', idx: B.slice(0, bi + 1).flat().concat(B[bi], B.slice(bi + 1).flat()) }); }
    return out;
  }
  // att rows for an expanded word list: a repeated word reuses the evidence of the word it copies
  function expandAtt(att, lines, idx) {
    const W0 = words(lines), wStart = []; W0.forEach((w, i) => { if (wStart[w.line] == null) wStart[w.line] = i; });
    const map = []; idx.forEach(j => { let k = wStart[j]; while (k != null && k < W0.length && W0[k].line === j) map.push(k++); });
    if (!att) return { att: null, map };
    const E = new Float32Array(map.length * att.T), has = new Uint8Array(map.length);
    map.forEach((src, i) => { E.set(att.E.subarray(src * att.T, (src + 1) * att.T), i * att.T); has[i] = att.has[src]; });
    return { att: { E, T: att.T, has, fps: att.fps }, map };
  }
  function alignBest(voice, onset, fpsIn, lines, opt = {}) {
    const P = Object.assign({}, DEF, opt), W0 = words(lines);
    let best = null;
    for (const c of (opt.noRepeat ? [{ name: 'asis', idx: lines.map((_, i) => i) }] : expansions(lines))) {
      const L = c.idx.map((j, k) => ({ text: lines[j].text || lines[j], sec: k > 0 && (!!(lines[j] && lines[j].sec) || c.idx[k - 1] !== j - 1) }));
      const X = expandAtt(opt.att, lines, c.idx);
      const R = align(voice, onset, fpsIn, L, Object.assign({}, opt, { att: X.att }));
      const extra = X.map.length - W0.length, score = R.cost + P.repPen * extra;
      if (!best || score < best.score) best = Object.assign(R, { score, idx: c.idx, expansion: c.name });
    }
    return best;
  }

  // ---------- the order the lines are really sung in ----------
  // segs: what Whisper heard, [{s, e, text}] in time order. Each heard phrase is matched to the lyric
  // lines (syllables without tone marks, since a small model often gets tones wrong); one pass of
  // dynamic programming then walks the lyrics: the next line is free, a line nobody heard costs a
  // little, going back to an earlier line (a repeat) costs more. Lines with the same words count as one.
  const plain = t => String(t).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter(Boolean);
  function lev(a, b) { const m = a.length, n = b.length; let p = Array.from({ length: n + 1 }, (_, j) => j); for (let i = 1; i <= m; i++) { const c = [i]; for (let j = 1; j <= n; j++) c[j] = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); p = c; } return p[n]; }
  const sylSim = (a, b) => a === b ? 1 : (Math.max(a.length, b.length) >= 2 && lev(a, b) <= 1) ? 0.6 : (a[0] === b[0] && lev(a, b) <= 2) ? 0.25 : -0.5;
  function localMatch(q, r) {
    const m = q.length, n = r.length; let best = 0, bi = 0, bj = 0;
    const H = Array.from({ length: m + 1 }, () => new Float32Array(n + 1)), A = Array.from({ length: m + 1 }, () => new Int16Array(n + 1));
    for (let i = 1; i <= m; i++) for (let j = 1; j <= n; j++) {
      const dg = H[i - 1][j - 1] + sylSim(q[i - 1], r[j - 1]), up = H[i - 1][j] - 0.5, lf = H[i][j - 1] - 0.5, v = Math.max(0, dg, up, lf);
      H[i][j] = v; A[i][j] = v === 0 ? j : v === dg ? (H[i - 1][j - 1] === 0 ? j - 1 : A[i - 1][j - 1]) : v === up ? A[i - 1][j] : A[i][j - 1];
      if (v > best) { best = v; bi = i; bj = j; }
    }
    return { score: best, a: best ? A[bi][bj] : 0, b: bj };
  }
  const ST = { Wm: 4, min: 0.5, minRaw: 3, back: 4, again: 1.5, miss: 0.6, junk: 0.3, look: 14, minHeard: 4, minShare: 0.25 };
  // how many heard phrases look like some line of the lyrics (to stop listening early when the model hears nothing usable)
  function heardCount(lines, segs) {
    const L = lines.map(l => plain(l.text || l)); let n = 0;
    for (const s of segs || []) { const q = plain(s.text); if (q.length < 3) continue; if (L.some(r => { const m = localMatch(q, r); return m.score >= ST.minRaw && m.score / q.length >= ST.min; })) n++; }
    return n;
  }
  function structure(lines, segs, opt = {}) {
    const P = Object.assign({}, ST, opt), n = lines.length, ident = lines.map((_, i) => i);
    const L = lines.map(l => plain(l.text || l)), key = L.map(x => x.join(' ')), cls = key.map(k => key.indexOf(k));
    const Q = (segs || []).map(s => ({ s: s.s, e: s.e, text: s.text, syl: plain(s.text) })).filter(s => s.syl.length >= 3).sort((a, b) => a.s - b.s || a.e - b.e);
    if (n < 2 || Q.length < 3) return { order: ident, changed: false, heard: 0 };
    const sim = Q.map(q => L.map(r => { const m = localMatch(q.syl, r); return { v: m.score / q.syl.length, raw: m.score, a: m.a }; }));
    const em = (k, j) => { const x = sim[k][j]; return x.v >= P.min && x.raw >= P.minRaw ? -P.Wm * x.v : Infinity; };
    // same line twice in a row: a duplicate from overlapping listening, or the line sung again
    // (sung again only if it starts from the same place,
    // and the new hearing covers most of the line: a few words heard again are more often the model stuck than a repeat
    const again = (kp, k, j) => Q[k].s >= Q[kp].e - 1 && sim[k][j].a <= sim[kp][j].a && sim[k][j].raw >= 0.6 * L[j].length;
    const trans = (kp, jp, k, j) => j === jp ? (again(kp, k, j) ? P.back + P.again : 0) : j === jp + 1 ? 0 : j > jp + 1 ? P.miss * (j - jp - 1) : P.back;
    const K = Q.length, C = Array.from({ length: K }, () => new Float64Array(n).fill(Infinity)), B = Array.from({ length: K }, () => new Int32Array(n).fill(-1));
    for (let k = 0; k < K; k++) for (let j = 0; j < n; j++) {
      const e = em(k, j); if (e === Infinity) continue;
      let best = P.miss * j + P.junk * k + e, arg = -1;
      for (let kp = k - 1; kp >= 0 && kp >= k - P.look; kp--) for (let jp = 0; jp < n; jp++) {
        if (C[kp][jp] === Infinity) continue;
        const c = C[kp][jp] + trans(kp, jp, k, j) + e + P.junk * (k - kp - 1);
        if (c < best) { best = c; arg = kp * n + jp; }
      }
      C[k][j] = best; B[k][j] = arg;
    }
    let bk = -1, bj = -1, bc = Infinity;
    for (let k = 0; k < K; k++) for (let j = 0; j < n; j++) { const c = C[k][j] + P.junk * (K - 1 - k); if (c < bc) { bc = c; bk = k; bj = j; } }
    if (bk < 0) return { order: ident, changed: false, heard: 0 };
    const path = []; for (let k = bk, j = bj; k >= 0;) { path.unshift([k, j]); const a = B[k][j]; if (a < 0) break; k = Math.floor(a / n); j = a % n; }
    const order = []; let prev = -1, prevK = -1;
    for (const [k, j] of path) {
      if (prev < 0) { for (let x = 0; x <= j; x++) order.push(x); }
      else if (j === prev) { if (again(prevK, k, j)) order.push(j); }
      else if (j > prev) { for (let x = prev + 1; x <= j; x++) order.push(x); }
      else { let b = j; while (b > 0 && !(lines[b] && lines[b].sec) && b > 0) b--; for (let x = b; x <= j; x++) order.push(x); } // a repeat starts at the top of its section
      prev = j; prevK = k;
    }
    // after the last line heard: still going forward, every later line (nobody heard them, they are still sung);
    // inside a repeat, the rest of that block, then only later lines whose words have not been sung yet
    const far = Math.max(...order);
    if (prev === far) for (let x = prev + 1; x < n; x++) order.push(x);
    else {
      const blockEnd = j => { let x = j; while (x + 1 < n && !(lines[x + 1] && lines[x + 1].sec)) x++; return x; };
      for (let x = prev + 1; x <= blockEnd(prev); x++) order.push(x);
      // the written ending of the song, unless this repeat has just sung those words
      let back = order.length - 1; while (back > 0 && order[back] > order[back - 1]) back--;
      const pass = new Set(order.slice(back).map(x => cls[x]));
      for (let x = far + 1; x < n; x++) if (!pass.has(cls[x])) { order.push(x); pass.add(cls[x]); }
    }
    // trust a new order only when enough of the song was heard
    const changed = (order.length !== n || order.some((x, i) => x !== i)) && path.length >= Math.max(P.minHeard, P.minShare * n);
    return { order, changed, heard: path.length, path: path.map(([k, j]) => ({ t: Q[k].s, line: j, text: Q[k].text })) };
  }
  const api = { syllables, words, align, alignBest, structure, heardCount, expansions, expandAtt, expandRepeats, placeChords, toChordPro, isVietnamese, DEF };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.TronLyricSync = api;
})(typeof self !== 'undefined' ? self : this);

/* TRÒN sync worker — puts pasted lyrics on the music, off the main thread.
   in : { type:'run', L, R (22.05 kHz stereo, R may be null), x16 (16 kHz mono), lines:[{text,sec}], lang?, base }
   out: { type:'progress', p, label } … { type:'done', words:[{s,e,line}], lines:[{s,e}], idx (original line of each sung line), reordered, expansion, how, lang, ms }
   Models (loaded once, kept by the browser cache): the TRÒN voice network, Whisper tiny (ONNX)
   with ONNX Runtime Web. If Whisper cannot load, the voice network alone places the words. */
(function () {
  'use strict';
  let ready = null, wm = null, whisperErr = null;
  const post = (m, tr) => self.postMessage(m, tr || []);
  async function getBytes(url, onBytes) {
    let cache = null; try { cache = await caches.open('tron-models-v1'); const hit = await cache.match(url); if (hit) return new Uint8Array(await hit.arrayBuffer()); } catch (e) { cache = null; }
    const r = await fetch(url); if (!r.ok) throw new Error('HTTP ' + r.status + ' ' + url);
    const total = +r.headers.get('content-length') || 0, reader = r.body && r.body.getReader ? r.body.getReader() : null;
    let buf;
    if (reader) { const parts = []; let n = 0; for (;;) { const { done, value } = await reader.read(); if (done) break; parts.push(value); n += value.length; if (onBytes) onBytes(n, total); } buf = new Uint8Array(n); let o = 0; for (const p of parts) { buf.set(p, o); o += p.length; } }
    else buf = new Uint8Array(await r.arrayBuffer());
    if (cache) { try { await cache.put(url, new Response(buf.slice().buffer)); } catch (e) { } }
    return buf;
  }
  async function load(base) {
    const voice = await (await fetch(base + 'models/voice.json')).json();
    TronVoice.load(voice);
    try {
      if (typeof ort === 'undefined') importScripts(base + 'vendor/ort/ort.wasm.min.js');
      ort.env.wasm.wasmPaths = { mjs: base + 'vendor/ort/ort-wasm-simd-threaded.js', wasm: base + 'vendor/ort/ort-wasm-simd-threaded.wasm' }; ort.env.wasm.numThreads = 1; ort.env.wasm.proxy = false;
      const MB = 1048576, files = [['models/whisper-tiny/encoder_model_quantized.onnx', 10], ['models/whisper-tiny/decoder_model_merged_quantized.onnx', 30]];
      let doneMB = 0; const got = [];
      for (const [f, size] of files) {
        got.push(await getBytes(base + f, (n, tot) => post({ type: 'progress', p: 0.02 + 0.1 * (doneMB + n / MB) / 41, label: `Đang tải bộ nghe lời ${Math.round(doneMB + n / MB)}/41 MB (chỉ lần đầu)` })));
        doneMB += size;
      }
      const tj = JSON.parse(new TextDecoder().decode(await getBytes(base + 'models/whisper-tiny/tokenizer.json')));
      const gen = JSON.parse(new TextDecoder().decode(await getBytes(base + 'models/whisper-tiny/generation_config.json')));
      wm = await TronWhisper.create(ort, { encoder: got[0], decoder: got[1], tokenizer: tj, suppress: gen.suppress_tokens });
    } catch (e) { whisperErr = String(e && e.message || e); wm = null; }
  }
  // the whole lyric sync; env carries the modules (worker globals, or require() in Node tests)
  async function pipeline(env, d, post) {
    const { TronVoice, TronWhisper, TronWSync, TronLyricSync, wm } = env, t0 = Date.now();
    post({ type: 'progress', p: 0.13, label: 'Đang tìm chỗ có giọng hát' });
    const f = await TronVoice.features(d.L, d.R, { yield: false });
    const vo = await TronVoice.net(f);
    let lines = d.lines, W = TronLyricSync.words(lines);
    if (!W.length) return post({ type: 'done', words: [], lines: [], how: 'none', ms: Date.now() - t0 });
    let att = null, how = 'voice', lang = d.lang || null, order = null, heard = 0;
    if (wm && d.x16) {
      const text = lines.map(l => l.text).join(' ');
      if (!lang && TronLyricSync.isVietnamese(text)) lang = 'vi';
      const S = TronWSync.makeSession(TronWhisper, wm, d.x16, vo.voice, vo.fps, W, { lang });
      const skip = t => TronWSync.vocalSec(vo.voice, vo.fps, t, t + 30) < 1;
      if (!lang) { // language of the window with the most singing
        let bt = S.grid[0], bv = -1; for (const t of S.grid) { const v = TronWSync.vocalSec(vo.voice, vo.fps, t, t + 30); if (v > bv) { bv = v; bt = t; } }
        try { lang = await wm.detectLang(await S.enc(bt)); } catch (e) { lang = null; }
        S.setLang && S.setLang(lang);
      }
      // 1. listen: what is really sung, in what order (songs repeat lines, or sing them in another order)
      const segs = await TronWSync.listen(S, vo.voice, vo.fps, { useful: sg => TronLyricSync.heardCount(lines, sg), onProgress: p => post({ type: 'progress', p: 0.16 + 0.3 * p, label: 'Đang nghe ca sĩ hát câu nào trước' }) });
      const st = TronLyricSync.structure(lines, segs);
      heard = st.heard; env.segs = segs; env.path = st.path;
      if (st.changed) {
        order = st.order;
        lines = order.map((j, k) => ({ text: d.lines[j].text, sec: k > 0 && (!!d.lines[j].sec || order[k - 1] !== j - 1) }));
        W = TronLyricSync.words(lines); S.retarget(W);
      }
      // 2. where each word is sung
      const todo = S.grid.filter(t => !skip(t)).length || 1;
      const G0 = TronWSync.proportional(vo.voice, vo.fps, W);
      let n = 0;
      att = await TronWSync.evidence(S, G0, { fps: 25, margin: 0.3 * S.dur, presence: true, skip, lang, onProgress: () => { n++; post({ type: 'progress', p: 0.46 + 0.5 * Math.min(1, n / todo), label: `Đang nghe từng chữ: ${Math.min(n, todo)}/${todo} đoạn` }); } });
      how = 'whisper';
    }
    post({ type: 'progress', p: 0.97, label: 'Đang đặt hợp âm lên chữ' });
    // 3. one placement for the whole song (it may still add a repeat nobody wrote, e.g. the last chorus twice)
    const R = TronLyricSync.alignBest(vo.voice, vo.onset, vo.fps, lines, att ? { att } : { noRepeat: true });
    const idx = R.idx.map(k => order ? order[k] : k);
    post({ type: 'done', words: R.words.map(w => ({ s: +w.s.toFixed(3), e: +w.e.toFixed(3), line: w.line })), lines: R.lines.map(l => ({ s: +l.s.toFixed(3), e: +l.e.toFixed(3) })), idx, expansion: R.expansion, reordered: !!order, heard, heardSegs: env.segs || null, heardPath: env.path || null, how, lang, whisperErr: env.whisperErr || null, ms: Date.now() - t0 });
  }
  async function run(d) {
    if (!ready) ready = load(d.base);
    post({ type: 'progress', p: 0.02, label: 'Đang chuẩn bị bộ nghe lời' });
    await ready;
    return pipeline({ TronVoice, TronWhisper, TronWSync, TronLyricSync, wm, whisperErr }, d, post);
  }
  if (typeof module !== 'undefined' && module.exports) { module.exports = { pipeline }; return; }
  self.onmessage = e => {
    const d = e.data; if (!d || d.type !== 'run') return;
    run(d).catch(err => post({ type: 'error', message: String(err && err.message || err) }));
  };
})();
