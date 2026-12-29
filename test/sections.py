import asyncio
from playwright.async_api import async_playwright
URL='file:///home/claude/tron/dist/index.html'
LY = """Không thấy vui quá, cũng chẳng buồn thêm
Cà phê buổi sáng chưa kịp pha

ĐK:
Dù biết đường nào rồi cũng dừng
Bỏ quên muộn phiền ngày qua

Hồi chuông tan ca lại ngân xa
Dù biết đường nào rồi cũng dừng"""
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--autoplay-policy=no-user-gesture-required'])
        errs=[]
        pg = await b.new_page(viewport={'width':1366,'height':900}); pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto(URL); await pg.wait_for_timeout(300)
        await pg.click('#demo'); await pg.wait_for_selector('#v-song.on', timeout=60000); await pg.wait_for_timeout(300)
        print('strip cells:', await pg.evaluate("document.querySelectorAll('#strip .sc').length"), '| labels:', await pg.eval_on_selector_all('#strip .sc span', 'e=>e.slice(0,8).map(x=>x.textContent)'))
        await pg.click('#p-play'); await pg.wait_for_timeout(2500)
        print('strip cur:', await pg.evaluate("[...document.querySelectorAll('#strip .sc')].findIndex(x=>x.classList.contains('cur'))"), '| scrollLeft:', await pg.evaluate("document.querySelector('#strip').scrollLeft"))
        await pg.click('#p-play'); await pg.click('#p-restart'); print('restart t:', await pg.inner_text('#p-time'))
        await pg.click('#strip .sc >> nth=20'); await pg.wait_for_timeout(100); print('jump t:', await pg.evaluate('TRON.S.curCi'), await pg.inner_text('#p-time'))
        await pg.click('#p-count'); await pg.click('#p-restart'); await pg.click('#p-play'); await pg.wait_for_timeout(500); print('count-in shows:', await pg.get_attribute('#p-play','data-state')); await pg.wait_for_timeout(2500); print('after count playing:', not await pg.evaluate('document.querySelector("#p-play").dataset.state==="play"')); await pg.click('#p-play'); await pg.click('#p-count')
        await pg.click('[data-ly=open]'); await pg.fill('#ly-in', LY); await pg.click('#ly-sync'); await pg.wait_for_timeout(1500)
        for i in range(6): await pg.keyboard.press('Space'); await pg.wait_for_timeout(1300 if i!=1 else 9000)
        await pg.wait_for_timeout(400)
        print('lyrics model:', await pg.evaluate('TRON.S.song.lyrics.map(l=>(l.sec?"|":"")+(l.label||"")+":"+l.text.slice(0,12))'))
        print('sections:', await pg.eval_on_selector_all('#sheet .sec', 'e=>e.map(x=>x.textContent)'))
        print('chip rows:', await pg.eval_on_selector_all('#sheet .ln.chips', 'e=>e.map(x=>x.innerText.replace(/\\n/g," "))'))
        await pg.evaluate('window.scrollTo(0,0)'); await pg.screenshot(path='shots/sections.png', full_page=True)
        await pg.click('#s-lyrics'); print('editor text:', (await pg.input_value('#ly-in')).replace('\n',' / ')[:160]); await pg.click('[data-close]')
        print('ERRORS', errs)
        await b.close()
asyncio.run(main())
