"""Performance probe. Usage: SHOT_GPU=1 python3 tools/perf_probe.py <url>  (first frame, JS before it, draw calls, drag frame time, buildAll)"""
import asyncio, sys, os, json, math
from playwright.async_api import async_playwright
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from launch import launch
INIT = """(() => { window.__lt = 0; try { new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!window.__t3) window.__lt += e.duration; }).observe({ type: 'longtask', buffered: true }); } catch (e) {} const t = () => { if ((window.__frames || 0) > 2) window.__t3 = performance.now(); else requestAnimationFrame(t); }; requestAnimationFrame(t); })()"""
HOOK = """(() => { const P = window.__perf, r = P.renderer, o = r.render.bind(r); r.info.autoReset = false; window.__rec = [];
  r.render = (s, c) => { const a = r.info.render.calls, b = r.info.render.triangles; o(s, c); if (s === P.scene) window.__rec.push([r.info.render.calls - a, r.info.render.triangles - b]); }; })()"""
REC = """async () => { const f0 = window.__frames; window.__rec.length = 0; window.__perf.state.dirty = true; while (window.__frames < f0 + 2) await new Promise(requestAnimationFrame); return window.__rec[window.__rec.length - 1]; }"""
FRAMES = """async (ms) => { const d = []; let p = performance.now(); const end = p + ms; while (p < end) { const n = await new Promise(requestAnimationFrame); d.push(n - p); p = n; } return d; }"""
async def main():
    url = sys.argv[1]; out = {}
    async with async_playwright() as p:
        b = await launch(p); ctx = await b.new_context(viewport={'width': 1440, 'height': 900}); pg = await ctx.new_page(); ev = pg.evaluate
        await pg.add_init_script(INIT)
        await pg.goto(url); await pg.wait_for_function('window.__t3 > 0', timeout=240000); await pg.wait_for_selector('#loader[hidden]', state='attached', timeout=240000)
        await pg.wait_for_function('window.__assetsReady !== false', timeout=240000)
        out['first_frame_s'] = round(await ev('window.__t3') / 1000, 2)
        js = await ev("(t3 => performance.getEntriesByType('resource').filter(e => e.responseEnd <= t3 && /\\.js(\\?|$)/.test(e.name)).reduce((a, e) => a + (e.decodedBodySize || 0), 0))(window.__t3)")
        out['long_tasks_before_first_frame_ms'] = round(await ev('window.__lt'))
        out['js_before_first_frame_kb'] = round(js / 1024)
        await pg.wait_for_function('window.__settled', timeout=240000); await pg.wait_for_timeout(1500)
        await ev(HOOK); calls, tris = await ev(REC)
        out['draw_calls'] = calls; out['triangles'] = tris
        bt = await ev("() => { const t = []; for (let i = 0; i < 5; i++) { const s = performance.now(); window.__perf.buildAll(); t.push(performance.now() - s); } return t.sort((a, b) => a - b)[2]; }")
        out['buildAll_ms'] = round(bt)
        await pg.select_option('#view', os.environ.get('PROBE_VIEW', 'top')); await pg.wait_for_function('window.__settled', timeout=240000); await pg.wait_for_timeout(1500); await pg.click('#move'); await pg.wait_for_timeout(500)
        cand = await ev("""() => { const e = __editor, r = []; for (const w of e.plan.walls) for (const o of w.openings || []) if (typeof o.at === 'number') { const ax = w.from[1] === w.to[1] ? 'x' : 'y', c = o.at + o.w / 2, t = w.t * (w.grow === 'N' || w.grow === 'W' ? -.5 : .5);
          const [px, py] = ax === 'x' ? e.screen(c, w.from[1] + t, 2.7) : e.screen(w.from[0] + t, c, 2.7); const [qx, qy] = ax === 'x' ? e.screen(c + .5, w.from[1] + t, 2.7) : e.screen(w.from[0] + t, c + .5, 2.7), n = Math.hypot(qx - px, qy - py) || 1; r.push({ w: w.id, o: o.id, px, py, ux: (qx - px) / n, uy: (qy - py) / n }); } return r; }""")
        want = os.environ.get('PROBE_OPENING', 'door-b2'); done = False
        for c in cand:
            if want and want not in (c['w'], c['o']): continue
            if not (5 < c['px'] < 1435 and 60 < c['py'] < 890): continue
            base = await ev("JSON.stringify(__editor.plan.walls.map(w => (w.openings || []).map(o => o.at)))"); await pg.mouse.move(c['px'], c['py']); await pg.mouse.down(); await pg.mouse.move(c['px'] + 40 * c['ux'], c['py'] + 40 * c['uy'], steps=3)
            sp = await ev("JSON.stringify(__editor.plan.walls.map(w => (w.openings || []).map(o => o.at)))")
            if sp != base:
                t = asyncio.create_task(ev(FRAMES, 2000)); k = 0
                for i in range(110):
                    k = 40 * math.sin(i / 5); await pg.mouse.move(c['px'] + k * c['ux'], c['py'] + k * c['uy']); await asyncio.sleep(0.016)
                d = await t; d = d[1:]
                out['drag_opening'] = c['w'] + ' ' + str(c['o']); out['drag_frame_ms'] = round(sum(d) / len(d), 1); out['drag_worst_ms'] = round(max(d)); out['drag_frames_over_100ms'] = sum(1 for x in d if x > 100); out['drag_frames'] = len(d); done = True
                await pg.mouse.up(); await pg.wait_for_timeout(600)
                out['drag_changed_plan'] = await ev("__editor.describe().length"); await ev('__editor.undo()'); out['one_undo_reverts_drag'] = await ev("JSON.stringify(__editor.plan.walls.map(w => (w.openings || []).map(o => o.at)))") == base; break
            await pg.mouse.up()
        if not done: out['drag_frame_ms'] = None
        await b.close()
    for k, v in out.items(): print(f'{k}: {v}')
asyncio.run(main())
