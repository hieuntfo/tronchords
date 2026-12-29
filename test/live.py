import asyncio
from playwright.async_api import async_playwright
URL='file:///home/claude/tron/dist/index.html'
LINK='https://www.youtube.com/watch?v=AvbO6N4m3sA&list=RDAvbO6N4m3sA&start_radio=1'
ARGS=['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream','--use-file-for-fake-audio-capture=/tmp/fake-song.wav','--autoplay-policy=no-user-gesture-required','--auto-accept-this-tab-capture','--auto-select-tab-capture-source-by-title=TRÒN']
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=ARGS)
        ctx = await b.new_context(viewport={'width':1280,'height':900}, permissions=['microphone'])
        errs=[]
        pg = await ctx.new_page(); pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('console', lambda m: errs.append(m.text) if m.type=='error' and 'ERR_' not in m.text else None)
        await pg.goto(URL); await pg.wait_for_timeout(500)
        print('tab button visible:', await pg.is_visible('#tabrec'))
        await pg.click('#rec'); await pg.wait_for_timeout(1000)
        print('live panel:', await pg.is_visible('#live'))
        await pg.wait_for_timeout(16000)
        print('live chord:', await pg.inner_text('#lv-chord'), '| meta:', await pg.inner_text('#lv-meta'), '| chips:', await pg.inner_text('#lv-chips'))
        await pg.screenshot(path='/home/claude/tron/shots/live-panel.png')
        await pg.click('#lv-stop')
        await pg.wait_for_selector('#v-song.on', timeout=30000); await pg.wait_for_timeout(500)
        print('song meta:', (await pg.inner_text('#s-meta')).replace('\n',' | '))
        print('grid:', (await pg.inner_text('#grid'))[:200].replace('\n',' '))
        # youtube in web mode: tab capture path
        await pg.goto(URL); await pg.wait_for_timeout(400)
        await pg.fill('#yt', LINK); await pg.click('#yt-go'); await pg.wait_for_timeout(400)
        await pg.screenshot(path='/home/claude/tron/shots/yt-web2.png')
        await pg.click('#yt-live-tab'); await pg.wait_for_timeout(2500)
        print('tab live panel:', await pg.is_visible('#live'), '| src:', await pg.inner_text('#lv-src') if await pg.is_visible('#live') else (await pg.inner_text('#toast')))
        if await pg.is_visible('#live'): await pg.click('#lv-cancel')
        # viewer mode
        pg2 = await ctx.new_page(); pg2.on('pageerror', lambda e: errs.append(str(e)))
        await pg2.add_init_script("window.claude={use:()=>Promise.resolve(null)}")
        await pg2.goto(URL); await pg2.wait_for_timeout(400)
        print('viewer tab button visible:', await pg2.is_visible('#tabrec'))
        await pg2.fill('#yt', LINK); await pg2.click('#yt-go'); await pg2.wait_for_timeout(400)
        await pg2.click('#yt-live-mic'); await pg2.wait_for_timeout(1500)
        print('viewer live panel:', await pg2.is_visible('#live'))
        await pg2.screenshot(path='/home/claude/tron/shots/yt-viewer2.png')
        await pg2.click('#lv-cancel')
        print('ERRORS', errs[:5])
        await b.close()
asyncio.run(main())
