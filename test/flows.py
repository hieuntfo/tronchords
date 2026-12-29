import asyncio
from playwright.async_api import async_playwright
URL = 'file:///home/claude/tron/dist/index.html'
ARGS = ['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream','--autoplay-policy=no-user-gesture-required']
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=ARGS)
        errs = []
        # --- desktop: back button, save -> recents, keyboard
        pg = await b.new_page(viewport={'width':1440,'height':900}); pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto(URL); await pg.wait_for_timeout(400)
        await pg.click('.tabs [data-go=library]'); await pg.click('.song-card[data-id=greensleeves]'); await pg.wait_for_timeout(300)
        await pg.click('#s-back'); await pg.wait_for_timeout(200); print('back -> library:', await pg.is_visible('#v-library.on'), '| dock hidden:', await pg.is_hidden('#dock'))
        await pg.click('.tabs [data-go=compose]'); await pg.click('#demo'); await pg.wait_for_selector('#v-song.on', timeout=60000); await pg.wait_for_timeout(300)
        k0 = await pg.inner_text('#c-key-now'); await pg.keyboard.press('ArrowUp'); await pg.keyboard.press('ArrowUp'); k1 = await pg.inner_text('#c-key-now'); print('arrow up transposes:', k0, '->', k1, '| tr', await pg.inner_text('#c-tr'))
        await pg.keyboard.press('ArrowDown'); await pg.keyboard.press('ArrowDown')
        await pg.click('#p-play'); await pg.wait_for_timeout(600); await pg.keyboard.press('Space'); await pg.wait_for_timeout(300)
        print('space after clicking play pauses once:', await pg.get_attribute('#p-play','data-state'))
        await pg.keyboard.press('ArrowRight'); print('arrow right seeks:', await pg.inner_text('#p-time'))
        await pg.click('#s-save'); await pg.click('#s-back'); await pg.wait_for_timeout(300)
        print('recents shown:', await pg.is_visible('#recents-sec'), await pg.eval_on_selector_all('#recents .song-card h4', 'e=>e.map(x=>x.textContent)'))
        await pg.click('#recents .song-card'); await pg.wait_for_timeout(300); print('recent opens song:', await pg.is_visible('#v-song.on'), '| mode', await pg.get_attribute('#player','data-mode'))
        # menu
        await pg.click('#s-export'); print('menu attach visible:', await pg.is_visible('#export-menu [data-x=attach]')); await pg.keyboard.press('Escape'); print('menu closed by Esc:', await pg.is_hidden('#export-menu'))
        # panel does not reach under the dock
        r = await pg.evaluate("(()=>{const p=document.querySelector('#panel').getBoundingClientRect(),d=document.querySelector('#dock').getBoundingClientRect();return [Math.round(p.bottom),Math.round(d.top)]})()"); print('panel bottom / dock top:', r, 'OK' if r[0] <= r[1] else 'OVERLAP')
        await pg.close()
        # --- tablet
        tb = await b.new_page(viewport={'width':900,'height':1100}); tb.on('pageerror', lambda e: errs.append(str(e)))
        await tb.goto(URL); await tb.wait_for_timeout(300); await tb.click('#demo'); await tb.wait_for_selector('#v-song.on', timeout=60000); await tb.wait_for_timeout(400)
        await tb.screenshot(path='shots/f-tablet-song.png')
        await tb.click('#panel-open'); await tb.wait_for_timeout(400); await tb.screenshot(path='shots/f-tablet-panel.png'); await tb.keyboard.press('Escape')
        await tb.close()
        # --- phone: lyrics sync with the dock
        m = await b.new_page(viewport={'width':390,'height':844}, device_scale_factor=2); m.on('pageerror', lambda e: errs.append(str(e)))
        await m.goto(URL); await m.wait_for_timeout(300); await m.click('#demo'); await m.wait_for_selector('#v-song.on', timeout=60000); await m.wait_for_timeout(300)
        await m.click('#s-lyrics'); await m.fill('#ly-in', 'Câu một của bài\nCâu hai tiếp theo\n\nĐK:\nCâu ba ngân dài\nCâu bốn kết thúc')
        await m.click('#ly-sync'); await m.wait_for_timeout(1500); await m.click('#sy-mark'); await m.wait_for_timeout(1300); await m.click('#sy-mark'); await m.wait_for_timeout(500)
        await m.screenshot(path='shots/f-phone-sync.png')
        dock = await m.evaluate("document.querySelector('#dock').getBoundingClientRect().top"); print('phone sync: dock top', round(dock), '| sync bar visible', await m.is_visible('#sync-bar'))
        await m.click('#sy-done'); await m.wait_for_timeout(300)
        await m.click('#theme'); await m.wait_for_timeout(200); await m.screenshot(path='shots/f-phone-dark.png')

        await m.close()
        print('ERRORS', errs)
        await b.close()
asyncio.run(main())
