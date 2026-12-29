# End to end in Chrome: music file + pasted lyrics -> chords placed on the words (uses a local test song)
import asyncio, json, sys
from playwright.async_api import async_playwright
URL = 'http://localhost:8765/index.html'
ID = sys.argv[1] if len(sys.argv) > 1 else 'JASON_MILLER_-_CROWD_PLEASER'
MP3 = f'/home/claude/data/jamendolyrics/mp3/{ID}.mp3'
LYR = open(f'/home/claude/data/jamendolyrics/lyrics/{ID}.txt').read()
M = {s['id']: s for s in json.load(open('/home/claude/data/manifest.json'))}
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--autoplay-policy=no-user-gesture-required'])
        pg = await b.new_page(viewport={'width': 1366, 'height': 900}); errs = []
        pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('console', lambda m: m.type == 'error' and errs.append(m.text))
        if len(sys.argv) > 2 and sys.argv[2] == 'nowhisper': await pg.route('**/*.onnx', lambda r: r.abort())
        await pg.goto(URL); await pg.wait_for_timeout(500)
        await pg.click('#drop-ly summary'); await pg.fill('#ly-home', LYR)
        await pg.screenshot(path='shots/as-home.png')
        t0 = await pg.evaluate('Date.now()')
        await pg.set_input_files('#file', MP3)
        await pg.wait_for_selector('#v-song.on', timeout=120000)
        seen = set()
        for i in range(600):
            st = await pg.evaluate("(() => { const b = document.querySelector('#as-bar'); return b && !b.hidden ? b.textContent : null })()")
            if st and st not in seen and len(seen) < 40: seen.add(st); print('  ', st)
            done = await pg.evaluate("!!(TRON.S.song && TRON.S.song.lyricsAuto)")
            if done: break
            if i == 8: await pg.screenshot(path='shots/as-progress.png')
            await pg.wait_for_timeout(1000)
        t1 = await pg.evaluate('Date.now()')
        info = await pg.evaluate("({how: TRON.S.song.lyricsAuto && TRON.S.song.lyricsAuto.how, lang: TRON.S.song.lyricsAuto && TRON.S.song.lyricsAuto.lang, t: TRON.S.song.lyrics.map(l => l.t), nw: TRON.S.song.lyrics.map(l => (l.w||[]).length)})")
        gt = [l['s'] for l in M[ID]['lines']]
        err = sorted(abs(a - g) for a, g in zip(info['t'], gt) if a is not None)
        print('how', info['how'], 'lang', info['lang'], 'seconds', (t1 - t0) / 1000, 'lines', len(err), '/', len(gt))
        print('median err', round(err[len(err)//2], 2), '<=0.5s', round(sum(e <= 0.5 for e in err) / len(gt) * 100), '%', '<=1s', round(sum(e <= 1 for e in err) / len(gt) * 100), '%')
        await pg.screenshot(path='shots/as-sheet.png')
        lines = await pg.eval_on_selector_all('#sheet .ln', 'e => e.slice(0, 8).map(x => x.innerText.replace(/\\n/g, " "))')
        print('\n'.join(lines))
        print('ERRORS', [e for e in errs if 'fonts.g' not in e and 'ERR_TUNNEL' not in e][:5])
        await b.close()
asyncio.run(main())
