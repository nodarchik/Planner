"""Build public/assets/textures/kitkat_{map,nor,rough}.webp from a generated 2048 px sheet of vertical finger tiles (13 columns x 2 rows).
Usage: python3 tools/make_kitkat.py <sheet.png> [#rrggbb] — optional glaze colour (default #5A8A80 lake green; 'sand' keeps the sheet's own colour); one repeat = 0.30 x 0.30 m (tiles 2.3 x 15 cm); the sheet's own joints are filled and redrawn as one uniform ~1.5 mm grout line at every joint, colour pulled towards sand/cream."""
import sys, numpy as np
from PIL import Image
N = 2048; NC, NR = 13, 2; G = 5              # sheet size, columns, rows, half grout width in px
col = np.asarray(Image.open(sys.argv[1]).convert('RGB').resize((N, N), Image.LANCZOS)).astype(np.float32)
def fill(img, axis, centres, half):          # replace the band around each joint centre by a linear blend of the pixels on both sides (wraps)
    n = img.shape[axis]; img = np.moveaxis(img, axis, 0).copy()
    for c in centres:
        lo, hi = int(round(c)) - half - 1, int(round(c)) + half + 1
        for k in range(lo + 1, hi):
            t = (k - lo) / (hi - lo); img[k % n] = img[lo % n] * (1 - t) + img[hi % n] * t
    return np.moveaxis(img, 0, axis)
cx = [i * N / NC for i in range(NC)]; cy = [i * N / NR for i in range(NR)]
col = fill(fill(col, 1, cx, 9), 0, cy, 9)
lum = col @ np.array([.299, .587, .114], np.float32)
arg = sys.argv[2] if len(sys.argv) > 2 else '#5A8A80'
if arg == 'sand':
    col = lum[..., None] + (col - lum[..., None]) * .74       # less saturated
    col = col * np.array([1.0, 1.02, 1.05], np.float32)       # slightly towards cream
else:
    base = np.array([int(arg[i:i + 2], 16) for i in (1, 3, 5)], np.float32)
    rel = (lum - lum.mean()) / (lum.std() + 1e-6)             # tile-to-tile shade variation from the sheet
    col = np.clip(base * (1 + .09 * rel[..., None]), 0, 255)
x = (np.arange(N) + .5); y = (np.arange(N) + .5)
dx = np.abs((x[:, None] - np.array(cx)[None, :] + N / 2) % N - N / 2).min(1)   # distance to nearest vertical joint
dy = np.abs((y[:, None] - np.array(cy)[None, :] + N / 2) % N - N / 2).min(1)
D = np.minimum(dx[None, :], dy[:, None])
grout = D < G
col[grout] = (222, 216, 206) if arg != 'sand' else (228, 218, 198)
lum = col @ np.array([.299, .587, .114], np.float32)
def blur(a, s):
    fy = np.fft.fftfreq(a.shape[0])[:, None]; fx = np.fft.fftfreq(a.shape[1])[None, :]
    return np.fft.ifft2(np.fft.fft2(a) * np.exp(-2 * (np.pi * s) ** 2 * (fx ** 2 + fy ** 2))).real
t = np.clip((D - G) / 16.0, 0, 1); h = t * t * (3 - 2 * t)      # each finger domed towards its middle, joint recessed
h[grout] = -.3
h = blur(h, 1.2) + .04 * (blur(lum, 6) - blur(lum, 40)) / (np.abs(lum - lum.mean()).max() + 1e-6)
ddx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) / 2; ddy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) / 2
k = 9.0
n = np.stack([-ddx * k, ddy * k, np.ones_like(h)], -1); n /= np.linalg.norm(n, axis=-1, keepdims=True)
rough = np.where(grout, .9, .17 + .06 * (1 - (lum - lum.min()) / (np.ptp(lum) + 1e-6)))   # glossy glaze
def save(a, name): Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)).save(f'public/assets/textures/kitkat_{name}.webp', quality=88)
save(col, 'map'); save((n * .5 + .5) * 255, 'nor'); save(np.repeat(rough[..., None] * 255, 3, -1), 'rough')
