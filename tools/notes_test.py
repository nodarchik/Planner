"""Functional test of pinned notes with mocked /api/plan and /api/photo (no Blob store). Usage: python3 tools/notes_test.py <url> [screenshot-dir]  (exit 1 on failure)"""
import asyncio, sys, os, io, json, re, tempfile
from playwright.async_api import async_playwright
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from launch import launch
from PIL import Image
import numpy as np

def jpeg(w=3000, h=2000):
    a = (np.random.RandomState(1).rand(h // 8, w // 8, 3) * 255).astype('uint8')
    out = io.BytesIO(); Image.fromarray(a).resize((w, h)).save(out, 'JPEG', quality=92); return out.getvalue()

async def main():
    fails = []; shots = sys.argv[2] if len(sys.argv) > 2 else None
    if shots: os.makedirs(shots, exist_ok=True)
    def check(name, ok, extra=''):
        print(('ok   ' if ok else 'FAIL ') + name + (' — ' + str(extra) if extra != '' else ''), flush=True)
        if not ok: fails.append(name)
    store = {'rev': 0, 'patch': None, 'base': None}; photos = {}; puts = []; photo_mode = {'v': 'ok'}
    async def plan_mock(route):
        r = route.request
        if r.method == 'GET': await route.fulfill(json=store); return
        body = json.loads(r.post_data); store.update(rev=store['rev'] + 1, patch=body['patch'], base=body['base']); await route.fulfill(json=store)
    async def photo_mock(route):
        r = route.request
        if r.method == 'PUT':
            if photo_mode['v'] != 'ok': await route.fulfill(status=int(photo_mode['v']), json={'error': 'Unexpected storage error'}); return
            body = r.post_data_buffer; key = 'photos/%s/%016x.jpg' % (re.search(r'id=([^&]+)', r.url).group(1), len(photos) + 1)
            photos[key] = body; puts.append({'len': len(body), 'type': r.headers.get('content-type'), 'url': r.url}); await route.fulfill(json={'key': key}); return
        k = re.search(r'key=([^&]+)', r.url).group(1).replace('%2F', '/')
        await route.fulfill(body=photos.get(k, b''), content_type='image/jpeg', headers={'cache-control': 'private, max-age=31536000, immutable'})
    img = os.path.join(tempfile.mkdtemp(prefix='notes_test_'), 'site.jpg'); open(img, 'wb').write(jpeg()); big = os.path.getsize(img)
    async def ready(pg):
        await pg.wait_for_selector('#loader[hidden]', state='attached', timeout=240000); await pg.wait_for_function('window.__assetsReady !== false', timeout=240000)
    async with async_playwright() as p:
        b = await launch(p); errs = []
        async def page(w=1600, h=900, plan_route=plan_mock):
            ctx = await b.new_context(viewport={'width': w, 'height': h}, accept_downloads=True); pg = await ctx.new_page()
            pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' and not any(s in m.text for s in ('404', '503', 'Failed to load resource')) else None); pg.on('pageerror', lambda e: errs.append('PAGE: ' + str(e)))
            await pg.route('**/api/plan', plan_route); await pg.route('**/api/photo*', photo_mock)
            await pg.goto(sys.argv[1]); await ready(pg); return pg
        pg = await page(); ev = pg.evaluate
        pins = lambda: ev("__editor.plan.items.filter(i => i.type === 'pin')")
        check('Notes overlay button exists, off by default', await pg.get_attribute('#tnotes', 'aria-pressed') == 'false')
        await ev("document.getElementById('view').value='top'; document.getElementById('view').dispatchEvent(new Event('change'))"); await pg.wait_for_timeout(2500)
        await ev('__loadMode("lists")'); await pg.click('#lists'); await pg.wait_for_selector('#lsui:not([hidden])', timeout=30000)
        await ev("__lists.tab('notes')")
        check('Notes tab shows the empty text', 'No notes yet' in await pg.inner_text('#lsNotes'))
        # place: Esc cancels and keeps Lists open
        await pg.click('[data-act=add]'); check('Add note starts placing (hint, crosshair)', 'Click a point' in await pg.inner_text('#hint') and await ev("document.querySelector('canvas').style.cursor") == 'crosshair')
        await pg.keyboard.press('Escape')
        check('Esc cancels placing, Lists stays open, no pin', not await pins() and await ev('__lists.on') and await ev("document.querySelector('canvas').style.cursor") == '')
        pt = await ev("(() => { const c = __perf.camera, v = new c.position.constructor(1.5, 0, 1.5).project(c); return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight]; })()")
        check('bedroom 1 is left of the panel in the top view', pt[0] < await ev("document.getElementById('lsui').getBoundingClientRect().left"), pt)
        await pg.click('[data-act=add]'); await pg.mouse.click(*pt); await pg.wait_for_selector('.nt[data-id="pin-1"]')
        p1 = (await pins())[0]
        check('click placed pin-1 near the click point', p1['id'] == 'pin-1' and abs(p1['pos'][0] - 1.5) < 0.5 and abs(p1['pos'][1] - 1.5) < 0.5 and p1['h'] > 0, p1)
        row = (await ev("__lists.rows('notes')"))[0]
        check('the note is in the right room (bed1)', row['room'] == 'bed1' and 'Bedroom' in await pg.inner_text('.nt-room h3'), row['room'])
        check('placing ended and the overlay switched on', not await ev("document.querySelector('canvas').style.cursor") and await pg.get_attribute('#tnotes', 'aria-pressed') == 'true')
        badge = lambda: ev("(() => { const e = document.querySelector('.lbl.note[data-note=\"pin-1\"]'); return e ? [!e.hidden && e.offsetParent !== null, e.textContent, e.classList.contains('done')] : null; })()")
        await pg.wait_for_timeout(600); bd = await badge(); check('badge 1 is shown in the 3D view', bd and bd[0] and bd[1] == '1', bd)
        await pg.fill('.nt[data-id="pin-1"] textarea', 'Move the socket 10 cm left'); await pg.press('.nt[data-id="pin-1"] textarea', 'Escape')
        check('text edit is stored (Esc blurs, Lists stays)', (await pins())[0].get('text') == 'Move the socket 10 cm left' and await ev('__lists.on'))
        check('text is capped at 500 characters', await pg.get_attribute('.nt textarea', 'maxlength') == '500')
        await pg.check('.nt[data-id="pin-1"] [data-f=done]'); await pg.wait_for_timeout(500)
        bd = await badge(); check('done tick stored, card and badge change', (await pins())[0].get('done') is True and bd[2] and bd[1] == '✓', bd)
        await pg.click('[data-act=undo]'); await pg.wait_for_selector('.nt:not(.done)')
        check('undo reverts the tick', 'done' not in (await pins())[0])
        await pg.click('[data-act=redo]'); await pg.wait_for_selector('.nt.done')
        check('redo brings it back', (await pins())[0].get('done') is True)
        await pg.uncheck('.nt[data-id="pin-1"] [data-f=done]')
        # open-only filter
        await pg.check('.nt[data-id="pin-1"] [data-f=done]'); await pg.check('#ntOpen')
        check('Open only hides a done note', await ev("document.querySelectorAll('.nt').length") == 0); await pg.uncheck('#ntOpen')
        await pg.uncheck('.nt[data-id="pin-1"] [data-f=done]')
        # overlay toggle
        await pg.click('#tnotes'); await pg.wait_for_timeout(600); bd = await badge(); check('overlay off hides the badge', bd and not bd[0], bd)
        await pg.click('#tnotes'); await pg.wait_for_timeout(600); bd = await badge(); check('overlay on shows it again', bd and bd[0], bd)
        # photo
        check('photo button enabled with a store', not await pg.is_disabled('.nt [data-act=photo]'))
        await pg.set_input_files('.nt[data-id="pin-1"] input[type=file]', img); await pg.wait_for_selector('.nt-thumb img[src^="blob:"]', timeout=20000)
        ph = (await pins())[0].get('photos') or []
        check('one PUT, JPEG, id of the pin, body under the 1.5 MB cap', len(puts) == 1 and puts[0]['type'] == 'image/jpeg' and 'id=pin-1' in puts[0]['url'] and puts[0]['len'] < 1.5 * 1024 * 1024 and puts[0]['len'] < big, puts)
        check('pin has one photo entry {key,w,h} with the long side 1568', len(ph) == 1 and re.match(r'^photos/pin-1/[a-f0-9]{16}\.jpg$', ph[0]['key']) and max(ph[0]['w'], ph[0]['h']) == 1568, ph)
        check('thumbnail shows and the count reads 1 / 6', '1 / 6' in await pg.inner_text('.nt-photos'))
        if shots: await pg.screenshot(path=f'{shots}/notes_tab.png')
        await pg.click('.nt-thumb [data-act=view]'); await pg.wait_for_selector('#ntView:not([hidden])', timeout=5000)
        check('photo opens large', await ev("document.querySelector('#ntView img').naturalWidth") > 100)
        await pg.keyboard.press('Escape'); check('Esc closes the photo and Lists stays open', await ev("document.getElementById('ntView').hidden") and await ev('__lists.on'))
        await pg.click('.nt-thumb [data-act=view]'); await pg.wait_for_selector('#ntView:not([hidden])'); await pg.mouse.click(10, 10)
        check('click closes the photo', await ev("document.getElementById('ntView').hidden"))
        await pg.click('[data-act=rmphoto]'); await pg.wait_for_selector('.nt-thumb', state='detached')
        check('removing a photo drops the entry only (no DELETE)', not (await pins())[0].get('photos'))
        await pg.click('[data-act=undo]'); await pg.wait_for_selector('.nt-thumb')
        check('undo brings the photo back', len((await pins())[0].get('photos') or []) == 1)
        photo_mode['v'] = '500'; n = len((await pins())[0]['photos'])
        await pg.set_input_files('.nt[data-id="pin-1"] input[type=file]', img); await pg.wait_for_selector('#notephoto', timeout=20000)
        check('failed upload: toast with the reason, nothing added', 'Photo not added' in await pg.inner_text('#notephoto') and 'storage error' in await pg.inner_text('#notephoto') and len((await pins())[0]['photos']) == n)
        photo_mode['v'] = 'ok'
        # 6 photo cap
        await ev("__editor.edit(() => { const p = __editor.plan.items.find(i => i.id === 'pin-1'); while (p.photos.length < 6) p.photos.push({...p.photos[0]}); }, { none: true })"); await ev('__lists.tab("notes")')
        check('at 6 photos the button is disabled', await pg.is_disabled('.nt [data-act=photo]'))
        await ev("__editor.edit(() => { const p = __editor.plan.items.find(i => i.id === 'pin-1'); p.photos.length = 1; }, { none: true })"); await ev('__lists.tab("notes")')
        # second note, delete + undo, number stable
        pt2 = await ev("(() => { const c = __perf.camera, v = new c.position.constructor(1.5, 0, 0.5).project(c); return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight]; })()")
        await pg.click('[data-act=add]'); await pg.mouse.click(*pt2); await pg.wait_for_selector('.nt[data-id="pin-2"]')
        await pg.click('.nt[data-id="pin-1"] [data-act=del]'); await pg.wait_for_selector('.nt[data-id="pin-1"]', state='detached')
        check('delete removes pin-1; pin-2 keeps its number', [p['id'] for p in await pins()] == ['pin-2'] and await pg.inner_text('.nt[data-id="pin-2"] .nt-n') == '2')
        await pg.click('[data-act=undo]'); await pg.wait_for_selector('.nt[data-id="pin-1"]')
        check('undo brings pin-1 back with its photo', len(await pins()) == 2 and len((await pins())[0].get('photos') or []) == 1)
        # move
        await pg.click('.nt[data-id="pin-2"] [data-act=place]'); check('Place starts placing', 'Click a point' in await pg.inner_text('#hint'))
        pt3 = await ev("(() => { const c = __perf.camera, v = new c.position.constructor(2.5, 0, 1.0).project(c); return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight]; })()")
        await pg.mouse.click(*pt3); await pg.wait_for_timeout(300); q2 = [p for p in await pins() if p['id'] == 'pin-2'][0]
        check('Place moves the pin', abs(q2['pos'][0] - 2.5) < 0.5 and abs(q2['pos'][1] - 1.0) < 0.5, q2['pos'])
        # CSV
        async with pg.expect_download() as d: await pg.click('#lsCsv')
        dl = await d.value; txt = open(await dl.path(), encoding='utf-8', newline='').read()
        check('CSV: palace1-notes.csv with header and one line per note', dl.suggested_filename == 'palace1-notes.csv' and txt.startswith('\ufeffNumber,Room,Note,Done,Photos,X (m),Y (m)\r\n') and len(txt.strip().split('\r\n')) == 3, txt[:90])
        check('CSV equals the hook', txt == await ev("__lists.csv('notes')"))
        # hostile text is shown as text
        xss = '<img src=x onerror=window.__xss=1>'
        await ev("(t => { __editor.edit(() => { __editor.plan.items.find(i => i.id === 'pin-2').text = t }, { none: true }); __perf.state.rebuildNotes3d() })(%s)" % json.dumps(xss))
        await ev("__lists.tab('furniture')"); await ev("__lists.tab('notes')"); await pg.wait_for_timeout(500)
        check('hostile note text stays text (textarea, badge title, no <img>, no script run)', await ev('window.__xss') is None and await pg.input_value('.nt[data-id="pin-2"] textarea') == xss and await ev("document.querySelectorAll('#lsNotes img[src=x], .lbl.note img').length") == 0 and await ev("document.querySelector('.lbl.note[data-note=\"pin-2\"]').title") == xss)
        # badge click opens Notes
        await pg.keyboard.press('Escape'); check('Esc leaves Lists', not await ev('__lists.on'))
        await pg.wait_for_timeout(500); await pg.click('.lbl.note[data-note="pin-2"]'); await pg.wait_for_selector('#lsui:not([hidden])')
        check('badge click opens Lists on Notes with that note selected', await ev('__lists.on') and await pg.is_visible('.nt.picked[data-id="pin-2"]'))
        if shots: await pg.screenshot(path=f'{shots}/notes_3d.png')
        # 2D plan
        await ev("__lists.tab('plan2d')"); await pg.wait_for_selector('#lsPlan svg')
        check('2D plan: no NOTES layer by default', await ev("document.querySelector('#L-NOTES') === null"))
        await pg.check('#lsNotesOn'); await pg.wait_for_selector('#L-NOTES circle')
        check('2D plan: Notes toggle adds a circle and number per open note', await ev("document.querySelectorAll('#L-NOTES circle').length") == 2 and await ev("[...document.querySelectorAll('#L-NOTES text')].map(t => t.textContent).join()") == '1,2')
        if shots: await pg.screenshot(path=f'{shots}/plan2d_notes.png')
        async with pg.expect_download() as d: await pg.click('#lsDxf')
        dxf = open(await (await d.value).path(), encoding='utf-8').read(); check('DXF has the NOTES layer with CIRCLE entities', '\nNOTES\n' in dxf and dxf.count('CIRCLE') >= 2)
        # photo mode hides badges
        await ev("__lists.close()"); await pg.click('#photo'); await pg.wait_for_timeout(2500)
        bd = await badge(); check('no badge in Photo mode', bd is not None and not bd[0], bd)
        await pg.click('#photo'); await pg.wait_for_timeout(1500)
        # mode exclusion: Lists + placing, then Walk
        await ev("__lists.open()"); await ev("__lists.tab('notes')"); await pg.click('[data-act=add]'); await pg.click('#walk'); await pg.wait_for_timeout(500)
        check('Walk closes Lists and cancels placing', not await ev('__lists.on') and await ev('__walk.on') and await ev("document.querySelector('canvas').style.cursor") == '')
        await pg.keyboard.press('Escape')
        check('no console errors', not errs, errs[:3])
        # API unavailable: /api/plan 503 -> local-only, photo button disabled with the reason
        async def p503(route): await route.fulfill(status=503, json={'error': 'storage not configured'})
        lo = await page(plan_route=p503); lev = lo.evaluate
        await lev("__editor.edit(() => __editor.plan.items.push({ id: 'pin-1', type: 'pin', pos: [1.5, 1.5], h: 1.2, text: 'x' }), { none: true })")
        await lev('__loadMode("lists")'); await lo.click('#lists'); await lo.wait_for_selector('#lsui:not([hidden])'); await lev("__lists.tab('notes')")
        await lo.wait_for_function("document.getElementById('localbadge') && !document.getElementById('localbadge').hidden", timeout=15000); await lev("__lists.tab('notes')")
        check('no store: notes work, Add photo disabled with a reason', await lo.is_disabled('.nt [data-act=photo]') and 'Photos need the shared storage' in await lo.inner_text('.nt-photos') and not await lo.is_disabled('[data-act=add]'))
        # phone
        ph = await page(390, 844); pev = ph.evaluate
        await ph.click('#menuBtn'); await ph.click('#lists'); await ph.wait_for_selector('#lsui:not([hidden])', timeout=30000); await pev("__lists.tab('notes')"); await ph.click('[data-act=add]')
        lt = await pev("document.getElementById('lsui').getBoundingClientRect().top")
        px = await pev("(() => { const c = __perf.camera; for (const [x, z] of [[1.5, 1.5], [5.5, 1], [8.5, 2], [12, 2], [6, 5]]) { const v = new c.position.constructor(x, 0, z).project(c), p = [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight]; if (p[0] > 10 && p[0] < 380 && p[1] > 70 && p[1] < %s - 10) return p; } return null; })()" % lt)
        check('phone: a plan point is above the sheet', px is not None, (px, lt))
        await ph.mouse.click(*px); await ph.wait_for_selector('.nt[data-id="pin-1"]'); await ph.wait_for_timeout(600)
        box = await pev("(() => { const r = document.getElementById('lsui').getBoundingClientRect(); return [r.x, r.width, document.documentElement.scrollWidth]; })()")
        check('phone: note added, sheet fits the width', box[1] <= 390 and box[2] <= 390 and await ph.is_visible('.nt[data-id="pin-1"] textarea'), box)
        if shots: await ph.screenshot(path=f'{shots}/notes_phone.png')
        check('no console errors (all pages)', not errs, errs[:3])
        await b.close()
    print('FAILED: ' + ', '.join(fails) if fails else 'all passed'); sys.exit(1 if fails else 0)
asyncio.run(main())
