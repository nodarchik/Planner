// Downloads scanned PBR maps (diffuse, normal, roughness; 1k) from Poly Haven into public/assets/textures/ as WebP. The diffuse becomes avg * (1 + k * (ratio - 1)): avg = the procedural map's mean colour, ratio = pixel / scan mean (luminance, or per channel when w = 1), k = contrast; so tinted materials keep their colour. Set `maps` to skip the diffuse.
// Usage: node tools/fetch_textures.mjs   (sets listed in assets/textures.json; the procedural maps stay as fallback)
import fs from 'fs';
import { execFileSync } from 'child_process';
import sharp from 'sharp';
const list = JSON.parse(fs.readFileSync('assets/textures.json', 'utf8')),
  OUT = 'public/assets/textures';
const get = (url) =>
  execFileSync('curl', ['-sSfL', '-m', '120', '-A', 'asset-fetch/1.0', url], {
    maxBuffer: 1 << 28,
  });
// crop [x, y, w, h] and mirror it 2x2 so the result tiles without seams (a joint-free patch of the scan)
const mirror = async (img, [x, y, w, h]) => {
  const c = await sharp(img).extract({ left: x, top: y, width: w, height: h }).png().toBuffer(),
    fx = await sharp(c).flop().png().toBuffer(),
    fy = await sharp(c).flip().png().toBuffer(),
    fxy = await sharp(c).flip().flop().png().toBuffer();
  const m = await sharp({
    create: { width: 2 * w, height: 2 * h, channels: 3, background: '#000' },
  })
    .composite([
      { input: c, left: 0, top: 0 },
      { input: fx, left: w, top: 0 },
      { input: fy, left: 0, top: h },
      { input: fxy, left: w, top: h },
    ])
    .png()
    .toBuffer();
  return sharp(m).resize(1024, 1024).png().toBuffer();
};
for (const [set, cfg] of Object.entries(list)) {
  const files = JSON.parse(get(`https://api.polyhaven.com/files/${cfg.id}`));
  for (const [key, name] of [
    ['Diffuse', 'map'],
    ['nor_gl', 'nor'],
    ['Rough', 'rough'],
  ]) {
    if (cfg.maps && !cfg.maps.includes(name)) continue;
    const f = files[key] && files[key]['1k'] && (files[key]['1k'].jpg || files[key]['1k'].png);
    if (!f) {
      console.error(set, 'has no', key);
      continue;
    }
    const out = `${OUT}/${set}_${name}.webp`;
    let img = await sharp(get(f.url)).removeAlpha().resize(1024, 1024).toBuffer(),
      p = sharp(img);
    if (cfg.crop) ((img = await mirror(img, cfg.crop)), (p = sharp(img)));
    if (name === 'map') {
      const { data, info } = await sharp(img).raw().toBuffer({ resolveWithObject: true }),
        n = info.width * info.height,
        c = info.channels,
        lum = (i) => 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2],
        m = [0, 0, 0],
        ml = { v: 0 };
      for (let i = 0; i < n * c; i += c) {
        for (let j = 0; j < 3; j++) m[j] += data[i + j] / n;
        ml.v += lum(i) / n;
      }
      const w = cfg.w ?? 0,
        k = cfg.k ?? 1,
        out8 = Buffer.alloc(n * 3);
      for (let i = 0, o = 0; i < n * c; i += c)
        for (let j = 0; j < 3; j++, o++)
          out8[o] = Math.max(
            0,
            Math.min(
              255,
              cfg.avg[j] * (1 + k * ((w * data[i + j]) / m[j] + ((1 - w) * lum(i)) / ml.v - 1)),
            ),
          );
      p = sharp(out8, { raw: { width: info.width, height: info.height, channels: 3 } });
    }
    await p.webp({ quality: name === 'rough' ? 80 : name === 'nor' ? 88 : 85 }).toFile(out);
    console.log(out.padEnd(48), (fs.statSync(out).size / 1024).toFixed(0).padStart(5), 'kB');
  }
}
