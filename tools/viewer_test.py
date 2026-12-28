"""Test of the client link (view only) with mocked /api/plan, /api/project and /api/photo. Usage: python3 tools/viewer_test.py <url> [screenshot-dir]  (exit 1 on failure)"""
import asyncio, sys, os, json
from playwright.async_api import async_playwright
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from launch import launch

TOKEN = 'tok_abcdefghijklmnopqrstuvwxyz0123456789ABCD'
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'src/plan/')
KEY = 'pin-1/0123456789abcdef.jpg'

async def main():
    fails = []; url = sys.argv[1]; shots = sys.argv[2] if len(sys.argv) > 2 else None
    if shots: os.makedirs(shots, exist_ok=True)
    def check(name, ok, extra=''):
        print(('ok   ' if ok else 'FAIL ') + name + (' — ' + str(extra) if extra != '' else ''), flush=True)
        if not ok: fails.append(name)
    pin = {'id': 'pin-1', 'type': 'pin', 'pos': [10.3, 2.6], 'h': 1.2, 'text': 'Check this wall', 'photos': [{'key': 'photos/' + KEY, 'w': 4, 'h': 4}]}
    shared = {'items': {'set': {'wardrobe-b2': {'to': 4.2}}, 'unset': {}, 'add': [pin], 'remove': []}}
    device = {'items': {'set': {'wardrobe-b2': {'to': 4.9}}, 'unset': {}, 'add': [], 'remove': []}}
    async with async_playwright() as p:
        b = await launch(p); errs = []; calls = []; mode = {'v': 'ok'}; private = json.load(open(ROOT + 'demo.json')); private['meta']['name'] = 'Client flat'
        ctx = await b.new_context(viewport={'width': 1400, 'height': 850}, accept_downloads=True); pg = await ctx.new_page(); ev = pg.evaluate
        async def api(route):
            r = route.request; calls.append((r.method, r.url, dict(r.headers)))
            if mode['v'] == 'nostore': await route.fulfill(status=503, json={'error': 'storage not configured'}); return
            if mode['v'] != 'ok' or r.headers.get('x-share-token') != TOKEN: await route.fulfill(status=401, json={'error': 'password required'}); return
            if '/api/project' in r.url: await route.fulfill(json={'rev': 1, 'data': private}); return
            if '/api/photo' in r.url: await route.fulfill(content_type='image/jpeg', body=b'\xff\xd8\xff\xd9'); return
            await route.fulfill(json={'rev': 3, 'patch': None if 'p=flat-7' in r.url else shared, 'base': None})
        await ctx.route('**/api/**', api)
        pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' and 'Failed to load resource' not in m.text else None); pg.on('pageerror', lambda e: errs.append('PAGE: ' + str(e)))
        dialogs = []; pg.on('dialog', lambda d: (dialogs.append(d.message), asyncio.ensure_future(d.dismiss())))
        loaded = []; pg.on('request', lambda r: loaded.append(r.url))
        async def ready():
            await pg.wait_for_selector('#loader[hidden]', state='attached', timeout=240000); await pg.wait_for_function('window.__assetsReady !== false', timeout=240000)
        # the operator's device: saved edits, an old legacy key and the password
        await ctx.add_init_script("""if (!sessionStorage.getItem('s')) { sessionStorage.setItem('s', '1'); localStorage.setItem('palace1-plan-patch-v1', %s); localStorage.setItem('palace1-plan-unsent', '1'); localStorage.setItem('palace1-plan-rev', '2'); localStorage.setItem('palace1-chat-password', 'secret'); localStorage.setItem('palace1-layout', 'x'); }""" % json.dumps(json.dumps(device)))
        await pg.goto(url + '#s=' + TOKEN); await ready()
        dump = "JSON.stringify(Object.entries(localStorage).sort())"
        before = await ev(dump)
        item = lambda i, k: f"__editor.plan.items.find(i => i.id === '{i}').{k}"
        wd = item('wardrobe-b2', 'to')
        check('client link: shows the shared edits, not this device\'s', await ev(wd) == 4.2, await ev(wd))
        gone = await ev("['move', 'electrical', 'wardrobe', 'chatBtn'].filter(id => { const b = document.getElementById(id); return !b.hidden || b.offsetParent; })")
        check('client link: Edit plan, Electrical, Wardrobe and Assistant are not shown', gone == [], gone)
        check('client link: Walk, Photo, Cut and Lists are shown', await ev("['walk', 'photo', 'wcut', 'lists'].every(id => document.getElementById(id).offsetParent)"))
        if shots: await pg.screenshot(path=f'{shots}/viewer.png')
        await ev("window.__printed = []; addEventListener('beforeprint', () => __printed.push(location.href)); addEventListener('afterprint', () => __printed.push(location.href))")
        await pg.pdf()
        printed = await ev('__printed')
        check('client link: the address has no token while printing, and gets it back', len(printed) >= 2 and TOKEN not in printed[0] and TOKEN in pg.url and await ev('location.hash') == '#s=' + TOKEN, (printed, pg.url))
        await pg.reload(); await ready()
        check('client link: a reload after printing still opens it', await ev(wd) == 4.2 and await ev("document.getElementById('move').hidden"))
        await ev("['move', 'electrical', 'wardrobe', 'chatBtn'].forEach(id => document.getElementById(id).click())"); await pg.wait_for_timeout(800)
        refused = await ev("Promise.all(['chat', 'wardrobe', 'elec'].map(k => __loadMode(k).then(() => k, () => 'no')))")
        check('client link: clicks and lazy loading of the editing modes do nothing', refused == ['no'] * 3 and await ev("!window.__wardrobe && !window.__elec && document.getElementById('editbar').hidden && document.getElementById('chatpanel').hidden"), refused)
        check('client link: no chat, wardrobe or electrical code downloaded', not [u for u in loaded if any(u.rsplit('/', 1)[-1].startswith(n) for n in ('chat-', 'wardrobe-', 'electrical-'))])
        # writes through every door the page has
        await ev("__editor.edit(() => { __editor.plan.items.find(i => i.id === 'wardrobe-b2').to = 5.1; })")
        await ev("__editor.undo(); document.getElementById('resetPlan').click(); document.getElementById('saveSlot').click(); document.getElementById('addBtn').click()")
        await pg.set_input_files('#importFile', files=[{'name': 'x.json', 'mimeType': 'application/json', 'buffer': open(ROOT + 'palace1.json', 'rb').read()}])
        for k in ('Delete', 'Control+z', 'Control+Shift+z', 'r', 'ArrowLeft'): await pg.keyboard.press(k)
        await pg.wait_for_timeout(3000)
        check('client link: edit, undo, reset, add, import and shortcuts change nothing', await ev(wd) == 4.2 and await ev("__editor.plan.items.filter(i => i.type === 'pin').length") == 1, await ev(wd))
        await pg.select_option('#view', 'living'); await pg.click('#wcut'); await pg.click('#wfull'); await pg.click('#mnight'); await pg.click('#mday'); await pg.click('#tdim'); await pg.click('#tfur')
        await pg.click('#walk'); await pg.wait_for_function("document.body.classList.contains('walking')", timeout=30000)
        pos = await ev('__walk.pos'); await pg.keyboard.down('KeyW'); await pg.wait_for_timeout(800); await pg.keyboard.up('KeyW')
        check('client link: walk works', await ev('__walk.pos') != pos)
        await pg.click('#walk')
        await pg.click('#photo'); await pg.wait_for_selector('#photobar:not([hidden])', timeout=30000); check('client link: Photo starts', True); await pg.click('#photoClose')
        await pg.click('#lists'); await pg.wait_for_selector('#lsui:not([hidden])', timeout=30000)
        async with pg.expect_download() as d: await pg.click('#lsCsv')
        check('client link: furniture list downloads', (await d.value).suggested_filename == 'palace1-furniture.csv')
        await ev("__lists.tab('budget')")
        check('client link: budget fields are read only', await ev("[...document.querySelectorAll('#lsTable input')].length > 0 && [...document.querySelectorAll('#lsTable input')].every(i => i.disabled)"))
        await ev("(() => { const i = document.querySelector('#lsTable input[data-f=price]'); i.disabled = false; i.value = '5'; i.dispatchEvent(new Event('change', { bubbles: true })); })()")
        await ev("__lists.tab('surfaces')"); check('client link: waste field is read only', await ev("document.getElementById('lsWaste').disabled"))
        await ev("(() => { const i = document.getElementById('lsWaste'); i.disabled = false; i.value = '30'; i.dispatchEvent(new Event('change', { bubbles: true })); })()")
        await ev("__lists.tab('notes')"); await pg.wait_for_selector('#lsNotes .nt', timeout=30000); await pg.wait_for_timeout(800)
        acts = await ev("[...document.querySelectorAll('#lsNotes button, #lsNotes input[type=file]')].map(b => b.dataset.act || b.type)")
        check('client link: notes are read only, the photo opens', acts == ['view'] and await ev("document.querySelector('#lsNotes textarea').readOnly && document.querySelector('#lsNotes [data-f=done]').disabled"), acts)
        if shots: await pg.screenshot(path=f'{shots}/viewer_notes.png')
        await ev("__lists.tab('plan2d')"); await pg.wait_for_selector('#lsPlan svg', timeout=30000)
        async with pg.expect_download() as d: await pg.click('#lsDxf')
        check('client link: 2D plan draws and downloads', (await d.value).suggested_filename == 'palace1-plan.dxf')
        check('client link: no price or waste was stored', await ev("!__editor.plan.items.some(i => i.price === 5) && __editor.plan.meta.surfaces?.waste !== 30"))
        await pg.keyboard.press('Escape'); await pg.wait_for_timeout(3000)
        await ev("document.dispatchEvent(new Event('visibilitychange')); dispatchEvent(new Event('pagehide')); dispatchEvent(new Event('online'))"); await pg.wait_for_timeout(1000)
        check('client link: only GETs reach the server', all(m == 'GET' for m, _, _ in calls), [(m, u) for m, u, _ in calls if m != 'GET'])
        check('client link: the token goes only in its header, never with the password', calls and all(h.get('x-share-token') == TOKEN and 'x-chat-password' not in h and TOKEN not in u for _, u, h in calls) and any('/api/photo' in u for _, u, _ in calls), [u for _, u, _ in calls])
        check('client link: the token is in no request URL', not [u for u in loaded if TOKEN in u.split('#')[0]])
        check('client link: this device\'s storage is exactly as before', await ev(dump) == before, await ev(dump))
        check('client link: no prompts, no console errors', not dialogs and not errs, (dialogs, errs[:5]))
        await pg.set_viewport_size({'width': 375, 'height': 812}); await pg.wait_for_timeout(500); await pg.click('#menuBtn'); await pg.wait_for_timeout(500)
        check('client link, phone menu: no editing modes', await ev("['move', 'electrical', 'wardrobe', 'chatBtn'].every(id => !document.getElementById(id).offsetParent) && !!document.getElementById('lists').offsetParent"))
        if shots: await pg.screenshot(path=f'{shots}/viewer_phone.png')
        await pg.set_viewport_size({'width': 1400, 'height': 850})
        # a private apartment through its link
        calls.clear(); await pg.goto(url + '?p=flat-7#s=' + TOKEN); await ready()
        check('private apartment opens by its link', await pg.title() == 'Client flat' and any('/api/project?p=flat-7' in u for _, u, _ in calls) and await ev("document.getElementById('move').hidden"), [u for _, u, _ in calls])
        # revoked, broken and unverifiable links
        for name, m, link, want in (('revoked', 'revoked', '#s=' + TOKEN, 'link is not valid any more'), ('revoked private', 'revoked', '?p=flat-7#s=' + TOKEN, 'link is not valid any more'), ('broken', 'ok', '#s=%F0%9F%98%80', 'link is not valid any more'), ('empty', 'ok', '#s=', 'link is not valid any more'), ('no storage', 'nostore', '#s=' + TOKEN, 'no storage')):
            mode['v'] = m; calls.clear(); loaded.clear()
            await pg.goto('about:blank'); await pg.goto(url + link); await pg.wait_for_selector('#loader .gate', timeout=30000)
            text = await pg.inner_text('#loader')
            check(f'{name} link: a clear message, no app, no password sent', want in text.lower() and TOKEN not in text and not await pg.query_selector('#loader form') and await pg.evaluate('!window.__editor') and all('x-chat-password' not in h for _, _, h in calls), text)
            if shots and name == 'revoked': await pg.screenshot(path=f'{shots}/viewer_revoked.png')
        # a link pasted into a tab that already shows the app (only the fragment changes)
        mode['v'] = 'ok'; await pg.goto('about:blank'); await pg.goto(url + '#s=' + TOKEN); await ready()
        mode['v'] = 'revoked'; await ev("location.hash = 's=other'"); await pg.wait_for_selector('#loader .gate', timeout=60000)
        check('a changed fragment reloads with the new link', 'not valid' in (await pg.inner_text('#loader')).lower())
        await b.close()
    print(f'{len(fails)} failed'); sys.exit(1 if fails else 0)
asyncio.run(main())
