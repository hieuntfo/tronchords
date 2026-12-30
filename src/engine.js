/* TRÒN engine — chord, key and beat recognition from audio. Pure JS, runs in browser and Node. */
(function (root) {
  'use strict';
  const PC = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

  // Chord qualities the engine can output. level: 0 = Dễ, 1 = Vừa, 2 = Nâng cao
  const QUALS = [
    { q: '', iv: [0, 4, 7], prior: 0, level: 0 },
    { q: 'm', iv: [0, 3, 7], prior: 0, level: 0 },
    { q: '7', iv: [0, 4, 7, 10], prior: -0.55, level: 1 },
    { q: 'm7', iv: [0, 3, 7, 10], prior: -0.7, level: 1 },
    { q: 'maj7', iv: [0, 4, 7, 11], prior: -0.8, level: 2 },
    { q: 'sus4', iv: [0, 5, 7], prior: -1.0, level: 1 },
    { q: 'sus2', iv: [0, 2, 7], prior: -1.3, level: 2 },
    { q: 'dim', iv: [0, 3, 6], prior: -1.3, level: 2 },
  ];

  // ---------- FFT (radix-2, in place) ----------
  function makeFFT(n) {
    const levels = Math.log2(n) | 0;
    const cos = new Float64Array(n / 2), sin = new Float64Array(n / 2);
    for (let i = 0; i < n / 2; i++) { cos[i] = Math.cos(2 * Math.PI * i / n); sin[i] = Math.sin(2 * Math.PI * i / n); }
    const rev = new Uint32Array(n);
    for (let i = 0; i < n; i++) { let r = 0, x = i; for (let j = 0; j < levels; j++) { r = (r << 1) | (x & 1); x >>= 1; } rev[i] = r; }
    return function (re, im) {
      for (let i = 0; i < n; i++) { const j = rev[i]; if (j > i) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
      for (let size = 2; size <= n; size <<= 1) {
        const half = size >> 1, step = n / size;
        for (let i = 0; i < n; i += size) {
          for (let j = i, k = 0; j < i + half; j++, k += step) {
            const l = j + half;
            const tre = re[l] * cos[k] + im[l] * sin[k];
            const tim = -re[l] * sin[k] + im[l] * cos[k];
            re[l] = re[j] - tre; im[l] = im[j] - tim; re[j] += tre; im[j] += tim;
          }
        }
      }
    };
  }
  function hann(n) { const w = new Float32Array(n); for (let i = 0; i < n; i++) w[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / n); return w; }

  // ---------- resample to ~11 kHz with a windowed-sinc low-pass ----------
  function downsample(x, sr) {
    const factor = Math.max(1, Math.round(sr / 11025));
    if (factor === 1) return { y: x, sr };
    const taps = 8 * factor + 1, h = new Float32Array(taps), fc = 0.45 / factor;
    let sum = 0;
    for (let i = 0; i < taps; i++) {
      const t = i - (taps - 1) / 2;
      const s = t === 0 ? 2 * fc : Math.sin(2 * Math.PI * fc * t) / (Math.PI * t);
      h[i] = s * (0.54 - 0.46 * Math.cos(2 * Math.PI * i / (taps - 1))); sum += h[i];
    }
    for (let i = 0; i < taps; i++) h[i] /= sum;
    const n = Math.floor(x.length / factor), y = new Float32Array(n), half = (taps - 1) / 2;
    for (let k = 0; k < n; k++) {
      const c = k * factor; let acc = 0;
      const a = Math.max(0, c - half), b = Math.min(x.length - 1, c + half);
      for (let i = a; i <= b; i++) acc += x[i] * h[i - c + half];
      y[k] = acc;
    }
    return { y, sr: sr / factor };
  }

  const yieldNow = () => new Promise(r => setTimeout(r, 0));

  // ---------- main analysis ----------
  async function features(samples, sampleRate, opts = {}) {
    const progress = opts.onProgress || (() => {});
    const t0 = Date.now();
    progress(0.02, 'Chuẩn bị âm thanh');
    const { y, sr } = downsample(samples, sampleRate);
    if (opts.yield) await yieldNow();

    // --- spectrogram for harmony: N=4096, hop=512
    const N = 4096, HOP = 512, win = hann(N), fft = makeFFT(N);
    const nFrames = Math.max(1, Math.floor((y.length - N) / HOP) + 1);
    const frameRate = sr / HOP;
    const binHz = sr / N;
    const MIDI_LO = 33, MIDI_HI = 96; // A1 .. C7
    const nSemi = MIDI_HI - MIDI_LO + 1;
    const kLo = Math.ceil(27.5 * Math.pow(2, (MIDI_LO - 21 - 0.5) / 12) / binHz);
    const kHi = Math.min(N / 2 - 1, Math.floor(27.5 * Math.pow(2, (MIDI_HI - 21 + 0.5) / 12) / binHz));
    const re = new Float64Array(N), im = new Float64Array(N);
    const magFrames = new Array(nFrames);
    const rms = new Float32Array(nFrames);

    // tuning estimate from a subset of frames
    const tuneHist = new Float64Array(2); // circular mean (cos, sin)
    for (let f = 0; f < nFrames; f++) {
      const off = f * HOP; let e = 0;
      for (let i = 0; i < N; i++) { const v = y[off + i] || 0; re[i] = v * win[i]; im[i] = 0; e += v * v; }
      rms[f] = Math.sqrt(e / N);
      fft(re, im);
      const mag = new Float32Array(kHi + 2);
      for (let k = 0; k <= kHi + 1; k++) mag[k] = Math.hypot(re[k], im[k]);
      magFrames[f] = mag;
      if (f % 3 === 0) {
        let mx = 0; for (let k = kLo; k <= kHi; k++) if (mag[k] > mx) mx = mag[k];
        for (let k = Math.max(kLo, 2); k < kHi; k++) {
          const m = mag[k];
          if (m > mx * 0.15 && m > mag[k - 1] && m >= mag[k + 1]) {
            const a = mag[k - 1], b = m, c = mag[k + 1];
            const p = 0.5 * (a - c) / (a - 2 * b + c || 1e-9);
            const fq = (k + p) * binHz;
            if (fq < 120) continue;
            const midi = 69 + 12 * Math.log2(fq / 440);
            const ang = 2 * Math.PI * (midi - Math.round(midi));
            tuneHist[0] += m * Math.cos(ang); tuneHist[1] += m * Math.sin(ang);
          }
        }
      }
      if (opts.yield && f % 400 === 0) { progress(0.05 + 0.35 * f / nFrames, 'Phân tích phổ âm'); await yieldNow(); }
    }
    const tuning = Math.atan2(tuneHist[1], tuneHist[0]) / (2 * Math.PI); // semitones, -0.5..0.5

    // semitone mapping weights per bin (triangular, tuned)
    const binMap = [];
    for (let k = kLo; k <= kHi; k++) {
      const fq = k * binHz; if (fq <= 0) continue;
      const midi = 69 + 12 * Math.log2(fq / 440) - tuning;
      const lo = Math.floor(midi), frac = midi - lo;
      if (lo >= MIDI_LO && lo <= MIDI_HI) binMap.push([k, lo - MIDI_LO, 1 - frac]);
      if (lo + 1 >= MIDI_LO && lo + 1 <= MIDI_HI) binMap.push([k, lo + 1 - MIDI_LO, frac]);
    }

    // global reference for log compression
    const peaks = [];
    for (let f = 0; f < nFrames; f += 4) { let mx = 0; const m = magFrames[f]; for (let k = kLo; k <= kHi; k++) if (m[k] > mx) mx = m[k]; peaks.push(mx); }
    peaks.sort((a, b) => a - b);
    const ref = peaks[Math.floor(peaks.length * 0.9)] || 1;

    const chroma = new Array(nFrames), bass = new Array(nFrames), energy = new Float32Array(nFrames);
    const semi = new Float64Array(nSemi), semiW = new Float64Array(nSemi);
    for (let f = 0; f < nFrames; f++) {
      semi.fill(0);
      const m = magFrames[f];
      for (let i = 0; i < binMap.length; i++) { const bm = binMap[i]; const v = m[bm[0]] / ref; semi[bm[1]] += v * v * bm[2]; }
      for (let s = 0; s < nSemi; s++) semi[s] = Math.log(1 + 400 * Math.sqrt(semi[s]));
      // whitening: subtract local mean over +-6 semitones
      for (let s = 0; s < nSemi; s++) {
        let acc = 0, c = 0;
        for (let d = -6; d <= 6; d++) { const j = s + d; if (j >= 0 && j < nSemi) { acc += semi[j]; c++; } }
        semiW[s] = Math.max(0, semi[s] - 0.85 * acc / c);
      }
      const ch = new Float32Array(12), bs = new Float32Array(12);
      let en = 0;
      for (let s = 0; s < nSemi; s++) {
        const midi = s + MIDI_LO, pc = midi % 12, v = semiW[s];
        // weight mid register more than extremes
        const wReg = midi < 48 ? 0.6 : midi > 84 ? 0.5 : 1;
        ch[pc] += v * wReg; en += v;
        if (midi <= 55) bs[pc] += v * (midi <= 50 ? 1 : 0.5);
      }
      chroma[f] = ch; bass[f] = bs; energy[f] = en;
      magFrames[f] = null;
    }
    if (opts.yield) { progress(0.45, 'Dò nhịp'); await yieldNow(); }

    // --- onset envelope for beats: N=1024, hop=256
    const on = onsetEnvelope(y, sr);
    const beatInfo = trackBeats(on.env, on.fr);
    let beats = beatInfo.beats.map(b => b / on.fr);
    const duration = samples.length / sampleRate;
    if (beats.length < 4) { // fall back to a fixed grid
      const period = 60 / 100; beats = []; for (let t = 0; t < duration; t += period) beats.push(t);
    }
    if (opts.yield) { progress(0.55, 'Gom theo phách'); await yieldNow(); }

    // --- beat-synchronous features
    const edges = [0, ...beats.filter(t => t > 0.05), duration];
    const segs = [];
    for (let i = 0; i < edges.length - 1; i++) {
      const a = edges[i], b = edges[i + 1]; if (b - a < 0.05) continue;
      const fa = Math.max(0, Math.floor(a * frameRate - (N / HOP) / 2 + 0.5)), fb = Math.min(nFrames - 1, Math.ceil(b * frameRate - (N / HOP) / 2));
      const ch = new Float64Array(12), bs = new Float64Array(12); let en = 0, cnt = 0, r = 0;
      for (let f = Math.max(0, fa); f <= Math.max(fa, fb); f++) {
        if (!chroma[f]) continue;
        for (let p = 0; p < 12; p++) { ch[p] += chroma[f][p]; bs[p] += bass[f][p]; }
        en += energy[f]; r += rms[f]; cnt++;
      }
      if (cnt) { for (let p = 0; p < 12; p++) { ch[p] /= cnt; bs[p] /= cnt; } en /= cnt; r /= cnt; }
      segs.push({ start: a, end: b, chroma: ch, bass: bs, energy: en, rms: r });
    }
    return { segs, bpm: beatInfo.bpm, duration, tuning, t0 };
  }

  const DEC = {
    // chosen on 79 real songs (JamendoLyrics) against a reference chord recogniser, same gain on every fold:
    // real mixes change chord far more often than the old sticky settings allowed, and the bass decides a lot
    stayU: 0.62, stayBar: 0.02, stayHalf: 0.1, stayBeat: 0.2, // chance a chord continues on the next beat (97 states)
    wC: 24, wB: 4, bassRoot: 0.6, diat: 0.5,                   // emission weights
    qPrior: { '7': -1.5, 'm7': -1.65, 'maj7': -1.75, 'sus4': -1.95, 'sus2': -2.25, 'dim': -2.25 }, // colour chords only when clear
    minBeats: 2, mergeN: false,                                // a one-beat chord goes to the neighbour that explains it better
  };
  // decode chords from beat-synchronous features; P holds tunable parameters (defaults in DEC)
  function decode(F, P = {}) {
    P = Object.assign({}, DEC, P);
    const segs = F.segs, duration = F.duration, tuning = F.tuning;
    // --- key
    const key = estimateKey(segs);

    // --- chord decoding
    const tpl = buildTemplates(P.qPrior);
    // "no chord" only where the music is really quiet compared with the rest of the song:
    // dense real mixes give flat chroma, and a flat template would otherwise win whole songs
    // and where the chroma is much flatter than is usual for this song (drums only, noise)
    const enSorted = segs.map(s => s.energy).sort((a, b) => a - b), enMed = enSorted[enSorted.length >> 1] || 0;
    const flat = s => { let a = 0, q = 0; for (let i = 0; i < 12; i++) { a += s.chroma[i]; q += s.chroma[i] * s.chroma[i]; } return q > 0 ? a / Math.sqrt(12 * q) : 1; };
    const fl = segs.map(flat), flSorted = [...fl].sort((a, b) => a - b), flMed = flSorted[flSorted.length >> 1] || 0.9;
    segs.forEach((s, i) => { s.quiet = s.energy < Math.max(1e-3, 0.12 * enMed); s.flatN = (fl[i] - flMed) / Math.max(0.02, 1 - flMed) > 0.4; });
    const emis = segs.map(s => emission(s, tpl, key, P));
    // pass 1: uniform transitions
    let path = viterbi(emis, tpl.length, () => P.stayU);
    // estimate bar phase from where chords change
    const phase = barPhase(path);
    // pass 2: metrical transitions
    path = viterbi(emis, tpl.length, i => {
      const pos = ((i - phase) % 4 + 4) % 4;
      return pos === 0 ? P.stayBar : pos === 2 ? P.stayHalf : P.stayBeat;
    });

    // --- refine key from the decoded chords, then decode once more with the refined key
    const key2 = keyFromChords(path.map(i => tpl[i]), segs, key);
    if (key2.root !== key.root || key2.mode !== key.mode) {
      Object.assign(key, key2);
      const emis2 = segs.map(s => emission(s, tpl, key, P));
      for (let i = 0; i < emis.length; i++) emis[i] = emis2[i];
      path = viterbi(emis, tpl.length, i => { const pos = ((i - phase) % 4 + 4) % 4; return pos === 0 ? P.stayBar : pos === 2 ? P.stayHalf : P.stayBeat; });
    }

    // --- a chord that lasts a single beat between two others is usually a passing note or noise:
    // give those beats to the neighbour that explains them better (P.minBeats = shortest chord kept)
    if (P.minBeats > 1) {
      for (let pass = 0; pass < 2; pass++) {
        let i = 0;
        while (i < path.length) {
          let j = i; while (j + 1 < path.length && path[j + 1] === path[i]) j++;
          const len = j - i + 1;
          if (len < P.minBeats && (i > 0 || j < path.length - 1)) {
            const a = i > 0 ? path[i - 1] : -1, b = j < path.length - 1 ? path[j + 1] : -1;
            let sa = 0, sb = 0; for (let k = i; k <= j; k++) { if (a >= 0) sa += emis[k][a]; if (b >= 0) sb += emis[k][b]; }
            const pick = a < 0 ? b : b < 0 ? a : (sa >= sb ? a : b);
            if (tpl[path[i]].root >= 0 || P.mergeN) for (let k = i; k <= j; k++) path[k] = pick;
          }
          i = j + 1;
        }
      }
    }
    // --- assemble chord segments
    const chords = [];
    for (let i = 0; i < segs.length; i++) {
      const id = path[i]; const last = chords[chords.length - 1];
      if (last && last.id === id) { last.end = segs[i].end; last.beats.push(i); continue; }
      chords.push({ id, start: segs[i].start, end: segs[i].end, beats: [i] });
    }
    for (const c of chords) {
      const t = tpl[c.id];
      c.name = t.name; c.root = t.root; c.quality = t.q;
      // confidence: margin of chosen vs best different chord, averaged over beats
      const alt = new Float64Array(tpl.length);
      let margin = 0;
      for (const b of c.beats) {
        const e = emis[b]; let best = -Infinity;
        for (let k = 0; k < tpl.length; k++) { alt[k] += e[k]; if (k !== c.id && e[k] > best) best = e[k]; }
        margin += e[c.id] - best;
      }
      margin /= c.beats.length;
      c.confidence = 1 / (1 + Math.exp(-(margin * 1.6 + 0.4)));
      c.alternatives = Array.from(alt.keys()).filter(k => k !== c.id && tpl[k].name !== 'N')
        .sort((a, b) => alt[b] - alt[a]).slice(0, 4).map(k => tpl[k].name);
      delete c.id;
    }
    // merge tiny segments (< 0.7 beat) into neighbours
    const out = [];
    for (const c of chords) {
      const last = out[out.length - 1];
      if (last && last.name === c.name) { last.end = c.end; last.beats.push(...c.beats); continue; }
      out.push(c);
    }

    const bpm = F.bpm;
    return {
      version: 'tron-engine 0.1',
      duration, bpm: Math.round(bpm), tuningCents: Math.round(tuning * 100),
      key: key.name, keyRoot: key.root, keyMode: key.mode,
      beats: segs.map(s => s.start), barPhase: phase,
      chords: out.map(c => ({ start: +c.start.toFixed(3), end: +c.end.toFixed(3), name: c.name, root: c.root, quality: c.quality, confidence: +c.confidence.toFixed(2), alternatives: c.alternatives, beatCount: c.beats.length, firstBeat: c.beats[0] })),
      ms: Date.now() - F.t0,
    };
  }

  async function analyze(samples, sampleRate, opts = {}) {
    const progress = opts.onProgress || (() => {});
    const F = await features(samples, sampleRate, opts);
    if (opts.yield) { progress(0.6, 'Nhận hợp âm'); await yieldNow(); }
    const r = decode(F, opts.params);
    progress(1, 'Xong');
    return r;
  }

  function onsetEnvelope(y, sr) {
    const N = 1024, HOP = 256, win = hann(N), fft = makeFFT(N);
    const n = Math.max(1, Math.floor((y.length - N) / HOP) + 1);
    const re = new Float64Array(N), im = new Float64Array(N);
    const kMax = Math.min(N / 2, Math.floor(4000 / (sr / N)));
    let prev = new Float32Array(kMax);
    const env = new Float32Array(n);
    for (let f = 0; f < n; f++) {
      const off = f * HOP;
      for (let i = 0; i < N; i++) { re[i] = (y[off + i] || 0) * win[i]; im[i] = 0; }
      fft(re, im);
      const cur = new Float32Array(kMax); let flux = 0;
      for (let k = 1; k < kMax; k++) { cur[k] = Math.log(1 + 100 * Math.hypot(re[k], im[k])); const d = cur[k] - prev[k]; if (d > 0) flux += d; }
      env[f] = flux; prev = cur;
    }
    // remove slow trend, half-wave rectify, normalise
    const fr = sr / HOP, w = Math.round(fr * 0.5);
    const out = new Float32Array(n); let mx = 0;
    for (let f = 0; f < n; f++) {
      let acc = 0, c = 0; for (let j = Math.max(0, f - w); j <= Math.min(n - 1, f + w); j++) { acc += env[j]; c++; }
      out[f] = Math.max(0, env[f] - acc / c); if (out[f] > mx) mx = out[f];
    }
    if (mx > 0) for (let f = 0; f < n; f++) out[f] /= mx;
    return { env: out, fr };
  }

  function trackBeats(env, fr) {
    const n = env.length;
    if (n < fr * 4) return { beats: [], bpm: 0 };
    const minLag = Math.floor(fr * 60 / 200), maxLag = Math.ceil(fr * 60 / 50);
    const ac = new Float64Array(maxLag + 2);
    for (let lag = minLag - 1; lag <= maxLag + 1; lag++) { let s = 0; for (let i = lag; i < n; i++) s += env[i] * env[i - lag]; ac[lag] = s / (n - lag); }
    // tempo prior centred near 110 BPM; also reward harmonics (2x lag) agreement
    let best = minLag, bestScore = -Infinity;
    for (let lag = minLag; lag <= maxLag; lag++) {
      const bpm = 60 * fr / lag;
      const prior = Math.exp(-0.5 * Math.pow(Math.log2(bpm / 100) / 0.75, 2));
      const l2 = lag * 2 <= maxLag + 1 ? ac[Math.min(lag * 2, maxLag + 1)] : 0;
      const sc = (ac[lag] + 0.5 * l2) * prior;
      if (sc > bestScore) { bestScore = sc; best = lag; }
    }
    // parabolic refinement
    const a = ac[best - 1], b = ac[best], c = ac[best + 1];
    const period = best + 0.5 * (a - c) / (a - 2 * b + c || 1e-9);
    // dynamic programming (Ellis 2007)
    const alpha = 100, score = new Float64Array(n), backlink = new Int32Array(n).fill(-1);
    for (let t = 0; t < n; t++) {
      let bestPrev = -1, bestVal = -Infinity;
      const lo = Math.max(0, Math.round(t - 2 * period)), hi = Math.round(t - period / 2);
      for (let p = lo; p <= hi; p++) {
        const v = score[p] - alpha * Math.pow(Math.log((t - p) / period), 2);
        if (v > bestVal) { bestVal = v; bestPrev = p; }
      }
      score[t] = env[t] + (bestPrev >= 0 ? bestVal : 0);
      backlink[t] = bestPrev;
    }
    // start from the best score in the last period
    let t = n - 1, bv = -Infinity;
    for (let i = Math.max(0, Math.floor(n - period)); i < n; i++) if (score[i] > bv) { bv = score[i]; t = i; }
    const beats = [];
    while (t >= 0) { beats.push(t); t = backlink[t]; }
    beats.reverse();
    return { beats, bpm: 60 * fr / period };
  }

  // Krumhansl–Kessler key profiles
  const KK_MAJ = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
  const KK_MIN = [6.33, 2.68, 3.52, 5.38, 2.60, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];
  function corr(a, b) {
    const ma = a.reduce((s, v) => s + v, 0) / 12, mb = b.reduce((s, v) => s + v, 0) / 12;
    let n = 0, da = 0, db = 0;
    for (let i = 0; i < 12; i++) { n += (a[i] - ma) * (b[i] - mb); da += (a[i] - ma) ** 2; db += (b[i] - mb) ** 2; }
    return n / Math.sqrt(da * db || 1e-9);
  }
  function estimateKey(segs) {
    const g = new Float64Array(12), gb = new Float64Array(12);
    for (const s of segs) for (let p = 0; p < 12; p++) { g[p] += s.chroma[p] * (s.end - s.start); gb[p] += s.bass[p] * (s.end - s.start); }
    // bass helps tonic choice
    const mix = Array.from(g, (v, i) => v + 0.5 * gb[i]);
    let best = null;
    for (let r = 0; r < 12; r++) {
      const rot = i => mix[(i + r) % 12];
      const arr = Array.from({ length: 12 }, (_, i) => rot(i));
      const cM = corr(arr, KK_MAJ), cm = corr(arr, KK_MIN);
      if (!best || cM > best.score) best = { root: r, mode: 'major', score: cM };
      if (cm > best.score) best = { root: r, mode: 'minor', score: cm };
    }
    best.name = PC[best.root] + (best.mode === 'minor' ? 'm' : '');
    return best;
  }

  // Score the 24 keys by how well the decoded chords fit; tonic chord at start/end weighs extra.
  function keyFromChords(seq, segs, fallback) {
    const W = { 0: 1.0, 5: 0.75, 7: 0.85, 2: 0.5, 4: 0.35, 9: 0.55 };
    const chords = seq.map((t, i) => ({ t, d: segs[i].end - segs[i].start })).filter(x => x.t.root >= 0);
    if (chords.length < 4) return fallback;
    const first = chords[0].t, last = chords[chords.length - 1].t;
    let best = null;
    for (let r = 0; r < 12; r++) for (const mode of ['major', 'minor']) {
      const tonic = mode === 'major' ? r : (r + 3) % 12;
      let sc = 0;
      for (const { t, d } of chords) {
        const deg = (t.root - tonic + 12) % 12;
        const isMaj = t.q !== 'm' && t.q !== 'm7' && t.q !== 'dim';
        const fit = (isMaj && (deg === 0 || deg === 5 || deg === 7)) || (!isMaj && t.q !== 'dim' && (deg === 2 || deg === 4 || deg === 9));
        if (fit) sc += d * W[deg]; else if (mode === 'minor' && deg === 4 && isMaj) sc += d * 0.6; else sc -= d * 0.4;
      }
      // tonic emphasis: the home chord of this mode
      const home = mode === 'major' ? { root: r, min: false } : { root: r, min: true };
      const isHome = t => t.root === home.root && ((t.q === 'm' || t.q === 'm7') === home.min);
      let homeDur = 0; for (const { t, d } of chords) if (isHome(t)) homeDur += d;
      sc += 0.35 * homeDur;
      if (isHome(first)) sc += 3; if (isHome(last)) sc += 4;
      if (!best || sc > best.score) best = { root: r, mode, score: sc };
    }
    best.name = PC[best.root] + (best.mode === 'minor' ? 'm' : '');
    return best;
  }

  function buildTemplates(qPrior) {
    const tpl = [];
    for (let r = 0; r < 12; r++) for (const Q of QUALS) {
      const v = new Float64Array(12);
      Q.iv.forEach((iv, idx) => {
        const w = idx === 0 ? 1.0 : (iv === 10 || iv === 11) ? 0.85 : 1.0;
        for (let h = 1; h <= 5; h++) {
          const pc = (r + iv + Math.round(12 * Math.log2(h))) % 12;
          v[pc] += w * Math.pow(0.55, h - 1);
        }
      });
      const nrm = Math.hypot(...v); for (let i = 0; i < 12; i++) v[i] /= nrm;
      tpl.push({ name: PC[r] + Q.q, root: r, q: Q.q, iv: Q.iv, v, prior: qPrior && qPrior[Q.q] != null ? qPrior[Q.q] : Q.prior });
    }
    tpl.push({ name: 'N', root: -1, q: 'N', iv: [], v: new Float64Array(12).fill(1 / Math.sqrt(12)), prior: -1.5 });
    return tpl;
  }

  function diatonicBonus(t, key) {
    if (t.root < 0) return 0;
    const tonic = key.mode === 'major' ? key.root : (key.root + 3) % 12; // relative major
    const deg = (t.root - tonic + 12) % 12;
    const major = t.q === '' || t.q === '7' || t.q === 'maj7' || t.q === 'sus4' || t.q === 'sus2';
    const minor = t.q === 'm' || t.q === 'm7';
    if (major && (deg === 0 || deg === 5 || deg === 7)) return 0.9;
    if (minor && (deg === 2 || deg === 4 || deg === 9)) return 0.9;
    if (t.q === 'dim' && deg === 11) return 0.5;
    // common borrowed / secondary chords
    if (major && (deg === 4 || deg === 2 || deg === 9 || deg === 10)) return 0.35; // III (V/vi), II (V/V), VI, bVII
    if (minor && deg === 5) return 0.3; // iv
    return 0;
  }

  function emission(seg, tpl, key, P = DEC) {
    const c = seg.chroma, b = seg.bass;
    const nc = Math.hypot(...c) || 1e-9, nb = Math.max(...b) || 1e-9;
    const e = new Float64Array(tpl.length);
    const quiet = seg.quiet != null ? seg.quiet : seg.energy < 1e-3;
    for (let k = 0; k < tpl.length; k++) {
      const t = tpl[k]; let s = 0;
      for (let i = 0; i < 12; i++) s += t.v[i] * c[i];
      s /= nc;
      let bassTerm = 0;
      if (t.root >= 0) {
        bassTerm = b[t.root] / nb; // bass on the root
        // bass on another chord tone is fine (inversion), off-chord bass penalised mildly
        let bestOther = 0; for (const iv of t.iv) bestOther = Math.max(bestOther, b[(t.root + iv) % 12] / nb);
        bassTerm = P.bassRoot * bassTerm + (1 - P.bassRoot) * bestOther;
      }
      e[k] = P.wC * s + P.wB * bassTerm + t.prior + P.diat * diatonicBonus(t, key);
      if (t.root < 0) e[k] = quiet ? 20 : 14 * s + t.prior - (seg.flatN ? 0 : 6);
    }
    return e;
  }

  function viterbi(emis, K, stayProbAt) {
    const T = emis.length; if (!T) return [];
    const dp = new Float64Array(K), bp = [];
    for (let k = 0; k < K; k++) dp[k] = emis[0][k];
    for (let t = 1; t < T; t++) {
      const ps = stayProbAt(t), ls = Math.log(ps), lc = Math.log((1 - ps) / (K - 1));
      let bestPrev = 0; for (let k = 1; k < K; k++) if (dp[k] > dp[bestPrev]) bestPrev = k;
      const nd = new Float64Array(K), back = new Int16Array(K);
      for (let k = 0; k < K; k++) {
        const stay = dp[k] + ls, change = dp[bestPrev] + lc;
        if (stay >= change || bestPrev === k) { nd[k] = stay + emis[t][k]; back[k] = k; }
        else { nd[k] = change + emis[t][k]; back[k] = bestPrev; }
      }
      dp.set(nd); bp.push(back);
    }
    let k = 0; for (let i = 1; i < K; i++) if (dp[i] > dp[k]) k = i;
    const path = new Array(T); path[T - 1] = k;
    for (let t = T - 1; t > 0; t--) { k = bp[t - 1][k]; path[t - 1] = k; }
    return path;
  }

  function barPhase(path) {
    const cnt = [0, 0, 0, 0];
    for (let i = 1; i < path.length; i++) if (path[i] !== path[i - 1]) cnt[i % 4]++;
    let best = 0; for (let p = 1; p < 4; p++) if (cnt[p] > cnt[best]) best = p;
    return best;
  }

  // ---------- realtime chroma for "follow my playing" ----------
  function liveChroma(freqDb, sampleRate, fftSize) {
    const binHz = sampleRate / fftSize, ch = new Float64Array(12);
    for (let k = 1; k < freqDb.length; k++) {
      const f = k * binHz; if (f < 70 || f > 2000) continue;
      const mag = Math.pow(10, freqDb[k] / 20);
      const midi = 69 + 12 * Math.log2(f / 440);
      const pc = ((Math.round(midi) % 12) + 12) % 12;
      ch[pc] += Math.log(1 + 1e4 * mag);
    }
    return ch;
  }
  function matchChord(ch, names, parse) {
    const tpl = buildTemplates();
    const nc = Math.hypot(...ch) || 1e-9;
    return names.map(n => {
      const p = parse(n); if (!p) return 0;
      const t = tpl.find(x => x.root === p.root && x.q === p.engineQ) || tpl.find(x => x.root === p.root && x.q === (p.minor ? 'm' : ''));
      if (!t) return 0; let s = 0; for (let i = 0; i < 12; i++) s += t.v[i] * ch[i]; return s / nc;
    });
  }

  const api = { analyze, features, decode, PC, QUALS, liveChroma, matchChord, buildTemplates, makeFFT };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.TronEngine = api;
})(typeof self !== 'undefined' ? self : this);
