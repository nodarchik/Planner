import * as THREE from 'three';
import { H } from '../scene.js';
import { planar, rand } from '../textures.js';
import { lamp } from '../lighting.js';
import { M, P } from '../materials.js';
import { B, C, S, add, beginG, endG, lathe, tube } from '../primitives.js';

export function curtain(axis, at, a, b, h1, h2, m) {
  const w = b - a,
    g = new THREE.PlaneGeometry(w, h2 - h1, Math.ceil(w * 120), 1),
    p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    p.setZ(i, 0.035 * Math.sin((x * 2 * Math.PI) / 0.11) + 0.012 * Math.sin(x * 37));
  }
  g.computeVertexNormals();
  if (axis === 'y') g.rotateY(Math.PI / 2);
  const me = add(
    g,
    m,
    axis === 'x' ? (a + b) / 2 : at,
    (h1 + h2) / 2,
    axis === 'x' ? at : (a + b) / 2,
    { cast: false, hideInCut: true },
  );
  axis === 'x'
    ? B(a - 0.05, at - 0.012, b + 0.05, at + 0.012, h2, h2 + 0.03, M.blackMetal, { cast: false })
    : B(at - 0.012, a - 0.05, at + 0.012, b + 0.05, h2, h2 + 0.03, M.blackMetal, { cast: false });
  return me;
}
export function mushroomLamp(x, y, h) {
  lathe(
    [
      [0, 0],
      [0.07, 0],
      [0.075, 0.008],
      [0.02, 0.02],
      [0.012, 0.3],
      [0, 0.3],
    ],
    x,
    y,
    h,
    M.brass,
  );
  lathe(
    [
      [0, 0.38],
      [0.06, 0.375],
      [0.12, 0.35],
      [0.155, 0.31],
      [0.16, 0.285],
      [0.0, 0.285],
    ],
    x,
    y,
    h,
    M.opal,
  );
  lamp(x, y, h + 0.26, 'tableLamp');
}
export function book(x, y, h, w, d, t, m, rot = 0) {
  add(new THREE.BoxGeometry(w, t, d), m, x, h + t / 2, y, { rotY: rot });
  add(new THREE.BoxGeometry(w - 0.01, t - 0.006, d - 0.006), M.paper, x + 0.006, h + t / 2, y, {
    rotY: rot,
  });
}
export function vase(x, y, h, s, m) {
  lathe(
    [
      [0, 0],
      [0.05 * s, 0],
      [0.09 * s, 0.08 * s],
      [0.1 * s, 0.16 * s],
      [0.05 * s, 0.27 * s],
      [0.035 * s, 0.32 * s],
      [0.04 * s, 0.34 * s],
      [0.03 * s, 0.34 * s],
      [0, 0.1 * s],
    ],
    x,
    y,
    h,
    m,
  );
}
export function artAt(tex, a, h1, w, h, flip) {
  return P({ color: 0xffffff, roughness: 0.92, map: planar(tex, a, h1, w, h, flip) });
}

export function livingRug(cx, cy, rx, ry) {
  beginG('Living rug');
  const s = new THREE.Shape(),
    n = 96;
  for (let i = 0; i <= n; i++) {
    const t = (i / n) * Math.PI * 2,
      rr = 1 + 0.05 * Math.sin(3 * t) + 0.03 * Math.cos(5 * t);
    const x = cx + rx * rr * Math.cos(t),
      y = cy + ry * rr * Math.sin(t);
    i ? s.lineTo(x, -y) : s.moveTo(x, -y);
  }
  const g = new THREE.ExtrudeGeometry(s, {
    depth: 0.008,
    bevelEnabled: true,
    bevelThickness: 0.005,
    bevelSize: 0.008,
    bevelSegments: 3,
    curveSegments: 48,
  });
  g.rotateX(-Math.PI / 2);
  g.translate(0, 0.005, 0);
  add(g, M.rug, 0, 0, 0, { cast: false });
  endG();
}
export function diningDecor(x, y) {
  beginG('Table decor');
  vase(x, y, 0.75, 1.0, M.stoneware);
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * 6.28,
      r = 0.08 + rand() * 0.1;
    tube(
      [
        [x, 0.98, y],
        [x + Math.cos(a) * r * 0.5, 1.2, y + Math.sin(a) * r * 0.5],
        [x + Math.cos(a) * r, 1.4 + rand() * 0.2, y + Math.sin(a) * r],
      ],
      0.004,
      M.bark,
      { seg: 16, rs: 5 },
    );
  }
  endG();
  beginG('Pendant lights');
  [
    [0, 0, 1.78, 0.16],
    [0.2, 0.1, 1.98, 0.11],
    [-0.18, 0.12, 2.06, 0.09],
  ].forEach(([dx, dy, h, r]) => {
    S(x + dx, y + dy, h, r, M.opal, { cast: false });
    C(x + dx, y + dy, 0.025, h + r - 0.01, h + r + 0.03, M.brass);
    C(x + dx, y + dy, 0.003, h + r + 0.03, H, M.blackMetal, { seg: 6 });
    C(x + dx, y + dy, 0.045, H - 0.015, H, M.brass);
  });
  lamp(x, y, 1.55, 'pendant', 3);
  endG();
}
