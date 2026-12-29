import asyncio
from playwright.async_api import async_playwright
URL='file:///home/claude/tron/dist/index.html'
LY="Ngày mới vừa đến trong bản nhạc quen\nCà phê buổi sáng chưa kịp pha\nNgoài kia đường phố đông người đi qua\nTiếng xe hòa những gương mặt vội vã\nThứ Ba là thế, ngày dài lê thê"
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--autoplay-policy=no-user-gesture-required'])
        errs=[]
        pg = await b.new_page(viewport={'width':1440,'height':900}); pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto(URL); await pg.wait_for_timeout(300)
        await pg.screenshot(path='shots/header-compose.png')
        await pg.click('#demo'); await pg.wait_for_selector('#v-song.on', timeout=60000); await pg.wait_for_timeout(300)
        await pg.evaluate('window.scrollTo(0,0)'); await pg.screenshot(path='shots/header-song.png')
        await pg.click('[data-ly=open]'); await pg.fill('#ly-in', LY); await pg.click('#ly-sync'); await pg.wait_for_timeout(1800)
        print('wait list at start:', await pg.eval_on_selector_all('.sync-wait p', 'e=>e.length'), '| empty card hidden:', not await pg.is_visible('.ly-empty'))
        await pg.keyboard.press('Space'); await pg.wait_for_timeout(3200)
        print('after 1 mark lines:', await pg.eval_on_selector_all('#sheet .ln', 'e=>e.map(x=>x.innerText.replace(/\\n/g," | "))'))
        await pg.keyboard.press('Space'); await pg.wait_for_timeout(2500)
        print('after 2 marks lines:', await pg.eval_on_selector_all('#sheet .ln', 'e=>e.map(x=>x.innerText.replace(/\\n/g," | "))'), '| waiting:', await pg.eval_on_selector_all('.sync-wait p', 'e=>e.length'))
        await pg.screenshot(path='shots/livesync.png')
        for i in range(3): await pg.keyboard.press('Space'); await pg.wait_for_timeout(1500)
        await pg.wait_for_timeout(300)
        print('done: sync bar hidden:', not await pg.is_visible('#sync-bar'), '| live tags:', len(await pg.query_selector_all('.live-tag')), '| lt chips:', len(await pg.query_selector_all('#sheet .lt')))
        m = await b.new_page(viewport={'width':390,'height':844}, device_scale_factor=2); await m.goto(URL); await m.wait_for_timeout(300); await m.screenshot(path='shots/header-phone.png')
        print('ERRORS', errs)
        await b.close()
asyncio.run(main())
