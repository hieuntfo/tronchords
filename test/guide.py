import asyncio
from playwright.async_api import async_playwright
URL='file:///home/claude/tron/dist/index.html'
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome')
        errs=[]
        pg = await b.new_page(viewport={'width':1280,'height':900}); pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto(URL+'#huong-dan'); await pg.wait_for_timeout(500)
        print('guide on via hash:', await pg.is_visible('#v-guide.on'))
        await pg.screenshot(path='shots/guide-top.png')
        await pg.click('.g-toc a[href="#g-choi"]'); await pg.wait_for_timeout(700)
        await pg.screenshot(path='shots/guide-choi.png')
        await pg.click('.tabs [data-go=library]'); await pg.wait_for_timeout(200); print('hash after nav:', await pg.evaluate('location.hash'))
        await pg.click('.tabs [data-go=compose]'); await pg.click('.hero a[data-go=guide]'); await pg.wait_for_timeout(200); print('hero link ->', await pg.is_visible('#v-guide.on'))
        await pg.click('[data-guide=demo]'); await pg.wait_for_selector('#v-song.on', timeout=60000); print('demo from guide ok')
        m = await b.new_page(viewport={'width':390,'height':844}, device_scale_factor=2); m.on('pageerror', lambda e: errs.append(str(e)))
        await m.goto(URL+'#huong-dan'); await m.wait_for_timeout(400)
        await m.screenshot(path='shots/guide-phone.png')
        print('ERRORS', errs)
        await b.close()
asyncio.run(main())
