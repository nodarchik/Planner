"""Build public/assets/textures/oregon{Cream,Groove}_{map,nor,rough}.webp from the owner's showroom photo of KERATILE OREGON CREAM MT and OREGON GROOVE CREAM 60 x 120.
Usage: python3 tools/make_oregon.py <photo> — 1500 x 2000 px photo; texture = 1.2 x 1.2 m, two portrait 60 x 120 cm tiles side by side, each quilted from clean photo areas."""
import sys, numpy as np
from PIL import Image
photo = Image.open(sys.argv[1]).convert('RGB')
assert photo.size == (1500, 2000), 'crop boxes are measured on the 1500 x 2000 photo'
PXMM = 2.4                                   # photo px per mm, estimated from the price card and the steel stand-offs (about +-20 %)
S = (1000 / 600) / PXMM                      # photo px -> texture px (0.6 mm per texture px)
BASE = np.array([213, 204, 190], np.float32) # cream albedo, white-balanced against the price card
rng = np.random.default_rng(7)

def blur(v, sx, sy):
    p = int(3 * max(sx, sy)) + 1; q = np.pad(v, ((p, p), (p, p)), mode='reflect')
    fy = np.fft.fftfreq(q.shape[0])[:, None]; fx = np.fft.fftfreq(q.shape[1])[None, :]
    return np.fft.ifft2(np.fft.fft2(q) * np.exp(-2 * np.pi ** 2 * ((sx * fx) ** 2 + (sy * fy) ** 2))).real[p:-p, p:-p]

def source(box, lean=0.0):                   # crop, square to the tile edge (lean = edge dx/dy), remove the lighting gradient
    im = photo
    if lean: im = im.transform(im.size, Image.AFFINE, (1, lean, -lean * (box[1] + box[3]) / 2, 0, 1, 0), Image.BICUBIC)
    im = im.crop(box); im = im.resize((round(im.width * S), round(im.height * S)), Image.LANCZOS)
    a = np.asarray(im).astype(np.float32)
    low = np.stack([blur(a[..., c], 55, 55) for c in range(3)], -1)
    sd = blur(((a - low) ** 2).mean(-1), 45, 45) ** .5      # even out the local contrast too (side light)
    d = (a - low) / np.maximum(sd, 1)[..., None] * sd.mean()
    return d                                 # detail around zero

def cut(err):                                # minimum-error vertical seam; True = take the new block
    h, w = err.shape; c = err.copy()
    for y in range(1, h):
        prev = np.pad(c[y - 1], 1, constant_values=np.inf)
        c[y] += np.minimum(np.minimum(prev[:-2], prev[1:-1]), prev[2:])
    m = np.zeros((h, w), np.float32); x = int(np.argmin(c[-1]))
    for y in range(h - 1, -1, -1):
        m[y, x:] = 1
        if y: lo = max(x - 1, 0); x = lo + int(np.argmin(c[y - 1, lo:x + 2]))
    return m

def quilt(srcs, W, H, bw, bh, ov, soft=.8):           # image quilting: best-overlap patches joined along minimum-error seams
    out = np.zeros((H + bh, W + bw, 3), np.float32); used = []
    lum = [s.mean(-1) for s in srcs]
    for y in range(0, H, bh - ov):
        for x in range(0, W, bw - ov):
            tgt = out[y:y + bh, x:x + bw]; mask = np.zeros((bh, bw))
            if x: mask[:, :ov] = 1
            if y: mask[:ov, :] = 1
            T = tgt.mean(-1) * mask; cands = []
            for i, s in enumerate(lum):
                shape = s.shape; f = lambda v: np.fft.rfft2(v, shape)
                corr = lambda a, k: np.fft.irfft2(f(a) * np.conj(f(k)), shape)[:shape[0] - bh + 1, :shape[1] - bw + 1]
                e = corr(s * s, mask) - 2 * corr(s, T) + (T * T).sum()
                e = np.maximum(e, 0) + rng.random(e.shape) * 1e-6
                for j, px, py in used:                       # do not repeat a patch close to one already used
                    if j == i: e[max(py - bh // 4, 0):py + bh // 4, max(px - bw // 4, 0):px + bw // 4] *= 1.6
                cands.append(e)
            lim = min(e.min() for e in cands) * 1.25 + 1e-3
            ok = [(i, py, px) for i, e in enumerate(cands) for py, px in zip(*np.nonzero(e <= lim))]
            i, py, px = ok[rng.integers(len(ok))]; used.append((i, int(px), int(py)))
            blk = srcs[i][py:py + bh, px:px + bw]; m = np.ones((bh, bw), np.float32)
            err = ((blk - tgt) ** 2).sum(-1)
            if x: m[:, :ov] *= cut(err[:, :ov])
            if y: m[:ov, :] *= cut(err[:ov, :].T).T
            m = np.clip(blur(m, .8, soft), 0, 1)[..., None]
            if not x and not y: m[:] = 1
            elif not x: m[ov:] = 1
            elif not y: m[:, ov:] = 1
            else: m[ov:, ov:] = 1
            out[y:y + bh, x:x + bw] = tgt * (1 - m) + blk * m
    return out[:H, :W]

def finish(name, detail, height, k, rough, gain):
    H, W = 2000, 2000
    col = BASE + detail * gain
    col += BASE - col.reshape(-1, 3).mean(0, dtype=np.float64)
    x = np.arange(W)[None, :] % 1000 + .5; y = np.arange(H)[:, None] + .5
    grout = (np.minimum(x, 1000 - x) < 1.6) | (np.minimum(y, H - y) < 1.6)          # 2 mm joints
    col[grout] = BASE * .88
    h = height.copy(); h[grout] = -1.15; h = blur(h, .6, .6)
    dx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) / 2; dy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) / 2
    n = np.stack([-dx * k, dy * k, np.ones_like(h)], -1); n /= np.linalg.norm(n, axis=-1, keepdims=True)
    r = np.where(grout, .9, rough)
    def save(a, slot, q): Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)).save(f'public/assets/textures/{name}_{slot}.webp', quality=q)
    save(col, 'map', 90); save((n * .5 + .5) * 255, 'nor', 88); save(np.repeat(r[..., None] * 255, 3, -1), 'rough', 80)

# plain tile: clean area right of the price card and below the stand-off; speckle has no direction, so turned copies are used too
p = source((560, 1290, 1495, 1995))
plain = np.concatenate([quilt([p, p[::-1, ::-1], p[:, ::-1], p[::-1]], 1000, 2000, 220, 220, 56) for _ in range(2)], 1)
lp = plain.mean(-1); hp = np.clip((blur(lp, 1, 1) - blur(lp, 8, 8)) / 12, -1, 1)
finish('oregonCream', plain, hp * .25, 1.6, .72, 1.0)

# groove tile: clean area right of the price card, above the stand-off; grooves keep their slight slant against the tile edge
g = source((540, 0, 1495, 868), lean=.037)
groove = np.concatenate([quilt([g], 1000, 2000, 240, 520, 150, soft=9) for _ in range(2)], 1)
lg = groove.mean(-1)
hg = blur(lg, .9, 4) - blur(lg, 11, 4); hg = np.clip(hg / (2 * hg.std()), -1, 1)      # dark lines = grooves, about 1.2 mm deep
finish('oregonGroove', groove, hg, 2.2, .75, .8)
