import * as THREE from 'three';

const OFF = !!import.meta.env.VITE_NO_ASSETS;
const yieldToMain = () =>
  window.scheduler?.yield ? window.scheduler.yield() : new Promise((r) => setTimeout(r, 0));

/* ================= procedural noise ================= */
let SEED = 11;
export function reseed(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  SEED = ((h >>> 0) % 2147483646) + 1;
} // one stream per item id
export const rand = () => {
  SEED = (SEED * 16807) % 2147483647;
  return (SEED - 1) / 2147483646;
};
export function vnoise(nx, ny = nx) {
  const g = new Float32Array(nx * ny);
  for (let i = 0; i < g.length; i++) g[i] = rand();
  return (u, v) => {
    const x = u * nx,
      y = v * ny,
      xi = Math.floor(x),
      yi = Math.floor(y),
      xf = x - xi,
      yf = y - yi;
    let x0 = xi % nx;
    if (x0 < 0) x0 += nx;
    let y0 = yi % ny;
    if (y0 < 0) y0 += ny;
    const x1 = x0 + 1 === nx ? 0 : x0 + 1,
      y1 = y0 + 1 === ny ? 0 : y0 + 1;
    const sx = xf * xf * (3 - 2 * xf),
      sy = yf * yf * (3 - 2 * yf);
    const row0 = y0 * nx,
      row1 = y1 * nx;
    const a = g[row0 + x0],
      b = g[row0 + x1],
      c = g[row1 + x0],
      d = g[row1 + x1];
    return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
  };
}
function fbm(list) {
  const ns = list.map((o) => (Array.isArray(o) ? vnoise(o[0], o[1]) : vnoise(o)));
  return (u, v) => {
    let s = 0,
      a = 1,
      t = 0;
    for (const f of ns) {
      s += f(u, v) * a;
      t += a;
      a *= 0.55;
    }
    return s / t;
  };
}

const flatTex = (r, g, b, srgb) => {
  const t = new THREE.DataTexture(new Uint8Array([r, g, b, 255]), 1, 1);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.needsUpdate = true;
  t.userData = { shared: true };
  return t;
};

