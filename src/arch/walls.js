import * as THREE from 'three';
import { clampables } from '../scene.js';
import { H } from '../plan/plan.js';
import { M } from '../materials.js';
import { B, C, add } from '../primitives.js';

/* ================= architecture ================= */
let frameMat = null;
export const setFrame = (m) => {
  frameMat = m;
}; // window and door frame material (meta.style.frameTint)
export function wallRun(axis, t1, t2, s, e, ops, m, inSign) {
  ops = [...ops].sort((p, q) => p.a - q.a);
  let c = s;
  const mk = (a, b, h1, h2) =>
    axis === 'x' ? B(a, t1, b, t2, h1, h2, m) : B(t1, a, t2, b, h1, h2, m);
  for (const o of ops) {
    if (o.a > c) mk(c, o.a, 0, H);
    if (o.sill > 0) mk(o.a, o.b, 0, o.sill);
    if (o.head < H) mk(o.a, o.b, o.head, H);
    if (o.glass) glazing(axis, (t1 + t2) / 2, o, inSign, Math.abs(t2 - t1));
    c = o.b;
  }
  if (c < e) mk(c, e, 0, H);
}
function glazing(axis, c, o, inSign, thick) {
  const f = 0.055,
    d = 0.075,
    { a, b, sill: s, head: h } = o,
    fm = frameMat || M.frame;
  const R = (a1, b1, h1, h2, m, dd = d, off = 0, opt = {}) =>
    axis === 'x'
      ? B(a1, c - dd / 2 + off, b1, c + dd / 2 + off, h1, h2, m, opt)
      : B(c - dd / 2 + off, a1, c + dd / 2 + off, b1, h1, h2, m, opt);
  R(a, a + f, s, h, fm);
  R(b - f, b, s, h, fm);
  R(a, b, h - f, h, fm);
  R(a, b, s, s + f * (o.glass === 'door' ? 0.5 : 1), fm);
  R(a + f, b - f, s + f * (o.glass === 'door' ? 0.5 : 1), h - f, M.glassWin, 0.012, 0, {
    cast: false,
  });
  // reveals (plaster returns) and sills
  if (o.glass === 'win')
    R(a - 0.01, b + 0.01, s - 0.025, s, M.trav, 0.2, inSign * (thick / 2 + 0.02));
  else R(a, b, 0, 0.012, M.steelDark, thick, 0);
  if (o.glass === 'door')
    R(b - f - 0.05, b - f - 0.035, 1.0, 1.25, M.blackMetal, 0.03, inSign * 0.05);
}
export function door(hx, hy, cdx, cdy, len, ang, sign, m, o = {}) {
  const c = Math.cos(ang * sign),
    s = Math.sin(ang * sign),
    dx = cdx * c - cdy * s,
    dy = cdx * s + cdy * c;
  const mx = hx + (dx * len) / 2,
    my = hy + (dy * len) / 2,
    rot = -Math.atan2(dy, dx),
    hgt = o.h || 2.08;
  const leaf = add(new THREE.BoxGeometry(len - 0.006, hgt, 0.042), m, mx, hgt / 2 + 0.005, my, {
    rotY: rot,
  });
  clampables.push({ me: leaf, h1: 0.005, h2: hgt + 0.005 });
  leaf.userData.clamp = true;
  // lever handles both faces
  const ex = hx + dx * (len - 0.07),
    ey = hy + dy * (len - 0.07),
    nx = -dy,
    ny = dx;
  for (const sd of [-1, 1]) {
    C(ex + nx * 0.03 * sd, ey + ny * 0.03 * sd, 0.025, 0.99, 1.0, M[o.handle || 'blackMetal'], {
      rt: 0.025,
    }).rotation.x = 0;
    add(
      new THREE.BoxGeometry(0.13, 0.016, 0.016),
      M[o.handle || 'blackMetal'],
      ex + nx * 0.045 * sd - dx * 0.055,
      1.0,
      ey + ny * 0.045 * sd - dy * 0.055,
      { rotY: rot },
    );
  }
}
export function skirt(axis, at, inSign, a, b, gaps = [], m = M.skirting) {
  // 80 mm skirting board on one wall face
  let c = a;
  const segs = [];
  [...gaps]
    .sort((p, q) => p[0] - q[0])
    .forEach(([g1, g2]) => {
      if (g1 > c) segs.push([c, g1]);
      c = Math.max(c, g2);
    });
  if (c < b) segs.push([c, b]);
  for (const [s, e] of segs)
    axis === 'x'
      ? B(s, at, e, at + inSign * 0.012, 0, 0.08, m)
      : B(at, s, at + inSign * 0.012, e, 0, 0.08, m);
}
