"""Build public/assets/textures/fluted_{map,nor,rough}.webp: one 60 x 120 cm cream fluted tile, 10 vertical half-round flutes (6 cm pitch), thin grout at the tile edges.
Usage: python3 tools/make_fluted.py [--test3x3 out.png] — the texture period is exactly one tile, so it repeats seamlessly (grout on all four edges)."""
import sys, numpy as np
from PIL import Image
W, H, N = 1024, 2048, 10                     # px for 0.60 x 1.20 m (1.7 px per mm), flutes per tile
G = 1.3                                      # grout half width in px (about 0.75 mm each side, 1.5 mm joint)
x = (np.arange(W) + .5) / W; y = (np.arange(H) + .5) / H
f = (x * N) % 1; lx = (f * 2 - 1)[None, :].repeat(H, 0)          # -1..1 across one flute
s = .93; nxs = lx * s                                            # surface slope of a half-round, a little flattened at the edges
h = np.sqrt(1 - (lx * s) ** 2)
rng = np.random.default_rng(7)
def noise(sz, seed):
    r = np.random.default_rng(seed).random((sz, sz)).astype(np.float32); big = np.asarray(Image.fromarray(r).resize((W, H), Image.BICUBIC)); return big
n1 = noise(64, 1); n2 = noise(256, 2)
shade = 1 - .09 * (1 - h) ** 1.3 + .035 * (-nxs) + .012 * (n1 - .5) + .008 * (n2 - .5)   # soft darkening in the grooves, light from the left
base = np.array([233, 227, 215], np.float32)                     # #E9E3D7
col = base[None, None, :] * shade[..., None]
nz = np.sqrt(1 - nxs ** 2); nrm = np.stack([nxs, np.zeros_like(nxs), nz], -1)
px = np.arange(W)[None, :] + .5; py = np.arange(H)[:, None] + .5
grout = (px < G) | (px > W - G) | (py < G) | (py > H - G)
col[grout] = (219, 213, 201); nrm[grout] = (0, 0, 1)
rough = np.where(grout, .9, .58 + .06 * (1 - h) + .02 * (n2 - .5))
def save(a, name): Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)).save(f'public/assets/textures/fluted_{name}.webp', quality=90)
save(col, 'map'); save((nrm * .5 + .5) * 255, 'nor'); save(np.repeat(rough[..., None] * 255, 3, -1), 'rough')
if '--test3x3' in sys.argv:
    out = sys.argv[sys.argv.index('--test3x3') + 1]
    Image.fromarray(np.clip(np.tile(col, (3, 3, 1)), 0, 255).astype(np.uint8)).resize((W * 3 // 2, H * 3 // 2), Image.LANCZOS).save(out)
