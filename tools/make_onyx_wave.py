"""Build public/assets/textures/onyxWave_{map,nor,rough}.webp from a generated 3 x 2 sheet of onyx wave tiles (portrait 33.3 x 55 cm, vertical waves).
Usage: python3 tools/make_onyx_wave.py <sheet.png> — period = 3 x 2 tiles = 0.999 x 1.10 m; the sheet's own grout lines are filled and redrawn as one uniform ~2 mm line at every joint."""
import sys, numpy as np
from PIL import Image
sheet = np.asarray(Image.open(sys.argv[1]).convert('RGB')).astype(np.float32)
SW, SH = 1918, 2158                          # sheet pixels from the left/top grout centre to the right/bottom one (grout centres at x 0.5 + k * 639.3, y 0.5 + k * 1079)
P = sheet[:SH, :SW]
def fill(img, axis, centres, half):          # replace the band around each joint centre by a linear blend of the pixels on both sides (wraps)
    n = img.shape[axis]; img = np.moveaxis(img, axis, 0).copy()
    for c in centres:
        lo, hi = int(round(c)) - half - 1, int(round(c)) + half + 1
        for k in range(lo + 1, hi):
            t = (k - lo) / (hi - lo); img[k % n] = img[lo % n] * (1 - t) + img[hi % n] * t
    return np.moveaxis(img, 0, axis)
P = fill(P, 1, [0, SW / 3, 2 * SW / 3], 5); P = fill(P, 0, [0, SH / 2], 5)
W, H, TW, TH, G = 1860, 2048, 620, 1024, 2   # texture size, tile size (33.3 cm = 620 px), half grout width in px
col = np.asarray(Image.fromarray(np.clip(P, 0, 255).astype(np.uint8)).resize((W, H), Image.LANCZOS)).astype(np.float32)
# waves must meet across the top/bottom edge: cross-fade a narrow band into the half-shifted image
B = 90; y = np.arange(H); d = np.minimum(y, H - 1 - y) / B; a = np.clip(d, 0, 1); a = (a * a * (3 - 2 * a))[:, None, None]
col = col * a + np.roll(col, H // 2, axis=0) * (1 - a) if '--blend' in sys.argv else col
gx = (np.arange(W) + .5) % TW; gy = (np.arange(H) + .5) % TH
grout = ((gx < G) | (gx > TW - G))[None, :] | ((gy < G) | (gy > TH - G))[:, None]
def blur(a, s):
    fy = np.fft.fftfreq(a.shape[0])[:, None]; fx = np.fft.fftfreq(a.shape[1])[None, :]
    return np.fft.ifft2(np.fft.fft2(a) * np.exp(-2 * (np.pi * s) ** 2 * (fx ** 2 + fy ** 2))).real
lum = col @ np.array([.299, .587, .114], np.float32)
big = np.tile(lum, (3, 3))                   # relief computed on a 3 x 3 tiling so the edges see their neighbours
h = (blur(big, 9) - blur(big, 90))[H:2 * H, W:2 * W]   # wave relief: broad light/shadow bands, no veins or speckle
h = h / (np.abs(h).max() + 1e-6)
h[grout] = h.min() - .25                     # grout recess
h = blur(h, 1.0)
dx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) / 2; dy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) / 2
k = 22.0
n = np.stack([-dx * k, dy * k, np.ones_like(h)], -1); n /= np.linalg.norm(n, axis=-1, keepdims=True)
col[grout] = (216, 208, 194)
rough = np.where(grout, .9, .4 + .06 * (1 - (lum - lum.min()) / (np.ptp(lum) + 1e-6)))
def save(a, name): Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)).save(f'public/assets/textures/onyxWave_{name}.webp', quality=88)
save(col, 'map'); save((n * .5 + .5) * 255, 'nor'); save(np.repeat(rough[..., None] * 255, 3, -1), 'rough')
