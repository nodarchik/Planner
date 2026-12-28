"""Test of the Georgian interface: ?p=demo in Georgian has no untranslated English in any mode, and the KA / EN switch keeps unsaved edits. Usage: python3 tools/i18n_test.py <url> [screenshot-dir]  (exit 1 on failure)"""
import asyncio, sys, os, re, json
from playwright.async_api import async_playwright
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from launch import launch

TOKEN = 'tok_abcdefghijklmnopqrstuvwxyz0123456789ABCD'
# units, file formats, key names, brand and model names, the language's own name
ALLOW = {'m', 'cm', 'mm', 'lm', 'kb', 'gel', 'csv', 'svg', 'dxf', 'cad', 'led', 'tv', 'ip', 'esc', 'shift', 'alt', 'ctrl', 'cmd', 'enter', 'del', 'english', 'ka', 'en', 'claude', 'fable', 'opus', 'sonnet', 'haiku', 'vercel', 'wishbone', 'parsons', 'wasd', 'rgb', 'pdf', 'api', 'ai', 'delete', 'lan', 'id', 'json', 'palace', 'laundry', 'herbs', 'dining', 'product'}  # the last four are palace1 item ids
# shop products keep the shop's own names
PRODUCTS = sorted((p['title'] for p in json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'src/plan/comforter.json')))['products']), key=len, reverse=True)
# every visible text and label of the page; shop product titles are the shop's own names
SCAN = """() => {
  const out = [], seen = (el) => el.checkVisibility ? el.checkVisibility({ visibilityProperty: true, opacityProperty: false }) : !!el.offsetParent;
  const skip = 'script, style, noscript, .pick-row b, textarea, #changeText';
  const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n; (n = walk.nextNode()); ) {
    const el = n.parentElement;
    if (!el || el.closest(skip)) continue;
    const opt = el.closest('option'), sel = opt && opt.closest('select');
    if (opt ? sel && seen(sel) : seen(el)) out.push(n.nodeValue);
  }
  for (const el of document.querySelectorAll('[title], [aria-label], [placeholder], [alt]'))
    if (seen(el)) for (const a of ['title', 'aria-label', 'placeholder', 'alt']) if (el.hasAttribute(a)) out.push(el.getAttribute(a));
  out.push(document.title);
  return out;
}"""

def english(texts):
    bad = {}
    for s in texts:
        for name in PRODUCTS: s = s.replace(name, ' ')
        # ids (bed-1, pin-2), colours and file names are data
        s = re.sub(r'https?://\S+', ' ', s)
        t = re.sub(r'#[0-9a-fA-F]{6}\b|#rrggbb|\b[\w]+(?:-[\w]+)+(?:\.\w+)?\b|\b\w+\.(?:json|csv|svg|dxf)\b', ' ', s)
        words = [w for w in re.findall(r'[A-Za-z]{2,}', t) if w.lower() not in ALLOW]
        words += re.findall(r'\d ?m²|\d m(?![A-Za-z])', t)  # metres are written მ
        if words: bad[' '.join(s.split())[:90]] = words
    return bad

