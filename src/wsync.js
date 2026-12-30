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
