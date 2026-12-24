"""Test of the operator's Client link control with a mocked /api/share. Usage: python3 tools/share_test.py <url> [screenshot-dir]  (exit 1 on failure)"""
import asyncio, sys, os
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
        b = await launch(p); calls = []; errs = []; mode = {'v': 'ok'}; n = [0]
        ctx = await b.new_context(viewport={'width': 1400, 'height': 850}, permissions=['clipboard-read', 'clipboard-write']); pg = await ctx.new_page(); ev = pg.evaluate
        async def share(route):
            r = route.request; calls.append((r.method, r.url, r.headers.get('x-chat-password')))
            if mode['v'] == 'nostore': await route.fulfill(status=503, json={'error': 'storage not configured'}); return
            if r.headers.get('x-chat-password') != 'pw': await route.fulfill(status=401, json={'error': 'password required'}); return
            if r.method == 'DELETE': await route.fulfill(json={'ok': True}); return
            n[0] += 1; await route.fulfill(json={'token': f'tok{n[0]}_abcdefghijklmnopqrstuvwxyz012345'})
        await ctx.route('**/api/plan**', lambda r: r.fulfill(json={'rev': 0, 'patch': None, 'base': None}))
        await ctx.route('**/api/share**', share)
        pg.on('pageerror', lambda e: errs.append(str(e))); logs = []; pg.on('console', lambda m: logs.append(m.text))
        answer = {'v': None}
        pg.on('dialog', lambda d: asyncio.ensure_future(d.accept(answer['v']) if answer['v'] else d.dismiss()))
        await pg.goto(url); await pg.wait_for_selector('#loader[hidden]', state='attached', timeout=240000); await pg.wait_for_function('window.__assetsReady !== false', timeout=240000)
        note = "(document.getElementById('sharenote')?.querySelector('p').textContent || '')"
        async def press(label): await pg.click(f"#sharenote button:text-is('{label}')"); await pg.wait_for_timeout(600)
        await pg.click('#shareBtn')
        check('the button opens the panel, nothing is sent yet', 'view this apartment' in await ev(note) and not calls)
        said = await ev(note)
        check('the panel says what the client sees', all(w in said for w in ['plan', 'budget prices', 'shop names', 'notes and note photos']), said)
        await press('New link')
        check('cancelled password: nothing made', 'Wrong or missing password' in await ev(note) and len(calls) == 1 and calls[0][2] is None, await ev(note))
        answer['v'] = 'pw'; await press('New link')
        link = url + '?p=palace1&lang=en#s=tok1_abcdefghijklmnopqrstuvwxyz012345'
        check('password asked once, link made', calls[-1] == ('POST', url + 'api/share', 'pw') and link in await ev(note), await ev(note))
        check('the link is on the clipboard', await ev('navigator.clipboard.readText()') == link)
        if shots: await pg.screenshot(path=f'{shots}/share_link.png')
        await pg.select_option('#sharenote select', 'ka'); await press('New link')
        check('a Georgian link for the client', (await ev('navigator.clipboard.readText()')).startswith(url + '?p=palace1&lang=ka#s=tok2'), await ev(note))
        await ev("navigator.clipboard.writeText('x')"); await press('Copy link')
        check('Copy link copies it again', (await ev('navigator.clipboard.readText()')).startswith(url + '?p=palace1&lang=ka#s=tok2'))
        await press('Revoke link')
        check('revoke sends DELETE and says so', calls[-1][0] == 'DELETE' and 'revoked' in await ev(note) and 'tok2' not in await ev(note))
        check('no token in the console or storage', not [t for t in logs if 'tok' in t] and 'tok2' not in await ev('JSON.stringify(localStorage)'))
        mode['v'] = 'nostore'; await press('New link'); check('no storage says so', 'storage' in await ev(note), await ev(note))
        await press('Close'); check('Close removes the panel', not await pg.query_selector('#sharenote'))
        mode['v'] = 'ok'
        await pg.set_viewport_size({'width': 375, 'height': 812}); await pg.wait_for_timeout(500)
        await pg.click('#menuBtn'); await pg.wait_for_timeout(400)
        if shots: await pg.screenshot(path=f'{shots}/share_menu_phone.png')
        await pg.click('#shareBtn'); await pg.wait_for_timeout(400)
        check('phone: the menu closes and the panel shows', await ev("!document.querySelector('.bar').classList.contains('menu-open') && !!document.getElementById('sharenote')"))
        await press('New link')
        box = await ev("[...document.querySelectorAll('#sharenote, #sharenote button')].map(n => { const r = n.getBoundingClientRect(); return [r.left, r.right]; }).filter(r => r[1])")
        check('phone: the link and buttons fit the screen', all(l >= 0 and r <= 375 for l, r in box), box)
        if shots: await pg.screenshot(path=f'{shots}/share_phone.png')
        await pg.set_viewport_size({'width': 1400, 'height': 850}); await pg.goto(url + '?p=demo'); await pg.wait_for_selector('#loader[hidden]', state='attached', timeout=240000)
        await pg.click('#shareBtn'); await press('New link')
        check('another apartment: its own link', calls[-1][1].endswith('/api/share?p=demo') and '?p=demo&lang=en#s=' in await ev(note), calls[-1][1])
        check('no page errors', not errs, errs[:5])
        await b.close()
    print(f'{len(fails)} failed'); sys.exit(1 if fails else 0)
asyncio.run(main())
