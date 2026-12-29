const fs = require('fs'), C = require('./evalcore.js'), S = require('/home/claude/tron/src/lyricsync.js');
const folds = JSON.parse(fs.readFileSync('/home/claude/data/folds.json'));
const which = process.argv[2] || 'tune', mode = process.argv[3] || 'final', tag = process.env.TAG || 'g1';
let ids = which === 'test' ? folds['1'] : which === 'all' ? Object.values(folds).flat() : which === 'tune' ? [...folds['0'], ...folds['2'], ...folds['3']] : which.split(',');
ids = ids.filter(id => fs.existsSync(`/home/claude/data/ws2/${tag}-${id}.json`));
if (process.env.SHARD) { const [k, n] = process.env.SHARD.split('/').map(Number); ids = ids.filter((_, i) => i % n === k); }
const P = JSON.parse(process.env.P || '{}'), verbose = !!process.env.V;
const rows = [];
for (const id of ids) {
  const s = C.byId[id], j = JSON.parse(fs.readFileSync(`/home/claude/data/ws2/${tag}-${id}.json`));
  let words;
  if (mode === 'R1') words = j.R1; else if (mode === 'G0') words = j.G0.map(g => ({ s: g.s, e: g.s + 0.3 }));
  else if (mode === 'p1') words = j.p1.map((w, i) => w ? { s: w.s - 0.35, e: w.e - 0.35 } : { s: 0, e: 0.1 });
  else {
    const b = fs.readFileSync(`/home/claude/data/prob/${id}.f32`), x = new Float32Array(b.buffer, b.byteOffset, b.length / 4), T = x.length / 2;
    const v = new Float32Array(T), o = new Float32Array(T); for (let t = 0; t < T; t++) { v[t] = x[2 * t]; o[t] = x[2 * t + 1]; }
    const eb = fs.readFileSync(`/home/claude/data/ws2/${tag}-${id}.E`), E = new Float32Array(eb.buffer, eb.byteOffset, eb.length / 4);
    let att = { E, T: j.T, has: j.has };
    if (P.useE1) { const e1 = fs.readFileSync(`/home/claude/data/ws2/${tag}-${id}.E1`), E1 = new Float32Array(e1.buffer, e1.byteOffset, e1.length / 4); if (P.useE1 === 'only') att = { E: E1, T: j.T, has: j.has1 }; else { const M = new Float32Array(E.length); for (let q = 0; q < E.length; q++) M[q] = Math.max(E[q], E1[q] * P.e1w); att = { E: M, T: j.T, has: j.has.map((h, i) => h || j.has1[i]) }; } }
    const anchors = P.anchors ? j.p1.map(w => w ? { t: w.s - 0.35, w: P.anchors } : null) : null;
    words = S.align(v, P.noOnset ? null : o, 50, s.lyrics, { ...P, att, anchors, wa: 1 }).words;
  }
  const W = S.words(s.lyrics), starts = []; W.forEach((w, i) => { if (starts[w.line] == null) starts[w.line] = words[i].s; });
  const sc = C.score(s, { starts, words }, C.eng(id).chords); rows.push(sc);
  if (verbose) { const e = sc.err.slice().sort((a, b) => a - b); console.log(id.slice(0, 30).padEnd(30), '≤0.5', (sc.err.filter(z => z <= 0.5).length / sc.err.length * 100).toFixed(0) + '%', 'med', e[e.length >> 1].toFixed(2)); }
}
if (process.env.ROWS) fs.writeFileSync(process.env.ROWS, JSON.stringify(rows)); else C.summary(rows, `${which} ${mode} ${JSON.stringify(P)} (${rows.length})`);
