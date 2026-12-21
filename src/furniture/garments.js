import * as THREE from 'three';

// Procedural garments on hangers for one wardrobe rail, merged into two vertex-coloured geometries (clothes, hangers) in the frame's (u, h, d) coordinates.
// Garment space: x across the shoulders, y up (0 = rod centre), z front; the rod runs along z. Shapes are lofted rings (superellipse sections) with soft pleats.
const PI = Math.PI,
  BAR = -0.085,
  SLOPE = 0.22,
  cache = new Map();
const PAL = [
  [0xf2eee6, 6],
  [0xe8dcc5, 6],
  [0xc9bca9, 6],
  [0xd4bd96, 5],
  [0xb08a5e, 3],
  [0xb9b9b5, 5],
  [0x4a4b4f, 3],
  [0x33425e, 3],
  [0x7f7d58, 2],
  [0x9ea88f, 3],
  [0xb87b64, 0.8],
  [0x7a4350, 0.8],
].map(([h, w]) => [new THREE.Color(h), w]);
const HANGER = [
  [0xd2b88f, 5],
  [0x9a7a52, 3],
  [0x1a1a1a, 4],
  [0xe9e5dc, 1],
];
const SPECS = {
  shirt: [0.65, 0.8, 28],
  jacket: [0.74, 0.9, 18],
  trousers: [0.55, 0.7, 14],
  skirt: [0.4, 0.55, 8],
  coat: [1.05, 1.35, 6],
  dress: [1.0, 1.3, 6],
};
const EXT = {
  shirt: [0.02, 0.04],
  jacket: [0.032, 0.055],
  coat: [0.038, 0.06],
  trousers: [0.036, 0.036],
  skirt: [0.05, 0.05],
  dress: [0.026, 0.034],
}; // z extent behind / in front of the hook plane
const sg = (v) => (v < 0 ? -1 : 1);

function hashRng(key) {
  let s = 2166136261;
  for (let i = 0; i < key.length; i++) s = Math.imul(s ^ key.charCodeAt(i), 16777619);
  s = ((s >>> 0) % 2147483646) + 1;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

class Part {
  constructor() {
    this.p = [];
    this.c = [];
    this.i = [];
  }
  v(x, y, z, r = 1, g = r, b = r) {
    this.p.push(x, y, z);
    this.c.push(r, g, b);
    return this.p.length / 3 - 1;
  }
  t(a, b, c) {
    this.i.push(a, b, c);
  }
  // flip the triangles from `from` on when they face the part's centroid (closed shapes), so normals point outward
  outward(from, v0) {
    const p = this.p,
      n = p.length / 3 - v0;
    let cx = 0,
      cy = 0,
      cz = 0;
    for (let k = v0; k < v0 + n; k++) {
      cx += p[3 * k];
      cy += p[3 * k + 1];
      cz += p[3 * k + 2];
    }
    cx /= n;
    cy /= n;
    cz /= n;
    let s = 0;
    for (let k = from; k < this.i.length; k += 3) {
      const [a, b, c] = [this.i[k] * 3, this.i[k + 1] * 3, this.i[k + 2] * 3];
      const ux = p[b] - p[a],
        uy = p[b + 1] - p[a + 1],
        uz = p[b + 2] - p[a + 2],
        wx = p[c] - p[a],
        wy = p[c + 1] - p[a + 1],
        wz = p[c + 2] - p[a + 2];
      s +=
        (uy * wz - uz * wy) * (p[a] - cx) +
        (uz * wx - ux * wz) * (p[a + 1] - cy) +
        (ux * wy - uy * wx) * (p[a + 2] - cz);
    }
    if (s < 0)
      for (let k = from; k < this.i.length; k += 3) {
        const t = this.i[k + 1];
        this.i[k + 1] = this.i[k + 2];
        this.i[k + 2] = t;
      }
  }
  done() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setIndex(this.i);
    g.computeVertexNormals();
    return {
      p: g.attributes.position.array,
      n: g.attributes.normal.array,
      c: Float32Array.from(this.c),
      i: g.index.array,
    };
  }
}

