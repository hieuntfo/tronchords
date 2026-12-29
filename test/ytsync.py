import asyncio
from playwright.async_api import async_playwright
URL='file:///home/claude/tron/dist/index.html'
LINK='https://www.youtube.com/watch?v=AvbO6N4m3sA&list=RDAvbO6N4m3sA&start_radio=1'
MOCK=open('/home/claude/tron/test/mockyt.js').read()
ARGS=['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream','--use-file-for-fake-audio-capture=/tmp/fake-song.wav','--autoplay-policy=no-user-gesture-required']
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=ARGS)
        ctx = await b.new_context(viewport={'width':1280,'height':900}, permissions=['microphone'])
        await ctx.route('https://www.youtube.com/iframe_api', lambda r: r.fulfill(status=200, content_type='text/javascript', body=MOCK))
        errs=[]
        pg = await ctx.new_page(); pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('console', lambda m: errs.append(m.text) if m.type=='error' and 'ERR_' not in m.text else None)
        await pg.goto(URL); await pg.wait_for_timeout(400)
        await pg.fill('#yt', LINK); await pg.click('#yt-go'); await pg.wait_for_timeout(600)
        print('box mock player:', await pg.is_visible('#yt-host .mockyt'))
        await pg.click('#yt-live-mic'); await pg.wait_for_timeout(18000)
        print('live chips:', (await pg.inner_text('#lv-chips')).replace('\n',' '))
        await pg.click('#lv-stop'); await pg.wait_for_selector('#v-song.on', timeout=30000); await pg.wait_for_timeout(800)
        info = await pg.evaluate("({yt: TRON.S.song.yt, n: TRON.S.song.timeline.length, first: TRON.S.song.timeline.slice(0,5).map(c=>c.name+'@'+c.start.toFixed(2))})")
        print('song:', info)
        print('video box visible:', await pg.is_visible('#s-video .mockyt'), '| player bar:', await pg.is_visible('#player'))
        await pg.click('#p-play'); await pg.wait_for_timeout(2500)
        print('time:', await pg.inner_text('#p-time'), '| now:', await pg.eval_on_selector_all('.now', 'e=>e.map(x=>x.textContent)'))
        await pg.click('#p-play')
        await pg.screenshot(path='/home/claude/tron/shots/ytsync-song.png')
        # reopen same link -> cached
        await pg.goto(URL); await pg.wait_for_timeout(400)
        await pg.fill('#yt', LINK); await pg.click('#yt-go'); await pg.wait_for_timeout(600)
        print('cached banner:', await pg.is_visible('.yt-cached'), (await pg.inner_text('.yt-cached')).replace('\n',' ') if await pg.is_visible('.yt-cached') else '')
        await pg.screenshot(path='/home/claude/tron/shots/ytsync-cached.png')
        await pg.click('#yt-cached-open'); await pg.wait_for_timeout(800)
        print('reopened with video:', await pg.is_visible('#s-video .mockyt'))
        print('ERRORS', errs[:5])
        await b.close()
asyncio.run(main())
