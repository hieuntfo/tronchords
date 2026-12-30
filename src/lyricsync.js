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