// rows: { y, a, b, cx, cz (centre), sh (shoulder shear), m (colour), amp (pleat depth), wave (hem ripple) }; ring of N points on a superellipse
function loft(P, rows, N, { fk = 90, ph = 0, e = 2.2, cap = 'both' } = {}) {
  const f0 = P.i.length,
    v0 = P.p.length / 3,
    q = 2 / e,
    ring = [];
  for (const r of rows) {
    const ids = [];
    for (let k = 0; k < N; k++) {
      const th = (2 * PI * k) / N,
        c = Math.cos(th),
        s = Math.sin(th),
        px = sg(c) * Math.abs(c) ** q,
        pz = sg(s) * Math.abs(s) ** q;
      const x = (r.cx || 0) + r.a * px,
        fold = (r.amp || 0) * Math.sin(fk * x + ph + r.y * 4),
        z = (r.cz || 0) + r.b * pz + pz * fold;
      const y =
        r.y + (r.sh || 0) * (r.a - Math.abs(r.a * px)) + (r.wave || 0) * Math.sin(3 * th + ph);
      ids.push(P.v(x, y, z, (r.m ?? 1) * (pz < 0 ? 0.94 : 1)));
    }
    ring.push(ids);
  }
  for (let j = 0; j < rows.length - 1; j++)
    for (let k = 0; k < N; k++) {
      const a = ring[j][k],
        b = ring[j][(k + 1) % N],
        c = ring[j + 1][k],
        d = ring[j + 1][(k + 1) % N];
      P.t(a, c, b);
      P.t(b, c, d);
    }
  const fan = (ids, row) => {
    let x = 0,
      y = 0,
      z = 0;
    for (const id of ids) {
      x += P.p[3 * id];
      y += P.p[3 * id + 1];
      z += P.p[3 * id + 2];
    }
    const m = row.m ?? 1,
      ctr = P.v(x / N, y / N - (row.dip || 0), z / N, m);
    for (let k = 0; k < N; k++) P.t(ctr, ids[k], ids[(k + 1) % N]);
  };
  if (cap !== 'none') fan(ring[0], rows[0]);
  if (cap === 'both') fan(ring[rows.length - 1], rows[rows.length - 1]);
  P.outward(f0, v0);
}
// tube along points in the xy plane (round section, offset in z)
function wire(P, pts, r, N, col) {
  const f0 = P.i.length,
    v0 = P.p.length / 3,
    ring = [];
  pts.forEach((p, i) => {
    const a = pts[Math.max(0, i - 1)],
      b = pts[Math.min(pts.length - 1, i + 1)],
      tx = b[0] - a[0],
      ty = b[1] - a[1],
      l = Math.hypot(tx, ty) || 1,
      nx = -ty / l,
      ny = tx / l,
      ids = [];
    for (let k = 0; k < N; k++) {
      const th = (2 * PI * k) / N,
        c = Math.cos(th) * r,
        s = Math.sin(th) * r;
      ids.push(P.v(p[0] + nx * c, p[1] + ny * c, (p[2] || 0) + s, ...col));
    }
    ring.push(ids);
  });
  for (let j = 0; j < pts.length - 1; j++)
    for (let k = 0; k < N; k++) {
      const a = ring[j][k],
        b = ring[j][(k + 1) % N],
        c = ring[j + 1][k],
        d = ring[j + 1][(k + 1) % N];
      P.t(a, c, b);
      P.t(b, c, d);
    }
  for (const ids of [ring[0], ring[ring.length - 1]]) {
    const p = pts[ids === ring[0] ? 0 : pts.length - 1],
      ctr = P.v(p[0], p[1], p[2] || 0, ...col);
    for (let k = 0; k < N; k++) P.t(ctr, ids[k], ids[(k + 1) % N]);
  }
  P.outward(f0, v0);
}
function box(P, x, y, z, sx, sy, sz, col) {
  const f0 = P.i.length,
    v0 = P.p.length / 3,
    ids = [];
  for (const i of [-1, 1])
    for (const j of [-1, 1])
      for (const k of [-1, 1])
        ids.push(P.v(x + (i * sx) / 2, y + (j * sy) / 2, z + (k * sz) / 2, ...col));
  for (const q of [
    [0, 1, 3, 2],
    [4, 6, 7, 5],
    [0, 4, 5, 1],
    [2, 3, 7, 6],
    [0, 2, 6, 4],
    [1, 5, 7, 3],
  ]) {
    P.t(ids[q[0]], ids[q[1]], ids[q[2]]);
    P.t(ids[q[0]], ids[q[2]], ids[q[3]]);
  }
  P.outward(f0, v0);
}
// z of the front surface of triangles t0..t1 at (x, y)
function surfZ(P, t0, t1, x, y) {
  const p = P.p,
    ix = P.i;
  let best = -1e9;
  for (let k = t0; k < t1; k += 3) {
    const a = ix[k] * 3,
      b = ix[k + 1] * 3,
      c = ix[k + 2] * 3,
      ax = p[a],
      ay = p[a + 1],
      bx = p[b],
      by = p[b + 1],
      cx = p[c],
      cy = p[c + 1];
    const d = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy);
    if (Math.abs(d) < 1e-12) continue;
    const l1 = ((by - cy) * (x - cx) + (cx - bx) * (y - cy)) / d,
      l2 = ((cy - ay) * (x - cx) + (ax - cx) * (y - cy)) / d,
      l3 = 1 - l1 - l2;
    if (l1 < -1e-6 || l2 < -1e-6 || l3 < -1e-6) continue;
    best = Math.max(best, l1 * p[a + 2] + l2 * p[b + 2] + l3 * p[c + 2]);
  }
  return best < -1e8 ? 0.02 : best;
}
// strip laid on the front surface between y1 and y2 (xl(y) .. xr(y)), raised by off
function patch(P, surf, y1, y2, xl, xr, off, m, step = 0.04) {
  const ny = Math.max(1, Math.ceil((y1 - y2) / step)),
    ids = [];
  for (let j = 0; j <= ny; j++) {
    const y = y1 - ((y1 - y2) * j) / ny,
      a = xl(y),
      b = Math.max(xr(y), a + 0.003),
      row = [];
    for (let i = 0; i <= 3; i++) {
      const x = a + ((b - a) * i) / 3;
      row.push(P.v(x, y, surf(x, y) + off, m));
    }
    ids.push(row);
  }
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < 3; i++) {
      P.t(ids[j][i], ids[j + 1][i], ids[j][i + 1]);
      P.t(ids[j][i + 1], ids[j + 1][i], ids[j + 1][i + 1]);
    }
}
const buttons = (P, surf, y1, y2, n, m = 0.92) => {
  for (let k = 0; k < n; k++) {
    const y = y1 + ((y2 - y1) * k) / Math.max(1, n - 1);
    box(P, 0, y, surf(0, y) + 0.003, 0.009, 0.009, 0.004, [m, m, m]);
  }
};

