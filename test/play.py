import asyncio
from playwright.async_api import async_playwright
URL='file:///home/claude/tron/dist/index.html'
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--autoplay-policy=no-user-gesture-required'])
        errs=[]
        pg = await b.new_page(viewport={'width':1366,'height':900}); pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto(URL); await pg.wait_for_timeout(300)
        await pg.click('#demo'); await pg.wait_for_selector('#v-song.on', timeout=60000); await pg.wait_for_timeout(300)
        print('mode audio:', await pg.get_attribute('#player','data-mode'))
        await pg.click('#p-play'); await pg.wait_for_timeout(3500)
        print('nowbar:', await pg.is_visible('#nowcard'), (await pg.inner_text('#nowcard')).replace('\n',' '))
        await pg.screenshot(path='shots/nowbar.png')
        await pg.click('#p-play')
        await pg.click('[data-ly=open]'); await pg.fill('#ly-in', 'Câu hát thứ nhất\nCâu hát thứ hai\nCâu hát thứ ba\nCâu hát thứ tư'); await pg.click('#ly-sync'); await pg.wait_for_timeout(2200)
        for i in range(4): await pg.keyboard.press('Space'); await pg.wait_for_timeout(2000)
        await pg.wait_for_timeout(300)
        chips = await pg.eval_on_selector_all('#sheet .lt', 'e=>e.map(x=>x.textContent)'); print('line chips:', chips)
        beats = await pg.evaluate('TRON.S.song.beats.slice(0,40)'); ts = await pg.evaluate('TRON.S.song.lyrics.map(l=>l.t)')
        print('snapped to grid:', [min(abs(t+0.03-b) for b in beats + [(beats[i]+beats[i+1])/2 for i in range(len(beats)-1)]) < 0.01 for t in ts])
        await pg.click('#sheet .lt >> nth=1'); await pg.wait_for_timeout(200); before = ts[1]
        await pg.click('#pop [data-lp="0.5"]'); await pg.wait_for_timeout(200)
        print('line 2 moved +0.5:', round(await pg.evaluate('TRON.S.song.lyrics[1].t') - before, 2))
        await pg.click('[data-shift="-0.5"]'); print('all shifted:', [round(a-b2,2) for a,b2 in zip(await pg.evaluate('TRON.S.song.lyrics.map(l=>l.t)'), ts)])
        await pg.evaluate('window.scrollTo(0,0)'); await pg.screenshot(path='shots/synced-tools.png')
        # saved copy -> clock mode
        await pg.click('#s-save'); await pg.click('.tabs [data-go=library]'); await pg.click('.chip[data-cat="Bài của tôi"]'); await pg.click('.song-card'); await pg.wait_for_timeout(400)
        print('saved mode:', await pg.get_attribute('#player','data-mode'), '| note:', await pg.inner_text('#p-note'), '| attach:', await pg.is_visible('#p-attach'))
        await pg.click('#p-play'); await pg.wait_for_timeout(2500)
        print('clock time:', await pg.inner_text('#p-time'), '| now:', await pg.eval_on_selector_all('.ch.now', 'e=>e.map(x=>x.textContent)')[:2] if False else await pg.eval_on_selector_all('.ch.now', 'e=>e.map(x=>x.textContent)'), '| nowbar:', await pg.is_visible('#nowcard'))
        await pg.click('#p-play')
        # chordpro song -> scroll mode
        await pg.click('.tabs [data-go=library]'); await pg.click('.chip[data-cat="Tất cả"]'); await pg.click('.song-card[data-id=amazing-grace]'); await pg.wait_for_timeout(300)
        print('chordpro mode:', await pg.get_attribute('#player','data-mode'), '| note:', await pg.inner_text('#p-note'))
        await pg.click('#p-play'); await pg.wait_for_timeout(1200); print('scrolling:', await pg.evaluate('!!TRON.S.vt'), await pg.get_attribute('#p-play','data-state')); await pg.click('#p-play'); print('stopped:', await pg.evaluate('!TRON.S.vt'))
        print('ERRORS', errs)
        await b.close()
asyncio.run(main())
