"""Functional test of the Lists mode. Usage: python3 tools/lists_test.py <url> [screenshot-dir]  (exit 1 on failure)"""
import asyncio, sys, os
from playwright.async_api import async_playwright
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from launch import launch
async def main():
    fails = []
    def check(name, ok, extra=''):
        print(('ok   ' if ok else 'FAIL ') + name + (' — ' + str(extra) if extra != '' else ''), flush=True)
        if not ok: fails.append(name)
    shots = sys.argv[2] if len(sys.argv) > 2 else None
    if shots: os.makedirs(shots, exist_ok=True)
    async def ready(pg):
        await pg.wait_for_selector('#loader[hidden]', state='attached', timeout=240000); await pg.wait_for_function('window.__assetsReady !== false', timeout=240000)
    async with async_playwright() as p:
        b = await launch(p); errs = []
        ctx = await b.new_context(viewport={'width': 1600, 'height': 900}, accept_downloads=True); pg = await ctx.new_page(); ev = pg.evaluate
        pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' and '404' not in m.text else None); pg.on('pageerror', lambda e: errs.append('PAGE: ' + str(e)))
        await pg.goto(sys.argv[1]); await ready(pg)
        check('cold: module not loaded yet', not await ev('!!window.__lists'))
        await pg.click('#lists'); await pg.wait_for_selector('#lsui:not([hidden])', timeout=30000)
        check('cold click opens Lists', await ev('__lists.on') and await pg.get_attribute('#lists', 'aria-pressed') == 'true')
        check('hint set', 'Lists' in await pg.inner_text('#hint'))
        files = {'furniture': 'palace1-furniture.csv', 'wardrobe': 'palace1-wardrobe-parts.csv', 'electrical': 'palace1-electrical.csv'}
        for name, fn in files.items():
            await ev(f"__lists.tab('{name}')"); n = await ev(f"__lists.rows('{name}').length"); shown = await ev('document.querySelectorAll("#lsTable tbody tr").length')
            check(f'{name}: rows rendered and match the hook', n > 0 and shown == n, (n, shown))
            if shots: await pg.screenshot(path=f'{shots}/lists_{name}.png')
            async with pg.expect_download() as d: await pg.click('#lsCsv')
            dl = await d.value; path = await dl.path(); txt = open(path, encoding='utf-8', newline='').read()
            check(f'{name}: download name', dl.suggested_filename == fn, dl.suggested_filename)
            check(f'{name}: BOM, CRLF, header, line count', txt.startswith('\ufeff') and '\r\n' in txt and len(txt.rstrip('\r\n').split('\r\n')) == n + 1, txt[:60])
            check(f'{name}: CSV equals the hook', txt == await ev(f"__lists.csv('{name}')"))
        await ev("__lists.tab('furniture')"); fr = await ev("__lists.rows('furniture')")
        check('furniture sizes come from the built groups', all(r['w'] and r['h'] for r in fr), [r['id'] for r in fr if not (r['w'] and r['h'])][:3])
        await pg.keyboard.press('Escape'); check('Esc leaves', not await ev('__lists.on') and await pg.get_attribute('#lists', 'aria-pressed') == 'false')
        await ev('__lists.open()'); await pg.click('#lists'); check('button leaves', not await ev('__lists.on'))
        await ev("__loadMode('wardrobe')"); await ev("__loadMode('elec')")
        # exclusion both ways
        async def on(): return await ev('__lists.on')
        await ev('__lists.open()'); await ev("document.getElementById('walk').click()"); check('Walk switches Lists off', not await on() and await ev('__walk.on'))
        await ev("document.getElementById('walk').click()"); await ev('__lists.open()'); check('Lists switches Walk off', await on() and not await ev('__walk.on'))
        await ev("document.getElementById('wardrobe').click()"); await pg.wait_for_timeout(300); check('Wardrobe switches Lists off', not await on() and await ev('__wardrobe.isOpen()'))
        await ev('__lists.open()'); check('Lists switches Wardrobe off', await on() and not await ev('__wardrobe.isOpen()'))
        await ev("document.getElementById('electrical').click()"); check('Electrical switches Lists off', not await on() and await ev('__elec.on'))
        await ev('__lists.open()'); check('Lists switches Electrical off', await on() and not await ev('__elec.on'))
        await ev("document.getElementById('move').click()"); check('Edit plan switches Lists off', not await on())
        await ev('__lists.open()'); check('Lists switches Edit plan off', await on() and await pg.get_attribute('#move', 'aria-pressed') == 'false')
        await ev('__lists.close()')
        check('no console errors', not errs, errs[:3])
        # phone
        ph = await b.new_context(viewport={'width': 390, 'height': 844}); q = await ph.new_page(); perr = []; q.on('pageerror', lambda e: perr.append(str(e)))
        await q.goto(sys.argv[1]); await ready(q); await q.click('#menuBtn'); await q.click('#lists'); await q.wait_for_selector('#lsui:not([hidden])', timeout=30000); await q.wait_for_timeout(500)
        box = await q.eval_on_selector('#lsui', 'e=>{const r=e.getBoundingClientRect();return [r.x,r.y,r.width,r.height]}')
        check('phone: opens as a bottom sheet', box[2] >= 389 and box[1] > 300, box)
        chip = await q.eval_on_selector('#modeChip', 'e=>[e.hidden,e.textContent]'); check('phone: chip shows Lists', not chip[0] and chip[1].startswith('Lists'), chip)
        if shots: await q.screenshot(path=f'{shots}/lists_phone.png')
        await q.click('#modeChip'); check('phone: chip leaves the mode', not await q.evaluate('__lists.on'))
        check('phone: no page errors', not perr, perr[:3])
        await b.close()
    print('\n%d failed' % len(fails) if fails else '\nall ok'); sys.exit(1 if fails else 0)
asyncio.run(main())
