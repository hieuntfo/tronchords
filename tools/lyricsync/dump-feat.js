const fs = require('fs'), V = require('/home/claude/tron/src/voice.js'), C = require('./evalcore.js');
const part = +process.argv[2], parts = +process.argv[3];
(async () => {
  for (let i = part; i < C.M.length; i += parts) {
    const s = C.M[i], out = `/home/claude/data/feat/${s.id}.f32`; if (fs.existsSync(out)) continue;
    const a = C.loadAudio(s.id), t0 = Date.now(), f = await V.features(a.L, a.R);
    fs.writeFileSync(out, Buffer.from(f.x.buffer));
    // labels: voice (inside a word), onset (word start)
    const lab = new Uint8Array(f.T * 2), fps = f.fps;
    for (const w of s.words) { const a0 = Math.max(0, Math.round(w.s * fps)), a1 = Math.min(f.T, Math.round(w.e * fps)); for (let t = a0; t < a1; t++) lab[t * 2] = 1; const o = Math.round(w.s * fps); if (o < f.T) lab[o * 2 + 1] = 1; }
    fs.writeFileSync(`/home/claude/data/feat/${s.id}.lab`, Buffer.from(lab.buffer));
    console.log(i, s.id.slice(0, 30), f.T, ((Date.now() - t0) / 1000).toFixed(2) + 's');
  }
})();
