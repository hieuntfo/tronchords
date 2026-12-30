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