function hangerOf(style, W, wood, hook) {
  const key = `h|${style}|${Math.round(W * 100)}|${wood}|${hook}`;
  let t = cache.get(key);
  if (t) return t;
  const P = new Part(),
    c = new THREE.Color(wood),
    hc = new THREE.Color(hook),
    hw = W / 2,
    col = [c.r, c.g, c.b],
    hk = [hc.r, hc.g, hc.b];
  if (style === 'v')
    wire(
      P,
      [-1, -0.5, 0, 0.5, 1].map((f) => [f * hw, BAR - SLOPE * hw * Math.abs(f) ** 1.25, 0]),
      0.006,
      6,
      col,
    );
  else {
    wire(
      P,
      [
        [-hw, BAR, 0],
        [hw, BAR, 0],
      ],
      0.006,
      6,
      col,
    );
    if (style === 'clip')
      for (const s of [-1, 1])
        box(P, s * hw * 0.5, BAR - 0.02, 0, 0.02, 0.04, 0.014, [0.08, 0.08, 0.08]);
  }
  wire(
    P,
    [
      [0, BAR, 0],
      [0, -0.0125, 0],
    ],
    0.0017,
    4,
    hk,
  );
  const arc = [];
  for (let i = 0; i <= 10; i++) {
    const a = -PI / 2 + (1.65 * PI * i) / 10;
    arc.push([0.0125 * Math.cos(a), 0.0125 * Math.sin(a), 0]);
  }
  wire(P, arc, 0.0017, 4, hk);
  t = P.done();
  cache.set(key, t);
  return t;
}

// flattened sleeve hanging from the shoulder tip, slightly forward, ending in a darker cuff
function sleeve(P, side, cx0, y0, len, rx, rz, fwd, ph) {
  const rows = [],
    cuff = 0.05,
    n = 5,
    at = (i) => {
      const t = i / n;
      return {
        y: y0 - (len - cuff) * t,
        cx: side * (cx0 + 0.012 * t),
        cz: 0.006 + fwd * t,
        a: rx * (1 - 0.18 * t),
        b: rz,
        amp: i > 1 ? 0.002 : 0,
      };
    };
  rows.push({ ...at(0), a: rx * 0.5, b: rz * 0.7 });
  for (let i = 1; i <= n; i++) rows.push(at(i));
  const e = rows[n];
  rows.push({ ...e, y: e.y - 0.003, m: 0.86 }, { ...e, y: y0 - len, a: e.a * 0.94, m: 0.86 });
  loft(P, rows, 12, { fk: 140, ph: ph + side, e: 2.4 });
}

