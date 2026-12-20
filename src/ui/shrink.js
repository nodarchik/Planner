// A photo file decoded, scaled to `max` px on the long side and re-encoded as JPEG; a 96 px thumbnail comes with it. Shared by the assistant chat and the notes.
// qualities: tried in order until the JPEG is at most `cap` bytes (the last one is kept either way).
export async function shrink(file, { max = 1568, qualities = [0.8], cap = Infinity } = {}) {
  const bmp = await createImageBitmap(file);
  try {
    let size = [0, 0];
    const jpg = (m, q) => {
      const k = Math.min(1, m / Math.max(bmp.width, bmp.height)),
        c = document.createElement('canvas'),
        x = c.getContext('2d');
      c.width = Math.max(1, Math.round(bmp.width * k));
      c.height = Math.max(1, Math.round(bmp.height * k));
      size = [c.width, c.height];
      x.fillStyle = '#fff';
      x.fillRect(0, 0, c.width, c.height);
      x.drawImage(bmp, 0, 0, c.width, c.height);
      return c.toDataURL('image/jpeg', q);
    };
    let data = '';
    for (const q of qualities) {
      data = jpg(max, q).split(',')[1];
      if ((data.length * 3) / 4 <= cap) break;
    }
    const [w, h] = size;
    return {
      name: (file.name || 'photo').replace(/[\r\n[\]]/g, ' ').slice(0, 60),
      data,
      w,
      h,
      thumb: jpg(96, 0.7),
    };
  } finally {
    if (bmp.close) bmp.close();
  }
}
