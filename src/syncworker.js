/* TRÒN sync worker — puts pasted lyrics on the music, off the main thread.
   in : { type:'run', L, R (22.05 kHz stereo, R may be null), x16 (16 kHz mono), lines:[{text,sec}], lang?, base }
   out: { type:'progress', p, label } … { type:'done', words:[{s,e,line}], lines:[{s,e}], idx (original line of each sung line), reordered, expansion, how, lang, ms }
   Models (loaded once, kept by the browser cache): the TRÒN voice network, Whisper tiny (ONNX)
   with ONNX Runtime Web. If Whisper cannot load, the voice network alone places the words. */
(function () {
  'use strict';
  let ready = null, wm = null, whisperErr = null;
  const post = (m, tr) => self.postMessage(m, tr || []);
  async function getBytes(url, onBytes) {
    let cache = null; try { cache = await caches.open('tron-models-v1'); const hit = await cache.match(url); if (hit) return new Uint8Array(await hit.arrayBuffer()); } catch (e) { cache = null; }
    const r = await fetch(url); if (!r.ok) throw new Error('HTTP ' + r.status + ' ' + url);
    const total = +r.headers.get('content-length') || 0, reader = r.body && r.body.getReader ? r.body.getReader() : null;
    let buf;
    if (reader) { const parts = []; let n = 0; for (;;) { const { done, value } = await reader.read(); if (done) break; parts.push(value); n += value.length; if (onBytes) onBytes(n, total); } buf = new Uint8Array(n); let o = 0; for (const p of parts) { buf.set(p, o); o += p.length; } }
    else buf = new Uint8Array(await r.arrayBuffer());
    if (cache) { try { await cache.put(url, new Response(buf.slice().buffer)); } catch (e) { } }
    return buf;
  }
  async function load(base) {
    const voice = await (await fetch(base + 'models/voice.json')).json();
    TronVoice.load(voice);
    try {
      if (typeof ort === 'undefined') importScripts(base + 'vendor/ort/ort.wasm.min.js');
      ort.env.wasm.wasmPaths = { mjs: base + 'vendor/ort/ort-wasm-simd-threaded.js', wasm: base + 'vendor/ort/ort-wasm-simd-threaded.wasm' }; ort.env.wasm.numThreads = 1; ort.env.wasm.proxy = false;
      const MB = 1048576, files = [['models/whisper-tiny/encoder_model_quantized.onnx', 10], ['models/whisper-tiny/decoder_model_merged_quantized.onnx', 30]];
      let doneMB = 0; const got = [];
      for (const [f, size] of files) {
        got.push(await getBytes(base + f, (n, tot) => post({ type: 'progress', p: 0.02 + 0.1 * (doneMB + n / MB) / 41, label: `Đang tải bộ nghe lời ${Math.round(doneMB + n / MB)}/41 MB (chỉ lần đầu)` })));
        doneMB += size;
      }
      const tj = JSON.parse(new TextDecoder().decode(await getBytes(base + 'models/whisper-tiny/tokenizer.json')));
      const gen = JSON.parse(new TextDecoder().decode(await getBytes(base + 'models/whisper-tiny/generation_config.json')));
      wm = await TronWhisper.create(ort, { encoder: got[0], decoder: got[1], tokenizer: tj, suppress: gen.suppress_tokens });
    } catch (e) { whisperErr = String(e && e.message || e); wm = null; }
  }
  // the whole lyric sync; env carries the modules (worker globals, or require() in Node tests)
  async function pipeline(env, d, post) {
    const { TronVoice, TronWhisper, TronWSync, TronLyricSync, wm } = env, t0 = Date.now();
    post({ type: 'progress', p: 0.13, label: 'Đang tìm chỗ có giọng hát' });
    const f = await TronVoice.features(d.L, d.R, { yield: false });
    const vo = await TronVoice.net(f);
    let lines = d.lines, W = TronLyricSync.words(lines);
    if (!W.length) return post({ type: 'done', words: [], lines: [], how: 'none', ms: Date.now() - t0 });
    let att = null, how = 'voice', lang = d.lang || null, order = null, heard = 0;
    if (wm && d.x16) {
      const text = lines.map(l => l.text).join(' ');
      if (!lang && TronLyricSync.isVietnamese(text)) lang = 'vi';
      const S = TronWSync.makeSession(TronWhisper, wm, d.x16, vo.voice, vo.fps, W, { lang });
      const skip = t => TronWSync.vocalSec(vo.voice, vo.fps, t, t + 30) < 1;
      if (!lang) { // language of the window with the most singing
        let bt = S.grid[0], bv = -1; for (const t of S.grid) { const v = TronWSync.vocalSec(vo.voice, vo.fps, t, t + 30); if (v > bv) { bv = v; bt = t; } }
        try { lang = await wm.detectLang(await S.enc(bt)); } catch (e) { lang = null; }
        S.setLang && S.setLang(lang);
      }
      // 1. listen: what is really sung, in what order (songs repeat lines, or sing them in another order)
      const segs = await TronWSync.listen(S, vo.voice, vo.fps, { useful: sg => TronLyricSync.heardCount(lines, sg), onProgress: p => post({ type: 'progress', p: 0.16 + 0.3 * p, label: 'Đang nghe ca sĩ hát câu nào trước' }) });
      const st = TronLyricSync.structure(lines, segs);
      heard = st.heard; env.segs = segs; env.path = st.path;
      if (st.changed) {
        order = st.order;
        lines = order.map((j, k) => ({ text: d.lines[j].text, sec: k > 0 && (!!d.lines[j].sec || order[k - 1] !== j - 1) }));
        W = TronLyricSync.words(lines); S.retarget(W);
      }
      // 2. where each word is sung
      const todo = S.grid.filter(t => !skip(t)).length || 1;
      const G0 = TronWSync.proportional(vo.voice, vo.fps, W);
      let n = 0;
      att = await TronWSync.evidence(S, G0, { fps: 25, margin: 0.3 * S.dur, presence: true, skip, lang, onProgress: () => { n++; post({ type: 'progress', p: 0.46 + 0.5 * Math.min(1, n / todo), label: `Đang nghe từng chữ: ${Math.min(n, todo)}/${todo} đoạn` }); } });
      how = 'whisper';
    }
    post({ type: 'progress', p: 0.97, label: 'Đang đặt hợp âm lên chữ' });
    // 3. one placement for the whole song (it may still add a repeat nobody wrote, e.g. the last chorus twice)
    const R = TronLyricSync.alignBest(vo.voice, vo.onset, vo.fps, lines, att ? { att } : { noRepeat: true });
    const idx = R.idx.map(k => order ? order[k] : k);
    post({ type: 'done', words: R.words.map(w => ({ s: +w.s.toFixed(3), e: +w.e.toFixed(3), line: w.line })), lines: R.lines.map(l => ({ s: +l.s.toFixed(3), e: +l.e.toFixed(3) })), idx, expansion: R.expansion, reordered: !!order, heard, heardSegs: env.segs || null, heardPath: env.path || null, how, lang, whisperErr: env.whisperErr || null, ms: Date.now() - t0 });
  }
  async function run(d) {
    if (!ready) ready = load(d.base);
    post({ type: 'progress', p: 0.02, label: 'Đang chuẩn bị bộ nghe lời' });
    await ready;
    return pipeline({ TronVoice, TronWhisper, TronWSync, TronLyricSync, wm, whisperErr }, d, post);
  }
  if (typeof module !== 'undefined' && module.exports) { module.exports = { pipeline }; return; }
  self.onmessage = e => {
    const d = e.data; if (!d || d.type !== 'run') return;
    run(d).catch(err => post({ type: 'error', message: String(err && err.message || err) }));
  };
})();
