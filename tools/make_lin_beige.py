"""Build public/assets/textures/linBeige_{map,nor,rough}.webp from the product face photo of Pamesa RLV.LIN BEIGE MT 60 x 120 (portrait, vertical ribs).
Usage: python3 tools/make_lin_beige.py <photo.jpg> — period = 1 tile = 0.60 x 1.20 m with 50 ribs; the photo's wide edge margins are trimmed so the joint falls inside one normal groove."""
import sys, numpy as np
from PIL import Image, ImageOps
src = ImageOps.exif_transpose(Image.open(sys.argv[1])).convert('RGB')      # 893 x 1772
X0, PITCH, N = 8.6, 17.54, 50                # photo px: centre of the first groove, rib pitch, ribs per tile
W, H = 1000, 2000                            # texture size: 20 px per rib, 0.6 mm per px
col = np.asarray(src.resize((W, H), Image.LANCZOS, box=(X0, 0, X0 + N * PITCH, src.height))).astype(np.float32)
x = np.arange(W) + .5; y = np.arange(H) + .5
d = np.abs((x + 10) % 20 - 10)               # px from the nearest groove centre
groove = np.clip((4.0 - d) / 2.0, 0, 1)      # 3.6 mm groove with 1.2 mm sloped sides
h = np.repeat((-groove)[None, :], H, 0)
lum = col @ np.array([.299, .587, .114], np.float32)
low = (lum + np.roll(lum, 1, 0) + np.roll(lum, -1, 0) + np.roll(lum, 4, 0) + np.roll(lum, -4, 0)) / 5
h = h + np.clip(lum - low, -20, 20) / 20 * .04                              # faint stone grain
jx = np.minimum(x, W - x)[None, :] < 1.6; jy = (np.minimum(y, H - y) < 1.6)[:, None]
grout = jx | jy                              # 2 mm joints
h[grout] = -1.15
col[grout] = (178, 169, 155)
col[np.repeat(jy, W, 1) & (np.repeat(groove[None, :], H, 0) == 0)] = (188, 179, 165)
dx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) / 2; dy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) / 2
k = 2.6
n = np.stack([-dx * k, dy * k, np.ones_like(h)], -1); n /= np.linalg.norm(n, axis=-1, keepdims=True)
rough = np.where(grout, .9, .72)             # matt
def save(a, name): Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)).save(f'public/assets/textures/linBeige_{name}.webp', quality=90)
save(col, 'map'); save((n * .5 + .5) * 255, 'nor'); save(np.repeat(rough[..., None] * 255, 3, -1), 'rough')
