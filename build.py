import re, pathlib
src = pathlib.Path('src')
html = (src/'index.html').read_text()
css = (src/'style.css').read_text()
synth = pathlib.Path('test/synth.js').read_text()
synth = "(function(){var module={exports:{}};\n" + synth + "\nwindow.TronSynth=module.exports;})();"
import json
snap = json.loads(pathlib.Path('data/db-snapshot.json').read_text())
snapjs = 'window.TRON_DB_SNAPSHOT=' + json.dumps({'at': snap.get('at'), 'values': snap['values']}, ensure_ascii=False) + ';'
js = "\n".join([(src/'engine.js').read_text(), (src/'theory.js').read_text(), (src/'lyrics.js').read_text(), (src/'lyricsync.js').read_text(), (src/'songs.js').read_text(), (src/'db.js').read_text(), snapjs, (src/'config.js').read_text(), (src/'cloud.js').read_text(), synth, (src/'app.js').read_text()])
js = js.replace('</script>', '<\\/script>')
html = html.replace('/*STYLE*/', css).replace('/*SCRIPTS*/', js)
pathlib.Path('public').mkdir(exist_ok=True)
(pathlib.Path('public')/'index.html').write_text(html)
# the lyric-sync worker: voice detector, Whisper runner, window aligner, word placement
worker = "\n".join((src/f).read_text() for f in ['voice.js', 'whisper.js', 'wsync.js', 'lyricsync.js', 'syncworker.js'])
(pathlib.Path('public')/'sync-worker.js').write_text(worker)
need = ['models/voice.json', 'models/whisper-tiny/encoder_model_quantized.onnx', 'models/whisper-tiny/decoder_model_merged_quantized.onnx', 'models/whisper-tiny/tokenizer.json', 'models/whisper-tiny/generation_config.json', 'vendor/ort/ort.wasm.min.js', 'vendor/ort/ort-wasm-simd-threaded.js', 'vendor/ort/ort-wasm-simd-threaded.wasm']
missing = [f for f in need if not (pathlib.Path('public')/f).exists()]
print('sync worker', len(worker)//1024, 'KB', 'missing assets: ' + ', '.join(missing) if missing else 'assets ok')
print('built', len(html)//1024, 'KB')

print('kho files', len(list(pathlib.Path('public/kho').glob('*.json'))) if pathlib.Path('public/kho').exists() else 0)
