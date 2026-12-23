"""Markup in plan values must stay text (Electrical, Wardrobe, Lists). Usage: python3 tools/escape_test.py <url>  (exit 1 on failure)"""
import asyncio, sys, os, json
from playwright.async_api import async_playwright
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from launch import launch

BAD = '"><img src=x onerror="window.__pwned=(window.__pwned||[]).concat(\'%s\')">'

async def main():
    fails = []; url = sys.argv[1]
    def check(name, ok, extra=''):
        print(('ok   ' if ok else 'FAIL ') + name + (' — ' + str(extra) if extra != '' else ''), flush=True)
        if not ok: fails.append(name)
    plan = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'src/plan/demo.json')))
    items = {i['id']: i for i in plan['items']}
    items['demo-switch'].update(h=BAD % 'switch-h', note=BAD % 'note')
    items['demo-light-living'].update(sym=BAD % 'sym', lm=BAD % 'lm', k=BAD % 'k')
    plan['meta']['name'] = BAD % 'name'
    async with async_playwright() as p:
        b = await launch(p); ctx = await b.new_context(viewport={'width': 1400, 'height': 850}); pg = await ctx.new_page(); ev = pg.evaluate; errs = []
        await ctx.route('**/api/plan**', lambda r: r.fulfill(json={'rev': 0, 'patch': None, 'base': None}))
        await ctx.route('**/api/project**', lambda r: r.fulfill(json={'rev': 1, 'data': plan}))
        pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto(url + '?p=evil')
        try:
            await pg.wait_for_selector('#loader[hidden]', state='attached', timeout=60000)
        except Exception:
            print('loader:', (await pg.inner_text('#loader'))[:300], errs[:5]); raise
        async def clean(name):
            await pg.wait_for_timeout(800)
            got = await ev("[window.__pwned || [], [...document.querySelectorAll('img[src=x]')].length]")
            check(name, got == [[], 0], got)
        await clean('start page')
        await pg.click('#electrical'); await pg.wait_for_selector('#esched table', timeout=60000)
        check('the electrical drawing is there', await ev("!!document.querySelector('.esym[data-id=demo-switch]')"))
        await clean('electrical drawing')
        for i in ('demo-switch', 'demo-light-living'):
            await ev(f"document.querySelector('.esym[data-id={i}] .hit').dispatchEvent(new PointerEvent('pointerdown', {{bubbles: true, button: 0, pointerId: 1}}))")
            await ev("window.dispatchEvent(new PointerEvent('pointerup', {bubbles: true, pointerId: 1}))")
            await clean(f'electrical panel of {i}')
        await pg.keyboard.press('Escape'); await pg.keyboard.press('Escape'); await pg.click('#wardrobe'); await pg.wait_for_selector('#wrRows tr', timeout=60000)
        await clean('wardrobe drawing and parts')
        await pg.keyboard.press('Escape'); await pg.click('#lists'); await pg.wait_for_selector('#lsui:not([hidden])', timeout=30000)
        for tab in ('furniture', 'wardrobe', 'electrical', 'budget', 'surfaces', 'notes', 'plan2d'):
            await ev(f"__lists.tab('{tab}')"); await clean(f'lists {tab}')
        if errs: print('page errors (bad values may break a view, not run code):', errs[:3])
        await b.close()
    print(f'{len(fails)} failed'); sys.exit(1 if fails else 0)
asyncio.run(main())
