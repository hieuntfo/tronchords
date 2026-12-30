const fs = require('fs'), { evalSet } = require('./ceval.js');
const ids = fs.readdirSync('/home/claude/data/mm').map(f => f.replace('.json', '')).filter(id => fs.existsSync(`/home/claude/data/feat-eng/${id}.json`) && id !== 'thu3');
const score = s => s.mm + 0.5 * s.seg; // agreement first, then segmentation
let P = JSON.parse(process.argv[2] || '{}');
const grid = process.env.G2 ? { stayBar: [0.012, 0.02, 0.03, 0.045], stayHalf: [0.04, 0.07, 0.1, 0.14], stayBeat: [0.12, 0.2, 0.3, 0.4], wB: [4, 6, 8, 11], wC: [20, 24, 30, 38], bassRoot: [0.3, 0.4, 0.5, 0.6], diat: [0, 0.5, 1, 1.5, 2.5], q7: [-2, -1, -0.55, 0, 0.4] } : { stayBar: [0.03, 0.06, 0.1, 0.15, 0.25], stayHalf: [0.1, 0.18, 0.25, 0.4, 0.6], stayBeat: [0.3, 0.45, 0.6, 0.75, 0.9], wB: [1.4, 2.5, 4, 6, 8], wC: [8, 11, 14, 18, 24], bassRoot: [0.5, 0.7, 0.9, 1], diat: [0, 0.5, 1, 1.5] };
let best = evalSet(ids, P); console.log('start', JSON.stringify(P), (best.mm * 100).toFixed(1), (best.seg * 100).toFixed(1));
for (let round = 0; round < 2; round++) for (const k of Object.keys(grid)) {
  for (const v of grid[k]) {
    if (P[k] === v) continue;
    const Q = Object.assign({}, P, { [k]: v }); if (k === 'q7') { Q.qPrior = { '7': v, 'm7': v - 0.15, 'maj7': v - 0.25, 'sus4': v - 0.45, 'sus2': v - 0.75, 'dim': v - 0.75 }; }
    const s = evalSet(ids, Q);
    if (score(s) > score(best) + 1e-4) { best = s; P = Q; console.log('  ', k, v, 'root', (s.root * 100).toFixed(1), 'mm', (s.mm * 100).toFixed(1), 'seg', (s.seg * 100).toFixed(1)); }
  }
}
console.log('BEST', JSON.stringify(P), 'root', (best.root * 100).toFixed(1), 'mm', (best.mm * 100).toFixed(1), 'seg', (best.seg * 100).toFixed(1));
