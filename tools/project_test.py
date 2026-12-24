"""Smoke test of apartments by id (?p=). Usage: python3 tools/project_test.py <url> [screenshot-dir]  (exit 1 on failure)"""
import asyncio, sys, os, json
from playwright.async_api import async_playwright
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from launch import launch

async def main():
    fails = []; url = sys.argv[1]; shots = sys.argv[2] if len(sys.argv) > 2 else None
    if shots: os.makedirs(shots, exist_ok=True)
    def check(name, ok, extra=''):
        print(('ok   ' if ok else 'FAIL ') + name + (' — ' + str(extra) if extra != '' else ''), flush=True)
        if not ok: fails.append(name)
    async def ready(pg):
        await pg.wait_for_selector('#loader[hidden]', state='attached', timeout=240000); await pg.wait_for_function('window.__assetsReady !== false', timeout=240000)
    async with async_playwright() as p:
        b = await launch(p); errs = []; loaded = []; api = []
        ctx = await b.new_context(viewport={'width': 1400, 'height': 850}, accept_downloads=True); pg = await ctx.new_page(); ev = pg.evaluate
        async def plan_mock(route):
            api.append(route.request.url)
            await route.fulfill(json={'rev': 0, 'patch': None, 'base': None})
        await ctx.route('**/api/plan**', plan_mock)
        pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' and '404' not in m.text else None); pg.on('pageerror', lambda e: errs.append('PAGE: ' + str(e)))
        pg.on('request', lambda r: loaded.append(r.url.rsplit('/', 1)[-1]))
        await pg.goto(url + '?p=demo'); await ready(pg)
        check('demo: title and heading from the plan', await pg.title() == 'Demo flat' and await pg.inner_text('h1') == 'Demo flat', (await pg.title(), await pg.inner_text('h1')))
        check('demo: only its own plan is downloaded', any(n.startswith('demo-') for n in loaded) and not any(n.startswith('palace1-') for n in loaded), [n for n in loaded if n.endswith('.js')])
        opts = await ev("[...document.querySelectorAll('#view option')].map(o => o.textContent)")
        check('demo: camera list from the plan', opts == ['Overview', 'Living room', 'Kitchen', 'Bedroom', 'Bathroom'], opts)
        check('demo: no palace1 dimensions table', await ev("document.querySelectorAll('[data-palace1]').length") == 0)
        check('demo: plan is asked for by id', api and all(u.endswith('/api/plan?p=demo') for u in api), api)
        if shots: await pg.wait_for_timeout(1500); await pg.screenshot(path=f'{shots}/demo_overview.png')
        for v in ('living', 'kitchen', 'bedroom', 'bathroom'):
            await pg.select_option('#view', v); await pg.wait_for_timeout(1500)
            if shots: await pg.screenshot(path=f'{shots}/demo_{v}.png')
        await pg.select_option('#view', 'living'); await pg.click('#walk')
        await pg.wait_for_function("document.body.classList.contains('walking')", timeout=30000)
        pos = await ev('__walk.pos'); check('demo: Walk starts inside the flat', 0 < pos[0] < 8 and 0 < pos[1] < 5, pos)
        await pg.keyboard.down('KeyW'); await pg.wait_for_timeout(800); await pg.keyboard.up('KeyW')
        check('demo: Walk moves', await ev('__walk.pos') != pos)
        if shots: await pg.screenshot(path=f'{shots}/demo_walk.png')
        await pg.click('#walk')
        await pg.click('#lists'); await pg.wait_for_selector('#lsui:not([hidden])', timeout=30000)
        n = await ev("__lists.rows('furniture').length"); check('demo: Lists has furniture rows', n > 0, n)
        async with pg.expect_download() as d: await pg.click('#lsCsv')
        name = (await d.value).suggested_filename; check('demo: export name from the id', name == 'demo-furniture.csv', name)
        await ev("__lists.tab('plan2d')"); await pg.wait_for_selector('#lsPlan svg', timeout=30000)
        check('demo: 2D plan draws', await ev("document.querySelectorAll('#lsPlan svg line, #lsPlan svg path, #lsPlan svg polygon').length") > 10)
        if shots: await pg.screenshot(path=f'{shots}/demo_plan2d.png')
        await pg.keyboard.press('Escape'); await pg.click('#move')
        other = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'src/plan/palace1.json')))
        msgs = []; accept = {'v': False}
        async def dialog(dg): msgs.append(dg.message); await (dg.accept() if accept['v'] else dg.dismiss())
        pg.on('dialog', dialog)
        async def load_file(data):
            await pg.set_input_files('#importFile', files=[{'name': 'plan.json', 'mimeType': 'application/json', 'buffer': json.dumps(data).encode()}]); await pg.wait_for_timeout(1500)
        await load_file(other)
        check('import of another apartment asks, naming both', len(msgs) == 1 and 'Palace 1' in msgs[0] and 'Demo flat' in msgs[0] and 'Replace' in msgs[0], msgs)
        check('cancel changes nothing', await ev('__editor.plan.meta.name') == 'Demo flat' and not await ev('__editor.describe().length'))
        own = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'src/plan/demo.json'))); own['meta']['name'] = 'Demo flat, two rooms'
        accept['v'] = True; await load_file(own)
        check('accept replaces the contents', len(msgs) == 2 and await ev('__editor.plan.meta.name') == 'Demo flat, two rooms', msgs)
        await ev('__editor.undo()'); await pg.wait_for_timeout(1000)
        check('undo brings the open apartment back', await ev('__editor.plan.meta.name') == 'Demo flat')
        await ev("document.getElementById('addBtn').click()"); await pg.wait_for_timeout(500)
        keys = await ev('Object.keys(localStorage)')
        check('demo: edits are stored under its own keys', 'planner:demo:plan-patch-v1' in keys and 'palace1-plan-patch-v1' not in keys, keys)
        check('demo: no console errors', not errs, errs[:5])
        # no WebGL: a message instead of an endless loader
        for lang, word in (('en', 'cannot show 3D'), ('ka', '3D-ს ვერ აჩვენებს')):
            c = await b.new_context(); q = await c.new_page()
            await c.add_init_script("const g = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (t, ...a) { return t.startsWith('webgl') ? null : g.call(this, t, ...a) }")
            await q.goto(url + f'?p=demo&lang={lang}'); await q.wait_for_selector('#loader .gate', timeout=30000)
            check(f'no WebGL ({lang}): a clear message', word.lower() in (await q.text_content('#loader')).lower(), await q.inner_text('#loader'))
            await c.close()
        errs.clear()
        await pg.goto(url); await ready(pg)
        check('default page is palace1, untouched', await pg.title() == 'Palace 1 Apartment' and await ev("document.querySelectorAll('#view option').length") == 26, await pg.title())
        # saved edits under the names palace1 has always had: loaded, and written back there
        await pg.click('#move'); n0 = await ev('__editor.plan.items.length')
        await ev("document.getElementById('addBtn').click()"); await pg.wait_for_timeout(500)
        saved = await ev("localStorage.getItem('palace1-plan-patch-v1')")
        check('palace1: an edit is saved under palace1- keys', bool(saved) and await ev('__editor.plan.items.length') == n0 + 1, saved and saved[:80])
        await pg.reload(); await ready(pg)
        await pg.click('#move')
        check('palace1: the saved edit is loaded again', await ev('__editor.plan.items.length') == n0 + 1)
        await ev("document.getElementById('addBtn').click()"); await pg.wait_for_timeout(500)
        keys = await ev('Object.keys(localStorage)')
        check('palace1: written back to the same key, no planner:palace1 keys', await ev("localStorage.getItem('palace1-plan-patch-v1')") != saved and not [k for k in keys if k.startswith('planner:palace1')], keys)
        stored = {'v': None}; asked = []; answer = {'v': None}
        async def project_mock(route):
            r = route.request; asked.append((r.url, r.headers.get('x-chat-password')))
            if answer['v']: await route.fulfill(status=answer['v'][0], json=answer['v'][1]); return
            if r.headers.get('x-chat-password') != 'pw': await route.fulfill(status=401, json={'error': 'password required'}); return
            await route.fulfill(json={'rev': 1 if stored['v'] else 0, 'data': stored['v']})
        await ctx.route('**/api/project**', project_mock)
        stored['v'] = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'src/plan/demo.json'))); stored['v']['meta']['name'] = 'Private flat'
        errs.clear(); await ev("localStorage.clear()")
        await pg.goto(url + '?p=flat-7'); await pg.wait_for_selector('#loader form', timeout=30000)
        text = await pg.inner_text('#loader'); check('private: asks for the password', 'private' in text.lower(), text)
        if shots: await pg.screenshot(path=f'{shots}/private_password.png')
        await pg.fill('#loader input', 'no'); await pg.click('#loader button'); await pg.wait_for_function("document.getElementById('loader').textContent.includes('Wrong password')", timeout=30000)
        check('private: a wrong password says so', True)
        await pg.fill('#loader input', 'pw'); await pg.click('#loader button'); await ready(pg)
        check('private: opens with the password, under its own id', await pg.title() == 'Private flat' and asked[-1][0].endswith('/api/project?p=flat-7') and api[-1].endswith('/api/plan?p=flat-7'), (await pg.title(), asked[-1], api[-1]))
        stored['v'] = None; errs.clear()
        for name, ans, want in (('not found', None, 'there is no apartment "flat-7"'), ('no storage', (503, {'error': 'storage not configured'}), 'no storage'), ('switched off', (503, {'error': 'Private apartments are off until CHAT_PASSWORD is set'}), 'chat_password'), ('server error', (500, {'error': 'x'}), 'could not load')):
            answer['v'] = ans
            await pg.goto(url + '?p=flat-7'); await pg.wait_for_selector('#loader .gate', timeout=30000)
            text = await pg.inner_text('#loader'); check(f'private: {name} screen', want in text.lower(), text)
            if shots: await pg.screenshot(path=f'{shots}/private_{name.replace(" ", "_")}.png')
        answer['v'] = None; errs.clear()
        for bad in ('nope', '../x', 'constructor'):
            await pg.goto(url + '?p=' + bad); await pg.wait_for_selector('#loader a', timeout=30000)
            text = await pg.inner_text('#loader'); check(f'unknown id {bad}: message with a link', f'there is no apartment "{bad}"' in text.lower(), text)
        await pg.click('#loader a'); await ready(pg)
        check('the link opens the default apartment', await pg.title() == 'Palace 1 Apartment' and '?' not in pg.url, pg.url)
        check('no console errors on the default and unknown pages', not errs, errs[:5])
        # a file without meta.site, sun, sunTarget and north over palace1: the stored patch must still load
        shared = {'rev': 0, 'patch': None, 'base': None}
        async def store_mock(route):
            r = route.request
            if r.method == 'PUT': shared.update(rev=shared['rev'] + 1, patch=r.post_data_json['patch'])
            await route.fulfill(json=shared)
        demo = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'src/plan/demo.json')))
        async def imported(pg, name):
            got = await pg.evaluate('[__editor.plan.meta.name, typeof __editor.plan.meta.site?.lat, !!document.getElementById("holdnote")]')
            check(name, got == ['Demo flat', 'number', False], got)
        for device in ('first', 'clean'):
            c = await b.new_context(viewport={'width': 1400, 'height': 850}); q = await c.new_page(); await c.route('**/api/plan**', store_mock)
            q.on('pageerror', lambda e: errs.append('PAGE: ' + str(e)))
            await q.goto(url); await ready(q)
            if device == 'first':
                q.on('dialog', lambda d: asyncio.ensure_future(d.accept()))
                await q.click('#move'); await q.set_input_files('#importFile', files=[{'name': 'plan.json', 'mimeType': 'application/json', 'buffer': json.dumps(demo).encode()}])
                for _ in range(60):
                    if shared['patch']: break
                    await q.wait_for_timeout(250)
                check('import over palace1 is saved to the shared plan', bool(shared['patch']))
                await q.reload(); await ready(q)
            await imported(q, f'{device} device: the imported plan loads after a reload, no hold')
            if device == 'first':  # the patch an earlier version stored: those meta keys unset
                keys = ['site', 'sun', 'sunTarget', 'north']
                shared['patch']['metaUnset'] = shared['patch'].get('metaUnset', []) + keys
                for k in keys: shared['patch']['meta'].pop(k, None)
                shared['rev'] += 1
            await c.close()
        check('no page errors after the import', not errs, errs[:5])
        # an export from before meta.ka: the Georgian names stay, after a reload too
        shared.update(rev=0, patch=None)
        old = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'src/plan/palace1.json')))
        del old['meta']['ka']; old['meta']['cut'] = 1.3
        c = await b.new_context(viewport={'width': 1400, 'height': 850}); q = await c.new_page(); await c.route('**/api/plan**', store_mock)
        await q.goto(url); await ready(q); q.on('dialog', lambda d: asyncio.ensure_future(d.accept()))
        names = lambda: q.evaluate('[__editor.plan.meta.cut, Object.keys(__editor.plan.meta.ka?.rooms || {}).length]')
        await q.click('#move'); await q.set_input_files('#importFile', files=[{'name': 'plan.json', 'mimeType': 'application/json', 'buffer': json.dumps(old).encode()}])
        for _ in range(60):
            if shared['patch']: break
            await q.wait_for_timeout(250)
        got = await names(); check('old export: the Georgian names stay', got[0] == 1.3 and got[1] > 0, got)
        check('old export: no removal is synced', 'ka' not in (shared['patch'] or {}).get('metaUnset', []), (shared['patch'] or {}).get('metaUnset'))
        await q.reload(); await ready(q)
        got = await names(); check('old export: the names are there after a reload', got[0] == 1.3 and got[1] > 0, got)
        await c.close()
        await b.close()
    print(f'{len(fails)} failed'); sys.exit(1 if fails else 0)
asyncio.run(main())