// builds color / normal / roughness textures from a per-pixel function (sliced across tasks to stay under 50 ms)
async function makeSet(size, strength, fn, { skipMaps = false } = {}) {
  const N = size * size,
    col = new Uint8ClampedArray(N * 4),
    CHUNK = 256;
  const rgh = skipMaps ? null : new Uint8ClampedArray(N * 4),
    hgt = skipMaps ? null : new Float32Array(N),
    nrm = skipMaps ? null : new Uint8ClampedArray(N * 4);
  const o = [0, 0, 0, 0, 0];
  for (let y0 = 0; y0 < size; y0 += CHUNK) {
    const y1 = Math.min(size, y0 + CHUNK);
    for (let y = y0; y < y1; y++)
      for (let x = 0; x < size; x++) {
        fn((x + 0.5) / size, (y + 0.5) / size, o);
        const i = y * size + x,
          j = i * 4;
        col[j] = o[0];
        col[j + 1] = o[1];
        col[j + 2] = o[2];
        col[j + 3] = 255;
        if (!skipMaps) {
          hgt[i] = o[3];
          const r = Math.max(0, Math.min(255, o[4] * 255));
          rgh[j] = r;
          rgh[j + 1] = r;
          rgh[j + 2] = r;
          rgh[j + 3] = 255;
        }
      }
    if (y1 < size) await yieldToMain();
  }
  if (!skipMaps) {
    for (let y0 = 0; y0 < size; y0 += CHUNK) {
      const y1 = Math.min(size, y0 + CHUNK);
      for (let y = y0; y < y1; y++)
        for (let x = 0; x < size; x++) {
          const l = hgt[y * size + ((x - 1 + size) % size)],
            r = hgt[y * size + ((x + 1) % size)];
          const u = hgt[((y - 1 + size) % size) * size + x],
            d = hgt[((y + 1) % size) * size + x];
          let nx = (l - r) * strength,
            ny = (u - d) * strength,
            nz = 1;
          const len = Math.hypot(nx, ny, nz);
          const j = (y * size + x) * 4;
          nrm[j] = ((nx / len) * 0.5 + 0.5) * 255;
          nrm[j + 1] = ((ny / len) * 0.5 + 0.5) * 255;
          nrm[j + 2] = ((nz / len) * 0.5 + 0.5) * 255;
          nrm[j + 3] = 255;
        }
      if (y1 < size) await yieldToMain();
    }
  }
  const tex = (data, srgb) => {
    const c = document.createElement('canvas');
    c.width = c.height = size;
    c.getContext('2d').putImageData(new ImageData(data, size, size), 0, 0);
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 8;
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.userData = { shared: true };
    return t;
  };
  return {
    map: tex(col, true),
    normalMap: skipMaps ? flatTex(128, 128, 255, false) : tex(nrm, false),
    roughnessMap: skipMaps ? flatTex(215, 215, 215, false) : tex(rgh, false),
  };
}
let chevronPlank;
const CHEVRON_PW = 4 / 14;
// chevron layout; `plank(pid, across, along, o)` paints one plank pixel
const chevronFn = (plank) => (u, v, o) => {
  const x = u * 4,
    c = Math.floor(x),
    lx = x - c,
    d = Math.abs(lx - 0.5),
    q = (v * 4 + d) / CHEVRON_PW,
    id = Math.floor(q),
    across = q - id;
  const along = ((((v * 4 - d) * 0.25) % 1) + 1) % 1,
    pid = (id + c * 37) % 96;
  const gap = across < 0.012 || across > 0.988 || d < 0.004 || lx < 0.004 || lx > 0.996;
  if (gap) {
    o[0] = 120;
    o[1] = 96;
    o[2] = 72;
    o[3] = -1;
    o[4] = 0.9;
  } else plank(pid, across, along, o);
};
// chevron colour map with the grain of a scanned oak image (one random window of the scan per plank); the layout stays procedural
export async function chevronFromScan(img) {
  const N = 512,
    c = document.createElement('canvas');
  c.width = c.height = N;
  const cx = c.getContext('2d');
  cx.drawImage(img, 0, 0, N, N);
  const px = cx.getImageData(0, 0, N, N).data;
  const k = [1.05, 1.1, 1.15],
    fr = (n) => n - Math.floor(n);
  const set = await makeSet(
    1024,
    6,
    chevronFn((pid, across, along, o) => {
      chevronPlank(pid, across, along, o);
      const i =
        (Math.floor(fr(along * 0.5 + pid * 0.61) * N) * N +
          Math.floor((fr(pid * 0.37) * 0.85 + across * 0.08) * N)) *
        4;
      for (let j = 0; j < 3; j++) o[j] = px[i + j] * k[j] * o.tone;
    }),
    { skipMaps: true },
  );
  set.map.repeat.set(1 / 2.4, 1 / 2.4);
  return set.map;
}
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const SETS = {};
export async function buildTextures() {
  // European oak planks, 8 per tile, staggered joints (512px: floors in Soft classic are chevron)
  {
    const grain = vnoise(96, 3),
      fine = fbm([
        [256, 16],
        [512, 32],
      ]),
      knots = vnoise(24, 6);
    const off = [],
      tone = [];
    for (let i = 0; i < 8; i++) off.push(rand());
    for (let i = 0; i < 16; i++) tone.push(rand());
    SETS.oak = await makeSet(512, 6, (u, v, o) => {
      const c = Math.floor(u * 8),
        lu = u * 8 - c,
        vv = (v + off[c]) % 1,
        p = Math.floor(vv * 2),
        lv = vv * 2 - p,
        id = c * 2 + p;
      const g = grain((u + id * 0.13) % 1, vv),
        f = fine(u, (vv + id * 0.31) % 1),
        k = Math.pow(knots((u + id * 0.07) % 1, vv), 6);
      const t = 0.86 + 0.26 * tone[id],
        s = (0.82 + 0.3 * g + 0.12 * f) * t - k * 0.35;
      const gap = lu < 0.006 || lu > 0.994 || lv < 0.003 || lv > 0.997;
      o[0] = gap ? 70 : 201 * s;
      o[1] = gap ? 52 : 163 * s;
      o[2] = gap ? 36 : 120 * s;
      o[3] = gap ? -1 : g * 0.35 + f * 0.25;
      o[4] = gap ? 0.9 : 0.42 + 0.25 * (1 - g);
    });
  }
  await yieldToMain();
  // honed travertine with banding and pores
  {
    const band = fbm([
        [3, 40],
        [6, 90],
      ]),
      warp = fbm([4, 8]),
      pore = vnoise(220, 90),
      pore2 = vnoise(400, 160),
      tint = fbm([5, 10]);
    SETS.trav = await makeSet(1024, 5, (u, v, o) => {
      const b = band(u, (v + warp(u, v) * 0.08) % 1),
        p = Math.max(0, pore(u, v) - 0.78) * 4 + Math.max(0, pore2(u, v) - 0.86) * 5,
        t = tint(u, v);
      const s = 0.86 + 0.2 * b;
      o[0] = (236 - 30 * p) * s + 8 * t;
      o[1] = (222 - 34 * p) * s;
      o[2] = (201 - 40 * p) * s - 6 * t;
      o[3] = -p * 0.9 + b * 0.1;
      o[4] = 0.34 + p * 0.5;
    });
  }
  await yieldToMain();
  // Rosso Levanto polished marble
  {
    const f1 = fbm([3, 6, 12, 24]),
      f2 = fbm([5, 10, 20, 40, 80]),
      cloud = fbm([2, 4, 8]);
    SETS.marble = await makeSet(1024, 1, (u, v, o) => {
      const w = Math.sin(2 * Math.PI * (u * 2 + v * 1) + 7 * f1(u, v)),
        w2 = Math.sin(2 * Math.PI * (u * 3 - v * 2) + 9 * f2(u, v));
      const vein =
        Math.pow(1 - Math.abs(w), 24) +
        0.45 * Math.pow(1 - Math.abs(w2), 40) +
        0.15 * Math.pow(1 - Math.abs(w2), 6);
      const c = cloud(u, v),
        k = clamp01(vein);
      o[0] = (118 + 50 * c) * (1 - k) + 226 * k;
      o[1] = (38 + 16 * c) * (1 - k) + 206 * k;
      o[2] = (32 + 12 * c) * (1 - k) + 194 * k;
      o[3] = 0;
      o[4] = 0.07 + 0.05 * c;
    });
  }
  await yieldToMain();
  // fine plaster / paint (normal/roughness upgraded by scanned WebP unless VITE_NO_ASSETS)
  {
    const f = fbm([16, 32, 64, 128, 256]),
      b = fbm([4, 8]);
    SETS.plaster = await makeSet(
      512,
      2.5,
      (u, v, o) => {
        const n = f(u, v),
          m = b(u, v);
        const s = 0.975 + 0.03 * m;
        o[0] = 244 * s;
        o[1] = 239 * s;
        o[2] = 232 * s;
        o[3] = n;
        o[4] = 0.88 + 0.08 * n;
      },
      { skipMaps: !OFF },
    );
  }
  await yieldToMain();
  // microcement
  {
    const f = fbm([3, 6, 12, 24, 48]),
      g = fbm([64, 128, 256]);
    SETS.micro = await makeSet(
      512,
      3,
      (u, v, o) => {
        const n = f(u, v),
          m = g(u, v);
        const s = 0.86 + 0.2 * n;
        o[0] = 214 * s;
        o[1] = 203 * s;
        o[2] = 190 * s;
        o[3] = m * 0.6 + n * 0.4;
        o[4] = 0.55 + 0.3 * m;
      },
      { skipMaps: !OFF },
    );
  }
  await yieldToMain();
  // bouclé (looped yarn) – neutral, tinted by material color
  {
    const a = vnoise(110),
      b = vnoise(55),
      c = vnoise(220);
    SETS.boucle = await makeSet(
      512,
      9,
      (u, v, o) => {
        const h = Math.sqrt(Math.abs(a(u, v) - 0.5) * 2) * 0.55 + b(u, v) * 0.3 + c(u, v) * 0.15;
        const s = 0.78 + 0.22 * h;
        o[0] = o[1] = o[2] = 255 * s;
        o[3] = h;
        o[4] = 1;
      },
      { skipMaps: !OFF },
    );
  }
  await yieldToMain();
  // linen weave
  {
    const slub = vnoise(6, 300),
      slub2 = vnoise(300, 6),
      fz = vnoise(256);
    SETS.linen = await makeSet(
      512,
      5,
      (u, v, o) => {
        const n = 96,
          cu = Math.floor(u * n),
          cv = Math.floor(v * n);
        const wu = 0.5 + 0.5 * Math.sin(Math.PI * (u * n - cu)),
          wv = 0.5 + 0.5 * Math.sin(Math.PI * (v * n - cv));
        const over = (cu + cv) % 2 === 0,
          h = (over ? wu : wv) * (0.8 + 0.4 * (over ? slub(u, v) : slub2(u, v))) + fz(u, v) * 0.15;
        const s = 0.86 + 0.14 * h;
        o[0] = o[1] = o[2] = 255 * s;
        o[3] = h;
        o[4] = 0.92;
      },
      { skipMaps: !OFF },
    );
  }
  await yieldToMain();
  // velvet pile
  {
    const f = fbm([128, 256]),
      w = fbm([
        [4, 16],
        [8, 32],
      ]);
    SETS.velvet = await makeSet(
      512,
      2,
      (u, v, o) => {
        const n = f(u, v),
          m = w(u, v);
        const s = 0.9 + 0.1 * m;
        o[0] = o[1] = o[2] = 255 * s;
        o[3] = n;
        o[4] = 0.75 + 0.2 * n;
      },
      { skipMaps: !OFF },
    );
  }
  await yieldToMain();
  // generic wood grain (tinted by material color)
  {
    const g = vnoise(64, 3),
      r = fbm([
        [6, 1],
        [12, 2],
      ]),
      fine = fbm([[256, 12]]);
    SETS.wood = await makeSet(
      512,
      3,
      (u, v, o) => {
        const ring = 0.5 + 0.5 * Math.sin(2 * Math.PI * (u * 9 + 3.5 * r(u, v)));
        const gg = g(u, v),
          f = fine(u, v);
        const s = 0.72 + 0.16 * ring + 0.1 * gg + 0.06 * f;
        o[0] = o[1] = o[2] = 255 * s;
        o[3] = ring * 0.4 + f * 0.3;
        o[4] = 0.38 + 0.22 * (1 - ring);
      },
      { skipMaps: !OFF },
    );
  }
  await yieldToMain();
  // thermo-ash decking
  {
    const grain = vnoise(80, 3),
      fine = fbm([[256, 10]]),
      tone = [];
    for (let i = 0; i < 10; i++) tone.push(rand());
    SETS.deck = await makeSet(1024, 6, (u, v, o) => {
      const c = Math.floor(u * 10),
        lu = u * 10 - c;
      const gap = lu < 0.025 || lu > 0.975;
      const g = grain((u + c * 0.17) % 1, v),
        f = fine(u, (v + c * 0.23) % 1),
        s = (0.8 + 0.25 * g + 0.1 * f) * (0.85 + 0.3 * tone[c]);
      o[0] = gap ? 30 : 128 * s;
      o[1] = gap ? 24 : 98 * s;
      o[2] = gap ? 20 : 74 * s;
      o[3] = gap ? -1.5 : g * 0.4;
      o[4] = gap ? 1 : 0.6 + 0.2 * g;
    });
  }
  await yieldToMain();
  // light oak chevron (Hungarian point): 4 columns per tile, 45° planks meeting on each column's centre line
  {
    const grain = vnoise(96, 3),
      fine = fbm([
        [256, 16],
        [512, 32],
      ]),
      tone = [];
    for (let i = 0; i < 96; i++) tone.push(rand());
    chevronPlank = (pid, across, along, o) => {
      const g = grain((((across * 0.3 + pid * 0.173) % 1) + 1) % 1, along),
        f = fine((((across * 0.5 + pid * 0.29) % 1) + 1) % 1, (along * 2) % 1);
      const t = 0.9 + 0.18 * tone[pid],
        sh = (0.86 + 0.22 * g + 0.1 * f) * t;
      o[0] = 214 * sh;
      o[1] = 182 * sh;
      o[2] = 140 * sh;
      o[3] = g * 0.3 + f * 0.25;
      o[4] = 0.5 + 0.2 * (1 - g);
      o.tone = t;
    };
    SETS.chevron = await makeSet(1024, 6, chevronFn(chevronPlank));
  }
  await yieldToMain();
  // ceramic wall tile 60 × 120 cm with thin grout; one 1.2 m texture holds two tiles side by side
  {
    const f = fbm([3, 6, 12, 24, 48]),
      g = vnoise(256);
    SETS.tile = await makeSet(1024, 1.5, (u, v, o) => {
      const lu = (u * 2) % 1,
        gap = lu < 0.004 || lu > 0.996 || v < 0.003 || v > 0.997;
      const n = f(u, v),
        m = g(u, v),
        s = 0.96 + 0.04 * n + 0.02 * m;
      o[0] = gap ? 196 : 234 * s;
      o[1] = gap ? 188 : 226 * s;
      o[2] = gap ? 170 : 210 * s;
      o[3] = gap ? -1 : m * 0.15;
      o[4] = gap ? 0.9 : 0.4 + 0.15 * n;
    });
  }
  await yieldToMain();
  // CL KER Torla Marfil Matt porcelain 60 × 120 cm: cream, cloudy, thin white veins, thin grout; a 1.2 m texture holds two tiles side by side
  {
    const f = fbm([2, 4, 8, 16, 48]),
      w = fbm([3, 5]),
      g = vnoise(256),
      vn = vnoise(5, 3),
      vn2 = vnoise(9, 5);
    SETS.marfil = await makeSet(1024, 1.2, (u, v, o) => {
      const lu = (u * 2) % 1,
        gap = lu < 0.004 || lu > 0.996 || v < 0.003 || v > 0.997;
      const n = f(u, v),
        cl = w(u, v) - 0.5,
        a = Math.abs(vn(u + cl * 0.2, v + cl * 0.12) - 0.5),
        b = Math.abs(vn2(u + cl * 0.1, v + cl * 0.2) - 0.5);
      const vein = Math.max(a < 0.01 ? 1 - a / 0.01 : 0, b < 0.006 ? (1 - b / 0.006) * 0.6 : 0),
        s = 0.97 + 0.1 * (n - 0.5) + 0.06 * cl + 0.02 * g(u, v);
      o[0] = gap ? 198 : Math.min(255, 224 * s * (1 - vein * 0.3) + 255 * vein * 0.3);
      o[1] = gap ? 188 : Math.min(255, 211 * s * (1 - vein * 0.3) + 255 * vein * 0.3);
      o[2] = gap ? 170 : Math.min(255, 190 * s * (1 - vein * 0.3) + 250 * vein * 0.3);
      o[3] = gap ? -1 : g(u, v) * 0.1;
      o[4] = gap ? 0.9 : 0.65 + 0.05 * n;
    });
  }
  await yieldToMain();
  // fluted relief tile 60 x 120 cm, 10 vertical half-round flutes per tile, thin grout; a 1.2 m texture holds two tiles side by side (the scan replaces it)
  {
    const f = fbm([2, 4, 8]);
    SETS.fluted = await makeSet(1024, 1.2, (u, v, o) => {
      const lu = (u * 2) % 1,
        gap = lu < 0.003 || lu > 0.997 || v < 0.002 || v > 0.998,
        x = ((lu * 10) % 1) * 2 - 1,
        nz = Math.sqrt(1 - x * x * 0.86);
      const s = (1 - 0.09 * (1 - nz) - 0.03 * x) * (0.99 + 0.02 * f(u, v));
      o[0] = gap ? 219 : 233 * s;
      o[1] = gap ? 213 : 227 * s;
      o[2] = gap ? 201 : 215 * s;
      o[3] = gap ? -1 : x * 0.9;
      o[4] = gap ? 0.9 : 0.6;
    });
  }
  await yieldToMain();
  // light cream travertine-look porcelain 60 x 120 cm, matte, thin grout; a 1.2 m texture holds two tiles side by side (the scan replaces it)
  {
    const f = fbm([2, 4, 8, 16, 48]),
      g = vnoise(256),
      vn = vnoise(6, 3);
    SETS.travertine60 = await makeSet(1024, 1.2, (u, v, o) => {
      const lu = (u * 2) % 1,
        gap = lu < 0.004 || lu > 0.996 || v < 0.003 || v > 0.997;
      const n = f(u, v),
        a = Math.abs(vn(u, (v * 3) % 1) - 0.5),
        vein = a < 0.02 ? (1 - a / 0.02) * 0.5 : 0,
        s = 0.97 + 0.08 * (n - 0.5) - 0.05 * vein + 0.02 * g(u, v);
      o[0] = gap ? 214 : 230 * s;
      o[1] = gap ? 205 : 219 * s;
      o[2] = gap ? 188 : 198 * s;
      o[3] = gap ? -1 : g(u, v) * 0.15;
      o[4] = gap ? 0.9 : 0.7 + 0.05 * n;
    });
  }
  await yieldToMain();
  // onyx wave relief tile 33.3 × 55 cm portrait, thin grout; one 3.3 m texture holds 10 × 6 tiles (the scan replaces it; waves are vertical bands)
  {
    const f = fbm([2, 4, 8, 16]);
    SETS.onyxWave = await makeSet(1024, 2, (u, v, o) => {
      const lu = (u * 10) % 1,
        lv = (v * 6) % 1,
        gap = lu < 0.006 || lu > 0.994 || lv < 0.01 || lv > 0.99;
      const wv = Math.sin((u * 10 * 3 + Math.sin(v * 6 * 2.2) * 0.5) * Math.PI * 2) * 0.5 + 0.5,
        n = f(u, v),
        s = 0.93 + 0.08 * wv + 0.04 * n;
      o[0] = gap ? 214 : 232 * s;
      o[1] = gap ? 206 : 224 * s;
      o[2] = gap ? 192 : 208 * s;
      o[3] = gap ? -1 : wv * 0.5;
      o[4] = gap ? 0.9 : 0.4;
    });
  }
  await yieldToMain();
  // Pamesa RLV.LIN BEIGE MT 60 × 120 cm: beige matt, 50 vertical ribs per tile with narrow grooves, thin grout; a 1.2 m texture holds two tiles side by side (the scan replaces it)
  {
    const f = fbm([2, 4, 8]),
      g = vnoise(256);
    SETS.linBeige = await makeSet(1024, 1.5, (u, v, o) => {
      const lu = (u * 2) % 1,
        gap = lu < 0.003 || lu > 0.997 || v < 0.0015 || v > 0.9985,
        r = (lu * 50) % 1,
        groove = r < 0.16 || r > 0.84;
      const s = (groove ? 0.83 : 1) * (0.97 + 0.03 * f(u, v) + 0.05 * (g(u, v) - 0.5));
      o[0] = gap ? 178 : 212 * s;
      o[1] = gap ? 169 : 203 * s;
      o[2] = gap ? 155 : 191 * s;
      o[3] = gap ? -1 : groove ? -1 : g(u, v) * 0.1;
      o[4] = gap ? 0.9 : 0.72;
    });
  }
  await yieldToMain();
  // KERATILE Oregon 60 × 120 cm, cream matt: plain limestone speckle, and the grooved one (about 80 slightly slanted irregular grooves per tile); 1.2 m = two tiles (the scans replace them)
  {
    const f = fbm([2, 4, 8, 16, 48]),
      g = vnoise(256),
      w = vnoise(24, 3);
    for (const [name, grooved] of [
      ['oregonCream', false],
      ['oregonGroove', true],
    ])
      SETS[name] = await makeSet(1024, 1.5, (u, v, o) => {
        const lu = (u * 2) % 1,
          gap = lu < 0.003 || lu > 0.997 || v < 0.0015 || v > 0.9985,
          r = (((lu * 80 + v * 13 + 1.5 * w(u, v)) % 1) + 1) % 1,
          groove = grooved && r < 0.35 && g(u, (v * 8) % 1) > 0.2;
        const s = (groove ? 0.91 : 1) * (0.96 + 0.06 * f(u, v) + 0.04 * (g(u, v) - 0.5));
        o[0] = gap ? 187 : 214 * s;
        o[1] = gap ? 180 : 205 * s;
        o[2] = gap ? 167 : 190 * s;
        o[3] = gap ? -1 : groove ? -1 : g(u, v) * 0.1;
        o[4] = gap ? 0.9 : 0.72;
      });
  }
  await yieldToMain();
  // wool rug
  {
    const a = vnoise(90),
      b = vnoise(180),
      c = fbm([4, 8]);
    SETS.wool = await makeSet(512, 7, (u, v, o) => {
      const h = a(u, v) * 0.6 + b(u, v) * 0.4,
        m = c(u, v);
      const s = 0.82 + 0.14 * h + 0.06 * m;
      o[0] = o[1] = o[2] = 255 * s;
      o[3] = h;
      o[4] = 1;
    });
  }
  await yieldToMain();
  initCanvasTex();
}
const texCache = {};
export function texFor(set, tile) {
  const k = set + '@' + tile;
  if (texCache[k]) return texCache[k];
  const s = SETS[set],
    r = {};
  for (const n of ['map', 'normalMap', 'roughnessMap']) {
    if (s.scanned?.[n]) {
      r[n] = s.scanned[n];
      continue;
    }
    const t = s[n].clone();
    t.repeat.set(1 / tile, 1 / tile);
    t.needsUpdate = true;
    t.userData = { shared: true };
    r[n] = t;
  }
  return (texCache[k] = r);
}
export function replaceScannedTexture(set, slot, tex) {
  const s = SETS[set];
  if (!s) return;
  (s.scanned ||= {})[slot] = tex;
  const old = new Set();
  if (s[slot] && s[slot] !== tex) {
    old.add(s[slot]);
    s[slot] = tex;
  }
  for (const [k, r] of Object.entries(texCache)) {
    if (k.startsWith(set + '@') && r[slot] && r[slot] !== tex) {
      old.add(r[slot]);
      r[slot] = tex;
    }
  }
  old.forEach((t) => t.dispose());
}

