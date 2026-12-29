const fs = require('fs'), V = require('/home/claude/tron/src/voice.js'), C = require('./evalcore.js');
const folds = JSON.parse(fs.readFileSync('/home/claude/data/folds.json'));
(async () => {
  for (const k of ['0', '1', '2', '3']) {
    V.load(JSON.parse(fs.readFileSync(`/home/claude/data/vm-fold${k}.json`)));
    for (const id of folds[k]) {
      const a = C.loadAudio(id), f = await V.features(a.L, a.R), o = await V.net(f), out = new Float32Array(f.T * 2);
      for (let t = 0; t < f.T; t++) { out[2 * t] = o.voice[t]; out[2 * t + 1] = o.onset[t]; }
      fs.writeFileSync(`/home/claude/data/prob/${id}.f32`, Buffer.from(out.buffer));
    }
    console.log('fold', k, 'done');
  }
})();
