import asyncio
from playwright.async_api import async_playwright
URL = 'http://localhost:8765/index.html'
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome')
        errs = []
        for name, vp in [('pc', {'width':1366,'height':900}), ('m', {'width':390,'height':844})]:
            pg = await b.new_page(viewport=vp); pg.on('pageerror', lambda e: errs.append(str(e)))
            await pg.add_init_script("window.claude={use:async()=>null}")
            await pg.goto(URL); await pg.wait_for_timeout(500)
            await pg.evaluate("TRON.go('library')"); await pg.wait_for_timeout(200)
            await pg.click('#lib-mode [data-lm=mo]'); await pg.wait_for_timeout(1500)
            print(name, 'chips:', (await pg.inner_text('#lib-cats')).replace('\n',' | ')[:220])
            print(name, 'count:', await pg.inner_text('.km-count'))
            await pg.screenshot(path=f'shots/k-{name}-list.png')
            await pg.fill('#lib-q', 'let it be'); await pg.wait_for_timeout(300)
            print(name, 'search:', await pg.eval_on_selector_all('#lib-list .km h4', 'e=>e.map(x=>x.textContent).slice(0,5)'))
            await pg.click('#lib-list .km'); await pg.wait_for_selector('#v-song.on'); await pg.wait_for_timeout(400)
            print(name, 'song meta:', (await pg.inner_text('#s-meta')).replace('\n',' | '))
            print(name, 'lines:', await pg.eval_on_selector_all('#sheet .ln', 'e=>e.slice(0,3).map(x=>x.innerText.replace(/\\n/g," "))'), 'secs', await pg.eval_on_selector_all('#sheet .sec', 'e=>e.slice(0,4).map(x=>x.textContent)'))
            await pg.screenshot(path=f'shots/k-{name}-song.png')
            await pg.click('#p-play'); await pg.wait_for_timeout(1500); print(name, 'scroll mode playing:', await pg.evaluate('!!TRON.S.vt')); await pg.click('#p-play')
            # jump from Kho TRÒN search
            await pg.click('#s-back'); await pg.wait_for_timeout(200); await pg.click('#lib-mode [data-lm=tron]'); await pg.fill('#lib-q', 'yesterday'); await pg.wait_for_timeout(300)
            print(name, 'jump hint:', (await pg.inner_text('#lib-list .km-jump')) if await pg.query_selector('#lib-list .km-jump') else None)
            await pg.close()
        print('ERRORS', errs)
        await b.close()
asyncio.run(main())
