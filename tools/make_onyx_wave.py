"""Build public/assets/textures/onyxWave_{map,nor,rough}.webp from the onyx wave tile photo.
Usage: python3 tools/make_onyx_wave.py <photo> — 2 x 3 tiles of 55 x 33 cm (1.10 x 0.99 m), every second column mirrored so the waves continue across the joint."""
import sys, numpy as np
from PIL import Image
src = Image.open(sys.argv[1]).convert('RGB').crop((0, 188, 1772, 1261))
TW, TH, G = 896, 538, 2                      # px per tile, half grout width in px (55 cm = 896 px)
tile = np.asarray(src.resize((TW, TH), Image.LANCZOS)).astype(np.float32)
cols, rows = 2, 3
W, H = TW * cols, TH * rows
col = np.zeros((H, W, 3), np.float32)
for r in range(rows):
    for c in range(cols):
        col[r * TH:(r + 1) * TH, c * TW:(c + 1) * TW] = tile[:, ::-1] if c % 2 else tile
gx = np.arange(W) % TW; gy = np.arange(H) % TH
grout = ((gx < G) | (gx >= TW - G))[None, :] | ((gy < G) | (gy >= TH - G))[:, None]
def blur(a, s):
    fy = np.fft.fftfreq(a.shape[0])[:, None]; fx = np.fft.fftfreq(a.shape[1])[None, :]
    return np.fft.ifft2(np.fft.fft2(a) * np.exp(-2 * (np.pi * s) ** 2 * (fx ** 2 + fy ** 2))).real
lum = col @ np.array([.299, .587, .114], np.float32)
h = blur(lum, 9) - blur(lum, 90)             # wave relief: broad light/shadow bands, no veins or speckle
h = h / (np.abs(h).max() + 1e-6)
h[grout] = h.min() - .25                     # grout recess
h = blur(h, 1.0)
dx = np.gradient(h, axis=1); dy = np.gradient(h, axis=0)
k = 22.0
n = np.stack([-dx * k, dy * k, np.ones_like(h)], -1); n /= np.linalg.norm(n, axis=-1, keepdims=True)
col[grout] = (216, 208, 194)
rough = np.where(grout, .9, .4 + .06 * (1 - (lum - lum.min()) / (np.ptp(lum) + 1e-6)))
def save(a, name): Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)).save(f'public/assets/textures/onyxWave_{name}.webp', quality=88)
save(col, 'map'); save((n * .5 + .5) * 255, 'nor'); save(np.repeat(rough[..., None] * 255, 3, -1), 'rough')
