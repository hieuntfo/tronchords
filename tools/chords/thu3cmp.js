const { evalSong } = require('./ceval.js');
const P = JSON.parse(process.argv[2] || '{}');
const r = evalSong('thu3', P);
console.log('thu3 root', (r.root * 100).toFixed(1), 'mm', (r.mm * 100).toFixed(1), 'segs', r.nE, 'ref', r.nR);
const d = r.r.chords.map(c => c.beatCount); const h = {}; d.forEach(x => h[Math.min(x, 9)] = (h[Math.min(x, 9)] || 0) + 1); console.log('beats per chord', JSON.stringify(h));
console.log(r.r.chords.filter(c => c.start < 110).map(c => `${c.start.toFixed(1)} ${c.name}`).join(' | '));
