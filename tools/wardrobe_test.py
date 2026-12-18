"""Functional test of the Wardrobe mode. Usage: python3 tools/wardrobe_test.py <url> [screenshot-dir]  (exit 1 on failure)"""
import asyncio, sys, os
from playwright.async_api import async_playwright
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from launch import launch
MIN_W = .30
async def main():
    fails = []
    def check(name, ok, extra=''):
        print(('ok   ' if ok else 'FAIL ') + name + (' — ' + str(extra) if extra != '' else ''), flush=True)
        if not ok: fails.append(name)
    shots = sys.argv[2] if len(sys.argv) > 2 else None
    if shots: os.makedirs(shots, exist_ok=True)
    async def ready(pg):
        await pg.wait_for_selector('#loader[hidden]', state='attached', timeout=240000); await pg.wait_for_function('window.__assetsReady !== false', timeout=240000); await pg.evaluate("__loadMode('wardrobe')")
    async with async_playwright() as p:
        b = await launch(p); errs = []
        ctx = await b.new_context(viewport={'width': 1440, 'height': 900}); pg = await ctx.new_page(); ev = pg.evaluate
        pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' and '404' not in m.text else None); pg.on('pageerror', lambda e: errs.append('PAGE: ' + str(e)))
        await pg.goto(sys.argv[1]); await ready(pg)
        st = lambda: ev('__wardrobe.state()')
        wsum = lambda s: sum(x['w'] for x in s['sections'])
        cnt = lambda s, t: sum(r['count'] for r in s['rows'] if r['type'] == t)
        desc0 = await ev('__editor.describe()'); tri0 = await ev('__sceneTriangles()'); cam0 = await ev('__wardrobe.cam()')
        check('closed by default', not await ev('__wardrobe.isOpen()'))
        # open, tabs
        await pg.click('#wardrobe'); await pg.wait_for_selector('#wrui:not([hidden])'); s = await st()
        check('button opens the mode on closet-b1 east', s['item'] == 'closet-b1' and s['run'] == 'east' and await pg.get_attribute('#wardrobe', 'aria-pressed') == 'true', (s['item'], s['run']))
        await pg.wait_for_function('!__wardrobe.cam().anim', timeout=20000); c = await ev('__wardrobe.cam()'); check('camera backed away: near raised, normal FOV, view offset set', c['near'] > .5 and abs(c['fov'] - cam0['fov']) < 25 and c['view'] and c['view']['enabled'], c)
        for k in ('north', 'west', 'east'):
            await pg.click(f'[data-run={k}]'); s = await st(); check(f'run tab {k}', s['run'] == k and not await pg.is_hidden('#wrRuns'))
        check('no findings at the start', not s['findings'], s['findings'])
        L0 = s['length']; check('widths add up to the run length', abs(wsum(s) - L0) < .002, (wsum(s), L0))
        # add each part type into an emptied section
        await ev('__wardrobe.select(2)'); s = await st()
        for _ in s['sections'][2]['parts']: await ev('__wardrobe.select(2, 0)'); await ev('__wardrobe.remove()')
        s = await st(); check('section emptied (delete)', len(s['sections'][2]['parts']) == 0)
        for t, key, per in (('shelf', 'shelfM', 'w'), ('rail', 'hangingM', 'w'), ('drawer', 'drawers', 1), ('tray', 'trays', 1), ('shoe', 'shoePairs', 'pairs'), ('basket', 'baskets', 1)):
            a = await st(); await pg.click(f'[data-add={t}]'); c = await st(); ps = c['sections'][2]['parts']
            d = c['totals'][key] - a['totals'][key]
            check(f'add {t}: part, total and list count', len(ps) == len(a['sections'][2]['parts']) + 1 and ps[-1]['type'] == t and d > 0 and cnt(c, t) == cnt(a, t) + 1, (ps[-1], d))
        s = await st(); check('no error findings after adds', not [f for f in s['findings'] if f['level'] == 'error'], s['findings'])
        # move: z changes, clamped
        i = next(k for k, q in enumerate(s['sections'][2]['parts']) if q['type'] == 'shelf')
        await ev(f'__wardrobe.movePart(2, {i}, 1.0)'); q = (await st())['sections'][2]['parts'][i]; check('movePart sets z', abs(q['z'] - 1.0) < 1e-9, q)
        await ev(f'__wardrobe.movePart(2, {i}, 99)'); q = (await st())['sections'][2]['parts'][i]; check('movePart clamps at the top board (2.55)', abs(q['z'] - 2.55) < 1e-6, q)
        await ev(f'__wardrobe.movePart(2, {i}, -5)'); q = (await st())['sections'][2]['parts'][i]; check('movePart clamps at the floor', q['z'] == 0, q)
        n = len((await st())['sections'][2]['parts']); await ev(f'__wardrobe.select(2, {i})'); await pg.click('#wrDel'); check('delete part', len((await st())['sections'][2]['parts']) == n - 1)
        # bad edit shows a finding: rail with only 0.26 hanging space under it
        s = await st(); j = next(k for k, q in enumerate(s['sections'][2]['parts']) if q['type'] == 'rail'); await ev(f'__wardrobe.movePart(2, {j}, 0.5)'); s = await st()
        check('low rail gives a hanging-space finding', any('hanging space' in f['text'] for f in s['findings']), s['findings']); check('finding is listed in the panel', 'hanging space' in await pg.inner_text('#wrFind'))
        # dividers
        s = await st(); tot = wsum(s)
        check('resizeDivider +0.05', await ev('__wardrobe.resizeDivider(0, 0.05)') and abs(wsum(await st()) - tot) < 1e-6)
        await ev('__wardrobe.resizeDivider(0, -9)'); s = await st(); check('resizeDivider stops at MIN_W and keeps the sum', abs(s['sections'][0]['w'] - MIN_W) < 1e-9 and all(x['w'] >= MIN_W - 1e-9 for x in s['sections']) and abs(wsum(s) - tot) < 1e-6, [x['w'] for x in s['sections']])
        await ev('__wardrobe.resizeDivider(2, 9)'); s = await st(); check('resizeDivider other side respects MIN_W', abs(s['sections'][3]['w'] - MIN_W) < 1e-9 and abs(wsum(s) - tot) < 1e-6, [x['w'] for x in s['sections']])
        # split / merge, setW
        await ev('__wardrobe.select(1)'); ids0 = [x['id'] for x in (await st())['sections']]; await ev('__wardrobe.select(2)'); w2 = (await st())['sections'][2]['w']
        await pg.click('#wrSplit'); s = await st(); ids = [x.get('id') for x in s['sections']]
        check('split: one more section, unique ids, same sum', len(ids) == len(ids0) + 1 and len(set(ids)) == len(ids) and abs(wsum(s) - tot) < 1e-6, ids)
        await ev('__wardrobe.select(2)'); await pg.click('#wrMerge'); s = await st(); ids = [x.get('id') for x in s['sections']]
        check('merge: back to the same count, unique ids, same sum', len(ids) == len(ids0) and len(set(ids)) == len(ids) and abs(wsum(s) - tot) < 1e-6, ids)
        await ev('__wardrobe.select(1)'); await ev('__wardrobe.setW(0.65)'); s = await st(); check('setW sets the width, neighbour takes the rest', abs(s['sections'][1]['w'] - .65) < 1e-9 and abs(wsum(s) - tot) < 1e-6, [x['w'] for x in s['sections']])
        await ev('__wardrobe.setW(0.01)'); s = await st(); check('setW clamps at MIN_W', abs(s['sections'][1]['w'] - MIN_W) < 1e-9, s['sections'][1]['w'])
        await ev('__wardrobe.select(2)'); await ev('__wardrobe.copyAll()'); s = await st(); check('copy interior to all', all(x['parts'] == s['sections'][2]['parts'] for x in s['sections']))
        # undo / redo (buttons and keys)
        a = await st(); await pg.click('[data-add=shelf]'); c = await st(); check('add shelf for undo', len(c['sections'][2]['parts']) == len(a['sections'][2]['parts']) + 1)
        await pg.click('#wrUndoB'); u = await st(); check('Undo button restores the section', u['sections'] == a['sections'])
        await pg.click('#wrRedoB'); r = await st(); check('Redo button re-applies the shelf', r['sections'] == c['sections'])
        await pg.keyboard.press('Control+z'); check('Ctrl+Z undoes inside the mode', (await st())['sections'] == a['sections'])
        # changes summary is one short readable line (start from the untouched plan)
        for _ in range(120):
            if await ev('__editor.describe()') == desc0: break
            await ev('__editor.undo()')
        await ev('__wardrobe.run("east")')
        await ev('__wardrobe.movePart(0, 3, 2.30)'); lines = await ev('__editor.describe()'); mine = [l for l in lines if l not in desc0]
        check('Copy changes: short readable lines', 0 < len(mine) <= 6 and all(l.startswith('closet-b1') and len(l) < 200 and '{' not in l for l in mine), mine)
        # mouse: click does not move a part, drag moves it on the 0.05 grid
        await ev('__editor.undo()'); await ev('__wardrobe.select(0)'); s = await st(); ps = s['sections'][0]['parts']; k25 = next(k for k, q in enumerate(ps) if q['type'] == 'shelf' and abs(q['z'] - 2.25) < 1e-9)
        await pg.locator(f'.wr-hit[data-s="0"][data-p="{k25}"]').scroll_into_view_if_needed()
        hit = await pg.eval_on_selector(f'.wr-hit[data-s="0"][data-p="{k25}"]', 'e=>{const r=e.getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]}'); sc = await ev('__wardrobe.scale')
        await pg.mouse.move(*hit); await pg.mouse.down(); await pg.mouse.up(); check('a click leaves the shelf where it is', (await st())['sections'][0]['parts'][k25]['z'] == 2.25)
        await pg.mouse.move(*hit); await pg.mouse.down(); await pg.mouse.move(hit[0], hit[1] + 6, steps=3); await pg.mouse.move(hit[0], hit[1] - .05 * sc * 1000, steps=5); await pg.mouse.up()
        z = (await st())['sections'][0]['parts'][k25]['z']; check('drag moves the shelf to the 0.05 grid (2.30)', abs(z - 2.30) < 1e-6, z); await ev('__editor.undo()')
        # reviewer 1: depth change keeps widths on the east / west lengths; Fit widths repairs a mismatch
        await ev('__wardrobe.run("east")'); L0 = (await st())['length']; await ev('__wardrobe.run("north")'); await ev('__wardrobe.setField("depth", 0.4)'); await ev('__wardrobe.run("east")'); s = await st()
        check('north depth .30 → .40 rescales the east run to its new length', abs(s['length'] - (L0 - .10)) < .002 and abs(wsum(s) - s['length']) < .002 and not [f for f in s['findings'] if f['level'] == 'error'], (L0, s['length'], wsum(s)))
        await ev('__editor.undo()'); s = await st(); check('undo restores the east widths', abs(wsum(s) - s['length']) < .002 and abs(s['length'] - L0) < .002)
        await ev("__editor.edit(() => { __editor.plan.items.find(i => i.id === 'closet-b1').sides.east.sections[0].w += 0.1; }, { item: 'closet-b1' })"); s = await st()
        check('width mismatch shows an error finding', any('add up' in f['text'] for f in s['findings']), s['findings']); check('Fit widths button shown', not await pg.is_hidden('#wrFit'))
        await ev('__wardrobe.run("north")'); s = await st(); check('other run shows the finding with its run name', 'East run' in await pg.inner_text('#wrFind') and any(f['run'] == 'east' for f in s['findings']))
        await ev('__wardrobe.run("east")'); await pg.click('#wrFit'); s = await st(); check('Fit widths repairs it and hides the button', abs(wsum(s) - s['length']) < .002 and await pg.is_hidden('#wrFit') and not s['findings'], (wsum(s), s['length']))
        await ev('__editor.undo()'); await ev('__editor.undo()')
        # reviewer 2: empty sections and stale selection do not throw
        n0 = len(errs); await ev("__editor.edit(() => { __editor.plan.items.find(i => i.id === 'closet-b1').sides.east.sections = []; }, { item: 'closet-b1' })"); await pg.wait_for_timeout(200)
        check('run with sections: [] is shown without errors', 'no sections' in await pg.inner_text('#wrFind') and len(errs) == n0, errs[n0:]); await ev('__editor.undo()'); check('undo brings the run back', len((await st())['sections']) == 4)
        # reviewer 3: deleting the open wardrobe moves the mode to another one
        await ev('__wardrobe.open("wardrobe-corridor")'); await pg.wait_for_timeout(300)
        await ev("__editor.edit(() => { const l = __editor.plan.items, i = l.findIndex(x => x.id === 'wardrobe-corridor'); l.splice(i, 1); }, { item: 'wardrobe-corridor' })"); s = await st()
        check('deleted wardrobe: mode switches to another one, selection reset', await ev('__wardrobe.isOpen()') and s['item'] != 'wardrobe-corridor' and s['selected']['part'] is None, s['item'])
        await ev('__editor.undo()')
        # wardrobe-b2: doors gone while open, door leaf hidden, back after close
        await ev('__wardrobe.open("wardrobe-b2")'); await pg.wait_for_timeout(500); tri1 = await ev('__sceneTriangles()'); s = await st()
        check('wardrobe-b2: no run tabs', await pg.is_hidden('#wrRuns') and s['item'] == 'wardrobe-b2' and len(s['sections']) == 3)
        check('wardrobe-b2: doors gone while open', tri1 < tri0, (tri0, tri1)); check('wardrobe-b2: door leaf in front is hidden', await ev('__wardrobe.leavesHidden()') > 0)
        if shots: await pg.screenshot(path=f'{shots}/b2.png')
        await ev('__wardrobe.open("closet-b1")'); check('closet: no leaf hidden', await ev('__wardrobe.leavesHidden()') == 0)
        await ev('__wardrobe.open("wardrobe-b2")'); await pg.keyboard.press('Escape'); await pg.wait_for_timeout(300)
        check('Esc closes', not await ev('__wardrobe.isOpen()') and await pg.get_attribute('#wardrobe', 'aria-pressed') == 'false'); check('doors back after close', await ev('__sceneTriangles()') == tri0); check('leaf visible again', await ev('__wardrobe.leavesHidden()') == 0)
        await pg.wait_for_function('!__wardrobe.cam().anim', timeout=20000); await pg.wait_for_timeout(600); c = await ev('__wardrobe.cam()')
        check('near, FOV and view offset restored on close', c['near'] == cam0['near'] and c['fov'] in (42, 62) and not (c['view'] and c['view']['enabled']), (cam0['near'], c['near'], cam0['fov'], c['fov'], c['view']))
        # entrance wardrobe: listed with the other three, doors, open bay, bench, hooks, door split
        opts = await pg.eval_on_selector_all('#wrItem option', 'es => es.map(e => e.value)')
        check('the list has all four real wardrobes', all(i in opts for i in ('closet-b1', 'wardrobe-b2', 'wardrobe-corridor', 'wardrobe-entrance')), opts)
        await ev('__wardrobe.open("wardrobe-entrance")'); await pg.wait_for_timeout(500); s = await st(); tri2 = await ev('__sceneTriangles()')
        check('entrance: 3 sections, bench bay open, widths add up, no findings', s['item'] == 'wardrobe-entrance' and len(s['sections']) == 3 and s['sections'][0].get('open') and abs(wsum(s) - s['length']) < .002 and not s['findings'], (len(s['sections']), s['findings']))
        check('entrance: bench and hooks in the parts list', cnt(s, 'bench') == 1 and cnt(s, 'hooks') == 1 and s['totals']['benches'] == 1, s['totals'])
        check('entrance: doors gone while open', tri2 < tri0, (tri0, tri2)); check('entrance: Open bay and Door split controls shown', not await pg.is_hidden('#wrOpenRow') and not await pg.is_hidden('#wrSplitRow'))
        if shots: await pg.screenshot(path=f'{shots}/entrance.png')
        await ev('__wardrobe.select(1)'); await pg.check('#wrOpen'); s = await st(); check('Open bay checkbox sets open on the section', s['sections'][1].get('open') is True and await ev("__editor.describe()") != desc0)
        await pg.uncheck('#wrOpen'); s = await st(); check('unchecking removes the key', 'open' not in s['sections'][1])
        a = await st(); await pg.click('[data-add=bench]'); await pg.click('[data-add=hooks]'); c = await st(); ps = c['sections'][1]['parts']
        check('add bench and hooks: parts, list rows, totals', ps[-2]['type'] == 'bench' and ps[-1]['type'] == 'hooks' and cnt(c, 'bench') == cnt(a, 'bench') + 1 and cnt(c, 'hooks') == cnt(a, 'hooks') + 1 and c['totals']['hooks'] == a['totals']['hooks'] + 1, (ps[-2:], c['totals']))
        await ev('__wardrobe.setField("split", 1.9)'); it = await ev("__editor.plan.items.find(i => i.id === 'wardrobe-entrance').doorSplit"); s = await st(); check('Door split field sets doorSplit, widths still add up', it == 1.9 and abs(wsum(s) - s['length']) < .002, it)
        await pg.fill('#wrSplitZ', ''); await pg.dispatch_event('#wrSplitZ', 'change'); check('empty Door split removes it', await ev("__editor.plan.items.find(i => i.id === 'wardrobe-entrance').doorSplit") is None)
        await ev('__wardrobe.setField("split", 1.75)'); await ev('__wardrobe.select(0)'); await ev('__wardrobe.toggleSideOpen(false)'); check('side panel can be put back', 'sideOpen' not in (await st())['sections'][0])
        for _ in range(120):
            if await ev('__editor.describe()') == desc0: break
            await ev('__editor.undo()')
        await ev('__wardrobe.close()'); await pg.wait_for_timeout(300); check('entrance: doors back after close, plan as before', await ev('__sceneTriangles()') == tri0 and await ev('__editor.describe()') == desc0)
        # Start interior: a hinged wardrobe and a closet in the old array form, both without sections
        await ev("__editor.edit(() => { __editor.plan.items.push({ id: 'tmp-wd', type: 'wardrobe', wall: 'w-south', side: 'N', depth: 0.6, height: 2.6, doors: 3, from: 1.0, to: 2.5 }, { id: 'tmp-cl', type: 'walkInCloset', room: 'closet1', unitDepth: 0.45, sides: { east: [{ to: 1.2, type: 'single' }, { to: 2.78, type: 'double' }], north: true, west: [{ depth: 0.3, from: 0.5 }] } }); })")
        await ev('__wardrobe.open("tmp-wd")'); await pg.wait_for_timeout(400); s = await st(); opts = await pg.eval_on_selector_all('#wrItem option', 'es => es.map(e => e.value)')
        check('item without sections is listed and shows Start interior', s['empty'] and 'tmp-wd' in opts and 'tmp-cl' in opts and not await pg.is_hidden('#wrEmpty'), (s['empty'], opts))
        n0 = len(errs); await ev('__wardrobe.printPrepare()'); await ev('__wardrobe.printDone()'); check('empty item: Print disabled, printPrepare does not throw', await pg.is_disabled('#wrPrint') and len(errs) == n0, errs[n0:])
        await pg.click('#wrStart'); s = await st(); check('Start interior (hinged): one section per door, a rail and a shelf each, widths add up, no findings', not s['empty'] and len(s['sections']) == 3 and all([p['type'] for p in x['parts']] == ['rail', 'shelf'] for x in s['sections']) and abs(wsum(s) - s['length']) < .002 and not s['findings'], s['sections'])
        check('Start interior hides the button', await pg.is_hidden('#wrEmpty')); await ev('__editor.undo()'); s = await st(); check('undo returns to the empty state', s['empty'])
        await ev('__wardrobe.open("tmp-cl")'); await pg.wait_for_timeout(400); s = await st(); check('closet in the old array form is listed as empty', s['empty'])
        await pg.click('#wrStart'); await pg.wait_for_timeout(300); s = await st(); rs = await pg.eval_on_selector_all('#wrRuns button', 'es => es.map(e => e.dataset.run)')
        check('Start interior (closet): east, north and west runs, widths add up, no errors', sorted(rs) == ['east', 'north', 'west'] and not [f for f in s['findings'] if f['level'] == 'error'], (rs, s['findings']))
        await ev('__wardrobe.run("east")'); s = await st(); check('closet east bays kept as 2 sections (one with 2 rails)', len(s['sections']) == 2 and [p['type'] for p in s['sections'][1]['parts']].count('rail') == 2 and abs(wsum(s) - s['length']) < .002, s['sections'])
        await ev('__wardrobe.close()')
        for _ in range(120):
            if await ev('__editor.describe()') == desc0 and not await ev("__editor.plan.items.some(i => i.id.startsWith('tmp-'))"): break
            await ev('__editor.undo()')
        check('temporary wardrobes gone, plan as before', not await ev("__editor.plan.items.some(i => i.id.startsWith('tmp-'))") and await ev('__editor.describe()') == desc0)
        # whole run (four corners) inside the free part of the view, every run
        async def whole(pg_, tag):
            for it, k in (('closet-b1', 'east'), ('closet-b1', 'north'), ('closet-b1', 'west'), ('wardrobe-b2', None), ('wardrobe-corridor', None), ('wardrobe-entrance', None)):
                await pg_.evaluate('([a, b]) => __wardrobe.open(a, b || undefined)', [it, k]); await pg_.wait_for_function('!__wardrobe.cam().anim', timeout=20000); await pg_.wait_for_timeout(300)
                c = await pg_.evaluate('__wardrobe.cam()'); x0, y0, x1, y1 = c['free']
                check(f'{tag} {it} {k or ""}: whole run inside the free view', all(x0 - 1 <= x <= x1 + 1 and y0 - 1 <= y <= y1 + 1 for x, y in c['corners']), (c['corners'], c['free']))
                if shots: await pg_.screenshot(path=f'{shots}/{tag}-{it}-{k or "run"}.png')
        await whole(pg, 'desk')
        await ev('__wardrobe.open("closet-b1", "east")')
        # Esc is left alone for an input outside the panel
        await ev('__wardrobe.open("closet-b1")'); await ev("(() => { const i = document.createElement('input'); i.id = 'tmpin'; document.body.append(i); i.focus(); })()"); await pg.keyboard.press('Escape'); check('Esc in an outside text field does not close', await ev('__wardrobe.isOpen()')); await ev("document.getElementById('tmpin').remove()")
        # print
        await ev('__wardrobe.printPrepare()'); await pg.emulate_media(media='print'); await pg.set_viewport_size({'width': 1047, 'height': 700}); await pg.wait_for_timeout(300)
        h = await ev('[...document.querySelectorAll(".wrp-page")].map(e => Math.round(e.getBoundingClientRect().height))')
        check('print: 3 run pages + one totals page, totals and list fit one A4 page', len(h) == 4 and h[-1] < 718, h)
        await pg.emulate_media(media='screen'); await pg.set_viewport_size({'width': 1440, 'height': 900}); await ev('__wardrobe.printDone()'); check('print leaves no leftover', await ev('document.getElementById("wrprint").innerHTML') == '' and not await ev('document.body.classList.contains("wr-printing")'))
        # resize with the panel open re-aims
        c0 = await ev('__wardrobe.cam().p'); await pg.set_viewport_size({'width': 1100, 'height': 800}); await pg.wait_for_timeout(1500); c1 = await ev('__wardrobe.cam().p')
        check('window resize re-aims the camera', max(abs(x - y) for x, y in zip(c0, c1)) > .005, (c0, c1)); await pg.set_viewport_size({'width': 1440, 'height': 900})
        # exclusion
        await pg.click('#walk'); check('Walk closes the mode', not await ev('__wardrobe.isOpen()') and await ev('__walk.on'))
        await pg.click('#wardrobe'); check('Wardrobe switches Walk off', await ev('__wardrobe.isOpen()') and not await ev('__walk.on'))
        await pg.click('#move'); check('Edit plan closes the mode', not await ev('__wardrobe.isOpen()'))
        await pg.click('#wardrobe'); check('Wardrobe switches Edit plan off', await ev('__wardrobe.isOpen()') and await pg.get_attribute('#move', 'aria-pressed') == 'false')
        await ev("__loadMode('elec')"); await pg.click('#electrical'); check('Electrical closes the mode', not await ev('__wardrobe.isOpen()') and await ev('__elec.on'))
        await ev("document.getElementById('wardrobe').click()"); check('Wardrobe switches Electrical off', await ev('__wardrobe.isOpen()') and not await ev('__elec.on'))
        await pg.click('#wcut'); check('Cut closes the mode', not await ev('__wardrobe.isOpen()')); await pg.click('#wfull')
        await ev("document.getElementById('wardrobe').click()"); await pg.click('#photo'); await pg.wait_for_timeout(500); check('Photo closes the mode', not await ev('__wardrobe.isOpen()') and await ev('__photo.on')); await pg.click('#photo'); await pg.wait_for_timeout(800)
        # leave the plan as it was
        left = await ev('__editor.describe()'); check('plan unchanged at the end', left == desc0, left)
        check('no console errors', not errs, errs[:3])
        # phone
        ph = await b.new_context(viewport={'width': 390, 'height': 844}); q = await ph.new_page(); perr = []; q.on('pageerror', lambda e: perr.append(str(e)))
        await q.goto(sys.argv[1]); await ready(q); await q.click('#menuBtn'); await q.click('#wardrobe'); await q.wait_for_selector('#wrui:not([hidden])'); await q.wait_for_timeout(800)
        box = await q.eval_on_selector('#wrui', 'e=>{const r=e.getBoundingClientRect();return [r.x,r.y,r.width,r.height]}'); dr = await q.eval_on_selector('#wrDraw', 'e=>{const r=e.getBoundingClientRect();return [r.y,r.bottom]}')
        check('phone: opens as a bottom sheet', box[2] >= 389 and box[1] > 300 and dr[1] - dr[0] > 150, (box, dr))
        ov = await q.evaluate('[...document.querySelectorAll(".toast-banner,.local-badge")].filter(e => !e.hidden).map(e => { const r = e.getBoundingClientRect(), d = document.getElementById("wrDraw").getBoundingClientRect(); return r.bottom > d.top && r.top < d.bottom && r.right > d.left && r.left < d.right; })')
        check('phone: toast and badge do not cover the drawing', not any(ov), ov)
        if shots: await q.screenshot(path=f'{shots}/phone.png')
        await q.wait_for_function('!__wardrobe.cam().anim', timeout=20000); c = await q.evaluate('__wardrobe.cam()'); x0, y0, x1, y1 = c['free']
        check('phone closet east: whole run inside the free view', all(x0 - 1 <= x <= x1 + 1 and y0 - 1 <= y <= y1 + 1 for x, y in c['corners']), (c['corners'], c['free']))
        check('phone: no page errors', not perr, perr[:3])
        # first click on a fresh page, no __loadMode: the lazy loader imports the module and then opens the mode
        fc = await b.new_context(viewport={'width': 1440, 'height': 900}); f = await fc.new_page(); ferr = []; f.on('pageerror', lambda e: ferr.append(str(e)))
        await f.goto(sys.argv[1]); await f.wait_for_selector('#loader[hidden]', state='attached', timeout=240000); await f.wait_for_function('window.__assetsReady !== false', timeout=240000)
        check('first click: module not loaded yet', not await f.evaluate('!!window.__wardrobe || !!window.__elec'))
        await f.click('#wardrobe'); await f.wait_for_selector('#wrui:not([hidden])', timeout=30000); check('first click on Wardrobe opens it', await f.evaluate('__wardrobe.isOpen()'))
        await f.click('#electrical'); await f.wait_for_function('window.__elec && __elec.on', timeout=30000); check('first click on Electrical opens it and closes Wardrobe', await f.evaluate('__elec.on && !__wardrobe.isOpen()'))
        check('first click: no page errors', not ferr, ferr[:3])
        await b.close()
    print('\n%d failed' % len(fails) if fails else '\nall ok'); sys.exit(1 if fails else 0)
asyncio.run(main())
