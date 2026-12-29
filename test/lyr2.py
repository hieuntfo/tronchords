import asyncio
from playwright.async_api import async_playwright
URL='file:///home/claude/tron/dist/index.html'
async def lines(pg): return await pg.eval_on_selector_all('#sheet .ln', 'els=>els.slice(0,4).map(e=>e.innerText.replace(/\\n/g," | "))')
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--autoplay-policy=no-user-gesture-required'])
        errs=[]
        pg = await b.new_page(viewport={'width':1366,'height':900}); pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto(URL); await pg.wait_for_timeout(300)
        # 1 plain lyrics inside mp3 (USLT)
        await pg.set_input_files('#file', '/tmp/lt/a.mp3'); await pg.wait_for_selector('#v-song.on', timeout=60000); await pg.wait_for_timeout(500)
        print('A title:', await pg.inner_text('#s-title'), '| card:', (await pg.inner_text('.ly-empty')).split('\n')[0], '| toast:', await pg.inner_text('#toast'))
        # 2 synced lyrics inside mp3 (SYLT)
        await pg.click('.tabs [data-go=compose]'); await pg.set_input_files('#file', '/tmp/lt/b.mp3'); await pg.wait_for_timeout(4000)
        print('B title:', await pg.inner_text('#s-title'), '| card shown:', await pg.is_visible('.ly-empty'), '| lines:', await lines(pg))
        await pg.screenshot(path='shots/lyr-sylt.png')
        # 3 mp3 + .lrc together
        await pg.click('.tabs [data-go=compose]'); await pg.set_input_files('#file', ['/tmp/lt/a.mp3','/tmp/lt/a.lrc']); await pg.wait_for_timeout(4000)
        print('C lines:', await lines(pg), '| toast:', await pg.inner_text('#toast'))
        # 4 paste LRC text into the lyrics box of the demo song
        await pg.click('.tabs [data-go=compose]'); await pg.click('#demo'); await pg.wait_for_timeout(4000)
        await pg.click('[data-ly=open]'); await pg.fill('#ly-in', '[00:02.00]Một hai ba\n[00:06.00]Bốn năm sáu\n[00:10.00]Bảy tám'); await pg.click('#ly-save'); await pg.wait_for_timeout(400)
        print('D lines:', await lines(pg), '| toast:', await pg.inner_text('#toast'))
        # 5 saved song without audio -> attach music
        await pg.click('.tabs [data-go=compose]'); await pg.set_input_files('#file', '/tmp/lt/a.mp3'); await pg.wait_for_timeout(4000)
        await pg.click('#s-save'); await pg.click('.tabs [data-go=library]'); await pg.click('.chip[data-cat="Bài của tôi"]'); await pg.click('.song-card'); await pg.wait_for_timeout(400)
        print('E before:', (await pg.inner_text('.ly-empty')).replace('\n',' '))
        await pg.set_input_files('#attach-file', '/tmp/lt/a.mp3'); await pg.wait_for_timeout(500)
        print('E after:', (await pg.inner_text('.ly-empty')).replace('\n',' '), '| player:', await pg.is_visible('#player'))
        print('ERRORS', errs)
        await b.close()
asyncio.run(main())
