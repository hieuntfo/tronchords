// compare engine decode (with params) against madmom reference chords on real songs
const fs = require('fs'), EN = require('/home/claude/tron/src/engine.js');
const PC = EN.PC;
function famE(n) { if (n === 'N') return null; const m = n.match(/^([A-G]#?)(.*)$/), q = m[2]; return [PC.indexOf(m[1]), (q === 'm' || q === 'm7' || q === 'dim') ? 1 : 0]; }
function famM(l) { if (l === 'N' || l === 'X') return null; const [r, q] = l.split(':'); return [PC.indexOf(r), q === 'min' ? 1 : 0]; }
function segScore(A, B, dur) { // directional hamming: 1 - (sum over A segs of (len - max overlap with B))/dur
  let miss = 0;
  for (const a of A) { let best = 0; for (const b of B) { const o = Math.min(a[1], b[1]) - Math.max(a[0], b[0]); if (o > best) best = o; } miss += (a[1] - a[0]) - best; }
  return 1 - miss / dur;
}
const FEAT = {}; const feat = id => FEAT[id] || (FEAT[id] = JSON.parse(fs.readFileSync(`/home/claude/data/feat-eng/${id}.json`)));
function evalSong(id, P) {
  const F = feat(id); const segs = F.segs.map(s => Object.assign({}, s));
  const r = EN.decode(Object.assign({}, F, { segs, t0: Date.now() }), P);
  const ref = JSON.parse(fs.readFileSync(`/home/claude/data/mm/${id}.json`));
  let tot = 0, rt = 0, mm = 0; const E = r.chords;
  let ei = 0, ri = 0;
  for (let t = 0.05; t < F.duration; t += 0.1) {
    while (ri < ref.length - 1 && ref[ri][1] <= t) ri++;
    while (ei < E.length - 1 && E[ei].end <= t) ei++;
    const g = famM(ref[ri][2]); if (!g) continue;
    const p = E[ei] && E[ei].start <= t ? famE(E[ei].name) : null;
    tot++; if (p && p[0] === g[0]) { rt++; if (p[1] === g[1]) mm++; }
  }
  const A = E.map(c => [c.start, c.end]), B = ref.map(c => [c[0], c[1]]);
  return { id, root: rt / tot, mm: mm / tot, under: segScore(B, A, F.duration), over: segScore(A, B, F.duration), nE: E.length, nR: ref.length, key: r.key, r };
}
function evalSet(ids, P, verbose) {
  const rows = ids.map(id => evalSong(id, P)); const avg = k => rows.reduce((s, r) => s + r[k], 0) / rows.length;
  if (verbose) for (const r of rows) console.log(r.id.padEnd(48), (r.root * 100).toFixed(0), (r.mm * 100).toFixed(0), 'seg', (r.under * 100).toFixed(0), (r.over * 100).toFixed(0), r.nE, r.nR);
  return { root: avg('root'), mm: avg('mm'), under: avg('under'), over: avg('over'), seg: avg('under') * 0 + rows.reduce((s, r) => s + Math.min(r.under, r.over), 0) / rows.length, n: rows.length, rows };
}
module.exports = { evalSong, evalSet };
if (require.main === module) {
  const ids = fs.readdirSync('/home/claude/data/mm').map(f => f.replace('.json', '')).filter(id => fs.existsSync(`/home/claude/data/feat-eng/${id}.json`));
  const P = process.argv[2] ? JSON.parse(process.argv[2]) : {};
  const s = evalSet(ids, P, process.argv[3] === 'v');
  console.log(`n ${s.n} root ${(s.root * 100).toFixed(1)} majmin ${(s.mm * 100).toFixed(1)} under ${(s.under * 100).toFixed(1)} over ${(s.over * 100).toFixed(1)} segmin ${(s.seg * 100).toFixed(1)}`);
}
