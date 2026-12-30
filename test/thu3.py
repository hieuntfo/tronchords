# End to end in Chrome on the user's song "Thứ 3": music + pasted lyrics -> lyrics in sung order, chords on words, karaoke
import asyncio, json, sys
from playwright.async_api import async_playwright
URL = 'http://localhost:8765/index.html'
MP3 = '/home/claude/vn/thu3.mp3'
LYR = open('/home/claude/vn/lyrics.txt').read()
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--autoplay-policy=no-user-gesture-required'])
        pg = await b.new_page(viewport={'width': 1366, 'height': 900}); errs = []
        pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('console', lambda m: m.type == 'error' and errs.append(m.text))
        await pg.goto(URL); await pg.wait_for_timeout(500)
        await pg.click('#drop-ly summary'); await pg.fill('#ly-home', LYR)
        t0 = await pg.evaluate('Date.now()')
        await pg.set_input_files('#file', MP3)
        await pg.wait_for_selector('#v-song.on', timeout=120000)
        seen = []
        for i in range(900):
            st = await pg.evaluate("(() => { const b = document.querySelector('#as-bar'); return b && !b.hidden ? b.textContent : null })()")
            if st and (not seen or seen[-1][1] != st): seen.append((round((await pg.evaluate('Date.now()') - t0) / 1000), st))
            if await pg.evaluate("!!(TRON.S.song && TRON.S.song.lyricsAuto)"): break
            await pg.wait_for_timeout(1000)
        t1 = await pg.evaluate('Date.now()')
        for s in seen[::3]: print('  ', s)
        info = await pg.evaluate("({auto: TRON.S.song.lyricsAuto, key: TRON.S.song.key, n: TRON.S.song.timeline.length, L: TRON.S.song.lyrics.map(l => [l.t, l.text.slice(0, 40), (l.w||[]).length])})")
        dbg = await pg.evaluate("(() => { const r = window.TRON_LAST_SYNC || {}; return { heard: r.heard, reordered: r.reordered, idx: r.idx, segs: (r.heardSegs || []).map(x => x.s.toFixed(1) + ' ' + x.text.slice(0, 40)), path: (r.heardPath || []).map(x => x.t.toFixed(0) + ':L' + x.line) }; })()")
        print('heard', dbg['heard'], 'reordered', dbg['reordered'], 'idx', dbg['idx'])
        print('path', ' '.join(dbg['path']))
        for x in dbg['segs']: print('   seg', x)
        print('auto', info['auto'], 'key', info['key'], 'chords', info['n'], 'seconds', (t1 - t0) / 1000)
        for i, (t, tx, nw) in enumerate(info['L']): print(f'{i:2d} {t:6.1f} {nw:2d} {tx}')
        await pg.screenshot(path='shots/thu3-sheet.png')
        # play the final chorus and check the karaoke highlight moves word by word
        await pg.evaluate("TRON.S.song && 0")
        await pg.click('#p-play'); await pg.wait_for_timeout(400)
        await pg.evaluate("(() => { const s = document.querySelector('#p-seek'); s.value = Math.round(173.4 / TRON.S.song.duration * 1000); s.dispatchEvent(new Event('input')); })()")
        await pg.wait_for_timeout(2500)
        k = await pg.evaluate("({t: +document.querySelector('#p-time').textContent.split(':').reduce((a,b)=>a*60+ +b,0), sung: document.querySelectorAll('.ln.cur .w.sung').length, sing: document.querySelectorAll('.ln.cur .w.sing').length, line: (document.querySelector('.ln.cur')||{}).innerText})")
        print('karaoke', k)
        await pg.wait_for_timeout(1500)
        k2 = await pg.evaluate("document.querySelectorAll('.ln.cur .w.sung').length")
        print('karaoke later', k2)
        assert k['sung'] + k['sing'] > 0 and k2 > k['sung'], 'karaoke should move word by word'
        await pg.screenshot(path='shots/thu3-karaoke.png')
        print('ERRORS', [e for e in errs if 'fonts.g' not in e and 'ERR_TUNNEL' not in e and 'Failed to load resource' not in e][:5])
        await b.close()
asyncio.run(main())
