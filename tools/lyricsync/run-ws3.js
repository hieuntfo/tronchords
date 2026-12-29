// broad evidence (no greedy pass) -> DP -> narrow evidence -> DP; cache both evidence matrices
const fs = require('fs'), ort = require('/home/claude/ort/node_modules/onnxruntime-node'), WH = require('/home/claude/tron/src/whisper.js'), WS = require('/home/claude/tron/src/wsync.js'), S = require('/home/claude/tron/src/lyricsync.js'), C = require('./evalcore.js');
const MD = '/home/claude/models/wtiny/package/models/Xenova/whisper-tiny', LANG = { English: 'en', French: 'fr', German: 'de', Spanish: 'es' };
const part = +process.argv[2], parts = +process.argv[3], tag = process.env.TAG || 'b1';
const PD = { attShift: 0.35, wAtt: 0.25 }, MB = +(process.env.MB || 0.3);
(async () => {
  const wm = await WH.create(ort, { encoder: MD + '/onnx/encoder_model_quantized.onnx', decoder: MD + '/onnx/decoder_model_merged_quantized.onnx', tokenizer: JSON.parse(fs.readFileSync(MD + '/tokenizer.json')), providers: ['cpu'] });
  const ids = (process.env.IDS ? process.env.IDS.split(',') : C.M.map(s => s.id));
  for (let n = part; n < ids.length; n += parts) {
    const id = ids[n], out = `/home/claude/data/ws2/${tag}-${id}`; if (fs.existsSync(out + '.json')) continue;
    const s = C.byId[id], b = fs.readFileSync(`/home/claude/data/w16/${id}.f32`), x = new Float32Array(b.buffer, b.byteOffset, b.length / 4);
    const pb = fs.readFileSync(`/home/claude/data/prob/${id}.f32`), pr = new Float32Array(pb.buffer, pb.byteOffset, pb.length / 4), T = pr.length / 2, pv = new Float32Array(T), po = new Float32Array(T); for (let t = 0; t < T; t++) { pv[t] = pr[2 * t]; po[t] = pr[2 * t + 1]; }
    const W = S.words(s.lyrics), t0 = Date.now();
    const SS = WS.makeSession(WH, wm, x, pv, 50, W, { lang: LANG[s.lang] });
    const G0 = WS.proportional(pv, 50, W);
    const skip = t => WS.vocalSec(pv, 50, t, t + 30) < 1;
    const E1 = await WS.evidence(SS, G0, { fps: 25, margin: MB * s.dur, presence: true, skip });
    const t1 = Date.now();
    const R1 = S.align(pv, po, 50, s.lyrics, { ...PD, att: E1 });
    const E2 = await WS.evidence(SS, R1.words, { fps: 25, margin: 4, presence: true, skip });
    const t2 = Date.now();
    fs.writeFileSync(out + '.E', Buffer.from(E2.E.buffer)); fs.writeFileSync(out + '.E1', Buffer.from(E1.E.buffer));
    fs.writeFileSync(out + '.json', JSON.stringify({ R1: R1.words.map(w => ({ s: w.s, e: w.e })), G0, T: E2.T, has: Array.from(E2.has), has1: Array.from(E1.has), calls1: E1.wins.reduce((a, w) => a + w.calls, 0), calls2: E2.wins.reduce((a, w) => a + w.calls, 0), nWin: SS.grid.length, ms: [t1 - t0, t2 - t1] }));
    console.log(n, id.slice(0, 30), ((t1 - t0) / 1000).toFixed(0) + 's+' + ((t2 - t1) / 1000).toFixed(0) + 's', 'calls', E1.wins.reduce((a, w) => a + w.calls, 0), E2.wins.reduce((a, w) => a + w.calls, 0));
  }
})();
