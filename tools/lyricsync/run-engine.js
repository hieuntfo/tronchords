// cache chord engine output (beats, bars, chords) for each song
const fs = require('fs'), EN = require('/home/claude/tron/src/engine.js');
const M = JSON.parse(fs.readFileSync('/home/claude/data/manifest.json'));
const part = +process.argv[2], parts = +process.argv[3];
(async () => {
  for (let i = part; i < M.length; i += parts) {
    const s = M[i], out = `/home/claude/data/eng/${s.id}.json`;
    if (fs.existsSync(out)) continue;
    const b = fs.readFileSync(`/home/claude/data/jl/${s.id}.f32`), x = new Float32Array(b.buffer, b.byteOffset, b.length / 4);
    const n = x.length / 2, mono = new Float32Array(n);
    for (let k = 0; k < n; k++) mono[k] = 0.5 * (x[2 * k] + x[2 * k + 1]);
    const t0 = Date.now(); const r = await EN.analyze(mono, 22050, {});
    fs.writeFileSync(out, JSON.stringify({ beats: r.beats, barPhase: r.barPhase, bpm: r.bpm, key: r.key, chords: r.chords.map(c => ({ s: c.start, e: c.end, n: c.name })) }));
    console.log(i, s.id, ((Date.now() - t0) / 1000).toFixed(1) + 's', r.bpm, r.chords.length);
  }
})();
