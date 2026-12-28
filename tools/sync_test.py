"""Test of the shared plan storage with a mocked /api/plan (in-memory {rev, patch, base}; no Blob store). Usage: python3 tools/sync_test.py <url>  (exit 1 on failure)"""
import asyncio, sys, os, json
from playwright.async_api import async_playwright
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from launch import launch
PK = 'palace1-plan-patch-v1'
PUBW = next(i for i in json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'src/plan/palace1.json')))['items'] if i['id'] == 'wardrobe-b2')['to']
async def until(cond, limit=15):   # poll instead of a fixed sleep: loaded machines make the debounce + rebuild slow
    for _ in range(int(limit / .2)):
        r = cond(); r = await r if asyncio.iscoroutine(r) else r
        if r: return True
        await asyncio.sleep(.2)
    return False
# saved edits that cannot be loaded or built are never erased or overwritten
async def hold_cases(b, page, check, until, store, puts, getfail, mock, setw, wd, focus, putmode, late):
    mk = lambda items=None, rooms=None: {**({"items": {"set": items, "unset": {}, "add": [], "remove": []}} if items else {}), **({"rooms": {"set": rooms, "unset": {}, "add": [], "remove": []}} if rooms else {})}
    good = mk(items={"wardrobe-b2": {"to": 4.2}}); bad = mk(items={"wardrobe-b2": {"to": 4.3}}, rooms={"bed1": {"poly": 5}})
    keys = "JSON.stringify(Object.keys(localStorage).filter(k => k.startsWith('palace1-plan') && !k.endsWith('variants-v1')).sort().map(k => [k, localStorage.getItem(k)]))"
    held = "!!document.getElementById('holdnote')"; raw = f"localStorage.getItem('{PK}')"
    hide = "(() => { Object.defineProperty(document, 'hidden', { get: () => true, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); delete document.hidden; })()"
    async def events(pg):
        await pg.evaluate(hide); await pg.evaluate(focus)
        for e in ('pagehide', 'online'): await pg.evaluate(f"dispatchEvent(new Event('{e}'))")
    async def click(pg, label): await pg.click(f"#holdnote button:text-is('{label}')")
    async def reload(pg): await pg.wait_for_selector('#loader[hidden]', state='attached', timeout=240000)
    async def seeded(entries, q=''):   # seeds once per browser context, so a reload keeps what the app wrote
        js = "if (!sessionStorage.getItem('seeded')) { sessionStorage.setItem('seeded', '1'); for (const [k, v] of Object.entries(%s)) localStorage.setItem(k, v); }" % json.dumps(entries)
        return await page(init=js, q=q)

    store.update(rev=600, patch=bad, base=None); puts.clear()
    a = await seeded({PK: json.dumps(bad), 'palace1-plan-base-v1': json.dumps({"items": {"wardrobe-b2": {"to": 1}}}), 'palace1-plan-rev': '600', 'palace1-plan-synced': json.dumps(bad)})
    before = await a.evaluate(keys)
    await a.wait_for_timeout(4500)
    check('unbuildable edits: no PUT well past the debounce', not puts and store['patch'] == bad, puts[:1])
    check('unbuildable edits: published plan shown with a lasting message', await a.evaluate(wd) == PUBW and await a.evaluate(held) and 'could not be loaded' in await a.evaluate("document.getElementById('holdnote').textContent"))
    await a.click('#holdnote p'); await a.keyboard.press('Escape')
    check('the message cannot be clicked away', await a.evaluate(held))
    await a.evaluate(setw(4.9)); await events(a); await a.wait_for_timeout(3500)
    check('edit on screen + hide / focus / pagehide / online: still no PUT', not puts and store['rev'] == 600 and await a.evaluate(wd) == 4.9, puts[:1])
    await a.evaluate("__editor.undo()"); await a.wait_for_timeout(2500)
    check('stored edits, base, rev and ancestor are untouched', await a.evaluate(keys) == before and not puts, await a.evaluate(keys))
    store.update(rev=601, patch=good); await a.evaluate(focus); await a.wait_for_timeout(1500)
    check('a newer server copy is not adopted over the held state', await a.evaluate(wd) == PUBW and await a.evaluate(keys) == before)
    async with a.expect_download() as dl: await click(a, 'Download saved edits')
    d = await dl.value
    check('Download saved edits gives the stored patch by name', json.load(open(await d.path())) == {'current': bad} and d.suggested_filename.endswith('.json'), d.suggested_filename)
    await a.set_viewport_size({'width': 375, 'height': 812}); await a.wait_for_timeout(500)
    box = await a.evaluate("[...document.querySelectorAll('#holdnote, #holdnote button')].map(n => { const r = n.getBoundingClientRect(); return [r.left, r.right, r.height]; }).filter(r => r[1])")
    check('phone width: message and its buttons fit the screen', len(box) == 5 and all(l >= 0 and r <= 375 for l, r, h in box) and all(h >= 44 for l, r, h in box[1:]), box)
    if os.environ.get('HOLD_SHOT'): await a.screenshot(path=os.environ['HOLD_SHOT'])
    await click(a, 'Try again'); await a.wait_for_timeout(500); await reload(a); await until(lambda: a.evaluate(wd + ' === 4.2'))
    check('reload with a good patch loads the edits', await a.evaluate(wd) == 4.2 and not await a.evaluate(held) and not puts)
    await a.context.close()

    for label in ('Start over', 'resetPlan'):   # a stale rev with unsent edits: Start over must still replace the server copy
        store.update(rev=605, patch=bad, base=None); puts.clear()
        s = await seeded({PK: json.dumps(bad), 'palace1-plan-unsent': '1', 'palace1-plan-rev': '600'})
        before = await s.evaluate(keys); seen = []; ans = {'ok': False}
        s.on('dialog', lambda d: (seen.append(d.message), asyncio.ensure_future(d.accept() if ans['ok'] else d.dismiss())))
        press = (lambda: click(s, label)) if label == 'Start over' else (lambda: s.evaluate("document.getElementById('resetPlan').click()"))
        await press(); await s.wait_for_timeout(3000)
        check(f'{label}, cancelled: nothing sent, nothing changed', len(seen) == 1 and 'all devices' in seen[0] and not puts and await s.evaluate(keys) == before and await s.evaluate(held), seen)
        ans['ok'] = True; await press(); await until(lambda: len(puts) >= 1 and store['patch'] is None)
        check(f'{label}, confirmed: null saved, held copy kept, hold mode left', store['patch'] is None and puts[-1]['patch'] is None and await s.evaluate(f"localStorage.getItem('{PK}-held')") == json.dumps(bad) and await s.evaluate(raw) is None and not await s.evaluate(held), puts)
        await s.evaluate(setw(4.4)); await until(lambda: '4.4' in json.dumps(store['patch']))
        check(f'{label}: later edits save again', '4.4' in json.dumps(store['patch']))
        await s.context.close()

    prod = mk(items={"wardrobe-b2": {"to": 4.25}, "product": {"product": 634}})
    store.update(rev=620, patch=prod, base=None); puts.clear()
    ctx = await b.new_context(viewport={'width': 1200, 'height': 720}); pg = await ctx.new_page(); await pg.route('**/api/plan', mock)
    await pg.route('**/comforter-*.js', lambda r: r.abort()); await pg.goto(sys.argv[1]); await reload(pg)
    before = await pg.evaluate(keys); await pg.evaluate(setw(4.9)); await events(pg); await pg.wait_for_timeout(3500)
    check('products chunk fails: held, no PUT, stored edits untouched', await pg.evaluate(held) and not puts and await pg.evaluate(keys) == before and json.loads(await pg.evaluate(raw)) == prod, puts[:1])
    await pg.unroute('**/comforter-*.js'); await click(pg, 'Try again'); await pg.wait_for_timeout(500); await reload(pg); await until(lambda: pg.evaluate(wd + ' === 4.25'))
    check('products chunk back: reload loads the edits', await pg.evaluate(wd) == 4.25 and not await pg.evaluate(held) and not puts)
    await ctx.close()

    # a server copy that cannot be applied while the page is open: the old screen must never be saved over it
    for label, q in (('focus pull', ''), ('retried pull', '?syncretry=1000')):
        store.update(rev=630, patch=good, base=None); puts.clear()
        if label == 'focus pull': p = await page()
        else:
            store.update(patch=bad); getfail['v'] = True
            p = await seeded({PK: json.dumps(good), 'palace1-plan-rev': '629', 'palace1-plan-synced': json.dumps(good)}, q=q)
        store.update(rev=631, patch=bad)
        if label == 'focus pull': await p.evaluate(focus)
        else: getfail['v'] = False
        await p.wait_for_timeout(2500)
        await p.evaluate(setw(4.45)); await p.wait_for_timeout(4000)
        await p.evaluate(setw(4.35)); await p.wait_for_timeout(4000)
        check(f'{label} that cannot be applied: later edits do not overwrite the server copy', store['patch'] == bad and store['rev'] == 631, (store['rev'], len(puts)))
        await p.reload(); await reload(p); await p.wait_for_timeout(5000)
        check(f'{label}: nor after a reload', store['patch'] == bad and store['rev'] == 631, (store['rev'], len(puts)))
        await p.context.close()

    store.update(rev=640, patch=good, base=None); puts.clear()
    c = await seeded({PK: '{broken', 'palace1-plan-unsent': '1', 'palace1-plan-rev': '640'})
    await events(c); await c.wait_for_timeout(3500)
    check('corrupt unsent edits: held, never pushed as a reset', await c.evaluate(held) and not puts and store['patch'] == good and await c.evaluate(raw) == '{broken', puts[:1])
    await c.context.close()
    store.update(rev=650, patch=good, base=None); puts.clear()
    u = await seeded({'palace1-plan-unsent': '1', 'palace1-plan-rev': '650'}); await until(lambda: len(puts) >= 1)
    check('an unsent reset (no patch) is still pushed', len(puts) == 1 and store['patch'] is None and not await u.evaluate(held), puts)
    await u.context.close()

    # Start over never costs the device's own edits, which the startup pull moved to -backup
    mine = mk(items={"wardrobe-b2": {"to": 4.7}})
    every = "Object.keys(localStorage).filter(k => k.startsWith('palace1-plan')).map(k => localStorage.getItem(k)).join()"
    store.update(rev=660, patch=bad, base=None); puts.clear()
    s = await seeded({PK: json.dumps(mine), 'palace1-plan-rev': '659'})
    s.on('dialog', lambda d: asyncio.ensure_future(d.accept()))
    async with s.expect_download() as dl: await click(s, 'Download saved edits')
    got = open(await (await dl.value).path()).read()
    check('download holds both the server copy and this device\'s edits', '4.7' in got and '4.3' in got, got[:200])
    store.update(rev=661, patch=mk(rooms={"bed1": {"poly": 6}})); await click(s, 'Try again'); await s.wait_for_timeout(500); await reload(s)
    check('another broken server copy does not push the device edits out of the backup', '4.7' in (await s.evaluate(f"localStorage.getItem('{PK}-backup')") or ''))
    await click(s, 'Start over'); await until(lambda: store['patch'] is None)
    kept = await s.evaluate(every)
    check('Start over keeps both the device edits and the held copy', '4.7' in kept and '"poly":6' in kept, kept[:300])
    await s.context.close()

    # a server copy that cannot be applied stops syncing; the unsent edit stays on the device
    count = "document.getElementById('undoBtn').disabled"
    store.update(rev=670, patch=good, base=None); puts.clear()
    p = await page(q='?syncretry=500'); dlg = []; p.on('dialog', lambda d: (dlg.append(d.message), asyncio.ensure_future(d.accept())))
    store.update(rev=671, patch=bad); await p.evaluate(setw(4.45)); await p.wait_for_timeout(8000)
    n = len(puts); await p.wait_for_timeout(4000)
    check('failed merge: one PUT, then no retry', n == 1 and len(puts) == 1, (n, len(puts)))
    check('failed merge: banner shown, edit kept on the device with the unsent flag', await p.evaluate(held) and '4.45' in await p.evaluate(raw) and await p.evaluate("localStorage.getItem('palace1-plan-unsent')") == '1' and 'another device' in await p.evaluate("document.getElementById('holdnote')?.textContent || ''"))
    if await p.evaluate(held):
        async with p.expect_download() as dl: await click(p, 'Download saved edits')
        check('failed merge: the unsent edit can be downloaded', '4.45' in open(await (await dl.value).path()).read())
        await p.reload(); await reload(p); await p.wait_for_timeout(3000)
        check('failed merge: banner again after a reload, server copy kept', await p.evaluate(held) and store['patch'] == bad)
        store.update(patch=good); await click(p, 'Try again'); await p.wait_for_timeout(500); await reload(p); await until(lambda: '4.45' in json.dumps(store['patch']))
        check('failed merge: Try again recovers once the server copy is good', not await p.evaluate(held) and '4.45' in json.dumps(store['patch']) and await p.evaluate(wd) == 4.45)
        store.update(rev=680, patch=bad); await p.evaluate(focus); await p.wait_for_timeout(2500)
        if await p.evaluate(held): await click(p, 'Start over')
        await until(lambda: store['patch'] is None)
        check('failed pull: Start over clears the server copy', store['patch'] is None and not await p.evaluate(held) and await p.evaluate(wd) == PUBW)
    await p.context.close()

    store.update(rev=690, patch=good, base=None); puts.clear(); late.update(good=good, bad=bad)
    p = await page(q='?syncretry=500'); putmode['v'] = '409late'; await p.evaluate(setw(4.45)); await until(lambda: len(puts) >= 6)
    await p.wait_for_timeout(2000); n = len(puts); await p.wait_for_timeout(4000)
    check('merges keep colliding and the last one cannot be applied: syncing stops', n == 6 and len(puts) == 6 and await p.evaluate(held) and '4.45' in await p.evaluate(raw), (n, len(puts)))
    putmode['v'] = 'ok'; await p.context.close()

    # nothing is sent while the page is still loading
    store.update(rev=710, patch=good, base=None); puts.clear()
    js = "if (!sessionStorage.getItem('seeded')) { sessionStorage.setItem('seeded', '1'); for (const [k, v] of Object.entries(%s)) localStorage.setItem(k, v); }" % json.dumps({PK: json.dumps(bad), 'palace1-plan-unsent': '1', 'palace1-plan-rev': '710', 'palace1-plan-synced': json.dumps(good)})
    ctx = await b.new_context(viewport={'width': 1200, 'height': 720}); h = await ctx.new_page(); await h.route('**/api/plan', mock); await h.add_init_script(js)
    async def slow(route):   # the products chunk holds the load open: hide, show and reconnect meanwhile
        await h.evaluate("dispatchEvent(new Event('pagehide')); dispatchEvent(new Event('online'))"); await h.evaluate(focus); await asyncio.sleep(2); await route.continue_()
    await h.route('**/comforter-*.js', slow); await h.goto(sys.argv[1]); await reload(h); await h.wait_for_timeout(3000)
    check('hide / online while loading: unbuildable unsent edits never reach the server', not puts and store['patch'] == good and await h.evaluate(held), puts[:1])
    await ctx.close()

    # a failed pull keeps undo
    store.update(rev=720, patch=None, base=None); puts.clear()
    p = await page(); await p.evaluate(setw(4.25)); await until(lambda: store['rev'] == 721)
    store.update(rev=722, patch=bad); await p.evaluate(focus); await p.wait_for_timeout(2500)
    on = not await p.evaluate(count); await p.evaluate("__editor.undo()")
    check('failed pull keeps the undo history', on and await p.evaluate(wd) == PUBW, (on, await p.evaluate(wd)))
    await p.context.close()

    # good edits that equal the synced copy survive a server copy that cannot be built
    saved = "Object.keys(localStorage).filter(k => k.startsWith('palace1-plan-patch')).map(k => localStorage.getItem(k)).join()"
    async def kept(pg, step):
        check(f'{step}: good edits still in storage', '4.2' in await pg.evaluate(saved), (await pg.evaluate(saved))[:200])
        if await pg.evaluate(held):
            async with pg.expect_download() as dl: await click(pg, 'Download saved edits')
            got = open(await (await dl.value).path()).read()
            check(f'{step}: good edits in the downloaded file', '4.2' in got, got[:200])
        else: check(f'{step}: banner shown', False)
    for label in ('fresh load', 'focus pull'):
        store.update(rev=740, patch=bad if label == 'fresh load' else good, base=None); puts.clear()
        p = await seeded({PK: json.dumps(good), 'palace1-plan-rev': '739' if label == 'fresh load' else '740', 'palace1-plan-synced': json.dumps(good)})
        p.on('dialog', lambda d: asyncio.ensure_future(d.accept()))
        if label == 'focus pull':
            store.update(rev=741, patch=bad); await p.evaluate(focus); await p.wait_for_timeout(2500)
        await kept(p, label)
        await p.reload(); await reload(p); await p.wait_for_timeout(1000)
        await kept(p, label + ', reload')
        if await p.evaluate(held): await click(p, 'Start over')
        await until(lambda: store['patch'] is None)
        check(f'{label}, Start over: good edits still in storage', '4.2' in await p.evaluate(saved))
        await p.context.close()

    # a reset or replacement from another device leaves the old edits recoverable
    for label in ('reload', 'focus pull'):
        store.update(rev=750, patch=good, base=None); puts.clear()
        p = await page(); store.update(rev=751, patch=None)
        if label == 'reload': await p.reload(); await reload(p)
        else: await p.evaluate(focus)
        await until(lambda: p.evaluate(wd + f' === {PUBW}')); await p.wait_for_timeout(1000)
        check(f'remote reset ({label}): old edits recoverable', '4.2' in await p.evaluate(saved) and await p.evaluate(raw) is None, await p.evaluate(saved))
        await p.context.close()

    # the last working copy is never replaced by a broken or held one
    last = f"localStorage.getItem('{PK}-good') || ''"
    store.update(rev=760, patch=good, base=None); puts.clear()
    p = await page(); first = await p.evaluate(last)
    store.update(rev=761, patch=bad); await p.evaluate(focus); await p.wait_for_timeout(2500)
    await p.evaluate(setw(4.9)); await p.reload(); await reload(p); await p.evaluate(setw(4.95))
    text = await p.evaluate("document.getElementById('holdnote')?.textContent || ''")
    check('last working copy written after a good load, kept through a broken one', '4.2' in first and await p.evaluate(last) == first, (first, await p.evaluate(last)))
    check('banner claims nothing it cannot know', text and 'on this screen' not in text and 'Nothing was deleted' not in text, text)
    await p.context.close()

    # phone: the banner never covers the open menu and folds to a chip
    store.update(rev=730, patch=bad, base=None); puts.clear()
    ctx = await b.new_context(viewport={'width': 375, 'height': 740}, is_mobile=True, has_touch=True); m = await ctx.new_page(); await m.route('**/api/plan', mock)
    await m.goto(sys.argv[1]); await reload(m); await m.wait_for_timeout(1000)
    shots = os.environ.get('HOLD_DIR')
    if shots: await m.screenshot(path=shots + '/phone-closed.png')
    await m.get_by_role('button', name='Menu').first.click(); await m.wait_for_timeout(800)
    if shots: await m.screenshot(path=shots + '/phone-menu.png')
    covered = "(() => { const s = document.querySelector('.bar-menu').getBoundingClientRect(); let n = 0; for (let y = s.top + 4; y < Math.min(s.bottom, innerHeight); y += 12) for (let x = 20; x < 360; x += 40) n += !!document.elementFromPoint(x, y)?.closest('#holdnote'); return n; })()"
    check('phone: banner covers nothing of the open menu', await m.evaluate(covered) == 0, await m.evaluate(covered))
    await m.get_by_role('button', name='Menu').first.click(); await m.wait_for_timeout(500)
    hide = m.locator("#holdnote button:text-is('Hide')")
    if await hide.count():
        await hide.click(); await m.wait_for_timeout(300)
        if shots: await m.screenshot(path=shots + '/phone-chip.png')
        box = await m.evaluate("(() => { const r = document.getElementById('holdnote').getBoundingClientRect(); return [r.width, r.height]; })()")
        check('phone: Hide folds the banner to a small chip', 0 < box[0] < 220 and 44 <= box[1] < 60, box)
        await m.click('#holdnote .toast-chip')
        check('phone: the chip opens the banner again', await m.locator("#holdnote button:text-is('Start over')").is_visible())
    else: check('phone: banner can be folded to a chip', False)
    await ctx.close()

