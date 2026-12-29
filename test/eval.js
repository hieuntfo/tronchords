'use strict';
const E = require('../src/engine.js');
const { makeSong } = require('./synth.js');

const MAJ = new Set(['', '7', 'maj7']), MIN = new Set(['m', 'm7']);
const fam = q => MAJ.has(q) ? 'maj' : MIN.has(q) ? 'min' : q;
function parse(name) { if (name === 'N') return { root: -1, q: 'N' }; const m = name.match(/^([A-G]#?)(.*)$/); return { root: E.PC.indexOf(m[1]), q: m[2] }; }

async function evalSong(seed, opts) {
  const s = makeSong(seed, opts);
  const res = await E.analyze(s.samples, s.sr);
  const step = 0.05; let tot = 0, root = 0, majmin = 0, mmTot = 0, full = 0;
  const at = (list, t) => list.find(c => t >= c.start && t < c.end);
  for (let t = 0; t < s.duration - 0.1; t += step) {
    const g = at(s.labels, t); if (!g) continue;
    const pr = at(res.chords, t); const p = pr ? parse(pr.name) : { root: -1, q: 'N' };
    tot++;
    if (g.root === p.root) root++;
    if (g.q === p.q && g.root === p.root) full++;
    if (g.q === 'N' || MAJ.has(g.q) || MIN.has(g.q)) {
      mmTot++;
      if ((g.q === 'N' && p.q === 'N') || (g.root === p.root && fam(g.q) === fam(p.q))) majmin++;
    }
  }
  const keyOk = res.key === s.key || (() => { // relative key counts as half-correct, report separately
    return false; })();
  const tempoOk = Math.abs(res.bpm - s.bpm) / s.bpm < 0.04 || Math.abs(res.bpm - 2 * s.bpm) / s.bpm < 0.08 || Math.abs(2 * res.bpm - s.bpm) / s.bpm < 0.08;
  return { seed, bpm: s.bpm, bpmEst: res.bpm, key: s.key, keyEst: res.key, keyOk, tempoOk, tuning: s.tuningCents, tuningEst: res.tuningCents,
    root: root / tot, majmin: majmin / mmTot, full: full / tot, ms: res.ms, chords: res.chords.length, gt: s.labels.length, inst: s.inst };
}

(async () => {
  const N = +(process.argv[2] || 24), vocab = process.argv[3] || 'full', hard = process.argv[4] === 'hard';
  const rows = [];
  for (let i = 1; i <= N; i++) rows.push(await evalSong(1000 + i * 7, { vocab, hard }));
  const avg = k => rows.reduce((s, r) => s + r[k], 0) / rows.length;
  for (const r of rows) console.log(`seed ${r.seed} bpm ${r.bpm}/${r.bpmEst} key ${r.key}/${r.keyEst} tune ${r.tuning}/${r.tuningEst} root ${(r.root * 100).toFixed(0)} majmin ${(r.majmin * 100).toFixed(0)} full ${(r.full * 100).toFixed(0)} ${r.ms}ms`);
  console.log(`\nSONGS ${rows.length} vocab=${vocab} hard=${hard}`);
  console.log(`root ${(avg('root') * 100).toFixed(1)}%  majmin ${(avg('majmin') * 100).toFixed(1)}%  full ${(avg('full') * 100).toFixed(1)}%`);
  console.log(`key exact ${(rows.filter(r => r.keyOk).length / rows.length * 100).toFixed(0)}%  tempo ${(rows.filter(r => r.tempoOk).length / rows.length * 100).toFixed(0)}%  avg ms ${avg('ms').toFixed(0)}`);
})();
