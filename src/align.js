/* TRÒN align — place pasted lyric lines on the music without speech recognition.
   1) vocal activity: energy of what sits in the centre of the stereo mix (where the voice usually is),
      in the voice band, above a rolling baseline of the accompaniment;
   2) sung phrases = runs of vocal activity;
   3) dynamic programming assigns lines to phrases in order, so each line's sung length matches its syllable count.
   Vietnamese is one syllable per word, which makes syllable counts reliable. */
(function (root) {
  'use strict';
  const VI = /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/;
  function syllables(line) {
    const words = String(line).toLowerCase().normalize('NFC').split(/[\s,.;:!?…"“”()\-–—/]+/).filter(Boolean);
    let n = 0;
    for (const w of words) {
      if (VI.test(w) || w.length <= 3) { n += 1; continue; }
      const g = w.match(/[aeiouy]+/g); let k = g ? g.length : 1;
      if (k > 1 && /e$/.test(w) && !/le$/.test(w)) k--;
      n += Math.max(1, k);
    }
    return Math.max(1, n);
  }
  function quant(arr, q) { const a = Float32Array.from(arr).sort(); return a[Math.min(a.length - 1, Math.max(0, Math.floor(q * (a.length - 1))))]; }
  const yieldNow = () => new Promise(r => setTimeout(r, 0));

  async function vocalActivity(L, R, sr, opt = {}) {
    const factor = Math.max(1, Math.round(sr / 11025)), n = Math.floor(L.length / factor), fs = sr / factor;
    const mid = new Float32Array(n), side = new Float32Array(n), stereo = !!R;
    for (let i = 0; i < n; i++) {
      let a = 0, b = 0; for (let k = 0; k < factor; k++) { const l = L[i * factor + k], r = R ? R[i * factor + k] : l; a += l + r; b += l - r; }
      mid[i] = a / (2 * factor); side[i] = b / (2 * factor);
    }
    const ENG = root.TronEngine || (typeof require !== 'undefined' ? require('./engine.js') : null);
    const N = 1024, HOP = 256, fft = ENG.makeFFT(N), win = new Float32Array(N);
    for (let i = 0; i < N; i++) win[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / N);
    const frames = Math.max(1, Math.floor((n - N) / HOP) + 1), fr = fs / HOP;
    const k0 = Math.ceil(350 / (fs / N)), k1 = Math.floor(4000 / (fs / N)), K = k1 - k0 + 1;
    // per frame, per bin: magnitude of the part that is identical in both channels (centre), then
    // a median across time removes drum hits (harmonic/percussive split), leaving sustained, centred sound
    const spec = new Float32Array(frames * K);
    const lr = new Float64Array(N), li = new Float64Array(N), rr = new Float64Array(N), ri = new Float64Array(N);
    const Lx = new Float32Array(n), Rx = new Float32Array(n);
    for (let i = 0; i < n; i++) { Lx[i] = mid[i] + side[i]; Rx[i] = mid[i] - side[i]; }
    for (let f = 0; f < frames; f++) {
      const o = f * HOP;
      for (let i = 0; i < N; i++) { lr[i] = Lx[o + i] * win[i]; li[i] = 0; rr[i] = Rx[o + i] * win[i]; ri[i] = 0; }
      fft(lr, li); if (stereo) fft(rr, ri);
      for (let k = k0; k <= k1; k++) {
        let m;
        if (stereo) {
          const pl = lr[k] * lr[k] + li[k] * li[k], pr = rr[k] * rr[k] + ri[k] * ri[k];
          const cr = lr[k] * rr[k] + li[k] * ri[k], ci = li[k] * rr[k] - lr[k] * ri[k];
          const sim = 2 * Math.hypot(cr, ci) / (pl + pr + 1e-12);
          m = Math.sqrt((pl + pr) / 2) * Math.pow(sim, 10);
        } else m = Math.hypot(lr[k], li[k]);
        spec[f * K + (k - k0)] = m;
      }
      if (opt.yield && f % 2000 === 0) { if (opt.onProgress) opt.onProgress(0.5 * f / frames); await yieldNow(); }
    }
    const e = new Float32Array(frames), tmp = new Float32Array(9), H = 4;
    for (let f = 0; f < frames; f++) {
      let c = 0;
      for (let k = 0; k < K; k++) {
        let q = 0; for (let d = -H; d <= H; d++) { const g = Math.min(frames - 1, Math.max(0, f + d)); tmp[q++] = spec[g * K + k]; }
        tmp.sort(); c += tmp[H];
      }
      e[f] = Math.log(1e-6 + c);
      if (opt.yield && f % 2000 === 0) { if (opt.onProgress) opt.onProgress(0.5 + 0.3 * f / frames); await yieldNow(); }
    }
    // rolling baseline: low percentile of the last few seconds = the accompaniment without the voice
    const W = Math.round(fr * 2), base = new Float32Array(frames), step = 6;
    for (let f = 0; f < frames; f += step) {
      const a = Math.max(0, f - W), b = Math.min(frames, f + W);
      const q = quant(e.subarray(a, b), 0.2);
      for (let j = f; j < Math.min(frames, f + step); j++) base[j] = q;
    }
    const v = new Float32Array(frames), sm = Math.max(1, Math.round(fr * 0.15));
    for (let f = 0; f < frames; f++) { let s = 0, c = 0; for (let j = Math.max(0, f - sm); j <= Math.min(frames - 1, f + sm); j++) { s += e[j] - base[j]; c++; } v[f] = s / c; }
    return { v, fr, stereo };
  }

  function phrases(v, fr, from, to) {
    const a = Math.max(0, Math.floor(from * fr)), b = Math.min(v.length, Math.ceil(to * fr));
    const part = v.subarray(a, b);
    // Otsu threshold: best split between "accompaniment only" and "voice on top"
    const lo = quant(part, 0.02), hi = quant(part, 0.98), B = 64, hist = new Float64Array(B);
    for (const x of part) hist[Math.min(B - 1, Math.max(0, Math.floor((x - lo) / (hi - lo + 1e-9) * B)))]++;
    let tot = part.length, sumAll = 0; for (let i = 0; i < B; i++) sumAll += i * hist[i];
    let wB = 0, sumB = 0, best = 0, bi = B / 2;
    for (let i = 0; i < B; i++) { wB += hist[i]; if (!wB || wB === tot) continue; sumB += i * hist[i]; const mB = sumB / wB, mF = (sumAll - sumB) / (tot - wB), between = wB * (tot - wB) * (mB - mF) * (mB - mF); if (between > best) { best = between; bi = i; } }
    const thr = lo + (bi + 0.5) / B * (hi - lo);
    let segs = [], cur = null;
    for (let f = a; f < b; f++) {
      if (v[f] > thr) { if (!cur) cur = { s: f, e: f }; cur.e = f; }
      else if (cur && f - cur.e > 0.3 * fr) { segs.push(cur); cur = null; }
    }
    if (cur) segs.push(cur);
    segs = segs.filter(s => (s.e - s.s) / fr >= 0.4).map(s => ({ s: s.s / fr, e: (s.e + 1) / fr, f0: s.s, f1: s.e }));
    return { segs, thr };
  }

  // split long phrases at their deepest dip until there are enough candidates
  function splitTo(segs, v, fr, want) {
    let guard = 0;
    while (segs.length < want && guard++ < 400) {
      let bi = -1, bl = 0; segs.forEach((s, i) => { if (s.e - s.s > bl) { bl = s.e - s.s; bi = i; } });
      if (bi < 0 || bl < 1.6) break;
      const s = segs[bi], a = s.f0 + Math.round((s.f1 - s.f0) * 0.2), b = s.f0 + Math.round((s.f1 - s.f0) * 0.8);
      let m = a; for (let f = a; f <= b; f++) if (v[f] < v[m]) m = f;
      segs.splice(bi, 1, { s: s.s, e: m / fr, f0: s.f0, f1: m }, { s: m / fr, e: s.e, f0: m, f1: s.f1 });
    }
    return segs;
  }

  function dpAlign(lines, segs) {
    const Nl = lines.length, M = segs.length, INF = 1e18, MAXG = 6;
    const syl = lines.map(syllables), totSyl = syl.reduce((a, b) => a + b, 0);
    const active = segs.reduce((a, s) => a + (s.e - s.s), 0);
    const run = rate => {
      const f = Array.from({ length: Nl + 1 }, () => new Float64Array(M + 1).fill(INF));
      const bk = Array.from({ length: Nl + 1 }, () => new Int32Array(M + 1).fill(-2));
      f[0][0] = 0;
      for (let j = 1; j <= M; j++) { f[0][j] = f[0][j - 1] + 0.6 + 1.2 * (segs[j - 1].e - segs[j - 1].s); bk[0][j] = -1; }
      for (let i = 1; i <= Nl; i++) for (let j = 1; j <= M; j++) {
        const sk = f[i][j - 1] + 0.6 + 1.2 * (segs[j - 1].e - segs[j - 1].s);
        if (sk < f[i][j]) { f[i][j] = sk; bk[i][j] = -1; }
        for (let k = j; k >= Math.max(1, j - MAXG + 1); k--) {
          if (f[i - 1][k - 1] >= INF) continue;
          const D = segs[j - 1].e - segs[k - 1].s, E = syl[i - 1] / rate;
          let gaps = 0; for (let q = k; q < j; q++) gaps += Math.max(0, segs[q].s - segs[q - 1].e - 0.35);
          const c = 3 * Math.pow(Math.log(Math.max(0.2, D) / E), 2) + 2.2 * gaps + 0.15 * (j - k);
          if (f[i - 1][k - 1] + c < f[i][j]) { f[i][j] = f[i - 1][k - 1] + c; bk[i][j] = k; }
        }
      }
      const starts = new Array(Nl); let i = Nl, j = M;
      if (f[Nl][M] >= INF) return null;
      while (i > 0 && j > 0) { const k = bk[i][j]; if (k === -1) { j--; continue; } starts[i - 1] = segs[k - 1].s; i--; j = k - 1; }
      return { starts, cost: f[Nl][M] };
    };
    let rate = totSyl / Math.max(1, active);
    let res = run(rate);
    if (res) { // refine the singing rate once from the first pass
      let d = 0; for (let i = 0; i < Nl; i++) { const e = i + 1 < Nl ? res.starts[i + 1] : res.starts[i] + syl[i] / rate; d += Math.min(e - res.starts[i], syl[i] / rate * 2); }
      rate = totSyl / Math.max(1, d); res = run(rate) || res;
    }
    return res ? { starts: res.starts, rate } : null;
  }

  // Bar-level alignment: lines start near bar lines, take a whole number of bars, and sing over bars
  // where the centre voice band is active. Much steadier than frame thresholds.
  function barAlign(lines, va, bars, from, to) {
    const fr = va.fr, v = va.v, syl = lines.map(syllables);
    const B = []; for (let i = 0; i + 1 < bars.length; i++) if (bars[i + 1] > from && bars[i] < to) B.push({ s: bars[i], e: bars[i + 1] });
    if (B.length < lines.length) return null;
    const act = B.map(b => { let s = 0, c = 0; for (let f = Math.floor(b.s * fr); f < Math.min(v.length, Math.ceil(b.e * fr)); f++) { s += v[f]; c++; } return c ? s / c : 0; });
    const sorted = [...act].sort((a, b) => a - b), med = sorted[Math.floor(sorted.length / 2)], spread = (sorted[Math.floor(sorted.length * 0.9)] - sorted[Math.floor(sorted.length * 0.1)]) || 1;
    const z = act.map(a => (a - med) / spread * 2);
    const Nl = lines.length, M = B.length, INF = 1e18, MAXL = 6, barDur = (B[B.length - 1].e - B[0].s) / M;
    const totSyl = syl.reduce((a, b) => a + b, 0);
    const run = rate => {
      const f = Array.from({ length: Nl + 1 }, () => new Float64Array(M + 1).fill(INF)), bk = Array.from({ length: Nl + 1 }, () => new Int32Array(M + 1).fill(-2));
      f[0][0] = 0;
      const skip = j => 0.4 + 1.6 * Math.max(0, z[j - 1] + 0.2);
      for (let j = 1; j <= M; j++) { f[0][j] = f[0][j - 1] + skip(j); bk[0][j] = -1; }
      for (let i = 1; i <= Nl; i++) for (let j = 1; j <= M; j++) {
        const sk = f[i][j - 1] + skip(j); if (sk < f[i][j]) { f[i][j] = sk; bk[i][j] = -1; }
        for (let k = j; k >= Math.max(1, j - MAXL + 1); k--) {
          if (f[i - 1][k - 1] >= INF) continue;
          const D = (j - k + 1) * barDur, E = syl[i - 1] / rate;
          let quiet = 0; for (let q = k; q <= j; q++) quiet += Math.max(0, 0.3 - z[q - 1]);
          const c = 2.5 * Math.pow(Math.log(D / E), 2) + 1.4 * quiet;
          if (f[i - 1][k - 1] + c < f[i][j]) { f[i][j] = f[i - 1][k - 1] + c; bk[i][j] = k; }
        }
      }
      if (f[Nl][M] >= INF) return null;
      const st = new Array(Nl); let i = Nl, j = M;
      while (i > 0 && j > 0) { const k = bk[i][j]; if (k === -1) { j--; continue; } st[i - 1] = k - 1; i--; j = k - 1; }
      return st;
    };
    // singing rate: try a range and keep the best-scoring fit of active bars
    const activeBars = z.filter(x => x > 0).length || M / 2;
    let rate = totSyl / (activeBars * barDur), st = run(rate);
    if (!st) return null;
    // refine each start: a pickup can begin up to one beat before the bar
    const beat = barDur / 4;
    const starts = st.map(bi => {
      const b0 = B[bi].s, lo = Math.max(0, Math.floor((b0 - beat * 1.1) * fr)), hi = Math.min(v.length - 1, Math.ceil((b0 + beat) * fr));
      const thr = med + 0.25 * spread;
      for (let f = lo; f <= hi; f++) if (v[f] > thr) { let ok = 0; for (let g = f; g < Math.min(v.length, f + Math.round(0.3 * fr)); g++) if (v[g] > thr) ok++; if (ok > 0.6 * 0.3 * fr) return f / fr; }
      return b0;
    });
    return { starts, rate };
  }

  async function alignLyrics(L, R, sr, lines, opt = {}) {
    const va = await vocalActivity(L, R, sr, opt);
    const from = opt.from || 0, to = opt.to || L.length / sr;
    let out = null;
    if (opt.bars && opt.bars.length > lines.length) out = barAlign(lines, va, opt.bars, from, to);
    let segsN = 0;
    if (!out) {
      let { segs } = phrases(va.v, va.fr, from, to);
      segs = splitTo(segs, va.v, va.fr, Math.ceil(lines.length * 1.25)); segsN = segs.length;
      out = segs.length ? dpAlign(lines, segs) : null;
      if (!out) {
        const syl = lines.map(syllables), tot = syl.reduce((a, b) => a + b, 0), a0 = segs.length ? segs[0].s : from, a1 = segs.length ? segs[segs.length - 1].e : to;
        let t = a0; out = { starts: syl.map(s => { const st = t; t += (a1 - a0) * s / tot; return st; }), rate: tot / Math.max(1, a1 - a0), fallback: true };
      }
    }
    if (opt.onProgress) opt.onProgress(1);
    return { times: out.starts.map(t => Math.max(0, t - 0.05)), rate: out.rate, phrases: segsN, stereo: va.stereo, fallback: !!out.fallback, byBars: !!(opt.bars && !segsN) };
  }

  const api = { alignLyrics, syllables, vocalActivity, phrases };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.TronAlign = api;
})(typeof self !== 'undefined' ? self : this);
