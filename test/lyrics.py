import asyncio
from playwright.async_api import async_playwright
URL='file:///home/claude/tron/dist/index.html'
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--autoplay-policy=no-user-gesture-required'])
        errs=[]
        pg = await b.new_page(viewport={'width':1366,'height':900}); pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto(URL); await pg.wait_for_timeout(300)
        await pg.click('#demo'); await pg.wait_for_selector('#v-song.on', timeout=60000); await pg.wait_for_timeout(400)
        print('empty card:', await pg.is_visible('.ly-empty'), '| bar rows:', len(await pg.query_selector_all('.barrow')))
        print('row1:', (await pg.inner_text('.barrow')).replace('\n',' | '))
        await pg.click('#p-play'); await pg.wait_for_timeout(3000); await pg.click('#p-play')
        await pg.evaluate('window.scrollTo(0,0)'); await pg.wait_for_timeout(300)
        await pg.screenshot(path='shots/sheet-nolyrics.png')
        await pg.click('[data-ly=open]'); await pg.fill('#ly-in', 'Câu hát thứ nhất\nCâu hát thứ hai\nCâu hát thứ ba'); await pg.click('#ly-save'); await pg.wait_for_timeout(300)
        print('unsynced card:', (await pg.inner_text('.ly-empty')).replace('\n',' '), '| plain:', (await pg.inner_text('.ly-plain')).replace('\n',' / '))
        await pg.screenshot(path='shots/sheet-unsynced.png')
        await pg.click('[data-ly=sync]'); await pg.wait_for_timeout(2500)
        for i in range(3): await pg.keyboard.press('Space'); await pg.wait_for_timeout(2500)
        await pg.wait_for_timeout(300)
        print('synced lines:', await pg.eval_on_selector_all('#sheet .ln', 'els=>els.slice(0,5).map(e=>e.innerText.replace(/\\n/g," | "))'))
        await pg.screenshot(path='shots/sheet-synced.png')
        print('ERRORS', errs)
        await b.close()
asyncio.run(main())
