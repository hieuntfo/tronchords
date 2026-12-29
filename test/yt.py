import asyncio
from playwright.async_api import async_playwright
URL='file:///home/claude/tron/dist/index.html'
LINK='https://www.youtube.com/watch?v=AvbO6N4m3sA&list=RDAvbO6N4m3sA&start_radio=1'
async def run(pg, name):
    await pg.goto(URL); await pg.wait_for_timeout(400)
    await pg.fill('#yt', LINK); await pg.click('#yt-go'); await pg.wait_for_timeout(600)
    ifr = await pg.query_selector('#yt-box iframe')
    print(name, 'iframe:', (await ifr.get_attribute('src')) if ifr else None, (await ifr.get_attribute('referrerpolicy')) if ifr else '', '| links:', await pg.eval_on_selector_all('#yt-box a', 'a=>a.map(x=>x.href)'))
    await pg.screenshot(path=f'/home/claude/tron/shots/yt-{name}.png')
    await pg.click('#yt-open'); await pg.wait_for_timeout(300)
    print(name, 'song view:', await pg.is_visible('#v-song.on'), (await pg.inner_text('#sheet'))[:60].replace('\n',' | '))
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome')
        errs=[]
        pg = await b.new_page(viewport={'width':1280,'height':900}); pg.on('pageerror', lambda e: errs.append(str(e)))
        await run(pg, 'web')
        pg2 = await b.new_page(viewport={'width':1280,'height':900}); pg2.on('pageerror', lambda e: errs.append(str(e)))
        await pg2.add_init_script("window.claude={use:()=>Promise.resolve(null)}")
        await run(pg2, 'claude')
        print('ERRORS', errs)
        await b.close()
asyncio.run(main())
