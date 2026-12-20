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
        # Budget tab
        await ev('__lists.open()'); await ev("__lists.tab('budget')")
        n = await ev("__lists.rows('budget').length"); shown = await ev('document.querySelectorAll("#lsTable tr[data-id]").length')
        check('budget: rows rendered', n > 0 and shown == n, (n, shown))
        t0 = await ev('__lists.totals()'); miss0 = t0['missing']
        check('budget: missing count shown', str(miss0) in await pg.inner_text('#lsMissing'), (miss0, await pg.inner_text('#lsMissing')))
        if shots: await pg.screenshot(path=f'{shots}/budget_desktop.png')
        rid = await ev("__lists.rows('budget').find(r => r.source === null).id"); sel = f'tr[data-id="{rid}"]'
        room = await ev(f"__lists.rows('budget').find(r => r.id === '{rid}').room")
        async def sub(): return await ev(f'document.querySelector(\'tbody[data-room="{room}"] [data-sub]\').textContent')
        item = f"__editor.plan.items.find(i => i.id === '{rid}')"
        sub0 = await sub()
        await pg.fill(sel + ' [data-f=price]', '1250'); await pg.press(sel + ' [data-f=price]', 'Tab')
        check('budget: price key in the plan', await ev(item + '.price') == 1250)
        t1 = await ev('__lists.totals()')
        check('budget: grand total and missing change', t1['total'] == t0['total'] + 1250 and t1['missing'] == miss0 - 1, (t0['total'], t1['total']))
        check('budget: row total, subtotal and grand total shown', '1,250' in await pg.inner_text(sel + ' [data-tot]') and await sub() != sub0 and f"{t1['total']:,.0f}" in await pg.inner_text('#lsTotal'), (await sub(), await pg.inner_text('#lsTotal')))
        await pg.fill(sel + ' [data-f=qty]', '3'); await pg.press(sel + ' [data-f=qty]', 'Tab')
        check('budget: qty multiplies', (await ev('__lists.totals()'))['total'] == t0['total'] + 3750 and await ev(item + '.qty') == 3)
        await pg.check(sel + ' [data-f=bought]')
        t2 = await ev('__lists.totals()')
        check('budget: bought moves the amount from to-buy', t2['bought'] == t0['bought'] + 3750 and t2['toBuy'] == t0['toBuy'], t2)
        await pg.check('#lsToBuy'); check('budget: To buy only hides bought rows', await ev(f"document.querySelector('{sel}').offsetParent === null")); await pg.uncheck('#lsToBuy')
        for _ in range(3): await ev('__editor.undo()')
        check('budget: undo restores the row', await ev(item + '.price') is None and await ev('__lists.totals()') == t0 and await pg.input_value(sel + ' [data-f=price]') == '')
        for _ in range(3): await ev('__editor.redo()')
        check('budget: redo applies it again', await ev(item + '.price') == 1250 and await pg.input_value(sel + ' [data-f=price]') == '1250')
        await pg.fill(sel + ' [data-f=price]', ''); await pg.press(sel + ' [data-f=price]', 'Tab')
        check('budget: clearing removes the price key', await ev(f"'price' in {item}") is False)
        async with pg.expect_download() as d: await pg.click('#lsCsv')
        dl = await d.value; txt = open(await dl.path(), encoding='utf-8', newline='').read()
        check('budget: CSV name and first line', dl.suggested_filename == 'palace1-budget.csv' and txt.split('\r\n')[0] == '\ufeffRoom,Item,Shop,Unit price (GEL),Qty,Total (GEL),Bought', txt[:80])
        await ev("window.print = () => { window.__printed = document.body.classList.contains('ls-printing') }"); await pg.click('#lsPrint')
        check('budget: print sets the body class and fills the sheet', await ev('window.__printed') and await ev("document.querySelectorAll('#lsprint h2').length") > 0 and await ev("document.querySelector('#lsprint .lsp-tot').textContent.includes('GEL')"))
        if shots:
            await pg.emulate_media(media='print'); await pg.pdf(path=f'{shots}/budget_print.pdf', format='A4'); await pg.emulate_media(media='screen')
        await ev('__lists.printDone()'); check('budget: print class removed after printing', not await ev("document.body.classList.contains('ls-printing')"))
        await ev('__lists.close()')
        # text columns left, number columns right
        await ev('__lists.open()')
        for name in ['furniture', 'wardrobe', 'electrical', 'budget']:
            await ev(f"__lists.tab('{name}')")
            bad = await ev("[...document.querySelectorAll('#lsTable tbody tr:not(.ls-room) td')].filter(td => (getComputedStyle(td).textAlign === 'right') !== (td.classList.contains('num'))).length")
            check(f'{name}: text columns left, number columns right', bad == 0, bad)
        await ev('__lists.close()')
        # Photo and Cut, both directions, and the hint after close
        for bid, nm in [('#wcut', 'Cut'), ('#photo', 'Photo')]:
            await ev('__lists.open()'); await pg.click(bid); await pg.wait_for_timeout(300)
            check(f'{nm} switches Lists off', not await ev('__lists.on'))
            await pg.click(bid); await pg.wait_for_timeout(300) if nm == 'Photo' else await pg.click('#wfull')
            await ev('__lists.open()'); check(f'Lists switches {nm} off', await ev('__lists.on') and await pg.get_attribute(bid, 'aria-pressed') == 'false')
            await ev('__lists.close()')
        check('hint reset after close', 'Lists' not in await pg.inner_text('#hint'))
        await ev('__lists.open()'); await pg.click('#lists'); check('button leaves', not await ev('__lists.on'))
        await ev("__loadMode('wardrobe')"); await ev("__loadMode('elec')")
        # exclusion both ways
        async def on(): return await ev('__lists.on')
        await ev('__lists.open()'); await ev("document.getElementById('walk').click()"); check('Walk switches Lists off', not await ev('__lists.on') and await ev('__walk.on'))
        await ev("document.getElementById('walk').click()"); await ev('__lists.open()'); check('Lists switches Walk off', await on() and not await ev('__walk.on'))
        await ev("document.getElementById('wardrobe').click()"); await pg.wait_for_timeout(300); check('Wardrobe switches Lists off', not await ev('__lists.on') and await ev('__wardrobe.isOpen()'))
        await ev('__lists.open()'); check('Lists switches Wardrobe off', await on() and not await ev('__wardrobe.isOpen()'))
        await ev("document.getElementById('electrical').click()"); check('Electrical switches Lists off', not await ev('__lists.on') and await ev('__elec.on'))
        await ev('__lists.open()'); check('Lists switches Electrical off', await on() and not await ev('__elec.on'))
        await ev("document.getElementById('move').click()"); check('Edit plan switches Lists off', not await ev('__lists.on'))
        await ev('__lists.open()'); check('Lists switches Edit plan off', await on() and await pg.get_attribute('#move', 'aria-pressed') == 'false')
        await ev('__lists.close()')
        check('no console errors', not errs, errs[:3])
        # cold race: Lists and Walk clicked right after each other
        rc = await b.new_context(viewport={'width': 1600, 'height': 900}); rp = await rc.new_page(); await rp.goto(sys.argv[1]); await ready(rp)
        await rp.evaluate("document.getElementById('lists').click(); document.getElementById('walk').click()"); await rp.wait_for_timeout(3000)
        lists_on = await rp.evaluate("!!window.__lists && __lists.on"); walk_on = await rp.evaluate('__walk.on')
        check('cold race: exactly one mode on', lists_on != walk_on, (lists_on, walk_on)); await rc.close()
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
