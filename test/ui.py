import asyncio, sys
from playwright.async_api import async_playwright
URL = 'file:///home/claude/tron/dist/index.html'
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream','--autoplay-policy=no-user-gesture-required'])
        ctx = await b.new_context(viewport={'width':1280,'height':900}, permissions=['microphone'])
        pg = await ctx.new_page()
        errs = []
        pg.on('console', lambda m: errs.append(m.text) if m.type in ('error','warning') else None)
        pg.on('pageerror', lambda e: errs.append('PAGEERROR '+str(e)))
        await pg.goto(URL); await pg.wait_for_timeout(800)
        await pg.screenshot(path='/home/claude/tron/shots/01-compose.png')
        await pg.click('#demo')
        await pg.wait_for_selector('#v-song.on', timeout=60000)
        await pg.wait_for_timeout(500)
        print('meta:', await pg.inner_text('#s-meta'))
        await pg.screenshot(path='/home/claude/tron/shots/02-song-grid.png')
        await pg.click('#sheet-tabs button[data-v=sheet]'); await pg.wait_for_timeout(300)
        await pg.screenshot(path='/home/claude/tron/shots/03-song-sheet.png')
        # play a bit
        await pg.click('#p-play'); await pg.wait_for_timeout(2500)
        print('now chords:', await pg.eval_on_selector_all('.ch.now', 'els=>els.map(e=>e.textContent)'))
        await pg.click('#p-play')
        # transpose + capo suggestion
        await pg.click('[data-k=tr][data-d="1"]'); await pg.click('[data-k=tr][data-d="1"]')
        sug = await pg.inner_text('#c-capo-sug'); print('capo sug:', sug)
        # edit a chord
        await pg.click('.ch[data-ci]'); await pg.wait_for_timeout(200)
        print('pop visible:', await pg.is_visible('#pop'))
        await pg.screenshot(path='/home/claude/tron/shots/04-pop.png')
        await pg.fill('#pop-in', 'Am7'); await pg.click('#pop [data-pop=set]'); await pg.wait_for_timeout(200)
        await pg.click('#c-staff'); await pg.wait_for_timeout(200)
        await pg.click('#c-inst button[data-v=piano]'); await pg.wait_for_timeout(200)
        await pg.screenshot(path='/home/claude/tron/shots/05-staff-piano.png', full_page=False)
        # lyrics sync flow
        await pg.click('#s-lyrics'); await pg.fill('#ly-in', 'Dòng một của bài\nDòng hai tiếp theo nhé\nDòng ba ngân dài\nDòng bốn kết thúc')
        await pg.click('#ly-sync'); await pg.wait_for_timeout(2600)
        for i in range(4):
            await pg.keyboard.press('Space'); await pg.wait_for_timeout(1800)
        await pg.wait_for_timeout(300)
        await pg.screenshot(path='/home/claude/tron/shots/06-synced.png')
        print('sheet lines:', await pg.eval_on_selector_all('#sheet .ln', 'els=>els.slice(0,8).map(e=>e.innerText.replace(/\\n/g," | "))'))
        # library
        await pg.click('.tabs [data-go=library]'); await pg.wait_for_timeout(300)
        await pg.screenshot(path='/home/claude/tron/shots/07-library.png')
        await pg.click('.song-card[data-id=greensleeves]'); await pg.wait_for_timeout(300)
        await pg.click('#c-inst button[data-v=guitar]')
        await pg.screenshot(path='/home/claude/tron/shots/08-greensleeves.png')
        await pg.click('#c-scroll'); await pg.wait_for_timeout(1500); await pg.click('#c-scroll')
        # follow mode with fake mic
        await pg.click('#c-follow'); await pg.wait_for_timeout(1200); print('follow:', await pg.inner_text('#c-follow-st')); await pg.click('#c-follow')
        # theory
        await pg.click('.tabs [data-go=theory]'); await pg.wait_for_timeout(300)
        await pg.click('#th-body [data-r="9"]'); await pg.click('#th-body [data-t="m7"]'); await pg.wait_for_timeout(200)
        await pg.screenshot(path='/home/claude/tron/shots/09-theory-chord.png', full_page=True)
        for tab in ['scale','circle','interval','find','capo']:
            await pg.click(f'#th-tabs [data-v={tab}]'); await pg.wait_for_timeout(200)
            await pg.screenshot(path=f'/home/claude/tron/shots/10-theory-{tab}.png', full_page=True)
        # tuner with fake mic
        await pg.click('.tabs [data-go=tuner]'); await pg.click('#t-preset'); 
        await pg.select_option('#t-preset', '11')
        await pg.click('#t-start'); await pg.wait_for_timeout(1500)
        print('tuner:', await pg.inner_text('#t-note'), await pg.inner_text('#t-freq'))
        await pg.screenshot(path='/home/claude/tron/shots/11-tuner.png')
        await pg.click('.tabs [data-go=metro]'); await pg.click('#m-start'); await pg.wait_for_timeout(800)
        await pg.screenshot(path='/home/claude/tron/shots/12-metro.png'); await pg.click('#m-start')
        # mobile
        m = await b.new_context(viewport={'width':390,'height':844}, device_scale_factor=2, is_mobile=True, has_touch=True)
        mp = await m.new_page(); mp.on('pageerror', lambda e: errs.append('M PAGEERROR '+str(e)))
        await mp.goto(URL); await mp.wait_for_timeout(500)
        await mp.screenshot(path='/home/claude/tron/shots/13-mobile-compose.png')
        await mp.evaluate("TRON.openSong(JSON.parse(JSON.stringify(TronLibrary.find(s=>s.id==='amazing-grace'))))"); await mp.wait_for_timeout(300)
        await mp.screenshot(path='/home/claude/tron/shots/14-mobile-song.png')
        print('ERRORS:', [e for e in errs if 'fonts' not in e and 'jsdelivr' not in e and 'ERR_' not in e][:10])
        print('ALL ERR COUNT', len(errs), errs[:3])
        await b.close()
asyncio.run(main())
