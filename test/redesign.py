import asyncio
from playwright.async_api import async_playwright
URL = 'file:///home/claude/tron/dist/index.html'
ARGS = ['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream','--autoplay-policy=no-user-gesture-required']
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=ARGS)
        errs = []
        for name, vp, dpr in [('pc', {'width':1440,'height':900}, 1), ('m', {'width':390,'height':844}, 2)]:
            pg = await b.new_page(viewport=vp, device_scale_factor=dpr)
            pg.on('pageerror', lambda e, n=name: errs.append(n+': '+str(e)))
            pg.on('console', lambda m, n=name: errs.append(n+' console: '+m.text) if m.type=='error' else None)
            await pg.goto(URL); await pg.wait_for_timeout(900)
            await pg.screenshot(path=f'shots/r-{name}-home.png', full_page=True)
            await pg.click('#demo'); await pg.wait_for_selector('#v-song.on', timeout=60000); await pg.wait_for_timeout(600)
            await pg.screenshot(path=f'shots/r-{name}-song.png')
            await pg.click('#p-play'); await pg.wait_for_timeout(3200)
            print(name, 'state', await pg.get_attribute('#p-play','data-state'), 'now', await pg.inner_text('#dk-cur') if name=='m' else await pg.inner_text('#nb-cur'), 'played w', await pg.evaluate("document.querySelector('#played').style.width"))
            await pg.screenshot(path=f'shots/r-{name}-playing.png')
            await pg.click('#p-play')
            if name == 'm':
                await pg.click('#panel-open'); await pg.wait_for_timeout(500)
                await pg.screenshot(path='shots/r-m-panel.png')
                await pg.click('#scrim', position={'x':20,'y':40}); await pg.wait_for_timeout(400)
                print('panel closed:', not await pg.evaluate("document.querySelector('#panel').classList.contains('open')"))
            await pg.click('#sheet-tabs button[data-v=grid]'); await pg.wait_for_timeout(300)
            await pg.screenshot(path=f'shots/r-{name}-grid.png')
            await pg.click('#sheet-tabs button[data-v=sheet]')
            await pg.click('#sheet .ch[data-ci]'); await pg.wait_for_timeout(300)
            await pg.screenshot(path=f'shots/r-{name}-pop.png')
            await pg.keyboard.press('Escape')
            for v in ['library','theory','tuner','metro','guide']:
                await pg.evaluate(f"TRON.go('{v}')"); await pg.wait_for_timeout(350)
                await pg.screenshot(path=f'shots/r-{name}-{v}.png')
            await pg.evaluate("TRON.renderTheory('circle')"); await pg.wait_for_timeout(200)
            await pg.screenshot(path=f'shots/r-{name}-circle.png')
            await pg.close()
        print('ERRORS', errs)
        await b.close()
asyncio.run(main())
