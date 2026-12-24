"""A PLANS=demo build opens palace1 from api/project.js under its own id (mocked). Builds and serves it itself. Usage: python3 tools/private_palace1_test.py"""
import asyncio, sys, os, json, shutil, subprocess, tempfile, time, urllib.request
from playwright.async_api import async_playwright
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from launch import launch

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
PORT = 4179

async def run(url):
    fails = []
    def check(name, ok, extra=''):
        print(('ok   ' if ok else 'FAIL ') + name + (' — ' + str(extra) if extra != '' else ''), flush=True)
        if not ok: fails.append(name)
    data = json.load(open(os.path.join(ROOT, 'src/plan/palace1.json')))
    async with async_playwright() as p:
        b = await launch(p); errs = []; asked = []
        ctx = await b.new_context(viewport={'width': 1400, 'height': 850}); pg = await ctx.new_page()
        async def api(route):
            asked.append(route.request.url)
            await route.fulfill(json={'rev': 1, 'data': data} if '/api/project' in route.request.url else {'rev': 0, 'patch': None, 'base': None})
        await ctx.route('**/api/**', api)
        pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto(url + '?p=palace1'); await pg.wait_for_selector('#loader[hidden]', state='attached', timeout=240000)
        check('palace1 is fetched by its id', any(u.endswith('/api/project?p=palace1') for u in asked), asked)
        check('title and heading from the plan', await pg.title() == 'Palace 1' and await pg.inner_text('h1') == 'Palace 1', await pg.title())
        n = await pg.evaluate("document.querySelectorAll('#view option').length")
        check('camera list from the plan', n == len(data['views']), n)
        texts = await pg.evaluate("[...document.getElementById('view').options].map(o => [o.value, o.text])")
        check('camera list has names, not ids', all(text == data['meta']['viewLabels'].get(key) for key, text in texts), texts)
        await pg.click('#move'); await pg.click('#addBtn'); await pg.wait_for_timeout(500)
        check('edits stay under the palace1- keys', bool(await pg.evaluate("localStorage.getItem('palace1-plan-patch-v1')")))
        check('no page errors', not errs, errs[:5])
        await b.close()
    return fails

def main():
    out = tempfile.mkdtemp()
    server = None
    try:
        env = dict(os.environ, PLANS='demo')
        vite = [os.path.join(ROOT, 'node_modules/.bin/vite')]
        subprocess.run(vite + ['build', '--outDir', out, '--emptyOutDir'], cwd=ROOT, env=env, check=True, stdout=subprocess.DEVNULL)
        server = subprocess.Popen(vite + ['preview', '--outDir', out, '--port', str(PORT), '--strictPort', '--bypass-lock'], cwd=ROOT, env=env, stdout=subprocess.DEVNULL)
        url = f'http://localhost:{PORT}/'
        for _ in range(100):
            try:
                urllib.request.urlopen(url); break
            except OSError: time.sleep(0.1)
        fails = asyncio.run(run(url))
    finally:
        if server: server.terminate(); server.wait()
        shutil.rmtree(out, ignore_errors=True)
    print(f'{len(fails)} failed'); sys.exit(1 if fails else 0)
main()