async def main():
    fails = []; url = sys.argv[1]; shots = sys.argv[2] if len(sys.argv) > 2 else None
    if shots: os.makedirs(shots, exist_ok=True)
    def check(name, ok, extra=''):
        print(('ok   ' if ok else 'FAIL ') + name + (' — ' + str(extra) if extra != '' else ''), flush=True)
        if not ok: fails.append(name)
    async with async_playwright() as p:
        b = await launch(p); errs = []; dialogs = []; puts = []; mode = {'put': 'fail'}; stored = {'rev': 1, 'patch': None}
        async def api(route):
            r = route.request
            if '/api/plan' in r.url:
                if r.method == 'PUT':
                    puts.append(r.post_data_json)
                    if mode['put'] == 'fail': await route.abort(); return
                    stored.update(rev=stored['rev'] + 1, patch=r.post_data_json.get('patch')); await route.fulfill(json={'rev': stored['rev']}); return
                await route.fulfill(json={**stored, 'base': None}); return
            if '/api/share' in r.url: await route.fulfill(json={'ok': True, 'token': TOKEN}); return
            await route.fulfill(status=503, json={'error': 'storage not configured'})
        async def page(locale, viewport=(1400, 850)):
            ctx = await b.new_context(viewport={'width': viewport[0], 'height': viewport[1]}, locale=locale)
            await ctx.route('**/api/**', api)
            pg = await ctx.new_page()
            pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' and 'Failed to load resource' not in m.text else None)
            pg.on('pageerror', lambda e: errs.append('PAGE: ' + str(e)))
            pg.on('dialog', lambda d: (dialogs.append(d.message), asyncio.ensure_future(d.dismiss())))
            return ctx, pg
        async def ready(pg):
            await pg.wait_for_selector('#loader[hidden]', state='attached', timeout=240000)
            await pg.wait_for_function('window.__assetsReady !== false', timeout=240000)
        async def scan(pg, name, shot=None):
            await pg.wait_for_timeout(700)
            bad = english(await pg.evaluate(SCAN))
            check(f'{name}: no untranslated English', not bad, list(bad.items())[:8])
            if shots and shot: await pg.screenshot(path=f'{shots}/{shot}.png')

        ctx, pg = await page('ka-GE'); ev = pg.evaluate
        await pg.goto(url + '?p=demo'); await ready(pg)
        check('a Georgian browser gets Georgian', await ev('document.documentElement.lang') == 'ka')
        await scan(pg, 'start view', 'start')
        await ev("document.querySelectorAll('details').forEach(d => d.open = true)")
        await scan(pg, 'side panels', 'panels')
        await ev("document.querySelectorAll('details').forEach(d => d.open = false)")
        await pg.click('#tdim'); await pg.click('#tfur'); await scan(pg, 'labels and tables', 'labels'); await pg.click('#tdim'); await pg.click('#tfur')
        await pg.click('#walk'); await pg.wait_for_function("document.body.classList.contains('walking')"); await scan(pg, 'walk', 'walk'); await pg.click('#walk')
        await pg.click('#photo'); await pg.wait_for_selector('#photobar:not([hidden])'); await scan(pg, 'photo', 'photo'); await ev("document.getElementById('photoClose').click()")
        await pg.click('#electrical'); await pg.wait_for_function('window.__elec && __elec.on'); await scan(pg, 'electrical', 'electrical'); await ev("document.getElementById('electrical').click()")
        await pg.click('#wardrobe'); await pg.wait_for_function('window.__wardrobe && __wardrobe.isOpen()'); await scan(pg, 'wardrobe', 'wardrobe'); await pg.click('#wrClose')
        await pg.click('#lists'); await pg.wait_for_selector('#lsui:not([hidden])')
        tabs = await ev("[...document.querySelectorAll('#lsui [data-tab]')].map(b => b.dataset.tab)")
        check('lists has tabs', len(tabs) >= 6, tabs)
        for tab in tabs:
            await ev('k => __lists.tab(k)', tab); await scan(pg, f'lists {tab}', f'lists_{tab}')
        await pg.click('#lists')
        await pg.click('#chatBtn'); await pg.wait_for_selector('#chatpanel:not([hidden])'); await scan(pg, 'assistant', 'assistant'); await pg.click('#chatclose')
        await pg.click('#shareBtn'); await scan(pg, 'client link panel', 'share')
        await pg.click('#sharenote button'); await pg.wait_for_timeout(500); await scan(pg, 'client link made', 'share_link')
        await pg.click('#sharenote button:last-of-type')
        await pg.click('#move'); await scan(pg, 'edit plan', 'edit')
        ids = await ev("(() => { const seen = {}; for (const i of __editor.plan.items) seen[i.type] ||= i.id; return Object.values(seen); })()")
        bad = {}
        for i in ids:
            await ev('id => __editor.select({ kind: "item", id })', i); await pg.wait_for_timeout(150)
            bad.update(english(await ev(SCAN)))
        check('edit plan, one item of each type: no untranslated English', not bad, list(bad.items())[:12])
        await ev("__editor.select({ kind: 'item', id: __editor.plan.items.find(i => i.type === 'sofa' || i.type === 'bed').id })"); await scan(pg, 'selected item', 'edit_item')
        await ev("__editor.select({ kind: 'wall', id: __editor.plan.walls.find(w => w.openings?.length).id })"); await scan(pg, 'selected wall', 'edit_wall')
        await ev('__editor.select(null)'); await pg.click('#shopBtn'); await pg.wait_for_selector('#picker .pick-row'); await scan(pg, 'shop picker', 'picker'); await pg.click('#pickClose')
        await pg.click('#move')
        await pg.set_viewport_size({'width': 375, 'height': 812}); await pg.wait_for_timeout(600); await scan(pg, 'phone', 'phone')
        await pg.click('#menuBtn'); await scan(pg, 'phone menu', 'phone_menu'); await pg.keyboard.press('Escape')
        await ev("document.getElementById('lists').click()"); await scan(pg, 'phone lists', 'phone_lists'); await ev("document.getElementById('lists').click()")
        await ev("document.getElementById('wardrobe').click()"); await scan(pg, 'phone wardrobe', 'phone_wardrobe'); await ev("document.getElementById('wardrobe').click()")
        await ev("document.getElementById('electrical').click()"); await scan(pg, 'phone electrical', 'phone_electrical'); await ev("document.getElementById('electrical').click()")
        await ev("document.getElementById('chatBtn').click()"); await scan(pg, 'phone assistant', 'phone_assistant'); await ev("document.getElementById('chatBtn').click()")
        await ev("document.getElementById('move').click()"); await ev("__editor.select({ kind: 'item', id: __editor.plan.items.find(i => i.type === 'sofa' || i.type === 'bed').id })"); await scan(pg, 'phone edit plan', 'phone_edit')
        await ctx.close()

        # the owner's apartment: its own names come from meta.ka
        ctx, pg = await page('ka-GE'); ev = pg.evaluate
        await pg.goto(url); await ready(pg)
        await ev("document.querySelectorAll('details').forEach(d => d.open = true)")
        await scan(pg, 'palace1 start and side panels', 'palace1_panels')
        await ev("document.querySelectorAll('details').forEach(d => d.open = false)")
        await pg.click('#tfur'); await scan(pg, 'palace1 furniture labels', 'palace1_labels'); await pg.click('#tfur')
        await pg.click('#lists'); await pg.wait_for_selector('#lsui:not([hidden])')
        for tab in tabs:
            await ev('k => __lists.tab(k)', tab); await scan(pg, f'palace1 lists {tab}', f'palace1_lists_{tab}')
        await pg.click('#lists')
        await pg.click('#wardrobe'); await pg.wait_for_function('window.__wardrobe && __wardrobe.isOpen()'); await scan(pg, 'palace1 wardrobe', 'palace1_wardrobe'); await pg.click('#wrClose')
        await pg.click('#electrical'); await pg.wait_for_function('window.__elec && __elec.on'); await scan(pg, 'palace1 electrical', 'palace1_electrical'); await ev("document.getElementById('electrical').click()")
        await ctx.close()

        # a client link opens in the language it carries, whatever the browser prefers
        ctx, pg = await page('en-US')
        await pg.goto(url + '?p=demo&lang=ka#s=' + TOKEN); await pg.wait_for_selector('#loader[hidden], #loader .gate', state='attached', timeout=240000)
        check('client link with lang=ka is Georgian', await pg.evaluate('document.documentElement.lang') == 'ka')
        await scan(pg, 'client link (refused here: no storage)', 'client_refused')
        await ctx.close()

        async def shared(route):
            await route.fulfill(json={'rev': 3, 'patch': None, 'base': None})
        ctx, pg = await page('en-US'); await ctx.route('**/api/plan**', shared)
        await pg.goto(url + '?p=demo&lang=ka#s=' + TOKEN); await ready(pg)
        check('client link: view only', await pg.evaluate("document.getElementById('move').hidden"))
        await scan(pg, 'client link', 'client')
        await pg.click('#lists'); await pg.wait_for_selector('#lsui:not([hidden])'); await scan(pg, 'client link lists', 'client_lists')
        await ctx.close()

        # the switch reloads the page: an edit the server has not taken yet stays
        ctx, pg = await page('en-US'); ev = pg.evaluate; puts.clear()
        await pg.goto(url + '?p=demo'); await ready(pg)
        check('an English browser gets English', await ev('document.documentElement.lang') == 'en')
        first = await ev("__editor.plan.items.find(i => i.type === 'bed').id")
        await ev("id => __editor.edit(() => { __editor.plan.items.find(i => i.id === id).price = 1234; }, { none: true })", first)
        await pg.wait_for_timeout(3500)
        check('the edit is not on the server yet', len(puts) >= 1)
        puts.clear(); mode['put'] = 'ok'
        async with pg.expect_navigation(): await ev("document.querySelector('[data-lang=ka]').click()")
        await ready(pg)
        check('after the switch: Georgian', await ev('document.documentElement.lang') == 'ka')
        check('after the switch: the unsaved edit is kept', await ev("id => __editor.plan.items.find(i => i.id === id).price", first) == 1234)
        await pg.wait_for_timeout(3500)
        check('after the switch: the edit is sent to the server', any('1234' in json.dumps(x) for x in puts), len(puts))
        async with pg.expect_navigation(): await ev("document.querySelector('[data-lang=en]').click()")
        await ready(pg)
        check('switching back: English, the edit is still there', await ev('document.documentElement.lang') == 'en' and await ev("id => __editor.plan.items.find(i => i.id === id).price", first) == 1234)
        check('the switch asked nothing', not dialogs, dialogs)
        await ctx.close()
        real = [e for e in errs if 'net::ERR_FAILED' not in e]
        check('no console errors', not real, real[:5])
        await b.close()
    print(f'{len(fails)} failed'); sys.exit(1 if fails else 0)

asyncio.run(main())
