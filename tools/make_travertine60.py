"""Build public/assets/textures/travertine60_{map,nor,rough}.webp from one generated 1:2 travertine-look tile image (Higgsfield, reference photo as guide).
Usage: python3 tools/make_travertine60.py <tile.png> [<reference.png>] — texture = 1.2 x 1.2 m: two 60 x 120 cm tiles side by side (the 2nd is the 1st turned 180 degrees), thin light grout at every edge; colour matched to the reference mean."""
import sys, numpy as np
from PIL import Image
src = Image.open(sys.argv[1]).convert('RGB'); w, h = src.size; m = 12
cw = int((h - 2 * m) / 2); x0 = (w - cw) // 2
tile = src.crop((x0, m, x0 + cw, h - m)).resize((1024, 2048), Image.LANCZOS)
a = np.asarray(tile).astype(np.float32)
if len(sys.argv) > 2:                        # pull the mean colour to the reference's (keeps the veining, drops a yellow cast)
    ref = np.asarray(Image.open(sys.argv[2]).convert('RGB')).astype(np.float32).reshape(-1, 3).mean(0)
    a = np.clip(a * (ref / a.reshape(-1, 3).mean(0)), 0, 255)
H, W, G = 2048, 2048, 2
col = np.concatenate([a, a[::-1, ::-1]], 1)
x = np.arange(W)[None, :] % 1024; y = np.arange(H)[:, None]
grout = (x < G) | (x >= 1024 - G) | (y < G) | (y >= H - G)
def blur(v, s):
    fy = np.fft.fftfreq(v.shape[0])[:, None]; fx = np.fft.fftfreq(v.shape[1])[None, :]
    return np.fft.ifft2(np.fft.fft2(v) * np.exp(-2 * (np.pi * s) ** 2 * (fx ** 2 + fy ** 2))).real
lum = col @ np.array([.299, .587, .114], np.float32)
hh = blur(lum, 1.2) - blur(lum, 12); hh = hh / (np.abs(hh).max() + 1e-6); hh[grout] = hh.min() - .3; hh = blur(hh, .8)
dx = (np.roll(hh, -1, 1) - np.roll(hh, 1, 1)) / 2; dy = (np.roll(hh, -1, 0) - np.roll(hh, 1, 0)) / 2
n = np.stack([-dx * 9, dy * 9, np.ones_like(hh)], -1); n /= np.linalg.norm(n, axis=-1, keepdims=True)
col[grout] = col.reshape(-1, 3).mean(0) * 1.03
rough = np.where(grout, .9, .7 + .1 * (1 - (lum - lum.min()) / (np.ptp(lum) + 1e-6)))
def save(v, name): Image.fromarray(np.clip(v, 0, 255).astype(np.uint8)).save(f'public/assets/textures/travertine60_{name}.webp', quality=88)
save(col, 'map'); save((n * .5 + .5) * 255, 'nor'); save(np.repeat(rough[..., None] * 255, 3, -1), 'rough')
