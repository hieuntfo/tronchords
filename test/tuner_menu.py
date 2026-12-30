# Tuner instrument menu: opens, readable in both themes, picks, closes (Esc / outside), pegs fit a laptop screen.
import asyncio
from playwright.async_api import async_playwright
URL = 'file:///home/claude/tron/dist/index.html#len-day'
RATIO = '''()=>{const rgb=s=>(s.match(/[\\d.]+/g)||[]).map(Number).map((v,i,a)=>s.startsWith('color(')&&i<3?v*255:v);
const L=c=>{const f=v=>{v/=255;return v<=.03928?v/12.92:((v+.055)/1.055)**2.4};return .2126*f(c[0])+.7152*f(c[1])+.0722*f(c[2])};
return Math.min(...[...document.querySelectorAll('.tn-opt')].flatMap(o=>[o.querySelector('b'),o.querySelector('small')].map(t=>{const a=L(rgb(getComputedStyle(t).color)),b=L(rgb(getComputedStyle(o).backgroundColor));return (Math.max(a,b)+.05)/(Math.min(a,b)+.05)})))}'''
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome')
        for scheme in ['light', 'dark']:
            for name, vp in [('desk', {'width': 1155, 'height': 669}), ('mob', {'width': 390, 'height': 760})]:
                pg = await b.new_page(color_scheme=scheme, viewport=vp); errs = []
                pg.on('pageerror', lambda e: errs.append(str(e)))
                await pg.goto(URL); await pg.wait_for_timeout(700)
                bottom = max([await x.evaluate('e=>e.getBoundingClientRect().bottom') for x in await pg.locator('.tn-peg').all()])
                assert bottom <= vp['height'], (name, 'pegs cut off', bottom)
                await pg.screenshot(path=f'shots/40-tuner-{name}-{scheme}.png')
                await pg.click('#t-pick'); assert await pg.is_visible('#t-menu')
                assert await pg.locator('.tn-opt').count() == 12
                r = await pg.evaluate(RATIO); assert r >= 4.5, ('contrast', r)
                await pg.screenshot(path=f'shots/41-tuner-menu-{name}-{scheme}.png')
                await pg.keyboard.press('Escape'); assert not await pg.is_visible('#t-menu')
                await pg.click('#t-pick'); await pg.mouse.click(5, vp['height'] - 5); assert not await pg.is_visible('#t-menu')
                await pg.click('#t-pick'); await pg.click('.tn-opt[data-i="5"]')
                assert not await pg.is_visible('#t-menu')
                assert await pg.inner_text('#t-inst') == 'Ukulele' and await pg.locator('.tn-peg').count() == 4
                print(scheme, name, 'pegs bottom', round(bottom), 'of', vp['height'], 'contrast', round(r, 1), 'errors', errs)
                assert not errs; await pg.close()
        await b.close(); print('MENU OK')
asyncio.run(main())
