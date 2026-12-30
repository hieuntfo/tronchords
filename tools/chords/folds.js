const fs = require('fs'), { evalSet } = require('./ceval.js');
const F = JSON.parse(fs.readFileSync('/home/claude/data/folds.json'));
const P = JSON.parse(process.argv[2] || '{}');
for (const k of Object.keys(F)) { const s = evalSet(F[k].filter(id => fs.existsSync(`/home/claude/data/mm/${id}.json`)), P); console.log('fold', k, 'n', s.n, 'root', (s.root * 100).toFixed(1), 'mm', (s.mm * 100).toFixed(1), 'seg', (s.seg * 100).toFixed(1)); }
