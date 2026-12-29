import asyncio, re
from playwright.async_api import async_playwright
URL = 'http://localhost:8765/index.html'
MOCK = open('/home/claude/tron/test/mocksb.js').read()
CFG = "Object.defineProperty(window,'TRON_CONFIG',{get(){return {supabaseUrl:'https://mock.supabase.co',supabaseKey:'sb_publishable_x',googleClientId:''}},set(){}});"
async def page(b, admin=False):
    pg = await b.new_page(viewport={'width':1366,'height':900}); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
    await pg.add_init_script(CFG + ("window.__ADMIN=true;" if admin else ""))
    await pg.route(re.compile(r'https://cdn\.jsdelivr\.net/npm/@supabase/.*'), lambda r: r.fulfill(status=200, body=MOCK, headers={'content-type':'text/javascript'}))
    await pg.route(re.compile(r'https://mock\.supabase\.co/auth/v1/settings'), lambda r: r.fulfill(status=200, body='{"external":{"google":true,"facebook":true}}', headers={'content-type':'application/json','access-control-allow-origin':'*'}))
    await pg.goto(URL); await pg.wait_for_timeout(700)
    return pg, errs
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome'); allerr = []
        pg, errs = await page(b); allerr += errs
        await pg.evaluate("TRON.go('library')"); await pg.wait_for_timeout(300)
        print('login chip:', await pg.inner_text('#lib-login'))
        await pg.click('#lib-contrib'); await pg.fill('#cb-title', 'Bài người lạ'); await pg.fill('#cb-text', '[Am]Một [F]hai [C]ba'); await pg.select_option('#cb-rk','permit'); await pg.check('#cb-rights'); await pg.click('#cb-send'); await pg.wait_for_timeout(300)
        print('asked to sign in:', (await pg.inner_text('#modal-body'))[:60].replace('\n',' '), '| buttons:', await pg.eval_on_selector_all('.lg-btns button', 'e=>e.map(x=>x.textContent)'))
        await pg.screenshot(path='shots/cl-login.png')
        await pg.click('#lg-fb'); await pg.wait_for_timeout(600)
        print('after sign-in chip:', await pg.inner_text('#lib-login'), '| editor back:', await pg.is_visible('#cb-title'), await pg.input_value('#cb-title') if await pg.is_visible('#cb-title') else '')
        await pg.select_option('#cb-rk','permit'); await pg.check('#cb-rights'); await pg.click('#cb-send'); await pg.wait_for_timeout(400)
        print('sent:', await pg.inner_text('#toast'), '| rows:', await pg.evaluate("__SB.tron_contrib.map(r=>r.title+'/'+r.by_name+'/'+r.status)"))
        print('review hidden for fan:', await pg.is_hidden('#lib-review'))
        pend = await pg.evaluate("JSON.stringify(__SB.tron_contrib)")
        await pg.close()
        # admin reviews (same in-memory tables are per page, so seed them)
        pg, errs = await page(b, admin=True); allerr += errs
        await pg.evaluate(f"__SB.tron_contrib.push(...{pend})")
        await pg.evaluate("TRON.go('library')"); await pg.click('#lg-in'); await pg.wait_for_timeout(200); await pg.click('#lg-fb'); await pg.wait_for_timeout(700)
        print('admin chip:', await pg.inner_text('#lib-login'), '| review btn:', await pg.inner_text('#lib-review'))
        await pg.click('#lib-review'); await pg.wait_for_timeout(300)
        print('queue:', (await pg.inner_text('#rv-list')).replace('\n',' | ')[:140])
        await pg.click('[data-rv=ok]'); await pg.wait_for_timeout(500); await pg.keyboard.press('Escape')
        print('approved song in tron_songs:', await pg.evaluate("__SB.tron_songs.map(s=>s.title)"), '| in library:', 'Bài người lạ' in await pg.eval_on_selector_all('#lib-list .song-card h4', 'e=>e.map(x=>x.textContent)'))
        await pg.click('#lg-out'); await pg.wait_for_timeout(200); print('signed out chip:', await pg.inner_text('#lib-login'))
        await pg.close()
        print('ERRORS', allerr)
        await b.close()
asyncio.run(main())
