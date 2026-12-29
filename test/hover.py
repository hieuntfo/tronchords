import asyncio
from playwright.async_api import async_playwright
URL='file:///home/claude/tron/dist/index.html'
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome')
        errs=[]
        pg = await b.new_page(viewport={'width':1366,'height':900}); pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto(URL); await pg.wait_for_timeout(300)
        await pg.click('#demo'); await pg.wait_for_selector('#v-song.on', timeout=60000); await pg.wait_for_timeout(400)
        low = await pg.query_selector('#sheet .ch.low[data-ci]') or await pg.query_selector('#sheet .ch[data-ci]')
        await low.scroll_into_view_if_needed(); await pg.wait_for_timeout(200)
        await low.hover(); await pg.wait_for_timeout(250)
        print('tip visible:', await pg.is_visible('#tip'), '|', (await pg.inner_text('#tip')).replace('\n',' / '))
        await pg.screenshot(path='shots/hover-tip.png')
        await pg.mouse.move(5, 500); await pg.wait_for_timeout(150); print('hidden after leave:', not await pg.is_visible('#tip'))
        await pg.click('#c-inst button[data-v=piano]'); low = await pg.query_selector('#sheet .ch[data-ci]'); await low.scroll_into_view_if_needed(); await low.hover(); await pg.wait_for_timeout(200); print('piano tip has keys:', await pg.query_selector('#tip .svgkeys') is not None)
        await pg.click('#c-inst button[data-v=guitar]')
        await pg.click('.tabs [data-go=library]'); await pg.click('.song-card[data-id=greensleeves]'); await pg.wait_for_timeout(300)
        el = await pg.query_selector('#sheet .ch[data-oi]'); await el.hover(); await pg.wait_for_timeout(200)
        print('library tip:', (await pg.inner_text('#tip')).replace('\n',' / '))
        print('ERRORS', errs)
        await b.close()
asyncio.run(main())
