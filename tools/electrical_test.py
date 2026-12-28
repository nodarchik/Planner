"""Functional test of the Electrical plan mode. Usage: python3 tools/electrical_test.py <url> [screenshot-dir]  (exit 1 on failure)"""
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
    async with async_playwright() as p:
        b = await launch(p); errs = []
        ctx = await b.new_context(viewport={'width': 1600, 'height': 900}); pg = await ctx.new_page(); ev = pg.evaluate
        pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' and '404' not in m.text else None); pg.on('pageerror', lambda e: errs.append('PAGE: ' + str(e)))
        await pg.goto(sys.argv[1]); await pg.wait_for_selector('#loader[hidden]', state='attached', timeout=240000); await pg.wait_for_function('window.__assetsReady !== false', timeout=240000); await pg.evaluate("__loadMode('elec')")
        plan = await ev('JSON.parse(JSON.stringify(__editor.plan))'); items = plan['items']
        n_sock = sum(i['type'] == 'socket' for i in items); n_sw = sum(i['type'] == 'switch' for i in items); n_light = sum(i['type'] in ('light', 'sconce') for i in items)
        doors = sum(1 for w in plan['walls'] for o in w.get('openings', []) if o.get('leaf') and o['leaf'].get('switch') is not False)
        check('off by default', not await ev('__elec.on'))
        await pg.click('#electrical'); await pg.wait_for_selector('#elecui:not([hidden])')
        check('open', await ev('__elec.on') and await pg.get_attribute('#electrical', 'aria-pressed') == 'true')
        async def loaded():
            await pg.wait_for_selector('#loader[hidden]', state='attached', timeout=240000); await pg.wait_for_function('window.__assetsReady !== false', timeout=240000)
        async def switch(l):  # reloads the page; the mode that was open comes back
            async with pg.expect_navigation(): await pg.click(f'#elecui [data-lang={l}]')
            await loaded(); await pg.wait_for_selector('#elecui:not([hidden])', timeout=60000)
        legend = lambda: pg.inner_text('#elegend h3')
        check('language follows an English browser', await ev('__elec.lang()') == 'en' and (await legend()).strip().lower() == 'legend', await legend())
        await switch('ka'); check('KA switch', await ev('__elec.lang()') == 'ka' and 'პირობითი' in await legend(), await legend())
        check('Georgian room name in the schedule', 'აბაზანა' in await pg.inner_text('#esched'))
        await pg.reload(); await loaded(); await pg.click('#electrical'); await pg.wait_for_selector('#elecui:not([hidden])')
        check('language survives a reload', await ev('__elec.lang()') == 'ka' and 'პირობითი' in await legend())
        await switch('en'); check('EN switch changes the legend back', (await legend()).strip().lower() == 'legend' and 'Bathroom' in await pg.inner_text('#esched'))
        c = await ev('__elec.counts()'); t = c['total']
        check('socket count matches the plan file', t['sockets'] == n_sock, (t['sockets'], n_sock))
        check('switch count = items + door switches', t['switches'] == n_sw + doors, (t['switches'], n_sw, doors))
        check('light count >= light + sconce items', t['lights'] >= n_light, (t['lights'], n_light))
        check('rooms add up to the total', sum(r['sockets'] for r in c['rooms'].values()) == t['sockets'])
        await pg.wait_for_function('document.querySelectorAll("#ezoom .esym").length > 50')
        check('symbols drawn', await ev('document.querySelectorAll("#ezoom .esym.socket").length') == n_sock)
        if shots: await pg.screenshot(path=f'{shots}/elec_plan.png')
        # add / remove through the hook
        i0 = await ev("__elec.add('socket', 1.5, 0.0, { kind: 'single' })"); check('add socket (hook)', i0 is not None and (await ev('__elec.counts().total.sockets')) == n_sock + 1, i0)
        it = await ev(f"__editor.plan.items.find(i => i.id === '{i0}')"); check('new socket on the north wall face', it['wall'] == 'w-north' and it['side'] == 'S' and it['kind'] == 'single', it)
        check('far from any wall is refused', await ev("__elec.add('socket', 1.5, 1.5)") is None)
        l0 = await ev("__elec.add('light', 1.0, 1.0, { sym: 'down' })"); check('add light (hook)', l0 is not None and (await ev('__elec.counts().total.lights')) == t['lights'] + 1, l0)
        check('remove light', await ev(f"__elec.remove('{l0}')") and (await ev('__elec.counts().total.lights')) == t['lights'])
        await ev('__editor.undo()'); await ev('__editor.undo()'); await ev('__editor.undo()'); await ev('__editor.undo()')
        # real click: + Socket then click near the bedroom 1 north wall
        await pg.click('[data-tool=socket]'); x, y = await ev('__elec.screen(1.0, 0.05)'); await pg.mouse.click(x, y)
        check('add socket (click)', (await ev('__elec.counts().total.sockets')) == n_sock + 1)
        sid = await ev('__elec.sel'); await pg.click('[data-tool=select]')
        # drag it along the wall
        x0, y0 = await ev('__elec.screen(1.0, -0.15)'); x1, y1 = await ev('__elec.screen(2.0, -0.15)')
        await pg.mouse.move(x0, y0); await pg.mouse.down(); await pg.mouse.move((x0 + x1) / 2, y1, steps=4); await pg.mouse.move(x1, y1, steps=4); await pg.mouse.up()
        it = await ev(f"__editor.plan.items.find(i => i.id === '{sid}')"); check('drag slides along the wall', it and abs(it['from'] - 2.0) < .1 and it['wall'] == 'w-north', it)
        await ev('__editor.undo()'); it = await ev(f"__editor.plan.items.find(i => i.id === '{sid}')"); check('undo drag', it and abs(it['from'] - 1.0) < .1, it)
        await ev('__editor.undo()'); check('undo add', (await ev('__elec.counts().total.sockets')) == n_sock)
        # keyboard undo inside the mode
        await ev("__elec.add('socket', 1.5, 0.0)"); await pg.keyboard.press('Control+z'); check('Ctrl+Z undoes inside the mode', (await ev('__elec.counts().total.sockets')) == n_sock)
        # deleting a light drops it from every switch ctrl
        lid = await ev("__editor.plan.items.filter(i => i.type === 'switch').flatMap(i => i.ctrl || []).find(id => __editor.plan.items.some(l => l.id === id && l.type === 'light'))"); before = await ev(f"__editor.plan.items.filter(i => (i.ctrl || []).includes('{lid}')).length"); await ev(f"__elec.remove('{lid}')")
        check('delete light removes it from switch ctrl', before > 0 and await ev(f"__editor.plan.items.filter(i => (i.ctrl || []).includes('{lid}')).length") == 0, before); await ev('__editor.undo()')
        check('undo restores the light and its link', await ev(f"__editor.plan.items.filter(i => (i.ctrl || []).includes('{lid}')).length") == before)
        # 3D plate checkbox
        await ev("__elec.select('sock-kit-coffee')"); await pg.uncheck('#esel input[data-k=plate]'); check('plate box unticked writes plate:false', (await ev("__editor.plan.items.find(i => i.id === 'sock-kit-coffee').plate")) is False)
        await ev("__elec.select('sock-kit-coffee')"); await pg.check('#esel input[data-k=plate]'); check('plate box ticked removes the key', await ev("'plate' in __editor.plan.items.find(i => i.id === 'sock-kit-coffee')") is False); await ev('__editor.undo()'); await ev('__editor.undo()')
        # door switch delete
        d = await ev("__elec.entities().find(e => e.auto)"); check('door switches listed', d is not None and (await ev("__elec.entities().filter(e => e.auto).length")) == doors)
        await ev(f"__elec.remove('{d['id']}')"); _, wid, oi = d['id'].split(':'); lf = await ev(f"__editor.plan.walls.find(w => w.id === '{wid}').openings[{oi}].leaf")
        check('door switch delete sets leaf.switch false', lf.get('switch') is False and (await ev('__elec.counts().total.switches')) == n_sw + doors - 1, lf)
        await ev('__editor.undo()')
        # panel field edit
        await ev("__elec.select('sock-kit-coffee')"); await pg.fill('#esel input[data-k=h]', '1.2'); await pg.keyboard.press('Tab')
        check('panel edits h', (await ev("__editor.plan.items.find(i => i.id === 'sock-kit-coffee').h")) == 1.2); await ev('__editor.undo()')
        # print media
        await pg.emulate_media(media='print'); vis = await ev('getComputedStyle(document.getElementById("etool")).display'); check('print hides the toolbar', vis == 'none')
        w = await ev('document.getElementById("esvg").getBoundingClientRect().width'); check('print: 1 m = 20 mm', abs(w / (await ev('__elec.view && parseFloat(getComputedStyle(document.getElementById("elecui")).getPropertyValue("--ew"))')) - 20 * 96 / 25.4) < 1, w)
        await pg.emulate_media(media='screen')
        # 3D overlay: off by default, marker counts equal the 2D counts
        check('3D overlay off by default', await pg.get_attribute('#telec', 'aria-pressed') == 'false' and not await ev('__elec.count3d().switch'))
        k3 = await ev('__elec.show3d(true)'); c2 = await ev('(() => { const c = __elec.counts().total; return [c.sockets, c.switches, c.lights]; })()')
        check('3D markers equal the 2D counts', [k3.get('socket', 0) + k3.get('ip44', 0) + k3.get('tvdata', 0), k3.get('switch', 0), k3.get('light', 0)] == c2, (k3, c2))
        await ev('__elec.show3d(false)'); check('overlay off removes the markers', not await ev('__elec.count3d().switch'))
        async def settle(v):
            await pg.select_option('#view', v); f0 = await ev('window.__frames||0'); await pg.wait_for_function(f'(window.__frames||0)>{f0}+3 && window.__settled', timeout=120000, polling=300)
        await ev('__elec.close()'); await ev('__elec.show3d(true)'); await settle('kitchen'); i = await ev('__elec.info3d()'); vis = [l for l in i['labels'] if not l['hidden']]
        check('room view: current room found, other rooms dimmed', i['room'] == 'kitchenArea' and i['dimmed'] > 0, (i['room'], i['dimmed']))
        check('room view: only labels of that room show', len(vis) > 0 and all(l['room'] == i['room'] for l in vis), len(vis))
        await settle('top'); i = await ev('__elec.info3d()'); vis = [l for l in i['labels'] if not l['hidden']]
        check('top view: no current room, nothing dimmed, all markers there', i['room'] is None and i['dimmed'] == 0 and sum(v for v in (await ev('__elec.count3d()')).values() if isinstance(v, int)) == t['sockets'] + t['switches'] + t['lights'], i['room'])
        # room-only switch: second button, walk position decides the room
        check('room-only button shown while the overlay is on, off by default', await ev("!document.getElementById('telecroom').hidden") and await pg.get_attribute('#telecroom', 'aria-pressed') == 'false')
        await settle('top'); full = await ev('__elec.count3d()'); await ev("document.getElementById('walk').click()"); await ev('__walk.setPos(8.5, 2.0)')
        await pg.click('#telecroom'); await pg.wait_for_timeout(300); kc = await ev('__elec.count3d()'); ke = await ev("__elec.entities().filter(e => e.room === 'kitchenArea' && e.cat === 'socket').length")
        ks = kc.get('socket', 0) + kc.get('ip44', 0) + kc.get('tvdata', 0), full.get('socket', 0) + full.get('ip44', 0) + full.get('tvdata', 0)
        check('room-only in the kitchen: visible sockets are the kitchen\'s, fewer than the total', kc['room'] == 'kitchenArea' and ks[0] == ke and 0 < ks[0] < ks[1], (kc, ke, full))
        if shots: await pg.screenshot(path=os.path.join(shots, 'room_only_kitchen.png'))
        await ev('__walk.setPos(8.0, 5.5)'); await pg.wait_for_timeout(300); hc = await ev('__elec.count3d()')
        check('walking to the hall changes the visible set', hc['room'] != 'kitchenArea' and hc['room'] is not None and hc != kc, hc)
        await ev('__walk.setPos(8.5, 2.0)'); await pg.wait_for_timeout(300); await pg.click('#telecroom'); await pg.wait_for_timeout(300); oc = await ev('__elec.count3d()')
        check('room-only off restores all markers', {k: v for k, v in oc.items() if k != 'room'} == {k: v for k, v in full.items() if k != 'room'}, oc)
        if shots: await pg.screenshot(path=os.path.join(shots, 'room_only_off.png'))
        await ev("document.getElementById('walk').click()"); await ev('__elec.roomOnly(false)')
        await ev('__elec.show3d(false)'); check('overlay off hides the room-only button', await ev("document.getElementById('telecroom').hidden"))
        await ev('__elec.show3d(true)')
        await ev('__elec.show3d(false)'); await ev('__elec.open()'); await pg.click('#e3d'); check('3D view button closes the mode, overlay on', not await ev('__elec.on') and (await ev('__elec.count3d().switch')) > 0 and await pg.get_attribute('#telec', 'aria-pressed') == 'true'); await ev('__elec.show3d(false)'); await ev('__elec.open()')
        # Esc closes (also with a checkbox focused), but only blurs a text field
        await ev("__elec.select('sock-kit-coffee')"); await pg.focus('#esel input[data-k=note]'); await pg.keyboard.press('Escape'); check('Esc in a text field only blurs', await ev('__elec.on'))
        await pg.focus('[data-layer=lights]'); await pg.keyboard.press('Escape'); check('Esc with a checkbox focused closes', not await ev('__elec.on')); await ev('__elec.open()')
        await pg.emulate_media(media='print'); await ev('__elec.close()'); check('print with the mode closed leaves the page alone', await ev('getComputedStyle(document.getElementById("elecui")).display') == 'none' and await ev('document.head.innerHTML.includes("A3 landscape")') is False); await pg.emulate_media(media='screen'); await ev('__elec.open()')
        await pg.keyboard.press('Escape'); check('Esc closes', not await ev('__elec.on') and await pg.get_attribute('#electrical', 'aria-pressed') == 'false')
        # exclusion with Walk and Edit plan
        await ev('__elec.open()'); await ev("document.getElementById('walk').click()"); check('Walk switches Electrical off', not await ev('__elec.on') and await ev('__walk.on'))
        await ev("document.getElementById('walk').click()"); await ev('__elec.open()'); check('Electrical switches Walk off', await ev('__elec.on') and not await ev('__walk.on'))
        await ev("document.getElementById('move').click()"); check('Edit plan switches Electrical off', not await ev('__elec.on')); await ev("document.getElementById('move').click()")
        await ev('__elec.open()'); check('Electrical switches Edit plan off', await ev('__elec.on') and await pg.get_attribute('#move', 'aria-pressed') == 'false')
        check('no console errors', not errs, errs[:3])
        await b.close()
    print('\n%d failed' % len(fails) if fails else '\nall ok'); sys.exit(1 if fails else 0)
asyncio.run(main())
