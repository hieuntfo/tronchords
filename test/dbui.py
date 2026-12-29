import asyncio, re
from playwright.async_api import async_playwright
URL = 'file:///home/claude/tron/dist/index.html'
CSV = 'id,Tên bài,Tác giả / Ca sĩ,Thể loại,Tông,BPM,Nhịp,Capo,Hợp âm (ChordPro hoặc hợp âm trên lời),YouTube,Bản quyền,Trạng thái,Ghi chú\n' \
      'bai-moi,Bài mới thử,Nhóm thử,Ballad,Am,72,4/4,2,"Verse:\nAm          F\nDòng lời thứ nhất nhé\nC        G\nDòng lời thứ hai",https://www.youtube.com/watch?v=AvbO6N4m3sA,Chỉ hợp âm,Nháp,\n' \
      'an,Bài bị ẩn,,Ballad,C,90,4/4,0,[C]x,,,Ẩn,\n' \
      'vong-do,Vòng Đô,Bài tập,Vòng hợp âm,C,80,4/4,0,"[C] . . . [Am] . . .",,Bài tập,Đã duyệt,\n'
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome')
        errs = []
        # 1) web, live sheet
        pg = await b.new_page(viewport={'width':1366,'height':900}); pg.on('pageerror', lambda e: errs.append(str(e)))
        hits = []
        async def handler(route):
            hits.append(route.request.url); await route.fulfill(status=200, body=CSV.encode('utf-8'), headers={'content-type':'text/csv; charset=utf-8','access-control-allow-origin':'*'})
        await pg.route(re.compile(r'https://docs\.google\.com/spreadsheets/.*'), handler)
        await pg.goto(URL); await pg.wait_for_timeout(800)
        await pg.click('.tabs [data-go=library]'); await pg.wait_for_timeout(500)
        print('live status:', await pg.inner_text('#lib-db'), '| fetches:', len(hits))
        print('cats:', await pg.eval_on_selector_all('#lib-cats button', 'e=>e.map(x=>x.textContent)'))
        print('cards:', await pg.eval_on_selector_all('#lib-list .song-card h4', 'e=>e.map(x=>x.textContent)'))
        print('badges:', await pg.eval_on_selector_all('#lib-list .foot span', 'e=>e.map(x=>x.textContent)'))
        await pg.screenshot(path='shots/db-library.png')
        await pg.click('.song-card[data-id=bai-moi]'); await pg.wait_for_timeout(400)
        print('capo set:', await pg.inner_text('#c-capo'), '| meta:', (await pg.inner_text('#s-meta')).replace('\n',' | '))
        print('lines:', await pg.eval_on_selector_all('#sheet .ln, #sheet .cm', 'e=>e.map(x=>x.innerText.replace(/\\n/g," "))'))
        await pg.screenshot(path='shots/db-song.png')
        # cached after live load
        print('cached rows:', await pg.evaluate("JSON.parse(localStorage.getItem('tron.db')||'null')?.rows?.length"))
        await pg.close()
        # 2) web, sheet unreachable -> uses the cache or snapshot
        ctx = await b.new_context(viewport={'width':1366,'height':900}); pg = await ctx.new_page(); pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.route(re.compile(r'https://docs\.google\.com/spreadsheets/.*'), lambda r: r.abort())
        await pg.goto(URL); await pg.wait_for_timeout(600); await pg.click('.tabs [data-go=library]'); await pg.wait_for_timeout(500)
        print('offline status:', await pg.inner_text('#lib-db'), '| n cards', await pg.locator('#lib-list .song-card').count())
        await ctx.close()
        # 3) Claude viewer: no fetch, snapshot
        ctx = await b.new_context(viewport={'width':390,'height':844}); pg = await ctx.new_page(); pg.on('pageerror', lambda e: errs.append(str(e)))
        hits2 = []
        await pg.route(re.compile(r'https://docs\.google\.com/.*'), lambda r: (hits2.append(1), r.abort()))
        await pg.add_init_script("window.claude={use:async()=>null}")
        await pg.goto(URL); await pg.wait_for_timeout(600); await pg.click('.bottom [data-go=library]'); await pg.wait_for_timeout(400)
        print('viewer status:', await pg.inner_text('#lib-db'), '| fetches:', len(hits2), '| cards', await pg.locator('#lib-list .song-card').count())
        await pg.screenshot(path='shots/db-library-phone.png')
        await pg.click('.song-card[data-id=row-your-boat]'); await pg.wait_for_timeout(300)
        print('row your boat lines:', await pg.eval_on_selector_all('#sheet .ln', 'e=>e.map(x=>x.innerText.replace(/\\n/g," "))'))
        await ctx.close()
        print('ERRORS', errs)
        await b.close()
asyncio.run(main())
