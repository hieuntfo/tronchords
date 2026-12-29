import asyncio
from playwright.async_api import async_playwright
URL = 'file:///home/claude/tron/dist/index.html'
MOCK = open('/home/claude/tron/test/mockdb.js').read()
async def page(b, role, vp={'width':1366,'height':900}):
    pg = await b.new_page(viewport=vp)
    errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
    if role: await pg.add_init_script(f"window.__ROLE='{role}';" + MOCK)
    await pg.goto(URL); await pg.wait_for_timeout(700)
    return pg, errs
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome')
        allerr = []
        # A. owner: contribute a new song (chords-over format), review, approve
        pg, errs = await page(b, 'owner'); allerr += errs
        await pg.click('.tabs [data-go=library]'); await pg.wait_for_timeout(300)
        print('A review button visible:', await pg.is_visible('#lib-review'))
        await pg.click('#lib-contrib'); await pg.wait_for_timeout(200)
        await pg.fill('#cb-title', 'Bài đóng góp thử'); await pg.fill('#cb-artist', 'Người thử'); await pg.fill('#cb-cat', 'Ballad')
        await pg.fill('#cb-text', 'Am          F\nDòng lời thứ nhất nhé\nC        G\nDòng lời thứ hai')
        await pg.wait_for_timeout(400); print('A check:', await pg.inner_text('#cb-check'))
        await pg.screenshot(path='shots/c-editor.png')
        await pg.click('#cb-send'); await pg.wait_for_timeout(200); print('A blocked without rights tick:', await pg.inner_text('#toast'))
        await pg.select_option('#cb-rk','permit'); await pg.check('#cb-rights'); await pg.click('#cb-send'); await pg.wait_for_timeout(500)
        print('A sent:', await pg.inner_text('#toast'), '| review btn:', await pg.inner_text('#lib-review'))
        await pg.click('#lib-review'); await pg.wait_for_timeout(300)
        print('A queue:', (await pg.inner_text('#rv-list')).replace('\n',' | ')[:200])
        await pg.click('[data-rv=toggle]'); await pg.wait_for_timeout(200); await pg.screenshot(path='shots/c-review.png')
        await pg.click('[data-rv=ok]'); await pg.wait_for_timeout(500)
        print('A after approve queue:', (await pg.inner_text('#rv-list'))[:80])
        await pg.keyboard.press('Escape'); await pg.wait_for_timeout(200)
        cards = await pg.eval_on_selector_all('#lib-list .song-card h4', 'e=>e.map(x=>x.textContent)')
        print('A in library:', 'Bài đóng góp thử' in cards, '| cats:', await pg.eval_on_selector_all('#lib-cats button', 'e=>e.map(x=>x.textContent).join(", ")'))
        # suggest an edit on a sheet song
        await pg.click('.song-card[data-id=greensleeves]'); await pg.wait_for_timeout(300)
        await pg.click('#s-export'); print('A menu suggest visible:', await pg.is_visible('#export-menu [data-x=suggest]'), '| contribute hidden:', await pg.is_hidden('#export-menu [data-x=contribute]'))
        await pg.click('#export-menu [data-x=suggest]'); await pg.wait_for_timeout(300)
        t = await pg.input_value('#cb-text'); await pg.fill('#cb-text', t.replace('[Am]las', '[Am]LAS')); await pg.fill('#cb-note', 'Viết hoa thử'); await pg.select_option('#cb-rk','permit'); await pg.check('#cb-rights'); await pg.click('#cb-send'); await pg.wait_for_timeout(500)
        await pg.click('#s-back'); await pg.click('#lib-review'); await pg.wait_for_timeout(300)
        print('A edit queue:', (await pg.inner_text('#rv-list')).replace('\n',' | ')[:160])
        await pg.click('[data-rv=ok]'); await pg.wait_for_timeout(500); await pg.keyboard.press('Escape')
        await pg.click('.song-card[data-id=greensleeves]'); await pg.wait_for_timeout(300)
        print('A edit applied:', 'LAS' in await pg.inner_text('#sheet'), '| meta:', (await pg.inner_text('#s-meta')).replace('\n',' | '))
        # contribute an analysed song from the song page
        await pg.click('.tabs [data-go=compose]'); await pg.click('#demo'); await pg.wait_for_selector('#v-song.on', timeout=60000); await pg.wait_for_timeout(300)
        await pg.click('[data-k=tr][data-d="1"]')
        await pg.click('#s-export'); await pg.click('#export-menu [data-x=contribute]'); await pg.wait_for_timeout(300)
        txt = await pg.input_value('#cb-text'); print('A analysed -> chordpro lines:', len(txt.splitlines()), '| first:', txt.splitlines()[:2], '| key:', await pg.input_value('#cb-key'))
        await pg.keyboard.press('Escape')
        await pg.close()
        # B. public viewer: no write access -> fallback
        pg, errs = await page(b, 'viewer'); allerr += errs
        await pg.click('.tabs [data-go=library]'); await pg.wait_for_timeout(300)
        print('B review hidden:', await pg.is_hidden('#lib-review'))
        await pg.click('#lib-contrib'); await pg.fill('#cb-title', 'Bài của khách'); await pg.fill('#cb-text', '[C]Một [G]hai'); await pg.select_option('#cb-rk','permit'); await pg.check('#cb-rights'); await pg.click('#cb-send'); await pg.wait_for_timeout(400)
        print('B fallback:', (await pg.inner_text('#modal-body'))[:120].replace('\n',' '))
        row = await pg.input_value('#cb-row'); print('B row cols:', len(row.split('\t')), row.split('\t')[:3])
        await pg.keyboard.press('Escape'); await pg.click('#lib-cats [data-cat="Bài của tôi"]'); await pg.wait_for_timeout(200)
        print('B saved mine:', await pg.eval_on_selector_all('#lib-list .foot span', 'e=>e.map(x=>x.textContent)'))
        await pg.close()
        # C. tron.vn (no claude): fallback too; phone layout of the editor
        pg, errs = await page(b, None, {'width':390,'height':844}); allerr += errs
        await pg.click('.bottom [data-go=library]'); await pg.click('#lib-contrib'); await pg.wait_for_timeout(300)
        await pg.fill('#cb-text', 'G         D\nDòng một\nEm        C\nDòng hai'); await pg.wait_for_timeout(400)
        await pg.screenshot(path='shots/c-editor-phone.png', full_page=False)
        await pg.close()
        print('ERRORS', allerr)
        await b.close()
asyncio.run(main())