// torso rows from the shoulder line to the hem (hem band darker); aFn(t) = half-width factor, t = 0 at the shoulder, 1 at the hem
function body(P, g) {
  const { L, Wh, b0, ph, aFn, amp = 0.004, wave = 0, N = 18, sh = SLOPE } = g,
    y0 = BAR - sh * Wh + 0.006,
    hem = BAR + 0.006 - L,
    t0 = P.i.length;
  const rows = [
    { y: y0, a: Wh * 0.97, b: b0 * 0.45, sh, dip: 0.012 },
    { y: y0 - 0.012, a: Wh, b: b0 * 0.8, sh: sh * 0.75 },
    { y: y0 - 0.04, a: Wh * 0.99, b: b0, sh: sh * 0.35 },
    { y: y0 - 0.085, a: Wh * 0.96, b: b0 },
  ];
  const top = rows[3].y,
    yb = hem + 0.04,
    n = Math.max(3, Math.round((top - yb) / 0.06));
  for (let i = 1; i <= n; i++) {
    const t = i / n,
      y = top + (yb - top) * t,
      tt = (top - y) / (top - hem);
    rows.push({
      y,
      a: Wh * aFn(tt),
      b: b0 * (1 - 0.06 * tt),
      amp: tt < 0.2 ? 0 : amp * Math.min(1, (tt - 0.2) / 0.25),
    });
  }
  const l = rows[rows.length - 1];
  rows.push({ ...l, y: yb - 0.003, m: 0.86 }, { ...l, y: hem, a: l.a * 1.01, m: 0.86, wave });
  loft(P, rows, N, { fk: g.fk, ph });
  const t1 = P.i.length;
  return { y0, hem, yc: BAR + 0.004, surf: (x, y) => surfZ(P, t0, t1, x, y) };
}
const collar = (P, y, Wc, b, m = 1) =>
  loft(
    P,
    [
      { y: y + 0.02, a: Wc, b, m },
      { y: y + 0.004, a: Wc * 1.06, b: b * 1.05, m },
      { y: y - 0.014, a: Wc * 1.1, b: b * 1.1, m },
    ],
    12,
    { cap: 'none' },
  );
const hw = (y, yc, d, w) => w * Math.max(0.04, 1 - (yc - y) / d);

