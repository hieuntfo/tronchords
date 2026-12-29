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
  const DEF = { fps: 25, eps: 0.03, wv: 0.5, wd: 1.2, wdHold: 0.25, wo: 1.0, kIn: 0.35, gIn: 1.0, kLine: 0.0, gLine: 0.0, maxSyl: 0.9, rateIters: 2, wa: 1.0, anSigma: 0.25, anCap: 9, anShift: 0, wAtt: 0.25, attLo: -2, attHi: 4, attBias: 0, attShift: 0.35 };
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
  const api = { syllables, words, align, placeChords, toChordPro, isVietnamese, DEF };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.TronLyricSync = api;
})(typeof self !== 'undefined' ? self : this);
