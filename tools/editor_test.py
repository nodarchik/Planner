"""Functional test of the in-page editor. Usage: python3 tools/editor_test.py <url> [screenshot-dir]  (exit 1 on failure)"""
import asyncio, sys, os, json
from playwright.async_api import async_playwright
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from launch import launch
async def main():
    fails = []
    def check(name, ok, extra=''):
        print(('ok   ' if ok else 'FAIL ') + name + (' — ' + str(extra) if extra != '' else ''));
        if not ok: fails.append(name)
    async with async_playwright() as p:
        b = await launch(p)
        ctx = await b.new_context(viewport={'width': 1200, 'height': 720}); pg = await ctx.new_page(); errs = []
        pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' and '404' not in m.text else None); pg.on('pageerror', lambda e: errs.append('PAGE: ' + str(e)))
        async def load():
            await pg.goto(sys.argv[1]); await pg.wait_for_selector('#loader[hidden]', state='attached', timeout=240000)
        ev = pg.evaluate
        await load(); await pg.click('#move')
        check('edit bar shown', await ev("!document.getElementById('editbar').hidden"))
        n0 = await ev("__editor.plan.items.length")
        # a wall moves by dragging only after a click selected it: a drag that starts on it just orbits
        await pg.select_option('#view', 'top'); await pg.wait_for_timeout(2500)
        wx = "__editor.plan.walls.find(w => w.id === 'w-b2-east').from[0]"; x0 = await ev(wx)
        shut = "document.getElementById('selpanel').hidden"
        cdp = await ctx.new_cdp_session(pg)
        async def at(x): return await ev(f"__editor.screen({x}, 6.3, 2.8)")
        async def mouse(a, b):
            await pg.mouse.move(*a); await pg.mouse.down(); await pg.mouse.move(*b, steps=6); await pg.mouse.up(); await pg.wait_for_timeout(1500)
        async def touch(a, b):
            point = lambda i: [{'x': a[0] + (b[0] - a[0]) * i / 6, 'y': a[1] + (b[1] - a[1]) * i / 6}]
            await cdp.send('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': point(0)})
            for i in range(1, 7): await cdp.send('Input.dispatchTouchEvent', {'type': 'touchMove', 'touchPoints': point(i)})
            await cdp.send('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []}); await pg.wait_for_timeout(1500)
        for name, drag in (('mouse', mouse), ('touch', touch)):
            cam0 = await ev('__bindings.cam'); seen = []
            for _ in range(2):
                (px, py), (qx, _y) = await at(5.6), await at(6.0)
                await drag((px, py), (qx, py - 60)); seen.append((await ev(wx), await ev(shut)))
            cam1 = await ev('__bindings.cam')
            check(f'{name}: two orbit drags from the same wall leave it in place and unselected', seen == [(x0, True)] * 2 and sum(abs(a - b) for a, b in zip(cam0, cam1)) > 0.5, [seen, cam0, cam1])
            await pg.select_option('#view', 'bed1'); await pg.select_option('#view', 'top'); await pg.wait_for_timeout(2500)
        (px, py), (qx, _y) = await at(5.6), await at(6.0)
        await pg.mouse.click(px, py); await pg.wait_for_timeout(600)
        check('a click on a wall selects it and does not move it', not await ev(shut) and await ev(wx) == x0, [x0, await ev(wx)])
        await mouse((px, py), (qx, py)); check('a selected wall moves by dragging', await ev(wx) > x0 + 0.2, [x0, await ev(wx)])
        await ev("__editor.undo()"); check('undo puts the dragged wall back', await ev(wx) == x0)
        await ev("__editor.select(null)")
        # field edit through the panel
        await ev("__editor.select({kind:'item', id:'wardrobe-b2'})")
        check('panel lists fields', await ev("document.querySelectorAll('#selfields .fld').length") >= 6)
        await ev("""(() => { const row = [...document.querySelectorAll('#selfields .fld')].find(r => r.dataset.key === 'to'); const i = row.querySelector('input'); i.value = '4.60'; i.dispatchEvent(new Event('change')); })()""")
        check('typing a value changes the plan', await ev("__editor.plan.items.find(i => i.id === 'wardrobe-b2').to") == 4.6)
        check('change summary', await ev("__editor.describe()") == ['wardrobe-b2: to 5.55 → 4.60'], await ev("__editor.describe()"))
        # the five one-value edits from PLAN.md Phase 3
        await ev("__editor.edit(() => { __editor.plan.items.find(i => i.id === 'closet-b1').sides.east.depth = 0.55; }, { item: 'closet-b1' })")
        await ev("__editor.edit(() => { __editor.plan.items.find(i => i.id === 'wardrobe-corridor').to = 4.2; }, { item: 'wardrobe-corridor' })")
        await ev("__editor.edit(() => { const a = __editor.plan.items.find(i => i.id === 'bed-b1').anchor; a.wall = 'w-north'; a.side = 'S'; a.offset = 1.5; }, { item: 'bed-b1' })")
        await ev("__editor.edit(() => { __editor.plan.items.find(i => i.id === 'shower-wc').along = 'S'; }, { item: 'shower-wc' })")
        await ev("__editor.edit(() => { __editor.plan.items.find(i => i.id === 'vanity-bath').basins = 2; }, { item: 'vanity-bath' })")
        check('five one-value edits rebuild', len(await ev("__editor.describe()")) == 6, await ev("__editor.describe()"))
        check('closet depth error reported', await ev("[...document.querySelectorAll('#planNotes tr.chk.error')].some(r => r.textContent.includes('Closet unit depth'))"))
        if len(sys.argv) > 2:  # screenshots of the edited rooms
            os.makedirs(sys.argv[2], exist_ok=True); await pg.click('#move')
            for v in ['closet', 'corridor', 'bed1', 'wc', 'bath']:
                await pg.select_option('#view', v); f0 = await ev('window.__frames||0')
                await pg.wait_for_function(f'(window.__frames||0)>{f0}+3 && window.__settled', timeout=600000, polling=500)
                f1 = await ev('window.__frames'); await pg.wait_for_function(f'window.__frames>{f1}+2 && window.__settled', timeout=600000, polling=500)
                await pg.screenshot(timeout=300000, path=f'{sys.argv[2]}/{v}.png')
            await pg.click('#move')
        # undo / redo
        for _ in range(5): await ev("__editor.undo()")
        check('undo', await ev("__editor.describe()") == ['wardrobe-b2: to 5.55 → 4.60'], await ev("__editor.describe()"))
        await ev("__editor.redo()"); check('redo', len(await ev("__editor.describe()")) == 2)
        await ev("__editor.undo()")
        # add, duplicate, delete
        await pg.select_option('#addType', 'catalog:armchair'); await pg.click('#addBtn')
        check('add from catalog', await ev("__editor.plan.items.length") == n0 + 1)
        await pg.click('#dupBtn'); check('duplicate', await ev("__editor.plan.items.length") == n0 + 2)
        await pg.click('#delBtn'); check('delete', await ev("__editor.plan.items.length") == n0 + 1)
        # rotate
        await ev("__editor.select({kind:'item', id:'chair-terrace-1'})"); await pg.click('#rotR')
        check('rotate 90', await ev("__editor.plan.items.find(i => i.id === 'chair-terrace-1').rot") == 180)
        # wall move: bedroom 2 east wall 0.20 east; attached junctions and room outline follow
        await ev("__editor.edit(() => __editor.moveWall(__editor.plan.walls.find(w => w.id === 'w-b2-east'), 0.2))")
        check('wall moved', await ev("__editor.plan.walls.find(w => w.id === 'w-b2-east').from[0]") == 5.75)
        check('room outline follows', await ev("Math.max(...__editor.plan.rooms.find(r => r.id === 'bed2').poly.map(p => p[0]))") == 5.75)
        await ev("__editor.select({kind:'wall', id:'w-b2-east'})"); check('wall panel', await ev("document.querySelectorAll('#selfields .fld').length") >= 5)
        # copy changes
        await pg.click('#copyChanges'); await pg.wait_for_function("!document.getElementById('changeText').hidden", timeout=10000); txt = await ev("document.getElementById('changeText').value"); check('copy change summary', 'w-b2-east' in txt and 'wardrobe-b2' in txt, txt.replace('\n', ' | ')[:200])
        # shop product picker: search, kind filter, Esc, Enter adds, panel fields, Change..., undo
        n1 = await ev("__editor.plan.items.length"); await pg.select_option('#addType', 'shop'); await pg.click('#addBtn')
        check('picker opens', await ev("!document.getElementById('picker').hidden"))
        total = await ev("document.querySelectorAll('#pickList .pick-row').length"); check('picker pages the list', total == 60, total)
        await pg.fill('#pickQ', 'NIGHTSTAND montana'); rows = await ev("document.querySelectorAll('#pickList .pick-row').length"); check('search matches while typing', 0 < rows < 30, rows)
        await pg.select_option('#pickKind', 'sofa'); check('kind filter combines with search', await ev("document.querySelectorAll('#pickList .pick-row').length") == 0)
        await pg.select_option('#pickKind', ''); await pg.keyboard.press('Escape'); check('Esc closes the picker', await ev("document.getElementById('picker').hidden") and await ev("__editor.plan.items.length") == n1)
        await pg.click('#shopBtn'); check('Shop product button opens the picker', await ev("!document.getElementById('picker').hidden")); await pg.keyboard.press('Escape')
        await pg.click('#addBtn'); await pg.fill('#pickQ', 'nightstand montana'); first = await ev("+document.querySelector('#pickList .pick-row').dataset.id"); await pg.press('#pickQ', 'Enter')
        it = await ev("__editor.plan.items[__editor.plan.items.length - 1]"); check('Enter adds the first result', it['type'] == 'product' and it['product'] == first and await ev("__editor.plan.items.length") == n1 + 1, it)
        check('product panel shows title and Change', await ev("!!document.getElementById('prodChange') && document.getElementById('selfields').textContent.includes('Nightstand Montana')"))
        check('summary names the product', any('Nightstand Montana' in l for l in await ev("__editor.describe()")))
        await pg.click('#prodChange'); await pg.fill('#pickQ', 'corner sofa'); second = await ev("+document.querySelector('#pickList .pick-row').dataset.id"); await pg.click('#pickList .pick-row')
        check('Change swaps the product in place', await ev("__editor.plan.items[__editor.plan.items.length - 1].product") == second and await ev("__editor.plan.items.length") == n1 + 1)
        check('corner sofa shows chaise field', await ev("document.getElementById('selfields').textContent.includes('Chaise side')"))
        setf = lambda name, val: ev("([n, v]) => { const r = [...document.querySelectorAll('#selfields .fld')].find(r => r.dataset.key === n), i = r.querySelector('input,select'); i.value = v; i.dispatchEvent(new Event('change')); return i.tagName + ':' + (i.placeholder || ''); }", [name, val])
        last = "__editor.plan.items[__editor.plan.items.length - 1]"; await setf('color', '#336699'); check('colour is set', await ev(last + '.color') == '#336699')
        r = await setf('color', ''); check('clearing the colour removes the key and keeps the colour field', await ev("!('color' in " + last + ")") and r.startswith('INPUT:#rrggbb'), r)
        await setf('chaise', 'L'); r = await setf('chaise', 'R'); check('chaise stays an L/R choice', r.startswith('SELECT') and await ev(last + '.chaise') == 'R', r)
        await pg.click('#undoBtn'); await pg.click('#undoBtn'); await pg.click('#undoBtn'); await pg.click('#undoBtn'); await pg.click('#undoBtn')
        check('undo restores the first product', await ev("__editor.plan.items[__editor.plan.items.length - 1].product") == first)
        await pg.click('#undoBtn'); check('undo removes the added item', await ev("__editor.plan.items.length") == n1)
        # Size box: every built item
        d0 = await ev("__editor.describe()")
        setsz = lambda id, v: ev("([id, v]) => { const i = document.getElementById(id); i.value = v; i.dispatchEvent(new Event('change')); }", [id, v])
        itm = lambda id: ev("(id) => __editor.plan.items.find(i => i.id === id)", id)
        await ev("__editor.select({kind:'item', id:'chair-terrace-1'})"); check('size box shown for a chair', await ev("!document.getElementById('sizebox').hidden"))
        await setsz('szW', '0.60'); r = (await itm('chair-terrace-1')).get('resize'); check('chair width writes resize x', r is not None and r[0] > 0 and r[1] == 1, r)
        await pg.click('#szReset'); check('Original size removes resize', 'resize' not in await itm('chair-terrace-1'))
        await ev("__editor.select({kind:'item', id:'laundry'})"); b0 = await ev("__editor.box('laundry')"); l0 = await itm('laundry')
        await setsz('szH', '1.50'); l1 = await itm('laundry'); b1 = await ev("__editor.box('laundry')")
        check('wall item height writes resize height', l1.get('resize') and l1['resize'][1] != 1, l1.get('resize'))
        check('height shows 1.50', await ev("document.getElementById('szH').value") == '1.50' and abs((b1[4] - b1[1]) - 1.5) < .02, b1)
        check('back face stays put, base on the floor', abs(b1[0] - b0[0]) < .005 and abs(b1[3] - b0[3]) < .005 and abs(b1[1] - b0[1]) < .005, [b0, b1])
        await setsz('szW', '0.60'); l2 = await itm('laundry'); check('wall item width writes to, keeps from', abs(l2['to'] - (l2['from'] + .6)) < .006 and l2['from'] == l0['from'], l2)
        await setsz('szD', '0.50'); bd = await ev("__editor.box('laundry')"); check('wall item depth edit measures the typed depth', abs(min(bd[3] - bd[0], bd[5] - bd[2]) - .5) < .005, bd)
        await ev("__editor.select({kind:'item', id:'radiator-living'})"); r0 = await ev("__editor.box('radiator-living')")
        await setsz('szD', '0.20'); rr = await ev("__editor.box('radiator-living')"); ri = await itm('radiator-living')
        check('wall item without depth key: depth edit writes resize, back stays', ri.get('resize') is not None and 'depth' not in ri and abs(rr[3] - r0[3]) < .005 and abs((rr[3] - rr[0]) - .2) < .02, [r0, rr, ri.get('resize')])
        await ev("__editor.select({kind:'item', id:'cupboard-office'})"); check('size box shown for a parts item', await ev("!document.getElementById('sizebox').hidden"))
        h0 = await ev("__editor.box('cupboard-office')"); await setsz('szH', '2.00'); h1 = await ev("__editor.box('cupboard-office')"); check('parts item height edit works', abs((h1[4] - h1[1]) - 2.0) < .02, [h0, h1])
        await ev("__editor.select({kind:'item', id:'product'})"); await ev("__editor.select({kind:'item', id:'product'})"); await setsz('szH', '0.80'); check('product height edit works', (await itm('product')).get('resize') is not None)
        await ev("__editor.select({kind:'item', id:'wc-bath'})"); await pg.wait_for_function("__editor.model('wc-bath')", timeout=30000); w0 = await ev("__editor.box('wc-bath')")
        await setsz('szW', '0.50'); await pg.wait_for_function("__editor.model('wc-bath')", timeout=30000); await pg.wait_for_timeout(300); w1 = await ev("__editor.box('wc-bath')")
        check('wc glb: only the typed width changes, model kept', abs((w1[3] - w1[0]) - .5) < .005 and abs((w1[5] - w1[2]) - (w0[5] - w0[2])) < .005 and abs((w1[4] - w1[1]) - (w0[4] - w0[1])) < .005 and abs(w1[1] - w0[1]) < .005 and abs(w1[2] - w0[2]) < .005, [w0, w1])
        await setsz('szW', '0.54'); bw = await ev("__editor.box('wc-bath')")
        check('wc (builder ignores to) measures the typed width', abs((bw[3] - bw[0]) - .54) < .005, bw)
        await ev("__editor.select({kind:'item', id:'vanity-bath'})"); await setsz('szW', '1.91'); bw = await ev("__editor.box('vanity-bath')")
        check('vanity measures the typed width', abs((bw[5] - bw[2]) - 1.91) < .005, bw)
        await ev("__editor.select({kind:'item', id:'sofa-terrace'})"); await setsz('szD', '0.50'); bw = await ev("__editor.box('sofa-terrace')")
        check('terrace sofa measures the typed depth', abs(min(bw[3] - bw[0], bw[5] - bw[2]) - .5) < .005, bw)
        await ev("__editor.select({kind:'item', id:'tv-wall'})"); f0 = await ev("__editor.footprint('tv-wall')"); await setsz('szD', str(round(await ev("+document.getElementById('szD').value") * 2, 2))); f1 = await ev("__editor.footprint('tv-wall')")
        check('tv-wall footprint keeps its back when depth grows', abs(f1[3] - f0[3]) < .005 and f1[1] < f0[1] - .1 or abs(f1[1] - f0[1]) < .005 and f1[3] > f0[3] + .1, [f0, f1])
        await ev("__editor.edit(() => { __editor.plan.items.find(i => i.id === 'chair-terrace-1').rot = 90; }, { item: 'chair-terrace-1' })"); await ev("__editor.select({kind:'item', id:'chair-terrace-1'})"); c0 = await ev("__editor.footprint('chair-terrace-1')"); await setsz('szW', '1.00'); c1 = await ev("__editor.footprint('chair-terrace-1')")
        check('rotated (90) chair: width grows along world y', (c1[3] - c1[1]) > (c0[3] - c0[1]) * 1.5 and abs((c1[2] - c1[0]) - (c0[2] - c0[0])) < .02, [c0, c1])
        await ev("__editor.select({kind:'item', id:'nightstand-b2-w'})"); fw0 = await ev("(() => { const f = __editor.footprint('nightstand-b2-w'); return f[2] - f[0]; })()")
        await setsz('szW', str(round(await ev("+document.getElementById('szW').value") * 1.5, 2))); fw1 = await ev("(() => { const f = __editor.footprint('nightstand-b2-w'); return f[2] - f[0]; })()")
        check('nightstand footprint follows resize', abs(fw1 / fw0 - 1.5) < .03, [fw0, fw1])
        await ev("document.getElementById('szLock').click()"); await ev("__editor.select({kind:'item', id:'curtain-b1-n'})"); await setsz('szW', '1.00')
        rz = (await itm('curtain-b1-n')).get('resize'); check('keep proportions writes only finite numbers', rz is None or all(isinstance(x, (int, float)) and 0 < x < 5 for x in rz), rz)
        await ev("document.getElementById('szLock').click()")
        for _ in range(30):
            if await ev("__editor.describe()") == d0: break
            await ev("__editor.undo()")
        rz = [await itm(i) for i in ['laundry', 'cupboard-office', 'product']]; check('undo clears size edits', all('resize' not in x for x in rz) and (await itm('laundry'))['depth'] == .78)
        # persistence
        await load(); check('edits persist per device', await ev("__editor.plan.items.find(i => i.id === 'wardrobe-b2').to") == 4.6 and await ev("__editor.plan.walls.find(w => w.id === 'w-b2-east').from[0]") == 5.75)
        await pg.click('#move'); await pg.click('#resetPlan'); check('reset to published', await ev("__editor.describe().length") == 0)
        await load(); check('reset persists', await ev("__editor.describe().length") == 0)
        # saved edits carry the published value they replaced; stale ones are dropped
        pb = await ev("__editor.plan.items.find(i => i.id === 'vanity-bath').basins"); PK, BK = 'palace1-plan-patch-v1', 'palace1-plan-base-v1'
        async def seed(base):
            await pg.evaluate("a => { localStorage.setItem('palace1-plan-patch-v1', JSON.stringify({ items: { set: { 'vanity-bath': { basins: 3 } }, unset: {}, add: [], remove: [] } })); a[0] ? localStorage.setItem('palace1-plan-base-v1', JSON.stringify({ items: { 'vanity-bath': { basins: a[1] } } })) : localStorage.removeItem('palace1-plan-base-v1'); }", [base is not None, base])
        bs = "__editor.plan.items.find(i => i.id === 'vanity-bath').basins"; toast = "document.body.textContent"
        await seed(pb); await load(); check('saved edit with unchanged base is applied', await ev(bs) == 3 and 'dropped' not in await ev(toast) and 'override' not in await ev(toast))
        await seed(pb + 1); await load(); check('saved edit with changed base is dropped, with notice', await ev(bs) == pb and 'Plan file changed: 1 saved edit on this device was dropped.' in await ev(toast) and await ev(f"localStorage.getItem('{PK}')") is None, await ev(toast))
        await seed(None); await load(); check('legacy saved edit (no base) is applied, with notice', await ev(bs) == 3 and 'overrides the plan file. Edit plan → Reset to published drops it.' in await ev(toast), await ev(toast))
        async def seed2(patch, base):
            await pg.evaluate("a => { localStorage.setItem('palace1-plan-patch-v1', JSON.stringify(a[0])); localStorage.setItem('palace1-plan-base-v1', JSON.stringify(a[1])); }", [patch, base])
        pm = await ev("structuredClone(__editor.plan.meta)"); pv = await ev("structuredClone(__editor.plan.views)")
        sty = dict(pm['style'], floorTint='#808080'); sm = dict(pm, style=sty, north=pm['north'] + 5)
        await seed2({'meta': sm}, {'meta': dict(pm, north=pm['north'] + 5)}); await load()
        check('saved meta.style kept, plan-file change in another meta key wins, with notice', await ev("__editor.plan.meta.style.floorTint") == '#808080' and await ev("__editor.plan.meta.north") == pm['north'] and 'dropped' in await ev(toast), await ev("__editor.plan.meta.north"))
        vw = dict(pv); vw['top'] = dict(pv['top'], fov=33)
        await seed2({'views': vw}, {'views': dict(pv, overview=dict(pv['overview'], fov=99))}); await load()
        check('saved views with a stale base are dropped, with notice', await pg.evaluate("v => JSON.stringify(__editor.plan.views) === JSON.stringify(v)", pv) and 'dropped' in await ev(toast))
        await pg.click('#move'); await pg.click('#resetPlan'); check('reset clears patch and base', await ev(f"localStorage.getItem('{PK}') === null && localStorage.getItem('{BK}') === null"))
        check('no page errors', not errs, errs[:5])
        await b.close()
    sys.exit(1 if fails else 0)
asyncio.run(main())