const MAKE = {
  shirt(P, o) {
    const { Wh, L, rng, ph } = o,
      bd = body(P, { L, Wh, b0: 0.017, ph, fk: o.fk, aFn: (t) => 0.96 - 0.08 * t }),
      yc = bd.yc,
      f = bd.surf;
    collar(P, yc, 0.062, 0.026);
    const c1 = (y) => 0.014 + (0.02 * (yc - y)) / 0.075,
      c2 = (y) => 0.062 - (0.034 * (yc - y)) / 0.075; // collar points
    patch(P, f, yc - 0.004, yc - 0.075, c1, c2, 0.006, 1, 0.025);
    patch(
      P,
      f,
      yc - 0.004,
      yc - 0.075,
      (y) => -c2(y),
      (y) => -c1(y),
      0.006,
      1,
      0.025,
    );
    patch(
      P,
      f,
      yc - 0.06,
      bd.hem + 0.03,
      () => -0.011,
      () => 0.011,
      0.003,
      0.9,
      0.08,
    );
    buttons(P, f, yc - 0.1, bd.hem + 0.1, 6);
    const short = rng() < 0.3;
    for (const s of [-1, 1])
      sleeve(
        P,
        s,
        Wh * 0.97 - 0.02,
        bd.y0 - 0.006,
        short ? 0.22 : Math.min(0.6, L * 0.82),
        0.05,
        0.016,
        0.012,
        ph,
      );
  },
  jacket(P, o) {
    const { Wh, L, ph } = o,
      bd = body(P, { L, Wh, b0: 0.03, ph, fk: o.fk, aFn: (t) => 0.97 - 0.08 * t, amp: 0.003 }),
      yc = bd.yc,
      f = bd.surf;
    lapels(P, f, yc, 0.3, 1);
    collar(P, yc, 0.066, 0.03, 0.9);
    buttons(P, f, yc - 0.3, yc - 0.45, 2, 0.3);
    for (const s of [-1, 1])
      sleeve(
        P,
        s,
        Wh * 0.97 - 0.02,
        bd.y0 - 0.006,
        Math.min(0.62, L * 0.8),
        0.055,
        0.02,
        0.014,
        ph,
      );
  },
  coat(P, o) {
    const { Wh, L, ph } = o,
      bd = body(P, {
        L,
        Wh,
        b0: 0.036,
        ph,
        fk: o.fk,
        aFn: (t) => 0.97 - 0.04 * t + 0.06 * t * t,
        amp: 0.004,
      }),
      yc = bd.yc,
      f = bd.surf;
    collar(P, yc + 0.002, 0.072, 0.034, 0.9);
    lapels(P, f, yc, 0.4, 1.3);
    buttons(P, f, yc - 0.4, yc - 0.75, 3, 0.3);
    for (const s of [-1, 1])
      sleeve(
        P,
        s,
        Wh * 0.97 - 0.02,
        bd.y0 - 0.006,
        Math.min(0.62, L * 0.6),
        0.058,
        0.022,
        0.014,
        ph,
      );
  },
  dress(P, o) {
    const { Wh, L, ph, rng } = o,
      w = Wh * 0.84,
      hemA = Math.min(1.25, (Wh + 0.03) / w),
      bd = body(P, {
        L,
        Wh: w,
        b0: 0.02,
        ph,
        fk: o.fk,
        wave: 0.016,
        amp: 0.005,
        sh: 0.12,
        aFn: (t) =>
          t < 0.3 ? 0.9 - (0.14 * t) / 0.3 : 0.76 + (hemA - 0.76) * ((t - 0.3) / 0.7) ** 1.3,
      }),
      yc = bd.yc,
      f = bd.surf;
    patch(
      P,
      f,
      yc - 0.005,
      yc - 0.12,
      (y) => -0.06 * (1 - (yc - y) / 0.13),
      (y) => 0.06 * (1 - (yc - y) / 0.13),
      0.003,
      0.4,
      0.03,
    );
    if (rng() < 0.5)
      for (const s of [-1, 1])
        sleeve(P, s, w * 0.97 - 0.02, bd.y0 - 0.006, 0.11, 0.042, 0.014, 0.006, ph);
  },
  trousers(P, o) {
    const { L, ph } = o,
      hem = BAR + 0.004 - L,
      rows = [
        { y: BAR + 0.006, a: 0.095, b: 0.016, m: 0.9, dip: -0.004 },
        { y: BAR - 0.002, a: 0.112, b: 0.03, m: 0.9 },
        { y: BAR - 0.014, a: 0.118, b: 0.036 },
      ],
      n = Math.max(3, Math.round(L / 0.07)),
      t0 = P.i.length;
    for (let i = 1; i <= n; i++) {
      const t = i / n;
      rows.push({
        y: BAR - 0.014 + (hem - (BAR - 0.014)) * t,
        a: 0.118 - 0.03 * t,
        b: 0.036 - 0.004 * t,
        amp: t < 0.2 ? 0 : 0.003,
        m: i === n ? 0.86 : 1,
      });
    }
    loft(P, rows, 16, { fk: 110, ph, e: 2.6 });
    const t1 = P.i.length,
      f = (x, y) => surfZ(P, t0, t1, x, y);
    patch(
      P,
      f,
      BAR - 0.02,
      hem + 0.02,
      () => -0.003,
      () => 0.003,
      0.0015,
      0.78,
      0.08,
    );
  },
  skirt(P, o) {
    const { L, ph } = o,
      y1 = BAR - 0.035,
      rows = [
        { y: BAR - 0.02, a: 0.13, b: 0.02, m: 0.72 },
        { y: y1 - 0.04, a: 0.135, b: 0.022, m: 0.72 },
        { y: y1 - 0.043, a: 0.135, b: 0.022 },
      ],
      hem = y1 - 0.043 - L,
      n = Math.max(3, Math.round(L / 0.07));
    for (let i = 1; i <= n; i++) {
      const t = i / n;
      rows.push({
        y: y1 - 0.043 + (hem - (y1 - 0.043)) * t,
        a: 0.135 + 0.07 * t,
        b: 0.022 + 0.026 * t,
        amp: 0.006 * Math.min(1, t * 3),
        wave: i === n ? 0.01 : 0,
      });
    }
    loft(P, rows, 18, { fk: 130, ph });
  },
};
function lapels(P, f, yc, depth, k) {
  // V opening (dark) with notch lapels either side down to the first button
  patch(
    P,
    f,
    yc - 0.005,
    yc - depth,
    (y) => -hw(y, yc, depth, 0.055),
    (y) => hw(y, yc, depth, 0.055),
    0.002,
    0.32,
    0.05,
  );
  for (const s of [-1, 1])
    patch(
      P,
      f,
      yc - 0.005,
      yc - depth,
      (y) => (s > 0 ? hw(y, yc, depth, 0.055) : -hw(y, yc, depth, 0.055) - lw(y, yc, depth, k)),
      (y) => (s > 0 ? hw(y, yc, depth, 0.055) + lw(y, yc, depth, k) : -hw(y, yc, depth, 0.055)),
      0.006,
      0.8,
      0.05,
    );
}
const lw = (y, yc, d, k) => {
  const t = (yc - y) / d;
  return (
    k * (0.012 + 0.05 * Math.sin(Math.PI * Math.min(1, t * 1.5 + 0.05)) ** 0.7 * (1 - 0.5 * t))
  );
};

