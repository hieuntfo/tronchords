// cache engine beat features for each Jamendo song (+ Thứ 3) so decode variants can be compared fast
const fs = require('fs'), EN = require('/home/claude/tron/src/engine.js');
const M = JSON.parse(fs.readFileSync('/home/claude/data/manifest.json'));
const list = M.map(s => ({ id: s.id, f: `/home/claude/data/jl/${s.id}.f32` })).concat([{ id: 'thu3', f: '/home/claude/vn/thu3.22k.f32' }]);
(async () => {
  for (const s of list) {
    const out = `/home/claude/data/feat-eng/${s.id}.json`; if (fs.existsSync(out)) continue;
    const b = fs.readFileSync(s.f), x = new Float32Array(b.buffer, b.byteOffset, b.length / 4);
    const n = x.length / 2, mono = new Float32Array(n); for (let k = 0; k < n; k++) mono[k] = 0.5 * (x[2 * k] + x[2 * k + 1]);
    const F = await EN.features(mono, 22050, {});
    F.segs = F.segs.map(g => ({ start: g.start, end: g.end, chroma: Array.from(g.chroma), bass: Array.from(g.bass), energy: g.energy, rms: g.rms }));
    fs.writeFileSync(out, JSON.stringify(F)); console.log(s.id);
  }
})();