async def main():
    fails = []; store = {'rev': 0, 'patch': None, 'base': None}; puts = []; mode = {'v': 'ok'}; gate = {'ev': None}; pwreq = {'v': False}; putmode = {'v': 'ok'}; getfail = {'v': False}; nput = [0]; late = {}
    def check(name, ok, extra=''):
        print(('ok   ' if ok else 'FAIL ') + name + (' — ' + str(extra) if extra != '' else ''))
        if not ok: fails.append(name)
    async def mock(route):
        r = route.request
        if mode['v'] != 'ok':
            if r.method == 'PUT': nput[0] += 1
            await route.fulfill(status=int(mode['v']), json={'error': 'x'}); return
        if r.method == 'GET' and getfail['v']: await route.abort(); return
        if r.method == 'GET': await route.fulfill(json=store); return
        if pwreq['v'] and r.headers.get('x-chat-password') != 'pw': await route.fulfill(status=401, json={'error': 'password required'}); return
        body = json.loads(r.post_data); puts.append(body)
        if putmode['v'] == 'abort': await route.abort(); return
        if putmode['v'] == '503': await route.fulfill(status=503, json={'error': 'x'}); return
        if putmode['v'] == '409loop': store['rev'] += 1; await route.fulfill(status=409, json=store); return
        if putmode['v'] == '409late': store.update(rev=store['rev'] + 1, patch=late['bad' if len(puts) > 5 else 'good']); await route.fulfill(status=409, json=store); return
        if putmode['v'] == '413': await route.fulfill(status=413, json={'error': 'too large'}); return
        if gate['ev']: await gate['ev'].wait()
        if body['rev'] != store['rev']: await route.fulfill(status=409, json=store); return
        store.update(rev=store['rev'] + 1, patch=body['patch'], base=body['base']); await route.fulfill(json=store)
    async with async_playwright() as p:
        b = await launch(p); errs = []
        async def page(route=mock, seed=None, q='', init=None):
            ctx = await b.new_context(viewport={'width': 1200, 'height': 720}); pg = await ctx.new_page()
            pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' and not any(s in m.text for s in ('404', '503', 'Failed to load resource')) else None); pg.on('pageerror', lambda e: errs.append('PAGE: ' + str(e)))
            if seed: await pg.add_init_script("if (!localStorage.getItem('%s')) localStorage.setItem('%s', %s)" % (PK, PK, json.dumps(json.dumps(seed))))
            if init: await pg.add_init_script(init)
            if route: await pg.route('**/api/plan', route)
            await pg.goto(sys.argv[1] + q); await pg.wait_for_selector('#loader[hidden]', state='attached', timeout=240000); return pg
        wd = "__editor.plan.items.find(i => i.id === 'wardrobe-b2').to"
        setw = lambda v: "__editor.edit(() => { __editor.plan.items.find(i => i.id === 'wardrobe-b2').to = %s; }, { item: 'wardrobe-b2' })" % v
        focus = "document.dispatchEvent(new Event('visibilitychange'))"
        noted = "document.body.textContent.includes('Updated from another session')"
        a = await page(); check('empty server: plan is the published one', await a.evaluate(wd) == PUBW and store['rev'] == 0 and not puts)
        for v in (4.5, 4.55, 4.6): await a.evaluate(setw(v))
        await until(lambda: store['rev'] == 1)
        check('quick edits give one PUT', len(puts) == 1 and puts[0]['rev'] == 0 and store['rev'] == 1, len(puts))
        check('PUT carries the whole patch and a base', 'wardrobe-b2' in json.dumps(puts[0]['patch']) and bool(puts[0]['base']))
        patch1 = json.loads(await a.evaluate(f"localStorage.getItem('{PK}')"))
        bb = await page(); check('GET fills the plan in a fresh browser', await bb.evaluate(wd) == 4.6 and await bb.evaluate(f"!!localStorage.getItem('{PK}')"))
        check('no badge when the server answers', await bb.evaluate("!document.getElementById('localbadge') || document.getElementById('localbadge').hidden"))
        await bb.evaluate(setw(4.4)); await until(lambda: store['rev'] == 2)
        check('second session saves on top (rev 2)', store['rev'] == 2 and puts[-1]['rev'] == 1)
        await a.evaluate(focus); await until(lambda: a.evaluate(wd + ' === 4.4'))
        check('focus refresh adopts the other edit with a note', await a.evaluate(wd) == 4.4 and await a.evaluate(noted))
        n = len(puts); await a.evaluate(focus); await a.wait_for_timeout(800)
        check('refresh without a change does nothing', len(puts) == n and await a.evaluate(wd) == 4.4)
        await bb.context.close()
        store.update(rev=5, patch=json.loads(json.dumps(patch1).replace('4.6', '4.3')))   # another session saved meanwhile; a still has rev 2
        await a.evaluate("document.querySelectorAll('div').forEach(d => { if (d.textContent.startsWith('Updated from')) d.remove(); })")
        await a.evaluate(setw(4.1)); await until(lambda: store['rev'] == 6)
        check('409 merges: same field both sides keeps the local value and saves it', await a.evaluate(wd) == 4.1 and '4.1' in json.dumps(store['patch']) and puts[-1]['rev'] == 5, await a.evaluate(wd))
        check('merge with an overlapping value says so', await a.evaluate("document.body.textContent.includes('Merged with changes from another device (1 overlapping value kept yours)')"))
        check('no device backup after a merge', await a.evaluate(f"localStorage.getItem('{PK}-backup') === null"))
        check('local copy follows the merge', await a.evaluate(f"localStorage.getItem('{PK}').includes('4.1')"))
        await a.evaluate(setw(4.2)); await until(lambda: store['rev'] == 7)
        check('next edit saves with the new rev', puts[-1]['rev'] == 6 and store['rev'] == 7, puts[-1]['rev'])
        await a.evaluate("__editor.undo()"); await until(lambda: store['rev'] == 8)
        check('undo is saved', store['rev'] == 8 and '4.1' in json.dumps(store['patch']))
        n = len(puts); await a.evaluate("__editor.undo()"); await a.wait_for_timeout(500)
        dlg = []; a.on('dialog', lambda d: (dlg.append(d.message), asyncio.ensure_future(d.accept())))
        await a.evaluate("document.getElementById('resetPlan').click()"); await until(lambda: puts and puts[-1]['patch'] is None)
        check('discard asks about all devices', len(dlg) == 1 and 'all devices' in dlg[0], dlg)
        check('discard sends patch null', puts[-1]['patch'] is None and store['patch'] is None and await a.evaluate(wd) == PUBW)
        await a.context.close()
        store.update(rev=0, patch=None, base=None); puts.clear()
        c = await page(seed=patch1); await until(lambda: len(puts) == 1)
        check('first run uploads the local patch', len(puts) == 1 and puts[0]['rev'] == 0 and puts[0]['patch'] == patch1 and await c.evaluate(wd) == 4.6, len(puts))
        await c.context.close()
        store.update(rev=7, patch=patch1); puts.clear()
        d = await page(seed=json.loads(json.dumps(patch1).replace('4.6', '4.7')))
        check('server wins over a differing local patch', await d.evaluate(wd) == 4.6 and await d.evaluate(f"localStorage.getItem('{PK}-backup').includes('4.7')"))
        await d.context.close()
        store.update(rev=8, patch=patch1, base='old'); puts.clear()
        e = await page(); await e.wait_for_timeout(3000)
        check('a changed published base keeps the patch', await e.evaluate(wd) == 4.6 and not puts and not await e.evaluate("!!document.getElementById('holdnote')"))
        await e.context.close()
        for label, route, code in (('503', mock, '503'), ('404', mock, '404'), ('no API', None, 'ok')):
            mode['v'] = code; store.update(rev=0, patch=None, base=None)
            f = await page(route=route); check(f'{label}: badge shown', await f.evaluate("!!document.getElementById('localbadge') && !document.getElementById('localbadge').hidden"))
            await f.evaluate(setw(4.9)); await until(lambda: f.evaluate("!!document.getElementById('localbadge') && !document.getElementById('localbadge').hidden"))
            await f.reload(); await f.wait_for_selector('#loader[hidden]', state='attached', timeout=240000)
            check(f'{label}: edit persists over reload', await f.evaluate(wd) == 4.9)
            await f.context.close()
        mode['v'] = '503'; g = await page(); await g.evaluate(setw(4.8)); await until(lambda: g.evaluate("!!document.getElementById('localbadge') && !document.getElementById('localbadge').hidden"))
        mode['v'] = 'ok'; puts.clear(); store.update(rev=0, patch=None, base=None)
        await g.evaluate(setw(4.75)); await until(lambda: len(puts) == 1)
        await until(lambda: g.evaluate("document.getElementById('localbadge').hidden"))
        check('retry on the next edit clears the badge', len(puts) == 1 and await g.evaluate("document.getElementById('localbadge').hidden"))
        await g.context.close()
        # retry: a failed PUT is sent again without a new edit; online and the Retry button push at once; 413 does not retry
        btxt = "(document.getElementById('localbadge') && !document.getElementById('localbadge').hidden) ? document.getElementById('localbadge').textContent : ''"
        bhid = "!document.getElementById('localbadge') || document.getElementById('localbadge').hidden"
        store.update(rev=90, patch=None, base=None); puts.clear(); putmode['v'] = 'abort'
        t = await page(q='?syncretry=1500'); await t.evaluate(setw(4.65)); await until(lambda: len(puts) >= 1)
        await until(lambda: t.evaluate(btxt + ".includes('Not saved to shared plan yet')"))
        check('failed PUT shows the retry badge with a Retry button', 'Not saved to shared plan yet' in await t.evaluate(btxt) and await t.evaluate("!!document.querySelector('#localbadge button')") and await t.evaluate("localStorage.getItem('palace1-plan-unsent') === '1'"), await t.evaluate(btxt))
        await until(lambda: len(puts) >= 2); putmode['v'] = 'ok'
        await until(lambda: store['rev'] == 91)
        await until(lambda: t.evaluate(bhid))
        check('PUT retried by itself: edit reaches the store, badge hides', store['rev'] == 91 and '4.65' in json.dumps(store['patch']) and await t.evaluate(bhid) and await t.evaluate("localStorage.getItem('palace1-plan-unsent') === null"), (store['rev'], len(puts)))
        n = len(puts); await t.wait_for_timeout(2200)
        check('no more PUTs after success', len(puts) == n, (n, len(puts)))
        await t.context.close()
        putmode['v'] = 'abort'; puts.clear(); u = await page(q='?syncretry=60000'); await u.evaluate(setw(4.64)); await until(lambda: u.evaluate(btxt + ".includes('Not saved')"))
        putmode['v'] = 'ok'; n = len(puts); await u.evaluate("dispatchEvent(new Event('online'))"); await until(lambda: store['rev'] == 92)
        check('online event pushes at once', store['rev'] == 92 and len(puts) == n + 1 and await u.evaluate(bhid), (store['rev'], n, len(puts)))
        putmode['v'] = 'abort'; await u.evaluate(setw(4.63)); await until(lambda: len(puts) >= n + 2); await until(lambda: u.evaluate(btxt + ".includes('Not saved')"))
        putmode['v'] = 'ok'; await u.evaluate("document.querySelector('#localbadge button').click()"); await until(lambda: store['rev'] == 93)
        check('Retry button pushes at once', store['rev'] == 93 and '4.63' in json.dumps(store['patch']) and await u.evaluate(bhid), store['rev'])
        putmode['v'] = '413'; puts.clear(); await u.evaluate(setw(4.62)); await until(lambda: u.evaluate(btxt + ".includes('too large')"))
        n = len(puts); await u.wait_for_timeout(1500)
        check('413 shows the size message and does not retry', 'limit 256 KB' in await u.evaluate(btxt) and n == 1 and len(puts) == 1 and not await u.evaluate("!!document.querySelector('#localbadge button')"), (n, len(puts), await u.evaluate(btxt)))
        putmode['v'] = 'ok'; await u.context.close()
        # the startup GET fails once: retry badge, then the server copy is adopted without a reload
        store.update(rev=95, patch=json.loads(json.dumps(patch1).replace('4.6', '4.25')), base=None); getfail['v'] = True
        w = await page(q='?syncretry=1000'); await until(lambda: w.evaluate(btxt + ".includes('Not saved')")); getfail['v'] = False
        await until(lambda: w.evaluate(wd + ' === 4.25'))
        check('startup GET failure retries and adopts the server copy', await w.evaluate(wd) == 4.25 and await w.evaluate(bhid), await w.evaluate(wd))
        await w.context.close()
        # 503 on PUT: no store (startup GET 503 too) = one PUT, device-only badge; a store known from a GET = retried
        mode['v'] = '503'; nput[0] = 0; x = await page(q='?syncretry=500'); await x.evaluate(setw(4.61)); await until(lambda: nput[0] >= 1); await x.wait_for_timeout(2000)
        check('PUT 503 after startup GET 503: one PUT, device-only badge, no Retry', nput[0] == 1 and 'changes are kept on this device only' in await x.evaluate(btxt) and not await x.evaluate("!!document.querySelector('#localbadge button')"), (nput[0], await x.evaluate(btxt)))
        await x.context.close(); mode['v'] = 'ok'
        store.update(rev=96, patch=None, base=None); puts.clear(); putmode['v'] = '503'; x = await page(q='?syncretry=500'); await x.evaluate(setw(4.6)); await until(lambda: len(puts) >= 2)
        check('PUT 503 after a successful GET is retried', len(puts) >= 2 and 'Not saved' in await x.evaluate(btxt), len(puts))
        putmode['v'] = 'ok'; await until(lambda: store['rev'] == 97); await x.context.close()
        putmode['v'] = 'abort'; puts.clear(); x = await page(q='?syncretry=1'); await x.evaluate(setw(4.59)); await until(lambda: len(puts) >= 1); n0 = len(puts); await x.wait_for_timeout(2000)
        check('?syncretry=1 does not flood', len(puts) - n0 <= 5, len(puts) - n0)
        await x.context.close(); putmode['v'] = 'ok'
        # retried pull: local unsent edit and server rev 0 is kept and pushed
        store.update(rev=0, patch=None, base=None); puts.clear(); getfail['v'] = True; putmode['v'] = 'abort'
        x = await page(q='?syncretry=1000'); await x.evaluate(setw(4.58)); await until(lambda: len(puts) >= 1); getfail['v'] = False; putmode['v'] = 'ok'
        await until(lambda: store['rev'] == 1)
        check('retried pull keeps and pushes the local edit (server rev 0)', store['rev'] == 1 and '4.58' in json.dumps(store['patch']) and await x.evaluate(wd) == 4.58, store['rev'])
        await x.context.close()
        # hide / pagehide flush before the 2 s debounce
        store.update(rev=20, patch=None, base=None); puts.clear()
        h = await page(); await h.evaluate(setw(4.45))
        await h.evaluate("(() => { Object.defineProperty(document, 'hidden', { get: () => true, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); delete document.hidden; })()"); await until(lambda: len(puts) == 1)
        check('hidden tab flushes the pending edit at once', len(puts) == 1 and store['rev'] == 21 and '4.45' in json.dumps(store['patch']), len(puts))
        await h.evaluate(setw(4.35)); await h.evaluate("dispatchEvent(new Event('pagehide'))"); await until(lambda: len(puts) == 2)
        check('pagehide flushes the pending edit at once', len(puts) == 2 and store['rev'] == 22 and '4.35' in json.dumps(store['patch']), len(puts))
        check('unsent marker cleared after a 200', await h.evaluate("localStorage.getItem('palace1-plan-unsent') === null"))
        # an edit made offline is pushed at the next load instead of being replaced by the server copy
        mode['v'] = '503'; await h.evaluate(setw(4.2)); await until(lambda: h.evaluate("!!document.getElementById('localbadge') && !document.getElementById('localbadge').hidden")); mode['v'] = 'ok'; puts.clear()
        check('local-only edit sets the unsent marker', await h.evaluate("localStorage.getItem('palace1-plan-unsent') === '1'"))
        await h.reload(); await h.wait_for_selector('#loader[hidden]', state='attached', timeout=240000); await until(lambda: len(puts) == 1)
        check('reload with the unsent marker pushes local, not the server copy', await h.evaluate(wd) == 4.2 and len(puts) == 1 and puts[0]['rev'] == 22 and '4.2' in json.dumps(store['patch']), len(puts))
        # same, but the server moved on meanwhile: the conflict path merges and says so
        mode['v'] = '503'; await h.evaluate(setw(4.15)); await until(lambda: h.evaluate("!!document.getElementById('localbadge') && !document.getElementById('localbadge').hidden")); mode['v'] = 'ok'; puts.clear()
        store.update(rev=30, patch=json.loads(json.dumps(patch1).replace('4.6', '4.05')))
        await h.reload(); await h.wait_for_selector('#loader[hidden]', state='attached', timeout=240000); await until(lambda: store['rev'] == 31)
        check('unsent edit against a newer server copy: merged, local value kept, no device backup', await h.evaluate(wd) == 4.15 and store['rev'] == 31 and '4.15' in json.dumps(store['patch']) and await h.evaluate("document.body.textContent.includes('Merged with changes from another device')") and await h.evaluate("localStorage.getItem('palace1-plan-patch-v1-backup') === null"), store['rev'])
        await h.context.close()
        # an edit made while a PUT is in flight and answered 409 is merged in the retry, undo does nothing stale
        store.update(rev=40, patch=patch1); puts.clear()
        k = await page(); gate['ev'] = asyncio.Event(); await k.evaluate(setw(4.1)); await until(lambda: len(puts) == 1)
        await k.evaluate(setw(4.02)); store.update(rev=43, patch=json.loads(json.dumps(patch1).replace('4.6', '4.3'))); gate['ev'].set(); gate['ev'] = None
        await until(lambda: store['rev'] == 44)
        await k.wait_for_timeout(1500)
        check('edit during an in-flight PUT that gets 409: merged, one retry with the new rev', len(puts) == 2 and puts[1]['rev'] == 43 and await k.evaluate(wd) == 4.02 and '4.02' in json.dumps(store['patch']), len(puts))
        await k.evaluate("__editor.undo()"); await k.wait_for_timeout(3000)
        check('undo after merge does nothing stale', len(puts) == 2 and await k.evaluate(wd) == 4.02 and store['rev'] == 44)
        await k.context.close()
        # 401: ask for the password, retry once; cancel falls back to the badge
        pwreq['v'] = True; store.update(rev=50, patch=None); puts.clear(); seen = []
        m = await page(); m.on('dialog', lambda d: (seen.append(d.type), asyncio.ensure_future(d.accept('pw'))))
        await m.evaluate(setw(4.5)); await until(lambda: store['rev'] == 51)
        check('401 prompts for the password and retries', seen == ['prompt'] and len(puts) == 1 and store['rev'] == 51 and await m.evaluate("localStorage.getItem('palace1-chat-password') === 'pw'"), seen)
        await m.context.close()
        m2 = await page(); m2.on('dialog', lambda d: asyncio.ensure_future(d.dismiss()))
        await m2.evaluate("localStorage.removeItem('palace1-chat-password')"); await m2.evaluate(setw(4.5)); await until(lambda: m2.evaluate("!!document.getElementById('localbadge') && !document.getElementById('localbadge').hidden"))
        check('cancelled password prompt: badge, edit stays local', await m2.evaluate("!document.getElementById('localbadge').hidden") and store['rev'] == 51)
        await m2.context.close(); pwreq['v'] = False
        # 401 on the first pull: the device's unsent edits stay, nothing is marked synced; the password continues the merge
        mine = {"items": {"set": {"wardrobe-b2": {"to": 4.2}}, "unset": {}, "add": [], "remove": []}}
        theirs = {"items": {"set": {"wardrobe-b2": {"depth": 0.55}}, "unset": {}, "add": [], "remove": []}}
        store.update(rev=55, patch=theirs, base=None); puts.clear(); gets = []
        async def authmock(route):
            r = route.request
            if r.method == 'GET':
                gets.append(r.headers.get('x-chat-password'))
                if gets[-1] != 'pw': await route.fulfill(status=401, json={'error': 'password required'}); return
                await route.fulfill(json=store); return
            if r.headers.get('x-chat-password') != 'pw': await route.fulfill(status=401, json={'error': 'password required'}); return
            await mock(route)
        seed = "if (!sessionStorage.getItem('s')) { sessionStorage.setItem('s', '1'); localStorage.setItem('%s', %s); localStorage.setItem('palace1-plan-unsent', '1'); localStorage.setItem('palace1-plan-rev', '50'); localStorage.setItem('palace1-plan-synced', 'null'); }" % (PK, json.dumps(json.dumps(mine)))
        n4 = await page(route=authmock, init=seed, q='?syncretry=500')
        state = "[localStorage.getItem('%s'), localStorage.getItem('palace1-plan-unsent'), localStorage.getItem('palace1-plan-rev'), localStorage.getItem('palace1-plan-synced'), localStorage.getItem('%s-backup')]" % (PK, PK)
        await n4.wait_for_timeout(3500)
        check('401 first pull: device edits shown and untouched, nothing sent, no retry loop', await n4.evaluate(wd) == 4.2 and await n4.evaluate(state) == [json.dumps(mine), '1', '50', 'null', None] and not puts and len(gets) == 1, (await n4.evaluate(state), len(gets)))
        check('401 first pull: the badge asks for the password', 'password needed' in await n4.evaluate(btxt) and await n4.evaluate("document.querySelector('#localbadge button').textContent") == 'Enter password')
        n4.once('dialog', lambda d: asyncio.ensure_future(d.dismiss()))
        await n4.evaluate("document.querySelector('#localbadge button').click()"); await n4.wait_for_timeout(500)
        check('401 first pull, prompt cancelled: still waiting, nothing changed', not puts and await n4.evaluate(state) == [json.dumps(mine), '1', '50', 'null', None])
        await n4.evaluate(focus); await n4.wait_for_timeout(1000)
        check('401 first pull, tab focus: no PUT', not puts and await n4.evaluate(state) == [json.dumps(mine), '1', '50', 'null', None])
        n4.once('dialog', lambda d: asyncio.ensure_future(d.accept('pw')))
        await n4.evaluate("document.querySelector('#localbadge button').click()"); await until(lambda: store['rev'] == 56)
        sp = json.dumps(store['patch'])
        check('password entered: the unsent edit and the server change are merged and saved', store['rev'] == 56 and '"to": 4.2' in sp and '"depth": 0.55' in sp and await n4.evaluate(wd) == 4.2, sp)
        await until(lambda: n4.evaluate(bhid))
        check('password entered: the badge is gone', await n4.evaluate(bhid))
        await n4.context.close()
        # assistant edits (mocked /api/chat) reach the server through the same persist path
        store.update(rev=60, patch=None, base=None); puts.clear(); queue = []; tn = [0]
        async def chatmock(route):
            await route.fulfill(json=queue.pop(0) if queue else {"content": [{"type": "text", "text": "idle"}], "stop_reason": "end_turn"})
        async def turn(pg, *blocks):
            tn[0] += 1; tag = f'turn-end-{tn[0]}'
            queue.append({"content": [{"type": "tool_use", "id": f'x{i}', "name": nm, "input": inp} for i, (nm, inp) in enumerate(blocks)], "stop_reason": "tool_use"})
            queue.append({"content": [{"type": "text", "text": tag}], "stop_reason": "end_turn"})
            if await pg.evaluate("document.getElementById('chatpanel').hidden"): await pg.click('#chatBtn')
            await pg.fill('#chatinput', 'scripted'); await pg.click('#chatsend')
            await pg.wait_for_function("t => [...document.querySelectorAll('#chatlog .msg.bot')].some(m => m.textContent.includes(t))", arg=tag, timeout=120000); await until(lambda: len(puts) >= tn[0])
        setit = lambda v: ("apply_changes", {"summary": "t", "changes": [{"op": "set", "list": "items", "id": "wardrobe-b2", "path": "to", "value_json": str(v)}]})
        q = await page(); await q.route('**/api/chat', chatmock); dlg2 = []; q.on('dialog', lambda d: (dlg2.append(d.message), asyncio.ensure_future(d.accept())))
        part = {"id": "tp1", "type": "parts", "pos": [10.3, 2.6], "rot": 30, "parts": [{"shape": "sphere", "pos": [0, 0, .76], "size": [.1], "material": "ceramic", "color": "#c0504d"}]}
        await turn(q, setit(4.5), ("apply_changes", {"summary": "t", "changes": [{"op": "add", "list": "items", "id": "tp1", "path": "", "value_json": json.dumps(part)}]}))
        check('assistant batch gives exactly one PUT with the change', len(puts) == 1 and puts[0]['rev'] == 60 and '4.5' in json.dumps(puts[0]['patch']) and 'tp1' in json.dumps(puts[0]['patch']), len(puts))
        await turn(q, setit(4.4)); check('second assistant batch is saved', len(puts) == 2 and '4.4' in json.dumps(store['patch']), len(puts))
        await turn(q, ("history", {"action": "undo"})); check('assistant undo is saved', len(puts) == 3 and '4.5' in json.dumps(store['patch']) and '4.4' not in json.dumps(store['patch']), len(puts))
        await turn(q, ("history", {"action": "reset"}))
        check('assistant reset sends patch null without a dialog', len(puts) == 4 and puts[-1]['patch'] is None and store['patch'] is None and not dlg2 and await q.evaluate(wd) == PUBW, (len(puts), dlg2))
        await q.context.close()
        # a server patch with the new fields loads and builds in a fresh browser
        ref = await page(); floors = await ref.evaluate("structuredClone(__editor.plan.floors)"); meta = await ref.evaluate("structuredClone(__editor.plan.meta)"); await ref.context.close()
        floors[0]['color'] = '#8a8a8a'; meta['ceiling'] = 3.2
        store.update(rev=70, patch={"items": {"set": {}, "unset": {}, "add": [part], "remove": []}, "floors": floors, "rooms": {"set": {"bed1": {"wallColor": "#a0c0a0"}}, "unset": {}, "add": [], "remove": []}, "meta": meta}); puts.clear(); ne = len(errs)
        r2 = await page(); await r2.wait_for_timeout(1500)
        check('server patch with parts, floor colour, wallColor and ceiling builds', await r2.evaluate("__editor.plan.items.some(i => i.id === 'tp1') && __editor.plan.floors[0].color === '#8a8a8a' && __editor.plan.rooms.find(r => r.id === 'bed1').wallColor === '#a0c0a0' && __editor.plan.meta.ceiling === 3.2") and not puts and len(errs) == ne and not await r2.evaluate("!!document.getElementById('holdnote')"), errs[ne:ne + 3])
        await r2.context.close()
        # the local base survives a load when the local patch equals the server patch; a replaced local patch loses it
        BK = 'palace1-plan-base-v1'; pubw = PUBW
        pw = lambda v: {"items": {"set": {"wardrobe-b2": {"to": v}}, "unset": {}, "add": [], "remove": []}}; bw = json.dumps({"items": {"wardrobe-b2": {"to": pubw}}})
        async def withlocal(v):
            ctx = await b.new_context(viewport={'width': 1200, 'height': 720}); pg = await ctx.new_page(); await pg.route('**/api/plan', mock)
            await pg.add_init_script("localStorage.setItem('%s', %s); localStorage.setItem('%s', %s)" % (PK, json.dumps(json.dumps(pw(v))), BK, json.dumps(bw)))
            await pg.goto(sys.argv[1]); await pg.wait_for_selector('#loader[hidden]', state='attached', timeout=240000); return pg
        legacy = "document.body.textContent.includes('override the plan file') || document.body.textContent.includes('overrides the plan file')"
        store.update(rev=80, patch=pw(4.2)); g = await withlocal(4.2)
        check('local patch equal to the server patch keeps its base, no legacy notice', await g.evaluate(f"localStorage.getItem('{BK}') !== null") and not await g.evaluate(legacy))
        await g.context.close()
        store.update(rev=81, patch=pw(4.3)); g = await withlocal(4.2)
        check('a different server patch removes the base and shows the legacy notice', await g.evaluate(f"localStorage.getItem('{BK}') === null") and await g.evaluate(legacy) and await g.evaluate(wd) == 4.3)
        await g.context.close()
        # two clients: B already saved other fields and another item; A's PUT gets 409 and the merge keeps both
        mk = lambda sets: {"items": {"set": sets, "unset": {}, "add": [], "remove": []}}
        store.update(rev=200, patch=None, base=None); puts.clear()
        ca = await page(); store.update(rev=201, patch=mk({"wardrobe-b2": {"depth": 0.55}, "closet-b1": {"unitDepth": 0.35}}))
        await ca.evaluate("__editor.edit(() => { __editor.plan.items.find(i => i.id === 'wardrobe-b2').to = 5.3; }, { item: 'wardrobe-b2' })"); await until(lambda: store['rev'] == 202)
        sp = json.dumps(store['patch']); gv = "[__editor.plan.items.find(i => i.id === 'wardrobe-b2').depth, __editor.plan.items.find(i => i.id === 'closet-b1').unitDepth, __editor.plan.items.find(i => i.id === 'wardrobe-b2').to]"
        check('two clients: the store holds A to, B depth and B closet', store['rev'] == 202 and '"to": 5.3' in sp and '"depth": 0.55' in sp and '"unitDepth": 0.35' in sp and len(puts) == 2 and puts[1]['rev'] == 201, (sp, len(puts)))
        check('two clients: A shows the values of B and its own', await ca.evaluate(gv) == [0.55, 0.35, 5.3], await ca.evaluate(gv))
        check('two clients: no device backup, no "device" text in the badge', await ca.evaluate(f"localStorage.getItem('{PK}-backup') === null") and 'device' not in await ca.evaluate(btxt))
        check('two clients: no overlap, so no merge toast but the update note', not await ca.evaluate("document.body.textContent.includes('Merged with')") and await ca.evaluate(noted))
        # merges that keep colliding: after 5 rounds the server copy wins and the edit goes to a device backup
        putmode['v'] = '409loop'; puts.clear(); await ca.evaluate(setw(4.45)); await until(lambda: len(puts) >= 6); await ca.wait_for_timeout(1500)
        check('5 colliding merges: 6 PUTs, then server copy adopted and the edit kept as backup', len(puts) == 6 and await ca.evaluate(f"(localStorage.getItem('{PK}-backup') || '').includes('4.45')") and await ca.evaluate("document.body.textContent.includes('your last edit was replaced')"), len(puts))
        putmode['v'] = 'ok'; await ca.context.close()
        # both devices add an item under the same id: the store keeps both, the client's gets a new id
        mkadd = lambda it: {"items": {"set": {}, "unset": {}, "add": [it], "remove": []}}
        pl = lambda pos: {"id": "planter-w-s-2", "type": "planter", "name": "Planter", "pos": pos, "pot": [0.2, 0.16, 0.46, "stoneware"], "plant": "snake", "scale": 1}
        store.update(rev=400, patch=None, base=None); puts.clear()
        da = await page(); store.update(rev=401, patch=mkadd(pl([-1.0, 6.0])))
        await da.evaluate("__editor.edit(() => { const o = structuredClone(__editor.plan.items.find(i => i.id === 'planter-w-s')); o.id = 'planter-w-s-2'; o.pos = [-1.2, 6.5]; __editor.plan.items.push(o); }, { item: 'planter-w-s-2' })"); await until(lambda: store['rev'] == 402)
        adds = {i['id']: i['pos'] for i in (store['patch'] or {}).get('items', {}).get('add', [])}
        ids = await da.evaluate("__editor.plan.items.filter(i => i.id.startsWith('planter-w-s-')).map(i => i.id + ':' + i.pos.join(',')).sort()")
        check('same id added on two devices: the store keeps both items', adds == {'planter-w-s-2': [-1.0, 6.0], 'planter-w-s-3': [-1.2, 6.5]}, adds)
        check('same id added on two devices: the page shows both, no device backup', ids == ['planter-w-s-2:-1,6', 'planter-w-s-3:-1.2,6.5'] and await da.evaluate(f"localStorage.getItem('{PK}-backup') === null"), ids)
        await da.context.close()
        # an edit made while the merge is applied is neither lost nor sent without the server's change
        inj = "const _si = localStorage.setItem.bind(localStorage); Storage.prototype.setItem = function (k, v) { if (k === 'palace1-plan-synced' && window.__inject) { const f = window.__inject; window.__inject = null; queueMicrotask(f); } return _si.call(this, k, v); };"
        store.update(rev=500, patch=None, base=None); puts.clear()
        ra = await page(init=inj)
        store.update(rev=501, patch={"items": {"set": {"wardrobe-b2": {"depth": 0.55}, "product": {"product": 634}}, "unset": {}, "add": [], "remove": []}})
        await ra.evaluate("window.__inject = () => __editor.edit(() => { __editor.plan.items.find(i => i.id === 'closet-b1').unitDepth = 0.33; }, { item: 'closet-b1' })")
        await ra.evaluate(setw(5.3)); await until(lambda: store['rev'] == 502); await ra.wait_for_timeout(2500)
        sp = json.dumps(store['patch']); vals = "[__editor.plan.items.find(i => i.id === 'wardrobe-b2').depth, __editor.plan.items.find(i => i.id === 'closet-b1').unitDepth, __editor.plan.items.find(i => i.id === 'wardrobe-b2').to]"
        check('edit during the merge: store holds the server change, the injected edit and the first edit', '"depth": 0.55' in sp and '"unitDepth": 0.33' in sp and '"to": 5.3' in sp and await ra.evaluate("window.__inject === null"), (sp, store['rev']))
        check('edit during the merge: the page shows all three and every PUT after the 409 carried the server change', await ra.evaluate(vals) == [0.55, 0.33, 5.3] and all('"depth": 0.55' in json.dumps(x['patch']) for x in puts[1:]), (await ra.evaluate(vals), len(puts)))
        await ra.context.close()
        check('no page errors', not errs, errs[:5])
        await hold_cases(b, page, check, until, store, puts, getfail, mock, setw, wd, focus, putmode, late)
        check('no uncaught errors in the hold cases', not [e for e in errs if e.startswith('PAGE:')], errs[:5])
        await b.close()
    sys.exit(1 if fails else 0)
asyncio.run(main())