/* ================= canvas images: TV, art, hob ================= */
function canvasTex(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  t.userData = { shared: true };
  return t;
}
export let tvTex, art1Tex, art2Tex, hobTex;
function initCanvasTex() {
  if (tvTex) return;
  tvTex = canvasTex(1280, 720, (g, w, h) => {
    const sky = g.createLinearGradient(0, 0, 0, h * 0.7);
    sky.addColorStop(0, '#2b3a6b');
    sky.addColorStop(0.45, '#c96b5a');
    sky.addColorStop(1, '#f5b77a');
    g.fillStyle = sky;
    g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(255,224,170,.95)';
    g.beginPath();
    g.arc(w * 0.62, h * 0.56, h * 0.07, 0, 7);
    g.fill();
    const layers = [
      ['#b45a3c', 0.58],
      ['#8a3f2e', 0.66],
      ['#5e2b26', 0.76],
      ['#38191a', 0.88],
    ];
    layers.forEach(([c, y], i) => {
      g.fillStyle = c;
      g.beginPath();
      g.moveTo(0, h);
      for (let x = 0; x <= w; x += 8)
        g.lineTo(
          x,
          h * y +
            Math.sin((x / w) * (3 + i) * Math.PI + i) * h * 0.04 +
            Math.sin((x / w) * 11 + i * 2) * h * 0.012,
        );
      g.lineTo(w, h);
      g.fill();
    });
  });
  art1Tex = canvasTex(700, 1000, (g, w, h) => {
    g.fillStyle = '#efe6d8';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#c1623d';
    g.beginPath();
    g.moveTo(w * 0.18, h * 0.86);
    g.lineTo(w * 0.18, h * 0.45);
    g.arc(w * 0.5, h * 0.45, w * 0.32, Math.PI, 0);
    g.lineTo(w * 0.82, h * 0.86);
    g.fill();
    g.fillStyle = '#8c9a7e';
    g.beginPath();
    g.arc(w * 0.66, h * 0.3, w * 0.14, 0, 7);
    g.fill();
    g.fillStyle = '#4a2e22';
    g.fillRect(w * 0.18, h * 0.86, w * 0.64, h * 0.012);
    g.strokeStyle = '#4a2e22';
    g.lineWidth = 3;
    g.beginPath();
    g.arc(w * 0.5, h * 0.45, w * 0.2, Math.PI, 0);
    g.stroke();
  });
  art2Tex = canvasTex(1000, 700, (g, w, h) => {
    g.fillStyle = '#e9dccb';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#d99a4e';
    g.beginPath();
    g.arc(w * 0.35, h * 0.42, h * 0.18, 0, 7);
    g.fill();
    [
      ['#a5683f', 0.62],
      ['#7d8b6d', 0.74],
      ['#4a3a2c', 0.86],
    ].forEach(([c, y], i) => {
      g.fillStyle = c;
      g.beginPath();
      g.moveTo(0, h);
      for (let x = 0; x <= w; x += 10)
        g.lineTo(x, h * y + Math.sin((x / w) * Math.PI * (1.5 + i * 0.5) + i) * h * 0.06);
      g.lineTo(w, h);
      g.fill();
    });
  });
  hobTex = canvasTex(700, 400, (g, w, h) => {
    g.fillStyle = '#0c0c0d';
    g.fillRect(0, 0, w, h);
    g.strokeStyle = 'rgba(255,255,255,.22)';
    g.lineWidth = 3;
    [
      [0.25, 0.3, 0.2],
      [0.25, 0.72, 0.14],
      [0.72, 0.3, 0.14],
      [0.72, 0.7, 0.2],
    ].forEach(([x, y, r]) => {
      g.beginPath();
      g.arc(x * w, y * h, r * h, 0, 7);
      g.stroke();
    });
    g.fillStyle = 'rgba(255,255,255,.35)';
    for (let i = 0; i < 6; i++) {
      g.beginPath();
      g.arc(w * (0.38 + i * 0.045), h * 0.93, 3, 0, 7);
      g.fill();
    }
  });
}
export function planar(tex, u0, v0, w, h, flipU = false) {
  const t = tex.clone();
  t.needsUpdate = true;
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  t.userData = { planarClone: true };
  if (flipU) {
    t.repeat.set(-1 / w, 1 / h);
    t.offset.set((u0 + w) / w, -v0 / h);
  } else {
    t.repeat.set(1 / w, 1 / h);
    t.offset.set(-u0 / w, -v0 / h);
  }
  return t;
}
