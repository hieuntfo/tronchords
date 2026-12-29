import re, pathlib
src = pathlib.Path('src')
html = (src/'index.html').read_text()
css = (src/'style.css').read_text()
synth = pathlib.Path('test/synth.js').read_text()
synth = "(function(){var module={exports:{}};\n" + synth + "\nwindow.TronSynth=module.exports;})();"
import json
snap = json.loads(pathlib.Path('data/db-snapshot.json').read_text())
snapjs = 'window.TRON_DB_SNAPSHOT=' + json.dumps({'at': snap.get('at'), 'values': snap['values']}, ensure_ascii=False) + ';'
js = "\n".join([(src/'engine.js').read_text(), (src/'theory.js').read_text(), (src/'lyrics.js').read_text(), (src/'songs.js').read_text(), (src/'db.js').read_text(), snapjs, (src/'config.js').read_text(), (src/'cloud.js').read_text(), synth, (src/'app.js').read_text()])
js = js.replace('</script>', '<\\/script>')
html = html.replace('/*STYLE*/', css).replace('/*SCRIPTS*/', js)
pathlib.Path('public').mkdir(exist_ok=True)
(pathlib.Path('public')/'index.html').write_text(html)
print('built', len(html)//1024, 'KB')

print('kho files', len(list(pathlib.Path('public/kho').glob('*.json'))) if pathlib.Path('public/kho').exists() else 0)
