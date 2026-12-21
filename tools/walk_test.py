"""Functional test of walk mode. Usage: python3 tools/walk_test.py <url> [screenshot-dir]  (exit 1 on failure)"""
import asyncio, sys, os
from playwright.async_api import async_playwright
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from launch import launch
GO = """async ([x, y]) => { for (let i = 0; i < 600; i++) { const [px, py] = __walk.pos; if (Math.hypot(x - px, y - py) < .08) break;
  __walk.look(Math.atan2(-(x - px), -(y - py))); __walk.key('KeyW'); __walk.step(1 / 30); } __walk.key('KeyW', false); return __walk.pos; }"""
async def main():
    fails = []
    def check(name, ok, extra=''):
        print(('ok   ' if ok else 'FAIL ') + name + (' — ' + str(extra) if extra != '' else ''), flush=True)
        if not ok: fails.append(name)
    shots = sys.argv[2] if len(sys.argv) > 2 else None
    if shots: os.makedirs(shots, exist_ok=True)
    async with async_playwright() as p:
        b = await launch(p); errs = []
        async def page(**kw):
            ctx = await b.new_context(**kw); pg = await ctx.new_page()
            pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' and '404' not in m.text else None); pg.on('pageerror', lambda e: errs.append('PAGE: ' + str(e)))
            await pg.goto(sys.argv[1]); await pg.wait_for_selector('#loader[hidden]', state='attached', timeout=240000); await pg.wait_for_function('window.__assetsReady !== false', timeout=240000)
            return ctx, pg
        async def settle(pg):
            f0 = await pg.evaluate('window.__frames||0'); await pg.wait_for_function(f'(window.__frames||0)>{f0}+3 && window.__settled', timeout=600000, polling=500)
        async def shot(pg, name):
            if shots: await settle(pg); await pg.screenshot(timeout=300000, path=f'{shots}/{name}.png')
        ctx, pg = await page(viewport={'width': 1200, 'height': 720}); ev = pg.evaluate
        async def go(x, y): return await ev(GO, [x, y])
        await pg.select_option('#view', 'bed1'); await settle(pg); orbit = await ev('__walk.cam')
        check('off by default', not await ev('__walk.on'))
        await pg.click('#walk'); check('walk on', await ev('__walk.on') and await pg.get_attribute('#walk', 'aria-pressed') == 'true')
        await ev('__walk.step(1/60)'); check('eye height 1.60', abs((await ev('__walk.cam'))[1] - 1.6) < 1e-6)
        check('start is free floor', await ev('__walk.free(...__walk.pos)'), await ev('__walk.pos'))
        # walls and windows stop the body at its radius
        await ev('__walk.setPos(1.2, 2.2)'); x, y = await go(-1.0, 2.2); check('window stops at radius', abs(x - 0.25) < .03, (x, y))
        plan = await ev('JSON.parse(JSON.stringify(__editor.plan))'); W = {w['id']: w for w in plan['walls']}  # coordinates below come from the plan
        wx = 3.5; wy = W['w-south']['from'][1]  # south wall of the kids room, between nightstand and wardrobe
        await ev(f'__walk.setPos({wx}, {wy - 1})'); x, y = await go(wx, wy + .8); check('wall stops at radius', abs(y - (wy - .25)) < .03, (x, y))
        await ev('__walk.setPos(5.7, 6.4)'); x, y = await go(5.7, 10.0); check('entrance door leads nowhere: stops at the wall', 7.0 < y < 7.5, (x, y))
        # hall -> corridor -> bedroom 1 through the doors
        be = W['w-b1-east-s']; dy = be['openings'][0]['at'] + be['openings'][0]['w'] / 2; dx = be['from'][0]  # centre of the bedroom 1 door
        await ev('__walk.setPos(5.9, 6.4)')
        for w in [(5.9, 4.9), (5.9, dy), (dx + .6, dy), (3.9, dy), (2.0, dy)]: x, y = await go(*w)
        check('hall to bedroom 1 through the corridor and its door', abs(x - 2.0) < .1 and abs(y - dy) < .2, (x, y)); await ev('__walk.look(Math.PI / 2, 0)'); await shot(pg, 'walk_bed1')
        # east balcony: through the balcony door, then stop at its edge
        we = W['w-east']; bd = we['openings'][1]; by = bd['at'] + bd['w'] / 2; bx = we['from'][0] + we['t'] + .5  # middle balcony door; a point 0.5 m on the balcony
        await ev(f'__walk.setPos({we["from"][0] - 1.8}, {by})')
        for w in [(we['from'][0] - 1.5, by + .5), (we['from'][0] - .25, by + .5), (we['from'][0] - .25, by), (bx, by)]: x, y = await go(*w)  # round the coffee table (x 12.8-13.4, y to 2.18)
        check('studio to east balcony through the door', abs(x - bx) < .1 and abs(y - by) < .1, (x, y))
        await ev('__walk.setPos(14.9, 4.635)'); x, y = await go(20, 4.635); check('balcony edge stops at radius', abs(x - (16.11 - .25)) < .03, (x, y)); await ev('__walk.look(-Math.PI / 2, 0)'); await shot(pg, 'walk_balcony')
        # furniture blocks; a plan edit rebuilds the collision data
        await ev('__walk.setPos(9.9, 2.5)'); x, y = await go(9.9, 4.1); check('dining table blocks', y < 3.8, (x, y)); await ev('__walk.look(Math.PI, 0)'); await shot(pg, 'walk_studio')
        sy = W['w-studio-south']['from'][1]  # south wall of the studio
        await ev("__editor.edit(() => { __editor.plan.items.find(i => i.id === 'dining').pos[1] -= 2.0; }, { item: 'dining' })")
        await ev('__walk.setPos(9.9, 2.5)'); x, y = await go(9.9, sy - .3); check('plan edit updates collisions', y > sy - .4, (x, y))
        await ev('__editor.undo()')
        # view change teleports
        await pg.select_option('#view', 'office'); await ev('__walk.step(1/60)'); x, y = await ev('__walk.pos')
        vc = plan['views']['office']['cam']
        check('view change teleports to the view position', abs(x - vc[0]) < .5 and abs(y - vc[2]) < .5 and await ev('__walk.on'), (x, y))
        await pg.select_option('#view', 'top'); await ev('__walk.step(1/60)'); check('top view stays on free floor', await ev('__walk.free(...__walk.pos)'), await ev('__walk.pos'))
        await pg.select_option('#view', 'loggiaE'); await ev('__walk.step(1/60)'); x, y = await ev('__walk.pos'); check('east balcony view lands on the balcony', x > 13.87 and await ev('__walk.free(...__walk.pos)'), (x, y))
        await ev('__walk.setPos(14.32, 0.95)'); await ev('__walk.step(1/60)'); x, y = await ev('__walk.pos'); check('inside the terrace sofa: moved to free floor', await ev('__walk.free(...__walk.pos)') and abs(x - 14.32) + abs(y - .95) < 3, (x, y))
        # Esc restores the orbit camera
        await pg.keyboard.press('Escape'); check('Esc leaves', not await ev('__walk.on')); await pg.wait_for_timeout(1500); await settle(pg); cam = await ev('__walk.cam')
        check('orbit camera restored', max(abs(a - c) for a, c in zip(cam, orbit)) < .05, (cam, orbit))
        # other modes switch walk off
        for sel, name in [('#move', 'Edit plan'), ('#wcut', 'Cut'), ('#photo', 'Photo')]:
            await pg.click('#walk'); await ev('__walk.step(1/60)'); await pg.click(sel); check(name + ' switches walk off', not await ev('__walk.on'))
            if sel == '#move': await pg.click('#move')
            if sel == '#wcut': await pg.click('#wfull')
            if sel == '#photo':
                await pg.wait_for_function("document.getElementById('status').textContent.includes('samples') || document.getElementById('status').textContent.includes('unavailable')", timeout=180000); await pg.click('#photo')
                check('Photo off from the toolbar resumes walk', await ev('__walk.on')); await pg.click('#walk'); check('walk left again', not await ev('__walk.on'))
        M = '__walk.modes'  # the same mode functions called from code (assistant, scripts)
        for name, on, off in [('setMove', f'{M}.setMove(true)', f'{M}.setMove(false)'), ('applyCut', f'{M}.applyCut(true)', f'{M}.applyCut(false)'), ('setPhoto', f'await {M}.setPhoto(true)', f'await {M}.setPhoto(false)'), ('__still', 'await __still({ samples: 1, w: 64, h: 64 })', None)]:
            await pg.click('#walk'); await ev('__walk.step(1/60)')
            await ev('(async () => { ' + on + '; })()'); check(name + ' from code switches walk off', not await ev('__walk.on'))
            if off: await ev('(async () => { ' + off + '; })()')
            if name == 'setPhoto': check('setPhoto(false) resumes walk', await ev('__walk.on')); await pg.click('#walk')
            if name == '__still': check('scripted still does not resume walk', not await ev('__walk.on'))
        # P takes a photo from the walk pose; leaving Photo walks on from the same spot
        await pg.click('#walk'); await ev('__walk.step(1/60)'); await ev('__walk.setPos(9.9, 2.5)'); await ev('__walk.look(1.1, -.2)'); await ev('__walk.step(1/60)')
        w0 = await ev('({ pos: __walk.pos, yaw: __walk.yaw, pitch: __walk.pitch, cam: __walk.cam })')
        check('walk shows Take photo (P)', 'take photo' in (await pg.inner_text('#photo')).lower())
        await pg.keyboard.press('KeyP'); await pg.wait_for_function('window.__photo && window.__photo.on', timeout=60000)
        check('Photo uses the walk FOV (62)', abs(await ev('__photo.fov') - 62) < 1e-6, await ev('__photo.fov'))
        check('P starts Photo and walk is off', not await ev('__walk.on') and await pg.get_attribute('#photo', 'aria-pressed') == 'true'); check('label back to Photo render', 'take photo' not in (await pg.inner_text('#photo')).lower())
        await pg.click('#photoClose'); await pg.wait_for_function('!window.__photo.on', timeout=30000)
        w1 = await ev('({ on: __walk.on, pos: __walk.pos, yaw: __walk.yaw, pitch: __walk.pitch, cam: __walk.cam })')
        check('Back to 3D resumes walk at the same pose', w1['on'] and all(abs(a - b) < 1e-6 for a, b in zip(w0['pos'] + w0['cam'] + [w0['yaw'], w0['pitch']], w1['pos'] + w1['cam'] + [w1['yaw'], w1['pitch']])), (w0, w1))
        check('label Take photo (P) again', 'take photo' in (await pg.inner_text('#photo')).lower())
        await pg.keyboard.press('KeyP'); await pg.wait_for_function('window.__photo.on', timeout=60000); await pg.keyboard.press('Escape'); await pg.wait_for_function('!window.__photo.on', timeout=30000)
        check('Esc out of Photo resumes walk at the same pose', await ev('__walk.on') and abs((await ev('__walk.yaw')) - w0['yaw']) < 1e-6 and abs((await ev('__walk.pitch')) - w0['pitch']) < 1e-6); await pg.click('#walk')
        await pg.click('#walk'); await ev('__walk.step(1/60)'); check('Cut stays off in walk', await pg.get_attribute('#wcut', 'aria-pressed') == 'false'); await pg.click('#walk')
        await ctx.close()
        # phone: stick and touch look
        ctx, pg = await page(viewport={'width': 390, 'height': 844}, device_scale_factor=2, is_mobile=True, has_touch=True); ev = pg.evaluate
        await pg.select_option('#view', 'hall'); await settle(pg)
        check('stick hidden outside walk', not await pg.is_visible('#joy')); await pg.tap('#menuBtn'); await pg.tap('#walk'); await ev('__walk.step(1/60)')
        check('stick shown in walk', await pg.is_visible('#joy')); bb = await pg.eval_on_selector('#joy', 'e => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; }')
        check('Dimensions and Plan notes hidden', not await pg.is_visible('#spec') and not await pg.is_visible('#layouts'))
        cdp = await ctx.new_cdp_session(pg); cx, cy = bb[0] + bb[2] / 2, bb[1] + bb[3] / 2
        await ev('__walk.setPos(7.0, 6.0)'); await ev('__walk.look(0, 0)'); p0 = await ev('__walk.pos')
        await cdp.send('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': [{'x': cx, 'y': cy}]})
        await cdp.send('Input.dispatchTouchEvent', {'type': 'touchMove', 'touchPoints': [{'x': cx, 'y': cy - 40}]}); await pg.wait_for_timeout(800)
        j = await ev('__walk.joy'); p1 = await ev('__walk.pos'); check('stick forward moves north', j[1] < -.9 and p1[1] < p0[1] - .2, (j, p0, p1))
        await cdp.send('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []}); await pg.wait_for_timeout(200); check('stick released stops', (await ev('__walk.joy')) == [0, 0])
        y0 = await ev('__walk.yaw'); await cdp.send('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': [{'x': 250, 'y': 300}]})
        await cdp.send('Input.dispatchTouchEvent', {'type': 'touchMove', 'touchPoints': [{'x': 150, 'y': 300}]}); await cdp.send('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []})
        check('drag turns the view', abs(await ev('__walk.yaw') - y0) > .1, (y0, await ev('__walk.yaw')))
        await ev('__walk.setPos(7.0, 5.9)'); await ev('__walk.look(0.3, 0)'); await shot(pg, 'walk_phone')
        await ctx.close()
        check('no page errors', not errs, errs[:5]); await b.close()
    sys.exit(1 if fails else 0)
asyncio.run(main())
