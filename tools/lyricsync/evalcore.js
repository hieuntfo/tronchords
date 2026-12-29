// shared evaluation: line-start error and "chord lands on the right word"
const fs = require('fs');
const M = JSON.parse(fs.readFileSync('/home/claude/data/manifest.json'));
const SPLIT = JSON.parse(fs.readFileSync('/home/claude/data/split.json'));
const byId = Object.fromEntries(M.map(s => [s.id, s]));
function loadAudio(id) {
  const b = fs.readFileSync(`/home/claude/data/jl/${id}.f32`), x = new Float32Array(b.buffer, b.byteOffset, b.length / 4);
  const n = x.length / 2, L = new Float32Array(n), R = new Float32Array(n);
  for (let k = 0; k < n; k++) { L[k] = x[2 * k]; R[k] = x[2 * k + 1]; }
  return { L, R, sr: 22050 };
}
const eng = id => JSON.parse(fs.readFileSync(`/home/claude/data/eng/${id}.json`));
// predicted word timings from line starts/ends: words share the line in proportion to syllables
function wordsFromLines(song, starts, ends, syl) {
  const out = [];
  song.lines.forEach((l, i) => {
    const ws = l.text.split(/\s+/).filter(Boolean), n = ws.map(syl), tot = n.reduce((a, b) => a + b, 0);
    let t = starts[i]; const d = Math.max(0.2, ends[i] - starts[i]);
    ws.forEach((w, k) => { const dd = d * n[k] / tot; out.push({ s: t, e: t + dd }); t += dd; });
  });
  return out;
}
function wordAt(W, c, look = 2) {
  for (let k = 0; k < W.length; k++) { if (W[k].s <= c && c < W[k].e) return k; if (W[k].s > c) return W[k].s - c <= look ? k : -1; }
  return -1;
}
function score(song, pred, chords) {
  // pred: { starts:[], words:[{s,e}] }
  const err = song.lines.map((l, i) => Math.abs(pred.starts[i] - l.s));
  const GW = song.words; let n = 0, ex = 0, near = 0;
  for (const c of chords) {
    if (c.n === 'N') continue;
    // a chord change during singing (or just before a word)
    let g = -1; for (let k = 0; k < GW.length; k++) if (GW[k].s - 0.25 <= c.s && c.s < GW[k].e) { g = k; break; }
    if (g < 0) continue;
    n++; const p = wordAt(pred.words, c.s);
    if (p === g) ex++; if (p >= 0 && Math.abs(p - g) <= 1) near++;
  }
  return { err, n, ex, near };
}
function summary(rows, label) {
  const all = rows.flatMap(r => r.err).sort((a, b) => a - b), pc = f => (all.filter(f).length / all.length * 100).toFixed(1);
  const n = rows.reduce((a, r) => a + r.n, 0), ex = rows.reduce((a, r) => a + r.ex, 0), near = rows.reduce((a, r) => a + r.near, 0);
  const s = `${label}: lines ${all.length} median ${all[all.length >> 1].toFixed(2)}s mean ${(all.reduce((a, b) => a + b, 0) / all.length).toFixed(2)}s ≤0.3s ${pc(e => e <= 0.3)}% ≤0.5s ${pc(e => e <= 0.5)}% ≤1s ${pc(e => e <= 1)}% | chord→word exact ${(ex / n * 100).toFixed(1)}% ±1 ${(near / n * 100).toFixed(1)}% (n=${n})`;
  console.log(s); return s;
}
module.exports = { M, SPLIT, byId, loadAudio, eng, wordsFromLines, score, summary };
