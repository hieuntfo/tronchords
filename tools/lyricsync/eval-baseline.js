// baseline: the existing heuristic aligner (src/align.js)
const C = require('./evalcore.js'), A = require('/home/claude/tron/src/align.js');
const ids = process.argv[2] === 'all' ? C.M.map(s => s.id) : C.SPLIT.test;
(async () => {
  const rows = [];
  for (const id of ids) {
    const s = C.byId[id], au = C.loadAudio(id), e = C.eng(id);
    const beats = e.beats, bars = beats.filter((b, i) => ((i - e.barPhase) % 4 + 4) % 4 === 0);
    const lines = s.lines.map(l => l.text);
    const r = await A.alignLyrics(au.L, au.R, au.sr, lines, { bars: process.argv[3] === 'bars' ? bars : null });
    const st = r.times, en = st.map((t, i) => Math.min(i + 1 < st.length ? st[i + 1] : t + 10, t + A.syllables(lines[i]) / r.rate));
    const pred = { starts: st, words: C.wordsFromLines(s, st, en, A.syllables) };
    const sc = C.score(s, pred, e.chords); rows.push(sc);
    const med = sc.err.slice().sort((a, b) => a - b)[sc.err.length >> 1];
    console.log(id.slice(0, 34).padEnd(34), 'median', med.toFixed(2), 'word', (sc.ex / sc.n * 100).toFixed(0) + '%');
  }
  C.summary(rows, 'BASELINE align.js' + (process.argv[3] === 'bars' ? ' +bars' : ''));
})();
