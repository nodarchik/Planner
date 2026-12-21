"""Shared Chromium launcher. SHOT_GPU=1 uses the real GPU; CHROME_PATH or /opt/pw-browsers/chromium if present, else Playwright's own Chromium."""
import os
async def launch(p):
    exe = os.environ.get('CHROME_PATH') or ('/opt/pw-browsers/chromium' if os.path.exists('/opt/pw-browsers/chromium') else None)
    if os.environ.get('SHOT_GPU') == '1':
        args = ["--ignore-gpu-blocklist", "--enable-gpu-rasterization"] + (["--use-angle=metal"] if os.uname().sysname == 'Darwin' else [])
    else:
        args = ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"]
    return await p.chromium.launch(executable_path=exe, args=args)

# Google Fonts (CSS and font files) is the only external request of the page: when that network flakes the console shows ERR_CONNECTION_REFUSED and "no console errors" checks fail. Fetch it through the test side; on failure answer with empty CSS.
_launch = launch
async def launch(p):
    browser = await _launch(p)
    new_context = browser.new_context
    async def fonts(route):
        try:
            await route.fulfill(response=await route.fetch(timeout=8000))
        except Exception:
            css = route.request.url.startswith('https://fonts.googleapis.com/')
            await route.fulfill(status=200, content_type='text/css' if css else 'font/woff2', body='')
    async def ctx_with_fonts(*a, **k):
        ctx = await new_context(*a, **k)
        for host in ('fonts.googleapis.com', 'fonts.gstatic.com'):
            await ctx.route(f'https://{host}/**', fonts)
        return ctx
    browser.new_context = ctx_with_fonts
    return browser
