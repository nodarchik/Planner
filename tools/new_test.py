"""Test of the operator's "New apartment" form with a mocked /api/project. Usage: python3 tools/new_test.py <url> [screenshot-dir]  (exit 1 on failure)"""
import asyncio, json, sys, os
from playwright.async_api import async_playwright
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from launch import launch

async def main():
    fails = []; url = sys.argv[1]; shots = sys.argv[2] if len(sys.argv) > 2 else None
    if shots: os.makedirs(shots, exist_ok=True)
    def check(name, ok, extra=''):
        print(('ok   ' if ok else 'FAIL ') + name + (' — ' + str(extra) if extra != '' else ''), flush=True)
        if not ok: fails.append(name)
    async with async_playwright() as p:
        b = await launch(p); errs = []; store = {}; puts = []; mode = {'v': 'ok'}
        ctx = await b.new_context(viewport={'width': 1400, 'height': 900}, accept_downloads=True); pg = await ctx.new_page(); ev = pg.evaluate
        async def project(route):
            r = route.request; pid = r.url.split('p=')[1]
            if mode['v'] == 'nostore': await route.fulfill(status=503, json={'error': 'storage not configured'}); return
            if r.headers.get('x-chat-password') != 'pw': await route.fulfill(status=401, json={'error': 'password required'}); return
            if r.method == 'PUT':
                body = r.post_data_json; puts.append((pid, body))
                if pid in store: await route.fulfill(status=409, json={'rev': 1, 'data': store[pid]}); return
                store[pid] = body['data']; await route.fulfill(json={'rev': 1, 'data': body['data']}); return
            await route.fulfill(json={'rev': 1 if pid in store else 0, 'data': store.get(pid)})
        await ctx.route('**/api/plan**', lambda r: r.fulfill(json={'rev': 0, 'patch': None, 'base': None}))
        await ctx.route('**/api/project**', project)
        pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.on('dialog', lambda d: asyncio.ensure_future(d.accept('pw') if d.type == 'prompt' else d.accept()))
        async def ready():
            await pg.wait_for_selector('#loader[hidden]', state='attached', timeout=240000); await pg.wait_for_function('window.__assetsReady !== false', timeout=240000)
        await pg.goto(url + '?p=demo&lang=en'); await ready()
        await pg.click('#newBtn'); await pg.wait_for_selector('#newplan[open]')
        room = lambda i, k: f'#np-rooms .np-row >> nth={i} >> [name="{k}"]'
        op = lambda i, k: f'#np-openings .np-row >> nth={i} >> [name="{k}"]'
        msg = lambda box, i: ev(f"document.querySelectorAll('#{box} .np-row')[{i}].querySelector('.np-msg').textContent")
        general = "document.getElementById('np-general').textContent"
        await pg.fill('[name="name"]', 'Vake 12')
        check('the id is suggested from the name', await pg.input_value('[name="id"]') == 'vake-12')
        for k, v in (('room', 'Living room'), ('ka', 'მისაღები'), ('w', '4'), ('d', '3')): await pg.fill(room(0, k), v)
        check('preview drawn', await ev("!!document.querySelector('#np-preview svg polygon')"))
        await pg.click('#np-add-room'); await pg.fill(room(1, 'room'), 'Bedroom'); await pg.fill(room(1, 'w'), '3'); await pg.fill(room(1, 'd'), '3')
        await pg.select_option(room(1, 'place'), 'right:0')
        check('place: x and y filled one inner wall apart', (await pg.input_value(room(1, 'x')), await pg.input_value(room(1, 'y'))) == ('4.1', '0'))
        await pg.fill(room(1, 'x'), '3')
        check('overlap shown beside the second room', 'Overlaps Living room' in await msg('np-rooms', 1), await msg('np-rooms', 1))
        check('wrong rooms still previewed as boxes', await ev("document.querySelectorAll('#np-preview svg polygon').length") == 2)
        await pg.click('#np-create'); check('nothing is sent while there are errors', not puts)
        await pg.fill(room(1, 'x'), '4.1')
        check('the first opening is the entrance on the south side', (await pg.input_value(op(0, 'type')), await pg.input_value(op(0, 'to'))) == ('door', 'S'))
        await pg.click('#np-add-opening'); await pg.select_option(op(1, 'room'), '1'); await pg.select_option(op(1, 'to'), '0')
        await pg.click('#np-add-opening'); await pg.select_option(op(2, 'type'), 'window'); await pg.select_option(op(2, 'to'), 'N'); await pg.fill(op(2, 'w'), '5')
        check('a window that does not fit is said beside its row', 'Does not fit' in await msg('np-openings', 2), await msg('np-openings', 2))
        await pg.fill(op(2, 'w'), '1.5')
        check('no messages left', await ev("[...document.querySelectorAll('#newplan .np-msg')].map(p => p.textContent).join('')") == '')
        await pg.click('#np-add-room'); await pg.fill(room(2, 'room'), 'Store'); await pg.fill(room(2, 'w'), '1'); await pg.fill(room(2, 'd'), '1'); await pg.select_option(room(2, 'place'), 'below:0')
        check('a room with no door is a warning', 'No door or arch' in await msg('np-rooms', 2), await msg('np-rooms', 2))
        await pg.click('#np-rooms .np-row >> nth=2 >> .np-del')
        check('removing a room keeps the other rows pointing at their rooms', len(await pg.query_selector_all('#np-rooms .np-row')) == 2 and (await pg.input_value(op(1, 'room')), await pg.input_value(op(1, 'to'))) == ('1', '0'))
        await pg.click('#np-add-room'); await pg.fill(room(2, 'room'), 'Store'); await pg.fill(room(2, 'w'), '1'); await pg.fill(room(2, 'd'), '1'); await pg.select_option(room(2, 'place'), 'below:0')
        n = len(await pg.query_selector_all('#np-openings .np-row'))
        await pg.click('#np-add-opening'); await pg.select_option(op(n, 'room'), '2'); await pg.select_option(op(n, 'to'), '0')
        await pg.click('#np-rooms .np-row >> nth=2 >> .np-del')
        check('a removed room takes its door with it', len(await pg.query_selector_all('#np-openings .np-row')) == n)
        if shots: await pg.screenshot(path=f'{shots}/form.png')
        await pg.fill('[name="id"]', 'demo'); await pg.click('#np-create')
        check('a built-in id is refused', 'built-in' in await ev(general) and not puts)
        store['taken'] = {}
        await pg.fill('[name="id"]', 'taken'); await pg.click('#np-create'); await pg.wait_for_timeout(800)
        check('an id that exists is refused', 'already an apartment' in await ev(general) and store['taken'] == {}, await ev(general))
        check('a new apartment is written with rev 0', puts[-1][1]['rev'] == 0)
        mode['v'] = 'nostore'; await pg.fill('[name="id"]', 'vake-12'); await pg.click('#np-create'); await pg.wait_for_selector('#np-download')
        check('no storage: says so and offers the file', 'no shared storage' in await ev(general), await ev(general))
        async with pg.expect_download() as dl: await pg.click('#np-download')
        d = await dl.value; saved = json.load(open(await d.path()))
        check('the file is the plan', d.suggested_filename == 'vake-12.json' and [r['name'] for r in saved['rooms']] == ['Living room', 'Bedroom'] and saved['meta']['name'] == 'Vake 12')
        mode['v'] = 'ok'
        n = len(puts)
        async with pg.expect_navigation(): await ev("const b = document.getElementById('np-create'); b.click(); b.click()")
        await ready()
        check('a double click on Create sends one PUT', len(puts) == n + 1, len(puts) - n)
        check('created and opened', pg.url.endswith('?p=vake-12') and await pg.title() == 'Vake 12', [pg.url, await pg.title()])
        check('the stored plan is the one shown', await ev('__editor.plan.rooms.length') == 2 and store['vake-12']['meta']['name'] == 'Vake 12')
        await ev("document.querySelector('#view').value = 'top'; document.querySelector('#view').dispatchEvent(new Event('change'))"); await pg.wait_for_timeout(2500)
        if shots: await pg.screenshot(path=f'{shots}/form_result.png')
        await pg.click('#lists'); await pg.wait_for_selector('#lsui:not([hidden])', timeout=30000)
        await pg.click('#lists'); await pg.click('#newBtn'); await pg.wait_for_selector('#newplan[open]')
        await pg.keyboard.press('Escape'); check('Esc closes the form', not await pg.query_selector('#newplan[open]'))
        await pg.set_viewport_size({'width': 375, 'height': 812}); await pg.click('#menuBtn'); await pg.click('#newBtn'); await pg.wait_for_selector('#newplan[open]')
        box = await ev("[...document.querySelectorAll('#newplan input, #newplan select, #newplan button')].filter(n => n.offsetParent).map(n => { const r = n.getBoundingClientRect(); return [r.left, r.right]; })")
        check('phone: the form fits the width', box and all(l >= 0 and r <= 375 for l, r in box), [x for x in box if x[0] < 0 or x[1] > 375][:5])
        if shots: await pg.screenshot(path=f'{shots}/form_phone.png')
        await pg.set_viewport_size({'width': 1400, 'height': 900})
        broken = await ctx.new_page(); await broken.route('**/*plan-schema*', lambda r: r.abort())
        await broken.goto(url + '?p=demo&lang=en'); await broken.wait_for_selector('#loader[hidden]', state='attached', timeout=240000)
        await broken.click('#newBtn'); await broken.wait_for_selector('#newplan[open]'); n = len(puts)
        for k, v in (('room', 'Room'), ('w', '3'), ('d', '3')): await broken.fill(room(0, k), v)
        await broken.fill('[name="name"]', 'Broken'); await broken.click('#np-create'); await broken.wait_for_timeout(1500)
        said = await broken.evaluate(general)
        check('a check that cannot run is said as that, and nothing is sent', 'could not run' in said and len(puts) == n, said)
        await broken.close()
        await pg.goto(url + '?p=demo&lang=ka#s=' + 'x' * 43); await pg.wait_for_selector('#loader[hidden], #loader .gate', state='attached', timeout=240000)
        check('client link: no New apartment button', await ev("document.getElementById('newBtn').parentElement.hidden || !!document.querySelector('.gate')"))
        check('no page errors', not errs, errs[:5])
        await b.close()
    print(f'{len(fails)} failed'); sys.exit(1 if fails else 0)
asyncio.run(main())
