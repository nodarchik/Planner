"""Test of the client pack and its files. Usage: python3 tools/pack_test.py <url> [out-dir]  (exit 1 on failure); out-dir keeps the PDFs (ka, en)."""
import asyncio, json, re, subprocess, sys, os
from playwright.async_api import async_playwright
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from launch import launch

TOKEN = 'T' * 43

# a 16 x 10.2 m flat made with the starter: its plan is too wide for the title block to sit beside it
MID = """import { starter } from './src/plan/starter.js';
const room = (name, x, y, w, d) => ({ name, x, y, w, d });
const rooms = [room('Living', 0, 0, 9, 5.5), room('Bedroom', 9.1, 0, 6.4, 5.5), room('Kitchen', 0, 5.6, 6, 4.1), room('Office', 6.1, 5.6, 9.4, 4.1)];
const openings = [{ type: 'door', room: 0, to: 'W' }, { type: 'door', room: 1, to: 0 }, { type: 'door', room: 2, to: 0 }, { type: 'door', room: 3, to: 1 }, { type: 'window', room: 0, to: 'N' }];
console.log(JSON.stringify(starter({ name: 'Mid flat', ceiling: 2.8, outer: 0.25, inner: 0.1, rooms, openings }).plan));"""

# every block of the plan and electrical pages: inside its printable page, and drawn at the scale its label says
# labels of the electrical drawing that its viewBox cuts off (the svg clips them, the page blocks do not show it)
CUT = """() => { const svg = document.querySelector('%s #esvg, %s#esvg'), v = svg.viewBox.baseVal;
  return [...svg.querySelectorAll('text.lab, text.rname')].filter((t) => { const b = t.getBBox(); return b.x < v.x || b.y < v.y || b.x + b.width > v.x + v.width || b.y + b.height > v.y + v.height; }).map((t) => t.textContent); }"""
LAYOUT = """() => {
  const MM = 96 / 25.4, bad = [], scales = [];
  for (const sec of document.querySelectorAll('#lsprint .pk-page')) {
    if (!sec.querySelector('.lsp-svg, #elecui')) continue;
    const a3 = sec.classList.contains('pk-a3') || !!sec.querySelector('.lsp-plan[style*="400mm"]'),
      [W, H] = a3 ? [400, 277] : [277, 190];
    sec.style.width = W + 'mm';
    const s = sec.getBoundingClientRect();
    for (const e of sec.querySelectorAll('.lsp-svg, .lsp-title, #eview, #etitle, #elegend, #esched, .pk-cap')) {
      const r = e.getBoundingClientRect(), name = e.id || e.getAttribute('class');
      if (r.right > s.left + W * MM + 1 || r.left < s.left - 1) bad.push(name + ' sideways');
      // the schedule may move to the next page whole, so only its own height counts
      if ((e.id === 'esched' ? r.height : r.bottom - s.top) > H * MM + 1) bad.push(name + ' over the page by ' + Math.round((r.bottom - s.top) / MM - H) + ' mm');
      if (e.scrollWidth > e.clientWidth + 1 && e.clientWidth) bad.push(name + ' clipped');
    }
    const svg = sec.querySelector('.lsp-svg svg, #esvg');
    if (svg) {
      const label = sec.querySelector('.lsp-title span, #etitle, .pk-cap') || sec.parentElement.querySelector('.pk-cap'),
        said = (sec.textContent.match(/1:(50|100)/) || [])[1],
        real = 1000 / (svg.getBoundingClientRect().width / MM / svg.viewBox.baseVal.width);
      scales.push([Number(said), Math.round(real)]);
    }
  }
  return { bad, scales };
}"""

def pages(pdf):
    boxes = [(float(a), float(b)) for a, b in re.findall(rb'/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]', pdf)]
    return [('A3' if w > 1000 else 'A4') for w, h in boxes], all(w > h for w, h in boxes)

