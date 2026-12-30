// listening step on JamendoLyrics (complete lyrics, sung in order): how often does it wrongly reorder or add lines?
const fs = require('fs'), ort = require('/home/claude/ort/node_modules/onnxruntime-node');
const C = require('./evalcore.js'), WH = require('/home/claude/tron/src/whisper.js'), WS = require('/home/claude/tron/src/wsync.js'), S = require('/home/claude/tron/src/lyricsync.js');
const MD = '/home/claude/tron/public/models/whisper-tiny/';
const part = +process.argv[2], parts = +process.argv[3];
(async () => {
  const wm = await WH.create(ort, { encoder: MD + 'encoder_model_quantized.onnx', decoder: MD + 'decoder_model_merged_quantized.onnx', tokenizer: JSON.parse(fs.readFileSync(MD + 'tokenizer.json')), suppress: JSON.parse(fs.readFileSync(MD + 'generation_config.json')).suppress_tokens, providers: ['cpu'] });
  for (let i = part; i < C.M.length; i += parts) {
    const s = C.M[i], out = `/home/claude/data/heard/${s.id}.json`; if (fs.existsSync(out)) continue;
    const b = fs.readFileSync(`/home/claude/data/w16/${s.id}.f32`), x16 = new Float32Array(b.buffer, b.byteOffset, b.length / 4);
    const pb = fs.readFileSync(`/home/claude/data/prob/${s.id}.f32`), px = new Float32Array(pb.buffer, pb.byteOffset, pb.length / 4), T = px.length / 2, v = new Float32Array(T); for (let t = 0; t < T; t++) v[t] = px[2 * t];
    const lang = { English: 'en', French: 'fr', German: 'de', Spanish: 'es' }[s.lang] || s.lang;
    const W = S.words(s.lyrics), SS = WS.makeSession(WH, wm, x16, v, 50, W, { lang });
    const skip = t => WS.vocalSec(v, 50, t, t + 30) < 1, t0 = Date.now();
    const segs = await WS.listen(SS, v, 50, {});
    const st = S.structure(s.lyrics, segs);
    fs.writeFileSync(out, JSON.stringify({ segs, order: st.order, changed: st.changed, heard: st.heard, n: s.lyrics.length, ms: Date.now() - t0 }));
    console.log(i, s.id.slice(0, 30), st.changed ? 'CHANGED' : 'same', st.heard + '/' + s.lyrics.length, Date.now() - t0, 'ms');
  }
})();
