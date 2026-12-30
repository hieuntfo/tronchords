// Repeats the lyrics leave out ("ĐK x2", final chorus written once): does choosing among expansions by
// DP cost + a per-word penalty pick the right one? Negatives: full JamendoLyrics lyrics (nothing to add).
// Positives: the same songs with one copy of a back-to-back repeated block (or line) removed.
const fs = require('fs'), C = require('./evalcore.js'), S = require('/home/claude/tron/src/lyricsync.js');
const tag = 'b1';
const norm = t => t.toLowerCase().replace(/[^\p{L}\p{N} ]/gu, '').trim();
function load(id) {
  const j = JSON.parse(fs.readFileSync(`/home/claude/data/ws2/${tag}-${id}.json`));
  const b = fs.readFileSync(`/home/claude/data/prob/${id}.f32`), x = new Float32Array(b.buffer, b.byteOffset, b.length / 4), T = x.length / 2;
  const v = new Float32Array(T), o = new Float32Array(T); for (let t = 0; t < T; t++) { v[t] = x[2 * t]; o[t] = x[2 * t + 1]; }
  const eb = fs.readFileSync(`/home/claude/data/ws2/${tag}-${id}.E`), E = new Float32Array(eb.buffer, eb.byteOffset, eb.length / 4);
  return { v, o, E, T: j.T, has: j.has };
}
// lines: original lines; idx: list of original line indices (the lyrics as given / expanded); rows from the full song
function run(D, lines, W0, idx) {
  const wStart = []; W0.forEach((w, i) => { if (wStart[w.line] == null) wStart[w.line] = i; });
  const L = idx.map((j, k) => ({ text: lines[j].text, sec: k > 0 && (lines[j].sec || idx[k - 1] !== j - 1) }));
  const W = S.words(L), map = []; idx.forEach(j => { let k = wStart[j]; while (k < W0.length && W0[k].line === j) map.push(k++); });
  const E2 = new Float32Array(W.length * D.T), has = new Uint8Array(W.length);
  map.forEach((src, i) => { E2.set(D.E.subarray(src * D.T, (src + 1) * D.T), i * D.T); has[i] = D.has[src]; });
  const R = S.align(D.v, D.o, 50, L, { att: { E: E2, T: D.T, has } });
  return { R, nW: W.length, idx };
}
function blocksOf(idx, lines) { const B = []; idx.forEach((j, k) => { if (k === 0 || lines[j].sec || idx[k - 1] !== j - 1) B.push([]); B[B.length - 1].push(j); }); return B; }
// the expansions TRÒN tries for lyrics as given (idx)
function candidates(idx, lines) {
  const B = blocksOf(idx, lines), key = b => b.map(j => norm(lines[j].text)).join('|'), out = [{ name: 'asis', idx }];
  const last = B[B.length - 1];
  out.push({ name: 'last×2', idx: idx.concat(last) });
  out.push({ name: 'last×3', idx: idx.concat(last, last) });
  out.push({ name: 'lastLine×2', idx: idx.concat([idx[idx.length - 1]]) });
  // a chorus (a block that appears more than once): double its last appearance
  const seen = new Map(); B.forEach((b, i) => { const k = key(b); seen.set(k, (seen.get(k) || []).concat(i)); });
  for (const [k, occ] of seen) if (occ.length > 1) { const bi = occ[occ.length - 1]; if (bi === B.length - 1) continue; const flat = B.slice(0, bi + 1).flat().concat(B[bi], B.slice(bi + 1).flat()); out.push({ name: 'chorus×2@' + bi, idx: flat }); }
  return out;
}
const ids = (process.argv[2] === 'all' ? C.M.map(s => s.id) : JSON.parse(fs.readFileSync('/home/claude/data/folds.json'))[process.argv[2] || '0']).filter(id => fs.existsSync(`/home/claude/data/ws2/${tag}-${id}.json`));
const rows = [];
for (const id of ids) {
  const s = C.byId[id], lines = s.lyrics, W0 = S.words(lines), D = load(id), n = lines.length, all = [...Array(n).keys()];
  const B = blocksOf(all, lines), key = b => b.map(j => norm(lines[j].text)).join('|');
  const tests = [{ kind: 'neg', given: all, truth: all }];
  for (let i = 1; i < B.length; i++) if (key(B[i]) === key(B[i - 1])) tests.push({ kind: 'pos-block', given: all.filter(j => !B[i].includes(j)), truth: all });
  for (let j = 1; j < n; j++) if (norm(lines[j].text) === norm(lines[j - 1].text) && j === n - 1) tests.push({ kind: 'pos-line', given: all.slice(0, j), truth: all });
  for (const t of tests) {
    const cs = candidates(t.given, lines).map(c => ({ ...c, ...run(D, lines, W0, c.idx) }));
    const base = cs[0];
    rows.push({ id, kind: t.kind, cands: cs.map(c => ({ name: c.name, d: (c.R.cost - base.R.cost), extra: c.nW - base.nW, right: c.idx.join(',') === t.truth.join(',') })) });
  }
  process.stdout.write('.');
}
fs.writeFileSync(`/tmp/rep-${process.argv[2] || '0'}.json`, JSON.stringify(rows));
console.log('\n', rows.length, 'tests');
