# Tuner: fake mic plays a plucked string; check auto string pick, cents, hint, in-tune tick. Mobile + desktop shots.
import asyncio, sys, wave, struct, math
from playwright.async_api import async_playwright
URL = 'file:///home/claude/tron/dist/index.html#len-day'
def pluck(path, f0, secs=6, sr=48000):
    w = wave.open(path, 'wb'); w.setnchannels(1); w.setsampwidth(2); w.setframerate(sr)
    fr = bytearray()
    for i in range(int(secs * sr)):
        t = (i % (2 * sr)) / sr  # re-pluck every 2 s
        v = sum((0.6 ** (h - 1)) * math.sin(2 * math.pi * f0 * h * i / sr) for h in range(1, 6)) * math.exp(-t * 0.9) * 0.35
        fr += struct.pack('<h', int(max(-1, min(1, v)) * 32000))
    w.writeframes(bytes(fr)); w.close()
async def run(p, f0, vp, shot, expect):
    path = f'/tmp/tn_{int(f0*100)}.wav'; pluck(path, f0)
    b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', f'--use-file-for-fake-audio-capture={path}', '--autoplay-policy=no-user-gesture-required'])
    ctx = await b.new_context(viewport=vp, permissions=['microphone'], device_scale_factor=2 if vp['width'] < 600 else 1)
    pg = await ctx.new_page(); errs = []
    pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' and 'Failed to load resource' not in m.text else None)
    pg.on('pageerror', lambda e: errs.append('PAGEERROR ' + str(e)))
    await pg.goto(URL); await pg.wait_for_timeout(700)
    assert await pg.is_visible('#v-tuner.on'), 'tuner view'
    assert await pg.locator('.tn-peg').count() == 6, 'six pegs'
    await pg.click('#t-start'); await pg.wait_for_timeout(2600)
    note = (await pg.inner_text('#t-note')).replace('\n', ''); cval = await pg.inner_text('#t-cval'); hint = await pg.inner_text('#t-cents')
    act = await pg.eval_on_selector_all('.tn-peg.act,.tn-peg.ok', 'els=>els.map(e=>e.dataset.m)')
    print(f'f0 {f0}: note {note} cents {cval} hint "{hint}" active {act}')
    expect(note, cval, hint, act)
    await pg.evaluate('window.scrollTo(0,0)'); await pg.wait_for_timeout(150)
    await pg.screenshot(path=f'/home/claude/tron/shots/{shot}.png')
    if errs: print('ERRORS', errs)
    assert not errs
    await b.close()
async def main():
    async with async_playwright() as p:
        mob = {'width': 390, 'height': 844}; desk = {'width': 1280, 'height': 900}
        def low(note, cval, hint, act):
            assert note.startswith('A2'), note; assert -14 <= int(cval) <= -8, cval; assert 'căng' in hint, hint; assert act == ['45'], act
        await run(p, 110 * 2 ** (-11 / 1200), mob, '30-tuner-mobile-low', low)
        def ok(note, cval, hint, act):
            assert note.startswith('D3'), note; assert cval == '✓', cval; assert hint == 'Chuẩn rồi', hint; assert act == ['50'], act
        await run(p, 146.832, mob, '31-tuner-mobile-ok', ok)
        def high(note, cval, hint, act):
            assert note.startswith('E4'), note; assert 15 <= int(cval) <= 22, cval; assert 'Nới' in hint, hint; assert act == ['64'], act
        await run(p, 329.628 * 2 ** (18 / 1200), desk, '32-tuner-desktop-high', high)
        print('TUNER OK')
asyncio.run(main())
