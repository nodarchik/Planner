"""Electrical drawings: elec_kitchen.png, elec_studio.png, elec_plan.png and electrical_A3.pdf (KA). Usage: python3 tools/electrical_shots.py <url> [dir=shots/electrical]
Page PNGs (pdf_page1/2.png) are rasterised from the PDF with tools/pdf_pages.swift (macOS PDFKit)."""
import asyncio, sys, os, subprocess
from playwright.async_api import async_playwright
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from launch import launch
async def main():
    url = sys.argv[1]; out = sys.argv[2] if len(sys.argv) > 2 else 'shots/electrical'; os.makedirs(out, exist_ok=True)
    async with async_playwright() as p:
        b = await launch(p); pg = await b.new_page(viewport={'width': 1800, 'height': 1000}); ev = pg.evaluate
        await pg.route('**/api/plan', lambda r: r.fulfill(json={'rev': 0, 'patch': None, 'base': None}))
        await pg.goto(url); await pg.wait_for_selector('#loader[hidden]', state='attached', timeout=240000)
        await pg.wait_for_function('window.__assetsReady !== false', timeout=240000)
        async def frame(x0, y0, name, w=7.0):  # put plan point (x0, y0) at the canvas top-left (screen 40, 90) and zoom to w metres across 1380 px
            sc = await ev('(() => { const v = __elec.view; v.s = 1; v.tx = v.ty = 0; const a = __elec.screen(0, 0), b = __elec.screen(1, 0); return (b[0] - a[0]); })()')
            S = 1380 / w / sc
            await ev(f'(() => {{ const v = __elec.view; v.s = {S}; v.tx = 0; v.ty = 0; }})()')
            p = await ev(f'__elec.screen({x0}, {y0})'); await ev('(() => { const v = __elec.view; v.tx = 100; })()'); q = await ev(f'__elec.screen({x0}, {y0})')
            kk = (q[0] - p[0]) / 100
            await ev(f'(() => {{ const v = __elec.view; v.tx = {(40 - p[0]) / kk}; v.ty = {(90 - p[1]) / kk}; __elec.draw(); }})()'); await pg.wait_for_timeout(800)
            await pg.screenshot(path=f'{out}/{name}')
        await ev('__elec.open()')
        async with pg.expect_navigation(): await pg.click('#elecui [data-lang="ka"]')
        await pg.wait_for_selector('#elecui:not([hidden])', timeout=240000); await pg.wait_for_timeout(1500)
        await pg.screenshot(path=f'{out}/elec_plan.png')
        await frame(7.2, -0.3, 'elec_kitchen.png')
        await frame(9.4, -0.3, 'elec_studio.png')
        await ev('(() => { const v = __elec.view; v.s = 1; v.tx = 0; v.ty = 0; })()')
        await pg.emulate_media(media='print'); await pg.pdf(path=f'{out}/electrical_A3.pdf', format='A3', landscape=True, prefer_css_page_size=True, print_background=True)
        await b.close()
    sw = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'pdf_pages.swift')
    if os.path.exists(sw): subprocess.run(['swift', sw, f'{out}/electrical_A3.pdf', out], check=False)
asyncio.run(main())