async def main():
    fails = []; url = sys.argv[1]; out = sys.argv[2] if len(sys.argv) > 2 else None
    if out: os.makedirs(out, exist_ok=True)
    def check(name, ok, extra=''):
        print(('ok   ' if ok else 'FAIL ') + name + (' — ' + str(extra) if extra != '' else ''), flush=True)
        if not ok: fails.append(name)
    async with async_playwright() as p:
        b = await launch(p); errs = []
        ctx = await b.new_context(viewport={'width': 1400, 'height': 900}, accept_downloads=True); pg = await ctx.new_page(); ev = pg.evaluate
        await ctx.route('**/api/plan**', lambda r: r.fulfill(json={'rev': 0, 'patch': None, 'base': None}))
        pg.on('pageerror', lambda e: errs.append(str(e)))
        async def ready(q):
            await pg.goto(url + q); await pg.wait_for_selector('#loader[hidden]', state='attached', timeout=240000); await pg.wait_for_function('window.__assetsReady !== false', timeout=240000)
        text = "document.getElementById('lsprint').textContent"
        count = lambda s: ev(f"document.querySelectorAll('#lsprint {s}').length")
        for lang in ('en', 'ka'):
            await ready(f'?p=demo&lang={lang}')
            await ev('window.print = () => {}')
            await pg.select_option('#view', 'living'); await pg.wait_for_timeout(2500)
            await pg.click('#packBtn'); await pg.wait_for_selector('#pack[open]', timeout=60000)
            if lang == 'en':
                check('budget and notes are off by default', await ev("!document.getElementById('pk-budget').checked && !document.getElementById('pk-notes').checked"))
                files = await ev("[...document.querySelectorAll('#pack .pk-files button')].map(b => b.textContent)")
                check('DXF and CSV files offered, no budget or notes', files[0] == 'DXF' and 'CSV · Furniture' in files and not [f for f in files if 'Budget' in f or 'Notes' in f], files)
                async with pg.expect_download() as dl: await pg.click('#pack .pk-files button >> nth=0')
                check('DXF downloads', (await dl.value).suggested_filename == 'demo-plan.dxf')
                async with pg.expect_download() as dl: await pg.click('#pack [data-file="furniture"]')
                check('CSV downloads', (await dl.value).suggested_filename == 'demo-furniture.csv')
                await pg.click('#pk-print'); await pg.wait_for_function("document.body.classList.contains('ls-printing')", timeout=60000)
                t = await ev(text)
                for s in ('electrical plan', 'Scale 1:50 · A4', '1:50 (A4 landscape)', 'Scale 1:2', 'Furniture', 'Surfaces', 'Tiles', 'These drawings are a visual guide.', 'building safety'):
                    check(f'pack has "{s}"', s in t)
                heads = await ev("[...document.querySelectorAll('#lsprint .pk-page table')].map(t => [...t.querySelectorAll('thead th')].map(h => h.textContent))")
                row = await ev("[...document.querySelectorAll('#lsprint .pk-page tbody tr')].map(r => [...r.cells].map(c => c.textContent)).find(c => c[1] === 'Sofa')")
                check('furniture width is along the front, depth front to back', row and float(row[2]) > float(row[3]) and float(row[3]) < 1.1, row)
                bed = await ev("[...document.querySelectorAll('#lsprint .pk-page tbody tr')].map(r => [...r.cells].map(c => c.textContent)).find(c => (c[1] || '').startsWith('Bed '))")
                check('a bed against an east wall is not swapped', bed and float(bed[2]) < float(bed[3]), bed)
                check('furniture list without ids', 'ID' not in heads[[i for i, h in enumerate(heads) if 'Qty' in h or 'Item' in h][0]] and 'demo-sofa' not in t, heads[:3])
                empty = await ev("(() => { const t = document.querySelector('#lsprint #esched table'); return [...t.tHead.rows[0].cells].slice(1).filter((_, i) => !t.tFoot.rows[0].cells[i + 1].textContent).length })()")
                check('schedule without empty columns', empty == 0, empty)
                check('left out unless asked: budget and notes', 'Shopping list' not in t and 'Open notes' not in t)
                check('cover has a picture of the view', (await ev("document.querySelector('#lsprint .pk-cover img').naturalWidth")) > 500)
                check('short disclaimer on the plan, the electrical plan and every wardrobe page', (t.count('Visual guide only')) >= 2 + await count('.wrp-el'), t.count('Visual guide only'))
                await ev('window.__pack.done()')
            await ev('window.__pack.prepare({ budget: true, notes: true })')
            t = await ev(text)
            if lang == 'en':
                check('budget and open notes when ticked', 'Shopping list' in t and 'Open notes' in t)
                check('the budget says the demo prices are samples', 'Sample prices' in t)
                heads = await ev("[...document.querySelectorAll('#lsprint .pk-page:last-child thead th')].map(h => h.textContent)")
                check('notes and "please read" share the last page, three columns', heads == ['Number', 'Room', 'Note'], heads)
            else:
                check('Georgian pack', 'კლიენტ' not in t and 'ეს ნახაზები ვიზუალური ორიენტირია.' in t and 'These drawings' not in t)
                left = sorted(set(re.findall(r'[A-Za-z]{4,}', await ev("(() => { const c = document.getElementById('lsprint').cloneNode(true); c.querySelectorAll('style').forEach(e => e.remove()); return c.innerText || c.textContent; })()"))))
                print('     latin words in the Georgian pack:', left)
            pdf = await pg.pdf(prefer_css_page_size=True, print_background=True, path=f'{out}/pack_{lang}.pdf' if out else None)
            sizes, landscape = pages(pdf)
            check(f'{lang}: the small demo fits landscape A4 throughout', landscape and set(sizes) == {'A4'}, sizes)
            await ev('window.__pack.done()')
            check(f'{lang}: the page is clean after printing', not await ev("document.body.classList.contains('ls-printing') || document.getElementById('lsprint').innerHTML"))
            check(f'{lang}: the app still works: Electrical opens', await ev("document.getElementById('electrical').click() ?? true"))
            await pg.wait_for_function('window.__elec?.on', timeout=30000); await ev('window.__elec.close()')
        flat = json.loads(subprocess.run(['node', '--input-type=module', '-e', MID], capture_output=True, text=True, check=True).stdout)
        await ctx.route('**/api/project**', lambda r: r.fulfill(json={'rev': 1, 'data': flat}))
        await pg.set_viewport_size({'width': 1520, 'height': 900})
        for pid, name in (('palace1', 'palace1'), ('mid-flat', 'mid')):
            for lang in ('en', 'ka'):
                await ready(f'?p={pid}&lang={lang}')
                await ev('window.print = () => {}')
                await ev('window.__pack || document.getElementById("packBtn").click()'); await pg.wait_for_function('window.__pack', timeout=60000)
                await ev('document.getElementById("pack")?.close()')
                await ev('window.__pack.prepare()')
                await pg.emulate_media(media='print')
                got = await ev(LAYOUT)
                check(f'{name} {lang}: plan and electrical blocks stay on their page', not got['bad'], got['bad'])
                check(f'{name} {lang}: drawings have the scale their label says', got['scales'] and all(a == b for a, b in got['scales']), got['scales'])
                cut = await ev(CUT % ('#lsprint', '#lsprint '))
                check(f'{name} {lang}: no label is cut off the electrical drawing', not cut, cut)
                await pg.emulate_media(media='null')
                await ev('window.__pack.done()'); await ev('window.__pack.prepare()')
                if out: await pg.pdf(prefer_css_page_size=True, print_background=True, path=f'{out}/{name}_{lang}.pdf')
                await ev('window.__pack.done()')
                await ev('document.getElementById("electrical").click()'); await pg.wait_for_function('window.__elec?.on', timeout=60000)
                cut = await ev(CUT % ('#elecui', '#elecui '))
                check(f'{name} {lang}: no label is cut off in Electrical mode', not cut, cut)
                await ev('window.__elec.close()')
        await ctx.unroute('**/api/project**')
        await ready('?p=demo&lang=en')
        await ev('window.print = () => {}')
        for button, on in (('walk', "document.body.classList.contains('walking')"), ('electrical', 'window.__elec?.on'), ('wardrobe', "document.getElementById('wardrobe').getAttribute('aria-pressed') === 'true'")):
            await ev(f"document.getElementById('{button}').click()"); await pg.wait_for_function(on, timeout=60000)
            await ev('document.getElementById("packBtn").click()'); await pg.wait_for_selector('#pack[open]', timeout=60000)
            await ev('document.getElementById("pk-print").click()'); await pg.wait_for_function("document.body.classList.contains('ls-printing')", timeout=60000)
            await ev("dispatchEvent(new Event('afterprint'))"); await pg.wait_for_timeout(800)
            check(f'{button} mode is back after printing', await ev(on))
            await ev(f"document.getElementById('{button}').click()"); await pg.wait_for_timeout(800)
        await ev('__editor.plan.items.forEach(i => delete i.price)')
        await pg.click('#packBtn'); await pg.wait_for_selector('#pack[open]', timeout=60000)
        check('no prices: the budget cannot be ticked and the dialog says why', await ev("document.getElementById('pk-budget').disabled") and await pg.is_visible('#pk-noprice'))
        await ev('window.__pack.prepare({ budget: true })')
        check('no prices: no budget page even when asked', 'Shopping list' not in await ev(text))
        await ev('window.__pack.done()')
        # client link: the pack without the two optional parts
        store = {'patch': None}
        async def shared(route):
            if route.request.headers.get('x-share-token') != TOKEN: await route.fulfill(status=401, json={}); return
            await route.fulfill(json={'rev': 0, 'patch': None, 'base': None})
        await ctx.unroute('**/api/plan**'); await ctx.route('**/api/plan**', shared)
        await ready(f'?p=demo&lang=en#s={TOKEN}')
        await pg.click('#packBtn'); await pg.wait_for_selector('#pack[open]', timeout=60000)
        check('client link: no budget or notes choice', not await pg.query_selector('#pk-budget, #pk-notes'))
        await ev('window.__pack.prepare({ budget: true, notes: true })')
        t = await ev(text)
        check('client link: a pack without budget and notes', 'building safety' in t and 'Shopping list' not in t and 'Open notes' not in t)
        check('no page errors', not errs, errs[:5])
        await b.close()
    print(f'{len(fails)} failed'); sys.exit(1 if fails else 0)
asyncio.run(main())