function template(type, L, Wh, v) {
  const key = `${type}|${Math.round(L * 20)}|${Math.round(Wh * 100)}|${v}`;
  let t = cache.get(key);
  if (t) return t;
  const rng = hashRng(key),
    P = new Part();
  MAKE[type](P, {
    L: Math.round(L * 20) / 20,
    Wh: Math.round(Wh * 100) / 100,
    rng,
    ph: rng() * 6,
    fk: 60 + rng() * 40,
  });
  t = P.done();
  cache.set(key, t);
  return t;
}
const pick = (list, r) => {
  let x = r * list.reduce((s, p) => s + p[1], 0);
  for (const p of list) if ((x -= p[1]) < 0) return p;
  return list[0];
};

function append(acc, t, R, o, tint) {
  // R: rows u, h, d of the 3x3 rotation (x, y, z -> u, h, d); o: offset
  const base = acc.p.length / 3,
    n = t.p.length / 3;
  for (let k = 0; k < n; k++) {
    const x = t.p[3 * k],
      y = t.p[3 * k + 1],
      z = t.p[3 * k + 2],
      nx = t.n[3 * k],
      ny = t.n[3 * k + 1],
      nz = t.n[3 * k + 2];
    acc.p.push(
      R[0] * x + R[1] * y + R[2] * z + o[0],
      R[3] * x + R[4] * y + R[5] * z + o[1],
      R[6] * x + R[7] * y + R[8] * z + o[2],
    );
    acc.n.push(
      R[0] * nx + R[1] * ny + R[2] * nz,
      R[3] * nx + R[4] * ny + R[5] * nz,
      R[6] * nx + R[7] * ny + R[8] * nz,
    );
    acc.c.push(t.c[3 * k] * tint.r, t.c[3 * k + 1] * tint.g, t.c[3 * k + 2] * tint.b);
  }
  for (let k = 0; k < t.i.length; k++) acc.i.push(t.i[k] + base);
}
const geom = (a) => {
  if (!a.i.length) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(a.p, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(a.n, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(a.c, 3));
  g.setIndex(a.i);
  return g;
};
const empty = () => ({ p: [], n: [], c: [], i: [] }),
  WHITE = new THREE.Color(1, 1, 1),
  ID = [1, 0, 0, 0, 1, 0, 0, 0, 1];
const hangerStyle = (t) => (t === 'trousers' ? 'flat' : t === 'skirt' ? 'clip' : 'v');

// one garment with its hanger at the origin (rod centre), plumb, facing +z; for tests and contact sheets
export function sampleGarment(type, L, Wh, tintHex = 0xe8dcc5, wood = 0xd2b88f, v = 0) {
  const cl = empty(),
    hg = empty(),
    wide = type === 'trousers' ? 0.4 : type === 'skirt' ? 0.3 : Wh * 2 + 0.03;
  append(cl, template(type, L, Wh, v), ID, [0, 0, 0], new THREE.Color(tintHex));
  append(hg, hangerOf(hangerStyle(type), wide, wood, 0xb59a63), ID, [0, 0, 0], WHITE);
  return { garments: geom(cl), hangers: geom(hg) };
}

// opts: { D, ua, ub, h, len (free drop under the rod), side (rod along u, garments side-on) | else rods along d per module, fromFront, rand }
export function garmentRail({ D, ua, ub, h, len, side, fromFront, rand }) {
  const A = len - 0.1,
    cl = empty(),
    hg = empty();
  let last = -1,
    lastCol = -1;
  if (A < 0.25) return {};
  const types = Object.entries(SPECS).filter(
    ([k, s]) =>
      !(!side && (k === 'trousers' || k === 'skirt')) &&
      (k === 'coat' || k === 'dress' ? len >= 1.25 : A >= s[0] * 0.92),
  );
  const plan = (Wmax) => {
    let type = A < 0.4 ? 'skirt' : null;
    if (!type) {
      let x = rand() * types.reduce((s, [, sp]) => s + sp[2], 0);
      for (const [k, sp] of types)
        if ((x -= sp[2]) < 0) {
          type = k;
          break;
        }
      type = type || 'shirt';
    }
    if (type === last && rand() < 0.6) type = types[Math.floor(rand() * types.length)][0];
    last = type;
    const sp = SPECS[type];
    let ci;
    do ci = PAL.indexOf(pick(PAL, rand()));
    while (ci === lastCol);
    lastCol = ci;
    return {
      type,
      L: Math.min(sp[0] + rand() * (sp[1] - sp[0]), A),
      Wh: Math.min(0.2, Wmax) * (type === 'jacket' || type === 'coat' ? 1 : 0.9 + rand() * 0.1),
      tint: PAL[ci][0],
      yaw: (rand() - 0.5) * 0.17,
      v: Math.floor(rand() * 3),
      wood: pick(HANGER, rand())[0],
      hook: rand() < 0.5 ? 0xb59a63 : 0xc9c9c6,
    };
  };
  const put = (g, uc, dc, along) => {
    const cy = Math.cos(g.yaw),
      sy = Math.sin(g.yaw),
      R = along ? [0, 0, -1, 0, 1, 0, 1, 0, 0] : ID,
      Y = [cy, 0, sy, 0, 1, 0, -sy, 0, cy],
      o = [uc, h, dc]; // yaw about the vertical, then the axis mapping
    const Rm = [0, 1, 2].flatMap((i) =>
      [0, 1, 2].map((j) => R[3 * i] * Y[j] + R[3 * i + 1] * Y[3 + j] + R[3 * i + 2] * Y[6 + j]),
    );
    append(cl, template(g.type, g.L, g.Wh, g.v), Rm, o, g.tint);
    append(
      hg,
      hangerOf(
        hangerStyle(g.type),
        g.type === 'trousers' ? 0.4 : g.type === 'skirt' ? 0.3 : g.Wh * 2 + 0.03,
        g.wood,
        g.wood === 0x1a1a1a ? 0x222222 : g.hook,
      ),
      Rm,
      o,
      WHITE,
    );
  };
  if (side) {
    const Wmax = (D - 0.09) / 2 - 0.03;
    let edge = ua + 0.06,
      prev = null;
    for (;;) {
      const g = plan(Wmax),
        [lo, hi] = EXT[g.type],
        uc = prev ? prev.uc + prev.lo + hi + 0.004 + rand() * 0.014 : edge + hi + rand() * 0.01;
      if (uc + lo > ub - 0.06) break;
      g.uc = uc;
      g.lo = lo;
      put(g, uc, D / 2, true);
      prev = g;
    }
  } else {
    const n = Math.max(1, Math.floor((ub - ua) / 0.48)),
      step = (ub - ua) / n,
      Wmax = Math.min(0.2, step / 2 - 0.05),
      cnt = Math.max(1, Math.min(3, Math.floor((D - 0.15) / 0.05) + 1));
    for (let i = 0; i < n; i++) {
      const uc = ua + step * (i + 0.5);
      for (let j = 0; j < cnt; j++)
        put(
          plan(Wmax),
          uc + (j ? (j % 2 ? 0.03 : -0.03) : 0),
          fromFront ? D - 0.1 - j * 0.05 : 0.06 + (cnt - 1 - j) * 0.05,
          false,
        );
    }
  }
  return { garments: geom(cl), hangers: geom(hg) };
}
